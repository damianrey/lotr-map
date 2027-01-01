// Construções dos lugares: maquetes feitas só de formas simples.
// Desenho próprio, a partir das descrições dos livros. Medidas em centésimos de
// unidade da cena; x = leste, y = altura, z = sul. O chão da maquete é y = 0.

import * as THREE from 'three';
import { criarMaterialDeObra, mapearAlturas, tipoDaCor, tipoDaPeca, tipoDeTelhado, TIPOS } from './materiais.js';

// Cor das luzes de cada lugar à noite. Minas Morgul brilha com luz pálida, que nada ilumina;
// nas fortalezas do Inimigo, a luz é de forja; nas cidades dos Elfos, de lampiões claros.
const ELFICA = '#cfe0ff';
const FORJA = '#ff5a1c';
const LUMES = {
  comum: '#ffbe58',
  'minas-morgul': '#7ff0c0',
  'barad-dur': FORJA, angband: FORJA, utumno: FORJA, 'cirith-ungol': FORJA, 'dol-guldur': '#8fd07a', 'carn-dum': FORJA, 'portao-negro': FORJA, 'fortaleza-sombria': FORJA,
  gondolin: ELFICA, tirion: ELFICA, alqualonde: ELFICA, avallone: ELFICA, 'portos-cinzentos': ELFICA, 'porto-elfico': ELFICA, 'cidade-elfica': ELFICA, ilmarin: ELFICA,
};
// Sepulturas, santuários e marcos: ali ninguém acende luz.
const SEM_LUME = new Set(['ruina', 'meneltarma', 'noirinan', 'haudh-en-ndengin', 'colinas-tumulos', 'azanulbizar', 'argonath', 'ezellohar', 'ivrin', 'cuivienen', 'tarn-aeluin']);

// Ajustes de quem sumiria no escuro: a pedra é negra, a casa fica sob as árvores ou entre rochas.
const BRILHOS = {
  'minas-morgul': { forca: 2.6 },
  'barad-dur': { forca: 2.8, subida: 26, clarao: 0.5 },
  'cirith-ungol': { forca: 2.4, subida: 16, clarao: 0.6 },
  angband: { forca: 2, subida: 9, clarao: 0.65 },
  valfenda: { forca: 1.5, subida: 7, clarao: 0.7 },
  rhosgobel: { forca: 1.6, subida: 11, clarao: 0.9 },
  nogrod: { forca: 1.5, subida: 9, clarao: 0.9 },
  erebor: { forca: 1.5, subida: 11, clarao: 0.8 },
  eldalonde: { forca: 1.3, subida: 8, clarao: 0.9 },
};

/* ---------- ferramentas de maquete ---------- */

// Número estável entre 0 e 1.
export const acaso = (i, semente) => {
  const n = Math.sin(i * 127.1 + semente * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Refaz as normais de uma peça para as faces parecerem planas, como pedra talhada. */
export function facetar(geometria) {
  const solta = geometria.index ? geometria.toNonIndexed() : geometria;
  solta.computeVertexNormals();
  return solta;
}

/**
 * Junta peças [geometria, cor] em uma geometria só. As curvas ficam lisas, e o resto, com faces planas.
 * Um terceiro item, o nome do material em TIPOS, vira o atributo "tipo".
 */
export function juntar(pecas) {
  let total = 0;
  const comTipo = pecas.some(([, , tipo]) => tipo);
  const soltas = pecas.map(([geometria, tinta, tipo]) => {
    const solta = geometria.index ? geometria.toNonIndexed() : geometria;
    if (solta !== geometria) geometria.dispose();
    if (!solta.attributes.normal) solta.computeVertexNormals();
    total += solta.attributes.position.count;
    return [solta, new THREE.Color(tinta), TIPOS[tipo]];
  });
  const posicoes = new Float32Array(total * 3);
  const normais = new Float32Array(total * 3);
  const cores = new Float32Array(total * 3);
  const tipos = new Uint8Array(comTipo ? total : 0);
  let i = 0;
  for (const [solta, { r, g, b }, tipo] of soltas) {
    posicoes.set(solta.attributes.position.array, i);
    normais.set(solta.attributes.normal.array, i);
    const fim = i + solta.attributes.position.count * 3;
    if (comTipo) tipos.fill(tipo, i / 3, fim / 3);
    if (solta.attributes.color) {
      cores.set(solta.attributes.color.array, i); // já veio pintada
      i = fim;
    }
    for (; i < fim; i += 3) {
      cores[i] = r;
      cores[i + 1] = g;
      cores[i + 2] = b;
    }
    solta.dispose();
  }
  const junta = new THREE.BufferGeometry();
  junta.setAttribute('position', new THREE.BufferAttribute(posicoes, 3));
  junta.setAttribute('normal', new THREE.BufferAttribute(normais, 3));
  junta.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  if (comTipo) junta.setAttribute('tipo', new THREE.BufferAttribute(tipos, 1));
  return junta;
}

const COR = {
  branco: '#f3eee0', marfim: '#e4dac3', cinza: '#a8a092', cinzaEscuro: '#6f6a64', negro: '#2c2a2e', negroClaro: '#47434a',
  azul: '#5b7c9b', azulClaro: '#8fb0c4', ardosia: '#66727c', telha: '#a65f3c', palha: '#c9a04c', ouro: '#e3b23c',
  madeira: '#7d5735', madeiraEscura: '#4e3622', verde: '#6f8c42', verdeEscuro: '#48653a', relva: '#a59f58', terra: '#a58d63', saia: '#6f685b',
  rocha: '#837b70', rochaEscura: '#5a5048', agua: '#4f93a8', espuma: '#e6f2f0', folhaOuro: '#e2b64a', prata: '#d5d6d0',
};

const JANELA = '#4f463e';
const FUNDACAO = 40; // quanto as bases descem, para não flutuar em terreno inclinado
const GRAU = Math.PI / 180;

/** Corta um polígono convexo ([x, z]) pelos lados de um disco centrado na origem. */
function cortarNoDisco(poligono, raio, lados = 24) {
  for (let i = 0; i < lados && poligono.length; i++) {
    const a = ((i + 0.5) / lados) * Math.PI * 2;
    const fora = ([x, z]) => x * Math.cos(a) + z * Math.sin(a) - raio;
    poligono = poligono.flatMap((p, j) => {
      const q = poligono[(j + 1) % poligono.length];
      const [dp, dq] = [fora(p), fora(q)];
      const saida = dp <= 0 ? [p] : [];
      if (dp * dq < 0) saida.push([p[0] + ((q[0] - p[0]) * dp) / (dp - dq), p[1] + ((q[1] - p[1]) * dp) / (dp - dq)]);
      return saida;
    });
  }
  return poligono;
}

// Variação suave entre 0 e 1 no espaço, para esculpir rochas.
function ondula(x, y, z, semente) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [a, b, c] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let soma = 0;
  for (let n = 0; n < 8; n++) {
    const [p, q, r] = [n & 1, (n >> 1) & 1, n >> 2];
    const peso = (p ? a : 1 - a) * (q ? b : 1 - b) * (r ? c : 1 - c);
    soma += peso * acaso((i + p) * 17 + (j + q) * 59 + (k + r) * 113, semente);
  }
  return soma;
}

function criarMaquete(simples) {
  // Lados de uma peça redonda. Com quatro ou menos, a forma é mesmo quadrada.
  const voltas = (lados) => (lados <= 4 ? lados : Math.min(simples ? 32 : 64, Math.max(simples ? 8 : 16, Math.round(lados * (simples ? 1.3 : 2.4)))));
  // As torres negras de pedra continuam facetadas.
  const talhada = (lados, cor) => lados <= 4 || (lados <= 6 && cor === COR.negro);
  const pecas = [];
  const luzes = [];
  let semente = 1;
  const sorteio = () => acaso(semente++, 21);
  const por = (geometria, cor, tipo = tipoDaPeca(geometria, cor)) => pecas.push([geometria, cor, tipo]);
  // Cones e cúpulas coloridos são telhados; os verdes são copas.
  const deCobertura = (cor) => {
    const tipo = tipoDaCor(cor);
    return { liso: 'telha', madeira: 'telha', chao: 'folha' }[tipo] ?? tipo;
  };

  // Copa de árvore com gomos.
  function copa(raio) {
    const g = new THREE.IcosahedronGeometry(raio, simples ? 1 : 2);
    const { position: p, normal } = g.attributes;
    const s = semente++;
    const f = (simples ? 2.2 : 3) / raio;
    for (let i = 0; i < p.count; i++) {
      const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
      const d = 1 + (ondula(px * f + 9, py * f + 9, pz * f + 9, s) - 0.5) * 0.5;
      p.setXYZ(i, px * d, py * d, pz * d);
      normal.setXYZ(i, px / raio, py / raio, pz / raio); // de esfera: a luz passa macia pela copa
    }
    g.userData.tipo = 'folha';
    return g;
  }

  const m = {
    pecas,
    luzes,
    copa,
    voltas,
    raio: 0,
    sorteio,

    caixa(x, y, z, l, h, p, cor, giro = 0) {
      por(new THREE.BoxGeometry(l, h, p).translate(0, h / 2, 0).rotateY(-giro * GRAU).translate(x, y, z), cor);
    },
    cilindro(x, y, z, base, topo, h, cor, lados = 10) {
      const reta = talhada(lados, cor);
      const g = new THREE.CylinderGeometry(topo, base, h, reta ? lados : voltas(lados));
      por((reta ? facetar(g) : g).translate(x, y + h / 2, z), cor);
    },
    cone(x, y, z, raio, h, cor, lados = 8) {
      const reta = talhada(lados, cor);
      const g = new THREE.ConeGeometry(raio, h, reta ? lados : voltas(lados));
      por((reta ? facetar(g) : g).translate(x, y + h / 2, z), cor, deCobertura(cor));
    },
    cupula(x, y, z, raio, cor, achatar = 1) {
      por(new THREE.SphereGeometry(raio, voltas(10), simples ? 5 : 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, achatar, 1).translate(x, y, z), cor, deCobertura(cor));
    },
    // Telhado de duas águas, com a cumeeira no sentido do comprimento.
    telhado(x, y, z, l, h, p, cor, giro = 0) {
      const perfil = new THREE.Shape([[-p / 2, 0], [p / 2, 0], [0, h]].map((c) => new THREE.Vector2(...c)));
      const g = new THREE.ExtrudeGeometry(perfil, { depth: l, bevelEnabled: false });
      por(g.translate(0, 0, -l / 2).rotateY(Math.PI / 2 - giro * GRAU).translate(x, y, z), cor, tipoDeTelhado(cor));
    },
    casa(x, y, z, l, h, p, parede, telha, giro = 0) {
      m.caixa(x, y - 3, z, l, h + 3, p, parede, giro);
      m.telhado(x, y + h, z, l * 1.12, h * 0.75, p * 1.25, telha, giro);
      if (simples) return;
      // Porta, janelas nos dois lados, cumeeira e chaminé.
      const [c, s] = [Math.cos(giro * GRAU), Math.sin(giro * GRAU)];
      const em = (a, b) => [x + a * c - b * s, z + a * s + b * c];
      const quantas = Math.min(8, Math.max(2, Math.round(l / (h * 0.9))));
      for (const lado of [1, -1]) {
        for (let i = 0; i < quantas; i++) {
          const [jx, jz] = em(((i + 0.5) / quantas - 0.5) * l * 0.94, (lado * p) / 2);
          const porta = lado > 0 && i === quantas >> 1;
          m.caixa(jx, porta ? y : y + h * 0.42, jz, h * (porta ? 0.26 : 0.18), h * (porta ? 0.56 : 0.28), p * 0.05, JANELA, giro);
        }
      }
      m.caixa(x, y + h * 1.72, z, l * 1.14, h * 0.07, p * 0.08, telha, giro);
      const [fx, fz] = em(l * 0.3, p * 0.22);
      m.caixa(fx, y + h * 1.2, fz, h * 0.17, h * 0.62, h * 0.17, parede, giro);
    },
    ameias(x, y, z, raio, cor, quantas = 8, tamanho = 1) {
      for (let i = 0; i < quantas; i++) {
        const a = (i / quantas) * 360;
        m.caixa(x + Math.cos(a * GRAU) * raio, y, z + Math.sin(a * GRAU) * raio, tamanho, tamanho * 1.4, tamanho * 1.3, cor, a);
      }
    },
    torre(x, y, z, raio, h, cor, corTopo) {
      m.cilindro(x, y - 4, z, raio * 1.12, raio, h + 4, cor);
      m.cilindro(x, y + h, z, raio * 1.25, raio * 1.25, raio * 0.5, cor);
      if (!simples) {
        m.cilindro(x, y + h * 0.62, z, raio * 1.12, raio * 1.12, raio * 0.18, cor);
        m.cilindro(x, y - 4, z, raio * 1.34, raio * 1.14, h * 0.12 + 4, cor); // pé em talude
        for (let i = 0; i < 10; i++) { // mísulas sob o topo
          const a = i * 36 * GRAU;
          m.caixa(x + Math.cos(a) * raio * 1.08, y + h - raio * 0.3, z + Math.sin(a) * raio * 1.08, raio * 0.3, raio * 0.3, raio * 0.2, cor, i * 36);
        }
      }
      if (corTopo) {
        m.cone(x, y + h + raio * 0.5, z, raio * 1.32, raio * 2.8, corTopo);
        if (!simples) m.cone(x, y + h + raio * 3.1, z, raio * 0.1, raio * 0.9, corTopo, 5);
      }
      else m.ameias(x, y + h + raio * 0.5, z, raio * 1.08, cor, 7, raio * 0.4);
      const janelas = simples ? 2 : 6;
      for (let i = 0; i < janelas; i++) m.janela(x, y + h * (0.4 + (i % 2) * 0.34), z, raio * 1.02, 90 + i * (simples ? 70 : 60), raio * 0.32);
    },
    // Abertura escura na face de uma torre de raio dado.
    janela(x, y, z, raio, angulo, t, cor = COR.negro) {
      const a = angulo * GRAU;
      m.caixa(x + Math.cos(a) * raio, y, z + Math.sin(a) * raio, t * 0.5, t * 1.8, t, cor, angulo);
    },
    // Muro em arco. Ângulos em graus: 0 = leste, 90 = sul.
    muro(raio, y, h, espessura, cor, { x = 0, z = 0, de = 0, ate = 360, lados = 24, ameias = true, achatar = 1 } = {}) {
      const n = Math.max(1, Math.round((lados * (simples ? 1 : 1.6) * (ate - de)) / 360));
      for (let i = 0; i < n; i++) {
        const [a, b] = [de + ((ate - de) * i) / n, de + ((ate - de) * (i + 1)) / n].map((g) => g * GRAU);
        const p = [Math.cos(a) * raio, Math.sin(a) * raio * achatar];
        const q = [Math.cos(b) * raio, Math.sin(b) * raio * achatar];
        m.pano(x + p[0], z + p[1], x + q[0], z + q[1], y, h, espessura, cor, ameias);
      }
    },
    // Trecho reto de muro entre dois pontos.
    pano(x1, z1, x2, z2, y, h, espessura, cor, ameias = true) {
      const l = Math.hypot(x2 - x1, z2 - z1);
      const giro = Math.atan2(z2 - z1, x2 - x1) / GRAU;
      m.caixa((x1 + x2) / 2, y, (z1 + z2) / 2, l + espessura * 0.6, h, espessura, cor, giro);
      if (!ameias) return;
      if (!simples) {
        // Pé mais largo e cordão de pedra sob as ameias.
        m.caixa((x1 + x2) / 2, y, (z1 + z2) / 2, l + espessura * 0.9, h * 0.16, espessura * 1.4, cor, giro);
        m.caixa((x1 + x2) / 2, y + h * 0.88, (z1 + z2) / 2, l + espessura * 0.8, h * 0.07, espessura * 1.28, cor, giro);
      }
      const n = Math.max(1, Math.round(l / (espessura * 2)));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        m.caixa(x1 + (x2 - x1) * t, y + h, z1 + (z2 - z1) * t, (l / n) * 0.5, espessura * 0.6, espessura, cor, giro);
      }
    },
    arco(x, y, z, l, h, cor, giro, fundo = COR.negro) {
      const g = giro * GRAU;
      m.caixa(x, y, z, l * 1.5, h * 1.25, l * 0.5, cor, giro);
      const [dx, dz] = [-Math.sin(g) * l * 0.27, Math.cos(g) * l * 0.27];
      for (const s of [1, -1]) {
        m.caixa(x + dx * s, y, z + dz * s, l, h * 0.7, 0.4, fundo, giro);
        por(new THREE.CylinderGeometry(l / 2, l / 2, 0.4, voltas(10)).rotateX(Math.PI / 2).rotateY(-g).translate(x + dx * s, y + h * 0.7, z + dz * s), fundo);
      }
    },
    ponte(x1, z1, x2, z2, y, largura, cor, pilares = 4) {
      const l = Math.hypot(x2 - x1, z2 - z1);
      const giro = Math.atan2(z2 - z1, x2 - x1) / GRAU;
      const [cx, cz] = [(x1 + x2) / 2, (z1 + z2) / 2];
      m.caixa(cx, y, cz, l, 1.6, largura, cor, giro);
      const g = giro * GRAU;
      for (const s of [1, -1]) {
        m.caixa(cx - Math.sin(g) * largura * 0.45 * s, y + 1.6, cz + Math.cos(g) * largura * 0.45 * s, l, 1, largura * 0.12, cor, giro);
      }
      for (let i = 0; i < pilares; i++) {
        const t = (i + 0.5) / pilares;
        m.caixa(x1 + (x2 - x1) * t, y - 14, z1 + (z2 - z1) * t, largura * 0.35, 14, largura * 0.9, cor, giro);
      }
    },
    // Chão da maquete: um platô baixo, de borda irregular, que mergulha no relevo.
    // Por baixo, a rocha só aparece onde o terreno desce.
    base(raio, cor, altura = 1.5, lados = 18, achatar = 1) {
      m.raio ||= raio;
      const g = new THREE.CylinderGeometry(raio, raio * 1.12, FUNDACAO, voltas(lados));
      por(g.translate(0, -FUNDACAO / 2 - 0.8, 0).scale(1, 1, achatar), COR.saia, 'rocha');
      const chao = new THREE.RingGeometry(0, raio * 1.05, voltas(lados * 1.6), simples ? 8 : 18).rotateX(-Math.PI / 2);
      const p = chao.attributes.position;
      const s = semente++;
      for (let k = 0; k < p.count; k++) {
        const [px, pz] = [p.getX(k), p.getZ(k)];
        const r = Math.hypot(px, pz) / raio;
        const recorte = (ondula(px * 0.11 + 9, 1, pz * 0.11 + 9, s) - 0.5) * 0.16;
        p.setY(k, altura - (altura + 1.6) * THREE.MathUtils.smoothstep(r + recorte, 0.9, 1.03));
      }
      chao.computeVertexNormals();
      por(chao.scale(1, 1, achatar), cor, 'chao');
    },
    // `frente` é o z até onde a rocha avança: deixa livre a fachada encostada nela.
    rochedo(x, y, z, raio, h, cor, topo = 0.35, lados = 8, frente = Infinity) {
      const g = new THREE.CylinderGeometry(raio * topo, raio, h, voltas(lados), simples ? 4 : 14);
      const p = g.attributes.position;
      const s = semente++;
      const grosso = 1.7 / raio; // tamanho dos blocos
      for (let i = 0; i < p.count; i++) {
        // O desvio depende da posição: vértices iguais continuam juntos.
        const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
        const bloco = ondula(px * grosso + 9, py * grosso + 9, pz * grosso + 9, s) - 0.5;
        const lasca = ondula(px * grosso * 3 + 9, py * grosso * 3 + 9, pz * grosso * 3 + 9, s + 1) - 0.5;
        const d = 1 + bloco * 0.6 + lasca * 0.24;
        p.setXYZ(i, px * d, py > h * 0.49 ? py + (bloco + lasca * 0.6) * h * 0.4 * (1 - topo) : py, Math.min(pz * d, frente - z));
      }
      por(facetar(g).translate(x, y + h / 2, z), cor, 'rocha');
    },
    arvore(x, y, z, h, cor = COR.verde, conifera = false) {
      m.cilindro(x, y - 2, z, h * 0.06, h * 0.04, h * 0.45 + 2, COR.madeira, 5);
      if (conifera) {
        for (let i = 0; i < 3; i++) m.cone(x, y + h * (0.2 + i * 0.22), z, h * (0.25 - i * 0.06), h * 0.42, cor, 6);
      } else por(copa(h * 0.32).scale(1, 1.1, 1).rotateY(x + z).translate(x, y + h * 0.66, z), cor, 'folha');
    },
    // Faixa de água, cortada na borda da base para não sobrar sobre o mapa.
    agua(x, y, z, l, p, giro = 0, cor = COR.agua) {
      const [c, s] = [Math.cos(giro * GRAU), Math.sin(giro * GRAU)];
      let faixa = [[-l, -p], [l, -p], [l, p], [-l, p]].map(([a, b]) => [x + (a * c - b * s) / 2, z + (a * s + b * c) / 2]);
      if (m.raio) faixa = cortarNoDisco(faixa, m.raio * 0.97);
      if (faixa.length < 3) return;
      const forma = new THREE.Shape(faixa.map(([a, b]) => new THREE.Vector2(a, -b)));
      por(new THREE.ExtrudeGeometry(forma, { depth: 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), cor, 'agua');
    },
    cascata(x, y, z, l, h, giro = 0) {
      por(new THREE.BoxGeometry(l, h, 1).translate(0, h / 2, 0).rotateY(-giro * GRAU).translate(x, y, z), COR.espuma, 'agua');
      por(new THREE.IcosahedronGeometry(l * 0.55, 1).scale(1, 0.45, 1).translate(x, y, z), COR.espuma, 'liso');
    },
    navio(x, z, t, giro, vela, casco = COR.madeira) {
      const g = new THREE.CylinderGeometry(t * 0.34, t * 0.16, t * 0.35, voltas(8)).scale(1, 1, 2.7).translate(0, t * 0.12, 0);
      por(g.rotateY(Math.PI / 2 - giro * GRAU).translate(x, 0, z), casco, 'madeira');
      m.cilindro(x, 0, z, t * 0.04, t * 0.03, t * 1.5, COR.madeiraEscura, 5);
      por(new THREE.BoxGeometry(t * 0.08, t * 0.85, t * 1.05).translate(0, t * 0.425, 0).rotateY(-giro * GRAU).translate(x, t * 0.5, z), vela, 'liso');
      const f = giro * GRAU;
      m.cone(x + Math.cos(f) * t * 0.85, t * 0.2, z + Math.sin(f) * t * 0.85, t * 0.1, t * 0.7, casco, 5);
    },
    // Casas espalhadas em uma faixa circular, viradas para o centro.
    casario(dentro, fora, y, quantas, altura, paredes, telhas, { de = 0, ate = 360, x = 0, z = 0, torres = 0 } = {}) {
      for (let i = 0; i < quantas; i++) {
        const a = de + ((ate - de) * (i + 0.5)) / quantas + (sorteio() - 0.5) * 4;
        const r = dentro + (fora - dentro) * (0.25 + sorteio() * 0.5);
        const t = altura * (0.75 + sorteio() * 0.6);
        const [px, pz] = [x + Math.cos(a * GRAU) * r, z + Math.sin(a * GRAU) * r];
        const parede = paredes[Math.floor(sorteio() * paredes.length)];
        const telha = telhas[Math.floor(sorteio() * telhas.length)];
        if (sorteio() < torres) m.torre(px, y, pz, altura * 0.32, t * 1.9, parede, telha);
        else m.casa(px, y, pz, altura * (0.9 + sorteio() * 0.5), t, altura * 0.8, parede, telha, a + 90);
      }
    },
    luz(x, y, z, raio, cor) {
      luzes.push([new THREE.IcosahedronGeometry(raio, 1).translate(x, y, z), cor]);
    },
    brilho(x, y, z, l, h, p, cor, giro = 0) {
      luzes.push([new THREE.BoxGeometry(l, h, p).translate(0, h / 2, 0).rotateY(-giro * GRAU).translate(x, y, z), cor]);
    },
  };
  return m;
}

const emCirculo = (n, raio, faz, inicio = 0) => {
  for (let i = 0; i < n; i++) {
    const g = inicio + (i / n) * 360;
    faz(Math.cos(g * GRAU) * raio, Math.sin(g * GRAU) * raio, g, i);
  }
};

const { branco, marfim, cinza, cinzaEscuro, negro, negroClaro, azul, azulClaro, ardosia, telha, palha, ouro } = COR;
const { madeira, madeiraEscura, verde, verdeEscuro, relva, terra, rocha, rochaEscura, folhaOuro, prata } = COR;

/* ---------- maquetes ---------- */

// Torre quadrada, com ameias nos quatro lados.
function quadrada(m, x, y, z, lado, h, cor, giro) {
  m.caixa(x, y - 4, z, lado, h + 4, lado, cor, giro);
  m.caixa(x, y + h, z, lado * 1.18, lado * 0.16, lado * 1.18, cor, giro);
  const [c, s] = [Math.cos(giro * GRAU), Math.sin(giro * GRAU)];
  for (const [a, b] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) {
    const [p, q] = [a * lado * 0.48, b * lado * 0.48];
    m.caixa(x + p * c - q * s, y + h + lado * 0.16, z + p * s + q * c, lado * 0.22, lado * 0.24, lado * 0.22, cor, giro);
  }
  m.caixa(x - lado * 0.5 * s, y + h * 0.6, z + lado * 0.5 * c, lado * 0.16, lado * 0.42, 0.4, negro, giro);
}

// Tronco deitado.
const tora = (m, x, y, z, l, raio, cor, giro) =>
  m.pecas.push([new THREE.CylinderGeometry(raio, raio, l, 8).rotateZ(Math.PI / 2).rotateY(-giro * GRAU).translate(x, y + raio, z), cor]);

// Aterro em anel, ou cheio quando `dentro` é 0.
function dique(m, x, z, dentro, fora, h, cor, talude = h * 1.1) {
  const perfil = [[fora, -8], [fora, 0], [fora - talude, h]];
  if (dentro) perfil.push([dentro + talude, h], [dentro, 0]);
  else perfil.push([0, h]);
  const g = new THREE.LatheGeometry(perfil.map((p) => new THREE.Vector2(...p)), m.voltas(20));
  m.pecas.push([facetar(g).translate(x, 0, z), cor]);
}

// Pico rochoso com o alto coberto de neve, tudo na mesma forma.
function picoNevado(m, x, y, z, raio, h, cor, frente = Infinity) {
  const g = new THREE.ConeGeometry(raio, h, m.voltas(9), 8);
  const p = g.attributes.position;
  const [s, f] = [Math.round(x * 3 + z), 3 / raio];
  for (let i = 0; i < p.count; i++) {
    const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
    const d = 1 + (ondula(a * f + 9, b * f + 9, c * f + 9, s) - 0.5) * 0.7;
    p.setXYZ(i, a * d, b, Math.min(c * d, frente - z));
  }
  const solta = facetar(g).attributes.position.array;
  const partes = [[], []];
  for (let i = 0; i < solta.length; i += 9) {
    const meio = (solta[i + 1] + solta[i + 4] + solta[i + 7]) / 3 / h + 0.5;
    partes[meio + (m.sorteio() - 0.5) * 0.12 > 0.66 ? 1 : 0].push(...solta.slice(i, i + 9));
  }
  partes.forEach((lista, i) => {
    const parte = new THREE.BufferGeometry();
    parte.setAttribute('position', new THREE.Float32BufferAttribute(lista, 3));
    m.pecas.push([facetar(parte).translate(x, y + h / 2, z), i ? '#e3e6e8' : cor]);
  });
}

// Navio ainda no estaleiro: quilha, cavernas e escoras.
function cascoEmObra(m, x, z, t, giro) {
  const [c, s] = [Math.cos(giro * GRAU), Math.sin(giro * GRAU)];
  const em = (a, b) => [x + a * c - b * s, z + a * s + b * c];
  m.caixa(x, 1.5, z, t * 2, 0.9, 0.9, madeiraEscura, giro);
  for (let i = -4; i <= 4; i++) {
    const largo = t * 0.34 * Math.sqrt(1 - (i / 5) ** 2);
    const alto = t * (0.42 + (i / 4) ** 2 * 0.2);
    m.caixa(...inserir(em((i / 4) * t * 0.9, 0), 2), 0.6, 0.7, largo * 2, '#b98a55', giro);
    for (const l of [1, -1]) m.caixa(...inserir(em((i / 4) * t * 0.9, l * largo), 2), 0.6, alto, 0.6, '#b98a55', giro);
  }
  for (const l of [1, -1]) for (const a of [-0.6, 0, 0.6]) m.caixa(...inserir(em(a * t, l * t * 0.52), 0), 0.5, t * 0.75, 0.5, madeiraEscura, giro);
}
const inserir = ([x, z], y) => [x, y, z];

// Casa élfica do litoral, com telhado de casco emborcado.
function casaQuilha(m, x, y, z, l, h, p, parede, telhado, giro) {
  m.caixa(x, y - 3, z, l, h + 3, p, parede, giro);
  const g = new THREE.SphereGeometry(1, m.voltas(8), 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(l * 0.66, h * 0.95, p * 0.68);
  m.pecas.push([g.rotateY(-giro * GRAU).translate(x, y + h, z), telhado]);
  const [dx, dz] = [-Math.sin(giro * GRAU) * p * 0.5, Math.cos(giro * GRAU) * p * 0.5];
  for (const s of [1, -1]) m.caixa(x + dx * s, y, z + dz * s, h * 0.3, h * 0.62, 0.3, '#4d5560', giro);
}

// Tronco ou galho entre dois pontos.
function galho(m, a, b, base, ponta, cor, lados = 6) {
  const [de, ate] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const eixo = ate.clone().sub(de);
  const g = new THREE.CylinderGeometry(ponta, base, eixo.length(), lados);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eixo.normalize()));
  m.pecas.push([g.translate(...de.add(ate).multiplyScalar(0.5).toArray()), cor]);
}

// Uma das Duas Árvores: tronco torcido, galhos em leque e copa com flores acesas. Sem `flor`, está morta.
function arvoreSagrada(m, x, y, z, h, casca, folhas, flor, inclina = 0) {
  const nos = [0, 1, 2, 3, 4].map((i) => [x + inclina * i + Math.sin(i * 1.9 + x) * h * 0.02, y + h * 0.13 * i, z + Math.cos(i * 1.7) * h * 0.02]);
  for (let i = 0; i < 4; i++) galho(m, nos[i], nos[i + 1], h * (0.062 - i * 0.009), h * (0.053 - i * 0.009), casca, 9);
  emCirculo(6, h * 0.13, (a, b) => galho(m, [x + a, y - 1.5, z + b], [x, y + h * 0.1, z], h * 0.012, h * 0.035, casca), 15);
  const pontas = [];
  for (let i = 0; i < 11; i++) {
    const no = nos[2 + (i % 3)];
    const g = i * 137.5 * GRAU;
    const alcance = h * (0.34 - (i % 3) * 0.07);
    const meio = [no[0] + Math.cos(g) * alcance * 0.55, no[1] + h * 0.12, no[2] + Math.sin(g) * alcance * 0.55];
    const fim = [no[0] + Math.cos(g) * alcance, no[1] + h * (flor ? 0.2 : 0.14) + m.sorteio() * h * 0.08, no[2] + Math.sin(g) * alcance];
    galho(m, no, meio, h * 0.022, h * 0.013, casca);
    galho(m, meio, fim, h * 0.013, h * 0.004, casca);
    if (!flor) galho(m, meio, [meio[0] + Math.sin(g) * h * 0.1, meio[1] + h * 0.09, meio[2] - Math.cos(g) * h * 0.1], h * 0.009, h * 0.003, casca);
    pontas.push(fim);
  }
  pontas.push([nos[4][0], y + h * 0.82, nos[4][2]]);
  if (!flor) return galho(m, nos[4], pontas.at(-1), h * 0.02, h * 0.004, casca);
  pontas.forEach(([a, b, c], i) => {
    const r = h * (i === 11 ? 0.17 : 0.125 + (i % 3) * 0.018);
    m.pecas.push([m.copa(r).scale(1.1, 0.72, 1.1).translate(a, b, c), folhas[i % folhas.length]]);
    // Cachos de luz pendentes sob a copa e no alto dela.
    for (let k = 0; k < 5; k++) {
      const q = (k * 72 + i * 31) * GRAU;
      m.luz(a + Math.cos(q) * r * 1.02, b - r * 0.28 + (k % 2) * r * 0.6, c + Math.sin(q) * r * 1.02, h * 0.017, flor);
    }
  });
}

