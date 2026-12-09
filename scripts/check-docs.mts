/**
 * Verifica o padrão da documentação (docs/documentation-guide.md):
 * - front matter com title, description, audience, sources e last_reviewed (YYYY-MM-DD);
 * - um único H1, igual ao title;
 * - seção final "## Related documents" (exceto o índice docs/README.md);
 * - caminhos em `sources` existem;
 * - links relativos (e âncoras dentro de arquivos .md) apontam para algo que existe.
 * Também confere os links relativos de README.md, README.pt-BR.md, CONTRIBUTING.md, SECURITY.md e CHANGELOG.md.
 *
 *   npm run docs:check
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DOCS = path.join(ROOT, 'docs');
const ROOT_FILES = ['README.md', 'README.pt-BR.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md'];
const REQUIRED_KEYS = ['title', 'description', 'audience', 'sources', 'last_reviewed'] as const;
const AUDIENCES = new Set(['users', 'operators', 'contributors', 'everyone']);

const errors: string[] = [];
const fail = (file: string, message: string): void => void errors.push(`${path.relative(ROOT, file)}: ${message}`);

function markdownFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return markdownFiles(full);
    return entry.endsWith('.md') ? [full] : [];
  });
}

/** Front matter simples: `chave: valor` e listas `  - item` (só o que o guia permite). */
function parseFrontMatter(text: string): Record<string, string | string[]> | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) return null;
  const result: Record<string, string | string[]> = {};
  let listKey: string | null = null;
  for (const line of match[1]!.split(/\r?\n/)) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) {
      (result[listKey] as string[]).push(unquote(item[1]!));
      continue;
    }
    const pair = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!pair) continue;
    const [, key, value] = pair as unknown as [string, string, string];
    if (value === '' || value === '[]') {
      result[key] = [];
      listKey = value === '' ? key : null;
    } else {
      result[key] = unquote(value);
      listKey = null;
    }
  }
  return result;
}

const unquote = (value: string) => value.trim().replace(/^"(.*)"$/, '$1');

/** Âncora no estilo do GitHub: minúsculas, sem pontuação, espaços viram hífens. */
const slug = (heading: string) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

function anchorsOf(text: string): Set<string> {
  const anchors = new Set<string>();
  const counts = new Map<string, number>();
  for (const line of withoutFences(text).split('\n')) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!heading) continue;
    const base = slug(heading[1]!);
    const seen = counts.get(base) ?? 0;
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
    counts.set(base, seen + 1);
  }
  return anchors;
}

/** Remove blocos de código cercados (títulos dentro deles não contam). */
const withoutFences = (text: string) => text.replace(/^```[\s\S]*?^```/gm, '');
/** Remove também código inline (links dentro dele não contam). */
const withoutCode = (text: string) => withoutFences(text).replace(/`[^`\n]*`/g, '');

function checkLinks(file: string, text: string): void {
  const body = withoutCode(text);
  for (const match of body.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1]!;
    if (/^[a-z]+:/i.test(target) || target.startsWith('//')) continue; // externo (http, mailto…)
    const [rawPath, anchor] = target.split('#') as [string, string | undefined];
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      fail(file, `malformed link: ${target}`);
      continue;
    }
    const resolved = rawPath === '' ? file : path.resolve(path.dirname(file), decoded);
    // Fora do repositório = caminho da interface do GitHub (ex.: ../../security/advisories/new), não um arquivo.
    if (path.relative(ROOT, resolved).startsWith('..')) continue;
    if (!existsSync(resolved)) {
      fail(file, `broken link: ${target}`);
      continue;
    }
    if (anchor && resolved.endsWith('.md') && !anchorsOf(readFileSync(resolved, 'utf8')).has(anchor)) {
      fail(file, `missing anchor: ${target}`);
    }
  }
}

function checkDoc(file: string): void {
  const text = readFileSync(file, 'utf8');
  const meta = parseFrontMatter(text);
  if (!meta) {
    fail(file, 'missing YAML front matter');
    return;
  }

  for (const key of REQUIRED_KEYS) if (!(key in meta)) fail(file, `front matter without "${key}"`);
  if (typeof meta.audience === 'string' && !AUDIENCES.has(meta.audience)) fail(file, `invalid audience "${meta.audience}"`);
  if (typeof meta.last_reviewed === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(meta.last_reviewed)) {
    fail(file, 'last_reviewed must be YYYY-MM-DD');
  }
  if (!Array.isArray(meta.sources)) fail(file, 'sources must be a list');
  else for (const source of meta.sources) if (!existsSync(path.join(ROOT, source))) fail(file, `source does not exist: ${source}`);

  const h1 = withoutFences(text)
    .split('\n')
    .filter((line) => /^#\s/.test(line));
  if (h1.length !== 1) fail(file, `expected exactly one H1, found ${h1.length}`);
  else if (typeof meta.title === 'string' && h1[0]!.slice(2).trim() !== meta.title) fail(file, 'H1 differs from title');

  const h2 = withoutFences(text)
    .split('\n')
    .filter((line) => /^##\s/.test(line));
  // O índice (docs/README.md) é a exceção: ele mesmo é a lista de documentos.
  if (file !== path.join(DOCS, 'README.md') && h2.at(-1)?.trim() !== '## Related documents') {
    fail(file, 'last H2 must be "## Related documents"');
  }

  checkLinks(file, text);
}

if (!existsSync(DOCS)) {
  console.error('docs/ not found (run from the repository root)');
  process.exit(1);
}

const docs = markdownFiles(DOCS);
docs.forEach(checkDoc);
for (const name of ROOT_FILES) {
  const file = path.join(ROOT, name);
  if (existsSync(file)) checkLinks(file, readFileSync(file, 'utf8'));
}

if (errors.length) {
  console.error(`Documentation check failed (${errors.length}):\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.info(`Documentation OK: ${docs.length} documents, standard and links verified.`);
