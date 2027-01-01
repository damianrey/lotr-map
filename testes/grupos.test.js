import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { acenderGrupo, contarGrupos, SEM_FILTRO } from '../js/grupos.js';
import { lerPersonagens } from '../js/parentesco.js';

const montar = (personagens) => lerPersonagens({ casas: [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }], personagens }, assert.fail);
const pequena = montar([
  { id: 'rei', nome: 'Rei', casa: 'a', povo: ['homem'], eras: [2], governante: 'Rei' },
  { id: 'filho', nome: 'Filho', casa: 'a', povo: ['homem'], eras: [2, 3], pais: ['rei', 'elfa'] },
  { id: 'elfa', nome: 'Elfa', casa: 'b', povo: ['elfo', 'ainu'], eras: [1, 2] },
  { id: 'neto', nome: 'Neto', casa: 'b', povo: ['homem'], eras: [3], pais: ['filho'], governante: 'Rei' },
]);
const acesos = (arvore, filtro) => [...acenderGrupo(arvore, { ...SEM_FILTRO, ...filtro }).forte].sort();

test('sem filtro, nada acende e a contagem é a de cada grupo inteiro', () => {
  assert.equal(acenderGrupo(pequena, SEM_FILTRO), null);
  const { povo, era, casa, governantes, total } = contarGrupos(pequena, SEM_FILTRO);
  assert.deepEqual([povo.get('homem'), povo.get('elfo'), povo.get('ainu')], [3, 1, 1]);
  assert.deepEqual([era.get(1), era.get(2), era.get(3)], [1, 3, 2]);
  assert.deepEqual([casa.get('a'), casa.get('b'), governantes, total], [2, 2, 2, 4]);
});

test('os filtros se combinam: um de cada tipo', () => {
  assert.deepEqual(acesos(pequena, { povo: 'homem' }), ['filho', 'neto', 'rei']);
  assert.deepEqual(acesos(pequena, { povo: 'homem', era: 3 }), ['filho', 'neto']);
  assert.deepEqual(acesos(pequena, { povo: 'homem', era: 3, governantes: true }), ['neto']);
  assert.deepEqual(acesos(pequena, { era: 0 }), []);
});

test('a contagem diz quantos acenderiam ao trocar aquele filtro', () => {
  const { povo, era, casa, governantes, total } = contarGrupos(pequena, { ...SEM_FILTRO, povo: 'homem', era: 3 });
  assert.equal(total, 2);
  assert.deepEqual([povo.get('homem'), povo.get('elfo')], [2, undefined]);
  assert.deepEqual([era.get(2), era.get(3)], [2, 2]);
  assert.deepEqual([casa.get('a'), casa.get('b'), governantes], [1, 1, 1]);
});

test('acendem só as linhas entre pessoas do grupo', () => {
  const { familias, suave } = acenderGrupo(pequena, { ...SEM_FILTRO, casa: 'a' });
  assert.equal(suave.size, 0);
  assert.deepEqual([...familias].map(([, { forte, suave: s }]) => [forte.size, [...s].sort()]), [[0, ['filho', 'rei']]]);
});

test('nos dados de verdade, a contagem confere com quem acende', () => {
  const arvore = lerPersonagens(JSON.parse(readFileSync(new URL('../dados/personagens.json', import.meta.url), 'utf8')), assert.fail);
  const { povo, era, casa, governantes } = contarGrupos(arvore, SEM_FILTRO);
  for (const [campo, mapa] of Object.entries({ povo, era, casa })) {
    for (const [valor, quantos] of mapa) assert.equal(acesos(arvore, { [campo]: valor }).length, quantos, `${campo} ${valor}`);
  }
  assert.equal(acesos(arvore, { governantes: true }).length, governantes);
  assert.ok(acesos(arvore, { casa: 'eorl', governantes: true }).includes('theoden'));
});
