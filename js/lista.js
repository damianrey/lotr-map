// A lista completa: todos os personagens em ordem alfabética, em HTML comum. É também o caminho para leitores de tela.

import { elemento, ligarMenu, simples } from './comum.js';
import { idiomaAtual, t } from './idioma.js';
import { agruparPor } from './parentesco.js';

/** Povos na ordem em que aparecem nos filtros. */
export const POVOS = { elfo: 'Elfos', 'meio-elfo': 'Meio-Elfos', homem: 'Homens', hobbit: 'Hobbits', anao: 'Anãos', ainu: 'Ainur', ent: 'Ents', orque: 'Orques e trols', monstro: 'Dragões e monstros', animal: 'Animais', outro: 'Outros seres' };

/** Pares [letra, pessoas]. `povo` null não filtra. Reis de mesmo nome já saem na ordem: I, II, III, IV, V… */
export function emOrdem(pessoas, povo, idioma) {
  const { compare } = new Intl.Collator(idioma);
  const escolhidas = [...pessoas].filter((pessoa) => povo === null || pessoa.povo?.includes(povo));
  escolhidas.sort((a, b) => compare(a.nome, b.nome));
  return [...agruparPor(escolhidas, ({ nome }) => simples(nome)[0].toUpperCase())];
}

/** `nota(pessoa)` é o que vai ao lado do nome, `atual()` é o id de quem está escolhido, e `aoEscolher` recebe o id. */
export function ligarLista({ pessoas }, { nota, atual, aoEscolher }) {
  const menu = document.getElementById('lista');
  const rolagem = menu.querySelector('.eventos-menu');
  const filtro = document.getElementById('lista-povo');
  const nomes = document.getElementById('lista-nomes');

  const quantos = (povo) => [...pessoas.values()].filter((pessoa) => pessoa.povo?.includes(povo)).length;
  filtro.options[0].text = `${t('Todos os povos')} (${pessoas.size})`;
  for (const [povo, nome] of Object.entries(POVOS)) {
    const total = quantos(povo);
    if (total) filtro.append(new Option(`${t(nome)} (${total})`, povo));
  }

  function listar() {
    nomes.replaceChildren(
      ...emOrdem(pessoas.values(), filtro.value || null, idiomaAtual()).map(([letra, grupo]) => {
        const parte = elemento('section');
        const lista = elemento('ul');
        lista.append(
          ...grupo.map((pessoa) => {
            const item = elemento('li');
            const botao = elemento('button', pessoa.nome);
            botao.type = 'button';
            botao.dataset.id = pessoa.id;
            botao.append(' ', elemento('span', nota(pessoa)));
            item.append(botao);
            return item;
          }),
        );
        parte.append(elemento('h2', letra), lista);
        return parte;
      }),
    );
    rolagem.scrollTop = 0;
  }

  /** Marca quem está escolhido e rola até ele. */
  function marcar() {
    nomes.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const botao = [...nomes.querySelectorAll('button')].find(({ dataset }) => dataset.id === atual());
    botao?.setAttribute('aria-current', 'true');
    botao?.scrollIntoView({ block: 'center' });
  }

  filtro.addEventListener('change', () => {
    listar();
    marcar();
  });
  nomes.addEventListener('click', ({ target }) => {
    const id = target.closest('button')?.dataset.id;
    if (!id) return;
    menu.open = false;
    aoEscolher(id);
  });
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    if (!nomes.childElementCount) listar(); // só na primeira vez que abre
    marcar();
  });
  ligarMenu(menu);
}
