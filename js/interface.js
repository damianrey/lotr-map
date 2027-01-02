// Interface: avisos, seletor de era, eventos, nomes dos lugares, botões da câmera e cores de cada tema.

import * as THREE from 'three';
import { fecharComEsc, ornamento } from './comum.js';
import { idiomaAtual, t } from './idioma.js';

// O resto do mapa pede estas partes comuns por aqui.
export { esconderAviso, fecharComEsc, ligarLinks, mostrarAviso } from './comum.js';

const TEMAS = {
  claro: {
    // Fim de tarde.
    fundo: '#cdd6d8',
    marRaso: '#3d8f92',
    marFundo: '#123f58',
    destaque: '#b0412a',
    haloRota: '#fbf3dc',
    rosa: '#eaf3fa',
    rosaBrilho: '#cfeaff',
    sol: { cor: '#ffdcae', forca: 5.2 },
    ceu: { alto: '#b9d3ee', baixo: '#6b6047', forca: 1.7 },
    nomes: {
      texto: '#ffffff',
      serra: '#fff3e0',
      mata: '#f0ffe2',
      agua: '#eafaff',
      escolhido: '#ffd987',
      halo: 'rgb(22 32 34 / 78%)',
      haloAgua: 'rgb(10 50 72 / 78%)',
    },
  },
  escuro: {
    // Noite de luar.
    fundo: '#131d28',
    noite: 1, // acende janelas e fogueiras das construções
    marRaso: '#3d8f92',
    marFundo: '#123f58',
    destaque: '#e8747e',
    haloRota: '#1b1611',
    rosa: '#eaf3fa',
    rosaBrilho: '#cfeaff',
    sol: { cor: '#b9cbea', forca: 3.7 },
    ceu: { alto: '#86a2cb', baixo: '#3f4046', forca: 1.8 },
    nomes: {
      texto: '#f7edd2',
      serra: '#f3d6b2',
      mata: '#d3e8b9',
      agua: '#d2ebe4',
      escolhido: '#ffd987',
      halo: 'rgb(27 22 17 / 86%)',
      haloAgua: 'rgb(16 38 48 / 86%)',
    },
  },
};

/** Chama fn com as cores do tema agora e a cada mudança de preferência do sistema. */
export function acompanharTema(fn) {
  const escuro = matchMedia('(prefers-color-scheme: dark)');
  const aplicar = () => fn(escuro.matches ? TEMAS.escuro : TEMAS.claro);
  escuro.addEventListener('change', aplicar);
  aplicar();
}

export function ligarControles(camera) {
  const acoes = {
    aproximar: () => camera.zoom(0.62),
    afastar: () => camera.zoom(1 / 0.62),
    'mapa-todo': () => camera.mapaTodo(),
  };
  const controles = document.getElementById('controles');
  controles.addEventListener('click', (evento) => {
    acoes[evento.target.closest('button')?.dataset.acao]?.();
  });
  controles.hidden = false;

  // Botões de movimento, para quem não pode arrastar nem usar o teclado.
  const ajuda = document.getElementById('ajuda');
  document.getElementById('passos').addEventListener('click', (evento) => {
    const passo = evento.target.closest('button')?.dataset.passo;
    if (!passo) return;
    const [eixo, sentido] = passo.split(' ');
    camera.passo({ [eixo]: Number(sentido) });
  });
  fecharComEsc(ajuda);
  ajuda.hidden = false;
}

/** Liga a caixa "Criaturas", que lembra a escolha na próxima visita. */
export function ligarCriaturas(ligar) {
  const CHAVE = 'mapa-das-eras-criaturas';
  const caixa = document.getElementById('criaturas');
  try {
    caixa.checked = localStorage.getItem(CHAVE) !== 'nao';
  } catch {
    caixa.checked = true; // navegador com armazenamento bloqueado
  }
  ligar(caixa.checked);
  caixa.addEventListener('change', () => {
    ligar(caixa.checked);
    try {
      localStorage.setItem(CHAVE, caixa.checked ? 'sim' : 'nao');
    } catch {
      // Sem armazenamento, a escolha vale só para esta visita.
    }
  });
  caixa.parentElement.hidden = false;
}

/** Liga o botão "Som". A página sempre abre em silêncio, então a escolha não é lembrada. */
export function ligarSom(som) {
  if (!som.disponivel) return;
  const botao = document.getElementById('som');
  botao.addEventListener('click', () => {
    const ligar = botao.getAttribute('aria-pressed') !== 'true';
    botao.setAttribute('aria-pressed', ligar);
    som.ligar(ligar);
  });
  botao.hidden = false;
}

/* ---------- lista de lugares para leitores de tela ---------- */

const GRUPOS = [
  ['Regiões', ['regiao', 'ilha']],
  ['Cidades e fortalezas', ['cidade', 'fortaleza']],
  ['Montanhas', ['serra', 'pico']],
  ['Florestas', ['mata']],
  ['Mares, lagos e rios', ['mar', 'agua']],
  ['Outros pontos', ['marco']],
];

