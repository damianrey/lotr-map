// Ponto de entrada: monta a cena e liga terreno, câmera e interface.

import * as THREE from 'three';
import { abrirPortas, acender } from './abertura.js';
import { criarAnos } from './ano.js';
import { conferirCriatura, criarCriaturas } from './criaturas.js';
import { prepararIdioma, t, traduzirDados, traduzirLugares } from './idioma.js';
import { criarTerreno, ERAS, respirar } from './terreno.js';
import { criarCamera } from './camera.js';
import { criarConstrucoes, sitiosDe } from './construcoes.js';
import { noite } from './materiais.js';
import { conferirEvento, criarReprodutor } from './animacoes.js';
import {
  acompanharTema,
  criarLigacao,
  criarNomes,
  esconderAviso,
  ligarControles,
  ligarCriaturas,
  ligarEras,
  ligarLinks,
  ligarPainelDoEvento,
  ligarRecolher,
  ligarSom,
  listarLugares,
  mostrarAviso,
} from './interface.js';
import { eraMaisProxima, ligarBusca, ligarFicha, NOMES_DAS_ERAS } from './busca.js';
import { guardarParaUsoSemInternet } from './comum.js';
import { criarSequencia, emOrdem, ligarLinha } from './linha.js';
import { escreverMedida, lerMedida } from './medida.js';
import { ligarReinos } from './painel-reinos.js';
import { ligarVidas } from './passeio.js';
import { criarPersonagens, criarPessoas } from './personagens.js';
import { ligarRegua } from './regua.js';
import { montarReinos } from './reinos.js';
import { criarSom } from './som.js';
import { prepararCalendario } from './viagens.js';
import { montarVidas } from './vidas.js';

const ERA_INICIAL = 3;
const RESPIRO = 10; // pixels entre o mapa e a interface
const ABERTURA_DA_ERA = 2.6; // segundos com o nome da era na tela, quando a sequência muda de era
const DURACAO_TROCA = 1.5; // segundos para uma terra afundar ou se erguer
const FALTOU_MAPA = 'Não foi possível baixar o mapa dessa era. Verifique a conexão e escolha a era de novo.';
const PAINEL_LATERAL = matchMedia('(min-width: 52rem), (max-height: 30rem) and (min-width: 36rem)'); // como no CSS

const proximoQuadro = () => new Promise((pronto) => requestAnimationFrame(pronto));

const TOQUE = { distancia: 7, tempo: 500 }; // pixels e milissegundos: até aí, é um toque; depois, é arrastar

// Distância da câmera ao visitar um lugar, conforme a importância. Lugares pequenos pedem uma vista de perto.
const DISTANCIAS = { regiao: [150, 115, 85], mar: [190, 170, 130], serra: [130, 105, 85], agua: [105, 85, 70], mata: [95, 85, 70] };
const distanciaDe = ({ tipo, importancia }) => (DISTANCIAS[tipo] ?? [52, 48, 44])[importancia - 1];

// O endereço guarda a era e, se houver, o evento, a vida, a medida, o lugar ou os reinos abertos, para o link poder ser compartilhado:
// ?era=3, ?era=1&lugar=gondolin, ?era=2&evento=queda-de-numenor, ?era=3&vida=bilbo&parada=4,
// ?era=3&medir=edoras,minas-tirith, ?era=1&reinos=cerco-de-angband, ?era=3&ano=1437.
function lerEndereco(lugares, eventos) {
  const pedido = new URLSearchParams(location.search);
  const era = ERAS.find((e) => String(e) === pedido.get('era')) ?? ERA_INICIAL;
  const evento = eventos.find(({ id }) => id === pedido.get('evento'));
  if (evento) return { era: ERAS.includes(evento.era) ? evento.era : era, evento };
  // As vidas são baixadas depois: só então se sabe se esta existe.
  if (pedido.has('vida')) return { era, vida: pedido.get('vida'), parada: Number(pedido.get('parada') ?? 1) - 1 };
  if (pedido.has('medir')) {
    const { pontos, erro } = lerMedida(pedido.get('medir'), { lugares: new Map(lugares.map((lugar) => [lugar.id, lugar])), era });
    if (erro) console.warn(`A medida do endereço tem um erro: ${erro}.`);
    return { era, pontos };
  }
  const lugar = lugares.find(({ id }) => id === pedido.get('lugar'));
  if (lugar) return { era: eraMaisProxima(lugar, era), lugar };
  if (/^\d+$/.test(pedido.get('ano'))) return { era, ano: Number(pedido.get('ano')) };
  return { era, reinos: pedido.get('reinos') };
}

async function carregarJson(caminho) {
  const resposta = await fetch(caminho);
  if (!resposta.ok) throw new Error(`${caminho}: erro ${resposta.status}`);
  return resposta.json();
}

function criarRenderizador() {
  const renderizador = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderizador.toneMapping = THREE.ACESFilmicToneMapping; // luz de fotografia: o sol forte não estoura as cores
  renderizador.toneMappingExposure = 1.12;
  renderizador.shadowMap.enabled = true;
  renderizador.shadowMap.type = THREE.PCFShadowMap;
  renderizador.shadowMap.autoUpdate = false; // o relevo é estático: a sombra é calculada só quando muda
  return renderizador;
}

