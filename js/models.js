import * as THREE from 'three';
import { ENEMY_ROLES, ENEMY_TYPES, PLAYER_COLORS, RARITIES } from './config.js';
import { getArmorTexture, getChestTexture, getFaceTexture } from './textures.js';
import { getTemplate } from './storage.js';

function makeBox(w, h, d, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildWeaponMesh(weaponTemplate, rarity = 'common') {
  const group = new THREE.Group();
  const bladeColor = weaponTemplate?.color ?? 0xd0d8e0;
  const accentColor = weaponTemplate?.accent ?? 0x7a5230;
  const style = weaponTemplate?.style ?? 'sword';
  const isMythic = rarity === 'mythic';
  const isUnique = isMythic || rarity === 'unique' || Boolean(weaponTemplate?.glow);

  const bladeMat = new THREE.MeshStandardMaterial({
    color: bladeColor,
    roughness: isMythic ? 0.18 : 0.3,
    metalness: isMythic ? 0.72 : 0.55,
    emissive: isUnique ? weaponTemplate?.glow || bladeColor : 0x000000,
    emissiveIntensity: isMythic ? 0.68 : isUnique ? 0.38 : 0,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: isMythic ? 0xff9ea8 : isUnique ? 0xfff0b3 : 0xeef4fa,
    roughness: 0.2,
    metalness: 0.78,
    emissive: isMythic ? 0xff2942 : isUnique ? weaponTemplate?.glow || 0xffc845 : 0x000000,
    emissiveIntensity: isMythic ? 0.85 : isUnique ? 0.45 : 0,
  });
  const handleMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.65, metalness: 0.15 });
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.3, metalness: 0.65 });

  if (style === 'gauntlets') {
    const glove = makeBox(0.34, 0.34, 0.38, bladeMat);
    glove.position.set(0, -0.02, 0.06);
    const cuff = makeBox(0.37, 0.15, 0.3, handleMat);
    cuff.position.set(0, 0.15, 0.02);
    const runePlate = makeBox(0.24, 0.16, 0.08, edgeMat);
    runePlate.position.set(0, -0.02, 0.25);
    [-0.11, 0, 0.11].forEach((sx) => {
      const sp = makeBox(0.06, 0.09, 0.16, goldTrimMat);
      sp.position.set(sx, -0.02, 0.29);
      group.add(sp);
    });
    group.add(glove, cuff, runePlate);
    return group;
  }

  if (style === 'shuriken') {
    const barA = makeBox(0.58, 0.07, 0.16, bladeMat);
    const barB = makeBox(0.16, 0.07, 0.58, bladeMat);
    const trimA = makeBox(0.62, 0.04, 0.06, edgeMat);
    const trimB = makeBox(0.06, 0.04, 0.62, edgeMat);
    const hub = makeBox(0.18, 0.12, 0.18, goldTrimMat);
    const star = new THREE.Group();
    star.position.set(0, 0, 0.24);
    star.add(barA, barB, trimA, trimB, hub);
    group.add(star);
    return group;
  }

  if (style === 'spear') {
    const shaft = makeBox(0.1, 0.1, 2.28, handleMat);
    shaft.position.set(0, 0, 0.72);
    const buttCap = makeBox(0.13, 0.13, 0.14, goldTrimMat);
    buttCap.position.set(0, 0, -0.42);
    const collar = makeBox(0.2, 0.2, 0.18, new THREE.MeshLambertMaterial({ color: weaponTemplate?.tassel || 0xd43528 }));
    collar.position.set(0, 0, 1.72);
    const wings = makeBox(0.32, 0.12, 0.14, goldTrimMat);
    wings.position.set(0, 0, 1.84);
    const headBase = makeBox(0.16, 0.28, 0.44, bladeMat);
    headBase.position.set(0, 0, 2.04);
    const headRidge = makeBox(0.19, 0.08, 0.52, edgeMat);
    headRidge.position.set(0, 0, 2.12);
    const headTip = makeBox(0.1, 0.15, 0.34, edgeMat);
    headTip.position.set(0, 0, 2.38);
    group.add(shaft, buttCap, collar, wings, headBase, headRidge, headTip);
    return group;
  }

  if (style === 'whip') {
    const handle = makeBox(0.12, 0.12, 0.44, handleMat);
    handle.position.set(0, 0, 0.18);
    const collar = makeBox(0.16, 0.16, 0.09, goldTrimMat);
    collar.position.set(0, 0, 0.4);
    group.add(handle, collar);
    for (let i = 0; i < 6; i++) {
      const seg = makeBox(0.085 - i * 0.005, 0.085 - i * 0.005, 0.3, i % 2 === 0 ? bladeMat : edgeMat);
      seg.position.set(Math.sin(i * 0.85) * 0.12, -i * 0.03, 0.46 + i * 0.25);
      seg.rotation.y = Math.cos(i * 0.85) * 0.35;
      group.add(seg);
    }
    const tip = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshBasicMaterial({ color: weaponTemplate?.glow || bladeColor })
    );
    tip.position.set(0.04, -0.18, 2.0);
    group.add(tip);
    return group;
  }

  // Standard grip with pommel
  const handle = makeBox(0.11, 0.38, 0.11, handleMat);
  handle.position.set(0, -0.04, 0.12);
  handle.rotation.x = Math.PI / 2;
  const pommelBase = makeBox(0.15, 0.15, 0.14, goldTrimMat);
  pommelBase.position.set(0, -0.04, -0.08);
  group.add(handle, pommelBase);

  if (style === 'axe') {
    const shaft = makeBox(0.11, 0.11, 1.0, handleMat);
    shaft.position.set(0, 0, 0.48);
    const blade = makeBox(0.13, 0.5, 0.44, bladeMat);
    blade.position.set(0, 0.19, 0.78);
    const edge = makeBox(0.08, 0.52, 0.12, edgeMat);
    edge.position.set(0, 0.19, 0.99);
    const backSpike = makeBox(0.1, 0.18, 0.2, goldTrimMat);
    backSpike.position.set(0, -0.12, 0.78);
    group.add(shaft, blade, edge, backSpike);
  } else if (style === 'greataxe') {
    const shaft = makeBox(0.13, 0.13, 1.68, handleMat);
    shaft.position.set(0, 0, 0.76);
    const headTop = makeBox(0.16, 0.76, 0.62, bladeMat);
    headTop.position.set(0, 0.27, 1.32);
    const headBot = makeBox(0.16, 0.66, 0.56, bladeMat);
    headBot.position.set(0, -0.25, 1.32);
    const edgeTop = makeBox(0.09, 0.78, 0.12, edgeMat);
    edgeTop.position.set(0, 0.27, 1.63);
    const edgeBot = makeBox(0.09, 0.68, 0.12, edgeMat);
    edgeBot.position.set(0, -0.25, 1.6);
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: weaponTemplate?.glow || accentColor })
    );
    core.position.set(0, 0.02, 1.32);
    group.add(shaft, headTop, headBot, edgeTop, edgeBot, core);
  } else if (style === 'claymore') {
    const pommel = makeBox(0.2, 0.2, 0.2, goldTrimMat);
    pommel.position.set(0, 0, -0.18);
    const gripLong = makeBox(0.12, 0.12, 0.54, handleMat);
    gripLong.position.set(0, 0, 0.12);
    const guard = makeBox(0.68, 0.2, 0.18, goldTrimMat);
    guard.position.set(0, 0.02, 0.4);
    const blade = makeBox(0.15, 0.36, 1.68, bladeMat);
    blade.position.set(0, 0.02, 1.28);
    const tip = makeBox(0.12, 0.22, 0.28, edgeMat);
    tip.position.set(0, 0.02, 2.22);
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.1, 1.36),
      new THREE.MeshBasicMaterial({ color: weaponTemplate?.glow || 0xffe48a })
    );
    core.position.set(0, 0.02, 1.22);
    group.add(pommel, gripLong, guard, blade, tip, core);
  } else {
    // One-hand Sword / Katana with fuller ridge & tapered tip
    const guard = makeBox(0.42, 0.13, 0.12, goldTrimMat);
    guard.position.set(0, 0.02, 0.26);
    const len = style === 'katana' ? 1.26 : 1.04;
    const blade = makeBox(0.09, 0.19, len, bladeMat);
    blade.position.set(0, 0.02, style === 'katana' ? 0.9 : 0.78);
    const ridge = makeBox(0.11, 0.07, len * 0.84, edgeMat);
    ridge.position.set(0, 0.02, style === 'katana' ? 0.88 : 0.76);
    const tip = makeBox(0.07, 0.12, 0.2, edgeMat);
    tip.position.set(0, 0.02, (style === 'katana' ? 0.9 : 0.78) + len * 0.5 + 0.08);
    group.add(guard, blade, ridge, tip);
  }

  return group;
}