// Salgueiro: copa baixa com ramos que caem até perto do chão.
function salgueiro(m, x, y, z, h, folha, casca = '#8d8778') {
  m.cilindro(x, y - 2, z, h * 0.07, h * 0.045, h * 0.62 + 2, casca, 6);
  m.pecas.push([m.copa(h * 0.3).scale(1.15, 0.62, 1.15).translate(x, y + h * 0.74, z), folha]);
  emCirculo(9, h * 0.31, (a, b, g, i) => {
    const queda = h * (0.42 + (i % 3) * 0.08);
    m.pecas.push([new THREE.ConeGeometry(h * 0.085, queda, 5).rotateX(Math.PI).translate(x + a, y + h * 0.72 - queda / 2, z + b), folha]);
  }, x * 7);
}

// Campanário aberto, com o sino à mostra.
function campanario(m, x, y, z, raio, h, telhado) {
  m.cilindro(x, y - 3, z, raio * 1.12, raio, h + 3, branco);
  m.cilindro(x, y + h, z, raio * 1.3, raio * 1.3, raio * 0.3, marfim);
  emCirculo(6, raio, (a, b) => m.cilindro(x + a, y + h + raio * 0.3, z + b, raio * 0.14, raio * 0.14, raio * 2, branco, 6));
  m.cilindro(x, y + h + raio * 0.7, z, raio * 0.62, raio * 0.3, raio * 1.1, '#a9742f', 9);
  m.cilindro(x, y + h + raio * 2.3, z, raio * 1.35, raio * 1.35, raio * 0.25, marfim);
  m.cone(x, y + h + raio * 2.5, z, raio * 1.4, raio * 2.6, telhado);
}

