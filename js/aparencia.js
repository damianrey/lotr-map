// Aparência da natureza: o ruído, as árvores e os materiais do solo, da água e das matas.
//
// Tudo é calculado por código, na placa de vídeo. O terreno (js/terreno.js) entrega só as formas:
// altura, inclinação, distância até a costa, cor das regiões e rios.

import * as THREE from 'three';

export const ABA = 24; // unidades da cena em que o mapa continua além da borda, até sumir na névoa
export const INCLINACAO_MAXIMA = 8; // inclinação que ocupa toda a faixa do atributo "relevo"

/* ---------- ruído ---------- */

const CELULAS = 32; // o desenho se repete a cada 32 células
const LADO = 512; // pixels

const curva = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Soma de cinco ruídos, cada um com o dobro da finura e metade da força do anterior. Repete sem emendas.
function camadasDeRuido(sorteio) {
  const soma = new Float32Array(LADO * LADO);
  for (let oitava = 0; oitava < 5; oitava++) {
    const n = CELULAS << oitava;
    const forca = 0.5 ** (oitava + 1);
    const nos = Float32Array.from({ length: n * n }, sorteio);
    const passo = LADO / n;
    const pesos = Float32Array.from({ length: LADO }, (_, i) => curva((i % passo) / passo));
    const antes = Uint16Array.from({ length: LADO }, (_, i) => i / passo);
    for (let y = 0; y < LADO; y++) {
      const b = pesos[y];
      const cima = antes[y] * n;
      const baixo = (cima + n) % (n * n);
      for (let x = 0; x < LADO; x++) {
        const a = pesos[x];
        const i = antes[x];
        const j = i + 1 === n ? 0 : i + 1;
        const alto = nos[cima + i] * (1 - a) + nos[cima + j] * a;
        soma[y * LADO + x] += forca * (alto * (1 - b) + (nos[baixo + i] * (1 - a) + nos[baixo + j] * a) * b);
      }
    }
  }
  return soma;
}

const FAIXA = 4; // maior inclinação do ruído guardada na textura

/** Textura com dois ruídos (R e G) e a inclinação do primeiro (B e A). Uma leitura vale por dezenas de contas. */
export function criarRuido(sorteio) {
  const [um, dois] = [camadasDeRuido(sorteio), camadasDeRuido(sorteio)];
  const dados = new Uint8Array(LADO * LADO * 4);
  const volta = LADO - 1;
  const porCelula = LADO / CELULAS / 4; // de pixels para células, com a diferença medida entre quatro pixels
  for (let y = 0; y < LADO; y++) {
    for (let x = 0; x < LADO; x++) {
      const i = y * LADO + x;
      const dx = (um[y * LADO + ((x + 2) & volta)] - um[y * LADO + ((x - 2) & volta)]) * porCelula;
      const dy = (um[((y + 2) & volta) * LADO + x] - um[((y - 2) & volta) * LADO + x]) * porCelula;
      dados[i * 4] = um[i] * 255;
      dados[i * 4 + 1] = dois[i] * 255;
      dados[i * 4 + 2] = THREE.MathUtils.clamp((dx / FAIXA) * 0.5 + 0.5, 0, 1) * 255;
      dados[i * 4 + 3] = THREE.MathUtils.clamp((dy / FAIXA) * 0.5 + 0.5, 0, 1) * 255;
    }
  }
  const textura = new THREE.DataTexture(dados, LADO, LADO);
  textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
  textura.magFilter = THREE.LinearFilter;
  textura.minFilter = THREE.LinearMipmapLinearFilter;
  textura.generateMipmaps = true;
  textura.anisotropy = 4;
  textura.needsUpdate = true;
  return textura;
}

/* ---------- trechos comuns aos materiais ---------- */

const RUIDO = /* glsl */ `
  uniform sampler2D ruidos;
  vec4 ruido(vec2 p) { return texture2D(ruidos, p / ${CELULAS.toFixed(1)}); }
  vec2 inclinacaoDoRuido(vec4 r) { return (r.ba - 0.5) * ${(FAIXA * 2).toFixed(1)}; }
`;

