// FocusPet v6.33 本地測試 — 場景拖著看（拖背景，場景跟寵物一起上下左右移動）
// 跑法：node tests/v633-test.js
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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0] } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  const FIXED = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [FIXED])); }
    static now() { return FIXED; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = FIXED;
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

// 幾何 stub（jsdom 沒有排版）：桌機舞台 800×288、寵物 240、擺設位 64 在左右兩邊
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

// ==================== 拖背景：場景跟寵物一起移 ====================
test('拖背景：場景跟寵物一起移、寵物百分比不變、放開存下來、不播動作不扣活動力', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    const area = q(doc, '#petMoveArea');
    const layer = q(doc, '#sceneWorldLayer');
    const wrap = q(doc, '#petAvatarWrapper');
    assert.equal(layer.style.transform, 'translate(0px)', '沒拖過的場景置中');
    assert.equal(wrap.style.translate, 'calc(-50% + 0px) calc(-50% + 0px)', '沒拖過寵物不偏移');
    assert.ok(layer.style.backgroundImage.includes('sky.jpg'), `場景圖在圖層上：${layer.style.backgroundImage}`);
    assert.equal(q(doc, '#petStageCard').style.backgroundImage, '', '卡片不再背場景圖（只留漸層）');
    const bubbleBefore = q(doc, '#petSpeechBubble').textContent;
    drag(area, win, 100, 50, [[160, 70]]); // 往右 60、往下 20（v6.58 pan 範圍 ±8%）
    assert.equal(layer.style.transform, 'translate(60px, 20px)', '場景圖層跟著手指移');
    assert.equal(wrap.style.translate, 'calc(-50% + 60px) calc(-50% + 20px)', '寵物跟場景一起移（同樣位移）');
    assert.equal(wrap.style.left, '50%', '寵物百分比位置不變（拖的是場景，不是寵物）');
    assert.equal(wrap.style.top, '50%', '寵物百分比位置不變');
    const pan = JSON.parse(win.localStorage.getItem(PAN_KEY));
    assert.deepEqual(pan.sky, { x: 60, y: 20 }, '放開就存下來（px、相對於置中）');
    assert.equal(q(doc, '#petSpeechBubble').textContent, bubbleBefore, '拖場景不講話');
    assert.equal(b.stored().pet.energy, 100, '拖場景不播動作、不扣活動力');
    assert.equal(b.stored().schemaVersion, 31, '拖場景不動 schema');
    const rawState = win.localStorage.getItem(STORAGE_KEY);
    assert.ok(!rawState.includes('fp_scene_pan') && !rawState.includes('scenePan'), 'pan 不進同步 state');
  } finally { b.close(); }
});

test('拖背景：拖到邊邊夾住、不露空白', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    const area = q(doc, '#petMoveArea');
    const layer = q(doc, '#sceneWorldLayer');
    const wrap = q(doc, '#petAvatarWrapper');
    // v6.58 圖層 116%×116%：左右最多拖舞台寬 8%（64px）、上下最多拖舞台高 8%（23.04px）
    drag(area, win, 100, 50, [[10100, 10050]]);
    assert.equal(layer.style.transform, 'translate(64px, 23.04px)', '往右下拖到底夾在圖層邊邊');
    assert.deepEqual(JSON.parse(win.localStorage.getItem(PAN_KEY)).sky, { x: 64, y: 23 }, '夾住的位置存下來也是夾住的');
    drag(area, win, 500, 200, [[-19500, -19800]]);
    assert.equal(layer.style.transform, 'translate(-64px, -23.04px)', '往左上拖到底也夾住');
    assert.equal(wrap.style.translate, 'calc(-50% - 64px) calc(-50% - 23.04px)', '寵物跟著夾住的 pan 一起移');
  } finally { b.close(); }
});

test('拖背景：寵物在邊邊時 pan 夾住、寵物不被拖消失', () => {
  const b = boot({ seed: seed(), flags: { [POS_KEY]: JSON.stringify({ sky: { x: 85, y: 50 } }) } });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    const wrap = q(doc, '#petAvatarWrapper');
    assert.equal(wrap.style.left, '85%', '寵物先在右邊（中心 680px）');
    // v6.58 圖層本身只能拖 64px（±8%），比寵物中心到舞台右緣的 120px 還小 → pan 夾在 64px
    drag(q(doc, '#petMoveArea'), win, 100, 144, [[10100, 144]]);
    assert.equal(q(doc, '#sceneWorldLayer').style.transform, 'translate(64px)', 'pan 夾住不露空白、寵物留在舞台裡');
    assert.equal(JSON.parse(win.localStorage.getItem(PAN_KEY)).sky.x, 64, '夾住的 pan 存下來');
  } finally { b.close(); }
});

