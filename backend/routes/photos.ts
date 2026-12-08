import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import type { Express, Request, Response } from 'express';
import { db } from '../config/db';
import { requireAdmin } from './auth';

/**
 * MANAJEMEN FOTO PROFIL SISWA, GURU, DAN KEPALA SEKOLAH
 *
 * - File foto disimpan di folder uploads/photos/ dengan nama file acak buatan server.
 * - Metadata, path foto, dan ID akun pengguna (user_id / reference_id) disimpan di tabel MySQL `galeri_foto`.
 * - Endpoint baca per pengguna (/api/profile-photo) hanya mengembalikan foto profil akun yang diminta.
 * - Semua endpoint pengelolaan (/api/admin/photos*) wajib sesi admin aktif (requireAdmin).
 */

export const PHOTO_UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'photos');
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB

const VALID_CATEGORIES = ['Siswa', 'Guru', 'Kepala Sekolah'] as const;
type PhotoCategory = (typeof VALID_CATEGORIES)[number];

const ID_RE = /^[A-Za-z0-9_-]{3,50}$/;
const USER_ID_RE = /^[A-Za-z0-9._:-]{2,60}$/;
const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=\s]+)$/i;
const SAFE_FILENAME_EXT_RE = /\.(jpe?g|png)$/i;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const cleanStr = (v: unknown, max: number): string =>
  v === undefined || v === null ? '' : String(v).trim().slice(0, max);

function categorySlug(cat: PhotoCategory): string {
  if (cat === 'Kepala Sekolah') return 'kepala-sekolah';
  if (cat === 'Guru') return 'guru';
  return 'siswa';
}

function detectMagicImage(buf: Buffer): { ext: 'jpg' | 'png'; mime: 'image/jpeg' | 'image/png' } | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  return null;
}

export function parseAndValidatePhoto(photoData: unknown, originalFileName?: unknown): {
  buffer: Buffer;
  ext: 'jpg' | 'png';
  mime: 'image/jpeg' | 'image/png';
} {
  if (typeof photoData !== 'string' || !photoData) {
    throw new HttpError(400, 'File foto wajib diunggah.');
  }
  if (typeof originalFileName === 'string' && originalFileName.trim()) {
    if (!SAFE_FILENAME_EXT_RE.test(originalFileName.trim())) {
      throw new HttpError(400, 'Format file harus JPG, JPEG, atau PNG.');
    }
  }
  const match = DATA_URL_RE.exec(photoData.trim());
  if (!match) {
    throw new HttpError(400, 'Format foto tidak valid. Hanya JPG, JPEG, dan PNG yang diizinkan.');
  }

  const declaredMime = match[1].toLowerCase();
  const base64Clean = match[2].replace(/\s+/g, '');
  const estimatedBytes = Math.floor((base64Clean.length * 3) / 4);
  if (estimatedBytes > MAX_PHOTO_BYTES + 1024) {
    throw new HttpError(400, 'Ukuran file foto melebihi batas maksimal 2 MB.');
  }

  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    throw new HttpError(400, 'File foto kosong atau rusak.');
  }
  if (buffer.length > MAX_PHOTO_BYTES) {
    throw new HttpError(400, 'Ukuran file foto melebihi batas maksimal 2 MB.');
  }

  const detected = detectMagicImage(buffer);
  if (!detected) {
    throw new HttpError(400, 'Isi file bukan gambar JPG/JPEG/PNG yang valid.');
  }
  if (detected.mime === 'image/png' && declaredMime !== 'image/png') {
    throw new HttpError(400, 'Ekstensi/tipe file tidak cocok dengan isi gambar PNG.');
  }
  if (detected.mime === 'image/jpeg' && declaredMime !== 'image/jpeg' && declaredMime !== 'image/jpg') {
    throw new HttpError(400, 'Ekstensi/tipe file tidak cocok dengan isi gambar JPG/JPEG.');
  }

  return { buffer, ext: detected.ext, mime: detected.mime };
}

