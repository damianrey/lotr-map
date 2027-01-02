// A régua em que se escolhe um ano da era: fica na linha do tempo ou, sem espaço, no painel dos reinos.
// Quem usa teclado ou leitor de tela mexe no controle de faixa do navegador; o dedo e o mouse arrastam a régua toda.

import { elemento, ornamento } from './comum.js';
import { t } from './idioma.js';

const IMA = 6; // pixels: arrastando perto de uma marca, a régua para nela
const SALTO = 100; // anos de Page Up e Page Down
// Anos entre os traços e entre os números: a Primeira Era é curta, e pede mais deles.
const escala = (ultimo) => (ultimo > 1000 ? [100, 500] : [50, 100]);

/** `aoMover(ano, soltou)` é chamada a cada mudança; `soltou` é false enquanto o dedo arrasta. Devolve { elemento, montar, mostrar }. */
export function criarReguaDoAno(aoMover) {
  const regua = elemento('div');
  regua.className = 'anos';
  const fio = elemento('div');
  fio.className = 'anos-fio';
  const marcas = elemento('div');
  marcas.setAttribute('aria-hidden', 'true');
  const balao = elemento('span');
  balao.className = 'anos-balao';
  balao.setAttribute('aria-hidden', 'true');
  const faixa = elemento('input');
  Object.assign(faixa, { type: 'range', step: 1 });
  faixa.setAttribute('aria-label', t('Ano'));
  fio.append(marcas, faixa, balao);
  regua.append(fio);

  let primeiro = 1;
  let ultimo = 2;
  let paradas = []; // anos com marca, que puxam o dedo
  let nomeDaEra = '';
  let arrastando = false;
  const parte = (ano) => (ano - primeiro) / (ultimo - primeiro);

  function marcar(classe, ano, conteudo) {
    const marca = elemento('span');
    marca.className = classe;
    marca.style.setProperty('--x', parte(ano));
    if (conteudo) marca.append(conteudo);
    marcas.append(marca);
  }

  function anoEm(x) {
    const { left, width } = fio.getBoundingClientRect();
    const ponto = Math.min(1, Math.max(0, (x - left) / width));
    const perto = paradas.map((ano) => ({ ano, longe: Math.abs(parte(ano) - ponto) * width })).sort((a, b) => a.longe - b.longe)[0];
    return perto?.longe <= IMA ? perto.ano : Math.round(primeiro + ponto * (ultimo - primeiro));
  }

  const ir = (ano, soltou) => aoMover(Math.min(ultimo, Math.max(primeiro, ano)), soltou);

  regua.addEventListener('pointerdown', (evento) => {
    if (!evento.isPrimary || evento.button) return;
    evento.preventDefault(); // não seleciona texto nem tira o foco da faixa
    faixa.focus({ preventScroll: true });
    regua.setPointerCapture(evento.pointerId);
    arrastando = true;
    ir(anoEm(evento.clientX), false);
  });
  regua.addEventListener('pointermove', (evento) => {
    if (arrastando) ir(anoEm(evento.clientX), false);
  });
  for (const tipo of ['pointerup', 'pointercancel']) {
    regua.addEventListener(tipo, () => {
      if (arrastando) ir(Number(faixa.value), true);
      arrastando = false;
    });
  }
  faixa.addEventListener('input', () => ir(Number(faixa.value), false));
  faixa.addEventListener('change', (evento) => evento.stopPropagation()); // a linha do tempo toma toda mudança por troca de era
  faixa.addEventListener('keydown', (tecla) => {
    const salto = { PageUp: SALTO, PageDown: -SALTO }[tecla.key];
    if (!salto) return;
    tecla.preventDefault();
    ir(Number(faixa.value) + salto, false);
  });

  return {
    elemento: regua,

    /** Refaz as marcas para uma era. `eventos` e `momentos` são anos. */
    montar({ extremos, eventos, momentos, era }) {
      [primeiro, ultimo] = extremos;
      nomeDaEra = era;
      paradas = [...eventos, ...momentos];
      Object.assign(faixa, { min: primeiro, max: ultimo });
      marcas.replaceChildren();
      marcar('anos-numero', primeiro, String(primeiro));
      const [passo, comNumero] = escala(ultimo);
      for (let ano = passo; ano <= ultimo; ano += passo) {
        const cheio = ano % comNumero === 0;
        marcar(cheio ? 'anos-traco cheio' : 'anos-traco', ano);
        if (cheio) marcar(ano % (2 * comNumero) ? 'anos-numero meio' : 'anos-numero', ano, String(ano));
      }
      for (const ano of momentos) marcar('anos-momento', ano);
      for (const ano of eventos) marcar('anos-evento', ano, ornamento('estrela'));
    },

    mostrar(ano) {
      faixa.value = ano;
      faixa.setAttribute('aria-valuetext', `${ano}, ${nomeDaEra}`);
      fio.style.setProperty('--ano', parte(ano));
      balao.textContent = ano;
    },
  };
}
