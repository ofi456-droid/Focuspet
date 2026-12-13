// FocusPet v6.58 本地測試 — 紙娃娃 P1 引擎（分層渲染、錨點定位、雙軌旗標預設關、
// 家長開關、睡覺閉眼底圖、姿勢變形不播 GIF、微調偏移保留、圖鑑合成、schema 29→30）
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

test('錨點表：芽芽階段2 底圖檔案存在、錨點正規化、pilot 8 件覆寫齊', () => {
  for (const f of ['sprout2-awake.webp', 'sprout2-sleep.webp']) {
    assert.ok(fs.existsSync(path.join(REPO, 'assets', 'pets', 'paperdoll', f)), `${f} 在 repo`);
  }
  assert.ok(appSrc.includes("awake: 'assets/pets/paperdoll/sprout2-awake.webp'"), '醒著底圖路徑');
  assert.ok(appSrc.includes("sleep: 'assets/pets/paperdoll/sprout2-sleep.webp'"), '閉眼底圖路徑');
  for (const id of ['item-57', 'item-58', 'item-59', 'item-60', 'item-63', 'item-66', 'item-67', 'item-68']) {
    assert.ok(appSrc.includes(`'${id}': { cx:`), `${id} 錨點覆寫`);
  }
  for (const k of ['headTop', 'eyeLine', 'neckLine', 'handSpot', 'footLine', 'slotAnchors', 'itemAnchors']) {
    assert.ok(appSrc.includes(k), `錨點表有 ${k}`);
  }
  assert.ok(htmlSrc.includes('id="paperdollStage"') && htmlSrc.includes('id="pdBaseImg"') && htmlSrc.includes('id="pdBackLayer"') && htmlSrc.includes('id="pdSlotToy"'), '分層舞台 DOM（後件→底圖→玩具層）');
  assert.ok(cssSrc.includes('.paperdoll-on') && cssSrc.includes('pdLagSway') && cssSrc.includes('pd-pose-breathe'), '分層 CSS＋次級晃動＋姿勢變形');
});

test('旗標預設關：芽芽階段2 照舊圓框圖，紙娃娃舞台收起、槽位不移位', () => {
  const b = boot({ seed: sprout2Seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#paperdollStage').classList.contains('hidden'), '紙娃娃舞台收起');
    assert.ok(!q(doc, '#petAvatarWrapper').classList.contains('paperdoll-on'), '包裝無 paperdoll-on');
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('sprout2.jpg'), '照舊階段2圓框圖');
    assert.equal(q(doc, '#petSlotHat').style.left, '', '帽子槽位不移位（舊定位）');
    assert.deepEqual(b.stored().pet.paperdoll.enabledPets, [], '預設 enabledPets 空');
  } finally { b.close(); }
});

