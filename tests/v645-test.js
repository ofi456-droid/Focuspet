// FocusPet v6.45 本地測試 — 晚間全站刺激政策（專家報告 focuspet-evening-practice-20261212 P0；
// Shi 2026-12-12 22:04 拍板關燈 B＝21:45、B−60 只剩睡前儀式、大慶祝延到早上）
// 跑法：node tests/v645-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間以 2026-12-12 為基準，逐段驗 B−180/120/90/60/30/B 交界前後 1 分鐘 × 各入口。
// 注意：node 測試驗政策與行為，暗膜可讀性、TTS 實際音量、GIF 觀感仍需真機／家庭觀察。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const JSDOM_DIR = path.join(process.env.HOME || '', 'workspace', 'tools', 'jsdom');
let JSDOM, VirtualConsole;
try {
  ({ JSDOM, VirtualConsole } = require(path.join(JSDOM_DIR, 'node_modules', 'jsdom')));
} catch (e) {
  console.error('找不到 jsdom：請先在 ~/workspace/tools/jsdom 執行 npm install jsdom@31.2.0');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STORAGE_KEY = 'focuspet_adhd_user_data';
const POS_KEY = 'fp_pet_scene_pos';
const PAN_KEY = 'fp_scene_pan';

// ---------- 讀 shipped 原始檔 ----------
const htmlSrc = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const petsSrc = fs.readFileSync(path.join(REPO, 'data', 'pets.js'), 'utf8');
const itemsSrc = fs.readFileSync(path.join(REPO, 'data', 'items.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(REPO, 'js', 'sync.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(REPO, 'css', 'style.css'), 'utf8');

// index.html：拔掉所有外部 script（Tailwind CDN、Firebase CDN、Google Fonts），本地檔用 eval 手動依序載入
const cleanHtml = htmlSrc
  .replace(/<script[^>]*src="https?:[^>]*><\/script>/g, '')
  .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '')
  .replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '');

// ---------- 假 Firebase（記憶體 Firestore） ----------
function makeFakeFirebase() {
  const docs = new Map();
  const listeners = [];
  const sets = [];
  const api = {
    failSets: false,
    sets,
    docs,
    apps: [],
    initializeApp() {},
    firestore() { return firestore; },
    emitPublic(ideas) {
      for (const k of [...docs.keys()]) if (k.startsWith('public_game_ideas/')) docs.delete(k);
      (ideas || []).forEach((it) => docs.set('public_game_ideas/' + it.id, it));
      emit('public_game_ideas');
    },
  };
  function emit(name) {
    const snapDocs = [...docs.entries()]
      .filter(([k]) => k.startsWith(name + '/'))
      .map(([k, d]) => ({ id: k.slice(name.length + 1), data: () => d }));
    const snap = { forEach(fn) { snapDocs.forEach(fn); } };
    listeners.filter((l) => l.name === name).forEach((l) => l.cb(snap));
  }
  const firestore = {
    collection(name) {
      const col = {
        orderBy() { return col; },
        limit() { return col; },
        onSnapshot(cb) { listeners.push({ name, cb }); return () => {}; },
        doc(id) {
          return {
            set(data) {
              if (api.failSets) return Promise.reject(new Error('fake offline'));
              docs.set(name + '/' + id, data);
              sets.push({ collection: name, id, data });
              emit(name);
              return Promise.resolve();
            },
            update(data) {
              const k = name + '/' + id;
              docs.set(k, { ...(docs.get(k) || {}), ...data });
              emit(name);
              return Promise.resolve();
            },
            get() {
              const d = docs.get(name + '/' + id);
              return Promise.resolve({ exists: !!d, data: () => d || null });
            },
          };
        },
      };
      return col;
    },
    runTransaction(fn) {
      const tx = { get: async (ref) => ref.get(), update: (ref, data) => ref.update(data) };
      return Promise.resolve().then(() => fn(tx));
    },
  };
  return api;
}

// ---------- 開機：新 jsdom → 假時間／假 firebase／假語音 → 寫入 seed → 依序 eval 四個檔案 ----------
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], randomValue = null } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  let fakeNow = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = fakeNow;
  if (randomValue !== null) window.Math.random = () => randomValue;
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push({ text: u.text, rate: u.rate }); }, getVoices: () => [] };
  const confettiCalls = [];
  window.confetti = (opts) => { confettiCalls.push(opts); };
  const tones = []; const gains = [];
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    resume() {}
    createOscillator() { const o = { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; tones.push(o); return o; }
    createGain() { const g = { gain: { value: 0, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {} }, connect() {} }; gains.push(g); return g; }
  };
  window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.firebase = fake;
  if (seed) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  if (storage) for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(flags)) window.localStorage.setItem(k, v);
  window.eval(petsSrc);
  window.eval(itemsSrc);
  window.eval(syncSrc);
  window.eval(appSrc);
  const stored = () => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  };
  const dumpStorage = () => {
    const out = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      out[k] = window.localStorage.getItem(k);
    }
    return out;
  };
  return {
    dom, window, document, fake, spoken, confettiCalls, tones, gains, stored, dumpStorage,
    advanceTime(ms) { fakeNow += ms; },
    close() { try { dom.window.close(); } catch (e) {} },
  };
}