// O mapa termina em névoa: nada dela alcança o que está dentro dos limites da era.
const NEVOA = /* glsl */ `
  uniform vec4 limites; // oeste, norte, leste e sul do mapa, em unidades da cena
  float nevoaDaBorda(vec2 p) {
    vec2 dentro = min(p - limites.xy, limites.zw - p) + ${ABA.toFixed(1)};
    vec2 falta = max(36.0 - dentro, 0.0);
    float borda = 36.0 - length(falta); // cantos arredondados
    float farrapos = (ruido(p * 0.05).g - 0.25) * 18.0 + (ruido(p * 0.31 + 7.0).r - 0.5) * 8.0;
    return max(1.0 - smoothstep(0.0, 14.0, borda - farrapos), 1.0 - smoothstep(1.0, 8.0, borda));
  }
`;
const APLICAR_NEVOA = /* glsl */ `#include <fog_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, nevoaDaBorda(vMundo.xz));
`;

// O mar de um bloco só passa da borda nos lados em que o mapa acaba; nos outros, encosta no vizinho.
const RECOLHER = /* glsl */ `
  uniform vec4 limites;
  uniform vec4 bloco; // oeste, norte, leste e sul deste pedaço do mapa
  vec2 recolher(vec2 p) {
    float oeste = bloco.x > limites.x + 0.01 ? bloco.x : -1e5;
    float leste = bloco.z < limites.z - 0.01 ? bloco.z : 1e5;
    return vec2(clamp(p.x, oeste, leste), p.y);
  }
`;

const trocar = (texto, trocas) => trocas.reduce((soma, [antigo, novo]) => soma.replace(antigo, novo), texto);

/* ---------- solo ---------- */

