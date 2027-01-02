// Reinos: até onde ia cada um, em cada momento (dados/reinos.json).
// Aqui ficam só a leitura e a conferência dos dados; a cor está em js/tinta.js, e o painel, em js/painel-reinos.js.

import { LIVROS } from './comum.js';

const TRACADOS = { rio: 'rios', serra: 'montanhas', costa: 'litoral' }; // o que uma fronteira pode seguir
const ENCAIXE = 30; // milhas entre o "de" ou o "ate" e o ponto do traçado: mais que isso é engano
const METADE = 0.5; // com mais que isto sem descrição nos livros, a fronteira toda é dada como aproximada

/** Junta os traçados do relevo por tipo e nome: "rio:Isen", "costa:Tolfalas". */
export function lerTracados({ camadas }) {
  const tracados = new Map();
  for (const camada of camadas) {
    for (const [tipo, lista] of Object.entries(TRACADOS)) {
      for (const { nome, pontos } of camada[lista] ?? []) tracados.set(`${tipo}:${nome}`, pontos);
    }
  }
  return tracados;
}

const maisPerto = (pontos, [x, y]) =>
  pontos.reduce((melhor, ponto, i) => {
    const distancia = Math.hypot(ponto[0] - x, ponto[1] - y);
    return distancia < melhor.distancia ? { distancia, i } : melhor;
  }, { distancia: Infinity });

/** Os pontos de um trecho da fronteira: soltos, ou os de um rio, serra ou costa, de um ponto até outro. */
function pontosDoTrecho(trecho, tracados) {
  if (trecho.pontos) return trecho.pontos;
  const tipo = Object.keys(TRACADOS).find((t) => trecho[t]);
  const chave = `${tipo}:${trecho[tipo]}`;
  const pontos = tracados.get(chave);
  if (!pontos) throw new Error(`não há "${chave}" no relevo`);
  if (!trecho.de) return pontos; // inteiro, como a costa de uma ilha
  const [de, ate] = [trecho.de, trecho.ate].map((ponto) => maisPerto(pontos, ponto));
  if (Math.max(de.distancia, ate.distancia) > ENCAIXE) throw new Error(`"${chave}" não passa perto de ${trecho.de} ou de ${trecho.ate}`);
  return de.i <= ate.i ? pontos.slice(de.i, ate.i + 1) : pontos.slice(ate.i, de.i + 1).reverse();
}

/**
 * Fecha a fronteira em { pontos, vagos }. `vagos[i]` é true se o lado que sai do ponto i não está descrito nos livros:
 * ali, a cor some aos poucos.
 */
export function fecharFronteira(trechos, tracados) {
  const pontos = [];
  const soltos = [];
  for (const trecho of trechos) {
    for (const ponto of pontosDoTrecho(trecho, tracados)) {
      pontos.push(ponto);
      soltos.push(Boolean(trecho.vago));
    }
  }
  if (pontos.length < 3) throw new Error('a fronteira precisa de três pontos ou mais');
  return { pontos, vagos: soltos.map((solto, i) => solto || soltos[(i + 1) % soltos.length]) };
}

function parteVaga({ pontos, vagos }) {
  const [total, vaga] = pontos.reduce(
    ([soma, soltas], [x, y], i) => {
      const [u, v] = pontos[(i + 1) % pontos.length];
      const lado = Math.hypot(u - x, v - y);
      return [soma + lado, soltas + (vagos[i] ? lado : 0)];
    },
    [0, 0],
  );
  return vaga / total;
}

const dentro = (x, y, pontos) =>
  pontos.reduce((sim, [a, b], i) => {
    const [c, d] = pontos.at(i - 1);
    return b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a ? !sim : sim;
  }, false);

/** Os reinos que cobrem um ponto, em milhas, em um momento. */
export const reinosEm = (momento, x, y) => momento.reinos.filter(({ contornos }) => contornos.some(({ pontos }) => dentro(x, y, pontos)));

/**
 * Monta os momentos prontos para o mapa: { id, era, titulo, data, nomes, ausentes, ruinas, antigas, submersas, semCriaturas,
 * reinos: [{ id, nome, cor, limites, aproximada, contornos, nomeEm }] }. "nomeEm" é um ponto, ou o id do lugar que já traz o nome.
 * Nas eras de "extremos", um momento é só um ano com título, e os reinos vêm de "fases": { era: [{ ..., area, anos, conhecidaAte }] }.
 * Um momento ou uma fase com erro fica de fora, sem derrubar os outros.
 */
export function montarReinos({ reinos, areas, momentos, fases = {}, extremos = {}, submersas = {} }, relevo) {
  const tracados = lerTracados(relevo);
  const prontos = [];
  const erros = [];
  const prontas = new Map(); // a mesma área pode valer em vários momentos

  function montarArea(id) {
    const area = areas[id];
    if (!area) throw new Error(`não há a área "${id}"`);
    const reino = reinos[area.reino];
    if (!reino) throw new Error(`área "${id}": não há o reino "${area.reino}"`);
    if (!LIVROS[area.fonte]) throw new Error(`área "${id}": "fonte" deve ser uma destas: ${Object.keys(LIVROS).join(', ')}`);
    try {
      const contornos = [area.fronteira, ...(area.ilhas ?? []).map((costa) => [{ costa }])].map((trechos) => fecharFronteira(trechos, tracados));
      return { id: area.reino, ...reino, nomeEm: area.nomeEm ?? null, contornos, aproximada: parteVaga(contornos[0]) > METADE };
    } catch (erro) {
      throw new Error(`área "${id}": ${erro.message}`);
    }
  }

  function prepararArea(area, limites) {
    if (!limites) throw new Error(`área "${area}": falta "limites"`);
    if (!prontas.has(area)) prontas.set(area, montarArea(area));
    return { ...prontas.get(area), area, limites };
  }

  const fasesProntas = {};
  for (const era of Object.keys(extremos)) {
    fasesProntas[era] = [];
    for (const { area, anos, conhecidaAte, limites } of fases[era] ?? []) {
      try {
        if (!(anos?.[0] <= anos?.[1])) throw new Error(`área "${area}": "anos" deve ter o primeiro e o último`);
        fasesProntas[era].push({ ...prepararArea(area, limites), anos, conhecidaAte });
      } catch (erro) {
        erros.push({ id: `fases de ${era}`, erro: erro.message });
      }
    }
  }

  for (const { id, era, titulo, data, ano, anos, nomes = {}, ausentes = [], ruinas = [], antigas = [], submersas = [], semCriaturas = [], reinos: presentes } of momentos) {
    try {
      const anual = Boolean(extremos[era]);
      if (!id || !titulo || !(anual ? ano && anos : data)) throw new Error(`faltam "id", "titulo" ou ${anual ? '"ano" e "anos"' : '"data"'}`);
      if (prontos.some((momento) => momento.id === id)) throw new Error('o "id" aparece duas vezes');
      if (anual) {
        prontos.push({ id, era, titulo, ano, anos });
        continue;
      }
      const deles = presentes.map(({ area, limites }) => prepararArea(area, limites));
      prontos.push({ id, era, titulo, data, nomes, ausentes, ruinas, antigas, submersas, semCriaturas, reinos: deles });
    } catch (erro) {
      erros.push({ id, erro: erro.message });
    }
  }
  return { momentos: prontos, fases: fasesProntas, extremos, submersas, erros };
}
