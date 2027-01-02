import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { criarAnos } from '../js/ano.js';
import { fecharFronteira, lerTracados, montarReinos, reinosEm } from '../js/reinos.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}.json`, import.meta.url), 'utf8'));
const dados = ler('reinos');
const relevo = ler('relevo');
const lugares = new Map(ler('lugares').lugares.map((lugar) => [lugar.id, lugar]));
const pronto = montarReinos(dados, relevo);
const { erros } = pronto;
const anos = criarAnos({ ...pronto, lugares: [...lugares.values()], criaturas: ler('criaturas').criaturas, eventos: ler('eventos').eventos });
// Na era em que se escolhe o ano, um momento é o que o mapa mostra no ano dele.
const momentos = pronto.momentos.map((m) => (m.ano ? { ...m, ...anos.em(m.era, m.ano) } : m));
const fases = Object.values(dados.fases).flat();
const momento = (id) => momentos.find((m) => m.id === id);
const reinosDe = (id, lugar) => reinosEm(momento(id), lugares.get(lugar).x, lugares.get(lugar).y).map((reino) => reino.id);

const mapa = { camadas: [{ rios: [{ nome: 'R', pontos: [[0, 0], [50, 0], [100, 0]] }], montanhas: [], litoral: [{ nome: 'I', pontos: [[0, 0], [9, 0], [9, 9]] }] }] };
const tracados = lerTracados(mapa);

test('todos os momentos do site passam na conferência', () => {
  assert.deepEqual(erros, []);
  assert.deepEqual(
    momentos.map(({ id }) => id),
    [
      'cinturao-de-melian',
      'cerco-de-angband', 'depois-da-bragollach', 'depois-da-nirnaeth', 'depois-de-gondolin',
      'antes-da-guerra', 'depois-da-guerra', 'reinos-no-exilio',
      'arnor-inteiro', 'auge-de-gondor', 'sombra-de-angmar', 'recuo-de-gondor', 'nasce-rohan', 'guerra-do-anel',
    ],
  );
});

test('os momentos vão do mais antigo ao mais novo', () => {
  const anos = dados.momentos.map(({ era, anos: [de, ate] }) => [era, de, ate]);
  anos.forEach(([era, de, ate], i) => {
    assert.ok(de <= ate, dados.momentos[i].id);
    if (anos[i - 1]?.[0] === era) assert.ok(anos[i - 1][2] < de, dados.momentos[i].id);
    else assert.ok(!i || anos[i - 1][0] < era, dados.momentos[i].id);
  });
});

test('a fronteira segue o rio nos dois sentidos e junta os pontos soltos', () => {
  const ida = fecharFronteira([{ rio: 'R', de: [0, 0], ate: [100, 0] }, { pontos: [[50, 80]], vago: true }], tracados);
  assert.deepEqual(ida.pontos, [[0, 0], [50, 0], [100, 0], [50, 80]]);
  assert.deepEqual(ida.vagos, [false, false, true, true]);
  const volta = fecharFronteira([{ rio: 'R', de: [100, 0], ate: [50, 0] }, { pontos: [[50, 80]] }], tracados);
  assert.deepEqual(volta.pontos, [[100, 0], [50, 0], [50, 80]]);
  assert.deepEqual(fecharFronteira([{ costa: 'I' }], tracados).pontos.length, 3);
});

test('uma fronteira com erro diz qual é', () => {
  assert.throws(() => fecharFronteira([{ rio: 'X', de: [0, 0], ate: [1, 1] }], tracados), /não há "rio:X"/);
  assert.throws(() => fecharFronteira([{ rio: 'R', de: [0, 0], ate: [400, 0] }], tracados), /não passa perto/);
  assert.throws(() => fecharFronteira([{ pontos: [[0, 0], [1, 1]] }], tracados), /três pontos/);
});

test('um momento com erro fica de fora, sem derrubar os outros', () => {
  const area = { reino: 'a', fonte: 'contos', fronteira: [{ costa: 'I' }] };
  const base = { era: 3, titulo: 'T', data: '1' };
  const pronto = montarReinos(
    {
      reinos: { a: { nome: 'A', cor: '#fff' } },
      areas: { boa: area, semFonte: { ...area, fonte: 'site' } },
      momentos: [
        { ...base, id: 'um', reinos: [{ area: 'boa', limites: 'L' }] },
        { ...base, id: 'um', reinos: [] },
        { ...base, id: 'dois', reinos: [{ area: 'outra', limites: 'L' }] },
        { ...base, id: 'tres', reinos: [{ area: 'semFonte', limites: 'L' }] },
        { ...base, id: 'quatro', reinos: [{ area: 'boa' }] },
      ],
    },
    mapa,
  );
  assert.deepEqual(pronto.momentos.map(({ id }) => id), ['um']);
  assert.equal(pronto.erros.length, 4);
});

