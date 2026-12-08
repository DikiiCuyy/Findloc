import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import type { RequestHandler } from 'express';
import multer from 'multer';
import path from 'node:path';

const uploadsDirectory = path.resolve(process.cwd(), 'uploads');
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function imageExtension(mimeType: string, buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (
    mimeType === 'image/jpeg' &&
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) return 'jpg';

  if (
    mimeType === 'image/png' &&
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) return 'png';

  if (
    mimeType === 'image/webp' &&
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return 'webp';

  return null;
}

export function imageUpload(fieldName: string, sizeMessage: string): RequestHandler {
  const memoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!allowedMimeTypes.has(file.mimetype)) {
        callback(new Error('Gunakan gambar JPG, PNG, atau WebP.'));
        return;
      }
      callback(null, true);
    },
  });

  return (req, res, next) => {
    memoryUpload.single(fieldName)(req, res, (error) => {
      if (error instanceof multer.MulterError) {
        const tooLarge = error.code === 'LIMIT_FILE_SIZE';
        res.status(tooLarge ? 413 : 400).json({
          error: tooLarge ? sizeMessage : 'Unggah satu gambar saja.',
        });
        return;
      }
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (req.file && !imageExtension(req.file.mimetype, req.file.buffer)) {
        res.status(400).json({ error: 'Isi file bukan gambar JPG, PNG, atau WebP yang valid.' });
        return;
      }
      next();
    });
  };
}

export function imageDirectory(name: string): string {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Direktori unggahan tidak valid.');
  return path.join(uploadsDirectory, name);
}

export async function saveImage(file: Express.Multer.File, directory: string): Promise<string> {
  const extension = imageExtension(file.mimetype, file.buffer);
  if (!extension) throw new Error('Isi file bukan gambar JPG, PNG, atau WebP yang valid.');
  const targetDirectory = imageDirectory(directory);
  await mkdir(targetDirectory, { recursive: true });
  const filename = `${randomUUID()}.${extension}`;
  await writeFile(path.join(targetDirectory, filename), file.buffer, { flag: 'wx' });
  return filename;
}

export async function deleteImage(filename: string, directory: string): Promise<void> {
  if (!/^[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(filename)) return;
  try {
    await unlink(path.join(imageDirectory(directory), filename));
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
}
