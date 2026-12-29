// Motor de animação dos eventos descritos em dados/eventos.json.
// Tudo é calculado a partir do tempo: definirTempo(t) monta a cena do instante t,
// sem depender do que veio antes. Por isso dá para avançar e voltar à vontade.

import * as THREE from 'three';
import { acaso, juntar } from './construcoes.js';
import { bola, FIGURAS_MARCHA, FIGURAS_VOO, haste } from './figuras.js';
import { ERAS, MILHAS_POR_UNIDADE } from './terreno.js';

const { clamp: limitar, lerp: misturar } = THREE.MathUtils;
const suave = (t) => t * t * (3 - 2 * t);

const VISTA_PADRAO = { distancia: 60, inclinacao: 0.8, giro: 0 };
const SEGUIR_MARCA = 0.7; // 0: câmera no centro da rota; 1: câmera colada na marca
const APROXIMACAO = 3.5; // segundos, no máximo, para a câmera passar de uma etapa à outra

/* ---------- caminho: curva suave pelos pontos do JSON, apoiada no relevo ---------- */

const ALTURA_CAMINHO = 0.12;
const PASSO_CAMINHO = 0.35; // unidades entre amostras
const VIZINHAS = 5; // amostras de cada lado que suavizam a altura

function criarCaminho(pontosEmMilhas, terreno) {
  const { emMilhas } = terreno;
  const soloEm = (p) => {
    const { x, y } = emMilhas(p);
    return terreno.alturaEm(x, y);
  };
  const base = pontosEmMilhas.map(([x, y]) => terreno.paraCena(x, y));
  let pontos = base;
  let comprimento = 0;
  if (base.length > 1) {
    const curva = new THREE.CatmullRomCurve3(base, false, 'centripetal');
    curva.arcLengthDivisions = base.length * 40;
    comprimento = curva.getLength();
    pontos = curva.getSpacedPoints(Math.max(1, Math.ceil(comprimento / PASSO_CAMINHO)));
  }
  const total = pontos.length;
  // Passa por cima das facetas do relevo em vez de repetir cada quina delas.
  const solo = pontos.map(soloEm);
  pontos.forEach((p, i) => {
    const perto = solo.slice(Math.max(0, i - VIZINHAS), i + VIZINHAS + 1);
    const media = perto.reduce((soma, h) => soma + h, 0) / perto.length;
    p.y = Math.max(media, solo[i]) + ALTURA_CAMINHO;
  });

  const caixa = new THREE.Box3().setFromPoints(pontos);
  const centro = caixa.getCenter(new THREE.Vector3());
  const tamanho = caixa.getSize(new THREE.Vector3());
  const alvo = new THREE.Vector3();

  const trecho = (s) => {
    // Pontos repetidos dão um caminho sem comprimento.
    const i = comprimento ? limitar(s / comprimento, 0, 1) * (total - 1) : 0;
    const antes = Math.min(Math.floor(i), total - 2);
    return [antes, i - antes];
  };

  /** Ponto a `s` unidades do começo. */
  function em(s, destino) {
    if (total === 1) return destino.copy(pontos[0]);
    const [antes, resto] = trecho(s);
    return destino.lerpVectors(pontos[antes], pontos[antes + 1], resto);
  }

  return {
    pontos,
    comprimento,
    em,
    soloEm,

    /** Direção horizontal da marcha. Parado, olha para o sul. */
    direcaoEm(s, destino) {
      if (total === 1) return destino.set(0, 0, 1);
      const [antes] = trecho(s);
      return destino
        .subVectors(pontos[Math.min(antes + 3, total - 1)], pontos[Math.max(antes - 2, 0)])
        .setY(0)
        .normalize();
    },

    /** Enquadramento sugerido quando a etapa não define o próprio foco. */
    vista(progresso) {
      alvo.lerpVectors(centro, em(progresso * comprimento, alvo), SEGUIR_MARCA);
      const extensao = Math.max(tamanho.x, tamanho.z * 1.4);
      return { ...emMilhas(alvo), distancia: limitar(extensao * 1.5 + 25, 35, 160) };
    },
  };
}

/* ---------- rota: linha que avança pelo relevo, com uma marca na ponta ---------- */

function criarMaterialRota() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true, // a face de trás não precisa de uma passagem só dela
    uniforms: {
      tela: { value: new THREE.Vector2(1, 1) },
      cor: { value: new THREE.Color() },
      halo: { value: new THREE.Color() },
      ate: { value: 0 },
      alfa: { value: 1 },
    },
    // A largura é fixa em pixels, para a linha ser legível em qualquer zoom.
    vertexShader: /* glsl */ `
      #define LARGURA 8.0
      uniform vec2 tela;
      attribute vec3 direcao;
      attribute float lado;
      attribute float percurso;
      varying float vPixels;
      varying float vPercurso;
      void main() {
        vec4 aqui = modelViewMatrix * vec4(position, 1.0);
        vec4 a = projectionMatrix * aqui;
        vec4 b = projectionMatrix * modelViewMatrix * vec4(position + direcao * 0.05, 1.0);
        vec2 d = (b.xy / b.w - a.xy / a.w) * tela;
        d = dot(d, d) > 1e-12 ? normalize(d) : vec2(1.0, 0.0);
        // Profundidade um pouco mais perto da câmera: as facetas do relevo não cortam a linha.
        vec4 perto = projectionMatrix * vec4(aqui.xyz * (1.0 - 2.4 / length(aqui.xyz)), 1.0);
        gl_Position = vec4(a.xy + vec2(-d.y, d.x) * lado * LARGURA / tela * a.w, perto.z / perto.w * a.w, a.w);
        vPixels = lado * LARGURA * 0.5;
        vPercurso = percurso;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 cor;
      uniform vec3 halo;
      uniform float ate;
      uniform float alfa;
      varying float vPixels;
      varying float vPercurso;
      void main() {
        if (vPercurso > ate) discard;
        float d = abs(vPixels);
        float traco = 1.0 - smoothstep(1.3, 2.3, d);
        float borda = 1.0 - smoothstep(2.6, 4.0, d);
        gl_FragColor = vec4(mix(halo, cor, traco), max(traco, borda * 0.8) * alfa);
        #include <colorspace_fragment>
      }`,
  });
}

