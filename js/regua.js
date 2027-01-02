// A régua: o painel da medida, a linha no mapa e as marcas dos pontos soltos. As contas estão em js/medida.js.

import * as THREE from 'three';
import { mostrarAviso } from './comum.js';
import { idiomaAtual, t } from './idioma.js';
import { nomeNaEra } from './interface.js';
import { MAXIMO_DE_PONTOS, medir } from './medida.js';
import { criarMarca } from './rotas.js';
import { criarTrajeto } from './trajeto.js';

const AVISOS = {
  'grande-mar': 'O Grande Mar está encurtado neste mapa: não dá para medir até Aman nem até Númenor.',
  beleriand: 'Beleriand está menor aqui do que nos livros, por isso faltam os dias de viagem.',
  mar: 'Há mar no caminho, por isso faltam os dias de viagem.',
  aproximado: 'Posição aproximada. O caminho real é mais longo.',
  area: 'Regiões, serras e matas contam pelo meio. O caminho real é mais longo.',
};
const COMUM = 'O caminho real é mais longo.';

const TETO = 16; // unidades da cena: acima do pico mais alto
const PASSO = 0.4; // unidades entre as amostras ao procurar o chão sob o toque

/**
 * `aoMudar` é chamada quando a medida muda. Devolve { ativa, pontos, abrir, acrescentar, marcarChao, fechar, ajustarTela, definirCores }.
 */
