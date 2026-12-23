import * as THREE from "three";
import type { CatAvatar } from "./catWorld";

type Ball = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  radius: number;
  previousRotation: THREE.Vector3;
};

const BALL_RADIUS = 0.42;
const GRAVITY = 12;
const AIR_DRAG = 0.35;
const GROUND_FRICTION = 2.2;
const WALL_BOUNCE = 0.82;
const CAT_COLLISION_RADIUS = 0.95;

const BOUNDS = {
  left: -5.2,
  right: 5.2,
  back: -12,
  front: 1.5,
};

const BALL_COLORS = [
  { color: 0xef4444, x: -2.2, z: 1.5 },
  { color: 0x22c55e, x: 0, z: -2 },
  { color: 0x3b82f6, x: 2.2, z: -5 },
];

export function createBallSystem(scene: THREE.Scene) {
  const balls: Ball[] = [];

  const geometry = new THREE.SphereGeometry(BALL_RADIUS, 24, 18);

  for (const config of BALL_COLORS) {
    const material = new THREE.MeshStandardMaterial({
      color: config.color,
      roughness: 0.35,
      metalness: 0.05,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(config.x, BALL_RADIUS, config.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // Small highlight to make the balls easier to read in 3D.
    const highlight = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 0.12, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );

    highlight.position.set(
      -BALL_RADIUS * 0.35,
      BALL_RADIUS * 0.55,
      BALL_RADIUS * 0.72,
    );

    mesh.add(highlight);
    scene.add(mesh);

    balls.push({
      mesh,
      velocity: new THREE.Vector3(),
      radius: BALL_RADIUS,
      previousRotation: new THREE.Vector3(),
    });
  }

  // Remember cat positions to calculate their movement velocity.
  const previousCatPositions = new WeakMap<THREE.Group, THREE.Vector3>();

  function update(delta: number, avatars: CatAvatar[]) {
    const dt = Math.min(delta, 0.033);

    // Update ball movement and gravity.
    for (const ball of balls) {
      const { mesh, velocity, radius } = ball;

      velocity.y -= GRAVITY * dt;

      mesh.position.addScaledVector(velocity, dt);

      // Ground collision.
      if (mesh.position.y < radius) {
        mesh.position.y = radius;

        if (velocity.y < 0) {
          velocity.y = -velocity.y * 0.58;

          if (Math.abs(velocity.y) < 0.65) {
            velocity.y = 0;
          }
        }

        // Ground friction.
        const friction = Math.exp(-GROUND_FRICTION * dt);
        velocity.x *= friction;
        velocity.z *= friction;
      } else {
        // Slight air resistance.
        const drag = Math.exp(-AIR_DRAG * dt);
        velocity.x *= drag;
        velocity.z *= drag;
      }

      // Side walls.
      if (mesh.position.x < BOUNDS.left + radius) {
        mesh.position.x = BOUNDS.left + radius;
        velocity.x = Math.abs(velocity.x) * WALL_BOUNCE;
      }

      if (mesh.position.x > BOUNDS.right - radius) {
        mesh.position.x = BOUNDS.right - radius;
        velocity.x = -Math.abs(velocity.x) * WALL_BOUNCE;
      }

      // Front and back walls.
      if (mesh.position.z < BOUNDS.back + radius) {
        mesh.position.z = BOUNDS.back + radius;
        velocity.z = Math.abs(velocity.z) * WALL_BOUNCE;
      }

      if (mesh.position.z > BOUNDS.front - radius) {
        mesh.position.z = BOUNDS.front - radius;
        velocity.z = -Math.abs(velocity.z) * WALL_BOUNCE;
      }

      // Roll according to horizontal movement.
      mesh.rotation.x += (velocity.z / radius) * dt;
      mesh.rotation.z -= (velocity.x / radius) * dt;

      // Keep very slow balls completely still.
      if (
        Math.abs(velocity.x) < 0.025 &&
        Math.abs(velocity.z) < 0.025 &&
        Math.abs(velocity.y) < 0.08
      ) {
        velocity.set(0, 0, 0);
        mesh.position.y = radius;
      }
    }

    // Cat and ball collisions.
    for (const avatar of avatars) {
      const cat = avatar.group;

      if (!cat.visible) continue;

      let previous = previousCatPositions.get(cat);

      if (!previous) {
        previous = cat.position.clone();
        previousCatPositions.set(cat, previous);
        continue;
      }

      const catVelocity = new THREE.Vector3(
        (cat.position.x - previous.x) / Math.max(dt, 0.0001),
        0,
        (cat.position.z - previous.z) / Math.max(dt, 0.0001),
      );

      previous.copy(cat.position);

      for (const ball of balls) {
        const ballPosition = ball.mesh.position;
        const velocity = ball.velocity;

        // Approximate the cat's body with a sphere around its torso.
        const catCenter = new THREE.Vector3(
          cat.position.x,
          cat.position.y + 0.65,
          cat.position.z,
        );

        const difference = ballPosition.clone().sub(catCenter);
        const distance = difference.length();

        if (distance >= CAT_COLLISION_RADIUS) continue;

        const normal =
          distance > 0.0001
            ? difference.normalize()
            : new THREE.Vector3(0, 0, 1);

        // Separate overlapping objects.
        const penetration = CAT_COLLISION_RADIUS - distance;
        ballPosition.addScaledVector(normal, penetration + 0.005);

        // Only moving cats kick the ball.
        const catSpeed = catVelocity.length();

        if (catSpeed > 0.35) {
          const forward = catVelocity.clone().normalize();

          const kickStrength = Math.min(catSpeed * 1.25, 9);

          velocity.addScaledVector(forward, kickStrength);
          velocity.addScaledVector(normal, 1.2);

          // A little lift makes the ball feel more physical.
          velocity.y = Math.max(velocity.y, 1.5);
        }
      }
    }
  }

  function dispose() {
    for (const ball of balls) {
      scene.remove(ball.mesh);
      ball.mesh.geometry.dispose();

      ball.mesh.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          if (Array.isArray(object.material)) {
            object.material.forEach((material) => material.dispose());
          } else {
            object.material.dispose();
          }
        }
      });
    }

    geometry.dispose();
  }

  return { update, dispose };
}
