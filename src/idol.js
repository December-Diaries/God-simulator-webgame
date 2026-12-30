// The Kindly Watcher: a bespoke stone idol holding a living ember.
// Loads the Blender-built GLB and re-shades its three parts:
//   IdolStone  -> triplanar mossy PBR stone (shared with world)
//   IdolEmber  -> procedural molten-ember shader (noise, fresnel, flicker)
//   IdolRunes  -> glowing gold inlay (soft pulse, brightens with prayer)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { NOISE_GLSL } from './util.js';
import { buildHeightField } from './heightfield.js';

const EMBER_MAIN = new THREE.Vector3(0, 3.29, 0.87);

// The idol's hitbox is rasterised from its own triangles (see heightfield.js).
// Only geometry reachable by a walker is rasterised: anything whose lowest
// vertex is above REACH is out of reach for everyone on the ground or on the
// plinth (the sleeves start at ~2.6 m, the halo at ~3.2 m), so it must not
// become a column of invisible wall underneath.
const HITBOX_REACH = 2.45;

export async function loadIdol(stoneMat) {
  const gltf = await new GLTFLoader().loadAsync('./models/idol/idol.glb');
  const group = new THREE.Group();
  group.name = 'Idol';

  let stoneMesh = null, emberMesh = null, runeMesh = null;
  const stray = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const n = o.name;
    if (n === 'IdolStone') stoneMesh = o;
    else if (n === 'IdolEmber') emberMesh = o;
    else if (n === 'IdolRunes') runeMesh = o;
    else stray.push(o);
  });
  for (const o of stray) o.removeFromParent();

  // ---------------- Stone ----------------
  if (stoneMesh) {
    stoneMesh.material = stoneMat;
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    stoneMesh.frustumCulled = false;
    if (!stoneMesh.geometry.attributes.normal) stoneMesh.geometry.computeVertexNormals();
    group.add(stoneMesh);
  }

  // ---------------- Embers ----------------
  const emberUniforms = {
    uTime: { value: 0 },
    uPower: { value: 1.0 },
  };
  let emberMat = null;
  if (emberMesh) {
    emberMat = new THREE.ShaderMaterial({
      uniforms: emberUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        varying vec3 vN;
        varying vec3 vViewDir;
        void main() {
          vPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPower;
        varying vec3 vPos;
        varying vec3 vN;
        varying vec3 vViewDir;
        ${NOISE_GLSL}
        void main() {
          vec3 N = normalize(vN);
          vec3 V = normalize(vViewDir);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fres = pow(1.0 - ndv, 2.2);

          // main flame on the offering bowl, small embers on the plinth
          float isMain = smoothstep(2.9, 3.05, vPos.y);
          float seed = isMain > 0.5 ? 0.0 : 7.3 + sign(vPos.x) * 1.7 + sign(vPos.z) * 3.1;

          // flame licks upward: sample noise that scrolls up
          vec3 q = vPos * vec3(9.0, 6.2, 9.0) + vec3(seed);
          q.y -= uTime * (isMain > 0.5 ? 1.55 : 0.85);
          float n = fbm3(q);
          float n2 = fbm3(q * 2.1 + vec3(0.0, -uTime * 1.2, seed));
          float flick = 0.5 + 0.5 * sin(uTime * (2.1 + seed * 0.13) + vPos.x * 11.0 + seed);
          float heat = clamp(n * 1.25 + n2 * 0.45 - 0.25, 0.0, 1.0);
          // hotter at the heart, cooler and redder in the hollows
          float core = smoothstep(0.35, 0.95, ndv + (heat - 0.5) * 0.5);

          vec3 cDeep = vec3(0.42, 0.040, 0.006);
          vec3 cMid = vec3(1.05, 0.27, 0.028);
          vec3 cHot = vec3(2.05, 0.92, 0.21);
          vec3 cWhite = vec3(3.0, 2.0, 0.78);
          vec3 col = mix(cDeep, cMid, smoothstep(0.15, 0.6, heat + 0.3 * core));
          col = mix(col, cHot, smoothstep(0.45, 0.85, heat) * (0.45 + 0.55 * core));
          col = mix(col, cWhite, smoothstep(0.76, 0.99, heat * (0.55 + 0.55 * core)) * 0.8);
          // thin crust of darker ash in the noise troughs
          col *= 0.70 + 0.42 * n2 + 0.10 * flick;
          // rim glow sheen
          col += vec3(1.25, 0.36, 0.07) * fres * (0.7 + 0.3 * flick) * 0.7;

          float power = mix(0.5, 1.0, isMain) * uPower;
          col *= power;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      fog: false,
    });
    emberMesh.material = emberMat;
    emberMesh.castShadow = false;
    emberMesh.receiveShadow = false;
    emberMesh.frustumCulled = false;
    group.add(emberMesh);
  }

  // ---------------- Runes ----------------
  const runeUniforms = { uTime: { value: 0 }, uPower: { value: 1.0 } };
  let runeMat = null;
  if (runeMesh) {
    runeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b98a3c'),
      metalness: 0.85,
      roughness: 0.34,
      emissive: new THREE.Color('#ffb24a'),
      emissiveIntensity: 1.1,
      envMapIntensity: 1.2,
    });
    runeMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, runeUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec3 vRunePos;`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vRunePos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec3 vRunePos;
          uniform float uTime;
          uniform float uPower;`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          // runes breathe with a slow wave rising up the figure
          float wave = 0.5 + 0.5 * sin(uTime * 0.85 - vRunePos.y * 1.15 + vRunePos.x * 0.6);
          float shimmer = 0.82 + 0.18 * sin(uTime * 3.1 + vRunePos.y * 7.0 + vRunePos.z * 5.0);
          float halo = smoothstep(3.2, 4.2, vRunePos.y);
          totalEmissiveRadiance *= (0.55 + 0.75 * wave * shimmer) * uPower * mix(1.0, 1.45, halo);
        `);
    };
    runeMat.customProgramCacheKey = () => 'idol-runes';
    runeMesh.material = runeMat;
    runeMesh.castShadow = false;
    runeMesh.receiveShadow = false;
    runeMesh.frustumCulled = false;
    group.add(runeMesh);
  }

  // ---------------- Ember light + floating sparks ----------------
  const emberLight = new THREE.PointLight('#ff9a48', 9, 13, 2);
  emberLight.position.set(0, EMBER_MAIN.y + 0.1, EMBER_MAIN.z + 0.42);
  group.add(emberLight);

  const rimLight = new THREE.PointLight('#ffb060', 2.4, 6, 2);
  rimLight.position.set(0, 3.7, 1.3);
  group.add(rimLight);

  // drifting sparks rising from the bowl
  const SPARKS = 46;
  const sPos = new Float32Array(SPARKS * 3);
  const sSeed = new Float32Array(SPARKS * 3);
  let s = 12345;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < SPARKS; i++) {
    sSeed[i * 3] = rnd();
    sSeed[i * 3 + 1] = rnd();
    sSeed[i * 3 + 2] = rnd();
    sPos[i * 3] = EMBER_MAIN.x;
    sPos[i * 3 + 1] = EMBER_MAIN.y;
    sPos[i * 3 + 2] = EMBER_MAIN.z;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sparkGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3));
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uOrigin: { value: EMBER_MAIN.clone().add(new THREE.Vector3(0, 0.15, 0)) },
      uPower: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uOrigin;
      varying float vLife;
      void main() {
        float speed = 0.16 + aSeed.x * 0.16;
        float life = fract(uTime * speed + aSeed.y);
        float ang = aSeed.z * 6.2831 + life * (1.5 + aSeed.x * 2.0) + uTime * 0.3;
        float rad = 0.05 + life * (0.35 + aSeed.x * 0.5);
        vec3 p = uOrigin;
        p.x += cos(ang) * rad * 0.7 + sin(uTime * 0.9 + aSeed.y * 20.0) * 0.08 * life;
        p.z += sin(ang) * rad * 0.7;
        p.y += life * (1.1 + aSeed.x * 1.1) + sin(uTime * 1.7 + aSeed.z * 12.0) * 0.05;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        vLife = life;
        float sz = (0.035 + aSeed.z * 0.05) * (1.0 - life * 0.6);
        gl_PointSize = uPixelRatio * 900.0 * sz / max(1.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      varying float vLife;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.02, d);
        float fade = smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
        vec3 col = mix(vec3(3.2, 1.5, 0.35), vec3(1.4, 0.35, 0.08), vLife);
        gl_FragColor = vec4(col * a * fade * uPower, a * fade);
      }
    `,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.name = 'IdolSparks';
  group.add(sparks);

  // ---------------- Physical hitbox ----------------
  // Rasterised from the real stone / ember / rune geometry once, at load.
  group.updateMatrixWorld(true);
  const collision = buildHeightField([stoneMesh, emberMesh, runeMesh], { half: 2.75, cell: 0.035, below: HITBOX_REACH });

  // ---------------- Update ----------------
  let smoothedPrayer = 0;
  // awake: 0 = a cold, sleeping statue · 1 = the Kindly Watcher awake (normal)
  // — values a little above 1 (or below) are used for the cutscene's flare and dormancy.
  function update(dt, time, camera, prayer = 0, night = 0, awake = 1) {
    smoothedPrayer += (prayer - smoothedPrayer) * (1 - Math.exp(-1.6 * dt));
    const p = smoothedPrayer;
    const flicker = 1 + 0.09 * Math.sin(time * 7.3) + 0.06 * Math.sin(time * 12.1 + 1.3) + 0.04 * Math.sin(time * 3.1 + 0.4);
    const wake = Math.max(0, Math.min(1.7, awake));
    const runes = Math.min(1.25, Math.max(0.02, (wake - 0.15) / 0.85));
    emberUniforms.uTime.value = time;
    emberUniforms.uPower.value = (0.05 + 0.95 * wake * (0.82 + 0.28 * p)) * flicker * (1 + 0.22 * night);
    runeUniforms.uPower.value = (0.72 + 0.55 * p + 0.08 * Math.sin(time * 1.7) + 0.22 * night) * runes;
    if (runeMat) runeMat.emissiveIntensity = (0.9 + 0.75 * p + 0.45 * night) * runes;
    // the ember carries more of the scene once the sun is gone
    emberLight.intensity = (8.5 + 8.5 * p) * flicker * (1 + 0.5 * night) * Math.min(1.6, wake);
    rimLight.intensity = (2.2 + 2.4 * p) * flicker * (1 + 0.4 * night) * Math.min(1.5, wake);
    sparkMat.uniforms.uTime.value = time;
    sparkMat.uniforms.uPower.value = (0.6 + 0.5 * p) * (1 + 0.35 * night) * Math.max(0, Math.min(1.5, wake - 0.15));
    if (camera) sparkMat.uniforms.uPixelRatio.value = camera.userData.pixelRatio || 1;
  }

  return {
    group,
    update,
    collision,
    emberLight,
    emberPos: EMBER_MAIN.clone(),
    get prayer() { return smoothedPrayer; },
  };
}
