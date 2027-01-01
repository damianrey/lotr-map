// Materiais das construções e das criaturas: pedra, telha, madeira, folhagem, pelo e escama,
// desenhados no próprio shader, sem imagens.

import * as THREE from 'three';

/** Quanto é noite, de 0 a 1: um só valor para todas as construções. */
export const noite = { value: 0 };

/* ---------- o que é cada peça ---------- */

export const TIPOS = { liso: 0, pedra: 1, telha: 2, palha: 3, madeira: 4, folha: 5, rocha: 6, agua: 7, metal: 8, chao: 9 };

const tinta = new THREE.Color();
const hsl = { h: 0, s: 0, l: 0 };

/** Deduz o material pela cor, para quem não disser qual é. */
export function tipoDaCor(cor) {
  tinta.set(cor).getHSL(hsl, THREE.SRGBColorSpace);
  const [matiz, viva, clara] = [hsl.h * 360, hsl.s, hsl.l];
  if (viva > 0.14 && matiz > 58 && matiz < 165) return 'chao';
  if (viva > 0.6 && matiz > 36 && matiz < 54 && clara > 0.35 && clara < 0.78) return 'metal';
  if (viva > 0.2 && matiz > 12 && matiz < 42 && clara < 0.47) return 'madeira';
  if (viva > 0.3 && (matiz < 20 || matiz > 190)) return 'liso'; // panos e bandeiras
  return 'pedra';
}

/** Como `tipoDaCor`, olhando também a forma: lâminas azuis são água, e copas já vêm marcadas. */
export function tipoDaPeca(geometria, cor) {
  if (geometria.userData.tipo) return geometria.userData.tipo;
  const tipo = tipoDaCor(cor);
  const { height = Infinity } = geometria.parameters ?? {};
  const matiz = hsl.h * 360;
  return height <= 1 && geometria.type === 'CylinderGeometry' && hsl.s > 0.14 && matiz > 165 && matiz < 225 ? 'agua' : tipo;
}

/** O material de um telhado da cor dada. */
export function tipoDeTelhado(cor) {
  const tipo = tipoDaCor(cor);
  if (tipo === 'chao') return tipo;
  if (tipo === 'metal') return hsl.l < 0.58 ? 'palha' : tipo;
  const matiz = hsl.h * 360;
  return hsl.s > 0.22 && matiz > 27 && matiz < 56 ? 'palha' : 'telha';
}

/* ---------- sombra própria ---------- */

/** Altura do que existe sobre cada ponto do chão da maquete, vista de cima. Dela saem as sombras. */
export function mapearAlturas(geometria, lado) {
  const tipos = geometria.attributes.tipo.array;
  const { max: topo } = geometria.boundingBox;
  const vazada = Math.min(topo.y * 0.3, 0.45); // copa acima disto deixa passar a luz para quem está embaixo
  const p = geometria.attributes.position.array;
  const { min, max } = geometria.boundingBox;
  const alcance = Math.max(max.x, max.z, -min.x, -min.z) * 1.04;
  const grade = new Float32Array(lado * lado);
  const k = lado / (2 * alcance);
  const meio = alcance * k - 0.5;
  for (let t = 0; t < p.length; t += 9) {
    const ay = p[t + 1];
    const by = p[t + 4];
    const cy = p[t + 7];
    if ((ay <= 0 && by <= 0 && cy <= 0) || (tipos[t / 3] === TIPOS.folha && ay > vazada)) continue;
    const ax = p[t] * k + meio;
    const az = p[t + 2] * k + meio;
    const bx = p[t + 3] * k + meio;
    const bz = p[t + 5] * k + meio;
    const cx = p[t + 6] * k + meio;
    const cz = p[t + 8] * k + meio;
    // Peças menores que uma casa da grade: basta o centro delas.
    const centro = Math.round((az + bz + cz) / 3) * lado + Math.round((ax + bx + cx) / 3);
    const media = (ay + by + cy) / 3;
    if (media > grade[centro]) grade[centro] = media;
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (area < 0.02 && area > -0.02) continue;
    const i0 = Math.ceil(Math.min(ax, bx, cx));
    const i1 = Math.floor(Math.max(ax, bx, cx));
    const j0 = Math.ceil(Math.min(az, bz, cz));
    const j1 = Math.floor(Math.max(az, bz, cz));
    for (let z = j0; z <= j1; z++) {
      for (let x = i0; x <= i1; x++) {
        const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
        const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const y = ay + u * (by - ay) + v * (cy - ay);
        if (y > grade[z * lado + x]) grade[z * lado + x] = y;
      }
    }
  }
  const textura = new THREE.DataTexture(Uint16Array.from(grade, THREE.DataUtils.toHalfFloat), lado, lado, THREE.RedFormat, THREE.HalfFloatType);
  textura.minFilter = textura.magFilter = THREE.LinearFilter;
  textura.needsUpdate = true;
  return { textura, alcance, casa: 1 / k };
}

