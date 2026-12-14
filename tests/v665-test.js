// FocusPet v6.67 — 四個主按鈕字體填滿約 90%（Shi：四個button的字體放大到滿90%）
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const R=path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(R,'js/app.js'),'utf8');
const idx=fs.readFileSync(path.join(R,'index.html'),'utf8');
const css=fs.readFileSync(path.join(R,'css/style.css'),'utf8');
const sync=fs.readFileSync(path.join(R,'js/sync.js'),'utf8');
let n=0; const t=(name,fn)=>{fn();n++;console.log('ok',name);};
t('Now四鈕 label fill class',()=>{
  for(const s of ['fill-5">🔊 再聽一次','fill-4">▶ 開始做','fill-6">✅ 我完成了！','fill-5">🧸 我卡住了']) assert.ok(app.includes(s),s);
  assert.equal((app.match(/now-action-btn flex/g)||[]).length,4);
});
t('armed換字保留label並縮字級',()=>{assert.ok(app.includes("lbl.className = 'now-action-label fill-7'"));});
t('專注畫面主鈕一致',()=>{
  for(const s of ['fill-4">▶ 開始做','fill-6">🌱 先試一小步','fill-10">🎉 我完成了！領取星幣','fill-9">🧸 我卡住了，幫幫我']) assert.ok(idx.includes(s),s);
  assert.ok(app.includes('fill-5">⏸ 暫停一下'));
});
t('cqw換算約90%且不換行',()=>{
  assert.ok(css.includes('.now-action-btn { container-type: inline-size; }'));
  assert.ok(css.includes('white-space: nowrap'));
  const units={'fill-4':[22,4.1],'fill-5':[17,5.3],'fill-6':[14.3,6.3],'fill-7':[12.8,7],'fill-9':[9.7,9.3],'fill-10':[8.7,10.3]};
  for(const [k,[cqw,u]] of Object.entries(units)){
    assert.ok(css.includes(`.${k} { font-size: clamp(`)&&css.includes(`${cqw}cqw`),k);
    const fill=cqw*u/100; assert.ok(fill>0.85&&fill<0.95,`${k} fill ${fill}`);
  }
});
t('版本儀式',()=>{
  assert.ok(app.startsWith('/* 星寵專注冒險 v6.78'));
  assert.ok(sync.includes("APP_VERSION = 'v6.78'"));
  assert.equal((idx.match(/\?v=678/g)||[]).length,6);
});
console.log(`v665 ${n}/${n} passed`);
process.exit(0); // v6.73 QA core P2-6：跑完明確退出，不靠事件迴圈自己空掉
