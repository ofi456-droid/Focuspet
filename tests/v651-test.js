// FocusPet v6.58 本地測試 — 小屋 H2 寵物住進去（點家具走過去用、閒置自己去待著、
// 晚間安靜姿勢、儀式段只有床、零獎勵零扣能；小屋評估 Part A1，Shi 批准專家版）
// 跑法：node tests/v650-test.js（需要 ~/workspace/tools/jsdom 的 jsdom）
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


// ==================== 點家具走過去用 ====================
function goHome(b) {
  click(q(b.document, '[data-tab="pet"]'));
  click(q(b.document, '[data-action="select-scene"][data-id="home"]'));
}
function petPos(b) {
  const w = q(b.document, '#petAvatarWrapper');
  return { x: parseFloat(w.style.left), y: parseFloat(w.style.top) };
}

test('點雲朵小床：寵物走過去躺下、說看得見的動作、留在床邊，零獎勵零扣能', async () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 500; s.pet.energy = 80; s.pet.happiness = 60;
    s.pet.furniture = { owned: ['furn-01', 'furn-09'], placed: [{ id: 'furn-01', x: 20, y: 68 }, { id: 'furn-09', x: 70, y: 80 }] };
  }) });
  try {
    const doc = b.document;
    goHome(b);
    assert.deepEqual(petPos(b), { x: 50, y: 50 }, '一開始在舞台中間');
    click(q(doc, '.furniture-piece[data-id="furn-01"]'));
    assert.equal(q(doc, '#petSpeechBubble').textContent, '我躺進雲朵小床，身體慢慢安靜下來。', '台詞說看得見的動作');
    await sleep(1800); // 走過去（tween 最多 1.4 秒）
    const pos = petPos(b);
    assert.equal(pos.x, 24, '走到床邊（x 夾在舞台內不被裁掉）');
    assert.equal(pos.y, 61, '躺在床上（中心略高於床中心）');
    assert.ok(q(doc, '#petAvatarWrapper').classList.contains('pet-on-furniture'), '坐／躺上去稍微縮小');
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('/sleep.gif'), '躺床播閉眼睡覺姿勢');
    const savedPos = JSON.parse(b.window.localStorage.getItem(POS_KEY) || '{}');
    assert.deepEqual(savedPos.home, { x: 24, y: 61 }, '位置存本機小屋位置，重開還在床邊');
    const st = b.stored();
    assert.equal(st.coins, 500, '不給星幣（刷不到）');
    assert.equal(st.pet.energy, 80, '不扣活動力（陪伴不是玩耍預算）');
    assert.equal(st.pet.happiness, 60, '不給開心度');
  } finally { b.close(); }
});

test('點書桌坐著寫、點書架站在旁邊拿書（站旁邊不縮小）', async () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-02', 'furn-04'], placed: [{ id: 'furn-02', x: 66.47058823529412, y: 68 }, { id: 'furn-04', x: 28.823529411764707, y: 40 }] }; // v6.69 寬畫布座標（舊舞台 78／14）
  }) });
  try {
    const doc = b.document;
    goHome(b);
    click(q(doc, '.furniture-piece[data-id="furn-02"]'));
    assert.equal(q(doc, '#petSpeechBubble').textContent, '坐下來，慢慢寫、慢慢畫，我陪你。', '書桌台詞是行為示範');
    await sleep(1800);
    assert.deepEqual(petPos(b), { x: 76, y: 62 }, '坐在書桌前');
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('/write.gif'), '白天書桌播寫字姿勢');
    click(q(doc, '.furniture-piece[data-id="furn-04"]'));
    await sleep(1800);
    assert.deepEqual(petPos(b), { x: 31, y: 50 }, '站在書架旁邊（往舞台中間那側）');
    assert.ok(!q(doc, '#petAvatarWrapper').classList.contains('pet-on-furniture'), '站旁邊不縮小');
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('/read.gif'), '書架播看書姿勢');
  } finally { b.close(); }
});

