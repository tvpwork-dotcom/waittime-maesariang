// อัปเดตเลขเวอร์ชันทุกจุดพร้อมกัน
//   node tools/bump-version.js 1.0.1
// - gas/Config.gs (APP_VERSION) และ package.json  = เลขเวอร์ชันระบบ (semver)
// - docs/index.html = ป้าย version_yymmddhhnnss ตามเวลาไทยขณะรัน
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const ver = process.argv[2];
if (ver && !/^\d+\.\d+\.\d+$/.test(ver)) { console.error('รูปแบบเวอร์ชันต้องเป็น X.Y.Z'); process.exit(1); }
const t = new Date(Date.now() + 7 * 3600 * 1000), p = n => String(n).padStart(2, '0');
const stamp = 'version_' + String(t.getUTCFullYear()).slice(-2) + p(t.getUTCMonth() + 1) + p(t.getUTCDate()) + p(t.getUTCHours()) + p(t.getUTCMinutes()) + p(t.getUTCSeconds());
const edit = (rel, fn) => { const f = path.join(root, rel); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); console.log('updated', rel); };
edit('docs/index.html', s => s.replace(/version_\d{12}/g, stamp));
if (ver) {
  edit('gas/Config.gs', s => s.replace(/var APP_VERSION = '[^']*';/, "var APP_VERSION = '" + ver + "';"));
  edit('package.json', s => s.replace(/"version": "[^"]*"/, '"version": "' + ver + '"'));
}
console.log('stamp', stamp, ver ? 'version ' + ver : '');
