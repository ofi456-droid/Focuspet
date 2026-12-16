// FocusPet v6.43 本地測試 — 小睡陪伴模式＋消耗重算＋時間常數＋示範圖放大＋晚上靜態守衛
// （Shi 2026-12-12 21:45「休息瞬間就恢復體力了 沒有遊戲性」＋21:56「開始做的示意圖太小張了」
//  ＋21:58「晚上不要再青蛙跳了 會讓孩子亢奮 晚上越接近睡覺要更靜態」；專家報告
//  ~/workspace/research_notes/focuspet-energy-duration-audit-20261212/report.md P0）
// 跑法：node tests/v643-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）12:30 — 白天、中午，不睡覺，sky 場景在時段內（睡著測試另外用 22:30）。
// 注意：這是 node 測試，不是瀏覽器 — 真手機上的拖曳手感、圖層縮放清晰度仍需發版後實機驗證。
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
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push(u.text); }, getVoices: () => [] };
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
    dom, window, document, fake, spoken, stored, dumpStorage,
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

// ==================== 小睡陪伴模式 ====================
test('小睡：按休息蜷起來睡、每秒 +1 看得見回、叫醒保留已回的', async () => {
  const b = boot({ seed: seed((s) => { s.pet.energy = 40; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('叫醒牠'), '休息鈕變成叫醒鈕');
    assert.ok(q(doc, '#petMainImg').src.includes('/gifs/sprout/sleep.gif'), '小睡顯示閉眼 sleep.gif');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('小睡一下'), '泡泡說明小睡');
    assert.ok(q(doc, '#petEnergyText').textContent.includes('小睡中'), '活動力文字顯示小睡中');
    assert.equal(b.stored().pet.energy, 40, '按下當下不瞬間回復');
    b.advanceTime(10000);
    await sleep(1150);
    assert.equal(b.stored().pet.energy, 50, '10 秒回 +10（每秒 +1）');
    assert.equal(q(doc, '#petEnergyBar').style.width, '50%', 'bar 跟著長大');
    click(q(doc, '#btnPetRest')); // 叫醒
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('睡一下下也很好，謝謝你'), '提前醒台詞不責備');
    assert.equal(b.stored().pet.energy, 50, '提前醒已回的保留，不扣');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('讓寵物休息一下'), '按鈕變回休息');
  } finally { b.close(); }
});

test('小睡里程碑：回到 30 說好一點了、70 說精神回來囉', async () => {
  const b = boot({ seed: seed((s) => { s.pet.energy = 25; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    b.advanceTime(6000);
    await sleep(1150);
    assert.equal(b.stored().pet.energy, 31, '25 + 6 = 31');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('好一點了'), '跨 30 里程碑台詞');
    b.advanceTime(39000);
    await sleep(1150);
    assert.equal(b.stored().pet.energy, 70, '25 + 45 = 70');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('精神回來囉'), '跨 70 里程碑台詞');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('叫醒牠'), '還在小睡（未到 +50 上限）');
    click(q(doc, '#btnPetRest'));
    assert.equal(b.stored().pet.energy, 70, '叫醒保留 70');
  } finally { b.close(); }
});

