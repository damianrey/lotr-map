// O desenho da árvore: caixas, linhas e nomes em um canvas, com zoom, arraste, toque e teclado.

import { CAIXA } from './disposicao.js';
import { linhagem } from './parentesco.js';

const ZOOM_MAXIMO = 2.5;
const ZOOM_DE_LEITURA = 0.9; // ao ir até alguém
const TODOS_OS_NOMES = 0.55; // daqui para cima, cada nome cabe na sua caixa; abaixo, só os que não se sobrepõem
const SO_OS_MAIORES = 0.28; // e abaixo deste, só as casas, os de maior destaque e quem está aceso
const VAO_DO_CRUZAMENTO = 3; // para cada lado
const ARRASTE_MINIMO = 6; // px na tela: menos do que isso é um toque
const DESLIZE = 500; // ms
const RESPIRO = 24;
const ESTILOS = [[], [7, 5], [2, 4], [12, 4, 2, 4]]; // linha cheia, gerações sem nome, parentesco incerto e criação dos Ainur
const ESTILO_DO_TIPO = { geracoes: 1, incerto: 2, criacao: 3 };
const LETRA = 17;
const LETRA_DE_LONGE = 12;
const LETRA_DO_TITULO = 24;

/**
 * `aoEscolher` recebe o id da pessoa tocada, ou null no fundo vazio.
 * `aoDesenhar` recebe, a cada quadro, a parte visível da árvore, a função que diz a força de cada pessoa e as cores.
 * Devolve { escolher, destacar, irPara, irAoPonto, enquadrar, inteira, zoom, livre, naTela, escala }.
 */
