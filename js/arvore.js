// Início da página da árvore: carrega os dados, liga o desenho, o cartão e a busca, e guarda o endereço.

import { ligarCartao } from './cartao.js';
import { casar, esconderAviso, fecharComEsc, guardarParaUsoSemInternet, ligarCaixaDeBusca, ligarLinks, ligarMenu, mostrarAviso, simples } from './comum.js';
import { ligarDestaque } from './destaque.js';
import { dispor } from './disposicao.js';
import { idiomaAtual, prepararIdioma, t } from './idioma.js';
import { ligarLista } from './lista.js';
import { criarMiniatura } from './miniatura.js';
import { agruparPor, lerPersonagens } from './parentesco.js';
import { criarQuadro } from './quadro.js';

const EM_INGLES = 'dados/personagens-ingles.json';
const RESPIRO = 8; // entre a interface e a árvore, em px
const MARGEM_DA_MINIATURA = 28; // até a borda da tela, em px; a mesma do CSS em telas largas
const MAXIMO = 30; // resultados na busca
const LEGIVEL = 0.08; // abaixo deste zoom a árvore inteira não diz nada:
const COMECO = { zoom: 0.55, pessoa: 'elrond' }; // onde ela não cabe assim, começa mais perto, em quem une Elfos e Homens

async function carregarJson(caminho) {
  const resposta = await fetch(caminho);
  if (!resposta.ok) throw new Error(`${caminho}: erro ${resposta.status}`);
  return resposta.json();
}

/** Passa casas e personagens para o inglês. Os nomes em português continuam valendo na busca. */
function traduzir({ casas, personagens }, ingles) {
  return {
    casas: casas.map((casa) => ({ ...casa, nome: ingles.casas[casa.id] ?? casa.nome })),
    personagens: personagens.map((pessoa) => {
      const { nome, outros, texto, feitos, divergencia } = ingles.personagens[pessoa.id] ?? {};
      return {
        ...pessoa,
        nome: nome ?? pessoa.nome,
        outros: outros ?? pessoa.outros,
        texto: texto ?? pessoa.texto,
        feitos: pessoa.feitos?.map((feito, i) => ({ ...feito, texto: feitos?.[i] ?? feito.texto })),
        divergencia: divergencia ?? pessoa.divergencia,
        busca: [...(pessoa.busca ?? []), pessoa.nome, ...(pessoa.outros ?? [])],
      };
    }),
  };
}

/** Lugares e eventos do mapa, só com o que o cartão usa. O nome de cada um sai na língua da página. */
function carregarDoMapa() {
  const nomes = idiomaAtual() === 'en' ? carregarJson('dados/ingles.json').catch(() => ({})) : Promise.resolve({});
  const ler = async (arquivo, campo) => {
    const [dados, ingles] = await Promise.all([carregarJson(arquivo), nomes]);
    const traduzido = (texto) => ingles[campo]?.[texto] ?? texto;
    return dados[campo].map(({ id, nome, titulo, eras, nomes: porEra = {} }) => ({
      id,
      eras,
      nome: traduzido(nome ?? titulo),
      nomes: Object.fromEntries(Object.entries(porEra).map(([era, outro]) => [era, traduzido(outro)])),
    }));
  };
  const vidas = carregarJson('dados/vidas.json').then((dados) => dados.vidas.map(({ id, paradas }) => ({ id, era: paradas[0].era })));
  return { lugares: ler('dados/lugares.json', 'lugares'), eventos: ler('dados/eventos.json', 'eventos'), vidas };
}

/** Devolve uma função: o que distingue a pessoa de outras de mesmo nome. É a casa e, dentro dela, o pai ou a mãe. */
function criarNota({ casas, pessoas }) {
  const casaDe = new Map(casas.map(({ id, nome }) => [id, nome]));
  const repetidos = agruparPor(pessoas.values(), ({ nome, casa }) => `${casa}|${nome}`);
  return (pessoa) => {
    const casa = casaDe.get(pessoa.casa);
    const [pai] = pessoa.pais;
    if (!pai || repetidos.get(`${pessoa.casa}|${pessoa.nome}`).length < 2) return casa;
    const filiacao = { m: 'filho de {nome}', f: 'filha de {nome}' }[pessoa.genero] ?? 'de {nome}';
    return `${casa}, ${t(filiacao, { nome: pessoas.get(pai).nome })}`;
  };
}

