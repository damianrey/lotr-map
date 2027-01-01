// Calcula onde fica cada caixa e por onde passa cada linha da árvore. Não toca na página, para poder ser testado no Node.
//
// O desenho é feito de andares (filas de caixas) separados por corredores. Trechos deitados só existem nos corredores,
// e trechos em pé só atravessam um andar em uma coluna reservada. É isso que impede uma linha de passar atrás de uma caixa.

import { agruparPor } from './parentesco.js';

export const CAIXA = { largura: 140, altura: 34 };

const VAO_CASAL = 24;
const VAO_IRMAOS = 16;
const VAO_RAMOS = 40; // entre árvores da mesma casa
const VAO_CASAS = 56;
const COLUNA = 8; // metade da coluna reservada para uma linha em pé
const PISTA = 10; // distância entre linhas deitadas no mesmo corredor
const BEIRA = 18; // do andar até a primeira pista
const MARGEM = 40;
const LETRA_DO_TITULO = 13;
/** Quantos andares abaixo do criador fica um Ainu com filhos: os outros formam uma faixa por cima das casas dos Elfos. */
const FAIXA_DOS_AINUR = 3;

/**
 * Devolve { caixas: Map<id, { x, y }>, linhas, titulos, largura, altura }; x e y são o canto superior esquerdo.
 * Cada linha é { familia, pessoa, papel, tipo, pontos } e vai de uma pessoa ao ponto de encontro da família.
 */
export function dispor(arvore) {
  if (!arvore.pessoas.size) return { caixas: new Map(), linhas: [], titulos: [], largura: 1200, altura: 600 };
  const andarNoGrupo = calcularAndares(arvore);
  const conjuntos = separarConjuntos(arvore).map((casas) => montarConjunto(arvore, andarNoGrupo, casas));
  // O conjunto com mais gente fica no meio e no alto; os outros ocupam os vãos dele, perto de quem viveu na mesma época.
  const principal = conjuntos.reduce((a, b) => (b.pessoas > a.pessoas ? b : a));
  const largura = Math.max(1200, ...conjuntos.map((conjunto) => conjunto.largura));
  const maior = { conjunto: principal, x: (largura - principal.largura) / 2, dAndar: 0 };
  const lugares = [maior, ...ocuparVaos(arvore, maior, conjuntos.filter((c) => c !== principal), largura)];
  const itens = new Map(); // id → { centro, andar }
  const titulos = [];
  const canais = new Map();
  for (const { conjunto, x, dAndar } of lugares) {
    for (const { id, centro, andar } of conjunto.caixas) itens.set(id, { centro: Math.round(centro + x + MARGEM), andar: andar + dAndar });
    for (const titulo of conjunto.titulos) titulos.push({ ...titulo, x: Math.round(titulo.x + x + MARGEM), andar: titulo.andar + dAndar });
    for (const [chave, centro] of conjunto.canais) canais.set(chave, Math.round(centro + x + MARGEM));
  }
  const andares = Math.max(...lugares.map(({ conjunto, dAndar }) => conjunto.andares + dAndar));
  const { linhas, topos, altura } = tracarLinhas(arvore, itens, canais, andares);
  const caixas = new Map();
  for (const id of arvore.pessoas.keys()) {
    const { centro, andar } = itens.get(id);
    caixas.set(id, { x: centro - CAIXA.largura / 2, y: topos[andar] });
  }
  return {
    caixas,
    linhas,
    titulos: titulos.map(({ casa, x, andar, largura: l }) => ({ casa, x, y: topos[andar], largura: l })),
    largura: Math.ceil(largura + MARGEM * 2),
    altura,
  };
}

// ---------- épocas ----------

const ANOS_DA_ERA = { 'P.E.': [1, 600], 'S.E.': [2, 3441], 'T.E.': [3, 3021], 'Q.E.': [4, 200] };

/** Em que altura da história a pessoa está: 2,5 é o meio da Segunda Era. */
function epocaDe({ nascimento, morte, eras, criacao }) {
  if (criacao || eras.length > 3) return null; // quem atravessou todas as eras não marca nenhuma
  const [, era, ano] = (morte ?? nascimento ?? '').match(/([PSTQ]\.E\.) (\d+)/) ?? [];
  if (era) return ANOS_DA_ERA[era][0] + ano / ANOS_DA_ERA[era][1];
  return eras.length ? eras.reduce((soma, e) => soma + e, 0) / eras.length + 0.5 : null;
}

/** Recebe pares { id, andar } já colocados e devolve uma função: em que altura do desenho fica cada época. */
function alturaDasEpocas(pessoas, colocados) {
  const pontos = colocados.map(({ id, andar }) => ({ epoca: epocaDe(pessoas.get(id)), andar })).filter(({ epoca }) => epoca !== null);
  return (id) => {
    const epoca = epocaDe(pessoas.get(id));
    if (epoca === null || !pontos.length) return null;
    const perto = [...pontos].sort((a, b) => Math.abs(a.epoca - epoca) - Math.abs(b.epoca - epoca)).slice(0, 5);
    return perto.reduce((soma, { andar }) => soma + andar, 0) / perto.length;
  };
}

/** Quanto um grupo precisa descer para ficar ao lado dos seus contemporâneos. */
function descidaIdeal(colocados, alturaDe) {
  const desvios = colocados.flatMap(({ id, andar }) => alturaDe(id) === null ? [] : alturaDe(id) - andar).sort((a, b) => a - b);
  return desvios.length ? Math.round(desvios[desvios.length >> 1]) : 0;
}