/** Os nomes do mapa são desenhados; esta lista diz a mesma coisa a quem não os vê. */
export function listarLugares(lugares, era, criaturas = []) {
  const daEra = lugares.filter((lugar) => lugar.eras.includes(era));
  const lista = document.getElementById('lugares-lista');
  lista.replaceChildren();
  const grupos = GRUPOS.map(([titulo, tipos]) => [
    titulo,
    daEra
      .filter((lugar) => tipos.includes(lugar.tipo))
      .map((lugar) => (lugar.nomes?.[era] ?? lugar.nome) + (lugar.ruinas?.includes(era) ? ` (${t('em ruínas')})` : ''))
      .sort((a, b) => a.localeCompare(b, idiomaAtual())),
  ]);
  grupos.push(['Criaturas', criaturas]);
  for (const [titulo, nomes] of grupos) {
    if (!nomes.length) continue;
    const termo = document.createElement('dt');
    const definicao = document.createElement('dd');
    termo.textContent = t(titulo);
    definicao.textContent = nomes.join(', ');
    lista.append(termo, definicao);
  }
}

/* ---------- seletor de era ---------- */

export function ligarEras(eraInicial, aoMudar) {
  const eras = document.getElementById('eras');
  const nomeRecolhido = document.getElementById('recolher-era');
  const marcar = (era) => {
    document.body.dataset.era = era; // a cor da interface, no CSS
    const opcao = eras.querySelector(`input[value="${era}"]`);
    opcao.checked = true;
    nomeRecolhido.textContent = opcao.parentElement.querySelector('.longo').textContent;
  };
  marcar(eraInicial);
  eras.addEventListener('change', (evento) => aoMudar(Number(evento.target.value)));
  eras.hidden = false;
  return { marcar };
}

/**
 * No celular em pé, a aba sobre a linha do tempo a recolhe e mostra de novo. A escolha vale também na próxima visita.
 * Devolve { comPainel }: com um evento ou uma ficha na tela, ela se recolhe sozinha e, ao fechar, volta como estava.
 */
export function ligarRecolher() {
  const CHAVE = 'mapa-das-eras-recolhida';
  const botao = document.getElementById('recolher');
  let escolha = false;
  let painel = false;
  const recolher = (recolhida) => {
    botao.parentElement.classList.toggle('recolhido', recolhida);
    botao.setAttribute('aria-expanded', !recolhida);
  };
  try {
    escolha = localStorage.getItem(CHAVE) === 'sim';
  } catch {
    // Navegador com armazenamento bloqueado: começa aberta.
  }
  recolher(escolha);
  botao.addEventListener('click', () => {
    const recolhida = botao.getAttribute('aria-expanded') === 'true';
    recolher(recolhida);
    if (painel) return; // vale só enquanto o painel estiver aberto
    escolha = recolhida;
    try {
      localStorage.setItem(CHAVE, recolhida ? 'sim' : 'nao');
    } catch {
      // Sem armazenamento, a escolha vale só para esta visita.
    }
  });
  botao.hidden = false;
  return {
    comPainel(aberto) {
      if (aberto === painel) return;
      painel = aberto;
      recolher(painel || escolha);
    },
  };
}

/* ---------- eventos: lista e reprodutor ---------- */

const ENTRE_ESTRELAS = 0.055; // distância mínima entre duas estrelas da barra, em parte do comprimento
const PASSO_TECLADO = 2; // segundos por toque nas setas da barra

