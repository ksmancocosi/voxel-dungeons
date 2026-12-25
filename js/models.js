import * as THREE from 'three';
import { ENEMY_TYPES, PLAYER_COLORS, RARITIES } from './config.js';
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
  const isUnique = rarity === 'unique' || Boolean(weaponTemplate?.glow);

  const bladeMat = new THREE.MeshStandardMaterial({
    color: bladeColor,
    roughness: 0.35,
    metalness: 0.45,
    emissive: isUnique ? weaponTemplate?.glow || bladeColor : 0x000000,
    emissiveIntensity: isUnique ? 0.35 : 0,
  });
  const handleMat = new THREE.MeshLambertMaterial({ color: accentColor });

  const handle = makeBox(0.11, 0.36, 0.11, handleMat);
  handle.position.set(0, -0.04, 0.12);
  handle.rotation.x = Math.PI / 2;
  group.add(handle);

  if (style === 'axe') {
    const shaft = makeBox(0.11, 0.11, 1.12, handleMat);
    shaft.position.set(0, 0, 0.54);
    const headA = makeBox(0.14, 0.52, 0.44, bladeMat);
    headA.position.set(0, 0.2, 0.88);
    const headB = makeBox(0.14, 0.38, 0.36, bladeMat);
    headB.position.set(0, -0.18, 0.88);
    group.add(shaft, headA, headB);
  } else if (style === 'hammer') {
    const shaft = makeBox(0.12, 0.12, 1.15, handleMat);
    shaft.position.set(0, 0, 0.56);
    const head = makeBox(0.42, 0.48, 0.54, bladeMat);
    head.position.set(0, 0.04, 1.02);
    const band = makeBox(0.46, 0.12, 0.2, handleMat);
    band.position.set(0, 0.04, 1.02);
    group.add(shaft, head, band);
  } else if (style === 'scythe') {
    const shaft = makeBox(0.1, 0.1, 1.4, handleMat);
    shaft.position.set(0, 0, 0.68);
    const bladeA = makeBox(0.1, 0.72, 0.24, bladeMat);
    bladeA.position.set(0, 0.3, 1.25);
    bladeA.rotation.x = 0.28;
    const bladeTip = makeBox(0.08, 0.36, 0.16, new THREE.MeshBasicMaterial({ color: accentColor }));
    bladeTip.position.set(0, 0.62, 1.05);
    bladeTip.rotation.x = 0.8;
    group.add(shaft, bladeA, bladeTip);
  } else if (style === 'dagger') {
    const blade = makeBox(0.08, 0.16, 0.68, bladeMat);
    blade.position.set(0, 0.02, 0.52);
    const guard = makeBox(0.26, 0.1, 0.1, handleMat);
    guard.position.set(0, 0.02, 0.24);
    group.add(blade, guard);
  } else if (style === 'claymore') {
    const guard = makeBox(0.5, 0.14, 0.14, handleMat);
    guard.position.set(0, 0.02, 0.28);
    const blade = makeBox(0.13, 0.26, 1.42, bladeMat);
    blade.position.set(0, 0.02, 1.02);
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.08, 1.12),
      new THREE.MeshBasicMaterial({ color: 0xffdf7a })
    );
    core.position.set(0, 0.02, 0.96);
    group.add(guard, blade, core);
  } else {
    const guard = makeBox(0.36, 0.12, 0.11, handleMat);
    guard.position.set(0, 0.02, 0.26);
    const len = style === 'katana' ? 1.24 : 1.0;
    const blade = makeBox(0.09, 0.18, len, bladeMat);
    blade.position.set(0, 0.02, style === 'katana' ? 0.9 : 0.78);
    group.add(guard, blade);
  }

  return group;
}

