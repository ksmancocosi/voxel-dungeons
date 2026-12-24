import * as THREE from 'three';
import { ARTIFACTS, ENEMY_TYPES, RARITIES } from './config.js';
import { sfx } from './audio.js';
import {
  buildPublicProfile,
  computePlayerStats,
  generateItem,
  getTemplate,
  loadLocalSave,
  writeLocalSave,
  xpNeededForLevel,
} from './storage.js';
import { buildDungeonMesh, generateDungeonData, moveWithSlide } from './dungeon.js';
import {
  buildChestMesh,
  buildEnemyMesh,
  buildLootDropMesh,
  buildProjectileMesh,
  buildSlashArcMesh,
  buildVoxelHero,
} from './models.js';
import { InputController } from './controls.js';
import { CoopNetwork } from './network.js';
import { UIManager } from './ui.js';

class VoxelDungeonsGame {
  constructor() {
    this.save = loadLocalSave();
    sfx.setMuted(this.save.muted);

    this.started = false;
    this.floor = 1;
    this.seed = Math.floor(10000 + Math.random() * 89999);
    this.runKills = 0;
    this.runEmeralds = 0;
    this.portalOpen = false;
    this.floorCleared = false;
    this.elapsed = 0;

    // World entities
    this.dungeon = null;
    this.dungeonVisuals = null;
    this.worldGroup = new THREE.Group();

    this.players = new Map(); // id -> player runtime object
    this.enemies = new Map(); // id -> enemy runtime object
    this.chests = new Map(); // id -> chest runtime object
    this.drops = new Map(); // id -> loot drop runtime object
    this.projectiles = [];
    this.vfx = [];
    this.totems = [];

    this.nextEntityId = 1;
    this.netSyncTimer = 0;
    this.screenShake = 0;

    this._initThree();
    this._initUI();
    this._initNetwork();
    this._initControls();

    // Load initial background dungeon immediately so title screen has a living 3D backdrop
    this._loadFloor(this.floor, this.seed);

    // Detect invite link ?room=XXXX
    const urlParams = new URLSearchParams(window.location.search);
    const inviteRoom = (urlParams.get('room') || '').replace(/\D/g, '').slice(0, 4);
    this.ui.syncTitleProfile(this.save, inviteRoom);

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _initThree() {
    const canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161916);
    this.scene.fog = new THREE.FogExp2(0x161916, 0.022);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 110);
    this.camOffset = new THREE.Vector3(12.5, 16.5, 12.5);
    this.camTarget = new THREE.Vector3();