async function savePhotoFile(
  category: PhotoCategory,
  parsed: { buffer: Buffer; ext: 'jpg' | 'png'; mime: 'image/jpeg' | 'image/png' }
): Promise<{ fileName: string; photoPath: string; fileSize: number; mimeType: string }> {
  await fs.promises.mkdir(PHOTO_UPLOAD_DIR, { recursive: true });
  const fileName = `${categorySlug(category)}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${parsed.ext}`;
  const targetPath = path.join(PHOTO_UPLOAD_DIR, fileName);
  await fs.promises.writeFile(targetPath, parsed.buffer);
  return {
    fileName,
    photoPath: `/uploads/photos/${fileName}`,
    fileSize: parsed.buffer.length,
    mimeType: parsed.mime,
  };
}

async function deleteStoredFile(fileName: string): Promise<void> {
  if (!fileName) return;
  const safeBase = path.basename(fileName);
  if (safeBase !== fileName) return;
  const baseDir = path.resolve(PHOTO_UPLOAD_DIR);
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) return;
  try {
    await fs.promises.unlink(resolved);
  } catch (err: any) {
    if (err?.code !== 'ENOENT') {
      console.warn('[PHOTOS] Gagal menghapus file lama:', err?.message);
    }
  }
}

export function validateMetadata(body: any) {
  if (!body || typeof body !== 'object') {
    throw new HttpError(400, 'Data tidak valid.');
  }
  const userId = cleanStr(body.userId, 60);
  const referenceId = cleanStr(body.referenceId, 60);
  const fullName = cleanStr(body.fullName, 150);
  const category = cleanStr(body.category, 30) as PhotoCategory;
  const roleOrClass = cleanStr(body.roleOrClass, 100);
  const description = cleanStr(body.description, 1000);
  const isPublished = body.isPublished === undefined ? true : Boolean(body.isPublished);

  if (!userId || !USER_ID_RE.test(userId)) {
    throw new HttpError(400, 'Akun pengguna wajib dipilih dan terhubung dengan foto profil.');
  }
  if (referenceId && !USER_ID_RE.test(referenceId)) {
    throw new HttpError(400, 'ID referensi pengguna tidak valid.');
  }
  if (fullName.length < 2) {
    throw new HttpError(400, 'Nama lengkap wajib diisi (minimal 2 karakter).');
  }
  if (!VALID_CATEGORIES.includes(category)) {
    throw new HttpError(400, 'Kategori harus Siswa, Guru, atau Kepala Sekolah.');
  }
  if (!roleOrClass) {
    throw new HttpError(
      400,
      category === 'Siswa' ? 'Kelas wajib diisi.' : 'Jabatan wajib diisi.'
    );
  }

  return { userId, referenceId, fullName, category, roleOrClass, description, isPublished };
}

function mapRow(row: any) {
  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : undefined,
    referenceId: row.reference_id ? String(row.reference_id) : undefined,
    fullName: String(row.nama_lengkap),
    category: row.kategori as PhotoCategory,
    roleOrClass: String(row.jabatan_atau_kelas),
    description: row.keterangan ? String(row.keterangan) : '',
    fileName: String(row.nama_file),
    photoPath: String(row.path_foto),
    fileSize: Number(row.ukuran_file) || 0,
    mimeType: String(row.mime_type),
    isPublished: Boolean(row.dipublikasikan),
    createdAt: row.created_at ? String(row.created_at) : '',
    updatedAt: row.updated_at ? String(row.updated_at) : '',
  };
}

function handleError(res: Response, err: any) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  console.error('[PHOTOS]', err?.code || '', err?.message);
  return res.status(500).json({ success: false, message: 'Terjadi kesalahan pada server.' });
}

