// O painel de uma vida: a parada atual, os pontos de todas elas e os botões. Quem decide o que mostrar é js/passeio.js.

import { dataEscrita, elemento, LIVROS, NOMES_DAS_ERAS } from './comum.js';
import { t } from './idioma.js';

/** Liga o painel. Devolve { abrir, mostrar, fechar }. */
export function ligarPainelDaVida({ aoIr, aoPasso, aoTocar, aoVerEvento, aoFechar }) {
  const id = (nome) => document.getElementById(`vida-${nome}`);
  const painel = document.getElementById('vida');
  const [nome, parada, relato, lugar, epoca, texto, fonte, pontos, anterior, tocar, proxima, evento, arvore] = [
    'nome', 'parada', 'relato', 'lugar', 'epoca', 'texto', 'fonte', 'pontos', 'anterior', 'tocar', 'proxima', 'evento', 'arvore',
  ].map(id);

  anterior.addEventListener('click', () => aoPasso(-1));
  proxima.addEventListener('click', () => aoPasso(1));
  tocar.addEventListener('click', aoTocar);
  evento.addEventListener('click', aoVerEvento);
  id('fechar').addEventListener('click', aoFechar);
  painel.addEventListener('keydown', (tecla) => {
    if (tecla.key === 'Escape') aoFechar();
    const sentido = { ArrowLeft: -1, ArrowRight: 1 }[tecla.key];
    if (!sentido || tecla.altKey || tecla.ctrlKey || tecla.metaKey) return; // Alt com seta é do navegador
    tecla.preventDefault();
    aoPasso(sentido);
  });
  // Espaço reproduz e pausa, como nos eventos.
  document.addEventListener('keydown', (tecla) => {
    if (tecla.code !== 'Space' || painel.hidden || tecla.target.closest('button, a, summary, input')) return;
    tecla.preventDefault();
    if (!tecla.repeat) aoTocar();
  });

  // Nas pontas, o botão sem uso continua com o foco: o teclado não volta ao começo da página.
  function desligar(botao, sim) {
    botao.setAttribute('aria-disabled', sim);
  }

  // Sem mudança, não reescreve: o leitor de tela leria a parada de novo.
  function escrever(onde, novo) {
    if (onde.textContent !== novo) onde.textContent = novo;
  }

  return {
    /** `nomes` são os nomes dos lugares, um por parada. Com `foco`, o leitor de tela vai para o título. */
    abrir(vida, nomes, foco) {
      nome.textContent = vida.nome;
      const lang = new URLSearchParams(location.search).get('lang');
      arvore.href = `arvore.html?${new URLSearchParams({ p: vida.id, ...(lang && { lang }) })}`;
      pontos.replaceChildren(
        ...nomes.map((doLugar, i) => {
          const botao = elemento('button');
          botao.type = 'button';
          botao.setAttribute('aria-label', t('Parada {n}: {lugar}', { n: i + 1, lugar: doLugar }));
          botao.addEventListener('click', () => aoIr(i));
          const item = elemento('li');
          item.append(botao);
          return item;
        }),
      );
      painel.hidden = false;
      if (foco) nome.focus({ preventScroll: true });
    },

    mostrar({ vida, atual, tocando, lugar: doLugar }) {
      const dados = vida.paradas[atual];
      // Tocando, o leitor de tela não é interrompido a cada parada.
      relato.setAttribute('aria-live', tocando ? 'off' : 'polite');
      painel.classList.toggle('tocando', tocando);
      tocar.setAttribute('aria-label', t(tocando ? 'Pausar' : 'Reproduzir'));
      parada.textContent = t('Parada {n} de {total}', { n: atual + 1, total: vida.paradas.length });
      if (texto.textContent !== dados.texto) relato.scrollTop = 0;
      escrever(lugar, doLugar);
      escrever(epoca, dados.ano ? dataEscrita(dados.ano) : t(NOMES_DAS_ERAS[dados.era]));
      escrever(texto, dados.texto);
      escrever(fonte, dados.incerto ? t('Segundo {livro}.', { livro: t(LIVROS[dados.fonte]) }) : '');
      fonte.hidden = !dados.incerto;
      [...pontos.children].forEach(({ firstChild: botao }, i) => {
        botao.classList.toggle('passada', i < atual);
        if (i === atual) botao.setAttribute('aria-current', 'step');
        else botao.removeAttribute('aria-current');
      });
      desligar(anterior, atual === 0);
      desligar(proxima, atual === vida.paradas.length - 1);
      if (!dados.evento && document.activeElement === evento) proxima.focus({ preventScroll: true });
      evento.hidden = !dados.evento;
    },

    fechar() {
      painel.hidden = true;
    },
  };
}
