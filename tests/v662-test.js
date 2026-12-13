// FocusPet v6.62 本地測試 — 睡覺被子重做＋夜色加深（Shi：被子像條紋桌子、夜間跟白天分不出來）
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
function tuneSeed(extra) {
  return seed((s) => {
    s.pet.typeId = 'sprout'; s.pet.level = 3;
    s.petStats = { sprout: { xp: 200, level: 3, name: s.pet.name } };
    s.pet.paperdoll = { version: 1, enabledPets: ALL_PETS.slice() };
    s.pet.wardrobe = ['item-57', 'item-60', 'item-59', 'item-58'];
    s.pet.equipped = { hat: 'item-57', eyewear: 'item-60', outfit: 'item-59', toy: 'item-58' };
    s.pet.tune = { sprout: { hat: { dx: 6, dy: -4, scale: 1.1, rot: 5 } } };
    if (extra) extra(s);
  });
}
function openTune(b) {
  click(q(b.document, '[data-tab="pet"]'));
  click(q(b.document, '#btnTuneAccessories'));
}
function ptr(win, type, id, x, y) {
  return new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch' });
}

// v6.62：專用固定調整場景＋舞台任意位置雙指捏合（Shi 真機：手勢無法放大、不要往上滾動拉寵物）

test('進調整：固定場景＋捲動鎖＋面板顯示，離開還原', () => {
  const b = boot({ seed: tuneSeed() });
  try {
    openTune(b);
    const doc = b.document;
    assert.ok(doc.body.classList.contains('tune-mode'), 'tune-mode');
    assert.ok(doc.documentElement.classList.contains('tune-scroll-lock'), '捲動鎖');
    assert.ok(!q(doc, '#tunePanel').classList.contains('hidden'), '面板顯示');
    click(q(doc, '[data-action="tune-cancel"]'));
    assert.ok(!doc.body.classList.contains('tune-mode'), '離開 tune-mode');
    assert.ok(!doc.documentElement.classList.contains('tune-scroll-lock'), '捲動解鎖');
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), '面板收起');
  } finally { b.close(); }
});

test('CSS：全屏固定、寵物置中不動、場景家具收起、面板底部', () => {
  assert.ok(cssSrc.includes('body.tune-mode #petStageCard {\n  position: fixed; inset: 0; z-index: 90;'), '舞台全屏固定');
  assert.ok(cssSrc.includes('html.tune-scroll-lock, html.tune-scroll-lock body { overflow: hidden; overscroll-behavior: none; }'), '捲動鎖 CSS');
  const wrap = cssSrc.split('body.tune-mode #petAvatarWrapper {')[1].split('}')[0];
  assert.ok(wrap.includes('left: 50% !important') && wrap.includes('top: 50% !important') && wrap.includes('translate: -50% -50% !important') && wrap.includes('animation: none !important'), '寵物釘正中間不動');
  for (const id of ['#sceneWorldLayer', '#roomSkinLayer', '#furnitureBackLayer', '#furnitureFrontLayer', '#sceneSlot0', '#sceneSlot1', '#petNightOverlay']) {
    assert.ok(cssSrc.includes('body.tune-mode ' + id), id + ' 調整場景收起');
  }
  assert.ok(!appSrc.split('function openTuneMode')[1].split('function tuneEquippedSlots')[0].includes('stageCard.scrollIntoView'), '進調整不再捲頁面找寵物');
});