test('拖背景：pan 按場景分開記，換場景還原、重開還原', () => {
  const b = boot({ seed: seed(), flags: {
    fp_dev_unlock_all: '1',
    fp_dev_unlock_until: String(new Date(2026, 11, 12, 13, 30).getTime()),
    [PAN_KEY]: JSON.stringify({ sky: { x: 80, y: 36 }, forest: { x: -50, y: -20 } }),
  } });
  try {
    const { document: doc } = b;
    const layer = q(doc, '#sceneWorldLayer');
    assert.equal(layer.style.transform, 'translate(80px, 36px)', 'sky 的 pan 還原');
    click(q(doc, '[data-action="select-scene"][data-id="forest"]'));
    assert.equal(b.stored().pet.sceneId, 'forest', '切到 forest');
    assert.equal(layer.style.transform, 'translate(-50px, -20px)', 'forest 的 pan 還原');
    click(q(doc, '[data-action="select-scene"][data-id="sky"]'));
    assert.equal(layer.style.transform, 'translate(80px, 36px)', '切回 sky 還是原來的位置');
    const storage = b.dumpStorage();
    const b2 = boot({ storage });
    try {
      assert.equal(q(b2.document, '#sceneWorldLayer').style.transform, 'translate(80px, 36px)', '重開後 sky 的 pan 還原');
    } finally { b2.close(); }
  } finally { b.close(); }
});

// ==================== 拖過場景後，拖寵物／點寵物照常 ====================
test('拖過場景後拖寵物照常，而且不會蓋住擺設位', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    const area = q(doc, '#petMoveArea');
    const wrap = q(doc, '#petAvatarWrapper');
    drag(area, win, 100, 144, [[164, 144]]); // 先把場景往右拖 64px（v6.58 上限）
    drag(wrap, win, 480, 144, [[560, 144]]); // 再把寵物往右拖 80px＝舞台寬 10%
    assert.equal(wrap.style.left, '60%', '拖過場景後拖寵物照常（百分比照算）');
    drag(wrap, win, 560, 144, [[1200, 144]]); // 寵物拖到底：畫面中心夾在 608px（擺設位左緣 736 − 間隔 8 − 半寬 120）
    assert.equal(wrap.style.left, '68%', '夾住換回百分比（(608−64)/800＝68%）');
    const petRightEdge = 0.68 * 800 + 64 + 120;
    assert.ok(petRightEdge < 736, `寵物右緣 ${petRightEdge}px 不蓋住右邊擺設位（736px 起）`);
    assert.deepEqual(JSON.parse(win.localStorage.getItem(PAN_KEY)).sky, { x: 64, y: 0 }, '拖寵物不改 pan');
  } finally { b.close(); }
});

test('點寵物照常播動作；拖完寵物放開不誤播（拖過場景也一樣）', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    drag(q(doc, '#petMoveArea'), win, 100, 144, [[164, 144]]); // 先拖場景
    const img = q(doc, '#petMainImg');
    img.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 480, clientY: 144, pointerId: 1 }));
    img.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: 482, clientY: 145, pointerId: 1 }));
    img.click();
    assert.equal(b.stored().pet.energy, 98, '點一下播動作，活動力 −2（v6.44）');
    drag(q(doc, '#petAvatarWrapper'), win, 480, 144, [[560, 144]]); // 真的拖寵物
    img.click(); // 拖完放開冒出的 click
    assert.equal(b.stored().pet.energy, 98, '拖完放開不誤播動作');
  } finally { b.close(); }
});

test('拖寵物不會 pan 場景', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    drag(q(doc, '#petAvatarWrapper'), win, 400, 144, [[480, 144]]);
    assert.equal(q(doc, '#petAvatarWrapper').style.left, '60%', '寵物拖走了');
    assert.equal(q(doc, '#sceneWorldLayer').style.transform, 'translate(0px)', '場景沒跟著 pan');
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '拖寵物不存 pan');
  } finally { b.close(); }
});

// ==================== 擺設位、調整模式、睡著、滑鼠 ====================
test('擺設位固定在舞台邊、拖完場景還點得到', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    drag(q(doc, '#petMoveArea'), win, 100, 144, [[10000, 144]]); // 場景拖到底
    const area = q(doc, '#petMoveArea');
    const layer = q(doc, '#sceneWorldLayer');
    const slot0 = q(doc, '#sceneSlot0');
    const slot1 = q(doc, '#sceneSlot1');
    assert.equal(slot0.parentElement, area, '左擺設位掛在舞台上，不在場景圖層裡');
    assert.equal(slot1.parentElement, area, '右擺設位掛在舞台上，不在場景圖層裡');
    assert.ok(!layer.contains(slot0) && !layer.contains(slot1), '擺設位不跟著場景移');
    assert.ok(slot0.className.includes('left-0') && slot1.className.includes('right-0'), '擺設位固定在舞台左右邊');
    click(q(doc, '#sceneSlot0 [data-action="scene-slot"]'));
    assert.ok(!q(doc, '#sceneItemPicker').classList.contains('hidden'), '拖完場景，擺設位的 ＋ 還點得開選擇器');
  } finally { b.close(); }
});

