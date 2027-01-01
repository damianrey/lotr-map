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

test('a cópia tem os desenhos que as páginas mostram', () => {
  const usados = ['index.html', 'arvore.html', 'css/estilo.css', 'css/arvore.css', 'js/comum.js', 'js/aparencia.js', 'js/terreno.js']
    .flatMap((arquivo) => readFileSync(new URL(arquivo, raiz), 'utf8').match(/texturas\/[\w-]+\.\w+/g) ?? [])
    .filter((caminho) => !caminho.endsWith('previa.jpg')); // só aparece quando alguém compartilha o link
  assert.ok(usados.length > 0);
  assert.deepEqual([...new Set(usados)].filter((caminho) => !guardados.includes(caminho)), []);
});

test('a cópia não pede arquivo que não existe, o que faria a instalação falhar', () => {
  assert.deepEqual(guardados.filter((caminho) => !existsSync(new URL(caminho, raiz))), []);
});