test('小睡上限：單次最多 +50 自動醒；睡到 100 也自動醒', async () => {
  let b = boot({ seed: seed((s) => { s.pet.energy = 20; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    b.advanceTime(60000);
    await sleep(1150);
    assert.equal(b.stored().pet.energy, 70, '20 + 50 上限 = 70，不會睡 60 秒回 60');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('讓寵物休息一下'), '到上限自動醒');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('謝謝你讓我休息'), '自動醒感謝台詞');
  } finally { b.close(); }
  b = boot({ seed: seed((s) => { s.pet.energy = 95; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    b.advanceTime(10000);
    await sleep(1150);
    assert.equal(b.stored().pet.energy, 100, '睡到 100 停');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('睡飽了！謝謝你讓我休息'), '睡滿台詞');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('不用休息'), '滿格按鈕說明不用休息');
  } finally { b.close(); }
});

test('小睡中點寵物／摸頭只說噓：不醒、不扣、不給獎勵', async () => {
  const b = boot({ seed: seed((s) => { s.pet.energy = 40; s.pet.happiness = 50; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    click(q(doc, '#petMainImg'));
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('噓'), '點小睡的寵物只說噓');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('叫醒牠'), '沒有被點醒');
    click(q(doc, '#btnPetPat'));
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('小聲一點'), '摸頭也只輕聲提醒');
    assert.equal(b.stored().pet.energy, 40, '不扣活動力');
    assert.equal(b.stored().pet.happiness, 50, '不給玩耍獎勵');
  } finally { b.close(); }
});

test('小睡中完成任務：不擋、照給獎勵、慶祝不跳、小睡背景繼續', async () => {
  const b = boot({ seed: seed((s) => { s.coins = 100; s.pet.energy = 40; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    click(q(doc, '[data-tab="quests"]'));
    const doneBtn = q(doc, '[data-action="quick-daily-arm"]');
    click(doneBtn);
    click(q(doc, '[data-action="quick-daily-arm"]'));
    assert.ok(b.stored().coins > 100, '小睡中完成任務照給星幣');
    assert.ok(!q(doc, '#petAvatarWrapper').classList.contains('pet-act-hop'), '小睡中慶祝不青蛙跳、不吵醒');
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('叫醒牠'), '回小屋還在小睡');
    b.advanceTime(5000);
    await sleep(1150);
    assert.equal(b.stored().pet.energy, 45, '離開做任務期間小睡背景繼續回');
  } finally { b.close(); }
});

// ==================== 消耗端重算 ====================
test('消耗重算：摸頭 −1、裝備玩具 −4、場景玩具 −4、換裝 −2、點寵物 −2', async () => {
  const b = boot({ seed: seed((s) => {
    s.pet.energy = 100;
    s.pet.ownedItems = ['yarn', 'crown'];
    s.pet.equipped = { hat: null, eyewear: null, outfit: null, toy: 'yarn' };
    s.pet.sceneItems = ['yarn', null];
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetPat'));
    assert.equal(b.stored().pet.energy, 99, '摸頭 −1');
    click(q(doc, '#btnPlayToy'));
    assert.equal(b.stored().pet.energy, 95, '裝備玩具 −4');
    click(q(doc, '[data-action="play-scene-item"]'));
    assert.equal(b.stored().pet.energy, 91, '場景玩具 −4（跟裝備玩具統一）');
    click(q(doc, '[data-wardrobe-slot="hat"]'));
    click(q(doc, '[data-action="wardrobe-item"][data-id="crown"]'));
    assert.equal(b.stored().pet.energy, 89, '換裝轉圈 −2');
    await sleep(1400); // 等轉圈結束，點寵物才播得了
    click(q(doc, '#petMainImg'));
    assert.equal(b.stored().pet.energy, 87, '點寵物 −2');
  } finally { b.close(); }
});

test('慶祝不扣能：白天完成任務青蛙跳、活動力不變', () => {
  const b = boot({ seed: seed((s) => { s.coins = 0; s.pet.energy = 80; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="quick-daily-arm"]'));
    click(q(doc, '[data-action="quick-daily-arm"]'));
    assert.ok(b.stored().coins > 0, '星幣照給');
    assert.equal(b.stored().pet.energy, 80, '慶祝不扣活動力');
    assert.ok(q(doc, '#petAvatarWrapper').classList.contains('pet-act-hop'), '白天慶祝照常青蛙跳');
  } finally { b.close(); }
});

// ==================== 照顧漸進到帳 ====================
test('餵食數字 3 秒漸進到帳；中途反悔取消 tween 並還原', async () => {
  const b = boot({ seed: seed((s) => { s.coins = 200; s.pet.hunger = 50; s.pet.happiness = 50; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    assert.equal(b.stored().pet.hunger, 50, '按下當下不瞬間跳滿');
    b.advanceTime(1500);
    await sleep(350);
    const mid = b.stored().pet.hunger;
    assert.ok(mid > 50 && mid < 75, `一半時間數字走到一半（${mid}）`);
    b.advanceTime(1500);
    await sleep(350);
    assert.equal(b.stored().pet.hunger, 75, '3 秒到帳 75');
    assert.equal(b.stored().pet.happiness, 60, '開心到帳 60');
  } finally { b.close(); }
  const b2 = boot({ seed: seed((s) => { s.coins = 200; s.pet.hunger = 50; s.pet.happiness = 50; }) });
  try {
    const doc = b2.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    b2.advanceTime(1000);
    await sleep(350);
    assert.ok(b2.stored().pet.hunger > 50, 'tween 進行中數字已走一部分');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    assert.equal(b2.stored().pet.hunger, 50, '中途反悔還原飢餓');
    b2.advanceTime(5000);
    await sleep(600);
    assert.equal(b2.stored().pet.hunger, 50, 'tween 已取消，不會把還原的值寫回去');
    assert.equal(b2.stored().coins, 200, '退錢完整');
  } finally { b2.close(); }
});

// ==================== 時間常數 ====================
test('時間常數：arm 20 秒還有效、反悔窗 120 秒、toast 分流', async () => {
  // 兩段確認：第一下後 15 秒再點還算數（以前 10 秒就失效）
  let b = boot({ seed: seed((s) => { s.coins = 200; s.pet.hunger = 50; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    b.advanceTime(15000);
    await sleep(50);
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    assert.equal(b.stored().coins, 185, '15 秒後第二下還算數（arm 20 秒）');
  } finally { b.close(); }
  // 反悔窗：完成後 90 秒還能反悔（以前 60 秒）
  b = boot({ seed: seed((s) => { s.coins = 0; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="toggle-now-next"]')); // 看全部任務，反悔鈕在完成卡上
    const btn = q(doc, '[data-action="quick-daily-arm"]');
    click(btn);
    click(q(doc, '[data-action="quick-daily-arm"]'));
    const coinsAfter = b.stored().coins;
    assert.ok(coinsAfter > 0, '完成給幣');
    b.advanceTime(90000);
    click(q(doc, '[data-action="undo-complete"]'));
    assert.equal(b.stored().coins, 0, '90 秒後反悔還有效（窗 120 秒）');
  } finally { b.close(); }
  // toast：短句 4.5 秒
  b = boot({ seed: seed((s) => { s.pet.energy = 100; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    const toast = doc.querySelector('#toastContainer > div');
    assert.ok(toast, 'toast 出現');
    assert.equal(toast.dataset.durationMs, '4500', '一般 toast 4.5 秒');
  } finally { b.close(); }
});

test('旅行過場：顯示後點一下就關', () => {
  const b = boot({ seed: seed((s) => { s.coins = 200; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="select-scene"][data-id="oasis"]'));
    click(q(doc, '[data-action="select-scene"][data-id="oasis"]'));
    const ov = q(doc, '#sceneTravelOverlay');
    assert.ok(!ov.classList.contains('hidden'), '過場顯示');
    click(ov);
    assert.ok(ov.classList.contains('hidden'), '點一下先關');
  } finally { b.close(); }
});

// ==================== 示範圖放大 ====================
test('示範圖放大：Now 卡佔卡寬 62%、專注 176px、控制列 sticky、emoji 退場同尺寸（v6.67 再放大）', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const nowGif = q(doc, '.now-demo-gif');
    assert.ok(nowGif.className.includes('w-full') && nowGif.parentElement.className.includes('w-[62%]'), 'Now 卡示範佔卡寬 62%');
    const nowEmoji = q(doc, '.now-demo-emoji');
    assert.ok(nowEmoji.className.includes('w-full') && nowEmoji.className.includes('aspect-square'), 'Now 卡 emoji 退場同尺寸');
    click(q(doc, '[data-action="focus-daily"]'));
    assert.ok(!q(doc, '#focusOverlay').classList.contains('hidden'), '專注畫面打開');
    assert.ok(q(doc, '#focusDemoGif').className.includes('w-44'), '專注示範 176px');
    assert.ok(q(doc, '#focusDemoEmoji').className.includes('w-44'), '專注 emoji 退場同尺寸');
    assert.ok(htmlSrc.includes('sticky bottom-0'), '專注控制列 sticky 貼底，360×740 按得到');
  } finally { b.close(); }
});

// ==================== 晚上靜態守衛 ====================
test('晚上梯度 B=21:45：19:50 不跳不轉、20:50 只溫和、21:20 晚安模式、21:50 入睡', () => {
  let b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 19, 50, 0], randomValue: 0.99 });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#petMainImg'));
    const cls = q(doc, '#petAvatarWrapper').className;
    assert.ok(!cls.includes('pet-act-hop') && !cls.includes('pet-act-spin'), '19:50（B−120 後）點寵物沒有青蛙跳／轉圈');
    assert.ok(/pet-act-(stretch|yawn|daydream)/.test(cls), '19:50 只做溫和動作');
  } finally { b.close(); }
  b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 20, 50, 0], randomValue: 0.99 });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#petMainImg'));
    const cls = q(doc, '#petAvatarWrapper').className;
    assert.ok(/pet-act-(stretch|yawn|daydream)/.test(cls), '20:50（B−60 後）點寵物只做溫和動作');
    assert.ok(!cls.includes('pet-act-hop') && !cls.includes('pet-act-spin'), '20:50 不跳不轉');
  } finally { b.close(); }
  b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 21, 20, 0], randomValue: 0.99 });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!q(doc, '#windDownOverlay').classList.contains('hidden'), '21:20（B−30 晚安模式）降溫暗膜開啟');
    click(q(doc, '#petMainImg'));
    const cls = q(doc, '#petAvatarWrapper').className;
    assert.ok(/pet-act-(yawn|daydream)/.test(cls), '21:20 點寵物只回打哈欠／發呆');
    assert.ok(!q(doc, '#petSpeechBubble').textContent.includes('睡著了'), '21:20 還沒入睡（睡前任務時間）');
  } finally { b.close(); }
  b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 21, 50, 0], randomValue: 0.99 });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('睡著了'), '21:50（B 後）寵物入睡');
    assert.ok(q(doc, '#petMainImg').src.includes('/gifs/sprout/sleep.gif'), '入睡顯示閉眼 sleep.gif');
  } finally { b.close(); }
  // 白天照舊：隨機到最後一個動作是青蛙跳
  b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 12, 30, 0], randomValue: 0.99 });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#petMainImg'));
    assert.ok(q(doc, '#petAvatarWrapper').className.includes('pet-act-hop'), '白天點寵物照常會青蛙跳');
  } finally { b.close(); }
});

