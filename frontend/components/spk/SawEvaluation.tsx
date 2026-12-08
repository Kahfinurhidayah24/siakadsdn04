import React, { useMemo, useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { useSchool } from '../../context/SchoolContext';
import { ALL_36_CLASSES } from '../../../shared/initialData';
import {
  SawCriterion, SawAlternative, DEFAULT_CRITERIA, ACHIEVEMENT_LEVEL_POINTS,
  SAW_CATEGORIES, computeSaw, sumWeights, normalizeWeights
} from '../../utils/saw';
import {
  Calculator, Trophy, SlidersHorizontal, RotateCcw, Download, Printer,
  ChevronDown, ChevronUp, AlertTriangle, Info, ShieldAlert, Search
} from 'lucide-react';

type TabId = 'ranking' | 'matrix' | 'normal' | 'metode';

const STORAGE_KEY = 'siakad_lb04_saw_criteria';

const toneClass: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  sky: 'bg-sky-50 text-sky-700 border-sky-300',
  amber: 'bg-amber-50 text-amber-700 border-amber-300',
  rose: 'bg-rose-50 text-rose-700 border-rose-300',
};

const fmt = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : '-');

const loadCriteria = (): SawCriterion[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CRITERIA;
    const saved = JSON.parse(raw) as Pick<SawCriterion, 'id' | 'weight' | 'type'>[];
    return DEFAULT_CRITERIA.map(c => {
      const s = saved.find(x => x.id === c.id);
      return s ? { ...c, weight: Number(s.weight) || 0, type: s.type === 'cost' ? 'cost' : 'benefit' } : c;
    });
  } catch {
    return DEFAULT_CRITERIA;
  }
};

