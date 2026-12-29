// Ponto de entrada: monta a cena e liga terreno, câmera e interface.

import * as THREE from 'three';
import { conferirCriatura, criarCriaturas } from './criaturas.js';
import { criarTerreno, ERAS, respirar } from './terreno.js';
import { criarCamera } from './camera.js';
import { criarConstrucoes, sitiosDe } from './construcoes.js';
import { conferirEvento, criarReprodutor } from './animacoes.js';
import {
  acompanharTema,
  criarNomes,
  esconderAviso,
  ligarControles,
  ligarCriaturas,
  ligarEras,
  ligarEventos,
  listarLugares,
  mostrarAviso,
} from './interface.js';

const ERA_INICIAL = 3;
const RESPIRO = 10; // pixels entre a moldura do mapa e a interface
const DURACAO_TROCA = 1.5; // segundos para uma terra afundar ou se erguer
const FALTOU_MAPA = 'Não foi possível baixar o mapa dessa era. Verifique a conexão e escolha a era de novo.';
const PAINEL_LATERAL = matchMedia('(max-height: 30rem) and (min-width: 36rem)'); // celular deitado, como no CSS

// O endereço guarda a era (?era=0, 1, 2 ou 3), para que o link possa ser compartilhado.
function lerEra() {
  const pedida = new URLSearchParams(location.search).get('era');
  return ERAS.find((era) => String(era) === pedida) ?? ERA_INICIAL;
}

async function carregarJson(caminho) {
  const resposta = await fetch(caminho);
  if (!resposta.ok) throw new Error(`${caminho}: erro ${resposta.status}`);
  return resposta.json();
}

function criarRenderizador() {
  const renderizador = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderizador.shadowMap.enabled = true;
  renderizador.shadowMap.type = THREE.PCFShadowMap;
  renderizador.shadowMap.autoUpdate = false; // o relevo é estático: a sombra é calculada só quando muda
  return renderizador;
}

const LUZ = new THREE.Vector3(-150, 135, -120); // do noroeste, a convenção dos mapas com relevo sombreado

function criarLuzes() {
  const sol = new THREE.DirectionalLight();
  sol.castShadow = true;
  sol.shadow.bias = -0.0012;
  const ceu = new THREE.HemisphereLight();
  return { sol, ceu };
}

const NOITE = { sol: new THREE.Color('#8ea6dc'), ceu: new THREE.Color('#7f93c4'), fundo: new THREE.Color('#0c101c') };

// Luz do mapa: as cores do tema e, durante um evento, a escuridão que ele pede.
function criarAmbiente(cena, { sol, ceu }) {
  let cores = null;
  let escuridao = 0; // de 0 a 1
  function iluminar() {
    sol.color.set(cores.sol.cor).lerp(NOITE.sol, escuridao);
    sol.intensity = cores.sol.forca * (1 - 0.74 * escuridao);
    ceu.color.set(cores.ceu.alto).lerp(NOITE.ceu, escuridao);
    ceu.groundColor.set(cores.ceu.baixo);
    ceu.intensity = cores.ceu.forca * (1 - 0.45 * escuridao);
    cena.background.set(cores.fundo).lerp(NOITE.fundo, escuridao * 0.85);
  }
  return {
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
    const menor = Math.max(1, atual * 0.75);
    if (soma / QUADROS > LENTO && menor < atual) {
      renderizador.setPixelRatio(menor);
      aoMudar();
    }
    soma = quadros = 0;
  };
}