/* ---------- construções ---------- */

const RUIDO = /* glsl */ `
  float sorte(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float grumo(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(sorte(i), sorte(i + vec3(1, 0, 0)), f.x), mix(sorte(i + vec3(0, 1, 0)), sorte(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(sorte(i + vec3(0, 0, 1)), sorte(i + vec3(1, 0, 1)), f.x), mix(sorte(i + vec3(0, 1, 1)), sorte(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
`;

const trocar = (fonte, trocas) =>
  trocas.reduce((texto, [antigo, novo]) => {
    if (!texto.includes(antigo)) throw new Error(`materiais.js: o Three.js mudou; não achei ${antigo}`);
    return texto.replace(antigo, novo);
  }, fonte);

// Cor e relevo miúdo de cada material. `q`: ponto em medidas de maquete; `v`: face virada para fora.
const PINTAR = /* glsl */ `
  vec3 q = vMolde * POR_MEDIDA;
  vec3 v = normalize(vFace);
  float miudo = max(length(dFdx(q)), length(dFdy(q))); // medidas por pixel: o detalhe some antes de virar chiado
  bool deitada = abs(v.y) > 0.75;
  vec2 plano = deitada ? q.xz : (abs(v.x) > abs(v.z) ? q.zy : q.xy);
  float manchas = grumo(q * 0.16) * 0.6 + grumo(q * 0.55 + 9.0) * 0.4;
  float brilho = 0.0; // reflexo do sol
  float relevoFino = 0.0;
  vec3 cor = diffuseColor.rgb;
  if (vTipo < 0.5) {
    cor *= 0.94 + 0.12 * manchas;
  } else if (vTipo < 1.5) { // pedra: fiadas de blocos, manchas de tempo e escorridos
    float nitido = 1.0 - smoothstep(0.35, 0.95, miudo);
    float claridade = dot(cor, vec3(0.3, 0.59, 0.11));
    float marca = mix(0.55, 1.0, smoothstep(0.02, 0.2, claridade)) * mix(1.0, 0.5, smoothstep(0.4, 0.8, claridade)); // mármore e pedra negra são lisos
    float fiada = floor(plano.y / 1.5);
    vec2 b = vec2(plano.x / 2.9 + 0.5 * mod(fiada, 2.0) + 0.3 * sorte(vec3(fiada, 3.0, 7.0)), plano.y / 1.5);
    vec2 d = abs(fract(b) - 0.5);
    float junta = max(smoothstep(0.43, 0.49, d.x), smoothstep(0.38, 0.47, d.y));
    cor *= 1.0 + (sorte(vec3(floor(b.x), fiada, 5.0)) - 0.5) * 0.26 * nitido * marca;
    cor *= 1.0 - junta * 0.34 * nitido * marca;
    relevoFino = -junta * 0.16 * nitido * marca;
    float escorrido = deitada ? 0.5 : grumo(vec3(plano.x * 0.9, q.y * 0.10, 4.0));
    cor *= mix(1.02, 0.80 + 0.22 * manchas + 0.20 * escorrido, marca);
    cor = mix(cor, cor * vec3(1.03, 0.98, 0.88), smoothstep(0.45, 0.8, manchas) * 0.7);
  } else if (vTipo < 2.5) { // telhas: fileiras que se cobrem
    float nitido = 1.0 - smoothstep(0.3, 0.85, miudo);
    float fila = floor(q.y / 0.95);
    float coluna = plano.x / 0.9 + 0.5 * mod(fila, 2.0);
    float desce = fract(q.y / 0.95);
    cor *= mix(0.95, 0.66 + 0.46 * (1.0 - desce) + 0.10 * abs(fract(coluna) - 0.5), nitido);
    cor *= 1.0 + (sorte(vec3(floor(coluna), fila, 2.0)) - 0.5) * 0.30 * nitido;
    cor *= 0.84 + 0.32 * manchas;
    relevoFino = (1.0 - desce) * 0.14 * nitido;
    brilho = 0.10;
  } else if (vTipo < 3.5) { // palha: feixes que descem do telhado
    float nitido = 1.0 - smoothstep(0.3, 0.9, miudo);
    float fio = grumo(vec3(plano.x * 4.2, q.y * 0.7, 2.0));
    cor *= mix(0.92, 0.66 + 0.54 * fio, nitido);
    cor *= 0.82 + 0.34 * manchas;
    relevoFino = fio * 0.10 * nitido;
  } else if (vTipo < 4.5) { // tábuas com veios
    float nitido = 1.0 - smoothstep(0.3, 0.9, miudo);
    float tabua = plano.x / 1.0;
    float fresta = smoothstep(0.40, 0.48, abs(fract(tabua) - 0.5));
    float veio = grumo(vec3(plano.x * 5.0, plano.y * 0.6, 1.0));
    cor *= mix(0.94, (1.0 - 0.38 * fresta) * (0.80 + 0.34 * veio), nitido);
    cor *= 1.0 + (sorte(vec3(floor(tabua), 1.0, 8.0)) - 0.5) * 0.24 * nitido;
    cor *= 0.86 + 0.26 * manchas;
  } else if (vTipo < 5.5) { // folhagem: tufos claros no alto, fundos embaixo
    float nitido = 1.0 - smoothstep(0.5, 1.5, miudo);
    float tufo = grumo(q * 0.9) * 0.6 + grumo(q * 2.3 + 5.0) * 0.4;
    cor *= mix(0.95, 0.42 + 1.1 * tufo, 0.35 + 0.65 * nitido);
    cor *= 0.78 + 0.34 * smoothstep(-0.7, 0.9, v.y);
    cor = mix(cor, cor * vec3(1.16, 1.06, 0.62), smoothstep(0.55, 0.8, tufo) * 0.5);
    relevoFino = tufo * 0.5 * nitido;
  } else if (vTipo < 6.5) { // rocha: camadas e fendas
    vec3 torto = q + 5.0 * vec3(grumo(q * 0.13), 0.6 * grumo(q * 0.13 + 20.0), grumo(q * 0.13 + 40.0));
    float fenda = grumo(vec3(torto.x * 0.42 + torto.y * 0.12, torto.y * 0.13, torto.z * 0.42) + 3.0);
    float lasca = grumo(torto * vec3(1.3, 0.7, 1.3) + 11.0);
    float vinco = 1.0 - smoothstep(0.0, 0.16, abs(fenda - 0.5)); // rachaduras finas
    float nitido = 1.0 - smoothstep(0.5, 1.6, miudo);
    cor *= 0.60 + 0.58 * fenda + (0.30 * (lasca - 0.5) - 0.22 * vinco) * nitido;
    relevoFino = fenda * 0.9 + (lasca * 0.3 - vinco * 0.25) * nitido;
  } else if (vTipo < 7.5) { // água
    float onda = grumo(vec3(q.x * 0.7, 1.0, q.z * 0.7)) + 0.5 * grumo(vec3(q.x * 1.9, 4.0, q.z * 1.9));
    cor *= 0.50 + 0.30 * onda;
    relevoFino = onda * 0.22;
    brilho = 0.4;
  } else if (vTipo < 8.5) { // ouro e prata
    cor *= 0.74 + 0.30 * manchas;
    brilho = 1.0;
  } else { // chão da maquete: grama ou terra batida
    float moita = grumo(q * 0.42) * 0.55 + grumo(q * 1.5 + 2.0) * 0.45;
    cor *= 0.56 + 0.58 * moita;
    cor = mix(cor, cor * vec3(0.90, 0.84, 0.72), smoothstep(0.52, 0.72, grumo(q * 0.13 + 6.0)) * 0.7);
    relevoFino = moita * 0.35 * (1.0 - smoothstep(0.5, 1.4, miudo));
  }

  // Abrigo: quanto os vizinhos mais altos tapam o céu. Vãos entre casas e pés de muro escurecem.
  vec3 fora = vMolde + v * casa * 1.3;
  fora.y = max(fora.y, 0.0); // abaixo do chão, o mapa de alturas não diz nada
  float tapado = 0.0;
  for (int i = 0; i < ABRIGOS; i++) {
    float a = (float(i) + 0.5) * 6.2832 / float(ABRIGOS);
    vec2 rumo = vec2(cos(a), sin(a));
    float perto = alturaEm(fora.xz + rumo * casa * 2.2) - fora.y;
    float longe = alturaEm(fora.xz + rumo * casa * 6.0) - fora.y;
    tapado += clamp(max(perto / (casa * 2.2), longe / (casa * 6.0)) * 0.62, 0.0, 1.0);
  }
  float abrigo = 1.0 - 0.72 * tapado / float(ABRIGOS);

  // Sombra que uma parte da maquete lança sobre outra, seguindo o mapa de alturas na direção do sol.
  vec3 solNoMundo = (vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz;
  vec3 rumoSol = vec3(vGiro.x * solNoMundo.x + vGiro.y * solNoMundo.z, solNoMundo.y, vGiro.x * solNoMundo.z - vGiro.y * solNoMundo.x);
  float tapaSol = 0.0;
  for (int i = 1; i <= PASSOS; i++) {
    float longe = casa * 0.9 * float(i) * (1.0 + 0.09 * float(i));
    vec3 ali = fora + rumoSol * longe;
    tapaSol = max(tapaSol, (alturaEm(ali.xz) - ali.y - casa * 0.5) / (casa * 0.9 + longe * 0.12));
  }
  float aoSol = 1.0 - clamp(tapaSol, 0.0, 1.0);
  diffuseColor.rgb = cor;
`;

