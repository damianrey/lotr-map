import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { emOrdem } from '../js/lista.js';
import { lerPersonagens } from '../js/parentesco.js';

const pessoa = (nome, ...povo) => ({ id: nome, nome, povo });
const nomes = (letras) => letras.map(([letra, pessoas]) => [letra, pessoas.map(({ nome }) => nome)]);

test('ordem alfabética, com acentos junto da letra sem acento', () => {
  const pessoas = [pessoa('Óin'), pessoa('Balin'), pessoa('Ori'), pessoa('Élfhild'), pessoa('bifur'), pessoa('Éomer'), pessoa('Elrond')];
  assert.deepEqual(nomes(emOrdem(pessoas, null, 'pt')), [
    ['B', ['Balin', 'bifur']],
    ['E', ['Élfhild', 'Elrond', 'Éomer']],
    ['O', ['Óin', 'Ori']],
  ]);
});

test('números romanos na ordem dos números', () => {
  const pessoas = ['Durin VI', 'Durin III', 'Durin I', 'Durin VII'].map((nome) => pessoa(nome));
  assert.deepEqual(nomes(emOrdem(pessoas, null, 'pt')), [['D', ['Durin I', 'Durin III', 'Durin VI', 'Durin VII']]]);
});

test('o filtro deixa só um povo, e quem é de dois aparece nos dois', () => {
  const pessoas = [pessoa('Lúthien', 'elfo', 'ainu'), pessoa('Melian', 'ainu'), pessoa('Beren', 'homem')];
  assert.deepEqual(nomes(emOrdem(pessoas, 'ainu', 'pt')), [['L', ['Lúthien']], ['M', ['Melian']]]);
  assert.deepEqual(nomes(emOrdem(pessoas, 'elfo', 'pt')), [['L', ['Lúthien']]]);
  assert.deepEqual(emOrdem(pessoas, 'anao', 'pt'), []);
});

test('todos os personagens entram na lista, uma vez cada', () => {
  const { pessoas } = lerPersonagens(JSON.parse(readFileSync(new URL('../dados/personagens.json', import.meta.url), 'utf8')));
  const ids = emOrdem(pessoas.values(), null, 'pt').flatMap(([, letra]) => letra.map(({ id }) => id));
  assert.equal(ids.length, pessoas.size);
  assert.equal(new Set(ids).size, pessoas.size);
});
