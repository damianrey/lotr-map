// Som ambiente, gerado por código: vento, mar, folhas, pássaros e, nos eventos, fogo e tremor.
// Não há arquivo de áudio nem música. Só toca depois que a pessoa pede.

const NIVEL = 0.8; // volume geral
const SUAVIZAR = 0.7; // segundos, em média, para um som chegar ao novo volume
const INTERVALO = 0.25; // segundos entre duas leituras do mapa
const SILENCIO = { vento: 0, agudo: 0, mar: 0, folhas: 0, aves: 0, fogo: 0, tremor: 0 };

const limitar = (valor, minimo, maximo) => Math.min(Math.max(valor, minimo), maximo);
const entre = (a, b) => a + Math.random() * (b - a);

/* ---------- a mesa: transforma volumes em som ---------- */

function criarChiado(contexto) {
  const chiado = contexto.createBuffer(1, contexto.sampleRate * 6, contexto.sampleRate);
  const dados = chiado.getChannelData(0);
  for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1;
  return chiado;
}

// Estalos de lenha espalhados ao acaso. Os do fim continuam no começo, para a repetição não ter emenda.
function criarEstalos(contexto) {
  const { sampleRate: taxa } = contexto;
  const estalos = contexto.createBuffer(1, taxa * 7, taxa);
  const dados = estalos.getChannelData(0);
  for (let n = 0; n < 150; n++) {
    const inicio = Math.floor(Math.random() * dados.length);
    const forca = 0.08 + 0.92 * Math.random() ** 5;
    const queda = taxa * entre(0.001, 0.006);
    for (let i = 0; i < queda * 6; i++) dados[(inicio + i) % dados.length] += (Math.random() * 2 - 1) * forca * Math.exp(-i / queda);
  }
  return estalos;
}

