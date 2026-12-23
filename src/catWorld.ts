import * as THREE from 'three'

const palette = [
  { fur: 0xf4a340, dark: 0x9b5427, belly: 0xffd79a, eye: 0x34271d },
  { fur: 0xe9e7df, dark: 0xaaa9a2, belly: 0xffffff, eye: 0x334155 },
  { fur: 0x777f91, dark: 0x424b60, belly: 0xbfc7d6, eye: 0xd6b85c },
  { fur: 0xd77d7a, dark: 0x8e4a55, belly: 0xf6c1b6, eye: 0x3c2b35 },
  { fur: 0xb5a0dc, dark: 0x746194, belly: 0xe4dafa, eye: 0x372c48 },
  { fur: 0x8bbf9f, dark: 0x4b8064, belly: 0xccebd7, eye: 0x263c31 },
]

const mat = (color: number, roughness = 1) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true })
const sphere = (radius: number, material: THREE.Material, detail = 1) =>
  new THREE.Mesh(new THREE.IcosahedronGeometry(radius, detail), material)

export class CatAvatar {
  group = new THREE.Group()
  private body = new THREE.Group()
  private legs: THREE.Group[] = []
  private tail!: THREE.Group
  private head!: THREE.Group
  private materials: THREE.Material[] = []
  private phase = Math.random() * Math.PI * 2
  private lastX = 0
  private walk = 0
  private targetX = 0
  private targetZ = 0
  private moving = false

  constructor(index: number) {
    const colors = palette[index % palette.length]
    const fur = mat(colors.fur)
    const dark = mat(colors.dark)
    const belly = mat(colors.belly)
    const eye = mat(colors.eye, 0.55)
    const pink = mat(0xf08c9c)
    const white = mat(0xffffff, 0.5)
    this.materials.push(fur, dark, belly, eye, pink, white)

    // Main torso and chest
    const torso = sphere(0.56, fur, 1)
    torso.scale.set(0.78, 1.08, 0.72)
    torso.position.y = 0.92
    this.body.add(torso)

    const chest = sphere(0.34, belly, 1)
    chest.scale.set(0.75, 1.05, 0.36)
    chest.position.set(0, 0.91, 0.28)
    this.body.add(chest)

    // Head
    this.head = new THREE.Group()
    const skull = sphere(0.48, fur, 1)
    skull.scale.set(1.05, 0.9, 0.86)
    this.head.add(skull)

    // Muzzle, cheeks, nose
    const cheekL = sphere(0.19, belly, 1); cheekL.position.set(-0.17, -0.13, 0.36)
    const cheekR = sphere(0.19, belly, 1); cheekR.position.set(0.17, -0.13, 0.36)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.11, 4), pink)
    nose.rotation.x = Math.PI; nose.position.set(0, -0.08, 0.53)
    this.head.add(cheekL, cheekR, nose)

    // Pointed ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 4), fur)
      ear.position.set(side * 0.31, 0.39, -0.015)
      ear.rotation.z = side * -0.22
      this.head.add(ear)
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), pink)
      inner.position.set(side * 0.31, 0.39, 0.105)
      inner.rotation.z = side * -0.22
      this.head.add(inner)

      const eyeWhite = sphere(0.085, white, 1)
      eyeWhite.position.set(side * 0.19, 0.03, 0.395)
      const pupil = sphere(0.047, eye, 1)
      pupil.position.set(side * 0.19, 0.025, 0.47)
      this.head.add(eyeWhite, pupil)

      // Three simple whiskers on each cheek
      for (let w = -1; w <= 1; w++) {
        const whisker = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.012, 0.012), white)
        whisker.position.set(side * 0.35, -0.13 + w * 0.055, 0.38)
        whisker.rotation.z = w * 0.12 + (side < 0 ? Math.PI : 0)
        this.head.add(whisker)
      }
    }
    this.head.position.set(0, 1.67, 0.03)
    this.body.add(this.head)

    // Paws and legs
    const legPositions = [[-0.31, 0.43, 0.12], [0.31, 0.43, 0.12], [-0.3, 0.43, -0.22], [0.3, 0.43, -0.22]]
    legPositions.forEach(([x, y, z], i) => {
      const leg = new THREE.Group()
      leg.position.set(x, y, z)
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.13, 0.48, 5), fur)
      shin.position.y = -0.05
      const paw = sphere(0.15, dark, 1); paw.scale.set(1, 0.7, 1.15); paw.position.set(0, -0.29, 0.035)
      leg.add(shin, paw)
      this.legs.push(leg)
      this.body.add(leg)
      if (i < 2) leg.rotation.z = i === 0 ? 0.03 : -0.03
    })

    // Curled tail made from connected low-poly segments
    this.tail = new THREE.Group()
    this.tail.position.set(0, 1.15, -0.43)
    const tailPoints = [
      [0, 0, 0], [0.13, 0.08, -0.13], [0.29, 0.24, -0.16], [0.43, 0.4, -0.07], [0.48, 0.56, 0.02],
    ]
    for (let i = 0; i < tailPoints.length - 1; i++) {
      const a = new THREE.Vector3(...tailPoints[i] as [number, number, number])
      const b = new THREE.Vector3(...tailPoints[i + 1] as [number, number, number])
      const direction = new THREE.Vector3().subVectors(b, a)
      const segment = new THREE.Mesh(new THREE.CylinderGeometry(0.075 - i * 0.009, 0.09 - i * 0.008, direction.length(), 5), fur)
      segment.position.copy(a).add(b).multiplyScalar(0.5)
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
      this.tail.add(segment)
    }
    this.body.add(this.tail)
    this.group.add(this.body)
    this.group.scale.setScalar(0.9)
  }

  setTarget(x: number, z: number) {
    this.targetX = x
    this.targetZ = z
  }

  update(delta: number, elapsed: number) {
    const oldX = this.group.position.x
    this.group.position.x = THREE.MathUtils.damp(this.group.position.x, this.targetX, 5, delta)
    this.group.position.z = THREE.MathUtils.damp(this.group.position.z, this.targetZ, 4, delta)
    const dx = this.group.position.x - oldX
    this.moving = Math.abs(dx) > 0.002
    this.walk += delta * (this.moving ? 10 : 2)
    this.body.position.y = Math.sin(elapsed * 2.2 + this.phase) * (this.moving ? 0.045 : 0.025)
    this.body.rotation.y = THREE.MathUtils.damp(this.body.rotation.y, dx > 0.006 ? 0.16 : dx < -0.006 ? -0.16 : 0, 4, delta)
    this.legs.forEach((leg, i) => {
      leg.rotation.x = this.moving ? Math.sin(this.walk + (i % 2) * Math.PI) * 0.48 : Math.sin(elapsed * 1.4 + i) * 0.035
    })
    this.head.rotation.z = Math.sin(elapsed * 1.5 + this.phase) * 0.035
    this.tail.rotation.x = Math.sin(elapsed * 3 + this.phase) * 0.13
    this.tail.rotation.z = Math.sin(elapsed * 2 + this.phase) * 0.12
  }
}

