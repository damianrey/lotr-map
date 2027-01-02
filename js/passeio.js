// Leva o mapa pelas paradas de uma vida: troca a era, desenha a linha, numera os lugares e move a câmera.

import { nomeNaEra } from './interface.js';
import { ligarPainelDaVida } from './painel-vida.js';
import { criarTrajeto } from './trajeto.js';
import { criarPasseio, numerosNaEra, trechoAte } from './vidas.js';

const DISTANCIA = 75; // da câmera, no máximo: de mais longe, o nome de uma serra ou região inteira pode não caber

const proximoQuadro = () => new Promise((pronto) => requestAnimationFrame(pronto));

/**
 * `trocarEra(era, imediata)` devolve false se a era não veio, e `manterEra` desiste da que ainda não chegou. `aoMudar` é chamada quando o painel muda.
 * Devolve { vida, parada, lugar, abrir, fechar, pausar, atualizar, definirCores, ajustarTela }.
 */
export function ligarVidas({ cena, terreno, camera, nomes, lugares, distanciaDe, trocarEra, manterEra, aoMudar, aoVerEvento }) {
  const porId = new Map(lugares.map((lugar) => [lugar.id, lugar]));
  const trajeto = criarTrajeto(cena, terreno);
  let vida = null;
  let passeio = null;
  let pedido = 0; // número da última visita pedida: uma mais nova desfaz a anterior
  let chegou = false; // o mapa já mostra a parada atual
  let mostrada = null; // última parada que o mapa mostrou

  const lugarDa = (i) => porId.get(vida.paradas[i].lugar);
  const nomeDa = (i) => nomeNaEra(lugarDa(i), vida.paradas[i].era);

  const painel = ligarPainelDaVida({
    aoIr: (i) => passeio.irPara(i),
    aoPasso: (sentido) => passeio.passo(sentido),
    aoTocar: () => (passeio.tocando ? passeio.pausar() : passeio.tocar()),
    aoVerEvento: () => aoVerEvento(vida, passeio.atual),
    aoFechar() {
      api.fechar();
      manterEra();
      document.querySelector('#mapa canvas').focus({ preventScroll: true });
    },
  });

  function escrever() {
    painel.mostrar({ vida, atual: passeio.atual, tocando: passeio.tocando, lugar: nomeDa(passeio.atual) });
    aoMudar();
  }

  function limparMapa() {
    trajeto.apagar();
    nomes.numerar(null);
    nomes.destacar();
  }

  async function visitar(i, imediata = false) {
    const este = ++pedido;
    const { era } = vida.paradas[i];
    chegou = false;
    if (mostrada !== null && vida.paradas[mostrada].era !== era) limparMapa();
    const veio = await trocarEra(era, imediata);
    while (veio && este === pedido && terreno.emTransicao()) await proximoQuadro();
    if (este !== pedido) return;
    if (!veio) {
      // Sem o mapa da era, volta à parada que ainda está à vista.
      if (mostrada === null) api.fechar();
      else passeio.irPara(mostrada);
      return;
    }
    const lugar = lugarDa(i);
    const numeros = numerosNaEra(vida.paradas, era);
    trajeto.mostrar(trechoAte(vida.paradas, i).map((id) => porId.get(id)));
    nomes.numerar(numeros);
    nomes.destacar([...numeros.keys()], lugar.id);
    camera.visitar({ x: lugar.x, y: lugar.y, distancia: Math.min(DISTANCIA, distanciaDe(lugar)), giro: lugar.vista });
    mostrada = i;
    chegou = true;
    aoMudar();
  }

  const api = {
    get vida() {
      return vida;
    },
    get parada() {
      return passeio?.atual ?? 0;
    },
    /** O lugar que o mapa mostra agora, ou null no meio do caminho. */
    get lugar() {
      return vida && chegou ? lugarDa(passeio.atual) : null;
    },

    abrir(nova, parada = 0, foco = true) {
      if (vida) api.fechar();
      vida = nova;
      passeio = criarPasseio(nova.paradas, parada, ({ atual, mudouParada }) => {
        escrever();
        if (mudouParada) visitar(atual);
      });
      painel.abrir(nova, nova.paradas.map((_, i) => nomeDa(i)), foco);
      escrever();
      visitar(parada, true);
    },

    fechar() {
      if (!vida) return;
      pedido++;
      vida = passeio = mostrada = null;
      chegou = false;
      painel.fechar();
      limparMapa();
      aoMudar();
    },

    pausar: () => passeio?.pausar(),

    /** Chamar a cada quadro. */
    atualizar: (dt) => passeio?.atualizar(dt, chegou && camera.parada),

    definirCores: trajeto.definirCores,
    ajustarTela: trajeto.ajustarTela,
  };
  return api;
}
