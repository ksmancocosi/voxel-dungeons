import * as THREE from 'three';
import { ENEMY_TYPES, PLAYER_COLORS, RARITIES } from './config.js';
import { getChestTexture, getFaceTexture } from './textures.js';

function makeBox(w, h, d, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildWeaponMesh(weaponTemplate) {
  const group = new THREE.Group();
  const bladeColor = weaponTemplate?.color ?? 0xc8d0d8;
  const accentColor = weaponTemplate?.accent ?? 0x7a5230;
  const style = weaponTemplate?.style ?? 'sword';

  const bladeMat = new THREE.MeshLambertMaterial({ color: bladeColor });
  const handleMat = new THREE.MeshLambertMaterial({ color: accentColor });

  // Handle
  const handle = makeBox(0.11, 0.36, 0.11, handleMat);
  handle.position.set(0, -0.05, 0.12);
  handle.rotation.x = Math.PI / 2;
  group.add(handle);

  if (style === 'axe') {
    const shaft = makeBox(0.11, 0.11, 1.05, handleMat);
    shaft.position.set(0, 0, 0.5);
    const headA = makeBox(0.14, 0.5, 0.42, bladeMat);
    headA.position.set(0, 0.18, 0.85);
    const headB = makeBox(0.14, 0.32, 0.34, bladeMat);
    headB.position.set(0, -0.15, 0.85);
    group.add(shaft, headA, headB);
  } else if (style === 'dagger') {
    const blade = makeBox(0.08, 0.16, 0.65, bladeMat);
    blade.position.set(0, 0.02, 0.52);
    const guard = makeBox(0.24, 0.1, 0.1, handleMat);
    guard.position.set(0, 0.02, 0.24);
    group.add(blade, guard);
  } else if (style === 'claymore') {
    const guard = makeBox(0.46, 0.14, 0.12, handleMat);
    guard.position.set(0, 0.02, 0.28);
    const blade = makeBox(0.12, 0.24, 1.38, bladeMat);
    blade.position.set(0, 0.02, 1.0);
    group.add(guard, blade);
  } else {
    // Sword / Katana
    const guard = makeBox(0.34, 0.12, 0.1, handleMat);
    guard.position.set(0, 0.02, 0.26);
    const blade = makeBox(0.09, 0.18, style === 'katana' ? 1.2 : 0.96, bladeMat);
    blade.position.set(0, 0.02, style === 'katana' ? 0.88 : 0.78);
    group.add(guard, blade);
  }

  return group;
}

export function buildVoxelHero(colorIdx = 0, armorColor = null, weaponTemplate = null) {
  const palette = PLAYER_COLORS[colorIdx % PLAYER_COLORS.length];
  const root = new THREE.Group();

  const skinMat = new THREE.MeshLambertMaterial({ color: palette.skin });
  const faceMat = new THREE.MeshLambertMaterial({
    map: getFaceTexture(palette.skin, '#1b1714', palette.hair, 'hero'),
  });
  const hairMat = new THREE.MeshLambertMaterial({ color: palette.hair });
  const torsoMat = new THREE.MeshLambertMaterial({ color: armorColor ?? palette.tunic });
  const pantsMat = new THREE.MeshLambertMaterial({ color: 0x353947 });

  // Shadow ring on ground so players always read their exact position in 3D isometric
  const shadowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.44, 0.62, 20),
    new THREE.MeshBasicMaterial({
      color: palette.tunic,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
  );
  shadowRing.rotation.x = -Math.PI / 2;
  shadowRing.position.y = 0.03;
  root.add(shadowRing);

  const body = new THREE.Group();
  root.add(body);

  // Legs
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.16, 0.56, 0);
  const leftLeg = makeBox(0.24, 0.56, 0.26, pantsMat);
  leftLeg.position.y = -0.28;
  leftLegPivot.add(leftLeg);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.16, 0.56, 0);
  const rightLeg = makeBox(0.24, 0.56, 0.26, pantsMat);
  rightLeg.position.y = -0.28;
  rightLegPivot.add(rightLeg);

  // Torso
  const torso = makeBox(0.58, 0.66, 0.34, torsoMat);
  torso.position.y = 0.89;

  // Cape accent
  const capeMat = new THREE.MeshLambertMaterial({ color: palette.tunic });
  const cape = makeBox(0.48, 0.58, 0.07, capeMat);
  cape.position.set(0, 0.88, -0.21);

  // Head
  const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.54), headMats);
  head.castShadow = true;
  head.position.y = 1.5;

  // Arms
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.42, 1.14, 0);
  const leftArm = makeBox(0.22, 0.58, 0.22, torsoMat);
  leftArm.position.y = -0.24;
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.42, 1.14, 0);
  const rightArm = makeBox(0.22, 0.58, 0.22, torsoMat);
  rightArm.position.y = -0.24;
  rightArmPivot.add(rightArm);

  const weaponAnchor = new THREE.Group();
  weaponAnchor.position.set(0, -0.45, 0.14);
  const weaponMesh = buildWeaponMesh(weaponTemplate);
  weaponAnchor.add(weaponMesh);
  rightArmPivot.add(weaponAnchor);

  body.add(leftLegPivot, rightLegPivot, torso, cape, head, leftArmPivot, rightArmPivot);

  return {
    root,
    body,
    torsoMat,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    weaponAnchor,
    setWeapon(tmpl) {
      weaponAnchor.clear();
      weaponAnchor.add(buildWeaponMesh(tmpl));
    },
    setArmorColor(hex) {
      torsoMat.color.setHex(hex ?? palette.tunic);
    },
    animate(time, speed, swingProg, rollProg) {
      if (rollProg > 0) {
        body.rotation.x = rollProg * Math.PI * 2;
        body.position.y = Math.sin(rollProg * Math.PI) * 0.45;
      } else {
        body.rotation.x = 0;
        body.position.y = 0;
      }

      const walk = Math.min(1, speed / 4.5);
      const stride = Math.sin(time * 12) * 0.65 * walk;
      leftLegPivot.rotation.x = stride;
      rightLegPivot.rotation.x = -stride;
      leftArmPivot.rotation.x = -stride * 0.8;

      if (swingProg > 0) {
        const s = Math.sin(swingProg * Math.PI);
        rightArmPivot.rotation.x = -1.6 + s * 2.2;
        rightArmPivot.rotation.y = -0.5 + s * 1.1;
      } else {
        rightArmPivot.rotation.x = stride * 0.6 - 0.25;
        rightArmPivot.rotation.y = 0;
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

  const torso = makeBox(cfg.boss ? 0.82 : 0.56, 0.68, cfg.boss ? 0.5 : 0.34, shirtMat);
  torso.position.y = 0.9;

  const headMats = [skinMat, skinMat, skinMat, skinMat, faceMat, skinMat];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), headMats);
  head.castShadow = true;
  head.position.y = 1.5;

  body.add(leftLeg, rightLeg, torso, head);

  if (cfg.boss) {
    // Glowing redstone core on boss chest
    const coreMat = new THREE.MeshBasicMaterial({ color: cfg.glowColor || 0xff3b1f });
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.54), coreMat);
    core.position.set(0, 0.92, 0);
    body.add(core);
  }

  let leftArm = null;
  let rightArm = null;
  if (!cfg.exploder) {
    leftArm = makeBox(cfg.boss ? 0.28 : 0.2, 0.62, cfg.boss ? 0.28 : 0.2, skinMat);
    leftArm.position.set(cfg.boss ? -0.58 : -0.4, 1.0, 0.22);
    leftArm.rotation.x = typeId === 'zombie' ? -1.35 : -0.55;

    rightArm = makeBox(cfg.boss ? 0.28 : 0.2, 0.62, cfg.boss ? 0.28 : 0.2, skinMat);
    rightArm.position.set(cfg.boss ? 0.58 : 0.4, 1.0, 0.22);
    rightArm.rotation.x = typeId === 'zombie' ? -1.35 : -0.55;
    body.add(leftArm, rightArm);
  }

  // World-space HP bar above enemy
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.boss ? 2.4 : 1.05, cfg.boss ? 0.22 : 0.14),
    new THREE.MeshBasicMaterial({ color: 0x1a1513, side: THREE.DoubleSide })
  );
  hpBg.position.y = cfg.scale * 2.05;
  hpBg.rotation.x = -Math.PI / 4;
  hpBg.rotation.y = Math.PI / 4;

  const hpFillMat = new THREE.MeshBasicMaterial({
    color: cfg.boss ? 0xff4526 : 0xe0483e,
    side: THREE.DoubleSide,
  });
  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(cfg.boss ? 2.32 : 0.98, cfg.boss ? 0.14 : 0.08),
    hpFillMat
  );
  hpFill.position.z = 0.01;
  hpBg.add(hpFill);
  root.add(hpBg);

  return {
    root,
    body,
    hpFill,
    hpBg,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    setHpRatio(ratio) {
      const clamped = Math.max(0.001, Math.min(1, ratio));
      hpFill.scale.x = clamped;
      hpFill.position.x = -(1 - clamped) * (cfg.boss ? 1.16 : 0.49);
      hpBg.visible = ratio < 0.999 || Boolean(cfg.boss);
    },
    setFlash(active, fuseRatio = 0) {
      allMats.forEach((m) => {
        if (active) {
          m.emissive?.setHex(0xffffff);
          m.emissiveIntensity = 0.75;
        } else if (fuseRatio > 0) {
          const pulse = Math.sin(fuseRatio * 34) > 0 ? 0.85 : 0.15;
          m.emissive?.setHex(0xffeedd);
          m.emissiveIntensity = pulse;
        } else {
          m.emissive?.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      });
    },
    animate(time, moving) {
      const w = moving ? Math.sin(time * 9) * 0.45 : 0;
      leftLeg.rotation.x = w;
      rightLeg.rotation.x = -w;
    },
  };
}