export function buildBowMesh(bowTemplate) {
  const group = new THREE.Group();
  const color = bowTemplate?.color ?? 0x8b5a2b;
  const style = bowTemplate?.style ?? 'bow';
  const mat = new THREE.MeshLambertMaterial({ color });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xf2ece1 });

  if (style === 'crossbow') {
    const stock = makeBox(0.14, 0.14, 0.72, mat);
    stock.position.set(0, 0, 0.28);
    const limb = makeBox(0.76, 0.1, 0.12, mat);
    limb.position.set(0, 0.04, 0.52);
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.03, 0.03), stringMat);
    string.position.set(0, 0.04, 0.28);
    group.add(stock, limb, string);
  } else {
    const topLimb = makeBox(0.1, 0.44, 0.1, mat);
    topLimb.position.set(0, 0.24, 0.22);
    topLimb.rotation.x = -0.35;
    const botLimb = makeBox(0.1, 0.44, 0.1, mat);
    botLimb.position.set(0, -0.24, 0.22);
    botLimb.rotation.x = 0.35;
    const grip = makeBox(0.12, 0.2, 0.12, mat);
    grip.position.set(0, 0, 0.28);
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.78, 0.03), stringMat);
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
    roughness: 0.45,
    metalness: style === 'cap' || style === 'hood' ? 0.05 : 0.4,
    emissive: helmetTemplate.glow || 0x000000,
    emissiveIntensity: helmetTemplate.glow ? 0.28 : 0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: helmetTemplate.trim ?? 0x5c6670,
    roughness: 0.35,
    metalness: 0.45,
  });

  if (style === 'cap') {
    const dome = makeBox(0.6, 0.22, 0.6, mainMat);
    dome.position.set(0, 0.22, 0);
    const brim = makeBox(0.56, 0.07, 0.22, trimMat);
    brim.position.set(0, 0.14, 0.34);
    group.add(dome, brim);
  } else if (style === 'knight') {
    const top = makeBox(0.62, 0.22, 0.62, mainMat);
    top.position.set(0, 0.22, 0);
    const back = makeBox(0.62, 0.48, 0.14, mainMat);
    back.position.set(0, 0.04, -0.26);
    const leftSide = makeBox(0.1, 0.42, 0.56, mainMat);
    leftSide.position.set(-0.28, 0.04, 0);
    const rightSide = makeBox(0.1, 0.42, 0.56, mainMat);
    rightSide.position.set(0.28, 0.04, 0);
    const crest = makeBox(0.12, 0.2, 0.52, trimMat);
    crest.position.set(0, 0.36, -0.02);
    group.add(top, back, leftSide, rightSide, crest);
  } else if (style === 'hood') {
    const cowlTop = makeBox(0.64, 0.2, 0.66, mainMat);
    cowlTop.position.set(0, 0.24, -0.02);
    const cowlBack = makeBox(0.62, 0.54, 0.18, mainMat);
    cowlBack.position.set(0, 0.04, -0.26);
    const trim = makeBox(0.66, 0.08, 0.1, trimMat);
    trim.position.set(0, 0.16, 0.3);
    group.add(cowlTop, cowlBack, trim);
  } else if (style === 'crown') {
    const band = makeBox(0.62, 0.14, 0.62, mainMat);
    band.position.set(0, 0.27, 0);
    const pts = [
      [-0.22, 0.39, 0.26],
      [0, 0.43, 0.28],
      [0.22, 0.39, 0.26],
      [-0.22, 0.39, -0.26],
      [0.22, 0.39, -0.26],
    ];
    pts.forEach(([px, py, pz]) => {
      const spike = makeBox(0.11, 0.16, 0.11, mainMat);
      spike.position.set(px, py, pz);
      group.add(spike);
    });
    const gem = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.12),
      new THREE.MeshBasicMaterial({ color: helmetTemplate.trim || 0xff492e })
    );
    gem.position.set(0, 0.3, 0.31);
    group.add(band, gem);
  } else if (style === 'horned') {
    const dome = makeBox(0.64, 0.26, 0.64, mainMat);
    dome.position.set(0, 0.22, 0);
    const guard = makeBox(0.14, 0.22, 0.1, trimMat);
    guard.position.set(0, 0.08, 0.31);
    const hornL = makeBox(0.14, 0.36, 0.14, trimMat);
    hornL.position.set(-0.38, 0.38, 0.05);
    hornL.rotation.z = 0.42;
    const hornR = makeBox(0.14, 0.36, 0.14, trimMat);
    hornR.position.set(0.38, 0.38, 0.05);
    hornR.rotation.z = -0.42;
    group.add(dome, guard, hornL, hornR);
  }
  return group;
}

