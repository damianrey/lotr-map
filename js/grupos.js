// Quem acende no painel Destacar. Não toca na página, para poder ser testado no Node.

/** Um filtro de cada tipo; null ou false não filtra. */
export const SEM_FILTRO = { povo: null, era: null, casa: null, governantes: false };

const CONDICOES = {
  povo: (pessoa, povo) => povo === null || Boolean(pessoa.povo?.includes(povo)),
  era: (pessoa, era) => era === null || pessoa.eras.includes(era),
  casa: (pessoa, casa) => casa === null || pessoa.casa === casa,
  governantes: (pessoa, so) => !so || Boolean(pessoa.governante),
};
const passa = (pessoa, filtro, menos) => Object.entries(CONDICOES).every(([campo, condicao]) => campo === menos || condicao(pessoa, filtro[campo]));

/** Quantas pessoas cada opção acenderia, mantidos os outros filtros. Quem não aparece em um Map vale zero. */
export function contarGrupos({ pessoas }, filtro) {
  const contas = { povo: new Map(), era: new Map(), casa: new Map(), governantes: 0, total: 0 };
  const somar = (mapa, valores) => {
    for (const valor of new Set(valores)) mapa.set(valor, (mapa.get(valor) ?? 0) + 1);
  };
  for (const pessoa of pessoas.values()) {
    if (passa(pessoa, filtro, 'povo')) somar(contas.povo, pessoa.povo ?? []);
    if (passa(pessoa, filtro, 'era')) somar(contas.era, pessoa.eras);
    if (passa(pessoa, filtro, 'casa')) somar(contas.casa, [pessoa.casa]);
    if (pessoa.governante && passa(pessoa, filtro, 'governantes')) contas.governantes++;
    if (passa(pessoa, filtro)) contas.total++;
  }
  return contas;
}

/** O grupo, no mesmo formato que linhagem() devolve; sem filtro nenhum, null. Acendem as linhas entre pessoas do grupo. */
export function acenderGrupo({ pessoas, familias }, filtro) {
  if (Object.keys(SEM_FILTRO).every((campo) => filtro[campo] === SEM_FILTRO[campo])) return null;
  const forte = new Set([...pessoas.values()].filter((pessoa) => passa(pessoa, filtro)).map(({ id }) => id));
  const trechos = new Map();
  for (const { id, pais, filhos } of familias) {
    const membros = [...pais, ...filhos].filter((membro) => forte.has(membro));
    if (membros.length > 1) trechos.set(id, { forte: new Set(), suave: new Set(membros) });
  }
  return { forte, suave: new Set(), familias: trechos };
}
