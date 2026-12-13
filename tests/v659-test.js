// FocusPet v6.61 本地測試 — 夜間小屋睡覺畫面修復（Shi 真機截圖：灰霧／圓泡泡／藥丸被子／空地板）
// 測試模式開著時睡覺呈現整套沒觸發、暖暗膜蓋全頁像卡住）
// 跑法：node tests/v654-test.js（需要 ~/workspace/tools/jsdom 的 jsdom）
// 假時間預設 2026-12-12（週六）12:30（中午，sky 場景）。拖曳手感／擁擠度仍需真機驗。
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



// 芽芽階段 2（level 3）＋穿戴 pilot 4 件＋微調成果
function sprout2Seed(extra) {
  return seed((s) => {
    s.pet.typeId = 'sprout';
    s.pet.level = 3;
    s.petStats = { sprout: { xp: 200, level: 3, name: s.pet.name } };
    s.pet.wardrobe = ['item-57', 'item-60', 'item-59', 'item-58'];
    s.pet.equipped = { hat: 'item-57', eyewear: 'item-60', outfit: 'item-59', toy: 'item-58' };
    s.pet.tune = { sprout: { hat: { dx: 6, dy: -4, scale: 1.1, rot: 5 } } };
    if (extra) extra(s);
  });
}

const ALL_PETS = ['sprout', 'spark', 'fox', 'owl', 'otter', 'dragon', 'mechrex'];

// Shi 真機同款穿搭：粉紅蝴蝶結＋墨鏡＋紅圍巾＋毛線球（原 16 件 emoji 配件）
function shiSeed(extra) {
  return seed((s) => {
    s.pet.typeId = 'sprout';
    s.pet.level = 3;
    s.pet.energy = 100;
    s.petStats = { sprout: { xp: 200, level: 3, name: s.pet.name } };
    s.pet.ownedItems = ['bow', 'glasses', 'scarf', 'yarn'];
    s.pet.equipped = { hat: 'bow', eyewear: 'glasses', outfit: 'scarf', toy: 'yarn' };
    s.pet.paperdoll = { version: 1, enabledPets: ALL_PETS.slice() };
    if (extra) extra(s);
  });
}


// v6.61 夜間小屋睡覺畫面修復（Shi 真機截圖 v6.58 03:42 暴龍階段 1）：
// 整個舞台灰霧、寵物小小一隻在圓泡泡裡、深藍藥丸被子浮在下面、下方三分之一空地板格子。
// 根源三個：夜色三層壓暗（brightness 0.58＋灰藍膜 0.42＋全站暖暗膜）把粉彩壓成灰；
// v6.55 只開芽芽的存檔 enabledPets=['sprout'] 換寵物退回舊圓框圖（開關卻顯示開著）；
// 被子高 25% 橢圓＋寵物 208px 置中，構圖浮空。

test('v6.55 只開芽芽的存檔：換暴龍也用紙娃娃閉眼底圖（圓泡泡根源回歸）', () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.typeId = 'mechrex';
      s.pet.level = 1;
      s.petStats = { mechrex: { xp: 0, level: 1, name: s.pet.name } };
      s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] }; // v6.55 開關寫入的舊存檔
      s.pet.sceneId = 'home';
    }),
    fakeTime: [2026, 11, 13, 3, 42, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/mechrex1-sleep.webp', '暴龍閉眼底圖（不是舊圓框圖）');
    assert.ok(!q(doc, '#paperdollStage').classList.contains('hidden'), '分層舞台顯示');
    assert.ok(q(doc, '#petAvatarWrapper').classList.contains('paperdoll-on'), '舊圓框圖 CSS 藏起（paperdoll-on）');
    assert.ok(!q(doc, '#petSleepBlanket').classList.contains('hidden'), '被子蓋上');
    assert.ok(q(doc, '#petAvatarWrapper').classList.contains('pet-sleeping'), '睡覺構圖 class');
  } finally { b.close(); }
});

test('開關關著（enabledPets 空）：照舊圓框圖，夜裡邊框退場不像泡泡', () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.typeId = 'mechrex'; s.pet.level = 1;
      s.pet.paperdoll = { version: 1, enabledPets: [] };
      s.pet.sceneId = 'home';
    }),
    fakeTime: [2026, 11, 13, 3, 42, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#paperdollStage').classList.contains('hidden'), '紙娃娃關著不用分層');
    assert.ok(!q(doc, '#petAvatarWrapper').classList.contains('paperdoll-on'), '舊圓框圖照常顯示');
    assert.ok(cssSrc.includes('#petAvatarWrapper.pet-sleeping #petMainImg'), '夜裡圓框邊框變淡樣式');
  } finally { b.close(); }
});

test('夜色暖靛不灰霧：場景不壓死、tint 膜＋暖燈光暈', () => {
  assert.ok(cssSrc.includes('filter: brightness(0.72) saturate(1.1)'), '場景降亮保色（v6.61 加深夜色）');
  assert.ok(!cssSrc.includes('brightness(0.58)'), '灰霧壓暗移除');
  assert.ok(cssSrc.includes('rgba(255, 196, 110, 0.22)'), '寵物周圍暖黃燈光暈');
  assert.ok(cssSrc.includes('rgba(49, 46, 129, 0.34)'), '暖靛 tint（v6.61 加深，夜間一眼分得出來）');
  assert.ok(!cssSrc.includes('rgba(30, 41, 82, 0.42)'), '灰藍厚膜移除');
});

test('被子是真被子：高 36% 蓋下半身、錨腳底、布料摺痕', () => {
  const block = cssSrc.split('#petSleepBlanket {')[1].split('}')[0];
  assert.ok(block.includes('height: 36%'), '被子高 36%（原 25% 藥丸）');
  assert.ok(block.includes('bottom: 0'), '錨在腳底不漂浮');
  assert.ok(cssSrc.includes('#petSleepBlanket::before') && cssSrc.includes('clip-path: polygon('), '垂墜輪廓（v6.61 軟被窩）');
  assert.ok(!cssSrc.includes('repeating-linear-gradient(90deg'), '直條紋移除（像條紋桌子）');
});

test('夜間構圖：睡著放大＋落到地板區，小睡次之', () => {
  assert.ok(/#petAvatarWrapper\.pet-sleeping \{ scale: 1\.22; margin-top: 7%; \}/.test(cssSrc), '大睡放大落地');
  assert.ok(/#petAvatarWrapper\.pet-napping \{ scale: 1\.12; margin-top: 4%; \}/.test(cssSrc), '小睡放大落地');
});

test('版本標記 v6.61／schema 30／?v=661 ×6', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.61'), 'app.js 檔頭 v6.61');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.61'"), 'APP_VERSION v6.61');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 30'), 'schema 30 不升（純呈現）');
  assert.equal((htmlSrc.match(/\?v=661/g) || []).length, 6, '?v=661 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.61'), 'README v6.61 章節');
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