function criarRota(etapa, { terreno, marcaDe }) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const { pontos, comprimento } = caminho;
  const total = pontos.length;

  const posicoes = [];
  const direcoes = [];
  const lados = [];
  const percursos = [];
  const indices = [];
  const direcao = new THREE.Vector3();
  pontos.forEach((p, i) => {
    direcao.subVectors(pontos[Math.min(i + 1, total - 1)], pontos[Math.max(i - 1, 0)]).normalize();
    for (const lado of [-1, 1]) {
      posicoes.push(p.x, p.y, p.z);
      direcoes.push(direcao.x, direcao.y, direcao.z);
      lados.push(lado);
      percursos.push((i / (total - 1)) * comprimento);
    }
    if (i) indices.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
  geometria.setAttribute('direcao', new THREE.Float32BufferAttribute(direcoes, 3));
  geometria.setAttribute('lado', new THREE.Float32BufferAttribute(lados, 1));
  geometria.setAttribute('percurso', new THREE.Float32BufferAttribute(percursos, 1));
  geometria.setIndex(indices);

  const material = criarMaterialRota();
  const linha = new THREE.Mesh(geometria, material);
  linha.renderOrder = 4;
  linha.frustumCulled = false;
  const marca = marcaDe(etapa.marca ?? 'ponto');
  const ponta = new THREE.Vector3();

  return {
    objeto: linha,
    vista: caminho.vista,

    definir({ progresso, presenca, atual }) {
      linha.visible = progresso > 0 && presenca > 0;
      material.uniforms.ate.value = progresso * comprimento;
      material.uniforms.alfa.value = presenca;
      if (atual) marca.colocar(caminho.em(progresso * comprimento, ponta));
    },

    definirCores(cores) {
      material.uniforms.cor.value.set(etapa.cor ?? cores.destaque);
      material.uniforms.halo.value.set(cores.haloRota);
    },

    ajustarTela(camera, largura, altura) {
      material.uniforms.tela.value.set(largura, altura);
    },
  };
}

/* ---------- marcas: o que se move na ponta de uma rota ---------- */

const ALTURA_HASTE = 11; // pixels

// As marcas são modeladas em pixels e viradas para a câmera a cada quadro.
const MARCAS = {
  anel() {
    const corpo = new THREE.Group();
    const aro = new THREE.TorusGeometry(9, 2.3, 14, 48);
    const contorno = new THREE.TorusGeometry(9, 3.6, 14, 48);
    corpo.add(
      new THREE.Mesh(contorno, new THREE.MeshBasicMaterial({ color: '#2a1a08', side: THREE.BackSide })),
      new THREE.Mesh(
        aro,
        new THREE.MeshPhongMaterial({ color: '#e0a52a', emissive: '#6b4204', specular: '#fff2c4', shininess: 45 }),
      ),
    );
    corpo.position.y = ALTURA_HASTE + 12;
    return { corpo, raio: 13, balanco: 0.7 };
  },
  ponto() {
    const corpo = new THREE.Group();
    corpo.add(
      new THREE.Mesh(new THREE.SphereGeometry(7.4, 24, 16), new THREE.MeshBasicMaterial({ color: '#2a1a08', side: THREE.BackSide })),
      new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshPhongMaterial({ color: '#a8323f', emissive: '#4a0f18' })),
    );
    corpo.position.y = ALTURA_HASTE + 7;
    return { corpo, raio: 8, balanco: 0 };
  },
};

function criarMarca(nome) {
  const { corpo, raio, balanco } = MARCAS[nome]();
  const grupo = new THREE.Group();
  const haste = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, ALTURA_HASTE, 8).translate(0, ALTURA_HASTE / 2, 0),
    new THREE.MeshBasicMaterial({ color: '#2a1a08' }),
  );
  grupo.add(haste, corpo);
  grupo.visible = false;
  grupo.traverse((o) => {
    o.renderOrder = 10;
    o.frustumCulled = false;
  });
  // A marca aparece mesmo atrás de uma montanha: limpa a profundidade antes de ser desenhada.
  // "transparent" a coloca na última fila, depois do mar e das linhas.
  haste.material.transparent = true;
  for (const malha of corpo.children) malha.material.transparent = true;
  haste.onBeforeRender = (renderizador) => renderizador.clearDepth();

  const projetado = new THREE.Vector3();
  return {
    grupo,
    esconder() {
      grupo.visible = false;
    },
    colocar(ponto) {
      grupo.position.copy(ponto);
      grupo.visible = true;
    },
    balancar(tempo) {
      corpo.rotation.y = Math.sin(tempo * 1.6) * balanco;
    },
    ajustarTela(camera, altura) {
      const distancia = camera.position.distanceTo(grupo.position);
      grupo.scale.setScalar((2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distancia) / altura);
      grupo.quaternion.copy(camera.quaternion);
    },
    /** Área da tela coberta pela marca, para os nomes desviarem dela. */
    caixa(camera, largura, altura) {
      if (!grupo.visible) return null;
      projetado.copy(grupo.position).project(camera);
      if (projetado.z > 1) return null;
      const x = ((projetado.x + 1) / 2) * largura;
      const y = ((1 - projetado.y) / 2) * altura - corpo.position.y;
      return { x0: x - raio, x1: x + raio, y0: y - raio, y1: y + raio };
    },
  };
}

/* ---------- figuras em baixo-relevo: medidas em pixels, de frente para +z ---------- */

// Cores de cada povo: corpo das figuras e bandeira.
const POVOS = {
  elfos: { corpo: '#2f62a8', bandeira: '#2f62a8' },
  homens: { corpo: '#2c7a4b', bandeira: '#2c7a4b' },
  anoes: { corpo: '#b96f16', bandeira: '#b96f16' },
  numenor: { corpo: '#6a4a9e', bandeira: '#6a4a9e' },
  valinor: { corpo: '#e9c65a', bandeira: '#e9c65a' },
  ents: { corpo: '#48702c', bandeira: '#48702c' },
  teleri: { corpo: '#8fc3cf', bandeira: '#3d8fa3' },
  sombra: { corpo: '#2b1f2a', bandeira: '#a3202c' },
};

const PELE = '#e8c79b';
const MADEIRA = '#5b3a20';
const CONTORNO = '#f4e8c6';

function figuraSoldado({ corpo }) {
  return juntar([
    [new THREE.ConeGeometry(2.9, 8.5, 9).translate(0, 4.25, 0), corpo],
    [new THREE.IcosahedronGeometry(1.9, 1).translate(0, 9, 0), corpo === POVOS.sombra.corpo ? '#6d5a52' : PELE],
  ]);
}

function figuraArvore({ corpo }) {
  return juntar([
    [new THREE.CylinderGeometry(0.9, 1.2, 4, 5).translate(0, 2, 0), MADEIRA],
    [new THREE.IcosahedronGeometry(4, 1).scale(1, 1.25, 1).translate(0, 8, 0), corpo],
  ]);
}

function figuraNavio({ corpo }) {
  return juntar([
    [new THREE.CylinderGeometry(4, 2.4, 4, 12).scale(1, 1, 2.5).translate(0, 1.6, 0), MADEIRA],
    [new THREE.CylinderGeometry(0.5, 0.5, 17, 5).translate(0, 10, 0), MADEIRA],
    [new THREE.BoxGeometry(12, 9.5, 1).translate(0, 11.5, 0.8), corpo],
  ]);
}

// Navio dos Teleri: casco e velas brancos, com proa em forma de cisne.
function figuraCisne() {
  const [branco, pena, ouro] = ['#fbfaf4', '#dfe7ea', '#e0a92c'];
  return juntar([
    [new THREE.CylinderGeometry(4, 2.2, 4, 14).scale(1, 1, 2.4).translate(0, 1.8, 0), branco],
    haste([0, 3, 7.6], [0, 8.4, 11.2], 2, 1.3, branco, 9),
    haste([0, 8.4, 11.2], [0, 13, 9.6], 1.3, 1, branco, 9),
    bola(1.7, [0, 13.6, 10.4], [0.85, 0.85, 1.15], branco, 1),
    [new THREE.ConeGeometry(0.8, 3, 6).rotateX(Math.PI / 2 + 0.25).translate(0, 13.2, 13.2), ouro],
    haste([0, 3, -8], [0, 6.6, -11.4], 1.8, 0.3, pena, 7),
    // As velas se abrem como asas.
    [new THREE.CylinderGeometry(0.45, 0.45, 15, 5).translate(0, 10, -0.6), ouro],
    ...[-1, 1].map((lado) => [
      new THREE.CylinderGeometry(0.5, 7.4, 12.5, 3).scale(0.62, 1, 0.12).rotateZ(lado * -0.3).rotateY(lado * 0.5).translate(lado * 4.4, 10.4, -1), pena]),
  ]);
}