export function criarQuadro(tela, arvore, disposicao, { aoEscolher, aoDesenhar, movimentoReduzido }) {
  const contexto = tela.getContext('2d');
  // As marcas de governante e de versões diferentes, a partir do canto da caixa. Iguais às da legenda, em arvore.html.
  const COROA = new Path2D('M12 22v-9l3.5 3.5L19 11l3.5 5.5L26 13v9z');
  const DIFERENTE = new Path2D('M122 14.5h9M122 19.5h9M129 11l-5 12');
  const { pessoas } = arvore;
  const titulos = disposicao.titulos.map((titulo) => ({ ...titulo, nome: arvore.casas.find(({ id }) => id === titulo.casa).nome }));
  const caixas = [...disposicao.caixas].map(([id, { x, y }]) => ({ id, x, y, pessoa: pessoas.get(id) }));
  const linhas = interromperCruzamentos(disposicao.linhas);

  let [largura, altura, densidade] = [0, 0, 1];
  let vista = { x: disposicao.largura / 2, y: disposicao.altura / 2, escala: 0.2 }; // x e y: o ponto da árvore no centro da tela
  const coberto = { acima: 0, direita: 0, abaixo: 0, esquerda: 0, canto: null }; // canto: { largura, altura } da miniatura, no fim da parte livre
  let escolhida = null;
  let grupo = null; // o que acenderGrupo() devolveu
  let acesos = null; // a linhagem da pessoa escolhida; sem ela, o grupo
  let tracos = separarTracos();
  let cores = lerCores();
  let pedido = 0;
  let deslize = null;

  // ---------- vista ----------

  const pedirDesenho = () => (pedido ||= requestAnimationFrame(quadro));
  const paraTela = (x, y) => [(x - vista.x) * vista.escala + largura / 2, (y - vista.y) * vista.escala + altura / 2];
  const paraArvore = (x, y) => [(x - largura / 2) / vista.escala + vista.x, (y - altura / 2) / vista.escala + vista.y];
  const espaco = () => ({
    largura: Math.max(80, largura - coberto.esquerda - coberto.direita - RESPIRO * 2),
    altura: Math.max(80, altura - coberto.acima - coberto.abaixo - RESPIRO * 2),
  });
  /** O maior zoom em que um retângulo cabe, à esquerda ou acima da miniatura, e o quanto isso o tira do meio. */
  function caber(l, a, maximo) {
    const livre = espaco();
    const { largura: cl, altura: ca } = coberto.canto ?? { largura: 0, altura: 0 };
    const lado = Math.min((livre.largura - cl) / l, livre.altura / a, maximo);
    const topo = Math.min(livre.largura / l, (livre.altura - ca) / a, maximo);
    return lado >= topo ? { escala: lado, dx: cl / 2 / lado, dy: 0 } : { escala: topo, dx: 0, dy: ca / 2 / topo };
  }
  const escalaInteira = () => caber(disposicao.largura, disposicao.altura, 1).escala;
  const limitar = (valor, minimo, maximo) => Math.min(Math.max(valor, minimo), maximo);
  /** O centro da tela nunca sai de cima da árvore, contando o que o cartão e o cabeçalho cobrem. */
  function ajustar({ x, y, escala }) {
    escala = limitar(escala, escalaInteira() * 0.8, ZOOM_MAXIMO);
    const [dx, dy] = [(coberto.direita - coberto.esquerda) / 2 / escala, (coberto.abaixo - coberto.acima) / 2 / escala];
    return { x: limitar(x, dx, disposicao.largura + dx), y: limitar(y, dy, disposicao.altura + dy), escala };
  }
  /** A vista que põe um ponto da árvore no meio da parte livre da tela. */
  const centrar = (x, y, escala) =>
    ajustar({ x: x + (coberto.direita - coberto.esquerda) / 2 / escala, y: y + (coberto.abaixo - coberto.acima) / 2 / escala, escala });

  function mostrar(nova) {
    deslize = null;
    vista = ajustar(nova);
    pedirDesenho();
  }
  function deslizarAte(destino, direto) {
    if (direto || movimentoReduzido()) return mostrar(destino);
    deslize = { de: vista, ate: destino, inicio: performance.now() };
    pedirDesenho();
  }
  /** Muda o zoom sem tirar do lugar o ponto (x, y) da tela. */
  function aproximar(fator, x = (largura - coberto.direita) / 2, y = (coberto.acima + altura - coberto.abaixo) / 2) {
    const [ax, ay] = paraArvore(x, y);
    const { escala } = ajustar({ ...vista, escala: vista.escala * fator });
    mostrar({ x: ax - (x - largura / 2) / escala, y: ay - (y - altura / 2) / escala, escala });
  }

  function inteira(direto) {
    const { escala, dx, dy } = caber(disposicao.largura, disposicao.altura, 1);
    deslizarAte(centrar(disposicao.largura / 2 + dx, disposicao.altura / 2 + dy, escala), direto);
  }

  /** Mostra todas estas pessoas de uma vez, tão perto quanto couber. */
  function enquadrar(ids, direto) {
    const postas = ids.map((id) => disposicao.caixas.get(id));
    if (!postas.length) return;
    const [x0, y0] = [Math.min(...postas.map(({ x }) => x)), Math.min(...postas.map(({ y }) => y)) - CAIXA.altura * 2]; // cabe o título
    const [x1, y1] = [Math.max(...postas.map(({ x }) => x)) + CAIXA.largura, Math.max(...postas.map(({ y }) => y)) + CAIXA.altura];
    const { escala, dx, dy } = caber(x1 - x0, y1 - y0, ZOOM_DE_LEITURA);
    deslizarAte(centrar((x0 + x1) / 2 + dx, (y0 + y1) / 2 + dy, escala), direto);
  }

  /** Leva a tela até a pessoa. Com `seCoberta`, só se mexe se a caixa estiver fora da parte livre, e mantém o zoom. */
  function irPara(id, { direto = false, seCoberta = false } = {}) {
    const { x, y } = disposicao.caixas.get(id);
    const [cx, cy] = [x + CAIXA.largura / 2, y + CAIXA.altura / 2];
    if (seCoberta) {
      const caixa = naTela(id);
      const cabe = caixa.x > 0 && caixa.x + caixa.largura < largura - coberto.direita && caixa.y > coberto.acima && caixa.y + caixa.altura < altura - coberto.abaixo;
      const { canto } = coberto;
      const sobCanto = canto && caixa.x + caixa.largura > largura - coberto.direita - canto.largura && caixa.y + caixa.altura > altura - coberto.abaixo - canto.altura;
      if (!cabe || sobCanto) deslizarAte(centrar(cx, cy, vista.escala), direto);
      return;
    }
    deslizarAte(centrar(cx, cy, vista.escala < 0.7 ? ZOOM_DE_LEITURA : vista.escala), direto);
  }

  const irAoPonto = (x, y, direto) => deslizarAte(centrar(x, y, vista.escala), direto);

  const naTela = (id) => {
    const caixa = disposicao.caixas.get(id);
    const [x, y] = paraTela(caixa.x, caixa.y);
    return { x, y, largura: CAIXA.largura * vista.escala, altura: CAIXA.altura * vista.escala };
  };

  // ---------- destaque ----------

  function escolher(id) {
    if (id === escolhida) return;
    escolhida = id;
    acender();
  }
  function destacar(novo) {
    grupo = novo;
    acender();
  }
  function acender() {
    acesos = escolhida ? linhagem(arvore, escolhida) : grupo;
    tracos = separarTracos();
    pedirDesenho();
  }

  /** Junta as linhas de mesma aparência em um traço só: assim, onde duas coincidem, a cor não escurece. */
  function separarTracos() {
    const porEstilo = () => ESTILOS.map(() => new Path2D());
    const grupos = { apagado: porEstilo(), suave: porEstilo(), forte: porEstilo() };
    const deitados = new Map(); // vários filhos passam pelo mesmo lugar, e tracejados sobrepostos virariam uma linha cheia
    for (const { familia, pessoa, tipo, trechos } of linhas) {
      const aceso = acesos?.familias.get(familia);
      const forca = aceso?.forte.has(pessoa) ? 'forte' : aceso?.suave.has(pessoa) ? 'suave' : 'apagado';
      const traco = grupos[forca][ESTILO_DO_TIPO[tipo] ?? 0];
      for (const trecho of trechos) {
        const [x0, y0, x1, y1] = trecho;
        if (y0 === y1 && ESTILO_DO_TIPO[tipo]) guardarDeitado(deitados, traco, trecho);
        else {
          traco.moveTo(x0, y0);
          traco.lineTo(x1, y1);
        }
      }
    }
    for (const [traco, alturas] of deitados) {
      for (const [y, intervalos] of alturas) {
        for (const [de, ate] of unirIntervalos(intervalos)) {
          traco.moveTo(de, y);
          traco.lineTo(ate, y);
        }
      }
    }
    return grupos;
  }

  const forcaDe = (id) => (!acesos ? 'normal' : id === escolhida ? 'escolhida' : acesos.forte.has(id) ? 'forte' : acesos.suave.has(id) ? 'suave' : 'apagada');

  // ---------- desenho ----------

  function lerCores() {
    const estilo = getComputedStyle(document.documentElement);
    const cor = (nome) => estilo.getPropertyValue(nome).trim();
    const povos = Object.fromEntries([...new Set(caixas.map(({ pessoa }) => pessoa.povo?.[0]))].map((povo) => [povo, cor(`--povo-${povo}`) || cor('--tinta-suave')]));
    return { fundo: cor('--fundo'), papel: cor('--papel'), tinta: cor('--tinta'), suave: cor('--tinta-suave'), destaque: cor('--destaque'), letra: cor('--letra'), letraDoTitulo: cor('--letra-titulo'), povos };
  }

  function quadro(agora) {
    pedido = 0;
    if (deslize) {
      const { de, ate, inicio } = deslize;
      const parte = limitar((agora - inicio) / DESLIZE, 0, 1);
      const suave = parte * parte * (3 - 2 * parte);
      const entre = (a, b) => a + (b - a) * suave;
      vista = { x: entre(de.x, ate.x), y: entre(de.y, ate.y), escala: de.escala * (ate.escala / de.escala) ** suave };
      if (parte === 1) deslize = null;
      else pedirDesenho();
    }
    desenhar();
  }

  function desenhar() {
    const { escala } = vista;
    const [origemX, origemY] = paraTela(0, 0);
    const naArvore = () => contexto.setTransform(escala * densidade, 0, 0, escala * densidade, origemX * densidade, origemY * densidade);
    contexto.setTransform(1, 0, 0, 1, 0, 0);
    contexto.clearRect(0, 0, tela.width, tela.height);
    naArvore();

    const fino = 1 / escala; // 1 px na tela
    const espessuras = { apagado: Math.max(1.5, fino), suave: Math.max(2, 1.5 * fino), forte: Math.max(3, 2 * fino) };
    for (const nome of ['apagado', 'suave', 'forte']) {
      contexto.globalAlpha = nome === 'apagado' && acesos ? 0.5 : 1;
      contexto.strokeStyle = nome === 'apagado' ? cores.suave : cores.destaque;
      contexto.lineWidth = espessuras[nome];
      ESTILOS.forEach((estilo, i) => {
        contexto.setLineDash(estilo);
        contexto.stroke(tracos[nome][i]);
      });
      contexto.setLineDash([]);
    }

    const visiveis = caixas.filter(({ x, y }) => {
      const [tx, ty] = paraTela(x, y);
      return tx < largura && ty < altura && tx + CAIXA.largura * escala > 0 && ty + CAIXA.altura * escala > 0;
    });
    if (escala >= TODOS_OS_NOMES) {
      for (const caixa of visiveis) {
        desenharCaixa(caixa, fino);
        escreverNaCaixa(caixa);
      }
      contexto.globalAlpha = 1;
      contexto.font = `${LETRA_DO_TITULO}px ${cores.letraDoTitulo}`;
      for (const { nome, x, y, largura: l } of titulos) escreverComHalo(nome, x + l / 2, y + CAIXA.altura / 2, cores.tinta, 8);
    } else {
      const nomes = escolherNomes(visiveis);
      // Um nome mais largo do que a caixa fica no lugar dela.
      const semCaixa = new Set(nomes.filter(({ cabe }) => !cabe).map(({ id }) => id));
      for (const caixa of visiveis) if (!semCaixa.has(caixa.id)) desenharCaixa(caixa, fino);
      contexto.setTransform(densidade, 0, 0, densidade, 0, 0);
      for (const { nome, x, y, tamanho, cor, alfa, cabe } of nomes) {
        contexto.globalAlpha = alfa;
        contexto.font = `${tamanho}px ${cores.letra}`;
        escreverComHalo(nome, x, y, cor, cabe ? 0 : 4);
      }
    }
    contexto.globalAlpha = 1;
    const [x, y] = paraArvore(coberto.esquerda, 0);
    aoDesenhar?.({ x, y, largura: (largura - coberto.esquerda - coberto.direita) / escala, altura: altura / escala }, forcaDe, cores);
  }

  /** O halo, na cor do fundo, interrompe as linhas que passam atrás do texto. */
  function escreverComHalo(texto, x, y, cor, halo) {
    if (halo) {
      contexto.lineWidth = halo;
      contexto.lineJoin = 'round';
      contexto.strokeStyle = cores.fundo;
      contexto.strokeText(texto, x, y);
    }
    contexto.fillStyle = cor;
    contexto.fillText(texto, x, y);
  }

  function desenharCaixa({ id, x, y, pessoa }, fino) {
    const { largura: l, altura: a } = CAIXA;
    const forca = forcaDe(id);
    contexto.globalAlpha = forca === 'apagada' ? 0.5 : 1;
    contexto.fillStyle = forca === 'escolhida' ? cores.tinta : cores.papel;
    contexto.fillRect(x, y, l, a);
    contexto.fillStyle = cores.povos[pessoa.povo?.[0]];
    contexto.fillRect(x, y, 5, a);
    const acesa = forca === 'forte' || forca === 'suave';
    contexto.strokeStyle = acesa ? cores.destaque : cores.tinta;
    contexto.lineWidth = forca === 'forte' ? Math.max(3, 1.5 * fino) : forca === 'suave' ? Math.max(1.5, fino) : Math.min(1, fino);
    contexto.strokeRect(x, y, l, a);
    if (vista.escala < 0.35) return;
    const marca = forca === 'escolhida' ? cores.papel : acesa ? cores.destaque : cores.tinta;
    contexto.strokeStyle = contexto.fillStyle = marca;
    contexto.lineWidth = 1;
    if (pessoa.nivel === 3) contexto.strokeRect(x + 8, y + 3.5, l - 11.5, a - 7);
    if (vista.escala < TODOS_OS_NOMES) return;
    contexto.translate(x, y);
    if (pessoa.governante) contexto.fill(COROA);
    if (pessoa.divergencia) {
      contexto.lineWidth = 1.5;
      contexto.stroke(DIFERENTE);
    }
    contexto.translate(-x, -y);
  }

  function escreverNaCaixa({ id, x, y, pessoa }) {
    const forca = forcaDe(id);
    contexto.globalAlpha = forca === 'apagada' ? 0.6 : 1;
    contexto.fillStyle = forca === 'escolhida' ? cores.papel : cores.tinta;
    contexto.font = `${LETRA}px ${cores.letra}`;
    // As marcas ficam nas pontas, e o nome, entre elas.
    const [antes, depois] = [pessoa.governante ? 27 : 13, pessoa.divergencia ? 22 : 9];
    const espacoDoNome = CAIXA.largura - antes - depois;
    const medida = contexto.measureText(pessoa.nome).width;
    if (medida > espacoDoNome) contexto.font = `${Math.max(10, Math.floor((LETRA * espacoDoNome) / medida))}px ${cores.letra}`;
    contexto.fillText(pessoa.nome, x + (CAIXA.largura + antes - depois) / 2, y + CAIXA.altura / 2 + 1, espacoDoNome);
  }

  /** De longe, a letra tem tamanho fixo na tela, e cada nome só aparece se não tocar em um mais importante. */
  function escolherNomes(visiveis) {
    const escolhidos = [];
    const tentar = ({ id, nome, x, y, tamanho, cor = cores.tinta, alfa = 1 }) => {
      contexto.font = `${tamanho}px ${cores.letra}`;
      const meia = contexto.measureText(nome).width / 2 + 3;
      // O título de uma casa da ponta não passa da borda da árvore.
      if (!id) x = Math.max(paraTela(0, 0)[0] + meia, Math.min(x, paraTela(disposicao.largura, 0)[0] - meia));
      if (escolhidos.some((o) => Math.abs(o.x - x) < o.meia + meia && Math.abs(o.y - y) < (o.tamanho + tamanho) * 0.55)) return;
      const cabe = Boolean(id) && meia * 2 < CAIXA.largura * vista.escala && tamanho < CAIXA.altura * vista.escala;
      escolhidos.push({ id, nome, x, y, meia, tamanho, cor, alfa, cabe });
    };
    const tentarPessoa = ({ id, x, y, pessoa }) => {
      const forca = forcaDe(id);
      const [tx, ty] = paraTela(x + CAIXA.largura / 2, y + CAIXA.altura / 2);
      const tamanho = forca === 'escolhida' ? LETRA_DE_LONGE + 3 : LETRA_DE_LONGE;
      const cor = ['forte', 'suave'].includes(forca) ? cores.destaque : cores.tinta;
      tentar({ id, nome: pessoa.nome, x: tx, y: ty, tamanho, cor, alfa: forca === 'apagada' ? 0.6 : 1 });
    };
    const ordem = { forte: 1, suave: 2, normal: 3, apagada: 4 };
    const outros = visiveis
      .filter(({ id, pessoa }) => id !== escolhida && (vista.escala >= SO_OS_MAIORES || pessoa.nivel === 3 || ordem[forcaDe(id)] < 3))
      .sort((a, b) => ordem[forcaDe(a.id)] - ordem[forcaDe(b.id)] || b.pessoa.nivel - a.pessoa.nivel);
    visiveis.filter(({ id }) => id === escolhida).forEach(tentarPessoa);
    for (const { nome, x, y, largura: l } of titulos) {
      const [tx, ty] = paraTela(x + l / 2, y + CAIXA.altura / 2);
      tentar({ nome, x: tx, y: ty, tamanho: Math.max(15, LETRA_DO_TITULO * vista.escala) });
    }
    outros.forEach(tentarPessoa);
    // A caixa da pessoa escolhida é escura, quando aparece.
    return escolhidos.map((nome) => (nome.id && nome.id === escolhida && nome.cabe ? { ...nome, cor: cores.papel } : nome));
  }

  // ---------- mouse e toque ----------

  const dedos = new Map();
  let andou = false; // o gesto já moveu a árvore, ou teve mais de um dedo
  let inicio = null;

  const ponto = (evento) => {
    const { left, top } = tela.getBoundingClientRect();
    return [evento.clientX - left, evento.clientY - top];
  };
  /** Quem está no ponto da tela. De longe as caixas são pequenas, então vale a mais próxima. */
  function quemEsta(x, y, folga) {
    let [melhor, menor] = [null, folga];
    for (const { id } of caixas) {
      const caixa = naTela(id);
      const distancia = Math.hypot(Math.max(caixa.x - x, 0, x - caixa.x - caixa.largura), Math.max(caixa.y - y, 0, y - caixa.y - caixa.altura));
      if (distancia <= menor && (distancia < menor || !melhor)) [melhor, menor] = [id, distancia];
    }
    return melhor;
  }

  tela.addEventListener('pointerdown', (evento) => {
    if (evento.pointerType === 'mouse' && evento.button !== 0) return;
    tela.setPointerCapture(evento.pointerId);
    const p = ponto(evento);
    if (!dedos.size) [andou, inicio] = [false, p];
    else andou = true;
    dedos.set(evento.pointerId, p);
    deslize = null;
  });
  tela.addEventListener('pointermove', (evento) => {
    const novo = ponto(evento);
    if (!dedos.has(evento.pointerId)) {
      if (evento.pointerType === 'mouse') tela.classList.toggle('sobre-pessoa', Boolean(quemEsta(...novo, 3)));
      return;
    }
    if (dedos.size === 1 && !andou) {
      if (Math.hypot(novo[0] - inicio[0], novo[1] - inicio[1]) < ARRASTE_MINIMO) return;
      andou = true;
    }
    const meio = () => [...dedos.values()].slice(0, 2).reduce(([x, y], [dx, dy]) => [x + dx / Math.min(dedos.size, 2), y + dy / Math.min(dedos.size, 2)], [0, 0]);
    const abertura = () => {
      const [a, b] = [...dedos.values()];
      return b ? Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) : 1;
    };
    const [meioAntes, aberturaAntes] = [meio(), abertura()];
    dedos.set(evento.pointerId, novo);
    const [x, y] = meio();
    const [ax, ay] = paraArvore(...meioAntes);
    const { escala } = ajustar({ ...vista, escala: (vista.escala * abertura()) / aberturaAntes });
    mostrar({ x: ax - (x - largura / 2) / escala, y: ay - (y - altura / 2) / escala, escala });
  });
  const soltar = (evento) => {
    if (!dedos.delete(evento.pointerId)) return;
    if (dedos.size || andou || evento.type === 'pointercancel') return;
    aoEscolher(quemEsta(...ponto(evento), evento.pointerType === 'mouse' ? 3 : 14));
  };
  tela.addEventListener('pointerup', soltar);
  tela.addEventListener('pointercancel', soltar);

  tela.addEventListener(
    'wheel',
    (evento) => {
      evento.preventDefault();
      const passo = evento.deltaY * (evento.deltaMode ? 20 : 1);
      aproximar(Math.exp(-limitar(passo, -240, 240) * (evento.ctrlKey ? 0.01 : 0.0018)), ...ponto(evento)); // ctrl: pinça no touchpad
    },
    { passive: false },
  );

  // ---------- teclado ----------

  const TECLAS = {
    ArrowLeft: () => mover(-1, 0),
    ArrowRight: () => mover(1, 0),
    ArrowUp: () => mover(0, -1),
    ArrowDown: () => mover(0, 1),
    '+': () => aproximar(1.25),
    '=': () => aproximar(1.25),
    '-': () => aproximar(0.8),
    '0': () => inteira(),
    Home: () => inteira(),
  };
  const mover = (x, y) => mostrar({ ...vista, x: vista.x + (x * 90) / vista.escala, y: vista.y + (y * 90) / vista.escala });
  tela.addEventListener('keydown', (evento) => {
    if (evento.ctrlKey || evento.metaKey || evento.altKey || !Object.hasOwn(TECLAS, evento.key)) return;
    evento.preventDefault();
    TECLAS[evento.key]();
  });

  // ---------- tamanho e tema ----------

  function medir() {
    [largura, altura] = [tela.clientWidth, tela.clientHeight];
    densidade = Math.min(devicePixelRatio || 1, 2);
    [tela.width, tela.height] = [Math.round(largura * densidade), Math.round(altura * densidade)];
    contexto.textAlign = 'center';
    contexto.textBaseline = 'middle';
  }
  medir();
  document.fonts.addEventListener('loadingdone', pedirDesenho); // a letra pode chegar depois do primeiro desenho
  new ResizeObserver(() => {
    medir();
    mostrar(vista);
    cancelAnimationFrame(pedido); // mudar o tamanho apaga o canvas: desenha já, sem piscar
    pedido = 0;
    desenhar();
  }).observe(tela);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    cores = lerCores();
    pedirDesenho();
  });

  return {
    escolher,
    destacar,
    irPara,
    irAoPonto,
    enquadrar,
    inteira,
    zoom: (fator) => aproximar(fator),
    /** Quanto o cabeçalho, o cartão e o painel aberto cobrem, em px. */
    livre: (novo) => Object.assign(coberto, novo),
    naTela,
    escala: () => vista.escala,
  };
}