test('cada lugar cai no reino certo', () => {
  const casos = {
    'cinturao-de-melian': { doriath: ['doriath', 'menegroth'], falas: ['falas', 'brithombar', 'eglarest'], angband: ['angband-abandonada'] },
    'cerco-de-angband': {
      hithlum: ['hithlum', 'dor-lomin', 'mithrim', 'barad-eithel'],
      gondolin: ['gondolin'],
      dorthonion: ['dorthonion', 'tarn-aeluin'],
      nargothrond: ['nargothrond', 'tumhalad'],
      falas: ['falas', 'brithombar', 'eglarest'],
      doriath: ['doriath', 'menegroth'],
      feanor: ['himlad', 'himring', 'aglon', 'thargelion', 'helevorn', 'estolad'],
      angband: ['angband', 'thangorodrim'],
    },
    'depois-da-bragollach': {
      hithlum: ['hithlum', 'barad-eithel'], gondolin: ['gondolin'], nargothrond: ['nargothrond'], doriath: ['menegroth'], feanor: ['himring', 'aglon'],
      angband: ['angband', 'ard-galen', 'lothlann', 'dorthonion', 'tarn-aeluin', 'minas-tirith-sirion', 'serech'],
    },
    'depois-da-nirnaeth': {
      gondolin: ['gondolin'], nargothrond: ['nargothrond', 'tumhalad'], doriath: ['menegroth'], balar: ['balar', 'fozes-sirion'],
      angband: ['angband', 'hithlum', 'dor-lomin', 'barad-eithel', 'dorthonion', 'himring', 'minas-tirith-sirion', 'haudh-en-ndengin'],
    },
    'depois-de-gondolin': {
      balar: ['balar', 'fozes-sirion', 'arvernien'],
      angband: ['angband', 'hithlum', 'dorthonion', 'gondolin', 'menegroth', 'nargothrond', 'himring', 'brethil'],
    },
    'antes-da-guerra': { numenor: ['numenor', 'armenelos', 'andunie', 'romenna'], lindon: ['forlindon', 'harlindon'], eregion: ['eregion', 'ost-in-edhil'], mordor: ['barad-dur', 'orodruin'] },
    'depois-da-guerra': { numenor: ['armenelos'], lindon: ['lindon'], mordor: ['barad-dur'] },
    'reinos-no-exilio': {
      arnor: ['annuminas', 'fornost', 'topo-vento'], gondor: ['minas-tirith', 'minas-morgul', 'osgiliath', 'isengard', 'pelargir'], lindon: ['lindon'], mordor: ['barad-dur'],
    },
    'arnor-inteiro': { arnor: ['vila-hobbits', 'bri', 'annuminas', 'fornost', 'topo-vento'], gondor: ['minas-tirith', 'osgiliath', 'pelargir', 'edoras', 'minas-morgul'], lindon: ['forlindon', 'harlindon'] },
    'auge-de-gondor': {
      arthedain: ['vila-hobbits', 'bri', 'annuminas', 'fornost'],
      cardolan: ['colinas-tumulos', 'floresta-velha'],
      rhudaur: ['rhudaur'],
      gondor: ['minas-tirith', 'osgiliath', 'dol-amroth', 'edoras', 'isengard', 'argonath', 'dagorlad', 'enedwaith', 'celebrant', 'umbar', 'tolfalas', 'minas-morgul', 'halifirien'],
      lindon: ['lindon'],
    },
    'sombra-de-angmar': { angmar: ['carn-dum', 'rhudaur'], arthedain: ['fornost', 'bri', 'vila-hobbits'], gondor: ['umbar', 'edoras'] },
    'recuo-de-gondor': { angmar: ['carn-dum'], arthedain: ['fornost'], gondor: ['isengard', 'edoras', 'minas-tirith', 'minas-morgul', 'henneth-annun', 'argonath', 'amon-hen'] },
    'nasce-rohan': {
      rohan: ['edoras', 'helm', 'vaus-isen', 'templo-da-colina'],
      gondor: ['minas-tirith', 'halifirien', 'calenhad', 'henneth-annun', 'amon-hen', 'dol-amroth', 'cair-andros'],
      mordor: ['minas-morgul', 'cirith-ungol', 'barad-dur', 'orodruin', 'portao-negro', 'nurn'],
    },
    'guerra-do-anel': { rohan: ['edoras', 'helm'], gondor: ['minas-tirith', 'lebennin', 'dol-amroth', 'halifirien', 'anfalas'], mordor: ['barad-dur', 'minas-morgul', 'portao-negro'] },
  };
  for (const [id, reinos] of Object.entries(casos)) {
    for (const [reino, dentro] of Object.entries(reinos)) {
      for (const lugar of dentro) assert.deepEqual(reinosDe(id, lugar), [reino], `${lugar} em ${id}`);
    }
  }
});