// A ilha que Ulmo usa como barco.
function figuraIlha() {
  const pecas = [
    bola(15, [0, 0, 0], [1, 0.36, 1.45], '#8a7a64', 2),
    bola(14, [0, 2.2, 0], [0.96, 0.32, 1.42], '#7ea352', 2),
    bola(6.5, [-3, 5, -8], [1.1, 0.8, 1], '#93a56a', 1),
  ];
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const r = 0.2 + 0.62 * Math.sqrt((i + 0.5) / 15);
    const [x, z] = [Math.cos(a) * r * 12.5, Math.sin(a) * r * 18];
    const y = 6.4 - r * r * 3.4;
    pecas.push(
      [new THREE.CylinderGeometry(0.35, 0.45, 2.4, 5).translate(x, y, z), MADEIRA],
      bola(1.9 + acaso(i, 16) * 0.8, [x, y + 2.6, z], [1, 1.15, 1], i % 3 ? '#4f7f3a' : '#66924a', 1),
    );
  }
  return juntar(pecas);
}

// "figura" de uma etapa de navios.
const FIGURAS_NAVIO = {
  vela: { desenhar: figuraNavio },
  cisne: { desenhar: figuraCisne },
  ilha: { desenhar: figuraIlha, sozinha: true },
};

/* ---------- exército e navios: grupo que avança em coluna, com bandeira ---------- */

const PASSAGEM = 0.35; // segundos para surgir ou sumir
const ALTURA_MASTRO = 27;

const FORMACOES = {
  exercito: { colunas: 4, passo: 7.5, tamanhos: [8, 20, 40], cadencia: 9, salto: 1.3 },
  navios: { colunas: 3, passo: 21, tamanhos: [3, 6, 12], cadencia: 1.6, salto: 0.7 },
};

// Unidades da cena que ocupam um pixel da tela, na distância do ponto.
export const pixelEm = (camera, ponto, altura) =>
  (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(ponto)) / altura;

const projetado = new THREE.Vector3();
export function naTela(ponto, camera, largura, altura) {
  projetado.copy(ponto).project(camera);
  if (projetado.z > 1) return null;
  return { x: ((projetado.x + 1) / 2) * largura, y: ((1 - projetado.y) / 2) * altura };
}

function criarBandeira(cor) {
  const pano = new THREE.Shape([[0, 0], [17, 0], [12.5, 5.5], [17, 11], [0, 11]].map((p) => new THREE.Vector2(...p)));
  const borda = new THREE.Shape(
    [[-2.4, -2], [21, -2], [15.3, 5.5], [21, 13], [-2.4, 13]].map((p) => new THREE.Vector2(...p)),
  );
  const material = (tinta) => new THREE.MeshBasicMaterial({ color: tinta, transparent: true, side: THREE.DoubleSide, forceSinglePass: true });
  const topo = ALTURA_MASTRO - 11;
  const grupo = new THREE.Group();
  grupo.add(
    new THREE.Mesh(new THREE.PlaneGeometry(4.6, ALTURA_MASTRO).translate(0, ALTURA_MASTRO / 2, 0), material(CONTORNO)),
    new THREE.Mesh(new THREE.ShapeGeometry(borda).translate(0, topo, 0.1), material(CONTORNO)),
    new THREE.Mesh(new THREE.PlaneGeometry(1.8, ALTURA_MASTRO + 1).translate(0, ALTURA_MASTRO / 2, 0.2), material('#2a1a08')),
    new THREE.Mesh(new THREE.ShapeGeometry(pano).translate(0.9, topo, 0.3), material(cor)),
  );
  grupo.children.forEach((malha, i) => {
    malha.renderOrder = 9 + i * 0.01;
    malha.frustumCulled = false;
    // Sem teste de profundidade: a bandeira aparece mesmo atrás de uma montanha.
    malha.material.depthTest = false;
    malha.material.depthWrite = false;
  });
  return grupo;
}

