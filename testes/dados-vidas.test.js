import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { montarVidas } from '../js/vidas.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}.json`, import.meta.url), 'utf8'));
const porId = (lista) => new Map(lista.map((item) => [item.id, item]));
const { vidas: lista } = ler('vidas');
const paradas = lista.flatMap(({ id, paradas: dela }) => dela.map((parada, i) => ({ ...parada, onde: `${id}, parada ${i + 1}` })));
const fora = (falha) => paradas.filter(falha).map(({ onde }) => onde);

test('toda vida do site passa na conferência', () => {
  const { vidas, erros } = montarVidas(lista, {
    pessoas: porId(ler('personagens').personagens),
    lugares: porId(ler('lugares').lugares),
    eventos: new Set(ler('eventos').eventos.map(({ id }) => id)),
  });
  assert.deepEqual(erros, []);
  for (const id of ['galadriel', 'elrond', 'gandalf', 'sauron', 'cirdan', 'beren', 'turin', 'tuor', 'elendil', 'aragorn', 'bilbo', 'gollum']) assert.ok(vidas.some((vida) => vida.id === id), id);
});

test('todo texto é curto e tem tradução', () => {
  const { vidas: ingles } = ler('ingles');
  assert.deepEqual(fora(({ texto }) => texto.length > 200), []);
  assert.deepEqual(fora(({ texto }) => !ingles[texto]), []);
  const usados = new Set(paradas.map(({ texto }) => texto));
  assert.deepEqual(Object.keys(ingles).filter((texto) => !usados.has(texto)), []);
});

test('o ano segue o formato das datas dos personagens', () => {
  assert.deepEqual(fora(({ ano }) => ano !== undefined && !/^(c\. )?[PSTQ]\.E\. \d+$/.test(ano)), []);
});

test('o que só está em Contos Inacabados vem marcado', () => {
  assert.deepEqual(fora(({ fonte, incerto }) => fonte === 'contos' && !incerto), []);
});
