// O botão "Reinos" e o painel deles: em que momento ou em que ano se está, quem havia e como passar a outro.
// As fronteiras vêm de js/reinos.js, e o que muda de um ano a outro, de js/ano.js.

import { elemento, NOMES_DAS_ERAS } from './comum.js';
import { t } from './idioma.js';
import { criarReguaDoAno } from './regua-do-ano.js';

const ESPERA = 160; // milissegundos: o mapa acompanha a régua quando ela para, e não a cada ano no caminho
// Onde a linha do tempo continua à vista com o painel aberto, a régua do ano fica nela; nas outras telas, no painel. Como no CSS.
const NA_LINHA = matchMedia('(min-width: 72rem), (min-width: 52rem) and (min-height: 43.01rem)');
// Dois anos podem ter as mesmas cores ou o mesmo mapa: aí, nada é refeito.
const iguais = (a, b, chave) => a === b || Boolean(a?.[chave] && a[chave] === b?.[chave]);

const PARTE_PEQUENA = 0.4; // se os reinos ocupam menos que isto da largura do mapa, a câmera chega perto deles

/**
 * Liga o botão e o painel. `largura` diz quantas milhas o mapa da era tem. `aoLigar` é chamada antes de o painel abrir, para os outros saírem da frente, e `aoMudar`,
 * quando muda o que o endereço guarda. `aoVestir` recebe o momento ou o ano que o mapa deve mostrar, ou null: nele, a terra e os lugares também mudam.
 * `aoVerEvento` recebe o id de um evento perto do ano.
 * Devolve { momento, receber, abrir, abrirAno, desligar, atualizar }.
 */