export function buildOffhandMesh(offhandTemplate) {
  const group = new THREE.Group();
  if (!offhandTemplate) return group;
  const style = offhandTemplate.style || 'shield';
  const mainMat = new THREE.MeshStandardMaterial({
    color: offhandTemplate.color ?? 0x8a5b32,
    roughness: 0.4,
    metalness: style === 'shield' ? 0.15 : 0.45,
    emissive: offhandTemplate.glow || 0x000000,
    emissiveIntensity: offhandTemplate.glow ? 0.42 : 0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: offhandTemplate.trim ?? 0x5c6670,
    roughness: 0.35,
    metalness: 0.45,
  });

  if (style === 'orb') {
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: offhandTemplate.color || 0x38e882,
        emissive: offhandTemplate.glow || 0x29b864,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      })
    );
    orb.position.set(-0.08, -0.05, 0.24);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.035, 6, 16),
      trimMat
    );
    ring.position.copy(orb.position);
    ring.rotation.x = Math.PI / 3;
    group.add(orb, ring);
    group.userData.spinOrb = orb;
    group.userData.spinRing = ring;
  } else if (style === 'tower' || style === 'aegis') {
    const board = makeBox(0.12, 0.86, 0.58, mainMat);
    board.position.set(-0.14, 0.02, 0.14);
    const rim = makeBox(0.15, 0.14, 0.62, trimMat);
    rim.position.set(-0.14, 0.38, 0.14);
    const boss = makeBox(0.18, 0.26, 0.26, trimMat);
    boss.position.set(-0.16, 0.06, 0.14);
    group.add(board, rim, boss);
  } else {
    const board = makeBox(0.12, 0.56, 0.56, mainMat);
    board.position.set(-0.13, 0.0, 0.12);
    const boss = makeBox(0.16, 0.2, 0.2, trimMat);
    boss.position.set(-0.15, 0.0, 0.12);
    group.add(board, boss);
  }
  return group;
}

