// O que as rotas têm em comum: o caminho apoiado no relevo, a linha que avança por ele e a marca na ponta.

import * as THREE from 'three';

const { clamp: limitar } = THREE.MathUtils;

const SEGUIR_MARCA = 0.7; // 0: câmera no centro da rota; 1: câmera colada na marca

// Unidades da cena que ocupam um pixel da tela, na distância do ponto.
export const pixelEm = (camera, ponto, altura) =>
  (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(ponto)) / altura;

const projetado = new THREE.Vector3();
export function naTela(ponto, camera, largura, altura) {
  projetado.copy(ponto).project(camera);
  if (projetado.z > 1) return null;
  return { x: ((projetado.x + 1) / 2) * largura, y: ((1 - projetado.y) / 2) * altura };
}

/* ---------- caminho: curva suave pelos pontos do JSON, apoiada no relevo ---------- */

const ALTURA_CAMINHO = 0.12;
export const PASSO_CAMINHO = 0.35; // unidades entre amostras
const VIZINHAS = 5; // amostras de cada lado que suavizam a altura

/** Põe os pontos sobre o relevo: passa por cima das facetas em vez de repetir cada quina delas. */
export function apoiar(pontos, soloEm) {
  const solo = pontos.map(soloEm);
  pontos.forEach((p, i) => {
    const perto = solo.slice(Math.max(0, i - VIZINHAS), i + VIZINHAS + 1);
    const media = perto.reduce((soma, h) => soma + h, 0) / perto.length;
    p.y = Math.max(media, solo[i]) + ALTURA_CAMINHO;
  });
}

export function criarCaminho(pontosEmMilhas, terreno) {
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
  apoiar(pontos, soloEm);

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

/* ---------- linha que avança pelo relevo ---------- */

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
      desvio: { value: 0 }, // pixels para o lado, para linhas que fazem o mesmo caminho
    },
    // A largura é fixa em pixels, para a linha ser legível em qualquer zoom.
    vertexShader: /* glsl */ `
      #define LARGURA 8.0
      uniform vec2 tela;
      uniform float desvio;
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
        gl_Position = vec4(a.xy + vec2(-d.y, d.x) * (lado * LARGURA + desvio * 2.0) / tela * a.w, perto.z / perto.w * a.w, a.w);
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

/** Faixa que acompanha os pontos. `percursos` diz até onde a linha foi em cada um deles. */
export function criarLinha(pontos, percursos, desvio = 0) {
  const ultimo = pontos.length - 1;
  const posicoes = [];
  const direcoes = [];
  const lados = [];
  const distancias = [];
  const indices = [];
  const direcao = new THREE.Vector3();
  pontos.forEach((p, i) => {
    direcao.subVectors(pontos[Math.min(i + 1, ultimo)], pontos[Math.max(i - 1, 0)]).normalize();
    for (const lado of [-1, 1]) {
      posicoes.push(p.x, p.y, p.z);
      direcoes.push(direcao.x, direcao.y, direcao.z);
      lados.push(lado);
      distancias.push(percursos[i]);
    }
    if (i) indices.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
  geometria.setAttribute('direcao', new THREE.Float32BufferAttribute(direcoes, 3));
  geometria.setAttribute('lado', new THREE.Float32BufferAttribute(lados, 1));
  geometria.setAttribute('percurso', new THREE.Float32BufferAttribute(distancias, 1));
  geometria.setIndex(indices);

  const material = criarMaterialRota();
  const { ate, alfa, cor, halo, tela } = material.uniforms;
  material.uniforms.desvio.value = desvio;
  const linha = new THREE.Mesh(geometria, material);
  linha.renderOrder = 4;
  linha.frustumCulled = false;
  return {
    objeto: linha,
    definir(limite, presenca = 1) {
      linha.visible = limite > percursos[0] && presenca > 0;
      ate.value = limite;
      alfa.value = presenca;
    },
    definirCores(traco, contorno) {
      cor.value.set(traco);
      halo.value.set(contorno);
    },
    ajustarTela(largura, altura) {
      tela.value.set(largura, altura);
    },
  };
}

/* ---------- marcas: o que se move na ponta de uma rota ---------- */

const ALTURA_HASTE = 11; // pixels

// As marcas são modeladas em pixels e viradas para a câmera a cada quadro.
export const MARCAS = {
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
  // Uma Silmaril: pedra que brilha com luz própria.
  silmaril() {
    const corpo = new THREE.Group();
    corpo.add(
      new THREE.Mesh(new THREE.OctahedronGeometry(12.5, 1), new THREE.MeshBasicMaterial({ color: '#3a4a78', side: THREE.BackSide })),
      new THREE.Mesh(new THREE.OctahedronGeometry(10.5, 1), new THREE.MeshPhongMaterial({ color: '#dff0ff', emissive: '#93a8c8', specular: '#ffffff', shininess: 60, flatShading: true })),
    );
    corpo.position.y = ALTURA_HASTE + 11;
    return { corpo, raio: 13, balanco: 0.9 };
  },
  ponto(cor = '#a8323f') {
    const corpo = new THREE.Group();
    corpo.add(
      new THREE.Mesh(new THREE.SphereGeometry(7.4, 24, 16), new THREE.MeshBasicMaterial({ color: '#2a1a08', side: THREE.BackSide })),
      new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshPhongMaterial({ color: cor, emissive: new THREE.Color(cor).multiplyScalar(0.35) })),
    );
    corpo.position.y = ALTURA_HASTE + 7;
    return { corpo, raio: 8, balanco: 0 };
  },
};

export function criarMarca(nome, cor) {
  const { corpo, raio, balanco } = MARCAS[nome](cor);
  const alto = corpo.position.y;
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
  for (const malha of corpo.children) malha.renderOrder = 10.5; // depois de todas as hastes, que limpam a profundidade
  // A marca aparece mesmo atrás de uma montanha: limpa a profundidade antes de ser desenhada.
  // "transparent" a coloca na última fila, depois do mar e das linhas.
  haste.material.transparent = true;
  for (const malha of corpo.children) malha.material.transparent = true;
  haste.onBeforeRender = (renderizador) => renderizador.clearDepth();

  return {
    grupo,
    esconder() {
      grupo.visible = false;
    },
    colocar(ponto) {
      grupo.position.copy(ponto);
      grupo.visible = true;
    },
    /** Inclina a haste para a marca ficar a `x` pixels do ponto, ao lado de outras no mesmo lugar. */
    inclinar(x) {
      corpo.position.x = x;
      haste.rotation.z = -Math.atan2(x, alto);
      haste.scale.y = Math.hypot(x, alto) / alto;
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
      const p = naTela(grupo.position, camera, largura, altura);
      if (!p) return null;
      const x = p.x + corpo.position.x;
      const y = p.y - alto;
      return { x0: x - raio, x1: x + raio, y0: y - raio, y1: y + raio };
    },
  };
}