// Inclina a face conforme o relevo miúdo, sem textura.
const RELEVAR = /* glsl */ `
  #include <normal_fragment_begin>
  {
    vec3 dx = dFdx(-vViewPosition);
    vec3 dy = dFdy(-vViewPosition);
    float medida = length(dx) / max(length(dFdx(q)), 1e-5); // tamanho de uma medida da maquete na cena
    vec3 r1 = cross(dy, normal);
    vec3 r2 = cross(normal, dx);
    float det = dot(dx, r1);
    vec3 queda = sign(det) * (dFdx(relevoFino) * r1 + dFdy(relevoFino) * r2) * medida;
    normal = normalize(abs(det) * normal - queda);
  }
`;

const ILUMINAR = /* glsl */ `
  vec3 olho = normalize(vViewPosition);
  // Só a luz do sol some na sombra; a do céu diminui nos vãos.
  float deFrente = max(dot(normal, directionalLights[0].direction), 0.0);
  vec3 luzDoSol = directionalLights[0].color * deFrente * BRDF_Lambert(diffuseColor.rgb);
  outgoingLight -= luzDoSol * (1.0 - aoSol);
  outgoingLight *= mix(abrigo, 1.0, 0.25 * aoSol * deFrente);
  // Um fio de céu no contorno separa a pedra escura das torres da rocha atrás delas.
  float fio = pow(1.0 - abs(dot(normalize(vNormal), olho)), 2.0);
  float escura = 1.0 - smoothstep(0.02, 0.16, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
  outgoingLight += hemisphereLights[0].skyColor * escura * (0.022 + 0.17 * fio) * CONTORNO;
  if (brilho > 0.0) {
    vec3 meia = normalize(directionalLights[0].direction + olho);
    vec3 cima = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float ceu = smoothstep(-0.2, 0.9, dot(reflect(-olho, normal), cima));
    vec3 tom = mix(0.10 + diffuseColor.rgb * 0.9, diffuseColor.rgb, step(0.9, brilho)); // o metal reflete só na própria cor
    outgoingLight += brilho * tom * (directionalLights[0].color * 0.9 * pow(max(dot(normal, meia), 0.0), 38.0) * aoSol + hemisphereLights[0].skyColor * 0.34 * ceu * abrigo);
  }
`;

