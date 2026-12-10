/**
 * Gera THIRD_PARTY_NOTICES com as licenças do software de terceiros distribuído na imagem Docker:
 * - pacotes de produção instalados (diretos e transitivos), inclusive os embutidos no bundle do frontend;
 * - pacotes que o Next.js embute em node_modules/next/dist/compiled;
 * - fontes do next/font/google e o core-js do polyfill do Next.
 * Os textos que não vêm no pacote ficam em scripts/licenses, copiados do repositório oficial de cada projeto.
 * A saída é determinística (ordenada e sem datas). Pacotes sem arquivo de licença são listados como tal, com os
 * dados do package.json: o texto de copyright nunca é inventado.
 *
 *   npm run licenses
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUTPUT = 'THIRD_PARTY_NOTICES';
const NEXT_COMPILED = 'node_modules/next/dist/compiled';
const NEXT_POLYFILL = 'node_modules/next/dist/build/polyfills/polyfill-nomodule.js';
const SOURCES = 'src';
const EXTRA_LICENSES = 'scripts/licenses';

/** Pacotes distribuídos sem arquivo de licença cujo texto oficial está em scripts/licenses. */
const UPSTREAM_LICENSES: Readonly<Record<string, string>> = {
  'client-only': 'react',
  'react-compiler-runtime': 'react',
  '@edge-runtime/cookies': 'edge-runtime',
  '@edge-runtime/ponyfill': 'edge-runtime',
  '@edge-runtime/primitives': 'edge-runtime',
};

/**
 * Pastas de next/dist/compiled sem licença nem package.json, já analisadas: código do próprio Next, ferramentas de
 * build/desenvolvimento que não vão na imagem e o image-detector (parte do image-size, listado à parte).
 */
const KNOWN_UNLICENSED = new Set([
  '@modelcontextprotocol/sdk',
  '@next/react-refresh-utils',
  'cssnano-simple',
  'image-detector',
  'next-devtools',
  'next-server',
  'postcss-plugin-stub-for-cssnano-simple',
]);

const SEPARATOR = '='.repeat(80);

export interface LockEntry {
  readonly dev?: boolean;
  readonly devOptional?: boolean;
  readonly optional?: boolean;
}

export interface Manifest {
  readonly name?: string;
  readonly version?: string;
  readonly license?: string | { readonly type?: string };
  readonly author?: string | { readonly name?: string; readonly email?: string; readonly url?: string };
  readonly repository?: string | { readonly url?: string };
}

export interface Notice {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly author: string;
  readonly repository: string;
  readonly files: readonly { readonly name: string; readonly text: string }[];
}

/** LICENSE, LICENCE, COPYING, COPYRIGHT, NOTICE e variações (LICENSE-MIT, ThirdPartyNotices.txt), nunca código. */
export const isLicenseFile = (name: string): boolean =>
  /^(un)?licen[sc]e|^copying|^copyright|^notice|^third-?party-?(notice|licen[sc]e)/i.test(name) &&
  !/\.([cm]?[jt]sx?|json|map)$/i.test(name);

/** sharp e @img/* ficam fora da imagem (outputFileTracingExcludes em next.config.ts; scripts/check-image.sh confere). */
const isExcluded = (name: string): boolean => name === 'sharp' || name.startsWith('@img/');

export const packageName = (lockPath: string): string => lockPath.slice(lockPath.lastIndexOf('node_modules/') + 13);

/**
 * Caminhos dos pacotes de produção no package-lock.json. `devOptional` fica fora: são ferramentas de desenvolvimento
 * que só aparecem na árvore de produção como dependência opcional (ex.: playwright, peer opcional do next).
 */
export const productionPaths = (packages: Readonly<Record<string, LockEntry>>): string[] =>
  Object.entries(packages)
    .filter(([lockPath, entry]) => lockPath !== '' && !entry.dev && !entry.devOptional && !isExcluded(packageName(lockPath)))
    .map(([lockPath]) => lockPath);

export function toNotice(manifest: Manifest, fallback: { name: string; version: string }, files: Notice['files']): Notice {
  const { license, author, repository } = manifest;
  return {
    name: manifest.name ?? fallback.name,
    version: manifest.version ?? fallback.version,
    license: (typeof license === 'string' ? license : license?.type) || 'not declared',
    author:
      (typeof author === 'string' ? author : [author?.name, author?.email && `<${author.email}>`, author?.url].filter(Boolean).join(' ')) ||
      'not declared',
    repository: (typeof repository === 'string' ? repository : repository?.url) || 'not declared',
    files,
  };
}

const label = (notice: Notice): string => `${notice.name}@${notice.version}`;

export function renderNotices(notices: readonly Notice[]): string {
  // O mesmo pacote pode estar instalado em mais de um caminho. A ordem é por código, não por idioma da máquina.
  const unique = new Map(notices.map((notice) => [label(notice), notice]));
  const sorted = [...unique.values()].sort((a, b) => (label(a) < label(b) ? -1 : 1));
  const missing = sorted.filter((notice) => notice.files.length === 0);

  const sections = sorted.map((notice) => {
    const header = `${SEPARATOR}\n${label(notice)}\nDeclared license: ${notice.license}`;
    if (notice.files.length === 0) {
      return `${header}\nAuthor: ${notice.author}\nRepository: ${notice.repository}\n\nNO LICENSE FILE is bundled with this package.\n`;
    }
    const texts = notice.files.map((file) => `--- ${file.name} ---\n\n${file.text.replace(/\r\n?/g, '\n').trim()}\n`);
    return `${header}\n\n${texts.join('\n')}`;
  });

  return [
    'THIRD-PARTY SOFTWARE NOTICES\n\nrabbitmq-flow is distributed with the third-party software listed below, under the licenses of each package.\n',
    `Packages without a bundled license file (${missing.length}):\n${missing.map((n) => `  - ${label(n)} (${n.license})\n`).join('')}`,
    ...sections,
  ].join('\n');
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

const extraLicense = (name: string): Notice['files'] => [
  { name: 'LICENSE', text: readFileSync(path.join(EXTRA_LICENSES, `${name}.txt`), 'utf8') },
];

const licenseFiles = (dir: string): Notice['files'] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isLicenseFile(entry.name))
    .map((entry) => entry.name)
    .sort()
    .map((name) => ({ name, text: readFileSync(path.join(dir, name), 'utf8') }));