const PINTAR_SOLO = /* glsl */ `
  vec2 lugar = vMundo.xz;
  float altura = vMundo.y;
  float ponto = max(length(dFdx(lugar)), length(dFdy(lugar))); // tamanho de um pixel no chão
  float alto = smoothstep(0.45, 1.5, altura);

  // Grotas que descem a encosta, cada vez menores. As que caberiam em um pixel ficam de fora.
  vec2 subida = vInclinacao;
  vec2 detalhe = vec2(0.0);
  float erosao = 0.0;
  float ladeira = alto * smoothstep(0.08, 0.5, length(subida));
  float talude = alto * smoothstep(0.7, 1.9, length(subida));
  if (ladeira > 0.01) {
    float finura = 1.15;
    float fundo = 0.17;
    for (int i = 0; i < GROTAS; i++) {
      float visivel = 1.0 - smoothstep(0.22, 0.75, ponto * finura);
      if (i > 0) visivel *= 1.0 - 0.85 * talude; // vistas de cima, as menores esticariam na encosta íngreme
      if (visivel <= 0.0) break;
      vec2 g = subida + detalhe;
      vec3 e = grota(lugar * finura, vec2(-g.y, g.x) / max(length(g), 0.001));
      erosao += e.x * fundo * visivel;
      detalhe += e.yz * fundo * finura * visivel * 0.62;
      finura *= 2.05;
      fundo *= 0.5;
    }
    detalhe *= ladeira;
    erosao *= ladeira;
  }
  detalhe += inclinacaoDoRuido(ruido(lugar * 3.0)) * 0.18 * (0.25 + 0.75 * alto);

  float largo = ruido(lugar * 0.16).r;
  float medio = ruido(lugar * 0.8 + 9.0).r;
  float fino = ruido(lugar * 4.3 + 3.0).r;

  // Na encosta íngreme, o desenho vem dos lados, e não de cima: assim ele não estica.
  vec3 face = normalize(vec3(-subida.x, 1.0, -subida.y));
  vec3 lados = pow(abs(face), vec3(5.0));
  lados /= lados.x + lados.y + lados.z;
  vec3 rumoGrande, rumoMedio, rumoFino;
  vec3 torto = vMundo + (medio - 0.5) * 0.5;
  vec4 blocos = ruidoDosLados(torto * vec3(0.95, 0.62, 0.95), lados, rumoGrande);
  vec4 lascas = ruidoDosLados(torto * 2.9 + 17.0, lados, rumoMedio);
  vec4 graos = ruidoDosLados(vMundo * 8.5 + 5.0, lados, rumoFino);
  // Dobrar o ruído ao meio dá quinas, como as de pedra partida.
  vec3 dobra = vec3(blocos.r, lascas.r, graos.r) * 2.0 - 1.0;
  vec3 quina = dobra / sqrt(dobra * dobra + 0.004);
  float fenda = 1.0 - abs(dobra.x) * 1.5 - abs(dobra.y) * 0.9; // 1 no fundo das rachaduras
  vec3 lasca = (quina.x * rumoGrande * 0.75 + quina.y * rumoMedio * 0.66 + quina.z * rumoFino * 0.46) * talude;
  float veio = ruido(vec2(altura * 2.1 + blocos.g * 1.6, blocos.r * 0.7)).r; // camadas deitadas, tortas
  medio = mix(medio, blocos.g * 0.5 + lascas.g * 0.5, talude);
  fino = mix(fino, graos.r * 0.6 + lascas.r * 0.4, talude);

  // A cor da região diz o clima: seco, gelado, de cinzas ou de pedra vermelha.
  vec2 desvio = (vec2(ruido(lugar * 0.3 + 21.0).r, ruido(lugar * 0.3 + 5.0).g) - 0.5) * 0.06; // fronteiras irregulares
  vec3 regiao = texture2D(regioes, vMapa + desvio).rgb;
  float claro = dot(regiao, vec3(0.3, 0.59, 0.11));
  float cinzas = 1.0 - smoothstep(0.045, 0.15, claro);
  float seco = smoothstep(0.02, 0.16, regiao.r - regiao.g + 0.035);
  float frio = smoothstep(0.44, 0.70, claro) * smoothstep(-0.03, 0.05, regiao.b - regiao.r * 0.8);
  float rubro = smoothstep(0.10, 0.22, regiao.r - regiao.g * 1.9);

  vec3 campo = mix(vec3(0.125, 0.185, 0.055), vec3(0.300, 0.285, 0.110), smoothstep(0.36, 0.62, largo));
  campo = mix(campo, vec3(0.46, 0.33, 0.165), seco);
  campo = mix(campo, regiao * 0.85, 0.40);
  campo *= 0.68 + 0.62 * medio;
  campo = mix(campo, campo * vec3(1.25, 1.08, 0.78), smoothstep(0.5, 0.72, fino) * 0.5);
  float moitas = ruido(lugar * 5.5 + 40.0).g + (ruido(lugar * 0.5 + 11.0).g - 0.5) * 0.75;
  moitas = smoothstep(0.50, 0.74, moitas - seco * 0.3 - cinzas) * (1.0 - smoothstep(1.6, 2.6, altura));
  campo = mix(campo, vec3(0.040, 0.066, 0.022), moitas * 0.62);
  campo *= mix(vec3(1.0), texture2D(grao, lugar * 0.11).rgb * 1.6, temGrao);

  float ingreme = 1.0 - 1.0 / sqrt(1.0 + dot(subida + detalhe, subida + detalhe));
  vec3 rocha = mix(vec3(0.085, 0.078, 0.070), vec3(0.235, 0.215, 0.190), clamp(0.5 + erosao * 2.6 + (fino - 0.5) * 0.8, 0.0, 1.0));
  rocha = mix(rocha, rocha * vec3(0.80, 0.84, 0.92), smoothstep(0.4, 0.6, largo)) * (0.72 + 0.5 * medio);
  // Fendas escuras e quinas claras: é o que dá forma à pedra também na sombra.
  float vulto = clamp(dot(lasca, vec3(0.30, -0.62, -0.42)), -0.75, 0.9);
  rocha *= 1.0 + talude * (0.85 * vulto + 0.35 * (abs(dobra.y) - 0.25) + 0.5 * (abs(dobra.z) - 0.25) + 0.45 * (veio - 0.5) - 0.40 * smoothstep(0.55, 1.0, fenda));
  rocha = mix(rocha, rocha * vec3(1.9, 0.72, 0.42), rubro);
  rocha = mix(rocha, vec3(0.062, 0.052, 0.050) + 0.085 * fino + max(erosao, 0.0) * 0.34, cinzas);
  float pedra = smoothstep(0.15, 0.36, ingreme + (fino - 0.5) * 0.22 + max(altura - 2.0, 0.0) * 0.09) * smoothstep(0.55, 1.5, altura + medio - 0.5);
  float mata = smoothstep(0.5, 1.4, altura) * (1.0 - smoothstep(2.0, 3.1, altura + medio)) * (1.0 - seco) * (1.0 - cinzas) * (1.0 - frio);
  vec3 encosta = mix(campo * 0.72, vec3(0.060, 0.082, 0.032), mata * 0.75);

  vec3 solo = mix(campo, mix(encosta, rocha, pedra), smoothstep(0.3, 0.9, altura));
  solo = mix(solo, mix(vec3(0.090, 0.073, 0.064), vec3(0.205, 0.162, 0.128), medio) * (0.7 + 0.7 * fino), cinzas * (1.0 - pedra * 0.7));
  float neve = smoothstep(3.3, 4.5, altura + (medio - 0.5) * 2.0 - ingreme * 2.2 - erosao * 2.0 - talude * (fenda * 1.1 + (fino - 0.5) * 2.0)) * (1.0 - cinzas) * (1.0 - seco);
  neve = max(neve, smoothstep(0.30, 0.85, frio + (largo - 0.5) * 1.6 + (medio - 0.5) * 1.1) * smoothstep(0.0, 0.2, frio));
  solo = mix(solo, vec3(0.80, 0.85, 0.93), neve);

  // Praia, e areia molhada no fim dela.
  float beira = altura + (fino - 0.5) * 0.10;
  solo = mix(solo, vec3(0.42, 0.345, 0.215) * (0.8 + 0.4 * fino), (1.0 - smoothstep(0.09, 0.24, beira)) * (1.0 - cinzas) * (1.0 - frio) * 0.9);
  solo *= 0.45 + 0.55 * smoothstep(0.0, 0.07, altura);

  // Rios: várzea verde nas margens e água no meio.
  float leito = texture2D(rios, vMapa).r;
  solo = mix(solo, solo * vec3(0.62, 0.78, 0.55), smoothstep(0.02, 0.26, leito) * 0.7 * (1.0 - cinzas));
  float rio = smoothstep(0.34, 0.62, leito);
  solo = mix(solo, vec3(0.060, 0.170, 0.215), rio);
  detalhe *= 1.0 - rio;

  solo *= vOclusao * (1.0 + clamp(erosao, -0.25, 0.2) * 1.1);
  solo *= 1.0 - 0.26 * smoothstep(0.50, 0.68, ruido(lugar * 0.035 + 5.0).r); // sombra de nuvens
  solo = mix(solo, vec3(0.80, 0.86, 0.95) * (0.8 + 0.3 * medio), smoothstep(0.35, 0.65, vGelo));

  // A cor dos reinos (js/tinta.js), com a luz do próprio solo para o relevo continuar à vista. Não vale no espelho além da borda.
  vec2 naBorda = step(limites.xy, lugar) * step(lugar, limites.zw);
  if (comReinos * naBorda.x * naBorda.y > 0.0) {
    vec2 onde = vMapa + desvio * 0.05;
    vec4 reino = mix(texture2D(reinosAntes, onde), texture2D(reinos, onde), passagem);
    if (reino.a > 0.01) {
      vec3 tinta = pow(reino.rgb / reino.a, vec3(3.0)); // de sRGB para a luz, e um pouco mais viva
      tinta *= (0.085 + 1.55 * dot(solo, vec3(0.3, 0.59, 0.11))) * (1.0 + 1.1 * smoothstep(0.62, 0.95, reino.a));
      solo = mix(solo, tinta, min(reino.a * 1.1, 1.0) * smoothstep(0.0, 0.05, altura));
    }
  }
  diffuseColor.rgb = solo;
`;