// À noite, janelas acesas e o clarão das tochas, que sobe pelas paredes e alcança a rocha e as árvores em volta.
// Onde ninguém mora, só o luar na pedra.
const ACENDER = /* glsl */ `
  if (noite > 0.0) {
    bool habitada = vTipo > 0.5 && vTipo < 4.5;
    float altura = max(q.y - alturaDoChao, 0.0);
    float pe = exp(-altura / subida);
    float pocas = 0.35 + 0.95 * smoothstep(0.35, 0.7, grumo(vec3(q.xz * 0.22, 2.0)));
    float face = deitada ? 0.55 : 1.0;
    if (habitada || vTipo > 8.5) outgoingLight += noite * lume * (diffuseColor.rgb * 0.5 + 0.02) * (0.16 + 0.62 * pe * pocas) * face;
    else if (vTipo > 4.5 && vTipo < 6.5) outgoingLight += noite * lume * (diffuseColor.rgb * 0.5 + 0.015) * clarao * exp(-altura / (subida * 3.0)) * pocas;
    if (vTipo < 6.5 || vTipo > 8.5) outgoingLight += noite * luar * (vTipo > 4.5 && vTipo < 5.5 ? 0.6 : 1.0) * vec3(0.55, 0.66, 0.95) * (diffuseColor.rgb * 0.5 + 0.02) * (0.4 + 0.6 * max(v.y, 0.0));
    if (luar < 0.5 && !deitada && (vTipo > 0.5 && vTipo < 1.5 || vTipo > 3.5 && vTipo < 4.5)) {
      vec2 vao = vec2(plano.x / 2.7, q.y / 3.1);
      float acesa = step(0.86, sorte(vec3(floor(vao), floor((abs(v.x) > abs(v.z) ? q.x : q.z) / 6.0))));
      vec2 d = abs(fract(vao) - 0.5) * vec2(2.7, 3.1);
      float borda = max(miudo, 0.08);
      float vidro = (1.0 - smoothstep(0.34, 0.34 + borda, d.x)) * (1.0 - smoothstep(0.55, 0.55 + borda, d.y));
      vidro *= acesa / (1.0 + 2.0 * miudo * miudo); // de longe, a janela vira um ponto fraco
      outgoingLight = mix(outgoingLight, lume * max(1.0, 1.5 / max(lume.r, max(lume.g, lume.b))), vidro * noite * 0.92);
    }
  }
`;

