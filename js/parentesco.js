// Lê os personagens e responde quem é parente de quem. Não toca na página, para poder ser testado no Node.

/** Se o vínculo com `pais` é mesmo de sangue: nem parentesco incerto, nem a criação dos Ainur. */
export const deSangue = ({ incerto, criacao }) => !incerto && !criacao;

/** Como Map.groupBy, que ainda falta em navegadores que abrem o mapa. */
export function agruparPor(itens, chaveDe) {
  const grupos = new Map();
  for (const item of itens) {
    const chave = chaveDe(item);
    if (grupos.has(chave)) grupos.get(chave).push(item);
    else grupos.set(chave, [item]);
  }
  return grupos;
}

const SEM_CASA = { id: '', nome: '', povo: '' };

/**
 * Confere personagens.json e monta a árvore. O que estiver errado fica de fora sozinho, com um aviso.
 * Devolve { casas, pessoas: Map, familias }. Cada família é { id, pais, filhos, tipo }, e o tipo é
 * "filiacao", "criacao" (quem Ilúvatar criou sem ser pai), "geracoes" (há gerações sem nome no meio), "incerto" (parentesco que o livro não explica), "casal" (sem filhos) ou "irmaos" (pais desconhecidos).
 */
export function lerPersonagens({ casas, personagens }, avisar = console.error) {
  const reclamar = (id, motivo) => avisar(`personagens.json, "${id}": ${motivo}`);
  const conhecidas = new Set(casas.map(({ id }) => id));
  casas = [...casas];
  const pessoas = new Map();
  for (const dados of personagens) {
    if (!dados.id || pessoas.has(dados.id)) {
      reclamar(dados.id ?? dados.nome, dados.id ? 'id repetido; vale o primeiro' : 'falta o id');
      continue;
    }
    const pessoa = { ...dados, nome: dados.nome || dados.id, eras: dados.eras ?? [], pais: [], conjuges: [], irmaos: [], criadoPor: [], parentes: [], filhos: [], irmaosTodos: [] };
    if (!dados.nome) reclamar(dados.id, 'falta o nome; aparece o id');
    if (!conhecidas.has(dados.casa)) {
      reclamar(dados.id, `casa desconhecida: ${dados.casa}`);
      pessoa.casa = SEM_CASA.id;
      if (!casas.includes(SEM_CASA)) casas.push(SEM_CASA);
    }
    pessoas.set(dados.id, pessoa);
  }

  const aceitos = new Set(); // cada pessoa uma vez, mesmo com o id repetido no arquivo
  const juntar = (lista, id) => {
    if (!lista.includes(id)) lista.push(id);
  };
  const doisLados = { conjuges: true, irmaos: true, parentes: true };
  for (const dados of personagens) {
    const pessoa = pessoas.get(dados.id);
    if (!pessoa || aceitos.has(dados.id)) continue;
    aceitos.add(dados.id);
    for (const campo of ['pais', 'conjuges', 'irmaos', 'criadoPor', 'parentes']) {
      if (dados[campo] && !Array.isArray(dados[campo])) {
        reclamar(dados.id, `"${campo}" precisa ser uma lista, como ["finwe"]`);
        continue;
      }
      for (const outro of dados[campo] ?? []) {
        if (!pessoas.has(outro)) reclamar(dados.id, `em "${campo}", não existe: ${outro}`);
        else if (outro === dados.id) reclamar(dados.id, `em "${campo}", aponta para si`);
        else if (campo === 'pais' && descende(pessoas, outro, dados.id)) reclamar(dados.id, `não pode ser descendente e antepassado de ${outro}`);
        else {
          juntar(pessoa[campo], outro);
          if (doisLados[campo]) juntar(pessoas.get(outro)[campo], dados.id);
        }
      }
    }
  }

  const familias = formarFamilias(pessoas);
  for (const pessoa of pessoas.values()) {
    for (const pai of pessoa.pais) pessoas.get(pai).filhos.push(pessoa.id);
  }
  for (const { filhos, tipo } of familias) {
    if (tipo !== 'filiacao' && tipo !== 'irmaos') continue;
    for (const id of filhos) {
      for (const outro of filhos) if (outro !== id) juntar(pessoas.get(id).irmaosTodos, outro);
    }
  }
  // Irmãos de pais desconhecidos, mesmo quando se conhece um antepassado distante.
  for (const pessoa of pessoas.values()) for (const outro of pessoa.irmaos) juntar(pessoa.irmaosTodos, outro);
  // Meios-irmãos: um pai ou uma mãe em comum, sem gerações no meio.
  for (const pessoa of pessoas.values()) {
    if (pessoa.geracoes || !deSangue(pessoa)) continue;
    for (const pai of pessoa.pais) {
      for (const outro of pessoas.get(pai).filhos) {
        if (outro !== pessoa.id && !pessoas.get(outro).geracoes && deSangue(pessoas.get(outro))) juntar(pessoa.irmaosTodos, outro);
      }
    }
  }
  return { casas, pessoas, familias };
}