/** Monta os sons em um contexto de áudio. Separada de criarSom para poder ser medida sem alto-falante. */
export function criarMesa(contexto) {
  const saida = new GainNode(contexto, { gain: 0 });
  const limite = new DynamicsCompressorNode(contexto, { threshold: -12, knee: 10, ratio: 12, attack: 0.01, release: 0.3 });
  saida.connect(limite).connect(contexto.destination);
  const chiado = criarChiado(contexto);
  const estalos = criarEstalos(contexto);
  const volumes = {};

  const canal = (nome) => {
    volumes[nome] = new GainNode(contexto, { gain: 0 });
    volumes[nome].connect(saida);
    return volumes[nome];
  };

  // Uma fonte de ruído que se repete, começando em outro ponto para dois sons não andarem juntos.
  const tocar = (buffer, ritmo = 1) => {
    const fonte = new AudioBufferSourceNode(contexto, { buffer, loop: true, playbackRate: ritmo });
    fonte.start(0, Math.random() * buffer.duration);
    return fonte;
  };

  const filtro = (type, frequency, Q = 0.7) => new BiquadFilterNode(contexto, { type, frequency, Q });

  // Faz um parâmetro subir e descer devagar.
  const ondular = (parametro, frequencia, quanto) => {
    const onda = new OscillatorNode(contexto, { frequency: frequencia });
    onda.connect(new GainNode(contexto, { gain: quanto })).connect(parametro);
    onda.start(0);
  };

  // Vento: uma faixa estreita do ruído, que sobe e desce sem se repetir de forma clara.
  const sopro = filtro('bandpass', 320, 0.9);
  const rajada = new GainNode(contexto, { gain: 0.6 });
  tocar(chiado).connect(sopro).connect(rajada).connect(canal('vento'));
  for (const [frequencia, quanto] of [[0.071, 90], [0.113, 60]]) ondular(sopro.frequency, frequencia, quanto);
  for (const [frequencia, quanto] of [[0.053, 0.22], [0.137, 0.14]]) ondular(rajada.gain, frequencia, quanto);

  // Mar: duas ondas de ritmo diferente, uma de cada lado.
  const mar = canal('mar');
  for (const [lado, ritmo, frequencia] of [[-0.5, 0.8, 0.091], [0.5, 0.93, 0.127]]) {
    const vaga = new GainNode(contexto, { gain: 0.5 });
    ondular(vaga.gain, frequencia, 0.38);
    const corte = filtro('lowpass', 520);
    ondular(corte.frequency, frequencia, 260);
    tocar(chiado, ritmo).connect(corte).connect(vaga).connect(new StereoPannerNode(contexto, { pan: lado })).connect(mar);
  }

  const folhagem = new GainNode(contexto, { gain: 0.6 });
  ondular(folhagem.gain, 0.19, 0.3);
  tocar(chiado, 1.1).connect(filtro('bandpass', 3400, 0.5)).connect(folhagem).connect(canal('folhas'));

  const fogo = canal('fogo');
  tocar(estalos).connect(filtro('highpass', 500)).connect(fogo);
  const chama = new GainNode(contexto, { gain: 0.35 });
  ondular(chama.gain, 0.6, 0.1);
  tocar(chiado, 0.7).connect(filtro('lowpass', 260)).connect(chama).connect(fogo);

  // Tremor: grave, mas com corte em uma altura que caixas pequenas ainda reproduzem.
  const abalo = new GainNode(contexto, { gain: 0.75 });
  ondular(abalo.gain, 0.43, 0.2);
  tocar(chiado, 0.6).connect(filtro('lowpass', 130, 1.1)).connect(abalo).connect(canal('tremor'));

  const aves = canal('aves');

  return {
    /** Leva cada som ao volume dado, de 0 a 1, sem saltos. */
    definir(mistura) {
      for (const [nome, no] of Object.entries(volumes)) no.gain.setTargetAtTime(mistura[nome], contexto.currentTime, SUAVIZAR);
      sopro.frequency.setTargetAtTime(320 + 260 * mistura.agudo, contexto.currentTime, SUAVIZAR);
    },

    abrir(aberta) {
      saida.gain.setTargetAtTime(aberta ? NIVEL : 0, contexto.currentTime, aberta ? 0.6 : 0.12);
    },

    /** Um pássaro qualquer: de duas a cinco notas curtas, na mesma região da voz. */
    cantar(quando = contexto.currentTime) {
      const tom = entre(2300, 4200);
      const lado = new StereoPannerNode(contexto, { pan: entre(-0.8, 0.8) });
      lado.connect(aves);
      const longe = entre(0.03, 0.1);
      let instante = quando + 0.02;
      for (let n = Math.floor(entre(2, 6)); n > 0; n--) {
        const dura = entre(0.06, 0.15);
        const voz = new OscillatorNode(contexto, { frequency: tom });
        const nota = new GainNode(contexto, { gain: 0 });
        const inicio = tom * entre(0.88, 1.12);
        voz.frequency.setValueAtTime(inicio, instante);
        voz.frequency.exponentialRampToValueAtTime(inicio * entre(0.8, 1.25), instante + dura);
        nota.gain.setValueAtTime(0, instante);
        nota.gain.linearRampToValueAtTime(longe, instante + dura * 0.25);
        nota.gain.linearRampToValueAtTime(0, instante + dura);
        voz.connect(nota).connect(lado);
        voz.start(instante);
        voz.stop(instante + dura);
        if (n === 1) voz.onended = () => lado.disconnect();
        instante += dura + entre(0.03, 0.14);
      }
    },
  };
}

/* ---------- a mistura: o que se ouve em cada ponto do mapa ---------- */

/**
 * Volumes para uma vista. `x` e `y` em milhas, `distancia` em unidades da cena.
 * `momento` é o evento aberto, com o tempo dele, ou null.
 */
