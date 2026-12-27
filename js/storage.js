import {
  ARTIFACTS,
  CONSUMABLES,
  DIFFICULTIES,
  ENCHANTMENTS,
  EQUIP_SLOTS,
  GAME_VERSION,
  ITEM_TEMPLATES,
  RARITIES,
  getDifficultyConfig,
} from './config.js';

const STORAGE_KEY = 'voxel_dungeons_save_v1';
const SAVE_PREFIX = 'VD1.';

function uid() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function fnv1aHex(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function encodeUtf8Base64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeUtf8Base64(b64) {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function getTemplate(slot, templateId) {
  const list = ITEM_TEMPLATES[slot] || [];
  return list.find((t) => t.templateId === templateId) || list[0];
}

export function rollEnchantmentsForSlot(slot, count = 2) {
  const pool = Object.values(ENCHANTMENTS).filter((e) =>
    Array.isArray(e.slots) ? e.slots.includes(slot) : e.slot === slot
  );
  // True unbiased Fisher-Yates shuffle so every drop rolls genuinely diverse affixes
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length)).map((e) => ({
    id: e.id,
    tier: 0,
  }));
}

export function generateItem(slot, floor = 1, forcedRarity = null, diffId = 'normal') {
  const list = ITEM_TEMPLATES[slot];
  if (!list || list.length === 0) return null;

  const diff = getDifficultyConfig(diffId);
  const safeFloor = Math.max(1, Math.floor(Number(floor) || 1));

  let rarity = forcedRarity;
  if (!rarity) {
    const r = Math.random();
    // Normal mobs rarely drop Mythic red gear (0.05% on Normal F1 up to at most 2.0% on Hell 10 F5!)
    const floorMythic = safeFloor >= 3 ? (safeFloor - 2) * 0.0012 : 0.0005;
    const mythicChance = Math.min(0.02, floorMythic + (diff.mythicBonus || 0));
    const uniqueChance = Math.min(0.24, (0.05 + safeFloor * 0.018) * Math.min(2.2, diff.rarityMult || 1));
    const rareChance = Math.min(0.45, (0.22 + safeFloor * 0.03) * Math.min(1.5, diff.rarityMult || 1));
    if (r < mythicChance) rarity = 'mythic';
    else if (r < mythicChance + uniqueChance) rarity = 'unique';
    else if (r < mythicChance + uniqueChance + rareChance) rarity = 'rare';
    else rarity = 'common';
  }

  const rarityOrder = { common: 0, rare: 1, unique: 2, mythic: 3 };
  const eligible = list.filter((t) => (rarityOrder[t.minRarity] ?? 0) <= (rarityOrder[rarity] ?? 0));
  const preferred = eligible.filter((t) => t.minRarity === rarity);
  const pool = preferred.length > 0 && Math.random() < 0.8 ? preferred : eligible;
  const tmpl = pool[Math.floor(Math.random() * pool.length)] || list[0];

  // Smooth floor progression: F1-F5 scales ~1.32x/floor (matching monster curve), F6+ scales linearly to prevent runaway exponential power explosion
  const baseFloorPower =
    safeFloor <= 5
      ? 12 * Math.pow(1.32, safeFloor - 1)
      : 12 * Math.pow(1.32, 4) + (safeFloor - 5) * 8;
  const floorPower = baseFloorPower * (0.94 + Math.random() * 0.14);
  const power = Math.max(10, Math.round(floorPower * (diff.lootPowerMult || 1) * RARITIES[rarity].powerMult));
  const enchCount = rarity === 'mythic' ? 4 : rarity === 'unique' ? 3 : rarity === 'rare' ? 2 : 1;
  const enchants = rollEnchantmentsForSlot(slot, enchCount);

  // Pre-awakened enchantment stars scale with Mythic rarity & Hell difficulty tiers!
  const preTier = diff.preEnchantTier || 0;
  if (rarity === 'mythic' && enchants.length > 0) {
    enchants[0].tier = Math.min(3, 1 + (preTier >= 2 ? 2 : preTier >= 1 ? 1 : 0));
    if (enchants.length > 1 && preTier >= 1) enchants[1].tier = Math.min(3, preTier >= 3 ? 2 : 1);
  } else if (rarity === 'unique' && preTier >= 1 && enchants.length > 0) {
    enchants[0].tier = Math.min(3, preTier >= 2 ? 2 : 1);
    if (enchants.length > 1 && preTier >= 3) enchants[1].tier = 1;
  } else if (rarity === 'rare' && preTier >= 2 && enchants.length > 0) {
    enchants[0].tier = 1;
  }

  return {
    id: uid(),
    slot,
    templateId: tmpl.templateId,
    name: tmpl.name,
    rarity,
    power,
    diffId: diff.id,
    floorDropped: safeFloor,
    forgeCount: 0,
    enchants,
  };
}

