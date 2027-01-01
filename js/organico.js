// Corpos de uma peça só: funde bolas e hastes próximas em uma superfície contínua, como barro modelado.

import * as THREE from 'three';

const LONGE = 1e3;

// Distância de um ponto à superfície de cada forma; negativa por dentro.
const DISTANCIAS = {
  bola({ centro: [x, y, z], raios: [a, b, c] }, px, py, pz) {
    const [dx, dy, dz] = [(px - x) / a, (py - y) / b, (pz - z) / c];
    const k = Math.hypot(dx, dy, dz);
    if (k < 1e-4) return -Math.min(a, b, c);
    return (k * (k - 1)) / Math.hypot(dx / a, dy / b, dz / c);
  },
  haste({ de, ate, raioDe, raioAte }, px, py, pz) {
    const [vx, vy, vz] = [ate[0] - de[0], ate[1] - de[1], ate[2] - de[2]];
    const [wx, wy, wz] = [px - de[0], py - de[1], pz - de[2]];
    const t = Math.min(1, Math.max(0, (wx * vx + wy * vy + wz * vz) / (vx * vx + vy * vy + vz * vz)));
    return Math.hypot(wx - vx * t, wy - vy * t, wz - vz * t) - (raioDe + (raioAte - raioDe) * t);
  },
};

const limitesDe = (forma) => {
  if (forma.tipo === 'bola') return [0, 1, 2].map((i) => [forma.centro[i] - forma.raios[i], forma.centro[i] + forma.raios[i]]);
  return [0, 1, 2].map((i) => [
    Math.min(forma.de[i] - forma.raioDe, forma.ate[i] - forma.raioAte),
    Math.max(forma.de[i] + forma.raioDe, forma.ate[i] + forma.raioAte),
  ]);
};

/**
 * Funde formas { tipo, ..., cor } em uma geometria com posição, normal e cor.
 * `macio`: até que distância uma forma se emenda à outra. `casa`: tamanho da malha.
 */
export function fundirFormas(formas, macio, casa) {
  const caixas = formas.map(limitesDe);
  const de = [0, 1, 2].map((i) => Math.min(...caixas.map((c) => c[i][0])) - casa * 1.5);
  const n = [0, 1, 2].map((i) => Math.ceil((Math.max(...caixas.map((c) => c[i][1])) + casa * 1.5 - de[i]) / casa) + 1);
  const emendar = (d, e) => {
    const h = Math.max(macio - Math.abs(d - e), 0) / macio;
    return Math.min(d, e) - h * h * macio * 0.25;
  };
  // Só as formas próximas de um ponto contam para ele.
  const folga = macio + casa * 3;
  const pertoDe = (x, y, z) => formas.filter((_, i) => caixas[i].every(([a, b], q) => [x, y, z][q] > a - folga && [x, y, z][q] < b + folga));
  const campoEm = (x, y, z, proximas) => {
    let d = LONGE;
    for (const forma of proximas) d = emendar(d, DISTANCIAS[forma.tipo](forma, x, y, z));
    return d;
  };
  const em = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const campo = new Float32Array(n[0] * n[1] * n[2]).fill(LONGE);
  formas.forEach((forma, f) => {
    const medir = DISTANCIAS[forma.tipo];
    const [i0, j0, k0] = caixas[f].map(([a], q) => Math.max(0, Math.floor((a - folga - de[q]) / casa)));
    const [i1, j1, k1] = caixas[f].map(([, b], q) => Math.min(n[q] - 1, Math.ceil((b + folga - de[q]) / casa)));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = em(i, j, k);
      campo[c] = emendar(campo[c], medir(forma, de[0] + i * casa, de[1] + j * casa, de[2] + k * casa));
    }
  });

  // Um vértice em cada cubo que a superfície atravessa, na média dos pontos de travessia.
  const posicoes = [];
  const vertice = new Int32Array(campo.length).fill(-1);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const soma = [0, 0, 0];
    let cortes = 0;
    for (let eixo = 0; eixo < 3; eixo++) for (let canto = 0; canto < 4; canto++) {
      const a = [0, 0, 0];
      a[(eixo + 1) % 3] = canto & 1;
      a[(eixo + 2) % 3] = canto >> 1;
      const b = [...a];
      b[eixo] = 1;
      const da = campo[em(i + a[0], j + a[1], k + a[2])];
      const db = campo[em(i + b[0], j + b[1], k + b[2])];
      if (da < 0 === db < 0) continue;
      a[eixo] = da / (da - db);
      for (let q = 0; q < 3; q++) soma[q] += a[q];
      cortes++;
    }
    if (!cortes) continue;
    vertice[em(i, j, k)] = posicoes.length / 3;
    posicoes.push(de[0] + (i + soma[0] / cortes) * casa, de[1] + (j + soma[1] / cortes) * casa, de[2] + (k + soma[2] / cortes) * casa);
  }
  // Uma face para cada aresta da grade que muda de lado.
  const indices = [];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const dentro = campo[em(i, j, k)] < 0;
    for (const [[x, y, z], [ux, uy, uz], [vx, vy, vz]] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (dentro === campo[em(i + x, j + y, k + z)] < 0) continue;
      const quatro = [vertice[em(i - ux - vx, j - uy - vy, k - uz - vz)], vertice[em(i - vx, j - vy, k - vz)], vertice[em(i, j, k)], vertice[em(i - ux, j - uy, k - uz)]];
      const [a, b, c, d] = dentro ? quatro : quatro.reverse();
      indices.push(a, b, c, a, c, d);
    }
  }
  // A normal é para onde a distância cresce; a cor mistura as formas mais próximas.
  const normais = [];
  const cores = [];
  const tintas = new Map(formas.map((forma) => [forma, new THREE.Color(forma.cor)]));
  const passo = casa * 0.4;
  for (let v = 0; v < posicoes.length; v += 3) {
    const [x, y, z] = posicoes.slice(v, v + 3);
    const p = pertoDe(x, y, z);
    const g = [
      campoEm(x + passo, y, z, p) - campoEm(x - passo, y, z, p),
      campoEm(x, y + passo, z, p) - campoEm(x, y - passo, z, p),
      campoEm(x, y, z + passo, p) - campoEm(x, y, z - passo, p),
    ];
    const l = Math.hypot(...g) || 1;
    normais.push(g[0] / l, g[1] / l, g[2] / l);
    const distancias = p.map((forma) => DISTANCIAS[forma.tipo](forma, x, y, z));
    const perto = Math.min(...distancias);
    let total = 0;
    const cor = [0, 0, 0];
    distancias.forEach((d, i) => {
      const peso = Math.exp(((perto - d) * 7) / macio);
      total += peso;
      const { r, g: verde, b } = tintas.get(p[i]);
      cor[0] += r * peso;
      cor[1] += verde * peso;
      cor[2] += b * peso;
    });
    cores.push(...cor.map((c) => c / total));
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
  geometria.setAttribute('normal', new THREE.Float32BufferAttribute(normais, 3));
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  geometria.setIndex(indices);
  return geometria;
}
