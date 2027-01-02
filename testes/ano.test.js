import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { criarAnos, eventosPerto, governoEm } from '../js/ano.js';
import { montarReinos, reinosEm } from '../js/reinos.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}.json`, import.meta.url), 'utf8'));
const reinados = ler('reinados').eras;
const pessoas = new Map(ler('personagens').personagens.map((pessoa) => [pessoa.id, pessoa]));
const { lugares } = ler('lugares');
const { eventos } = ler('eventos');
const { criaturas } = ler('criaturas');
const anos = criarAnos({ ...montarReinos(ler('reinos'), ler('relevo')), reinados, lugares, criaturas, eventos });
const [PRIMEIRO, ULTIMO] = anos.extremos(3);
const ERAS = [1, 2, 3];
const anosDa = (era) => Array.from({ length: anos.extremos(era)[1] }, (_, i) => anos.em(era, i + 1));
const todos = anosDa(3);

const quem = (ano, reino, era = 3) => {
  const { emFila, aoLado } = anos.em(era, ano).reinos.find(({ id }) => id === reino).governo;
  return [emFila.map(({ nome }) => nome).join(' > '), ...aoLado.map(({ nome }) => nome)].join(' + ');
};
const havia = (ano, era = 3) => anos.em(era, ano).reinos.map(({ id }) => id).sort().join(' ');

test('os dados do site passam na conferência', () => {
  assert.deepEqual(anos.erros, []);
  assert.deepEqual([PRIMEIRO, ULTIMO], [1, 3019]);
  assert.deepEqual([0, 1, 2].map(anos.extremos), [null, [1, 587], [1, 3441]]);
});

test('cada reino existe só no seu tempo', () => {
  assert.equal(havia(1), 'arnor gondor lindon');
  assert.equal(havia(861), 'arnor gondor lindon');
  assert.equal(havia(862), 'arthedain cardolan gondor lindon rhudaur');
  assert.equal(havia(1299), 'arthedain cardolan gondor lindon rhudaur');
  assert.equal(havia(1300), 'angmar arthedain cardolan gondor lindon rhudaur');
  assert.equal(havia(1409), 'angmar arthedain gondor lindon');
  assert.equal(havia(1975), 'angmar gondor lindon');
  assert.equal(havia(1976), 'gondor lindon');
  assert.equal(havia(1980), 'gondor lindon mordor');
  assert.equal(havia(2510), 'gondor lindon mordor rohan');
  assert.equal(havia(3019), 'gondor lindon mordor rohan');
});

test('na Primeira Era, cada reino existe só no seu tempo', () => {
  const casos = {
    1: 'angband doriath falas hithlum',
    20: 'angband doriath dorthonion falas feanor hithlum',
    50: 'angband doriath dorthonion falas feanor hithlum nevrast',
    52: 'angband doriath dorthonion falas feanor hithlum nargothrond nevrast',
    116: 'angband doriath dorthonion falas feanor gondolin hithlum nargothrond',
    454: 'angband doriath dorthonion falas feanor gondolin hithlum nargothrond',
    455: 'angband doriath falas feanor gondolin hithlum nargothrond',
    471: 'angband doriath falas feanor gondolin hithlum nargothrond',
    472: 'angband doriath falas gondolin nargothrond',
    473: 'angband balar doriath gondolin nargothrond',
    495: 'angband balar doriath gondolin',
    506: 'angband balar gondolin',
    510: 'angband balar',
    587: 'angband balar',
  };
  for (const [ano, reinos] of Object.entries(casos)) assert.equal(havia(Number(ano), 1), reinos, ano);
});

test('na Segunda Era, cada reino existe só no seu tempo', () => {
  const casos = {
    1: 'lindon', 31: 'lindon', 32: 'lindon numenor', 749: 'lindon numenor', 750: 'eregion lindon numenor', 1000: 'eregion lindon mordor numenor',
    1696: 'eregion lindon mordor numenor', 1697: 'lindon mordor numenor', 3318: 'lindon mordor numenor', 3319: 'lindon mordor',
    3320: 'arnor gondor lindon mordor', 3441: 'arnor gondor lindon mordor',
  };
  for (const [ano, reinos] of Object.entries(casos)) assert.equal(havia(Number(ano), 2), reinos, ano);
});

