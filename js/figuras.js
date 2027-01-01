// Figuras usadas tanto pelos eventos quanto pelas criaturas do mapa.
// Olham para +z, com os pés em y = 0. As medidas são livres: quem usa a figura define a escala.

import * as THREE from 'three';
import { juntar } from './construcoes.js';
import { fundirFormas } from './organico.js';

// No celular, as peças redondas têm menos lados.
const SIMPLES = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);
const lisa = (lados) => (SIMPLES || lados < 5 ? lados : Math.round(lados * 1.9));

/* ---------- peças ---------- */

// Membrana ou plumagem em leque a partir do primeiro ponto, com ossos opcionais por cima.
function asa(pontos, cor, ossos = []) {
  const geometria = new THREE.BufferGeometry();
  const vertices = [];
  for (let i = 1; i < pontos.length - 1; i++) vertices.push(...pontos[0], ...pontos[i], ...pontos[i + 1]);
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return juntar([[geometria, cor], ...ossos]);
}

// Cilindro de um ponto a outro: patas, galhos, ossos das asas.
export function haste(de, ate, raioDe, raioAte, cor, lados = 7) {
  const [a, b] = [new THREE.Vector3(...de), new THREE.Vector3(...ate)];
  const eixo = b.clone().sub(a);
  const geometria = new THREE.CylinderGeometry(raioAte, raioDe, eixo.length(), lisa(lados));
  geometria.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eixo.normalize()));
  geometria.userData.forma = { tipo: 'haste', de, ate, raioDe, raioAte, cor };
  return [geometria.translate(...a.add(b).multiplyScalar(0.5).toArray()), cor];
}

// Corpo torneado ao longo de z, por pares [raio, z] da cauda ao focinho.
const torneado = (perfil, cor, lados = 9) =>
  [new THREE.LatheGeometry(perfil.map((p) => new THREE.Vector2(...p)), lisa(lados)).rotateX(Math.PI / 2), cor];

const cone = (raio, altura, lados, [x, y, z], cor, giro = 0) =>
  [new THREE.ConeGeometry(raio, altura, lados).rotateX(giro).translate(x, y, z), cor];

export const bola = (raio, [x, y, z], [l, h, p], cor, detalhe = 2) => {
  const geometria = new THREE.IcosahedronGeometry(raio, SIMPLES || !detalhe ? detalhe : detalhe + 2);
  geometria.userData.forma = { tipo: 'bola', centro: [x, y, z], raios: [raio * l, raio * h, raio * p], cor };
  return [geometria.scale(l, h, p).translate(x, y, z), cor];
};

const FINA = 0.5; // raio abaixo do qual uma peça (olho, chifre, ponta) fica como está
const MACIO = 1.5;
const grossura = ({ tipo, raios, raioDe, raioAte }) => (tipo === 'bola' ? Math.min(...raios) : Math.max(raioDe, raioAte));

/** Como `juntar`, mas as bolas e hastes grossas viram um corpo só, sem emendas. */
export function fundir(pecas) {
  const ehCorpo = ([geometria]) => geometria.userData.forma && grossura(geometria.userData.forma) > FINA;
  const corpo = pecas.filter(ehCorpo);
  if (corpo.length < 2) return juntar(pecas);
  const formas = corpo.map(([geometria]) => geometria.userData.forma);
  const menor = Math.min(...formas.map(grossura));
  const maior = Math.max(...formas.map(grossura));
  const casa = Math.min(0.85, Math.max(0.36, menor * 0.42, maior * 0.095)) * (SIMPLES ? 1.5 : 1); // malha do tamanho do bicho
  return juntar([[fundirFormas(formas, Math.min(MACIO, menor * 1.5), casa), '#ffffff'], ...pecas.filter((peca) => !ehCorpo(peca))]);
}

// Parte que gira em torno de um ponto: { geometria, pivo, eixo, fase, amplitude }.
export const perna = (x, y, z, fase, amplitude, pecas) => ({ geometria: fundir(pecas), pivo: [x, y, z], eixo: 'x', fase, amplitude });

