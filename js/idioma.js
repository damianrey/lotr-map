// Idioma da página. O site é escrito em português; dados/ingles.json liga cada texto à versão em inglês.
// O que não tem tradução aparece em português, então um evento novo funciona sem mexer aqui.

const GUARDADO = 'mapa-das-eras-idioma'; // a mesma chave é lida no começo do index.html

// Escolhido no começo do index.html: "?lang=" no endereço, depois a última escolha, depois o navegador.
let idioma = globalThis.document?.documentElement.lang ?? 'pt-BR'; // sem página, nos testes
let textos = {};

/** Para ordenar nomes e passar textos a maiúsculas. */
export const idiomaAtual = () => idioma;

/**
 * Baixa as traduções, se a página não estiver em português, e traduz o que já está no HTML.
 * `secoes` escolhe as partes do arquivo que valem para t(); sem elas, valem todas.
 * Devolve o arquivo inteiro, ou null em português.
 */
export async function prepararIdioma(carregar, { arquivo = 'dados/ingles.json', secoes = null, titulo = 'Ithildin: mapa das eras de Tolkien', nome = 'Ithildin' } = {}) {
  let ingles = null;
  if (idioma === 'en') {
    try {
      ingles = await carregar(arquivo);
      textos = Object.assign({}, ...(secoes ? secoes.map((secao) => ingles[secao]) : Object.values(ingles)));
    } catch (erro) {
      console.error(erro);
      idioma = document.documentElement.lang = 'pt-BR';
      document.title = titulo; // o script do HTML já tinha traduzido
      document.getElementById('titulo').textContent = nome;
    }
  }
  if (idioma === 'en') traduzirPagina();
  ligarTroca();
  return ingles;
}

/** Traduz um texto. `{nome}` no texto dá lugar a `valores.nome`. */
export function t(texto, valores) {
  const traduzido = Object.hasOwn(textos, texto) ? textos[texto] : texto;
  return valores ? traduzido.replace(/\{(\w+)\}/g, (_, nome) => valores[nome]) : traduzido;
}

function traduzirPagina() {
  document.title = t(document.title);
  const nos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (nos.nextNode()) {
    const no = nos.currentNode;
    const texto = no.data.trim();
    if (texto) no.data = no.data.replace(texto, () => t(texto));
  }
  for (const atributo of ['aria-label', 'placeholder', 'content']) {
    for (const elemento of document.querySelectorAll(`body [${atributo}], meta[name="description"][${atributo}]`)) {
      elemento.setAttribute(atributo, t(elemento.getAttribute(atributo)));
    }
  }
}

/* ---------- dados ---------- */

const CAMPOS = new Set(['nome', 'titulo', 'descricao', 'texto', 'data', 'classe', 'com', 'limites']);

/** Traduz, no próprio objeto, os textos que aparecem no mapa. Com `tudo`, traduz qualquer texto. */
export function traduzirDados(dados, tudo = false) {
  if (idioma !== 'en') return dados;
  for (const [campo, valor] of Object.entries(dados)) {
    if (typeof valor === 'string') {
      if (tudo || CAMPOS.has(campo)) dados[campo] = t(valor);
    } else if (valor && typeof valor === 'object') {
      traduzirDados(valor, tudo || campo === 'nomes'); // "nomes" guarda um nome por era ou por lugar
    }
  }
  return dados;
}

/** Os nomes em português continuam valendo na busca. */
export function traduzirLugares(lugares) {
  if (idioma !== 'en') return lugares;
  for (const lugar of lugares) {
    const nomes = [...(lugar.busca ?? []), lugar.nome, ...Object.values(lugar.nomes ?? {})];
    lugar.busca = [...nomes.map((nome) => t(nome)), ...nomes];
  }
  return traduzirDados(lugares);
}

/* ---------- troca de idioma ---------- */

function ligarTroca() {
  const link = document.getElementById('idioma');
  const outro = idioma === 'en' ? 'pt' : 'en';
  link.firstElementChild.textContent = outro === 'en' ? 'English' : 'Português';
  link.dataset.curto = outro.toUpperCase(); // em telas estreitas, no CSS
  link.lang = link.hreflang = outro === 'en' ? 'en' : 'pt-BR';
  link.addEventListener('click', (evento) => {
    if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return; // abrir em outra aba
    evento.preventDefault();
    // Recarrega na mesma era, lugar ou evento.
    const partes = new URLSearchParams(location.search);
    try {
      localStorage.setItem(GUARDADO, outro);
      if (partes.has('lang')) partes.set('lang', outro);
    } catch {
      partes.set('lang', outro); // sem armazenamento, a escolha vai no endereço
    }
    history.replaceState(null, '', `?${partes}`);
    location.reload();
  });
  link.href = `?lang=${outro}`;
}