/** Põe cada conjunto solto em um vão do maior, na altura da sua época; o que não couber fica embaixo. */
function ocuparVaos({ pessoas, familias }, maior, soltos, largura) {
  const alturaDe = alturaDasEpocas(pessoas, maior.conjunto.caixas);
  const meio = maior.x + maior.conjunto.largura / 2;
  const ocupados = []; // caixas e colunas, por andar
  const deitadas = []; // linhas que correm logo acima de um andar
  const ocuparCom = ({ conjunto, x, dAndar }) => {
    for (const { forma, x: dx } of conjunto.formas) {
      for (const [andar, [e, d]] of forma) ocupados.push({ andar: andar + dAndar, de: e + dx + x, ate: d + dx + x });
    }
    for (const { andar, de, ate } of linhasDeitadas(familias, conjunto)) deitadas.push({ andar: andar + dAndar, de: de + x, ate: ate + x });
  };
  ocuparCom(maior);
  let andares = maior.conjunto.andares;
  const lugares = [];
  // Os mais largos primeiro: os outros cabem no que sobrar.
  for (const conjunto of [...soltos].sort((a, b) => b.largura - a.largura)) {
    const ideal = descidaIdeal(conjunto.caixas, alturaDe);
    const contorno = new Map();
    for (const { forma, x } of conjunto.formas) juntarForma(contorno, forma, x);
    for (const { andar, de, ate } of linhasDeitadas(familias, conjunto)) for (const a of [andar - 1, andar]) ocupar(contorno, a, de, ate);
    let melhor = null;
    for (let dAndar = 0; dAndar <= andares; dAndar++) {
      const custoDaAltura = Math.abs(dAndar - ideal) + Math.max(0, dAndar + conjunto.andares - andares) * 20;
      if (melhor && custoDaAltura >= melhor.custo) continue;
      // Entre `de` e `ate`, o conjunto tocaria em alguém.
      const proibidos = [];
      const proibir = (outro, [e, d]) => proibidos.push({ de: outro.de - VAO_CASAS - d, ate: outro.ate + VAO_CASAS - e });
      for (const outro of ocupados) {
        const lados = contorno.get(outro.andar - dAndar);
        if (lados) proibir(outro, lados);
      }
      for (const outro of deitadas) {
        const [acima, abaixo] = [contorno.get(outro.andar - 1 - dAndar), contorno.get(outro.andar - dAndar)];
        if (acima && abaixo) proibir(outro, [Math.min(acima[0], abaixo[0]), Math.max(acima[1], abaixo[1])]);
      }
      const maximo = largura - conjunto.largura;
      const perfeito = Math.max(0, Math.min(maximo, meio - conjunto.largura / 2));
      for (const x of [perfeito, ...proibidos.flatMap(({ de, ate }) => [de, ate])]) {
        const custo = custoDaAltura + Math.abs(x - perfeito) / largura;
        if (x < 0 || x > maximo || (melhor && custo >= melhor.custo)) continue;
        if (!proibidos.some(({ de, ate }) => x > de && x < ate)) melhor = { custo, x, dAndar };
      }
    }
    const lugar = { conjunto, x: melhor.x, dAndar: melhor.dAndar };
    lugares.push(lugar);
    ocuparCom(lugar);
    andares = Math.max(andares, lugar.dAndar + conjunto.andares);
  }
  return lugares;
}

/** As linhas deitadas de um conjunto: { andar, de, ate }, com o andar logo abaixo de cada uma. */
function linhasDeitadas(familias, { caixas }) {
  const lugar = new Map(caixas.map((caixa) => [caixa.id, caixa]));
  return familias.filter(({ pais, filhos }) => lugar.has([...pais, ...filhos][0])).map((familia) => {
    const xs = [...familia.pais, ...familia.filhos].map((id) => lugar.get(id).centro);
    return { andar: corredorDa(familia, (id) => lugar.get(id).andar), de: Math.min(...xs), ate: Math.max(...xs) };
  });
}

// ---------- andares ----------