test('o que caiu fica em ruínas quando o reino some, e o mar cobre Númenor e Aman', () => {
  const cidades = { 1: { gondolin: 'gondolin', nargothrond: 'nargothrond', menegroth: 'doriath', brithombar: 'falas', 'barad-eithel': 'hithlum' }, 2: { 'ost-in-edhil': 'eregion' } };
  for (const [era, pares] of Object.entries(cidades)) {
    for (const { ano, ruinas, ausentes, reinos } of anosDa(Number(era))) {
      for (const [lugar, reino] of Object.entries(pares)) {
        const dePe = !ruinas.includes(lugar) && !ausentes.includes(lugar);
        assert.equal(dePe, reinos.some(({ id }) => id === reino), `${lugar} em ${ano}`);
      }
    }
  }
  assert.deepEqual([3318, 3319, 3441].map((ano) => anos.em(2, ano).submersas.join()), ['', 'numenor,aman', 'numenor,aman']);
  for (const { ano, submersas } of [...anosDa(1), ...todos]) assert.deepEqual(submersas, [], String(ano));
});

test('nenhum reino aparece duas vezes no mesmo ano, nem some e volta', () => {
  const vistos = new Map();
  for (const era of ERAS) for (const { ano, reinos } of (vistos.clear(), anosDa(era))) {
    assert.equal(new Set(reinos.map(({ id }) => id)).size, reinos.length, String(ano));
    for (const { id } of reinos) {
      if (vistos.has(id)) assert.equal(vistos.get(id), ano - 1, `${id} em ${ano}`);
      vistos.set(id, ano);
    }
  }
});

test('em ano nenhum dois reinos ocupam o mesmo chão', () => {
  const feitas = new Set();
  for (const ano of ERAS.flatMap(anosDa)) {
    if (feitas.has(ano.cores)) continue;
    feitas.add(ano.cores);
    const juntos = [];
    const [oeste, norte] = ano.era === 1 ? [-1000, -650] : [-1000, -400];
    for (let x = oeste; x < 1350; x += 10) for (let y = norte; y < 1230; y += 10) if (reinosEm(ano, x, y).length > 1) juntos.push([x, y]);
    assert.ok(juntos.length <= 2, `${ano.ano}: ${juntos.join(' | ')}`);
  }
});

test('Umbar e o vale de Minas Ithil mudam de mãos na data certa', () => {
  const de = (ano, id) => {
    const { x, y } = lugares.find((lugar) => lugar.id === id);
    return reinosEm(anos.em(3, ano), x, y).map((reino) => reino.id).join();
  };
  for (const [ano, umbar] of [[1049, ''], [1050, 'gondor'], [1447, 'gondor'], [1448, ''], [1809, ''], [1810, 'gondor'], [1856, '']]) assert.equal(de(ano, 'umbar'), umbar, String(ano));
  for (const [ano, morgul] of [[2001, 'gondor'], [2002, 'mordor'], [3018, 'mordor']]) assert.equal(de(ano, 'minas-morgul'), morgul, String(ano));
  for (const [ano, edoras] of [[2509, 'gondor'], [2510, 'rohan']]) assert.equal(de(ano, 'edoras'), edoras, String(ano));
  for (const [ano, rhudaur] of [[1408, 'rhudaur'], [1409, 'angmar']]) assert.equal(de(ano, 'rhudaur'), rhudaur, String(ano));
});

test('a fronteira que não é daquele ano diz de quando é', () => {
  const gondor = (ano) => anos.em(3, ano).reinos.find(({ id }) => id === 'gondor').fronteiraDe;
  assert.deepEqual([861, 862, 1049, 1050].map(gondor), [null, 861, 861, null]);
});

