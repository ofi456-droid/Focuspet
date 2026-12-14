// FocusPet v6.39 本地測試 — 衣櫃 40 件新品圖片接上顯示（Shi 2026-12-12 19:00「開始把 40 張圖下載下來、接進衣櫃」）
// 跑法：node tests/v639-test.js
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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], reducedMotion = false } = {}) {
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
  window.matchMedia = (query) => ({ matches: !!reducedMotion && query.includes('prefers-reduced-motion'), media: query, addEventListener() {}, removeEventListener() {} });
  const intervals = [];
  window.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; };
  window.clearInterval = () => {};
  // v6.36：閒置動作改 setTimeout 90–120 秒隨機 — 長計時器攔下來手動觸發，短的照常真的跑
  const timeouts = [];
  const realSetTimeout = window.setTimeout.bind(window);
  const realClearTimeout = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => {
    if (ms >= 3600) { const t = { fn, ms, id: `fake-${timeouts.length}` }; timeouts.push(t); return t.id; }
    return realSetTimeout(fn, ms, ...args);
  };
  window.clearTimeout = (id) => {
    const i = timeouts.findIndex((t) => t.id === id);
    if (i >= 0) timeouts.splice(i, 1); else realClearTimeout(id);
  };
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
    dom, window, document, fake, spoken, stored, dumpStorage, intervals, timeouts,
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


function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function toastText(doc) { return q(doc, '#toastContainer').textContent; }
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }


// ==================== 衣櫃新品圖片 ====================
function seedWardrobe(mutator) {
  return seed((s) => {
    s.pet.ownedItems = ['item-17', 'item-27', 'item-37', 'item-47', 'item-48', 'crown'];
    s.pet.equipped = { hat: 'item-17', eyewear: 'item-27', outfit: 'item-37', toy: 'item-47' };
    s.pet.sceneItems = ['item-47', 'item-48'];
    if (mutator) mutator(s);
  });
}

test('資料：40 件新品都有 img 且檔案在磁碟上，原有 16 件無 img，價格不變', () => {
  const b = boot();
  try {
    const items = b.window.FocusPetItems.WARDROBE_ITEMS;
    assert.equal(items.length, 68, '衣櫃共 68 件（v6.49 每週新品第一季 +12）');
    const withImg = items.filter((i) => i.img);
    assert.equal(withImg.length, 52, '52 件有 img（40 件新品＋12 件每週新品）');
    for (let n = 17; n <= 68; n++) {
      const it = items.find((i) => i.id === `item-${n}`);
      assert.ok(it, `item-${n} 存在`);
      assert.ok(it.img === `assets/wardrobe/item-${n}.webp` || it.img === `assets/wardrobe/item-${n}.webp?v=642`, `item-${n} img 路徑（重畫的 22/38 帶 cache-bust）`);
      assert.ok(fs.existsSync(path.join(REPO, it.img.split('?')[0])), `${it.img} 檔案在磁碟上`);
      assert.ok(it.emoji, `item-${n} emoji 保留作退場`);
    }
    const original = items.filter((i) => !/^item-\d+$/.test(i.id));
    assert.equal(original.length, 16, '原有 16 件');
    assert.ok(original.every((i) => !i.img), '原有 16 件維持 emoji、無 img');
    // 經濟：原 56 件總價照舊 2,245；v6.49 每週新品 12 件合計 1,200，總價 3,445
    assert.equal(items.filter((i) => !i.spotlightFrom).reduce((sum, i) => sum + i.cost, 0), 2245, '原 56 件總價 2245 不變');
    assert.equal(items.reduce((sum, i) => sum + i.cost, 0), 3445, '衣櫃總價 3445（2245＋每週新品 1200）');
  } finally { b.close(); }
});