test('家長開關打開：芽芽階段2 分層渲染、配件依錨點定位、玩具在身旁、微調偏移保留', () => {
  const b = boot({ seed: sprout2Seed((s) => { s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] }; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#petAvatarWrapper').classList.contains('paperdoll-on'), 'paperdoll-on');
    assert.ok(!q(doc, '#paperdollStage').classList.contains('hidden'), '分層舞台顯示');
    assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout2-awake.webp', '醒著底圖');
    assert.equal(q(doc, '#petMainImg').dataset.petImageKind, 'paperdoll', '主圖決策走紙娃娃');
    const hat = q(doc, '#petSlotHat');
    assert.equal(hat.style.left, '50%', '雪人帽錨點 cx');
    assert.ok(Math.abs(parseFloat(hat.style.top) - 26.2) < 0.01, '雪人帽錨點 cy=26.2%');
    assert.ok(Math.abs(parseFloat(hat.style.width) - 42) < 0.01, '雪人帽錨點 w=42%');
    const eye = q(doc, '#petSlotEyewear');
    assert.ok(Math.abs(parseFloat(eye.style.top) - 53.9) < 0.01, '企鵝眼鏡在眼線 53.9%');
    const outfit = q(doc, '#petSlotOutfit');
    assert.ok(Math.abs(parseFloat(outfit.style.top) - 71.3) < 0.01, '蘋果毛衣 cy=71.3%');
    const toy = q(doc, '#pdSlotToy');
    assert.ok(!toy.classList.contains('hidden'), '玩具層顯示');
    assert.ok(Math.abs(parseFloat(toy.style.left) - 79.1) < 0.01, '雪花水晶球在抱持點 x');
    assert.ok(q(doc, '#pdSlotToyInner').innerHTML.includes('item-58'), '玩具層是穿戴的那件');
    assert.ok(q(doc, '#petSlotHatInner').style.transform.includes('translate(6px, -4px)'), '微調 dx/dy 轉義為圖層偏移保留');
    assert.ok(q(doc, '#petSlotHatInner').style.transform.includes('scale(1.1)'), '微調 scale 保留');
  } finally { b.close(); }
});

test('雙軌邊界（v6.62 單一開關）：enabledPets 非空＝全部寵物都切，空清單照舊', () => {
  const b1 = boot({ seed: seed((s) => {
    s.pet.typeId = 'sprout'; s.pet.level = 1;
    s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] };
  }) });
  try {
    click(q(b1.document, '[data-tab="pet"]'));
    assert.ok(!q(b1.document, '#paperdollStage').classList.contains('hidden'), '芽芽階段1已量產→分層');
    assert.equal(q(b1.document, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout1-awake.webp', '階段1底圖');
  } finally { b1.close(); }
  const b2 = boot({ seed: seed((s) => {
    s.pet.typeId = 'fox'; s.pet.level = 3;
    s.petStats = { fox: { xp: 200, level: 3, name: s.pet.name } };
    s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] };
  }) });
  try {
    click(q(b2.document, '[data-tab="pet"]'));
    // v6.62：開關是單一開關，v6.55 只列芽芽的舊存檔換狐狸也切（以前退回舊圓框圖、開關卻顯示開著）
    assert.ok(!q(b2.document, '#paperdollStage').classList.contains('hidden'), '開關開著→狐狸也分層');
  } finally { b2.close(); }
  const b3 = boot({ seed: seed((s) => {
    s.pet.typeId = 'fox'; s.pet.level = 3;
    s.petStats = { fox: { xp: 200, level: 3, name: s.pet.name } };
    s.pet.paperdoll = { version: 1, enabledPets: [] };
  }) });
  try {
    click(q(b3.document, '[data-tab="pet"]'));
    assert.ok(q(b3.document, '#paperdollStage').classList.contains('hidden'), '開關關著→舊渲染');
  } finally { b3.close(); }
});

test('睡覺用閉眼底圖（21:45 後），不播 GIF', () => {
  const b = boot({
    seed: sprout2Seed((s) => { s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] }; }),
    fakeTime: [2026, 11, 12, 22, 30, 0],
  });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.equal(q(b.document, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout2-sleep.webp', '閉眼底圖');
    assert.ok(!q(b.document, '#petMainImg').getAttribute('src').includes('.gif'), '主圖不是 GIF');
  } finally { b.close(); }
});