    this.ambientLight = new THREE.AmbientLight(0xc2d0c2, 1.35);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xffe5c2, 1.75);
    this.sunLight.position.set(16, 26, 12);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const d = 22;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Warm lantern following the local hero so dungeon floors and mobs pop on phone screens
    this.heroLantern = new THREE.PointLight(0xffcb80, 3.8, 16, 1.4);
    this.heroLantern.position.set(0, 3.2, 0);
    this.scene.add(this.heroLantern);

    this.scene.add(this.worldGroup);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _initUI() {
    this.ui = new UIManager({
      getSave: () => this.save,
      onStartSolo: () => {
        this.started = true;
        sfx.init();
        this.ui.toast(`進入第 ${this.floor} 層 · ${this.dungeon.biome.name}`, 'good');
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
        sfx.setMuted(this.save.muted);
        this._rebuildLocalHeroVisual();
        this.ui.syncTitleProfile(this.save);
        const me = this.getLocalPlayer();
        if (me) {
          const st = computePlayerStats(this.save);
          me.stats = st;
          me.maxHp = st.maxHp;
          me.hp = st.maxHp;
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
          // Re-key local player under real peer id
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
        // Keep only local player and rebuild fresh solo floor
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
      onPeerConnected: () => {
        this.ui.toast('有新勇者正在連入房間...');
      },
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
      onToggleBag: () => {
        if (!this.started) return;
        if (this.ui.el.dlgBag.open) this.ui.el.dlgBag.close();
        else this.ui.openBag();
      },
    });
  }

  getLocalPlayer() {
    for (const pl of this.players.values()) {
      if (pl.isLocal) return pl;
    }
    return null;
  }

  _createPlayerRuntime(id, profile, isLocal, spawnOffset = { x: 0, z: 0 }) {
    const wTmpl = getTemplate('weapon', profile.weaponTemplateId);
    const visual = buildVoxelHero(profile.colorIdx, profile.armorColor, wTmpl);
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
      artifacts: profile.artifacts || ['totem', 'shockwave'],
      x: px,
      z: pz,
      tx: px,
      tz: pz,
      rotY: 0,
      speed: 0,
      hp: profile.stats.maxHp,
      maxHp: profile.stats.maxHp,
      combo: 0,
      attackCd: 0,
      bowCd: 0,
      rollCd: 0,
      rollTimer: 0,
      rollDirX: 0,
      rollDirZ: 1,
      swiftTimer: 0,
      hasteTimer: 0,
      potionCd: 0,
      artCd: [0, 0],
      swingTimer: 0,
      invulnTimer: 0,
      dead: false,
      visual,
    };
  }

  _rebuildLocalHeroVisual() {
    const me = this.getLocalPlayer();
    if (!me) return;
    const stats = computePlayerStats(this.save);
    const wTmpl = getTemplate('weapon', stats.weaponTemplateId);
    me.name = this.save.name;
    me.colorIdx = this.save.colorIdx;
    me.artifacts = this.save.equipped.artifacts;
    const pos = { x: me.x, z: me.z, rotY: me.rotY };
    this.worldGroup.remove(me.visual.root);
    me.visual = buildVoxelHero(me.colorIdx, stats.armorColor, wTmpl);
    me.visual.root.position.set(pos.x, 0, pos.z);
    me.visual.root.rotation.y = pos.rotY;
    this.worldGroup.add(me.visual.root);
    this._syncSquadUI();
  }

  _clearWorldEntities() {
    this.worldGroup.clear();
    this.enemies.clear();
    this.chests.clear();
    this.drops.clear();
    this.projectiles = [];
    this.vfx = [];
    this.totems = [];
  }

  _loadFloor(floor, seed) {
    this.floor = floor;
    this.seed = seed;
    this.portalOpen = false;
    this.floorCleared = false;
    this.runKills = 0;
    this.runEmeralds = 0;

    // Preserve connected players data before clearing meshes
    const existingPlayers = [...this.players.values()];
    this.players.clear();
    this._clearWorldEntities();

    this.dungeon = generateDungeonData(seed, floor);
    this.dungeonVisuals = buildDungeonMesh(this.dungeon);
    this.worldGroup.add(this.dungeonVisuals.group);

    this.scene.background.setHex(this.dungeon.biome.fog);
    this.scene.fog.color.setHex(this.dungeon.biome.fog);
    this.ambientLight.color.setHex(this.dungeon.biome.ambient);
    this.sunLight.color.setHex(this.dungeon.biome.sun);

    // Spawn chests
    this.dungeon.chests.forEach((ch) => {
      const mesh = buildChestMesh();
      mesh.root.position.set(ch.x, 0, ch.z);
      this.worldGroup.add(mesh.root);
      this.chests.set(ch.id, { ...ch, opened: false, visual: mesh });
    });

    // Spawn local & remote players
    if (existingPlayers.length === 0) {
      const myId = this.net.mode === 'solo' ? 'local' : this.net.myPeerId;
      const profile = buildPublicProfile(this.save);
      const me = this._createPlayerRuntime(myId, profile, true);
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
              weaponTemplateId: old.stats.weaponTemplateId,
              armorColor: old.stats.armorColor,
              artifacts: old.artifacts,
              stats: old.stats,
            };
        const fresh = this._createPlayerRuntime(old.id, profile, old.isLocal, offset);
        this.players.set(fresh.id, fresh);
      });
    }

    // Host / Solo spawns authoritative enemies
    if (this.net.isHost()) {
      const floorScale = 1 + (floor - 1) * 0.34;
      const squadScale = 1 + (this.players.size - 1) * 0.35;
      this.dungeon.enemySpawns.forEach((sp) => {
        const cfg = ENEMY_TYPES[sp.type];
        const eid = `e_${this.nextEntityId++}`;
        const maxHp = Math.round(cfg.maxHp * floorScale * squadScale);
        const visual = buildEnemyMesh(sp.type);
        visual.root.position.set(sp.x, 0, sp.z);
        visual.setHpRatio(1);
        this.worldGroup.add(visual.root);

        this.enemies.set(eid, {
          id: eid,
          type: sp.type,
          name: cfg.name,
          isBoss: Boolean(cfg.boss),
          x: sp.x,
          z: sp.z,
          tx: sp.x,
          tz: sp.z,
          rotY: 0,
          hp: maxHp,
          maxHp,
          damage: Math.round(cfg.damage * (1 + (floor - 1) * 0.22)),
          speed: cfg.speed,
          radius: cfg.radius,
          attackCd: 0.6 + Math.random() * 0.8,
          flashTimer: 0,
          fuseTimer: 0,
          aggro: false,
          visual,
        });
      });
    }

    const me = this.getLocalPlayer();
    if (me) {
      this.camTarget.set(me.x, 0, me.z);
    }

    // Notify connected clients of new floor
    if (this.net.mode === 'host') {
      this.net.broadcast({
        type: 'floor_init',
        floor: this.floor,
        seed: this.seed,
        players: this._serializePlayersRoster(),
      });
    }

    this._syncSquadUI();
  }

  _serializePlayersRoster() {
    return [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      colorIdx: p.colorIdx,
      weaponTemplateId: p.stats.weaponTemplateId,
      armorColor: p.stats.armorColor,
      artifacts: p.artifacts,
      stats: p.stats,
    }));
  }

  // Host handles incoming client messages
  _handleClientMsg(peerId, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hello') {
      // Clamp incoming client stats to prevent tampered save exploits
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

      // Send current floor + full roster to newcomer and update others
      this.net.sendToPeer(peerId, {
        type: 'floor_init',
        floor: this.floor,
        seed: this.seed,
        players: this._serializePlayersRoster(),
        portalOpen: this.portalOpen,
      });
      this.net.broadcast(
        {
          type: 'player_joined',
          player: {
            id: newcomer.id,
            name: newcomer.name,
            colorIdx: newcomer.colorIdx,
            weaponTemplateId: newcomer.stats.weaponTemplateId,
            armorColor: newcomer.stats.armorColor,
            artifacts: newcomer.artifacts,
            stats: newcomer.stats,
          },
        },
        peerId
      );
    } else if (msg.type === 'profile_update') {
      const pl = this.players.get(peerId);
      if (!pl) return;
      const safe = this._sanitizeRemoteProfile(msg.profile);
      pl.stats = safe.stats;
      pl.maxHp = safe.stats.maxHp;
      pl.hp = Math.min(pl.hp, pl.maxHp);
      pl.artifacts = safe.artifacts;
      pl.visual.setArmorColor(safe.armorColor);
      pl.visual.setWeapon(getTemplate('weapon', safe.weaponTemplateId));
    } else if (msg.type === 'move') {
      const pl = this.players.get(peerId);
      if (!pl || pl.dead) return;
      // Validate step distance lightly to keep movement smooth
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
      armorColor: typeof profile?.armorColor === 'number' ? profile.armorColor : 0x2e75b5,
      artifacts: Array.isArray(profile?.artifacts) ? profile.artifacts.slice(0, 2) : ['totem', 'shockwave'],
      stats: {
        meleeDamage: Math.max(10, Math.min(420, Number(st.meleeDamage) || 28)),
        bowDamage: Math.max(8, Math.min(360, Number(st.bowDamage) || 22)),
        maxHp: Math.max(80, Math.min(1800, Number(st.maxHp) || 180)),
        damageReduction: Math.max(0, Math.min(0.62, Number(st.damageReduction) || 0.1)),
        moveSpeed: Math.max(4, Math.min(9.5, Number(st.moveSpeed) || 6.2)),
        attackSpeed: Math.max(0.6, Math.min(2.2, Number(st.attackSpeed) || 1.0)),
        attackRange: Math.max(1.8, Math.min(3.5, Number(st.attackRange) || 2.5)),
        attackArc: Math.max(1.0, Math.min(2.4, Number(st.attackArc) || 1.5)),
        bowCooldown: Math.max(0.25, Math.min(1.0, Number(st.bowCooldown) || 0.48)),
        bowSpeed: Math.max(16, Math.min(34, Number(st.bowSpeed) || 22)),
        leech: Math.max(0, Math.min(0.18, Number(st.leech) || 0)),
        critChance: Math.max(0, Math.min(0.45, Number(st.critChance) || 0)),
        lightningMult: Math.max(0, Math.min(1.1, Number(st.lightningMult) || 0)),
        multishotChance: Math.max(0, Math.min(0.7, Number(st.multishotChance) || 0)),
        swiftfootBonus: Math.max(0, Math.min(0.55, Number(st.swiftfootBonus) || 0)),
        thornsRatio: Math.max(0, Math.min(0.95, Number(st.thornsRatio) || 0)),
        weaponTemplateId: profile?.weaponTemplateId || 'iron_sword',
        armorColor: typeof profile?.armorColor === 'number' ? profile.armorColor : 0x2e75b5,
      },
    };
  }

  // Client handles authoritative messages from host
  _handleHostMsg(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'floor_init') {
      this.players.clear();
      this._loadFloor(msg.floor, msg.seed);
      this.players.clear();
      this._clearWorldEntities();
      // Rebuild floor cleanly with full roster from host
      this.dungeon = generateDungeonData(msg.seed, msg.floor);
      this.dungeonVisuals = buildDungeonMesh(this.dungeon);
      this.worldGroup.add(this.dungeonVisuals.group);
      this.scene.background.setHex(this.dungeon.biome.fog);
      this.scene.fog.color.setHex(this.dungeon.biome.fog);
      this.ambientLight.color.setHex(this.dungeon.biome.ambient);
      this.sunLight.color.setHex(this.dungeon.biome.sun);

      this.dungeon.chests.forEach((ch) => {
        const mesh = buildChestMesh();
        mesh.root.position.set(ch.x, 0, ch.z);
        this.worldGroup.add(mesh.root);
        this.chests.set(ch.id, { ...ch, opened: false, visual: mesh });
      });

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
      this.ui.toast(`已同步進入第 ${this.floor} 層 · ${this.dungeon.biome.name}`, 'good');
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
    // Players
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
      }
    });
    for (const [pid, pl] of this.players.entries()) {
      if (!seenPlayers.has(pid) && !pl.isLocal) {
        this.worldGroup.remove(pl.visual.root);
        this.players.delete(pid);
      }
    }

    // Enemies
    const seenEnemies = new Set();
    (snap.enemies || []).forEach((es) => {
      seenEnemies.add(es.id);
      let en = this.enemies.get(es.id);
      if (!en) {
        const cfg = ENEMY_TYPES[es.t] || ENEMY_TYPES.zombie;
        const visual = buildEnemyMesh(es.t);
        visual.root.position.set(es.x, 0, es.z);
        this.worldGroup.add(visual.root);
        en = {
          id: es.id,
          type: es.t,
          name: cfg.name,
          isBoss: Boolean(cfg.boss),
          x: es.x,
          z: es.z,
          tx: es.x,
          tz: es.z,
          rotY: es.r,
          hp: es.hp,
          maxHp: es.mhp,
          flashTimer: 0,
          fuseTimer: es.ft || 0,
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
      }
      en.visual.setHpRatio(en.hp / Math.max(1, en.maxHp));
    });

    for (const [eid, en] of this.enemies.entries()) {
      if (!seenEnemies.has(eid)) {
        this.worldGroup.remove(en.visual.root);
        this.enemies.delete(eid);
      }
    }

    // Chests
    (snap.chests || []).forEach((cs) => {
      const ch = this.chests.get(cs.id);
      if (ch && cs.o && !ch.opened) {
        ch.opened = true;
        ch.visual.setOpened(true);
      }
    });

    // Portal
    if (snap.portal && !this.portalOpen) {
      this.portalOpen = true;
      this.dungeonVisuals.portalCore.visible = true;
      this.dungeonVisuals.portalLight.intensity = 3.5;
      this.ui.toast('紅石魔像王倒下了！傳送門已開啟！', 'good');
    }

    this._syncSquadUI();
  }

  _applyHostEvent(ev) {
    if (ev.kind === 'slash') {
      this._spawnSlashVfx(ev.x, ev.z, ev.rotY, ev.color, ev.range);
      sfx.swing(ev.combo || 0);
    } else if (ev.kind === 'dmg') {
      this._spawnWorldFloat(ev.x, 1.8, ev.z, ev.text, ev.cls);
      if (ev.cls === 'crit') sfx.hit(true);
      else if (ev.cls === 'hurt') sfx.hurt();
      else sfx.hit(false);
    } else if (ev.kind === 'shockwave') {
      this._spawnRingVfx(ev.x, ev.z, 0x57d4ff, 4.6);
      sfx.shockwave();
    } else if (ev.kind === 'explode') {
      this._spawnRingVfx(ev.x, ev.z, 0xff6229, 4.2);
      sfx.explode();
      this.screenShake = Math.max(this.screenShake, 0.35);
    } else if (ev.kind === 'totem') {
      this._spawnTotemVfx(ev.x, ev.z);
      sfx.potion();
    } else if (ev.kind === 'arrow') {
      this._spawnVisualArrow(ev.x, ev.z, ev.vx, ev.vz, ev.enemy);
      if (!ev.enemy) sfx.bow();
    } else if (ev.kind === 'floor_clear') {
      this.floorCleared = true;
      this.ui.showResultModal({
        victory: true,
        floor: this.floor,
        kills: this.runKills,
        emeralds: this.runEmeralds,
        isClient: true,
        onContinue: () => {},
      });
    }
  }

  _grantLocalReward(rw) {
    if (rw.emeralds) {
      this.save.emeralds += rw.emeralds;
      this.runEmeralds += rw.emeralds;
      sfx.emerald();
    }
    if (rw.xp) {
      this._addXp(rw.xp);
    }
    if (rw.kill) {
      this.runKills += 1;
      this.save.totalKills += 1;
    }
    if (rw.item) {
      this.save.inventory.push(rw.item);
      if (this.save.inventory.length > 48) {
        // Keep equipped items safe
        const dropIdx = this.save.inventory.findIndex(
          (i) => this.save.equipped[i.slot] !== i.id
        );
        if (dropIdx >= 0) this.save.inventory.splice(dropIdx, 1);
      }
      const rInfo = RARITIES[rw.item.rarity] || RARITIES.common;
      sfx.loot(rw.item.rarity);
      this.ui.toast(`獲得 [${rInfo.label}] ${rw.item.name}（力量 ${rw.item.power}）`, 'good');
    }
    if (rw.floorCleared && this.floor >= this.save.highestFloor) {
      this.save.highestFloor = this.floor + 1;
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
      me.rollCd = 1.65;
      me.rollTimer = 0.28;
      me.invulnTimer = 0.34;
      if (me.stats.swiftfootBonus > 0) me.swiftTimer = 2.5;
      me.rollDirX = Math.sin(me.rotY);
      me.rollDirZ = Math.cos(me.rotY);
      sfx.roll();
      if (this.net.mode === 'client') {
        this.net.sendToHost({ type: 'action', action: 'roll' });
      }
      return;
    }

    if (action === 'potion') {
      if (me.potionCd > 0 || me.hp >= me.maxHp) return;
      me.potionCd = 14;
      sfx.potion();
      if (this.net.isHost()) {
        this._executeAction(me, 'potion');
      } else {
        this.net.sendToHost({ type: 'action', action: 'potion' });
      }
      return;
    }

    if (action === 'artifact') {
      const idx = payload.slotIdx || 0;
      const artId = me.artifacts[idx];
      const def = ARTIFACTS[artId];
      if (!def || me.artCd[idx] > 0) return;
      me.artCd[idx] = def.cooldown;
      if (this.net.isHost()) {
        this._executeAction(me, 'artifact', { artId });
      } else {
        this.net.sendToHost({ type: 'action', action: 'artifact', payload: { artId } });
      }
      return;
    }

    if (action === 'attack') {
      if (me.attackCd > 0) return;
      const haste = me.hasteTimer > 0 ? 1.45 : 1.0;
      me.attackCd = 0.38 / (me.stats.attackSpeed * haste);
      me.swingTimer = 0.24;
      me.combo = (me.combo + 1) % 3;
      this._autoFaceNearestEnemy(me, me.stats.attackRange + 2.4);
      if (this.net.isHost()) {
        this._executeAction(me, 'attack', { rotY: me.rotY, combo: me.combo });
      } else {
        sfx.swing(me.combo);
        this.net.sendToHost({ type: 'action', action: 'attack', payload: { rotY: me.rotY, combo: me.combo } });
      }
      return;
    }

    if (action === 'bow') {
      if (me.bowCd > 0) return;
      const haste = me.hasteTimer > 0 ? 1.35 : 1.0;
      me.bowCd = me.stats.bowCooldown / haste;
      this._autoFaceNearestEnemy(me, 14);
      if (this.net.isHost()) {
        this._executeAction(me, 'bow', { rotY: me.rotY });
      } else {
        sfx.bow();
        this.net.sendToHost({ type: 'action', action: 'bow', payload: { rotY: me.rotY } });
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
      player.rotY = Math.atan2(best.x - player.x, best.z - player.z);
    }
  }

  // Authoritative combat action execution (Host or Solo)
  _executeAction(player, action, payload = {}) {
    if (action === 'potion') {
      const heal = Math.round(player.maxHp * 0.62);
      player.hp = Math.min(player.maxHp, player.hp + heal);
      this._broadcastAndShowDmg(player.x, player.z, `+${heal}`, 'heal');
      return;
    }

    if (action === 'artifact') {
      const artId = payload.artId;
      if (artId === 'totem') {
        this.totems.push({ x: player.x, z: player.z, life: 4.2, tick: 0 });
        this._spawnTotemVfx(player.x, player.z);
        sfx.potion();
        this.net.broadcast({ type: 'event', kind: 'totem', x: player.x, z: player.z });
      } else if (artId === 'shockwave') {
        const radius = 4.6;
        const dmg = Math.round(player.stats.meleeDamage * 2.1);
        this._spawnRingVfx(player.x, player.z, 0x57d4ff, radius);
        sfx.shockwave();
        this.net.broadcast({ type: 'event', kind: 'shockwave', x: player.x, z: player.z });
        for (const en of this.enemies.values()) {
          if (en.hp <= 0) continue;
          const dx = en.x - player.x;
          const dz = en.z - player.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= radius + en.radius) {
            this._damageEnemy(en, dmg, player, true, dx / (dist || 1), dz / (dist || 1), 1.4);
          }
        }
      } else if (artId === 'haste_mushroom') {
        player.hasteTimer = 6.0;
        this._broadcastAndShowDmg(player.x, player.z, '狂暴加速!', 'crit');
      }
      return;
    }

    if (action === 'attack') {
      const rotY = payload.rotY ?? player.rotY;
      const combo = payload.combo ?? 0;
      player.rotY = rotY;
      player.swingTimer = 0.24;

      const wTmpl = getTemplate('weapon', player.stats.weaponTemplateId);
      const slashColor = combo === 2 ? 0xffcb57 : wTmpl.color;
      this._spawnSlashVfx(player.x, player.z, rotY, slashColor, player.stats.attackRange);
      sfx.swing(combo);
      this.net.broadcast({
        type: 'event',
        kind: 'slash',
        x: player.x,
        z: player.z,
        rotY,
        color: slashColor,
        range: player.stats.attackRange,
        combo,
      });

      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);
      const comboMult = combo === 2 ? 1.38 : 1.0;

      for (const en of this.enemies.values()) {
        if (en.hp <= 0) continue;
        const dx = en.x - player.x;
        const dz = en.z - player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > player.stats.attackRange + en.radius + 0.35) continue;

        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        const dot = fwdX * nx + fwdZ * nz;
        const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
        if (angle <= player.stats.attackArc * 0.72 || dist < 1.2) {
          const isCrit = Math.random() < player.stats.critChance;
          const dmg = Math.round(player.stats.meleeDamage * comboMult * (isCrit ? 2.2 : 1.0));
          this._damageEnemy(en, dmg, player, isCrit, nx, nz, combo === 2 ? 0.85 : 0.45);

          // Chain lightning enchant
          if (player.stats.lightningMult > 0 && Math.random() < 0.28) {
            this._triggerLightningChain(en, Math.round(player.stats.meleeDamage * player.stats.lightningMult), player);
          }
        }
      }
      return;
    }

    if (action === 'bow') {
      const rotY = payload.rotY ?? player.rotY;
      player.rotY = rotY;
      const multishot = Math.random() < player.stats.multishotChance;
      const angles = multishot ? [rotY - 0.18, rotY, rotY + 0.18] : [rotY];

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
          damage: player.stats.bowDamage,
          ownerId: player.id,
          isEnemy: false,
          life: 1.1,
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
      if (Math.hypot(other.x - sourceEnemy.x, other.z - sourceEnemy.z) <= 4.5) {
        this._damageEnemy(other, dmg, ownerPlayer, false, 0, 0, 0.2);
        jumps++;
        if (jumps >= 2) break;
      }
    }
  }

  _damageEnemy(enemy, dmg, attacker, isCrit, dirX, dirZ, knockback) {
    if (enemy.hp <= 0) return;
    enemy.hp -= dmg;
    enemy.aggro = true;
    enemy.flashTimer = 0.13;

    if (!enemy.isBoss && knockback > 0) {
      moveWithSlide(this.dungeon, enemy, dirX * knockback, dirZ * knockback, enemy.radius);
    }

    const label = isCrit ? `${dmg}!` : `${dmg}`;
    this._broadcastAndShowDmg(enemy.x, enemy.z, label, isCrit ? 'crit' : '');
    if (attacker?.isLocal) {
      sfx.hit(isCrit);
      if (isCrit) this.screenShake = Math.max(this.screenShake, 0.14);
    }

    if (enemy.hp <= 0) {
      this._onEnemyKilled(enemy, attacker);
    } else {
      enemy.visual.setHpRatio(enemy.hp / enemy.maxHp);
    }
  }

  _onEnemyKilled(enemy, killer) {
    this.worldGroup.remove(enemy.visual.root);
    this.enemies.delete(enemy.id);

    const cfg = ENEMY_TYPES[enemy.type] || ENEMY_TYPES.zombie;

    // Leech heal on kill
    if (killer && killer.stats.leech > 0 && !killer.dead) {
      const heal = Math.round(killer.maxHp * killer.stats.leech);
      killer.hp = Math.min(killer.maxHp, killer.hp + heal);
      this._broadcastAndShowDmg(killer.x, killer.z, `+${heal}`, 'heal');
    }

    // Grant XP & kill count to all connected players
    this._grantLocalReward({ xp: cfg.xp, kill: true });
    this.net.broadcast({ type: 'reward', xp: cfg.xp, kill: true });

    // Spawn emeralds on ground
    const emAmount =
      cfg.emeralds[0] + Math.floor(Math.random() * (cfg.emeralds[1] - cfg.emeralds[0] + 1));
    this._spawnDrop({ kind: 'emerald', amount: emAmount, x: enemy.x, z: enemy.z });

    // Loot gear roll
    const dropChance = enemy.isBoss ? 1.0 : 0.24;
    if (Math.random() < dropChance) {
      const slots = ['weapon', 'bow', 'armor'];
      const slot = slots[Math.floor(Math.random() * slots.length)];
      const forced = enemy.isBoss ? (Math.random() < 0.55 ? 'unique' : 'rare') : null;
      const item = generateItem(slot, this.floor, forced);
      this._spawnDrop({
        kind: 'item',
        item,
        x: enemy.x + (Math.random() - 0.5) * 1.1,
        z: enemy.z + (Math.random() - 0.5) * 1.1,
      });

      // Boss drops a bonus second item for squad excitement!
      if (enemy.isBoss) {
        const bonusSlot = slots[Math.floor(Math.random() * slots.length)];
        const bonusItem = generateItem(bonusSlot, this.floor, 'rare');
        this._spawnDrop({
          kind: 'item',
          item: bonusItem,
          x: enemy.x + 1.0,
          z: enemy.z - 0.8,
        });
      }
    }

    if (enemy.isBoss) {
      this.portalOpen = true;
      this.dungeonVisuals.portalCore.visible = true;
      this.dungeonVisuals.portalLight.intensity = 3.5;
      sfx.levelUp();
      this.ui.toast('紅石魔像王倒下了！撿完神裝踏入翡翠傳送門前往下一層！', 'good');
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
    const mesh = buildProjectileMesh(proj.isEnemy ? 0xff9e80 : 0xfff0b8, proj.isEnemy);
    mesh.position.set(proj.x, 0.95, proj.z);
    mesh.rotation.y = Math.atan2(proj.vx, proj.vz);
    this.worldGroup.add(mesh);
    this.projectiles.push({ ...proj, mesh });
  }

  _spawnVisualArrow(x, z, vx, vz, isEnemy) {
    const mesh = buildProjectileMesh(isEnemy ? 0xff9e80 : 0xfff0b8, isEnemy);
    mesh.position.set(x, 0.95, z);
    mesh.rotation.y = Math.atan2(vx, vz);
    this.worldGroup.add(mesh);
    this.projectiles.push({ x, z, vx, vz, isEnemy, visualOnly: true, life: 0.75, mesh });
  }

  _spawnSlashVfx(x, z, rotY, color, range) {
    const mesh = buildSlashArcMesh(color, range);
    mesh.position.set(x, 0.85, z);
    mesh.rotation.z = -rotY + Math.PI / 2;
    this.worldGroup.add(mesh);
    this.vfx.push({ mesh, age: 0, maxAge: 0.18, type: 'slash' });
  }

  _spawnRingVfx(x, z, color, maxRadius) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.75, 24),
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
      new THREE.RingGeometry(3.4, 3.65, 28),
      new THREE.MeshBasicMaterial({
        color: 0x52ff9b,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.08;
    group.add(pillar, aura);
    group.position.set(x, 0, z);
    this.worldGroup.add(group);
    this.vfx.push({ mesh: group, age: 0, maxAge: 4.2, type: 'totem' });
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
    const finalDmg = Math.max(2, Math.round(rawDmg * (1 - (player.stats.damageReduction || 0))));
    player.hp = Math.max(0, player.hp - finalDmg);
    player.invulnTimer = 0.38;

    this._broadcastAndShowDmg(player.x, player.z, `-${finalDmg}`, 'hurt');
    if (player.isLocal) {
      sfx.hurt();
      this.screenShake = Math.max(this.screenShake, 0.24);
    }

    // Thorns reflect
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
          onContinue: () => {
            this._loadFloor(this.floor, Math.floor(10000 + Math.random() * 89999));
          },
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

    // Cooldowns
    me.attackCd = Math.max(0, me.attackCd - dt);
    me.bowCd = Math.max(0, me.bowCd - dt);
    me.rollCd = Math.max(0, me.rollCd - dt);
    me.potionCd = Math.max(0, me.potionCd - dt);
    me.artCd[0] = Math.max(0, me.artCd[0] - dt);
    me.artCd[1] = Math.max(0, me.artCd[1] - dt);
    me.swingTimer = Math.max(0, me.swingTimer - dt);
    me.invulnTimer = Math.max(0, me.invulnTimer - dt);
    me.swiftTimer = Math.max(0, me.swiftTimer - dt);
    me.hasteTimer = Math.max(0, me.hasteTimer - dt);

    if (!this.started || me.dead) return;

    // Hold-to-repeat attack/bow for effortless mobile play
    if (this.input.attackHeld && me.attackCd <= 0) {
      this._triggerLocalAction('attack');
    } else if (this.input.bowHeld && me.bowCd <= 0) {
      this._triggerLocalAction('bow');
    }

    if (me.rollTimer > 0) {
      me.rollTimer = Math.max(0, me.rollTimer - dt);
      const rollSpeed = 14.5;
      moveWithSlide(this.dungeon, me, me.rollDirX * rollSpeed * dt, me.rollDirZ * rollSpeed * dt, 0.42);
      me.speed = rollSpeed;
    } else {
      const move = this.input.getWorldMoveVector();
      if (move.mag > 0) {
        let spd = me.stats.moveSpeed;
        if (me.swiftTimer > 0) spd *= 1 + me.stats.swiftfootBonus;
        if (me.hasteTimer > 0) spd *= 1.3;
        moveWithSlide(this.dungeon, me, move.x * spd * dt, move.z * spd * dt, 0.42);
        me.rotY = Math.atan2(move.x, move.z);
        me.speed = spd * move.mag;
      } else {
        me.speed = 0;
      }
    }

    me.visual.root.position.set(me.x, 0, me.z);
    me.visual.root.rotation.y = me.rotY;
    const rollProg = me.rollTimer > 0 ? 1 - me.rollTimer / 0.28 : 0;
    const swingProg = me.swingTimer > 0 ? 1 - me.swingTimer / 0.24 : 0;
    me.visual.animate(this.elapsed, me.speed, swingProg, rollProg);
  }

  _updateRemotePlayers(dt) {
    for (const pl of this.players.values()) {
      if (pl.isLocal) continue;
      if (this.net.mode === 'client') {
        pl.x += (pl.tx - pl.x) * Math.min(1, dt * 14);
        pl.z += (pl.tz - pl.z) * Math.min(1, dt * 14);
      }
      pl.swingTimer = Math.max(0, pl.swingTimer - dt);
      pl.invulnTimer = Math.max(0, pl.invulnTimer - dt);
      pl.hasteTimer = Math.max(0, pl.hasteTimer - dt);
      pl.visual.root.position.set(pl.x, 0, pl.z);
      pl.visual.root.rotation.y = pl.rotY;
      const rollProg = pl.rollTimer > 0 ? 1 - pl.rollTimer / 0.28 : 0;
      const swingProg = pl.swingTimer > 0 ? 1 - pl.swingTimer / 0.24 : 0;
      pl.visual.animate(this.elapsed, pl.speed || 0, swingProg, rollProg);
    }
  }

  _updateAuthoritativeWorld(dt) {
    const alivePlayers = [...this.players.values()].filter((p) => !p.dead);

    // Healing totems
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

    // Chests proximity open
    for (const ch of this.chests.values()) {
      if (ch.opened) continue;
      for (const p of alivePlayers) {
        if (Math.hypot(p.x - ch.x, p.z - ch.z) < 1.8) {
          ch.opened = true;
          ch.visual.setOpened(true);
          sfx.loot(ch.tier === 'rare' ? 'rare' : 'common');
          this._spawnDrop({ kind: 'emerald', amount: 14 + this.floor * 4, x: ch.x - 0.6, z: ch.z + 0.7 });
          const slots = ['weapon', 'bow', 'armor'];
          const item = generateItem(
            slots[Math.floor(Math.random() * slots.length)],
            this.floor,
            ch.tier === 'rare' ? (Math.random() < 0.35 ? 'unique' : 'rare') : null
          );
          this._spawnDrop({ kind: 'item', item, x: ch.x + 0.6, z: ch.z + 0.7 });
          this.ui.toast('開啟了地牢寶箱！', 'good');
          break;
        }
      }
    }

    // Drops magnet & pickup
    for (const [did, drop] of this.drops.entries()) {
      drop.age += dt;
      drop.visual.spinTarget.rotation.y = this.elapsed * 2.4;
      drop.visual.spinTarget.position.y = 0.48 + Math.sin(this.elapsed * 4 + drop.x) * 0.08;

      if (drop.age < 0.3) continue;
      let picked = false;
      for (const p of alivePlayers) {
        const dist = Math.hypot(p.x - drop.x, p.z - drop.z);
        if (dist < 2.2) {
          // Gentle pull toward player
          drop.x += ((p.x - drop.x) / (dist || 1)) * 7.5 * dt;
          drop.z += ((p.z - drop.z) / (dist || 1)) * 7.5 * dt;
          drop.visual.root.position.set(drop.x, 0, drop.z);
        }
        if (dist < 0.95) {
          picked = true;
          if (drop.kind === 'emerald') {
            this._grantLocalReward({ emeralds: drop.amount });
            this.net.broadcast({ type: 'reward', emeralds: drop.amount });
            this._broadcastAndShowDmg(p.x, p.z, `+${drop.amount}💎`, 'loot');
          } else if (drop.kind === 'item') {
            this._grantLocalReward({ item: drop.item });
            // Co-op generous loot: teammates also receive their own rolled copy of equal rarity!
            this.net.connections.forEach((_, peerId) => {
              const peerCopy = generateItem(drop.item.slot, this.floor, drop.item.rarity);
              this.net.sendToPeer(peerId, { type: 'reward', item: peerCopy });
            });
          }
          break;
        }
      }
      if (picked) {
        this.worldGroup.remove(drop.visual.root);
        this.drops.delete(did);
      }
    }

    // Enemies AI
    let activeBoss = null;
    for (const en of this.enemies.values()) {
      if (en.hp <= 0) continue;
      if (en.isBoss) activeBoss = en;

      en.flashTimer = Math.max(0, en.flashTimer - dt);
      en.attackCd = Math.max(0, en.attackCd - dt);

      // Find nearest alive player
      let target = null;
      let bestDist = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - en.x, p.z - en.z);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }

      const cfg = ENEMY_TYPES[en.type];
      let moving = false;

      if (target && (en.aggro || bestDist < (en.isBoss ? 13 : 9.5))) {
        en.aggro = true;
        const dx = target.x - en.x;
        const dz = target.z - en.z;
        const dist = bestDist || 0.001;
        en.rotY = Math.atan2(dx, dz);

        if (cfg.exploder) {
          if (dist < cfg.attackRange || en.fuseTimer > 0) {
            en.fuseTimer += dt;
            if (en.fuseTimer >= cfg.fuseTime) {
              // Boomer explodes!
              this._spawnRingVfx(en.x, en.z, 0xff6229, cfg.explodeRadius);
              sfx.explode();
              this.screenShake = Math.max(this.screenShake, 0.35);
              this.net.broadcast({ type: 'event', kind: 'explode', x: en.x, z: en.z });
              alivePlayers.forEach((p) => {
                if (Math.hypot(p.x - en.x, p.z - en.z) <= cfg.explodeRadius) {
                  this._damagePlayer(p, en.damage);
                }
              });
              this.worldGroup.remove(en.visual.root);
              this.enemies.delete(en.id);
              continue;
            }
          } else {
            moveWithSlide(this.dungeon, en, (dx / dist) * en.speed * dt, (dz / dist) * en.speed * dt, en.radius);
            moving = true;
          }
        } else if (cfg.ranged) {
          if (dist > cfg.preferredDist + 1.2) {
            moveWithSlide(this.dungeon, en, (dx / dist) * en.speed * dt, (dz / dist) * en.speed * dt, en.radius);
            moving = true;
          } else if (dist < cfg.preferredDist - 1.8) {
            moveWithSlide(this.dungeon, en, (-dx / dist) * en.speed * 0.7 * dt, (-dz / dist) * en.speed * 0.7 * dt, en.radius);
            moving = true;
          }
          if (dist <= cfg.attackRange && en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            const speed = 13.5;
            const vx = (dx / dist) * speed;
            const vz = (dz / dist) * speed;
            this._spawnProjectile({
              x: en.x,
              z: en.z,
              vx,
              vz,
              damage: en.damage,
              isEnemy: true,
              life: 1.4,
            });
            this.net.broadcast({ type: 'event', kind: 'arrow', x: en.x, z: en.z, vx, vz, enemy: true });
          }
        } else {
          // Melee / Boss
          if (dist > cfg.attackRange) {
            moveWithSlide(this.dungeon, en, (dx / dist) * en.speed * dt, (dz / dist) * en.speed * dt, en.radius);
            moving = true;
          } else if (en.attackCd <= 0) {
            en.attackCd = cfg.attackCooldown;
            if (en.isBoss) {
              // Boss AoE seismic slam
              this._spawnRingVfx(en.x, en.z, 0xff4c24, cfg.slamRadius);
              sfx.explode();
              this.screenShake = Math.max(this.screenShake, 0.3);
              this.net.broadcast({ type: 'event', kind: 'explode', x: en.x, z: en.z });
              alivePlayers.forEach((p) => {
                if (Math.hypot(p.x - en.x, p.z - en.z) <= cfg.slamRadius) {
                  this._damagePlayer(p, en.damage, en);
                }
              });
            } else {
              this._damagePlayer(target, en.damage, en);
            }
          }
        }
      }

      en.visual.root.position.set(en.x, 0, en.z);
      en.visual.root.rotation.y = en.rotY;
      en.visual.setFlash(en.flashTimer > 0, en.fuseTimer > 0 ? en.fuseTimer / (cfg.fuseTime || 1) : 0);
      en.visual.animate(this.elapsed, moving);
    }

    this.ui.updateBossBar(activeBoss && activeBoss.aggro ? activeBoss : null);

    // Check portal entry after boss defeat
    if (this.portalOpen && !this.floorCleared) {
      for (const p of alivePlayers) {
        if (Math.hypot(p.x - this.dungeon.portalPos.x, p.z - this.dungeon.portalPos.z) < 1.8) {
          this.floorCleared = true;
          this._grantLocalReward({ floorCleared: true });
          this.net.broadcast({ type: 'reward', floorCleared: true });
          this.net.broadcast({ type: 'event', kind: 'floor_clear' });
          this.ui.showResultModal({
            victory: true,
            floor: this.floor,
            kills: this.runKills,
            emeralds: this.runEmeralds,
            isClient: false,
            onContinue: () => {
              this._loadFloor(this.floor + 1, Math.floor(10000 + Math.random() * 89999));
            },
          });
          break;
        }
      }
    }
  }

  _updateClientVisualEnemies(dt) {
    let activeBoss = null;
    for (const en of this.enemies.values()) {
      const dx = en.tx - en.x;
      const dz = en.tz - en.z;
      en.x += dx * Math.min(1, dt * 13);
      en.z += dz * Math.min(1, dt * 13);
      en.flashTimer = Math.max(0, en.flashTimer - dt);
      en.visual.root.position.set(en.x, 0, en.z);
      en.visual.root.rotation.y = en.rotY;
      en.visual.setFlash(en.flashTimer > 0, en.fuseTimer > 0 ? en.fuseTimer : 0);
      en.visual.animate(this.elapsed, Math.hypot(dx, dz) > 0.04);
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

      let hit = pr.life <= 0;
      const gx = Math.floor(pr.x / 2);
      const gy = Math.floor(pr.z / 2);
      if (!hit && this.dungeon.grid[gy]?.[gx] !== 1) {
        hit = true;
      }

      if (!hit && !pr.visualOnly && this.net.isHost()) {
        if (pr.isEnemy) {
          for (const pl of this.players.values()) {
            if (!pl.dead && Math.hypot(pl.x - pr.x, pl.z - pr.z) < 0.7) {
              this._damagePlayer(pl, pr.damage);
              hit = true;
              break;
            }
          }
        } else {
          const owner = this.players.get(pr.ownerId);
          for (const en of this.enemies.values()) {
            if (en.hp > 0 && Math.hypot(en.x - pr.x, en.z - pr.z) < en.radius + 0.45) {
              const isCrit = owner && Math.random() < (owner.stats.critChance || 0);
              const dmg = Math.round(pr.damage * (isCrit ? 2.0 : 1.0));
              const len = Math.hypot(pr.vx, pr.vz) || 1;
              this._damageEnemy(en, dmg, owner, isCrit, pr.vx / len, pr.vz / len, 0.35);
              hit = true;
              break;
            }
          }
        }
      }

      if (hit) {
        this.worldGroup.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const fx = this.vfx[i];
      fx.age += dt;
      const p = fx.age / fx.maxAge;
      if (p >= 1) {
        this.worldGroup.remove(fx.mesh);
        this.vfx.splice(i, 1);
        continue;
      }
      if (fx.type === 'slash') {
        fx.mesh.material.opacity = 0.78 * (1 - p);
        fx.mesh.scale.setScalar(0.85 + p * 0.32);
      } else if (fx.type === 'ring') {
        fx.mesh.scale.setScalar(1 + p * fx.maxScale);
        fx.mesh.material.opacity = 0.85 * (1 - p);
      }
    }
  }

  _updateNetworkSync(dt) {
    if (!this.net.isOnline()) return;
    this.netSyncTimer += dt;
    if (this.netSyncTimer < 0.055) return; // ~18 Hz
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
        })),
        enemies: [...this.enemies.values()].map((e) => ({
          id: e.id,
          t: e.type,
          x: Number(e.x.toFixed(2)),
          z: Number(e.z.toFixed(2)),
          r: Number(e.rotY.toFixed(2)),
          hp: Math.ceil(e.hp),
          mhp: e.maxHp,
          ft: Number(e.fuseTimer.toFixed(2)),
        })),
        chests: [...this.chests.values()].map((c) => ({ id: c.id, o: c.opened })),
      });
    }
  }

  _loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    // Flicker dungeon torches
    if (this.dungeonVisuals) {
      this.dungeonVisuals.torchFlames.forEach((tf) => {
        const s = 0.88 + Math.sin(this.elapsed * 11 + tf.phase) * 0.16;
        tf.mesh.scale.set(s, s * 1.15, s);
      });
      this.dungeonVisuals.torchLights.forEach((tl) => {
        tl.light.intensity = tl.base + Math.sin(this.elapsed * 9 + tl.phase) * 0.55;
      });
    }

    this._updateLocalPlayer(dt);
    this._updateRemotePlayers(dt);

    if (this.started) {
      if (this.net.isHost()) {
        this._updateAuthoritativeWorld(dt);
      } else {
        this._updateClientVisualEnemies(dt);
      }
      this._updateProjectilesAndVfx(dt);
      this._updateNetworkSync(dt);
    }

    // Smooth isometric camera follow
    const me = this.getLocalPlayer();
    if (me) {
      this.camTarget.x += (me.x - this.camTarget.x) * Math.min(1, dt * 7);
      this.camTarget.z += (me.z - this.camTarget.z) * Math.min(1, dt * 7);
      let sx = 0;
      let sz = 0;
      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 1.6);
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

      const objective = this.portalOpen
        ? 'Boss 已擊敗！前往翡翠傳送門進入下一層'
        : `剩餘敵人 ${this.enemies.size} 隻 · 擊倒紅石魔像王`;

      this.ui.updateHud(this.save, me.hp, me.maxHp, this.floor, this.dungeon.biome.name, objective, {
        art0: me.artCd[0],
        art1: me.artCd[1],
        potion: me.potionCd,
        roll: me.rollCd,
      });

      this.ui.drawMinimap(
        this.dungeon,
        [...this.players.values()],
        [...this.enemies.values()],
        [...this.chests.values()],
        this.portalOpen
      );
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__voxelDungeons = new VoxelDungeonsGame();
});