function descende(pessoas, id, possivelAntepassado) {
  const vistos = new Set();
  const fila = [id];
  while (fila.length) {
    const atual = fila.pop();
    if (atual === possivelAntepassado) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    fila.push(...pessoas.get(atual).pais);
  }
  return false;
}

function formarFamilias(pessoas) {
  const familias = new Map();
  const chaveDe = (pais, prefixo) => `${prefixo}:${[...pais].sort().join('+')}`;
  for (const { id, pais, geracoes, incerto, criacao } of pessoas.values()) {
    if (!pais.length) continue;
    const chave = chaveDe(pais, incerto ? 'p' : criacao ? 'c' : geracoes ? `g${geracoes}` : 'f');
    const tipo = incerto ? 'incerto' : criacao ? 'criacao' : geracoes ? 'geracoes' : 'filiacao';
    if (!familias.has(chave)) familias.set(chave, { id: chave, pais: [...pais], filhos: [], tipo, geracoes });
    familias.get(chave).filhos.push(id);
  }
  for (const { id, conjuges } of pessoas.values()) {
    for (const outro of conjuges) {
      const chave = chaveDe([id, outro], 'f');
      if (!familias.has(chave)) familias.set(chave, { id: chave, pais: [id, outro], filhos: [], tipo: 'casal' });
    }
  }
  // Irmãos cujos pais o livro não diz: quem está ligado, mesmo por um terceiro, é um grupo só.
  const vistos = new Set();
  for (const { id, irmaos } of pessoas.values()) {
    if (!irmaos.length || vistos.has(id)) continue;
    const grupo = new Set([id]);
    for (const membro of grupo) for (const outro of pessoas.get(membro).irmaos) grupo.add(outro);
    const filhos = [...pessoas.keys()].filter((outro) => grupo.has(outro));
    filhos.forEach((outro) => vistos.add(outro));
    // Se já descem todos da mesma linha tracejada, outra linha só repetiria o traço.
    if ([...familias.values()].some((familia) => familia.tipo !== 'criacao' && filhos.every((outro) => familia.filhos.includes(outro)))) continue;
    familias.set(`i:${id}`, { id: `i:${id}`, pais: [], filhos, tipo: 'irmaos' });
  }
  return [...familias.values()];
}

/**
 * Quem acende com a pessoa escolhida: em `forte`, os antepassados e os descendentes; em `suave`, os cônjuges
 * e os irmãos. O parentesco incerto e a criação dos Ainur não acendem ninguém. `familias` diz, para cada família, de quem são os trechos de linha a acender.
 */
export function linhagem({ pessoas, familias }, id) {
  const seguir = (campo) => {
    const achados = new Set([id]);
    for (const atual of achados) {
      for (const outro of pessoas.get(atual)[campo]) {
        const filho = campo === 'pais' ? atual : outro;
        if (deSangue(pessoas.get(filho))) achados.add(outro);
      }
    }
    return achados;
  };
  const acima = seguir('pais'); // os dois incluem a própria pessoa
  const abaixo = seguir('filhos');
  const forte = new Set([...acima, ...abaixo]);
  forte.delete(id);
  const { conjuges, irmaosTodos } = pessoas.get(id);
  const suave = new Set([...conjuges, ...irmaosTodos].filter((outro) => !forte.has(outro)));

  const trechos = new Map();
  for (const familia of familias) {
    if (familia.tipo === 'incerto' || familia.tipo === 'criacao') continue;
    const { pais, filhos } = familia;
    const fortes = new Set();
    const suaves = new Set();
    const sobem = filhos.filter((filho) => acima.has(filho));
    const descem = pais.filter((pai) => abaixo.has(pai));
    if (sobem.length) [...sobem, ...pais].forEach((outro) => fortes.add(outro));
    if (descem.length && filhos.length) [...descem, ...filhos].forEach((outro) => fortes.add(outro));
    if (pais.includes(id)) pais.forEach((outro) => suaves.add(outro));
    const irmaos = filhos.filter((filho) => irmaosTodos.includes(filho));
    if (irmaos.length && familia.tipo !== 'geracoes') {
      const comuns = pais.filter((pai) => pessoas.get(id).pais.includes(pai));
      [...irmaos, ...comuns].forEach((outro) => suaves.add(outro));
    }
    for (const outro of fortes) suaves.delete(outro);
    if (fortes.size + suaves.size) trechos.set(familia.id, { forte: fortes, suave: suaves });
  }
  return { forte, suave, familias: trechos };
}