async function iniciar() {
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
    'Mapa 3D da Terra-média e de Aman. Setas movem, Q e E giram, R e F inclinam, mais e menos dão zoom, 0 mostra o mapa todo.',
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
  const pedida = lerEra();
  const inteira = await terreno.prepararEra(pedida);
  const era = inteira ? pedida : ERA_INICIAL; // a inicial não depende de blocos extras
  await respirar();
  terreno.definirEra(era);
  await respirar();

  const cena = new THREE.Scene();
  cena.background = new THREE.Color();
  const { sol, ceu } = criarLuzes();
  const ambiente = criarAmbiente(cena, { sol, ceu });
  cena.add(sol, sol.target, ceu, terreno.grupo);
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

  await respirar();

  // Um evento com erro no JSON fica fora da lista, sem derrubar os outros.
  const ids = new Set(lugares.map((lugar) => lugar.id));
  const eventosValidos = eventos.filter((evento) => {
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

  await respirar();

  let precisaDesenhar = true;
  acompanharTema((cores) => {
    ambiente.definirCores(cores);
    terreno.definirCores(cores);
    nomes.definirCores(cores.nomes);
    reprodutor.definirCores(cores);
    precisaDesenhar = true;
  });

  const [cabecalho, controles, painelEvento, ajuda, menuEventos] = [
    'cabecalho',
    'controles',
    'reprodutor',
    'ajuda',
    'eventos-menu',
  ].map((id) => document.getElementById(id));
  // Avisa a câmera e os nomes de quanto da tela a interface ocupa.
  const medirInterface = () => {
    const { clientWidth: largura, clientHeight: altura } = recipiente;
    if (!largura || !altura) return;
    // Com o celular deitado, o evento fica à esquerda e o mapa usa o resto da largura.
    const aoLado = PAINEL_LATERAL.matches && !painelEvento.hidden;
    const embaixo = [controles, painelEvento].filter((p) => !p.hidden && !(aoLado && p === painelEvento));
    const base = Math.min(...embaixo.map((p) => p.getBoundingClientRect().top));
    camera.redimensionar(largura, altura, {
      topo: Math.min(cabecalho.getBoundingClientRect().bottom + RESPIRO, altura * 0.3),
      base: Math.min(altura - base + RESPIRO, altura * 0.42),
      esquerda: aoLado ? painelEvento.getBoundingClientRect().right : 0,
    });
    nomes.definirObstaculos([cabecalho, controles, painelEvento, ajuda, menuEventos]);
    precisaDesenhar = true;
  };

  // A interface aparece antes do primeiro enquadramento, que depende do tamanho dela.
  ligarControles(camera);
  let eraAtual = era;
  const listaEventos = ligarEventos(eventosValidos, reprodutor, (evento) => {
    // A rota se apoia no relevo: se ele ainda estiver se movendo, vai direto ao fim.
    if (evento && terreno.emTransicao()) terreno.definirEra(evento.era);
    // Ao fechar, a terra que o evento afundou volta a se erguer.
    if (!evento && terreno.alagado()) terreno.definirEra(eraAtual, movimentoReduzido.matches ? 0 : DURACAO_TROCA);
    nomes.destacar(evento?.lugares);
    criaturas.definirEvento(evento?.id ?? null);
  });
  listaEventos.mostrarEra(era);
  listarLugares(lugares, era, criaturas.nomesDaEra(era));
  if (criaturasValidas.length) ligarCriaturas(criaturas.ligar);
  let ultimoPedido = era;
  const escolhaDeEra = ligarEras(era, async (nova) => {
    ultimoPedido = nova;
    listaEventos.esperar(true);
    const demora = setTimeout(() => ultimoPedido === nova && mostrarAviso('Desenhando o mapa…'), 300);
    const completa = await terreno.prepararEra(nova); // só demora na primeira vez, se a era usa um bloco ainda não carregado
    clearTimeout(demora);
    if (ultimoPedido !== nova) return;
    listaEventos.esperar(false);
    esconderAviso();
    if (!completa) {
      ultimoPedido = eraAtual;
      escolhaDeEra.marcar(eraAtual);
      mostrarAviso(FALTOU_MAPA, 8);
      return;
    }
    if (eraAtual === nova) return;
    reprodutor.fechar();
    eraAtual = nova;
    listaEventos.mostrarEra(nova);
    listarLugares(lugares, nova, criaturas.nomesDaEra(nova));
    camera.deixarTrecho(terreno.limitesDaEra(nova));
    terreno.definirEra(nova, movimentoReduzido.matches ? 0 : DURACAO_TROCA);
    construcoes.definirEra(nova);
    criaturas.definirEra(nova);
    nomes.definirEra(nova);
    precisaDesenhar = true;
    history.replaceState(null, '', `?era=${nova}`);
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
  for (const painel of [cabecalho, painelEvento, ajuda, menuEventos]) observadorPaineis.observe(painel);
  document.getElementById('eventos').addEventListener('toggle', medirInterface);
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
  // Compila os shaders sem travar a página; o aviso de carregamento fica até o fim.
  construcoes.atualizar(0); // cria as primeiras maquetes, para o material delas entrar na conta
  await renderizador.compileAsync(cena, camera.camera);
  const QUADROS_POR_SOMBRA = aparelhoSimples ? 3 : 1; // refazer a sombra a cada quadro pesa no celular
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
    const relevoMudou = terreno.atualizar(dt);
    if (relevoMudou || sombraVelha) sombraVelha++;
    const refazerSombra = sombraVelha && (!relevoMudou || sombraVelha >= QUADROS_POR_SOMBRA);
    if (refazerSombra) {
      renderizador.shadowMap.needsUpdate = true;
      sombraVelha = 0;
    }
    if (terreno.limites !== mapaMostrado) {
      acompanharMapa();
      camera.ajustarAoMapa();
    }
    const obrasMudaram = construcoes.atualizar(dt);
    const cameraMudou = camera.atualizar(agora, dt);
    const criaturasMudaram = criaturas.atualizar(dt);
    const cenaMudou =
      cameraMudou || criaturasMudaram || relevoMudou || refazerSombra || eventoMudou || obrasMudaram || precisaDesenhar;
    precisaDesenhar = false;
    conferirRitmo(dt, cenaMudou);
    if (cenaMudou) {
      construcoes.ajustarTela(camera.camera, recipiente.clientHeight);
      marcas = reprodutor.ajustarTela(camera.camera, recipiente.clientWidth, recipiente.clientHeight);
      marcasCriaturas = criaturas.ajustarTela(recipiente.clientWidth, recipiente.clientHeight);
      renderizador.render(cena, camera.camera);
    }
    if (!cameraMudou && !relevoMudou && !eventoMudou) criaturas.adiantar();
    if (cenaMudou || nomesSurgindo) nomesSurgindo = nomes.desenhar(agora, marcas, marcasCriaturas);
  });

  if (!inteira) setTimeout(() => mostrarAviso(FALTOU_MAPA, 8));

  tela.addEventListener('webglcontextrestored', () => {
    renderizador.shadowMap.needsUpdate = true;
    precisaDesenhar = true;
  });

  esconderAviso();
}

iniciar().catch((erro) => {
  console.error(erro);
  mostrarAviso('O mapa não carregou. Verifique a conexão e recarregue a página.');
});
