import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerPersonagens, linhagem } from '../js/parentesco.js';

const casas = [{ id: 'c', nome: 'Casa', povo: 'elfo' }];
const p = (id, mais = {}) => ({ id, nome: id, povo: ['elfo'], casa: 'c', nivel: 1, ...mais });

function ler(personagens) {
  const avisos = [];
  const arvore = lerPersonagens({ casas, personagens }, (aviso) => avisos.push(aviso));
  return { arvore, avisos };
}

const noldor = [
  p('finwe', { conjuges: ['miriel', 'indis'] }),
  p('miriel'),
  p('indis'),
  p('feanor', { pais: ['finwe', 'miriel'], conjuges: ['nerdanel'] }),
  p('nerdanel'),
  p('fingolfin', { pais: ['finwe', 'indis'] }),
  p('finarfin', { pais: ['finwe', 'indis'] }),
  p('curufin', { pais: ['feanor', 'nerdanel'] }),
  p('celebrimbor', { pais: ['curufin'] }),
];
const ordem = (conjunto) => [...conjunto].sort();

test('meios-irmãos contam como irmãos', () => {
  const { arvore, avisos } = ler(noldor);
  assert.deepEqual(avisos, []);
  assert.deepEqual(ordem(arvore.pessoas.get('feanor').irmaosTodos), ['finarfin', 'fingolfin']);
});

test('linhagem sobe pelos dois lados e desce até o fim', () => {
  const { forte, suave } = linhagem(ler(noldor).arvore, 'feanor');
  assert.deepEqual(ordem(forte), ['celebrimbor', 'curufin', 'finwe', 'miriel']);
  assert.deepEqual(ordem(suave), ['finarfin', 'fingolfin', 'nerdanel']); // Indis fica de fora
});

test('os trechos de linha acompanham a linhagem', () => {
  const { arvore } = ler(noldor);
  const { familias } = linhagem(arvore, 'feanor');
  const da = (...pais) => familias.get(arvore.familias.find((f) => f.pais.join() === pais.join())?.id);
  assert.deepEqual(ordem(da('finwe', 'miriel').forte), ['feanor', 'finwe', 'miriel']);
  assert.deepEqual(ordem(da('feanor', 'nerdanel').forte), ['curufin', 'feanor']);
  assert.deepEqual(ordem(da('feanor', 'nerdanel').suave), ['nerdanel']);
  assert.deepEqual(ordem(da('finwe', 'indis').suave), ['finarfin', 'fingolfin', 'finwe']);
});

test('linha de gerações sem nome conta como filiação', () => {
  const { arvore } = ler([p('beor'), p('baran', { pais: ['beor'] }), p('boron', { pais: ['beor'], geracoes: 1 })]);
  assert.ok(linhagem(arvore, 'boron').forte.has('beor'));
  assert.ok(!linhagem(arvore, 'boron').suave.has('baran')); // tio-avô, não irmão
  assert.deepEqual(arvore.familias.map(({ tipo }) => tipo).sort(), ['filiacao', 'geracoes']);
});

test('irmãos sem pais conhecidos formam uma família', () => {
  const { arvore } = ler([p('thingol', { irmaos: ['olwe'] }), p('olwe'), p('elmo', { irmaos: ['thingol'] })]);
  assert.deepEqual(arvore.familias.map(({ tipo, filhos }) => [tipo, ordem(filhos)]), [['irmaos', ['elmo', 'olwe', 'thingol']]]);
  assert.deepEqual(ordem(linhagem(arvore, 'olwe').suave), ['elmo', 'thingol']);
});

test('quem criou e outros parentes não acendem', () => {
  const { arvore } = ler([p('huor'), p('annael'), p('aerin'), p('tuor', { pais: ['huor'], criadoPor: ['annael'], parentes: ['aerin'] })]);
  const { forte, suave } = linhagem(arvore, 'tuor');
  assert.deepEqual(ordem(forte), ['huor']);
  assert.deepEqual(ordem(suave), []);
  assert.deepEqual(arvore.pessoas.get('aerin').parentes, ['tuor']); // o parentesco vale para os dois
});

test('casamento escrito de um lado vale para os dois', () => {
  const { arvore } = ler([p('beren', { conjuges: ['luthien'] }), p('luthien')]);
  assert.deepEqual(arvore.pessoas.get('luthien').conjuges, ['beren']);
  assert.deepEqual(arvore.familias.map(({ tipo, pais }) => [tipo, pais]), [['casal', ['beren', 'luthien']]]);
});

test('pai inexistente: só o vínculo sai e há 1 aviso', () => {
  const { arvore, avisos } = ler([p('huor'), p('tuor', { pais: ['huor', 'riann'] })]);
  assert.deepEqual(arvore.pessoas.get('tuor').pais, ['huor']);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /personagens\.json, "tuor".*riann/);
});

test('id repetido: fica o primeiro e há 1 aviso', () => {
  const { arvore, avisos } = ler([p('a', { nome: 'Primeiro' }), p('a', { nome: 'Segundo' })]);
  assert.equal(arvore.pessoas.get('a').nome, 'Primeiro');
  assert.equal(avisos.length, 1);
});

