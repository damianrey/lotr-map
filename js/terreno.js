// Terreno: transforma dados/relevo.json em relevo low-poly, mar, rios e florestas.
//
// Coordenadas dos dados: milhas a partir da Vila dos Hobbits (x = leste, y = sul).
// Coordenadas da cena:   1 unidade = 10 milhas, com o centro do bloco principal na origem.
//
// O mapa é feito de blocos lado a lado. O principal está sempre lá; os de meta.blocos
// têm arquivo próprio e só são carregados quando uma era deles é escolhida.

import * as THREE from 'three';
import { t } from './idioma.js';

export const MILHAS_POR_UNIDADE = 10;
export const ERAS = [0, 1, 2, 3]; // 0 = Anos das Árvores

const ALCANCE_COSTA = 90; // milhas em que a distância até a costa é calculada
const DECLIVE = 0.06; // altura ganha (ou perdida) por milha a partir da costa
const LARGURA_PASSO = 13; // milhas, de cada lado da linha de um passo entre montanhas
const FUNDO_PASSO = 0.3; // parte da altura da serra que sobra no meio dele
const FUNDO_MINIMO = -5;
const PROFUNDIDADE_AFUNDAR = 16; // o suficiente para cobrir o pico mais alto
const RITMO_AFUNDAR = 1.8; // > 1: começa devagar, para se ver a água avançar pelas planícies

/* ---------- utilidades ---------- */

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = (v) => {
  const t = limitar(v, 0, 1);
  return t * t * (3 - 2 * t);
};

// Gerador pseudoaleatório com semente: o mapa sai igual em toda visita.
function criarSorteio(semente) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function acaso2(i, j, semente) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(semente, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function ruido(x, y, semente) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = suave(x - i);
  const b = suave(y - j);
  const topo = acaso2(i, j, semente) * (1 - a) + acaso2(i + 1, j, semente) * a;
  const base = acaso2(i, j + 1, semente) * (1 - a) + acaso2(i + 1, j + 1, semente) * a;
  return topo * (1 - b) + base * b;
}

// Curva de Catmull-Rom: arredonda os pontos do JSON.
function suavizarLinha(pontos, fechada, divisoes) {
  const n = pontos.length;
  if (n < 3) return pontos.map((p) => [...p]);
  const pega = (i) => (fechada ? pontos[(i + n) % n] : pontos[limitar(i, 0, n - 1)]);
  const saida = [];
  const trechos = fechada ? n : n - 1;
  for (let i = 0; i < trechos; i++) {
    const [p0, p1, p2, p3] = [pega(i - 1), pega(i), pega(i + 1), pega(i + 2)];
    for (let k = 0; k < divisoes; k++) {
      const t = k / divisoes;
      const eixo = (e) =>
        0.5 *
        (2 * p1[e] +
          (p2[e] - p0[e]) * t +
          (2 * p0[e] - 5 * p1[e] + 4 * p2[e] - p3[e]) * t * t +
          (3 * p1[e] - p0[e] - 3 * p2[e] + p3[e]) * t * t * t);
      saida.push([eixo(0), eixo(1)]);
    }
  }
  if (!fechada) saida.push([...pontos[n - 1]]);
  return saida;
}

// Recorta a linha com reentrâncias pequenas, como o traço de uma pena.
function tremular(pontos, amplitude, semente) {
  return pontos.map(([x, y]) => [
    x + (ruido(x / 14, y / 14, semente) - 0.5) * 2 * amplitude,
    y + (ruido(x / 14, y / 14, semente + 1) - 0.5) * 2 * amplitude,
  ]);
}

function dentroDoPoligono(x, y, poligono) {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/* ---------- malha regular ---------- */

class Grade {
  constructor(limites, celula) {
    this.limites = limites;
    this.largura = limites.leste - limites.oeste;
    this.altura = limites.sul - limites.norte;
    this.colunas = Math.round(this.largura / celula) + 1;
    this.linhas = Math.round(this.altura / celula) + 1;
    this.dx = this.largura / (this.colunas - 1);
    this.dy = this.altura / (this.linhas - 1);
    this.total = this.colunas * this.linhas;
  }

  // Chama fn(indice, distancia) para cada ponto a até `alcance` milhas do segmento.
  // `posicoes` permite usar os vértices deslocados em vez dos pontos regulares.
  pertoDoSegmento([ax, ay], [bx, by], alcance, fn, posicoes) {
    const { oeste, norte } = this.limites;
    const folga = alcance + (posicoes ? Math.max(this.dx, this.dy) : 0);
    const c0 = limitar(Math.floor((Math.min(ax, bx) - folga - oeste) / this.dx), 0, this.colunas - 1);
    const c1 = limitar(Math.ceil((Math.max(ax, bx) + folga - oeste) / this.dx), 0, this.colunas - 1);
    const l0 = limitar(Math.floor((Math.min(ay, by) - folga - norte) / this.dy), 0, this.linhas - 1);
    const l1 = limitar(Math.ceil((Math.max(ay, by) + folga - norte) / this.dy), 0, this.linhas - 1);
    const vx = bx - ax;
    const vy = by - ay;
    const quadrado = vx * vx + vy * vy || 1;
    for (let l = l0; l <= l1; l++) {
      for (let c = c0; c <= c1; c++) {
        const i = l * this.colunas + c;
        const x = posicoes ? posicoes[i * 2] : oeste + c * this.dx;
        const y = posicoes ? posicoes[i * 2 + 1] : norte + l * this.dy;
        const t = limitar(((x - ax) * vx + (y - ay) * vy) / quadrado, 0, 1);
        const ex = x - ax - t * vx;
        const ey = y - ay - t * vy;
        const d = Math.sqrt(ex * ex + ey * ey); // bem mais rápido que Math.hypot
        if (d <= alcance) fn(i, d);
      }
    }
  }

  // Marca com `valor` os pontos regulares dentro do polígono (varredura por linhas).
  preencher(poligono, campo, valor) {
    const { oeste, norte } = this.limites;
    for (let l = 0; l < this.linhas; l++) {
      const y = norte + l * this.dy + 1e-4;
      const cortes = [];
      for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
        const [xi, yi] = poligono[i];
        const [xj, yj] = poligono[j];
        if (yi > y !== yj > y) cortes.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
      cortes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cortes.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((cortes[k] - oeste) / this.dx));
        const c1 = Math.min(this.colunas - 1, Math.floor((cortes[k + 1] - oeste) / this.dx));
        for (let c = c0; c <= c1; c++) campo[l * this.colunas + c] = valor;
      }
    }
  }

  // Interpola um campo da malha em qualquer ponto (em milhas).
  amostrar(campo, x, y) {
    const u = limitar((x - this.limites.oeste) / this.dx, 0, this.colunas - 1.0001);
    const v = limitar((y - this.limites.norte) / this.dy, 0, this.linhas - 1.0001);
    const c = Math.floor(u);
    const l = Math.floor(v);
    const a = u - c;
    const b = v - l;
    const i = l * this.colunas + c;
    return (
      (campo[i] * (1 - a) + campo[i + 1] * a) * (1 - b) +
      (campo[i + this.colunas] * (1 - a) + campo[i + this.colunas + 1] * a) * b
    );
  }
}

