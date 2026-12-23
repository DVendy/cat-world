import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";

const mat = (color: number, roughness = 1) =>
  new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
const sphere = (radius: number, material: THREE.Material, detail = 1) =>
  new THREE.Mesh(new THREE.IcosahedronGeometry(radius, detail), material);
const CAT_MODEL_URL = "/models/animal_cat.glb";
const TARGET_CAT_HEIGHT = 1.75;

// Movement and rotation tuning
const MOVEMENT_THRESHOLD = 0.1;
const ROTATION_THRESHOLD = THREE.MathUtils.degToRad(7);
const ROTATION_SMOOTHING = 4.5;

export type CatModel = {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
};

export function loadCatModel(): Promise<CatModel> {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.load(
      CAT_MODEL_URL,
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
      undefined,
      (error) =>
        reject(
          new Error(
            `Could not load the Vuena cat model (${CAT_MODEL_URL}). ${String(error)}`,
          ),
        ),
    );
  });
}

function findClip(clips: THREE.AnimationClip[], name: string) {
  const normalized = name.toLowerCase();
  return clips.find((clip) => {
    const clipName =
      clip.name
        .toLowerCase()
        .split(/[|:/\\]/)
        .pop() ?? clip.name.toLowerCase();
    return clipName === normalized || clipName.endsWith(`_${normalized}`);
  });
}

export class CatAvatar {
  readonly group = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private targetX = 0;
  private targetZ = 0;
  private readonly modelRoot: THREE.Object3D;
  private readonly phase = Math.random() * Math.PI * 2;
  private readonly forwardOffset = 0;
  private moving = false;

  constructor(index: number, template: CatModel) {
    this.modelRoot = cloneSkeleton(template.scene);
    this.modelRoot.name = `cat-${index + 1}-model`;

    this.modelRoot.traverse((object) => {
      if (object instanceof THREE.Mesh && /lod[_ .-]?1/i.test(object.name)) {
        object.visible = false;
      }
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });

    const bounds = new THREE.Box3().setFromObject(this.modelRoot);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = size.y > 0 ? TARGET_CAT_HEIGHT / size.y : 1;

    this.modelRoot.scale.setScalar(scale);
    this.modelRoot.position.set(
      -center.x * scale,
      -bounds.min.y * scale,
      -center.z * scale,
    );

    this.group.add(this.modelRoot);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);

    for (const name of ["idle", "idle_alt", "walk", "run", "sit", "sleep"]) {
      const clip = findClip(template.animations, name);
      if (!clip) continue;

      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      this.actions.set(name, action);
    }

    this.play("idle");
    this.group.scale.setScalar(1);
  }

  private play(name: string) {
    const action = this.actions.get(name) ?? this.actions.get("idle");
    if (!action || action === this.currentAction) return;

    action.reset().fadeIn(0.2).play();
    this.currentAction?.fadeOut(0.2);
    this.currentAction = action;
  }

  setTarget(x: number, z: number) {
    this.targetX = x;
    this.targetZ = z;
  }

  update(delta: number, elapsed: number) {
    const oldX = this.group.position.x;
    const oldZ = this.group.position.z;

    this.group.position.x = THREE.MathUtils.damp(oldX, this.targetX, 5, delta);
    this.group.position.z = THREE.MathUtils.damp(oldZ, this.targetZ, 4, delta);

    const dx = this.group.position.x - oldX;
    const dz = this.group.position.z - oldZ;
    const speed = Math.hypot(dx, dz) / Math.max(delta, 0.0001);

    // Movement and rotation use separate speed thresholds.
    const isMoving = speed > 0.1;
    const shouldRotate = speed > 0.45;

    if (shouldRotate) {
      const desiredYaw = Math.atan2(dx, dz) + this.forwardOffset;

      const angleDelta = Math.atan2(
        Math.sin(desiredYaw - this.group.rotation.y),
        Math.cos(desiredYaw - this.group.rotation.y),
      );

      const rotationThreshold = THREE.MathUtils.degToRad(10);

      if (Math.abs(angleDelta) > rotationThreshold) {
        this.group.rotation.y += angleDelta * (1 - Math.exp(-4.5 * delta));
      }
    }

    this.play(isMoving ? (speed > 1.05 ? "run" : "walk") : "idle");

    this.mixer.update(delta);

    this.group.position.y = isMoving
      ? 0
      : Math.sin(elapsed * 2 + this.phase) * 0.012;
  }
}