test('o que não era de nenhum reino fica sem cor', () => {
  const casos = {
    'cinturao-de-melian': ['hithlum', 'dorthonion', 'nevrast', 'brethil', 'ossiriand', 'belegost'],
    'cerco-de-angband': ['ard-galen', 'nevrast', 'vinyamar', 'lammoth', 'lothlann', 'brethil', 'nan-dungortheb', 'ossiriand', 'belegost', 'amon-ereb', 'arvernien', 'taur-im-duinath'],
    'depois-da-bragollach': ['himlad', 'thargelion', 'ossiriand', 'brethil', 'amon-ereb'],
    'depois-da-nirnaeth': ['falas', 'eglarest', 'nevrast', 'brethil', 'ossiriand'],
    'depois-de-gondolin': ['ossiriand', 'taur-im-duinath', 'amon-ereb', 'nogrod'],
    'antes-da-guerra': ['moria', 'valfenda', 'lorien', 'umbar', 'tharbad', 'osgiliath'],
    'depois-da-guerra': ['ost-in-edhil', 'valfenda', 'moria'],
    'reinos-no-exilio': ['armenelos', 'valfenda', 'ost-in-edhil', 'umbar', 'moria', 'lorien'],
    'arnor-inteiro': ['valfenda', 'moria', 'carn-dum', 'barad-dur', 'umbar', 'enedwaith'],
    'auge-de-gondor': ['valfenda', 'moria', 'caras-galadhon', 'dol-guldur', 'fangorn', 'barad-dur', 'carn-dum', 'erebor'],
    'sombra-de-angmar': ['valfenda', 'tharbad', 'cardolan', 'topo-vento'].filter((id) => lugares.has(id)),
    'recuo-de-gondor': ['umbar', 'dagorlad', 'enedwaith', 'barad-dur'],
    'nasce-rohan': ['isengard', 'fornost', 'caras-galadhon', 'fangorn', 'dol-guldur'],
    'guerra-do-anel': ['ithilien', 'henneth-annun', 'isengard', 'vila-hobbits', 'valfenda', 'dol-guldur', 'dagorlad'],
  };
  for (const [id, fora] of Object.entries(casos)) {
    for (const lugar of fora) assert.deepEqual(reinosDe(id, lugar), [], `${lugar} em ${id}`);
  }
});

test('dois reinos não ocupam o mesmo chão', () => {
  for (const m of momentos) {
    const juntos = [];
    for (let x = -1000; x < 1350; x += 10) for (let y = -650; y < 1230; y += 10) if (reinosEm(m, x, y).length > 1) juntos.push([x, y]);
    assert.ok(juntos.length <= 2, `${m.id}: ${juntos.join(' | ')}`);
  }
});

test('só é aproximada a fronteira que os livros quase não descrevem', () => {
  const aproximadas = momentos.flatMap((m) => m.reinos.filter((r) => r.aproximada).map((r) => `${m.id}:${r.id}`));
  assert.deepEqual(aproximadas, [
    'cinturao-de-melian:angband',
    'cerco-de-angband:feanor', 'cerco-de-angband:angband',
    'depois-da-bragollach:feanor', 'depois-da-bragollach:angband',
    'depois-da-nirnaeth:angband', 'depois-da-nirnaeth:balar',
    'depois-de-gondolin:angband', 'depois-de-gondolin:balar',
    'antes-da-guerra:eregion',
    'arnor-inteiro:gondor', 'sombra-de-angmar:angmar', 'recuo-de-gondor:angmar',
  ]);
});

test('todo reino tem nome no mapa', () => {
  const semNome = momentos.flatMap((m) => m.reinos.filter((r) => !Array.isArray(r.nomeEm) && !lugares.get(r.nomeEm ?? r.id)?.eras.includes(m.era)).map((r) => r.id));
  assert.deepEqual(semNome, []);
});

test('antes de Eorl, Rohan se chama Calenardhon no mapa', () => {
  for (const m of momentos.filter(({ era }) => era === 3)) {
    assert.equal(m.nomes.rohan, m.reinos.some((r) => r.id === 'rohan') ? undefined : 'Calenardhon', m.id);
  }
});

