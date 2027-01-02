// Câmera: girar, mover, zoom e "Mapa todo", com mouse, toque e teclado.
// O MapControls cuida de mouse e toque; aqui ficam teclado, limites e transições.

import * as THREE from 'three';
import { MapControls } from 'three/addons/MapControls.js';
import { MILHAS_POR_UNIDADE } from './terreno.js';

const DISTANCIA_MINIMA = 7;
const ALVO_NO_CHAO = [16, 48]; // entre estas distâncias, o alvo desce do relevo ao nível do mar
const INCLINACAO_MINIMA = 0.02; // quase a pino
const INCLINACAO_MAXIMA = 1.24;
const MARGEM = -1;
const INCLINACAO_VISITA = 0.95;
const ENQUADRAR = { minima: 48, folga: 14, largura: 1.5, altura: 2.3 }; // distância da câmera para um conjunto de pontos caber na tela
const DURACAO_TRANSICAO = 1100; // ms
const LONGE = 1600; // fim do campo de visão, para um mapa de até 250 unidades de largura
const FAIXA_CONFORTAVEL = 0.72; // parte da altura da tela para a qual as vistas dos eventos foram pensadas

const TECLAS = {
  ArrowUp: ['frente', 1],
  ArrowDown: ['frente', -1],
  ArrowRight: ['lado', 1],
  ArrowLeft: ['lado', -1],
  KeyQ: ['giro', -1],
  KeyE: ['giro', 1],
  KeyR: ['inclinacao', -1],
  KeyF: ['inclinacao', 1],
  Equal: ['zoom', -1],
  NumpadAdd: ['zoom', -1],
  Minus: ['zoom', 1],
  NumpadSubtract: ['zoom', 1],
};

const limitar = THREE.MathUtils.clamp;

