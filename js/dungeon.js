import * as THREE from 'three';
import { DUNGEON_BIOMES, TILE_SIZE } from './config.js';
import { getStoneTexture } from './textures.js';

export function createRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tile values: 0 = void/wall, 1 = floor, 2 = pillar/obstacle, 3 = exit portal floor
export function generateDungeonData(seed, floor = 1) {
  const rand = createRng(seed * 7919 + floor * 101);
  const width = 44;
  const height = 44;
  const grid = Array.from({ length: height }, () => new Uint8Array(width));
  const rooms = [];

  const carveRect = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x > 1 && x < width - 2 && y > 1 && y < height - 2) {
          grid[y][x] = 1;
        }
      }
    }
  };

  // Fixed chain of 5 rooms forming an exciting winding adventure
  const roomSpecs = [
    { cx: 8, cy: 35, w: 8, h: 8, type: 'spawn' },
    { cx: 19, cy: 33, w: 9, h: 8, type: 'combat' },
    { cx: 29, cy: 25, w: 9, h: 9, type: 'combat' },
    { cx: 16, cy: 19, w: 8, h: 8, type: 'treasure' },
    { cx: 33, cy: 10, w: 12, h: 11, type: 'boss' },
  ];

  // Add slight jitter so every seed feels fresh while guaranteeing clean non-overlap
  roomSpecs.forEach((spec, idx) => {
    const jx = idx === 0 || idx === 4 ? 0 : Math.floor((rand() - 0.5) * 3);
    const jy = idx === 0 || idx === 4 ? 0 : Math.floor((rand() - 0.5) * 3);
    const x = Math.max(2, Math.min(width - spec.w - 3, spec.cx - Math.floor(spec.w / 2) + jx));
    const y = Math.max(2, Math.min(height - spec.h - 3, spec.cy - Math.floor(spec.h / 2) + jy));
    carveRect(x, y, spec.w, spec.h);
    rooms.push({
      id: idx,
      type: spec.type,
      x,
      y,
      w: spec.w,
      h: spec.h,
      cx: x + spec.w / 2,
      cy: y + spec.h / 2,
    });
  });

  // Connect rooms with wide 3-tile corridors so co-op squads don't jam
  const connect = (a, b) => {
    let x = Math.floor(a.cx);
    let y = Math.floor(a.cy);
    const tx = Math.floor(b.cx);
    const ty = Math.floor(b.cy);
    while (x !== tx) {
      carveRect(x - 1, y - 1, 3, 3);
      x += Math.sign(tx - x);
    }
    while (y !== ty) {
      carveRect(x - 1, y - 1, 3, 3);
      y += Math.sign(ty - y);
    }
  };

  connect(rooms[0], rooms[1]);
  connect(rooms[1], rooms[2]);
  connect(rooms[2], rooms[3]);
  connect(rooms[2], rooms[4]);

  // Decorative tactical pillars inside combat & boss rooms
  const pillars = [];
  rooms.forEach((r) => {
    if (r.type === 'combat') {
      const px = Math.floor(r.cx) + (rand() > 0.5 ? 2 : -2);
      const py = Math.floor(r.cy) + (rand() > 0.5 ? 1 : -1);
      if (grid[py]?.[px] === 1) {
        grid[py][px] = 2;
        pillars.push({ x: px, y: py });
      }
    } else if (r.type === 'boss') {
      const offsets = [
        [-3, -3],
        [3, -3],
        [-3, 3],
        [3, 3],
      ];
      for (const [ox, oy] of offsets) {
        const px = Math.floor(r.cx) + ox;
        const py = Math.floor(r.cy) + oy;
        if (grid[py]?.[px] === 1) {
          grid[py][px] = 2;
          pillars.push({ x: px, y: py });
        }
      }
    }
  });

  // Torch placements near room corners
  const torches = [];
  rooms.forEach((r) => {
    torches.push(
      { x: (r.x + 0.6) * TILE_SIZE, z: (r.y + 0.6) * TILE_SIZE },
      { x: (r.x + r.w - 0.6) * TILE_SIZE, z: (r.y + r.h - 0.6) * TILE_SIZE }
    );
  });

  // Chest spawn positions
  const chests = [
    {
      id: `chest_treasure_${floor}`,
      x: rooms[3].cx * TILE_SIZE,
      z: rooms[3].cy * TILE_SIZE,
      tier: 'rare',
    },
    {
      id: `chest_combat_${floor}`,
      x: (rooms[1].x + rooms[1].w - 1.5) * TILE_SIZE,
      z: (rooms[1].y + 1.5) * TILE_SIZE,
      tier: 'common',
    },
  ];

  // Enemy wave blueprint (used by host/solo)
  const enemySpawns = [];
  const spawnCountScale = Math.min(5, Math.floor((floor - 1) * 0.7));

  const addRoomMobs = (room, count, pool) => {
    for (let i = 0; i < count; i++) {
      let ex = room.cx;
      let ez = room.cy;
      for (let tries = 0; tries < 10; tries++) {
        const gx = Math.floor(room.x + 1 + rand() * (room.w - 2));
        const gy = Math.floor(room.y + 1 + rand() * (room.h - 2));
        if (grid[gy]?.[gx] === 1) {
          ex = (gx + 0.5) * TILE_SIZE;
          ez = (gy + 0.5) * TILE_SIZE;
          break;
        }
      }
      const type = pool[Math.floor(rand() * pool.length)];
      enemySpawns.push({ type, x: ex, z: ez, roomId: room.id });
    }
  };

  addRoomMobs(rooms[1], 4 + spawnCountScale, ['zombie', 'zombie', 'skeleton']);
  addRoomMobs(rooms[2], 5 + spawnCountScale, ['zombie', 'skeleton', 'boomer']);
  addRoomMobs(rooms[3], 3 + Math.floor(spawnCountScale / 2), ['skeleton', 'boomer', 'zombie']);

  // Boss + 2 guards in room 4
  const bossRoom = rooms[4];
  enemySpawns.push({
    type: 'golem_boss',
    x: bossRoom.cx * TILE_SIZE,
    z: bossRoom.cy * TILE_SIZE,
    roomId: bossRoom.id,
  });
  addRoomMobs(bossRoom, 2 + Math.min(2, Math.floor(floor / 2)), ['skeleton', 'zombie']);

  const portalPos = {
    x: bossRoom.cx * TILE_SIZE,
    z: (bossRoom.y + 1.6) * TILE_SIZE,
  };

  const biome = DUNGEON_BIOMES[(floor - 1) % DUNGEON_BIOMES.length];

  return {
    seed,
    floor,
    biome,
    width,
    height,
    grid,
    rooms,
    pillars,
    torches,
    chests,
    enemySpawns,
    spawnPos: { x: rooms[0].cx * TILE_SIZE, z: rooms[0].cy * TILE_SIZE },
    portalPos,
  };
}