export const RARITY_RANK = { common: 0, rare: 1, unique: 2, mythic: 3 };

export function meetsLootFilter(itemRarity, minRarity = 'common') {
  return (RARITY_RANK[itemRarity] ?? 0) >= (RARITY_RANK[minRarity] ?? 0);
}

export function computeItemSalvageValue(item) {
  if (!item) return 0;
  const diff = getDifficultyConfig(item.diffId || 'normal');
  const tierEm = Math.max(1, Math.pow(diff.rewardMult || 1, 0.85));
  return Math.round((10 + Math.pow(item.power || 10, 0.62) * 2.2) * tierEm * (RARITIES[item.rarity]?.sellMult || 1));
}

export function createStarterSave(playerName = '方塊勇者') {
  const starterSword = {
    id: 'starter_sword',
    slot: 'weapon',
    templateId: 'iron_sword',
    name: '鐵製闊劍',
    rarity: 'common',
    power: 12,
    enchants: [
      { id: 'sharpness', tier: 0 },
      { id: 'leech', tier: 0 },
    ],
  };
  const starterBow = {
    id: 'starter_bow',
    slot: 'bow',
    templateId: 'short_bow',
    name: '獵人短弓',
    rarity: 'common',
    power: 11,
    enchants: [{ id: 'multishot', tier: 0 }],
  };
  const starterHelmet = {
    id: 'starter_helmet',
    slot: 'helmet',
    templateId: 'leather_cap',
    name: '探險皮帽',
    rarity: 'common',
    power: 11,
    enchants: [{ id: 'wisdom', tier: 0 }],
  };
  const starterArmor = {
    id: 'starter_armor',
    slot: 'armor',
    templateId: 'wanderer_tunic',
    name: '冒險者皮甲',
    rarity: 'common',
    power: 12,
    enchants: [{ id: 'protection', tier: 0 }],
  };
  const starterOffhand = {
    id: 'starter_offhand',
    slot: 'offhand',
    templateId: 'oak_buckler',
    name: '橡木圓盾',
    rarity: 'common',
    power: 11,
    enchants: [{ id: 'bulwark', tier: 0 }],
  };
  const starterRing = {
    id: 'starter_ring',
    slot: 'ring',
    templateId: 'copper_band',
    name: '旅者銅戒',
    rarity: 'common',
    power: 10,
    enchants: [{ id: 'fortune', tier: 0 }],
  };

  return {
    version: GAME_VERSION,
    name: playerName,
    colorIdx: 0,
    level: 1,
    xp: 0,
    emeralds: 45,
    enchantPoints: 3,
    highestFloor: 1,
    totalKills: 0,
    equipped: {
      weapon: starterSword.id,
      bow: starterBow.id,
      helmet: starterHelmet.id,
      armor: starterArmor.id,
      offhand: starterOffhand.id,
      ring: starterRing.id,
      artifacts: ['totem', 'shockwave', 'frost_nova'],
      activeConsumable: 'bomb',
    },
    consumables: {
      bomb: 3,
      steak: 2,
      scroll_thunder: 1,
      iron_elixir: 1,
    },
    story: {
      seenIntros: [],
      seenBosses: [],
      clearedChapters: [],
    },
    inventory: [starterSword, starterBow, starterHelmet, starterArmor, starterOffhand, starterRing],
    difficulty: 'normal',
    lootFilter: 'common',
    lootFilterMode: 'ignore',
    muted: false,
    updatedAt: Date.now(),
  };
}