const relogio = (segundos) => {
  const s = Math.floor(segundos);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Liga o painel de reprodução ao motor. `aoTrocar` recebe o evento aberto, ou null ao fechar. `aoFecharPelaPessoa`
 * é chamada depois do × do painel e devolve true se já cuidou do foco.
 * Devolve { abrir }.
 */
export function ligarPainelDoEvento(reprodutor, aoTrocar, aoFecharPelaPessoa) {
  const id = (nome) => document.getElementById(nome);
  const painel = id('reprodutor');
  const texto = id('evento-texto');
  const tocar = id('evento-tocar');
  const barra = id('evento-barra');
  const tempo = id('evento-tempo');
  const seguir = id('evento-seguir');
  const marcos = id('evento-marcos');
  const data = id('evento-data');
  const viajantes = id('evento-viajantes');
  const dias = [id('evento-dia-anterior'), id('evento-dia-seguinte')];
  let aberto = null;
  let legenda = null;

  function abrir(evento, tocarJa) {
    reprodutor.fechar();
    aoTrocar(evento);
    reprodutor.abrir(evento, tocarJa);
  }

  function montarPainel(evento) {
    id('evento-titulo').textContent = evento.titulo;
    const { diario } = evento;
    data.textContent = evento.data;
    barra.max = evento.duracao;
    // Com calendário, o painel mostra a data, os viajantes e os botões de dia no lugar do texto da etapa.
    painel.classList.toggle('com-viajantes', Boolean(diario));
    texto.hidden = Boolean(diario);
    viajantes.hidden = !diario;
    for (const botao of dias) botao.hidden = !diario;
    viajantes.replaceChildren(...(evento.viajantes ?? []).map(criarViajante));
    // Estrelas na barra: o começo de cada etapa ou de cada mês.
    const inicios = diario
      ? diario.meses.map(diario.tempoDe)
      : evento.etapas.filter((etapa) => etapa.texto).map(({ inicio }) => inicio);
    const visiveis = [];
    for (const inicio of inicios) {
      // Muito perto da anterior, a estrela ficaria por cima dela.
      if (visiveis.length && inicio - visiveis.at(-1) < ENTRE_ESTRELAS * evento.duracao) continue;
      visiveis.push(inicio);
    }
    marcos.replaceChildren(
      ...visiveis.map((inicio) => {
        const marco = document.createElement('i');
        marco.style.setProperty('--em', inicio / evento.duracao);
        marco.dataset.inicio = inicio;
        marco.append(ornamento('estrela'));
        return marco;
      }),
    );
    legenda = null;
  }

  function criarViajante({ nome, cor }, i) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.style.setProperty('--cor', cor);
    const titulo = document.createElement('strong');
    titulo.textContent = nome;
    const relato = document.createElement('span');
    const linha = document.createElement('span');
    linha.append(titulo, relato);
    botao.append(linha);
    botao.addEventListener('click', () => reprodutor.acompanharViajante(i));
    return botao;
  }

  function escreverDia({ evento: { diario }, tempo: segundo, tocando, seguindo, relatos, alvo }) {
    const dia = diario.diaEm(segundo);
    const nome = diario.nomeDe(dia);
    // Tocando, os dias passam depressa demais para o leitor de tela contar cada um.
    viajantes.setAttribute('aria-live', tocando ? 'off' : 'polite');
    if (data.textContent !== nome) data.textContent = nome;
    relatos.forEach(({ texto: novo }, i) => {
      const botao = viajantes.children[i];
      const relato = botao.firstChild.lastChild;
      if (relato.textContent !== novo) relato.textContent = novo;
      const seguido = String(seguindo && alvo === i);
      if (botao.getAttribute('aria-pressed') !== seguido) botao.setAttribute('aria-pressed', seguido);
    });
    return { curto: t('Dia {n} de {total}', { n: diario.numeroEm(dia) + 1, total: diario.total }), longo: nome };
  }

  function escreverLegenda(evento, etapa) {
    const nova = etapa ?? evento;
    if (legenda === nova) return; // reescrever faria o leitor de tela repetir o texto
    legenda = nova;
    texto.replaceChildren();
    if (etapa?.data) {
      const data = document.createElement('strong');
      data.textContent = etapa.data;
      texto.append(data, ' ');
    }
    texto.append(etapa ? etapa.texto : evento.descricao);
  }

  reprodutor.aoMudar = (estado) => {
    const evento = estado?.evento ?? null;
    if (evento !== aberto) {
      aberto = evento;
      painel.hidden = !evento;
      if (evento) montarPainel(evento);
    }
    if (!evento) {
      aoTrocar(null);
      return;
    }
    if (!evento.diario) escreverLegenda(evento, estado.etapa);
    const rotulo = t(estado.tocando ? 'Pausar' : 'Reproduzir');
    if (tocar.getAttribute('aria-label') !== rotulo) tocar.setAttribute('aria-label', rotulo);
    tocar.classList.toggle('tocando', estado.tocando);
    barra.value = estado.tempo;
    barra.parentElement.style.setProperty('--em', estado.tempo / evento.duracao);
    for (const marco of marcos.children) marco.classList.toggle('passado', Number(marco.dataset.inicio) <= estado.tempo);
    const { curto, longo } = evento.diario
      ? escreverDia(estado)
      : { curto: `${relogio(estado.tempo)} / ${relogio(evento.duracao)}`, longo: t('{n} de {total}', { n: relogio(estado.tempo), total: relogio(evento.duracao) }) };
    if (tempo.textContent !== curto) {
      tempo.textContent = curto;
      barra.setAttribute('aria-valuetext', longo);
    }
    seguir.setAttribute('aria-pressed', estado.seguindo && estado.alvo === null);
  };

  tocar.addEventListener('click', () => reprodutor.alternar());
  // A lista de personagens abre embaixo: rola até ela quando o painel não tem altura.
  const personagens = id('personagens');
  personagens.addEventListener('toggle', () => personagens.open && personagens.scrollIntoView({ block: 'nearest' }));
  barra.addEventListener('input', () => reprodutor.irPara(Number(barra.value)));
  barra.addEventListener('keydown', (evento) => {
    const sentido = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[evento.key];
    if (!sentido) return;
    evento.preventDefault();
    if (aberto.diario) reprodutor.mudarDia(sentido);
    else reprodutor.irPara(Number(barra.value) + sentido * PASSO_TECLADO);
  });
  dias.forEach((botao, i) => botao.addEventListener('click', () => reprodutor.mudarDia(i ? 1 : -1)));
  seguir.addEventListener('click', () => reprodutor.acompanhar(seguir.getAttribute('aria-pressed') !== 'true'));
  id('evento-fechar').addEventListener('click', () => {
    reprodutor.fechar();
    if (!aoFecharPelaPessoa()) document.querySelector('#eventos summary').focus({ preventScroll: true });
  });

  // Espaço reproduz e pausa, exceto onde a tecla já tem outra função.
  document.addEventListener('keydown', (evento) => {
    if (evento.code !== 'Space' || !aberto || evento.target.closest('button, summary, input:not([type="range"])')) return;
    evento.preventDefault();
    if (!evento.repeat) reprodutor.alternar();
  });

  return { abrir };
}

/* ---------- traço entre a ficha e o lugar ---------- */

const INCLINACAO_DO_TRACO = 0.45; // quanto o trecho inclinado anda de lado para cada pixel de altura

/**
 * O traço que sai do lugar e chega à ficha, na altura do título. `medir` guarda onde a ficha está, ou null quando ela
 * não fica ao lado do mapa; `ligar` recebe o ponto do lugar na tela, a cada quadro, ou null.
 */