export function buildBowMesh(bowTemplate) {
  const group = new THREE.Group();
  const color = bowTemplate?.color ?? 0x8b5a2b;
  const style = bowTemplate?.style ?? 'bow';
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.32, metalness: 0.65 });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xf2ece1 });

  if (style === 'crossbow') {
    const stock = makeBox(0.14, 0.14, 0.74, mat);
    stock.position.set(0, 0, 0.28);
    const limb = makeBox(0.8, 0.1, 0.12, mat);
    limb.position.set(0, 0.04, 0.54);
    const tipL = makeBox(0.08, 0.12, 0.14, trimMat);
    tipL.position.set(-0.41, 0.04, 0.54);
    const tipR = tipL.clone();
    tipR.position.x = 0.41;
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.03, 0.03), stringMat);
    string.position.set(0, 0.04, 0.28);
    group.add(stock, limb, tipL, tipR, string);
  } else {
    const topLimb = makeBox(0.1, 0.46, 0.1, mat);
    topLimb.position.set(0, 0.25, 0.22);
    topLimb.rotation.x = -0.35;
    const botLimb = makeBox(0.1, 0.46, 0.1, mat);
    botLimb.position.set(0, -0.25, 0.22);
    botLimb.rotation.x = 0.35;
    const grip = makeBox(0.13, 0.22, 0.13, trimMat);
    grip.position.set(0, 0, 0.28);
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.8, 0.03), stringMat);
    string.position.set(0, 0, 0.1);
    group.add(topLimb, botLimb, grip, string);
  }
  return group;
}

export function buildHelmetMesh(helmetTemplate) {
  const group = new THREE.Group();
  if (!helmetTemplate) return group;
  const style = helmetTemplate.style || 'cap';
  const mainMat = new THREE.MeshStandardMaterial({
    color: helmetTemplate.color ?? 0xaab4be,
    roughness: 0.38,
    metalness: style === 'cap' || style === 'hood' ? 0.08 : 0.52,
    emissive: helmetTemplate.glow || 0x000000,
    emissiveIntensity: helmetTemplate.glow ? 0.32 : 0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: helmetTemplate.trim ?? 0x5c6670,
    roughness: 0.3,
    metalness: 0.58,
  });

  if (style === 'cap') {
    const dome = makeBox(0.62, 0.22, 0.62, mainMat);
    dome.position.set(0, 0.22, 0);
    const band = makeBox(0.64, 0.08, 0.64, trimMat);
    band.position.set(0, 0.15, 0);
    const brim = makeBox(0.58, 0.07, 0.24, trimMat);
    brim.position.set(0, 0.14, 0.35);
    const feather = makeBox(0.08, 0.28, 0.14, new THREE.MeshLambertMaterial({ color: 0xe84d3d }));
    feather.position.set(0.28, 0.34, -0.05);
    feather.rotation.z = -0.25;
    group.add(dome, band, brim, feather);
  } else if (style === 'knight') {
    const top = makeBox(0.64, 0.24, 0.64, mainMat);
    top.position.set(0, 0.22, 0);
    const back = makeBox(0.64, 0.5, 0.14, mainMat);
    back.position.set(0, 0.04, -0.27);
    const leftSide = makeBox(0.11, 0.44, 0.58, mainMat);
    leftSide.position.set(-0.29, 0.04, 0);
    const rightSide = makeBox(0.11, 0.44, 0.58, mainMat);
    rightSide.position.set(0.29, 0.04, 0);
    const brow = makeBox(0.66, 0.09, 0.12, trimMat);
    brow.position.set(0, 0.14, 0.31);
    const crest = makeBox(0.13, 0.24, 0.58, trimMat);
    crest.position.set(0, 0.39, -0.04);
    const plume = makeBox(0.1, 0.16, 0.34, new THREE.MeshLambertMaterial({ color: 0xd9382b }));
    plume.position.set(0, 0.5, -0.14);
    group.add(top, back, leftSide, rightSide, brow, crest, plume);
  } else if (style === 'hood') {
    const cowlTop = makeBox(0.66, 0.22, 0.68, mainMat);
    cowlTop.position.set(0, 0.24, -0.02);
    const cowlBack = makeBox(0.64, 0.56, 0.18, mainMat);
    cowlBack.position.set(0, 0.04, -0.27);
    const cowlL = makeBox(0.1, 0.46, 0.56, mainMat);
    cowlL.position.set(-0.29, 0.06, -0.02);
    const cowlR = cowlL.clone();
    cowlR.position.x = 0.29;
    const trim = makeBox(0.68, 0.08, 0.11, trimMat);
    trim.position.set(0, 0.16, 0.31);
    group.add(cowlTop, cowlBack, cowlL, cowlR, trim);
  } else if (style === 'crown') {
    const cushion = makeBox(0.54, 0.16, 0.54, new THREE.MeshLambertMaterial({ color: 0x7a1e2e }));
    cushion.position.set(0, 0.28, 0);
    const band = makeBox(0.64, 0.15, 0.64, mainMat);
    band.position.set(0, 0.27, 0);
    const pts = [
      [-0.24, 0.41, 0.27],
      [0, 0.46, 0.29],
      [0.24, 0.41, 0.27],
      [-0.24, 0.41, -0.27],
      [0.24, 0.41, -0.27],
    ];
    pts.forEach(([px, py, pz]) => {
      const spike = makeBox(0.11, 0.18, 0.11, mainMat);
      spike.position.set(px, py, pz);
      group.add(spike);
    });
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshBasicMaterial({ color: helmetTemplate.trim || 0xff492e })
    );
    gem.position.set(0, 0.32, 0.34);
    group.add(cushion, band, gem);
  } else if (style === 'horned') {
    const dome = makeBox(0.66, 0.28, 0.66, mainMat);
    dome.position.set(0, 0.22, 0);
    const guard = makeBox(0.14, 0.24, 0.12, trimMat);
    guard.position.set(0, 0.08, 0.32);
    const hornL = makeBox(0.14, 0.34, 0.14, trimMat);
    hornL.position.set(-0.38, 0.36, 0.05);
    hornL.rotation.z = 0.48;
    const tipL = makeBox(0.1, 0.22, 0.1, new THREE.MeshBasicMaterial({ color: helmetTemplate.glow || 0xffe4a3 }));
    tipL.position.set(-0.48, 0.54, 0.05);
    tipL.rotation.z = 0.22;
    const hornR = hornL.clone();
    hornR.position.x = 0.38;
    hornR.rotation.z = -0.48;
    const tipR = tipL.clone();
    tipR.position.x = 0.48;
    tipR.rotation.z = -0.22;
    group.add(dome, guard, hornL, tipL, hornR, tipR);
  }
  return group;
}