/** Material de uma maquete. `porMedida`: quantas medidas de maquete cabem em uma unidade da cena. `lume`: cor das luzes à noite, ou null.
 * `forca`: quanto elas brilham. `subida`: até que altura o clarão alcança. `clarao`: quanto ilumina rocha e árvores em volta. */
export function criarMaterialDeObra({ textura, alcance, casa }, porMedida, { simples, lume, forca = 1, subida = 5, clarao = 0.5 }) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.defines = { POR_MEDIDA: porMedida.toFixed(4), CONTORNO: '1.0', ABRIGOS: simples ? 4 : 8, PASSOS: simples ? 6 : 14 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { alturas: { value: textura }, alcance: { value: alcance }, casa: { value: casa }, noite, subida: { value: subida }, clarao: { value: clarao }, luar: { value: lume ? 0 : 1 }, lume: { value: new THREE.Color(lume ?? '#000000').multiplyScalar(forca) } });
    shader.vertexShader = trocar(shader.vertexShader, [
      ['#include <common>', `#include <common>
        attribute float tipo;
        flat varying float vTipo;
        flat varying vec2 vGiro;
        varying vec3 vMolde;
        varying vec3 vFace;`],
      ['#include <begin_vertex>', `#include <begin_vertex>
        vTipo = tipo;
        vMolde = position;
        vFace = normal;
        vGiro = normalize(vec2(modelMatrix[0][0], modelMatrix[0][2]));`],
    ]);
    shader.fragmentShader = trocar(shader.fragmentShader, [
      ['#include <common>', `#include <common>
        flat varying float vTipo;
        flat varying vec2 vGiro;
        varying vec3 vMolde;
        varying vec3 vFace;
        uniform sampler2D alturas;
        uniform float alcance;
        uniform float casa; // largura de uma casa da grade de alturas
        uniform float noite;
        uniform vec3 lume;
        uniform float subida;
        uniform float clarao;
        uniform float luar;
        const float alturaDoChao = 1.0;
        float alturaEm(vec2 p) {
          return texture2D(alturas, p / (2.0 * alcance) + 0.5).r;
        }
        ${RUIDO}`],
      ['#include <color_fragment>', `#include <color_fragment>\n${PINTAR}`],
      ['#include <normal_fragment_begin>', RELEVAR],
      ['#include <opaque_fragment>', `${ILUMINAR}\n${ACENDER}\n#include <opaque_fragment>`],
    ]);
  };
  return material;
}

