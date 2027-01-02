// O fio das eras: os eventos da era mostrada, a lista de todos eles e o modo de assistir em sequência.

import { fecharComEsc, NOMES_DAS_ERAS, ornamento } from './comum.js';
import { idiomaAtual, t } from './idioma.js';

const PAUSA = 4; // segundos entre o fim de um evento e o começo do seguinte

const criar = (nome, texto) => {
  const novo = document.createElement(nome);
  if (texto) novo.textContent = texto;
  return novo;
};

const criarBotao = (texto, aoClicar) => {
  const botao = criar('button', texto);
  botao.type = 'button';
  botao.addEventListener('click', aoClicar);
  return botao;
};

/** Os eventos na ordem da história: por era e, dentro dela, na ordem de eventos.json. */
export const emOrdem = (eventos) => [...eventos].sort((a, b) => a.era - b.era);

// Os eventos com calendário recontam, lado a lado, o que outros já mostram: ficam fora da sequência.
const emSequencia = (evento) => !evento.calendario;

/**
 * Põe os eventos no fio das eras e no menu "Eventos". `aoEscolher(evento)` abre um só; `aoAssistir(evento)` começa a
 * sequência por ele. Devolve { marcar, mostrarEra, mostrarVidas, esperar }.
 */
export function ligarLinha(eventos, { aoEscolher, aoAssistir }) {
  const menu = document.getElementById('eventos');
  const lista = document.getElementById('eventos-lista');
  const partes = new Map(); // era → parte dela na lista
  const fio = document.getElementById('eras');
  const trechos = [...fio.querySelectorAll('ol')]; // um por era, na ordem delas

  const escolher = (acao, evento) => () => {
    menu.open = false;
    acao(evento);
  };

  const historias = eventos.filter(emSequencia);
  const minutos = Math.round(historias.reduce((soma, { duracao }) => soma + duracao + PAUSA, 0) / 60);
  const tudo = document.getElementById('eventos-tudo');
  if (historias.length) {
    tudo.append(criar('span', `${minutos} min`));
    tudo.addEventListener('click', escolher(aoAssistir, historias[0]));
  }
  tudo.hidden = !historias.length;
  document.getElementById('eventos-vazio').hidden = eventos.length > 0;

  NOMES_DAS_ERAS.forEach((nomeDaEra, era) => {
    const nome = t(nomeDaEra);
    const daEra = eventos.filter((evento) => evento.era === era);
    if (!daEra.length) return;
    const parte = criar('section');
    const topo = criar('header');
    const titulo = criar('h3', nome);
    titulo.id = `eventos-era-${era}`;
    parte.setAttribute('aria-labelledby', titulo.id);
    parte.style.setProperty('--cor', `var(--era-${era})`);
    topo.append(titulo);
    // A primeira parte já tem o botão "Assistir tudo".
    const primeira = daEra.find(emSequencia);
    if (primeira && primeira !== historias[0]) {
      const assistir = criarBotao(t('Assistir daqui'), escolher(aoAssistir, primeira));
      assistir.setAttribute('aria-label', t('Assistir daqui em sequência: {nome}', { nome }));
      topo.append(assistir);
    }
    for (const evento of daEra) {
      const item = criar('li');
      const botao = criarBotao('', escolher(aoEscolher, evento));
      const rotulo = criar('span', evento.titulo);
      rotulo.append(criar('small', evento.data));
      botao.append(ornamento('estrela'), rotulo);
      botao.dataset.id = evento.id;
      item.append(botao);
      trechos[era].append(item);
    }
    const itens = criar('ol');
    for (const evento of daEra) {
      const item = criar('li');
      const botao = criarBotao(evento.titulo, escolher(aoEscolher, evento));
      botao.dataset.id = evento.id;
      botao.append(criar('span', evento.data));
      item.append(botao);
      itens.append(item);
    }
    parte.append(topo, itens);
    lista.append(parte);
    partes.set(era, parte);
  });

  // Em tela estreita, os eventos da era rolam de lado também com a roda do mouse.
  for (const trecho of trechos) {
    trecho.addEventListener('wheel', ({ deltaX, deltaY }) => (trecho.scrollLeft += deltaX ? 0 : deltaY), { passive: true });
  }

  let eraAtual = 0;
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    // Abre no evento atual ou, sem ele, no começo da era.
    const atual = lista.querySelector('[aria-current]');
    const alvo = atual ?? partes.get(eraAtual);
    if (!alvo) return;
    const folga = atual ? lista.clientHeight / 2 : 0;
    lista.scrollTop += alvo.getBoundingClientRect().top - lista.getBoundingClientRect().top - folga;
  });
  document.addEventListener('pointerdown', (evento) => {
    if (!menu.contains(evento.target)) menu.open = false;
  });
  menu.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget && !menu.contains(relatedTarget)) menu.open = false;
  });
  fecharComEsc(menu);
  menu.hidden = false;

  return {
    /** Destaca o evento aberto, ou nenhum. */
    marcar(evento) {
      for (const botao of [lista, fio].flatMap((parte) => [...parte.querySelectorAll('[data-id]')])) {
        if (botao.dataset.id !== evento?.id) {
          botao.removeAttribute('aria-current');
          continue;
        }
        botao.setAttribute('aria-current', 'true');
        // Em tela estreita, os eventos da era rolam de lado.
        const trecho = botao.closest('#eras ol');
        if (trecho) trecho.scrollLeft = botao.parentElement.offsetLeft - (trecho.clientWidth - botao.clientWidth) / 2;
      }
    },

    mostrarEra(era) {
      eraAtual = era;
    },

    /** As vidas ficam no fim do menu "Eventos", em ordem alfabética. */
    mostrarVidas(vidas, aoEscolherVida) {
      const parte = criar('section');
      const topo = criar('header');
      const titulo = criar('h3', t('Vidas'));
      titulo.id = 'eventos-vidas';
      parte.setAttribute('aria-labelledby', titulo.id);
      topo.append(titulo);
      const itens = criar('ul');
      for (const vida of [...vidas].sort((a, b) => a.nome.localeCompare(b.nome, idiomaAtual()))) {
        const botao = criarBotao(vida.nome, escolher(aoEscolherVida, vida));
        botao.append(criar('span', t('{total} paradas', { total: vida.paradas.length })));
        const item = criar('li');
        item.append(botao);
        itens.append(item);
      }
      parte.append(topo, itens);
      lista.append(parte);
    },

    /** Trava os eventos enquanto a era escolhida ainda está sendo baixada. */
    esperar(sim) {
      menu.inert = sim;
      for (const trecho of trechos) trecho.inert = sim;
    },
  };
}

