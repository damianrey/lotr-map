// Encostas: nas montanhas, cada quadrado da malha é dividido em partes menores, com relevo próprio.
//
// Os vértices novos vão para o fim da lista, depois dos da malha regular. Entre um quadrado dividido
// e um inteiro fica um de passagem, aberto em leque, para não sobrar fresta entre eles.

const DESNIVEL = 0.2; // diferença de altura entre os cantos a partir da qual o quadrado é dividido
const ALTURA_MINIMA = 1;
const FORCA = 0.13; // altura das quinas da rocha, para cada unidade de inclinação
const INCLINACAO_TOPO = 3.6; // daí em diante as quinas não crescem mais

// Curva que passa por b e c, guiada pelos vizinhos a e d.
const curva = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/**
 * Divide os quadrados íngremes de qualquer uma das camadas. `partes`: em quantas, de cada lado (1 = nenhuma divisão).
 * Estende "alturas", "luz", "nevados" e "dentroDeLago" de cada camada até os vértices novos.
 */
export async function criarEncostas(grade, camadas, { respirar, partes, medida, fundo, desce, ruido, semente }) {
  const { colunas, linhas, total } = grade;
  const P = partes;
  const dividido = new Uint8Array(total);
  let quantos = 0;
  if (P > 1) {
    for (const { alturas: h } of camadas) {
      for (let l = 1; l < linhas - 2; l++) {
        for (let c = 1; c < colunas - 2; c++) {
          const i = l * colunas + c;
          if (dividido[i]) continue;
          const alto = Math.max(h[i], h[i + 1], h[i + colunas], h[i + colunas + 1]);
          const baixo = Math.min(h[i], h[i + 1], h[i + colunas], h[i + colunas + 1]);
          if (alto < ALTURA_MINIMA || baixo <= 0 || alto - baixo < DESNIVEL) continue;
          if (camadas.some(({ dentroDeLago: d }) => d && (d[i] || d[i + 1] || d[i + colunas] || d[i + colunas + 1]))) continue;
          dividido[i] = 1;
          quantos++;
        }
      }
    }
  }

  // Onde começam os vértices novos de cada aresta (para leste e para o sul) e do miolo de cada quadrado.
  const aoLeste = new Int32Array(quantos ? total : 0).fill(-1);
  const aoSul = new Int32Array(quantos ? total : 0).fill(-1);
  const miolo = new Int32Array(quantos ? total : 0).fill(-1);
  const lugares = []; // coluna e linha de cada vértice novo, em partes de quadrado
  let proximo = total;
  const abrir = (c, l, a0, a1, b0, b1) => {
    const inicio = proximo;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) lugares.push(c * P + a, l * P + b);
    proximo += (a1 - a0 + 1) * (b1 - b0 + 1);
    return inicio;
  };
  const passagens = [];
  if (quantos) {
    for (let i = 0; i < total; i++) {
      if (!dividido[i]) continue;
      const c = i % colunas;
      const l = (i - c) / colunas;
      if (aoLeste[i] < 0) aoLeste[i] = abrir(c, l, 1, P - 1, 0, 0);
      if (aoSul[i] < 0) aoSul[i] = abrir(c, l, 0, 0, 1, P - 1);
      aoLeste[i + colunas] = abrir(c, l + 1, 1, P - 1, 0, 0);
      if (aoSul[i + 1] < 0) aoSul[i + 1] = abrir(c + 1, l, 0, 0, 1, P - 1);
      miolo[i] = abrir(c, l, 1, P - 1, 1, P - 1);
    }
    for (let i = 0; i < total; i++) {
      if (dividido[i] || !(dividido[i - 1] || dividido[i + 1] || dividido[i - colunas] || dividido[i + colunas])) continue;
      passagens.push(i);
      miolo[i] = proximo++;
    }
  }
  const novos = lugares.length / 2; // sem contar os centros das passagens

  // Vértice em um ponto da malha fina, ou -1 se ela não existe ali.
  function noEm(fc, fl) {
    const a = fc % P;
    const b = fl % P;
    const i = ((fl - b) / P) * colunas + (fc - a) / P;
    if (!a && !b) return i;
    if (!b) return aoLeste[i] < 0 ? -1 : aoLeste[i] + a - 1;
    if (!a) return aoSul[i] < 0 ? -1 : aoSul[i] + b - 1;
    return dividido[i] ? miolo[i] + (b - 1) * (P - 1) + a - 1 : -1;
  }
  // Só os quadrados inteiros têm o relevo de antes; na divisa com eles, a malha fina segue em linha reta.
  const cercado = (i) => dividido[i] && dividido[i - 1] && dividido[i - colunas] && dividido[i - colunas - 1];

  // Vértices finos, cada um com os quatro vizinhos (oeste, leste, norte e sul), de onde sai a inclinação.
  const finos = new Int32Array(novos + (quantos ? total : 0));
  let n = 0;
  for (let k = 0; k < novos; k++) finos[n++] = total + k;
  if (quantos) for (let i = colunas + 1; i < total; i++) if (cercado(i)) finos[n++] = i;
  const nos = finos.slice(0, n);
  const vizinhos = new Int32Array(n * 4);
  const colunaFina = new Uint16Array(n);
  const linhaFina = new Uint16Array(n);
  for (let k = 0; k < n; k++) {
    const v = nos[k];
    const fc = (colunaFina[k] = v < total ? (v % colunas) * P : lugares[(v - total) * 2]);
    const fl = (linhaFina[k] = v < total ? Math.floor(v / colunas) * P : lugares[(v - total) * 2 + 1]);
    vizinhos[k * 4] = noEm(fc - 1, fl);
    vizinhos[k * 4 + 1] = noEm(fc + 1, fl);
    vizinhos[k * 4 + 2] = noEm(fc, fl - 1);
    vizinhos[k * 4 + 3] = noEm(fc, fl + 1);
    for (let j = 0; j < 4; j++) if (vizinhos[k * 4 + j] < 0) vizinhos[k * 4 + j] = nos[k];
  }

  /* relevo de cada camada */
  // Quinas da rocha: o ruído dobrado ao meio, em três finuras, em torno de zero.
  function quinas(x, y) {
    const tx = x + (ruido(x / 9, y / 9, semente + 31) - 0.5) * 7;
    const ty = y + (ruido(x / 9, y / 9, semente + 32) - 0.5) * 7;
    const dobra = (lado, s) => 1 - Math.abs(ruido(tx / lado, ty / lado, semente + s) * 2 - 1);
    const grande = dobra(6.5, 33);
    return grande * 0.62 + dobra(3.1, 34) * (0.2 + 0.35 * grande) + dobra(1.6, 35) * 0.2 - 0.62;
  }

  const fim = proximo;
  for (const camada of camadas) {
    if (!quantos) break;
    await respirar();
    const { alturas: h, luz: l8 } = camada;
    const alturas = new Float32Array(fim).fill(fundo);
    alturas.set(h);
    const luz = new Uint8Array(fim).fill(204);
    luz.set(l8);
    const estender = (marcas) => {
      if (!marcas) return marcas;
      const todas = new Uint8Array(fim);
      todas.set(marcas);
      return todas;
    };
    const nevados = estender(camada.nevados);
    const guardadas = new Float32Array(total).fill(-1);
    const inclinacao = (i) => {
      if (guardadas[i] >= 0) return guardadas[i];
      const [x, y] = [h[i + 1] - h[i - 1], h[i + colunas] - h[i - colunas]];
      return (guardadas[i] = Math.sqrt(x * x + y * y) / (2 * medida));
    };
    for (let k = 0; k < n; k++) {
      const [fc, fl] = [colunaFina[k], linhaFina[k]];
      const c = Math.floor(fc / P);
      const l = Math.floor(fl / P);
      const i = l * colunas + c;
      if (h[i] <= fundo) continue;
      const v = nos[k];
      const s = fc / P - c;
      const t = fl / P - l;
      // Peso de cada canto do quadrado.
      const [ne, so, se] = [s * (1 - t), (1 - s) * t, s * t];
      const no = 1 - ne - so - se;
      const [b, d, e] = [i + (s > 0), i + (t > 0) * colunas, i + (s > 0) + (t > 0) * colunas];
      const claro = l8[i] * no + l8[b] * ne + l8[d] * so + l8[e] * se;
      const inclinada = Math.min(inclinacao(i) * no + inclinacao(b) * ne + inclinacao(d) * so + inclinacao(e) * se, INCLINACAO_TOPO);
      // Nada de relevo novo nas arestas de quadrados inteiros, para não descolar deles, nem onde esta camada é mar.
      const divisa = (!t && s && !(dividido[i] && dividido[i - colunas])) || (!s && t && !(dividido[i] && dividido[i - 1]));
      if (divisa || inclinada < 0.05 || Math.min(h[i], h[b], h[d], h[e]) <= 0) {
        alturas[v] = h[i] * no + h[b] * ne + h[d] * so + h[e] * se;
        luz[v] = claro;
        continue;
      }
      const fila = (j) => curva(h[j - 1], h[j], h[j + 1], h[j + 2], s);
      const liso = curva(fila(i - colunas), fila(i), fila(i + colunas), fila(i + 2 * colunas), t);
      const q = quinas(grade.limites.oeste + (fc / P) * grade.dx, grade.limites.norte + (fl / P) * grade.dy);
      const forca = inclinada * FORCA;
      alturas[v] = Math.max(liso + q * 2 * forca, 0.05);
      luz[v] = Math.min(255, Math.max(90, claro * (1 + q * Math.min(1, forca * 4) * 0.9)));
      if (nevados && v >= total) nevados[v] = nevados[i];
    }
    for (const i of passagens) {
      const c = i % colunas;
      const [x, y] = desce(c, (i - c) / colunas) ? [i + 1, i + colunas] : [i, i + colunas + 1];
      alturas[miolo[i]] = (h[x] + h[y]) / 2; // no meio da diagonal: o leque cobre os mesmos dois triângulos
      luz[miolo[i]] = (l8[x] + l8[y]) / 2;
    }
    Object.assign(camada, { alturas, luz, nevados, dentroDeLago: estender(camada.dentroDeLago) });
  }

  // Cantos de um quadradinho do quadrado i: noroeste, nordeste, sudoeste e sudeste.
  const cantos = [0, 0, 0, 0];
  function quadradinho(c, l, a, b) {
    const [fc, fl] = [c * P + a, l * P + b];
    cantos[0] = noEm(fc, fl);
    cantos[1] = noEm(fc + 1, fl);
    cantos[2] = noEm(fc, fl + 1);
    cantos[3] = noEm(fc + 1, fl + 1);
    return cantos;
  }

  return {
    fim, // total de vértices
    nos,
    vizinhos,
    partes: P,
    passagens: passagens.map((i) => [miolo[i], i]),
    dividido: (i) => dividido[i] === 1,

    /** Coluna e linha de um vértice novo, em quadrados da malha regular. */
    *novos() {
      for (let k = 0; k < novos; k++) yield [total + k, lugares[k * 2] / P, lugares[k * 2 + 1] / P];
      for (const i of passagens) yield [miolo[i], (i % colunas) + 0.5, Math.floor(i / colunas) + 0.5];
    },

    /** Acrescenta a `indices` os triângulos do quadrado, se ele for dividido ou de passagem. */
    triangular(c, l, indices) {
      const i = l * colunas + c;
      if (!quantos || miolo[i] < 0) return false;
      if (dividido[i]) {
        for (let b = 0; b < P; b++) {
          for (let a = 0; a < P; a++) {
            const [no, ne, so, se] = quadradinho(c, l, a, b);
            if (desce(c * P + a, l * P + b)) indices.push(no, so, ne, ne, so, se);
            else indices.push(no, so, se, no, se, ne);
          }
        }
        return true;
      }
      // Volta pelo contorno no sentido anti-horário, visto de cima.
      const volta = [i];
      const aresta = (inicio, ida) => {
        if (inicio >= 0) for (let k = 0; k < P - 1; k++) volta.push(inicio + (ida ? k : P - 2 - k));
      };
      aresta(aoSul[i], true);
      volta.push(i + colunas);
      aresta(aoLeste[i + colunas], true);
      volta.push(i + colunas + 1);
      aresta(aoSul[i + 1], false);
      volta.push(i + 1);
      aresta(aoLeste[i], false);
      for (let k = 0; k < volta.length; k++) indices.push(miolo[i], volta[k], volta[(k + 1) % volta.length]);
      return true;
    },

    /** Altura do triângulo desenhado no ponto (s, p), de 0 a 1, de um quadrado dividido. */
    pisoEm(campo, c, l, s, p) {
      const a = Math.min(P - 1, Math.floor(s * P));
      const b = Math.min(P - 1, Math.floor(p * P));
      const [no, ne, so, se] = quadradinho(c, l, a, b);
      return pisoDoQuadrado(campo[no], campo[ne], campo[so], campo[se], s * P - a, p * P - b, desce(c * P + a, l * P + b));
    },
  };
}

/** Altura em um quadrado de dois triângulos. `s` e `p`: posição dentro dele, para leste e para o sul. */
export function pisoDoQuadrado(a, b, d, e, s, p, caindo) {
  if (caindo) return s + p <= 1 ? a + s * (b - a) + p * (d - a) : e + (1 - s) * (d - e) + (1 - p) * (b - e);
  return p >= s ? a + p * (d - a) + s * (e - d) : a + s * (b - a) + p * (e - b);
}