export function buildVoxelHero(colorIdx = 0, gear = {}) {
  const palette = PLAYER_COLORS[colorIdx % PLAYER_COLORS.length];
  const root = new THREE.Group();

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
  const bootMat = new THREE.MeshLambertMaterial({ color: 0x26201c });

  // Ground indicator ring
  const shadowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.64, 24),
    new THREE.MeshBasicMaterial({
      color: palette.tunic,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    })
  );
  shadowRing.rotation.x = -Math.PI / 2;
  shadowRing.position.y = 0.035;
  root.add(shadowRing);

  const body = new THREE.Group();
  root.add(body);

  // Legs with armored boots
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.16, 0.56, 0);
  const leftLeg = makeBox(0.24, 0.4, 0.26, pantsMat);
  leftLeg.position.y = -0.2;
  const leftBoot = makeBox(0.26, 0.18, 0.28, bootMat);
  leftBoot.position.y = -0.47;
  leftLegPivot.add(leftLeg, leftBoot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.16, 0.56, 0);
  const rightLeg = makeBox(0.24, 0.4, 0.26, pantsMat);
  rightLeg.position.y = -0.2;
  const rightBoot = makeBox(0.26, 0.18, 0.28, bootMat);
  rightBoot.position.y = -0.47;
  rightLegPivot.add(rightLeg, rightBoot);

  // Upper body pivot (allows smooth breathing & forward run lean!)
  const upperPivot = new THREE.Group();
  upperPivot.position.y = 0.56;
  body.add(leftLegPivot, rightLegPivot, upperPivot);

  const makeTorsoMats = (aTmpl) => {
    const tex = getArmorTexture(aTmpl.color ?? palette.tunic, aTmpl.trim ?? 0x8f6239, aTmpl.style);
    const sideMat = new THREE.MeshLambertMaterial({ color: aTmpl.color ?? palette.tunic });
    const frontMat = new THREE.MeshLambertMaterial({ map: tex });
    return [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
  };

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.66, 0.34), makeTorsoMats(armorTmpl));
  torso.castShadow = true;
  torso.receiveShadow = true;
  torso.position.y = 0.33;
  upperPivot.add(torso);

  // Dynamic cape attached to upper back
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.62, -0.19);
  const capeMat = new THREE.MeshLambertMaterial({ color: armorTmpl.capeColor ?? palette.tunic });
  const cape = makeBox(0.5, 0.72, 0.06, capeMat);
  cape.position.set(0, -0.35, -0.02);
  capePivot.add(cape);
  upperPivot.add(capePivot);

  // Head + Helmet anchor
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.94;
  const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.54), headMats);
  head.castShadow = true;
  const helmetAnchor = new THREE.Group();
  helmetAnchor.add(buildHelmetMesh(helmetTmpl));
  headGroup.add(head, helmetAnchor);
  upperPivot.add(headGroup);

  // Left arm + Shoulder pauldron + Offhand anchor
  const armMat = new THREE.MeshLambertMaterial({ color: armorTmpl.color ?? palette.tunic });
  const pauldronMat = new THREE.MeshStandardMaterial({
    color: armorTmpl.trim ?? 0x8f6239,
    roughness: 0.4,
    metalness: 0.35,
  });

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.42, 0.58, 0);
  const leftPauldron = makeBox(0.28, 0.2, 0.3, pauldronMat);
  leftPauldron.position.y = -0.02;
  const leftArm = makeBox(0.22, 0.54, 0.22, armMat);
  leftArm.position.y = -0.26;
  const offhandAnchor = new THREE.Group();
  offhandAnchor.position.set(-0.04, -0.4, 0.04);
  offhandAnchor.add(buildOffhandMesh(offhandTmpl));
  leftArmPivot.add(leftPauldron, leftArm, offhandAnchor);

  // Right arm + Shoulder pauldron + Weapon / Bow anchor
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.42, 0.58, 0);
  const rightPauldron = makeBox(0.28, 0.2, 0.3, pauldronMat);
  rightPauldron.position.y = -0.02;
  const rightArm = makeBox(0.22, 0.54, 0.22, armMat);
  rightArm.position.y = -0.26;
  const weaponAnchor = new THREE.Group();
  weaponAnchor.position.set(0, -0.46, 0.14);
  weaponAnchor.add(buildWeaponMesh(weaponTmpl, gear.weaponRarity));
  const bowAnchor = new THREE.Group();
  bowAnchor.position.set(0, -0.42, 0.18);
  bowAnchor.add(buildBowMesh(bowTmpl));
  bowAnchor.visible = false;
  rightArmPivot.add(rightPauldron, rightArm, weaponAnchor, bowAnchor);

  upperPivot.add(leftArmPivot, rightArmPivot);

  return {
    root,
    body,
    upperPivot,
    setGear(newGear) {
      const aT = getTemplate('armor', newGear.armorTemplateId);
      const hT = getTemplate('helmet', newGear.helmetTemplateId);
      const wT = getTemplate('weapon', newGear.weaponTemplateId);
      const bT = getTemplate('bow', newGear.bowTemplateId);
      const oT = getTemplate('offhand', newGear.offhandTemplateId);

      torso.material = makeTorsoMats(aT);
      armMat.color.setHex(aT.color ?? palette.tunic);
      pauldronMat.color.setHex(aT.trim ?? 0x8f6239);
      capeMat.color.setHex(aT.capeColor ?? palette.tunic);

      helmetAnchor.clear();
      helmetAnchor.add(buildHelmetMesh(hT));

      weaponAnchor.clear();
      weaponAnchor.add(buildWeaponMesh(wT, newGear.weaponRarity));

      bowAnchor.clear();
      bowAnchor.add(buildBowMesh(bT));

      offhandAnchor.clear();
      offhandAnchor.add(buildOffhandMesh(oT));
    },
    animate(time, speed, swingProg, combo, rollProg, bowProg = 0, cloaked = false) {
      // Cloak transparency visual
      shadowRing.material.opacity = cloaked ? 0.22 : 0.62;

      // Floating orb spin if equipped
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

      // Forward run lean & natural cape flutter
      upperPivot.rotation.x = walk * 0.16;
      capePivot.rotation.x = 0.12 + walk * 0.62 + Math.sin(time * 9) * (0.04 + walk * 0.12);

      const stride = Math.sin(time * 13) * 0.72 * walk;
      leftLegPivot.rotation.x = stride;
      rightLegPivot.rotation.x = -stride;

      // Show bow briefly while shooting
      const usingBow = bowProg > 0;
      weaponAnchor.visible = !usingBow;
      bowAnchor.visible = usingBow;

      if (usingBow) {
        upperPivot.rotation.y = -0.35;
        rightArmPivot.rotation.x = -1.45;
        rightArmPivot.rotation.y = 0.25;
        leftArmPivot.rotation.x = -1.25;
      } else if (swingProg > 0) {
        const s = Math.sin(swingProg * Math.PI);
        if (combo === 2) {
          // 3rd hit heavy spin cleave!
          upperPivot.rotation.y = swingProg * Math.PI * 2;
          rightArmPivot.rotation.x = -1.55;
          rightArmPivot.rotation.z = -0.75;
          leftArmPivot.rotation.x = -0.45;
        } else if (combo === 1) {
          // 2nd hit reverse backhand sweep
          upperPivot.rotation.y = 0.45 - s * 1.1;
          rightArmPivot.rotation.x = -1.6 + s * 2.1;
          rightArmPivot.rotation.y = 0.7 - s * 1.4;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.x = -0.5;
        } else {
          // 1st hit crisp diagonal slash
          upperPivot.rotation.y = -0.45 + s * 1.1;
          rightArmPivot.rotation.x = -1.8 + s * 2.4;
          rightArmPivot.rotation.y = -0.6 + s * 1.3;
          rightArmPivot.rotation.z = 0;
          leftArmPivot.rotation.x = -0.4;
        }
      } else {
        upperPivot.rotation.y = Math.sin(time * 13) * 0.08 * walk;
        rightArmPivot.rotation.x = stride * 0.55 - 0.28;
        rightArmPivot.rotation.y = 0;
        rightArmPivot.rotation.z = 0;
        leftArmPivot.rotation.x = -stride * 0.55 - 0.18;
      }
    },
  };
}

