import { ARTIFACTS, ENCHANTMENTS, GAME_VERSION, ITEM_TEMPLATES, RARITIES } from './config.js';

const STORAGE_KEY = 'voxel_dungeons_save_v1';
const SAVE_PREFIX = 'VD1.';

function uid() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Simple deterministic FNV-1a checksum to catch truncated/corrupted save codes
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
  const pool = Object.values(ENCHANTMENTS).filter((e) => e.slot === slot);
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, shuffled.length)).map((e) => ({
    id: e.id,
    tier: 0, // 0 = unlocked slot, 1..3 = upgraded
  }));
}

export function generateItem(slot, floor = 1, forcedRarity = null) {
  const list = ITEM_TEMPLATES[slot];
  if (!list || list.length === 0) return null;

  let rarity = forcedRarity;
  if (!rarity) {
    const r = Math.random();
    const uniqueChance = Math.min(0.28, 0.08 + floor * 0.025);
    const rareChance = Math.min(0.45, 0.28 + floor * 0.03);
    if (r < uniqueChance) rarity = 'unique';
    else if (r < uniqueChance + rareChance) rarity = 'rare';
    else rarity = 'common';
  }

  const rarityOrder = { common: 0, rare: 1, unique: 2 };
  const eligible = list.filter((t) => rarityOrder[t.minRarity] <= rarityOrder[rarity]);
  const preferred = eligible.filter((t) => t.minRarity === rarity);
  const pool = preferred.length > 0 && Math.random() < 0.7 ? preferred : eligible;
  const tmpl = pool[Math.floor(Math.random() * pool.length)] || list[0];

  const basePower = 10 + (floor - 1) * 7 + Math.floor(Math.random() * 5);
  const power = Math.round(basePower * RARITIES[rarity].powerMult);
  const enchCount = rarity === 'unique' ? 3 : rarity === 'rare' ? 2 : 1;

  return {
    id: uid(),
    slot,
    templateId: tmpl.templateId,
    name: tmpl.name,
    rarity,
    power,
    enchants: rollEnchantmentsForSlot(slot, enchCount),
  };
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
  const starterArmor = {
    id: 'starter_armor',
    slot: 'armor',
    templateId: 'wanderer_tunic',
    name: '冒險者皮甲',
    rarity: 'common',
    power: 12,
    enchants: [{ id: 'protection', tier: 0 }],
  };

  return {
    version: GAME_VERSION,
    name: playerName,
    colorIdx: 0,
    level: 1,
    xp: 0,
    emeralds: 25,
    enchantPoints: 2,
    highestFloor: 1,
    totalKills: 0,
    equipped: {
      weapon: starterSword.id,
      bow: starterBow.id,
      armor: starterArmor.id,
      artifacts: ['totem', 'shockwave'],
    },
    inventory: [starterSword, starterBow, starterArmor],
    muted: false,
    updatedAt: Date.now(),
  };
}

export function migrateSave(raw) {
  const base = createStarterSave();
  if (!raw || typeof raw !== 'object') return base;

  const merged = {
    ...base,
    ...raw,
    version: GAME_VERSION,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 14) : base.name,
    colorIdx: Number.isFinite(raw.colorIdx) ? Math.abs(Math.floor(raw.colorIdx)) % 4 : 0,
    level: Math.max(1, Math.min(99, Math.floor(Number(raw.level) || 1))),
    xp: Math.max(0, Math.floor(Number(raw.xp) || 0)),
    emeralds: Math.max(0, Math.min(999999, Math.floor(Number(raw.emeralds) || 0))),
    enchantPoints: Math.max(0, Math.min(200, Math.floor(Number(raw.enchantPoints) || 0))),
    highestFloor: Math.max(1, Math.min(99, Math.floor(Number(raw.highestFloor) || 1))),
    totalKills: Math.max(0, Math.floor(Number(raw.totalKills) || 0)),
    muted: Boolean(raw.muted),
    updatedAt: Date.now(),
  };

  // Validate inventory items
  const validSlots = new Set(['weapon', 'bow', 'armor']);
  const validItems = Array.isArray(raw.inventory)
    ? raw.inventory
        .filter((it) => it && validSlots.has(it.slot) && typeof it.id === 'string')
        .slice(0, 48)
        .map((it) => {
          const tmpl = getTemplate(it.slot, it.templateId);
          const rarity = RARITIES[it.rarity] ? it.rarity : 'common';
          const enchants = Array.isArray(it.enchants)
            ? it.enchants
                .filter((e) => e && ENCHANTMENTS[e.id])
                .slice(0, 3)
                .map((e) => ({
                  id: e.id,
                  tier: Math.max(0, Math.min(3, Math.floor(Number(e.tier) || 0))),
                }))
            : [];
          return {
            id: it.id,
            slot: it.slot,
            templateId: tmpl.templateId,
            name: typeof it.name === 'string' ? it.name.slice(0, 20) : tmpl.name,
            rarity,
            power: Math.max(1, Math.min(500, Math.floor(Number(it.power) || 10))),
            enchants,
          };
        })
    : [];

  merged.inventory = validItems.length > 0 ? validItems : base.inventory;

  // Ensure each slot has at least one item equipped
  const eq = { ...(raw.equipped || {}) };
  ['weapon', 'bow', 'armor'].forEach((slot) => {
    const found = merged.inventory.find((i) => i.id === eq[slot] && i.slot === slot);
    if (!found) {
      const fallback = merged.inventory.find((i) => i.slot === slot);
      if (fallback) {
        eq[slot] = fallback.id;
      } else {
        const fresh = generateItem(slot, 1, 'common');
        merged.inventory.push(fresh);
        eq[slot] = fresh.id;
      }
    }
  });

  const arts = Array.isArray(eq.artifacts)
    ? eq.artifacts.filter((a) => ARTIFACTS[a]).slice(0, 2)
    : ['totem', 'shockwave'];
  while (arts.length < 2) {
    arts.push(arts.includes('totem') ? 'shockwave' : 'totem');
  }
  eq.artifacts = arts;
  merged.equipped = eq;

  return merged;
}

