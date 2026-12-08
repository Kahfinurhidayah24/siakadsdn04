/**
 * Mesin perhitungan Simple Additive Weighting (SAW)
 * untuk Sistem Pendukung Keputusan Evaluasi Rapor Siswa.
 *
 * Tahapan:
 *  1. Menentukan kriteria (Cj), jenis (benefit/cost) dan bobot (Wj)
 *  2. Menyusun matriks keputusan X (alternatif x kriteria)
 *  3. Normalisasi matriks X -> R
 *       benefit : r_ij = x_ij / max_i(x_ij)
 *       cost    : r_ij = min_i(x_ij) / x_ij
 *  4. Nilai preferensi  V_i = sum_j ( w_j * r_ij )
 *  5. Perankingan: V terbesar = peringkat 1
 */

export type CriterionType = 'benefit' | 'cost';

export interface SawCriterion {
  id: string;
  code: string;        // C1..Cn
  name: string;
  type: CriterionType;
  weight: number;      // 0..1 (akan dinormalkan agar total = 1)
  unit: string;
  description: string;
}

export interface SawAlternative {
  id: string;          // studentId
  nis: string;
  nisn: string;
  name: string;
  classId: string;
  values: Record<string, number>; // criterionId -> nilai mentah
  notes?: string[];    // catatan data (mis. presensi belum ada)
}

export interface SawCategory {
  label: string;
  min: number;
  tone: 'emerald' | 'sky' | 'amber' | 'rose';
  recommendation: string;
}

export const SAW_CATEGORIES: SawCategory[] = [
  { label: 'Sangat Baik', min: 0.9, tone: 'emerald', recommendation: 'Pertahankan capaian; layak diberi penguatan/pengayaan dan dipertimbangkan sebagai siswa berprestasi.' },
  { label: 'Baik', min: 0.8, tone: 'sky', recommendation: 'Capaian baik; dorong peningkatan pada kriteria yang masih rendah.' },
  { label: 'Cukup', min: 0.7, tone: 'amber', recommendation: 'Perlu pendampingan guru kelas dan komunikasi dengan orang tua.' },
  { label: 'Perlu Pembinaan', min: 0, tone: 'rose', recommendation: 'Prioritas pembinaan: remedial, bimbingan khusus, dan pemantauan kehadiran/kedisiplinan.' },
];

export const categorize = (v: number): SawCategory =>
  SAW_CATEGORIES.find(c => v >= c.min) || SAW_CATEGORIES[SAW_CATEGORIES.length - 1];

export const DEFAULT_CRITERIA: SawCriterion[] = [
  { id: 'nilai_akhir', code: 'C1', name: 'Rata-rata Nilai Akhir Rapor', type: 'benefit', weight: 0.35, unit: 'poin', description: 'Rata-rata nilai akhir seluruh mata pelajaran pada semester terpilih.' },
  { id: 'formatif', code: 'C2', name: 'Rata-rata Nilai Formatif', type: 'benefit', weight: 0.15, unit: 'poin', description: 'Rata-rata nilai formatif/tugas harian (keaktifan belajar).' },
  { id: 'kehadiran', code: 'C3', name: 'Persentase Kehadiran', type: 'benefit', weight: 0.25, unit: '%', description: 'Jumlah hari Hadir dibanding seluruh catatan presensi.' },
  { id: 'prestasi', code: 'C4', name: 'Poin Prestasi', type: 'benefit', weight: 0.10, unit: 'poin', description: 'Akumulasi poin prestasi berdasarkan tingkat (Sekolah=1 ... Internasional=6).' },
  { id: 'pelanggaran', code: 'C5', name: 'Poin Pelanggaran', type: 'cost', weight: 0.15, unit: 'poin', description: 'Akumulasi poin pelanggaran tata tertib (semakin kecil semakin baik).' },
];

export const ACHIEVEMENT_LEVEL_POINTS: Record<string, number> = {
  Sekolah: 1, Kecamatan: 2, Kota: 3, Provinsi: 4, Nasional: 5, Internasional: 6,
};

export interface SawResultRow {
  alt: SawAlternative;
  normalized: Record<string, number>;   // r_ij
  weighted: Record<string, number>;     // w_j * r_ij
  score: number;                        // V_i
  rank: number;
  category: SawCategory;
}

export interface SawComputation {
  criteria: SawCriterion[];             // bobot sudah dinormalkan (total = 1)
  extremes: Record<string, { max: number; min: number }>;
  rows: SawResultRow[];                 // terurut berdasarkan peringkat
}

export const sumWeights = (criteria: SawCriterion[]) =>
  criteria.reduce((s, c) => s + (Number(c.weight) || 0), 0);

export const normalizeWeights = (criteria: SawCriterion[]): SawCriterion[] => {
  const total = sumWeights(criteria);
  if (total <= 0) {
    const eq = 1 / criteria.length;
    return criteria.map(c => ({ ...c, weight: eq }));
  }
  return criteria.map(c => ({ ...c, weight: (Number(c.weight) || 0) / total }));
};

/** Normalisasi satu nilai sesuai jenis kriteria. */
export const normalizeValue = (x: number, type: CriterionType, max: number, min: number): number => {
  if (type === 'benefit') return max > 0 ? x / max : 0;
  // cost: min / x ; bila x = 0 (nilai terbaik) maka r = 1
  if (x <= 0) return 1;
  return min / x;
};

export const computeSaw = (alternatives: SawAlternative[], rawCriteria: SawCriterion[]): SawComputation => {
  const criteria = normalizeWeights(rawCriteria);

  const extremes: SawComputation['extremes'] = {};
  criteria.forEach(c => {
    const vals = alternatives.map(a => a.values[c.id] ?? 0);
    extremes[c.id] = {
      max: vals.length ? Math.max(...vals) : 0,
      min: vals.length ? Math.min(...vals) : 0,
    };
  });

  const unsorted = alternatives.map(alt => {
    const normalized: Record<string, number> = {};
    const weighted: Record<string, number> = {};
    let score = 0;
    criteria.forEach(c => {
      const x = alt.values[c.id] ?? 0;
      const r = normalizeValue(x, c.type, extremes[c.id].max, extremes[c.id].min);
      normalized[c.id] = r;
      weighted[c.id] = r * c.weight;
      score += weighted[c.id];
    });
    return { alt, normalized, weighted, score, rank: 0, category: categorize(score) };
  });

  // Urutkan: V desc, lalu nilai akhir desc, lalu nama
  unsorted.sort((a, b) =>
    b.score - a.score ||
    (b.alt.values.nilai_akhir ?? 0) - (a.alt.values.nilai_akhir ?? 0) ||
    a.alt.name.localeCompare(b.alt.name)
  );

  // Peringkat kompetisi (nilai V sama (4 desimal) = peringkat sama)
  let lastScore = NaN;
  let lastRank = 0;
  unsorted.forEach((row, i) => {
    const s = Math.round(row.score * 10000);
    if (s !== lastScore) { lastRank = i + 1; lastScore = s; }
    row.rank = lastRank;
    row.category = categorize(row.score);
  });

  return { criteria, extremes, rows: unsorted };
};
