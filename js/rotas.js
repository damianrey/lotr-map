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
const ALCANCE_DIRECAO = 0.9; // unidades para a frente e para trás que dão a direção da marcha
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

// Unidades que o caminho pode sair da linha do JSON para achar terreno melhor.
const FOLGAS = { terra: 1.4, mar: 1.4, trilha: 0.8 };
const FAIXAS = 7; // desvios testados de cada lado
const PASSO_DESVIO = 0.7;

/**
 * Procura, perto da linha dada, por onde se andaria: por terra ("terra"), pelas gargantas em vez dos cumes
 * e sem entrar na água; por mar ("mar"), longe da praia; em uma viagem ("trilha"), que pode ter trechos de barco, só fugindo dos cumes. As duas pontas ficam onde estão.
 */
function desviar(curva, comprimento, soloEm, meio) {
  const total = Math.max(2, Math.ceil(comprimento / PASSO_DESVIO));
  const linha = curva.getSpacedPoints(total);
  const altura = linha.map(soloEm);
  // Um rio é só pintado no chão: quem navega por ele segue a linha à risca.
  if (meio === 'mar' && altura.filter((h) => h > 0).length > total * 0.4) return linha;
  const largura = FAIXAS * 2 + 1;
  const lado = new THREE.Vector3();
  const ponto = new THREE.Vector3();
  const lugares = [];
  const origem = [];
  let custos = Array.from({ length: largura }, (_, j) => (j === FAIXAS ? 0 : Infinity));
  for (let i = 0; i <= total; i++) {
    lado.subVectors(linha[Math.min(i + 1, total)], linha[Math.max(i - 1, 0)]).setY(0).normalize();
    lado.set(lado.z, 0, -lado.x);
    const folga = Math.min(FOLGAS[meio], Math.min(i, total - i) * PASSO_DESVIO * 0.6);
    const novos = [];
    lugares.push([]);
    origem.push([]);
    for (let j = 0; j < largura; j++) {
      const desvio = ((j - FAIXAS) / FAIXAS) * folga;
      ponto.copy(linha[i]).addScaledVector(lado, desvio);
      lugares[i].push(ponto.clone());
      const h = soloEm(ponto);
      const ruim = meio === 'mar' ? (h > 0 ? 9 : 0) : Math.max(0, h - 0.8) ** 1.5 + (h > 0 || meio === 'trilha' ? 0 : 6);
      let [melhor, de] = [Infinity, j];
      for (let k = Math.max(0, j - 2); k <= Math.min(largura - 1, j + 2); k++) {
        const custo = custos[k] + (i ? (j - k) ** 2 * 0.12 : 0);
        if (custo < melhor) [melhor, de] = [custo, k];
      }
      novos.push(melhor + ruim + desvio * desvio * 0.25);
      origem[i].push(de);
    }
    custos = novos;
  }
  let j = custos.indexOf(Math.min(...custos));
  const achado = [];
  for (let i = total; i >= 0; i--) {
    achado.unshift(lugares[i][j]);
    j = origem[i][j];
  }
  // Desfaz os dentes que a busca em faixas deixa.
  for (let volta = 0; volta < 2; volta++) {
    const antes = achado.map((p) => p.clone());
    for (let i = 1; i < total; i++) achado[i].copy(antes[i]).multiplyScalar(2).add(antes[i - 1]).add(antes[i + 1]).multiplyScalar(0.25);
  }
  return achado;
}