export function buildOffhandMesh(offhandTemplate) {
  const group = new THREE.Group();
  if (!offhandTemplate) return group;
  const style = offhandTemplate.style || 'shield';
  const mainMat = new THREE.MeshStandardMaterial({
    color: offhandTemplate.color ?? 0x8a5b32,
    roughness: 0.36,
    metalness: style === 'shield' ? 0.22 : 0.55,
    emissive: offhandTemplate.glow || 0x000000,
    emissiveIntensity: offhandTemplate.glow ? 0.45 : 0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: offhandTemplate.trim ?? 0x5c6670,
    roughness: 0.3,
    metalness: 0.62,
  });

  if (style === 'orb') {
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.25, 0),
      new THREE.MeshStandardMaterial({
        color: offhandTemplate.color || 0x38e882,
        emissive: offhandTemplate.glow || 0x29b864,
        emissiveIntensity: 0.78,
        roughness: 0.15,
      })
    );
    orb.position.set(-0.08, -0.05, 0.24);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.036, 6, 18), trimMat);
    ring.position.copy(orb.position);
    ring.rotation.x = Math.PI / 3;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 6, 16), new THREE.MeshBasicMaterial({ color: offhandTemplate.glow || 0x7dffb5 }));
    ring2.position.copy(orb.position);
    ring2.rotation.y = Math.PI / 3;
    group.add(orb, ring, ring2);
    group.userData.spinOrb = orb;
    group.userData.spinRing = ring;
  } else if (style === 'tower' || style === 'aegis') {
    const board = makeBox(0.13, 0.9, 0.6, mainMat);
    board.position.set(-0.14, 0.02, 0.14);
    const rimTop = makeBox(0.16, 0.12, 0.64, trimMat);
    rimTop.position.set(-0.14, 0.42, 0.14);
    const rimBot = makeBox(0.16, 0.1, 0.64, trimMat);
    rimBot.position.set(-0.14, -0.38, 0.14);
    const crossV = makeBox(0.17, 0.68, 0.1, trimMat);
    crossV.position.set(-0.15, 0.02, 0.14);
    const boss = makeBox(0.2, 0.24, 0.24, trimMat);
    boss.position.set(-0.16, 0.06, 0.14);
    group.add(board, rimTop, rimBot, crossV, boss);
  } else {
    const board = makeBox(0.13, 0.58, 0.58, mainMat);
    board.position.set(-0.13, 0.0, 0.12);
    const rim = makeBox(0.15, 0.62, 0.08, trimMat);
    rim.position.set(-0.13, 0.0, 0.39);
    const rimBack = rim.clone();
    rimBack.position.z = -0.15;
    const boss = makeBox(0.18, 0.2, 0.2, trimMat);
    boss.position.set(-0.15, 0.0, 0.12);
    group.add(board, rim, rimBack, boss);
  }
  return group;
}