// O filtro de sombra do Three.js sorteia o giro a cada pixel, e a borda sai pontilhada. Aqui são mais
// amostras, sempre as mesmas: a borda sai lisa.
const SOMBRA_LISA = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  /float phi = interleavedGradientNoise[^;]*;\s*shadow = \([\s\S]*?\) \* 0\.2;/,
  `shadow = 0.0;
  for (int i = 0; i < 12; i++) shadow += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, 12, 0.4) * radius, shadowCoord.z));
  shadow /= 12.0;`,
);

/**
 * Material do solo. `uniformes`: ruidos, grao, temGrao, regioes, rios, limites, bloco e os de js/tinta.js.
 * Atributo "relevo": inclinação para leste e para o sul, sombra dos vales e gelo.
 */
export function criarMaterialDoSolo(uniformes, simples) {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformes);
    shader.defines = { ...shader.defines, GROTAS: simples ? 2 : 4 };
    shader.vertexShader = trocar(shader.vertexShader, [
      [
        '#include <common>',
        `#include <common>
        attribute vec4 relevo;
        varying vec3 vMundo;
        varying vec2 vMapa;
        varying vec2 vInclinacao;
        varying float vOclusao;
        varying float vGelo;
        uniform vec4 bloco; // oeste, norte, leste e sul deste pedaço do mapa`,
      ],
      ['#include <beginnormal_vertex>', `vec3 objectNormal = normalize(vec3(-relevo.x, ${(1 / INCLINACAO_MAXIMA).toFixed(4)}, -relevo.y));`],
      [
        '#include <begin_vertex>',
        `vec3 transformed = position;
        vMundo = (modelMatrix * vec4(position, 1.0)).xyz;
        vMapa = vec2(position.x - bloco.x, bloco.w - position.z) / (bloco.zw - bloco.xy);
        vInclinacao = relevo.xy * vec2(modelMatrix[0][0], modelMatrix[2][2]) * // o espelho inverte a inclinação
          ${INCLINACAO_MAXIMA.toFixed(1)};
        vOclusao = relevo.z * 1.25;
        vGelo = relevo.w;`,
      ],
    ]);
    shader.fragmentShader = trocar(shader.fragmentShader, [
      [
        '#include <common>',
        `#include <common>
        uniform sampler2D grao;
        uniform float temGrao;
        uniform sampler2D regioes;
        uniform sampler2D rios;
        uniform sampler2D reinos;
        uniform sampler2D reinosAntes;
        uniform float passagem;
        uniform float comReinos;
        varying vec3 vMundo;
        varying vec2 vMapa;
        varying vec2 vInclinacao;
        varying float vOclusao;
        varying float vGelo;
        ${RUIDO}
        ${NEVOA}
        vec2 acaso(vec2 p) {
          vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
          q += dot(q, q.yzx + 33.33);
          return fract((q.xx + q.yz) * q.zy);
        }
        // O ruído visto de três lados, com a força de cada um em "peso". "rumo": para onde ele sobe.
        vec4 ruidoDosLados(vec3 p, vec3 peso, out vec3 rumo) {
          vec4 a = ruido(p.zy);
          vec4 b = ruido(p.xz);
          vec4 c = ruido(p.xy);
          vec2 i = inclinacaoDoRuido(a) * peso.x;
          vec2 j = inclinacaoDoRuido(b) * peso.y;
          vec2 k = inclinacaoDoRuido(c) * peso.z;
          rumo = vec3(j.x + k.x, i.y + k.y, i.x + j.y);
          return a * peso.x + b * peso.y + c * peso.z;
        }
        // Ondas atravessadas à queda, embaralhadas de célula em célula. x: altura; yz: inclinação.
        vec3 grota(vec2 p, vec2 lado) {
          vec2 celula = floor(p);
          vec2 dentro = fract(p);
          vec3 soma = vec3(0.0);
          float total = 0.0;
          for (int i = -1; i <= 1; i++) {
            for (int j = -1; j <= 1; j++) {
              vec2 vizinha = vec2(float(i), float(j));
              vec2 v = dentro - vizinha - acaso(celula + vizinha);
              float peso = exp(-dot(v, v) * 2.2);
              float onda = dot(v, lado) * 5.6;
              soma += vec3(cos(onda), -sin(onda) * lado * 5.6) * peso;
              total += peso;
            }
          }
          return soma / total;
        }`,
      ],
      ...(simples ? [] : [['#include <shadowmap_pars_fragment>', SOMBRA_LISA]]),
      ['#include <color_fragment>', PINTAR_SOLO],
      [
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        vec2 queda = subida + detalhe;
        vec3 deFora = normalize(vec3(-queda.x, 1.0, -queda.y));
        lasca *= 1.0 - 0.6 * neve;
        normal = normalize((viewMatrix * vec4(deFora - lasca + dot(lasca, deFora) * deFora, 0.0)).xyz);`,
      ],
      ['#include <fog_fragment>', APLICAR_NEVOA],
    ]);
  };
  return material;
}

/* ---------- água ---------- */

const PINTAR_AGUA = /* glsl */ `
  float milhas = texture2D(profundidade, vMapa).r * 80.0; // até a costa
  vec3 agua = mix(corRasa, corFunda, smoothstep(0.0, 34.0, milhas));
  agua = mix(mix(corRasa, vec3(0.42, 0.50, 0.36), 0.45), agua, smoothstep(0.0, 6.0, milhas));
  agua *= 1.0 + (ruido(vMundo.xz * 0.10).r - 0.5) * 0.55; // correntes
  agua *= mix(vec3(1.0), texture2D(grao, vMundo.xz * 0.028).rgb * 1.1, temGrao);
  diffuseColor.rgb = agua;
`;

// Reflexo do céu, brilho do sol e espuma. Seguem as luzes da cena, para escurecer junto com ela.
const REFLETIR = /* glsl */ `
  vec2 vagas = inclinacaoDoRuido(ruido(vMundo.xz * 0.34));
  vec2 ondas = inclinacaoDoRuido(ruido(vMundo.xz * 2.2 + 13.0));
  vec2 tombo = ondas * 0.15 + vagas * 0.09;
  vec3 face = normalize((viewMatrix * vec4(-tombo.x, 1.0, -tombo.y, 0.0)).xyz);
  vec3 olho = normalize(vViewPosition);
  float reflexo = 0.02 + 0.98 * pow(1.0 - max(dot(face, olho), 0.0), 5.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hemisphereLights[0].skyColor * 0.55, clamp(reflexo * 0.9, 0.0, 0.6));
  vec3 meia = normalize(directionalLights[0].direction + olho);
  gl_FragColor.rgb += directionalLights[0].color * 0.11 * pow(max(dot(face, meia), 0.0), 90.0);
  gl_FragColor.rgb *= 1.0 + vagas.x * 0.10 + ondas.y * 0.05;
  float renda = ruido(vMundo.xz * 5.0).g;
  float espuma = (1.0 - smoothstep(0.5, 2.2, milhas + (renda - 0.5) * 3.2)) * smoothstep(0.34, 0.6, renda);
  espuma += (1.0 - smoothstep(0.0, 0.5, abs(milhas - 3.6 - (renda - 0.5) * 3.0))) * smoothstep(0.5, 0.7, renda) * 0.5;
  vec3 luz = hemisphereLights[0].skyColor * 0.28 + directionalLights[0].color * 0.13;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, luz, clamp(espuma, 0.0, 1.0) * 0.7);
`;

/** Material do mar. `uniformes`: ruidos, grao, temGrao, profundidade, corRasa, corFunda, limites e bloco. */
export function criarMaterialDaAgua(uniformes) {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformes);
    shader.vertexShader = trocar(shader.vertexShader, [
      ['#include <common>', `#include <common>\nvarying vec3 vMundo;\nvarying vec2 vMapa;\n${RECOLHER}`],
      [
        '#include <begin_vertex>',
        `vec3 transformed = position;
        transformed.xz = recolher(transformed.xz);
        vMundo = transformed;
        vMapa = vec2(transformed.x - bloco.x, bloco.w - transformed.z) / (bloco.zw - bloco.xy);`,
      ],
    ]);
    shader.fragmentShader = trocar(shader.fragmentShader, [
      [
        '#include <common>',
        `#include <common>
        uniform sampler2D grao;
        uniform float temGrao;
        uniform sampler2D profundidade;
        uniform vec3 corRasa;
        uniform vec3 corFunda;
        varying vec3 vMundo;
        varying vec2 vMapa;
        ${RUIDO}
        ${NEVOA}`,
      ],
      ['#include <color_fragment>', PINTAR_AGUA],
      ['#include <opaque_fragment>', `#include <opaque_fragment>\n${REFLETIR}`],
      ['#include <fog_fragment>', APLICAR_NEVOA],
    ]);
  };
  return material;
}

