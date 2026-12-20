// สร้างไฟล์ JSON สาธารณะจากข้อมูลดิบในเครื่อง (ใช้ทดสอบ/พรีวิวโดยไม่ต้องผ่าน GAS)
//   node tools/build-public-summary.js --real    -> sample-data/real/public-summary.real.json  (ข้อมูลจริง ห้ามเผยแพร่จนกว่าเจ้าของอนุมัติ)
//   node tools/build-public-summary.js --sample  -> docs/data/public-summary.json            (ข้อมูลตัวอย่างสังเคราะห์ ติดป้าย is_sample)
const fs = require('fs'), path = require('path');
const C = require('../shared/core.js');
const root = path.join(__dirname, '..');
const raw = p => JSON.parse(fs.readFileSync(path.join(root, 'sample-data', 'raw', p), 'utf8'));
const perf = raw('opd-wait-summary.json'), meas = raw('opd-wait-measures.json');
const mode = process.argv[2] || '--sample';
const fetchedAt = '2026-12-20T15:42:00+07:00';
if (mode === '--real') {
  const pub = C.buildPublicSummary(perf, meas, { batch_id: 'LOCAL-REAL-20261220', generated_at: C.toBangkokIso(new Date()), source: { method: 'api', perf_fetched_at: fetchedAt, measures_fetched_at: fetchedAt, note: 'สร้างในเครื่องเพื่อทดสอบ ยังไม่ผ่านการอนุมัติเผยแพร่' } });
  const out = path.join(root, 'sample-data', 'real', 'public-summary.real.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(pub, null, 1));
  console.log('wrote', out, C.validatePublicSummary(pub));
} else {
  // สร้างข้อมูลสังเคราะห์: สุ่มแบบกำหนดผลได้ (seed คงที่) คูณค่าเวลา 0.75–1.25 และ n 0.8–1.2
  let seed = 20261220;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const jitterAvg = v => (v == null ? v : Math.round(v * (0.75 + rnd() * 0.5) * 10) / 10);
  const jitterN = n => (n == null ? n : Math.round(n * (0.8 + rnd() * 0.4)));
  const synth = JSON.parse(JSON.stringify(perf)).map(r => {
    C.BASE_AVG_KEYS.forEach(k => { r[k] = jitterAvg(r[k]); });
    C.N_KEYS.forEach(k => { r[k] = jitterN(r[k]); });
    Object.values(r.monthly || {}).forEach(m => { C.BASE_AVG_KEYS.forEach(k => { m[k] = jitterAvg(m[k]); }); C.N_KEYS.forEach(k => { m[k] = jitterN(m[k]); }); });
    Object.values(r.er_stats || {}).forEach(e => { e.wait_avg = jitterAvg(e.wait_avg); e.los_avg = jitterAvg(e.los_avg); });
    if (r.hospital_code === '11205') Object.values(r.er_stats || {}).forEach(e => { e.n = Math.round(rnd() * 400) + 40; e.wait_avg = e.wait_avg ?? 6; e.los_avg = e.los_avg ?? 30; });
    return r;
  });
  const synthMeas = JSON.parse(JSON.stringify(meas)).map(h => {
    Object.values(h.stations).forEach(s => { s.checked = s.checked.filter(() => rnd() > 0.25); });
    return h;
  });
  const pub = C.buildPublicSummary(synth, synthMeas, { is_sample: true, batch_id: 'SAMPLE-0001', generated_at: fetchedAt, published_at: fetchedAt,
    source: { method: 'sample', perf_fetched_at: fetchedAt, measures_fetched_at: fetchedAt, note: 'ข้อมูลตัวอย่างสังเคราะห์สำหรับทดสอบหน้าเว็บ ตัวเลขไม่ใช่ข้อมูลจริง' } });
  const out = path.join(root, 'docs', 'data', 'public-summary.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(pub));
  console.log('wrote', out, C.validatePublicSummary(pub));
}