export function buildVoxelHero(colorIdx = 0, gear = {}) {
  const palette = PLAYER_COLORS[colorIdx % PLAYER_COLORS.length];
  const root = new THREE.Group();

  let currentWeaponStyle = getTemplate('weapon', gear.weaponTemplateId)?.style || 'sword';

  const armorTmpl = getTemplate('armor', gear.armorTemplateId);
  const helmetTmpl = getTemplate('helmet', gear.helmetTemplateId);
  const weaponTmpl = getTemplate('weapon', gear.weaponTemplateId);
  const bowTmpl = getTemplate('bow', gear.bowTemplateId);
  const offhandTmpl = getTemplate('offhand', gear.offhandTemplateId);

  const skinMat = new THREE.MeshLambertMaterial({ color: palette.skin });
  const faceMat = new THREE.MeshLambertMaterial({
    map: getFaceTexture(palette.skin, '#1b1714', palette.hair, 'hero'),
  });
  const hairMat = new THREE.MeshLambertMaterial({ color: palette.hair });
  const pantsMat = new THREE.MeshLambertMaterial({ color: 0x323745 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2b221c, roughness: 0.75 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.7 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: 0xf0c24d, roughness: 0.28, metalness: 0.72 });

  const rarityAccent =
    gear.weaponRarity === 'mythic'
      ? 0xff4258
      : gear.weaponRarity === 'unique'
        ? 0xffc845
        : palette.tunic;

  const shadowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.68, 28),
    new THREE.MeshBasicMaterial({
      color: rarityAccent,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    })
  );
  shadowRing.rotation.x = -Math.PI / 2;
  shadowRing.position.y = 0.035;
  root.add(shadowRing);

  const body = new THREE.Group();
  root.add(body);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.16, 0.56, 0);
  const leftLeg = makeBox(0.24, 0.38, 0.26, pantsMat);
  leftLeg.position.y = -0.19;
  const leftBoot = makeBox(0.27, 0.2, 0.31, bootMat);
  leftBoot.position.set(0, -0.46, 0.02);
  const leftCuff = makeBox(0.28, 0.07, 0.3, buckleMat);
  leftCuff.position.y = -0.35;
  leftLegPivot.add(leftLeg, leftBoot, leftCuff);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.16, 0.56, 0);
  const rightLeg = makeBox(0.24, 0.38, 0.26, pantsMat);
  rightLeg.position.y = -0.19;
  const rightBoot = makeBox(0.27, 0.2, 0.31, bootMat);
  rightBoot.position.set(0, -0.46, 0.02);
  const rightCuff = makeBox(0.28, 0.07, 0.3, buckleMat);
  rightCuff.position.y = -0.35;
  rightLegPivot.add(rightLeg, rightBoot, rightCuff);

  const upperPivot = new THREE.Group();
  upperPivot.position.y = 0.56;
  body.add(leftLegPivot, rightLegPivot, upperPivot);

  const makeTorsoMats = (aTmpl) => {
    const tex = getArmorTexture(aTmpl.color ?? palette.tunic, aTmpl.trim ?? 0x8f6239, aTmpl.style);
    const sideMat = new THREE.MeshStandardMaterial({
      color: aTmpl.color ?? palette.tunic,
      roughness: 0.55,
      metalness: aTmpl.style === 'plate' ? 0.45 : 0.1,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.5,
      metalness: aTmpl.style === 'plate' ? 0.42 : 0.1,
    });
    return [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
  };

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.66, 0.36), makeTorsoMats(armorTmpl));
  torso.castShadow = true;
  torso.receiveShadow = true;
  torso.position.y = 0.33;

  // 3D Leather Belt + Golden Buckle + Shoulder Collar Trim
  const belt = makeBox(0.62, 0.11, 0.4, beltMat);
  belt.position.y = 0.08;
  const buckle = makeBox(0.16, 0.13, 0.06, buckleMat);
  buckle.position.set(0, 0.08, 0.2);
  const collar = makeBox(0.6, 0.09, 0.39, buckleMat);
  collar.position.y = 0.64;
  upperPivot.add(torso, belt, buckle, collar);

  // Flowing Cape with Gold Hem Trim
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.62, -0.2);
  const capeMat = new THREE.MeshLambertMaterial({ color: armorTmpl.capeColor ?? palette.tunic });
  const cape = makeBox(0.52, 0.72, 0.06, capeMat);
  cape.position.set(0, -0.35, -0.02);
  const capeHem = makeBox(0.54, 0.08, 0.07, buckleMat);
  capeHem.position.set(0, -0.68, -0.02);
  capePivot.add(cape, capeHem);
  upperPivot.add(capePivot);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.95;
  const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.54), headMats);
  head.castShadow = true;
  const helmetAnchor = new THREE.Group();
  helmetAnchor.add(buildHelmetMesh(helmetTmpl));
  headGroup.add(head, helmetAnchor);
  upperPivot.add(headGroup);

  const armMat = new THREE.MeshLambertMaterial({ color: armorTmpl.color ?? palette.tunic });
  const pauldronMat = new THREE.MeshStandardMaterial({
    color: armorTmpl.trim ?? 0x8f6239,
    roughness: 0.36,
    metalness: 0.48,
  });

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.42, 0.58, 0);
  const leftPauldron = makeBox(0.3, 0.22, 0.32, pauldronMat);
  leftPauldron.position.y = -0.01;
  const leftArm = makeBox(0.22, 0.54, 0.22, armMat);
  leftArm.position.y = -0.26;
  const leftBracer = makeBox(0.25, 0.14, 0.25, pauldronMat);
  leftBracer.position.y = -0.44;
  const offhandAnchor = new THREE.Group();
  offhandAnchor.position.set(-0.04, -0.4, 0.04);
  const leftGauntletAnchor = new THREE.Group();
  leftGauntletAnchor.position.set(0, -0.46, 0.14);
  leftArmPivot.add(leftPauldron, leftArm, leftBracer, offhandAnchor, leftGauntletAnchor);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.42, 0.58, 0);
  const rightPauldron = makeBox(0.3, 0.22, 0.32, pauldronMat);
  rightPauldron.position.y = -0.01;
  const rightArm = makeBox(0.22, 0.54, 0.22, armMat);
  rightArm.position.y = -0.26;
  const rightBracer = makeBox(0.25, 0.14, 0.25, pauldronMat);
  rightBracer.position.y = -0.44;
  const weaponAnchor = new THREE.Group();
  weaponAnchor.position.set(0, -0.46, 0.14);
  const bowAnchor = new THREE.Group();
  bowAnchor.position.set(0, -0.42, 0.18);
  bowAnchor.visible = false;
  rightArmPivot.add(rightPauldron, rightArm, rightBracer, weaponAnchor, bowAnchor);

  upperPivot.add(leftArmPivot, rightArmPivot);

  const applyGearVisuals = (g) => {
    const aT = getTemplate('armor', g.armorTemplateId);
    const hT = getTemplate('helmet', g.helmetTemplateId);
    const wT = getTemplate('weapon', g.weaponTemplateId);
    const bT = getTemplate('bow', g.bowTemplateId);
    const oT = getTemplate('offhand', g.offhandTemplateId);
    currentWeaponStyle = wT.style || 'sword';

    torso.material = makeTorsoMats(aT);
    armMat.color.setHex(aT.color ?? palette.tunic);
    pauldronMat.color.setHex(aT.trim ?? 0x8f6239);
    capeMat.color.setHex(aT.capeColor ?? palette.tunic);

    helmetAnchor.clear();
    helmetAnchor.add(buildHelmetMesh(hT));

    weaponAnchor.clear();
    weaponAnchor.add(buildWeaponMesh(wT, g.weaponRarity));

    bowAnchor.clear();
    bowAnchor.add(buildBowMesh(bT));

    // When equipping gauntlets or dualswords, mount the paired weapon on the left hand!
    leftGauntletAnchor.clear();
    offhandAnchor.clear();
    if (currentWeaponStyle === 'gauntlets') {
      leftGauntletAnchor.add(buildWeaponMesh(wT, g.weaponRarity));
    } else if (currentWeaponStyle === 'dualswords') {
      const offSwordTmpl = {
        ...wT,
        style: 'sword',
        color: wT.offColor ?? wT.color,
        glow: wT.offGlow ?? wT.glow,
      };
      leftGauntletAnchor.add(buildWeaponMesh(offSwordTmpl, g.weaponRarity));
    } else {
      offhandAnchor.add(buildOffhandMesh(oT));
    }
  };

  applyGearVisuals(gear);

  return {
    root,
    body,
    upperPivot,
    setGear: applyGearVisuals,
    animate(time, speed, swingProg, combo, rollProg, bowProg = 0, cloaked = false) {
      shadowRing.material.opacity = cloaked ? 0.22 : 0.62;

      const offChild = offhandAnchor.children[0];
      if (offChild?.userData?.spinOrb) {
        offChild.userData.spinOrb.rotation.y = time * 3.2;
        offChild.userData.spinRing.rotation.z = time * 2.1;
      }

      if (rollProg > 0) {
        body.rotation.x = rollProg * Math.PI * 2;
        body.position.y = Math.sin(rollProg * Math.PI) * 0.55;
        upperPivot.rotation.x = 0;
        upperPivot.rotation.y = 0;
        capePivot.rotation.x = 0.9;
        return;
      }

      body.rotation.x = 0;
      const walk = Math.min(1, speed / 5.2);
      const breath = Math.sin(time * 3.2) * 0.025 * (1 - walk);
      const bob = Math.abs(Math.sin(time * 13)) * 0.09 * walk;
      body.position.y = bob + breath;

      upperPivot.rotation.x = walk * 0.16;
      capePivot.rotation.x = 0.12 + walk * 0.62 + Math.sin(time * 9) * (0.04 + walk * 0.12);

      const stride = Math.sin(time * 13) * 0.72 * walk;
      leftLegPivot.rotation.x = stride;
      rightLegPivot.rotation.x = -stride;

      const usingBow = bowProg > 0;
      weaponAnchor.visible = !usingBow;
      bowAnchor.visible = usingBow;

      if (usingBow) {
        upperPivot.rotation.y = -0.35;
        rightArmPivot.rotation.x = -1.45;
        rightArmPivot.rotation.y = 0.25;
        rightArmPivot.rotation.z = 0;
        leftArmPivot.rotation.x = -1.25;
        leftArmPivot.rotation.y = 0;
      } else if (swingProg > 0) {
        const s = Math.sin(swingProg * Math.PI);
        if (currentWeaponStyle === 'gauntlets') {
          if (combo === 2) {
            upperPivot.rotation.y = 0;
            rightArmPivot.rotation.x = -1.75 * s;
            leftArmPivot.rotation.x = -1.75 * s;
          } else if (combo === 1) {
            upperPivot.rotation.y = -0.5 * s;
            leftArmPivot.rotation.x = -1.9 * s;
            rightArmPivot.rotation.x = -0.4;
          } else {
            upperPivot.rotation.y = 0.5 * s;
            rightArmPivot.rotation.x = -1.9 * s;
            leftArmPivot.rotation.x = -0.4;
          }
          rightArmPivot.rotation.y = 0;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.y = 0;
        } else if (currentWeaponStyle === 'dualswords') {
          // Alternating twin sword slashes + 3rd hit X-cross dual cleave!
          if (combo === 2) {
            upperPivot.rotation.y = 0;
            rightArmPivot.rotation.x = -1.85 + s * 2.2;
            rightArmPivot.rotation.y = -0.8 + s * 1.65;
            rightArmPivot.rotation.z = 0;
            leftArmPivot.rotation.x = -1.85 + s * 2.2;
            leftArmPivot.rotation.y = 0.8 - s * 1.65;
          } else if (combo === 1) {
            upperPivot.rotation.y = 0.45 - s * 1.05;
            leftArmPivot.rotation.x = -1.8 + s * 2.35;
            leftArmPivot.rotation.y = 0.65 - s * 1.35;
            rightArmPivot.rotation.x = -0.45;
            rightArmPivot.rotation.y = 0;
            rightArmPivot.rotation.z = 0;
          } else {
            upperPivot.rotation.y = -0.45 + s * 1.05;
            rightArmPivot.rotation.x = -1.8 + s * 2.35;
            rightArmPivot.rotation.y = -0.65 + s * 1.35;
            rightArmPivot.rotation.z = 0;
            leftArmPivot.rotation.x = -0.45;
            leftArmPivot.rotation.y = 0;
          }
        } else if (currentWeaponStyle === 'whip') {
          upperPivot.rotation.y = -0.3 + s * 0.65;
          rightArmPivot.rotation.x = -2.3 + s * 2.55;
          rightArmPivot.rotation.y = -0.2 + s * 0.4;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.x = -0.35;
          leftArmPivot.rotation.y = 0;
        } else if (currentWeaponStyle === 'spear') {
          // Crisp straight forward spear thrust!
          upperPivot.rotation.y = -0.35 + s * 0.55;
          rightArmPivot.rotation.x = -1.55;
          rightArmPivot.rotation.y = 0;
          rightArmPivot.rotation.z = 0;
          weaponAnchor.position.z = 0.14 + s * 0.68;
          leftArmPivot.rotation.x = -0.9;
          leftArmPivot.rotation.y = 0.35;
        } else if (currentWeaponStyle === 'shuriken') {
          // Ninja flick throw!
          upperPivot.rotation.y = -0.4 + s * 0.85;
          rightArmPivot.rotation.x = -1.7 + s * 1.4;
          rightArmPivot.rotation.y = -0.5 + s * 1.1;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.x = -0.6;
          leftArmPivot.rotation.y = 0;
        } else if (combo === 2) {
          upperPivot.rotation.y = swingProg * Math.PI * 2;
          rightArmPivot.rotation.x = -1.55;
          rightArmPivot.rotation.z = -0.75;
          leftArmPivot.rotation.x = -0.45;
          leftArmPivot.rotation.y = 0;
        } else if (combo === 1) {
          upperPivot.rotation.y = 0.45 - s * 1.1;
          rightArmPivot.rotation.x = -1.6 + s * 2.1;
          rightArmPivot.rotation.y = 0.7 - s * 1.4;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.x = -0.5;
          leftArmPivot.rotation.y = 0;
        } else {
          upperPivot.rotation.y = -0.45 + s * 1.1;
          rightArmPivot.rotation.x = -1.8 + s * 2.4;
          rightArmPivot.rotation.y = -0.6 + s * 1.3;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.x = -0.4;
          leftArmPivot.rotation.y = 0;
        }
      } else {
        upperPivot.rotation.y = Math.sin(time * 13) * 0.08 * walk;
        rightArmPivot.rotation.x = stride * 0.55 - 0.28;
        rightArmPivot.rotation.y = 0;
        rightArmPivot.rotation.z = 0;
        weaponAnchor.position.z = 0.14;
        leftArmPivot.rotation.x = -stride * 0.55 - 0.18;
        leftArmPivot.rotation.y = 0;
      }
    },
  };
}