/** Anota em `deitados` (traço → altura → intervalos) um trecho deitado, para ser desenhado uma vez só. */
function guardarDeitado(deitados, traco, [x0, y, x1]) {
  if (!deitados.has(traco)) deitados.set(traco, new Map());
  const alturas = deitados.get(traco);
  if (!alturas.has(y)) alturas.set(y, []);
  alturas.get(y).push([Math.min(x0, x1), Math.max(x0, x1)]);
}

/** Junta os intervalos que se tocam. */
function unirIntervalos(intervalos) {
  const unidos = [];
  for (const [de, ate] of intervalos.sort((a, b) => a[0] - b[0])) {
    const ultimo = unidos.at(-1);
    if (ultimo && de <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], ate);
    else unidos.push([de, ate]);
  }
  return unidos;
}

/** Corta cada linha em trechos retos e abre um vão na linha em pé onde ela cruza a de outra família. */
function interromperCruzamentos(linhas) {
  const deitados = [];
  for (const { familia, pontos } of linhas) {
    pontos.slice(1).forEach(([x1, y1], i) => {
      const [x0, y0] = pontos[i];
      if (y0 === y1) deitados.push({ familia, y: y0, de: Math.min(x0, x1), ate: Math.max(x0, x1) });
    });
  }
  return linhas.map(({ familia, pessoa, tipo, pontos }) => {
    const trechos = [];
    pontos.slice(1).forEach(([x1, y1], i) => {
      const [x0, y0] = pontos[i];
      if (y0 === y1) return trechos.push([x0, y0, x1, y1]);
      const [cima, baixo] = [Math.min(y0, y1), Math.max(y0, y1)];
      const cruzados = deitados.filter((d) => d.familia !== familia && d.de < x0 && d.ate > x0 && d.y > cima && d.y < baixo).map(({ y }) => y);
      let y = cima;
      for (const cruzado of [...new Set(cruzados)].sort((a, b) => a - b)) {
        if (cruzado - VAO_DO_CRUZAMENTO > y) trechos.push([x0, y, x0, cruzado - VAO_DO_CRUZAMENTO]);
        y = cruzado + VAO_DO_CRUZAMENTO;
      }
      if (y < baixo) trechos.push([x0, y, x0, baixo]);
    });
    return { familia, pessoa, tipo, trechos };
  });
}