// Seamlessly upgrades v1 saves to v2 without losing any old gear or emeralds
export function migrateSave(raw) {
  const base = createStarterSave();
  if (!raw || typeof raw !== 'object') return base;

  const merged = {
    ...base,
    ...raw,
    version: GAME_VERSION,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 14) : base.name,
    colorIdx: Number.isFinite(raw.colorIdx) ? Math.abs(Math.floor(raw.colorIdx)) % 4 : 0,
    level: Math.max(1, Math.min(999, Math.floor(Number(raw.level) || 1))),
    xp: Math.max(0, Math.floor(Number(raw.xp) || 0)),
    emeralds: Math.max(0, Math.min(1e14, Math.floor(Number(raw.emeralds) || 0))),
    enchantPoints: Math.max(0, Math.min(999, Math.floor(Number(raw.enchantPoints) || 0))),
    highestFloor: Math.max(1, Math.min(99, Math.floor(Number(raw.highestFloor) || 1))),
    totalKills: Math.max(0, Math.floor(Number(raw.totalKills) || 0)),
    difficulty: DIFFICULTIES[raw.difficulty] ? raw.difficulty : 'normal',
    lootFilter: RARITIES[raw.lootFilter] ? raw.lootFilter : 'common',
    lootFilterMode: raw.lootFilterMode === 'salvage' ? 'salvage' : 'ignore',
    muted: Boolean(raw.muted),
    updatedAt: Date.now(),
  };

  // Validate inventory items across all 6 slots
  const validSlots = new Set(EQUIP_SLOTS);
  const validItems = Array.isArray(raw.inventory)
    ? raw.inventory
        .filter((it) => it && validSlots.has(it.slot) && typeof it.id === 'string')
        .slice(0, 72)
        .map((it) => {
          const tmpl = getTemplate(it.slot, it.templateId);
          const rarity = RARITIES[it.rarity] ? it.rarity : 'common';
          const diffId = DIFFICULTIES[it.diffId] ? it.diffId : 'normal';
          const floorDropped = Math.max(1, Math.min(99, Math.floor(Number(it.floorDropped) || 1)));
          const forgeCount = Math.max(0, Math.min(10, Math.floor(Number(it.forgeCount) || 0)));
          const enchants = Array.isArray(it.enchants)
            ? it.enchants
                .filter((e) => e && ENCHANTMENTS[e.id])
                .slice(0, 4)
                .map((e) => ({
                  id: e.id,
                  tier: Math.max(0, Math.min(3, Math.floor(Number(e.tier) || 0))),
                }))
            : [];
          let power = Math.max(1, Math.min(1e14, Math.floor(Number(it.power) || 10)));
          // Gently normalize previously glitched runaway items (e.g. old F30+ shop box or infinite forging) without touching legitimate gear
          const diffCfg = getDifficultyConfig(diffId);
          const cappedFloor = Math.min(15, floorDropped);
          const maxBaseFloor = cappedFloor <= 5 ? 12 * Math.pow(1.32, cappedFloor - 1) : 12 * Math.pow(1.32, 4) + (cappedFloor - 5) * 8;
          const maxLegitPower = Math.max(
            5000,
            Math.round(maxBaseFloor * 1.15 * (diffCfg.lootPowerMult || 1) * (RARITIES[rarity]?.powerMult || 1) * 2.2)
          );
          if (diffId !== 'normal' && power > maxLegitPower) {
            power = maxLegitPower;
          }
          return {
            id: it.id,
            slot: it.slot,
            templateId: tmpl.templateId,
            name: typeof it.name === 'string' ? it.name.slice(0, 20) : tmpl.name,
            rarity,
            power,
            diffId,
            floorDropped,
            forgeCount,
            enchants,
          };
        })
    : [];

  merged.inventory = validItems.length > 0 ? validItems : base.inventory;

  const eq = { ...(raw.equipped || {}) };
  EQUIP_SLOTS.forEach((slot) => {
    const found = merged.inventory.find((i) => i.id === eq[slot] && i.slot === slot);
    if (!found) {
      const fallback = merged.inventory.find((i) => i.slot === slot);
      if (fallback) {
        eq[slot] = fallback.id;
      } else {
        const starterMatch = base.inventory.find((i) => i.slot === slot);
        const fresh = starterMatch ? { ...starterMatch } : generateItem(slot, 1, 'common');
        merged.inventory.push(fresh);
        eq[slot] = fresh.id;
      }
    }
  });

  // Expand to 3 artifact slots while preserving old 2
  const defaultArts = ['totem', 'shockwave', 'frost_nova'];
  const arts = Array.isArray(eq.artifacts)
    ? eq.artifacts.filter((a) => ARTIFACTS[a]).slice(0, 3)
    : [...defaultArts];
  for (const fallbackArt of defaultArts) {
    if (arts.length >= 3) break;
    if (!arts.includes(fallbackArt)) arts.push(fallbackArt);
  }
  eq.artifacts = arts;
  eq.activeConsumable = CONSUMABLES[eq.activeConsumable] ? eq.activeConsumable : 'bomb';
  merged.equipped = eq;

  // Consumables bag
  const cons = { ...base.consumables };
  if (raw.consumables && typeof raw.consumables === 'object') {
    Object.keys(CONSUMABLES).forEach((cid) => {
      const val = Number(raw.consumables[cid]);
      if (Number.isFinite(val)) cons[cid] = Math.max(0, Math.min(99, Math.floor(val)));
    });
  }
  merged.consumables = cons;

  // Story progress
  const st = raw.story && typeof raw.story === 'object' ? raw.story : {};
  merged.story = {
    seenIntros: Array.isArray(st.seenIntros) ? st.seenIntros.slice(0, 50) : [],
    seenBosses: Array.isArray(st.seenBosses) ? st.seenBosses.slice(0, 50) : [],
    clearedChapters: Array.isArray(st.clearedChapters) ? st.clearedChapters.slice(0, 50) : [],
  };

  return merged;
}

