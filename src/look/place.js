// A real place behind the object. One photograph of everything around a point (an equirectangular panorama) is laid on a
// ground and a dome, so the floor lies under the object and moves with the camera. The same photograph lights the object.
import * as THREE from 'three';

/** Another place needs one 2:1 panorama in brand/places and one line here.
 *  turn: which way the picture faces. eye: how high the photographer's camera stood, in object sizes. reach: how far the walls or the sky are.
 *  light and dark: the same place by day and at night. gloss: how much the floor reflects. blue: how much film colour. soft: lens blur. light and sun: the light on the object. */
export const PLACES = {
  warehouse: { file: '/brand/places/warehouse.jpg', turn: 165, homeTurn: 125, eye: 0.5, reach: 6, phi: 1.48, homeHigh: 1.2, homeLook: 2, gloss: 0.5, soft: 1.1, homeSoft: 0.5,
    light: { tint: [0.95, 1.05, 1.1], blue: 0.78, bright: 1.38, film: 0.45, night: 0, lift: 0.75, air: [0.72, 0.84, 1], edge: 0, light: 1.3, shadow: 0.42, sun: [0xfff3e2, 3.3] },
    dark: { tint: [1, 1, 1.05], blue: 0.85, bright: 0.86, film: 1, night: 1, lift: 0.2, air: [0.03, 0.09, 0.26], edge: 0.8, light: 1.35, shadow: 0.6, sun: [0xeaf2ff, 3] } },
};

const SHOW = `
varying vec2 at; uniform sampler2D picture; uniform int many; uniform mat4 back, turned; uniform vec3 eye, centre, tint; uniform vec3 air; uniform float lit, size, night, rimmed, lift, high, reach, turn, blue, soft, wide, ready, bright, film; uniform vec4 sheet;
vec3 look(vec3 d, float blur) {
  float a = atan(d.z, d.x) / 6.2831853 + .5 + turn; vec2 uv = vec2(a, asin(clamp(d.y, -1., 1.)) / 3.14159265 + .5);
  return textureLod(picture, uv, blur).rgb;
}
vec3 gather(vec3 d, float blur) { // a round, soft lens blur
  if (blur < .3) return look(d, 0.);
  vec3 side = normalize(cross(d, vec3(0., 1., .001))), up = cross(side, d), sum = vec3(0.); float all = 0., far = blur * 6.2831853 / wide * 1.5;
  float start = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * .6;
  for (int i = 0; i < 20; i++) { if (i >= many) break; float k = sqrt((float(i) + .5) / float(many)) * far, a = float(i) * 2.39996 + start; vec3 c = look(normalize(d + side * cos(a) * k + up * sin(a) * k), log2(max(1., blur * .55))); float w = 1. + dot(c, c) * 1.4; sum += c * w; all += w; }
  return sum / all;
}
void main() {
  vec4 v = back * vec4(at * 2. - 1., 1., 1.); vec3 d = normalize((turned * vec4(normalize(v.xyz / v.w), 0.)).xyz), from = eye - centre, lens = vec3(0., high, 0.);
  // The dome is round the photographer. The ground is flat.
  vec3 o = from - lens; float b = dot(o, d), c = dot(o, o) - reach * reach, dome = -b + sqrt(max(0., b * b - c)), ground = d.y < -.0001 ? -from.y / d.y : 1e9;
  float far = min(dome, ground); vec3 hit = from + d * far, way = normalize(hit - lens);
  float near = length(from), blur = soft * 7. * smoothstep(near * .9, near * 2.6, far);
  vec3 colour = pow(gather(way, blur), vec3(2.2)) * tint;
  colour *= mix(1., smoothstep(.0, .75, dot(colour, vec3(.3333))) * .8 + .06, night); // at night only what the lamps reach is bright
  float grey = dot(colour, vec3(.2126, .7152, .0722));
  // Film colour: dark places go deep blue and light places stay white.
  vec3 graded = mix(mix(vec3(.003, .022, .10), vec3(.075, .27, .72), smoothstep(0., .34, grey)), vec3(.94, .975, 1.03), smoothstep(.2, .82, grey));
  colour = mix(colour, graded, blue) * bright;
  if (film > 0.) {
    // Light spreads in the air, distance turns to blue haze, and the edges fall away into the dark.
    vec3 glow = vec3(0.); for (int i = 0; i < 6; i++) { float a = float(i) * 2.39996, k = .035 + .024 * float(i); vec3 e = normalize(way + vec3(cos(a) * k, sin(a) * k * 1.3, -cos(a) * k * way.x)); vec3 c = pow(look(e, 5.5), vec3(2.2)); glow += c * smoothstep(.35, .95, dot(c, vec3(.333))); }
    colour = mix(colour, colour * colour * (3. - 2. * colour), .55 * film);
    colour += vec3(.50, .72, 1.) * dot(glow, vec3(.333)) / 6. * .75 * film;
    float mist = (1. - exp(-max(0., far - near) / reach * .55)) * exp(-abs(way.y) * 5.);
    colour = mix(colour, air, mist * mix(.7, .42, night) * film);
    vec2 edge = at - .5; colour *= mix(1., smoothstep(1.05, .25, length(edge * vec2(1., .85)) * 1.25), rimmed);
    colour += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .006;
  }
  colour = mix(colour, pow(max(colour, 0.), vec3(.62)) * vec3(.72, .95, 1.25), lift * (1. - smoothstep(.1, .8, dot(colour, vec3(.3333))))); // dull shade becomes clear blue light
  if (lit < 1.) {
    // The lamps go on one row after another, from the object to the walls. Until then one lamp hangs over the object.
    float away = min(length(hit.xz) / reach, .99) * 4., row = floor(away) + smoothstep(.55, 1., fract(away)), on = clamp(lit * 6.9 - 1.9 - row, 0., 1.), pool = exp(-dot(hit.xz, hit.xz) / (size * size * 1.1)) * step(d.y, 0.);
    on *= mix(.75 + .25 * step(.5, fract(lit * 23. + floor(away) * .37)), 1., on * on);
    colour *= mix(vec3(.045, .06, .095) + vec3(.46, .45, .43) * pool * (.35 + lit), vec3(1.), on);
  }
  if (sheet.a > 0.) { // a plain backdrop that curves up from the floor, with a soft pool of light under the object
    float away = length(hit.xz) / size, up = smoothstep(-.35, .5, way.y), pool = exp(-away * away * .28);
    vec3 plain = sheet.rgb * mix(.62 + .75 * pool, .55 + .55 * exp(-dot(at - vec2(.5, .62), at - vec2(.5, .62)) * 5.), up);
    plain += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .008 * (.05 + plain);
    colour = plain * (.12 + .88 * lit);
  }
  colour = pow(clamp(colour, 0., 1.), vec3(1. / 2.2));
  gl_FragColor = vec4(mix(vec3(.04, .16, .42), colour, ready), 1.);
}`;

