// A small photo studio. Every pass lights the scene from a new direction and the passes are
// averaged, which gives soft shadows and contact shading, then the picture rests and costs nothing.
import * as THREE from "three";

const PASSES = 160;
const vertexShader = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }";

const halton = (i: number, base: number) => {
  let f = 1;
  let x = 0;
  for (; i > 0; i = Math.floor(i / base)) x += (f /= base) * (i % base);
  return x;
};

export function studio(canvas: HTMLCanvasElement, onRest: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setClearColor(0, 0);
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const room = new THREE.Scene();
  room.background = new THREE.Color(0.32, 0.33, 0.36);
  const panel = (at: [number, number, number], w: number, h: number, power: number, color: string) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel([0, 9, 0], 9, 5, 6, "#ffffff");
  panel([-9, 3, 4], 3, 9, 5, "#eef4ff");
  panel([9, 4, 2], 4, 8, 7, "#ffe9d2");
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.02).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const light = (color: string, power: number, map: number) => {
    const l = new THREE.DirectionalLight(color, power);
    l.castShadow = true;
    l.shadow.mapSize.set(map, map);
    Object.assign(l.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 });
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.02;
    scene.add(l);
    return l;
  };
  const sun = light("#fff2e0", 2.5, 2048);
  const sky = light("#dfe9ff", 1.25, 1024);
  // Blurred so that the few passes there is time for while the block moves still read as one soft shadow.
  sun.shadow.radius = 4;
  sky.shadow.radius = 14;

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const flat = new THREE.Scene().add(quad);
  const flatCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const average = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, weight: { value: 1 } },
    vertexShader,
    fragmentShader: "varying vec2 v; uniform sampler2D map; uniform float weight; void main(){ gl_FragColor = texture2D(map, v) * weight; }",
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusConstantAlphaFactor,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const print = new THREE.ShaderMaterial({
    uniforms: { map: { value: null } },
    vertexShader,
    fragmentShader: `varying vec2 v; uniform sampler2D map;
      vec3 shoulder(vec3 x){ vec3 k = max(vec3(0.), x - .72); return mix(x, .72 + .28 * (1. - exp(-k / .28)), step(.72, x)); }
      void main(){ vec4 c = texture2D(map, v); vec3 rgb = shoulder(c.rgb / max(c.a, 1e-4));
        rgb = mix(12.92 * rgb, 1.055 * pow(max(rgb, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, rgb)); gl_FragColor = vec4(rgb * c.a, c.a); }`,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });

  let shot: THREE.WebGLRenderTarget | undefined;
  let sheet: THREE.WebGLRenderTarget | undefined;
  let pass = 0;
  let raf = 0;
  let gone = false;

  function expose() {
    const i = ++pass;
    const angle = 2 * Math.PI * halton(i, 2);
    const v = halton(i, 3);
    const spread = Math.sqrt(v);
    sun.position.set(-9 + (halton(i, 5) - 0.5) * 6, 13 + (halton(i, 7) - 0.5) * 6, 11 + (halton(i, 11) - 0.5) * 6);
    sky.position.set(Math.cos(angle) * spread * 18, (Math.sqrt(1 - v) + 0.04) * 18, Math.sin(angle) * spread * 18);
    renderer.setRenderTarget(shot!);
    const { width, height } = shot!;
    camera.setViewOffset(width, height, halton(i, 2) - 0.5, halton(i, 3) - 0.5, width, height);
    renderer.clear();
    renderer.render(scene, camera);
    average.uniforms.map!.value = shot!.texture;
    average.uniforms.weight!.value = 1 / i;
    average.blendAlpha = 1 / i;
    quad.material = average as never;
    renderer.setRenderTarget(sheet!);
    if (i === 1) renderer.clear();
    renderer.render(flat, flatCamera);
  }

  // Twice the passes where the machine keeps up, half where it does not.
  let perFrame = 5;
  let last = 0;
  let pace = 16;
  function tick(now: number) {
    raf = 0;
    if (now - last < 200) pace += (now - last - pace) * 0.1;
    last = now;
    perFrame = pace < 19 ? 10 : pace < 30 ? 5 : 3;
    if (gone || !shot) return;
    for (let k = 0; k < perFrame && pass < PASSES; k++) expose();
    print.uniforms.map!.value = sheet!.texture;
    quad.material = print as never;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(flat, flatCamera);
    if (pass < PASSES) raf = requestAnimationFrame(tick);
    else onRest();
  }
  /** Something moved: throw the average away and start again. */
  function redraw() {
    pass = 0;
    raf ||= requestAnimationFrame(tick);
  }

  const observer = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    shot?.dispose();
    sheet?.dispose();
    shot = new THREE.WebGLRenderTarget(w * ratio, h * ratio, { type: THREE.HalfFloatType, samples: 4 });
    sheet = new THREE.WebGLRenderTarget(w * ratio, h * ratio, { type: THREE.FloatType, depthBuffer: false });
    redraw();
  });
  observer.observe(canvas);

  return {
    scene,
    camera,
    redraw,
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      shot?.dispose();
      sheet?.dispose();
      renderer.dispose();
    },
  };
}