// Navio-cisne dos Teleri: casco branco, pescoço curvo, bico de ouro e olhos de azeviche.
function navioCisne(m, x, y, z, t, giro) {
  const [c, s] = [Math.cos(giro * GRAU), Math.sin(giro * GRAU)];
  const em = (a, b, l = 0) => [x + a * t * c - l * t * s, y + b * t, z + a * t * s + l * t * c];
  const alvo = '#fbf9f3';
  const casco = new THREE.SphereGeometry(1, m.voltas(8), 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(t * 0.95, t * 0.4, t * 0.34);
  m.pecas.push([casco.rotateY(-giro * GRAU).translate(x, y + t * 0.3, z), alvo]);
  m.caixa(x, y + t * 0.24, z, t * 1.5, t * 0.06, t * 0.44, '#d9cfb8', giro);
  const curva = [[0.82, 0.26], [1.02, 0.5], [0.98, 0.76], [0.92, 0.96], [1.0, 1.08]];
  for (let i = 0; i < 4; i++) galho(m, em(...curva[i]), em(...curva[i + 1]), t * (0.13 - i * 0.02), t * (0.11 - i * 0.02), alvo, 8);
  m.pecas.push([new THREE.IcosahedronGeometry(t * 0.1, 1).translate(...em(1.03, 1.09)), alvo]);
  galho(m, em(1.08, 1.08), em(1.3, 1.0), t * 0.055, t * 0.01, ouro);
  for (const l of [1, -1]) {
    m.pecas.push([new THREE.IcosahedronGeometry(t * 0.026, 0).translate(...em(1.08, 1.12, l * 0.08)), '#121114']);
    // Asas erguidas nos flancos da popa.
    m.pecas.push([new THREE.SphereGeometry(1, 8, 5).scale(t * 0.5, t * 0.26, t * 0.05).rotateZ(0.35).rotateY(-giro * GRAU).translate(...em(-0.5, 0.44, l * 0.3)), alvo]);
  }
  galho(m, em(0, 0.2), em(0, 1.7), t * 0.035, t * 0.025, '#cdbf9f');
  const vela = new THREE.SphereGeometry(1, 8, 6, 0, Math.PI).scale(t * 0.42, t * 0.55, t * 0.2).rotateY(Math.PI / 2 - giro * GRAU);
  m.pecas.push([vela.translate(...em(0.04, 1.05)), '#f4efe3']);
}

const ferroVelho = '#3d3a3c';

const MODELOS = {
  // Sete círculos na encosta do Mindolluin, muro externo escuro, esporão de rocha como
  // a quilha de um navio até o último nível, e a Torre Branca no alto.
  'minas-tirith'(m, { era }) {
    m.rochedo(-62, -30, -4, 74, 128, rocha, 0.3, 9);
    m.rochedo(-52, -30, -46, 46, 88, rocha, 0.3);
    m.base(80, relva, 0.5, 24);
    const DEGRAU = 11;
    for (let i = 0; i < 7; i++) {
      const raio = 74 - i * 9.6;
      const y = i * DEGRAU;
      const muralha = i ? branco : '#4b4a50';
      m.cilindro(0, y - (i ? 0 : 20), 0, raio * 1.015, raio, DEGRAU + (i ? 0 : 20), muralha, 32);
      m.cilindro(0, y + DEGRAU, 0, raio - 1.4, raio - 1.4, 0.3, i === 6 ? relva : marfim, 32);
      m.muro(raio - 0.8, y + DEGRAU, 1.8, 1.4, muralha, { lados: 32 });
      // Portões alternados, para que o caminho cruze a cidade várias vezes.
      const portao = i ? (i % 2 ? 34 : -34) : 0;
      const [px, pz] = [Math.cos(portao * GRAU) * raio, Math.sin(portao * GRAU) * raio];
      m.arco(px, y - 0.5, pz, i ? 4 : 7, i ? 7 : 10, muralha, portao + 90);
      if (i === 0) for (const s of [1, -1]) m.torre(raio, 0, 9 * s, 3.4, 17, muralha);
      if (i < 6) {
        const n = 30 - i * 4;
        const faixa = { de: i ? 20 : 8, ate: i ? 340 : 352, torres: 0.14 };
        m.casario(raio - 9.4, raio - 1.6, y + DEGRAU, n, 4.6, [branco, marfim, '#ddd6c6'], [ardosia, azul, cinza], faixa);
      }
    }
    // O esporão, do segundo círculo até a borda da Cidadela.
    const quilha = new THREE.Shape([[0, -9], [57, -1.2], [60, 0], [57, 1.2], [0, 9]].map((c) => new THREE.Vector2(...c)));
    m.pecas.push([new THREE.ExtrudeGeometry(quilha, { depth: 66, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 11, 0), '#d8cfba']);
    m.pano(16, -7, 58, -1, 77, 1.6, 1, branco);
    m.pano(16, 7, 58, 1, 77, 1.6, 1, branco);
    // Cidadela, pátio da fonte e Árvore Branca.
    const topo = 77;
    m.casa(-8, topo, 0, 13, 8, 7, branco, ardosia, 0);
    m.cilindro(-1, topo, 0, 4.6, 3.4, 26, branco, 8);
    m.ameias(-1, topo + 26, 0, 3.6, branco, 8, 1.1);
    m.cilindro(-1, topo + 26, 0, 2.8, 2, 14, branco, 8);
    m.cone(-1, topo + 40, 0, 2.6, 15, branco, 8);
    for (const y of [8, 16, 30]) emCirculo(4, y > 26 ? 2.4 : 3.8, (x, z, g) => m.janela(-1, topo + y, 0, Math.hypot(x, z), g, 0.9, ardosia), 45);
    emCirculo(4, 5.4, (x, z) => m.torre(x - 1, topo, z, 1, 11, branco, ardosia), 45);
    m.cilindro(9, topo, 0, 2.2, 2.2, 0.8, COR.agua, 10);
    m.arvore(9, topo, 3.6, 7, era === 2 ? '#f7f3ea' : '#cfc8ba');
    m.brilho(-1, topo + 54.5, 0, 0.3, 5, 0.3, branco);
    m.brilho(0.9, topo + 56.5, 0, 3.6, 2.4, 0.2, '#22252c');
  },

  // A Última Casa Amiga: varandas e telhados em um vale fundo, entre quedas-d'água.
  valfenda(m) {
    m.base(66, relva, 1, 16);
    m.rochedo(-6, -20, -58, 48, 84, rocha, 0.45, 9);
    m.rochedo(50, -20, -38, 38, 72, rocha, 0.4);
    m.rochedo(-56, -20, -30, 36, 66, rocha, 0.4);
    m.rochedo(64, -20, 14, 26, 38, rocha, 0.4);
    m.rochedo(-66, -20, 16, 24, 32, rocha, 0.4);
    // Terraço da casa, sobre o rio.
    m.rochedo(4, -10, -14, 42, 24, '#8d8578', 0.86, 12);
    m.cascata(-32, 2, -22, 5, 34, 20);
    m.cascata(-24, 2, -18, 3, 26, 20);
    m.cascata(40, 2, -14, 5, 32, -30);
    m.cascata(20, 2, 12, 3, 12);
    m.agua(-4, 0.8, 32, 118, 11, 6);
    m.agua(-34, 0.8, 6, 7, 42, 14);
    m.agua(41, 0.8, 10, 7, 40, -14);
    m.ponte(-12, 22, -14, 46, 6, 3.4, marfim, 2);
    const parede = '#eadcc0';
    const cobre = '#8d6a4a';
    const y = 14;
    m.casa(4, y, -18, 30, 9, 11, parede, cobre, 0);
    m.casa(-12, y, -10, 18, 7, 9, parede, cobre, 90);
    m.casa(20, y, -9, 18, 7, 9, parede, cobre, 90);
    m.casa(4, y + 7, -24, 16, 9, 9, parede, '#7a8a86', 0);
    m.torre(-7, y, -21, 3, 21, parede, '#7a8a86');
    m.torre(17, y, -21, 2.6, 17, parede, cobre);
    // Pavilhão do Conselho e pórtico de colunas.
    m.cilindro(4, y, 6, 8, 8, 1.2, marfim, 12);
    emCirculo(8, 6.6, (x, z) => m.cilindro(4 + x, y + 1, 6 + z, 0.5, 0.5, 6, marfim, 6));
    m.cone(4, y + 7, 6, 8.4, 4.5, cobre, 8);
    for (let i = 0; i < 9; i++) m.cilindro(-8 + i * 3, y, -10.5, 0.45, 0.45, 6, marfim, 5);
    m.caixa(4, y + 6, -10.5, 27, 1, 1.6, marfim);
    for (const [x, z] of [[-34, 26], [-24, 10], [30, 8], [34, 26], [16, 24], [-46, 42], [44, 44], [22, 48], [-28, 50], [4, 52]]) {
      m.arvore(x, z < 12 ? 6 : 1, z, 11 + m.sorteio() * 5, m.sorteio() < 0.35 ? '#c98f3c' : verde);
    }
    for (const [x, z] of [[-40, -46], [-22, -62], [16, -60], [46, -44], [60, -30]]) m.arvore(x, 34, z, 16, verdeEscuro, true);
    for (const [x, z] of [[-2, -9.8], [10, -9.8], [4, 6]]) m.luz(x, y + 3, z, 0.9, '#ffd98a');
  },

  // Cidade branca sobre a colina de Amon Gwareth, no meio de uma planície verde.
  gondolin(m) {
    m.base(78, '#9aa758', 0.6, 24);
    m.rochedo(0, -8, 0, 56, 36, '#8d8a84', 0.84, 14);
    m.cilindro(0, 25, 0, 48, 46, 3, marfim, 26);
    m.muro(46, 27, 9, 2.2, branco, { lados: 26 });
    emCirculo(10, 46, (x, z) => m.torre(x, 27, z, 2.8, 14, branco, azulClaro), 18);
    m.arco(46, 27, 0, 6, 9, branco, 90);
    // Escadaria até a planície.
    for (let i = 0; i < 9; i++) m.caixa(49 + i * 2.6, 24 - i * 3, 0, 3, 4, 8, marfim);
    m.casario(34, 45, 28, 24, 6, [branco, marfim], [azulClaro, prata, azul], { torres: 0.3, de: 12, ate: 348 });
    m.cilindro(0, 27, 0, 33, 32, 8, branco, 22);
    m.muro(32, 35, 2, 1, branco, { lados: 22 });
    m.casario(20, 31, 35, 16, 6.4, [branco, marfim], [azulClaro, prata], { torres: 0.4 });
    m.cilindro(0, 35, 0, 19, 18, 8, branco, 18);
    // Torre do Rei, a mais alta da cidade.
    m.casa(0, 43, 0, 20, 8, 11, branco, azulClaro, 0);
    m.cilindro(0, 43, 0, 6, 4.4, 34, branco, 10);
    m.ameias(0, 77, 0, 4.4, branco, 8, 1.2);
    m.cilindro(0, 77, 0, 3.4, 2.6, 16, branco, 10);
    m.cone(0, 93, 0, 3.6, 17, azulClaro, 8);
    emCirculo(4, 8, (x, z) => m.torre(x, 43, z, 1.7, 20, branco, azulClaro), 45);
    // Glingal e Belthil, imagens das Duas Árvores, e as fontes do rei.
    m.arvore(14, 43, 7, 11, ouro);
    m.arvore(14, 43, -7, 11, '#eef0f2');
    m.luz(14, 50, 7, 1.2, '#ffe08a');
    m.luz(14, 50, -7, 1.2, '#ffffff');
    for (const z of [12, -12]) {
      m.cilindro(2, 43, z, 2.6, 2.6, 0.9, COR.agua, 10);
      m.cone(2, 43, z, 0.7, 5, COR.espuma, 6);
    }
    emCirculo(14, 68, (x, z) => m.arvore(x, 0, z, 8 + m.sorteio() * 4, verde), 11);
  },

  // Capital de Númenor: torres claras em volta da casa do rei, com Nimloth no pátio.
  armenelos(m) {
    m.base(72, '#a9a865', 1, 24);
    m.cilindro(0, -10, 0, 64, 62, 16, marfim, 28);
    m.muro(62, 6, 7, 2, branco, { lados: 28 });
    emCirculo(12, 62, (x, z) => m.torre(x, 6, z, 2.8, 12, branco, ouro), 15);
    m.arco(62, 0, 0, 8, 12, branco, 90);
    m.casario(46, 60, 6, 32, 6, [branco, marfim, '#eadfc8'], [telha, '#c07f4a', azul], { torres: 0.16, de: 8, ate: 352 });
    m.cilindro(0, 6, 0, 45, 43, 7, branco, 24);
    m.casario(28, 42, 13, 20, 7, [branco, marfim], [azul, '#c07f4a'], { torres: 0.3 });
    m.cilindro(0, 13, 0, 27, 25, 8, branco, 20);
    m.muro(25, 21, 2, 1, branco, { lados: 20 });
    // Casa do rei.
    m.caixa(-4, 21, 0, 26, 9, 18, branco);
    m.cupula(-4, 30, 0, 9, ouro, 0.9);
    m.cone(-4, 37, 0, 0.8, 6, ouro, 6);
    for (let i = 0; i < 7; i++) m.cilindro(10.4, 21, -8 + i * 2.7, 0.7, 0.6, 9, marfim, 6);
    m.caixa(10.4, 30, 0, 2.2, 1.6, 19, marfim);
    for (const [x, z] of [[-17, 9], [-17, -9], [9, 11], [9, -11]]) m.torre(x, 21, z, 2.6, 26, branco, ouro);
    m.torre(-22, 21, 0, 4, 44, branco, ouro);
    m.arvore(18, 21, 0, 9, '#f8f5ee');
    // O templo de cúpula de prata que Sauron mandou erguer.
    m.cilindro(-34, 13, 34, 11, 11, 11, cinza, 18);
    m.cupula(-34, 24, 34, 11, prata, 0.8);
    emCirculo(10, 66, (x, z) => m.arvore(x, 0, z, 9, verde), 27);
  },

  // Pico sagrado: caminho em espiral e um recinto aberto, sem templo nem telhado.
  meneltarma(m) {
    m.rochedo(0, -26, 0, 24, 30, '#b6a888', 0.62, 12);
    m.cilindro(0, 2, 0, 14, 13, 2.4, marfim, 16);
    m.cilindro(0, 4.2, 0, 10, 10, 0.4, relva, 16);
    emCirculo(3, 12.4, (x, z) => m.rochedo(x, 3, z, 1.6, 6, branco, 0.4, 5), 30);
    for (let i = 0; i < 26; i++) {
      const g = i * 28;
      const r = 14.5 + i * 0.42;
      m.caixa(Math.cos(g * GRAU) * r, 1 - i * 1.05, Math.sin(g * GRAU) * r, 3, 1.1, 8, marfim, g);
    }
  },

  // Cidade de árvores: mallorns de tronco prateado e folhas douradas, com plataformas,
  // dentro de um muro verde cercado por um fosso.
  'caras-galadhon'(m) {
    m.base(66, '#a3a052', 0.6, 22);
    m.cilindro(0, -6, 0, 62, 62, 6.8, '#b9ad86', 24);
    m.cilindro(0, -6, 0, 58, 56, 12, '#5f7c3e', 24);
    m.muro(55, 6, 6, 3, '#577338', { lados: 24, ameias: false });
    m.rochedo(0, 0, 0, 40, 20, '#7f9447', 0.55, 14);
    // Ponte branca e portões ao sul.
    m.ponte(0, 53, 0, 78, 5, 6, branco, 2);
    m.arco(0, 6, 55, 5, 9, branco, 0);
    for (const s of [1, -1]) m.torre(7 * s, 5, 55, 2, 11, branco, prata);
    const mallorn = (x, y, z, h, andares) => {
      m.cilindro(x, y - 4, z, h * 0.075, h * 0.035, h * 0.86 + 4, prata, 8);
      emCirculo(5, h * 0.055, (dx, dz, g) => m.caixa(x + dx, y - 2, z + dz, h * 0.09, h * 0.07 + 2, h * 0.03, prata, g));
      for (let i = 0; i < 6; i++) {
        const g = i * 137.5;
        const r = i ? h * 0.17 : 0;
        const [cx, cz] = [x + Math.cos(g * GRAU) * r, z + Math.sin(g * GRAU) * r];
        const g2 = m.copa(h * (0.2 - i * 0.008)).scale(1, 0.72, 1).rotateY(i);
        m.pecas.push([g2.translate(cx, y + h * (0.92 - i * 0.045), cz), i % 2 ? folhaOuro : '#efc964']);
      }
      for (let i = 0; i < andares; i++) {
        const ya = y + h * (0.28 + i * 0.17);
        const r = h * (0.15 - i * 0.02);
        m.cilindro(x, ya, z, r, r, 0.9, '#cdbb93', 12);
        emCirculo(7, r * 0.88, (dx, dz) => m.cilindro(x + dx, ya + 0.9, z + dz, 0.22, 0.22, 3, branco, 4));
        m.cone(x, ya + 3.6, z, r * 0.95, 2.6, '#a9b8a6', 9);
        m.luz(x + r * 0.9, ya + 2.2, z + r * 0.4, 0.75, '#fff0b8');
        m.luz(x - r * 0.6, ya + 2.2, z + r * 0.8, 0.75, '#d9f0ff');
      }
      // Escada em caracol até a primeira plataforma.
      for (let k = 0; k < 14; k++) {
        const g = k * 34;
        const r = h * 0.085;
        m.caixa(x + Math.cos(g * GRAU) * r, y + (h * 0.28 * k) / 14, z + Math.sin(g * GRAU) * r, 1.8, 0.6, 1.2, branco, g);
      }
    };
    mallorn(0, 18, 0, 70, 3); // a grande árvore de Celeborn e Galadriel
    emCirculo(6, 25, (x, z, g, i) => mallorn(x, 11, z, 46 + (i % 3) * 6, 2), 20);
    emCirculo(9, 43, (x, z, g, i) => mallorn(x, 6, z, 34 + (i % 4) * 5, 1), 5);
    m.cilindro(-14, 14, 34, 3.4, 3.4, 1, COR.agua, 10);
  },

  // Anel de pedra com um só portão ao sul e, no centro, Orthanc: quatro pilares
  // facetados que se abrem em pontas no alto.
  isengard(m, { era }) {
    m.base(66, era === 3 ? '#8d8263' : relva, 0.6, 26);
    m.muro(60, -8, 17, 4, cinzaEscuro, { lados: 30, de: 97, ate: 443 });
    m.arco(0, 0, 60, 9, 13, cinzaEscuro, 0);
    for (const s of [1, -1]) m.torre(10 * s, 0, 60, 3.6, 18, cinzaEscuro);
    m.caixa(0, 0.4, 34, 4, 0.6, 46, cinza);
    m.cilindro(0, 0, 0, 13, 12, 3, negroClaro, 12);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      m.cilindro(sx * 4, 2, sz * 4, 4.6, 3.3, 62, negro, 6);
      m.caixa(sx * 6.4, 2, sz * 6.4, 1.4, 52, 5, negroClaro, sx * sz * 45);
      const chifre = facetar(new THREE.ConeGeometry(2.8, 21, 5)).translate(0, 10.5, 0).rotateZ(-sx * 0.12).rotateX(sz * 0.12);
      m.pecas.push([chifre.translate(sx * 4, 62, sz * 4), negro]);
    }
    m.cilindro(0, 2, 0, 6, 5, 61, negro, 8);
    m.cilindro(0, 63, 0, 5, 5, 0.6, cinzaEscuro, 8);
    for (const y of [16, 28, 40, 52]) for (const g of [0, 90, 180, 270]) m.janela(0, y, 0, 6.6, g, 1.1, '#c9a24e');
    m.arco(0, 3, 8.6, 3, 6, negroClaro, 0);
    if (era === 3) {
      // Poços e forjas de Saruman.
      for (let i = 0; i < 15; i++) {
        const [g, r] = [i * 97 + 20, 22 + ((i * 11) % 30)];
        const [x, z] = [Math.cos(g * GRAU) * r, Math.sin(g * GRAU) * r];
        if (Math.abs(x) < 5 && z > 0) continue;
        m.cilindro(x, 0, z, 3.2, 2.6, 1.8, cinzaEscuro, 8);
        m.luz(x, 1.4, z, 1.3, '#f08a2c');
      }
    } else emCirculo(20, 42, (x, z) => m.arvore(x, 0, z, 9, verde), 9);
  },

  // A Torre Sombria: massa de muralhas sobre muralhas, com a Janela do Olho no alto.
  'barad-dur'(m) {
    m.base(74, '#4a403b', 0.6, 18);
    m.rochedo(0, -8, 0, 62, 34, rochaEscura, 0.76, 12);
    for (let i = 0; i < 6; i++) {
      const [r, y, h] = [44 - i * 6.6, 22 + i * 17, 20];
      m.cilindro(0, y, 0, r, r * 0.9, h, i % 2 ? negroClaro : negro, 9);
      const n = 9 - i;
      emCirculo(n, r * 0.97, (x, z) => {
        m.cilindro(x, y - 5, z, 4.4 - i * 0.4, 3 - i * 0.3, h + 10, negro, 6);
        m.cone(x, y + h + 5, z, 3.4 - i * 0.3, 14 - i, negro, 5);
      }, i * 23);
      emCirculo(n + 3, r * 0.94, (x, z, g) => m.brilho(x, y + 9, z, 1, 2.6, 1.2, '#e0632a', g), i * 23 + 12);
    }
    m.cilindro(0, 122, 0, 9, 6, 34, negro, 8);
    for (const s of [1, -1]) {
      const ponta = facetar(new THREE.ConeGeometry(3, 26, 5)).translate(0, 13, 0).rotateX(-s * 0.2);
      m.pecas.push([ponta.translate(0, 153, 4.6 * s), negro]);
    }
    m.brilho(-3.4, 146, 0, 9, 5, 3, '#ff5a1f');
    m.luz(0, 160, 0, 2.6, '#ff8a2a');
    // Ponte de ferro sobre o abismo.
    m.ponte(-34, 0, -82, 0, 14, 7, negroClaro, 3);
    m.arco(-41, 16, 0, 8, 15, negro, 90, '#7a2413');
  },

  // Muralha entre as montanhas, com um só portão de ferro e as Torres dos Dentes.
  'portao-negro'(m) {
    m.rochedo(-68, -30, 4, 40, 84, rochaEscura, 0.35);
    m.rochedo(68, -30, 4, 40, 88, rochaEscura, 0.35);
    m.caixa(0, -40, 0, 92, 41, 34, rochaEscura);
    m.pano(-46, 0, 46, 0, 0, 24, 9, negro);
    for (const s of [1, -1]) {
      m.rochedo(48 * s, -10, -4, 20, 34, rochaEscura, 0.6);
      m.cilindro(44 * s, 18, -4, 9, 7, 34, negro, 8);
      m.cilindro(44 * s, 52, -4, 8.6, 8.6, 4, negroClaro, 8);
      emCirculo(6, 7.6, (x, z) => m.cone(44 * s + x, 56, z - 4, 1.7, 8, negro, 5));
      for (const g of [-90, -40, -140]) m.brilho(44 * s + Math.cos(g * GRAU) * 7.8, 38, Math.sin(g * GRAU) * 7.8 - 4, 0.8, 3, 1.6, '#d8502a', g);
      m.torre(13 * s, 0, 0, 5, 30, negro);
      m.caixa(5 * s, 0, -4.6, 9.4, 21, 1.4, '#574d49');
      for (const y of [4, 10, 16]) m.caixa(5 * s, y, -5.5, 9.4, 1, 0.8, negro);
    }
    m.caixa(0, 21, 0, 24, 6, 9.6, negro);
  },

  // Torre pálida no alto do vale, muros com ameias e a ponte branca. Já foi a Torre da Lua.
  'minas-morgul'(m, { era }) {
    const pedra = era === 2 ? branco : '#a9bfae';
    m.base(52, era === 2 ? relva : '#59624f', 0.6);
    m.rochedo(0, -14, -8, 44, 34, rochaEscura, 0.72, 11);
    m.muro(29, 17, 9, 2.4, pedra, { z: -8, lados: 14 });
    emCirculo(7, 29, (x, z) => m.torre(x, 17, z - 8, 3, 15, pedra, era === 2 ? azulClaro : cinzaEscuro), 13);
    m.arco(0, 17, 22, 6, 9, pedra, 0);
    m.casario(13, 25, 18, 13, 6, [pedra], [era === 2 ? azulClaro : cinzaEscuro], { z: -8, torres: 0.3 });
    m.cilindro(0, 18, -8, 9, 5.6, 50, pedra, 10);
    m.cilindro(0, 68, -8, 8, 7, 6, pedra, 10);
    emCirculo(8, 7, (x, z) => m.cone(x, 74, z - 8, 1.3, 7, pedra, 5));
    const luz = era === 2 ? '#f4f8ff' : '#b8ffcf';
    for (const y of [28, 40, 52, 70]) emCirculo(5, y > 60 ? 7.8 : 8.6 - (y - 18) * 0.065, (x, z, g) => m.brilho(x, y, z - 8, 0.8, 2.6, 1.2, luz, g), y);
    m.ponte(0, 24, 0, 56, 8, 6, era === 2 ? branco : '#cfe0cf', 3);
    for (let i = 0; i < 7; i++) m.caixa(0, 16 - i * 1.2, 23 + i * 1.8, 7, 2, 2, pedra);
  },

  // Forte-da-Trombeta sobre a rocha, com a muralha que fecha o desfiladeiro.
  helm(m) {
    m.base(56, relva, 0.6);
    m.rochedo(-46, -26, -28, 38, 62, rocha, 0.4, 9);
    m.rochedo(40, -26, -26, 44, 98, rocha, 0.38, 9, -3);
    m.rochedo(0, -26, -52, 44, 82, rocha, 0.4, 9);
    m.rochedo(-14, -10, 8, 24, 26, '#8f8370', 0.84, 10);
    m.muro(18, 15, 10, 2.4, cinza, { x: -14, z: 8, lados: 14 });
    m.cilindro(-14, 14, 8, 15, 15, 1.4, cinza, 14);
    m.torre(-16, 15, 4, 6.5, 34, cinza);
    m.casa(-9, 15, 12, 12, 7, 7, cinza, madeira, 20);
    m.arco(-3, 15, 24, 5, 8, cinza, -32);
    m.ponte(-1, 26, 13, 46, 10, 5, cinza, 3);
    // Muralha do desfiladeiro, com o bueiro do riacho.
    m.pano(4, 12, 40, 0, -4, 19, 4, cinza);
    m.caixa(24, 0, 7.6, 3.4, 4, 1.6, negro, -18);
    m.agua(27, 0.8, 26, 3, 38, 8);
    for (const s of [14, 32]) m.torre(s, 0, 9 - (s - 14) * 0.34, 3, 19, cinza);
    // Entrada das Cavernas Cintilantes.
    m.caixa(26, 0, -22, 9, 12, 3, negro, -10);
  },

  // Colina verde cercada por paliçada; no alto, Meduseld com teto dourado.
  edoras(m) {
    m.base(56, '#a5a05c', 0.6, 20);
    m.rochedo(0, -6, 0, 46, 30, '#8f9a54', 0.52, 14);
    m.muro(41, 0, 6.5, 1.6, madeira, { lados: 34 });
    m.arco(0, 0, 41, 5, 7, madeiraEscura, 0);
    m.casario(27, 38, 5, 20, 6.4, ['#a9845a', madeira, '#b8956a'], [palha, '#b48d43'], { de: 100, ate: 440 });
    m.casario(20, 27, 13, 10, 6, ['#a9845a', madeira], [palha], { de: 110, ate: 430 });
    m.caixa(0, 21, 0, 38, 4, 24, cinza);
    m.caixa(0, 25, 0, 32, 9, 13, madeira, 90);
    m.telhado(0, 33, 0, 38, 14, 19, ouro, 90);
    for (const s of [1, -1]) {
      for (let i = 0; i < 6; i++) m.cilindro(7.4 * s, 25, -12 + i * 5, 0.7, 0.6, 9, madeiraEscura, 6);
      const viga = new THREE.BoxGeometry(1, 9, 1).translate(0, 4.5, 0).rotateZ(-s * 0.55);
      m.pecas.push([viga.translate(s * -1.4, 44, 19), ouro]);
    }
    m.caixa(0, 25, 13.2, 4.4, 7, 1, madeiraEscura);
    for (let i = 0; i < 10; i++) m.caixa(0, 23 - i * 2, 13 + i * 2.6, 7, 2.6, 2.8, cinza);
    // Túmulos dos reis, cobertos de simbelmynë.
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
      m.cupula(9 * s, 0, 48 + i * 7, 3.2, '#93a75c', 0.8);
      m.cupula(9 * s, 2.2, 48 + i * 7, 1.2, branco, 0.5);
    }
  },

  // A Colina com portas redondas, a Árvore da Festa, o moinho e o riacho.
  'vila-hobbits'(m) {
    m.base(58, '#93a04e', 0.6, 20);
    const toca = (x, y, z, r, cor, giro = 0) => {
      m.cupula(x, y - 1, z, r, '#7a9a45', 0.8);
      const g = giro * GRAU;
      const [dx, dz] = [-Math.sin(g), Math.cos(g)];
      const disco = (raio, fora, tinta) => m.pecas.push([
        new THREE.CylinderGeometry(raio, raio, 1.4, m.voltas(14)).rotateX(Math.PI / 2).rotateY(-g).translate(x + dx * fora, y + raio * 0.95, z + dz * fora), tinta]);
      disco(r * 0.42, r * 0.9, '#e6d3a4');
      disco(r * 0.33, r * 0.95, cor);
      disco(r * 0.05, r * 1.02, ouro);
      for (const s of [1, -1]) {
        const j = new THREE.CylinderGeometry(r * 0.13, r * 0.13, 1.2, m.voltas(10)).rotateX(Math.PI / 2).rotateY(-g);
        m.pecas.push([j.translate(x + dx * r * 0.82 + dz * s * r * 0.55, y + r * 0.4, z + dz * r * 0.82 - dx * s * r * 0.55), '#ffe3a0']);
      }
      m.caixa(x - dx * r * 0.2, y + r * 0.6, z - dz * r * 0.2, r * 0.14, r * 0.55, r * 0.14, telha, giro);
    };
    m.cupula(0, -2, -18, 32, '#7f9d49', 0.72);
    toca(0, 13, 2, 9, '#4d8a3f'); // Bolsão
    m.arvore(0, 20, -16, 15, verdeEscuro);
    [[-18, 2, 6, '#b7862f', 20], [18, 2, 6, '#3f6c97', -20], [-27, 0, -8, '#a3432f', 50], [28, 0, -8, '#c39a34', -50], [-36, 0, 14, '#3f6c97', 20], [36, 0, 12, '#a3432f', -20]]
      .forEach(([x, y, z, cor, g]) => toca(x, y, z, 7, cor, g));
    m.arvore(-4, 0, 26, 19, '#6f9a3d'); // Árvore da Festa
    m.agua(4, 0.7, 42, 108, 6, -4);
    m.ponte(18, 34, 18, 50, 3, 4, cinza, 2);
    m.casa(30, 0, 36, 11, 9, 8, '#cbb48a', telha, 0);
    m.pecas.push([new THREE.CylinderGeometry(4.6, 4.6, 1.6, m.voltas(10)).rotateX(Math.PI / 2).translate(30, 4, 41.4), madeiraEscura]);
    for (const [x, z] of [[-24, 34], [-12, 50], [46, 30], [-46, 30], [8, 14], [44, -18], [-44, -20]]) m.arvore(x, 0, z, 9, verde);
    for (let i = 0; i < 9; i++) m.caixa(-32 + i * 4.2, 0, 24, 3.4, 1.6, 0.6, madeira);
    for (let i = 0; i < 4; i++) m.caixa(-30, 0.4, 28 + i * 2.4, 14, 0.9, 1.2, i % 2 ? '#c2a13c' : verdeEscuro);
  },

  // Vila de casas de pedra em volta da colina, com cerca viva, fosso e o Pônei Saltitante.
  bri(m) {
    m.base(52, '#9aa257', 0.6, 20);
    m.cupula(18, -2, -20, 25, '#84964a', 0.7);
    m.muro(45, 0, 5, 3, verdeEscuro, { lados: 26, ameias: false });
    for (const g of [180, 60]) m.arco(Math.cos(g * GRAU) * 45, 0, Math.sin(g * GRAU) * 45, 5, 7, madeira, g + 90);
    m.caixa(-10, 0.4, 16, 64, 0.6, 4, terra, 14);
    m.casario(18, 41, 0, 24, 6, ['#d8cba8', '#c3b18a', '#e2d8bd'], [telha, '#8a5a3c', palha], { de: 5, ate: 230 });
    // A estalagem: três andares e um arco para o pátio.
    m.casa(8, 0, 4, 20, 13, 9, '#e2d3ac', telha, 10);
    m.casa(-1, 0, -3, 12, 12, 8, '#e2d3ac', telha, 100);
    m.casa(16, 0, -2, 12, 12, 8, '#e2d3ac', telha, 100);
    for (const x of [1, 6, 11, 15]) m.brilho(x, 7.6, 9 + x * 0.16, 1.6, 2, 0.6, '#ffd77c', 10);
    for (const x of [4, 13]) m.caixa(x, 16, 4, 1.6, 9, 1.6, cinza);
    m.caixa(20, 7, 10.5, 0.5, 3, 3.4, madeiraEscura, 10);
    for (const [x, z] of [[-30, 26], [-20, 33], [30, -28], [8, -34], [-34, -26]]) m.arvore(x, x > 0 ? 8 : 0, z, 9, verde);
  },

  // Cidade de madeira sobre estacas, ligada à margem por uma ponte.
  esgaroth(m, { ruina }) {
    if (ruina) {
      // Queimada por Smaug: estacas negras e restos do cais saindo da água.
      m.agua(0, -1.4, 0, 90, 84, 0, COR.agua);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 8; j++) {
        const alta = m.sorteio();
        if (alta > 0.25) m.cilindro(-26 + i * 6.5, -30, -23 + j * 6.5, 0.7, 0.5, 31 + alta * 9, '#2f2621', 5);
      }
      for (const [x, z, l, p, g] of [[-14, -13, 15, 9, 8], [15, 10, 12, 13, -14], [-12, 15, 9, 7, 25], [12, -15, 8, 11, 0]]) m.caixa(x, 3, z, l, 1.3, p, '#4a3b30', g);
      m.ponte(-34, 0, -60, 0, 4, 5, madeira, 4);
      m.casa(-52, 5.4, 0, 6, 5, 7, madeira, madeiraEscura, 0);
      return;
    }
    const quadras = [[-14, -13], [14, -13], [-14, 13], [14, 13]];
    m.agua(0, -1.4, 0, 90, 84, 0, COR.agua);
    for (const [x, z] of quadras) {
      m.caixa(x, 4, z, 25, 1.4, 23, madeira);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) m.cilindro(x - 11 + i * 7.3, -30, z - 10 + j * 10, 0.7, 0.7, 34, madeiraEscura, 5);
      m.casario(2, 13, 5.4, 6, 6, ['#a47c50', '#8e6740', '#b98f60'], [madeiraEscura, '#75523a', '#97694a'], { x, z });
    }
    m.caixa(0, 4, 0, 52, 1, 5, madeira);
    m.caixa(0, 4, 0, 5, 1, 48, madeira);
    m.casa(0, 5, 0, 15, 12, 10, '#a47c50', '#75523a', 0); // casa do Mestre
    m.torre(0, 5, -9, 2.4, 22, madeira, madeiraEscura);
    m.ponte(-27, 0, -60, 0, 4, 5, madeira, 6);
    m.casa(-52, 5.4, 0, 6, 5, 7, madeira, madeiraEscura, 0);
    for (const [x, z, g] of [[34, 18, 40], [36, -14, -30], [-6, 34, 5]]) m.navio(x, z, 7, g, marfim);
  },

  // Portão da Frente na montanha, com o Rio Corrente saindo por ele.
  erebor(m) {
    m.rochedo(0, -30, -34, 64, 128, rocha, 0.22, 10);
    m.rochedo(-48, -30, -14, 34, 74, rocha, 0.3);
    m.rochedo(48, -30, -14, 34, 78, rocha, 0.3);
    m.base(50, relva, 0.6);
    m.caixa(0, 0, 14, 48, 32, 12, '#7f8f86');
    m.muro(30, 32, 3, 3, '#7f8f86', { z: -10, de: 60, ate: 120, lados: 30 });
    m.arco(0, 0, 20, 13, 21, '#92a298', 0);
    for (const s of [1, -1]) {
      // Guardas de pedra dos dois lados.
      m.caixa(17 * s, 0, 23, 9, 5, 8, '#7f8f86');
      m.cilindro(17 * s, 5, 23, 4, 3.6, 15, '#92a298', 6);
      m.cone(17 * s, 14, 25.4, 2.8, -9, '#b3beb2', 6);
      m.cilindro(17 * s, 20, 23, 2.6, 2.2, 4.4, '#92a298', 6);
      m.cone(17 * s, 24, 23, 2.8, 4, '#7f8f86', 6);
      m.caixa(17 * s, 7, 28, 1.2, 14, 1, ouro);
      m.caixa(17 * s, 19, 28, 6, 4, 1.2, ouro);
      for (const y of [10, 20]) m.brilho(10.6 * s, y, 20.4, 2, 4, 0.6, '#ffc45e');
    }
    m.agua(0, 0.7, 42, 7, 44);
    m.ponte(-13, 38, 13, 38, 3, 5, cinza, 2);
  },

  valle(m) {
    m.base(40, relva, 0.6);
    m.muro(35, 0, 9, 2, marfim, { lados: 18 });
    emCirculo(6, 35, (x, z) => m.torre(x, 0, z, 3, 14, marfim, telha), 30);
    m.arco(0, 0, 35, 6, 9, marfim, 0);
    m.casario(18, 32, 1, 18, 6.4, [marfim, '#e6cfa2', '#d9b98a'], [telha, '#b9713f', azul], { torres: 0.15, de: 100, ate: 440 });
    m.casa(0, 1, -2, 17, 11, 10, marfim, telha, 0);
    m.torre(-9, 1, -5, 3.4, 26, marfim, telha);
    m.cone(-9, 40, -5, 0.8, 5, ouro, 5);
    m.agua(41, 0.7, 0, 7, 82);
  },

  // Porto élfico: casas brancas dos dois lados do golfo, cais e navios-cisne.
  'portos-cinzentos'(m) {
    const pedra = '#dfe0da';
    m.base(56, '#9ea672', 0.6, 20);
    m.agua(-14, 0.8, 0, 96, 24, 0);
    m.cilindro(20, 0.8, 0, 15, 15, 0.5, COR.agua, 14);
    for (const s of [1, -1]) {
      m.caixa(-8, -4, 15 * s, 78, 7, 5, pedra);
      for (let i = 0; i < 4; i++) m.caixa(-36 + i * 16, 0, 11 * s, 2, 2.4, 7, marfim);
      m.casario(22, 40, 2, 9, 7, [branco, pedra], [azulClaro, '#8d9aa0'], { torres: 0.4, de: s > 0 ? 40 : 220, ate: s > 0 ? 140 : 320 });
      m.torre(-44, 0, 19 * s, 4, 32, branco, azulClaro);
      m.arco(8, 2, 22 * s, 5, 11, branco, 0);
    }
    m.casa(40, 2, 0, 22, 12, 11, branco, azulClaro, 90);
    m.torre(44, 2, 13, 4, 38, branco, azulClaro);
    m.torre(44, 2, -13, 3.2, 26, branco, azulClaro);
    for (const [x, z, g] of [[-30, 2, 180], [-8, -5, 175], [14, 4, 185]]) m.navio(x, z, 11, g, branco, '#eceade');
    m.luz(-44, 39, 19, 1.4, '#fff2b0');
    m.luz(-44, 39, -19, 1.4, '#fff2b0');
  },

  // Paredão com três portas às margens do Narog.
  // Saqueada, perde as portas e a ponte, e o paredão fica enegrecido.
  nargothrond(m, { ruina }) {
    const pedra = ruina ? '#8d8371' : marfim;
    m.base(48, ruina ? '#7d7550' : relva, 0.6);
    m.rochedo(0, -20, -22, 50, 62, rocha, 0.62, 11, 13);
    m.caixa(0, 0, 9, 56, 25, 14, ruina ? '#6f6557' : '#a69880');
    for (const [x, l, h] of [[0, 9, 16], [-17, 6, 11], [17, 6, 11]]) m.arco(x, 4, 16, l, h, pedra, 0, ruina ? '#17110e' : '#3b2f26');
    for (const [x, h] of ruina ? [[-26, 18], [-9, 5], [9, 11], [26, 3]] : [[-26, 18], [-9, 18], [9, 18], [26, 18]]) m.cilindro(x, 4, 18, 1.8, 1.4, h, pedra, 8);
    if (ruina) m.caixa(-19, 22, 16, 20, 3, 6, pedra);
    else m.caixa(0, 22, 16, 58, 3, 6, pedra);
    m.caixa(0, -4, 22, 58, 8, 11, ruina ? '#857a68' : '#b7a98f');
    if (ruina) destrocos(m, 4, 25, 13, 9, pedra);
    m.agua(0, 0.8, 38, 112, 13, -5);
    if (ruina) m.ponte(0, 27, 0, 34, 4, 7, cinza, 1);
    else m.ponte(0, 27, 0, 52, 4, 7, cinza, 3); // a ponte de Túrin
    for (const [x, z] of [[-34, 26], [36, 24], [-38, 50], [30, 52]]) m.arvore(x, 1, z, 11, verde);
    for (const [x, z] of [[-24, -24], [-6, -34], [16, -26], [2, -14]]) m.arvore(x, 34, z, 12, verdeEscuro);
    if (!ruina) m.luz(0, 9, 18.6, 1.2, '#ffcf7a');
  },

  // As Mil Cavernas: colina com portões de pedra, faias esculpidas e a ponte do Esgalduin.
  menegroth(m) {
    m.base(66, '#7d9650', 0.6);
    m.cupula(0, -4, -14, 42, '#6f8a46', 0.86);
    m.rochedo(0, -8, 16, 26, 34, '#94907c', 0.7, 10, 30);
    m.arco(0, 2, 38, 9, 16, marfim, 0, '#3d3022');
    for (const s of [1, -1]) {
      m.arco(15 * s, 2, 33, 5, 10, marfim, s * -22, '#3d3022');
      m.cilindro(8 * s, 2, 40, 1.8, 1.3, 17, '#c8bb96', 8);
      m.arvore(8 * s, 13, 40, 12, folhaOuro);
      m.luz(5 * s, 9, 42, 1.1, '#ffe6a0');
    }
    m.agua(0, 0.8, 53, 112, 11, 4);
    m.ponte(0, 44, 0, 66, 4, 7, marfim, 2);
    for (let i = 0; i < 18; i++) {
      const [g, r] = [i * 137.5, 10 + i * 1.7];
      const [x, z] = [Math.cos(g * GRAU) * r, Math.sin(g * GRAU) * r - 16];
      if (z < 6) m.arvore(x, Math.max(2, 32 - r * 0.62), z, 14, i % 3 ? verdeEscuro : verde);
    }
  },

  // Porta do Oeste de Khazad-dûm: paredão, lago, dois azevinhos e o desenho em ithildin.
  moria(m, { era }) {
    m.base(50, terra, 0.6);
    m.rochedo(0, -20, -26, 54, 98, rocha, 0.36, 10, 14);
    m.rochedo(-34, -20, -12, 26, 62, rocha, 0.4);
    m.rochedo(34, -20, -12, 26, 58, rocha, 0.4);
    m.rochedo(0, -10, -2, 30, 44, '#8b7f70', 0.74, 9, 17);
    m.caixa(0, 0, 15, 26, 30, 14, '#8b7f70');
    m.arco(0, 0, 21, 13, 21, cinza, 0, '#4d4a4c');
    const prateado = '#cfe8ff';
    m.brilho(0, 0.6, 25.2, 0.5, 20, 0.4, prateado);
    for (const s of [1, -1]) {
      m.brilho(4.6 * s, 0.6, 25.2, 0.9, 14, 0.4, prateado);
      m.cilindro(13 * s, -2, 27, 1.6, 1.2, 12, madeira, 6);
      m.cone(13 * s, 6, 27, 6, 18, '#355a35', 7);
    }
    m.luz(0, 16, 25.4, 1.5, '#eef8ff');
    m.cilindro(0, 0.7, 41, 15, 15, 0.4, era === 3 ? '#39525a' : COR.agua, 14);
  },

  // Osgiliath: a cidade dos dois lados do Anduin, com a Cúpula das Estrelas na grande ponte.
  osgiliath(m, { ruina }) {
    const pedra = ruina ? '#cfc5ae' : branco;
    m.base(48, ruina ? '#a39d72' : relva, 0.6, 18);
    m.agua(0, 0.8, 0, 14, 104, 6);
    m.ponte(-20, 0, ruina ? -4 : 20, 0, 6, 8, pedra, 3);
    if (ruina) m.ponte(9, 0, 20, 0, 6, 8, pedra, 1);
    for (const s of [1, -1]) {
      const [de, ate] = s > 0 ? [-62, 62] : [118, 242];
      m.muro(42, 0, ruina ? 5 : 9, 2, pedra, { de: de + (ruina ? 14 : 0), ate: ate - (ruina ? 24 : 0), lados: 24 });
      if (ruina) destrocos(m, 27 * s, 0, 14, 26, pedra);
      else m.casario(18, 38, 1, 16, 6.4, [branco, marfim], [azul, ardosia], { de, ate, torres: 0.25 });
    }
    m.cilindro(-22, 1, -3, 9, 9, 14, pedra, 14);
    if (ruina) m.muro(8.6, 15, 6, 1.6, pedra, { x: -22, z: -3, de: 80, ate: 300, lados: 14, ameias: false });
    else {
      m.cupula(-22, 15, -3, 9.6, azul, 1);
      m.cone(-22, 24, -3, 0.8, 6, ouro, 6);
      m.torre(20, 1, 6, 4, 32, branco, azul);
    }
  },

  'dol-guldur'(m) {
    m.base(50, '#59604a', 0.6);
    m.rochedo(0, -10, 0, 44, 34, '#4b4a44', 0.6, 11);
    m.muro(25, 20, 9, 2.6, negroClaro, { lados: 13 });
    emCirculo(6, 25, (x, z) => m.torre(x, 20, z, 2.8, 14 + m.sorteio() * 6, negroClaro, negro));
    m.cilindro(0, 20, 0, 11, 8, 26, negroClaro, 8);
    m.cilindro(0, 46, 0, 8, 5, 18, negro, 8);
    emCirculo(5, 5, (x, z) => m.cone(x, 63, z, 1.8, 13, negro, 5));
    m.torre(-11, 20, 6, 3.6, 28, negro, negro);
    emCirculo(5, 9.3, (x, z, g) => m.brilho(x, 34, z, 0.8, 3, 1.3, '#a9d66a', g), 20);
    // Árvores mortas em volta do monte.
    emCirculo(18, 45, (x, z, g, i) => {
      m.cilindro(x, -2, z, 1, 0.3, 13 + (i % 4) * 2, '#3f3730', 5);
      m.caixa(x + 1.4, 7, z, 5, 0.6, 0.6, '#3f3730', g);
    }, 6);
  },

  // Castelo à beira-mar, com a torre voltada para o oeste.
  'dol-amroth'(m) {
    m.base(46, relva, 0.6);
    m.rochedo(-6, -20, 6, 38, 34, '#b3a688', 0.8, 11);
    m.muro(26, 13, 8, 2.2, branco, { x: -6, z: 6, lados: 14 });
    emCirculo(7, 26, (x, z) => m.torre(x - 6, 13, z + 6, 3, 15, branco, azul));
    m.casa(-4, 14, 4, 20, 12, 11, branco, azul, 20);
    m.torre(-14, 14, 12, 4.4, 40, branco, azul);
    m.torre(6, 14, -4, 3.4, 26, branco, azul);
    m.brilho(-14, 64, 12, 0.4, 6, 0.4, branco);
    m.brilho(-11, 67, 12, 6, 3, 0.4, '#3a69a8');
    m.casario(28, 40, 3, 9, 6, [marfim, branco], [azul, telha], { de: -60, ate: 60, x: -4 });
    m.navio(-34, 40, 9, 200, branco, '#eceade');
  },

  // Amon Sûl: a torre de vigia dos Dúnedain; na Terceira Era, um anel de pedras caídas.
  'topo-vento'(m, { era }) {
    m.rochedo(0, -30, 0, 34, 40, '#9a9468', 0.5, 12);
    if (era === 2) {
      m.cilindro(0, 8, 0, 11, 8, 40, marfim, 12);
      m.muro(16, 8, 6, 2, marfim, { lados: 14 });
      m.ameias(0, 48, 0, 8, marfim, 10, 1.8);
      m.luz(0, 50, 0, 2, '#dfeaff');
      return;
    }
    m.muro(14, 7, 5, 2.4, cinza, { de: 10, ate: 120, lados: 16, ameias: false });
    m.muro(14, 7, 3, 2.4, cinza, { de: 150, ate: 250, lados: 16, ameias: false });
    m.muro(14, 7, 7, 2.4, cinza, { de: 280, ate: 335, lados: 16, ameias: false });
    emCirculo(9, 9, (x, z, g, i) => m.caixa(x * (0.6 + (i % 3) * 0.25), 8, z, 2.6, 2, 2, cinza, g * 3));
  },

  // Portões de Angband ao pé das Thangorodrim, com rios de lava.
  angband(m) {
    m.base(66, '#4b423d', 0.6);
    m.rochedo(0, -30, -30, 62, 88, rochaEscura, 0.4, 10);
    m.rochedo(-46, -30, -8, 34, 60, rochaEscura, 0.3);
    m.rochedo(46, -30, -8, 34, 60, rochaEscura, 0.3);
    m.caixa(0, 0, 22, 48, 34, 14, negro);
    m.arco(0, 0, 28, 15, 27, negroClaro, 0, '#7b2411');
    for (const s of [1, -1]) {
      m.cilindro(24 * s, -4, 26, 8, 6, 48, negro, 7);
      emCirculo(5, 5, (x, z) => m.cone(24 * s + x, 44, 26 + z, 1.9, 14, negro, 5));
      m.brilho(24 * s, 28, 32.6, 2.6, 6, 0.8, '#ff6a24');
      m.brilho(30 * s, 0.7, 48, 3.4, 0.8, 30, '#ff7a2c', s * -18);
    }
    emCirculo(7, 40, (x, z) => m.cone(x, 0, z + 28, 3, 15, negro, 5), 10);
    m.brilho(0, 1, 32, 11, 9, 0.8, '#d9481c');
  },

  // Portão élfico na encosta da montanha, com o rio da floresta à frente.
  thranduil(m) {
    m.base(57, '#66804a', 0.6);
    m.cupula(0, -4, -14, 38, '#5d7742', 0.84);
    m.rochedo(0, -8, 12, 24, 30, '#8f8975', 0.7, 10);
    m.arco(0, 2, 31, 8, 15, '#cbbf9c', 0, '#33281c');
    for (const s of [1, -1]) {
      m.cilindro(7 * s, 2, 33, 1.8, 1.2, 19, '#b9a57a', 7);
      m.cone(7 * s, 20, 33, 2.4, 6, '#b9a57a', 6);
      m.luz(5 * s, 10, 35, 1, '#ffe6a0');
    }
    m.agua(0, 0.8, 45, 96, 9, -4);
    m.ponte(0, 36, 0, 56, 4, 6, '#cbbf9c', 2);
    for (let i = 0; i < 22; i++) {
      const [g, r] = [i * 137.5, 8 + i * 1.7];
      const [x, z] = [Math.cos(g * GRAU) * r, Math.sin(g * GRAU) * r - 16];
      if (z < 2 || Math.abs(x) > 26) m.arvore(x, Math.max(0, 29 - r * 0.72), z, 15, '#3f5f3c', true);
    }
  },

  /* ---------- modelos comuns, para qualquer lugar ---------- */

  // Torre em três andares recuados contra o penhasco, cada um com a quina apontada para
  // fora, como proas. Dois Vigias guardam o portão, e há luz vermelha no torreão.
  'cirith-ungol'(m) {
    const pedra = '#57515a';
    m.base(46, '#4f4642', 0.6);
    m.rochedo(0, -20, -30, 40, 66, rochaEscura, 0.42, 9, -8);
    m.rochedo(-32, -20, -16, 20, 42, rochaEscura, 0.4, 8);
    m.rochedo(33, -20, -20, 18, 36, rochaEscura, 0.4, 8);
    const andar = (e, z, y, h) => {
      const planta = [[-22, -14], [22, -14], [22, 6], [0, 24], [-22, 6]].map(([a, b]) => [a * e, z + b * e]);
      const forma = new THREE.Shape(planta.map(([a, b]) => new THREE.Vector2(a, -b)));
      m.pecas.push([new THREE.ExtrudeGeometry(forma, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), pedra]);
      planta.forEach(([a, b], i) => {
        const [c, d] = planta[(i + 1) % 5];
        m.pano(a, b, c, d, y + h, 1.6, 1.4, negroClaro);
        m.cone(a, y + h, b, 1.7, 8 * e + 3, negro, 5);
      });
      // Janelas nas duas faces da proa.
      for (const s of [1, -1]) {
        for (const t of [0.3, 0.68]) m.brilho(s * 22 * e * (1 - t), y + h * 0.5, z + (6 + 18 * t) * e, 1.2, 3, 1.6, '#e2502c', s * -39);
      }
    };
    andar(1, -4, -4, 24);
    andar(0.72, -9, 20, 17);
    andar(0.48, -13, 37, 14);
    m.cilindro(0, 51, -16, 5, 3.6, 24, pedra, 6);
    m.cilindro(0, 75, -16, 3.6, 5, 3, negroClaro, 6);
    emCirculo(6, 4.4, (x, z) => m.cone(x, 78, z - 16, 1, 6, negro, 5));
    m.cone(0, 78, -16, 2.6, 14, negro, 6);
    for (const g of [30, 90, 150]) m.brilho(Math.cos(g * GRAU) * 4, 68, Math.sin(g * GRAU) * 4 - 16, 1, 3, 1.6, '#ff5a30', g);
    // Pátio, muro externo e portão.
    m.muro(39, 0, 9, 2.4, pedra, { de: 8, ate: 78, lados: 14 });
    m.muro(39, 0, 9, 2.4, pedra, { de: 102, ate: 172, lados: 14 });
    m.arco(0, 0, 38, 7, 10, negro, 0, '#7b2411');
    for (const s of [1, -1]) {
      m.torre(9 * s, 0, 37.5, 2.8, 14, pedra, negro);
      // Vigia: corpo sentado e três cabeças de bico curvo.
      m.caixa(5.4 * s, 0, 43, 3, 5, 3.4, cinzaEscuro);
      m.caixa(5.4 * s, 5, 42.4, 2.4, 3, 2, cinzaEscuro);
      for (const g of [-55, 0, 55]) m.caixa(5.4 * s + Math.sin(g * GRAU) * 1.4, 8, 42.6 + Math.cos(g * GRAU) * 1.1, 0.9, 1.3, 2, cinzaEscuro, -g);
    }
  },

  // Porto dos navios reais de Gondor: bacia redonda entre dois molhes, com estaleiros
  // cobertos em leque e o salão dos capitães sobre a água.
  pelargir(m) {
    m.base(48, relva, 0.6, 24);
    m.cilindro(0, 0.2, 27, 20, 20, 1, COR.agua, 24);
    m.muro(20.6, -3, 5.4, 3.6, marfim, { z: 27, de: 122, ate: 418, lados: 26, ameias: false });
    for (const s of [1, -1]) {
      m.torre(11 * s, 0, 45, 3.2, 21, branco, azul);
      m.luz(11 * s, 17, 48.4, 1.1, '#ffd77c');
      m.navio(5.5 * s, 24 + s * 2, 9, 90 - s * 14, branco);
      m.navio(-13 * s, 31, 7, 90 + s * 30, branco, '#c9a26a');
      m.caixa(27 * s, -4, 47, 26, 6, 5, cinza);
      m.navio(26 * s, 54, 10, s > 0 ? 170 : 15, branco);
      // Estaleiros: naves compridas viradas para a bacia.
      for (const g of [-12, 10, 32]) {
        const a = (s > 0 ? -g : 180 + g) * GRAU;
        m.casa(Math.cos(a) * 30, 1, 27 + Math.sin(a) * 30, 14, 5, 6, marfim, telha, a / GRAU);
      }
    }
    // Salão dos capitães, com cúpula, e a torre do farol.
    m.caixa(0, -2, -7, 34, 6, 17, marfim);
    m.caixa(0, 4, -8, 28, 10, 11, branco);
    m.telhado(0, 14, -8, 30, 5, 13, azul);
    for (let i = 0; i < 9; i++) m.cilindro(-12 + i * 3, 4, 0, 0.6, 0.5, 8, branco, 6);
    m.caixa(0, 12, -0.6, 27, 1.4, 3, marfim);
    m.cilindro(0, 14, -8, 6, 5.6, 8, branco, 14);
    m.cupula(0, 22, -8, 6.2, azul, 1);
    m.cone(0, 28, -8, 0.7, 7, ouro, 6);
    m.torre(-21, 1, -10, 4, 40, branco, azul);
    m.luz(-21, 37, -5.6, 1.5, '#ffd77c');
    // Muralha só do lado da terra.
    m.muro(43, 0, 9, 2.2, marfim, { de: 176, ate: 364, lados: 24 });
    for (let g = 176; g <= 364; g += 31.3) m.torre(Math.cos(g * GRAU) * 43, 0, Math.sin(g * GRAU) * 43, 2.9, 14, marfim, azul);
    m.arco(0, 0, -43, 6, 9, marfim, 0);
    m.casario(20, 40, 1, 24, 6, [branco, marfim, '#d9ccb0'], [azul, ardosia, telha], { de: 196, ate: 344, z: 2, torres: 0.12 });
  },

  // Cidade de pedra do deserto, com casas de teto plano e um porto fechado por dois braços.
  // No morro, a coluna que lembrava o desembarque de Ar-Pharazôn; na Terceira Era, caída.
  umbar(m, { era }) {
    const areia = '#d3b685';
    const barro = '#bd9862';
    const caida = era === 3;
    m.base(48, '#b89c66', 0.6, 20);
    m.rochedo(-13, -14, -20, 25, 34, '#a98a5e', 0.66, 11);
    m.cilindro(-13, 16, -20, 12, 11, 5, areia, 12);
    m.cilindro(-13, 21, -20, 4.6, 4.2, 3, branco, 10);
    if (caida) {
      m.cilindro(-13, 24, -20, 2.8, 2.6, 9, branco, 10);
      for (const [x, z, g] of [[-3, -14, 20], [2, -9, 50], [-20, -11, -35]]) m.caixa(x, x < -10 ? 20 : 10, z, 7, 3.6, 3.6, branco, g);
    } else {
      m.cilindro(-13, 24, -20, 2.8, 2, 40, branco, 12);
      m.cilindro(-13, 64, -20, 2.4, 3.2, 2, ouro, 10);
      m.luz(-13, 69.4, -20, 3.6, '#eaf6ff');
    }
    // Muralha grossa com torreões quadrados.
    m.muro(43, 0, 11, 3.4, areia, { de: 158, ate: 382, lados: 14 });
    for (let g = 158; g <= 382; g += 28) quadrada(m, Math.cos(g * GRAU) * 43, 0, Math.sin(g * GRAU) * 43, 7.4, 16, barro, g);
    // Casas de teto plano, em cubos de alturas diferentes.
    for (let i = 0; i < 46; i++) {
      const [g, r] = [172 + ((i * 137.5) % 196), 14 + 25 * Math.sqrt((i + 0.5) / 46)];
      const [x, z] = [Math.cos(g * GRAU) * r, Math.sin(g * GRAU) * r + 4];
      if (Math.hypot(x + 13, z + 20) < 21) continue;
      const [l, h] = [5 + m.sorteio() * 3, 4 + m.sorteio() * 6];
      const cor = [areia, barro, '#e2cda0'][i % 3];
      m.caixa(x, -2, z, l, h + 2, l * 0.9, cor, g);
      m.caixa(x, h, z, l * 0.55, 2.4, l * 0.5, cor, g);
      m.janela(x, h * 0.45, z, l * 0.46, g + 90, 0.8);
    }
    // Fortaleza do porto, com cúpulas de cobre esverdeado.
    m.caixa(21, 0, -7, 19, 15, 15, areia, 8);
    for (const [x, z, r] of [[21, -7, 6.4], [13.6, -1.6, 2.6], [29.6, 0.6, 2.6], [12.4, -14.6, 2.6], [28.4, -12.4, 2.6]]) {
      m.cilindro(x, 15, z, r, r, r < 3 ? 6 : 4, '#e2cda0', 12);
      m.cupula(x, r < 3 ? 21 : 19, z, r * 1.06, '#5f9488', 1.15);
      m.cone(x, (r < 3 ? 21 : 19) + r * 1.1, z, r * 0.12, r * 0.9, ouro, 5);
    }
    // Bacia, braços do porto e corrente entre as duas torres.
    m.cilindro(0, 0.2, 31, 17, 17, 1, COR.agua, 22);
    m.caixa(0, -1, 51, 12.4, 2.1, 14, COR.agua);
    for (const s of [1, -1]) {
      m.muro(24, -6, 9, 4, areia, { z: 33, de: s > 0 ? -28 : 113, ate: s > 0 ? 67 : 208, lados: 18 });
      quadrada(m, 9.6 * s, 0, 55, 7, 20, barro, 0);
      m.luz(9.6 * s, 24.4, 55, 1.5, '#ff9a42');
      m.navio(6.4 * s, 30 - s * 3, 9, 90 + s * 24, caida ? '#26242a' : '#e8d9b0', madeiraEscura);
    }
    m.caixa(0, 3, 55, 13, 0.7, 0.7, negroClaro);
    m.navio(-24, 63, 11, 30, caida ? '#26242a' : '#e8d9b0', madeiraEscura);
    m.navio(23, 64, 11, 155, caida ? '#26242a' : '#e8d9b0', madeiraEscura);
  },

  // Cidade de Elendil à beira do lago: terraços baixos, salão de colunas e a torre da
  // palantír. Na Terceira Era só restam os degraus, os fustes e metade da torre.
  annuminas(m, { ruina }) {
    const pedra = ruina ? '#cfc6b0' : branco;
    const telhado = '#6f8fae';
    m.base(50, ruina ? '#9aa066' : relva, 0.6, 24);
    m.caixa(0, -6, 2, 64, 9, 54, ruina ? '#bdb399' : marfim);
    m.caixa(0, 2, -4, 42, 5, 32, pedra);
    for (let i = 0; i < 3; i++) {
      m.caixa(0, -1.6 - i * 1.4, 30 + i * 2, 22, 3, 3, pedra);
      m.caixa(0, 4.4 - i * 1.4, 13 + i * 2, 18, 2, 3, pedra);
    }
    m.caixa(0, -22, 42, 48, 24, 5, cinza);
    // Fuste inteiro ou quebrado.
    const coluna = (x, y, z, h, raio = 0.9) => {
      const alta = ruina ? h * (0.2 + m.sorteio() * 0.8) : h;
      m.cilindro(x, y, z, raio, raio * 0.86, alta, pedra, 7);
    };
    // Salão, cercado de colunas nos quatro lados.
    for (let i = 0; i < 9; i++) for (const s of [1, -1]) coluna(-14 + i * 3.5, 7, -5 + s * 10, 11);
    for (let i = 1; i < 5; i++) for (const s of [1, -1]) coluna(14 * s, 7, -15 + i * 4, 11);
    if (ruina) {
      m.pano(-10, -11, 10, -11, 7, 7, 1.4, pedra);
      m.pano(-10, -11, -10, -2, 7, 5, 1.4, pedra, false);
      for (let i = 0; i < 14; i++) m.caixa(-18 + m.sorteio() * 36, 7, -16 + m.sorteio() * 24, 2 + m.sorteio() * 3, 1.6, 2, pedra, i * 47);
    } else {
      m.caixa(0, 7, -5, 22, 11, 14, branco);
      m.caixa(0, 18, -5, 32, 1.8, 24, marfim);
      m.telhado(0, 19.8, -5, 33, 6.5, 25, telhado);
      m.cilindro(0, 22, -5, 5.4, 5, 8, branco, 12);
      m.cupula(0, 30, -5, 5.6, prata, 1);
    }
    // Torre da palantír, com a estrela de Elendil.
    m.cilindro(-25, 3, -14, 7, 6.4, 7, pedra, 8);
    m.cilindro(-25, 10, -14, 5, 3.8, ruina ? 17 : 38, pedra, 8);
    if (ruina) m.muro(3.4, 27, 7, 1.3, pedra, { x: -25, z: -14, de: 120, ate: 290, lados: 12, ameias: false });
    else {
      m.cilindro(-25, 48, -14, 3.8, 5.4, 3, branco, 8);
      emCirculo(8, 4.6, (x, z) => m.cilindro(x - 25, 51, z - 14, 0.5, 0.5, 6, branco, 5));
      m.cone(-25, 57, -14, 5.6, 13, telhado, 8);
      m.luz(-25, 71, -14, 1.5, '#f4f8ff');
      for (const y of [18, 28, 38]) emCirculo(4, 5.1 - (y - 10) * 0.03, (x, z, g) => m.janela(x - 25, y, z - 14, 0, g, 0.9), 45);
    }
    // Pavilhões nos cantos do terraço e a alameda até o cais.
    for (const [x, z] of [[26, -19], [26, 23], [-26, 23]]) {
      emCirculo(6, 4, (a, b) => coluna(x + a, 3, z + b, 7, 0.7));
      if (!ruina) m.cupula(x, 10, z, 5, telhado, 0.8);
    }
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) coluna(9 * s, i < 2 ? 3 : 0, 19 + i * 6, 8);
    if (ruina) {
      for (const [x, z] of [[-38, 6], [36, 4], [10, -36], [-14, -35], [22, 8], [-16, 21]]) m.arvore(x, Math.abs(x) < 30 && z > 0 ? 3 : 0, z, 9 + m.sorteio() * 4, verde);
    } else {
      m.casario(35, 46, 1, 6, 6, [branco, marfim], [telhado, ardosia], { de: -30, ate: 40 });
      m.casario(35, 46, 1, 6, 6, [branco, marfim], [telhado, ardosia], { de: 140, ate: 205 });
      m.casario(31, 44, 1, 9, 6.4, [branco, marfim], [telhado, ardosia], { de: 235, ate: 318, torres: 0.2 });
    }
  },

  // Fortaleza de Maedhros: morro largo, nu e de topo plano, cercado de morros menores,
  // com muralha quadrada, um só bloco enorme de pedra e a fogueira de vigia.
  himring(m) {
    const pedra = '#8d8a86';
    const clara = '#a5a29b';
    const rubro = '#9b2f2b';
    m.base(56, '#8f9068', 0.6, 20);
    m.rochedo(0, -16, 0, 47, 34, '#857d70', 0.76, 13);
    m.cilindro(0, 10, 0, 39, 37, 8, '#a3a596', 20);
    emCirculo(6, 48, (x, z, g, i) => m.rochedo(x, -10, z, 11 + (i % 3) * 2, 16 + (i % 2) * 4, '#8a8468', 0.4, 8));
    const y = 18;
    const cantos = [[-24, -24], [24, -24], [24, 24], [-24, 24]];
    cantos.forEach(([a, b], i) => {
      const [c, d] = cantos[(i + 1) % 4];
      m.pano(a, b, c, d, y - 6, 16, 3.6, pedra);
      quadrada(m, a, 0, b, 10, y + 20, pedra, 0);
      // Contrafortes.
      for (const t of [0.3, 0.7]) m.caixa(a + (c - a) * t, y - 6, b + (d - b) * t, 4, 12, 6.4, pedra, i * 90);
    });
    m.arco(0, y, 24.4, 6.4, 9, clara, 0);
    for (const s of [1, -1]) quadrada(m, 8.4 * s, y - 4, 25, 6, 19, clara, 0);
    for (let i = 0; i < 6; i++) m.caixa(0, y - 3 - i * 3, 31 + i * 3, 9, 4, 4, clara);
    // O bloco central, em dois andares, com torreões nos cantos.
    m.caixa(0, y, -4, 28, 26, 24, clara);
    m.caixa(0, y + 24, -4, 30, 3, 26, pedra);
    for (const [a, b] of [[-14, -16], [14, -16], [14, 8], [-14, 8]]) quadrada(m, a, y, b, 7, 34, pedra, 0);
    m.caixa(0, y + 27, -4, 15, 15, 13, clara);
    m.pano(-7.5, 2.5, 7.5, 2.5, y + 42, 1.6, 1.4, pedra);
    m.pano(-7.5, -10.5, 7.5, -10.5, y + 42, 1.6, 1.4, pedra);
    for (const x of [-9, -3, 3, 9]) for (const h of [8, 16]) m.caixa(x, y + h, 8.1, 1.2, 3.4, 0.5, negro);
    // Fogueira de vigia, voltada para Angband.
    m.cilindro(0, y + 42, -4, 3, 4, 3, cinzaEscuro, 8);
    m.luz(0, y + 47, -4, 2.8, '#ff9a3c');
    m.luz(0.6, y + 50.6, -4, 1.6, '#ffd070');
    // Estandartes vermelhos com a estrela da casa de Fëanor.
    for (const x of [-14, 14]) {
      m.caixa(x, y + 13, 11.8, 4, 14, 0.5, rubro);
      for (const g of [0, 45]) {
        const estrela = new THREE.BoxGeometry(2.2, 2.2, 0.4).rotateZ(g * GRAU).translate(x, y + 22, 12.2);
        m.pecas.push([estrela, ouro]);
      }
    }
    for (const s of [1, -1]) m.casa(19 * s, y, 4, 22, 5, 5.4, pedra, cinzaEscuro, 90);
  },

  // Os salões de Turgon à beira-mar: três terraços com colunatas ao pé do Monte Taras,
  // e uma escadaria que desce até a praia.
  vinyamar(m) {
    const pedra = '#e6e2d6';
    const taras = '#8c877e';
    m.base(50, '#98a266', 0.6, 22);
    m.rochedo(2, -20, -38, 40, 104, taras, 0.24, 10, -19);
    m.rochedo(-31, -20, -28, 24, 62, taras, 0.34, 9, -12);
    m.rochedo(34, -20, -28, 22, 52, taras, 0.36, 9, -12);
    const terraco = (l, frente, y, h, n) => {
      m.caixa(0, y - 6, (frente - 22) / 2, l, h + 6, frente + 22, pedra);
      m.caixa(0, y + h - 0.6, (frente - 21) / 2, l + 2.4, 1.2, frente + 24.6, branco);
      // Colunata na face: vãos escuros entre os fustes.
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * l * 0.95;
        if (Math.abs(x) < 6) continue;
        m.caixa(x, y + 0.8, frente + 0.1, (l / n) * 0.5, h * 0.66, 0.6, '#4d5560');
        m.cilindro(x + (l / n) * 0.48, y, frente + 0.9, 0.7, 0.6, h - 0.6, branco, 6);
      }
    };
    terraco(74, 21, 0, 10, 15);
    terraco(56, 10, 10, 10, 12);
    terraco(38, 0, 20, 9, 9);
    // Escadaria central, do alto até a praia.
    for (let i = 0; i < 16; i++) m.caixa(0, 26 - i * 1.85, 0.5 + i * 2.5, 9, 3, 3.4, branco);
    // Salão principal, com a empena virada para o mar.
    m.caixa(0, 29, -12, 17, 13, 18, pedra);
    m.telhado(0, 42, -11.4, 23, 9, 20, azulClaro, 90);
    for (let i = 0; i < 6; i++) m.cilindro(-7.5 + i * 3, 29, -1.4, 0.8, 0.7, 13, branco, 7);
    m.caixa(0, 29, -2.8, 4, 9, 0.6, '#3b4450');
    for (const s of [1, -1]) {
      m.casa(17 * s, 20, -2, 13, 6, 7, pedra, azulClaro, 0);
      m.torre(14.6 * s, 29, -13, 2.8, 24, branco, azulClaro);
      m.torre(25 * s, 20, -8, 2.4, 15, branco, azulClaro);
      m.casa(29 * s, 10, 13, 11, 5, 6, pedra, prata, 0);
      m.cilindro(33 * s, 10, 1, 4.6, 4.6, 5, branco, 10);
      m.cupula(33 * s, 15, 1, 5, azulClaro, 0.8);
      m.luz(7 * s, 12, 22.4, 0.9, '#ffe2a0');
    }
    for (const [x, z] of [[-40, 18], [41, 16], [-34, 33], [32, 35], [-18, 41], [20, 42]]) m.arvore(x, 0, z, 8 + m.sorteio() * 3, verde);
  },

  // Vinyalondë, o porto madeireiro de Aldarion na foz do Gwathló: estaleiros, pilhas de
  // troncos, a mata derrubada em volta e um forte pequeno.
  'lond-daer'(m) {
    m.base(47, '#a3965f', 0.6, 20);
    m.caixa(0, -12, 45, 64, 14, 6, cinza);
    for (const x of [-24, 0, 24]) {
      m.caixa(x, -1, 55, 3.4, 2.4, 15, madeira);
      for (const z of [51, 56, 61]) for (const s of [1, -1]) m.cilindro(x + 1.7 * s, -12, z, 0.5, 0.5, 15, madeiraEscura, 5);
    }
    m.navio(-12, 57, 11, 88, branco);
    m.navio(12, 57, 11, 92, branco);
    cascoEmObra(m, -21, 26, 13, 90);
    cascoEmObra(m, 0, 24, 13, 90);
    // Guindastes de madeira.
    for (const [x, z, g] of [[-10.5, 36, 60], [11, 35, 120]]) {
      m.cilindro(x, 0, z, 0.9, 0.6, 17, madeiraEscura, 6);
      m.caixa(x + Math.cos(g * GRAU) * 3, 15, z + Math.sin(g * GRAU) * 3, 13, 0.8, 0.8, madeira, g);
      m.caixa(x + Math.cos(g * GRAU) * 9, 8, z + Math.sin(g * GRAU) * 9, 0.2, 7, 0.2, madeiraEscura);
    }
    // Pilhas de troncos e galpões.
    for (const [x, z, g] of [[21, 31, 0], [34, 19, 75], [-37, 14, 100], [22, 20, 0]]) {
      for (const [i, y] of [[-1.5, 0], [-0.5, 0], [0.5, 0], [1.5, 0], [-1, 1.9], [0, 1.9], [1, 1.9], [-0.5, 3.8], [0.5, 3.8]]) {
        tora(m, x - Math.sin(g * GRAU) * i * 2.2, y, z + Math.cos(g * GRAU) * i * 2.2, 12, 1.1, i % 1 ? '#a9794a' : '#946539', g);
      }
    }
    for (const [x, z, g] of [[24, 5, 10], [30, -8, 25], [-2, 3, 0], [-32, 1, -10]]) m.casa(x, 0.6, z, 15, 4.6, 7, madeira, '#8f7748', g);
    // Forte.
    const cantos = [[-26, -30], [2, -30], [2, -8], [-26, -8]];
    cantos.forEach(([a, b], i) => {
      m.pano(a, b, ...cantos[(i + 1) % 4], 0, 9, 2.2, cinza);
      quadrada(m, a, 0, b, 6, 13, cinza, 0);
    });
    m.arco(-12, 0, -7.6, 5, 7, cinza, 0);
    m.casa(-15, 0.6, -21, 15, 8, 8, marfim, ardosia, 0);
    m.torre(-3, 0, -20, 3.6, 24, marfim, ardosia);
    // Tocos no lugar da mata.
    for (let i = 0; i < 34; i++) {
      const [g, r] = [190 + ((i * 137.5) % 200), 34 + m.sorteio() * 11];
      const [x, z] = [Math.cos(g * GRAU) * r, Math.sin(g * GRAU) * r];
      if (x > -30 && x < 6 && z > -34) continue;
      if (i % 6 === 0) m.arvore(x, 0, z, 12, verdeEscuro);
      else m.cilindro(x, 0, z, 0.9, 0.8, 1.6, '#b98a55', 7);
    }
  },

  // O maior porto de Númenor: estaleiros, os quebra-mares de Aldarion e, na baía, a ilhota
  // de Tol Uinen com o farol Calmindon e o navio Eämbar, sede dos Aventureiros.
  romenna(m) {
    m.base(50, '#a9a865', 0.6, 24);
    m.caixa(0, -14, 44, 76, 16, 5, marfim);
    for (const x of [-26, 0, 26]) {
      // Docas cobertas dos dois lados de cada entrada.
      m.caixa(x, 0.4, 31, 10, 0.8, 23, COR.agua);
      m.navio(x, 32, 10, 90, branco, '#c9a26a');
      for (const s of [1, -1]) {
        m.caixa(x + 5.6 * s, 0, 31, 1.6, 2.4, 23, marfim);
        m.casa(x + 10 * s, 0.6, 30, 19, 5, 5.4, branco, telha, 90);
      }
    }
    for (const s of [1, -1]) {
      m.muro(26, -14, 17, 4, marfim, { x: 24 * s, z: 46, de: s > 0 ? -5 : 100, ate: s > 0 ? 80 : 185, lados: 26 });
      m.torre(s > 0 ? 28.5 : -28.5, 0, 72, 3.4, 15, branco, ouro);
      m.navio(9 * s, 58, 11, 90 + s * 20, branco);
    }
    // Cidade em dois patamares, com o salão do porto.
    m.cilindro(0, -6, -12, 32, 31, 12, marfim, 24);
    m.casario(33, 46, 1, 19, 6, [branco, marfim, '#eadfc8'], [telha, '#c07f4a', azul], { de: 178, ate: 362, torres: 0.1 });
    m.casario(17, 29, 6, 19, 6.4, [branco, marfim], [telha, '#c07f4a', azul], { z: -12, torres: 0.18 });
    m.cilindro(0, 6, -12, 13, 12.4, 5, branco, 16);
    m.casa(0, 11, -12, 19, 8, 10, branco, azul, 0);
    for (let i = 0; i < 6; i++) m.cilindro(-7.5 + i * 3, 11, -5.6, 0.6, 0.5, 8, branco, 6);
    m.torre(-13, 6, -20, 3.4, 30, branco, ouro);
    m.torre(13, 6, -20, 3.4, 24, branco, ouro);
    // Tol Uinen, Calmindon e Eämbar.
    m.rochedo(4, -16, 88, 12, 19, '#8f9a62', 0.72, 11);
    m.cilindro(4, 1, 88, 4.4, 3, 34, branco, 12);
    m.cilindro(4, 35, 88, 4.4, 4.4, 1.4, marfim, 12);
    emCirculo(6, 3, (x, z) => m.cilindro(x + 4, 36, z + 88, 0.4, 0.4, 5, branco, 5));
    m.luz(4, 38.6, 88, 2.2, '#fff0b0');
    m.cone(4, 41, 88, 4.2, 6, ouro, 10);
    m.navio(20, 84, 16, 70, branco, '#8d6238');
  },

  // Cidade dos Senhores de Andúnië: o cais em uma faixa estreita de terra e as casas
  // subindo a encosta, ao pé das falésias.
  andunie(m) {
    const falesia = '#a29a89';
    m.base(48, '#9fa563', 0.6, 22);
    m.rochedo(0, -20, -40, 34, 60, falesia, 0.62, 11, -20);
    m.rochedo(-31, -20, -47, 13, 32, falesia, 0.6, 10);
    m.rochedo(37, -20, -35, 19, 34, falesia, 0.6, 10);
    // Patamares talhados na encosta.
    [[42, 0, 9], [33, 9, 10], [23, 19, 10]].forEach(([r, y, h], i) => {
      m.cilindro(0, y - 6, -24, r * 1.03, r, h + 6, i % 2 ? '#c9bfa6' : '#bdb196', 24);
      m.muro(r - 0.8, y + h, 1.6, 1.2, branco, { z: -24, de: 14, ate: 166, lados: 30 });
      if (i < 2) m.casario(r - 9, r - 1.6, y + h, 13 - i * 3, 6, [branco, marfim], [azul, azulClaro, ardosia], { z: -24, de: 16, ate: 164, torres: 0.15 });
    });
    for (let i = 0; i < 13; i++) m.caixa(0, 27 - i * 2.2, -1 + i * 1.7, 5, 3, 2.4, branco);
    // Casa dos Senhores, no patamar mais alto.
    m.casa(0, 29, -17, 24, 10, 11, branco, azul, 0);
    for (let i = 0; i < 7; i++) m.cilindro(-9 + i * 3, 29, -9.6, 0.6, 0.5, 9, branco, 6);
    m.caixa(0, 38, -9.6, 21, 1.4, 2.4, marfim);
    m.torre(-15, 29, -18, 3.4, 30, branco, azul);
    m.torre(15, 29, -18, 2.8, 22, branco, azul);
    // Faixa do porto, com os navios élficos de Eressëa.
    m.casario(21, 40, 1, 7, 5.4, [branco, marfim], [azul, telha], { de: 28, ate: 152, z: 3 });
    m.caixa(0, -14, 46, 68, 16, 5, marfim);
    for (const x of [-20, 20]) m.caixa(x, -3, 55, 4, 4.4, 14, marfim);
    m.navio(-9, 57, 11, 80, branco, '#f2efe6');
    m.navio(9, 58, 11, 100, branco, '#f2efe6');
    m.navio(31, 56, 9, 95, '#e9dcc0');
    m.torre(-33, 0, 45, 3, 18, branco, ouro);
    m.luz(-33, 15, 48, 1.2, '#ffd77c');
  },

  // Aldeia de pescadores entre os juncos da foz do Siril: casas de palha sobre estacas,
  // redes secando e barcos pequenos.
  nindamos(m) {
    const junco = ['#a7a352', '#8b9a4c', '#c0b066'];
    m.base(47, '#87985a', 0.5, 20);
    m.agua(-6, 0.7, 10, 7, 88, 16);
    m.agua(20, 0.7, 24, 5, 50, -24);
    m.agua(-28, 0.7, 26, 4, 40, 34);
    const casas = [[-24, -12, 10], [-14, -26, 40], [8, -26, -20], [22, -14, -40], [34, 2, -70], [8, -8, 8], [-34, 6, 70], [10, 12, 0], [-20, 14, 20], [30, 24, -30], [-10, 32, 0], [12, 34, 10]];
    for (const [x, z, g] of casas) {
      const l = 8 + m.sorteio() * 3;
      m.caixa(x, 3.4, z, l * 1.3, 0.8, 9.4, madeira, g);
      const [c, s] = [Math.cos(g * GRAU), Math.sin(g * GRAU)];
      for (const a of [-0.55, 0.55]) for (const b of [-4, 4]) m.cilindro(x + a * l * c - b * s, -4, z + a * l * s + b * c, 0.4, 0.4, 8, madeiraEscura, 5);
      m.caixa(x, 4.2, z, l, 4, 6.4, '#b99a6a', g);
      m.telhado(x, 8.2, z, l * 1.2, 5.4, 9, palha, g);
      m.caixa(x - s * 3.3, 4.2, z + c * 3.3, 1.4, 2.8, 0.3, madeiraEscura, g);
    }
    // Passarelas, cais de tábuas e barcos.
    for (const [a, b, c, d] of [[-24, -4, 8, -1], [8, -1, 34, 10], [8, -1, 2, 40], [-20, 22, 2, 26]]) m.ponte(a, b, c, d, 3, 2.6, madeira, 0);
    for (const x of [-18, 2, 22]) {
      m.caixa(x, 1.4, 50, 2.8, 0.9, 22, madeira);
      for (const z of [44, 51, 58]) for (const s of [1, -1]) m.cilindro(x + 1.4 * s, -12, z, 0.4, 0.4, 15.4, madeiraEscura, 5);
    }
    [[-27, 52, 80], [-10, 54, 95], [-5, 62, 60], [10, 53, 90], [16, 61, 110], [30, 53, 85], [-20, 66, 30]].forEach(([x, z, g], i) =>
      m.navio(x, z, 5.4, g, ['#e9dcc0', '#c98f5a', '#d9c79a'][i % 3]));
    // Varais de redes.
    for (const [x, z, g] of [[-4, 22, 80], [24, 8, 10], [-32, -4, 60], [0, -18, 0], [22, 37, 20]]) {
      const [c, s] = [Math.cos(g * GRAU) * 4, Math.sin(g * GRAU) * 4];
      for (const l of [1, -1]) m.cilindro(x + c * l, 0, z + s * l, 0.3, 0.3, 5.4, madeiraEscura, 5);
      m.caixa(x, 1.6, z, 8, 3.4, 0.15, '#cfc5a0', g);
    }
    for (let i = 0; i < 90; i++) {
      const [g, r] = [i * 137.5, 12 + 33 * Math.sqrt((i + 0.5) / 90)];
      const [x, z] = [Math.cos(g * GRAU) * r, Math.sin(g * GRAU) * r];
      if (casas.some(([a, b]) => Math.hypot(a - x, b - z) < 7.5)) continue;
      m.cone(x, 0, z, 0.8, 4 + m.sorteio() * 3, junco[i % 3], 5);
      m.cone(x + 1.2, 0, z + 0.7, 0.6, 3 + m.sorteio() * 3, junco[(i + 1) % 3], 5);
    }
  },

  // Eldalondë, a Verde: o porto mais belo de Númenor, aberto, sem muros, entre as árvores
  // perfumadas trazidas de Eressëa e os mallorns dourados.
  eldalonde(m) {
    m.base(48, '#86a358', 0.6, 24);
    // Cais em meia-lua, com colunata.
    m.muro(40, -14, 16, 5, branco, { de: 38, ate: 142, lados: 30, ameias: false });
    for (let g = 42; g <= 138; g += 8) {
      if (Math.abs(g - 90) < 8) continue;
      const [x, z] = [Math.cos(g * GRAU) * 36, Math.sin(g * GRAU) * 36];
      m.cilindro(x, 0.6, z, 0.7, 0.6, 8, branco, 7);
      m.luz(x, 9.6, z, 0.7, '#fff3c4');
    }
    for (const s of [1, -1]) {
      m.caixa(14 * s, -8, 50, 3, 9.6, 20, branco);
      m.navio(23 * s, 54, 11, 90 - s * 14, branco, '#f4f1ea');
      m.navio(5.6 * s, 56, 10, 90 + s * 10, branco, '#f4f1ea');
    }
    // Salão das boas-vindas, redondo, e pavilhões entre os jardins.
    m.cilindro(0, 0, 0, 15, 14.4, 3, branco, 20);
    m.cilindro(0, 3, 0, 8, 8, 9, marfim, 16);
    emCirculo(14, 12, (x, z) => m.cilindro(x, 3, z, 0.8, 0.7, 9, branco, 7));
    m.cilindro(0, 12, 0, 13.4, 13.4, 1.4, branco, 20);
    m.cupula(0, 13.4, 0, 12, '#a9cfc4', 0.72);
    m.cone(0, 21.6, 0, 0.9, 9, prata, 7);
    for (const [x, z] of [[-26, 8], [26, 8], [-20, -20], [20, -20], [0, -30]]) {
      m.cilindro(x, 0, z, 6.4, 6, 2, branco, 14);
      emCirculo(7, 4.8, (a, b) => m.cilindro(x + a, 2, z + b, 0.5, 0.4, 6.4, branco, 6));
      m.cupula(x, 8.4, z, 5.8, '#a9cfc4', 0.7);
    }
    for (const [x, z, g] of [[-33, -8, 70], [33, -8, -70], [-12, 24, 20], [12, 24, -20], [-9, -38, 0], [11, -38, 0]]) casaQuilha(m, x, 1, z, 9, 4.6, 6, branco, '#a9cfc4', g);
    m.torre(-13, 1, -11, 2.4, 34, branco, '#a9cfc4');
    // Mallorns altos e as árvores de folha perene e flor clara.
    for (const [x, z, h] of [[13, -11, 38], [-36, -22, 32], [37, -20, 34], [-12, -30, 28], [30, 21, 26]]) {
      m.cilindro(x, 0, z, 1.3, 0.8, h * 0.66, '#cfc9bd', 8);
      for (const [a, b, c, r] of [[0, 0.78, 0, 0.27], [0.15, 0.6, 0.08, 0.2], [-0.14, 0.62, -0.1, 0.2]]) m.pecas.push([m.copa(h * r).translate(x + a * h, h * b, z + c * h), folhaOuro]);
    }
    const flores = ['#5f8a4a', '#d8e3d4', '#4f7d55', '#c7d59a', '#e6c9cf'];
    for (let i = 0; i < 34; i++) {
      const [g, r] = [158 + ((i * 137.5) % 224), 17 + 28 * Math.sqrt(((i * 7) % 34) / 34)];
      m.arvore(Math.cos(g * GRAU) * r, 0, Math.sin(g * GRAU) * r, 7 + m.sorteio() * 5, flores[i % 5]);
    }
  },

  // Porto murado de Círdan na foz do Brithon: o rio corta a cidade como um canal e sai
  // ao mar pela porta d'água.
  brithombar(m) {
    const muralha = '#d9d6cb';
    m.base(48, '#97a65c', 0.6, 24);
    m.agua(0, 0.8, 0, 11, 100);
    for (const s of [1, -1]) {
      m.caixa(6.4 * s, 0, 0, 1.6, 2.2, 82, branco);
      m.muro(41, 0, 13, 3, muralha, { de: s > 0 ? -80 : 100, ate: s > 0 ? 80 : 260, lados: 28 });
      m.torre(8.6 * s, 0, 40.6, 4, 24, muralha, prata);
      m.torre(8.6 * s, 0, -40.6, 3.4, 18, muralha, prata);
      m.casario(10, 37, 1, 17, 6, [branco, marfim], [prata, azulClaro, '#8aa7a5'], { de: s > 0 ? -70 : 110, ate: s > 0 ? 70 : 250, torres: 0.3 });
      // Molhes de pedra.
      m.caixa(17 * s, -14, 52, 4, 16.4, 24, muralha);
      m.luz(17 * s, 4.6, 62, 1.3, '#fff0c0');
      m.navio(26 * s, 54, 10, 90, branco, '#eceade');
    }
    for (const g of [-54, -18, 18, 54, 126, 162, 198, 234]) m.torre(Math.cos(g * GRAU) * 41, 0, Math.sin(g * GRAU) * 41, 3, 17, muralha, prata);
    // Portas d'água, com o arco sobre o canal.
    for (const z of [40.6, -40.6]) m.caixa(0, 13, z, 14, 4, 4, muralha);
    for (const z of [18, -4, -24]) m.ponte(-9, z, 9, z, 5, 3.6, branco, 0);
    // Salão de Círdan e a torre alta.
    m.cilindro(-23, 1, 2, 10, 9.6, 9, branco, 16);
    m.cupula(-23, 10, 2, 10, azulClaro, 0.8);
    m.torre(-23, 12, 2, 3, 28, branco, prata);
    m.navio(0, 28, 7, 90, branco, '#eceade');
    m.navio(0, 6, 7, 90, branco, '#eceade');
    m.navio(0, 56, 10, 90, branco, '#eceade');
  },

  // O outro porto de Círdan, na foz do Nenning: cidade de construtores de navios, com
  // casas de telhado em forma de casco, rampas de lançamento e píeres compridos.
  eglarest(m) {
    const telhados = ['#7d99a6', '#93aab0', '#6d8a90'];
    m.base(48, '#9aa65e', 0.6, 24);
    m.muro(43, 0, 11, 3, '#d9d2c0', { de: 172, ate: 368, lados: 22 });
    for (const g of [172, 204, 237, 303, 336, 368]) m.torre(Math.cos(g * GRAU) * 43, 0, Math.sin(g * GRAU) * 43, 3.2, 15, '#d9d2c0', '#7d99a6');
    m.arco(0, 0, -43, 6, 10, '#d9d2c0', 0);
    // Ruas em arco, abertas para o mar.
    [[34, 13], [24, 9]].forEach(([r, n], k) => {
      for (let i = 0; i < n; i++) {
        const g = 188 + (i / (n - 1)) * 164;
        casaQuilha(m, Math.cos(g * GRAU) * r, 1, Math.sin(g * GRAU) * r, 8, 4.6 + m.sorteio() * 2, 5.4, i % 2 ? branco : marfim, telhados[(i + k) % 3], g + 90);
      }
    });
    casaQuilha(m, 0, 2, -8, 26, 9, 14, branco, telhados[0], 0);
    m.cilindro(0, 18, -8, 3, 2, 26, branco, 10);
    m.cilindro(0, 44, -8, 3, 3, 1.2, branco, 10);
    m.luz(0, 47.4, -8, 2, '#fff0c0');
    m.cone(0, 49.4, -8, 2.6, 7, telhados[0], 8);
    // Rampas com um casco pronto e outro em obra.
    for (const x of [-16, 16]) {
      m.caixa(x, -2, 25, 11, 3.4, 30, '#cbbd9e');
      for (const s of [1, -1]) m.caixa(x + 6 * s, 0, 25, 1, 4, 30, branco);
    }
    cascoEmObra(m, -16, 24, 12, 90);
    m.navio(16, 24, 12, 90, branco, '#f4f1ea');
    m.caixa(0, -14, 43, 70, 16, 4, marfim);
    for (const x of [-28, 0, 28]) {
      m.caixa(x, -14, 54, 4, 16, 22, marfim);
      m.luz(x, 5, 63, 1.2, '#fff0c0');
      m.cilindro(x, 2, 63, 0.4, 0.4, 3, madeiraEscura, 5);
    }
    for (const [x, z, g] of [[-20, 55, 90], [-8, 57, 85], [8, 56, 95], [20, 57, 90]]) m.navio(x, z, 9, g, branco, '#eceade');
  },

  // Capital de Eregion: a Casa dos Mírdain sobre a escadaria onde Celebrimbor resistiu,
  // as forjas acesas e os azevinhos em volta.
  'ost-in-edhil'(m) {
    const cobre = '#6f9a8a';
    m.base(48, '#8fa05a', 0.6, 24);
    m.muro(41, 0, 7, 2, branco, { de: 98, ate: 442, lados: 26 });
    for (let g = 112; g < 440; g += 39.4) m.torre(Math.cos(g * GRAU) * 41, 0, Math.sin(g * GRAU) * 41, 2.6, 14, branco, cobre);
    for (const s of [1, -1]) m.torre(7 * s, 0, 41, 2.8, 18, branco, cobre);
    m.casario(27, 38, 1, 22, 6, [branco, marfim], [cobre, '#88b0a0', prata], { de: 112, ate: 428, torres: 0.35 });
    // Terraço e escadaria larga.
    m.cilindro(0, -6, -4, 25, 24, 17, marfim, 24);
    m.muro(23.4, 11, 1.6, 1, branco, { z: -4, de: 115, ate: 425, lados: 26 });
    for (let i = 0; i < 8; i++) m.caixa(0, 8.6 - i * 1.4, 19 + i * 1.9, 18, 2.4, 2.6, branco);
    for (const s of [1, -1]) m.caixa(10 * s, 0, 25, 2, 7, 13, branco);
    // Casa dos Mírdain: empena íngreme, porta grande e três gemas na fachada.
    m.caixa(0, 11, -6, 22, 15, 20, branco);
    m.telhado(0, 26, -6, 23, 17, 24, cobre, 90);
    m.caixa(0, 11, 4.2, 6, 10, 0.6, '#5a4a34');
    m.caixa(0, 11, 4.6, 0.4, 10, 0.4, ouro);
    for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) m.cilindro(-9.5 + i * 3.8, 11, 6.4, 0.8, 0.7, 14, branco, 7);
    m.caixa(0, 25, 6, 24, 1.6, 3, marfim);
    m.luz(-3.4, 29.6, 6, 0.9, '#ff6a4a');
    m.luz(0, 34, 6, 0.9, '#f4f8ff');
    m.luz(3.4, 29.6, 6, 0.9, '#6aa8ff');
    m.cone(0, 42, -6, 0.9, 10, ouro, 6);
    // Forjas redondas, com o fogo aparecendo.
    for (const s of [1, -1]) {
      m.cilindro(17 * s, 11, -6, 5.4, 5, 8, marfim, 12);
      m.cupula(17 * s, 19, -6, 5.2, cobre, 0.8);
      m.cilindro(17 * s, 21, -6, 1.6, 1.3, 11, branco, 8);
      m.luz(17 * s, 32.4, -6, 1.2, '#ffb45a');
      m.brilho(17 * s, 11, -0.9, 3, 4.6, 0.6, '#ff9a42');
    }
    m.torre(-12, 11, -18, 3, 32, branco, cobre);
    m.torre(12, 11, -18, 3, 26, branco, cobre);
    // Azevinhos, com os frutos vermelhos.
    emCirculo(13, 46, (x, z, g, i) => {
      if (Math.abs(g - 90) < 14) return;
      const h = 9 + m.sorteio() * 4;
      m.arvore(x, 0, z, h, '#3f6b3c');
      for (let k = 0; k < 4; k++) m.caixa(x + Math.cos(k * 1.7 + i) * h * 0.31, h * (0.55 + k * 0.07), z + Math.sin(k * 1.7 + i) * h * 0.31, 0.7, 0.7, 0.7, '#c23a2e');
    }, 6);
  },

  // Fornost Erain, a Norforte dos Reis: fortaleza cercada de fossos e aterros. Na Terceira
  // Era é o Fosso dos Mortos: aterros cobertos de capim e muros caídos.
  fornost(m, { ruina }) {
    const pedra = ruina ? '#b9b19d' : '#c9c5ba';
    const capim = ruina ? '#8f9a5c' : '#9a9d60';
    m.base(50, ruina ? '#99985f' : relva, 0.6, 24);
    dique(m, 0, 0, 38, 49, 5, capim);
    dique(m, 0, 0, 0, 33, 6, capim, 4);
    m.ponte(0, 28, 0, 50, 5, 7, ruina ? '#a79c80' : pedra, 0);
    const cantos = Array.from({ length: 7 }, (_, i) => [Math.cos((90 + 360 / 14 + (i * 360) / 7) * GRAU) * 26, Math.sin((90 + 360 / 14 + (i * 360) / 7) * GRAU) * 26]);
    if (ruina) {
      cantos.forEach(([a, b], i) => {
        const [c, d] = cantos[(i + 1) % 7];
        const t = 0.35 + m.sorteio() * 0.4;
        if (i !== 6 && i !== 3) m.pano(a, b, a + (c - a) * t, b + (d - b) * t, 6, 4 + m.sorteio() * 4, 2.6, pedra, false);
        m.cilindro(a, 2, b, 4, 3.7, 8 + m.sorteio() * 7, pedra, 9);
      });
      // Casca do salão dos reis e a torre partida.
      m.pano(-13, -11, 9, -11, 6, 10, 2, pedra, false);
      m.pano(-13, -11, -13, 1, 6, 6, 2, pedra, false);
      m.cilindro(12, 6, -8, 5, 4.4, 13, pedra, 10);
      m.muro(3.8, 19, 6, 1.4, pedra, { x: 12, z: -8, de: 150, ate: 320, lados: 12, ameias: false });
      for (let i = 0; i < 26; i++) {
        const [g, r] = [i * 137.5, 22 * Math.sqrt((i + 0.5) / 26)];
        m.caixa(Math.cos(g * GRAU) * r, 5.6, Math.sin(g * GRAU) * r, 2 + m.sorteio() * 3, 1 + m.sorteio() * 2.4, 2, pedra, g);
      }
      for (let i = 0; i < 30; i++) {
        const g = i * 12.3;
        m.cone(Math.cos(g * GRAU) * (41 + (i % 4)), 3.6, Math.sin(g * GRAU) * (41 + (i % 4)), 0.7, 2.6, '#b7ad62', 5);
      }
      return;
    }
    cantos.forEach(([a, b], i) => {
      m.pano(a, b, ...cantos[(i + 1) % 7], 6, 11, 2.8, pedra);
      m.torre(a, 6, b, 3.8, 18, pedra);
    });
    m.arco(0, 6, 23.6, 6, 9, pedra, 0);
    // Salão dos reis de Arthedain e a torre da palantír.
    m.casa(-2, 6, -9, 27, 13, 12, '#dedace', '#54606c', 0);
    m.casa(-2, 6, 1, 9, 10, 12, '#dedace', '#54606c', 90);
    m.torre(13, 6, -8, 4.8, 36, '#dedace', '#54606c');
    m.torre(-17, 6, -10, 3.4, 23, '#dedace', '#54606c');
    m.casario(13, 21, 6, 9, 5.4, ['#d8d2c4', marfim], ['#54606c', telha], { de: 0, ate: 70 });
    m.casario(13, 21, 6, 8, 5.4, ['#d8d2c4', marfim], ['#54606c', telha], { de: 110, ate: 180 });
    m.brilho(13, 60, -8, 0.3, 5, 0.3, prata);
  },

  // Cidade da ponte sobre o Gwathló: dois fortes em grandes aterros, um em cada margem, e
  // o porto fluvial. Na Terceira Era a ponte caiu e o charco tomou as ruas.
  tharbad(m, { ruina }) {
    const pedra = ruina ? '#bfb59d' : '#d6cfbe';
    const terraBatida = ruina ? '#8c9257' : '#a39a62';
    m.base(50, ruina ? '#8b9159' : relva, 0.6, 24);
    m.agua(0, 0.8, 0, 19, 104);
    for (const s of [1, -1]) {
      dique(m, 29 * s, 0, 0, 18, 9, terraBatida, 6);
      if (ruina) {
        m.muro(10, 9, 5, 2, pedra, { x: 29 * s, de: s > 0 ? 60 : -40, ate: s > 0 ? 170 : 80, lados: 12, ameias: false });
        m.muro(10, 9, 3, 2, pedra, { x: 29 * s, de: s > 0 ? 210 : 130, ate: s > 0 ? 300 : 250, lados: 12, ameias: false });
        m.cilindro(29 * s, 9, s * 3, 4, 3.6, s > 0 ? 9 : 5, pedra, 10);
        for (let i = 0; i < 12; i++) m.caixa((14 + m.sorteio() * 26) * s, 0.4, (i % 2 ? 1 : -1) * (18 + m.sorteio() * 14), 2 + m.sorteio() * 4, 1 + m.sorteio() * 3, 1.6, pedra, i * 40);
        // Poças e juncos.
        for (const [x, z, r] of [[16, 24, 5], [22, -25, 6], [34, 23, 4]]) {
          m.cilindro(x * s, 0.3, z * s, r, r, 0.6, '#7f9a8c', 12);
          for (let i = 0; i < 7; i++) m.cone(x * s + Math.cos(i * 0.9) * r, 0, z * s + Math.sin(i * 0.9) * r, 0.7, 5, '#a7a352', 5);
        }
      } else {
        m.muro(11, 9, 8, 2, pedra, { x: 29 * s, lados: 12 });
        for (const g of [45, 135, 225, 315]) m.torre(29 * s + Math.cos(g * GRAU) * 11, 9, Math.sin(g * GRAU) * 11, 2.6, 12, pedra);
        m.torre(29 * s, 9, 0, 4.4, 24, pedra, ardosia);
        m.casario(13, 40, 1, 11, 5.6, [marfim, '#d9ccb0', '#c9b48c'], [telha, ardosia, palha], { de: s > 0 ? 38 : 142, ate: s > 0 ? 68 : 112 });
        m.casario(13, 40, 1, 11, 5.6, [marfim, '#d9ccb0', '#c9b48c'], [telha, ardosia, palha], { de: s > 0 ? -68 : 248, ate: s > 0 ? -38 : 218 });
        m.caixa(11 * s, -6, 26, 3, 8.6, 32, pedra);
        m.navio(5 * s, 26 + s * 8, 9, 90, branco);
      }
      m.caixa(47 * s, 0, 0, 8, 2, 6, ruina ? terraBatida : pedra);
    }
    // Ponte de pedra, com arcos largos.
    if (ruina) {
      m.ponte(-20, 0, -7, 0, 8, 7, pedra, 2);
      m.ponte(12, 0, 20, 0, 8, 7, pedra, 1);
      for (const [x, z, g] of [[-3, 1, 20], [3, -2, 60], [6, 3, -30], [-5, 7, 10]]) m.caixa(x, 0, z, 5, 2.6, 3.4, pedra, g);
    } else {
      m.ponte(-20, 0, 20, 0, 8, 7, pedra, 5);
      for (const s of [1, -1]) m.arco(15 * s, 9, 0, 5, 8, pedra, 90);
    }
  },

  // A fortaleza do Rei-bruxo na ponta norte das Montanhas de Angmar: pedra avermelhada,
  // neve nos picos em volta e uma coroa de ferro no alto da torre.
  'carn-dum'(m) {
    const rubra = '#6e3b34';
    const escura = '#4a2b2a';
    m.base(48, '#6b5a50', 0.6, 20);
    for (const [x, z, r, h] of [[-26, -26, 21, 62], [2, -36, 20, 76], [28, -24, 21, 58]]) {
      picoNevado(m, x, -14, z, r * 1.1, h * 1.15, '#5d4a46');
    }
    m.rochedo(0, -14, 4, 38, 30, '#5a4038', 0.78, 11);
    // Muralha em pontas, como dentes.
    const pontas = Array.from({ length: 10 }, (_, i) => {
      const [g, r] = [(90 + 18 + i * 36) * GRAU, i % 2 ? 23 : 30];
      return [Math.cos(g) * r, 4 + Math.sin(g) * r];
    });
    pontas.forEach(([a, b], i) => {
      m.pano(a, b, ...pontas[(i + 1) % 10], 13, 10, 3, rubra);
      if (i % 2) return;
      m.cilindro(a, 6, b, 4, 3.2, 26, escura, 6);
      m.cone(a, 32, b, 3.8, 13, negro, 6);
    });
    m.arco(0, 13, 32, 7, 10, escura, 0, '#7b2411');
    for (let i = 0; i < 6; i++) m.caixa(0, 11 - i * 2.4, 37 + i * 1.9, 9, 3, 2.6, escura);
    // Torre do rei, com quinas salientes.
    m.cilindro(0, 13, 0, 13, 9, 26, rubra, 6);
    m.cilindro(0, 39, 0, 9.6, 6.6, 24, escura, 6);
    m.cilindro(0, 63, 0, 9, 9, 3, negro, 6);
    emCirculo(6, 11, (x, z, g) => m.pano(x, z, x * 0.72, z * 0.72, 13, 34, 2, escura, false));
    emCirculo(6, 9.6, (x, z, g) => m.brilho(x, 30, z, 1, 4, 1.4, '#e0532a', g), 30);
    emCirculo(6, 6.6, (x, z, g) => m.brilho(x, 52, z, 1, 3.4, 1.2, '#e0532a', g), 30);
    // Coroa de ferro.
    emCirculo(8, 8, (x, z, g, i) => m.cone(x, 66, z, 1.5, i % 2 ? 9 : 17, '#8b8f96', 5));
    m.luz(0, 68, 0, 2.2, '#b9e2ff');
  },

  // A ilha em forma de navio no meio do Anduin: proa de rocha contra a corrente, coberta
  // de espuma, mata no convés e o forte de Gondor junto à popa.
  'cair-andros'(m) {
    m.raio = 50;
    const casco = (folga, y, h, cor) => {
      const pontos = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        // Proa fina ao norte, bojo no meio e popa mais larga ao sul.
        pontos.push([(17 + folga) * Math.sin(Math.PI * Math.min(1, t ** 0.85 * 0.86)), -46 - folga + t * (88 + folga * 2)]);
      }
      const volta = [...pontos, ...pontos.slice(1).reverse().map(([a, b]) => [-a, b])];
      const forma = new THREE.Shape(volta.map(([a, b]) => new THREE.Vector2(a, -b)));
      m.pecas.push([facetar(new THREE.ExtrudeGeometry(forma, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0)), cor]);
    };
    casco(11, -14, 14.2, COR.agua);
    casco(2.6, 0.2, 0.6, COR.espuma);
    casco(0, -6, 11, rocha);
    casco(-1.6, 5, 0.8, '#8f9f58');
    // Proa: rochas altas e afiadas que partem a água.
    for (const [x, z, r, h] of [[0, -41, 5, 24], [-3.4, -34, 6, 20], [4, -32, 6, 18], [0, -27, 7, 15]]) m.rochedo(x, -3, z, r, h, '#8d8172', 0.2, 8);
    for (const s of [1, -1]) {
      for (let i = 0; i < 6; i++) m.pecas.push([new THREE.IcosahedronGeometry(2.6 - i * 0.25, 1).scale(1, 0.6, 1).translate((3 + i * 2.7) * s, 1, -47 + i * 4.6), COR.espuma]);
    }
    // A mata, que cobre quase toda a ilha.
    for (let i = 0; i < 34; i++) {
      const z = -21 + (i / 34) * 32;
      m.arvore((m.sorteio() * 2 - 1) * (z < -10 ? 8 : 12.5), 5.6, z, 8 + m.sorteio() * 4, i % 3 ? verdeEscuro : verde);
    }
    // Forte e torre de vigia, com os atracadouros.
    const cantos = [[-10, 14], [10, 14], [9, 34], [-9, 34]];
    cantos.forEach(([a, b], i) => {
      m.pano(a, b, ...cantos[(i + 1) % 4], 5.4, 7, 2, marfim);
      m.torre(a, 5.4, b, 2.6, 11, marfim);
    });
    m.torre(0, 5.4, 22, 4, 27, branco, ardosia);
    m.casa(-4.6, 5.4, 29, 7, 4, 4.4, marfim, ardosia, 0);
    m.cilindro(0, 48, 22, 0.3, 0.3, 7, madeiraEscura, 5);
    m.caixa(2.6, 51, 22, 5, 3.4, 0.3, negro);
    for (const s of [1, -1]) {
      m.arco(9.8 * s, 5.4, 24, 3.6, 5, marfim, 90);
      m.caixa(18 * s, 0.6, 24, 12, 1.4, 3, madeira);
      m.navio(23 * s, 31, 7, 90, branco);
    }
  },

  // A Torre da Fonte, de Fingolfin e Fingon, nos contrafortes das Ered Wethrin: o Sirion
  // nasce sob a torre e desce em degraus por entre os muros.
  'barad-eithel'(m) {
    const pedra = '#bdc1c4';
    const clara = '#dcdeda';
    const anil = '#3f5f96';
    m.base(48, '#8f9a66', 0.6, 20);
    m.rochedo(-24, -16, -28, 24, 62, '#87857f', 0.3, 10);
    m.rochedo(22, -16, -30, 25, 72, '#87857f', 0.28, 10);
    m.rochedo(0, -16, -6, 38, 34, '#948f83', 0.8, 12, 18);
    // Muralha alta em dois níveis.
    m.muro(27, 12, 13, 3.4, pedra, { z: -4, de: 104, ate: 436, lados: 16 });
    for (const g of [104, 140, 180, 360, 400, 436]) m.torre(Math.cos(g * GRAU) * 27, 8, -4 + Math.sin(g * GRAU) * 27, 4, 24, pedra, anil);
    m.cilindro(0, 14, -10, 18, 17, 12, clara, 16);
    m.muro(16.4, 26, 3, 1.6, pedra, { z: -10, lados: 18 });
    // A grande torre.
    m.cilindro(0, 26, -12, 9, 7.6, 34, clara, 8);
    m.cilindro(0, 60, -12, 9.4, 9.4, 3, pedra, 8);
    m.ameias(0, 63, -12, 8.6, pedra, 10, 1.8);
    m.cilindro(0, 63, -12, 5.4, 5, 10, clara, 8);
    m.cone(0, 73, -12, 6.6, 18, anil, 8);
    for (let i = 0; i < 8; i++) m.janela(0, 34 + (i % 3) * 8, -12, 8.5, 60 + i * 45, 1.5);
    // Estandartes azuis e prateados da casa de Fingolfin.
    for (const s of [1, -1]) {
      m.caixa(5 * s, 40, -4.1, 3.4, 15, 0.4, anil);
      m.caixa(5 * s, 47, -3.8, 1.6, 1.6, 0.4, prata);
      m.casa(13 * s, 14, 8, 11, 5, 6, clara, anil, 60 * s);
    }
    // A nascente: arco na base da torre, bacia e quedas até o rio.
    m.arco(0, 14, 6.4, 6, 9, clara, 0, '#3e7f93');
    m.cilindro(0, 13, 12, 7.4, 7, 2.4, clara, 16);
    m.cilindro(0, 15, 12, 6, 6, 0.8, COR.agua, 16);
    m.luz(0, 17, 12, 1, '#d8f4ff');
    m.caixa(0, 12, 19, 5, 3, 9, COR.agua);
    m.cascata(0, 1.4, 24, 5.4, 13.6, 0);
    m.cilindro(0, 0.4, 29, 7.6, 7.6, 0.8, COR.agua, 14);
    m.agua(0, 0.7, 40, 7, 24);
    m.ponte(-11, 36, 11, 36, 4.4, 4, clara, 2);
  },

  // A primeira Minas Tirith, que Finrod ergueu na ilha de Tol Sirion para guardar o passo:
  // ilha verde de margens íngremes, uma ponte e a torre de vigia muito alta.
  'minas-tirith-sirion'(m) {
    m.base(48, COR.agua, 0.4, 28);
    m.rochedo(0, -10, 0, 35, 19, '#a39c88', 0.86, 13);
    m.cilindro(0, 6, 0, 32, 30, 5.4, '#86a65a', 22);
    m.muro(24, 11, 8, 2.4, branco, { lados: 16 });
    emCirculo(8, 24, (x, z) => m.torre(x, 9, z, 2.8, 15, branco, '#c8b46a'), 22.5);
    m.arco(0, 11, 24, 5, 8, branco, 0);
    // Ponte até a margem.
    m.ponte(0, 25, 0, 48, 8.4, 5, marfim, 3);
    for (const s of [1, -1]) m.torre(4.4 * s, 0, 46, 1.8, 13, branco, '#c8b46a');
    // Torre de guarda em três corpos, com galerias.
    m.cilindro(0, 11, 0, 13, 12, 5, marfim, 16);
    m.cilindro(0, 16, 0, 7.6, 6.4, 26, branco, 12);
    m.cilindro(0, 42, 0, 8.4, 8.4, 1.6, marfim, 16);
    m.ameias(0, 43.6, 0, 7.8, branco, 12, 1.2);
    m.cilindro(0, 43.6, 0, 5.4, 4.6, 24, branco, 12);
    m.cilindro(0, 67.6, 0, 6.4, 6.4, 1.4, marfim, 16);
    emCirculo(8, 4.4, (x, z) => m.cilindro(x, 69, z, 0.6, 0.6, 7, branco, 6));
    m.luz(0, 72, 0, 2, '#fff0b8');
    m.cone(0, 76, 0, 6, 14, '#c8b46a', 12);
    for (let i = 0; i < 9; i++) m.janela(0, 21 + i * 5, 0, i < 4 ? 7.2 : 5.1, 90 + i * 40, 1.2);
    for (const [x, z, g] of [[-15, 6, 70], [15, 6, -70], [-11, -15, 30], [12, -14, -30]]) m.casa(x, 11.4, z, 9, 4.4, 5, branco, '#c8b46a', g);
    emCirculo(11, 28, (x, z, g) => {
      if (Math.abs(g - 90) > 20) m.arvore(x, 11, z, 7 + m.sorteio() * 3, m.sorteio() < 0.5 ? verde : '#9db35d');
    }, 8);
  },

  // Belegost, a Grande Fortaleza: bastiões talhados na própria montanha, em degraus, com
  // guardiões de machado aos lados do portão de bronze.
  belegost(m) {
    const pedra = '#97a0a6';
    const clara = '#b7bdbe';
    const bronze = '#a9793f';
    m.base(46, terra, 0.6, 20);
    picoNevado(m, 0, -28, -30, 56, 134, '#8b8a86', -12);
    // Três andares de muralha, cada um recuado do outro.
    [[42, 0, 20, 12], [31, 20, 17, 5], [20, 37, 14, -2]].forEach(([l, y, h, z], i) => {
      m.caixa(0, y - 3, z - 8, l * 2, h + 3, 20, i % 2 ? clara : pedra);
      m.caixa(0, y + h, z - 8, l * 2 + 2, 2, 21.6, clara);
      const n = 12 - i * 2;
      for (let k = 0; k < n; k++) m.caixa(((k + 0.5) / n - 0.5) * l * 2, y + h + 2, z + 1.6, l / n, 2.4, 2, pedra);
      for (const s of [1, -1]) {
        m.cilindro(l * s, y - (i ? 3 : 30), z, 6.6 - i, 5.6 - i, h + (i ? 12 : 39), clara, 8);
        m.cilindro(l * s, y + h + 9, z, 7 - i, 7 - i, 2.4, pedra, 8);
        m.cone(l * s, y + h + 11.4, z, 6 - i, 6, bronze, 8);
      }
      if (i) for (let k = -2; k <= 2; k++) m.brilho(k * (l / 3.2), y + 6, z + 2.1, 1.6, 5, 0.4, '#ffb860');
    });
    // Portão de bronze.
    m.caixa(0, 0, 13, 20, 19, 3, clara);
    m.caixa(0, 0, 14.8, 11, 14.6, 0.8, bronze);
    m.caixa(0, 0, 15.3, 0.5, 14.6, 0.5, madeiraEscura);
    for (const s of [1, -1]) for (const y of [3, 7.4, 11.8]) m.caixa(2.8 * s, y, 15.3, 4, 0.8, 0.4, ouro);
    m.telhado(0, 19, 13, 4, 6, 22, clara, 90);
    // Guardiões anões, de barba comprida e machado.
    for (const s of [1, -1]) {
      const x = 19 * s;
      m.caixa(x, 0, 18, 8, 4, 8, pedra);
      m.caixa(x, 4, 18, 6.4, 9, 5, clara);
      m.cupula(x, 15.4, 18, 2.9, bronze, 1.1);
      m.cilindro(x, 12.6, 18, 2.6, 2.6, 3, clara, 10);
      m.pecas.push([new THREE.ConeGeometry(2.4, 7.4, m.voltas(6)).rotateX(Math.PI).translate(x, 10, 20.4), '#cfd2cf']);
      m.cilindro(x + 4.4 * s, 4, 20, 0.5, 0.5, 14, madeiraEscura, 6);
      m.caixa(x + 4.4 * s, 14, 20, 5, 3.6, 0.7, prata);
      m.luz(10.6 * s, 14, 17, 1.2, '#ffb04a');
    }
    m.caixa(0, 0, 17, 18, 1.8, 5, clara);
    m.caixa(0, 0, 31, 13, 1.1, 29, clara);
  },

  // Nogrod, a Morada Oca: a boca da montanha aberta em uma caverna de colunas, com as
  // forjas dos ferreiros (como Telchar) acesas lá dentro e as chaminés na encosta.
  nogrod(m) {
    const pedra = '#8a7768';
    const clara = '#b39e86';
    m.base(46, '#97805d', 0.6, 20);
    // Montanha partida em dois lados e um teto, para a caverna ficar aberta de verdade.
    for (const s of [1, -1]) {
      m.rochedo(38 * s, -24, -10, 15, 66, pedra, 0.6, 10);
      m.rochedo(35 * s, -24, -31, 18, 84, '#7d6b5e', 0.5, 10);
      m.caixa(22 * s, 0, -15, 3, 28, 34, '#4a372d');
    }
    m.rochedo(0, 27, -20, 32, 49, pedra, 0.2, 11, 4);
    m.caixa(0, 0, -30, 44, 38, 6, '#33241d');
    m.caixa(0, 0, -12, 42, 1.6, 40, '#6a5546');
    // Arco facetado na entrada.
    const giros = [-60, -30, 0, 30, 60];
    for (const g of giros) {
      const pedaco = new THREE.BoxGeometry(12.4, 6, 8).translate(0, 21, 0).rotateZ(-g * GRAU).translate(0, 15, 6);
      m.pecas.push([pedaco, clara]);
    }
    for (const s of [1, -1]) {
      m.caixa(21 * s, 0, 6, 6.4, 23, 8, clara);
      m.caixa(21 * s, 0, 6, 8.4, 4, 10, pedra);
      // Colunas do salão, uma atrás da outra.
      for (const z of [-4, -13, -22]) {
        m.cilindro(12.4 * s, 1.6, z, 2, 1.7, 30, clara, 8);
        m.caixa(12.4 * s, 1.6, z, 5, 2, 5, pedra);
        m.caixa(12.4 * s, 29, z, 5, 3, 5, pedra);
      }
      m.luz(15 * s, 12, 8, 1.2, '#ffb04a');
      // Chaminés das forjas.
      m.cilindro(24 * s, 30, -13, 3.6, 2.6, 36, '#6b5a50', 8);
      m.cilindro(24 * s, 66, -13, 3.2, 3.2, 2, clara, 8);
      m.luz(24 * s, 68.6, -13, 1.6, '#ff8a3c');
    }
    // Forja, bigorna e martelo.
    m.brilho(0, 1.6, -26.6, 15, 13, 0.6, '#ff7a2a');
    m.brilho(0, 1.8, -20, 3, 0.4, 14, '#ffb54a');
    m.caixa(0, 0, 16, 12, 3, 9, clara);
    m.caixa(0, 3, 16, 4, 3.4, 3.4, cinzaEscuro);
    m.caixa(0, 6.4, 16, 10, 2.6, 4.4, cinzaEscuro);
    m.cone(6.6, 6.6, 16, 1.5, 2.2, cinzaEscuro, 6);
    m.cilindro(-1, 9, 16, 0.5, 0.5, 10, madeiraEscura, 6);
    m.caixa(-1, 17, 16, 5.4, 3, 3, prata);
    m.caixa(0, 0, 33, 11, 1.1, 25, clara);
    // Carroças de minério e lingotes.
    for (const s of [1, -1]) {
      m.caixa(25 * s, 1.4, 27, 7, 3, 4.4, madeira, 20 * s);
      for (const d of [-2, 2]) m.cilindro(25 * s + d, 0, 27, 1.3, 1.3, 1.4, madeiraEscura, 8);
      m.cupula(25 * s, 4.2, 27, 2.6, '#6f6a64', 0.7);
    }
  },

  'cidade-humana'(m) {
    m.base(46, relva, 0.6);
    m.muro(40, 0, 9, 2.2, marfim, { lados: 20 });
    emCirculo(8, 40, (x, z) => m.torre(x, 0, z, 3, 14, marfim, ardosia), 22.5);
    m.arco(0, 0, 40, 6, 9, marfim, 0);
    m.casario(18, 36, 1, 22, 6.4, [branco, marfim, '#d9ccb0'], [ardosia, telha, azul], { torres: 0.12 });
    m.casa(0, 1, 0, 18, 13, 11, branco, ardosia, 0);
    m.torre(-8, 1, -7, 4, 32, branco, ardosia);
    m.torre(9, 1, -6, 3, 22, branco, ardosia);
  },

  'cidade-elfica'(m) {
    m.base(46, '#97a65c', 0.6);
    m.cilindro(0, -6, 0, 36, 34, 10, marfim, 20);
    m.casario(17, 32, 4, 15, 7, [branco, marfim], [azulClaro, prata, '#7fa08f'], { torres: 0.45 });
    m.cilindro(0, 4, 0, 14, 13, 5, branco, 14);
    m.cupula(0, 18, 0, 8.6, azulClaro, 0.9);
    m.cilindro(0, 9, 0, 9, 8.6, 9, branco, 12);
    m.cone(0, 25, 0, 1, 9, ouro, 6);
    m.torre(-15, 4, -10, 3.4, 36, branco, azulClaro);
    m.torre(14, 4, -12, 2.8, 27, branco, azulClaro);
    emCirculo(12, 40, (x, z) => m.arvore(x, 0, z, 10 + m.sorteio() * 4, m.sorteio() < 0.3 ? folhaOuro : verde), 8);
  },

  'porto-elfico'(m) {
    MODELOS['cidade-elfica'](m);
    m.caixa(0, -4, 44, 58, 6, 5, marfim);
    m.navio(-14, 54, 10, 200, branco, '#eceade');
    m.navio(14, 56, 9, 170, branco, '#eceade');
  },

  'porto-humano'(m) {
    MODELOS['cidade-humana'](m);
    m.caixa(0, -4, 48, 66, 6, 5, cinza);
    for (const x of [-22, 0, 22]) m.caixa(x, -1, 55, 3, 2.4, 14, madeira);
    m.navio(-11, 57, 10, 85, marfim);
    m.navio(11, 58, 10, 95, '#c9a26a');
    m.torre(36, 0, 46, 3.4, 27, marfim);
    m.luz(36, 31, 46, 1.6, '#ffd77c');
  },

  fortaleza(m) {
    m.base(42, relva, 0.6);
    m.rochedo(0, -12, 0, 36, 24, rocha, 0.8, 11);
    m.muro(25, 11, 9, 2.6, cinza, { lados: 12 });
    emCirculo(6, 25, (x, z) => m.torre(x, 11, z, 3.6, 16, cinza));
    m.arco(0, 11, 25, 5, 8, cinza, 0);
    m.caixa(0, 11, 0, 17, 18, 15, cinza);
    m.ameias(0, 29, 0, 8.4, cinza, 10, 2);
    m.torre(0, 11, -4, 5, 33, cinza);
    m.casa(13, 12, 9, 9, 6, 6, marfim, ardosia, 40);
  },

  'fortaleza-sombria'(m) {
    m.base(46, '#544a43', 0.6);
    m.rochedo(0, -16, 0, 40, 32, rochaEscura, 0.74, 11);
    m.muro(26, 14, 11, 3, negroClaro, { lados: 12 });
    emCirculo(6, 26, (x, z) => m.torre(x, 14, z, 3.6, 19, negroClaro, negro));
    m.arco(0, 14, 26, 6, 9, negro, 0, '#7b2411');
    m.cilindro(0, 14, 0, 11, 7, 38, negro, 7);
    emCirculo(5, 6, (x, z) => m.cone(x, 52, z, 2, 13, negro, 5));
    emCirculo(5, 9, (x, z, g) => m.brilho(x, 30, z, 1.2, 3.2, 1.4, '#e0632a', g), 20);
  },

  // Portão anão cavado na encosta, com pilares e guardas de pedra.
  'salao-anao'(m) {
    m.base(42, terra, 0.6);
    m.rochedo(0, -28, -22, 52, 90, rocha, 0.36, 10);
    m.caixa(0, -4, 10, 46, 34, 14, '#8a8378');
    m.arco(0, 0, 17, 11, 19, cinza, 0, '#4a2f1b');
    for (const s of [1, -1]) {
      for (const x of [10, 19]) {
        m.cilindro(x * s, 0, 19, 2.4, 2, 24, cinza, 6);
        m.caixa(x * s, 23, 19, 6, 3, 6, cinza);
      }
      m.luz(6.6 * s, 11, 21, 1.2, '#ffb04a');
    }
    m.caixa(0, 26, 17, 48, 4, 8, cinza);
    m.telhado(0, 30, 17, 8, 8, 48, cinza, 90);
    for (let i = 0; i < 6; i++) m.caixa(0, -i * 1.4, 23 + i * 2.4, 18 + i * 3, 1.8, 2.8, cinza);
  },

  /* Aman */

  // Cidade dos Valar: telhados de ouro, portas de bronze, muitos sinos e o portão dourado a oeste.
  valmar(m) {
    const bronze = '#8a5a2b';
    m.base(62, '#c9c39a', 0.6, 28);
    m.muro(56, 0, 9, 2.4, branco, { lados: 34, de: 189, ate: 531, ameias: false });
    emCirculo(9, 56, (x, z, g, i) => i && m.torre(x, 0, z, 2.6, 13, branco, ouro), 180);
    // Portão dourado, virado para as Duas Árvores.
    for (const z of [-9, 9]) campanario(m, -55, 0, z, 4, 22, ouro);
    m.arco(-55, 0, 0, 8, 13, ouro, 90, bronze);
    m.caixa(-55, 16, 0, 5, 2.4, 14, ouro);
    m.caixa(-28, 0.5, 0, 48, 0.5, 6, '#e9e2cb');
    m.casario(40, 53, 0.6, 26, 7, [branco, marfim], [ouro, '#d8a531', '#edc75d'], { torres: 0.2, de: 194, ate: 526 });
    m.cilindro(0, 0, 0, 38, 37, 5, marfim, 30);
    m.muro(36.6, 5, 1.8, 1, branco, { lados: 30, ameias: false, de: 188, ate: 532 });
    for (let i = 0; i < 5; i++) m.caixa(-37.5 - i * 1.5, 4 - i, 0, 2, 1.4, 9, branco);
    // Mansões dos Valar em volta da praça, com cúpulas de ouro.
    emCirculo(7, 27, (x, z, g, i) => {
      const r = 5.4 + (i % 3) * 0.9;
      m.cilindro(x, 5, z, r, r, 8 + (i % 2) * 2, branco, 14);
      emCirculo(8, r + 1, (a, b) => m.cilindro(x + a, 5, z + b, 0.55, 0.5, 7, marfim, 6));
      m.cilindro(x, 12, z, r + 1.7, r + 1.7, 1, branco, 14);
      m.cupula(x, 13 + (i % 2) * 2, z, r, ouro, 0.85);
      const p = Math.hypot(x, z);
      m.caixa(x - (x / p) * r, 5, z - (z / p) * r, 0.7, 4.6, 2.6, bronze, g);
    }, 25.7);
    // Grande salão no centro.
    m.cilindro(0, 5, 0, 13, 12.4, 4, branco, 22);
    m.cilindro(0, 9, 0, 9, 9, 13, branco, 20);
    emCirculo(14, 10.8, (x, z) => m.cilindro(x, 9, z, 0.7, 0.6, 11, marfim, 7));
    m.cilindro(0, 20, 0, 12.2, 12.2, 1.6, branco, 22);
    m.cupula(0, 21.6, 0, 10.4, ouro, 0.9);
    m.cone(0, 30.5, 0, 1, 9, ouro, 7);
    for (const [x, z, h] of [[-15, -14, 34], [15, -14, 40], [16, 15, 30], [-15, 15, 27]]) campanario(m, x, 5, z, 3, h, ouro);
    emCirculo(12, 46.5, (x, z) => m.arvore(x, 0.6, z, 7 + m.sorteio() * 3, '#8a9a45'), 9);
  },

  // Colina verde das Duas Árvores, dentro do Anel do Julgamento, com os catorze tronos dos Valar.
  ezellohar(m, { ruina }) {
    const relvado = ruina ? '#4b4741' : '#5f9a45';
    m.base(52, ruina ? '#8b8468' : '#8aa552', 0.6, 28);
    m.muro(47, 0.4, 1.2, 5, '#d9d3c4', { lados: 40, ameias: false });
    emCirculo(14, 45, (x, z, g, i) => {
      const alto = i === 0 || i === 1 ? 13 : 9.5; // Manwë e Varda, a leste
      const [c, s] = [Math.cos(g * GRAU), Math.sin(g * GRAU)];
      m.caixa(x, 0.6, z, 5.4, 1.6, 6, '#c8c1b1', g);
      m.caixa(x, 2.2, z, 3.4, 2.4, 4, branco, g);
      m.caixa(x + c * 1.7, 2.2, z + s * 1.7, 1, alto, 4.4, branco, g);
      for (const l of [1, -1]) m.caixa(x - s * 2 * l, 2.2, z + c * 2 * l, 3.2, 4, 0.7, marfim, g);
      m.cone(x + c * 1.7, 2.2 + alto, z + s * 1.7, 1.1, 2.4, ouro, 4);
    }, -12.8);
    const colina = new THREE.SphereGeometry(31, m.voltas(16), 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.37, 1);
    m.pecas.push([colina.translate(0, 0, 0), relvado]);
    if (ruina) {
      arvoreSagrada(m, -15, 8.6, 0, 60, '#3a3633', null, null, -1);
      arvoreSagrada(m, 15, 8.6, 1, 54, '#443c33', null, null, 1);
      return;
    }
    arvoreSagrada(m, -16, 8.6, 0, 64, '#c4c8c6', ['#5d8570', '#dfe7e4', '#6f9580'], '#f4f8ff', -1.1);
    arvoreSagrada(m, 16, 8.6, 1, 57, '#b0873f', ['#b9bf4a', '#ecc447', '#a3b244'], '#ffd44a', 1.1);
    // Poços de Varda, onde se guarda o orvalho das Árvores.
    for (const [x, z, cor] of [[-19, 31, '#eef4ff'], [19, 31, '#ffdf7a']]) {
      m.cilindro(x, 0, z, 5, 5, 3.4, '#ddd7c8', 16);
      m.luzes.push([new THREE.CylinderGeometry(4, 4, 0.4, 20).translate(x, 3.5, z), cor]);
    }
    for (let i = 0; i < 22; i++) {
      const [g, r] = [i * 137.5 * GRAU, 32 + ((i * 7) % 9)];
      m.cone(Math.cos(g) * r, 0.5, Math.sin(g) * r, 0.8, 1.4, ['#f3f0e2', '#eccb55', '#d9e2ea'][i % 3], 5);
    }
  },

  // Salões de Manwë e Varda: cúpulas azuis sobre a neve, coroadas de estrelas.
  ilmarin(m) {
    const neve = '#eef2f6';
    const [safira, safiraClara] = ['#4f78b8', '#88abd8'];
    m.raio = 34;
    m.rochedo(0, -110, 0, 50, 114, neve, 0.68, 16);
    m.cilindro(0, -6, 0, 31, 30, 8.6, '#dfe6ee', 26);
    m.muro(29.4, 2.6, 1.6, 1, branco, { lados: 30, ameias: false });
    for (let i = 0; i < 8; i++) m.caixa(0, 1.6 - i * 2.2, 30 + i * 2, 9 - i * 0.3, 3, 2.6, branco);
    m.cilindro(0, 2.6, 0, 19, 18.4, 5, branco, 24);
    emCirculo(20, 17, (x, z) => m.cilindro(x, 7.6, z, 0.75, 0.65, 11, branco, 7));
    m.cilindro(0, 7.6, 0, 13.4, 13.4, 15, '#e6ebf2', 22);
    m.cilindro(0, 18.6, 0, 18.6, 18.6, 1.6, branco, 24);
    m.cilindro(0, 20.2, 0, 14.2, 14.2, 4, branco, 22);
    m.cupula(0, 24.2, 0, 13.8, safira, 0.95);
    emCirculo(10, 14, (x, z) => m.caixa(x * 0.99, 20.4, z * 0.99, 1, 3.4, 1, prata));
    m.cilindro(0, 36.6, 0, 2.4, 2, 5, branco, 10);
    m.cupula(0, 41.6, 0, 2.6, safiraClara, 1);
    m.cone(0, 43.8, 0, 0.6, 9, prata, 6);
    m.luz(0, 53.4, 0, 1.3, '#ffffff');
    // Seis salões menores, também em cúpula, e duas torres de vigia para o leste e o oeste.
    emCirculo(6, 24.5, (x, z) => {
      m.cilindro(x, 2.6, z, 4.6, 4.4, 9, branco, 14);
      m.cilindro(x, 11.6, z, 5.2, 5.2, 0.9, branco, 14);
      m.cupula(x, 12.5, z, 4.6, safiraClara, 1);
      m.cone(x, 16.8, z, 0.4, 4, prata, 5);
    }, 30);
    for (const s of [1, -1]) {
      m.cilindro(23.5 * s, 2.6, 0, 3, 2.3, 34, branco, 12);
      m.cilindro(23.5 * s, 36.6, 0, 3.4, 3.4, 1, branco, 12);
      emCirculo(5, 2.5, (a, b) => m.cilindro(23.5 * s + a, 37.6, b, 0.35, 0.35, 4, branco, 5));
      m.cupula(23.5 * s, 41.6, 0, 3.3, safira, 1.2);
    }
    // As estrelas de Varda.
    emCirculo(9, 21, (x, z, g, i) => m.luz(x, 49 + Math.sin(i * 2.3) * 5, z, 0.7, i % 3 ? '#ffffff' : '#cfe2ff'), 12);
  },

  // Cidade branca no alto da colina verde de Túna, com escadas de cristal e a Mindon Eldaliéva.
  tirion(m) {
    m.base(64, '#7fa050', 0.6, 28);
    dique(m, 0, 0, 0, 60, 19, '#6f9a4a', 19);
    const cristal = '#dcebf3';
    m.cilindro(0, 12, 0, 40, 39, 8, '#e6dfcf', 30);
    m.muro(38.6, 18, 7, 2, branco, { lados: 34, de: 71, ate: 418 });
    emCirculo(9, 38.6, (x, z) => m.torre(x, 18, z, 2.4, 12, branco, prata), 95);
    for (const [g, n] of [[64, 13], [215, 13]]) {
      const [c, s] = [Math.cos(g * GRAU), Math.sin(g * GRAU)];
      for (let i = 0; i < n; i++) m.caixa(c * (41 + i * 1.75), 18 - i * 1.5, s * (41 + i * 1.75), 2.6, 2.4, 9, cristal, g);
      m.arco(c * 38.6, 18, s * 38.6, 7, 10, branco, g + 90, '#8fa9bd');
    }
    m.casario(28, 36.5, 20, 22, 6, [branco, marfim, '#f8f5ec'], [prata, '#c9d3da', azulClaro], { torres: 0.3 });
    m.cilindro(0, 18, 0, 26.5, 26, 9, branco, 26);
    m.muro(25.4, 27, 1.8, 0.9, branco, { lados: 26 });
    m.casario(16, 24, 27, 13, 6, [branco, '#f8f5ec'], [prata, azulClaro], { torres: 0.45, de: 118, ate: 422 });
    // Grande praça, com a casa de Finwë e Galathilion, a árvore branca.
    m.cilindro(0, 26, 6, 13.5, 13, 5, '#eee9dc', 22);
    m.casa(-9, 31, 7, 13, 7, 7, branco, prata, 78);
    m.torre(-10.5, 31, 15, 1.7, 13, branco, prata);
    m.cilindro(5.5, 31, 13, 3, 3, 0.8, prata, 14);
    m.cilindro(5.5, 31, 13, 0.7, 0.45, 7, '#e9e8e2', 7);
    for (const [a, b, c, r] of [[0, 9.5, 0, 3.4], [2, 7.6, 1, 2.4], [-2, 7.8, -0.8, 2.4]]) m.pecas.push([m.copa(r).translate(5.5 + a, 31 + b, 13 + c), '#f1f4f0']);
    // Mindon Eldaliéva, a torre mais alta, com a lâmpada de prata.
    m.cilindro(0, 30, -5, 6.4, 5.4, 9, branco, 18);
    m.cilindro(0, 39, -5, 4.3, 3, 44, '#fbf9f2', 18);
    for (const y of [52, 66]) m.cilindro(0, y, -5, 4.3, 4.3, 0.9, prata, 18);
    m.cilindro(0, 83, -5, 5, 5, 1.4, branco, 18);
    emCirculo(6, 3.6, (x, z) => m.cilindro(x, 84.4, z - 5, 0.4, 0.4, 6.4, prata, 5));
    m.luz(0, 87.6, -5, 2.5, '#f2f8ff');
    m.cilindro(0, 90.8, -5, 4.6, 4.6, 0.9, prata, 16);
    m.cone(0, 91.7, -5, 4.4, 12, prata, 14);
    for (let i = 0; i < 6; i++) m.janela(0, 45 + i * 6, -5, 4 - i * 0.15, 90 + i * 60, 1.1);
    emCirculo(13, 55, (x, z) => m.arvore(x, 2, z, 8 + m.sorteio() * 3, '#5b8a43'), 4);
  },

  // Porto dos Cisnes: enseada de rocha fechada por um arco natural, com casas de pérola. O mar fica em +z.
  alqualonde(m) {
    const [perola, rosada, esverdeada] = ['#f6f1ec', '#ecdcd9', '#d6e2dd'];
    const pedra = '#a79c8d';
    m.base(62, '#cbc2ad', 0.6, 28);
    m.cilindro(0, 0.2, 21, 37, 37, 0.8, COR.agua, 30);
    m.agua(0, 0.5, 52, 46, 26);
    const boca = new THREE.CylinderGeometry(62.3, 69.8, 41, 16, 1, false, -0.42, 0.84);
    m.pecas.push([boca.translate(0, -19.4, 0), COR.agua]);
    // Braços de rocha em volta da enseada e o arco sobre a entrada.
    for (const [g, r, a, h] of [[4, 53, 10, 17], [21, 55, 10, 21], [38, 56, 10, 24], [54, 57, 9, 27], [126, 57, 9, 28], [142, 56, 10, 23], [159, 55, 10, 20], [176, 53, 10, 16]]) {
      m.rochedo(Math.cos(g * GRAU) * r, -8, Math.sin(g * GRAU) * r, a, h + 8, pedra, 0.62, 9);
    }
    const arco = new THREE.TorusGeometry(26, 6, m.voltas(7), 22, Math.PI);
    const p = arco.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const d = 1 + (acaso(Math.round(p.getX(i) * 4) + Math.round(p.getY(i) * 4) * 31 + Math.round(p.getZ(i) * 4) * 57, 5) - 0.5) * 0.09;
      p.setXYZ(i, p.getX(i) * d, p.getY(i) * d * 1.02, p.getZ(i) * d * 1.3);
    }
    m.pecas.push([facetar(arco).translate(0, 4, 50), pedra]);
    // Cais iluminado por muitas lâmpadas.
    m.muro(38, 0, 2.8, 5, perola, { z: 21, de: 176, ate: 364, lados: 34, ameias: false });
    for (let i = 0; i <= 14; i++) {
      const g = (180 + (i / 14) * 180) * GRAU;
      const [x, z] = [Math.cos(g) * 36.4, 21 + Math.sin(g) * 36.4];
      m.cilindro(x, 2.8, z, 0.3, 0.25, 4, prata, 5);
      m.luz(x, 7.4, z, 0.75, '#ffe9b0');
    }
    for (const [x, l] of [[-15, 15], [0, 19], [15, 15]]) m.caixa(x, 0, -14 + l / 2 + (x ? 4 : 0), 3, 2.4, l, perola);
    // Casas em patamares ao fundo.
    m.casario(41, 52, 0.6, 13, 6, [perola, rosada, esverdeada], ['#e8dfe6', '#cfe0de', '#efe3d0'], { de: 196, ate: 344, z: 8 });
    m.muro(56.5, 0, 9, 2.2, perola, { de: 186, ate: 354, lados: 34, ameias: false });
    emCirculo(6, 1, (x, z, g, i) => {
      const a = (196 + i * 29.6) * GRAU;
      m.torre(Math.cos(a) * 56.5, 0, Math.sin(a) * 56.5, 2.5, 14, perola, i % 2 ? '#cfe0de' : '#e8dfe6');
    });
    // Mansões de Olwë.
    m.cilindro(0, 0, -36, 17, 16, 6, perola, 22);
    m.cilindro(0, 6, -36, 9, 9, 11, perola, 18);
    emCirculo(12, 10.6, (x, z) => m.cilindro(x, 6, z - 36, 0.6, 0.55, 9, rosada, 6));
    m.cilindro(0, 15, -36, 11.8, 11.8, 1.3, perola, 20);
    m.cupula(0, 16.3, -36, 9.6, '#e9dfe8', 1);
    m.luz(0, 27, -36, 1.4, '#ffffff');
    for (const [x, h, cor] of [[-13, 32, '#cfe0de'], [13, 25, '#f0dcd8']]) {
      m.cilindro(x, 0, -38, 3, 2.2, h, perola, 14);
      m.pecas.push([new THREE.SphereGeometry(3.3, m.voltas(9), 9).scale(1, 1.25, 1).translate(x, h + 3, -38), cor]);
    }
    navioCisne(m, -7.5, 0.6, 1, 8.5, 90);
    navioCisne(m, 8, 0.6, 3, 8.5, 90);
    navioCisne(m, 23, 0.6, 14, 7.5, 110);
    navioCisne(m, -23, 0.6, 15, 7.5, 65);
    navioCisne(m, 1, 0.6, 32, 10, 90);
  },

  // Cidade branca de Tol Eressëa: cais com lâmpadas e a torre que se avista do mar. O mar fica em +z.
  avallone(m) {
    m.base(54, '#a5b36d', 0.6, 26);
    // Três terraços abertos em leque para o porto.
    [[44, 5], [32, 11], [20, 18]].forEach(([r, h], i) => {
      m.cilindro(0, -2, -10, r, r - 0.8, h + 2, i % 2 ? '#f3eee2' : '#e4dccb', 30);
      m.muro(r - 1.4, h, 1.6, 1, branco, { z: -10, lados: 32, ameias: false });
      if (i < 2) m.casario(r - 10.5, r - 2, h, 21 - i * 6, 6, [branco, '#f8f5ec'], ['#b9c9d6', prata, '#a7bccb'], { z: -10, torres: 0.25, de: 100, ate: 440 });
    });
    for (let i = 0; i < 15; i++) m.caixa(0, 17 - i * 1.15, 9.5 + i * 1.75, 8, 2, 2.4, branco);
    // A Torre de Avallónë, onde fica a Pedra-mestra.
    m.cilindro(0, 18, -10, 10, 9, 6, branco, 20);
    emCirculo(8, 9.5, (x, z) => m.cone(x, 18, z - 10, 1.6, 13, branco, 6), 22);
    m.cilindro(0, 24, -10, 6.4, 4, 44, '#fbf9f2', 20);
    m.cilindro(0, 68, -10, 5.6, 5.6, 1.6, branco, 20);
    m.ameias(0, 69.6, -10, 5, branco, 10, 1);
    m.cilindro(0, 69, -10, 3.4, 2.6, 18, '#fbf9f2', 16);
    m.cilindro(0, 87, -10, 3.7, 3.7, 1, branco, 14);
    emCirculo(6, 2.6, (x, z) => m.cilindro(x, 88, z - 10, 0.35, 0.35, 5, branco, 5));
    m.luz(0, 90.4, -10, 1.9, '#e2f0ff');
    m.cone(0, 93, -10, 3.7, 13, '#b9c9d6', 14);
    for (let i = 0; i < 8; i++) m.janela(0, 28 + i * 5, -10, 5.9 - i * 0.28, 90 + i * 75, 1.2);
    // Porto: dois molhes curvos e cais, todos com lâmpadas.
    m.caixa(0, -14, 41, 72, 16.6, 6, marfim);
    for (const s of [1, -1]) {
      m.muro(24, -14, 16.6, 4.4, marfim, { x: 14 * s, z: 47, de: s > 0 ? 0 : 98, ate: s > 0 ? 82 : 180, lados: 34, ameias: false });
      for (let i = 0; i < 5; i++) {
        const g = (s > 0 ? 8 + i * 17 : 172 - i * 17) * GRAU;
        const [x, z] = [14 * s + Math.cos(g) * 24, 47 + Math.sin(g) * 24];
        m.cilindro(x, 2.6, z, 0.3, 0.25, 4.4, prata, 5);
        m.luz(x, 7.6, z, 0.8, '#fff0c0');
      }
      m.navio(13 * s, 55, 9, 90 + 14 * s, branco, '#f4f1ea');
    }
    m.navio(0, 58, 10, 90, branco, '#f4f1ea');
    for (let i = 0; i < 9; i++) {
      const x = -32 + i * 8;
      m.cilindro(x, 2.6, 42.4, 0.3, 0.25, 4.4, prata, 5);
      m.luz(x, 7.6, 42.4, 0.8, '#fff0c0');
    }
    for (const [x, z] of [[-42, 20], [42, 20], [-49, 4], [49, 4], [-47, -20], [47, -20], [-30, -42], [30, -42]]) m.arvore(x, 0.6, z, 10, '#7f9d57');
  },

  // Salões da Espera: cavernas na penha diante do mar de fora, com colunas de azeviche. A entrada fica em +z.
  mandos(m) {
    const penha = '#6d6872';
    const azeviche = '#201f25';
    m.base(56, '#8b8678', 0.6, 24);
    m.rochedo(0, -10, -28, 46, 62, penha, 0.55, 14, -3);
    m.rochedo(-34, -8, -18, 21, 36, '#645f69', 0.6, 11, 0);
    m.rochedo(35, -8, -20, 22, 41, '#645f69', 0.55, 11, 0);
    // Fachada talhada, com três pórticos que se afundam na rocha.
    m.caixa(0, 0, -3, 46, 34, 5, '#57535d');
    m.caixa(0, 34, -2.6, 50, 2.6, 7, '#47444c');
    m.telhado(0, 36.6, -2.6, 50, 9, 7, '#57535d', 0);
    for (const [x, l, h] of [[0, 13, 26], [-15.5, 7.5, 19], [15.5, 7.5, 19]]) {
      m.arco(x, 0, 0.6, l, h, '#4b4851', 0, '#0c0b0f');
      m.arco(x, 0, 1.7, l * 0.74, h * 0.86, '#38353d', 0, '#08070a');
    }
    for (const x of [-22, -9.6, 9.6, 22]) {
      m.cilindro(x, 0, 6, 2.2, 1.8, 30, azeviche, 12);
      m.caixa(x, 0, 6, 5.4, 2.4, 5.4, azeviche);
      m.caixa(x, 29.6, 6, 5, 2.4, 5, azeviche);
    }
    m.caixa(0, 32, 5, 50, 3.4, 7.4, '#47444c');
    for (let i = 0; i < 5; i++) m.caixa(0, 0, 11 + i * 2.6, 48 - i * 2, 4 - i * 0.75, 2.8, '#7a7580');
    // Um só vaso de luz pálida, no limiar.
    m.cilindro(0, 3.6, 10, 1.3, 2.2, 3.4, prata, 10);
    m.luz(0, 7.8, 10, 1.5, '#dfe9ff');
    // Avenida até o mar, com vultos de pedra.
    m.caixa(0, 0.4, 36, 10, 0.5, 32, '#9b96a0');
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        const z = 26 + i * 7.4;
        m.caixa(9 * s, 0, z, 3.4, 2.4, 3.4, '#57535d');
        m.cone(9 * s, 2.4, z, 1.7, 7.6, '#77727e', 7);
        m.pecas.push([new THREE.IcosahedronGeometry(1.05, 1).translate(9 * s, 9.6, z), '#77727e']);
      }
    }
    for (const [x, z, h] of [[-36, 20, 13], [-28, 33, 11], [36, 18, 14], [30, 32, 10], [-45, 6, 10], [46, 4, 11]]) m.arvore(x, 0, z, h, '#3f4d45', true);
  },

  // Casa de Nienna: basalto cinzento à beira do mundo, com as janelas voltadas para fora, em +z.
  nienna(m) {
    const [basalto, claro] = ['#6b6f78', '#868b93'];
    m.base(42, '#8f947f', 0.6, 22);
    m.rochedo(-18, -16, 2, 17, 27, '#7d7b7c', 0.75, 10, 14);
    m.rochedo(17, -16, 0, 18, 26, '#7d7b7c', 0.75, 10, 14);
    m.cilindro(0, 0, -3, 27, 25, 9, '#77767a', 18);
    // Salão comprido e alto, com feixes de colunas entre janelas estreitas.
    m.caixa(0, 8, -4, 40, 21, 14, basalto);
    m.telhado(0, 29, -4, 43, 14, 18, '#4c525c', 0);
    for (let i = 0; i <= 6; i++) {
      const x = -19.5 + i * 6.5;
      for (const s of [1, -1]) {
        m.cilindro(x, 6, -4 + s * 7.6, 1.2, 1, 25, claro, 6);
        m.cone(x, 31, -4 + s * 7.6, 1.2, 5, claro, 6);
        if (i < 6) m.brilho(x + 3.25, 12, -4 + s * 7.1, 2, 12, 0.5, '#cfdcea');
      }
    }
    m.torre(-23, 6, -5, 3.6, 36, basalto, '#4c525c');
    m.casa(24, 8, -5, 11, 12, 11, basalto, '#4c525c', 90);
    // A fonte das lágrimas, que desce em fio pela rocha.
    m.cilindro(0, 8.6, 11, 5.4, 5.4, 1.8, claro, 16);
    m.cilindro(0, 10.4, 11, 4.6, 4.6, 0.3, COR.agua, 16);
    m.cone(0, 9, 11, 1.1, 8, claro, 8);
    for (let i = 0; i < 4; i++) m.caixa(0, 6.6 - i * 2.2, 17.6 + i * 2.6, 3.4, 2.4, 2.8, i % 2 ? COR.espuma : COR.agua);
    m.agua(0, 0.7, 34, 3.4, 22, 0);
    for (const [x, z, h] of [[-13, 25, 13], [13, 26, 14], [-28, 18, 12], [29, 17, 13], [-31, -12, 13], [33, -10, 12]]) salgueiro(m, x, 0.4, z, h, x % 2 ? '#8b9b8e' : '#7c8f88', '#5d5a55');
  },

  // Mansões de Aulë: forja, oficinas de telhado metálico e o pátio com o lago azul e uma árvore de cada espécie.
  aule(m) {
    const [pedra, cobre, verdete, ferro] = ['#b7a88f', '#b4693a', '#5f9284', '#4b4a50'];
    m.base(62, '#b0a273', 0.6, 28);
    m.cilindro(0, 0, -18, 41, 40, 4, '#c6b89e', 28);
    // Salão da forja, com a boca acesa.
    m.cilindro(0, 4, -24, 20, 19, 17, pedra, 16);
    emCirculo(12, 20, (x, z) => m.caixa(x, 4, z - 24, 3, 19, 3, '#a08f75'), 15);
    m.cilindro(0, 21, -24, 21.6, 21.6, 2.4, '#d2a14b', 24);
    m.cupula(0, 23.4, -24, 19, cobre, 0.72);
    // Nervuras douradas da cúpula.
    emCirculo(12, 1, (x, z) => {
      const em = (i) => [x * 19.3 * Math.cos(i * 0.36), 23.4 + 13.9 * Math.sin(i * 0.36), z * 19.3 * Math.cos(i * 0.36) - 24];
      for (let i = 0; i < 4; i++) galho(m, em(i), em(i + 1), 0.6, 0.6, '#d2a14b', 5);
    }, 15);
    m.cilindro(0, 35, -24, 6, 5.2, 9, ferro, 14);
    m.luz(0, 43.4, -24, 4.2, '#ff9a3c');
    m.arco(0, 4, -4.4, 11, 14, '#a08f75', 0, '#2b1a14');
    m.brilho(0, 4.4, -1, 9, 9, 0.6, '#ff8a32');
    for (const s of [1, -1]) {
      m.cilindro(6.2 * s, 4, -0.6, 1.4, 1.2, 15, '#d2a14b', 10);
      // Alas das oficinas, com chaminés.
      m.caixa(35 * s, 0, -14, 14, 13, 40, pedra);
      m.telhado(35 * s, 13, -14, 43, 9, 17, verdete, 90);
      for (let i = 0; i < 3; i++) {
        m.cilindro(38 * s, 13, -27 + i * 13, 2, 1.6, 17 + (i % 2) * 5, ferro, 10);
        m.brilho(35 * s - 7.1 * s, 3, -26 + i * 12, 0.5, 6, 4, '#ffb052');
        m.caixa(35 * s - 8 * s, 0, -20 + i * 12, 2.2, 12, 1.8, '#a08f75');
      }
      m.torre(35 * s, 0, 11, 5, 24, pedra, cobre);
    }
    // Teias de ouro, prata, cobre e ferro estendidas entre hastes.
    for (const [x, cor] of [[-22, '#e0b13c'], [22, '#cfd4d8']]) {
      for (const z of [2, 20]) m.cilindro(x, 0, z, 0.8, 0.6, 19, ferro, 6);
      for (let i = 0; i < 6; i++) {
        galho(m, [x, 3 + i * 3, 2], [x, 3 + i * 3, 20], 0.26, 0.26, cor, 4);
        galho(m, [x, 3, 3.5 + i * 3], [x, 18.4, 3.5 + i * 3], 0.26, 0.26, cor, 4);
      }
    }
    m.cilindro(0, 0, 24, 15, 15, 1.6, '#ded2ba', 24);
    m.cilindro(0, 1.6, 24, 13, 13, 0.3, '#4f8fc4', 24);
    const especies = [[verde, 0], [verdeEscuro, 1], [folhaOuro, 0], ['#9db35a', 0], ['#35563f', 1], ['#c98d8d', 0], ['#b7c6a8', 0], ['#a8562f', 0], ['#6b8f4a', 0], ['#4c6b45', 1], ['#d9d4b0', 0]];
    especies.forEach(([cor, conifera], i) => {
      const g = (-22 + i * 22.4) * GRAU;
      m.arvore(Math.cos(g) * 24, 0.4, 24 + Math.sin(g) * 22, 10 + (i % 4) * 2, cor, Boolean(conifera));
    });
  },

  // Fortaleza de Fëanor ao norte. Depois do ataque de Melkor, fica arrombada e vazia.
  formenos(m, { ruina }) {
    const pedra = ruina ? '#8b8780' : '#a19b92';
    const telhas = '#6b2f2b';
    m.base(56, '#a59d78', 0.6, 24);
    m.rochedo(0, -14, -4, 52, 22, '#8a8274', 0.86, 16);
    m.cilindro(0, 2, -4, 45, 44, 6, '#8a8274', 24);
    const cantos = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((g) => [Math.cos(g * GRAU) * 39, -4 + Math.sin(g * GRAU) * 39]);
    cantos.forEach(([x, z], i) => {
      const [a, b] = cantos[(i + 1) % 8];
      // O lado 1 fica ao sul e tem o portão.
      if (i === 1) {
        for (const [p, q] of [[x, 7.5], [a, -7.5]]) m.pano(p, z, q, z, 8, ruina && q < 0 ? 6 : 13, 3.4, pedra, !ruina);
      } else m.pano(x, z, a, b, 8, ruina && i === 3 ? 5 : 13, 3.4, pedra, !(ruina && i === 3));
      const caida = ruina && (i === 3 || i === 2);
      if (caida) m.cilindro(x, 4, z, 5, 4.6, 9 + i * 2, pedra, 8);
      else {
        m.cilindro(x, 4, z, 5, 4.4, 24, pedra, 8);
        m.cilindro(x, 28, z, 5.2, 5.2, 2, pedra, 8);
        if (ruina) m.ameias(x, 30, z, 4.4, pedra, 7, 1.7);
        else m.cone(x, 30, z, 5.6, 11, telhas, 8);
      }
    });
    const sul = cantos[1][1];
    for (const s of [1, -1]) m.caixa(8 * s, 4, sul, 6, 24, 8, pedra);
    if (ruina) {
      m.caixa(-3, 7.6, sul + 7, 6, 1, 9, ferroVelho, 24);
      m.caixa(4, 7.6, sul - 8, 6, 1, 9, ferroVelho, -35);
    } else {
      m.arco(0, 8, sul, 8, 12, pedra, 0, ferroVelho);
      m.caixa(0, 23, sul, 12, 5, 7, pedra);
    }
    for (let i = 0; i < 6; i++) m.caixa(0, 6.4 - i * 1.3, sul + 6 + i * 2.4, 9, 2, 3, '#a79c85');
    // Torre de menagem e a câmara do tesouro, de ferro.
    m.caixa(0, 6, -12, 28, 24, 20, pedra);
    if (ruina) {
      m.caixa(-8, 30, -12, 12, 5, 20, pedra);
      m.caixa(9, 30, -20, 10, 3, 4, pedra);
      m.caixa(5, 9, -1.8, 7, 11, 0.6, negro);
    } else {
      m.telhado(0, 30, -12, 31, 12, 23, telhas, 0);
      m.arco(0, 8, -1.8, 6, 9, pedra, 0, ferroVelho);
      for (const x of [-9, 9]) m.brilho(x, 18, -1.8, 2, 5, 0.6, '#ffcf73');
    }
    m.cilindro(-15, 6, -20, 6.4, 5.4, ruina ? 33 : 44, pedra, 10);
    if (ruina) m.muro(4.6, 39, 6, 1.6, pedra, { x: -15, z: -20, de: 150, ate: 320, lados: 12, ameias: false });
    else {
      m.cilindro(-15, 50, -20, 6.6, 6.6, 2, pedra, 10);
      m.cone(-15, 52, -20, 6.8, 17, telhas, 10);
      m.cilindro(-15, 68, -20, 0.3, 0.3, 9, madeiraEscura, 5);
      m.caixa(-12.4, 72, -20, 5, 3.6, 0.4, '#c23b2a');
    }
    m.cilindro(19, 6, -13, 7, 7, 10, ferroVelho, 12);
    if (!ruina) m.cupula(19, 16, -13, 7, ferroVelho, 0.7);
    for (const [x, z, g] of [[-21, 9, 30], [21, 9, -30], [-26, -6, 80]]) {
      if (ruina) m.caixa(x, 8, z, 10, 4, 6, pedra, g);
      else m.casa(x, 8, z, 11, 6, 7, pedra, telhas, g);
    }
    if (ruina) destrocos(m, 4, 14, 15, 14, pedra);
    for (const [x, z] of [[-48, 18], [48, 16], [-50, -18], [50, -22], [-22, -50], [24, -50]]) m.arvore(x, 0, z, 11, ruina ? '#5c6044' : '#4d6b45', true);
  },

  // Jardins de Irmo e Estë: salgueiros de prata, fontes, lagos com estrelas no fundo e papoulas.
  'jardins-lorien'(m) {
    m.base(60, '#6f9a58', 0.6, 28);
    const lagos = [[0, 20, 17, 11], [-31, 2, 11, 8], [30, -2, 12, 8], [-8, -36, 9, 6]];
    for (const [x, z, a, b] of lagos) {
      for (const [r, y, cor] of [[1.1, 0.4, '#cfd3bd'], [1, 0.75, '#3f7f94']]) {
        m.pecas.push([new THREE.CylinderGeometry(1, 1, 0.5, m.voltas(16)).scale(a * r, 1, b * r).translate(x, y, z), cor]);
      }
      for (let i = 0; i < 7; i++) {
        const [g, r] = [i * 137.5 * GRAU, 0.8 * Math.sqrt((i + 0.5) / 7)];
        m.luz(x + Math.cos(g) * a * r, 1.05, z + Math.sin(g) * b * r, 0.42, '#eaf4ff');
      }
    }
    // Pavilhão do repouso, aberto e coberto de névoa clara.
    m.cilindro(0, 0, -9, 15, 14, 2.4, '#dcdce4', 24);
    emCirculo(12, 12, (x, z) => m.cilindro(x, 2.4, z - 9, 0.7, 0.55, 11, '#ecebf2', 7));
    m.cilindro(0, 13.4, -9, 13.6, 13.6, 1.2, '#e4e3ec', 24);
    m.cupula(0, 14.6, -9, 12.6, '#a9a7cc', 0.62);
    m.cilindro(0, 21.6, -9, 3.6, 3.2, 3, '#ecebf2', 12);
    m.cupula(0, 24.6, -9, 3.6, '#8f8dbb', 1);
    m.cone(0, 28, -9, 0.4, 5, prata, 5);
    m.caixa(0, 2.4, -9, 9, 1.6, 4.4, '#c9c6dc');
    // Fontes que refazem as forças dos Valar.
    for (const [x, z, h] of [[0, 20, 10], [-31, 2, 7], [30, -2, 7]]) {
      m.cilindro(x, 0.6, z, 2.2, 1.6, 2, '#ecebf2', 12);
      m.cilindro(x, 2.6, z, 3, 3, 0.5, '#ecebf2', 14);
      m.cone(x, 3.1, z, 0.9, h, COR.espuma, 7);
    }
    for (const [x, z, h] of [[-20, 24, 17], [20, 25, 18], [-43, -8, 17], [-20, 9, 13], [43, 8, 18], [20, 6, 13], [-22, -26, 19], [10, -44, 18], [25, -28, 17], [-39, 22, 15], [41, -22, 16], [2, 42, 14]]) {
      salgueiro(m, x, 0.4, z, h, Math.abs(x) % 3 ? '#c3cec5' : '#aebfb4');
    }
    for (const [x, z] of [[-34, -34], [36, -40], [-52, 10], [53, -6], [-40, 38], [40, 36]]) m.arvore(x, 0.4, z, 15, '#2f5040', true);
    for (let i = 0; i < 60; i++) {
      const [g, r] = [i * 137.5 * GRAU, 18 + 38 * Math.sqrt(i / 60)];
      const [x, z] = [Math.cos(g) * r, Math.sin(g) * r];
      if (lagos.some(([a, b, c, d]) => ((x - a) / c) ** 2 + ((z - b) / d) ** 2 < 1.4)) continue;
      m.cone(x, 0.5, z, 0.9, 1.5, ['#b8322c', '#e9e4f2', '#8d7fc0'][i % 3], 5);
    }
  },


  // Colunas e muros partidos.
  /* lugares ligados a episódios, sem cidade */

  // Baía de Cuiviénen: água que cai sobre pedra, bosque e o reflexo das estrelas. Os Elfos ainda não construíam.
  cuivienen(m) {
    m.base(56, '#8d9a55', 0.6);
    m.pecas.push([new THREE.CylinderGeometry(24, 24, 0.7, m.voltas(18)).scale(1.15, 1, 1).translate(-25, 0.7, 2), '#33566f']);
    m.agua(-48, 0.6, 2, 24, 20, 0, '#33566f');
    for (const [x, z, r, h] of [[26, -30, 24, 40], [40, -6, 20, 32], [12, -42, 17, 28], [38, 20, 15, 20]]) m.rochedo(x, -6, z, r, h, '#8a6f60', 0.5);
    m.cascata(13, 0.8, -22, 7, 24, -35);
    m.cascata(24, 0.8, 0, 6, 17, -80);
    m.agua(8, 0.9, -8, 40, 8, 150, '#5f93a6');
    for (let i = 0; i < 15; i++) {
      const g = (-70 + i * 17) * GRAU;
      m.arvore(Math.cos(g) * (36 + (i % 3) * 7), 0, Math.sin(g) * (38 + (i % 2) * 8), 14 + (i % 4) * 3, i % 3 ? verde : verdeEscuro);
    }
    for (let i = 0; i < 22; i++) m.luz(-25 + Math.cos(i * 2.4) * Math.sqrt(i) * 5, 1.3, 2 + Math.sin(i * 2.4) * Math.sqrt(i) * 4.4, 0.55, '#eaf4ff');
  },

  // Utumno depois da guerra dos Valar: as montanhas rompidas, o poço destampado e as portas derrubadas.
  utumno(m) {
    const ferro = '#35333a';
    m.base(70, '#6b6664', 0.5);
    emCirculo(9, 52, (x, z, g, i) => {
      if (i === 2 || i === 3) return; // a brecha, ao sul
      picoNevado(m, x, -8, z, 23 + (i % 3) * 5, 44 + ((i * 7) % 5) * 9, rochaEscura);
    }, 10);
    m.cilindro(0, 0, 0, 27, 25, 2.4, ferro, 14);
    m.cilindro(0, 2.2, 0, 21, 21, 0.4, '#0d0c10', 14);
    for (const [g, h] of [[20, 26], [75, 9], [140, 34], [205, 15], [265, 22], [320, 7]]) {
      const [x, z] = [Math.cos(g * GRAU) * 28, Math.sin(g * GRAU) * 28];
      m.cilindro(x, -2, z, 6, 4.6, h, ferro, 6);
      m.cone(x + 1.5, h - 2.5, z, 4.4, 5, ferro, 5);
    }
    for (const [x, z, g] of [[-9, 45, 18], [12, 49, -24]]) m.caixa(x, 0.5, z, 17, 2, 25, '#4a4148', g);
    destrocos(m, 0, 44, 20, 16, ferro);
    for (const [x, z] of [[-7, 4], [6, -5], [2, 9]]) m.luz(x, 2.6, z, 1.6, '#b8401f');
  },

  // Eithel Ivrin: as quedas ao pé das Ered Wethrin enchem uma lagoa clara, de onde sai o Narog.
  ivrin(m) {
    m.base(50, '#93a05a', 0.6);
    for (const [x, z, r, h] of [[-30, -34, 26, 46], [0, -42, 28, 58], [30, -34, 25, 42]]) m.rochedo(x, -8, z, r, h, '#8b8a86', 0.5, 9, z + 14);
    m.cascata(-14, 0.8, -26, 6, 30);
    m.cascata(2, 0.8, -27, 9, 38);
    m.cascata(18, 0.8, -26, 6, 27);
    m.pecas.push([new THREE.CylinderGeometry(25, 25, 0.8, m.voltas(16)).scale(1.15, 1, 0.72).translate(1, 0.8, -8), '#79b9c4']);
    m.agua(4, 0.7, 30, 9, 50, 6);
    for (let i = 0; i < 14; i++) {
      const g = (-14 + i * 16) * GRAU;
      const [x, z] = [Math.cos(g) * (34 + (i % 3) * 5), 2 + Math.sin(g) * (28 + (i % 2) * 9)];
      if (Math.abs(x - 4) > 9) m.arvore(x, 0, z, 12 + (i % 4) * 2.5, i % 3 ? '#93ab55' : verde);
    }
  },

  // Tol Galen: ilha verde entre os braços do Adurant, com a casa de Beren e Lúthien.
  'tol-galen'(m) {
    m.base(52, '#8fa255', 0.5);
    m.pecas.push([new THREE.CylinderGeometry(43, 43, 0.7, m.voltas(20)).scale(1, 1, 0.74).translate(0, 0.6, 0), COR.agua]);
    m.agua(-46, 0.5, 0, 16, 12);
    m.agua(46, 0.5, 0, 16, 12);
    m.pecas.push([new THREE.SphereGeometry(33, m.voltas(16), 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.2, 0.7).translate(0, 0.6, 0), '#7fa04a']);
    m.casa(0, 6.6, -2, 15, 6, 8, branco, '#8a9a58', 12);
    m.casa(-9, 6, 3, 8, 4.6, 6, marfim, '#8a9a58', 100);
    m.cilindro(8.5, 5, -4, 2.4, 2.2, 11, branco, 9);
    m.cone(8.5, 16, -4, 3, 7, '#8a9a58', 9);
    for (let i = 0; i < 15; i++) {
      const g = i * 24 * GRAU;
      m.arvore(Math.cos(g) * (21 + (i % 3) * 3), 2, Math.sin(g) * (14 + (i % 2) * 3), 9 + (i % 4) * 2, ['#e8dfd6', verde, '#a8bd62'][i % 3]);
    }
    for (let i = 0; i < 18; i++) m.luz(Math.cos(i * 2.4) * (7 + i * 0.9), 6.6 - i * 0.16, 7 + Math.sin(i * 2.4) * 4, 0.5, i % 2 ? '#fff6d8' : '#f6d6e4');
  },

  // Haudh-en-Ndengin: os mortos da Nirnaeth empilhados na planície de cinza. Só ali a relva voltou a crescer.
  'haudh-en-ndengin'(m) {
    m.base(54, '#8b8378', 0.4);
    m.rochedo(0, -5, 0, 45, 27, '#7c9a48', 0.36, 14);
    for (let i = 0; i < 26; i++) {
      const [g, r] = [i * 137.5 * GRAU, 45 + (i % 4) * 1.9];
      const [x, z] = [Math.cos(g) * r, Math.sin(g) * r];
      if (i % 3) galho(m, [x, -1, z], [x + 2.5, 8 + (i % 4), z - 1.5], 0.45, 0.25, madeiraEscura);
      else m.cilindro(x, 0.3, z, 2.7, 2.4, 0.9, ['#7b7f86', '#a07a3a', '#6b3f34'][i % 9 / 3], 9);
    }
    for (let i = 0; i < 40; i++) m.cone(Math.cos(i * 2.4) * (3 + i * 0.4), 19 - i * 0.12, Math.sin(i * 2.4) * (3 + i * 0.4), 0.7, 5, '#93b558', 4);
  },

  // Amon Lanc, a colina nua: salões de madeira de Oropher na encosta, cercados pela Verdemata.
  'amon-lanc'(m) {
    m.base(60, '#7f9450', 0.5);
    m.rochedo(0, -8, -4, 40, 44, '#948c74', 0.42, 10);
    m.cilindro(0, 33, -4, 15, 14, 3, '#9ba35c', 12);
    m.casa(0, 36, -4, 17, 7, 9, '#a98757', '#5f7f43', 0);
    emCirculo(6, 11.5, (x, z) => m.cilindro(x, 36, z - 4, 0.8, 0.6, 8, '#8c6a43', 6), 30);
    emCirculo(9, 43, (x, z, g, i) => {
      if (i % 3 === 1) return;
      m.cilindro(x, 0, z, 1.5, 1.2, 13, '#7a6a52', 7);
      m.cilindro(x, 12, z, 6.4, 6.4, 1, madeira, 9);
      m.cilindro(x, 13, z, 4, 3.8, 4.4, '#b7935f', 8);
      m.cone(x, 17.4, z, 5.6, 5.6, '#5f7f43', 8);
      m.luz(x + Math.cos(g * GRAU) * 4, 14.6, z + Math.sin(g * GRAU) * 4, 0.8, '#ffdf9a');
    });
    emCirculo(20, 50, (x, z, g, i) => m.arvore(x * (0.92 + (i % 3) * 0.07), 0, z * (0.92 + (i % 3) * 0.07), 19 + (i % 4) * 4, i % 3 ? verdeEscuro : verde), 7);
  },

  // Edhellond: porto élfico na foz do Morthond, com cais de pedra clara e navios cinzentos.
  edhellond(m) {
    const teto = '#7f9aa6';
    m.base(56, '#a9a566', 0.6);
    m.agua(0, 0.7, 36, 124, 44, 0, COR.agua);
    m.agua(-38, 0.7, -18, 9, 80, -8);
    for (const [x, z, r, h] of [[34, -36, 20, 30], [10, -44, 18, 24]]) m.rochedo(x, -6, z, r, h, rocha, 0.5);
    m.caixa(4, -3, 13, 70, 5, 4, marfim);
    for (const x of [-22, 6, 32]) m.caixa(x, -3, 25, 4.4, 5, 24, marfim);
    for (const [x, z, l, g] of [[-20, 0, 13, 0], [-3, -3, 16, 0], [16, 0, 13, 0], [32, -3, 12, 20], [-14, -17, 12, 40], [5, -20, 14, -10], [22, -18, 11, 15]]) {
      casaQuilha(m, x, 1, z, l, 7, 8, branco, teto, g);
    }
    m.torre(44, 0, 10, 4.2, 34, branco, teto);
    m.luz(44, 38, 10, 1.7, '#fff2c4');
    navioCisne(m, -8, 0.6, 28, 9, 90);
    navioCisne(m, 19, 0.6, 32, 8, 78);
    m.navio(-34, 34, 9, 50, prata, '#a9adad');
    for (const [x, z] of [[-26, -26], [-22, -36], [44, -14], [-8, -34]]) m.arvore(x, 0, z, 13, verde);
  },

  // Noirinan: vale entre duas raízes do Meneltarma, com os túmulos dos reis abertos na rocha.
  noirinan(m) {
    m.base(50, '#a7a565', 0.5);
    const pedra = '#b5a88f';
    for (const s of [1, -1]) {
      for (const [z, r, h] of [[-30, 24, 38], [-4, 22, 31], [22, 18, 20]]) m.rochedo(s * 36, -8, z, r, h, rocha, 0.5);
      for (const [i, z] of [-32, -14, 4, 22].entries()) {
        const x = s * (15 + i * 0.8);
        m.caixa(x, -2, z, 6, 17 - i * 1.6, 13, pedra);
        m.telhado(x, 15 - i * 1.6, z, 14, 4.4, 8, marfim, 90);
        m.caixa(x - s * 3, 0, z, 0.6, 9, 4.6, negro);
        for (const d of [-4.6, 4.6]) m.cilindro(x - s * 3.6, 0, z + d, 0.9, 0.75, 13 - i * 1.5, branco, 8);
      }
    }
    m.rochedo(0, -8, -46, 22, 44, rocha, 0.5);
    m.caixa(0, 0.6, 6, 8, 0.5, 76, '#d6cbb0');
    for (const z of [-24, -6, 12, 30]) for (const x of [-6.5, 6.5]) m.arvore(x, 0, z, 9, verdeEscuro, true);
  },

  // Azanulbizar: o Kheled-zâram, que reflete estrelas até de dia, e a Pedra de Durin na margem.
  azanulbizar(m) {
    m.base(54, '#8f9858', 0.5);
    m.pecas.push([new THREE.CylinderGeometry(26, 26, 0.8, m.voltas(20)).scale(0.72, 1, 1.45).rotateY(0.5).translate(4, 0.7, 2), '#24405f']);
    for (let i = 0; i < 7; i++) m.luz(4 + [-9, -3, 3, 9, -5, 1, 7][i] * 0.9, 1.4, 2 + [-7, -11, -11, -7, 2, 6, 2][i], 0.9, '#f2f7ff');
    m.cilindro(-22, 0, 2, 2.6, 2.2, 15, '#a59f94', 8);
    m.cone(-21.4, 14.6, 2, 2.2, 3, '#a59f94', 5);
    m.cilindro(-22, -1, 2, 5, 4.6, 2.2, '#8f887c', 9);
    for (const [x, z, r, h] of [[-38, -28, 17, 30], [-22, -42, 14, 22], [38, -30, 12, 13], [-42, 26, 13, 17]]) m.rochedo(x, -6, z, r, h, '#8a857c', 0.45);
    m.cascata(-22, 0.8, -28, 5, 14, 30);
    m.agua(-13, 0.6, -20, 22, 5, 40);
    for (let i = 0; i < 9; i++) m.arvore(34 + (i % 3) * 6, 0, 8 + i * 4 - (i % 2) * 6, 11 + (i % 3) * 3, verdeEscuro, true);
  },

  // Os dois reis de pedra nas margens do Anduin, voltados para o norte, com a mão esquerda erguida em aviso.
  argonath(m) {
    const pedra = '#a39c90';
    m.base(46, '#8f8a62', 0.4);
    m.agua(0, 0.6, 0, 20, 100, 0);
    for (const s of [1, -1]) {
      m.rochedo(s * 34, -6, 6, 19, 36, '#847c70', 0.5);
      m.rochedo(s * 30, -6, 30, 16, 26, '#847c70', 0.5);
      const x = s * 18.5;
      m.caixa(x, -8, -10, 17, 22, 17, '#8f887c');
      m.caixa(x, 14, -10, 14.5, 2.5, 14.5, pedra);
      m.cilindro(x, 16.5, -10, 7, 4.8, 27, pedra, 10); // manto
      m.cilindro(x, 43, -10, 4.8, 6, 13, pedra, 10); // peito
      m.cupula(x, 56, -10, 6, pedra, 0.4);
      m.cilindro(x, 57, -10, 1.9, 1.9, 3, pedra, 8);
      m.pecas.push([new THREE.SphereGeometry(3.5, m.voltas(8), 8).scale(0.9, 1.15, 0.95).translate(x, 62.6, -10), pedra]);
      m.cilindro(x, 64, -10, 3.9, 3.7, 3.4, '#b6ad9b', 9); // elmo e coroa
      emCirculo(6, 3.6, (a, b) => m.cone(x + a, 67, b - 10, 0.8, 2.8, '#b6ad9b', 5));
      // Quem olha para o norte tem a mão esquerda a oeste.
      galho(m, [x - 5, 54, -10], [x - 6.4, 52, -17], 1.9, 1.6, pedra, 8);
      galho(m, [x - 6.4, 52, -17], [x - 6, 60, -21], 1.6, 1.2, pedra, 8);
      m.caixa(x - 6, 59.5, -21.6, 3, 4.8, 0.9, pedra);
      galho(m, [x + 5, 54, -10], [x + 6.8, 44, -13], 1.9, 1.5, pedra, 8);
      galho(m, [x + 6.8, 26, -15], [x + 6.8, 54, -15], 0.7, 0.7, '#8f887c', 6);
      m.caixa(x + 9, 47, -15, 4.6, 6, 0.9, '#8f887c');
    }
  },

  // Amon Hen: a escada antiga e, no alto, o Assento da Visão sobre quatro pilares.
  'amon-hen'(m) {
    const pedra = '#b0a896';
    m.base(48, '#8c9a50', 0.5);
    dique(m, 0, 0, 0, 40, 18, '#7e9448', 24);
    m.cilindro(0, 17, 0, 14, 13.4, 2.2, pedra, 14);
    m.muro(13, 19, 3.4, 1.4, pedra, { de: 110, ate: 430, lados: 18 });
    for (const [x, z] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) m.cilindro(x, 19, z, 1.3, 1.1, 13, pedra, 8);
    m.caixa(0, 32, 0, 12, 1.6, 12, pedra);
    m.caixa(0, 33.6, -1, 5, 2.6, 4.6, marfim);
    m.caixa(0, 33.6, -3.6, 5, 8, 1.2, marfim);
    for (let i = 0; i < 12; i++) m.caixa(0, 0.4 + i * 1.5, 37 - i * 2, 6, 1.6, 2.2, pedra);
    for (let i = 0; i < 22; i++) {
      const g = (110 + i * 14.6) * GRAU;
      const r = 28 + (i % 3) * 6;
      m.arvore(Math.cos(g) * r, 5 - (i % 3) * 2, Math.sin(g) * r, 12 + (i % 4) * 2, i % 3 ? verdeEscuro : verde);
    }
  },

  // Henneth Annûn: a cortina de água voltada para o poente, com a caverna acesa por trás dela.
  'henneth-annun'(m) {
    m.base(48, '#8f9c52', 0.5);
    m.rochedo(-24, -8, -24, 27, 48, '#8c8170', 0.55, 9, 0);
    m.rochedo(24, -8, -24, 27, 44, '#8c8170', 0.55, 9, 0);
    m.rochedo(0, -8, -38, 26, 50, '#8c8170', 0.6);
    m.caixa(0, 8, -10, 26, 24, 14, '#8c8170');
    // A queda é um lençol curvo e contínuo; no meio, a luz do poente.
    const lencol = (raio, inicio, volta, cor) =>
      m.pecas.push([new THREE.CylinderGeometry(raio, raio + 1.5, 32, m.voltas(10), 1, false, inicio, volta).scale(1, 1, 0.45).translate(0, 16.4, -3), cor]);
    lencol(10, -Math.PI / 2, Math.PI, '#a8cdd3');
    lencol(10.4, -0.95, 0.35, COR.espuma);
    lencol(10.4, -0.3, 0.55, '#ffe2b0');
    lencol(10.4, 0.65, 0.3, COR.espuma);
    for (const [x, z] of [[-8, 3], [-3, 5], [3, 5], [8, 3]]) m.cupula(x, 0.8, z, 2.4, COR.espuma);
    m.caixa(0, 32, -5, 20, 0.8, 12, COR.agua);
    m.pecas.push([new THREE.CylinderGeometry(18, 18, 0.8, m.voltas(16)).scale(1.1, 1, 0.7).translate(0, 0.7, 12), '#5f9fae']);
    m.agua(5, 0.6, 36, 6, 34, 12);
    for (let i = 0; i < 16; i++) {
      const g = (-10 + i * 13.5) * GRAU;
      const [x, z] = [Math.cos(g) * (29 + (i % 3) * 6), 6 + Math.sin(g) * (22 + (i % 3) * 6)];
      if (Math.abs(x - 5) > 6) m.arvore(x, 0, z, 11 + (i % 4) * 3, i % 2 ? verdeEscuro : verde, i % 4 === 1);
    }
  },

  // Tarn Aeluin: lago claro entre pedras e amieiros, com o teso de pedras de Barahir na margem.
  'tarn-aeluin'(m) {
    m.base(50, '#8a8f5c', 0.6);
    m.pecas.push([new THREE.CylinderGeometry(30, 30, 0.8, m.voltas(18)).scale(1.15, 1, 0.8).translate(-3, 0.8, 2), '#4d86a8']);
    for (let i = 0; i < 9; i++) m.luz(-3 + Math.cos(i * 2.4) * Math.sqrt(i) * 8, 1.4, 2 + Math.sin(i * 2.4) * Math.sqrt(i) * 5.6, 0.5, '#eef4ff');
    for (const [x, z, r, h] of [[-28, -30, 15, 20], [2, -38, 17, 26], [30, -27, 13, 17], [41, 8, 8, 9]]) m.rochedo(x, -5, z, r, h, '#85827c', 0.5);
    m.rochedo(26, -2, 27, 8, 11, '#9a968c', 0.3, 7);
    for (let i = 0; i < 13; i++) {
      const g = (i * 27 + 40) * GRAU;
      const [x, z] = [-3 + Math.cos(g) * (39 + (i % 2) * 4), 2 + Math.sin(g) * (31 + (i % 3) * 5)];
      if (Math.hypot(x, z) < 47 && Math.hypot(x - 26, z - 27) > 9) m.arvore(x, 0, z, 12 + (i % 4) * 2.5, i % 3 ? '#5f7a45' : verdeEscuro, i % 3 === 0);
    }
  },

  // Emerië: a casa branca de Erendis entre pastos cercados e ovelhas.
  emerie(m) {
    m.base(50, '#93ad55', 0.6);
    m.casa(-6, 0.6, -14, 30, 11, 14, branco, '#7f8a94');
    m.casa(-26, 0.6, -4, 14, 8, 10, branco, '#7f8a94', 90);
    m.casa(24, 0.6, -20, 13, 7, 9, '#c9b48c', '#8a6f45', 20);
    for (const [a, b, p, q] of [[-38, 14, 36, 14], [36, 14, 28, 34], [-38, 14, -28, 34], [-28, 34, 28, 34]]) {
      const n = Math.round(Math.hypot(p - a, q - b) / 7);
      for (let i = 0; i <= n; i++) m.caixa(a + ((p - a) * i) / n, 0, b + ((q - b) * i) / n, 0.9, 4, 0.9, COR.madeira);
      m.pano(a, b, p, q, 2.6, 0.7, 0.5, COR.madeira, false);
    }
    for (let i = 0; i < 14; i++) {
      const [x, z] = [-26 + (i % 7) * 8.4 + m.sorteio() * 3, 19 + (i >> 2) * 3.4];
      m.cupula(x, 1.6, z, 1.9, '#f1ece0', 0.9);
      m.caixa(x + 1.9, 2, z, 1.1, 1.1, 0.9, '#5b5148');
    }
    for (const [x, z, h] of [[-38, -20, 17], [-31, -30, 20], [10, -36, 18], [40, -8, 16], [-44, 2, 14]]) m.arvore(x, 0, z, h, verde);
  },

  // Rhosgobel: a casa de Radagast, torta e coberta de musgo, junto a uma árvore grande e cheia de ninhos.
  rhosgobel(m) {
    m.base(48, '#76894a', 0.6);
    m.cilindro(4, -2, -8, 7, 4.4, 34, '#6b5238', 9);
    m.pecas.push([m.copa(21).scale(1.2, 0.72, 1.1).translate(5, 38, -9), '#5c7a3a']);
    m.pecas.push([m.copa(13).scale(1.1, 0.75, 1).translate(-13, 31, -14), '#6c8a44']);
    m.casa(-6, 0.6, 4, 24, 10, 14, '#a08a62', '#5f6b38', 8);
    m.cilindro(12, -1, 6, 7, 6.2, 13, '#a08a62', 10);
    m.cone(12, 12, 6, 9, 11, '#5f6b38', 9);
    m.brilho(12, 5, 12.3, 2.2, 2.8, 0.5, '#ffcf7a');
    for (const [x, y, z] of [[17, 29, 6], [-4, 27, -1], [25, 34, -6]]) m.cupula(x, y, z, 2.2, '#8a6f45', 0.6);
    for (let i = 0; i < 11; i++) m.cone(-20 + i * 4.2, 0.6, 27 + (i % 3) * 3, 0.9, 3, ['#b6553f', '#d8c06a', '#8f6aa8'][i % 3], 5);
    for (let i = 0; i < 12; i++) {
      const g = (150 + i * 22) * GRAU;
      if (Math.sin(g) < 0.55) m.arvore(Math.cos(g) * 39, 0, Math.sin(g) * 37, 17 + (i % 4) * 3, i % 2 ? verdeEscuro : '#4f6b38', i % 3 === 0);
    }
  },

  // Dorwinion: fileiras de videiras, a casa do lagar e tonéis.
  dorwinion(m) {
    m.base(52, '#a5a457', 0.6);
    for (let i = 0; i < 7; i++) {
      const z = 2 + i * 6.4;
      const l = Math.sqrt(Math.max(0, 46 * 46 - z * z)) * 0.94;
      for (let x = -l; x <= l; x += 6) {
        m.caixa(x, 0, z, 0.6, 4.6, 0.6, COR.madeira);
        m.pecas.push([m.copa(2.3).scale(1.3, 0.8, 0.8).translate(x, 4.4, z), (Math.round(x) + i) % 3 ? '#6f8f3c' : '#7b3f5a']);
      }
    }
    m.casa(-10, 0.6, -20, 30, 11, 15, '#d9c59a', '#b0623f');
    m.casa(16, 0.6, -27, 16, 8, 11, '#d9c59a', '#b0623f', 90);
    for (let i = 0; i < 6; i++) m.pecas.push([new THREE.CylinderGeometry(2.4, 2.4, 6, m.voltas(8)).rotateZ(Math.PI / 2).translate(26 + (i % 2) * 7, 3, -14 + (i >> 1) * 5.4), '#8a5a34']);
    for (const [x, z] of [[-38, -18], [-32, -28], [36, -24], [4, -42]]) m.arvore(x, 0, z, 18, verdeEscuro, true);
  },

  // Colinas dos Túmulos: tesos de relva com portas de pedra, e um círculo com a pedra solitária.
  'colinas-tumulos'(m) {
    m.base(52, '#8f9a5c', 0.6);
    for (const [x, z, r, h] of [[-26, -18, 19, 13], [14, -28, 17, 12], [30, 10, 16, 11], [-18, 24, 17, 11]]) {
      m.cupula(x, 0, z, r, '#7d9150', h / r);
      m.caixa(x - 3.4, 0, z + r * 0.9, 1.8, 6.4, 3.4, '#8e8b84');
      m.caixa(x + 3.4, 0, z + r * 0.9, 1.8, 6.4, 3.4, '#8e8b84');
      m.caixa(x, 6.2, z + r * 0.88, 10, 1.8, 4, '#8e8b84');
      m.caixa(x, 0, z + r * 0.86, 5.2, 6.2, 2.4, COR.negro);
      m.cone(x, h - 0.6, z, 1.1, 5.4, '#a09c92', 5);
    }
    m.caixa(6, 0, 6, 2.6, 15, 2, '#a5a196', 12);
    for (let i = 0; i < 9; i++) {
      const g = i * 40 * GRAU;
      m.caixa(6 + Math.cos(g) * 9, 0, 6 + Math.sin(g) * 9, 1.6, 4 + (i % 3) * 1.4, 1.3, '#938f86', i * 40);
    }
  },

  // Torres Brancas: três torres dos Elfos sobre colinas verdes. Elostirion, a mais alta, fica a oeste.
  'torres-brancas'(m) {
    m.base(52, '#8fa657', 0.6);
    for (const [x, z, r, h, alto] of [[-22, 2, 25, 17, 62], [15, -20, 19, 11, 42], [24, 20, 18, 9, 36]]) {
      m.cupula(x, 0, z, r, '#7f9b4c', h / r);
      m.torre(x, h - 1, z, alto * 0.095, alto, '#f2efe6', '#cfd8dc');
      m.cilindro(x, h - 2, z, alto * 0.16, alto * 0.13, 4, '#e2ddd0');
      m.luz(x, h + alto * 1.33, z, 1.1, '#fff3cf');
    }
    for (const [x, z, h] of [[-4, 34, 13], [4, 38, 15], [-40, 22, 13], [42, -4, 14], [-8, -38, 15], [-16, -34, 13]]) m.arvore(x, 0, z, h, verde);
  },

  // Serech: brejo de poças escuras, juncos e troncos mortos, com o Rivil descendo do leste.
  serech(m) {
    m.base(52, '#6f7350', 0.5);
    m.agua(28, 0.6, -10, 50, 5, 158, '#5f8f9a');
    for (const [x, z, r, s] of [[-4, 2, 17, 0.7], [-28, -14, 11, 0.8], [-22, 22, 13, 0.62], [20, 24, 12, 0.7], [8, -30, 11, 0.6], [34, 6, 7, 0.8], [-40, 6, 6, 0.9]]) {
      m.pecas.push([new THREE.CylinderGeometry(r, r, 0.6, m.voltas(12)).scale(1.15, 1, s).translate(x, 0.6, z), '#43616a']);
      for (let i = 0; i < 13; i++) {
        const g = (i * 27.7 + x) * GRAU;
        const [jx, jz] = [x + Math.cos(g) * r * 1.2, z + Math.sin(g) * r * s * 1.08];
        if (Math.hypot(jx, jz) < 49) m.cone(jx, 0.3, jz, 0.7, 5 + m.sorteio() * 5, i % 3 ? '#9a9a55' : '#7d7c48', 4);
      }
    }
    for (const [x, z, h] of [[-14, -32, 15], [30, -28, 12], [-36, 34, 11], [2, 40, 14], [42, 22, 10]]) {
      galho(m, [x, -1, z], [x + 1.5, h, z - 1], 1.4, 0.6, madeiraEscura);
      galho(m, [x + 0.9, h * 0.55, z - 0.5], [x + 6, h * 0.9, z + 2], 0.6, 0.25, madeiraEscura);
      galho(m, [x + 1.1, h * 0.7, z - 0.7], [x - 4, h * 1.1, z - 3], 0.5, 0.2, madeiraEscura);
    }
    for (let i = 0; i < 12; i++) m.cupula(Math.cos(i * 2.4) * (12 + i * 3), 0.3, Math.sin(i * 2.4) * (12 + i * 3), 2 + (i % 3), '#7d8450', 0.45);
  },

  // Cabed-en-Aras: a garganta estreita do Teiglin e, na beira, o túmulo de Túrin com a pedra cinzenta.
  'cabed-en-aras'(m) {
    m.base(54, '#8a8262', 0.4);
    m.agua(0, 0.6, 0, 108, 13);
    for (let i = 0; i < 7; i++) m.pecas.push([new THREE.IcosahedronGeometry(1.7, 1).scale(1.8, 0.35, 0.8).translate(-42 + i * 14, 1.2, Math.sin(i * 2.1) * 3), COR.espuma]);
    // Cada margem é um paredão só, de beira recortada, em três degraus.
    for (const s of [1, -1]) {
      for (const [folga, fora, y, h, cor] of [[4.6, 53, -4, 9, '#7d766b'], [6.2, 48, 5, 6, '#878074'], [7.6, 43, 11, 5, '#918a7d'], [8.8, 38.5, 16, 3.4, '#9a9385'], [9.6, 36.5, 19.4, 0.6, '#8d8d58']]) {
        const beira = [];
        for (let k = 0; k <= 14; k++) {
          const x = -fora * 0.985 + (k / 14) * fora * 1.97;
          beira.push([x, folga + (k % 2) * 1.8 + acaso(k, s + 5) * 2.4]);
        }
        for (let k = 1; k < 12; k++) {
          const g = k * 15 * GRAU;
          const r = fora * (0.84 + acaso(k + y, s + 9) * 0.16);
          beira.push([Math.cos(g) * r, Math.max(folga + 5, Math.sin(g) * r)]);
        }
        const forma = new THREE.Shape(beira.map(([a, b]) => new THREE.Vector2(a, b * -s)));
        m.pecas.push([facetar(new THREE.ExtrudeGeometry(forma, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0)), cor]);
      }
    }
    m.cupula(-2, 19.6, -21, 8.6, '#7f8a4c', 0.42);
    m.caixa(-2, 22.4, -21, 7.4, 14, 2.4, '#c4c1b8');
    m.caixa(-2, 22.4, -21, 9.4, 1.8, 4, '#a5a299');
    for (const [x, z, h] of [[21, -18, 14], [-24, -16, 12], [17, 21, 13], [-19, 19, 15]]) {
      galho(m, [x, 19, z], [x + 1.2, 19 + h, z + 0.8], 1.2, 0.5, madeiraEscura);
      galho(m, [x + 0.6, 19 + h * 0.55, z + 0.4], [x + 5, 19 + h * 0.95, z - 2], 0.55, 0.2, madeiraEscura);
      galho(m, [x + 0.8, 19 + h * 0.7, z + 0.5], [x - 4, 19 + h * 1.15, z + 2], 0.5, 0.2, madeiraEscura);
    }
  },

  // Nan-tathren: salgueiros à beira d'água em um prado cheio de flores.
  'nan-tathren'(m) {
    m.base(52, '#86a552', 0.5);
    m.agua(0, 0.6, 6, 108, 10, 14);
    for (const [x, z, h] of [[-32, -22, 27], [-4, -26, 31], [26, -16, 28], [-22, 22, 26], [12, 32, 29], [38, 32 - 6, 22]]) {
      m.cilindro(x, -2, z, h * 0.075, h * 0.05, h * 0.62 + 2, '#6d5a3f', 7);
      m.pecas.push([m.copa(h * 0.32).scale(1.15, 0.62, 1.15).translate(x, h * 0.78, z), '#8fae5a']);
      for (let i = 0; i < 20; i++) {
        const g = i * 18 * GRAU;
        const r = h * (i % 2 ? 0.33 : 0.27);
        const baixo = h * (0.1 + m.sorteio() * 0.16);
        m.cilindro(x + Math.cos(g) * r, baixo, z + Math.sin(g) * r, h * 0.014, h * 0.05, h * 0.82 - baixo, i % 3 ? '#9dbb63' : '#7f9f4d', 5);
      }
    }
    for (let i = 0; i < 60; i++) {
      const r = 8 + 41 * Math.sqrt((i + 0.5) / 60);
      const [x, z] = [Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r];
      if (Math.abs(z - 6 - x * 0.25) > 7) m.cupula(x, 0.7, z, 1.05, ['#f3e27a', '#f2f0ea', '#d98fb4', '#8f8fd0'][i % 4], 0.8);
    }
  },

  // Oromet: a torre branca de Tar-Minastir no alto de uma colina, com a varanda voltada para o oeste.
  oromet(m) {
    m.base(52, '#93a858', 0.5);
    m.cupula(0, 0, 0, 45, '#86a04e', 0.42);
    for (const [x, z, r, h] of [[-34, 14, 9, 13], [-27, -22, 8, 14], [30, 20, 8, 11], [22, -28, 7, 10]]) m.rochedo(x, -3, z, r, h + 3, '#9a968a', 0.45);
    for (let i = 0; i < 22; i++) {
      const g = (90 + i * 15) * GRAU;
      const r = 43 - i * 1.5;
      m.caixa(Math.cos(g) * r, 45 * 0.42 * Math.sqrt(1 - (r / 45) ** 2) - 0.6, Math.sin(g) * r, 3, 1.4, 6.4, '#d8cfb4', 90 + i * 15);
    }
    m.cilindro(0, 15, 0, 11.5, 10.5, 6, '#ddd6c4', 14);
    m.cilindro(0, 20, 0, 6.6, 5, 38, branco, 14);
    for (const y of [32, 45]) m.cilindro(0, y, 0, 6.6, 6.6, 1.2, '#d9d2c0', 14);
    m.cilindro(0, 58, 0, 5, 8.4, 3, '#ddd6c4', 14);
    m.muro(7.8, 61, 1.6, 0.8, branco, { lados: 16, ameias: false });
    for (let i = 0; i < 8; i++) m.cilindro(Math.cos(i * 45 * GRAU) * 5, 61, Math.sin(i * 45 * GRAU) * 5, 0.6, 0.6, 7, branco, 6);
    m.cilindro(0, 68, 0, 6.4, 6.4, 1.2, '#ddd6c4', 14);
    m.cupula(0, 69, 0, 5.8, '#5f8fa8', 0.85);
    m.cone(0, 73.5, 0, 0.6, 5, '#e2c25a', 6);
    m.luz(0, 64, 0, 1.8, '#ffe2a0');
    m.arco(0, 20, 6.3, 3.4, 5, '#d9d2c0', 0);
    for (const y of [27, 38, 50]) for (const a of [180, 60, 300]) m.janela(0, y, 0, 6.1 - (y - 20) * 0.03, a, 1.8);
    for (const [x, z, h] of [[16, 30, 13], [-10, 38, 12], [38, -6, 13], [4, -40, 12]]) m.arvore(x, 18.9 * Math.sqrt(1 - (x * x + z * z) / 2025) - 0.5, z, h, verdeEscuro, true);
  },

  // Templo da Colina: a subida em zigue-zague com as figuras agachadas, o campo alto e as pedras até a Porta Escura.
  'templo-da-colina'(m) {
    const pedra = '#958d80';
    m.base(56, '#93a055', 0.5);
    m.rochedo(0, -10, -18, 50, 32, '#85807a', 0.82, 10, 14);
    m.cilindro(0, 18, -18, 39, 37, 3, '#8ea253', 16);
    picoNevado(m, -4, 12, -48, 34, 72, '#5b5758', -26);
    m.arco(-4, 20, -25, 8, 13, '#4b484b', 0);
    for (let i = 0; i < 7; i++) for (const s of [1, -1]) m.cone(-4 + s * 4.5, 21, -20 + i * 4.4, 1.2, 5 - (i % 2), '#4f4c4e', 5);
    for (let i = 0; i < 4; i++) {
      const [y, lado] = [i * 5.4, i % 2 ? -1 : 1];
      m.pecas.push([new THREE.BoxGeometry(34, 1.4, 5).rotateZ(lado * 0.155).translate(16, y + 3, 26 - i * 4.4), '#c2b48f']);
      m.caixa(16, -4, 26 - i * 4.4, 33, y + 4, 4.8, '#85807a');
      const x = 16 + lado * 16; // em cada curva, uma das figuras de pedra
      m.cilindro(x, y + 5, 25 - i * 4.4, 2, 1.5, 3, pedra, 8);
      m.pecas.push([new THREE.IcosahedronGeometry(1.5, 1).translate(x, y + 9, 25.4 - i * 4.4), pedra]);
    }
    for (const [x, z, g] of [[20, -20, 0], [27, -12, 20], [18, -8, -15], [-22, -16, 10], [-27, -8, 0], [-18, -6, 25]]) {
      m.telhado(x, 21, z, 7, 5, 6, i(x), g);
    }
    m.agua(-28, 0.6, 36, 7, 60, 40);
    for (const [x, z] of [[-34, 14], [-40, 22], [40, 16], [44, 6], [-20, 42], [34, 38]]) m.arvore(x, 0, z, 13, verdeEscuro, true);
    function i(x) { return x > 0 ? '#e6dcc0' : '#5f7f43'; }
  },

  // Farol de Gondor: pilha de lenha acesa no alto da colina, com o abrigo dos vigias e dos cavalos.
  farol(m) {
    m.base(50, '#93995a', 0.4);
    m.rochedo(0, -8, 0, 40, 62, '#8a8172', 0.34, 9);
    m.cilindro(0, 50, 0, 15, 14, 5, '#a39b8a', 12);
    for (let k = 0; k < 4; k++) for (let i = -1; i <= 1; i++) tora(m, k % 2 ? i * 4 : 0, 55 + k * 2.6, k % 2 ? 0 : i * 4, 15 - k * 1.6, 1.3, madeira, k % 2 ? 90 : 0);
    for (const [x, y, z, r, cor] of [[0, 69, 0, 6.4, '#ff8a2a'], [2.4, 75, 1, 4.4, '#ffb13d'], [-2, 78, -1, 3.2, '#ffd45e'], [0.6, 83, 0, 1.8, '#ffe9a0']]) {
      m.luzes.push([new THREE.ConeGeometry(r, r * 2.4, 7).translate(x, y, z), cor]);
    }
    m.casa(27, 0, 27, 13, 6, 8, cinza, ardosia, 20);
    for (const [x, z] of [[-36, 18], [-30, 28], [38, 4], [-8, 40], [-40, 4]]) m.arvore(x, 0, z, 13, verdeEscuro, true);
  },

  ruina(m) {
    const pedra = '#cdc3aa';
    m.base(42, '#a3a068', 0.6);
    m.muro(36, 0, 6, 2.4, pedra, { de: 10, ate: 95, lados: 20 });
    m.muro(36, 0, 4, 2.4, pedra, { de: 130, ate: 205, lados: 20, ameias: false });
    m.muro(36, 0, 7, 2.4, pedra, { de: 230, ate: 330, lados: 20 });
    for (const g of [10, 95, 230]) m.cilindro(Math.cos(g * GRAU) * 36, 0, Math.sin(g * GRAU) * 36, 3.6, 3.2, 10 + (g % 7), pedra, 9);
    destrocos(m, 0, 0, 27, 34, pedra);
    m.cilindro(-4, 0, -5, 6, 5, 22, pedra, 10);
    m.muro(4.6, 22, 6, 1.6, pedra, { x: -4, z: -5, de: 100, ate: 280, lados: 12, ameias: false });
    for (const [x, z] of [[24, 12], [-22, 18], [12, -24], [-28, -12]]) m.arvore(x, 0, z, 10, verde);
  },
};

