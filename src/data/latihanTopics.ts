import { PracticePackage, QuestionCategory } from '../types';

export interface DynamicMateriOption {
  id: string; // `${category}::${normalizedLabel}`
  label: string;
  category: QuestionCategory | 'CAMPURAN';
  count: number;
}

/**
 * Extracts a concise broad-stroke ("garis besar") Filter Materi label from a Super Admin Bank Soal package.
 * - Uses explicit `pkg.materi_group` if manually specified by Super Admin.
 * - Groups numbered/variant titles (e.g., "1 TIU VERBAL", "2 TIU VERBAL (INDUKTIF)", "TWK 3 : BELA NEGARA (SOAL HOTS)")
 *   into a single clean broad topic such as "TIU - Verbal", "TWK - Bela Negara", "TKP - Pelayanan Publik".
 */
export function extractPackageMateriLabel(
  pkg: Pick<PracticePackage, 'category' | 'title' | 'subtitle' | 'materi_group'>
): string {
  const explicit = pkg.materi_group?.trim();
  if (explicit) return explicit;

  const titleLower = (pkg.title || '').toLowerCase();
  const hay = `${pkg.title || ''} ${pkg.subtitle || ''}`.toLowerCase();

  if (pkg.category === 'TWK') {
    if (/\bbela\s*negara\b|pertahanan\s*negara/.test(hay)) return 'TWK - Bela Negara';
    if (/\bintegritas\b|anti[\s-]*korupsi|gratifikasi/.test(hay)) return 'TWK - Integritas';
    if (/\bnasionalisme\b|cinta\s*tanah\s*air|sejarah\s*perjuangan/.test(hay)) return 'TWK - Nasionalisme';
    if (/pilar\s*(negara|kebangsaan)|\bpancasila\b|\buud\b|bhin?neka|\bnkri\b/.test(hay)) return 'TWK - Pilar Negara';
    if (/bahasa\s*indonesia|kalimat\s*efektif|\beyd\b|\bpuebi\b|\bejaan\b/.test(hay)) return 'TWK - Bahasa Indonesia';
  }

  if (pkg.category === 'TIU') {
    // Check Figural before Verbal because titles like "8 TIU FIGURAL : MODEL ANALOGI" contain "ANALOGI"
    if (/\bfigural\b|pola\s*bentuk|\bmatrix\b|\bmatriks\b|\bserial\b|pencerminan/.test(hay)) return 'TIU - Figural';
    if (/\bnumerik\b|berhitung|\bderet\b|perbandingan|\baljabar\b|\bpecahan\b|kuantitatif|hasil\s*operasi|kecepatan/.test(hay)) return 'TIU - Numerik';
    if (/\bverbal\b|silogisme|penalaran\s*logis|\banalitis\b|\banalogi\b|induktif|deduktif|\bpremis\b|\bsinonim\b|\bantonim\b/.test(hay)) return 'TIU - Verbal';
    if (/kecukupan\s*data|statistika/.test(hay)) return 'TIU - Kecukupan Data';
  }

  if (pkg.category === 'TKP') {
    if (/anti[\s-]*radikalisme|\bradikalisme\b/.test(hay)) return 'TKP - Anti-Radikalisme';
    if (/pelayanan\s*publik|keramahan/.test(hay)) return 'TKP - Pelayanan Publik';
    if (/jejaring\s*kerja|kolaborasi/.test(hay)) return 'TKP - Jejaring Kerja';
    if (/sosial\s*budaya/.test(hay)) return 'TKP - Sosial Budaya';
    if (/\btik\b|teknologi\s*informasi/.test(hay)) return 'TKP - TIK';
    if (/\bprofesionalisme\b/.test(hay)) return 'TKP - Profesionalisme';
    if (/\bcampuran\b/.test(titleLower)) return 'TKP - Campuran';
  }

  // Fallback for any custom package title not matching the canonical broad themes above:
  // Strip numbers, part tags (#1), parenthetical remarks like (SOAL HOTS), and extra sub-details
  let clean = (pkg.title || '').trim().replace(/\s+/g, ' ');
  clean = clean.replace(/\([^)]*\)?/g, '').trim(); // remove parenthetical notes e.g. "(SOAL HOTS)"
  clean = clean.replace(/#\d+/g, '').trim(); // remove #1, #2
  clean = clean.replace(/^(?:latihan\s+)?(?:twk|tiu|tkp)?\s*\d*\s*[:\-–—]?\s*/i, '').trim();
  clean = clean.replace(/^\d+\s*(?:twk|tiu|tkp)\s*[:\-–—]?\s*/i, '').trim();
  clean = clean.replace(/\s*[:\-–—]\s*$/, '').trim();

  if (!clean) {
    return pkg.category === 'CAMPURAN' ? 'SKD Lengkap' : `${pkg.category} - Umum`;
  }
  return pkg.category === 'CAMPURAN' ? clean : `${pkg.category} - ${clean}`;
}

export function getPackageMateriId(
  pkg: Pick<PracticePackage, 'category' | 'title' | 'subtitle' | 'materi_group'>
): string {
  const label = extractPackageMateriLabel(pkg);
  return `${pkg.category}::${label.toUpperCase()}`;
}

export function buildDynamicMateriOptions(
  packages: Array<Pick<PracticePackage, 'category' | 'title' | 'subtitle' | 'materi_group'>>,
  categoryFilter: 'ALL' | QuestionCategory | 'CAMPURAN' = 'ALL'
): DynamicMateriOption[] {
  const scoped =
    categoryFilter === 'ALL'
      ? packages
      : packages.filter(p => p.category === categoryFilter);

  const map = new Map<string, DynamicMateriOption>();

  for (const pkg of scoped) {
    const label = extractPackageMateriLabel(pkg);
    const id = `${pkg.category}::${label.toUpperCase()}`;
    const existing = map.get(id);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(id, {
        id,
        label,
        category: pkg.category,
        count: 1
      });
    }
  }

  const catRank: Record<string, number> = {
    TWK: 1,
    TIU: 2,
    TKP: 3,
    CAMPURAN: 4
  };

  return Array.from(map.values()).sort((a, b) => {
    const rankDiff = (catRank[a.category] || 9) - (catRank[b.category] || 9);
    if (rankDiff !== 0) return rankDiff;
    return a.label.localeCompare(b.label, 'id', { numeric: true, sensitivity: 'base' });
  });
}

export function matchesDynamicMateri(
  pkg: Pick<PracticePackage, 'category' | 'title' | 'subtitle' | 'materi_group'>,
  selectedMateriId: string
): boolean {
  if (!selectedMateriId || selectedMateriId === 'ALL') return true;
  return getPackageMateriId(pkg) === selectedMateriId;
}
