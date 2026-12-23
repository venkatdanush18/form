// The film look for Real. The scene is drawn into a picture with its depth, then four small steps finish it:
// soft shade where surfaces meet (which also seats the object on the floor), blur away from the focus, a little
// glow round bright highlights, and film colour. It only uses depth and colour, so it works for any object.
import * as THREE from 'three';

const VERTEX = 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = `
uniform sampler2D depth; uniform vec2 lens; uniform mat4 back; varying vec2 at;
float farness(vec2 p) { float d = texture2D(depth, p).r; return lens.x * lens.y / (lens.y - d * (lens.y - lens.x)); }
// Depth is read at the middle of its own pixel. Anything else draws faint stripes on flat floors.
vec3 place(vec2 p) { vec2 whole = vec2(textureSize(depth, 0)); p = (floor(p * whole) + .5) / whole; float d = texture2D(depth, p).r; vec4 v = back * vec4(vec3(p, d) * 2. - 1., 1.); return v.xyz / v.w; }
`;
const SHADE = `${DEPTH}
uniform vec2 pixel; uniform float reach, scale;
void main() {
  if (texture2D(depth, at).r >= 1.) { gl_FragColor = vec4(1.); return; }
  vec3 here = place(at), r = place(at + vec2(pixel.x, 0.)) - here, l = here - place(at - vec2(pixel.x, 0.)), u = place(at + vec2(0., pixel.y)) - here, d = here - place(at - vec2(0., pixel.y));
  vec3 facing = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float turn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) * 6.2831853, sum = 0.;
  float wide = min(reach * scale / -here.z, .14);
  for (int i = 0; i < 8; i++) {
    float part = (float(i) + .5) / 8., angle = turn + float(i) * 2.3999632;
    vec2 p = at + vec2(cos(angle) * pixel.x / pixel.y, sin(angle)) * wide * part;
    vec3 v = place(p) - here; float far = dot(v, v);
    sum += max(0., dot(v, facing) - .012 * reach) / (far + .02 * reach * reach) * reach * smoothstep(reach * reach * 1.6, 0., far);
  }
  gl_FragColor = vec4(clamp(1. - sum * .285, 0., 1.));
}`;
const SMOOTH = `${DEPTH}
uniform sampler2D shade; uniform vec2 pixel; uniform float reach;
void main() {
  float middle = farness(at), sum = 0., weight = 0.;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec2 p = at + (vec2(x, y) - 1.5) * pixel; float w = max(.001, 1. - abs(farness(p) - middle) / (reach * .35)); sum += texture2D(shade, p).r * w; weight += w; }
  gl_FragColor = vec4(sum / weight);
}`;
// How far out of focus a place is. Most of the object stays sharp; its far end and the floor behind go soft.
const FOCUS = 'uniform vec2 focus; float soft(float z) { return clamp((abs(z - focus.x) - focus.y) / (focus.y * 1.5), 0., 1.); }';
const BLUR = `${DEPTH}${FOCUS}
uniform sampler2D colour; uniform vec2 pixel; uniform float size;
void main() {
  vec4 sum = texture2D(colour, at); float weight = 1.;
  for (int i = 1; i < 17; i++) {
    float angle = float(i) * 2.3999632, far = sqrt(float(i) / 17.) * size; vec2 p = at + vec2(cos(angle), sin(angle)) * far * pixel;
    float w = .15 + soft(farness(p)); sum += min(texture2D(colour, p), vec4(6.)) * w; weight += w;
  }
  gl_FragColor = sum / weight;
}`;
const FINISH = `${DEPTH}${FOCUS}
uniform sampler2D colour, shade, blurred; uniform float blurring, shading, glow;
void main() {
  vec4 c = texture2D(colour, at), b = texture2D(blurred, at);
  float s = mix(1., texture2D(shade, at).r, shading), d = texture2D(depth, at).r;
  c = mix(c, b, blurring * smoothstep(.0, .6, d >= 1. ? 0. : soft(farness(at))));
  // Shade darkens the object, and on the clear floor it becomes a soft blue shadow.
  c = vec4(c.rgb * mix(vec3(s), vec3(1.), .12 * s) + vec3(.010, .028, .075) * (1. - c.a) * (1. - s), c.a + (1. - c.a) * (1. - s) * .8);
  c.rgb += max(b.rgb - .95, 0.) * .22 * glow;
  if (c.a > .0005) {
    gl_FragColor = vec4(c.rgb / c.a, 1.);
    #include <tonemapping_fragment>
    vec3 t = clamp(gl_FragColor.rgb, 0., 1.);
    float grey = dot(t, vec3(.2126, .7152, .0722));
    t = mix(vec3(grey), t, 1.08);
    gl_FragColor.rgb = max(t, 0.);
    #include <colorspace_fragment>
    vec3 q = gl_FragColor.rgb; q = mix(q, q * q * (3. - 2. * q), .32); // film contrast
    gl_FragColor = vec4(q * c.a, c.a);
  } else gl_FragColor = vec4(0.);
}`;