function destrocos(m, cx, cz, raio, quantos, pedra) {
  for (let i = 0; i < quantos; i++) {
    const [g, r] = [i * 137.5, raio * Math.sqrt((i + 0.5) / quantos)];
    const [x, z] = [cx + Math.cos(g * GRAU) * r, cz + Math.sin(g * GRAU) * r];
    const h = 2 + m.sorteio() * 9;
    if (i % 3 === 0) m.cilindro(x, 0, z, 1.2, 1.1, h, pedra, 7);
    else if (i % 3 === 1) {
      m.caixa(x, 0, z, 7, h, 1.4, pedra, g);
      m.caixa(x + 2.4, 0, z + 2.4, 1.4, h * 0.6, 6, pedra, g);
    } else m.caixa(x, 0, z, 3, 1.8, 2.4, pedra, g * 2);
  }
}

export const NOMES_DE_MODELOS = Object.keys(MODELOS);

/* ---------- construções no mapa ---------- */

const ESCALA = 0.021; // das medidas da maquete para unidades da cena
const RAIO_SITIO = 13.5; // milhas de terreno plano sob uma maquete de tamanho 1
const RAIO_CUME = 5; // as que ficam no alto de um pico só aplainam o cume
const NO_CUME = new Set(['meneltarma', 'topo-vento', 'ilmarin']);
const COM_RUINA = new Set(['osgiliath', 'annuminas', 'fornost', 'tharbad', 'ezellohar', 'formenos', 'esgaroth', 'nargothrond', 'utumno']); // sabem se desenhar em ruínas
const SOBRE_AGUA = new Set(['esgaroth']); // sobre estacas: ficam na linha d'água, e não no fundo do lago
const PIXELS_MINIMOS = [15, 24]; // largura na tela em que a maquete começa a surgir e fica inteira
const DISTANCIA_REAL = 30; // até aqui (unidades da cena), a maquete tem o tamanho modelado
const AUMENTO = 1.6; // de longe ela cresce, até este limite, para continuar legível
const ERGUER = 0.6; // segundos
const TEMPO_DE_OBRA = 6; // milissegundos por quadro gastos montando maquetes novas