// Parte que se mexe mesmo com a criatura parada: cabeça, cauda, tentáculos.
export const viva = (pivo, eixo, amplitude, fase, pecas) => ({ geometria: fundir(pecas), pivo, eixo, amplitude, fase, viva: true });

export const deLobo = ({ pelo, sombra, crina, olho, feroz = false }) => ({
  raio: 13,
  cadencia: feroz ? 2 : 9,
  cadenciaMarcha: 9,
  salto: feroz ? 0 : 0.8,
  clarao: feroz ? '#ff5a1e' : null,
  criar() {
    const pata = (x, z, fase) => perna(x, 9, z, fase, 0.6, [
      haste([0, 1, 0], [0, -4, z > 0 ? 0.6 : -1], 1.5, 0.95, pelo, 8),
      haste([0, -4, z > 0 ? 0.6 : -1], [0, -8.4, 0.2], 0.9, 0.65, sombra, 7),
      bola(1, [0, -8.5, 0.8], [0.95, 0.5, 1.4], sombra, 1),
    ]);
    const boca = feroz ? 0.5 : 0.16;
    const presas = [-1, 1].flatMap((lado) => [0, 1].map((i) => [
      new THREE.ConeGeometry(0.28, feroz ? 1.5 : 0.8, 4).rotateX(Math.PI).translate(lado * 0.9, -1.5, 5.2 - i * 1.7), '#efe5cb']));
    return {
      corpo: fundir([
        bola(4, [0, 10.6, 3.6], [0.85, 1.02, 1.2], pelo),
        bola(3, [0, 10, -4], [0.82, 0.98, 1.6], pelo),
        haste([0, 11.4, 5], [0, 14, 9.6], 3.1, 2.2, crina, 9),
        // Crina eriçada, da nuca à garupa.
        ...[7, 4.6, 2.2, -0.4, -3, -5.4].map((z, i) => [
          new THREE.ConeGeometry(1.2 - i * 0.1, 3.4 - i * 0.3, 5).rotateX(-0.75).translate(0, 14.6 - i * 0.42 - (i > 2 ? 0.5 : 0), z), crina]),
      ]),
      partes: [
        pata(-1.8, 4.4, 0), pata(1.8, 4.4, 0.7), pata(-1.7, -6, Math.PI), pata(1.7, -6, Math.PI + 0.7),
        {
          ...viva([0, 14.2, 9.8], 'x', feroz ? 0.12 : 0.07, 0, [
            bola(2.4, [0, 0.2, 0.6], [1, 0.95, 1.1], pelo),
            haste([0, 0, 2], [0, -0.5, 6.4], 1.6, 0.9, pelo, 7),
            haste([0, -1, 1.4], [0, -1.4 - boca * 4, 5.6], 1.2, 0.6, sombra, 6),
            bola(0.6, [0, 0, 6.6], [1, 0.8, 0.8], '#151012', 1),
            ...presas,
            ...[-1, 1].map((lado) => [new THREE.ConeGeometry(0.85, 2.8, 4).rotateZ(-lado * 0.2).translate(lado * 1.4, 3, -0.2), sombra]),
          ]),
          brasas: juntar([
            ...[-1, 1].map((lado) => bola(0.45, [lado * 1.25, 1, 2.3], [1, 0.7, 1], olho, 1)),
            ...(feroz ? [bola(1, [0, -1.5, 3.2], [0.8, 0.7, 1.6], '#ff8a30', 1)] : []),
          ]),
        },
        viva([0, 10.6, -8], 'y', 0.25, 1, [
          haste([0, 0, 0], [0, -2.6, -4], 0.9, 1.4, pelo, 7),
          haste([0, -2.6, -4], [0, -5.4, -6.6], 1.4, 0.2, crina, 7),
        ]),
      ],
    };
  },
});

/* ---------- quem voa ---------- */

