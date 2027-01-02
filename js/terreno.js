// Terreno: transforma dados/relevo.json em montanhas, mar, rios e florestas.
// As formas saem daqui; as cores e os detalhes, de js/aparencia.js.
//
// Coordenadas dos dados: milhas a partir da Vila dos Hobbits (x = leste, y = sul).
// Coordenadas da cena:   1 unidade = 10 milhas, com o centro do bloco principal na origem.
//
// O mapa é feito de blocos lado a lado. O principal está sempre lá; os de meta.blocos
// têm arquivo próprio e só são carregados quando uma era deles é escolhida.

import * as THREE from 'three';
import {
  ABA,
  corDaArvore,
  criarMaterialDaAgua,
  criarMaterialDaMata,
  criarMaterialDoSolo,
  criarRuido,
  geometriaDaArvore,
  INCLINACAO_MAXIMA,
} from './aparencia.js';
import { criarEncostas, pisoDoQuadrado } from './encostas.js';
import { t } from './idioma.js';
import { criarTinta } from './tinta.js';

export const MILHAS_POR_UNIDADE = 10;
export const ERAS = [0, 1, 2, 3]; // 0 = Anos das Árvores

const ALCANCE_COSTA = 50; // milhas em que a distância até a costa é calculada; mais longe, o mar tem uma cor só
const DECLIVE = 0.06; // altura ganha (ou perdida) por milha a partir da costa
const LARGURA_PASSO = 13; // milhas, de cada lado da linha de um passo entre montanhas
const FUNDO_PASSO = 0.3; // parte da altura da serra que sobra no meio dele
const FUNDO_MINIMO = -5;
const PROFUNDIDADE_AFUNDAR = 16; // o suficiente para cobrir o pico mais alto
const RITMO_AFUNDAR = 1.8; // > 1: começa devagar, para se ver a água avançar pelas planícies

/* ---------- utilidades ---------- */

const PARTES_DA_ENCOSTA = 3; // divisões de cada quadrado da malha nas montanhas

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
  pertoDoSegmento([ax, ay], [bx, by], alcance, fn) {
    const { oeste, norte } = this.limites;
    const c0 = limitar(Math.floor((Math.min(ax, bx) - alcance - oeste) / this.dx), 0, this.colunas - 1);
    const c1 = limitar(Math.ceil((Math.max(ax, bx) + alcance - oeste) / this.dx), 0, this.colunas - 1);
    const l0 = limitar(Math.floor((Math.min(ay, by) - alcance - norte) / this.dy), 0, this.linhas - 1);
    const l1 = limitar(Math.ceil((Math.max(ay, by) + alcance - norte) / this.dy), 0, this.linhas - 1);
    const vx = bx - ax;
    const vy = by - ay;
    const quadrado = vx * vx + vy * vy || 1;
    for (let l = l0; l <= l1; l++) {
      for (let c = c0; c <= c1; c++) {
        const i = l * this.colunas + c;
        const x = oeste + c * this.dx;
        const y = norte + l * this.dy;
        const t = limitar(((x - ax) * vx + (y - ay) * vy) / quadrado, 0, 1);
        const ex = x - ax - t * vx;
        const ey = y - ay - t * vy;
        const d = Math.sqrt(ex * ex + ey * ey); // bem mais rápido que Math.hypot
        if (d <= alcance) fn(i, d);
      }
    }
  }

  // Marca com `valor` os pontos dentro do polígono (varredura por linhas).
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

// Cristas: a dobra do ruído forma uma aresta, e cada finura só aparece onde a anterior já é alta.
function crista(x, y, semente) {
  let soma = 0;
  let forca = 0.56;
  let peso = 1;
  for (let oitava = 0; oitava < 4; oitava++) {
    const aresta = 1 - Math.abs(ruido(x, y, semente + oitava * 13) * 2 - 1);
    const parte = aresta * aresta * peso;
    soma += parte * forca;
    peso = Math.min(1, parte * 1.7 + 0.25);
    x *= 2.07;
    y *= 2.07;
    forca *= 0.52;
  }
  return soma;
}

function calcularAlturas(camada, grade, semente) {
  const { distancia } = camada;
  const serra = new Float32Array(grade.total);
  const pico = new Float32Array(grade.total);
  const rio = new Float32Array(grade.total).fill(99);
  const passo = new Float32Array(grade.total).fill(1); // parte do relevo que sobra em uma passagem da serra

  // Percorre uma linha do JSON e acumula o seu efeito nos vértices próximos.
  const aplicar = (pontos, alcance, fn) => {
    for (let i = 0; i + 1 < pontos.length; i++) grade.pertoDoSegmento(pontos[i], pontos[i + 1], alcance, fn);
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
    const d = distancia[k];
    if (d <= 0) {
      alturas[k] = d <= -ALCANCE_COSTA ? FUNDO_MINIMO : d * DECLIVE;
      continue;
    }
    const x = grade.limites.oeste + (k % grade.colunas) * grade.dx;
    const y = grade.limites.norte + Math.floor(k / grade.colunas) * grade.dy;
    const ondulado = ruido(x / 60, y / 60, semente) * 0.5 + ruido(x / 24, y / 24, semente + 1) * 0.3;
    const vale = 0.35 + 0.65 * suave(rio[k] / 15); // o rio corta a serra, mas não os picos nomeados
    let relevo = 0;
    if (serra[k] || pico[k]) {
      // Torce as coordenadas, para as cristas não saírem em linha reta.
      const tx = x + (ruido(x / 34, y / 34, semente + 5) - 0.5) * 26;
      const ty = y + (ruido(x / 34, y / 34, semente + 6) - 0.5) * 26;
      if (serra[k]) relevo = serra[k] * (0.3 + 1.12 * crista(tx / 33, ty / 33, semente + 7)) * vale;
      if (pico[k]) relevo = Math.max(relevo, pico[k] * (0.72 + 0.42 * crista(tx / 20, ty / 20, semente + 9)));
    }
    alturas[k] = Math.min(d * DECLIVE, 0.36) + ondulado * suave(d / 45) * vale + relevo * passo[k] * suave(d / 14);
  }
  camada.alturas = alturas;
  camada.rio = rio;
}

