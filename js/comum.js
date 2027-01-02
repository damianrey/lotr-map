// O que o mapa e a árvore genealógica usam: avisos, links e a caixa de busca. Não depende do Three.js.

import { idiomaAtual, t } from './idioma.js';

export const NOMES_DAS_ERAS = ['Anos das Árvores', 'Primeira Era', 'Segunda Era', 'Terceira Era'];
export const LIVROS = { silmarillion: 'O Silmarillion', 'senhor-dos-aneis': 'O Senhor dos Anéis', hobbit: 'O Hobbit', contos: 'Contos Inacabados' };
const ERAS_EM_INGLES = { 'P.E.': 'F.A.', 'S.E.': 'S.A.', 'T.E.': 'T.A.', 'Q.E.': 'Fo.A.' };

/** "T.E. 2941" ou, em inglês, "T.A. 2941". */
export const dataEscrita = (data) => (idiomaAtual() === 'en' ? data.replace(/[PSTQ]\.E\./, (era) => ERAS_EM_INGLES[era]) : data);

export const elemento = (nome, texto) => {
  const novo = document.createElement(nome);
  if (texto) novo.textContent = texto;
  return novo;
};

/** Um desenho de texturas/ornamentos.svg. */
export function ornamento(nome) {
  const [desenho, uso] = ['svg', 'use'].map((parte) => document.createElementNS('http://www.w3.org/2000/svg', parte));
  desenho.setAttribute('aria-hidden', 'true');
  uso.setAttribute('href', `texturas/ornamentos.svg#${nome}`);
  desenho.append(uso);
  return desenho;
}

/** Para chamar só depois de a página abrir, para não disputar a conexão com ela. */
export function guardarParaUsoSemInternet() {
  navigator.serviceWorker?.register('sw.js').catch((erro) => console.warn('O site não ficará guardado para uso sem internet.', erro));
}

/* ---------- avisos e links ---------- */

let avisoPassageiro;

/** Com `segundos`, o aviso some sozinho. */
export function mostrarAviso(texto, segundos) {
  clearTimeout(avisoPassageiro);
  if (segundos) avisoPassageiro = setTimeout(esconderAviso, segundos * 1000);
  const aviso = document.getElementById('aviso');
  aviso.textContent = t(texto);
  aviso.hidden = false;
}

export function esconderAviso() {
  clearTimeout(avisoPassageiro);
  document.getElementById('aviso').hidden = true;
}

export function fecharComEsc(detalhes) {
  detalhes.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape' || !detalhes.open) return;
    detalhes.open = false;
    detalhes.querySelector('summary').focus();
  });
}

/** Botões que passam adiante o endereço da página, que já guarda a era, o lugar ou o evento. */
export function ligarLinks() {
  async function copiar() {
    const endereco = location.href;
    try {
      // No celular, abre o menu de compartilhar do aparelho.
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: document.title, url: endereco });
        return;
      }
      await navigator.clipboard.writeText(endereco);
      mostrarAviso('Link copiado.', 2);
    } catch (erro) {
      if (erro.name !== 'AbortError') mostrarAviso('Copie o endereço na barra do navegador.', 5);
    }
  }
  for (const botao of document.querySelectorAll('.copiar')) botao.addEventListener('click', copiar);
}

/** Menu da barra: fecha com Esc, ao tocar fora e quando o teclado sai dele. */
export function ligarMenu(menu) {
  document.addEventListener('pointerdown', (evento) => {
    if (!menu.contains(evento.target)) menu.open = false;
  });
  menu.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget && !menu.contains(relatedTarget)) menu.open = false;
  });
  fecharComEsc(menu);
  menu.hidden = false;
}

/* ---------- busca ---------- */

// "Númenor", "numenor" e "NUMENOR" valem o mesmo; hífen e apóstrofo contam como espaço.
export const simples = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[-'’]/g, ' ').trim();

// Quanto menor, melhor: começo do nome, começo de uma palavra, meio de uma palavra.
export function casar(nome, pedido) {
  const onde = nome.indexOf(pedido);
  if (onde < 0) return Infinity;
  if (onde === 0) return 0;
  return nome.includes(` ${pedido}`) ? 1 : 2;
}

/**
 * Liga o menu de busca da página. `procurar(texto)` devolve os achados, `descrever(achado)` devolve
 * { titulo, nota }, e `vazio()` é o aviso de quando não há nenhum. Devolve { refazer }, para quando há mais o que achar.
 */
export function ligarCaixaDeBusca({ procurar, descrever, aoEscolher, vazio }) {
  const menu = document.getElementById('busca');
  const campo = document.getElementById('busca-campo');
  const lista = document.getElementById('busca-lista');
  const contagem = document.getElementById('busca-contagem');
  let achados = [];
  let atual = -1;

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
        const { titulo, nota } = descrever(achado);
        const opcao = elemento('li');
        opcao.id = `busca-${i}`;
        opcao.setAttribute('role', 'option');
        opcao.setAttribute('aria-selected', 'false');
        opcao.append(titulo, elemento('span', nota));
        opcao.addEventListener('click', () => escolher(achado));
        return opcao;
      }),
    );
    lista.parentElement.scrollTop = 0;
    atual = -1;
    campo.removeAttribute('aria-activedescendant');
    if (campo.value.trim()) marcar(0); // Enter abre o primeiro
    contagem.textContent = achados.length ? '' : t(vazio());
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
  ligarMenu(menu);

  return {
    refazer() {
      if (!menu.open) return;
      // A opção marcada continua a mesma, ainda que tenha mudado de posição.
      const antes = lista.children[atual]?.textContent;
      listar();
      const agora = [...lista.children].findIndex(({ textContent }) => textContent === antes);
      if (agora >= 0) marcar(agora);
    },
  };
}
