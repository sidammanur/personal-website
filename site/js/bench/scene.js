/** Shows the models made in Blender. Draws one frame each time it's asked, and nothing in between. */
import * as three from '../vendor/three.js';
import { hasRoom, marginsFor } from './labels.js';

/** The bundle has no types. */
const {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, GLTFLoader, Group, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} = /** @type {any} */ (three);

const BACKGROUND = new Color('#2a3027');
const GOLD = new Color('#e2bd72');
/** How much of the background's color a part takes on when another one is picked out. */
const DIMMED = 0.72;
/** The view looks down from 30 degrees above the horizon, like the drawn models. */
const DEPTH_TO_SCREEN = 0.5;
const HEIGHT_TO_SCREEN = Math.sqrt(3) / 2;
const FAR = 200;
const SHADOW_SIZE = 256;
const SHADOW_DARKNESS = 0.62;
/** The part map is this much coarser than the page, and each part is drawn a little larger in it. */
const CELL = 3;
const GROW = 2;

/** Evenly spread directions. The furthest vertices along these stand in for a whole part when it's measured. */
const DIRECTIONS = Array.from({ length: 90 }, (_, i) => {
  const up = 1 - (2 * (i + 0.5)) / 90;
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  const across = Math.sqrt(1 - up * up);
  return new Vector3(across * Math.cos(angle), up, across * Math.sin(angle));
});

