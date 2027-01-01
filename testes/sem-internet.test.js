import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const raiz = new URL('../', import.meta.url);
const [, lista] = readFileSync(new URL('sw.js', raiz), 'utf8').match(/const ARQUIVOS = \[([\s\S]*?)\];/);
const guardados = [...(/\bARVORE,/.test(lista) ? [['', 'arvore.html']] : []), ...lista.matchAll(/'([^']+)'/g)].map(([, caminho]) => caminho);

test('a cópia para uso sem internet tem todos os arquivos das duas páginas', () => {
  const doSite = ['css', 'dados', 'js'].flatMap((pasta) => readdirSync(new URL(`${pasta}/`, raiz)).map((nome) => `${pasta}/${nome}`));
  assert.deepEqual(['arvore.html', ...doSite].filter((caminho) => !guardados.includes(caminho)), []);
});

test('a cópia não pede arquivo que não existe, o que faria a instalação falhar', () => {
  assert.deepEqual(guardados.filter((caminho) => !existsSync(new URL(caminho, raiz))), []);
});