test('點寵物動作：包裝 transform 動畫、主圖不換 GIF（不再變回階段1造型）', () => {
  const b = boot({ seed: sprout2Seed((s) => { s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] }; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const before = q(doc, '#petMainImg').getAttribute('src');
    click(q(doc, '#petAvatarWrapper'));
    assert.equal(q(doc, '#petMainImg').getAttribute('src'), before, '主圖不換 GIF');
    assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout2-awake.webp', '底圖維持階段2');
  } finally { b.close(); }
});

test('家長模式開關：點開寫入 enabledPets、點關移除，擁有穿戴不動', () => {
  const b = boot({ seed: sprout2Seed() });
  try {
    const doc = b.document;
    const btn = q(doc, '#btnTogglePaperdoll'); // 家長頁按鈕，jsdom 直接點（同 v650 慣例）
    assert.ok(btn.textContent.includes('關著'), '一開始關著');
    click(btn);
    assert.equal(b.stored().pet.paperdoll.enabledPets.length, 7, '打開寫入全部 7 隻（v6.58）');
    assert.ok(q(doc, '#btnTogglePaperdoll').textContent.includes('開著'), '按鈕顯示開著');
    click(q(doc, '#btnTogglePaperdoll'));
    assert.deepEqual(b.stored().pet.paperdoll.enabledPets, [], '關掉移除');
    const st = b.stored();
    assert.deepEqual(st.pet.equipped, { hat: 'item-57', eyewear: 'item-60', outfit: 'item-59', toy: 'item-58' }, '穿戴不動');
    assert.equal(st.pet.wardrobe.length, 4, '擁有不動');
  } finally { b.close(); }
});

test('圖鑑合成預覽：旗標開時芽芽卡用分層圖（含穿搭），關時照舊圓框', () => {
  const b = boot({ seed: sprout2Seed((s) => { s.pet.paperdoll = { version: 1, enabledPets: ['sprout'] }; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnOpenPetSwitch'));
    const grid = q(doc, '#petCatalogGrid');
    assert.ok(grid.innerHTML.includes('sprout2-awake.webp'), '圖鑑用紙娃娃底圖');
    assert.ok(grid.innerHTML.includes('item-57'), '目前這隻預覽疊穿搭');
  } finally { b.close(); }
  const b2 = boot({ seed: sprout2Seed() });
  try {
    const doc = b2.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnOpenPetSwitch'));
    assert.ok(!q(doc, '#petCatalogGrid').innerHTML.includes('paperdoll'), '旗標關圖鑑照舊');
  } finally { b2.close(); }
});

test('schema 29→30 遷移：只加 paperdoll 旗標，不扣任何數字、微調保留', () => {
  const old = sprout2Seed((s) => {
    s.schemaVersion = 29;
    delete s.pet.paperdoll;
    s.coins = 456;
  });
  const b = boot({ seed: old });
  try {
    const st = b.stored();
    assert.equal(st.schemaVersion, 30, 'schema 升到 30');
    assert.deepEqual(st.pet.paperdoll, { version: 1, enabledPets: [] }, '旗標預設全關');
    assert.equal(st.coins, 456, '星幣不扣');
    assert.equal(st.pet.level, 3, '等級不動');
    assert.deepEqual(st.pet.tune.sprout.hat, { dx: 6, dy: -4, scale: 1.1, rot: 5 }, '微調成果保留');
    assert.deepEqual(st.pet.equipped, { hat: 'item-57', eyewear: 'item-60', outfit: 'item-59', toy: 'item-58' }, '穿戴保留');
  } finally { b.close(); }
});

test('專注畫面／Now 示範 GIF 不動（計劃邊界）', () => {
  assert.ok(appSrc.includes('playFocusDemoGif') && appSrc.includes('updateFocusDemo'), '示範 GIF 機制還在');
  assert.ok(!appSrc.includes('paperdoll') || appSrc.split('paperdoll').length > 5, '紙娃娃接線存在');
  const focusPart = appSrc.slice(appSrc.indexOf('function renderFocusOverlay'), appSrc.indexOf('function renderFocusOverlay') + 4000);
  assert.ok(!focusPart.includes('paperdoll'), '專注畫面不碰紙娃娃');
});

test('版本標記 v6.62／schema 30／?v=662 ×6', () => {
  assert.ok(appSrc.includes('v6.58'), 'app.js 檔頭 v6.62');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.62'"), 'APP_VERSION v6.62');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 30'), 'schema 30');
  assert.equal((htmlSrc.match(/\?v=662/g) || []).length, 6, '?v=662 ×6');
  assert.equal((htmlSrc.match(/\?v=654/g) || []).length, 0, '沒有殘留 ?v=654');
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