export const SawEvaluation: React.FC = () => {
  const { currentUser, students, grades, attendance, achievements, violations, academicYear, semester, schoolProfile } = useSchool();

  const isWali = currentUser.role === 'guru' && !!currentUser.isWaliKelas;
  const hasAccess = currentUser.role === 'admin' || currentUser.role === 'kepsek' || isWali;
  const canEditWeights = currentUser.role === 'admin' || currentUser.role === 'kepsek';

  const [selectedClass, setSelectedClass] = useState<string>(isWali ? (currentUser.assignedClass || '4A') : 'Semua');
  const [criteria, setCriteria] = useState<SawCriterion[]>(loadCriteria);
  const [tab, setTab] = useState<TabId>('ranking');
  const [showWeights, setShowWeights] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [limitPeriod, setLimitPeriod] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(criteria.map(c => ({ id: c.id, weight: c.weight, type: c.type }))));
    } catch { /* abaikan */ }
  }, [criteria]);

  // ---------- Pembentukan data alternatif (matriks keputusan) ----------
  const { alternatives, excluded } = useMemo(() => {
    // Rentang tanggal semester (opsional)
    const [y1, y2] = academicYear.split('/').map(Number);
    const range = semester === 'Ganjil'
      ? { from: `${y1}-07-01`, to: `${y1}-12-31` }
      : { from: `${y2}-01-01`, to: `${y2}-06-30` };
    const inRange = (d: string) => !limitPeriod || (d >= range.from && d <= range.to);

    const pool = students.filter(s =>
      s.status === 'Aktif' && (selectedClass === 'Semua' || s.classId === selectedClass)
    );

    const alts: SawAlternative[] = [];
    const skipped: { name: string; classId: string; reason: string }[] = [];

    pool.forEach(s => {
      const g = grades.filter(x => x.studentId === s.id && x.academicYear === academicYear && x.semester === semester);
      if (g.length === 0) {
        skipped.push({ name: s.name, classId: s.classId, reason: 'Belum ada nilai pada semester ini' });
        return;
      }
      const avgFinal = g.reduce((t, x) => t + x.finalScore, 0) / g.length;
      const avgFormatif = g.reduce((t, x) => t + x.formatif, 0) / g.length;

      const att = attendance.filter(a => a.studentId === s.id && inRange(a.date));
      const notes: string[] = [];
      let presence = 100;
      if (att.length === 0) {
        notes.push('Belum ada catatan presensi, kehadiran dianggap 100%');
      } else {
        presence = (att.filter(a => a.status === 'Hadir').length / att.length) * 100;
      }

      const ach = achievements
        .filter(a => a.studentId === s.id && (!limitPeriod || a.year === String(y1) || a.year === String(y2)))
        .reduce((t, a) => t + (ACHIEVEMENT_LEVEL_POINTS[a.level] ?? 1), 0);

      const vio = violations
        .filter(v => v.studentId === s.id && inRange(v.date))
        .reduce((t, v) => t + (Number(v.points) || 0), 0);

      alts.push({
        id: s.id, nis: s.nis, nisn: s.nisn, name: s.name, classId: s.classId,
        values: {
          nilai_akhir: avgFinal,
          formatif: avgFormatif,
          kehadiran: presence,
          prestasi: ach,
          pelanggaran: vio,
        },
        notes,
      });
    });

    return { alternatives: alts, excluded: skipped };
  }, [students, grades, attendance, achievements, violations, academicYear, semester, selectedClass, limitPeriod]);

  const result = useMemo(() => computeSaw(alternatives, criteria), [alternatives, criteria]);
  const totalWeight = sumWeights(criteria);
  const weightOk = Math.abs(totalWeight - 1) < 0.0005;

  const visibleRows = result.rows.filter(r =>
    !search.trim() || r.alt.name.toLowerCase().includes(search.toLowerCase()) || r.alt.nisn.includes(search.trim())
  );

  const categoryCounts = SAW_CATEGORIES.map(c => ({
    ...c, count: result.rows.filter(r => r.category.label === c.label).length,
  }));

  const avgScore = result.rows.length ? result.rows.reduce((t, r) => t + r.score, 0) / result.rows.length : 0;

  // ---------- Aksi ----------
  const setWeight = (id: string, pct: number) => {
    const w = Math.min(100, Math.max(0, isNaN(pct) ? 0 : pct)) / 100;
    setCriteria(prev => prev.map(c => (c.id === id ? { ...c, weight: w } : c)));
  };
  const setType = (id: string, type: 'benefit' | 'cost') =>
    setCriteria(prev => prev.map(c => (c.id === id ? { ...c, type } : c)));

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const eff = result.criteria;

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      eff.map(c => ({ Kode: c.code, Kriteria: c.name, Jenis: c.type === 'benefit' ? 'Benefit' : 'Cost', 'Bobot (%)': Number((c.weight * 100).toFixed(2)), Keterangan: c.description }))
    ), 'Kriteria & Bobot');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      result.rows.map(r => {
        const o: Record<string, string | number> = { NISN: r.alt.nisn, Nama: r.alt.name, Kelas: r.alt.classId };
        eff.forEach(c => { o[`${c.code} ${c.name}`] = Number(r.alt.values[c.id].toFixed(2)); });
        return o;
      })
    ), 'Matriks Keputusan (X)');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      result.rows.map(r => {
        const o: Record<string, string | number> = { NISN: r.alt.nisn, Nama: r.alt.name, Kelas: r.alt.classId };
        eff.forEach(c => { o[`${c.code}`] = Number(r.normalized[c.id].toFixed(4)); });
        return o;
      })
    ), 'Normalisasi (R)');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
      result.rows.map(r => ({
        Peringkat: r.rank, NISN: r.alt.nisn, Nama: r.alt.name, Kelas: r.alt.classId,
        'Nilai Preferensi (V)': Number(r.score.toFixed(4)), Kategori: r.category.label, Rekomendasi: r.category.recommendation,
      }))
    ), 'Hasil Ranking (V)');

    const cls = selectedClass === 'Semua' ? 'Semua-Kelas' : `Kelas-${selectedClass}`;
    XLSX.writeFile(wb, `SPK-SAW-Evaluasi-Rapor_${cls}_${semester}_${academicYear.replace('/', '-')}.xlsx`);
  };

  // ---------- Pembatasan akses ----------
  if (!hasAccess) {
    return (
      <div className="p-8 rounded-2xl bg-white border border-rose-200 text-center space-y-2">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Akses Terbatas</h2>
        <p className="text-sm text-slate-600">
          Menu SPK Evaluasi Rapor hanya dapat diakses oleh Admin, Kepala Sekolah, dan Wali Kelas.
        </p>
      </div>
    );
  }

  const tabs: { id: TabId; label: string }[] = [
    { id: 'ranking', label: '4. Nilai Preferensi & Ranking' },
    { id: 'matrix', label: '1. Matriks Keputusan (X)' },
    { id: 'normal', label: '2-3. Normalisasi (R)' },
    { id: 'metode', label: 'Metode & Rumus' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-3xl bg-gradient-to-r from-white via-white to-amber-50 p-6 border border-amber-500/30 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 text-xs font-semibold uppercase tracking-wider">
              <Calculator className="w-4 h-4" /> Sistem Pendukung Keputusan
            </div>
            <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 font-serif-luxury leading-snug">
              Evaluasi Rapor Siswa dengan Metode SAW
            </h2>
            <p className="text-sm text-slate-600 max-w-3xl">
              Perangkingan dan evaluasi capaian siswa berdasarkan beberapa kriteria sekaligus (nilai, kehadiran, prestasi, dan kedisiplinan) menggunakan <em>Simple Additive Weighting</em>.
              Periode: <b>{semester} {academicYear}</b> • {schoolProfile.name}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button onClick={exportExcel} disabled={!result.rows.length}
              className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-semibold transition flex items-center gap-2 cursor-pointer">
              <Download className="w-4 h-4" /> Ekspor Excel
            </button>
            <button onClick={() => window.print()}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:border-amber-500 text-slate-800 text-xs font-semibold transition flex items-center gap-2 cursor-pointer">
              <Printer className="w-4 h-4 text-amber-600" /> Cetak
            </button>
          </div>
        </div>
      </div>

      {/* Filter */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-end gap-4 no-print">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Kelas</label>
          <select
            value={selectedClass}
            onChange={e => setSelectedClass(e.target.value)}
            disabled={isWali}
            className="block w-44 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100"
          >
            {!isWali && <option value="Semua">Semua Kelas</option>}
            {ALL_36_CLASSES.map(c => <option key={c} value={c}>Kelas {c}</option>)}
          </select>
        </div>
        <div className="space-y-1 flex-1 max-w-sm">
          <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cari siswa</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nama atau NISN..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
          <input type="checkbox" checked={limitPeriod} onChange={e => setLimitPeriod(e.target.checked)} className="accent-amber-600" />
          Batasi presensi, pelanggaran &amp; prestasi pada semester terpilih
        </label>
        <button onClick={() => setShowWeights(s => !s)}
          className="md:ml-auto px-4 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-xs font-semibold flex items-center gap-2 cursor-pointer">
          <SlidersHorizontal className="w-4 h-4" /> Bobot Kriteria
          {showWeights ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Panel bobot */}
      {showWeights && (
        <div className="p-5 rounded-2xl bg-white border border-amber-300 shadow-sm space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Kriteria, Jenis &amp; Bobot (Wj)</h3>
              <p className="text-xs text-slate-500">
                Total bobot harus 100%. Bila tidak, sistem otomatis menormalkan saat menghitung.
                {!canEditWeights && ' Bobot hanya dapat diubah oleh Admin / Kepala Sekolah.'}
              </p>
            </div>
            <div className={`text-xs font-bold px-3 py-1 rounded-full border ${weightOk ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300'}`}>
              Total: {fmt(totalWeight * 100, 1)}%
            </div>
          </div>

          <div className="space-y-3">
            {criteria.map(c => (
              <div key={c.id} className="grid grid-cols-12 gap-3 items-center">
                <div className="col-span-12 md:col-span-5">
                  <div className="text-xs font-semibold text-slate-800">{c.code} - {c.name}</div>
                  <div className="text-[11px] text-slate-500">{c.description}</div>
                </div>
                <div className="col-span-6 md:col-span-2">
                  <select value={c.type} disabled={!canEditWeights} onChange={e => setType(c.id, e.target.value as 'benefit' | 'cost')}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-100">
                    <option value="benefit">Benefit (makin besar makin baik)</option>
                    <option value="cost">Cost (makin kecil makin baik)</option>
                  </select>
                </div>
                <div className="col-span-6 md:col-span-5 flex items-center gap-3">
                  <input type="range" min={0} max={100} step={1} value={Math.round(c.weight * 100)} disabled={!canEditWeights}
                    onChange={e => setWeight(c.id, Number(e.target.value))} className="flex-1 accent-amber-600" />
                  <div className="flex items-center gap-1">
                    <input type="number" min={0} max={100} value={Math.round(c.weight * 100)} disabled={!canEditWeights}
                      onChange={e => setWeight(c.id, Number(e.target.value))}
                      className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-xs text-right disabled:bg-slate-100" />
                    <span className="text-xs text-slate-500">%</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {canEditWeights && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button onClick={() => setCriteria(normalizeWeights(criteria))}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer">Normalkan ke 100%</button>
              <button onClick={() => setCriteria(DEFAULT_CRITERIA)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" /> Reset bawaan
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold uppercase">Siswa Dievaluasi</div>
          <div className="text-3xl font-extrabold text-slate-900 font-serif-luxury">{result.rows.length}</div>
          <div className="text-[11px] text-slate-400">{excluded.length} tidak diikutkan</div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="text-[11px] text-slate-500 font-semibold uppercase">Rata-rata V</div>
          <div className="text-3xl font-extrabold text-slate-900 font-serif-luxury">{fmt(avgScore, 4)}</div>
          <div className="text-[11px] text-slate-400">skala 0 - 1</div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm col-span-2">
          <div className="text-[11px] text-slate-500 font-semibold uppercase mb-2">Sebaran Kategori</div>
          <div className="grid grid-cols-4 gap-2">
            {categoryCounts.map(c => (
              <div key={c.label} className={`rounded-xl border px-2 py-1.5 text-center ${toneClass[c.tone]}`}>
                <div className="text-lg font-extrabold leading-none">{c.count}</div>
                <div className="text-[10px] font-semibold mt-0.5">{c.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {result.rows.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center text-sm text-slate-500">
          Belum ada data nilai untuk {selectedClass === 'Semua' ? 'seluruh kelas' : `kelas ${selectedClass}`} pada {semester} {academicYear}.
          Silakan input nilai terlebih dahulu pada menu Input Nilai.
        </div>
      ) : (
        <>
          {/* Tab */}
          <div className="flex flex-wrap gap-2 no-print">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${tab === t.id ? 'bg-amber-600 text-white shadow' : 'bg-white border border-slate-200 text-slate-600 hover:border-amber-400'}`}>
                {t.label}
              </button>
            ))}
          </div>

          {/* RANKING */}
          {tab === 'ranking' && (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">Hasil Perangkingan (V<sub>i</sub> = Σ W<sub>j</sub> · r<sub>ij</sub>)</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="px-3 py-2 text-left">Rank</th>
                      <th className="px-3 py-2 text-left">Siswa</th>
                      <th className="px-3 py-2 text-left">Kelas</th>
                      <th className="px-3 py-2 text-right">Nilai V</th>
                      <th className="px-3 py-2 text-left">Kategori</th>
                      <th className="px-3 py-2 text-left w-1/4">Visual</th>
                      <th className="px-3 py-2 no-print"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(r => (
                      <React.Fragment key={r.alt.id}>
                        <tr className="border-t border-slate-100 hover:bg-amber-50/40">
                          <td className="px-3 py-2.5 font-extrabold text-slate-900">
                            {r.rank <= 3 ? <span className="inline-flex w-6 h-6 rounded-full bg-amber-500 text-white items-center justify-center text-[11px]">{r.rank}</span> : r.rank}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-800">{r.alt.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">NISN {r.alt.nisn}</div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{r.alt.classId}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">{fmt(r.score, 4)}</td>
                          <td className="px-3 py-2.5">
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${toneClass[r.category.tone]}`}>{r.category.label}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full bg-gradient-to-r from-amber-500 to-amber-400" style={{ width: `${Math.min(100, r.score * 100)}%` }} />
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right no-print">
                            <button onClick={() => setExpanded(expanded === r.alt.id ? null : r.alt.id)}
                              className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer">
                              {expanded === r.alt.id ? 'Tutup' : 'Rincian'}
                            </button>
                          </td>
                        </tr>
                        {expanded === r.alt.id && (
                          <tr className="bg-amber-50/50">
                            <td colSpan={7} className="px-5 py-4 space-y-3">
                              <div className="overflow-x-auto">
                                <table className="w-full text-[11px]">
                                  <thead className="text-slate-500">
                                    <tr>
                                      <th className="text-left py-1">Kriteria</th>
                                      <th className="text-right">Nilai (x)</th>
                                      <th className="text-right">Normalisasi (r)</th>
                                      <th className="text-right">Bobot (W)</th>
                                      <th className="text-right">W × r</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {result.criteria.map(c => (
                                      <tr key={c.id} className="border-t border-amber-200/60">
                                        <td className="py-1">{c.code} {c.name} <span className="text-slate-400">({c.type})</span></td>
                                        <td className="text-right font-mono">{fmt(r.alt.values[c.id])} {c.unit}</td>
                                        <td className="text-right font-mono">{fmt(r.normalized[c.id], 4)}</td>
                                        <td className="text-right font-mono">{fmt(c.weight, 4)}</td>
                                        <td className="text-right font-mono">{fmt(r.weighted[c.id], 4)}</td>
                                      </tr>
                                    ))}
                                    <tr className="border-t-2 border-amber-400 font-bold">
                                      <td colSpan={4} className="py-1 text-right">V = </td>
                                      <td className="text-right font-mono">{fmt(r.score, 4)}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                              <div className="text-[11px] font-mono text-slate-600 break-words">
                                V = {result.criteria.map(c => `(${fmt(c.weight, 2)} × ${fmt(r.normalized[c.id], 4)})`).join(' + ')} = <b>{fmt(r.score, 4)}</b>
                              </div>
                              <div className="text-[11px] text-slate-700 flex gap-1.5">
                                <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                <span><b>Rekomendasi:</b> {r.category.recommendation}</span>
                              </div>
                              {r.alt.notes && r.alt.notes.length > 0 && (
                                <div className="text-[11px] text-amber-800 flex gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {r.alt.notes.join('; ')}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MATRIKS X */}
          {tab === 'matrix' && (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Matriks Keputusan (X)</h3>
                <p className="text-xs text-slate-500">Nilai asli tiap alternatif (siswa) pada setiap kriteria, diambil otomatis dari data nilai, presensi, prestasi, dan pelanggaran.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2 text-left">Alternatif</th>
                      {result.criteria.map(c => (
                        <th key={c.id} className="px-3 py-2 text-right" title={c.name}>{c.code}<div className="normal-case text-[9px] text-slate-400">{c.type}</div></th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r, i) => (
                      <tr key={r.alt.id} className="border-t border-slate-100">
                        <td className="px-3 py-2"><span className="text-slate-400 mr-2">A{i + 1}</span>{r.alt.name} <span className="text-slate-400">({r.alt.classId})</span></td>
                        {result.criteria.map(c => <td key={c.id} className="px-3 py-2 text-right font-mono">{fmt(r.alt.values[c.id])}</td>)}
                      </tr>
                    ))}
                    <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
                      <td className="px-3 py-2">Maksimum</td>
                      {result.criteria.map(c => <td key={c.id} className="px-3 py-2 text-right font-mono">{fmt(result.extremes[c.id].max)}</td>)}
                    </tr>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2">Minimum</td>
                      {result.criteria.map(c => <td key={c.id} className="px-3 py-2 text-right font-mono">{fmt(result.extremes[c.id].min)}</td>)}
                    </tr>
                    <tr className="bg-amber-50 font-semibold">
                      <td className="px-3 py-2">Bobot (W)</td>
                      {result.criteria.map(c => <td key={c.id} className="px-3 py-2 text-right font-mono">{fmt(c.weight, 4)}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* NORMALISASI */}
          {tab === 'normal' && (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Matriks Ternormalisasi (R)</h3>
                <p className="text-xs text-slate-500">Benefit: r = x / max. Cost: r = min / x (bila x = 0 maka r = 1). Kolom kanan: hasil W × r per kriteria.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2 text-left">Alternatif</th>
                      {result.criteria.map(c => <th key={c.id} className="px-3 py-2 text-right">r {c.code}</th>)}
                      {result.criteria.map(c => <th key={'w' + c.id} className="px-3 py-2 text-right text-amber-700">W×r {c.code}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((r, i) => (
                      <tr key={r.alt.id} className="border-t border-slate-100">
                        <td className="px-3 py-2"><span className="text-slate-400 mr-2">A{i + 1}</span>{r.alt.name}</td>
                        {result.criteria.map(c => <td key={c.id} className="px-3 py-2 text-right font-mono">{fmt(r.normalized[c.id], 4)}</td>)}
                        {result.criteria.map(c => <td key={'w' + c.id} className="px-3 py-2 text-right font-mono text-amber-800">{fmt(r.weighted[c.id], 4)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* METODE */}
          {tab === 'metode' && (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-5 text-sm text-slate-700 leading-relaxed">
              <h3 className="text-base font-bold text-slate-900">Metode Simple Additive Weighting (SAW)</h3>
              <p>
                SAW (penjumlahan terbobot) mencari jumlah terbobot dari rating kinerja pada setiap alternatif di semua kriteria.
                Dalam sistem ini, alternatif adalah siswa, dan kriteria berasal dari data rapor serta kedisiplinan siswa.
              </p>
              <ol className="list-decimal pl-5 space-y-3">
                <li>Tentukan kriteria C<sub>j</sub>, jenis (benefit/cost), dan bobot W<sub>j</sub> dengan Σ W<sub>j</sub> = 1.</li>
                <li>Susun matriks keputusan X dari nilai tiap siswa pada tiap kriteria.</li>
                <li>
                  Normalisasi matriks X menjadi R:
                  <div className="mt-1 p-3 rounded-lg bg-slate-50 font-mono text-xs space-y-1">
                    <div>Benefit: r<sub>ij</sub> = x<sub>ij</sub> / max<sub>i</sub>(x<sub>ij</sub>)</div>
                    <div>Cost&nbsp;&nbsp;&nbsp;: r<sub>ij</sub> = min<sub>i</sub>(x<sub>ij</sub>) / x<sub>ij</sub></div>
                  </div>
                </li>
                <li>
                  Hitung nilai preferensi:
                  <div className="mt-1 p-3 rounded-lg bg-slate-50 font-mono text-xs">V<sub>i</sub> = Σ<sub>j=1..n</sub> ( W<sub>j</sub> × r<sub>ij</sub> )</div>
                </li>
                <li>Urutkan V dari terbesar; V terbesar berarti peringkat 1 (alternatif terbaik).</li>
              </ol>

              <div>
                <h4 className="font-bold text-slate-900 mb-2">Kriteria yang digunakan</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border border-slate-200">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr><th className="p-2 text-left">Kode</th><th className="p-2 text-left">Kriteria</th><th className="p-2 text-left">Jenis</th><th className="p-2 text-right">Bobot</th><th className="p-2 text-left">Sumber data</th></tr>
                    </thead>
                    <tbody>
                      {result.criteria.map(c => (
                        <tr key={c.id} className="border-t border-slate-200">
                          <td className="p-2 font-mono">{c.code}</td><td className="p-2">{c.name}</td>
                          <td className="p-2">{c.type === 'benefit' ? 'Benefit' : 'Cost'}</td>
                          <td className="p-2 text-right font-mono">{fmt(c.weight * 100, 1)}%</td>
                          <td className="p-2 text-slate-500">{c.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-2">Kategori hasil evaluasi</h4>
                <div className="flex flex-wrap gap-2">
                  {SAW_CATEGORIES.map((c, i) => (
                    <div key={c.label} className={`px-3 py-1.5 rounded-xl border text-xs font-semibold ${toneClass[c.tone]}`}>
                      {c.label}: {i === 0 ? `V ≥ ${c.min}` : i === SAW_CATEGORIES.length - 1 ? `V < ${SAW_CATEGORIES[i - 1].min}` : `${c.min} ≤ V < ${SAW_CATEGORIES[i - 1].min}`}
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Hasil SAW bersifat <b>pendukung keputusan</b>. Nilai normalisasi bersifat relatif terhadap kumpulan siswa yang dipilih
                  (kelas tertentu atau seluruh kelas), sehingga peringkat dapat berbeda bila cakupan filter diubah. Kehadiran dihitung
                  dari status &ldquo;Hadir&rdquo; terhadap seluruh catatan presensi; poin prestasi: Sekolah=1, Kecamatan=2, Kota=3, Provinsi=4, Nasional=5, Internasional=6.
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {excluded.length > 0 && (
        <details className="rounded-2xl bg-white border border-slate-200 p-4 text-xs text-slate-600 no-print">
          <summary className="cursor-pointer font-semibold text-slate-700">{excluded.length} siswa tidak diikutkan (belum ada nilai)</summary>
          <ul className="mt-2 columns-1 md:columns-2 gap-6 list-disc pl-5">
            {excluded.slice(0, 200).map((e, i) => <li key={i}>{e.name} ({e.classId})</li>)}
          </ul>
        </details>
      )}
    </div>
  );
};