/** Id → andar, a contar de 0 em cada grupo de parentes. Cônjuges ficam juntos, e filhos sempre abaixo dos pais. */
function calcularAndares({ pessoas, familias }) {
  const grupo = new Map([...pessoas.keys()].map((id) => [id, id]));
  const membros = new Map([...pessoas.keys()].map((id) => [id, [id]]));
  const vizinhos = (raiz, campo) => membros.get(raiz).flatMap((id) => pessoas.get(id)[campo].map((outro) => grupo.get(outro)));
  const alcanca = (de, ate) => {
    const vistos = new Set([de]);
    for (const atual of vistos) {
      for (const outro of vizinhos(atual, 'filhos')) {
        if (outro === ate) return true;
        vistos.add(outro);
      }
    }
    return false;
  };
  const unir = (a, b) => {
    const [ga, gb] = [grupo.get(a), grupo.get(b)];
    // Quem se casa com um descendente ou antepassado do seu grupo fica em outra altura.
    if (ga === gb || alcanca(ga, gb) || alcanca(gb, ga)) return;
    for (const id of membros.get(gb)) grupo.set(id, ga);
    membros.get(ga).push(...membros.get(gb));
    membros.delete(gb);
  };
  for (const { id, conjuges } of pessoas.values()) for (const outro of conjuges) unir(id, outro);
  for (const { tipo, filhos } of familias) if (tipo === 'irmaos') filhos.forEach((id) => unir(filhos[0], id));

  // O pai e a mãe do mesmo grupo dão uma ligação só.
  const porChave = new Map();
  for (const { id, pais, filhos, geracoes, criacao } of pessoas.values()) {
    for (const pai of pais) {
      const ligacao = { de: grupo.get(pai), para: grupo.get(id), passo: geracoes ? 2 : criacao && filhos.length ? FAIXA_DOS_AINUR : 1 };
      porChave.set(Object.values(ligacao).join('|'), ligacao);
    }
  }
  const ligacoes = [...porChave.values()];
  const acima = agruparPor(ligacoes, ({ para }) => para);
  const abaixo = agruparPor(ligacoes, ({ de }) => de);

  // Ordem em que todo grupo vem depois dos seus pais.
  const faltam = new Map([...membros.keys()].map((g) => [g, acima.get(g)?.length ?? 0]));
  const ordem = [...membros.keys()].filter((g) => !faltam.get(g));
  for (const g of ordem) {
    for (const { para } of abaixo.get(g) ?? []) {
      faltam.set(para, faltam.get(para) - 1);
      if (!faltam.get(para)) ordem.push(para);
    }
  }
  // Todos começam o mais baixo possível e sobem até encostar nos pais, para as linhas ficarem curtas.
  const andar = new Map(ordem.map((g) => [g, 0]));
  for (const g of [...ordem].reverse()) andar.set(g, Math.min(0, ...(abaixo.get(g) ?? []).map(({ para, passo }) => andar.get(para) - passo)));
  // Sobe quem tem ao menos tantas famílias acima quanto abaixo; senão, desce até perto dos filhos.
  const peso = new Map(ordem.map((g) => [g, 0]));
  for (const { pais, filhos } of familias) {
    if (!pais.length || !filhos.length) continue;
    for (const g of new Set(filhos.map((id) => grupo.get(id)))) peso.set(g, peso.get(g) + 1);
    for (const g of new Set(pais.map((id) => grupo.get(id)))) peso.set(g, peso.get(g) - 1);
  }
  // Os antepassados que só levam a um grupo não o seguram embaixo: sobem com ele.
  const soLevaA = (g, filho, juntos) => {
    if (!(abaixo.get(g) ?? []).every(({ para }) => para === filho)) return false;
    juntos.add(g);
    return (acima.get(g) ?? []).every(({ de }) => soLevaA(de, g, juntos));
  };
  for (let passada = 0, mudou = true; mudou && passada < 50; passada++) {
    mudou = false;
    for (const g of ordem) {
      const [cima, baixo] = [acima.get(g) ?? [], abaixo.get(g) ?? []];
      if (!cima.length && !baixo.length) continue;
      const sobe = cima.length && (peso.get(g) >= 0 || !baixo.length);
      const arrastados = new Set();
      const seguram = !sobe ? [] : cima.filter(({ de }) => {
        const juntos = new Set();
        if (!soLevaA(de, g, juntos)) return true;
        for (const outro of juntos) arrastados.add(outro);
        return false;
      });
      const destino =
        sobe
          ? Math.max(...(seguram.length ? seguram : cima).map(({ de, passo }) => andar.get(de) + passo))
          : Math.min(...baixo.map(({ para, passo }) => andar.get(para) - passo));
      if (destino === andar.get(g)) continue;
      mudou = true;
      if (destino < andar.get(g) && seguram.length) for (const outro of arrastados) andar.set(outro, andar.get(outro) + destino - andar.get(g));
      andar.set(g, destino);
    }
  }

  encurtarLinhas(ordem, ligacoes, andar);

  const resultado = new Map();
  for (const parentes of gruposDeParentes({ pessoas, familias })) {
    const menor = Math.min(...parentes.map((id) => andar.get(grupo.get(id))));
    for (const id of parentes) resultado.set(id, andar.get(grupo.get(id)) - menor);
  }
  // Quem criou os Ainur fica no alto do desenho, com eles logo abaixo.
  for (const { tipo, pais, filhos } of familias) {
    if (tipo !== 'criacao') continue;
    const topo = resultado.get(pais[0]);
    for (const id of [...pais, ...filhos.filter((filho) => !pessoas.get(filho).filhos.length)]) resultado.set(id, resultado.get(id) - topo);
  }
  return resultado;
}

/**
 * Move de uma vez os trechos que estão colados entre si e longe do resto, enquanto isso encurtar a soma das linhas.
 * É o que impede uma linhagem comprida de ficar partida em duas alturas.
 */
