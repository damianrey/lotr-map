import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAIXA, dispor } from '../js/disposicao.js';
import { lerPersonagens } from '../js/parentesco.js';

const ler = () => lerPersonagens(JSON.parse(readFileSync(new URL('../dados/personagens.json', import.meta.url), 'utf8')), assert.fail);
const arvore = ler();
const d = dispor(arvore);
const caixas = [...d.caixas].map(([id, { x, y }]) => ({ id, x, y, casa: arvore.pessoas.get(id).casa }));

const trechosDe = (linhas) =>
  linhas.flatMap(({ familia, pontos }) =>
    pontos.slice(1).map((b, i) => {
      const a = pontos[i];
      return { familia, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
    }),
  );

/** Os defeitos que nenhum desenho pode ter, sejam quais forem os dados. */
function defeitos({ familias }, { caixas: postas, linhas, titulos }) {
  const achados = [];
  const lista = [...postas].map(([id, { x, y }]) => ({ id, x, y }));
  lista.forEach((a, i) => {
    for (const b of lista.slice(i + 1)) {
      if (Math.abs(a.x - b.x) < CAIXA.largura + 8 && Math.abs(a.y - b.y) < CAIXA.altura + 8) achados.push(`caixas: ${a.id} e ${b.id}`);
    }
  });
  const membros = new Map(familias.map(({ id, pais, filhos }) => [id, new Set([...pais, ...filhos])]));
  // Filhos diretos e descendentes distantes do mesmo casal dividem o tronco.
  const paisDe = new Map(familias.map(({ id, pais }) => [id, pais.length === 2 ? [...pais].sort().join() : id]));
  const trechos = trechosDe(linhas);
  for (const t of trechos) {
    if (t.x0 !== t.x1 && t.y0 !== t.y1) achados.push(`trecho torto: ${t.familia}`);
    for (const { id, x, y } of lista) {
      if (membros.get(t.familia).has(id)) continue;
      if (t.x1 > x && t.x0 < x + CAIXA.largura && t.y1 > y && t.y0 < y + CAIXA.altura) achados.push(`linha de ${t.familia} atrás de ${id}`);
    }
  }
  trechos.forEach((a, i) => {
    for (const b of trechos.slice(i + 1)) {
      if (a.familia === b.familia || paisDe.get(a.familia) === paisDe.get(b.familia)) continue;
      const emPe = a.x0 === a.x1 && b.x0 === b.x1 && Math.abs(a.x0 - b.x0) < 4 && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0);
      const deitados = a.y0 === a.y1 && b.y0 === b.y1 && Math.abs(a.y0 - b.y0) < 4 && Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0);
      if (emPe || deitados) achados.push(`mesmo traço: ${a.familia} e ${b.familia}`);
    }
  });
  for (const t of titulos) {
    for (const { id, x, y } of lista) {
      if (t.x < x + CAIXA.largura && t.x + t.largura > x && t.y < y + CAIXA.altura && t.y + CAIXA.altura > y) achados.push(`título ${t.casa} sobre ${id}`);
    }
  }
  return achados;
}

test('ninguém se sobrepõe, nenhuma linha passa atrás de caixa alheia nem divide o traço com outra', () => {
  assert.equal(d.caixas.size, arvore.pessoas.size);
  assert.deepEqual(defeitos(arvore, d), []);
});

test('filhos abaixo dos pais; cônjuges na mesma altura', () => {
  for (const { id, pais, conjuges } of arvore.pessoas.values()) {
    for (const pai of pais) assert.ok(d.caixas.get(id).y > d.caixas.get(pai).y, `${id} não está abaixo de ${pai}`);
    for (const outro of conjuges) assert.equal(d.caixas.get(id).y, d.caixas.get(outro).y, `${id} e ${outro}`);
  }
});

test('cada pessoa de uma família tem a sua linha, que começa nela e acaba no ponto de encontro', () => {
  for (const familia of arvore.familias) {
    const linhas = d.linhas.filter((linha) => linha.familia === familia.id);
    assert.deepEqual(linhas.map(({ pessoa }) => pessoa).sort(), [...familia.pais, ...familia.filhos].sort());
    assert.equal(new Set(linhas.map(({ pontos }) => String(pontos.at(-1)))).size, 1, familia.id);
    for (const { pessoa, pontos, tipo } of linhas) {
      const { x, y } = d.caixas.get(pessoa);
      const [px, py] = pontos[0];
      assert.ok(px >= x && px <= x + CAIXA.largura && py >= y && py <= y + CAIXA.altura, `${familia.id}: ${pessoa}`);
      assert.equal(tipo, familia.tipo);
    }
  }
});