/* ---------- cálculo de cada camada ---------- */

function prepararCamada(dados, ordem) {
  const semente = 100 + ordem * 10;
  const contorno = (item) => ({
    ...item,
    pontos: tremular(suavizarLinha(item.pontos, true, 5), 3.2, semente),
  });
  const linha = (item) => ({
    ...item,
    pontos: tremular(suavizarLinha(item.pontos, false, 6), 2.6, semente + 3),
  });
  return {
    ...dados,
    litoral: dados.litoral.map(contorno),
    lagos: (dados.lagos ?? []).map(contorno),
    ilhas: (dados.ilhas ?? []).map(contorno), // terra dentro de um lago
    rios: (dados.rios ?? []).map(linha),
    montanhas: (dados.montanhas ?? []).map((m) => ({ ...m, pontos: suavizarLinha(m.pontos, false, 4) })),
    picos: dados.picos ?? [],
    passos: (dados.passos ?? []).map((p) => ({ ...p, pontos: suavizarLinha(p.pontos, false, 4) })),
    florestas: dados.florestas ?? [],
    regioes: dados.regioes ?? [],
  };
}

// Distância com sinal até a água: positiva em terra, negativa no mar e nos lagos.
function calcularDistancia(camada, grade) {
  const distancia = new Float32Array(grade.total).fill(ALCANCE_COSTA);
  const terra = new Uint8Array(grade.total);
  for (const { pontos } of camada.litoral) grade.preencher(pontos, terra, 1);
  for (const { pontos } of camada.lagos) grade.preencher(pontos, terra, 0);
  for (const { pontos } of camada.ilhas) grade.preencher(pontos, terra, 1);
  for (const { pontos } of [...camada.litoral, ...camada.lagos, ...camada.ilhas]) {
    for (let i = 0; i < pontos.length; i++) {
      grade.pertoDoSegmento(pontos[i], pontos[(i + 1) % pontos.length], ALCANCE_COSTA, (k, d) => {
        if (d < distancia[k]) distancia[k] = d;
      });
    }
  }
  for (let k = 0; k < grade.total; k++) if (!terra[k]) distancia[k] = -distancia[k];
  return distancia;
}

// Marca os vértices dentro dos lagos da camada, fora as ilhas. Sem lagos, devolve null.
function marcarLagos(camada, grade) {
  if (!camada.lagos.length) return null;
  const marcas = new Uint8Array(grade.total);
  for (const { pontos } of camada.lagos) grade.preencher(pontos, marcas, 1);
  for (const { pontos } of camada.ilhas) grade.preencher(pontos, marcas, 0);
  return marcas;
}

function calcularAlturas(camada, grade, posicoes, distancia, semente) {
  const serra = new Float32Array(grade.total);
  const pico = new Float32Array(grade.total);
  const rio = new Float32Array(grade.total).fill(99);
  const passo = new Float32Array(grade.total).fill(1); // parte do relevo que sobra em uma passagem da serra

  // Percorre uma linha do JSON e acumula o seu efeito nos vértices próximos.
  const aplicar = (pontos, alcance, fn) => {
    for (let i = 0; i + 1 < pontos.length; i++) {
      grade.pertoDoSegmento(pontos[i], pontos[i + 1], alcance, fn, posicoes);
    }
  };

  for (const { pontos, altura, largura } of camada.montanhas) {
    aplicar(pontos, largura, (k, d) => {
      serra[k] = Math.max(serra[k], altura * Math.pow(1 - d / largura, 1.25));
    });
  }
  for (const { ponto, altura, raio, tipo } of camada.picos) {
    aplicar([ponto, ponto], raio, (k, d) => {
      const cratera = tipo === 'vulcao' && d < raio * 0.2;
      const h = cratera ? altura * 0.72 : altura * Math.pow(1 - d / raio, 1.15);
      pico[k] = Math.max(pico[k], h);
    });
  }
  for (const { pontos } of camada.rios) {
    aplicar(pontos, 16, (k, d) => {
      rio[k] = Math.min(rio[k], d);
    });
  }

  for (const { pontos, largura = LARGURA_PASSO, fundo = FUNDO_PASSO } of camada.passos) {
    aplicar(pontos, largura, (k, d) => {
      passo[k] = Math.min(passo[k], fundo + (1 - fundo) * suave(d / largura));
    });
  }

  const alturas = new Float32Array(grade.total);
  for (let k = 0; k < grade.total; k++) {
    const x = posicoes[k * 2];
    const y = posicoes[k * 2 + 1];
    const d = grade.amostrar(distancia, x, y);
    if (d <= 0) {
      alturas[k] = Math.max(d * DECLIVE, FUNDO_MINIMO);
      continue;
    }
    const interior = suave(d / 45);
    const ondulado = ruido(x / 60, y / 60, semente) * 0.5 + ruido(x / 24, y / 24, semente + 1) * 0.3;
    // Ruído em dobra: transforma a serra em uma sequência de picos e gargantas.
    const dobra = 1 - Math.abs(ruido(x / 17, y / 17, semente + 2) * 2 - 1);
    // Arestas e grotas menores, que a malha fina consegue mostrar.
    const lasca = 1 - Math.abs(ruido(x / 7.5, y / 7.5, semente + 3) * 2 - 1);
    const vale = 0.35 + 0.65 * suave(rio[k] / 15); // o rio corta a serra, mas não os picos nomeados
    const relevo = Math.max(serra[k] * (0.45 + 0.72 * dobra + 0.13 * lasca) * vale, pico[k]) * passo[k];
    alturas[k] = Math.min(d * DECLIVE, 0.36) + ondulado * interior * vale + relevo * suave(d / 14);
  }
  return alturas;
}

/* ---------- carta: a pintura aplicada sobre o relevo ---------- */