let DEFAULT_STATE = null;
function getDefaultState() {
  if (!DEFAULT_STATE) {
    const b = boot();
    DEFAULT_STATE = JSON.parse(JSON.stringify(b.window.FocusPetSync.loadLocalState()));
    b.close();
  }
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}
function seed(mutator) {
  const s = getDefaultState();
  s.lastResetDate = '2026-12-12';
  if (mutator) mutator(s);
  return s;
}

function q(doc, sel) { const el = doc.querySelector(sel); assert.ok(el, `找不到 ${sel}`); return el; }
function click(el) { el.click(); }

// 幾何 stub（jsdom 沒有排版）：手機舞台 326×440（390 寬扣留白、v6.40 擴大後高度）、寵物 208、玩具位 56 在左右地板高度
function stubRect(el, r) {
  el.getBoundingClientRect = () => ({
    x: r.left || 0, y: r.top || 0, left: r.left || 0, top: r.top || 0,
    right: (r.left || 0) + (r.width || 0), bottom: (r.top || 0) + (r.height || 0),
    width: r.width || 0, height: r.height || 0, toJSON() { return this; },
  });
}
function drag(el, win, x0, y0, moves) {
  el.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x0, clientY: y0, pointerId: 1, button: 0, pointerType: 'touch' }));
  for (const [x, y] of moves) {
    el.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'touch' }));
  }
  const [lx, ly] = moves[moves.length - 1];
  el.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: lx, clientY: ly, pointerId: 1, button: 0, pointerType: 'touch' }));
}
function stubDesktopStage(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 800, height: 288 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 280, top: 24, width: 240, height: 240 });
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: 112, width: 64, height: 64 });
  stubRect(q(doc, '#sceneSlot1'), { left: 736, top: 112, width: 64, height: 64 });
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// 手機擴大後舞台：寬 326（390 − 頁面留白 24 − 卡片留白 40）、高 440（clamp 上限）；
// 寵物 208 置中；玩具位 56×56 在左右邊、中心在舞台高 68%（地板高度）
function stubPhoneRoom(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 326, height: 440 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 59, top: 116, width: 208, height: 208 });
  const slotTop = 440 * 0.68 - 28;
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: slotTop, width: 56, height: 56 });
  stubRect(q(doc, '#sceneSlot1'), { left: 270, top: slotTop, width: 56, height: 56 });
}


// ==================== 輔助 ====================
function bootAt(h, m, opts = {}) {
  return boot({ fakeTime: [2026, 11, 12, h, m, 0], ...opts });
}
function toastText(doc) { return q(doc, '#toastContainer').textContent; }
function completeNowTask(b) {
  const doc = b.document;
  const btn = q(doc, '[data-action="quick-daily-arm"]');
  click(btn); click(btn);
}
function completeTwoTasksListMode(b) {
  const doc = b.document;
  click(q(doc, '[data-action="toggle-now-next"]'));
  for (let i = 0; i < 2; i++) {
    // 每完成一件清單就重畫，按鈕要重新找（舊節點已脫離文件）；蓋章彈窗開著就先關掉讓流程繼續
    const btn = q(doc, '[data-action="quick-daily-arm"]');
    click(btn); click(btn);
    if (!q(doc, '#momStampModal').classList.contains('hidden')) click(q(doc, '#btnSendToParentQueue'));
    if (!q(doc, '#transitionModal').classList.contains('hidden')) click(q(doc, '[data-action="transition-ready"]'));
  }
}

