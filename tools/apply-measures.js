// นำข้อมูลมาตรการรูปแบบย่อ (จาก tools/measures-snippet.js) มาแทนเฉพาะส่วน measures ใน docs/data/public-summary.json
// ใช้: node tools/apply-measures.js <compact.txt> [expected-hash]
// ผล: พิมพ์ JSON {changed, updated_max_old, updated_max_new, hash}; exit 1 ถ้า hash ไม่ตรงหรือไม่ผ่านการตรวจ
const fs = require('fs'), path = require('path');
const C = require('../shared/core.js');
const file = process.argv[2], expected = process.argv[3];
if (!file) { console.error('usage: node tools/apply-measures.js <compact.txt> [expected-hash]'); process.exit(2); }
const mc = fs.readFileSync(file, 'utf8').replace(/\r/g, '').replace(/\n+$/, '');
let hash = 0; for (let i = 0; i < mc.length; i++) hash = (hash * 31 + mc.charCodeAt(i)) >>> 0;
if (expected && String(hash) !== String(expected)) { console.error(JSON.stringify({ error: 'hash mismatch', hash, expected, len: mc.length })); process.exit(1); }
const meas = mc.split('\n').filter(Boolean).map(line => {
  const [code, province, rest] = line.split('|');
  const stations = {};
  (rest || '').split(/\s*~\s*|;/).filter(Boolean).forEach(seg => {
    const m = /^([A-Z]+)[:=]([^@]*)@([^#]*)(?:#(\d+))?$/.exec(seg);
    if (!m) throw new Error('bad segment ' + seg);
    stations[m[1]] = { checked: m[2] ? m[2].split(',') : [], other_text: '', updated_at: m[3], files: Array.from({ length: Number(m[4] || 0) }, (_, i) => ({ id: i + 1 })) };
  });
  return { code, name: '', province, stations };
});
if (meas.length < 50) { console.error(JSON.stringify({ error: 'too few hospitals', n: meas.length })); process.exit(1); }
const pubPath = path.join(__dirname, '..', 'docs', 'data', 'public-summary.json');
const pub = JSON.parse(fs.readFileSync(pubPath, 'utf8'));
const oldM = pub.measures || {};
const newM = C.buildPublicSummary([], meas, { batch_id: 'measures-only' }).measures;
if (oldM.updated_max && newM.updated_max && newM.updated_max < oldM.updated_max) { console.log(JSON.stringify({ changed: false, reason: 'source older than published', updated_max_old: oldM.updated_max, updated_max_new: newM.updated_max })); process.exit(0); }
const changed = JSON.stringify(oldM) !== JSON.stringify(newM);
if (changed) {
  pub.measures = newM;
  pub.source = pub.source || {};
  pub.source.measures_fetched_at = C.toBangkokIso(new Date());
  const v = C.validatePublicSummary(pub);
  if (!v.ok) { console.error(JSON.stringify({ error: 'validation failed', errors: v.errors })); process.exit(1); }
  fs.writeFileSync(pubPath, JSON.stringify(pub));
}
console.log(JSON.stringify({ changed, hospitals: meas.length, hash, updated_max_old: oldM.updated_max || null, updated_max_new: newM.updated_max || null }));
