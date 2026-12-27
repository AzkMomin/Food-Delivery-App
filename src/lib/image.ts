import { request } from '../api/client.ts';
import { t } from './i18n.ts';

const MAX_SIDE = 1200;

async function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Shrinks a photo on the device: faster upload, less storage. */
export async function shrinkPhoto(file: File, maxSide = MAX_SIDE): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error(t('Please choose a photo.'));
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(t('This photo format is not supported. Please use a JPG or PNG.'));
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('Could not read the photo.'));
  context.fillStyle = '#fff'; // transparent PNGs get a white background
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob = await toBlob(canvas, 'image/webp', 0.82);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', 0.82); // older Safari
  if (!blob) throw new Error(t('Could not process the photo.'));
  return blob;
}

/** Shrinks a photo, then uploads it as a public picture (dishes, restaurants, rider faces). */
export async function uploadPhoto(file: File, maxSide = MAX_SIDE): Promise<string> {
  const blob = await shrinkPhoto(file, maxSide);
  const { url } = await request<{ url: string }>('/uploads', { method: 'POST', file: blob });
  return url;
}
