/**
 * ทดสอบตรรกะฝั่ง Google Apps Script ด้วยบริการจำลอง (tests/helpers/gas-mock.js)
 * ครอบคลุม: สิทธิ์ผู้ดูแล, ผู้ชมแก้ไขไม่ได้, นำเข้าซ้ำไม่สร้างรายการซ้ำ, ต้นทางล่ม/ข้อมูลผิดรูปไม่กระทบชุดที่เผยแพร่,
 *          LockService, เผยแพร่/ย้อนกลับ, เขียนชีตแบบเป็นชุด
 * หมายเหตุ: เป็นการจำลอง ยังต้องทดสอบ deployment จริงบน Google ตามคู่มือ (docs-th/06-การทดสอบ.md)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createGas } = require('./helpers/gas-mock.js');

const RAW = path.join(__dirname, '..', 'sample-data', 'raw');
const SUMMARY = fs.readFileSync(path.join(RAW, 'opd-wait-summary.json'), 'utf8');
const MEASURES = fs.readFileSync(path.join(RAW, 'opd-wait-measures.json'), 'utf8');
const OWNER = 'owner@hospital.go.th', ADMIN = 'admin@hospital.go.th', VIEWER = 'viewer@hospital.go.th';
const CF_HTML = '<!DOCTYPE html><title>Attention Required! | Cloudflare</title>';

function setup() {
  const g = createGas({ owner: OWNER });
  g.as(OWNER).call('setupSystem');
  g.env.props.ADMIN_EMAILS = ADMIN;
  g.env.props.GITHUB_TOKEN = 'test-token-not-real';
  g.env.props.GITHUB_REPO = 'example/waittime-dashboard';
  g.github = { files: {}, fail: false, puts: 0 };
  g.source = { summary: { code: 200, text: SUMMARY }, measures: { code: 200, text: MEASURES } };
  g.env.fetchHandler = (url, o) => {
    if (url.includes('/opd-wait/summary')) return { ...g.source.summary, headers: { 'Content-Type': g.source.summary.code === 200 ? 'application/json' : 'text/html' } };
    if (url.includes('/opd-wait/measures')) return { ...g.source.measures, headers: { 'Content-Type': g.source.measures.code === 200 ? 'application/json' : 'text/html' } };
    if (url.startsWith('https://api.github.com/')) {
      const key = url.split('?')[0];
      if ((o.method || 'get') === 'get') return g.github.files[key] ? { code: 200, text: JSON.stringify({ sha: 'sha1' }) } : { code: 404, text: '{}' };
      if (g.github.fail) return { code: 500, text: '{}' };
      const body = JSON.parse(o.payload);
      g.github.files[key] = Buffer.from(body.content, 'base64').toString('utf8');
      g.github.puts++;
      return { code: 201, text: JSON.stringify({ commit: { sha: 'abcdef1234567' } }) };
    }
    return { code: 404, text: '' };
  };
  g.as(ADMIN);
  return g;
}
const ghFile = g => Object.values(g.github.files)[0];

test('setupSystem สร้างชีตครบ และรันได้เฉพาะเจ้าของสคริปต์', () => {
  const g = setup();
  ['ตั้งค่า', 'ข้อมูลรับเข้า', 'ข้อมูลมาตรฐาน', 'ผลงาน_OPD', 'ผลงาน_ER', 'มาตรการ', 'ประวัติการนำเข้า', 'ชุดข้อมูลเผยแพร่', 'นำเข้า_ผลงาน', 'นำเข้า_มาตรการ']
    .forEach(n => assert.ok(g.sheet(n), n));
  assert.deepEqual(g.ctx.HEADERS['ข้อมูลมาตรฐาน'], g.ctx.WTCore.STD_HEADER.concat(['batch_id']));
  assert.throws(() => g.as(ADMIN).call('setupSystem'), /เจ้าของสคริปต์/);
  assert.throws(() => g.as(VIEWER).call('editorAddAdmin'), /เจ้าของสคริปต์/);
  g.as(OWNER).call('setupSystem'); // รันซ้ำได้ ไม่ลบข้อมูล
  assert.equal(g.rows('ตั้งค่า').length, g.ctx.DEFAULT_CONFIG.length);
});

test('ผู้ไม่มีสิทธิ์และบัญชีที่ตรวจอีเมลไม่ได้ ถูกปฏิเสธทุกคำสั่งของผู้ดูแล', () => {
  const g = setup();
  const apis = Object.keys(g.ctx).filter(k => /^api[A-Z]/.test(k) && typeof g.ctx[k] === 'function');
  assert.ok(apis.length >= 7);
  [VIEWER, ''].forEach(email => {
    g.as(email);
    apis.forEach(fn => assert.throws(() => g.call(fn, 'B1', 'x', 'y'), /ไม่มีสิทธิ์|ยืนยันอีเมล/, fn + ' as ' + (email || '(ว่าง)')));
    const page = g.call('doGet', { parameter: {} });
    assert.equal(page.template, 'Denied');
  });
  assert.equal(g.rows('ชุดข้อมูลเผยแพร่').length, 0, 'ผู้ไม่มีสิทธิ์ต้องสร้างข้อมูลไม่ได้');
  g.as(ADMIN);
  assert.equal(g.call('doGet', { parameter: {} }).template, 'Admin');
});

test('ดึงข้อมูลจากเว็บ -> ตรวจผ่าน -> STAGED โดยยังไม่เผยแพร่', () => {
  const g = setup();
  const r = g.call('apiFetchFromWeb');
  assert.equal(r.ok, true, r.message + (r.errors || []).join());
  assert.equal(r.status, 'STAGED');
  assert.equal(g.env.props.PUBLISHED_BATCH_ID, undefined);
  assert.equal(g.github.puts, 0, 'กดดึงข้อมูลต้องยังไม่เผยแพร่');
  assert.ok(g.rows('ข้อมูลมาตรฐาน').length > 1000);
  assert.ok(g.rows('ผลงาน_OPD').length > 0);
  assert.equal(g.rows('ผลงาน_ER').length, 2 * 3 * 6);
  assert.equal(g.rows('มาตรการ').length, 103 * 26);
  // ข้อมูลรับเข้าแบ่งท่อนไม่เกินขนาดเซลล์
  assert.ok(g.rows('ข้อมูลรับเข้า').every(x => String(x[6]).length <= 45000));
  // คำขอไปต้นทางไม่ปลอม User-Agent
  g.env.fetchLog.filter(f => f.url.includes('trust.')).forEach(f => assert.ok(!f.opts.headers['User-Agent']));
  const pv = g.call('apiGetPreview', r.batch_id);
  assert.equal(pv.year, 2570); assert.equal(pv.base, 2569); assert.equal(pv.area.length, 11); assert.equal(pv.er.length, 5); assert.ok(pv.analysis.length > 5);
  const pub = JSON.parse(g.call('loadSnapshotJson_', r.batch_id));
  assert.equal(pub.published_at, null);
  assert.equal(g.call('doGet', { parameter: { api: 'public' } }).text.includes('disabled'), true);
});

test('นำเข้าซ้ำ (ข้อมูลเดิม) ไม่สร้างรายการซ้ำ ทั้งจากเว็บและจากไฟล์', () => {
  const g = setup();
  const a = g.call('apiFetchFromWeb');
  const std1 = g.rows('ข้อมูลมาตรฐาน').length, snap1 = g.rows('ชุดข้อมูลเผยแพร่').length, raw1 = g.rows('ข้อมูลรับเข้า').length;
  const b = g.call('apiFetchFromWeb');
  assert.equal(b.duplicate, true); assert.equal(b.batch_id, a.batch_id);
  const c = g.call('apiImportFile', 'perf-json', 'summary.json', SUMMARY);
  assert.equal(c.duplicate, true);
  assert.equal(g.rows('ข้อมูลมาตรฐาน').length, std1);
  assert.equal(g.rows('ชุดข้อมูลเผยแพร่').length, snap1);
  assert.equal(g.rows('ข้อมูลรับเข้า').length, raw1);
  const keys = g.rows('ข้อมูลมาตรฐาน').map(r => r[0]);
  assert.equal(new Set(keys).size, keys.length, 'คีย์ข้อมูลมาตรฐานต้องไม่ซ้ำ');
});

test('เผยแพร่ -> เขียน JSON ไป GitHub และตั้งตัวชี้ชุดที่เผยแพร่', () => {
  const g = setup();
  const a = g.call('apiFetchFromWeb');
  const p = g.call('apiPublish', a.batch_id);
  assert.equal(p.ok, true, p.message);
  assert.equal(g.env.props.PUBLISHED_BATCH_ID, a.batch_id);
  const pub = JSON.parse(ghFile(g));
  assert.equal(pub.batch_id, a.batch_id);
  assert.match(pub.published_at, /\+07:00$/);
  assert.ok(!ghFile(g).includes('test-token-not-real'), 'ห้ามมี token ในไฟล์สาธารณะ');
  assert.ok(!ghFile(g).includes(ADMIN), 'ห้ามมีอีเมลผู้ดูแลในไฟล์สาธารณะ');
  const st = g.call('apiGetStatus');
  assert.equal(st.snapshots[0].status, 'PUBLISHED');
});

test('ต้นทางล่ม (Cloudflare 403 / เครือข่าย) ไม่ทำให้ชุดที่เผยแพร่เสียหาย', () => {
  const g = setup();
  const a = g.call('apiFetchFromWeb'); g.call('apiPublish', a.batch_id);
  const before = ghFile(g), snaps = g.rows('ชุดข้อมูลเผยแพร่').length, std = JSON.stringify(g.rows('ข้อมูลมาตรฐาน').slice(0, 50));
  g.source.summary = { code: 403, text: CF_HTML };
  const r = g.call('apiFetchFromWeb');
  assert.equal(r.ok, false); assert.match(r.message, /403/); assert.match(r.message, /Cloudflare/);
  g.env.fetchHandler = () => ({ throw: 'DNS error' });
  const r2 = g.call('apiFetchFromWeb');
  assert.equal(r2.ok, false); assert.match(r2.message, /เชื่อมต่อต้นทางไม่ได้/);
  assert.equal(g.env.props.PUBLISHED_BATCH_ID, a.batch_id);
  assert.equal(ghFile(g), before);
  assert.equal(g.rows('ชุดข้อมูลเผยแพร่').length, snaps);
  assert.equal(JSON.stringify(g.rows('ข้อมูลมาตรฐาน').slice(0, 50)), std);
  assert.ok(g.rows('ประวัติการนำเข้า').some(x => x[5] === 'FAILED'));
});

test('ต้นทางส่ง HTML แทน JSON หรือ JSON เสีย -> ปฏิเสธ', () => {
  const g = setup();
  g.source.summary = { code: 200, text: '<html>maintenance</html>' };
  g.env.fetchHandler = (url) => url.includes('summary') ? { code: 200, text: '<html>maintenance</html>', headers: { 'Content-Type': 'text/html' } } : { code: 200, text: MEASURES, headers: { 'Content-Type': 'application/json' } };
  assert.equal(g.call('apiFetchFromWeb').ok, false);
  const r = g.call('apiImportFile', 'perf-json', 'bad.json', '{"broken":');
  assert.equal(r.ok, false); assert.match(r.errors.join(), /ไม่ใช่ JSON/);
});

test('ข้อมูลผิดรูป (ซ้ำ/ปีผิด/หน่วยผิด) ถูกปฏิเสธ และชุดเดิมไม่เสียหาย', () => {
  const g = setup();
  const a = g.call('apiFetchFromWeb'); g.call('apiPublish', a.batch_id);
  const before = ghFile(g), std = g.rows('ข้อมูลมาตรฐาน').length;
  const bad = JSON.parse(SUMMARY);
  bad.push(bad[0]); bad[1].fiscal_year = 9999; bad[2].screen_wait_avg = 5000;
  const r = g.call('apiImportFile', 'perf-json', 'bad.json', JSON.stringify(bad));
  assert.equal(r.ok, false);
  assert.ok(r.errors.length >= 3);
  assert.equal(g.rows('ข้อมูลมาตรฐาน').length, std);
  assert.equal(g.env.props.PUBLISHED_BATCH_ID, a.batch_id);
  assert.equal(ghFile(g), before);
  const r2 = g.call('apiImportFile', 'perf-csv', 'x.csv', 'foo,bar\n1,2');
  assert.equal(r2.ok, false); assert.match(r2.errors.join(), /hospital_code/);
});

test('เผยแพร่ไป GitHub ล้มเหลว -> ตัวชี้ไม่เปลี่ยน หน้าเว็บใช้ชุดเดิม', () => {
  const g = setup();
  const a = g.call('apiFetchFromWeb'); g.call('apiPublish', a.batch_id);
  const before = ghFile(g);
  const changed = JSON.parse(SUMMARY); changed.find(r => r.hospital_code === '11205' && r.fiscal_year === 2570).screen_wait_avg = 120.5;
  const b = g.call('apiImportFile', 'perf-json', 'new.json', JSON.stringify(changed));
  assert.equal(b.ok, true); assert.notEqual(b.batch_id, a.batch_id);
  g.github.fail = true;
  const p = g.call('apiPublish', b.batch_id);
  assert.equal(p.ok, false); assert.match(p.message, /ชุดเดิม/);
  assert.equal(g.env.props.PUBLISHED_BATCH_ID, a.batch_id);
  assert.equal(ghFile(g), before);
});

test('ย้อนกลับ: อนุญาตเฉพาะชุดที่เคยเผยแพร่', () => {
  const g = setup();
  const a = g.call('apiFetchFromWeb'); g.call('apiPublish', a.batch_id);
  const changed = JSON.parse(SUMMARY); changed[0].screen_n += 1;
  const b = g.call('apiImportFile', 'perf-json', 'new.json', JSON.stringify(changed));
  const changed2 = JSON.parse(SUMMARY); changed2[0].screen_n += 2;
  const c = g.call('apiImportFile', 'perf-json', 'new2.json', JSON.stringify(changed2));
  assert.equal(g.call('apiPublish', b.batch_id).ok, true);
  assert.equal(g.call('apiRollback', c.batch_id).ok, false, 'ชุดที่ยังไม่เคยเผยแพร่ย้อนกลับไม่ได้');
  const rb = g.call('apiRollback', a.batch_id);
  assert.equal(rb.ok, true, rb.message);
  assert.equal(g.env.props.PUBLISHED_BATCH_ID, a.batch_id);
  assert.equal(JSON.parse(ghFile(g)).batch_id, a.batch_id);
  const st = g.call('apiGetStatus').snapshots;
  assert.equal(st.find(s => s.batch_id === a.batch_id).status, 'PUBLISHED');
  assert.equal(st.find(s => s.batch_id === b.batch_id).status, 'SUPERSEDED');
  assert.equal(st.find(s => s.batch_id === c.batch_id).status, 'STAGED');
});

test('LockService: งานพร้อมกันถูกปฏิเสธ ไม่เขียนข้อมูล', () => {
  const g = setup();
  g.env.locked = true; // จำลองผู้ดูแลอีกคนกำลังทำงาน
  const r = g.call('apiFetchFromWeb');
  assert.equal(r.ok, false); assert.match(r.message, /กำลังนำเข้าหรือเผยแพร่/);
  assert.equal(g.rows('ชุดข้อมูลเผยแพร่').length, 0);
  assert.equal(g.call('apiPublish', 'B1').ok, false);
  g.env.locked = false;
  assert.equal(g.call('apiFetchFromWeb').ok, true);
  assert.equal(g.env.locked, false, 'ต้องคืน lock หลังทำงาน');
});

test('ดึงมาตรการไม่ได้แต่ผลงานได้ -> ใช้มาตรการชุดล่าสุดที่ผ่านการตรวจ พร้อมคำเตือน', () => {
  const g = setup();
  g.call('apiFetchFromWeb');
  const changed = JSON.parse(SUMMARY); changed[0].screen_n += 5;
  g.source.summary = { code: 200, text: JSON.stringify(changed) };
  g.source.measures = { code: 403, text: CF_HTML };
  const r = g.call('apiFetchFromWeb');
  assert.equal(r.ok, true, r.message);
  assert.match(r.warnings.join(), /มาตรการ/);
  const pub = JSON.parse(g.call('loadSnapshotJson_', r.batch_id));
  assert.ok(pub.measures && pub.measures.hosp_found);
});

test('นำเข้าจากแท็บ (วางจาก Excel) และ CSV มาตรการ', () => {
  const g = setup();
  const C = g.ctx.WTCore;
  const perf = JSON.parse(SUMMARY);
  const csvRows = C.parseCsv(C.perfToCsv(perf));
  g.sheet('นำเข้า_ผลงาน').getRange(1, 1, csvRows.length, csvRows[0].length).setValues(csvRows);
  const r = g.call('apiImportFromTab', 'perf');
  assert.equal(r.ok, true, r.message + (r.errors || []).slice(0, 3).join());
  const m = g.call('apiImportFile', 'measures-csv', 'm.csv', C.measuresToCsv(JSON.parse(MEASURES)));
  assert.equal(m.ok, true, m.message + (m.errors || []).slice(0, 3).join());
  const pub = JSON.parse(g.call('loadSnapshotJson_', m.batch_id));
  assert.equal(pub.source.method, 'file');
  assert.equal(C.measureRows(pub).length, 26);
});

test('JSON สาธารณะผ่าน Web App (เมื่อเปิด) ส่งเฉพาะชุดที่เผยแพร่', () => {
  const g = setup();
  const cfg = g.sheet('ตั้งค่า'); const v = cfg.getDataRange().getValues();
  const i = v.findIndex(r => r[0] === 'PUBLIC_API_ENABLED'); cfg.getRange(i + 1, 2).setValues([['TRUE']]);
  g.as(VIEWER);
  assert.match(g.call('doGet', { parameter: { api: 'public' } }).text, /no published data/);
  g.as(ADMIN);
  const a = g.call('apiFetchFromWeb');
  g.as('');
  assert.match(g.call('doGet', { parameter: { api: 'public' } }).text, /no published data/, 'ชุดที่ยังไม่เผยแพร่ต้องไม่หลุดออกไป');
  g.as(ADMIN); g.call('apiPublish', a.batch_id); g.as('');
  const out = g.call('doGet', { parameter: { api: 'public' } });
  assert.equal(out.mime, 'application/json');
  assert.equal(JSON.parse(out.text).batch_id, a.batch_id);
});
