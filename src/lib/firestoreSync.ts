import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import { signOut, type User as FirebaseAuthUser } from 'firebase/auth';
import { db, auth, OperationType, handleFirestoreError, stripUndefined } from './firebase';
import type {
  User,
  Question,
  PracticePackage,
  Material,
  ShortVideo,
  PremiumPackage,
  Payment,
  CommissionWithdrawal,
  GroupSession,
  ExamResult,
  AppSettings,
  AppNotification,
  AdminAnnouncement,
  EmailNotificationLog,
  AuditLog,
  StudySchedule,
} from '../types';

export const ADMIN_EMAIL = 'loginbimbelasn@gmail.com';

export function isFirebaseAdminUser(fbUser: FirebaseAuthUser | null): boolean {
  return Boolean(
    fbUser &&
      fbUser.emailVerified &&
      fbUser.email?.toLowerCase() === ADMIN_EMAIL
  );
}

const USER_ALLOWED_KEYS: (keyof User | 'uid')[] = [
  'id',
  'uid',
  'full_name',
  'email',
  'phone',
  'photo_url',
  'role',
  'account_status',
  'membership_type',
  'premium_start',
  'premium_end',
  'created_at',
  'updated_at',
  'targetAgency',
  'targetFormation',
  'is_affiliate',
  'affiliate_status',
  'affiliate_joined_at',
  'affiliate_requested_at',
  'affiliate_approved_at',
  'affiliate_approved_by',
  'affiliate_rejection_reason',
  'affiliate_motivation',
  'affiliate_terms_accepted_at',
  'referral_code',
  'affiliate_bank_name',
  'affiliate_account_number',
  'affiliate_account_holder',
  'registered_referral_code',
  'info_source',
  'education',
  'current_job',
  'address',
  'age',
  'password_hash',
];

export function toFirestoreUserPayload(user: User, uidOverride?: string): Record<string, unknown> {
  const existingUid = (user as User & { uid?: string }).uid;
  const raw: Record<string, unknown> = {
    ...user,
    uid: uidOverride || existingUid || user.id,
  };
  const out: Record<string, unknown> = {};
  for (const key of USER_ALLOWED_KEYS) {
    if (raw[key] !== undefined) {
      out[key] = raw[key];
    }
  }
  return out;
}

export async function syncDoc<T extends Record<string, unknown>>(
  collectionName: string,
  docId: string,
  data: T,
  opType: OperationType = OperationType.WRITE
): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const path = `${collectionName}/${docId}`;
  try {
    const cleanData = stripUndefined(data);
    await setDoc(doc(db, collectionName, docId), cleanData, { merge: true });
  } catch (error) {
    handleFirestoreError(error, opType, path);
  }
}

export async function removeDoc(collectionName: string, docId: string): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncDocsBatch(
  collectionName: string,
  items: Array<{ id: string; data: Record<string, unknown> }>
): Promise<number> {
  if (!auth.currentUser || !auth.currentUser.emailVerified || items.length === 0) return 0;
  let written = 0;
  try {
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = items.slice(i, i + 400);
      for (const item of chunk) {
        batch.set(doc(db, collectionName, item.id), stripUndefined(item.data), { merge: true });
      }
      await batch.commit();
      written += chunk.length;
    }
    return written;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionName);
  }
}

export async function removeDocsBatch(collectionName: string, docIds: string[]): Promise<number> {
  if (!auth.currentUser || !auth.currentUser.emailVerified || docIds.length === 0) return 0;
  let deleted = 0;
  try {
    for (let i = 0; i < docIds.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = docIds.slice(i, i + 400);
      for (const id of chunk) {
        batch.delete(doc(db, collectionName, id));
      }
      await batch.commit();
      deleted += chunk.length;
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, collectionName);
  }
}

export function isDefaultAdminPlaceholder(name?: string): boolean {
  return !name || name === 'Dr. Hendra Wijaya' || name === 'Super Admin LOGIN CPNS';
}

export class UnregisteredGoogleEmailError extends Error {
  readonly email: string;
  constructor(email: string) {
    super(
      email
        ? `Email Google (${email}) belum terdaftar di LOGIN CPNS. Silakan klik "Daftar Akun Baru" terlebih dahulu sebelum masuk dengan Google.`
        : 'Akun Google ini belum terdaftar di LOGIN CPNS. Silakan klik "Daftar Akun Baru" terlebih dahulu sebelum masuk dengan Google.'
    );
    this.name = 'UnregisteredGoogleEmailError';
    this.email = email;
  }
}

export class AccountInactiveError extends Error {
  constructor() {
    super('Akun Anda sedang dinonaktifkan. Hubungi admin di WhatsApp 081312139893.');
    this.name = 'AccountInactiveError';
  }
}

const PENDING_REGISTRATION_QUEUE_KEY = 'logincpns_pending_registration_queue';

