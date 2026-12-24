import * as THREE from 'three';

const cache = new Map();

function makePixelCanvas(size, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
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

export function getStoneTexture(baseHex, seed = 1, hasMoss = false) {
  const key = `stone_${baseHex}_${seed}_${hasMoss}`;
  if (cache.has(key)) return cache.get(key);

  const tex = makePixelCanvas(16, (ctx) => {
    const rand = seededRand(seed * 97);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 16, 16);

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = (rand() - 0.5) * 0.12;
        ctx.fillStyle = shiftColor(baseHex, n);
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Brick seams
    ctx.fillStyle = shiftColor(baseHex, -0.14);
    ctx.fillRect(0, 7, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(7, 0, 1, 7);
    ctx.fillRect(15, 8, 1, 7);

    // Highlight edge
    ctx.fillStyle = shiftColor(baseHex, 0.08);
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 8, 16, 1);

    if (hasMoss) {
      for (let i = 0; i < 18; i++) {
        const mx = Math.floor(rand() * 16);
        const my = Math.floor(rand() * 16);
        ctx.fillStyle = rand() > 0.4 ? '#4a7a42' : '#355c32';
        ctx.fillRect(mx, my, 1 + Math.floor(rand() * 2), 1);
      }
    }
  });

  cache.set(key, tex);
  return tex;
}

export function getFaceTexture(skinHex, eyeColor = '#1c1816', hairHex = '#3b2416', style = 'hero') {
  const key = `face_${skinHex}_${eyeColor}_${hairHex}_${style}`;
  if (cache.has(key)) return cache.get(key);

  const skinStr = typeof skinHex === 'number' ? `#${skinHex.toString(16).padStart(6, '0')}` : skinHex;
  const hairStr = typeof hairHex === 'number' ? `#${hairHex.toString(16).padStart(6, '0')}` : hairHex;

  const tex = makePixelCanvas(8, (ctx) => {
    ctx.fillStyle = skinStr;
    ctx.fillRect(0, 0, 8, 8);

    if (style === 'hero') {
      ctx.fillStyle = hairStr;
      ctx.fillRect(0, 0, 8, 2);
      ctx.fillRect(0, 2, 1, 2);
      ctx.fillRect(7, 2, 1, 2);
      // Eyes
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(1, 4, 2, 1);
      ctx.fillRect(5, 4, 2, 1);
      ctx.fillStyle = eyeColor;
      ctx.fillRect(2, 4, 1, 1);
      ctx.fillRect(5, 4, 1, 1);
      // Subtle nose/mouth
      ctx.fillStyle = shiftColor(skinStr, -0.14);
      ctx.fillRect(3, 6, 2, 1);
    } else if (style === 'zombie') {
      ctx.fillStyle = shiftColor(skinStr, -0.1);
      ctx.fillRect(0, 0, 8, 2);
      ctx.fillStyle = '#182417';
      ctx.fillRect(1, 3, 2, 2);
      ctx.fillRect(5, 3, 2, 2);
      ctx.fillStyle = '#253823';
      ctx.fillRect(2, 6, 4, 1);
    } else if (style === 'skeleton') {
      ctx.fillStyle = '#23201d';
      ctx.fillRect(1, 3, 2, 2);
      ctx.fillRect(5, 3, 2, 2);
      ctx.fillRect(3, 5, 2, 1);
      ctx.fillRect(1, 6, 6, 1);
    } else if (style === 'boomer') {
      ctx.fillStyle = '#141c13';
      ctx.fillRect(1, 2, 2, 2);
      ctx.fillRect(5, 2, 2, 2);
      ctx.fillRect(3, 4, 2, 2);
      ctx.fillRect(2, 5, 1, 2);
      ctx.fillRect(5, 5, 1, 2);
    } else if (style === 'boss') {
      ctx.fillStyle = '#262322';
      ctx.fillRect(0, 2, 8, 2);
      ctx.fillStyle = '#ff441f';
      ctx.fillRect(1, 3, 2, 1);
      ctx.fillRect(5, 3, 2, 1);
      ctx.fillStyle = '#ffb84d';
      ctx.fillRect(2, 3, 1, 1);
      ctx.fillRect(5, 3, 1, 1);
      ctx.fillStyle = '#ff3b1f';
      ctx.fillRect(2, 6, 4, 1);
    }
  });

  cache.set(key, tex);
  return tex;
}

export function getChestTexture() {
  if (cache.has('chest')) return cache.get('chest');
  const tex = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = '#8b572a';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#6b401b';
    ctx.fillRect(0, 0, 16, 2);
    ctx.fillRect(0, 14, 16, 2);
    ctx.fillRect(0, 0, 2, 16);
    ctx.fillRect(14, 0, 2, 16);
    ctx.fillStyle = '#241c18';
    ctx.fillRect(0, 6, 16, 2);
    // Gold lock
    ctx.fillStyle = '#f5c242';
    ctx.fillRect(6, 5, 4, 5);
    ctx.fillStyle = '#c48d1d';
    ctx.fillRect(7, 8, 2, 2);
  });
  cache.set('chest', tex);
  return tex;
}
