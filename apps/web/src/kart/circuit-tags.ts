import * as THREE from "three";
import { raceTrack, type KartRaceView } from "@kart-party/game";

/** A nickname short enough for a tag over a kart. */
export function kartTagName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 12 ? `${trimmed.slice(0, 11)}…` : trimmed;
}

/** At this many units from the followed kart, or further, a tag is full size. */
export const kartTagFullSizeGap = 14;

/**
 * How big a chase-view tag is drawn, from 0.3 to 1, by its kart's distance from
 * the followed kart. A tag is a fixed-size sprite, so without this a kart right
 * beside the camera would carry a label that covers the phone screen.
 */
export function kartTagScale(gap: number): number {
  if (!Number.isFinite(gap)) return 1;
  return Math.max(0.3, Math.min(1, gap / kartTagFullSizeGap));
}

/**
 * Name/number tags floating over karts. Sprites are created lazily per
 * racer and view, and disposed when a racer leaves.
 */
export function createKartLabels(options: {
  scene: THREE.Scene;
  palette: {
    accent: THREE.Color;
    highlight: THREE.Color;
    ground: THREE.Color;
    ink: THREE.Color;
  };
  textures: Set<THREE.Texture>;
  materials: Set<THREE.Material>;
}) {
  const { scene, textures, materials } = options;
  const { accent, highlight, ground, ink } = options.palette;
  const labels = new Map<string, THREE.Sprite>();
  function disposeLabel(id: string, sprite: THREE.Sprite) {
    scene.remove(sprite);
    const mat = sprite.material;
    if (mat.map) {
      mat.map.dispose();
      textures.delete(mat.map);
    }
    mat.dispose();
    materials.delete(mat);
    labels.delete(id);
  }
  function label(driver: KartRaceView["participants"][number], named: boolean) {
    const key = `${driver.playerId}:${named ? "name" : "number"}`;
    const known = labels.get(key);
    if (known) return known;
    const canvas = document.createElement("canvas");
    // A chase-view tag carries the nickname; the map keeps the round number.
    const name = named ? kartTagName(driver.name) : "";
    canvas.width = named ? 256 : 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const edge = `#${driver.number % 2 ? accent.getHexString() : highlight.getHexString()}`;
    ctx.fillStyle = `#${ground.getHexString()}`;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (named) ctx.roundRect(4, 6, 248, 52, 26);
    else ctx.arc(32, 32, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `#${ink.getHexString()}`;
    ctx.textBaseline = "middle";
    if (named) {
      ctx.font = "bold 30px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${driver.number} ${name}`, 22, 34, 216);
    } else {
      ctx.font = "bold 34px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(driver.number), 32, 34);
    }
    const texture = new THREE.CanvasTexture(canvas);
    textures.add(texture);
    const material = new THREE.SpriteMaterial({ map: texture, depthTest: false });
    materials.add(material);
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(named ? 9 : 4.5, named ? 2.25 : 4.5, 1);
    scene.add(sprite);
    labels.set(key, sprite);
    return sprite;
  }
  return { labels, label, disposeLabel };
}

/**
 * Lawn spots for scenery: points well off the road on both sides of the route,
 * never on any road strip, so trees never block a racing line.
 */
export function trackside(
  poly: NonNullable<ReturnType<typeof raceTrack>>,
  count: number,
): [number, number][] {
  const spots: [number, number][] = [];
  const step = poly.route.lapLength / count;
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    const spot = poly.lanePoint(step * (i + 0.5), side * (poly.halfWidth + 9));
    const clear = poly.walls.every((wall) => {
      const dx = wall.bx - wall.ax,
        dz = wall.bz - wall.az,
        t = Math.max(
          0,
          Math.min(
            1,
            ((spot.x - wall.ax) * dx + (spot.z - wall.az) * dz) /
              (dx * dx + dz * dz || 1),
          ),
        );
      return Math.hypot(spot.x - (wall.ax + dx * t), spot.z - (wall.az + dz * t)) > 5;
    });
    if (clear && poly.surfaceAt(spot.x, spot.z) !== "road")
      spots.push([spot.x, spot.z]);
  }
  return spots;
}