export function ligarReinos({ tinta, nomes, camera, movimentoReduzido, aoLigar, aoMudar, aoVestir, aoVerEvento, largura }) {
  const id = (nome) => document.getElementById(`reinos-${nome}`);
  const painel = document.getElementById('painel-reinos');
  const botao = document.getElementById('reinos');
  const [titulo, conta, relato, momento, data, lista, eventos, pontos, anterior, proximo, escolha, campo, recuar, avancar, lugarDaRegua] = [
    'titulo', 'conta', 'relato', 'momento', 'data', 'lista', 'eventos', 'pontos', 'anterior', 'proximo', 'ano', 'campo', 'recuar', 'avancar', 'regua',
  ].map(id);
  const rodape = document.getElementById('rodape');
  const copiar = painel.querySelector('.copiar');
  const regua = criarReguaDoAno(irAoAno);
  let momentos = []; // os de todas as eras; chegam depois, e até lá o botão não aparece
  let anos = null; // de js/ano.js
  let ano = null; // ano escolhido, ou null em uma era que só tem momentos
  let noAno = null; // o que o mapa mostra dele; vem um pouco depois, quando a régua para
  let espera = 0;
  let ligado = false;
  let daEra = []; // momentos da era mostrada
  let era = null;
  let atual = 0;
  let vestido = null; // momento que a terra e os lugares mostram
  let noMapa = null; // momento com as cores no mapa
  let escrito = null; // momento escrito no painel
  let deUmaParte = false; // a câmera chegou perto dos reinos de uma era
  let focar = false; // o painel foi pedido agora: o leitor de tela vai para o título

  function criarLinha({ nome, cor, limites, aproximada, contornos, fronteiraDe, governo }) {
    const ver = elemento('button');
    ver.type = 'button';
    const amostra = elemento('span');
    amostra.className = 'reinos-cor';
    amostra.style.setProperty('--cor', cor);
    const textos = elemento('span');
    const avisos = [limites, fronteiraDe && t('Fronteira de {ano}', { ano: fronteiraDe }), aproximada && t('Fronteira aproximada')].filter(Boolean);
    const extensao = elemento(governo ? 'p' : 'span', `${avisos.join('. ')}.`);
    textos.append(elemento('strong', nome), ...(governo ? [] : [' ', extensao]));
    ver.append(amostra, textos);
    ver.addEventListener('click', () => camera.enquadrar(contornos[0].pontos.map(([x, y]) => ({ x, y }))));
    const item = elemento('li');
    item.append(ver);
    if (governo) item.append(escreverGoverno(governo), extensao);
    return item;
  }

  function ligarPessoa({ pessoa, nome }) {
    const lang = new URLSearchParams(location.search).get('lang');
    const link = elemento('a', nome);
    link.href = `arvore.html?${new URLSearchParams({ p: pessoa, ...(lang && { lang }) })}`;
    return link;
  }

  const DESDE = { rei: 'rei desde {ano}', rainha: 'rainha desde {ano}', regente: 'regente desde {ano}', 'regente-do-rei': 'regente do rei desde {ano}', usurpador: 'usurpador desde {ano}' };

  /** "Araphor, rei desde 1409" ou, no ano da troca, "Arveleg I; depois Araphor". */
  function escreverGoverno({ emFila, aoLado, semNome, deReis }) {
    const linha = elemento('p');
    linha.className = 'reinos-governo';
    if (semNome) linha.textContent = t('Governante sem nome nos livros');
    else if (!emFila.length) linha.textContent = t(deReis ? 'Sem rei' : 'Sem senhor');
    const comTitulo = (quem) => [ligarPessoa(quem), ...(quem.de && !quem.semData && DESDE[quem.papel] ? [`, ${t(DESDE[quem.papel], { ano: quem.de })}`] : [])];
    if (emFila.length === 1) linha.append(...comTitulo(emFila[0]));
    else emFila.forEach((quem, i) => linha.append(...(i ? [`; ${t('depois')} `] : []), ligarPessoa(quem)));
    for (const quem of aoLado) linha.append(emFila.length ? '; ' : '', ...comTitulo(quem));
    return linha;
  }

  function escreverEventos({ doAno, eventos: perto }) {
    eventos.hidden = !perto.length;
    eventos.replaceChildren(`${t(doAno ? 'Neste ano' : 'Evento mais próximo')}: `);
    perto.forEach((evento, i) => {
      const ver = elemento('button', evento.titulo);
      ver.type = 'button';
      ver.addEventListener('click', () => aoVerEvento(evento.id));
      eventos.append(...(i ? [', '] : []), ver, ...(doAno ? [] : [`, ${evento.data}`]));
    });
  }

  function escrever(novo) {
    if (iguais(novo, escrito, 'texto')) return;
    const outraEra = novo.era !== escrito?.era;
    escrito = novo;
    const nomeDaEra = t(NOMES_DAS_ERAS[novo.era]);
    conta.textContent = novo.ano ? nomeDaEra : t('Momento {n} de {total}', { n: atual + 1, total: daEra.length });
    momento.textContent = novo.titulo ?? '';
    momento.hidden = !novo.titulo;
    data.textContent = novo.ano ? '' : `${nomeDaEra}, ${novo.data}`;
    if (novo.ano) escreverEventos(novo.perto);
    else eventos.hidden = true;
    if (lista.contains(document.activeElement)) titulo.focus({ preventScroll: true }); // o reino focado vai sair
    lista.replaceChildren(...novo.reinos.map(criarLinha));
    if (outraEra || !novo.ano) relato.scrollTop = relato.parentElement.scrollTop = 0; // de um ano a outro, a lista quase não muda
    [...pontos.children].forEach(({ firstChild: ponto }, i) => {
      if (i === atual) ponto.setAttribute('aria-current', 'step');
      else ponto.removeAttribute('aria-current');
    });
    marcarPontas();
  }

  /** Nas pontas, o botão sem uso continua com o foco: o teclado não volta ao começo da página. */
  function marcarPontas() {
    anterior.setAttribute('aria-disabled', !vizinho(-1));
    proximo.setAttribute('aria-disabled', !vizinho(1));
  }

  /** O momento antes ou depois deste ou, em um ano qualquer, antes ou depois dele. */
  function vizinho(sentido) {
    if (ano === null) return daEra[atual + sentido];
    return sentido < 0 ? daEra.findLast((m) => m.ano < ano) : daEra.find((m) => m.ano > ano);
  }

  function passar(sentido) {
    const destino = vizinho(sentido);
    if (destino && ano !== null) irAoAno(destino.ano);
    else if (destino) irPara(atual + sentido);
  }

  function irAoAno(novo, jaParou = true) {
    clearTimeout(espera);
    ano = anos.em(era, novo).ano;
    regua.mostrar(ano);
    campo.value = ano;
    const [primeiro, ultimo] = anos.extremos(era);
    recuar.setAttribute('aria-disabled', ano === primeiro);
    avancar.setAttribute('aria-disabled', ano === ultimo);
    marcarPontas();
    const mostrar = () => {
      if (noAno?.era === era && noAno.ano === ano) return;
      noAno = anos.em(era, ano);
      if (ligado) aoMudar();
    };
    if (jaParou) mostrar();
    else espera = setTimeout(mostrar, ESPERA);
  }

  /** A régua fica onde cabe, e só com os reinos à vista. */
  function porRegua(aVista) {
    const naLinha = NA_LINHA.matches;
    const casa = naLinha ? rodape.querySelector(`.era[data-era="${era}"]`) : lugarDaRegua;
    const mostrar = aVista && ano !== null;
    if (mostrar && regua.elemento.parentElement !== casa) casa.append(regua.elemento);
    regua.elemento.hidden = !mostrar;
    rodape.classList.toggle('com-anos', mostrar && naLinha);
  }

  function irPara(i) {
    const novo = Math.min(daEra.length - 1, Math.max(0, i));
    if (novo === atual) return;
    atual = novo;
    aoMudar();
  }

  const mostrado = () => (ano === null ? daEra[atual] : noAno) ?? null;
  const pontosDe = (momento) => momento.reinos.flatMap(({ contornos }) => contornos.flatMap(({ pontos: volta }) => volta.map(([x, y]) => ({ x, y }))));

  // Em Beleriand, os reinos ficam miúdos no mapa todo. Onde se escolhe o ano, contam os de todos os momentos: a régua não os tira da vista.
  function chegarPerto() {
    const todos = ano === null ? pontosDe(mostrado()) : daEra.flatMap((m) => pontosDe(anos.em(era, m.ano)));
    const xs = todos.map(({ x }) => x);
    const perto = Math.max(...xs) - Math.min(...xs) < PARTE_PEQUENA * largura();
    if (perto) camera.enquadrar(todos);
    else if (deUmaParte) camera.mapaTodo();
    deUmaParte = perto;
  }

  function mostrarEra(nova) {
    era = nova;
    daEra = momentos.filter((m) => m.era === nova);
    atual = 0;
    clearTimeout(espera);
    const extremos = anos?.extremos(nova);
    ano = noAno = null;
    if (extremos) {
      regua.montar({ extremos, ...anos.marcas(nova), era: t(NOMES_DAS_ERAS[nova]) });
      irAoAno(daEra[0].ano);
    }
    escolha.hidden = lugarDaRegua.hidden = !extremos;
    pontos.hidden = Boolean(extremos);
    copiar.setAttribute('aria-label', t(extremos ? 'Copiar link do ano' : 'Copiar link do momento'));
    botao.hidden = !daEra.length;
    if (ligado) aoMudar();
    pontos.replaceChildren(
      ...daEra.map((m, i) => {
        const ponto = elemento('button');
        ponto.type = 'button';
        ponto.setAttribute('aria-label', t('Momento {n}: {titulo}', { n: i + 1, titulo: `${m.titulo}, ${m.data}` }));
        ponto.addEventListener('click', () => irPara(i));
        const item = elemento('li');
        item.append(ponto);
        return item;
      }),
    );
  }

  function desligar() {
    if (!ligado) return;
    ligado = false;
    aoMudar();
  }

  function desligarPeloPainel() {
    desligar();
    botao.focus({ preventScroll: true });
  }

  const api = {
    /** O momento ou o ano mostrado, ou null com os reinos desligados. */
    get momento() {
      return ligado ? mostrado() : null;
    },

    receber(novos, osAnos, eraMostrada) {
      momentos = novos;
      anos = osAnos;
      mostrarEra(eraMostrada);
    },

    /** Liga os reinos em um ano da era mostrada. Devolve false se ela só tem momentos. */
    abrirAno(pedido) {
      if (ano === null) return false;
      irAoAno(pedido);
      return api.abrir();
    },

    /** Liga os reinos, no momento dado ou no último visto desta era. Devolve false se ele não é da era mostrada. */
    abrir(pedido) {
      const qual = pedido === undefined ? atual : daEra.findIndex((m) => m.id === pedido);
      if (!daEra[qual]) return false;
      aoLigar();
      ligado = focar = true;
      atual = qual;
      if (ano !== null && pedido !== undefined) irAoAno(daEra[qual].ano);
      chegarPerto();
      aoMudar();
      return true;
    },

    desligar,

    /**
     * Acompanha o que está aberto. Chamar a cada quadro. Devolve true se o mapa precisa ser redesenhado.
     * `coberto`: um evento ou uma vida tira as cores. `cedido`: outro painel toma o lugar deste, e as cores ficam.
     */
    atualizar(dt, { eraMostrada, emTransicao, coberto, cedido }) {
      if (eraMostrada !== era) {
        mostrarEra(eraMostrada);
        if (!coberto && api.momento) chegarPerto();
      }
      const pedido = coberto ? null : api.momento;
      const trocou = !iguais(pedido, vestido, 'mapa');
      if (trocou) aoVestir(pedido);
      vestido = pedido;
      const pintar = emTransicao() ? null : pedido; // as cores esperam a terra se erguer
      const outrasCores = !iguais(pintar, noMapa, 'cores');
      const mudou = outrasCores || !iguais(pintar, noMapa, 'mapa');
      if (outrasCores) tinta.mostrar(pintar?.reinos ?? [], !movimentoReduzido.matches);
      if (mudou) nomes.definirReinos(pintar?.reinos ?? [], pintar ?? undefined);
      noMapa = pintar;
      porRegua(Boolean(pedido && !cedido));
      const aberto = Boolean(pedido) && !cedido;
      if (aberto) escrever(pedido);
      if (painel.hidden === aberto) painel.hidden = !aberto;
      if (aberto && focar) titulo.focus({ preventScroll: true });
      focar = false;
      const ligadoAgora = String(Boolean(pedido));
      if (botao.getAttribute('aria-pressed') !== ligadoAgora) botao.setAttribute('aria-pressed', ligadoAgora);
      return tinta.atualizar(dt) || mudou || trocou;
    },
  };

  botao.addEventListener('click', () => {
    // Com um evento ou uma vida por cima, as cores não estão à vista: o botão as traz de volta.
    if (botao.getAttribute('aria-pressed') === 'true') desligar();
    else api.abrir();
  });
  anterior.addEventListener('click', () => passar(-1));
  proximo.addEventListener('click', () => passar(1));
  recuar.addEventListener('click', () => irAoAno(ano - 1));
  avancar.addEventListener('click', () => irAoAno(ano + 1));
  campo.addEventListener('focus', () => campo.select());
  const lerCampo = () => irAoAno(/^\s*\d+\s*$/.test(campo.value) ? Number(campo.value) : ano);
  campo.addEventListener('change', lerCampo);
  campo.addEventListener('keydown', ({ key }) => {
    if (key !== 'Enter') return;
    lerCampo();
    campo.select(); // o próximo ano digitado substitui este
  });
  id('fechar').addEventListener('click', desligarPeloPainel);
  painel.addEventListener('keydown', (tecla) => {
    const sentido = { ArrowLeft: -1, ArrowRight: 1 }[tecla.key];
    if (tecla.target.matches('input')) return; // no campo e na régua, as setas são deles
    if (!sentido || tecla.altKey || tecla.ctrlKey || tecla.metaKey) return; // Alt com seta é do navegador
    tecla.preventDefault();
    passar(sentido);
  });
  // Esc vale também com o foco no mapa. Com um menu aberto, fecha só o menu: por isso, antes de ele receber a tecla.
  document.addEventListener(
    'keydown',
    (tecla) => {
      if (tecla.key === 'Escape' && !painel.hidden && !document.querySelector('.hud details[open]')) desligarPeloPainel();
    },
    true,
  );
  return api;
}