function encurtarLinhas(grupos, ligacoes, andar) {
  const folga = ({ de, para, passo }) => andar.get(para) - andar.get(de) - passo;
  for (let passada = 0; passada < 100; passada++) {
    const trechoDe = new Map();
    agrupar(grupos, ligacoes.filter((l) => !folga(l)).map(({ de, para }) => [de, para])).forEach((trecho) => trecho.forEach((g) => trechoDe.set(g, trecho)));
    const saldos = new Map();
    for (const ligacao of ligacoes) {
      const [cima, baixo] = [trechoDe.get(ligacao.de), trechoDe.get(ligacao.para)];
      if (cima === baixo) continue;
      for (const trecho of [cima, baixo]) if (!saldos.has(trecho)) saldos.set(trecho, { acima: [], abaixo: [] });
      saldos.get(baixo).acima.push(folga(ligacao));
      saldos.get(cima).abaixo.push(folga(ligacao));
    }
    // Um por passada: mover um trecho muda a folga dos vizinhos. O menor primeiro, para a árvore não andar atrás de um galho.
    const [trecho, { acima, abaixo }] = [...saldos].filter(([, s]) => s.acima.length !== s.abaixo.length).sort(([a], [b]) => a.length - b.length)[0] ?? [null, {}];
    if (!trecho) return;
    const passo = acima.length > abaixo.length ? -Math.min(...acima) : Math.min(...abaixo);
    for (const g of trecho) andar.set(g, andar.get(g) + passo);
  }
}

/** Junta o que tem ligação: listas de chaves, na ordem em que aparecem. */
function agrupar(chaves, ligados) {
  const dono = new Map(chaves.map((chave) => [chave, chave]));
  const raiz = (chave) => {
    while (dono.get(chave) !== chave) {
      dono.set(chave, dono.get(dono.get(chave)));
      chave = dono.get(chave);
    }
    return chave;
  };
  for (const lista of ligados) for (const chave of lista) dono.set(raiz(chave), raiz(lista[0]));
  return [...agruparPor(chaves, raiz).values()];
}

const gruposDeParentes = ({ pessoas, familias }) => agrupar([...pessoas.keys()], familias.map(({ pais, filhos }) => [...pais, ...filhos]));

const separarConjuntos = ({ casas, pessoas, familias }) => {
  const usadas = new Set([...pessoas.values()].map(({ casa }) => casa));
  const daPessoa = (id) => pessoas.get(id).casa;
  return agrupar(
    casas.map(({ id }) => id).filter((id) => usadas.has(id)),
    familias.map(({ pais, filhos }) => [...pais, ...filhos].map(daPessoa)),
  );
};

// ---------- formas: o contorno esquerdo e direito de um pedaço, andar por andar ----------

const ocupar = (forma, andar, esquerda, direita) => {
  const atual = forma.get(andar);
  if (atual) forma.set(andar, [Math.min(atual[0], esquerda), Math.max(atual[1], direita)]);
  else forma.set(andar, [esquerda, direita]);
};
const juntarForma = (forma, outra, dx, dAndar = 0) => {
  for (const [andar, [esquerda, direita]] of outra) ocupar(forma, andar + dAndar, esquerda + dx, direita + dx);
};
/** Quanto a segunda forma precisa andar para ficar logo à direita da primeira. Sem andar em comum, null. */
const encostar = (forma, outra, vao, dAndar = 0) => {
  let dx = null;
  for (const [andar, [esquerda]] of outra) {
    const ocupado = forma.get(andar + dAndar);
    if (ocupado) dx = Math.max(dx ?? -Infinity, ocupado[1] - esquerda + vao);
  }
  return dx;
};
const limites = (forma) => {
  const lados = [...forma.values()];
  return [Math.min(...lados.map(([esquerda]) => esquerda)), Math.max(...lados.map(([, direita]) => direita))];
};

// ---------- casas ----------

/** O corredor (contado pelo andar logo abaixo dele) em que a família se encontra. */
const corredorDa = ({ pais, filhos }, andarDe) =>
  pais.length ? Math.max(...pais.map(andarDe)) + 1 : Math.min(...filhos.map(andarDe));