// `parte`: largura do bloco em relação ao principal, para o traço ter a mesma escala em todos.
function criarCarta(grade, imagemPapel, larguraPx, parte) {
  const tela = document.createElement('canvas');
  tela.width = larguraPx;
  tela.height = Math.round((larguraPx * grade.altura) / grade.largura);
  const escala = tela.width / grade.largura; // pixels por milha
  const { oeste, norte } = grade.limites;

  // As manchas de cor são pintadas pequenas e ampliadas: é isso que dá a aguada suave.
  const aguada = document.createElement('canvas');
  aguada.width = Math.round(160 * parte);
  aguada.height = Math.round((aguada.width * grade.altura) / grade.largura);
  const esfumada = document.createElement('canvas');
  esfumada.width = Math.round(56 * parte);
  esfumada.height = Math.round((esfumada.width * grade.altura) / grade.largura);

  const caminho = (ctx, pontos, k) => {
    ctx.beginPath();
    pontos.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo']((x - oeste) * k, (y - norte) * k));
    ctx.closePath();
  };

  function tracarRio(ctx, { pontos, largura }, cor, extra) {
    ctx.strokeStyle = cor;
    ctx.lineCap = 'round';
    const n = pontos.length - 1;
    for (let i = 0; i < n; i++) {
      const curso = 0.14 + 0.86 * Math.sqrt(i / n); // fino na nascente, cheio na foz
      const grossura = (largura + extra) * curso;
      ctx.lineWidth = grossura * escala;
      ctx.beginPath();
      ctx.moveTo((pontos[i][0] - oeste) * escala, (pontos[i][1] - norte) * escala);
      ctx.lineTo((pontos[i + 1][0] - oeste) * escala, (pontos[i + 1][1] - norte) * escala);
      ctx.stroke();
    }
  }

  function pintar(camadas, naEra) {
    const ctx = tela.getContext('2d');
    ctx.globalAlpha = 1;
    ctx.fillStyle = imagemPapel ? ctx.createPattern(imagemPapel, 'repeat') : '#e6d5a8';
    ctx.fillRect(0, 0, tela.width, tela.height);

    const ctxAguada = aguada.getContext('2d');
    const k = aguada.width / grade.largura;
    const mancha = (pontos, cor, forca) => {
      caminho(ctxAguada, pontos, k);
      ctxAguada.globalAlpha = forca;
      ctxAguada.fillStyle = cor;
      ctxAguada.fill();
    };
    ctxAguada.clearRect(0, 0, aguada.width, aguada.height);
    for (const camada of camadas) {
      for (const r of camada.regioes.filter(naEra)) mancha(r.pontos, r.cor, r.forca);
      for (const f of camada.florestas.filter(naEra)) {
        mancha(f.pontos, f.tipo === 'dourada' ? '#b8963a' : '#54703f', 0.5 * Math.min(1, f.densidade));
      }
    }
    const ctxEsfumada = esfumada.getContext('2d');
    ctxEsfumada.imageSmoothingQuality = 'high';
    ctxEsfumada.clearRect(0, 0, esfumada.width, esfumada.height);
    ctxEsfumada.drawImage(aguada, 0, 0, esfumada.width, esfumada.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'multiply'; // preserva o grão do papel
    ctx.globalAlpha = 0.55;
    ctx.drawImage(esfumada, 0, 0, tela.width, tela.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(esfumada, 0, 0, tela.width, tela.height);
    ctx.globalAlpha = 1;

    for (const camada of camadas) {
      const rios = camada.rios.filter(naEra);
      rios.forEach((r) => tracarRio(ctx, r, '#2d3a4a', 2.2));
      rios.forEach((r) => tracarRio(ctx, r, '#6fa3a0', 0));
    }
  }

  return { tela, pintar };
}

/* ---------- florestas ---------- */

function geometriaArvore(tipo) {
  if (tipo === 'conifera') {
    const g = new THREE.ConeGeometry(0.4, 1.25, 5);
    g.translate(0, 0.6, 0);
    return g;
  }
  const g = new THREE.IcosahedronGeometry(0.46, 0);
  g.translate(0, 0.42, 0);
  return g;
}

const CORES_ARVORE = { conifera: '#4a6a4a', folhosa: '#6c8a48', dourada: '#d0a440' };

/** Vértices cobertos de neve nos picos com "neve": a fração da altura em que ela começa. */
function marcarNeve(camada, posicoes) {
  const nevados = camada.picos.filter((pico) => pico.neve);
  if (!nevados.length) return null;
  return Uint8Array.from(camada.alturas, (h, i) =>
    nevados.some(({ ponto, altura, raio, neve }) => {
      const irregular = 0.8 + 0.4 * acaso2(i, 3, 7);
      return h > altura * neve * irregular && Math.hypot(posicoes[i * 2] - ponto[0], posicoes[i * 2 + 1] - ponto[1]) < raio;
    }) ? 1 : 0);
}

const BORDA_SITIO = 10; // milhas entre o chão plano de uma construção e o relevo em volta

// Aplaina o terreno sob cada construção, como um terraço que se funde às encostas.
function aplainar(camada, grade, posicoes, sitios) {
  for (const { x, y, raio, eras, nivel: pedido } of sitios) {
    if (!eras.some((era) => camada.eras.includes(era)) || grade.amostrar(camada.alturas, x, y) <= 0) continue;
    const perto = [];
    grade.pertoDoSegmento([x, y], [x, y], raio + BORDA_SITIO, (k, d) => perto.push([k, d]), posicoes);
    const terra = perto.filter(([k]) => camada.alturas[k] > 0);
    const miolo = terra.filter(([, d]) => d <= raio).map(([k]) => camada.alturas[k]).sort((a, b) => a - b);
    if (!miolo.length) continue;
    const nivel = pedido ?? miolo[Math.floor(miolo.length * 0.25)];
    for (const [k, d] of terra) {
      const s = suave(limitar(1 - (d - raio) / BORDA_SITIO, 0, 1));
      camada.alturas[k] += (nivel - camada.alturas[k]) * s;
    }
  }
}

function semearFlorestas(camada, grade, paraCena, alturaEm, sitios, trilhas, semente) {
  const grupo = new THREE.Group();
  const sorteio = criarSorteio(semente);
  const cor = new THREE.Color();
  const matriz = new THREE.Matrix4();
  const giro = new THREE.Quaternion();
  const eixo = new THREE.Vector3(0, 1, 0);
  const material = new THREE.MeshLambertMaterial({ flatShading: true });

  const margens = camada.rios.flatMap((r) => r.pontos);
  const longeDosRios = (x, y) => margens.every(([a, b]) => Math.abs(a - x) + Math.abs(b - y) > 6);

  // Clareiras em volta das construções e ao longo do caminho de algumas criaturas.
  const passagens = trilhas.flatMap(({ pontos, clareira }) => suavizarLinha(pontos, true, 8).map(([x, y]) => [x, y, clareira]));
  const livre = (x, y) =>
    sitios.every((s) => Math.hypot(s.x - x, s.y - y) > s.raio + 3) &&
    passagens.every(([a, b, folga]) => Math.hypot(a - x, b - y) > folga);

  for (const floresta of camada.florestas) {
    const contorno = suavizarLinha(floresta.pontos, true, 4);
    const xs = contorno.map((p) => p[0]);
    const ys = contorno.map((p) => p[1]);
    const passo = 7.4 / Math.sqrt(floresta.densidade);
    const lugares = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += passo) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += passo) {
        const px = x + (sorteio() - 0.5) * passo * 0.95;
        const py = y + (sorteio() - 0.5) * passo * 0.95;
        const porte = 0.75 + sorteio() * 0.55;
        const tom = sorteio();
        if (!dentroDoPoligono(px, py, contorno)) continue;
        if (grade.amostrar(camada.distancia, px, py) < 5 || !longeDosRios(px, py) || !livre(px, py)) continue;
        const h = alturaEm(px, py);
        if (h > 3.4) continue; // acima da linha das árvores
        lugares.push([px, py, h, porte, tom]);
      }
    }
    if (!lugares.length) continue;
    const malha = new THREE.InstancedMesh(geometriaArvore(floresta.tipo), material, lugares.length);
    lugares.forEach(([x, y, h, porte, tom], i) => {
      giro.setFromAxisAngle(eixo, tom * Math.PI * 2);
      const p = paraCena(x, y);
      p.y = h - 0.08;
      matriz.compose(p, giro, new THREE.Vector3(porte, porte * (0.85 + tom * 0.4), porte));
      malha.setMatrixAt(i, matriz);
      cor.set(CORES_ARVORE[floresta.tipo] ?? CORES_ARVORE.folhosa);
      cor.offsetHSL((tom - 0.5) * 0.04, 0, (tom - 0.5) * 0.1);
      malha.setColorAt(i, cor);
    });
    malha.castShadow = true;
    malha.receiveShadow = true;
    malha.userData.eras = floresta.eras;
    malha.name = floresta.nome;
    grupo.add(malha);
  }
  return grupo;
}

