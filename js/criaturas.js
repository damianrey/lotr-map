// Criaturas que circulam por suas regiões, descritas em dados/criaturas.json.
// Diferente dos eventos, elas andam o tempo todo; por isso podem ser desligadas,
// e só pedem novos quadros quando a região delas está à vista.

import * as THREE from 'three';
import { naTela, pixelEm } from './animacoes.js';
import { acaso, juntar } from './construcoes.js';
import { bola, cavalo, FIGURAS_MARCHA, FIGURAS_VOO, haste, perna } from './figuras.js';
import { ERAS, limitesDaEra, MILHAS_POR_UNIDADE } from './terreno.js';

const { smoothstep } = THREE.MathUtils;

const ESCALA = 0.03; // das medidas dos modelos para unidades da cena
const DISTANCIA_REAL = 25; // até aqui (unidades da cena), a criatura tem o tamanho modelado
const AUMENTO = 2; // de longe ela cresce, até este limite, para continuar legível
const DISTANCIA_SUMIR = [130, 170]; // onde começa e termina de sumir com o mapa afastado
const PIXELS_MINIMOS = [8, 14]; // idem, pela largura na tela
const PIXELS_NOME = 26; // largura a partir da qual o nome aparece
const QUADRO = 1 / 30; // segundos entre quadros quando só as criaturas se movem
const SURGIR = 0.6; // segundos
const PASSO_TRAJETO = 0.25; // unidades entre amostras do trajeto
const ALTITUDE = 4;
const RITMO_VIVA = 1.7; // balanço de cabeças, caudas e tentáculos (radianos por segundo)
const RITMO_PARADAS = 0.45; // quantas vezes quem faz "paradas" anda e para (radianos por segundo)

/* ---------- modelos: olham para +z, com os pés em y = 0 ---------- */

const deVoo = (nome, planar) => ({
  raio: FIGURAS_VOO[nome].raio,
  voa: true,
  planar,
  cadencia: FIGURAS_VOO[nome].bater,
  criar() {
    const { corpo, asa } = FIGURAS_VOO[nome];
    const geometria = asa();
    const lado = (espelho) => ({ geometria, espelho, pivo: [0, 0, 0], eixo: 'z', fase: 0, amplitude: 0.5 * espelho, base: 0.12 * espelho });
    return { corpo: corpo(), partes: [lado(1), lado(-1)] };
  },
});

// Parte que se mexe mesmo com a criatura parada: cabeça, cauda, tentáculos.
const viva = (pivo, eixo, amplitude, fase, pecas) => ({ geometria: juntar(pecas), pivo, eixo, amplitude, fase, viva: true });

