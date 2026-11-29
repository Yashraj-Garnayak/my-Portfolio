import { getProject } from '@/lib/content';
import { getMedia } from '@/lib/media';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const { slug } = await params;
  const project = await getProject(slug);
  if (!project) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ ...project, media: await getMedia(slug) });
}
