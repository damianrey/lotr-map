import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { quemAparece } from '../js/personagens.js';

const ids = (lista) => lista.map(({ id }) => id);
const pessoas = [
  { id: 'soldado', nivel: 1, eras: [3], lugares: ['porto'], eventos: ['cerco'] },
  { id: 'antigo', nivel: 2, eras: [1], lugares: ['porto'] },
  { id: 'rei', nivel: 3, eras: [1], lugares: ['porto'], eventos: ['cerco'] },
  { id: 'capita', nivel: 3, eras: [3], lugares: ['serra'], feitos: [{ texto: 'Rompeu o cerco.', evento: 'cerco' }] },
  { id: 'novo', nivel: 2, eras: [2, 3], lugares: ['porto'] },
  { id: 'viajante', nivel: 3, eras: [3], lugares: ['serra', 'porto'], feitos: [{ texto: 'Pediu ajuda.', evento: 'cerco' }], eventos: ['festa'] },
];

test('quem aparece em um lugar: maior destaque primeiro e, entre iguais, quem viveu na era mostrada', () => {
  assert.deepEqual(ids(quemAparece(pessoas, { lugar: 'porto', era: 3 })), ['viajante', 'rei', 'novo', 'antigo', 'soldado']);
  assert.deepEqual(ids(quemAparece(pessoas, { lugar: 'porto', era: 1 })), ['rei', 'viajante', 'antigo', 'novo', 'soldado']);
  assert.deepEqual(quemAparece(pessoas, { lugar: 'ilha', era: 3 }), []);
});

test('quem aparece em um evento: também vale o feito ligado a ele, que vem na frente', () => {
  assert.deepEqual(ids(quemAparece(pessoas, { evento: 'cerco' })), ['capita', 'viajante', 'rei', 'soldado']);
});

test('entre iguais, vem antes quem aparece em menos lugares ou eventos', () => {
  assert.deepEqual(ids(quemAparece(pessoas, { lugar: 'serra', era: 3 })), ['capita', 'viajante']);
  assert.deepEqual(ids(quemAparece([...pessoas].reverse(), { evento: 'cerco' })), ['capita', 'viajante', 'rei', 'soldado']);
});

test('nos dados do site, todo evento tem alguém e os principais vêm primeiro', () => {
  const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}.json`, import.meta.url)));
  const { personagens } = ler('personagens');
  for (const { id } of ler('eventos').eventos) assert.ok(quemAparece(personagens, { evento: id }).length, id);
  const erebor = ids(quemAparece(personagens, { evento: 'retomada-de-erebor' })).slice(0, 8);
  for (const id of ['bilbo', 'thorin-ii', 'smaug']) assert.ok(erebor.includes(id), id);
});
