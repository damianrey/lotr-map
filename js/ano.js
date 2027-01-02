// Um ano de uma era: que reinos havia e até onde iam, quem governava, o que já existia no mapa e o evento mais próximo.
// Aqui ficam só as contas, sem tela; a régua está em js/regua-do-ano.js, e o painel, em js/painel-reinos.js.

import { LIVROS } from './comum.js';

const PAPEIS = ['rei', 'rainha', 'regente', 'regente-do-rei', 'usurpador', 'senhor'];

const vale = ([de, ate], ano) => ano >= de && ano <= ate;
const distancia = ([de, ate], ano) => Math.max(de - ano, ano - ate, 0);

/** O que há de errado em um reinado de reinados.json, ou null. */
function erroDoReinado({ pessoa, nome, papel, de, ate }) {
  if (!pessoa || !nome) return 'faltam "pessoa" ou "nome"';
  if (!PAPEIS.includes(papel)) return `"papel" deve ser um destes: ${PAPEIS.join(', ')}`;
  if (!Number.isInteger(de) || !Number.isInteger(ate) || de > ate) return '"de" e "ate" devem ser anos, em ordem';
  return null;
}

/**
 * Quem governava em um ano: { emFila, aoLado }. No ano da troca, "emFila" traz quem saiu e quem entrou, nesta ordem.
 * "aoLado" traz quem governava junto: um regente, ou um usurpador.
 */
export function governoEm(reinados, ano) {
  const daqui = reinados.filter(({ de, ate }) => vale([de, ate], ano));
  return {
    emFila: daqui.filter(({ junto }) => !junto).sort((a, b) => a.de - b.de || a.ate - b.ate),
    // No ano em que alguém entra na fila, ela já diz quem ficou: quem governava junto até ali sai.
    aoLado: daqui.filter(({ junto, ate }) => junto && (ate > ano || !daqui.some((outro) => !outro.junto && outro.de === ano))),
  };
}

/** Os eventos do ano ou, se não houver, só o mais próximo; no empate, o que veio antes. */
export function eventosPerto(eventos, ano) {
  const doAno = eventos.filter(({ anos }) => vale(anos, ano));
  if (doAno.length) return { doAno: true, eventos: doAno };
  const perto = [...eventos].sort((a, b) => distancia(a.anos, ano) - distancia(b.anos, ano) || a.anos[0] - b.anos[0]);
  return { doAno: false, eventos: perto.slice(0, 1) };
}

/** Os lugares e as criaturas que o ano muda, nos mesmos campos de um momento dos reinos. */
function epoca(era, ano, { lugares, criaturas, submersas }) {
  const nomes = {};
  const ausentes = [];
  const antigas = [];
  const ruinas = [];
  for (const { id, anos } of lugares) {
    const { desde, ate, antigaAte, ruinaDesde, nome, nomeDesde, nomeAte } = anos?.[era] ?? {};
    if (ano < desde || ano > ate) ausentes.push(id);
    if (ano <= antigaAte) antigas.push(id);
    if (ano >= ruinaDesde) ruinas.push(id);
    if (ano >= nomeDesde || ano <= nomeAte) nomes[id] = nome;
  }
  const noMar = Object.entries(submersas[era] ?? {}).filter(([, desde]) => ano >= desde).map(([camada]) => camada);
  const semCriaturas = criaturas.filter(({ anos }) => anos?.[era] && !vale(anos[era], ano)).map(({ id }) => id);
  return { nomes, ausentes, antigas, ruinas, submersas: noMar, semCriaturas };
}

/**
 * Junta os dados das eras em que se pode ir a qualquer ano. `fases`, `extremos` e `submersas` vêm de montarReinos.
 * Devolve { erros, extremos(era), marcas(era), em(era, ano) }. `extremos` é null em uma era que só tem momentos.
 */
export function criarAnos({ extremos, fases, submersas = {}, momentos, reinados = {}, lugares, criaturas, eventos }) {
  const erros = [];
  const governos = {}; // era → reino → reinados
  for (const [era, reinos] of Object.entries(reinados)) {
    governos[era] = {};
    for (const [reino, { fonte, reinados: lista }] of Object.entries(reinos)) {
      if (!LIVROS[fonte]) erros.push({ id: reino, erro: `"fonte" deve ser uma destas: ${Object.keys(LIVROS).join(', ')}` });
      governos[era][reino] = lista.filter((reinado) => {
        const erro = erroDoReinado(reinado);
        if (erro) erros.push({ id: `${reino}, ${reinado.pessoa}`, erro });
        return !erro;
      });
    }
  }
  const eventosDa = (era) => eventos.filter((evento) => evento.era === era && evento.anos);
  const momentosDa = (era) => momentos.filter((momento) => momento.era === era);
  const prontos = new Map(); // o mesmo ano é sempre o mesmo objeto

  function montar(era, ano) {
    const reinos = fases[era]
      .filter(({ anos }) => vale(anos, ano))
      .map((fase) => {
        const lista = governos[era]?.[fase.id];
        return {
          ...fase,
          fronteiraDe: ano > fase.conhecidaAte ? fase.conhecidaAte : null,
          governo: lista ? { ...governoEm(lista, ano), semNome: !lista.length, deReis: lista.some(({ papel }) => papel !== 'senhor') } : null,
        };
      });
    const aquela = epoca(era, ano, { lugares, criaturas, submersas });
    const titulo = momentosDa(era).find(({ anos }) => vale(anos, ano))?.titulo ?? null;
    const perto = eventosPerto(eventosDa(era), ano);
    return {
      era,
      ano,
      titulo,
      reinos,
      ...aquela,
      perto,
      // Dois anos com a mesma chave têm as mesmas cores, o mesmo mapa ou o mesmo texto: não há o que refazer.
      cores: reinos.map(({ area }) => area).join(),
      mapa: JSON.stringify(aquela),
      texto: JSON.stringify([titulo, reinos.map(({ area, limites, fronteiraDe, governo }) => [area, limites, fronteiraDe, governo]), perto.doAno, perto.eventos.map(({ id }) => id)]),
    };
  }

  return {
    erros,
    extremos: (era) => extremos[era] ?? null,
    /** O que a régua marca: o começo de cada evento e os momentos. */
    marcas: (era) => ({
      eventos: [...new Set(eventosDa(era).map(({ anos }) => anos[0]))],
      momentos: momentosDa(era).map(({ ano }) => ano),
    }),
    /** O mapa de um ano. Fora da era, vale a ponta mais próxima. */
    em(era, pedido) {
      const [primeiro, ultimo] = extremos[era];
      const ano = Math.min(ultimo, Math.max(primeiro, Math.round(pedido)));
      const chave = `${era}:${ano}`;
      if (!prontos.has(chave)) prontos.set(chave, montar(era, ano));
      return prontos.get(chave);
    },
  };
}