export function buildDungeonMesh(dungeon) {
  const group = new THREE.Group();
  const { width, height, grid, biome, torches, portalPos } = dungeon;

  const floorTexA = getStoneTexture(biome.floorA, 11, dungeon.floor % 3 === 1);
  const floorTexB = getStoneTexture(biome.floorB, 23, false);
  const wallTex = getStoneTexture(biome.wallSide, 37, dungeon.floor % 3 === 1);
  const wallTopTex = getStoneTexture(biome.wallTop, 41, false);

  const floorGeo = new THREE.BoxGeometry(TILE_SIZE, 0.5, TILE_SIZE);
  const wallGeo = new THREE.BoxGeometry(TILE_SIZE, 2.7, TILE_SIZE);
  const pillarGeo = new THREE.BoxGeometry(TILE_SIZE * 0.72, 2.9, TILE_SIZE * 0.72);

  const floorMatA = new THREE.MeshLambertMaterial({ map: floorTexA });
  const floorMatB = new THREE.MeshLambertMaterial({ map: floorTexB });
  const wallMats = [
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTopTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
  ];

  // Count floor & border walls for InstancedMesh (huge mobile GPU win!)
  const floorCoordsA = [];
  const floorCoordsB = [];
  const wallCoords = [];
  const pillarCoords = [];

  const hasAdjacentFloor = (gx, gy) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = grid[gy + dy]?.[gx + dx];
        if (t === 1 || t === 2) return true;
      }
    }
    return false;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = grid[y][x];
      if (cell === 1 || cell === 2) {
        if ((x + y) % 2 === 0) floorCoordsA.push([x, y]);
        else floorCoordsB.push([x, y]);
        if (cell === 2) pillarCoords.push([x, y]);
      } else if (hasAdjacentFloor(x, y)) {
        wallCoords.push([x, y]);
      }
    }
  }

  const dummy = new THREE.Object3D();

  const makeInstanced = (geo, mat, coords, yPos, castShadow, receiveShadow) => {
    if (coords.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, coords.length);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    coords.forEach(([x, y], i) => {
      dummy.position.set((x + 0.5) * TILE_SIZE, yPos, (y + 0.5) * TILE_SIZE);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    return mesh;
  };

  makeInstanced(floorGeo, floorMatA, floorCoordsA, -0.25, false, true);
  makeInstanced(floorGeo, floorMatB, floorCoordsB, -0.25, false, true);
  makeInstanced(wallGeo, wallMats, wallCoords, 1.35, true, true);
  makeInstanced(pillarGeo, wallMats, pillarCoords, 1.45, true, true);

  // Warm torches with flickering flame meshes (keep light count mobile-friendly)
  const stickGeo = new THREE.BoxGeometry(0.16, 0.9, 0.16);
  const stickMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
  const flameGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffae33 });

  const torchFlames = [];
  const torchLights = [];

  torches.forEach((t, idx) => {
    const post = new THREE.Mesh(stickGeo, stickMat);
    post.position.set(t.x, 0.45, t.z);
    group.add(post);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(t.x, 1.0, t.z);
    group.add(flame);
    torchFlames.push({ mesh: flame, phase: idx * 1.7 });

    // Only attach dynamic point lights to alternate torches to keep 60fps on mobile
    if (idx % 2 === 0) {
      const light = new THREE.PointLight(0xff9b38, 3.2, 11, 1.7);
      light.position.set(t.x, 1.4, t.z);
      group.add(light);
      torchLights.push({ light, base: 3.2, phase: idx * 2.1 });
    }
  });

  // Exit Portal (activates after boss defeat)
  const portalGroup = new THREE.Group();
  portalGroup.position.set(portalPos.x, 0, portalPos.z);

  const frameMat = new THREE.MeshLambertMaterial({ color: 0x2a2533 });
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.8, 0.45), frameMat);
  leftP.position.set(-1.1, 1.4, 0);
  const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.8, 0.45), frameMat);
  rightP.position.set(1.1, 1.4, 0);
  const topP = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.45, 0.45), frameMat);
  topP.position.set(0, 2.8, 0);

  const portalCoreMat = new THREE.MeshBasicMaterial({
    color: 0x38d67a,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const portalCore = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.4), portalCoreMat);
  portalCore.position.set(0, 1.35, 0);
  portalCore.visible = false;

  const portalLight = new THREE.PointLight(0x38d67a, 0, 10);
  portalLight.position.set(0, 1.5, 0);

  portalGroup.add(leftP, rightP, topP, portalCore, portalLight);
  group.add(portalGroup);

  return {
    group,
    torchFlames,
    torchLights,
    portalCore,
    portalLight,
  };
}

export function isWalkable(dungeon, wx, wz, radius = 0.42) {
  const checks = [
    [wx - radius, wz - radius],
    [wx + radius, wz - radius],
    [wx - radius, wz + radius],
    [wx + radius, wz + radius],
  ];
  for (const [px, pz] of checks) {
    const gx = Math.floor(px / TILE_SIZE);
    const gy = Math.floor(pz / TILE_SIZE);
    if (gx < 0 || gy < 0 || gx >= dungeon.width || gy >= dungeon.height) return false;
    if (dungeon.grid[gy][gx] !== 1) return false;
  }
  return true;
}

export function moveWithSlide(dungeon, pos, dx, dz, radius = 0.42) {
  let nx = pos.x + dx;
  let nz = pos.z + dz;
  if (isWalkable(dungeon, nx, pos.z, radius)) {
    pos.x = nx;
  }
  if (isWalkable(dungeon, pos.x, nz, radius)) {
    pos.z = nz;
  }
}
