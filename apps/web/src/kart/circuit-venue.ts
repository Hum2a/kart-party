import * as THREE from "three";
import { ringBounds, raceTrack } from "@kart-party/game";
import { dressTrack } from "./track-dressing";
import { trackside } from "./circuit-tags";

export type CircuitPalette = Record<
  "ground" | "road" | "accent" | "highlight" | "ink" | "muted",
  THREE.Color
>;

/** The shared building kit createCircuit hands to the venue builders. */
export type CircuitKit = {
  palette: CircuitPalette;
  materials: {
    surface: THREE.Material;
    bright: THREE.Material;
    second: THREE.Material;
    text: THREE.Material;
    dark: THREE.Material;
    quiet: THREE.Material;
  };
  geo: <T extends THREE.BufferGeometry>(value: T) => T;
  mat: (color: THREE.Color) => THREE.MeshLambertMaterial;
  mesh: (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => THREE.Mesh;
  batch: (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
  ) => THREE.InstancedMesh;
  place: (
    value: THREE.InstancedMesh,
    i: number,
    x: number,
    y: number,
    z: number,
    yaw?: number,
    sx?: number,
    sy?: number,
    sz?: number,
  ) => void;
  textures: Set<THREE.Texture>;
  materialSet: Set<THREE.Material>;
};

/** Geometries the polyline venue reuses from the ring venue. */
export type RingShared = {
  checkGeo: THREE.BufferGeometry;
  poleGeo: THREE.BufferGeometry;
  trunks: THREE.InstancedMesh;
  crowns: THREE.InstancedMesh;
};

/** The original ring venue: plinth, road, curbs, stands, trees and decal. */
export function buildRingVenue(
  kit: CircuitKit,
  mobile: boolean,
  poly: ReturnType<typeof raceTrack>,
  parkVenue: THREE.Group,
): RingShared {
  const { palette, geo, mesh, batch, place, textures, materialSet } = kit;
  const { ground } = palette;
  const { surface, bright, second, text, dark, quiet } = kit.materials;
  const segments = mobile ? 64 : 96;
  // Raised circuit plinth and inner lawn are distinct silhouettes, without shadow maps.
  mesh(geo(new THREE.CylinderGeometry(53, 54, 2, segments)), dark, 0, -1.4, 0);
  const roadMesh = mesh(
    geo(new THREE.RingGeometry(ringBounds.inner, ringBounds.outer, segments)),
    surface,
    0,
    0.02,
    0,
  );
  roadMesh.rotation.x = -Math.PI / 2;
  mesh(geo(new THREE.CylinderGeometry(32.5, 33, 0.7, segments)), quiet, 0, -0.3, 0);
  const curbGeo = geo(new THREE.BoxGeometry(3.1, 0.65, 0.9));
  const curbsA = batch(curbGeo, bright, 64),
    curbsB = batch(curbGeo, text, 64);
  for (let i = 0; i < 128; i++) {
    const a = (Math.floor(i / 2) * Math.PI) / 32,
      r = i % 2 ? 50.5 : 33.5;
    place(
      Math.floor(i / 2) % 2 ? curbsB : curbsA,
      Math.floor(i / 4) * 2 + (i % 2),
      Math.cos(a) * r,
      0.15,
      Math.sin(a) * r,
      -a + Math.PI / 2,
    );
  }
  const dash = batch(geo(new THREE.BoxGeometry(1.6, 0.05, 0.12)), text, 48);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24;
    place(dash, i, Math.cos(a) * 42, 0.08, Math.sin(a) * 42, -a + Math.PI / 2);
  }
  const checkGeo = geo(new THREE.BoxGeometry(2, 0.08, 1));
  const finishA = batch(checkGeo, text, 8),
    finishB = batch(checkGeo, dark, 8);
  let finishIndexA = 0,
    finishIndexB = 0;
  for (let x = 0; x < 8; x++)
    for (let z = 0; z < 2; z++) {
      const white = (x + z) % 2;
      place(
        white ? finishA : finishB,
        white ? finishIndexA++ : finishIndexB++,
        35 + x * 2,
        0.11,
        z - 0.5,
      );
    }
  const poleGeo = geo(new THREE.CylinderGeometry(0.3, 0.3, 6, 6));
  for (const x of [32.5, 51.5]) mesh(poleGeo, second, x, 3, 0);
  mesh(geo(new THREE.BoxGeometry(19.5, 1.5, 0.8)), bright, 42, 6, 0);
  const arrowShape = new THREE.Shape()
    .moveTo(0, 2)
    .lineTo(-1.4, -1)
    .lineTo(1.4, -1)
    .closePath();
  const arrowGeo = geo(new THREE.ShapeGeometry(arrowShape));
  for (let i = 1; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const arrow = mesh(arrowGeo, second, Math.cos(a) * 45, 0.12, Math.sin(a) * 45);
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = Math.PI - a;
  }
  // Tiered stands and low-poly trees stay outside the driving surface.
  const standGeo = geo(new THREE.BoxGeometry(16, 1.2, 3));
  for (const x of [-22, 0, 22])
    for (let tier = 0; tier < 3; tier++)
      mesh(standGeo, tier % 2 ? second : bright, x, 0.5 + tier * 1.1, -56 - tier * 2.5);
  const trunks = batch(geo(new THREE.CylinderGeometry(0.35, 0.5, 2.5, 5)), dark, 12),
    crowns = batch(geo(new THREE.ConeGeometry(2.2, 5, 5)), bright, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      r = 24;
    place(trunks, i, Math.cos(a) * r, 1, Math.sin(a) * r);
    place(crowns, i, Math.cos(a) * r, 4, Math.sin(a) * r);
  }
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = `#${ground.getHexString()}`;
    ctx.font = "900 150px sans-serif";
    ctx.textAlign = "center";
    ctx.font = "900 96px sans-serif";
    ctx.fillText("KART", 256, 120);
    ctx.fillText("PARTY", 256, 220);
    const texture = new THREE.CanvasTexture(canvas);
    textures.add(texture);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });
    materialSet.add(material);
    const mark = mesh(geo(new THREE.PlaneGeometry(28, 14)), material, 0, 0.12, 0);
    mark.rotation.x = -Math.PI / 2;
    if (poly) {
      // A ground decal beside the opening straight, clear of every road strip.
      const parkMark = mesh(
        geo(new THREE.PlaneGeometry(28, 14)),
        material,
        -(poly.halfWidth + 16),
        0.12,
        -30,
      );
      parkMark.rotation.x = -Math.PI / 2;
      parkMark.rotation.z = Math.PI / 2;
      parkVenue.add(parkMark);
    }
  }
  return { checkGeo, poleGeo, trunks, crowns };
}