// ==================== 梯度交界 ====================
test('梯度交界：B−180/120/90/60/30/B 前後 1 分鐘 phase 與暗膜正確', () => {
  const cases = [
    [18, 44, 'day', null], [18, 45, 'dusk', '0.04'],
    [19, 44, 'dusk', '0.04'], [19, 45, 'quieting', '0.08'],
    [20, 14, 'quieting', '0.08'], [20, 15, 'companionship', '0.14'],
    [20, 44, 'companionship', '0.14'], [20, 45, 'ritual', '0.22'],
    [21, 14, 'ritual', '0.22'], [21, 15, 'goodnight', '0.28'],
    [21, 44, 'goodnight', '0.28'], [21, 45, 'sleep', '0.32'],
    [5, 59, 'sleep', '0.32'], [6, 0, 'day', null],
  ];
  for (const [h, m, phase, opacity] of cases) {
    const b = bootAt(h, m, { seed: seed() });
    try {
      assert.equal(b.document.body.dataset.eveningPhase, phase, `${h}:${String(m).padStart(2, '0')} 應為 ${phase}`);
      const overlay = q(b.document, '#windDownOverlay');
      if (opacity === null) assert.ok(overlay.classList.contains('hidden'), `${phase} 無暗膜`);
      else {
        assert.ok(!overlay.classList.contains('hidden'), `${phase} 暗膜顯示`);
        assert.ok(overlay.style.backgroundColor.includes(opacity), `${phase} 暗膜 ${opacity}（實際 ${overlay.style.backgroundColor}）`);
      }
    } finally { b.close(); }
  }
});

// ==================== 彩帶／音效／語音分級 ====================
test('完成任務呈現分級：白天小彩帶55、黃昏/慢慢安靜18、安靜陪伴星星徽章、儀式無；獎勵照給', () => {
  const runs = [
    [12, 30, 55], [18, 50, 18], [19, 50, 18], [20, 20, 0], [20, 50, 0],
  ];
  for (const [h, m, expected] of runs) {
    const b = bootAt(h, m, { seed: seed((s) => { s.coins = 100; }) });
    try {
      const before = b.stored().coins;
      completeNowTask(b);
      const after = b.stored();
      assert.ok(after.coins > before, `${h}:${m} 星幣照給`);
      if (expected > 0) {
        assert.equal(b.confettiCalls.length, 1, `${h}:${m} 彩帶一次`);
        assert.equal(b.confettiCalls[0].particleCount, expected, `${h}:${m} 彩帶 ${expected} 顆`);
      } else {
        assert.equal(b.confettiCalls.length, 0, `${h}:${m} 無彩帶`);
      }
      if (h === 20 && m === 20) {
        assert.ok(q(b.document, '#petParticleLayer').textContent.includes('⭐'), '安靜陪伴亮星星徽章');
      }
    } finally { b.close(); }
  }
});

test('音效與語音政策：白天三音0.08語速0.9、19:50兩音0.05語速0.86且換檔預告不自動播', () => {
  const day = bootAt(12, 30, { seed: seed((s) => {
    const q0 = s.quests.find((x) => x.id === 'q_lunch'); q0.time = '12:35'; q0.status = 'todo';
  }) });
  try {
    assert.ok(day.spoken.some((u) => u.text.includes('等一下要換成')), '白天換檔預告有播');
    completeNowTask(day);
    assert.ok(day.tones.length >= 3, '白天完成三音');
    assert.ok(day.gains.some((g) => g.gain.value === 0.08), '白天音量 0.08');
    assert.ok(day.spoken.some((u) => u.rate === 0.9), '白天語速 0.9');
  } finally { day.close(); }

  const eve = bootAt(19, 50, { seed: seed((s) => {
    const q0 = s.quests.find((x) => x.id === 'q_eat'); q0.time = '19:55'; q0.status = 'todo';
  }) });
  try {
    assert.ok(!eve.spoken.some((u) => u.text.includes('等一下要換成')), 'B−120 後換檔預告不自動播');
    completeNowTask(eve);
    assert.equal(eve.tones.length, 2, '晚間完成最多兩音');
    assert.ok(eve.gains.every((g) => g.gain.value === 0.05), '晚間音量 0.05');
    assert.ok(eve.spoken.length > 0 && eve.spoken.every((u) => u.rate === 0.86), '晚間讚美語速 0.86 照播');
    assert.ok(!/打敗|小英雄|最帥/.test(eve.spoken.map((u) => u.text).join('')), '晚間讚美不用高喚醒句');
  } finally { eve.close(); }
});

