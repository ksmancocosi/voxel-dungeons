import {
  ARTIFACTS,
  CONSUMABLES,
  DIFFICULTY_LIST,
  ENCHANTMENTS,
  ENEMY_ROLES,
  ENEMY_TYPES,
  EQUIP_SLOTS,
  PLAYER_COLORS,
  RARITIES,
  SLOT_META,
  WEAPON_CATEGORIES,
  formatNum,
  getDifficultyConfig,
} from './config.js';
import {
  buyConsumable,
  buyMysteryBox,
  buyMythicBox,
  buyWeaponBox,
  computePlayerStats,
  createStarterSave,
  exportSaveCode,
  forgeUpgradeItem,
  getEquippedItem,
  getForgeInfo,
  getRerollInfo,
  getShopBoxPrices,
  getTemplate,
  importSaveCode,
  meetsLootFilter,
  rerollItemEnchants,
  salvageItem,
  upgradeItemEnchant,
  writeLocalSave,
  xpNeededForLevel,
} from './storage.js';
import { STORY_CHAPTERS, STORY_SPEAKERS, renderSpeakerPortrait } from './story.js';
import { sfx } from './audio.js';

export class UIManager {
  constructor(actions) {
    this.actions = actions;
    this.activeTab = 'weapon';
    this.storyQueue = [];
    this.storyIndex = 0;
    this.storyOnDone = null;
    this.typeTimer = null;
    this.currentFullLine = '';
    this.isTyping = false;
    this.portraitCache = new Map();

    this.el = {
      titleOverlay: document.getElementById('title-overlay'),
      inputHeroName: document.getElementById('input-hero-name'),
      titleSummary: document.getElementById('title-save-summary'),
      selectTitleDiff: document.getElementById('select-title-diff'),
      titleDiffStats: document.getElementById('title-diff-stats'),
      hudLevel: document.getElementById('hud-level'),
      hudName: document.getElementById('hud-name'),
      hudPower: document.getElementById('hud-power'),
      hudHpFill: document.getElementById('hud-hp-fill'),
      hudHpText: document.getElementById('hud-hp-text'),
      hudXpFill: document.getElementById('hud-xp-fill'),
      hudEmeralds: document.getElementById('hud-emeralds'),
      hudEnch: document.getElementById('hud-ench'),
      hudDiffPill: document.getElementById('hud-diff-pill'),
      hudRoomPill: document.getElementById('hud-room-pill'),
      hudFloor: document.getElementById('hud-floor'),
      hudObjective: document.getElementById('hud-objective'),
      bossBar: document.getElementById('boss-bar'),
      bossName: document.getElementById('boss-name'),
      bossHpNum: document.getElementById('boss-hp-num'),
      bossHpFill: document.getElementById('boss-hp-fill'),
      floatingLayer: document.getElementById('floating-layer'),
      toastStack: document.getElementById('toast-stack'),
      lootFeed: document.getElementById('loot-feed'),
      minimap: document.getElementById('minimap-canvas'),
      squadList: document.getElementById('squad-list'),
      dlgBag: document.getElementById('dlg-bag'),
      dlgStory: document.getElementById('dlg-story'),
      dlgSave: document.getElementById('dlg-save'),
      dlgCoop: document.getElementById('dlg-coop'),
      dlgDiff: document.getElementById('dlg-diff'),
      diffGrid: document.getElementById('diff-grid'),
      dlgResult: document.getElementById('dlg-result'),
      bagStats: document.getElementById('bag-stats-bar'),
      lootFilterBar: document.getElementById('loot-filter-bar'),
      equippedLoadout: document.getElementById('equipped-loadout'),
      bagContent: document.getElementById('bag-content'),
      storyJournalContent: document.getElementById('story-journal-content'),
      storyBox: document.getElementById('story-box'),
      storyPortrait: document.getElementById('story-portrait'),
      storySpeaker: document.getElementById('story-speaker'),
      storyRole: document.getElementById('story-role'),
      storyProgress: document.getElementById('story-progress'),
      storyLine: document.getElementById('story-line'),
      saveCodeOut: document.getElementById('save-code-out'),
      saveCodeIn: document.getElementById('save-code-in'),
      coopStatusBox: document.getElementById('coop-status-box'),
      coopActivePanel: document.getElementById('coop-active-panel'),
      coopSetupPanel: document.getElementById('coop-setup-panel'),
      coopRoomCode: document.getElementById('coop-room-code'),
      inputRoomCode: document.getElementById('input-room-code'),
      resultTitle: document.getElementById('dlg-result-title'),
      resultDesc: document.getElementById('result-desc'),
      resultStats: document.getElementById('result-stats'),
      btnResultPrimary: document.getElementById('btn-result-primary'),
      btnMute: document.getElementById('btn-mute'),
      art0Ico: document.getElementById('art-0-ico'),
      art1Ico: document.getElementById('art-1-ico'),
      art2Ico: document.getElementById('art-2-ico'),
      art0Cd: document.getElementById('art-0-cd'),
      art1Cd: document.getElementById('art-1-cd'),
      art2Cd: document.getElementById('art-2-cd'),
      itemIco: document.getElementById('item-ico'),
      itemQty: document.getElementById('item-qty'),
      itemCd: document.getElementById('item-cd'),
      potionCd: document.getElementById('potion-cd'),
      rollCd: document.getElementById('roll-cd'),
    };

    this._initDifficultySelect();
    this._installDialogLightDismissFallback();
    this._bindButtons();
  }

  _initDifficultySelect() {
    if (!this.el.selectTitleDiff) return;
    this.el.selectTitleDiff.innerHTML = DIFFICULTY_LIST.map(
      (d) => `<option value="${d.id}">${d.label}（裝力 ${formatNum(d.lootPowerMult)}×）</option>`
    ).join('');
  }

  _syncDifficultyPreview(diffId) {
    const d = getDifficultyConfig(diffId);
    if (this.el.selectTitleDiff) this.el.selectTitleDiff.value = d.id;
    if (this.el.titleDiffStats) {
      const enchTxt = d.preEnchantTier > 0 ? ` · 預醒★${d.preEnchantTier}` : '';
      this.el.titleDiffStats.innerHTML = `<strong style="color:${d.color}">${d.label}</strong>：怪血 ${formatNum(d.hpMult)}× · 怪攻 ${formatNum(d.dmgMult)}× · 裝力 ${formatNum(d.lootPowerMult)}× · 精英 ${Math.round(d.eliteChance * 100)}%${enchTxt}`;
    }
  }