function montarConjunto(arvore, andares, casas) {
  const { pessoas, familias } = arvore;
  const doConjunto = new Set(casas);
  const parentes = gruposDeParentes(arvore).filter(([id]) => doConjunto.has(pessoas.get(id).casa));
  const alturaDe = (ids) => Math.max(...ids.map((id) => andares.get(id))) + 1;
  // O primeiro andar é o dos títulos. Um grupo que cabe em uma casa só pode começar em qualquer altura.
  const presos = parentes.filter((ids) => new Set(ids.map((id) => pessoas.get(id).casa)).size > 1);
  const maximo = Math.max(2, ...parentes.map(alturaDe));
  const fixos = new Set(presos.flat());
  // Grupos sem parentesco entre si se alinham pela época, para contemporâneos ficarem lado a lado.
  const andarDe = new Map();
  const principal = presos.reduce((a, b) => (b.length > a.length ? b : a), []);
  const alturaDaEpoca = alturaDasEpocas(pessoas, principal.map((id) => ({ id, andar: andares.get(id) })));
  for (const ids of presos) {
    const ideal = ids === principal ? 0 : descidaIdeal(ids.map((id) => ({ id, andar: andares.get(id) })), alturaDaEpoca);
    const descida = Math.max(0, Math.min(ideal, maximo - alturaDe(ids)));
    for (const id of ids) andarDe.set(id, andares.get(id) + 1 + descida);
  }

  const blocos = casas.map((casa) => {
    const ramos = (ids, andar) => montarRamos(arvore, casa, ids, andar);
    const forma = new Map();
    const pedacos = [];
    const por = (pedaco, dx, dAndar) => {
      juntarForma(forma, pedaco.forma, dx, dAndar);
      pedacos.push({ pedaco, dx, dAndar });
    };
    const daCasa = ({ length }, ids) => ids.filter((id) => pessoas.get(id).casa === casa).length && length;
    for (const ids of presos) {
      if (!daCasa(ids, ids)) continue;
      const pedaco = ramos(ids, (id) => andarDe.get(id));
      por(pedaco, encostar(forma, pedaco.forma, VAO_RAMOS) ?? 0, 0);
    }
    // Os outros da casa ficam na altura dela, sem esticá-la para baixo.
    const presosDaCasa = [...fixos].filter((id) => pessoas.get(id).casa === casa);
    const doTopo = presosDaCasa.length ? Math.min(...presosDaCasa.map((id) => andarDe.get(id))) : 1;
    const daBase = presosDaCasa.length ? Math.max(...presosDaCasa.map((id) => andarDe.get(id))) : maximo;
    const total = [...pessoas.values()].filter((p) => p.casa === casa).length;
    const faixa = [doTopo, Math.min(maximo, Math.max(daBase, doTopo + Math.ceil(Math.sqrt(total)) - 1))];
    const livres = parentes.filter((ids) => !fixos.has(ids[0]) && pessoas.get(ids[0]).casa === casa);
    const familiasLivres = livres.filter((ids) => ids.length > 1).sort((a, b) => b.length - a.length);
    const sozinhos = livres.filter((ids) => ids.length === 1).flat();
    for (const ids of familiasLivres) encaixar(forma, [ramos(ids, (id) => andares.get(id))], faixa, por);
    if (sozinhos.length) {
      const opcoes = [];
      for (let filas = 1; filas <= Math.min(faixa[1] - faixa[0] + 1, sozinhos.length); filas++) opcoes.push(montarGrade(sozinhos, filas));
      encaixar(forma, opcoes, faixa, por);
    }
    const caixas = pedacos.flatMap(({ pedaco, dx, dAndar }) => pedaco.caixas.map((c) => ({ id: c.id, centro: c.centro + dx, andar: c.andar + dAndar })));
    const canais = pedacos.flatMap(({ pedaco, dx }) => pedaco.canais.map(([chave, centro]) => [chave, centro + dx]));
    const { nome } = arvore.casas.find(({ id }) => id === casa);
    const topo = Math.min(...caixas.map(({ andar }) => andar));
    const noTopo = caixas.filter(({ andar }) => andar === topo).map(({ centro }) => centro);
    const largura = Math.max(CAIXA.largura, nome.length * LETRA_DO_TITULO);
    const titulo = { casa, andar: topo - 1, largura, x: (Math.min(...noTopo) + Math.max(...noTopo) - largura) / 2 };
    ocupar(forma, titulo.andar, titulo.x, titulo.x + largura);
    // O andar do título é da casa toda, para ela não parecer continuação de outra que fique logo acima.
    ocupar(forma, titulo.andar, Math.min(...noTopo) - CAIXA.largura / 2, Math.max(...noTopo) + CAIXA.largura / 2);
    return { casa, forma, caixas, canais, titulos: nome ? [titulo] : [], x: 0 };
  });

  enfileirarBlocos(blocos, familias, pessoas);
  const esquerda = Math.min(...blocos.map(({ forma, x }) => limites(forma)[0] + x));
  const direita = Math.max(...blocos.map(({ forma, x }) => limites(forma)[1] + x));
  const mover = (x) => x - esquerda;
  const andaresUsados = Math.max(...blocos.flatMap(({ forma }) => [...forma.keys()])) + 1;
  return {
    pessoas: parentes.flat().length,
    largura: direita - esquerda,
    andares: andaresUsados,
    formas: blocos.map(({ forma, x }) => ({ forma, x: mover(x) })),
    caixas: blocos.flatMap(({ caixas, x }) => caixas.map((c) => ({ ...c, centro: mover(c.centro + x) }))),
    titulos: blocos.flatMap(({ titulos, x }) => titulos.map((t) => ({ ...t, x: mover(t.x + x) }))),
    canais: blocos.flatMap(({ canais, x }) => canais.map(([chave, centro]) => [chave, mover(centro + x)])),
  };
}

/** Põe um pedaço solto onde a casa cresce menos: experimenta cada forma em cada altura, à direita do que já existe. */
function encaixar(forma, opcoes, [topo, base], por) {
  let melhor = null;
  for (const pedaco of opcoes) {
    const altura = Math.max(...pedaco.forma.keys()) + 1;
    for (let dAndar = topo; dAndar + altura - 1 <= Math.max(base, topo + altura - 1); dAndar++) {
      const [esquerda, direita] = forma.size ? limites(forma) : [0, 0];
      const [e, d] = limites(pedaco.forma);
      const dx = encostar(forma, pedaco.forma, VAO_RAMOS, dAndar) ?? (esquerda + direita - e - d) / 2;
      const largura = Math.max(direita, d + dx) - Math.min(esquerda, e + dx);
      const custo = largura + dAndar;
      if (!melhor || custo < melhor.custo) melhor = { custo, pedaco, dx, dAndar };
    }
  }
  por(melhor.pedaco, melhor.dx, melhor.dAndar);
}

/** Quem não tem parentes fica em uma grade. */
function montarGrade(ids, filas) {
  const forma = new Map();
  const colunas = Math.ceil(ids.length / filas);
  const caixas = ids.map((id, i) => ({ id, centro: (i % colunas) * (CAIXA.largura + VAO_IRMAOS), andar: Math.floor(i / colunas) }));
  for (const { centro, andar } of caixas) ocupar(forma, andar, centro - CAIXA.largura / 2, centro + CAIXA.largura / 2);
  return { forma, caixas, canais: [] };
}