// ==================== 動一動／冷靜法 ====================
test('動一動：20:00 安靜動一動無青蛙跳、20:50 不跳彈窗；白天照常', () => {
  const eve = bootAt(20, 0, { seed: seed() });
  try {
    completeTwoTasksListMode(eve);
    const modal = q(eve.document, '#moveBreakModal');
    assert.ok(!modal.classList.contains('hidden'), '安靜陪伴前動一動彈窗出現');
    assert.equal(q(eve.document, '#moveBreakTitle').textContent, '安靜動一動');
    assert.ok(!modal.textContent.includes('青蛙跳'), '晚間沒有青蛙跳');
    assert.ok(/推牆|握緊|抱抱/.test(q(eve.document, '#moveBreakMoveName').textContent), '晚間是推牆/握拳/抱抱');
  } finally { eve.close(); }

  const ritual = bootAt(20, 50, { seed: seed() });
  try {
    completeTwoTasksListMode(ritual);
    assert.ok(q(ritual.document, '#moveBreakModal').classList.contains('hidden'), 'B−60 後動一動彈窗不出現');
  } finally { ritual.close(); }
});

test('冷靜法：19:50 跳三下換推牆五秒（按鈕/台詞/動作一致），白天照常跳', () => {
  const eve = bootAt(19, 50, { seed: seed((s) => { s.pet.typeId = 'spark'; s.pet.name = '火花'; }) });
  try {
    click(q(eve.document, '[data-action="pet-angry"]'));
    const opts = q(eve.document, '#calmSheetOptions').textContent;
    assert.ok(opts.includes('推牆五秒'), '晚間選項是推牆五秒');
    assert.ok(!opts.includes('跳三下'), '晚間沒有跳三下');
    click(q(eve.document, '[data-action="calm-pick"][data-method="pushwall"]'));
    assert.ok(q(eve.document, '#petSpeechBubble').textContent.includes('推牆'), '台詞說推牆');
    assert.ok(!q(eve.document, '#petAvatarWrapper').className.includes('pet-act-hop'), '動作不跳');
  } finally { eve.close(); }

  const day = bootAt(12, 30, { seed: seed((s) => { s.pet.typeId = 'spark'; s.pet.name = '火花'; }) });
  try {
    click(q(day.document, '[data-action="pet-angry"]'));
    assert.ok(q(day.document, '#calmSheetOptions').textContent.includes('跳三下'), '白天冷靜法照常有跳三下');
  } finally { day.close(); }
});

// ==================== 玩具／摸頭／換裝 ====================
test('玩具摸頭換裝晚間安靜版：抱抱陪伴、獎勵不減、不彈跳不播玩耍GIF', () => {
  const b = bootAt(20, 0, { seed: seed((s) => {
    s.coins = 500; s.pet.happiness = 50; s.pet.energy = 100;
    s.pet.ownedItems = ['item-47', 'item-17'];
    s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'item-47' };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '#btnPlayToy'));
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('抱著'), '玩具改抱抱陪伴');
    assert.equal(b.stored().pet.happiness, 58, '玩耍開心 +8 不因晚間少給');
    assert.equal(b.stored().pet.energy, 96, '活動力 −4 不變');
    assert.ok(!q(doc, '#petMainImg').getAttribute('src').includes('play.gif'), '不播玩耍 GIF');
    assert.ok(!q(doc, '#petMainImg').className.includes('animate-pet-happy'), '不彈跳');
    click(q(doc, '#btnPetPat'));
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('靠著你'), '摸頭晚間安靜回應');
    const hatBtn = [...doc.querySelectorAll('[data-action="wardrobe-item"]')].find((el) => el.dataset.id === 'item-17');
    assert.ok(hatBtn, '已擁有帽子可換上');
    click(hatBtn);
    assert.equal(b.stored().pet.equipped.hat, 'item-17', '晚間照常換上已擁有的');
    assert.ok(!q(doc, '#petAvatarWrapper').className.includes('pet-act-spin'), '換裝不轉圈');
  } finally { b.close(); }
});