export function buildEnemyMesh(typeId, isElite = false) {
  const cfg = ENEMY_TYPES[typeId] || ENEMY_TYPES.zombie;
  const roleInfo = ENEMY_ROLES[cfg.role] || ENEMY_ROLES.warrior;
  const root = new THREE.Group();
  const body = new THREE.Group();
  const eliteScale = isElite && !cfg.boss ? 1.18 : 1.0;
  body.scale.setScalar(cfg.scale * eliteScale);
  root.add(body);

  if (isElite && !cfg.boss) {
    const eliteHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.92, 20),
      new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    eliteHalo.rotation.x = -Math.PI / 2;
    eliteHalo.position.y = 0.055;
    const eliteCrest = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd24c })
    );
    eliteCrest.position.y = 2.02;
    body.add(eliteCrest);
    root.add(eliteHalo);
  }

  const skinMat = new THREE.MeshLambertMaterial({ color: cfg.bodyColor });
  const shirtMat = new THREE.MeshLambertMaterial({ color: cfg.shirtColor });
  const pantsMat = new THREE.MeshLambertMaterial({ color: cfg.pantsColor });
  const accentMat = new THREE.MeshLambertMaterial({ color: cfg.accentColor || 0xd9a845 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xb6c0ca, metalness: 0.55, roughness: 0.35 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4423 });
  const faceStyle = cfg.faceStyle || (cfg.boss ? 'boss' : typeId);
  const faceMat = new THREE.MeshLambertMaterial({
    map: getFaceTexture(cfg.bodyColor, '#181818', cfg.bodyColor, faceStyle),
  });

  const allMats = [skinMat, shirtMat, pantsMat, faceMat];

  const leftLeg = makeBox(0.24, 0.56, 0.24, pantsMat);
  leftLeg.position.set(-0.15, 0.28, 0);
  const rightLeg = makeBox(0.24, 0.56, 0.24, pantsMat);
  rightLeg.position.set(0.15, 0.28, 0);

  const isHoverBoss = cfg.bossStyle === 'reaper' || cfg.bossStyle === 'lich';
  if (isHoverBoss) {
    leftLeg.visible = false;
    rightLeg.visible = false;
  }

  const torso = makeBox(cfg.boss ? 0.84 : 0.56, 0.68, cfg.boss ? 0.52 : 0.34, shirtMat);
  torso.position.y = 0.9;

  const headMats = [skinMat, skinMat, skinMat, skinMat, faceMat, skinMat];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), headMats);
  head.castShadow = true;
  head.position.y = 1.5;

  body.add(leftLeg, rightLeg, torso, head);

  let leftArm = null;
  let rightArm = null;
  if (!cfg.exploder) {
    leftArm = makeBox(cfg.boss ? 0.3 : 0.2, 0.64, cfg.boss ? 0.3 : 0.2, skinMat);
    leftArm.position.set(cfg.boss ? -0.6 : -0.4, 1.0, 0.22);
    leftArm.rotation.x = typeId === 'zombie' ? -1.35 : -0.62;

    rightArm = makeBox(cfg.boss ? 0.3 : 0.2, 0.64, cfg.boss ? 0.3 : 0.2, skinMat);
    rightArm.position.set(cfg.boss ? 0.6 : 0.4, 1.0, 0.22);
    rightArm.rotation.x = typeId === 'zombie' ? -1.35 : -0.62;
    body.add(leftArm, rightArm);
  } else {
    // Boomer chest warning core
    const boomCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.38),
      new THREE.MeshBasicMaterial({ color: 0xb8ff66 })
    );
    boomCore.position.set(0, 0.92, 0);
    body.add(boomCore);
  }

  // 5 Distinct Epic Boss 3D Models
  let bossOrbit = null;
  let bossWingL = null;
  let bossWingR = null;
  if (cfg.boss) {
    const glowHex = cfg.glowColor || 0xff3b1f;
    const glowMat = new THREE.MeshBasicMaterial({ color: glowHex });
    const bStyle = cfg.bossStyle || 'golem';

    if (bStyle === 'golem') {
      // 1. Tomb Redstone Golem: mossy stone colossus, glowing core, monolith shoulders, glowing knuckles
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), glowMat);
      core.position.set(0, 0.92, 0.28);
      const backCrystal = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.24), glowMat);
      backCrystal.position.set(0, 1.05, -0.3);
      const spL = makeBox(0.42, 0.34, 0.48, pantsMat);
      spL.position.set(-0.62, 1.28, 0);
      const spR = makeBox(0.42, 0.42, 0.48, pantsMat);
      spR.position.set(0.62, 1.32, 0);
      const brow = makeBox(0.58, 0.14, 0.58, pantsMat);
      brow.position.y = 0.24;
      head.add(brow);
      if (leftArm && rightArm) {
        const knL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.34), glowMat);
        knL.position.y = -0.28;
        leftArm.add(knL);
        rightArm.add(knL.clone());
      }
      body.add(core, backCrystal, spL, spR);
    } else if (bStyle === 'forge') {
      // 2. Forge Titan: Iron Horned Furnace Crown + Molten Vents + Colossal Magma War-Hammer + Orbiting Embers
      const furnaceCore = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.58), glowMat);
      furnaceCore.position.set(0, 0.92, 0);
      const chimneyL = makeBox(0.24, 0.55, 0.24, pantsMat);
      chimneyL.position.set(-0.46, 1.48, -0.18);
      const chimneyR = chimneyL.clone();
      chimneyR.position.x = 0.46;
      const ventTopL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), glowMat);
      ventTopL.position.set(-0.46, 1.78, -0.18);
      const ventTopR = ventTopL.clone();
      ventTopR.position.x = 0.46;
      body.add(furnaceCore, chimneyL, chimneyR, ventTopL, ventTopR);

      // Horned Furnace Crown
      const crown = makeBox(0.58, 0.16, 0.58, metalMat);
      crown.position.y = 0.26;
      const hornL = makeBox(0.14, 0.42, 0.14, glowMat);
      hornL.position.set(-0.34, 0.44, 0);
      hornL.rotation.z = 0.4;
      const hornR = hornL.clone();
      hornR.position.x = 0.34;
      hornR.rotation.z = -0.4;
      head.add(crown, hornL, hornR);

      // Colossal Magma War-Hammer in right hand
      if (rightArm) {
        const haft = makeBox(0.12, 1.45, 0.12, metalMat);
        haft.position.set(0, -0.5, 0.22);
        haft.rotation.x = 1.15;
        const hammer = makeBox(0.46, 0.46, 0.86, pantsMat);
        hammer.position.y = -0.68;
        const magmaBand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.9), glowMat);
        hammer.add(magmaBand);
        haft.add(hammer);
        rightArm.add(haft);
      }

      // Orbiting Ember Cubes
      bossOrbit = new THREE.Group();
      bossOrbit.position.y = 1.0;
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const emb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), glowMat);
        emb.position.set(Math.cos(ang) * 1.1, (i % 2) * 0.2, Math.sin(ang) * 1.1);
        bossOrbit.add(emb);
      }
      body.add(bossOrbit);
    } else if (bStyle === 'reaper') {
      // 3. Void Reaper: Hovering Spectral Shadow Lord + Curved Obsidian Scythe + Violet Orbiting Shards
      const cloakTail = makeBox(0.76, 0.72, 0.44, shirtMat);
      cloakTail.position.set(0, 0.32, 0);
      const hemGlow = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.48), glowMat);
      hemGlow.position.set(0, 0.02, 0);
      const collarL = makeBox(0.28, 0.38, 0.38, pantsMat);
      collarL.position.set(-0.52, 1.3, -0.05);
      collarL.rotation.z = 0.25;
      const collarR = collarL.clone();
      collarR.position.x = 0.52;
      collarR.rotation.z = -0.25;
      body.add(cloakTail, hemGlow, collarL, collarR);

      // Hood + Twin Curved Void Horns
      const hood = makeBox(0.62, 0.56, 0.6, pantsMat);
      hood.position.set(0, 0.06, -0.06);
      const hL = makeBox(0.12, 0.48, 0.12, glowMat);
      hL.position.set(-0.34, 0.42, 0.04);
      hL.rotation.z = 0.5;
      const hR = hL.clone();
      hR.position.x = 0.34;
      hR.rotation.z = -0.5;
      head.add(hood, hL, hR);

      // Colossal Void Scythe
      if (rightArm) {
        const pole = makeBox(0.1, 1.75, 0.1, pantsMat);
        pole.position.set(0.08, -0.35, 0.26);
        pole.rotation.x = 1.0;
        const bladeA = makeBox(0.1, 0.26, 0.92, glowMat);
        bladeA.position.set(0, -0.82, 0.42);
        const bladeB = makeBox(0.09, 0.18, 0.45, new THREE.MeshBasicMaterial({ color: 0xf4ccff }));
        bladeB.position.set(0, -0.72, 0.96);
        bladeB.rotation.x = 0.5;
        pole.add(bladeA, bladeB);
        rightArm.add(pole);
      }

      bossOrbit = new THREE.Group();
      bossOrbit.position.y = 0.95;
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
        shard.position.set(Math.cos(ang) * 1.08, Math.sin(i * 1.5) * 0.2, Math.sin(ang) * 1.08);
        bossOrbit.add(shard);
      }
      body.add(bossOrbit);
    } else if (bStyle === 'lich') {
      // 4. Frost Lich: Hovering Ice Monarch + 5-Spire Ice Crown + Orbiting Shards + Permafrost Staff
      const frostRobe = makeBox(0.76, 0.72, 0.46, shirtMat);
      frostRobe.position.set(0, 0.32, 0);
      const furTrim = makeBox(0.92, 0.18, 0.56, new THREE.MeshLambertMaterial({ color: 0xdff6ff }));
      furTrim.position.set(0, 1.24, 0);
      const iceCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), glowMat);
      iceCore.position.set(0, 0.92, 0.28);
      body.add(frostRobe, furTrim, iceCore);

      // Jagged 5-Spire Ice Crystal Crown
      const crownBase = makeBox(0.58, 0.14, 0.58, glowMat);
      crownBase.position.y = 0.28;
      head.add(crownBase);
      [
        [-0.24, 0.46, 0.22, 0.28],
        [0, 0.56, 0.24, 0.42],
        [0.24, 0.46, 0.22, 0.28],
        [-0.22, 0.44, -0.22, 0.24],
        [0.22, 0.44, -0.22, 0.24],
      ].forEach(([cx, cy, cz, ch]) => {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, ch, 4), glowMat);
        sp.position.set(cx, cy, cz);
        head.add(sp);
      });

      // Giant Permafrost Staff
      if (rightArm) {
        const staff = makeBox(0.11, 1.85, 0.11, metalMat);
        staff.position.set(0.08, -0.2, 0.28);
        staff.rotation.x = 0.55;
        const prongL = makeBox(0.08, 0.38, 0.08, glowMat);
        prongL.position.set(-0.18, 0.98, 0);
        prongL.rotation.z = 0.3;
        const prongR = prongL.clone();
        prongR.position.x = 0.18;
        prongR.rotation.z = -0.3;
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshBasicMaterial({ color: 0xc2f8ff }));
        orb.position.y = 1.06;
        staff.add(prongL, prongR, orb);
        rightArm.add(staff);
      }

      bossOrbit = new THREE.Group();
      bossOrbit.position.y = 1.05;
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 4), glowMat);
        crystal.position.set(Math.cos(ang) * 1.12, (i % 2) * 0.18, Math.sin(ang) * 1.12);
        bossOrbit.add(crystal);
      }
      body.add(bossOrbit);
    } else if (bStyle === 'dragon') {
      // 5. Crimson Dragon Lord: Huge Articulated Flapping Dragon Wings + Horns + Crown + Dragon Greatsword
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc845, metalness: 0.72, roughness: 0.25 });
      const scaleChest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.58), glowMat);
      scaleChest.position.set(0, 0.92, 0);
      const spL = makeBox(0.44, 0.32, 0.48, goldMat);
      spL.position.set(-0.62, 1.28, 0);
      const spR = spL.clone();
      spR.position.x = 0.62;
      body.add(scaleChest, spL, spR);

      // Swept Dragon Horns + Emperor Crown
      const crown = makeBox(0.6, 0.18, 0.6, goldMat);
      crown.position.y = 0.26;
      const hornL = makeBox(0.14, 0.54, 0.14, goldMat);
      hornL.position.set(-0.34, 0.48, -0.08);
      hornL.rotation.set(-0.35, 0, 0.48);
      const hornR = hornL.clone();
      hornR.position.x = 0.34;
      hornR.rotation.z = -0.48;
      head.add(crown, hornL, hornR);

      // Giant Articulated Dragon Wings!
      const wingMembraneMat = new THREE.MeshStandardMaterial({
        color: 0x6e121e,
        emissive: 0x8a1020,
        emissiveIntensity: 0.35,
        roughness: 0.5,
      });
      const makeWing = (side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.38, 1.18, -0.26);
        const spar = makeBox(1.15, 0.14, 0.12, pantsMat);
        spar.position.set(side * 0.55, 0.22, -0.14);
        spar.rotation.z = side * 0.32;
        const web1 = makeBox(0.95, 0.72, 0.06, wingMembraneMat);
        web1.position.set(side * 0.56, -0.06, -0.16);
        const web2 = makeBox(0.72, 0.54, 0.06, wingMembraneMat);
        web2.position.set(side * 1.18, 0.12, -0.22);
        const tipGlow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.14), glowMat);
        tipGlow.position.set(side * 1.48, 0.38, -0.24);
        pivot.add(spar, web1, web2, tipGlow);
        return pivot;
      };
      bossWingL = makeWing(-1);
      bossWingR = makeWing(1);
      body.add(bossWingL, bossWingR);

      // Colossal Dragon-Fire Greatsword
      if (rightArm) {
        const guard = makeBox(0.65, 0.16, 0.16, goldMat);
        guard.position.set(0, -0.34, 0.28);
        const blade = makeBox(0.18, 1.55, 0.14, glowMat);
        blade.position.set(0, -1.12, 0.44);
        blade.rotation.x = 0.25;
        rightArm.add(guard, blade);
      }
    }
  }

  // Distinct 3D Class Gear & Silhouettes
  const prop = cfg.weaponProp;
  if (prop === 'sword' && rightArm) {
    const blade = makeBox(0.08, 0.62, 0.14, metalMat);
    blade.position.set(0, -0.48, 0.18);
    blade.rotation.x = 1.1;
    rightArm.add(blade);
  } else if (prop === 'shield_mace' && leftArm && rightArm) {
    // Knight helmet + golden crest + steel pauldrons
    const helm = makeBox(0.58, 0.28, 0.58, metalMat);
    helm.position.set(0, 0.2, 0);
    const crest = makeBox(0.12, 0.22, 0.42, accentMat);
    crest.position.set(0, 0.38, 0);
    head.add(helm, crest);

    const pL = makeBox(0.28, 0.22, 0.36, metalMat);
    pL.position.set(-0.42, 1.22, 0);
    const pR = makeBox(0.28, 0.22, 0.36, metalMat);
    pR.position.set(0.42, 1.22, 0);
    body.add(pL, pR);

    // Massive Tower Shield on left arm
    const shield = makeBox(0.16, 0.95, 0.68, metalMat);
    shield.position.set(-0.14, -0.18, 0.26);
    shield.rotation.y = Math.PI / 2;
    const shieldTrim = makeBox(0.19, 0.72, 0.14, accentMat);
    shield.add(shieldTrim);
    leftArm.add(shield);

    // Heavy Mace on right arm
    const haft = makeBox(0.09, 0.58, 0.09, woodMat);
    haft.position.set(0, -0.42, 0.14);
    haft.rotation.x = 1.15;
    const maceHead = makeBox(0.26, 0.26, 0.26, metalMat);
    maceHead.position.y = -0.32;
    haft.add(maceHead);
    rightArm.add(haft);
  } else if (prop === 'battle_axe' && rightArm) {
    // Horned Berserker War-Helm
    const band = makeBox(0.56, 0.16, 0.56, pantsMat);
    band.position.y = 0.22;
    const hornL = makeBox(0.12, 0.32, 0.12, new THREE.MeshLambertMaterial({ color: 0xe8dec8 }));
    hornL.position.set(-0.32, 0.34, 0);
    hornL.rotation.z = 0.45;
    const hornR = hornL.clone();
    hornR.position.x = 0.32;
    hornR.rotation.z = -0.45;
    head.add(band, hornL, hornR);

    // Huge Double-Bladed Crimson Battle Axe
    const shaft = makeBox(0.1, 1.05, 0.1, woodMat);
    shaft.position.set(0, -0.48, 0.2);
    shaft.rotation.x = 1.15;
    const axeBlade = makeBox(0.48, 0.36, 0.1, accentMat);
    axeBlade.position.y = -0.42;
    shaft.add(axeBlade);
    rightArm.add(shaft);
  } else if (prop === 'dual_daggers' && leftArm && rightArm) {
    // Ninja Hood + Flowing Scarf
    const hood = makeBox(0.58, 0.22, 0.58, shirtMat);
    hood.position.y = 0.22;
    const scarf = makeBox(0.58, 0.14, 0.44, accentMat);
    scarf.position.set(0, 1.24, -0.04);
    head.add(hood);
    body.add(scarf);

    const dagMat = new THREE.MeshBasicMaterial({ color: cfg.accentColor || 0xb966ff });
    const d1 = makeBox(0.07, 0.54, 0.12, dagMat);
    d1.position.set(0, -0.44, 0.16);
    d1.rotation.x = 1.25;
    const d2 = d1.clone();
    rightArm.add(d1);
    leftArm.add(d2);
  } else if (prop === 'bow' && leftArm) {
    const bowArc = makeBox(0.08, 0.78, 0.16, woodMat);
    bowArc.position.set(0, -0.25, 0.26);
    bowArc.rotation.x = 0.55;
    leftArm.add(bowArc);
  } else if (prop === 'crossbow' && rightArm) {
    // Crimson shoulder mantle + Heavy Crossbow
    const cape = makeBox(0.62, 0.65, 0.08, accentMat);
    cape.position.set(0, 0.88, -0.22);
    body.add(cape);

    const stock = makeBox(0.12, 0.14, 0.56, woodMat);
    stock.position.set(-0.18, -0.28, 0.34);
    stock.rotation.x = 0.6;
    const limbs = makeBox(0.68, 0.1, 0.12, metalMat);
    limbs.position.z = 0.2;
    stock.add(limbs);
    rightArm.add(stock);
  } else if (
    (prop === 'fire_staff' || prop === 'frost_staff' || prop === 'heal_staff' || prop === 'soul_staff') &&
    rightArm
  ) {
    const orbColor = cfg.accentColor || 0xff7b29;
    const orbMat = new THREE.MeshBasicMaterial({ color: orbColor });

    // Robe cloak
    const robe = makeBox(0.62, 0.74, 0.12, shirtMat);
    robe.position.set(0, 0.82, -0.22);
    body.add(robe);

    // Distinct caster headwear
    if (prop === 'heal_staff') {
      const miter = makeBox(0.46, 0.42, 0.46, shirtMat);
      miter.position.y = 0.44;
      const goldCross = makeBox(0.14, 0.34, 0.5, new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      goldCross.position.y = 0.44;
      head.add(miter, goldCross);
    } else if (prop === 'soul_staff') {
      const cowl = makeBox(0.6, 0.58, 0.58, shirtMat);
      cowl.position.set(0, 0.06, -0.06);
      head.add(cowl);
    } else {
      const brim = makeBox(0.76, 0.1, 0.76, shirtMat);
      brim.position.y = 0.28;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.56, 4), shirtMat);
      cone.position.y = 0.58;
      cone.rotation.y = Math.PI / 4;
      const band = makeBox(0.48, 0.09, 0.48, orbMat);
      band.position.y = 0.34;
      head.add(brim, cone, band);
    }

    // Glowing Magical Staff
    const staff = makeBox(0.09, 1.35, 0.09, woodMat);
    staff.position.set(0.06, -0.18, 0.24);
    staff.rotation.x = 0.55;
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), orbMat);
    orb.position.y = 0.76;
    staff.add(orb);
    rightArm.add(staff);
  }

  // Ground role / boss indicator aura
  let roleAura = null;
  if (cfg.boss || cfg.healer || cfg.summoner || cfg.pyromancer || cfg.frostMage || cfg.role === 'tank') {
    const innerR = cfg.boss ? 1.55 : 0.62;
    const outerR = cfg.boss ? 1.85 : 0.76;
    roleAura = new THREE.Mesh(
      new THREE.RingGeometry(innerR, outerR, 28),
      new THREE.MeshBasicMaterial({
        color: cfg.boss ? cfg.glowColor || roleInfo.color : roleInfo.color,
        transparent: true,
        opacity: cfg.boss ? 0.7 : cfg.healer || cfg.summoner ? 0.65 : 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    roleAura.rotation.x = -Math.PI / 2;
    roleAura.position.y = 0.06;
    root.add(roleAura);
  }

  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.boss ? 2.8 : 1.12, cfg.boss ? 0.24 : 0.14),
    new THREE.MeshBasicMaterial({ color: 0x1a1513, side: THREE.DoubleSide })
  );
  hpBg.position.y = cfg.scale * (cfg.boss ? 2.35 : 2.25);
  hpBg.rotation.x = -Math.PI / 4;
  hpBg.rotation.y = Math.PI / 4;

  const hpFillMat = new THREE.MeshBasicMaterial({
    color: cfg.boss ? cfg.glowColor || roleInfo.color : roleInfo.color,
    side: THREE.DoubleSide,
  });
  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.boss ? 2.68 : 1.04, cfg.boss ? 0.15 : 0.09),
    hpFillMat
  );
  hpFill.position.z = 0.01;
  hpBg.add(hpFill);
  root.add(hpBg);

  const alwaysShowHp = Boolean(cfg.boss || cfg.healer || cfg.summoner || cfg.role === 'tank');

  return {
    root,
    body,
    setHpRatio(ratio) {
      const clamped = Math.max(0.001, Math.min(1, ratio));
      hpFill.scale.x = clamped;
      hpFill.position.x = -(1 - clamped) * (cfg.boss ? 1.34 : 0.52);
      hpBg.visible = ratio < 0.999 || alwaysShowHp;
    },
    setFlash(active, fuseRatio = 0, frozen = false, enraged = false) {
      allMats.forEach((m) => {
        if (active) {
          m.emissive?.setHex(0xffffff);
          m.emissiveIntensity = 0.8;
        } else if (frozen) {
          m.emissive?.setHex(0x63d8ff);
          m.emissiveIntensity = 0.55;
        } else if (fuseRatio > 0) {
          const pulse = Math.sin(fuseRatio * 34) > 0 ? 0.9 : 0.15;
          m.emissive?.setHex(0xffeedd);
          m.emissiveIntensity = pulse;
        } else if (enraged) {
          m.emissive?.setHex(cfg.glowColor || 0xff2a14);
          m.emissiveIntensity = 0.38;
        } else {
          m.emissive?.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      });
    },
    animate(time, moving) {
      const w = moving ? Math.sin(time * 10) * 0.52 : 0;
      leftLeg.rotation.x = w;
      rightLeg.rotation.x = -w;
      if (isHoverBoss) {
        body.position.y = 0.22 + Math.sin(time * 3.4) * 0.16;
      } else {
        body.position.y = moving ? Math.abs(Math.sin(time * 10)) * 0.08 : Math.sin(time * 3) * 0.02;
      }
      if (bossOrbit) {
        bossOrbit.rotation.y = time * 2.2;
      }
      if (bossWingL && bossWingR) {
        const flap = Math.sin(time * 5.2) * 0.34;
        bossWingL.rotation.y = 0.25 + flap;
        bossWingR.rotation.y = -0.25 - flap;
      }
      if (roleAura) {
        const s = 0.95 + Math.sin(time * 4) * 0.08;
        roleAura.scale.setScalar(s);
      }
      if ((cfg.boss || cfg.charger || cfg.assassin) && leftArm && rightArm) {
        leftArm.rotation.x = -0.65 + w * 0.45;
        rightArm.rotation.x = -0.65 - w * 0.45;
      }
    },
  };
}