/* ---------- árvores ---------- */

const CORES_ARVORE = { conifera: '#3f5c3a', folhosa: '#647a36', dourada: '#d9a233' };
export const corDaArvore = (tipo) => CORES_ARVORE[tipo] ?? CORES_ARVORE.folhosa;

// Saias de galhos, da mais larga à ponta: raio, altura e centro.
const SAIAS = [[0.42, 0.62, 0.36], [0.35, 0.6, 0.64], [0.26, 0.56, 0.92], [0.16, 0.5, 1.2]];
// Tufos da copa: raio e centro.
const TUFOS = [[0.36, 0, 0.52, 0], [0.26, 0.25, 0.36, 0.08], [0.25, -0.18, 0.4, 0.2], [0.24, -0.05, 0.36, -0.25], [0.2, 0.12, 0.72, -0.1]];

/** Copa de uma árvore, com cerca de 1,4 unidade de altura. `simples`: menos triângulos, para o celular. */
export function geometriaDaArvore(tipo, simples) {
  const partes = tipo === 'conifera'
    ? SAIAS.map(([raio, altura, y]) => new THREE.ConeGeometry(raio, altura, simples ? 5 : 9, 1, true).translate(0, y, 0).toNonIndexed())
    : TUFOS.slice(0, simples ? 3 : 5).map(([raio, x, y, z], i) => {
        const tufo = new THREE.IcosahedronGeometry(raio, simples || i > 2 ? 0 : 1);
        // Normais de esfera: a luz passa macia pelos tufos, sem marcar os triângulos.
        const { position, normal } = tufo.attributes;
        for (let k = 0; k < position.count; k++) {
          normal.setXYZ(k, position.getX(k) / raio, position.getY(k) / raio, position.getZ(k) / raio);
        }
        return tufo.translate(x, y, z);
      });
  const geometria = new THREE.BufferGeometry();
  for (const nome of ['position', 'normal']) {
    const valores = partes.flatMap((parte) => [...parte.attributes[nome].array]);
    geometria.setAttribute(nome, new THREE.Float32BufferAttribute(valores, 3));
  }
  for (const parte of partes) parte.dispose();
  return geometria;
}

