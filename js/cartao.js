// O cartão de um personagem: quem é, o que fez, a família e as ligações com o mapa.

import { elemento } from './comum.js';
import { idiomaAtual, t } from './idioma.js';
import { deSangue } from './parentesco.js';

const POVOS = {
  elfo: { m: 'Elfo', f: 'Elfa', n: 'Do povo dos Elfos' },
  'meio-elfo': { m: 'Meio-Elfo', f: 'Meio-Elfa', n: 'Do povo dos Meio-Elfos' },
  homem: { m: 'Homem', f: 'Mulher', n: 'Do povo dos Homens' },
  hobbit: { m: 'Hobbit', f: 'Hobbit', n: 'Hobbit' },
  anao: { m: 'Anão', f: 'Anã', n: 'Do povo dos Anãos' },
  ainu: { m: 'Maia', f: 'Maia', n: 'Maia' },
};
const LIVROS = { silmarillion: 'O Silmarillion', 'senhor-dos-aneis': 'O Senhor dos Anéis', hobbit: 'O Hobbit', contos: 'Contos Inacabados' };
const ERAS_EM_INGLES = { 'P.E.': 'F.A.', 'S.E.': 'S.A.', 'T.E.': 'T.A.', 'Q.E.': 'Fo.A.' };

const dataEscrita = (data) => (idiomaAtual() === 'en' ? data.replace(/[PSTQ]\.E\./, (era) => ERAS_EM_INGLES[era]) : data);
const porGenero = ({ genero }, m, f, n) => ({ m, f })[genero] ?? n;

/** O que a pessoa é: "Elfa e Maia". Com `especie` nos dados, vale ela: "Águia". */
export const povoEscrito = ({ povo = [], genero, especie }) =>
  especie ? t(especie) : new Intl.ListFormat(idiomaAtual()).format(povo.filter((p) => POVOS[p]).map((p) => t(POVOS[p][genero ?? 'n'])));

/**
 * `lugares` e `eventos` são promessas de listas de { id, nome, nomes, eras } e { id, nome }; se falharem, o cartão fica sem as ligações.
 * `aoEscolher` recebe o id do parente tocado. Devolve { abrir, fechar }.
 */