/** Põe as casas lado a lado e depois aproxima cada uma das casas com que tem ligação, sem trocar a ordem. */
function enfileirarBlocos(blocos, familias, pessoas) {
  const forma = new Map();
  for (const bloco of blocos) {
    bloco.x = encostar(forma, bloco.forma, VAO_CASAS) ?? 0;
    juntarForma(forma, bloco.forma, bloco.x);
  }
  const lugar = new Map(blocos.flatMap((bloco) => bloco.caixas.map(({ id, centro }) => [id, { bloco, centro }])));
  const ligacoes = [];
  for (const { pais, filhos } of familias) {
    const membros = [...pais, ...filhos].map((id) => lugar.get(id));
    if (!membros[0]) continue;
    const primeiro = membros[0];
    for (const outro of membros.slice(1)) if (outro.bloco !== primeiro.bloco) ligacoes.push([primeiro, outro], [outro, primeiro]);
  }
  for (let passada = 0; passada < 12; passada++) {
    for (const [i, bloco] of [...blocos.entries()].reverse()) {
      const desejos = ligacoes.filter(([a]) => a.bloco === bloco).map(([a, b]) => b.centro + b.bloco.x - a.centro);
      if (!desejos.length) continue;
      desejos.sort((a, b) => a - b);
      const desejado = desejos[Math.floor(desejos.length / 2)];
      let [minimo, maximo] = [-Infinity, Infinity];
      for (const [j, outro] of blocos.entries()) {
        if (j < i) minimo = Math.max(minimo, (encostar(outro.forma, bloco.forma, VAO_CASAS) ?? -Infinity) + outro.x);
        if (j > i) maximo = Math.min(maximo, outro.x - (encostar(bloco.forma, outro.forma, VAO_CASAS) ?? -Infinity));
      }
      bloco.x = Math.min(Math.max(desejado, minimo), maximo);
    }
  }
}

// ---------- ramos de uma casa ----------

/** Desenha a parte de um grupo de parentes que pertence a uma casa: cada pessoa sob o pai ou a mãe da mesma casa. */
function montarRamos({ pessoas, familias }, casa, ids, andarDe) {
  const daCasa = new Set(ids.filter((id) => pessoas.get(id).casa === casa));
  const paiNaCasa = (id) => pessoas.get(id).pais.find((pai) => daCasa.has(pai));
  // Quem entrou na família pelo casamento fica ao lado do cônjuge, um de cada lado.
  const anfitriao = new Map();
  const aoLado = new Map();
  for (const id of ids) {
    if (!daCasa.has(id) || anfitriao.has(id)) continue;
    for (const outro of pessoas.get(id).conjuges) {
      if (!daCasa.has(outro) || paiNaCasa(outro) || anfitriao.has(outro) || aoLado.has(outro) || andarDe(outro) !== andarDe(id)) continue;
      if (!paiNaCasa(id) && pessoas.get(outro).conjuges.length > pessoas.get(id).conjuges.length) continue;
      anfitriao.set(outro, id);
      if (!aoLado.has(id)) aoLado.set(id, []);
      aoLado.get(id).push(outro);
    }
  }
  const deQuemE = new Map(familias.flatMap((familia) => familia.filhos.map((filho) => [filho, familia])));
  const quemE = (id) => anfitriao.get(id) ?? id;
  const sob = agruparPor([...daCasa].filter((id) => !anfitriao.has(id) && paiNaCasa(id)), (id) => quemE(paiNaCasa(id)));
  // Um cônjuge em altura diferente desce por uma coluna própria até o corredor em que a família se encontra.
  const descidas = new Map();
  for (const familia of familias) {
    if (!familia.pais.length || !ids.includes(familia.pais[0])) continue;
    const corredor = corredorDa(familia, andarDe);
    for (const pai of familia.pais) {
      if (!daCasa.has(pai) || andarDe(pai) + 1 === corredor) continue;
      if (!descidas.has(quemE(pai))) descidas.set(quemE(pai), []);
      descidas.get(quemE(pai)).push({ canal: `${familia.id}|${pai}`, de: andarDe(pai) + 1, ate: corredor - 1 });
    }
  }

  const metade = CAIXA.largura / 2;
  const passo = CAIXA.largura + VAO_CASAL;
  /** Um nó é a pessoa com os cônjuges ao lado; `centro` é a posição dela, e a forma inclui os descendentes. */
  const montarNo = (id) => {
    const andar = andarDe(id);
    const conjuges = aoLado.get(id) ?? [];
    const lados = conjuges.map((outro, i) => ({ id: outro, dx: conjuges.length > 1 && i === 0 ? -passo : passo * (conjuges.length > 1 ? i : 1) }));
    // Os filhos vêm na ordem dos cônjuges, da esquerda para a direita; a linha deles desce do meio do casal.
    const vao = (filho) => {
      const { pais } = pessoas.get(filho);
      const lado = lados.find((l) => pais.includes(l.id) && pais.includes(id));
      return lado && Math.abs(lado.dx) === passo ? lado.dx / 2 : lado ? lado.dx : 0;
    };
    const filhos = [...(sob.get(id) ?? [])].sort((a, b) => vao(a) - vao(b));
    const forma = new Map();
    const ramos = [];
    for (const filho of filhos) {
      const no = montarNo(filho);
      const dx = ramos.length ? encostar(forma, no.forma, VAO_IRMAOS) ?? 0 : 0;
      juntarForma(forma, no.forma, dx);
      ramos.push({ no, dx, centro: dx + no.centro });
    }
    const canais = [];
    for (const { canal, de, ate } of descidas.get(id) ?? []) {
      const coluna = new Map();
      for (let a = de; a <= ate; a++) coluna.set(a, [-COLUNA, COLUNA]);
      const dx = encostar(forma, coluna, VAO_IRMAOS) ?? 0;
      juntarForma(forma, coluna, dx);
      canais.push([canal, dx]);
    }
    const propria = new Map([[andar, [-metade, metade]]]);
    for (const { dx } of lados) ocupar(propria, andar, dx - metade, dx + metade);
    // Coluna reservada acima de quem está longe dos pais.
    for (const [membro, dx] of [[id, 0], ...lados.map((l) => [l.id, l.dx])]) {
      const familia = deQuemE.get(membro);
      if (!familia) continue;
      for (let a = corredorDa(familia, andarDe); a < andar; a++) ocupar(propria, a, dx - COLUNA, dx + COLUNA);
    }
    // No meio dos filhos; se a coluna de um descendente sobe por ali, logo ao lado dela.
    let centro = ramos.length ? (ramos[0].centro + ramos.at(-1).centro - vao(filhos[0]) - vao(filhos.at(-1))) / 2 : 0;
    const [direita, esquerda] = [encostar(forma, propria, VAO_IRMAOS), encostar(propria, forma, VAO_IRMAOS)];
    if (direita !== null && centro < direita && centro > -esquerda) centro = direita - centro < centro + esquerda ? direita : -esquerda;
    juntarForma(forma, propria, centro);
    return { id, andar, centro, lados, ramos, canais, forma };
  };

  const forma = new Map();
  const caixas = [];
  const canais = [];
  const guardar = (no, dx) => {
    caixas.push({ id: no.id, centro: no.centro + dx, andar: no.andar });
    for (const lado of no.lados) caixas.push({ id: lado.id, centro: no.centro + lado.dx + dx, andar: no.andar });
    for (const [chave, x] of no.canais) canais.push([chave, x + dx]);
    for (const ramo of no.ramos) guardar(ramo.no, dx + ramo.dx);
  };
  for (const id of daCasa) {
    if (anfitriao.has(id) || paiNaCasa(id)) continue;
    const no = montarNo(id);
    const dx = encostar(forma, no.forma, VAO_RAMOS) ?? 0;
    juntarForma(forma, no.forma, dx);
    guardar(no, dx);
  }
  return { forma, caixas, canais };
}