const LUZ = new THREE.Vector3(-172, 108, -112); // do noroeste, a convenção dos mapas com relevo sombreado
const REBATE = new THREE.Vector3(110, 90, 160); // luz fraca do céu do sul, que desenha as encostas em sombra

function criarLuzes() {
  const sol = new THREE.DirectionalLight();
  sol.castShadow = true;
  sol.shadow.bias = -0.0008;
  sol.shadow.normalBias = 0.35;
  sol.shadow.radius = 2.5;
  const ceu = new THREE.HemisphereLight();
  const rebate = new THREE.DirectionalLight();
  rebate.position.copy(REBATE);
  return { sol, ceu, rebate };
}

const NOITE = { sol: new THREE.Color('#8ea6dc'), ceu: new THREE.Color('#7f93c4'), fundo: new THREE.Color('#0c101c') };

// Luz do mapa: as cores do tema e, durante um evento, a escuridão que ele pede.
function criarAmbiente(cena, { sol, ceu, rebate }) {
  let cores = null;
  let escuridao = 0; // de 0 a 1
  function iluminar() {
    sol.color.set(cores.sol.cor).lerp(NOITE.sol, escuridao);
    sol.intensity = cores.sol.forca * (1 - 0.74 * escuridao);
    ceu.color.set(cores.ceu.alto).lerp(NOITE.ceu, escuridao);
    ceu.groundColor.set(cores.ceu.baixo);
    ceu.intensity = cores.ceu.forca * (1 - 0.45 * escuridao);
    rebate.color.copy(ceu.color);
    rebate.intensity = ceu.intensity * 0.7;
    cena.background.set(cores.fundo).lerp(NOITE.fundo, escuridao * 0.85);
    noite.value = Math.max(cores.noite ?? 0, escuridao);
  }
  cena.fog = new THREE.Fog(0);
  cena.fog.color = cena.background; // o longe se funde com o fundo
  return {
    // A névoa se afasta junto com a câmera: esmaece o horizonte, e não o que se está olhando.
    enevoar(distancia) {
      cena.fog.near = distancia * 1.05;
      cena.fog.far = distancia * 3.6 + 60;
    },
    get escuridao() {
      return escuridao;
    },
    definirCores(novas) {
      cores = novas;
      iluminar();
    },
    escurecer(valor) {
      if (valor === escuridao) return;
      escuridao = valor;
      iluminar();
    },
  };
}

// Cobre de sombra o mapa mostrado, com a mesma nitidez em todos os tamanhos. `base` são os limites do bloco principal.
function ajustarSombra(sol, terreno, base, tamanhoBase, tamanhoMaximo) {
  const { oeste, leste, norte, sul } = terreno.limites;
  // Tamanho do mapa visto do sol: atravessado e ao longo da luz.
  const medir = (l) => {
    const [largura, altura] = [l.leste - l.oeste, l.sul - l.norte];
    return [largura * -LUZ.z + altura * -LUZ.x, largura * -LUZ.x + altura * -LUZ.z];
  };
  const [x, y] = medir(terreno.limites).map((medida, i) => medida / medir(base)[i]);
  sol.target.position.copy(terreno.paraCena((oeste + leste) / 2, (norte + sul) / 2));
  sol.position.copy(sol.target.position).add(LUZ);
  const { shadow: sombra } = sol;
  Object.assign(sombra.camera, { left: -165 * x, right: 165 * x, top: 120 * y, bottom: -120 * y, near: 20, far: 460 });
  sombra.camera.updateProjectionMatrix();
  const [largura, altura] = [x, y].map((k) => Math.min(Math.round(tamanhoBase * k), tamanhoMaximo));
  if (sombra.mapSize.x === largura && sombra.mapSize.y === altura) return;
  sombra.mapSize.set(largura, altura);
  sombra.map?.dispose();
  sombra.map = null;
}

// Em aparelhos lentos, troca nitidez por fluidez: se os quadros demoram, desenha com menos pixels.
function vigiarRitmo(renderizador, aoMudar) {
  const QUADROS = 45;
  const LENTO = 1 / 26; // segundos por quadro; abaixo dos 30 por segundo de um celular em economia de energia
  let soma = 0;
  let quadros = 0;
  return (dt, desenhou) => {
    // Só vale medir quadros seguidos: depois de uma pausa, o intervalo não diz nada.
    if (!desenhou) soma = quadros = 0;
    else if (++quadros > 1) soma += dt;
    if (quadros <= QUADROS) return;
    const atual = renderizador.getPixelRatio();
    const menor = Math.max(0.75, atual * 0.75);
    if (soma / QUADROS > LENTO && menor < atual) {
      renderizador.setPixelRatio(menor);
      aoMudar();
    }
    soma = quadros = 0;
  };
}

