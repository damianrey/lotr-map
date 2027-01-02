// A linha reta entre lugares: tracejada em uma vida, para mostrar a ordem das paradas e não o caminho feito; contínua na régua.

import { criarCaminho, criarLinha } from './rotas.js';

const ATRAS = 0.45; // força da linha contínua onde uma montanha a cobre
const TRACO = 0.02; // tamanho de um traço com o vão, em partes da distância da câmera

/** Devolve { mostrar, apagar, definirCores, ajustarTela }. */
export function criarTrajeto(cena, terreno, { tracejada = true } = {}) {
  let linha = null;
  let fundo = null; // a mesma linha, mais fraca e por cima de tudo: a régua não some atrás das montanhas
  let cores = null;

  const api = {
    /** `lugares`, ou pontos { x, y } em milhas, na ordem da visita. Com menos de dois, não há o que ligar. */
    mostrar(lugares) {
      api.apagar();
      if (lugares.length < 2) return;
      const pontos = [];
      const percursos = [];
      let andado = 0;
      for (let i = 1; i < lugares.length; i++) {
        const [de, ate] = [lugares[i - 1], lugares[i]];
        const reta = criarCaminho([[de.x, de.y], [ate.x, ate.y]], terreno);
        const passo = reta.comprimento / (reta.pontos.length - 1);
        pontos.push(...reta.pontos);
        percursos.push(...reta.pontos.map((_, j) => andado + j * passo));
        andado += reta.comprimento;
      }
      linha = criarLinha(pontos, percursos);
      linha.definir(andado + 1);
      cena.add(linha.objeto);
      if (!tracejada) {
        fundo = criarLinha(pontos, percursos);
        fundo.definir(andado + 1, ATRAS);
        fundo.objeto.material.depthTest = false;
        fundo.objeto.renderOrder = linha.objeto.renderOrder - 0.1;
        cena.add(fundo.objeto);
      }
      if (cores) api.definirCores(cores);
    },

    apagar() {
      for (const { objeto } of [linha, fundo].filter(Boolean)) {
        cena.remove(objeto);
        objeto.geometry.dispose();
        objeto.material.dispose();
      }
      linha = fundo = null;
    },

    definirCores(novas) {
      cores = novas;
      linha?.definirCores(cores.destaque, cores.haloRota);
      fundo?.definirCores(cores.destaque, cores.haloRota);
    },

    ajustarTela(largura, altura, distancia) {
      if (!linha) return;
      linha.ajustarTela(largura, altura);
      fundo?.ajustarTela(largura, altura);
      if (!tracejada) return;
      // Muda aos saltos: o tracejado não corre pela linha enquanto a câmera se aproxima.
      linha.tracejar(2 ** Math.round(Math.log2(distancia * TRACO)));
    },
  };
  return api;
}
