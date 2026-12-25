import * as THREE from 'three';

const cache = new Map();

function makePixelCanvas(size, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function shiftColor(hex, delta) {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, Math.max(0, c.r + delta));
  c.g = Math.min(1, Math.max(0, c.g + delta));
  c.b = Math.min(1, Math.max(0, c.b + delta));
  return `#${c.getHexString()}`;
}

function hexStr(val) {
  return typeof val === 'number' ? `#${val.toString(16).padStart(6, '0')}` : val;
}

// High-detail 32x32 voxel stone brick texture with bevels, cracks, and biome accents
export function getStoneTexture(baseHex, seed = 1, style = 'moss') {
  const key = `stone32_${baseHex}_${seed}_${style}`;
  if (cache.has(key)) return cache.get(key);

  const tex = makePixelCanvas(32, (ctx) => {
    const rand = seededRand(seed * 131);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 32, 32);

    // Fine stone grain
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const n = (rand() - 0.5) * 0.11;
        ctx.fillStyle = shiftColor(baseHex, n);
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Staggered brick mortar lines (3 rows)
    const rows = [0, 11, 22];
    const mortar = shiftColor(baseHex, -0.17);
    const bevelLight = shiftColor(baseHex, 0.1);
    const bevelDark = shiftColor(baseHex, -0.09);

    rows.forEach((ry, idx) => {
      const h = idx === 2 ? 10 : 11;
      // Mortar bottom & top highlight
      ctx.fillStyle = mortar;
      ctx.fillRect(0, ry + h - 1, 32, 1);
      ctx.fillStyle = bevelLight;
      ctx.fillRect(0, ry, 32, 1);
      ctx.fillStyle = bevelDark;
      ctx.fillRect(0, ry + h - 2, 32, 1);

      const splits = idx % 2 === 0 ? [15, 31] : [7, 23];
      splits.forEach((sx) => {
        ctx.fillStyle = mortar;
        ctx.fillRect(sx, ry, 1, h);
        ctx.fillStyle = bevelLight;
        ctx.fillRect((sx + 1) % 32, ry, 1, h - 1);
      });
    });

    // Subtle chisel cracks
    ctx.fillStyle = shiftColor(baseHex, -0.13);
    for (let c = 0; c < 4; c++) {
      let cx = Math.floor(rand() * 28) + 2;
      let cy = Math.floor(rand() * 28) + 2;
      for (let s = 0; s < 4; s++) {
        ctx.fillRect(cx, cy, 1, 1);
        cx += rand() > 0.5 ? 1 : 0;
        cy += rand() > 0.5 ? 1 : -1;
      }
    }

    // Biome-specific fine accents
    if (style === 'moss') {
      for (let i = 0; i < 38; i++) {
        const mx = Math.floor(rand() * 30);
        const my = Math.floor(rand() * 30);
        ctx.fillStyle = rand() > 0.45 ? '#4c8543' : '#356130';
        ctx.fillRect(mx, my, 1 + Math.floor(rand() * 3), 1 + Math.floor(rand() * 2));
      }
    } else if (style === 'redstone') {
      for (let i = 0; i < 16; i++) {
        const rx = Math.floor(rand() * 30);
        const ry = Math.floor(rand() * 30);
        ctx.fillStyle = rand() > 0.35 ? '#d93221' : '#ff6f3c';
        ctx.fillRect(rx, ry, 2, 1);
      }
    } else if (style === 'obsidian') {
      for (let i = 0; i < 20; i++) {
        const ox = Math.floor(rand() * 30);
        const oy = Math.floor(rand() * 30);
        ctx.fillStyle = rand() > 0.4 ? '#6e47b8' : '#a882ff';
        ctx.fillRect(ox, oy, 2, 1);
      }
    } else if (style === 'frost') {
      for (let i = 0; i < 32; i++) {
        const fx = Math.floor(rand() * 30);
        const fy = Math.floor(rand() * 30);
        ctx.fillStyle = rand() > 0.4 ? '#9ee7ff' : '#d6f6ff';
        ctx.fillRect(fx, fy, 2, 1);
      }
    } else if (style === 'throne') {
      // Gold trim inlays
      ctx.fillStyle = '#d4a33b';
      ctx.fillRect(0, 10, 32, 1);
      for (let i = 0; i < 14; i++) {
        const tx = Math.floor(rand() * 30);
        const ty = Math.floor(rand() * 30);
        ctx.fillStyle = rand() > 0.45 ? '#f5c242' : '#ff4526';
        ctx.fillRect(tx, ty, 2, 1);
      }
    }
  });

  cache.set(key, tex);
  return tex;
}

