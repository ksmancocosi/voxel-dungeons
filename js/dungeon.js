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
  const rawGrid = Array.from({ length: height }, () => new Uint8Array(width));
  const rawRooms = [];

  const carveRect = (x0, y0, w, h, tile = 1) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        if (x > 1 && x < width - 2 && y > 1 && y < height - 2) {
          rawGrid[y][x] = tile;
        }
      }
    }
  };

  // 4 genuinely distinct 10-room dungeon archetypes so every floor feels fresh
  const archetypes = [
    {
      name: '雙翼宮殿',
      specs: [
        { cx: 42, cy: 73, w: 12, h: 10, role: 'spawn' },
        { cx: 42, cy: 58, w: 13, h: 10, role: 'combat' },
        { cx: 42, cy: 42, w: 14, h: 12, role: 'hub' },
        { cx: 22, cy: 46, w: 13, h: 11, role: 'wing_a' },
        { cx: 11, cy: 29, w: 12, h: 11, role: 'switch_a' },
        { cx: 62, cy: 46, w: 13, h: 11, role: 'wing_b' },
        { cx: 72, cy: 29, w: 12, h: 11, role: 'switch_b' },
        { cx: 42, cy: 27, w: 13, h: 10, role: 'switch_c' },
        { cx: 42, cy: 11, w: 16, h: 12, role: 'boss' },
        { cx: 70, cy: 11, w: 12, h: 11, role: 'secret_vault' },
      ],
      edges: [
        [0, 1, 'auto'],
        [1, 2, 'auto'],
        [2, 3, 'x'],
        [3, 4, 'y'],
        [2, 5, 'x'],
        [5, 6, 'y'],
        [2, 7, 'auto'],
        [7, 8, 'auto'],
        [4, 7, 'x'],
        [6, 7, 'x'],
      ],
      vaultAnchor: 6,
      switchRooms: [4, 6, 7],
    },
    {
      name: '蛇形迷宮',
      specs: [
        { cx: 13, cy: 73, w: 12, h: 10, role: 'spawn' },
        { cx: 37, cy: 72, w: 13, h: 10, role: 'combat' },
        { cx: 64, cy: 70, w: 14, h: 11, role: 'wing_a' },
        { cx: 72, cy: 49, w: 12, h: 11, role: 'switch_a' },
        { cx: 46, cy: 48, w: 14, h: 12, role: 'hub' },
        { cx: 18, cy: 48, w: 13, h: 11, role: 'wing_b' },
        { cx: 14, cy: 27, w: 12, h: 11, role: 'switch_b' },
        { cx: 42, cy: 27, w: 13, h: 10, role: 'switch_c' },
        { cx: 68, cy: 25, w: 16, h: 13, role: 'boss' },
        { cx: 42, cy: 10, w: 12, h: 10, role: 'secret_vault' },
      ],
      edges: [
        [0, 1, 'x'],
        [1, 2, 'x'],
        [2, 3, 'y'],
        [3, 4, 'x'],
        [4, 5, 'x'],
        [5, 6, 'y'],
        [6, 7, 'x'],
        [7, 8, 'x'],
        [1, 4, 'y'],
      ],
      vaultAnchor: 7,
      switchRooms: [3, 6, 7],
    },
    {
      name: '雙環迴廊',
      specs: [
        { cx: 42, cy: 73, w: 12, h: 10, role: 'spawn' },
        { cx: 15, cy: 59, w: 13, h: 10, role: 'wing_a' },
        { cx: 13, cy: 38, w: 12, h: 10, role: 'switch_a' },
        { cx: 18, cy: 19, w: 13, h: 10, role: 'combat' },
        { cx: 69, cy: 59, w: 13, h: 10, role: 'wing_b' },
        { cx: 71, cy: 38, w: 12, h: 10, role: 'switch_b' },
        { cx: 68, cy: 24, w: 12, h: 10, role: 'combat2' },
        { cx: 42, cy: 42, w: 14, h: 12, role: 'switch_c' },
        { cx: 42, cy: 12, w: 16, h: 12, role: 'boss' },
        { cx: 68, cy: 9, w: 12, h: 9, role: 'secret_vault' },
      ],
      edges: [
        [0, 1, 'x'],
        [1, 2, 'y'],
        [2, 3, 'y'],
        [3, 8, 'x'],
        [0, 4, 'x'],
        [4, 5, 'y'],
        [5, 6, 'y'],
        [6, 8, 'x'],
        [2, 7, 'x'],
        [5, 7, 'x'],
        [0, 7, 'y'],
      ],
      vaultAnchor: 6,
      switchRooms: [2, 5, 7],
    },
    {
      name: '十字遺跡',
      specs: [
        { cx: 15, cy: 73, w: 12, h: 10, role: 'spawn' },
        { cx: 42, cy: 50, w: 15, h: 12, role: 'hub' },
        { cx: 14, cy: 48, w: 12, h: 11, role: 'wing_a' },
        { cx: 14, cy: 24, w: 12, h: 11, role: 'switch_a' },
        { cx: 70, cy: 50, w: 12, h: 11, role: 'wing_b' },
        { cx: 70, cy: 72, w: 12, h: 11, role: 'switch_b' },
        { cx: 42, cy: 73, w: 12, h: 10, role: 'combat' },
        { cx: 42, cy: 28, w: 13, h: 10, role: 'switch_c' },
        { cx: 42, cy: 11, w: 16, h: 12, role: 'boss' },
        { cx: 70, cy: 21, w: 12, h: 11, role: 'secret_vault' },
      ],
      edges: [
        [0, 6, 'x'],
        [6, 1, 'y'],
        [1, 2, 'x'],
        [2, 3, 'y'],
        [3, 7, 'x'],
        [1, 4, 'x'],
        [4, 5, 'y'],
        [6, 5, 'x'],
        [1, 7, 'y'],
        [7, 8, 'y'],
      ],
      vaultAnchor: 4,
      switchRooms: [3, 5, 7],
    },
  ];

  const arch = archetypes[Math.floor(rand() * archetypes.length)];

  // Carve rooms with subtle jitter (keep vault & its anchor cleanly aligned so the gate seals tightly)
  arch.specs.forEach((spec, idx) => {
    const keepAligned =
      idx === 0 || idx === 8 || idx === 9 || idx === arch.vaultAnchor;
    const jx = keepAligned ? 0 : Math.floor((rand() - 0.5) * 4);
    const jy = keepAligned ? 0 : Math.floor((rand() - 0.5) * 4);
    const x = Math.max(3, Math.min(width - spec.w - 4, spec.cx - Math.floor(spec.w / 2) + jx));
    const y = Math.max(3, Math.min(height - spec.h - 4, spec.cy - Math.floor(spec.h / 2) + jy));
    carveRect(x, y, spec.w, spec.h, spec.role === 'secret_vault' ? 8 : 1);
    rawRooms.push({
      id: idx,
      type: spec.role,
      x,
      y,
      w: spec.w,
      h: spec.h,
      cx: x + spec.w / 2,
      cy: y + spec.h / 2,
    });
  });

  // Wide 4-tile corridors; supports horizontal-first, vertical-first, or random bend + records corridor patrol midpoints
  const corridorPatrolSpots = [];
  const connect = (a, b, bend = 'auto', tile = 1) => {
    let x = Math.floor(a.cx);
    let y = Math.floor(a.cy);
    const tx = Math.floor(b.cx);
    const ty = Math.floor(b.cy);
    const horizFirst = bend === 'x' ? true : bend === 'y' ? false : rand() < 0.5;
    const pathPts = [];
    const stepX = () => {
      while (x !== tx) {
        carveRect(x - 1, y - 1, 4, 4, tile);
        pathPts.push({ gx: x, gy: y });
        x += Math.sign(tx - x);
      }
    };
    const stepY = () => {
      while (y !== ty) {
        carveRect(x - 1, y - 1, 4, 4, tile);
        pathPts.push({ gx: x, gy: y });
        y += Math.sign(ty - y);
      }
    };
    if (horizFirst) {
      stepX();
      stepY();
    } else {
      stepY();
      stepX();
    }
    if (a.id !== 0 && b.id !== 0 && pathPts.length >= 6) {
      const mid = pathPts[Math.floor(pathPts.length * 0.5)];
      corridorPatrolSpots.push(mid);
    }
  };

  arch.edges.forEach(([aIdx, bIdx, bend]) => {
    connect(rawRooms[aIdx], rawRooms[bIdx], bend);
  });

  // Connect Secret Vault (room 9) vertically from its anchor room and place a 2-row Sealed Gate across the doorway
  const vaultRoom = rawRooms[9];
  const anchorRoom = rawRooms[arch.vaultAnchor];
  const rawGateTiles = [];
  {
    const gx = Math.floor(vaultRoom.cx);
    const startY = Math.floor(vaultRoom.y + vaultRoom.h);
    const endY = Math.floor(anchorRoom.y);
    const lo = Math.min(startY, endY);
    const hi = Math.max(startY, endY);
    for (let y = lo; y <= hi; y++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (rawGrid[y]?.[gx + dx] !== 8) {
          rawGrid[y][gx + dx] = 1;
        }
      }
    }
    const gateY = startY + 1;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        rawGrid[gateY + dy][gx + dx] = 7;
        rawGateTiles.push({ gx: gx + dx, gy: gateY + dy });
      }
    }
  }

  // Randomly assign terrain themes across combat/wing/switch rooms (never spawn/boss/vault)
  const themeCandidates = rawRooms.filter(
    (r) => r.id !== 0 && r.id !== 8 && r.id !== 9
  );
  for (let i = themeCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [themeCandidates[i], themeCandidates[j]] = [themeCandidates[j], themeCandidates[i]];
  }

  const lavaRooms = themeCandidates.slice(0, 2);
  const bogRooms = themeCandidates.slice(2, 4);
  const gauntletRooms = themeCandidates.slice(4, 7);

  // Paint Lava Rifts + 2 safe Wooden Bridges in selected lava rooms
  lavaRooms.forEach((rm) => {
    const verticalCut = rand() < 0.45;
    if (!verticalCut) {
      const midY = Math.floor(rm.cy);
      for (let x = rm.x + 1; x < rm.x + rm.w - 1; x++) {
        if (rawGrid[midY - 1]?.[x] === 1) rawGrid[midY - 1][x] = 4;
        if (rawGrid[midY]?.[x] === 1) rawGrid[midY][x] = 4;
        if (rawGrid[midY + 1]?.[x] === 1) rawGrid[midY + 1][x] = 4;
      }
      const bx1 = rm.x + 2;
      const bx2 = rm.x + rm.w - 4;
      [bx1, bx2].forEach((bx) => {
        for (let dy = -1; dy <= 1; dy++) {
          if (rawGrid[midY + dy]?.[bx] === 4) rawGrid[midY + dy][bx] = 5;
          if (rawGrid[midY + dy]?.[bx + 1] === 4) rawGrid[midY + dy][bx + 1] = 5;
        }
      });
    } else {
      const midX = Math.floor(rm.cx);
      for (let y = rm.y + 1; y < rm.y + rm.h - 1; y++) {
        if (rawGrid[y]?.[midX - 1] === 1) rawGrid[y][midX - 1] = 4;
        if (rawGrid[y]?.[midX] === 1) rawGrid[y][midX] = 4;
        if (rawGrid[y]?.[midX + 1] === 1) rawGrid[y][midX + 1] = 4;
      }
      const by1 = rm.y + 2;
      const by2 = rm.y + rm.h - 4;
      [by1, by2].forEach((by) => {
        for (let dx = -1; dx <= 1; dx++) {
          if (rawGrid[by]?.[midX + dx] === 4) rawGrid[by][midX + dx] = 5;
          if (rawGrid[by + 1]?.[midX + dx] === 4) rawGrid[by + 1][midX + dx] = 5;
        }
      });
    }
  });

  // Paint Bog / Slow Mud patches in selected bog rooms
  const paintBog = (room, xOff, yOff, bw, bh) => {
    for (let y = room.y + yOff; y < room.y + yOff + bh; y++) {
      for (let x = room.x + xOff; x < room.x + xOff + bw; x++) {
        if (rawGrid[y]?.[x] === 1) rawGrid[y][x] = 6;
      }
    }
  };
  bogRooms.forEach((rm) => {
    paintBog(rm, 2, 2, Math.min(4, rm.w - 4), Math.min(4, rm.h - 4));
    paintBog(rm, Math.max(2, rm.w - 6), Math.max(2, rm.h - 6), 4, 4);
  });

  // Boss Arena corner lava hazards
  const bossRoom = rawRooms[8];
  [
    [bossRoom.x + 1, bossRoom.y + 1],
    [bossRoom.x + bossRoom.w - 3, bossRoom.y + 1],
    [bossRoom.x + 1, bossRoom.y + bossRoom.h - 3],
    [bossRoom.x + bossRoom.w - 3, bossRoom.y + bossRoom.h - 3],
  ].forEach(([lx, ly]) => {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (rawGrid[ly + dy]?.[lx + dx] === 1) rawGrid[ly + dy][lx + dx] = 4;
      }
    }
  });

  // Tactical pillars in Boss & Hub rooms
  const rawPillars = [];
  const placePillar = (gx, gy) => {
    if (rawGrid[gy]?.[gx] === 1) {
      rawGrid[gy][gx] = 2;
      rawPillars.push({ x: gx, y: gy });
    }
  };
  const hubRoom = rawRooms.find((r) => r.type === 'hub') || rawRooms[2];
  [
    [-3, -2],
    [3, -2],
    [-3, 2],
    [3, 2],
  ].forEach(([ox, oy]) => {
    placePillar(Math.floor(hubRoom.cx) + ox, Math.floor(hubRoom.cy) + oy);
    placePillar(Math.floor(bossRoom.cx) + ox + Math.sign(ox), Math.floor(bossRoom.cy) + oy + Math.sign(oy));
  });

  // Ensure switch spot is safe normal floor (not lava/pillar)
  const ensureSafeSpot = (wx, wz) => {
    const gx = Math.floor(wx / TILE_SIZE);
    const gy = Math.floor(wz / TILE_SIZE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = rawGrid[gy + dy]?.[gx + dx];
        if (c === 2 || c === 4) rawGrid[gy + dy][gx + dx] = 1;
      }
    }
  };

  // 3 Ancient Rune Switches placed in archetype's 3 switch rooms
  const switchNames = ['符文機關 Alpha', '符文機關 Beta', '符文機關 Omega'];
  const rawSwitches = arch.switchRooms.map((rIdx, i) => {
    const rm = rawRooms[rIdx];
    const sx = (rm.cx + (rand() - 0.5) * 2.2) * TILE_SIZE;
    const sz = (rm.cy + (rand() - 0.5) * 2.2) * TILE_SIZE;
    ensureSafeSpot(sx, sz);
    return { id: i, label: switchNames[i], x: sx, z: sz };
  });

  // Mechanical Hazards: Spike traps, Dart Turrets, Explosive Rune Mines
  const rawTraps = [];
  const addSpike = (x, z, phase = 0) => rawTraps.push({ kind: 'spike', x, z, phase });
  const addMine = (x, z) => rawTraps.push({ kind: 'mine', x, z });
  const addTurret = (x, z, dirX, dirZ, interval = 2.5, phase = 0) =>
    rawTraps.push({ kind: 'turret', x, z, dirX, dirZ, interval, phase });

  gauntletRooms.forEach((rm, idx) => {
    addSpike((rm.cx - 1.8) * TILE_SIZE, rm.cy * TILE_SIZE, idx * 0.7);
    addSpike((rm.cx + 1.8) * TILE_SIZE, rm.cy * TILE_SIZE, idx * 0.7 + 1.5);
    addMine((rm.cx + (idx % 2 === 0 ? 2.2 : -2.2)) * TILE_SIZE, (rm.cy + 2.0) * TILE_SIZE);
  });

  bogRooms.forEach((rm, idx) => {
    addTurret((rm.x + 0.8) * TILE_SIZE, (rm.cy - 2.2) * TILE_SIZE, 1, 0, 2.4 + idx * 0.25, idx * 0.6);
    addTurret((rm.x + rm.w - 0.8) * TILE_SIZE, (rm.cy + 2.2) * TILE_SIZE, -1, 0, 2.4 + idx * 0.25, idx * 0.6 + 1.2);
    addMine((rm.cx - 1.5) * TILE_SIZE, (rm.cy - 1.5) * TILE_SIZE);
  });

  lavaRooms.forEach((rm, idx) => {
    addSpike(rm.cx * TILE_SIZE, (rm.y + 2.0) * TILE_SIZE, idx * 1.1);
    addMine((rm.cx + 2.0) * TILE_SIZE, (rm.y + rm.h - 2.2) * TILE_SIZE);
  });

  // Torches placed cleanly in room corners
  const rawTorches = [];
  rawRooms.forEach((r) => {
    rawTorches.push(
      { x: (r.x + 0.7) * TILE_SIZE, z: (r.y + 0.7) * TILE_SIZE },
      { x: (r.x + r.w - 0.7) * TILE_SIZE, z: (r.y + r.h - 0.7) * TILE_SIZE }
    );
  });

  // Regular chests + 3 Ultra-Reward Secret Vault Chests
  const rawChests = [
    { id: `chest_hub_${floor}`, x: (hubRoom.x + 2) * TILE_SIZE, z: (hubRoom.y + 2) * TILE_SIZE, tier: 'common' },
    { id: `chest_sw0_${floor}`, x: (rawRooms[arch.switchRooms[0]].x + 2) * TILE_SIZE, z: (rawRooms[arch.switchRooms[0]].y + rawRooms[arch.switchRooms[0]].h - 2) * TILE_SIZE, tier: 'rare' },
    { id: `chest_sw1_${floor}`, x: (rawRooms[arch.switchRooms[1]].x + rawRooms[arch.switchRooms[1]].w - 2) * TILE_SIZE, z: (rawRooms[arch.switchRooms[1]].y + rawRooms[arch.switchRooms[1]].h - 2) * TILE_SIZE, tier: 'rare' },
    { id: `chest_sw2_${floor}`, x: (rawRooms[arch.switchRooms[2]].x + rawRooms[arch.switchRooms[2]].w - 2) * TILE_SIZE, z: (rawRooms[arch.switchRooms[2]].y + 2) * TILE_SIZE, tier: 'rare' },
    { id: `vault_left_${floor}`, x: (vaultRoom.cx - 2.6) * TILE_SIZE, z: (vaultRoom.y + 2.5) * TILE_SIZE, tier: 'vault' },
    { id: `vault_mid_${floor}`, x: vaultRoom.cx * TILE_SIZE, z: (vaultRoom.y + 2.1) * TILE_SIZE, tier: 'vault_mythic' },
    { id: `vault_right_${floor}`, x: (vaultRoom.cx + 2.6) * TILE_SIZE, z: (vaultRoom.y + 2.5) * TILE_SIZE, tier: 'vault' },
  ];

  // Dense action-packed enemy waves across all rooms + corridor patrol squads (~110–145 enemies per floor!)
  const rawEnemies = [];
  const scaleAdd = Math.min(5, Math.floor((floor - 1) * 1.0));
  const pickRoomSpot = (room) => {
    let ex = room.cx * TILE_SIZE;
    let ez = room.cy * TILE_SIZE;
    for (let tries = 0; tries < 20; tries++) {
      const gx = Math.floor(room.x + 1 + rand() * (room.w - 2));
      const gy = Math.floor(room.y + 1 + rand() * (room.h - 2));
      const cell = rawGrid[gy]?.[gx];
      if (cell === 1 || cell === 6 || cell === 8) {
        ex = (gx + 0.5) * TILE_SIZE;
        ez = (gy + 0.5) * TILE_SIZE;
        break;
      }
    }
    return { x: ex, z: ez };
  };

  const addSpecificMobs = (room, typeList) => {
    typeList.forEach((type) => {
      const pos = pickRoomSpot(room);
      rawEnemies.push({ type, x: pos.x, z: pos.z, roomId: room.id });
    });
  };

  const addRoomMobs = (room, count, pool) => {
    for (let i = 0; i < count; i++) {
      const pos = pickRoomSpot(room);
      const type = pool[Math.floor(rand() * pool.length)];
      rawEnemies.push({ type, x: pos.x, z: pos.z, roomId: room.id });
    }
  };

  // Tactical RPG class squads so every room plays like an intense horde & party battle!
  const squadArchetypes = [
    {
      // Phalanx & Support: Dual Tanks + Crossbowmen + Priest healer
      core: ['shield_guard', 'priest', 'crossbow_pillager', 'berserker'],
      fill: ['zombie', 'skeleton', 'crossbow_pillager', 'shield_guard', 'berserker'],
    },
    {
      // Arcane Coven: Fire Mage + Frost Mage + Shield Guard + Assassin
      core: ['pyromancer', 'frost_mage', 'shield_guard', 'assassin'],
      fill: ['skeleton', 'pyromancer', 'frost_mage', 'zombie', 'crossbow_pillager'],
    },
    {
      // Undead Legion: Necromancer + Boomer + Skeleton Archers + Zombie frontline
      core: ['necromancer', 'boomer', 'skeleton', 'zombie'],
      fill: ['zombie', 'skeleton', 'boomer', 'necromancer', 'assassin'],
    },
    {
      // Blood & Shadow Raiding Party: Berserker + Assassin + Priest + Crossbow
      core: ['berserker', 'assassin', 'priest', 'crossbow_pillager'],
      fill: ['berserker', 'assassin', 'crossbow_pillager', 'zombie', 'pyromancer'],
    },
  ];

  const biome = DUNGEON_BIOMES[(floor - 1) % DUNGEON_BIOMES.length];

  rawRooms.forEach((rm, idx) => {
    if (rm.id === 0) return;
    if (rm.id === 8) {
      // Boss Arena: Biome-specific multi-phase Boss + Royal Classed Retinue
      rawEnemies.push({
        type: biome.bossType || 'golem_boss',
        x: rm.cx * TILE_SIZE,
        z: rm.cy * TILE_SIZE,
        roomId: rm.id,
      });
      addSpecificMobs(rm, ['shield_guard', 'priest', 'pyromancer', 'frost_mage']);
      addRoomMobs(rm, 6 + Math.min(4, floor), ['crossbow_pillager', 'berserker', 'frost_mage', 'boomer', 'assassin', 'zombie']);
    } else if (rm.id === 9) {
      // Secret Golden Vault: Heavy Elite Treasure Guard Ambush!
      addSpecificMobs(rm, ['shield_guard', 'shield_guard', 'assassin', 'assassin', 'pyromancer', 'pyromancer', 'priest', 'berserker', 'frost_mage']);
    } else if (rm.type === 'hub') {
      // Grand Crossroads: Full mixed RPG warband
      addSpecificMobs(rm, ['shield_guard', 'berserker', 'pyromancer', 'priest', 'necromancer', 'frost_mage']);
      addRoomMobs(rm, 8 + scaleAdd, ['zombie', 'skeleton', 'crossbow_pillager', 'assassin', 'frost_mage', 'boomer', 'berserker']);
    } else {
      const sq = squadArchetypes[(idx + Math.floor(rand() * squadArchetypes.length)) % squadArchetypes.length];
      addSpecificMobs(rm, sq.core);
      addRoomMobs(rm, 5 + scaleAdd, sq.fill);
    }
  });

  // Corridor Patrol Squads: keep action flowing between rooms without ever spawn-camping Room 0
  const patrolPool = ['zombie', 'skeleton', 'crossbow_pillager', 'berserker', 'assassin', 'pyromancer', 'frost_mage', 'boomer'];
  const spawnRoom = rawRooms[0];
  const usedPatrols = [];
  corridorPatrolSpots.slice(0, 7).forEach((spot) => {
    if (Math.hypot(spot.gx - spawnRoom.cx, spot.gy - spawnRoom.cy) < 11) return;
    if (usedPatrols.some((u) => Math.hypot(u.gx - spot.gx, u.gy - spot.gy) < 6)) return;
    usedPatrols.push(spot);
    const packOffsets = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    packOffsets.forEach(([ox, oy]) => {
      const gx = spot.gx + ox;
      const gy = spot.gy + oy;
      const cell = rawGrid[gy]?.[gx];
      if (cell === 1 || cell === 6) {
        const type = patrolPool[Math.floor(rand() * patrolPool.length)];
        rawEnemies.push({ type, x: (gx + 0.5) * TILE_SIZE, z: (gy + 0.5) * TILE_SIZE, roomId: -1 });
      }
    });
  });

  const rawSpawn = { x: rawRooms[0].cx * TILE_SIZE, z: rawRooms[0].cy * TILE_SIZE };
  const rawPortal = { x: bossRoom.cx * TILE_SIZE, z: (bossRoom.y + 1.8) * TILE_SIZE };

  // Apply random 8-way dihedral symmetry (4 rotations x mirror) so direction is never predictable!
  const rot = Math.floor(rand() * 4);
  const flipX = rand() < 0.5;
  const worldSpan = width * TILE_SIZE;

  const xformTile = (gx, gy) => {
    let x = flipX ? width - 1 - gx : gx;
    let y = gy;
    for (let r = 0; r < rot; r++) {
      const nx = width - 1 - y;
      const ny = x;
      x = nx;
      y = ny;
    }
    return { gx: x, gy: y };
  };

  const xformWorld = (wx, wz) => {
    let x = flipX ? worldSpan - wx : wx;
    let z = wz;
    for (let r = 0; r < rot; r++) {
      const nx = worldSpan - z;
      const nz = x;
      x = nx;
      z = nz;
    }
    return { x, z };
  };

  const xformDir = (dx, dz) => {
    let x = flipX ? -dx : dx;
    let z = dz;
    for (let r = 0; r < rot; r++) {
      const nx = -z;
      const nz = x;
      x = nx;
      z = nz;
    }
    return { dirX: x, dirZ: z };
  };

  const grid = Array.from({ length: height }, () => new Uint8Array(width));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = rawGrid[y][x];
      if (cell !== 0) {
        const t = xformTile(x, y);
        grid[t.gy][t.gx] = cell;
      }
    }
  }

  const rooms = rawRooms.map((r) => {
    const p1 = xformTile(r.x, r.y);
    const p2 = xformTile(r.x + r.w - 1, r.y + r.h - 1);
    const minX = Math.min(p1.gx, p2.gx);
    const maxX = Math.max(p1.gx, p2.gx);
    const minY = Math.min(p1.gy, p2.gy);
    const maxY = Math.max(p1.gy, p2.gy);
    const nw = maxX - minX + 1;
    const nh = maxY - minY + 1;
    return {
      ...r,
      x: minX,
      y: minY,
      w: nw,
      h: nh,
      cx: minX + nw / 2,
      cy: minY + nh / 2,
    };
  });

  const pillars = rawPillars.map((p) => {
    const t = xformTile(p.x, p.y);
    return { x: t.gx, y: t.gy };
  });

  const gateTiles = rawGateTiles.map(({ gx, gy }) => xformTile(gx, gy));
  const switches = rawSwitches.map((sw) => ({ ...sw, ...xformWorld(sw.x, sw.z) }));
  const traps = rawTraps.map((tr) => {
    const pos = xformWorld(tr.x, tr.z);
    if (tr.kind === 'turret') {
      return { ...tr, ...pos, ...xformDir(tr.dirX, tr.dirZ) };
    }
    return { ...tr, ...pos };
  });
  const torches = rawTorches.map((t) => xformWorld(t.x, t.z));
  const chests = rawChests.map((c) => ({ ...c, ...xformWorld(c.x, c.z) }));
  const enemySpawns = rawEnemies.map((e) => ({ ...e, ...xformWorld(e.x, e.z) }));
  const spawnPos = xformWorld(rawSpawn.x, rawSpawn.z);
  const portalPos = xformWorld(rawPortal.x, rawPortal.z);

  return {
    seed,
    floor,
    layoutName: arch.name,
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
    spawnPos,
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

  const wallCapGeo = new THREE.BoxGeometry(TILE_SIZE * 1.04, 0.22, TILE_SIZE * 1.04);
  const pillarBaseGeo = new THREE.BoxGeometry(TILE_SIZE * 0.88, 0.3, TILE_SIZE * 0.88);
  const pillarRuneGeo = new THREE.BoxGeometry(TILE_SIZE * 0.76, 0.16, TILE_SIZE * 0.76);
  const wallCapMat = new THREE.MeshLambertMaterial({ map: wallTopTex });
  const pillarRuneMat = new THREE.MeshBasicMaterial({ color: biome.particle || 0xffc847 });

  makeInstanced(floorGeo, floorMatA, floorCoordsA, -0.25, false, true);
  makeInstanced(floorGeo, floorMatB, floorCoordsB, -0.25, false, true);
  makeInstanced(lavaGeo, lavaMat, lavaCoords, -0.34, false, false);
  makeInstanced(bridgeGeo, bridgeMat, bridgeCoords, -0.02, true, true);
  makeInstanced(floorGeo, bogMat, bogCoords, -0.29, false, true);
  makeInstanced(floorGeo, vaultMat, vaultCoords, -0.25, false, true);
  makeInstanced(wallGeo, wallMats, wallCoords, 1.4, true, true);
  makeInstanced(wallCapGeo, wallCapMat, wallCoords, 2.86, false, true);
  makeInstanced(pillarGeo, wallMats, pillarCoords, 1.5, true, true);
  makeInstanced(pillarBaseGeo, wallCapMat, pillarCoords, 0.15, true, true);
  makeInstanced(pillarRuneGeo, pillarRuneMat, pillarCoords, 1.65, false, false);
  makeInstanced(capGeo, wallCapMat, pillarCoords, 2.95, true, true);

  // Wooden Bridge Side Posts (placed cleanly on edges bordering lava so bridges look handcrafted)
  const bridgePosts = [];
  bridgeCoords.forEach(([bx, by]) => {
    const cx = (bx + 0.5) * TILE_SIZE;
    const cz = (by + 0.5) * TILE_SIZE;
    if (grid[by]?.[bx - 1] === 4) bridgePosts.push([cx - 0.86, cz]);
    if (grid[by]?.[bx + 1] === 4) bridgePosts.push([cx + 0.86, cz]);
    if (grid[by - 1]?.[bx] === 4) bridgePosts.push([cx, cz - 0.86]);
    if (grid[by + 1]?.[bx] === 4) bridgePosts.push([cx, cz + 0.86]);
  });
  if (bridgePosts.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.18, 0.72, 0.18);
    const postMat = new THREE.MeshLambertMaterial({ color: 0x5c391f });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, bridgePosts.length);
    postInst.castShadow = true;
    bridgePosts.forEach(([px, pz], i) => {
      dummy.position.set(px, 0.34, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    group.add(postInst);
  }

  // Movable Sealed Secret Vault Gate (ornate gold-rune obsidian barrier)
  const gateGroup = new THREE.Group();
  const gateBarMat = new THREE.MeshStandardMaterial({
    color: 0x2c2233,
    emissive: 0xd99b26,
    emissiveIntensity: 0.38,
    metalness: 0.55,
    roughness: 0.32,
  });
  const gateRuneMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  gateTiles.forEach(({ gx, gy }) => {
    const block = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE * 0.96, 2.8, TILE_SIZE * 0.96), gateBarMat);
    block.position.set((gx + 0.5) * TILE_SIZE, 1.4, (gy + 0.5) * TILE_SIZE);
    block.castShadow = true;
    const runeBand = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE * 0.99, 0.22, TILE_SIZE * 0.99), gateRuneMat);
    runeBand.position.y = 0.25;
    block.add(runeBand);
    gateGroup.add(block);
  });
  group.add(gateGroup);

  // Decorative royal carpets + corner props (crates, biome obelisks, Secret Vault treasure piles!)
  const carpetMat = new THREE.MeshLambertMaterial({ color: biome.carpet });
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xe6b84c, metalness: 0.65, roughness: 0.3 });
  const crateMat = new THREE.MeshLambertMaterial({ color: 0x7a512d });
  const crateBandMat = new THREE.MeshLambertMaterial({ color: 0x473322 });
  const obeliskMat = new THREE.MeshStandardMaterial({ color: 0x2a2730, metalness: 0.45, roughness: 0.4 });
  const obeliskCrystalMat = new THREE.MeshBasicMaterial({ color: biome.particle || 0xffc847 });

  rooms.forEach((r) => {
    if (r.type === 'spawn' || r.type === 'hub' || r.type === 'boss') {
      const cw = (r.w - 4.2) * TILE_SIZE;
      const cd = (r.h - 4.2) * TILE_SIZE;
      const border = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.5, 0.04, cd + 0.5), goldTrimMat);
      border.position.set(r.cx * TILE_SIZE, 0.02, r.cy * TILE_SIZE);
      border.receiveShadow = true;
      const rug = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.055, cd), carpetMat);
      rug.position.set(r.cx * TILE_SIZE, 0.03, r.cy * TILE_SIZE);
      rug.receiveShadow = true;
      group.add(border, rug);
    }

    // Boss Arena: 4 Glowing Biome Rune Obelisks in corners
    if (r.type === 'boss') {
      const obCorners = [
        [(r.x + 1.2) * TILE_SIZE, (r.y + 1.2) * TILE_SIZE],
        [(r.x + r.w - 1.2) * TILE_SIZE, (r.y + 1.2) * TILE_SIZE],
        [(r.x + 1.2) * TILE_SIZE, (r.y + r.h - 1.2) * TILE_SIZE],
        [(r.x + r.w - 1.2) * TILE_SIZE, (r.y + r.h - 1.2) * TILE_SIZE],
      ];
      obCorners.forEach(([ox, oz]) => {
        const obBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), obeliskMat);
        obBase.position.set(ox, 0.2, oz);
        const spire = new THREE.Mesh(new THREE.BoxGeometry(0.54, 2.2, 0.54), obeliskMat);
        spire.position.set(ox, 1.4, oz);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), obeliskCrystalMat);
        gem.position.set(ox, 2.85, oz);
        group.add(obBase, spire, gem);
      });
    } else if (r.type === 'secret_vault') {
      // Secret Golden Vault: shimmering piles of gold bars & treasure blocks in corners!
      const goldCorners = [
        [(r.x + 1.5) * TILE_SIZE, (r.y + r.h - 1.5) * TILE_SIZE],
        [(r.x + r.w - 1.5) * TILE_SIZE, (r.y + r.h - 1.5) * TILE_SIZE],
        [(r.x + 1.4) * TILE_SIZE, (r.y + 1.5) * TILE_SIZE],
        [(r.x + r.w - 1.4) * TILE_SIZE, (r.y + 1.5) * TILE_SIZE],
      ];
      goldCorners.forEach(([gx, gz]) => {
        const mound = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), goldTrimMat);
        mound.position.set(gx, 0.22, gz);
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.35, 0.65), goldTrimMat);
        topBar.position.set(gx + 0.1, 0.62, gz - 0.08);
        const ruby = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xff3b58 }));
        ruby.position.set(gx - 0.12, 0.88, gz + 0.08);
        group.add(mound, topBar, ruby);
      });
    } else if (r.type !== 'spawn') {
      // Stacked wooden supply crates tucked cleanly into non-torch room corners
      const cx = (r.x + r.w - 1.0) * TILE_SIZE;
      const cz = (r.y + 1.0) * TILE_SIZE;
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.76), crateMat);
      c1.position.set(cx, 0.38, cz);
      c1.castShadow = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.8), crateBandMat);
      c1.add(band);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), crateMat);
      c2.position.set(cx - 0.12, 1.04, cz + 0.08);
      c2.rotation.y = 0.28;
      group.add(c1, c2);
    }
  });

  // Ornate Iron Braziers (replaces plain torch sticks, keeping capped dynamic lights for mobile 60fps)
  const baseGeo = new THREE.BoxGeometry(0.58, 0.24, 0.58);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x363130, metalness: 0.45, roughness: 0.55 });
  const bowlGeo = new THREE.BoxGeometry(0.66, 0.26, 0.66);
  const stickGeo = new THREE.BoxGeometry(0.24, 0.78, 0.24);
  const flameGeo = new THREE.BoxGeometry(0.36, 0.38, 0.36);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff9e2c });
  const coreGeo = new THREE.BoxGeometry(0.18, 0.24, 0.18);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });

  const torchFlames = [];
  const torchLights = [];

  torches.forEach((t, idx) => {
    const pedestal = new THREE.Mesh(baseGeo, baseMat);
    pedestal.position.set(t.x, 0.12, t.z);
    const post = new THREE.Mesh(stickGeo, baseMat);
    post.position.set(t.x, 0.55, t.z);
    const bowl = new THREE.Mesh(bowlGeo, baseMat);
    bowl.position.set(t.x, 1.0, t.z);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(t.x, 1.32, t.z);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0, 0.05, 0);
    flame.add(core);
    group.add(pedestal, post, bowl, flame);
    torchFlames.push({ mesh: flame, phase: idx * 1.7 });

    if (idx % 5 === 0 && torchLights.length < 4) {
      const light = new THREE.PointLight(0xffa042, 3.6, 16, 1.5);
      light.position.set(t.x, 1.8, t.z);
      group.add(light);
      torchLights.push({ light, base: 3.6, phase: idx * 2.1 });
    }
  });

  // Ambient floating dungeon motes spread across all 10 rooms
  const moteCount = 150;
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
    size: 0.2,
    transparent: true,
    opacity: 0.76,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // Ornate Obsidian & Gold Exit Portal
  const portalGroup = new THREE.Group();
  portalGroup.position.set(portalPos.x, 0, portalPos.z);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x241e2e, metalness: 0.45, roughness: 0.4 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf0c24d, metalness: 0.72, roughness: 0.28 });
  const dais = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 1.4), frameMat);
  dais.position.set(0, 0.11, 0);
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.54, 3.0, 0.54), frameMat);
  leftP.position.set(-1.2, 1.5, 0);
  const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.54, 3.0, 0.54), frameMat);
  rightP.position.set(1.2, 1.5, 0);
  const topP = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.54, 0.58), frameMat);
  topP.position.set(0, 3.02, 0);
  const runeTrimL = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.2, 0.58), trimMat);
  runeTrimL.position.set(-1.2, 1.5, 0);
  const runeTrimR = runeTrimL.clone();
  runeTrimR.position.x = 1.2;
  const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), new THREE.MeshBasicMaterial({ color: 0x52ff9b }));
  crownGem.position.set(0, 3.55, 0);

  const portalCoreMat = new THREE.MeshBasicMaterial({
    color: 0x38e882,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const portalCore = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.55), portalCoreMat);
  portalCore.position.set(0, 1.45, 0);
  portalCore.visible = false;

  const portalLight = new THREE.PointLight(0x38e882, 0, 12);
  portalLight.position.set(0, 1.6, 0);

  portalGroup.add(dais, leftP, rightP, topP, runeTrimL, runeTrimR, crownGem, portalCore, portalLight);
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