const deLobo = ({ pelo, sombra, crina, olho, feroz = false }) => ({
  raio: 13,
  cadencia: feroz ? 2 : 9,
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
      corpo: juntar([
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

const MODELOS = {
  aguia: deVoo('aguia', true),
  dragao: deVoo('dragao', true),
  nazgul: deVoo('nazgul', false),
  ungoliant: FIGURAS_MARCHA.ungoliant,
  orome: FIGURAS_MARCHA.orome,

  ent: {
    raio: 13,
    cadencia: 2.2,
    criar() {
      const [casca, cascaClara, folha, folhaClara] = ['#80613f', '#9a7a50', '#6f9440', '#93ad50'];
      const pernaDe = (x, fase) => perna(x, 11, 0, fase, 0.42, [
        haste([0, 1, 0], [0, -9.5, 0], 1.5, 1.8, casca),
        [new THREE.ConeGeometry(2.6, 2.6, 9).scale(1, 1, 1.5).translate(0, -9.7, 0.8), casca],
      ]);
      const braco = (lado, fase) => perna(lado * 3.6, 20, 0, fase, 0.32, [
        haste([0, 0, 0], [lado * 3.4, -5, 1], 1.1, 0.9, casca),
        haste([lado * 3.4, -5, 1], [lado * 4, -11, 3], 0.9, 0.5, casca),
        haste([lado * 4, -11, 3], [lado * 5.6, -13.4, 4.4], 0.4, 0.15, cascaClara),
        haste([lado * 4, -11, 3], [lado * 3, -13.8, 4.4], 0.4, 0.15, cascaClara),
        bola(2.1, [lado * 1.8, 0.8, 0], [1, 1, 1], folhaClara, 1),
      ]);
      return {
        corpo: juntar([
          haste([0, 10, 0], [0, 22, 0], 3.1, 3.7, casca, 10),
          haste([0, 21, 0], [0, 28, 0.6], 2.5, 2.1, cascaClara, 9),
          // Sulcos da casca, nariz e sobrancelha.
          ...[0.5, 1.7, 2.9, 4.1, 5.3].map((a) => haste([Math.sin(a) * 3, 10.5, Math.cos(a) * 3], [Math.sin(a + 0.25) * 3.5, 21, Math.cos(a + 0.25) * 3.5], 0.5, 0.35, cascaClara, 5)),
          haste([0, 26.2, 2.2], [0, 24.6, 3.4], 0.4, 0.55, casca, 5),
          haste([-1.8, 27, 2.4], [1.8, 27, 2.4], 0.35, 0.35, casca, 5),
          [new THREE.ConeGeometry(1.9, 7, 8).rotateX(Math.PI).translate(0, 20.6, 2.8), '#8f9b5a'],
          [new THREE.BoxGeometry(0.8, 0.7, 0.5).translate(-1, 26, 2.6), '#e8d27a'],
          [new THREE.BoxGeometry(0.8, 0.7, 0.5).translate(1, 26, 2.6), '#e8d27a'],
          bola(4.4, [0, 31, -0.6], [1.1, 0.8, 1], folha, 1),
          bola(3, [-3.4, 28.6, -1.6], [1, 1, 1], folhaClara, 1),
          bola(3, [3.4, 29.4, -1.4], [1, 1, 1], folha, 1),
        ]),
        partes: [pernaDe(-1.9, 0), pernaDe(1.9, Math.PI), braco(-1, Math.PI), braco(1, 0)],
      };
    },
  },

  aranha: {
    raio: 15,
    cadencia: 9,
    criar() {
      const [corpo, pelo] = ['#2b2228', '#43343c'];
      const patas = (paridade, fase) => {
        const pecas = [];
        for (let i = 0; i < 4; i++) {
          const lado = i % 2 === paridade ? 1 : -1;
          const z = 4.5 - i * 2.6;
          const longe = (1.5 - i) * 4.4;
          pecas.push(haste([lado * 2, 5, z], [lado * 8, 10.5, z + longe * 0.6], 0.75, 0.6, pelo));
          pecas.push(haste([lado * 8, 10.5, z + longe * 0.6], [lado * 13.5, 0, z + longe * 1.3], 0.6, 0.2, corpo));
        }
        return { geometria: juntar(pecas), pivo: [0, 0, 0], eixo: 'y', fase, amplitude: 0.13 };
      };
      return {
        corpo: juntar([
          bola(6, [0, 7, -8], [1, 0.9, 1.25], corpo),
          bola(3.5, [0, 5.5, 2], [1, 0.8, 1.2], pelo),
          haste([-1, 4.6, 5.4], [-1.2, 1.8, 7.4], 0.6, 0.15, '#8a7a6a'),
          haste([1, 4.6, 5.4], [1.2, 1.8, 7.4], 0.6, 0.15, '#8a7a6a'),
          [new THREE.BoxGeometry(3, 0.8, 0.6).translate(0, 6.8, 5.6), '#d8543a'],
        ]),
        partes: [patas(0, 0), patas(1, Math.PI)],
      };
    },
  },

  mumak: {
    raio: 18,
    cadencia: 3,
    criar() {
      const [pele, sombra, marfim] = ['#7d7268', '#655b53', '#efe5cb'];
      const pata = (x, z, fase) => perna(x, 11, z, fase, 0.34, [
        haste([0, 1, 0], [0, -9.5, 0], 2.5, 2, pele, 10),
        haste([0, -9.3, 0], [0, -11, 0], 2.3, 2.5, sombra, 10),
      ]);
      const presa = (lado, y, l) => [
        haste([lado * 2.4, y, 15], [lado * 4.2, y - 4, 15 + l * 0.6], 0.9, 0.7, marfim),
        haste([lado * 4.2, y - 4, 15 + l * 0.6], [lado * 3.8, y - 2.4, 15 + l], 0.7, 0.15, marfim),
      ];
      return {
        corpo: juntar([
          bola(8, [0, 16, 0], [0.88, 0.92, 1.35], pele),
          bola(5, [0, 20, 12], [0.9, 1.05, 0.95], pele),
          haste([0, 18, 15.6], [0, 10, 18.6], 1.9, 1.3, sombra),
          haste([0, 10, 18.6], [0, 3.4, 17.4], 1.3, 0.7, sombra),
          [new THREE.CylinderGeometry(4.4, 3, 0.7, 12).rotateZ(1.25).translate(-6, 20, 9.6), sombra],
          [new THREE.CylinderGeometry(4.4, 3, 0.7, 12).rotateZ(-1.25).translate(6, 20, 9.6), sombra],
          haste([0, 17, -10.4], [0, 9, -12], 0.5, 0.25, sombra),
          ...presa(-1, 17, 9),
          ...presa(1, 17, 9),
        ]),
        partes: [pata(-3.8, 6.4, 0), pata(3.8, 6.4, Math.PI), pata(-3.8, -6.4, Math.PI * 1.5), pata(3.8, -6.4, Math.PI * 0.5)],
      };
    },
  },

  cavalo: {
    raio: 10,
    cadencia: 13,
    salto: 1.5,
    criar() {
      const { pecas, partes } = cavalo({ pelo: '#ded9cd', sombra: '#b9b2a4', crina: '#f7f4ea' });
      return { corpo: juntar(pecas), partes };
    },
  },

  lobo: deLobo({ pelo: '#6b5d4c', sombra: '#4a3f34', crina: '#3d342c', olho: '#e8c04a' }),
  lobisomem: deLobo({ pelo: '#4a4852', sombra: '#34323b', crina: '#24232a', olho: '#ff5a3a' }),
  // O Lobo de Angband: mandíbula enorme e uma brasa que o queima por dentro.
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
        corpo: juntar([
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

  trol: {
    raio: 13,
    cadencia: 2.4,
    criar() {
      const [pele, sombra, pano, madeira] = ['#8a8a74', '#6d6d5c', '#6b4c30', '#5a4128'];
      const pernaDe = (x, fase) => perna(x, 9.5, 0, fase, 0.4, [
        haste([0, 1.2, 0], [0, -4.5, 0.8], 2.7, 2.1, pele, 9),
        haste([0, -4.5, 0.8], [0, -9, 0], 2.1, 1.9, pele, 9),
        bola(2.3, [0, -8.8, 1.4], [1, 0.45, 1.5], sombra, 1),
      ]);
      const braco = (lado, fase, extras = []) => perna(lado * 6, 20.5, 1.6, fase, 0.28, [
        bola(2.6, [0, 0, 0], [1, 1, 1], pele, 1),
        haste([0, 0, 0], [lado * 1.6, -7, 1.2], 2, 1.7, pele, 9),
        haste([lado * 1.6, -7, 1.2], [lado * 1.2, -13.5, 3.6], 1.7, 1.5, pele, 9),
        bola(2, [lado * 1.2, -14.4, 4], [1, 1, 1], sombra, 1),
        ...extras,
      ]);
      return {
        corpo: juntar([
          bola(5.6, [0, 13.4, 0.4], [1.05, 0.95, 0.95], pele),
          bola(6, [0, 19, 0.6], [1.15, 0.85, 0.85], pele),
          [new THREE.CylinderGeometry(5.4, 6.2, 5, 11).translate(0, 9.8, 0.2), pano],
          haste([0, 21.4, 2.4], [0, 23.6, 5], 2.7, 2.2, sombra, 9),
        ]),
        partes: [
          pernaDe(-2.9, 0), pernaDe(2.9, Math.PI),
          braco(-1, Math.PI),
          // O braço direito leva uma clava.
          braco(1, 0, [haste([1.2, -15.6, 1.5], [1.8, -7.4, 12.5], 0.8, 1.9, madeira, 8)]),
          viva([0, 23.8, 5], 'y', 0.22, 0, [
            bola(2.7, [0, 0.8, 0.8], [0.95, 1, 1], pele),
            [new THREE.BoxGeometry(3.4, 1.4, 1.6).translate(0, -0.8, 2.6), sombra],
            bola(0.8, [0, 0.4, 3.6], [1, 1.2, 1], sombra, 1),
            [new THREE.BoxGeometry(3.4, 0.6, 0.8).translate(0, 1.8, 3), sombra],
            ...[-1, 1].flatMap((lado) => [
              bola(0.35, [lado * 1.1, 1.2, 3.3], [1, 1, 1], '#e8d27a', 0),
              [new THREE.ConeGeometry(0.7, 2.2, 5).rotateZ(-lado * 1.3).translate(lado * 3.2, 1.2, 0.6), pele],
            ]),
          ]),
        ],
      };
    },
  },

  // Sombra e chama: corpo escuro, fendas em brasa, espada de fogo, chicote e asas de sombra.
  balrog: {
    raio: 17,
    perfil: 1.15,
    cadencia: 2.4,
    clarao: '#ff7a24',
    criar() {
      const [sombra, cinza] = ['#1d1618', '#33272a'];
      const [fogo, chama, centelha] = ['#ff5a14', '#ff9a2a', '#ffd76a'];
      const chamas = (n, raio, y, z) => Array.from({ length: n }, (_, i) => {
        const a = (i / (n - 1) - 0.5) * 2.4;
        const h = 4.4 + acaso(i, 3) * 3;
        return [new THREE.ConeGeometry(0.95, h, 5).translate(0, h / 2, 0).rotateX(-0.5).rotateZ(-a * 0.5).translate(Math.sin(a) * raio, y + Math.cos(a) * 1.2, z), i % 2 ? fogo : chama];
      });
      const asa = (lado) => {
        const pontos = [[0, 0, 0], [6, 9, -2], [15, 13, -4], [13.5, 5, -3.4], [11.5, 6, -3], [9.5, -3, -2.6], [7, 1, -2], [4, -7, -1.6], [0, -5, 0]];
        const membrana = new THREE.BufferGeometry();
        const vertices = [];
        for (let i = 1; i < pontos.length - 1; i++) vertices.push(...pontos[0], ...pontos[i], ...pontos[i + 1]);
        membrana.setAttribute('position', new THREE.Float32BufferAttribute(vertices.map((v, i) => (i % 3 ? v : v * lado)), 3));
        const osso = (de, ate) => haste([de[0] * lado, de[1], de[2]], [ate[0] * lado, ate[1], ate[2]], 0.6, 0.25, cinza, 5);
        return viva([lado * 2.4, 22, -3], 'y', 0.12 * lado, lado > 0 ? 0 : 0.4, [
          [membrana, '#241b1f'],
          osso(pontos[0], pontos[1]), osso(pontos[1], pontos[2]), osso(pontos[1], pontos[5]), osso(pontos[1], pontos[7]),
        ]);
      };
      return {
        corpo: juntar([
          haste([-2.6, 11, 0], [-3.2, 5.4, 1.6], 2.6, 1.8, sombra, 9),
          haste([-3.2, 5.4, 1.6], [-3.2, 0, 0], 1.8, 1.5, sombra, 9),
          haste([2.6, 11, 0], [3.2, 5.4, 1.6], 2.6, 1.8, sombra, 9),
          haste([3.2, 5.4, 1.6], [3.2, 0, 0], 1.8, 1.5, sombra, 9),
          bola(4.3, [0, 13, 0], [1, 1.1, 0.85], sombra),
          bola(5.6, [0, 20, 0.4], [1.15, 0.95, 0.85], cinza),
          haste([0, 23.6, 1], [0, 26, 2.4], 2.3, 1.9, sombra, 8),
          bola(2.6, [0, 27.2, 3], [0.95, 1.05, 1.1], cinza),
          [new THREE.BoxGeometry(2.8, 1.1, 2.4).translate(0, 25.4, 4.8), sombra],
          ...[-1, 1].flatMap((lado) => [
            haste([lado * 1.8, 28.6, 2.4], [lado * 4.6, 30, 3], 0.95, 0.65, '#4a3a34', 7),
            haste([lado * 4.6, 30, 3], [lado * 5, 32.6, 5.4], 0.65, 0.1, '#4a3a34', 7),
          ]),
        ]),
        brasas: juntar([
          ...chamas(8, 4.4, 24.4, -1.6),
          bola(0.55, [-1.1, 27.6, 5.4], [1.3, 0.7, 0.8], centelha, 1),
          bola(0.55, [1.1, 27.6, 5.4], [1.3, 0.7, 0.8], centelha, 1),
          [new THREE.BoxGeometry(2, 0.5, 0.5).translate(0, 26, 6), chama],
          // Fendas no peito.
          haste([0, 23, 4.8], [-0.8, 19.4, 5.4], 0.35, 0.5, chama, 4),
          haste([-0.8, 19.4, 5.4], [0.6, 15, 4], 0.5, 0.2, fogo, 4),
          haste([-0.8, 20.4, 5.3], [-3.8, 21.6, 4.2], 0.35, 0.12, fogo, 4),
          haste([-0.4, 18, 5.2], [3.2, 19.8, 4.6], 0.35, 0.12, fogo, 4),
        ]),
        partes: [
          asa(1), asa(-1),
          {
            ...viva([6.2, 21.6, 1], 'x', 0.16, 0.8, [
              bola(2.5, [0, 0, 0], [1, 1, 1], cinza, 1),
              haste([0, 0, 0], [2.4, -6, 0.6], 1.9, 1.5, sombra, 9),
              haste([2.4, -6, 0.6], [3.2, -7.6, 7], 1.5, 1.2, sombra, 9),
            ]),
            brasas: juntar([
              haste([3.2, -7.8, 7], [3.8, 1, 10], 0.55, 0.8, chama, 5),
              haste([3.8, 1, 10], [4.6, 11, 13], 0.8, 0.08, centelha, 5),
            ]),
          },
          {
            ...viva([-6.2, 21.6, 1], 'x', 0.2, 2.2, [
              bola(2.5, [0, 0, 0], [1, 1, 1], cinza, 1),
              haste([0, 0, 0], [-2.8, -6.4, 0], 1.9, 1.5, sombra, 9),
              haste([-2.8, -6.4, 0], [-4, -11.6, 3], 1.5, 1.2, sombra, 9),
            ]),
            brasas: juntar([[-4, -11.8, 3.2], [-6, -14.6, 7], [-9, -17, 9.4], [-12, -17.6, 8], [-14, -18.6, 10.6]]
              .map((p, i, todos) => i && haste(todos[i - 1], p, 0.55 - i * 0.09, 0.46 - i * 0.09, i % 2 ? fogo : chama, 5))
              .filter(Boolean)),
          },
        ],
      };
    },
  },

  // Só os tentáculos saem da água.
  vigia: {
    raio: 11,
    perfil: 0.7,
    aumento: 1.2,
    cadencia: 1.5,
    criar() {
      const [pele, claro] = ['#5f7a5c', '#93a87a'];
      const tentaculo = (k) => {
        const a = k * 2.39996;
        const longe = 2.4 + acaso(k, 2) * 4.6;
        const alto = 7 + acaso(k, 4) * 6.5;
        const fora = [Math.sin(a), Math.cos(a)];
        // Sobe, curva para fora e enrola a ponta.
        const eixo = [[0, -3], [0.4, alto * 0.45], [1.6, alto * 0.85], [3.8, alto], [5.6, alto * 0.82], [5.2, alto * 0.62]];
        const pontos = eixo.map(([d, y]) => [fora[0] * d, y, fora[1] * d]);
        const grosso = (i) => 1.15 - i * 0.2;
        return viva([fora[0] * longe, 0, fora[1] * longe], k % 2 ? 'x' : 'z', 0.2, k * 1.3,
          pontos.slice(1).flatMap((p, i) => [
            haste(pontos[i], p, grosso(i), grosso(i + 1), i > 2 ? claro : pele, 8),
            bola(grosso(i + 1), p, [1, 1, 1], i > 2 ? claro : pele, 1),
          ]));
      };
      return {
        corpo: juntar([bola(4.4, [0, -0.6, 0], [1, 0.42, 1], '#4c6350'), bola(0.6, [-1.4, 1, 2.6], [1, 1, 1], '#d9d27a', 1), bola(0.6, [1.4, 1, 2.6], [1, 1, 1], '#d9d27a', 1)]),
        partes: Array.from({ length: 9 }, (_, k) => tentaculo(k)),
      };
    },
  },

  // Dragão sem asas: gomos que seguem um ao outro e serpenteiam.
  glaurung: {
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
        [new THREE.SphereGeometry(r, 12, 8).scale(1, 0.8, 5 / r).translate(0, r * 0.75, 0), ouro],
        [new THREE.ConeGeometry(r * 0.34, r * 0.95, 4).translate(0, r * 1.75, 0), bronze],
        ...extras,
      ]);
      const cabeca = juntar([
        [new THREE.BoxGeometry(5, 3.2, 6).translate(0, 5, 0), ouro],
        [new THREE.BoxGeometry(3.6, 1.8, 6).translate(0, 5.2, 5.4), ouro],
        [new THREE.BoxGeometry(3.2, 0.9, 5.4).rotateX(0.22).translate(0, 3, 4.8), ventre],
        [new THREE.BoxGeometry(5.2, 0.8, 1).translate(0, 6.2, 2.4), '#f2e36b'],
        haste([-1.8, 6.4, -1], [-2.8, 9.4, -5], 0.8, 0.15, bronze),
        haste([1.8, 6.4, -1], [2.8, 9.4, -5], 0.8, 0.15, bronze),
      ]);
      return { gomos: [cabeca, gomo(3), gomo(4.2, patas(4.2)), gomo(4.8), gomo(4.8), gomo(4.3, patas(4.3)), gomo(3.3), gomo(2.3), gomo(1.5), gomo(0.8)] };
    },
  },
};

// Sem "pontos" nem "raio", a criatura fica no lugar.
const ehFixa = ({ pontos, raio }) => pontos === undefined && raio === undefined;

// O mesmo que um trajeto, para quem não sai do lugar.
function criarPosto(centro, meio, giro) {
  const g = THREE.MathUtils.degToRad(giro);
  const frente = new THREE.Vector3(-Math.sin(g), 0, Math.cos(g));
  let solo = 0;
  return {
    comprimento: 1,
    meio,
    esfera: new THREE.Sphere(centro, 6),
    medirSolo(soloEm) {
      solo = soloEm(centro);
    },
    em: (_, destino) => destino.copy(centro).setY(solo),
    direcaoEm: (_, destino) => destino.copy(frente),
  };
}

/* ---------- trajeto fechado, em volta de um ponto ou por uma lista deles ---------- */

function criarTrajeto({ x, y, raio, pontos, giro = 0 }, terreno) {
  if (ehFixa({ pontos, raio })) return criarPosto(terreno.paraCena(x, y), [x, y], giro);
  const milhas = pontos ?? Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return [x + Math.cos(a) * raio, y + Math.sin(a) * raio];
  });
  const curva = new THREE.CatmullRomCurve3(milhas.map(([a, b]) => terreno.paraCena(a, b)), true, 'centripetal');
  curva.arcLengthDivisions = milhas.length * 30;
  const comprimento = curva.getLength();
  const total = Math.max(8, Math.ceil(comprimento / PASSO_TRAJETO));
  const amostras = curva.getSpacedPoints(total).slice(0, total);
  const solo = new Float32Array(total);
  const meio = milhas.reduce((soma, p) => [soma[0] + p[0] / milhas.length, soma[1] + p[1] / milhas.length], [0, 0]);
  const centro = terreno.paraCena(...meio);
  const trecho = (s) => {
    const i = THREE.MathUtils.euclideanModulo(s / comprimento, 1) * total;
    const antes = Math.floor(i) % total;
    return [antes, (antes + 1) % total, i - Math.floor(i)];
  };

  return {
    comprimento,
    meio,
    /** Esfera que contém o trajeto, com folga para a altura e o tamanho das figuras. */
    esfera: new THREE.Sphere(centro, Math.max(...amostras.map((p) => p.distanceTo(centro))) + 6),

    /** Refaz a altura média do solo, usada por quem voa. Chamar quando o relevo da era estiver pronto. */
    medirSolo(soloEm) {
      const alturas = amostras.map(soloEm);
      const janela = Math.min(12, Math.floor(total / 3));
      for (let i = 0; i < total; i++) {
        let soma = 0;
        for (let k = -janela; k <= janela; k++) soma += alturas[(i + k + total) % total];
        solo[i] = soma / (janela * 2 + 1);
      }
    },

    /** Ponto do trajeto; y é a altura média do solo ali. */
    em(s, destino) {
      const [a, b, t] = trecho(s);
      destino.lerpVectors(amostras[a], amostras[b], t);
      destino.y = solo[a] + (solo[b] - solo[a]) * t;
      return destino;
    },

    direcaoEm(s, destino) {
      const [a, b] = trecho(s);
      return destino.subVectors(amostras[b], amostras[(a - 1 + total) % total]).setY(0).normalize();
    },
  };
}

/* ---------- conferência do JSON ---------- */

const numero = Number.isFinite;

const sai = (pontos, { oeste, leste, norte, sul }) => pontos.some(([x, y]) => x < oeste || x > leste || y < norte || y > sul);

/** Problemas de um item de criaturas.json, em frases. Vazio se estiver tudo certo. `meta` vem de relevo.json. */
export function conferirCriatura(dados, meta) {
  const erros = [];
  const { modelo, eras, pontos, x, y, raio, someEm = [] } = dados;
  const fixa = ehFixa(dados);
  const folga = fixa ? 0 : raio;
  if (!Object.hasOwn(MODELOS, modelo)) erros.push(`"modelo" deve ser um destes: ${Object.keys(MODELOS).join(', ')}`);
  if (!Array.isArray(eras) || !eras.length || !eras.every((e) => ERAS.includes(e))) erros.push('"eras" deve listar 0, 1, 2 ou 3');
  const lista = Array.isArray(pontos) ? pontos : [[x - folga, y - folga], [x + folga, y + folga]];
  if (pontos !== undefined && (!Array.isArray(pontos) || pontos.length < 3)) erros.push('"pontos" precisa de três ou mais pares [x, y]');
  else if (!lista.every((p) => numero(p?.[0]) && numero(p?.[1]))) erros.push('informe "pontos" ou então "x" e "y", com "raio" para andar em círculo');
  else if (Array.isArray(eras) && eras.some((era) => sai(lista, limitesDaEra(meta, era)))) erros.push('o trajeto sai do mapa');
  for (const campo of ['velocidade', 'raio', 'quantos', 'tamanho', 'altitude', 'clareira']) {
    if (((campo === 'velocidade' && !fixa) || dados[campo] !== undefined) && !(dados[campo] > 0)) erros.push(`"${campo}" deve ser um número maior que zero`);
  }
  if (dados.quantos > 0 && !Number.isInteger(dados.quantos)) erros.push('"quantos" deve ser um número inteiro');
  if (fixa && dados.quantos > 1) erros.push('com "quantos", informe também "raio" ou "pontos"');
  if (dados.giro !== undefined && !numero(dados.giro)) erros.push('"giro" deve ser um número, em graus');
  if (someEm !== 'todos' && !Array.isArray(someEm)) erros.push('"someEm" deve ser "todos" ou uma lista de ids de eventos');
  return erros;
}

/* ---------- as criaturas ---------- */

// Halo de fogo: branco no centro, transparente na borda; a cor vem do modelo.
function criarClarao() {
  const tela = document.createElement('canvas');
  tela.width = tela.height = 64;
  const ctx = tela.getContext('2d');
  const tinta = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [parte, forca] of [[0, 0.85], [0.35, 0.5], [0.7, 0.14], [1, 0]]) tinta.addColorStop(parte, `rgba(255, 255, 255, ${forca})`);
  ctx.fillStyle = tinta;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(tela);
}

