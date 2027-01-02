// Vidas: os lugares por onde uma pessoa passou, em ordem (dados/vidas.json).
// Aqui ficam só a conferência dos dados e a conta do passeio; o desenho está em js/trajeto.js e js/painel-vida.js.

const FONTES = ['senhor-dos-aneis', 'hobbit', 'silmarillion', 'contos'];
const MINIMO = 3; // paradas
const LETRAS_POR_SEGUNDO = 15;
const [LEITURA_MINIMA, LEITURA_MAXIMA] = [5, 12]; // segundos

/** O que há de errado em uma vida. `pessoas` e `lugares` são Maps por id, e `eventos`, um Set de ids. */
export function conferirVida({ id, paradas }, { pessoas, lugares, eventos }) {
  const erros = [];
  if (!pessoas.has(id)) erros.push('a pessoa não existe em personagens.json');
  if (!Array.isArray(paradas) || paradas.length < MINIMO) return [...erros, `"paradas" precisa de pelo menos ${MINIMO}`];
  paradas.forEach(({ lugar, era, texto, fonte, evento }, i) => {
    const erro = (aviso) => erros.push(`parada ${i + 1}: ${aviso}`);
    if (!lugares.has(lugar)) erro(`o lugar "${lugar}" não existe`);
    else if (!lugares.get(lugar).eras.includes(era)) erro(`"${lugar}" não está no mapa da era ${era}`);
    if (i && era < paradas[i - 1].era) erro('a era vem antes da era da parada anterior');
    if (!texto) erro('falta "texto"');
    if (!FONTES.includes(fonte)) erro(`"fonte" deve ser uma destas: ${FONTES.join(', ')}`);
    if (evento !== undefined && !eventos.has(evento)) erro(`o evento "${evento}" não existe`);
  });
  return erros;
}

/** Junta cada vida ao nome da pessoa. Uma vida com erro fica de fora, sem derrubar as outras. */
export function montarVidas(lista, referencias) {
  const vidas = [];
  const erros = [];
  for (const vida of lista) {
    const achados = conferirVida(vida, referencias);
    if (vidas.some(({ id }) => id === vida.id)) achados.push('a pessoa aparece duas vezes');
    if (achados.length) {
      erros.push({ id: vida.id, erros: achados });
      continue;
    }
    const { nome, outros = [], busca = [] } = referencias.pessoas.get(vida.id);
    vidas.push({ id: vida.id, nome, nomes: [nome, ...outros, ...busca], paradas: vida.paradas });
  }
  return { vidas, erros };
}

/** Os números de cada lugar no mapa de uma era. Quem volta a um lugar soma mais um número nele. */
export function numerosNaEra(paradas, era) {
  const numeros = new Map();
  paradas.forEach((parada, i) => {
    if (parada.era === era) numeros.set(parada.lugar, [...(numeros.get(parada.lugar) ?? []), i + 1]);
  });
  return numeros;
}

/** Lugares visitados desde a chegada à era da parada `i` até ela, em ordem. */
export function trechoAte(paradas, i) {
  const daEra = paradas.slice(0, i + 1).filter(({ era }) => era === paradas[i].era);
  return daEra.map(({ lugar }) => lugar).filter((lugar, j, todos) => lugar !== todos[j - 1]);
}

/** Segundos para ler o texto de uma parada com calma. */
export const tempoDeLeitura = (texto) =>
  Math.min(LEITURA_MAXIMA, Math.max(LEITURA_MINIMA, texto.length / LETRAS_POR_SEGUNDO));

/**
 * Guarda em que parada se está e, tocando, passa à seguinte depois do tempo de leitura.
 * Começa na parada `inicio`. `aoMudar` recebe { atual, tocando, mudouParada }.
 */
export function criarPasseio(paradas, inicio, aoMudar) {
  const ultima = paradas.length - 1;
  let atual = inicio;
  let tocando = false;
  let lido = 0; // segundos na parada atual

  function mudar(nova, toca) {
    const mudouParada = nova !== atual;
    if (!mudouParada && toca === tocando) return;
    atual = nova;
    tocando = toca;
    lido = 0;
    aoMudar({ atual, tocando, mudouParada });
  }

  const api = {
    get atual() {
      return atual;
    },
    get tocando() {
      return tocando;
    },
    irPara: (i) => mudar(Math.min(ultima, Math.max(0, i)), false),
    passo: (sentido) => api.irPara(atual + sentido),
    /** No fim, recomeça da primeira parada. */
    tocar: () => mudar(atual === ultima ? 0 : atual, true),
    pausar: () => mudar(atual, false),
    /** Chamar a cada quadro. O tempo só conta com a câmera já na parada. */
    atualizar(dt, chegou) {
      if (!tocando || !chegou) return;
      lido += dt;
      if (lido < tempoDeLeitura(paradas[atual].texto)) return;
      if (atual < ultima) mudar(atual + 1, true);
      else mudar(atual, false);
    },
  };
  return api;
}
