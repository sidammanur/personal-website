/** Shows the models, from Blender or made of blocks. Draws one frame each time it's asked, and nothing in between. */
import * as three from '../vendor/three.js';
import { createBlocks } from './blocks.js';
import { hasRoom, marginsFor } from './labels.js';

/** The bundle has no types. */
const {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, GLTFLoader, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, NeutralToneMapping,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} = /** @type {any} */ (three);

const BACKGROUND = new Color('#2a3027');
const GOLD = new Color('#e2bd72');
/** How much of the background's color a part takes on when another one is picked out. */
const MOONLIGHT = new Color('#b4c6ea');
const DIMMED = 0.72;
/** The view looks down from 30 degrees above the horizon. */
const DEPTH_TO_SCREEN = 0.5;
const HEIGHT_TO_SCREEN = Math.sqrt(3) / 2;
const FAR = 200;
/** Where a vertex is, for a mesh of its own or one copy out of many. */
const PLACED = '\n#ifdef USE_INSTANCING\n vec4 placed = instanceMatrix * vec4(position, 1.0);\n#else\n vec4 placed = vec4(position, 1.0);\n#endif\n';
const SHADOW_SIZE = 256;
const SHADOW_DARKNESS = 0.62;
/** The part map is this much coarser than the page, and each part is drawn a little larger in it. */
const CELL = 3;
const GROW = 2;
/** Stands for every part at once, where one mesh holds them all. */
const BLOCKS = -2;

/** Evenly spread directions. The furthest vertices along these stand in for a whole part when it's measured. */
const DIRECTIONS = Array.from({ length: 90 }, (_, i) => {
  const up = 1 - (2 * (i + 0.5)) / 90;
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  const across = Math.sqrt(1 - up * up);
  return new Vector3(across * Math.cos(angle), up, across * Math.sin(angle));
});

/** The furthest vertices of one shape. Copies of it are never turned, so they share these. @param {any} geometry @returns {any[]} */
function extremes(geometry) {
  if (!geometry.userData.extremes) {
    const position = geometry.attributes.position;
    const point = new Vector3();
    const best = DIRECTIONS.map(() => ({ reach: -Infinity, at: 0 }));
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      DIRECTIONS.forEach((direction, d) => {
        const reach = point.dot(direction);
        if (reach > best[d].reach) best[d] = { reach, at: i };
      });
    }
    geometry.userData.extremes = [...new Set(best.map(({ at }) => at))].map((i) => new Vector3().fromBufferAttribute(position, i));
  }
  return geometry.userData.extremes;
}

/** The same for a whole part, without the part's own position, which the slider changes. @param {any} thing @returns {any[]} */
function outermost(thing) {
  const best = DIRECTIONS.map(() => ({ reach: -Infinity, at: new Vector3() }));
  thing.updateWorldMatrix(true, true);
  const toThing = thing.matrixWorld.clone().invert();
  thing.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const place = toThing.clone().multiply(mesh.matrixWorld);
    for (const corner of extremes(mesh.geometry)) {
      const point = corner.clone().applyMatrix4(place);
      DIRECTIONS.forEach((direction, d) => {
        const reach = point.dot(direction);
        if (reach > best[d].reach) best[d] = { reach, at: point };
      });
    }
  });
  return [...new Set(best.map(({ at }) => at))].map((at) => at.clone().multiply(thing.scale));
}

/** A part made of repeated pieces, like 67 switches, becomes one mesh for each kind of piece. @param {any} thing */
function gatherCopies(thing) {
  /** @type {Map<string, any[]>} */
  const kinds = new Map();
  thing.updateWorldMatrix(true, true);
  thing.traverse((mesh) => {
    if (mesh.isMesh && mesh !== thing) kinds.set(mesh.geometry.uuid, [...(kinds.get(mesh.geometry.uuid) ?? []), mesh]);
  });
  if (![...kinds.values()].some((copies) => copies.length > 1)) return;
  const toThing = thing.matrixWorld.clone().invert();
  const gathered = [...kinds.values()].map((copies) => {
    const mesh = new InstancedMesh(copies[0].geometry, copies[0].material, copies.length);
    copies.forEach((copy, i) => mesh.setMatrixAt(i, toThing.clone().multiply(copy.matrixWorld)));
    return mesh;
  });
  thing.clear();
  thing.add(...gathered);
}