// ---------- linhas ----------

function tracarLinhas({ pessoas, familias }, itens, canais, totalDeAndares) {
  const andarDe = (id) => itens.get(id).andar;
  const redes = []; // uma família em um corredor
  const saidas = new Map(); // pessoa → redes que saem por baixo dela
  const chegadas = new Map(); // pessoa → redes que chegam por cima dela
  const casais = new Map(); // família → vão entre os dois

  for (const familia of familias) {
    const { id, pais, filhos } = familia;
    const [a, b] = pais.map((pai) => itens.get(pai));
    if (b && a.andar === b.andar && Math.abs(a.centro - b.centro) === CAIXA.largura + VAO_CASAL) {
      casais.set(id, (a.centro + b.centro) / 2);
      if (!filhos.length) continue;
    }
    const rede = { familia: id, corredor: corredorDa(familia, andarDe), cima: [], baixo: [] };
    redes.push(rede);
    if (casais.has(id)) rede.cima.push({ x: casais.get(id), presa: true });
    else {
      for (const pai of pais) {
        const porta = { pessoa: pai, x: itens.get(pai).centro };
        if (!saidas.has(pai)) saidas.set(pai, []);
        saidas.get(pai).push(porta);
        const canal = canais.get(`${id}|${pai}`);
        if (canal === undefined) rede.cima.push(porta);
        else {
          const descida = { pessoa: pai, x: canal, presa: true };
          redes.push({ familia: id, descida: pai, corredor: andarDe(pai) + 1, cima: [porta], baixo: [descida] });
          rede.cima.push(descida);
        }
      }
    }
    for (const filho of filhos) {
      const porta = { pessoa: filho, x: itens.get(filho).centro, presa: andarDe(filho) > rede.corredor };
      rede.baixo.push(porta);
      if (porta.presa) continue; // já tem uma coluna só dela
      if (!chegadas.has(filho)) chegadas.set(filho, []);
      chegadas.get(filho).push(porta);
    }
  }
  // Quem tem mais de uma família sai por pontos diferentes, e o mesmo vale para as linhas que chegam.
  for (const portas of [...saidas.values(), ...chegadas.values()]) {
    portas.forEach((porta, i) => (porta.x += Math.round((i - (portas.length - 1) / 2) * Math.min(32, (CAIXA.largura - 28) / portas.length))));
  }

  const porCorredor = agruparPor(redes, ({ corredor }) => corredor);
  const topos = [];
  let y = 0;
  for (let andar = 0; andar <= totalDeAndares; andar++) {
    const doCorredor = porCorredor.get(andar) ?? [];
    const pistas = escolherPistas(doCorredor);
    for (const rede of doCorredor) rede.y = y + BEIRA + rede.pista * PISTA;
    y += andar === 0 ? MARGEM : BEIRA * 2 + Math.max(0, pistas - 1) * PISTA;
    topos.push(y);
    if (andar < totalDeAndares) y += CAIXA.altura;
  }

  const redeDa = new Map(redes.map((rede) => [rede.descida ? `${rede.familia}|${rede.descida}` : rede.familia, rede]));
  const linhas = [];
  for (const { id, pais, filhos, tipo } of familias) {
    const rede = redeDa.get(id);
    const vao = casais.get(id);
    const encontro = !rede ? [vao, topos[andarDe(pais[0])] + CAIXA.altura / 2] : [pontoDeEncontro(rede), rede.y];
    const guardar = (pessoa, papel, pontos) =>
      linhas.push({ familia: id, pessoa, papel, tipo, pontos: [...pontos, encontro].filter((p, i, todos) => !i || p[0] !== todos[i - 1][0] || p[1] !== todos[i - 1][1]) });
    for (const pai of pais) {
      const topo = topos[andarDe(pai)];
      if (vao !== undefined) {
        const meio = topo + CAIXA.altura / 2;
        const { centro } = itens.get(pai);
        guardar(pai, 'pai', [[centro + Math.sign(vao - centro) * (CAIXA.largura / 2), meio], [vao, meio], [vao, encontro[1]]]);
        continue;
      }
      const descida = redeDa.get(`${id}|${pai}`);
      const pontos = [];
      if (descida) {
        const [{ x }] = descida.cima;
        pontos.push([x, topo + CAIXA.altura], [x, descida.y], [descida.baixo[0].x, descida.y], [descida.baixo[0].x, rede.y]);
      } else {
        const { x } = rede.cima.find(({ pessoa }) => pessoa === pai);
        pontos.push([x, topo + CAIXA.altura], [x, rede.y]);
      }
      guardar(pai, 'pai', pontos);
    }
    for (const filho of filhos) {
      const { x } = rede.baixo.find(({ pessoa }) => pessoa === filho);
      guardar(filho, 'filho', [[x, topos[andarDe(filho)]], [x, rede.y]]);
    }
  }
  return { linhas, topos, altura: y + MARGEM };
}