const readManifest = (dir: string): Manifest => {
  const file = path.join(dir, 'package.json');
  return existsSync(file) ? (readJson(file) as Manifest) : {};
};

function installedNotices(): Notice[] {
  const { packages } = readJson('package-lock.json') as { packages: Record<string, LockEntry> };
  return productionPaths(packages).flatMap((lockPath) => {
    if (!existsSync(path.join(lockPath, 'package.json'))) {
      // Binários de outras plataformas são opcionais; qualquer outra ausência deixaria o arquivo incompleto.
      if (packages[lockPath]?.optional) return [];
      throw new Error(`${lockPath} is not installed (run npm ci)`);
    }
    return [toNotice(readManifest(lockPath), { name: packageName(lockPath), version: 'unknown' }, licenseFiles(lockPath))];
  });
}

/** Cada pasta com licença ou com um package.json nomeado é um pacote; a maioria deles não declara a versão. */
function vendoredNotices(dir: string, nextVersion: string): Notice[] {
  const name = path.relative(NEXT_COMPILED, dir).split(path.sep).join('/');
  const files = licenseFiles(dir);
  const manifest = readManifest(dir);
  const version = `${manifest.version ?? 'unknown'} (vendored in next@${nextVersion})`;
  const own = files.length > 0 || manifest.name ? [toNotice({ ...manifest, name, version }, { name, version }, files)] : [];
  const nested = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => vendoredNotices(path.join(dir, entry.name), nextVersion));
  return [...own, ...nested];
}

/** Pacotes de primeiro nível (com escopo, se houver) que não geraram nenhum aviso e não estão entre os conhecidos. */
export const uncoveredPackages = (packages: readonly string[], noticeNames: readonly string[]): string[] =>
  packages.filter((pkg) => !KNOWN_UNLICENSED.has(pkg) && !noticeNames.some((name) => name === pkg || name.startsWith(`${pkg}/`)));

/** Falha se uma atualização do Next embutir um pacote que não dá para identificar, em vez de omiti-lo em silêncio. */
function checkedVendoredNotices(nextVersion: string): Notice[] {
  const notices = vendoredNotices(NEXT_COMPILED, nextVersion);
  const folders = (dir: string) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  const packages = folders(NEXT_COMPILED).flatMap((name) =>
    name.startsWith('@') ? folders(path.join(NEXT_COMPILED, name)).map((child) => `${name}/${child}`) : [name],
  );
  const uncovered = uncoveredPackages(packages, notices.map((notice) => notice.name));
  if (uncovered.length) throw new Error(`No license information in ${NEXT_COMPILED}: ${uncovered.join(', ')}`);
  return notices;
}

/** Nomes importados de next/font/google (ex.: Space_Grotesk). */
export const googleFonts = (source: string): string[] =>
  [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]next\/font\/google['"]/g)]
    .flatMap((match) => (match[1] ?? '').split(','))
    .map((name) => name.trim())
    .filter(Boolean);

/** Itens distribuídos que não vêm de um pacote npm com licença. Sem o texto em scripts/licenses, a geração falha. */
function extraNotices(nextVersion: string): Notice[] {
  const sources = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file));
  const fonts = [...new Set(sources.flatMap((file) => googleFonts(readFileSync(path.join(SOURCES, file), 'utf8'))))];
  const coreJs = /version:"([\d.]+)",mode:"global"/.exec(readFileSync(NEXT_POLYFILL, 'utf8'))?.[1];
  if (!coreJs) throw new Error(`core-js version not found in ${NEXT_POLYFILL}`);
  return [
    ...fonts.map((font) =>
      toNotice(
        { license: 'OFL-1.1', repository: 'https://github.com/google/fonts' },
        { name: `${font.replaceAll('_', ' ')} (font)`, version: 'Google Fonts' },
        extraLicense(font),
      ),
    ),
    toNotice(
      { license: 'MIT', author: 'Denis Pushkarev', repository: 'https://github.com/zloirock/core-js' },
      { name: 'core-js', version: `${coreJs} (bundled in next@${nextVersion})` },
      extraLicense('core-js'),
    ),
  ];
}

if (import.meta.main) {
  const nextVersion = readManifest('node_modules/next').version ?? 'unknown';
  // Se o Next mudar a pasta de lugar, readdirSync falha aqui em vez de gerar um arquivo incompleto.
  const notices = [...installedNotices(), ...checkedVendoredNotices(nextVersion), ...extraNotices(nextVersion)].map((notice) => {
    const upstream = UPSTREAM_LICENSES[notice.name];
    return upstream && !notice.files.length ? { ...notice, files: extraLicense(upstream) } : notice;
  });
  writeFileSync(OUTPUT, renderNotices(notices));
  const missing = notices.filter((notice) => notice.files.length === 0).map(label).sort();
  console.info(`${OUTPUT}: ${notices.length} packages.`);
  if (missing.length) console.warn(`Without a bundled license file (${missing.length}):\n${missing.map((m) => `  - ${m}`).join('\n')}`);
}