test('ciclo: a leitura termina, um vínculo sai e há 1 aviso', () => {
  const { arvore, avisos } = ler([p('a', { pais: ['b'] }), p('b', { pais: ['a'] })]);
  assert.equal(avisos.length, 1);
  assert.equal(arvore.familias.length, 1);
  assert.deepEqual(ordem(linhagem(arvore, 'a').forte), ['b']);
});

test('casa desconhecida: a pessoa continua na árvore', () => {
  const { arvore, avisos } = ler([p('a', { casa: 'xx' })]);
  assert.ok(arvore.pessoas.has('a'));
  assert.ok(arvore.casas.some(({ id }) => id === arvore.pessoas.get('a').casa));
  assert.equal(avisos.length, 1);
});

test('sem nome aparece o id, com 1 aviso; sem eras, a lista é vazia', () => {
  const { arvore, avisos } = ler([{ id: 'a', casa: 'c' }]);
  assert.equal(arvore.pessoas.get('a').nome, 'a');
  assert.deepEqual(arvore.pessoas.get('a').eras, []);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /"a".*nome/);
});

test('parentesco incerto aparece no desenho, mas não conta como linhagem', () => {
  const { pessoas, familias, ...resto } = lerPersonagens({
    casas: [{ id: 'c', nome: 'C' }],
    personagens: [
      { id: 'avo', nome: 'Avô', casa: 'c' },
      { id: 'pai', nome: 'Pai', casa: 'c', pais: ['avo'] },
      { id: 'talvez', nome: 'Talvez', casa: 'c', pais: ['avo'], incerto: true },
      { id: 'neto', nome: 'Neto', casa: 'c', pais: ['talvez'] },
    ],
  });
  assert.deepEqual(familias.find(({ filhos }) => filhos.includes('talvez')), { id: 'p:avo', pais: ['avo'], filhos: ['talvez'], tipo: 'incerto', geracoes: undefined });
  assert.deepEqual(pessoas.get('pai').irmaosTodos, []);
  assert.deepEqual(pessoas.get('talvez').irmaosTodos, []);
  const de = (id) => linhagem({ pessoas, familias, ...resto }, id);
  assert.deepEqual([...de('avo').forte], ['pai']);
  assert.deepEqual([...de('neto').forte], ['talvez']);
  assert.deepEqual([...de('talvez').forte], ['neto']);
  assert.equal(de('talvez').familias.has('p:avo'), false);
});

test('quem foi criado sem ser filho tem linha própria, que não acende nem faz irmãos', () => {
  const { arvore, avisos } = ler([
    p('eru'),
    p('manwe', { pais: ['eru'], criacao: true, conjuges: ['varda'] }),
    p('varda', { pais: ['eru'], criacao: true }),
    p('melkor', { pais: ['eru'], criacao: true, irmaos: ['manwe'] }),
    p('melian', { pais: ['eru'], criacao: true }),
    p('luthien', { pais: ['melian'] }),
  ]);
  assert.deepEqual(avisos, []);
  assert.deepEqual(arvore.familias.map(({ tipo }) => tipo).sort(), ['casal', 'criacao', 'filiacao', 'irmaos']);
  assert.deepEqual(ordem(linhagem(arvore, 'luthien').forte), ['melian']);
  assert.deepEqual(ordem(linhagem(arvore, 'manwe').suave), ['melkor', 'varda']);
  assert.deepEqual(ordem(linhagem(arvore, 'manwe').forte), []);
  assert.deepEqual([...linhagem(arvore, 'eru').forte, ...linhagem(arvore, 'eru').suave], []);
  assert.ok(!linhagem(arvore, 'manwe').familias.has(arvore.familias.find(({ tipo }) => tipo === 'criacao').id));
});

test('irmãos que descendem do mesmo antepassado distante têm uma linha só', () => {
  const { arvore, avisos } = ler([p('avo'), p('ele', { pais: ['avo'], geracoes: 3 }), p('ela', { pais: ['avo'], geracoes: 3, irmaos: ['ele'] })]);
  assert.deepEqual(avisos, []);
  assert.deepEqual(arvore.familias.map(({ tipo }) => tipo), ['geracoes']);
  assert.deepEqual(arvore.pessoas.get('ele').irmaosTodos, ['ela']);
});

test('um campo que devia ser lista gera um aviso só, e a pessoa continua', () => {
  const { arvore, avisos } = ler([p('finwe'), p('feanor', { pais: 'finwe' })]);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /feanor.*"pais" precisa ser uma lista/);
  assert.deepEqual(arvore.pessoas.get('feanor').pais, []);
});

test('um casal sem filhos não acende a linha quando só um dos dois é parente', () => {
  const { arvore } = ler([p('pai'), p('filho', { pais: ['pai'], conjuges: ['nora'] }), p('nora')]);
  const casal = arvore.familias.find(({ tipo }) => tipo === 'casal');
  assert.equal(linhagem(arvore, 'pai').familias.has(casal.id), false);
  assert.deepEqual(ordem(linhagem(arvore, 'filho').familias.get(casal.id).suave), ['filho', 'nora']);
});