export function loadLocalSave() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return createStarterSave();
    return migrateSave(JSON.parse(text));
  } catch {
    return createStarterSave();
  }
}

export function writeLocalSave(save) {
  try {
    save.updatedAt = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function exportSaveCode(save) {
  const payload = JSON.stringify(migrateSave(save));
  const encoded = encodeUtf8Base64(payload);
  const checksum = fnv1aHex(encoded);
  return `${SAVE_PREFIX}${checksum}.${encoded}`;
}

export function importSaveCode(codeStr) {
  if (typeof codeStr !== 'string') {
    throw new Error('存檔碼格式不正確');
  }
  const trimmed = codeStr.trim();
  if (trimmed.startsWith('{')) {
    return migrateSave(JSON.parse(trimmed));
  }
  if (!trimmed.startsWith(SAVE_PREFIX)) {
    throw new Error('無效的存檔碼開頭（需為 VD1. 開頭或 JSON 檔）');
  }
  const rest = trimmed.slice(SAVE_PREFIX.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx < 0) {
    throw new Error('存檔碼不完整，請確認是否整段複製');
  }
  const checksum = rest.slice(0, dotIdx);
  const encoded = rest.slice(dotIdx + 1);
  if (fnv1aHex(encoded) !== checksum) {
    throw new Error('存檔碼校驗失敗，可能漏字或被修改過');
  }
  const json = decodeUtf8Base64(encoded);
  return migrateSave(JSON.parse(json));
}

export function xpNeededForLevel(level) {
  return Math.round(70 + level * 42 + level * level * 7);
}

export function getEquippedItem(save, slot) {
  const id = save.equipped?.[slot];
  return save.inventory.find((i) => i.id === id) || save.inventory.find((i) => i.slot === slot);
}

export function getEnchantValue(item, enchantId) {
  if (!item?.enchants) return 0;
  const found = item.enchants.find((e) => e.id === enchantId && e.tier > 0);
  if (!found) return 0;
  return ENCHANTMENTS[enchantId]?.values[found.tier - 1] || 0;
}

export function sumEnchantAcrossGear(items, enchantId) {
  let total = 0;
  for (const it of items) {
    if (it) total += getEnchantValue(it, enchantId);
  }
  return total;
}

export function computePlayerStats(save, clampForCoop = false) {
  const weapon = getEquippedItem(save, 'weapon');
  const bow = getEquippedItem(save, 'bow');
  const helmet = getEquippedItem(save, 'helmet');
  const armor = getEquippedItem(save, 'armor');
  const offhand = getEquippedItem(save, 'offhand');
  const ring = getEquippedItem(save, 'ring');

  const wTmpl = getTemplate('weapon', weapon?.templateId);
  const bTmpl = getTemplate('bow', bow?.templateId);
  const hTmpl = getTemplate('helmet', helmet?.templateId);
  const aTmpl = getTemplate('armor', armor?.templateId);
  const oTmpl = getTemplate('offhand', offhand?.templateId);
  const rTmpl = getTemplate('ring', ring?.templateId);

  const clampP = (p, fb) => (clampForCoop ? Math.min(1e14, p || fb) : p || fb);
  const wP = clampP(weapon?.power, 12);
  const bP = clampP(bow?.power, 11);
  const hP = clampP(helmet?.power, 11);
  const aP = clampP(armor?.power, 12);
  const oP = clampP(offhand?.power, 11);
  const rP = clampP(ring?.power, 10);
  const level = clampForCoop ? Math.min(200, save.level || 1) : save.level || 1;

  // Difficulty-tier gear mastery & cross-slot enchantment aggregation across all 6 equipped slots!
  const equippedArr = [weapon, bow, helmet, armor, offhand, ring];
  const avgMastery =
    equippedArr.reduce((sum, it) => sum + (getDifficultyConfig(it?.diffId).gearMastery || 0), 0) / 6;

  const sharpBonus = sumEnchantAcrossGear(equippedArr, 'sharpness');
  const attackSpeedBonus = sumEnchantAcrossGear(equippedArr, 'attack_speed');
  const critBonus = sumEnchantAcrossGear(equippedArr, 'crit');
  const critDmgBonus = sumEnchantAcrossGear(equippedArr, 'crit_dmg');
  const leechBonus = sumEnchantAcrossGear(equippedArr, 'leech');
  const lifestealHit = Math.min(0.12, sumEnchantAcrossGear(equippedArr, 'lifesteal_hit'));
  const lightningMult = sumEnchantAcrossGear(equippedArr, 'lightning');
  const giantSlayer = sumEnchantAcrossGear(equippedArr, 'giant_slayer');
  const frostBite = sumEnchantAcrossGear(equippedArr, 'frost_bite');
  const reachBonus = sumEnchantAcrossGear(equippedArr, 'reach_master');
  const executeBonus = sumEnchantAcrossGear(equippedArr, 'execute');
  const berserkFury = sumEnchantAcrossGear(equippedArr, 'berserk_fury');
  const ricochetBonus = sumEnchantAcrossGear(equippedArr, 'ricochet');
  const rapidDraw = Math.min(0.55, sumEnchantAcrossGear(equippedArr, 'rapid_draw'));
  const arrowPierce = Math.min(5, Math.round(sumEnchantAcrossGear(equippedArr, 'piercing_arrow')));
  const multishotChance = Math.min(0.95, sumEnchantAcrossGear(equippedArr, 'multishot'));
  const protBonus = sumEnchantAcrossGear(equippedArr, 'protection');
  const bulwarkBonus = sumEnchantAcrossGear(equippedArr, 'bulwark');
  const vitalityBonus = sumEnchantAcrossGear(equippedArr, 'vitality');
  const wisdomBonus = sumEnchantAcrossGear(equippedArr, 'wisdom');
  const dodgeChance = Math.min(0.55, sumEnchantAcrossGear(equippedArr, 'dodge_master'));
  const regenPerSec = Math.min(0.08, sumEnchantAcrossGear(equippedArr, 'regen_aura'));
  const swiftfootBonus = sumEnchantAcrossGear(equippedArr, 'swiftfoot');
  const hasteMoveBonus = sumEnchantAcrossGear(equippedArr, 'haste_move');
  const thornsRatio = sumEnchantAcrossGear(equippedArr, 'thorns');
  const focusBonus = sumEnchantAcrossGear(equippedArr, 'focus');
  const rollCdr = Math.min(0.6, sumEnchantAcrossGear(equippedArr, 'roll_master'));
  const potionBarrier = sumEnchantAcrossGear(equippedArr, 'potion_barrier');
  const surgeBonus = sumEnchantAcrossGear(equippedArr, 'spellsurge');
  const fortuneBonus = sumEnchantAcrossGear(equippedArr, 'fortune');
  const ferocityBonus = sumEnchantAcrossGear(equippedArr, 'ferocity');

  const globalDmgMult = (1 + (oTmpl.damageBonus || 0) + (rTmpl.damageBonus || 0) + surgeBonus) * (1 + avgMastery);
  const meleeDamage = Math.round((wTmpl.baseDamage + wP * 2.2 + level * 1.6) * (1 + sharpBonus) * globalDmgMult);
  const bowDamage = Math.round((bTmpl.baseDamage + bP * 1.85 + level * 1.25) * (1 + ricochetBonus) * globalDmgMult);

  const rawHp =
    (aTmpl.baseHp +
      (hTmpl.baseHp || 24) +
      (oTmpl.baseHp || 20) +
      (rTmpl.baseHp || 16) +
      (aP * 1.8 + hP * 0.7 + oP * 0.6 + rP * 0.4) +
      level * 10) *
    (1 + avgMastery * 0.55);
  const hpEnchantBonus = Math.min(1.0, wisdomBonus + vitalityBonus);
  const maxHp = Math.round(rawHp * (1 + hpEnchantBonus));

  const damageReduction = Math.min(
    0.6,
    (aTmpl.damageReduction || 0) +
      (hTmpl.damageReduction || 0) +
      (oTmpl.damageReduction || 0) +
      protBonus +
      bulwarkBonus +
      Math.min(0.1, avgMastery * 0.14)
  );

  const moveSpeed = Math.min(11.5, 6.35 * (1 + (aTmpl.moveBonus || 0) + (rTmpl.moveBonus || 0) + hasteMoveBonus));
  const cdr = Math.min(0.6, (hTmpl.cdr || 0) + (oTmpl.cdr || 0) + focusBonus);
  const critChance = Math.min(
    0.85,
    critBonus + (hTmpl.critBonus || 0) + (rTmpl.critBonus || 0) + ferocityBonus + Math.min(0.12, avgMastery * 0.16)
  );
  const critMult = 2.15 + critDmgBonus;
  const attackSpeed = Math.min(3.4, (wTmpl.attackSpeed || 1.0) * (1 + attackSpeedBonus));
  const attackRange = (wTmpl.range || 2.55) * (1 + reachBonus);
  const attackArc = Math.min(Math.PI * 1.9, (wTmpl.arc || 1.45) * (1 + reachBonus * 0.65));
  const bowCooldown = Math.max(0.14, (bTmpl.cooldown || 0.46) * (1 - rapidDraw));

  return {
    meleeDamage,
    bowDamage,
    maxHp,
    damageReduction,
    moveSpeed,
    cdr,
    emeraldBonus: (rTmpl.emeraldBonus || 0) + fortuneBonus,
    attackSpeed,
    attackRange,
    attackArc,
    bowCooldown,
    bowSpeed: bTmpl.speed || 24,
    leech: Math.min(0.32, leechBonus),
    lifestealHit,
    critChance,
    critMult,
    lightningMult,
    giantSlayer,
    frostBite,
    executeBonus,
    berserkFury,
    arrowPierce,
    dodgeChance,
    regenPerSec,
    rollCdr,
    potionBarrier,
    multishotChance,
    swiftfootBonus,
    thornsRatio,
    weaponTemplateId: wTmpl.templateId,
    weaponStyle: wTmpl.style || 'sword',
    weaponCategory: wTmpl.category || 'sword',
    weaponRarity: weapon?.rarity || 'common',
    bowTemplateId: bTmpl.templateId,
    helmetTemplateId: hTmpl.templateId,
    armorTemplateId: aTmpl.templateId,
    offhandTemplateId: oTmpl.templateId,
    powerScore: Math.round((wP + bP + hP + aP + oP + rP) / 6),
    gearMasteryPct: Math.round(avgMastery * 100),
  };
}

export function buildPublicProfile(save) {
  const stats = computePlayerStats(save, true);
  return {
    name: save.name,
    colorIdx: save.colorIdx,
    level: Math.min(200, save.level),
    weaponTemplateId: stats.weaponTemplateId,
    weaponRarity: stats.weaponRarity,
    bowTemplateId: stats.bowTemplateId,
    helmetTemplateId: stats.helmetTemplateId,
    armorTemplateId: stats.armorTemplateId,
    offhandTemplateId: stats.offhandTemplateId,
    artifacts: save.equipped.artifacts,
    stats,
  };
}

export function upgradeItemEnchant(save, itemId, enchantIdx) {
  const item = save.inventory.find((i) => i.id === itemId);
  if (!item || !item.enchants[enchantIdx]) return { ok: false, reason: '找不到詞條' };
  const ench = item.enchants[enchantIdx];
  if (ench.tier >= 3) return { ok: false, reason: '已達最高階' };
  const cost = ench.tier + 1;
  if (save.enchantPoints < cost) return { ok: false, reason: `需要 ${cost} 點附魔點數` };
  save.enchantPoints -= cost;
  ench.tier += 1;
  writeLocalSave(save);
  return { ok: true, cost };
}

export function getRerollInfo(item) {
  const diff = getDifficultyConfig(item?.diffId || 'normal');
  const rMult = RARITIES[item?.rarity]?.sellMult || 1;
  const cost = Math.round((24 + Math.pow(item?.power || 10, 0.58) * 2.5) * Math.max(1, Math.pow(diff.rewardMult || 1, 0.5)) * (0.65 + rMult * 0.2));
  return { cost };
}

export function rerollItemEnchants(save, itemId) {
  const item = save.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: '找不到裝備' };
  const { cost } = getRerollInfo(item);
  if (save.emeralds < cost) return { ok: false, reason: `需要 ${cost} 綠寶石` };
  save.emeralds -= cost;

  // Refund any manually invested enchant points beyond free pre-awakened tiers
  const diff = getDifficultyConfig(item.diffId || 'normal');
  const preTier = diff.preEnchantTier || 0;
  const freeTiers = [0, 0, 0, 0];
  if (item.rarity === 'mythic') {
    freeTiers[0] = Math.min(3, 1 + (preTier >= 2 ? 2 : preTier >= 1 ? 1 : 0));
    if (preTier >= 1) freeTiers[1] = Math.min(3, preTier >= 3 ? 2 : 1);
  } else if (item.rarity === 'unique' && preTier >= 1) {
    freeTiers[0] = Math.min(3, preTier >= 2 ? 2 : 1);
    if (preTier >= 3) freeTiers[1] = 1;
  } else if (item.rarity === 'rare' && preTier >= 2) {
    freeTiers[0] = 1;
  }

  let refundPts = 0;
  (item.enchants || []).forEach((e, idx) => {
    const free = freeTiers[idx] || 0;
    for (let t = free + 1; t <= e.tier; t++) refundPts += t;
  });

  const enchCount = Math.max(
    item.enchants?.length || 1,
    item.rarity === 'mythic' ? 4 : item.rarity === 'unique' ? 3 : item.rarity === 'rare' ? 2 : 1
  );
  const fresh = rollEnchantmentsForSlot(item.slot, enchCount);
  fresh.forEach((e, idx) => {
    if (freeTiers[idx]) e.tier = freeTiers[idx];
  });
  item.enchants = fresh;
  save.enchantPoints += refundPts;
  writeLocalSave(save);
  return { ok: true, cost, refundPts, item };
}

export const MAX_FORGE_COUNT = 10;

export function getForgeInfo(item) {
  const forgeCount = Math.max(0, Math.floor(Number(item?.forgeCount) || 0));
  const maxed = forgeCount >= MAX_FORGE_COUNT;
  const gain = Math.max(4, Math.round((item?.power || 10) * 0.06));
  const diff = getDifficultyConfig(item?.diffId || 'normal');
  const stepMult = 1 + forgeCount * 0.35;
  const cost = Math.round(
    (18 + Math.pow(item?.power || 10, 0.72) * 3.0) * Math.max(1, Math.pow(diff.rewardMult || 1, 0.55)) * stepMult
  );
  return { gain, cost, forgeCount, maxForge: MAX_FORGE_COUNT, maxed };
}

export function forgeUpgradeItem(save, itemId) {
  const item = save.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: '找不到裝備' };
  const { gain, cost, forgeCount, maxForge, maxed } = getForgeInfo(item);
  if (maxed) return { ok: false, reason: `已達強化上限 (${maxForge}/${maxForge})` };
  if (save.emeralds < cost) return { ok: false, reason: `需要 ${cost} 綠寶石` };
  save.emeralds -= cost;
  item.power += gain;
  item.forgeCount = forgeCount + 1;
  writeLocalSave(save);
  return { ok: true, cost, gain, forgeCount: item.forgeCount, maxForge };
}