export async function hashEmailId(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function enqueuePendingRegistration(user: User): void {
  try {
    const raw = localStorage.getItem(PENDING_REGISTRATION_QUEUE_KEY);
    const list: User[] = raw ? (JSON.parse(raw) as User[]) : [];
    const filtered = list.filter(u => u.email.toLowerCase() !== user.email.toLowerCase());
    localStorage.setItem(PENDING_REGISTRATION_QUEUE_KEY, JSON.stringify([user, ...filtered]));
  } catch {
    // ignore storage errors
  }
}

function dequeuePendingRegistration(email: string): void {
  try {
    const raw = localStorage.getItem(PENDING_REGISTRATION_QUEUE_KEY);
    if (!raw) return;
    const list = JSON.parse(raw) as User[];
    const next = list.filter(u => u.email.toLowerCase() !== email.toLowerCase());
    if (next.length === 0) {
      localStorage.removeItem(PENDING_REGISTRATION_QUEUE_KEY);
    } else {
      localStorage.setItem(PENDING_REGISTRATION_QUEUE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore
  }
}

export async function syncPublicRegistrationToFirestore(newUser: User): Promise<boolean> {
  const cleanUser: User = {
    ...newUser,
    role: 'MEMBER',
    membership_type: 'FREE',
    account_status: 'ACTIVE',
  };
  enqueuePendingRegistration(cleanUser);
  try {
    const payload = stripUndefined(toFirestoreUserPayload(cleanUser, cleanUser.id));
    await setDoc(doc(db, 'registration_requests', cleanUser.id), payload);

    const emailHash = await hashEmailId(cleanUser.email);
    try {
      await setDoc(doc(db, 'registered_emails', emailHash), {
        id: emailHash,
        user_id: cleanUser.id,
        status: 'ACTIVE',
        created_at: cleanUser.created_at,
      });
    } catch {
      // registered_emails doc may already exist if re-submitted
    }

    dequeuePendingRegistration(cleanUser.email);
    return true;
  } catch (err) {
    console.warn('Public registration Firestore sync queued for retry:', err);
    return false;
  }
}

export async function retryPendingRegistrationsToFirestore(): Promise<void> {
  let list: User[] = [];
  try {
    const raw = localStorage.getItem(PENDING_REGISTRATION_QUEUE_KEY);
    if (!raw) return;
    list = JSON.parse(raw) as User[];
  } catch {
    return;
  }
  for (const user of list) {
    await syncPublicRegistrationToFirestore(user);
  }
}

const PENDING_AFFILIATE_QUEUE_KEY = 'logincpns_pending_affiliate_queue';

function enqueuePendingAffiliateApplication(user: User): void {
  try {
    const raw = localStorage.getItem(PENDING_AFFILIATE_QUEUE_KEY);
    const list: User[] = raw ? (JSON.parse(raw) as User[]) : [];
    const filtered = list.filter(u => u.email.toLowerCase() !== user.email.toLowerCase());
    localStorage.setItem(PENDING_AFFILIATE_QUEUE_KEY, JSON.stringify([user, ...filtered]));
  } catch {
    // ignore storage errors
  }
}

function dequeuePendingAffiliateApplication(email: string): void {
  try {
    const raw = localStorage.getItem(PENDING_AFFILIATE_QUEUE_KEY);
    if (!raw) return;
    const list = JSON.parse(raw) as User[];
    const next = list.filter(u => u.email.toLowerCase() !== email.toLowerCase());
    if (next.length === 0) {
      localStorage.removeItem(PENDING_AFFILIATE_QUEUE_KEY);
    } else {
      localStorage.setItem(PENDING_AFFILIATE_QUEUE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore
  }
}

export async function syncAffiliateApplicationToFirestore(user: User): Promise<boolean> {
  if (!user.email || !user.referral_code || user.role === 'SUPER_ADMIN') {
    return false;
  }
  const cleanCode = user.referral_code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);
  if (cleanCode.length < 4 || cleanCode === 'LOGINCPNS') {
    return false;
  }

  const normalizedUser: User = {
    ...user,
    email: user.email.trim().toLowerCase(),
    is_affiliate: false,
    affiliate_status: 'PENDING',
    referral_code: cleanCode,
    affiliate_requested_at: user.affiliate_requested_at || new Date().toISOString(),
  };

  enqueuePendingAffiliateApplication(normalizedUser);

  const fbUser = auth.currentUser;
  if (
    fbUser &&
    fbUser.emailVerified &&
    fbUser.email?.toLowerCase() === normalizedUser.email
  ) {
    try {
      const uidSnap = await getDoc(doc(db, 'users', fbUser.uid)).catch(() => null);
      if (uidSnap && uidSnap.exists()) {
        const syncedUser: User = { ...normalizedUser, id: fbUser.uid };
        await setDoc(
          doc(db, 'users', fbUser.uid),
          stripUndefined(toFirestoreUserPayload(syncedUser, fbUser.uid)),
          { merge: true }
        );
        dequeuePendingAffiliateApplication(normalizedUser.email);
        return true;
      }

      if (normalizedUser.id && normalizedUser.id !== fbUser.uid) {
        const preSnap = await getDoc(doc(db, 'users', normalizedUser.id)).catch(() => null);
        if (preSnap && preSnap.exists()) {
          await setDoc(
            doc(db, 'users', normalizedUser.id),
            stripUndefined(toFirestoreUserPayload(normalizedUser, fbUser.uid)),
            { merge: true }
          );
          dequeuePendingAffiliateApplication(normalizedUser.email);
          return true;
        }
      }
    } catch (err) {
      console.warn('Direct user doc affiliate update fell back to affiliate_requests queue:', err);
    }
  }

  try {
    const reqId = `affreq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const safeUserId =
      normalizedUser.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || reqId;
    const reqPayload: Record<string, unknown> = {
      id: reqId,
      user_id: safeUserId,
      full_name: (normalizedUser.full_name || 'Peserta CPNS').trim().slice(0, 120),
      email: normalizedUser.email.slice(0, 160),
      phone: normalizedUser.phone ? normalizedUser.phone.trim().slice(0, 32) : undefined,
      referral_code: cleanCode,
      affiliate_motivation: normalizedUser.affiliate_motivation
        ? normalizedUser.affiliate_motivation.trim().slice(0, 1000)
        : undefined,
      affiliate_terms_accepted_at: normalizedUser.affiliate_terms_accepted_at
        ? normalizedUser.affiliate_terms_accepted_at.slice(0, 64)
        : undefined,
      affiliate_requested_at: normalizedUser.affiliate_requested_at!.slice(0, 64),
      status: 'PENDING',
    };
    await setDoc(doc(db, 'affiliate_requests', reqId), stripUndefined(reqPayload));
    dequeuePendingAffiliateApplication(normalizedUser.email);
    return true;
  } catch (err) {
    console.warn('Affiliate request Firestore sync queued for retry:', err);
    return false;
  }
}

export async function retryPendingAffiliateApplicationsToFirestore(): Promise<void> {
  let list: User[] = [];
  try {
    const raw = localStorage.getItem(PENDING_AFFILIATE_QUEUE_KEY);
    if (!raw) return;
    list = JSON.parse(raw) as User[];
  } catch {
    return;
  }
  for (const user of list) {
    await syncAffiliateApplicationToFirestore(user);
  }
}

export async function ensureRegisteredEmailIndex(user: User): Promise<void> {
  if (!user.email) return;
  try {
    const emailHash = await hashEmailId(user.email);
    await setDoc(
      doc(db, 'registered_emails', emailHash),
      {
        id: emailHash,
        user_id: user.id,
        status: user.account_status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        created_at: user.created_at || new Date().toISOString(),
      },
      { merge: true }
    );
  } catch {
    // ignore non-critical index error when non-admin
  }
}

export async function deleteUserFromFirestoreCompletely(
  userId: string,
  email: string,
  altUid?: string
): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  await removeDoc('users', userId).catch(() => {});
  if (altUid && altUid !== userId) {
    await removeDoc('users', altUid).catch(() => {});
  }
  await removeDoc('registration_requests', userId).catch(() => {});
  if (email) {
    try {
      const emailHash = await hashEmailId(email);
      await removeDoc('registered_emails', emailHash).catch(() => {});
    } catch {
      // ignore
    }
  }
}

export async function ensureFirebaseUserProfile(
  fbUser: FirebaseAuthUser,
  existingLocalUsers: User[]
): Promise<User> {
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  const isAdminEmail = fbUser.email?.toLowerCase() === ADMIN_EMAIL && fbUser.emailVerified;

  const emailLower = (fbUser.email || '').toLowerCase();
  const matchedLocal = existingLocalUsers.find(u => u.email.toLowerCase() === emailLower);

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data() as User;
      if (!isAdminEmail && data.account_status === 'INACTIVE') {
        await signOut(auth).catch(() => {});
        throw new AccountInactiveError();
      }
      if (
        isAdminEmail &&
        matchedLocal &&
        !isDefaultAdminPlaceholder(matchedLocal.full_name) &&
        isDefaultAdminPlaceholder(data.full_name)
      ) {
        const mergedAdmin: User = {
          ...data,
          ...matchedLocal,
          id: uid,
          role: 'SUPER_ADMIN',
          membership_type: 'INTENSIF',
          account_status: 'ACTIVE',
          updated_at: new Date().toISOString(),
        };
        await setDoc(doc(db, 'users', uid), toFirestoreUserPayload(mergedAdmin, uid), { merge: true });
        return mergedAdmin;
      }
      if (isAdminEmail && data.role !== 'SUPER_ADMIN') {
        const promoted: User = {
          ...data,
          role: 'SUPER_ADMIN',
          membership_type: 'INTENSIF',
          account_status: 'ACTIVE',
          updated_at: new Date().toISOString(),
        };
        await setDoc(
          doc(db, 'users', uid),
          toFirestoreUserPayload(promoted, uid),
          { merge: true }
        );
        return promoted;
      }
      return data;
    }

    // Check cross-device registration index (`registered_emails/{sha256(email)}`)
    let registeredRemoteUser: User | null = null;
    let isEmailRegisteredInCloud = false;
    let sourcePendingReqId: string | null = null;
    let sourcePreUidUserId: string | null = null;

    if (emailLower) {
      const emailHash = await hashEmailId(emailLower);
      const regEmailSnap = await getDoc(doc(db, 'registered_emails', emailHash)).catch(() => null);
      if (regEmailSnap && regEmailSnap.exists()) {
        const regMeta = regEmailSnap.data() as { id: string; user_id: string; status: string };
        if (!isAdminEmail && regMeta.status === 'INACTIVE') {
          await signOut(auth).catch(() => {});
          throw new AccountInactiveError();
        }
        isEmailRegisteredInCloud = true;
        if (regMeta.user_id) {
          const preUserSnap = await getDoc(doc(db, 'users', regMeta.user_id)).catch(() => null);
          if (preUserSnap && preUserSnap.exists()) {
            registeredRemoteUser = preUserSnap.data() as User;
            sourcePreUidUserId = regMeta.user_id;
          } else {
            const reqSnap = await getDoc(doc(db, 'registration_requests', regMeta.user_id)).catch(() => null);
            if (reqSnap && reqSnap.exists()) {
              registeredRemoteUser = reqSnap.data() as User;
              sourcePendingReqId = regMeta.user_id;
            }
          }
        }
      }
    }

    if (registeredRemoteUser && !isAdminEmail && registeredRemoteUser.account_status === 'INACTIVE') {
      await signOut(auth).catch(() => {});
      throw new AccountInactiveError();
    }

    // If admin already upgraded the user's pre-UID record to a paid tier, keep that doc & attach Firebase UID
    if (
      registeredRemoteUser &&
      sourcePreUidUserId &&
      sourcePreUidUserId !== uid &&
      !isAdminEmail &&
      registeredRemoteUser.membership_type !== 'FREE'
    ) {
      const linkedPaidUser: User = {
        ...registeredRemoteUser,
        updated_at: new Date().toISOString(),
      };
      await setDoc(
        doc(db, 'users', sourcePreUidUserId),
        toFirestoreUserPayload(linkedPaidUser, uid),
        { merge: true }
      );
      return linkedPaidUser;
    }

    if (!isAdminEmail && !matchedLocal && !isEmailRegisteredInCloud) {
      await signOut(auth).catch(() => {});
      throw new UnregisteredGoogleEmailError(emailLower || fbUser.email || '');
    }

    const baseSource = registeredRemoteUser || matchedLocal;
    if (!isAdminEmail && baseSource && baseSource.account_status === 'INACTIVE') {
      await signOut(auth).catch(() => {});
      throw new AccountInactiveError();
    }

    const nowIso = new Date().toISOString();

    const newProfile: User = baseSource
      ? {
          ...baseSource,
          id: uid,
          full_name: baseSource.full_name || fbUser.displayName || 'Peserta CPNS',
          email: emailLower || baseSource.email,
          photo_url:
            baseSource.photo_url ||
            fbUser.photoURL ||
            `https://ui-avatars.com/api/?name=${encodeURIComponent(fbUser.displayName || 'User')}&background=2563eb&color=fff`,
          role: isAdminEmail ? 'SUPER_ADMIN' : 'MEMBER',
          membership_type: isAdminEmail ? 'INTENSIF' : 'FREE',
          account_status: 'ACTIVE',
          updated_at: nowIso,
        }
      : {
          id: uid,
          full_name: fbUser.displayName || 'Super Admin LOGIN CPNS',
          email: emailLower,
          phone: '',
          photo_url:
            fbUser.photoURL ||
            `https://ui-avatars.com/api/?name=${encodeURIComponent(fbUser.displayName || 'Admin')}&background=2563eb&color=fff`,
          role: 'SUPER_ADMIN',
          account_status: 'ACTIVE',
          membership_type: 'INTENSIF',
          created_at: nowIso,
          is_affiliate: true,
          affiliate_status: 'APPROVED' as const,
          referral_code: 'LOGINCPNS',
          affiliate_joined_at: nowIso,
          affiliate_approved_at: nowIso,
        };

    await setDoc(doc(db, 'users', uid), toFirestoreUserPayload(newProfile, uid));

    if (sourcePendingReqId) {
      await deleteDoc(doc(db, 'registration_requests', sourcePendingReqId)).catch(() => {});
    }
    if (sourcePreUidUserId && sourcePreUidUserId !== uid) {
      await deleteDoc(doc(db, 'users', sourcePreUidUserId)).catch(() => {});
    }
    if (emailLower) {
      try {
        const emailHash = await hashEmailId(emailLower);
        await setDoc(doc(db, 'registered_emails', emailHash), {
          id: emailHash,
          user_id: uid,
          status: 'ACTIVE',
          created_at: newProfile.created_at,
        });
      } catch {
        // ignore if already exists (rules forbid non-admin update)
      }
    }

    return newProfile;
  } catch (error) {
    if (error instanceof UnregisteredGoogleEmailError || error instanceof AccountInactiveError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function fetchPublicCatalog(): Promise<{
  packages?: PremiumPackage[];
  settings?: AppSettings;
  announcements?: AdminAnnouncement[];
  groupSessions?: GroupSession[];
}> {
  const result: {
    packages?: PremiumPackage[];
    settings?: AppSettings;
    announcements?: AdminAnnouncement[];
    groupSessions?: GroupSession[];
  } = {};

  try {
    const pkgSnap = await getDocs(
      query(collection(db, 'packages'), where('is_active', '==', true))
    );
    if (!pkgSnap.empty) {
      result.packages = pkgSnap.docs.map(d => d.data() as PremiumPackage);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'packages');
  }

  try {
    const settingsSnap = await getDoc(doc(db, 'app_settings', 'global'));
    if (settingsSnap.exists()) {
      result.settings = settingsSnap.data() as AppSettings;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'app_settings/global');
  }

  try {
    const annSnap = await getDocs(
      query(collection(db, 'announcements'), where('is_active', '==', true))
    );
    if (!annSnap.empty) {
      result.announcements = annSnap.docs.map(d => d.data() as AdminAnnouncement);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }

  try {
    const sessSnap = await getDocs(
      query(
        collection(db, 'group_sessions'),
        where('status', 'in', ['UPCOMING', 'ACTIVE', 'FINISHED'])
      )
    );
    if (!sessSnap.empty) {
      result.groupSessions = sessSnap.docs.map(d => d.data() as GroupSession);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'group_sessions');
  }

  return result;
}

export function subscribeToAppSettings(onUpdate: (settings: AppSettings) => void): () => void {
  return onSnapshot(
    doc(db, 'app_settings', 'global'),
    snap => {
      if (snap.exists()) {
        onUpdate(snap.data() as AppSettings);
      }
    },
    error => {
      console.warn('App settings live sync listener skipped:', error);
    }
  );
}

export async function fetchAuthenticatedData(fbUser: FirebaseAuthUser): Promise<{
  users?: User[];
  questions?: Question[];
  practicePackages?: PracticePackage[];
  materials?: Material[];
  shortVideos?: ShortVideo[];
  packages?: PremiumPackage[];
  payments?: Payment[];
  withdrawals?: CommissionWithdrawal[];
  emailLogs?: EmailNotificationLog[];
  results?: ExamResult[];
  notifications?: AppNotification[];
  announcements?: AdminAnnouncement[];
  groupSessions?: GroupSession[];
  auditLogs?: AuditLog[];
  studySchedules?: StudySchedule[];
  settings?: AppSettings;
}> {
  const admin = isFirebaseAdminUser(fbUser);
  const uid = fbUser.uid;
  const out: {
    users?: User[];
    questions?: Question[];
    practicePackages?: PracticePackage[];
    materials?: Material[];
    shortVideos?: ShortVideo[];
    packages?: PremiumPackage[];
    payments?: Payment[];
    withdrawals?: CommissionWithdrawal[];
    emailLogs?: EmailNotificationLog[];
    results?: ExamResult[];
    notifications?: AppNotification[];
    announcements?: AdminAnnouncement[];
    groupSessions?: GroupSession[];
    auditLogs?: AuditLog[];
    studySchedules?: StudySchedule[];
    settings?: AppSettings;
  } = {};

  const safeList = async <T,>(
    path: string,
    q: ReturnType<typeof query> | ReturnType<typeof collection>
  ): Promise<T[] | undefined> => {
    try {
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs.map(d => d.data() as T);
      }
      return undefined;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  if (admin) {
    out.users = await safeList<User>('users', collection(db, 'users'));
    out.questions = await safeList<Question>('questions', collection(db, 'questions'));
    out.practicePackages = await safeList<PracticePackage>('practice_packages', collection(db, 'practice_packages'));
    out.materials = await safeList<Material>('materials', collection(db, 'materials'));
    out.shortVideos = await safeList<ShortVideo>('short_videos', collection(db, 'short_videos'));
    out.packages = await safeList<PremiumPackage>('packages', collection(db, 'packages'));
    out.payments = await safeList<Payment>('payments', collection(db, 'payments'));
    out.withdrawals = await safeList<CommissionWithdrawal>('commission_withdrawals', collection(db, 'commission_withdrawals'));
    out.emailLogs = await safeList<EmailNotificationLog>('email_logs', collection(db, 'email_logs'));
    out.results = await safeList<ExamResult>('exam_results', collection(db, 'exam_results'));
    out.notifications = await safeList<AppNotification>('notifications', collection(db, 'notifications'));
    out.announcements = await safeList<AdminAnnouncement>('announcements', collection(db, 'announcements'));
    out.groupSessions = await safeList<GroupSession>('group_sessions', collection(db, 'group_sessions'));
    out.auditLogs = await safeList<AuditLog>('audit_logs', collection(db, 'audit_logs'));
    out.studySchedules = await safeList<StudySchedule>('study_schedules', collection(db, 'study_schedules'));
  } else {
    out.questions = await safeList<Question>(
      'questions',
      query(collection(db, 'questions'), where('is_active', '==', true))
    );
    out.practicePackages = await safeList<PracticePackage>(
      'practice_packages',
      query(collection(db, 'practice_packages'), where('is_active', '==', true))
    );
    out.materials = await safeList<Material>(
      'materials',
      query(collection(db, 'materials'), where('is_active', '==', true))
    );
    out.shortVideos = await safeList<ShortVideo>(
      'short_videos',
      query(collection(db, 'short_videos'), where('is_active', '==', true))
    );
    out.payments = await safeList<Payment>(
      'payments',
      query(collection(db, 'payments'), where('user_id', '==', uid))
    );
    out.withdrawals = await safeList<CommissionWithdrawal>(
      'commission_withdrawals',
      query(collection(db, 'commission_withdrawals'), where('affiliate_user_id', '==', uid))
    );
    out.emailLogs = await safeList<EmailNotificationLog>(
      'email_logs',
      query(collection(db, 'email_logs'), where('recipient_user_id', '==', uid))
    );
    out.results = await safeList<ExamResult>(
      'exam_results',
      query(collection(db, 'exam_results'), where('user_id', '==', uid))
    );
    out.notifications = await safeList<AppNotification>(
      'notifications',
      query(collection(db, 'notifications'), where('user_id', '==', uid))
    );
    out.studySchedules = await safeList<StudySchedule>(
      'study_schedules',
      query(collection(db, 'study_schedules'), where('user_id', '==', uid))
    );
  }

  return out;
}

export async function seedInitialFirestoreIfAdmin(
  fbUser: FirebaseAuthUser,
  seed: {
    packages: PremiumPackage[];
    practicePackages: PracticePackage[];
    questions: Question[];
    materials: Material[];
    shortVideos: ShortVideo[];
    groupSessions: GroupSession[];
    announcements: AdminAnnouncement[];
    settings: AppSettings;
  }
): Promise<void> {
  if (!isFirebaseAdminUser(fbUser)) return;
  try {
    const settingsSnap = await getDoc(doc(db, 'app_settings', 'global'));
    if (settingsSnap.exists()) return;

    const batch = writeBatch(db);
    batch.set(doc(db, 'app_settings', 'global'), stripUndefined(seed.settings as unknown as Record<string, unknown>));

    for (const pkg of seed.packages) {
      batch.set(doc(db, 'packages', pkg.id), stripUndefined(pkg as unknown as Record<string, unknown>));
    }
    for (const pp of seed.practicePackages) {
      batch.set(doc(db, 'practice_packages', pp.id), stripUndefined(pp as unknown as Record<string, unknown>));
    }
    for (const mat of seed.materials) {
      batch.set(doc(db, 'materials', mat.id), stripUndefined(mat as unknown as Record<string, unknown>));
    }
    for (const vid of seed.shortVideos) {
      batch.set(doc(db, 'short_videos', vid.id), stripUndefined(vid as unknown as Record<string, unknown>));
    }
    for (const sess of seed.groupSessions) {
      batch.set(doc(db, 'group_sessions', sess.id), stripUndefined(sess as unknown as Record<string, unknown>));
    }
    for (const ann of seed.announcements) {
      batch.set(doc(db, 'announcements', ann.id), stripUndefined(ann as unknown as Record<string, unknown>));
    }
    await batch.commit();

    // Seed questions in chunks of 400 (Firestore batch limit is 500)
    for (let i = 0; i < seed.questions.length; i += 400) {
      const qBatch = writeBatch(db);
      const chunk = seed.questions.slice(i, i + 400);
      for (const q of chunk) {
        qBatch.set(doc(db, 'questions', q.id), stripUndefined(q as unknown as Record<string, unknown>));
      }
      await qBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'app_settings/global');
  }
}

export interface BackupRestorePayload {
  user?: User;
  users?: User[];
  adminDisplay?: { full_name: string; photo_url?: string };
  practice_packages?: PracticePackage[];
  questions?: Question[];
  materials?: Material[];
  settings?: AppSettings;
}

export async function restoreBackupDatasetToFirestore(
  fbUser: FirebaseAuthUser,
  backup: BackupRestorePayload
): Promise<{
  packagesCount: number;
  questionsCount: number;
  materialsCount: number;
  settingsUpdated: boolean;
  adminProfileUpdated: boolean;
  resolvedAdminUser?: User;
}> {
  if (!isFirebaseAdminUser(fbUser)) {
    throw new Error('Hanya Super Admin terverifikasi (loginbimbelasn@gmail.com) yang dapat melakukan sinkronisasi data penuh ke Firestore.');
  }

  let settingsUpdated = false;
  if (backup.settings) {
    await syncDoc(
      'app_settings',
      'global',
      backup.settings as unknown as Record<string, unknown>,
      OperationType.UPDATE
    );
    settingsUpdated = true;
  }

  const materialsCount =
    backup.materials && backup.materials.length > 0
      ? await syncDocsBatch(
          'materials',
          backup.materials.map(m => ({ id: m.id, data: m as unknown as Record<string, unknown> }))
        )
      : 0;

  const packagesCount =
    backup.practice_packages && backup.practice_packages.length > 0
      ? await syncDocsBatch(
          'practice_packages',
          backup.practice_packages.map(p => ({ id: p.id, data: p as unknown as Record<string, unknown> }))
        )
      : 0;

  const questionsCount =
    backup.questions && backup.questions.length > 0
      ? await syncDocsBatch(
          'questions',
          backup.questions.map(q => ({ id: q.id, data: q as unknown as Record<string, unknown> }))
        )
      : 0;

  let adminProfileUpdated = false;
  let resolvedAdminUser: User | undefined;
  const candidateAdmin =
    (backup.user && backup.user.email?.toLowerCase() === ADMIN_EMAIL ? backup.user : undefined) ||
    backup.users?.find(u => u.email?.toLowerCase() === ADMIN_EMAIL);

  if (candidateAdmin) {
    const nowIso = new Date().toISOString();
    resolvedAdminUser = {
      ...candidateAdmin,
      id: fbUser.uid,
      role: 'SUPER_ADMIN',
      membership_type: 'INTENSIF',
      account_status: 'ACTIVE',
      updated_at: nowIso,
    };
    await syncDoc(
      'users',
      fbUser.uid,
      toFirestoreUserPayload(resolvedAdminUser, fbUser.uid),
      OperationType.UPDATE
    );
    adminProfileUpdated = true;
  } else if (backup.adminDisplay?.full_name) {
    const nowIso = new Date().toISOString();
    const existingSnap = await getDoc(doc(db, 'users', fbUser.uid));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as User;
      if (isDefaultAdminPlaceholder(existingData.full_name)) {
        resolvedAdminUser = {
          ...existingData,
          id: fbUser.uid,
          full_name: backup.adminDisplay.full_name,
          photo_url: backup.adminDisplay.photo_url || existingData.photo_url,
          role: 'SUPER_ADMIN',
          membership_type: 'INTENSIF',
          account_status: 'ACTIVE',
          updated_at: nowIso,
        };
        await syncDoc(
          'users',
          fbUser.uid,
          toFirestoreUserPayload(resolvedAdminUser, fbUser.uid),
          OperationType.UPDATE
        );
        adminProfileUpdated = true;
      }
    }
  }

  return {
    packagesCount,
    questionsCount,
    materialsCount,
    settingsUpdated,
    adminProfileUpdated,
    resolvedAdminUser,
  };
}

interface AffiliateRequestDoc {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone?: string;
  referral_code: string;
  affiliate_motivation?: string;
  affiliate_terms_accepted_at?: string;
  affiliate_requested_at: string;
  status: 'PENDING';
}

export function subscribeToAdminUsersAndRegistrations(
  fbUser: FirebaseAuthUser,
  callbacks: {
    onUsersUpdate: (remoteUsers: User[]) => void;
    onNewRegisteredUser?: (user: User) => void;
  }
): () => void {
  if (!isFirebaseAdminUser(fbUser)) {
    return () => {};
  }

  let hasLoadedUsers = false;
  let latestRemoteUsers: User[] = [];
  let latestAffDocs: Array<{ id: string; data: AffiliateRequestDoc }> = [];
  const processingReqIds = new Set<string>();
  const processingAffIds = new Set<string>();
  const indexedEmails = new Set<string>();

  const processAffiliateDocs = async (docsList: Array<{ id: string; data: AffiliateRequestDoc }>) => {
    if (!hasLoadedUsers || docsList.length === 0) return;

    for (const item of docsList) {
      if (processingAffIds.has(item.id)) continue;
      processingAffIds.add(item.id);
      try {
        const req = item.data;
        const emailLower = (req.email || '').trim().toLowerCase();
        if (!emailLower || !req.referral_code) continue;

        let baseUser: User | undefined = latestRemoteUsers.find(
          u => u.id === req.user_id || (u.email || '').toLowerCase() === emailLower
        );

        if (!baseUser && req.user_id) {
          const regSnap = await getDoc(doc(db, 'registration_requests', req.user_id)).catch(() => null);
          if (regSnap && regSnap.exists()) {
            baseUser = regSnap.data() as User;
            await deleteDoc(doc(db, 'registration_requests', req.user_id)).catch(() => {});
          }
        }

        if (baseUser && baseUser.is_affiliate && baseUser.affiliate_status === 'APPROVED') {
          await deleteDoc(doc(db, 'affiliate_requests', item.id)).catch(() => {});
          continue;
        }

        const nowIso = new Date().toISOString();
        const targetId = baseUser?.id || req.user_id || item.id;
        const mergedUser: User = baseUser
          ? {
              ...baseUser,
              is_affiliate: false,
              affiliate_status: 'PENDING',
              referral_code: req.referral_code,
              affiliate_motivation: req.affiliate_motivation || baseUser.affiliate_motivation,
              affiliate_terms_accepted_at:
                req.affiliate_terms_accepted_at || baseUser.affiliate_terms_accepted_at || req.affiliate_requested_at,
              affiliate_requested_at: req.affiliate_requested_at,
              affiliate_rejection_reason: undefined,
              updated_at: nowIso,
            }
          : {
              id: targetId,
              full_name: req.full_name || 'Peserta CPNS',
              email: emailLower,
              phone: req.phone || '',
              photo_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(req.full_name || 'Peserta')}&background=2563eb&color=fff`,
              role: 'MEMBER',
              account_status: 'ACTIVE',
              membership_type: 'FREE',
              is_affiliate: false,
              affiliate_status: 'PENDING',
              referral_code: req.referral_code,
              affiliate_motivation: req.affiliate_motivation,
              affiliate_terms_accepted_at: req.affiliate_terms_accepted_at || req.affiliate_requested_at,
              affiliate_requested_at: req.affiliate_requested_at,
              created_at: req.affiliate_requested_at || nowIso,
              updated_at: nowIso,
            };

        await setDoc(
          doc(db, 'users', mergedUser.id),
          stripUndefined(toFirestoreUserPayload(mergedUser)),
          { merge: true }
        );
        await ensureRegisteredEmailIndex(mergedUser);
        await deleteDoc(doc(db, 'affiliate_requests', item.id)).catch(() => {});
      } catch (err) {
        console.warn('Failed to process affiliate_request:', item.id, err);
      } finally {
        processingAffIds.delete(item.id);
      }
    }
  };

  const unsubUsers = onSnapshot(
    collection(db, 'users'),
    snap => {
      const list = snap.docs.map(d => d.data() as User);
      hasLoadedUsers = true;
      latestRemoteUsers = list;
      callbacks.onUsersUpdate(list);

      if (latestAffDocs.length > 0) {
        void processAffiliateDocs(latestAffDocs);
      }

      // Best-effort ensure registered_emails index exists for every Firestore user
      for (const u of list) {
        const em = (u.email || '').toLowerCase();
        if (!em || indexedEmails.has(em)) continue;
        indexedEmails.add(em);
        void ensureRegisteredEmailIndex(u);
      }
    },
    error => {
      console.warn('Admin users live sync skipped:', error);
    }
  );

  const unsubRegistrations = onSnapshot(
    collection(db, 'registration_requests'),
    async snap => {
      if (snap.empty) return;
      for (const reqDoc of snap.docs) {
        if (processingReqIds.has(reqDoc.id)) continue;
        processingReqIds.add(reqDoc.id);
        try {
          const reqUser = reqDoc.data() as User;
          const emailLower = (reqUser.email || '').toLowerCase();
          const alreadyInUsers = latestRemoteUsers.some(
            u => u.id === reqUser.id || (u.email || '').toLowerCase() === emailLower
          );
          if (!alreadyInUsers) {
            const promotedUser: User = {
              ...reqUser,
              id: reqUser.id || reqDoc.id,
              role: 'MEMBER',
              membership_type: 'FREE',
              account_status: 'ACTIVE',
            };
            await setDoc(
              doc(db, 'users', promotedUser.id),
              stripUndefined(toFirestoreUserPayload(promotedUser, promotedUser.id)),
              { merge: true }
            );
            await ensureRegisteredEmailIndex(promotedUser);
            callbacks.onNewRegisteredUser?.(promotedUser);
          } else {
            const existing = latestRemoteUsers.find(
              u => u.id === reqUser.id || (u.email || '').toLowerCase() === emailLower
            );
            if (existing) {
              await ensureRegisteredEmailIndex(existing);
            }
          }
          await deleteDoc(doc(db, 'registration_requests', reqDoc.id)).catch(() => {});
        } catch (err) {
          console.warn('Failed to process registration_request:', reqDoc.id, err);
        } finally {
          processingReqIds.delete(reqDoc.id);
        }
      }
    },
    error => {
      console.warn('Admin registration_requests live sync skipped:', error);
    }
  );

  const unsubAffiliates = onSnapshot(
    collection(db, 'affiliate_requests'),
    snap => {
      latestAffDocs = snap.docs.map(d => ({
        id: d.id,
        data: d.data() as AffiliateRequestDoc,
      }));
      if (hasLoadedUsers && latestAffDocs.length > 0) {
        void processAffiliateDocs(latestAffDocs);
      }
    },
    error => {
      console.warn('Admin affiliate_requests live sync skipped:', error);
    }
  );

  return () => {
    unsubUsers();
    unsubRegistrations();
    unsubAffiliates();
  };
}


