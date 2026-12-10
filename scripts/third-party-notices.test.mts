import { describe, expect, it } from 'vitest';
import { googleFonts, isLicenseFile, productionPaths, renderNotices, toNotice, uncoveredPackages } from './third-party-notices.mjs';

const fallback = { name: 'pkg', version: '1.0.0' };

describe('third-party-notices', () => {
  it('reconhece arquivos de licença e ignora código', () => {
    const accepted = ['LICENSE', 'license.md', 'LICENCE.txt', 'LICENSE-MIT', 'COPYING', 'NOTICE', 'CopyrightNotice.txt', 'THIRD-PARTY-NOTICES.txt'];
    expect(accepted.filter((name) => !isLicenseFile(name))).toEqual([]);
    expect(['README.md', 'license.js', 'notice.d.ts', 'licenses.json'].filter(isLicenseFile)).toEqual([]);
  });

  it('identifica as fontes importadas do next/font/google', () => {
    expect(googleFonts("import { Space_Grotesk, Space_Mono } from 'next/font/google';")).toEqual(['Space_Grotesk', 'Space_Mono']);
    const twoImports = "import { Inter } from 'next/font/google';\nimport { Lora } from 'next/font/google';";
    expect(googleFonts(twoImports)).toEqual(['Inter', 'Lora']);
    expect(googleFonts("import { cookies } from 'next/headers';")).toEqual([]);
  });

  it('aponta pacotes embutidos no Next sem nenhum aviso', () => {
    const packages = ['ws', 'hash.js', 'next-server', '@scope/novo', 'novo'];
    expect(uncoveredPackages(packages, ['ws', 'hash.js/sha256', 'novo-outro'])).toEqual(['@scope/novo', 'novo']);
  });

  it('mantém só pacotes de produção e exclui sharp e @img', () => {
    const paths = productionPaths({
      '': {},
      'node_modules/zod': {},
      'node_modules/a/node_modules/@scope/b': { optional: true },
      'node_modules/vitest': { dev: true },
      'node_modules/playwright': { devOptional: true },
      'node_modules/sharp': { optional: true },
      'node_modules/@img/sharp-libvips-linux-x64': { optional: true },
    });
    expect(paths).toEqual(['node_modules/zod', 'node_modules/a/node_modules/@scope/b']);
  });

  it('gera a mesma saída em qualquer ordem, sem duplicar pacotes', () => {
    const a = toNotice({ name: 'a', license: 'MIT' }, fallback, [{ name: 'LICENSE', text: 'texto A\r\n' }]);
    const b = toNotice({ name: 'b', license: 'ISC' }, fallback, [{ name: 'LICENSE', text: 'texto B' }]);
    const output = renderNotices([b, a, b]);
    expect(output).toBe(renderNotices([a, b]));
    expect(output.match(/texto [AB]/g)).toEqual(['texto A', 'texto B']);
    expect(output).not.toContain('\r');
  });

  it('marca pacotes sem arquivo de licença com os dados do package.json', () => {
    const notice = toNotice({ license: 'MIT', author: { name: 'Ana' }, repository: { url: 'git+https://example.com/pkg.git' } }, fallback, []);
    const output = renderNotices([notice]);
    expect(output).toContain('without a bundled license file (1):\n  - pkg@1.0.0 (MIT)');
    expect(output).toContain('Author: Ana\nRepository: git+https://example.com/pkg.git\n\nNO LICENSE FILE');
    expect(toNotice({}, fallback, [])).toMatchObject({ license: 'not declared', author: 'not declared', repository: 'not declared' });
  });
});