test('cada casa ocupa um trecho contínuo em cada altura', () => {
  const alturas = Map.groupBy(caixas, ({ y }) => y);
  for (const fila of alturas.values()) {
    const casas = fila.sort((a, b) => a.x - b.x).map(({ casa }) => casa);
    const trocas = casas.filter((casa, i) => casa !== casas[i - 1]);
    assert.equal(trocas.length, new Set(trocas).size, trocas.join(' '));
  }
});

test('cada casa tem um título, dentro do desenho', () => {
  assert.deepEqual(d.titulos.map(({ casa }) => casa).sort(), [...new Set(caixas.map(({ casa }) => casa))].sort());
  for (const { x, y, largura } of d.titulos) assert.ok(x >= 0 && y >= 0 && x + largura <= d.largura);
  for (const { x, y } of caixas) assert.ok(x >= 0 && y >= 0 && x + CAIXA.largura <= d.largura && y + CAIXA.altura <= d.altura);
});

test('mesmos dados, mesmo desenho', () => assert.deepEqual(dispor(ler()), dispor(ler())));

test('proporção cabe na tela', () => assert.ok(d.largura / d.altura < 5, `${d.largura} × ${d.altura}`));

const montar = (pessoas) =>
  lerPersonagens({ casas: [...new Set(pessoas.map(({ casa }) => casa))].map((id) => ({ id, nome: id, povo: 'homem' })), personagens: pessoas }, assert.fail);

test('casamento entre gerações, dois e três cônjuges e primos', () => {
  const p = (id, casa, pais, conjuges, resto) => ({ id, nome: id, casa, pais, conjuges, ...resto });
  const dificil = montar([
    p('avo', 'a'), p('pai', 'a', ['avo']), p('tio', 'a', ['avo']), p('neta', 'a', ['pai'], ['tio']), p('bisneto', 'a', ['neta', 'tio']),
    p('rei', 'b', [], ['r1', 'r2', 'r3']), p('r1', 'b'), p('r2', 'b'), p('r3', 'b'), p('r4', 'c', [], ['rei']),
    p('f1', 'b', ['rei', 'r1']), p('f2', 'b', ['rei', 'r2']), p('f3', 'b', ['rei', 'r3']), p('f4', 'c', ['rei', 'r4']), p('f5', 'b', ['rei']),
    p('primo', 'b', ['f1'], ['prima']), p('prima', 'b', ['f2']), p('longe', 'a', ['primo', 'prima'], [], { geracoes: 9 }),
  ]);
  const desenho = dispor(dificil);
  assert.deepEqual(defeitos(dificil, desenho), []);
  assert.ok(desenho.caixas.get('bisneto').y > desenho.caixas.get('neta').y && desenho.caixas.get('neta').y > desenho.caixas.get('pai').y);
});

test('200 gerações e 1000 pessoas em menos de 300 ms', () => {
  const pessoas = [];
  for (let g = 0; g < 200; g++) {
    for (let i = 0; i < 5; i++) {
      const casa = `c${i % 3}`;
      const pais = g ? [`p${g - 1}-${i % 2 ? i - 1 : i}`] : [];
      pessoas.push({ id: `p${g}-${i}`, nome: 'x', casa, pais, conjuges: g % 7 === 0 && i === 0 ? [`p${g}-2`] : [] });
    }
  }
  const grande = montar(pessoas);
  const inicio = performance.now();
  const desenho = dispor(grande);
  const tempo = performance.now() - inicio;
  assert.ok(tempo < 300, `${Math.round(tempo)} ms`);
  assert.deepEqual(defeitos(grande, desenho), []);
});

test('irmãos ficam na mesma altura quando os casamentos deles permitem', () => {
  const altura = (id) => d.caixas.get(id).y;
  for (const [a, b] of [['hurin', 'huor'], ['feanor', 'fingolfin'], ['fingolfin', 'finarfin'], ['turgon', 'aredhel'], ['elrond', 'elros']]) {
    assert.equal(altura(a), altura(b), `${a} e ${b}`);
  }
});

test('60 gerações de casais, com os dois pais em cada filho', () => {
  const pessoas = [];
  for (let g = 0; g < 60; g++) {
    pessoas.push({ id: `a${g}`, nome: 'x', casa: 'a', pais: g ? [`a${g - 1}`, `b${g - 1}`] : [], conjuges: [`b${g}`] }, { id: `b${g}`, nome: 'x', casa: 'a' });
  }
  const linha = montar(pessoas);
  const inicio = performance.now();
  const desenho = dispor(linha);
  assert.ok(performance.now() - inicio < 300);
  assert.deepEqual(defeitos(linha, desenho), []);
});

test('famílias inventadas também saem sem defeito', () => {
  for (let semente = 1; semente <= 200; semente++) {
    const familia = montar(inventar(semente));
    assert.deepEqual(defeitos(familia, dispor(familia)), [], `semente ${semente}`);
  }
});