test('os anos difíceis têm o governante certo', () => {
  const casos = {
    arnor: { 1: 'Isildur', 2: 'Isildur', 3: '', 9: '', 10: 'Valandil', 861: 'Eärendur' },
    gondor: {
      1: 'Isildur', 2: 'Isildur > Meneldil', 1050: 'Hyarmendacil I', 1240: 'Narmacil I + Minalcar', 1294: 'Narmacil I > Calmacil + Minalcar', 1304: 'Calmacil > Rómendacil II',
      1437: 'Eldacar > Castamir', 1440: 'Castamir', 1447: 'Castamir > Eldacar', 1490: 'Eldacar > Aldamir', 1944: 'Ondoher > Pelendur', 1945: 'Pelendur > Eärnil II',
      2050: 'Eärnur > Mardil', 3018: 'Denethor II', 3019: 'Denethor II > Aragorn',
    },
    arthedain: { 862: 'Amlaith', 1409: 'Arveleg I > Araphor', 1974: 'Arvedui' },
    rohan: { 2510: 'Eorl', 2758: 'Helm + Wulf', 2759: 'Helm > Fréaláf', 3019: 'Théoden > Éomer' },
    angmar: { 1300: 'Rei-bruxo de Angmar', 1975: 'Rei-bruxo de Angmar' },
    mordor: { 1980: 'Rei-bruxo de Angmar', 2942: 'Rei-bruxo de Angmar > Sauron', 3019: 'Sauron' },
  };
  for (const [reino, porAno] of Object.entries(casos)) for (const [ano, nome] of Object.entries(porAno)) assert.equal(quem(Number(ano), reino), nome, `${reino} em ${ano}`);
});

test('nas duas primeiras eras, os anos difíceis têm o governante certo', () => {
  const casos = {
    1: {
      angband: { 1: 'Morgoth', 587: 'Morgoth' },
      hithlum: { 1: 'Fingolfin', 455: 'Fingolfin > Fingon', 471: 'Fingon' },
      nevrast: { 115: 'Turgon' },
      gondolin: { 116: 'Turgon', 509: 'Turgon' },
      dorthonion: { 454: 'Angrod + Aegnor' },
      nargothrond: { 52: 'Finrod', 465: 'Finrod > Orodreth', 494: 'Orodreth' },
      falas: { 1: 'Círdan', 472: 'Círdan' },
      balar: { 473: 'Círdan', 510: 'Círdan + Gil-galad', 587: 'Círdan + Gil-galad' },
      doriath: { 1: 'Thingol', 502: 'Thingol', 503: 'Dior', 505: 'Dior' },
      feanor: { 20: 'Maedhros', 471: 'Maedhros' },
    },
    2: {
      numenor: {
        32: 'Elros', 442: 'Elros > Vardamir > Tar-Amandil', 443: 'Tar-Amandil', 1075: 'Tar-Aldarion > Tar-Ancalimë', 2251: 'Tar-Atanamir > Tar-Ancalimon',
        2637: 'Tar-Vanimeldë > Herucalmo', 2657: 'Herucalmo > Tar-Alcarin', 3175: 'Ar-Gimilzôr > Tar-Palantir', 3255: 'Tar-Palantir > Ar-Pharazôn', 3318: 'Ar-Pharazôn',
      },
      lindon: { 1: 'Gil-galad', 3440: 'Gil-galad', 3441: 'Gil-galad > Círdan' },
      eregion: { 750: 'Celebrimbor' },
      mordor: { 1000: 'Sauron', 3262: 'Sauron', 3263: '', 3319: '', 3320: 'Sauron', 3441: 'Sauron' },
      arnor: { 3320: 'Elendil', 3441: 'Elendil > Isildur' },
      gondor: { 3320: 'Isildur + Anárion', 3440: 'Isildur + Anárion', 3441: 'Isildur' },
    },
  };
  for (const [era, reinos] of Object.entries(casos)) {
    for (const [reino, porAno] of Object.entries(reinos)) for (const [ano, nome] of Object.entries(porAno)) assert.equal(quem(Number(ano), reino, Number(era)), nome, `${reino} em ${ano}`);
  }
});