/* ---------- criaturas ---------- */

// Cada pele muda a cor `cor` e o relevo miúdo no ponto `q`, em medidas do modelo.
const PELES = {
  pelo: `
    float fio = grumo(vec3(q.x * 3.4, q.y * 2.6, q.z * 0.75));
    float mecha = grumo(vec3(q.x * 1.1, q.y * 0.9, q.z * 0.32) + 7.0);
    cor *= 0.58 + 0.44 * fio * nitido + 0.22 * (1.0 - nitido) + 0.42 * mecha;
    relevoFino = (fio * 0.4 + mecha * 0.6) * 0.3;`,
  pena: `
    float fila = floor(q.z / 1.15);
    float desce = fract(q.z / 1.15);
    float pena = abs(fract(q.x / 0.85 + 0.5 * mod(fila, 2.0)) - 0.5);
    cor *= mix(0.95, 0.62 + 0.46 * desce + 0.28 * (0.5 - pena), nitido);
    cor *= 0.80 + 0.40 * grumo(q * 0.55);
    relevoFino = desce * 0.14 * nitido;`,
  escama: `
    vec2 malha = vec2(atan(q.x, q.y + 0.01) * 4.2, q.z / 1.05);
    malha.x += 0.5 * mod(floor(malha.y), 2.0);
    vec2 d = fract(malha) - 0.5;
    float escama = 1.0 - smoothstep(0.18, 0.55, length(d));
    cor *= mix(0.92, 0.58 + 0.60 * escama, nitido);
    cor *= 0.78 + 0.44 * grumo(q * 0.4);
    relevoFino = escama * 0.20 * nitido;
    brilho = 0.5;`,
  couro: `
    float ruga = grumo(vec3(q.x * 1.1 + q.y * 0.5, q.y * 1.5, q.z * 1.1)) * 0.6 + grumo(q * 3.1) * 0.4 * nitido;
    float mancha = grumo(q * 0.35);
    cor *= 0.62 + 0.32 * ruga + 0.42 * mancha;
    relevoFino = ruga * 0.16;
    brilho = 0.10;`,
  casca: `
    float sulco = abs(grumo(vec3(q.x * 1.9, q.y * 0.28, q.z * 1.9)) - 0.5) * 2.0;
    float no = grumo(q * 0.8);
    cor *= 0.48 + 0.66 * smoothstep(0.0, 0.5, sulco) + 0.22 * no;
    relevoFino = smoothstep(0.0, 0.5, sulco) * 0.25;`,
  pano: `
    cor *= 0.84 + 0.30 * grumo(vec3(q.x * 1.3, q.y * 0.3, q.z * 1.3));
    brilho = 0.06;`,
};

/** Material de criaturas e tropas. `pele`: um dos nomes em PELES. */
export function criarMaterialDePele(pele, { doisLados = false } = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: doisLados ? THREE.DoubleSide : THREE.FrontSide });
  material.defines = { CONTORNO: '0.3' };
  material.customProgramCacheKey = () => `pele ${pele}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = trocar(shader.vertexShader, [
      ['#include <common>', '#include <common>\nvarying vec3 vMolde;\nvarying vec3 vFace;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\nvMolde = position;\nvFace = normal;'],
    ]);
    shader.fragmentShader = trocar(shader.fragmentShader, [
      ['#include <common>', `#include <common>\nvarying vec3 vMolde;\nvarying vec3 vFace;\n${RUIDO}`],
      ['#include <color_fragment>', `#include <color_fragment>
        vec3 q = vMolde;
        float nitido = 1.0 - smoothstep(0.35, 1.1, max(length(dFdx(q)), length(dFdy(q))));
        float relevoFino = 0.0;
        float brilho = 0.0;
        float abrigo = mix(0.58, 1.0, smoothstep(-0.9, 0.35, normalize(vFace).y)); // ventre e vãos recebem menos céu
        float aoSol = 1.0;
        vec3 cor = diffuseColor.rgb;
        { ${PELES[pele]} }
        diffuseColor.rgb = cor;`],
      ['#include <normal_fragment_begin>', RELEVAR],
      ['#include <opaque_fragment>', `${ILUMINAR}\n#include <opaque_fragment>`],
    ]);
  };
  return material;
}