// High-detail 16x16 character / monster face texture
export function getFaceTexture(skinHex, eyeColor = '#1c1816', hairHex = '#3b2416', style = 'hero') {
  const key = `face16_${skinHex}_${eyeColor}_${hairHex}_${style}`;
  if (cache.has(key)) return cache.get(key);

  const skinStr = hexStr(skinHex);
  const hairStr = hexStr(hairHex);

  const tex = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = skinStr;
    ctx.fillRect(0, 0, 16, 16);

    // Subtle cheek/forehead shading
    ctx.fillStyle = shiftColor(skinStr, -0.05);
    ctx.fillRect(0, 14, 16, 2);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(15, 0, 1, 16);

    if (style === 'hero') {
      // Layered hair bangs
      ctx.fillStyle = hairStr;
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillRect(0, 4, 2, 4);
      ctx.fillRect(14, 4, 2, 4);
      ctx.fillRect(3, 4, 3, 1);
      ctx.fillStyle = shiftColor(hairStr, 0.12);
      ctx.fillRect(2, 1, 12, 1);

      // Expressive eyes with glint
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(2, 7, 4, 3);
      ctx.fillRect(10, 7, 4, 3);
      ctx.fillStyle = eyeColor;
      ctx.fillRect(4, 7, 2, 3);
      ctx.fillRect(10, 7, 2, 3);
      ctx.fillStyle = '#e8f8ff';
      ctx.fillRect(4, 7, 1, 1);
      ctx.fillRect(10, 7, 1, 1);

      // Eyebrows
      ctx.fillStyle = hairStr;
      ctx.fillRect(2, 6, 4, 1);
      ctx.fillRect(10, 6, 4, 1);

      // Nose & determined expression
      ctx.fillStyle = shiftColor(skinStr, -0.12);
      ctx.fillRect(7, 10, 2, 1);
      ctx.fillStyle = shiftColor(skinStr, -0.18);
      ctx.fillRect(6, 12, 4, 1);
    } else if (style === 'zombie') {
      ctx.fillStyle = shiftColor(skinStr, -0.12);
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillStyle = '#152114';
      ctx.fillRect(2, 6, 4, 3);
      ctx.fillRect(10, 6, 4, 3);
      ctx.fillStyle = '#7eff57';
      ctx.fillRect(3, 7, 2, 1);
      ctx.fillRect(11, 7, 2, 1);
      ctx.fillStyle = '#243822';
      ctx.fillRect(4, 11, 8, 2);
      ctx.fillStyle = '#758268';
      ctx.fillRect(5, 11, 2, 1);
      ctx.fillRect(9, 11, 2, 1);
    } else if (style === 'skeleton') {
      ctx.fillStyle = '#1f1c19';
      ctx.fillRect(2, 6, 4, 4);
      ctx.fillRect(10, 6, 4, 4);
      ctx.fillRect(7, 10, 2, 2);
      ctx.fillRect(3, 13, 10, 2);
      ctx.fillStyle = '#d9d4c7';
      ctx.fillRect(5, 13, 1, 2);
      ctx.fillRect(8, 13, 1, 2);
      ctx.fillRect(11, 13, 1, 2);
    } else if (style === 'boomer') {
      ctx.fillStyle = shiftColor(skinStr, 0.08);
      ctx.fillRect(1, 1, 3, 3);
      ctx.fillRect(12, 2, 3, 2);
      ctx.fillStyle = '#101a0f';
      ctx.fillRect(2, 4, 4, 4);
      ctx.fillRect(10, 4, 4, 4);
      ctx.fillRect(6, 8, 4, 4);
      ctx.fillRect(4, 10, 2, 4);
      ctx.fillRect(10, 10, 2, 4);
    } else if (style === 'boss') {
      ctx.fillStyle = '#292524';
      ctx.fillRect(0, 4, 16, 4);
      ctx.fillStyle = '#ff3819';
      ctx.fillRect(2, 6, 4, 2);
      ctx.fillRect(10, 6, 4, 2);
      ctx.fillStyle = '#ffdf75';
      ctx.fillRect(3, 6, 2, 1);
      ctx.fillRect(11, 6, 2, 1);
      ctx.fillStyle = '#ff4929';
      ctx.fillRect(4, 11, 8, 2);
      ctx.fillStyle = '#211c1b';
      ctx.fillRect(6, 11, 1, 2);
      ctx.fillRect(9, 11, 1, 2);
    } else if (style === 'pillager') {
      // Stern furrowed unibrow & pillager scowl
      ctx.fillStyle = '#2b2829';
      ctx.fillRect(1, 5, 14, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(2, 7, 4, 2);
      ctx.fillRect(10, 7, 4, 2);
      ctx.fillStyle = '#2b7a5e';
      ctx.fillRect(4, 7, 2, 2);
      ctx.fillRect(10, 7, 2, 2);
      ctx.fillStyle = shiftColor(skinStr, -0.16);
      ctx.fillRect(6, 9, 4, 4);
      ctx.fillStyle = '#332d2c';
      ctx.fillRect(5, 13, 6, 1);
    } else if (style === 'berserker') {
      // War paint & furious crimson glowing eyes
      ctx.fillStyle = '#3b1512';
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillStyle = '#ff3824';
      ctx.fillRect(2, 6, 4, 2);
      ctx.fillRect(10, 6, 4, 2);
      ctx.fillStyle = '#ffe27a';
      ctx.fillRect(3, 6, 2, 1);
      ctx.fillRect(11, 6, 2, 1);
      ctx.fillStyle = '#210e0d';
      ctx.fillRect(3, 11, 10, 3);
      ctx.fillStyle = '#f2eadc';
      ctx.fillRect(4, 11, 2, 2);
      ctx.fillRect(10, 11, 2, 2);
    } else if (style === 'assassin') {
      // Ninja mask with razor-sharp glowing violet eyes
      ctx.fillStyle = '#14111c';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#2d243b';
      ctx.fillRect(1, 5, 14, 5);
      ctx.fillStyle = '#c46bff';
      ctx.fillRect(2, 7, 4, 2);
      ctx.fillRect(10, 7, 4, 2);
      ctx.fillStyle = '#f4d9ff';
      ctx.fillRect(4, 7, 1, 1);
      ctx.fillRect(11, 7, 1, 1);
    } else if (style === 'mage') {
      // Hood shadow + blazing ember eyes + beard
      ctx.fillStyle = '#3b100e';
      ctx.fillRect(0, 0, 16, 5);
      ctx.fillStyle = '#ff7b29';
      ctx.fillRect(3, 7, 3, 2);
      ctx.fillRect(10, 7, 3, 2);
      ctx.fillStyle = '#fff0a3';
      ctx.fillRect(4, 7, 1, 1);
      ctx.fillRect(11, 7, 1, 1);
      ctx.fillStyle = '#cfc5b8';
      ctx.fillRect(3, 12, 10, 4);
    } else if (style === 'frost') {
      // Frosted veil + icy cyan eyes
      ctx.fillStyle = '#16354d';
      ctx.fillRect(0, 0, 16, 5);
      ctx.fillStyle = '#6beeff';
      ctx.fillRect(2, 7, 4, 2);
      ctx.fillRect(10, 7, 4, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 7, 2, 1);
      ctx.fillRect(11, 7, 2, 1);
      ctx.fillStyle = '#2b5878';
      ctx.fillRect(4, 12, 8, 2);
    } else if (style === 'priest') {
      // Ritual markings + glowing emerald eyes
      ctx.fillStyle = '#d9a845';
      ctx.fillRect(6, 2, 4, 3);
      ctx.fillStyle = '#261438';
      ctx.fillRect(2, 6, 4, 3);
      ctx.fillRect(10, 6, 4, 3);
      ctx.fillStyle = '#52ff9b';
      ctx.fillRect(3, 7, 2, 1);
      ctx.fillRect(11, 7, 2, 1);
      ctx.fillStyle = '#40344a';
      ctx.fillRect(5, 12, 6, 2);
    } else if (style === 'necromancer') {
      // Dark hooded skull with violet soulfire sockets
      ctx.fillStyle = '#12181c';
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillRect(0, 0, 2, 16);
      ctx.fillRect(14, 0, 2, 16);
      ctx.fillStyle = '#0d0b14';
      ctx.fillRect(3, 6, 4, 4);
      ctx.fillRect(9, 6, 4, 4);
      ctx.fillStyle = '#c46bff';
      ctx.fillRect(4, 7, 2, 2);
      ctx.fillRect(10, 7, 2, 2);
      ctx.fillStyle = '#1a2024';
      ctx.fillRect(4, 12, 8, 2);
    } else if (style === 'boss_forge') {
      // Molten iron furnace visor with blazing magma grill
      ctx.fillStyle = '#1c1210';
      ctx.fillRect(0, 0, 16, 5);
      ctx.fillStyle = '#ff6b1a';
      ctx.fillRect(2, 6, 5, 3);
      ctx.fillRect(9, 6, 5, 3);
      ctx.fillStyle = '#fff099';
      ctx.fillRect(4, 7, 2, 1);
      ctx.fillRect(10, 7, 2, 1);
      ctx.fillStyle = '#ff4814';
      ctx.fillRect(3, 11, 10, 4);
      ctx.fillStyle = '#261816';
      ctx.fillRect(5, 11, 1, 4);
      ctx.fillRect(8, 11, 1, 4);
      ctx.fillRect(11, 11, 1, 4);
    } else if (style === 'boss_void') {
      // Spectral obsidian skull with intense violet eyes & void runes
      ctx.fillStyle = '#0c0814';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#261b38';
      ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#d26bff';
      ctx.fillRect(3, 6, 4, 3);
      ctx.fillRect(9, 6, 4, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, 7, 2, 1);
      ctx.fillRect(10, 7, 2, 1);
      ctx.fillStyle = '#8e3dff';
      ctx.fillRect(5, 12, 6, 2);
    } else if (style === 'boss_frost') {
      // Ancient frozen lich skull with piercing glacial eyes
      ctx.fillStyle = '#15324a';
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillStyle = '#0d2233';
      ctx.fillRect(2, 6, 4, 4);
      ctx.fillRect(10, 6, 4, 4);
      ctx.fillStyle = '#6beeff';
      ctx.fillRect(3, 7, 2, 2);
      ctx.fillRect(11, 7, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(3, 7, 1, 1);
      ctx.fillRect(11, 7, 1, 1);
      ctx.fillStyle = '#16354d';
      ctx.fillRect(4, 12, 8, 3);
      ctx.fillStyle = '#ccefff';
      ctx.fillRect(5, 12, 1, 3);
      ctx.fillRect(8, 12, 1, 3);
      ctx.fillRect(10, 12, 1, 3);
    } else if (style === 'boss_dragon') {
      // Crimson Dragon Overlord armored snout with golden slit eyes & fangs
      ctx.fillStyle = '#240a0e';
      ctx.fillRect(0, 0, 16, 4);
      ctx.fillStyle = '#ffc845';
      ctx.fillRect(2, 5, 5, 3);
      ctx.fillRect(9, 5, 5, 3);
      ctx.fillStyle = '#ff2442';
      ctx.fillRect(4, 5, 2, 3);
      ctx.fillRect(10, 5, 2, 3);
      ctx.fillStyle = '#1c080a';
      ctx.fillRect(2, 11, 12, 4);
      ctx.fillStyle = '#ff4d4d';
      ctx.fillRect(4, 12, 8, 2);
      ctx.fillStyle = '#fff5d6';
      ctx.fillRect(3, 11, 2, 2);
      ctx.fillRect(11, 11, 2, 2);
    }
  });

  cache.set(key, tex);
  return tex;
}