function ligarBusca({ pessoas }, nota, aoEscolher) {
  const itens = [...pessoas.values()].map((pessoa) => ({ pessoa, nomes: [pessoa.nome, ...(pessoa.outros ?? []), ...(pessoa.busca ?? [])] }));
  const preparar = () => itens.forEach((item) => (item.simples = item.nomes.map(simples)));
  preparar();
  const porNome = (a, b) => a.pessoa.nome.localeCompare(b.pessoa.nome, idiomaAtual());

  function procurar(texto) {
    const pedido = simples(texto);
    // Sem nada escrito, sugere os de maior destaque.
    if (!pedido) return itens.filter(({ pessoa }) => pessoa.nivel === 3).sort(porNome);
    return itens
      .map((item) => {
        const notas = item.simples.map((nome) => casar(nome, pedido));
        const nota = Math.min(...notas);
        // Achado por outro nome: mostra qual foi.
        const outro = Number.isFinite(notas[0]) ? null : item.nomes[notas.indexOf(nota)];
        return { ...item, outro, nota: nota + (outro ? 0.5 : 0) };
      })
      .filter(({ nota }) => nota < Infinity)
      .sort((a, b) => a.nota - b.nota || b.pessoa.nivel - a.pessoa.nivel || porNome(a, b))
      .slice(0, MAXIMO);
  }

  ligarCaixaDeBusca({
    procurar,
    descrever: ({ pessoa, outro }) => ({ titulo: outro ? `${pessoa.nome} (${outro})` : pessoa.nome, nota: nota(pessoa) }),
    aoEscolher: ({ pessoa }) => aoEscolher(pessoa.id),
    vazio: () => 'Nenhum personagem com esse nome.',
  });

  // Em português, os nomes em inglês também valem: chegam na primeira vez que a busca é aberta.
  if (idiomaAtual() === 'en') return;
  const menu = document.getElementById('busca');
  const completar = async () => {
    if (!menu.open) return;
    menu.removeEventListener('toggle', completar);
    try {
      const { personagens } = await carregarJson(EM_INGLES);
      for (const { pessoa, nomes } of itens) nomes.push(...(personagens[pessoa.id]?.outros ?? []));
      preparar();
      document.getElementById('busca-campo').dispatchEvent(new Event('input'));
    } catch (erro) {
      console.error(erro); // a busca segue só com os nomes em português
    }
  };
  menu.addEventListener('toggle', completar);
}