/** Material das matas: copa clara no alto e sombra embaixo. `uniformes`: ruidos e limites. */
export function criarMaterialDaMata(uniformes) {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformes);
    shader.vertexShader = trocar(shader.vertexShader, [
      ['#include <common>', '#include <common>\nvarying float vCopa;\nvarying vec3 vMundo;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\nvCopa = position.y;\nvMundo = (instanceMatrix * vec4(position, 1.0)).xyz;'],
    ]);
    shader.fragmentShader = trocar(shader.fragmentShader, [
      ['#include <common>', `#include <common>\nvarying float vCopa;\nvarying vec3 vMundo;\n${RUIDO}\n${NEVOA}`],
      ['#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(0.32, 1.18, smoothstep(0.02, 0.95, vCopa));
        // Ramos: tufos claros e vãos escuros. De longe, a textura reduzida os apaga sozinha.
        vec2 rumoDaFolha = vec2(vMundo.x + vMundo.z * 0.6, vMundo.y * 1.3 - vMundo.z * 0.8);
        vec4 ramos = ruido(rumoDaFolha * 7.0);
        vec4 folhas = ruido(rumoDaFolha * 19.0 + 5.0);
        diffuseColor.rgb *= 0.42 + 0.66 * smoothstep(0.28, 0.72, ramos.r) + 0.50 * smoothstep(0.25, 0.75, folhas.r);`],
      ['#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(normal + vec3(inclinacaoDoRuido(ramos) * 0.34 + inclinacaoDoRuido(folhas) * 0.22, 0.0));`],
      ['#include <fog_fragment>', APLICAR_NEVOA],
    ]);
  };
  return material;
}
