import * as THREE from "three";
import {
  ringCourse,
  courseFeaturePose,
  raceTrack,
  type LobbyDriver,
} from "@kart-party/game";
import type { KartRaceView } from "@kart-party/game";
import { driftEffectDescription, driftStrength } from "./drift-effects";
import { smoothKartPose, type KartPose } from "./presentation";
import { createDriverRig } from "./driver-rig";
import { vehiclePose } from "./vehicle-pose";
import { createKartVfxPool, type VfxActor } from "./vfx-budget";
import { createNativeKartVfx } from "./vfx-renderer";
import type { KartVfxPreset, KartVfxKind } from "@kart-party/game";
import type { GraphicsTier } from "./graphics";
import { paintHex } from "../settings/paint";
import {
  buildParkVenue,
  buildRingVenue,
  type CircuitKit,
  type CircuitPalette,
} from "./circuit-venue";
import { createKartBatches } from "./circuit-batches";
import { createKartLabels, kartTagFullSizeGap, kartTagScale } from "./circuit-tags";
import { createPoseGlide } from "./circuit-glide";

/** Original low-poly venue. Shared/instanced meshes keep a full room inexpensive. */
export function createCircuit(
  palette: CircuitPalette,
  mobile: boolean,
  focusPlayerId?: string,
  trackId = "party-ring-v1",
  onAssetError?: () => void,
  onAssetState?: (state: "loading" | "ready" | "failed") => void,
  nearbyCapacity = 0,
  onVehicleState?: (state: "loading" | "ready" | "failed") => void,
  onVisualChange?: () => void,
  mirror = false,
) {
  const poly = raceTrack(trackId, mirror);
  const course = poly?.course ?? ringCourse;
  const venue = new THREE.Group();
  venue.visible = !poly;
  const parkVenue = new THREE.Group();
  parkVenue.name = "kart-polyline-venue";
  let target: THREE.Object3D = venue;
  const neighbourCapacity = Math.max(0, Math.min(8, Math.floor(nearbyCapacity) || 0));
  const capacity = focusPlayerId ? 1 + neighbourCapacity : 80;
  const { ground, road, accent, highlight, ink, muted } = palette;
  const scene = new THREE.Scene();
  let vfxPool: ReturnType<typeof createKartVfxPool> | undefined;
  let vfx: ReturnType<typeof createNativeKartVfx> | undefined;
  let vfxPreset: KartVfxPreset | undefined;
  let vfxActive = false;
  scene.background = ground;
  scene.add(venue);
  if (poly) scene.add(parkVenue);
  scene.add(new THREE.HemisphereLight(ink, ground, 2));
  const sun = new THREE.DirectionalLight(ink, 2);
  sun.position.set(25, 70, 10);
  scene.add(sun);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const instances = new Set<THREE.InstancedMesh>();
  const geo = <T extends THREE.BufferGeometry>(value: T) => {
    geometries.add(value);
    return value;
  };
  const mat = (color: THREE.Color) => {
    const value = new THREE.MeshLambertMaterial({ color, flatShading: true });
    materials.add(value);
    return value;
  };
  const surface = mat(road),
    bright = mat(accent),
    second = mat(highlight),
    text = mat(ink),
    dark = mat(ground),
    quiet = mat(muted);
  // Every kart is drawn from original low-poly instanced parts; there is no model download.
  const detailedVisible = false;
  onVehicleState?.("ready");
  onAssetState?.("ready");
  void onAssetError;
  const transform = new THREE.Object3D();
  const mesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const value = new THREE.Mesh(geometry, material);
    value.position.set(x, y, z);
    target.add(value);
    return value;
  };
  const batch = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
  ) => {
    const value = new THREE.InstancedMesh(geometry, material, count);
    value.frustumCulled = false;
    target.add(value);
    instances.add(value);
    return value;
  };
  const place = (
    value: THREE.InstancedMesh,
    i: number,
    x: number,
    y: number,
    z: number,
    yaw = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ) => {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, 0, "XYZ");
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    value.setMatrixAt(i, transform.matrix);
  };
  const kit: CircuitKit = {
    palette,
    materials: { surface, bright, second, text, dark, quiet },
    geo,
    mat,
    mesh,
    batch,
    place,
    textures,
    materialSet: materials,
  };
  const ringShared = buildRingVenue(kit, mobile, poly, parkVenue);
  if (poly) {
    target = parkVenue;
    buildParkVenue(kit, poly, ringShared);
  }
  target = scene;
  const {
    bodyMat,
    bodies,
    noses,
    seats,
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
  } = createKartBatches(kit, capacity, course.length);
  let shadowsOn = false;
  // Each kart's driver. The old helmet sphere stays unused: its geometry is shared below.
  let paints = new Map<string, THREE.Color>();
  let paintDrivers: ReadonlyMap<string, LobbyDriver> = new Map();
  let colourSafe = false;
  const paintFrom = () => {
    paints = new Map(
      [...paintDrivers].flatMap(([playerId, driver]) => {
        const hex = paintHex(driver.paint, colourSafe);
        return hex ? [[playerId, new THREE.Color(hex)] as const] : [];
      }),
    );
  };
  const rig = createDriverRig({
    onChange: onVisualChange,
    scene,
    capacity,
    geo,
    batch,
    material: bodyMat,
    textures,
    palette: { ink, ground, accent, highlight },
  });
  const projectilePoses = new Map<string, { x: number; z: number; height: number }>();
  const present = new Set<string>();
  const emission = new Map<string, number>();
  let effectTime = 0,
    effectRaceId: string | undefined;
  const poses = new Map<string, KartPose>();
  let predictedPlayerId: string | undefined;
  /** A spectator's followed kart: chase-style tags, sized from it. */
  let watchedPlayerId: string | undefined;
  const travel = new Map<string, number>();
  const featurePoses = new Map<string, { x: number; z: number }>();
  const { labels, label, disposeLabel } = createKartLabels({
    scene,
    palette: { accent, highlight, ground, ink },
    textures,
    materials,
  });
  const poseGlide = createPoseGlide();
  function update(
    race: KartRaceView,
    dt: number,
    reduced: boolean,
    sparkStride = 1,
    sparkLimit = capacity * 8,
    nearbyLimit = 0,
    detailed = true,
    effects?: { preset: KartVfxPreset; tier: GraphicsTier; paused: boolean },
  ) {
    vfxActive = Boolean(effects);
    if (effects && !vfxPool) vfxPool = createKartVfxPool();
    if (effects && vfxPreset !== effects.preset) {
      vfxPool!.configure(effects.preset);
      vfxPreset = effects.preset;
    }
    if (effects && !vfx)
      vfx = createNativeKartVfx(THREE, scene, { accent, highlight, muted, ink });
    void detailed;
    const sparkBudget = Number.isFinite(sparkLimit)
      ? Math.max(0, Math.min(capacity * 8, Math.floor(sparkLimit)))
      : 0;
    if (effectRaceId !== race.raceId) {
      emission.clear();
      poses.clear();
      poseGlide.clear();
      travel.clear();
      featurePoses.clear();
      projectilePoses.clear();
      effectTime = 0;
      effectRaceId = race.raceId;
    }
    let sparkCount = 0,
      shieldCount = 0;
    effectTime += Math.max(0, Math.min(0.1, dt));
    const self = race.participants.find((driver) => driver.playerId === focusPlayerId);
    const neighbours = (race.nearby ?? [])
      .filter(
        (driver, i, all) =>
          driver.playerId !== focusPlayerId &&
          all.findIndex((other) => other.playerId === driver.playerId) === i,
      )
      .slice(0, Math.max(0, Math.min(neighbourCapacity, Math.floor(nearbyLimit) || 0)));
    const drivers = (
      focusPlayerId ? (self ? [self, ...neighbours] : []) : race.participants
    ).slice(0, capacity);
    present.clear();
    for (const driver of drivers) {
      present.add(driver.playerId);
    }
    for (const id of poses.keys())
      if (!present.has(id)) {
        poses.delete(id);
        poseGlide.forget(id);
        travel.delete(id);
        emission.delete(id);
      }
    for (const [id, sprite] of labels) {
      const playerId = id.slice(0, id.lastIndexOf(":"));
      if (!present.has(playerId)) disposeLabel(id, sprite);
    }
    rig.begin(dt);
    const tagged = new Set<THREE.Sprite>();
    // The followed kart comes first in chase view; its pose sizes nearby tags.
    const tagFrom = watchedPlayerId ?? focusPlayerId;
    // Last frame's pose until the loop reaches the followed kart this frame.
    let focusX = tagFrom ? poses.get(tagFrom)?.x : undefined,
      focusZ = tagFrom ? poses.get(tagFrom)?.z : undefined;
    let shadowCount = 0;
    for (let i = 0; i < drivers.length; i++) {
      const driver = drivers[i]!,
        previous = poses.get(driver.playerId),
        // A predicted kart is already smooth; easing it again would add lag.
        serverPose = {
          x: driver.x,
          z: driver.z,
          heading: driver.heading,
          ...(driver.height !== undefined ? { height: driver.height } : {}),
        },
        followed = driver.playerId === predictedPlayerId,
        jumped =
          previous !== undefined &&
          Math.hypot(serverPose.x - previous.x, serverPose.z - previous.z) > 8,
        pose = followed
          ? serverPose
          : reduced || !poseGlide.enabled || jumped
            ? smoothKartPose(previous ?? driver, serverPose, dt, reduced)
            : poseGlide.glide(driver, effectTime, reduced);
      if (!followed && (reduced || !poseGlide.enabled) && !jumped)
        poseGlide.glide(driver, effectTime, true);
      if (!followed && jumped) poseGlide.holdServerPose(driver, effectTime);
      poses.set(driver.playerId, pose);
      const height = pose.height ?? 0;
      const { x, z, heading } = pose,
        c = Math.cos(heading),
        s = Math.sin(heading);
      if (driver.playerId === tagFrom) {
        focusX = x;
        focusZ = z;
      }
      const moved = previous ? Math.hypot(x - previous.x, z - previous.z) : 0;
      const distance =
        moved < 8 && previous ? (x - previous.x) * c + (z - previous.z) * s : 0;
      const along = (moved < 8 ? (travel.get(driver.playerId) ?? 0) : 0) + distance;
      travel.set(driver.playerId, along);
      const yaw =
        previous && moved < 8 && dt > 0
          ? Math.atan2(
              Math.sin(heading - previous.heading),
              Math.cos(heading - previous.heading),
            ) / dt
          : 0;
      const chassis = vehiclePose(
        { speed: driver.speed, turnRate: driver.turnRate ?? yaw, travel: along },
        reduced,
      );
      place(bodies, i, x, 0.6 + height, z, -heading);
      if (shadowsOn) {
        const lift = Math.max(0.4, 1 - height * 0.15);
        place(shadows, shadowCount++, x, 0.14, z, -heading, 1.8 * lift, 1, 1.1 * lift);
      }
      transform.rotation.set(chassis.roll, -heading, 0, "YXZ");
      transform.updateMatrix();
      bodies.setMatrixAt(i, transform.matrix);
      place(noses, i, x + c * 1.25, 0.5 + height, z + s * 1.25, -heading);
      // The seat is now a backrest behind the driver.
      place(seats, i, x - c * 0.78, 1.05 + height, z - s * 0.78, -heading, 0.5, 1, 1.1);
      bodies.setColorAt(
        i,
        paints.get(driver.playerId) ?? (driver.number % 2 ? accent : highlight),
      );
      rig.place(
        driver.playerId,
        driver.number - 1,
        pose,
        {
          status: driver.status,
          drifting: driver.drifting,
          elapsedMs: race.elapsedMs,
          turnRate: driver.turnRate,
        },
        driver.number % 2 ? accent : highlight,
        driver.number % 2 ? highlight : accent,
        dt,
        reduced,
      );
      for (let j = 0; j < 4; j++) {
        const localX = j < 2 ? -0.75 : 0.75,
          localZ = j % 2 ? -0.78 : 0.78;
        place(
          wheels,
          i * 4 + j,
          x + c * localX - s * localZ,
          0.35 + height,
          z + s * localX + c * localZ,
          -heading,
        );
        transform.rotation.set(
          0,
          -heading + (j >= 2 ? chassis.steering : 0),
          chassis.wheelRotation,
          "YXZ",
        );
        transform.updateMatrix();
        wheels.setMatrixAt(i * 4 + j, transform.matrix);
      }
      if (
        race.powers?.effects.some(
          (e) => e.playerId === driver.playerId && e.shieldMs > 0,
        )
      )
        place(shields, shieldCount++, x, 0.9 + height, z, 0, 3.5, 3, 3.5);
      const active =
        driver.status === "RACING" && (driver.drifting || driver.boostRemainingMs > 0);
      const strength = driftStrength(emission.get(driver.playerId) ?? 0, active, dt);
      emission.set(driver.playerId, strength);
      if (strength > 0.01 && !effects) {
        const charged = driver.boostRemainingMs > 0 || driver.driftCharge >= 1;
        for (const spark of driftEffectDescription(
          effectTime + i * 0.17,
          strength,
          (driver.driftChargeMs ?? driver.driftCharge * 700) / 2400,
          driver.boostRemainingMs > 0,
          reduced,
        ).points.filter((_, index) => index % sparkStride === 0)) {
          if (sparkCount >= sparkBudget) break;
          place(
            sparks,
            sparkCount,
            x - c * spark.z - s * spark.x,
            0.22 + spark.y + height,
            z - s * spark.z + c * spark.x,
            -heading,
            spark.scale * 2.5,
            spark.scale * 0.6,
            spark.scale * 0.6,
          );
          sparks.setColorAt(sparkCount++, charged ? highlight : accent);
        }
      }
      // Everyone but you gets a tag: a name in chase view, a number on the map.
      const sprite = driver.playerId === tagFrom ? undefined : label(driver, !!tagFrom);
      if (sprite) {
        sprite.position.set(x, 3.8 + height, z);
        if (tagFrom) {
          // A kart right beside the camera would get a screen-filling tag;
          // shrink close tags so none grows past its size at a car length or so.
          const gap =
            focusX === undefined || focusZ === undefined
              ? kartTagFullSizeGap
              : Math.hypot(x - focusX, z - focusZ);
          const fit = kartTagScale(gap);
          sprite.scale.set(9 * fit, 2.25 * fit, 1);
        }
        sprite.visible = true;
        tagged.add(sprite);
      }
    }
    // A kart that left view, or the other view's tag, must not linger.
    for (const sprite of labels.values())
      if (!tagged.has(sprite)) sprite.visible = false;
    for (const value of [bodies, noses, seats]) {
      value.count = detailedVisible ? 0 : drivers.length;
      value.instanceMatrix.needsUpdate = true;
    }
    rig.end(present);
    shadows.count = shadowCount;
    shadows.instanceMatrix.needsUpdate = true;
    if (effects)
      vfxPool!.update({
        raceId: race.raceId,
        elapsedMs: race.elapsedMs,
        dt,
        tier: effects.tier,
        paused: effects.paused,
        reducedMotion: reduced,
        presentation: race.presentation,
        actors: drivers.map((driver) => {
          const pose = poses.get(driver.playerId)!;
          // Every course is flat; a sloped course would supply height and normal here.
          const ground = undefined as
            { y: number; normal?: [number, number, number] } | undefined;
          return {
            playerId: driver.playerId,
            contact: driver.contact,
            number: driver.number,
            x: pose.x,
            y: (ground?.y ?? 0) + (pose.height ?? 0),
            clearance: pose.height ?? 0,
            groundNormal: ground?.normal,
            z: pose.z,
            heading: pose.heading,
            speed: driver.speed,
            drifting: driver.drifting,
            boosting: driver.boostRemainingMs > 0,
            charge: driver.driftLevel ?? driver.driftCharge * 3,
            status: driver.status,
            surface: poly
              ? poly.surfaceAt(pose.x, pose.z) === "road"
                ? "road"
                : "dirt"
              : Math.abs(Math.hypot(pose.x, pose.z) - 42) > 8
                ? "dirt"
                : "road",
          } satisfies VfxActor;
        }),
      });
    wheels.count = detailedVisible ? 0 : drivers.length * 4;
    wheels.instanceMatrix.needsUpdate = true;
    let gliderCount = 0;
    for (const driver of drivers) {
      const pose = poses.get(driver.playerId);
      if (pose && (pose.height ?? 0) > 0.05)
        place(
          gliders,
          gliderCount++,
          pose.x,
          (pose.height ?? 0) + 2.8,
          pose.z,
          -pose.heading,
          1.5,
          0.08,
          6,
        );
    }
    gliders.count = gliderCount;
    gliders.instanceMatrix.needsUpdate = true;
    let featureCount = 0;
    if (race.courseEnabled)
      for (const feature of course) {
        const target = courseFeaturePose(feature, race.elapsedMs);
        const previous = featurePoses.get(feature.id) ?? target;
        const alpha = reduced ? 1 : 1 - Math.exp(-14 * Math.max(0, Math.min(0.1, dt)));
        const pose = {
          x: previous.x + (target.x - previous.x) * alpha,
          z: previous.z + (target.z - previous.z) * alpha,
        };
        featurePoses.set(feature.id, pose);
        const i = featureCount++;
        place(
          courseProps,
          i,
          pose.x,
          feature.kind === "ramp" ? 0.6 : feature.kind === "hazard" ? 0.5 : 0.1,
          pose.z,
          -feature.heading,
          feature.length / 0.65,
          (feature.kind === "hazard" ? 1 : 0.15) / 0.9,
          feature.width / 0.65,
        );
        if (feature.kind === "ramp") {
          transform.rotation.z = 0.22;
          transform.updateMatrix();
          courseProps.setMatrixAt(i, transform.matrix);
        }
        courseProps.setColorAt(
          i,
          feature.kind === "hazard"
            ? ink
            : feature.kind === "ramp"
              ? highlight
              : accent,
        );
      }
    courseProps.count = featureCount;
    courseProps.instanceMatrix.needsUpdate = true;
    if (courseProps.instanceColor) courseProps.instanceColor.needsUpdate = true;
    let boxCount = 0;
    for (const box of race.powers?.boxes ?? [])
      if (box.available)
        place(
          itemBoxes,
          boxCount++,
          box.x,
          1.1 + (reduced ? 0 : Math.sin(effectTime * 2) * 0.12),
          box.z,
          reduced ? Math.PI / 4 : effectTime,
          1.7,
          1.3,
          1.7,
        );
    let oilCount = 0;
    for (const oil of race.powers?.oils ?? [])
      place(oilSlicks, oilCount++, oil.x, 0.09, oil.z, 0, 3.5, 0.05, 3.5);
    itemBoxes.count = boxCount;
    oilSlicks.count = oilCount;
    const itemPoses =
      race.presentation?.version === 3 ? race.presentation.items.projectiles : [];
    const counts = { tennis: 0, bomb: 0, homing: 0 };
    let fuseCount = 0;
    const ids = new Set(itemPoses.slice(0, 64).map((item) => item.id));
    for (const id of projectilePoses.keys())
      if (!ids.has(id)) projectilePoses.delete(id);
    for (const item of itemPoses.slice(0, 64)) {
      const previous = projectilePoses.get(item.id) ?? item;
      const alpha = reduced ? 1 : 1 - Math.exp(-Math.max(0, Math.min(0.1, dt)) * 20);
      const pose = {
        x: previous.x + (item.x - previous.x) * alpha,
        z: previous.z + (item.z - previous.z) * alpha,
        height: previous.height + (item.height - previous.height) * alpha,
      };
      projectilePoses.set(item.id, pose);
      const groundY = 0;
      const size = item.kind === "homing" ? 5 : item.kind === "bomb" ? 1.1 : 0.8;
      place(
        projectileBatches[item.kind],
        counts[item.kind]++,
        pose.x,
        groundY + pose.height + 0.65,
        pose.z,
        0,
        size,
        size,
        size,
      );
      if (item.kind === "bomb")
        place(
          bombFuses,
          fuseCount++,
          pose.x,
          groundY + pose.height + 1.3,
          pose.z,
          0,
          0.3,
          0.3,
          0.3,
        );
    }
    for (const kind of ["tennis", "bomb", "homing"] as const) {
      projectileBatches[kind].count = counts[kind];
      projectileBatches[kind].instanceMatrix.needsUpdate = true;
    }
    bombFuses.count = fuseCount;
    bombFuses.instanceMatrix.needsUpdate = true;
    shields.count = shieldCount;
    for (const m of [itemBoxes, oilSlicks, shields])
      m.instanceMatrix.needsUpdate = true;
    sparks.count = sparkCount;
    sparks.instanceMatrix.needsUpdate = true;
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    // Marks and static props are created once. A theme change remounts the whole palette.
  }
  for (const value of instances) value.instanceMatrix.needsUpdate = true;
  return {
    scene,
    update,
    renderVfx(camera: THREE.Camera) {
      if (vfxPreset)
        vfx?.render(
          vfxActive ? vfxPool!.view() : { particles: [], skids: [] },
          camera,
          vfxPreset,
        );
    },
    vfxStats: () =>
      vfxPool?.stats() ?? {
        particles: 0,
        skids: 0,
        actors: 0,
        capacity: { particles: 0, skids: 0 },
        byKind: {} as Partial<Record<KartVfxKind, number>>,
      },
    resetVfx() {
      vfxPool?.reset();
    },
    pose: (playerId: string) => poses.get(playerId),
    /** Host switch for carrying other karts forward between room frames. */
    setGlide(enabled: boolean) {
      poseGlide.setEnabled(enabled);
    },
    /** The kart a spectator follows, or none for the overview. */
    setWatched(playerId: string | undefined) {
      watchedPlayerId = playerId;
    },
    /** The kart drawn from local prediction, which skips pose smoothing. */
    setPredicted(playerId: string | undefined) {
      predictedPlayerId = playerId;
    },
    /** Driver styles for the rig, and each racer's kart paint for the body. */
    setDrivers(
      next: ReadonlyMap<string, LobbyDriver>,
      url: (mediaId: string) => string,
    ) {
      rig.setDrivers(next, url);
      paintDrivers = next;
      paintFrom();
    },
    /** Kart shadows on or off; the caller decides from settings and detail. */
    setShadows(enabled: boolean) {
      shadowsOn = enabled;
    },
    /** Redraws kart paint from the colour-blind-safe palette, or the usual one. */
    setColourSafe(enabled: boolean) {
      if (enabled === colourSafe) return;
      colourSafe = enabled;
      paintFrom();
    },
    shadowCount: () => shadows.count,
    driverCounts: rig.counts,
    renderStats: () => ({ drivers: poses.size, detailed: detailedVisible }),
    dispose() {
      vfxPool?.dispose();
      vfx?.dispose();
      rig.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      instances.forEach((i) => i.dispose());
      emission.clear();
      poses.clear();
      poseGlide.clear();
      travel.clear();
      featurePoses.clear();
      labels.clear();
      scene.clear();
    },
  };
}

export {
  kartTagName,
  kartTagFullSizeGap,
  kartTagScale,
  trackside,
} from "./circuit-tags";
