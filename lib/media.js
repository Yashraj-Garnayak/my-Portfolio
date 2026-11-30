// Drop photos and videos into media/<project-slug>/. They are listed on each request: no rebuild.
import { readdir } from 'node:fs/promises';
import path from 'node:path';

export const MEDIA_ROOT = path.join(process.cwd(), 'media');
export const TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
};

/** @returns {Promise<{name: string, type: 'image'|'video', url: string}[]>} sorted by file name */
export async function getMedia(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) return [];
  const names = await readdir(path.join(MEDIA_ROOT, slug)).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return names
    .filter((name) => !name.startsWith('.') && TYPES[path.extname(name).toLowerCase()])
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => ({ name, type: TYPES[path.extname(name).toLowerCase()].split('/')[0], url: `/media/${slug}/${encodeURIComponent(name)}` }));
}

/** The card's still picture and demo video: the first of each kind. */
export const cardMedia = (media) => ({ image: media.find((item) => item.type === 'image'), video: media.find((item) => item.type === 'video') });