export function criarCamera(elemento, terreno, movimentoReduzido) {
  const camera = new THREE.PerspectiveCamera(38, 1, 1, LONGE);
  let mapa; // centro e metade do tamanho do mapa mostrado, em unidades da cena
  let alcance = Infinity; // maior distância permitida
  medirMapa();
  const controles = new MapControls(camera, elemento);
  controles.dampingFactor = 0.09;
  controles.zoomToCursor = true;
  controles.minDistance = DISTANCIA_MINIMA;
  controles.minPolarAngle = INCLINACAO_MINIMA;
  controles.maxPolarAngle = INCLINACAO_MAXIMA;

  const aplicarPreferencia = () => {
    controles.enableDamping = !movimentoReduzido.matches;
  };
  aplicarPreferencia();
  movimentoReduzido.addEventListener('change', aplicarPreferencia);

  const pressionadas = new Set();
  const esfera = new THREE.Spherical();
  const vetor = new THREE.Vector3();
  const tela = { largura: 1, altura: 1 };
  let transicao = null;
  let seguimento = null; // vista de um evento que a câmera acompanha
  // Área sem interface: faixa vertical de -1 a 1, e parte da largura tomada por um painel, negativa se ele fica à direita.
  let livre = { meio: 0, metade: 1, lado: 0 };
  let desvio = 0; // quanto a imagem está deslocada para sair de trás do painel; negativo, para a esquerda
  let vistaInteira = true; // enquanto for verdade, redimensionar reenquadra o mapa

  function medirMapa() {
    const { oeste, leste, norte, sul } = terreno.limites;
    const centro = terreno.paraCena((oeste + leste) / 2, (norte + sul) / 2);
    const meiaLargura = (leste - oeste) / 2 / MILHAS_POR_UNIDADE;
    const meiaAltura = (sul - norte) / 2 / MILHAS_POR_UNIDADE;
    mapa = { centro, meiaLargura, meiaAltura, folga: Math.max(1, meiaLargura / 125) };
    camera.far = LONGE * mapa.folga;
  }

  /* ---------- pose: alvo + distância + ângulos ---------- */

  function lerPose() {
    esfera.setFromVector3(vetor.copy(camera.position).sub(controles.target));
    return {
      alvo: controles.target.clone(),
      distancia: esfera.radius,
      inclinacao: esfera.phi,
      giro: esfera.theta,
    };
  }

  function posicionar({ alvo, distancia, inclinacao, giro }) {
    controles.target.copy(alvo);
    esfera.set(
      limitar(distancia, controles.minDistance, controles.maxDistance),
      limitar(inclinacao, INCLINACAO_MINIMA, INCLINACAO_MAXIMA),
      giro,
    );
    camera.position.setFromSpherical(esfera).add(alvo);
    camera.lookAt(alvo);
    camera.updateMatrixWorld();
  }

  // Desloca a imagem na tela sem mexer na câmera; os cálculos de projeção continuam valendo.
  function deslocarImagem(alguma, parte) {
    if (parte) alguma.setViewOffset(tela.largura, tela.altura, (-parte * tela.largura) / 2, 0, tela.largura, tela.altura);
    else alguma.clearViewOffset();
  }

  // Menor distância em que o mapa inteiro cabe no espaço livre da tela, já centralizado.
  function poseMapaTodo() {
    const { centro } = mapa;
    const x = mapa.meiaLargura + MARGEM;
    const z = mapa.meiaAltura + MARGEM;
    const cantos = [[-x, -z], [x, -z], [-x, z], [x, z]].map(([a, b]) => [centro.x + a, centro.z + b]);
    const pose = {
      alvo: centro.clone(),
      distancia: 400,
      inclinacao: camera.aspect < 1 ? 0.3 : 0.62,
      giro: 0,
    };
    const sonda = camera.clone();
    deslocarImagem(sonda, livre.lado);
    const larguraLivre = 1 - Math.abs(livre.lado);
    const medir = (distancia) => {
      sonda.position
        .setFromSpherical(esfera.set(distancia, pose.inclinacao, pose.giro))
        .add(pose.alvo);
      sonda.lookAt(pose.alvo);
      sonda.updateMatrixWorld();
      const pontos = cantos.map(([a, b]) => vetor.set(a, 0, b).project(sonda).clone());
      const ys = pontos.map((p) => p.y);
      return {
        largura: Math.max(...pontos.map((p) => Math.abs(p.x - livre.lado))),
        meio: (Math.max(...ys) + Math.min(...ys)) / 2,
        altura: (Math.max(...ys) - Math.min(...ys)) / 2,
      };
    };
    for (let volta = 0; volta < 8; volta++) {
      let perto = 60;
      let longe = 1400 * mapa.folga;
      for (let i = 0; i < 24; i++) {
        const meio = (perto + longe) / 2;
        const m = medir(meio);
        if (m.largura > 0.96 * larguraLivre || m.altura > livre.metade * 0.98) perto = meio;
        else longe = meio;
      }
      pose.distancia = longe;
      const abertura = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      pose.alvo.z -= ((medir(longe).meio - livre.meio) * longe * abertura) / Math.cos(pose.inclinacao);
    }
    return pose;
  }

  /* ---------- transições ---------- */

  // Sem isto, o embalo de um giro anterior continuaria somando à nova vista.
  function pararInercia() {
    controles.enableDamping = false;
    controles.update();
    aplicarPreferencia();
  }

  function irPara(destino, duracao = DURACAO_TRANSICAO) {
    pararInercia();
    if (movimentoReduzido.matches || duracao <= 0) {
      transicao = null;
      posicionar(destino);
      return;
    }
    transicao = { origem: poseVizinha(destino.giro), destino, inicio: performance.now(), duracao };
  }

  // Pose atual com o giro expresso de modo que a volta até `giro` seja a mais curta.
  function poseVizinha(giro) {
    const pose = lerPose();
    const volta = Math.PI * 2;
    const delta = ((((giro - pose.giro + Math.PI) % volta) + volta) % volta) - Math.PI;
    return { ...pose, giro: giro - delta };
  }

  function posicionarEntre(origem, destino, t) {
    const s = t * t * t * (t * (t * 6 - 15) + 10);
    posicionar({
      alvo: new THREE.Vector3().lerpVectors(origem.alvo, destino.alvo, s),
      distancia: origem.distancia * Math.pow(destino.distancia / origem.distancia, s),
      inclinacao: THREE.MathUtils.lerp(origem.inclinacao, destino.inclinacao, s),
      giro: THREE.MathUtils.lerp(origem.giro, destino.giro, s),
    });
  }

  function avancarTransicao(agora) {
    const { origem, destino, inicio, duracao } = transicao;
    const t = limitar((agora - inicio) / duracao, 0, 1);
    posicionarEntre(origem, destino, t);
    if (t === 1) transicao = null;
  }

  /* ---------- vista dos eventos ---------- */

  // Converte uma vista em milhas para pose, com o ponto no meio da área livre da tela.
  function poseDaVista({ x, y, distancia, inclinacao, giro }) {
    const alvo = terreno.paraCena(x, y);
    // Em tela estreita ou com pouca altura livre, afasta para caber o mesmo trecho do mapa.
    const longe = Math.min(
      distancia * limitar(Math.max(1 / (camera.aspect * (1 - Math.abs(livre.lado))), FAIXA_CONFORTAVEL / livre.metade), 1, 2.2),
      controles.maxDistance,
    );
    return centrar({ alvo, distancia: longe, inclinacao, giro });
  }

  // Do meio da área livre até o meio da tela, sobre o chão.
  function recuoDaInterface({ distancia, inclinacao, giro }) {
    const abertura = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const recuo = (livre.meio * distancia * abertura) / Math.cos(inclinacao);
    return { x: Math.sin(giro) * recuo, z: Math.cos(giro) * recuo };
  }

  // Recua o alvo para ele aparecer no meio da área livre, e não no meio da tela.
  function centrar(pose) {
    const { x, z } = recuoDaInterface(pose);
    pose.alvo.x += x;
    pose.alvo.z += z;
    return pose;
  }

  function avancarSeguimento(agora) {
    const { vista, origem, inicio } = seguimento;
    const destino = poseDaVista(vista);
    const t = limitar((agora - inicio) / DURACAO_TRANSICAO, 0, 1);
    if (t === 1 || movimentoReduzido.matches) posicionar(destino);
    else posicionarEntre(origem, destino, t);
  }

  function soltar() {
    if (!seguimento) return;
    seguimento = null;
    api.aoSoltar();
  }

  const interromper = () => {
    transicao = null;
    vistaInteira = false;
    soltar();
  };
  controles.addEventListener('start', interromper);

  /* ---------- teclado ---------- */

  elemento.addEventListener('keydown', (evento) => {
    if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
    if (['Digit0', 'Numpad0', 'Home'].includes(evento.code)) {
      evento.preventDefault();
      api.mapaTodo();
      return;
    }
    const codigo = codigoDaTecla(evento);
    if (!TECLAS[codigo]) return;
    evento.preventDefault();
    interromper();
    if (!pressionadas.size) pararInercia();
    pressionadas.add(codigo);
  });
  elemento.addEventListener('keyup', (evento) => pressionadas.delete(codigoDaTecla(evento)));
  elemento.addEventListener('blur', () => pressionadas.clear());

  // "+" e "−" mudam de lugar conforme o teclado (ABNT2, US...), então vale o caractere.
  function codigoDaTecla(evento) {
    if (evento.key === '+' || evento.key === '=') return 'Equal';
    if (evento.key === '-' || evento.key === '_') return 'Minus';
    return evento.code;
  }

  function moverPeloTeclado(dt) {
    const soma = {};
    for (const codigo of pressionadas) {
      const [eixo, sentido] = TECLAS[codigo];
      soma[eixo] = (soma[eixo] ?? 0) + sentido;
    }
    posicionar(mover(lerPose(), soma, dt));
  }

  // Muda a pose como se as teclas ficassem apertadas por `dt` segundos.
  function mover(pose, { frente = 0, lado = 0, giro = 0, inclinacao = 0, zoom = 0 }, dt) {
    const passo = pose.distancia * 0.65 * dt;
    const [sen, cos] = [Math.sin(pose.giro), Math.cos(pose.giro)];
    pose.alvo.x += (lado * cos - frente * sen) * passo;
    pose.alvo.z += (-lado * sen - frente * cos) * passo;
    pose.giro += giro * 1.3 * dt;
    pose.inclinacao += inclinacao * 0.8 * dt;
    pose.distancia *= Math.pow(2.6, zoom * dt);
    return pose;
  }

  /* ---------- limites ---------- */

  // De perto, a câmera mira o chão; de longe, o nível do mar, para a altura não oscilar.
  function alturaDoAlvo({ x, z }) {
    const perto = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(controles.target), ...ALVO_NO_CHAO);
    if (!perto) return 0;
    const milhas = terreno.emMilhas({ x, z });
    return perto * terreno.alturaEm(milhas.x, milhas.y);
  }

  function conter() {
    // Enquanto desliza para um mapa de outro tamanho, a câmera pode passar por fora dele.
    if (transicao?.livre) return;
    controles.maxDistance = alcance;
    const { target } = controles;
    const { centro, meiaLargura, meiaAltura } = mapa;
    const recuo = recuoDaInterface(lerPose()); // com um painel embaixo, o alvo passa da borda para a borda aparecer acima dele
    vetor.set(
      limitar(target.x, centro.x - meiaLargura + Math.min(0, recuo.x), centro.x + meiaLargura + Math.max(0, recuo.x)),
      0,
      limitar(target.z, centro.z - meiaAltura + Math.min(0, recuo.z), centro.z + meiaAltura + Math.max(0, recuo.z)),
    );
    vetor.y = alturaDoAlvo(vetor);
    // A vista inteira usa um alvo próprio, que pode ficar um pouco fora do centro.
    vetor.sub(target);
    if (vetor.lengthSq() > 1e-10) {
      target.add(vetor);
      camera.position.add(vetor);
    }
    // Não deixa a câmera entrar na montanha.
    const { limites } = terreno;
    const { x, y } = terreno.emMilhas(camera.position);
    const dentro = x > limites.oeste && x < limites.leste && y > limites.norte && y < limites.sul;
    const chao = (dentro ? terreno.alturaEm(x, y) : 0) + 1.6;
    if (camera.position.y < chao) {
      camera.position.y = chao;
      camera.lookAt(target);
    }
  }

  // Afasta o plano próximo junto com a câmera: evita superfícies cintilando à distância.
  function ajustarPlanoProximo() {
    const proximo = limitar(camera.position.distanceTo(controles.target) * 0.08, 0.8, 60);
    if (Math.abs(proximo - camera.near) < camera.near * 0.05) return;
    camera.near = proximo;
    camera.updateProjectionMatrix();
  }

  const anterior = { posicao: new THREE.Vector3(), giro: new THREE.Quaternion() };

  const api = {
    camera,

    /** false enquanto desliza até outra vista. */
    get parada() {
      return !transicao;
    },

    /** Para onde a câmera olha, em milhas, e a que distância, em unidades da cena. */
    get vista() {
      return { ...terreno.emMilhas(controles.target), distancia: camera.position.distanceTo(controles.target) };
    },

    /** Avança um quadro. Devolve true se a câmera mudou e a cena precisa ser redesenhada. */
    atualizar(agora, dt) {
      const falta = livre.lado - desvio;
      if (falta) {
        desvio = movimentoReduzido.matches || Math.abs(falta) < 0.002 ? livre.lado : desvio + falta * Math.min(1, dt * 5);
        deslocarImagem(camera, desvio);
      }
      if (transicao) avancarTransicao(agora);
      else if (seguimento) avancarSeguimento(agora);
      else if (pressionadas.size) moverPeloTeclado(dt);
      controles.update(dt);
      conter();
      ajustarPlanoProximo();
      camera.updateMatrixWorld(); // os nomes usam esta posição mesmo em quadros sem desenho
      const mudou =
        falta !== 0 ||
        anterior.posicao.distanceToSquared(camera.position) > 1e-9 ||
        Math.abs(anterior.giro.dot(camera.quaternion)) < 1 - 1e-10;
      anterior.posicao.copy(camera.position);
      anterior.giro.copy(camera.quaternion);
      return mudou;
    },

    /** `topo`, `base` e `direita`: pixels ocupados pela interface, que as vistas evitam. */
    redimensionar(largura, altura, { topo = 0, base = 0, direita = 0 } = {}) {
      livre = { meio: (base - topo) / altura, metade: 1 - (topo + base) / altura, lado: -direita / largura };
      Object.assign(tela, { largura, altura });
      camera.aspect = largura / altura;
      deslocarImagem(camera, desvio);
      camera.updateProjectionMatrix();
      controles.maxDistance = Infinity;
      const pose = poseMapaTodo();
      controles.maxDistance = alcance = pose.distancia * 1.2;
      if (!vistaInteira) return;
      if (transicao) transicao.destino = pose; // a caminho do mapa todo: só corrige a chegada
      else posicionar(pose);
    },

    /** Recua para o mapa todo se a câmera olha para um trecho que vai sair, fora dos limites dados. */
    deixarTrecho({ oeste, leste, norte, sul }) {
      const { x, y } = terreno.emMilhas(controles.target);
      if (x < oeste || x > leste || y < norte || y > sul) api.mapaTodo();
    },

    /** Chamar quando terreno.limites muda. Quem via o mapa todo, ou um trecho que saiu, desliza até a nova vista inteira. */
    ajustarAoMapa() {
      medirMapa();
      camera.updateProjectionMatrix();
      const atual = controles.maxDistance;
      controles.maxDistance = Infinity;
      const pose = poseMapaTodo();
      alcance = pose.distancia * 1.2;
      const { target } = controles;
      const fora = Math.abs(target.x - mapa.centro.x) > mapa.meiaLargura || Math.abs(target.z - mapa.centro.z) > mapa.meiaAltura;
      controles.maxDistance = Math.max(alcance, atual);
      if (!vistaInteira && !fora) return;
      soltar();
      irPara(pose);
      if (transicao) transicao.livre = true;
      vistaInteira = true;
    },

    mapaTodo() {
      soltar();
      irPara(poseMapaTodo());
      vistaInteira = true;
    },

    /** Leva a câmera a um lugar, em milhas, olhando para o norte ou com o `giro` pedido, em graus. Sem `distancia`, só desliza até ele, com o zoom e o ângulo atuais. */
    visitar({ x, y, distancia, giro = 0 }) {
      soltar();
      vistaInteira = false;
      irPara(
        distancia
          ? poseDaVista({ x, y, distancia, inclinacao: INCLINACAO_VISITA, giro: THREE.MathUtils.degToRad(giro) })
          : centrar({ ...lerPose(), alvo: terreno.paraCena(x, y) }),
      );
    },

    /** Leva a câmera até onde os pontos { x, y }, em milhas, cabem na tela. */
    enquadrar(pontos) {
      const [xs, ys] = [pontos.map(({ x }) => x), pontos.map(({ y }) => y)];
      const [oeste, leste, norte, sul] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const tamanho = Math.max((leste - oeste) * ENQUADRAR.largura, (sul - norte) * ENQUADRAR.altura) / MILHAS_POR_UNIDADE;
      api.visitar({ x: (oeste + leste) / 2, y: (norte + sul) / 2, distancia: Math.max(ENQUADRAR.minima, tamanho + ENQUADRAR.folga) });
    },

    /** Aproxima (fator < 1) ou afasta (fator > 1) mantendo o centro. */
    zoom(fator) {
      const pose = transicao ? { ...transicao.destino } : lerPose();
      pose.distancia = limitar(pose.distancia * fator, controles.minDistance, controles.maxDistance);
      interromper();
      irPara(pose, 320);
    },

    /** Um passo de movimento, para quem não pode arrastar: { frente, lado, giro, inclinacao }, de -1 a 1. */
    passo(sentidos) {
      const pose = mover(transicao ? { ...transicao.destino, alvo: transicao.destino.alvo.clone() } : lerPose(), sentidos, 0.35);
      interromper();
      irPara(pose, 320);
    },

    /** Chamada quando a pessoa mexe no mapa e a câmera deixa de seguir o evento. */
    aoSoltar: () => {},

    /**
     * Mantém a câmera na vista { x, y, distancia, inclinacao, giro }, em milhas.
     * Com `suave`, desliza até lá em vez de cortar; ao começar a seguir, sempre desliza.
     */
    seguir(vista, suave = false) {
      if (seguimento && !suave) {
        seguimento.vista = vista;
        return;
      }
      transicao = null;
      vistaInteira = false;
      pararInercia();
      seguimento = { vista, origem: poseVizinha(vista.giro ?? 0), inicio: performance.now() };
    },

    pararDeSeguir() {
      seguimento = null;
    },
  };
  return api;
}