export function buildEnemyMesh(typeId) {
  const cfg = ENEMY_TYPES[typeId] || ENEMY_TYPES.zombie;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(cfg.scale);
  root.add(body);

  const skinMat = new THREE.MeshLambertMaterial({ color: cfg.bodyColor });
  const shirtMat = new THREE.MeshLambertMaterial({ color: cfg.shirtColor });
  const pantsMat = new THREE.MeshLambertMaterial({ color: cfg.pantsColor });
  const faceStyle = cfg.boss ? 'boss' : typeId;
  const faceMat = new THREE.MeshLambertMaterial({
    map: getFaceTexture(cfg.bodyColor, '#181818', cfg.bodyColor, faceStyle),
  });

  const allMats = [skinMat, shirtMat, pantsMat, faceMat];

  const leftLeg = makeBox(0.24, 0.56, 0.24, pantsMat);
  leftLeg.position.set(-0.15, 0.28, 0);
  const rightLeg = makeBox(0.24, 0.56, 0.24, pantsMat);
  rightLeg.position.set(0.15, 0.28, 0);

  const torso = makeBox(cfg.boss ? 0.84 : 0.56, 0.68, cfg.boss ? 0.52 : 0.34, shirtMat);
  torso.position.y = 0.9;

  const headMats = [skinMat, skinMat, skinMat, skinMat, faceMat, skinMat];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), headMats);
  head.castShadow = true;
  head.position.y = 1.5;

  body.add(leftLeg, rightLeg, torso, head);

  if (cfg.boss) {
    const coreMat = new THREE.MeshBasicMaterial({ color: cfg.glowColor || 0xff3b1f });
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.56), coreMat);
    core.position.set(0, 0.92, 0);
    // Boss stone shoulder plates
    const spL = makeBox(0.34, 0.26, 0.4, pantsMat);
    spL.position.set(-0.56, 1.25, 0);
    const spR = makeBox(0.34, 0.26, 0.4, pantsMat);
    spR.position.set(0.56, 1.25, 0);
    body.add(core, spL, spR);
  }

  let leftArm = null;
  let rightArm = null;
  if (!cfg.exploder) {
    leftArm = makeBox(cfg.boss ? 0.28 : 0.2, 0.64, cfg.boss ? 0.28 : 0.2, skinMat);
    leftArm.position.set(cfg.boss ? -0.58 : -0.4, 1.0, 0.22);
    leftArm.rotation.x = typeId === 'zombie' ? -1.35 : -0.55;

    rightArm = makeBox(cfg.boss ? 0.28 : 0.2, 0.64, cfg.boss ? 0.28 : 0.2, skinMat);
    rightArm.position.set(cfg.boss ? 0.58 : 0.4, 1.0, 0.22);
    rightArm.rotation.x = typeId === 'zombie' ? -1.35 : -0.55;
    body.add(leftArm, rightArm);
  }

  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.boss ? 2.5 : 1.05, cfg.boss ? 0.22 : 0.14),
    new THREE.MeshBasicMaterial({ color: 0x1a1513, side: THREE.DoubleSide })
  );
  hpBg.position.y = cfg.scale * 2.08;
  hpBg.rotation.x = -Math.PI / 4;
  hpBg.rotation.y = Math.PI / 4;

  const hpFillMat = new THREE.MeshBasicMaterial({
    color: cfg.boss ? 0xff4526 : 0xe0483e,
    side: THREE.DoubleSide,
  });
  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.boss ? 2.4 : 0.98, cfg.boss ? 0.14 : 0.08),
    hpFillMat
  );
  hpFill.position.z = 0.01;
  hpBg.add(hpFill);
  root.add(hpBg);

  return {
    root,
    body,
    setHpRatio(ratio) {
      const clamped = Math.max(0.001, Math.min(1, ratio));
      hpFill.scale.x = clamped;
      hpFill.position.x = -(1 - clamped) * (cfg.boss ? 1.2 : 0.49);
      hpBg.visible = ratio < 0.999 || Boolean(cfg.boss);
    },
    setFlash(active, fuseRatio = 0, frozen = false) {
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
      body.position.y = moving ? Math.abs(Math.sin(time * 10)) * 0.08 : Math.sin(time * 3) * 0.02;
      if (cfg.boss && leftArm && rightArm) {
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

  const rarity = RARITIES[drop.item?.rarity] || RARITIES.common;
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.46, 0.46),
    new THREE.MeshStandardMaterial({
      color: rarity.hex,
      emissive: rarity.hex,
      emissiveIntensity: 0.4,
      roughness: 0.3,
    })
  );
  crate.position.y = 0.52;

  const beamHeight = drop.item?.rarity === 'unique' ? 5.2 : drop.item?.rarity === 'rare' ? 3.6 : 2.1;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.3, beamHeight, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: rarity.hex,
      transparent: true,
      opacity: drop.item?.rarity === 'unique' ? 0.55 : 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = beamHeight / 2 + 0.1;

  group.add(crate, beam);
  return { root: group, spinTarget: crate };
}

export function buildProjectileMesh(color = 0xfff0b8, isEnemy = false) {
  const group = new THREE.Group();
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

export function buildSlashArcMesh(color = 0xfff3c4, radius = 2.4, fullCircle = false) {
  const arcLen = fullCircle ? Math.PI * 2 : Math.PI * 0.95;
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
