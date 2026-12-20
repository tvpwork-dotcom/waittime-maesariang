// แปลงไฟล์ measures_compact.txt (บันทึกจาก API มาตรการต้นทางผ่านเบราว์เซอร์ 20 ธ.ค. 2569)
// เป็นรูปแบบเดียวกับ /api/public/opd-wait/measures  (ชื่อ รพ. ดึงจาก opd-wait-summary.json)
// ใช้: node tools/convert-measures-compact.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'sample-data', 'raw');
const summary = JSON.parse(fs.readFileSync(path.join(dir, 'opd-wait-summary.json'), 'utf8'));
const names = {}; summary.forEach(r => { names[r.hospital_code] = r.hospital_name; });
const out = fs.readFileSync(path.join(dir, 'measures_compact.txt'), 'utf8').split(/\r?\n/).filter(Boolean).map(line => {
  const [code, province, rest] = line.split('|');
  const stations = {};
  (rest || '').split(';').filter(Boolean).forEach(seg => {
    const m = /^([A-Z]+)=([^@]*)@([^#]*)(?:#(\d+))?$/.exec(seg);
    if (!m) throw new Error('bad segment ' + seg);
    stations[m[1]] = { checked: m[2] ? m[2].split(',') : [], other_text: '', updated_at: m[3], files: Array.from({ length: Number(m[4] || 0) }, (_, i) => ({ id: i + 1 })) };
  });
  return { code, name: names[code] || '', province, stations };
});
fs.writeFileSync(path.join(dir, 'opd-wait-measures.json'), JSON.stringify(out));
console.log('measures:', out.length, 'hospitals');
