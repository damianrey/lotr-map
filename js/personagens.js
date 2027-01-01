// Quem aparece em um lugar ou em um evento do mapa, com links para a árvore genealógica.
// Os dados da árvore só são baixados na primeira vez que uma ficha ou um evento é aberto.

import { elemento } from './comum.js';
import { idiomaAtual, t } from './idioma.js';

const PRIMEIROS = 8; // nomes à vista; os demais, por um botão

/**
 * Pessoas ligadas a um `lugar` ou a um `evento`, com as de maior destaque primeiro.
 * Entre iguais, vem antes quem tem um feito no evento ou quem viveu na `era` mostrada; depois, quem é
 * mais ligado a ele, por aparecer em poucos outros: Éowyn antes de Aragorn nos Campos do Pelennor.
 */
export function quemAparece(personagens, { lugar, evento, era }) {
  const comFeito = ({ feitos = [] }) => feitos.some((feito) => feito.evento === evento);
  const aparece = evento
    ? (pessoa) => pessoa.eventos?.includes(evento) || comFeito(pessoa)
    : (pessoa) => pessoa.lugares?.includes(lugar);
  const naFrente = evento ? comFeito : ({ eras }) => eras.includes(era);
  const ligacoes = ({ lugares = [], eventos = [], feitos = [] }) =>
    evento ? new Set([...eventos, ...feitos.flatMap((feito) => feito.evento ?? [])]).size : lugares.length;
  return personagens.filter(aparece).sort((a, b) => b.nivel - a.nivel || naFrente(b) - naFrente(a) || ligacoes(a) - ligacoes(b));
}

/** Devolve uma função que escreve, em `lista`, quem aparece no lugar ou no evento pedido. Sem ninguém, a parte fica escondida. */
export function criarPersonagens(carregarJson) {
  let dados = null;
  async function baixar() {
    const [{ personagens }, ingles] = await Promise.all([
      carregarJson('dados/personagens.json'),
      idiomaAtual() === 'en' ? carregarJson('dados/personagens-ingles.json').catch(() => null) : null,
    ]);
    return personagens.map((pessoa) => ({ ...pessoa, nome: ingles?.personagens[pessoa.id]?.nome ?? pessoa.nome }));
  }

  const pedidos = new WeakMap(); // o último pedido de cada lista

  return async function mostrar(lista, pedido) {
    const parte = lista.parentElement;
    pedidos.set(lista, pedido);
    lista.replaceChildren();
    let pessoas = [];
    try {
      pessoas = quemAparece(await (dados ??= baixar()), pedido);
    } catch (erro) {
      console.error(erro);
      dados = null; // tenta de novo na próxima vez
    }
    if (pedidos.get(lista) !== pedido) return;
    parte.hidden = !pessoas.length;
    const itens = pessoas.map(criarItem);
    lista.replaceChildren(...itens.slice(0, PRIMEIROS));
    if (itens.length <= PRIMEIROS) return;
    const botao = elemento('button', t('Mostrar todos ({total})', { total: itens.length }));
    botao.type = 'button';
    botao.addEventListener('click', () => {
      lista.replaceChildren(...itens);
      const novo = itens[PRIMEIROS].firstElementChild;
      novo.focus({ preventScroll: true });
      novo.scrollIntoView({ block: 'nearest' }); // a lista trocada volta ao começo
    });
    const item = elemento('li');
    item.append(botao);
    lista.append(item);
  };
}

function criarItem({ id, nome }) {
  const partes = new URLSearchParams({ p: id });
  const lang = new URLSearchParams(location.search).get('lang');
  if (lang) partes.set('lang', lang);
  const link = elemento('a', nome);
  link.href = `arvore.html?${partes}`;
  const item = elemento('li');
  item.append(link);
  return item;
}