export function ligarCartao({ casas, pessoas }, { lugares, eventos, aoEscolher, aoFechar }) {
  const cartao = document.getElementById('cartao');
  const nome = document.getElementById('cartao-nome');
  const corpo = document.getElementById('cartao-corpo');
  const nomeDaCasa = new Map(casas.map((casa) => [casa.id, casa.nome]));
  const mapa = { lugares: new Map(), eventos: new Map() };
  let aberta = null;

  for (const [campo, promessa] of Object.entries({ lugares, eventos })) {
    promessa.then(
      (lista) => {
        mapa[campo] = new Map(lista.map((item) => [item.id, item]));
        if (aberta && !corpo.contains(document.activeElement)) preencher(aberta); // o cartão abriu antes de os dados chegarem
      },
      (erro) => console.error(erro),
    );
  }

  /** Endereço do mapa, no mesmo idioma desta página. */
  function noMapa(partes) {
    const lang = new URLSearchParams(location.search).get('lang');
    return `./?${new URLSearchParams({ ...(lang && { lang }), ...partes })}`;
  }
  const ligacao = (item, partes) => {
    const link = elemento('a', item.nome);
    link.href = noMapa(partes);
    return link;
  };
  const ligacaoDoEvento = (id) => mapa.eventos.has(id) && ligacao(mapa.eventos.get(id), { evento: id });
  function ligacaoDoLugar(id, pessoa) {
    const lugar = mapa.lugares.get(id);
    if (!lugar) return null;
    const era = pessoa.eras.find((e) => lugar.eras.includes(e)) ?? lugar.eras[0];
    return ligacao({ nome: lugar.nomes[era] ?? lugar.nome }, { era, lugar: id });
  }
  function botao(id) {
    const novo = elemento('button', pessoas.get(id).nome);
    novo.type = 'button';
    novo.addEventListener('click', () => aoEscolher(id));
    return novo;
  }

  const listaDe = (itens) => {
    const lista = elemento('ul');
    for (const item of itens) {
      const linha = elemento('li');
      linha.append(item);
      lista.append(linha);
    }
    return lista;
  };

  function preencher(id) {
    const pessoa = pessoas.get(id);
    const { pais, conjuges, irmaosTodos, irmaos, criadoPor, parentes, filhos, geracoes } = pessoa;
    nome.textContent = pessoa.nome;
    const partes = [];

    const povo = elemento('p', [povoEscrito(pessoa), nomeDaCasa.get(pessoa.casa)].filter(Boolean).join(', '));
    povo.className = 'cartao-povo';
    partes.push(povo);
    if (pessoa.texto) {
      const texto = elemento('p', pessoa.texto);
      texto.className = 'cartao-texto';
      partes.push(texto);
    }
    if (pessoa.feitos?.length) {
      const lista = listaDe(
        pessoa.feitos.map(({ texto, evento }) => {
          const linha = document.createDocumentFragment();
          linha.append(texto);
          const link = evento && ligacaoDoEvento(evento);
          if (link) {
            link.textContent = t('Ver no mapa');
            link.setAttribute('aria-label', `${t('Ver no mapa')}: ${mapa.eventos.get(evento).nome}`);
            linha.append(' ', link);
          }
          return linha;
        }),
      );
      lista.className = 'cartao-feitos';
      partes.push(elemento('h3', t('Feitos')), lista);
    }

    const dados = elemento('dl');
    const linha = (rotulo, valor) => {
      const conteudo = elemento('dd');
      conteudo.append(valor);
      dados.append(elemento('dt', t(rotulo)), conteudo);
    };
    const familia = (rotulo, ids) => ids.length && linha(rotulo, listaDe(ids.map(botao)));
    // O parentesco que o livro não explica fica com os outros parentes; o aviso de divergência diz qual é.
    const certos = filhos.filter((f) => deSangue(pessoas.get(f)));
    const [seguintes, distantes] = [certos.filter((f) => !pessoas.get(f).geracoes), certos.filter((f) => pessoas.get(f).geracoes)];
    const proximos = [...parentes, ...(pessoa.incerto ? pais : []), ...filhos.filter((f) => pessoas.get(f).incerto)];
    if (pessoa.governante) linha('Título', t(pessoa.governante));
    if (pessoa.outros?.length) linha('Outros nomes', pessoa.outros.join(', '));
    if (pessoa.nascimento) linha('Nascimento', dataEscrita(pessoa.nascimento));
    if (pessoa.morte) linha('Morte', dataEscrita(pessoa.morte));
    if (geracoes) familia('Descende de', pais);
    else if (pessoa.criacao) familia('Criação de', pais);
    else if (!pessoa.incerto) familia(porGenero(pessoa, 'Filho de', 'Filha de', 'Pais'), pais);
    familia(porGenero(pessoa, 'Criado por', 'Criada por', 'Criação'), criadoPor);
    familia(conjuges.length > 1 ? 'Cônjuges' : 'Cônjuge', conjuges);
    familia('Irmãos', [...new Set([...irmaosTodos, ...irmaos])]);
    familia('Filhos', seguintes);
    familia('Descendentes', distantes);
    familia('Ainur', filhos.filter((f) => pessoas.get(f).criacao));
    familia('Outros parentes', [...new Set(proximos)]);
    const eventosDaPessoa = (pessoa.eventos ?? []).map(ligacaoDoEvento).filter(Boolean);
    if (eventosDaPessoa.length) linha('Eventos no mapa', listaDe(eventosDaPessoa));
    const lugaresDaPessoa = (pessoa.lugares ?? []).map((lugar) => ligacaoDoLugar(lugar, pessoa)).filter(Boolean);
    if (lugaresDaPessoa.length) linha('Lugares no mapa', listaDe(lugaresDaPessoa));
    if (pessoa.livros?.length) linha('Fonte', pessoa.livros.map((livro) => t(LIVROS[livro] ?? livro)).join(', '));
    partes.push(dados);
    if (pessoa.divergencia) {
      const aviso = elemento('p', pessoa.divergencia);
      aviso.className = 'cartao-divergencia';
      partes.push(aviso);
    }
    corpo.replaceChildren(...partes);
  }

  function fechar() {
    aberta = null;
    cartao.hidden = true;
  }

  document.getElementById('cartao-fechar').addEventListener('click', aoFechar);

  return {
    /** Com `foco`, leva o teclado e o leitor de tela até o nome. */
    abrir(id, foco) {
      aberta = id;
      preencher(id);
      cartao.hidden = false;
      corpo.scrollTop = 0;
      if (foco) nome.focus({ preventScroll: true });
    },
    fechar,
  };
}
