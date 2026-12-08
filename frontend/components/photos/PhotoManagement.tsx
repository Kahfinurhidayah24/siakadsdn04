import React, { useEffect, useMemo, useState } from 'react';
import type { PhotoCategory, SchoolPhotoItem } from '../../../shared/types';
import { useSchool } from '../../context/SchoolContext';
import {
  Camera, Plus, Search, Edit2, Trash2, Eye, EyeOff,
  Images, Table2, LayoutGrid, Users, GraduationCap, ShieldCheck,
  X, CheckCircle2, AlertCircle, Upload, RefreshCw, UserCheck
} from 'lucide-react';

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png']);
const ALLOWED_EXT_RE = /\.(jpe?g|png)$/i;
const CATEGORIES: Array<'Semua' | PhotoCategory> = ['Semua', 'Kepala Sekolah', 'Guru', 'Siswa'];

const CATEGORY_BADGE: Record<PhotoCategory, string> = {
  'Kepala Sekolah': 'bg-amber-500/15 text-amber-800 border-amber-500/30',
  'Guru': 'bg-sky-500/15 text-sky-700 border-sky-500/30',
  'Siswa': 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
};

interface AccountOption {
  userId: string;
  referenceId: string;
  category: PhotoCategory;
  fullName: string;
  roleOrClass: string;
  identifier: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PhotoManagement: React.FC = () => {
  const { addActivityLog, students, teachers, schoolProfile } = useSchool();
  const [photos, setPhotos] = useState<SchoolPhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | PhotoCategory>('Semua');
  const [viewMode, setViewMode] = useState<'table' | 'gallery'>('table');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SchoolPhotoItem | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedReferenceId, setSelectedReferenceId] = useState('');
  const [fullName, setFullName] = useState('');
  const [category, setCategory] = useState<PhotoCategory>('Siswa');
  const [roleOrClass, setRoleOrClass] = useState('');
  const [description, setDescription] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [photoData, setPhotoData] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileSize, setSelectedFileSize] = useState(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete Modal state
  const [deleteTarget, setDeleteTarget] = useState<SchoolPhotoItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const accountOptions = useMemo<AccountOption[]>(() => {
    const list: AccountOption[] = [
      {
        userId: 'usr-kepsek',
        referenceId: 'kepsek',
        category: 'Kepala Sekolah',
        fullName: schoolProfile.principal.name || 'Kepala Sekolah',
        roleOrClass: 'Kepala Sekolah',
        identifier: 'username: kepsek',
      },
      ...teachers.map((t) => ({
        userId: `usr-${t.id}`,
        referenceId: t.id,
        category: 'Guru' as PhotoCategory,
        fullName: t.name,
        roleOrClass: t.isWaliKelas && t.assignedClass ? `Wali Kelas ${t.assignedClass}` : 'Guru Mata Pelajaran',
        identifier: `NIP: ${t.nip}`,
      })),
      ...students.map((s) => ({
        userId: `usr-${s.id}`,
        referenceId: s.id,
        category: 'Siswa' as PhotoCategory,
        fullName: s.name,
        roleOrClass: s.classId,
        identifier: `NISN: ${s.nisn}`,
      })),
    ];
    return list;
  }, [students, teachers, schoolProfile.principal.name]);

  const accountsByCategory = useMemo(
    () => accountOptions.filter((a) => a.category === category),
    [accountOptions, category]
  );

  const photoByUserId = useMemo(() => {
    const map = new Map<string, SchoolPhotoItem>();
    for (const p of photos) {
      if (p.userId) map.set(p.userId, p);
    }
    return map;
  }, [photos]);

  const flashBanner = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const loadAdminPhotos = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/photos');
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        flashBanner('err', 'Sesi Admin berakhir. Silakan login ulang sebagai Admin.');
        setPhotos([]);
      } else if (!res.ok || !data?.success) {
        flashBanner('err', data?.message || 'Gagal memuat daftar foto profil.');
      } else {
        setPhotos(Array.isArray(data.photos) ? data.photos : []);
      }
    } catch {
      flashBanner('err', 'Server tidak dapat dihubungi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminPhotos();
  }, []);

  const stats = useMemo(() => {
    let siswa = 0;
    let guru = 0;
    let kepsek = 0;
    let active = 0;
    for (const p of photos) {
      if (p.category === 'Siswa') siswa += 1;
      else if (p.category === 'Guru') guru += 1;
      else if (p.category === 'Kepala Sekolah') kepsek += 1;
      if (p.isPublished) active += 1;
    }
    return { total: photos.length, siswa, guru, kepsek, active };
  }, [photos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((p) => {
      if (categoryFilter !== 'Semua' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.roleOrClass.toLowerCase().includes(q) ||
        (p.userId || '').toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [photos, search, categoryFilter]);

  const selectAccount = (acc: AccountOption | undefined) => {
    if (!acc) {
      setSelectedUserId('');
      setSelectedReferenceId('');
      return;
    }
    setSelectedUserId(acc.userId);
    setSelectedReferenceId(acc.referenceId);
    setFullName(acc.fullName);
    setRoleOrClass(acc.roleOrClass);
  };

  const openAddModal = () => {
    setEditingItem(null);
    const defaultCat: PhotoCategory = 'Siswa';
    setCategory(defaultCat);
    const firstAvailable =
      accountOptions.find((a) => a.category === defaultCat && !photoByUserId.has(a.userId)) ||
      accountOptions.find((a) => a.category === defaultCat);
    if (firstAvailable) {
      selectAccount(firstAvailable);
    } else {
      setSelectedUserId('');
      setSelectedReferenceId('');
      setFullName('');
      setRoleOrClass('');
    }
    setDescription('');
    setIsPublished(true);
    setPhotoData('');
    setSelectedFileName('');
    setSelectedFileSize(0);
    setPreviewUrl('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: SchoolPhotoItem) => {
    setEditingItem(item);
    setCategory(item.category);
    setSelectedUserId(item.userId || '');
    setSelectedReferenceId(item.referenceId || '');
    setFullName(item.fullName);
    setRoleOrClass(item.roleOrClass);
    setDescription(item.description);
    setIsPublished(item.isPublished);
    setPhotoData('');
    setSelectedFileName('');
    setSelectedFileSize(0);
    setPreviewUrl(item.photoPath);
    setFormError('');
    setModalOpen(true);
  };

  const handleCategoryChange = (nextCat: PhotoCategory) => {
    setCategory(nextCat);
    if (!editingItem) {
      const nextAcc =
        accountOptions.find((a) => a.category === nextCat && !photoByUserId.has(a.userId)) ||
        accountOptions.find((a) => a.category === nextCat);
      selectAccount(nextAcc);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setFormError('');
    if (!file) return;

    if (!ALLOWED_EXT_RE.test(file.name) || (file.type && !ALLOWED_MIME.has(file.type.toLowerCase()))) {
      setFormError('Format file tidak valid. Hanya JPG, JPEG, dan PNG yang diperbolehkan.');
      return;
    }
    if (file.size <= 0) {
      setFormError('File foto kosong atau tidak valid.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFormError(`Ukuran file (${formatBytes(file.size)}) melebihi batas maksimal 2 MB.`);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setFormError('File gagal dibaca.');
        return;
      }
      setPhotoData(result);
      setSelectedFileName(file.name);
      setSelectedFileSize(file.size);
      setPreviewUrl(result);
    };
    reader.onerror = () => setFormError('Gagal membaca file gambar.');
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedUserId) {
      setFormError('Silakan pilih akun pengguna yang akan dihubungkan dengan foto ini.');
      return;
    }
    if (fullName.trim().length < 2) {
      setFormError('Nama lengkap wajib diisi (minimal 2 karakter).');
      return;
    }
    if (!roleOrClass.trim()) {
      setFormError(category === 'Siswa' ? 'Kelas wajib diisi.' : 'Jabatan wajib diisi.');
      return;
    }
    if (!editingItem && !photoData) {
      setFormError('Silakan pilih file foto (JPG, JPEG, atau PNG) terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      const url = editingItem ? `/api/admin/photos/${editingItem.id}` : '/api/admin/photos';
      const method = editingItem ? 'PUT' : 'POST';
      const payload: Record<string, any> = {
        userId: selectedUserId,
        referenceId: selectedReferenceId,
        fullName: fullName.trim(),
        category,
        roleOrClass: roleOrClass.trim(),
        description: description.trim(),
        isPublished,
      };
      if (photoData) {
        payload.photoData = photoData;
        payload.fileName = selectedFileName;
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        setFormError('Sesi Admin berakhir. Silakan login ulang sebagai Admin.');
        return;
      }
      if (!res.ok || !data?.success) {
        setFormError(data?.message || 'Gagal menyimpan data foto profil.');
        return;
      }

      const saved: SchoolPhotoItem = data.photo;
      if (editingItem) {
        setPhotos((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
        addActivityLog('Edit Foto Profil', `Admin memperbarui foto profil ${saved.category}: ${saved.fullName} (${saved.userId})`);
        flashBanner('ok', `Foto profil "${saved.fullName}" berhasil diperbarui.`);
      } else {
        setPhotos((prev) => [saved, ...prev]);
        addActivityLog('Tambah Foto Profil', `Admin menambahkan foto profil ${saved.category}: ${saved.fullName} (${saved.userId})`);
        flashBanner('ok', `Foto profil "${saved.fullName}" berhasil disimpan dan terhubung ke akun ${saved.userId}.`);
      }
      setModalOpen(false);
    } catch {
      setFormError('Server tidak dapat dihubungi.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (item: SchoolPhotoItem) => {
    try {
      const res = await fetch(`/api/admin/photos/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: item.userId,
          referenceId: item.referenceId,
          fullName: item.fullName,
          category: item.category,
          roleOrClass: item.roleOrClass,
          description: item.description,
          isPublished: !item.isPublished,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        flashBanner('err', data?.message || 'Gagal mengubah status tampil foto profil.');
        return;
      }
      setPhotos((prev) => prev.map((p) => (p.id === item.id ? data.photo : p)));
      flashBanner(
        'ok',
        data.photo.isPublished
          ? `Foto profil "${item.fullName}" diaktifkan pada akun pengguna.`
          : `Foto profil "${item.fullName}" dinonaktifkan (pengguna akan melihat avatar default).`
      );
    } catch {
      flashBanner('err', 'Server tidak dapat dihubungi.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/photos/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        flashBanner('err', data?.message || 'Gagal menghapus foto profil.');
        return;
      }
      setPhotos((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      addActivityLog('Hapus Foto Profil', `Admin menghapus foto profil ${deleteTarget.category}: ${deleteTarget.fullName}`);
      flashBanner('ok', `Foto profil "${deleteTarget.fullName}" berhasil dihapus.`);
      setDeleteTarget(null);
    } catch {
      flashBanner('err', 'Server tidak dapat dihubungi.');
    } finally {
      setDeleting(false);
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-amber-500 focus:bg-white text-xs text-slate-800 outline-none transition';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-amber-500/20">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900 font-serif-luxury flex items-center gap-2.5">
            <Camera className="w-6 h-6 text-amber-700" />
            Manajemen Foto Profil Pengguna
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Unggah, hubungkan ke akun, perbarui, dan hapus foto profil Siswa, Guru, dan Kepala Sekolah. Foto otomatis tampil saat masing-masing akun login.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAdminPhotos}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-amber-400 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            id="btn-add-photo"
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-700 hover:from-amber-600 hover:to-amber-800 text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition"
          >
            <Plus className="w-4 h-4" />
            Tambah Foto Profil
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Foto Profil</span>
            <Images className="w-4 h-4 text-amber-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kepala Sekolah</span>
            <ShieldCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.kepsek}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Guru</span>
            <GraduationCap className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.guru}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Siswa</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.siswa}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Aktif di Profil</span>
            <Eye className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.active}</div>
        </div>
      </div>

      {/* Filter, Search & View Toggle */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-amber-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, ID akun, kelas/jabatan..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:border-amber-500 focus:bg-white text-xs outline-none transition"
            />
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 self-start">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === 'table' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Tabel Data
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === 'gallery' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Kartu Profil
            </button>
          </div>
        </div>
      </div>

      {/* Content List */}
      {loading ? (
        <div className="p-12 rounded-2xl bg-white border border-slate-200 text-center text-xs text-slate-500">
          Memuat data foto profil dari database...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-slate-200 text-center space-y-3">
          <Images className="w-12 h-12 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            {photos.length === 0 ? 'Belum ada foto profil yang ditambahkan.' : 'Tidak ada data yang cocok dengan filter.'}
          </div>
          {photos.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tambah Foto Profil Pertama
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Foto</th>
                  <th className="py-3.5 px-4">Nama Pengguna</th>
                  <th className="py-3.5 px-4">Akun Terhubung</th>
                  <th className="py-3.5 px-4">Kategori</th>
                  <th className="py-3.5 px-4">Kelas / Jabatan</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-amber-50/40 transition">
                    <td className="py-3 px-4">
                      <img
                        src={item.photoPath}
                        alt={item.fullName}
                        className="w-12 h-14 object-cover object-top rounded-lg border border-slate-200 bg-slate-100"
                      />
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      <div>{item.fullName}</div>
                      <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                        {formatBytes(item.fileSize)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {item.userId ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-700">
                          <UserCheck className="w-3 h-3 text-emerald-600" />
                          {item.userId}
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-700 italic">Belum ditautkan</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold border ${CATEGORY_BADGE[item.category]}`}>
                        {item.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-700">
                      {item.category === 'Siswa' ? `Kelas ${item.roleOrClass}` : item.roleOrClass}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer transition ${
                          item.isPublished
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        }`}
                        title="Klik untuk aktif/nonaktifkan tampilan foto di akun pengguna"
                      >
                        {item.isPublished ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        {item.isPublished ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit / Ganti
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 cursor-pointer transition"
                          title="Hapus foto profil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col"
            >
              <div className="relative aspect-[3/4] w-full bg-slate-100">
                <img
                  src={item.photoPath}
                  alt={item.fullName}
                  className="w-full h-full object-cover object-top"
                />
                <span className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-bold border bg-white/95 ${CATEGORY_BADGE[item.category]}`}>
                  {item.category}
                </span>
                <span className={`absolute top-3 right-3 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  item.isPublished
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-slate-700 text-white border-slate-600'
                }`}>
                  {item.isPublished ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{item.fullName}</h3>
                  <p className="text-xs font-semibold text-amber-700 mt-0.5">
                    {item.category === 'Siswa' ? `Kelas ${item.roleOrClass}` : item.roleOrClass}
                  </p>
                  {item.userId && (
                    <p className="text-[10px] font-mono text-slate-400 mt-1">Akun: {item.userId}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3" /> Edit / Ganti
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="py-1.5 px-2.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 text-[11px] font-semibold flex items-center justify-center cursor-pointer"
                    title="Hapus"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Foto Profil */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingItem ? 'Edit & Ganti Foto Profil' : 'Tambah Foto Profil Pengguna'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Pilih akun pengguna, lalu unggah foto (JPG, JPEG, atau PNG maks 2 MB).
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="grid md:grid-cols-5 gap-6">
                {/* Preview Foto */}
                <div className="md:col-span-2 space-y-2.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                    Preview Foto Profil
                  </label>
                  <div className="aspect-[3/4] w-full rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 overflow-hidden flex flex-col items-center justify-center text-center p-3">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Preview foto"
                        className="w-full h-full object-cover object-top rounded-xl"
                      />
                    ) : (
                      <div className="space-y-2 text-slate-400">
                        <Upload className="w-8 h-8 mx-auto" />
                        <p className="text-[11px] font-medium">
                          Belum ada foto dipilih
                        </p>
                        <p className="text-[10px]">JPG / JPEG / PNG • Maks 2 MB</p>
                      </div>
                    )}
                  </div>

                  <label className="w-full py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition">
                    <Camera className="w-4 h-4" />
                    <span>{editingItem ? 'Ganti Foto' : 'Pilih File Foto'}</span>
                    <input
                      id="input-photo-file"
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                  </label>
                  {selectedFileName && (
                    <p className="text-[10px] text-emerald-700 font-medium truncate text-center">
                      {selectedFileName} ({formatBytes(selectedFileSize)})
                    </p>
                  )}
                </div>

                {/* Form Fields */}
                <div className="md:col-span-3 space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Kategori *
                    </label>
                    <select
                      id="input-photo-category"
                      value={category}
                      onChange={(e) => handleCategoryChange(e.target.value as PhotoCategory)}
                      className={inputCls}
                    >
                      <option value="Siswa">Siswa</option>
                      <option value="Guru">Guru</option>
                      <option value="Kepala Sekolah">Kepala Sekolah</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Hubungkan ke Akun Pengguna *
                    </label>
                    <select
                      id="input-photo-account"
                      value={selectedUserId}
                      onChange={(e) => {
                        const acc = accountsByCategory.find((a) => a.userId === e.target.value);
                        selectAccount(acc);
                      }}
                      className={inputCls}
                      required
                    >
                      <option value="">-- Pilih Akun {category} --</option>
                      {accountsByCategory.map((acc) => {
                        const existing = photoByUserId.get(acc.userId);
                        const takenByOther = existing && existing.id !== editingItem?.id;
                        return (
                          <option key={acc.userId} value={acc.userId}>
                            {acc.fullName} ({acc.identifier}) {takenByOther ? '— [Sudah ada foto]' : ''}
                          </option>
                        );
                      })}
                    </select>
                    {selectedUserId && (
                      <p className="text-[10px] text-slate-500 font-mono">
                        ID Akun: {selectedUserId}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Nama Lengkap *
                    </label>
                    <input
                      id="input-photo-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Masukkan nama lengkap..."
                      className={inputCls}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      {category === 'Siswa' ? 'Kelas *' : 'Jabatan *'}
                    </label>
                    <input
                      id="input-photo-role-class"
                      type="text"
                      required
                      value={roleOrClass}
                      onChange={(e) => setRoleOrClass(e.target.value)}
                      placeholder={category === 'Siswa' ? 'Contoh: 4A' : 'Contoh: Wali Kelas 4A / Kepala Sekolah'}
                      className={inputCls}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Keterangan
                    </label>
                    <textarea
                      id="input-photo-desc"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Keterangan tambahan (opsional)..."
                      className={inputCls}
                    />
                  </div>

                  <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isPublished}
                      onChange={(e) => setIsPublished(e.target.checked)}
                      className="w-4 h-4 accent-amber-600 rounded"
                    />
                    <span className="text-xs font-medium text-slate-700">
                      Tampilkan otomatis saat akun pengguna login
                    </span>
                  </label>
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  id="btn-save-photo"
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-700 hover:from-amber-600 hover:to-amber-800 text-white text-xs font-bold shadow-md cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Foto Profil'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <img
                src={deleteTarget.photoPath}
                alt={deleteTarget.fullName}
                className="w-14 h-16 object-cover object-top rounded-xl border border-slate-200"
              />
              <div>
                <h3 className="text-base font-bold text-slate-900">Hapus Foto Profil?</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  <strong>{deleteTarget.fullName}</strong> ({deleteTarget.category})
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              File foto akan dihapus dari folder penyimpanan dan datanya dihapus dari database. Akun pengguna akan kembali memakai avatar default.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