async function iniciar() {
  const [dados, ingles] = await Promise.all([
    carregarJson('dados/personagens.json'),
    prepararIdioma(carregarJson, { arquivo: EM_INGLES, secoes: ['interface'], titulo: 'Árvore das Eras', nome: 'Árvore das Eras' }),
  ]);
  const arvore = lerPersonagens(ingles ? traduzir(dados, ingles) : dados);
  const disposicao = dispor(arvore);

  const tela = document.getElementById('quadro');
  const cartaoNaTela = document.getElementById('cartao');
  const escolhido = document.getElementById('escolhido');
  const lang = new URLSearchParams(location.search).get('lang');
  if (lang) document.getElementById('mapa').href = `./?lang=${lang}`;
  document.getElementById('controles').hidden = false;

  const miniaturaNaTela = document.getElementById('miniatura');
  miniaturaNaTela.style.aspectRatio = `${disposicao.largura} / ${disposicao.altura}`;
  const miniatura = criarMiniatura(miniaturaNaTela, arvore, disposicao, (x, y, direto) => quadro.irAoPonto(x, y, direto));
  const quadro = criarQuadro(tela, arvore, disposicao, {
    movimentoReduzido: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    aoEscolher: (id) => escolher(id, { perto: true }),
    aoDesenhar: miniatura.desenhar,
  });

  // Em pé, o cartão fica embaixo; nas outras telas, à direita. A mesma condição está em css/arvore.css.
  const CARTAO_EMBAIXO = matchMedia('(max-width: 44rem) and (min-height: 30.01rem)');
  const painel = document.getElementById('destacar');
  /** Com o painel Destacar aberto em tela larga, a árvore fica no que sobra à direita dele. */
  const painelAoLado = () => painel.open && innerWidth > 900 && cartaoNaTela.hidden;
  function medirInterface() {
    const acima = document.getElementById('cabecalho').getBoundingClientRect().bottom + RESPIRO;
    const abaixo = innerHeight - document.getElementById('controles').getBoundingClientRect().top + RESPIRO;
    const cartao = cartaoNaTela.getBoundingClientRect();
    const embaixo = !cartaoNaTela.hidden && CARTAO_EMBAIXO.matches;
    quadro.livre({
      acima,
      abaixo: embaixo ? innerHeight - cartao.top + RESPIRO : abaixo,
      direita: cartaoNaTela.hidden || embaixo ? 0 : innerWidth - cartao.left + RESPIRO,
      canto: miniaturaNaTela.clientWidth
        ? { largura: miniaturaNaTela.offsetWidth + MARGEM_DA_MINIATURA, altura: innerHeight - miniaturaNaTela.getBoundingClientRect().top - abaixo + RESPIRO }
        : null,
      esquerda: painelAoLado() ? painel.lastElementChild.getBoundingClientRect().right + RESPIRO : 0,
    });
  }

  let atual = null;
  /** `perto`: a pessoa foi tocada no desenho, e a tela só se mexe se o cartão cobrir a caixa. */
  function escolher(id, { perto = false, foco = false, direto = false } = {}) {
    atual = id;
    quadro.escolher(id);
    if (id) cartao.abrir(id, foco);
    else cartao.fechar();
    escolhido.textContent = id ? arvore.pessoas.get(id).nome : '';
    medirInterface();
    if (id) quadro.irPara(id, { seCoberta: perto, direto });
    const partes = new URLSearchParams(location.search);
    if (id) partes.set('p', id);
    else partes.delete('p');
    history.replaceState(null, '', partes.size ? `?${partes}` : location.pathname);
  }
  const limpar = () => {
    const estavaNoCartao = cartaoNaTela.contains(document.activeElement);
    escolher(null);
    if (estavaNoCartao) tela.focus({ preventScroll: true });
  };

  const cartao = ligarCartao(arvore, { ...carregarDoMapa(), aoEscolher: (id) => escolher(id, { foco: true }), aoFechar: limpar });
  const nota = criarNota(arvore);
  ligarBusca(arvore, nota, (id) => escolher(id, { foco: true }));
  const destaque = ligarDestaque(arvore, (grupo) => {
    quadro.destacar(grupo);
    medirInterface();
    // A pessoa escolhida tem prioridade: com ela na tela, a árvore não se move.
    if (grupo && !atual) quadro.enquadrar([...grupo.forte]);
  });
  painel.addEventListener('toggle', medirInterface);
  ligarMenu(document.getElementById('legenda'));
  ligarLista(arvore, { nota, atual: () => atual, aoEscolher: (id) => escolher(id, { foco: true }) });
  ligarLinks();
  fecharComEsc(document.getElementById('ajuda'));
  document.addEventListener(
    'keydown',
    (evento) => {
      // Com um menu aberto, Esc fecha só o menu.
      if (evento.key !== 'Escape' || document.activeElement.closest('details[open]')) return;
      if (atual) limpar();
      else if (destaque.ativo()) destaque.limpar();
    },
    { capture: true },
  );
  const ACOES = { afastar: () => quadro.zoom(0.7), aproximar: () => quadro.zoom(1.4), inteira: () => quadro.inteira() };
  document.getElementById('controles').addEventListener('click', ({ target }) => ACOES[target.closest('button')?.dataset.acao]?.());
  addEventListener('resize', medirInterface);

  const pedido = new URLSearchParams(location.search).get('p');
  if (arvore.pessoas.has(pedido)) escolher(pedido, { direto: true });
  else {
    medirInterface();
    quadro.inteira(true);
    if (quadro.escala() < LEGIVEL) {
      quadro.zoom(COMECO.zoom / quadro.escala());
      if (arvore.pessoas.has(COMECO.pessoa)) quadro.irPara(COMECO.pessoa, { direto: true, seCoberta: true });
    }
  }
  esconderAviso();
}

iniciar()
  .catch((erro) => {
    console.error(erro);
    mostrarAviso('Não foi possível montar a árvore. Recarregue a página.');
  })
  .then(guardarParaUsoSemInternet);
