import type { RequestHandler } from 'express';
import path from 'node:path';
import { deleteImage, imageDirectory, imageUpload, saveImage } from './image-upload.js';

export const businessPhotoDirectory = imageDirectory('businesses');
export const businessPhotoUpload: RequestHandler = imageUpload('photo', 'Ukuran foto profil maksimal 5 MB.');

export async function saveBusinessPhoto(file: Express.Multer.File): Promise<string> {
  const filename = await saveImage(file, 'businesses');
  return `/uploads/businesses/${filename}`;
}

export async function deleteBusinessPhoto(photo: string): Promise<void> {
  if (!photo.startsWith('/uploads/businesses/')) return;
  await deleteImage(path.basename(photo), 'businesses');
}
