// Busca de lugares e eventos, e a ficha de cada lugar.

import { casar, elemento, ligarCaixaDeBusca, NOMES_DAS_ERAS, simples } from './comum.js';
import { idiomaAtual, t } from './idioma.js';
import { nomeNaEra } from './interface.js';
import { zonaDe } from './medida.js';

export { NOMES_DAS_ERAS };

// O que se lê na ficha. O campo "classe" de lugares.json tem preferência.
const CLASSES = {
  regiao: 'Região',
  mar: 'Mar',
  agua: 'Águas',
  serra: 'Montanhas',
  mata: 'Floresta',
  ilha: 'Ilha',
  cidade: 'Cidade',
  fortaleza: 'Fortaleza',
  pico: 'Monte',
  marco: 'Lugar',
};
const classeDe = (lugar) => lugar.classe ?? t(CLASSES[lugar.tipo] ?? 'Lugar');

const MAXIMO = 30; // resultados na lista

/** A era em que o lugar existe mais próxima da era dada. */
export const eraMaisProxima = (lugar, era) =>
  lugar.eras.reduce((melhor, e) => (Math.abs(e - era) < Math.abs(melhor - era) ? e : melhor));

/* ---------- busca ---------- */

/** `aoEscolher` recebe { lugar }, { evento } ou { vida }. Devolve { mostrarEra, esperarVidas, acrescentarVidas }. */
export function ligarBusca(lugares, eventos, aoEscolher) {
  let era = 0;

  const itens = [
    ...lugares.map((lugar) => ({
      lugar,
      peso: lugar.importancia,
      nomes: [...new Set([lugar.nome, ...Object.values(lugar.nomes ?? {}), ...(lugar.busca ?? [])])],
    })),
    ...eventos.map((evento) => ({ evento, peso: 2, nomes: [evento.titulo] })),
  ].map((item) => ({ ...item, simples: item.nomes.map(simples) }));

  // Uma vida passa por várias eras: nunca está longe da era mostrada.
  const eraDe = ({ lugar, evento }) => (evento ? evento.era : lugar ? eraMaisProxima(lugar, era) : era);
  const tituloDe = ({ lugar, evento, vida }) => evento?.titulo ?? vida?.nome ?? nomeNaEra(lugar, eraDe({ lugar }));

  function procurar(texto) {
    const pedido = simples(texto);
    // Sem nada escrito, sugere os lugares principais da era.
    if (!pedido) {
      return itens
        .filter(({ lugar }) => lugar?.importancia === 1 && lugar.eras.includes(era))
        .map((item) => ({ ...item, titulo: nomeNaEra(item.lugar, era) }))
        .sort((a, b) => a.titulo.localeCompare(b.titulo, idiomaAtual()));
    }
    return itens
      .map((item) => {
        const notas = item.simples.map((nome) => casar(nome, pedido));
        const nota = Math.min(...notas);
        const titulo = tituloDe(item);
        // Achado por outro nome: mostra qual foi.
        const achado = item.nomes[notas.indexOf(nota)];
        const outro = Number.isFinite(casar(simples(titulo), pedido)) ? null : achado;
        return { ...item, titulo, outro, nota: nota + (eraDe(item) === era ? 0 : 0.5) };
      })
      .filter(({ nota }) => nota < Infinity)
      .sort((a, b) => a.nota - b.nota || a.peso - b.peso || a.titulo.localeCompare(b.titulo, idiomaAtual()))
      .slice(0, MAXIMO);
  }

  let esperando = false; // as vidas ainda estão sendo baixadas
  const caixa = ligarCaixaDeBusca({
    procurar,
    descrever: (achado) => {
      const { lugar, vida, titulo, outro } = achado;
      const classe = lugar ? classeDe(lugar) : t('Evento');
      return {
        titulo: outro ? `${titulo} (${outro})` : titulo,
        nota: vida ? t('Vida, {total} paradas', { total: vida.paradas.length }) : `${classe}, ${t(NOMES_DAS_ERAS[eraDe(achado)])}`,
      };
    },
    aoEscolher,
    vazio: () => (esperando ? 'Procurando também nas vidas…' : 'Nenhum lugar, evento ou vida com esse nome.'),
  });

  return {
    mostrarEra(nova) {
      era = nova;
    },

    esperarVidas(sim) {
      esperando = sim;
      caixa.refazer();
    },

    /** As vidas chegam depois, na primeira vez que alguém usa a busca. */
    acrescentarVidas(vidas) {
      esperando = false;
      itens.push(...vidas.map((vida) => ({ vida, peso: 2.5, nomes: vida.nomes, simples: vida.nomes.map(simples) })));
      caixa.refazer();
    },
  };
}