export function registerPhotoRoutes(app: Express, ensureDatabase: () => Promise<boolean>) {
  const photoJson = express.json({ limit: '4mb' });

  const dbGuard = async (_req: Request, res: Response, next: () => void) => {
    if (!(await ensureDatabase())) {
      return res.status(503).json({
        success: false,
        message: 'Database belum siap. Pastikan MySQL aktif.',
      });
    }
    next();
  };

  // ---- Ambil foto profil milik 1 pengguna berdasarkan userId / referenceId (read-only)
  app.get('/api/profile-photo', dbGuard, async (req, res) => {
    try {
      const userId = cleanStr(req.query.userId, 60);
      const referenceId = cleanStr(req.query.referenceId, 60);
      if (!userId || !USER_ID_RE.test(userId)) {
        return res.status(400).json({ success: false, message: 'ID akun pengguna tidak valid.' });
      }
      if (referenceId && !USER_ID_RE.test(referenceId)) {
        return res.status(400).json({ success: false, message: 'ID referensi tidak valid.' });
      }

      const [rows] = await db.query<any[]>(
        `SELECT id, user_id, reference_id, nama_lengkap, kategori, jabatan_atau_kelas, path_foto
         FROM galeri_foto
         WHERE dipublikasikan = 1
           AND (user_id = ? OR (? <> '' AND reference_id = ?))
         ORDER BY updated_at DESC, id DESC
         LIMIT 1`,
        [userId, referenceId, referenceId]
      );
      if (!rows[0]) {
        return res.json({ success: true, photo: null });
      }
      const r = rows[0];
      res.json({
        success: true,
        photo: {
          id: String(r.id),
          userId: r.user_id ? String(r.user_id) : undefined,
          referenceId: r.reference_id ? String(r.reference_id) : undefined,
          fullName: String(r.nama_lengkap),
          category: r.kategori as PhotoCategory,
          roleOrClass: String(r.jabatan_atau_kelas),
          photoPath: String(r.path_foto),
        },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Admin: lihat semua foto profil yang dikelola
  app.get('/api/admin/photos', requireAdmin, dbGuard, async (_req, res) => {
    try {
      const [rows] = await db.query<any[]>(
        `SELECT id, user_id, reference_id, nama_lengkap, kategori, jabatan_atau_kelas, keterangan, nama_file, path_foto, ukuran_file, mime_type, dipublikasikan, created_at, updated_at
         FROM galeri_foto
         ORDER BY created_at DESC, id DESC`
      );
      res.json({ success: true, photos: rows.map(mapRow) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Admin: tambah foto profil untuk akun pengguna tertentu
  app.post('/api/admin/photos', requireAdmin, photoJson, dbGuard, async (req, res) => {
    let savedFileName = '';
    try {
      const meta = validateMetadata(req.body);
      const [dup] = await db.query<any[]>(
        'SELECT id FROM galeri_foto WHERE user_id = ? LIMIT 1',
        [meta.userId]
      );
      if (dup[0]) {
        throw new HttpError(409, 'Akun pengguna ini sudah memiliki foto profil. Gunakan Edit / Ganti Foto.');
      }

      const parsed = parseAndValidatePhoto(req.body?.photoData, req.body?.fileName);
      const saved = await savePhotoFile(meta.category, parsed);
      savedFileName = saved.fileName;

      const id = `foto-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      await db.query(
        `INSERT INTO galeri_foto
         (id, user_id, reference_id, nama_lengkap, kategori, jabatan_atau_kelas, keterangan, nama_file, path_foto, ukuran_file, mime_type, dipublikasikan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          meta.userId,
          meta.referenceId || null,
          meta.fullName,
          meta.category,
          meta.roleOrClass,
          meta.description || null,
          saved.fileName,
          saved.photoPath,
          saved.fileSize,
          saved.mimeType,
          meta.isPublished ? 1 : 0,
        ]
      );

      const [rows] = await db.query<any[]>('SELECT * FROM galeri_foto WHERE id = ? LIMIT 1', [id]);
      res.status(201).json({ success: true, photo: mapRow(rows[0]) });
    } catch (err) {
      if (savedFileName) await deleteStoredFile(savedFileName);
      handleError(res, err);
    }
  });

  // ---- Admin: edit data, ubah akun terkait, & opsional ganti foto profil
  app.put('/api/admin/photos/:id', requireAdmin, photoJson, dbGuard, async (req, res) => {
    let newFileName = '';
    try {
      const id = cleanStr(req.params.id, 50);
      if (!ID_RE.test(id)) {
        throw new HttpError(400, 'ID foto tidak valid.');
      }

      const [existingRows] = await db.query<any[]>('SELECT * FROM galeri_foto WHERE id = ? LIMIT 1', [id]);
      if (!existingRows[0]) {
        throw new HttpError(404, 'Data foto tidak ditemukan.');
      }
      const existing = existingRows[0];
      const meta = validateMetadata(req.body);

      const [dup] = await db.query<any[]>(
        'SELECT id FROM galeri_foto WHERE user_id = ? AND id <> ? LIMIT 1',
        [meta.userId, id]
      );
      if (dup[0]) {
        throw new HttpError(409, 'Akun pengguna yang dipilih sudah memiliki foto profil lain.');
      }

      let fileName = String(existing.nama_file);
      let photoPath = String(existing.path_foto);
      let fileSize = Number(existing.ukuran_file) || 0;
      let mimeType = String(existing.mime_type);
      const oldFileToDelete = req.body?.photoData ? String(existing.nama_file) : '';

      if (req.body?.photoData) {
        const parsed = parseAndValidatePhoto(req.body.photoData, req.body?.fileName);
        const saved = await savePhotoFile(meta.category, parsed);
        newFileName = saved.fileName;
        fileName = saved.fileName;
        photoPath = saved.photoPath;
        fileSize = saved.fileSize;
        mimeType = saved.mimeType;
      }

      await db.query(
        `UPDATE galeri_foto
         SET user_id = ?, reference_id = ?, nama_lengkap = ?, kategori = ?, jabatan_atau_kelas = ?, keterangan = ?,
             nama_file = ?, path_foto = ?, ukuran_file = ?, mime_type = ?, dipublikasikan = ?
         WHERE id = ?`,
        [
          meta.userId,
          meta.referenceId || null,
          meta.fullName,
          meta.category,
          meta.roleOrClass,
          meta.description || null,
          fileName,
          photoPath,
          fileSize,
          mimeType,
          meta.isPublished ? 1 : 0,
          id,
        ]
      );

      if (oldFileToDelete && oldFileToDelete !== fileName) {
        await deleteStoredFile(oldFileToDelete);
      }

      const [rows] = await db.query<any[]>('SELECT * FROM galeri_foto WHERE id = ? LIMIT 1', [id]);
      res.json({ success: true, photo: mapRow(rows[0]) });
    } catch (err) {
      if (newFileName) await deleteStoredFile(newFileName);
      handleError(res, err);
    }
  });

  // ---- Admin: hapus foto profil & data
  app.delete('/api/admin/photos/:id', requireAdmin, dbGuard, async (req, res) => {
    try {
      const id = cleanStr(req.params.id, 50);
      if (!ID_RE.test(id)) {
        throw new HttpError(400, 'ID foto tidak valid.');
      }

      const [rows] = await db.query<any[]>('SELECT id, nama_file FROM galeri_foto WHERE id = ? LIMIT 1', [id]);
      if (!rows[0]) {
        throw new HttpError(404, 'Data foto tidak ditemukan.');
      }

      await db.query('DELETE FROM galeri_foto WHERE id = ?', [id]);
      await deleteStoredFile(String(rows[0].nama_file));
      res.json({ success: true });
    } catch (err) {
      handleError(res, err);
    }
  });
}