test('晚上慶祝：19:50 完成任務改伸懶腰不青蛙跳，獎勵照給', () => {
  const b = boot({ seed: seed((s) => { s.coins = 0; s.pet.energy = 80; }), fakeTime: [2026, 11, 12, 19, 50, 0] });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="quick-daily-arm"]'));
    click(q(doc, '[data-action="quick-daily-arm"]'));
    assert.ok(b.stored().coins > 0, '晚上完成任務星幣照給');
    assert.equal(b.stored().pet.energy, 80, '慶祝不扣能');
    const cls = q(doc, '#petAvatarWrapper').className;
    assert.ok(cls.includes('pet-act-stretch') && !cls.includes('pet-act-hop'), '19:45 後慶祝改伸懶腰');
  } finally { b.close(); }
});

// ==================== 靜態檢查 ====================
test('靜態檢查：版本 v6.43、schema 24、?v=643 ×6、常數與晚上守衛、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.79'), 'app.js 檔頭 v6.79');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.79'"), 'APP_VERSION v6.79');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31（小睡只放記憶體）');
  assert.equal((htmlSrc.match(/\?v=679/g) || []).length, 6, '?v=679 ×6');
  assert.equal((htmlSrc.match(/\?v=643/g) || []).length, 0, '沒有殘留 ?v=643');
  assert.ok(appSrc.includes('CONFIRM_ARM_MS = 20000'), '兩段確認 20 秒');
  assert.ok(appSrc.includes('DELETE_ARM_MS = 30000'), '刪除類 30 秒');
  assert.equal((appSrc.match(/DELETE_ARM_MS/g) || []).length, 3, '刪除 arm 兩處都用 30 秒');
  assert.ok(appSrc.includes('UNDO_WINDOW_MS = 120000'), '反悔窗 120 秒');
  assert.ok(appSrc.includes('SCENARIO_RECORD_CAP_MS = 10000'), '錄音上限 10 秒');
  assert.ok(appSrc.includes('NAP_MAX_GAIN = 50'), '小睡單次上限 +50');
  assert.ok(!appSrc.includes('restoreEnergy(40)'), '瞬間 +40 已移除');
  assert.ok(appSrc.includes('LIGHTS_OUT_MIN = 21 * 60 + 45'), '關燈 B＝21:45');
  assert.ok(appSrc.includes("tapActionIds: ['yawn', 'daydream']"), 'v6.45 政策：21:15 晚安模式點寵物只剩哈欠／發呆');
  assert.ok(appSrc.includes("idleActionIds: ['stretch', 'yawn', 'daydream']"), 'v6.45 政策：19:45 動作池排除跳躍轉圈');
  assert.ok(appSrc.includes('MOVE_BREAK_QUIET_MOVES'), 'v6.45 晚間動一動改安靜版（無青蛙跳）');
  assert.ok(cssSrc.includes('travel-across 3s'), '旅行過場動畫 3 秒');
  assert.ok(cssSrc.includes('.pet-napping #petMainImg'), '小睡呼吸起伏 CSS');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.44'), 'README v6.44 章節');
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