/**
 * Passa de um evento ao seguinte. `abrir(evento)` precisa chamar `acompanhar` quando ele abrir.
 */
export function criarSequencia(todos, reprodutor, abrir) {
  const eventos = todos.filter(emSequencia);
  const painel = document.getElementById('sequencia');
  const rotulo = document.getElementById('sequencia-rotulo');
  const anterior = document.getElementById('sequencia-anterior');
  const proximo = document.getElementById('sequencia-proximo');
  let ativa = false;
  let atual = -1;
  let espera = 0; // segundos desde o fim do evento atual

  function escrever() {
    const seguinte = eventos[atual + 1];
    const texto = espera && seguinte ? t('A seguir: {titulo}', seguinte) : t('{n} de {total}', { n: atual + 1, total: eventos.length });
    if (rotulo.textContent !== texto) rotulo.textContent = texto;
  }

  function mover(passo) {
    const destino = eventos[atual + passo];
    if (!destino) return;
    espera = 0;
    abrir(destino);
  }

  anterior.addEventListener('click', () => mover(-1));
  proximo.addEventListener('click', () => mover(1));

  return {
    get ativa() {
      return ativa;
    },

    comecar(evento) {
      ativa = true;
      abrir(evento);
    },

    parar() {
      ativa = false;
      painel.hidden = true;
    },

    /** Escolher outro evento durante a sequência faz ela continuar dali. */
    acompanhar(evento) {
      if (!ativa) return;
      if (!eventos.includes(evento)) {
        this.parar();
        return;
      }
      atual = eventos.indexOf(evento);
      espera = 0;
      anterior.disabled = atual <= 0;
      proximo.disabled = atual >= eventos.length - 1;
      painel.hidden = false;
      escrever();
    },

    /** Chamar a cada quadro. Voltar no tempo ou reproduzir de novo zera a espera. */
    atualizar(dt) {
      if (!ativa) return;
      const antes = espera;
      espera = reprodutor.terminou ? espera + dt : 0;
      if (Boolean(antes) !== Boolean(espera)) escrever();
      if (espera >= PAUSA) mover(1);
    },
  };
}