test('o que muda de nome, falta, caiu ou afundou em um momento existe na era dele', () => {
  const camadas = (era) => [...relevo.camadas, ...ler('aman').camadas].filter(({ eras }) => eras.includes(era)).map(({ id }) => id);
  const criaturas = new Map(ler('criaturas').criaturas.map((criatura) => [criatura.id, criatura]));
  for (const { id, era, nomes, ausentes, ruinas, antigas, submersas, semCriaturas } of momentos) {
    const daEra = (lugar) => lugares.get(lugar)?.eras.includes(era);
    assert.deepEqual([...Object.keys(nomes), ...ausentes, ...ruinas, ...antigas].filter((lugar) => !daEra(lugar)), [], id);
    assert.deepEqual(antigas.filter((lugar) => !lugares.get(lugar).eras.includes(era - 1)), [], id); // a versão antiga vem da era anterior
    assert.deepEqual(semCriaturas.filter((criatura) => !criaturas.get(criatura)?.eras.includes(era)), [], id);
    assert.deepEqual(submersas.filter((camada) => !camadas(era).includes(camada)), [], id);
  }
  assert.ok(momento('antes-da-guerra').ausentes.includes('gondor'));
  assert.ok(momento('depois-de-gondolin').ruinas.includes('gondolin'));
  assert.deepEqual(momento('reinos-no-exilio').submersas, ['numenor', 'aman']);
  assert.deepEqual(momento('guerra-do-anel').submersas, []);
});

test('na Terceira Era, cada momento continua com os lugares e as criaturas já conferidos', () => {
  // Ano em que começa; os sem data nos livros entram com o primeiro fato que os cita.
  const desde = {
    rhudaur: 861, rhosgobel: 1000, 'amon-hen': 1050, 'dol-guldur': 1100, thranduil: 1100, argonath: 1240, angmar: 1300, 'carn-dum': 1300,
    condado: 1601, 'vila-hobbits': 1601, framsburg: 1977, erebor: 1999, 'dol-amroth': 2004, 'amon-din': 2480, eilenach: 2480, 'min-rimmon': 2480,
    nardol: 2511, erelas: 2511, calenhad: 2511, halifirien: 2511, edoras: 2569, valle: 2590, esgaroth: 2590, 'henneth-annun': 2901, 'barad-dur': 2951,
  };
  // Último ano em que ainda é como na Segunda Era.
  const ate = {
    lorien: 861, annuminas: 861, 'topo-vento': 1408, osgiliath: 1436, fornost: 1973, moria: 1979, 'minas-morgul': 2001, 'minas-tirith': 2001, isengard: 2758, tharbad: 2911,
  };
  const criaturas = {
    'aranhas-trevamata': [1050, 3019], balrog: [1980, 3019], mearas: [2510, 3019], nazgul: [3018, 3019], vigia: [2994, 3019], beorn: [2941, 2941], smaug: [2770, 2941],
  };
  for (const { id, ano: quando } of dados.momentos.filter(({ era }) => era === 3)) {
    const { ausentes, antigas, semCriaturas } = momento(id);
    const quais = (tabela, teste) => Object.keys(tabela).filter((chave) => teste(tabela[chave])).sort();
    assert.deepEqual([...ausentes].sort(), quais(desde, (inicio) => inicio > quando), id);
    assert.deepEqual([...antigas].sort(), quais(ate, (fim) => fim >= quando), id);
    assert.deepEqual([...semCriaturas].sort(), quais(criaturas, ([inicio, fim]) => quando < inicio || quando > fim), id);
  }
});

test('todo texto tem tradução, e nenhuma sobra', () => {
  const { reinos: ingles } = ler('ingles');
  const textos = new Set(dados.momentos.flatMap((m) => [m.titulo, ...(!m.data || /^(c\. )?\d+$/.test(m.data) ? [] : [m.data]), ...(m.reinos ?? []).map((r) => r.limites)]));
  for (const { limites } of fases) textos.add(limites);
  textos.add('Rei-bruxo de Angmar'); // o único governante com outro nome em inglês; conferido em ano.test.js
  for (const { nome } of Object.values(dados.reinos)) if (/ (de|do|da|e) /.test(nome)) textos.add(nome); // os outros nomes são iguais em inglês
  assert.deepEqual([...textos].filter((texto) => !ingles[texto]), []);
  assert.deepEqual(Object.keys(ingles).filter((texto) => !textos.has(texto)), []);
});

test('toda área e todo reino são usados, e toda área diz onde está no livro', () => {
  const usadas = new Set([...dados.momentos.flatMap((m) => m.reinos ?? []), ...fases].map(({ area }) => area));
  assert.deepEqual(Object.keys(dados.areas).filter((id) => !usadas.has(id)), []);
  assert.deepEqual(Object.entries(dados.areas).filter(([, area]) => !area.onde).map(([id]) => id), []);
  const reinos = new Set(Object.values(dados.areas).map(({ reino }) => reino));
  assert.deepEqual(Object.keys(dados.reinos).filter((id) => !reinos.has(id)), []);
});