// Luz que chega a cada ponto: menos no fundo dos vales, mais nas cristas. Vai de 0 a 255; 204 é o normal.
function sombrearVales(alturas, grade) {
  const { colunas, linhas, total } = grade;
  const luz = new Uint8Array(total).fill(204);
  const longe = Math.max(1, Math.round(14 / grade.dx));
  const perto = Math.max(1, Math.round(7 / grade.dx));
  const vizinhos = [[-longe, 0], [longe, 0], [0, -longe], [0, longe], [-perto, -perto], [perto, perto], [-perto, perto], [perto, -perto]];
  for (let l = 0; l < linhas; l++) {
    for (let c = 0; c < colunas; c++) {
      const i = l * colunas + c;
      if (alturas[i] <= 0) continue;
      let soma = 0;
      for (const [dc, dl] of vizinhos) {
        soma += Math.max(0, alturas[limitar(l + dl, 0, linhas - 1) * colunas + limitar(c + dc, 0, colunas - 1)]);
      }
      luz[i] = limitar(1 + (alturas[i] - soma / 8) * 0.42, 0.5, 1.22) * 204;
    }
  }
  return luz;
}

/* ---------- carta: as cores das regiões e os rios, pintados vistos de cima ---------- */

const COR_DO_CAMPO = '#a5b06b';

// `parte`: largura do bloco em relação ao principal, para o traço ter a mesma escala em todos.
function criarCarta(grade, larguraPx, parte) {
  const criarTela = (largura) => {
    const tela = document.createElement('canvas');
    tela.width = Math.round(largura);
    tela.height = Math.round((tela.width * grade.altura) / grade.largura);
    return tela;
  };
  const rios = criarTela(larguraPx);
  const regioes = criarTela(512 * parte);
  // As manchas são pintadas pequenas e ampliadas: é isso que faz uma região se fundir à outra.
  const manchas = criarTela(160 * parte);
  const esfumada = criarTela(56 * parte);
  const { oeste, norte } = grade.limites;

  function tracarRio(ctx, { pontos, largura }, extra) {
    const escala = rios.width / grade.largura; // pixels por milha
    const n = pontos.length - 1;
    for (let i = 0; i < n; i++) {
      const curso = 0.14 + 0.86 * Math.sqrt(i / n); // fino na nascente, cheio na foz
      ctx.lineWidth = Math.max(largura + extra, 0.8) * curso * escala;
      ctx.beginPath();
      ctx.moveTo((pontos[i][0] - oeste) * escala, (pontos[i][1] - norte) * escala);
      ctx.lineTo((pontos[i + 1][0] - oeste) * escala, (pontos[i + 1][1] - norte) * escala);
      ctx.stroke();
    }
  }

  function pintarRegioes(camadas, naEra) {
    const ctxManchas = manchas.getContext('2d');
    const k = manchas.width / grade.largura;
    ctxManchas.clearRect(0, 0, manchas.width, manchas.height);
    for (const camada of camadas) {
      for (const { pontos, cor, forca } of camada.regioes.filter(naEra)) {
        ctxManchas.beginPath();
        for (const [x, y] of pontos) ctxManchas.lineTo((x - oeste) * k, (y - norte) * k);
        ctxManchas.closePath();
        ctxManchas.globalAlpha = forca;
        ctxManchas.fillStyle = cor;
        ctxManchas.fill();
      }
    }
    const ctxEsfumada = esfumada.getContext('2d');
    ctxEsfumada.imageSmoothingQuality = 'high';
    ctxEsfumada.clearRect(0, 0, esfumada.width, esfumada.height);
    ctxEsfumada.drawImage(manchas, 0, 0, esfumada.width, esfumada.height);

    const ctx = regioes.getContext('2d');
    ctx.fillStyle = COR_DO_CAMPO;
    ctx.fillRect(0, 0, regioes.width, regioes.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(esfumada, 0, 0, regioes.width, regioes.height);
  }

  // Um canal só: até um quarto do branco é várzea; acima da metade, água.
  function pintarRios(camadas, naEra) {
    const ctx = rios.getContext('2d');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, rios.width, rios.height);
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighten';
    for (const camada of camadas) {
      const daEra = camada.rios.filter(naEra);
      for (const [extra, cor] of [[13, '#0b0b0b'], [9, '#191919'], [5, '#292929'], [0, '#fff']]) {
        ctx.strokeStyle = cor;
        for (const rio of daEra) tracarRio(ctx, rio, extra);
      }
    }
  }

  return {
    regioes,
    rios,
    pintar(camadas, naEra) {
      pintarRegioes(camadas, naEra);
      pintarRios(camadas, naEra);
    },
  };
}

/* ---------- florestas ---------- */