test('só falta governante onde os livros não dão nenhum', () => {
  const faltas = new Map();
  for (const { ano, reinos } of ERAS.flatMap(anosDa)) {
    for (const { id, governo } of reinos) {
      assert.ok(governo, `${id} sem reinados`);
      if (!governo.semNome && !governo.emFila.length) faltas.set(id, [...(faltas.get(id) ?? []), ano]);
      assert.equal(governo.semNome, ['cardolan', 'rhudaur'].includes(id), id);
    }
  }
  const cativo = Array.from({ length: 57 }, (_, i) => 3263 + i); // Sauron em Númenor
  assert.deepEqual([...faltas], [['mordor', cativo], ['arnor', [3, 4, 5, 6, 7, 8, 9]]]);
});

test('dois governantes no mesmo ano são uma troca', () => {
  for (const { era, ano, reinos } of ERAS.flatMap(anosDa)) {
    for (const { id, governo: { emFila, aoLado } } of reinos) {
      if (era === 2 && ano === 442 && id === 'numenor') continue; // Vardamir conta por um ano só: são três
      assert.ok(emFila.length <= 2 && aoLado.length <= 1, `${id} em ${ano}`);
      if (emFila.length === 2) assert.deepEqual([emFila[0].ate, emFila[1].de], [ano, ano], `${id} em ${ano}`);
    }
  }
});

test('cada governante está na Árvore, com o mesmo nome e, salvo exceção, a mesma data de morte', () => {
  // Deixou o trono antes de morrer, ou saiu do reino.
  const excecoes = [
    '3:gondor:eldacar:1437', '3:gondor:romendacil-ii:1304', '3:gondor:pelendur:1945', '3:angmar:rei-bruxo:1975', '3:mordor:rei-bruxo:2942',
    '1:nevrast:turgon:116', '1:feanor:maedhros:472', '1:falas:cirdan:473', '1:doriath:thingol:502', '1:doriath:dior:506', '2:mordor:sauron:3262',
    // Entregaram o cetro antes de morrer.
    '2:numenor:vardamir:442', '2:numenor:tar-amandil:590', '2:numenor:tar-elendil:740', '2:numenor:tar-meneldur:883', '2:numenor:tar-aldarion:1075', '2:numenor:tar-ancalime:1280',
    '2:numenor:tar-anarion:1394', '2:numenor:tar-surion:1556', '2:numenor:tar-minastir:1869', '2:numenor:tar-ciryatan:2029',
    // Aqui vale o ano do Apêndice B; a Árvore segue os Contos Inacabados.
    '2:numenor:tar-atanamir:2251', '2:numenor:ar-gimilzor:3175',
  ];
  const fora = [];
  const SIGLAS = { 1: 'P.E.', 2: 'S.E.', 3: 'T.E.' };
  for (const era of ERAS) for (const [reino, { reinados: lista }] of Object.entries(reinados[era])) {
    for (const { pessoa, nome, ate } of lista) {
      const { nome: daArvore, outros = [], morte } = pessoas.get(pessoa) ?? assert.fail(pessoa);
      assert.ok([daArvore, ...outros].includes(nome), `${pessoa}: ${nome}`);
      if (ate !== anos.extremos(era)[1] && morte?.replace('c. ', '') !== `${SIGLAS[era]} ${ate}`) fora.push(`${era}:${reino}:${pessoa}:${ate}`);
    }
  }
  assert.deepEqual(fora.sort(), excecoes.sort());
});

test('o evento mais próximo é o do ano, ou o de menor distância', () => {
  const perto = (ano) => anos.em(3, ano).perto;
  assert.deepEqual(perto(1437).eventos.map(({ id }) => id), ['queda-de-arthedain']);
  assert.equal(perto(1437).doAno, false);
  assert.deepEqual(perto(2941).eventos.map(({ id }) => id), ['retomada-de-erebor', 'batalha-dos-cinco-exercitos']);
  assert.equal(perto(2941).doAno, true);
  const dois = [{ id: 'a', anos: [10, 12] }, { id: 'b', anos: [20, 20] }];
  assert.equal(eventosPerto(dois, 16).eventos[0].id, 'a'); // empate: o que veio antes
  assert.equal(eventosPerto(dois, 17).eventos[0].id, 'b');
});

