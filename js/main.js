import * as THREE from 'three';
import { ARTIFACTS, CONSUMABLES, DIFFICULTIES, ENEMY_TYPES, EQUIP_SLOTS, RARITIES, formatNum, getDifficultyConfig, getFloorScale } from './config.js';
import { sfx } from './audio.js';
import {
  buildPublicProfile,
  computeItemSalvageValue,
  computePlayerStats,
  generateItem,
  getTemplate,
  loadLocalSave,
  meetsLootFilter,
  writeLocalSave,
  xpNeededForLevel,
} from './storage.js';
import { getStoryForFloor } from './story.js';
import { buildDungeonMesh, generateDungeonData, getTerrainAt, isWalkable, moveWithSlide } from './dungeon.js';
import {
  buildAfterimageMesh,
  buildChestMesh,
  buildDartTurretMesh,
  buildEnemyMesh,
  buildLootDropMesh,
  buildMineTrapMesh,
  buildProjectileMesh,
  buildSlashArcMesh,
  buildSpikeTrapMesh,
  buildSwitchMesh,
  buildTelegraphRingMesh,
  buildVoxelHero,
} from './models.js';
import { InputController } from './controls.js';
import { CoopNetwork } from './network.js';
import { UIManager } from './ui.js';

// Shared GPU geometries/materials for high-frequency VFX to prevent mobile WebGL VRAM leaks
const SHARED_PARTICLE_GEO = new THREE.BoxGeometry(0.16, 0.16, 0.16);
SHARED_PARTICLE_GEO.userData.sharedGeo = true;
const SHARED_RING_GEO = new THREE.RingGeometry(0.4, 0.78, 22);
SHARED_RING_GEO.userData.sharedGeo = true;
const PARTICLE_MAT_CACHE = new Map();
function getSharedParticleMat(colorHex) {
  const key = Number(colorHex) || 0xffffff;
  if (!PARTICLE_MAT_CACHE.has(key)) {
    const mat = new THREE.MeshBasicMaterial({ color: key });
    mat.userData.sharedMat = true;
    PARTICLE_MAT_CACHE.set(key, mat);
  }
  return PARTICLE_MAT_CACHE.get(key);
}

// Safely dispose non-shared geometries, materials, and InstancedMesh GPU buffers (never touches cached CanvasTextures)
function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && !obj.geometry.userData?.sharedGeo) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !m.userData?.sharedMat) m.dispose();
      }
    }
    if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
      obj.dispose();
    }
  });
}

function lerpAngle(current, target, t) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

class VoxelDungeonsGame {
  constructor() {
    this.save = loadLocalSave();
    sfx.setMuted(this.save.muted);

    this.started = false;
    this.floor = 1;
    this.difficulty = DIFFICULTIES[this.save.difficulty] ? this.save.difficulty : 'normal';
    this.contextLost = false;
    this.seed = Math.floor(10000 + Math.random() * 89999);
    this.runKills = 0;
    this.runEmeralds = 0;
    this.portalOpen = false;
    this.floorCleared = false;
    this.bossIntroPlayed = false;
    this.elapsed = 0;
    this.hitStopTimer = 0;

    this.dungeon = null;
    this.dungeonVisuals = null;
    this.worldGroup = new THREE.Group();

    this.players = new Map();
    this.enemies = new Map();
    this.chests = new Map();
    this.drops = new Map();
    this.switches = [];
    this.traps = [];
    this.secretOpen = false;
    this.gateOpenAnim = 0;
    this.projectiles = [];
    this.vfx = [];
    this.particles = [];
    this.totems = [];
    this.delayedHazards = [];

    this.nextEntityId = 1;
    this.netSyncTimer = 0;
    this.screenShake = 0;

    this._initThree();
    this._initUI();
    this._initNetwork();
    this._initControls();

    this._loadFloor(this.floor, this.seed);

    const urlParams = new URLSearchParams(window.location.search);
    const inviteRoom = (urlParams.get('room') || '').replace(/\D/g, '').slice(0, 4);
    this.ui.syncTitleProfile(this.save, inviteRoom);

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _initThree() {
    const canvas = document.getElementById('game-canvas');
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isCoarsePointer,
      powerPreference: 'high-performance',
    });
    // Cap DPR at 1.5 on mobile phones (S24 Ultra DPR=3) to cut framebuffer VRAM by >44% and prevent WebGL OOM white screen!
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;