export function buildChestMesh() {
  const group = new THREE.Group();
  const tex = getChestTexture();
  const mat = new THREE.MeshLambertMaterial({ map: tex });

  const base = makeBox(1.05, 0.56, 0.82, mat);
  base.position.y = 0.28;

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.56, -0.41);
  const lid = makeBox(1.05, 0.34, 0.82, mat);
  lid.position.set(0, 0.17, 0.41);
  lidPivot.add(lid);

  const glow = new THREE.PointLight(0xffcb47, 1.5, 5);
  glow.position.set(0, 1.1, 0);

  group.add(base, lidPivot, glow);
  return {
    root: group,
    setOpened(opened) {
      lidPivot.rotation.x = opened ? -1.35 : 0;
      glow.intensity = opened ? 0 : 1.5;
    },
  };
}

export function buildLootDropMesh(drop) {
  const group = new THREE.Group();

  if (drop.kind === 'emerald') {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshLambertMaterial({
        color: 0x38e882,
        emissive: 0x166e3b,
        emissiveIntensity: 0.45,
      })
    );
    gem.position.y = 0.45;
    group.add(gem);
    return { root: group, spinTarget: gem };
  }

  const rarity = RARITIES[drop.item?.rarity] || RARITIES.common;
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.46, 0.46),
    new THREE.MeshLambertMaterial({
      color: rarity.hex,
      emissive: rarity.hex,
      emissiveIntensity: 0.35,
    })
  );
  crate.position.y = 0.5;

  // Vertical loot beam
  const beamHeight = drop.item?.rarity === 'unique' ? 4.8 : drop.item?.rarity === 'rare' ? 3.4 : 2.0;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.28, beamHeight, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: rarity.hex,
      transparent: true,
      opacity: drop.item?.rarity === 'unique' ? 0.5 : 0.3,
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
    new THREE.BoxGeometry(0.1, 0.1, isEnemy ? 0.72 : 0.85),
    new THREE.MeshBasicMaterial({ color })
  );
  const tip = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.16, 0.2),
    new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff4c38 : 0x7ae6ff })
  );
  tip.position.z = 0.42;
  group.add(shaft, tip);
  return group;
}

export function buildSlashArcMesh(color = 0xfff3c4, radius = 2.4) {
  const geo = new THREE.RingGeometry(radius * 0.45, radius, 16, 1, -Math.PI * 0.45, Math.PI * 0.9);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.85;
  return mesh;
}
