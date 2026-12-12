// 跑全部版本測試：node tests/run-all.js
// 1) node --check 每個 JS 檔；2) 依序跑 tests/v*.js（子進程跑，失敗就停，exit code 非 0）。
// 注意：/tmp 的舊測試（v631）已經不在了（暫存目錄被清掉）— 從 v632 起測試就住在 repo 裡，不會再丟。
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const files = ['js/app.js', 'js/sync.js', 'data/pets.js', 'data/items.js'];
for (const f of files) {
  execFileSync(process.execPath, ['--check', path.join(REPO, f)], { stdio: 'inherit' });
  console.log(`node --check OK ${f}`);
}
const tests = fs.readdirSync(__dirname).filter((f) => /^v\d+-test\.js$/.test(f)).sort();
if (!tests.length) { console.log('tests/ 裡沒有測試檔'); process.exit(0); }
for (const t of tests) {
  console.log(`\n=== ${t} ===`);
  execFileSync(process.execPath, [path.join(__dirname, t)], { stdio: 'inherit' });
}
console.log('\n全部測試通過');