export const FIGURAS_VOO = {
  dragao: {
    pele: 'escama',
    raio: 26,
    bater: 5,
    corpo: () => juntar([
      torneado([[0, -29], [0.7, -24], [1.5, -17], [2.8, -9], [4, -2], [4.2, 3], [3.2, 9], [2.1, 14], [1.8, 18]], '#7c1f1a'),
      torneado([[0, -33], [2, -29.5], [0, -27.5]], '#5a1512', 4),
      [new THREE.IcosahedronGeometry(2.9, 1).scale(0.85, 0.8, 1.3).translate(0, 0.8, 19.4), '#a9362a'],
      cone(1.6, 5.4, 6, [0, 0.6, 24], '#a9362a', Math.PI / 2),
      ...[-1, 1].flatMap((lado) => [
        haste([lado * 1.2, 2.4, 18.6], [lado * 2.2, 4.6, 14.6], 0.6, 0.1, '#d9b98a', 5),
        haste([lado * 2, -2.4, -3], [lado * 3, -4.6, -8], 1.3, 0.5, '#7c1f1a'),
      ]),
      ...[-18, -13, -8, -3, 2, 7, 12].map((z, i) => cone(0.9, 2.6 - Math.abs(i - 3) * 0.3, 4, [0, 4.6 - Math.abs(z - 1) * 0.15, z], '#5a1512', -0.4)),
    ]),
    asa: () => asa(
      [[0, 0, 7], [7, 2.2, 9.5], [14, 3, 10], [23, 2.4, 6.5], [31, 1, 0], [26, 0.9, -2], [22, 0, -6], [18, 0.8, -4], [14, 0, -7], [10, 0.6, -5], [7, 0, -9], [3, 0.2, -6], [0, 0, -5]],
      '#5a1512',
      [[[0, 0, 7], [14, 3, 10]], [[14, 3, 10], [31, 1, 0]], [[14, 3, 10], [22, 0, -6]], [[14, 3, 10], [14, 0, -7]], [[14, 3, 10], [7, 0, -9]]]
        .map(([de, ate], i) => haste(de, ate, i ? 0.55 : 1, i ? 0.15 : 0.6, '#96291f', 5)),
    ),
  },
  nazgul: {
    pele: 'couro',
    raio: 21,
    bater: 5.5,
    corpo: () => juntar([
      torneado([[0, -21], [0.6, -15], [1.6, -8], [2.7, -2], [2.7, 3], [1.7, 8], [1, 13], [1, 16]], '#2b2630'),
      [new THREE.IcosahedronGeometry(1.6, 1).scale(0.8, 0.8, 1.2).translate(0, 0.3, 16.4), '#38323f'],
      cone(0.8, 4.4, 5, [0, 0, 19.8], '#38323f', Math.PI / 2),
      // O cavaleiro: manto, ombros e capuz.
      cone(2.9, 7.4, 9, [0, 4.8, 0.4], '#121016'),
      [new THREE.IcosahedronGeometry(1.5, 1).scale(1.25, 0.8, 0.9).translate(0, 6.6, 0.6), '#121016'],
      [new THREE.IcosahedronGeometry(1.15, 1).scale(0.9, 1.15, 1).translate(0, 8.4, 0.9), '#1b1820'],
      ...[-1, 1].map((lado) => haste([lado * 1.4, 6.4, 0.8], [lado * 0.7, 4.2, 4], 0.6, 0.4, '#121016', 6)),
    ]),
    asa: () => asa(
      [[0, 0, 5], [6, 1.4, 6.4], [12, 2, 7], [19, 1.6, 4], [25, 1, -1], [20, 0.8, -2.4], [15, 0, -5.5], [11, 0.4, -3.6], [7, 0, -5.5], [3, 0.2, -4], [0, 0, -5]],
      '#3f3848',
      [[[0, 0, 5], [12, 2, 7]], [[12, 2, 7], [25, 1, -1]], [[12, 2, 7], [15, 0, -5.5]], [[12, 2, 7], [7, 0, -5.5]]]
        .map(([de, ate], i) => haste(de, ate, i ? 0.4 : 0.7, i ? 0.12 : 0.45, '#2b2630', 5)),
    ),
  },
  aguia: {
    pele: 'pena',
    raio: 17,
    bater: 4,
    corpo: () => juntar([
      torneado([[0, -7], [1.5, -5], [2.5, -1], [2.6, 2], [1.8, 5]], '#6b4320'),
      torneado([[1.9, 4.6], [1.75, 6], [1.3, 7.4], [0.6, 8.4], [0, 8.6]], '#f0e2c0'),
      cone(0.6, 2.2, 5, [0, -0.2, 9], '#d99a2b', Math.PI / 2 + 0.35),
      // Cauda em leque.
      ...[-2, -1, 0, 1, 2].map((i) => [new THREE.BoxGeometry(1.5, 0.25, 6.4).translate(0, 0, -3.2).rotateY(i * 0.2).translate(0, -0.1 - Math.abs(i) * 0.08, -5.2), i % 2 ? '#7d5028' : '#5c3a1b']),
      ...[-1, 1].map((lado) => haste([lado, -1.8, -1], [lado * 1.1, -2.6, -4], 0.5, 0.25, '#d99a2b', 5)),
    ]),
    asa: () => asa(
      [[0, 0, 4], [5, 1, 5.2], [10, 1.5, 5], [16, 1.3, 3.2], [21, 1, 0], [18.5, 0.8, -1], [19, 0.5, -3], [16, 0.5, -2.6], [16, 0.2, -5], [13, 0.4, -3.6], [12, 0.1, -5.4], [7, 0.2, -4.6], [0, 0, -4]],
      '#87582c',
      // As penas de cima, mais escuras, seguem a frente da asa.
      [haste([0, 0.2, 3.6], [10, 1.7, 4.4], 1.1, 0.8, '#6b4320', 6), haste([10, 1.7, 4.4], [20, 1.1, 0.4], 0.8, 0.2, '#6b4320', 6)],
    ),
  },
  barco: {
    pele: 'pano',
    raio: 17,
    bater: 0,
    corpo: () => juntar([
      [new THREE.CylinderGeometry(4.6, 2.4, 4.5, 14).scale(1, 1, 3), '#f3f1e6'],
      [new THREE.BoxGeometry(12, 11, 1).translate(0, 10, 0), '#dfe9f2'],
      [new THREE.OctahedronGeometry(4.4).translate(0, 19, 0), '#fff3a8'],
    ]),
  },
};

