// Viagens dia a dia: eventos com "calendario" e "viajantes" em dados/eventos.json.
// Cada viajante tem um percurso com datas; a posição dele depende só do dia.

import * as THREE from 'three';
import { t } from './idioma.js';
import { apoiar, criarLinha, criarMarca, naTela, PASSO_CAMINHO } from './rotas.js';

const { clamp: limitar, lerp: misturar } = THREE.MathUtils;

/* ---------- calendário do Condado: doze meses de 30 dias e cinco dias fora deles ---------- */

const MESES = 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
const DIAS_DO_ANO = 365;
const RITMO_PADRAO = 1; // segundos por dia

// O ano abre com o segundo dia de Yule e fecha com o primeiro; os três dias do meio vêm depois de junho.
const numeroDoDia = (dia, mes, ano) => ano * DIAS_DO_ANO + 1 + (mes - 1) * 30 + (dia - 1) + (mes > 6 ? 3 : 0);

/** O contrário: { dia, mes, ano }, ou { yule, ano } e { meio, ano } nos dias fora dos meses. */
function lerNumero(numero) {
  const ano = Math.floor(numero / DIAS_DO_ANO);
  const noAno = numero - ano * DIAS_DO_ANO;
  if (noAno === 0 || noAno === DIAS_DO_ANO - 1) return { yule: noAno ? 1 : 2, ano };
  if (noAno > 180 && noAno < 184) return { meio: true, ano };
  const corrido = noAno - 1 - (noAno > 183 ? 3 : 0);
  return { dia: (corrido % 30) + 1, mes: Math.floor(corrido / 30) + 1, ano };
}

function nomeDoDia(numero) {
  const { dia, mes, yule, meio, ano } = lerNumero(numero);
  if (yule) return t('{yule}º dia de Yule de {ano}', { yule, ano });
  if (meio) return t('Meio do ano de {ano}', { ano });
  return t('{dia} de {mes} de {ano}', { dia: dia === 1 ? t('1º') : dia, mes: t(MESES[mes - 1]), ano });
}

/** Lê "23/9/3018", "23/9" ou "23/9 18h". Sem hora, vale o meio-dia. */
function lerData(texto) {
  const partes = /^(\d{1,2})\/(\d{1,2})(?:\/(\d+))?(?: (\d{1,2})h)?$/.exec(texto);
  const [dia, mes, ano, hora] = (partes ?? []).slice(1).map((n) => (n === undefined ? undefined : Number(n)));
  if (!partes || dia < 1 || dia > 30 || mes < 1 || mes > 12 || hora > 23) {
    throw new Error(`a data "${texto}" não vale; use "dia/mês" ou "dia/mês 18h", com meses de 30 dias`);
  }
  return { dia, mes, ano, hora: hora ?? 12 };
}

/**
 * Liga os segundos da animação aos dias da viagem. Os dias são contados de zero, a partir de `inicio`.
 * `ritmo` diz quantos segundos dura cada dia, até certa data: [{ "ate": "24/12", "segundos": 0.1 }].
 */
function criarCalendario({ inicio, fim, ritmo = [] }) {
  const abertura = lerData(inicio);
  if (abertura.ano === undefined) throw new Error('"calendario.inicio" precisa do ano, como "23/9/3018"');
  const primeiro = numeroDoDia(abertura.dia, abertura.mes, abertura.ano);
  // Sem ano, vale a primeira vez que a data aparece depois do início.
  const diaDe = (texto) => {
    const { dia, mes, ano, hora } = lerData(texto);
    let numero = numeroDoDia(dia, mes, ano ?? abertura.ano);
    if (ano === undefined && numero < primeiro) numero += DIAS_DO_ANO;
    return numero - primeiro + hora / 24;
  };
  const total = Math.floor(diaDe(fim)) + 1;
  if (total < 1) throw new Error('"calendario.fim" vem antes do início');

  const trechos = [];
  let de = 0;
  let segundo = 0;
  const abrirTrecho = (ate, segundos) => {
    if (!(ate > de) || !(segundos > 0)) throw new Error('"calendario.ritmo" precisa de datas em ordem, dentro do calendário, e de "segundos" maior que zero');
    trechos.push({ de, ate, segundo, segundos });
    segundo += (ate - de) * segundos;
    de = ate;
  };
  for (const { ate, segundos } of ritmo) abrirTrecho(Math.min(Math.floor(diaDe(ate)) + 1, total), segundos);
  if (de < total) abrirTrecho(total, trechos.at(-1)?.segundos ?? RITMO_PADRAO);

  const calendario = {
    total,
    duracao: segundo,
    diaDe,
    diaEm(tempo) {
      const t = limitar(tempo, 0, segundo);
      const trecho = trechos.findLast((outro) => t >= outro.segundo);
      return Math.min(trecho.de + (t - trecho.segundo) / trecho.segundos, total);
    },
    tempoDe(dia) {
      const d = limitar(dia, 0, total);
      const trecho = trechos.findLast((outro) => d >= outro.de);
      return trecho.segundo + (d - trecho.de) * trecho.segundos;
    },
    /** Dia inteiro a que um instante pertence, contado de zero. O último instante ainda é do último dia. */
    numeroEm: (dia) => limitar(Math.floor(dia + 1e-6), 0, total - 1),
    /** Segundo em que termina o dia `numero`, com tudo o que aconteceu nele. */
    fimDoDia: (numero) => (numero < 0 ? 0 : numero >= total - 1 ? segundo : calendario.tempoDe(numero + 0.99)),
    nomeDe: (dia) => nomeDoDia(primeiro + calendario.numeroEm(dia)),
    /** Dias em que começa um mês. */
    meses: Array.from({ length: total }, (_, dia) => dia).filter((dia) => lerNumero(primeiro + dia).dia === 1),
  };
  return calendario;
}