  _installDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    }
  }

  _bindButtons() {
    document.getElementById('btn-start-solo').addEventListener('click', () => {
      sfx.click();
      this._commitHeroProfile();
      this.hideTitle();
      this.actions.onStartSolo();
    });

    document.getElementById('btn-title-coop').addEventListener('click', () => {
      sfx.click();
      this._commitHeroProfile();
      this.openCoop();
    });

    document.getElementById('btn-title-save').addEventListener('click', () => {
      sfx.click();
      this.openSave();
    });

    // Title difficulty selector controls (select + prev/next buttons)
    const stepDiff = (delta) => {
      const curId = this.actions.getDifficulty?.() || this.actions.getSave().difficulty || 'normal';
      const idx = Math.max(0, DIFFICULTY_LIST.findIndex((d) => d.id === curId));
      const next = DIFFICULTY_LIST[Math.max(0, Math.min(DIFFICULTY_LIST.length - 1, idx + delta))];
      if (next && next.id !== curId) {
        sfx.click();
        this.actions.onChangeDifficulty?.(next.id);
      }
    };
    document.getElementById('btn-diff-prev')?.addEventListener('click', () => stepDiff(-1));
    document.getElementById('btn-diff-next')?.addEventListener('click', () => stepDiff(1));
    this.el.selectTitleDiff?.addEventListener('change', () => {
      sfx.click();
      this.actions.onChangeDifficulty?.(this.el.selectTitleDiff.value);
    });
    this.el.hudDiffPill?.addEventListener('click', () => {
      sfx.click();
      this.openDifficultyModal();
    });

    document.querySelectorAll('.swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        const idx = Number(btn.dataset.color) || 0;
        this.setSelectedColor(idx);
        this.actions.onUpdateProfile(this.el.inputHeroName.value, idx);
      });
    });

    this.el.inputHeroName.addEventListener('change', () => this._commitHeroProfile());

    document.getElementById('btn-open-bag').addEventListener('click', () => {
      sfx.click();
      this.openBag();
    });

    document.getElementById('btn-open-story').addEventListener('click', () => {
      sfx.click();
      this.openStoryJournal();
    });

    document.getElementById('btn-open-coop').addEventListener('click', () => {
      sfx.click();
      this.openCoop();
    });

    document.getElementById('btn-open-save').addEventListener('click', () => {
      sfx.click();
      this.openSave();
    });

    this.el.btnMute.addEventListener('click', () => this.actions.onToggleMute());

    document.getElementById('btn-fullscreen').addEventListener('click', () => {
      sfx.click();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {
          this.toast('瀏覽器不支援直接全螢幕，可「加到主畫面」全螢幕遊玩');
        });
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // Story dialogue controls
    document.getElementById('btn-story-next').addEventListener('click', () => {
      sfx.click();
      this.advanceStory();
    });
    document.getElementById('btn-story-skip').addEventListener('click', () => {
      sfx.click();
      this.closeStory();
    });
    this.el.storyBox.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      this.advanceStory();
    });

    // Bag tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        this.switchBagTab(btn.dataset.tab);
      });
    });

    // Save code buttons
    document.getElementById('btn-copy-save').addEventListener('click', async () => {
      sfx.click();
      const code = this.el.saveCodeOut.value;
      try {
        await navigator.clipboard.writeText(code);
        this.toast('存檔碼已複製！可貼到 LINE 記事本備份', 'good');
      } catch {
        this.el.saveCodeOut.select();
        document.execCommand('copy');
        this.toast('存檔碼已選取複製', 'good');
      }
    });

    document.getElementById('btn-download-save').addEventListener('click', () => {
      sfx.click();
      const save = this.actions.getSave();
      const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `voxel-dungeons-lv${save.level}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.toast('已下載 .json 存檔備份', 'good');
    });

    document.getElementById('btn-import-save').addEventListener('click', () => {
      sfx.click();
      const raw = this.el.saveCodeIn.value;
      if (!raw.trim()) {
        this.toast('請先貼上存檔碼', 'warn');
        return;
      }
      try {
        const imported = importSaveCode(raw);
        writeLocalSave(imported);
        this.actions.onApplySave(imported);
        this.el.saveCodeIn.value = '';
        this.el.saveCodeOut.value = exportSaveCode(imported);
        this.toast(`存檔匯入成功！歡迎回來，${imported.name} (Lv.${imported.level})`, 'good');
      } catch (err) {
        this.toast(err.message || '存檔碼無效', 'warn');
      }
    });

    document.getElementById('input-import-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const imported = importSaveCode(text);
        writeLocalSave(imported);
        this.actions.onApplySave(imported);
        this.el.saveCodeOut.value = exportSaveCode(imported);
        this.toast(`已從檔案還原 ${imported.name} (Lv.${imported.level})`, 'good');
      } catch (err) {
        this.toast(err.message || '檔案格式錯誤', 'warn');
      }
      e.target.value = '';
    });

    document.getElementById('btn-reset-save').addEventListener('click', () => {
      if (!window.confirm('確定要清空本機存檔並從 Lv.1 重新開始嗎？建議先複製存檔碼備份！')) return;
      const fresh = createStarterSave(this.el.inputHeroName.value || '方塊勇者');
      writeLocalSave(fresh);
      this.actions.onApplySave(fresh);
      this.el.saveCodeOut.value = exportSaveCode(fresh);
      this.toast('已重置為全新角色存檔', 'warn');
    });

    // Co-op buttons
    document.getElementById('btn-host-room').addEventListener('click', async () => {
      sfx.click();
      this._commitHeroProfile();
      await this.actions.onHostRoom();
    });

    document.getElementById('btn-join-room').addEventListener('click', async () => {
      sfx.click();
      this._commitHeroProfile();
      await this.actions.onJoinRoom(this.el.inputRoomCode.value);
    });

    document.getElementById('btn-copy-invite').addEventListener('click', async () => {
      sfx.click();
      const code = this.el.coopRoomCode.textContent;
      const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
      try {
        await navigator.clipboard.writeText(url);
        this.toast(`邀請連結已複製（房號 ${code}），丟給朋友點開就能連！`, 'good');
      } catch {
        this.toast(`房號：${code}（可手動分享網址）`);
      }
    });

    document.getElementById('btn-leave-room').addEventListener('click', () => {
      sfx.click();
      this.actions.onLeaveRoom();
    });

    document.getElementById('btn-result-bag').addEventListener('click', () => {
      sfx.click();
      this.el.dlgResult.close();
      this.openBag();
    });
  }

  _commitHeroProfile() {
    const activeSwatch = document.querySelector('.swatch.active');
    const colorIdx = Number(activeSwatch?.dataset.color) || 0;
    this.actions.onUpdateProfile(this.el.inputHeroName.value, colorIdx);
  }

  setSelectedColor(idx) {
    document.querySelectorAll('.swatch').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.color) === idx);
    });
  }

  syncTitleProfile(save, inviteRoom = '') {
    this.el.inputHeroName.value = save.name;
    this.setSelectedColor(save.colorIdx);
    this._syncDifficultyPreview(this.actions.getDifficulty?.() || save.difficulty || 'normal');
    const stats = computePlayerStats(save);
    let summary = `本機存檔：Lv.${save.level} · 戰力 ${formatNum(stats.powerScore)} · 綠寶石 ${formatNum(save.emeralds)} · 進度第 ${save.highestFloor} 章`;
    if (inviteRoom) {
      this.el.inputRoomCode.value = inviteRoom;
      const ua = navigator.userAgent || '';
      const isInApp = /Line\/|FBAN|FBAV|Instagram/i.test(ua);
      summary += isInApp
        ? ` ｜ ⚠️ 偵測到 LINE/App 內建瀏覽器，請點右上「使用預設瀏覽器開啟（Chrome/Safari）」再加入房間 #${inviteRoom}！`
        : ` ｜ 偵測到邀請房號 #${inviteRoom}，點「🚀 立即加入戰局」直接連線！`;
      setTimeout(() => {
        if (!this.el.dlgCoop.open) this.openCoop();
      }, 260);
    }
    this.el.titleSummary.textContent = summary;
  }

  openDifficultyModal() {
    if (!this.el.dlgDiff || !this.el.diffGrid) return;
    const curId = this.actions.getDifficulty?.() || this.actions.getSave().difficulty || 'normal';
    this.el.diffGrid.innerHTML = DIFFICULTY_LIST.map((d) => {
      const active = d.id === curId;
      const preStr = d.preEnchantTier > 0 ? ` · 預醒★${d.preEnchantTier}` : '';
      return `
        <button type="button" class="diff-card ${active ? 'active' : ''}" data-pick-diff="${d.id}">
          <div class="diff-card-head">
            <span style="color:${d.color}">${d.label}</span>
            <span>${active ? '✅ 目前' : `裝力 ${formatNum(d.lootPowerMult)}×`}</span>
          </div>
          <div class="diff-card-meta">怪血 <strong>${formatNum(d.hpMult)}×</strong> · 怪攻 <strong>${formatNum(d.dmgMult)}×</strong> · 護甲 +${Math.round(d.armorBonus * 100)}%</div>
          <div class="diff-card-meta">精英 ${Math.round(d.eliteChance * 100)}% · 獎勵 ${formatNum(d.rewardMult)}×${preStr}</div>
        </button>
      `;
    }).join('');

    this.el.diffGrid.querySelectorAll('[data-pick-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        const picked = btn.dataset.pickDiff;
        this.el.dlgDiff.close();
        this.actions.onChangeDifficulty?.(picked);
      });
    });

    if (!this.el.dlgDiff.open) this.el.dlgDiff.showModal();
  }

  hideTitle() {
    this.el.titleOverlay.classList.add('hidden');
  }

  switchBagTab(tab) {
    this.activeTab = tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.renderBag(this.actions.getSave());
  }

  openBag() {
    this.renderBag(this.actions.getSave());
    if (!this.el.dlgBag.open) this.el.dlgBag.showModal();
  }

  openStoryJournal() {
    const save = this.actions.getSave();
    const cleared = new Set(save.story?.clearedChapters || []);
    this.el.storyJournalContent.innerHTML = STORY_CHAPTERS.map((ch) => {
      const isCleared = cleared.has(ch.floor);
      const isUnlocked = ch.floor <= Math.max(save.highestFloor, this.actions.getFloor());
      const badge = isCleared ? '✅ 已通關' : isUnlocked ? '🔥 進行中' : '🔒 未解鎖';
      return `
        <article class="chapter-card ${isCleared ? 'cleared' : isUnlocked ? 'unlocked' : ''}">
          <div class="chapter-top">
            <strong>${ch.chapterTitle}</strong>
            <span class="chapter-badge ${isCleared ? 'done' : ''}">${badge}</span>
          </div>
          <p class="item-meta">${isUnlocked ? ch.summary : '繼續深入地牢以揭開本章真相...'}</p>
          ${
            isUnlocked
              ? `<div class="btn-row"><button class="ghost-btn sm" type="button" data-replay-ch="${ch.floor}">▶ 重播本章開場劇情</button></div>`
              : ''
          }
        </article>
      `;
    }).join('');

    this.el.storyJournalContent.querySelectorAll('[data-replay-ch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        const ch = STORY_CHAPTERS.find((c) => c.floor === Number(btn.dataset.replayCh));
        this.el.dlgStory.close();
        if (ch) this.playStory(ch.intro);
      });
    });

    if (!this.el.dlgStory.open) this.el.dlgStory.showModal();
  }

  // Typewriter Story Dialogue Banner
  playStory(lines, onDone = null) {
    if (!Array.isArray(lines) || lines.length === 0) {
      onDone?.();
      return;
    }
    this.storyQueue = lines;
    this.storyIndex = 0;
    this.storyOnDone = onDone;
    this.el.storyBox.classList.remove('hidden');
    this._renderStoryLine();
  }

  _getPortraitUrl(speakerId) {
    const save = this.actions.getSave();
    const heroHex = `#${(PLAYER_COLORS[save.colorIdx % PLAYER_COLORS.length]?.tunic ?? 0x3a8f63)
      .toString(16)
      .padStart(6, '0')}`;
    const key = speakerId === 'hero' ? `hero_${heroHex}` : speakerId;
    if (!this.portraitCache.has(key)) {
      this.portraitCache.set(key, renderSpeakerPortrait(speakerId, heroHex));
    }
    return this.portraitCache.get(key);
  }

  _renderStoryLine() {
    clearInterval(this.typeTimer);
    const entry = this.storyQueue[this.storyIndex];
    if (!entry) {
      this.closeStory();
      return;
    }
    const sp = STORY_SPEAKERS[entry.speaker] || STORY_SPEAKERS.hero;
    const save = this.actions.getSave();
    this.el.storyPortrait.src = this._getPortraitUrl(entry.speaker);
    this.el.storySpeaker.textContent = entry.speaker === 'hero' ? save.name : sp.name;
    this.el.storyRole.textContent = sp.title;
    this.el.storyProgress.textContent = `${this.storyIndex + 1} / ${this.storyQueue.length}`;

    this.currentFullLine = entry.text;
    this.isTyping = true;
    this.el.storyLine.textContent = '';
    let i = 0;
    this.typeTimer = setInterval(() => {
      i += 2;
      if (i >= this.currentFullLine.length) {
        this.el.storyLine.textContent = this.currentFullLine;
        this.isTyping = false;
        clearInterval(this.typeTimer);
      } else {
        this.el.storyLine.textContent = this.currentFullLine.slice(0, i);
      }
    }, 24);
  }

  advanceStory() {
    if (this.isTyping) {
      clearInterval(this.typeTimer);
      this.el.storyLine.textContent = this.currentFullLine;
      this.isTyping = false;
      return;
    }
    this.storyIndex += 1;
    if (this.storyIndex >= this.storyQueue.length) {
      this.closeStory();
    } else {
      this._renderStoryLine();
    }
  }

  closeStory() {
    clearInterval(this.typeTimer);
    this.isTyping = false;
    this.storyQueue = [];
    this.el.storyBox.classList.add('hidden');
    const cb = this.storyOnDone;
    this.storyOnDone = null;
    cb?.();
  }

  openSave() {
    const save = this.actions.getSave();
    this.el.saveCodeOut.value = exportSaveCode(save);
    if (!this.el.dlgSave.open) this.el.dlgSave.showModal();
  }

  openCoop() {
    if (!this.el.dlgCoop.open) this.el.dlgCoop.showModal();
  }

  closeAllDialogs() {
    [this.el.dlgBag, this.el.dlgStory, this.el.dlgSave, this.el.dlgCoop, this.el.dlgDiff, this.el.dlgResult].forEach((d) => {
      if (d?.open) d.close();
    });
  }

  toast(msg, tone = '') {
    while (this.el.toastStack.children.length >= 2) {
      this.el.toastStack.firstElementChild?.remove();
    }
    const node = document.createElement('div');
    node.className = `toast ${tone}`;
    node.textContent = msg;
    this.el.toastStack.appendChild(node);
    setTimeout(() => node.remove(), 1900);
  }

  lootNotice(msg, kind = 'common') {
    if (!this.el.lootFeed) return;
    while (this.el.lootFeed.children.length >= 2) {
      this.el.lootFeed.firstElementChild?.remove();
    }
    const node = document.createElement('div');
    node.className = `loot-pill ${kind}`;
    node.textContent = msg;
    this.el.lootFeed.appendChild(node);
    setTimeout(() => node.remove(), 1650);
  }

  updateHud(save, hp, maxHp, floor, biomeName, objective, cooldowns, diffCfg = null) {
    const stats = computePlayerStats(save);
    const dCfg = diffCfg || getDifficultyConfig(this.actions.getDifficulty?.() || save.difficulty);
    this.el.hudLevel.textContent = `Lv.${save.level}`;
    this.el.hudName.textContent = save.name;
    this.el.hudPower.textContent = `戰力 ${formatNum(stats.powerScore)}`;

    const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
    this.el.hudHpFill.style.width = `${hpPct}%`;
    this.el.hudHpText.textContent = `${formatNum(Math.ceil(hp))} / ${formatNum(Math.ceil(maxHp))}`;

    const need = xpNeededForLevel(save.level);
    this.el.hudXpFill.style.width = `${Math.min(100, (save.xp / need) * 100)}%`;

    this.el.hudEmeralds.textContent = formatNum(save.emeralds);
    this.el.hudEnch.textContent = save.enchantPoints;
    if (this.el.hudDiffPill) {
      this.el.hudDiffPill.textContent = `🔥 ${dCfg.shortLabel}`;
      this.el.hudDiffPill.style.color = dCfg.color;
      this.el.hudDiffPill.style.borderColor = dCfg.color;
    }
    this.el.hudFloor.textContent = `[${dCfg.shortLabel}] 第 ${floor} 層 · ${biomeName}`;
    this.el.hudObjective.textContent = objective;
    this.el.btnMute.textContent = save.muted ? '🔇' : '🔊';

    const art0 = ARTIFACTS[save.equipped.artifacts[0]] || ARTIFACTS.totem;
    const art1 = ARTIFACTS[save.equipped.artifacts[1]] || ARTIFACTS.shockwave;
    const art2 = ARTIFACTS[save.equipped.artifacts[2]] || ARTIFACTS.frost_nova;
    this.el.art0Ico.textContent = art0.icon;
    this.el.art1Ico.textContent = art1.icon;
    this.el.art2Ico.textContent = art2.icon;

    const activeCons = CONSUMABLES[save.equipped.activeConsumable] || CONSUMABLES.bomb;
    this.el.itemIco.textContent = activeCons.icon;
    this.el.itemQty.textContent = save.consumables?.[activeCons.id] || 0;

    const setCd = (el, val) => {
      if (val > 0.05) {
        el.textContent = val >= 1 ? Math.ceil(val) : val.toFixed(1);
        el.classList.add('active');
      } else {
        el.textContent = '';
        el.classList.remove('active');
      }
    };

    if (cooldowns) {
      setCd(this.el.art0Cd, cooldowns.art0);
      setCd(this.el.art1Cd, cooldowns.art1);
      setCd(this.el.art2Cd, cooldowns.art2);
      setCd(this.el.itemCd, cooldowns.item);
      setCd(this.el.potionCd, cooldowns.potion);
      setCd(this.el.rollCd, cooldowns.roll);
    }
  }

  updateCoopStatus(mode, roomCode, squadMembers) {
    if (mode === 'solo') {
      this.el.hudRoomPill.textContent = '單人離線';
      this.el.hudRoomPill.classList.remove('online');
      this.el.coopActivePanel.classList.add('hidden');
      this.el.coopSetupPanel.classList.remove('hidden');
      this.el.coopStatusBox.innerHTML =
        '目前為 <strong>單人模式</strong>。你可以當房主產生 4 位數房號，或輸入朋友房號直接加入（最多 4 人）。';
    } else {
      const role = mode === 'host' ? '房主' : '隊友';
      this.el.hudRoomPill.textContent = `${role} #${roomCode} (${squadMembers.length}人)`;
      this.el.hudRoomPill.classList.add('online');
      this.el.coopRoomCode.textContent = roomCode;
      this.el.coopActivePanel.classList.remove('hidden');
      this.el.coopSetupPanel.classList.add('hidden');
      this.el.coopStatusBox.innerHTML =
        mode === 'host'
          ? `已開啟房間 <strong>#${roomCode}</strong>（你是房主）。目前線上有 <strong>${squadMembers.length}</strong> 位勇者。`
          : `已連線至房間 <strong>#${roomCode}</strong>。裝備與綠寶石會自動存入你的手機本機存檔。`;
    }

    this.el.squadList.innerHTML = squadMembers
      .map((m) => {
        const hex = (PLAYER_COLORS[m.colorIdx % PLAYER_COLORS.length]?.tunic ?? 0x3a8f63)
          .toString(16)
          .padStart(6, '0');
        return `<div class="squad-chip"><span class="squad-dot" style="background:#${hex}"></span><span>${m.name}</span><span>${formatNum(Math.max(0, Math.ceil(m.hp)))}♥</span></div>`;
      })
      .join('');
  }

  updateBossBar(boss) {
    if (!boss || boss.hp <= 0) {
      this.el.bossBar.classList.add('hidden');
      return;
    }
    this.el.bossBar.classList.remove('hidden');
    this.el.bossName.textContent = boss.name;
    this.el.bossHpNum.textContent = `${formatNum(Math.ceil(boss.hp))} / ${formatNum(boss.maxHp)}`;
    this.el.bossHpFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
  }

  spawnFloatingText(screenX, screenY, text, cls = '') {
    const span = document.createElement('span');
    span.className = `float-num ${cls}`;
    span.textContent = text;
    span.style.left = `${screenX}px`;
    span.style.top = `${screenY}px`;
    this.el.floatingLayer.appendChild(span);
    setTimeout(() => span.remove(), 860);
  }

  drawMinimap(dungeon, players, enemies, chests, portalOpen, switches = [], secretOpen = false) {
    const canvas = this.el.minimap;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const sx = w / dungeon.width;
    const sy = h / dungeon.height;

    for (let y = 0; y < dungeon.height; y++) {
      for (let x = 0; x < dungeon.width; x++) {
        const c = dungeon.grid[y][x];
        if (c === 1) ctx.fillStyle = '#524b44';
        else if (c === 2) ctx.fillStyle = '#2d2824';
        else if (c === 4) ctx.fillStyle = '#e0531f';
        else if (c === 5) ctx.fillStyle = '#9e6b3b';
        else if (c === 6) ctx.fillStyle = '#3d6e52';
        else if (c === 7) ctx.fillStyle = secretOpen ? '#f5cb56' : '#c9382b';
        else if (c === 8) ctx.fillStyle = secretOpen ? '#cfa036' : '#5e4b20';
        else continue;
        ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
      }
    }

    // Rune switches (bright cyan until activated, then green)
    switches.forEach((sw) => {
      ctx.fillStyle = sw.activated ? '#42f595' : '#47d4ff';
      ctx.fillRect((sw.x / 2) * sx - 2.5, (sw.z / 2) * sy - 2.5, 5, 5);
    });

    const vaultPill = document.getElementById('vault-pill');
    if (vaultPill && switches.length > 0) {
      const done = switches.filter((s) => s.activated).length;
      const nextText = secretOpen ? '✨ 黃金祕境開' : `⚡ 機關 ${done}/${switches.length}`;
      if (vaultPill.textContent !== nextText) vaultPill.textContent = nextText;
      vaultPill.classList.toggle('open', Boolean(secretOpen));
    }

    chests.forEach((ch) => {
      if (ch.opened) return;
      ctx.fillStyle = ch.tier === 'vault_mythic' ? '#ff4a5e' : '#f5c242';
      const sz = ch.tier?.startsWith('vault') ? 4.5 : 3.2;
      ctx.fillRect((ch.x / 2) * sx - sz / 2, (ch.z / 2) * sy - sz / 2, sz, sz);
    });

    if (portalOpen) {
      ctx.fillStyle = '#38ff95';
      ctx.fillRect((dungeon.portalPos.x / 2) * sx - 3, (dungeon.portalPos.z / 2) * sy - 3, 6, 6);
    }

    enemies.forEach((en) => {
      if (en.hp <= 0) return;
      const cfg = ENEMY_TYPES[en.type];
      const role = cfg ? ENEMY_ROLES[cfg.role] : null;
      ctx.fillStyle = en.isBoss ? '#ff3b1f' : role?.mapColor || '#d96b59';
      const isSpecial = Boolean(cfg?.healer || cfg?.summoner || cfg?.role === 'tank');
      const sz = en.isBoss ? 5 : isSpecial ? 3.0 : 2.2;
      ctx.fillRect((en.x / 2) * sx - sz / 2, (en.z / 2) * sy - sz / 2, sz, sz);
    });

    players.forEach((pl) => {
      ctx.fillStyle = pl.isLocal ? '#63ffa2' : '#57c4ff';
      ctx.fillRect((pl.x / 2) * sx - 2.5, (pl.z / 2) * sy - 2.5, 5, 5);
    });
  }

  renderBag(save) {
    const stats = computePlayerStats(save);
    const activeDiffId = this.actions.getDifficulty?.() || save.difficulty || 'normal';
    const activeDiff = getDifficultyConfig(activeDiffId);
    const masteryHtml = stats.gearMasteryPct > 0 ? `<span>🔥 精通 <strong>+${stats.gearMasteryPct}%</strong></span>` : '';
    const dodgeHtml = stats.dodgeChance > 0 ? `<span>👻 閃避 <strong>${Math.round(stats.dodgeChance * 100)}%</strong></span>` : '';
    this.el.bagStats.innerHTML = `
      <span>⚔️ 近戰 <strong>${formatNum(stats.meleeDamage)}</strong></span>
      <span>🏹 遠程 <strong>${formatNum(stats.bowDamage)}</strong></span>
      <span>🌪️ 攻速 <strong>${stats.attackSpeed.toFixed(2)}x</strong></span>
      <span>❤️ 血量 <strong>${formatNum(stats.maxHp)}</strong></span>
      <span>🛡️ 減傷 <strong>${Math.round(stats.damageReduction * 100)}%</strong></span>
      <span>💥 暴擊 <strong>${Math.round(stats.critChance * 100)}% (${Math.round((stats.critMult || 2.15) * 100)}%)</strong></span>
      ${dodgeHtml}
      ${masteryHtml}
      <span>💎 <strong>${formatNum(save.emeralds)}</strong></span>
      <span>✨ <strong>${save.enchantPoints}</strong></span>
    `;

    // Loot pickup rarity filter & low-tier auto-salvage controls
    if (this.el.lootFilterBar) {
      const curFilter = RARITIES[save.lootFilter] ? save.lootFilter : 'common';
      const curMode = save.lootFilterMode === 'salvage' ? 'salvage' : 'ignore';
      const filterOpts = [
        { id: 'common', label: '⬜ 全部拾取' },
        { id: 'rare', label: '🟦 藍裝以上' },
        { id: 'unique', label: '🟨 金裝以上' },
        { id: 'mythic', label: '🔴 僅撿紅裝' },
      ];
      const salvageableLow = save.inventory.filter(
        (it) => save.equipped[it.slot] !== it.id && !meetsLootFilter(it.rarity, curFilter)
      );

      this.el.lootFilterBar.innerHTML = `
        <div class="filter-row">
          <span class="filter-label">🎯 拾取裝備等級</span>
          ${filterOpts
            .map(
              (o) =>
                `<button type="button" class="filter-pill ${curFilter === o.id ? `active-${o.id}` : ''}" data-loot-filter="${o.id}">${o.label}</button>`
            )
            .join('')}
        </div>
        ${
          curFilter !== 'common'
            ? `<div class="filter-row">
                <span class="filter-label">低階裝備處理</span>
                <button type="button" class="filter-pill ${curMode === 'ignore' ? 'active-mode' : ''}" data-loot-mode="ignore">🚫 忽略不撿</button>
                <button type="button" class="filter-pill ${curMode === 'salvage' ? 'active-mode' : ''}" data-loot-mode="salvage">♻️ 走過自動拆解換💎</button>
                ${
                  salvageableLow.length > 0
                    ? `<button type="button" class="filter-pill salvage-bulk" id="btn-bulk-salvage-low">♻️ 一鍵拆背包低階 (${salvageableLow.length})</button>`
                    : ''
                }
              </div>`
            : ''
        }
      `;

      this.el.lootFilterBar.querySelectorAll('[data-loot-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.click();
          save.lootFilter = btn.dataset.lootFilter;
          writeLocalSave(save);
          const lbl = filterOpts.find((o) => o.id === save.lootFilter)?.label || '全部拾取';
          this.toast(`拾取設定：${lbl}`, 'good');
          this.renderBag(save);
        });
      });

      this.el.lootFilterBar.querySelectorAll('[data-loot-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.click();
          save.lootFilterMode = btn.dataset.lootMode;
          writeLocalSave(save);
          this.toast(
            save.lootFilterMode === 'salvage' ? '低階裝備走過將自動拆解換綠寶石！' : '低階裝備將留在地上不拾取',
            'good'
          );
          this.renderBag(save);
        });
      });

      document.getElementById('btn-bulk-salvage-low')?.addEventListener('click', () => {
        const targets = save.inventory
          .filter((it) => save.equipped[it.slot] !== it.id && !meetsLootFilter(it.rarity, curFilter))
          .map((it) => it.id);
        let totalEm = 0;
        let totalPts = 0;
        let count = 0;
        targets.forEach((id) => {
          const res = salvageItem(save, id);
          if (res.ok) {
            totalEm += res.emeraldGain;
            totalPts += res.pointRefund;
            count += 1;
          }
        });
        if (count > 0) {
          sfx.emerald();
          this.actions.onEquipmentChanged();
          this.renderBag(save);
          const ptNote = totalPts > 0 ? `、返還 ${totalPts}✨` : '';
          this.toast(`已拆解 ${count} 件低階裝備，獲得 +${totalEm}💎${ptNote}！`, 'good');
        }
      });
    }

    // 6-slot equipped strip
    this.el.equippedLoadout.innerHTML = EQUIP_SLOTS.map((slot) => {
      const item = getEquippedItem(save, slot);
      const meta = SLOT_META[slot];
      return `
        <button type="button" class="loadout-slot" data-jump-slot="${slot}">
          <span class="slot-tag">${meta.icon} ${meta.label}</span>
          <span class="slot-val rarity-${item?.rarity || 'common'}">${item?.name || '空'}</span>
        </button>
      `;
    }).join('');

    this.el.equippedLoadout.querySelectorAll('[data-jump-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        this.switchBagTab(btn.dataset.jumpSlot);
      });
    });

    // Tab: Consumables & Emerald Supply Shop
    if (this.activeTab === 'items') {
      const floor = Math.max(1, Math.floor(Number(this.actions.getFloor()) || 1));
      const targetFloor = floor;
      const prices = getShopBoxPrices(targetFloor, activeDiffId);
      const cards = Object.values(CONSUMABLES).map((c) => {
        const qty = save.consumables?.[c.id] || 0;
        const isSelected = save.equipped.activeConsumable === c.id;
        return `
          <article class="item-card ${isSelected ? 'equipped' : ''}">
            <div class="item-head">
              <span class="item-name">${c.icon} ${c.name}</span>
              <span class="item-power">持有 ${qty} 個</span>
            </div>
            <p class="item-meta">${c.desc}</p>
            <div class="item-actions">
              <button class="primary-btn sm" type="button" data-select-cons="${c.id}">
                ${isSelected ? '✅ 快捷中' : '設為快捷鍵'}
              </button>
              <button class="secondary-btn sm" type="button" data-buy-cons="${c.id}">
                購買 (${c.price}💎)
              </button>
            </div>
          </article>
        `;
      });

      cards.push(`
        <article class="item-card">
          <div class="item-head">
            <span class="item-name rarity-rare">⚔️ 武器專屬鍛造箱</span>
            <span class="item-power" style="color:${activeDiff.color}">${activeDiff.label} · F${targetFloor}</span>
          </div>
          <p class="item-meta">必定鍛造當前難度【${activeDiff.label}】隨機 9 大類武器（裝力 ${formatNum(activeDiff.lootPowerMult)}×，稀有高階鍛造）。</p>
          <div class="item-actions">
            <button class="primary-btn sm" type="button" id="btn-buy-weapon-box">🔨 鍛造武器 (${formatNum(prices.weapon)}💎)</button>
          </div>
        </article>
      `);

      cards.push(`
        <article class="item-card">
          <div class="item-head">
            <span class="item-name rarity-unique">🎁 巴爾克神秘全裝箱</span>
            <span class="item-power" style="color:${activeDiff.color}">${activeDiff.label} · F${targetFloor}</span>
          </div>
          <p class="item-meta">打造一件【${activeDiff.label}】等級的 6 格神裝（裝力倍率 ${formatNum(activeDiff.lootPowerMult)}×）。</p>
          <div class="item-actions">
            <button class="secondary-btn sm" type="button" id="btn-buy-box">🎲 抽取 (${formatNum(prices.mystery)}💎)</button>
          </div>
        </article>
      `);

      cards.push(`
        <article class="item-card mythic-card">
          <div class="item-head">
            <span class="item-name rarity-mythic">🔴 神話紅裝祭壇箱</span>
            <span class="item-power" style="color:${activeDiff.color}">${activeDiff.label} · 保底金裝</span>
          </div>
          <p class="item-meta">紅石祭壇淬鍊【${activeDiff.label}】終極裝備！最高 28% 機率出稀世神話紅裝，保底獨特金裝！</p>
          <div class="item-actions">
            <button class="danger-btn sm" type="button" id="btn-buy-mythic-box">🔥 祭壇鍛造 (${formatNum(prices.mythic)}💎)</button>
          </div>
        </article>
      `);

      this.el.bagContent.innerHTML = cards.join('');

      this.el.bagContent.querySelectorAll('[data-select-cons]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.click();
          save.equipped.activeConsumable = btn.dataset.selectCons;
          writeLocalSave(save);
          this.renderBag(save);
          this.toast(`快捷道具切換為 ${CONSUMABLES[btn.dataset.selectCons].name}`, 'good');
        });
      });

      this.el.bagContent.querySelectorAll('[data-buy-cons]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = buyConsumable(save, btn.dataset.buyCons);
          if (res.ok) {
            sfx.emerald();
            this.renderBag(save);
            this.toast(`購買了 ${res.def.icon} ${res.def.name} x1`, 'good');
          } else {
            this.toast(res.reason, 'warn');
          }
        });
      });

      document.getElementById('btn-buy-weapon-box')?.addEventListener('click', () => {
        const res = buyWeaponBox(save, floor, activeDiffId);
        if (res.ok) {
          sfx.loot(res.item.rarity);
          this.renderBag(save);
          const rInfo = RARITIES[res.item.rarity];
          const wCat = WEAPON_CATEGORIES[getTemplate('weapon', res.item.templateId)?.category]?.label || '武器';
          this.toast(`鍛造出 [${activeDiff.shortLabel}·${rInfo.label}·${wCat}] ${res.item.name}（力量 ${formatNum(res.item.power)}）！`, res.item.rarity === 'mythic' ? 'warn' : 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });

      document.getElementById('btn-buy-box')?.addEventListener('click', () => {
        const res = buyMysteryBox(save, floor, activeDiffId);
        if (res.ok) {
          sfx.loot(res.item.rarity);
          this.renderBag(save);
          const rInfo = RARITIES[res.item.rarity];
          this.toast(`鍛造出 [${activeDiff.shortLabel}·${rInfo.label}] ${res.item.name}（力量 ${formatNum(res.item.power)}）！`, 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });

      document.getElementById('btn-buy-mythic-box')?.addEventListener('click', () => {
        const res = buyMythicBox(save, floor, activeDiffId);
        if (res.ok) {
          sfx.loot(res.item.rarity);
          this.renderBag(save);
          const rInfo = RARITIES[res.item.rarity];
          const prefix = res.item.rarity === 'mythic' ? '🔴 稀世神話降臨！' : '✨ ';
          this.toast(`${prefix}[${activeDiff.shortLabel}·${rInfo.label}] ${res.item.name}（力量 ${formatNum(res.item.power)}）！`, res.item.rarity === 'mythic' ? 'warn' : 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });
      return;
    }

    // Tab: 3-Slot Artifacts
    if (this.activeTab === 'artifacts') {
      const equippedArts = save.equipped.artifacts;
      this.el.bagContent.innerHTML = Object.values(ARTIFACTS)
        .map((art) => {
          const slotIdx = equippedArts.indexOf(art.id);
          return `
            <article class="item-card ${slotIdx >= 0 ? 'equipped' : ''}">
              <div class="item-head">
                <span class="item-name">${art.icon} ${art.name}</span>
                <span class="item-power">CD ${art.cooldown}s</span>
              </div>
              <p class="item-meta">${art.desc}</p>
              <div class="item-actions">
                ${[0, 1, 2]
                  .map(
                    (s) => `
                  <button class="${slotIdx === s ? 'primary-btn' : 'ghost-btn'} sm" data-equip-art="${art.id}" data-slot="${s}" type="button">
                    ${slotIdx === s ? `✅ 槽 ${s + 1}` : `槽 ${s + 1}`}
                  </button>`
                  )
                  .join('')}
              </div>
            </article>
          `;
        })
        .join('');

      this.el.bagContent.querySelectorAll('[data-equip-art]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.click();
          const artId = btn.dataset.equipArt;
          const slot = Number(btn.dataset.slot);
          const existing = save.equipped.artifacts.indexOf(artId);
          if (existing >= 0 && existing !== slot) {
            save.equipped.artifacts[existing] = save.equipped.artifacts[slot];
          }
          save.equipped.artifacts[slot] = artId;
          writeLocalSave(save);
          this.actions.onEquipmentChanged();
          this.renderBag(save);
        });
      });
      return;
    }

    // Standard 6 equipment slots
    const items = save.inventory
      .filter((it) => it.slot === this.activeTab)
      .sort((a, b) => {
        const aEq = save.equipped[a.slot] === a.id ? 1 : 0;
        const bEq = save.equipped[b.slot] === b.id ? 1 : 0;
        if (aEq !== bEq) return bEq - aEq;
        return b.power - a.power;
      });

    this.el.bagContent.innerHTML = items
      .map((item) => {
        const isEq = save.equipped[item.slot] === item.id;
        const rarity = RARITIES[item.rarity] || RARITIES.common;
        const itemDiff = getDifficultyConfig(item.diffId || 'normal');
        const { gain: forgeGain, cost: forgeCost, forgeCount, maxForge, maxed: forgeMaxed } = getForgeInfo(item);
        const { cost: rerollCost } = getRerollInfo(item);
        const wTmpl = item.slot === 'weapon' ? getTemplate('weapon', item.templateId) : null;
        const catDef = wTmpl ? WEAPON_CATEGORIES[wTmpl.category] : null;
        const diffTag =
          itemDiff.tierIndex >= 2
            ? `<span class="item-diff-badge" style="color:${itemDiff.color}">${itemDiff.shortLabel}·F${item.floorDropped || 1}</span>`
            : item.floorDropped > 1
              ? `<span class="item-diff-badge" style="color:#9ec5e6">F${item.floorDropped}</span>`
              : '';
        const catMeta = wTmpl && catDef
          ? `<div class="item-meta">${diffTag}${catDef.icon} 類型：<strong>${catDef.label}</strong> · 攻速 ${wTmpl.attackSpeed.toFixed(2)} · 距離 ${wTmpl.range.toFixed(1)}</div>`
          : diffTag
            ? `<div class="item-meta">${diffTag} 難度淬鍊裝備（精通 +${Math.round((itemDiff.gearMastery || 0) * 100)}%）</div>`
            : '';

        const enchRows = (item.enchants || [])
          .map((e, idx) => {
            const def = ENCHANTMENTS[e.id];
            if (!def) return '';
            const nextCost = e.tier + 1;
            const stars = e.tier > 0 ? '★'.repeat(e.tier) : '未啟動';
            const valIdx = Math.max(0, e.tier - 1);
            const rawVal = def.values[valIdx];
            const valLabel =
              e.id === 'piercing_arrow'
                ? `+${rawVal}貫穿`
                : `${rawVal < 0.05 ? (rawVal * 100).toFixed(1) : Math.round(rawVal * 100)}%`;
            const activeHint = e.tier > 0 ? ` · ${valLabel}` : ` · 下階${valLabel}`;
            return `
              <div class="ench-row" title="${def.desc}">
                <span>${def.icon} ${def.name} <small>(${stars}${activeHint})</small></span>
                <button class="ench-btn" type="button" data-ench-item="${item.id}" data-ench-idx="${idx}" ${
                  e.tier >= 3 || save.enchantPoints < nextCost ? 'disabled' : ''
                }>
                  ${e.tier >= 3 ? '滿階' : `附魔 (${nextCost}✨)`}
                </button>
              </div>
            `;
          })
          .join('');

        return `
          <article class="item-card ${isEq ? 'equipped' : ''} ${item.rarity === 'mythic' ? 'mythic-card' : ''}">
            <div class="item-head">
              <span class="item-name rarity-${item.rarity}">${item.name}</span>
              <span class="item-power">${rarity.label} · 力量 ${formatNum(item.power)}</span>
            </div>
            ${catMeta}
            <div class="ench-list">${enchRows}</div>
            <div class="item-actions">
              ${
                isEq
                  ? `<span class="res-pill emerald-pill">✅ 已穿戴</span>`
                  : `<button class="primary-btn sm" type="button" data-equip-id="${item.id}">穿戴</button>`
              }
              <button class="secondary-btn sm" type="button" data-forge-id="${item.id}" ${forgeMaxed ? 'disabled' : ''}>
                ${forgeMaxed ? `🔨 強化已滿 (${maxForge}/${maxForge})` : `🔨 強化+${formatNum(forgeGain)} (${forgeCount}/${maxForge} · ${formatNum(forgeCost)}💎)`}
              </button>
              <button class="ghost-btn sm" type="button" data-reroll-id="${item.id}">
                🎲 洗詞條 (${formatNum(rerollCost)}💎)
              </button>
              ${
                isEq
                  ? ''
                  : `<button class="danger-btn sm" type="button" data-salvage-id="${item.id}">拆解</button>`
              }
            </div>
          </article>
        `;
      })
      .join('');

    this.el.bagContent.querySelectorAll('[data-equip-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        const item = save.inventory.find((i) => i.id === btn.dataset.equipId);
        if (!item) return;
        save.equipped[item.slot] = item.id;
        writeLocalSave(save);
        this.actions.onEquipmentChanged();
        this.renderBag(save);
        this.toast(`已穿戴 ${item.name}，3D 外觀已更新！`, 'good');
      });
    });

    this.el.bagContent.querySelectorAll('[data-ench-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = upgradeItemEnchant(save, btn.dataset.enchItem, Number(btn.dataset.enchIdx));
        if (res.ok) {
          sfx.loot('rare');
          this.actions.onEquipmentChanged();
          this.renderBag(save);
          this.toast('附魔強化成功！', 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });
    });

    this.el.bagContent.querySelectorAll('[data-forge-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = forgeUpgradeItem(save, btn.dataset.forgeId);
        if (res.ok) {
          sfx.loot('common');
          this.actions.onEquipmentChanged();
          this.renderBag(save);
          this.toast(`鐵匠強化完成，力量 +${formatNum(res.gain)}！`, 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });
    });

    this.el.bagContent.querySelectorAll('[data-reroll-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = rerollItemEnchants(save, btn.dataset.rerollId);
        if (res.ok) {
          sfx.loot('rare');
          this.actions.onEquipmentChanged();
          this.renderBag(save);
          const refTxt = res.refundPts > 0 ? `（返還 ${res.refundPts}✨）` : '';
          this.toast(`🎲 已重新隨機洗出全新附魔詞條${refTxt}！`, 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });
    });

    this.el.bagContent.querySelectorAll('[data-salvage-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = salvageItem(save, btn.dataset.salvageId);
        if (res.ok) {
          sfx.emerald();
          this.actions.onEquipmentChanged();
          this.renderBag(save);
          const refundText = res.pointRefund > 0 ? `，返還 ${res.pointRefund}✨` : '';
          this.toast(`拆解獲得 ${formatNum(res.emeraldGain)}💎${refundText}`, 'good');
        } else {
          this.toast(res.reason, 'warn');
        }
      });
    });
  }

  showResultModal({ victory, floor, kills, emeralds, isClient, onContinue }) {
    const dCfg = getDifficultyConfig(this.actions.getDifficulty?.() || this.actions.getSave().difficulty);
    this.el.resultTitle.textContent = victory ? `🏆 [${dCfg.shortLabel}] 第 ${floor} 層攻略成功！` : `💀 [${dCfg.shortLabel}] 勇者倒下了`;
    this.el.resultDesc.textContent = victory
      ? isClient
        ? '你與房主成功擊倒守護首領！等待房主開啟下一章地牢。'
        : '封印已被淨化，下一層地牢的大門開啟了——怪物大幅增強、掉落神裝與力量也全面升級！'
      : '別擔心！你在這趟冒險中拿到的綠寶石、道具與裝備都已自動存檔，強化裝備或微調難度再戰吧。';

    this.el.resultStats.innerHTML = `
      <div class="stat-tile">挑戰難度<strong style="color:${dCfg.color}">${dCfg.label}</strong></div>
      <div class="stat-tile">目前層數<strong>第 ${floor} 層</strong></div>
      <div class="stat-tile">本層擊殺<strong>${kills} 隻</strong></div>
      <div class="stat-tile">本層收穫<strong>${formatNum(emeralds)} 💎</strong></div>
    `;

    this.el.btnResultPrimary.textContent = victory
      ? isClient
        ? '關閉並等待房主'
        : `前往第 ${floor + 1} 層`
      : '原地復活重試本層';

    this.el.btnResultPrimary.onclick = () => {
      sfx.click();
      this.el.dlgResult.close();
      onContinue();
    };

    if (!this.el.dlgResult.open) {
      this.el.dlgResult.showModal();
    }
  }
}