// Method 1: Local browser automatic save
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

// Method 2: Portable Save Code with checksum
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

  // Also support raw JSON paste for flexibility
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

// Compute effective combat stats (also clamped for P2P host sanity check)
export function computePlayerStats(save, clampForCoop = false) {
  const weapon = getEquippedItem(save, 'weapon');
  const bow = getEquippedItem(save, 'bow');
  const armor = getEquippedItem(save, 'armor');

  const wTmpl = getTemplate('weapon', weapon?.templateId);
  const bTmpl = getTemplate('bow', bow?.templateId);
  const aTmpl = getTemplate('armor', armor?.templateId);

  const wPower = clampForCoop ? Math.min(260, weapon?.power || 12) : weapon?.power || 12;
  const bPower = clampForCoop ? Math.min(260, bow?.power || 11) : bow?.power || 11;
  const aPower = clampForCoop ? Math.min(260, armor?.power || 12) : armor?.power || 12;
  const level = clampForCoop ? Math.min(60, save.level || 1) : save.level || 1;

  const sharpBonus = getEnchantValue(weapon, 'sharpness');
  const ricochetBonus = getEnchantValue(bow, 'ricochet');
  const protBonus = getEnchantValue(armor, 'protection');

  const meleeDamage = Math.round((wTmpl.baseDamage + wPower * 1.15 + level * 1.4) * (1 + sharpBonus));
  const bowDamage = Math.round((bTmpl.baseDamage + bPower * 0.95 + level * 1.1) * (1 + ricochetBonus));
  const maxHp = Math.round(aTmpl.baseHp + aPower * 4.2 + level * 8);
  const damageReduction = Math.min(0.62, (aTmpl.damageReduction || 0) + protBonus);
  const moveSpeed = 6.2 * (1 + (aTmpl.moveBonus || 0));

  return {
    meleeDamage,
    bowDamage,
    maxHp,
    damageReduction,
    moveSpeed,
    attackSpeed: wTmpl.attackSpeed || 1.0,
    attackRange: wTmpl.range || 2.5,
    attackArc: wTmpl.arc || 1.4,
    bowCooldown: bTmpl.cooldown || 0.48,
    bowSpeed: bTmpl.speed || 22,
    leech: getEnchantValue(weapon, 'leech'),
    critChance: getEnchantValue(weapon, 'crit'),
    lightningMult: getEnchantValue(weapon, 'lightning'),
    multishotChance: getEnchantValue(bow, 'multishot'),
    swiftfootBonus: getEnchantValue(armor, 'swiftfoot'),
    thornsRatio: getEnchantValue(armor, 'thorns'),
    weaponTemplateId: wTmpl.templateId,
    armorColor: aTmpl.color,
    powerScore: Math.round((wPower + bPower + aPower) / 3),
  };
}

export function buildPublicProfile(save) {
  const stats = computePlayerStats(save, true);
  return {
    name: save.name,
    colorIdx: save.colorIdx,
    level: Math.min(60, save.level),
    weaponTemplateId: stats.weaponTemplateId,
    armorColor: stats.armorColor,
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

export function forgeUpgradeItem(save, itemId) {
  const item = save.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: '找不到裝備' };
  const cost = Math.round(18 + item.power * 1.35);
  if (save.emeralds < cost) return { ok: false, reason: `需要 ${cost} 綠寶石` };
  save.emeralds -= cost;
  item.power += 5;
  writeLocalSave(save);
  return { ok: true, cost };
}

export function salvageItem(save, itemId) {
  const idx = save.inventory.findIndex((i) => i.id === itemId);
  if (idx < 0) return { ok: false, reason: '找不到裝備' };
  const item = save.inventory[idx];
  if (save.equipped[item.slot] === item.id) {
    return { ok: false, reason: '裝備中的物品無法拆解' };
  }
  const emeraldGain = Math.round((10 + item.power * 0.9) * (RARITIES[item.rarity]?.sellMult || 1));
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
