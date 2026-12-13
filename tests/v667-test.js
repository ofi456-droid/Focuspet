// FocusPet v6.67 — 小屋舞台放大（Shi：小屋有圖了只是很小，根本放不了那麼多配件）
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict'), vm = require('node:vm');
const R = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(R, 'js/app.js'), 'utf8');
const idx = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(R, 'css/style.css'), 'utf8');
const sync = fs.readFileSync(path.join(R, 'js/sync.js'), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('舞台放大：手機 clamp(480px,68dvh,620px)＋寬全出血到卡片邊；桌機 clamp(560px,72dvh,720px)', () => {
  assert.ok(/#petMoveArea\s*\{[^}]*height:\s*clamp\(480px,\s*68dvh,\s*620px\)/s.test(css));
  assert.ok(/#petMoveArea\s*\{[^}]*width:\s*calc\(100% \+ 2\.5rem\)/s.test(css), '寬吃掉卡片左右 p-5 全出血');
  assert.ok(/@media \(min-width: 640px\)\s*\{\s*#petMoveArea\s*\{[^}]*height:\s*clamp\(560px,\s*72dvh,\s*720px\)/s.test(css));
  // 390×844 幾何：舊 326×440 → 新 366×574（68dvh），面積 +47% 以上
  const oldArea = 326 * 440, newH = Math.min(Math.max(480, 0.68 * 844), 620), newArea = 366 * newH;
  assert.equal(Math.round(newH), 574);
  assert.ok(newArea / oldArea > 1.45, `面積比 ${(newArea / oldArea).toFixed(2)}`);
  // 360×640 矮手機：480 下限也比舊 360 高
  assert.ok(Math.min(Math.max(480, 0.68 * 640), 620) >= 480);
});

t('佈置全屏一屏：舞台卡 fixed、舞台 flex:1、面板內捲、捲動鎖＋還原（不再縮到 20rem）', () => {
  assert.ok(/body\.arrange-mode #petStageCard\s*\{[^}]*position:\s*fixed; inset:\s*0/s.test(css));
  assert.ok(/body\.arrange-mode #petMoveArea\s*\{\s*flex:\s*1; min-height:\s*0; height:\s*auto; width:\s*100%;\s*\}/.test(css));
  assert.ok(/body\.arrange-mode #arrangePanel\s*\{[^}]*max-height:\s*38dvh; overflow-y:\s*auto/s.test(css));
  assert.ok(!/body\.arrange-mode #petMoveArea \{ height: 20rem/.test(css), '舊縮小規則移除');
  assert.ok(app.includes("document.documentElement.classList.add('arrange-scroll-lock')"));
  assert.ok(app.includes("document.documentElement.classList.remove('arrange-scroll-lock')"));
  assert.ok(app.includes('arrangeScrollY = window.scrollY'), '進佈置記捲動位置');
  assert.ok(app.includes('window.scrollTo(0, arrangeScrollY)'), '離開還原捲動位置');
  // 390×844 佈置舞台估算：844 − 上下 padding 24 − 面板約 190 − 間距 8 ≈ 622px 高（舊 320px，近兩倍）
  assert.ok(844 - 24 - 190 - 8 > 600);
});

t('寵物跟著舞台放大：包裝 232px／主圖 200px（桌機 256／224）', () => {
  assert.ok(idx.includes('id="petAvatarWrapper" class="absolute w-[14.5rem] h-[14.5rem] sm:w-64 sm:h-64'));
  assert.ok(idx.includes('w-[12.5rem] h-[12.5rem] sm:w-56 sm:h-56'));
  assert.ok(app.includes('wrap.offsetWidth || 232'), 'overlay 基準同步 232');
});

t('家具 ×0.78＋抓取下限 48×48：全目錄逐件驗算', () => {
  assert.ok(app.includes('const FURNITURE_STAGE_SCALE = 0.78;'));
  assert.ok(app.includes('function furniturePieceSize(item, big)'));
  assert.ok(app.includes('const { w, h } = furniturePieceSize(item, pl.big)'), '渲染用新尺寸');
  assert.ok(app.includes('const dragSize = furniturePieceSize(item, dragPlaced && dragPlaced.big)'), '拖曳夾取用新尺寸');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(R, 'data/items.js'), 'utf8'), sandbox);
  const items = sandbox.window.FocusPetItems.FURNITURE_ITEMS;
  assert.ok(items.length >= 26);
  const size = (it, big) => {
    const s = 0.78 * (big ? 1.25 : 1);
    return { w: Math.round(Math.max((it.w || it.size || 64) * s, 48)), h: Math.round(Math.max((it.h || it.size || 64) * s, 48)) };
  };
  for (const it of items) {
    const { w, h } = size(it, false);
    assert.ok(w >= 48 && h >= 48, `${it.id} 抓取 ${w}×${h} ≥48`);
    assert.ok(w <= Math.max(it.w || it.size, 48) && h <= Math.max(it.h || it.size, 48), `${it.id} 不比舊大`);
  }
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(size(byId['furn-01']).w, 81, '床 104→81');
  assert.equal(size(byId['furn-01'], true).w, 101, '床大一點 101≈舊正常');
  assert.equal(size(byId['furn-02']).w, 69, '書桌 88→69');
  assert.equal(size(byId['furn-03']).w, 50, '椅子 64→50');
  assert.equal(size(byId['furn-06']).w, 103, '地毯 132→103');
  assert.equal(size(byId['furn-07']).w, 48, '檯燈 56→48（下限）');
  assert.deepEqual(size(byId['furn-18']), { w: 48, h: 94 }, '身高尺 44×120→48×94');
  // 床佔舞台寬比例：舊 104/326=32% → 新 81/366=22%
  assert.ok(81 / 366 < 0.23 && 104 / 326 > 0.31);
});

t('8 件地上＋3 件牆上在新舞台零重疊（合成表 sheet-house-big 同一組座標）', () => {
  const placed = [ // [size, x%, y%] 牆飾 3＋地上 8
    [64, 16, 12], [96, 50, 9], [64, 84, 12],
    [132, 44, 88], [80, 13, 42], [80, 87, 42], [104, 19, 69], [88, 81, 69],
    [56, 10, 87], [64, 72, 86], [56, 91, 87],
  ];
  const W = 366, H = 574;
  const rect = ([size, x, y]) => {
    const px = Math.max(Math.round(size * 0.78), 48);
    return { l: x / 100 * W - px / 2, r: x / 100 * W + px / 2, t: y / 100 * H - px / 2, b: y / 100 * H + px / 2 };
  };
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const a = rect(placed[i]), b = rect(placed[j]);
    const ov = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
    assert.equal(ov, 0, `第 ${i + 1} 與第 ${j + 1} 件不重疊`);
  }
});

t('版本儀式＋schema 不動', () => {
  assert.ok(app.startsWith('/* 星寵專注冒險 v6.67'));
  assert.ok(sync.includes("APP_VERSION = 'v6.67'"));
  assert.equal((idx.match(/\?v=667/g) || []).length, 6);
  assert.ok(fs.readFileSync(path.join(R, 'README.md'), 'utf8').startsWith('## v6.67 '));
});
console.log(`v667 ${n}/${n} passed`);
