import * as THREE from 'three';
import { loadSculta } from 'sculta-3d/edge';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from '../vendor/three/addons/exporters/GLTFExporter.js';
import { createRealisticView } from './realistic-view.js';
import { install as installUpgrades } from './upgrades/index.js';
import { installChooser } from './choose/index.js';
import { installMarks } from './choose/marks.js';
import { installSounds } from './sounds/index.js';
import { installDoubts } from './doubts/index.js';

const $ = (selector) => document.querySelector(selector);
const experience = $('#experience');
const canvas = $('#sceneCanvas');
const pepperCanvas = $('#pepperCanvas');
const pepperContext = pepperCanvas.getContext('2d');
const clipCanvas = document.createElement('canvas');
const clipContext = clipCanvas.getContext('2d');
const video = $('#handVideo');
const handCanvas = $('#gestureLandmarks');
const handCursor = $('#handCursor');
const cameraBackdrop = $('#cameraBackdrop');
const gestureHud = $('#gestureHud');
const gestureBrightness = $('#gestureBrightness');
const cameraLoading = $('#cameraLoading');

const scene = new THREE.Scene();
scene.background = null;
scene.fog = null;
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
camera.position.set(5.2, 3.1, 6.2);
let renderQuality = 'high';
let pepperGhostEnabled = false;
let speedHandPreference = 'Left';
try { speedHandPreference = localStorage.getItem('voir-speed-hand') === 'Right' ? 'Right' : 'Left'; } catch (error) { speedHandPreference = 'Left'; }
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
let sceneBrightness = 1;
try {
  const savedBrightness = localStorage.getItem('voir-brightness');
  if (savedBrightness !== null && Number.isFinite(Number(savedBrightness))) {
    sceneBrightness = THREE.MathUtils.clamp(Number(savedBrightness), 0.55, 1.65);
  }
} catch (error) { sceneBrightness = 1; }
renderer.toneMappingExposure = 1.3 * sceneBrightness;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

function createStudioEnvironment() {
  const map = document.createElement('canvas');
  map.width = 1024;
  map.height = 512;
  const context = map.getContext('2d');
  const base = context.createLinearGradient(0, 0, 0, map.height);
  base.addColorStop(0, '#bbc8c7');
  base.addColorStop(0.32, '#4d5b5d');
  base.addColorStop(0.62, '#172126');
  base.addColorStop(1, '#030609');
  context.fillStyle = base;
  context.fillRect(0, 0, map.width, map.height);
  const panels = [
    [80, 42, 56, 250, '#d5fff5'], [288, 0, 32, 290, '#63ded4'],
    [494, 34, 112, 24, '#f1f4ed'], [740, 84, 45, 205, '#f3a36d'],
    [900, 24, 52, 245, '#d9fff4'],
  ];
  for (const [x, y, width, height, color] of panels) {
    const glow = context.createLinearGradient(x - 20, 0, x + width + 20, 0);
    glow.addColorStop(0, 'rgba(0,0,0,0)');
    glow.addColorStop(0.5, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = glow;
    context.fillRect(x - 20, y, width + 40, height);
  }
  const texture = new THREE.CanvasTexture(map);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
scene.environment = createStudioEnvironment();
scene.environmentIntensity = 0.85;

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.15, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 2.4;
controls.maxDistance = 24;
controls.maxPolarAngle = Math.PI * 0.48;
controls.update();

scene.add(new THREE.HemisphereLight(0x9cefeb, 0x171d27, 1.45));
const key = new THREE.DirectionalLight(0xc5fff8, 3.5);
key.position.set(-4, 7, 5);
key.castShadow = true;
key.shadow.mapSize.set(1536, 1536);
key.shadow.camera.left = -5;
key.shadow.camera.right = 5;
key.shadow.camera.top = 5;
key.shadow.camera.bottom = -5;
key.shadow.bias = -0.0002;
scene.add(key);
const edge = new THREE.DirectionalLight(0x20d6e1, 2.5);
edge.position.set(4, 3, -5);
scene.add(edge);
const warm = new THREE.PointLight(0xff9851, 22, 8, 2);
warm.position.set(1.6, 1.4, 2.2);
scene.add(warm);
const frontFill = new THREE.PointLight(0x72ddd7, 10, 9, 2);
frontFill.position.set(-2, -1, 4);
scene.add(frontFill);
const realisticView = createRealisticView(scene, renderer);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: 0x10191f, roughness: 0.72, metalness: 0.28 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.85;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(14, 28, 0x3ac8c6, 0x14383e);
grid.position.y = -1.84;
grid.material.transparent = true;
grid.material.opacity = 0.22;
scene.add(grid);

const haloMaterial = new THREE.MeshBasicMaterial({ color: 0x32dcd4, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending });
const halo = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.008, 8, 120), haloMaterial);
halo.rotation.x = Math.PI * 0.34;
halo.position.y = 0.08;
scene.add(halo);
const haloTwo = new THREE.Mesh(new THREE.TorusGeometry(2.68, 0.004, 6, 120), new THREE.MeshBasicMaterial({ color: 0x3b9fb2, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending }));
haloTwo.rotation.set(Math.PI * 0.48, 0, Math.PI * 0.1);
haloTwo.position.y = 0.08;
scene.add(haloTwo);
floor.visible = false;
grid.visible = false;
halo.visible = false;
haloTwo.visible = false;

const modelRoot = new THREE.Group();
modelRoot.name = 'Object model';
scene.add(modelRoot);
const geometryById = new Map();
const components = [];
const pistonSliders = [];
let crankTurns = 0;
let selectedId = 'full-engine';
let exploded = false;
let explosionAmount = 0;
let engineMotion = false;
let engineTime = 0;
let importedFile = null;
let handTracking = null;
let hologramEnabled = false;
let hologramMix = 0;
let hologramReady = false;
let partDetailMode = false;
let detailVisibility = null;
let xrayEnabled = false;
let modelMixer = null;
let modelActions = [];
let throttle = 0;
const materialDefaults = new WeakMap();
let projectInfo = null;
let projectAnalysis = null;
let projectAwaitingModel = false;
let referenceFiles = [];
let generatedReferenceImage = null;
let generatedReferenceSource = null;
let referencePreviewUrl = null;
let pendingBuildPlan = null;
let assemblyBuildActive = false;
let lastBuildFrame = 0;
let guideStep = 0;
let guideAuto = false;
let objectAudio = null;
let objectAudioContext = null;
let objectAudioUrl = null;
let openSoundAttribution = null;
let soundEnabled = false;
let audioContext = null;
let objectSound = null;
let voicePace = 1;
let clipRecorder = null;
let clipChunks = [];
let lastClipFrame = 0;
let clipNarrationSource = null;
let clipNarrationContext = null;
let explainerVideoState = null;
const throwAnimations = [];
let activeQuestionRecognizer = null;
let activeQuestionController = null;
let voiceRecognizer = null;
let voiceModeActive = false;
let voiceSpeaking = false;
let voiceRestartTimer = 0;
let voiceAudio = null;
let voiceAudioUrl = null;
let voiceSpeechController = null;
let voiceSpeechRequestId = 0;
let voiceCommandQueue = Promise.resolve();
const editUndoStack = [];
const editColorDefaults = new Map();
const voiceColorPalette = ['red', 'blue', 'green', 'gold', 'silver', 'black', 'white', 'purple', 'orange', 'teal'];
const voiceColors = { red: 0xd94b43, blue: 0x3e78d4, green: 0x36a878, gold: 0xd4a33d, silver: 0xb9c6c7, black: 0x15191c, white: 0xf0f2ed, purple: 0x8858bd, orange: 0xe47731, teal: 0x38b4a7, yellow: 0xe0c433, pink: 0xe064a1, brown: 0x81502f, gray: 0x858d91, grey: 0x858d91 };
let highlightedGesture = '';
let lastFrame = performance.now();
let toastTimer = 0;
let pointerDown = null;
let scultaEnginePromise = null;
let gesturePractice = null;
let gestureCameraLayout = 'full';
let soundVolume = 1;
let gestureLandmarksEnabled = true;
try {
  soundVolume = THREE.MathUtils.clamp(Number(localStorage.getItem('voir-sound-volume') || 100) / 100, 0.15, 1);
  gestureCameraLayout = localStorage.getItem('voir-gesture-camera-layout') === 'side' ? 'side' : 'full';
  gestureLandmarksEnabled = localStorage.getItem('voir-gesture-landmarks') !== 'off';
} catch (error) { soundVolume = 1; gestureCameraLayout = 'full'; gestureLandmarksEnabled = true; }
let liveBuildPreviewRoot = null;
let liveBuildOriginalVisibility = true;
let liveBuildPercent = 0;
let assemblyJobId = '';
let lastAssemblyRequest = null;
let generationEngineState = null;
let savedModelDbPromise = null;
let savedModelsCache = [];
let activeSavedModelId = null;
let heartFlowPaths = [];
let heartFlowParticles = [];
let doubts = null; // questions a student asks
let soundBoard = null; // the sounds of one object and where they come from
let modelMarks = null; // trust mark and part names
let upgrades = null; // lessons, working animations, STEP import and sharing

function metal(color, roughness, metalness, glow) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: roughness == null ? 0.26 : roughness,
    metalness: metalness == null ? 0.76 : metalness,
    emissive: glow || 0x000000,
    emissiveIntensity: glow ? 0.14 : 0,
    envMapIntensity: 1.45,
  });
}
const materials = {
  block: metal(0x293942, 0.34, 0.83, 0x06161a),
  case: metal(0x39474c, 0.38, 0.78, 0x07171a),
  bright: metal(0x8f9f9c, 0.22, 0.9, 0x071e1e),
  dark: metal(0x11191e, 0.28, 0.82),
  copper: metal(0xb65f32, 0.26, 0.82, 0x1a0803),
  hose: metal(0x141b1d, 0.43, 0.51),
  glow: new THREE.MeshStandardMaterial({ color: 0x69ebe2, roughness: 0.23, metalness: 0.84, emissive: 0x176f70, emissiveIntensity: 0.48 }),
};

function addBox(parent, dimensions, position, material, edges = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(dimensions[0], dimensions[1], dimensions[2]), material.clone());
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  if (edges) addEdgeGlow(mesh);
  return mesh;
}
function addCylinder(parent, radius, length, position, material, axis, segments = 32) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments, 1), material.clone());
  mesh.position.set(position[0], position[1], position[2]);
  const direction = axis ? new THREE.Vector3(axis[0], axis[1], axis[2]).normalize() : new THREE.Vector3(0, 1, 0);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function addTube(parent, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(point[0], point[1], point[2])));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 8, false), material.clone());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addHeartTube(parent, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)), false, 'centripetal');
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, radius, 14, false), material.clone());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return curve;
}

function makeHeartChamberShape(commands) {
  const shape = new THREE.Shape();
  for (const [command, ...values] of commands) shape[command](...values);
  return shape;
}

function addHeartChamber(group, name, shape, color, z, depth = 0.27) {
  const material = new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, metalness: 0.02, clearcoat: 0.42, clearcoatRoughness: 0.3, emissive: color, emissiveIntensity: 0.045 });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 4, steps: 1, bevelSize: 0.09, bevelThickness: 0.07, curveSegments: 16 });
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.z = z;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addHeartLumen(group, center, radius, color, z = 0.43) {
  const shape = new THREE.Shape();
  shape.absellipse(center[0], center[1], radius[0], radius[1], 0, Math.PI * 2, false, 0);
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 40), new THREE.MeshPhysicalMaterial({ color, roughness: 0.48, metalness: 0, clearcoat: 0.24, side: THREE.DoubleSide }));
  mesh.position.z = z;
  mesh.name = 'Chamber lumen';
  group.add(mesh);
  return mesh;
}

function addHeartValve(group, center, label, color) {
  const holder = new THREE.Group();
  holder.position.set(...center);
  group.add(holder);
  const ringMaterial = new THREE.MeshPhysicalMaterial({ color: 0xd9c8ae, roughness: 0.3, metalness: 0.18, clearcoat: 0.45 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.033, 12, 48), ringMaterial);
  ring.scale.set(1.08, 0.78, 1);
  holder.add(ring);
  const leafletMaterial = new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, side: THREE.DoubleSide, clearcoat: 0.28 });
  for (let index = 0; index < 3; index++) {
    const angle = index / 3 * Math.PI * 2 + Math.PI / 6;
    const points = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(Math.cos(angle - 0.52) * 0.15, Math.sin(angle - 0.52) * 0.105),
      new THREE.Vector2(Math.cos(angle) * 0.035, Math.sin(angle) * 0.025),
      new THREE.Vector2(Math.cos(angle + 0.52) * 0.15, Math.sin(angle + 0.52) * 0.105),
    ];
    const leafletShape = new THREE.Shape();
    leafletShape.moveTo(points[0].x, points[0].y);
    leafletShape.quadraticCurveTo(points[1].x, points[1].y, points[2].x, points[2].y);
    leafletShape.quadraticCurveTo(points[3].x, points[3].y, points[0].x, points[0].y);
    const leaflet = new THREE.Mesh(new THREE.ShapeGeometry(leafletShape), leafletMaterial.clone());
    leaflet.position.z = 0.015;
    holder.add(leaflet);
  }
}

function createHeartFlowPath(parent, points, color, count = 4) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)), false, 'centripetal');
  heartFlowPaths.push(curve);
  const beadMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.96 });
  for (let index = 0; index < count; index++) {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), beadMaterial.clone());
    bead.userData.flowT = index / count;
    bead.userData.flowSpeed = 0.12 + (index % 2) * 0.015;
    bead.userData.flowPath = curve;
    bead.renderOrder = 4;
    parent.add(bead);
    heartFlowParticles.push(bead);
  }
}

function buildHeartAnatomyStudy(name, description) {
  clearForNewGeneratedModel();
  projectInfo = {
    name: name.trim() || 'Human heart',
    notes: description,
    generator: 'curated-anatomy',
    anatomy: 'human-heart',
    category: 'human-heart',
    soundKey: 'heartbeat',
    sources: [{ title: 'NHLBI · Heart anatomy', url: 'https://www.nhlbi.nih.gov/health/heart/anatomy' }, { title: 'NIH 3D · Heart Library', url: 'https://3d.nih.gov/collections/heart-library' }],
  };
  experience.classList.add('colored-model');
  projectAnalysis = null;
  heartFlowPaths = [];
  heartFlowParticles = [];
  modelRoot.name = projectInfo.name;

  const tissue = new THREE.MeshPhysicalMaterial({ color: 0x9b4853, roughness: 0.42, metalness: 0.015, clearcoat: 0.38, clearcoatRoughness: 0.3 });
  const atriumRight = new THREE.MeshPhysicalMaterial({ color: 0x457ab8, roughness: 0.33, clearcoat: 0.48, emissive: 0x10274a, emissiveIntensity: 0.11 });
  const ventricleRight = new THREE.MeshPhysicalMaterial({ color: 0x328bca, roughness: 0.31, clearcoat: 0.48, emissive: 0x082a48, emissiveIntensity: 0.12 });
  const atriumLeft = new THREE.MeshPhysicalMaterial({ color: 0xc95d68, roughness: 0.33, clearcoat: 0.48, emissive: 0x38121b, emissiveIntensity: 0.1 });
  const ventricleLeft = new THREE.MeshPhysicalMaterial({ color: 0xe07070, roughness: 0.31, clearcoat: 0.48, emissive: 0x351218, emissiveIntensity: 0.1 });
  const blueVessel = new THREE.MeshPhysicalMaterial({ color: 0x3f89c8, roughness: 0.27, clearcoat: 0.55, clearcoatRoughness: 0.2, emissive: 0x08213c, emissiveIntensity: 0.12 });
  const redVessel = new THREE.MeshPhysicalMaterial({ color: 0xc94d59, roughness: 0.26, clearcoat: 0.55, clearcoatRoughness: 0.2, emissive: 0x3b1017, emissiveIntensity: 0.1 });
  const flowBlue = 0x7bc7ff;
  const flowRed = 0xffa1a1;

  addPart('myocardium', 'Myocardium · heart wall', [0, 0, -0.35], [], 'Muscular outer wall. The diagram is opened at the front so the four chambers and septum can be seen; shape and scale are educational, not patient-specific.', [0, 0, 0], 'heartbeat');
  // The outer wall is a smooth asymmetrical cardiac silhouette, shown behind the chamber cutaway.
  const wallShape = makeHeartChamberShape([
    ['moveTo', -0.96, 0.92], ['bezierCurveTo', -1.52, 1.48, -0.58, 1.78, -0.11, 1.34],
    ['bezierCurveTo', 0.42, 1.77, 1.34, 1.46, 1.14, 0.68], ['bezierCurveTo', 1.04, 0.16, 0.75, -0.51, 0.2, -1.37],
    ['bezierCurveTo', -0.35, -0.93, -0.79, -0.55, -1.07, -0.03], ['bezierCurveTo', -1.38, 0.53, -1.39, 0.63, -0.96, 0.92],
  ]);
  const wall = new THREE.Mesh(new THREE.ExtrudeGeometry(wallShape, { depth: 0.38, bevelEnabled: true, bevelSegments: 5, steps: 1, bevelSize: 0.1, bevelThickness: 0.08, curveSegments: 24 }), tissue.clone());
  wall.position.set(0, 0, -0.46);
  wall.castShadow = true; wall.receiveShadow = true;
  geometryById.get('myocardium').add(wall);

  addPart('right-atrium', 'Right atrium', [-0.2, 0.16, 0.27], [], 'Receives oxygen-poor blood returning from the body through the superior and inferior vena cava. In an anterior view, the anatomical right side appears on the viewer’s left.', [0, 0, 0], 'heartbeat');
  addHeartChamber(geometryById.get('right-atrium'), 'Right atrium chamber', makeHeartChamberShape([
    ['moveTo', -1.03, 0.36], ['bezierCurveTo', -1.05, 0.75, -0.7, 1.02, -0.31, 0.86], ['bezierCurveTo', -0.08, 0.76, -0.12, 0.38, -0.28, 0.16], ['bezierCurveTo', -0.53, -0.02, -0.9, 0.04, -1.03, 0.36],
  ]), 0x477cac, 0.05);
  addHeartLumen(geometryById.get('right-atrium'), [-0.61, 0.49], [0.17, 0.19], 0x1b3656);

  addPart('right-ventricle', 'Right ventricle', [-0.25, -0.2, 0.32], [], 'Pumps oxygen-poor blood through the pulmonary valve and pulmonary trunk toward the lungs. It forms much of the front surface of the heart.', [0, 0, 0], 'heartbeat');
  addHeartChamber(geometryById.get('right-ventricle'), 'Right ventricle chamber', makeHeartChamberShape([
    ['moveTo', -1.0, 0.08], ['bezierCurveTo', -0.73, 0.24, -0.38, 0.2, -0.2, 0.03], ['bezierCurveTo', -0.15, -0.34, -0.5, -0.73, -0.79, -0.98], ['bezierCurveTo', -1.02, -0.67, -1.13, -0.25, -1.0, 0.08],
  ]), 0x3388bf, 0.06);
  addHeartLumen(geometryById.get('right-ventricle'), [-0.66, -0.32], [0.18, 0.3], 0x153b55);

  addPart('left-atrium', 'Left atrium', [0.21, 0.19, 0.21], [], 'Receives oxygen-rich blood from the four pulmonary veins and sends it through the mitral valve to the left ventricle. It sits mostly posteriorly; this front cutaway exposes it.', [0, 0, 0], 'heartbeat');
  addHeartChamber(geometryById.get('left-atrium'), 'Left atrium chamber', makeHeartChamberShape([
    ['moveTo', 0.18, 0.47], ['bezierCurveTo', 0.16, 0.82, 0.48, 1.02, 0.83, 0.83], ['bezierCurveTo', 1.07, 0.7, 1.02, 0.33, 0.81, 0.16], ['bezierCurveTo', 0.55, 0.04, 0.29, 0.18, 0.18, 0.47],
  ]), 0xc95f68, 0.03);
  addHeartLumen(geometryById.get('left-atrium'), [0.56, 0.57], [0.17, 0.16], 0x54242d);

  addPart('left-ventricle', 'Left ventricle', [0.28, -0.19, 0.34], [], 'The thick-walled chamber that pumps oxygen-rich blood through the aortic valve into the aorta and systemic circulation. It forms the apex, toward the viewer’s right in this anterior view.', [0, 0, 0], 'heartbeat');
  addHeartChamber(geometryById.get('left-ventricle'), 'Left ventricle chamber', makeHeartChamberShape([
    ['moveTo', 0.13, 0.16], ['bezierCurveTo', 0.36, 0.29, 0.8, 0.21, 1.02, -0.04], ['bezierCurveTo', 1.0, -0.44, 0.61, -0.94, 0.19, -1.29], ['bezierCurveTo', -0.03, -0.9, -0.13, -0.3, 0.13, 0.16],
  ]), 0xdd7173, 0.045);
  addHeartLumen(geometryById.get('left-ventricle'), [0.59, -0.36], [0.2, 0.36], 0x62252c);

  addPart('septum', 'Interventricular septum', [0, -0.16, -0.14], [], 'Thick muscular partition separating the right and left ventricles and limiting mixing of their blood supplies.', [0, 0, 0], 'heartbeat');
  const septum = addBox(geometryById.get('septum'), [0.12, 1.3, 0.2], [-0.02, -0.35, 0.17], new THREE.MeshPhysicalMaterial({ color: 0xd28a88, roughness: 0.4, clearcoat: 0.35 }), false);
  septum.rotation.z = -0.31;

  addPart('vena-cavae', 'Superior + inferior vena cava', [-0.58, 0.18, -0.13], [], 'The superior vena cava returns blood from the upper body; the inferior vena cava returns it from the lower body. Both empty into the right atrium.', [0, 0, 0], 'heartbeat');
  const venaGroup = geometryById.get('vena-cavae');
  const superior = addHeartTube(venaGroup, [[-0.62, 1.85, -0.12], [-0.62, 1.34, -0.1], [-0.61, 0.98, 0.02], [-0.7, 0.65, 0.18]], 0.15, blueVessel);
  const inferior = addHeartTube(venaGroup, [[-0.69, -1.7, -0.1], [-0.67, -1.2, -0.1], [-0.66, -0.72, 0.02], [-0.7, -0.18, 0.18]], 0.14, blueVessel);
  createHeartFlowPath(venaGroup, superior.getPoints(80).map((point) => point.toArray()), flowBlue, 4);
  createHeartFlowPath(venaGroup, inferior.getPoints(80).map((point) => point.toArray()), flowBlue, 4);

  addPart('pulmonary-arteries', 'Pulmonary trunk + arteries', [-0.08, 0.5, -0.18], [], 'Carries oxygen-poor blood from the right ventricle through the pulmonary valve. The trunk divides into right and left pulmonary arteries for the lungs.', [0, 0, 0], 'heartbeat');
  const pulmonary = geometryById.get('pulmonary-arteries');
  addHeartTube(pulmonary, [[-0.18, -0.12, 0.47], [-0.06, 0.18, 0.52], [0.03, 0.56, 0.46], [-0.04, 0.91, 0.34]], 0.12, blueVessel);
  const pulmonaryLeft = addHeartTube(pulmonary, [[-0.04, 0.91, 0.34], [0.25, 1.03, 0.28], [0.55, 1.04, 0.17], [0.88, 0.93, 0.08]], 0.095, blueVessel);
  const pulmonaryRight = addHeartTube(pulmonary, [[-0.04, 0.91, 0.34], [-0.3, 1.05, 0.24], [-0.58, 1.0, 0.14], [-0.88, 0.89, 0.05]], 0.095, blueVessel);
  createHeartFlowPath(pulmonary, [[-0.18, -0.12, 0.49], [-0.06, 0.18, 0.54], [0.03, 0.56, 0.48], [-0.04, 0.91, 0.36], [0.25, 1.03, 0.3], [0.55, 1.04, 0.19], [0.88, 0.93, 0.1]], flowBlue, 8);
  createHeartFlowPath(pulmonary, [[-0.18, -0.12, 0.49], [-0.06, 0.18, 0.54], [0.03, 0.56, 0.48], [-0.04, 0.91, 0.36], [-0.3, 1.05, 0.26], [-0.58, 1.0, 0.16], [-0.88, 0.89, 0.07]], flowBlue, 8);

  addPart('pulmonary-veins', 'Pulmonary veins · four', [0.38, 0.65, -0.18], [], 'Four pulmonary veins, usually two from each lung, return oxygen-rich blood to the left atrium.', [0, 0, 0], 'heartbeat');
  const veins = geometryById.get('pulmonary-veins');
  const veinRoutes = [
    [[0.92, 0.78, -0.06], [0.65, 0.69, -0.02], [0.42, 0.66, 0.09]], [[0.9, 0.39, -0.06], [0.64, 0.48, -0.02], [0.43, 0.56, 0.09]],
    [[-0.94, 0.77, -0.06], [-0.57, 0.69, -0.02], [0.27, 0.66, 0.08]], [[-0.92, 0.38, -0.06], [-0.55, 0.48, -0.02], [0.26, 0.55, 0.08]],
  ];
  for (const route of veinRoutes) {
    const curve = addHeartTube(veins, route, 0.064, redVessel);
    createHeartFlowPath(veins, curve.getPoints(50).map((point) => point.toArray()), flowRed, 3);
  }

  addPart('aorta', 'Aorta + arch branches', [0.46, 0.89, -0.14], [], 'The aorta carries oxygen-rich blood from the left ventricle to the body. The arch gives rise to the brachiocephalic trunk, left common carotid, and left subclavian arteries.', [0, 0, 0], 'heartbeat');
  const aorta = geometryById.get('aorta');
  const aorticRoute = [[0.43, 0.33, 0.43], [0.49, 0.7, 0.4], [0.53, 1.06, 0.31], [0.48, 1.35, 0.18], [0.23, 1.56, 0.07], [-0.15, 1.58, 0.02], [-0.4, 1.35, -0.01], [-0.42, 0.91, -0.03], [-0.39, 0.43, -0.05], [-0.38, -0.15, -0.06]];
  const aortaCurve = addHeartTube(aorta, aorticRoute, 0.17, redVessel);
  addHeartTube(aorta, [[0.32, 1.47, 0.06], [0.38, 1.82, 0.05], [0.42, 2.06, 0.04]], 0.068, redVessel);
  addHeartTube(aorta, [[0.08, 1.56, 0.05], [0.08, 1.87, 0.05], [0.08, 2.1, 0.04]], 0.065, redVessel);
  addHeartTube(aorta, [[-0.18, 1.52, 0.01], [-0.29, 1.83, 0], [-0.36, 2.02, 0]], 0.065, redVessel);
  createHeartFlowPath(aorta, aortaCurve.getPoints(100).map((point) => point.toArray()), flowRed, 12);

  addPart('tricuspid-valve', 'Tricuspid valve', [-0.42, 0.15, 0.53], [], 'Right atrioventricular valve between the right atrium and right ventricle. It closes during right ventricular contraction to limit backflow.', [0, 0, 0], 'heartbeat');
  addHeartValve(geometryById.get('tricuspid-valve'), [-0.42, 0.15, 0.53], 'Tricuspid valve', 0x8cbbe5);
  createHeartFlowPath(geometryById.get('tricuspid-valve'), [[-0.67, 0.53, 0.49], [-0.46, 0.25, 0.58], [-0.52, 0.02, 0.55], [-0.46, -0.23, 0.48]], flowBlue, 4);
  addPart('pulmonary-valve', 'Pulmonary valve', [-0.02, 0.58, 0.49], [], 'Semilunar valve at the right ventricular outflow into the pulmonary trunk; it prevents blood returning to the right ventricle.', [0, 0, 0], 'heartbeat');
  addHeartValve(geometryById.get('pulmonary-valve'), [-0.02, 0.58, 0.49], 'Pulmonary valve', 0x8cbbe5);
  addPart('mitral-valve', 'Mitral valve', [0.39, 0.17, 0.5], [], 'Left atrioventricular valve between the left atrium and left ventricle; it closes during left ventricular contraction.', [0, 0, 0], 'heartbeat');
  addHeartValve(geometryById.get('mitral-valve'), [0.39, 0.17, 0.5], 'Mitral valve', 0xe6a0a0);
  createHeartFlowPath(geometryById.get('mitral-valve'), [[0.43, 0.58, 0.54], [0.43, 0.33, 0.57], [0.52, 0.08, 0.55], [0.52, -0.25, 0.48]], flowRed, 4);
  addPart('aortic-valve', 'Aortic valve', [0.48, 0.56, 0.48], [], 'Semilunar valve at the left ventricular outflow into the aorta; it limits blood returning from the aorta.', [0, 0, 0], 'heartbeat');
  addHeartValve(geometryById.get('aortic-valve'), [0.48, 0.56, 0.48], 'Aortic valve', 0xe6a0a0);

  addPart('coronary-arteries', 'Coronary arteries', [0.18, -0.15, 0.38], [], 'Surface arteries arising near the aortic root supply oxygenated blood to the myocardium. This sketch shows only major coronary routes, not the full microvascular network.', [0, 0, 0], 'heartbeat');
  const coronaries = geometryById.get('coronary-arteries');
  addHeartTube(coronaries, [[0.45, 0.38, 0.52], [0.15, 0.23, 0.54], [-0.08, -0.02, 0.51], [-0.17, -0.43, 0.43], [-0.44, -0.84, 0.3]], 0.038, redVessel);
  addHeartTube(coronaries, [[0.26, 0.25, 0.54], [0.5, 0.03, 0.53], [0.7, -0.25, 0.45], [0.71, -0.65, 0.28]], 0.034, redVessel);
  addHeartTube(coronaries, [[0.13, 0.2, 0.54], [0.32, -0.12, 0.53], [0.39, -0.5, 0.42], [0.27, -0.92, 0.26]], 0.028, redVessel);

  addPart('chordae-papillary', 'Chordae + papillary muscles', [0, -0.2, 0.24], [], 'In the ventricles, papillary muscles connect to atrioventricular valve leaflets through chordae tendineae. They help prevent the leaflets from prolapsing during contraction.', [0, 0, 0], 'heartbeat');
  const chordae = geometryById.get('chordae-papillary');
  for (const [x, y, z] of [[-0.56, -0.23, 0.48], [-0.34, -0.55, 0.44], [0.45, -0.25, 0.47], [0.65, -0.56, 0.38]]) {
    const papillary = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.24, 4, 10), new THREE.MeshPhysicalMaterial({ color: 0xd48b8b, roughness: 0.38 }));
    papillary.position.set(x, y, z); papillary.rotation.z = x < 0 ? -0.22 : 0.22; chordae.add(papillary);
    const chordX = x < 0 ? -0.4 : 0.4;
    addHeartTube(chordae, [[x, y + 0.12, z], [x * 0.72 + chordX * 0.28, y + 0.38, z + 0.015], [chordX, 0.15, z + 0.02]], 0.012, new THREE.MeshStandardMaterial({ color: 0xf0c5bb, roughness: 0.55 }));
  }

  for (const component of components) {
    component.source = 'FORM educational anatomy build';
    component.dimensions = 'Illustrative normalized proportions';
    component.materials = 'Anatomical color key · blue oxygen-poor · red oxygen-rich';
    component.accuracy = 'Organ layout only · not patient-specific or clinically measured';
    component.sources = projectInfo.sources;
  }

  // Flow particles start moving immediately, while the Run/Pause button controls them.
  selectedId = 'myocardium';
  engineMotion = true;
  $('#motionButton').classList.add('active');
  $('#motionButton span').textContent = 'Pause';
  $('#emptyProject').classList.add('hidden');
  $('#sceneTitle').textContent = 'HUMAN HEART';
  $('#sceneTitle').dataset.imported = 'true';
  $('#sceneType').textContent = 'ANATOMY STUDY';
  $('#sceneSubtitle').textContent = 'Anterior view · patient’s right is viewer-left · rotate to explore';
  $('#heartFlowLegend').classList.remove('hidden');
  setModelReady(true);
  updatePartCount();
  updateSelection();
  focusModel(1.42, 6.4);
  camera.position.set(0.04, 0.1, 7.7);
  controls.target.set(0, 0.12, 0);
  controls.update();
  syncSoundButton();
  rememberRecentStudy({ name: projectInfo.name, description, anatomy: 'human-heart', result: { components: [{ name: 'Heart anatomy and circulation' }] } });
  updateStatus('Blood flow in motion', 'Blue: returning to right heart → lungs · red: lungs → left heart → body');
  showHowPanel(true);
  closeProjectDialog();
  showToast('Human heart anatomy view ready · blue/red flow paths are moving');
}
function inferSoundKey(text) {
  const value = String(text || '').toLowerCase();
  if (/human|body|heart|blood|medical|anatom|person|breath/.test(value)) return 'heartbeat';
  if (/animal|bird|duck|eagle|owl|cat|dog|wolf|lion|tiger|whale|dolphin|frog|insect|bee/.test(value)) return 'animal';
  if (/bell|chime|clock|wind chime|gong|alarm/.test(value)) return 'bell';
  if (/fire|flame|campfire|fireplace|burning|volcano|lava/.test(value)) return 'fire';
  if (/wind|storm|weather|breeze|fan|airflow/.test(value)) return 'wind';
  if (/dam|water|river|ocean|waterfall|hydro|pipe|flood|fountain|rain/.test(value)) return 'water';
  if (/reactor|nuclear|power plant|turbine|factory|industrial|generator/.test(value)) return 'reactor';
  if (/car|engine|motor|vehicle|aircraft|airplane|plane|drone|helicopter|boat|train|truck/.test(value)) return 'engine';
  if (/robot|computer|device|electronic|phone|camera|machine/.test(value)) return 'servo';
  return 'ambient';
}
function addEdgeGlow(mesh, color) {
  const line = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 22),
    new THREE.LineBasicMaterial({ color: color || 0x79eee4, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  line.position.copy(mesh.position);
  line.quaternion.copy(mesh.quaternion);
  line.scale.copy(mesh.scale);
  line.renderOrder = 2;
  mesh.parent.add(line);
  mesh.userData.edgeGlow = line;
}
function addPart(id, name, explode, build, description, origin = [0, 0, 0], soundKey = null) {
  const group = new THREE.Group();
  group.name = name;
  group.userData.componentId = id;
  group.position.set(...origin);
  modelRoot.add(group);
  geometryById.set(id, group);
  const component = {
    id, name, home: group.position.clone(), explode: new THREE.Vector3(explode[0], explode[1], explode[2]).multiplyScalar(0.58), description,
    source: projectInfo?.generator === 'local-procedural' ? 'Free local composer' : 'Procedural demo', dimensions: 'Concept scale', materials: 'Procedural materials', accuracy: 'Illustrative geometry',
    soundKey: soundKey || projectInfo?.soundKey || inferSoundKey(name + ' ' + description),
  };
  if (typeof build === 'function') build(group);
  component.home.copy(group.position);
  group.userData.voirManifest = { id, name, role: description, sound_key: component.soundKey || 'ambient' };
  components.push(component);
  return group;
}
function clearModelRoot() {
  throwAnimations.length = 0;
  modelRoot.traverse((object) => {
    if (object.geometry?.dispose) object.geometry.dispose();
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) material?.dispose?.();
  });
  modelRoot.clear();
}
function cylinderAlongX(parent, radius, length, x, y, z, material) {
  return addCylinder(parent, radius, length, [x, y, z], material, [1, 0, 0]);
}

function buildV8() {
  clearObjectAudio();
  clearModelRoot();
  geometryById.clear();
  components.length = 0;
  editUndoStack.length = 0;
  editColorDefaults.clear();
  experience.classList.remove('colored-model');
  $('#heartFlowLegend').classList.add('hidden');
  pistonSliders.length = 0;
  importedFile = null;
  hologramEnabled = false;
  hologramMix = 0;
  hologramReady = false;
  partDetailMode = false;
  detailVisibility = null;
  xrayEnabled = false;
  modelMixer = null;
  modelActions = [];
  heartFlowPaths = [];
  heartFlowParticles = [];
  selectedId = 'full-engine';
  $('#partPanel').classList.add('hidden');
  $('#hologramButton').classList.remove('active');
  $('#hologramButton span').textContent = 'Hologram';
  experience.classList.remove('hologram-view', 'pepper-ghost');
  pepperGhostEnabled = false;
  pepperCanvas.classList.add('hidden');
  $('#xrayButton').classList.remove('active');

  addPart('block', 'Engine block', [0, -0.25, 0], (group) => {
    addBox(group, [2.48, 0.7, 1.05], [0, -0.22, 0], materials.block);
    addBox(group, [2.48, 0.1, 1.12], [0, -0.61, 0], materials.dark);
    addBox(group, [2.35, 0.07, 1.02], [0, -0.68, 0], materials.bright, false);
    for (let index = 0; index < 8; index++) {
      const x = -1.2 + index * 0.34;
      addCylinder(group, 0.13, 0.82, [x, -0.04, 0], materials.dark);
      addCylinder(group, 0.078, 0.92, [x, 0, 0], materials.bright);
      addCylinder(group, 0.035, 0.17, [x, -0.66, 0], materials.copper, [0, 1, 0], 16);
    }
    for (let index = 0; index < 9; index++) {
      const x = -1.24 + index * 0.31;
      addBox(group, [0.04, 0.52, 1.3], [x, -0.11, 0], index % 2 ? materials.case : materials.block, false);
    }
    for (const x of [-1.17, -0.39, 0.39, 1.17]) {
      for (const z of [-0.57, 0.57]) addCylinder(group, 0.06, 0.08, [x, 0.42, z], materials.bright, [0, 1, 0], 18);
    }
  }, 'Main crankcase and cylinder housing.');

  function addBank(id, name, side, tilt) {
    const bank = addPart(id, name, [0, side * 0.92, side * 0.63], (group) => {
      group.position.set(0, 0.06, side * 0.4);
      const row = new THREE.Group();
      row.rotation.x = side * 0.5;
      group.add(row);
      addBox(row, [2.54, 0.17, 0.48], [0, 0.17, 0], materials.case);
      addBox(row, [2.58, 0.12, 0.46], [0, 0.91, 0], materials.block);
      for (let index = 0; index < 4; index++) {
        const x = -1.08 + index * 0.72;
        addCylinder(row, 0.29, 0.68, [x, 0.46, 0], materials.bright);
        addCylinder(row, 0.235, 0.77, [x, 0.43, 0], materials.dark);
        addCylinder(row, 0.20, 0.12, [x, 0.83, 0], materials.copper, [0, 1, 0]);
        addCylinder(row, 0.054, 0.11, [x, 0.96, 0], materials.glow, [0, 1, 0], 18);
      }
      for (let index = 0; index < 12; index++) {
        const x = -1.25 + index * 0.228;
        addBox(row, [0.026, 0.08, 0.44], [x, 0.19, 0], index % 2 ? materials.bright : materials.case, false);
      }
      for (let index = 0; index < 8; index++) {
        const x = -1.24 + index * 0.35;
        addCylinder(row, 0.026, 0.04, [x, 0.9, 0.19], materials.copper, [0, 1, 0], 12);
      }
    }, 'Cylinder bank, valve cover, and machined head details.');
    return bank;
  }
  const bankLeft = addBank('bank-left', 'Left cylinder bank', -1, -0.58);
  const bankRight = addBank('bank-right', 'Right cylinder bank', 1, 0.58);

  addPart('pistons', 'Piston and rod assembly', [0, -0.1, 0], (group) => {
    for (let side = -1; side <= 1; side += 2) {
      const row = new THREE.Group();
      row.position.set(0, 0.06, side * 0.4);
      row.rotation.x = side * 0.5;
      group.add(row);
      for (let index = 0; index < 4; index++) {
        const x = -1.08 + index * 0.72;
        const slider = new THREE.Group();
        slider.position.set(x, 0.24, 0);
        row.add(slider);
        addCylinder(slider, 0.18, 0.28, [0, 0.1, 0], materials.bright, [0, 1, 0], 28);
        addCylinder(slider, 0.155, 0.045, [0, 0.25, 0], materials.glow, [0, 1, 0], 24);
        addCylinder(slider, 0.032, 0.44, [0, -0.23, 0], materials.copper, [0, 1, 0], 18);
        addCylinder(slider, 0.06, 0.06, [0, -0.43, 0], materials.bright, [0, 1, 0], 18);
        pistonSliders.push({ slider, homeY: slider.position.y, phase: [0, 0.25, 0.75, 0.5][index] + (side < 0 ? 0 : 0.25) });
      }
    }
  }, 'Eight pistons and connecting rods.');

  addPart('crank', 'Crankshaft', [0, -0.72, 0], (group) => {
    const shaft = cylinderAlongX(group, 0.105, 2.8, 0, -0.74, 0, materials.bright);
    shaft.castShadow = true;
    for (let index = 0; index < 8; index++) {
      const x = -1.19 + index * 0.34;
      cylinderAlongX(group, 0.24, 0.13, x, -0.74, 0, index % 2 ? materials.copper : materials.bright);
      cylinderAlongX(group, 0.09, 0.28, x, -0.56, index % 2 ? 0.19 : -0.19, materials.bright);
      cylinderAlongX(group, 0.09, 0.25, x, -0.91, index % 2 ? -0.19 : 0.19, materials.bright);
    }
    cylinderAlongX(group, 0.16, 0.16, -1.38, -0.74, 0, materials.copper);
    cylinderAlongX(group, 0.16, 0.16, 1.38, -0.74, 0, materials.copper);
  }, 'Rotating crankshaft and journals.');

  addPart('intake', 'Intake manifold', [0, 1.05, 0], (group) => {
    addBox(group, [1.56, 0.26, 0.74], [0, 0.91, 0], materials.block);
    addBox(group, [1.18, 0.14, 0.55], [0, 1.1, 0], materials.bright);
    for (let index = 0; index < 6; index++) {
      const x = -0.64 + index * 0.256;
      addCylinder(group, 0.09, 0.27, [x, 1.25, index % 2 ? 0.16 : -0.16], materials.copper, [0, 1, 0], 24);
      addCylinder(group, 0.065, 0.055, [x, 1.41, index % 2 ? 0.16 : -0.16], materials.glow, [0, 1, 0], 20);
    }
    addCylinder(group, 0.14, 0.28, [0, 1.12, 0.54], materials.copper, [0, 0, 1], 32);
  }, 'Central intake manifold and throttle body.');

  addPart('exhaust-left', 'Left exhaust headers', [0, -0.05, -1.3], (group) => {
    for (let index = 0; index < 4; index++) {
      const x = -1.05 + index * 0.68;
      addTube(group, [[x, 0.42, -0.35], [x - 0.08, 0.05, -0.56], [x + 0.08, -0.44, -0.74], [x + 0.24, -0.77, -0.84]], 0.075, materials.copper);
    }
    addTube(group, [[-0.83, -0.75, -0.85], [-0.2, -0.77, -0.86], [0.55, -0.8, -0.86], [1.13, -0.8, -0.92]], 0.11, materials.bright);
    addCylinder(group, 0.14, 0.42, [1.27, -0.8, -0.92], materials.dark, [1, 0, 0], 32);
  }, 'Four tuned exhaust runners and collector.');

  addPart('exhaust-right', 'Right exhaust headers', [0, -0.05, 1.3], (group) => {
    for (let index = 0; index < 4; index++) {
      const x = -1.05 + index * 0.68;
      addTube(group, [[x, 0.42, 0.35], [x - 0.08, 0.05, 0.56], [x + 0.08, -0.44, 0.74], [x + 0.24, -0.77, 0.84]], 0.075, materials.copper);
    }
    addTube(group, [[-0.83, -0.75, 0.85], [-0.2, -0.77, 0.86], [0.55, -0.8, 0.86], [1.13, -0.8, 0.92]], 0.11, materials.bright);
    addCylinder(group, 0.14, 0.42, [1.27, -0.8, 0.92], materials.dark, [1, 0, 0], 32);
  }, 'Four tuned exhaust runners and collector.');

  addPart('front-drive', 'Front drive and pulley', [1.24, -0.2, 0], (group) => {
    const pulley = addCylinder(group, 0.58, 0.27, [1.57, -0.64, 0], materials.dark, [1, 0, 0], 56);
    addEdgeGlow(pulley, 0xffb174);
    cylinderAlongX(group, 0.46, 0.1, 1.74, -0.64, 0, materials.copper);
    cylinderAlongX(group, 0.28, 0.12, 1.82, -0.64, 0, materials.bright);
    cylinderAlongX(group, 0.1, 0.19, 1.9, -0.64, 0, materials.dark);
    for (let index = 0; index < 12; index++) {
      const angle = index * Math.PI / 6;
      addCylinder(group, 0.035, 0.08, [1.73, -0.64 + Math.cos(angle) * 0.38, Math.sin(angle) * 0.38], materials.glow, [1, 0, 0], 14);
    }
  }, 'Front pulley, hub, and drive belt wheel.');

  addPart('rear-bell', 'Rear bell housing', [-1.25, 0.12, 0], (group) => {
    const bell = addCylinder(group, 0.78, 0.36, [-1.54, -0.08, 0], materials.case, [1, 0, 0], 64);
    addEdgeGlow(bell);
    addCylinder(group, 0.56, 0.11, [-1.76, -0.08, 0], materials.dark, [1, 0, 0], 56);
    addCylinder(group, 0.22, 0.13, [-1.84, -0.08, 0], materials.copper, [1, 0, 0], 40);
    for (let index = 0; index < 16; index++) {
      const angle = index * Math.PI / 8;
      addCylinder(group, 0.028, 0.07, [-1.76, -0.08 + Math.cos(angle) * 0.67, Math.sin(angle) * 0.67], materials.bright, [1, 0, 0], 12);
    }
  }, 'Rear bell housing and output coupling.');

  // Small spark rails and rim lights give the same high contrast, electric outline seen in the reference.
  addBox(modelRoot, [0.035, 0.035, 0.035], [-1.47, 1.07, 0.55], materials.glow, false);
  for (const group of geometryById.values()) {
    group.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        if (object.material && object.material.emissiveIntensity === 0) object.material.emissiveIntensity = 0.06;
      }
    });
  }
  updatePartCount();
  updateSelection();
}

function loadV8Sample() {
  clearForNewGeneratedModel();
  projectInfo = {
    name: 'V8 Engine Sample',
    category: 'engine',
    sample: 'standard-v8',
    soundKey: 'engine',
    notes: 'Standard educational V8 engine sample with two cylinder banks, eight pistons, a crankshaft, intake, and exhaust. Geometry is illustrative and is not a manufacturer-specific engine.',
  };
  projectAnalysis = null;
  buildV8();
  modelRoot.name = 'V8 engine sample';
  engineMotion = false;
  throttle = 0;
  for (const component of components) {
    component.source = 'FORM standard V8 sample';
    component.accuracy = 'Illustrative educational geometry · dimensions are not verified';
  }
  selectedId = components.find((part) => part.id === 'bank-left')?.id || components[0]?.id || '';
  $('#emptyProject').classList.add('hidden');
  $('#sceneTitle').textContent = 'V8 ENGINE';
  $('#sceneTitle').dataset.imported = 'true';
  $('#sceneType').textContent = 'V8 SAMPLE';
  $('#sceneSubtitle').textContent = 'Standard 8-cylinder teaching sample · illustrative dimensions';
  setModelReady(true);
  updatePartCount();
  updateSelection();
  focusModel();
  syncSoundButton();
  closeProjectDialog();
  showHowPanel(true);
  updateStatus('V8 sample ready', 'Eight cylinders · run the model to see the crank and pistons move');
  showToast('Standard V8 engine sample ready · no API required');
}

function conceptMaterial(color, metalness = 0.28, roughness = 0.34) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, envMapIntensity: 1.2 });
}
function addConceptSphere(parent, radius, position, material) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 20), material.clone());
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function addConceptPart(id, name, position, explode, description, build) {
  const part = addPart(id, name, explode, (group) => {
    group.position.set(...position);
    build(group);
  }, description);
  part.source = 'Free local composer';
  part.dimensions = 'Concept scale';
  part.materials = 'Procedural preview materials';
  part.accuracy = 'Approximate concept geometry';
  return part;
}

function detectConceptType(prompt) {
  const text = prompt.toLowerCase();
  const choices = [
    ['ear', /\b(?:outer|middle|inner|human)?\s*ear(?:s)?\b/],
    ['human-body', /\b(human[\s-]?body|human[\s-]?anatomy|full[\s-]?human|human[\s-]?skeleton|skeleton)\b/],
    ['dam', /\b(dams?|reservoirs?|hydroelectric(?:\s+(?:dam|plant|power))?)\b/],
    ['nuclear-reactor', /\b(nuclear[\s-]?reactors?|reactor vessels?|power reactors?|nuclear power plants?)\b/],
    ['lamp', /\b(lamp|lantern|light fixture)\b/],
    ['mug', /\b(mug|cup|beaker)\b/],
    ['bottle', /\b(bottle|thermos|flask)\b/],
    ['phone', /\b(phone|smartphone|mobile)\b/],
    ['laptop', /\b(laptop|notebook computer)\b/],
    ['airplane', /\b(airplane|plane|aircraft)\b/],
    ['motorcycle', /\b(motorcycle|motorbike)\b/],
    ['bicycle', /\b(bicycle|bike|cycle)\b/],
    ['car', /\b(car|vehicle|truck|bus|van|auto)\b/],
    ['chair', /\b(chair|stool|seat)\b/],
    ['table', /\b(table|desk|bench)\b/],
    ['house', /\b(house|home|building|cabin)\b/],
    ['tree', /\b(tree|plant|flower|pine)\b/],
    ['robot', /\b(robot|android)\b/],
    ['gear', /\b(gear|cog|sprocket)\b/],
  ];
  return choices.find(([, pattern]) => pattern.test(text))?.[0] || 'concept';
}

function buildLocalConcept(prompt, title, type = detectConceptType(prompt)) {
  const text = prompt.toLowerCase();
  const palette = [
    [/\bred\b/, 0xd94843], [/\bblue\b/, 0x4289d2], [/\bgreen\b/, 0x52a879],
    [/\byellow\b/, 0xe0b342], [/\bwhite\b/, 0xe7ebe8], [/\bblack\b/, 0x20282d],
    [/\bpurple\b/, 0x915cc7], [/\borange\b/, 0xe47737], [/\bpink\b/, 0xd96b97],
    [/\bwood(en)?\b/, 0x8b5a36],
  ];
  const color = palette.find(([pattern]) => pattern.test(text))?.[1] || 0x4ba9a1;
  const body = conceptMaterial(color);
  const trim = materials.bright;
  const dark = materials.dark;
  const glass = conceptMaterial(0x17333a, 0.45, 0.2);
  const glow = materials.glow;
  const organRed = conceptMaterial(0xc4494c, 0.08, 0.78);
  const organPink = conceptMaterial(0xd8787c, 0.08, 0.8);
  const organBrown = conceptMaterial(0x895143, 0.06, 0.86);

  if (type === 'human-body') {
    const shell = new THREE.MeshStandardMaterial({ color: 0x87b9b5, roughness: 0.5, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const bone = conceptMaterial(0xd2c9ad, 0.08, 0.82);
    addConceptPart('body-outline', 'Transparent body outline', [0, 0.05, 0], [0, 0.1, -0.7], 'Cutaway silhouette showing the major structures inside; not a medical model.', (group) => {
      addConceptSphere(group, 0.3, [0, 1.35, 0], shell);
      addConceptSphere(group, 0.5, [0, 0.55, 0], shell);
      addConceptSphere(group, 0.36, [0, -0.02, 0], shell);
      for (const side of [-1, 1]) {
        addCylinder(group, 0.12, 0.72, [side * 0.61, 0.45, 0], shell, [0, 1, 0]);
        addCylinder(group, 0.1, 0.66, [side * 0.62, -0.45, 0], shell, [0, 1, 0]);
        addCylinder(group, 0.15, 0.72, [side * 0.25, -0.95, 0], shell, [0, 1, 0]);
      }
    });
    addConceptPart('skull', 'Skull and jaw', [0, 0, 0], [0, 0.65, 0.3], 'Simplified skull, jaw, and eye openings.', (group) => {
      addConceptSphere(group, 0.31, [0, 0.1, 0], bone);
      addBox(group, [0.3, 0.15, 0.24], [0, -0.19, 0.11], bone, false);
      for (const x of [-0.12, 0.12]) addConceptSphere(group, 0.065, [x, 0.08, 0.25], dark);
      addCylinder(group, 0.035, 0.23, [0, 0.05, 0.29], bone, [0, 1, 0], 16);
    });
    addConceptPart('spine', 'Spine and vertebrae', [0, 0.15, -0.12], [0, 0.25, -0.35], 'A row of stylized vertebrae running from the neck to the pelvis.', (group) => {
      for (let index = 0; index < 16; index++) {
        const y = 0.98 - index * 0.11;
        addConceptSphere(group, index < 7 ? 0.055 : 0.07, [0, y, 0], bone);
      }
      addConceptSphere(group, 0.12, [0, 0.06, 0], bone);
    });
    addConceptPart('rib-cage', 'Rib cage', [0, 0.33, 0], [0, 0.5, 0.1], 'Paired curved ribs protect the chest cavity in this simplified cutaway.', (group) => {
      for (let level = 0; level < 7; level++) {
        const y = 0.75 - level * 0.13;
        for (const side of [-1, 1]) {
          addTube(group, [[0, y, 0], [side * 0.24, y + 0.04, 0.12], [side * 0.43, y - 0.03, 0.12], [side * 0.48, y - 0.12, 0]], 0.025, bone);
        }
      }
    });
    addConceptPart('organs', 'Heart, lungs, and abdominal organs', [0, 0.25, 0.08], [0.2, 0.45, 0.55], 'Major organ forms are placed for learning context; shapes and locations are illustrative.', (group) => {
      addConceptSphere(group, 0.2, [-0.18, 0.38, 0.08], organPink);
      addConceptSphere(group, 0.2, [0.18, 0.38, 0.08], organPink);
      addConceptSphere(group, 0.14, [0, 0.34, 0.2], organRed);
      addConceptSphere(group, 0.24, [0.18, -0.05, 0.02], organBrown);
      addConceptSphere(group, 0.19, [-0.13, -0.23, 0.06], organPink);
      const intestine = new THREE.Mesh(new THREE.TorusKnotGeometry(0.17, 0.05, 80, 8, 2, 3), organPink.clone());
      intestine.scale.set(1.15, 0.8, 0.72); intestine.position.set(0, -0.38, 0.1); group.add(intestine);
    });
    addConceptPart('pelvis', 'Pelvis', [0, -0.52, 0], [0, -0.35, 0.2], 'Simplified pelvic girdle joining the spine to both legs.', (group) => {
      addConceptSphere(group, 0.28, [0, 0, 0], bone);
      for (const side of [-1, 1]) addTube(group, [[0, 0.08, 0], [side * 0.24, 0.02, 0.12], [side * 0.34, -0.22, 0.06], [side * 0.2, -0.3, 0]], 0.075, bone);
    });
    addConceptPart('arms', 'Arms and hands', [0, 0, 0], [0.9, 0, 0], 'Upper arms, forearms, and simple hand shapes.', (group) => {
      for (const side of [-1, 1]) {
        addCylinder(group, 0.09, 0.48, [side * 0.48, 0.48, 0], bone, [side * 0.4, -1, 0]);
        addConceptSphere(group, 0.09, [side * 0.69, 0.22, 0], bone);
        addCylinder(group, 0.075, 0.42, [side * 0.75, -0.02, 0], bone, [side * 0.15, -1, 0]);
        addConceptSphere(group, 0.105, [side * 0.79, -0.25, 0.02], bone);
        for (let finger = 0; finger < 4; finger++) addCylinder(group, 0.018, 0.12, [side * (0.7 + finger * 0.055), -0.33, 0.05], bone, [0, -1, 0], 12);
      }
    });
    addConceptPart('legs', 'Legs and feet', [0, -0.95, 0], [0, -0.8, 0], 'Stylized thigh, lower-leg, ankle, and foot bone groups.', (group) => {
      for (const side of [-1, 1]) {
        addCylinder(group, 0.105, 0.63, [side * 0.21, 0.23, 0], bone, [0, -1, 0]);
        addConceptSphere(group, 0.09, [side * 0.21, -0.11, 0.02], bone);
        addCylinder(group, 0.075, 0.63, [side * 0.21, -0.42, 0.02], bone, [0, -1, 0]);
        addBox(group, [0.17, 0.12, 0.38], [side * 0.21, -0.81, 0.16], bone, false);
      }
    });
    addConceptPart('circulation', 'Heart and major blood vessels', [0, 0.08, 0.13], [0.65, 0.4, 0.5], 'Large vessel paths connect the heart region with the limbs; not a complete vascular map.', (group) => {
      addTube(group, [[0, 0.62, 0.1], [0, 0.34, 0.12], [0, -0.28, 0.1], [0, -0.72, 0.08]], 0.045, organRed);
      for (const side of [-1, 1]) {
        addTube(group, [[0, 0.38, 0.12], [side * 0.3, 0.45, 0.12], [side * 0.7, 0.1, 0.08], [side * 0.78, -0.3, 0.08]], 0.025, organRed);
        addTube(group, [[0, -0.55, 0.08], [side * 0.18, -0.73, 0.1], [side * 0.22, -1.2, 0.08]], 0.025, materials.bright);
      }
    });
    addConceptPart('nervous-system', 'Brain and spinal nerves', [0, 0.58, -0.1], [0.4, 0.5, -0.4], 'A simplified brain and branching nerve paths; small nerves are omitted.', (group) => {
      addConceptSphere(group, 0.2, [0, 0.83, 0.02], materials.glow);
      addTube(group, [[0, 0.67, 0.02], [0, 0.36, 0.03], [0, -0.15, 0.02], [0, -0.65, 0.02]], 0.035, materials.glow);
      for (const side of [-1, 1]) {
        addTube(group, [[0, 0.43, 0.02], [side * 0.35, 0.33, 0.04], [side * 0.74, -0.1, 0.02]], 0.02, materials.glow);
        addTube(group, [[0, -0.32, 0.02], [side * 0.19, -0.64, 0.02], [side * 0.23, -1.13, 0.02]], 0.02, materials.glow);
      }
    });
  } else if (type === 'ear') {
    const cartilage = conceptMaterial(0xb98277, 0.02, 0.72);
    const innerCartilage = conceptMaterial(0x754642, 0.03, 0.76);
    const membrane = conceptMaterial(0xd58c7d, 0.02, 0.56);
    const ossicle = conceptMaterial(0xe2cfad, 0.12, 0.5);
    const nerve = conceptMaterial(0xe9c968, 0.02, 0.7);
    addConceptPart('pinna', 'Auricle (pinna)', [-0.95, 0.05, 0], [-0.85, 0.1, 0], 'Outer-ear cartilage gathers sound. The shell, helix, antihelix, concha, and tragus are simplified; exact anatomy varies between people.', (group) => {
      const shell = addConceptSphere(group, 0.47, [0, 0, 0], cartilage);
      shell.scale.set(0.57, 1.02, 0.2);
      const concha = addConceptSphere(group, 0.18, [0.08, -0.04, 0.18], innerCartilage);
      concha.scale.set(0.68, 1.12, 0.42);
      addTube(group, [[-0.06, -0.72, 0.18], [-0.28, -0.48, 0.2], [-0.28, 0.06, 0.21], [-0.12, 0.56, 0.19], [0.12, 0.72, 0.16], [0.29, 0.48, 0.16]], 0.055, cartilage);
      addTube(group, [[-0.1, -0.45, 0.25], [0.07, -0.17, 0.26], [0.08, 0.2, 0.25], [-0.05, 0.45, 0.22]], 0.045, membrane);
      addConceptSphere(group, 0.095, [0.25, -0.18, 0.27], cartilage);
    });
    addConceptPart('ear-canal', 'External auditory canal', [-0.18, -0.04, 0], [0.08, 0, 0], 'Curved passage that carries pressure waves from the pinna toward the tympanic membrane. The length and shape are illustrative.', (group) => {
      addTube(group, [[-0.2, 0, 0], [0.02, -0.02, 0], [0.28, 0.03, 0], [0.5, 0.02, 0]], 0.13, innerCartilage);
      addTube(group, [[-0.2, 0, 0.1], [0.02, -0.02, 0.1], [0.28, 0.03, 0.1], [0.5, 0.02, 0.1]], 0.075, membrane);
    });
    addConceptPart('eardrum', 'Tympanic membrane', [0.42, -0.02, 0], [0.6, 0.2, 0], 'Thin membrane that vibrates when sound pressure reaches it and transfers motion to the ossicles.', (group) => {
      const drum = addCylinder(group, 0.245, 0.045, [0, 0, 0], membrane, [1, 0, 0], 36);
      drum.rotation.z = -0.22;
      addCylinder(group, 0.045, 0.06, [0.04, 0.035, 0.02], ossicle, [1, 0, 0], 18);
    });
    addConceptPart('malleus', 'Malleus (hammer)', [0.66, 0.13, 0.06], [0.62, 0.43, 0], 'First middle-ear ossicle. Its handle attaches to the tympanic membrane and its head meets the incus.', (group) => {
      addConceptSphere(group, 0.085, [0, 0.1, 0], ossicle);
      addCylinder(group, 0.035, 0.29, [0, -0.05, 0], ossicle, [0, 1, 0], 16);
      addConceptSphere(group, 0.055, [0, -0.2, 0], ossicle);
    });
    addConceptPart('incus', 'Incus (anvil)', [0.91, 0.08, 0.08], [0.95, 0.24, 0], 'Middle ossicle that links the malleus to the stapes; the model enlarges it for visibility.', (group) => {
      addConceptSphere(group, 0.09, [0, 0.07, 0], ossicle);
      addCylinder(group, 0.03, 0.23, [0.03, -0.07, 0], ossicle, [0, 1, 0], 16);
      addCylinder(group, 0.028, 0.17, [-0.04, 0.13, 0], ossicle, [0, 0, 1], 16);
    });
    addConceptPart('stapes', 'Stapes (stirrup)', [1.12, -0.03, 0.06], [1.15, -0.12, 0], 'Smallest ossicle. Its footplate couples the ossicle chain to the oval window of the inner ear.', (group) => {
      addConceptSphere(group, 0.055, [0, 0.12, 0], ossicle);
      for (const side of [-1, 1]) addCylinder(group, 0.022, 0.2, [side * 0.075, 0.02, 0], ossicle, [0, 1, 0], 14);
      addBox(group, [0.19, 0.035, 0.06], [0, -0.1, 0], ossicle, false);
    });
    addConceptPart('cochlea', 'Cochlea', [1.62, -0.18, 0], [1.35, -0.3, 0.2], 'Spiral inner-ear structure. Hair cells along its fluid-filled chambers convert vibration into signals; fine internal anatomy is not shown.', (group) => {
      const points = [];
      for (let index = 0; index <= 100; index++) {
        const t = index / 100;
        const angle = t * Math.PI * 4.7;
        const radius = 0.035 + (1 - t) * 0.2;
        points.push([Math.cos(angle) * radius, Math.sin(angle) * radius, 0]);
      }
      addTube(group, points, 0.055, cartilage);
      addTube(group, [[-0.25, -0.07, 0], [-0.13, 0.12, 0], [0.03, 0.02, 0], [0.19, -0.05, 0]], 0.022, nerve);
    });
    addConceptPart('vestibular-system', 'Vestibule and semicircular canals', [1.52, 0.62, 0], [1.2, 0.84, -0.12], 'Vestibular organs sense head rotation and linear acceleration for balance. Three loop planes are schematic and not to scale.', (group) => {
      addConceptSphere(group, 0.18, [0, -0.06, 0], membrane);
      const loops = [
        { rotation: [0, 0, 0], position: [-0.05, 0.2, 0] },
        { rotation: [Math.PI / 2, 0, 0.3], position: [0, 0.2, 0.06] },
        { rotation: [0.3, Math.PI / 2, 0], position: [0.06, 0.2, 0] },
      ];
      for (const loop of loops) {
        const canal = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 12, 36), cartilage.clone());
        canal.rotation.set(...loop.rotation);
        canal.position.set(...loop.position);
        group.add(canal);
      }
    });
    addConceptPart('auditory-nerve', 'Auditory nerve', [2.04, -0.2, 0], [1.9, -0.42, 0], 'Bundle carrying encoded hearing signals from the cochlea toward the brainstem. Microscopic fibers are not modeled.', (group) => {
      for (let index = 0; index < 7; index++) {
        const offset = (index - 3) * 0.035;
        addTube(group, [[0, offset, 0], [0.2, offset * 1.2, 0.02], [0.42, offset * 1.8, 0.04], [0.66, offset * 2.2, 0.05]], 0.015, nerve);
      }
    });
  } else if (type === 'dam') {
    const water = new THREE.MeshStandardMaterial({ color: 0x277f98, roughness: 0.22, metalness: 0.28, transparent: true, opacity: 0.68 });
    addConceptPart('reservoir', 'Reservoir', [0, 0.7, -0.65], [0, 0.75, -0.65], 'Upstream reservoir surface and water volume; capacity and water level are illustrative.', (group) => {
      addBox(group, [2.35, 0.12, 1.25], [0, 0, 0], water, false);
      for (let index = 0; index < 5; index++) addTube(group, [[-0.95 + index * 0.42, 0.09, -0.46], [-0.75 + index * 0.42, 0.1, 0.05]], 0.012, materials.bright);
    });
    addConceptPart('dam-wall', 'Concrete dam wall', [0, 0.05, 0], [0, 0.25, 0], 'Main gravity-style wall block, drawn schematically and without site-specific dimensions.', (group) => {
      addBox(group, [2.35, 1.25, 0.5], [0, 0, 0], body);
      addBox(group, [2.05, 0.1, 0.58], [0, 0.68, 0], trim, false);
      for (const x of [-0.75, 0, 0.75]) addBox(group, [0.035, 1.1, 0.52], [x, 0, 0], dark, false);
    });
    addConceptPart('abutments', 'Side abutments and valley', [0, -0.04, 0], [1.05, 0, 0.3], 'Simplified valley sides that support and connect to the dam structure.', (group) => {
      for (const side of [-1, 1]) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), materials.case.clone());
        rock.scale.set(1.2, 1.4, 1.05); rock.position.set(side * 1.28, 0.2, -0.05); rock.castShadow = true; group.add(rock);
      }
    });
    addConceptPart('spillway', 'Spillway and gates', [0, 0.14, 0.3], [0.2, 0.7, 0.45], 'Overflow gates and a simplified downstream discharge path.', (group) => {
      addBox(group, [1.55, 0.1, 0.65], [0, 0.56, 0.2], trim, false);
      for (let gate = 0; gate < 4; gate++) addBox(group, [0.11, 0.42, 0.18], [-0.58 + gate * 0.39, 0.29, 0.24], dark, false);
      for (const x of [-0.58, -0.19, 0.2, 0.59]) addTube(group, [[x, 0.08, 0.48], [x + 0.1, -0.15, 0.78], [x + 0.18, -0.4, 1.08]], 0.045, water);
    });
    addConceptPart('intake', 'Intake tower and screens', [-0.73, 0.31, -0.3], [0, 0.65, -0.4], 'Water intake tower and coarse screen bars.', (group) => {
      addCylinder(group, 0.22, 0.9, [0, 0.18, 0], trim, [0, 1, 0], 28);
      for (let index = 0; index < 6; index++) addBox(group, [0.025, 0.42, 0.025], [-0.14 + index * 0.056, -0.1, 0.2], dark, false);
      addBox(group, [0.48, 0.06, 0.48], [0, 0.66, 0], dark, false);
    });
    addConceptPart('penstocks', 'Penstocks and valves', [0.42, -0.15, 0.28], [0.8, -0.2, 0.4], 'Pressure conduits from the intake toward the powerhouse; routing is schematic.', (group) => {
      for (const x of [-0.12, 0.12]) {
        addTube(group, [[x - 0.45, 0.62, -0.55], [x - 0.3, 0.2, 0.1], [x, -0.28, 0.64], [x + 0.15, -0.42, 0.88]], 0.065, materials.bright);
        addCylinder(group, 0.105, 0.07, [x, -0.31, 0.7], organRed, [0, 0, 1], 20);
      }
    });
    addConceptPart('powerhouse', 'Powerhouse', [0.68, -0.47, 0.78], [0.85, -0.4, 0.5], 'Building that houses the illustrative turbine-generator set.', (group) => {
      addBox(group, [1.0, 0.5, 0.7], [0, 0, 0], body);
      addBox(group, [0.8, 0.08, 0.75], [0, 0.3, 0], trim, false);
      addBox(group, [0.52, 0.3, 0.04], [0, -0.05, 0.37], glass, false);
      addBox(group, [0.12, 0.28, 0.05], [-0.36, -0.1, 0.38], dark, false);
    });
    addConceptPart('turbine-generator', 'Turbine and generator', [0.68, -0.49, 0.7], [0.95, -0.2, 0.7], 'Simplified runner, shaft, and generator forms. Output is not simulated.', (group) => {
      addCylinder(group, 0.22, 0.42, [-0.23, 0, 0], materials.copper, [1, 0, 0]);
      addCylinder(group, 0.18, 0.45, [0.22, 0, 0], trim, [1, 0, 0]);
      addCylinder(group, 0.08, 0.96, [0, 0, 0], dark, [1, 0, 0]);
      for (let blade = 0; blade < 7; blade++) {
        const angle = blade * Math.PI * 2 / 7;
        addBox(group, [0.06, 0.2, 0.045], [-0.34, Math.cos(angle) * 0.18, Math.sin(angle) * 0.18], materials.glow, false).rotation.x = angle;
      }
    });
    addConceptPart('tailrace', 'Tailrace and downstream flow', [0.2, -0.9, 1.1], [0.1, -0.5, 0.8], 'Water channel leaving the powerhouse and returning to the river.', (group) => {
      addBox(group, [2.3, 0.09, 0.9], [0, 0, 0], water, false);
      for (let row = 0; row < 4; row++) addTube(group, [[-0.95, 0.055, -0.25 + row * 0.16], [0.95, 0.055, -0.25 + row * 0.16]], 0.012, materials.bright);
    });
    addConceptPart('foundation', 'Foundation and bedrock', [0, -0.85, 0.1], [0, -0.8, -0.1], 'Schematic bedrock base beneath the dam and outlet structures.', (group) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.25, 1.65), materials.case.clone());
      base.position.y = -0.05; base.castShadow = true; group.add(base);
    });
    addConceptPart('transmission', 'Switchyard and transmission lines', [0.97, -0.03, -0.4], [1, 0.5, -0.5], 'Small schematic switchyard and outgoing high-voltage lines.', (group) => {
      for (const x of [-0.25, 0, 0.25]) {
        addBox(group, [0.035, 0.65, 0.035], [x, 0, 0], trim, false);
        addBox(group, [0.3, 0.035, 0.035], [x, 0.25, 0], trim, false);
      }
      addTube(group, [[0.25, 0.28, 0], [0.55, 0.38, -0.05], [0.88, 0.3, -0.1]], 0.018, materials.glow);
    });
  } else if (type === 'nuclear-reactor') {
    const vessel = conceptMaterial(0x52656b, 0.68, 0.31);
    const coolant = new THREE.MeshStandardMaterial({ color: 0x3c9da5, emissive: 0x0d4446, emissiveIntensity: 0.35, metalness: 0.36, roughness: 0.32 });
    addConceptPart('foundation', 'Containment foundation', [0, -0.8, 0], [0, -0.7, 0], 'Large structural base for the simplified plant assembly.', (group) => {
      addCylinder(group, 1.0, 0.2, [0, 0, 0], dark, [0, 1, 0], 48);
      addCylinder(group, 0.9, 0.07, [0, 0.14, 0], trim, [0, 1, 0], 48);
    });
    addConceptPart('containment', 'Containment building', [0, 0.42, 0], [0, 0.7, 0], 'A high-level containment outline; shape and wall details are schematic.', (group) => {
      addCylinder(group, 0.77, 1.2, [0, -0.1, 0], body, [0, 1, 0], 40);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.77, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), body.clone());
      dome.position.y = 0.5; dome.castShadow = true; group.add(dome);
      addBox(group, [0.3, 0.38, 0.06], [0, -0.48, 0.76], dark, false);
    });
    addConceptPart('reactor-vessel', 'Reactor pressure vessel', [0, 0.1, 0], [0.1, 0.45, 0.3], 'Illustrative pressure vessel inside containment; no plant-specific design values.', (group) => {
      addCylinder(group, 0.34, 0.95, [0, 0, 0], vessel, [0, 1, 0], 36);
      addConceptSphere(group, 0.34, [0, 0.48, 0], vessel);
      addConceptSphere(group, 0.34, [0, -0.48, 0], vessel);
      addCylinder(group, 0.24, 0.18, [0, 0.56, 0], materials.bright, [0, 1, 0], 28);
    });
    addConceptPart('reactor-core', 'Core and fuel assembly region', [0, 0.04, 0], [0, 0.15, 0.1], 'A small central core symbol; fuel assembly geometry is intentionally not represented.', (group) => {
      addCylinder(group, 0.22, 0.54, [0, 0, 0], materials.copper, [0, 1, 0], 28);
      for (let index = 0; index < 9; index++) {
        const x = (index % 3 - 1) * 0.11;
        const z = (Math.floor(index / 3) - 1) * 0.11;
        addCylinder(group, 0.025, 0.46, [x, 0.02, z], materials.glow, [0, 1, 0], 12);
      }
    });
    addConceptPart('control-rods', 'Control rod drives', [0, 0.69, 0], [0, 0.8, 0], 'Simplified drive assemblies above the vessel; operation is not animated.', (group) => {
      for (let index = 0; index < 7; index++) {
        const x = (index % 3 - 1) * 0.15;
        const z = (Math.floor(index / 3) - 1) * 0.15;
        addCylinder(group, 0.035, 0.28, [x, 0, z], trim, [0, 1, 0], 14);
        addCylinder(group, 0.055, 0.08, [x, 0.16, z], materials.copper, [0, 1, 0], 14);
      }
    });
    addConceptPart('steam-generators', 'Steam generators', [0.78, 0.12, 0], [0.85, 0.35, 0], 'Two heat-exchanger vessel forms connected to the primary loop.', (group) => {
      for (const x of [-0.2, 0.2]) {
        addCylinder(group, 0.16, 0.74, [x, 0, 0], vessel, [0, 1, 0], 24);
        addConceptSphere(group, 0.16, [x, 0.37, 0], vessel);
        addConceptSphere(group, 0.16, [x, -0.37, 0], vessel);
      }
    });
    addConceptPart('coolant-loop', 'Primary coolant loop and pumps', [0.38, -0.05, 0.15], [0.95, -0.1, 0.4], 'Schematic piping loop and pump forms; flow conditions are not simulated.', (group) => {
      for (const side of [-1, 1]) {
        addTube(group, [[0, 0.35, 0], [side * 0.35, 0.38, 0], [side * 0.56, 0.1, 0], [side * 0.3, -0.2, 0]], 0.045, coolant);
        addCylinder(group, 0.12, 0.16, [side * 0.3, -0.22, 0], materials.copper, [0, 1, 0], 20);
        addTube(group, [[side * 0.3, -0.3, 0], [side * 0.42, -0.46, 0], [0, -0.42, 0]], 0.045, coolant);
      }
    });
    addConceptPart('turbine', 'Steam turbine', [0, -0.45, 0.82], [0, -0.35, 0.8], 'A simplified turbine train outside the containment building.', (group) => {
      for (const [x, radius, length] of [[-0.38, 0.2, 0.34], [0.08, 0.15, 0.28], [0.42, 0.11, 0.2]]) addCylinder(group, radius, length, [x, 0, 0], trim, [1, 0, 0], 28);
      addCylinder(group, 0.045, 1.05, [0.08, 0, 0], dark, [1, 0, 0], 18);
    });
    addConceptPart('generator', 'Electrical generator', [0.7, -0.43, 0.82], [0.95, -0.2, 0.7], 'Generator casing linked to the turbine shaft; electrical output is not simulated.', (group) => {
      addCylinder(group, 0.28, 0.45, [0, 0, 0], body, [1, 0, 0], 32);
      addCylinder(group, 0.18, 0.08, [0.25, 0, 0], materials.glow, [1, 0, 0], 24);
      for (let index = 0; index < 8; index++) addBox(group, [0.03, 0.48, 0.07], [-0.1, 0, -0.23 + index * 0.065], trim, false);
    });
    addConceptPart('condenser', 'Condenser and feedwater', [0.3, -0.85, 0.8], [0.35, -0.75, 0.7], 'A condenser block and return line linking the secondary cycle at a high level.', (group) => {
      addBox(group, [0.75, 0.32, 0.5], [0, 0, 0], vessel);
      for (let index = 0; index < 6; index++) addTube(group, [[-0.28 + index * 0.11, -0.12, -0.2], [-0.28 + index * 0.11, 0.12, 0.2]], 0.018, materials.glow);
    });
    addConceptPart('cooling', 'Cooling towers and heat rejection', [-0.92, -0.38, 0], [-1, -0.3, -0.35], 'Two stylized cooling towers show heat rejection; they are not to scale.', (group) => {
      for (const x of [-0.2, 0.2]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.9, 32, 1, true), materials.case.clone());
        tower.position.set(x, 0, 0); tower.castShadow = true; group.add(tower);
        addBox(group, [0.45, 0.06, 0.45], [x, -0.45, 0], trim, false);
        const steam = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 12), new THREE.MeshBasicMaterial({ color: 0x8ae5de, transparent: true, opacity: 0.25 }));
        steam.scale.set(1, 1.45, 1); steam.position.set(x, 0.62, 0); group.add(steam);
      }
    });
  } else if (type === 'car') {
    addConceptPart('body', 'Body shell', [0, 0.05, 0], [0, 0.4, 0], 'Main body and lower chassis.', (group) => {
      addBox(group, [2.5, 0.46, 1.2], [0, -0.18, 0], body);
      addBox(group, [1.14, 0.08, 1.05], [0, -0.44, 0], dark, false);
      addBox(group, [0.36, 0.17, 0.42], [1.28, -0.06, 0], trim, false);
    });
    addConceptPart('cabin', 'Cabin and windows', [0, 0.22, 0], [0, 0.8, 0], 'Raised roof and dark window panels.', (group) => {
      addBox(group, [1.32, 0.66, 1.02], [-0.1, 0.39, 0], body);
      addBox(group, [1.12, 0.43, 1.045], [-0.12, 0.43, 0], glass, false);
      addBox(group, [1.3, 0.07, 1.05], [-0.1, 0.77, 0], body, false);
    });
    addConceptPart('wheels', 'Four wheels', [0, 0, 0], [0, -0.7, 0], 'Four wheels with simple hub details.', (group) => {
      for (const x of [-0.82, 0.82]) for (const z of [-0.67, 0.67]) {
        addCylinder(group, 0.32, 0.2, [x, -0.43, z], dark, [0, 0, 1], 32);
        addCylinder(group, 0.16, 0.215, [x, -0.43, z * 1.01], trim, [0, 0, 1], 24);
      }
    });
    addConceptPart('lights', 'Lights and trim', [0, 0, 0], [1.1, 0, 0], 'Headlights and accent trim.', (group) => {
      for (const z of [-0.4, 0.4]) {
        addConceptSphere(group, 0.09, [1.27, -0.12, z], glow);
        addBox(group, [0.2, 0.09, 0.08], [-1.27, -0.15, z], trim, false);
      }
    });
  } else if (type === 'chair') {
    addConceptPart('seat', 'Seat', [0, 0, 0], [0, 0.45, 0], 'Seat platform and cushion.', (group) => {
      addBox(group, [1.22, 0.2, 1.1], [0, 0, 0], body);
      addBox(group, [1.12, 0.1, 1.0], [0, 0.15, 0], trim, false);
    });
    addConceptPart('back', 'Back rest', [0, 0, 0], [0, 0.75, -0.25], 'Tall chair back.', (group) => {
      addBox(group, [1.18, 1.18, 0.16], [0, 0.65, -0.48], body);
    });
    addConceptPart('legs', 'Four legs', [0, 0, 0], [0, -0.7, 0], 'Four supporting legs.', (group) => {
      for (const x of [-0.48, 0.48]) for (const z of [-0.39, 0.39]) addBox(group, [0.13, 0.9, 0.13], [x, -0.54, z], trim, false);
    });
  } else if (type === 'table') {
    addConceptPart('top', 'Table top', [0, 0, 0], [0, 0.5, 0], 'Flat tabletop.', (group) => addBox(group, [2, 0.18, 1.3], [0, 0.45, 0], body));
    addConceptPart('supports', 'Legs and frame', [0, 0, 0], [0, -0.8, 0], 'Supporting legs and frame.', (group) => {
      for (const x of [-0.78, 0.78]) for (const z of [-0.48, 0.48]) addBox(group, [0.13, 1.2, 0.13], [x, -0.23, z], trim, false);
      addBox(group, [1.7, 0.09, 0.09], [0, -0.28, 0], dark, false);
    });
  } else if (type === 'lamp') {
    addConceptPart('base', 'Base', [0, -0.55, 0], [0, -0.4, 0], 'Weighted round base.', (group) => {
      addCylinder(group, 0.55, 0.16, [0, 0, 0], body, [0, 1, 0], 48);
      addCylinder(group, 0.32, 0.06, [0, 0.1, 0], trim, [0, 1, 0], 40);
    });
    addConceptPart('arm', 'Stem and arm', [0, 0, 0], [0.6, 0.15, 0], 'Simple upright lamp stem.', (group) => {
      addCylinder(group, 0.065, 1.38, [0, 0.16, 0], trim, [0, 1, 0]);
      addCylinder(group, 0.07, 0.72, [0.25, 0.88, 0], body, [1, 0, 0]);
    });
    addConceptPart('shade', 'Shade', [0, 0.9, 0], [0, 0.7, 0], 'Wide light shade and diffuser.', (group) => {
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.56, 36, 1, true), body.clone());
      shade.position.set(0.58, 0.23, 0); shade.castShadow = true; group.add(shade);
      addCylinder(group, 0.45, 0.035, [0.58, -0.06, 0], glow, [0, 1, 0], 36);
    });
  } else if (type === 'mug') {
    addConceptPart('cup', 'Cup body', [0, 0, 0], [0, 0.1, 0], 'Open cup body.', (group) => {
      addCylinder(group, 0.5, 1.05, [0, 0, 0], body, [0, 1, 0], 44);
      addCylinder(group, 0.38, 0.025, [0, 0.52, 0], dark, [0, 1, 0], 44);
    });
    addConceptPart('handle', 'Handle', [0.49, 0, 0], [0.8, 0, 0], 'Loop handle.', (group) => {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.075, 14, 32), body.clone());
      handle.rotation.y = Math.PI / 2; handle.position.set(0.02, 0, 0); group.add(handle);
    });
  } else if (type === 'bottle') {
    addConceptPart('bottle', 'Bottle body', [0, 0, 0], [0, 0.25, 0], 'Main bottle container.', (group) => addCylinder(group, 0.43, 1.3, [0, -0.1, 0], body, [0, 1, 0], 40));
    addConceptPart('neck', 'Neck and cap', [0, 0.68, 0], [0, 0.7, 0], 'Neck and screw cap.', (group) => {
      addCylinder(group, 0.2, 0.3, [0, 0, 0], body, [0, 1, 0], 32);
      addCylinder(group, 0.23, 0.18, [0, 0.23, 0], trim, [0, 1, 0], 32);
    });
  } else if (type === 'phone') {
    addConceptPart('phone-body', 'Phone body', [0, 0, 0], [0, 0, 0.35], 'Slim rounded phone casing.', (group) => addBox(group, [1.05, 0.12, 1.95], [0, 0, 0], body));
    addConceptPart('screen', 'Screen', [0, 0.07, 0], [0, 0.25, 0], 'Front display surface.', (group) => {
      addBox(group, [0.91, 0.025, 1.68], [0, 0, 0], glass, false);
      addBox(group, [0.24, 0.03, 0.025], [0, 0, 0.82], glow, false);
    });
    addConceptPart('camera', 'Camera and controls', [0, 0.09, -0.68], [0, 0.5, -0.2], 'Camera lenses and side buttons.', (group) => {
      addConceptSphere(group, 0.07, [-0.34, 0.01, 0], dark);
      addConceptSphere(group, 0.07, [-0.16, 0.01, 0], dark);
      addBox(group, [0.05, 0.11, 0.23], [0.54, 0, 0.1], trim, false);
    });
  } else if (type === 'laptop') {
    addConceptPart('base', 'Keyboard base', [0, 0, 0], [0, -0.3, 0], 'Keyboard deck and lower case.', (group) => {
      addBox(group, [1.85, 0.12, 1.2], [0, -0.42, 0], body);
      for (let row = 0; row < 3; row++) for (let key = 0; key < 9; key++) addBox(group, [0.12, 0.018, 0.09], [-0.72 + key * 0.18, -0.345, -0.25 + row * 0.16], trim, false);
    });
    addConceptPart('display', 'Display', [0, 0, -0.52], [0, 0.7, 0], 'Upright display panel.', (group) => {
      addBox(group, [1.85, 1.25, 0.1], [0, 0.15, 0], body);
      addBox(group, [1.65, 1.05, 0.025], [0, 0.15, 0.065], glass, false);
      addBox(group, [1.4, 0.03, 0.035], [0, 0.17, 0.09], glow, false);
    });
  } else if (type === 'house') {
    addConceptPart('walls', 'Main structure', [0, 0, 0], [0, 0, 0], 'Simple house walls.', (group) => {
      addBox(group, [1.8, 1.35, 1.55], [0, -0.1, 0], body);
      addBox(group, [0.4, 0.82, 0.055], [0, -0.37, 0.8], trim, false);
    });
    addConceptPart('roof', 'Roof', [0, 0.74, 0], [0, 0.8, 0], 'Simple pitched roof form.', (group) => {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.28, 0.9, 4), materials.copper.clone());
      roof.rotation.y = Math.PI / 4; roof.position.y = 0.08; roof.castShadow = true; group.add(roof);
    });
    addConceptPart('windows', 'Windows', [0, 0, 0], [0.7, 0.3, 0.5], 'Front window panels.', (group) => {
      for (const x of [-0.56, 0.56]) {
        addBox(group, [0.43, 0.43, 0.04], [x, 0.12, 0.8], glass, false);
        addBox(group, [0.46, 0.045, 0.06], [x, 0.12, 0.82], trim, false);
        addBox(group, [0.045, 0.46, 0.06], [x, 0.12, 0.82], trim, false);
      }
    });
  } else if (type === 'tree') {
    addConceptPart('trunk', 'Trunk', [0, 0, 0], [0, -0.4, 0], 'Central trunk or stem.', (group) => addCylinder(group, 0.16, 1.25, [0, -0.35, 0], materials.copper, [0, 1, 0], 24));
    addConceptPart('canopy', 'Leaves', [0, 0.55, 0], [0, 0.7, 0], 'Leaf canopy built from rounded clusters.', (group) => {
      for (const [x, y, z, radius] of [[0, 0.2, 0, 0.56], [-0.38, -0.06, 0.02, 0.42], [0.36, -0.08, -0.04, 0.43], [0, -0.18, 0.3, 0.4]]) addConceptSphere(group, radius, [x, y, z], body);
    });
  } else if (type === 'robot') {
    addConceptPart('torso', 'Torso', [0, 0, 0], [0, 0, 0], 'Central robot body.', (group) => {
      addBox(group, [0.9, 1.0, 0.5], [0, 0, 0], body);
      addBox(group, [0.48, 0.22, 0.04], [0, 0.16, 0.28], glow, false);
    });
    addConceptPart('head', 'Head', [0, 0.78, 0], [0, 0.7, 0], 'Head and glowing eyes.', (group) => {
      addBox(group, [0.76, 0.55, 0.55], [0, 0.05, 0], trim);
      for (const x of [-0.18, 0.18]) addConceptSphere(group, 0.07, [x, 0.07, 0.3], glow);
    });
    addConceptPart('arms', 'Arms', [0, 0, 0], [0.75, 0, 0], 'Two simple articulated arms.', (group) => {
      for (const x of [-0.65, 0.65]) {
        addCylinder(group, 0.12, 0.76, [x, 0, 0], trim, [0, 1, 0], 24);
        addConceptSphere(group, 0.16, [x, -0.42, 0], body);
      }
    });
    addConceptPart('legs', 'Legs', [0, -0.85, 0], [0, -0.7, 0], 'Two supporting legs and feet.', (group) => {
      for (const x of [-0.25, 0.25]) {
        addBox(group, [0.2, 0.72, 0.22], [x, -0.15, 0], body, false);
        addBox(group, [0.32, 0.16, 0.45], [x, -0.58, 0.1], trim, false);
      }
    });
  } else if (type === 'gear') {
    addConceptPart('gear', 'Gear wheel', [0, 0, 0], [0, 0.2, 0], 'Toothed gear body.', (group) => {
      addCylinder(group, 0.68, 0.22, [0, 0, 0], body, [0, 1, 0], 48);
      for (let index = 0; index < 12; index++) {
        const angle = index * Math.PI / 6;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.18), body.clone());
        tooth.position.set(Math.cos(angle) * 0.7, 0, Math.sin(angle) * 0.7); tooth.rotation.y = -angle; group.add(tooth);
      }
      addCylinder(group, 0.23, 0.27, [0, 0, 0], trim, [0, 1, 0], 36);
    });
  } else if (type === 'bicycle' || type === 'motorcycle') {
    const scale = type === 'motorcycle' ? 0.92 : 1;
    addConceptPart('wheels', 'Wheels', [0, 0, 0], [0, -0.5, 0], 'Two wheels and hubs.', (group) => {
      for (const x of [-0.95, 0.95]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.53 * scale, 0.07, 12, 40), dark.clone());
        wheel.rotation.y = Math.PI / 2; wheel.position.set(x, -0.52, 0); group.add(wheel);
        addCylinder(group, 0.09, 0.14, [x, -0.52, 0], trim, [1, 0, 0], 20);
      }
    });
    addConceptPart('frame', type === 'motorcycle' ? 'Frame and tank' : 'Frame', [0, 0, 0], [0, 0.3, 0], 'Main frame and central body.', (group) => {
      addTube(group, [[-0.95, -0.52, 0], [-0.35, -0.1, 0], [0.2, -0.52, 0], [0.95, -0.52, 0]], 0.07, body);
      addTube(group, [[-0.35, -0.1, 0], [0.4, 0.1, 0], [0.95, -0.52, 0]], 0.065, trim);
      if (type === 'motorcycle') addBox(group, [0.65, 0.32, 0.42], [0.15, 0.16, 0], body);
      else addBox(group, [0.5, 0.08, 0.25], [-0.05, 0.22, 0], dark, false);
    });
    addConceptPart('controls', 'Seat and controls', [0, 0.2, 0], [0.65, 0.6, 0], 'Seat and handlebar details.', (group) => {
      addBox(group, [0.55, 0.12, 0.34], [-0.48, 0.05, 0], dark, false);
      addCylinder(group, 0.035, 0.65, [0.72, 0.13, 0], trim, [1, 0, 0], 18);
    });
  } else if (type === 'airplane') {
    addConceptPart('fuselage', 'Fuselage', [0, 0, 0], [0.2, 0, 0], 'Long central fuselage.', (group) => {
      addCylinder(group, 0.23, 2.7, [0, 0, 0], body, [1, 0, 0], 32);
      addConceptSphere(group, 0.23, [1.42, 0, 0], body);
    });
    addConceptPart('wings', 'Wings', [0, 0, 0], [0, 0.6, 0], 'Main wings and tail plane.', (group) => {
      addBox(group, [0.75, 0.09, 2.35], [-0.1, 0, 0], trim, false);
      addBox(group, [0.48, 0.07, 0.8], [-1.06, 0.03, 0], body, false);
    });
    addConceptPart('tail', 'Tail fin', [0, 0, 0], [-0.8, 0.5, 0], 'Vertical tail fin.', (group) => addBox(group, [0.48, 0.5, 0.08], [-1.08, 0.25, 0], body, false));
  } else {
    addConceptPart('base', 'Base form', [0, -0.65, 0], [0, -0.4, 0], 'Lower support shape inferred from the description.', (group) => {
      addCylinder(group, 0.8, 0.22, [0, 0, 0], dark, [0, 1, 0], 40);
      addBox(group, [0.65, 0.18, 0.65], [0, 0.18, 0], trim, false);
    });
    addConceptPart('body', 'Main form', [0, 0.15, 0], [0, 0.1, 0], 'Central concept shape, based on the words in the prompt.', (group) => {
      const main = new THREE.Mesh(new THREE.CapsuleGeometry(0.43, 0.78, 8, 18), body.clone());
      main.position.y = 0.05; main.castShadow = true; group.add(main);
      addBox(group, [1.0, 0.18, 0.7], [0, -0.3, 0], body, false);
    });
    addConceptPart('top', 'Upper detail', [0, 0.88, 0], [0, 0.75, 0], 'Upper detail form for an editable concept.', (group) => {
      addConceptSphere(group, 0.34, [0, 0, 0], glow);
      for (let index = 0; index < 4; index++) {
        const angle = index * Math.PI / 2;
        addCylinder(group, 0.08, 0.54, [Math.cos(angle) * 0.48, -0.2, Math.sin(angle) * 0.48], trim, [0, 1, 0], 18);
      }
    });
  }

  for (const group of geometryById.values()) group.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  return type;
}

function clearForNewGeneratedModel() {
  activeSavedModelId = null;
  if (handTracking) stopHandTracking(false);
  if (voiceModeActive) stopVoiceMode();
  showHowPanel(false);
  closePartView();
  setMotion(false);
  clearObjectAudio();
  clearModelRoot();
  modelRoot.position.set(0, 0, 0);
  modelRoot.rotation.set(0, 0, 0);
  modelRoot.scale.setScalar(1);
  modelRoot.visible = true;
  geometryById.clear();
  components.length = 0;
  editUndoStack.length = 0;
  editColorDefaults.clear();
  experience.classList.remove('colored-model');
  $('#heartFlowLegend').classList.add('hidden');
  pistonSliders.length = 0;
  importedFile = null;
  modelMixer = null;
  modelActions = [];
  heartFlowPaths = [];
  heartFlowParticles = [];
  hologramEnabled = false;
  hologramMix = 0;
  hologramReady = false;
  partDetailMode = false;
  detailVisibility = null;
  xrayEnabled = false;
  exploded = false;
  explosionAmount = 0;
  $('#hologramButton').classList.remove('active');
  $('#hologramButton span').textContent = 'Hologram';
  experience.classList.remove('hologram-view', 'pepper-ghost');
  pepperGhostEnabled = false;
  pepperCanvas.classList.add('hidden');
  $('#xrayButton').classList.remove('active');
  $('#explodeButton').classList.remove('active');
  $('#explodeButton span').textContent = 'Explode';
}

function generateLocalObject(prompt, requestedName = '') {
  const cleanPrompt = prompt.trim();
  const conceptText = `${requestedName} ${cleanPrompt}`.trim();
  if (!conceptText) {
    $('#referenceStatus').textContent = 'Add an object name first.';
    $('#projectBriefInput').focus();
    return;
  }
  const type = detectConceptType(conceptText);
  const displayName = requestedName.trim() || (type === 'concept' ? cleanPrompt.replace(/^(a|an|the)\s+/i, '').split(/\s+/).slice(0, 5).join(' ') : ({ 'human-body': 'Human body', 'nuclear-reactor': 'Nuclear reactor' }[type] || type));
  const title = displayName.slice(0, 32).replace(/^\w/, (character) => character.toUpperCase()) || 'New object';
  projectInfo = { name: title, notes: cleanPrompt, generator: 'local-procedural', category: type, soundKey: inferSoundKey(title + ' ' + cleanPrompt) };
  projectAnalysis = null;
  clearForNewGeneratedModel();
  modelRoot.name = title;
  buildLocalConcept(conceptText, title, type);
  selectedId = components[0]?.id || 'full-engine';
  $('#emptyProject').classList.add('hidden');
  $('#sceneTitle').textContent = title.toUpperCase();
  $('#sceneTitle').dataset.imported = 'true';
  $('#sceneType').textContent = 'LOCAL PREVIEW';
  $('#sceneSubtitle').textContent = 'Local procedural concept · approximate geometry';
  setModelReady(true);
  updatePartCount();
  updateSelection();
  focusModel();
  syncSoundButton();
  closeProjectDialog();
  updateStatus('Preview ready', 'Free local concept · editable and gesture-ready');
  showToast('Free 3D preview ready · ' + type);
}

function buildLocalFallbackFromForm() {
  const name = $('#projectNameInput').value.trim();
  const description = $('#projectBriefInput').value.trim();
  if (!name) {
    $('#referenceStatus').textContent = 'Add an object name before building a local preview.';
    $('#projectNameInput').focus();
    return;
  }
  const button = $('#localFallbackButton');
  button.disabled = true;
  button.textContent = 'Building local preview…';
  try {
    generateLocalObject(description || name, name);
  } catch (error) {
    button.disabled = false;
    button.textContent = 'Quick local preview';
    $('#referenceStatus').textContent = error.message || 'Could not build the local preview.';
    $('#referenceStatus').className = 'research-status is-error';
  }
}

function scultaLiteral(value, fallback, minimum, maximum) {
  const parsed = Number(value);
  const safe = Number.isFinite(parsed) ? parsed : fallback;
  return THREE.MathUtils.clamp(safe, minimum, maximum).toFixed(4);
}

async function checkGenerationEngines() {
  const title = $('#generatorStatusTitle');
  const copy = $('#generatorStatusCopy');
  const wrapper = $('#generatorStatus');
  if (!title || !copy || !wrapper) return null;
  title.textContent = 'Checking 3D engines…';
  copy.textContent = 'Checking the selected research provider and local mesh-generation services.';
  wrapper.classList.remove('is-ready', 'is-warning', 'is-error');
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'The local backend is not responding.');
    generationEngineState = {
      researchReady: !!data.configured,
      provider: data.provider || 'Text provider',
      hunyuanReady: !!data.image_to_3d?.ready,
      hunyuanMessage: data.image_to_3d?.message || 'Hunyuan3D is not configured.',
      hunyuanWorkerReady: !!data.image_to_3d?.worker_ready,
      assembly: data.assembly || null,
    };
    if (data.assembly?.ready) {
      title.textContent = data.assembly.planner_ready ? 'Separate-part builder ready' : 'Ready for built-in objects and anatomy';
      copy.textContent = data.assembly.planner_ready ? data.assembly.message : `Start Ollama with ${data.assembly.planner_model} to plan other objects.`;
      wrapper.classList.add(data.assembly.planner_ready ? 'is-ready' : 'is-warning');
    } else if (data.assembly) {
      title.textContent = 'Separate-part builder needs setup';
      copy.textContent = data.assembly.message;
      wrapper.classList.add('is-error');
    } else if (!generationEngineState.researchReady) {
      title.textContent = 'Local research model offline';
      copy.textContent = `Start Ollama and make sure ${data.model || 'qwen3-vl:8b'} is installed.`;
      wrapper.classList.add('is-error');
    } else if (generationEngineState.hunyuanReady) {
      title.textContent = generationEngineState.hunyuanWorkerReady ? 'Hunyuan3D model loaded' : 'Hunyuan3D shape engine ready';
      copy.textContent = `${generationEngineState.hunyuanMessage} One image makes one shape mesh; its hidden details are inferred.`;
      wrapper.classList.add('is-ready');
    } else {
      title.textContent = data.image_to_3d?.state === 'error' ? 'Hunyuan3D failed to load' : 'Hunyuan3D setup needed';
      copy.textContent = `${generationEngineState.hunyuanMessage} You can still create a quick illustrative preview.`;
      wrapper.classList.add('is-warning');
    }
    return generationEngineState;
  } catch (error) {
    generationEngineState = { researchReady: false, provider: 'Ollama (local)', hunyuanReady: false, hunyuanMessage: error.message };
    title.textContent = '3D backend is offline';
    copy.textContent = 'Start the app with npm run dev, then check again.';
    wrapper.classList.add('is-error');
    return generationEngineState;
  }
}

function setLiveBuildProgress({ title, detail, progress, step, partName, completed, total, note } = {}) {
  if (title) $('#liveBuildTitle').textContent = title;
  if (detail) $('#liveBuildDetail').textContent = detail;
  if (note) $('#liveBuildNote').textContent = note;
  if (Number.isFinite(progress)) liveBuildPercent = Math.max(liveBuildPercent, THREE.MathUtils.clamp(progress, 0, 100));
  const progressBar = $('.live-build-progress');
  progressBar.setAttribute('aria-valuenow', String(Math.round(liveBuildPercent)));
  $('#liveBuildProgressFill').style.width = `${liveBuildPercent}%`;
  document.querySelectorAll('.live-build-step').forEach((element) => {
    const number = Number(element.dataset.step);
    element.classList.toggle('is-complete', Number.isFinite(step) && number < step);
    element.classList.toggle('is-active', Number.isFinite(step) && number === step);
  });
  if (completed && total) {
    $('#liveBuildDetail').textContent = `${completed} of ${total} parts · ${partName || 'building next part'}`;
  }
  if (partName) {
    const list = $('#liveBuildParts');
    if (list.querySelector('.build-empty')) list.replaceChildren();
    const item = document.createElement('li');
    item.className = 'build-part-added';
    item.textContent = partName;
    list.append(item);
    while (list.children.length > 7) list.firstElementChild.remove();
  }
}

function beginLiveBuild(name) {
  liveBuildPercent = 0;
  $('#liveBuildParts').innerHTML = '<li class="build-empty">Waiting for the object plan…</li>';
  $('#projectOverlay').classList.add('is-building');
  $('.project-dialog').classList.add('is-building');
  $('#projectDialogTitle').textContent = `Building ${name}`;
  $('#projectDialogIntro').textContent = 'Watch the research and model take shape in the viewport.';
  $('#liveBuildPanel').classList.remove('hidden');
  setLiveBuildProgress({ title: 'Planning object parts', detail: 'Gemini is preparing the part plan…', progress: 4, step: 1 });
}

function disposePreviewTree(root) {
  root?.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.forEach((material) => material?.dispose?.());
  });
}

async function showLiveBuildPreview(bytes) {
  const gltf = await parseGeneratedGlb(bytes);
  if (!gltf.scene) throw new Error('The live build preview has no visible mesh.');
  if (!liveBuildPreviewRoot) {
    liveBuildOriginalVisibility = modelRoot.visible;
    modelRoot.visible = false;
    liveBuildPreviewRoot = new THREE.Group();
    liveBuildPreviewRoot.name = 'Live build preview';
    scene.add(liveBuildPreviewRoot);
    const direction = new THREE.Vector3(5.2, 3.1, 6.2).normalize();
    controls.target.set(0, 0, 0);
    camera.position.copy(direction).multiplyScalar(8.6);
    controls.update();
  }
  for (const child of [...liveBuildPreviewRoot.children]) {
    liveBuildPreviewRoot.remove(child);
    disposePreviewTree(child);
  }
  const root = new THREE.Group();
  root.add(gltf.scene);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) throw new Error('The live build produced empty geometry.');
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 3.4 / longest;
  root.scale.setScalar(scale);
  root.position.copy(center).multiplyScalar(-scale);
  liveBuildPreviewRoot.add(root);
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function clearLiveBuildPreview(restoreModel = true) {
  if (!liveBuildPreviewRoot) return;
  liveBuildPreviewRoot.removeFromParent();
  disposePreviewTree(liveBuildPreviewRoot);
  liveBuildPreviewRoot = null;
  if (restoreModel) modelRoot.visible = liveBuildOriginalVisibility;
}

async function createScultaAssembly(result, onProgress = null) {
  const items = (result.components || []).slice(0, 48);
  if (!items.length) throw new Error('Sculta needs at least one object component.');
  if (!scultaEnginePromise) {
    scultaEnginePromise = (async () => {
      const response = await fetch('/node_modules/sculta-3d/wasm/sculta.wasm');
      if (!response.ok) throw new Error('Sculta WebAssembly files could not be loaded. Run npm install and restart the app.');
      return loadSculta(response);
    })();
  }
  const engine = await scultaEnginePromise;
  const materialColors = {
    'painted-metal': 0x9e3f35, 'bright-metal': 0xb9c6c7, 'dark-metal': 0x242a2e,
    rubber: 0x171a1c, glass: 0x6ebac0, plastic: 0x36474a, wood: 0x795235,
    stone: 0x87837b, concrete: 0x777c7a, fabric: 0x4c5357, organic: 0x718466,
    water: 0x388db5, neutral: 0x78908e,
  };
  const parts = items.map((item, index) => {
    const dimensions = (item.dimensions || [0.5, 0.5, 0.5]).map((value) => scultaLiteral(Math.abs(Number(value) || 0.5), 0.5, 0.015, 1.8));
    const position = (item.position || [0, 0, 0]).map((value) => scultaLiteral(value, 0, -1.8, 1.8));
    const rotation = (item.rotation || [0, 0, 0]).map((value) => scultaLiteral(value, 0, -360, 360));
    const [width, height, depth] = dimensions;
    const [x, y, z] = position;
    const [rotateX, rotateY, rotateZ] = rotation;
    let shape = item.geometry === 'sphere'
      ? 'sphere(0.5, segs=48, rings=24)'
      : item.geometry === 'cylinder'
        ? 'cyl(0.5, 1, segs=48)'
        : item.geometry === 'torus'
          ? 'torus(0.5, 0.16, segs=48, rings=24)'
          : item.geometry === 'cone'
            ? 'cone(0.5, 0.12, 1, segs=48)'
            : item.geometry === 'pipe'
              ? 'pipe(0.5, 0.32, 1, segs=48)'
              : item.geometry === 'gear'
                ? 'gear(24, module=0.0357, h=1, bore=0.06)'
                : 'box(1, 1, 1) | bevel(vertical, 0.035, segs=2)';
    const detail = item.surface_detail;
    if (detail === 'ribbed' && ['cylinder', 'pipe'].includes(item.geometry)) {
      const positions = [-0.34, -0.2, -0.06, 0.08, 0.22, 0.36].map((z) => `(0, 0, ${z})`).join(', ');
      shape += ` | add(cyl(0.52, 0.035, segs=48), at=[${positions}])`;
    } else if (detail === 'perforated' && item.geometry === 'box') {
      const positions = [-0.28, 0, 0.28].flatMap((x) => [-0.2, 0.2].map((y) => `(${x}, ${y}, 0)`)).join(', ');
      shape += ` | cut(cyl(0.04, 1.4, segs=16), at=[${positions}])`;
    } else if (detail === 'slotted' && item.geometry === 'box') {
      const positions = [-0.3, -0.15, 0, 0.15, 0.3].map((x) => `(${x}, 0, 0)`).join(', ');
      shape += ` | cut(box(0.045, 0.42, 1.4), at=[${positions}])`;
    } else if (detail === 'panelled' && item.geometry === 'box') {
      shape += ' | add(box(0.62, 0.58, 0.08), at=[(0, 0, 0.49)])';
    } else if (detail === 'spoked' && item.geometry === 'torus') {
      shape = 'torus(0.5, 0.1, segs=48, rings=24) | add(cyl(0.018, 0.96, segs=12, axis=x) | radial(12, r=0, axis=z)) | add(cyl(0.11, 0.14, segs=32))';
    } else if (detail === 'treaded' && item.geometry === 'torus') {
      shape = 'torus(0.5, 0.16, segs=48, rings=24) | add(box(0.1, 0.055, 0.12) | radial(28, r=0.5, axis=z))';
    }
    shape += ` | scale(${width}, ${depth}, ${height})`;
    const color = materialColors[item.material] || materialColors.neutral;
    const red = ((color >> 16) & 255) / 255;
    const green = ((color >> 8) & 255) / 255;
    const blue = (color & 255) / 255;
    const nodeName = `sculta_part_${index}`;
    return {
      nodeName,
      item,
      code: `${nodeName} = ${shape} | rot(${rotateX}, ${rotateZ}, ${(-Number(rotateY)).toFixed(4)}) | move(${x}, ${(-Number(z)).toFixed(4)}, ${y}) | mat("study_${index}", color=(${red.toFixed(4)}, ${green.toFixed(4)}, ${blue.toFixed(4)}), metallic=${item.material?.includes('metal') ? '0.78' : '0.16'}, roughness=${item.material === 'glass' ? '0.14' : '0.34'})`,
    };
  });
  const session = engine.createSession();
  try {
    session.eval('units("m")', { strict: true });
    let observation = null;
    for (const [index, part] of parts.entries()) {
      observation = session.eval(part.code, { strict: true });
      const check = observation.parts?.[part.nodeName];
      if (!observation.ok || !check || !check.watertight || check.non_manifold_edges !== 0 || check.boundary_edges !== 0) {
        throw new Error(`Sculta could not validate “${part.item.name}”. ${observation.text || ''}`.trim());
      }
      if (onProgress) {
        await onProgress({
          completed: index + 1,
          total: parts.length,
          partName: part.item.name,
          bytes: session.exportSceneBytes('glb'),
        });
      }
    }
    const checks = Object.entries(observation?.parts || {});
    if (checks.length !== parts.length) throw new Error(`Sculta built ${checks.length} of ${parts.length} named parts.`);
    return {
      bytes: session.exportSceneBytes('glb'),
      parts,
      validation: {
        engine: 'Sculta 0.4.7',
        solids_checked: checks.length,
        watertight_solids: checks.filter(([, check]) => check.watertight).length,
        non_manifold_edges: checks.reduce((sum, [, check]) => sum + check.non_manifold_edges, 0),
        boundary_edges: checks.reduce((sum, [, check]) => sum + check.boundary_edges, 0),
      },
    };
  } finally {
    session.free();
  }
}

function parseGeneratedGlb(bytes) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject));
}

async function buildGeminiStudy(result, name, description, imageDataUrl = null, scultaAsset = null, referenceImageSource = null) {
  if (!scultaAsset?.bytes) throw new Error('The 3D generator did not return a model.');
  const gltf = await parseGeneratedGlb(scultaAsset.bytes);
  if (!gltf.scene) throw new Error(`${scultaAsset.validation.engine || 'The 3D generator'} returned a GLB without a scene.`);
  const scultaScene = gltf.scene;
  const title = (name.trim() || result.subject || 'New object').slice(0, 32);
  const type = detectConceptType(`${title} ${description}`);
  const isHunyuanMesh = scultaAsset.validation.engine === 'Hunyuan3D-2 Mini';
  projectInfo = { name: title, notes: description, generator: isHunyuanMesh ? 'hunyuan3d-shape' : 'gemini-sculta', geometryEngine: scultaAsset.validation.engine, geometryValidation: scultaAsset.validation, category: result.category || type, soundKey: result.sound_key || inferSoundKey(title + ' ' + description), sources: result.sources || [], imageDataUrl, referenceImageSource };
  if (!isHunyuanMesh) rememberRecentStudy({ name: title, description, result });
  projectAnalysis = result;
  clearForNewGeneratedModel();
  modelRoot.name = title;

  if (scultaScene) {
    const root = new THREE.Group();
    root.name = isHunyuanMesh ? 'Hunyuan3D shape mesh' : 'Sculta generated assembly';
    root.add(scultaScene);
    const bounds = new THREE.Box3().setFromObject(root);
    if (bounds.isEmpty()) throw new Error(`${scultaAsset.validation.engine || 'The 3D generator'} returned an empty object.`);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const maximum = Math.max(size.x, size.y, size.z);
    const normalizationScale = maximum > 0 ? 3.4 / maximum : 1;
    root.scale.setScalar(normalizationScale);
    root.position.copy(center).multiplyScalar(-normalizationScale);
    modelRoot.add(root);
    projectInfo.scultaRoot = root;
    const normalizedCenter = new THREE.Vector3();
    new THREE.Box3().setFromObject(root).getCenter(normalizedCenter);
    let nodes = isHunyuanMesh ? [scultaScene] : [...scultaScene.children];
    if (!isHunyuanMesh && nodes.length === 1 && nodes[0].children.length > 1 && !nodes[0].isMesh) nodes = [...nodes[0].children];
    if (!nodes.length) nodes = [scultaScene];
    nodes.forEach((node, index) => {
      addImportedPart(node, index, root, normalizationScale, normalizedCenter);
      const source = scultaAsset.parts.find((entry) => entry.nodeName === node.name) || scultaAsset.parts[index];
      const part = components[components.length - 1];
      if (!source) return;
      const item = source?.item || {
        name: `${title} shape mesh`,
        description: 'One image-conditioned mesh. Separate components and internal parts are not generated.',
        provenance: 'illustrative',
        confidence: 0.35,
      };
      const group = geometryById.get(part.id);
      part.name = item.name;
      part.description = (item.description || 'AI researched object component.') + ` (${item.provenance || 'inferred'} · ${Math.round((item.confidence || 0) * 100)}% confidence)`;
      part.system = item.system || 'General';
      part.parent = item.parent || '';
      part.evidence = item.evidence || [];
      part.source = isHunyuanMesh ? 'Hunyuan3D-2 Mini · local image-to-3D shape' : result.sources?.length ? 'Sculta geometry · object research' : 'Sculta-generated study';
      part.dimensions = isHunyuanMesh ? 'Inferred from one reference image' : 'Normalized concept scale';
      part.materials = isHunyuanMesh ? 'Geometry only · no generated texture' : 'Sculta PBR study material';
      part.accuracy = isHunyuanMesh
        ? 'One inferred mesh · hidden surfaces, internal parts, and dimensions are not verified'
        : 'Watertight solid · real-world dimensions unverified';
      part.soundKey = item.sound_key || projectInfo.soundKey;
      part.sources = result.sources || [];
      if (group) {
        group.name = item.name;
        group.userData.voirManifest = { id: part.id, name: item.name, system: part.system, parent: part.parent, role: part.description, evidence: part.evidence, sound_key: part.soundKey };
      }
    });
  }

  if (!components.length) throw new Error('Gemini did not return any parts for this object.');
  selectedId = components[0].id;
  $('#emptyProject').classList.add('hidden');
  $('#sceneTitle').textContent = title.toUpperCase();
  $('#sceneTitle').dataset.imported = 'true';
  $('#sceneType').textContent = isHunyuanMesh ? 'HUNYUAN3D SHAPE' : 'APPROXIMATE PREVIEW';
  $('#sceneSubtitle').textContent = isHunyuanMesh ? 'Single image based mesh · hidden geometry is inferred' : 'Illustrative part assembly · scale unverified';
  setModelReady(true);
  updatePartCount();
  updateSelection();
  focusModel();
  syncSoundButton();
  closeProjectDialog();
  if (isHunyuanMesh) {
    updateStatus('Hunyuan3D mesh ready', 'Single image based shape · internal parts are not generated');
    showToast('Hunyuan3D mesh ready · saved on this device');
  } else {
    updateStatus('Preview assembly ready', `${scultaAsset.validation.watertight_solids} solids checked · object shape and dimensions remain illustrative`);
    showToast(`Approximate preview ready · ${components.length} editable parts · source mesh needed for realism`);
  }
  return !!scultaScene;
}

function showReferenceImage(source, label) {
  if (referencePreviewUrl) URL.revokeObjectURL(referencePreviewUrl);
  referencePreviewUrl = source.startsWith('blob:') ? source : null;
  $('#objectImagePreview').src = source;
  $('#objectImagePreview').classList.remove('hidden');
  $('#removeReferenceImageButton').classList.remove('hidden');
  $('#referenceFileLabel').textContent = label;
}

function removeReferenceImage() {
  invalidateReviewedPlan();
  referenceFiles = [];
  generatedReferenceImage = null;
  generatedReferenceSource = null;
  if (referencePreviewUrl) URL.revokeObjectURL(referencePreviewUrl);
  referencePreviewUrl = null;
  $('#referenceFilesInput').value = '';
  $('#objectImagePreview').removeAttribute('src');
  $('#objectImagePreview').classList.add('hidden');
  $('#removeReferenceImageButton').classList.add('hidden');
  $('#referenceFileLabel').textContent = 'Use a clear photo. If none is added, FORM looks for a free Commons photo before trying Gemini.';
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

async function generateReferenceImage() {
  const name = $('#projectNameInput').value.trim();
  const description = $('#projectBriefInput').value.trim();
  if (!name) {
    $('#referenceStatus').textContent = 'Add an object name before generating its image.';
    $('#projectNameInput').focus();
    return;
  }
  const button = $('#generateReferenceImageButton');
  button.disabled = true;
  $('#imageShapeButton').disabled = true;
  button.textContent = 'Generating…';
  $('#referenceStatus').textContent = 'Sending the object name and description to Gemini Image…';
  try {
    const response = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'Gemini image generation is unavailable.');
    generatedReferenceImage = `data:${data.mime_type};base64,${data.data}`;
    generatedReferenceSource = null;
    invalidateReviewedPlan();
    referenceFiles = [];
    $('#referenceFilesInput').value = '';
    showReferenceImage(generatedReferenceImage, 'AI concept image · visual guide, not a verified source photo.');
    $('#referenceStatus').textContent = 'AI image ready. It can guide the part plan but does not provide verified or hidden geometry.';
  } catch (error) {
    $('#referenceStatus').textContent = error.message || 'Could not generate the reference image.';
  } finally {
    button.disabled = false;
    $('#imageShapeButton').disabled = false;
    button.textContent = 'AI concept image';
  }
}

async function getImageForHunyuan(name, description) {
  if (referenceFiles[0]) return referenceFiles[0];
  if (!generatedReferenceImage) {
    setLiveBuildProgress({
      title: 'Finding a free reference photo',
      detail: 'Checking Wikimedia Commons before using a paid image provider…',
      progress: 31,
      step: 2,
      note: 'A public photo helps shape the outer form; it does not verify hidden engineering detail.',
    });
    let commonsError = '';
    try {
      const params = new URLSearchParams({ name, description });
      const response = await fetch(`/api/reference-image?${params}`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || 'No open reference photo was found.');
      generatedReferenceImage = `data:${data.mime_type};base64,${data.data}`;
      generatedReferenceSource = {
        title: data.title || 'Wikimedia Commons reference image',
        url: data.url || '',
        license: data.license || '',
        license_url: data.license_url || '',
        artist: data.artist || '',
      };
      const credit = [generatedReferenceSource.license, generatedReferenceSource.artist].filter(Boolean).join(' · ');
      showReferenceImage(generatedReferenceImage, `Wikimedia Commons · ${credit || 'license details in study manifest'} · photo is not engineering-verified`);
      $('#referenceStatus').textContent = 'Free Commons photo found. It can guide the outer shape; it does not establish hidden parts or dimensions.';
    } catch (error) {
      commonsError = error.message || 'No open reference photo was found.';
    }
    if (!generatedReferenceImage) {
      setLiveBuildProgress({
        title: 'Trying the configured image provider',
        detail: 'Commons had no suitable photo; checking Gemini image generation…',
        progress: 34,
        step: 2,
        note: 'If this service is rate-limited, upload a clear reference photo and retry.',
      });
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`${commonsError ? `${commonsError} ` : ''}${data.detail || 'Could not create a reference image for Hunyuan3D.'}`);
      generatedReferenceImage = `data:${data.mime_type};base64,${data.data}`;
      generatedReferenceSource = null;
      showReferenceImage(generatedReferenceImage, 'AI concept image · one-mesh shape generation will infer hidden geometry.');
    }
  }
  const blob = await (await fetch(generatedReferenceImage)).blob();
  const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
  return new File([blob], `object-reference.${extension}`, { type: blob.type || 'image/png' });
}

function makeHunyuanAsset(bytes, name, summary, soundKey) {
  return {
    bytes,
    parts: [{
      nodeName: 'hunyuan_generated_mesh',
      item: {
        name: `${name} shape mesh`,
        description: `${summary || 'Image-generated 3D shape.'} This is one mesh; separate components, internals, and verified dimensions are not generated.`,
        confidence: 0.35,
        provenance: 'illustrative',
        sound_key: soundKey || 'ambient',
      },
    }],
    validation: { engine: 'Hunyuan3D-2 Mini', solids_checked: 0, watertight_solids: 0, non_manifold_edges: null, boundary_edges: null, mode: 'single-image shape mesh' },
  };
}

function objectPlanSignature(name, description) {
  const photos = referenceFiles.map((file) => `${file.name}:${file.size}:${file.lastModified}`).join('|');
  let imageFingerprint = '';
  if (generatedReferenceImage && !generatedReferenceSource) {
    let hash = 2166136261;
    for (let index = 0; index < generatedReferenceImage.length; index += 37) {
      hash = Math.imul(hash ^ generatedReferenceImage.charCodeAt(index), 16777619);
    }
    imageFingerprint = String(hash >>> 0);
  }
  return `${name.trim()}\n${description.trim()}\n${photos}\n${imageFingerprint}`;
}

function selectedPlanComponents() {
  const checked = [...$('#analysisResult').querySelectorAll('[data-component-index]:checked')];
  return checked.map((input) => Number(input.dataset.componentIndex)).filter(Number.isInteger);
}

async function researchObjectPlan(name, description, signature, button) {
  const payload = new FormData();
  payload.append('name', name);
  payload.append('description', description);
  for (const file of referenceFiles) payload.append('images', file);
  if (!referenceFiles.length && generatedReferenceImage) {
    const blob = await (await fetch(generatedReferenceImage)).blob();
    payload.append('images', new File([blob], 'ai-visual-reference.png', { type: blob.type || 'image/png' }));
  }
  const response = await fetch('/api/build', { method: 'POST', body: payload });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || 'Grounded object research failed.');
  if (!data.components?.length) throw new Error('Gemini returned no reviewable components.');
  const imageDataUrl = generatedReferenceImage || (referenceFiles[0] ? await fileToDataUrl(referenceFiles[0]) : null);
  pendingBuildPlan = { signature, data, imageDataUrl };
  renderAnalysis(data);
  button.disabled = false;
  button.textContent = `Build with Hunyuan3D · ${data.components.length} researched parts`;
  $('#projectDialogIntro').textContent = 'Review the sourced part plan. Hunyuan3D makes one image-based shape; researched parts are not separate mesh pieces.';
  $('#referenceStatus').textContent = data.sources?.length
    ? `Research ready · ${data.sources.length} source links and ${data.components.length} proposed parts. The generated mesh remains one inferred shape.`
    : `Research ready · ${data.components.length} proposed parts, but no citations were returned. The generated mesh remains one inferred shape.`;
  $('#referenceStatus').className = data.sources?.length ? 'research-status is-ready' : 'research-status is-warning';
}

async function createAssemblyFromForm(style = 'real', choice = 0, pick = '', ask = true) {
  const name = $('#projectNameInput').value.trim();
  const status = $('#referenceStatus');
  if (!name) {
    status.textContent = 'Add an object name first.';
    status.className = 'research-status is-error';
    $('#projectNameInput').focus();
    return;
  }
  if (assemblyBuildActive) return;
  assemblyBuildActive = true;
  const button = $('#generateObjectButton');
  button.disabled = true;
  button.textContent = 'Building…';
  try {
    const payload = new FormData();
    payload.append('name', name);
    payload.append('description', $('#projectBriefInput').value.trim());
    payload.append('style', style);
    payload.append('choice', String(choice));
    for (const file of referenceFiles) payload.append('images', file);
    beginLiveBuild(name);
    if (style === 'real' && !choice && !pick && ask) {
      const answer = await modelChooser.choose(name, $('#projectBriefInput').value.trim(), {
        progress: (job) => setLiveBuildProgress({ title: 'Finding a realistic model', detail: job.detail || 'Reading public articles…', progress: job.progress, step: 1 }),
        started: (id) => { assemblyJobId = id; $('#stopBuildButton').classList.remove('hidden'); },
      });
      if (answer.cancelled) throw new Error(answer.message || 'Nothing was built.');
      assemblyBuildActive = false;
      return await createAssemblyFromForm(answer.style || 'real', 0, answer.pick || '', false);
    }
    if (pick) payload.append('pick', pick);
    setLiveBuildProgress({ title: style === 'real' ? 'Finding a realistic model' : 'Researching the object', detail: 'Reading public articles and measurements…', progress: 1, step: 1, note: 'This usually takes 1 to 3 minutes the first time. You can close this window; the model opens when it is ready.' });
    const started = await fetch('/api/assembly', { method: 'POST', body: payload });
    let job = await started.json().catch(() => ({}));
    if (!started.ok) throw new Error(typeof job.detail === 'string' ? job.detail : 'The build could not start.');
    assemblyJobId = job.id;
    $('#stopBuildButton').classList.remove('hidden');
    const titles = { 1: style === 'real' ? 'Finding a realistic model' : 'Researching and planning parts', 2: 'Building separate parts', 3: 'Saving and loading the model' };
    let listed = 0;
    let missed = 0;
    while (job.state === 'queued' || job.state === 'running') {
      setLiveBuildProgress({ title: titles[job.stage], detail: job.detail, progress: job.progress, step: job.stage });
      for (const partName of (job.parts || []).slice(listed)) setLiveBuildProgress({ partName });
      listed = Math.max(listed, job.parts?.length || 0);
      await new Promise((resolve) => setTimeout(resolve, 900));
      try {
        const response = await fetch(`/api/assembly/${job.id}`, { cache: 'no-store' });
        const next = await response.json();
        if (response.status === 404) throw Object.assign(new Error(next.detail), { final: true });
        if (!response.ok) throw new Error(next.detail || 'The backend is not responding.');
        job = next;
        missed = 0;
      } catch (error) {
        // The build runs on the backend, so a few missed status checks do not end it.
        missed += 1;
        if (error.final || missed > 20) throw error;
      }
    }
    if (job.state !== 'done') throw new Error(job.error || 'The build did not finish.');
    setLiveBuildProgress({ title: titles[3], detail: 'Opening the finished model…', progress: 98, step: 3 });
    const [glbResponse, manifestResponse] = await Promise.all([fetch(`/api/assembly/${job.id}/model.glb`), fetch(`/api/assembly/${job.id}/manifest.json`)]);
    if (!glbResponse.ok || !manifestResponse.ok) throw new Error('The finished model could not be read.');
    const manifest = await manifestResponse.json();
    manifest.object.assembly.job = job.id;
    manifest.object.assembly.step = !!job.result?.step;
    const file = new File([await glbResponse.blob()], `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'object'}.glb`, { type: 'model/gltf-binary' });
    clearLiveBuildPreview(false);
    if (handTracking) stopHandTracking(false);
    lastAssemblyRequest = { name, description: $('#projectBriefInput').value.trim() };
    if (!await importModel(file, null, manifest)) throw new Error('The finished model could not be opened.');
    closeProjectDialog();
  } catch (error) {
    const message = error.message || 'The build did not finish.';
    clearLiveBuildPreview(true);
    $('#projectOverlay').classList.remove('is-building');
    $('.project-dialog').classList.remove('is-building');
    $('#liveBuildPanel').classList.add('hidden');
    $('#projectDialogTitle').textContent = 'Create an object';
    $('#projectDialogIntro').textContent = 'The build stopped. Your text is still here, so you can fix the problem and try again.';
    status.textContent = message;
    status.className = 'research-status is-error';
    showToast(message, true);
  } finally {
    assemblyBuildActive = false;
    assemblyJobId = '';
    $('#stopBuildButton').classList.add('hidden');
    button.disabled = false;
    button.textContent = 'Build realistic model';
  }
}

/** Mark the open model as wrong for this name, remember that, and show the other matches. */
async function wrongObject() {
  const info = projectInfo;
  if (!info?.assembly || info.assembly.kind === 'reference-anatomy') return showToast('This works for models that FORM found or built from a name.', true);
  const name = lastAssemblyRequest?.name || info.name;
  if (info.assembly.uid || info.assetId) await modelChooser.remember(name, "", info.assembly.uid || info.assetId);
  $('#createObjectButton').click();
  $('#projectNameInput').value = name;
  $('#projectBriefInput').value = lastAssemblyRequest?.description || '';
  createAssemblyFromForm();
}

function tryAnotherModel() {
  const current = projectInfo?.assembly;
  if (current?.chosen_by_person || current?.uid) return wrongObject();
  if (current?.kind !== 'artist-model' || !(current.choices > 1)) return showToast('Another version is available only for realistic models with more than one match.', true);
  $('#createObjectButton').click();
  $('#projectNameInput').value = lastAssemblyRequest?.name || projectInfo.name;
  $('#projectBriefInput').value = lastAssemblyRequest?.description || '';
  createAssemblyFromForm('real', (current.choice + 1) % current.choices);
}

async function exportStep() {
  const job = projectInfo?.assembly?.step ? projectInfo.assembly.job : '';
  if (!job) return showToast('STEP export is available for models made with Parts diagram with internals.', true);
  const response = await fetch(`/api/assembly/${encodeURIComponent(job)}/model.step`).catch(() => null);
  if (!response?.ok) return showToast('The STEP file has expired. Build this object again to export it.', true);
  downloadBlob(await response.blob(), exportFilename('step'));
  showToast('STEP file saved · opens in FreeCAD and other CAD apps');
}

async function createObjectFromForm() {
  const name = $('#projectNameInput').value.trim();
  const description = $('#projectBriefInput').value.trim();
  if (!name) {
    $('#referenceStatus').textContent = 'Add an object name first.';
    $('#referenceStatus').className = 'research-status is-error';
    $('#projectNameInput').focus();
    return;
  }
  const button = $('#imageShapeButton');
  const signature = objectPlanSignature(name, description);
  if (!pendingBuildPlan || pendingBuildPlan.signature !== signature) {
    pendingBuildPlan = null;
    button.disabled = true;
    button.textContent = 'Searching sources…';
    $('#localFallbackButton').disabled = true;
    $('#generateReferenceImageButton').disabled = true;
    $('#referenceStatus').textContent = '01 · Researching trusted sources and preparing the component list. Geometry starts after review.';
    $('#referenceStatus').className = 'research-status is-working';
    $('#projectDialogIntro').textContent = 'Researching trusted sources and proposing parts for your review…';
    try {
      await researchObjectPlan(name, description, signature, button);
    } catch (error) {
      $('#referenceStatus').textContent = error.message || 'Grounded object research failed.';
      $('#referenceStatus').className = 'research-status is-error';
      const limited = /rate limit|quota|429/i.test(error.message || '');
      $('#projectDialogIntro').textContent = limited
        ? 'Gemini is currently rate limited. Research stopped before the model build stage. You can retry later or create an unsourced local preview now.'
        : 'Research did not finish. You can retry, or create an unsourced local preview from your description.';
      $('#localFallbackButton').classList.remove('hidden');
      showToast(limited ? 'Gemini rate limited this request · no build started' : 'Research failed · see the message below', true);
    } finally {
      button.disabled = false;
      $('#localFallbackButton').disabled = false;
      if (!pendingBuildPlan) button.textContent = 'Try research again';
      $('#generateReferenceImageButton').disabled = false;
    }
    return;
  }

  const includeIndices = new Set(selectedPlanComponents());
  const data = { ...pendingBuildPlan.data, components: pendingBuildPlan.data.components.filter((_, index) => includeIndices.has(index)) };
  if (!data.components.length) {
    $('#referenceStatus').textContent = 'Select at least one researched component to build.';
    button.disabled = true;
    return;
  }

  button.disabled = true;
  $('#generateReferenceImageButton').disabled = true;
  button.textContent = 'Building Hunyuan3D mesh…';
  const planImageDataUrl = pendingBuildPlan.imageDataUrl;
  beginLiveBuild(name);
  let engineState = null;
  try {
    engineState = generationEngineState || await checkGenerationEngines();
    if (!engineState?.hunyuanReady) {
      throw new Error(`${engineState?.hunyuanMessage || 'Hunyuan3D is not configured.'} Choose “Quick local preview” or run bash tools/setup_hunyuan3d.sh.`);
    }
    setLiveBuildProgress({
      title: 'Preparing the Hunyuan3D shape',
      detail: 'This runs locally; the first run downloads the shape weights.',
      progress: 26,
      step: 2,
      note: 'Research stays attached to the study; geometry comes from one reference image.',
    });
    let modelAsset;
    if (engineState?.hunyuanReady) {
      const imageFile = await getImageForHunyuan(name, description);
      setLiveBuildProgress({
        title: 'Hunyuan3D is generating the mesh',
        detail: 'Reconstructing one shape mesh from the reference image…',
        progress: 42,
        step: 2,
        note: 'Hunyuan3D returns one inferred shape; researched components are not individually generated.',
      });
      const meshPayload = new FormData();
      meshPayload.append('image', imageFile);
      const progressTimer = window.setInterval(async () => {
        try {
          const healthResponse = await fetch('/api/health', { cache: 'no-store' });
          const health = await healthResponse.json();
          const engine = health.image_to_3d || {};
          if (engine.state === 'loading') {
            setLiveBuildProgress({ title: 'Loading Hunyuan3D weights', detail: 'The first run downloads the Mini shape model to this device.', progress: 44, step: 2, note: 'This one-time download comes from the public Hunyuan3D model repository.' });
          } else if (engine.state === 'generating') {
            const shapeProgress = Number(engine.progress || 0);
            setLiveBuildProgress({ title: 'Building the 3D shape', detail: `Hunyuan3D mesh step · ${shapeProgress}%`, progress: 42 + Math.min(51, shapeProgress * 0.51), step: 2, note: 'The model is processing the reference image on this device.' });
          }
        } catch (error) { /* progress polling is best effort */ }
      }, 1300);
      let meshResponse;
      try {
        meshResponse = await fetch('/api/hunyuan3d/generate', { method: 'POST', body: meshPayload });
      } finally {
        window.clearInterval(progressTimer);
      }
      if (!meshResponse.ok) {
        const meshError = await meshResponse.json().catch(() => ({}));
        throw new Error(meshError.detail || 'Hunyuan3D could not generate a mesh.');
      }
      modelAsset = makeHunyuanAsset(new Uint8Array(await meshResponse.arrayBuffer()), name, data.summary, data.sound_key);
    } else {
      modelAsset = await createScultaAssembly(data, async ({ completed, total, partName, bytes }) => {
        const progress = 28 + completed / total * 63;
        setLiveBuildProgress({
          title: 'Building the object piece by piece',
          detail: `${completed} of ${total} parts · ${partName}`,
          progress,
          step: 2,
          completed,
          total,
          partName,
          note: 'Each solid is topology-checked. This assembly is source-informed but not a scan-accurate model.',
        });
        await showLiveBuildPreview(bytes);
      });
    }
    setLiveBuildProgress({ title: 'Checking and loading the model', detail: 'Preparing object controls and materials…', progress: 95, step: 3 });
    clearLiveBuildPreview(false);
    await buildGeminiStudy(data, name, description, planImageDataUrl, modelAsset, generatedReferenceSource);
    liveBuildPercent = 100;
    pendingBuildPlan = null;
  } catch (error) {
    const message = error.message || 'Object study creation failed.';
    clearLiveBuildPreview(true);
    $('#projectOverlay').classList.remove('is-building');
    $('.project-dialog').classList.remove('is-building');
    $('#liveBuildPanel').classList.add('hidden');
    $('#projectDialogTitle').textContent = 'Create an object';
    $('#projectDialogIntro').textContent = `Build stopped: ${message} Your reviewed part plan is still here. Upload a clear photo or fix the reported service issue, then retry.`;
    $('#referenceStatus').textContent = `Build failed: ${message} The previous scene was left unchanged.`;
    $('#referenceStatus').className = 'research-status is-error';
    showToast(`Build failed · ${message}`, true);
  } finally {
    button.disabled = false;
    $('#generateReferenceImageButton').disabled = false;
    if (pendingBuildPlan) button.textContent = `Build with Hunyuan3D · ${selectedPlanComponents().length} parts`;
  }
}

function updatePartCount() {
  $('#partCount').textContent = components.length + ' PARTS';
  $('#sceneStatus').classList.toggle('is-imported', !!importedFile);
  renderPartsDrawer();
}

function renderPartsDrawer() {
  const list = $('#partsList');
  const query = ($('#partSearchInput').value || '').trim().toLowerCase();
  const visible = components.filter((part) => part.name.toLowerCase().includes(query));
  $('#partsDrawerCount').textContent = `${components.length} ${components.length === 1 ? 'part' : 'parts'}`;
  list.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'parts-list-empty';
    empty.textContent = query ? 'No matching parts.' : 'This model has no named parts.';
    list.append(empty);
    return;
  }
  for (const [index, part] of visible.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.classList.toggle('active', part.id === selectedId);
    button.classList.toggle('is-hidden', !!part.userHidden);
    button.innerHTML = `<span>${String(index + 1).padStart(2, '0')}</span><b></b>`;
    button.querySelector('b').textContent = part.userHidden ? `${part.name} · hidden` : part.name;
    button.addEventListener('click', () => {
      if (part.userHidden) setPartVisible(part, true);
      openPartView(part.id);
      $('#partsDrawer').classList.add('hidden');
    });
    list.append(button);
  }
}

function updateSelection() {
  for (const [id, group] of geometryById) {
    group.traverse((object) => {
      if (object.isPoints && object.userData.isHologramPoint) {
        object.material.color.setHex(id === selectedId ? 0xffbd83 : 0xffffff);
        object.material.size = id === selectedId ? 0.014 : 0.01;
        return;
      }
      if (!object.isMesh) return;
      const selected = id === selectedId;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        if (!material?.emissive) continue;
        material.emissiveIntensity = selected ? 0.28 : 0.07;
        material.emissive.setHex(selected ? 0x0c4c4c : 0x000000);
      }
    });
  }
  const part = components.find((item) => item.id === selectedId);
  $('#selectedName').textContent = part ? part.name.toUpperCase() : (projectInfo?.generator ? projectInfo.name.toUpperCase() : (importedFile ? 'FULL MODEL' : 'FULL ENGINE'));
  $('#focusName').textContent = part ? part.name : 'Full model';
  $('#focusLabel').classList.toggle('hidden', !part || selectedId === 'full-engine' || partDetailMode);
  if (partDetailMode && part) updatePartPanel(part);
  renderPartsDrawer();
}

function pushEditUndo(undo) {
  editUndoStack.push(undo);
  if (editUndoStack.length > 32) editUndoStack.shift();
}
function updateColorPresentation() {
  experience.classList.toggle('colored-model', !!projectInfo?.assembly || components.some((part) => !!part.customColor));
  updateSelection();
}
function selectedPart() {
  return components.find((part) => part.id === selectedId) || null;
}
function findPartByVoiceText(text, useSelectedFallback = true) {
  const normalized = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const matches = components.map((part) => {
    const name = part.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!name) return null;
    if (normalized.includes(name)) return { part, score: name.length + 100 };
    const phraseWords = normalized.split(/\s+/).map((word) => word.endsWith('s') ? word.slice(0, -1) : word);
    const words = name.split(/\s+/).filter((word) => word.length > 2);
    const hitCount = words.filter((word) => phraseWords.includes(word) || phraseWords.includes(word + 's')).length;
    return hitCount ? { part, score: hitCount / Math.max(1, words.length) * 20 + name.length / 100 } : null;
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  return matches[0]?.part || (useSelectedFallback ? selectedPart() : null);
}
function editablePartMaterials(part) {
  const group = geometryById.get(part?.id);
  if (!group) return [];
  const records = [];
  group.traverse((object) => {
    if (!object.isMesh || object.userData.isHologramShell || object.userData.isHologramPoint) return;
    if (!object.userData.voiceEditableMaterial) {
      const wasArray = Array.isArray(object.material);
      const list = wasArray ? object.material : [object.material];
      object.material = list.map((material) => material?.clone?.() || material);
      if (!wasArray) object.material = object.material[0];
      object.userData.voiceEditableMaterial = true;
    }
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) if (material?.color) records.push(material);
  });
  if (records.length && !editColorDefaults.has(part.id)) {
    editColorDefaults.set(part.id, records.map((material) => ({ material, color: material.color.clone() })));
  }
  return records;
}
function setPartsColor(parts, colorName) {
  const color = voiceColors[colorName];
  if (color == null || !parts.length) return false;
  const snapshots = [];
  for (const part of parts) {
    const oldLabel = part.materials;
    const oldColor = part.customColor;
    const materials = editablePartMaterials(part);
    if (!materials.length) continue;
    snapshots.push({ part, oldLabel, oldColor, materials: materials.map((material) => ({ material, color: material.color.clone() })) });
    for (const material of materials) material.color.setHex(color);
    part.customColor = colorName;
    part.materials = `User color · ${colorName}`;
  }
  if (!snapshots.length) return false;
  pushEditUndo(() => {
    for (const snapshot of snapshots) {
      snapshot.materials.forEach((entry) => entry.material.color.copy(entry.color));
      snapshot.part.customColor = snapshot.oldColor;
      snapshot.part.materials = snapshot.oldLabel;
    }
    updateColorPresentation();
  });
  updateColorPresentation();
  return true;
}
function cycleSelectedPartColor(direction) {
  const part = selectedPart();
  if (!part) return false;
  const previousIndex = Number.isInteger(part.voiceColorIndex) ? part.voiceColorIndex : (direction > 0 ? -1 : 0);
  const nextIndex = (previousIndex + direction + voiceColorPalette.length) % voiceColorPalette.length;
  part.voiceColorIndex = nextIndex;
  const changed = setPartsColor([part], voiceColorPalette[nextIndex]);
  if (changed) showToast(`${part.name} · ${voiceColorPalette[nextIndex]}`);
  return changed;
}
function setPartVisible(part, visible, recordUndo = true) {
  if (!part) return false;
  const group = geometryById.get(part.id);
  if (!group) return false;
  if (partDetailMode) closePartView();
  const previousVisible = group.visible;
  const previousHidden = !!part.userHidden;
  const previousSelected = selectedId;
  if (previousVisible === visible && previousHidden === !visible) return false;
  if (recordUndo) pushEditUndo(() => {
    group.visible = previousVisible;
    part.userHidden = previousHidden;
    selectedId = previousSelected;
    updateSelection();
  });
  group.visible = visible;
  part.userHidden = !visible;
  if (!visible && selectedId === part.id) selectedId = components.find((item) => item.id !== part.id && !item.userHidden)?.id || 'full-engine';
  updateSelection();
  return true;
}
function throwPartOut(part, direction) {
  const group = geometryById.get(part?.id);
  if (!part || !group || part.userHidden) return false;
  if (partDetailMode) closePartView();
  const push = direction.clone().normalize();
  if (push.lengthSq() < 0.001) push.set(1, 0.3, 0);
  throwAnimations.push({
    part, group, start: group.position.clone(), end: group.position.clone().addScaledVector(push, 4.1),
    scale: group.scale.clone(), rotation: group.rotation.clone(), startedAt: performance.now(), duration: 360,
  });
  showToast(`${part.name} tossed out · say “undo” or “show all” to restore it`);
  return true;
}
function moveGrabbedPart(state, point, now) {
  const group = geometryById.get(state.grabbedPartId);
  if (!group || !state.grabStartPoint || !state.grabStartPosition) return;
  const deltaX = point.x - state.grabStartPoint.x;
  const deltaY = point.y - state.grabStartPoint.y;
  const distance = Math.hypot(deltaX, deltaY);
  state.grabMoved ||= distance > 0.035;
  camera.updateMatrixWorld();
  modelRoot.updateMatrixWorld();
  const modelInverse = modelRoot.quaternion.clone().invert();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).applyQuaternion(modelInverse);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).applyQuaternion(modelInverse);
  const viewHeight = camera.position.distanceTo(controls.target) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const modelScale = Math.max(0.001, modelRoot.scale.x || 1);
  group.position.copy(state.grabStartPosition)
    .addScaledVector(right, deltaX * viewHeight * camera.aspect / modelScale)
    .addScaledVector(up, -deltaY * viewHeight / modelScale);
  if (state.grabLastPoint && state.grabLastTime) {
    const seconds = Math.max(0.016, (now - state.grabLastTime) / 1000);
    const speed = Math.hypot(point.x - state.grabLastPoint.x, point.y - state.grabLastPoint.y) / seconds;
    const nearEdge = point.x < 0.075 || point.x > 0.925 || point.y < 0.07 || point.y > 0.93;
    if (nearEdge && distance > 0.22 && speed > 1.05) {
      state.throwQualified = true;
      state.throwDirection = new THREE.Vector3(deltaX * camera.aspect, -deltaY, 0)
        .applyQuaternion(camera.quaternion)
        .applyQuaternion(modelInverse);
    }
  }
  state.grabLastPoint = { ...point };
  state.grabLastTime = now;
}
function finishGrabbedPartGesture(state) {
  const part = components.find((item) => item.id === state.grabbedPartId);
  const group = geometryById.get(state.grabbedPartId);
  if (!part || !group) return false;
  const id = state.grabbedPartId;
  if (state.throwQualified) {
    group.position.copy(state.grabStartPosition || group.position);
    throwPartOut(part, state.throwDirection || new THREE.Vector3(1, 0, 0));
    completeGesturePractice('discard');
  } else {
    group.position.copy(state.grabStartPosition || group.position);
    openPartView(id);
  }
  state.grabbedPartId = null;
  state.grabStartPosition = null;
  state.grabStartPoint = null;
  state.grabLastPoint = null;
  state.grabLastTime = 0;
  state.grabMoved = false;
  state.throwQualified = false;
  state.throwDirection = null;
  return true;
}
function updateThrownParts(now) {
  for (let index = throwAnimations.length - 1; index >= 0; index--) {
    const item = throwAnimations[index];
    const progress = THREE.MathUtils.clamp((now - item.startedAt) / item.duration, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    item.group.position.lerpVectors(item.start, item.end, eased);
    item.group.scale.copy(item.scale).multiplyScalar(1 - eased * 0.78);
    item.group.rotation.x = item.rotation.x + eased * 0.7;
    item.group.rotation.z = item.rotation.z + eased * 1.2;
    if (progress < 1) continue;
    item.group.scale.copy(item.scale);
    item.group.rotation.copy(item.rotation);
    setPartVisible(item.part, false);
    throwAnimations.splice(index, 1);
  }
}
function setAllPartsVisible(visible, recordUndo = true) {
  if (partDetailMode) closePartView();
  const previous = components.map((part) => ({ part, visible: geometryById.get(part.id)?.visible !== false, hidden: !!part.userHidden }));
  const changed = previous.some((item) => item.visible !== visible || item.hidden === visible);
  if (!changed) return false;
  if (recordUndo) pushEditUndo(() => {
    for (const snapshot of previous) {
      const group = geometryById.get(snapshot.part.id);
      if (group) group.visible = snapshot.visible;
      snapshot.part.userHidden = snapshot.hidden;
    }
    updateSelection();
  });
  for (const part of components) {
    const group = geometryById.get(part.id);
    if (group) group.visible = visible;
    part.userHidden = !visible;
  }
  if (visible && (!selectedPart() || selectedPart()?.userHidden)) selectedId = components[0]?.id || 'full-engine';
  updateSelection();
  return true;
}
function undoLastEdit() {
  const undo = editUndoStack.pop();
  if (!undo) return false;
  undo();
  showToast('Last part edit undone');
  return true;
}
function resetPartColor(part) {
  const defaults = editColorDefaults.get(part?.id);
  if (!part || !defaults?.length) return false;
  const oldColor = part.customColor;
  const oldLabel = part.materials;
  const current = defaults.map(({ material }) => ({ material, color: material.color.clone() }));
  defaults.forEach(({ material, color }) => material.color.copy(color));
  part.customColor = null;
  part.materials = part.source?.includes('Sculta') ? 'Sculta PBR study material' : 'Imported model material';
  pushEditUndo(() => {
    current.forEach(({ material, color }) => material.color.copy(color));
    part.customColor = oldColor;
    part.materials = oldLabel;
    updateColorPresentation();
  });
  updateColorPresentation();
  return true;
}

function updatePartPanel(part) {
  $('#partTitle').textContent = part.name;
  modelMarks?.part(part);
  doubts?.refresh();
  $('#partSystem').textContent = [part.system, part.parent ? `PART OF ${part.parent}` : ''].filter(Boolean).join(' · ');
  $('#partSystem').classList.toggle('hidden', !part.system && !part.parent);
  $('#partDescription').textContent = part.description || 'Imported component from the selected 3D model.';
  const referenceImage = $('#partReferenceImage');
  if (projectInfo?.imageDataUrl) {
    referenceImage.src = projectInfo.imageDataUrl;
    referenceImage.classList.remove('hidden');
  } else {
    referenceImage.removeAttribute('src');
    referenceImage.classList.add('hidden');
  }
  $('#partSource').textContent = part.source || 'Imported GLB';
  $('#partDimensions').textContent = part.dimensions || 'Model units unknown';
  $('#partMaterials').textContent = part.materials || 'Not named in source file';
  $('#partAccuracy').textContent = part.accuracy || 'Imported as supplied';
  $('#partAnswer').classList.add('hidden');
  $('#partAnswer').replaceChildren();
  const sources = $('#partSources');
  sources.replaceChildren();
  const quotes = projectInfo?.assembly ? (part.evidence || []) : [];
  if (part.sources?.length || quotes.length) {
    const label = document.createElement('span');
    label.textContent = projectInfo?.assembly ? 'EVIDENCE FOR THIS PART' : 'OBJECT RESEARCH LINKS · NOT GEOMETRY SOURCES';
    sources.append(label);
    for (const quote of quotes.slice(0, 3)) {
      const line = document.createElement('p');
      line.textContent = quote;
      sources.append(line);
    }
    for (const source of (part.sources || []).slice(0, 4)) {
      const sourceUrl = safeSourceUrl(source.url);
      if (!sourceUrl) continue;
      const link = document.createElement('a');
      link.href = sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = source.title;
      sources.append(link);
    }
    sources.classList.remove('hidden');
  } else sources.classList.add('hidden');
}

function openPartView(id) {
  if (upgrades?.pick(id)) return;
  stopPartQuestion();
  const part = components.find((item) => item.id === id);
  const group = geometryById.get(id);
  if (!part || !group) return;
  showHowPanel(false);
  if (!partDetailMode) detailVisibility = new Map(components.map((item) => [item.id, geometryById.get(item.id)?.visible !== false]));
  partDetailMode = true;
  selectedId = id;
  for (const item of components) {
    const itemGroup = geometryById.get(item.id);
    if (itemGroup) itemGroup.visible = item.id === id;
  }
  experience.classList.add('part-detail');
  $('#partPanel').classList.remove('hidden');
  $('#sceneSubtitle').textContent = 'Pinch and move to turn this component · Esc returns to the assembly';
  updateSelection();
  focusModel(1.32, 4.5);
  const viewShift = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(-0.88);
  camera.position.add(viewShift);
  controls.target.add(viewShift);
  controls.update();
  updateStatus('Inspecting component', part.name);
  playActionCue('lock');
  if (soundEnabled && !objectAudio) {
    clearGeneratedSound();
    if (createObjectSound()) syncObjectSound();
  }
}

function closePartView() {
  if (!partDetailMode) return;
  stopPartQuestion();
  partDetailMode = false;
  if (detailVisibility) {
    for (const [id, visible] of detailVisibility) {
      const group = geometryById.get(id);
      if (group) group.visible = visible;
    }
  }
  detailVisibility = null;
  selectedId = components[0]?.id || 'full-engine';
  experience.classList.remove('part-detail');
  $('#partPanel').classList.add('hidden');
  $('#sceneSubtitle').textContent = projectInfo?.anatomy === 'human-heart'
    ? 'Anterior view · patient’s right is viewer-left · rotate to explore'
    : 'Pinch to rotate · two hands to move and scale';
  updateSelection();
  focusModel();
  updateStatus(projectInfo?.anatomy === 'human-heart' && engineMotion ? 'Blood flow in motion' : exploded ? 'Assembly exploded' : 'Model ready', projectInfo?.anatomy === 'human-heart' ? 'Blue: right heart → lungs · red: left heart → body' : 'Full model restored');
}

function selectAt(clientX, clientY, commit = true) {
  const rect = canvas.getBoundingClientRect();
  const cursor = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  const raycaster = new THREE.Raycaster();
  raycaster.params.Points.threshold = Math.max(0.045, camera.position.distanceTo(controls.target) * 0.012);
  raycaster.setFromCamera(cursor, camera);
  if (hologramMix > 0.3) {
    let nearest = Infinity;
    let nearestId = null;
    for (const component of components) {
      const group = geometryById.get(component.id);
      if (!group?.visible || !component.localBounds) continue;
      group.updateWorldMatrix(true, false);
      const worldBounds = component.localBounds.clone().applyMatrix4(group.matrixWorld);
      const point = raycaster.ray.intersectBox(worldBounds, new THREE.Vector3());
      if (!point) continue;
      const distance = point.distanceTo(raycaster.ray.origin);
      if (distance < nearest) { nearest = distance; nearestId = component.id; }
    }
    if (nearestId && commit && selectedId !== nearestId) {
      selectedId = nearestId;
      updateSelection();
    }
    return nearestId;
  }
  const hit = raycaster.intersectObjects([...geometryById.values()], true).find((entry) => {
    let object = entry.object;
    while (object && object !== modelRoot) {
      if (!object.visible) return false;
      object = object.parent;
    }
    return !upgrades?.teacher.cutAway(entry.point);
  });
  if (!hit) return null;
  let object = hit.object;
  while (object && !object.userData.componentId) object = object.parent;
  const id = object?.userData.componentId;
  if (!id) return null;
  if (commit && selectedId !== id) {
    selectedId = id;
    updateSelection();
  }
  return id;
}
canvas.addEventListener('pointerdown', (event) => { pointerDown = { x: event.clientX, y: event.clientY }; });
canvas.addEventListener('pointerup', (event) => {
  if (!pointerDown) return;
  if (Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) < 5) {
    const id = selectAt(event.clientX, event.clientY);
    if (id) openPartView(id);
  }
  pointerDown = null;
});

$('#closePartButton').addEventListener('click', closePartView);
$('#backToAssemblyButton').addEventListener('click', closePartView);

function focusModel(fitScale = 1.5, minDistance = 8) {
  const bounds = new THREE.Box3().setFromObject(modelRoot);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const longestSide = Math.max(size.x, size.y, size.z, 0.8);
  const distance = longestSide / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5))) * fitScale;
  controls.target.copy(center);
  const direction = projectInfo?.anatomy === 'human-heart' ? new THREE.Vector3(0, 0.025, 1) : new THREE.Vector3(5.2, 3.1, 6.2).normalize();
  camera.position.copy(center).addScaledVector(direction, Math.max(minDistance, distance));
  controls.update();
}
function updateStatus(text, footer) {
  $('#statusText').textContent = text;
  if (footer) $('#footerStatus').textContent = footer;
}
function showToast(message, error) {
  const toast = $('#toast');
  $('#toastMessage').textContent = message;
  toast.classList.toggle('error', !!error);
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 3000);
}

const v8GuideSteps = [
  { title: 'Intake', text: 'Air and fuel enter the cylinders as the piston moves down.' },
  { title: 'Compression', text: 'The piston moves up and compresses the mixture before ignition.' },
  { title: 'Power', text: 'Combustion pushes the piston down and turns the crankshaft.' },
  { title: 'Exhaust', text: 'The piston moves up again and pushes exhaust gas out of the cylinder.' },
];

function guideStepsForCurrentModel() {
  const workedOut = upgrades?.guideSteps();
  if (workedOut) return workedOut;
  if (projectInfo?.sample === 'standard-v8') return v8GuideSteps;
  if (projectInfo?.anatomy === 'human-heart') return [
    { title: 'Anterior orientation', text: 'This is a front view. Anatomical right is on your left; the right ventricle makes much of the visible front surface. Rotate to see how the left atrium sits farther back.' },
    { title: 'Return from the body', text: 'Oxygen-poor blood arrives through the superior vena cava from above and inferior vena cava from below, entering the right atrium.' },
    { title: 'Right atrium → right ventricle', text: 'Blood crosses the tricuspid valve into the right ventricle. The valve closes during ventricular contraction to limit backflow.' },
    { title: 'Right ventricle → lungs', text: 'The right ventricle sends blood through the pulmonary valve and pulmonary trunk, which branches into the pulmonary arteries. Blue means oxygen-poor in this teaching diagram.' },
    { title: 'Lungs → left atrium', text: 'After gas exchange in the lungs, oxygen-rich blood returns in four pulmonary veins and enters the left atrium.' },
    { title: 'Left atrium → left ventricle', text: 'Blood passes through the mitral valve into the thick-walled left ventricle. The septum separates the ventricles.' },
    { title: 'Left ventricle → body', text: 'The left ventricle pumps through the aortic valve into the aorta and its arch branches. Red marks oxygen-rich blood here; the coronary arteries supply the heart muscle.' },
    { title: 'Limits of this model', text: 'This is an educational, front cutaway diagram with illustrative proportions. It is not a patient MRI mesh, does not show every tiny vessel, and is not for diagnosis.' },
  ];
  if (projectAnalysis) {
    const candidates = (projectAnalysis.components || []).slice(0, 7).map((component) => ({
      title: component.name,
      text: (component.function || component.description || 'Candidate part from reference images.') + ' · ' + (component.provenance || 'inferred') + ' suggestion.',
    }));
    return [{ title: 'Reference summary', text: projectAnalysis.summary }, ...candidates];
  }
  if (projectInfo?.generator === 'local-procedural') return components.map((component) => ({
    title: component.name,
    text: component.description + ' This is a visual approximation generated locally from the prompt.',
  }));
  if (projectInfo?.notes?.trim()) return [{ title: 'Project notes', text: projectInfo.notes }];
  if (importedFile && modelActions.length) return modelActions.map((action) => ({
    title: action.getClip().name || 'Model animation',
    text: 'This animation clip came with the imported GLB. Its movement is shown as authored in the file.',
  }));
  if (importedFile) return [{
    title: 'Model inventory',
    text: components.length + ' named top-level parts were found in this GLB. The file does not include a verified explanation of how they work.',
  }];
  return v8GuideSteps;
}

function updateGuide(index) {
  const steps = guideStepsForCurrentModel();
  if (!steps.length) return;
  guideStep = ((index % steps.length) + steps.length) % steps.length;
  const step = steps[guideStep];
  $('#howStepIndex').textContent = String(guideStep + 1).padStart(2, '0') + ' / ' + String(steps.length).padStart(2, '0');
  $('#howProgressFill').style.width = ((guideStep + 1) / steps.length * 100) + '%';
  $('#howStepTitle').textContent = step.title;
  $('#howStepText').textContent = step.text;
  $('#howNote').textContent = projectAnalysis
    ? 'Gemini reference analysis · candidate functions are suggestions and need review.'
    : projectInfo?.anatomy === 'human-heart'
      ? 'Educational anatomy illustration · orientation and flow are labeled · not patient-specific or diagnostic.'
    : projectInfo?.sample === 'standard-v8'
      ? 'Standard V8 teaching sample · dimensions, firing order, and timing are not engine-specific.'
    : projectInfo?.generator === 'local-procedural'
      ? 'Free procedural preview · shapes and functions are illustrative, not verified.'
    : projectInfo?.notes
      ? 'Based on notes you added to this project.'
      : importedFile
        ? 'Imported file metadata · explanations and physical behavior are not verified.'
        : 'Illustrative V8 cycle · timing and firing order are not engine-specific.';
  $('#narrateStepButton span').textContent = (voiceAudio || window.speechSynthesis?.speaking) ? 'Stop voice' : 'Listen';
  upgrades?.guideStep(step);
}

function showHowPanel(force) {
  const open = force == null ? $('#howPanel').classList.contains('hidden') : force;
  if (open && partDetailMode) closePartView();
  $('#howPanel').classList.toggle('hidden', !open);
  guideAuto = !!open && engineMotion && !importedFile && !projectInfo?.generator;
  if (open) updateGuide(guideStep);
  if (open) upgrades?.closeLesson();
  else {
    stopVoicePlayback();
    upgrades?.guideClosed();
  }
}

function speakGuideStep() {
  if (voiceAudio || window.speechSynthesis?.speaking) {
    stopVoicePlayback();
    $('#narrateStepButton span').textContent = 'Listen';
    return;
  }
  const steps = guideStepsForCurrentModel();
  const step = steps[guideStep];
  if (!step) return;
  speakVoice(step.title + '. ' + step.text);
  $('#narrateStepButton span').textContent = 'Stop voice';
}

function syncSoundButton() {
  const button = $('#soundButton');
  button.classList.toggle('active', soundEnabled);
  button.querySelector('span').textContent = soundEnabled ? 'Sound on' : 'Sound';
  button.title = objectAudio
    ? 'Play or mute your sound recording'
    : 'Play or mute an illustrative sound for this object';
}

function soundProfileForObject() {
  return upgrades ? upgrades.teacher.describe() : { key: 'unknown', label: '', recipe: null };
}

async function searchOpenSounds() {
  const query = $('#objectSoundSearchInput').value.trim();
  const results = $('#openSoundResults');
  if (!query) {
    results.innerHTML = '<small>Type an object or sound to search for.</small>';
    return;
  }
  results.innerHTML = '<small>Searching Freesound recordings…</small>';
  try {
    const searchResponse = await fetch(`/api/sounds/search?query=${encodeURIComponent(query)}&page_size=8`, { headers: { Accept: 'application/json' } });
    const searchPayload = await searchResponse.json().catch(() => ({}));
    if (!searchResponse.ok) throw new Error(searchPayload.detail || 'Freesound did not respond.');
    const matches = searchPayload.results || [];
    results.replaceChildren();
    if (!matches.length) {
      results.innerHTML = '<small>No recordings matched. Try a shorter query such as “heartbeat” or “engine idle”.</small>';
      return;
    }
    for (const match of matches) {
      const row = document.createElement('div');
      row.className = 'open-sound-row';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'open-sound-result';
      const title = document.createElement('strong');
      title.textContent = match.title;
      const attribution = document.createElement('small');
      attribution.textContent = [match.license, match.artist, `${Number(match.duration || 0).toFixed(1)} s`].filter(Boolean).join(' · ');
      button.append(title, attribution);
      button.addEventListener('click', () => useOpenSound({
        title: match.title,
        url: match.preview_url,
        sourceUrl: match.source_url,
        artist: match.artist,
        license: match.license,
        licenseUrl: match.license_url,
      }));
      const source = document.createElement('a');
      source.className = 'open-sound-source';
      source.href = match.source_url;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      source.textContent = 'View sound and license';
      row.append(button, source);
      results.append(row);
    }
  } catch (error) {
    results.innerHTML = `<small>${escapeHtml(error.message || 'Freesound search failed. The built-in synthesized sound still works offline.')}</small>`;
  }
}

function useOpenSound(sound) {
  if (!sound?.url) return;
  let hostname = '';
  try { hostname = new URL(sound.url).hostname; } catch { return; }
  if (!['cdn.freesound.org', 'upload.wikimedia.org'].includes(hostname)) return;
  if (objectAudio) objectAudio.pause();
  if (objectAudioUrl) URL.revokeObjectURL(objectAudioUrl);
  objectAudioUrl = null;
  clearGeneratedSound();
  objectAudio = new Audio();
  if (hostname === 'upload.wikimedia.org') objectAudio.crossOrigin = 'anonymous'; // lets the waves follow the real loudness
  objectAudio.src = sound.url;
  objectAudio.preservesPitch = false;
  objectAudio.loop = false;
  objectAudio.addEventListener('ended', () => { if (openSoundAttribution?.source === sound.sourceUrl && soundEnabled) { soundEnabled = false; syncObjectSound(); } });
  objectAudio.preload = 'auto';
  objectAudio.volume = soundVolume;
  soundEnabled = true;
  openSoundAttribution = { title: sound.title, source: sound.sourceUrl, license: sound.license, license_url: sound.licenseUrl, artist: sound.artist };
  if (projectInfo) projectInfo.openSound = openSoundAttribution;
  syncObjectSound();
  showToast(`Playing open recording · ${sound.license}${sound.artist ? ` · ${sound.artist}` : ''}`);
}

const playRecording = (found) => useOpenSound({ title: found.title, url: found.url, sourceUrl: found.source, artist: found.artist, license: found.licence, licenseUrl: found.licence_url });
let soundSearch = 0;
/** Look for a free recording of the real object, and say so when there is none. */
async function findRealSound() {
  const mine = soundSearch += 1, info = projectInfo, name = info?.name || '';
  if (!name) return;
  showToast(`Looking for a free recording of a ${name.toLowerCase()}…`);
  const { found: [found], busy } = await soundBoard.open();
  if (mine !== soundSearch || info !== projectInfo) return;
  if (found) { playRecording(found); soundBoard.started(found.url); return; }
  if (upgrades.teacher.subject.data?.kind === 'machine' && upgrades.teacher.useAnyMachine()) {
    if (setSoundEnabled(true)) return;
  }
  showToast(busy || `FORM found no recording of ${name.toLowerCase()}, so it stays quiet. Use More to add your own.`);
}

function createObjectSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (audioContext || !AudioContextClass) return !!audioContext;
  audioContext = new AudioContextClass();
  objectSound = upgrades.teacher.startSound(audioContext);
  return true;
}

function clearGeneratedSound() {
  if (audioContext) audioContext.close().catch(() => {});
  audioContext = null;
  objectSound = null;
  upgrades?.teacher.dropSound();
}

function clearObjectAudio() {
  if (objectAudio) objectAudio.pause();
  objectAudio = null;
  if (objectAudioUrl) URL.revokeObjectURL(objectAudioUrl);
  objectAudioUrl = null;
  openSoundAttribution = null;
  clearGeneratedSound();
  soundEnabled = false;
  syncObjectSound();
}

function syncObjectSound() {
  if (objectAudio) {
    objectAudio.volume = soundVolume;
    if (soundEnabled) objectAudio.play().catch(() => {});
    else objectAudio.pause();
  }
  if (audioContext) {
    if (audioContext.state === 'suspended' && soundEnabled) audioContext.resume().catch(() => {});
    objectSound?.volume(soundEnabled ? soundVolume : 0);
  }
  if (!soundEnabled) soundBoard?.stopped();
  syncSoundButton();
}

function openSavedModelDatabase() {
  if (savedModelDbPromise) return savedModelDbPromise;
  savedModelDbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser does not support the local model library.'));
    const request = indexedDB.open('form-object-library', 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('models')) database.createObjectStore('models', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('modelFiles')) database.createObjectStore('modelFiles', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open the local model library.'));
    request.onblocked = () => reject(new Error('Close an older FORM tab to open the local model library.'));
  });
  return savedModelDbPromise;
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('The local model library request failed.'));
  });
}

async function listSavedModels() {
  const database = await openSavedModelDatabase();
  const transaction = database.transaction('models', 'readonly');
  const records = await idbRequest(transaction.objectStore('models').getAll());
  return records.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
}

async function loadSavedModelFile(id) {
  const database = await openSavedModelDatabase();
  const transaction = database.transaction('modelFiles', 'readonly');
  const record = await idbRequest(transaction.objectStore('modelFiles').get(id));
  if (!record?.blob) throw new Error('The saved 3D file is missing from this browser.');
  return record.blob;
}

async function removeSavedModel(id) {
  const database = await openSavedModelDatabase();
  const transaction = database.transaction(['models', 'modelFiles'], 'readwrite');
  transaction.objectStore('models').delete(id);
  transaction.objectStore('modelFiles').delete(id);
  await new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Could not remove this saved model.'));
    transaction.onabort = () => reject(transaction.error || new Error('Could not remove this saved model.'));
  });
  if (activeSavedModelId === id) activeSavedModelId = null;
  await renderSavedModelLibrary();
}

function savedModelProjectInfo() {
  const info = projectInfo || {};
  return {
    name: info.name || modelRoot.name || 'FORM model',
    notes: info.notes || '',
    generator: info.generator || (importedFile ? 'imported-glb' : 'local-demo'),
    geometryEngine: info.geometryEngine || '',
    geometryValidation: info.geometryValidation || null,
    category: info.category || 'imported',
    soundKey: info.soundKey || inferSoundKey(info.name || modelRoot.name),
    sources: Array.isArray(info.sources) ? info.sources : [],
    referenceImageSource: info.referenceImageSource || null,
    anatomy: info.anatomy || '',
    sample: info.sample || '',
    assetId: info.assetId || '',
    assetCredit: info.assetCredit || '',
    assetLicense: info.assetLicense || '',
    assetUrl: info.assetUrl || '',
    units: info.units || '',
    metresPerUnit: info.metresPerUnit ?? null,
    sourceAccuracyNote: info.sourceAccuracyNote || '',
    assembly: info.assembly || null,
  };
}

function restoreRealScale(exportRoot) {
  // The viewport fits every model to one size. Files must keep the real metres of the assembly.
  if (!projectInfo?.assembly || !projectInfo.modelScale) return;
  exportRoot.position.set(0, 0, 0);
  exportRoot.rotation.set(0, 0, 0);
  exportRoot.scale.setScalar(1 / projectInfo.modelScale);
  for (const part of components) {
    exportRoot.traverse((object) => { if (object.isGroup && object.userData.componentId === part.id && part.home) object.position.copy(part.home); });
  }
}

/** The parts that the file's own animation moves. */
function artistMoves() {
  const moved = new Set();
  for (const action of modelActions) for (const track of action.getClip().tracks) {
    const node = THREE.PropertyBinding.findNode(modelRoot, THREE.PropertyBinding.parseTrackName(track.name).nodeName);
    for (let holder = node; holder; holder = holder.parent) if (holder.isGroup && geometryById.get(holder.userData.componentId) === holder) { moved.add(holder.userData.componentId); break; }
    // A clip can also move something that holds several parts.
    node?.traverse((child) => { if (child.isMesh && child.userData.componentId) moved.add(child.userData.componentId); });
  }
  return [...moved];
}

/** Puts the parts back where the file has them, for saving and exporting. */
function restArtistClips() {
  const times = modelActions.map((action) => action.time);
  for (const action of modelActions) action.stop();
  return () => modelActions.forEach((action, index) => { action.play(); action.paused = !engineMotion; action.time = times[index]; });
}

async function makeSavedModelBlob() {
  const resume = upgrades?.pause();
  const exportRoot = modelRoot.clone(true);
  resume?.();
  exportRoot.traverse((object) => {
    if (object.userData.isHologramPoint || object.userData.isHologramShell) object.visible = false;
    else if (object.userData.componentId) object.visible = true;
  });
  restoreRealScale(exportRoot);
  exportRoot.updateMatrixWorld(true);
  const animations = modelActions.map((action) => action.getClip()).filter(Boolean);
  const data = await new GLTFExporter().parseAsync(exportRoot, { binary: true, onlyVisible: true, animations });
  return new Blob([data], { type: 'model/gltf-binary' });
}

async function saveCurrentModel({ quiet = false } = {}) {
  if (projectAwaitingModel || !components.length) return false;
  try {
    const database = await openSavedModelDatabase();
    const blob = await makeSavedModelBlob();
    if (!blob.size) throw new Error('The model exporter returned an empty file.');
    if (blob.size > 150 * 1024 * 1024) throw new Error('This model is over FORM’s 150 MB local save limit. Export it to a file instead.');
    const now = new Date().toISOString();
    const id = activeSavedModelId || (crypto.randomUUID ? crypto.randomUUID() : `form-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const info = savedModelProjectInfo();
    const previous = savedModelsCache.find((record) => record.id === id);
    const manifest = createObjectManifest();
    const record = {
      id,
      name: info.name,
      filename: exportFilename('glb'),
      description: info.notes,
      source: info.generator,
      category: info.category,
      partCount: components.length,
      savedAt: now,
      createdAt: previous?.createdAt || now,
      projectInfo: info,
      manifest,
      bytes: blob.size,
    };
    const transaction = database.transaction(['models', 'modelFiles'], 'readwrite');
    transaction.objectStore('models').put(record);
    transaction.objectStore('modelFiles').put({ id, blob });
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('The browser could not save this model.'));
      transaction.onabort = () => reject(transaction.error || new Error('The browser could not save this model.'));
    });
    activeSavedModelId = id;
    await renderSavedModelLibrary();
    if (!quiet) showToast('Model saved to this device');
    return true;
  } catch (error) {
    showToast(error.message || 'Could not save this model in the browser.', true);
    return false;
  }
}

async function renderSavedModelLibrary() {
  const list = $('#savedModelList');
  if (!list) return;
  try {
    savedModelsCache = await listSavedModels();
    list.replaceChildren();
    const count = savedModelsCache.length;
    $('#savedModelCount').textContent = `${count} ${count === 1 ? 'model' : 'models'} saved here`;
    $('#sidebarSavedModelCount').textContent = String(count);
    $('#sidebarSavedModelCount').classList.toggle('hidden', !count);
    if (!count) {
      const empty = document.createElement('p');
      empty.className = 'parts-list-empty';
      empty.textContent = 'Models you create or import will be saved here automatically.';
      list.append(empty);
      return;
    }
    for (const record of savedModelsCache) {
      const card = document.createElement('article');
      card.className = 'saved-model-card';
      const copy = document.createElement('div');
      copy.className = 'saved-model-copy';
      const title = document.createElement('strong');
      title.textContent = record.name || 'Saved model';
      const meta = document.createElement('small');
      const date = record.savedAt ? new Date(record.savedAt).toLocaleDateString() : 'Saved on this device';
      const source = record.source === 'hunyuan3d-shape' ? 'Hunyuan3D mesh' : record.source === 'gemini-sculta' ? 'Illustrative preview' : record.source === 'source-assembly' ? 'Source assembly' : record.source === 'imported-glb' ? 'Imported GLB' : 'FORM model';
      meta.textContent = `${source} · ${record.partCount || 0} parts · ${date}`;
      copy.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'saved-model-actions';
      const open = document.createElement('button');
      open.className = 'saved-model-open';
      open.type = 'button';
      open.textContent = 'Open';
      open.addEventListener('click', () => openSavedModel(record));
      const remove = document.createElement('button');
      remove.className = 'saved-model-delete';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = `Remove ${record.name || 'saved model'} from this device`;
      remove.setAttribute('aria-label', remove.title);
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try { await removeSavedModel(record.id); showToast('Saved model removed from this device'); }
        catch (error) { showToast(error.message || 'Could not remove this model.', true); }
      });
      actions.append(open, remove);
      card.append(copy, actions);
      list.append(card);
    }
  } catch (error) {
    list.replaceChildren();
    const message = document.createElement('p');
    message.className = 'parts-list-empty';
    message.textContent = error.message || 'The local model library is unavailable.';
    list.append(message);
    $('#savedModelCount').textContent = 'Library unavailable';
  }
}

async function openSavedModel(record) {
  try {
    const blob = await loadSavedModelFile(record.id);
    const file = new File([blob], record.filename || `${record.name || 'saved-model'}.glb`, { type: 'model/gltf-binary' });
    await importModel(file, record);
    $('#savedModelsDrawer').classList.add('hidden');
    showToast(`${record.name || 'Saved model'} opened from this device`);
  } catch (error) {
    showToast(error.message || 'Could not open this saved model.', true);
  }
}

function openSavedModelsDrawer() {
  $('#partsDrawer').classList.add('hidden');
  $('#savedModelsDrawer').classList.remove('hidden');
  renderSavedModelLibrary();
}

function setModelReady(ready) {
  guideStep = 0;
  projectAwaitingModel = !ready;
  upgrades?.modelChanged(ready);
  modelMarks?.model(ready);
  soundBoard?.forget();
  doubts?.model(ready);
  experience.classList.toggle('no-model', !ready);
  modelRoot.visible = ready;
  controls.enabled = ready;
  $('#emptyProject').classList.toggle('hidden', ready);
  $('#sidebarPartsButton').disabled = !ready;
  $('#sidebarGestureButton').disabled = !ready;
  for (const id of ['gestureButton', 'explodeButton', 'hologramButton', 'motionButton', 'xrayButton', 'soundButton', 'openSoundSearchButton', 'customSoundButton', 'moreControlsButton', 'partsButton', 'pepperGhostButton', 'qualityButton', 'saveModelButton', 'exportGlbButton', 'exportStepButton', 'exportManifestButton', 'exportResearchSheetButton', 'screenshotButton', 'recordClipButton', 'explainerVideoButton']) $( '#' + id).disabled = !ready;
  $('#explodeButton').disabled = !ready || components.length < 2;
  $('#explodeButton').title = components.length < 2 ? 'Explode is unavailable because this model has one part.' : 'Separate model parts for inspection';
  if (!ready) {
    $('#partCount').textContent = 'NO MODEL';
    $('#sceneStatus').classList.add('is-imported');
    $('#statusText').textContent = 'Waiting for 3D model';
    $('#footerStatus').textContent = 'Describe an object to begin';
  } else {
    updatePartCount();
    const save = () => saveCurrentModel({ quiet: true });
    if ('requestIdleCallback' in window) window.requestIdleCallback(save, { timeout: 1800 });
    else window.setTimeout(save, 100);
  }
}

function openProjectDialog() {
  projectAnalysis = null;
  pendingBuildPlan = null;
  referenceFiles = [];
  generatedReferenceImage = null;
  generatedReferenceSource = null;
  if (referencePreviewUrl) URL.revokeObjectURL(referencePreviewUrl);
  referencePreviewUrl = null;
  $('#projectNameInput').value = '';
  $('#projectBriefInput').value = '';
  $('#referenceFilesInput').value = '';
  $('#referenceFileLabel').textContent = 'Use a clear photo. If none is added, FORM looks for a free Commons photo before trying Gemini.';
  $('#objectImagePreview').removeAttribute('src');
  $('#objectImagePreview').classList.add('hidden');
  $('#removeReferenceImageButton').classList.add('hidden');
  $('#referenceStatus').textContent = 'Nothing is sent until you create the object or generate an image.';
  $('#referenceStatus').className = 'research-status';
  $('#projectDialogTitle').textContent = 'Create an object';
  $('#projectDialogIntro').textContent = 'FORM researches the object, then builds each part as its own solid. One click runs it to the end.';
  $('#imageShapeButton').disabled = false;
  $('#imageShapeButton').textContent = 'Image shape (one mesh)';
  $('#generateObjectButton').disabled = assemblyBuildActive;
  $('#generateObjectButton').textContent = assemblyBuildActive ? 'Build running…' : 'Build realistic model';
  $('#localFallbackButton').disabled = false;
  $('#localFallbackButton').textContent = 'Quick local preview';
  $('#projectOverlay').classList.remove('is-building');
  $('.project-dialog').classList.remove('is-building');
  $('#liveBuildPanel').classList.add('hidden');
  $('#analysisResult').classList.add('hidden');
  $('#analysisResult').textContent = '';
  renderRecentStudies();
  $('#projectOverlay').classList.remove('hidden');
  checkGenerationEngines();
  $('#projectNameInput').focus();
}

function readRecentStudies() {
  try {
    const records = JSON.parse(localStorage.getItem('voir-recent-studies') || '[]');
    return Array.isArray(records) ? records.filter((record) => record?.result?.components?.length) : [];
  } catch (error) { return []; }
}

function rememberRecentStudy(record) {
  const records = readRecentStudies().filter((item) => item.name !== record.name);
  records.unshift({ ...record, savedAt: new Date().toISOString() });
  try { localStorage.setItem('voir-recent-studies', JSON.stringify(records.slice(0, 5))); } catch (error) { /* local persistence is optional */ }
  renderRecentStudies();
}

function renderRecentStudies() {
  const wrapper = $('#recentObjects');
  const list = $('#recentObjectList');
  if (!wrapper || !list) return;
  const records = readRecentStudies();
  list.replaceChildren();
  wrapper.classList.toggle('hidden', !records.length);
  for (const record of records) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = record.name;
    button.title = 'Reopen this saved research study without another Gemini request';
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        if (record.anatomy === 'human-heart') {
          buildHeartAnatomyStudy(record.name, record.description || '');
          return;
        }
        const scultaAsset = await createScultaAssembly(record.result);
        const usedSculta = await buildGeminiStudy(record.result, record.name, record.description || '', null, scultaAsset);
        showToast(usedSculta ? 'Saved study reopened · Sculta checked its solid parts' : 'Saved study reopened');
      } catch (error) {
        showToast(error.message || 'Could not reopen this saved study.', true);
      } finally {
        button.disabled = false;
      }
    });
    list.append(button);
  }
}

function closeProjectDialog() {
  clearLiveBuildPreview(false);
  $('#projectOverlay').classList.remove('is-building');
  $('.project-dialog').classList.remove('is-building');
  $('#liveBuildPanel').classList.add('hidden');
  $('#projectDialogTitle').textContent = 'Create an object';
  $('#projectDialogIntro').textContent = 'FORM researches the object, then builds each part as its own solid. One click runs it to the end.';
  $('#projectOverlay').classList.add('hidden');
}

function renderAnalysis(result) {
  const box = $('#analysisResult');
  box.replaceChildren();
  const heading = document.createElement('strong');
  heading.className = 'review-plan-heading';
  heading.textContent = result.subject + ' · ' + (result.category || 'OBJECT') + ' · REVIEW BEFORE BUILD';
  const summary = document.createElement('p');
  summary.className = 'review-plan-summary';
  summary.textContent = result.summary;
  const planMeta = document.createElement('small');
  planMeta.className = 'review-plan-meta';
  planMeta.textContent = result.sources?.length
    ? `Web grounded · ${result.sources.length} source links · ${result.components?.length || 0} proposed parts`
    : `No source citations returned · ${result.components?.length || 0} proposed parts need careful review`;
  box.append(heading, summary, planMeta);
  if (result.components?.length) {
    const list = document.createElement('div');
    list.className = 'review-part-list';
    for (const [index, item] of result.components.entries()) {
      const row = document.createElement('div');
      row.className = 'review-part';
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = true;
      toggle.dataset.componentIndex = String(index);
      toggle.setAttribute('aria-label', `Include ${item.name} in the 3D model`);
      const copy = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.name;
      const meta = document.createElement('small');
      meta.textContent = [item.system || 'General', item.parent ? `under ${item.parent}` : '', item.provenance || 'inferred', `${Math.round((item.confidence || 0) * 100)}% confidence`].filter(Boolean).join(' · ');
      const description = document.createElement('p');
      description.textContent = item.description;
      copy.append(title, meta, description);
      row.append(toggle, copy);
      list.append(row);
    }
    box.append(list);
  }
  if (result.limitations?.length) {
    const limitations = document.createElement('p');
    limitations.className = 'review-plan-limitations';
    limitations.textContent = 'Limits: ' + result.limitations.join(' · ');
    box.append(limitations);
  }
  if (result.sources?.length) {
    const sources = document.createElement('details');
    sources.className = 'review-plan-sources';
    const sourceSummary = document.createElement('summary');
    sourceSummary.textContent = `Research sources (${result.sources.length})`;
    const sourceList = document.createElement('ul');
    for (const source of result.sources.slice(0, 12)) {
      const sourceUrl = safeSourceUrl(source.url);
      if (!sourceUrl) continue;
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = source.title;
      row.append(link);
      sourceList.append(row);
    }
    sources.append(sourceSummary, sourceList);
    box.append(sources);
  }
  box.querySelectorAll('[data-component-index]').forEach((input) => {
    input.addEventListener('change', () => {
      const selected = box.querySelectorAll('[data-component-index]:checked').length;
      const buildButton = $('#imageShapeButton');
      buildButton.textContent = selected ? `Build ${selected} selected parts` : 'Select at least one part';
      buildButton.disabled = selected === 0;
    });
  });
  box.classList.remove('hidden');
}

function invalidateReviewedPlan() {
  if (!pendingBuildPlan) return;
  pendingBuildPlan = null;
  $('#analysisResult').classList.add('hidden');
  $('#imageShapeButton').disabled = false;
  $('#imageShapeButton').textContent = 'Image shape (one mesh)';
  $('#referenceStatus').textContent = 'Input changed. Research the updated object before building.';
}

function updateExplosion(delta) {
  const target = exploded ? 1 : 0;
  explosionAmount += (target - explosionAmount) * Math.min(1, delta * 4.8);
  if (Math.abs(target - explosionAmount) < 0.0008) explosionAmount = target;
  for (const item of components) {
    const group = geometryById.get(item.id);
    if (!group || !item.home) continue;
    group.position.copy(item.home).addScaledVector(item.explode, explosionAmount);
  }
}
function setExploded(next) {
  if (projectAwaitingModel) return;
  if (next === exploded) return;
  if (next && components.length < 2) {
    showToast('Explode needs at least two model parts.', true);
    return;
  }
  exploded = next;
  if (projectInfo?.assembly) {
    // Frame the finished position, so parts do not travel out of view.
    const place = (amount) => { for (const item of components) geometryById.get(item.id)?.position.copy(item.home).addScaledVector(item.explode, amount); };
    place(exploded ? 1 : 0);
    modelRoot.updateMatrixWorld(true);
    focusModel(exploded ? 1.2 : 1.5);
    place(explosionAmount);
  }
  $('#explodeButton').classList.toggle('active', exploded);
  $('#explodeButton span').textContent = exploded ? 'Assemble' : 'Explode';
  updateStatus(exploded ? 'Assembly exploded' : 'Model ready', exploded ? 'Parts separated for inspection' : 'Ready to explore');
  playActionCue(exploded ? 'open' : 'lock');
}

function componentTriangles(group) {
  group.updateWorldMatrix(true, true);
  const toGroup = group.matrixWorld.clone().invert();
  const triangles = [];
  let totalArea = 0;
  group.traverse((object) => {
    if (!object.isMesh || !object.geometry?.attributes?.position || object.userData.isHologramPoint || object.userData.isHologramShell) return;
    object.updateWorldMatrix(true, false);
    const transform = toGroup.clone().multiply(object.matrixWorld);
    const geometry = object.geometry;
    const position = geometry.attributes.position;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const edgeA = new THREE.Vector3();
    const edgeB = new THREE.Vector3();
    for (let offset = 0; offset + 2 < count; offset += 3) {
      const ia = index ? index.getX(offset) : offset;
      const ib = index ? index.getX(offset + 1) : offset + 1;
      const ic = index ? index.getX(offset + 2) : offset + 2;
      a.fromBufferAttribute(position, ia).applyMatrix4(transform);
      b.fromBufferAttribute(position, ib).applyMatrix4(transform);
      c.fromBufferAttribute(position, ic).applyMatrix4(transform);
      const area = edgeA.subVectors(b, a).cross(edgeB.subVectors(c, a)).length() * 0.5;
      if (area < 0.0000001) continue;
      totalArea += area;
      triangles.push({ a: a.clone(), b: b.clone(), c: c.clone(), area, cumulative: totalArea });
    }
  });
  return { triangles, totalArea };
}

function createHologramPoints(group, component, count, seedOffset) {
  const { triangles, totalArea } = componentTriangles(group);
  if (!triangles.length || !totalArea || !count) return 0;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let seed = (seedOffset + 1) * 2654435761 >>> 0;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let point = 0; point < count; point++) {
    const target = random() * totalArea;
    let low = 0;
    let high = triangles.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (triangles[middle].cumulative < target) low = middle + 1;
      else high = middle;
    }
    const triangle = triangles[low];
    const root = Math.sqrt(random());
    const second = random();
    const wa = 1 - root;
    const wb = root * (1 - second);
    const wc = root * second;
    const offset = point * 3;
    positions[offset] = triangle.a.x * wa + triangle.b.x * wb + triangle.c.x * wc;
    positions[offset + 1] = triangle.a.y * wa + triangle.b.y * wb + triangle.c.y * wc;
    positions[offset + 2] = triangle.a.z * wa + triangle.b.z * wb + triangle.c.z * wc;
    const glint = 0.62 + random() * 0.38;
    colors[offset] = 0.86 * glint;
    colors[offset + 1] = 0.92 * glint;
    colors[offset + 2] = glint;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  const material = new THREE.PointsMaterial({
    size: 0.016, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = component.name + ' hologram';
  points.userData.componentId = component.id;
  points.userData.isHologramPoint = true;
  points.renderOrder = 3;
  group.add(points);
  component.hologramPoints = points;
  return count;
}

function buildHologramShells() {
  const vertexShader = `
    varying vec3 vNormalView;
    varying vec3 vViewPosition;
    varying vec3 vLocalPosition;
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vNormalView = normalize(normalMatrix * normal);
      vViewPosition = -mvPosition.xyz;
      vLocalPosition = position;
      gl_Position = projectionMatrix * mvPosition;
    }
  `;
  const fragmentShader = `
    uniform float uTime;
    uniform float uOpacity;
    varying vec3 vNormalView;
    varying vec3 vViewPosition;
    varying vec3 vLocalPosition;
    void main() {
      float facing = max(dot(normalize(vNormalView), normalize(vViewPosition)), 0.0);
      float fresnel = pow(1.0 - facing, 2.1);
      float scan = 0.82 + 0.18 * sin(vLocalPosition.y * 86.0 - uTime * 2.8);
      float alpha = smoothstep(0.015, 0.72, fresnel) * scan * uOpacity;
      vec3 color = vec3(0.92, 0.98, 1.0) * (0.88 + fresnel * 0.62);
      gl_FragColor = vec4(color, alpha);
    }
  `;
  for (const component of components) {
    const group = geometryById.get(component.id);
    if (!group) continue;
    group.traverse((object) => {
      if (!object.isMesh || object.userData.isHologramShell || object.userData.isHologramPoint) return;
      const shell = new THREE.Mesh(object.geometry, new THREE.ShaderMaterial({
        uniforms: { uTime: { value: engineTime }, uOpacity: { value: 0 } },
        vertexShader, fragmentShader, transparent: true, blending: THREE.AdditiveBlending,
        side: THREE.BackSide, depthWrite: false, toneMapped: false,
      }));
      shell.name = object.name + ' hologram rim';
      shell.userData.isHologramShell = true;
      shell.userData.componentId = component.id;
      shell.scale.setScalar(1.018);
      shell.renderOrder = 4;
      object.add(shell);
    });
  }
}

function buildHologram() {
  if (hologramReady) return;
  const distributable = components.map((component) => {
    const group = geometryById.get(component.id);
    return { component, group, ...componentTriangles(group) };
  }).filter((item) => item.group && item.totalArea > 0);
  const totalArea = distributable.reduce((sum, item) => sum + item.totalArea, 0);
  if (!distributable.length || totalArea <= 0) throw new Error('This model has no triangle surfaces to turn into a hologram.');
  const totalPoints = renderQuality === 'high' ? 300_000 : 90_000;
  const minimumPerPart = Math.min(1400, Math.floor(totalPoints / distributable.length));
  const areaAllocatedPoints = totalPoints - minimumPerPart * distributable.length;
  let used = 0;
  for (let index = 0; index < distributable.length; index++) {
    const item = distributable[index];
    item.component.localBounds = new THREE.Box3().setFromObject(item.group).applyMatrix4(item.group.matrixWorld.clone().invert());
    const count = index === distributable.length - 1
      ? totalPoints - used
      : minimumPerPart + Math.floor(areaAllocatedPoints * item.totalArea / totalArea);
    used += createHologramPoints(item.group, item.component, count, index);
  }
  buildHologramShells();
  hologramReady = true;
  $('#hologramButton').classList.add('active');
  $('#hologramButton span').textContent = 'Solid view';
  showToast(`Hologram ready · ${Math.round(totalPoints / 1000)}k points`);
}

function updateModelVisuals(delta) {
  const target = hologramEnabled ? 1 : 0;
  hologramMix += (target - hologramMix) * Math.min(1, delta * 2.8);
  if (Math.abs(target - hologramMix) < 0.002) hologramMix = target;
  for (const component of components) {
    const group = geometryById.get(component.id);
    if (!group) continue;
    group.traverse((object) => {
      if (object.isPoints && object.userData.isHologramPoint) {
        object.visible = hologramMix > 0.001;
        object.material.opacity = hologramMix * (0.9 + Math.sin(engineTime * 1.3) * 0.035);
        return;
      }
      if (object.userData.isHologramShell) {
        object.visible = hologramMix > 0.001;
        object.material.uniforms.uTime.value = engineTime;
        object.material.uniforms.uOpacity.value = hologramMix * 1.15;
        return;
      }
      if (!object.isMesh || object.userData.isHologramPoint) return;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        if (!material) continue;
        if (!materialDefaults.has(material)) {
          materialDefaults.set(material, { opacity: material.opacity == null ? 1 : material.opacity, transparent: !!material.transparent, depthWrite: material.depthWrite !== false });
        }
        const base = materialDefaults.get(material);
        const faded = hologramMix > 0.001;
        const transparent = base.transparent || faded || xrayEnabled;
        if (material.transparent !== transparent) material.needsUpdate = true;
        material.transparent = transparent;
        material.opacity = base.opacity * (1 - hologramMix) * (xrayEnabled ? 0.22 : 1);
        material.depthWrite = base.depthWrite && !xrayEnabled && hologramMix < 0.001;
      }
      object.visible = hologramMix < 0.985;
    });
  }
}

function setHologram(value) {
  if (projectAwaitingModel) return false;
  const next = value == null ? !hologramEnabled : value;
  if (next) {
    try { buildHologram(); }
    catch (error) { showToast(error.message || 'Hologram generation failed.', true); return false; }
  }
  hologramEnabled = next;
  experience.classList.toggle('hologram-view', next);
  if (!next) togglePepperGhost(false);
  $('#hologramButton').classList.toggle('active', next);
  $('#hologramButton span').textContent = next ? 'Solid view' : 'Hologram';
  updateStatus(next ? 'Hologram view' : 'Model ready', next ? 'Black field · scanlines · fresnel edge glow' : 'Ready to explore');
  playActionCue(next ? 'power' : 'lock');
  return true;
}

function clearHologramPoints() {
  for (const component of components) {
    const group = geometryById.get(component.id);
    if (!group) continue;
    const hologramObjects = [];
    group.traverse((object) => {
      if (object.userData.isHologramPoint || object.userData.isHologramShell) hologramObjects.push(object);
    });
    for (const object of hologramObjects) {
      if (object.userData.isHologramPoint) object.geometry.dispose();
      object.material?.dispose?.();
      object.parent?.remove(object);
    }
    component.hologramPoints = null;
  }
  hologramReady = false;
}

function setQuality() {
  renderQuality = renderQuality === 'high' ? 'fast' : 'high';
  const ratio = Math.min(window.devicePixelRatio || 1, renderQuality === 'high' ? 1.7 : 1.05);
  renderer.setPixelRatio(ratio);
  fitRenderer();
  $('#qualityButton span').textContent = `Quality: ${renderQuality}`;
  $('#qualityButton').title = renderQuality === 'high' ? 'High quality · richer hologram and sharper edges' : 'Fast quality · lighter rendering for slower devices';
  if (hologramReady) {
    clearHologramPoints();
    try { buildHologram(); }
    catch (error) { showToast(error.message || 'Could not rebuild hologram.', true); }
  } else showToast(renderQuality === 'high' ? 'High render quality' : 'Fast render quality');
}

function togglePepperGhost(value) {
  const next = value == null ? !pepperGhostEnabled : value;
  if (next && !hologramEnabled) setHologram(true);
  if (next && !hologramEnabled) return;
  pepperGhostEnabled = next;
  experience.classList.toggle('pepper-ghost', next);
  pepperCanvas.classList.toggle('hidden', !next);
  $('#pepperGhostButton').classList.toggle('active', next);
  if (!next) pepperContext.clearRect(0, 0, pepperCanvas.width, pepperCanvas.height);
  showToast(next ? 'Pepper’s Ghost layout · use a four-way mirror' : 'Single display restored');
}

function renderPepperGhost() {
  if (!pepperGhostEnabled || pepperCanvas.classList.contains('hidden')) return;
  const width = canvas.width;
  const height = canvas.height;
  if (pepperCanvas.width !== width || pepperCanvas.height !== height) {
    pepperCanvas.width = width;
    pepperCanvas.height = height;
  }
  pepperContext.clearRect(0, 0, width, height);
  const side = Math.min(width, height) * 0.5;
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  for (let index = 0; index < 4; index++) {
    const angle = index * Math.PI * 0.5;
    pepperContext.save();
    pepperContext.translate(centerX, centerY);
    pepperContext.rotate(angle);
    pepperContext.globalAlpha = 0.9;
    pepperContext.drawImage(canvas, -side * 0.5, -side * 0.5, side, side);
    pepperContext.restore();
  }
}

function setXray(value) {
  if (projectAwaitingModel) return;
  xrayEnabled = value == null ? !xrayEnabled : value;
  $('#xrayButton').classList.toggle('active', xrayEnabled);
  updateStatus(xrayEnabled ? 'X-ray view' : (exploded ? 'Assembly exploded' : 'Model ready'), xrayEnabled ? 'M · see through the full model' : 'Solid materials restored');
}

function animate() {
  requestAnimationFrame(animate);
  // The local model shares this Mac's GPU. Drawing less while it plans makes builds much faster.
  if (assemblyBuildActive && performance.now() - lastBuildFrame < 400) return;
  lastBuildFrame = performance.now();
  const now = performance.now();
  const delta = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  controls.update();
  realisticView.set(!!projectInfo?.assembly && !hologramEnabled);
  if (engineMotion) {
    engineTime += delta * (2.8 + throttle * 5.2);
    if (modelMixer) modelMixer.update(delta * (1 + throttle * 1.85));
    if (!importedFile && !projectInfo?.generator) {
      const crank = geometryById.get('crank');
      crankTurns += delta * (0.6 + throttle * 1.2);
      if (crank) crank.rotation.x = (crankTurns % 1) * Math.PI * 2;
      for (const item of pistonSliders) item.slider.position.y = item.homeY + 0.105 * Math.cos((crankTurns + item.phase) * Math.PI * 2);
    } else if (projectInfo?.anatomy === 'human-heart') {
      for (const particle of heartFlowParticles) {
        particle.userData.flowT = (particle.userData.flowT + delta * particle.userData.flowSpeed) % 1;
        particle.position.copy(particle.userData.flowPath.getPointAt(particle.userData.flowT));
      }
    } else if (upgrades?.moves() || upgrades?.teaching()) {
      // The parts themselves move, so the whole model stays still.
    } else if (projectInfo?.generator) {
      if (!modelActions.length) modelRoot.rotation.y += delta * (0.16 + throttle * 0.3);
    } else if (!modelActions.length) {
      modelRoot.rotation.y += delta * (0.22 + throttle * 0.48);
    }
    warm.intensity = 18 + (Math.sin(engineTime * 3) + 1) * 4;
    if (guideAuto && !$('#howPanel').classList.contains('hidden')) {
      const nextGuideStep = Math.floor(engineTime / 5) % v8GuideSteps.length;
      if (nextGuideStep !== guideStep) updateGuide(nextGuideStep);
    }
  } else {
    if (throttle && !soundEnabled) throttle = 0;
    warm.intensity += (22 - warm.intensity) * delta * 0.8;
  }
  halo.rotation.z += delta * 0.055;
  haloTwo.rotation.y -= delta * 0.035;
  updateExplosion(delta);
  upgrades?.tick(delta, 1 + throttle * 1.8);
  if (objectAudio && openSoundAttribution) objectAudio.playbackRate = engineMotion ? 1 + throttle * 0.6 : 1; // running faster sounds faster
  soundBoard?.tick(delta);
  updateThrownParts(now);
  updateModelVisuals(delta);
  renderer.render(scene, camera);
  renderPepperGhost();
  updateExplainerPresentation(now);
  renderClipFrame(now);
}
requestAnimationFrame(animate);

function fitRenderer() {
  const bounds = experience.getBoundingClientRect();
  renderer.setSize(Math.max(1, bounds.width), Math.max(1, bounds.height), false);
  camera.aspect = bounds.width / bounds.height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(fitRenderer).observe(experience);
fitRenderer();

function setMotion(value) {
  if (projectAwaitingModel || !components.length) {
    if (value) return;
    // The model that was running is gone, so the next one starts from rest.
    engineMotion = false;
    upgrades?.setMotion(false);
    $('#motionButton').classList.remove('active');
    $('#motionButton span').textContent = 'Run model';
    syncObjectSound();
    return;
  }
  engineMotion = value;
  upgrades?.setMotion(value);
  throttle = 0;
  for (const action of modelActions) {
    action.enabled = true;
    action.paused = !value;
    if (value) action.play();
  }
  $('#motionButton').classList.toggle('active', value);
  $('#motionButton span').textContent = value ? 'Pause' : 'Run model';
  const still = !!projectInfo?.assembly && !modelActions.length && !upgrades?.canMove();
  const runningDetail = projectInfo?.anatomy === 'human-heart' ? 'Animated teaching path · blue to lungs, red to body' : modelActions.length ? 'The movement the artist made for this model' : upgrades?.moves() ? 'Teaching animation · not a physics simulation' : projectInfo?.assembly ? 'Turning the whole model · its parts stay still' : projectInfo?.generator ? 'Local preview turntable · visual motion only' : importedFile ? 'Showcase turntable · visual motion only' : 'Mechanism animation · not a physics simulation';
  updateStatus(value ? (projectInfo?.anatomy === 'human-heart' ? 'Blood flow in motion' : still ? 'No moving parts known' : 'Motion playing') : (exploded ? 'Assembly exploded' : 'Model ready'), value ? runningDetail : 'Ready to explore');
  syncObjectSound();
  if (value && !importedFile && !projectInfo?.generator && $('#howPanel').classList.contains('hidden') === false) guideAuto = true;
  else if (!value) guideAuto = false;
}

function nodeLookup(sceneRoot) {
  const byName = new Map();
  const byPath = new Map();
  const pathByNode = new WeakMap();
  const walk = (node, parentPath, siblingIndex) => {
    const segmentName = encodeURIComponent(node.name?.trim() || 'Node');
    const path = `${parentPath}/${segmentName}[${siblingIndex}]`;
    byPath.set(path, node);
    pathByNode.set(node, path);
    // GLTFLoader rewrites names ("Base plate" becomes "Base_plate") and keeps the original in userData.
    for (const name of new Set([node.name?.trim(), typeof node.userData?.name === 'string' ? node.userData.name.trim() : ''])) {
      if (!name) continue;
      const matches = byName.get(name) || [];
      matches.push({ node, path });
      byName.set(name, matches);
    }
    node.children.forEach((child, index) => walk(child, path, index));
  };
  walk(sceneRoot, '', 0);
  return { byName, byPath, pathByNode };
}

function resolveManifestParts(sceneRoot, manifestParts) {
  const lookup = nodeLookup(sceneRoot);
  return manifestParts.map((part, index) => {
    if (!part || typeof part !== 'object' || typeof part.mesh_name !== 'string' || !part.mesh_name.trim()) {
      throw new Error(`Source manifest part ${index + 1} needs a mesh_name.`);
    }
    let match = part.node_path ? lookup.byPath.get(part.node_path) : null;
    let resolvedPath = match ? part.node_path : '';
    if (!match) {
      const found = lookup.byName.get(part.mesh_name.trim()) || [];
      // A saved part is a named group around a mesh with the same name. Use the group.
      const matches = found.filter((entry) => !found.some((other) => other !== entry && entry.path.startsWith(`${other.path}/`)));
      if (!matches.length) throw new Error(`Manifest part “${part.mesh_name}” does not match a named GLB node.`);
      if (matches.length > 1) throw new Error(`GLB has more than one node named “${part.mesh_name}”. Rename them uniquely or include node_path in the manifest.`);
      match = matches[0].node;
      resolvedPath = matches[0].path;
    }
    return { node: match, sourcePath: resolvedPath, sourcePart: part };
  });
}

function validateSourceManifest(manifest) {
  if (!manifest || manifest.schema !== 'voir.object-manifest/v1') throw new Error('Choose a FORM object manifest using schema voir.object-manifest/v1.');
  if (!manifest.object || typeof manifest.object !== 'object') throw new Error('The source manifest is missing its object details.');
  if (!Array.isArray(manifest.parts) || !manifest.parts.length) throw new Error('The source manifest needs at least one named part.');
  if (manifest.parts.length > 500) throw new Error('The source manifest has too many parts (maximum 500).');
  return manifest;
}

function addImportedPart(node, index, root, normalizationScale, center, animated = false) {
  const before = new THREE.Box3().setFromObject(node);
  if (before.isEmpty()) return;
  const sourceSize = before.getSize(new THREE.Vector3()).divideScalar(Math.max(normalizationScale, 1e-9));
  const sourceExtents = [sourceSize.x, sourceSize.y, sourceSize.z].map((value) => Number(value).toFixed(4)).join(' × ');
  const worldCenter = before.getCenter(new THREE.Vector3());
  const localCenter = root.worldToLocal(worldCenter.clone());
  const offset = worldCenter.sub(center);
  if (offset.lengthSq() < 0.001) offset.set(index % 2 ? 1 : -1, 0.5 + index * 0.1, index % 3 ? 0.6 : -0.6);
  offset.normalize().multiplyScalar(0.64 / normalizationScale);
  const raw = node.name && node.name.trim() ? node.name.trim() : 'Part ' + (index + 1);
  const id = 'imported-' + index + '-' + raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
  const group = new THREE.Group();
  group.name = raw;
  group.userData.componentId = id;
  group.position.copy(localCenter);
  root.add(group);
  if (animated && node.parent) {
    // A clip sets a node's own position and turn, so those must stay as the file has them.
    const holder = new THREE.Group();
    group.updateWorldMatrix(true, false);
    node.parent.updateWorldMatrix(true, false);
    holder.applyMatrix4(group.matrixWorld.clone().invert().multiply(node.parent.matrixWorld));
    group.add(holder);
    holder.add(node);
  } else group.attach(node);
  const materialNames = new Set();
  group.traverse((object) => { if (object.isMesh) { object.userData.componentId = id; object.castShadow = true; object.receiveShadow = true; } });
  group.traverse((object) => {
    if (!object.isMesh) return;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) if (material?.name) materialNames.add(material.name);
  });
  geometryById.set(id, group);
  const component = {
    id, name: raw, home: group.position.clone(), explode: offset,
    description: 'Imported from your 3D model. The source file does not provide a verified explanation for this part.',
    source: projectInfo?.generator === 'hunyuan3d-shape' ? 'Hunyuan3D image-to-3D shape' : 'Imported GLB', dimensions: `GLB mesh extents ${sourceExtents} · physical scale unverified`,
    materials: materialNames.size ? [...materialNames].slice(0, 3).join(', ') : 'Not named in source file',
    accuracy: 'Imported as supplied',
    soundKey: inferSoundKey(raw + ' ' + projectInfo?.name),
  };
  group.userData.voirManifest = { id, name: raw, role: component.description, sound_key: component.soundKey };
  components.push(component);
}

async function importModel(file, sourceRecord = null, externalManifest = null) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.glb')) return showToast('Choose a .glb model file.', true);
  if (file.size > 150 * 1024 * 1024) return showToast('Choose a GLB smaller than 150 MB.', true);
  showToast('Opening ' + file.name + '…');
  try {
    const loader = new GLTFLoader();
    const buffer = await file.arrayBuffer();
    const gltf = await new Promise((resolve, reject) => loader.parse(buffer, '', resolve, reject));
    if (!gltf.scene) throw new Error('No scene was found in this GLB.');
    const sourceManifest = externalManifest || sourceRecord?.manifest || null;
    const sourceObject = sourceManifest?.object || {};
    const sourceParts = sourceManifest?.parts || [];
    let preparedBindings = null;
    if (sourceParts.length) {
      preparedBindings = resolveManifestParts(gltf.scene, sourceParts);
      for (let left = 0; left < preparedBindings.length; left += 1) {
        if (new THREE.Box3().setFromObject(preparedBindings[left].node).isEmpty()) {
          throw new Error(`Manifest node “${preparedBindings[left].node.name || left + 1}” has no visible mesh geometry.`);
        }
        for (let right = left + 1; right < preparedBindings.length; right += 1) {
          const a = preparedBindings[left].node;
          const b = preparedBindings[right].node;
          if (a === b) throw new Error(`Manifest maps more than one part to “${a.name}”.`);
          if (a.getObjectById(b.id) || b.getObjectById(a.id)) throw new Error(`Manifest parts “${a.name}” and “${b.name}” overlap in the GLB hierarchy. Use non-overlapping assembly nodes.`);
        }
      }
    }
    clearObjectAudio();
    if (voiceModeActive) stopVoiceMode();
    projectInfo = sourceRecord?.projectInfo || (externalManifest ? {
      name: sourceObject.name || file.name.replace(/\.glb$/i, ''),
      notes: sourceObject.description || '',
      category: sourceObject.category || 'source assembly',
      generator: 'source-assembly',
      geometryEngine: sourceObject.geometry_engine || 'Source GLB',
      geometryValidation: sourceObject.geometry_validation || null,
      sources: Array.isArray(sourceObject.citations) ? sourceObject.citations : [],
      soundKey: sourceObject.sound_key || inferSoundKey(sourceObject.name || file.name),
      assetLicense: sourceObject.asset_license || '',
      assetCredit: sourceObject.asset_credit || '',
      assetId: sourceObject.asset_id || '',
      referenceImageSource: sourceObject.reference_image || null,
      units: sourceObject.units || '',
      metresPerUnit: sourceObject.metres_per_unit || null,
      sourceAccuracyNote: sourceObject.accuracy_note || '',
      importedSourceManifest: true,
      assembly: sourceObject.model_source === 'form-assembly' ? sourceObject.assembly || {} : null,
    } : null);
    activeSavedModelId = sourceRecord?.id || null;
    projectAnalysis = null;
    $('#heartFlowLegend').classList.add('hidden');
    clearModelRoot();
    geometryById.clear();
    components.length = 0;
    editUndoStack.length = 0;
    editColorDefaults.clear();
    experience.classList.remove('colored-model');
    pistonSliders.length = 0;
    partDetailMode = false;
    detailVisibility = null;
    $('#partPanel').classList.add('hidden');
    hologramEnabled = false;
    hologramMix = 0;
    hologramReady = false;
    experience.classList.remove('hologram-view', 'pepper-ghost');
    pepperGhostEnabled = false;
    pepperCanvas.classList.add('hidden');
    $('#hologramButton').classList.remove('active');
    $('#hologramButton span').textContent = 'Hologram';
    xrayEnabled = false;
    $('#xrayButton').classList.remove('active');
    modelMixer = null;
    modelActions = [];
    const root = new THREE.Group();
    root.name = 'Imported model';
    root.add(gltf.scene);
    const bounds = new THREE.Box3().setFromObject(root);
    if (bounds.isEmpty()) throw new Error('No visible geometry was found in this GLB.');
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const max = Math.max(size.x, size.y, size.z);
    const normalizationScale = max > 0 ? 3.4 / max : 1;
    root.scale.setScalar(normalizationScale);
    root.position.copy(center).multiplyScalar(-normalizationScale);
    modelRoot.add(root);
    const normalizedCenter = new THREE.Vector3();
    new THREE.Box3().setFromObject(root).getCenter(normalizedCenter);
    if (projectInfo?.assembly) projectInfo.modelScale = normalizationScale;
    let bindings = preparedBindings;
    if (!bindings) {
      let nodes = [...gltf.scene.children];
      if (nodes.length === 1 && nodes[0].children.length > 1 && !nodes[0].isMesh) nodes = [...nodes[0].children];
      if (!nodes.length) nodes = [gltf.scene];
      bindings = nodes.map((node) => ({ node, sourcePath: '', sourcePart: null }));
    }
    bindings.forEach((binding, index) => {
      const partCountBefore = components.length;
      addImportedPart(binding.node, index, root, normalizationScale, normalizedCenter, !!gltf.animations?.length);
      if (components.length === partCountBefore) throw new Error(`Manifest node “${binding.node.name || index + 1}” has no visible mesh geometry.`);
      const part = components[components.length - 1];
      const group = part && geometryById.get(part.id);
      if (part && binding.sourcePart) {
        const source = binding.sourcePart;
        const spec = source.specs || {};
        part.sourceNodePath = binding.sourcePath;
        part.source = externalManifest ? 'Source GLB + FORM manifest' : 'Saved source assembly';
        part.name = source.given_name || source.mesh_name || part.name;
        part.sourceId = source.id || '';
        part.system = source.system || '';
        part.parent = source.parent || '';
        part.description = source.summary || source.role || part.description;
        part.evidence = Array.isArray(source.evidence) ? source.evidence : [];
        part.dimensions = spec.dimensions || part.dimensions;
        part.materials = spec.materials || part.materials;
        part.accuracy = spec.accuracy || (externalManifest ? 'Manifest metadata supplied · not independently verified by FORM' : part.accuracy);
        part.provenance = source.provenance || (externalManifest ? 'Source manifest metadata · not independently verified' : 'Saved source manifest metadata');
        part.soundKey = source.sound_key || part.soundKey;
        part.sources = Array.isArray(source.sources) ? source.sources : [];
        part.userHidden = !!source.hidden;
        if (projectInfo?.assembly && Array.isArray(source.explode_vector) && source.explode_vector.length === 3 && source.explode_vector.every(Number.isFinite)) {
          part.explode = new THREE.Vector3(...source.explode_vector);
          part.source = { 'reference-anatomy': 'BodyParts3D reference mesh', 'maker-cad': 'Maker CAD file (STEP)', 'artist-model': `Model by ${projectInfo.assembly.author}` }[projectInfo.assembly.kind] || 'Local CAD solid (build123d)';
        }
        if (group) {
          group.name = part.name;
          group.visible = !part.userHidden;
          group.userData.voirManifest = { id: part.id, name: part.name, system: part.system, parent: part.parent, role: part.description, evidence: part.evidence, sound_key: part.soundKey };
        }
      }
    });
    if (!components.length) throw new Error('No model parts could be read.');
    const savedParts = externalManifest ? [] : (sourceRecord?.manifest?.parts || []);
    savedParts.forEach((savedPart) => {
      if (!savedPart) return;
      const part = components.find((candidate) => candidate.name === savedPart.mesh_name || candidate.sourceNodePath === savedPart.node_path);
      if (!part) return;
      const group = geometryById.get(part.id);
      part.name = savedPart.mesh_name || part.name;
      part.system = savedPart.system || '';
      part.parent = savedPart.parent || '';
      part.description = savedPart.summary || part.description;
      part.evidence = savedPart.evidence || [];
      part.dimensions = savedPart.specs?.dimensions || part.dimensions;
      part.materials = savedPart.specs?.materials || part.materials;
      part.accuracy = savedPart.specs?.accuracy || part.accuracy;
      part.soundKey = savedPart.sound_key || part.soundKey;
      part.sources = savedPart.sources || [];
      part.userHidden = !!savedPart.hidden;
      if (group) {
        group.name = part.name;
        group.visible = !part.userHidden;
        group.userData.voirManifest = { id: part.id, name: part.name, system: part.system, parent: part.parent, role: part.description, evidence: part.evidence, sound_key: part.soundKey };
      }
    });
    importedFile = file;
    if (gltf.animations?.length) {
      modelMixer = new THREE.AnimationMixer(root); // the parts have moved out of the file's own scene
      modelActions = gltf.animations.map((clip) => {
        const action = modelMixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.paused = true;
        return action;
      });
    }
    if (projectInfo?.assembly) realisticView.sharpen(root);
    selectedId = components[0].id;
    exploded = false;
    explosionAmount = 0;
    $('#explodeButton').classList.remove('active');
    $('#explodeButton span').textContent = 'Explode';
    setModelReady(true);
    setMotion(false); // a model opened over a running one starts from rest
    $('#emptyProject').classList.add('hidden');
    $('#sceneTitle').textContent = (projectInfo?.assembly?.closest || projectInfo?.name || file.name.replace(/.glb$/i, '').replace(/[_-]+/g, ' ')).toUpperCase();
    $('#sceneTitle').dataset.imported = 'true';
    $('#sceneType').textContent = projectInfo?.generator === 'hunyuan3d-shape' ? 'HUNYUAN3D SHAPE' : sourceRecord?.id ? 'SAVED MODEL' : projectInfo?.generator === 'source-assembly' ? 'SOURCE ASSEMBLY' : projectInfo ? 'PROJECT MODEL' : 'IMPORTED GLB';
    const evidence = projectInfo?.assembly;
    if (evidence) $('#sceneType').textContent = { 'reference-anatomy': 'REFERENCE ANATOMY', 'maker-cad': 'MAKER CAD', 'artist-model': 'REALISTIC MODEL' }[evidence.kind] || 'SEPARATE-PART CAD';
    const unlike = evidence?.recognisable === false;
    if (unlike) {
      $('#sceneType').textContent = 'PARTS DIAGRAM ONLY';
      updateStatus('Not a true likeness', 'Use this for part names, not for the shape');
    }
    $('#sceneSubtitle').textContent = unlike
      ? `FORM found no realistic model, and this drawing does not look like a real ${projectInfo.name}. Use it only for the part names.`
      : evidence
      ? evidence.kind === 'artist-model'
        ? `${evidence.closest ? `No realistic “${projectInfo.name}” found, so this is a similar object · ` : ''}${components.length} separate parts · “${evidence.title}” by ${evidence.author} · ${evidence.license}${evidence.named_by_model ? ' · AI guessed some part names' : ''}`
        : evidence.kind === 'reference-anatomy'
        ? `${components.length} real anatomy parts · BodyParts3D, CC BY 4.0`
        : evidence.kind === 'maker-cad' ? `${components.length} parts · exact sizes from the CAD file · ${evidence.overall}`
        : `${components.length} parts · ${evidence.named_in_sources || 0} named in sources · ${evidence.sized_from_sources || 0} with sourced sizes · the rest estimated`
      : projectInfo?.generator === 'source-assembly'
      ? `Source manifest loaded · ${projectInfo.units ? `source units: ${projectInfo.units}` : 'physical units unspecified'} · source accuracy not independently verified`
      : projectInfo?.notes || 'Pinch to rotate · two hands to move and scale';
    experience.classList.toggle('colored-model', !!projectInfo?.assembly);
    updatePartCount();
    updateSelection();
    focusModel();
    syncSoundButton();
    showToast(unlike ? `${projectInfo.name}: parts diagram only, not a true likeness` : projectInfo?.assembly ? `${projectInfo.name} ready · ${components.length} separate parts` : file.name + ' ready for gesture control');
    return true;
  } catch (error) {
    showToast(error.message || 'This GLB could not be opened.', true);
    return false;
  }
}

function setGestureMode(active, message) {
  if (active && projectAwaitingModel) return;
  experience.classList.toggle('gesture-active', active);
  cameraBackdrop.classList.toggle('hidden', !active);
  gestureHud.classList.toggle('hidden', !active);
  gestureBrightness.classList.toggle('hidden', !active);
  $('#gestureButton').classList.toggle('active', active);
  $('#gestureButton span:nth-child(2)').textContent = active ? 'Gesture active' : 'Gesture mode';
  if (active) setGestureCameraLayout(gestureCameraLayout);
  if (!active) setGestureCue('', '');
  if (message) $('#gestureText').textContent = message;
  if (active) updateStatus('Waiting for hands', 'Show one or both hands');
  else if (!exploded) updateStatus('Model ready', 'Ready to explore');
}
function setGestureCameraLayout(layout) {
  gestureCameraLayout = layout === 'side' ? 'side' : 'full';
  experience.classList.toggle('gesture-camera-side', gestureCameraLayout === 'side');
  $('#gestureCameraFull')?.classList.toggle('active', gestureCameraLayout === 'full');
  $('#gestureCameraSide')?.classList.toggle('active', gestureCameraLayout === 'side');
  $('#gestureCameraFull')?.setAttribute('aria-pressed', String(gestureCameraLayout === 'full'));
  $('#gestureCameraSide')?.setAttribute('aria-pressed', String(gestureCameraLayout === 'side'));
  try { localStorage.setItem('voir-gesture-camera-layout', gestureCameraLayout); } catch (error) { /* Storage may be disabled. */ }
}
function setGestureCue(action, message) {
  if (gesturePractice) {
    const step = gesturePractice.steps[gesturePractice.index];
    if (step) {
      action = step.action;
      message = `Practice ${gesturePractice.index + 1}/${gesturePractice.steps.length} · ${step.title}`;
    }
  }
  if (highlightedGesture !== action) {
    document.querySelectorAll('.gesture-tile.is-active').forEach((tile) => tile.classList.remove('is-active'));
    const tile = action ? document.querySelector(`.gesture-tile[data-gesture="${action}"]`) : null;
    const advancedGuides = tile?.closest('#advancedGestureGuides');
    if (advancedGuides?.classList.contains('hidden')) {
      advancedGuides.classList.remove('hidden');
      $('#gestureMoreButton').setAttribute('aria-expanded', 'true');
      $('#gestureMoreButton').innerHTML = 'Fewer gestures <span>−</span>';
    }
    if (tile) tile.classList.add('is-active');
    highlightedGesture = action || '';
  }
  if (message && $('#gestureText').textContent !== message) $('#gestureText').textContent = message;
}
let brightnessSaveTimer = 0;
let soundVolumeSaveTimer = 0;
function setBrightness(value) {
  const next = Number(value);
  if (!Number.isFinite(next)) return;
  sceneBrightness = THREE.MathUtils.clamp(next, 0.55, 1.65);
  renderer.toneMappingExposure = 1.3 * sceneBrightness;
  const amount = ((sceneBrightness - 0.55) / 1.1) * 100;
  $('#brightnessFill').style.height = `${amount}%`;
  $('#brightnessValue').textContent = `${Math.round(sceneBrightness * 100)}%`;
  gestureBrightness.setAttribute('aria-valuenow', String(Math.round(sceneBrightness * 100)));
  clearTimeout(brightnessSaveTimer);
  brightnessSaveTimer = setTimeout(() => {
    try { localStorage.setItem('voir-brightness', String(sceneBrightness)); } catch (error) { /* Storage may be disabled. */ }
  }, 350);
}
function adjustSceneBrightness(step) {
  setBrightness(sceneBrightness + step);
  return true;
}
setBrightness(sceneBrightness);
function setSoundVolume(value) {
  const amount = THREE.MathUtils.clamp(Number(value) / 100, 0.15, 1);
  soundVolume = amount;
  $('#soundVolumeSlider').value = String(Math.round(amount * 100));
  $('#soundVolumeValue').textContent = `${Math.round(amount * 100)}%`;
  if (objectAudio) objectAudio.volume = amount;
  if (audioContext && soundEnabled) objectSound?.volume(amount);
  clearTimeout(soundVolumeSaveTimer);
  soundVolumeSaveTimer = setTimeout(() => {
    try { localStorage.setItem('voir-sound-volume', String(Math.round(soundVolume * 100))); } catch (error) { /* Storage may be disabled. */ }
  }, 300);
}
setSoundVolume(soundVolume * 100);
function toggleGesturePractice() {
  if (!handTracking) {
    showToast('Start Gesture mode before practicing.', true);
    return;
  }
  const button = $('#gesturePracticeButton');
  if (gesturePractice) {
    gesturePractice = null;
    button.textContent = 'Practice';
    button.classList.remove('active');
    $('#gesturePracticeCard').classList.add('hidden');
    setGestureCue('', 'Practice stopped · choose any gesture to explore');
    return;
  }
  const steps = [
    { action: 'rotate', icon: '🤏', title: 'Rotate the model', prompt: 'Pinch with one hand. Move your hand left, right, up or down.' },
    { action: 'move', icon: '🤏 🤏', title: 'Move and zoom', prompt: 'Pinch with both hands. Move together to pan; spread to zoom in.' },
    { action: 'inspect', icon: '☝️', title: 'Inspect a part', prompt: 'Point with your index fingertip and hold until the part name appears. Pinch and release to open it.' },
    { action: 'back', icon: '🖐', title: 'Return to the full model', prompt: 'While a part is open, hold one open palm for one second. Esc also returns.' },
    { action: 'frame', icon: '🖐 🖐', title: 'Re-frame the view', prompt: 'Hold both hands open in view for a moment.' },
    { action: 'motion', icon: '🤏', title: 'Run or pause', prompt: 'Make a quick pinch, then release without moving.' },
    { action: 'speed', icon: '🤏 ↕', title: 'Adjust motion speed', prompt: `Pinch and move the ${speedHandPreference.toLowerCase()} speed hand vertically.` },
    { action: 'brightness', icon: '👍 👎', title: 'Adjust brightness', prompt: 'Show thumbs up to brighten once, or thumbs down to dim once.' },
    { action: 'sound', icon: '👇 👇', title: 'Toggle object sound', prompt: 'Hold both thumbs down for one second to turn sound on or off.' },
    { action: 'sound-volume', icon: '🤏 ↕', title: 'Adjust sound level', prompt: 'With sound on, pinch with the hand opposite your speed hand and move up or down.' },
    { action: 'landmarks', icon: '👍 👍', title: 'Toggle hand markers', prompt: 'Hold both thumbs up for five seconds to show or hide the hand landmarks.' },
    { action: 'hologram', icon: '✌️', title: 'Show the hologram', prompt: 'Hold up a peace sign to switch to hologram view.' },
  ];
  if (components.length > 1) steps.push({ action: 'explode', icon: '✊ ✊', title: 'Toggle explode / assemble', prompt: 'Hold two fists briefly to explode. Relax both hands, then show two fists again to reassemble.' });
  if (components.length > 1) steps.push({ action: 'discard', icon: '🤏 ↗', title: 'Toss out an unwanted part', prompt: 'Open your hand over a part until it lights up. Pinch to grab, flick toward a screen edge, then release.' });
  steps.push({ action: 'clutch', icon: '✊', title: 'Pause hand movement', prompt: 'Hold one fist briefly to steady the view; open it to continue.' });
  if (components.length) steps.push({ action: 'edit', icon: '👍 👎', title: 'Edit a selected part', prompt: 'Point until a part lights up, then pinch it. Thumbs up colors it; down hides it.' });
  gesturePractice = { steps, index: 0, brightnessStart: sceneBrightness };
  button.textContent = 'Stop practice';
  button.classList.add('active');
  $('#gesturePracticeCard').classList.remove('hidden');
  renderGesturePractice();
  setGestureCue(steps[0].action, steps[0].prompt);
}
function completeGesturePractice(action) {
  if (!gesturePractice || gesturePractice.steps[gesturePractice.index]?.action !== action) return;
  gesturePractice.index += 1;
  if (gesturePractice.index >= gesturePractice.steps.length) {
    gesturePractice = null;
    $('#gesturePracticeButton').textContent = 'Practice';
    $('#gesturePracticeButton').classList.remove('active');
    $('#gesturePracticeCard').classList.add('hidden');
    setGestureCue(action, 'Practice complete · gestures are ready');
    showToast('Gesture practice complete');
    return;
  }
  renderGesturePractice();
  const step = gesturePractice.steps[gesturePractice.index];
  setGestureCue(step.action, step.prompt);
}
function renderGesturePractice() {
  if (!gesturePractice) return;
  const { steps, index } = gesturePractice;
  const step = steps[index];
  const percent = Math.round((index / steps.length) * 100);
  $('#practiceStepCount').textContent = `STEP ${index + 1} OF ${steps.length}`;
  $('#practiceGestureIcon').textContent = step.icon;
  $('#practiceStepTitle').textContent = step.title;
  $('#practiceStepPrompt').textContent = step.prompt;
  if (step.action === 'speed' && !engineMotion) setMotion(true);
  if (step.action === 'brightness') gesturePractice.brightnessStart = sceneBrightness;
  $('#practiceProgress').setAttribute('aria-valuenow', String(percent));
  $('#practiceProgressFill').style.width = `${percent}%`;
  $('#practiceFeedback').textContent = 'The session advances when it detects the gesture.';
}
function skipGesturePracticeStep() {
  if (!gesturePractice) return;
  completeGesturePractice(gesturePractice.steps[gesturePractice.index].action);
}
async function startHandTracking() {
  const button = $('#gestureButton');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser.');
  button.disabled = true;
  setGestureMode(true, 'Starting hand tracking…');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } } });
  video.srcObject = stream;
  try {
    await video.play();
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/+esm');
    const fileset = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm');
    const recognizerOptions = {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', delegate: 'GPU' },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.43, minHandPresenceConfidence: 0.42, minTrackingConfidence: 0.42,
    };
    let recognizer;
    try { recognizer = await vision.GestureRecognizer.createFromOptions(fileset, recognizerOptions); }
    catch (gpuError) {
      recognizerOptions.baseOptions.delegate = 'CPU';
      recognizer = await vision.GestureRecognizer.createFromOptions(fileset, recognizerOptions);
    }
    handTracking = {
      stream, recognizer, running: true, previousSpan: null, previousMidpoint: null,
      lastPinch: false, rotatePoint: null, hoveredId: null,
      speedGestureActive: false, speedStartThrottle: 0,
      hoverCandidate: null, hoverCandidateSince: 0, filteredHands: new Map(), pinchStates: new Map(),
      landmarksHoldSince: 0, landmarksToggleFired: false, soundHoldSince: 0, soundToggleFired: false,
      partBackSince: 0, soundStartVolume: soundVolume, soundVolumeGestureActive: false,
      lastVideoTime: -1, lightCanvas: document.createElement('canvas'), lastLightCheck: 0, lowLight: false,
    };
    setLandmarksVisible(gestureLandmarksEnabled);
    cameraLoading.classList.add('ready');
    button.disabled = false;
    setGestureCue('', 'Tracking ready · move your hands into view');
    updateStatus('Hand tracking live', 'Local camera tracking active');
    trackHands(handTracking);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    handTracking = null;
    setGestureMode(false);
    button.disabled = false;
    throw new Error('Hand tracking could not start. ' + (error.message || 'Check camera permission and connection.'));
  }
}
function trackHands(state) {
  if (!state.running || handTracking !== state) return;
  const processFrame = (time) => {
    if (!state.running || handTracking !== state) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== state.lastVideoTime) {
      state.lastVideoTime = video.currentTime;
      if (time - state.lastLightCheck > 1600) {
        state.lastLightCheck = time;
        try {
          state.lightCanvas.width = 16;
          state.lightCanvas.height = 12;
          const lightContext = state.lightCanvas.getContext('2d', { willReadFrequently: true });
          lightContext.drawImage(video, 0, 0, 16, 12);
          const pixels = lightContext.getImageData(0, 0, 16, 12).data;
          let brightness = 0;
          for (let offset = 0; offset < pixels.length; offset += 4) brightness += pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722;
          state.lowLight = brightness / (pixels.length / 4) < 38;
        } catch (error) { state.lowLight = false; }
      }
      try { processGestures(state.recognizer.recognizeForVideo(video, time), state); }
      catch (error) {
        processGestures({ landmarks: [] }, state);
        $('#gestureText').textContent = 'Tracking paused · show your hands clearly';
      }
    }
    trackHands(state);
  };
  if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback((time) => processFrame(time));
  else requestAnimationFrame((time) => processFrame(time));
}

const handConnections = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[17,0]];
function drawHands(hands) {
  const bounds = handCanvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const width = Math.max(1, Math.round(bounds.width * ratio));
  const height = Math.max(1, Math.round(bounds.height * ratio));
  if (handCanvas.width !== width || handCanvas.height !== height) { handCanvas.width = width; handCanvas.height = height; }
  const ctx = handCanvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  if (!gestureLandmarksEnabled) return;
  const mediaWidth = video.videoWidth || 640;
  const mediaHeight = video.videoHeight || 480;
  const coverScale = Math.max(width / mediaWidth, height / mediaHeight);
  const coverWidth = mediaWidth * coverScale;
  const coverHeight = mediaHeight * coverScale;
  const offsetX = (width - coverWidth) / 2;
  const offsetY = (height - coverHeight) / 2;
  const project = (point) => ({ x: offsetX + point.x * coverWidth, y: offsetY + point.y * coverHeight });
  for (const landmarks of hands) {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,.96)';
    ctx.lineWidth = Math.max(1.8 * ratio, Math.min(3.4 * ratio, width * 0.0022));
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 5 * ratio;
    for (const pair of handConnections) {
      const a = project(landmarks[pair[0]]);
      const b = project(landmarks[pair[1]]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    landmarks.forEach((point, index) => {
      const projected = project(point);
      ctx.beginPath();
      ctx.fillStyle = [4,8,12,16,20].includes(index) ? '#ffffff' : '#e9f2ff';
      ctx.arc(projected.x, projected.y, Math.max(2 * ratio, Math.min(4.2 * ratio, width * 0.0025)), 0, Math.PI * 2);
      ctx.fill();
    });
  }
}
function projectHandPoint(point) {
  const bounds = experience.getBoundingClientRect();
  const mediaWidth = video.videoWidth || 640;
  const mediaHeight = video.videoHeight || 480;
  const coverScale = Math.max(bounds.width / mediaWidth, bounds.height / mediaHeight);
  const coverWidth = mediaWidth * coverScale;
  const coverHeight = mediaHeight * coverScale;
  const offsetX = (bounds.width - coverWidth) / 2;
  const offsetY = (bounds.height - coverHeight) / 2;
  // The camera view is mirrored in CSS, so mirror the hand point the same way
  // before using it as a screen-space model target.
  return {
    x: THREE.MathUtils.clamp((bounds.width - offsetX - point.x * coverWidth) / Math.max(1, bounds.width), 0, 1),
    y: THREE.MathUtils.clamp((offsetY + point.y * coverHeight) / Math.max(1, bounds.height), 0, 1),
  };
}
function setLandmarksVisible(visible) {
  gestureLandmarksEnabled = !!visible;
  try { localStorage.setItem('voir-gesture-landmarks', gestureLandmarksEnabled ? 'on' : 'off'); } catch (error) { /* Storage may be disabled. */ }
  $('#gestureLandmarksHint').textContent = `${gestureLandmarksEnabled ? 'On' : 'Off'} · 2 thumbs up 5s`;
  drawHands(handTracking ? [...handTracking.filteredHands.values()] : []);
}
function handleDiscreteGesture(state, label, isPinching) {
  const commands = {
    Thumb_Up: { action: 'brightness', message: 'Thumbs up · brighter', run: () => adjustSceneBrightness(0.12) },
    Thumb_Down: { action: 'brightness', message: 'Thumbs down · dimmer', run: () => adjustSceneBrightness(-0.12) },
    Victory: { action: 'hologram', message: 'Peace sign · hologram view', run: () => setHologram() },
  };
  if (partDetailMode) {
    commands.Thumb_Up = { action: 'edit', message: 'Thumbs up · change this part’s color', run: () => cycleSelectedPartColor(1) };
    commands.Thumb_Down = { action: 'edit', message: 'Thumbs down · hide this part', run: () => setPartVisible(selectedPart(), false) };
    commands.Victory = {
      action: 'edit',
      message: 'Peace sign · add a bolt near this part',
      run: () => addVoicePart('add a bolt').then((result) => showToast(result.message, !result.ok)),
    };
  }
  const practiceAction = gesturePractice?.steps[gesturePractice.index]?.action;
  if (practiceAction === 'hologram') {
    commands.Victory = { action: 'hologram', message: 'Peace sign · hologram view', run: () => setHologram() };
  }
  const command = !isPinching ? commands[label] : null;
  if (!command) {
    state.commandCandidate = null;
    state.commandFired = false;
    return false;
  }
  handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
  $('#handCursorLabel').textContent = '';
  const now = performance.now();
  if (state.commandCandidate !== label) {
    state.commandCandidate = label;
    state.commandCandidateSince = now;
    state.commandFired = false;
  }
  if (!state.commandFired && now - state.commandCandidateSince > 160 && now >= (state.commandCooldownUntil || 0)) {
    try {
      const result = command.run();
      result?.catch?.((error) => showToast(error.message || 'Could not complete that gesture.', true));
      if (result !== false) completeGesturePractice(command.action);
    } catch (error) {
      showToast(error.message || 'Could not complete that gesture.', true);
    }
    state.commandFired = true;
    state.commandCooldownUntil = now + 520;
  }
  setGestureCue(command.action, state.commandFired ? command.message : `Hold ${label === 'Victory' ? 'a peace sign' : label === 'Thumb_Up' ? 'thumbs up' : 'thumbs down'} briefly`);
  return true;
}

function processGestures(result, state) {
  const rawHands = result.landmarks || [];
  if (!rawHands.length) {
    drawHands([]);
    state.filteredHands?.clear();
    state.pinchStates?.clear();
    state.previousSpan = null;
    state.previousMidpoint = null;
    state.lastPinch = false;
    state.rotatePoint = null;
    state.hoveredId = null;
    state.hoverCandidate = null;
    state.hoverCandidateSince = 0;
    state.openPalmsSince = 0;
    state.landmarksHoldSince = 0;
    state.landmarksToggleFired = false;
    state.soundHoldSince = 0;
    state.soundToggleFired = false;
    state.partBackSince = 0;
    state.soundVolumeGestureActive = false;
    state.clutchSince = 0;
    state.clutchActive = false;
    state.frameGestureTriggered = false;
    state.fistHoldSince = 0;
    if (state.fistToggleFired) {
      state.fistReleaseSince ||= performance.now();
      if (performance.now() - state.fistReleaseSince > 360) {
        state.fistToggleFired = false;
        state.fistReleaseSince = 0;
      }
    }
    if (state.grabbedPartId) {
      const grabbed = geometryById.get(state.grabbedPartId);
      if (grabbed && state.grabStartPosition) grabbed.position.copy(state.grabStartPosition);
      state.grabbedPartId = null;
    }
    state.pinchStartTime = 0;
    state.pinchStartPoint = null;
    state.pinchMoved = false;
    state.snapDisabled = false;
    state.speedGestureActive = false;
    throttle = 0;
    handCursor.classList.remove('visible', 'pinch');
    handCursor.classList.remove('target', 'locked');
    $('#handCursorLabel').textContent = '';
    state.commandCandidate = null;
    state.commandFired = false;
    state.noHandsSince ||= performance.now();
    const missingLongEnough = performance.now() - state.noHandsSince > 2600;
    setGestureCue('', missingLongEnough && state.lowLight ? 'Low light · face a light and keep hands visible' : missingLongEnough ? 'Hands not found · move closer or add light' : 'Show your hands to begin');
    return;
  }
  state.noHandsSince = 0;
  state.filteredHands ||= new Map();
  state.pinchStates ||= new Map();
  const handedness = (index) => result.handednesses?.[index]?.[0]?.categoryName || 'hand-' + index;
  const hands = rawHands.map((points, index) => {
    const key = handedness(index);
    const previous = state.filteredHands.get(key);
    const filtered = !previous || previous.length !== points.length
      ? points.map((point) => ({ x: point.x, y: point.y, z: point.z || 0 }))
      : points.map((point, pointIndex) => {
        const prior = previous[pointIndex];
        const dx = point.x - prior.x;
        const dy = point.y - prior.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 0.00015) return prior;
        const alpha = THREE.MathUtils.clamp(0.76 + distance * 2.8, 0.76, 0.96);
        return {
          x: prior.x + dx * alpha,
          y: prior.y + dy * alpha,
          z: prior.z + ((point.z || 0) - prior.z) * alpha,
        };
      });
    state.filteredHands.set(key, filtered);
    return filtered;
  });
  const activeHandKeys = new Set(rawHands.map((_, index) => handedness(index)));
  for (const key of state.filteredHands.keys()) {
    if (!activeHandKeys.has(key)) {
      state.filteredHands.delete(key);
      state.pinchStates.delete(key);
    }
  }
  drawHands(hands);
  const palm = (points) => ({ x: 1 - points[9].x, y: points[9].y });
  const category = (index) => {
    const output = result.gestures?.[index]?.[0];
    return output && output.score >= 0.42 ? output.categoryName : 'None';
  };
  const isPinch = (points, index) => {
    const thumb = points[4];
    const finger = points[8];
    const palmWidth = Math.max(0.035, Math.hypot(points[5].x - points[17].x, points[5].y - points[17].y));
    const ratio = Math.hypot(thumb.x - finger.x, thumb.y - finger.y) / palmWidth;
    const key = handedness(index);
    const wasPinched = state.pinchStates.get(key) || false;
    const nowPinched = wasPinched ? ratio < 0.67 : ratio < 0.47;
    state.pinchStates.set(key, nowPinched);
    return nowPinched;
  };
  const pinches = hands.map((points, index) => isPinch(points, index));
  const labels = hands.map((_, index) => category(index));
  const bothThumbsUp = hands.length === 2 && labels.slice(0, 2).every((label) => label === 'Thumb_Up') && !pinches.slice(0, 2).some(Boolean);
  const bothThumbsDown = hands.length === 2 && labels.slice(0, 2).every((label) => label === 'Thumb_Down') && !pinches.slice(0, 2).some(Boolean);
  const now = performance.now();
  if (bothThumbsUp) {
    state.landmarksHoldSince ||= now;
    state.landmarksReleaseSince = 0;
    state.fistHoldSince = 0;
    handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
    $('#handCursorLabel').textContent = '';
    const heldFor = now - state.landmarksHoldSince;
    if (!state.landmarksToggleFired && heldFor >= 5000) {
      setLandmarksVisible(!gestureLandmarksEnabled);
      state.landmarksToggleFired = true;
      completeGesturePractice('landmarks');
    }
    const message = state.landmarksToggleFired
      ? `Hand markers ${gestureLandmarksEnabled ? 'on' : 'off'} · lower both hands to re-arm`
      : `Hold both thumbs up · ${Math.max(1, Math.ceil((5000 - heldFor) / 1000))}s`;
    setGestureCue('landmarks', message);
    return;
  }
  if (state.landmarksToggleFired) {
    state.landmarksReleaseSince ||= now;
    if (now - state.landmarksReleaseSince > 360) {
      state.landmarksToggleFired = false;
      state.landmarksHoldSince = 0;
      state.landmarksReleaseSince = 0;
    }
  } else state.landmarksHoldSince = 0;
  if (bothThumbsDown) {
    state.soundHoldSince ||= now;
    state.soundReleaseSince = 0;
    state.fistHoldSince = 0;
    handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
    $('#handCursorLabel').textContent = '';
    const heldFor = now - state.soundHoldSince;
    if (!state.soundToggleFired && heldFor >= 850) {
      const wasEnabled = soundEnabled;
      const practicingVolume = gesturePractice?.steps[gesturePractice.index]?.action === 'sound-volume';
      setSoundEnabled(!wasEnabled, wasEnabled ? 'Object sound muted' : 'Object sound on');
      state.soundToggleFired = true;
      completeGesturePractice('sound');
      if (practicingVolume && !wasEnabled && soundEnabled) completeGesturePractice('sound-volume');
    }
    setGestureCue('sound', state.soundToggleFired
      ? `Sound ${soundEnabled ? 'on' : 'off'} · lower both hands to re-arm`
      : `Hold both thumbs down · ${Math.max(1, Math.ceil((850 - heldFor) / 1000))}s`);
    return;
  }
  if (state.soundToggleFired) {
    state.soundReleaseSince ||= now;
    if (now - state.soundReleaseSince > 360) {
      state.soundToggleFired = false;
      state.soundHoldSince = 0;
      state.soundReleaseSince = 0;
    }
  } else state.soundHoldSince = 0;
  const bothFists = hands.length > 1 && labels.slice(0, 2).every((label) => label === 'Closed_Fist');
  if (!bothFists && state.fistToggleFired) {
    state.fistReleaseSince ||= performance.now();
    if (performance.now() - state.fistReleaseSince > 360) {
      state.fistToggleFired = false;
      state.fistReleaseSince = 0;
    }
  } else if (bothFists) state.fistReleaseSince = 0;

  if (partDetailMode && hands.length === 1 && labels[0] === 'Open_Palm' && !pinches[0]) {
    state.partBackSince ||= now;
    handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
    $('#handCursorLabel').textContent = '';
    if (now - state.partBackSince >= 1000) {
      closePartView();
      state.partBackSince = 0;
      completeGesturePractice('back');
      setGestureCue('inspect', 'Full model restored · point at another part');
    } else setGestureCue('inspect', `Hold open palm to return · ${Math.ceil((1000 - (now - state.partBackSince)) / 250) / 4}s`);
    return;
  }
  state.partBackSince = 0;

  if (hands.length === 1 && handleDiscreteGesture(state, labels[0], pinches[0])) return;
  if (hands.length > 1) {
    state.commandCandidate = null;
    state.commandFired = false;
    if (state.grabbedPartId) {
      const grabbed = geometryById.get(state.grabbedPartId);
      if (grabbed && state.grabStartPosition) grabbed.position.copy(state.grabStartPosition);
      state.grabbedPartId = null;
    }
  }

  if (hands.length > 1 && labels.slice(0, 2).every((label) => label === 'Open_Palm')) {
    state.fistSpanStart = null;
    if (!state.openPalmsSince) state.openPalmsSince = performance.now();
    if (performance.now() - state.openPalmsSince > 380 && !state.frameGestureTriggered) {
      recenterView();
      state.frameGestureTriggered = true;
      completeGesturePractice('frame');
    }
    state.previousSpan = null;
    state.previousMidpoint = null;
    state.lastPinch = false;
    state.rotatePoint = null;
    handCursor.classList.remove('visible', 'pinch');
    setGestureCue('frame', state.frameGestureTriggered ? 'Model framed · lower your hands to finish' : 'Hold both open hands to frame the model');
    return;
  }
  state.openPalmsSince = 0;
  state.frameGestureTriggered = false;

  if (bothFists) {
    if (components.length < 2) {
      setGestureCue('explode', 'This model has one part · explode is unavailable');
      return;
    }
    state.fistHoldSince ||= performance.now();
    if (!state.fistToggleFired && performance.now() - state.fistHoldSince > 240) {
      setExploded(!exploded);
      state.fistToggleFired = true;
      state.fistReleaseSince = 0;
      completeGesturePractice('explode');
    }
    state.previousSpan = null;
    state.previousMidpoint = null;
    state.lastPinch = false;
    state.rotatePoint = null;
    handCursor.classList.remove('visible', 'pinch');
    setGestureCue('explode', state.fistToggleFired
      ? (exploded ? 'Exploded · relax your hands, then make two fists to rejoin' : 'Assembled · relax your hands, then make two fists to explode')
      : 'Hold both fists briefly to toggle explode / assemble');
    return;
  }
  state.fistHoldSince = 0;

  if (hands.length > 1 && pinches.slice(0, 2).every(Boolean)) {
    throttle = 0;
    const first = palm(hands[0]);
    const second = palm(hands[1]);
    const span = Math.hypot(first.x - second.x, first.y - second.y);
    const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    let moved = false;
    if (state.previousSpan != null && state.previousMidpoint) {
      const delta = span - state.previousSpan;
      moved = Math.abs(delta) > 0.009 || Math.hypot(midpoint.x - state.previousMidpoint.x, midpoint.y - state.previousMidpoint.y) > 0.013;
      const vector = camera.position.clone().sub(controls.target);
      vector.multiplyScalar(THREE.MathUtils.clamp(1 - delta * 3, 0.82, 1.18));
      const worldScale = camera.position.distanceTo(controls.target) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const move = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(-(midpoint.x - state.previousMidpoint.x) * worldScale * camera.aspect);
      move.add(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar((midpoint.y - state.previousMidpoint.y) * worldScale));
      controls.target.add(move);
      camera.position.copy(controls.target).add(vector);
      controls.update();
    }
    state.previousSpan = span;
    state.previousMidpoint = midpoint;
    state.lastPinch = false;
    state.rotatePoint = null;
    handCursor.classList.remove('visible', 'pinch');
    setGestureCue('move', 'Two pinches · move the model or spread to scale');
    if (moved) completeGesturePractice('move');
    return;
  }
  state.previousSpan = null;
  state.previousMidpoint = null;

  const pinchingIndex = hands.findIndex((_, index) => pinches[index]);
  const indicatingIndex = hands.findIndex((_, index) => labels[index] === 'Open_Palm' || labels[index] === 'Pointing_Up');
  const primaryIndex = hands.length === 1 ? 0 : (pinchingIndex >= 0 ? pinchingIndex : indicatingIndex >= 0 ? indicatingIndex : 0);
  const points = hands[primaryIndex >= 0 ? primaryIndex : 0];
  const label = labels[primaryIndex >= 0 ? primaryIndex : 0];
  if (hands.length === 1 && label === 'Closed_Fist') {
    state.clutchSince ||= performance.now();
    state.clutchActive = performance.now() - state.clutchSince > 200;
    state.rotatePoint = null;
    state.lastPinch = false;
    throttle = 0;
    setGestureCue('clutch', state.clutchActive ? 'Clutch held · movement paused' : 'Close your fist briefly to clutch');
    if (state.clutchActive) completeGesturePractice('clutch');
    return;
  }
  if (state.clutchActive) {
    state.clutchActive = false;
    state.clutchSince = 0;
    setGestureCue('', 'Clutch released · controls live');
    return;
  }
  state.clutchSince = 0;
  const indexTip = points[8];
  const pinch = pinches[primaryIndex >= 0 ? primaryIndex : 0];
  const openPalm = label === 'Open_Palm';
  const point = projectHandPoint(indexTip);
  const placeCursor = (isPinching, targetName = '', locked = false) => {
    handCursor.style.left = (point.x * experience.clientWidth) + 'px';
    handCursor.style.top = (point.y * experience.clientHeight) + 'px';
    handCursor.classList.add('visible');
    handCursor.classList.toggle('pinch', isPinching);
    handCursor.classList.toggle('target', !!targetName && !locked);
    handCursor.classList.toggle('locked', locked);
    $('#handCursorLabel').textContent = targetName;
  };

  if (pinch) {
    placeCursor(true);
    if (!state.lastPinch) {
      state.pinchStartTime = performance.now();
      state.pinchStartPoint = { ...point };
      state.pinchMoved = false;
      state.snapDisabled = false;
      state.speedGestureActive = false;
      state.soundVolumeGestureActive = false;
      state.speedStartThrottle = throttle;
      state.soundStartVolume = soundVolume;
      const hoveredPartId = state.hoveredId;
      const hoveredPartGroup = hoveredPartId ? geometryById.get(hoveredPartId) : null;
      if (hoveredPartGroup && !partDetailMode) {
        state.grabbedPartId = hoveredPartId;
        state.grabStartPosition = hoveredPartGroup.position.clone();
        state.grabStartPoint = { ...point };
        state.grabLastPoint = { ...point };
        state.grabLastTime = performance.now();
        state.grabMoved = false;
        state.throwQualified = false;
        state.throwDirection = null;
        selectedId = hoveredPartId;
        updateSelection();
        state.hoveredId = null;
        placeCursor(true, `GRABBED · ${components.find((item) => item.id === hoveredPartId)?.name || 'part'}`, true);
      }
    } else if (state.pinchStartPoint && Math.hypot(point.x - state.pinchStartPoint.x, point.y - state.pinchStartPoint.y) > 0.035) {
      state.pinchMoved = true;
    }
    const pinchHand = handedness(primaryIndex >= 0 ? primaryIndex : 0);
    const isSpeedHand = !state.grabbedPartId && (engineMotion || soundEnabled) && pinchHand === speedHandPreference;
    const isSoundVolumeHand = !state.grabbedPartId && soundEnabled && pinchHand !== speedHandPreference;
    const pinchDeltaX = state.pinchStartPoint ? point.x - state.pinchStartPoint.x : 0;
    const pinchDeltaY = state.pinchStartPoint ? point.y - state.pinchStartPoint.y : 0;
    const verticalPinch = state.pinchMoved && Math.abs(pinchDeltaX) < 0.045 && Math.abs(pinchDeltaY) > 0.045;
    if (isSoundVolumeHand && verticalPinch) state.soundVolumeGestureActive = true;
    if (isSpeedHand && verticalPinch) state.speedGestureActive = true;
    if (state.soundVolumeGestureActive) {
      state.snapDisabled = true;
      state.rotatePoint = null;
      state.lastPinch = true;
      setSoundVolume(state.soundStartVolume * 100 - pinchDeltaY * 200);
      setGestureCue('sound', `${pinchHand.toLowerCase()} hand · sound ${Math.round(soundVolume * 100)}%`);
      if (state.pinchMoved) completeGesturePractice('sound-volume');
      return;
    }
    if (state.speedGestureActive) {
      state.snapDisabled = true;
      state.rotatePoint = null;
      state.lastPinch = true;
      throttle = THREE.MathUtils.clamp(state.speedStartThrottle - pinchDeltaY * 3.1, 0, 1);
      setGestureCue('speed', `${speedHandPreference} hand · vertical pinch motion sets speed`);
      if (state.pinchMoved) completeGesturePractice('speed');
      return;
    }
    if (state.grabbedPartId) {
      moveGrabbedPart(state, point, performance.now());
      state.rotatePoint = null;
      state.lastPinch = true;
      setGestureCue('discard', state.throwQualified
        ? 'Fling detected · release to toss this part out'
        : 'Part grabbed · move toward an edge and flick to toss it');
      return;
    }
    if (!engineMotion) throttle = 0;
    if (!state.lastPinch) {
      const bounds = canvas.getBoundingClientRect();
      const id = state.hoveredId || selectAt(bounds.left + point.x * bounds.width, bounds.top + point.y * bounds.height);
      if (id && state.hoveredId) openPartView(id);
      else state.hoveredId = null;
    }
    if (state.rotatePoint) {
      modelRoot.rotation.y += (point.x - state.rotatePoint.x) * 7.6;
      modelRoot.rotation.x += (point.y - state.rotatePoint.y) * 5.0;
    }
    state.rotatePoint = point;
    state.lastPinch = true;
    setGestureCue('rotate', partDetailMode
      ? 'Pinch and move · turn ' + (components.find((item) => item.id === selectedId)?.name || 'the component')
      : 'Pinch and move · rotate the model');
    if (state.pinchMoved) completeGesturePractice('rotate');
    return;
  }

  if (state.lastPinch) {
    if (state.grabbedPartId) {
      finishGrabbedPartGesture(state);
      state.rotatePoint = null;
      state.pinchStartTime = 0;
      state.pinchStartPoint = null;
      state.lastPinch = false;
      state.snapDisabled = false;
      state.pinchMoved = false;
      return;
    }
    state.rotatePoint = null;
    const elapsed = performance.now() - (state.pinchStartTime || 0);
    if (!state.snapDisabled && !state.pinchMoved && !state.hoveredId && !partDetailMode && elapsed <= 260 && performance.now() >= (state.motionCooldownUntil || 0)) {
      setMotion(!engineMotion);
      completeGesturePractice('motion');
      state.motionCooldownUntil = performance.now() + 850;
      setGestureCue('motion', engineMotion ? 'Quick pinch · model running' : 'Quick pinch · model paused');
    }
    state.pinchStartTime = 0;
    state.pinchStartPoint = null;
    state.speedGestureActive = false;
    state.soundVolumeGestureActive = false;
  }
  state.lastPinch = false;
  state.snapDisabled = false;
  state.pinchMoved = false;
  if (!engineMotion || !pinches.some((value, index) => value && handedness(index) === speedHandPreference)) throttle = 0;
  if (label === 'Pointing_Up' || openPalm) {
    const bounds = canvas.getBoundingClientRect();
    const candidate = selectAt(bounds.left + point.x * bounds.width, bounds.top + point.y * bounds.height, false);
    if (candidate && candidate === state.hoverCandidate) {
      if (performance.now() - state.hoverCandidateSince > 230) {
        state.hoveredId = candidate;
        if (selectedId !== candidate) { selectedId = candidate; updateSelection(); }
        completeGesturePractice('inspect');
      }
    } else {
      state.hoverCandidate = candidate;
      state.hoverCandidateSince = performance.now();
      state.hoveredId = null;
    }
    const targetPart = components.find((item) => item.id === state.hoveredId);
    const candidatePart = components.find((item) => item.id === candidate);
    const singleMeshNote = components.length === 1 ? ' · one mesh in this model' : '';
    placeCursor(false, targetPart ? `PINCH · ${targetPart.name}${components.length === 1 ? ' · 1 mesh' : ''}` : '');
    handCursor.classList.toggle('target', !!targetPart);
    setGestureCue('inspect', targetPart
      ? `Target locked · pinch and release to inspect ${targetPart.name}${singleMeshNote}`
      : candidatePart ? `Hold aim on ${candidatePart.name} · target is locking` : 'Point at a part and hold until its name appears');
    return;
  }
  state.hoveredId = null;
  state.hoverCandidate = null;
  handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
  $('#handCursorLabel').textContent = '';
  if (hands.length > 1) setGestureCue('move', 'Pinch with both hands to move and zoom');
  else setGestureCue('', 'Pinch to rotate · open your hand over a part to inspect');
}
function stopHandTracking(announce) {
  if (handTracking) {
    const state = handTracking;
    state.running = false;
    state.stream.getTracks().forEach((track) => track.stop());
    state.recognizer.close();
    handTracking = null;
  }
  video.srcObject = null;
  gesturePractice = null;
  $('#gesturePracticeButton').textContent = 'Practice';
  $('#gesturePracticeButton').classList.remove('active');
  $('#gesturePracticeCard').classList.add('hidden');
  cameraBackdrop.classList.add('hidden');
  cameraLoading.classList.remove('ready');
  drawHands([]);
  handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
  $('#handCursorLabel').textContent = '';
  throttle = 0;
  if (soundEnabled) syncObjectSound();
  setGestureMode(false);
  $('#gestureButton').disabled = false;
  if (announce) showToast('Gesture mode closed');
}

function recenterView() {
  modelRoot.rotation.set(0, 0, 0);
  if (partDetailMode) {
    focusModel(1.32, 4.5);
    const shift = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(-0.88);
    camera.position.add(shift);
    controls.target.add(shift);
  } else focusModel();
  controls.update();
  showToast('View recentered');
  playActionCue('reset');
}

function recalibrateGestures() {
  if (!handTracking) return;
  const state = handTracking;
  state.previousSpan = null;
  state.previousMidpoint = null;
  state.rotatePoint = null;
  state.hoveredId = null;
  state.hoverCandidate = null;
  state.pinchStartTime = 0;
  state.pinchStartPoint = null;
  state.pinchMoved = false;
  state.snapDisabled = false;
  state.clutchSince = 0;
  state.clutchActive = false;
  state.speedGestureActive = false;
  state.speedStartThrottle = throttle;
  state.filteredHands.clear();
  state.pinchStates.clear();
  handCursor.classList.remove('visible', 'pinch', 'target', 'locked');
  $('#handCursorLabel').textContent = '';
  setGestureCue('', 'Baseline reset · relax hands, then begin a new gesture');
  showToast('Gesture baseline reset');
}

function setSoundEnabled(value, feedback = '') {
  if (value && !objectAudio) {
    const { key, recipe } = soundProfileForObject();
    if (key === 'unknown') { findRealSound(); return false; }
    if (!recipe) {
      const name = (projectInfo?.name || 'this object').toLowerCase();
      showToast(key === 'silent' ? `A real ${name} makes no sound by itself.` : `FORM has no matching sound for ${name}. Use More to find or add a recording.`);
      return false;
    }
    let available = false;
    try { available = createObjectSound(); } catch (error) { available = false; }
    if (!available) {
      soundEnabled = false;
      syncSoundButton();
      showToast('Audio playback is not available in this browser.', true);
      return false;
    }
  }
  soundEnabled = value;
  if (!value) throttle = 0;
  if (value && !objectAudio) { soundBoard.open(); soundBoard.started('made'); }
  // A sound without its movement would not match, so the model starts with it.
  if (value && !objectAudio && !engineMotion && upgrades?.canMove()) setMotion(true);
  syncObjectSound();
  if (feedback) showToast(feedback);
  else if (value) showToast(`Sound: ${soundProfileForObject().label || 'your recording'} · made on this computer, not a recording`);
  else showToast('Object sound muted');
  return true;
}

function playActionCue(kind) {
  if (!soundEnabled || !audioContext) return;
  const notes = { lock: [690, 980], open: [220, 440], power: [180, 720], reset: [420, 640] }[kind] || [520];
  const start = audioContext.currentTime;
  for (const [index, frequency] of notes.entries()) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    const offset = index * 0.055;
    gain.gain.setValueAtTime(0.0001, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.025, start + offset + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.12);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + 0.13);
  }
}

function toggleSound() {
  setSoundEnabled(!soundEnabled);
}

function exportFilename(extension) {
  const base = (projectInfo?.name || importedFile?.name?.replace(/\.glb$/i, '') || modelRoot.name || 'voir-object')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'voir-object';
  return `${base}.${extension}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createObjectManifest() {
  return {
    schema: 'voir.object-manifest/v1',
    object: {
      name: projectInfo?.name || importedFile?.name?.replace(/\.glb$/i, '') || modelRoot.name,
      description: projectInfo?.notes || '',
      category: projectInfo?.category || 'imported',
      sound_key: projectInfo?.soundKey || inferSoundKey(projectInfo?.name || importedFile?.name || modelRoot.name),
      model_source: projectInfo?.assembly ? 'form-assembly' : projectInfo?.generator || (importedFile ? 'imported-glb' : 'local-demo'),
      geometry_engine: projectInfo?.geometryEngine || 'Three.js',
      geometry_validation: projectInfo?.geometryValidation || null,
      asset_license: projectInfo?.assetLicense || '',
      asset_credit: projectInfo?.assetCredit || '',
      asset_id: projectInfo?.assetId || '',
      reference_image: projectInfo?.referenceImageSource || null,
      units: projectInfo?.units || '',
      metres_per_unit: projectInfo?.metresPerUnit != null && Number.isFinite(Number(projectInfo.metresPerUnit)) ? Number(projectInfo.metresPerUnit) : null,
      open_sound: openSoundAttribution,
      accuracy_note: projectInfo?.generator === 'hunyuan3d-shape'
        ? 'Hunyuan3D generated one shape mesh from a reference image. Textures, separate components, hidden interiors, and real-world dimensions are not verified.'
        : projectInfo?.generator === 'gemini-sculta'
          ? 'Sculta checked the generated solids for watertight topology. Component layout and dimensions are illustrative and are not verified engineering data.'
          : projectInfo?.anatomy === 'human-heart'
            ? 'Educational anterior cutaway based on standard heart anatomy references. Major chambers, valves, vessels, and circulation are shown; proportions, minor anatomy, and patient variation are illustrative. Not for diagnosis.'
        : projectInfo?.generator === 'gemini-research'
        ? 'Research-backed labels with illustrative primitive geometry; verify each part before engineering use.'
        : projectInfo?.generator === 'source-assembly'
          ? `${projectInfo.sourceAccuracyNote ? `${projectInfo.sourceAccuracyNote} ` : ''}Geometry and metadata were supplied with the source files; FORM has not independently verified dimensions, attribution, or engineering accuracy.`
        : importedFile ? 'Imported geometry as supplied; source dimensions and part meanings may be unknown.' : 'Illustrative procedural geometry.',
      citations: projectInfo?.sources || [],
      ...(projectInfo?.assembly ? { assembly: projectInfo.assembly, explode_units: 'model', accuracy_note: projectInfo.sourceAccuracyNote } : {}),
    },
    parts: components.map((part) => {
      const group = geometryById.get(part.id);
      return {
        id: part.id,
        mesh_name: part.name,
        node_path: '',
        system: part.system || '',
        parent: part.parent || '',
        summary: part.description || '',
        evidence: part.evidence || [],
        anchor_local: part.home?.toArray() || (group ? group.position.toArray() : [0, 0, 0]),
        explode_vector: part.explode?.toArray() || [0, 0, 0],
        role: part.description || 'Imported mesh; role not verified.',
        specs: { dimensions: part.dimensions || 'unknown', materials: part.materials || 'unknown', accuracy: part.accuracy || 'unknown' },
        sound_key: part.soundKey || 'ambient',
        sources: part.sources || [],
        provenance: part.provenance || (projectInfo?.generator === 'source-assembly' ? 'source metadata supplied; not independently verified' : 'FORM study metadata'),
        hidden: !!part.userHidden,
        user_color: part.customColor || null,
      };
    }),
  };
}

async function exportManifest() {
  downloadBlob(new Blob([JSON.stringify(createObjectManifest(), null, 2)], { type: 'application/json' }), exportFilename('manifest.json'));
  showToast('Object manifest saved');
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function safeSourceUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch (error) { return ''; }
}

function exportResearchSheet() {
  const manifest = createObjectManifest();
  const sources = manifest.object.citations || [];
  const parts = manifest.parts.map((part) => `<article><h2>${escapeHtml(part.mesh_name)}</h2><p>${escapeHtml(part.summary)}</p><small>${escapeHtml(part.specs.dimensions)} · ${escapeHtml(part.specs.materials)} · ${escapeHtml(part.specs.accuracy)}</small></article>`).join('');
  const links = sources.map((source) => safeSourceUrl(source.url) ? `<li><a href="${escapeHtml(safeSourceUrl(source.url))}">${escapeHtml(source.title)}</a></li>` : '').join('');
  const image = projectInfo?.imageDataUrl ? `<img src="${projectInfo.imageDataUrl}" alt="Object reference" />` : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(manifest.object.name)} · FORM study</title><style>body{max-width:850px;margin:50px auto;padding:0 28px;color:#161a1a;font:16px/1.55 system-ui,sans-serif}header{border-bottom:2px solid #162322;padding-bottom:20px}small,.meta{color:#5c6866}img{display:block;max-width:280px;max-height:280px;object-fit:contain;margin:22px 0}section{display:grid;grid-template-columns:1fr 1fr;gap:12px}article{break-inside:avoid;padding:14px;border:1px solid #cbd2d0;border-radius:8px}article h2{font-size:18px;margin:0 0 8px}article p{margin:0 0 9px}a{color:#14675f}@media(max-width:600px){body{margin:22px auto}section{grid-template-columns:1fr}}@media print{body{margin:0 auto}a{color:inherit}}</style></head><body><header><p class="meta">FORM · OBJECT RESEARCH SHEET</p><h1>${escapeHtml(manifest.object.name)}</h1><p>${escapeHtml(manifest.object.description || 'No description supplied.')}</p><p class="meta">${escapeHtml(manifest.object.accuracy_note)}</p></header>${image}<h2>Part inventory</h2><section>${parts}</section><h2>Research sources</h2>${links ? `<ul>${links}</ul>` : '<p>No citations were returned for this study.</p>'}<p class="meta">Generated from the current browser study. Use your browser print dialog to save as PDF.</p></body></html>`;
  downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), exportFilename('html'));
  showToast('Research sheet saved · open it to print or save PDF');
}

async function exportGlb() {
  const resume = upgrades?.pause();
  const exportRoot = modelRoot.clone(true);
  resume?.();
  const hiddenIds = new Set(components.filter((part) => part.userHidden).map((part) => part.id));
  const hologramObjects = [];
  exportRoot.traverse((object) => {
    if (object.userData.isHologramPoint || object.userData.isHologramShell) hologramObjects.push(object);
    else if (object.userData.componentId) object.visible = !hiddenIds.has(object.userData.componentId);
    else object.visible = true;
  });
  for (const object of hologramObjects) object.parent?.remove(object);
  restoreRealScale(exportRoot);
  try {
    const animations = modelActions.map((action) => action.getClip()).filter(Boolean);
    const data = await new GLTFExporter().parseAsync(exportRoot, { binary: true, onlyVisible: true, animations });
    downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), exportFilename('glb'));
    showToast('GLB model exported');
  } catch (error) {
    showToast(error.message || 'Could not export this model.', true);
  }
}

function drawMediaCover(context, media, width, height, mirror = false) {
  const mediaWidth = media.videoWidth || media.width;
  const mediaHeight = media.videoHeight || media.height;
  if (!mediaWidth || !mediaHeight) return;
  const scale = Math.max(width / mediaWidth, height / mediaHeight);
  const drawWidth = mediaWidth * scale;
  const drawHeight = mediaHeight * scale;
  context.save();
  if (mirror) { context.translate(width, 0); context.scale(-1, 1); }
  context.drawImage(media, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  context.restore();
}

function drawGestureOverlay(context, width, height) {
  context.save();
  context.translate(width, 0);
  context.scale(-1, 1);
  context.drawImage(handCanvas, 0, 0, width, height);
  context.restore();
}

function drawViewportCanvas(context, source, width, height) {
  context.save();
  context.filter = hologramEnabled ? 'none' : experience.classList.contains('colored-model') ? 'contrast(1.08)' : 'grayscale(1) contrast(1.08)';
  context.drawImage(source, 0, 0, width, height);
  context.restore();
}

function renderClipFrame(now) {
  if (clipRecorder?.state !== 'recording' || now - lastClipFrame < 33) return;
  lastClipFrame = now;
  const source = pepperGhostEnabled ? pepperCanvas : canvas;
  if (clipCanvas.width !== source.width || clipCanvas.height !== source.height) {
    clipCanvas.width = source.width;
    clipCanvas.height = source.height;
  }
  if (handTracking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !pepperGhostEnabled) {
    drawMediaCover(clipContext, video, clipCanvas.width, clipCanvas.height, true);
    drawGestureOverlay(clipContext, clipCanvas.width, clipCanvas.height);
  } else {
    clipContext.fillStyle = hologramEnabled ? '#000' : '#080d10';
    clipContext.fillRect(0, 0, clipCanvas.width, clipCanvas.height);
  }
  drawViewportCanvas(clipContext, source, clipCanvas.width, clipCanvas.height);
  if (explainerVideoState?.caption) {
    const scale = clipCanvas.width / 1200;
    const paddingX = 22 * scale;
    const boxHeight = 104 * scale;
    const boxY = clipCanvas.height - boxHeight - 18 * scale;
    clipContext.fillStyle = 'rgba(4,9,11,.82)';
    clipContext.fillRect(18 * scale, boxY, clipCanvas.width - 36 * scale, boxHeight);
    clipContext.strokeStyle = 'rgba(207,239,223,.55)';
    clipContext.lineWidth = Math.max(1, scale);
    clipContext.strokeRect(18 * scale, boxY, clipCanvas.width - 36 * scale, boxHeight);
    clipContext.textAlign = 'left';
    clipContext.textBaseline = 'top';
    clipContext.fillStyle = '#a6e2c6';
    clipContext.font = `600 ${Math.max(10, 15 * scale)}px sans-serif`;
    clipContext.fillText(explainerVideoState.captionTitle || 'OBJECT STUDY', paddingX + 18 * scale, boxY + 14 * scale);
    clipContext.fillStyle = '#f4f6f4';
    clipContext.font = `${Math.max(11, 17 * scale)}px sans-serif`;
    const maxWidth = clipCanvas.width - 2 * (paddingX + 18 * scale);
    const words = explainerVideoState.caption.split(/\s+/);
    let line = '';
    let lineY = boxY + 43 * scale;
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (clipContext.measureText(candidate).width > maxWidth && line) {
        clipContext.fillText(line, paddingX + 18 * scale, lineY);
        line = word;
        lineY += 23 * scale;
        if (lineY > boxY + boxHeight - 21 * scale) break;
      } else line = candidate;
    }
    if (line && lineY <= boxY + boxHeight - 18 * scale) clipContext.fillText(line, paddingX + 18 * scale, lineY);
  }
}

function updateExplainerPresentation(now) {
  if (!explainerVideoState) return;
  const elapsed = Math.max(0, now - explainerVideoState.startedAt);
  const duration = Math.max(4000, explainerVideoState.durationMs || 30000);
  const focus = explainerVideoState.focusParts;
  const stepSize = duration / (focus.length + 2);
  const step = Math.min(focus.length + 1, Math.floor(elapsed / stepSize));
  if (step !== explainerVideoState.step) {
    explainerVideoState.step = step;
    if (step === focus.length + 1) {
      setExploded(components.length > 1);
      explainerVideoState.captionTitle = 'HOW THE PARTS FIT';
      explainerVideoState.caption = 'Exploded view · each part has an individual name, system, function and evidence notes.';
    } else if (step > 0) {
      const part = focus[step - 1];
      selectedId = part.id;
      updateSelection();
      explainerVideoState.captionTitle = part.system || 'COMPONENT DETAIL';
      explainerVideoState.caption = `${part.name} · ${part.description || 'Select this part to inspect its notes.'}`.slice(0, 260);
    } else {
      setExploded(false);
      explainerVideoState.captionTitle = projectInfo?.name || 'OBJECT STUDY';
      explainerVideoState.caption = 'Overview · rotate the model to inspect its overall form.';
    }
  }
}

function finishExplainerVideo() {
  if (clipNarrationSource) {
    try { clipNarrationSource.stop(); } catch (error) { /* already ended */ }
    clipNarrationSource.disconnect();
    clipNarrationSource = null;
  }
  if (clipRecorder?.state === 'recording') clipRecorder.stop();
  $('#explainerVideoButton').classList.remove('active');
  $('#explainerVideoButton').querySelector('span').textContent = 'Make explainer video';
}

async function createExplainerVideo() {
  if (clipRecorder?.state === 'recording') {
    finishExplainerVideo();
    return;
  }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    showToast('Video recording is not available in this browser.', true);
    return;
  }
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) {
    showToast('Narrated video requires browser audio support.', true);
    return;
  }
  const name = projectInfo?.name || modelRoot.name || 'object';
  const summary = projectAnalysis?.summary || projectInfo?.notes || 'This study is ready for interactive inspection.';
  const partNames = components.slice(0, 4).map((part) => part.name).join(', ');
  const caveat = projectInfo?.generator === 'gemini-sculta'
    ? 'The geometry is an illustrative assembly; source evidence and inferred details are labeled separately.'
    : projectInfo?.generator === 'hunyuan3d-shape'
      ? 'This is one image-conditioned shape mesh; internal components and hidden geometry are not verified.'
      : 'Review the model source and its accuracy notes before relying on measurements.';
  const narration = `Welcome to the ${name} object study. ${summary} We will inspect ${partNames || 'the main components'} one by one, then view how the assembly fits together. ${caveat}`.replace(/\s+/g, ' ').slice(0, 510);
  const button = $('#explainerVideoButton');
  button.disabled = true;
  button.querySelector('span').textContent = 'Preparing narration…';
  try {
    clipNarrationContext = new AudioContextType();
    await clipNarrationContext.resume();
    const response = await fetch('/api/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: narration }),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.detail || 'Natural narration is not available right now.');
    }
    const audioData = await response.arrayBuffer();
    const audioBuffer = await clipNarrationContext.decodeAudioData(audioData.slice(0));
    const destination = clipNarrationContext.createMediaStreamDestination();
    clipNarrationSource = clipNarrationContext.createBufferSource();
    clipNarrationSource.buffer = audioBuffer;
    clipNarrationSource.connect(destination);
    const clipSource = pepperGhostEnabled ? pepperCanvas : canvas;
    clipCanvas.width = clipSource.width;
    clipCanvas.height = clipSource.height;
    const videoStream = clipCanvas.captureStream(30);
    const combinedStream = new MediaStream([...videoStream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find((type) => MediaRecorder.isTypeSupported(type));
    clipChunks = [];
    clipRecorder = new MediaRecorder(combinedStream, mimeType ? { mimeType } : undefined);
    const oldState = { selectedId, exploded, engineMotion, rotation: modelRoot.rotation.clone() };
    const focusParts = components.slice(0, 4);
    explainerVideoState = {
      startedAt: performance.now(), durationMs: audioBuffer.duration * 1000, focusParts, step: -1,
      captionTitle: name, caption: 'Overview · rotate the model to inspect its overall form.', oldState,
    };
    clipRecorder.ondataavailable = (event) => { if (event.data.size) clipChunks.push(event.data); };
    clipRecorder.onstop = () => {
      const wasExplainer = !!explainerVideoState;
      const prior = explainerVideoState?.oldState;
      if (prior) {
        setExploded(prior.exploded);
        setMotion(prior.engineMotion);
        modelRoot.rotation.copy(prior.rotation);
        selectedId = prior.selectedId;
        updateSelection();
      }
      explainerVideoState = null;
      if (clipChunks.length) downloadBlob(new Blob(clipChunks, { type: 'video/webm' }), exportFilename(wasExplainer ? 'explainer.webm' : 'webm'));
      clipChunks = [];
      combinedStream.getTracks().forEach((track) => track.stop());
      if (clipNarrationContext) clipNarrationContext.close().catch(() => {});
      clipNarrationContext = null;
      showToast(wasExplainer ? 'Narrated object explainer saved' : '3D clip saved');
      button.disabled = !projectInfo && !importedFile;
      button.classList.remove('active');
      button.querySelector('span').textContent = 'Make explainer video';
    };
    clipNarrationSource.onended = finishExplainerVideo;
    setMotion(true);
    clipRecorder.start(250);
    button.disabled = false;
    updateExplainerPresentation(performance.now());
    clipNarrationSource.start();
    button.classList.add('active');
    button.querySelector('span').textContent = 'Stop explainer video';
    showToast('Recording narrated object walkthrough · stop when ready');
  } catch (error) {
    explainerVideoState = null;
    if (clipNarrationContext) clipNarrationContext.close().catch(() => {});
    clipNarrationContext = null;
    button.disabled = false;
    button.querySelector('span').textContent = 'Make explainer video';
    showToast(error.message || 'Could not create the narrated video.', true);
  }
}

function captureScreenshot() {
  const source = pepperGhostEnabled ? pepperCanvas : canvas;
  const output = document.createElement('canvas');
  output.width = source.width;
  output.height = source.height;
  const context = output.getContext('2d');
  if (handTracking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !pepperGhostEnabled) {
    drawMediaCover(context, video, output.width, output.height, true);
    drawGestureOverlay(context, output.width, output.height);
  } else {
    context.fillStyle = hologramEnabled ? '#000' : '#080d10';
    context.fillRect(0, 0, output.width, output.height);
  }
  drawViewportCanvas(context, source, output.width, output.height);
  output.toBlob((blob) => {
    if (!blob) { showToast('Screenshot capture failed.', true); return; }
    downloadBlob(blob, exportFilename('png'));
    showToast('3D view screenshot saved');
  }, 'image/png');
}

function toggleClipRecording() {
  const button = $('#recordClipButton');
  if (clipRecorder?.state === 'recording') {
    if (explainerVideoState) finishExplainerVideo();
    else clipRecorder.stop();
    button.classList.remove('active');
    button.querySelector('span').textContent = 'Record clip';
    return;
  }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    showToast('Clip recording is not available in this browser.', true);
    return;
  }
  try {
    clipChunks = [];
    clipRecorder = new MediaRecorder(clipCanvas.captureStream(30), { mimeType: 'video/webm' });
    clipRecorder.ondataavailable = (event) => { if (event.data.size) clipChunks.push(event.data); };
    clipRecorder.onstop = () => {
      if (clipChunks.length) downloadBlob(new Blob(clipChunks, { type: 'video/webm' }), exportFilename('webm'));
      clipChunks = [];
      showToast('3D clip saved');
    };
    clipRecorder.start(250);
    renderClipFrame(performance.now());
    button.classList.add('active');
    button.querySelector('span').textContent = 'Stop recording';
    showToast('Recording 3D view · select Stop recording when ready');
  } catch (error) {
    showToast(error.message || 'Could not start recording.', true);
  }
}

function askPartByVoice() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { showToast('Voice questions are not supported in this browser.', true); return; }
  if (activeQuestionRecognizer) {
    activeQuestionRecognizer.stop();
    activeQuestionRecognizer = null;
    $('#askPartButton span').textContent = 'Ask about this part';
    return;
  }
  const part = components.find((item) => item.id === selectedId);
  if (!part) { showToast('Select a part before asking a question.', true); return; }
  const recognition = new Recognition();
  recognition.lang = navigator.language || 'en-US';
  recognition.continuous = false;
  recognition.interimResults = false;
  activeQuestionRecognizer = recognition;
  $('#askPartButton span').textContent = 'Listening… tap to cancel';
  $('#partAnswer').textContent = 'Ask a question about ' + part.name + '.';
  $('#partAnswer').classList.remove('hidden');
  recognition.onresult = async (event) => {
    const question = event.results?.[0]?.[0]?.transcript?.trim();
    if (!question) return;
    const button = $('#askPartButton');
    button.disabled = true;
    button.querySelector('span').textContent = 'Researching…';
    $('#partAnswer').textContent = `Question: “${question}” · checking sources…`;
    const questionController = new AbortController();
    activeQuestionController = questionController;
    try {
      const response = await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: questionController.signal,
        body: JSON.stringify({
          object_name: projectInfo?.name || modelRoot.name,
          object_summary: projectAnalysis?.summary || projectInfo?.notes || '',
          part_name: part.name,
          part_description: part.description || '',
          question,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || 'Could not get an answer.');
      const paragraph = document.createElement('span');
      paragraph.textContent = data.answer;
      const answer = $('#partAnswer');
      answer.replaceChildren(paragraph);
      if (data.limitations?.length) {
        const note = document.createElement('small');
        note.textContent = data.limitations.join(' · ');
        answer.append(note);
      }
      for (const source of data.sources || []) {
        const sourceUrl = safeSourceUrl(source.url);
        if (!sourceUrl) continue;
        const link = document.createElement('a');
        link.href = sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = source.title;
        answer.append(link);
      }
      speakVoice(data.answer);
    } catch (error) {
      if (error.name !== 'AbortError') $('#partAnswer').textContent = error.message || 'Could not answer this question.';
    } finally {
      if (activeQuestionController === questionController) activeQuestionController = null;
      button.disabled = false;
      button.querySelector('span').textContent = 'Ask about this part';
    }
  };
  recognition.onerror = (event) => {
    $('#partAnswer').textContent = event.error === 'not-allowed' ? 'Microphone permission was denied.' : 'I could not hear that. Try again in a quieter place.';
    $('#partAnswer').classList.remove('hidden');
  };
  recognition.onend = () => {
    if (activeQuestionRecognizer !== recognition) return;
    activeQuestionRecognizer = null;
    if ($('#askPartButton').querySelector('span').textContent.startsWith('Listening')) $('#askPartButton').querySelector('span').textContent = 'Ask about this part';
  };
  try { recognition.start(); }
  catch (error) { activeQuestionRecognizer = null; $('#askPartButton span').textContent = 'Ask about this part'; showToast('Could not start voice recognition.', true); }
}

function stopPartQuestion() {
  if (activeQuestionRecognizer) {
    const recognition = activeQuestionRecognizer;
    activeQuestionRecognizer = null;
    recognition.stop();
  }
  activeQuestionController?.abort();
  activeQuestionController = null;
  window.speechSynthesis?.cancel();
  const button = $('#askPartButton');
  if (button) {
    button.disabled = false;
    button.querySelector('span').textContent = 'Ask about this part';
  }
}

function scheduleVoiceRestart() {
  if (!voiceModeActive || voiceSpeaking || !voiceRecognizer) return;
  clearTimeout(voiceRestartTimer);
  const recognizer = voiceRecognizer;
  voiceRestartTimer = setTimeout(() => {
    if (!voiceModeActive || voiceSpeaking || voiceRecognizer !== recognizer) return;
    try { recognizer.start(); } catch (error) { /* The browser may still be closing the prior capture. */ }
  }, 420);
}
function chooseNaturalBrowserVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const language = (navigator.language || 'en-US').toLowerCase();
  const localScore = (voice) => voice.lang?.toLowerCase().startsWith(language.split('-')[0]) ? 30 : 0;
  const qualityScore = (voice) => /natural|neural|samantha|ava|alloy|google|microsoft|aria|jenny|serena/i.test(voice.name) ? 25 : 0;
  const onlineScore = (voice) => voice.localService === false ? 8 : 0;
  return voices
    .filter((voice) => voice.lang?.toLowerCase().startsWith(language.split('-')[0]))
    .sort((a, b) => (localScore(b) + qualityScore(b) + onlineScore(b)) - (localScore(a) + qualityScore(a) + onlineScore(a)))[0]
    || voices.find((voice) => voice.default)
    || null;
}

function finishVoicePlayback(requestId) {
  if (requestId !== voiceSpeechRequestId) return;
  voiceSpeaking = false;
  if (voiceAudio) {
    voiceAudio.onended = null;
    voiceAudio.onerror = null;
    voiceAudio = null;
  }
  if (voiceAudioUrl) {
    URL.revokeObjectURL(voiceAudioUrl);
    voiceAudioUrl = null;
  }
  scheduleVoiceRestart();
  upgrades?.voiceEnded();
}

function stopVoicePlayback() {
  voiceSpeechRequestId += 1;
  voiceSpeechController?.abort();
  voiceSpeechController = null;
  if (voiceAudio) {
    voiceAudio.pause();
    voiceAudio.removeAttribute('src');
    voiceAudio.load();
    voiceAudio = null;
  }
  if (voiceAudioUrl) URL.revokeObjectURL(voiceAudioUrl);
  voiceAudioUrl = null;
  window.speechSynthesis?.cancel();
  voiceSpeaking = false;
}

function playBrowserVoice(message, requestId) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    showToast(message);
    finishVoicePlayback(requestId);
    return;
  }
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.voice = chooseNaturalBrowserVoice();
  utterance.rate = 0.96 * voicePace;
  utterance.pitch = 1.02;
  utterance.volume = 1;
  utterance.onend = () => finishVoicePlayback(requestId);
  utterance.onerror = () => finishVoicePlayback(requestId);
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

async function speakVoice(text) {
  const message = String(text || '').trim().slice(0, 520);
  if (!message) return;
  stopVoicePlayback();
  const requestId = voiceSpeechRequestId;
  if (voiceModeActive && voiceRecognizer) {
    voiceSpeaking = true;
    try { voiceRecognizer.stop(); } catch (error) { /* Already stopped between recognition turns. */ }
  }
  const controller = new AbortController();
  voiceSpeechController = controller;
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    const response = await fetch('/api/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Natural voice unavailable.');
    const blob = await response.blob();
    if (!blob.size || requestId !== voiceSpeechRequestId) throw new Error('Speech playback was cancelled.');
    voiceAudioUrl = URL.createObjectURL(blob);
    voiceAudio = new Audio(voiceAudioUrl);
    voiceAudio.preload = 'auto';
    voiceAudio.playbackRate = voicePace;
    voiceAudio.onended = () => finishVoicePlayback(requestId);
    voiceAudio.onerror = () => {
      if (requestId === voiceSpeechRequestId) playBrowserVoice(message, requestId);
    };
    await voiceAudio.play();
  } catch (error) {
    if (requestId === voiceSpeechRequestId) playBrowserVoice(message, requestId);
  } finally {
    clearTimeout(timeout);
    if (voiceSpeechController === controller) voiceSpeechController = null;
  }
}
function voiceTargetParts(text) {
  if (/\b(all|all parts|everything|whole object|whole model|all of it)\b/.test(text)) return [...components];
  const part = findPartByVoiceText(text);
  return part ? [part] : [];
}
function voiceColorIn(text) {
  const names = Object.keys(voiceColors).sort((a, b) => b.length - a.length);
  for (const name of names) if (new RegExp(`\\b${name}\\b`).test(text)) return name === 'grey' ? 'gray' : name;
  return null;
}
async function askVoiceQuestion(question) {
  const part = selectedPart();
  if (!part) {
    speakVoice('Select a part first, then ask me about it.');
    return;
  }
  try {
    const response = await fetch('/api/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        object_name: projectInfo?.name || modelRoot.name,
        object_summary: projectAnalysis?.summary || projectInfo?.notes || '',
        part_name: part.name,
        part_description: part.description || '',
        question,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'Voice research is unavailable.');
    speakVoice(data.answer || 'I could not find an answer for that part.');
  } catch (error) {
    speakVoice(`${part.name}. ${part.description || 'Part details are unavailable.'} Voice research could not connect.`);
  }
}
async function addVoicePart(transcript) {
  const target = selectedPart();
  if (!target) return { ok: false, message: 'Select a part first so I know where to add the detail.' };
  if (partDetailMode) closePartView();
  const phrase = String(transcript || '').toLowerCase()
    .replace(/^.*?\b(?:add|attach|place|put)\b/, '')
    .replace(/\b(?:a|an|the|to|onto|on|this|that|it|model|object|near|next|selected|part|please)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const name = phrase && phrase !== 'something' ? phrase.slice(0, 48) : 'added detail';
  const shapeRules = [
    [['gear', 'cog'], 'gear'], [['ring', 'loop'], 'torus'], [['pipe', 'tube', 'cable', 'wire', 'hose'], 'pipe'],
    [['sphere', 'ball', 'lens', 'sensor'], 'sphere'], [['cone'], 'cone'], [['cylinder', 'bolt', 'screw', 'pin', 'knob', 'button'], 'cylinder'],
  ];
  const geometry = shapeRules.find(([words]) => words.some((word) => name.includes(word)))?.[1] || 'box';
  const partGroup = geometryById.get(target.id);
  const parent = projectInfo?.scultaRoot || partGroup?.parent || modelRoot;
  parent.updateWorldMatrix(true, false);
  const worldScale = parent.getWorldScale(new THREE.Vector3());
  const scale = Math.max(0.001, (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3);
  const targetLocal = partGroup?.position.clone() || new THREE.Vector3();
  const offset = new THREE.Vector3(0.13, 0.12, 0.11);
  const sizeByGeometry = {
    box: [0.17, 0.09, 0.12], sphere: [0.09, 0.09, 0.09], cylinder: [0.07, 0.12, 0.07],
    cone: [0.1, 0.14, 0.1], torus: [0.14, 0.14, 0.035], pipe: [0.045, 0.2, 0.045], gear: [0.13, 0.05, 0.13],
  };
  const material = /rubber|tire|tyre|grip|seal/.test(name) ? 'rubber'
    : /glass|lens|screen/.test(name) ? 'glass'
      : /panel|paint|cover|shell/.test(name) ? 'painted-metal' : 'bright-metal';
  const item = {
    name: name.replace(/^./, (character) => character.toUpperCase()),
    description: 'Small user-added Sculta detail placed near the selected component. Its geometry is illustrative.',
    geometry,
    position: [0, 0, 0],
    dimensions: sizeByGeometry[geometry].map((value) => value / scale),
    rotation: [0, 0, 0],
    material,
    confidence: 0.35,
    provenance: 'illustrative',
    sound_key: projectInfo?.soundKey || 'ambient',
  };
  const asset = await createScultaAssembly({ components: [item] });
  const gltf = await parseGeneratedGlb(asset.bytes);
  let node = null;
  gltf.scene.traverse((object) => { if (!node && object.name === asset.parts[0].nodeName) node = object; });
  node ||= gltf.scene.children.find((object) => object.isMesh || object.children.length) || gltf.scene;
  if (!node) throw new Error('Sculta could not create that added detail.');
  node.name = item.name;
  node.position.copy(targetLocal).add(offset);
  parent.add(node);
  parent.updateMatrixWorld(true);
  const center = new THREE.Box3().setFromObject(parent).getCenter(new THREE.Vector3());
  addImportedPart(node, components.length, parent, scale, center);
  const added = components[components.length - 1];
  added.name = item.name;
  added.description = item.description;
  added.source = 'Voice-added Sculta component';
  added.dimensions = 'Illustrative edit scale';
  added.materials = 'Sculta PBR study material';
  added.accuracy = 'User-added geometry · not source-verified';
  added.soundKey = item.sound_key;
  added.sources = [];
  const addedGroup = geometryById.get(added.id);
  if (addedGroup) addedGroup.name = added.name;
  pushEditUndo(() => {
    addedGroup?.removeFromParent();
    geometryById.delete(added.id);
    const index = components.findIndex((part) => part.id === added.id);
    if (index >= 0) components.splice(index, 1);
    if (selectedId === added.id) selectedId = target.id;
    updatePartCount();
    updateSelection();
  });
  selectedId = added.id;
  updatePartCount();
  updateSelection();
  if (voiceColorIn(transcript)) setPartsColor([added], voiceColorIn(transcript));
  return { ok: true, message: `${added.name} added near ${target.name}.` };
}
async function handleVoiceCommand(transcript) {
  const text = String(transcript || '').toLowerCase().replace(/[^a-z0-9\s-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return;
  if (/\b(stop voice|stop listening|turn voice off)\b/.test(text)) { stopVoiceMode(); return; }
  if (/\b(undo|undo that|undo last edit)\b/.test(text)) {
    speakVoice(undoLastEdit() ? 'Undone.' : 'There is no part edit to undo.');
    return;
  }
  if (/\b(show all|restore all|show everything|bring everything back)\b/.test(text)) {
    const changed = setAllPartsVisible(true);
    speakVoice(changed ? 'All parts are visible again.' : 'All parts are already visible.');
    return;
  }
  const colorName = voiceColorIn(text);
  if (colorName && /\b(make|paint|set|turn|change|color|colour)\b/.test(text)) {
    const targets = voiceTargetParts(text);
    const changed = setPartsColor(targets, colorName);
    speakVoice(changed ? `${targets.length > 1 ? 'Parts' : targets[0].name} changed to ${colorName}.` : 'Select a model part before changing its color.');
    return;
  }
  if (/\b(reset colors|restore original colors|default colors)\b/.test(text)) {
    const targets = /\b(all|everything|whole model|whole object)\b/.test(text) || text === 'reset colors' || text === 'default colors'
      ? [...components]
      : voiceTargetParts(text);
    const changed = targets.map(resetPartColor).some(Boolean);
    speakVoice(changed ? 'Original part colors restored.' : 'There are no changed colors to reset.');
    return;
  }
  if (/\b(hide|remove|delete)\b/.test(text)) {
    const targets = voiceTargetParts(text);
    const changed = targets.map((part) => setPartVisible(part, false)).some(Boolean);
    speakVoice(changed ? `${targets.length > 1 ? 'Parts' : targets[0].name} hidden. Say show all or undo to restore it.` : 'Choose a part to hide.');
    return;
  }
  if (/\b(show|restore|unhide)\b/.test(text)) {
    const targets = voiceTargetParts(text);
    const changed = targets.map((part) => setPartVisible(part, true)).some(Boolean);
    speakVoice(changed ? `${targets.length > 1 ? 'Parts' : targets[0].name} shown.` : 'That part is already visible.');
    return;
  }
  if (/\b(add|attach|place|put)\b/.test(text)) {
    try {
      const result = await addVoicePart(text);
      speakVoice(result.message);
    } catch (error) {
      speakVoice(error.message || 'Sculta could not add that part.');
    }
    return;
  }
  if (/\b(select|inspect|focus on|open)\b/.test(text)) {
    const part = findPartByVoiceText(text, false);
    if (!part) { speakVoice('I could not match that part name. Try the Parts list.'); return; }
    if (part.userHidden) setPartVisible(part, true);
    openPartView(part.id);
    speakVoice(`${part.name} selected.`);
    return;
  }
  if (/\b(brighter|brightness up|increase brightness|brighten)\b/.test(text)) {
    setBrightness(sceneBrightness + 0.12);
    speakVoice('Brightness increased.');
    return;
  }
  if (/\b(dimmer|brightness down|decrease brightness|dim it)\b/.test(text)) {
    setBrightness(sceneBrightness - 0.12);
    speakVoice('Brightness decreased.');
    return;
  }
  if (/\b(explode|separate parts)\b/.test(text)) { setExploded(true); speakVoice('Parts separated.'); return; }
  if (/\b(assemble|put it together|close parts)\b/.test(text)) { setExploded(false); speakVoice('Assembly restored.'); return; }
  if (/\b(recenter|center the model|reset view|frame the model)\b/.test(text)) { recenterView(); speakVoice('View recentered.'); return; }
  if (/\b(mute|sound off|stop sound)\b/.test(text)) { setSoundEnabled(false, 'Object sound off'); speakVoice('Sound off.'); return; }
  if (/\b(unmute|sound on|play sound)\b/.test(text)) { setSoundEnabled(true, 'Object sound on'); speakVoice('Sound on.'); return; }
  if (/\b(pause|stop motion|pause model)\b/.test(text)) { setMotion(false); speakVoice('Model paused.'); return; }
  if (/\b(resume|run model|play model|start motion)\b/.test(text)) { setMotion(true); speakVoice('Model running.'); return; }
  if (/\b(hologram on|show hologram)\b/.test(text)) { setHologram(true); speakVoice('Hologram on.'); return; }
  if (/\b(hologram off|solid view)\b/.test(text)) { setHologram(false); speakVoice('Solid view.'); return; }
  if (/\b(x ray on|xray on)\b/.test(text)) { setXray(true); speakVoice('X ray view on.'); return; }
  if (/\b(x ray off|xray off)\b/.test(text)) { setXray(false); speakVoice('X ray view off.'); return; }
  if (/\b(what is|explain|tell me about|how does|how do|why does|describe)\b/.test(text)) {
    await askVoiceQuestion(transcript);
    return;
  }
  showToast('Try “make this blue”, “hide this”, “show all”, “undo”, or “brighter”.');
}
function stopVoiceMode() {
  voiceModeActive = false;
  clearTimeout(voiceRestartTimer);
  const recognizer = voiceRecognizer;
  voiceRecognizer = null;
  if (recognizer) { try { recognizer.stop(); } catch (error) { /* Already stopped. */ } }
  stopVoicePlayback();
  const button = $('#voiceModeButton');
  if (button) {
    button.classList.remove('active');
    button.setAttribute('aria-label', 'Start voice mode');
    button.setAttribute('aria-pressed', 'false');
    button.title = 'Start voice mode';
    button.querySelector('span').textContent = 'Voice';
  }
}
function startVoiceMode() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { showToast('Voice mode needs speech recognition; use Chrome or Edge.', true); return; }
  const recognition = new Recognition();
  recognition.lang = navigator.language || 'en-US';
  recognition.continuous = true;
  recognition.interimResults = false;
  voiceRecognizer = recognition;
  voiceModeActive = true;
  voiceSpeaking = false;
  recognition.onresult = (event) => {
    for (let index = event.resultIndex; index < event.results.length; index++) {
      if (event.results[index].isFinal) {
        const transcript = event.results[index][0]?.transcript || '';
        voiceCommandQueue = voiceCommandQueue.then(() => handleVoiceCommand(transcript)).catch((error) => {
          speakVoice(error.message || 'I could not complete that voice command.');
        });
      }
    }
  };
  recognition.onerror = (event) => {
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      stopVoiceMode();
      showToast('Microphone permission was denied.', true);
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      showToast('Voice recognition paused · tap Voice to retry.', true);
      stopVoiceMode();
    }
  };
  recognition.onend = scheduleVoiceRestart;
  try {
    recognition.start();
    const button = $('#voiceModeButton');
    button.classList.add('active');
    button.setAttribute('aria-label', 'Stop voice mode');
    button.setAttribute('aria-pressed', 'true');
    button.title = 'Stop voice mode';
    button.querySelector('span').textContent = 'Listening';
    showToast('Voice on · try “make this blue”, “hide this”, or “add a bolt”');
  } catch (error) {
    stopVoiceMode();
    showToast('Could not start voice recognition.', true);
  }
}

function resetExperience() {
  if (projectAwaitingModel) {
    controls.target.set(0, 0, 0);
    camera.position.set(5.2, 3.1, 6.2);
    controls.update();
    $('#partsDrawer').classList.add('hidden');
    setModelReady(false);
    updateStatus('Workspace ready', 'Describe an object to begin');
    return;
  }
  closePartView();
  if (importedFile || projectInfo?.generator) {
    modelRoot.rotation.set(0, 0, 0);
    for (const item of components) {
      const group = geometryById.get(item.id);
      if (group) group.position.copy(item.home);
    }
  }
  exploded = false;
  explosionAmount = 0;
  setHologram(false);
  setXray(false);
  setMotion(false);
  $('#explodeButton').classList.remove('active');
  $('#explodeButton span').textContent = 'Explode';
  selectedId = components[0]?.id || 'full-engine';
  $('#partsDrawer').classList.add('hidden');
  $('#partSearchInput').value = '';
  updatePartCount();
  updateSelection();
  focusModel();
  syncSoundButton();
  updateStatus('Model ready', 'View reset · Space');
}

function syncFullscreenButton() {
  const button = $('#fullScreenButton');
  if (!button) return;
  const active = !!document.fullscreenElement;
  button.setAttribute('aria-pressed', String(active));
  button.querySelector('span:nth-child(2)').textContent = active ? 'Exit full screen' : 'Enter full screen';
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (error) {
    showToast('Full screen is not available in this browser window.', true);
  }
  syncFullscreenButton();
}
document.addEventListener('fullscreenchange', syncFullscreenButton);

setGestureCameraLayout(gestureCameraLayout);
$('#gestureButton').addEventListener('click', async () => {
  if (handTracking) { stopHandTracking(true); return; }
  try { await startHandTracking(); }
  catch (error) { setGestureMode(false); showToast(error.message || 'Camera access failed.', true); $('#gestureButton').disabled = false; }
});
$('#exitGestureButton').addEventListener('click', () => stopHandTracking(true));
$('#recenterButton').addEventListener('click', recenterView);
$('#calibrateButton').addEventListener('click', recalibrateGestures);
$('#gesturePracticeButton').addEventListener('click', toggleGesturePractice);
$('#gestureMoreButton').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const guides = $('#advancedGestureGuides');
  const expanded = button.getAttribute('aria-expanded') === 'true';
  button.setAttribute('aria-expanded', String(!expanded));
  guides.classList.toggle('hidden', expanded);
  button.innerHTML = expanded ? 'More gestures <span>＋</span>' : 'Fewer gestures <span>−</span>';
});
$('#gestureCameraFull').addEventListener('click', () => setGestureCameraLayout('full'));
$('#gestureCameraSide').addEventListener('click', () => setGestureCameraLayout('side'));
$('#practiceSkipButton').addEventListener('click', skipGesturePracticeStep);
$('#voiceModeButton').addEventListener('click', () => voiceModeActive ? stopVoiceMode() : startVoiceMode());
$('#explodeButton').addEventListener('click', () => setExploded(!exploded));
$('#hologramButton').addEventListener('click', () => setHologram());
$('#motionButton').addEventListener('click', () => setMotion(!engineMotion));
$('#xrayButton').addEventListener('click', () => setXray());
$('#soundButton').addEventListener('click', toggleSound);
$('#soundVolumeSlider').addEventListener('input', (event) => setSoundVolume(event.target.value));
$('#openSoundSearchButton').addEventListener('click', () => {
  const panel = $('#openSoundPanel');
  const open = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !open);
  if (open) {
    const input = $('#objectSoundSearchInput');
    if (!input.value) input.value = [projectInfo?.name, soundProfileForObject().label].filter(Boolean).join(' ');
    searchOpenSounds();
  }
});
$('#objectSoundSearchInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); searchOpenSounds(); }
});
$('#searchOpenSoundButton').addEventListener('click', searchOpenSounds);
$('#customSoundButton').addEventListener('click', () => $('#soundFileInput').click());
$('#partsButton').addEventListener('click', () => {
  const open = $('#partsDrawer').classList.contains('hidden');
  if (open) $('#savedModelsDrawer').classList.add('hidden');
  $('#partsDrawer').classList.toggle('hidden', !open);
  if (open) { renderPartsDrawer(); $('#partSearchInput').focus(); }
});
$('#closePartsButton').addEventListener('click', () => $('#partsDrawer').classList.add('hidden'));
$('#sidebarSavedModelsButton').addEventListener('click', () => openSavedModelsDrawer());
$('#closeSavedModelsButton').addEventListener('click', () => $('#savedModelsDrawer').classList.add('hidden'));
$('#partSearchInput').addEventListener('input', renderPartsDrawer);
$('#handPreferenceButton').addEventListener('click', () => {
  speedHandPreference = speedHandPreference === 'Left' ? 'Right' : 'Left';
  $('#handPreferenceButton').textContent = `Speed hand: ${speedHandPreference.toLowerCase()}`;
  try { localStorage.setItem('voir-speed-hand', speedHandPreference); } catch (error) { /* optional preference */ }
  showToast(`${speedHandPreference} hand controls speed`);
});
$('#pepperGhostButton').addEventListener('click', () => togglePepperGhost());
$('#qualityButton').addEventListener('click', setQuality);
$('#saveModelButton').addEventListener('click', () => saveCurrentModel());
$('#exportGlbButton').addEventListener('click', exportGlb);
$('#exportManifestButton').addEventListener('click', exportManifest);
$('#screenshotButton').addEventListener('click', captureScreenshot);
$('#recordClipButton').addEventListener('click', toggleClipRecording);
$('#explainerVideoButton').addEventListener('click', createExplainerVideo);
$('#exportResearchSheetButton').addEventListener('click', exportResearchSheet);
$('#askPartButton').addEventListener('click', askPartByVoice);
$('#sidebarCreateButton').addEventListener('click', openProjectDialog);
$('#sidebarPartsButton').addEventListener('click', () => $('#partsButton').click());
$('#sidebarGestureButton').addEventListener('click', () => $('#gestureButton').click());
$('#sidebarGuideButton').addEventListener('click', () => $('#howButton').click());
$('#sidebarImportButton').addEventListener('click', () => $('#importModelButton').click());
$('#checkHunyuanButton').addEventListener('click', checkGenerationEngines);
$('#sidebarSampleButton').addEventListener('click', loadV8Sample);
$('#emptySampleButton').addEventListener('click', loadV8Sample);
$('#fullScreenButton').addEventListener('click', toggleFullscreen);
$('#moreControlsButton').addEventListener('click', () => {
  const open = $('#moreControls').classList.contains('hidden');
  $('#moreControls').classList.toggle('hidden', !open);
  $('#moreControlsButton').setAttribute('aria-expanded', String(open));
});
for (const id of ['hologramButton', 'xrayButton', 'soundButton', 'customSoundButton', 'pepperGhostButton', 'qualityButton', 'saveModelButton', 'exportGlbButton', 'exportStepButton', 'exportManifestButton', 'exportResearchSheetButton', 'screenshotButton', 'recordClipButton', 'explainerVideoButton']) {
  $('#' + id).addEventListener('click', () => {
    $('#moreControls').classList.add('hidden');
    $('#moreControlsButton').setAttribute('aria-expanded', 'false');
  }, { capture: true });
}
document.addEventListener('pointerdown', (event) => {
  if (event.target.closest('#moreControls, #moreControlsButton')) return;
  $('#moreControls').classList.add('hidden');
  $('#moreControlsButton').setAttribute('aria-expanded', 'false');
});
$('#soundFileInput').addEventListener('change', (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (objectAudio) objectAudio.pause();
  if (objectAudioUrl) URL.revokeObjectURL(objectAudioUrl);
  openSoundAttribution = null;
  clearGeneratedSound();
  objectAudioUrl = URL.createObjectURL(file);
  objectAudio = new Audio(objectAudioUrl);
  objectAudio.loop = true;
  objectAudio.preload = 'auto';
  soundEnabled = true;
  syncObjectSound();
  showToast('Sound attached · plays until muted');
  event.target.value = '';
});
$('#howButton').addEventListener('click', () => showHowPanel());
$('#closeHowButton').addEventListener('click', () => showHowPanel(false));
$('#previousStepButton').addEventListener('click', () => updateGuide(guideStep - 1));
$('#nextStepButton').addEventListener('click', () => updateGuide(guideStep + 1));
$('#narrateStepButton').addEventListener('click', speakGuideStep);
$('#createObjectButton').addEventListener('click', openProjectDialog);
$('#closeProjectButton').addEventListener('click', closeProjectDialog);
$('#closeProjectScrim').addEventListener('click', closeProjectDialog);
$('#refreshGeneratorStatus').addEventListener('click', checkGenerationEngines);
$('#chooseModelButton').addEventListener('click', () => { closeProjectDialog(); $('#modelFileInput').click(); });
$('#emptyImportButton').addEventListener('click', () => $('#modelFileInput').click());
$('#emptyCreateButton').addEventListener('click', openProjectDialog);
$('#generateObjectButton').addEventListener('click', () => createAssemblyFromForm());
$('#imageShapeButton').addEventListener('click', createObjectFromForm);
$('#exportStepButton').addEventListener('click', exportStep);
$('#anotherModelButton').addEventListener('click', tryAnotherModel);
modelMarks = installMarks({
  info: () => projectInfo, wrong: wrongObject, toast: showToast,
  renamed(part) { const group = geometryById.get(part.id); if (group) { group.name = part.name; if (group.userData.voirManifest) Object.assign(group.userData.voirManifest, { name: part.name, role: part.description }); } setMotion(false); upgrades.modelChanged(true); updatePartPanel(part); renderPartsDrawer(); },
});
const modelChooser = installChooser({ input: $('#projectNameInput'), panel: $('#liveBuildPanel'), submit: () => createAssemblyFromForm() });
$('#schematicButton').addEventListener('click', () => createAssemblyFromForm('schematic'));
$('#stopBuildButton').addEventListener('click', () => {
  if (assemblyJobId) fetch(`/api/assembly/${assemblyJobId}/cancel`, { method: 'POST' }).catch(() => showToast('The build could not be stopped. Check that FORM is running.', true));
});
$('#localFallbackButton').addEventListener('click', buildLocalFallbackFromForm);
$('#generateReferenceImageButton').addEventListener('click', generateReferenceImage);
$('#removeReferenceImageButton').addEventListener('click', removeReferenceImage);
document.querySelectorAll('.prompt-examples [data-prompt]').forEach((button) => {
  button.addEventListener('click', () => {
    $('#projectNameInput').value = button.textContent.trim();
    $('#projectBriefInput').value = button.dataset.prompt;
    invalidateReviewedPlan();
    $('#projectBriefInput').focus();
  });
});
$('#projectNameInput').addEventListener('input', invalidateReviewedPlan);
$('#projectBriefInput').addEventListener('input', invalidateReviewedPlan);
$('#projectBriefInput').addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') createAssemblyFromForm();
});
$('#projectNameInput').addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') createAssemblyFromForm();
});
$('#referenceFilesInput').addEventListener('change', (event) => {
  invalidateReviewedPlan();
  const files = [...(event.target.files || [])];
  referenceFiles = files.slice(0, 6);
  generatedReferenceImage = null;
  generatedReferenceSource = null;
  if (referenceFiles.length) {
    const first = referenceFiles[0];
    const suffix = referenceFiles.length === 1 ? first.name : `${referenceFiles.length} photos selected · Hunyuan3D uses the first`;
    showReferenceImage(URL.createObjectURL(first), suffix);
    $('#referenceStatus').textContent = files.length > 6
      ? 'Using the first 6 photos for research. Hunyuan3D builds the shape from the first image only.'
      : 'Photos are selected locally for research. Hunyuan3D builds the shape from the first image only.';
    if (files.length > 6) showToast('Maximum 6 reference photos · using first 6', true);
  }
});
$('#resetButton').addEventListener('click', resetExperience);
$('#importModelButton').addEventListener('click', () => $('#modelFileInput').click());
$('#modelFileInput').addEventListener('change', (event) => {
  const files = [...(event.target.files || [])];
  if (upgrades?.openFiles(files)) { event.target.value = ''; return; }
  const modelFile = files.find((file) => file.name.toLowerCase().endsWith('.glb'));
  const manifestFiles = files.filter((file) => file.name.toLowerCase().endsWith('.json'));
  if (manifestFiles.length > 1) showToast('Choose one GLB and one companion manifest.', true);
  else if (!modelFile && manifestFiles.length) showToast('Select the GLB model together with its JSON manifest.', true);
  else if (modelFile) {
    (async () => {
      try {
        let manifest = null;
        if (manifestFiles.length) {
          if (manifestFiles[0].size > 10 * 1024 * 1024) throw new Error('Choose a JSON manifest smaller than 10 MB.');
          manifest = validateSourceManifest(JSON.parse(await manifestFiles[0].text()));
        }
        await importModel(modelFile, null, manifest);
      } catch (error) {
        showToast(error.message || 'Could not read the source manifest.', true);
      }
    })();
  } else if (files.length) showToast('Choose a GLB model, and optionally its FORM JSON manifest.', true);
  event.target.value = '';
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('#moreControls').classList.contains('hidden')) {
    $('#moreControls').classList.add('hidden');
    $('#moreControlsButton').setAttribute('aria-expanded', 'false');
    return;
  }
  if (event.key === 'Escape' && !$('#projectOverlay').classList.contains('hidden')) {
    if (!$('#projectOverlay').classList.contains('is-building')) closeProjectDialog();
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && upgrades?.learning()) { upgrades.closeLesson(); return; }
  if (event.key === 'Escape' && partDetailMode) { closePartView(); return; }
  if (event.key === 'Escape' && !$('#howPanel').classList.contains('hidden')) { showHowPanel(false); return; }
  if (!$('#projectOverlay').classList.contains('hidden')) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLButtonElement) return;
  if (event.key.toLowerCase() === 'f') { toggleFullscreen(); return; }
  if (event.key.toLowerCase() === 'g') $('#gestureButton').click();
  if (event.key.toLowerCase() === 'v') voiceModeActive ? stopVoiceMode() : startVoiceMode();
  if (event.key.toLowerCase() === 'e') setExploded(!exploded);
  if (event.key.toLowerCase() === 'h') setHologram();
  if (event.key.toLowerCase() === 'm') toggleSound();
  if (event.key.toLowerCase() === 'x') setXray();
  if (event.key.toLowerCase() === 'l' && !projectAwaitingModel) $('#learnButton').click();
  if (event.key.toLowerCase() === 'r') recenterView();
  if (event.key === 'Escape') {
    if (handTracking) stopHandTracking(true);
  }
  if (event.key === 'Enter' && !event.repeat) setMotion(!engineMotion);
  if (event.code === 'Space') { event.preventDefault(); resetExperience(); }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (handTracking) stopHandTracking(false);
  if (voiceModeActive) stopVoiceMode();
  if (engineMotion) setMotion(false);
  if (window.speechSynthesis) window.speechSynthesis.cancel();
});

upgrades = installUpgrades({
  scene, camera, renderer, controls, modelRoot,
  openPart: (id) => openPartView(id),
  busy: () => partDetailMode || projectAwaitingModel || hologramMix > 0.3 || pepperGhostEnabled || !$('#projectOverlay').classList.contains('hidden'),
  apart: () => explosionAmount, inPart: () => partDetailMode,
  talking: () => !!(voiceAudio && !voiceAudio.paused) || !!(window.speechSynthesis?.speaking && !window.speechSynthesis.paused),
  /** Pause or carry on. Returns true when the voice is now paused. */
  pauseSpeaking() {
    if (voiceAudio) { if (voiceAudio.paused) { voiceAudio.play().catch(() => {}); return false; } voiceAudio.pause(); return true; }
    const speech = window.speechSynthesis;
    if (!speech?.speaking) return false;
    if (speech.paused) { speech.resume(); return false; }
    speech.pause();
    return true;
  },
  setVoicePace(value) { voicePace = value; if (voiceAudio) voiceAudio.playbackRate = value; },
  components, geometryById, artistMoves, restArtistClips, info: () => projectInfo, selected: () => selectedId, xray: () => xrayEnabled,
  moving: () => engineMotion, setMotion, explode: setExploded, closePart: closePartView, closeGuide: () => showHowPanel(false),
  guideSteps: guideStepsForCurrentModel, guideIndex: () => guideStep, showStep: updateGuide,
  speak: speakVoice, stopSpeaking: stopVoicePlayback, toast: showToast, status: updateStatus,
  importModel, manifest: createObjectManifest, modelBlob: makeSavedModelBlob, download: downloadBlob, fileName: exportFilename,
  /** A copy of the model without display effects, and its real size when that is known. */
  cleanClone() {
    const resume = upgrades?.pause();
    const root = modelRoot.clone(true);
    resume?.();
    const effects = [];
    root.traverse((object) => {
      if (object.userData.isHologramPoint || object.userData.isHologramShell) effects.push(object);
      else object.visible = true;
    });
    for (const object of effects) object.parent?.remove(object);
    return root;
  },
  realScale(root) { restoreRealScale(root); return !!(projectInfo?.assembly && projectInfo.modelScale); },
});

doubts = installDoubts({
  stage: experience, components, info: () => projectInfo, speak: speakVoice, pauseLesson: stopVoicePlayback,
  selectedPart: () => (partDetailMode ? selectedPart() : null),
  step: () => ($('#howPanel').classList.contains('hidden') ? null : upgrades.guideSteps()?.[guideStep] || null),
  point(ids) { upgrades.teacher.look.emphasise(ids); if (ids.length && !partDetailMode) upgrades.teacher.fly(ids); },
  remember: (object, question, check, why) => upgrades.progress.doubt(object, question, check, why),
  answered: (object, question, right) => upgrades.progress.answer(object, question, 'doubt', right),
});

soundBoard = installSounds({
  stage: experience, scene, camera, components, geometryById, info: () => projectInfo, made: soundProfileForObject,
  silent: () => soundProfileForObject().key === 'silent',
  isOn: () => soundEnabled, busy: () => projectAwaitingModel || pepperGhostEnabled, guiding: () => !$('#howPanel').classList.contains('hidden'),
  emphasise: (ids) => upgrades.teacher.look.emphasise(ids),
  playRecording, stop: () => setSoundEnabled(false),
  playMade() { clearObjectAudio(); setSoundEnabled(true); },
  async find(name) {
    try {
      const response = await fetch(`/api/recording?name=${encodeURIComponent(name.slice(0, 90))}`), data = await response.json();
      return response.ok ? { found: data.recordings, busy: '' } : { found: [], busy: data.detail };
    } catch { return { found: [], busy: 'FORM could not look for a recording. Check the internet connection.' }; }
  },
  /** Give the waves something to listen to, once the sound exists. */
  hook(listen) {
    if (objectSound && audioContext) return listen(objectSound.master, audioContext);
    if (!objectAudio?.crossOrigin) return;
    const context = objectAudioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === 'suspended') context.resume().catch(() => {});
    const node = objectAudio.formNode ||= context.createMediaElementSource(objectAudio);
    node.connect(context.destination);
    listen(node, context);
  },
});

projectInfo = null;
projectAnalysis = null;
modelRoot.name = 'Object workspace';
selectedId = '';
$('#sceneTitle').innerHTML = 'OBJECT <span>STUDIO</span>';
$('#sceneTitle').dataset.imported = '';
$('#sceneType').textContent = 'NEW WORKSPACE';
$('#sceneSubtitle').textContent = 'Start with something you want to understand';
setModelReady(false);
$('#handPreferenceButton').textContent = `Speed hand: ${speedHandPreference.toLowerCase()}`;
setLandmarksVisible(gestureLandmarksEnabled);
syncSoundButton();
updateStatus('Workspace ready', 'Describe an object to begin');
renderSavedModelLibrary();