const lerConstrucao = ({ construcao }) => ({
  giro: 0,
  tamanho: 1,
  desvio: [0, 0],
  ...(typeof construcao === 'string' ? { modelo: construcao } : construcao),
});

/** Áreas que o relevo deve aplainar e as matas devem deixar livres. */
export const sitiosDe = (lugares) =>
  lugares
    .filter((lugar) => lugar.construcao)
    .map((lugar) => {
      const { modelo, tamanho, desvio, planicie, nivel, encoberto } = lerConstrucao(lugar);
      const raio = planicie ?? (NO_CUME.has(modelo) ? RAIO_CUME : RAIO_SITIO) * tamanho;
      return { x: lugar.x + desvio[0], y: lugar.y + desvio[1], raio, nivel, encoberto, eras: lugar.eras };
    });

/**
 * Cria as maquetes dos lugares com "construcao" em lugares.json.
 * As geometrias são feitas na primeira vez que uma era aparece, aos poucos, para não travar a página.
 */
export function criarConstrucoes(lugares, terreno, movimentoReduzido, simples = false) {
  const grupo = new THREE.Group();
  const materialLuz = new THREE.MeshBasicMaterial({ vertexColors: true });
  const prontas = new Map(); // modelo + era + ruína → { corpo, luz, material, raio, altura }
  const obras = new Map(); // id do lugar + variante → obra
  const desabadas = new Map(); // id do lugar → quanto desabou, de 0 a 1
  const arruinadas = new Set(); // lugares que um evento pôs em ruínas
  let antigas = new Set(); // lugares que um evento mostra como eram na era anterior
  const fundadas = new Map(); // id do lugar → quanto dele já existe no evento, de 0 a 1
  let atuais = new Map(); // id do lugar → obra da era atual
  let fila = []; // lugares da era atual ainda sem maquete
  let eraAtual = null;

  function fabricar(modelo, era, ruina) {
    const chave = `${modelo} ${era} ${ruina}`;
    if (prontas.has(chave)) return prontas.get(chave);
    const m = criarMaquete(simples);
    MODELOS[modelo](m, { era, ruina });
    const corpo = juntar(m.pecas.map(([geometria, cor, tipo = tipoDaPeca(geometria, cor)]) => [geometria, cor, tipo])).scale(ESCALA, ESCALA, ESCALA);
    const luz = m.luzes.length ? juntar(m.luzes).scale(ESCALA, ESCALA, ESCALA) : null;
    corpo.computeBoundingBox();
    corpo.computeBoundingSphere();
    const { min, max } = corpo.boundingBox;
    const vazia = ruina || SEM_LUME.has(modelo) || (modelo === 'topo-vento' && era === 3); // Amon Sûl caiu na Terceira Era
    const lume = vazia ? null : (LUMES[modelo] ?? LUMES.comum);
    const material = criarMaterialDeObra(mapearAlturas(corpo, simples ? 64 : 160), 1 / ESCALA, { simples, lume, ...BRILHOS[modelo] });
    const pronta = { corpo, luz, material, raio: m.raio ? m.raio * ESCALA : Math.max(max.x, max.z, -min.x, -min.z) * 0.8, altura: max.y };
    prontas.set(chave, pronta);
    return pronta;
  }

  const estaEmRuinas = (lugar, era) => arruinadas.has(lugar.id) || Boolean(lugar.ruinas?.includes(era));

  const eraDe = (lugar) => (antigas.has(lugar.id) ? eraAtual - 1 : eraAtual);

  function erguer(lugar, era = eraDe(lugar), ruina = estaEmRuinas(lugar, era)) {
    const { modelo, giro, tamanho, desvio, nivel = -Infinity, aumento = AUMENTO } = lerConstrucao(lugar);
    // Em ruínas, quem não tem desenho próprio para isso dá lugar ao modelo "ruina".
    const nome = ruina && !COM_RUINA.has(modelo) ? 'ruina' : modelo;
    if (!Object.hasOwn(MODELOS, nome)) {
      console.error(`lugares.json, "${lugar.id}": construção "${nome}" não existe; use ${NOMES_DE_MODELOS.join(', ')}`);
      return null;
    }
    const chave = `${lugar.id} ${nome} ${era} ${ruina}`;
    if (obras.has(chave)) return obras.get(chave);
    const { corpo, luz, material, raio, altura } = fabricar(nome, era, ruina);
    const objeto = new THREE.Group();
    objeto.add(new THREE.Mesh(corpo, material));
    if (luz) objeto.add(new THREE.Mesh(luz, materialLuz));
    objeto.rotation.y = -giro * GRAU;
    objeto.visible = false;
    grupo.add(objeto);
    const [x, y] = [lugar.x + desvio[0], lugar.y + desvio[1]];
    const ponto = terreno.paraCena(x, y);
    const obra = { id: lugar.id, feita: 1, objeto, cume: NO_CUME.has(nome), estacas: SOBRE_AGUA.has(nome), nivel, x, y, ponto, raio: raio * tamanho, altura: altura * tamanho, tamanho, presenca: 0, ruir: 0, aumento, limite: aumento, escala: 0, largura: 0 };
    obras.set(chave, obra);
    return obra;
  }

  // Altura do chão sob a maquete, sem deixar o meio enterrado.
  function chao({ x, y, raio, cume, estacas, nivel }) {
    if (estacas) return Math.max(0, terreno.soloEm(x, y));
    if (cume) return terreno.soloEm(x, y);
    const r = raio * 0.6 * 10;
    const alturas = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dy]) => terreno.soloEm(x + dx, y + dy));
    const media = alturas.reduce((a, b) => a + b, 0) / alturas.length;
    return Math.max(media, alturas[0], Math.min(nivel, alturas[0] + 0.6)); // o nível pedido desce junto se a terra afunda
  }

  // Põe no lugar a versão que vale agora, sem animação.
  function refazer(id) {
    const velha = atuais.get(id);
    const nova = velha && erguer(lugares.find((lugar) => lugar.id === id));
    if (!nova || nova === velha) return;
    nova.presenca = velha.presenca;
    nova.limite = velha.limite;
    nova.ruir = velha.ruir;
    velha.presenca = 0;
    atuais.set(id, nova);
  }

  function avancarFila() {
    const inicio = performance.now();
    while (fila.length && performance.now() - inicio < TEMPO_DE_OBRA) {
      const lugar = fila.shift();
      const obra = erguer(lugar);
      if (!obra) continue;
      obra.ruir = desabadas.get(lugar.id) ?? 0;
      atuais.set(lugar.id, obra);
    }
    // De longe, cada maquete cresce só até encostar na vizinha.
    const lista = [...atuais.values()];
    for (const a of lista) {
      a.limite = a.aumento;
      for (const b of lista) {
        if (a === b) continue;
        const vao = Math.hypot(a.ponto.x - b.ponto.x, a.ponto.z - b.ponto.z);
        a.limite = Math.min(a.limite, Math.max(0.55, vao / (a.raio + b.raio)));
      }
    }
  }

  return {
    grupo,

    definirEra(era) {
      eraAtual = era;
      atuais = new Map();
      fila = lugares.filter((lugar) => lugar.construcao && lugar.eras.includes(era));
    },

    /** Avança o surgimento das maquetes. Devolve true se algo mudou. */
    atualizar(dt) {
      let mudou = false;
      if (fila.length) avancarFila();
      const vivas = new Set(atuais.values());
      const esperar = terreno.emTransicao();
      for (const obra of obras.values()) {
        // As novas esperam a terra parar de se mover; as que saem se recolhem.
        const alvo = vivas.has(obra) ? (esperar ? obra.presenca : 1) : 0;
        if (obra.presenca === alvo) continue;
        const passo = movimentoReduzido.matches ? 1 : dt / ERGUER;
        obra.presenca = alvo > obra.presenca ? Math.min(1, obra.presenca + passo) : Math.max(0, obra.presenca - passo);
        mudou = true;
      }
      return mudou;
    },

    /** Ajusta tamanho e altura à câmera. Chamar antes de desenhar. */
    ajustarTela(camera, altura) {
      const porPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / altura;
      for (const obra of obras.values()) {
        const firme = 1 - terreno.veuEm(obra.x, obra.y); // some com a terra que se desvanece
        const solo = obra.presenca > 0 ? chao(obra) : 0;
        obra.ponto.y = solo;
        obra.objeto.visible = false;
        obra.largura = 0;
        obra.feita = fundadas.get(obra.id) ?? 1;
        if (!obra.presenca || !obra.feita || firme < 0.02 || solo < -obra.altura * obra.limite) continue;
        const distancia = camera.position.distanceTo(obra.ponto);
        const aumento = Math.min(obra.limite, Math.max(1, distancia / DISTANCIA_REAL));
        const largura = (2 * obra.raio * aumento) / (porPixel * distancia);
        const surgir = THREE.MathUtils.smoothstep(largura, ...PIXELS_MINIMOS);
        if (!surgir) continue;
        obra.objeto.position.copy(obra.ponto);
        obra.escala = aumento * surgir;
        obra.largura = largura * surgir;
        const e = obra.escala * obra.tamanho;
        obra.objeto.visible = true;
        obra.objeto.scale.set(e, e * obra.presenca * obra.feita * firme * (1 - 0.88 * obra.ruir), e);
      }
    },

    /** Meia largura e altura da maquete em pixels e altura na cena (`alto`), ou null se ela não está à vista. */
    medidaDe(id) {
      const obra = atuais.get(id);
      if (!obra?.objeto.visible) return null;
      const meia = obra.largura / 2;
      return { ponto: obra.ponto, meia, altura: (obra.altura / obra.raio) * meia * obra.presenca * obra.feita, alto: obra.altura * obra.escala * obra.feita };
    },

    /** Faz a construção de um lugar desabar: 0 = de pé, 1 = no chão. */
    ruir(id, valor) {
      desabadas.set(id, valor);
      const obra = atuais.get(id);
      if (obra) obra.ruir = valor;
    },

    /** Quanto de um lugar já existe: 0 = ainda não foi fundado, 1 = pronto. */
    fundar(id, valor) {
      if (valor >= 1) fundadas.delete(id);
      else fundadas.set(id, valor);
    },

    /** Um lugar que não existe no momento do evento não tem nome no mapa. */
    ausente: (id) => (fundadas.get(id) ?? 1) < 0.3,

    /** Deixa pronta a versão em ruínas, para a troca não travar a animação. */
    adiantarRuina(id) {
      const lugar = lugares.find((l) => l.id === id);
      if (lugar?.construcao && lugar.eras.includes(eraAtual)) erguer(lugar, undefined, true);
    },

    /** Mostra o lugar em ruínas, ou de novo como a era pede. A troca é imediata. */
    arruinar(id, sim) {
      if (arruinadas.has(id) === sim) return;
      if (sim) arruinadas.add(id);
      else arruinadas.delete(id);
      refazer(id);
    },

    /** Mostra os lugares dados como eram na era anterior, e os demais como a era atual pede. */
    antecipar(ids) {
      const mudam = new Set([...antigas, ...ids]);
      antigas = new Set(ids);
      mudam.forEach(refazer);
    },

    /** Altura aproximada das construções sobre um ponto da cena. */
    telhadoEm(ponto) {
      for (const obra of atuais.values()) {
        if (!obra.objeto.visible) continue;
        const raio = obra.raio * obra.escala;
        const d = Math.hypot(ponto.x - obra.ponto.x, ponto.z - obra.ponto.z);
        if (d < raio) return obra.ponto.y + obra.altura * obra.escala * (1 - 0.88 * obra.ruir) * 0.62 * (1 - d / raio);
      }
      return -Infinity;
    },
  };
}
