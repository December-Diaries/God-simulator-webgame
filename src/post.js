// Post-processing chain: MSAA HDR render -> soft bloom -> ACES + sRGB output
// -> painterly finishing pass (tilt-shift blur, grade, vignette, grain).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FinishShader = {
  name: 'DioramaFinish',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uFocusY: { value: 0.55 },
    uFocusBand: { value: 0.25 },
    uBlur: { value: 1.0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.022 },
    uSat: { value: 1.06 },
    uContrast: { value: 1.045 },
    uPrayer: { value: 0.0 },
    uNight: { value: 0.0 },
    uRain: { value: 0.0 },
    uFlash: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusBand;
    uniform float uBlur;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSat;
    uniform float uContrast;
    uniform float uPrayer;
    uniform float uNight;
    uniform float uRain;
    uniform float uFlash;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 uv = vUv;

      // ---- tilt-shift: blur everything outside a soft horizontal focus band ----
      float dy = abs(uv.y - uFocusY);
      // mild horizontal shaping: centre is sharp, outer edges soften a touch
      float dx = abs(uv.x - 0.5) * 0.55;
      float k = smoothstep(uFocusBand * 0.55, uFocusBand * 2.15, dy + dx * 0.22);
      k = k * k * (3.0 - 2.0 * k);
      float radius = k * uBlur * 0.0048; // in uv units (vertical)
      radius *= (uResolution.y / 900.0);

      vec3 col = texture2D(tDiffuse, uv).rgb;
      if (radius > 0.0002) {
        vec3 acc = col * 0.2;
        // 12-tap golden-angle disc for a smooth, painterly bokeh
        for (int i = 0; i < 12; i++) {
          float fi = float(i);
          float a = fi * 2.39996323 + 0.5;
          float r = sqrt((fi + 0.5) / 12.0) * radius;
          vec2 off = vec2(cos(a) / aspect, sin(a)) * r;
          acc += texture2D(tDiffuse, uv + off).rgb;
        }
        col = acc / 13.0;
      }

      // ---- warm/cool split toning ----
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 warm = vec3(1.045, 0.985, 0.915);
      vec3 cool = vec3(0.935, 0.975, 1.075);
      col *= mix(cool, warm, smoothstep(0.12, 0.82, luma));
      // prayer: sunlight turns a shade more golden while the faithful gather
      col *= mix(vec3(1.0), vec3(1.05, 1.005, 0.93), uPrayer);
      // night: gently cool and deepen the grade
      col *= mix(vec3(1.0), vec3(0.93, 0.975, 1.075), uNight);
      // rain: pull a little colour out and cool the light, like a wet afternoon
      float lr = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, mix(vec3(lr), col, 0.86) * vec3(0.965, 0.99, 1.03), uRain * 0.55);

      // gentle S-curve contrast
      col = (col - 0.5) * uContrast + 0.5;
      // saturation
      luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSat);
      // lift the blacks a hair so shadows stay milky and soft
      col = col * 0.975 + 0.025;
      // lightning: a brief cool-white wash over the whole frame
      col += vec3(0.60, 0.68, 0.88) * uFlash * 0.045;
      // clamp overshoot softly
      col = clamp(col, 0.0, 1.0);
      col = col * col * (3.0 - 2.0 * col) * 0.10 + col * 0.90;

      // ---- soft bloom veil from prayer (surface glow) ----
      if (uPrayer > 0.001) {
        vec2 c = (uv - vec2(0.5, 0.56)) * vec2(aspect, 1.0);
        float glow = exp(-dot(c, c) * 5.5);
        col += vec3(1.0, 0.76, 0.42) * glow * uPrayer * 0.055;
      }

      // ---- vignette ----
      vec2 vc = (uv - 0.5) * vec2(1.0, 0.92);
      float vig = smoothstep(0.86, 0.24, length(vc));
      float vigAmt = uVignette * (1.0 + 0.35 * uNight);
      col *= mix(1.0 - vigAmt, 1.0, vig);
      // warm the vignette edges slightly by day, cool them by night
      vec3 edgeTint = mix(vec3(1.02, 0.97, 0.92), vec3(0.94, 0.97, 1.06), uNight);
      col *= mix(vec3(1.0), edgeTint, (1.0 - vig) * 0.6);

      // ---- film grain (animated, luminance-weighted) ----
      float g = hash12(uv * uResolution + vec2(fract(uTime * 13.7) * 91.0, fract(uTime * 7.3) * 57.0)) - 0.5;
      col += g * uGrain * (1.0 - luma * 0.55);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createPost(renderer, scene, camera, opts = {}) {
  const size = renderer.getSize(new THREE.Vector2());
  const dpr = renderer.getPixelRatio();
  const w = Math.max(2, Math.floor(size.x * dpr));
  const h = Math.max(2, Math.floor(size.y * dpr));

  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: opts.samples ?? 4,
    depthBuffer: true,
  });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(1);
  composer.setSize(w, h);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), opts.bloomStrength ?? 0.17, 0.6, 1.02);
  composer.addPass(bloom);

  const output = new OutputPass();
  composer.addPass(output);

  const finish = new ShaderPass(FinishShader);
  finish.uniforms.uResolution.value.set(w, h);
  composer.addPass(finish);

  const post = {
    composer, bloom, finish, renderPass, output,
    enabled: true,
    setSize(cssW, cssH, pixelRatio) {
      const pw = Math.max(2, Math.floor(cssW * pixelRatio));
      const ph = Math.max(2, Math.floor(cssH * pixelRatio));
      composer.setSize(pw, ph);
      bloom.setSize(pw, ph);
      finish.uniforms.uResolution.value.set(pw, ph);
    },
    render(dt, time, prayer = 0, night = 0, fx = null) {
      const rain = fx ? fx.rain || 0 : 0;
      const beam = fx ? fx.beam || 0 : 0;
      const flash = fx ? fx.flash || 0 : 0;
      finish.uniforms.uTime.value = time;
      finish.uniforms.uPrayer.value = prayer;
      finish.uniforms.uNight.value = night;
      finish.uniforms.uRain.value = rain;
      finish.uniforms.uFlash.value = flash;
      // subtle breathing of bloom with prayer; embers glow wider at night, a sunbeam or bolt glares
      bloom.strength = (opts.bloomStrength ?? 0.17) + prayer * 0.1 + night * 0.055 + rain * 0.015 + beam * 0.075 + flash * 0.12;
      if (post.enabled) composer.render(dt);
      else renderer.render(scene, camera);
    },
  };
  return post;
}
