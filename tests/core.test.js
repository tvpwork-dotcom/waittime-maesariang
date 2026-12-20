/**
 * ทดสอบแกนคำนวณ (shared/core.js) ด้วยข้อมูลจริงจากต้นทาง (ดึงวันที่ 20 ธ.ค. 2569)
 * รัน: node --test tests/
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../shared/core.js');

const RAW = path.join(__dirname, '..', 'sample-data', 'raw');
const perf = JSON.parse(fs.readFileSync(path.join(RAW, 'opd-wait-summary.json'), 'utf8'));
const meas = JSON.parse(fs.readFileSync(path.join(RAW, 'opd-wait-measures.json'), 'utf8'));
const pub = C.buildPublicSummary(perf, meas, { batch_id: 'TEST' });
const MSR = '11205';
const rec = (code, y) => perf.find(r => r.hospital_code === code && r.fiscal_year === y);

test('ค่าเขตสุขภาพที่ 1 ตรงกับที่หน้าเว็บต้นทางแสดง (ปี 2570 เทียบ 2569)', () => {
  // ค่าที่อ่านจากหน้า "ระยะเวลารอคอยเขตสุขภาพที่ 1" ทั้งเขต ปี 2570 เทียบ 2569 (ตรวจ 20 ธ.ค. 2569)
  const r70 = pub.data['2570'].periods.ALL.region, r69 = pub.data['2569'].periods.ALL.region;
  assert.equal(r70.screen_wait_avg.v, 44.1);
  assert.equal(r70.screen_serve_avg.v, 7.9);
  assert.equal(r70.doctor_wait_avg.v, 70.4);
  assert.equal(r70.lab_wait_avg.v, 103.2);
  assert.equal(C.diff(r70.screen_wait_avg.v, r69.screen_wait_avg.v), -0.3);
  assert.equal(C.diff(r70.screen_serve_avg.v, r69.screen_serve_avg.v), 0.8);
  assert.equal(C.diff(r70.doctor_wait_avg.v, r69.doctor_wait_avg.v), -3.6);
  assert.equal(C.diff(r70.lab_wait_avg.v, r69.lab_wait_avg.v), 9.0);
});

test('ค่าแม่สะเรียงเท่ากับค่าที่ต้นทางรายงานของ รพ.แม่สะเรียง ทุกตัวชี้วัด', () => {
  [2570, 2569].forEach(y => {
    const r = rec(MSR, y), h = pub.data[String(y)].periods.ALL.hosp;
    C.BASE_AVG_KEYS.forEach(k => {
      const ind = C.findIndicator(k);
      assert.equal(h[k].v, r[ind.n] >= pub.policy.suppress_below ? r[k] : null, `${y} ${k}`);
      assert.equal(h[k].n, r[ind.n], `${y} ${k} n`);
    });
  });
});

test('ค่าจังหวัดแม่ฮ่องสอน = ค่าเฉลี่ยถ่วงน้ำหนักด้วย n (คำนวณอิสระ)', () => {
  const list = perf.filter(r => r.fiscal_year === 2570 && r.province === 'แม่ฮ่องสอน');
  assert.equal(list.length, pub.data['2570'].coverage.hospitals_prov);
  C.BASE_AVG_KEYS.forEach(k => {
    const nk = C.findIndicator(k).n;
    let s = 0, t = 0;
    list.forEach(r => { if (r[k] != null && r[nk]) { s += r[k] * r[nk]; t += r[nk]; } });
    assert.equal(pub.data['2570'].periods.ALL.prov[k].v, Math.round(s / t * 10) / 10, k);
  });
});

test('OPD รวมต่อครั้ง = รวม Walk-in กับผู้ป่วยนัด ถ่วงน้ำหนักด้วยจำนวน visit', () => {
  const h = pub.data['2570'].periods.ALL.hosp;
  const exp = Math.round((h.visit_total_avg.v * h.visit_total_avg.n + h.visit_appt_total_avg.v * h.visit_appt_total_avg.n) / (h.visit_total_avg.n + h.visit_appt_total_avg.n) * 10) / 10;
  assert.equal(h.visit_all.v, exp);
  assert.equal(h.visit_all.n, h.visit_total_avg.n + h.visit_appt_total_avg.n);
});

test('ผลรวมค่าเฉลี่ย 5 จุด = ผลบวกค่าเฉลี่ย 5 จุด และไม่มีค่า n', () => {
  const h = pub.data['2570'].periods.ALL.hosp;
  const exp = Math.round(C.SUM5_KEYS.reduce((a, k) => a + h[k].v, 0) * 10) / 10;
  assert.equal(h.sum5.v, exp);
  assert.equal(h.sum5.n, null);
});

test('สูตรส่วนต่างเทียบพื้นที่ = แม่สะเรียง − จังหวัด/เขต', () => {
  const rows = C.areaComparison(pub, 2570, 'ALL');
  rows.forEach(r => {
    if (r.hosp.v != null && r.prov.v != null) assert.equal(r.diff_prov, Math.round((r.hosp.v - r.prov.v) * 10) / 10, r.key);
    if (r.hosp.v != null && r.region.v != null) assert.equal(r.diff_region, Math.round((r.hosp.v - r.region.v) * 10) / 10, r.key);
  });
  const sw = rows.find(r => r.key === 'screen_wait_avg');
  assert.equal(sw.hosp.v, 150.6);
  assert.equal(sw.diff_region, 106.5); // 150.6 − 44.1
});

test('สูตรเทียบปี = 2570 − 2569 และร้อยละใช้ปี 2569 เป็นตัวหาร', () => {
  const rows = C.yearComparison(pub, 2570, 2569, 'ALL');
  const ph = rows.find(r => r.key === 'pharm_wait_avg');
  assert.equal(ph.cur.v, 81.1); assert.equal(ph.base.v, 112);
  assert.equal(ph.diff, -30.9);
  assert.equal(ph.pct, Math.round((81.1 - 112) / 112 * 1000) / 10);
  assert.equal(C.pctChange(10, 0), null, 'ตัวหารศูนย์ต้องได้ null');
  assert.equal(C.pctChange(10, null), null);
  assert.equal(C.pctChange(0, 5), -100);
  assert.equal(C.diff(null, 5), null);
});

test('ER แสดงครบ 5 ระดับ ทุกพื้นที่ และซ่อนค่าเมื่อ n น้อยกว่าเกณฑ์', () => {
  ['2570', '2569'].forEach(y => ['hosp', 'prov', 'region'].forEach(a => {
    assert.deepEqual(Object.keys(pub.data[y].er[a].levels), ['1', '2', '3', '4', '5'], `${y} ${a}`);
  }));
  const h = pub.data['2570'].er.hosp.levels;
  assert.equal(h['1'].n, 1); assert.equal(h['1'].wait, null); assert.equal(h['1'].suppressed, true);
  assert.equal(h['4'].n, 0); assert.equal(h['4'].los, null); assert.ok(!h['4'].suppressed, 'n=0 คือไม่มีข้อมูล ไม่ใช่ซ่อน');
  const rows = C.erComparison(pub, 2570, 2569);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map(r => r.chip), ['แดง', 'ส้ม', 'เหลือง', 'เขียว', 'ขาว']);
  const a = C.analyzeEr(pub, 2570, 2569);
  assert.ok(a.some(i => /งดจัดอันดับ/.test(i.x)), 'ต้องงดจัดอันดับเมื่อข้อมูลไม่พอ');
});

test('ER รวม (LOS) = ค่าเฉลี่ยถ่วงน้ำหนักของ 5 ระดับ ใช้ค่าก่อนซ่อน', () => {
  const r = rec(MSR, 2570);
  let s = 0, t = 0;
  Object.values(r.er_stats).forEach(x => { if (x.los_avg != null && x.n) { s += x.los_avg * x.n; t += x.n; } });
  assert.equal(pub.data['2570'].er.hosp.total.los, Math.round(s / t * 10) / 10);
});

test('มาตรการครบทุกข้อ 26 ข้อ 4 หมวด และแยก 3 สถานะ', () => {
  const rows = C.measureRows(pub);
  assert.equal(rows.length, 26);
  assert.deepEqual([...new Set(rows.map(r => r.station))], ['SCREEN', 'DOCTOR', 'PHARM', 'ER']);
  const msr = meas.find(h => h.code === MSR);
  rows.forEach(r => {
    const st = msr.stations[r.station];
    const exp = !st ? 'NOT_REPORTED' : st.checked.includes(r.id) ? 'DONE' : 'NOT_SELECTED';
    assert.equal(r.hosp_status, exp, r.id);
  });
  // หน่วยบริการที่ไม่ส่งหมวดใดเลย = ไม่ปรากฏในรายงาน (ไม่ใช่ไม่ดำเนินการ)
  const s = C.hospitalMeasureStatus({ code: '99999', stations: {} });
  assert.equal(s.SCREEN.items.s1, 'NOT_REPORTED');
  const s2 = C.hospitalMeasureStatus({ code: '99999', stations: { SCREEN: { checked: ['s2'] } } });
  assert.equal(s2.SCREEN.items.s1, 'NOT_SELECTED'); assert.equal(s2.SCREEN.items.s2, 'DONE'); assert.equal(s2.ER.items.e1, 'NOT_REPORTED');
});

test('ตัวหารมาตรการ: รพ.ทั้งหมดในพื้นที่ และ รพ.ที่ส่งรายงานหมวดนั้น', () => {
  const prov = meas.filter(h => h.province === 'แม่ฮ่องสอน');
  const r = C.measureRows(pub).find(x => x.id === 's6');
  assert.equal(r.prov_den_all, prov.length);
  assert.equal(r.prov_den_reported, prov.filter(h => h.stations.SCREEN).length);
  assert.equal(r.prov_count, prov.filter(h => h.stations.SCREEN && h.stations.SCREEN.checked.includes('s6')).length);
  assert.equal(r.region_den_all, meas.length);
});

test('ตัวตรวจข้อมูลผลงาน: ข้อมูลจริงผ่าน และจับข้อผิดพลาดได้', () => {
  assert.equal(C.validatePerformance(perf).ok, true);
  const bad = JSON.parse(JSON.stringify(perf.slice(0, 5)));
  bad.push(JSON.parse(JSON.stringify(bad[0])));                     // ซ้ำ
  bad[1].fiscal_year = 3570;                                          // ปีผิด
  bad[2].hospital_code = '12A';                                       // รหัสผิด
  bad[3].screen_wait_avg = 99999;                                     // หน่วยผิด
  bad[4].doctor_n = -3;                                               // จำนวนติดลบ
  const v = C.validatePerformance(bad);
  assert.equal(v.ok, false);
  const all = v.errors.join('\n');
  assert.match(all, /ข้อมูลซ้ำ/); assert.match(all, /ปีงบประมาณ/); assert.match(all, /5 หลัก/); assert.match(all, /นอกช่วง/); assert.match(all, /จำนวนเต็มไม่ติดลบ/);
  assert.match(all, /ไม่พบข้อมูลของ รพ.แม่สะเรียง/);
  assert.equal(C.validatePerformance({}).ok, false);
  assert.equal(C.validatePerformance([]).ok, false);
});

test('ตัวตรวจข้อมูลมาตรการ: ข้อมูลจริงผ่าน และจับหมวด/รหัสผิด', () => {
  assert.equal(C.validateMeasures(meas).ok, true);
  const v = C.validateMeasures([{ code: '11205', province: 'x', stations: { FOO: { checked: [] }, ER: { checked: ['s1'] } } }]);
  assert.equal(v.ok, false);
  assert.match(v.errors.join(), /ไม่รู้จัก/); assert.match(v.errors.join(), /ผิดหมวด/);
});

test('CSV: แปลงไป-กลับได้ข้อมูลเดิม (ผลงานและมาตรการ) รวม BOM UTF-8', () => {
  const sub = perf.filter(r => r.province === 'แม่ฮ่องสอน');
  const csv = '\uFEFF' + C.perfToCsv(sub);
  const p = C.parsePerfCsv(csv);
  assert.deepEqual(p.errors, []);
  assert.equal(p.records.length, sub.length);
  const a = C.buildPublicSummary(sub, [], {}), b = C.buildPublicSummary(p.records, [], {});
  ['2570', '2569'].forEach(y => {
    assert.deepEqual(b.data[y].periods.ALL, a.data[y].periods.ALL);
    assert.deepEqual(b.data[y].er, a.data[y].er);
  });
  const mcsv = C.measuresToCsv(meas);
  const m = C.parseMeasuresCsv(mcsv);
  assert.deepEqual(m.errors, []);
  assert.equal(m.list.length, meas.length);
  assert.deepEqual(C.measureRows(C.buildPublicSummary(perf, m.list, {})), C.measureRows(pub));
});

test('CSV: ตรวจคอลัมน์ขาดและไฟล์ที่ไม่ใช่ UTF-8', () => {
  assert.match(C.parsePerfCsv('a,b\n1,2').errors.join(), /hospital_code/);
  assert.match(C.parsePerfCsv('hospital_code,province,fiscal_year\n11205,à¸¡,2570').errors.join(), /UTF-8/);
  const q = C.parseCsv('a,"b,c","d ""q"""\r\n1,2,3\n');
  assert.deepEqual(q, [['a', 'b,c', 'd "q"'], ['1', '2', '3']]);
});

test('ข้อมูลมาตรฐานมีคีย์ไม่ซ้ำ และ hash คงที่เมื่อข้อมูลเดิม', () => {
  const std = C.normalizePerformance(perf);
  assert.deepEqual(C.findDuplicateKeys(std), []);
  assert.equal(std[0][0].split('|').length, 6);
  const h1 = C.hashPayload({ perf, measures: meas });
  const h2 = C.hashPayload(JSON.parse(JSON.stringify({ measures: meas, perf })));
  assert.equal(h1, h2);
  const p2 = JSON.parse(JSON.stringify(perf)); p2[0].screen_n++;
  assert.notEqual(C.hashPayload({ perf: p2, measures: meas }), h1);
});

test('ค่า 0 ไม่ถูกแปลงเป็นไม่มีข้อมูล และค่าว่างไม่ถูกแปลงเป็น 0', () => {
  const recs = [{ hospital_code: '11205', province: 'แม่ฮ่องสอน', fiscal_year: 2570, screen_n: 100, screen_wait_avg: 0, doctor_n: 0, doctor_wait_avg: null }];
  const a = C.aggregateOpd(recs);
  assert.equal(a.screen_wait_avg.v, 0);
  assert.equal(a.doctor_wait_avg.v, null);
  assert.equal(a.sum5.v, null); assert.equal(a.sum5.partial, true);
  assert.equal(C.toNum(''), null); assert.equal(C.toNum('0'), 0); assert.ok(Number.isNaN(C.toNum('abc')));
});

test('คำวิเคราะห์: ระบุค่าจริงและส่วนต่าง และไม่ตีความเวลาให้บริการ', () => {
  const a = C.analyzeArea(pub, 2570, 'ALL');
  const gap = a.find(i => /ช่องว่างเวลารอสูงสุดเทียบ เขต/.test(i.t));
  assert.ok(gap); assert.match(gap.x, /150\.6/); assert.match(gap.x, /44\.1/); assert.match(gap.x, /\+106\.5/);
  a.concat(C.analyzeYear(pub, 2570, 2569, 'ALL')).forEach(i => {
    if (i.key) assert.ok(!['screen_serve_avg', 'doctor_exam_avg'].includes(i.key), 'ห้ามใช้เวลาให้บริการตีความดี/แย่');
  });
  const y = C.analyzeYear(pub, 2570, 2569, 'ALL');
  assert.ok(y.some(i => /ข้อมูลระหว่างปี/.test(i.x)), 'ต้องเตือนเมื่อเทียบข้อมูลระหว่างปี');
  assert.ok(y.find(i => /ลดลงมากที่สุด/.test(i.t)).x.includes('รอรับยา'));
});

test('ตัวกรองเดือน: เทียบเดือนเดียวกันของปีก่อน และแจ้งเมื่อไม่มี', () => {
  const months = pub.data['2570'].coverage.hosp_months;
  assert.deepEqual(months, ['2026-10', '2026-11', '2026-12']);
  const r = C.yearComparison(pub, 2570, 2569, '2026-10');
  assert.equal(r[0].base_period, '2025-10');
  assert.equal(r[0].base_available, false);
  assert.match(C.analyzeYear(pub, 2570, 2569, '2026-10')[0].x, /ไม่มีข้อมูล/);
  const oct = pub.data['2570'].periods['2026-10'].hosp.screen_wait_avg;
  assert.equal(oct.v, rec(MSR, 2570).monthly['2026-10'].screen_wait_avg);
});

test('JSON สาธารณะไม่มีข้อมูลรายหน่วยบริการอื่นหรือฟิลด์ภายใน', () => {
  const s = JSON.stringify(pub);
  assert.equal(C.validatePublicSummary(pub).ok, true);
  ['hospital_id', 'uploaded_by', 'his_version', 'รพ.น่าน', 'รพ.ปาย', '10716'].forEach(x => assert.ok(!s.includes(x), 'พบ ' + x));
  assert.ok(s.length < 200000);
});

test('วันที่เวลาไทยและชื่อเดือน', () => {
  assert.equal(C.toBangkokIso('2026-12-20T08:40:00Z'), '2026-12-20T15:40:00+07:00');
  assert.equal(C.formatThaiDateTime('2026-12-20T08:40:00Z'), '20 ธ.ค. 2569 15:40 น.');
  assert.equal(C.monthLabel('2026-10'), 'ต.ค. 69');
  assert.equal(C.fiscalYearOfMonth('2026-10'), 2570);
  assert.equal(C.fiscalYearOfMonth('2026-09'), 2569);
});

test('measureSummary: ตารางมาตรการรายหมวด รวมหมวด = ผลรวมข้อที่ทำ ÷ (รพ.ที่ส่ง × จำนวนข้อ) และดาว = ยังไม่ทำแต่จังหวัด ≥ 50%', () => {
  const C = require('../shared/core.js');
  const fs = require('fs');
  const pub = JSON.parse(fs.readFileSync(require('path').join(__dirname, '../docs/data/public-summary.json'), 'utf8'));
  const S = C.measureSummary(pub);
  assert.ok(S, 'ต้องมีข้อมูลมาตรการในไฟล์ตัวอย่าง');
  assert.strictEqual(S.total.items, 26);
  S.groups.forEach(g => {
    const pn = g.rows.reduce((a, r) => a + r.prov_n, 0);
    if (g.prov_hospitals) assert.strictEqual(g.prov_pct, Math.round(pn / (g.prov_hospitals * g.items) * 1000) / 10);
    g.rows.forEach(r => { assert.strictEqual(r.prov_d, pub.measures.prov.hospitals_reported_any); assert.strictEqual(r.star, r.status !== 'DONE' && r.prov_n / r.prov_d * 100 >= 50); });
    const firstNotDone = g.rows.findIndex(r => r.status !== 'DONE');
    if (firstNotDone >= 0) assert.ok(g.rows.slice(firstNotDone).every(r => r.status !== 'DONE'), 'ข้อที่ทำต้องเรียงก่อน');
  });
  assert.strictEqual(S.total.hosp_done, S.groups.reduce((a, g) => a + g.hosp_done, 0));
});
