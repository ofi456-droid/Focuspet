// FocusPet v6.58 本地測試 — 紙娃娃睡覺呈現（收帽子眼鏡玩具、被子夜色 Zzz、
// emoji 配件字級跟錨點寬、圍巾避嘴、夜間安靜按鈕＋晚安語音、版本標記）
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

test('夜裡睡覺呈現（02:46 芽芽階段2）：閉眼底圖、收帽子眼鏡玩具、被子夜色 Zzz、安靜按鈕', () => {
  const b = boot({ seed: shiSeed(), fakeTime: [2026, 11, 13, 2, 46, 0] });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout2-sleep.webp', '閉眼底圖有換上');
    assert.ok(q(doc, '#petSlotHat').classList.contains('hidden'), '蝴蝶結睡前收起');
    assert.ok(q(doc, '#petSlotHat').classList.contains('pd-rest-hidden'), '帽子休息隱藏 class');
    assert.ok(q(doc, '#petSlotEyewear').classList.contains('hidden'), '墨鏡睡前收起（閉眼看得見）');
    assert.ok(!q(doc, '#petSlotOutfit').classList.contains('hidden'), '圍巾留著');
    assert.ok(q(doc, '#pdSlotToy').classList.contains('hidden'), '玩具層收起不壓腳邊');
    assert.ok(q(doc, '#petSlotToy').classList.contains('hidden'), '玩具鈕收起');
    assert.ok(!q(doc, '#petSleepBlanket').classList.contains('hidden'), '小被子蓋上');
    assert.ok(!q(doc, '#petNightOverlay').classList.contains('hidden'), '舞台夜色膜');
    assert.ok(!q(doc, '#petNightOverlay').classList.contains('pd-nap-dim'), '入睡是深夜色不是小睡淺色');
    assert.ok(!q(doc, '#petSleepBadge').classList.contains('hidden'), 'Zzz 徽章顯示');
    assert.equal(q(doc, '#btnPetPatText').textContent, '輕輕說晚安', '摸摸頭換晚安鈕');
    assert.ok(q(doc, '#btnPlayToy').classList.contains('hidden'), '玩玩具鈕收起');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('睡著了'), '休息鈕說牠睡著了');
    assert.ok(!q(doc, '#btnPetRestText').textContent.includes('活動力滿滿'), '夜裡沒有活動力滿滿文案');
    assert.ok(q(doc, '#petEnergyText').textContent.includes('睡覺中'), '活動力文字是睡覺中');
    assert.ok(q(doc, '#playBudgetLine').classList.contains('hidden'), '玩耍獎勵行收起');
    // 穿戴狀態完全不動（只是睡前收起來）
    assert.deepEqual(b.stored().pet.equipped, { hat: 'bow', eyewear: 'glasses', outfit: 'scarf', toy: 'yarn' }, '穿戴不動');
    // 輕輕說晚安：語音＋泡泡，不吵醒、不給獎勵
    click(q(doc, '#btnPetPat'));
    assert.ok(b.spoken.some((t) => t.includes('晚安')), '晚安語音有播');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('晚安'), '泡泡說晚安');
  } finally { b.close(); }
});