test('todo evento tem os anos da data dele', () => {
  for (const { id, data, anos: deles } of eventos) {
    const [de, ate = de] = data.match(/\d+/g).map(Number);
    assert.deepEqual(deles, [de, ate], id);
  }
});

test('lugares, nomes e criaturas seguem o ano', () => {
  const falta = (ano, id) => anos.em(3, ano).ausentes.includes(id);
  assert.deepEqual([falta(1600, 'condado'), falta(1601, 'condado')], [true, false]);
  assert.deepEqual([falta(2568, 'edoras'), falta(2569, 'edoras')], [true, false]);
  assert.equal(anos.em(3, 2509).nomes.rohan, 'Calenardhon');
  assert.equal(anos.em(3, 2510).nomes.rohan, undefined);
  assert.deepEqual([2001, 2002].map((ano) => anos.em(3, ano).antigas.includes('minas-tirith')), [true, false]);
  assert.deepEqual([454, 455].map((ano) => anos.em(1, ano).nomes['ard-galen']), [undefined, 'Anfauglith']);
  assert.deepEqual([464, 465].map((ano) => anos.em(1, ano).nomes.dorthonion), [undefined, 'Taur-nu-Fuin']);
  assert.deepEqual([3319, 3320].map((ano) => anos.em(2, ano).ausentes.includes('amon-lanc')), [false, true]);
  assert.deepEqual([259, 260, 499, 500].map((ano) => anos.em(1, ano).semCriaturas.includes('glaurung')), [true, false, false, true]);
  assert.deepEqual([2769, 2770, 2941, 2942].map((ano) => anos.em(3, ano).semCriaturas.includes('smaug')), [true, false, false, true]);
});

test('os anos de um lugar ou de uma criatura são de uma era dele', () => {
  for (const { id, eras, anos: deles } of [...lugares, ...criaturas]) {
    for (const [era, dados] of Object.entries(deles ?? {})) {
      assert.ok(eras.includes(Number(era)), id);
      if (dados.antigaAte) assert.ok(eras.includes(era - 1), id); // a versão antiga vem da era anterior
      assert.equal(Boolean(dados.nome), Boolean(dados.nomeAte ?? dados.nomeDesde), id);
      if (dados.ruinaDesde && dados.desde) assert.ok(dados.desde < dados.ruinaDesde, id);
    }
  }
});

test('fora da era, vale a ponta mais próxima', () => {
  assert.equal(anos.em(3, 9999).ano, 3019);
  assert.equal(anos.em(3, -5).ano, 1);
  assert.equal(anos.em(3, 1437), anos.em(3, 1437)); // sempre o mesmo objeto
});

test('um reinado com erro fica de fora, sem derrubar os outros', () => {
  const certo = { pessoa: 'a', nome: 'A', papel: 'rei', de: 1, ate: 9 };
  const { erros } = criarAnos({
    extremos: {}, fases: {}, momentos: [], lugares: [], criaturas: [], eventos: [],
    reinados: { 3: { x: { fonte: 'contos', reinados: [certo, { ...certo, papel: 'duque' }, { ...certo, de: 10 }, { ...certo, nome: '' }] }, y: { fonte: 'site', reinados: [] } } },
  });
  assert.equal(erros.length, 4);
  assert.deepEqual(governoEm([certo], 9).emFila, [certo]);
});

test('todo nome de governante que muda em inglês tem tradução', () => {
  const ingles = ler('ingles').reinos;
  const daArvore = ler('personagens-ingles').personagens;
  for (const { reinados: lista } of ERAS.flatMap((era) => Object.values(reinados[era]))) {
    for (const { pessoa, nome } of lista) {
      const outro = daArvore[pessoa]?.nome;
      if (outro && nome === pessoas.get(pessoa).nome && outro !== nome) assert.equal(ingles[nome], outro);
    }
  }
});