export function salvageItem(save, itemId) {
  const idx = save.inventory.findIndex((i) => i.id === itemId);
  if (idx < 0) return { ok: false, reason: '找不到裝備' };
  const item = save.inventory[idx];
  if (save.equipped[item.slot] === item.id) {
    return { ok: false, reason: '裝備中的物品無法拆解' };
  }
  const emeraldGain = computeItemSalvageValue(item);
  let pointRefund = 0;
  item.enchants.forEach((e) => {
    for (let t = 1; t <= e.tier; t++) pointRefund += t;
  });
  save.inventory.splice(idx, 1);
  save.emeralds += emeraldGain;
  save.enchantPoints += pointRefund;
  writeLocalSave(save);
  return { ok: true, emeraldGain, pointRefund };
}

export function buyConsumable(save, consumableId) {
  const def = CONSUMABLES[consumableId];
  if (!def) return { ok: false, reason: '無效道具' };
  if (save.emeralds < def.price) return { ok: false, reason: `需要 ${def.price} 綠寶石` };
  save.emeralds -= def.price;
  save.consumables[consumableId] = Math.min(99, (save.consumables[consumableId] || 0) + 1);
  writeLocalSave(save);
  return { ok: true, def };
}

export function getShopBoxPrices(floor = 1, diffId = 'normal') {
  const diff = getDifficultyConfig(diffId);
  // Anti-cheese scaling tied directly to difficulty emerald income so Normal emeralds cannot buy Hell 5-10 boxes!
  const mult = Math.max(0.85, Math.pow(diff.rewardMult || 1, 0.95));
  return {
    mystery: Math.round((42 + floor * 14) * mult),
    weapon: Math.round((36 + floor * 11) * mult),
    mythic: Math.round((135 + floor * 30) * mult),
  };
}