async function iniciar() {
  await prepararIdioma(carregarJson); // os dados já vêm vindo, pedidos no index.html
  const aparelhoSimples = matchMedia('(pointer: coarse)').matches;

  let renderizador;
  try {
    renderizador = criarRenderizador();
  } catch {
    mostrarAviso(
      'Este mapa precisa de WebGL 2, que não está disponível aqui. Ative a aceleração de hardware ou use uma versão recente de Chrome, Edge, Firefox ou Safari.',
    );
    return;
  }

  const recipiente = document.getElementById('mapa');
  const tela = renderizador.domElement;
  tela.tabIndex = 0;
  tela.setAttribute('role', 'application');
  tela.setAttribute(
    'aria-label',
    t('Mapa 3D da Terra-média e de Aman. Setas movem, Q e E giram, R e F inclinam, mais e menos dão zoom, 0 mostra o mapa todo.'),
  );

  const [relevo, { lugares }, { eventos }, { criaturas: bestiario }] = await Promise.all([
    carregarJson('dados/relevo.json'),
    carregarJson('dados/lugares.json'),
    carregarJson('dados/eventos.json'),
    // Sem as criaturas, o mapa continua útil.
    carregarJson('dados/criaturas.json').catch((erro) => {
      console.error(erro);
      return { criaturas: [] };
    }),
  ]);
  acender(0.75);
  traduzirLugares(lugares);
  traduzirDados(eventos);
  traduzirDados(bestiario);
  // As fichas não atrasam a abertura do mapa; sem elas, a ficha mostra só o nome.
  const fichas = carregarJson('dados/fichas.json')
    .then((textos) => traduzirDados(textos, true))
    .catch((erro) => {
      console.error(erro);
      return {};
    });
  // Sem os reinos, só o botão deles não aparece. Sem os reinados, só falta quem governava.
  const dadosDosReinos = Promise.all([
    carregarJson('dados/reinos.json').then(traduzirDados),
    carregarJson('dados/reinados.json')
      .then(({ eras }) => traduzirDados(eras))
      .catch((erro) => console.error(erro)),
  ])
    .then(([dados, reinados]) => {
      const reinos = montarReinos(dados, relevo);
      const anos = criarAnos({ ...reinos, reinados, lugares, criaturas: bestiario, eventos });
      for (const { id, erro } of reinos.erros) console.error(`reinos.json, "${id}": ${erro}`);
      for (const { id, erro } of anos.erros) console.error(`reinados.json, "${id}": ${erro}`);
      return { momentos: reinos.momentos, anos };
    })
    .catch((erro) => {
      console.error(erro);
      return { momentos: [], anos: null };
    });
  const idsEventos = new Set(eventos.map((evento) => evento.id));
  const criaturasValidas = bestiario.filter((criatura) => {
    const erros = conferirCriatura(criatura, relevo.meta);
    if (erros.length) console.error(`criaturas.json, "${criatura.id}": ${erros.join('; ')}`);
    // Um evento desconhecido não impede a criatura de aparecer.
    const estranhos = [criatura.someEm ?? []].flat().filter((id) => id !== 'todos' && !idsEventos.has(id));
    if (estranhos.length) console.warn(`criaturas.json, "${criatura.id}": "someEm" cita eventos que não existem: ${estranhos.join(', ')}`);
    return !erros.length;
  });
  const terreno = await criarTerreno(relevo, {
    carregar: carregarJson,
    larguraCarta: aparelhoSimples || renderizador.capabilities.maxTextureSize < 8192 ? 2048 : 4096,
    sitios: sitiosDe(lugares),
    trilhas: criaturasValidas.filter((criatura) => criatura.clareira && criatura.pontos),
    simples: aparelhoSimples,
    anisotropia: Math.min(8, renderizador.capabilities.getMaxAnisotropy()),
  });
  acender(0.85);
  const pedido = lerEndereco(lugares, eventos);
  const inteira = await terreno.prepararEra(pedido.era);
  const era = inteira ? pedido.era : ERA_INICIAL; // a inicial não depende de blocos extras
  await respirar();
  terreno.definirEra(era);
  await respirar();

  const cena = new THREE.Scene();
  cena.background = new THREE.Color();
  const { sol, ceu, rebate } = criarLuzes();
  const ambiente = criarAmbiente(cena, { sol, ceu, rebate });
  cena.add(sol, sol.target, ceu, rebate, terreno.grupo);
  let mapaMostrado = null;
  const acompanharMapa = () => {
    mapaMostrado = terreno.limites;
    ajustarSombra(sol, terreno, relevo.meta.limites, aparelhoSimples ? 2048 : 4096, renderizador.capabilities.maxTextureSize);
  };
  acompanharMapa();

  const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
  const camera = criarCamera(tela, terreno, movimentoReduzido);
  const telaNomes = document.getElementById('nomes');
  recipiente.prepend(tela);
  const construcoes = criarConstrucoes(lugares, terreno, movimentoReduzido, aparelhoSimples);
  construcoes.definirEra(era);
  cena.add(construcoes.grupo);
  const nomes = criarNomes(telaNomes, lugares, terreno, construcoes, camera.camera, movimentoReduzido);
  nomes.definirEra(era);

  acender(0.9);
  await respirar();

  // Um evento com erro no JSON fica fora da lista, sem derrubar os outros.
  const ids = new Set(lugares.map((lugar) => lugar.id));
  eventos.forEach(prepararCalendario);
  const eventosValidos = emOrdem(eventos).filter((evento) => {
    const erros = conferirEvento(evento, terreno, ids);
    if (erros.length) console.error(`eventos.json, "${evento.id}": ${erros.join('; ')}`);
    return !erros.length;
  });
  // Compila os materiais de um objeto novo antes de ele ser visto, para não travar a animação.
  const preparar = (objeto) => renderizador.compile(objeto, camera.camera, cena);
  const criaturas = criarCriaturas(criaturasValidas, terreno, camera.camera, movimentoReduzido, preparar);
  criaturas.definirEra(era);
  cena.add(criaturas.grupo);
  const reprodutor = criarReprodutor({
    cena,
    terreno,
    construcoes,
    ambiente,
    camera,
    movimentoReduzido,
    preparar,
  });

  acender(0.95);
  await respirar();

  // O mapa muda de tamanho com a era.
  const conferirMapa = () => {
    if (terreno.limites === mapaMostrado) return;
    acompanharMapa();
    camera.ajustarAoMapa();
  };

  let precisaDesenhar = true;
  let vidaDeixada = null; // { vida, parada } de quem foi ver um evento no meio de uma vida
  const vidas = ligarVidas({
    cena,
    terreno,
    camera,
    nomes,
    lugares,
    distanciaDe,
    trocarEra: (nova, imediata) => trocarEra(nova, imediata),
    manterEra: () => manterEra(),
    aoMudar() {
      guardarEndereco();
      medirInterface();
    },
    aoVerEvento(vida, parada) {
      const { evento } = vida.paradas[parada];
      abrirEvento(eventosValidos.find(({ id }) => id === evento));
      vidaDeixada = { vida, parada };
    },
  });
  const regua = ligarRegua({
    cena,
    terreno,
    camera,
    nomes,
    aoMudar() {
      guardarEndereco();
      medirInterface();
    },
  });
  acompanharTema((cores) => {
    ambiente.definirCores(cores);
    terreno.definirCores(cores);
    nomes.definirCores(cores.nomes);
    reprodutor.definirCores(cores);
    vidas.definirCores(cores);
    regua.definirCores(cores);
    precisaDesenhar = true;
  });

  const [cabecalho, titulo, escolhas, rodape, painelEvento, painelFicha, painelVida, painelMedida, painelReinos, ajuda, menuEventos, menuBusca] = [
    'cabecalho',
    'titulo',
    'escolhas',
    'rodape',
    'reprodutor',
    'ficha',
    'vida',
    'medida',
    'painel-reinos',
    'ajuda',
    'eventos-menu',
    'busca-menu',
  ].map((id) => document.getElementById(id));
  const textoDaAjuda = ajuda.lastElementChild;
  const ligacao = criarLigacao();
  const linhaDoTempo = ligarRecolher();
  // Avisa a câmera e os nomes de quanto da tela a interface ocupa.
  const medirInterface = () => {
    const { clientWidth: largura, clientHeight: altura } = recipiente;
    if (!largura || !altura) return;
    // Em tela larga ou com o celular deitado, o evento ou a ficha fica à direita e o mapa usa o resto da largura.
    const painel = [painelEvento, painelFicha, painelVida, painelMedida, painelReinos].find((p) => !p.hidden);
    linhaDoTempo.comPainel(Boolean(painel));
    const aoLado = PAINEL_LATERAL.matches && painel;
    const base = (aoLado || !painel ? rodape : painel).getBoundingClientRect().top;
    camera.redimensionar(largura, altura, {
      topo: Math.min(cabecalho.getBoundingClientRect().bottom + RESPIRO, altura * 0.3),
      // O painel de baixo cobre mais da metade do celular. Em uma vida, uma medida ou nos reinos, os lugares têm de ficar acima dele.
      base: Math.min(altura - base + RESPIRO, altura * ([painelVida, painelMedida, painelReinos].includes(painel) && !aoLado ? 0.76 : painel && !aoLado ? 0.66 : 0.42)),
      direita: aoLado ? largura - painel.getBoundingClientRect().left + RESPIRO : 0,
    });
    nomes.definirObstaculos([titulo, escolhas, rodape, painelEvento, painelFicha, painelVida, painelMedida, painelReinos, textoDaAjuda, menuEventos, menuBusca]);
    ligacao.medir(aoLado && [painelFicha, painelVida].includes(painel) ? painel : null);
    precisaDesenhar = true;
  };

  // A interface aparece antes do primeiro enquadramento, que depende do tamanho dela.
  ligarControles(camera);
  let eraAtual = era;
  let eventoAberto = null;
  const guardarEndereco = () => {
    const partes = {};
    const idioma = new URLSearchParams(location.search).get('lang');
    if (idioma) partes.lang = idioma;
    partes.era = eraAtual;
    if (eventoAberto) partes.evento = eventoAberto.id;
    else if (vidas.vida) Object.assign(partes, { vida: vidas.vida.id, parada: vidas.parada + 1 });
    else if (regua.ativa) partes.medir = escreverMedida(regua.pontos);
    else if (ficha.lugar) partes.lugar = ficha.lugar.id;
    else if (reinos.momento?.ano) partes.ano = reinos.momento.ano;
    else if (reinos.momento) partes.reinos = reinos.momento.id;
    // Vírgula e dois-pontos valem como estão em um endereço, e assim a medida se lê.
    history.replaceState(null, '', `?${String(new URLSearchParams(partes)).replaceAll('%2C', ',').replaceAll('%3A', ':')}`);
  };
  const pessoas = criarPessoas(carregarJson);
  const mostrarPersonagens = criarPersonagens(pessoas);
  const ficha = ligarFicha({
    eventos: eventosValidos,
    fichas,
    mostrarPersonagens,
    aoAbrirEvento: abrirEvento,
    aoMedir: (lugar) => abrirRegua([{ x: lugar.x, y: lugar.y, lugar }]),
    aoFechar() {
      nomes.destacar();
      guardarEndereco();
      precisaDesenhar = true;
    },
  });
  const painelDoEvento = ligarPainelDoEvento(reprodutor, (evento) => {
    if (evento) {
      ficha.fechar();
      const personagens = document.getElementById('personagens');
      personagens.open = personagens.hidden = false;
      mostrarPersonagens(document.getElementById('evento-personagens'), { evento: evento.id });
    }
    if (evento) vestirMomento(null, evento.antigas); // o evento monta a própria época
    // A rota se apoia no relevo: se ele ainda estiver se movendo, vai direto ao fim.
    if (evento && terreno.emTransicao()) terreno.definirEra(evento.era);
    // Ao fechar, a terra que o evento afundou volta a se erguer.
    if (!evento && terreno.alagado()) terreno.definirEra(eraAtual, movimentoReduzido.matches ? 0 : DURACAO_TROCA);
    nomes.destacar(evento?.lugares);
    nomes.definirEpoca(evento ?? undefined);
    criaturas.definirEvento(evento?.id ?? null);
    eventoAberto = evento;
    linha.marcar(evento);
    if (evento) sequencia.acompanhar(evento);
    else if (!passando) sequencia.parar();
    guardarEndereco();
  }, voltarParaVida);
  const sequencia = criarSequencia(eventosValidos, reprodutor, abrirEvento);
  const linha = ligarLinha(eventosValidos, { aoEscolher: abrirEvento, aoAssistir: sequencia.comecar });
  linha.mostrarEra(era);
  listarLugares(lugares, era, criaturas.nomesDaEra(era));
  if (criaturasValidas.length) ligarCriaturas(criaturas.ligar);
  const som = criarSom(terreno, () => ({ vista: camera.vista, escuridao: ambiente.escuridao, momento: reprodutor.momento }));
  ligarSom(som);
  const reinos = ligarReinos({
    tinta: terreno.tinta,
    nomes,
    camera,
    movimentoReduzido,
    aoLigar() {
      desistir();
      manterEra();
      reprodutor.fechar();
      ficha.fechar();
      vidas.fechar();
      regua.fechar();
    },
    aoMudar: guardarEndereco,
    aoVestir: vestirMomento,
    aoVerEvento: (id) => abrirEvento(eventosValidos.find((evento) => evento.id === id)),
    largura() {
      const { oeste, leste } = terreno.limitesDaEra(eraAtual);
      return leste - oeste;
    },
  });
  // O momento dos reinos esconde o que ainda não existia, mostra como era o que depois mudou,
  // arruína o que já tinha caído e afunda o que o mar cobriu.
  let vestido = null;
  function vestirMomento(momento, antigas = momento?.antigas ?? []) {
    if (momento === vestido) return;
    for (const id of vestido?.ruinas ?? []) construcoes.arruinar(id, false);
    for (const id of vestido?.ausentes ?? []) construcoes.fundar(id, 1);
    construcoes.antecipar(antigas);
    criaturas.esconder(momento?.semCriaturas ?? []);
    for (const id of momento?.ruinas ?? []) construcoes.arruinar(id, true);
    for (const id of momento?.ausentes ?? []) construcoes.fundar(id, 0);
    vestido = momento;
    const submersas = momento?.submersas ?? [];
    if (String(submersas) === String(terreno.submersas)) return;
    terreno.definirEra(eraAtual, movimentoReduzido.matches ? 0 : DURACAO_TROCA, submersas);
  }
  const reinosProntos = dadosDosReinos.then(({ momentos, anos }) => reinos.receber(momentos, anos, eraAtual)); // o mapa abre sem esperar por eles
  let ultimoPedido = era;
  const escolhaDeEra = ligarEras(era, (nova) => {
    desistir();
    vidas.fechar();
    trocarEra(nova);
  });
  const busca = ligarBusca(lugares, eventosValidos, ({ lugar, evento, vida }) => {
    if (evento) abrirEvento(evento);
    else if (vida) abrirVida(vida);
    else if (regua.ativa) {
      regua.acrescentar({ x: lugar.x, y: lugar.y, lugar }, true);
      document.querySelector('#busca summary').focus({ preventScroll: true });
    } else visitarLugar(lugar);
  });
  busca.mostrarEra(era);
  ligarLinks();
  const lang = new URLSearchParams(location.search).get('lang');
  if (lang) document.getElementById('arvore').href = `arvore.html?lang=${lang}`;

  // Com `imediata`, o mapa já fica pronto para receber um evento ou uma visita.
  // Devolve false se a era não veio ou se outra foi escolhida no caminho.
  async function trocarEra(nova, imediata = false) {
    if (nova === eraAtual && nova === ultimoPedido) return true;
    ultimoPedido = nova;
    escolhaDeEra.marcar(nova);
    linha.esperar(true);
    const demora = setTimeout(() => ultimoPedido === nova && mostrarAviso('Desenhando o mapa…'), 300);
    const completa = await terreno.prepararEra(nova); // só demora na primeira vez, se a era usa um bloco ainda não carregado
    await renderizador.compileAsync(terreno.grupo, camera.camera, cena);
    clearTimeout(demora);
    if (ultimoPedido !== nova) return false;
    linha.esperar(false);
    esconderAviso();
    if (!completa) {
      ultimoPedido = eraAtual;
      escolhaDeEra.marcar(eraAtual);
      mostrarAviso(FALTOU_MAPA, 8);
      return false;
    }
    if (eraAtual === nova) return true;
    reprodutor.fechar();
    ficha.fechar();
    regua.fechar();
    eraAtual = nova;
    linha.mostrarEra(nova);
    busca.mostrarEra(nova);
    listarLugares(lugares, nova, criaturas.nomesDaEra(nova));
    camera.deixarTrecho(terreno.limitesDaEra(nova));
    terreno.definirEra(nova, imediata || movimentoReduzido.matches ? 0 : DURACAO_TROCA);
    if (imediata) conferirMapa();
    construcoes.definirEra(nova);
    criaturas.definirEra(nova);
    nomes.definirEra(nova);
    precisaDesenhar = true;
    guardarEndereco();
    return true;
  }

  // A era pedida que ainda não chegou não vem mais.
  function manterEra() {
    if (ultimoPedido === eraAtual) return;
    ultimoPedido = eraAtual;
    escolhaDeEra.marcar(eraAtual);
    linha.esperar(false);
    esconderAviso();
  }

  let passando = 0; // número da passagem para outro evento em andamento, ou 0
  let passagens = 0; // muda a cada escolha da pessoa

  // A pessoa fez outra coisa: o evento que ia abrir não abre mais, a sequência acaba e a vida deixada não volta.
  function desistir() {
    passando = 0;
    passagens++;
    vidaDeixada = null;
    sequencia.parar();
  }

  async function abrirEvento(evento) {
    vidaDeixada = null;
    vidas.fechar();
    regua.fechar();
    const esta = ++passagens;
    passando = esta;
    const focado = document.activeElement;
    const noPainel = painelEvento.contains(focado);
    const outraEra = sequencia.ativa && evento.era !== eraAtual;
    // Em sequência, a troca de era é mostrada no mapa todo antes do evento.
    let pronto = await trocarEra(evento.era, !outraEra);
    if (pronto && outraEra && passando === esta) {
      camera.mapaTodo();
      mostrarAviso(NOMES_DAS_ERAS[evento.era], ABERTURA_DA_ERA);
      const inicio = performance.now();
      while (terreno.emTransicao() || performance.now() - inicio < ABERTURA_DA_ERA * 1000) await proximoQuadro();
      pronto = eraAtual === evento.era;
    }
    if (passando !== esta) return;
    if (!pronto) {
      desistir();
      return;
    }
    painelDoEvento.abrir(evento, sequencia.ativa || undefined);
    passando = 0;
    // Quem usava o painel continua no mesmo botão; a sequência não tira o foco de outro lugar.
    const volta = noPainel && !focado.disabled && focado.checkVisibility() ? focado : document.getElementById('evento-tocar');
    if (noPainel || !sequencia.ativa || document.activeElement === document.body) volta.focus({ preventScroll: true });
  }

  function mostrarFicha(lugar, foco) {
    desistir();
    vidas.fechar();
    regua.fechar();
    manterEra();
    // Quem procura um lugar que falta neste momento quer vê-lo: os reinos saem.
    if (construcoes.ausente(lugar.id) || terreno.perdido(lugar.x, lugar.y) || terreno.veuEm(lugar.x, lugar.y)) reinos.desligar();
    ficha.abrir(lugar, eraAtual, foco);
    nomes.destacar([lugar.id], lugar.id);
    guardarEndereco();
    medirInterface(); // a câmera precisa saber onde a ficha ficou
  }

  async function visitarLugar(lugar) {
    desistir();
    vidas.fechar();
    if (!(await trocarEra(eraMaisProxima(lugar, eraAtual), true))) return;
    reprodutor.fechar();
    mostrarFicha(lugar, document.querySelector('#busca summary'));
    camera.visitar({ x: lugar.x, y: lugar.y, distancia: distanciaDe(lugar), giro: lugar.vista });
  }

  function abrirVida(vida, parada = 0, foco = true) {
    desistir();
    reprodutor.fechar();
    ficha.fechar();
    regua.fechar();
    vidas.abrir(vida, parada, foco);
  }

  function abrirRegua(pontos) {
    desistir();
    manterEra();
    ficha.fechar();
    regua.abrir(pontos, eraAtual);
  }

  // Fechar o evento que se abriu por uma vida volta à mesma parada.
  function voltarParaVida() {
    if (!vidaDeixada) return false;
    abrirVida(vidaDeixada.vida, vidaDeixada.parada);
    return true;
  }

  let vidasBaixadas = null;
  /** As vidas e as pessoas só são baixadas quando alguém usa a busca, a lista de eventos ou um link de vida. */
  function carregarVidas() {
    if (vidasBaixadas) return vidasBaixadas;
    busca.esperarVidas(true);
    vidasBaixadas = Promise.all([carregarJson('dados/vidas.json'), pessoas()])
      .then(([dados, gente]) => {
        const { vidas: prontas, erros } = montarVidas(traduzirDados(dados.vidas), {
          pessoas: new Map(gente.map((pessoa) => [pessoa.id, pessoa])),
          lugares: new Map(lugares.map((lugar) => [lugar.id, lugar])),
          eventos: new Set(eventosValidos.map(({ id }) => id)),
        });
        for (const { id, erros: dela } of erros) console.error(`vidas.json, "${id}": ${dela.join('; ')}`);
        busca.acrescentarVidas(prontas);
        if (prontas.length) linha.mostrarVidas(prontas, abrirVida);
        return prontas;
      })
      .catch((erro) => {
        console.error(erro);
        vidasBaixadas = null; // tenta de novo na próxima vez
        busca.esperarVidas(false);
        return [];
      });
    return vidasBaixadas;
  }
  for (const id of ['busca', 'eventos']) document.getElementById(id).addEventListener('toggle', carregarVidas);

  async function abrirVidaDoEndereco({ vida: id, parada }) {
    const esta = passagens;
    const vida = (await carregarVidas()).find((v) => v.id === id);
    if (!vida?.paradas[parada]) console.warn(`Não há a vida ou a parada do endereço: ${location.search}`);
    else if (esta === passagens && !eventoAberto && !ficha.lugar && !vidas.vida && !regua.ativa) abrirVida(vida, parada);
  }

  // Mexer no mapa interrompe o passeio automático.
  for (const tipo of ['pointerdown', 'wheel']) tela.addEventListener(tipo, vidas.pausar, { passive: true });
  tela.addEventListener('keydown', ({ code }) => {
    if (code !== 'Space') vidas.pausar(); // a barra de espaço já toca e pausa, em js/painel-vida.js
  });

  /* Tocar em um nome ou em uma construção abre a ficha. Com a régua, leva a linha até o ponto. Durante um evento, só mexe no mapa. */
  let toque = null;
  tela.addEventListener('pointerdown', (evento) => {
    // Um segundo dedo desfaz o toque: é pinça ou giro.
    toque = evento.isPrimary && evento.button === 0 ? { x: evento.offsetX, y: evento.offsetY, quando: evento.timeStamp } : null;
  });
  tela.addEventListener('pointerup', (evento) => {
    const inicio = toque;
    toque = null;
    if (!inicio || eventoAberto || evento.timeStamp - inicio.quando > TOQUE.tempo) return;
    if (Math.hypot(evento.offsetX - inicio.x, evento.offsetY - inicio.y) > TOQUE.distancia) return;
    const lugar = nomes.lugarEm(inicio.x, inicio.y, regua.ativa);
    if (regua.ativa) {
      if (lugar) regua.acrescentar({ x: lugar.x, y: lugar.y, lugar });
      else regua.marcarChao(inicio.x, inicio.y, recipiente.clientWidth, recipiente.clientHeight);
      return;
    }
    if (!lugar) return;
    mostrarFicha(lugar);
    // Só mexe na câmera se a ficha cobriu o lugar tocado.
    const { top, left, right } = painelFicha.getBoundingClientRect();
    if (inicio.y > top - RESPIRO && inicio.x > left - RESPIRO && inicio.x < right + RESPIRO) camera.visitar({ x: lugar.x, y: lugar.y });
  });
  tela.addEventListener('pointermove', (evento) => {
    if (evento.pointerType !== 'mouse' || evento.buttons) return;
    tela.classList.toggle('medindo', regua.ativa);
    tela.classList.toggle('sobre-lugar', !eventoAberto && Boolean(nomes.lugarEm(evento.offsetX, evento.offsetY, regua.ativa)));
  });

  let densidade = 0;
  const redimensionar = () => {
    const { clientWidth: largura, clientHeight: altura } = recipiente;
    if (!largura || !altura) return;
    // Muda com o zoom da página ou ao levar a janela para outro monitor.
    if (densidade !== devicePixelRatio) {
      densidade = devicePixelRatio;
      renderizador.setPixelRatio(Math.min(densidade, aparelhoSimples ? 1.75 : 2));
    }
    renderizador.setSize(largura, altura, false);
    nomes.redimensionar(largura, altura);
    medirInterface();
  };
  new ResizeObserver(redimensionar).observe(recipiente);
  const observadorPaineis = new ResizeObserver(medirInterface);
  for (const painel of [cabecalho, rodape, painelEvento, painelFicha, painelVida, painelMedida, painelReinos, textoDaAjuda, menuEventos, menuBusca]) observadorPaineis.observe(painel);
  for (const id of ['ajuda', 'eventos', 'busca']) document.getElementById(id).addEventListener('toggle', medirInterface);
  // Trocar de monitor pode mudar a densidade sem mudar o tamanho da janela.
  const vigiarDensidade = () =>
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => (redimensionar(), vigiarDensidade()), { once: true });
  vigiarDensidade();
  redimensionar();

  renderizador.shadowMap.needsUpdate = true;

  // Só redesenha quando algo muda: poupa bateria com o mapa parado.
  const conferirRitmo = vigiarRitmo(renderizador, () => {
    precisaDesenhar = true;
  });
  // Compila os shaders sem travar a página; as portas da abertura ficam fechadas até o fim.
  construcoes.atualizar(0); // cria as primeiras maquetes, para o material delas entrar na conta
  await renderizador.compileAsync(cena, camera.camera);
  const QUADROS_POR_SOMBRA = aparelhoSimples ? 3 : 2; // enquanto uma terra afunda, refazer a sombra a cada quadro pesa
  let sombraVelha = 0; // quadros desde que o relevo mudou sem a sombra acompanhar
  let nomesSurgindo = false;
  let marcas = [];
  let marcasCriaturas = [];
  let ultimo = performance.now();
  renderizador.setAnimationLoop(() => {
    const agora = performance.now();
    const dt = Math.min((agora - ultimo) / 1000, 0.1);
    ultimo = agora;
    const eventoMudou = reprodutor.atualizar(dt); // antes do terreno, que ele pode afundar
    if (!passando) sequencia.atualizar(dt);
    vidas.atualizar(dt);
    const relevoMudou = terreno.atualizar(dt);
    if (relevoMudou || sombraVelha) sombraVelha++;
    const refazerSombra = sombraVelha && (!relevoMudou || sombraVelha >= QUADROS_POR_SOMBRA);
    if (refazerSombra) {
      renderizador.shadowMap.needsUpdate = true;
      sombraVelha = 0;
    }
    conferirMapa();
    const obrasMudaram = construcoes.atualizar(dt);
    const cameraMudou = camera.atualizar(agora, dt);
    const criaturasMudaram = criaturas.atualizar(dt);
    const reinosMudaram = reinos.atualizar(dt, {
      eraMostrada: eraAtual,
      emTransicao: terreno.emTransicao,
      coberto: Boolean(eventoAberto || passando || vidas.vida),
      cedido: Boolean(ficha.lugar || regua.ativa),
    });
    som.atualizar(dt);
    const cenaMudou =
      cameraMudou || criaturasMudaram || reinosMudaram || relevoMudou || refazerSombra || eventoMudou || obrasMudaram || precisaDesenhar;
    precisaDesenhar = false;
    conferirRitmo(dt, cenaMudou);
    if (cenaMudou) {
      ambiente.enevoar(camera.vista.distancia);
      construcoes.ajustarTela(camera.camera, recipiente.clientHeight);
      marcas = reprodutor.ajustarTela(camera.camera, recipiente.clientWidth, recipiente.clientHeight);
      const pontosDaRegua = regua.ajustarTela(recipiente.clientWidth, recipiente.clientHeight, camera.vista.distancia);
      if (pontosDaRegua.length) marcas = [...marcas, ...pontosDaRegua];
      vidas.ajustarTela(recipiente.clientWidth, recipiente.clientHeight, camera.vista.distancia);
      marcasCriaturas = criaturas.ajustarTela(recipiente.clientWidth, recipiente.clientHeight);
      renderizador.render(cena, camera.camera);
    }
    if (!cameraMudou && !relevoMudou && !eventoMudou) criaturas.adiantar();
    if (cenaMudou || nomesSurgindo) {
      nomesSurgindo = nomes.desenhar(agora, marcas, marcasCriaturas);
      const ligado = ficha.lugar ?? vidas.lugar;
      ligacao.ligar(ligado ? nomes.pontoDe(ligado.id) : null);
    }
  });

  await abrirPortas(); // o evento ou o lugar do endereço começa com o mapa já à vista
  if (!inteira) setTimeout(() => mostrarAviso(FALTOU_MAPA, 8));
  else if (eventosValidos.includes(pedido.evento)) abrirEvento(pedido.evento);
  else if (pedido.vida) abrirVidaDoEndereco(pedido);
  else if (pedido.pontos) abrirRegua(pedido.pontos);
  else if (pedido.lugar) visitarLugar(pedido.lugar);
  else if (pedido.ano !== undefined) {
    reinosProntos.then(() => {
      if (!reinos.abrirAno(pedido.ano)) console.warn(`Nesta era, só há momentos prontos: ${location.search}`);
      else if (reinos.momento.ano !== pedido.ano) console.warn(`O ano do endereço está fora da era: ${location.search}`);
    });
  } else if (pedido.reinos) {
    reinosProntos.then(() => reinos.abrir(pedido.reinos) || console.warn(`Não há os reinos do endereço nesta era: ${location.search}`));
  }

  tela.addEventListener('webglcontextrestored', () => {
    renderizador.shadowMap.needsUpdate = true;
    precisaDesenhar = true;
  });

  esconderAviso();
}

iniciar()
  .catch((erro) => {
    console.error(erro);
    mostrarAviso('O mapa não carregou. Verifique a conexão e recarregue a página.');
  })
  .then(guardarParaUsoSemInternet);
