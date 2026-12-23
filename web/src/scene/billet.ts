// The block: one layer for each agreed debt, thick in proportion to the amount. Cutting it leaves a
// waist whose cross-section is to the block's as what moves is to what was owed.
import * as THREE from "three";
import { studio } from "./studio.ts";

const LAYERS = ["#1f3fe0", "#ff5a1c", "#ffd9e6", "#0d5c46", "#ff9fc0", "#ffc52e"];
const HEIGHT = 6.4;
const TURN = -0.5;

export type Billet = { cut(progress: number): void; dispose(): void };
type Options = { debts: readonly number[]; moved: number; font: string; fine: boolean; onRest: () => void };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How far the block's squared-off outline is from its middle, in a given direction. */
const corner = (t: number) => (Math.abs(Math.cos(t)) ** 26 + Math.abs(Math.sin(t)) ** 26) ** (-1 / 26);
const random = (seed: number) => () => {
  seed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  seed ^= seed + Math.imul(seed ^ (seed >>> 7), 61 | seed);
  return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296;
};

function lettering(text: string, ink: string, size: number, font: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d")!;
  c.fillStyle = ink;
  c.font = `800 ${size}px ${font}`;
  c.letterSpacing = "-8px";
  c.textAlign = "center";
  c.textBaseline = "middle";
  // Long amounts shrink to fit the face they are printed on.
  const room = 860 / c.measureText(text).width;
  if (room < 1) c.font = `800 ${Math.floor(size * room)}px ${font}`;
  c.fillText(text, 512, 262);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

function layered(stops: number[], owed: THREE.Texture, moved: THREE.Texture, curl: boolean) {
  const material = new THREE.MeshPhysicalMaterial({ roughness: 0.64, clearcoat: 0.06, clearcoatRoughness: 0.5, side: curl ? THREE.DoubleSide : THREE.FrontSide });
  material.defines = { ...material.defines, ...(curl ? { CURL: "" } : {}) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      layers: { value: LAYERS.map((c) => new THREE.Color(c)) },
      stops: { value: stops },
      owedText: { value: owed },
      movedText: { value: moved },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n#ifdef CURL\nattribute vec3 grain;\n#endif\nvarying vec3 vG;")
      .replace("#include <morphtarget_vertex>", `#include <morphtarget_vertex>
        #ifdef CURL
          vG = grain;
        #else
          vG = vec3(clamp((1. - transformed.z) / 2., .0005, .9995), transformed.y, transformed.x);
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vG; uniform vec3 layers[6]; uniform float stops[6]; uniform sampler2D owedText; uniform sampler2D movedText;
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wood(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
        vec3 letter(vec3 c, sampler2D t, vec2 uv){ if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return c; vec4 s = texture2D(t, uv); return mix(c, s.rgb, s.a); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        #ifdef CURL
          float q = fract(vG.x);
        #else
          float q = clamp(vG.x, 0., 1.);
        #endif
        float w = fwidth(vG.x) * .8 + .001; vec3 c = layers[0];
        for (int i = 0; i < 5; i++) c = mix(c, layers[i + 1], smoothstep(stops[i] - w, stops[i] + w, q));
        c *= .87 + .2 * (wood(vec2(vG.y * 2.2, vG.x * 70. + vG.z * 9.)) * .6 + wood(vec2(vG.y * 9., vG.x * 210. + vG.z * 30.)) * .4);
        #ifndef CURL
          if (vG.x < .03) c = letter(c, owedText, vec2((vG.z + .93) / 1.86, (vG.y - .36) / .93));
          else if (vG.x > .2 && vG.x < .47) c = letter(c, movedText, vec2((vG.z + .61) / 1.36, (vG.y - 3.) / .68));
        #endif
        diffuseColor.rgb = c;`);
  };
  return material;
}

/** The raw block, with the cut block as a morph target. */
function block(share: number, fine: boolean) {
  const around = fine ? 480 : 300;
  const up = fine ? 560 : 340;
  const next = random(11);
  const strokes = Array.from({ length: 620 }, () => [next() * Math.PI * 2, next() * (HEIGHT + 1) - 0.5, 0.75 + next() * 0.6] as const);
  const shelves = new Map<number, (typeof strokes)[number][]>();
  for (const s of strokes) {
    const shelf = Math.floor((s[1] + 1) * 4);
    for (let d = -2; d <= 2; d++) shelves.set(shelf + d, [...(shelves.get(shelf + d) ?? []), s]);
  }
  const target = 4 * share;
  // The waist is a rounded bar, wider than it is deep, so the figure on its face is readable.
  const wide = 0.7;
  const deep = wide / 2.3;
  const raw = new Float32Array((around + 1) * (up + 1) * 3);
  const cut = new Float32Array(raw.length);
  const index: number[] = [];
  for (let j = 0; j <= up; j++) {
    const y = (j / up) * HEIGHT;
    const near = shelves.get(Math.floor((y + 1) * 4)) ?? [];
    const line: [number, number][] = [];
    for (let i = 0; i <= around; i++) {
      const t = (i / around) * Math.PI * 2;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      const square = corner(t);
      const low = 1.95 + 0.2 * Math.sin(t * 2 + 0.6) + 0.12 * Math.sin(t * 5);
      const high = HEIGHT - 1.35 + 0.22 * Math.sin(t * 2 + 2.2) + 0.1 * Math.sin(t * 5 + 1);
      const depth = smooth(low, low + 0.7, y) * (1 - smooth(high - 0.7, high, y));
      let r = square + (((Math.abs(cos) / wide) ** 3 + (Math.abs(sin) / deep) ** 3) ** (-1 / 3) - square) * depth;
      const touched = smooth(low - 0.05, low + 0.1, y) * (1 - smooth(high - 0.1, high + 0.05, y));
      if (touched > 0) {
        let nearest = 9;
        for (const [st, sy, size] of near) {
          let dt = Math.abs(t - st);
          if (dt > Math.PI) dt = 2 * Math.PI - dt;
          nearest = Math.min(nearest, Math.hypot(dt * Math.max(r, 0.3) * 1.15, (y - sy) * 0.52) / size);
        }
        r *= 1 - touched * 0.052 * (1 - Math.min(1, (nearest / 0.2) ** 2));
      }
      const o = (j * (around + 1) + i) * 3;
      raw.set([cos * square, y, sin * square], o);
      line.push([cos * r, sin * r]);
      if (i < around && j < up) {
        const a = j * (around + 1) + i;
        const b = a + around + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    // Knife marks take a little extra off, so bring the finished waist back to exactly its share.
    let area = 0;
    for (let i = 0; i < around; i++) area += line[i]![0] * line[i + 1]![1] - line[i + 1]![0] * line[i]![1];
    const waist = smooth(2.2, 3, y) * (1 - smooth(4, 4.7, y));
    const scale = 1 + (Math.sqrt(target / (Math.abs(area) / 2)) - 1) * waist;
    line.forEach(([x, z], i) => cut.set([x * scale, y, z * scale], (j * (around + 1) + i) * 3));
  }
  const shape = (positions: Float32Array) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  const geometry = shape(raw);
  const finished = shape(cut);
  geometry.morphAttributes.position = [finished.getAttribute("position") as THREE.BufferAttribute];
  geometry.morphAttributes.normal = [finished.getAttribute("normal") as THREE.BufferAttribute];
  return geometry;
}

function curl(seed: number) {
  const next = random(seed);
  const along = 260;
  const across = 10;
  const turns = 1.6 + next() * 1.5;
  const width = 0.2 + next() * 0.2;
  const start = 0.07 + next() * 0.05;
  const growth = 0.022 + next() * 0.022;
  const drift = 0.1 + next() * 0.5;
  const layer = next() * 5 + 0.5;
  const positions: number[] = [];
  const grain: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++) {
    const t = (i / along) * turns * Math.PI * 2;
    const taper = width * Math.min(1, 0.25 + 3 * Math.min(i / along, 1 - i / along));
    for (let j = 0; j <= across; j++) {
      const v = (j / across - 0.5) * taper;
      const r = start + growth * t + 0.006 * Math.sin(j * 1.3 + i * 0.12);
      positions.push(Math.cos(t) * r, Math.sin(t) * r, v + drift * t * 0.16);
      grain.push(layer + v * 1.1, t * 0.3, v);
      if (i < along && j < across) {
        const a = i * (across + 1) + j;
        const b = a + across + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("grain", new THREE.Float32BufferAttribute(grain, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

export function mountBillet(canvas: HTMLCanvasElement, { debts, moved, font, fine, onRest }: Options): Billet {
  const total = debts.reduce((a, b) => a + b, 0);
  let run = 0;
  const stops = debts.map((d) => (run += d / total));
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  const owedText = lettering(money(total), "#fff6ee", 270, font);
  const movedText = lettering(money(moved), "#10231d", 330, font);

  const set = studio(canvas, onRest);
  set.camera.position.set(0.35, 8.3, 18.6);
  set.camera.lookAt(0.35, 2.86, 0);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: "#0b3026", opacity: 0.36 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  set.scene.add(floor);

  const material = layered(stops, owedText, movedText, false);
  const body = new THREE.Mesh(block(moved / total, fine), material);
  body.rotation.y = TURN;
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  const rim = Array.from({ length: 480 }, (_, i) => {
    const t = (i / 480) * Math.PI * 2;
    const r = corner(t);
    return new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r);
  });
  const lid = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(rim)).rotateX(-Math.PI / 2).translate(0, HEIGHT, 0), material);
  lid.receiveShadow = true;
  body.add(lid);
  set.scene.add(body);

  const curlMaterial = layered(stops, owedText, movedText, true);
  const curls = ([[1.75, 0.95, 0.35], [-1.85, 0.6, 0.55], [2.3, -0.1, 0.2], [1.25, 1.95, 0.7], [-0.9, 2, 0.45]] as const).map(([x, z, when], i) => {
    const mesh = new THREE.Mesh(curl(20 + i * 7), curlMaterial);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = i * 1.35 + 0.4;
    mesh.castShadow = mesh.receiveShadow = true;
    set.scene.add(mesh);
    return { mesh, when, lift: -mesh.geometry.boundingBox!.min.y + 0.005 };
  });

  return {
    cut(progress) {
      body.morphTargetInfluences![0] = progress;
      for (const { mesh, when, lift } of curls) {
        const size = smooth(when, when + 0.25, progress);
        mesh.visible = size > 0.01;
        mesh.scale.setScalar(Math.max(size, 0.01));
        mesh.position.y = lift * size + (1 - size) * 1.4;
      }
      set.redraw();
    },
    dispose() {
      set.dispose();
      owedText.dispose();
      movedText.dispose();
      material.dispose();
      curlMaterial.dispose();
    },
  };
}
