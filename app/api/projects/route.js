// Read-only: project data plus each project's media list.
import { getProjects } from '@/lib/content';
import { getMedia } from '@/lib/media';

export const dynamic = 'force-dynamic';

export async function GET() {
  const projects = await getProjects();
  return Response.json({ projects: await Promise.all(projects.map(async (p) => ({ ...p, media: await getMedia(p.slug) }))) });
}
