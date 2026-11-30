// Serves media/<slug>/<file>. Not in public/, so files added after `next build` are served too.
import { open, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { MEDIA_ROOT, TYPES } from '@/lib/media';
import { isInside, mediaExtension, parseRange } from '@/lib/range';

export const dynamic = 'force-dynamic';

const reply = (status, headers) => new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff', ...headers } });

async function find(request, params) {
  const { slug } = await params;
  let file;
  try {
    // taken from the URL and decoded exactly once, so it is checked in the same form it is opened
    file = decodeURIComponent(new URL(request.url).pathname.split('/').pop());
  } catch {
    return null;
  }
  const extension = mediaExtension(slug, file, TYPES);
  if (!extension) return null;
  try {
    const [root, real] = await Promise.all([realpath(MEDIA_ROOT), realpath(path.join(MEDIA_ROOT, slug, file))]);
    if (!isInside(root, real, path.sep)) return null; // a symlink that leads outside media/
    const info = await stat(real);
    return info.isFile() ? { real, size: info.size, type: TYPES[extension] } : null;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'ELOOP'].includes(error.code)) return null;
    throw error;
  }
}

const headersFor = (type, length) => ({ 'Content-Type': type, 'Content-Length': String(length), 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' });

export async function GET(request, { params }) {
  const found = await find(request, params);
  if (!found) return reply(404);
  const { real, size, type } = found;
  const range = parseRange(request.headers.get('range'), size);
  if (range === 'unsatisfiable') return reply(416, { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' });
  const length = range ? range.end - range.start + 1 : size;
  const headers = headersFor(type, length);
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
  if (length === 0) return reply(200, headers);
  const handle = await open(real);
  const stream = handle.createReadStream(range ?? { start: 0, end: size - 1 }); // closes the file when done or cancelled
  return new Response(Readable.toWeb(stream), { status: range ? 206 : 200, headers: { 'X-Content-Type-Options': 'nosniff', ...headers } });
}

// without this, HEAD would run GET and leave a file open
export async function HEAD(request, { params }) {
  const found = await find(request, params);
  return found ? reply(200, headersFor(found.type, found.size)) : reply(404);
}