/** Curva pelos pontos dados, em milhas. `meio` ("terra", "mar" ou "trilha") deixa o caminho se ajeitar ao relevo; sem ele, segue a linha à risca. */
export function criarCaminho(pontosEmMilhas, terreno, meio) {
  const { emMilhas } = terreno;
  const soloEm = (p) => {
    const { x, y } = emMilhas(p);
    return terreno.alturaEm(x, y);
  };
  const base = pontosEmMilhas.map(([x, y]) => terreno.paraCena(x, y));
  let pontos = base;
  let comprimento = 0;
  if (base.length > 1) {
    const curvaPor = (nos) => {
      const curva = new THREE.CatmullRomCurve3(nos, false, 'centripetal');
      curva.arcLengthDivisions = nos.length * 40;
      comprimento = curva.getLength();
      return curva;
    };
    let curva = curvaPor(base);
    if (meio && comprimento > PASSO_DESVIO * 2) curva = curvaPor(desviar(curva, comprimento, soloEm, meio));
    pontos = curva.getSpacedPoints(Math.max(1, Math.ceil(comprimento / PASSO_CAMINHO)));
  }
  const total = pontos.length;
  apoiar(pontos, soloEm);

  const caixa = new THREE.Box3().setFromPoints(pontos);
  const centro = caixa.getCenter(new THREE.Vector3());
  const tamanho = caixa.getSize(new THREE.Vector3());
  const alvo = new THREE.Vector3();
  const atras = new THREE.Vector3();
  const [ladoA, ladoB] = [new THREE.Vector3(), new THREE.Vector3()];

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

    /** Direção horizontal da marcha, que gira aos poucos nas curvas. Parado, olha para o sul. */
    direcaoEm(s, destino, alcance = ALCANCE_DIRECAO) {
      if (total === 1 || !comprimento) return destino.set(0, 0, 1);
      const vao = Math.min(alcance, comprimento / 2);
      const onde = limitar(s, 0, comprimento);
      em(Math.min(onde + vao, comprimento), destino);
      destino.sub(em(Math.max(onde - vao, 0), atras)).setY(0);
      return destino.lengthSq() > 1e-8 ? destino.normalize() : destino.set(0, 0, 1);
    },

    /** Quanto a direção gira por unidade andada: positivo para a esquerda. */
    curvaEm(s, alcance = 1.6) {
      if (total === 1 || !comprimento) return 0;
      const a = this.direcaoEm(s - alcance / 2, ladoA);
      const b = this.direcaoEm(s + alcance / 2, ladoB);
      return Math.atan2(a.z * b.x - a.x * b.z, a.dot(b)) / alcance;
    },

    /** Enquadramento sugerido quando a etapa não define o próprio foco. */
    vista(progresso) {
      alvo.lerpVectors(centro, em(progresso * comprimento, alvo), SEGUIR_MARCA);
      const extensao = Math.max(tamanho.x, tamanho.z * 1.4);
      return { ...emMilhas(alvo), distancia: limitar(extensao * 1.5 + 25, 35, 160) };
    },
  };
}

/* ---------- pés no chão ---------- */

const RAMPA = 0.75; // tangente da maior inclinação que uma figura acompanha

/**
 * Chão sob uma figura que ocupa `meia` unidade para cada lado e olha para `direcao`.
 * Devolve { altura, arfagem, tombo }: a altura e as inclinações, em radianos, para a frente e para o lado.
 */
export function pisar(ponto, direcao, meia, soloEm, chao = {}) {
  const { x, z } = ponto;
  const aqui = soloEm(ponto);
  const medir = (dx, dz) => {
    ponto.x = x + dx;
    ponto.z = z + dz;
    return soloEm(ponto);
  };
  const [fx, fz] = [direcao.x * meia, direcao.z * meia];
  const [frente, atras, um, outro] = [medir(fx, fz), medir(-fx, -fz), medir(fz, -fx), medir(-fz, fx)];
  ponto.x = x;
  ponto.z = z;
  // A média amacia as quinas do relevo; o ponto exato não deixa os pés afundarem.
  chao.altura = limitar((aqui * 2 + frente + atras + um + outro) / 6, aqui, aqui + meia * 0.5);
  chao.arfagem = -Math.atan(limitar((frente - atras) / (2 * meia), -RAMPA, RAMPA));
  chao.tombo = Math.atan(limitar((um - outro) / (2 * meia), -RAMPA, RAMPA));
  return chao;
}

// Linha de voo: passa por cima do que vem pela frente sem repetir cada pico. Devolve a altura em cada amostra.
export function tracarVoo(solos, alcance, volta = false) {
  const n = solos.length;
  const indice = (i) => (volta ? (i + n) % n : limitar(i, 0, n - 1));
  const passar = (valores, juntarValores) => valores.map((_, i) => {
    const perto = [];
    for (let k = -alcance; k <= alcance; k++) perto.push(valores[indice(i + k)]);
    return juntarValores(perto);
  });
  const media = (perto) => perto.reduce((a, b) => a + b, 0) / perto.length;
  return passar(passar(passar(solos, (perto) => Math.max(...perto)), media), media);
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
      tracejado: { value: 0 }, // unidades de um traço com o vão; 0 é a linha inteira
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
      uniform float tracejado;
      varying float vPixels;
      varying float vPercurso;
      void main() {
        if (vPercurso > ate) discard;
        if (tracejado > 0.0 && fract(vPercurso / tracejado) > 0.58) discard;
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
    /** Corta a linha em traços: `vao` é o tamanho de um traço com o espaço, em unidades da cena. */
    tracejar(vao) {
      material.uniforms.tracejado.value = vao;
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