export function buildChestMesh() {
  const group = new THREE.Group();
  const tex = getChestTexture();
  const mat = new THREE.MeshLambertMaterial({ map: tex });

  const base = makeBox(1.08, 0.58, 0.84, mat);
  base.position.y = 0.29;

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.58, -0.42);
  const lid = makeBox(1.08, 0.34, 0.84, mat);
  lid.position.set(0, 0.17, 0.42);
  lidPivot.add(lid);

  const glow = new THREE.PointLight(0xffcb47, 1.8, 5.5);
  glow.position.set(0, 1.15, 0);

  group.add(base, lidPivot, glow);
  return {
    root: group,
    setOpened(opened) {
      lidPivot.rotation.x = opened ? -1.35 : 0;
      glow.intensity = opened ? 0 : 1.8;
    },
  };
}

export function buildLootDropMesh(drop) {
  const group = new THREE.Group();

  if (drop.kind === 'emerald') {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.25, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38e882,
        emissive: 0x166e3b,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      })
    );
    gem.position.y = 0.48;
    group.add(gem);
    return { root: group, spinTarget: gem };
  }

  if (drop.kind === 'consumable') {
    const pouch = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.38, 0.38),
      new THREE.MeshStandardMaterial({
        color: 0xff8c42,
        emissive: 0x9e3d0a,
        emissiveIntensity: 0.45,
      })
    );
    pouch.position.y = 0.48;
    group.add(pouch);
    return { root: group, spinTarget: pouch };
  }

  const isMythic = drop.item?.rarity === 'mythic';
  const rarity = RARITIES[drop.item?.rarity] || RARITIES.common;
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(isMythic ? 0.54 : 0.46, isMythic ? 0.54 : 0.46, isMythic ? 0.54 : 0.46),
    new THREE.MeshStandardMaterial({
      color: rarity.hex,
      emissive: rarity.hex,
      emissiveIntensity: isMythic ? 0.72 : 0.4,
      roughness: 0.25,
    })
  );
  crate.position.y = 0.54;

  const beamHeight = isMythic ? 7.4 : drop.item?.rarity === 'unique' ? 5.2 : drop.item?.rarity === 'rare' ? 3.6 : 2.1;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(isMythic ? 0.14 : 0.08, isMythic ? 0.42 : 0.3, beamHeight, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: rarity.hex,
      transparent: true,
      opacity: isMythic ? 0.68 : drop.item?.rarity === 'unique' ? 0.55 : 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = beamHeight / 2 + 0.1;
  group.add(crate, beam);

  if (isMythic) {
    // Inner blazing white-crimson core pillar + ground halo ring (no dynamic PointLight to avoid WebGL shader recompile stalls!)
    const coreBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.16, beamHeight * 1.05, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffb8c2,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    coreBeam.position.y = beamHeight / 2 + 0.1;
    const redHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 1.05, 22),
      new THREE.MeshBasicMaterial({
        color: 0xff2942,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    redHalo.rotation.x = -Math.PI / 2;
    redHalo.position.y = 0.06;
    group.add(coreBeam, redHalo);
  }

  return { root: group, spinTarget: crate };
}

export function buildProjectileMesh(color = 0xfff0b8, isEnemy = false, isFireball = false, isShuriken = false) {
  const group = new THREE.Group();
  if (isShuriken) {
    const bladeMat = new THREE.MeshBasicMaterial({ color });
    const barA = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.16), bladeMat);
    const barB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.62), bladeMat);
    const hub = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.18), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    group.add(barA, barB, hub);
    group.userData.spin = true;
    return group;
  }
  if (isFireball) {
    const orb = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.42),
      new THREE.MeshBasicMaterial({ color: 0xff451f })
    );
    const inner = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      new THREE.MeshBasicMaterial({ color: 0xffe26b })
    );
    group.add(orb, inner);
    return group;
  }
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, isEnemy ? 0.72 : 0.92),
    new THREE.MeshBasicMaterial({ color })
  );
  const tip = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.16, 0.22),
    new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff4c38 : 0x7ae6ff })
  );
  tip.position.z = 0.44;
  const trail = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.06, 0.65),
    new THREE.MeshBasicMaterial({
      color: isEnemy ? 0xff6e52 : 0x99f0ff,
      transparent: true,
      opacity: 0.45,
    })
  );
  trail.position.z = -0.48;
  group.add(shaft, tip, trail);
  return group;
}

