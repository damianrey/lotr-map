import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conferirVida, criarPasseio, montarVidas, numerosNaEra, tempoDeLeitura, trechoAte } from '../js/vidas.js';

const lugares = new Map([['a', { eras: [0, 1] }], ['b', { eras: [1, 2] }], ['c', { eras: [2] }]]);
const pessoas = new Map([['ana', { id: 'ana', nome: 'Ana', outros: ['Senhora'], busca: ['Anne'] }]]);
const refs = { lugares, pessoas, eventos: new Set(['festa']) };
const p = (lugar, era, mais) => ({ lugar, era, texto: 'x'.repeat(30), fonte: 'hobbit', ...mais });
const boa = { id: 'ana', paradas: [p('a', 0), p('a', 1), p('b', 1), p('a', 1), p('c', 2)] };


test('vida certa passa e leva os nomes da pessoa', () => {
  const { vidas, erros } = montarVidas([boa], refs);
  assert.deepEqual(erros, []);
  assert.deepEqual(vidas[0].nomes, ['Ana', 'Senhora', 'Anne']);
});

test('cada erro deixa só aquela vida de fora', () => {
  const com = (paradas, id = 'ana') => conferirVida({ id, paradas }, refs).length;
  assert.equal(com(boa.paradas), 0);
  assert.equal(com(boa.paradas, 'ninguem'), 1);
  assert.equal(com(boa.paradas.slice(0, 2)), 1); // menos de três
  assert.equal(com([p('a', 1), p('b', 1), p('x', 1)]), 1); // lugar não existe
  assert.equal(com([p('a', 1), p('b', 1), p('c', 1)]), 1); // fora da era
  assert.equal(com([p('b', 2), p('c', 2), p('a', 1)]), 1); // eras fora de ordem
  assert.equal(com([p('a', 0), p('a', 1), p('b', 1, { evento: 'x' })]), 1);
  assert.equal(com([p('a', 0), p('a', 1), p('b', 1, { fonte: 'filme' })]), 1);
  assert.equal(conferirVida({ id: 'ana' }, refs).length, 1);
  assert.equal(montarVidas([{ id: 'ana' }, boa], refs).vidas.length, 1);
});

test('quem volta a um lugar soma os números', () => {
  assert.deepEqual([...numerosNaEra(boa.paradas, 1)], [['a', [2, 4]], ['b', [3]]]);
});

test('a linha recomeça a cada era', () => {
  assert.deepEqual(trechoAte(boa.paradas, 0), ['a']);
  assert.deepEqual(trechoAte(boa.paradas, 3), ['a', 'b', 'a']);
  assert.deepEqual(trechoAte(boa.paradas, 4), ['c']);
});

test('o tempo de leitura fica entre 5 e 12 segundos', () => {
  assert.deepEqual([10, 150, 900].map((n) => tempoDeLeitura('x'.repeat(n))), [5, 10, 12]);
});

test('o passeio espera a câmera chegar, avança e para no fim', () => {
  const passeio = criarPasseio(boa.paradas, 0, () => {});
  passeio.atualizar(60, true);
  assert.equal(passeio.atual, 0); // nada toca sozinho
  passeio.tocar();
  passeio.atualizar(60, false);
  assert.equal(passeio.atual, 0);
  passeio.atualizar(5, true);
  assert.equal(passeio.atual, 1);
  passeio.passo(1);
  assert.deepEqual([passeio.atual, passeio.tocando], [2, false]);
  passeio.irPara(4);
  passeio.passo(1);
  assert.equal(passeio.atual, 4);
  passeio.tocar();
  assert.deepEqual([passeio.atual, passeio.tocando], [0, true]);
  passeio.irPara(3);
  passeio.tocar();
  passeio.atualizar(5, true);
  passeio.atualizar(5, true);
  assert.deepEqual([passeio.atual, passeio.tocando], [4, false]);
});