// Detailed 16x16 chestplate texture matching armor style
export function getArmorTexture(armorColor, trimColor, style = 'tunic') {
  const key = `armor_${armorColor}_${trimColor}_${style}`;
  if (cache.has(key)) return cache.get(key);

  const mainStr = hexStr(armorColor);
  const trimStr = hexStr(trimColor);

  const tex = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = mainStr;
    ctx.fillRect(0, 0, 16, 16);

    // Side shading
    ctx.fillStyle = shiftColor(mainStr, -0.12);
    ctx.fillRect(0, 0, 2, 16);
    ctx.fillRect(14, 0, 2, 16);

    if (style === 'plate' || style === 'dragon') {
      // Segmented chest plates & emblem
      ctx.fillStyle = shiftColor(mainStr, 0.14);
      ctx.fillRect(3, 2, 10, 4);
      ctx.fillStyle = shiftColor(mainStr, -0.15);
      ctx.fillRect(3, 6, 10, 1);
      ctx.fillRect(3, 10, 10, 1);
      // Trim V-crest
      ctx.fillStyle = trimStr;
      ctx.fillRect(6, 2, 4, 2);
      ctx.fillRect(7, 4, 2, 5);
      ctx.fillRect(0, 11, 16, 2);
      ctx.fillStyle = '#fff0b0';
      ctx.fillRect(7, 11, 2, 2);
    } else if (style === 'robe') {
      // Arcane robe sash & frost runes
      ctx.fillStyle = trimStr;
      ctx.fillRect(6, 0, 4, 16);
      ctx.fillStyle = '#d9f8ff';
      ctx.fillRect(7, 3, 2, 2);
      ctx.fillRect(7, 8, 2, 2);
      ctx.fillStyle = shiftColor(mainStr, -0.15);
      ctx.fillRect(0, 11, 16, 2);
    } else {
      // Tunic leather straps & buckle
      ctx.fillStyle = trimStr;
      ctx.fillRect(3, 0, 2, 12);
      ctx.fillRect(11, 0, 2, 12);
      ctx.fillRect(0, 11, 16, 3);
      ctx.fillStyle = '#f2c84b';
      ctx.fillRect(6, 11, 4, 3);
      ctx.fillStyle = '#5c4119';
      ctx.fillRect(7, 12, 2, 1);
    }
  });

  cache.set(key, tex);
  return tex;
}