export function buildSlashArcMesh(color = 0xfff3c4, radius = 2.4, fullCircle = false, style = 'sword') {
  if (style === 'whip' || style === 'spear') {
    const group = new THREE.Group();
    const width = style === 'spear' ? 0.56 : 0.42;
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(width, radius),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(0, 0.85, radius * 0.52);
    group.add(beam);
    group.userData.isWhip = true;
    group.userData.fadeMat = beam.material;
    return group;
  }
  const arcLen = fullCircle ? Math.PI * 2 : style === 'gauntlets' ? Math.PI * 0.55 : Math.PI * 0.95;
  const startAng = fullCircle ? 0 : -arcLen / 2;
  const geo = new THREE.RingGeometry(radius * 0.42, radius, 20, 1, startAng, arcLen);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.88;
  return mesh;
}

export function buildTelegraphRingMesh(radius = 5.0) {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.22, radius, 32),
    new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.08;

  const fill = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 32),
    new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.07;
  fill.scale.setScalar(0.1);
  group.add(outer, fill);
  group.userData.fill = fill;
  return group;
}

export function buildAfterimageMesh(colorHex = 0x7de8ff) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.45, 0.36), mat);
  mesh.position.y = 0.85;
  return mesh;
}

export function buildSwitchMesh() {
  const group = new THREE.Group();
  const base = makeBox(1.5, 0.16, 1.5, new THREE.MeshLambertMaterial({ color: 0x3a3740 }));
  base.position.y = 0.08;
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x3eb8ff,
    emissive: 0x1e88ff,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  const plate = makeBox(1.08, 0.14, 1.08, plateMat);
  plate.position.y = 0.2;
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: 0x7ce6ff })
  );
  crystal.position.y = 0.95;
  const glow = new THREE.PointLight(0x47c5ff, 2.2, 6);
  glow.position.y = 1.0;
  group.add(base, plate, crystal, glow);

  return {
    root: group,
    crystal,
    setActivated(active) {
      if (active) {
        plate.position.y = 0.13;
        plateMat.color.setHex(0x42f595);
        plateMat.emissive.setHex(0x28c76f);
        crystal.material.color.setHex(0xffdf6b);
        glow.color.setHex(0x52ff9b);
      }
    },
  };
}