test('白天照常：配件全回來、圍巾錨點縮小降位避嘴、按鈕回摸摸頭', () => {
  const b = boot({ seed: shiSeed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout2-awake.webp', '睜眼底圖');
    for (const id of ['#petSlotHat', '#petSlotEyewear', '#petSlotOutfit', '#pdSlotToy', '#petSlotToy']) {
      assert.ok(!q(doc, id).classList.contains('hidden'), id + ' 白天顯示');
    }
    assert.ok(!q(doc, '#petSlotHat').classList.contains('pd-rest-hidden'), '帽子休息隱藏解除');
    assert.ok(q(doc, '#petSleepBlanket').classList.contains('hidden'), '被子收走');
    assert.ok(q(doc, '#petNightOverlay').classList.contains('hidden'), '夜色膜收走');
    assert.equal(q(doc, '#btnPetPatText').textContent, '摸摸頭', '按鈕回摸摸頭');
    assert.ok(!q(doc, '#btnPlayToy').classList.contains('hidden'), '玩玩具鈕回來');
    // 圍巾：寬 0.5×0.62=31%、中心降到頸線 0.59+0.16=75%（嘴巴在約 60%，露出來）
    assert.equal(q(doc, '#petSlotOutfit').style.width, '31%', '圍巾縮小');
    assert.equal(q(doc, '#petSlotOutfit').style.top, '75%', '圍巾中心降到胸前');
  } finally { b.close(); }
});

test('小睡同樣收配件蓋被子，叫醒全回來', () => {
  const b = boot({ seed: shiSeed((s) => { s.pet.energy = 50; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnPetRest'));
    assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), 'assets/pets/paperdoll/sprout2-sleep.webp', '小睡閉眼底圖');
    assert.ok(q(doc, '#petSlotHat').classList.contains('hidden'), '小睡收帽子');
    assert.ok(q(doc, '#petSlotEyewear').classList.contains('hidden'), '小睡收眼鏡');
    assert.ok(!q(doc, '#petSleepBlanket').classList.contains('hidden'), '小睡蓋被子');
    assert.ok(q(doc, '#petNightOverlay').classList.contains('pd-nap-dim'), '小睡淺色膜');
    assert.equal(q(doc, '#btnPetPatText').textContent, '輕輕陪著牠', '小睡安靜鈕');
    assert.ok(q(doc, '#btnPlayToy').classList.contains('hidden'), '小睡收玩玩具鈕');
    assert.ok(q(doc, '#btnPetRestText').textContent.includes('叫醒牠'), '叫醒鈕在');
    click(q(doc, '#btnPetRest'));
    assert.ok(!q(doc, '#petSlotHat').classList.contains('hidden'), '醒來帽子回來');
    assert.ok(!q(doc, '#petSlotEyewear').classList.contains('hidden'), '醒來眼鏡回來');
    assert.ok(q(doc, '#petSleepBlanket').classList.contains('hidden'), '醒來被子收走');
    assert.equal(q(doc, '#btnPetPatText').textContent, '摸摸頭', '醒來按鈕回摸摸頭');
  } finally { b.close(); }
});

test('7 隻睡覺都換閉眼底圖＋收帽子眼鏡', () => {
  for (const p of ALL_PETS) {
    const b = boot({
      seed: seed((s) => {
        s.pet.typeId = p; s.pet.level = 3; s.pet.energy = 100;
        s.petStats = { [p]: { xp: 200, level: 3, name: s.pet.name } };
        s.pet.ownedItems = ['bow', 'glasses', 'scarf', 'yarn'];
        s.pet.equipped = { hat: 'bow', eyewear: 'glasses', outfit: 'scarf', toy: 'yarn' };
        s.pet.paperdoll = { version: 1, enabledPets: ALL_PETS.slice() };
      }),
      fakeTime: [2026, 11, 13, 2, 46, 0],
    });
    try {
      const doc = b.document;
      click(q(doc, '[data-tab="pet"]'));
      assert.equal(q(doc, '#pdBaseImg').getAttribute('src'), `assets/pets/paperdoll/${p}2-sleep.webp`, p + ' 閉眼底圖');
      assert.ok(q(doc, '#petSlotHat').classList.contains('hidden'), p + ' 收帽子');
      assert.ok(q(doc, '#petSlotEyewear').classList.contains('hidden'), p + ' 收眼鏡');
      assert.ok(!q(doc, '#petSleepBlanket').classList.contains('hidden'), p + ' 蓋被子');
    } finally { b.close(); }
  }
});

test('CSS：emoji 字級跟槽位寬（cqw）、接觸影、被子、夜色、Zzz 呼吸', () => {
  assert.ok(cssSrc.includes('container-type: inline-size'), '槽位是 container');
  assert.ok(cssSrc.includes('font-size: 88cqw') && cssSrc.includes('font-size: 80cqw') && cssSrc.includes('font-size: 92cqw'), 'emoji 字級 cqw');
  assert.ok(!cssSrc.includes('font-size: 5.2rem') && !cssSrc.includes('font-size: 4.6rem'), '固定 rem 大字級移除');
  assert.ok(cssSrc.includes('#pdGroundShadow') && cssSrc.includes('top: 91.8%'), '腳底接觸影');
  assert.ok(cssSrc.includes('#petSleepBlanket'), '小被子樣式');
  assert.ok(cssSrc.includes('#petNightOverlay') && cssSrc.includes('#petNightMoon'), '夜色膜＋月亮');
  assert.ok(cssSrc.includes('@keyframes pdZzzFloat'), 'Zzz 浮動');
  assert.ok(cssSrc.includes('.pet-sleeping #paperdollStage'), '夜裡呼吸');
  assert.ok(htmlSrc.includes('id="pdGroundShadow"') && htmlSrc.includes('id="petSleepBlanket"') && htmlSrc.includes('id="petNightOverlay"'), 'DOM 齊');
});

test('版本標記 v6.67／schema 31／?v=674 ×6', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.74'), 'app.js 檔頭 v6.74');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.74'"), 'APP_VERSION v6.74');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31 不升（純呈現）');
  assert.equal((htmlSrc.match(/\?v=674/g) || []).length, 6, '?v=674 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.67'), 'README v6.67 章節');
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
