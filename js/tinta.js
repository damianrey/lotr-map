// As cores dos reinos sobre o solo: uma pintura a mais, misturada à cor do chão em js/aparencia.js.
// Onde o livro descreve a fronteira, a cor fica mais forte junto dela; onde não descreve, some aos poucos.

import * as THREE from 'three';

const FUNDO = 0.36; // força da cor no meio de um reino
// Larguras, em milhas, e forças dos traços somados: dos mais largos aos mais estreitos.
const BORDA = [[90, 0.06], [70, 0.07], [52, 0.08], [36, 0.1], [22, 0.13], [12, 0.18], [5, 0.55]];
const SUMICO = [[72, 0.14], [58, 0.16], [45, 0.2], [33, 0.25], [22, 0.32], [12, 0.45], [5, 0.8]];
const PASSAGEM = 0.7; // segundos entre as cores de um momento e as de outro

/** Traça na pena os lados da fronteira que são, ou não, vagos. */
function tracar(pena, { pontos, vagos }, vago, faixas, k) {
  const lados = new Path2D();
  pontos.forEach(([x, y], i) => {
    if (vagos[i] !== vago) return;
    const [u, v] = pontos[(i + 1) % pontos.length];
    lados.moveTo(x, y);
    lados.lineTo(u, v);
  });
  for (const [largura, forca] of faixas) {
    pena.globalAlpha = forca;
    pena.lineWidth = Math.max(largura, 1.6 / k);
    pena.stroke(lados);
  }
}

/** `limites` são os do bloco pintado, em milhas, e `largura`, a da pintura em pixels. */
export function criarTinta({ oeste, norte, leste, sul }, { largura, anisotropia }) {
  const k = largura / (leste - oeste); // pixels por milha
  const criarTela = () => Object.assign(document.createElement('canvas'), { width: largura, height: Math.round((sul - norte) * k) });
  const vazia = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  vazia.needsUpdate = true;
  const uniformes = {
    reinos: { value: vazia },
    reinosAntes: { value: vazia },
    passagem: { value: 1 }, // de 0 a 1, das cores de antes para as de agora
    comReinos: { value: 0 },
  };
  let folhas = null; // só existem depois que alguém liga os reinos
  let rascunho = null; // um reino por vez, para o sumiço de um não apagar o vizinho
  let haCor = false;

  function criarFolha() {
    const textura = new THREE.CanvasTexture(criarTela());
    textura.premultiplyAlpha = true; // a cor some sem escurecer
    textura.anisotropy = anisotropia;
    return textura;
  }

  function pintarReino(pena, { cor, contornos }) {
    pena.setTransform(1, 0, 0, 1, 0, 0);
    pena.clearRect(0, 0, pena.canvas.width, pena.canvas.height);
    pena.setTransform(k, 0, 0, k, -oeste * k, -norte * k);
    pena.fillStyle = pena.strokeStyle = cor;
    pena.lineCap = pena.lineJoin = 'round';
    for (const contorno of contornos) {
      const forma = new Path2D();
      for (const [x, y] of contorno.pontos) forma.lineTo(x, y);
      forma.closePath();
      pena.save();
      pena.clip(forma);
      pena.globalAlpha = FUNDO;
      pena.fill(forma);
      tracar(pena, contorno, false, BORDA, k);
      pena.globalCompositeOperation = 'destination-out';
      tracar(pena, contorno, true, SUMICO, k);
      pena.restore();
    }
  }

  return {
    uniformes,

    /** Pinta os reinos dados no lugar dos que estavam. Com a lista vazia, tira as cores. */
    mostrar(reinos, aosPoucos) {
      if (!haCor && !reinos.length) return;
      folhas ??= [criarFolha(), criarFolha()];
      rascunho ??= criarTela().getContext('2d');
      const [folha, antes] = folhas;
      folhas = [antes, folha];
      const pena = folha.image.getContext('2d');
      pena.clearRect(0, 0, folha.image.width, folha.image.height);
      for (const reino of reinos) {
        pintarReino(rascunho, reino);
        pena.drawImage(rascunho.canvas, 0, 0);
      }
      folha.needsUpdate = true;
      uniformes.reinos.value = folha;
      uniformes.reinosAntes.value = haCor ? antes : vazia;
      uniformes.passagem.value = aosPoucos ? 0 : 1;
      uniformes.comReinos.value = aosPoucos || reinos.length ? 1 : 0;
      haCor = reinos.length > 0;
    },

    /** Chamar a cada quadro. Devolve true enquanto as cores mudam. */
    atualizar(dt) {
      if (uniformes.passagem.value === 1) return false;
      uniformes.passagem.value = Math.min(1, uniformes.passagem.value + dt / PASSAGEM);
      if (uniformes.passagem.value === 1 && !haCor) uniformes.comReinos.value = 0;
      return true;
    },
  };
}