// Contorno claro: a mesma figura, um pouco maior e pelo avesso.
function materialDeContorno(espessura = 1.1) {
  const material = new THREE.MeshBasicMaterial({ color: CONTORNO, side: THREE.BackSide });
  material.onBeforeCompile = (programa) => {
    programa.vertexShader = programa.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n transformed += normal * ${espessura.toFixed(2)};`,
    );
  };
  material.customProgramCacheKey = () => `contorno ${espessura}`;
  return material;
}

function criarTropa(etapa, { terreno, id, movimentoReduzido }, formacao, desenharFigura) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const parado = etapa.pontos.length === 1;
  const total = etapa.quantos ?? formacao.tamanhos[(etapa.tamanho ?? 2) - 1];
  const fileiras = Math.ceil(total / formacao.colunas);
  const povo = POVOS[etapa.povo];
  const geometria = desenharFigura(povo);
  const corpo = new THREE.InstancedMesh(
    geometria,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    total,
  );
  const contorno = new THREE.InstancedMesh(geometria, materialDeContorno(), total);
  contorno.instanceMatrix = corpo.instanceMatrix;
  corpo.frustumCulled = false;
  contorno.frustumCulled = false;
  const bandeira = criarBandeira(povo.bandeira);
  const objeto = new THREE.Group();
  objeto.add(contorno, corpo, bandeira);

  const estado = { progresso: 0, presenca: 0, tempo: 0 };
  const cabeca = new THREE.Vector3();
  const lugar = new THREE.Vector3();
  const direcao = new THREE.Vector3();
  const escala = new THREE.Vector3();
  const giro = new THREE.Quaternion();
  const matriz = new THREE.Matrix4();
  const CIMA = new THREE.Vector3(0, 1, 0);

  return {
    objeto,
    vista: caminho.vista,
    definirCores() {},

    definir({ progresso, presenca, tempo }) {
      Object.assign(estado, { progresso, presenca, tempo });
      objeto.visible = presenca > 0;
    },

    // As figuras têm tamanho fixo na tela, então o lugar de cada uma depende da câmera.
    ajustarTela(camera, largura, altura) {
      const { progresso, presenca, tempo } = estado;
      if (!presenca) return null;
      const frente = progresso * caminho.comprimento;
      caminho.em(frente, cabeca);
      const pixel = pixelEm(camera, cabeca, altura);
      const passo = formacao.passo * pixel;
      const andando = progresso > 0 && progresso < 1 && !movimentoReduzido.matches;
      for (let i = 0; i < total; i++) {
        const fila = Math.floor(i / formacao.colunas);
        const naFila = Math.min(formacao.colunas, total - fila * formacao.colunas);
        const recuo = fila * passo;
        const s = parado ? 0 : frente - recuo;
        // Quem ainda não saiu do ponto de partida não aparece.
        const visivel = parado || s >= 0 || (fila === 0 && progresso === 0);
        caminho.em(Math.max(s, 0), lugar);
        caminho.direcaoEm(Math.max(s, 0), direcao);
        const lateral = ((i % formacao.colunas) - (naFila - 1) / 2 + (acaso(i, 1) - 0.5) * 0.35) * passo;
        const avanco = (parado ? (fileiras - 1) / 2 - fila : 0) * passo + (acaso(i, 2) - 0.5) * 0.3 * passo;
        lugar.x += direcao.z * lateral + direcao.x * avanco;
        lugar.z += -direcao.x * lateral + direcao.z * avanco;
        lugar.y = caminho.soloEm(lugar);
        if (andando) lugar.y += Math.abs(Math.sin(tempo * formacao.cadencia + acaso(i, 3) * 6)) * formacao.salto * pixel;
        giro.setFromAxisAngle(CIMA, Math.atan2(direcao.x, direcao.z));
        corpo.setMatrixAt(i, matriz.compose(lugar, giro, escala.setScalar(visivel ? pixel * presenca : 0)));
      }
      corpo.instanceMatrix.needsUpdate = true;

      bandeira.position.copy(cabeca);
      bandeira.position.y = caminho.soloEm(cabeca);
      bandeira.quaternion.copy(camera.quaternion);
      bandeira.scale.setScalar(pixel * presenca);
      const p = naTela(bandeira.position, camera, largura, altura);
      return p && {
        id, texto: etapa.nome, opacidade: presenca,
        x0: p.x - 3, x1: p.x + 21, y0: p.y - ALTURA_MASTRO - 2, y1: p.y - ALTURA_MASTRO + 13,
      };
    },
  };
}

const criarExercito = (etapa, contexto) =>
  etapa.figura
    ? criarMarcha(etapa, contexto)
    : criarTropa(etapa, contexto, FORMACOES.exercito, etapa.povo === 'ents' ? figuraArvore : figuraSoldado);

function criarNavios(etapa, contexto) {
  const { desenhar, sozinha } = FIGURAS_NAVIO[etapa.figura ?? 'vela'];
  return criarTropa(sozinha ? { quantos: 1, ...etapa } : etapa, contexto, FORMACOES.navios, desenhar);
}

/* ---------- marcha: uma só personagem a pé ou a cavalo ---------- */

const PORTES = [1, 1.35, 1.75]; // "tamanho" 1, 2 e 3

function criarMarcha(etapa, { terreno, id, movimentoReduzido }) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const modelo = FIGURAS_MARCHA[etapa.figura];
  const { corpo, brasas, partes = [] } = modelo.criar();
  const porte = PORTES[(etapa.tamanho ?? 1) - 1];
  const tinta = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const tintaContorno = materialDeContorno(0.7 / porte);
  const figura = new THREE.Group();
  const peca = (geometria) => {
    const malha = new THREE.Mesh(geometria, tinta);
    malha.add(new THREE.Mesh(geometria, tintaContorno));
    figura.add(malha);
    return malha;
  };
  peca(corpo);
  if (brasas) figura.add(new THREE.Mesh(brasas, new THREE.MeshBasicMaterial({ vertexColors: true })));
  const moveis = partes.map(({ geometria, pivo }) => {
    const malha = peca(geometria);
    malha.position.set(...pivo);
    return malha;
  });
  figura.traverse((o) => {
    o.frustumCulled = false;
  });

  const estado = { progresso: 0, presenca: 0, tempo: 0 };
  const direcao = new THREE.Vector3();

  return {
    objeto: figura,
    vista: caminho.vista,
    definirCores() {},

    definir({ progresso, presenca, tempo }) {
      Object.assign(estado, { progresso, presenca, tempo });
      figura.visible = presenca > 0;
    },

    ajustarTela(camera, largura, altura) {
      const { progresso, presenca, tempo } = estado;
      if (!presenca) return null;
      const s = progresso * caminho.comprimento;
      caminho.em(s, figura.position);
      caminho.direcaoEm(s, direcao);
      const pixel = pixelEm(camera, figura.position, altura) * porte;
      const andando = progresso > 0 && progresso < 1 && !movimentoReduzido.matches ? 1 : 0;
      const ciclo = tempo * modelo.cadencia;
      figura.position.y = caminho.soloEm(figura.position) + Math.abs(Math.sin(ciclo)) * (modelo.salto ?? 0) * andando * pixel;
      figura.rotation.y = Math.atan2(direcao.x, direcao.z);
      figura.scale.setScalar(pixel * presenca);
      partes.forEach(({ eixo, fase, amplitude }, k) => {
        moveis[k].rotation[eixo] = Math.sin(ciclo + fase) * amplitude * andando;
      });
      const p = naTela(figura.position, camera, largura, altura);
      const r = modelo.raio * porte * 0.8;
      return p && { id, texto: etapa.nome, opacidade: presenca, x0: p.x - r, x1: p.x + r, y0: p.y - r * (modelo.perfil ?? 1.4), y1: p.y + r * 0.35 };
    },
  };
}

/* ---------- voo: criaturas (ou um navio encantado) que cruzam o céu ---------- */

const ALTITUDE_VOO = 5; // unidades da cena acima do solo
const QUEDA = 0.78; // com "queda", parte do percurso em que a figura começa a cair

function criarVoo(etapa, { terreno, id, movimentoReduzido }) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const modelo = FIGURAS_VOO[etapa.figura];
  const quantos = etapa.quantos ?? 1;
  const altitude = etapa.altitude ?? ALTITUDE_VOO;
  const tinta = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const tintaSombra = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false });
  const corpo = modelo.corpo();
  const asaDireita = modelo.asa?.();
  const disco = new THREE.CircleGeometry(modelo.raio * 0.55, 20).rotateX(-Math.PI / 2);
  const objeto = new THREE.Group();
  const bando = Array.from({ length: quantos }, () => {
    const figura = new THREE.Group();
    figura.add(new THREE.Mesh(corpo, tinta));
    const asas = asaDireita ? [1, -1].map((lado) => {
      const malha = new THREE.Mesh(asaDireita, tinta);
      malha.scale.x = lado;
      figura.add(malha);
      return malha;
    }) : [];
    const sombra = new THREE.Mesh(disco, tintaSombra);
    sombra.renderOrder = 3;
    objeto.add(figura, sombra);
    return { figura, asas, sombra };
  });
  objeto.traverse((o) => {
    o.frustumCulled = false;
  });

  const estado = { progresso: 0, presenca: 0, tempo: 0 };
  const cabeca = new THREE.Vector3();
  const direcao = new THREE.Vector3();

  return {
    objeto,
    vista: caminho.vista,
    definirCores() {},

    definir({ progresso, presenca, tempo }) {
      Object.assign(estado, { progresso, presenca, tempo });
      objeto.visible = presenca > 0;
    },

    ajustarTela(camera, largura, altura) {
      const { progresso, presenca } = estado;
      if (!presenca) return null;
      const tempo = movimentoReduzido.matches ? 0 : estado.tempo;
      const caindo = etapa.queda ? limitar((progresso - QUEDA) / (1 - QUEDA), 0, 1) : 0;
      caminho.em(progresso * caminho.comprimento, cabeca);
      caminho.direcaoEm(progresso * caminho.comprimento, direcao);
      const pixel = pixelEm(camera, cabeca, altura);
      bando.forEach(({ figura, asas, sombra }, i) => {
        // Bando em cunha atrás de quem vai na frente.
        const lado = i % 2 ? 1 : -1;
        const fila = Math.ceil(i / 2) * modelo.raio * 1.7 * pixel;
        figura.position.copy(cabeca);
        figura.position.x += direcao.z * lado * fila - direcao.x * fila;
        figura.position.z += -direcao.x * lado * fila - direcao.z * fila;
        const solo = caminho.soloEm(figura.position);
        sombra.position.copy(figura.position).setY(solo + 0.15);
        figura.position.y += altitude * (1 - caindo * caindo) + Math.sin(tempo * 1.3 + i * 2) * 0.12;
        figura.rotation.set(caindo * 0.9, Math.atan2(direcao.x, direcao.z), caindo * 2.2, 'YXZ');
        const abertura = modelo.bater ? Math.sin(tempo * modelo.bater + i * 1.7) * 0.5 * (1 - caindo) + 0.12 : 0;
        asas.forEach((malha, j) => {
          malha.rotation.z = j ? -abertura : abertura;
        });
        figura.scale.setScalar(pixel * presenca);
        sombra.scale.setScalar(pixel * presenca);
      });
      const p = naTela(bando[0].figura.position, camera, largura, altura);
      const r = modelo.raio * 0.7;
      return p && { id, texto: etapa.nome, opacidade: presenca, x0: p.x - r, x1: p.x + r, y0: p.y - r * 0.7, y1: p.y + r * 0.7 };
    },
  };
}

/* ---------- fogo: chamas que se espalham por uma área ou ao longo de um caminho ---------- */

function geometriaChama() {
  const perfil = [[0, 0], [3.6, 3], [2.8, 7], [0, 16]].map((p) => new THREE.Vector2(...p));
  const chama = new THREE.LatheGeometry(perfil, 6).toNonIndexed();
  const altura = chama.attributes.position;
  const tons = ['#ffe28c', '#f59a22', '#b92a16'].map((c) => new THREE.Color(c));
  const cor = new THREE.Color();
  const cores = [];
  for (let i = 0; i < altura.count; i++) {
    const h = altura.getY(i) / 16;
    if (h < 0.4) cor.lerpColors(tons[0], tons[1], h / 0.4);
    else cor.lerpColors(tons[1], tons[2], (h - 0.4) / 0.6);
    cores.push(cor.r, cor.g, cor.b);
  }
  chama.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  return chama;
}

function criarFogo(etapa, { terreno, construcoes, movimentoReduzido }) {
  const emLinha = Boolean(etapa.pontos);
  const caminho = criarCaminho(etapa.pontos ?? [[etapa.x, etapa.y]], terreno);
  const raio = (etapa.raio ?? 10) / MILHAS_POR_UNIDADE;
  const total = Math.round(emLinha ? limitar(caminho.comprimento * 2.2, 16, 110) : limitar(raio * raio * 4, 7, 90));
  const direcao = new THREE.Vector3();
  // Cada chama tem um lugar e um momento de acender, de 0 a 1.
  const chamas = Array.from({ length: total }, (_, i) => {
    const parte = (i + 0.5) / total;
    const lugar = new THREE.Vector3();
    if (emLinha) {
      caminho.em(parte * caminho.comprimento, lugar);
      caminho.direcaoEm(parte * caminho.comprimento, direcao);
      const lateral = (acaso(i, 5) - 0.5) * 2 * raio;
      lugar.x += direcao.z * lateral;
      lugar.z -= direcao.x * lateral;
    } else {
      const angulo = i * 2.39996; // espiral de girassol: cobre a área sem repetir
      lugar.copy(caminho.pontos[0]);
      lugar.x += Math.cos(angulo) * Math.sqrt(parte) * raio;
      lugar.z += Math.sin(angulo) * Math.sqrt(parte) * raio;
    }
    return { lugar, acende: parte * 0.88, tamanho: 0.7 + acaso(i, 6) * 0.65, fase: acaso(i, 7) * 6.28 };
  });
  const objeto = new THREE.InstancedMesh(geometriaChama(), new THREE.MeshBasicMaterial({ vertexColors: true }), total);
  objeto.frustumCulled = false;

  const estado = { progresso: 0, presenca: 0, tempo: 0 };
  const matriz = new THREE.Matrix4();
  const escala = new THREE.Vector3();
  const PE = new THREE.Quaternion();

  return {
    objeto,
    vista: emLinha ? caminho.vista : () => ({ x: etapa.x, y: etapa.y, distancia: limitar(raio * 5 + 25, 35, 160) }),
    definirCores() {},

    definir({ progresso, presenca, tempo }) {
      Object.assign(estado, { progresso, presenca, tempo });
      objeto.visible = presenca > 0;
      if (etapa.derruba) construcoes.ruir(etapa.derruba, progresso);
    },

    ajustarTela(camera, largura, altura) {
      const { progresso, presenca } = estado;
      if (!presenca) return;
      const tempo = movimentoReduzido.matches ? 0 : estado.tempo;
      const pixel = pixelEm(camera, chamas[Math.floor(total / 2)].lugar, altura);
      chamas.forEach(({ lugar, acende, tamanho, fase }, i) => {
        const acesa = limitar((progresso - acende) / 0.12, 0, 1) * presenca * tamanho * pixel;
        const tremor = Math.sin(tempo * 9 + fase) * 0.16 + Math.sin(tempo * 14.3 + fase * 2) * 0.09;
        escala.set(acesa * (1 - tremor * 0.4), acesa * (1 + tremor), acesa * (1 - tremor * 0.4));
        lugar.y = Math.max(caminho.soloEm(lugar), construcoes.telhadoEm(lugar)); // arde sobre os telhados
        objeto.setMatrixAt(i, matriz.compose(lugar, PE, escala));
      });
      objeto.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ---------- sombra: a Antiluz de Ungoliant, uma nuvem que engole a luz ---------- */

const VAPORES = 46;

// Cada vapor se desfaz nas bordas, para a nuvem não mostrar bolas.
function materialDeVapor() {
  const material = new THREE.MeshLambertMaterial({ color: '#08060d', transparent: true, depthWrite: false });
  material.onBeforeCompile = (programa) => {
    programa.fragmentShader = programa.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float miolo = abs(dot(normalize(vNormal), normalize(vViewPosition)));
      diffuseColor.a *= 0.42 * miolo * miolo;
      #include <opaque_fragment>`,
    );
  };
  return material;
}