test('衣櫃卡片：四分類新品顯示圖片（lazy＋alt），原有品顯示 emoji，容器固定高度', () => {
  const b = boot({ seed: seedWardrobe() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const expect = { hat: ['item-17', 'crown'], eyewear: ['item-27', 'glasses'], outfit: ['item-37', 'scarf'], toy: ['item-47', 'yarn'] };
    for (const [slot, [imgId, emojiId]] of Object.entries(expect)) {
      click(q(doc, `[data-wardrobe-slot="${slot}"]`));
      const card = q(doc, `[data-action="wardrobe-item"][data-id="${imgId}"]`);
      const img = card.querySelector('img');
      assert.ok(img, `${slot} 新品卡片有圖片`);
      assert.equal(img.getAttribute('src'), `assets/wardrobe/${imgId}.webp`, `${imgId} 圖片路徑`);
      assert.equal(img.getAttribute('loading'), 'lazy', '卡片圖 lazy loading');
      assert.ok(img.getAttribute('alt'), 'alt 是配件名字');
      assert.ok(img.className.includes('w-14') && img.className.includes('object-contain'), '固定尺寸不跳版');
      const fallback = img.nextElementSibling;
      assert.ok(fallback && fallback.style.display === 'none' && fallback.textContent.trim(), 'emoji 退場先藏好');
      const oldCard = q(doc, `[data-action="wardrobe-item"][data-id="${emojiId}"]`);
      assert.ok(!oldCard.querySelector('img'), `${emojiId} 原有品維持 emoji、無圖片`);
    }
    // 該分類全部新品都有圖（帽子 10 件）
    click(q(doc, '[data-wardrobe-slot="hat"]'));
    const hatImgs = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"] img');
    assert.equal(hatImgs.length, 10, '帽子分類 10 件新品都有圖');
  } finally { b.close(); }
});

test('穿戴疊圖＋玩具按鈕＋場景玩具位：顯示圖片，微調 transform 套在圖片內層', () => {
  const b = boot({ seed: seedWardrobe((s) => {
    s.pet.tune = { [s.pet.typeId]: { hat: { dx: 5, dy: -3, scale: 1.2, rot: 10 }, eyewear: { dx: 0, dy: 0, scale: 1, rot: 0 }, outfit: { dx: 0, dy: 0, scale: 1, rot: 0 } } };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const hatImg = q(doc, '#petSlotHatInner img');
    assert.equal(hatImg.getAttribute('src'), 'assets/wardrobe/item-17.webp', '帽子疊圖是圖片');
    assert.ok(hatImg.className.includes('pointer-events-none'), '圖片不吃手勢，拖曳落在內層');
    assert.equal(hatImg.getAttribute('draggable'), 'false', '圖片不可原生拖曳');
    assert.ok(q(doc, '#petSlotEyewearInner img'), '眼鏡疊圖是圖片');
    assert.ok(q(doc, '#petSlotOutfitInner img'), '衣服疊圖是圖片');
    const toyImg = q(doc, '#petSlotToy img');
    assert.equal(toyImg.getAttribute('src'), 'assets/wardrobe/item-47.webp', '右下角玩具按鈕是圖片');
    // 微調 transform 套在內層 span（圖片的父層），跟 emoji 時同一層
    const inner = q(doc, '#petSlotHatInner');
    assert.ok(inner.style.transform.includes('translate(5px, -3px)'), '微調位移套在內層');
    assert.ok(inner.style.transform.includes('scale(1.2)'), '微調大小套在內層');
    assert.ok(inner.style.transform.includes('rotate(10deg)'), '微調角度套在內層');
    // 場景玩具位
    const slotImg = q(doc, '#sceneSlot0 [data-action="play-scene-item"] img');
    assert.equal(slotImg.getAttribute('src'), 'assets/wardrobe/item-47.webp', '場景玩具位是圖片');
    assert.ok(q(doc, '#sceneSlot1 [data-action="play-scene-item"] img'), '第二個場景玩具位也是圖片');
  } finally { b.close(); }
});

test('選玩具小卡＋微調分頁：縮圖顯示，選中圈與抓取墊 CSS 照常', () => {
  const b = boot({ seed: seedWardrobe((s) => { s.pet.sceneItems = [null, null]; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#sceneSlot0 [data-action="scene-slot"]'));
    const chip = q(doc, '[data-action="place-scene-item"][data-id="item-47"]');
    assert.ok(chip.querySelector('img'), '選玩具小卡有縮圖');
    assert.ok(chip.textContent.includes('泡泡吹管'), '小卡名字照常');
    // 微調面板分頁縮圖
    click(q(doc, '#btnTuneAccessories'));
    assert.ok(!q(doc, '#tunePanel').classList.contains('hidden'), '微調面板打開');
    const tabs = qa(doc, '[data-action="tune-select"]');
    assert.equal(tabs.length, 4, 'v6.67 分頁籤 4 個（含玩具）');
    assert.ok(tabs.every((t) => t.querySelector('img')), '每個分頁籤都有配件縮圖');
    assert.ok(q(doc, '#tuneSlotRows p img'), '「正在調」那一行有縮圖');
    click(q(doc, '[data-action="tune-cancel"]'));
  } finally { b.close(); }
});

test('圖片載入失敗：藏起破圖換回 emoji（卡片與疊圖都是），不出現破圖', () => {
  const b = boot({ seed: seedWardrobe() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const cardImg = q(doc, '[data-action="wardrobe-item"][data-id="item-17"] img');
    cardImg.dispatchEvent(new b.window.Event('error'));
    assert.equal(cardImg.style.display, 'none', '卡片破圖藏起來');
    const fb = cardImg.nextElementSibling;
    assert.notEqual(fb.style.display, 'none', '卡片 emoji 退場出現');
    assert.equal(fb.textContent.trim(), '🍓', '退場的是原本 emoji');
    const hatImg = q(doc, '#petSlotHatInner img');
    hatImg.dispatchEvent(new b.window.Event('error'));
    assert.equal(hatImg.style.display, 'none', '疊圖破圖藏起來');
    assert.equal(hatImg.nextElementSibling.textContent.trim(), '🍓', '疊圖退回 emoji');
  } finally { b.close(); }
});

test('換裝與卸下：圖片跟著換、卸下清空，擁有／穿戴狀態照常存檔', () => {
  const b = boot({ seed: seedWardrobe((s) => { s.pet.ownedItems.push('item-18'); }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-wardrobe-slot="hat"]'));
    click(q(doc, '[data-action="wardrobe-item"][data-id="item-18"]'));
    assert.equal(q(doc, '#petSlotHatInner img').getAttribute('src'), 'assets/wardrobe/item-18.webp', '換上 item-18 圖片跟著換');
    assert.equal(b.stored().pet.equipped.hat, 'item-18', '穿戴狀態存檔');
    click(q(doc, '[data-action="wardrobe-item"][data-id="item-18"]'));
    assert.ok(q(doc, '#petSlotHat').classList.contains('hidden'), '卸下後帽子位藏起來');
    assert.equal(q(doc, '#petSlotHatInner').innerHTML, '', '卸下後內層清空');
    assert.equal(b.stored().pet.equipped.hat, null, '卸下狀態存檔');
  } finally { b.close(); }
});

test('靜態檢查：版本標記 v6.41、schema 24、?v=642 ×6、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'APP_VERSION v6.76');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31（圖片路徑不進存檔）');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, '?v=676 ×6');
  assert.equal((htmlSrc.match(/\?v=638/g) || []).length, 0, '無殘留 ?v=638');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.39'), 'README v6.39 章節');
  assert.ok(appSrc.includes('function wardrobeIconHtml'), '圖片＋emoji 退場 helper 在檔');
});

(async () => {
  let passed = 0, failed = 0;
  for (const t of tests) {
    try { await t.fn(); passed++; console.log(`PASS ${t.name}`); }
    catch (e) { failed++; console.log(`FAIL ${t.name}\n  ${e.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
