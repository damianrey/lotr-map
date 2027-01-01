import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casar, simples } from '../js/comum.js';

test('simples ignora acentos, maiúsculas e hífens', () => {
  assert.equal(simples('Gil-galad'), 'gil galad');
  assert.equal(simples('Eärendil'), 'earendil');
});

test('casar prefere o começo do nome', () => {
  assert.deepEqual(['luthien', 'a luthien', 'xluthien', 'beren'].map((n) => casar(n, 'lut')), [0, 1, 2, Infinity]);
});