function criarSombra(etapa, { terreno, movimentoReduzido }) {
  const caminho = criarCaminho(etapa.pontos ?? [[etapa.x, etapa.y]], terreno);
  const raio = (etapa.raio ?? 30) / MILHAS_POR_UNIDADE;
  const objeto = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 18, 12),
    materialDeVapor(),
    VAPORES,
  );
  objeto.frustumCulled = false;
  objeto.renderOrder = 5;
  const centro = new THREE.Vector3();
  const lugar = new THREE.Vector3();
  const escala = new THREE.Vector3();
  const matriz = new THREE.Matrix4();
  const PE = new THREE.Quaternion();

  return {
    objeto,
    vista: etapa.pontos ? caminho.vista : () => ({ x: etapa.x, y: etapa.y, distancia: limitar(raio * 5 + 25, 35, 160) }),
    definirCores() {},
    ajustarTela() {},

    definir({ progresso, presenca, tempo: agora }) {
      objeto.visible = presenca > 0;
      if (!presenca) return;
      const tempo = movimentoReduzido.matches ? 0 : agora;
      // Parada, a nuvem cresce; em marcha, já sai inteira.
      const alcance = raio * presenca * (etapa.pontos ? 1 : 0.35 + 0.65 * progresso);
      caminho.em(progresso * caminho.comprimento, centro);
      for (let i = 0; i < VAPORES; i++) {
        const r = Math.sqrt((i + 0.5) / VAPORES);
        const angulo = i * 2.39996 + tempo * 0.22 * (i % 2 ? 1 : -0.7);
        lugar.set(centro.x + Math.cos(angulo) * r * alcance, 0, centro.z + Math.sin(angulo) * r * alcance);
        const vulto = alcance * (0.34 + acaso(i, 17) * 0.2) * (1.1 - r * 0.5);
        lugar.y = caminho.soloEm(lugar) + vulto * (0.25 + acaso(i, 18) * 0.8 * (1 - r * 0.6) + Math.sin(tempo * 0.8 + i) * 0.08);
        objeto.setMatrixAt(i, matriz.compose(lugar, PE, escala.set(vulto, vulto * 0.72, vulto)));
      }
      objeto.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ---------- erupção: brasas e fumaça que saem de um cume ---------- */

const BRASAS = 46;
const NUVENS = 18;

function criarErupcao(etapa, { terreno, movimentoReduzido }) {
  const caminho = criarCaminho([[etapa.x, etapa.y]], terreno);
  const forca = etapa.forca ?? 1;
  const poeira = etapa.brasas === false; // desmoronamento: só a nuvem, cor de terra
  const brasas = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(0.3),
    new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    BRASAS,
  );
  const nuvens = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }),
    NUVENS,
  );
  const cor = new THREE.Color();
  for (let i = 0; i < BRASAS; i++) brasas.setColorAt(i, cor.set(['#ffd45e', '#ff9124', '#e8431a'][i % 3]));
  for (let i = 0; i < NUVENS; i++) nuvens.setColorAt(i, cor.set((poeira ? ['#a3927a', '#8b7a64', '#bcab90'] : ['#4a4144', '#5d5253', '#38302f'])[i % 3]));
  const objeto = new THREE.Group();
  objeto.add(brasas, nuvens);
  brasas.visible = !poeira;
  brasas.frustumCulled = false;
  nuvens.frustumCulled = false;

  const matriz = new THREE.Matrix4();
  const lugar = new THREE.Vector3();
  const escala = new THREE.Vector3();
  const giro = new THREE.Quaternion();
  const EIXO = new THREE.Vector3(0.6, 0.8, 0).normalize();
  const fracao = (n) => n - Math.floor(n);

  return {
    objeto,
    vista: () => ({ x: etapa.x, y: etapa.y, distancia: 45 }),
    definirCores() {},
    ajustarTela() {},

    definir({ progresso, presenca, tempo: agora }) {
      objeto.visible = presenca > 0;
      if (!presenca) return;
      const tempo = movimentoReduzido.matches ? 1 : agora;
      const vigor = presenca * forca * suave(limitar(progresso * 4, 0, 1));
      const [{ x, z }] = caminho.pontos;
      const boca = caminho.soloEm(caminho.pontos[0]);
      for (let i = 0; i < BRASAS; i++) {
        const u = fracao(tempo / (1.3 + acaso(i, 8) * 0.8) + acaso(i, 9));
        const angulo = acaso(i, 10) * 6.283;
        const alcance = (0.6 + acaso(i, 11) * 2.8) * u * vigor;
        const subida = (6 + acaso(i, 12) * 5) * u - 9 * u * u;
        lugar.set(x + Math.cos(angulo) * alcance, boca + subida * vigor, z + Math.sin(angulo) * alcance);
        giro.setFromAxisAngle(EIXO, u * 9);
        brasas.setMatrixAt(i, matriz.compose(lugar, giro, escala.setScalar(vigor * (1.3 - u))));
      }
      for (let i = 0; i < NUVENS; i++) {
        const u = fracao(tempo / 6 + i / NUVENS);
        lugar.set(
          x + (acaso(i, 13) - 0.5) * 1.6 + u * u * 4,
          boca + 0.4 + u * 9 * Math.min(1, vigor),
          z + (acaso(i, 14) - 0.5) * 1.6 - u * u * 1.5,
        );
        giro.setFromAxisAngle(EIXO, i + u);
        // Cresce ao subir e se desfaz no alto.
        nuvens.setMatrixAt(i, matriz.compose(lugar, giro, escala.setScalar(vigor * (0.4 + u * 1.5) * Math.min(1, (1 - u) * 4))));
      }
      brasas.instanceMatrix.needsUpdate = true;
      nuvens.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ---------- onda: muralha de água que avança por um caminho ---------- */

function criarOnda(etapa, { terreno }) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const meia = (etapa.largura ?? 200) / MILHAS_POR_UNIDADE / 2;
  const altura = etapa.altura ?? 5;
  // Perfil da crista: [para a frente, para cima, cor].
  const perfil = [
    [-7, 0, '#4f8f92'], [-4, 0.28, '#478a8f'], [-1.6, 0.72, '#3a7a84'], [0, 0.97, '#e9f3ee'],
    [1.1, 1, '#ffffff'], [1.7, 0.84, '#e3f0ea'], [1.1, 0.6, '#2d6674'], [0.8, 0.3, '#28596a'], [1.5, 0, '#dcebe4'],
  ];
  const SEGMENTOS = 44;
  const vertices = [];
  const cores = [];
  const cor = new THREE.Color();
  const canto = (i, j) => {
    const v = (i / SEGMENTOS) * 2 - 1;
    const ponta = Math.sqrt(Math.max(0, 1 - v * v)); // some nas pontas
    const [z, y, tinta] = perfil[j];
    vertices.push(v * meia, y * ponta * altura * (0.9 + acaso(i, 15) * 0.2), z * (0.4 + ponta * 0.6) - v * v * meia * 0.3);
    cor.set(tinta);
    cores.push(cor.r, cor.g, cor.b);
  };
  for (let i = 0; i < SEGMENTOS; i++) {
    for (let j = 0; j < perfil.length - 1; j++) {
      for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) canto(i + a, j + b);
    }
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  geometria.computeVertexNormals();
  const objeto = new THREE.Mesh(
    geometria,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
  );
  objeto.frustumCulled = false;
  const direcao = new THREE.Vector3();

  return {
    objeto,
    vista: caminho.vista,
    definirCores() {},
    ajustarTela() {},

    definir({ progresso, presenca }) {
      const s = progresso * caminho.comprimento;
      const crista = suave(limitar(progresso / 0.25, 0, 1)) * suave(limitar((1 - progresso) / 0.15, 0, 1));
      objeto.visible = presenca > 0 && crista > 0;
      caminho.em(s, objeto.position).setY(-0.05);
      caminho.direcaoEm(s, direcao);
      objeto.rotation.y = Math.atan2(direcao.x, direcao.z);
      objeto.scale.y = Math.max(0.001, crista);
    },
  };
}

/* ---------- afundar: uma camada do relevo desce para o mar; com "ergue", sai dele ---------- */

function criarAfundamento(etapa, { terreno }) {
  return {
    objeto: new THREE.Object3D(),
    vista: () => null,
    definirCores() {},
    ajustarTela() {},
    definir({ progresso }) {
      terreno.definirSubmersao(etapa.camada, Math.pow(etapa.ergue ? 1 - progresso : progresso, 1.6));
    },
  };
}

/* ---------- tipos de etapa e conferência do JSON ---------- */

const numero = Number.isFinite;
const opcoes = (grupo) => Object.keys(grupo).join(', ');

// Regras de conferência. Cada uma devolve o problema encontrado ou nada.
const comPontos = (minimo) => ({ pontos }) => {
  const validos = Array.isArray(pontos) && pontos.length >= minimo && pontos.every((p) => numero(p?.[0]) && numero(p?.[1]));
  if (!validos) return minimo > 1 ? '"pontos" precisa de pelo menos dois pares [x, y]' : '"pontos" precisa de um ou mais pares [x, y]';
};
const comCentro = ({ x, y }) => (numero(x) && numero(y) ? undefined : 'faltam "x" e "y"');
const pontosOuCentro = (etapa) => (etapa.pontos ? comPontos(2)(etapa) : comCentro(etapa));
const deLista = (campo, grupo, opcional) => (etapa) => {
  if (opcional && etapa[campo] === undefined) return undefined;
  return Object.hasOwn(grupo, etapa[campo]) ? undefined : `"${campo}" deve ser um destes: ${opcoes(grupo)}`;
};
const deTamanho = ({ tamanho = 2 }) => ([1, 2, 3].includes(tamanho) ? undefined : '"tamanho" deve ser 1, 2 ou 3');
const positivos = (...campos) => (etapa) => {
  const errado = campos.find((campo) => etapa[campo] !== undefined && !(etapa[campo] > 0));
  return errado && `"${errado}" deve ser um número maior que zero`;
};

const inteiro = (campo) => (etapa) =>
  etapa[campo] === undefined || (Number.isInteger(etapa[campo]) && etapa[campo] > 0) ? undefined : `"${campo}" deve ser um número inteiro maior que zero`;

const lugarConhecido = (campo) => (etapa, evento, terreno, ids) =>
  etapa[campo] === undefined || ids.has(etapa[campo]) ? undefined : `"${campo}" cita um lugar que não existe: ${etapa[campo]}`;
const deZeroAUm = (valor) => valor === undefined || (valor >= 0 && valor <= 1);

// Valem para qualquer etapa.
const REGRAS_GERAIS = [
  lugarConhecido('arruina'),
  ({ escuridao }) => (deZeroAUm(escuridao) ? undefined : '"escuridao" deve ir de 0 a 1'),
];

// Tipos aceitos em eventos.json. `criar(etapa, contexto)` devolve
// { objeto, vista(progresso), definir({ progresso, presenca, tempo, atual }), definirCores(cores), ajustarTela(...) }.
const TIPOS = {
  rota: { criar: criarRota, regras: [comPontos(2), deLista('marca', MARCAS, true)] },
  exercito: {
    criar: criarExercito,
    regras: [
      comPontos(1),
      (etapa) => (etapa.figura ? deLista('figura', FIGURAS_MARCHA) : deLista('povo', POVOS))(etapa),
      deTamanho,
      inteiro('quantos'),
    ],
  },
  navios: {
    criar: criarNavios,
    regras: [comPontos(1), deLista('povo', POVOS), deLista('figura', FIGURAS_NAVIO, true), deTamanho, inteiro('quantos')],
  },
  voo: { criar: criarVoo, regras: [comPontos(2), deLista('figura', FIGURAS_VOO), inteiro('quantos'), positivos('altitude')] },
  fogo: { criar: criarFogo, regras: [pontosOuCentro, positivos('raio'), lugarConhecido('derruba')] },
  sombra: { criar: criarSombra, regras: [pontosOuCentro, positivos('raio')] },
  erupcao: { criar: criarErupcao, regras: [comCentro, positivos('forca')] },
  onda: { criar: criarOnda, regras: [comPontos(2), positivos('largura', 'altura')], someNoFim: true },
  afundar: {
    criar: criarAfundamento,
    regras: [
      ({ camada }, evento, terreno) =>
        terreno.temCamada(camada, evento.era) ? undefined : `a camada "${camada}" não existe nesta era de relevo.json`,
    ],
  },
};

// "exército" e "exercito" valem o mesmo.
const semAcento = (texto) => String(texto).normalize('NFD').replace(/\p{M}/gu, '');
const tipoDe = (etapa) => {
  const nome = semAcento(etapa.tipo);
  return Object.hasOwn(TIPOS, nome) ? TIPOS[nome] : null;
};

/** Devolve a lista de problemas do evento; vazia se ele pode ser reproduzido. `ids` são os lugares que existem. */
export function conferirEvento(evento, terreno, ids) {
  const erros = [];
  for (const campo of ['lugares', 'ruinas']) {
    const citados = evento[campo] ?? [];
    if (!Array.isArray(citados)) {
      erros.push(`"${campo}" deve ser uma lista de ids`);
      continue;
    }
    const estranhos = citados.filter((id) => !ids.has(id));
    if (estranhos.length) erros.push(`"${campo}" cita o que não existe em lugares.json: ${estranhos.join(', ')}`);
  }
  if (!deZeroAUm(evento.escuridao)) erros.push('"escuridao" deve ir de 0 a 1');
  const { oeste, leste, norte, sul } = terreno.limitesDaEra(evento.era);
  for (const campo of ['id', 'titulo', 'data', 'descricao']) {
    if (typeof evento[campo] !== 'string' || !evento[campo]) erros.push(`falta "${campo}"`);
  }
  if (!ERAS.includes(evento.era)) erros.push('"era" deve ser 0, 1, 2 ou 3');
  if (!(evento.duracao > 0)) erros.push('"duracao" deve ser um número de segundos maior que zero');
  if (!numero(evento.foco?.x) || !numero(evento.foco?.y)) erros.push('"foco" precisa de "x" e "y"');
  if (!Array.isArray(evento.etapas) || !evento.etapas.length) return [...erros, '"etapas" está vazia'];

  evento.etapas.forEach((etapa, i) => {
    const erro = (texto) => erros.push(`etapa ${i + 1}: ${texto}`);
    if (!etapa) {
      erro('está vazia');
      return;
    }
    const { inicio, fim, ate } = etapa;
    if (!(inicio >= 0 && fim > inicio && fim <= evento.duracao)) {
      erro('"inicio" e "fim" devem estar em ordem e dentro da duração');
    }
    if (ate !== undefined && !(ate > inicio)) erro('"ate" deve vir depois de "inicio"');
    if (i && inicio < evento.etapas[i - 1]?.inicio) erro('as etapas devem estar em ordem de "inicio"');
    const tipo = tipoDe(etapa);
    if (!tipo) {
      erro(`tipo "${etapa.tipo}" não existe; use ${opcoes(TIPOS)}`);
      return;
    }
    const problemas = [...tipo.regras, ...REGRAS_GERAIS].map((regra) => regra(etapa, evento, terreno, ids)).filter(Boolean);
    problemas.forEach(erro);
    const pontos = etapa.pontos ?? (numero(etapa.x) ? [[etapa.x, etapa.y]] : []);
    if (!problemas.length && pontos.some(([x, y]) => x < oeste || x > leste || y < norte || y > sul)) {
      erro('há pontos fora do mapa');
    }
  });
  return erros;
}

/* ---------- animação de um evento ---------- */

function criarAnimacao(evento, { terreno, construcoes, ambiente, movimentoReduzido }) {
  const grupo = new THREE.Group();
  const marcas = new Map();
  const marcaDe = (nome) => {
    if (!marcas.has(nome)) {
      marcas.set(nome, criarMarca(nome));
      grupo.add(marcas.get(nome).grupo);
    }
    return marcas.get(nome);
  };
  const etapas = evento.etapas.map((dados, id) => {
    const tipo = tipoDe(dados);
    const desenho = tipo.criar(dados, { terreno, construcoes, marcaDe, id, movimentoReduzido });
    grupo.add(desenho.objeto);
    return {
      dados,
      desenho,
      ate: dados.ate ?? (tipo.someNoFim ? dados.fim : Infinity),
      marca: tipo === TIPOS.rota ? (dados.marca ?? 'ponto') : null,
    };
  });
  // Lugares que o evento deixa em ruínas, com o instante: o meio da etapa, ou desde o começo.
  const quedas = new Map((evento.ruinas ?? []).map((id) => [id, -1]));
  for (const { arruina, inicio, fim } of evento.etapas) if (arruina) quedas.set(arruina, (inicio + fim) / 2);
  for (const id of quedas.keys()) construcoes.adiantarRuina(id);
  // Só etapas com texto ou foco conduzem a câmera; as outras são acompanhamento.
  const conduzem = etapas.filter(({ dados }) => dados.texto || dados.foco);
  const vistaGeral = { ...VISTA_PADRAO, ...evento.foco };

  const progresso = ({ inicio, fim }, tempo) => suave(limitar((tempo - inicio) / (fim - inicio), 0, 1));
  const presenca = ({ dados, ate }, tempo) =>
    tempo < dados.inicio ? 0 : Math.min(limitar((tempo - dados.inicio) / PASSAGEM, 0, 1), limitar(1 - (tempo - ate) / PASSAGEM, 0, 1));

  return {
    grupo,

    /** Etapa cuja legenda vale no instante dado, ou null antes da primeira. */
    etapaEm: (tempo) => evento.etapas.findLast((etapa) => etapa.texto && tempo >= etapa.inicio) ?? null,

    definirTempo(tempo) {
      let escuridao = evento.escuridao ?? 0;
      for (const { dados } of etapas) {
        if (dados.escuridao !== undefined) escuridao = misturar(escuridao, dados.escuridao, progresso(dados, tempo));
      }
      ambiente.escurecer(escuridao);
      for (const [id, instante] of quedas) construcoes.arruinar(id, tempo >= instante);

      // Cada marca fica com a última rota que a usa; antes de tudo, espera no ponto de partida.
      const donas = new Map();
      if (tempo < etapas[0].dados.inicio && etapas[0].marca) donas.set(etapas[0].marca, etapas[0]);
      for (const etapa of etapas) {
        if (etapa.marca && tempo >= etapa.dados.inicio) donas.set(etapa.marca, etapa);
      }
      for (const marca of marcas.values()) {
        marca.esconder();
        marca.balancar(movimentoReduzido.matches ? 0 : tempo);
      }
      for (const etapa of etapas) {
        etapa.desenho.definir({
          progresso: progresso(etapa.dados, tempo),
          presenca: presenca(etapa, tempo),
          tempo,
          atual: donas.get(etapa.marca) === etapa && tempo < etapa.ate,
        });
      }
    },

    /** Enquadramento da câmera no instante dado, em milhas. */
    vistaEm(tempo) {
      if (movimentoReduzido.matches) return vistaGeral;
      let vista = vistaGeral;
      for (const { dados, desenho } of conduzem) {
        if (tempo <= dados.inicio) break;
        const sugerida = desenho.vista(progresso(dados, tempo)) ?? vistaGeral;
        const destino = { ...VISTA_PADRAO, ...sugerida, ...dados.foco };
        const passagem = Math.min(APROXIMACAO, (dados.fim - dados.inicio) * 0.6);
        const s = suave(limitar((tempo - dados.inicio) / passagem, 0, 1));
        vista = {
          x: misturar(vista.x, destino.x, s),
          y: misturar(vista.y, destino.y, s),
          distancia: vista.distancia * Math.pow(destino.distancia / vista.distancia, s),
          inclinacao: misturar(vista.inclinacao, destino.inclinacao, s),
          giro: misturar(vista.giro, destino.giro, s),
        };
      }
      return vista;
    },

    definirCores(cores) {
      for (const { desenho } of etapas) desenho.definirCores(cores);
    },

    /** Devolve as áreas da tela cobertas por marcas, bandeiras e criaturas, com os seus nomes. */
    ajustarTela(camera, largura, altura) {
      const caixas = etapas.map(({ desenho }) => desenho.ajustarTela(camera, largura, altura));
      for (const marca of marcas.values()) {
        marca.ajustarTela(camera, altura);
        caixas.push(marca.caixa(camera, largura, altura));
      }
      return caixas.filter(Boolean);
    },

    descartar() {
      for (const { derruba } of evento.etapas) if (derruba) construcoes.ruir(derruba, 0);
      for (const id of quedas.keys()) construcoes.arruinar(id, false);
      ambiente.escurecer(0);
      grupo.traverse((objeto) => {
        objeto.geometry?.dispose();
        objeto.material?.dispose();
        if (objeto.isInstancedMesh) objeto.dispose();
      });
    },
  };
}

/* ---------- reprodutor: o relógio da animação ---------- */

/**
 * Controla o evento aberto. A cada mudança chama `aoMudar` com
 * { evento, tempo, tocando, seguindo, etapa }, ou com null quando o evento é fechado.
 */
export function criarReprodutor({ cena, terreno, construcoes, ambiente, camera, movimentoReduzido, preparar }) {
  let evento = null;
  let animacao = null;
  let cores = null;
  let tempo = 0;
  let tocando = false;
  let seguindo = true;
  let pendente = false; // algo mudou e a cena precisa ser redesenhada

  const api = {
    aoMudar: () => {},

    abrir(novo) {
      api.fechar();
      evento = novo;
      animacao = criarAnimacao(evento, { terreno, construcoes, ambiente, movimentoReduzido });
      animacao.definirCores(cores);
      cena.add(animacao.grupo);
      preparar(animacao.grupo);
      tempo = 0;
      seguindo = true;
      // Com movimento reduzido, a animação só começa quando a pessoa pedir.
      tocando = !movimentoReduzido.matches;
      aplicar();
    },

    fechar() {
      if (!evento) return;
      cena.remove(animacao.grupo);
      animacao.descartar();
      evento = null;
      animacao = null;
      tocando = false;
      camera.pararDeSeguir();
      pendente = true;
      api.aoMudar(null);
    },

    alternar() {
      if (!evento) return;
      if (!tocando && tempo >= evento.duracao) api.irPara(0);
      tocando = !tocando;
      avisar();
    },

    irPara(novoTempo) {
      if (!evento) return;
      const salto = Math.abs(novoTempo - tempo);
      tempo = limitar(novoTempo, 0, evento.duracao);
      if (tempo >= evento.duracao) tocando = false;
      aplicar(salto > 1);
    },

    acompanhar(valor) {
      seguindo = valor;
      if (!valor) camera.pararDeSeguir();
      aplicar();
    },

    definirCores(novas) {
      cores = novas;
      animacao?.definirCores(cores);
    },

    /** Avança o relógio. Devolve true se a cena precisa ser redesenhada. */
    atualizar(dt) {
      if (tocando) {
        tempo = Math.min(tempo + dt, evento.duracao);
        if (tempo >= evento.duracao) tocando = false;
        aplicar();
      }
      const mudou = pendente;
      pendente = false;
      return mudou;
    },

    /** Chamar antes de desenhar, já com a câmera no lugar. Devolve as áreas cobertas por marcas. */
    ajustarTela: (cameraAtual, largura, altura) => animacao?.ajustarTela(cameraAtual, largura, altura) ?? [],
  };

  function avisar() {
    api.aoMudar({ evento, tempo, tocando, seguindo, etapa: animacao.etapaEm(tempo) });
  }

  function aplicar(salto = false) {
    animacao.definirTempo(tempo);
    if (seguindo) camera.seguir(animacao.vistaEm(tempo), salto);
    pendente = true;
    avisar();
  }

  // Mexer no mapa durante o evento solta a câmera, sem parar a animação.
  camera.aoSoltar = () => {
    seguindo = false;
    if (evento) avisar();
  };

  return api;
}