/** Vértices cobertos de neve nos picos com "neve": a fração da altura em que ela começa. */
function marcarNeve(camada, grade) {
  const nevados = camada.picos.filter((pico) => pico.neve);
  if (!nevados.length) return null;
  const marcas = new Uint8Array(grade.total);
  for (const { ponto, altura, raio, neve } of nevados) {
    grade.pertoDoSegmento(ponto, ponto, raio, (i) => {
      const irregular = 0.8 + 0.4 * ruido(i % grade.colunas / 3, Math.floor(i / grade.colunas) / 3, 7);
      if (camada.alturas[i] > altura * neve * irregular) marcas[i] = 1;
    });
  }
  return marcas;
}

const BORDA_SITIO = 10; // milhas entre o chão plano de uma construção e o relevo em volta
const ALCANCE_VISTA = 75; // milhas ao sul de uma construção em que os picos não a encobrem
const LADO_VISTA = 16; // milhas, dos lados da construção, em que a vista se fecha
const RAMPA_VISTA = 0.058; // quanto a linha de visão sobe por milha: um pouco menos que a câmera ao visitar um lugar

// Nível do chão plano de uma construção: o pedido, ou um dos mais baixos que há ali.
function nivelarSitio(camada, grade, { x, y, raio, eras, nivel }) {
  if (!eras.some((era) => camada.eras.includes(era)) || grade.amostrar(camada.alturas, x, y) <= 0) return null;
  const miolo = [];
  grade.pertoDoSegmento([x, y], [x, y], raio, (k) => camada.alturas[k] > 0 && miolo.push(camada.alturas[k]));
  if (!miolo.length) return null;
  return nivel ?? miolo.sort((a, b) => a - b)[Math.floor(miolo.length * 0.25)];
}

// Rebaixa a serra entre a construção e quem a olha do sul, para ela não ficar atrás de um pico.
function abrirVista(camada, grade, sitios) {
  for (const sitio of sitios) {
    if (sitio.encoberto) continue;
    const nivel = nivelarSitio(camada, grade, sitio);
    if (nivel === null) continue;
    const { x, y, raio } = sitio;
    grade.pertoDoSegmento([x, y], [x, y + ALCANCE_VISTA], raio + LADO_VISTA, (k) => {
      const aoSul = grade.limites.norte + Math.floor(k / grade.colunas) * grade.dy - y - raio * 0.5;
      if (aoSul <= 0) return;
      const aoLado = Math.abs(grade.limites.oeste + (k % grade.colunas) * grade.dx - x);
      const teto = nivel + 0.3 + aoSul * RAMPA_VISTA;
      const sobra = camada.alturas[k] - teto;
      if (sobra > 0) camada.alturas[k] -= sobra * 0.85 * suave(limitar(1 - (aoLado - raio * 0.8) / LADO_VISTA, 0, 1));
    });
  }
}

// Aplaina o terreno sob cada construção, como um terraço que se funde às encostas.
function aplainar(camada, grade, sitios) {
  for (const sitio of sitios) {
    const nivel = nivelarSitio(camada, grade, sitio);
    if (nivel === null) continue;
    const { x, y, raio } = sitio;
    const perto = [];
    grade.pertoDoSegmento([x, y], [x, y], raio + BORDA_SITIO, (k, d) => perto.push([k, d]));
    for (const [k, d] of perto) {
      if (camada.alturas[k] <= 0) continue;
      const s = suave(limitar(1 - (d - raio) / BORDA_SITIO, 0, 1));
      camada.alturas[k] += (nivel - camada.alturas[k]) * s;
    }
  }
}

