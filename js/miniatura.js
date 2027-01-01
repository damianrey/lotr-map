// A miniatura: a árvore toda, com a parte visível marcada. Tocar ou arrastar nela leva até o ponto.

/**
 * `aoIr` recebe o ponto da árvore, em x e y. Devolve { desenhar }, que recebe a parte visível
 * { x, y, largura, altura }, a força de cada pessoa ("normal", "forte", "apagada"…) e as cores do quadro.
 */
export function criarMiniatura(tela, arvore, disposicao, aoIr) {
  const contexto = tela.getContext('2d');
  const caixas = [...disposicao.caixas].map(([id, { x, y }]) => ({ id, x, y, povo: arvore.pessoas.get(id).povo?.[0] }));
  const [LARGURA, ALTURA] = [6, 2.4]; // tamanho mínimo de uma caixa, em px na tela
  let ultimo = null;

  function desenhar(visivel, forcaDe, cores) {
    ultimo = [visivel, forcaDe, cores];
    const [largura, altura] = [tela.clientWidth, tela.clientHeight];
    if (!largura) return; // escondida em telas pequenas
    const densidade = Math.min(devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(largura * densidade), Math.round(altura * densidade)];
    if (tela.width !== w || tela.height !== h) [tela.width, tela.height] = [w, h];
    contexto.setTransform(densidade, 0, 0, densidade, 0, 0);
    contexto.clearRect(0, 0, largura, altura);
    const escala = largura / disposicao.largura;
    const pintar = (lista, tamanho) => {
      for (const { id, x, y, povo } of lista) {
        const forca = forcaDe(id);
        contexto.globalAlpha = forca === 'apagada' ? 0.35 : 1;
        contexto.fillStyle = forca === 'escolhida' ? cores.tinta : forca === 'forte' || forca === 'suave' ? cores.destaque : cores.povos[povo];
        contexto.fillRect(x * escala - (tamanho - 1) / 2, y * escala - (tamanho - 1) / 2, LARGURA * 0.8 + tamanho, ALTURA * 0.6 + tamanho);
      }
    };
    // Quem está aceso fica por cima; a pessoa escolhida, maior.
    const acesa = ({ id }) => !['normal', 'apagada'].includes(forcaDe(id));
    pintar(caixas.filter((caixa) => !acesa(caixa)), 0.6);
    pintar(caixas.filter((caixa) => acesa(caixa) && forcaDe(caixa.id) !== 'escolhida'), 1);
    pintar(caixas.filter(({ id }) => forcaDe(id) === 'escolhida'), 3);
    contexto.globalAlpha = 1;
    // A moldura fica dentro da miniatura mesmo quando se vê além da árvore.
    const [x0, y0] = [Math.max(1, visivel.x * escala), Math.max(1, visivel.y * escala)];
    const x1 = Math.min(largura - 1, (visivel.x + visivel.largura) * escala);
    const y1 = Math.min(altura - 1, (visivel.y + visivel.altura) * escala);
    contexto.strokeStyle = cores.tinta;
    contexto.lineWidth = 1.5;
    contexto.strokeRect(x0, y0, Math.max(2, x1 - x0), Math.max(2, y1 - y0));
  }

  const ir = (evento, direto) => {
    const { left, top, width } = tela.getBoundingClientRect();
    const escala = width / disposicao.largura;
    aoIr((evento.clientX - left) / escala, (evento.clientY - top) / escala, direto);
  };
  tela.addEventListener('pointerdown', (evento) => {
    if (evento.pointerType === 'mouse' && evento.button !== 0) return;
    tela.setPointerCapture(evento.pointerId);
    ir(evento, false);
  });
  tela.addEventListener('pointermove', (evento) => {
    if (tela.hasPointerCapture(evento.pointerId)) ir(evento, true);
  });
  new ResizeObserver(() => ultimo && desenhar(...ultimo)).observe(tela);
  return { desenhar };
}