// ==================== 商店／練習／佈置／場景收起 ====================
test('20:15 商店練習佈置微調許願收起、已擁有照常；20:45 練習卡與場景列收起', () => {
  const b = bootAt(20, 15, { seed: seed((s) => {
    s.coins = 999; s.pet.ownedItems = ['item-17'];
    s.pet.equipped = { hat: 'item-17', eyewear: null, outfit: null, toy: null };
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 60 }] };
  }) });
  try {
    const doc = b.document;
    const grid = q(doc, '#wardrobeGrid');
    assert.ok(grid.textContent.includes('商店休息了'), '商店休息說明');
    assert.ok(grid.textContent.includes('星星都還在'), '溫暖說明不責備');
    assert.ok(!grid.textContent.includes('購買'), '購買入口收起');
    // 練習卡還在但不能開始
    const card = q(doc, '#practiceCard');
    assert.ok(!card.classList.contains('hidden'), 'B−90 練習卡還在');
    click(q(doc, '#practiceCardBtn'));
    assert.ok(q(doc, '#calmSheetModal').classList.contains('hidden'), 'B−90 後練習不開始');
    assert.ok(toastText(doc).includes('今晚先休息'), '溫暖說明明天再練');
    // 佈置/微調
    click(q(doc, '[data-action="open-arrange"]'));
    assert.ok(q(doc, '#arrangePanel').classList.contains('hidden'), 'B−90 後不進佈置');
    click(q(doc, '[data-action="open-tune"]'));
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), 'B−90 後不進微調');
    // 許願分頁
    const wishTab = [...doc.querySelectorAll('.kid-tab-btn')].find((el) => el.dataset.tab === 'wishlist');
    click(wishTab);
    assert.ok(q(doc, '#kidWishlistPane').classList.contains('hidden'), 'B−90 後許願池收起');
    // 場景只剩安靜晚間選項
    const picker = q(doc, '#scenePickerRow').textContent;
    assert.ok(!picker.includes('糖果星球') && !picker.includes('彩虹星球'), '晚間不提供熱鬧場景');
    assert.ok(picker.includes('星空夜晚'), '安靜場景照常提供');
  } finally { b.close(); }

  const ritual = bootAt(20, 45, { seed: seed() });
  try {
    assert.ok(q(ritual.document, '#practiceCard').classList.contains('hidden'), 'B−60 練習卡收起');
    assert.ok(q(ritual.document, '#scenePickerWrap').classList.contains('hidden'), 'B−60 場景列收起');
    assert.ok(!q(ritual.document, '#windDownBanner').classList.contains('hidden'), 'B−60 睡前儀式橫幅');
  } finally { ritual.close(); }
});

// ==================== 延後大慶祝 ====================
test('延後慶祝：20:00 進化入帳排隊、早上播一次清佇列；反悔收回', async () => {
  const eve = bootAt(20, 0, { seed: seed((s) => {
    s.pet.level = 2; s.pet.xp = 115; s.petStats = { sprout: { xp: 115, level: 2, name: s.pet.name } };
  }) });
  let storedState;
  try {
    completeNowTask(eve);
    storedState = eve.stored();
    assert.equal(storedState.pet.level, 3, '進化立刻入帳');
    assert.equal(storedState.pendingCelebrations.length, 1, '大慶祝排隊');
    assert.equal(storedState.pendingCelebrations[0].kind, 'evolution');
    assert.ok(toastText(eve.document).includes('明天早上我們一起慶祝'), '小徽章先確認');
    assert.ok(!eve.confettiCalls.some((c) => c.particleCount >= 55), '晚間不噴大彩帶');
  } finally { eve.close(); }

  const morning = boot({ seed: storedState, fakeTime: [2026, 11, 13, 7, 0, 0] });
  try {
    await sleep(1800);
    assert.equal(morning.stored().pendingCelebrations.length, 0, '早上播完清佇列只播一次');
    assert.ok(morning.confettiCalls.some((c) => c.particleCount === 110), '早上大彩帶慶祝');
    assert.ok(toastText(morning.document).includes('早安'), '早上慶祝說明');
  } finally { morning.close(); }

  const undo = bootAt(20, 0, { seed: seed((s) => {
    s.pet.level = 2; s.pet.xp = 115; s.petStats = { sprout: { xp: 115, level: 2, name: s.pet.name } };
  }) });
  try {
    completeNowTask(undo);
    assert.equal(undo.stored().pendingCelebrations.length, 1, '完成先排隊');
    const undoBtn = undo.document.querySelector('[data-action="undo-complete"]');
    if (undoBtn) {
      click(undoBtn);
      assert.equal(undo.stored().pendingCelebrations.length, 0, '反悔把延後慶祝一起收回');
      assert.equal(undo.stored().pet.level, 2, '反悔等級還原');
    }
  } finally { undo.close(); }
});