/** Prepara os eventos com calendário: a duração sai do ritmo dos dias. Um calendário errado é apontado por `conferirViagens`. */
export function prepararCalendario(evento) {
  if (!evento.calendario) return;
  try {
    evento.diario = criarCalendario(evento.calendario);
    evento.duracao = evento.diario.duracao;
  } catch {
    evento.diario = null;
  }
}

/* ---------- conferência do JSON ---------- */

const ehPar = (p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]);

export function conferirViagens({ calendario, viajantes, era }, terreno) {
  if (!calendario) return ['falta "calendario", com "inicio" e "fim"'];
  let diario;
  try {
    diario = criarCalendario(calendario);
  } catch (erro) {
    return [`calendário: ${erro.message}`];
  }
  if (!Array.isArray(viajantes) || !viajantes.length) return ['"viajantes" está vazia'];
  const { oeste, leste, norte, sul } = terreno.limitesDaEra(era);
  const erros = [];
  const nomes = [];
  viajantes.forEach((viajante, i) => {
    const { nome, cor, percurso } = viajante ?? {};
    const erro = (texto) => erros.push(`viajante ${nome ?? i + 1}: ${texto}`);
    if (typeof nome !== 'string' || !nome || nomes.includes(nome)) erro('precisa de um "nome" só dele');
    if (!/^#[\da-f]{6}$/i.test(cor)) erro('"cor" deve ser como "#1f6f8b"');
    if (!Array.isArray(percurso) || !percurso.length) {
      erro('"percurso" está vazio');
      return;
    }
    if (percurso[0]?.pontos?.length !== 1 && !percurso[0]?.com) erro('a primeira parada precisa de "com" ou de "pontos" com um só par');
    let livre = 0; // dia a partir do qual ele pode partir
    percurso.forEach((parada, j) => {
      const { dia, ate, pontos, com, texto } = parada ?? {};
      const problema = (frase) => erro(`parada ${j + 1} (${dia}): ${frase}`);
      try {
        const chegada = diario.diaDe(dia);
        const saida = ate === undefined ? chegada : diario.diaDe(ate);
        if (chegada < livre || (pontos && j && chegada === livre)) problema('vem antes da hora em que a parada anterior termina');
        if (saida < chegada) problema('"ate" vem antes de "dia"');
        if (saida > diario.total) problema('fica fora do calendário');
        livre = saida;
      } catch (falha) {
        problema(falha.message);
      }
      if (com !== undefined && !nomes.includes(com)) problema(`"com" deve citar um viajante que vem antes na lista: ${nomes.join(', ') || 'não há nenhum'}`);
      if (com !== undefined && pontos) problema('use "com" ou "pontos", não os dois');
      if (texto !== undefined && typeof texto !== 'string') problema('"texto" deve ser um texto');
      if (pontos === undefined) return;
      if (!Array.isArray(pontos) || !pontos.length || !pontos.every(ehPar)) problema('"pontos" precisa de um ou mais pares [x, y]');
      else if (pontos.some(([x, y]) => x < oeste || x > leste || y < norte || y > sul)) problema('há pontos fora do mapa');
    });
    nomes.push(nome);
  });
  return erros;
}

/* ---------- trajeto: a posição de um viajante em cada dia ---------- */

const PERTO = 1e-4; // unidades da cena

/** Junta as paradas em uma lista de amostras { p, dia }, com curvas suaves entre elas. */
function criarTrajeto(percurso, diario, terreno, companheiros) {
  const amostras = [];
  const guardar = (p, dia) => {
    const [antes, ultima] = [amostras.at(-2), amostras.at(-1)];
    // Parado, bastam duas amostras: a chegada e a partida.
    if (antes && antes.p.distanceTo(p) < PERTO && ultima.p.distanceTo(p) < PERTO) ultima.dia = dia;
    else amostras.push({ p: p.clone(), dia });
  };

  // Caminho sozinho: nós da curva. Só as paradas têm hora de chegada e de partida.
  let nos = [];
  function fecharCurva() {
    const curva = nos.length > 1 && new THREE.CatmullRomCurve3(nos.map(({ p }) => p), false, 'centripetal');
    let perna = [];
    nos.forEach((no, i) => {
      if (i) {
        const divisoes = Math.max(1, Math.ceil(no.p.distanceTo(nos[i - 1].p) / PASSO_CAMINHO));
        for (let k = 1; k <= divisoes; k++) perna.push(k === divisoes ? no.p : curva.getPoint((i - 1 + k / divisoes) / (nos.length - 1)));
      }
      if (no.chegada === undefined) return;
      if (perna.length) {
        // Entre duas paradas, o passo é constante.
        const partida = amostras.at(-1);
        let s = 0;
        const percorrido = perna.map((p, k) => (s += p.distanceTo(k ? perna[k - 1] : partida.p)));
        const { dia } = partida;
        perna.forEach((p, k) => guardar(p, s ? misturar(dia, no.chegada, percorrido[k] / s) : no.chegada));
        perna = [];
      } else guardar(no.p, no.chegada);
      if (no.saida > no.chegada) guardar(no.p, no.saida);
    });
    nos = [];
  }

  percurso.forEach(({ dia, ate, pontos, com }, i) => {
    const chegada = diario.diaDe(dia);
    let saida = ate === undefined ? chegada : diario.diaDe(ate);
    if (com) {
      const outro = companheiros.get(com);
      if (ate === undefined) saida = percurso[i + 1] ? diario.diaDe(percurso[i + 1].dia) : diario.total;
      if (nos.length) nos.push({ p: outro.em(chegada, new THREE.Vector3()).setY(0), chegada, saida: chegada });
      fecharCurva();
      for (const amostra of outro.entre(chegada, saida)) guardar(amostra.p.setY(0), amostra.dia);
      nos.push({ p: amostras.at(-1).p.clone(), chegada: saida, saida });
    } else if (pontos) {
      const novos = pontos.map(([x, y]) => ({ p: terreno.paraCena(x, y) }));
      Object.assign(novos.at(-1), { chegada, saida });
      nos.push(...novos);
    } else nos.at(-1).saida = Math.max(nos.at(-1).saida, chegada, saida); // só um texto: ele não saiu do lugar
  });
  fecharCurva();
  apoiar(amostras.map(({ p }) => p), (p) => {
    const { x, y } = terreno.emMilhas(p);
    return terreno.alturaEm(x, y);
  });

  function em(dia, destino) {
    let [antes, depois] = [0, amostras.length - 1];
    if (dia <= amostras[0].dia) return destino.copy(amostras[0].p);
    if (dia >= amostras[depois].dia) return destino.copy(amostras[depois].p);
    while (depois - antes > 1) {
      const meio = (antes + depois) >> 1;
      if (amostras[meio].dia <= dia) antes = meio;
      else depois = meio;
    }
    const [a, b] = [amostras[antes], amostras[depois]];
    return destino.lerpVectors(a.p, b.p, b.dia > a.dia ? (dia - a.dia) / (b.dia - a.dia) : 1);
  }

  return {
    amostras,
    em,
    entre: (de, ate) => [
      { p: em(de, new THREE.Vector3()), dia: de },
      ...amostras.filter(({ dia }) => dia > de && dia < ate).map(({ p, dia }) => ({ p: p.clone(), dia })),
      { p: em(ate, new THREE.Vector3()), dia: ate },
    ],
  };
}

/** O que contar de um viajante em cada dia: o texto vale desde o começo do dia, ou da hora, se já houve outro no mesmo dia. */
function criarRelato(percurso, diario) {
  const textos = [];
  for (const { dia, texto } of percurso) {
    if (!texto) continue;
    const momento = diario.diaDe(dia);
    const manha = Math.floor(momento);
    textos.push({ texto, desde: textos.at(-1)?.desde >= manha ? momento : manha });
  }
  return (dia) => (textos.findLast(({ desde }) => dia >= desde) ?? textos[0])?.texto ?? '';
}

/* ---------- desenho: uma linha e uma marca para cada viajante ---------- */

const VAO_LINHAS = 4.6; // pixels entre as linhas de quem viaja junto
const VAO_MARCAS = 15; // idem, entre as marcas
const JANELA = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2]; // segundos em volta do instante; a média deles suaviza a câmera
const VISTA_JUNTOS = 34; // distância mínima da câmera com todos na tela
const VISTA_DE_UM = 22; // idem, ao acompanhar um só

