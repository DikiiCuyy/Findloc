import type { RequestHandler } from 'express';
import { deleteImage, imageDirectory, imageExtension, imageUpload, saveImage } from './image-upload.js';
import path from 'node:path';

export const catalogPhotoDirectory = imageDirectory('catalog');
export const catalogPhotoExtension = imageExtension;
export const catalogPhotoUpload: RequestHandler = imageUpload('photo', 'Ukuran foto maksimal 5 MB.');

export async function saveCatalogPhoto(file: Express.Multer.File): Promise<string> {
  const filename = await saveImage(file, 'catalog');
  return `/uploads/catalog/${filename}`;
}

export async function deleteCatalogPhoto(photo: string): Promise<void> {
  await deleteImage(path.basename(photo), 'catalog');
}