test('調整模式開著時拖背景不 pan', () => {
  const b = boot({ seed: seed((s) => { s.pet.ownedItems = ['crown']; s.pet.equipped.hat = 'crown'; }) });
  try {
    const { document: doc, window: win } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnTuneAccessories'));
    assert.ok(!q(doc, '#tunePanel').classList.contains('hidden'), '調整面板應該打開');
    stubDesktopStage(b);
    const before = q(doc, '#sceneWorldLayer').style.transform;
    drag(q(doc, '#petMoveArea'), win, 100, 144, [[300, 200]]);
    assert.equal(q(doc, '#sceneWorldLayer').style.transform, before, '調整模式：拖背景場景不動');
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '調整模式不存 pan');
  } finally { b.close(); }
});

test('睡著時拖背景：場景會動、寵物不醒、不播動作', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 22, 30, 0] });
  try {
    const { document: doc, window: win } = b;
    assert.ok(!q(doc, '#petSleepBadge').classList.contains('hidden'), '22:30 寵物應該睡著（💤 徽章）');
    stubDesktopStage(b);
    drag(q(doc, '#petMoveArea'), win, 100, 144, [[180, 180]]);
    const sceneId = b.stored().pet.sceneId;
    assert.deepEqual(JSON.parse(win.localStorage.getItem(PAN_KEY))[sceneId], { x: 80, y: 0 }, '睡著也可以拖場景看（v6.69 夜間在小屋：寬房間左右滑、上下鎖定）');
    assert.ok(!q(doc, '#petSleepBadge').classList.contains('hidden'), '拖完還是睡著');
    assert.ok(q(doc, '#petAvatarWrapper').classList.contains('pet-sleeping'), '睡覺狀態不變');
    assert.equal(b.stored().pet.energy, 100, '拖場景不叫醒、不播動作、不扣活動力');
  } finally { b.close(); }
});

test('滑鼠拖背景也可以 pan（右鍵不 pan）', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc, window: win } = b;
    stubDesktopStage(b);
    const area = q(doc, '#petMoveArea');
    const mouseDrag = (button, x0, x1) => {
      area.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x0, clientY: 144, pointerId: 2, button, pointerType: 'mouse' }));
      area.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: x1, clientY: 144, pointerId: 2, button, pointerType: 'mouse' }));
      area.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: x1, clientY: 144, pointerId: 2, button, pointerType: 'mouse' }));
    };
    mouseDrag(0, 100, 160);
    assert.equal(q(doc, '#sceneWorldLayer').style.transform, 'translate(60px)', '滑鼠左鍵拖背景會 pan');
    mouseDrag(2, 160, 400);
    assert.equal(q(doc, '#sceneWorldLayer').style.transform, 'translate(60px)', '右鍵拖不 pan');
  } finally { b.close(); }
});

// ==================== 靜態檢查：版本、圖層、touch-action ====================
test('版本與靜態檢查：v6.58、場景圖層 116%×116%、舞台 touch-action pan-y（v6.70）', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.70'), 'app.js 檔頭 v6.70');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.70'"), 'sync.js APP_VERSION v6.70');
  assert.equal((htmlSrc.match(/\?v=670/g) || []).length, 6, 'index.html 6 處 ?v=670');
  assert.equal((htmlSrc.match(/\?v=632/g) || []).length, 0, 'index.html 沒有殘留 ?v=632');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.33'), 'README 有 v6.33 章節');
  assert.ok(htmlSrc.includes('id="sceneWorldLayer"'), 'index.html 有場景圖層');
  assert.ok(/id="sceneWorldLayer" class="[^"]*w-\[116%\][^"]*h-\[116%\]/.test(htmlSrc), '場景圖層 116%×116%（v6.58 不裁地標）');
  assert.ok(/id="petMoveArea" class="[^"]*overflow-hidden/.test(htmlSrc), '舞台是窗戶（overflow-hidden，圖層邊邊不露出來）');
  assert.ok(/#petMoveArea\s*\{[^}]*touch-action:\s*pan-y/s.test(cssSrc), '舞台 touch-action: pan-y（v6.70 直向捲頁、橫向滑房間）');
  assert.ok(/#sceneWorldLayer\s*\{[^}]*left:\s*-8%[^}]*top:\s*-8%/s.test(cssSrc), '圖層置中偏移 -8%/-8%');
  assert.ok(/#scenePickerRow\s*\{[^}]*touch-action:\s*pan-x/s.test(cssSrc), '縮圖列 pan-x 不受影響');
  assert.ok(appSrc.includes('fp_scene_pan') && appSrc.includes('setupScenePan'), 'app.js 有 pan 存檔與拖曳設定');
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