test('4–5 歲用短句台詞', async () => {
  const b = boot({ seed: seed((s) => {
    s.profile.ageBand = '45';
    s.pet.furniture = { owned: ['furn-09'], placed: [{ id: 'furn-09', x: 38.23529411764706, y: 80 }] }; // v6.69 寬畫布座標（舊舞台 30）
  }) });
  try {
    goHome(b);
    click(q(b.document, '.furniture-piece[data-id="furn-09"]'));
    assert.equal(q(b.document, '#petSpeechBubble').textContent, '坐在沙發上，休息一下。', '4–5 歲短句');
    await sleep(1600);
    assert.deepEqual(petPos(b), { x: 30, y: 74 }, '坐在沙發上');
  } finally { b.close(); }
});

// ==================== 晚間分級 ====================
test('19:45 後只剩安靜姿勢：書桌改讀書、收納箱改安靜想', async () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.furniture = { owned: ['furn-02', 'furn-12'], placed: [{ id: 'furn-02', x: 78, y: 68 }, { id: 'furn-12', x: 88, y: 86 }] };
    }),
    fakeTime: [2026, 11, 12, 20, 0, 0], // quieting 慢慢安靜
  });
  try {
    const doc = b.document;
    goHome(b);
    click(q(doc, '.furniture-piece[data-id="furn-02"]'));
    await sleep(1800);
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('/read.gif'), '晚間書桌不寫字、改讀書');
    click(q(doc, '.furniture-piece[data-id="furn-12"]'));
    await sleep(1800);
    assert.ok(q(doc, '#petMainImg').getAttribute('src').includes('/think.gif'), '晚間收納箱不安靜收拾、改想事情');
  } finally { b.close(); }
});

test('20:45 睡前儀式：只有床會走過去躺，其餘家具只說話不移動', async () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.sceneId = 'home'; // 儀式段場景列已收起，直接以「已在家」開機（白天回家停留到晚上）
      s.pet.furniture = { owned: ['furn-01', 'furn-09'], placed: [{ id: 'furn-01', x: 20, y: 68 }, { id: 'furn-09', x: 70, y: 80 }] };
    }),
    storage: { fp_home_visit: '2026-12-12:evening' },
    fakeTime: [2026, 11, 12, 20, 50, 0], // ritual 睡前儀式
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '.furniture-piece[data-id="furn-09"]'));
    await sleep(400);
    assert.deepEqual(petPos(b), { x: 50, y: 50 }, '儀式段點沙發不移動');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('沙發'), '只說一句暖暖的話');
    click(q(doc, '.furniture-piece[data-id="furn-01"]'));
    assert.equal(q(doc, '#petSpeechBubble').textContent, '我躺進被窩，慢慢吸氣、慢慢吐氣，身體慢慢安靜下來。', '睡前儀式台詞');
    await sleep(1800);
    assert.deepEqual(petPos(b), { x: 24, y: 61 }, '儀式段點床走過去躺');
  } finally { b.close(); }
});

test('睡著與小睡中點家具只輕聲提醒，不移動不吵醒', async () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
    }),
    fakeTime: [2026, 11, 12, 22, 0, 0], // sleep 入睡
  });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    click(q(b.document, '.furniture-piece[data-id="furn-01"]'));
    await sleep(400);
    assert.ok(q(b.document, '#petSpeechBubble').textContent.includes('睡著了'), '睡著只說噓');
    assert.deepEqual(petPos(b), { x: 50, y: 50 }, '睡著不移動');
  } finally { b.close(); }

  const b2 = boot({ seed: seed((s) => {
    s.pet.energy = 50;
    s.pet.furniture = { owned: ['furn-09'], placed: [{ id: 'furn-09', x: 70, y: 80 }] };
  }) });
  try {
    goHome(b2);
    click(q(b2.document, '#btnPetRest')); // 開始小睡
    click(q(b2.document, '.furniture-piece[data-id="furn-09"]'));
    await sleep(400);
    assert.ok(q(b2.document, '#petSpeechBubble').textContent.includes('小聲一點'), '小睡中只輕聲提醒');
    assert.deepEqual(petPos(b2), { x: 50, y: 50 }, '小睡中不移動');
  } finally { b2.close(); }
});

