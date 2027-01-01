// Fogo, fumaça e poeira: figuras planas que sempre encaram a câmera, desenhadas no próprio shader.

import * as THREE from 'three';

const ACASO = /* glsl */ `
  float acaso(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5); }
  float nevoeiro(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(acaso(i), acaso(i + vec2(1, 0)), f.x), mix(acaso(i + vec2(0, 1)), acaso(i + vec2(1, 1)), f.x), f.y);
  }
  float ruido(vec2 p) { return nevoeiro(p) * 0.6 + nevoeiro(p * 2.3 + 7.0) * 0.4; }
`;

const matriz = new THREE.Matrix4();
const escala = new THREE.Vector3();
const PE = new THREE.Quaternion();

// Muitas cópias de um quadrado. `dados`: dois números por cópia, com o sentido que o material der.
function criarEnxame(geometria, material, total) {
  const dados = new THREE.InstancedBufferAttribute(new Float32Array(total * 2), 2).setUsage(THREE.DynamicDrawUsage);
  geometria.setAttribute('dados', dados);
  const objeto = new THREE.InstancedMesh(geometria, material, total);
  objeto.frustumCulled = false;
  return {
    objeto,
    por(i, lugar, largura, altura, a, b) {
      objeto.setMatrixAt(i, matriz.compose(lugar, PE, escala.set(largura, altura, largura)));
      dados.setXY(i, a, b);
    },
    enviar() {
      objeto.instanceMatrix.needsUpdate = true;
      dados.needsUpdate = true;
    },
  };
}

/**
 * Tufos de fumaça, poeira ou espuma, iluminados pelas luzes da cena.
 * `por(i, lugar, tamanho, opacidade, brasa)`: `brasa`, de 0 a 1, é quanto o tufo brilha por dentro.
 */
export function criarFumaca(total, cores) {
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 dados;\nvarying vec2 vCanto;\nvarying vec3 vDados;')
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
        gl_Position = projectionMatrix * mvPosition;
        vCanto = position.xy;
        vDados = vec3(dados, float(gl_InstanceID));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vCanto;\nvarying vec3 vDados;\n${ACASO}`)
      .replace(
        '#include <normal_fragment_begin>',
        `float borda = length(vCanto);
        float grumos = ruido(vCanto * 2.1 + vDados.z * 3.7);
        vec2 dobra = vec2(grumos - 0.5, ruido(vCanto * 2.1 - vDados.z * 5.1) - 0.5);
        vec3 normal = normalize(vec3(vCanto + dobra * 1.5, sqrt(max(1.0 - borda * borda, 0.0)) + 0.25));
        vec3 nonPerturbedNormal = normal;
        diffuseColor.a *= vDados.x * (1.0 - smoothstep(0.35, 1.0, borda + (grumos - 0.5) * 0.9));
        diffuseColor.rgb *= 0.7 + 0.6 * grumos;`,
      )
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight += vec3(2.2, 0.62, 0.10) * vDados.y * (0.35 + grumos);\n#include <opaque_fragment>',
      );
  };
  const enxame = criarEnxame(new THREE.PlaneGeometry(2, 2), material, total);
  enxame.objeto.renderOrder = 4;
  const cor = new THREE.Color();
  for (let i = 0; i < total; i++) enxame.objeto.setColorAt(i, cor.set(cores[i % cores.length]));
  return {
    objeto: enxame.objeto,
    enviar: enxame.enviar,
    por: (i, lugar, tamanho, opacidade, brasa = 0) => enxame.por(i, lugar, tamanho, tamanho, opacidade, brasa),
  };
}

const MOLDURA = (subida) => /* glsl */ `
  attribute vec2 dados;
  varying vec2 vCanto;
  varying vec2 vDados;
  void main() {
    vec4 centro = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
    vec3 cima = ${subida ? '(viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz' : 'vec3(0.0, 1.0, 0.0)'};
    centro.xyz += vec3(1.0, 0.0, 0.0) * position.x * length(instanceMatrix[0].xyz) + cima * position.y * length(instanceMatrix[1].xyz);
    gl_Position = projectionMatrix * centro;
    vCanto = position.xy;
    vDados = dados;
  }
`;

/** Labaredas de pé no chão. `por(i, lugar, largura, altura, tempo, força)`. */
export function criarLabaredas(total) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: MOLDURA(true),
    fragmentShader: /* glsl */ `
      varying vec2 vCanto;
      varying vec2 vDados;
      ${ACASO}
      void main() {
        float y = vCanto.y;
        float lingua = ruido(vec2(vCanto.x * 2.2 + floor(vDados.x) * 3.1, y * 2.4 - vDados.x * 1.9));
        float fina = ruido(vec2(vCanto.x * 5.0 - vDados.x, y * 5.0 - vDados.x * 3.1));
        float x = vCanto.x + (lingua - 0.5) * 1.1 * y;
        float corpo = (1.0 - y) * (0.35 + 0.65 * smoothstep(0.0, 0.18, y));
        float calor = 1.0 - abs(x) / max(corpo, 0.001) + (lingua - 0.5) * 1.2 + (fina - 0.5) * 0.6;
        float alfa = smoothstep(0.05, 0.45, calor) * smoothstep(0.0, 0.06, y) * vDados.y;
        if (alfa < 0.01) discard;
        float vivo = clamp(calor * 0.75 + (0.5 - y) * 0.5, 0.0, 1.0);
        vec3 cor = mix(vec3(0.75, 0.05, 0.004), vec3(1.9, 0.42, 0.025), smoothstep(0.0, 0.55, vivo));
        cor = mix(cor, vec3(3.4, 1.5, 0.22), smoothstep(0.55, 1.0, vivo));
        gl_FragColor = vec4(cor, alfa);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const enxame = criarEnxame(new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), material, total);
  enxame.objeto.renderOrder = 3;
  return enxame;
}

/** Clarão do fogo em volta: soma luz ao que está atrás. `por(i, lugar, raio, raio, força, 0)`. */
export function criarClaroes(total) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: MOLDURA(false),
    fragmentShader: /* glsl */ `
      varying vec2 vCanto;
      varying vec2 vDados;
      void main() {
        float luz = max(1.0 - length(vCanto), 0.0);
        gl_FragColor = vec4(vec3(1.0, 0.36, 0.07) * luz * luz * vDados.x, 1.0);
      }`,
  });
  const enxame = criarEnxame(new THREE.PlaneGeometry(2, 2), material, total);
  enxame.objeto.renderOrder = 2;
  return enxame;
}
