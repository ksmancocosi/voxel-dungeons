// Original 5-chapter storyline: "方塊地牢：破碎紅石紀元"

export const STORY_SPEAKERS = {
  balek: {
    id: 'balek',
    name: '老鐵匠 巴爾克',
    title: '營地鍛造師',
    skin: '#d9a47c',
    hair: '#9c968e',
    accent: '#c96f28',
    eye: '#1f1814',
    beard: true,
  },
  eira: {
    id: 'eira',
    name: '巡林客 艾拉',
    title: '翡翠偵察兵',
    skin: '#f0c8a8',
    hair: '#4f2c1d',
    accent: '#38b870',
    eye: '#1c402c',
  },
  scribe: {
    id: 'scribe',
    name: '古老石碑',
    title: '王國遺刻',
    skin: '#727b82',
    hair: '#4a5259',
    accent: '#47b8ff',
    eye: '#7ee8ff',
  },
  emperor: {
    id: 'emperor',
    name: '紅石大帝',
    title: '失控的古石意志',
    skin: '#4f4948',
    hair: '#2b2625',
    accent: '#ff3b1f',
    eye: '#ff4929',
  },
  hero: {
    id: 'hero',
    name: '你',
    title: '方塊勇者',
    skin: '#e6b891',
    hair: '#422a1b',
    accent: '#f5a623',
    eye: '#1b1714',
  },
};

export const STORY_CHAPTERS = [
  {
    floor: 1,
    chapterTitle: '第一章 · 失落的苔蘚封印',
    summary: '百年平靜的方塊邊境突遭紅石脈衝震裂，古墓守衛全數失控，你受老鐵匠巴爾克與艾拉之託深入地底查明真相。',
    intro: [
      {
        speaker: 'balek',
        text: '小子，醒醒！北方的「苔蘚古墓」昨晚冒出詭異紅光，連原本安靜的石磚都在發抖。',
      },
      {
        speaker: 'eira',
        text: '我的偵察鳥剛飛回來——墓穴裡的紅石封印裂開了，亡靈和爆裂綠塊正從地底湧出來！',
      },
      {
        speaker: 'balek',
        text: '把這套基礎裝備、橡木盾跟炸彈帶上。一路殺到最深處，把失控的「守墓紅石魔像」砸停，別忘了路上搜刮寶箱換神裝！',
      },
    ],
    bossMeet: [
      {
        speaker: 'eira',
        text: '小心！那就是守護第一道封印的紅石魔像——它胸口的核心在過載，準備翻滾躲它的重擊！',
      },
    ],
    clear: [
      {
        speaker: 'scribe',
        text: '【石碑共鳴】……第一封印已平息。然地心深處之熔爐仍未休止，鐵砧仍在鍛造無盡傀儡……',
      },
      {
        speaker: 'balek',
        text: '果然不是意外！有人重新啟動了古代「紅石熔鑄廠」。整備好武器跟附魔，往第二層前進吧！',
      },
    ],
  },
  {
    floor: 2,
    chapterTitle: '第二章 · 灼熱的紅石熔爐',
    summary: '古墓下方竟藏著龐大的古代兵工廠，失控的紅石能量正源源不絕地量產魔像軍團。',
    intro: [
      {
        speaker: 'eira',
        text: '好燙！這裡的空氣全是硫磺跟紅石粉塵……整個地下工廠竟然還在全速運轉！',
      },
      {
        speaker: 'balek',
        text: '這是我師父那一代就封存的「紅石熔鑄廠」。如果讓「熔爐巨像・鐵砧」繼續開爐，地面村莊撐不過明晚。',
      },
      {
        speaker: 'hero',
        text: '交給我。順便看看熔爐裡的寶箱有沒有更趁手的武器。',
      },
    ],
    bossMeet: [
      {
        speaker: 'emperor',
        text: '……渺小的血肉方塊，竟敢踏足鍛造聖殿。鐵砧，將他們敲成碎礫！',
      },
    ],
    clear: [
      {
        speaker: 'eira',
        text: '剛才那個聲音……不是魔像自己在說話，是從更下方的黑曜石裂縫傳來的！',
      },
      {
        speaker: 'balek',
        text: '有人在深淵裡遠端操縱整個紅石網路。快用綠寶石強化裝備、補滿肉排跟炸彈，下面不會好打。',
      },
    ],
  },
  {
    floor: 3,
    chapterTitle: '第三章 · 黑曜石深淵的低語',
    summary: '重力與光線在黑曜石裂谷裡扭曲，古代王國覆滅的真正記憶在石碑間浮現。',
    intro: [
      {
        speaker: 'scribe',
        text: '【深淵遺刻】百年前，古王欲以紅石取代太陽，卻喚醒了吞噬意志的「終焉核心」。',
      },
      {
        speaker: 'eira',
        text: '原來這座地牢不是墳墓，而是古代英雄用來囚禁紅石大帝的巨型牢籠！',
      },
      {
        speaker: 'emperor',
        text: '牢籠早已腐朽。過來吧，勇者，讓我見識你手中的方塊鐵刃能撐過幾回合！',
      },
    ],
    bossMeet: [
      {
        speaker: 'emperor',
        text: '虛空魔像領主，展現深淵的重量！',
      },
    ],
    clear: [
      {
        speaker: 'eira',
        text: '太強了！裂縫後面的寒氣衝出來了——那是傳說中埋藏封印聖器的「霜牙地窖」！',
      },
      {
        speaker: 'balek',
        text: '拿到永凍王陵裡的冷卻核心，我們就能直搗紅石王座！',
      },
    ],
  },
  {
    floor: 4,
    chapterTitle: '第四章 · 霜牙地窖與永凍王陵',
    summary: '穿過黑曜裂縫，迎接勇者的是冰封百年的古代皇家寶庫，唯有擊敗永凍石王才能打開王座大門。',
    intro: [
      {
        speaker: 'eira',
        text: '呼……好冷！牆上的石磚全結滿冰霜了。古代騎士就是把最後一道冷卻鑰匙鎖在這裡。',
      },
      {
        speaker: 'balek',
        text: '提醒你一句，霜牙地窖裡的怪物攻勢很猛，記得善用「極寒霜環」跟「鋼鐵藥劑」保命。',
      },
    ],
    bossMeet: [
      {
        speaker: 'scribe',
        text: '【王陵試煉】唯有戰勝永凍石王・弗羅斯者，方有資格直面紅石王座！',
      },
    ],
    clear: [
      {
        speaker: 'eira',
        text: '王座大門開啟了！所有的紅石光束都匯聚在下一層……這就是最終決戰了！',
      },
    ],
  },
  {
    floor: 5,
    chapterTitle: '第五章 · 紅石王座的終焉審判',
    summary: '方塊大陸命運的最終戰場。紅石大帝已完全甦醒，擊碎祂的終焉核心即可讓大陸重見晨光。',
    intro: [
      {
        speaker: 'emperor',
        text: '你竟然一路劈開四層封印來到朕的王座前……很好，就由你見證新世界的誕生吧！',
      },
      {
        speaker: 'balek',
        text: '別聽祂廢話！我和艾拉會在後方替你穩住傳送陣，把你鍛造到最強的六件神裝和神器全砸下去！',
      },
    ],
    bossMeet: [
      {
        speaker: 'emperor',
        text: '紅石核心全功率釋放——接受終焉審判吧！！',
      },
    ],
    clear: [
      {
        speaker: 'eira',
        text: '贏了……你真的擊碎了紅石大帝的核心！地面的紅光全都退散了！',
      },
      {
        speaker: 'balek',
        text: '哈哈哈哈！不愧是我挑中的勇者！不過深淵裡仍有更強大的「無盡輪迴層」等著挑戰，想繼續刷終極神裝隨時都能再往下闖！',
      },
    ],
  },
];

