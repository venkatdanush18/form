// A real place behind the object. One photograph of everything around a point (an equirectangular panorama) is laid on a
// ground and a dome, so the floor lies under the object and moves with the camera. The same photograph lights the object.
import * as THREE from 'three';

/** turn: which way the picture faces. eye: how high the photographer's camera stood, in object sizes. reach: how far the walls or the sky are. */
export const PLACES = {
  snow: { file: '/docs/design/places/snow.jpg', turn: 150, homeTurn: 345, eye: 0.5, reach: 14, gloss: 0, tint: [1.0, 1.06, 1.12], blue: 0.3, soft: 0.8, homeSoft: 0.45, bright: 1.45, phi: 1.5, homeHigh: 1.1, homeLook: 2.1, light: 1.5, shadow: 0.55, sun: [0xfff1dc, 3.4] },
  lake: { file: '/docs/design/places/lake.jpg', turn: 0, eye: 0.5, reach: 14, gloss: 0.25, tint: [0.92, 1, 1.12], blue: 0.25, soft: 1.2, light: 1.1, sun: [0xffe2bd, 2.6] },
  hangar: { file: '/docs/design/places/hangar.jpg', turn: 50, homeTurn: 10, eye: 0.5, reach: 5, gloss: 0.5, tint: [0.92, 1, 1.12], blue: 0.8, soft: 1.3, homeSoft: 0.7, bright: 1.1, phi: 1.47, homeHigh: 1.2, homeLook: 2, light: 2.1, sun: [0xf1f6ff, 3.6] },
  moon: { file: '/docs/design/places/moon.jpg', turn: 160, homeTurn: 120, eye: 0.5, reach: 6, gloss: 0, tint: [0.92, 1, 1.14], blue: 0.75, soft: 0.9, homeSoft: 0.5, bright: 1.2, phi: 1.49, homeHigh: 1.2, homeLook: 2, light: 2.7, shadow: 0.6, sun: [0xf4f8ff, 4.6] },
  city: { file: '/docs/design/places/city.jpg', turn: 120, homeTurn: 120, eye: 0.5, reach: 14, gloss: 0.5, tint: [0.92, 1, 1.14], blue: 0.6, soft: 1, homeSoft: 0.5, bright: 1.3, phi: 1.5, homeHigh: 1.2, homeLook: 2, light: 1.7, sun: [0xe6efff, 2.8] },
  station: { file: '/docs/design/places/station.jpg', turn: 40, homeTurn: 0, eye: 0.5, reach: 6, gloss: 0.45, tint: [0.92, 1, 1.14], blue: 0.8, soft: 1.1, homeSoft: 0.6, bright: 1.05, phi: 1.48, homeHigh: 1.2, homeLook: 2, light: 2.1, sun: [0xf1f6ff, 3.6] },
  ballroom: { file: '/docs/design/places/ballroom.jpg', turn: 0, homeTurn: 0, eye: 0.5, reach: 5, gloss: 0.6, tint: [0.92, 1, 1.14], blue: 0.85, soft: 1.1, homeSoft: 0.6, bright: 1.05, phi: 1.47, homeHigh: 1.2, homeLook: 2, light: 1.4, sun: [0xf6f9ff, 2.8] },
  warehouse: { file: '/docs/design/places/warehouse.jpg', turn: 165, homeTurn: 125, eye: 0.5, reach: 6, gloss: 0.5, tint: [0.92, 1, 1.12], blue: 0.8, soft: 1.1, homeSoft: 0.5, bright: 0.82, phi: 1.48, homeHigh: 1.2, homeLook: 2, light: 1.8, sun: [0xf1f6ff, 3.2] },
  oldhangar: { file: '/docs/design/places/oldhangar.jpg', turn: 0, homeTurn: 0, eye: 0.5, reach: 6, gloss: 0.5, tint: [0.92, 1, 1.12], blue: 0.8, soft: 1.1, homeSoft: 0.5, bright: 1.15, phi: 1.48, homeHigh: 1.2, homeLook: 2, light: 1.5, sun: [0xf1f6ff, 2.8] },
  studio: { file: '/docs/design/places/studio.jpg', turn: 0, eye: 0.5, reach: 4, gloss: 0.45, tint: [0.82, 0.98, 1.28], blue: 0.6, soft: 1.6, light: 1.2, sun: [0xf2f7ff, 2.4] },
  hall: { file: '/docs/design/places/hall.jpg', turn: 100, homeTurn: 60, eye: 0.5, reach: 5, gloss: 0.55, tint: [0.94, 1, 1.1], blue: 0.8, soft: 1.3, homeSoft: 0.7, bright: 1.15, phi: 1.47, homeHigh: 1.2, homeLook: 2, light: 1.4, sun: [0xf6f9ff, 2.8] },
};