/* ---------- contorno da costa ---------- */

// Traço de pena onde o relevo toca a água. Como depende só da altura,
// acompanha a costa de cada era e o afundamento das terras.
function contornarCosta(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vAltura;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAltura = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAltura;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float traco = 1.0 - smoothstep(0.075, 0.075 + fwidth(vAltura), vAltura);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.03, 0.035), traco * 0.85);`,
      );
  };
  return material;
}

// Prepara o material para se desvanecer. Sem isto, ligar a transparência no meio de um evento
// obrigaria o navegador a compilar o material de novo, e a animação daria um tranco.
function permitirVeu(material) {
  const anterior = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderizador) => {
    anterior.call(material, shader, renderizador);
    shader.fragmentShader = `#undef OPAQUE\n${shader.fragmentShader}`;
  };
  material.customProgramCacheKey = () => `veu ${anterior}`;
}

/* ---------- mar ---------- */

// `base`: limites do bloco principal; o papel do mar continua de um bloco para o outro sem emenda.
function criarMar(grade, texturaMar, texturaProfundidade, base) {
  const [folhaX, folhaY] = [(base.leste - base.oeste) / 7, (base.sul - base.norte) / 5.4]; // milhas de uma folha de papel
  const uniformes = {
    escalaPapel: { value: new THREE.Vector2(grade.largura / folhaX, grade.altura / folhaY) },
    origemPapel: {
      value: new THREE.Vector2((grade.limites.oeste - base.oeste) / folhaX, (base.sul - grade.limites.sul) / folhaY),
    },
    papel: { value: texturaMar },
    temPapel: { value: texturaMar ? 1 : 0 },
    profundidade: { value: texturaProfundidade },
    corRasa: { value: new THREE.Color() },
    corFunda: { value: new THREE.Color() },
    corTinta: { value: new THREE.Color() },
  };
  const material = new THREE.MeshLambertMaterial();
  // Mantém luz e sombra do Three.js e troca só a cor de base.
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformes);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMapa;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMapa = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vMapa;
        uniform sampler2D papel;
        uniform vec2 escalaPapel;
        uniform vec2 origemPapel;
        uniform float temPapel;
        uniform sampler2D profundidade;
        uniform vec3 corRasa;
        uniform vec3 corFunda;
        uniform vec3 corTinta;
        // Linha a "centro" milhas da costa, com espessura estável em qualquer zoom.
        float linhaDagua(float milhas, float centro, float meia) {
          float borda = fwidth(milhas) + 0.0001;
          float traco = 1.0 - smoothstep(meia, meia + borda, abs(milhas - centro));
          return traco * min(1.0, meia * 2.5 / borda);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float milhas = texture2D(profundidade, vMapa).r * 80.0;
        vec3 agua = mix(corRasa, corFunda, smoothstep(0.0, 62.0, milhas));
        float tinta = 0.0;
        tinta += linhaDagua(milhas, 5.0, 0.55) * 0.75;
        tinta += linhaDagua(milhas, 11.0, 0.45) * 0.55;
        tinta += linhaDagua(milhas, 19.0, 0.40) * 0.40;
        tinta += linhaDagua(milhas, 29.0, 0.35) * 0.28;
        tinta += linhaDagua(milhas, 42.0, 0.30) * 0.18;
        agua = mix(agua, corTinta, clamp(tinta, 0.0, 1.0));
        vec3 grao = texture2D(papel, vMapa * escalaPapel + origemPapel).rgb;
        agua *= mix(vec3(1.0), grao, temPapel);
        diffuseColor.rgb = agua;`,
      );
  };
  const malha = new THREE.Mesh(
    new THREE.PlaneGeometry(grade.largura / MILHAS_POR_UNIDADE, grade.altura / MILHAS_POR_UNIDADE),
    material,
  );
  malha.rotation.x = -Math.PI / 2;
  malha.receiveShadow = true;
  malha.name = 'mar';
  return { malha, uniformes };
}

/* ---------- moldura e rosa dos ventos ---------- */

function criarMoldura({ oeste, leste, norte, sul }) {
  const margem = 9; // unidades da cena
  const lx = (leste - oeste) / MILHAS_POR_UNIDADE;
  const lz = (sul - norte) / MILHAS_POR_UNIDADE;
  const tela = document.createElement('canvas');
  const k = 2048 / 268; // pixels por unidade
  tela.width = Math.round((lx + margem * 2) * k);
  tela.height = Math.round((lz + margem * 2) * k);
  const ctx = tela.getContext('2d');
  const m = margem * k;

  function pintar(cores) {
    ctx.fillStyle = cores.papelMoldura;
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.strokeStyle = cores.tinta;
    ctx.fillStyle = cores.tinta;
    ctx.lineWidth = 2;
    const faixa = 2.2 * k;
    const f0 = m - faixa * 1.35;
    const f1 = f0 + faixa;
    ctx.strokeRect(f0, f0, tela.width - 2 * f0, tela.height - 2 * f0);
    ctx.strokeRect(f1, f1, tela.width - 2 * f1, tela.height - 2 * f1);
    ctx.lineWidth = 5;
    ctx.strokeRect(m * 0.32, m * 0.32, tela.width - m * 0.64, tela.height - m * 0.64);
    // Régua: cada trecho cheio ou vazio vale 100 milhas.
    const cem = (100 / MILHAS_POR_UNIDADE) * k;
    for (let i = 0; i * cem < lx * k; i += 2) {
      const w = Math.min(cem, lx * k - i * cem);
      ctx.fillRect(m + i * cem, f0, w, faixa);
      ctx.fillRect(m + i * cem, tela.height - f1, w, faixa);
    }
    for (let i = 0; i * cem < lz * k; i += 2) {
      const h = Math.min(cem, lz * k - i * cem);
      ctx.fillRect(f0, m + i * cem, faixa, h);
      ctx.fillRect(tela.width - f1, m + i * cem, faixa, h);
    }
  }

  const textura = new THREE.CanvasTexture(tela);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 8;
  const grupo = new THREE.Group();
  const folha = new THREE.Mesh(
    new THREE.PlaneGeometry(lx + margem * 2, lz + margem * 2),
    new THREE.MeshLambertMaterial({ map: textura }),
  );
  folha.rotation.x = -Math.PI / 2;
  folha.position.y = -0.25;
  folha.receiveShadow = true;
  const borda = new THREE.Mesh(
    new THREE.BoxGeometry(lx + margem * 2, 2.4, lz + margem * 2),
    new THREE.MeshLambertMaterial(),
  );
  borda.position.y = -1.7;
  grupo.add(folha, borda);
  return { grupo, textura, borda, pintar };
}

function criarRosa(paraCena) {
  const n = 512;
  const tela = document.createElement('canvas');
  tela.width = tela.height = n;
  const ctx = tela.getContext('2d');

  function pintar(cores) {
    ctx.clearRect(0, 0, n, n);
    ctx.save();
    ctx.translate(n / 2, n / 2);
    ctx.strokeStyle = cores.rosaCheia;
    ctx.lineWidth = 3;
    for (const r of [96, 150, 158]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Cada ponta tem uma metade cheia e outra clara.
    const ponta = (angulo, comprimento, largura, cor) => {
      ctx.save();
      ctx.rotate(angulo);
      for (const lado of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(lado * largura, -largura);
        ctx.lineTo(0, -comprimento);
        ctx.closePath();
        ctx.fillStyle = lado < 0 ? cor : cores.rosaClara;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };
    for (let i = 0; i < 4; i++) ponta(Math.PI / 4 + (i * Math.PI) / 2, 128, 22, cores.rosaCheia);
    for (let i = 0; i < 4; i++) ponta((i * Math.PI) / 2, 186, 30, i === 0 ? cores.destaque : cores.rosaCheia);
    ctx.fillStyle = cores.rosaCheia;
    ctx.font = '600 46px "Palatino Linotype", Palatino, "Book Antiqua", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [['N', 0, -218], ['L', 218, 0], ['S', 0, 220], ['O', -218, 0]].forEach(([letra, x, y]) => ctx.fillText(t(letra), x, y));
    ctx.restore();
  }

  const textura = new THREE.CanvasTexture(tela);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 8;
  const malha = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshLambertMaterial({ map: textura, transparent: true, depthWrite: false }),
  );
  malha.rotation.x = -Math.PI / 2;
  const p = paraCena(90, 1010);
  malha.position.set(p.x, 0.03, p.z);
  malha.renderOrder = 1;
  return { malha, textura, pintar };
}

/* ---------- saia: fecha a lateral onde a terra é cortada pela borda do mapa ---------- */

function criarSaia(grade) {
  const { colunas, linhas } = grade;
  const contorno = [];
  for (let c = 0; c < colunas; c++) contorno.push(c);
  for (let l = 1; l < linhas; l++) contorno.push(l * colunas + colunas - 1);
  for (let c = colunas - 2; c >= 0; c--) contorno.push((linhas - 1) * colunas + c);
  for (let l = linhas - 2; l >= 0; l--) contorno.push(l * colunas);

  const vertices = new Float32Array(contorno.length * 6);
  const indices = [];
  for (let i = 0; i + 1 < contorno.length; i++) {
    indices.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setIndex(indices);
  geometria.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  const malha = new THREE.Mesh(
    geometria,
    new THREE.MeshLambertMaterial({ color: '#b39a68', flatShading: true, side: THREE.DoubleSide, forceSinglePass: true }),
  );

  function atualizar(relevo) {
    contorno.forEach((i, k) => {
      const x = relevo[i * 3];
      const z = relevo[i * 3 + 2];
      vertices.set([x, Math.max(relevo[i * 3 + 1], 0), z, x, -0.3, z], k * 6);
    });
    geometria.attributes.position.needsUpdate = true;
    geometria.computeBoundingSphere();
  }
  return { malha, atualizar };
}

/* ---------- terreno completo ---------- */

async function carregarImagem(caminho) {
  try {
    return await new THREE.ImageLoader().loadAsync(caminho);
  } catch {
    // Sem o arquivo de textura, o mapa continua com cor lisa.
    console.warn(`Textura não encontrada: ${caminho}. Usando cor lisa.`);
    return null;
  }
}

/** Devolve a vez ao navegador entre dois trabalhos longos, para a página não parecer travada. */
export const respirar = () => globalThis.scheduler?.yield?.() ?? new Promise((pronto) => setTimeout(pronto));

const contem = ({ oeste, leste, norte, sul }, x, y) => x >= oeste && x <= leste && y >= norte && y <= sul;

// Menor retângulo com os dois dentro. Os blocos ficam lado a lado, com o mesmo norte e o mesmo sul.
const unir = (a, b) => ({
  oeste: Math.min(a.oeste, b.oeste),
  leste: Math.max(a.leste, b.leste),
  norte: Math.min(a.norte, b.norte),
  sul: Math.max(a.sul, b.sul),
});

/** Limites do mapa em uma era: o bloco principal mais os que existem nela. Recebe o "meta" de relevo.json. */
export const limitesDaEra = ({ limites, blocos = [] }, era) =>
  blocos.filter((bloco) => bloco.eras.includes(era)).reduce((soma, bloco) => unir(soma, bloco.limites), limites);

// Um pedaço do mapa, com malha, mar e pintura próprios.
async function criarBloco({ limites, celula, semente, dados, base, paraCena, papel, texturaMar, larguraCarta, anisotropia, sitios, trilhas }) {
  const grade = new Grade(limites, celula);
  const parte = grade.largura / (base.leste - base.oeste);

  // Vértices levemente fora do lugar: quebra o aspecto de tabuleiro do low-poly.
  const sorteio = criarSorteio(semente);
  const posicoes = new Float32Array(grade.total * 2);
  for (let l = 0; l < grade.linhas; l++) {
    for (let c = 0; c < grade.colunas; c++) {
      const i = l * grade.colunas + c;
      const naBordaX = c === 0 || c === grade.colunas - 1;
      const naBordaY = l === 0 || l === grade.linhas - 1;
      const jx = (sorteio() - 0.5) * 0.62;
      const jy = (sorteio() - 0.5) * 0.62;
      posicoes[i * 2] = limites.oeste + (c + (naBordaX ? 0 : jx)) * grade.dx;
      posicoes[i * 2 + 1] = limites.norte + (l + (naBordaY ? 0 : jy)) * grade.dy;
    }
  }

  const camadas = [];
  for (const [ordem, ficha] of dados.entries()) {
    await respirar();
    const camada = prepararCamada(ficha, ordem);
    camada.distancia = calcularDistancia(camada, grade);
    camada.alturas = calcularAlturas(camada, grade, posicoes, camada.distancia, semente + ordem * 7);
    aplainar(camada, grade, posicoes, sitios);
    camada.nevados = marcarNeve(camada, posicoes);
    camada.dentroDeLago = marcarLagos(camada, grade);
    camada.submersao = 1; // 0 = emersa, 1 = no fundo do mar
    // Vértices que esta camada pode mover: os que ela ergue acima do fundo.
    camada.regiao = Uint32Array.from(camada.alturas.keys()).filter((k) => camada.alturas[k] > FUNDO_MINIMO);
    camadas.push(camada);
  }

  // A floresta usa o solo mais alto entre a própria camada e o continente.
  for (const [i, camada] of camadas.entries()) {
    await respirar();
    const solo = (x, y) =>
      Math.max(grade.amostrar(camada.alturas, x, y), grade.amostrar(camadas[0].alturas, x, y));
    camada.arvores = semearFlorestas(camada, grade, paraCena, solo, sitios, trilhas, semente + 50 + i);
  }
  await respirar();

  /* malha do relevo */
  const vertices = new Float32Array(grade.total * 3);
  const uvs = new Float32Array(grade.total * 2);
  const cores = new Float32Array(grade.total * 3);
  const alturas = new Float32Array(grade.total).fill(NaN); // NaN: ainda não calculada
  for (let i = 0; i < grade.total; i++) {
    const p = paraCena(posicoes[i * 2], posicoes[i * 2 + 1]);
    vertices[i * 3] = p.x;
    vertices[i * 3 + 2] = p.z;
    uvs[i * 2] = (posicoes[i * 2] - limites.oeste) / grade.largura;
    uvs[i * 2 + 1] = 1 - (posicoes[i * 2 + 1] - limites.norte) / grade.altura;
  }
  const indices = new Uint32Array((grade.colunas - 1) * (grade.linhas - 1) * 6);
  let q = 0; // cada quadrado da malha ocupa seis índices: dois triângulos
  for (let l = 0; l + 1 < grade.linhas; l++) {
    for (let c = 0; c + 1 < grade.colunas; c++) {
      const a = l * grade.colunas + c;
      const b = a + 1;
      const d = a + grade.colunas;
      const e = d + 1;
      // Diagonal alternada ao acaso, para os triângulos não formarem listras.
      if (acaso2(c, l, semente) > 0.5) indices.set([a, d, b, b, d, e], q);
      else indices.set([a, d, e, a, e, b], q);
      q += 6;
    }
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setIndex(new THREE.BufferAttribute(indices, 1));
  geometria.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometria.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometria.setAttribute('color', new THREE.BufferAttribute(cores, 3));

  await respirar();
  const carta = criarCarta(grade, papel, larguraCarta, parte);
  const texturaCarta = new THREE.CanvasTexture(carta.tela);
  texturaCarta.colorSpace = THREE.SRGBColorSpace;
  texturaCarta.anisotropy = anisotropia;
  const malha = new THREE.Mesh(
    geometria,
    contornarCosta(new THREE.MeshLambertMaterial({ map: texturaCarta, vertexColors: true, flatShading: true })),
  );
  malha.castShadow = true;
  malha.receiveShadow = true;
  malha.name = 'relevo';
  malha.frustumCulled = false; // está sempre à vista; dispensa refazer os limites quando a terra afunda

  // Altura exata do triângulo desenhado em um ponto. Os vértices ficam até um terço de quadrado
  // fora do lugar, então o triângulo pode ser de um quadrado vizinho.
  const VIZINHOS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  function pisoEm(x, y) {
    const c = Math.floor((x - limites.oeste) / grade.dx);
    const l = Math.floor((y - limites.norte) / grade.dy);
    for (const [dc, dl] of VIZINHOS) {
      const [coluna, linha] = [c + dc, l + dl];
      if (coluna < 0 || linha < 0 || coluna > grade.colunas - 2 || linha > grade.linhas - 2) continue;
      const inicio = (linha * (grade.colunas - 1) + coluna) * 6;
      for (let k = inicio; k < inicio + 6; k += 3) {
        const [i, j, m] = [indices[k], indices[k + 1], indices[k + 2]];
        const [ax, ay] = [posicoes[i * 2], posicoes[i * 2 + 1]];
        const [bx, by] = [posicoes[j * 2] - ax, posicoes[j * 2 + 1] - ay];
        const [cx, cy] = [posicoes[m * 2] - ax, posicoes[m * 2 + 1] - ay];
        const area = bx * cy - cx * by;
        const u = ((x - ax) * cy - cx * (y - ay)) / area;
        const v = (bx * (y - ay) - (x - ax) * by) / area;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) return alturas[i] * (1 - u - v) + alturas[j] * u + alturas[m] * v;
      }
    }
    return grade.amostrar(alturas, x, y); // fora da malha
  }

  /* mar */
  const dadosProfundidade = new Uint8Array(grade.total);
  const texturaProfundidade = new THREE.DataTexture(
    dadosProfundidade,
    grade.colunas,
    grade.linhas,
    THREE.RedFormat,
  );
  texturaProfundidade.unpackAlignment = 1;
  texturaProfundidade.minFilter = texturaProfundidade.magFilter = THREE.LinearFilter;
  const mar = criarMar(grade, texturaMar, texturaProfundidade, base);
  const meio = paraCena((limites.oeste + limites.leste) / 2, (limites.norte + limites.sul) / 2);
  mar.malha.position.set(meio.x, 0, meio.z);

  await respirar();
  const saia = criarSaia(grade);
  const grupo = new THREE.Group();
  grupo.add(malha, saia.malha, mar.malha, ...camadas.map((c) => c.arvores));

  const desvanecem = camadas.some((c) => c.some === 'veu')
    ? [malha, saia.malha, ...camadas.flatMap((c) => c.arvores.children)]
    : [];
  for (const material of new Set(desvanecem.map((peca) => peca.material))) permitirVeu(material);
  let veu = 0; // 1 = o bloco se desvaneceu; ver "some" em submergir
  let veuGravado = 0;

  // Enquanto o bloco se desvanece, só a profundidade do mar muda; as alturas ficam como estão.
  function gravarVeu() {
    veuGravado = veu;
    for (let i = 0; i < grade.total; i++) gravarProfundidade(i, alturas[i]);
    texturaProfundidade.needsUpdate = true;
  }

  function gravarProfundidade(i, h) {
    // A textura começa embaixo (v = 0), por isso a linha é invertida.
    const coluna = i % grade.colunas;
    const linha = (i - coluna) / grade.colunas;
    const visivel = h + (FUNDO_MINIMO - h) * veu;
    dadosProfundidade[(grade.linhas - 1 - linha) * grade.colunas + coluna] = limitar((-visivel / DECLIVE) * (255 / 80), 0, 255);
  }

  // Junta as camadas emersas: em cada vértice vale o solo mais alto.
  // Enquanto uma terra afunda, isto roda a cada quadro: só os vértices que mudaram são refeitos.
  // Com `movida`, só olha a região dessa camada.
  function reconstruir(movida) {
    if (movida?.some === 'veu' && veu < 1 && veuGravado < 1) {
      gravarVeu();
      return;
    }
    const ativas = camadas.filter((c) => c.submersao < 1);
    const fundos = ativas.map((c) => (c.some === 'veu' ? 0 : c.submersao * PROFUNDIDADE_AFUNDAR));
    const comLagos = ativas.filter((c) => c.dentroDeLago);
    const regiao = movida?.regiao;
    const quantos = regiao ? regiao.length : grade.total;
    for (let n = 0; n < quantos; n++) {
      const i = regiao ? regiao[n] : n;
      let h = FUNDO_MINIMO;
      let gelo = false;
      for (let k = 0; k < ativas.length; k++) {
        const altura = ativas[k].alturas[i] - fundos[k];
        if (altura > h) {
          h = altura;
          gelo = ativas[k].gelo || ativas[k].nevados?.[i];
        }
      }
      // O lago de uma camada também corta a terra das outras. Se ela afunda, a terra volta aos poucos.
      for (const c of comLagos) {
        if (c.dentroDeLago[i]) h = Math.min(h, c.alturas[i] + c.submersao * PROFUNDIDADE_AFUNDAR);
      }
      h = Math.fround(h);
      if (h === alturas[i]) continue;
      alturas[i] = h;
      vertices[i * 3 + 1] = h;
      gravarProfundidade(i, h);
      if (gelo) {
        // Clareia o pergaminho até um branco azulado.
        cores[i * 3] = 1.3;
        cores[i * 3 + 1] = 1.66;
        cores[i * 3 + 2] = 2.6;
        continue;
      }
      // Aguada de altitude: encosta parda, cume claro.
      const pardo = suave((h - 0.9) / 2.2);
      const cume = suave((h - 4.3) / 1.6);
      cores[i * 3] = 1 - 0.3 * pardo + 0.75 * cume;
      cores[i * 3 + 1] = 1 - 0.4 * pardo + 0.95 * cume;
      cores[i * 3 + 2] = 1 - 0.42 * pardo + 1.35 * cume;
    }
    if (veu !== veuGravado) gravarVeu();
    saia.atualizar(vertices);
    for (const atributo of [geometria.attributes.position, geometria.attributes.color]) {
      if (regiao) atributo.addUpdateRange(regiao[0] * 3, (regiao.at(-1) - regiao[0] + 1) * 3);
      else atributo.addUpdateRange(0, atributo.array.length);
      atributo.needsUpdate = true;
    }
    texturaProfundidade.needsUpdate = true;
  }

  function submergir(camada, valor) {
    camada.submersao = limitar(valor, 0, 1);
    camada.nivel = Math.pow(camada.submersao, 1 / RITMO_AFUNDAR);
    camada.arvores.visible = camada.submersao < 1;
    // "some": "veu" — em vez de afundar, a terra se desvanece e deixa o mar no lugar.
    if (camada.some === 'veu') {
      veu = camada.submersao;
      for (const peca of desvanecem) {
        peca.material.opacity = 1 - veu;
        peca.material.transparent = veu > 0;
        if (peca !== saia.malha) peca.castShadow = veu < 0.5;
      }
      return;
    }
    camada.arvores.position.y = -camada.submersao * PROFUNDIDADE_AFUNDAR;
  }

  // Rios, aguadas e matas que só existem em algumas eras.
  function vestirEra(naEra) {
    for (const camada of camadas) {
      for (const mata of camada.arvores.children) mata.visible = naEra(mata.userData);
    }
    carta.pintar(camadas.filter(naEra), naEra);
    texturaCarta.needsUpdate = true;
  }

  function definirCores(cores) {
    mar.uniformes.corRasa.value.set(cores.marRaso);
    mar.uniformes.corFunda.value.set(cores.marFundo);
    mar.uniformes.corTinta.value.set(cores.tintaMar);
  }

  for (const camada of camadas) submergir(camada, 1);

  return {
    grupo,
    malha,
    limites,
    camadas,
    submergir,
    reconstruir,
    vestirEra,
    definirCores,
    solo: pisoEm,
    alturaDaCamada: (camada, x, y) => grade.amostrar(camada.alturas, x, y),
    get veu() {
      return veu;
    },
  };
}

/** `carregar` busca o JSON de um bloco. */
export async function criarTerreno(relevo, { carregar, larguraCarta = 4096, anisotropia = 8, sitios = [], trilhas = [], simples = false } = {}) {
  const { limites: base, celula, celulaSimples = celula, semente, texturas, blocos: outros = [] } = relevo.meta;
  const centro = { x: (base.oeste + base.leste) / 2, y: (base.norte + base.sul) / 2 };
  const paraCena = (x, y) =>
    new THREE.Vector3((x - centro.x) / MILHAS_POR_UNIDADE, 0, (y - centro.y) / MILHAS_POR_UNIDADE);

  const [papel, imagemMar] = await Promise.all([
    carregarImagem(texturas.terra),
    carregarImagem(texturas.mar),
  ]);
  let texturaMar = null;
  if (imagemMar) {
    texturaMar = new THREE.Texture(imagemMar);
    texturaMar.wrapS = texturaMar.wrapT = THREE.RepeatWrapping;
    texturaMar.colorSpace = THREE.SRGBColorSpace;
    texturaMar.anisotropy = anisotropia;
    texturaMar.needsUpdate = true;
  }

  const comum = { base, paraCena, papel, texturaMar, anisotropia, sitios, trilhas };
  const principal = await criarBloco({
    ...comum,
    limites: base,
    celula: simples ? celulaSimples : celula,
    semente,
    dados: relevo.camadas,
    larguraCarta,
  });
  const blocos = [principal]; // só os já carregados
  const rosa = criarRosa(paraCena);
  const grupo = new THREE.Group();
  grupo.add(principal.grupo, rosa.malha);

  let cores = null;
  let limites = base; // o que está emoldurado agora
  let troca = null; // mudança de era em andamento
  let naEraAtual = () => true;
  let alterado = false; // o relevo mudou fora de atualizar()

  async function carregarBloco(ficha) {
    try {
      const { camadas } = await carregar(ficha.arquivo);
      const bloco = await criarBloco({
        ...comum,
        limites: ficha.limites,
        celula: simples ? (ficha.celulaSimples ?? ficha.celula) : ficha.celula,
        semente,
        dados: camadas,
        larguraCarta: Math.round((larguraCarta * (ficha.limites.leste - ficha.limites.oeste)) / (base.leste - base.oeste)),
      });
      bloco.eras = ficha.eras;
      bloco.grupo.visible = false;
      // Fica fora da conta quando a câmera olha para o outro lado do mapa.
      const { oeste, leste, norte, sul } = ficha.limites;
      const canto = paraCena(oeste, norte);
      const meio = paraCena((oeste + leste) / 2, (norte + sul) / 2);
      bloco.malha.geometry.boundingSphere = new THREE.Sphere(meio, canto.distanceTo(meio) + PROFUNDIDADE_AFUNDAR);
      bloco.malha.frustumCulled = true;
      if (cores) bloco.definirCores(cores);
      bloco.reconstruir();
      blocos.push(bloco);
      grupo.add(bloco.grupo);
      return true;
    } catch (erro) {
      console.error(erro);
      ficha.pronto = null; // na próxima escolha, tenta de novo
      return false;
    }
  }

  const naMesa = (bloco, naEra) => bloco === principal || naEra(bloco);
  const blocoEm = (x, y) => blocos.find((b) => b !== principal && b.grupo.visible && contem(b.limites, x, y)) ?? principal;
  const algumaCamada = (fn) => blocos.some((bloco) => bloco.camadas.some((camada) => fn(camada, bloco)));

  /* A moldura abraça os blocos da era. Cada tamanho é desenhado uma vez. */
  const molduras = new Map();
  function emoldurar(novos) {
    const chave = JSON.stringify(novos);
    if (!molduras.has(chave)) {
      const moldura = criarMoldura(novos);
      const meio = paraCena((novos.oeste + novos.leste) / 2, (novos.norte + novos.sul) / 2);
      moldura.grupo.position.set(meio.x, 0, meio.z);
      molduras.set(chave, { ...moldura, limites: novos });
      grupo.add(moldura.grupo);
      if (cores) colorirMoldura(moldura);
    }
    for (const [qual, moldura] of molduras) moldura.grupo.visible = qual === chave;
    limites = molduras.get(chave).limites;
  }
  function colorirMoldura(moldura) {
    moldura.borda.material.color.set(cores.bordaMoldura);
    moldura.pintar(cores);
    moldura.textura.needsUpdate = true;
  }

  // Pinta os mapas da era e põe ou tira da mesa os blocos que não são de todas.
  // Devolve os passos, para a troca de era fazer um por quadro: cada pintura é demorada.
  function passosDeVestir(naEra) {
    const presentes = blocos.filter((bloco) => naMesa(bloco, naEra));
    return [
      ...presentes.map((bloco) => () => bloco.vestirEra(naEra)),
      () => {
        for (const bloco of blocos) bloco.grupo.visible = presentes.includes(bloco);
        emoldurar(presentes.reduce((soma, bloco) => unir(soma, bloco.limites), base));
      },
    ];
  }

  return {
    grupo,
    centro,
    paraCena,

    /** Limites do mapa mostrado agora, em milhas. O objeto só é outro quando eles mudam. */
    get limites() {
      return limites;
    },

    limitesDaEra: (era) => limitesDaEra(relevo.meta, era),

    /** Converte um ponto da cena para milhas. */
    emMilhas: ({ x, z }) => ({ x: x * MILHAS_POR_UNIDADE + centro.x, y: z * MILHAS_POR_UNIDADE + centro.y }),

    /** Altura visível (na cena) de um ponto em milhas. */
    alturaEm: (x, y) => Math.max(0, blocoEm(x, y).solo(x, y)),

    /** Como alturaEm, mas negativa debaixo d'água. */
    soloEm: (x, y) => blocoEm(x, y).solo(x, y),

    /** Floresta daquele ponto, ou null. É `silenciosa` nas eras em que nenhum pássaro canta nela. */
    florestaEm(x, y) {
      for (const camada of blocoEm(x, y).camadas) {
        if (!naEraAtual(camada)) continue;
        const floresta = camada.florestas.find((f) => naEraAtual(f) && dentroDoPoligono(x, y, f.pontos));
        if (floresta) return { silenciosa: Boolean(floresta.silenciosa) && naEraAtual({ eras: floresta.silenciosa }) };
      }
      return null;
    },

    /** true se havia terra ali nesta era e um evento a afundou. */
    perdido(x, y) {
      const bloco = blocoEm(x, y);
      return (
        bloco.solo(x, y) <= 0 &&
        bloco.camadas.some((c) => naEraAtual(c) && c.submersao > 0 && bloco.alturaDaCamada(c, x, y) > 0)
      );
    },

    /** Carrega os blocos que a era usa. Chamar antes de definirEra. Devolve false se algum não veio. */
    async prepararEra(era) {
      const pedidos = outros.filter((ficha) => ficha.eras.includes(era)).map((ficha) => (ficha.pronto ??= carregarBloco(ficha)));
      return (await Promise.all(pedidos)).every(Boolean);
    },

    /**
     * Mostra só as camadas da era (0, 1, 2 ou 3).
     * Com duração (em segundos), as terras que saem afundam e depois as novas se erguem.
     */
    definirEra(era, duracao = 0) {
      const naEra = (item) => !item.eras || item.eras.includes(era);
      naEraAtual = naEra;
      if (duracao > 0) {
        troca = { naEra, duracao, passos: null };
        return;
      }
      troca = null;
      for (const passo of passosDeVestir(naEra)) passo();
      for (const bloco of blocos) {
        for (const camada of bloco.camadas) bloco.submergir(camada, naEra(camada) ? 0 : 1);
        bloco.reconstruir();
      }
      alterado = true;
    },

    /** Avança a mudança de era. Devolve true se o relevo mudou desde a última chamada. */
    atualizar(dt) {
      const mudou = alterado;
      alterado = false;
      if (!troca) return mudou;
      const { naEra, duracao } = troca;
      // Move as camadas que passam no teste; devolve false se não havia nenhuma.
      const mover = (sentido, teste) => {
        let moveu = false;
        for (const bloco of blocos) {
          for (const camada of bloco.camadas.filter(teste)) {
            const nivel = limitar(camada.nivel + (sentido * dt) / duracao, 0, 1);
            bloco.submergir(camada, Math.pow(nivel, RITMO_AFUNDAR));
            bloco.reconstruir(camada);
            moveu = true;
          }
        }
        return moveu;
      };
      if (mover(1, (c) => !naEra(c) && c.submersao < 1)) return true;
      // Troca a pintura quando não há nada em movimento.
      troca.passos ??= passosDeVestir(naEra);
      if (troca.passos.length) {
        troca.passos.shift()();
        return true;
      }
      if (mover(-1, (c) => naEra(c) && c.submersao > 0)) return true;
      troca = null;
      return true; // um último quadro, já sem transição
    },

    /** true enquanto uma terra afunda ou se ergue. */
    emTransicao: () => troca !== null,

    /** true se um evento afundou, ao menos em parte, uma terra desta era. */
    alagado: () => algumaCamada((c) => naEraAtual(c) && c.submersao > 0),

    // Um bloco ainda não carregado diz as suas camadas na ficha, em "meta".
    temCamada: (id, era) =>
      algumaCamada((c) => c.id === id && c.eras.includes(era)) ||
      outros.some((ficha) => ficha.eras.includes(era) && ficha.camadas?.includes(id)),

    /** Quanto a terra naquele ponto se desvaneceu, de 0 a 1. Ver "some" em submergir. */
    veuEm: (x, y) => blocoEm(x, y).veu,

    /** Afunda ou ergue uma camada, com as que a acompanham: 0 = emersa, 1 = submersa. */
    definirSubmersao(id, valor) {
      for (const bloco of blocos) {
        for (const camada of bloco.camadas) {
          if ((camada.id !== id && camada.acompanha !== id) || camada.submersao === valor) continue;
          // Quem acompanha só se move na era em que existe.
          if (!naEraAtual(camada)) continue;
          troca = null;
          bloco.submergir(camada, valor);
          bloco.reconstruir(camada);
          alterado = true;
        }
      }
    },

    /** Aplica as cores do tema claro ou escuro. */
    definirCores(novas) {
      cores = novas;
      for (const bloco of blocos) bloco.definirCores(cores);
      for (const moldura of molduras.values()) colorirMoldura(moldura);
      rosa.pintar(cores);
      rosa.textura.needsUpdate = true;
    },
  };
}
