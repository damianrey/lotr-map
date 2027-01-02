// As contas da régua: milhas, dias de viagem e o que o mapa não permite medir. O painel e a linha estão em js/regua.js.

/**
 * Milhas por dia. A pé, a marcha dos soldados Dúnedain em "Contos Inacabados": 8 léguas, ou 12 com pressa. A cavalo, conta
 * nossa: em "O Senhor dos Anéis", Rohan faz as 102 léguas de Edoras a Minas Tirith em cinco dias. Uma légua vale 3 milhas.
 */
export const RITMOS = { pe: 24, pressa: 36, cavalo: 60 };
export const MAXIMO_DE_PONTOS = 20;

const KM = 1.609344;
const PASSO = 2; // milhas entre uma amostra do solo e outra
const MAR = 15; // milhas seguidas de água: menos que isso é lago ou rio

// Onde o mapa é menor que nos livros, em milhas.
const LESTE_DE_AMAN = -1100;
const NUMENOR = { oeste: -1000, leste: -380, norte: 500, sul: 1000 };
const LESTE_DE_BELERIAND = -200;
const LIMITES = { oeste: -2400, leste: 2000, norte: -680, sul: 1250 };

const AREAS = new Set(['regiao', 'mar', 'agua', 'serra', 'mata']); // o lugar é o nome no meio dela

const dentro = ({ x, y }, { oeste, leste, norte, sul }) => x >= oeste && x <= leste && y >= norte && y <= sul;

/** Milhas de uma linha que passa pelos pontos { x, y }. */
export const extensao = (pontos) =>
  pontos.slice(1).reduce((soma, { x, y }, i) => soma + Math.hypot(x - pontos[i].x, y - pontos[i].y), 0);

/** Dias inteiros, ou 0 para menos de um dia. */
export const diasDe = (milhas, ritmo) => (milhas < ritmo ? 0 : Math.round(milhas / ritmo));

/** true se a linha cruza o mar. `soloEm(x, y)` é negativo debaixo d'água. */
export function temMar(pontos, soloEm) {
  let molhadas = 0;
  for (let i = 1; i < pontos.length; i++) {
    const [de, ate] = [pontos[i - 1], pontos[i]];
    const passos = Math.max(1, Math.ceil(extensao([de, ate]) / PASSO));
    for (let j = 1; j <= passos; j++) {
      const t = j / passos;
      const agua = soloEm(de.x + (ate.x - de.x) * t, de.y + (ate.y - de.y) * t) <= 0;
      molhadas = agua ? molhadas + extensao([de, ate]) / passos : 0;
      if (molhadas >= MAR) return true;
    }
  }
  return false;
}

/** "aman", "numenor", "beleriand" ou "terra", conforme a parte do mapa em que o ponto está. */
export function zonaDe(ponto, era) {
  if (era < 3 && ponto.x < LESTE_DE_AMAN) return 'aman';
  if (era === 2 && dentro(ponto, NUMENOR)) return 'numenor';
  if (era < 2 && ponto.x < LESTE_DE_BELERIAND) return 'beleriand';
  return 'terra';
}

/**
 * Mede a linha pelos pontos { x, y, lugar? }. Devolve { milhas, km, dias, aviso }, ou null com menos de dois pontos.
 * Onde o mapa não permite, `milhas` ou `dias` é null. `aviso` é o mais forte: "grande-mar", "beleriand", "mar",
 * "aproximado", "area" ou null.
 */
export function medir(pontos, era, soloEm) {
  if (pontos.length < 2) return null;
  const zonas = new Set(pontos.map((ponto) => zonaDe(ponto, era)));
  if (zonas.has('aman') || (zonas.has('numenor') && zonas.size > 1)) return { milhas: null, km: null, dias: null, aviso: 'grande-mar' };
  const milhas = extensao(pontos);
  const medida = { milhas: Math.round(milhas), km: Math.round(milhas * KM), dias: null };
  if (zonas.has('beleriand')) return { ...medida, aviso: 'beleriand' };
  if (temMar(pontos, soloEm)) return { ...medida, aviso: 'mar' };
  const algum = (teste) => pontos.some(({ lugar }) => lugar && teste(lugar));
  return {
    ...medida,
    dias: Object.fromEntries(Object.entries(RITMOS).map(([nome, ritmo]) => [nome, diasDe(milhas, ritmo)])),
    aviso: zonas.has('numenor') || algum((l) => l.aproximado) ? 'aproximado' : algum((l) => AREAS.has(l.tipo)) ? 'area' : null,
  };
}

/* ---------- endereço: "edoras,430:280,minas-tirith" ---------- */

export const escreverMedida = (pontos) =>
  pontos.map(({ x, y, lugar }) => lugar?.id ?? `${Math.round(x)}:${Math.round(y)}`).join();

/** `lugares` é um Map por id. Devolve { pontos } ou { erro }. */
export function lerMedida(texto, { lugares, era }) {
  const pontos = [];
  for (const parte of texto.split(',')) {
    const solto = /^(-?\d+):(-?\d+)$/.exec(parte);
    const lugar = lugares.get(parte);
    if (!solto && !lugar) return { erro: `"${parte}" não é um lugar nem um ponto` };
    if (lugar && !lugar.eras.includes(era)) return { erro: `"${parte}" não está no mapa da era ${era}` };
    const ponto = lugar ? { x: lugar.x, y: lugar.y, lugar } : { x: Number(solto[1]), y: Number(solto[2]) };
    if (!dentro(ponto, LIMITES)) return { erro: `"${parte}" está fora do mapa` };
    if (lugar && pontos.at(-1)?.lugar === lugar) return { erro: `"${parte}" aparece duas vezes seguidas` };
    pontos.push(ponto);
  }
  if (pontos.length > MAXIMO_DE_PONTOS) return { erro: `são no máximo ${MAXIMO_DE_PONTOS} pontos` };
  return { pontos };
}