const SHOW = `
varying vec2 at; uniform sampler2D picture; uniform mat4 back, turned; uniform vec3 eye, centre, tint; uniform float high, reach, turn, blue, soft, wide, ready, bright, film;
vec3 look(vec3 d, float blur) {
  float a = atan(d.z, d.x) / 6.2831853 + .5 + turn; vec2 uv = vec2(a, asin(clamp(d.y, -1., 1.)) / 3.14159265 + .5);
  return textureLod(picture, uv, blur).rgb;
}
vec3 gather(vec3 d, float blur) { // a round, soft lens blur
  if (blur < .3) return look(d, 0.);
  vec3 side = normalize(cross(d, vec3(0., 1., .001))), up = cross(side, d), sum = vec3(0.); float all = 0., far = blur * 6.2831853 / wide * 1.5;
  float start = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * .6;
  for (int i = 0; i < 20; i++) { float k = sqrt((float(i) + .5) / 20.) * far, a = float(i) * 2.39996 + start; vec3 c = look(normalize(d + side * cos(a) * k + up * sin(a) * k), log2(max(1., blur * .55))); float w = 1. + dot(c, c) * 1.4; sum += c * w; all += w; }
  return sum / all;
}
void main() {
  vec4 v = back * vec4(at * 2. - 1., 1., 1.); vec3 d = normalize((turned * vec4(normalize(v.xyz / v.w), 0.)).xyz), from = eye - centre, lens = vec3(0., high, 0.);
  // The dome is round the photographer. The ground is flat.
  vec3 o = from - lens; float b = dot(o, d), c = dot(o, o) - reach * reach, dome = -b + sqrt(max(0., b * b - c)), ground = d.y < -.0001 ? -from.y / d.y : 1e9;
  float far = min(dome, ground); vec3 hit = from + d * far, way = normalize(hit - lens);
  float near = length(from), blur = soft * 7. * smoothstep(near * .9, near * 2.6, far);
  vec3 colour = pow(gather(way, blur), vec3(2.2)) * tint;
  float grey = dot(colour, vec3(.2126, .7152, .0722));
  // Film colour: dark places go deep blue and light places stay white.
  vec3 graded = mix(mix(vec3(.003, .022, .10), vec3(.075, .27, .72), smoothstep(0., .34, grey)), vec3(.94, .975, 1.03), smoothstep(.2, .82, grey));
  colour = mix(colour, graded, blue) * bright;
  if (film > 0.) {
    // Light spreads in the air, distance turns to blue haze, and the edges fall away into the dark.
    vec3 glow = vec3(0.); for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, k = .03 + .012 * float(i); vec3 e = normalize(way + vec3(cos(a) * k, sin(a) * k * 1.3, -cos(a) * k * way.x)); vec3 c = pow(look(e, 5.5), vec3(2.2)); glow += c * smoothstep(.35, .95, dot(c, vec3(.333))); }
    colour = mix(colour, colour * colour * (3. - 2. * colour), .55 * film);
    colour += vec3(.50, .72, 1.) * dot(glow, vec3(.333)) / 12. * .75 * film;
    float mist = (1. - exp(-max(0., far - near) / reach * .55)) * exp(-abs(way.y) * 5.);
    colour = mix(colour, vec3(.055, .15, .36), mist * .42 * film);
    vec2 edge = at - .5; colour *= mix(1., smoothstep(1.05, .25, length(edge * vec2(1., .85)) * 1.25), .7 * film);
    colour += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .006;
  }
  colour = pow(clamp(colour, 0., 1.), vec3(1. / 2.2));
  gl_FragColor = vec4(mix(vec3(.04, .16, .42), colour, ready), 1.);
}`;

export class Place {
  constructor(name, { renderer }) {
    this.about = { ...PLACES[name] };
    this.main = renderer;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'look-place';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the shader writes screen colours itself
    this.scene = new THREE.Scene();
    this.flat = new THREE.Camera();
    const uniform = (value) => ({ value });
    this.uniforms = { picture: uniform(null), back: uniform(new THREE.Matrix4()), turned: uniform(new THREE.Matrix4()), eye: uniform(new THREE.Vector3()), centre: uniform(new THREE.Vector3()), tint: uniform(new THREE.Vector3()), high: uniform(1), reach: uniform(10), turn: uniform(0), blue: uniform(0), soft: uniform(1), wide: uniform(4096), ready: uniform(0), bright: uniform(1), film: uniform(0) };
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SHOW, depthTest: false }));
    sheet.frustumCulled = false;
    this.scene.add(sheet);
    this.home = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.loaded = new THREE.TextureLoader().loadAsync(this.about.file).then((texture) => {
      Object.assign(texture, { wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
      this.uniforms.picture.value = texture;
      this.uniforms.wide.value = texture.image.width;
      this.uniforms.ready.value = 1;
      const small = document.createElement('canvas'); // a small copy is enough to light the object
      small.width = 1024; small.height = 512;
      const pen = small.getContext('2d', { willReadFrequently: true }), { tint, blue } = this.about;
      pen.drawImage(texture.image, 0, 0, 1024, 512);
      const dots = pen.getImageData(0, 0, 1024, 512), ramp = (low, high, x) => { const t = Math.min(1, Math.max(0, (x - low) / (high - low))); return t * t * (3 - 2 * t); };
      for (let i = 0; i < dots.data.length; i += 4) { // the light in the place has the same film colour
        const c = [0, 1, 2].map((k) => (dots.data[i + k] / 255) ** 2.2 * tint[k]), grey = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, one = ramp(0, 0.34, grey), two = ramp(0.2, 0.82, grey);
        [[0.003, 0.075, 0.94], [0.022, 0.27, 0.975], [0.10, 0.72, 1.03]].forEach(([dark, middle, light], k) => { const film = (dark + (middle - dark) * one) * (1 - two) + light * two, half = grey + (film - grey) * 0.45; dots.data[i + k] = 255 * Math.min(1, c[k] + (half - c[k]) * blue) ** (1 / 2.2); });
      }
      pen.putImageData(dots, 0, 0);
      this.around = Object.assign(new THREE.CanvasTexture(small), { mapping: THREE.EquirectangularReflectionMapping, colorSpace: THREE.SRGBColorSpace });
    });
  }

  render(camera, { width, height, centre, floor, size, open }) {
    const { renderer, uniforms: u, about } = this, pixels = Math.min(1.5, devicePixelRatio);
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
    renderer.render(this.scene, this.flat);
  }
}