/* ---------- quem anda ---------- */

/** Cavalo: peças do corpo, para juntar às de quem o monta, e as quatro patas. */
export function cavalo({ pelo, sombra, crina, casco }) {
  const pata = (x, z, fase) => perna(x, 8, z, fase, 0.75, [
    haste([0, 0.6, 0], [0, -4, 0.3], 0.95, 0.6, pelo),
    haste([0, -4, 0.3], [0, -8, -0.2], 0.55, 0.45, sombra),
    ...(casco ? [haste([0, -7, -0.1], [0, -8.1, 0], 0.6, 0.85, casco)] : []),
  ]);
  return {
    pecas: [
      bola(3, [0, 9.6, 0], [0.8, 0.88, 1.9], pelo),
      haste([0, 10.4, 4], [0, 15.4, 7.6], 1.9, 1.2, pelo),
      haste([0, 15.6, 7], [0, 13.6, 11.4], 1.35, 0.8, pelo),
      haste([0, 12.4, 3.4], [0, 16.8, 6.4], 0.8, 0.8, crina),
      haste([0, 10.8, -5], [0, 7.4, -10.4], 1, 0.35, crina),
      [new THREE.ConeGeometry(0.45, 1.5, 4).translate(-0.7, 17, 7), sombra],
      [new THREE.ConeGeometry(0.45, 1.5, 4).translate(0.7, 17, 7), sombra],
    ],
    partes: [pata(-1.3, 4, 0), pata(1.3, 4, 0.6), pata(-1.3, -4, Math.PI), pata(1.3, -4, Math.PI + 0.6)],
  };
}

