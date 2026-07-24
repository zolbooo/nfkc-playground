import * as THREE from 'three';
import { EquivalenceEntry } from '../lib/nfkc';

export const MAX_SATELLITES = 72;

const BACKGROUND = 0x05070f;
const CANONICAL_FRONT = new THREE.Color('#ffb454');
const CANONICAL_BACK = new THREE.Color('#54350c');
const PODIUM = new THREE.Vector3(9.5, 1.2, 8);

const RINGS = [
  { radius: 8.5, speed: 0.22, euler: new THREE.Euler(0.5, 0, 0.12) },
  { radius: 11.2, speed: -0.15, euler: new THREE.Euler(-0.32, 0, -0.3) },
  { radius: 14, speed: 0.1, euler: new THREE.Euler(0.16, 0, 0.55) },
];

const SPRITE_W = 2.35;
const SPRITE_H = 2.75;

interface SatelliteData {
  entry: EquivalenceEntry;
  ring: (typeof RINGS)[number];
  phase: number;
  born: number;
  spawn: THREE.Vector3;
  scale: number;
}

export interface CollapseController {
  setEntries(normalized: string, entries: EquivalenceEntry[]): void;
  setSelected(codePoint: number | null): void;
  dispose(): void;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  family: string,
  startSize: number,
  maxWidth: number,
): number {
  let size = startSize;
  ctx.font = `300 ${size}px ${family}`;
  while (size > 24 && ctx.measureText(text).width > maxWidth) {
    size -= 12;
    ctx.font = `300 ${size}px ${family}`;
  }
  return size;
}

/** White glyph on transparent background, tinted per-layer via material color. */
function createGlyphTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, text, `'Bodoni 72', 'Didot', Georgia, serif`, 400, 440);
  ctx.fillText(text, 256, 276);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

/* A star-atlas body: bare glyph with its catalog designation beneath — no card chrome. */
function createCardTexture(entry: EquivalenceEntry): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 300;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = entry.isSelf ? '#ffcf8f' : 'rgba(230, 236, 252, 0.95)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, entry.char, `'Bodoni 72', 'Didot', Georgia, serif`, 190, 230);
  ctx.fillText(entry.char, 128, 120);

  ctx.strokeStyle = entry.isSelf ? 'rgba(255, 180, 84, 0.55)' : 'rgba(130, 150, 205, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(108, 238);
  ctx.lineTo(148, 238);
  ctx.stroke();

  ctx.font = `24px 'SF Mono', Menlo, monospace`;
  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '3px';
  }
  ctx.fillStyle = entry.isSelf ? 'rgba(255, 180, 84, 0.9)' : 'rgba(150, 168, 220, 0.85)';
  ctx.fillText(entry.hex, 128, 272);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function randomSpawn(i: number): THREE.Vector3 {
  // Deterministic-ish scatter far outside the rings; varied by index.
  const a = i * 2.399963; // golden angle
  const y = Math.sin(i * 1.7) * 0.7;
  return new THREE.Vector3(Math.cos(a), y, Math.sin(a)).normalize().multiplyScalar(48);
}