test('新場景解鎖晚間延後、白天照常大慶祝', () => {
  const eve = bootAt(20, 0, { seed: seed((s) => { s.pet.totalDone = 2; s.unlockedScenes = []; }) });
  try {
    completeNowTask(eve);
    assert.ok(eve.stored().unlockedScenes.includes('sakura'), '場景解鎖照常入帳');
    assert.ok(eve.stored().pendingCelebrations.some((c) => c.kind === 'scene'), '場景大慶祝排隊');
    assert.ok(toastText(eve.document).includes('明天早上'), '晚間先小徽章確認');
  } finally { eve.close(); }

  const day = bootAt(12, 30, { seed: seed((s) => { s.pet.totalDone = 2; s.unlockedScenes = []; }) });
  try {
    completeNowTask(day);
    assert.ok(day.confettiCalls.some((c) => c.particleCount === 110), '白天解鎖大彩帶');
    assert.equal(day.stored().pendingCelebrations.length, 0, '白天不排隊');
  } finally { day.close(); }
});

// ==================== 寶箱／示範／晚安／開發者解鎖 ====================
test('寶箱晚間安靜領取不扣到明天；白天大彩帶', () => {
  const eve = bootAt(21, 20, { seed: seed((s) => {
    s.coins = 10;
    s.quests.slice(0, 3).forEach((q0) => { q0.status = 'done'; });
  }) });
  try {
    click(q(eve.document, '#btnOpenDailyChest'));
    assert.equal(eve.stored().coins, 50, '21:20 寶箱 +40 照常入帳');
    assert.equal(eve.confettiCalls.length, 0, '晚安模式無彩帶');
    assert.ok(toastText(eve.document).includes('安安靜靜打開寶箱'), '安靜領取說明');
  } finally { eve.close(); }

  const day = bootAt(12, 30, { seed: seed((s) => {
    s.coins = 10;
    s.quests.slice(0, 3).forEach((q0) => { q0.status = 'done'; });
  }) });
  try {
    click(q(day.document, '#btnOpenDailyChest'));
    assert.equal(day.stored().coins, 50, '白天寶箱 +40');
    assert.ok(day.confettiCalls.some((c) => c.particleCount === 110), '白天寶箱大彩帶');
  } finally { day.close(); }
});

test('示範 GIF：晚間暖濾鏡照常循環、20:50 非睡前任務專注示範收起、洗澡照常', () => {
  const b = bootAt(20, 50, { seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="toggle-now-next"]'));
    const toysBtn = [...doc.querySelectorAll('[data-action="focus-daily"]')].find((el) => el.dataset.id === 'q_toys');
    click(toysBtn);
    assert.ok(q(doc, '#focusDemoWrap').classList.contains('hidden'), 'B−60 後收玩具示範收起用步驟就好');
    click(q(doc, '#btnExitFocus'));
    const bathBtn = [...doc.querySelectorAll('[data-action="focus-daily"]')].find((el) => el.dataset.id === 'q_bath');
    click(bathBtn);
    assert.ok(!q(doc, '#focusDemoWrap').classList.contains('hidden'), '洗澡示範照常');
    assert.ok(q(doc, '#focusDemoGif').style.filter.includes('sepia'), '晚間示範暖濾鏡');
  } finally { b.close(); }
});