/** The polyline-track venue: lawn, road ribbon, edge walls and dressing. */
export function buildParkVenue(
  kit: CircuitKit,
  poly: NonNullable<ReturnType<typeof raceTrack>>,
  shared: RingShared,
) {
  const { palette, geo, mat, mesh, batch, place } = kit;
  const { surface, bright, second, text, dark, quiet } = kit.materials;
  const { checkGeo, poleGeo, trunks, crowns } = shared;
  const parkRibbon = poly.ribbon,
    parkWalls = poly.walls;
  const xs = parkRibbon.flatMap((edge) => [edge.left[0], edge.right[0]]),
    zs = parkRibbon.flatMap((edge) => [edge.left[1], edge.right[1]]);
  const minX = Math.min(...xs) - 50,
    maxX = Math.max(...xs) + 50,
    minZ = Math.min(...zs) - 50,
    maxZ = Math.max(...zs) + 50;
  const lawn = mesh(
    geo(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ)),
    quiet,
    (minX + maxX) / 2,
    -0.04,
    (minZ + maxZ) / 2,
  );
  lawn.rotation.x = -Math.PI / 2;
  const positions: number[] = [];
  for (let i = 0; i < parkRibbon.length; i++) {
    const a = parkRibbon[i]!,
      b = parkRibbon[(i + 1) % parkRibbon.length]!;
    for (const point of [a.left, b.left, a.right, a.right, b.left, b.right])
      positions.push(point[0], 0.02, point[1]);
  }
  const ribbon = geo(new THREE.BufferGeometry());
  ribbon.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  ribbon.computeVertexNormals();
  mesh(ribbon, surface, 0, 0, 0).name = "kart-park-road";
  const edgeGeometry = geo(new THREE.BoxGeometry(1, 0.6, 0.65));
  const a = batch(edgeGeometry, bright, Math.ceil(parkWalls.length / 2)),
    b = batch(edgeGeometry, text, Math.floor(parkWalls.length / 2));
  a.name = "kart-park-walls-accent";
  b.name = "kart-park-walls-ink";
  parkWalls.forEach((wall, i) => {
    const heading = Math.atan2(wall.bz - wall.az, wall.bx - wall.ax);
    place(
      i % 2 ? b : a,
      Math.floor(i / 2),
      (wall.ax + wall.bx) / 2,
      0.3,
      (wall.az + wall.bz) / 2,
      -heading,
      Math.hypot(wall.bx - wall.ax, wall.bz - wall.az),
    );
  });
  const scenery = dressTrack(poly, {
    palette,
    materials: { surface, bright, second, text, dark, quiet },
    mat,
    geo,
    mesh,
    batch,
    place,
    bounds: { minX: minX + 50, maxX: maxX - 50, minZ: minZ + 50, maxZ: maxZ - 50 },
  });
  if (scenery === "trees") {
    const spots = trackside(poly, 14);
    const trees = batch(crowns.geometry, bright, spots.length),
      stems = batch(trunks.geometry, dark, spots.length);
    spots.forEach(([x, z], i) => {
      place(trees, i, x, 4, z);
      place(stems, i, x, 1, z);
    });
  }
  const columns = Math.round(poly.halfWidth),
    finishLight = batch(checkGeo, text, columns),
    finishDark = batch(checkGeo, dark, columns);
  for (let i = 0; i < columns * 2; i++) {
    const column = i % columns,
      row = Math.floor(i / columns),
      light = (column + row) % 2;
    place(
      light ? finishLight : finishDark,
      Math.floor(i / 2),
      -poly.halfWidth + 1 + column * 2,
      0.12,
      row - 0.5,
    );
  }
  for (const x of [-(poly.halfWidth + 1), poly.halfWidth + 1])
    mesh(poleGeo, second, x, 3, 0);
  mesh(geo(new THREE.BoxGeometry(poly.halfWidth * 2 + 2, 1.5, 0.8)), bright, 0, 6, 0);
}
