// Busca de lugares e eventos, e a ficha de cada lugar.

import { idiomaAtual, t } from './idioma.js';
import { fecharComEsc, nomeNaEra } from './interface.js';

export const NOMES_DAS_ERAS = ['Anos das Árvores', 'Primeira Era', 'Segunda Era', 'Terceira Era'];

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

const elemento = (nome, texto) => {
  const novo = document.createElement(nome);
  if (texto) novo.textContent = texto;
  return novo;
};

/* ---------- busca ---------- */

// "Númenor", "numenor" e "NUMENOR" valem o mesmo; hífen e apóstrofo contam como espaço.
const simples = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[-'’]/g, ' ').trim();

// Quanto menor, melhor: começo do nome, começo de uma palavra, meio de uma palavra.
function casar(nome, pedido) {
  const onde = nome.indexOf(pedido);
  if (onde < 0) return Infinity;
  if (onde === 0) return 0;
  return nome.includes(` ${pedido}`) ? 1 : 2;
}

/** `aoEscolher` recebe { lugar } ou { evento }. Devolve { mostrarEra }. */
export function ligarBusca(lugares, eventos, aoEscolher) {
  const menu = document.getElementById('busca');
  const campo = document.getElementById('busca-campo');
  const lista = document.getElementById('busca-lista');
  const contagem = document.getElementById('busca-contagem');
  let era = 0;
  let achados = [];
  let atual = -1;

  const itens = [
    ...lugares.map((lugar) => ({
      lugar,
      peso: lugar.importancia,
      nomes: [...new Set([lugar.nome, ...Object.values(lugar.nomes ?? {}), ...(lugar.busca ?? [])])],
    })),
    ...eventos.map((evento) => ({ evento, peso: 2, nomes: [evento.titulo] })),
  ].map((item) => ({ ...item, simples: item.nomes.map(simples) }));

  const eraDe = ({ lugar, evento }) => (evento ? evento.era : eraMaisProxima(lugar, era));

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
        const titulo = item.evento ? item.evento.titulo : nomeNaEra(item.lugar, eraDe(item));
        // Achado por outro nome: mostra qual foi.
        const achado = item.nomes[notas.indexOf(nota)];
        const outro = Number.isFinite(casar(simples(titulo), pedido)) ? null : achado;
        return { ...item, titulo, outro, nota: nota + (eraDe(item) === era ? 0 : 0.5) };
      })
      .filter(({ nota }) => nota < Infinity)
      .sort((a, b) => a.nota - b.nota || a.peso - b.peso || a.titulo.localeCompare(b.titulo, idiomaAtual()))
      .slice(0, MAXIMO);
  }

  function marcar(qual) {
    lista.children[atual]?.setAttribute('aria-selected', 'false');
    atual = achados.length ? (qual + achados.length) % achados.length : -1;
    const opcao = lista.children[atual];
    if (!opcao) {
      campo.removeAttribute('aria-activedescendant');
      return;
    }
    opcao.setAttribute('aria-selected', 'true');
    opcao.scrollIntoView({ block: 'nearest' });
    campo.setAttribute('aria-activedescendant', opcao.id);
  }

  function listar() {
    achados = procurar(campo.value);
    lista.replaceChildren(
      ...achados.map((achado, i) => {
        const { lugar, titulo, outro } = achado;
        const opcao = elemento('li');
        opcao.id = `busca-${i}`;
        opcao.setAttribute('role', 'option');
        opcao.setAttribute('aria-selected', 'false');
        const classe = lugar ? classeDe(lugar) : t('Evento');
        opcao.append(outro ? `${titulo} (${outro})` : titulo, elemento('span', `${classe}, ${t(NOMES_DAS_ERAS[eraDe(achado)])}`));
        opcao.addEventListener('click', () => escolher(achado));
        return opcao;
      }),
    );
    lista.parentElement.scrollTop = 0;
    atual = -1;
    campo.removeAttribute('aria-activedescendant');
    if (campo.value.trim()) marcar(0); // Enter abre o primeiro
    contagem.textContent = achados.length ? '' : t('Nenhum lugar ou evento com esse nome.');
    contagem.hidden = achados.length > 0;
  }

  function escolher(achado) {
    menu.open = false;
    aoEscolher(achado);
  }

  campo.addEventListener('input', listar);
  campo.addEventListener('keydown', (evento) => {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      if (atual < 0) marcar(evento.key === 'ArrowDown' ? 0 : -1);
      else marcar(atual + (evento.key === 'ArrowDown' ? 1 : -1));
    } else if (evento.key === 'Enter') {
      evento.preventDefault();
      if (achados[atual]) escolher(achados[atual]);
    }
  });
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    campo.value = '';
    listar();
    campo.focus({ preventScroll: true });
  });
  // Tocar em um resultado não tira o foco do campo antes do clique.
  lista.addEventListener('mousedown', (evento) => evento.preventDefault());
  document.addEventListener('pointerdown', (evento) => {
    if (!menu.contains(evento.target)) menu.open = false;
  });
  menu.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget && !menu.contains(relatedTarget)) menu.open = false;
  });
  fecharComEsc(menu);
  menu.hidden = false;

  return {
    mostrarEra(nova) {
      era = nova;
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
 * Liga o painel que descreve um lugar. `fichas` é a promessa do conteúdo de fichas.json.
 * Devolve { abrir, fechar, lugar }.
 */
export function ligarFicha({ eventos, fichas, aoAbrirEvento, aoFechar }) {
  const painel = document.getElementById('ficha');
  const titulo = document.getElementById('ficha-titulo');
  const classe = document.getElementById('ficha-classe');
  const texto = document.getElementById('ficha-texto');
  const outras = document.getElementById('ficha-outras');
  const ligados = document.getElementById('ficha-eventos');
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
  painel.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') fecharPelaPessoa();
  });
  return api;
}
