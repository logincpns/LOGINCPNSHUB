import React, { useState, useMemo, useEffect } from 'react';
import {
  useApp,
  hasPaidQuestionAccess
} from '../../context/AppContext';
import {
  CalendarCheck2,
  CalendarPlus,
  Plus,
  Search,
  X,
  LayoutGrid,
  List,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Edit3,
  Trash2,
  Play,
  Lock,
  Check,
  Calendar,
  BookOpen,
  AlertCircle
} from 'lucide-react';
import {
  StudySchedule,
  StudySchedulePackageItem,
  QuestionCategory
} from '../../types';
import { KATEGORI_PRESET_ITEMS, kategoriPresetToScheduleItem } from '../../data/kategoriPresets';
import {
  buildDynamicMateriOptions,
  matchesDynamicMateri
} from '../../data/latihanTopics';

type ScheduleViewMode = 'GRID' | 'LIST';
type ScheduleStatusFilter = 'ALL' | 'PENDING' | 'COMPLETED';

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatScheduleDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export const StudyScheduleView: React.FC = () => {
  const {
    currentUser,
    practicePackages,
    studySchedules,
    pendingSchedulePackage,
    clearPendingSchedulePackage,
    addStudySchedule,
    updateStudySchedule,
    deleteStudySchedule,
    toggleStudyScheduleCompleted,
    addPackageToSchedule,
    removePackageFromSchedule,
    toggleSchedulePackageDone,
    startExamByPackage,
    startExamByType,
    setActiveView
  } = useApp();

  const isPremiumUser = hasPaidQuestionAccess(currentUser);

  // View & Filter states
  const [viewMode, setViewMode] = useState<ScheduleViewMode>('GRID');
  const [statusFilter, setStatusFilter] = useState<ScheduleStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Create / Edit Schedule Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<StudySchedule | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState(getTodayDateString());
  const [formStartTime, setFormStartTime] = useState('19:30');
  const [formEndTime, setFormEndTime] = useState('21:00');
  const [formNotes, setFormNotes] = useState('');
  const [formPackages, setFormPackages] = useState<StudySchedulePackageItem[]>([]);
  const [formError, setFormError] = useState('');

  // Package Picker Modal states (+ Paket Latihan)
  const [pickerScheduleId, setPickerScheduleId] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerType, setPickerType] = useState<'ALL' | 'LATIHAN' | 'TRYOUT' | 'KATEGORI'>('ALL');
  const [pickerCategory, setPickerCategory] = useState<'ALL' | QuestionCategory | 'CAMPURAN'>('ALL');
  const [pickerTopic, setPickerTopic] = useState<string>('ALL');

  // Delete confirmation modal
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  // Auto-open Create Modal when redirected from Try Out & Latihan with a pre-selected package
  useEffect(() => {
    if (pendingSchedulePackage) {
      setEditingSchedule(null);
      setFormTitle(`Latihan ${pendingSchedulePackage.title}`);
      setFormDate(getTodayDateString());
      setFormStartTime('19:30');
      setFormEndTime('21:00');
      setFormNotes('');
      setFormPackages([pendingSchedulePackage]);
      setFormError('');
      setIsFormOpen(true);
      clearPendingSchedulePackage();
    }
  }, [pendingSchedulePackage, clearPendingSchedulePackage]);

  // All schedules belonging to currentUser
  const mySchedules = useMemo(() => {
    if (!currentUser) return [];
    return studySchedules
      .filter(s => s.user_id === currentUser.id)
      .sort((a, b) => {
        // Incomplete first, then by scheduled_date ascending, then newest
        if (a.status !== b.status) return a.status === 'PENDING' ? -1 : 1;
        const dateCmp = (a.scheduled_date || '').localeCompare(b.scheduled_date || '');
        if (dateCmp !== 0) return dateCmp;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [studySchedules, currentUser]);

  const filteredSchedules = useMemo(() => {
    return mySchedules
      .filter(s => {
        if (statusFilter === 'ALL') return true;
        return s.status === statusFilter;
      })
      .filter(s => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          s.title.toLowerCase().includes(q) ||
          (s.notes && s.notes.toLowerCase().includes(q)) ||
          s.packages.some(p => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
        );
      });
  }, [mySchedules, statusFilter, searchQuery]);

  // Combined catalog of all selectable practice packages (Tryout Lengkap + Latihan Harian/Drill + Tryout Kategori)
  const allCatalogPackages = useMemo<StudySchedulePackageItem[]>(() => {
    const activeFromDb: StudySchedulePackageItem[] = practicePackages
      .filter(p => p.is_active !== false)
      .map(p => ({
        package_id: p.id,
        title: p.title,
        category: p.category,
        package_type: p.package_type,
        question_count: p.question_count,
        duration_minutes: p.duration_minutes,
        access_tier: p.access_tier
      }));

    const kategoriPresets = KATEGORI_PRESET_ITEMS.map(kategoriPresetToScheduleItem);

    return [...activeFromDb, ...kategoriPresets];
  }, [practicePackages]);

  const packageMetaLookup = useMemo(() => {
    const map = new Map<string, { subtitle?: string; description?: string; materi_group?: string }>();
    for (const p of practicePackages) {
      map.set(p.id, {
        subtitle: p.subtitle,
        description: p.description,
        materi_group: p.materi_group
      });
    }
    for (const k of KATEGORI_PRESET_ITEMS) {
      map.set(k.id, { subtitle: k.subtitle });
    }
    return map;
  }, [practicePackages]);

  const catalogByType = useMemo(() => {
    return allCatalogPackages.filter(p => {
      if (pickerType === 'ALL') return true;
      if (pickerType === 'LATIHAN') {
        return p.package_type === 'LATIHAN_HARIAN' || p.package_type === 'DRILL_KATEGORI';
      }
      if (pickerType === 'TRYOUT') {
        return p.package_type === 'TRYOUT_SKD' || p.package_type === 'TRYOUT_AKBAR';
      }
      return p.package_type === 'SIMULASI_KATEGORI';
    });
  }, [allCatalogPackages, pickerType]);

  const allPickerMateriOptions = useMemo(() => {
    return buildDynamicMateriOptions(
      catalogByType.map(item => {
        const meta = packageMetaLookup.get(item.package_id);
        return {
          category: item.category,
          title: item.title,
          subtitle: meta?.subtitle,
          materi_group: meta?.materi_group
        };
      }),
      'ALL'
    );
  }, [catalogByType, packageMetaLookup]);

  const availablePickerTopics = useMemo(() => {
    if (pickerCategory === 'ALL') return allPickerMateriOptions;
    return allPickerMateriOptions.filter(t => t.category === pickerCategory);
  }, [allPickerMateriOptions, pickerCategory]);

  const filteredCatalogPackages = useMemo(() => {
    return catalogByType
      .filter(p => {
        if (!pickerSearch.trim()) return true;
        const q = pickerSearch.toLowerCase();
        const meta = packageMetaLookup.get(p.package_id);
        return (
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (meta?.materi_group && meta.materi_group.toLowerCase().includes(q)) ||
          (meta?.subtitle && meta.subtitle.toLowerCase().includes(q)) ||
          (meta?.description && meta.description.toLowerCase().includes(q))
        );
      })
      .filter(p => {
        if (pickerCategory === 'ALL') return true;
        return p.category === pickerCategory;
      })
      .filter(p => {
        if (pickerTopic === 'ALL') return true;
        const meta = packageMetaLookup.get(p.package_id);
        return matchesDynamicMateri(
          {
            category: p.category,
            title: p.title,
            subtitle: meta?.subtitle,
            materi_group: meta?.materi_group
          },
          pickerTopic
        );
      })
      .sort((a, b) => a.title.localeCompare(b.title, 'id', { numeric: true, sensitivity: 'base' }));
  }, [catalogByType, packageMetaLookup, pickerSearch, pickerCategory, pickerTopic]);

  const activePickerSchedule = useMemo(
    () => mySchedules.find(s => s.id === pickerScheduleId) || null,
    [mySchedules, pickerScheduleId]
  );

  // Summary metrics
  const pendingCount = mySchedules.filter(s => s.status === 'PENDING').length;
  const completedCount = mySchedules.filter(s => s.status === 'COMPLETED').length;
  const totalScheduledPackages = mySchedules.reduce((acc, s) => acc + s.packages.length, 0);

  // Handlers
  const openCreateModal = () => {
    setEditingSchedule(null);
    setFormTitle('');
    setFormDate(getTodayDateString());
    setFormStartTime('19:30');
    setFormEndTime('21:00');
    setFormNotes('');
    setFormPackages([]);
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditModal = (sched: StudySchedule) => {
    setEditingSchedule(sched);
    setFormTitle(sched.title);
    setFormDate(sched.scheduled_date || getTodayDateString());
    setFormStartTime(sched.start_time || '');
    setFormEndTime(sched.end_time || '');
    setFormNotes(sched.notes || '');
    setFormPackages(sched.packages || []);
    setFormError('');
    setIsFormOpen(true);
  };

  const handleSaveScheduleForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formTitle.trim()) {
      setFormError('Judul jadwal latihan wajib diisi.');
      return;
    }
    if (!formDate) {
      setFormError('Tanggal pelaksanaan wajib dipilih.');
      return;
    }

    if (editingSchedule) {
      updateStudySchedule({
        ...editingSchedule,
        title: formTitle.trim(),
        scheduled_date: formDate,
        start_time: formStartTime.trim() || undefined,
        end_time: formEndTime.trim() || undefined,
        notes: formNotes.trim() || undefined,
        packages: formPackages
      });
      showToast('Jadwal latihan berhasil diperbarui.');
    } else {
      addStudySchedule({
        title: formTitle.trim(),
        scheduled_date: formDate,
        start_time: formStartTime.trim() || undefined,
        end_time: formEndTime.trim() || undefined,
        notes: formNotes.trim() || undefined,
        packages: formPackages
      });
      showToast('Jadwal latihan baru berhasil dibuat.');
    }
    setIsFormOpen(false);
  };

  const handleLaunchPackage = (item: StudySchedulePackageItem) => {
    const isLocked = (item.access_tier === 'PREMIUM' || item.access_tier === 'PLATINUM') && !isPremiumUser;
    if (isLocked) {
      setActiveView('premium');
      return;
    }

    if (item.package_type === 'SIMULASI_KATEGORI') {
      const preset = KATEGORI_PRESET_ITEMS.find(k => k.id === item.package_id);
      if (preset) {
        startExamByType(preset.examType, preset.examCategory);
        return;
      }
    }

    const pkg = practicePackages.find(p => p.id === item.package_id);
    if (pkg) {
      startExamByPackage(pkg);
      return;
    }

    // Fallback launch by category
    if (item.category === 'CAMPURAN') {
      startExamByType('TRYOUT_SKD_LENGKAP');
    } else {
      startExamByType('LATIHAN_HARIAN', item.category);
    }
  };

  const openPackagePicker = (scheduleId: string) => {
    setPickerScheduleId(scheduleId);
    setPickerSearch('');
    setPickerType('ALL');
    setPickerCategory('ALL');
    setPickerTopic('ALL');
  };

  const handleToggleCatalogPackage = (item: StudySchedulePackageItem) => {
    if (!activePickerSchedule) return;
    const exists = activePickerSchedule.packages.some(p => p.package_id === item.package_id);
    if (exists) {
      removePackageFromSchedule(activePickerSchedule.id, item.package_id);
    } else {
      addPackageToSchedule(activePickerSchedule.id, item);
    }
  };

  const getPackageTypeLabel = (pkgType: StudySchedulePackageItem['package_type']) => {
    if (pkgType === 'TRYOUT_SKD' || pkgType === 'TRYOUT_AKBAR') return 'Tryout';
    if (pkgType === 'SIMULASI_KATEGORI') return 'Kategori';
    return 'Latihan';
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-7xl mx-auto pb-10">
      {/* Top Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-blue-900 via-blue-800 to-sky-800 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-200 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/20">
            <CalendarCheck2 className="w-3 h-3" />
            <span>Agenda Belajar Mandiri SKD CPNS</span>
          </span>
          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight">
            Buat Jadwal Latihan
          </h1>
          <p className="text-xs text-sky-100 max-w-2xl leading-relaxed">
            Atur jadwal latihan harian Anda, tambahkan paket soal TWK, TIU, TKP, atau Try Out lengkap ke dalam jadwal, dan tandai selesai setelah dikerjakan.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2.5 rounded-xl bg-white hover:bg-sky-50 text-blue-900 text-xs sm:text-sm font-extrabold shadow-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
        >
          <CalendarPlus className="w-4 h-4 text-blue-700" />
          <span>+ Buat Jadwal Latihan</span>
        </button>
      </div>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-2xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="p-3.5 rounded-xl bg-white border border-slate-300/80 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Jadwal</span>
          <span className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 block">
            {mySchedules.length}
          </span>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-amber-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-amber-600 block">Belum Selesai</span>
          <span className="text-lg sm:text-xl font-extrabold text-amber-700 mt-0.5 block">
            {pendingCount}
          </span>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-emerald-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-emerald-600 block">Sudah Selesai</span>
          <span className="text-lg sm:text-xl font-extrabold text-emerald-700 mt-0.5 block">
            {completedCount}
          </span>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-blue-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-blue-600 block">Paket Terjadwal</span>
          <span className="text-lg sm:text-xl font-extrabold text-blue-800 mt-0.5 block">
            {totalScheduledPackages} Paket
          </span>
        </div>
      </div>

      {/* Toolbar: Search, Status Filter, View Mode Toggle (Grid Ringkas vs List Ke Bawah) */}
      <div className="p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-300/80 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Cari nama jadwal atau paket soal..."
              className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter Buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
            {(
              [
                { id: 'ALL', label: `Semua (${mySchedules.length})` },
                { id: 'PENDING', label: `Belum Selesai (${pendingCount})` },
                { id: 'COMPLETED', label: `Selesai (${completedCount})` }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-2 rounded-xl font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-blue-700 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* View Mode Switcher: Grid Ringkas vs List Ke Bawah */}
        <div className="flex items-center justify-between sm:justify-end gap-2 pt-1 lg:pt-0 border-t lg:border-t-0 border-slate-100">
          <span className="text-[11px] font-bold text-slate-500">Tampilan:</span>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('GRID')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'GRID'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid Ringkas</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LIST')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'LIST'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List Ke Bawah</span>
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {mySchedules.length === 0 ? (
        <div className="p-8 sm:p-10 rounded-2xl bg-white border border-slate-300/80 text-center space-y-3 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto border border-blue-200">
            <CalendarCheck2 className="w-7 h-7" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-extrabold text-slate-900">
              Belum Ada Jadwal Latihan
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Buat jadwal latihan pertama Anda untuk menyusun target harian belajar TWK, TIU, TKP, atau Try Out SKD. Anda juga bisa menambahkan paket soal langsung dari menu <strong>Try Out &amp; Latihan</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Jadwal Latihan Pertama</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('tryout-latihan')}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Jelajahi Paket Soal</span>
            </button>
          </div>
        </div>
      ) : filteredSchedules.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-2.5">
          <Search className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            Tidak ada jadwal latihan yang cocok dengan filter atau pencarian.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('ALL');
            }}
            className="px-4 py-1.5 bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            Reset Filter
          </button>
        </div>
      ) : viewMode === 'GRID' ? (
        /* ==================== MODE 1: TABEL GRID RINGKAS ==================== */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredSchedules.map(sched => {
            const isDone = sched.status === 'COMPLETED';
            const donePackagesCount = sched.packages.filter(p => p.is_done).length;

            return (
              <div
                key={sched.id}
                className={`p-4 rounded-2xl bg-white border shadow-xs flex flex-col justify-between gap-3 transition-all ${
                  isDone
                    ? 'border-emerald-300 bg-emerald-50/20'
                    : 'border-slate-300/80 hover:border-blue-400'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Top Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide ${
                            isDone
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isDone ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Selesai</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3 h-3" />
                              <span>Belum Selesai</span>
                            </>
                          )}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-blue-600" />
                          <span>{formatScheduleDate(sched.scheduled_date)}</span>
                        </span>
                      </div>

                      <h3
                        className={`font-extrabold text-sm sm:text-[15px] leading-snug break-words ${
                          isDone ? 'text-slate-600 line-through' : 'text-slate-900'
                        }`}
                      >
                        {sched.title}
                      </h3>

                      {(sched.start_time || sched.end_time) && (
                        <p className="text-[11px] font-semibold text-blue-700 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>
                            {sched.start_time || '--:--'}
                            {sched.end_time ? ` – ${sched.end_time}` : ''} WIB
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(sched)}
                        title="Edit Jadwal"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(sched.id)}
                        title="Hapus Jadwal"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {sched.notes && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 leading-relaxed break-words">
                      {sched.notes}
                    </p>
                  )}

                  {/* Paket Soal List Inside Schedule */}
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-slate-700">
                        Paket Soal ({sched.packages.length})
                        {sched.packages.length > 0 && (
                          <span className="ml-1 font-semibold text-slate-400">
                            · {donePackagesCount}/{sched.packages.length} selesai
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => openPackagePicker(sched.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-extrabold cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Paket Latihan</span>
                      </button>
                    </div>

                    {sched.packages.length === 0 ? (
                      <div className="p-3 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center">
                        <p className="text-[11px] text-slate-500">
                          Belum ada paket soal di jadwal ini. Klik <strong>+ Paket Latihan</strong> untuk memilih.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                        {sched.packages.map(item => {
                          const itemLocked =
                            (item.access_tier === 'PREMIUM' || item.access_tier === 'PLATINUM') &&
                            !isPremiumUser;
                          return (
                            <div
                              key={item.package_id}
                              className={`p-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                                item.is_done
                                  ? 'bg-emerald-50/70 border-emerald-200'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleSchedulePackageDone(sched.id, item.package_id)}
                                title={item.is_done ? 'Tandai belum dikerjakan' : 'Tandai paket selesai'}
                                className="shrink-0 text-slate-400 hover:text-emerald-600 cursor-pointer"
                              >
                                {item.is_done ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                ) : (
                                  <Circle className="w-4 h-4" />
                                )}
                              </button>

                              <div className="flex-1 min-w-0">
                                <p
                                  className={`font-bold text-[11px] leading-snug break-words ${
                                    item.is_done ? 'text-slate-500 line-through' : 'text-slate-900'
                                  }`}
                                >
                                  {item.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-slate-500 font-semibold">
                                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-extrabold">
                                    {item.category === 'CAMPURAN' ? 'SKD' : item.category}
                                  </span>
                                  <span>{item.question_count} Soal</span>
                                  <span>· {item.duration_minutes} Menit</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleLaunchPackage(item)}
                                  title={itemLocked ? 'Buka Akses Premium' : 'Kerjakan Paket'}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                                    itemLocked
                                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                                  }`}
                                >
                                  {itemLocked ? (
                                    <Lock className="w-3 h-3" />
                                  ) : (
                                    <Play className="w-3 h-3 fill-current" />
                                  )}
                                  <span>{itemLocked ? 'Buka' : 'Kerjakan'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removePackageFromSchedule(sched.id, item.package_id)}
                                  title="Hapus paket dari jadwal ini"
                                  className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Action Footer */}
                <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleStudyScheduleCompleted(sched.id)}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isDone
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-slate-100 hover:bg-emerald-600 text-slate-800 hover:text-white border border-slate-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isDone ? 'Sudah Selesai (Aktifkan Lagi)' : 'Tandai Selesai'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ==================== MODE 2: TABEL LIST KE BAWAH ==================== */
        <div className="bg-white rounded-2xl border border-slate-300/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3.5 w-10 text-center">No</th>
                  <th className="py-3 px-3.5 min-w-[160px]">Tanggal &amp; Jam</th>
                  <th className="py-3 px-3.5 min-w-[210px]">Nama Jadwal &amp; Catatan</th>
                  <th className="py-3 px-3.5 min-w-[290px]">Paket Soal Latihan</th>
                  <th className="py-3 px-3.5 w-32 text-center">Status</th>
                  <th className="py-3 px-3.5 w-44 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredSchedules.map((sched, index) => {
                  const isDone = sched.status === 'COMPLETED';
                  return (
                    <tr
                      key={sched.id}
                      className={`align-top transition-colors ${
                        isDone ? 'bg-emerald-50/25' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-3 px-3.5 text-center font-bold text-slate-500">
                        {index + 1}
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{formatScheduleDate(sched.scheduled_date)}</span>
                        </div>
                        {(sched.start_time || sched.end_time) && (
                          <div className="text-[11px] font-semibold text-blue-700 mt-0.5 flex items-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {sched.start_time || '--:--'}
                              {sched.end_time ? ` – ${sched.end_time}` : ''} WIB
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3.5">
                        <p
                          className={`font-extrabold text-xs sm:text-[13px] break-words ${
                            isDone ? 'text-slate-500 line-through' : 'text-slate-900'
                          }`}
                        >
                          {sched.title}
                        </p>
                        {sched.notes && (
                          <p className="text-[11px] text-slate-600 mt-1 break-words">{sched.notes}</p>
                        )}
                      </td>

                      <td className="py-3 px-3.5">
                        <div className="space-y-1.5">
                          {sched.packages.map(item => {
                            const itemLocked =
                              (item.access_tier === 'PREMIUM' || item.access_tier === 'PLATINUM') &&
                              !isPremiumUser;
                            return (
                              <div
                                key={item.package_id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleSchedulePackageDone(sched.id, item.package_id)}
                                    className="shrink-0 text-slate-400 hover:text-emerald-600 cursor-pointer"
                                    title="Tandai paket selesai"
                                  >
                                    {item.is_done ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Circle className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <span
                                    className={`font-bold text-[11px] truncate max-w-[200px] ${
                                      item.is_done ? 'text-slate-400 line-through' : 'text-slate-800'
                                    }`}
                                    title={item.title}
                                  >
                                    {item.title}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[9px] font-extrabold shrink-0">
                                    {item.category === 'CAMPURAN' ? 'SKD' : item.category}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleLaunchPackage(item)}
                                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer ${
                                      itemLocked
                                        ? 'bg-amber-500 text-slate-950'
                                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                                    }`}
                                  >
                                    {itemLocked ? 'Buka' : 'Kerjakan'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removePackageFromSchedule(sched.id, item.package_id)}
                                    title="Hapus paket dari jadwal"
                                    className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => openPackagePicker(sched.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-extrabold cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Paket Latihan</span>
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => toggleStudyScheduleCompleted(sched.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                            isDone
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-amber-100 text-amber-800 hover:bg-emerald-600 hover:text-white border border-amber-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isDone ? 'Selesai' : 'Tandai Selesai'}</span>
                        </button>
                      </td>

                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(sched)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-blue-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(sched.id)}
                            className="px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== MODAL BUAT / EDIT JADWAL LATIHAN ==================== */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/75 backdrop-blur-xs"
          onClick={() => setIsFormOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">
                  {editingSchedule ? 'Edit Jadwal Latihan' : 'Buat Jadwal Latihan Baru'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tentukan hari, jam belajar, dan paket soal yang ingin dikerjakan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveScheduleForm} className="p-4 space-y-3.5 text-xs">
              {formError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Judul Jadwal Latihan</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="Misal: Drill TWK Nasionalisme & TIU Numerik"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Tanggal Latihan</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Jam Mulai</label>
                  <input
                    type="time"
                    value={formStartTime}
                    onChange={e => setFormStartTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Jam Selesai</label>
                  <input
                    type="time"
                    value={formEndTime}
                    onChange={e => setFormEndTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Catatan / Target (Opsional)</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  placeholder="Misal: Target minimal skor TWK 110 & review pembahasan soal salah"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              {formPackages.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <span className="font-bold text-slate-700 block">
                    Paket Soal Terpasang ({formPackages.length})
                  </span>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {formPackages.map(pkg => (
                      <div
                        key={pkg.package_id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200"
                      >
                        <span className="font-bold text-blue-950 truncate">{pkg.title}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormPackages(prev =>
                              prev.filter(item => item.package_id !== pkg.package_id)
                            )
                          }
                          className="text-blue-700 hover:text-red-600 p-0.5 cursor-pointer shrink-0"
                          title="Hapus paket"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingSchedule ? 'Simpan Perubahan' : 'Simpan Jadwal'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL PICKER "+ PAKET LATIHAN" ==================== */}
      {activePickerSchedule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/75 backdrop-blur-xs"
          onClick={() => setPickerScheduleId(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div className="min-w-0 pr-2">
                <h3 className="font-extrabold text-sm text-slate-900">
                  Pilih Paket Soal Latihan
                </h3>
                <p className="text-[11px] text-slate-600 truncate">
                  Jadwal: <strong>{activePickerSchedule.title}</strong> ({activePickerSchedule.packages.length} paket dipilih)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerScheduleId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Filters */}
            <div className="p-3 sm:p-4 border-b border-slate-200 bg-white space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={e => setPickerSearch(e.target.value)}
                  placeholder="Cari nama paket latihan, materi TWK, TIU, TKP, atau Try Out..."
                  className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-500 focus:bg-white"
                />
                {pickerSearch && (
                  <button
                    type="button"
                    onClick={() => setPickerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <select
                  aria-label="Filter Jenis Paket"
                  value={pickerType}
                  onChange={e => {
                    setPickerType(e.target.value as any);
                    setPickerTopic('ALL');
                  }}
                  className="py-1.5 px-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-700 cursor-pointer"
                >
                  <option value="ALL">Semua Jenis Paket</option>
                  <option value="LATIHAN">Latihan Harian &amp; Drill</option>
                  <option value="TRYOUT">Try Out Lengkap (110 Soal)</option>
                  <option value="KATEGORI">Tryout Kategori &amp; Spesialis</option>
                </select>

                <select
                  aria-label="Filter Kategori Utama"
                  value={pickerCategory}
                  onChange={e => {
                    setPickerCategory(e.target.value as any);
                    setPickerTopic('ALL');
                  }}
                  className="py-1.5 px-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-700 cursor-pointer"
                >
                  <option value="ALL">Semua Kategori (TWK/TIU/TKP)</option>
                  <option value="TWK">TWK</option>
                  <option value="TIU">TIU</option>
                  <option value="TKP">TKP</option>
                  <option value="CAMPURAN">SKD Campuran</option>
                </select>

                <select
                  aria-label="Filter Sub-Kategori Soal"
                  value={pickerTopic}
                  onChange={e => {
                    const nextTopicId = e.target.value;
                    setPickerTopic(nextTopicId);
                    if (nextTopicId !== 'ALL' && pickerCategory === 'ALL') {
                      const matchedTopic = allPickerMateriOptions.find(t => t.id === nextTopicId);
                      if (matchedTopic) {
                        setPickerCategory(matchedTopic.category);
                      }
                    }
                  }}
                  disabled={pickerCategory === 'CAMPURAN'}
                  className="py-1.5 px-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="ALL">
                    {pickerCategory === 'TWK'
                      ? 'Semua Materi TWK'
                      : pickerCategory === 'TIU'
                      ? 'Semua Materi TIU'
                      : pickerCategory === 'TKP'
                      ? 'Semua Materi TKP'
                      : pickerCategory === 'CAMPURAN'
                      ? 'Semua Paket SKD Campuran'
                      : 'Semua Materi Bank Soal'}
                  </option>
                  {pickerCategory === 'ALL' ? (
                    (['TWK', 'TIU', 'TKP'] as const).map(cat => {
                      const catItems = allPickerMateriOptions.filter(t => t.category === cat);
                      if (catItems.length === 0) return null;
                      return (
                        <optgroup key={cat} label={`Materi ${cat}`}>
                          {catItems.map(topic => (
                            <option key={topic.id} value={topic.id}>
                              {topic.label} ({topic.count})
                            </option>
                          ))}
                        </optgroup>
                      );
                    })
                  ) : (
                    availablePickerTopics.map(topic => (
                      <option key={topic.id} value={topic.id}>
                        {topic.label} ({topic.count})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* Catalog List */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2 bg-slate-50/70">
              {filteredCatalogPackages.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Tidak ada paket soal yang cocok dengan filter pencarian.
                </div>
              ) : (
                filteredCatalogPackages.map(item => {
                  const isAdded = activePickerSchedule.packages.some(
                    p => p.package_id === item.package_id
                  );

                  return (
                    <div
                      key={`${item.package_type}-${item.package_id}`}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                        isAdded
                          ? 'bg-emerald-50/80 border-emerald-300'
                          : 'bg-white border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-extrabold uppercase">
                            {getPackageTypeLabel(item.package_type)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-extrabold uppercase">
                            {item.category === 'CAMPURAN' ? 'SKD' : item.category}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                              item.access_tier === 'GRATIS'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.access_tier === 'PLATINUM'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {item.access_tier}
                          </span>
                        </div>
                        <p className="font-extrabold text-xs sm:text-sm text-slate-900 break-words">
                          {item.title}
                        </p>
                        <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3 h-3 text-blue-600" />
                            {item.question_count} Soal
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-sky-600" />
                            {item.duration_minutes} Menit
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleCatalogPackage(item)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                          isAdded
                            ? 'bg-emerald-600 hover:bg-red-600 text-white'
                            : 'bg-blue-700 hover:bg-blue-800 text-white'
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Terpilih (Hapus)</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambahkan</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-slate-600">
                {activePickerSchedule.packages.length} paket terpasang di jadwal ini
              </span>
              <button
                type="button"
                onClick={() => setPickerScheduleId(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL KONFIRMASI HAPUS JADWAL ==================== */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="font-extrabold text-sm text-slate-900">Hapus Jadwal Latihan?</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Jadwal latihan beserta daftar paket soal di dalamnya akan dihapus dari agenda Anda.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteStudySchedule(confirmDeleteId);
                  setConfirmDeleteId(null);
                  showToast('Jadwal latihan berhasil dihapus.');
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
