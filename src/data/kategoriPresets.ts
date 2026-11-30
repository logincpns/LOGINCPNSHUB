import type { ExamType, PackageAccessTier, QuestionCategory, StudySchedulePackageItem } from '../types';

export interface KategoriPresetItem {
  id: string;
  category: 'SKD' | 'TWK' | 'TIU' | 'TKP';
  tier: 'PREMIUM' | 'GRATIS';
  title: string;
  subtitle: string;
  soal: number;
  menit: number;
  peserta: number;
  examType: ExamType;
  examCategory?: QuestionCategory;
}

export const KATEGORI_PRESET_ITEMS: KategoriPresetItem[] = [
  {
    id: 'sim-akbar',
    category: 'SKD',
    tier: 'PREMIUM',
    title: 'Try Out Akbar Nasional SKD CPNS 2026',
    subtitle: 'Simulasi CAT BKN 110 Soal TWK, TIU, TKP',
    soal: 110,
    menit: 100,
    peserta: 14820,
    examType: 'TRYOUT_SKD_LENGKAP'
  },
  {
    id: 'sim-twk',
    category: 'TWK',
    tier: 'PREMIUM',
    title: 'Try Out Spesialis TWK HOTS Penalaran',
    subtitle: 'Integritas, Pilar Kebangsaan & UUD 1945',
    soal: 30,
    menit: 25,
    peserta: 8930,
    examType: 'TRYOUT_KATEGORI',
    examCategory: 'TWK'
  },
  {
    id: 'sim-tiu',
    category: 'TIU',
    tier: 'PREMIUM',
    title: 'Try Out Drill TIU Numerik & Silogisme',
    subtitle: 'Berhitung Cepat, Deret & Logika Analitis',
    soal: 35,
    menit: 35,
    peserta: 11250,
    examType: 'TRYOUT_KATEGORI',
    examCategory: 'TIU'
  },
  {
    id: 'sim-tkp',
    category: 'TKP',
    tier: 'PREMIUM',
    title: 'Try Out TKP Anti-Radikalisme & Integritas',
    subtitle: 'Studi Kasus Etika ASN Pembobotan Skor 1-5',
    soal: 45,
    menit: 40,
    peserta: 9740,
    examType: 'TRYOUT_KATEGORI',
    examCategory: 'TKP'
  },
  {
    id: 'sim-mini',
    category: 'SKD',
    tier: 'GRATIS',
    title: 'Mini Try Out Sprint (15 Soal Kilat)',
    subtitle: 'Latihan Cepat 5 TWK + 5 TIU + 5 TKP',
    soal: 15,
    menit: 15,
    peserta: 16400,
    examType: 'LATIHAN_HARIAN',
    examCategory: 'TWK'
  }
];

export function kategoriPresetToScheduleItem(sim: KategoriPresetItem): StudySchedulePackageItem {
  return {
    package_id: sim.id,
    title: sim.title,
    category: sim.category === 'SKD' ? 'CAMPURAN' : sim.category,
    package_type: 'SIMULASI_KATEGORI',
    question_count: sim.soal,
    duration_minutes: sim.menit,
    access_tier: sim.tier as PackageAccessTier
  };
}
