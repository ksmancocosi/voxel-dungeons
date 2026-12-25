import * as THREE from 'three';
import { DUNGEON_BIOMES, TILE_SIZE } from './config.js';
import { getStoneTexture, getTerrainTexture } from './textures.js';

export function createRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tile values:
// 0 = wall/void, 1 = normal floor, 2 = pillar, 4 = lava hazard, 5 = wood bridge,
// 6 = bog/slow mud, 7 = locked secret gate (becomes 8 when unlocked), 8 = unlocked gold vault floor
export function generateDungeonData(seed, floor = 1) {
  const rand = createRng(seed * 7919 + floor * 101);
  const width = 84;
  const height = 84;
  const grid = Array.from({ length: height }, () => new Uint8Array(width));
  const rooms = [];

  const carveRect = (x0, y0, w, h, tile = 1) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x > 1 && x < width - 2 && y > 1 && y < height - 2) {
          grid[y][x] = tile;
        }
      }
    }
  };

  // Large 10-region layout built for 4-player co-op exploration, side wings, traps, and a sealed Secret Vault
  const roomSpecs = [
    { cx: 42, cy: 73, w: 12, h: 10, type: 'spawn' },         // 0: South Spawn Hall
    { cx: 42, cy: 58, w: 13, h: 10, type: 'combat' },        // 1: Outpost Courtyard (spikes)
    { cx: 42, cy: 42, w: 14, h: 12, type: 'hub' },           // 2: Grand Crossroads Plaza (connects W, E, N, Secret)
    { cx: 22, cy: 46, w: 13, h: 11, type: 'lava_hall' },     // 3: West Lava Rift (lava + bridges)
    { cx: 11, cy: 29, w: 12, h: 11, type: 'switch_west' },   // 4: West Rune Sanctum (Switch #1)
    { cx: 62, cy: 46, w: 13, h: 11, type: 'gauntlet' },      // 5: East Arrow & Bog Hall (dart turrets + bog)
    { cx: 72, cy: 29, w: 12, h: 11, type: 'switch_east' },   // 6: East Rune Sanctum (Switch #2)
    { cx: 42, cy: 27, w: 13, h: 10, type: 'north_trial' },   // 7: North Trial Hall (Switch #3 + mines)
    { cx: 42, cy: 11, w: 16, h: 13, type: 'boss' },          // 8: Grand Boss Arena
    { cx: 67, cy: 11, w: 12, h: 11, type: 'secret_vault' },  // 9: Hidden Golden Secret Vault (unlocked by 3 switches!)
  ];

  roomSpecs.forEach((spec, idx) => {
    const fixed = idx === 0 || idx === 2 || idx === 8 || idx === 9;
    const jx = fixed ? 0 : Math.floor((rand() - 0.5) * 3);
    const jy = fixed ? 0 : Math.floor((rand() - 0.5) * 3);
    const x = Math.max(2, Math.min(width - spec.w - 3, spec.cx - Math.floor(spec.w / 2) + jx));
    const y = Math.max(2, Math.min(height - spec.h - 3, spec.cy - Math.floor(spec.h / 2) + jy));
    carveRect(x, y, spec.w, spec.h, spec.type === 'secret_vault' ? 8 : 1);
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

  // Wide 4-tile corridors so 4-player squads never bottleneck
  const connect = (a, b, tile = 1) => {
    let x = Math.floor(a.cx);
    let y = Math.floor(a.cy);
    const tx = Math.floor(b.cx);
    const ty = Math.floor(b.cy);
    while (x !== tx) {
      carveRect(x - 1, y - 1, 4, 4, tile);
      x += Math.sign(tx - x);
    }
    while (y !== ty) {
      carveRect(x - 1, y - 1, 4, 4, tile);
      y += Math.sign(ty - y);
    }
  };

  connect(rooms[0], rooms[1]);
  connect(rooms[1], rooms[2]);
  connect(rooms[2], rooms[3]);
  connect(rooms[3], rooms[4]);
  connect(rooms[2], rooms[5]);
  connect(rooms[5], rooms[6]);
  connect(rooms[2], rooms[7]);
  connect(rooms[7], rooms[8]);
  // Loop side wings into north hall for fast team regrouping
  connect(rooms[4], rooms[7]);
  connect(rooms[6], rooms[7]);

  // Secret Vault corridor connected from East side of Boss Arena / East Sanctum, blocked by a 4-tile Sealed Gate!
  const vaultRoom = rooms[9];
  const eastSanctum = rooms[6];
  const gateTiles = [];
  {
    const gx = Math.floor(vaultRoom.cx);
    const startY = Math.floor(vaultRoom.y + vaultRoom.h);
    const endY = Math.floor(eastSanctum.y);
    for (let y = startY; y <= endY; y++) {
      for (let dx = -1; dx <= 2; dx++) {
        grid[y][gx + dx] = 1;
      }
    }
    // Place the sealed gate barrier across the vault entrance (2 rows thick so players cannot squeeze past)
    const gateY = startY + 1;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        grid[gateY + dy][gx + dx] = 7;
        gateTiles.push({ gx: gx + dx, gy: gateY + dy });
      }
    }
  }

  // Terrain features: Lava rifts + Wooden bridges + Bog slow zones
  const lavaRoom = rooms[3];
  {
    const midY = Math.floor(lavaRoom.cy);
    for (let x = lavaRoom.x + 1; x < lavaRoom.x + lavaRoom.w - 1; x++) {
      grid[midY - 1][x] = 4;
      grid[midY][x] = 4;
      grid[midY + 1][x] = 4;
    }
    // Two wooden bridges crossing the lava rift
    const bx1 = lavaRoom.x + 3;
    const bx2 = lavaRoom.x + lavaRoom.w - 5;
    [bx1, bx2].forEach((bx) => {
      for (let dy = -1; dy <= 1; dy++) {
        grid[midY + dy][bx] = 5;
        grid[midY + dy][bx + 1] = 5;
      }
    });
  }

  // Bog/slow mud patches in East Gauntlet, Crossroads corners, and North Trial
  const paintBog = (room, xOff, yOff, bw, bh) => {
    for (let y = room.y + yOff; y < room.y + yOff + bh; y++) {
      for (let x = room.x + xOff; x < room.x + xOff + bw; x++) {
        if (grid[y]?.[x] === 1) grid[y][x] = 6;
      }
    }
  };
  paintBog(rooms[5], 2, 2, 4, 4);
  paintBog(rooms[5], 7, 5, 4, 4);
  paintBog(rooms[7], 2, 2, 3, 5);
  paintBog(rooms[7], 8, 2, 3, 5);

  // Also add small lava pools inside the Grand Boss Arena edges for high-stakes dodging!
  const bossRoom = rooms[8];
  const bossLavaCorners = [
    [bossRoom.x + 1, bossRoom.y + 1],
    [bossRoom.x + bossRoom.w - 3, bossRoom.y + 1],
    [bossRoom.x + 1, bossRoom.y + bossRoom.h - 3],
    [bossRoom.x + bossRoom.w - 3, bossRoom.y + bossRoom.h - 3],
  ];
  bossLavaCorners.forEach(([lx, ly]) => {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (grid[ly + dy]?.[lx + dx] === 1) grid[ly + dy][lx + dx] = 4;
      }
    }
  });

  // Tactical pillars
  const pillars = [];
  const placePillar = (gx, gy) => {
    if (grid[gy]?.[gx] === 1) {
      grid[gy][gx] = 2;
      pillars.push({ x: gx, y: gy });
    }
  };
  // Crossroads & Boss pillars
  [
    [-3, -2],
    [3, -2],
    [-3, 2],
    [3, 2],
  ].forEach(([ox, oy]) => {
    placePillar(Math.floor(rooms[2].cx) + ox, Math.floor(rooms[2].cy) + oy);
    placePillar(Math.floor(bossRoom.cx) + ox + Math.sign(ox), Math.floor(bossRoom.cy) + oy + Math.sign(oy));
  });
  placePillar(Math.floor(rooms[1].cx) - 3, Math.floor(rooms[1].cy));
  placePillar(Math.floor(rooms[1].cx) + 3, Math.floor(rooms[1].cy));

  // 3 Ancient Rune Switches to unlock the Secret Golden Vault!
  const switches = [
    {
      id: 0,
      label: '西翼符文機關',
      x: rooms[4].cx * TILE_SIZE,
      z: (rooms[4].y + 2.5) * TILE_SIZE,
    },
    {
      id: 1,
      label: '東翼符文機關',
      x: rooms[6].cx * TILE_SIZE,
      z: (rooms[6].y + 2.5) * TILE_SIZE,
    },
    {
      id: 2,
      label: '北境試煉機關',
      x: rooms[7].cx * TILE_SIZE,
      z: rooms[7].cy * TILE_SIZE,
    },
  ];

  // Mechanical Hazards: Spike traps, Dart Turrets, Explosive Rune Mines
  const traps = [];
  const addSpike = (x, z, phase = 0) => traps.push({ kind: 'spike', x, z, phase });
  const addMine = (x, z) => traps.push({ kind: 'mine', x, z });
  const addTurret = (x, z, dirX, dirZ, interval = 2.6, phase = 0) =>
    traps.push({ kind: 'turret', x, z, dirX, dirZ, interval, phase });

  // Courtyard spikes
  addSpike((rooms[1].cx - 1.5) * TILE_SIZE, rooms[1].cy * TILE_SIZE, 0);
  addSpike((rooms[1].cx + 1.5) * TILE_SIZE, rooms[1].cy * TILE_SIZE, 1.4);
  addSpike(rooms[1].cx * TILE_SIZE, (rooms[1].cy - 2) * TILE_SIZE, 2.2);

  // Hub & North trial mines + spikes
  addMine((rooms[2].cx - 2.5) * TILE_SIZE, (rooms[2].cy + 2.2) * TILE_SIZE);
  addMine((rooms[2].cx + 2.5) * TILE_SIZE, (rooms[2].cy - 2.2) * TILE_SIZE);
  addSpike((rooms[7].cx - 2) * TILE_SIZE, (rooms[7].cy + 2.2) * TILE_SIZE, 0.5);
  addSpike((rooms[7].cx + 2) * TILE_SIZE, (rooms[7].cy - 2.2) * TILE_SIZE, 1.9);
  addMine((rooms[7].cx + 2.4) * TILE_SIZE, (rooms[7].cy + 1.8) * TILE_SIZE);
  addMine((rooms[4].cx - 2) * TILE_SIZE, (rooms[4].cy + 2) * TILE_SIZE);

  // East Gauntlet & North Trial Dart Turrets firing across rooms
  addTurret((rooms[5].x + 0.8) * TILE_SIZE, (rooms[5].cy - 2.5) * TILE_SIZE, 1, 0, 2.4, 0);
  addTurret((rooms[5].x + rooms[5].w - 0.8) * TILE_SIZE, (rooms[5].cy + 2.5) * TILE_SIZE, -1, 0, 2.4, 1.2);
  addTurret((rooms[7].x + 0.8) * TILE_SIZE, (rooms[7].cy - 1) * TILE_SIZE, 1, 0, 2.7, 0.7);
  addTurret((rooms[6].x + rooms[6].w - 0.8) * TILE_SIZE, rooms[6].cy * TILE_SIZE, -1, 0, 2.9, 0.3);

  // Torches placed cleanly in room corners
  const torches = [];
  rooms.forEach((r) => {
    torches.push(
      { x: (r.x + 0.7) * TILE_SIZE, z: (r.y + 0.7) * TILE_SIZE },
      { x: (r.x + r.w - 0.7) * TILE_SIZE, z: (r.y + r.h - 0.7) * TILE_SIZE }
    );
  });

  // Regular chests + 3 Ultra-Reward Secret Vault Chests!
  const chests = [
    { id: `chest_hub_${floor}`, x: (rooms[2].x + 2) * TILE_SIZE, z: (rooms[2].y + 2) * TILE_SIZE, tier: 'common' },
    { id: `chest_west_${floor}`, x: (rooms[4].x + 2) * TILE_SIZE, z: (rooms[4].y + rooms[4].h - 2) * TILE_SIZE, tier: 'rare' },
    { id: `chest_east_${floor}`, x: (rooms[6].x + rooms[6].w - 2) * TILE_SIZE, z: (rooms[6].y + rooms[6].h - 2) * TILE_SIZE, tier: 'rare' },
    { id: `chest_north_${floor}`, x: (rooms[7].x + rooms[7].w - 2) * TILE_SIZE, z: (rooms[7].y + 2) * TILE_SIZE, tier: 'rare' },
    // Secret Vault Jackpot Chests!
    { id: `vault_left_${floor}`, x: (vaultRoom.cx - 2.6) * TILE_SIZE, z: (vaultRoom.y + 2.6) * TILE_SIZE, tier: 'vault' },
    { id: `vault_mid_${floor}`, x: vaultRoom.cx * TILE_SIZE, z: (vaultRoom.y + 2.2) * TILE_SIZE, tier: 'vault_mythic' },
    { id: `vault_right_${floor}`, x: (vaultRoom.cx + 2.6) * TILE_SIZE, z: (vaultRoom.y + 2.6) * TILE_SIZE, tier: 'vault' },
  ];

  // Rich enemy waves across the huge 84x84 dungeon (~48+ enemies + Secret Vault guard + Boss!)
  const enemySpawns = [];
  const scaleAdd = Math.min(6, Math.floor((floor - 1) * 1.1));

  const addRoomMobs = (room, count, pool) => {
    for (let i = 0; i < count; i++) {
      let ex = room.cx * TILE_SIZE;
      let ez = room.cy * TILE_SIZE;
      for (let tries = 0; tries < 14; tries++) {
        const gx = Math.floor(room.x + 1 + rand() * (room.w - 2));
        const gy = Math.floor(room.y + 1 + rand() * (room.h - 2));
        const cell = grid[gy]?.[gx];
        if (cell === 1 || cell === 6 || cell === 8) {
          ex = (gx + 0.5) * TILE_SIZE;
          ez = (gy + 0.5) * TILE_SIZE;
          break;
        }
      }
      const type = pool[Math.floor(rand() * pool.length)];
      enemySpawns.push({ type, x: ex, z: ez, roomId: room.id });
    }
  };

  addRoomMobs(rooms[1], 7 + scaleAdd, ['zombie', 'zombie', 'skeleton']);
  addRoomMobs(rooms[2], 9 + scaleAdd, ['zombie', 'skeleton', 'boomer']);
  addRoomMobs(rooms[3], 7 + scaleAdd, ['skeleton', 'boomer', 'zombie']);
  addRoomMobs(rooms[4], 6 + Math.floor(scaleAdd * 0.7), ['zombie', 'skeleton', 'boomer']);
  addRoomMobs(rooms[5], 8 + scaleAdd, ['skeleton', 'zombie', 'boomer']);
  addRoomMobs(rooms[6], 6 + Math.floor(scaleAdd * 0.7), ['skeleton', 'boomer', 'zombie']);
  addRoomMobs(rooms[7], 8 + scaleAdd, ['zombie', 'skeleton', 'boomer']);

  // Boss + guards in Grand Boss Arena
  enemySpawns.push({
    type: 'golem_boss',
    x: bossRoom.cx * TILE_SIZE,
    z: bossRoom.cy * TILE_SIZE,
    roomId: bossRoom.id,
  });
  addRoomMobs(bossRoom, 6 + Math.min(4, floor), ['skeleton', 'zombie', 'boomer']);

  // Secret Vault elite ambush guards
  addRoomMobs(vaultRoom, 4, ['skeleton', 'boomer']);

  const portalPos = {
    x: bossRoom.cx * TILE_SIZE,
    z: (bossRoom.y + 1.8) * TILE_SIZE,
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
    switches,
    traps,
    gateTiles,
    enemySpawns,
    spawnPos: { x: rooms[0].cx * TILE_SIZE, z: rooms[0].cy * TILE_SIZE },
    portalPos,
  };
}