export function getStoryForFloor(floor) {
  if (floor <= STORY_CHAPTERS.length) {
    return STORY_CHAPTERS[floor - 1];
  }
  const cycle = ((floor - 1) % STORY_CHAPTERS.length) + 1;
  return {
    floor,
    chapterTitle: `無盡深淵 · 第 ${floor} 層`,
    summary: `紅石大帝倒下後裂開的異界輪迴地牢（難度倍率大幅提升，高機率掉落獨特神裝）。`,
    intro: [
      {
        speaker: 'eira',
        text: `歡迎來到無盡深淵第 ${floor} 層！這裡的怪物比主線更兇猛，但掉寶品質也全面升級，小心應戰！`,
      },
    ],
    bossMeet: [
      {
        speaker: 'emperor',
        text: `無盡迴響第 ${floor} 層的守護巨像甦醒了——證明你的實力吧！`,
      },
    ],
    clear: [
      {
        speaker: 'balek',
        text: `漂亮！第 ${floor} 層也踩在腳底下了，戰利品收好，繼續往第 ${floor + 1} 層刷下去！`,
      },
    ],
  };
}

export function renderSpeakerPortrait(speakerId, heroColorHex = '#3a8f63') {
  const sp = STORY_SPEAKERS[speakerId] || STORY_SPEAKERS.hero;
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Frame backdrop
  ctx.fillStyle = '#181411';
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = speakerId === 'hero' ? heroColorHex : sp.accent;
  ctx.fillRect(2, 2, 44, 44);
  ctx.fillStyle = '#241e1a';
  ctx.fillRect(4, 4, 40, 40);

  // Shoulders
  ctx.fillStyle = speakerId === 'hero' ? heroColorHex : sp.accent;
  ctx.fillRect(8, 34, 32, 12);

  // Head
  ctx.fillStyle = sp.skin;
  ctx.fillRect(12, 10, 24, 24);

  // Hair / Crown / Helmet detail
  ctx.fillStyle = sp.hair;
  ctx.fillRect(12, 8, 24, 7);
  ctx.fillRect(10, 12, 4, 9);
  ctx.fillRect(34, 12, 4, 9);

  if (speakerId === 'emperor') {
    ctx.fillStyle = '#ff3b1f';
    ctx.fillRect(16, 6, 4, 4);
    ctx.fillRect(22, 4, 4, 6);
    ctx.fillRect(28, 6, 4, 4);
  }

  // Eyes
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(15, 20, 6, 4);
  ctx.fillRect(27, 20, 6, 4);
  ctx.fillStyle = sp.eye;
  ctx.fillRect(18, 20, 3, 4);
  ctx.fillRect(27, 20, 3, 4);

  // Beard / Mouth
  if (sp.beard) {
    ctx.fillStyle = sp.hair;
    ctx.fillRect(12, 28, 24, 7);
    ctx.fillRect(16, 33, 16, 4);
  } else {
    ctx.fillStyle = '#6e4937';
    ctx.fillRect(20, 28, 8, 2);
  }

  return canvas.toDataURL();
}