function addTree(scene: THREE.Scene, x: number, z: number, scale: number) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.1, 5), mat(0x8a5b3d))
  trunk.position.set(x, 0.55 * scale, z); trunk.scale.setScalar(scale); scene.add(trunk)
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), mat(0x5d9b70))
  crown.position.set(x, 1.35 * scale, z); crown.scale.set(1.05 * scale, 1.1 * scale, scale); scene.add(crown)
  const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), mat(0x83b879))
  crown2.position.set(x + 0.35 * scale, 1.6 * scale, z + 0.05); crown2.scale.setScalar(scale); scene.add(crown2)
}

export function createWorld(scene: THREE.Scene) {
  scene.background = new THREE.Color(0x9bc9d7)
  scene.fog = new THREE.Fog(0x9bc9d7, 14, 34)

  const hemi = new THREE.HemisphereLight(0xe8f5ff, 0x6d785d, 2.1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.7)
  sun.position.set(-5, 9, 5); sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  scene.add(sun)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), mat(0x8cbd82))
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.04; ground.receiveShadow = true; scene.add(ground)

  // Soft path through the center
  const path = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 30), mat(0xd8c69e))
  path.rotation.x = -Math.PI / 2; path.position.set(0, -0.015, -5); scene.add(path)

  // Low-poly hills
  for (let i = 0; i < 7; i++) {
    const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat(i % 2 ? 0x78a98a : 0x6e9e83))
    hill.scale.set(3.4 + (i % 3), 1.6 + (i % 2) * 0.5, 2.3)
    hill.position.set((i - 3) * 4.3, -0.25, -13 - (i % 2) * 2)
    scene.add(hill)
  }

  addTree(scene, -5.4, -4, 1.4); addTree(scene, 5.5, -5, 1.5)
  addTree(scene, -7.2, -10, 1.9); addTree(scene, 7.4, -11, 1.8)
  addTree(scene, -3.8, -13, 1.1); addTree(scene, 3.7, -14, 1.2)

  // Mushrooms and rocks as playful landmarks
  for (const [x, z, s] of [[-3.2, -2.2, 1], [3.1, -4.2, 0.8], [6.2, -1.8, 0.65]] as number[][]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * s, 0.18 * s, 0.55 * s, 6), mat(0xffe7c4))
    stem.position.set(x, 0.27 * s, z); scene.add(stem)
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.36 * s, 7, 5), mat(0xe76f61))
    cap.scale.y = 0.55; cap.position.set(x, 0.56 * s, z); scene.add(cap)
  }
  for (const [x, z] of [[-5, 1], [4.8, 1.4], [2.5, -8], [-2.5, -9]] as number[][]) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), mat(0x89999a))
    rock.position.set(x, 0.22, z); rock.scale.set(1.2, 0.7, 0.9); scene.add(rock)
  }

  // Floating clouds
  const cloudMat = mat(0xf5fbff)
  for (const [x, y, z] of [[-7, 6, -12], [2, 7, -17], [8, 5.5, -10]] as number[][]) {
    const cloud = new THREE.Group()
    for (let j = 0; j < 4; j++) {
      const puff = sphere(0.65, cloudMat, 1)
      puff.position.set((j - 1.5) * 0.55, Math.sin(j) * 0.18, 0)
      cloud.add(puff)
    }
    cloud.position.set(x, y, z); scene.add(cloud)
  }
}

export function createAvatar(index: number) {
  return new CatAvatar(index)
}