test('雙指捏合：兩指落在舞台空白處也能放大（根源修復）', () => {
  const b = boot({ seed: tuneSeed() });
  try {
    openTune(b);
    const doc = b.document, win = b.window, area = q(doc, '#petMoveArea');
    assert.ok(q(doc, '#tuneReadout').textContent.includes('110%'), '帽子起始 110%');
    // 兩指都落在舞台空白處（不在配件元素上），距離 100→150
    area.dispatchEvent(ptr(win, 'pointerdown', 1, 50, 300));
    area.dispatchEvent(ptr(win, 'pointerdown', 2, 150, 300));
    area.dispatchEvent(ptr(win, 'pointermove', 2, 200, 300));
    area.dispatchEvent(ptr(win, 'pointerup', 2, 200, 300));
    area.dispatchEvent(ptr(win, 'pointerup', 1, 50, 300));
    const pct = parseInt(q(doc, '#tuneReadout').textContent, 10);
    assert.ok(pct >= 135, '捏合放大到上限附近，實際 ' + pct + '%');
    // 旋轉：兩指轉 20 度
    area.dispatchEvent(ptr(win, 'pointerdown', 1, 50, 300));
    area.dispatchEvent(ptr(win, 'pointerdown', 2, 150, 300));
    const a = 20 * Math.PI / 180;
    area.dispatchEvent(ptr(win, 'pointermove', 2, 50 + 100 * Math.cos(a), 300 + 100 * Math.sin(a)));
    area.dispatchEvent(ptr(win, 'pointerup', 2, 140, 334));
    area.dispatchEvent(ptr(win, 'pointerup', 1, 50, 300));
    assert.ok(q(doc, '#tuneReadout').textContent.includes('+25'), '旋轉 +5→+25°：' + q(doc, '#tuneReadout').textContent);
  } finally { b.close(); }
});

test('一指拖曳只移動不改大小；太近的第二指忽略（防誤判）', () => {
  const b = boot({ seed: tuneSeed() });
  try {
    openTune(b);
    const doc = b.document, win = b.window, area = q(doc, '#petMoveArea');
    area.dispatchEvent(ptr(win, 'pointerdown', 1, 100, 100));
    area.dispatchEvent(ptr(win, 'pointerdown', 2, 110, 100)); // 10px 太近＝誤觸
    area.dispatchEvent(ptr(win, 'pointermove', 1, 130, 120));
    area.dispatchEvent(ptr(win, 'pointerup', 1, 130, 120));
    area.dispatchEvent(ptr(win, 'pointerup', 2, 110, 100));
    assert.ok(q(doc, '#tuneReadout').textContent.includes('110%'), '大小沒被誤判改掉');
    const tf = q(doc, '#petSlotHatInner').style.transform;
    assert.ok(tf.includes('translate(36px, 16px)'), 'dx/dy 移動 30/20：' + tf);
  } finally { b.close(); }
});

test('玩具分頁：可選、可調、存檔同格式、紙娃娃層同步', () => {
  const b = boot({ seed: tuneSeed() });
  try {
    openTune(b);
    const doc = b.document;
    const toyTab = q(doc, '[data-action="tune-select"][data-slot="toy"]');
    assert.ok(toyTab.textContent.includes('玩具'), '玩具分頁籤');
    click(toyTab);
    click(q(doc, '[data-action="tune-op"][data-op="scaleUp"]'));
    assert.ok(q(doc, '#tuneReadout').textContent.includes('110%'), '玩具放大 110%');
    assert.ok(q(doc, '#pdSlotToyInner').style.transform.includes('scale(1.1)'), '紙娃娃玩具層套用');
    assert.ok(q(doc, '#petSlotToyInner').style.transform.includes('scale(1.1)'), '玩具鈕內層套用');
    click(q(doc, '[data-action="tune-save"]'));
    const saved = b.stored();
    assert.equal(saved.pet.tune.sprout.toy.scale, 1.1, '玩具微調存檔');
    assert.equal(saved.pet.tune.sprout.hat.scale, 1.1, '帽子原微調保留');
  } finally { b.close(); }
});

test('控制按鈕 ≥48px、完成/取消 52px', () => {
  const b = boot({ seed: tuneSeed() });
  try {
    openTune(b);
    const doc = b.document;
    for (const el of doc.querySelectorAll('#tuneSlotRows button')) {
      assert.ok(el.className.includes('min-h-[48px]'), '按鈕 48px：' + el.textContent.trim());
    }
    assert.ok(q(doc, '[data-action="tune-save"]').className.includes('min-h-[52px]'), '完成 52px');
    assert.ok(q(doc, '[data-action="tune-cancel"]').className.includes('min-h-[52px]'), '取消 52px');
  } finally { b.close(); }
});

test('版本標記 v6.62／schema 30／?v=662 ×6', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.62'), 'app.js 檔頭 v6.62');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.62'"), 'APP_VERSION v6.62');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 30'), 'schema 30 不升');
  assert.equal((htmlSrc.match(/\?v=662/g) || []).length, 6, '?v=662 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.62'), 'README v6.62 章節');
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