/** @param {any} thing @returns {any[]} */
function outermost(thing) {
  const point = new Vector3();
  const best = DIRECTIONS.map(() => ({ reach: -Infinity, at: new Vector3() }));
  thing.updateWorldMatrix(true, true);
  const toThing = thing.matrixWorld.clone().invert();
  thing.traverse((mesh) => {
    const position = mesh.geometry?.attributes.position;
    if (!position) return;
    const place = toThing.clone().multiply(mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(place);
      DIRECTIONS.forEach((direction, d) => {
        const reach = point.dot(direction);
        if (reach > best[d].reach) { best[d].reach = reach; best[d].at.copy(point); }
      });
    }
  });
  // Back into the model's space, but without the part's own position, which the slider changes.
  return [...new Map(best.map(({ at }) => [at.toArray().join(), at])).values()].map((at) => at.clone().multiply(thing.scale));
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
    vertexShader: 'uniform float ceiling; varying float up; void main() { vec4 p = modelMatrix * vec4(position, 1.0); up = p.y / ceiling; gl_Position = projectionMatrix * viewMatrix * p; }',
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
  /** @type {Map<number, any>} */
  const materials = new Map();
  const materialFor = (part) => {
    if (!materials.has(part)) {
      materials.set(part, new ShaderMaterial({
        side: 2,
        uniforms: { part: { value: (part + 1) / 255 }, grow },
        vertexShader: `uniform vec2 grow; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec2 out_ = (projectionMatrix * modelViewMatrix * vec4(normal, 0.0)).xy; gl_Position.xy += length(out_) > 0.0 ? normalize(out_) * grow : vec2(0.0); }`,
        fragmentShader: 'uniform float part; void main() { gl_FragColor = vec4(part, 0.0, 0.0, 1.0); }',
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
  canvas.addEventListener('webglcontextrestored', onRestored);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, FAR);
  camera.position.set(0, FAR / 2 * DEPTH_TO_SCREEN, FAR / 2 * HEIGHT_TO_SCREEN);
  camera.lookAt(0, 0, 0);
  scene.add(camera);
  const environment = new PMREMGenerator(renderer);
  scene.environment = environment.fromScene(studio(), 0.03).texture;
  scene.environmentIntensity = 0.8;
  scene.add(new HemisphereLight('#fff6e8', '#6b6f60', 0.8));
  const sun = new DirectionalLight('#fff3e0', 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  scene.add(sun, sun.target);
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
  let shown = '';
  /** @type {{ left: number, top: number, scale: number }} */
  let view = { left: 0, top: 0, scale: 1 };
  const raycaster = new Raycaster();

  /** @param {any} gltf @param {Model} model */
  function prepare(gltf, model) {
    const root = gltf.scene;
    const pieces = root.children.map((thing) => {
      const { part, apart, during } = thing.userData;
      const meshes = [];
      thing.traverse((mesh) => {
        if (!mesh.isMesh) return;
        // Each part gets its own materials, so it can be dimmed alone.
        mesh.material = mesh.material.clone();
        mesh.userData = { color: mesh.material.color.clone(), metalness: mesh.material.metalness, part: model.parts.findIndex(({ name }) => name === part) };
        mesh.castShadow = mesh.receiveShadow = true;
        meshes.push(mesh);
      });
      // Blender's z points up. Here y does.
      const travel = new Vector3(apart[0], apart[2], -apart[1]);
      return { thing, meshes, part: model.parts.findIndex(({ name }) => name === part), home: thing.position.clone(), travel, during, outer: outermost(thing) };
    });
    const place = (piece, amount) => {
      const [from, to] = piece.during;
      return piece.home.clone().addScaledVector(piece.travel, Math.max(0, Math.min(1, (amount - from) / (to - from))));
    };
    return { root, pieces, place };
  }

  /** Where everything is on screen before scaling: right, down and up from the model's middle. */
  function measure(model, yaw, amount) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return model.pieces.map((piece) => {
      const at = model.place(piece, amount);
      return piece.outer.map((point) => {
        const x = point.x + at.x;
        const z = point.z + at.z;
        return [x * cos - z * sin, (x * sin + z * cos) * DEPTH_TO_SCREEN - (point.y + at.y) * HEIGHT_TO_SCREEN];
      });
    });
  }
  const boundsOf = (points) => {
    const xs = points.flat().map((p) => p[0]);
    const ys = points.flat().map((p) => p[1]);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };

  return {
    /** @param {Model} model @returns {Promise<void>} */
    async load(model) {
      const { file = '' } = model;
      if (!waiting.has(file)) waiting.set(file, loader.loadAsync(file).then((gltf) => loaded.set(file, prepare(gltf, model))));
      try {
        await waiting.get(file);
      } catch (error) {
        waiting.delete(file); // so choosing it again tries again
        throw error;
      }
    },
    /**
     * @param {{ model: Model, yaw: number, apart: number, highlighted: number, width: number, height: number }} options
     * @returns {PartMap | null} which part is seen where, or null while the model is still loading or names don't fit
     */
    draw({ model: settings, yaw, apart, highlighted, width, height }) {
      const model = loaded.get(settings.file ?? '');
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      if (!model) { renderer.clear(); return null; }
      if (shown !== settings.file) {
        turntable.clear();
        turntable.add(model.root);
        shown = settings.file ?? '';
      }
      for (const piece of model.pieces) {
        piece.thing.position.copy(model.place(piece, apart));
        const dimmed = highlighted >= 0 && highlighted !== piece.part;
        for (const { material, userData } of piece.meshes) {
          material.color.copy(userData.color).lerp(BACKGROUND, dimmed ? DIMMED : 0);
          material.metalness = dimmed ? 0 : userData.metalness;
          material.emissive.copy(GOLD).multiplyScalar(highlighted === piece.part ? 0.14 : 0);
        }
      }
      turntable.rotation.y = -yaw;

      // Sized for the opening angle, and smaller only where a turn would push it out of the frame.
      const labels = marginsFor(settings, width);
      const fit = [settings.yaw, yaw].map((angle) => {
        const { left, right, top, bottom } = boundsOf(measure(model, angle, 1));
        return Math.min((width - labels.before - labels.after - 24) / (right - left), (height - 44) / (bottom - top));
      });
      const scale = Math.min(...fit);
      const points = measure(model, yaw, apart);
      const bounds = boundsOf(points);
      const originX = labels.before + (width - labels.before - labels.after) / 2 - (scale * (bounds.left + bounds.right)) / 2;
      const originY = height / 2 - (scale * (bounds.top + bounds.bottom)) / 2;
      Object.assign(camera, { left: -originX / scale, right: (width - originX) / scale, top: originY / scale, bottom: (originY - height) / scale });
      camera.updateProjectionMatrix();
      view = { left: originX, top: originY, scale };

      const outer = model.pieces.flatMap((piece) => piece.outer.map((point) => point.clone().add(model.place(piece, apart))));
      const reach = Math.max(...outer.map((point) => Math.hypot(point.x, point.z)));
      const tall = Math.max(...outer.map((point) => point.y));
      sun.position.set(-0.42, 0.86, 0.34).multiplyScalar(60).add(sun.target.position.set(0, tall / 2, 0));
      const radius = Math.hypot(reach, tall / 2);
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 60 - radius, far: 60 + radius });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.normalBias = radius / 400;
      sun.shadow.bias = -0.0005;
      shadow.update(scene, reach * 1.35, reach);
      renderer.render(scene, camera);

      if (!hasRoom(width)) return null;
      shadow.ground.visible = false;
      const map = readPartMap(scene, camera, model.pieces, width, height);
      shadow.ground.visible = true;
      return map;
    },
    /** The part at a spot on the canvas, or -1. @param {number} x @param {number} y */
    pick(x, y) {
      const at = new Vector2(
        ((x - view.left) / view.scale - camera.left) / (camera.right - camera.left) * 2 - 1,
        ((view.top - y) / view.scale - camera.bottom) / (camera.top - camera.bottom) * 2 - 1,
      );
      raycaster.setFromCamera(at, camera);
      return raycaster.intersectObject(turntable, true)[0]?.object.userData.part ?? -1;
    },
  };
}