export function buyMysteryBox(save, floor = 1, diffId = null) {
  const activeDiff = diffId || save.difficulty || 'normal';
  const targetFloor = Math.max(1, Math.floor(Number(floor) || 1));
  const price = getShopBoxPrices(targetFloor, activeDiff).mystery;
  if (save.emeralds < price) return { ok: false, reason: `需要 ${price} 綠寶石` };
  save.emeralds -= price;
  const slot = EQUIP_SLOTS[Math.floor(Math.random() * EQUIP_SLOTS.length)];
  const diff = getDifficultyConfig(activeDiff);
  const r = Math.random();
  const mythicP = Math.min(0.05, 0.01 + (diff.tierIndex || 0) * 0.003);
  const forced = r < mythicP ? 'mythic' : r < mythicP + 0.36 ? 'unique' : 'rare';
  const item = generateItem(slot, targetFloor, forced, activeDiff);
  save.inventory.push(item);
  if (save.inventory.length > 72) {
    const dropIdx = save.inventory.findIndex((i) => save.equipped[i.slot] !== i.id);
    if (dropIdx >= 0) save.inventory.splice(dropIdx, 1);
  }
  writeLocalSave(save);
  return { ok: true, item, price };
}

export function buyWeaponBox(save, floor = 1, diffId = null) {
  const activeDiff = diffId || save.difficulty || 'normal';
  const targetFloor = Math.max(1, Math.floor(Number(floor) || 1));
  const price = getShopBoxPrices(targetFloor, activeDiff).weapon;
  if (save.emeralds < price) return { ok: false, reason: `需要 ${price} 綠寶石` };
  save.emeralds -= price;
  const diff = getDifficultyConfig(activeDiff);
  const r = Math.random();
  const mythicP = Math.min(0.07, 0.02 + (diff.tierIndex || 0) * 0.0035);
  const forced = r < mythicP ? 'mythic' : r < mythicP + 0.34 ? 'unique' : 'rare';
  const item = generateItem('weapon', targetFloor, forced, activeDiff);
  save.inventory.push(item);
  if (save.inventory.length > 72) {
    const dropIdx = save.inventory.findIndex((i) => save.equipped[i.slot] !== i.id);
    if (dropIdx >= 0) save.inventory.splice(dropIdx, 1);
  }
  writeLocalSave(save);
  return { ok: true, item, price };
}

export function buyMythicBox(save, floor = 1, diffId = null) {
  const activeDiff = diffId || save.difficulty || 'normal';
  const targetFloor = Math.max(1, Math.floor(Number(floor) || 1));
  const price = getShopBoxPrices(targetFloor, activeDiff).mythic;
  if (save.emeralds < price) return { ok: false, reason: `需要 ${price} 綠寶石` };
  save.emeralds -= price;
  const slot = EQUIP_SLOTS[Math.floor(Math.random() * EQUIP_SLOTS.length)];
  const diff = getDifficultyConfig(activeDiff);
  const mythicP = Math.min(0.28, 0.14 + (diff.tierIndex || 0) * 0.01);
  const forced = Math.random() < mythicP ? 'mythic' : 'unique';
  const item = generateItem(slot, targetFloor, forced, activeDiff);
  save.inventory.push(item);
  if (save.inventory.length > 72) {
    const dropIdx = save.inventory.findIndex((i) => save.equipped[i.slot] !== i.id);
    if (dropIdx >= 0) save.inventory.splice(dropIdx, 1);
  }
  writeLocalSave(save);
  return { ok: true, item, price };
}
