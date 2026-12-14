import * as THREE from "three";
import type { CircuitKit } from "./circuit-venue";

/**
 * Every instanced batch the race draws from: kart bodies and wheels,
 * shadows, drift sparks, course props, gliders, item boxes, oil,
 * projectiles and shields. Six batches instead of one group of draw
 * calls per racer (including 320 wheels); instance colours are the
 * palette and the base material is a neutral multiplier.
 */
export function createKartBatches(
  kit: CircuitKit,
  capacity: number,
  courseLength: number,
) {
  const { geo, mat, batch, materialSet: materials } = kit;
  const { bright, second, text, dark } = kit.materials;
  const { highlight, ink } = kit.palette;
  const bodyMat = mat(ink);
  bodyMat.color.setRGB(1, 1, 1);
  const bodies = batch(geo(new THREE.BoxGeometry(2.8, 0.65, 1.5)), bodyMat, capacity);
  const noses = batch(geo(new THREE.BoxGeometry(0.8, 0.35, 1.7)), second, capacity);
  const seats = batch(geo(new THREE.BoxGeometry(0.65, 0.9, 0.65)), text, capacity);
  const helmets = batch(geo(new THREE.SphereGeometry(0.48, 8, 6)), second, capacity);
  const wheels = batch(
    geo(new THREE.BoxGeometry(0.65, 0.65, 0.35)),
    dark,
    capacity * 4,
  );
  for (const value of [bodies, noses, seats, helmets, wheels]) {
    value.count = 0;
    value.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  // A soft dark disc under each kart (K20): one draw call for the whole field.
  // It sits just above the road markings and shrinks as a kart leaves the ground.
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  materials.add(shadowMat);
  const discGeo = geo(new THREE.CircleGeometry(1, 18));
  discGeo.rotateX(-Math.PI / 2);
  const shadows = batch(discGeo, shadowMat, capacity);
  shadows.name = "kart-shadows";
  shadows.count = 0;
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const sparkMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  materials.add(sparkMaterial);
  const sparks = batch(
    geo(new THREE.OctahedronGeometry(0.16)),
    sparkMaterial,
    capacity * 8,
  );
  sparks.name = "kart-drift-sparks";
  sparks.count = 0;
  sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const courseProps = batch(seats.geometry, bright, courseLength);
  courseProps.name = "kart-course-features";
  const gliders = batch(seats.geometry, second, capacity);
  gliders.name = "kart-gliders";
  const itemBoxes = batch(seats.geometry, bright, 24),
    oilSlicks = batch(helmets.geometry, dark, 64);
  // Gameplay hazards remain visible at Low quality and when decoration is off.
  const projectileBatches = {
    tennis: batch(helmets.geometry, bright, 64),
    bomb: batch(helmets.geometry, dark, 64),
    homing: batch(sparks.geometry, second, 64),
  };
  const bombFuses = batch(helmets.geometry, bright, 64);
  bombFuses.name = "kart-bomb-fuses";
  bombFuses.count = 0;
  bombFuses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (const [kind, mesh] of Object.entries(projectileBatches)) {
    mesh.name = `kart-projectile-${kind}`;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  const shieldMaterial = new THREE.MeshBasicMaterial({
    color: highlight,
    transparent: true,
    opacity: 0.35,
    wireframe: true,
    depthWrite: false,
  });
  materials.add(shieldMaterial);
  const shields = batch(helmets.geometry, shieldMaterial, capacity);
  itemBoxes.name = "kart-item-boxes";
  oilSlicks.name = "kart-oil-slicks";
  shields.name = "kart-shields";
  for (const m of [itemBoxes, oilSlicks, shields]) {
    m.count = 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  return {
    bodyMat,
    bodies,
    noses,
    seats,
    helmets,
    wheels,
    shadows,
    sparks,
    courseProps,
    gliders,
    itemBoxes,
    oilSlicks,
    projectileBatches,
    bombFuses,
    shields,
  };
}
