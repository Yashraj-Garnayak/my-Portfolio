// media/ is read from disk at run time, so Vercel's file tracing cannot see it: include it in every route that reads it.
const media = ['./media/**/*'];
export default {
  devIndicators: false,
  outputFileTracingIncludes: {
    '/': media,
    '/projects/[slug]': media,
    '/media/[slug]/[file]': media,
    '/api/projects': media,
    '/api/projects/[slug]': media,
  },
};
