// Writes lib/skill-icons.json from unpacked icon packages (npm pack into a temp folder, never installed).
//   node scripts/build-skill-icons.mjs <simple-icons/package> <devicon/package>
// The packages are only read as text; none of their code is run.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [si, dv] = process.argv.slice(2);
if (!si || !dv) throw new Error('usage: node scripts/build-skill-icons.mjs <simple-icons/package> <devicon/package>');

// skill (exactly as in content/site.json) -> [icon slug or null, cap text or sub-label or null, brand hex, VPC]
const SKILLS = {
  AWS: ['dv:amazonwebservices-plain', null, 'FF9900', 'a'],
  'Amazon EC2': [null, 'EC2', 'FF9900', 'a'],
  'Amazon VPC': [null, 'VPC', 'FF9900', 'a'],
  'AWS IAM': [null, 'IAM', 'FF9900', 'a'],
  'Application Load Balancer': [null, 'ALB', 'FF9900', 'a'],
  'Amazon EBS': [null, 'EBS', 'FF9900', 'a'],
  'Azure Database for PostgreSQL (basic)': ['si:postgresql', null, '4169E1', 'a'],
  Terraform: ['si:terraform', null, '844FBA', 'a'],
  Jenkins: ['si:jenkins', null, 'D24939', 'b'],
  'GitHub Actions': ['si:githubactions', null, '2088FF', 'b'],
  Docker: ['si:docker', null, '2496ED', 'b'],
  'Docker Compose': ['si:docker', 'compose', '2496ED', 'b'],
  'Kubernetes manifests': ['si:kubernetes', null, '326CE5', 'b'],
  MFA: [null, 'MFA', 'FF9900', 'a'],
  'Security groups': [null, 'SG', 'FF9900', 'a'],
  Trivy: ['si:trivy', null, '1904DA', 'a'],
  'OWASP Dependency-Check': ['si:owasp', null, '000000', 'a'],
  SonarQube: ['si:sonarqubeserver', null, '126ED3', 'a'],
  Python: ['si:python', null, '3776AB', 'b'],
  FastAPI: ['si:fastapi', null, '009688', 'b'],
  pytest: ['si:pytest', null, '0A9EDC', 'b'],
  Bash: ['si:gnubash', null, '4EAA25', 'b'],
  Linux: ['si:linux', null, 'FCC624', 'a'],
  Git: ['si:git', null, 'F03C2E', 'b'],
  GitLab: ['si:gitlab', null, 'FC6D26', 'b'],
  Claude: ['si:claude', null, 'D97757', 'b'],
  MCP: ['si:modelcontextprotocol', null, '000000', 'b'],
  Blender: ['si:blender', null, 'E87D0D', 'b'],
  'English (fluent)': [null, 'EN', 'd6d7dc', 'b'],
  'German (A1, learning, target B1 by end of 2027)': [null, 'DE', 'd6d7dc', 'b'],
  // extra entries for the project-page skill keys (components/Badges.jsx); the Skills keyboard only reads names from site.json
  'scikit-learn': ['si:scikitlearn', null, 'F7931E', 'b'],
  D3: ['si:d3', null, 'F9A03C', 'b'],
  Flask: ['si:flask', null, '3BABC3', 'b'],
  MySQL: ['si:mysql', null, '4479A1', 'b'],
  Unity: ['si:unity', null, '000000', 'b'],
  'C#': ['dv:csharp-plain', null, '68217A', 'b'], // simple-icons has no C# logo
  NumPy: ['si:numpy', null, '013243', 'b'],
  JavaScript: ['si:javascript', null, 'F7DF1E', 'b'],
  'Next.js': ['si:nextdotjs', null, '000000', 'b'],
  CSS: ['si:css', null, '663399', 'b'],
  'Docker Hub': ['si:docker', null, '2496ED', 'b'], // neither set has a Docker Hub logo, so the Docker whale stands in
  'Amazon ECR': [null, 'ECR', 'FF9900', 'a'], // no ECR logo in either set
};

async function readIcon(ref) {
  const [pack, slug] = ref.split(':');
  const file = pack === 'si' ? path.join(si, 'icons', `${slug}.svg`) : path.join(dv, 'icons', slug.split('-')[0], `${slug}.svg`);
  const svg = await readFile(file, 'utf8');
  const paths = [...svg.matchAll(/<path\b[^>]*?\sd="([^"]+)"/g)];
  const vb = /viewBox="0 0 ([\d.]+) \1"/.exec(svg)?.[1];
  // only plain path data goes into the JSON, so nothing else from the package can reach the page
  if (paths.length !== 1 || !vb || !/^[MmZzLlHhVvCcSsQqTtAa0-9eE\s,.+-]+$/.test(paths[0][1])) throw new Error(`unexpected SVG: ${ref}`);
  return { d: paths[0][1], vb: Number(vb) };
}

const version = async (dir) => JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8')).version;
const mitNotice = (await readFile(path.join(dv, 'LICENSE'), 'utf8')).trim();

const skills = {};
for (const [name, [ref, text, hex, group]] of Object.entries(SKILLS)) {
  skills[name] = { icon: ref && await readIcon(ref), text, hex: `#${hex.toLowerCase()}`, group };
}
const sources = {
  'simple-icons': { version: await version(si), licence: 'CC0-1.0' },
  devicon: { version: await version(dv), licence: 'MIT', notice: mitNotice },
  note: 'Logos are trademarks of their owners. Only the AWS and C# logos come from devicon; other paths are from simple-icons.',
};
const out = new URL('../lib/skill-icons.json', import.meta.url);
await writeFile(out, `${JSON.stringify({ sources, skills })}\n`);
