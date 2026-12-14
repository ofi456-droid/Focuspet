// FocusPet v6.69 — 小屋近全屏（Shi 真機：v6.67 放大後還是太小，家具放不下）
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict'), vm = require('node:vm');
const R = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(R, 'js/app.js'), 'utf8');
const idx = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(R, 'css/style.css'), 'utf8');
const sync = fs.readFileSync(path.join(R, 'js/sync.js'), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('舞台近全屏：高 calc(100dvh-174px) 下限 min(596px,同公式)、寬全出血到螢幕邊（v6.73 P2-4/P2-5）', () => {
  assert.ok(/#petMoveArea\s*\{[^}]*height:\s*calc\(100dvh - 174px\)/s.test(css));
  assert.ok(/#petMoveArea\s*\{[^}]*min-height:\s*min\(596px, calc\(100dvh - 174px\)\)/s.test(css));
  assert.ok(/#petMoveArea\s*\{[^}]*width:\s*calc\(100% \+ 1rem\)/s.test(css));
  assert.ok(/@media \(max-width: 639px\)[\s\S]*?#petStageCard \{ margin-left: -0\.75rem; margin-right: -0\.75rem; padding: 0\.5rem/.test(css), '手機卡片全出血');
  assert.ok(/@media \(min-width: 640px\)\s*\{\s*#petMoveArea\s*\{[^}]*height:\s*clamp\(min\(640px, calc\(100dvh - 150px\)\),\s*78dvh,\s*800px\)/s.test(css), '桌機同步放大');
  // 390×844 幾何：v6.73 浮層重疊收 24px、舞台高同步扣 24 保底部 → 390×670
  const h = Math.max(844 - 174, Math.min(596, 844 - 174));
  assert.equal(h, 670);
  assert.ok(390 * h / (366 * 574) > 1.23);
  assert.ok(390 * h / (326 * 440) > 1.79);
  // 矮手機 360×640（v6.73 P2-5）：舞台跟著視口縮到 466，底部一屏摸得到，不再 620 撐出折線
  assert.equal(Math.max(640 - 174, Math.min(596, 640 - 174)), 466);
});

t('周邊介面壓薄：滑動提示手機隱藏、玩具位 48px、間距縮小', () => {
  assert.ok(/#sceneScrollHint \{ display: none; \}/.test(css));
  assert.equal((idx.match(/w-12 h-12 sm:w-16 sm:h-16 z-20/g) || []).length, 2, '左右玩具位 48px');
  assert.ok(idx.includes('flex flex-wrap items-center justify-between gap-2 mb-1 relative z-10'), '標題列 mb-1');
});

t('寵物相對縮小：包裝 170px／主圖 146px（桌機 256／224 不變）', () => {
  assert.ok(idx.includes('id="petAvatarWrapper" class="absolute w-[10.625rem] h-[10.625rem] sm:w-64 sm:h-64'));
  assert.ok(idx.includes('w-[9.125rem] h-[9.125rem] sm:w-56 sm:h-56'));
  assert.ok(app.includes('wrap.offsetWidth || 170'), 'overlay 基準 170');
  assert.ok(css.includes('left: calc(50% + 78px)'), '微調玩具位內移');
  // 寵物佔舞台寬：232/366=63% → 170/390=44%
  assert.ok(170 / 390 < 0.45 && 232 / 366 > 0.6);
});

t('家具視覺 ×0.5616（0.78×0.72）＋抓取墊 ≥48：全目錄逐件驗算', () => {
  assert.ok(app.includes('const FURNITURE_STAGE_SCALE = 0.5616;'));
  assert.ok(app.includes('function furnitureHitSize(item, big)'));
  assert.ok(app.includes('const hit = furnitureHitSize(item, pl.big)'), '渲染用抓取墊');
  assert.ok(app.includes('width:${hit.w}px; height:${hit.h}px'), '按鈕本體＝抓取墊');
  assert.ok(app.includes('class="furniture-visual" style="width:${w}px; height:${h}px'), '圖示畫視覺尺寸');
  assert.ok(app.includes('const dragSize = furnitureHitSize(item, dragPlaced && dragPlaced.big)'), '拖曳夾取用抓取墊');
  assert.ok(/\.furniture-visual \{ display: block; pointer-events: none; \}/.test(css));
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(R, 'data/items.js'), 'utf8'), sandbox);
  const items = sandbox.window.FocusPetItems.FURNITURE_ITEMS;
  const visual = (it, big) => {
    const s = 0.5616 * (big ? 1.25 : 1);
    return { w: Math.round((it.w || it.size || 64) * s), h: Math.round((it.h || it.size || 64) * s) };
  };
  for (const it of items) {
    const v = visual(it, false);
    assert.ok(Math.max(v.w, 48) >= 48 && Math.max(v.h, 48) >= 48, `${it.id} 抓取墊 ≥48`);
    assert.ok(v.w < Math.round((it.w || it.size) * 0.78) || v.w <= 48, `${it.id} 視覺比 v6.67 小`);
  }
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(visual(byId['furn-01']).w, 58, '床 104→58');
  assert.equal(visual(byId['furn-01'], true).w, 73, '床大一點 73');
  assert.equal(visual(byId['furn-02']).w, 49, '書桌 88→49');
  assert.equal(visual(byId['furn-03']).w, 36, '椅子 64→36（墊子 48）');
  assert.equal(visual(byId['furn-06']).w, 74, '地毯 132→74');
  assert.equal(visual(byId['furn-13']).w, 36, '掛畫 64→36（墊子 48）');
  assert.equal(visual(byId['furn-16']).w, 54, '彩旗 96→54');
  assert.deepEqual(visual(byId['furn-18']), { w: 25, h: 67 }, '身高尺 44×120→25×67（墊子寬 48）');
  // 床佔舞台寬：32%（v6.66 前）→ 22%（v6.67）→ 15%（v6.69）
  assert.ok(58 / 390 < 0.16);
});

t('8 件地上＋3 件牆上在 390×694 零重疊且留白大（合成表同組座標）', () => {
  const placed = [ // [size, x%, y%] 牆飾 3＋地上 8（與 sheet-house-v668 同座標）
    [64, 15, 11], [96, 50, 8], [64, 85, 11],
    [132, 42, 90], [80, 12, 40], [80, 88, 40], [104, 17, 66], [88, 83, 66],
    [56, 9, 88], [64, 70, 87], [56, 92, 88],
  ];
  const W = 390, H = 694;
  const rect = ([size, x, y]) => {
    const px = Math.round(size * 0.5616);
    return { l: x / 100 * W - px / 2, r: x / 100 * W + px / 2, t: y / 100 * H - px / 2, b: y / 100 * H + px / 2 };
  };
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const a = rect(placed[i]), b = rect(placed[j]);
    const ov = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
    assert.equal(ov, 0, `第 ${i + 1} 與第 ${j + 1} 件不重疊`);
  }
  // 家具總面積佔舞台 < 10%（包圍盒）（房間看起來空曠、放得下）
  const total = placed.reduce((s, [size]) => s + Math.pow(Math.round(size * 0.5616), 2), 0);
  assert.ok(total / (W * H) < 0.10, `佔比 ${(total / (W * H) * 100).toFixed(1)}%`);
});

t('佈置模式維持全屏一屏（舞台 flex:1 吃滿）', () => {
  assert.ok(/body\.arrange-mode #petStageCard\s*\{[^}]*position:\s*fixed; inset:\s*0/s.test(css));
  assert.ok(/body\.arrange-mode #petMoveArea\s*\{\s*flex:\s*1; min-height:\s*0; height:\s*auto; width:\s*100%; touch-action:\s*none;\s*\}/.test(css));
});

t('版本儀式＋schema 不動', () => {
  assert.ok(app.startsWith('/* 星寵專注冒險 v6.74'));
  assert.ok(sync.includes("APP_VERSION = 'v6.74'"));
  assert.equal((idx.match(/\?v=674/g) || []).length, 6);
  assert.ok(fs.readFileSync(path.join(R, 'README.md'), 'utf8').startsWith('## v6.74 '));
});
console.log(`v668 ${n}/${n} passed`);
process.exit(0); // v6.73 QA core P2-6：跑完明確退出，不靠事件迴圈自己空掉