export function misturar({ x, y, distancia }, terreno, escuridao, momento) {
  const perto = limitar(1.15 - distancia / 260, 0.25, 1);
  const alcance = limitar(distancia * 4, 20, 320); // milhas
  let [pontos, agua, altura, matas, comAves] = [0, 0, 0, 0, 0];
  for (const [raio, quantos] of [[0, 1], [0.45, 6], [1, 10]]) {
    for (let i = 0; i < quantos; i++) {
      const angulo = (i / quantos) * Math.PI * 2;
      const [px, py] = [x + Math.cos(angulo) * raio * alcance, y + Math.sin(angulo) * raio * alcance];
      const solo = terreno.soloEm(px, py);
      pontos++;
      if (solo <= 0) {
        agua++;
        continue;
      }
      altura += solo;
      const mata = terreno.florestaEm(px, py);
      if (!mata) continue;
      matas++;
      if (!mata.silenciosa) comAves++;
    }
  }
  const terra = pontos - agua;
  const costa = limitar((agua / pontos - 0.12) / 0.88, 0, 1); // um lago ou um rio largo não soa como o mar
  const mistura = {
    ...SILENCIO,
    vento: 0.2 + 0.35 * limitar(altura / Math.max(terra, 1) / 6, 0, 1) + 0.12 * (1 - perto),
    agudo: limitar(altura / Math.max(terra, 1) / 6, 0, 1),
    mar: 0.75 * Math.sqrt(costa) * (0.45 + 0.55 * perto),
    folhas: 0.16 * Math.sqrt(matas / pontos) * perto,
    aves: Math.sqrt(comAves / pontos) * perto * (1 - limitar(escuridao * 1.6, 0, 1)),
  };
  if (!momento) return mistura;

  const { evento, tempo } = momento;
  for (const { tipo, inicio, fim, ate, ...etapa } of evento.etapas ?? []) {
    // Cresce no primeiro segundo e some no último. Fogo e erupção podem durar além do fim da etapa.
    const ultimo = tipo === 'fogo' || tipo === 'erupcao' ? (ate ?? fim + 6) : fim;
    const presenca = Math.min(limitar(tempo - inicio, 0, 1), limitar(ultimo - tempo, 0, 1));
    if (!presenca) continue;
    const longe = etapa.x === undefined ? 0 : Math.hypot(etapa.x - x, etapa.y - y) / Math.max(distancia * 7, 80);
    const volume = presenca * limitar(1.8 - longe, 0, 1);
    const somar = (nome, quanto) => (mistura[nome] = Math.max(mistura[nome], quanto * volume));
    if (tipo === 'fogo') somar('fogo', 0.6);
    if (tipo === 'erupcao') somar('tremor', 0.5 + 0.4 * limitar(etapa.forca ?? 1, 0, 1));
    if (tipo === 'erupcao' && etapa.brasas !== false) somar('fogo', 0.5);
    if (tipo === 'onda' || tipo === 'afundar') somar('mar', 1);
    if (tipo === 'onda' || tipo === 'afundar') somar('tremor', 0.6);
  }
  if (mistura.fogo > 0.1 || mistura.tremor > 0.1) mistura.aves = 0;
  return mistura;
}

/* ---------- liga, desliga e acompanha o mapa ---------- */

/** `ouvir()` devolve { vista, escuridao, momento }, na hora em que o som precisa deles. */
export function criarSom(terreno, ouvir) {
  let contexto = null;
  let mesa = null;
  let ligado = false;
  let descanso;
  let falta = 0; // segundos até a próxima leitura do mapa
  let proximaAve = 0;
  let aves = 0;

  // Com a página escondida, o som para junto com o mapa.
  const acertar = () => {
    if (!contexto) return;
    if (ligado && !document.hidden) contexto.resume().catch(() => {});
    else contexto.suspend().catch(() => {});
  };
  document.addEventListener('visibilitychange', acertar);

  return {
    disponivel: 'AudioContext' in window,

    /** Chamar em resposta a um clique ou tecla: o navegador só deixa o som começar assim. */
    ligar(valor) {
      ligado = valor;
      clearTimeout(descanso);
      if (ligado && !contexto) {
        contexto = new AudioContext({ latencyHint: 'playback' });
        mesa = criarMesa(contexto);
      }
      mesa?.abrir(ligado);
      falta = 0;
      if (ligado) acertar();
      else descanso = setTimeout(acertar, 900); // depois de o volume baixar, para não estalar
    },

    /** Chamar a cada quadro. */
    atualizar(dt) {
      if (!ligado) return;
      falta -= dt;
      if (falta <= 0) {
        falta = INTERVALO;
        const { vista, escuridao, momento } = ouvir();
        const mistura = misturar(vista, terreno, escuridao, momento);
        mesa.definir(mistura);
        aves = mistura.aves;
      }
      proximaAve -= dt;
      if (proximaAve > 0 || aves < 0.05) return;
      mesa.cantar();
      proximaAve = entre(0.6, 4.5) / Math.max(aves, 0.3);
    },
  };
}