export class Cinema {
  constructor(renderer) {
    this.renderer = renderer;
    this.size = new THREE.Vector2();
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.sheet.frustumCulled = false;
    this.scene.add(this.sheet);
    this.blurring = 0;
    const shared = { depth: { value: null }, lens: { value: new THREE.Vector2() }, back: { value: new THREE.Matrix4() }, reach: { value: 0.3 }, scale: { value: 1 }, pixel: { value: new THREE.Vector2() }, colour: { value: null }, shade: { value: null }, blurred: { value: null }, focus: { value: new THREE.Vector2(1, 1) }, size: { value: 8 }, blurring: { value: 0 }, shading: { value: 1 }, glow: { value: 1 } };
    this.uniforms = shared;
    const step = (fragmentShader, toneMapped = false) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: shared, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped });
    this.steps = { shade: step(SHADE), smooth: step(SMOOTH), blur: step(BLUR), finish: step(FINISH, true) };
  }

  fit() {
    const { x, y } = this.renderer.getDrawingBufferSize(this.size);
    if (this.main?.width === x && this.main.height === y) return;
    for (const item of [this.main, this.rough, this.clean, this.soft]) item?.dispose();
    const depthTexture = new THREE.DepthTexture(x, y, THREE.UnsignedInt248Type);
    depthTexture.format = THREE.DepthStencilFormat;
    // A sharp screen has small pixels already, so edges need less smoothing there. The stencil is kept because an object that is cut open needs it.
    this.main = new THREE.WebGLRenderTarget(x, y, { type: THREE.HalfFloatType, samples: this.renderer.getPixelRatio() > 1.4 ? 2 : 4, stencilBuffer: true, depthTexture });
    const half = [Math.max(1, x >> 1), Math.max(1, y >> 1)];
    this.rough = new THREE.WebGLRenderTarget(...half, { format: THREE.RedFormat, depthBuffer: false });
    this.clean = new THREE.WebGLRenderTarget(...half, { format: THREE.RedFormat, depthBuffer: false });
    this.soft = new THREE.WebGLRenderTarget(Math.max(1, Math.round(x / 3)), Math.max(1, Math.round(y / 3)), { type: THREE.HalfFloatType, depthBuffer: false });
  }

  /** Builds the programs of all steps on the side. */
  prepare() {
    const { renderer, steps, sheet, scene, camera } = this;
    return [['shade', this.rough], ['smooth', this.clean], ['blur', this.soft], ['finish', null]].map(([step, target]) => {
      sheet.material = steps[step];
      renderer.setRenderTarget(target);
      return renderer.compileAsync(scene, camera);
    });
  }

  run(step, target) {
    this.sheet.material = this.steps[step];
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /** part is how much of the width is Real. focus: { at: distance, deep: how much stays sharp }, blur from 0 to 1. */
  render(scene, camera, { part = 1, radius, focus, blur = 0, shade = true }) {
    const { renderer, uniforms: u } = this;
    this.fit();
    const { width, height } = this.main, cut = part < 1, shadows = renderer.shadowMap.autoUpdate;
    for (const item of [this.main, this.rough, this.clean, this.soft]) { item.scissorTest = cut; item.scissor.set(0, 0, Math.ceil(item.width * part) + (cut ? 2 : 0), item.height); }
    renderer.setRenderTarget(this.main);
    renderer.render(scene, camera);
    u.depth.value = this.main.depthTexture; u.colour.value = this.main.texture;
    u.lens.value.set(camera.near, camera.far); u.back.value.copy(camera.projectionMatrixInverse);
    u.reach.value = radius * 0.16; u.scale.value = camera.projectionMatrix.elements[5] / 2;
    u.focus.value.set(focus.at, focus.deep); u.size.value = height / 150; u.blurring.value = blur;
    renderer.shadowMap.autoUpdate = false;
    u.pixel.value.set(2 / width, 2 / height);
    u.shading.value = shade ? 1 : 0;
    if (shade) {
      this.run('shade', this.rough); u.shade.value = this.rough.texture;
      this.run('smooth', this.clean);
    }
    u.shade.value = this.clean.texture;
    u.glow.value = blur > 0.01 ? 1 : 0;
    if (blur > 0.01) this.run('blur', this.soft);
    u.blurred.value = this.soft.texture;
    this.run('finish', null);
    renderer.shadowMap.autoUpdate = shadows;
  }
}
