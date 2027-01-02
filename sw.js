// Guarda o site no navegador, para o mapa e a árvore abrirem sem internet depois da primeira visita.
// Com conexão, vale sempre a versão do servidor, e a cópia guardada é atualizada junto.

const COPIA = 'mapa-das-eras-1';
const MAPA = './';
const ARVORE = 'arvore.html';
const ESPERA = 6000; // ms: primeiro, a página aberta baixa o que precisa

// Tudo o que as duas páginas usam. Um arquivo novo só precisa entrar aqui para valer já na primeira visita.
const ARQUIVOS = [
  MAPA,
  ARVORE,
  'css/arvore.css',
  'css/estilo.css',
  'dados/aman.json',
  'dados/criaturas.json',
  'dados/eventos.json',
  'dados/fichas.json',
  'dados/ingles.json',
  'dados/leste.json',
  'dados/lugares.json',
  'dados/personagens-ingles.json',
  'dados/personagens.json',
  'dados/reinados.json',
  'dados/reinos.json',
  'dados/relevo.json',
  'dados/vidas.json',
  'js/abertura.js',
  'js/ano.js',
  'js/animacoes.js',
  'js/aparencia.js',
  'js/efeitos.js',
  'js/encostas.js',
  'js/arvore.js',
  'js/busca.js',
  'js/camera.js',
  'js/cartao.js',
  'js/comum.js',
  'js/construcoes.js',
  'js/criaturas.js',
  'js/destaque.js',
  'js/disposicao.js',
  'js/figuras.js',
  'js/grupos.js',
  'js/idioma.js',
  'js/interface.js',
  'js/linha.js',
  'js/lista.js',
  'js/main.js',
  'js/materiais.js',
  'js/medida.js',
  'js/miniatura.js',
  'js/organico.js',
  'js/parentesco.js',
  'js/painel-reinos.js',
  'js/painel-vida.js',
  'js/passeio.js',
  'js/personagens.js',
  'js/quadro.js',
  'js/regua-do-ano.js',
  'js/regua.js',
  'js/reinos.js',
  'js/rotas.js',
  'js/som.js',
  'js/terreno.js',
  'js/tinta.js',
  'js/trajeto.js',
  'js/viagens.js',
  'js/vidas.js',
  'texturas/icone-inicio.png',
  'texturas/icone.svg',
  'texturas/mar.png',
  'texturas/ornamentos.svg',
  'texturas/porta-base.svg',
  'texturas/porta-meio.svg',
  'texturas/porta-topo.svg',
  'texturas/terra.png',
  'vendor/MapControls.js',
  'vendor/OrbitControls.js',
  'vendor/alegreya-sans-400.woff2',
  'vendor/alegreya-sans-700.woff2',
  'vendor/three.core.js',
  'vendor/three.module.js',
];

self.addEventListener('install', (evento) => {
  self.skipWaiting();
  evento.waitUntil(caches.open(COPIA).then((copia) => copia.addAll(ARQUIVOS)));
});

self.addEventListener('activate', (evento) => {
  // Outros sites podem dividir o mesmo endereço: só apaga cópias antigas deste.
  const limpar = async () => {
    const antigas = (await caches.keys()).filter((nome) => nome.startsWith('mapa-das-eras-') && nome !== COPIA);
    await Promise.all(antigas.map((nome) => caches.delete(nome)));
    await self.clients.claim();
  };
  evento.waitUntil(limpar());
});

async function guardar(chave, resposta) {
  if (!resposta.ok || resposta.redirected || resposta.type !== 'basic') return;
  try {
    await (await caches.open(COPIA)).put(chave, resposta);
  } catch (erro) {
    console.warn('Não foi possível guardar o arquivo para uso sem internet.', erro);
  }
}

const enderecoDe = (chave) => new URL(chave.url ?? chave, self.registration.scope).href;
let pedidos = new Set(); // endereços pedidos desde que a última página foi aberta

/** O que a página aberta não usou (outra era, o inglês, a outra página) é renovado depois, para a cópia não misturar versões. */
async function renovarOResto() {
  const desta = (pedidos = new Set());
  await new Promise((pronto) => setTimeout(pronto, ESPERA));
  for (const arquivo of ARQUIVOS) {
    if (desta !== pedidos) return; // outra página foi aberta, e cuida disso
    if (desta.has(enderecoDe(arquivo))) continue;
    try {
      await guardar(arquivo, await fetch(arquivo));
    } catch {
      return; // sem conexão, ficam as cópias que já existem
    }
  }
}

async function responder(evento, chave) {
  try {
    const resposta = await fetch(evento.request);
    if (resposta.status < 500) {
      evento.waitUntil(guardar(chave, resposta.clone()));
      return resposta;
    }
    return (await buscarCopia(chave)) ?? resposta;
  } catch (erro) {
    const guardada = await buscarCopia(chave);
    if (guardada) return guardada;
    throw erro;
  }
}

const buscarCopia = async (chave) => (await caches.open(COPIA)).match(chave);

self.addEventListener('fetch', (evento) => {
  const { request: pedido } = evento;
  const { origin, pathname } = new URL(pedido.url);
  const raiz = new URL(self.registration.scope);
  if (pedido.method !== 'GET' || origin !== raiz.origin || !pathname.startsWith(raiz.pathname) || pedido.headers.has('range')) return;
  // O endereço muda com a era, o evento ou a pessoa, mas cada página é uma só.
  const PAGINAS = { '': MAPA, 'index.html': MAPA, [ARVORE]: ARVORE };
  const pagina = pedido.mode === 'navigate' ? PAGINAS[pathname.slice(raiz.pathname.length)] : undefined;
  if (pagina) evento.waitUntil(renovarOResto());
  const chave = pagina ?? pedido;
  pedidos.add(enderecoDe(chave));
  evento.respondWith(responder(evento, chave));
});
