// Motor de animação dos eventos descritos em dados/eventos.json.
// Tudo é calculado a partir do tempo: definirTempo(t) monta a cena do instante t,
// sem depender do que veio antes. Por isso dá para avançar e voltar à vontade.

import * as THREE from 'three';
import { acaso, juntar } from './construcoes.js';
import { bola, FIGURAS_MARCHA, FIGURAS_VOO, haste } from './figuras.js';
import { criarCaminho, criarLinha, criarMarca, MARCAS, naTela, pisar, pixelEm, tracarVoo } from './rotas.js';
import { ERAS, MILHAS_POR_UNIDADE } from './terreno.js';
import { conferirViagens, criarViagens } from './viagens.js';
import { criarClaroes, criarFumaca, criarLabaredas } from './efeitos.js';
import { criarMaterialDePele } from './materiais.js';

const { clamp: limitar, lerp: misturar } = THREE.MathUtils;
const suave = (t) => t * t * (3 - 2 * t);
const entre0e1 = (v) => limitar(v, 0, 1);
const degrau = (v, de, ate) => suave(entre0e1((v - de) / (ate - de)));

const VISTA_PADRAO = { distancia: 60, inclinacao: 0.8, giro: 0 };
const APROXIMACAO = 3.5; // segundos, no máximo, para a câmera passar de uma etapa à outra

const ARRANQUE = 1.2; // segundos para quem anda pegar velocidade, e para parar

/**
 * Marcha de quem parte, segue em passo constante e para. `u` é a parte do tempo já passada.
 * Devolve a parte do caminho e o ímpeto: 0 parado, 1 a toda.
 */
function marchar(u, duracao) {
  const a = Math.min(0.35, ARRANQUE / duracao);
  const rampa = (v) => (a * (v ** 3 - v ** 4 / 2)) / (1 - a);
  const impeto = Math.min(degrau(u, 0, a), degrau(1 - u, 0, a));
  if (u < a) return { progresso: rampa(u / a), impeto };
  if (u > 1 - a) return { progresso: 1 - rampa((1 - u) / a), impeto };
  return { progresso: (u - a / 2) / (1 - a), impeto };
}

/* ---------- rota: linha que avança pelo relevo, com uma marca na ponta ---------- */