export function buildSpikeTrapMesh() {
  const group = new THREE.Group();
  const padMat = new THREE.MeshLambertMaterial({ color: 0x2d292a });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.75), padMat);
  pad.position.y = 0.04;
  group.add(pad);

  const spikesGroup = new THREE.Group();
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd4,
    metalness: 0.6,
    roughness: 0.3,
    emissive: 0x000000,
  });
  const offsets = [-0.52, 0, 0.52];
  offsets.forEach((ox) => {
    offsets.forEach((oz) => {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.72, 4), spikeMat);
      sp.position.set(ox, 0.34, oz);
      spikesGroup.add(sp);
    });
  });
  spikesGroup.position.y = -0.66;
  group.add(spikesGroup);

  return {
    root: group,
    setPhase(state) {
      if (state === 'active') {
        spikesGroup.position.y = 0.02;
        spikeMat.emissive.setHex(0xff3824);
        spikeMat.emissiveIntensity = 0.45;
      } else if (state === 'warn') {
        spikesGroup.position.y = -0.44;
        spikeMat.emissive.setHex(0xff9b26);
        spikeMat.emissiveIntensity = 0.65;
      } else {
        spikesGroup.position.y = -0.66;
        spikeMat.emissive.setHex(0x000000);
        spikeMat.emissiveIntensity = 0;
      }
    },
  };
}

export function buildDartTurretMesh(dirX, dirZ) {
  const group = new THREE.Group();
  const body = makeBox(1.1, 1.25, 1.1, new THREE.MeshLambertMaterial({ color: 0x3b3536 }));
  body.position.y = 0.62;
  const nozzle = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.36, 0.4),
    new THREE.MeshBasicMaterial({ color: 0xff3b29 })
  );
  nozzle.position.set(0, 0.92, 0.52);
  const cap = makeBox(1.22, 0.2, 1.22, new THREE.MeshLambertMaterial({ color: 0x594d48 }));
  cap.position.y = 1.32;
  group.add(body, nozzle, cap);
  group.rotation.y = Math.atan2(dirX, dirZ);
  return { root: group };
}

export function buildMineTrapMesh() {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.1, 1.15),
    new THREE.MeshLambertMaterial({ color: 0x382d2d })
  );
  ring.position.y = 0.05;
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xff3b24 });
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.54), coreMat);
  core.position.y = 0.1;
  group.add(ring, core);

  return {
    root: group,
    setArmed(pulse) {
      coreMat.color.setHex(pulse > 0 ? 0xffe46b : 0xff2b1f);
      core.scale.setScalar(pulse > 0 ? 1.22 : 1.0);
    },
  };
}