    // Graceful mobile WebGL context-loss recovery so screen NEVER stays permanently white!
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.ui?.toast('⚠️ 偵測到手機圖形暫時重置，正在自動恢復畫面...', 'warn');
      },
      false
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.contextLost = false;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.needsUpdate = true;
        this._recoverVisualsAfterContextRestore();
        this.ui?.toast('✅ 3D 畫面已自動恢復正常！', 'good');
      },
      false
    );

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x181c18);
    this.scene.fog = new THREE.FogExp2(0x181c18, 0.02);

    this.camera = new THREE.PerspectiveCamera(39, window.innerWidth / window.innerHeight, 0.5, 115);
    this.camOffset = new THREE.Vector3(12.2, 16.0, 12.2);
    this.camTarget = new THREE.Vector3();

    this.hemiLight = new THREE.HemisphereLight(0xd8e8d8, 0x3b3026, 0.95);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xc8d6c8, 0.75);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xffe6c4, 1.75);
    this.sunLight.position.set(16, 26, 12);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(isCoarsePointer ? 768 : 1024, isCoarsePointer ? 768 : 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const d = 22;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.heroLantern = new THREE.PointLight(0xffcf87, 4.2, 17, 1.35);
    this.heroLantern.position.set(0, 3.2, 0);
    this.scene.add(this.heroLantern);

    this.scene.add(this.worldGroup);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      if (!this.contextLost) this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _recoverVisualsAfterContextRestore() {
    if (!this.dungeon) return;
    // Rebuild GPU meshes in-place while preserving all live game state (HP, switches, chests, enemies)
    disposeObject3D(this.worldGroup);
    this.worldGroup.clear();
    this.projectiles = [];
    this.vfx = [];
    this.particles = [];

    this.dungeonVisuals = buildDungeonMesh(this.dungeon);
    this.worldGroup.add(this.dungeonVisuals.group);
    if (this.secretOpen && this.dungeonVisuals.gateGroup) {
      this.dungeonVisuals.gateGroup.position.y = -3.2;
    }
    if (this.portalOpen && this.dungeonVisuals.portalCore) {
      this.dungeonVisuals.portalCore.visible = true;
      this.dungeonVisuals.portalLight.intensity = 3.8;
    }

    for (const ch of this.chests.values()) {
      const vis = buildChestMesh();
      vis.root.position.set(ch.x, 0, ch.z);
      vis.setOpened(ch.opened);
      ch.visual = vis;
      this.worldGroup.add(vis.root);
    }
    this.switches.forEach((sw) => {
      const vis = buildSwitchMesh();
      vis.root.position.set(sw.x, 0, sw.z);
      vis.setActivated(sw.activated);
      sw.visual = vis;
      this.worldGroup.add(vis.root);
    });
    this.traps.forEach((tr) => {
      if (tr.kind === 'mine' && tr.exploded) {
        tr.visual = null;
        return;
      }
      let vis = null;
      if (tr.kind === 'spike') vis = buildSpikeTrapMesh();
      else if (tr.kind === 'turret') vis = buildDartTurretMesh(tr.dirX, tr.dirZ);
      else if (tr.kind === 'mine') vis = buildMineTrapMesh();
      if (vis) {
        vis.root.position.set(tr.x, 0, tr.z);
        tr.visual = vis;
        this.worldGroup.add(vis.root);
      }
    });
    for (const pl of this.players.values()) {
      const gear = pl.isLocal ? this._extractGear(buildPublicProfile(this.save)) : this._extractGear(pl);
      const vis = buildVoxelHero(pl.colorIdx, gear);
      vis.root.position.set(pl.x, 0, pl.z);
      vis.root.rotation.y = pl.rotY;
      pl.visual = vis;
      this.worldGroup.add(vis.root);
    }
    for (const en of this.enemies.values()) {
      if (en.hp <= 0) continue;
      const vis = buildEnemyMesh(en.type, Boolean(en.isElite));
      vis.root.position.set(en.x, 0, en.z);
      vis.root.rotation.y = en.rotY;
      vis.setHpRatio(en.hp / Math.max(1, en.maxHp));
      en.visual = vis;
      this.worldGroup.add(vis.root);
    }
    for (const drop of this.drops.values()) {
      const vis = buildLootDropMesh(drop);
      vis.root.position.set(drop.x, 0, drop.z);
      drop.visual = vis;
      this.worldGroup.add(vis.root);
    }
  }

  _setDifficulty(diffId, reloadNow = true) {
    if (!DIFFICULTIES[diffId]) return;
    if (this.net.mode === 'client') {
      this.ui.toast('連線模式由房主決定地牢難度', 'warn');
      return;
    }
    this.difficulty = diffId;
    this.save.difficulty = diffId;
    writeLocalSave(this.save);
    const dCfg = getDifficultyConfig(diffId);
    this.ui.syncTitleProfile(this.save);
    if (reloadNow) {
      this._loadFloor(this.floor, Math.floor(10000 + Math.random() * 89999));
      if (this.started) {
        this.ui.toast(`🔥 已切換難度：【${dCfg.label}】（怪血 ${formatNum(dCfg.hpMult)}× · 裝力 ${formatNum(dCfg.lootPowerMult)}×）`, 'warn');
      }
    }
  }

  _initUI() {
    this.ui = new UIManager({
      getSave: () => this.save,
      getFloor: () => this.floor,
      getDifficulty: () => this.difficulty,
      onChangeDifficulty: (diffId) => this._setDifficulty(diffId, true),
      onStartSolo: () => {
        this.started = true;
        sfx.init();
        this._triggerFloorIntroStory(this.floor);
      },
      onUpdateProfile: (name, colorIdx) => {
        this.save.name = (name || '').trim().slice(0, 14) || '方塊勇者';
        this.save.colorIdx = colorIdx;
        writeLocalSave(this.save);
        this._rebuildLocalHeroVisual();
        this.ui.syncTitleProfile(this.save);
      },
      onApplySave: (newSave) => {
        this.save = newSave;
        this.difficulty = DIFFICULTIES[newSave.difficulty] ? newSave.difficulty : 'normal';
        sfx.setMuted(this.save.muted);
        this._rebuildLocalHeroVisual();
        this.ui.syncTitleProfile(this.save);
        const me = this.getLocalPlayer();
        if (me) {
          const st = computePlayerStats(this.save);
          me.stats = st;
          me.maxHp = st.maxHp;
          me.hp = st.maxHp;
          this._syncSquadUI();
        }
      },
      onEquipmentChanged: () => {
        this._rebuildLocalHeroVisual();
        const me = this.getLocalPlayer();
        if (me) {
          const prevRatio = me.hp / Math.max(1, me.maxHp);
          const st = computePlayerStats(this.save);
          me.stats = st;
          me.maxHp = st.maxHp;
          me.hp = Math.min(me.maxHp, Math.max(1, prevRatio * me.maxHp));
          this._syncSquadUI();
          if (this.net.mode === 'client') {
            this.net.sendToHost({ type: 'profile_update', profile: buildPublicProfile(this.save) });
          }
        }
      },
      onToggleMute: () => {
        this.save.muted = !this.save.muted;
        sfx.setMuted(this.save.muted);
        writeLocalSave(this.save);
        this.ui.toast(this.save.muted ? '已靜音' : '音效已開啟');
      },
      onHostRoom: async () => {
        try {
          this.ui.toast('正在建立 P2P 房間...');
          const code = await this.net.hostRoom(buildPublicProfile(this.save));
          this.started = true;
          this.ui.hideTitle();
          const old = this.getLocalPlayer();
          if (old && old.id !== this.net.myPeerId) {
            this.players.delete(old.id);
            old.id = this.net.myPeerId;
            this.players.set(old.id, old);
          }
          this._syncSquadUI();
          this.ui.toast(`房間 #${code} 已開啟！把房號或連結傳給朋友吧`, 'good');
        } catch (err) {
          this.ui.toast(err.message || '開房失敗', 'warn');
        }
      },
      onJoinRoom: async (rawCode) => {
        try {
          this.ui.toast(`正在加入房間 #${rawCode}...`);
          const code = await this.net.joinRoom(rawCode, buildPublicProfile(this.save));
          this.started = true;
          this.ui.hideTitle();
          this.ui.closeAllDialogs();
          this.ui.toast(`已加入房間 #${code}，同步地牢中...`, 'good');
        } catch (err) {
          this.ui.toast(err.message || '加入房間失敗', 'warn');
        }
      },
      onLeaveRoom: () => {
        this.net.disconnect(true);
        for (const [pid, pl] of this.players.entries()) {
          if (!pl.isLocal) {
            this.worldGroup.remove(pl.visual.root);
            this.players.delete(pid);
          }
        }
        const me = this.getLocalPlayer();
        if (me) {
          this.players.delete(me.id);
          me.id = 'local';
          this.players.set('local', me);
        }
        this._loadFloor(this.floor, Math.floor(10000 + Math.random() * 89999));
        this._syncSquadUI();
        this.ui.toast('已離開房間，切換回單人模式');
      },
    });
  }

  _initNetwork() {
    this.net = new CoopNetwork({
      onStatusChange: () => this._syncSquadUI(),
      onPeerConnected: () => this.ui.toast('有新勇者正在連入房間...'),
      onPeerDisconnected: (peerId) => {
        const pl = this.players.get(peerId);
        if (pl) {
          this.worldGroup.remove(pl.visual.root);
          this.players.delete(peerId);
          this.ui.toast(`${pl.name} 離開了地牢`);
          this._syncSquadUI();
        }
      },
      onClientMessage: (peerId, msg) => this._handleClientMsg(peerId, msg),
      onHostMessage: (msg) => this._handleHostMsg(msg),
      onHostDisconnected: () => {
        this.ui.toast('房主已斷線，你的裝備與綠寶石已安全保存！切回單人模式', 'warn');
        for (const [pid, pl] of this.players.entries()) {
          if (!pl.isLocal) {
            this.worldGroup.remove(pl.visual.root);
            this.players.delete(pid);
          }
        }
        const me = this.getLocalPlayer();
        if (me) {
          this.players.delete(me.id);
          me.id = 'local';
          this.players.set('local', me);
        }
        this._loadFloor(this.floor, Math.floor(10000 + Math.random() * 89999));
        this._syncSquadUI();
      },
      onError: (txt) => this.ui.toast(txt, 'warn'),
    });
  }

  _initControls() {
    this.input = new InputController({
      onAttack: () => this._triggerLocalAction('attack'),
      onBow: () => this._triggerLocalAction('bow'),
      onRoll: () => this._triggerLocalAction('roll'),
      onPotion: () => this._triggerLocalAction('potion'),
      onArtifact: (slotIdx) => this._triggerLocalAction('artifact', { slotIdx }),
      onUseItem: () => this._triggerLocalAction('consumable'),
      onCycleItem: () => this._cycleActiveConsumable(),
      onToggleBag: () => {
        if (!this.started) return;
        if (this.ui.el.dlgBag.open) this.ui.el.dlgBag.close();
        else this.ui.openBag();
      },
    });
  }

  _cycleActiveConsumable() {
    if (!this.started) return;
    sfx.click();
    const ids = Object.keys(CONSUMABLES);
    const cur = ids.indexOf(this.save.equipped.activeConsumable);
    const next = ids[(cur + 1) % ids.length];
    this.save.equipped.activeConsumable = next;
    writeLocalSave(this.save);
    this.ui.toast(`切換道具：${CONSUMABLES[next].icon} ${CONSUMABLES[next].name}`);
  }

  _triggerFloorIntroStory(floor) {
    const ch = getStoryForFloor(floor);
    this.ui.toast(`${ch.chapterTitle}`, 'good');
    const seen = this.save.story.seenIntros;
    if (!seen.includes(floor)) {
      seen.push(floor);
      writeLocalSave(this.save);
      this.ui.playStory(ch.intro);
    }
  }

  getLocalPlayer() {
    for (const pl of this.players.values()) {
      if (pl.isLocal) return pl;
    }
    return null;
  }

  _extractGear(profile) {
    return {
      weaponTemplateId: profile.weaponTemplateId || profile.stats?.weaponTemplateId,
      weaponRarity: profile.weaponRarity || profile.stats?.weaponRarity,
      bowTemplateId: profile.bowTemplateId || profile.stats?.bowTemplateId,
      helmetTemplateId: profile.helmetTemplateId || profile.stats?.helmetTemplateId,
      armorTemplateId: profile.armorTemplateId || profile.stats?.armorTemplateId,
      offhandTemplateId: profile.offhandTemplateId || profile.stats?.offhandTemplateId,
    };
  }

  _createPlayerRuntime(id, profile, isLocal, spawnOffset = { x: 0, z: 0 }) {
    const visual = buildVoxelHero(profile.colorIdx, this._extractGear(profile));
    const px = this.dungeon.spawnPos.x + spawnOffset.x;
    const pz = this.dungeon.spawnPos.z + spawnOffset.z;
    visual.root.position.set(px, 0, pz);
    this.worldGroup.add(visual.root);

    return {
      id,
      isLocal,
      name: profile.name || '方塊勇者',
      colorIdx: profile.colorIdx || 0,
      stats: profile.stats,
      artifacts: profile.artifacts || ['totem', 'shockwave', 'frost_nova'],
      x: px,
      z: pz,
      tx: px,
      tz: pz,
      vx: 0,
      vz: 0,
      rotY: 0,
      targetRotY: 0,
      speed: 0,
      hp: profile.stats.maxHp,
      maxHp: profile.stats.maxHp,
      combo: 0,
      attackCd: 0,
      bowCd: 0,
      bowAnimTimer: 0,
      rollCd: 0,
      rollTimer: 0,
      afterimageTick: 0,
      rollDirX: 0,
      rollDirZ: 1,
      swiftTimer: 0,
      hasteTimer: 0,
      cloakTimer: 0,
      elixirTimer: 0,
      guaranteedCrit: false,
      potionCd: 0,
      itemCd: 0,
      artCd: [0, 0, 0],
      swingTimer: 0,
      invulnTimer: 0,
      lavaTick: 0,
      chillTimer: 0,
      dead: false,
      visual,
    };
  }

  _rebuildLocalHeroVisual() {
    const me = this.getLocalPlayer();
    if (!me) return;
    const profile = buildPublicProfile(this.save);
    me.name = this.save.name;
    me.colorIdx = this.save.colorIdx;
    me.artifacts = this.save.equipped.artifacts;
    const pos = { x: me.x, z: me.z, rotY: me.rotY };
    this.worldGroup.remove(me.visual.root);
    disposeObject3D(me.visual.root);
    me.visual = buildVoxelHero(me.colorIdx, this._extractGear(profile));
    me.visual.root.position.set(pos.x, 0, pos.z);
    me.visual.root.rotation.y = pos.rotY;
    this.worldGroup.add(me.visual.root);
    this._syncSquadUI();
  }

  _clearWorldEntities() {
    disposeObject3D(this.worldGroup);
    this.worldGroup.clear();
    this.enemies.clear();
    this.chests.clear();
    this.drops.clear();
    this.switches = [];
    this.traps = [];
    this.secretOpen = false;
    this.gateOpenAnim = 0;
    this.projectiles = [];
    this.vfx = [];
    this.particles = [];
    this.totems = [];
    this.delayedHazards = [];
  }

  _spawnDungeonMechanisms() {
    this.switches = (this.dungeon.switches || []).map((sw) => {
      const visual = buildSwitchMesh();
      visual.root.position.set(sw.x, 0, sw.z);
      this.worldGroup.add(visual.root);
      return { ...sw, activated: false, visual };
    });

    this.traps = (this.dungeon.traps || []).map((tr, idx) => {
      let visual = null;
      if (tr.kind === 'spike') visual = buildSpikeTrapMesh();
      else if (tr.kind === 'turret') visual = buildDartTurretMesh(tr.dirX, tr.dirZ);
      else if (tr.kind === 'mine') visual = buildMineTrapMesh();
      if (visual) {
        visual.root.position.set(tr.x, 0, tr.z);
        this.worldGroup.add(visual.root);
      }
      return {
        ...tr,
        idx,
        visual,
        cooldown: tr.phase || 0,
        armed: false,
        fuse: 0.85,
        exploded: false,
      };
    });
  }

  _getSwitchMask() {
    let mask = 0;
    this.switches.forEach((sw, i) => {
      if (sw.activated) mask |= 1 << i;
    });
    return mask;
  }

  _unlockSecretVault(silent = false) {
    if (this.secretOpen) return;
    this.secretOpen = true;
    (this.dungeon?.gateTiles || []).forEach(({ gx, gy }) => {
      if (this.dungeon.grid[gy]) this.dungeon.grid[gy][gx] = 8;
    });
    if (!silent) {
      sfx.levelUp();
      this.screenShake = Math.max(this.screenShake, 0.36);
      this.ui.toast('✨ 3 座符文機關全數啟動！東北部「黃金祕境」大門已開啟！', 'good');
      if (this.net.mode === 'host') {
        this.net.broadcast({ type: 'event', kind: 'secret_open' });
      }
    }
  }

  _loadFloor(floor, seed) {
    this.floor = floor;
    this.seed = seed;
    this.portalOpen = false;
    this.floorCleared = false;
    this.bossIntroPlayed = false;
    this.runKills = 0;
    this.runEmeralds = 0;

    const existingPlayers = [...this.players.values()];
    this.players.clear();
    this._clearWorldEntities();

    this.dungeon = generateDungeonData(seed, floor);
    this.dungeonVisuals = buildDungeonMesh(this.dungeon);
    this.worldGroup.add(this.dungeonVisuals.group);

    this.scene.background.setHex(this.dungeon.biome.fog);
    this.scene.fog.color.setHex(this.dungeon.biome.fog);
    this.ambientLight.color.setHex(this.dungeon.biome.ambient);
    this.hemiLight.color.setHex(this.dungeon.biome.ambient);
    this.sunLight.color.setHex(this.dungeon.biome.sun);

    this.dungeon.chests.forEach((ch) => {
      const mesh = buildChestMesh();
      mesh.root.position.set(ch.x, 0, ch.z);
      this.worldGroup.add(mesh.root);
      this.chests.set(ch.id, { ...ch, opened: false, visual: mesh });
    });
    this._spawnDungeonMechanisms();

    if (existingPlayers.length === 0) {
      const myId = this.net.mode === 'solo' ? 'local' : this.net.myPeerId;
      const me = this._createPlayerRuntime(myId, buildPublicProfile(this.save), true);
      this.players.set(me.id, me);
    } else {
      existingPlayers.forEach((old, idx) => {
        const angle = (idx / Math.max(1, existingPlayers.length)) * Math.PI * 2;
        const offset = idx === 0 ? { x: 0, z: 0 } : { x: Math.cos(angle) * 1.4, z: Math.sin(angle) * 1.4 };
        const profile = old.isLocal
          ? buildPublicProfile(this.save)
          : {
              name: old.name,
              colorIdx: old.colorIdx,
              ...this._extractGear(old),
              artifacts: old.artifacts,
              stats: old.stats,
            };
        const fresh = this._createPlayerRuntime(old.id, profile, old.isLocal, offset);
        this.players.set(fresh.id, fresh);
      });
    }

    if (this.net.isHost()) {
      this.dungeon.enemySpawns.forEach((sp) => {
        this._spawnEnemy(sp.type, sp.x, sp.z);
      });
    }

    const me = this.getLocalPlayer();
    if (me) this.camTarget.set(me.x, 0, me.z);

    if (this.net.mode === 'host') {
      this.net.broadcast({
        type: 'floor_init',
        floor: this.floor,
        seed: this.seed,
        difficulty: this.difficulty,
        players: this._serializePlayersRoster(),
        swMask: 0,
        secretOpen: false,
      });
    }

    this._syncSquadUI();
    if (this.started && floor > 1) {
      this._triggerFloorIntroStory(floor);
    }
  }

  _spawnEnemy(type, x, z, aggroNow = false, forceElite = null) {
    const cfg = ENEMY_TYPES[type] || ENEMY_TYPES.zombie;
    const isBoss = Boolean(cfg.boss);
    const diff = getDifficultyConfig(this.difficulty);
    const isElite =
      forceElite !== null ? Boolean(forceElite) : !isBoss && !aggroNow && Math.random() < (diff.eliteChance || 0.1);

    // Unified floor progression (F1-F99) + 14-tier difficulty multipliers + elite affixes (armor capped so mobs stay punchy, never spongy)
    const fScale = getFloorScale(this.floor);
    const floorHpMult = isBoss ? fScale.bossHpScale : fScale.hpScale;
    const floorDmgMult = isBoss ? fScale.bossDmgScale : fScale.dmgScale;
    const squadScale = 1 + (this.players.size - 1) * (isBoss ? 0.55 : 0.4);
    const eliteHpMult = isElite ? 2.15 : 1.0;
    const eliteDmgMult = isElite ? 1.32 : 1.0;

    const maxHp = Math.max(20, Math.round(cfg.maxHp * floorHpMult * diff.hpMult * squadScale * eliteHpMult));
    const damage = Math.max(6, Math.round(cfg.damage * floorDmgMult * diff.dmgMult * eliteDmgMult));
    const armorReduction = Math.min(
      0.45,
      (cfg.armorReduction || 0) + (diff.armorBonus || 0) + Math.min(0.08, (this.floor - 1) * 0.015) + (isElite ? 0.06 : 0)
    );
    const speed = cfg.speed * (diff.speedMult || 1.0) * (isElite ? 1.08 : 1.0);

    const eid = `e_${this.nextEntityId++}`;
    const visual = buildEnemyMesh(type, isElite);
    visual.root.position.set(x, 0, z);
    visual.setHpRatio(1);
    this.worldGroup.add(visual.root);

    const baseName = isBoss ? this.dungeon.biome.bossTitle : cfg.name;
    const enemy = {
      id: eid,
      type,
      name: isElite ? `★精英 ${baseName}` : baseName,
      isBoss,
      isElite,
      armorReduction,
      x,
      z,
      tx: x,
      tz: z,
      rotY: 0,
      hp: maxHp,
      maxHp,
      damage,
      speed,
      radius: cfg.radius * (isElite ? 1.12 : 1.0),
      attackCd: 0.45 + Math.random() * 0.55,
      skillCd: 1.1 + Math.random() * 1.1,
      dashTimer: 0,
      dashDirX: 0,
      dashDirZ: 0,
      fireballCd: 2.2,
      summonCd: 8.0,
      chargeCd: 4.8,
      chargeTimer: 0,
      chargeDirX: 0,
      chargeDirZ: 0,
      slamWindup: 0,
      enraged: false,
      flashTimer: 0,
      fuseTimer: 0,
      freezeTimer: 0,
      aggro: aggroNow,
      visual,
    };
    this.enemies.set(eid, enemy);
    return enemy;
  }

  _serializePlayersRoster() {
    return [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      colorIdx: p.colorIdx,
      ...this._extractGear(p),
      artifacts: p.artifacts,
      stats: p.stats,
    }));
  }

  _handleClientMsg(peerId, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello') {
      const safeProfile = this._sanitizeRemoteProfile(msg.profile);
      const hostP = this.getLocalPlayer();
      const offset = {
        x: (hostP ? hostP.x - this.dungeon.spawnPos.x : 0) + (Math.random() - 0.5) * 2.2,
        z: (hostP ? hostP.z - this.dungeon.spawnPos.z : 0) + (Math.random() - 0.5) * 2.2,
      };
      const newcomer = this._createPlayerRuntime(peerId, safeProfile, false, offset);
      this.players.set(peerId, newcomer);
      this._syncSquadUI();
      this.ui.toast(`${newcomer.name} 加入了你的地牢！`, 'good');

      this.net.sendToPeer(peerId, {
        type: 'floor_init',
        floor: this.floor,
        seed: this.seed,
        difficulty: this.difficulty,
        players: this._serializePlayersRoster(),
        portalOpen: this.portalOpen,
        swMask: this._getSwitchMask(),
        secretOpen: this.secretOpen,
      });
      this.net.broadcast({ type: 'player_joined', player: { id: newcomer.id, ...safeProfile } }, peerId);
    } else if (msg.type === 'profile_update') {
      const pl = this.players.get(peerId);
      if (!pl) return;
      const safe = this._sanitizeRemoteProfile(msg.profile);
      pl.stats = safe.stats;
      pl.maxHp = safe.stats.maxHp;
      pl.hp = Math.min(pl.hp, pl.maxHp);
      pl.artifacts = safe.artifacts;
      pl.visual.setGear(this._extractGear(safe));
    } else if (msg.type === 'move') {
      const pl = this.players.get(peerId);
      if (!pl || pl.dead) return;
      if (Math.hypot(msg.x - pl.x, msg.z - pl.z) < 6) {
        pl.x = msg.x;
        pl.z = msg.z;
      }
      pl.rotY = msg.rotY;
      pl.speed = msg.speed;
      pl.rollTimer = msg.rollTimer || 0;
    } else if (msg.type === 'action') {
      const pl = this.players.get(peerId);
      if (!pl || pl.dead) return;
      this._executeAction(pl, msg.action, msg.payload || {});
    }
  }

  _sanitizeRemoteProfile(profile) {
    const st = profile?.stats || {};
    return {
      name: String(profile?.name || '隊友勇者').slice(0, 14),
      colorIdx: Math.abs(Math.floor(Number(profile?.colorIdx) || 1)) % 4,
      weaponTemplateId: profile?.weaponTemplateId || 'iron_sword',
      weaponRarity: profile?.weaponRarity || 'common',
      bowTemplateId: profile?.bowTemplateId || 'short_bow',
      helmetTemplateId: profile?.helmetTemplateId || 'leather_cap',
      armorTemplateId: profile?.armorTemplateId || 'wanderer_tunic',
      offhandTemplateId: profile?.offhandTemplateId || 'oak_buckler',
      artifacts: Array.isArray(profile?.artifacts) ? profile.artifacts.slice(0, 3) : ['totem', 'shockwave', 'frost_nova'],
      stats: {
        meleeDamage: Math.max(10, Math.min(1e16, Number(st.meleeDamage) || 28)),
        bowDamage: Math.max(8, Math.min(1e16, Number(st.bowDamage) || 22)),
        maxHp: Math.max(80, Math.min(1e16, Number(st.maxHp) || 220)),
        damageReduction: Math.max(0, Math.min(0.62, Number(st.damageReduction) || 0.1)),
        moveSpeed: Math.max(4, Math.min(12.0, Number(st.moveSpeed) || 6.35)),
        cdr: Math.max(0, Math.min(0.62, Number(st.cdr) || 0)),
        emeraldBonus: Math.max(0, Math.min(2.0, Number(st.emeraldBonus) || 0)),
        attackSpeed: Math.max(0.6, Math.min(3.6, Number(st.attackSpeed) || 1.0)),
        attackRange: Math.max(1.8, Math.min(5.2, Number(st.attackRange) || 2.55)),
        attackArc: Math.max(1.0, Math.min(6.0, Number(st.attackArc) || 1.5)),
        bowCooldown: Math.max(0.14, Math.min(1.0, Number(st.bowCooldown) || 0.46)),
        bowSpeed: Math.max(16, Math.min(36, Number(st.bowSpeed) || 24)),
        leech: Math.max(0, Math.min(0.35, Number(st.leech) || 0)),
        lifestealHit: Math.max(0, Math.min(0.14, Number(st.lifestealHit) || 0)),
        critChance: Math.max(0, Math.min(0.88, Number(st.critChance) || 0)),
        critMult: Math.max(1.5, Math.min(5.5, Number(st.critMult) || 2.15)),
        lightningMult: Math.max(0, Math.min(2.5, Number(st.lightningMult) || 0)),
        giantSlayer: Math.max(0, Math.min(2.0, Number(st.giantSlayer) || 0)),
        frostBite: Math.max(0, Math.min(1.5, Number(st.frostBite) || 0)),
        executeBonus: Math.max(0, Math.min(2.5, Number(st.executeBonus) || 0)),
        berserkFury: Math.max(0, Math.min(2.5, Number(st.berserkFury) || 0)),
        arrowPierce: Math.max(0, Math.min(6, Math.round(Number(st.arrowPierce) || 0))),
        dodgeChance: Math.max(0, Math.min(0.6, Number(st.dodgeChance) || 0)),
        regenPerSec: Math.max(0, Math.min(0.1, Number(st.regenPerSec) || 0)),
        rollCdr: Math.max(0, Math.min(0.65, Number(st.rollCdr) || 0)),
        potionBarrier: Math.max(0, Math.min(1.5, Number(st.potionBarrier) || 0)),
        multishotChance: Math.max(0, Math.min(0.95, Number(st.multishotChance) || 0)),
        swiftfootBonus: Math.max(0, Math.min(1.0, Number(st.swiftfootBonus) || 0)),
        thornsRatio: Math.max(0, Math.min(2.0, Number(st.thornsRatio) || 0)),
        weaponTemplateId: profile?.weaponTemplateId || 'iron_sword',
        weaponRarity: profile?.weaponRarity || 'common',
        bowTemplateId: profile?.bowTemplateId || 'short_bow',
        helmetTemplateId: profile?.helmetTemplateId || 'leather_cap',
        armorTemplateId: profile?.armorTemplateId || 'wanderer_tunic',
        offhandTemplateId: profile?.offhandTemplateId || 'oak_buckler',
      },
    };
  }

  _handleHostMsg(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'floor_init') {
      this.floor = msg.floor;
      this.seed = msg.seed;
      if (msg.difficulty && DIFFICULTIES[msg.difficulty]) {
        this.difficulty = msg.difficulty;
      }
      this.players.clear();
      this._clearWorldEntities();
      this.dungeon = generateDungeonData(msg.seed, msg.floor);
      this.dungeonVisuals = buildDungeonMesh(this.dungeon);
      this.worldGroup.add(this.dungeonVisuals.group);
      this.scene.background.setHex(this.dungeon.biome.fog);
      this.scene.fog.color.setHex(this.dungeon.biome.fog);
      this.ambientLight.color.setHex(this.dungeon.biome.ambient);
      this.hemiLight.color.setHex(this.dungeon.biome.ambient);
      this.sunLight.color.setHex(this.dungeon.biome.sun);

      this.dungeon.chests.forEach((ch) => {
        const mesh = buildChestMesh();
        mesh.root.position.set(ch.x, 0, ch.z);
        this.worldGroup.add(mesh.root);
        this.chests.set(ch.id, { ...ch, opened: false, visual: mesh });
      });
      this._spawnDungeonMechanisms();

      if (typeof msg.swMask === 'number') {
        this.switches.forEach((sw, i) => {
          if ((msg.swMask >> i) & 1) {
            sw.activated = true;
            sw.visual.setActivated(true);
          }
        });
      }
      if (msg.secretOpen) {
        this._unlockSecretVault(true);
        if (this.dungeonVisuals?.gateGroup) this.dungeonVisuals.gateGroup.position.y = -3.2;
      }

      (msg.players || []).forEach((p, idx) => {
        const isLocal = p.id === this.net.myPeerId;
        const offset = idx === 0 ? { x: 0, z: 0 } : { x: idx * 1.1, z: 0.6 };
        const runtime = this._createPlayerRuntime(p.id, p, isLocal, offset);
        this.players.set(p.id, runtime);
      });

      this.portalOpen = Boolean(msg.portalOpen);
      if (this.portalOpen) {
        this.dungeonVisuals.portalCore.visible = true;
        this.dungeonVisuals.portalLight.intensity = 3.5;
      }
      this._syncSquadUI();
      this._triggerFloorIntroStory(this.floor);
    } else if (msg.type === 'player_joined') {
      const p = msg.player;
      if (!this.players.has(p.id)) {
        const runtime = this._createPlayerRuntime(p.id, p, p.id === this.net.myPeerId);
        this.players.set(p.id, runtime);
        this._syncSquadUI();
      }
    } else if (msg.type === 'snapshot') {
      this._applyHostSnapshot(msg);
    } else if (msg.type === 'event') {
      this._applyHostEvent(msg);
    } else if (msg.type === 'reward') {
      this._grantLocalReward(msg);
    }
  }

  _applyHostSnapshot(snap) {
    const seenPlayers = new Set();
    (snap.players || []).forEach((ps) => {
      seenPlayers.add(ps.id);
      const pl = this.players.get(ps.id);
      if (!pl) return;
      pl.hp = ps.hp;
      pl.maxHp = ps.maxHp;
      pl.dead = ps.dead;
      if (!pl.isLocal) {
        pl.tx = ps.x;
        pl.tz = ps.z;
        pl.rotY = ps.r;
        pl.speed = ps.sp;
        pl.rollTimer = ps.rt;
        pl.swingTimer = Math.max(pl.swingTimer, ps.sw || 0);
        pl.combo = ps.cb || 0;
      }
    });
    for (const [pid, pl] of this.players.entries()) {
      if (!seenPlayers.has(pid) && !pl.isLocal) {
        this.worldGroup.remove(pl.visual.root);
        disposeObject3D(pl.visual.root);
        this.players.delete(pid);
      }
    }

    const seenEnemies = new Set();
    (snap.enemies || []).forEach((es) => {
      seenEnemies.add(es.id);
      let en = this.enemies.get(es.id);
      if (!en) {
        const cfg = ENEMY_TYPES[es.t] || ENEMY_TYPES.zombie;
        const isElite = Boolean(es.el);
        const visual = buildEnemyMesh(es.t, isElite);
        visual.root.position.set(es.x, 0, es.z);
        this.worldGroup.add(visual.root);
        const baseName = cfg.boss ? this.dungeon.biome.bossTitle : cfg.name;
        en = {
          id: es.id,
          type: es.t,
          name: isElite ? `★精英 ${baseName}` : baseName,
          isBoss: Boolean(cfg.boss),
          isElite,
          x: es.x,
          z: es.z,
          tx: es.x,
          tz: es.z,
          rotY: es.r,
          hp: es.hp,
          maxHp: es.mhp,
          flashTimer: 0,
          fuseTimer: es.ft || 0,
          freezeTimer: es.fr || 0,
          visual,
        };
        this.enemies.set(es.id, en);
      } else {
        if (es.hp < en.hp) en.flashTimer = 0.12;
        en.tx = es.x;
        en.tz = es.z;
        en.rotY = es.r;
        en.hp = es.hp;
        en.maxHp = es.mhp;
        en.fuseTimer = es.ft || 0;
        en.freezeTimer = es.fr || 0;
        en.enraged = Boolean(es.enr);
      }
      en.visual.setHpRatio(en.hp / Math.max(1, en.maxHp));
    });

    for (const [eid, en] of this.enemies.entries()) {
      if (!seenEnemies.has(eid)) {
        this.worldGroup.remove(en.visual.root);
        disposeObject3D(en.visual.root);
        this.enemies.delete(eid);
      }
    }

    (snap.chests || []).forEach((cs) => {
      const ch = this.chests.get(cs.id);
      if (ch && cs.o && !ch.opened) {
        ch.opened = true;
        ch.visual.setOpened(true);
      }
    });

    if (typeof snap.swMask === 'number') {
      this.switches.forEach((sw, i) => {
        if (!sw.activated && ((snap.swMask >> i) & 1)) {
          sw.activated = true;
          sw.visual.setActivated(true);
        }
      });
    }
    if (snap.sec && !this.secretOpen) {
      this._unlockSecretVault(false);
    }

    if (snap.portal && !this.portalOpen) {
      this.portalOpen = true;
      this.dungeonVisuals.portalCore.visible = true;
      this.dungeonVisuals.portalLight.intensity = 3.5;
      this.ui.toast('Boss 已被擊敗！傳送門已開啟！', 'good');
    }

    this._syncSquadUI();
  }

  _applyHostEvent(ev) {
    if (ev.kind === 'slash') {
      const fullCircle = ev.combo === 2 && ev.style !== 'whip' && ev.style !== 'gauntlets' && ev.style !== 'spear';
      this._spawnSlashVfx(ev.x, ev.z, ev.rotY, ev.color, ev.range, fullCircle, ev.style || 'sword');
      sfx.swing(ev.combo || 0);
    } else if (ev.kind === 'telegraph') {
      this._spawnTelegraphVfx(ev.x, ev.z, ev.radius || 5.0, ev.duration || 0.55);
    } else if (ev.kind === 'dmg') {
      this._spawnWorldFloat(ev.x, 1.85, ev.z, ev.text, ev.cls);
      this._spawnVoxelBurst(ev.x, 1.0, ev.z, ev.cls === 'crit' ? 0xffd047 : ev.cls === 'frost' ? 0x8eeeff : 0xe8e2d8, ev.cls === 'crit' ? 9 : 5);
      if (ev.cls === 'crit') sfx.hit(true);
      else if (ev.cls === 'hurt') sfx.hurt();
      else sfx.hit(false);
    } else if (ev.kind === 'ring') {
      this._spawnRingVfx(ev.x, ev.z, ev.color || 0x57d4ff, ev.radius || 4.6);
      if (ev.sound === 'explode') {
        sfx.explode();
        this.screenShake = Math.max(this.screenShake, 0.34);
      } else {
        sfx.shockwave();
      }
    } else if (ev.kind === 'totem') {
      this._spawnTotemVfx(ev.x, ev.z);
      sfx.potion();
    } else if (ev.kind === 'arrow') {
      this._spawnVisualArrow(ev.x, ev.z, ev.vx, ev.vz, ev.enemy, Boolean(ev.fireball), Boolean(ev.shuriken), ev.color);
      if (!ev.enemy) sfx.bow();
    } else if (ev.kind === 'switch_on') {
      const sw = this.switches[ev.idx];
      if (sw && !sw.activated) {
        sw.activated = true;
        sw.visual.setActivated(true);
        sfx.loot('rare');
        this._spawnVoxelBurst(sw.x, 1.0, sw.z, 0x7ce6ff, 12);
        const done = this.switches.filter((s) => s.activated).length;
        this.ui.toast(`⚡ 已啟動 ${sw.label}（${done}/${this.switches.length}）`, 'good');
      }
    } else if (ev.kind === 'secret_open') {
      this._unlockSecretVault(false);
    } else if (ev.kind === 'mine_boom') {
      const tr = this.traps[ev.idx];
      if (tr && !tr.exploded) {
        tr.exploded = true;
        if (tr.visual) this.worldGroup.remove(tr.visual.root);
      }
      this._spawnRingVfx(ev.x, ev.z, 0xff5522, 3.4);
      this._spawnVoxelBurst(ev.x, 0.7, ev.z, 0xff9b38, 16);
      sfx.explode();
      this.screenShake = Math.max(this.screenShake, 0.34);
    } else if (ev.kind === 'floor_clear') {
      this.floorCleared = true;
      const ch = getStoryForFloor(this.floor);
      this.ui.playStory(ch.clear, () => {
        this.ui.showResultModal({
          victory: true,
          floor: this.floor,
          kills: this.runKills,
          emeralds: this.runEmeralds,
          isClient: true,
          onContinue: () => {},
        });
      });
    }
  }

  _grantLocalReward(rw) {
    if (rw.emeralds) {
      const bonus = computePlayerStats(this.save).emeraldBonus || 0;
      const total = Math.max(1, Math.round(rw.emeralds * (1 + bonus)));
      this.save.emeralds += total;
      this.runEmeralds += total;
      sfx.emerald();
    }
    if (rw.xp) this._addXp(rw.xp);
    if (rw.kill) {
      this.runKills += 1;
      this.save.totalKills += 1;
    }
    if (rw.consumableId && CONSUMABLES[rw.consumableId]) {
      this.save.consumables[rw.consumableId] = Math.min(99, (this.save.consumables[rw.consumableId] || 0) + 1);
      const def = CONSUMABLES[rw.consumableId];
      sfx.loot('common');
      this.ui.lootNotice(`+${def.icon} ${def.name}`, 'item');
    }
    if (rw.item) {
      if (!meetsLootFilter(rw.item.rarity, this.save.lootFilter)) {
        if (this.save.lootFilterMode === 'salvage') {
          const emGain = computeItemSalvageValue(rw.item);
          this.save.emeralds += emGain;
          this.runEmeralds += emGain;
          sfx.emerald();
          this.ui.lootNotice(`♻️ 拆解 ${rw.item.name} +${formatNum(emGain)}💎`, 'common');
        }
      } else {
        this.save.inventory.push(rw.item);
        if (this.save.inventory.length > 72) {
          const dropIdx = this.save.inventory.findIndex((i) => this.save.equipped[i.slot] !== i.id);
          if (dropIdx >= 0) this.save.inventory.splice(dropIdx, 1);
        }
        const rInfo = RARITIES[rw.item.rarity] || RARITIES.common;
        sfx.loot(rw.item.rarity);
        this.ui.lootNotice(`+${rw.item.name} (${rInfo.label}·${formatNum(rw.item.power)})`, rw.item.rarity);
        if (rw.item.rarity === 'mythic') {
          this.ui.toast(`🔴 稀世神話紅裝入手：${rw.item.name}（力量 ${formatNum(rw.item.power)}）！`, 'warn');
          const me = this.getLocalPlayer();
          if (me) this._spawnWorldFloat(me.x, 2.3, me.z, `🔴 ${rw.item.name}`, 'hurt');
        } else if (rw.item.rarity === 'unique') {
          const me = this.getLocalPlayer();
          if (me) this._spawnWorldFloat(me.x, 2.2, me.z, `★ ${rw.item.name}`, 'crit');
        }
      }
    }
    if (rw.floorCleared) {
      if (this.floor >= this.save.highestFloor) this.save.highestFloor = this.floor + 1;
      if (!this.save.story.clearedChapters.includes(this.floor)) {
        this.save.story.clearedChapters.push(this.floor);
      }
    }
    writeLocalSave(this.save);
  }

  _addXp(amount) {
    this.save.xp += amount;
    let leveled = false;
    while (this.save.xp >= xpNeededForLevel(this.save.level)) {
      this.save.xp -= xpNeededForLevel(this.save.level);
      this.save.level += 1;
      this.save.enchantPoints += 1;
      leveled = true;
    }
    if (leveled) {
      sfx.levelUp();
      const me = this.getLocalPlayer();
      if (me) {
        const st = computePlayerStats(this.save);
        me.stats = st;
        me.maxHp = st.maxHp;
        me.hp = me.maxHp;
        this._spawnWorldFloat(me.x, 2.3, me.z, `LEVEL UP! Lv.${this.save.level}`, 'crit');
        this._spawnVoxelBurst(me.x, 1.2, me.z, 0xffdf6b, 14);
      }
      this.ui.toast(`升級至 Lv.${this.save.level}！獲得 +1 附魔點數`, 'good');
    }
  }

  _triggerLocalAction(action, payload = {}) {
    if (!this.started) return;
    const me = this.getLocalPlayer();
    if (!me || me.dead) return;

    if (action === 'roll') {
      if (me.rollCd > 0 || me.rollTimer > 0) return;
      me.rollCd = Math.max(0.55, 1.55 * (1 - (me.stats.rollCdr || 0)));
      me.rollTimer = 0.28;
      me.afterimageTick = 0;
      me.invulnTimer = 0.36;
      if (me.stats.swiftfootBonus > 0) me.swiftTimer = 2.8;
      me.rollDirX = Math.sin(me.rotY);
      me.rollDirZ = Math.cos(me.rotY);
      sfx.roll();
      if (this.net.mode === 'client') this.net.sendToHost({ type: 'action', action: 'roll' });
      return;
    }

    if (action === 'potion') {
      if (me.potionCd > 0 || me.hp >= me.maxHp) return;
      me.potionCd = 13.5;
      sfx.potion();
      if (this.net.isHost()) this._executeAction(me, 'potion');
      else this.net.sendToHost({ type: 'action', action: 'potion' });
      return;
    }

    if (action === 'consumable') {
      if (me.itemCd > 0) return;
      const cid = this.save.equipped.activeConsumable;
      const qty = this.save.consumables?.[cid] || 0;
      if (qty <= 0) {
        this.ui.toast(`${CONSUMABLES[cid]?.name || '道具'}已用完，可在背包商店補充！`, 'warn');
        return;
      }
      this.save.consumables[cid] = qty - 1;
      writeLocalSave(this.save);
      me.itemCd = 1.4;
      if (this.net.isHost()) {
        this._executeAction(me, 'consumable', { cid, rotY: me.rotY });
      } else {
        this.net.sendToHost({ type: 'action', action: 'consumable', payload: { cid, rotY: me.rotY } });
      }
      return;
    }

    if (action === 'artifact') {
      const idx = payload.slotIdx || 0;
      const artId = me.artifacts[idx];
      const def = ARTIFACTS[artId];
      if (!def || me.artCd[idx] > 0) return;
      const cdrMult = 1 - (me.stats.cdr || 0);
      me.artCd[idx] = Math.max(2.5, def.cooldown * cdrMult);
      if (this.net.isHost()) this._executeAction(me, 'artifact', { artId, rotY: me.rotY });
      else this.net.sendToHost({ type: 'action', action: 'artifact', payload: { artId, rotY: me.rotY } });
      return;
    }

    if (action === 'attack') {
      if (me.attackCd > 0) return;
      const haste = me.hasteTimer > 0 ? 1.45 : 1.0;
      me.attackCd = 0.36 / (me.stats.attackSpeed * haste);
      me.swingTimer = 0.24;
      me.combo = (me.combo + 1) % 3;
      this._autoFaceNearestEnemy(me, me.stats.attackRange + 2.6);
      if (this.net.isHost()) {
        this._executeAction(me, 'attack', { rotY: me.targetRotY, combo: me.combo });
      } else {
        sfx.swing(me.combo);
        this.net.sendToHost({ type: 'action', action: 'attack', payload: { rotY: me.targetRotY, combo: me.combo } });
      }
      return;
    }

    if (action === 'bow') {
      if (me.bowCd > 0) return;
      const haste = me.hasteTimer > 0 ? 1.35 : 1.0;
      me.bowCd = me.stats.bowCooldown / haste;
      me.bowAnimTimer = 0.24;
      this._autoFaceNearestEnemy(me, 14.5);
      if (this.net.isHost()) {
        this._executeAction(me, 'bow', { rotY: me.targetRotY });
      } else {
        sfx.bow();
        this.net.sendToHost({ type: 'action', action: 'bow', payload: { rotY: me.targetRotY } });
      }
    }
  }

  _autoFaceNearestEnemy(player, maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const en of this.enemies.values()) {
      if (en.hp <= 0) continue;
      const d = Math.hypot(en.x - player.x, en.z - player.z);
      if (d < bestDist) {
        bestDist = d;
        best = en;
      }
    }
    if (best) {
      player.targetRotY = Math.atan2(best.x - player.x, best.z - player.z);
      player.rotY = player.targetRotY;
    } else {
      player.targetRotY = player.rotY;
    }
  }

  _executeAction(player, action, payload = {}) {
    if (action === 'potion') {
      const barrierBonus = player.stats.potionBarrier || 0;
      const heal = Math.round(player.maxHp * 0.62 * (1 + barrierBonus));
      player.hp = Math.min(player.maxHp, player.hp + heal);
      if (barrierBonus > 0) {
        player.elixirTimer = Math.max(player.elixirTimer || 0, 4.0);
        this._broadcastAndShowDmg(player.x, player.z, `🛡️+${formatNum(heal)}`, 'heal');
      } else {
        this._broadcastAndShowDmg(player.x, player.z, `+${formatNum(heal)}`, 'heal');
      }
      return;
    }

    if (action === 'consumable') {
      const cid = payload.cid;
      const rotY = payload.rotY ?? player.rotY;
      if (cid === 'steak') {
        const heal = Math.round(player.maxHp * 0.45);
        player.hp = Math.min(player.maxHp, player.hp + heal);
        sfx.potion();
        this._broadcastAndShowDmg(player.x, player.z, `+${heal}🍖`, 'heal');
      } else if (cid === 'iron_elixir') {
        player.elixirTimer = 10;
        sfx.potion();
        this._broadcastAndShowDmg(player.x, player.z, '鋼鐵護體!', 'loot');
      } else if (cid === 'bomb') {
        const bx = player.x + Math.sin(rotY) * 3.0;
        const bz = player.z + Math.cos(rotY) * 3.0;
        const dmg = Math.round(player.stats.meleeDamage * 3.1);
        this._spawnRingVfx(bx, bz, 0xff6b2b, 5.2);
        this._spawnVoxelBurst(bx, 0.8, bz, 0xff9b38, 16);
        sfx.explode();
        this.screenShake = Math.max(this.screenShake, 0.36);
        this.net.broadcast({ type: 'event', kind: 'ring', x: bx, z: bz, color: 0xff6b2b, radius: 5.2, sound: 'explode' });
        for (const en of this.enemies.values()) {
          if (en.hp <= 0) continue;
          const dx = en.x - bx;
          const dz = en.z - bz;
          const dist = Math.hypot(dx, dz);
          if (dist <= 5.2 + en.radius) {
            this._damageEnemy(en, dmg, player, true, dx / (dist || 1), dz / (dist || 1), 1.6);
          }
        }
      } else if (cid === 'scroll_thunder') {
        const dmg = Math.round(player.stats.meleeDamage * 2.5);
        sfx.shockwave();
        let hits = 0;
        for (const en of this.enemies.values()) {
          if (en.hp <= 0) continue;
          if (Math.hypot(en.x - player.x, en.z - player.z) <= 11) {
            this._spawnRingVfx(en.x, en.z, 0x80e8ff, 2.4);
            this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0x80e8ff, radius: 2.4 });
            this._damageEnemy(en, dmg, player, true, 0, 0, 0.8);
            hits++;
            if (hits >= 5) break;
          }
        }
        if (hits === 0) this._broadcastAndShowDmg(player.x, player.z, '雷光閃耀!', 'loot');
      }
      return;
    }

    if (action === 'artifact') {
      const artId = payload.artId;
      const rotY = payload.rotY ?? player.rotY;
      if (artId === 'totem') {
        this.totems.push({ x: player.x, z: player.z, life: 4.2, tick: 0 });
        this._spawnTotemVfx(player.x, player.z);
        sfx.potion();
        this.net.broadcast({ type: 'event', kind: 'totem', x: player.x, z: player.z });
      } else if (artId === 'shockwave') {
        const radius = 4.8;
        const dmg = Math.round(player.stats.meleeDamage * 2.2);
        this._spawnRingVfx(player.x, player.z, 0x57d4ff, radius);
        sfx.shockwave();
        this.net.broadcast({ type: 'event', kind: 'ring', x: player.x, z: player.z, color: 0x57d4ff, radius });
        for (const en of this.enemies.values()) {
          if (en.hp <= 0) continue;
          const dx = en.x - player.x;
          const dz = en.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= radius + en.radius) {
            this._damageEnemy(en, dmg, player, true, dx / (dist || 1), dz / (dist || 1), 1.5);
          }
        }
      } else if (artId === 'haste_mushroom') {
        player.hasteTimer = 6.0;
        sfx.potion();
        this._broadcastAndShowDmg(player.x, player.z, '狂暴加速!', 'crit');
      } else if (artId === 'frost_nova') {
        const radius = 5.4;
        const dmg = Math.round(player.stats.meleeDamage * 1.45);
        this._spawnRingVfx(player.x, player.z, 0x8eeeff, radius);
        this._spawnVoxelBurst(player.x, 0.8, player.z, 0xa8f2ff, 14);
        sfx.shockwave();
        this.net.broadcast({ type: 'event', kind: 'ring', x: player.x, z: player.z, color: 0x8eeeff, radius });
        for (const en of this.enemies.values()) {
          if (en.hp <= 0) continue;
          if (Math.hypot(en.x - player.x, en.z - player.z) <= radius + en.radius) {
            en.freezeTimer = en.isBoss ? 1.5 : 2.8;
            this._damageEnemy(en, dmg, player, false, 0, 0, 0.3, 'frost');
          }
        }
      } else if (artId === 'meteor_orb') {
        const tx = player.x + Math.sin(rotY) * 4.5;
        const tz = player.z + Math.cos(rotY) * 4.5;
        const dmg = Math.round(player.stats.meleeDamage * 3.0);
        this._spawnRingVfx(tx, tz, 0xff5921, 5.0);
        this._spawnVoxelBurst(tx, 1.4, tz, 0xff9e38, 18);
        sfx.explode();
        this.screenShake = Math.max(this.screenShake, 0.35);
        this.net.broadcast({ type: 'event', kind: 'ring', x: tx, z: tz, color: 0xff5921, radius: 5.0, sound: 'explode' });
        for (const en of this.enemies.values()) {
          if (en.hp <= 0) continue;
          const dx = en.x - tx;
          const dz = en.z - tz;
          const dist = Math.hypot(dx, dz);
          if (dist <= 5.0 + en.radius) {
            this._damageEnemy(en, dmg, player, true, dx / (dist || 1), dz / (dist || 1), 1.4);
          }
        }
      } else if (artId === 'shadow_cloak') {
        player.cloakTimer = 3.5;
        player.invulnTimer = Math.max(player.invulnTimer, 2.0);
        player.guaranteedCrit = true;
        sfx.roll();
        this._broadcastAndShowDmg(player.x, player.z, '暗影潛行!', 'loot');
      }
      return;
    }

    if (action === 'attack') {
      const rotY = payload.rotY ?? player.rotY;
      const combo = payload.combo ?? 0;
      player.rotY = rotY;
      player.swingTimer = 0.24;
      player.combo = combo;

      const wTmpl = getTemplate('weapon', player.stats.weaponTemplateId);
      const wStyle = wTmpl.style || 'sword';
      const isFinisher = combo === 2;
      const elixirMult = player.elixirTimer > 0 ? 1.25 : 1.0;

      // Shuriken throws 1 -> 2 -> 3 piercing spinning ninja stars!
      if (wStyle === 'shuriken') {
        const spd = wTmpl.projectileSpeed || 25;
        const spreads = combo === 2 ? [-0.22, 0, 0.22] : combo === 1 ? [-0.1, 0.1] : [0];
        const starColor = wTmpl.glow || wTmpl.color || 0xd8e2ec;
        sfx.swing(combo);
        spreads.forEach((off) => {
          const ang = rotY + off;
          const vx = Math.sin(ang) * spd;
          const vz = Math.cos(ang) * spd;
          const sx = player.x + Math.sin(ang) * 0.65;
          const sz = player.z + Math.cos(ang) * 0.65;
          this._spawnProjectile({
            x: sx,
            z: sz,
            vx,
            vz,
            damage: Math.round(player.stats.meleeDamage * elixirMult * (combo === 2 ? 1.05 : 1.0)),
            ownerId: player.id,
            isEnemy: false,
            isShuriken: true,
            color: starColor,
            pierce: combo === 2 ? 3 : 2,
            hitIds: new Set(),
            life: 0.65,
          });
          this.net.broadcast({ type: 'event', kind: 'arrow', x: sx, z: sz, vx, vz, enemy: false, shuriken: true, color: starColor });
        });
        return;
      }

      const slashColor =
        wStyle === 'dualswords' && combo === 1
          ? wTmpl.offGlow || wTmpl.offColor || wTmpl.color
          : isFinisher
            ? 0xffcb57
            : wTmpl.glow || wTmpl.color;
      const vfxRange = player.stats.attackRange + (isFinisher && wStyle !== 'whip' && wStyle !== 'spear' ? 0.45 : isFinisher && wStyle === 'spear' ? 0.5 : 0);

      if (wStyle === 'gauntlets') {
        moveWithSlide(this.dungeon, player, Math.sin(rotY) * 0.26, Math.cos(rotY) * 0.26, 0.42);
      } else if (wStyle === 'spear' && isFinisher) {
        // Spear 3rd hit breaker lunge!
        moveWithSlide(this.dungeon, player, Math.sin(rotY) * 0.55, Math.cos(rotY) * 0.55, 0.42);
      }

      const fullCircle = isFinisher && wStyle !== 'whip' && wStyle !== 'gauntlets' && wStyle !== 'spear';
      this._spawnSlashVfx(player.x, player.z, rotY, slashColor, vfxRange, fullCircle, wStyle);
      if (wStyle === 'dualswords' && isFinisher) {
        this._spawnSlashVfx(player.x, player.z, rotY + 0.3, wTmpl.offGlow || wTmpl.offColor || 0x70e4ff, vfxRange * 0.82, true, wStyle);
      }
      sfx.swing(combo);
      this.net.broadcast({
        type: 'event',
        kind: 'slash',
        x: player.x,
        z: player.z,
        rotY,
        color: slashColor,
        range: vfxRange,
        combo,
        style: wStyle,
      });

      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);
      const comboMult = isFinisher ? (wStyle === 'greataxe' || wStyle === 'claymore' || wStyle === 'spear' ? 1.62 : 1.48) : 1.0;
      const heavyKb = wStyle === 'greataxe' || wStyle === 'claymore' ? 1.15 : wStyle === 'spear' ? 0.85 : wStyle === 'whip' ? 0.65 : 0.45;

      for (const en of this.enemies.values()) {
        if (en.hp <= 0) continue;
        const dx = en.x - player.x;
        const dz = en.z - player.z;
        const dist = Math.hypot(dx, dz);
        const reach = player.stats.attackRange + en.radius + (fullCircle ? 0.75 : wStyle === 'spear' && isFinisher ? 0.65 : 0.38);
        if (dist > reach) continue;

        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        const dot = fwdX * nx + fwdZ * nz;
        const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
        const linearHit = (wStyle === 'whip' || wStyle === 'spear') && dot > 0.78 && Math.abs(fwdX * dz - fwdZ * dx) <= 1.2 + en.radius;

        if (fullCircle || linearHit || angle <= player.stats.attackArc * 0.74 || dist < 1.3) {
          const isCrit = player.guaranteedCrit || Math.random() < player.stats.critChance;
          if (player.guaranteedCrit) player.guaranteedCrit = false;
          const critMult = player.stats.critMult || 2.15;
          const dmg = Math.round(player.stats.meleeDamage * comboMult * elixirMult * (isCrit ? critMult : 1.0));
          this._damageEnemy(en, dmg, player, isCrit, nx, nz, isFinisher ? heavyKb * 1.4 : heavyKb);

          if (player.stats.lightningMult > 0 && Math.random() < 0.3) {
            this._triggerLightningChain(en, Math.round(player.stats.meleeDamage * player.stats.lightningMult), player);
          }
        }
      }
      return;
    }

    if (action === 'bow') {
      const rotY = payload.rotY ?? player.rotY;
      player.rotY = rotY;
      player.bowAnimTimer = 0.24;
      const multishot = Math.random() < player.stats.multishotChance;
      const angles = multishot ? [rotY - 0.17, rotY, rotY + 0.17] : [rotY];
      const arrowPierce = 1 + (player.stats.arrowPierce || 0);

      sfx.bow();
      angles.forEach((ang) => {
        const vx = Math.sin(ang) * player.stats.bowSpeed;
        const vz = Math.cos(ang) * player.stats.bowSpeed;
        const sx = player.x + Math.sin(ang) * 0.65;
        const sz = player.z + Math.cos(ang) * 0.65;
        this._spawnProjectile({
          x: sx,
          z: sz,
          vx,
          vz,
          damage: Math.round(player.stats.bowDamage * (player.elixirTimer > 0 ? 1.25 : 1.0)),
          ownerId: player.id,
          isEnemy: false,
          pierce: arrowPierce,
          hitIds: new Set(),
          life: 1.15,
        });
        this.net.broadcast({ type: 'event', kind: 'arrow', x: sx, z: sz, vx, vz, enemy: false });
      });
    }
  }

  _triggerLightningChain(sourceEnemy, dmg, ownerPlayer) {
    this._spawnRingVfx(sourceEnemy.x, sourceEnemy.z, 0x70e5ff, 3.4);
    let jumps = 0;
    for (const other of this.enemies.values()) {
      if (other.id === sourceEnemy.id || other.hp <= 0) continue;
      if (Math.hypot(other.x - sourceEnemy.x, other.z - sourceEnemy.z) <= 4.6) {
        this._damageEnemy(other, dmg, ownerPlayer, false, 0, 0, 0.2);
        jumps++;
        if (jumps >= 2) break;
      }
    }
  }

  _damageEnemy(enemy, dmg, attacker, isCrit, dirX, dirZ, knockback, clsOverride = '') {
    if (enemy.hp <= 0) return;
    const cfg = ENEMY_TYPES[enemy.type] || ENEMY_TYPES.zombie;

    // Apply attacker offensive enchantment multipliers (Giant Slayer, Execute, Berserk Fury, Frost Bite)
    let boostedDmg = dmg;
    let frostProc = false;
    if (attacker?.stats) {
      const st = attacker.stats;
      if (st.giantSlayer > 0 && (enemy.isBoss || enemy.isElite)) {
        boostedDmg *= 1 + st.giantSlayer;
      }
      if (st.executeBonus > 0 && enemy.hp / Math.max(1, enemy.maxHp) <= 0.35) {
        boostedDmg *= 1 + st.executeBonus;
      }
      if (st.berserkFury > 0 && attacker.maxHp > 0) {
        const missingRatio = Math.max(0, Math.min(1, 1 - attacker.hp / attacker.maxHp));
        boostedDmg *= 1 + st.berserkFury * missingRatio;
      }
      if (st.frostBite > 0) {
        boostedDmg *= 1 + st.frostBite;
        enemy.chillTimer = Math.max(enemy.chillTimer || 0, enemy.isBoss ? 1.4 : 2.5);
        frostProc = true;
      }
      if (st.lifestealHit > 0 && !attacker.dead && attacker.hp < attacker.maxHp) {
        const hitHeal = Math.max(1, Math.round(attacker.maxHp * st.lifestealHit));
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + hitHeal);
      }
    }

    const armorRed = enemy.armorReduction ?? cfg.armorReduction ?? 0;
    const mitigated = armorRed > 0 ? Math.max(2, Math.round(boostedDmg * (1 - armorRed))) : Math.round(boostedDmg);
    enemy.hp -= mitigated;
    enemy.aggro = true;
    enemy.flashTimer = 0.13;

    const kbMult = (cfg.knockbackResist ?? 1.0) * (enemy.isElite ? 0.5 : 1.0);
    if (!enemy.isBoss && knockback > 0 && kbMult > 0) {
      moveWithSlide(this.dungeon, enemy, dirX * knockback * kbMult, dirZ * knockback * kbMult, enemy.radius);
    }

    const cls = clsOverride || (isCrit ? 'crit' : frostProc ? 'frost' : '');
    const dmgTxt = formatNum(mitigated);
    const label = cfg.armorReduction ? `🛡️${dmgTxt}${isCrit ? '!' : ''}` : isCrit ? `${dmgTxt}!` : `${dmgTxt}`;
    this._broadcastAndShowDmg(enemy.x, enemy.z, label, cls);
    this._spawnVoxelBurst(enemy.x, 1.05, enemy.z, isCrit ? 0xffd047 : cls === 'frost' ? 0x99f0ff : 0xe3dcd0, isCrit ? 7 : 4);

    if (attacker?.isLocal) {
      sfx.hit(isCrit);
      if (isCrit) {
        this.screenShake = Math.max(this.screenShake, 0.16);
        this.hitStopTimer = 0.032;
      }
    }

    if (enemy.hp <= 0) {
      this._onEnemyKilled(enemy, attacker);
    } else {
      enemy.visual.setHpRatio(enemy.hp / enemy.maxHp);
    }
  }

  _pickDropSlot() {
    if (Math.random() < 0.44) return 'weapon';
    return EQUIP_SLOTS[Math.floor(Math.random() * EQUIP_SLOTS.length)];
  }

  _onEnemyKilled(enemy, killer) {
    this._spawnVoxelBurst(enemy.x, 1.0, enemy.z, enemy.isBoss ? 0xff5929 : enemy.isElite ? 0xffd24c : 0x69b865, enemy.isBoss ? 18 : enemy.isElite ? 12 : 7);
    this.worldGroup.remove(enemy.visual.root);
    disposeObject3D(enemy.visual.root);
    this.enemies.delete(enemy.id);

    const cfg = ENEMY_TYPES[enemy.type] || ENEMY_TYPES.zombie;
    const diff = getDifficultyConfig(this.difficulty);
    const floorRewardMult = Math.pow(1.22, Math.max(0, this.floor - 1));
    const eliteBonus = enemy.isElite ? 2.2 : 1.0;

    if (killer && killer.stats.leech > 0 && !killer.dead) {
      const heal = Math.round(killer.maxHp * killer.stats.leech);
      killer.hp = Math.min(killer.maxHp, killer.hp + heal);
      this._broadcastAndShowDmg(killer.x, killer.z, `+${formatNum(heal)}`, 'heal');
    }

    const xpGain = Math.max(5, Math.round(cfg.xp * floorRewardMult * Math.min(5000, diff.rewardMult || 1) * eliteBonus));
    this._grantLocalReward({ xp: xpGain, kill: true });
    this.net.broadcast({ type: 'reward', xp: xpGain, kill: true });

    const rawEm = cfg.emeralds[0] + Math.floor(Math.random() * (cfg.emeralds[1] - cfg.emeralds[0] + 1));
    const emAmount = Math.max(2, Math.round(rawEm * floorRewardMult * (diff.rewardMult || 1) * eliteBonus));
    this._spawnDrop({ kind: 'emerald', amount: emAmount, x: enemy.x, z: enemy.z });

    if (Math.random() < (enemy.isBoss ? 1.0 : enemy.isElite ? 0.35 : 0.14)) {
      const consIds = Object.keys(CONSUMABLES);
      const cid = consIds[Math.floor(Math.random() * consIds.length)];
      this._spawnDrop({ kind: 'consumable', consumableId: cid, x: enemy.x - 0.65, z: enemy.z + 0.65 });
    }

    const dropChance = enemy.isBoss ? 1.0 : enemy.isElite ? 0.68 : 0.22;
    if (Math.random() < dropChance) {
      const slot = this._pickDropSlot();
      let forced = null;
      const tierIdx = diff.tierIndex || 0;
      if (enemy.isBoss) {
        // Bosses: 5% on Normal F1 up to max 24% on Hell 10 F5!
        const mythicChance = Math.min(0.24, 0.04 + Math.min(0.08, (this.floor - 1) * 0.015) + tierIdx * 0.009);
        const r = Math.random();
        forced = r < mythicChance ? 'mythic' : r < mythicChance + 0.58 ? 'unique' : 'rare';
      } else if (enemy.isElite) {
        // Elites: ~1.2% on Normal up to max 6.5% on Hell 10!
        const eliteMythic = Math.min(0.065, 0.008 + Math.min(0.015, (this.floor - 1) * 0.003) + tierIdx * 0.0032);
        const r = Math.random();
        forced = r < eliteMythic ? 'mythic' : r < eliteMythic + 0.32 ? 'unique' : 'rare';
      }
      const item = generateItem(slot, this.floor, forced, this.difficulty);
      this._spawnDrop({
        kind: 'item',
        item,
        x: enemy.x + (Math.random() - 0.5) * 1.1,
        z: enemy.z + (Math.random() - 0.5) * 1.1,
      });
      if (item.rarity === 'mythic') {
        this.ui.toast(`🔴 稀世神話紅裝現世：【${diff.shortLabel}】光柱升起！！`, 'warn');
        sfx.loot('mythic');
      }

      if (enemy.isBoss) {
        const wMythicChance = Math.min(0.18, 0.03 + Math.min(0.05, (this.floor - 1) * 0.01) + tierIdx * 0.007);
        const wr = Math.random();
        const wForced = wr < wMythicChance ? 'mythic' : wr < wMythicChance + 0.5 ? 'unique' : 'rare';
        const bonusItem = generateItem('weapon', this.floor, wForced, this.difficulty);
        this._spawnDrop({ kind: 'item', item: bonusItem, x: enemy.x + 1.0, z: enemy.z - 0.8 });
        if (bonusItem.rarity === 'mythic') {
          this.ui.toast(`🔴 Boss 掉出稀世【${diff.shortLabel}】神話紅裝武器！！`, 'warn');
          sfx.loot('mythic');
        }
      }
    }

    if (enemy.isBoss) {
      this.portalOpen = true;
      this.dungeonVisuals.portalCore.visible = true;
      this.dungeonVisuals.portalLight.intensity = 3.8;
      sfx.levelUp();
      this.ui.toast(`${enemy.name} 倒下了！撿完神裝踏入翡翠傳送門！`, 'good');
    }
  }

  _spawnDrop(dropData) {
    const id = `d_${this.nextEntityId++}`;
    const visual = buildLootDropMesh(dropData);
    visual.root.position.set(dropData.x, 0, dropData.z);
    this.worldGroup.add(visual.root);
    this.drops.set(id, { id, ...dropData, age: 0, visual });
  }

  _spawnProjectile(proj) {
    const color = proj.color || (proj.isEnemy ? 0xff9e80 : 0xfff0b8);
    const mesh = buildProjectileMesh(color, proj.isEnemy, Boolean(proj.isFireball), Boolean(proj.isShuriken));
    mesh.position.set(proj.x, 0.95, proj.z);
    mesh.rotation.y = Math.atan2(proj.vx, proj.vz);
    this.worldGroup.add(mesh);
    this.projectiles.push({ ...proj, mesh });
  }

  _spawnVisualArrow(x, z, vx, vz, isEnemy, isFireball = false, isShuriken = false, colorOverride = null) {
    const color = colorOverride || (isEnemy ? 0xff9e80 : 0xfff0b8);
    const mesh = buildProjectileMesh(color, isEnemy, isFireball, isShuriken);
    mesh.position.set(x, 0.95, z);
    mesh.rotation.y = Math.atan2(vx, vz);
    this.worldGroup.add(mesh);
    this.projectiles.push({ x, z, vx, vz, isEnemy, visualOnly: true, life: isShuriken ? 0.65 : 0.9, mesh });
  }

  _spawnSlashVfx(x, z, rotY, color, range, fullCircle = false, style = 'sword') {
    if (this.vfx.length >= 48) {
      const oldest = this.vfx.shift();
      this.worldGroup.remove(oldest.mesh);
      disposeObject3D(oldest.mesh);
    }
    const mesh = buildSlashArcMesh(color, range, fullCircle, style);
    if (style === 'whip' || style === 'spear') {
      mesh.position.set(x, 0, z);
      mesh.rotation.y = rotY;
    } else {
      mesh.position.set(x, 0.88, z);
      mesh.rotation.z = -rotY + Math.PI / 2;
    }
    this.worldGroup.add(mesh);
    this.vfx.push({ mesh, age: 0, maxAge: fullCircle ? 0.24 : style === 'whip' || style === 'spear' ? 0.2 : 0.18, type: 'slash' });
  }

  _spawnTelegraphVfx(x, z, radius, duration = 0.55) {
    const group = buildTelegraphRingMesh(radius);
    group.position.set(x, 0, z);
    this.worldGroup.add(group);
    this.vfx.push({ mesh: group, age: 0, maxAge: duration, type: 'telegraph' });
  }

  _spawnRingVfx(x, z, color, maxRadius) {
    if (this.vfx.length >= 48) {
      const oldest = this.vfx.shift();
      this.worldGroup.remove(oldest.mesh);
      disposeObject3D(oldest.mesh);
    }
    const mesh = new THREE.Mesh(
      SHARED_RING_GEO,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.15, z);
    this.worldGroup.add(mesh);
    this.vfx.push({ mesh, age: 0, maxAge: 0.34, maxScale: maxRadius * 1.25, type: 'ring' });
  }

  _spawnTotemVfx(x, z) {
    const group = new THREE.Group();
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 1.15, 0.32),
      new THREE.MeshLambertMaterial({ color: 0x38d67a, emissive: 0x1a7a44, emissiveIntensity: 0.6 })
    );
    pillar.position.y = 0.58;
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 3.65, 24),
      new THREE.MeshBasicMaterial({ color: 0x52ff9b, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.08;
    group.add(pillar, aura);
    group.position.set(x, 0, z);
    this.worldGroup.add(group);
    this.vfx.push({ mesh: group, age: 0, maxAge: 4.2, type: 'totem' });
  }

  _spawnVoxelBurst(x, y, z, colorHex, count = 6) {
    const mat = getSharedParticleMat(colorHex);
    const maxAllowed = Math.min(count, 14);
    for (let i = 0; i < maxAllowed; i++) {
      if (this.particles.length >= 88) {
        const old = this.particles.shift();
        this.worldGroup.remove(old.mesh);
      }
      const m = new THREE.Mesh(SHARED_PARTICLE_GEO, mat);
      m.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 4.5;
      this.worldGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 3.2 + Math.random() * 3.8,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.36 + Math.random() * 0.2,
      });
    }
  }

  _spawnAfterimage(x, z, rotY) {
    const ghost = buildAfterimageMesh(0x88f0ff);
    ghost.position.set(x, 0.85, z);
    ghost.rotation.y = rotY;
    this.worldGroup.add(ghost);
    this.vfx.push({ mesh: ghost, age: 0, maxAge: 0.22, type: 'ghost' });
  }

  _broadcastAndShowDmg(x, z, text, cls = '') {
    this._spawnWorldFloat(x, 1.85, z, text, cls);
    if (this.net.mode === 'host') {
      this.net.broadcast({ type: 'event', kind: 'dmg', x, z, text, cls });
    }
  }

  _spawnWorldFloat(x, y, z, text, cls = '') {
    const vec = new THREE.Vector3(x, y, z).project(this.camera);
    if (vec.z > 1) return;
    const sx = (vec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-vec.y * 0.5 + 0.5) * window.innerHeight;
    this.ui.spawnFloatingText(sx, sy, text, cls);
  }

  _damagePlayer(player, rawDmg, sourceEnemy = null) {
    if (player.dead || player.invulnTimer > 0) return;
    if ((player.stats.dodgeChance || 0) > 0 && Math.random() < player.stats.dodgeChance) {
      player.invulnTimer = 0.28;
      this._broadcastAndShowDmg(player.x, player.z, '👻 閃避!', 'loot');
      if (player.isLocal) sfx.roll();
      return;
    }
    const elixirRed = player.elixirTimer > 0 ? 0.4 : 0;
    const totalRed = Math.min(0.84, (player.stats.damageReduction || 0) + elixirRed);
    const finalDmg = Math.max(2, Math.round(rawDmg * (1 - totalRed)));
    player.hp = Math.max(0, player.hp - finalDmg);
    player.invulnTimer = 0.38;

    this._broadcastAndShowDmg(player.x, player.z, `-${formatNum(finalDmg)}`, 'hurt');
    if (player.isLocal) {
      sfx.hurt();
      this.screenShake = Math.max(this.screenShake, 0.24);
    }

    if (sourceEnemy && player.stats.thornsRatio > 0 && sourceEnemy.hp > 0) {
      const reflect = Math.max(4, Math.round(rawDmg * player.stats.thornsRatio));
      this._damageEnemy(sourceEnemy, reflect, player, false, 0, 0, 0.15);
    }

    if (player.hp <= 0) {
      player.dead = true;
      if (player.isLocal && this.net.isHost()) {
        writeLocalSave(this.save);
        this.ui.showResultModal({
          victory: false,
          floor: this.floor,
          kills: this.runKills,
          emeralds: this.runEmeralds,
          isClient: false,
          onContinue: () => this._loadFloor(this.floor, Math.floor(10000 + Math.random() * 89999)),
        });
      }
    }
  }

  _syncSquadUI() {
    const list = [...this.players.values()].map((p) => ({
      name: p.name,
      colorIdx: p.colorIdx,
      hp: p.hp,
    }));
    this.ui.updateCoopStatus(this.net.mode, this.net.roomCode, list);
  }

  _updateLocalPlayer(dt) {
    const me = this.getLocalPlayer();
    if (!me) return;

    me.attackCd = Math.max(0, me.attackCd - dt);
    me.bowCd = Math.max(0, me.bowCd - dt);
    me.bowAnimTimer = Math.max(0, me.bowAnimTimer - dt);
    me.rollCd = Math.max(0, me.rollCd - dt);
    me.potionCd = Math.max(0, me.potionCd - dt);
    me.itemCd = Math.max(0, me.itemCd - dt);
    me.artCd[0] = Math.max(0, me.artCd[0] - dt);
    me.artCd[1] = Math.max(0, me.artCd[1] - dt);
    me.artCd[2] = Math.max(0, me.artCd[2] - dt);
    me.swingTimer = Math.max(0, me.swingTimer - dt);
    me.invulnTimer = Math.max(0, me.invulnTimer - dt);
    me.swiftTimer = Math.max(0, me.swiftTimer - dt);
    me.hasteTimer = Math.max(0, me.hasteTimer - dt);
    me.cloakTimer = Math.max(0, me.cloakTimer - dt);
    me.elixirTimer = Math.max(0, me.elixirTimer - dt);
    me.chillTimer = Math.max(0, (me.chillTimer || 0) - dt);

    if (!this.started || me.dead) {
      me.visual.animate(this.elapsed, 0, 0, 0, 0, 0, false);
      return;
    }

    if (this.input.attackHeld && me.attackCd <= 0) this._triggerLocalAction('attack');
    else if (this.input.bowHeld && me.bowCd <= 0) this._triggerLocalAction('bow');

    if (me.rollTimer > 0) {
      me.rollTimer = Math.max(0, me.rollTimer - dt);
      me.afterimageTick -= dt;
      if (me.afterimageTick <= 0) {
        me.afterimageTick = 0.06;
        this._spawnAfterimage(me.x, me.z, me.rotY);
      }
      const rollSpeed = 15.0;
      moveWithSlide(this.dungeon, me, me.rollDirX * rollSpeed * dt, me.rollDirZ * rollSpeed * dt, 0.42);
      me.speed = rollSpeed;
    } else {
      const move = this.input.getWorldMoveVector();
      let maxSpd = me.stats.moveSpeed;
      if (me.swiftTimer > 0) maxSpd *= 1 + me.stats.swiftfootBonus;
      if (me.hasteTimer > 0) maxSpd *= 1.32;
      if (me.cloakTimer > 0) maxSpd *= 1.38;
      if (me.chillTimer > 0) maxSpd *= 0.65;
      if (getTerrainAt(this.dungeon, me.x, me.z) === 6) {
        maxSpd *= 0.56; // Bog / mud slow zone
      }

      // Smooth velocity inertia for fluid movement
      const targetVx = move.mag > 0 ? move.x * maxSpd * move.mag : 0;
      const targetVz = move.mag > 0 ? move.z * maxSpd * move.mag : 0;
      const accel = move.mag > 0 ? 18 : 22;
      me.vx += (targetVx - me.vx) * Math.min(1, dt * accel);
      me.vz += (targetVz - me.vz) * Math.min(1, dt * accel);

      const curSpeed = Math.hypot(me.vx, me.vz);
      if (curSpeed > 0.05) {
        moveWithSlide(this.dungeon, me, me.vx * dt, me.vz * dt, 0.42);
        if (me.swingTimer <= 0 && me.bowAnimTimer <= 0) {
          me.targetRotY = Math.atan2(me.vx, me.vz);
        }
      }
      me.rotY = lerpAngle(me.rotY, me.targetRotY, dt * 18);
      me.speed = curSpeed;
    }

    me.visual.root.position.set(me.x, 0, me.z);
    me.visual.root.rotation.y = me.rotY;
    const rollProg = me.rollTimer > 0 ? 1 - me.rollTimer / 0.28 : 0;
    const swingProg = me.swingTimer > 0 ? 1 - me.swingTimer / 0.24 : 0;
    const bowProg = me.bowAnimTimer > 0 ? 1 - me.bowAnimTimer / 0.24 : 0;
    me.visual.animate(this.elapsed, me.speed, swingProg, me.combo, rollProg, bowProg, me.cloakTimer > 0);
  }

  _updateRemotePlayers(dt) {
    for (const pl of this.players.values()) {
      if (pl.isLocal) continue;
      if (this.net.mode === 'client') {
        pl.x += (pl.tx - pl.x) * Math.min(1, dt * 15);
        pl.z += (pl.tz - pl.z) * Math.min(1, dt * 15);
      }
      pl.swingTimer = Math.max(0, pl.swingTimer - dt);
      pl.invulnTimer = Math.max(0, pl.invulnTimer - dt);
      pl.hasteTimer = Math.max(0, pl.hasteTimer - dt);
      pl.elixirTimer = Math.max(0, pl.elixirTimer - dt);
      pl.visual.root.position.set(pl.x, 0, pl.z);
      pl.visual.root.rotation.y = pl.rotY;
      const rollProg = pl.rollTimer > 0 ? 1 - pl.rollTimer / 0.28 : 0;
      const swingProg = pl.swingTimer > 0 ? 1 - pl.swingTimer / 0.24 : 0;
      pl.visual.animate(this.elapsed, pl.speed || 0, swingProg, pl.combo || 0, rollProg, 0, false);
    }
  }

  _updateMechanismsVisuals(dt) {
    // Animate rune switch crystals
    this.switches.forEach((sw, idx) => {
      if (!sw.visual?.crystal) return;
      sw.visual.crystal.rotation.y = this.elapsed * (sw.activated ? 3.4 : 1.8) + idx;
      sw.visual.crystal.position.y = (sw.activated ? 1.08 : 0.92) + Math.sin(this.elapsed * 3.5 + idx) * 0.1;
    });

    // Lower sealed Secret Vault gate smoothly once all 3 switches are activated
    if (this.secretOpen && this.dungeonVisuals?.gateGroup) {
      const gg = this.dungeonVisuals.gateGroup;
      if (gg.position.y > -3.2) {
        gg.position.y = Math.max(-3.2, gg.position.y - dt * 2.5);
      }
    }

    // Update trap visual animations (deterministic cycle for spikes + armed mine blink)
    this.traps.forEach((tr) => {
      if (!tr.visual) return;
      if (tr.kind === 'spike') {
        const t = (this.elapsed + (tr.phase || 0)) % 4.0;
        const phase = t < 1.9 ? 'safe' : t < 2.7 ? 'warn' : 'active';
        tr.visual.setPhase(phase);
      } else if (tr.kind === 'mine' && !tr.exploded) {
        if (tr.armed) {
          tr.visual.setArmed(Math.sin(this.elapsed * 28));
        } else {
          tr.visual.setArmed(Math.sin(this.elapsed * 3 + tr.idx) > 0.7 ? 1 : 0);
        }
      }
    });
  }

  _updateAuthoritativeWorld(dt) {
    const alivePlayers = [...this.players.values()].filter((p) => !p.dead);

    // Lava hazard burn check & passive Life Regen Aura (regen_aura enchantment)
    for (const p of alivePlayers) {
      if ((p.stats.regenPerSec || 0) > 0 && p.hp < p.maxHp) {
        p.regenTick = (p.regenTick || 0) + dt;
        if (p.regenTick >= 1.0) {
          p.regenTick -= 1.0;
          const rHeal = Math.max(1, Math.round(p.maxHp * p.stats.regenPerSec));
          p.hp = Math.min(p.maxHp, p.hp + rHeal);
        }
      }
      p.lavaTick = Math.max(0, (p.lavaTick || 0) - dt);
      if (getTerrainAt(this.dungeon, p.x, p.z) === 4 && p.rollTimer <= 0 && p.lavaTick <= 0) {
        p.lavaTick = 0.65;
        const burn = Math.max(12, Math.round(p.maxHp * 0.1));
        this._damagePlayer(p, burn);
        this._broadcastAndShowDmg(p.x, p.z, '🔥 岩漿灼傷', 'hurt');
      }
    }

    // Rune Switches -> unlock Secret Golden Vault when all 3 are activated
    for (const sw of this.switches) {
      if (sw.activated) continue;
      for (const p of alivePlayers) {
        if (Math.hypot(p.x - sw.x, p.z - sw.z) < 1.55) {
          sw.activated = true;
          sw.visual.setActivated(true);
          sfx.loot('rare');
          this._spawnRingVfx(sw.x, sw.z, 0x42f595, 3.2);
          this._spawnVoxelBurst(sw.x, 1.0, sw.z, 0x7ce6ff, 14);
          const done = this.switches.filter((s) => s.activated).length;
          this.ui.toast(`⚡ 已啟動 ${sw.label}（${done}/${this.switches.length}）`, 'good');
          this.net.broadcast({ type: 'event', kind: 'switch_on', idx: sw.id, done });
          this.net.broadcast({ type: 'event', kind: 'ring', x: sw.x, z: sw.z, color: 0x42f595, radius: 3.2 });
          if (done >= this.switches.length) {
            this._unlockSecretVault(false);
          }
          break;
        }
      }
    }

    // Mechanical Traps: Spike traps, Dart Turrets, Explosive Rune Mines
    const activeDiff = getDifficultyConfig(this.difficulty);
    const trapScale = Math.pow(1.28, Math.max(0, this.floor - 1)) * (activeDiff.dmgMult || 1);
    for (const tr of this.traps) {
      if (tr.kind === 'spike') {
        const t = (this.elapsed + (tr.phase || 0)) % 4.0;
        if (t >= 2.7) {
          for (const p of alivePlayers) {
            if (p.rollTimer <= 0 && Math.hypot(p.x - tr.x, p.z - tr.z) < 1.05) {
              this._damagePlayer(p, Math.round(20 * trapScale));
            }
          }
        }
      } else if (tr.kind === 'turret') {
        tr.cooldown -= dt;
        if (tr.cooldown <= 0) {
          tr.cooldown = tr.interval || 2.5;
          const nearPlayer = alivePlayers.some((p) => Math.hypot(p.x - tr.x, p.z - tr.z) < 22);
          if (nearPlayer) {
            const spd = 14.5;
            const vx = tr.dirX * spd;
            const vz = tr.dirZ * spd;
            const sx = tr.x + tr.dirX * 0.85;
            const sz = tr.z + tr.dirZ * 0.85;
            this._spawnProjectile({
              x: sx,
              z: sz,
              vx,
              vz,
              damage: Math.round(22 * trapScale),
              isEnemy: true,
              color: 0xff6238,
              life: 1.85,
            });
            this.net.broadcast({ type: 'event', kind: 'arrow', x: sx, z: sz, vx, vz, enemy: true, color: 0xff6238 });
          }
        }
      } else if (tr.kind === 'mine' && !tr.exploded) {
        if (!tr.armed) {
          const hitP = alivePlayers.some((p) => Math.hypot(p.x - tr.x, p.z - tr.z) < 1.2);
          let hitE = false;
          if (!hitP) {
            for (const en of this.enemies.values()) {
              if (en.hp > 0 && Math.hypot(en.x - tr.x, en.z - tr.z) < 1.2) {
                hitE = true;
                break;
              }
            }
          }
          if (hitP || hitE) {
            tr.armed = true;
            tr.fuse = 0.85;
            sfx.click();
            this._broadcastAndShowDmg(tr.x, tr.z, '💣 地雷引爆!', 'hurt');
          }
        } else {
          tr.fuse -= dt;
          if (tr.fuse <= 0) {
            tr.exploded = true;
            if (tr.visual) {
              this.worldGroup.remove(tr.visual.root);
              disposeObject3D(tr.visual.root);
            }
            this._spawnRingVfx(tr.x, tr.z, 0xff5522, 3.4);
            this._spawnVoxelBurst(tr.x, 0.7, tr.z, 0xff9b38, 12);
            sfx.explode();
            this.screenShake = Math.max(this.screenShake, 0.34);
            this.net.broadcast({ type: 'event', kind: 'mine_boom', idx: tr.idx, x: tr.x, z: tr.z });
            alivePlayers.forEach((p) => {
              if (Math.hypot(p.x - tr.x, p.z - tr.z) <= 3.4) {
                this._damagePlayer(p, Math.round(34 * trapScale));
              }
            });
            // Mines also blast nearby monsters if players lure them in!
            const enemyMineDmg = Math.round(120 * Math.pow(1.45, this.floor - 1) * (activeDiff.hpMult || 1) * 0.45);
            for (const en of [...this.enemies.values()]) {
              if (en.hp <= 0) continue;
              const dx = en.x - tr.x;
              const dz = en.z - tr.z;
              const d = Math.hypot(dx, dz);
              if (d <= 3.6 + en.radius) {
                this._damageEnemy(en, enemyMineDmg, null, true, dx / (d || 1), dz / (d || 1), 1.4);
              }
            }
          }
        }
      }
    }

    for (let i = this.totems.length - 1; i >= 0; i--) {
      const t = this.totems[i];
      t.life -= dt;
      t.tick -= dt;
      if (t.tick <= 0) {
        t.tick = 0.7;
        alivePlayers.forEach((p) => {
          if (Math.hypot(p.x - t.x, p.z - t.z) <= 3.8 && p.hp < p.maxHp) {
            const heal = Math.round(p.maxHp * 0.12);
            p.hp = Math.min(p.maxHp, p.hp + heal);
            this._broadcastAndShowDmg(p.x, p.z, `+${heal}`, 'heal');
          }
        });
      }
      if (t.life <= 0) this.totems.splice(i, 1);
    }

    for (const ch of this.chests.values()) {
      if (ch.opened) continue;
      for (const p of alivePlayers) {
        if (Math.hypot(p.x - ch.x, p.z - ch.z) < 1.85) {
          ch.opened = true;
          ch.visual.setOpened(true);
          const isVaultMythic = ch.tier === 'vault_mythic';
          const isVault = ch.tier === 'vault';
          sfx.loot(isVaultMythic ? 'mythic' : isVault ? 'unique' : ch.tier === 'rare' ? 'rare' : 'common');
          this._spawnVoxelBurst(ch.x, 0.9, ch.z, isVaultMythic ? 0xff4238 : 0xffd24c, isVaultMythic ? 14 : 10);

          const emBase = Math.round(
            (isVaultMythic ? 65 + this.floor * 16 : isVault ? 38 + this.floor * 10 : 18 + this.floor * 6) *
              (activeDiff.rewardMult || 1)
          );
          this._spawnDrop({ kind: 'emerald', amount: emBase, x: ch.x - 0.65, z: ch.z + 0.75 });

          const pickSlot = () => (Math.random() < 0.55 ? 'weapon' : EQUIP_SLOTS[Math.floor(Math.random() * EQUIP_SLOTS.length)]);
          const tIdx = activeDiff.tierIndex || 0;
          const primaryForced = isVaultMythic
            ? Math.random() < Math.min(0.28, 0.12 + tIdx * 0.012)
              ? 'mythic'
              : 'unique'
            : isVault
              ? Math.random() < Math.min(0.15, 0.05 + tIdx * 0.007)
                ? 'mythic'
                : 'unique'
              : ch.tier === 'rare'
                ? Math.random() < Math.min(0.05, 0.012 + tIdx * 0.003)
                  ? 'mythic'
                  : Math.random() < 0.4
                    ? 'unique'
                    : 'rare'
                : null;
          const item = generateItem(pickSlot(), this.floor, primaryForced, this.difficulty);
          this._spawnDrop({ kind: 'item', item, x: ch.x + 0.65, z: ch.z + 0.75 });

          let gotMythic = item.rarity === 'mythic';
          if (isVaultMythic) {
            const bonusItem = generateItem(
              pickSlot(),
              this.floor,
              Math.random() < Math.min(0.18, 0.07 + tIdx * 0.008) ? 'mythic' : 'unique',
              this.difficulty
            );
            this._spawnDrop({ kind: 'item', item: bonusItem, x: ch.x, z: ch.z + 1.3 });
            if (bonusItem.rarity === 'mythic') gotMythic = true;
          }

          const consIds = Object.keys(CONSUMABLES);
          const consCount = isVaultMythic ? 2 : 1;
          for (let c = 0; c < consCount; c++) {
            this._spawnDrop({
              kind: 'consumable',
              consumableId: consIds[Math.floor(Math.random() * consIds.length)],
              x: ch.x + (c === 0 ? -0.35 : 0.35),
              z: ch.z + 1.05,
            });
          }

          if (isVaultMythic) {
            this.ui.toast(
              gotMythic ? `🔴 黃金祕境主寶箱噴出【${activeDiff.shortLabel}】稀世紅裝！！快撿！` : '👑 開啟黃金祕境主寶箱！大量傳說神裝噴出！',
              gotMythic ? 'warn' : 'good'
            );
          } else if (isVault) {
            this.ui.lootNotice(gotMythic ? '🔴 祕境寶箱爆出紅裝！' : '✨ 開啟祕境黃金寶箱！', gotMythic ? 'mythic' : 'unique');
          } else {
            this.ui.lootNotice('📦 開啟地牢寶箱！', 'unique');
          }
          break;
        }
      }
    }

    for (const [did, drop] of this.drops.entries()) {
      drop.age += dt;
      drop.visual.spinTarget.rotation.y = this.elapsed * 2.6;
      drop.visual.spinTarget.position.y = 0.5 + Math.sin(this.elapsed * 4.2 + drop.x) * 0.09;

      const isIgnoredItem =
        drop.kind === 'item' &&
        !meetsLootFilter(drop.item.rarity, this.save.lootFilter) &&
        this.save.lootFilterMode === 'ignore';
      if (drop.kind === 'item') {
        drop.visual.root.scale.setScalar(isIgnoredItem ? 0.68 : 1.0);
      }

      if (drop.age < 0.28) continue;
      if (isIgnoredItem && !this.net.isOnline()) continue;

      let picked = false;
      for (const p of alivePlayers) {
        if (isIgnoredItem && p.isLocal) continue;
        const dist = Math.hypot(p.x - drop.x, p.z - drop.z);
        if (dist < 2.5) {
          drop.x += ((p.x - drop.x) / (dist || 1)) * 8.2 * dt;
          drop.z += ((p.z - drop.z) / (dist || 1)) * 8.2 * dt;
          drop.visual.root.position.set(drop.x, 0, drop.z);
        }
        if (dist < 0.98) {
          picked = true;
          if (drop.kind === 'emerald') {
            this._grantLocalReward({ emeralds: drop.amount });
            this.net.broadcast({ type: 'reward', emeralds: drop.amount });
            this._broadcastAndShowDmg(p.x, p.z, `+${formatNum(drop.amount)}💎`, 'loot');
          } else if (drop.kind === 'consumable') {
            this._grantLocalReward({ consumableId: drop.consumableId });
            this.net.broadcast({ type: 'reward', consumableId: drop.consumableId });
          } else if (drop.kind === 'item') {
            this._grantLocalReward({ item: drop.item });
            this.net.connections.forEach((_, peerId) => {
              const peerCopy = generateItem(drop.item.slot, this.floor, drop.item.rarity, this.difficulty);
              this.net.sendToPeer(peerId, { type: 'reward', item: peerCopy });
            });
          }
          break;
        }
      }
      if (picked) {
        this.worldGroup.remove(drop.visual.root);
        disposeObject3D(drop.visual.root);
        this.drops.delete(did);
      }
    }

    // Resolve delayed AoE hazards (e.g. Pyromancer telegraphed Meteor Strikes)
    for (let i = this.delayedHazards.length - 1; i >= 0; i--) {
      const hz = this.delayedHazards[i];
      hz.timer -= dt;
      if (hz.timer <= 0) {
        this._spawnRingVfx(hz.x, hz.z, hz.color || 0xff5921, hz.radius);
        this._spawnVoxelBurst(hz.x, 0.7, hz.z, hz.color || 0xff8c38, 16);
        sfx.explode();
        this.screenShake = Math.max(this.screenShake, 0.24);
        this.net.broadcast({
          type: 'event',
          kind: 'ring',
          x: hz.x,
          z: hz.z,
          color: hz.color || 0xff5921,
          radius: hz.radius,
          sound: 'explode',
        });
        alivePlayers.forEach((p) => {
          if (Math.hypot(p.x - hz.x, p.z - hz.z) <= hz.radius) {
            if (hz.isFrost) {
              p.chillTimer = Math.max(p.chillTimer || 0, 2.5);
              this._broadcastAndShowDmg(p.x, p.z, '❄️ 凍傷緩速!', 'frost');
            }
            this._damagePlayer(p, hz.damage);
          }
        });
        this.delayedHazards.splice(i, 1);
      }
    }

    let activeBoss = null;
    for (const en of this.enemies.values()) {
      if (en.hp <= 0) continue;
      if (en.isBoss) activeBoss = en;

      en.flashTimer = Math.max(0, en.flashTimer - dt);
      en.attackCd = Math.max(0, en.attackCd - dt);
      en.skillCd = Math.max(0, (en.skillCd || 0) - dt);
      en.freezeTimer = Math.max(0, en.freezeTimer - dt);
      en.chillTimer = Math.max(0, (en.chillTimer || 0) - dt);

      let target = null;
      let bestDist = Infinity;
      for (const p of alivePlayers) {
        if (p.cloakTimer > 0) continue;
        const d = Math.hypot(p.x - en.x, p.z - en.z);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }

      const cfg = ENEMY_TYPES[en.type] || ENEMY_TYPES.zombie;
      let moving = false;

      if (en.freezeTimer <= 0 && target && (en.aggro || bestDist < (en.isBoss ? 13.5 : 10.6))) {
        if (en.isBoss && !this.bossIntroPlayed) {
          this.bossIntroPlayed = true;
          const ch = getStoryForFloor(this.floor);
          if (!this.save.story.seenBosses.includes(this.floor)) {
            this.save.story.seenBosses.push(this.floor);
            writeLocalSave(this.save);
            this.ui.playStory(ch.bossMeet);
          }
        }
        en.aggro = true;
        const dx = target.x - en.x;
        const dz = target.z - en.z;
        const dist = bestDist || 0.001;
        en.rotY = lerpAngle(en.rotY, Math.atan2(dx, dz), dt * 10);
        const chillFactor = (en.chillTimer || 0) > 0 ? 0.68 : 1.0;
        const effSpeed = en.speed * chillFactor * (!en.isBoss && getTerrainAt(this.dungeon, en.x, en.z) === 6 ? 0.68 : 1.0);

        if (cfg.exploder) {
          if (dist < cfg.attackRange || en.fuseTimer > 0) {
            en.fuseTimer += dt;
            if (en.fuseTimer >= cfg.fuseTime) {
              this._spawnRingVfx(en.x, en.z, 0xff6229, cfg.explodeRadius);
              this._spawnVoxelBurst(en.x, 0.8, en.z, 0x5be864, 15);
              sfx.explode();
              this.screenShake = Math.max(this.screenShake, 0.35);
              this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0xff6229, radius: cfg.explodeRadius, sound: 'explode' });
              alivePlayers.forEach((p) => {
                if (Math.hypot(p.x - en.x, p.z - en.z) <= cfg.explodeRadius) this._damagePlayer(p, en.damage);
              });
              this.worldGroup.remove(en.visual.root);
              this.enemies.delete(en.id);
              continue;
            }
          } else {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          }
        } else if (cfg.charger) {
          // Berserker: enrages below 50% HP and performs furious bull-charge rushes!
          if (!en.enraged && en.hp <= en.maxHp * 0.5) {
            en.enraged = true;
            en.speed *= 1.28;
            this._broadcastAndShowDmg(en.x, en.z, '💢 狂暴!', 'hurt');
          }
          if (en.dashTimer > 0) {
            en.dashTimer -= dt;
            const rushSpd = 11.4;
            moveWithSlide(this.dungeon, en, en.dashDirX * rushSpd * dt, en.dashDirZ * rushSpd * dt, en.radius);
            moving = true;
            if (dist <= en.radius + 0.9 && en.attackCd <= 0) {
              en.attackCd = 0.75;
              this._damagePlayer(target, Math.round(en.damage * 1.15), en);
            }
          } else if (en.skillCd <= 0 && dist > 3.6 && dist < 9.8) {
            en.skillCd = cfg.chargeCooldown || 5.5;
            en.dashTimer = 0.44;
            en.dashDirX = dx / dist;
            en.dashDirZ = dz / dist;
            this._broadcastAndShowDmg(en.x, en.z, '💢 狂怒衝鋒!', 'hurt');
            sfx.roll();
          } else if (dist > cfg.attackRange) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            this._damagePlayer(target, en.damage, en);
          }
        } else if (cfg.assassin) {
          // Shadow Assassin: blinks behind target for rapid backstab slashes!
          if (en.skillCd <= 0 && dist > 3.2 && dist < 11.5) {
            const bx = target.x - Math.sin(target.rotY) * 1.5;
            const bz = target.z - Math.cos(target.rotY) * 1.5;
            if (isWalkable(this.dungeon, bx, bz, en.radius)) {
              en.skillCd = cfg.blinkCooldown || 4.8;
              this._spawnRingVfx(en.x, en.z, 0xb966ff, 2.0);
              this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0xb966ff, radius: 2.0 });
              en.x = bx;
              en.z = bz;
              this._spawnRingVfx(en.x, en.z, 0xb966ff, 2.2);
              this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0xb966ff, radius: 2.2 });
              this._broadcastAndShowDmg(en.x, en.z, '⚡ 瞬步背刺!', 'hurt');
              en.attackCd = 0.14;
              sfx.roll();
            }
          }
          if (dist > cfg.attackRange) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            this._damagePlayer(target, en.damage, en);
          }
        } else if (cfg.healer) {
          // Evil Priest: stays in backline and casts AoE Green Healing Waves on wounded allies!
          if (dist > cfg.preferredDist + 1.2) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (dist < cfg.preferredDist - 2.0) {
            moveWithSlide(this.dungeon, en, (-dx / dist) * effSpeed * 0.78 * dt, (-dz / dist) * effSpeed * 0.78 * dt, en.radius);
            moving = true;
          }
          if (en.skillCd <= 0) {
            const wounded = [];
            for (const ally of this.enemies.values()) {
              if (ally.hp > 0 && ally.hp < ally.maxHp && Math.hypot(ally.x - en.x, ally.z - en.z) <= 8.8) {
                wounded.push(ally);
              }
            }
            if (wounded.length > 0) {
              en.skillCd = cfg.healCooldown || 4.4;
              this._spawnRingVfx(en.x, en.z, 0x52ff9b, 6.2);
              this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0x52ff9b, radius: 6.2 });
              this._broadcastAndShowDmg(en.x, en.z, '💚 祭司群補!', 'heal');
              sfx.potion();
              wounded.forEach((ally) => {
                const healAmt = Math.round(ally.maxHp * (ally.isBoss ? 0.06 : 0.26));
                ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
                ally.visual.setHpRatio(ally.hp / ally.maxHp);
                this._broadcastAndShowDmg(ally.x, ally.z, `+${healAmt}`, 'heal');
              });
            }
          }
          if (dist <= cfg.attackRange && en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            const speed = 13.0;
            const vx = (dx / dist) * speed;
            const vz = (dz / dist) * speed;
            this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: en.damage, isEnemy: true, color: 0x6bffa8, life: 1.4 });
            this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, color: 0x6bffa8 });
          }
        } else if (cfg.summoner) {
          // Necromancer: keeps distance, fires soul bolts, and raises undead skeletons/zombies!
          if (dist > cfg.preferredDist + 1.2) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (dist < cfg.preferredDist - 2.0) {
            moveWithSlide(this.dungeon, en, (-dx / dist) * effSpeed * 0.72 * dt, (-dz / dist) * effSpeed * 0.72 * dt, en.radius);
            moving = true;
          }
          if (en.skillCd <= 0 && this.enemies.size < 150) {
            en.skillCd = cfg.summonCooldown || 7.8;
            this._broadcastAndShowDmg(en.x, en.z, '💀 亡靈召喚!', 'hurt');
            this._spawnRingVfx(en.x, en.z, 0xc46bff, 3.2);
            this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0xc46bff, radius: 3.2 });
            sfx.shockwave();
            for (let s = 0; s < 2; s++) {
              const ang = Math.random() * Math.PI * 2;
              const sx = en.x + Math.cos(ang) * 2.1;
              const sz = en.z + Math.sin(ang) * 2.1;
              if (isWalkable(this.dungeon, sx, sz, 0.5)) {
                this._spawnEnemy(s === 0 ? 'skeleton' : 'zombie', sx, sz, true);
                this._spawnRingVfx(sx, sz, 0xb966ff, 1.8);
              }
            }
          } else if (dist <= cfg.attackRange && en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            const speed = 13.5;
            const vx = (dx / dist) * speed;
            const vz = (dz / dist) * speed;
            this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: en.damage, isEnemy: true, color: 0xd46bff, life: 1.5 });
            this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, color: 0xd46bff });
          }
        } else if (cfg.pyromancer) {
          // Pyromancer: telegraphed ground Meteor Strikes + Fireballs!
          if (dist > cfg.preferredDist + 1.2) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (dist < cfg.preferredDist - 2.0) {
            moveWithSlide(this.dungeon, en, (-dx / dist) * effSpeed * 0.72 * dt, (-dz / dist) * effSpeed * 0.72 * dt, en.radius);
            moving = true;
          }
          if (en.skillCd <= 0 && dist <= cfg.attackRange) {
            en.skillCd = cfg.meteorCooldown || 5.2;
            const mx = target.x;
            const mz = target.z;
            const rad = 2.75;
            const dur = 0.85;
            this._spawnTelegraphVfx(mx, mz, rad, dur);
            this.net.broadcast({ type: 'event', kind: 'telegraph', x: mx, z: mz, radius: rad, duration: dur });
            this._broadcastAndShowDmg(en.x, en.z, '🔥 烈焰隕石!', 'hurt');
            this.delayedHazards.push({ x: mx, z: mz, radius: rad, timer: dur, damage: Math.round(en.damage * 1.15), color: 0xff5921 });
          } else if (dist <= cfg.attackRange && en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            const speed = 13.2;
            const vx = (dx / dist) * speed;
            const vz = (dz / dist) * speed;
            this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: en.damage, isEnemy: true, isFireball: true, life: 1.5 });
            this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, fireball: true });
          }
        } else if (cfg.frostMage) {
          // Frost Mage: fires chilling ice bolts + close-range defensive Frost Nova!
          if (dist > cfg.preferredDist + 1.2) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (dist < cfg.preferredDist - 2.0) {
            moveWithSlide(this.dungeon, en, (-dx / dist) * effSpeed * 0.75 * dt, (-dz / dist) * effSpeed * 0.75 * dt, en.radius);
            moving = true;
          }
          if (dist < 3.5 && en.skillCd <= 0) {
            en.skillCd = cfg.novaCooldown || 5.5;
            this._spawnRingVfx(en.x, en.z, 0x6beeff, 3.8);
            this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0x6beeff, radius: 3.8 });
            this._broadcastAndShowDmg(en.x, en.z, '❄️ 寒冰新星!', 'frost');
            sfx.shockwave();
            alivePlayers.forEach((p) => {
              if (Math.hypot(p.x - en.x, p.z - en.z) <= 3.8) {
                p.chillTimer = Math.max(p.chillTimer || 0, 2.5);
                this._damagePlayer(p, Math.round(en.damage * 1.05), en);
              }
            });
          } else if (dist <= cfg.attackRange && en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            const speed = 14.2;
            const vx = (dx / dist) * speed;
            const vz = (dz / dist) * speed;
            this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: en.damage, isEnemy: true, isFrost: true, color: 0x6beeff, life: 1.5 });
            this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, color: 0x6beeff });
          }
        } else if (cfg.ranged) {
          if (dist > cfg.preferredDist + 1.2) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (dist < cfg.preferredDist - 1.8) {
            moveWithSlide(this.dungeon, en, (-dx / dist) * effSpeed * 0.7 * dt, (-dz / dist) * effSpeed * 0.7 * dt, en.radius);
            moving = true;
          }
          if (dist <= cfg.attackRange && en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            const baseAng = Math.atan2(dx, dz);
            const spreads = cfg.spreadShots >= 3 ? [-0.19, 0, 0.19] : [0];
            const speed = cfg.spreadShots >= 3 ? 14.5 : 13.8;
            const boltColor = cfg.spreadShots >= 3 ? 0xffc86b : null;
            spreads.forEach((off) => {
              const ang = baseAng + off;
              const vx = Math.sin(ang) * speed;
              const vz = Math.cos(ang) * speed;
              this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: en.damage, isEnemy: true, color: boltColor, life: 1.45 });
              this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, color: boltColor });
            });
          }
        } else if (en.isBoss) {
          // 5 Distinct Multi-Phase Biome Boss AIs!
          const bStyle = cfg.bossStyle || 'golem';
          const bGlow = cfg.glowColor || 0xff3b1f;

          if (!en.enraged && en.hp <= en.maxHp * 0.5) {
            en.enraged = true;
            en.speed *= 1.28;
            this._broadcastAndShowDmg(en.x, en.z, '💢 狂暴覺醒!', 'hurt');
            this.ui.toast(`⚠️ ${en.name} 進入狂暴二階段！終極招式解禁！`, 'warn');
            this._spawnRingVfx(en.x, en.z, bGlow, 6.4);
            sfx.explode();
          }

          en.fireballCd = Math.max(0, (en.fireballCd || 0) - dt);
          en.summonCd = Math.max(0, (en.summonCd || 0) - dt);
          en.chargeCd = Math.max(0, (en.chargeCd || 0) - dt);

          // Active telegraphed slam / cleave detonation
          if (en.slamWindup > 0) {
            en.slamWindup -= dt;
            if (en.slamWindup <= 0) {
              const slamRad = cfg.slamRadius + (en.enraged ? 0.9 : 0);
              this._spawnRingVfx(en.x, en.z, bGlow, slamRad);
              this._spawnVoxelBurst(en.x, 0.6, en.z, bGlow, 20);
              sfx.explode();
              this.screenShake = Math.max(this.screenShake, 0.36);
              this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: bGlow, radius: slamRad, sound: 'explode' });
              alivePlayers.forEach((p) => {
                if (Math.hypot(p.x - en.x, p.z - en.z) <= slamRad) {
                  if (bStyle === 'lich') p.chillTimer = Math.max(p.chillTimer || 0, 2.5);
                  this._damagePlayer(p, Math.round(en.damage * (en.enraged ? 1.25 : 1.0)), en);
                }
              });
              // Radial nova burst (always on Dragon/Reaper enraged, or Golem/Forge enraged)
              if (en.enraged || bStyle === 'dragon') {
                const novaCount = bStyle === 'dragon' ? 12 : bStyle === 'reaper' ? 10 : 8;
                for (let k = 0; k < novaCount; k++) {
                  const ang = (k / novaCount) * Math.PI * 2;
                  const vx = Math.sin(ang) * 11.8;
                  const vz = Math.cos(ang) * 11.8;
                  const isFire = bStyle === 'golem' || bStyle === 'forge' || bStyle === 'dragon';
                  this._spawnProjectile({
                    x: en.x,
                    z: en.z,
                    vx,
                    vz,
                    damage: Math.round(en.damage * 0.66),
                    isEnemy: true,
                    isFireball: isFire,
                    isFrost: bStyle === 'lich',
                    color: bGlow,
                    life: 1.5,
                  });
                  this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, fireball: isFire, color: bGlow });
                }
              }
            }
          } else if (en.chargeTimer > 0) {
            // Boss Bull-Rush / Dragon Charge
            en.chargeTimer -= dt;
            const rushSpd = bStyle === 'dragon' ? 13.5 : 12.2;
            moveWithSlide(this.dungeon, en, en.chargeDirX * rushSpd * dt, en.chargeDirZ * rushSpd * dt, en.radius);
            moving = true;
            alivePlayers.forEach((p) => {
              if (Math.hypot(p.x - en.x, p.z - en.z) <= en.radius + 0.95) {
                this._damagePlayer(p, Math.round(en.damage * 0.95), en);
              }
            });
          } else {
            // Biome-themed Enraged Summons
            if (en.enraged && en.summonCd <= 0 && this.enemies.size < 150) {
              en.summonCd = 13.5;
              this._broadcastAndShowDmg(en.x, en.z, '召喚精銳援軍!', 'hurt');
              const poolMap = {
                golem: ['berserker', 'crossbow_pillager', 'boomer', 'skeleton'],
                forge: ['pyromancer', 'berserker', 'boomer'],
                reaper: ['assassin', 'necromancer'],
                lich: ['frost_mage', 'shield_guard'],
                dragon: ['shield_guard', 'priest', 'berserker', 'assassin'],
              };
              const pool = poolMap[bStyle] || poolMap.golem;
              for (let s = 0; s < 2; s++) {
                const ang = Math.random() * Math.PI * 2;
                const sx = en.x + Math.cos(ang) * 2.8;
                const sz = en.z + Math.sin(ang) * 2.8;
                if (isWalkable(this.dungeon, sx, sz, 0.5)) {
                  const chosen = pool[Math.floor(Math.random() * pool.length)];
                  this._spawnEnemy(chosen, sx, sz, true);
                  this._spawnRingVfx(sx, sz, bGlow, 2.2);
                }
              }
            }

            // Signature Boss Special Skills (skillCd)
            if (en.skillCd <= 0 && dist < 14.5) {
              if (bStyle === 'forge') {
                // Lava Meteor Shower: 3-5 staggered magma meteors around player!
                en.skillCd = en.enraged ? 4.4 : 6.0;
                const count = en.enraged ? 5 : 3;
                this._broadcastAndShowDmg(en.x, en.z, '🔥 熔岩隕石雨!', 'hurt');
                for (let m = 0; m < count; m++) {
                  const ang = (m / count) * Math.PI * 2 + Math.random() * 0.6;
                  const rOff = m === 0 ? 0 : 2.6 + Math.random() * 1.4;
                  const mx = target.x + Math.cos(ang) * rOff;
                  const mz = target.z + Math.sin(ang) * rOff;
                  const dur = 0.8 + m * 0.14;
                  this._spawnTelegraphVfx(mx, mz, 2.7, dur);
                  this.net.broadcast({ type: 'event', kind: 'telegraph', x: mx, z: mz, radius: 2.7, duration: dur });
                  this.delayedHazards.push({ x: mx, z: mz, radius: 2.7, timer: dur, damage: Math.round(en.damage * 0.92), color: 0xff621f });
                }
              } else if (bStyle === 'reaper') {
                // Void Blink Cleave: teleports beside target & winds up fast scythe cleave!
                en.skillCd = en.enraged ? 3.8 : 5.2;
                const bx = target.x - Math.sin(target.rotY) * 2.2;
                const bz = target.z - Math.cos(target.rotY) * 2.2;
                if (isWalkable(this.dungeon, bx, bz, en.radius)) {
                  this._spawnRingVfx(en.x, en.z, 0xb852ff, 2.6);
                  en.x = bx;
                  en.z = bz;
                  this._spawnRingVfx(en.x, en.z, 0xb852ff, 2.8);
                  this.net.broadcast({ type: 'event', kind: 'ring', x: en.x, z: en.z, color: 0xb852ff, radius: 2.8 });
                  this._broadcastAndShowDmg(en.x, en.z, '⚡ 虛空瞬斬!', 'hurt');
                  en.slamWindup = 0.44;
                  const cleaveRad = cfg.slamRadius;
                  this._spawnTelegraphVfx(en.x, en.z, cleaveRad, en.slamWindup);
                  this.net.broadcast({ type: 'event', kind: 'telegraph', x: en.x, z: en.z, radius: cleaveRad, duration: en.slamWindup });
                  sfx.roll();
                }
              } else if (bStyle === 'lich') {
                // Blizzard Prison: 4 chilling ice-spike rings!
                en.skillCd = en.enraged ? 4.5 : 6.2;
                this._broadcastAndShowDmg(en.x, en.z, '❄️ 暴風雪獄!', 'frost');
                const offsets = [
                  [0, 0],
                  [3.2, 0],
                  [-3.2, 0],
                  [0, 3.2],
                  [0, -3.2],
                ];
                offsets.slice(0, en.enraged ? 5 : 4).forEach(([ox, oz], idx) => {
                  const mx = target.x + ox;
                  const mz = target.z + oz;
                  const dur = 0.85 + idx * 0.1;
                  this._spawnTelegraphVfx(mx, mz, 2.5, dur);
                  this.net.broadcast({ type: 'event', kind: 'telegraph', x: mx, z: mz, radius: 2.5, duration: dur });
                  this.delayedHazards.push({ x: mx, z: mz, radius: 2.5, timer: dur, damage: Math.round(en.damage * 0.88), color: 0x5ce1ff, isFrost: true });
                });
              } else if (bStyle === 'dragon') {
                // Crimson Meteor Cross: 5 scorching redstone pillars in X pattern!
                en.skillCd = en.enraged ? 4.2 : 5.8;
                this._broadcastAndShowDmg(en.x, en.z, '🔥 終焉紅石光柱!', 'hurt');
                [
                  [0, 0],
                  [3.0, 3.0],
                  [-3.0, 3.0],
                  [3.0, -3.0],
                  [-3.0, -3.0],
                ].forEach(([ox, oz], idx) => {
                  const mx = target.x + ox;
                  const mz = target.z + oz;
                  const dur = 0.78 + idx * 0.08;
                  this._spawnTelegraphVfx(mx, mz, 2.6, dur);
                  this.net.broadcast({ type: 'event', kind: 'telegraph', x: mx, z: mz, radius: 2.6, duration: dur });
                  this.delayedHazards.push({ x: mx, z: mz, radius: 2.6, timer: dur, damage: Math.round(en.damage * 0.95), color: 0xff2942 });
                });
              }
            }

            // Bull-Rush / Dragon Charge (Golem, Forge, Dragon)
            if ((bStyle === 'golem' || bStyle === 'forge' || bStyle === 'dragon') && en.enraged && en.chargeCd <= 0 && dist > 4.2 && dist < 11.5) {
              en.chargeCd = 6.0;
              en.chargeTimer = 0.55;
              en.chargeDirX = dx / dist;
              en.chargeDirZ = dz / dist;
              this._broadcastAndShowDmg(en.x, en.z, bStyle === 'dragon' ? '🐉 魔龍俯衝!' : '💢 衝鋒猛撞!', 'hurt');
              sfx.roll();
            } else if (en.fireballCd <= 0 && dist > 3.2 && dist < 14.0) {
              // Boss-specific ranged barrage!
              const baseAng = Math.atan2(dx, dz);
              if (bStyle === 'reaper') {
                en.fireballCd = en.enraged ? 2.4 : 3.3;
                const count = en.enraged ? 10 : 8;
                this._broadcastAndShowDmg(en.x, en.z, '🌀 虛空螺旋彈!', 'hurt');
                for (let k = 0; k < count; k++) {
                  const ang = baseAng + (k / count) * Math.PI * 2;
                  const vx = Math.sin(ang) * 11.6;
                  const vz = Math.cos(ang) * 11.6;
                  this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: Math.round(en.damage * 0.65), isEnemy: true, color: 0xc46bff, life: 1.5 });
                  this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, color: 0xc46bff });
                }
              } else if (bStyle === 'lich') {
                en.fireballCd = en.enraged ? 2.1 : 3.0;
                const spreads = en.enraged ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.26, -0.13, 0, 0.13, 0.26];
                spreads.forEach((off) => {
                  const ang = baseAng + off;
                  const vx = Math.sin(ang) * 13.8;
                  const vz = Math.cos(ang) * 13.8;
                  this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: Math.round(en.damage * 0.68), isEnemy: true, isFrost: true, color: 0x6beeff, life: 1.5 });
                  this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, color: 0x6beeff });
                });
              } else if (bStyle === 'dragon') {
                en.fireballCd = en.enraged ? 2.2 : 3.1;
                this._broadcastAndShowDmg(en.x, en.z, '🔥 魔龍烈焰息!', 'hurt');
                const spreads = en.enraged ? [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45] : [-0.32, -0.16, 0, 0.16, 0.32];
                spreads.forEach((off) => {
                  const ang = baseAng + off;
                  const vx = Math.sin(ang) * 13.0;
                  const vz = Math.cos(ang) * 13.0;
                  this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: Math.round(en.damage * 0.72), isEnemy: true, isFireball: true, color: 0xff2942, life: 1.5 });
                  this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, fireball: true, color: 0xff2942 });
                });
              } else {
                en.fireballCd = en.enraged ? 2.5 : 3.5;
                const spreads = bStyle === 'forge' || en.enraged ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.24, 0, 0.24];
                spreads.forEach((off) => {
                  const ang = baseAng + off;
                  const vx = Math.sin(ang) * 12.2;
                  const vz = Math.cos(ang) * 12.2;
                  this._spawnProjectile({ x: en.x, z: en.z, vx, vz, damage: Math.round(en.damage * 0.72), isEnemy: true, isFireball: true, color: bGlow, life: 1.5 });
                  this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true, fireball: true, color: bGlow });
                });
              }
              sfx.bow();
            } else if (dist > cfg.attackRange) {
              moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
              moving = true;
            } else if (en.attackCd <= 0) {
              // Telegraphed Seismic Slam / Void Cleave / Frost Nova
              en.attackCd = en.enraged ? 1.55 : 2.15;
              en.slamWindup = en.enraged ? 0.46 : 0.58;
              const slamRad = cfg.slamRadius + (en.enraged ? 0.9 : 0);
              this._spawnTelegraphVfx(en.x, en.z, slamRad, en.slamWindup);
              this.net.broadcast({ type: 'event', kind: 'telegraph', x: en.x, z: en.z, radius: slamRad, duration: en.slamWindup });
            }
          }
        } else {
          if (dist > cfg.attackRange) {
            moveWithSlide(this.dungeon, en, (dx / dist) * effSpeed * dt, (dz / dist) * effSpeed * dt, en.radius);
            moving = true;
          } else if (en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            this._damagePlayer(target, en.damage, en);
          }
        }
      }

      const localMe = this.getLocalPlayer();
      const nearCam = !localMe || Math.hypot(localMe.x - en.x, localMe.z - en.z) < 32;
      en.visual.root.visible = nearCam;
      if (nearCam) {
        en.visual.root.position.set(en.x, 0, en.z);
        en.visual.root.rotation.y = en.rotY;
        en.visual.setFlash(en.flashTimer > 0, en.fuseTimer > 0 ? en.fuseTimer / (cfg.fuseTime || 1) : 0, en.freezeTimer > 0, Boolean(en.enraged));
        en.visual.animate(this.elapsed, moving && en.freezeTimer <= 0);
      }
    }

    this.ui.updateBossBar(activeBoss && activeBoss.aggro ? activeBoss : null);

    if (this.portalOpen && !this.floorCleared) {
      for (const p of alivePlayers) {
        if (Math.hypot(p.x - this.dungeon.portalPos.x, p.z - this.dungeon.portalPos.z) < 1.85) {
          this.floorCleared = true;
          this._grantLocalReward({ floorCleared: true });
          this.net.broadcast({ type: 'reward', floorCleared: true });
          this.net.broadcast({ type: 'event', kind: 'floor_clear' });
          const ch = getStoryForFloor(this.floor);
          this.ui.playStory(ch.clear, () => {
            this.ui.showResultModal({
              victory: true,
              floor: this.floor,
              kills: this.runKills,
              emeralds: this.runEmeralds,
              isClient: false,
              onContinue: () => this._loadFloor(this.floor + 1, Math.floor(10000 + Math.random() * 89999)),
            });
          });
          break;
        }
      }
    }
  }

  _updateClientVisualEnemies(dt) {
    let activeBoss = null;
    const localMe = this.getLocalPlayer();
    for (const en of this.enemies.values()) {
      const dx = en.tx - en.x;
      const dz = en.tz - en.z;
      en.x += dx * Math.min(1, dt * 14);
      en.z += dz * Math.min(1, dt * 14);
      en.flashTimer = Math.max(0, en.flashTimer - dt);
      const nearCam = !localMe || Math.hypot(localMe.x - en.x, localMe.z - en.z) < 32;
      en.visual.root.visible = nearCam;
      if (nearCam) {
        en.visual.root.position.set(en.x, 0, en.z);
        en.visual.root.rotation.y = en.rotY;
        en.visual.setFlash(en.flashTimer > 0, en.fuseTimer > 0 ? en.fuseTimer : 0, en.freezeTimer > 0, Boolean(en.enraged));
        en.visual.animate(this.elapsed, Math.hypot(dx, dz) > 0.04 && en.freezeTimer <= 0);
      }
      if (en.isBoss && en.hp > 0) activeBoss = en;
    }
    this.ui.updateBossBar(activeBoss);
  }

  _updateProjectilesAndVfx(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, 0.95, pr.z);
      if (pr.mesh.userData?.spin) {
        pr.mesh.rotation.y += dt * 26;
      }

      let hit = pr.life <= 0;
      const gx = Math.floor(pr.x / 2);
      const gy = Math.floor(pr.z / 2);
      const cell = this.dungeon.grid[gy]?.[gx];
      // Fly cleanly over floor(1), lava(4), bridge(5), bog(6), unlocked vault(8); stop on wall(0), pillar(2), locked gate(7)
      if (!hit && cell !== 1 && cell !== 4 && cell !== 5 && cell !== 6 && cell !== 8) hit = true;

      if (!hit && !pr.visualOnly && this.net.isHost()) {
        if (pr.isEnemy) {
          for (const pl of this.players.values()) {
            if (!pl.dead && Math.hypot(pl.x - pr.x, pl.z - pr.z) < 0.72) {
              if (pr.isFrost) {
                pl.chillTimer = Math.max(pl.chillTimer || 0, 2.2);
                this._broadcastAndShowDmg(pl.x, pl.z, '❄️ 緩速!', 'frost');
              }
              this._damagePlayer(pl, pr.damage);
              hit = true;
              break;
            }
          }
        } else {
          const owner = this.players.get(pr.ownerId);
          for (const en of this.enemies.values()) {
            if (en.hp <= 0) continue;
            if (pr.hitIds?.has(en.id)) continue;
            if (Math.hypot(en.x - pr.x, en.z - pr.z) < en.radius + 0.52) {
              const isCrit = owner && (owner.guaranteedCrit || Math.random() < (owner.stats.critChance || 0));
              if (owner?.guaranteedCrit) owner.guaranteedCrit = false;
              const pCritMult = owner?.stats?.critMult || 2.15;
              const dmg = Math.round(pr.damage * (isCrit ? pCritMult : 1.0));
              const len = Math.hypot(pr.vx, pr.vz) || 1;
              this._damageEnemy(en, dmg, owner, isCrit, pr.vx / len, pr.vz / len, pr.isShuriken ? 0.25 : 0.35);

              if (pr.isShuriken && owner?.stats.lightningMult > 0 && Math.random() < 0.28) {
                this._triggerLightningChain(en, Math.round(owner.stats.meleeDamage * owner.stats.lightningMult), owner);
              }

              if (pr.pierce && pr.pierce > 1) {
                pr.pierce -= 1;
                pr.hitIds?.add(en.id);
              } else {
                hit = true;
                break;
              }
            }
          }
        }
      }

      if (hit) {
        this.worldGroup.remove(pr.mesh);
        disposeObject3D(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const fx = this.vfx[i];
      fx.age += dt;
      const p = fx.age / fx.maxAge;
      if (p >= 1) {
        this.worldGroup.remove(fx.mesh);
        disposeObject3D(fx.mesh);
        this.vfx.splice(i, 1);
        continue;
      }
      if (fx.type === 'slash') {
        if (fx.mesh.userData?.isWhip) {
          fx.mesh.userData.fadeMat.opacity = 0.88 * (1 - p);
          fx.mesh.scale.set(1 + p * 0.4, 1, 0.7 + p * 0.35);
        } else {
          fx.mesh.material.opacity = 0.84 * (1 - p);
          fx.mesh.scale.setScalar(0.84 + p * 0.34);
        }
      } else if (fx.type === 'telegraph') {
        if (fx.mesh.userData?.fill) {
          fx.mesh.userData.fill.scale.setScalar(0.1 + p * 0.9);
        }
      } else if (fx.type === 'ring') {
        fx.mesh.scale.setScalar(1 + p * fx.maxScale);
        fx.mesh.material.opacity = 0.85 * (1 - p);
      } else if (fx.type === 'ghost') {
        fx.mesh.material.opacity = 0.42 * (1 - p);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.worldGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 14 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.08, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.rotation.x += dt * 7;
      pt.mesh.rotation.y += dt * 5;
      pt.mesh.scale.setScalar(1 - pt.age / pt.maxAge);
    }
  }

  _updateNetworkSync(dt) {
    if (!this.net.isOnline()) return;
    this.netSyncTimer += dt;
    if (this.netSyncTimer < 0.05) return; // ~20 Hz smooth co-op sync
    this.netSyncTimer = 0;

    if (this.net.mode === 'client') {
      const me = this.getLocalPlayer();
      if (me) {
        this.net.sendToHost({
          type: 'move',
          x: Number(me.x.toFixed(2)),
          z: Number(me.z.toFixed(2)),
          rotY: Number(me.rotY.toFixed(2)),
          speed: Number(me.speed.toFixed(2)),
          rollTimer: Number(me.rollTimer.toFixed(2)),
        });
      }
    } else if (this.net.mode === 'host' && this.net.connections.size > 0) {
      this.net.broadcast({
        type: 'snapshot',
        portal: this.portalOpen,
        swMask: this._getSwitchMask(),
        sec: this.secretOpen ? 1 : 0,
        players: [...this.players.values()].map((p) => ({
          id: p.id,
          x: Number(p.x.toFixed(2)),
          z: Number(p.z.toFixed(2)),
          r: Number(p.rotY.toFixed(2)),
          sp: Number(p.speed.toFixed(2)),
          hp: Math.ceil(p.hp),
          maxHp: p.maxHp,
          dead: p.dead,
          rt: Number(p.rollTimer.toFixed(2)),
          sw: Number(p.swingTimer.toFixed(2)),
          cb: p.combo || 0,
        })),
        enemies: [...this.enemies.values()].map((e) => ({
          id: e.id,
          t: e.type,
          el: e.isElite ? 1 : 0,
          x: Number(e.x.toFixed(2)),
          z: Number(e.z.toFixed(2)),
          r: Number(e.rotY.toFixed(2)),
          hp: Math.ceil(e.hp),
          mhp: e.maxHp,
          ft: Number(e.fuseTimer.toFixed(2)),
          fr: Number((e.freezeTimer || 0).toFixed(2)),
          enr: e.enraged ? 1 : 0,
        })),
        chests: [...this.chests.values()].map((c) => ({ id: c.id, o: c.opened })),
      });
    }
  }

  _loop(now) {
    const rawDt = Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000 || 0.016));
    this.lastTime = now;

    if (this.contextLost) {
      requestAnimationFrame((t) => this._loop(t));
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      try {
        this.renderer.render(this.scene, this.camera);
      } catch {
        // Ignore transient WebGL context errors during hitstop
      }
      requestAnimationFrame((t) => this._loop(t));
      return;
    }

    const dt = rawDt;
    this.elapsed += dt;

    if (this.dungeonVisuals) {
      this.dungeonVisuals.torchFlames.forEach((tf) => {
        const s = 0.88 + Math.sin(this.elapsed * 12 + tf.phase) * 0.16;
        tf.mesh.scale.set(s, s * 1.18, s);
      });
      this.dungeonVisuals.torchLights.forEach((tl) => {
        tl.light.intensity = tl.base + Math.sin(this.elapsed * 9 + tl.phase) * 0.6;
      });
      if (this.dungeonVisuals.motes) {
        this.dungeonVisuals.motes.position.y = Math.sin(this.elapsed * 0.8) * 0.25;
      }
    }

    this._updateLocalPlayer(dt);
    this._updateRemotePlayers(dt);
    this._updateMechanismsVisuals(dt);

    if (this.started) {
      if (this.net.isHost()) this._updateAuthoritativeWorld(dt);
      else this._updateClientVisualEnemies(dt);
      this._updateProjectilesAndVfx(dt);
      this._updateNetworkSync(dt);
    }

    const me = this.getLocalPlayer();
    if (me) {
      // NaN coordinate guard so camera can never jump to invalid infinity/white-void state
      if (!Number.isFinite(me.x) || !Number.isFinite(me.z)) {
        me.x = this.dungeon?.spawnPos?.x || 12;
        me.z = this.dungeon?.spawnPos?.z || 12;
      }
      if (!Number.isFinite(this.camTarget.x) || !Number.isFinite(this.camTarget.z)) {
        this.camTarget.set(me.x, 0, me.z);
      }
      this.camTarget.x += (me.x - this.camTarget.x) * Math.min(1, dt * 8);
      this.camTarget.z += (me.z - this.camTarget.z) * Math.min(1, dt * 8);
      let sx = 0;
      let sz = 0;
      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 1.8);
        sx = (Math.random() - 0.5) * this.screenShake * 1.5;
        sz = (Math.random() - 0.5) * this.screenShake * 1.5;
      }
      this.camera.position.set(
        this.camTarget.x + this.camOffset.x + sx,
        this.camOffset.y,
        this.camTarget.z + this.camOffset.z + sz
      );
      this.camera.lookAt(this.camTarget.x, 0.5, this.camTarget.z);
      this.sunLight.position.set(this.camTarget.x + 14, 24, this.camTarget.z + 10);
      this.sunLight.target.position.set(this.camTarget.x, 0, this.camTarget.z);
      this.heroLantern.position.set(me.x, 3.2, me.z);

      const ch = getStoryForFloor(this.floor);
      const doneSw = this.switches.filter((s) => s.activated).length;
      const swLabel = this.secretOpen ? '✨黃金祕境已開' : `⚡符文機關 ${doneSw}/${this.switches.length}`;
      const diffCfg = getDifficultyConfig(this.difficulty);
      const objective = this.portalOpen
        ? `Boss 已擊敗！前往傳送門 · ${swLabel}`
        : `${ch.chapterTitle} · 敵人 ${this.enemies.size} · ${swLabel}`;

      const biomeLabel = this.dungeon.layoutName
        ? `${this.dungeon.biome.name} · ${this.dungeon.layoutName}`
        : this.dungeon.biome.name;
      this.ui.updateHud(
        this.save,
        me.hp,
        me.maxHp,
        this.floor,
        biomeLabel,
        objective,
        {
          art0: me.artCd[0],
          art1: me.artCd[1],
          art2: me.artCd[2],
          item: me.itemCd,
          potion: me.potionCd,
          roll: me.rollCd,
        },
        diffCfg
      );

      this.ui.drawMinimap(
        this.dungeon,
        [...this.players.values()],
        [...this.enemies.values()],
        [...this.chests.values()],
        this.portalOpen,
        this.switches,
        this.secretOpen
      );
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      // Prevent uncaught WebGL context error from stopping animation frame loop
    }
    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__voxelDungeons = new VoxelDungeonsGame();
});