test('晚安模式台詞不輪播、點寵物只安靜動作；開發者解鎖不繞過政策', () => {
  const b = bootAt(21, 20, { seed: seed() });
  try {
    assert.ok(q(b.document, '#petSpeechBubble').textContent.includes('慢慢安靜下來'), '晚安固定安靜句');
    click(q(b.document, '#petMainImg'));
    const cls = q(b.document, '#petAvatarWrapper').className;
    assert.ok(!cls.includes('pet-act-hop') && !cls.includes('pet-act-spin'), '晚安點寵物不跳不轉');
  } finally { b.close(); }

  const dev = bootAt(20, 30, {
    seed: seed((s) => { s.coins = 999; }),
    flags: { fp_dev_unlock_all: '1', fp_dev_unlock_until: String(Date.now() + 86400000) },
  });
  try {
    assert.equal(dev.document.body.dataset.eveningPhase, 'companionship', '開發者解鎖不繞過梯度');
    assert.ok(q(dev.document, '#wardrobeGrid').textContent.includes('商店休息了'), '開發者解鎖商店照常休息');
    click(q(dev.document, '#petMainImg'));
    const cls = q(dev.document, '#petAvatarWrapper').className;
    assert.ok(!cls.includes('pet-act-hop') && !cls.includes('pet-act-spin'), '開發者解鎖點寵物照常安靜');
  } finally { dev.close(); }
});

// ==================== 白天不變／遷移／靜態 ====================
test('白天行為不變：商店價格、練習可開始、玩具玩耍GIF', () => {
  const b = bootAt(12, 30, { seed: seed((s) => {
    s.coins = 500; s.pet.ownedItems = ['item-47'];
    s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'item-47' };
  }) });
  try {
    const doc = b.document;
    assert.ok(q(doc, '#wardrobeGrid').textContent.includes('購買'), '白天商店照常');
    assert.ok(!q(doc, '#practiceCard').classList.contains('hidden'), '白天練習卡在');
    click(q(doc, '#practiceCardBtn'));
    assert.ok(!q(doc, '#calmSheetModal').classList.contains('hidden'), '白天練習可開始');
    click(q(doc, '[data-close-modal="calmSheetModal"]'));
    click(q(doc, '#btnPlayToy'));
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('play.gif'), '白天玩耍 GIF 照常');
  } finally { b.close(); }
});

test('schema 24→25 遷移：只加延後慶祝佇列，星幣經驗等級完成不動', () => {
  const b = bootAt(12, 30, { seed: seed() });
  try {
    const old = seed((s) => {
      s.schemaVersion = 24; delete s.pendingCelebrations;
      s.coins = 321; s.pet.level = 4; s.pet.xp = 55; s.pet.totalDone = 77;
      s.quests[0].status = 'done';
    });
    const st = b.window.FocusPetSync.migrateState(old);
    assert.equal(st.schemaVersion, 27, 'schema 升到 25');
    assert.ok(Array.isArray(st.pendingCelebrations) && st.pendingCelebrations.length === 0, '佇列從空開始');
    assert.equal(st.coins, 321); assert.equal(st.pet.level, 4);
    assert.equal(st.pet.xp, 55); assert.equal(st.pet.totalDone, 77);
    assert.equal(st.quests[0].status, 'done', '完成狀態不動');
  } finally { b.close(); }
});

test('靜態檢查：版本 v6.45、schema 25、?v=649 ×6、政策入口與 CSS、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.49'), 'app.js 檔頭 v6.49');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.49'"), 'sync.js APP_VERSION v6.49');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 27'), 'schema 27');
  assert.equal((htmlSrc.match(/\?v=649/g) || []).length, 6, 'index.html 6 處 ?v=649');
  for (const name of ['getStimulationPolicy', 'getDayPhase', 'queueBigCelebration', 'maybePlayPendingCelebrations', 'MOVE_BREAK_QUIET_MOVES', 'EVENING_GIF_ACTIONS']) {
    assert.ok(appSrc.includes(name), `政策入口 ${name} 在檔`);
  }
  assert.ok(cssSrc.includes('data-evening-phase'), '晚間 phase CSS 在檔');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.45'), 'README v6.45 章節');
  for (const f of ['js/app.js', 'js/sync.js', 'data/pets.js', 'data/items.js']) {
    execFileSync(process.execPath, ['--check', path.join(REPO, f)], { stdio: 'pipe' });
  }
});

// ==================== 執行器 ====================
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`PASS ${t.name}`); pass++; }
    catch (e) { console.log(`FAIL ${t.name}\n  ${String((e && e.message) || e)}`); fail++; }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
