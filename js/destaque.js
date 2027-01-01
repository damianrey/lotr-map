// O painel Destacar: acende na árvore um povo, uma era, uma casa ou os governantes, sozinhos ou combinados.

import { elemento, ligarMenu, NOMES_DAS_ERAS } from './comum.js';
import { acenderGrupo, contarGrupos, SEM_FILTRO } from './grupos.js';
import { idiomaAtual, t } from './idioma.js';
import { POVOS } from './lista.js';

/** `aoMudar` recebe o que acender, como em linhagem(), ou null. Devolve { limpar, ativo }. */
export function ligarDestaque(arvore, aoMudar) {
  const menu = document.getElementById('destacar');
  const casa = document.getElementById('destacar-casa');
  const governantes = document.getElementById('destacar-governantes');
  const conta = document.getElementById('destacar-conta');
  const limpeza = document.getElementById('destacar-limpar');
  const noBotao = document.getElementById('destacar-total');
  let filtro = SEM_FILTRO;

  const botoes = [];
  /** Uma opção de cada vez; tocar de novo na escolhida desfaz. */
  function criarBotoes(campo, opcoes) {
    const lugar = document.getElementById(`destacar-${campo}`);
    for (const [valor, nome] of opcoes) {
      const botao = elemento('button', t(nome));
      const quantos = elemento('span');
      botao.type = 'button';
      botao.append(quantos);
      botao.addEventListener('click', () => mudar({ [campo]: filtro[campo] === valor ? null : valor }));
      lugar.append(botao);
      botoes.push({ campo, valor, botao, quantos });
    }
  }

  const inicio = contarGrupos(arvore, SEM_FILTRO);
  criarBotoes('povo', Object.entries(POVOS).filter(([povo]) => inicio.povo.has(povo)));
  criarBotoes('era', NOMES_DAS_ERAS.map((nome, era) => [era, nome]).filter(([era]) => inicio.era.has(era)));
  const casas = arvore.casas.filter(({ id, nome }) => nome && inicio.casa.has(id)).sort((a, b) => a.nome.localeCompare(b.nome, idiomaAtual()));
  for (const { id } of casas) casa.append(new Option('', id));
  casa.addEventListener('change', () => mudar({ casa: casa.value || null }));
  governantes.addEventListener('click', () => mudar({ governantes: !filtro.governantes }));
  limpeza.addEventListener('click', () => {
    limpar();
    menu.querySelector('summary').focus();
  });

  function mostrar() {
    const contas = contarGrupos(arvore, filtro);
    for (const { campo, valor, botao, quantos } of botoes) {
      const total = contas[campo].get(valor) ?? 0;
      const escolhido = filtro[campo] === valor;
      quantos.textContent = total;
      botao.setAttribute('aria-pressed', escolhido);
      botao.disabled = !total && !escolhido;
    }
    casas.forEach(({ id, nome }, i) => {
      const total = contas.casa.get(id) ?? 0;
      const opcao = casa.options[i + 1]; // a primeira é "Todas"
      opcao.text = `${nome} (${total})`;
      opcao.disabled = !total && filtro.casa !== id;
    });
    casa.value = filtro.casa ?? '';
    governantes.setAttribute('aria-pressed', filtro.governantes);
    governantes.disabled = !contas.governantes && !filtro.governantes;
    governantes.lastElementChild.textContent = contas.governantes;
    const ligado = acenderGrupo(arvore, filtro);
    conta.textContent = ligado
      ? t('{quantos} de {total} personagens acesos', { quantos: contas.total, total: arvore.pessoas.size })
      : t('Combine um de cada tipo.');
    limpeza.hidden = !ligado;
    noBotao.textContent = ligado ? contas.total : '';
    noBotao.hidden = !ligado;
    return ligado;
  }
  function mudar(novo) {
    filtro = { ...filtro, ...novo };
    aoMudar(mostrar());
  }
  const limpar = () => mudar(SEM_FILTRO);

  mostrar();
  ligarMenu(menu);
  return { limpar, ativo: () => filtro !== SEM_FILTRO && Boolean(acenderGrupo(arvore, filtro)) };
}