function semearFlorestas(camada, grade, material, { paraCena, sitios, trilhas, simples }, alturaEm, semente) {
  const grupo = new THREE.Group();
  const sorteio = criarSorteio(semente);
  const cor = new THREE.Color();
  const matriz = new THREE.Matrix4();
  const giro = new THREE.Quaternion();
  const eixo = new THREE.Vector3(0, 1, 0);

  // Clareiras em volta das construções e ao longo do caminho de algumas criaturas.
  const passagens = trilhas.flatMap(({ pontos, clareira }) => suavizarLinha(pontos, true, 8).map(([x, y]) => [x, y, clareira]));
  const livre = (x, y) =>
    sitios.every((s) => Math.hypot(s.x - x, (y - s.y) * (y > s.y ? 0.68 : 1)) > s.raio + 3) && // ao sul a clareira é maior, para as copas não taparem a construção
    passagens.every(([a, b, folga]) => Math.hypot(a - x, b - y) > folga);

  for (const floresta of camada.florestas) {
    const contorno = suavizarLinha(floresta.pontos, true, 4);
    const xs = contorno.map((p) => p[0]);
    const ys = contorno.map((p) => p[1]);
    const passo = (simples ? 6 : 4.1) / Math.sqrt(floresta.densidade);
    const lugares = [];
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += passo) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += passo) {
        const px = x + (sorteio() - 0.5) * passo * 0.95;
        const py = y + (sorteio() - 0.5) * passo * 0.95;
        const porte = (simples ? 0.62 : 0.46) + sorteio() * 0.34;
        const tom = sorteio();
        if (!dentroDoPoligono(px, py, contorno)) continue;
        if (grade.amostrar(camada.distancia, px, py) < 5 || grade.amostrar(camada.rio, px, py) < 5 || !livre(px, py)) continue;
        const h = alturaEm(px, py);
        if (h > 3.4) continue; // acima da linha das árvores
        lugares.push([px, py, h, porte, tom]);
      }
    }
    if (!lugares.length) continue;
    const malha = new THREE.InstancedMesh(geometriaDaArvore(floresta.tipo, simples), material, lugares.length);
    lugares.forEach(([x, y, h, porte, tom], i) => {
      giro.setFromAxisAngle(eixo, tom * Math.PI * 2);
      const p = paraCena(x, y);
      p.y = h - 0.08;
      matriz.compose(p, giro, new THREE.Vector3(porte, porte * (0.85 + tom * 0.45), porte));
      malha.setMatrixAt(i, matriz);
      cor.set(corDaArvore(floresta.tipo)).offsetHSL((tom - 0.5) * 0.05, (tom - 0.5) * 0.12, (tom - 0.5) * 0.09);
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

/* ---------- rosa dos ventos, com a barra de escala ---------- */

/** Linha que sai de (x, y) na direção `angulo` e se enrola `giro` radianos em `comprimento`. */
function caracol(ctx, x, y, angulo, giro, comprimento, aperto) {
  const PASSOS = 32;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i <= PASSOS; i++) {
    const parte = i / PASSOS;
    const direcao = angulo + giro * parte ** aperto;
    const passo = (comprimento / PASSOS) * (1.35 - 0.7 * parte);
    x += Math.cos(direcao) * passo;
    y += Math.sin(direcao) * passo;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// Com os traços das Portas de Durin: linhas claras e finas, caracóis e a estrela de muitas pontas.
function criarRosa(paraCena) {
  const n = 1024;
  const altura = 1380; // a barra fica embaixo da rosa
  const lado = 24; // unidades da cena
  const volta = Math.PI * 2;
  const tela = document.createElement('canvas');
  tela.width = n;
  tela.height = altura;
  const ctx = tela.getContext('2d');

  function pintar(cores) {
    ctx.clearRect(0, 0, n, altura);
    ctx.save();
    ctx.translate(n / 2, n / 2);
    ctx.scale(2, 2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = ctx.fillStyle = cores.rosa;
    ctx.shadowColor = cores.rosaBrilho;
    ctx.shadowBlur = 9;
    const aro = (raio, largura) => {
      ctx.lineWidth = largura;
      ctx.beginPath();
      ctx.arc(0, 0, raio, 0, volta);
      ctx.stroke();
    };
    const emVolta = (vezes, desenhar) => {
      for (let i = 0; i < vezes; i++) {
        ctx.save();
        ctx.rotate((i * volta) / vezes);
        desenhar(i);
        ctx.restore();
      }
    };
    const estrelinha = (x, y, raio, largura) => {
      ctx.lineWidth = largura;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const r = i % 2 ? raio * 0.8 : raio;
        const [dx, dy] = [Math.cos((i * volta) / 8) * r, Math.sin((i * volta) / 8) * r];
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x + dx, y + dy);
      }
      ctx.stroke();
    };

    aro(190, 3);
    aro(146, 2.6);
    ctx.lineWidth = 2.2;
    emVolta(24, (i) => i % 6 && caracol(ctx, 0, -190, 0, -6.98, 24, 0.95));
    ctx.lineWidth = 2.4;
    emVolta(4, () => {
      caracol(ctx, 2, -190, -1.22, 8.2, 46, 1.5);
      caracol(ctx, -2, -190, -1.92, -8.2, 46, 1.5);
    });
    emVolta(12, (i) => i % 3 && estrelinha(0, -168, 8, 2));

    // A estrela: oito pontas longas, oito curtas e um vinco em cada ponta longa.
    const R = 138;
    const em = (fracao, raio) => [Math.sin(fracao * volta) * raio, -Math.cos(fracao * volta) * raio];
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ponta = i % 2 ? R * 0.78 : R;
      for (const [passo, raio] of [[0, ponta], [1.15, R * 0.44], [2, R * 0.62], [2.85, R * 0.44]]) ctx.lineTo(...em((i * 4 + passo) / 32, raio));
    }
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 1.8;
    emVolta(8, (i) => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -R * (i % 2 ? 0.5 : 0.82));
      ctx.stroke();
    });
    // O norte é a ponta cheia.
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.lineTo(R * 0.1, -R * 0.42);
    ctx.lineTo(0, 0);
    ctx.lineTo(-R * 0.1, -R * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '36px "Palatino Linotype", Palatino, "Book Antiqua", serif';
    [['N', 0, -167], ['L', 167, 0], ['S', 0, 167], ['O', -167, 0]].forEach(([letra, x, y]) => ctx.fillText(t(letra), x, y + 2));

    const cem = ((100 / MILHAS_POR_UNIDADE) * 512) / lado; // pixels em 100 milhas
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-cem / 2, 266);
    ctx.lineTo(cem / 2, 266);
    ctx.stroke();
    caracol(ctx, cem / 2, 266, 0, -6.98, 34, 0.9);
    caracol(ctx, -cem / 2, 266, Math.PI, 6.98, 34, 0.9);
    for (const x of [-0.25, 0, 0.25]) estrelinha(x * cem, 266, x ? 6 : 9, 2);
    ctx.font = 'italic 52px "Palatino Linotype", Palatino, "Book Antiqua", serif';
    ctx.fillText(t('100 milhas'), 0, 312);
    ctx.restore();
  }

  const textura = new THREE.CanvasTexture(tela);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 8;
  const malha = new THREE.Mesh(
    new THREE.PlaneGeometry(lado, (lado * altura) / n),
    new THREE.MeshLambertMaterial({ map: textura, transparent: true, depthWrite: false }),
  );
  malha.rotation.x = -Math.PI / 2;
  const p = paraCena(40, 1095);
  malha.position.set(p.x, 0.03, p.z);
  malha.renderOrder = 1;
  return { malha, textura, pintar };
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

