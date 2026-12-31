// Guarda o site no navegador, para ele abrir sem internet depois da primeira visita.
// Com conexão, vale sempre a versão do servidor, e a cópia guardada é atualizada junto.

const COPIA = 'mapa-das-eras-1';
const PAGINA = './';

// Tudo o que o mapa usa. Um arquivo novo só precisa entrar aqui para valer já na primeira visita.
const ARQUIVOS = [
  PAGINA,
  'css/estilo.css',
  'dados/aman.json',
  'dados/criaturas.json',
  'dados/eventos.json',
  'dados/fichas.json',
  'dados/ingles.json',
  'dados/leste.json',
  'dados/lugares.json',
  'dados/relevo.json',
  'js/animacoes.js',
  'js/busca.js',
  'js/camera.js',
  'js/construcoes.js',
  'js/criaturas.js',
  'js/figuras.js',
  'js/idioma.js',
  'js/interface.js',
  'js/linha.js',
  'js/main.js',
  'js/rotas.js',
  'js/som.js',
  'js/terreno.js',
  'js/viagens.js',
  'texturas/icone.svg',
  'texturas/mar.png',
  'texturas/pergaminho.png',
  'vendor/MapControls.js',
  'vendor/OrbitControls.js',
  'vendor/three.core.js',
  'vendor/three.module.js',
];

// Só são baixados em algumas eras ou em inglês: a cópia deles é renovada a cada visita, para não ficar para trás das outras.
const SOB_DEMANDA = ['dados/aman.json', 'dados/ingles.json', 'dados/leste.json'];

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
  // O endereço da página muda com a era e o evento, mas a página é uma só.
  const ehPagina = pedido.mode === 'navigate' && [raiz.pathname, `${raiz.pathname}index.html`].includes(pathname);
  evento.respondWith(responder(evento, ehPagina ? PAGINA : pedido));
  if (!ehPagina) return;
  for (const arquivo of SOB_DEMANDA) {
    evento.waitUntil(
      fetch(arquivo)
        .then((resposta) => guardar(arquivo, resposta))
        .catch(() => {}), // sem conexão, fica a cópia que já existe
    );
  }
});
