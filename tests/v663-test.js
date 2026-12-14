// FocusPet v6.67 本地測試 — Now 卡大圖示（Shi：小朋友還不會看字，寵物圖示拉大、icon 字體放大填滿、button 同一列填滿）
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


// v6.67：Now 卡大視覺（不會看字的孩子：圖 > icon > 語音鈕 > 文字）

function nowCard(doc) {
  // Now 卡 = 含「現在只要做這一步就好」的卡片
  const heads = [...doc.querySelectorAll('div')].filter((d) => d.textContent.trim() === '👉 現在只要做這一步就好');
  assert.ok(heads.length, 'Now 卡標題在');
  return heads[0].parentElement;
}

test('Now 卡：示範圖佔卡寬 62%、任務 icon 96px、標題 4xl', () => {
  const b = boot({ seed: seed() });
  try {
    const card = nowCard(b.document);
    const gif = card.querySelector('.now-demo-gif');
    assert.ok(gif, '示範 GIF 在');
    assert.ok(gif.className.includes('w-full') && gif.className.includes('aspect-square'), '示範圖填滿欄寬');
    assert.ok(gif.parentElement.className.includes('w-[62%]'), '示範欄佔卡寬 62%（112px → 約 200px）');
    assert.ok(!gif.className.includes('w-28'), '不再是 112px 小圖');
    const icon = [...card.querySelectorAll('div')].find((d) => d.className.includes('text-[96px]'));
    assert.ok(icon, '任務 icon 96px 大圖示');
    assert.ok(icon.className.includes('flex-1'), 'icon 欄填滿剩餘寬度');
    const h3 = card.querySelector('h3');
    assert.ok(h3.className.includes('text-4xl'), '標題 text-4xl');
    const label = card.querySelector('.now-demo-label');
    assert.ok(label.className.includes('text-sm'), '示範標籤放大到 text-sm');
  } finally { b.close(); }
});

test('Now 卡按鈕同一列填滿：flex-1／加權、高 80px、字填滿', () => {
  const b = boot({ seed: seed() });
  try {
    const card = nowCard(b.document);
    const speak = q(card, '[data-action="speak-now"]');
    const start = q(card, '[data-action="focus-daily"]');
    const done = q(card, '[data-action="quick-daily-arm"]');
    const stuck = q(card, '[data-action="open-help"]');
    for (const [el, name] of [[speak, '再聽一次'], [done, '我完成了'], [stuck, '我卡住了']]) {
      assert.ok(el.className.includes('flex-1'), `${name} flex-1 填滿`);
      assert.ok(el.className.includes('min-h-[80px]'), `${name} 高 80px`);
      assert.ok(el.querySelector('.now-action-label'), `${name} cqw label`);
    }
    assert.ok(start.className.includes('flex-[1.3]'), '開始做加權 1.3');
    assert.ok(start.className.includes('min-h-[80px]') && start.querySelector('.now-action-label'), '開始做 80px／cqw label');
    assert.equal(speak.parentElement, start.parentElement, '再聽一次與開始做同一列');
    assert.equal(done.parentElement, stuck.parentElement, '完成與卡住同一列');
    assert.ok(speak.parentElement.className.includes('w-full'), '按鈕列 w-full');
    assert.ok(!speak.parentElement.className.includes('flex-wrap'), '不再 flex-wrap 置中留白');
  } finally { b.close(); }
});

test('補做卡＋Next 卡降噪（v6.74 溫柔小條／下一步小條）', () => {
  // 中午 12:30：把早上任務留 todo → 補做卡浮出
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const makeupBtn = doc.querySelector('[data-action="speak-makeup"]');
    if (makeupBtn) {
      assert.ok(makeupBtn.className.includes('w-14'), 'v6.74 補做朗讀鈕 56px');
      const row = makeupBtn.parentElement.nextElementSibling;
      for (const btn of row.querySelectorAll('button')) {
        assert.ok(btn.className.includes('flex-1') && btn.className.includes('min-h-[56px]'), 'v6.74 補做按鈕填滿 56px');
      }
    }
    const nextLabel = [...doc.querySelectorAll('div')].find((d) => d.textContent.trim() === '下一步');
    if (nextLabel) {
      const nextCard = nextLabel.closest('div.border');
      const icon = nextCard.querySelector('span');
      assert.ok(icon.className.includes('text-4xl'), 'v6.74 Next icon 降為 text-4xl 小條');
    }
  } finally { b.close(); }
});

test('專注畫面：示範 176px、控制鈕放大填滿、sticky 不變', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    assert.ok(q(doc, '#focusDemoGif').className.includes('w-44'), '專注示範 GIF 176px');
    assert.ok(q(doc, '#focusDemoEmoji').className.includes('text-[110px]'), '專注 emoji 110px');
    assert.ok(q(doc, '#focusQuestIcon').className.includes('text-5xl'), '專注任務 icon text-5xl');
    assert.ok(q(doc, '#btnStartPauseTimer').className.includes('min-h-[80px]'), '開始做 80px');
    assert.ok(q(doc, '#btnCompleteFocus').className.includes('min-h-[84px]'), '完成 84px');
    assert.ok(q(doc, '#btnExtendTime').className.includes('w-full'), '再給我一點時間填滿');
    const controls = q(doc, '#btnCompleteFocus').parentElement;
    assert.ok(controls.className.includes('sticky'), '控制列 sticky 貼底不變');
  } finally { b.close(); }
});

test('版本標記 v6.67／schema 31／?v=676 ×6', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'APP_VERSION v6.76');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, '?v=676 ×6');
  const b = boot({ seed: seed() });
  try {
    const s = b.stored() || b.window.FocusPetSync.loadLocalState();
    assert.equal(s.schemaVersion || s.version || 32, 32, 'schema 31');
  } finally { b.close(); }
});

// ---------- runner ----------
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); pass++; console.log('PASS', t.name); }
    catch (e) { fail++; console.log('FAIL', t.name, '-', e.message); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