export const FIGURAS_MARCHA = {
  // Aranha monstruosa que devora a luz: corpo inchado, bico negro e um halo de escuridão.
  ungoliant: {
    raio: 21,
    cadencia: 6,
    clarao: '#08050c',
    criar() {
      const [corpo, pelo, bico] = ['#17121a', '#2a212e', '#4a414c'];
      const patas = (paridade, fase) => {
        const pecas = [];
        for (let i = 0; i < 8; i++) {
          const par = i >> 1;
          const lado = i % 2 ? 1 : -1;
          if ((par + (i % 2)) % 2 !== paridade) continue;
          const z = 6 - par * 3;
          const longe = (1.5 - par) * 6.4;
          const [joelho, canela, pe] = [[lado * 9.5, 17 - par * 0.6, z + longe * 0.5], [lado * 15.5, 9, z + longe], [lado * 19.5, 0, z + longe * 1.35]];
          pecas.push(
            haste([lado * 2.6, 7.6, z], joelho, 1.25, 0.95, pelo, 8),
            bola(1.15, joelho, [1, 1, 1], corpo, 1),
            haste(joelho, canela, 0.95, 0.6, corpo, 7),
            haste(canela, pe, 0.6, 0.12, corpo, 6),
          );
        }
        return { geometria: juntar(pecas), pivo: [0, 0, 0], eixo: 'y', fase, amplitude: 0.11 };
      };
      const olhos = [[1, 0.2, 1], [2.1, 1, 0.75], [0.8, 1.7, 0.7], [2.6, 2.4, 0.5]];
      return {
        corpo: fundir([
          bola(9.4, [0, 12.6, -12], [1, 0.95, 1.22], corpo, 3),
          bola(5.4, [0, 9, 3], [1, 0.82, 1.2], pelo),
          haste([0, 9.6, -1], [0, 10.4, -5], 2.6, 2.2, corpo, 9),
          // Espinhos ao longo do dorso.
          ...[-3, -7, -11, -15, -19].map((z, i) => [
            new THREE.ConeGeometry(1.1, 4.4 - Math.abs(i - 2) * 0.7, 5).rotateX(-0.5).translate(0, 21.6 - Math.abs(i - 2) ** 2 * 0.9, z), pelo]),
          haste([0, 9, -22], [0, 6.4, -26], 1.6, 0.3, pelo),
          // O bico, em duas partes, e os palpos.
          haste([0, 9, 8.4], [0, 5.4, 13.4], 1.8, 0.2, bico, 6),
          haste([0, 6.6, 8], [0, 4.4, 11.6], 1.3, 0.15, bico, 6),
          ...[-1, 1].map((lado) => haste([lado * 2.6, 7.4, 7], [lado * 3.4, 2.4, 12], 0.7, 0.15, pelo, 6)),
        ]),
        brasas: juntar(olhos.flatMap(([x, y, r]) => [-1, 1].map((lado) => bola(0.62 * r, [lado * x, 9.4 + y, 9.1 - x * 0.5 - y * 0.55], [1, 1, 0.7], '#c9b6e0', 1)))),
        partes: [patas(0, 0), patas(1, Math.PI)],
      };
    },
  },

  // Na forma de senhor sombrio, com a lança negra. A coroa de ferro só viria depois, em Angband.
  melkor: {
    pele: 'pano',
    raio: 13,
    cadencia: 5,
    salto: 0.8,
    criar() {
      const [manto, dobra, ferro] = ['#1c1a22', '#312c3a', '#565464'];
      return {
        corpo: juntar([
          [new THREE.CylinderGeometry(2.6, 6.4, 17, 14).translate(0, 8.5, 0), manto],
          haste([0, 17, -1.4], [0, 1.2, -7.6], 3.4, 5.4, dobra, 10),
          bola(4.1, [0, 17.6, 0], [1.2, 0.7, 0.85], ferro, 1),
          ...[-1, 1].flatMap((lado) => [
            [new THREE.ConeGeometry(1.4, 4, 5).rotateZ(-lado * 0.9).translate(lado * 5, 19.4, 0), ferro],
            haste([lado * 4.2, 17.6, 0.6], [lado * 5.6, 11.4, 3.4], 1.4, 0.9, dobra),
          ]),
          // Elmo fechado, sem coroa.
          bola(2.2, [0, 22, 0.3], [0.92, 1.25, 1], ferro),
          [new THREE.BoxGeometry(2.6, 0.5, 0.5).translate(0, 22.2, 2.2), '#e2703a'],
          haste([6.2, 0.6, 4.4], [5.4, 30, 3.4], 0.42, 0.42, '#0e0c12', 6),
          [new THREE.ConeGeometry(1.1, 5, 4).translate(5.3, 32.4, 3.3), '#0e0c12'],
        ]),
      };
    },
  },

  // Oromë em Nahar: cavalo branco de reflexo prateado, com cascos de ouro.
  orome: {
    raio: 14,
    cadencia: 12,
    salto: 1.6,
    perfil: 1.7,
    criar() {
      const { pecas, partes } = cavalo({ pelo: '#eceff4', sombra: '#c3cbd8', crina: '#ffffff', casco: '#e0a92c' });
      const [manto, veste, pele, ouro, trompa] = ['#2f6136', '#6a4a26', '#e8c79b', '#d9a531', '#f4e6bf'];
      return {
        corpo: juntar([
          [fundir(pecas), '#ffffff'], // só o cavalo é fundido: as roupas e a trompa têm bordas nítidas
          [new THREE.BoxGeometry(5.4, 0.6, 5.4).translate(0, 12.2, -0.4), ouro],
          ...[-1, 1].flatMap((lado) => [
            haste([lado * 1.4, 12.8, 0], [lado * 3.2, 9, 2], 1.1, 0.85, veste),
            haste([lado * 3.2, 9, 2], [lado * 3, 5.6, 1], 0.8, 0.6, veste),
          ]),
          haste([0, 12.4, -0.4], [0, 18.6, 0], 1.9, 2.3, veste, 9),
          // O manto voa para trás.
          haste([0, 18.6, -0.8], [0, 13, -7.4], 2.2, 3.4, manto, 9),
          bola(1.6, [0, 21.2, 0.3], [0.92, 1.1, 1], pele),
          bola(1.75, [0, 21.7, -0.3], [1, 1, 1], '#a8742c', 1),
          [new THREE.TorusGeometry(1.7, 0.26, 6, 16).rotateX(Math.PI / 2).translate(0, 22.2, 0), ouro],
          // Valaróma, a grande trompa, levada aos lábios.
          haste([-2, 18, 0.4], [-1.6, 19.4, 4], 0.75, 0.55, manto),
          haste([0, 20.9, 1.8], [-0.4, 20.3, 4.6], 0.28, 0.55, trompa),
          haste([-0.4, 20.3, 4.6], [-1, 21.6, 7.6], 0.55, 1.35, trompa, 9),
          haste([-1, 21.6, 7.6], [-1.1, 21.9, 8.1], 1.45, 1.5, ouro, 9),
          // Lança na outra mão e arco às costas.
          haste([2, 18, 0.4], [3.6, 15, 2.4], 0.75, 0.55, manto),
          haste([3.8, 5, 1.4], [3.4, 27, 3.6], 0.26, 0.26, veste, 6),
          [new THREE.ConeGeometry(0.75, 3, 4).rotateX(0.1).translate(3.37, 28.4, 3.75), '#dfe6ee'],
          [new THREE.TorusGeometry(4.4, 0.24, 6, 18, Math.PI).rotateZ(0.6).translate(0, 17.4, -3), ouro],
        ]),
        partes,
      };
    },
  },

  // O lobo que guarda o portão de Angband.
  carcharoth: deLobo({ pelo: '#3a2a2a', sombra: '#281c1e', crina: '#1c1416', olho: '#ff6a2a', feroz: true }),

  urso: {
    raio: 12,
    cadencia: 4,
    criar() {
      const [pelo, sombra, focinho] = ['#5a3d26', '#432c1b', '#8a6a48'];
      const pata = (x, z, fase) => perna(x, 8, z, fase, 0.42, [
        haste([0, 1, 0], [0, -6.8, 0.2], 2.2, 1.7, pelo, 9),
        bola(1.9, [0, -7.1, 0.9], [1, 0.5, 1.4], sombra, 1),
      ]);
      return {
        corpo: fundir([
          bola(5.4, [0, 11, -4], [0.95, 0.95, 1.2], pelo),
          bola(5.2, [0, 12.2, 3], [0.95, 1, 1.1], pelo),
          haste([0, 12.6, 6], [0, 12.4, 10], 3.9, 2.9, sombra, 9),
          bola(1, [0, 12, -10.6], [1, 1, 1], sombra, 1),
        ]),
        partes: [
          pata(-2.9, 4, 0), pata(2.9, 4, Math.PI), pata(-2.9, -6, Math.PI * 1.4), pata(2.9, -6, Math.PI * 0.4),
          viva([0, 12.4, 10], 'x', 0.09, 0, [
            bola(3, [0, 0.4, 1.2], [1, 0.95, 1.05], pelo),
            haste([0, -0.4, 2.6], [0, -1, 6], 1.7, 1.1, focinho, 8),
            bola(0.7, [0, -0.6, 6.1], [1, 0.8, 0.8], '#1d1512', 1),
            ...[-1, 1].flatMap((lado) => [
              bola(1, [lado * 2.2, 2.9, 0.4], [1, 1, 0.6], sombra, 1),
              bola(0.35, [lado * 1.2, 0.9, 3.8], [1, 1, 1], '#1d1512', 0),
            ]),
          ]),
        ],
      };
    },
  },

  // Dragão sem asas: gomos que seguem um ao outro e serpenteiam.
  glaurung: {
    pele: 'escama',
    raio: 28,
    perfil: 0.2,
    cadencia: 2.4,
    vaoGomos: 6.2,
    criar() {
      const [ouro, bronze, ventre] = ['#b98a2c', '#8a5a1e', '#d9b65a'];
      const patas = (r) => [-1, 1].flatMap((lado) => [
        haste([lado * r * 0.6, r * 0.8, 0], [lado * (r + 3.2), r * 0.9, 1], 1.4, 1.1, bronze),
        haste([lado * (r + 3.2), r * 0.9, 1], [lado * (r + 3.6), 0, 2.6], 1.1, 1.5, bronze),
      ]);
      const gomo = (r, extras = []) => juntar([
        [new THREE.SphereGeometry(r, lisa(12), lisa(8)).scale(1, 0.8, Math.min(6.2, r * 2) / r).translate(0, r * 0.75, 0), ouro],
        [new THREE.ConeGeometry(r * 0.34, r * 0.95, 4).translate(0, r * 1.75, 0), bronze],
        ...extras,
      ]);
      const cabeca = fundir([
        bola(3, [0, 5, -0.4], [0.95, 0.8, 1.35], ouro),
        haste([0, 5.2, 0.8], [0, 4.9, 7.6], 2.3, 1.25, ouro, 9),
        bola(1.4, [0, 4.9, 7.7], [1.05, 0.8, 0.9], ouro, 1),
        haste([0, 3.5, 0.6], [0, 2.5, 7.4], 1.7, 0.75, ventre, 8),
        // Sobrolho pesado, olhos sem pálpebras, narinas e presas.
        ...[-1, 1].flatMap((lado) => [
          haste([lado * 0.9, 7, 2.9], [lado * 2.2, 6.9, -0.6], 0.5, 0.75, bronze),
          bola(0.6, [lado * 2.2, 6.3, 2.5], [0.8, 0.8, 1.2], '#f2e36b', 1),
          bola(0.3, [lado * 0.6, 5.7, 8.5], [1, 0.7, 1], '#3a2410', 1),
          ...[2.6, 4.6, 6.6].map((z) => [new THREE.ConeGeometry(0.28, 1.3, 5).rotateX(Math.PI).translate(lado * (2.35 - z * 0.13), 3.75, z), '#f3ead0']),
        ]),
        haste([-1.8, 6.4, -1], [-2.8, 9.4, -5], 0.8, 0.15, bronze),
        haste([1.8, 6.4, -1], [2.8, 9.4, -5], 0.8, 0.15, bronze),
      ]);
      return { gomos: [cabeca, gomo(3), gomo(4.2, patas(4.2)), gomo(4.8), gomo(4.8), gomo(4.3, patas(4.3)), gomo(3.3), gomo(2.3), gomo(1.5), gomo(0.8)] };
    },
  },
};