function criarRota(etapa, { terreno, marcaDe }) {
  const caminho = criarCaminho(etapa.pontos, terreno, 'trilha');
  const { pontos, comprimento } = caminho;
  const linha = criarLinha(pontos, pontos.map((p, i) => (i / (pontos.length - 1)) * comprimento));
  const marca = marcaDe(etapa.marca ?? 'ponto');
  const ponta = new THREE.Vector3();

  return {
    objeto: linha.objeto,
    vista: caminho.vista,

    definir({ progresso, presenca, atual }) {
      linha.definir(progresso * comprimento, presenca);
      if (atual) marca.colocar(caminho.em(progresso * comprimento, ponta));
    },

    definirCores: (cores) => linha.definirCores(etapa.cor ?? cores.destaque, cores.haloRota),
    ajustarTela: (camera, largura, altura) => linha.ajustarTela(largura, altura),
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
  hobbits: { corpo: '#8c8420', bandeira: '#8c8420' },
  teleri: { corpo: '#8fc3cf', bandeira: '#3d8fa3' },
  sombra: { corpo: '#2b1f2a', bandeira: '#a3202c' },
};

const PELE = '#e8c79b';
const MADEIRA = '#5b3a20';
const CONTORNO = '#f4e8c6';

function figuraSoldado({ corpo }) {
  const sombrio = corpo === POVOS.sombra.corpo;
  const ferro = sombrio ? '#4b4650' : '#b9bdc2';
  const perfil = [[3, 0], [2.5, 2.4], [1.9, 4.8], [2.3, 6.8], [1.6, 8], [0, 8.4]].map((p) => new THREE.Vector2(...p));
  return juntar([
    [new THREE.LatheGeometry(perfil, 9), corpo],
    [new THREE.IcosahedronGeometry(1.7, 1).translate(0, 9.3, 0), sombrio ? '#6d5a52' : PELE],
    // Elmo, escudo no braço esquerdo e lança no direito.
    [new THREE.SphereGeometry(1.95, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1).translate(0, 9.5, 0), ferro],
    [new THREE.CylinderGeometry(1.9, 1.9, 0.4, 9).rotateX(Math.PI / 2).translate(-1.7, 5.4, 2.3), ferro],
    haste([2.7, 0.6, 0.8], [2.7, 14.4, 1.2], 0.22, 0.22, MADEIRA, 4),
    [new THREE.ConeGeometry(0.55, 1.8, 4).translate(2.7, 15.2, 1.2), ferro],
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
  exercito: { colunas: 4, passo: 7.5, tamanhos: [8, 20, 40], cadencia: 9, salto: 1.2 },
  navios: { colunas: 3, passo: 21, tamanhos: [3, 6, 12], navega: true },
};

// O pano ondula preso ao mastro. `vento.value` é o instante.
function aoVento(material, vento) {
  material.onBeforeCompile = (programa) => {
    programa.uniforms.vento = vento;
    programa.vertexShader = programa.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float vento;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float solto = max(0.0, transformed.x) / 17.0;
        transformed.y += sin(transformed.x * 0.42 - vento * 5.0) * 1.5 * solto;
        transformed.x -= (0.5 + 0.5 * sin(vento * 2.1)) * 1.6 * solto;`);
  };
  material.customProgramCacheKey = () => 'ao vento';
  return material;
}

// Retângulo dividido ao comprido, para o pano poder ondular, com um corte em rabo de andorinha.
function pano(x0, x1, corte, y0, y1) {
  const geometria = new THREE.PlaneGeometry(1, 1, 8, 2);
  const lugar = geometria.attributes.position;
  for (let i = 0; i < lugar.count; i++) {
    const [u, v] = [lugar.getX(i) + 0.5, lugar.getY(i) * 2];
    lugar.setXY(i, x0 + (x1 - x0 - corte * (1 - Math.abs(v))) * u, (y0 + y1) / 2 + ((y1 - y0) / 2) * v);
  }
  return geometria;
}

function criarBandeira(cor, vento) {
  const material = (tinta) => new THREE.MeshBasicMaterial({ color: tinta, transparent: true, side: THREE.DoubleSide, forceSinglePass: true });
  const topo = ALTURA_MASTRO - 11;
  const grupo = new THREE.Group();
  grupo.add(
    new THREE.Mesh(new THREE.PlaneGeometry(4.6, ALTURA_MASTRO).translate(0, ALTURA_MASTRO / 2, 0), material(CONTORNO)),
    new THREE.Mesh(pano(-2.4, 21, 5.7, -2, 13).translate(0, topo, 0.1), aoVento(material(CONTORNO), vento)),
    new THREE.Mesh(new THREE.PlaneGeometry(1.8, ALTURA_MASTRO + 1).translate(0, ALTURA_MASTRO / 2, 0.2), material('#2a1a08')),
    new THREE.Mesh(pano(0, 17, 4.5, 0, 11).translate(0.9, topo, 0.3), aoVento(material(cor), vento)),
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

// Esteira de espuma: um V que se abre atrás da popa e se desfaz. Em pixels, rente à água.
function criarEsteira(total, { min, max }) {
  const [largo, popa] = [max.x * 0.5, min.z * 0.7];
  const comprida = 34;
  const vertices = [];
  const cores = [];
  const indices = [];
  const DIVISOES = 6;
  for (const lado of [-1, 0, 1]) {
    for (let k = 0; k <= DIVISOES; k++) {
      const u = k / DIVISOES;
      const meio = lado * (largo * 0.55 + u * comprida * 0.24);
      const meia = lado ? 1.1 * (1 - u * 0.5) : largo * 0.45 * (1 - u);
      const i = vertices.length / 3;
      vertices.push(meio - meia, 0, popa - u * comprida, meio + meia, 0, popa - u * comprida);
      const forca = (1 - u) ** 1.4 * (lado ? 0.8 : 0.5);
      cores.push(1, 1, 1, forca, 1, 1, 1, forca);
      if (k) indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
    }
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(cores, 4));
  geometria.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    color: '#f2f6ee', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  });
  const esteira = new THREE.InstancedMesh(geometria, material, total);
  esteira.frustumCulled = false;
  esteira.renderOrder = 3;
  return esteira;
}

const CIMA = new THREE.Vector3(0, 1, 0);
const ALCANCE_LEME = 2.2; // um navio vira mais devagar que uma coluna a pé

// Quanto a coluna pode se abrir em cada trecho, de 0,45 a 1: em uma garganta, ela se estreita.
function medirLarguras({ pontos, soloEm, direcaoEm, comprimento }) {
  const direcao = new THREE.Vector3();
  const lado = new THREE.Vector3();
  const livres = pontos.map((p, i) => {
    direcaoEm((i / Math.max(1, pontos.length - 1)) * comprimento, direcao);
    const aqui = soloEm(p);
    const paredes = [-0.8, 0.8].map((d) => soloEm(lado.set(p.x + direcao.z * d, 0, p.z - direcao.x * d)) - aqui);
    return 1 - 0.55 * degrau(Math.max(Math.abs(paredes[0]), Math.abs(paredes[1])), 0.25, 1.1);
  });
  return livres.map((_, i) => {
    const perto = livres.slice(Math.max(0, i - 4), i + 5);
    return perto.reduce((a, b) => a + b, 0) / perto.length;
  });
}

function criarTropa(etapa, { terreno, id, movimentoReduzido }, formacao, desenharFigura) {
  const { navega } = formacao;
  const caminho = criarCaminho(etapa.pontos, terreno, navega ? 'mar' : 'terra');
  const parado = etapa.pontos.length === 1;
  const total = etapa.quantos ?? formacao.tamanhos[(etapa.tamanho ?? 2) - 1];
  const fileiras = Math.ceil(total / formacao.colunas);
  const povo = POVOS[etapa.povo];
  const geometria = desenharFigura(povo);
  const corpo = new THREE.InstancedMesh(
    geometria,
    criarMaterialDePele('pano'),
    total,
  );
  const contorno = new THREE.InstancedMesh(geometria, materialDeContorno(), total);
  contorno.instanceMatrix = corpo.instanceMatrix;
  corpo.frustumCulled = false;
  contorno.frustumCulled = false;
  const vento = { value: 0 };
  const bandeira = criarBandeira(povo.bandeira, vento);
  const objeto = new THREE.Group();
  objeto.add(contorno, corpo, bandeira);
  let esteira = null;
  if (navega && !parado) {
    geometria.computeBoundingBox();
    esteira = criarEsteira(total, geometria.boundingBox);
    objeto.add(esteira);
  }
  const larguras = navega ? null : medirLarguras(caminho);
  const larguraEm = (s) => {
    if (!larguras || !caminho.comprimento) return 1;
    const i = entre0e1(s / caminho.comprimento) * (larguras.length - 1);
    const antes = Math.min(Math.floor(i), larguras.length - 2);
    return misturar(larguras[antes], larguras[antes + 1], i - antes);
  };
  // Cada figura tem o próprio jeito: um pouco fora da fila e do compasso.
  const jeitos = Array.from({ length: total }, (_, i) => ({
    lado: (acaso(i, 1) - 0.5) * 0.35, avanco: (acaso(i, 2) - 0.5) * 0.3, compasso: acaso(i, 3) * 6.28, vigor: 0.7 + acaso(i, 4) * 0.6,
  }));
  const passadas = (etapa.fim - etapa.inicio) * (formacao.cadencia ?? 0);
  const ent = etapa.povo === 'ents';

  const estado = { progresso: 0, presenca: 0, tempo: 0, impeto: 0, luta: 0 };
  const cabeca = new THREE.Vector3();
  const lugar = new THREE.Vector3();
  const direcao = new THREE.Vector3();
  const escala = new THREE.Vector3();
  const giro = new THREE.Quaternion();
  const angulos = new THREE.Euler(0, 0, 0, 'YXZ');
  const matriz = new THREE.Matrix4();
  const chao = {};
  let encarado = null; // direção de quem espera parado um inimigo

  return {
    objeto,
    vista: caminho.vista,
    fim: caminho.pontos.at(-1),
    definirCores() {},

    /** Quem está parado se vira para o ponto dado. */
    encarar(ponto) {
      if (parado) encarado = new THREE.Vector3().subVectors(ponto, caminho.pontos[0]).setY(0).normalize();
    },

    definir(novo) {
      Object.assign(estado, novo);
      objeto.visible = novo.presenca > 0;
    },

    // As figuras têm tamanho fixo na tela, então o lugar de cada uma depende da câmera.
    ajustarTela(camera, largura, altura) {
      const { progresso, presenca } = estado;
      if (!presenca) return null;
      const quieto = movimentoReduzido.matches;
      const tempo = quieto ? 0 : estado.tempo;
      const impeto = quieto ? 0 : estado.impeto;
      const luta = quieto ? 0 : estado.luta;
      const frente = progresso * caminho.comprimento;
      caminho.em(frente, cabeca);
      const pixel = pixelEm(camera, cabeca, altura);
      const passo = formacao.passo * pixel;
      vento.value = tempo;
      for (let i = 0; i < total; i++) {
        const jeito = jeitos[i];
        const fila = Math.floor(i / formacao.colunas);
        const naFila = Math.min(formacao.colunas, total - fila * formacao.colunas);
        const s = parado ? 0 : frente - fila * passo;
        // Cada fila surge ao deixar o ponto de partida.
        const nascida = parado || !fila ? 1 : suave(entre0e1(s / passo + 0.15));
        caminho.em(Math.max(s, 0), lugar);
        caminho.direcaoEm(Math.max(s, 0), direcao, navega ? ALCANCE_LEME : undefined);
        if (encarado) direcao.copy(encarado);
        // Na luta, quem está na frente investe e recua.
        const investida = luta * Math.sin(tempo * 4.6 * jeito.vigor + jeito.compasso) * (fila < 3 ? 0.34 : 0.12);
        const lateral = ((i % formacao.colunas) - (naFila - 1) / 2 + jeito.lado) * passo * larguraEm(s);
        const avanco = ((parado ? (fileiras - 1) / 2 - fila : 0) + jeito.avanco + investida) * passo;
        lugar.x += direcao.z * lateral + direcao.x * avanco;
        lugar.z += -direcao.x * lateral + direcao.z * avanco;
        pisar(lugar, direcao, passo * 0.4, caminho.soloEm, chao);
        lugar.y = chao.altura;
        angulos.set(0, Math.atan2(direcao.x, direcao.z), 0);
        const tamanho = pixel * presenca * nascida;
        if (navega) {
          if (esteira) {
            const espuma = suave(impeto) * nascida;
            giro.setFromAxisAngle(CIMA, angulos.y);
            esteira.setMatrixAt(i, matriz.compose(lugar, giro, escala.set(tamanho * (0.7 + espuma * 0.3), tamanho, tamanho * espuma)));
            lugar.y += 0.02;
          }
          // Balança nas ondas; em movimento, a proa se ergue um pouco.
          const onda = tempo * 1.25 * jeito.vigor + jeito.compasso;
          lugar.y += Math.sin(onda) * 0.45 * pixel;
          angulos.x = Math.cos(onda) * 0.055 - impeto * 0.05;
          angulos.z = Math.sin(onda * 0.8 + 1) * 0.075;
        } else {
          // O passo segue o caminho andado: acelera, freia e para junto com a tropa.
          const pe = progresso * passadas * (ent ? 0.45 : 1) + jeito.compasso;
          const agito = Math.max(impeto, luta * 0.8);
          const batida = impeto >= luta ? pe : tempo * 7 * jeito.vigor + jeito.compasso;
          lugar.y += Math.abs(Math.sin(batida)) * formacao.salto * agito * pixel;
          angulos.x = impeto * 0.09 + luta * 0.12 * Math.sin(batida);
          angulos.z = Math.sin(batida) * (ent ? 0.13 : 0.075) * agito;
        }
        corpo.setMatrixAt(i, matriz.compose(lugar, giro.setFromEuler(angulos), escala.setScalar(tamanho)));
      }
      corpo.instanceMatrix.needsUpdate = true;
      if (esteira) {
        esteira.visible = impeto > 0;
        esteira.instanceMatrix.needsUpdate = true;
      }

      caminho.direcaoEm(frente, direcao);
      bandeira.position.copy(cabeca).setY(pisar(cabeca, direcao, passo, caminho.soloEm, chao).altura);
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
  const caminho = criarCaminho(etapa.pontos, terreno, 'terra');
  const modelo = FIGURAS_MARCHA[etapa.figura];
  const { corpo, brasas, partes = [], gomos } = modelo.criar();
  const porte = PORTES[(etapa.tamanho ?? 1) - 1];
  const tinta = criarMaterialDePele(modelo.pele ?? 'pelo');
  const tintaContorno = materialDeContorno(0.7 / porte);
  const figura = new THREE.Group();
  const peca = (geometria) => {
    const malha = new THREE.Mesh(geometria, tinta);
    malha.add(new THREE.Mesh(geometria, tintaContorno));
    figura.add(malha);
    return malha;
  };
  const acesa = (geometria) => new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({ vertexColors: true }));
  const anel = gomos?.map(peca); // corpo em gomos, que seguem um ao outro pelo caminho
  if (corpo) peca(corpo);
  if (brasas) figura.add(acesa(brasas));
  const moveis = partes.map(({ geometria, pivo, brasas: olhos }) => {
    const malha = peca(geometria);
    malha.position.set(...pivo);
    if (olhos) malha.add(acesa(olhos));
    return malha;
  });
  figura.traverse((o) => {
    o.frustumCulled = false;
  });

  const passadas = (etapa.fim - etapa.inicio) * (modelo.cadenciaMarcha ?? modelo.cadencia);
  const estado = { progresso: 0, presenca: 0, tempo: 0, impeto: 0 };
  const direcao = new THREE.Vector3();
  const cabeca = new THREE.Vector3();
  const chao = {};

  // Serpenteia ao andar; antes do ponto de partida, o corpo se estende para trás em linha reta.
  function posarGomos(s, escala, impeto, ciclo) {
    anel.forEach((gomo, k) => {
      const onde = s - k * modelo.vaoGomos * escala;
      const fase = ciclo - k * 0.75;
      caminho.em(Math.max(onde, 0), gomo.position);
      caminho.direcaoEm(Math.max(onde, 0), direcao);
      gomo.position.addScaledVector(direcao, Math.min(onde, 0));
      const desvio = Math.sin(fase) * (0.8 + 1.6 * impeto) * escala;
      gomo.position.x += direcao.z * desvio;
      gomo.position.z -= direcao.x * desvio;
      pisar(gomo.position, direcao, modelo.vaoGomos * 0.8 * escala, caminho.soloEm, chao);
      gomo.position.y = chao.altura;
      gomo.rotation.set(chao.arfagem, Math.atan2(direcao.x, direcao.z) + Math.cos(fase) * 0.28 * (0.3 + 0.7 * impeto), chao.tombo * 0.7, 'YXZ');
      gomo.scale.setScalar(escala);
    });
    return anel[0].position;
  }

  return {
    objeto: figura,
    vista: caminho.vista,
    fim: caminho.pontos.at(-1),
    definirCores() {},

    definir(novo) {
      Object.assign(estado, novo);
      figura.visible = novo.presenca > 0;
    },

    ajustarTela(camera, largura, altura) {
      const { progresso, presenca, tempo } = estado;
      if (!presenca) return null;
      const s = progresso * caminho.comprimento;
      caminho.em(s, cabeca);
      const pixel = pixelEm(camera, cabeca, altura) * porte;
      const quieto = movimentoReduzido.matches;
      const impeto = quieto ? 0 : estado.impeto;
      const ciclo = progresso * passadas; // o passo segue o caminho andado
      if (anel) {
        cabeca.copy(posarGomos(s, pixel * presenca, impeto, ciclo));
      } else {
        caminho.direcaoEm(s, direcao);
        pisar(cabeca, direcao, modelo.raio * 0.45 * pixel, caminho.soloEm, chao);
        cabeca.y = chao.altura + Math.abs(Math.sin(ciclo)) * (modelo.salto ?? 0) * impeto * pixel;
        figura.position.copy(cabeca);
        // Quem tem patas acompanha a encosta; quem anda ereto só se inclina um pouco.
        const apoio = partes.length ? 0.85 : 0.15;
        figura.rotation.set(chao.arfagem * apoio + Math.sin(ciclo * 2) * 0.025 * impeto, Math.atan2(direcao.x, direcao.z), chao.tombo * apoio, 'YXZ');
        figura.scale.setScalar(pixel * presenca);
      }
      partes.forEach(({ eixo, fase, amplitude, viva }, k) => {
        // Cabeça e cauda se mexem mesmo com o corpo parado.
        const angulo = viva && !quieto ? tempo * 1.7 : ciclo;
        moveis[k].rotation[eixo] = Math.sin(angulo + fase) * amplitude * (viva ? 1 : impeto);
      });
      const p = naTela(cabeca, camera, largura, altura);
      const r = modelo.raio * porte * 0.8;
      return p && { id, texto: etapa.nome, opacidade: presenca, x0: p.x - r, x1: p.x + r, y0: p.y - r * (modelo.perfil ?? 1.4), y1: p.y + r * 0.35 };
    },
  };
}

/* ---------- voo: criaturas (ou um navio encantado) que cruzam o céu ---------- */

const ALTITUDE_VOO = 5; // unidades da cena acima do solo
const VISAO_VOO = 9; // amostras do caminho, para a frente e para trás, em que o voo já conta com o relevo
const QUEDA = 0.78; // com "queda", parte do percurso em que a figura começa a cair

function criarVoo(etapa, { terreno, id, movimentoReduzido }) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const modelo = FIGURAS_VOO[etapa.figura];
  const quantos = etapa.quantos ?? 1;
  const altitude = etapa.altitude ?? ALTITUDE_VOO;
  const teto = tracarVoo(caminho.pontos.map(caminho.soloEm), VISAO_VOO);
  const tetoEm = (s) => {
    const i = caminho.comprimento ? entre0e1(s / caminho.comprimento) * (teto.length - 1) : 0;
    const antes = Math.min(Math.floor(i), Math.max(0, teto.length - 2));
    return misturar(teto[antes], teto[antes + 1] ?? teto[antes], i - antes);
  };
  const tinta = criarMaterialDePele(modelo.pele, { doisLados: true });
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

  const estado = { progresso: 0, presenca: 0, tempo: 0, impeto: 0 };
  const cabeca = new THREE.Vector3();
  const direcao = new THREE.Vector3();
  const chao = {};

  return {
    objeto,
    vista: caminho.vista,
    definirCores() {},

    definir(novo) {
      Object.assign(estado, novo);
      objeto.visible = novo.presenca > 0;
    },

    ajustarTela(camera, largura, altura) {
      const { progresso, presenca, impeto } = estado;
      if (!presenca) return null;
      const tempo = movimentoReduzido.matches ? 0 : estado.tempo;
      const caindo = etapa.queda ? limitar((progresso - QUEDA) / (1 - QUEDA), 0, 1) : 0;
      const s = progresso * caminho.comprimento;
      caminho.em(s, cabeca);
      caminho.direcaoEm(s, direcao, 1.6);
      const pixel = pixelEm(camera, cabeca, altura);
      const subida = (tetoEm(s + 1) - tetoEm(s - 1)) / 2;
      // Inclina-se para dentro da curva, conforme ela aperta.
      const curva = limitar(-caminho.curvaEm(s, 3) * 2.2, -0.75, 0.75) * impeto;
      const plana = modelo.bater > 0;
      bando.forEach(({ figura, asas, sombra }, i) => {
        // Bando em cunha atrás de quem vai na frente.
        const lado = i % 2 ? 1 : -1;
        const fila = Math.ceil(i / 2) * modelo.raio * 1.7 * pixel;
        figura.position.copy(cabeca);
        figura.position.x += direcao.z * lado * fila - direcao.x * fila;
        figura.position.z += -direcao.x * lado * fila - direcao.z * fila;
        pisar(figura.position, direcao, modelo.raio * 0.4 * pixel, caminho.soloEm, chao);
        sombra.position.copy(figura.position).setY(chao.altura + 0.1);
        sombra.rotation.set(chao.arfagem, Math.atan2(direcao.x, direcao.z), chao.tombo, 'YXZ');
        const rumo = tempo * 1.3 + i * 2;
        // Bate mais as asas ao subir, ao partir e ao chegar; no resto, plana entre uma batida e outra.
        const esforco = plana ? Math.max(degrau(subida, 0.05, 0.5), 1 - impeto, degrau(Math.sin(tempo * 0.9 + i * 2.1), -0.35, 0.45)) : 0;
        const batida = tempo * modelo.bater + i * 1.7;
        const alto = Math.max(tetoEm(s - fila) + altitude * 0.85, chao.altura + altitude * 0.5);
        figura.position.y = misturar(alto, chao.altura, caindo * caindo) + Math.sin(rumo) * 0.12 - Math.sin(batida) * 1.1 * esforco * (1 - caindo) * pixel;
        figura.rotation.set(caindo * 0.9 - Math.atan(subida) * 0.55 * impeto, Math.atan2(direcao.x, direcao.z), caindo * 2.2 + curva * (1 - caindo) + Math.sin(rumo * 0.7) * 0.05, 'YXZ');
        const abertura = plana ? Math.sin(batida) * (0.08 + 0.46 * esforco) * (1 - caindo) + 0.14 : 0;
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

const fracao = (n) => n - Math.floor(n);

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
  const labaredas = criarLabaredas(total);
  const claroes = criarClaroes(total);
  const SALTO = total > 40 ? 5 : 2; // em incêndio grande, menos chamas soltam fumaça: ela pesa no celular
  const fumaca = criarFumaca(Math.ceil(total / SALTO) * 3, ['#4d4641', '#5f5750', '#3d3733']);
  const objeto = new THREE.Group();
  objeto.add(claroes.objeto, labaredas.objeto, fumaca.objeto);
  const ar = new THREE.Vector3();

  const estado = { progresso: 0, presenca: 0, tempo: 0 };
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
        const acesa = limitar((progresso - acende) / 0.12, 0, 1) * presenca;
        const medida = acesa * tamanho * pixel;
        const tremor = Math.sin(tempo * 7 + fase) * 0.1 + Math.sin(tempo * 11.3 + fase * 2) * 0.06;
        lugar.y = Math.max(caminho.soloEm(lugar), construcoes.telhadoEm(lugar)); // arde sobre os telhados
        labaredas.por(i, lugar, medida * 9, medida * 27 * (1 + tremor), tempo + fase * 10, acesa);
        ar.copy(lugar).y += medida * 5;
        claroes.por(i, ar, medida * 30, medida * 30, acesa * (0.16 + tremor * 0.2), 0);
        if (i % SALTO) return;
        for (let k = 0; k < 3; k++) {
          const u = fracao(tempo / 5 + k / 3 + fase);
          ar.copy(lugar).y += medida * (12 + u * 44);
          ar.x += medida * u * u * 26; // o vento leva a fumaça para leste
          fumaca.por((i / SALTO) * 3 + k, ar, medida * (6 + u * 15), acesa * 0.34 * Math.min(1, u * 5) * (1 - u), (1 - u) ** 6 * 0.5);
        }
      });
      for (const parte of [labaredas, claroes, fumaca]) parte.enviar();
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
  const caminho = criarCaminho(etapa.pontos ?? [[etapa.x, etapa.y]], terreno, 'terra');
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
const NUVENS = 44;

function criarErupcao(etapa, { terreno, movimentoReduzido }) {
  const caminho = criarCaminho([[etapa.x, etapa.y]], terreno);
  const forca = etapa.forca ?? 1;
  const poeira = etapa.brasas === false; // desmoronamento: só a nuvem, cor de terra
  const brasas = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(0.2),
    new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    BRASAS,
  );
  const nuvens = criarFumaca(NUVENS, poeira ? ['#a3927a', '#8b7a64', '#bcab90'] : ['#4a4144', '#5d5253', '#38302f']);
  const clarao = criarClaroes(1);
  const cor = new THREE.Color();
  for (let i = 0; i < BRASAS; i++) brasas.setColorAt(i, cor.set(['#ffd45e', '#ff9124', '#e8431a'][i % 3]));
  const objeto = new THREE.Group();
  objeto.add(clarao.objeto, brasas, nuvens.objeto);
  brasas.visible = clarao.objeto.visible = !poeira;
  brasas.frustumCulled = false;

  const matriz = new THREE.Matrix4();
  const lugar = new THREE.Vector3();
  const escala = new THREE.Vector3();
  const giro = new THREE.Quaternion();
  const EIXO = new THREE.Vector3(0.6, 0.8, 0).normalize();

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
        lugar.y = Math.max(lugar.y, caminho.soloEm(lugar) + 0.08); // rola pela encosta em vez de entrar nela
        giro.setFromAxisAngle(EIXO, u * 9);
        brasas.setMatrixAt(i, matriz.compose(lugar, giro, escala.setScalar(vigor * (1.3 - u))));
      }
      for (let i = 0; i < NUVENS; i++) {
        const u = fracao(tempo / 6 + i / NUVENS);
        lugar.set(
          x + (acaso(i, 13) - 0.5) * (0.9 + u * 2.4) + u * u * 4,
          boca + 0.2 + u * 9 * Math.min(1, vigor),
          z + (acaso(i, 14) - 0.5) * (0.9 + u * 2.4) - u * u * 1.5,
        );
        // Cresce ao subir e se desfaz no alto. Junto da cratera, a lava a ilumina por baixo.
        nuvens.por(i, lugar, vigor * (0.7 + u * 2), 0.62 * Math.min(1, u * 9, (1 - u) * 2.4) * Math.min(1, presenca), poeira ? 0 : (1 - u) ** 7);
      }
      brasas.instanceMatrix.needsUpdate = true;
      nuvens.enviar();
      clarao.por(0, lugar.set(x, boca + 0.8, z), vigor * 5.5, vigor * 5.5, 0.9 * Math.min(1, vigor) * (1 + Math.sin(tempo * 3.1) * 0.12), 0);
      clarao.enviar();
    },
  };
}

/* ---------- onda: muralha de água que avança por um caminho ---------- */

function criarOnda(etapa, { terreno, movimentoReduzido }) {
  const caminho = criarCaminho(etapa.pontos, terreno);
  const meia = (etapa.largura ?? 200) / MILHAS_POR_UNIDADE / 2;
  const altura = etapa.altura ?? 5;
  // Perfil da crista: [para a frente, para cima, cor].
  const perfil = [
    [-7, 0, '#174a5e'], [-4, 0.28, '#1c5a6c'], [-1.6, 0.72, '#2c7580'], [0, 0.97, '#cfe3e0'],
    [1.1, 1, '#f4faf8'], [1.7, 0.84, '#d3e6e2'], [1.1, 0.6, '#2a7480'], [0.8, 0.3, '#184c60'], [1.5, 0, '#c4dad8'],
  ];
  const SEGMENTOS = 44;
  const colunas = SEGMENTOS + 1;
  const vertices = new Float32Array(colunas * perfil.length * 3);
  const cores = [];
  const indices = [];
  const cor = new THREE.Color();
  for (let i = 0; i < colunas; i++) {
    perfil.forEach(([, , tinta], j) => {
      cor.set(tinta);
      cores.push(cor.r, cor.g, cor.b);
      const a = i * perfil.length + j;
      if (i < SEGMENTOS && j < perfil.length - 1) indices.push(a, a + 1, a + perfil.length, a + perfil.length, a + 1, a + perfil.length + 1);
    });
  }
  const geometria = new THREE.BufferGeometry();
  const posicao = new THREE.BufferAttribute(vertices, 3).setUsage(THREE.DynamicDrawUsage);
  geometria.setAttribute('position', posicao);
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  geometria.setIndex(indices);
  const objeto = new THREE.Mesh(
    geometria,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  objeto.frustumCulled = false;
  const borrifo = criarFumaca(colunas * 2, ['#e8f2f2', '#d6e6e8']);
  objeto.add(borrifo.objeto);
  const centro = new THREE.Vector3();
  const direcao = new THREE.Vector3();
  const ponto = new THREE.Vector3();

  return {
    objeto,
    vista: caminho.vista,
    definirCores() {},
    ajustarTela() {},

    // A água sobe pelo relevo que encontra, e a crista ondula de ponta a ponta.
    definir({ progresso, presenca, tempo: agora }) {
      const tempo = movimentoReduzido.matches ? 0 : agora;
      const s = progresso * caminho.comprimento;
      const crista = degrau(progresso, 0, 0.25) * degrau(1 - progresso, 0, 0.15);
      objeto.visible = presenca > 0 && crista > 0;
      if (!objeto.visible) return;
      caminho.em(s, centro);
      caminho.direcaoEm(s, direcao, 3);
      const pousar = (lateral, avanco) => ponto.set(centro.x + direcao.z * lateral + direcao.x * avanco, 0, centro.z - direcao.x * lateral + direcao.z * avanco);
      for (let i = 0; i < colunas; i++) {
        const v = (i / SEGMENTOS) * 2 - 1;
        const ponta = Math.sqrt(Math.max(0, 1 - v * v)); // some nas pontas
        const onda = Math.sin(v * 9 + tempo * 1.7) * 0.6 + Math.sin(v * 21 - tempo * 2.6) * 0.4;
        const recuo = -v * v * meia * 0.3 + onda * 0.35 * ponta;
        const alta = ponta * altura * crista * (0.9 + acaso(i, 15) * 0.2 + onda * 0.07);
        const topo = caminho.soloEm(pousar(v * meia, recuo));
        perfil.forEach(([z, y], j) => {
          pousar(v * meia, z * (0.4 + ponta * 0.6) + recuo);
          ponto.y = misturar(caminho.soloEm(ponto), topo, y) + y * alta - 0.05;
          ponto.toArray(vertices, (i * perfil.length + j) * 3);
        });
        // Borrifo que o vento arranca da crista.
        for (let k = 0; k < 2; k++) {
          const u = fracao(tempo * 0.7 + acaso(i, 20 + k));
          pousar(v * meia, recuo + 0.8 - u * 1.6);
          ponto.y = topo + alta * (1 + u * 0.16);
          borrifo.por(i * 2 + k, ponto, (0.35 + u * 0.7) * ponta * Math.min(1, altura / 4), 0.5 * ponta * crista * (1 - u));
        }
      }
      posicao.needsUpdate = true;
      geometria.computeVertexNormals();
      borrifo.enviar();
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

/* ---------- fundar: a construção de um ou mais lugares se ergue do chão ---------- */

const emLista = (valor) => (Array.isArray(valor) ? valor : [valor]);

function criarFundacao(etapa, { construcoes }) {
  const { lugar, de = 0 } = etapa;
  return {
    objeto: new THREE.Object3D(),
    vista: () => null,
    definirCores() {},
    ajustarTela() {},
    definir({ progresso }) {
      for (const id of emLista(lugar)) construcoes.fundar(id, misturar(de, 1, progresso));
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
const lugaresConhecidos = (campo) => (etapa, evento, terreno, ids) => {
  const estranhos = emLista(etapa[campo]).filter((id) => !ids.has(id));
  return estranhos.length ? `"${campo}" cita um lugar que não existe: ${estranhos.join(', ')}` : undefined;
};
const deZeroAUm = (valor) => valor === undefined || (valor >= 0 && valor <= 1);

// Valem para qualquer etapa.
const REGRAS_GERAIS = [
  lugarConhecido('arruina'),
  ({ escuridao }) => (deZeroAUm(escuridao) ? undefined : '"escuridao" deve ir de 0 a 1'),
];

// Tipos aceitos em eventos.json. `criar(etapa, contexto)` devolve
// { objeto, vista(progresso), definir({ progresso, impeto, presenca, tempo, atual, luta }), definirCores(cores), ajustarTela(...) }.
// Com `anda`, o progresso é o de uma marcha: parte, segue em passo constante e para.
const TIPOS = {
  rota: { criar: criarRota, anda: true, regras: [comPontos(2), deLista('marca', MARCAS, true)] },
  exercito: {
    criar: criarExercito,
    anda: true,
    regras: [
      comPontos(1),
      (etapa) => (etapa.figura ? deLista('figura', FIGURAS_MARCHA) : deLista('povo', POVOS))(etapa),
      deTamanho,
      inteiro('quantos'),
    ],
  },
  navios: {
    criar: criarNavios,
    anda: true,
    regras: [comPontos(1), deLista('povo', POVOS), deLista('figura', FIGURAS_NAVIO, true), deTamanho, inteiro('quantos')],
  },
  voo: { criar: criarVoo, anda: true, regras: [comPontos(2), deLista('figura', FIGURAS_VOO), inteiro('quantos'), positivos('altitude')] },
  fogo: { criar: criarFogo, regras: [pontosOuCentro, positivos('raio'), lugarConhecido('derruba')] },
  sombra: { criar: criarSombra, anda: true, regras: [pontosOuCentro, positivos('raio')] },
  erupcao: { criar: criarErupcao, regras: [comCentro, positivos('forca')] },
  onda: { criar: criarOnda, anda: true, regras: [comPontos(2), positivos('largura', 'altura')], someNoFim: true },
  fundar: {
    criar: criarFundacao,
    regras: [lugaresConhecidos('lugar'), ({ de }) => (deZeroAUm(de) ? undefined : '"de" deve ir de 0 a 1')],
  },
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
  for (const campo of ['lugares', 'ruinas', 'ausentes', 'antigas']) {
    const citados = evento[campo] ?? [];
    if (!Array.isArray(citados)) {
      erros.push(`"${campo}" deve ser uma lista de ids`);
      continue;
    }
    const estranhos = citados.filter((id) => !ids.has(id));
    if (estranhos.length) erros.push(`"${campo}" cita o que não existe em lugares.json: ${estranhos.join(', ')}`);
  }
  const apelidos = evento.nomes ?? {};
  const semNome = Object.keys(apelidos).filter((id) => !ids.has(id) || typeof apelidos[id] !== 'string' || !apelidos[id]);
  if (semNome.length) erros.push(`"nomes" precisa de ids de lugares.json, cada um com o seu texto; confira: ${semNome.join(', ')}`);
  const submersas = evento.submersas ?? [];
  if (!Array.isArray(submersas)) erros.push('"submersas" deve ser uma lista de camadas');
  else for (const camada of submersas) if (!terreno.temCamada(camada, evento.era)) erros.push(`"submersas": a camada "${camada}" não existe nesta era de relevo.json`);
  if (!deZeroAUm(evento.escuridao)) erros.push('"escuridao" deve ir de 0 a 1');
  const { oeste, leste, norte, sul } = terreno.limitesDaEra(evento.era);
  for (const campo of ['id', 'titulo', 'data', ...(evento.viajantes ? [] : ['descricao'])]) {
    if (typeof evento[campo] !== 'string' || !evento[campo]) erros.push(`falta "${campo}"`);
  }
  if (!ERAS.includes(evento.era)) erros.push('"era" deve ser 0, 1, 2 ou 3');
  if (!evento.viajantes && !(evento.duracao > 0)) erros.push('"duracao" deve ser um número de segundos maior que zero');
  if (!numero(evento.foco?.x) || !numero(evento.foco?.y)) erros.push('"foco" precisa de "x" e "y"');
  if (evento.viajantes) erros.push(...conferirViagens(evento, terreno));
  if (evento.viajantes && !evento.etapas) return erros;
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

/* ---------- lutas: quem chega perto de um inimigo não fica parado olhando ---------- */

const PERTO_DO_INIMIGO = 2.2; // unidades entre os pontos de chegada
const INIMIGOS = ['glaurung', 'carcharoth']; // figuras que lutam ao lado da Sombra
const daSombra = ({ povo, figura }) => povo === 'sombra' || INIMIGOS.includes(figura);

/** Anota em cada tropa os intervalos em que ela está diante de um inimigo já chegado. */
function marcarLutas(etapas) {
  const chegada = ({ inicio, fim, pontos }) => (pontos.length > 1 ? fim : inicio);
  const tropas = etapas.filter(({ dados }) => tipoDe(dados) === TIPOS.exercito && (dados.povo || INIMIGOS.includes(dados.figura)));
  for (const a of tropas) {
    if (!daSombra(a.dados)) continue;
    for (const b of tropas) {
      if (daSombra(b.dados)) continue;
      const [ondeA, ondeB] = [a.desenho.fim, b.desenho.fim];
      if (Math.hypot(ondeA.x - ondeB.x, ondeA.z - ondeB.z) > PERTO_DO_INIMIGO) continue;
      const luta = [Math.max(chegada(a.dados), chegada(b.dados)) - 0.8, Math.min(a.ate, b.ate, 1e6)];
      if (luta[1] - luta[0] < 1) continue;
      a.lutas.push(luta);
      b.lutas.push(luta);
      a.desenho.encarar?.(ondeB);
      b.desenho.encarar?.(ondeA);
    }
  }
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
  const viagens = evento.viajantes ? criarViagens(evento, terreno) : null;
  if (viagens) grupo.add(viagens.objeto);
  const roteiro = evento.etapas ?? [];
  const etapas = roteiro.map((dados, id) => {
    const tipo = tipoDe(dados);
    const desenho = tipo.criar(dados, { terreno, construcoes, marcaDe, id, movimentoReduzido });
    grupo.add(desenho.objeto);
    return {
      dados,
      desenho,
      anda: tipo.anda,
      lutas: [],
      ate: dados.ate ?? (tipo.someNoFim ? dados.fim : Infinity),
      marca: tipo === TIPOS.rota ? (dados.marca ?? 'ponto') : null,
    };
  });
  // Lugares que o evento deixa em ruínas, com o instante: o meio da etapa, ou desde o começo.
  // Lugares que ainda estão como na era anterior. Vem antes das ruínas, que dependem da versão de cada lugar.
  construcoes.antecipar(evento.antigas ?? []);
  const quedas = new Map((evento.ruinas ?? []).map((id) => [id, -1]));
  for (const { arruina, inicio, fim } of roteiro) if (arruina) quedas.set(arruina, (inicio + fim) / 2);
  for (const id of quedas.keys()) construcoes.adiantarRuina(id);
  // Lugares que não existem no começo do evento; uma etapa "fundar" pode erguer alguns deles.
  const ausentes = evento.ausentes ?? [];
  const fundados = roteiro.filter((etapa) => tipoDe(etapa) === TIPOS.fundar).flatMap(({ lugar }) => lugar);
  // Só etapas com texto ou foco conduzem a câmera; as outras são acompanhamento.
  const conduzem = etapas.filter(({ dados }) => dados.texto || dados.foco);
  const vistaGeral = { ...VISTA_PADRAO, ...evento.foco };

  marcarLutas(etapas);
  // A terra que afunda vem primeiro: quem pisa nela precisa da altura já certa.
  const emOrdem = [...etapas].sort((a, b) => (tipoDe(b.dados) === TIPOS.afundar) - (tipoDe(a.dados) === TIPOS.afundar));

  const progresso = ({ inicio, fim }, tempo) => suave(entre0e1((tempo - inicio) / (fim - inicio)));
  const avancoDe = ({ dados, anda }, tempo) => {
    const { inicio, fim } = dados;
    return anda ? marchar(entre0e1((tempo - inicio) / (fim - inicio)), fim - inicio) : { progresso: progresso(dados, tempo), impeto: 0 };
  };
  const presenca = ({ dados, ate }, tempo) =>
    tempo < dados.inicio ? 0 : Math.min(limitar((tempo - dados.inicio) / PASSAGEM, 0, 1), limitar(1 - (tempo - ate) / PASSAGEM, 0, 1));

  return {
    grupo,

    /** Etapa cuja legenda vale no instante dado, ou null antes da primeira. */
    etapaEm: (tempo) => roteiro.findLast((etapa) => etapa.texto && tempo >= etapa.inicio) ?? null,

    definirTempo(tempo) {
      viagens?.definirTempo(tempo);
      let escuridao = evento.escuridao ?? 0;
      for (const { dados } of etapas) {
        if (dados.escuridao !== undefined) escuridao = misturar(escuridao, dados.escuridao, progresso(dados, tempo));
      }
      ambiente.escurecer(escuridao);
      for (const camada of evento.submersas ?? []) terreno.definirSubmersao(camada, 1);
      for (const [id, instante] of quedas) construcoes.arruinar(id, tempo >= instante);
      for (const id of ausentes) construcoes.fundar(id, 0);

      // Cada marca fica com a última rota que a usa; antes de tudo, espera no ponto de partida.
      const donas = new Map();
      if (tempo < etapas[0]?.dados.inicio && etapas[0].marca) donas.set(etapas[0].marca, etapas[0]);
      for (const etapa of etapas) {
        if (etapa.marca && tempo >= etapa.dados.inicio) donas.set(etapa.marca, etapa);
      }
      for (const marca of marcas.values()) {
        marca.esconder();
        marca.balancar(movimentoReduzido.matches ? 0 : tempo);
      }
      for (const etapa of emOrdem) {
        etapa.desenho.definir({
          ...avancoDe(etapa, tempo),
          luta: Math.max(0, ...etapa.lutas.map(([de, ate]) => Math.min(degrau(tempo, de, de + 0.8), degrau(-tempo, -ate, 0.6 - ate)))),
          presenca: presenca(etapa, tempo),
          tempo,
          atual: donas.get(etapa.marca) === etapa && tempo < etapa.ate,
        });
      }
    },

    /** Onde está e o que faz cada viajante, ou undefined se o evento não tem viajantes. */
    relatosEm: (tempo) => viagens?.relatosEm(tempo),

    /** Enquadramento da câmera no instante dado, em milhas. `alvo` é o viajante acompanhado, ou null para todos. */
    vistaEm(tempo, alvo) {
      if (movimentoReduzido.matches && alvo === null) return vistaGeral;
      if (viagens) return { ...VISTA_PADRAO, ...viagens.vistaEm(tempo, alvo) };
      let vista = vistaGeral;
      for (const etapa of conduzem) {
        const { dados, desenho } = etapa;
        if (tempo <= dados.inicio) break;
        const sugerida = desenho.vista(avancoDe(etapa, tempo).progresso) ?? vistaGeral;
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
      const caixas = viagens?.ajustarTela(camera, largura, altura) ?? [];
      caixas.push(...etapas.map(({ desenho }) => desenho.ajustarTela(camera, largura, altura)));
      for (const marca of marcas.values()) {
        marca.ajustarTela(camera, altura);
        caixas.push(marca.caixa(camera, largura, altura));
      }
      return caixas.filter(Boolean);
    },

    descartar() {
      for (const { derruba } of roteiro) if (derruba) construcoes.ruir(derruba, 0);
      for (const id of quedas.keys()) construcoes.arruinar(id, false);
      construcoes.antecipar([]);
      for (const id of [...ausentes, ...fundados]) construcoes.fundar(id, 1);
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
 * { evento, tempo, tocando, seguindo, etapa, relatos, alvo }, ou com null quando o evento é fechado.
 */
export function criarReprodutor({ cena, terreno, construcoes, ambiente, camera, movimentoReduzido, preparar }) {
  let evento = null;
  let animacao = null;
  let cores = null;
  let tempo = 0;
  let tocando = false;
  let seguindo = true;
  let alvo = null; // viajante que a câmera acompanha sozinho
  let pendente = false; // algo mudou e a cena precisa ser redesenhada

  const api = {
    aoMudar: () => {},

    get terminou() {
      return Boolean(evento) && !tocando && tempo >= evento.duracao;
    },

    /** O evento e o instante dele, enquanto toca; pausado ou sem evento, null. */
    get momento() {
      return tocando ? { evento, tempo } : null;
    },

    /** Com movimento reduzido, a animação só começa quando a pessoa pedir. */
    abrir(novo, tocar = !movimentoReduzido.matches) {
      api.fechar();
      evento = novo;
      animacao = criarAnimacao(evento, { terreno, construcoes, ambiente, movimentoReduzido });
      animacao.definirCores(cores);
      cena.add(animacao.grupo);
      preparar(animacao.grupo);
      tempo = 0;
      seguindo = true;
      alvo = null;
      tocando = tocar;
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
      alvo = null;
      if (!valor) camera.pararDeSeguir();
      aplicar();
    },

    /** A câmera passa a seguir só o viajante dado; de novo, volta a mostrar todos. */
    acompanharViajante(qual) {
      alvo = seguindo && alvo === qual ? null : qual;
      seguindo = true;
      aplicar(true);
    },

    /** Em um evento com calendário, vai ao fim do dia seguinte (1) ou do anterior (-1). */
    mudarDia(passo) {
      if (evento?.diario) api.irPara(evento.diario.fimDoDia(evento.diario.numeroEm(evento.diario.diaEm(tempo)) + passo));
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
    api.aoMudar({ evento, tempo, tocando, seguindo, etapa: animacao.etapaEm(tempo), relatos: animacao.relatosEm(tempo), alvo });
  }

  function aplicar(salto = false) {
    animacao.definirTempo(tempo);
    if (seguindo) camera.seguir(animacao.vistaEm(tempo, alvo), salto);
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