/** A room of soft panels. It's only ever seen as reflections. */
function studio() {
  const room = new Scene();
  const panel = (brightness, width, height, position) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color: new Color(brightness, brightness * 0.97, brightness * 0.92), side: 2 }));
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  room.add(new Mesh(new SphereGeometry(20, 24, 12), new MeshBasicMaterial({ color: new Color(0.34, 0.33, 0.32), side: 1 })));
  panel(9, 8, 6, [-6, 11, 5]);
  panel(2.4, 5, 12, [13, 4, 3]);
  panel(3.2, 14, 3, [0, 7, -12]);
  return room;
}

const SCREEN = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** A soft shadow on the ground: the model from below, fainter the higher it is, then blurred both ways. */
function createGroundShadow(renderer) {
  const targets = [0, 1].map(() => new WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const silhouette = new ShaderMaterial({
    side: 2,
    uniforms: { ceiling: { value: 1 } },
    vertexShader: `uniform float ceiling; varying float up; void main() { ${PLACED} vec4 p = modelMatrix * placed; up = p.y / ceiling; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: 'varying float up; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(1.0 - up, 0.0, 1.0)); }',
  });
  const blur = new ShaderMaterial({
    depthTest: false,
    uniforms: { picture: { value: null }, step: { value: new Vector2() } },
    vertexShader: SCREEN,
    fragmentShader: `uniform sampler2D picture; uniform vec2 step; varying vec2 at;
      void main() { float sum = 0.0; float all = 0.0;
        for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 24.0); sum += w * texture2D(picture, at + step * float(i)).a; all += w; }
        gl_FragColor = vec4(0.0, 0.0, 0.0, sum / all); }`,
  });
  const screen = new Scene();
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  triangle.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new Mesh(triangle, blur);
  quad.frustumCulled = false;
  screen.add(quad);

  const ground = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { picture: { value: targets[0].texture } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // The picture was taken from below, so it's flipped.
    fragmentShader: `uniform sampler2D picture; varying vec2 at; void main() { gl_FragColor = vec4(0.02, 0.02, 0.02, texture2D(picture, vec2(at.x, 1.0 - at.y)).a * ${SHADOW_DARKNESS}); }`,
  }));
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -1;

  return {
    ground,
    /** @param {any} scene @param {number} half how far the shadow can spread @param {number} ceiling nothing above this casts any */
    update(scene, half, ceiling) {
      Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 0, far: FAR });
      // Where two parts overlap the lower one has to win, so look up from below the ground.
      camera.position.set(0, -1, 0);
      camera.rotation.set(Math.PI / 2, 0, 0);
      camera.updateProjectionMatrix();
      ground.scale.set(half * 2, half * 2, 1);
      silhouette.uniforms.ceiling.value = ceiling;
      ground.visible = false;
      scene.overrideMaterial = silhouette;
      renderer.shadowMap.enabled = false;
      renderer.setRenderTarget(targets[0]);
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      renderer.shadowMap.enabled = true;
      for (const [from, to, x, y] of [[0, 1, 1.6, 0], [1, 0, 0, 1.6]]) {
        blur.uniforms.picture.value = targets[from].texture;
        blur.uniforms.step.value.set(x / SHADOW_SIZE, y / SHADOW_SIZE);
        renderer.setRenderTarget(targets[to]);
        renderer.render(screen, camera);
      }
      renderer.setRenderTarget(null);
      ground.visible = true;
    },
  };
}

/** Draws each part in its own flat color, so the labels can be kept off the other parts. */
function createPartMap(renderer) {
  const target = new WebGLRenderTarget(1, 1);
  const grow = { value: new Vector2() };
  /** One for each part, and one for blocks, which carry their part's number themselves. @type {Map<number, any>} */
  const materials = new Map();
  const materialFor = (part) => {
    if (!materials.has(part)) {
      materials.set(part, new ShaderMaterial({
        side: 2,
        defines: part === BLOCKS ? { BLOCKS: 1 } : {},
        uniforms: { part: { value: (part + 1) / 255 }, grow },
        vertexShader: `uniform vec2 grow; uniform float part; varying float shade;
#ifdef BLOCKS
 attribute float blockPart;
#endif
        void main() { ${PLACED} gl_Position = projectionMatrix * modelViewMatrix * placed; shade = part;
#ifdef BLOCKS
 shade = (blockPart + 1.0) / 255.0;
#endif
         
          vec2 out_ = (projectionMatrix * modelViewMatrix * vec4(normal, 0.0)).xy; gl_Position.xy += length(out_) > 0.0 ? normalize(out_) * grow : vec2(0.0); }`,
        fragmentShader: 'varying float shade; void main() { gl_FragColor = vec4(shade, 0.0, 0.0, 1.0); }',
      }));
    }
    return materials.get(part);
  };
  /** @param {any} scene @param {any} camera @param {any[]} pieces @param {number} width @param {number} height @returns {PartMap} */
  return function read(scene, camera, pieces, width, height) {
    const columns = Math.ceil(width / CELL);
    const rows = Math.ceil(height / CELL);
    target.setSize(columns, rows);
    grow.value.set((2 * GROW) / width, (2 * GROW) / height);
    const meshes = pieces.flatMap((piece) => piece.meshes.map((mesh) => ({ mesh, part: piece.part, material: mesh.material })));
    for (const { mesh, part } of meshes) mesh.material = materialFor(part);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(columns * rows * 4);
    renderer.readRenderTargetPixels(target, 0, 0, columns, rows, pixels);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = true;
    for (const { mesh, material } of meshes) mesh.material = material;
    // The picture comes back upside down.
    const cells = new Uint8Array(columns * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) cells[(rows - 1 - y) * columns + x] = pixels[(y * columns + x) * 4];
    return { cells, columns, rows, size: CELL };
  };
}

/** @param {HTMLCanvasElement} canvas @param {() => void} onRestored called if the browser takes the graphics away and gives them back */
export function createScene(canvas, onRestored) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, FAR);
  camera.position.set(0, FAR / 2 * DEPTH_TO_SCREEN, FAR / 2 * HEIGHT_TO_SCREEN);
  camera.lookAt(0, 0, 0);
  scene.add(camera);
  /** @type {any} */
  let reflections;
  const light = () => {
    reflections?.dispose();
    const generator = new PMREMGenerator(renderer);
    reflections = generator.fromScene(studio(), 0.03);
    generator.dispose();
    scene.environment = reflections.texture;
  };
  light();
  canvas.addEventListener('webglcontextrestored', () => { light(); onRestored(); });
  scene.environmentIntensity = 0.8;
  const sky = new HemisphereLight('#fff6e8', '#6b6f60', 0.8);
  scene.add(sky);
  const sun = new DirectionalLight('#fff3e0', 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  /** At night the light is lower and bluer. @param {number} night from 0 to 1 */
  const dusk = (night) => {
    sun.color.set('#fff3e0').lerp(MOONLIGHT, night);
    sun.intensity = 1.7 - night * 0.7;
    sky.intensity = 0.8 - night * 0.35;
    scene.environmentIntensity = 0.8 - night * 0.3;
  };
  /** Turning happens here. The light and the camera stay still. */
  const turntable = new Group();
  scene.add(turntable);
  const shadow = createGroundShadow(renderer);
  scene.add(shadow.ground);
  const readPartMap = createPartMap(renderer);

  const loader = new GLTFLoader();
  /** @type {Map<string, Promise<any>>} */
  const waiting = new Map();
  /** @type {Map<string, any>} */
  const loaded = new Map();
  const blocks = createBlocks();
  let shown = '';
  /** What the names were last placed around, and the view it was made from. @type {{ key: string, map: PartMap | null }} */
  let mapped = { key: '', map: null };
  /** @type {{ left: number, top: number, scale: number, yaw: number }} */
  let view = { left: 0, top: 0, scale: 1, yaw: 0 };
  const raycaster = new Raycaster();

  /** @param {any} gltf @param {Model} model */
  function prepare(gltf, model) {
    const root = gltf.scene;
    const pieces = root.children.map((thing) => {
      const { part, apart, during, press = [0, 0] } = thing.userData;
      const outer = outermost(thing);
      gatherCopies(thing);
      const meshes = [];
      thing.traverse((mesh) => {
        if (!mesh.isMesh) return;
        // Each part gets its own materials, so it can be dimmed alone.
        mesh.material = mesh.material.clone();
        mesh.userData = { color: mesh.material.color.clone(), metalness: mesh.material.metalness, part: model.parts.indexOf(part) };
        mesh.castShadow = mesh.receiveShadow = true;
        meshes.push(mesh);
      });
      // Blender's z points up. Here y does.
      const travel = new Vector3(apart[0], apart[2], -apart[1]);
      return { thing, meshes, part: model.parts.indexOf(part), home: thing.position.clone(), scale: thing.scale.x, travel, during, press, outer };
    });
    const place = (piece, amount) => {
      const [from, to] = piece.during;
      return piece.home.clone().addScaledVector(piece.travel, Math.max(0, Math.min(1, (amount - from) / (to - from))));
    };
    return { root, pieces, place };
  }

  /** Where some points are on screen before scaling: right, down and up from the model's middle. @param {any[]} points @param {number} yaw */
  function flatten(points, yaw) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return points.map(({ x, y, z }) => [x * cos - z * sin, (x * sin + z * cos) * DEPTH_TO_SCREEN - y * HEIGHT_TO_SCREEN]);
  }
  const boundsOf = (points) => {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };

  /** Where a point is on the canvas, as last drawn. @param {any} at @returns {XY} */
  const onScreen = (at) => {
    const [[right, down]] = flatten([at], view.yaw);
    return [view.left + right * view.scale, view.top + down * view.scale];
  };

  /** The outermost points of a model from Blender. */
  const outerPoints = (model, amount) => model.pieces.flatMap((piece) => piece.outer.map((point) => point.clone().add(model.place(piece, amount))));

  /** Move and tint the parts of a model from Blender. `pressed` is how far something springy is pushed in, from 0 to 1. */
  function arrange(model, { apart, highlighted, pressed }) {
    for (const piece of model.pieces) {
      const [shift, squeeze] = piece.press;
      piece.thing.position.copy(model.place(piece, apart));
      piece.thing.position.x += shift * pressed;
      piece.thing.scale.x = piece.scale * (1 - squeeze * pressed);
      const dimmed = highlighted >= 0 && highlighted !== piece.part;
      for (const { material, userData } of piece.meshes) {
        material.color.copy(userData.color).lerp(BACKGROUND, dimmed ? DIMMED : 0);
        material.metalness = dimmed ? 0 : userData.metalness;
        material.emissive.copy(GOLD).multiplyScalar(highlighted === piece.part ? 0.14 : 0);
      }
    }
  }

  return {
    /** @param {Model} model @returns {Promise<void>} */
    async load(model) {
      const { file } = model;
      if (!file) return;
      if (!waiting.has(file)) waiting.set(file, loader.loadAsync(file).then((gltf) => loaded.set(file, prepare(gltf, model))));
      try {
        await waiting.get(file);
      } catch (error) {
        waiting.delete(file); // so choosing it again tries again
        throw error;
      }
    },
    clear() { renderer.clear(); },
    /**
     * @param {{ model: Model, yaw: number, apart: number, highlighted: number, pressed: number, lightLevel: number, still: boolean, now: number, width: number, height: number }} options
     * `still` stops everything that moves by itself
     * @returns {{ map: PartMap | null, lights: XY[], moving: boolean }} which part is seen where, if names fit; where the shy lights are; and whether to draw again
     */
    draw({ model: settings, yaw, apart, highlighted, pressed, lightLevel, still, now, width, height }) {
      const model = settings.file ? loaded.get(settings.file) : null;
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(width, height, false);
      if (settings.file && !model) { renderer.clear(); return { map: null, lights: [], moving: false }; }
      const name = settings.file ?? 'blocks';
      if (shown !== name) {
        turntable.clear();
        turntable.add(model ? model.root : blocks.root);
        // The blocks only fly between versions, not in from another tab.
        if (!model) blocks.show(settings, now, true);
        shown = name;
      }
      if (model) arrange(model, { apart, highlighted, pressed });
      else {
        blocks.show(settings, now, still);
        blocks.update({ apart, highlighted, lightLevel, now, still });
      }
      // Sized for the opening angle, and smaller only where a turn would push it out of the frame.
      const fit = (points, angle, margin) => Math.min(...[settings.yaw, angle].map((from) => {
        const { left, right, top, bottom } = boundsOf(flatten(points, from));
        return Math.min((width - margin * 2 - 24) / (right - left), (height - 44) / (bottom - top));
      }));
      const frame = (points, angle, scale) => {
        const { left, right, top, bottom } = boundsOf(flatten(points, angle));
        return { scale, x: (left + right) / 2, y: (top + bottom) / 2, reach: Math.max(...points.map(({ x, z }) => Math.hypot(x, z))), tall: Math.max(...points.map(({ y }) => y)) };
      };
      const margin = marginsFor(width);
      const { scale, x, y, reach, tall, night, opening } = model
        ? { ...frame(outerPoints(model, apart), yaw, fit(outerPoints(model, 1), yaw, margin)), night: 0, opening: settings.yaw }
        // Blocks always fill the stage. Until the names come in, that includes the space kept for them.
        : blocks.blend((points, { night: dark, yaw: opens }) => ({ ...frame(points, yaw, fit(points, yaw, margin * Math.min(1, apart * 3))), night: Number(Boolean(dark)), opening: opens }), apart, now);
      // Each version opens at its own angle, so turn from one to the other along with the blocks.
      const facing = yaw - settings.yaw + opening;
      turntable.rotation.y = -facing;
      dusk(night);
      const originX = width / 2 - scale * x;
      const originY = height / 2 - scale * y;
      Object.assign(camera, { left: -originX / scale, right: (width - originX) / scale, top: originY / scale, bottom: (originY - height) / scale });
      camera.updateProjectionMatrix();
      view = { left: originX, top: originY, scale, yaw: facing };

      sun.position.set(-0.42, 0.86, 0.34).multiplyScalar(60).add(sun.target.position.set(0, tall / 2, 0));
      const radius = Math.hypot(reach, tall / 2);
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 60 - radius, far: 60 + radius });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.normalBias = radius / 400;
      sun.shadow.bias = -0.0005;
      shadow.update(scene, reach * 1.35, reach);
      renderer.render(scene, camera);

      const rebuilding = !model && blocks.moving(now);
      const moving = rebuilding || (!model && (blocks.busy() || (blocks.alive() && !still)));
      const lights = model ? [] : blocks.lights().map((at) => onScreen(at));
      // Names wait until the blocks have landed.
      if (!hasRoom(width) || rebuilding) return { map: null, lights, moving };
      // While only the figures move, the names stay where they are.
      const key = [settings.still, yaw, apart, width, height].join();
      if (key !== mapped.key) {
        shadow.ground.visible = false;
        mapped = { key, map: readPartMap(scene, camera, model ? model.pieces : blocks.pieces(BLOCKS), width, height) };
        shadow.ground.visible = true;
      }
      return { map: mapped.map, lights, moving };
    },
    /** Which fighter is at a spot on the canvas, or -1. They're small on a phone, so near is enough. @param {number} x @param {number} y */
    fighterAt(x, y) {
      const near = blocks.fighters().map((at, i) => {
        const [atX, atY] = onScreen(at);
        return { i, far: Math.hypot(x - atX, (y - atY) * 0.7) };
      }).filter(({ far }) => far < Math.max(24, view.scale * 0.8)).sort((a, b) => a.far - b.far);
      return near[0]?.i ?? -1;
    },
    /** @param {number} by @param {number} now @param {number} apart */
    strike: (by, now, apart) => blocks.strike(by, now, apart),
    /** Something is happening at a spot on the canvas. Null means it's over. @param {XY | null} spot @param {number} now @param {boolean} tapped @returns {boolean} whether anything here cares */
    notice(spot, now, tapped) {
      const height = blocks.ground();
      if (shown !== 'blocks' || height === null) return false;
      if (!spot) { blocks.notice(null, now, tapped); return true; }
      const right = (spot[0] - view.left) / view.scale;
      const depth = ((spot[1] - view.top) / view.scale + height * HEIGHT_TO_SCREEN) / DEPTH_TO_SCREEN;
      const [cos, sin] = [Math.cos(view.yaw), Math.sin(view.yaw)];
      blocks.notice({ x: right * cos + depth * sin, z: depth * cos - right * sin }, now, tapped);
      return true;
    },
    /** The part at a spot on the canvas, or -1. @param {number} x @param {number} y */
    pick(x, y) {
      const at = new Vector2(
        ((x - view.left) / view.scale - camera.left) / (camera.right - camera.left) * 2 - 1,
        ((view.top - y) / view.scale - camera.bottom) / (camera.top - camera.bottom) * 2 - 1,
      );
      raycaster.setFromCamera(at, camera);
      const hit = raycaster.intersectObject(turntable, true)[0];
      return hit?.object.userData.part ?? (hit ? blocks.partOf(hit) : -1);
    },
  };
}