export function disposeCatModel(template: CatModel) {
  template.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;

    object.geometry.dispose();

    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];

    materials.forEach((material) => {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    });
  });
}

export function createAvatar(index: number, template: CatModel) {
  return new CatAvatar(index, template);
}

function addTree(scene: THREE.Scene, x: number, z: number, scale: number) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.18, 1.1, 5),
    mat(0x8a5b3d),
  );
  trunk.position.set(x, 0.55 * scale, z);
  trunk.scale.setScalar(scale);
  scene.add(trunk);

  const crown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.72, 1),
    mat(0x5d9b70),
  );
  crown.position.set(x, 1.35 * scale, z);
  crown.scale.set(1.05 * scale, 1.1 * scale, scale);
  scene.add(crown);

  const crown2 = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.46, 0),
    mat(0x83b879),
  );
  crown2.position.set(x + 0.35 * scale, 1.6 * scale, z + 0.05);
  crown2.scale.setScalar(scale);
  scene.add(crown2);
}

export function createWorld(scene: THREE.Scene) {
  scene.background = new THREE.Color(0x9bc9d7);
  scene.fog = new THREE.Fog(0x9bc9d7, 14, 34);

  const hemi = new THREE.HemisphereLight(0xe8f5ff, 0x6d785d, 2.1);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d0, 2.7);
  sun.position.set(-5, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), mat(0x8cbd82));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  scene.add(ground);

  const path = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 30), mat(0xd8c69e));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, -0.015, -5);
  scene.add(path);

  for (let i = 0; i < 7; i++) {
    const hill = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1),
      mat(i % 2 ? 0x78a98a : 0x6e9e83),
    );
    hill.scale.set(3.4 + (i % 3), 1.6 + (i % 2) * 0.5, 2.3);
    hill.position.set((i - 3) * 4.3, -0.25, -13 - (i % 2) * 2);
    scene.add(hill);
  }

  addTree(scene, -5.4, -4, 1.4);
  addTree(scene, 5.5, -5, 1.5);
  addTree(scene, -7.2, -10, 1.9);
  addTree(scene, 7.4, -11, 1.8);
  addTree(scene, -3.8, -13, 1.1);
  addTree(scene, 3.7, -14, 1.2);

  for (const [x, z, s] of [
    [-3.2, -2.2, 1],
    [3.1, -4.2, 0.8],
    [6.2, -1.8, 0.65],
  ] as number[][]) {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13 * s, 0.18 * s, 0.55 * s, 6),
      mat(0xffe7c4),
    );
    stem.position.set(x, 0.27 * s, z);
    scene.add(stem);

    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.36 * s, 7, 5),
      mat(0xe76f61),
    );
    cap.scale.y = 0.55;
    cap.position.set(x, 0.56 * s, z);
    scene.add(cap);
  }

  for (const [x, z] of [
    [-5, 1],
    [4.8, 1.4],
    [2.5, -8],
    [-2.5, -9],
  ] as number[][]) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.38, 0),
      mat(0x89999a),
    );
    rock.position.set(x, 0.22, z);
    rock.scale.set(1.2, 0.7, 0.9);
    scene.add(rock);
  }

  const cloudMat = mat(0xf5fbff);

  for (const [x, y, z] of [
    [-7, 6, -12],
    [2, 7, -17],
    [8, 5.5, -10],
  ] as number[][]) {
    const cloud = new THREE.Group();

    for (let j = 0; j < 4; j++) {
      const puff = sphere(0.65, cloudMat, 1);
      puff.position.set((j - 1.5) * 0.55, Math.sin(j) * 0.18, 0);
      cloud.add(puff);
    }

    cloud.position.set(x, y, z);
    scene.add(cloud);
  }
}