export class Place {
  constructor(name, mode = 'light') {
    this.base = PLACES[name];
    this.about = { ...this.base, ...this.base[mode] };
    this.quality = 0;
    this.lit = 1; // how many lamps are on, from 0 to 1
    this.moved = -1e9;
    this.view = '';
    this.seen = '';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'look-place';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the shader writes screen colours itself
    this.scene = new THREE.Scene();
    this.flat = new THREE.Camera();
    const uniform = (value) => ({ value });
    this.uniforms = { picture: uniform(null), back: uniform(new THREE.Matrix4()), turned: uniform(new THREE.Matrix4()), eye: uniform(new THREE.Vector3()), centre: uniform(new THREE.Vector3()), tint: uniform(new THREE.Vector3()), high: uniform(1), reach: uniform(10), turn: uniform(0), blue: uniform(0), soft: uniform(1), wide: uniform(4096), ready: uniform(0), bright: uniform(1), film: uniform(0), many: uniform(20), air: uniform(new THREE.Vector3()), lit: uniform(1), size: uniform(1), night: uniform(0), rimmed: uniform(0), lift: uniform(0), sheet: uniform(new THREE.Vector4()) };
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SHOW, depthTest: false }));
    sheet.frustumCulled = false;
    this.scene.add(sheet);
    this.home = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.loaded = new THREE.TextureLoader().loadAsync(this.about.file).then((texture) => {
      Object.assign(texture, { wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
      this.uniforms.picture.value = texture;
      this.uniforms.wide.value = texture.image.width;
      this.uniforms.ready.value = 1;
      this.image = texture.image;
      this.lightFrom(texture.image);
    });
  }

  /** A small copy of the picture, with the film colour of the mode, lights the object. */
  lightFrom(image) {
    this.around?.dispose();
    const small = document.createElement('canvas'); // a small copy is enough to light the object
    small.width = 1024; small.height = 512;
    const pen = small.getContext('2d', { willReadFrequently: true }), { tint, blue } = this.about;
    pen.drawImage(image, 0, 0, 1024, 512);
    const dots = pen.getImageData(0, 0, 1024, 512), ramp = (low, high, x) => { const t = Math.min(1, Math.max(0, (x - low) / (high - low))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < dots.data.length; i += 4) { // the light in the place has the same film colour
      const c = [0, 1, 2].map((k) => (dots.data[i + k] / 255) ** 2.2 * tint[k]), grey = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, one = ramp(0, 0.34, grey), two = ramp(0.2, 0.82, grey);
      [[0.003, 0.075, 0.94], [0.022, 0.27, 0.975], [0.10, 0.72, 1.03]].forEach(([dark, middle, light], k) => { const film = (dark + (middle - dark) * one) * (1 - two) + light * two, half = grey + (film - grey) * 0.45; dots.data[i + k] = 255 * Math.min(1, c[k] + (half - c[k]) * blue) ** (1 / 2.2); });
    }
    // A blue room must not turn every object blue: over the whole picture its light is almost white, as a camera sees it.
    // Blue and warm places inside the picture stay, so metal still reflects the room.
    const sum = [0, 0, 0];
    for (let y = 0, i = 0; y < 512; y += 4) for (let x = 0; x < 1024; x += 4) { i = (y * 1024 + x) * 4; const share = Math.sin((y + 0.5) / 512 * Math.PI); for (let k = 0; k < 3; k++) sum[k] += (dots.data[i + k] / 255) ** 2.2 * share; }
    const even = sum[0] * 0.2126 + sum[1] * 0.7152 + sum[2] * 0.0722, gain = sum.map((value) => (even / Math.max(value, 1e-6)) ** 0.85);
    const tables = gain.map((by) => Uint8ClampedArray.from({ length: 256 }, (_, value) => 255 * Math.min(1, (value / 255) ** 2.2 * by) ** (1 / 2.2)));
    for (let i = 0; i < dots.data.length; i += 4) for (let k = 0; k < 3; k++) dots.data[i + k] = tables[k][dots.data[i + k]];
    pen.putImageData(dots, 0, 0);
    this.seen = '';
    this.around = Object.assign(new THREE.CanvasTexture(small), { mapping: THREE.EquirectangularReflectionMapping, colorSpace: THREE.SRGBColorSpace });
  }

  /** 'light' is the place by day, 'dark' is the place at night. chosen is the light from light.js. */
  setMode(mode, chosen = this.chosen) {
    this.chosen = chosen;
    this.about = { ...this.base, ...this.base[mode], ...chosen?.room };
    this.uniforms.sheet.value.set(...(chosen?.sheet || [0, 0, 0]), chosen?.sheet ? 1 : 0);
    this.seen = '';
    if (this.image) this.lightFrom(this.image);
  }

  /** Draws only when the camera, the size or the place changed. force is for a copy of the picture. */
  render(camera, { width, height, centre, floor, size, open }, force = false) {
    const { renderer, uniforms: u, about } = this, now = performance.now();
    // While the camera moves, the soft background is drawn in less detail. It turns sharp when the camera rests.
    const moving = !force && now - this.moved < 180, pixels = Math.min(moving ? [0.9, 0.75, 0.6, 0.5][this.quality] : [1.5, 1.3, 1, 0.8][this.quality], devicePixelRatio);
    if (this.canvas.width !== Math.round(width * pixels) || this.canvas.height !== Math.round(height * pixels)) { renderer.setPixelRatio(pixels); renderer.setSize(width, height, false); }
    let from = camera;
    if (!open) {
      from = this.home;
      from.aspect = width / height;
      from.position.set(0, about.homeHigh ?? 1.5, 8);
      from.lookAt(0, about.homeLook ?? 1.9, 0);
      from.updateProjectionMatrix();
      from.updateMatrixWorld();
    }
    const scale = open ? size : 3.4;
    u.back.value.copy(from.projectionMatrixInverse);
    u.turned.value.copy(from.matrixWorld);
    u.eye.value.setFromMatrixPosition(from.matrixWorld);
    if (open) u.centre.value.set(centre.x, floor, centre.z); else u.centre.value.set(0, 0, 0);
    u.high.value = about.eye * scale; u.reach.value = about.reach * scale; u.turn.value = (open ? about.turn : about.homeTurn ?? about.turn) / 360;
    u.tint.value.fromArray(about.tint); u.blue.value = about.blue; u.soft.value = open ? about.soft : about.homeSoft ?? about.soft; u.bright.value = about.bright ?? 1; u.film.value = about.film ?? 1;
    u.lit.value = this.lit; u.size.value = scale;
    u.air.value.fromArray(about.air); u.night.value = about.night; u.rimmed.value = about.edge; u.lift.value = about.lift;
    // From far away the walls move back, so that the camera never leaves the place.
    u.reach.value = Math.max(u.reach.value, u.eye.value.distanceTo(u.centre.value) * 1.15);
    const view = [u.high.value, ...u.back.value.elements, ...u.turned.value.elements, ...u.centre.value].map((n) => n.toFixed(4)).join();
    if (view !== this.view) { this.view = view; this.moved = now; }
    u.many.value = moving ? 9 : 20;
    const seen = `${view},${this.canvas.width},${this.canvas.height},${u.ready.value},${this.lit.toFixed(3)},${moving}`;
    if (seen === this.seen && !force) return;
    this.seen = seen;
    renderer.render(this.scene, this.flat);
  }
}