export function criarLigacao() {
  const desenho = document.getElementById('ligacao');
  const [traco, ponta] = desenho.children;
  let chegada = null;
  let anterior = '';
  return {
    medir(painel) {
      if (!painel) {
        chegada = null;
        return;
      }
      const titulo = painel.querySelector('h2').getBoundingClientRect();
      chegada = { x: Math.min(titulo.left - 12, painel.getBoundingClientRect().left), y: titulo.top + Math.min(titulo.height, 40) / 2 };
    },

    ligar(ponto) {
      const livre = chegada && ponto && ponto.x < chegada.x - 24;
      const { x, y } = livre ? ponto : {};
      const cotovelo = livre && Math.min(x + Math.abs(y - chegada.y) * INCLINACAO_DO_TRACO, chegada.x - 16);
      const novo = livre ? `M${x.toFixed(1)} ${y.toFixed(1)}L${cotovelo.toFixed(1)} ${chegada.y}H${chegada.x}` : '';
      if (novo === anterior) return;
      anterior = novo;
      desenho.toggleAttribute('hidden', !novo);
      if (!novo) return;
      traco.setAttribute('d', novo);
      ponta.setAttribute('cx', x);
      ponta.setAttribute('cy', y);
    },
  };
}

/* ---------- nomes dos lugares ---------- */

export const nomeNaEra = (lugar, era) => lugar.nomes?.[era] ?? lugar.nome;

const LETRA = '"Palatino Linotype", Palatino, "Book Antiqua", "URW Palladio L", serif';

// corpo: tamanho em pixels para importância 1, 2 e 3.
// marca: desenho no ponto exato; sem marca, o nome fica centrado sobre a área.
const TIPOS = {
  regiao: { corpo: [18, 14, 12.5], caixaAlta: true, espaco: 0.2, cor: 'texto', halo: 'halo' },
  mar: { corpo: [22, 17, 14], estilo: 'italic', espaco: 0.08, cor: 'agua', halo: 'haloAgua' },
  agua: { corpo: [15, 13.5, 13], estilo: 'italic', cor: 'agua', halo: 'haloAgua' },
  serra: { corpo: [15, 13.5, 13], estilo: 'italic', espaco: 0.06, cor: 'serra', halo: 'halo' },
  mata: { corpo: [15.5, 14, 13], estilo: 'italic', cor: 'mata', halo: 'halo' },
  ilha: { corpo: [15, 14, 13], estilo: 'italic', cor: 'texto', halo: 'halo', marca: 'nenhuma' },
  cidade: { corpo: [16, 14.5, 13.5], cor: 'texto', halo: 'halo', marca: 'circulo' },
  fortaleza: { corpo: [16, 14.5, 13.5], cor: 'texto', halo: 'halo', marca: 'quadrado' },
  pico: { corpo: [16, 14.5, 13.5], cor: 'serra', halo: 'halo', marca: 'triangulo' },
  marco: { corpo: [15, 14, 13], cor: 'texto', halo: 'halo', marca: 'losango' },
};

// Distância da câmera (unidades da cena) até a qual cada importância aparece.
const ALCANCE = { 1: Infinity, 2: 215, 3: 105 };
const DESLIZE = 9; // quanto o nome de uma área pode sair do lugar (unidades da cena)
const RAIO_MARCA = 3.6;
const SURGIR = 0.2; // segundos

const cruza = (a, b, folga) =>
  a.x0 - folga < b.x1 && a.x1 + folga > b.x0 && a.y0 - folga < b.y1 && a.y1 + folga > b.y0;

// Um tipo desconhecido deixa só aquele lugar sem nome.
function comTipo(lugar) {
  if (Object.hasOwn(TIPOS, lugar.tipo)) return true;
  console.error(`lugares.json, "${lugar.id}": tipo desconhecido: ${lugar.tipo}`);
  return false;
}

/**
 * Escreve os nomes em um canvas 2D sobre o mapa.
 * A cada quadro, os lugares são visitados do mais ao menos importante, e um nome
 * só é escrito se couber sem tocar nos que já estão na tela nem na interface.
 */