export function ligarRegua({ cena, terreno, camera, nomes, aoMudar }) {
  const id = (nome) => document.getElementById(`medida-${nome}`);
  const painel = document.getElementById('medida');
  const [titulo, modo, total, dias, aviso, desfazer] = ['titulo', 'modo', 'total', 'dias', 'aviso', 'desfazer'].map(id);
  const linha = criarTrajeto(cena, terreno, { tracejada: false });
  const raio = new THREE.Raycaster();
  let marcas = [];
  let pontos = [];
  let era = null;
  let cor = null;

  const numero = (n) => n.toLocaleString(idiomaAtual());
  const nomeDe = ({ lugar }) => (lugar ? nomeNaEra(lugar, era) : t('ponto no mapa'));
  const diasEscritos = (n) => (n ? t(n === 1 ? '1 dia' : '{n} dias', { n: numero(n) }) : t('menos de 1 dia'));

  function escrever() {
    const medida = medir(pontos, era, terreno.soloEm);
    const noCaminho = pontos.length - 2;
    titulo.textContent = medida ? t('De {de} a {ate}', { de: nomeDe(pontos[0]), ate: nomeDe(pontos.at(-1)) }) : nomeDe(pontos[0]);
    if (!medida) modo.textContent = t('Medir distância');
    else if (!noCaminho) modo.textContent = t('Em linha reta');
    else modo.textContent = t(noCaminho === 1 ? 'Passando por 1 ponto' : 'Passando por {n} pontos', { n: noCaminho });

    total.hidden = !medida?.milhas && medida?.milhas !== 0;
    if (!total.hidden) {
      const texto = medida.aviso === 'beleriand' ? 'Cerca de {milhas} milhas ({km} km)' : '{milhas} milhas ({km} km)';
      total.textContent = t(texto, { milhas: numero(medida.milhas), km: numero(medida.km) });
    }
    dias.hidden = !medida?.dias;
    for (const valor of dias.querySelectorAll('dd')) valor.textContent = medida?.dias ? diasEscritos(medida.dias[valor.dataset.ritmo]) : '';
    aviso.textContent = t(medida ? (AVISOS[medida.aviso] ?? COMUM) : 'Escolha outro lugar no mapa ou na busca. Tocar no chão marca um ponto do caminho.');
    desfazer.setAttribute('aria-disabled', pontos.length < 2);
  }

  function apagarMarcas() {
    for (const { grupo } of marcas) {
      cena.remove(grupo);
      grupo.traverse(({ geometry, material }) => (geometry?.dispose(), material?.dispose()));
    }
    marcas = [];
  }

  function desenhar() {
    linha.mostrar(pontos);
    apagarMarcas();
    for (const { x, y, lugar } of pontos) {
      if (lugar) continue;
      const marca = criarMarca('ponto', cor ?? undefined);
      const onde = terreno.paraCena(x, y);
      onde.y = terreno.alturaEm(x, y) + 0.1;
      marca.colocar(onde);
      cena.add(marca.grupo);
      marcas.push(marca);
    }
    nomes.destacar(pontos.flatMap(({ lugar }) => lugar?.id ?? []), pontos.at(-1)?.lugar?.id ?? null);
  }

  function mudar() {
    escrever();
    desenhar();
    aoMudar();
  }

  /** O chão sob o ponto da tela, em milhas, ou null no mar e fora do mapa. */
  function chaoEm(x, y, largura, altura) {
    raio.setFromCamera(new THREE.Vector2((x / largura) * 2 - 1, 1 - (y / altura) * 2), camera.camera);
    const { origin: olho, direction: rumo } = raio.ray;
    if (rumo.y >= -0.01) return null; // olha para o céu
    const { oeste, leste, norte, sul } = terreno.limites;
    const ponto = new THREE.Vector3();
    for (let s = Math.max(0, (TETO - olho.y) / rumo.y); ; s += PASSO) {
      ponto.copy(olho).addScaledVector(rumo, s);
      const onde = terreno.emMilhas(ponto);
      const noMapa = onde.x > oeste && onde.x < leste && onde.y > norte && onde.y < sul;
      const solo = noMapa ? terreno.soloEm(onde.x, onde.y) : -1;
      if (solo > 0 && ponto.y <= solo) return { x: Math.round(onde.x), y: Math.round(onde.y) };
      if (ponto.y <= 0) return null;
    }
  }

  const api = {
    get ativa() {
      return pontos.length > 0;
    },
    get pontos() {
      return pontos;
    },

    /** Começa uma medida pelos pontos { x, y, lugar? }. Com mais de um, a câmera mostra a linha toda. */
    abrir(novos, eraDaMedida) {
      era = eraDaMedida;
      pontos = [...novos];
      painel.hidden = false;
      mudar();
      if (pontos.length > 1) camera.enquadrar(pontos);
      titulo.focus({ preventScroll: true });
    },

    /** Leva a linha até mais um ponto. Com `mostrar`, a câmera se afasta até ela caber na tela. */
    acrescentar(ponto, mostrar = false) {
      const { lugar } = ponto;
      if (lugar && !lugar.eras.includes(era)) mostrarAviso('Esse lugar não existe na era mostrada.', 4);
      else if (pontos.length >= MAXIMO_DE_PONTOS) mostrarAviso('A régua já tem o máximo de pontos.', 4);
      else if (!lugar || pontos.at(-1).lugar !== lugar) {
        pontos.push(ponto);
        mudar();
        if (mostrar) camera.enquadrar(pontos);
      }
    },

    /** Toque no mapa fora dos nomes, em pixels do canvas. */
    marcarChao(x, y, largura, altura) {
      const chao = chaoEm(x, y, largura, altura);
      if (chao) api.acrescentar(chao);
      else mostrarAviso('Toque em terra firme para marcar um ponto.', 3);
    },

    fechar() {
      if (!api.ativa) return;
      pontos = [];
      painel.hidden = true;
      linha.apagar();
      apagarMarcas();
      nomes.destacar();
      aoMudar();
    },

    /** Devolve as áreas da tela cobertas pelas marcas, para os nomes desviarem delas. */
    ajustarTela(largura, altura, distancia) {
      linha.ajustarTela(largura, altura, distancia);
      return marcas.flatMap((marca) => {
        marca.ajustarTela(camera.camera, altura);
        return marca.caixa(camera.camera, largura, altura) ?? [];
      });
    },

    definirCores(cores) {
      linha.definirCores(cores);
      cor = cores.destaque;
      if (api.ativa) desenhar();
    },
  };

  const fecharPelaPessoa = () => {
    api.fechar();
    document.querySelector('#mapa canvas').focus({ preventScroll: true });
  };
  id('fechar').addEventListener('click', fecharPelaPessoa);
  desfazer.addEventListener('click', () => {
    if (pontos.length < 2) return;
    pontos.pop();
    mudar();
  });
  // Esc vale também com o foco no mapa. Com um menu aberto, fecha só o menu: por isso, antes de ele receber a tecla.
  document.addEventListener(
    'keydown',
    (tecla) => {
      if (tecla.key === 'Escape' && api.ativa && !document.querySelector('.hud details[open]')) fecharPelaPessoa();
    },
    true,
  );
  return api;
}