/* ---------- ficha ---------- */

// Um texto só, ou um por era: a chave junta as eras em que ele vale ("012").
function textoDaFicha(ficha, era) {
  if (!ficha || typeof ficha === 'string') return ficha ?? '';
  return Object.entries(ficha).find(([eras]) => eras.includes(era))?.[1] ?? '';
}

/**
 * Liga o painel que descreve um lugar. `fichas` é a promessa do conteúdo de fichas.json, e
 * `mostrarPersonagens` vem de js/personagens.js.
 * Devolve { abrir, fechar, lugar }.
 */
export function ligarFicha({ eventos, fichas, mostrarPersonagens, aoAbrirEvento, aoMedir, aoFechar }) {
  const painel = document.getElementById('ficha');
  const titulo = document.getElementById('ficha-titulo');
  const classe = document.getElementById('ficha-classe');
  const texto = document.getElementById('ficha-texto');
  const outras = document.getElementById('ficha-outras');
  const ligados = document.getElementById('ficha-eventos');
  const personagens = document.getElementById('ficha-personagens');
  const medir = document.getElementById('ficha-medir');
  let aberto = null;
  let veioDe = null; // quem recebe o foco de volta

  function outrosNomes(lugar, era) {
    const nome = nomeNaEra(lugar, era);
    const porNome = new Map();
    for (const e of lugar.eras) {
      const outro = nomeNaEra(lugar, e);
      if (outro !== nome) porNome.set(outro, [...(porNome.get(outro) ?? []), t(NOMES_DAS_ERAS[e])]);
    }
    return [...porNome].map(([outro, eras]) => `${outro} (${eras.join(', ')})`);
  }

  const api = {
    get lugar() {
      return aberto;
    },

    /** Com `foco`, o leitor de tela vai para a ficha; sem ele, o foco fica onde estava. */
    async abrir(lugar, era, foco = null) {
      aberto = lugar;
      veioDe = foco;
      titulo.textContent = nomeNaEra(lugar, era);
      classe.textContent = classeDe(lugar) + (lugar.ruinas?.includes(era) ? `, ${t('em ruínas')}` : '');
      texto.textContent = '';
      const nomes = outrosNomes(lugar, era);
      const avisos = [];
      if (nomes.length) avisos.push(t('Outro nome: {nomes}.', { nomes: nomes.join('; ') }));
      if (lugar.aproximado) avisos.push(t('Posição aproximada.'));
      outras.textContent = avisos.join(' ');
      outras.hidden = !avisos.length;
      const citam = eventos.filter((evento) => evento.lugares?.includes(lugar.id));
      ligados.replaceChildren(
        ...citam.map((evento) => {
          const item = elemento('li');
          const botao = elemento('button', evento.titulo);
          botao.type = 'button';
          botao.addEventListener('click', () => aoAbrirEvento(evento));
          item.append(botao);
          return item;
        }),
      );
      ligados.parentElement.hidden = !citam.length;
      personagens.parentElement.hidden = true;
      medir.hidden = lugar.tipo === 'mar' || zonaDe(lugar, era) === 'aman'; // ali a régua não teria o que dizer
      mostrarPersonagens(personagens, { lugar: lugar.id, era });
      painel.hidden = false;
      painel.querySelector('.ficha-corpo').scrollTop = 0;
      const ficha = textoDaFicha((await fichas)[lugar.id], era);
      if (aberto !== lugar) return;
      texto.textContent = ficha;
      if (foco) titulo.focus({ preventScroll: true });
    },

    fechar() {
      if (!aberto) return;
      aberto = null;
      painel.hidden = true;
      aoFechar();
    },
  };

  const fecharPelaPessoa = () => {
    const destino = veioDe ?? document.querySelector('#mapa canvas');
    api.fechar();
    destino.focus({ preventScroll: true });
  };
  document.getElementById('ficha-fechar').addEventListener('click', fecharPelaPessoa);
  medir.addEventListener('click', () => aoMedir(aberto));
  painel.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') fecharPelaPessoa();
  });
  return api;
}