export function createCollapseScene(
  container: HTMLElement,
  onSelect: (codePoint: number | null) => void,
): CollapseController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  scene.fog = new THREE.Fog(BACKGROUND, 34, 95);

  const camera = new THREE.PerspectiveCamera(
    45,
    container.clientWidth / Math.max(container.clientHeight, 1),
    0.1,
    200,
  );
  camera.position.set(0, 5, 31);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.domElement.className = 'cv-canvas';
  container.appendChild(renderer.domElement);

  // Starfield
  const starCount = 700;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const dir = new THREE.Vector3(
      Math.cos(i * 12.9898) * Math.sin(i * 78.233),
      Math.sin(i * 39.346) * 0.9,
      Math.cos(i * 94.673) * Math.sin(i * 12.9898),
    ).normalize();
    const radius = 55 + (Math.abs(Math.sin(i * 4.898)) * 55);
    dir.multiplyScalar(radius);
    starPositions.set([dir.x, dir.y, dir.z], i * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0x9fb0d8,
    size: 0.24,
    transparent: true,
    opacity: 0.75,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  const ringGroup = new THREE.Group();
  scene.add(ringGroup);

  const satelliteGroup = new THREE.Group();
  scene.add(satelliteGroup);

  const centerGroup = new THREE.Group();
  scene.add(centerGroup);

  const disposables: Array<{ dispose(): void }> = [];
  let sceneDisposables: Array<{ dispose(): void }> = [];
  disposables.push(starGeometry, starMaterial);

  const clock = new THREE.Clock();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(-2, -2);
  let hovered: THREE.Sprite | null = null;
  let selectedCodePoint: number | null = null;
  let pointerDownAt: { x: number; y: number } | null = null;
  let frameId = 0;
  let disposed = false;

  const buildRings = (visible: boolean) => {
    ringGroup.clear();
    if (!visible) {
      return;
    }
    RINGS.forEach((ring) => {
      const curve = new THREE.EllipseCurve(0, 0, ring.radius, ring.radius, 0, Math.PI * 2, false, 0);
      const points = curve
        .getPoints(160)
        .map((point) => new THREE.Vector3(point.x, 0, point.y));
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineDashedMaterial({
        color: 0x5b6ba2,
        transparent: true,
        opacity: 0.5,
        dashSize: 0.55,
        gapSize: 0.45,
      });
      const line = new THREE.LineLoop(geometry, material);
      line.computeLineDistances();
      line.rotation.copy(ring.euler);
      ringGroup.add(line);
      sceneDisposables.push(geometry, material);
    });
  };

  const buildCenter = (normalized: string) => {
    centerGroup.clear();
    if (!normalized) {
      return;
    }

    const texture = createGlyphTexture(normalized);
    sceneDisposables.push(texture);
    const geometry = new THREE.PlaneGeometry(6.4, 6.4);
    sceneDisposables.push(geometry);

    const layers = 14;
    for (let i = 0; i < layers; i += 1) {
      const t = i / (layers - 1);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        color: CANONICAL_BACK.clone().lerp(CANONICAL_FRONT, t),
      });
      sceneDisposables.push(material);
      const plane = new THREE.Mesh(geometry, material);
      plane.position.z = -1.5 + t * 1.5;
      plane.renderOrder = i;
      centerGroup.add(plane);
    }
  };

  const buildSatellites = (entries: EquivalenceEntry[]) => {
    satelliteGroup.clear();
    const now = clock.getElapsedTime();
    const shown = entries.slice(0, MAX_SATELLITES);

    shown.forEach((entry, i) => {
      const ring = RINGS[i % RINGS.length];
      const countInRing = Math.ceil(shown.length / RINGS.length);
      const indexInRing = Math.floor(i / RINGS.length);
      const texture = createCardTexture(entry);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
      sceneDisposables.push(texture, material);

      const sprite = new THREE.Sprite(material);
      const data: SatelliteData = {
        entry,
        ring,
        phase: (indexInRing / Math.max(countInRing, 1)) * Math.PI * 2 + (i % RINGS.length) * 0.7,
        born: now + i * 0.045,
        spawn: randomSpawn(i),
        scale: 1,
      };
      sprite.userData = data;
      sprite.visible = false;
      sprite.scale.set(SPRITE_W, SPRITE_H, 1);
      satelliteGroup.add(sprite);
    });
  };

  const orbitTarget = (data: SatelliteData, time: number, out: THREE.Vector3): THREE.Vector3 => {
    const angle = prefersReducedMotion()
      ? data.phase
      : data.phase + time * data.ring.speed;
    out.set(Math.cos(angle), 0, Math.sin(angle));
    out.multiplyScalar(data.ring.radius);
    out.applyEuler(data.ring.euler);
    return out;
  };

  const scratch = new THREE.Vector3();

  const animate = () => {
    if (disposed) {
      return;
    }
    frameId = requestAnimationFrame(animate);

    const time = clock.getElapsedTime();
    const reduced = prefersReducedMotion();

    if (!reduced) {
      camera.position.x = Math.sin(time * 0.06) * 1.4;
      camera.position.y = 5 + Math.sin(time * 0.045) * 0.6;
      camera.lookAt(0, 0, 0);
      stars.rotation.y = time * 0.004;
      centerGroup.rotation.y = Math.sin(time * 0.4) * 0.26;
      centerGroup.rotation.x = Math.sin(time * 0.27) * 0.07;
    }

    // Hover raycast
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(satelliteGroup.children, false);
    const nextHovered = (hits[0]?.object as THREE.Sprite | undefined) ?? null;
    if (nextHovered !== hovered) {
      hovered = nextHovered;
      renderer.domElement.style.cursor = hovered ? 'pointer' : 'default';
    }

    satelliteGroup.children.forEach((child) => {
      const sprite = child as THREE.Sprite;
      const data = sprite.userData as SatelliteData;

      if (time < data.born) {
        return;
      }
      if (!sprite.visible) {
        sprite.visible = true;
        sprite.position.copy(reduced ? orbitTarget(data, time, scratch) : data.spawn);
      }

      const isSelected = selectedCodePoint === data.entry.codePoint;
      const target = isSelected ? PODIUM : orbitTarget(data, time, scratch);
      sprite.position.lerp(target, reduced ? 1 : 0.08);

      const targetScale = isSelected ? 1.5 : sprite === hovered ? 1.18 : 1;
      data.scale += (targetScale - data.scale) * 0.16;
      sprite.scale.set(SPRITE_W * data.scale, SPRITE_H * data.scale, 1);
    });

    renderer.render(scene, camera);
  };

  const onPointerMove = (event: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  };

  const onPointerDown = (event: PointerEvent) => {
    pointerDownAt = { x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!pointerDownAt) {
      return;
    }
    const moved = Math.hypot(event.clientX - pointerDownAt.x, event.clientY - pointerDownAt.y);
    pointerDownAt = null;
    if (moved > 6) {
      return;
    }

    if (hovered) {
      const data = hovered.userData as SatelliteData;
      selectedCodePoint = data.entry.codePoint;
      onSelect(selectedCodePoint);
    } else {
      selectedCodePoint = null;
      onSelect(null);
    }
  };

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  const resizeObserver = new ResizeObserver(() => {
    const width = container.clientWidth;
    const height = Math.max(container.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  resizeObserver.observe(container);

  animate();

  return {
    setEntries(normalized: string, entries: EquivalenceEntry[]) {
      sceneDisposables.forEach((item) => item.dispose());
      sceneDisposables = [];
      selectedCodePoint = null;
      hovered = null;
      buildRings(entries.length > 0);
      buildCenter(normalized);
      buildSatellites(entries);
    },
    setSelected(codePoint: number | null) {
      selectedCodePoint = codePoint;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      sceneDisposables.forEach((item) => item.dispose());
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