export function getChestTexture() {
  if (cache.has('chest32')) return cache.get('chest32');
  const tex = makePixelCanvas(32, (ctx) => {
    ctx.fillStyle = '#8f592c';
    ctx.fillRect(0, 0, 32, 32);
    // Plank lines
    ctx.fillStyle = '#73441e';
    for (let y = 4; y < 32; y += 6) ctx.fillRect(0, y, 32, 1);
    // Iron framing
    ctx.fillStyle = '#474c52';
    ctx.fillRect(0, 0, 32, 3);
    ctx.fillRect(0, 29, 32, 3);
    ctx.fillRect(0, 0, 3, 32);
    ctx.fillRect(29, 0, 3, 32);
    ctx.fillStyle = '#241c18';
    ctx.fillRect(0, 13, 32, 3);
    // Gold lock plate
    ctx.fillStyle = '#f7c845';
    ctx.fillRect(12, 10, 8, 10);
    ctx.fillStyle = '#ffea94';
    ctx.fillRect(13, 11, 6, 2);
    ctx.fillStyle = '#5e3d0a';
    ctx.fillRect(15, 15, 2, 3);
  });
  cache.set('chest32', tex);
  return tex;
}

export function getTerrainTexture(kind = 'lava') {
  const key = `terrain_${kind}`;
  if (cache.has(key)) return cache.get(key);

  const tex = makePixelCanvas(32, (ctx) => {
    const rand = seededRand(kind === 'lava' ? 777 : kind === 'bridge' ? 555 : kind === 'vault' ? 999 : 333);
    if (kind === 'lava') {
      ctx.fillStyle = '#d93814';
      ctx.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = rand() > 0.45 ? '#ff7b1c' : '#ffcf38';
        ctx.fillRect(Math.floor(rand() * 28), Math.floor(rand() * 28), 3 + Math.floor(rand() * 4), 2 + Math.floor(rand() * 3));
      }
      ctx.fillStyle = '#7a1808';
      for (let i = 0; i < 16; i++) {
        ctx.fillRect(Math.floor(rand() * 30), Math.floor(rand() * 30), 2, 2);
      }
    } else if (kind === 'bridge') {
      ctx.fillStyle = '#7d5029';
      ctx.fillRect(0, 0, 32, 32);
      for (let y = 0; y < 32; y += 8) {
        ctx.fillStyle = '#593618';
        ctx.fillRect(0, y + 7, 32, 1);
        ctx.fillStyle = '#966538';
        ctx.fillRect(0, y, 32, 1);
      }
      // Side iron rivets
      ctx.fillStyle = '#383432';
      for (let y = 3; y < 32; y += 8) {
        ctx.fillRect(2, y, 2, 2);
        ctx.fillRect(28, y, 2, 2);
      }
    } else if (kind === 'bog') {
      ctx.fillStyle = '#314a3b';
      ctx.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = rand() > 0.4 ? '#4a7058' : '#22362a';
        ctx.fillRect(Math.floor(rand() * 29), Math.floor(rand() * 29), 3, 2);
      }
      ctx.fillStyle = '#7bf59e';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(Math.floor(rand() * 30), Math.floor(rand() * 30), 2, 2);
      }
    } else if (kind === 'vault') {
      ctx.fillStyle = '#695328';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#cfa036';
      ctx.fillRect(1, 1, 30, 30);
      ctx.fillStyle = '#4f3c1b';
      ctx.fillRect(4, 4, 24, 24);
      ctx.fillStyle = '#f5cb56';
      ctx.fillRect(12, 12, 8, 8);
    }
  });
  cache.set(key, tex);
  return tex;
}
