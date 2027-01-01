// A tela de abertura do mapa: as Portas de Durin se acendem com o carregamento e se abrem quando o mapa está pronto.
// Um script do index.html cuida do começo, enquanto os arquivos chegam; o resto, de 0,7 a 1, é a montagem do mapa.

const abertura = document.getElementById('abertura');

const ACENDER = 450; // ms até a luz chegar ao fim das colunas
const ABRIR = 1300; // ms com as folhas em movimento; as durações estão também em css/estilo.css

/** `parte`, de 0 a 1, é quanto do mapa já está pronto. */
export function acender(parte) {
  abertura?.style.setProperty('--luz', parte);
}

/** Termina quando as folhas começam a se mover, para o que vier depois ser visto. */
export async function abrirPortas() {
  if (!abertura) return;
  abertura.classList.add('acesa');
  acender(1);
  await new Promise((pronto) => setTimeout(pronto, ACENDER));
  abertura.classList.add('aberta');
  setTimeout(() => abertura.remove(), ABRIR);
}