/** De 8 a 60 pessoas em até 5 casas, sempre as mesmas para a mesma semente. Ninguém se casa com irmão ou antepassado. */
function inventar(semente) {
  let estado = semente;
  const sorteio = (ate) => Math.floor(((estado = (estado * 1103515245 + 12345) % 2147483648) / 2147483648) * ate);
  const pessoas = [];
  const casas = 1 + sorteio(5);
  const antepassados = (pais) => new Set(pais.flatMap((id) => [id, ...antepassados(pessoas[Number(id.slice(1))].pais)]));
  const casamentos = (id) => pessoas.filter(({ conjuges }) => conjuges.includes(id)).length;
  for (let i = 0, total = 8 + sorteio(53); i < total; i++) {
    const nova = { id: `p${i}`, nome: 'x', casa: `c${sorteio(casas)}`, pais: [], conjuges: [] };
    if (i && sorteio(4)) {
      const pai = pessoas[sorteio(i)];
      nova.pais.push(pai.id);
      if (pai.conjuges.length && sorteio(5)) nova.pais.push(pai.conjuges[0]);
      if (sorteio(10) < 7) nova.casa = pai.casa;
      if (!sorteio(10)) nova.geracoes = 3;
    }
    if (i && !sorteio(3)) {
      const par = pessoas[sorteio(i)];
      const irmaos = par.pais.some((pai) => nova.pais.includes(pai));
      if (!irmaos && !antepassados(nova.pais).has(par.id) && par.conjuges.length + casamentos(par.id) < 3) nova.conjuges.push(par.id);
      if (nova.conjuges.length && sorteio(2)) nova.casa = par.casa;
    }
    pessoas.push(nova);
  }
  return pessoas;
}

test('não depende de Map.groupBy, que falta em navegadores que abrem o mapa', () => {
  const original = Map.groupBy;
  Map.groupBy = undefined;
  try {
    assert.deepEqual(dispor(arvore), d);
  } finally {
    Map.groupBy = original;
  }
});

test('logo acima da primeira fileira de uma casa não fica ninguém de outra', () => {
  const coladas = [];
  for (const { id: casa } of arvore.casas) {
    const caixas = [...arvore.pessoas.values()].filter((p) => p.casa === casa).map(({ id }) => d.caixas.get(id));
    const topo = Math.min(...caixas.map(({ y }) => y));
    const [de, ate] = [Math.min, Math.max].map((f) => f(...caixas.filter(({ y }) => y === topo).map(({ x }) => x)));
    for (const [id, { x, y }] of d.caixas) {
      if (arvore.pessoas.get(id).casa !== casa && y < topo && topo - y < CAIXA.altura * 2.5 && x > de - CAIXA.largura && x < ate + CAIXA.largura) coladas.push(`${id} sobre ${casa}`);
    }
  }
  assert.deepEqual(coladas, []);
});

test('Ilúvatar fica no alto, com os Ainur logo abaixo e Melian ao lado de Thingol', () => {
  const y = (id) => d.caixas.get(id).y;
  assert.equal(y('iluvatar'), Math.min(...[...d.caixas.values()].map((caixa) => caixa.y)));
  for (const id of ['manwe', 'eonwe', 'gandalf', 'sauron']) assert.equal(y(id), y('manwe'), id);
  assert.ok(y('manwe') - y('iluvatar') < CAIXA.altura * 3);
  assert.equal(y('melian'), y('thingol'));
});

test('contemporâneos ficam na mesma altura, mesmo sem parentesco', () => {
  const andar = (id) => d.caixas.get(id).y / (CAIXA.altura * 2);
  assert.equal(d.caixas.get('arwen').y, d.caixas.get('aragorn').y);
  for (const id of ['faramir', 'eomer', 'imrahil', 'bard']) assert.ok(Math.abs(andar(id) - andar('aragorn')) < 7, id);
  assert.ok(andar('elrond') + 40 < andar('arwen'));
  assert.ok(andar('beregond') > andar('isildur') + 20);
});

test('uma linhagem comprida não fica partida em duas alturas', () => {
  // Os reis de Númenor descem de um em um até Ar-Pharazôn; só Herucalmo e Eärendur pulam gerações.
  for (const id of ['tar-atanamir', 'tar-telemmaite', 'tar-calmacil', 'ar-gimilzor', 'gimilkhad', 'ar-pharazon']) {
    const [pai] = arvore.pessoas.get(id).pais;
    assert.ok(d.caixas.get(id).y - d.caixas.get(pai).y < CAIXA.altura * 4, id);
  }
});

test('sem ninguém nos dados, a árvore sai vazia em vez de quebrar', () => {
  const { caixas, linhas, titulos, largura, altura } = dispor(lerPersonagens({ casas: [], personagens: [] }));
  assert.deepEqual([caixas.size, linhas.length, titulos.length], [0, 0, 0]);
  assert.ok(largura > 0 && altura > 0);
});