/** Cria as criaturas de criaturas.json. `preparar` recebe cada modelo novo, para compilar os materiais dele. */
export function criarCriaturas(lista, terreno, camera, movimentoReduzido, preparar) {
  const grupo = new THREE.Group();
  const tinta = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const tintaSombra = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.26, depthWrite: false });
  const tintaBrasa = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const texturaClarao = criarClarao();
  const disco = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const soloEm = (p) => {
    const { x, y } = terreno.emMilhas(p);
    return terreno.alturaEm(x, y);
  };

  const criaturas = lista.map((dados) => ({
    dados,
    modelo: MODELOS[dados.modelo],
    trajeto: criarTrajeto(dados, terreno),
    presenca: 0,
    figuras: null, // feitas em um momento calmo ou, no mais tardar, quando a criatura aparece
    soloMedido: false,
    desenhada: false, // no último quadro; de longe, some antes de sair de vista
    nomeada: 0, // figura que leva o nome
  }));

  let ligadas = true;
  let era = null;
  let evento = null;
  let tempo = 0;
  let espera = 0;
  const campo = new THREE.Frustum();
  const projecao = new THREE.Matrix4();
  const direcao = new THREE.Vector3();
  const lugar = new THREE.Vector3();

  function moldar(criatura) {
    const { modelo, dados } = criatura;
    const { corpo, brasas, partes = [], gomos } = modelo.criar();
    criatura.objeto = new THREE.Group();
    criatura.objeto.name = dados.id;
    criatura.figuras = Array.from({ length: dados.quantos ?? 1 }, () => {
      const figura = new THREE.Group();
      const malhas = (gomos ?? [corpo]).map((geometria) => new THREE.Mesh(geometria, tinta));
      const moveis = partes.map((parte) => {
        const malha = new THREE.Mesh(parte.geometria, tinta);
        malha.position.set(...parte.pivo);
        malha.scale.x = parte.espelho ?? 1;
        if (parte.brasas) malha.add(new THREE.Mesh(parte.brasas, tintaBrasa));
        return malha;
      });
      const sombra = new THREE.Mesh(disco, tintaSombra);
      sombra.renderOrder = 3;
      if (!gomos) figura.add(...malhas, ...moveis);
      if (brasas) figura.add(new THREE.Mesh(brasas, tintaBrasa));
      let clarao = null;
      if (modelo.clarao) {
        clarao = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaClarao, color: modelo.clarao, transparent: true, depthWrite: false }));
        clarao.position.y = modelo.raio * 0.7;
        figura.add(clarao);
      }
      criatura.objeto.add(...(gomos ? malhas : [figura]), sombra);
      return { figura, moveis, gomos: gomos ? malhas : null, sombra, clarao };
    });
    criatura.partes = partes;
    criatura.objeto.traverse((o) => {
      o.frustumCulled = false;
    });
    grupo.add(criatura.objeto);
    preparar(criatura.objeto);
  }

  const deveAparecer = ({ dados, trajeto }) =>
    ligadas &&
    dados.eras.includes(era) &&
    !(evento && (dados.someEm === 'todos' || dados.someEm?.includes(evento))) &&
    !terreno.emTransicao() &&
    !terreno.perdido(...trajeto.meio) &&
    !terreno.veuEm(...trajeto.meio);

  const aVista = ({ trajeto }) =>
    camera.position.distanceTo(trajeto.esfera.center) - trajeto.esfera.radius < DISTANCIA_SUMIR[1] &&
    campo.intersectsSphere(trajeto.esfera);

  // Quanto cada figura já andou e com que ímpeto anda agora, de 0 (parada) a 1.
  function andamento({ dados, trajeto }, i) {
    if (ehFixa(dados)) return [0, 0];
    const velocidade = dados.velocidade / MILHAS_POR_UNIDADE;
    const inicio = dados.espalhados ? ((i + acaso(i, 5) * 0.5) / (dados.quantos ?? 1)) * trajeto.comprimento : 0;
    if (!dados.paradas) return [inicio + velocidade * tempo, 1];
    const fase = tempo * RITMO_PARADAS + i * 2.1;
    return [inicio + velocidade * (tempo + Math.sin(fase) / RITMO_PARADAS), (1 + Math.cos(fase)) / 2];
  }

  function posar(criatura, escala, impulso) {
    const { dados, modelo, trajeto, figuras, partes } = criatura;
    figuras.forEach(({ figura, moveis, gomos, sombra, clarao }, i) => {
      let [s, impeto] = andamento(criatura, i);
      const vao = modelo.raio * escala;
      let lateral = 0;
      if (!dados.espalhados && i) {
        // Quem voa vai em cunha; quem anda, em manada.
        const fila = Math.ceil(i / 2);
        s -= fila * vao * (modelo.voa ? 1.7 : 2.1) + (modelo.voa ? 0 : acaso(i, 7) * vao * 0.8);
        lateral = (i % 2 ? 1 : -1) * vao * (modelo.voa ? fila * 1.7 : 0.85 + acaso(i, 8) * 0.5);
      }
      const por = (objeto, onde, desloca) => {
        trajeto.em(onde, lugar);
        trajeto.direcaoEm(onde, direcao);
        lugar.x += direcao.z * desloca;
        lugar.z -= direcao.x * desloca;
        objeto.position.copy(lugar);
        objeto.rotation.set(0, Math.atan2(direcao.x, direcao.z), 0, 'YXZ');
        objeto.scale.setScalar(escala);
      };

      if (gomos) {
        const onda = (k) => Math.sin(tempo * modelo.cadencia - k * 0.75);
        gomos.forEach((gomo, k) => {
          por(gomo, s - k * modelo.vaoGomos * escala, onda(k) * 2.4 * escala);
          gomo.position.y = soloEm(gomo.position);
          gomo.rotation.y += Math.cos(tempo * modelo.cadencia - k * 0.75) * 0.28;
        });
        sombra.visible = false;
        figura.position.copy(gomos[0].position);
        return;
      }

      por(figura, s, lateral);
      const solo = soloEm(figura.position);
      sombra.position.copy(figura.position).setY(solo + 0.1);
      sombra.scale.setScalar(modelo.raio * escala * 0.55);
      const ciclo = tempo * modelo.cadencia + i * 1.7;
      let forca = impeto;
      if (modelo.voa) {
        const altitude = (dados.altitude ?? ALTITUDE) + Math.sin(tempo * 0.6 + i * 2.3) * 0.35;
        figura.position.y = Math.max(lugar.y + altitude, solo + 1.5);
        // Em círculos, a figura se inclina para dentro da curva; águias e dragões planam entre uma batida e outra.
        if (!dados.pontos) figura.rotation.z = 0.28;
        if (modelo.planar) forca = 0.12 + 0.88 * THREE.MathUtils.smoothstep(Math.sin(tempo * 0.55 + i * 2.1), 0.1, 0.7);
      } else {
        figura.position.y = solo + Math.abs(Math.sin(ciclo)) * (modelo.salto ?? 0) * impeto * escala;
      }
      // O fogo tremula.
      clarao?.scale.setScalar(modelo.raio * (2.9 + Math.sin(tempo * 5.3) * 0.14 + Math.sin(tempo * 8.9) * 0.1));
      partes.forEach(({ eixo, fase, amplitude, base = 0, viva: sempre }, k) => {
        const angulo = sempre ? tempo * RITMO_VIVA + i * 1.7 : ciclo;
        moveis[k].rotation[eixo] = base + Math.sin(angulo + fase) * amplitude * (sempre ? 1 : forca) * impulso;
      });
    });
  }

  return {
    grupo,

    definirEra(nova) {
      era = nova;
      for (const criatura of criaturas) criatura.soloMedido = false;
    },

    /** Id do evento aberto, ou null: quem participa dele, ou não existia na época, sai de cena. */
    definirEvento(id) {
      evento = id;
    },

    ligar(sim) {
      ligadas = sim;
    },

    nomesDaEra: (qual) => criaturas.filter(({ dados }) => dados.eras.includes(qual)).map(({ dados }) => dados.nome),

    /** Avança o tempo. Devolve true se é hora de um novo quadro. */
    atualizar(dt) {
      const parado = movimentoReduzido.matches;
      if (!parado) tempo += dt;
      espera += dt;
      let mudou = false;
      let emCena = false;
      projecao.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      campo.setFromProjectionMatrix(projecao);
      for (const criatura of criaturas) {
        const alvo = deveAparecer(criatura) ? 1 : 0;
        if (alvo && !criatura.soloMedido) {
          criatura.trajeto.medirSolo(soloEm);
          criatura.soloMedido = true;
        }
        if (criatura.presenca !== alvo) {
          const passo = parado ? 1 : dt / SURGIR;
          criatura.presenca = alvo ? Math.min(1, criatura.presenca + passo) : Math.max(0, criatura.presenca - passo);
          mudou = true;
        }
        if (criatura.presenca && !parado && !emCena) emCena = criatura.desenhada && aVista(criatura);
      }
      // A folga evita perder um quadro por diferença de arredondamento do relógio.
      if (emCena && espera >= QUADRO - 0.003) mudou = true;
      if (mudou) espera = 0;
      return mudou;
    },

    /** Modela uma criatura da era que ainda não foi vista, para ela não travar a câmera ao surgir. */
    adiantar() {
      const criatura = criaturas.find((c) => c.presenca && !c.figuras);
      if (!criatura) return;
      moldar(criatura);
      criatura.objeto.visible = false;
    },

    /** Põe as figuras no lugar. Chamar antes de desenhar. Devolve as áreas da tela com nome a escrever. */
    ajustarTela(largura, altura) {
      projecao.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      campo.setFromProjectionMatrix(projecao);
      const marcas = [];
      for (const criatura of criaturas) {
        const { dados, modelo, trajeto, presenca } = criatura;
        if (criatura.objeto) criatura.objeto.visible = false;
        criatura.desenhada = false;
        if (!presenca || !aVista(criatura)) continue;
        const distancia = camera.position.distanceTo(trajeto.esfera.center);
        const pixel = pixelEm(camera, trajeto.esfera.center, altura);
        const inteira = ESCALA * (dados.tamanho ?? 1) * Math.min(modelo.aumento ?? AUMENTO, Math.max(1, distancia / DISTANCIA_REAL));
        const pixels = (2 * modelo.raio * inteira) / pixel;
        const surgir = (1 - smoothstep(distancia, ...DISTANCIA_SUMIR)) * smoothstep(pixels, ...PIXELS_MINIMOS);
        if (!surgir) continue;
        if (!criatura.figuras) moldar(criatura);
        criatura.objeto.visible = criatura.desenhada = true;
        const escala = inteira * surgir * presenca;
        posar(criatura, escala, movimentoReduzido.matches ? 0.5 : 1);
        if (pixels < PIXELS_NOME) continue;
        // O nome acompanha a mesma figura enquanto ela estiver na tela.
        for (let k = 0; k < criatura.figuras.length; k++) {
          const i = (criatura.nomeada + k) % criatura.figuras.length;
          const { position } = criatura.figuras[i].figura;
          lugar.copy(position);
          const { perfil = 0.8 } = modelo; // altura em relação à largura
          if (!modelo.voa) lugar.y += modelo.raio * perfil * escala;
          const p = naTela(lugar, camera, largura, altura);
          if (!p || p.x < 0 || p.y < 0 || p.x > largura || p.y > altura) continue;
          criatura.nomeada = i;
          const r = (modelo.raio * escala) / pixel;
          marcas.push({ id: dados.id, texto: dados.nome, ponto: lugar.clone(), x0: p.x - r, x1: p.x + r, y0: p.y - r * perfil, y1: p.y + r * perfil });
          break;
        }
      }
      return marcas;
    },
  };
}