/** O ponto em que as linhas da família se juntam: a saída dos pais mais próxima do meio dos filhos. */
function pontoDeEncontro({ cima, baixo }) {
  const meio = (portas) => (Math.min(...portas.map(({ x }) => x)) + Math.max(...portas.map(({ x }) => x))) / 2;
  if (!cima.length) return meio(baixo);
  if (!baixo.length) return meio(cima);
  const alvo = meio(baixo);
  return cima.reduce((melhor, { x }) => (Math.abs(x - alvo) < Math.abs(melhor - alvo) ? x : melhor), cima[0].x);
}

/**
 * Dá a cada rede do corredor uma pista em que ela não encosta em outra. Se uma linha desce e outra sobe na mesma
 * coluna, a que desce precisa parar antes. Devolve quantas pistas foram usadas.
 */
function escolherPistas(redes) {
  if (!redes.length) return 0;
  for (let tentativa = 0; ; tentativa++) {
    const antes = new Map(redes.map((rede) => [rede, []])); // rede → [{ outra, porta }] que precisam ficar acima dela
    const subidas = redes.flatMap((rede) => rede.baixo.map((porta) => ({ rede, porta }))).sort((a, b) => a.porta.x - b.porta.x);
    for (const rede of redes) {
      for (const porta of rede.cima) {
        for (const subida of subidas) {
          if (subida.porta.x > porta.x + COLUNA) break;
          if (subida.porta.x < porta.x - COLUNA || subida.rede === rede) continue;
          antes.get(subida.rede).push({ outra: rede, portas: [porta, subida.porta] });
        }
      }
    }
    for (const rede of redes) {
      const xs = [...rede.cima, ...rede.baixo].map(({ x }) => x);
      [rede.de, rede.ate, rede.pista] = [Math.min(...xs) - COLUNA, Math.max(...xs) + COLUNA, null];
    }
    // As mais compridas ficam em cima, para cruzarem menos linhas de filhos.
    const fila = [...redes].sort((a, b) => b.ate - b.de - (a.ate - a.de));
    let usadas = 0;
    while (fila.length) {
      const i = fila.findIndex((rede) => antes.get(rede).every(({ outra }) => outra.pista !== null));
      if (i < 0) break;
      const [rede] = fila.splice(i, 1);
      let pista = Math.max(0, ...antes.get(rede).map(({ outra }) => outra.pista + 1));
      const cruza = (outra) => outra.pista === pista && outra.de < rede.ate && outra.ate > rede.de;
      while (redes.some(cruza)) pista++;
      rede.pista = pista;
      usadas = Math.max(usadas, pista + 1);
    }
    if (!fila.length) return usadas;
    // Duas redes esperam uma pela outra: desloca a porta de uma caixa e tenta de novo.
    const porta = tentativa < 40 && fila.flatMap((rede) => antes.get(rede)).filter(({ outra }) => outra.pista === null).flatMap(({ portas }) => portas).find(({ presa }) => !presa);
    if (porta) porta.x += COLUNA * 2 * (tentativa % 2 ? -1 : 1);
    else {
      for (const rede of fila) rede.pista = usadas++;
      return usadas;
    }
  }
}