// Quadrados da malha em cada lado de um pedaço: a câmera desenha só os que vê.
const QUADRO = 110;

// Divide n quadrados em pedaços iguais, com cerca de QUADRO cada um.
function repartir(n) {
  const partes = Math.max(1, Math.round(n / QUADRO));
  return Array.from({ length: partes }, (_, i) => [Math.round((n * i) / partes), Math.round((n * (i + 1)) / partes)]);
}

// Um bloco do mapa, com malha, mar e pintura próprios.
async function criarBloco({ limites, celula, semente, dados, larguraCarta, tinta, ...comum }) {
  const { base, paraCena, texturas, limitesDoMapa, anisotropia, sitios, simples } = comum;
  const grade = new Grade(limites, celula);
  const parte = grade.largura / (base.leste - base.oeste);

  const canto = paraCena(limites.oeste, limites.norte);
  const cantoOposto = paraCena(limites.leste, limites.sul);
  const uniformes = {
    ruidos: texturas.ruidos,
    limites: limitesDoMapa,
    bloco: { value: new THREE.Vector4(canto.x, canto.z, cantoOposto.x, cantoOposto.z) },
  };
  const materialDaMata = criarMaterialDaMata(uniformes);

  const camadas = [];
  for (const [ordem, ficha] of dados.entries()) {
    await respirar();
    const camada = prepararCamada(ficha, ordem);
    camada.distancia = calcularDistancia(camada, grade);
    calcularAlturas(camada, grade, semente + ordem * 7);
    abrirVista(camada, grade, sitios);
    aplainar(camada, grade, sitios);
    camada.luz = sombrearVales(camada.alturas, grade);
    camada.nevados = marcarNeve(camada, grade);
    camada.dentroDeLago = marcarLagos(camada, grade);
    camada.submersao = 1; // 0 = emersa, 1 = no fundo do mar
    camadas.push(camada);
  }

  // Diagonal alternada ao acaso, para os triângulos não formarem listras.
  const desce = (c, l) => acaso2(c, l, semente) > 0.5;
  await respirar();
  const encostas = await criarEncostas(grade, camadas, {
    respirar,
    partes: PARTES_DA_ENCOSTA,
    medida: grade.dx / MILHAS_POR_UNIDADE,
    fundo: FUNDO_MINIMO,
    desce,
    ruido,
    semente,
  });
  const total = encostas.fim; // vértices da malha regular mais os das encostas
  for (const camada of camadas) {
    // Vértices que esta camada pode mover: os que ela ergue acima do fundo.
    const regiao = new Uint32Array(total);
    let quantos = 0;
    for (let k = 0; k < total; k++) if (camada.alturas[k] > FUNDO_MINIMO) regiao[quantos++] = k;
    camada.regiao = regiao.slice(0, quantos);
  }

  // Altura em um ponto qualquer, na malha regular ou na das encostas.
  function pisoDe(campo, x, y) {
    const u = limitar((x - limites.oeste) / grade.dx, 0, grade.colunas - 1.0001);
    const v = limitar((y - limites.norte) / grade.dy, 0, grade.linhas - 1.0001);
    const c = Math.floor(u);
    const l = Math.floor(v);
    const i = l * grade.colunas + c;
    if (encostas.dividido(i)) return encostas.pisoEm(campo, c, l, u - c, v - l);
    return pisoDoQuadrado(campo[i], campo[i + 1], campo[i + grade.colunas], campo[i + grade.colunas + 1], u - c, v - l, desce(c, l));
  }

  // A floresta usa o solo mais alto entre a própria camada e o continente.
  for (const [i, camada] of camadas.entries()) {
    await respirar();
    const solo = (x, y) =>
      Math.max(pisoDe(camada.alturas, x, y), pisoDe(camadas[0].alturas, x, y));
    camada.arvores = semearFlorestas(camada, grade, materialDaMata, comum, solo, semente + 50 + i);
    camada.distancia = camada.rio = null; // já cumpriram o papel
  }
  await respirar();

  /* malha do relevo */
  const vertices = new Float32Array(total * 3);
  const relevo = new Int16Array(total * 4); // ver criarMaterialDoSolo
  const alturas = new Float32Array(total).fill(NaN); // NaN: ainda não calculada
  const donas = new Uint8Array(total).fill(255); // número da camada que aparece em cada vértice
  const refazer = new Uint8Array(total); // vértices com a inclinação a recalcular
  const [dx, dz] = [grade.dx / MILHAS_POR_UNIDADE, grade.dy / MILHAS_POR_UNIDADE];
  for (let i = 0; i < grade.total; i++) {
    const c = i % grade.colunas;
    vertices[i * 3] = canto.x + c * dx;
    vertices[i * 3 + 2] = canto.z + ((i - c) / grade.colunas) * dz;
  }
  for (const [i, c, l] of encostas.novos()) {
    vertices[i * 3] = canto.x + c * dx;
    vertices[i * 3 + 2] = canto.z + l * dz;
  }
  const posicao = new THREE.BufferAttribute(vertices, 3);
  const atributoRelevo = new THREE.BufferAttribute(relevo, 4, true);

  await respirar();
  const carta = criarCarta(grade, larguraCarta, parte);
  const texturaRegioes = new THREE.CanvasTexture(carta.regioes);
  texturaRegioes.colorSpace = THREE.SRGBColorSpace;
  const texturaRios = new THREE.CanvasTexture(carta.rios);
  texturaRios.format = THREE.RedFormat;
  texturaRios.anisotropy = anisotropia;
  const material = criarMaterialDoSolo(
    { ...uniformes, ...texturas.terra, ...tinta, regioes: { value: texturaRegioes }, rios: { value: texturaRios } },
    simples,
  );

  const pedacos = [];
  const reflexos = [];
  const chao = new THREE.Group();
  for (const [l0, l1] of repartir(grade.linhas - 1)) {
    for (const [c0, c1] of repartir(grade.colunas - 1)) {
      const indices = [];
      for (let l = l0; l < l1; l++) {
        for (let c = c0; c < c1; c++) {
          if (encostas.triangular(c, l, indices)) continue;
          const a = l * grade.colunas + c; // dois triângulos por quadrado
          const b = a + 1;
          const d = a + grade.colunas;
          const e = d + 1;
          if (desce(c, l)) indices.push(a, d, b, b, d, e);
          else indices.push(a, d, e, a, e, b);
        }
      }
      // Os pedaços dividem os mesmos vértices; só os triângulos são de cada um.
      const geometria = new THREE.BufferGeometry();
      geometria.setIndex(new THREE.BufferAttribute(Uint32Array.from(indices), 1));
      geometria.setAttribute('position', posicao);
      geometria.setAttribute('relevo', atributoRelevo);
      const meio = new THREE.Vector3(canto.x + ((c0 + c1) / 2) * dx, 0, canto.z + ((l0 + l1) / 2) * dz);
      geometria.boundingSphere = new THREE.Sphere(meio, Math.hypot(((c1 - c0) / 2) * dx, PROFUNDIDADE_AFUNDAR, ((l1 - l0) / 2) * dz));
      const malha = new THREE.Mesh(geometria, material);
      malha.castShadow = true;
      malha.receiveShadow = true;
      malha.name = 'relevo';
      pedacos.push(malha);
      chao.add(malha);

      // Além da borda, o relevo continua como em um espelho, até sumir na névoa.
      const ladosX = [0, c0 === 0 && -1, c1 === grade.colunas - 1 && 1];
      const ladosZ = [0, l0 === 0 && -1, l1 === grade.linhas - 1 && 1];
      for (const x of ladosX) {
        for (const z of ladosZ) {
          if (x === false || z === false || (!x && !z)) continue;
          const reflexo = new THREE.Mesh(geometria, material);
          reflexo.scale.set(x ? -1 : 1, 1, z ? -1 : 1);
          reflexo.position.set(x && 2 * (x < 0 ? canto.x : cantoOposto.x), 0, z && 2 * (z < 0 ? canto.z : cantoOposto.z));
          reflexo.receiveShadow = true;
          reflexos.push({ malha: reflexo, x });
          chao.add(reflexo);
        }
      }
    }
  }

  // Altura exata do triângulo desenhado em um ponto.
  const pisoEm = (x, y) => pisoDe(alturas, x, y);

  /* mar */
  const dadosProfundidade = new Uint8Array(grade.total);
  const texturaProfundidade = new THREE.DataTexture(
    dadosProfundidade,
    grade.colunas,
    grade.linhas,
    THREE.RedFormat,
  );
  texturaProfundidade.unpackAlignment = 1;
  texturaProfundidade.wrapS = texturaProfundidade.wrapT = THREE.MirroredRepeatWrapping; // como o relevo além da borda
  texturaProfundidade.minFilter = texturaProfundidade.magFilter = THREE.LinearFilter;
  const corRasa = { value: new THREE.Color() };
  const corFunda = { value: new THREE.Color() };
  const lamina = new THREE.PlaneGeometry(grade.largura / MILHAS_POR_UNIDADE + ABA * 2, grade.altura / MILHAS_POR_UNIDADE + ABA * 2);
  const meio = paraCena((limites.oeste + limites.leste) / 2, (limites.norte + limites.sul) / 2);
  lamina.rotateX(-Math.PI / 2).translate(meio.x, 0, meio.z);
  const mar = new THREE.Mesh(
    lamina,
    criarMaterialDaAgua({ ...uniformes, ...texturas.mar, profundidade: { value: texturaProfundidade }, corRasa, corFunda }),
  );
  mar.receiveShadow = true;
  mar.name = 'mar';

  await respirar();
  const grupo = new THREE.Group();
  grupo.add(chao, mar, ...camadas.map((c) => c.arvores));

  const desvanecem = camadas.some((c) => c.some === 'veu') ? [...pedacos, ...camadas.flatMap((c) => c.arvores.children)] : [];
  if (desvanecem.length) for (const some of [material, materialDaMata]) permitirVeu(some);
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
    const campos = ativas.map((c) => c.alturas);
    const numeros = ativas.map((c) => camadas.indexOf(c));
    const fundos = ativas.map((c) => (c.some === 'veu' ? 0 : c.submersao * PROFUNDIDADE_AFUNDAR));
    const comLagos = ativas.filter((c) => c.dentroDeLago);
    const regiao = movida?.regiao;
    const quantos = regiao ? regiao.length : total;
    // Enquanto uma terra desce por igual, a inclinação dela é a mesma: só muda nos vértices que passam de uma
    // camada a outra. No começo e no fim, todas são refeitas.
    const todas = !movida || movida.submersao === 0 || movida.submersao === 1;
    refazer.fill(todas ? 1 : 0);
    // Primeiro e último vértices alterados, na malha regular e nas encostas: só esses trechos vão para a placa de vídeo.
    const [naMalha, nasEncostas] = [[total, -1], [total, -1]];
    const trechos = [naMalha, nasEncostas];
    const regular = grade.total;
    for (let n = 0; n < quantos; n++) {
      const i = regiao ? regiao[n] : n;
      let h = FUNDO_MINIMO;
      let dona = -1;
      for (let k = 0; k < campos.length; k++) {
        const altura = campos[k][i] - fundos[k];
        if (altura > h) {
          h = altura;
          dona = k;
        }
      }
      // O lago de uma camada também corta a terra das outras. Se ela afunda, a terra volta aos poucos.
      for (let k = 0; k < comLagos.length; k++) {
        const c = comLagos[k];
        if (!c.dentroDeLago[i]) continue;
        h = Math.min(h, c.alturas[i] + c.submersao * PROFUNDIDADE_AFUNDAR);
        refazer[i] = 1;
      }
      h = Math.fround(h);
      if (h === alturas[i]) continue;
      const trecho = i < regular ? naMalha : nasEncostas;
      if (i < trecho[0]) trecho[0] = i;
      if (i > trecho[1]) trecho[1] = i;
      alturas[i] = h;
      vertices[i * 3 + 1] = h;
      if (i < regular) gravarProfundidade(i, h);
      const numero = dona < 0 ? 255 : numeros[dona];
      if (donas[i] === numero && !todas) continue;
      const camada = ativas[dona];
      donas[i] = numero;
      refazer[i] = 1;
      relevo[i * 4 + 2] = (camada ? camada.luz[i] : 204) * 128;
      relevo[i * 4 + 3] = camada && (camada.gelo || camada.nevados?.[i]) ? 32767 : 0;
    }
    // Com todas as alturas prontas, a inclinação de cada ponto sai dos vizinhos.
    const { colunas } = grade;
    const kx = 32767 / INCLINACAO_MAXIMA / (2 * dx);
    const kz = 32767 / INCLINACAO_MAXIMA / (2 * dz);
    for (let n = 0; n < quantos; n++) {
      const i = regiao ? regiao[n] : n;
      if (i >= grade.total) break;
      if (!refazer[i]) continue;
      const c = i % colunas;
      const aOeste = alturas[c ? i - 1 : i];
      const aLeste = alturas[c < colunas - 1 ? i + 1 : i];
      const aoNorte = alturas[i >= colunas ? i - colunas : i];
      const aoSul = alturas[i + colunas < grade.total ? i + colunas : i];
      relevo[i * 4] = limitar((aLeste - aOeste) * kx, -32767, 32767);
      relevo[i * 4 + 1] = limitar((aoSul - aoNorte) * kz, -32767, 32767);
    }
    // Nas encostas, os vizinhos estão mais perto.
    const { nos, vizinhos, partes } = encostas;
    for (let n = 0; n < nos.length; n++) {
      const i = nos[n];
      if (!refazer[i]) continue;
      const o = vizinhos[n * 4];
      const e = vizinhos[n * 4 + 1];
      const t = vizinhos[n * 4 + 2];
      const b = vizinhos[n * 4 + 3];
      const vaosX = (o !== i) + (e !== i);
      const vaosZ = (t !== i) + (b !== i);
      relevo[i * 4] = limitar((alturas[e] - alturas[o]) * kx * ((2 * partes) / vaosX), -32767, 32767);
      relevo[i * 4 + 1] = limitar((alturas[b] - alturas[t]) * kz * ((2 * partes) / vaosZ), -32767, 32767);
    }
    for (const [meio, i] of encostas.passagens) {
      if (!refazer[meio]) continue;
      for (let k = 0; k < 2; k++) relevo[meio * 4 + k] = (relevo[i * 4 + k] + relevo[(i + 1) * 4 + k] + relevo[(i + colunas) * 4 + k] + relevo[(i + colunas + 1) * 4 + k]) / 4;
    }
    if (veu !== veuGravado) gravarVeu();
    for (const atributo of [posicao, atributoRelevo]) {
      const { itemSize: medidas } = atributo;
      for (const [primeiro, ultimo] of todas && atributo === atributoRelevo ? [[0, total - 1]] : trechos) {
        if (ultimo >= primeiro) atributo.addUpdateRange(primeiro * medidas, (ultimo - primeiro + 1) * medidas);
      }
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
      for (const some of [material, materialDaMata]) {
        some.opacity = 1 - veu;
        some.transparent = veu > 0;
      }
      for (const peca of desvanecem) peca.castShadow = veu < 0.5;
      return;
    }
    camada.arvores.position.y = -camada.submersao * PROFUNDIDADE_AFUNDAR;
  }

  // Rios, cores e matas que só existem em algumas eras.
  function vestirEra(naEra) {
    for (const camada of camadas) {
      for (const mata of camada.arvores.children) mata.visible = naEra(mata.userData);
    }
    carta.pintar(camadas.filter(naEra), naEra);
    texturaRegioes.needsUpdate = texturaRios.needsUpdate = true;
  }

  function definirCores(cores) {
    corRasa.value.set(cores.marRaso);
    corFunda.value.set(cores.marFundo);
  }

  // Só há reflexo nos lados em que o mapa acaba; nos outros está o bloco vizinho.
  function definirVizinhos({ oeste, leste }) {
    for (const { malha, x } of reflexos) malha.visible = !x || (x < 0 ? oeste === limites.oeste : leste === limites.leste);
  }

  for (const camada of camadas) submergir(camada, 1);

  return {
    grupo,
    limites,
    camadas,
    submergir,
    reconstruir,
    vestirEra,
    definirVizinhos,
    definirCores,
    solo: pisoEm,
    alturaDaCamada: (camada, x, y) => pisoDe(camada.alturas, x, y),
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

  // Um arquivo que se repete sem emendas dá o grão do chão; outro, o do mar.
  const carregarGrao = async (caminho) => {
    const imagem = await carregarImagem(caminho);
    const textura = new THREE.Texture(imagem);
    textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.anisotropy = anisotropia;
    if (imagem) textura.needsUpdate = true;
    return { grao: { value: textura }, temGrao: { value: imagem ? 1 : 0 } };
  };
  const [terra, mar] = await Promise.all([carregarGrao(texturas.terra), carregarGrao(texturas.mar)]);

  // Todos os reinos cabem no bloco principal; os outros usam o mesmo material, sempre sem cor.
  const tinta = criarTinta(base, { largura: larguraCarta / 2, anisotropia });
  const semTinta = { ...tinta.uniformes, comReinos: { value: 0 } };

  const comum = {
    base,
    paraCena,
    texturas: { terra, mar, ruidos: { value: criarRuido(criarSorteio(semente)) } },
    limitesDoMapa: { value: new THREE.Vector4() }, // em unidades da cena
    anisotropia,
    sitios,
    trilhas,
    simples,
  };
  const principal = await criarBloco({
    ...comum,
    limites: base,
    celula: simples ? celulaSimples : celula,
    semente,
    dados: relevo.camadas,
    larguraCarta,
    tinta: tinta.uniformes,
  });
  const blocos = [principal]; // só os já carregados
  const rosa = criarRosa(paraCena);
  const grupo = new THREE.Group();
  grupo.add(principal.grupo, rosa.malha);

  let cores = null;
  let limites = null; // do mapa mostrado agora
  let troca = null; // mudança de era em andamento
  let cobertas = []; // camadas da era que definirEra deixou debaixo d'água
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
        tinta: semTinta,
        larguraCarta: Math.round((larguraCarta * (ficha.limites.leste - ficha.limites.oeste)) / (base.leste - base.oeste)),
      });
      bloco.eras = ficha.eras;
      bloco.grupo.visible = false;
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

  function definirLimites(novos) {
    if (JSON.stringify(novos) === JSON.stringify(limites)) return;
    limites = novos;
    const [a, b] = [paraCena(novos.oeste, novos.norte), paraCena(novos.leste, novos.sul)];
    comum.limitesDoMapa.value.set(a.x, a.z, b.x, b.z);
  }
  definirLimites(base);

  // Pinta os mapas da era e põe ou tira da mesa os blocos que não são de todas.
  // Devolve os passos, para a troca de era fazer um por quadro: cada pintura é demorada.
  function passosDeVestir(naEra) {
    const presentes = blocos.filter((bloco) => naMesa(bloco, naEra));
    return [
      ...presentes.map((bloco) => () => bloco.vestirEra(naEra)),
      () => {
        for (const bloco of blocos) bloco.grupo.visible = presentes.includes(bloco);
        definirLimites(presentes.reduce((soma, bloco) => unir(soma, bloco.limites), base));
        for (const bloco of presentes) bloco.definirVizinhos(limites);
      },
    ];
  }

  return {
    grupo,
    centro,
    paraCena,
    tinta,

    /** Limites do mapa mostrado agora, em milhas. O objeto só é outro quando eles mudam. */
    get limites() {
      return limites;
    },

    /** Ids das camadas que a era mostra já cobertas pelo mar. */
    get submersas() {
      return cobertas;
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
     * `submersas`: camadas da era que o mar já tinha coberto.
     */
    definirEra(era, duracao = 0, submersas = []) {
      const naEra = (item) => !item.eras || item.eras.includes(era);
      const emersa = (camada) => naEra(camada) && !submersas.includes(camada.id) && !submersas.includes(camada.acompanha);
      naEraAtual = naEra;
      cobertas = submersas;
      if (duracao > 0) {
        troca = { naEra, emersa, duracao, passos: null };
        return;
      }
      troca = null;
      for (const passo of passosDeVestir(naEra)) passo();
      for (const bloco of blocos) {
        for (const camada of bloco.camadas) bloco.submergir(camada, emersa(camada) ? 0 : 1);
        bloco.reconstruir();
      }
      alterado = true;
    },

    /** Avança a mudança de era. Devolve true se o relevo mudou desde a última chamada. */
    atualizar(dt) {
      const mudou = alterado;
      alterado = false;
      if (!troca) return mudou;
      const { naEra, emersa, duracao } = troca;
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
      if (mover(1, (c) => !emersa(c) && c.submersao < 1)) return true;
      // Troca a pintura quando não há nada em movimento.
      troca.passos ??= passosDeVestir(naEra);
      if (troca.passos.length) {
        troca.passos.shift()();
        return true;
      }
      if (mover(-1, (c) => emersa(c) && c.submersao > 0)) return true;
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
      rosa.pintar(cores);
      rosa.textura.needsUpdate = true;
    },
  };
}
