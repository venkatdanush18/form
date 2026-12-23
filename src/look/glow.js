// The glow round the hologram. The finished picture is copied, not drawn again, so a large object costs no more than
// a small one. The copy is made smaller and softer in steps, and the steps are added back as light: white close to
// the bright edges, blue further out. It only uses the picture, so it works for any object.
import * as THREE from 'three';

const STEPS = 6;
const VERTEX = 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// The first step keeps the hologram's side of the picture only, and counts the white edges most.
const TAKE = `uniform sampler2D picture; uniform vec2 pixel; uniform float line; varying vec2 at;
vec3 take(vec2 p) { vec3 c = texture2D(picture, p).rgb * step(line, p.x); float white = smoothstep(.45, .95, c.r); return c * (.15 + 1.25 * white); }
void main() { gl_FragColor = vec4((take(at + pixel) + take(at - pixel) + take(at + vec2(pixel.x, -pixel.y)) + take(at + vec2(-pixel.x, pixel.y))) * .25, 1.); }`;
export const SHRINK = `uniform sampler2D picture; uniform vec2 pixel; varying vec2 at;
void main() { vec2 a = pixel, b = vec2(pixel.x, -pixel.y); gl_FragColor = vec4((texture2D(picture, at).rgb * 4. + texture2D(picture, at + a).rgb + texture2D(picture, at - a).rgb + texture2D(picture, at + b).rgb + texture2D(picture, at - b).rgb) / 8., 1.); }`;
export const GROW = `uniform sampler2D picture; uniform vec2 pixel; uniform vec3 tint; varying vec2 at;
void main() { vec2 d = pixel; vec3 c = texture2D(picture, at).rgb * 4.;
  c += (texture2D(picture, at + vec2(d.x, 0.)).rgb + texture2D(picture, at - vec2(d.x, 0.)).rgb + texture2D(picture, at + vec2(0., d.y)).rgb + texture2D(picture, at - vec2(0., d.y)).rgb) * 2.;
  c += texture2D(picture, at + d).rgb + texture2D(picture, at - d).rgb + texture2D(picture, at + vec2(d.x, -d.y)).rgb + texture2D(picture, at + vec2(-d.x, d.y)).rgb;
  gl_FragColor = vec4(c / 16. * tint, 1.); }`;
// Added like light on light, so what is bright already keeps its detail. A little noise stops rings in the dark.
const ADD = `uniform sampler2D picture; uniform float strength; varying vec2 at;
void main() { vec3 c = texture2D(picture, at).rgb * strength; c += (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5) / 200.; gl_FragColor = vec4(1. - exp(-max(c, 0.)), 0.); }`;

export class Glow {
  constructor(renderer) {
    this.renderer = renderer;
    this.size = new THREE.Vector2();
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.sheet.frustumCulled = false;
    this.scene.add(this.sheet);
    this.uniforms = { picture: { value: null }, pixel: { value: new THREE.Vector2() }, line: { value: 0 }, tint: { value: new THREE.Color() }, strength: { value: 1 } };
    const step = (fragmentShader, blend) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false, transparent: Boolean(blend), blending: THREE.NoBlending, ...blend });
    const light = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, premultipliedAlpha: true };
    this.steps = { take: step(TAKE), shrink: step(SHRINK), grow: step(GROW, light), add: step(ADD, { ...light, blendSrc: THREE.OneMinusDstColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }) };
    this.small = [];
  }

  fit() {
    const { x, y } = this.renderer.getDrawingBufferSize(this.size);
    if (this.copy?.image.width === x && this.copy.image.height === y) return;
    this.dispose();
    this.copy = new THREE.FramebufferTexture(x, y);
    this.copy.minFilter = this.copy.magFilter = THREE.LinearFilter;
    // The first step is about 480 lines high on every screen, so the glow is as wide and costs the same everywhere.
    let high = Math.min(480, y >> 1), wide = Math.max(1, Math.round(high * x / y));
    for (let i = 0; i < STEPS; i++) {
      this.small.push(new THREE.WebGLRenderTarget(wide, Math.max(1, high), { type: THREE.HalfFloatType, depthBuffer: false }));
      wide = Math.max(1, wide >> 1); high = Math.max(1, high >> 1);
    }
  }

  run(step, from, target) {
    const { picture, pixel } = this.uniforms;
    picture.value = from.texture ?? from;
    if (step === 'take') pixel.value.set(0.5 / target.width, 0.5 / target.height);
    else pixel.value.set(1 / (from.width ?? 1), 1 / (from.height ?? 1));
    this.sheet.material = this.steps[step];
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /** Call this right after the hologram is on the canvas. line is where it starts, from 0 to 1. */
  render(line, strength = 1) {
    this.fit();
    const { renderer, small, uniforms } = this, clear = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate;
    renderer.copyFramebufferToTexture(this.copy);
    renderer.shadowMap.autoUpdate = renderer.autoClear = false;
    try {
      uniforms.line.value = line;
      this.run('take', this.copy, small[0]);
      for (let i = 1; i < STEPS; i++) this.run('shrink', small[i - 1], small[i]);
      for (let i = STEPS - 1; i > 0; i--) { // the widest light is the bluest
        const far = i / (STEPS - 1);
        uniforms.tint.value.setRGB(0.78 - 0.5 * far, 0.92 - 0.24 * far, 1.06);
        this.run('grow', small[i], small[i - 1]);
      }
      uniforms.strength.value = strength;
      this.run('add', small[0], null);
    } finally {
      renderer.setRenderTarget(null);
      renderer.autoClear = clear;
      renderer.shadowMap.autoUpdate = shadows;
    }
  }

  dispose() {
    this.copy?.dispose();
    for (const item of this.small) item.dispose();
    this.copy = null;
    this.small = [];
  }
}
