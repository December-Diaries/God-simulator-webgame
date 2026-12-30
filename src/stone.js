// Triplanar, moss-covered stone material shared by the idol, the path stones and the boulders.
import * as THREE from 'three';
import { NOISE_GLSL } from './util.js';

const loader = new THREE.TextureLoader();

function loadTex(url, colorSpace, anisotropy) {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = colorSpace;
        t.anisotropy = anisotropy;
        resolve(t);
      },
      undefined,
      () => reject(new Error(`Failed to load texture ${url}`))
    );
  });
}

export async function loadStoneMaps(base = './textures/stone', renderer = null) {
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const [diff, normal, rough] = await Promise.all([
    loadTex(`${base}/rock_boulder_dry_diff_1k.jpg`, THREE.SRGBColorSpace, aniso),
    loadTex(`${base}/rock_boulder_dry_nor_gl_1k.jpg`, THREE.NoColorSpace, aniso),
    loadTex(`${base}/rock_boulder_dry_rough_1k.jpg`, THREE.NoColorSpace, aniso),
  ]);
  return { diff, normal, rough };
}

/**
 * @param {object} maps  {diff, normal, rough} from loadStoneMaps
 * @param {object} opts  tint, moss, mossBias, scale, normalStrength, roughness, name
 */
export function createStoneMaterial(maps, opts = {}) {
  const {
    tint = new THREE.Color('#d6c6ab'),
    moss = 1.0,
    mossBias = 0.0,
    scale = 0.36,
    normalStrength = 1.0,
    roughness = 1.0,
    mossA = new THREE.Color('#39531f'),
    mossB = new THREE.Color('#8f9c3c'),
    name = 'MossyStone',
  } = opts;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
  });
  mat.name = name;

  const uniforms = {
    uStoneDiff: { value: maps.diff },
    uStoneNormal: { value: maps.normal },
    uStoneRough: { value: maps.rough },
    uTint: { value: tint.clone() },
    uMossA: { value: mossA.clone() },
    uMossB: { value: mossB.clone() },
    uMoss: { value: moss },
    uMossBias: { value: mossBias },
    uScale: { value: scale },
    uNormalStrength: { value: normalStrength },
    uRoughnessAdj: { value: roughness },
  };
  mat.userData.stoneUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNormal;
        uniform sampler2D uStoneDiff;
        uniform sampler2D uStoneNormal;
        uniform sampler2D uStoneRough;
        uniform vec3 uTint;
        uniform vec3 uMossA;
        uniform vec3 uMossB;
        uniform float uMoss;
        uniform float uMossBias;
        uniform float uScale;
        uniform float uNormalStrength;
        uniform float uRoughnessAdj;
        ${NOISE_GLSL}
        float gStoneMoss = 0.0;
        float gStoneRough = 0.9;`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 sN = normalize(vWNormal);
        vec3 sW = pow(abs(sN), vec3(5.0));
        sW /= (sW.x + sW.y + sW.z);
        vec3 sPA = vWPos * uScale;
        vec2 uvX = sPA.zy;
        vec2 uvY = sPA.xz;
        vec2 uvZ = sPA.xy;

        vec3 albX = texture2D(uStoneDiff, uvX).rgb;
        vec3 albY = texture2D(uStoneDiff, uvY).rgb;
        vec3 albZ = texture2D(uStoneDiff, uvZ).rgb;
        vec3 stoneAlb = albX * sW.x + albY * sW.y + albZ * sW.z;
        // second, larger read of the texture kills visible tiling and adds broad colour drift
        vec3 albBig = texture2D(uStoneDiff, sPA.zx * 0.27 + vec2(0.31, 0.57)).rgb;
        stoneAlb = mix(stoneAlb, albBig, 0.22);
        stoneAlb = pow(stoneAlb, vec3(1.12)) * uTint;

        // broad sun-bleach / damp drift and vertical rain streaks
        float drift = fbm3(vWPos * 0.55 + vec3(3.1, 0.7, 8.2));
        stoneAlb *= mix(0.80, 1.12, drift);
        float streak = vnoise(vec3(vWPos.x * 2.3, vWPos.y * 0.38, vWPos.z * 2.3) + 5.0);
        stoneAlb *= mix(0.84, 1.03, smoothstep(0.25, 0.8, streak));

        // moss creeps over upward-facing stone, low down and in noisy patches
        float mossN = fbm3(vWPos * 0.85 + vec3(2.3, 7.7, 1.1));
        float mossFine = fbm3lo(vWPos * 3.6 + vec3(9.0, 1.0, 4.0));
        float lowBias = (1.0 - smoothstep(0.25, 2.4, vWPos.y)) * 0.34;
        float mRaw = (sN.y * 0.62 - 0.18) + (mossN - 0.5) * 1.65 + (mossFine - 0.5) * 0.55
                   + uMossBias + lowBias;
        float mossMask = smoothstep(0.34, 0.60, mRaw) * uMoss;
        mossMask *= 0.35 + 0.65 * smoothstep(0.22, 0.58, mossN + (mossFine - 0.5) * 0.45);
        gStoneMoss = mossMask;

        vec3 mossCol = mix(uMossA, uMossB, clamp(mossFine * 1.45 - 0.18, 0.0, 1.0));
        mossCol *= mix(0.72, 1.08, fbm3(vWPos * 2.4 + 11.0));
        diffuseColor.rgb = mix(stoneAlb, mossCol, mossMask);
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        float rX = texture2D(uStoneRough, uvX).g;
        float rY = texture2D(uStoneRough, uvY).g;
        float rZ = texture2D(uStoneRough, uvZ).g;
        float stoneRough = (rX * sW.x + rY * sW.y + rZ * sW.z) * uRoughnessAdj;
        gStoneRough = mix(clamp(stoneRough, 0.35, 1.0), 0.93, gStoneMoss);
        float roughnessFactor = gStoneRough;
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 tX = texture2D(uStoneNormal, uvX).xyz * 2.0 - 1.0;
        vec3 tY = texture2D(uStoneNormal, uvY).xyz * 2.0 - 1.0;
        vec3 tZ = texture2D(uStoneNormal, uvZ).xyz * 2.0 - 1.0;
        vec3 perturb = vec3(0.0, tX.y, tX.x) * sW.x
                     + vec3(tY.x, 0.0, tY.y) * sW.y
                     + vec3(tZ.x, tZ.y, 0.0) * sW.z;
        // moss fuzz: a little extra lumpiness on mossy areas
        float mN = vnoise(vWPos * 9.0) - 0.5;
        vec3 mossBump = vec3(dFdx(mN), 1.0, dFdy(mN)) * 0.0;
        vec3 stoneN = normalize(sN + perturb * uNormalStrength * (1.0 - 0.6 * gStoneMoss) + mossBump);
        normal = normalize((viewMatrix * vec4(stoneN, 0.0)).xyz);
        `
      );

    mat.userData.shader = shader;
  };
  mat.customProgramCacheKey = () => `stone:${name}:${scale}:${moss}:${mossBias}:${normalStrength}`;
  return mat;
}
