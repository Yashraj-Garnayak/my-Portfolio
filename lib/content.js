// All page text lives in content/*.json and is read on every request, so edits show without a rebuild.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const read = async (name) => JSON.parse(await readFile(path.join(process.cwd(), 'content', name), 'utf8'));

export const getSite = () => read('site.json');
export const getProjects = async () => (await read('projects.json')).projects;
export const getProject = async (slug) => (await getProjects()).find((p) => p.slug === slug);