// ==================== 打斷與互斥 ====================
test('孩子點寵物打斷家具互動；佈置模式點家具是選它、不互動', async () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  }) });
  try {
    const doc = b.document;
    goHome(b);
    click(q(doc, '.furniture-piece[data-id="furn-01"]'));
    click(q(doc, '#petMainImg')); // 立刻點寵物：互動讓路
    await sleep(1800);
    const pos = petPos(b);
    assert.ok(!(pos.x === 24 && pos.y === 61), '被打斷後沒有走到床邊');
    assert.ok(!q(doc, '#petAvatarWrapper').classList.contains('pet-on-furniture'), '沒有躺上床');
    // 佈置模式：點家具選它，寵物不動
    const before = petPos(b);
    click(q(doc, '#btnArrangeRoom'));
    click(q(doc, '.furniture-piece[data-id="furn-01"]'));
    await sleep(400);
    assert.deepEqual(petPos(b), before, '佈置模式寵物不去用家具');
    assert.ok(q(doc, '.furniture-piece[data-id="furn-01"]').classList.contains('arrange-selected'), '佈置模式點家具是選它');
  } finally { b.close(); }
});

// ==================== 資料與閒置規則 ====================
test('26 件家具與牆飾都有互動姿勢與台詞；晚間姿勢全是安靜動作；台詞無德行詞', () => {
  const b = boot();
  try {
    const items = b.window.FocusPetItems.FURNITURE_ITEMS;
    assert.equal(items.length, 26, '家具與牆飾 26 件');
    const EVENING_OK = ['yawn', 'think', 'read', 'sleep', 'eat', 'drink', 'bath', 'wash']; // v6.58：洗手台晚間保留 wash（睡前儀式）
    for (const it of items) {
      assert.ok(it.usePose && it.useQuietPose && it.useLine && it.useLineYoung, `${it.id} 互動資料齊全`);
      assert.ok(EVENING_OK.includes(it.useQuietPose), `${it.id} 晚間姿勢是安靜動作（${it.useQuietPose}）`);
      assert.ok(!/乖乖|聽話|快一點|趕快/.test(it.useLine + it.useLineYoung), `${it.id} 台詞無德行詞／速度壓力`);
    }
    const sit = items.filter((i) => i.useSit).map((i) => i.id);
    assert.equal(sit.join(','), 'furn-01,furn-02,furn-03,furn-06,furn-09,furn-19,furn-24,furn-25', '坐／躺上去的是床、書桌、椅子、地毯、沙發、餐桌、浴缸、馬桶');
  } finally { b.close(); }
});

test('閒置低頻去家具：每 4 次閒置 1 次、4–5 歲不自己選、晚間只去安靜家具（靜態檢查排程）', () => {
  assert.ok(appSrc.includes('idleActionCount % 4 === 0 && maybeIdleFurnitureVisit()'), '約每 4 次閒置去一次家具');
  assert.ok(appSrc.includes("if (getAgeBand() === '45') return false;"), '4–5 歲不自己選家具閒置');
  assert.ok(appSrc.includes('QUIET_IDLE'), '晚間閒置只去安靜家具清單');
  assert.ok(appSrc.includes("interactWithFurniture(item, { idle: true, tone: false })"), '閒置去家具不出聲');
});

// ==================== 靜態檢查 ====================
test('靜態檢查：版本 v6.58、schema 31、?v=675 ×6、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.75'), 'app.js 檔頭 v6.75');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.75'"), 'sync.js APP_VERSION v6.75');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 維持 29（互動不加欄位）');
  assert.equal((htmlSrc.match(/\?v=675/g) || []).length, 6, '?v=675 ×6');
  assert.equal((htmlSrc.match(/\?v=651/g) || []).length, 0, '沒有殘留 ?v=651');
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