export function buildDungeonMesh(dungeon) {
  const group = new THREE.Group();
  const { width, height, grid, biome, torches, portalPos, rooms, gateTiles } = dungeon;

  const floorTexA = getStoneTexture(biome.floorA, 11 + dungeon.floor, biome.style);
  const floorTexB = getStoneTexture(biome.floorB, 23 + dungeon.floor, biome.style);
  const wallTex = getStoneTexture(biome.wallSide, 37 + dungeon.floor, biome.style);
  const wallTopTex = getStoneTexture(biome.wallTop, 41 + dungeon.floor, biome.style);
  const lavaTex = getTerrainTexture('lava');
  const bridgeTex = getTerrainTexture('bridge');
  const bogTex = getTerrainTexture('bog');
  const vaultTex = getTerrainTexture('vault');

  const floorGeo = new THREE.BoxGeometry(TILE_SIZE, 0.5, TILE_SIZE);
  const lavaGeo = new THREE.BoxGeometry(TILE_SIZE, 0.34, TILE_SIZE);
  const bridgeGeo = new THREE.BoxGeometry(TILE_SIZE, 0.14, TILE_SIZE);
  const wallGeo = new THREE.BoxGeometry(TILE_SIZE, 2.8, TILE_SIZE);
  const pillarGeo = new THREE.BoxGeometry(TILE_SIZE * 0.72, 3.0, TILE_SIZE * 0.72);
  const capGeo = new THREE.BoxGeometry(TILE_SIZE * 0.88, 0.28, TILE_SIZE * 0.88);

  const floorMatA = new THREE.MeshLambertMaterial({ map: floorTexA });
  const floorMatB = new THREE.MeshLambertMaterial({ map: floorTexB });
  const lavaMat = new THREE.MeshBasicMaterial({ map: lavaTex });
  const bridgeMat = new THREE.MeshLambertMaterial({ map: bridgeTex });
  const bogMat = new THREE.MeshLambertMaterial({ map: bogTex });
  const vaultMat = new THREE.MeshLambertMaterial({ map: vaultTex });
  const wallMats = [
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTopTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
    new THREE.MeshLambertMaterial({ map: wallTex }),
  ];

  const floorCoordsA = [];
  const floorCoordsB = [];
  const lavaCoords = [];
  const bridgeCoords = [];
  const bogCoords = [];
  const vaultCoords = [];
  const wallCoords = [];
  const pillarCoords = [];

  const isOpenTile = (t) => t === 1 || t === 2 || t === 4 || t === 5 || t === 6 || t === 7 || t === 8;

  const hasAdjacentFloor = (gx, gy) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (isOpenTile(grid[gy + dy]?.[gx + dx])) return true;
      }
    }
    return false;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = grid[y][x];
      if (cell === 1 || cell === 2 || cell === 7) {
        if ((x + y) % 2 === 0) floorCoordsA.push([x, y]);
        else floorCoordsB.push([x, y]);
        if (cell === 2) pillarCoords.push([x, y]);
      } else if (cell === 4) {
        lavaCoords.push([x, y]);
      } else if (cell === 5) {
        lavaCoords.push([x, y]);
        bridgeCoords.push([x, y]);
      } else if (cell === 6) {
        bogCoords.push([x, y]);
      } else if (cell === 8) {
        vaultCoords.push([x, y]);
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
  makeInstanced(lavaGeo, lavaMat, lavaCoords, -0.34, false, false);
  makeInstanced(bridgeGeo, bridgeMat, bridgeCoords, -0.02, true, true);
  makeInstanced(floorGeo, bogMat, bogCoords, -0.29, false, true);
  makeInstanced(floorGeo, vaultMat, vaultCoords, -0.25, false, true);
  makeInstanced(wallGeo, wallMats, wallCoords, 1.4, true, true);
  makeInstanced(pillarGeo, wallMats, pillarCoords, 1.5, true, true);
  makeInstanced(capGeo, new THREE.MeshLambertMaterial({ map: wallTopTex }), pillarCoords, 2.95, true, true);

  // Movable Sealed Secret Vault Gate (drops down into ground when all 3 rune switches are triggered!)
  const gateGroup = new THREE.Group();
  const gateBarMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c38,
    emissive: 0xd99b26,
    emissiveIntensity: 0.32,
    metalness: 0.45,
    roughness: 0.4,
  });
  gateTiles.forEach(({ gx, gy }) => {
    const block = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE * 0.96, 2.8, TILE_SIZE * 0.96), gateBarMat);
    block.position.set((gx + 0.5) * TILE_SIZE, 1.4, (gy + 0.5) * TILE_SIZE);
    block.castShadow = true;
    gateGroup.add(block);
  });
  group.add(gateGroup);

  // Decorative carpets in Spawn, Crossroads Hub, Boss Arena & Secret Vault
  const carpetMat = new THREE.MeshLambertMaterial({ color: biome.carpet });
  const goldTrimMat = new THREE.MeshLambertMaterial({ color: 0xd9a845 });
  rooms.forEach((r) => {
    if (r.type === 'spawn' || r.type === 'hub' || r.type === 'boss') {
      const cw = (r.w - 4.2) * TILE_SIZE;
      const cd = (r.h - 4.2) * TILE_SIZE;
      const border = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.45, 0.04, cd + 0.45), goldTrimMat);
      border.position.set(r.cx * TILE_SIZE, 0.02, r.cy * TILE_SIZE);
      border.receiveShadow = true;
      const rug = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.05, cd), carpetMat);
      rug.position.set(r.cx * TILE_SIZE, 0.03, r.cy * TILE_SIZE);
      rug.receiveShadow = true;
      group.add(border, rug);
    }
  });

  // Torches (capped dynamic point lights for smooth mobile GPU performance)
  const baseGeo = new THREE.BoxGeometry(0.42, 0.22, 0.42);
  const baseMat = new THREE.MeshLambertMaterial({ color: 0x3b3533 });
  const stickGeo = new THREE.BoxGeometry(0.16, 1.0, 0.16);
  const stickMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
  const flameGeo = new THREE.BoxGeometry(0.26, 0.28, 0.26);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb338 });
  const coreGeo = new THREE.BoxGeometry(0.14, 0.16, 0.14);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });

  const torchFlames = [];
  const torchLights = [];

  torches.forEach((t, idx) => {
    const pedestal = new THREE.Mesh(baseGeo, baseMat);
    pedestal.position.set(t.x, 0.11, t.z);
    const post = new THREE.Mesh(stickGeo, stickMat);
    post.position.set(t.x, 0.6, t.z);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(t.x, 1.18, t.z);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0, 0.04, 0);
    flame.add(core);
    group.add(pedestal, post, flame);
    torchFlames.push({ mesh: flame, phase: idx * 1.7 });

    if (idx % 4 === 0) {
      const light = new THREE.PointLight(0xffa042, 3.4, 14, 1.6);
      light.position.set(t.x, 1.65, t.z);
      group.add(light);
      torchLights.push({ light, base: 3.4, phase: idx * 2.1 });
    }
  });

  // Ambient floating dungeon motes spread across all 10 rooms
  const moteCount = 140;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const rm = rooms[i % rooms.length];
    motePositions[i * 3] = (rm.x + Math.random() * rm.w) * TILE_SIZE;
    motePositions[i * 3 + 1] = 0.5 + Math.random() * 3.8;
    motePositions[i * 3 + 2] = (rm.y + Math.random() * rm.h) * TILE_SIZE;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    color: biome.particle || 0xffd27a,
    size: 0.18,
    transparent: true,
    opacity: 0.72,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // Exit Portal
  const portalGroup = new THREE.Group();
  portalGroup.position.set(portalPos.x, 0, portalPos.z);

  const frameMat = new THREE.MeshLambertMaterial({ color: 0x262130 });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0xe3b84b });
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.9, 0.48), frameMat);
  leftP.position.set(-1.15, 1.45, 0);
  const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.9, 0.48), frameMat);
  rightP.position.set(1.15, 1.45, 0);
  const topP = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.48, 0.5), frameMat);
  topP.position.set(0, 2.9, 0);
  const crownGem = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.58), trimMat);
  crownGem.position.set(0, 3.15, 0);

  const portalCoreMat = new THREE.MeshBasicMaterial({
    color: 0x38e882,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const portalCore = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.45), portalCoreMat);
  portalCore.position.set(0, 1.38, 0);
  portalCore.visible = false;

  const portalLight = new THREE.PointLight(0x38e882, 0, 11);
  portalLight.position.set(0, 1.5, 0);

  portalGroup.add(leftP, rightP, topP, crownGem, portalCore, portalLight);
  group.add(portalGroup);

  return {
    group,
    gateGroup,
    torchFlames,
    torchLights,
    motes,
    portalCore,
    portalLight,
  };
}

export function getTerrainAt(dungeon, wx, wz) {
  const gx = Math.floor(wx / TILE_SIZE);
  const gy = Math.floor(wz / TILE_SIZE);
  if (gx < 0 || gy < 0 || gx >= dungeon.width || gy >= dungeon.height) return 0;
  return dungeon.grid[gy][gx];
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
    const cell = dungeon.grid[gy][gx];
    // Walkable: floor(1), lava(4 - hurts!), bridge(5), bog(6 - slows!), unlocked vault(8)
    // Blocked: wall(0), pillar(2), locked secret gate(7)
    if (cell !== 1 && cell !== 4 && cell !== 5 && cell !== 6 && cell !== 8) return false;
  }
  return true;
}

export function moveWithSlide(dungeon, pos, dx, dz, radius = 0.42) {
  const nx = pos.x + dx;
  const nz = pos.z + dz;
  if (isWalkable(dungeon, nx, pos.z, radius)) pos.x = nx;
  if (isWalkable(dungeon, pos.x, nz, radius)) pos.z = nz;
}