const brilho = new THREE.Color();
const contornoDe = (cor) => {
  const { r, g, b } = brilho.set(cor);
  return 0.21 * r + 0.72 * g + 0.07 * b > 0.4 ? '#2a1a08' : '#f7ecd0';
};

export function criarViagens({ diario, viajantes }, terreno) {
  const objeto = new THREE.Group();
  const trajetos = new Map();
  const grupo = viajantes.map(({ nome, cor, percurso }, i) => {
    const trajeto = criarTrajeto(percurso, diario, terreno, trajetos);
    trajetos.set(nome, trajeto);
    const linha = criarLinha(
      trajeto.amostras.map(({ p }) => p),
      trajeto.amostras.map(({ dia }) => dia),
      (i - (viajantes.length - 1) / 2) * VAO_LINHAS,
    );
    linha.definirCores(cor, contornoDe(cor));
    const marca = criarMarca('ponto', cor);
    objeto.add(linha.objeto, marca.grupo);
    return { nome, cor, trajeto, linha, marca, relato: criarRelato(percurso, diario) };
  });
  const ponto = new THREE.Vector3();

  return {
    objeto,

    definirTempo(tempo) {
      const dia = diario.diaEm(tempo);
      for (const { trajeto, linha, marca } of grupo) {
        linha.definir(dia);
        marca.colocar(trajeto.em(dia, ponto));
      }
    },

    relatosEm(tempo) {
      const dia = diario.diaEm(tempo);
      return grupo.map(({ nome, cor, relato }) => ({ nome, cor, texto: relato(dia) }));
    },

    vistaEm(tempo, alvo) {
      const seguidos = alvo === null ? grupo : [grupo[alvo]];
      const vista = { x: 0, y: 0, distancia: 0 };
      for (const passo of JANELA) {
        const dia = diario.diaEm(tempo + passo);
        const lugares = seguidos.map(({ trajeto }) => terreno.emMilhas(trajeto.em(dia, ponto)));
        const [xs, ys] = [lugares.map(({ x }) => x), lugares.map(({ y }) => y)];
        const [largura, altura] = [xs, ys].map((v) => (Math.max(...v) - Math.min(...v)) / 10);
        vista.x += (Math.max(...xs) + Math.min(...xs)) / 2 / JANELA.length;
        vista.y += (Math.max(...ys) + Math.min(...ys)) / 2 / JANELA.length;
        vista.distancia += (alvo === null ? Math.max(VISTA_JUNTOS, Math.max(largura, altura * 1.4) * 1.5 + 22) : VISTA_DE_UM) / JANELA.length;
      }
      return vista;
    },

    /** Afasta as marcas que se encontram e devolve a área e o nome de cada uma. */
    ajustarTela(camera, largura, altura) {
      const visiveis = grupo.map(({ marca }, i) => ({ i, p: naTela(marca.grupo.position, camera, largura, altura) })).filter(({ p }) => p);
      const lados = grupo.map(() => 0);
      for (let volta = 0; volta < 8; volta++) {
        for (const a of visiveis) {
          for (const b of visiveis) {
            if (b.i <= a.i) continue;
            const vao = VAO_MARCAS * limitar(1.6 - Math.abs(a.p.y - b.p.y) / VAO_MARCAS, 0, 1);
            const dx = b.p.x + lados[b.i] - a.p.x - lados[a.i];
            if (Math.abs(dx) >= vao) continue;
            const empurrao = ((dx < -0.5 ? -vao : vao) - dx) / 2;
            lados[a.i] -= empurrao;
            lados[b.i] += empurrao;
          }
        }
      }
      return grupo.map(({ nome, linha, marca }, i) => {
        linha.ajustarTela(largura, altura);
        marca.inclinar(lados[i]);
        marca.ajustarTela(camera, altura);
        const caixa = marca.caixa(camera, largura, altura);
        return caixa && { ...caixa, id: `viajante-${i}`, texto: nome };
      });
    },
  };
}
