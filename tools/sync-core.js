// คัดลอก shared/core.js ไปยังปลายทาง 3 ที่ (ห้ามแก้ไฟล์ปลายทางโดยตรง)
// ใช้: node tools/sync-core.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'shared', 'core.js'), 'utf8');
const banner = '// ไฟล์นี้สร้างอัตโนมัติจาก shared/core.js ด้วย tools/sync-core.js — ห้ามแก้ไขโดยตรง\n';
const targets = [
  ['gas/Core.gs', banner + src],
  ['docs/assets/js/core.js', banner + src]
];
targets.forEach(([rel, content]) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  console.log('synced', rel);
});