export function criarNomes(tela, lugares, terreno, construcoes, camera, movimentoReduzido) {
  lugares = lugares.filter(comTipo);
  const ctx = tela.getContext('2d');
  const vetor = new THREE.Vector3();
  const topo = new THREE.Vector3();
  const { x: cx, y: cy } = terreno.centro;
  let largura = 0;
  let altura = 0;
  let densidade = 1;
  let cores = null;
  let obstaculos = [];
  let etiquetas = [];
  let destacados = new Set(); // lugares do evento ou da ficha
  let eraAtual = null;
  let antigos = new Set(); // lugares com o nome da era anterior
  let apelidos = {}; // nomes que os lugares têm na época do evento, por id
  let escolhido = null; // id do lugar da ficha aberta
  let numeros = null; // Map do lugar para os números das paradas de uma vida
  let daEpoca = {}; // nomes de lugares no momento dos reinos mostrado, por id
  let deAntes = new Set(); // lugares que, nesse momento, ainda têm o nome da era anterior
  let reinantes = new Set(); // ids dos reinos com cor no mapa: os nomes deles vêm logo depois dos destacados
  let naTela = []; // etiquetas escritas no último quadro
  let cabem = new Set(); // etiquetas de lugares à vista no último quadro, mesmo sem nome escrito
  const ladosMarcas = new Map(); // lado em que cada marca de evento teve o nome escrito
  let ultimo = 0;

  const fonte = (tipo, corpo) => `${tipo.estilo ?? 'normal'} ${corpo}px ${LETRA}`;

  function medir(etiqueta) {
    const { tipo, lugar } = etiqueta;
    const corpo = tipo.corpo[lugar.importancia - 1] * (largura < 600 ? 0.88 : 1);
    etiqueta.fonte = fonte(tipo, corpo);
    etiqueta.espaco = `${(tipo.espaco ?? 0) * corpo}px`;
    ctx.font = etiqueta.fonte;
    ctx.letterSpacing = etiqueta.espaco;
    etiqueta.largura = ctx.measureText(etiqueta.texto).width;
    etiqueta.altura = corpo * 1.12;
  }

  // Posições possíveis do nome em relação ao ponto (x, y) da tela, em ordem de preferência.
  function caixa(etiqueta, lado, x, y) {
    const { largura: l, altura: a } = etiqueta;
    const { maquete } = etiqueta;
    const vao = maquete ? maquete.meia + 3 : RAIO_MARCA + 4;
    const acima = maquete ? maquete.topo + 4 : vao;
    const abaixo = maquete ? maquete.pe + 3 : vao;
    const cantos = {
      centro: [x - l / 2, y - a / 2],
      direita: [x + vao, y - a / 2],
      esquerda: [x - vao - l, y - a / 2],
      acima: [x - l / 2, y - acima - a],
      abaixo: [x - l / 2, y + abaixo],
      // Áreas podem deslizar um pouco para dar lugar a uma cidade.
      'pouco acima': [x - l / 2, y - a * 1.9],
      'pouco abaixo': [x - l / 2, y + a * 0.9],
    };
    const [x0, y0] = cantos[lado];
    return { x0, y0, x1: x0 + l, y1: y0 + a };
  }

  // O relevo esconde o ponto quando passa acima da linha entre ele e a câmera.
  function encoberto(ponto) {
    const olho = camera.position;
    const { limites } = terreno;
    const passos = 18;
    for (let i = 1; i < passos; i++) {
      const t = (i / passos) ** 2; // mais amostras perto do ponto
      const y = ponto.y + (olho.y - ponto.y) * t;
      if (y > 15) return false; // acima do pico mais alto
      const mx = (ponto.x + (olho.x - ponto.x) * t) * 10 + cx;
      const my = (ponto.z + (olho.z - ponto.z) * t) * 10 + cy;
      if (mx < limites.oeste || mx > limites.leste || my < limites.norte || my > limites.sul) return false;
      if (terreno.alturaEm(mx, my) > y + 0.6) return true;
    }
    return false;
  }

  function projetar(etiqueta) {
    const { lugar } = etiqueta;
    etiqueta.maquete = null;
    if (construcoes.ausente(lugar.id)) return false;
    const medida = construcoes.medidaDe(lugar.id);
    const ponto = medida ? medida.ponto : etiqueta.ponto;
    const solo = terreno.alturaEm(lugar.x, lugar.y);
    // O nome de uma terra submersa espera que ela se erga.
    if ((terreno.emTransicao() || terreno.alagado()) && solo <= 0 && lugar.tipo !== 'mar' && lugar.tipo !== 'agua') return false;
    if (terreno.perdido(lugar.x, lugar.y) || terreno.veuEm(lugar.x, lugar.y) > 0.4) return false;
    if (!medida) ponto.y = solo + 0.15;
    const distancia = camera.position.distanceTo(ponto);
    vetor.copy(ponto).project(camera);
    if (vetor.z > 1 || Math.abs(vetor.x) > 1.1 || Math.abs(vetor.y) > 1.1) return false;
    etiqueta.x = ((vetor.x + 1) / 2) * largura;
    etiqueta.y = ((1 - vetor.y) / 2) * altura;
    // Pixels por unidade da cena, naquela distância.
    etiqueta.escala = altura / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distancia);
    if (medida) {
      // Quanto a maquete ocupa acima e abaixo do seu centro, conforme a inclinação da câmera.
      const alto = (camera.position.y - ponto.y) / distancia;
      const { meia } = medida;
      etiqueta.maquete = { meia, topo: medida.altura * Math.sqrt(1 - alto * alto) + meia * alto * 0.4, pe: meia * alto };
    }
    if (distancia > ALCANCE[lugar.importancia] && !destacados.has(lugar.id) && !reinantes.has(lugar.id)) return false;
    // O nome de uma área não aponta um lugar exato: o da escolhida aparece mesmo por cima do relevo.
    if (!medida) return (lugar.id === escolhido && !etiqueta.tipo.marca) || !encoberto(ponto);
    // Basta o alto da construção estar à vista.
    topo.copy(ponto).y += medida.alto * 0.7;
    return !encoberto(topo);
  }

  // Onde está o desenho da maquete na tela.
  const corpoDaMaquete = ({ x, y, maquete: { meia, topo: alto, pe } }) => ({
    x0: x - meia * 0.85, x1: x + meia * 0.85, y0: y - alto, y1: y + pe * 0.8,
  });

  // `maquetes`: etiquetas com maquete na tela, mesmo que o nome delas não apareça.
  function acomodar(etiqueta, ocupadas, maquetes) {
    const { tipo, x, y, maquete } = etiqueta;
    let lados = ['centro'];
    if (maquete) lados = ['abaixo', 'direita', 'esquerda', 'acima'];
    else if (tipo.marca) lados = ['direita', 'esquerda', 'acima', 'abaixo'];
    // Com o mapa pequeno, deslizar levaria o nome para cima de outra terra; no mar aberto não há esse risco.
    if (!tipo.marca && (tipo === TIPOS.mar || etiqueta.altura * 1.4 <= DESLIZE * etiqueta.escala)) {
      lados.push('pouco acima', 'pouco abaixo');
    }
    // Quem já está na tela mantém o lugar e precisa de menos folga: evita que os nomes pisquem.
    const preferido = etiqueta.lado ?? (maquete ? null : etiqueta.lugar.lado);
    if (lados.includes(preferido)) lados.unshift(...lados.splice(lados.indexOf(preferido), 1));
    const marca = tipo.marca && {
      x0: x - RAIO_MARCA, x1: x + RAIO_MARCA, y0: y - RAIO_MARCA, y1: y + RAIO_MARCA,
    };
    if (marca && ocupadas.some((o) => cruza(marca, o, 0))) return false;
    // Sobre a maquete de outro lugar, o nome a rotularia errado. Só áreas e lugares principais ou do evento podem, em último caso.
    const podeCobrir = !tipo.marca || etiqueta.lugar.importancia === 1 || destacados.has(etiqueta.lugar.id);
    let achado = null;
    for (const lado of lados) {
      const c = caixa(etiqueta, lado, x, y);
      if (c.x0 < 4 || c.y0 < 4 || c.x1 > largura - 4 || c.y1 > altura - 4) continue;
      const mantem = etiqueta.lado === lado;
      if (ocupadas.some((o) => cruza(c, o, mantem ? 2 : 6))) continue;
      const cobre = maquetes.some((m) => m !== etiqueta && cruza(c, m.corpo, mantem ? 0 : 4));
      if (!cobre || (podeCobrir && !achado)) achado = { lado, c };
      if (!cobre) break;
    }
    if (!achado) return false;
    etiqueta.lado = achado.lado;
    etiqueta.caixa = achado.c;
    ocupadas.push(achado.c);
    if (!maquete) etiqueta.corpo = marca;
    if (etiqueta.corpo) ocupadas.push(etiqueta.corpo);
    return true;
  }

  function desenharMarca({ tipo, x, y, ruina }) {
    const r = RAIO_MARCA;
    ctx.beginPath();
    if (tipo.marca === 'circulo') ctx.arc(x, y, r, 0, Math.PI * 2);
    else if (tipo.marca === 'quadrado') ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    else if (tipo.marca === 'triangulo') {
      ctx.moveTo(x, y - r * 1.2);
      ctx.lineTo(x + r * 1.1, y + r * 0.8);
      ctx.lineTo(x - r * 1.1, y + r * 0.8);
      ctx.closePath();
    } else if (tipo.marca === 'losango') {
      ctx.moveTo(x, y - r * 1.15);
      ctx.lineTo(x + r * 1.15, y);
      ctx.lineTo(x, y + r * 1.15);
      ctx.lineTo(x - r * 1.15, y);
      ctx.closePath();
    } else return;
    ctx.lineWidth = 4;
    ctx.strokeStyle = cores[tipo.halo];
    ctx.stroke();
    ctx.fillStyle = ruina ? cores.halo : cores[tipo.cor]; // ruína: marca vazada
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = cores[tipo.cor];
    ctx.stroke();
  }

  // Uma sombra larga e leve por baixo do halo: o nome se lê sobre neve, rocha ou mata.
  // Traçar letras é caro no celular; cada contorno é desenhado uma vez e depois só copiado.
  const contornos = new Map();
  const FOLGA = 6;
  const MAXIMO_CONTORNOS = 400;

  function contornoDe(texto, cor) {
    const chave = [texto, ctx.font, ctx.letterSpacing, cor, densidade].join('|');
    let contorno = contornos.get(chave);
    if (contorno) return contorno;
    if (contornos.size >= MAXIMO_CONTORNOS) contornos.clear();
    const medida = ctx.measureText(texto);
    const esquerda = Math.max(0, medida.actualBoundingBoxLeft) + FOLGA;
    const acima = Math.max(0, medida.actualBoundingBoxAscent) + FOLGA;
    const l = esquerda + Math.max(medida.width, medida.actualBoundingBoxRight) + FOLGA;
    const a = acima + Math.max(0, medida.actualBoundingBoxDescent) + FOLGA;
    const folha = document.createElement('canvas');
    folha.width = Math.ceil(l * densidade);
    folha.height = Math.ceil(a * densidade);
    const pena = folha.getContext('2d');
    pena.scale(densidade, densidade);
    pena.font = ctx.font;
    pena.letterSpacing = ctx.letterSpacing;
    pena.textBaseline = 'middle';
    pena.lineJoin = 'round';
    pena.strokeStyle = cor;
    for (const [grossura, forca] of [[9, 0.28], [3.6, 1]]) {
      pena.globalAlpha = forca;
      pena.lineWidth = grossura;
      pena.strokeText(texto, esquerda, acima);
    }
    contorno = { folha, esquerda, acima, l: folha.width / densidade, a: folha.height / densidade };
    contornos.set(chave, contorno);
    return contorno;
  }

  function contornar(texto, x, y, cor) {
    const { folha, esquerda, acima, l, a } = contornoDe(texto, cor);
    ctx.drawImage(folha, x - esquerda, y - acima, l, a);
  }

  function escrever(etiqueta) {
    const { tipo, caixa: c } = etiqueta;
    ctx.globalAlpha = etiqueta.opacidade;
    if (tipo.marca && !etiqueta.maquete) desenharMarca(etiqueta);
    ctx.font = etiqueta.fonte;
    ctx.letterSpacing = etiqueta.espaco;
    contornar(etiqueta.texto, c.x0, (c.y0 + c.y1) / 2, cores[tipo.halo]);
    ctx.fillStyle = etiqueta.lugar.id === escolhido ? cores.escolhido : cores[tipo.cor];
    ctx.fillText(etiqueta.texto, c.x0, (c.y0 + c.y1) / 2);
  }

  // Nomes de exércitos, navios e criaturas, junto da bandeira ou da figura.
  function acomodarMarcas(marcas, ocupadas) {
    const corpo = largura < 600 ? 12.5 : 14;
    ctx.font = `bold ${corpo}px ${LETRA}`;
    ctx.letterSpacing = '0px';
    const escritas = [];
    for (const { id, texto, opacidade = 1, ponto, x0, y0, x1, y1 } of marcas) {
      if (!texto || (ponto && encoberto(ponto))) continue;
      const l = ctx.measureText(texto).width;
      const a = corpo * 1.12;
      const meio = (x0 + x1) / 2;
      const cantos = {
        direita: [x1 + 4, (y0 + y1 - a) / 2],
        esquerda: [x0 - 4 - l, (y0 + y1 - a) / 2],
        acima: [meio - l / 2, y0 - 3 - a],
        abaixo: [meio - l / 2, y1 + (ponto ? 3 : 22)], // as bandeiras têm a tropa embaixo
      };
      const anterior = ladosMarcas.get(id);
      const lados = Object.keys(cantos);
      if (anterior) lados.unshift(...lados.splice(lados.indexOf(anterior), 1));
      ladosMarcas.delete(id);
      for (const lado of lados) {
        const [x, y] = cantos[lado];
        const c = { x0: x, y0: y, x1: x + l, y1: y + a };
        if (c.x0 < 4 || c.y0 < 4 || c.x1 > largura - 4 || c.y1 > altura - 4) continue;
        if (ocupadas.some((o) => cruza(c, o, lado === anterior ? 0 : 3))) continue;
        ladosMarcas.set(id, lado);
        ocupadas.push(c);
        escritas.push({ texto, opacidade, fonte: ctx.font, x, y: y + a / 2 });
        break;
      }
    }
    return escritas;
  }

  // Durante um evento, um lugar pode ter o nome da era anterior ou outro, só daquela época.
  function textoDe(lugar, tipo) {
    const nome = apelidos[lugar.id] ?? daEpoca[lugar.id] ?? nomeNaEra(lugar, antigos.has(lugar.id) || deAntes.has(lugar.id) ? eraAtual - 1 : eraAtual);
    const escrito = tipo.caixaAlta ? nome.toLocaleUpperCase(idiomaAtual()) : nome;
    const paradas = numeros?.get(lugar.id);
    return paradas ? `${escrito} (${new Intl.ListFormat(idiomaAtual()).format(paradas.map(String))})` : escrito;
  }

  function reescrever() {
    for (const etiqueta of etiquetas) {
      etiqueta.texto = textoDe(etiqueta.lugar, etiqueta.tipo);
      medir(etiqueta);
    }
  }

  // Lugares do evento primeiro, depois por importância. Dentro da mesma importância,
  // pontos exatos vêm antes das áreas, que podem deslizar.
  function ordenar() {
    const peso = ({ lugar }) => (lugar.id === escolhido ? -1 : destacados.has(lugar.id) ? 0 : reinantes.has(lugar.id) ? 0.5 : lugar.importancia);
    etiquetas.sort((a, b) => peso(a) - peso(b) || !a.tipo.marca - !b.tipo.marca);
  }

  function criarEtiqueta(lugar) {
    const tipo = TIPOS[lugar.tipo];
    return {
      lugar,
      tipo,
      texto: textoDe(lugar, tipo),
      ruina: lugar.ruinas?.includes(eraAtual),
      ponto: terreno.paraCena(lugar.x, lugar.y),
      opacidade: 0,
      lado: null,
    };
  }

  return {
    definirEra(era) {
      eraAtual = era;
      reinantes.clear();
      daEpoca = {};
      deAntes = new Set();
      etiquetas = lugares.filter((lugar) => lugar.eras.includes(era)).map(criarEtiqueta);
      ordenar();
      etiquetas.forEach(medir);
    },

    /**
     * Escreve o nome dos reinos com cor no mapa, e os nomes da época ("nomes" e "antigas") no lugar dos de hoje.
     * Os que não são um lugar trazem em "nomeEm" a posição, ou o id do lugar que já os nomeia.
     */
    definirReinos(reinos, { nomes = {}, antigas = [] } = {}) {
      daEpoca = nomes;
      deAntes = new Set(antigas);
      const novas = reinos
        .filter(({ nomeEm }) => Array.isArray(nomeEm))
        .map(({ id, nome, nomeEm: [x, y] }) => criarEtiqueta({ id: `reino-${id}`, nome, x, y, tipo: 'regiao', importancia: 1, semFicha: true }));
      etiquetas = [...etiquetas.filter(({ lugar }) => !lugar.semFicha), ...novas];
      reescrever();
      reinantes = new Set([...reinos.filter(({ nomeEm }) => !Array.isArray(nomeEm)).map(({ id, nomeEm }) => nomeEm ?? id), ...novas.map(({ lugar }) => lugar.id)]);
      ordenar();
    },

    /**
     * Lugar cujo nome, marca ou maquete está no ponto (x, y) da tela, ou undefined.
     * Com `semNome`, valem também as maquetes à vista cujo nome não coube.
     */
    lugarEm(x, y, semNome = false) {
      const dentro = (c, folga) => c && x > c.x0 - folga && x < c.x1 + folga && y > c.y0 - folga && y < c.y1 + folga;
      const alcanca = (folga) => (e) => dentro(e.caixa, folga) || dentro(e.corpo, folga);
      const mudas = semNome ? [...cabem].filter(({ maquete }) => maquete) : [];
      const achado = (naTela.find(alcanca(0)) ?? mudas.find(({ corpo }) => dentro(corpo, 0)) ?? naTela.find(alcanca(9)))?.lugar;
      return achado?.semFicha ? undefined : achado;
    },

    /** Ponto da tela em que está um lugar: a construção, a marca ou o nome da área. null se ele não estiver à vista. */
    pontoDe(id) {
      const etiqueta = etiquetas.find(({ lugar }) => lugar.id === id);
      if (!etiqueta || !cabem.has(etiqueta)) return null;
      const { tipo, maquete, corpo, caixa: nome, x, y } = etiqueta;
      if (maquete) return { x: (corpo.x0 + corpo.x1) / 2, y: (corpo.y0 + corpo.y1) / 2 };
      if (tipo.marca && tipo.marca !== 'nenhuma') return { x, y };
      return naTela.includes(etiqueta) ? { x: (nome.x0 + nome.x1) / 2, y: nome.y0 - 2 } : null;
    },

    /** Dá prioridade aos lugares dados, em qualquer zoom. O da ficha aberta também muda de cor. */
    destacar(ids = [], daFicha = null) {
      destacados = new Set(ids);
      escolhido = daFicha;
      ladosMarcas.clear();
      ordenar();
    },

    /** Usa os nomes da época do evento ("nomes" e "antigas"), ou os da era, sem evento. */
    definirEpoca({ nomes = {}, antigas = [] } = {}) {
      apelidos = nomes;
      antigos = new Set(antigas);
      reescrever();
    },

    /** Escreve, junto do nome, os números das paradas de uma vida: "Menegroth (2 e 6)". null tira todos. */
    numerar(novos) {
      numeros = novos;
      reescrever();
    },

    definirCores(novas) {
      cores = novas;
    },

    /** Áreas da interface em que nenhum nome deve ser escrito. */
    definirObstaculos(elementos) {
      obstaculos = elementos
        // Um menu fechado ainda tem medidas, mas não ocupa a tela.
        .filter((e) => !e.parentElement.closest('details:not([open])'))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width)
        .map((r) => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }));
    },

    redimensionar(novaLargura, novaAltura) {
      largura = novaLargura;
      altura = novaAltura;
      densidade = Math.min(devicePixelRatio, 2);
      tela.width = Math.round(largura * densidade);
      tela.height = Math.round(altura * densidade);
      etiquetas.forEach(medir);
    },

    /**
     * Redesenha os nomes, desviando das `marcas`. Os nomes das `criaturas` só entram
     * onde sobrar espaço, para os lugares não saírem da frente delas. true enquanto
     * algum ainda estiver surgindo.
     */
    desenhar(agora, marcas, criaturas = []) {
      const dt = Math.min((agora - ultimo) / 1000, 0.05);
      ultimo = agora;
      ctx.setTransform(densidade, 0, 0, densidade, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, largura, altura);
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      const ocupadas = [...obstaculos, ...marcas];
      const visiveis = [];
      let escritas = null;
      // Todos são projetados antes: um nome precisa saber onde estão também as maquetes menos importantes.
      cabem = new Set(etiquetas.filter(projetar));
      const maquetes = etiquetas.filter((etiqueta) => etiqueta.maquete);
      for (const etiqueta of maquetes) etiqueta.corpo = corpoDaMaquete(etiqueta);
      for (const etiqueta of etiquetas) {
        // Ordem de prioridade: lugares do evento, quem se move por eles, demais lugares.
        if (!escritas && !destacados.has(etiqueta.lugar.id)) escritas = acomodarMarcas(marcas, ocupadas);
        if (cabem.has(etiqueta) && acomodar(etiqueta, ocupadas, maquetes)) {
          visiveis.push(etiqueta);
        } else {
          etiqueta.opacidade = 0;
          etiqueta.lado = null;
        }
      }
      escritas = [...(escritas ?? acomodarMarcas(marcas, ocupadas)), ...acomodarMarcas(criaturas, ocupadas)];
      naTela = [...visiveis];
      let surgindo = false;
      // Do menos ao mais importante: os halos nunca cobrem um nome principal.
      for (const etiqueta of visiveis.reverse()) {
        etiqueta.opacidade = movimentoReduzido.matches ? 1 : Math.min(1, etiqueta.opacidade + dt / SURGIR);
        if (etiqueta.opacidade < 1) surgindo = true;
        escrever(etiqueta);
      }
      for (const { texto, opacidade, fonte: letra, x, y } of escritas) {
        ctx.globalAlpha = opacidade;
        ctx.font = letra;
        ctx.letterSpacing = '0px';
        contornar(texto, x, y, cores.halo);
        ctx.fillStyle = cores.texto;
        ctx.fillText(texto, x, y);
      }
      return surgindo;
    },
  };
}
