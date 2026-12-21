// ไฟล์นี้สร้างอัตโนมัติจาก shared/core.js ด้วย tools/sync-core.js — ห้ามแก้ไขโดยตรง
/**
 * WTCore — แกนคำนวณกลางของ "แดชบอร์ดระยะเวลารอคอย โรงพยาบาลแม่สะเรียง"
 *
 * ไฟล์นี้เป็นต้นฉบับเดียว (single source of truth) ใช้ร่วมกัน 3 ที่
 *   1) Google Apps Script  -> คัดลอกเป็น gas/Core.gs     (tools/sync-core.js)
 *   2) หน้าเว็บ GitHub Pages -> คัดลอกเป็น docs/assets/js/core.js
 *   3) ชุดทดสอบ Node.js      -> require('../shared/core.js')
 *
 * ห้ามแก้ไฟล์ปลายทางโดยตรง ให้แก้ที่นี่แล้วรัน `node tools/sync-core.js`
 * เขียนด้วย JavaScript ที่รันได้ทั้ง GAS V8, เบราว์เซอร์ และ Node (ไม่ใช้ module syntax)
 */
var WTCore = (function () {
  'use strict';

  var CORE_VERSION = '1.0.0';

  /** โรงพยาบาลเป้าหมายและพื้นที่เปรียบเทียบ (ค่าเริ่มต้น เปลี่ยนได้จาก config) */
  var DEFAULT_TARGET = {
    hospital_code: '11205',
    hospital_name: 'รพ.แม่สะเรียง',
    province: 'แม่ฮ่องสอน',
    province_label: 'จ.แม่ฮ่องสอน',
    region_label: 'เขตสุขภาพที่ 1'
  };

  /** นโยบายข้อมูลกลุ่มเล็ก (ปรับได้ตามนโยบายโรงพยาบาลในชีตตั้งค่า) */
  var DEFAULT_POLICY = {
    suppress_below: 5,   // n < ค่านี้ -> ซ่อนค่าเฉลี่ยในหน้าสาธารณะ
    low_n: 30,           // n < ค่านี้ -> แสดงค่าแต่ติดป้าย "ข้อมูลน้อย" และงดจัดอันดับ/งดสรุป (ตามเกณฑ์ต้นทาง n<30)
    max_minutes: 1440,   // ค่าเฉลี่ยเกิน 24 ชม. ถือว่าผิดหน่วย
    min_year: 2560,
    max_year: 2600
  };

  /**
   * ตัวชี้วัด OPD (ตรงกับฟิลด์ของ API ต้นทาง /api/public/opd-wait/summary)
   * kind: total = เวลารวมต่อครั้ง, wait = เวลารอ, service = เวลาให้บริการ, sum = ผลรวมค่าเฉลี่ย
   */
  var OPD_INDICATORS = [
    { key: 'visit_all', n: null, label: 'OPD รวมต่อครั้ง', full: 'เวลารวมต่อ visit ทั้ง Walk-in และผู้ป่วยนัด (ถ่วงน้ำหนักด้วยจำนวน visit)', kind: 'total', group: 'visit' },
    { key: 'visit_total_avg', n: 'visit_n', label: 'Walk-in', full: 'เวลารวมต่อ visit ผู้ป่วย Walk-in', kind: 'total', group: 'visit' },
    { key: 'visit_appt_total_avg', n: 'visit_appt_n', label: 'ผู้ป่วยนัด', full: 'เวลารวมต่อ visit ผู้ป่วยนัด', kind: 'total', group: 'visit' },
    { key: 'screen_wait_avg', n: 'screen_n', label: 'รอก่อนคัดกรอง', full: 'คัดกรอง — เวลารอเฉลี่ย', kind: 'wait', group: 'point5' },
    { key: 'screen_serve_avg', n: 'screen_n', label: 'เวลาคัดกรอง', full: 'คัดกรอง — เวลาให้บริการเฉลี่ย', kind: 'service', group: 'point5' },
    { key: 'doctor_wait_avg', n: 'doctor_n', label: 'รอพบแพทย์', full: 'พบแพทย์ — เวลารอเฉลี่ย', kind: 'wait', group: 'point5' },
    { key: 'doctor_exam_avg', n: 'doctor_n', label: 'เวลาแพทย์ตรวจ', full: 'พบแพทย์ — เวลาตรวจเฉลี่ย', kind: 'service', group: 'point5' },
    { key: 'pharm_wait_avg', n: 'pharm_n', label: 'รอรับยา', full: 'ห้องยา — เวลารอรับยาเฉลี่ย', kind: 'wait', group: 'point5' },
    { key: 'sum5', n: null, label: 'ผลรวมค่าเฉลี่ย 5 จุด', full: 'รอคัดกรอง + คัดกรอง + รอแพทย์ + แพทย์ตรวจ + รอรับยา (บวกค่าเฉลี่ยของแต่ละจุด)', kind: 'sum', group: 'point5' },
    { key: 'lab_wait_avg', n: 'lab_n', label: 'Lab สั่งตรวจถึงผลออก', full: 'รอผล Lab (สั่ง → ผลออก)', kind: 'wait', group: 'support' },
    { key: 'xray_wait_avg', n: 'xray_n', label: 'X-ray สั่งตรวจถึงถ่ายเสร็จ', full: 'รอผล X-ray ฟิล์ม (สั่ง → ถ่ายเสร็จ)', kind: 'wait', group: 'support' }
  ];
  var SUM5_KEYS = ['screen_wait_avg', 'screen_serve_avg', 'doctor_wait_avg', 'doctor_exam_avg', 'pharm_wait_avg'];
  var BASE_AVG_KEYS = ['visit_total_avg', 'visit_appt_total_avg', 'screen_wait_avg', 'screen_serve_avg', 'doctor_wait_avg', 'doctor_exam_avg', 'pharm_wait_avg', 'lab_wait_avg', 'xray_wait_avg'];
  var N_KEYS = ['visit_n', 'visit_appt_n', 'screen_n', 'doctor_n', 'pharm_n', 'lab_n', 'xray_n'];

  /** ระดับคัดแยก ER 5 ระดับ */
  var ER_LEVELS = [
    { lv: '1', chip: 'แดง', th: 'Resuscitation', color: '#DC2626' },
    { lv: '2', chip: 'ส้ม', th: 'Emergency', color: '#EA580C' },
    { lv: '3', chip: 'เหลือง', th: 'Urgency', color: '#EAB308' },
    { lv: '4', chip: 'เขียว', th: 'Semi-urgency', color: '#059669' },
    { lv: '5', chip: 'ขาว', th: 'Non-urgency', color: '#64748B' }
  ];

  /** รายการมาตรการ (ตรงกับแบบฟอร์มต้นทาง ณ วันที่ตรวจ 20 ธ.ค. 2569) */
  var MEASURE_CATALOG = [
    { key: 'SCREEN', title: 'คัดกรอง', full: 'ลดเวลารอคอยจุดคัดกรอง', items: [
      { id: 's1', label: 'One-stop คัดกรอง — รวมทำบัตร + วัด vital + ซักประวัติไว้จุดเดียว' },
      { id: 's2', label: 'เพิ่มช่องเฉพาะช่วงพีค — เกลี่ยเจ้าหน้าที่มาช่วยจุดคัดกรอง 08:00–10:00' },
      { id: 's3', label: 'Fast track — แยกช่องเร็วสำหรับผู้ป่วยรับยาต่อเนื่อง/ผลปกติ' },
      { id: 's4', label: 'จองคิวตามนัดเหลื่อมเวลา (slot) / load leveling กระจายนัดทั้งสัปดาห์' },
      { id: 's5', label: 'ลงทะเบียนล่วงหน้าผ่านแอป/LINE — มาถึงเข้าคิวได้เลย' },
      { id: 's6', label: 'ตู้ self check-in + วัดความดันอัตโนมัติ ส่งค่าเข้า HIS' },
      { id: 's7', label: 'มีคณะกรรมการด่านหน้าที่ดูแลเรื่องเวลารอคอย' }] },
    { key: 'DOCTOR', title: 'พบแพทย์', full: 'ลดเวลารอคอยพบแพทย์ตรวจ', items: [
      { id: 'd1', label: 'จอคิวแพทย์ real-time — เห็นภาระแต่ละห้อง เกลี่ยคิวได้ทันที' },
      { id: 'd2', label: 'แจ้งเตือนเมื่อถึงคิวผ่าน SMS/LINE — ไม่ต้องยืนรอหน้าห้องตรวจ' },
      { id: 'd3', label: 'Lab-first — เจาะเลือดก่อนพบแพทย์ (กลุ่ม NCD) ผลพร้อมตอนตรวจ' },
      { id: 'd4', label: 'POCT ตรวจผลเร็วที่จุดบริการ (DTX ฯลฯ) ไม่ต้องรอแล็บกลาง' },
      { id: 'd5', label: 'คลินิกนำโดยพยาบาล/เภสัช (NP-led) + standing order ลดภาระแพทย์' },
      { id: 'd6', label: 'เชื่อม LIS/RIS เข้าห้องตรวจ — ส่งผล Lab/X-ray อัตโนมัติ' }] },
    { key: 'PHARM', title: 'ห้องยา/หลังตรวจ', full: 'ลดเวลารอคอยรับยา (ห้องยา + หลังตรวจ)', items: [
      { id: 'p1', label: 'Pre-pack ยาโรคเรื้อรัง — จัดยากลุ่มเดิมล่วงหน้า' },
      { id: 'p2', label: 'ยืดรอบนัด/จ่ายยานานขึ้น — refill 3–6 เดือนสำหรับผู้ป่วยคุมได้' },
      { id: 'p3', label: 'รับยาใกล้บ้าน / ตู้รับยา (รพ.สต. · ร้านยาชุมชนอบอุ่น)' },
      { id: 'p7', label: 'ส่งยาไปรษณีย์' },
      { id: 'p4', label: 'ชำระเงินออนไลน์ / ตรวจสอบสิทธิอัตโนมัติ — ตัดจุดแวะการเงิน' },
      { id: 'p5', label: 'เทเลเมดิซีน + รับยาใกล้บ้าน — ลดจำนวนครั้งที่ต้องมา รพ.' },
      { id: 'p6', label: 'กระจายผู้ป่วยสู่ รพ.สต./PCU + เยี่ยมบ้าน อสม.' }] },
    { key: 'ER', title: 'ER', full: 'ลดเวลารอคอย ER', items: [
      { id: 'e1', label: 'พยาบาลคัดแยก (triage) ประจำตลอด 24 ชม.' },
      { id: 'e2', label: 'Fast track เคสไม่ฉุกเฉิน — แยกไปคลินิกนอกเวลา/OPD' },
      { id: 'e3', label: 'เพิ่มแพทย์เวร/เวรเสริมช่วงพีค' },
      { id: 'e4', label: 'จุดจ่ายยา-การเงินเบ็ดเสร็จใน ER — ไม่ต้องไปห้องยารวม' },
      { id: 'e5', label: 'ระบบปรึกษาแพทย์เฉพาะทางทางไกล (tele-consult)' },
      { id: 'e6', label: 'จอ/dashboard ติดตามเวลารอใน ER แบบ real-time' }] }
  ];

  /** สถานะมาตรการ 3 แบบ — แยก "ไม่ปรากฏในรายงาน" ออกจาก "รายงานแล้วแต่ไม่ได้เลือก" */
  var MEASURE_STATUS = {
    DONE: 'รายงานว่าดำเนินการ',
    NOT_SELECTED: 'ส่งรายงานหมวดนี้ แต่ไม่ได้เลือกข้อนี้',
    NOT_REPORTED: 'ไม่ปรากฏในรายงาน'
  };

  var TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  // ---------------------------------------------------------------- utilities
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function round1(v) { return isNum(v) ? Math.round(v * 10) / 10 : null; }
  function round2(v) { return isNum(v) ? Math.round(v * 100) / 100 : null; }
  function toNum(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/,/g, '').trim();
    if (s === '' || s === '-' || s === '—' || /^null$/i.test(s) || /^n\/?a$/i.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : NaN; // NaN = รูปแบบผิด (ตัวตรวจจะจับได้)
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** วันที่เวลาไทย (Asia/Bangkok, UTC+7 ไม่มี DST) ในรูป ISO พร้อม +07:00 */
  function toBangkokIso(date) {
    var d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return null;
    var t = new Date(d.getTime() + 7 * 3600 * 1000);
    return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()) + 'T' +
      pad2(t.getUTCHours()) + ':' + pad2(t.getUTCMinutes()) + ':' + pad2(t.getUTCSeconds()) + '+07:00';
  }
  /** "20 ธ.ค. 2569 15:42 น." */
  function formatThaiDateTime(iso, withTime) {
    if (!iso) return '–';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var t = new Date(d.getTime() + 7 * 3600 * 1000);
    var s = t.getUTCDate() + ' ' + TH_MONTHS[t.getUTCMonth()] + ' ' + (t.getUTCFullYear() + 543);
    if (withTime !== false) s += ' ' + pad2(t.getUTCHours()) + ':' + pad2(t.getUTCMinutes()) + ' น.';
    return s;
  }
  /** "2026-10" -> "ต.ค. 69" */
  function monthLabel(ym) {
    var p = String(ym).split('-');
    if (p.length < 2) return String(ym);
    return TH_MONTHS[Number(p[1]) - 1] + ' ' + String(Number(p[0]) + 543).slice(-2);
  }
  /** ปีงบประมาณไทยของเดือน (ต.ค.–ก.ย.) */
  function fiscalYearOfMonth(ym) {
    var p = String(ym).split('-');
    var y = Number(p[0]), m = Number(p[1]);
    return (m >= 10 ? y + 1 : y) + 543;
  }
  /** JSON ที่เรียงคีย์คงที่ ใช้คำนวณ hash */
  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    var keys = Object.keys(v).sort();
    return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stableStringify(v[k]); }).join(',') + '}';
  }
  /** cyrb53 hash (ไม่ใช่ crypto — ใช้ตรวจข้อมูลซ้ำเท่านั้น) */
  function hashString(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return ('0000000000000000' + n.toString(16)).slice(-14);
  }
  function hashPayload(obj) { return hashString(stableStringify(obj)); }

  // ---------------------------------------------------------------- aggregation (สูตรเดียวกับต้นทาง)
  /** ค่าเฉลี่ยถ่วงน้ำหนักด้วยจำนวนครั้งบริการ ปัดทศนิยม 1 ตำแหน่ง (ตรงกับฟังก์ชันของหน้าเว็บต้นทาง) */
  function weightedAvg(records, key, nKey) {
    var s = 0, t = 0;
    for (var i = 0; i < records.length; i++) {
      var v = records[i][key], c = records[i][nKey];
      if (v !== null && v !== undefined && isNum(Number(v)) && c) { s += Number(v) * c; t += c; }
    }
    return t ? { v: round1(s / t), n: t } : { v: null, n: 0 };
  }
  /** รวมค่าเฉลี่ยหลายกลุ่ม (เช่น walk-in + นัด) ถ่วงน้ำหนักด้วย n */
  function combineAvgs(list) {
    var s = 0, t = 0;
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a && a.v !== null && a.v !== undefined && a.n) { s += a.v * a.n; t += a.n; }
    }
    return t ? { v: round1(s / t), n: t } : { v: null, n: 0 };
  }
  function erLevelAvg(records, lv, field) {
    var s = 0, t = 0;
    for (var i = 0; i < records.length; i++) {
      var st = records[i].er_stats && records[i].er_stats[lv];
      if (st && st[field] !== null && st[field] !== undefined && st.n) { s += Number(st[field]) * st.n; t += st.n; }
    }
    return t ? { v: round1(s / t), n: t } : { v: null, n: 0 };
  }

  /** สรุปตัวชี้วัด OPD ทั้งหมดของกลุ่มระเบียน (records = แถวต่อ รพ. หรือแถวรายเดือน) */
  function aggregateOpd(records) {
    var out = {};
    BASE_AVG_KEYS.forEach(function (k) {
      var ind = findIndicator(k);
      out[k] = weightedAvg(records, k, ind.n);
    });
    out.visit_all = combineAvgs([out.visit_total_avg, out.visit_appt_total_avg]);
    var parts = SUM5_KEYS.map(function (k) { return out[k].v; });
    var complete = parts.every(function (v) { return v !== null; });
    out.sum5 = { v: complete ? round1(parts.reduce(function (a, b) { return a + b; }, 0)) : null, n: null, partial: !complete };
    return out;
  }
  function aggregateEr(records) {
    var levels = {};
    ER_LEVELS.forEach(function (L) {
      var w = erLevelAvg(records, L.lv, 'wait_avg'), l = erLevelAvg(records, L.lv, 'los_avg');
      var n = 0;
      records.forEach(function (r) { var st = r.er_stats && r.er_stats[L.lv]; if (st && st.n) n += st.n; });
      levels[L.lv] = { n: n, wait: w.v, wait_n: w.n, los: l.v, los_n: l.n };
    });
    var lv = ER_LEVELS.map(function (L) { return L.lv; });
    var total = {
      n: lv.reduce(function (a, k) { return a + levels[k].n; }, 0),
      wait: combineAvgs(lv.map(function (k) { return { v: levels[k].wait, n: levels[k].wait_n }; })).v,
      los: combineAvgs(lv.map(function (k) { return { v: levels[k].los, n: levels[k].los_n }; })).v
    };
    return { levels: levels, total: total };
  }

  function findIndicator(key) {
    for (var i = 0; i < OPD_INDICATORS.length; i++) if (OPD_INDICATORS[i].key === key) return OPD_INDICATORS[i];
    return null;
  }

  // ---------------------------------------------------------------- comparison formulas
  /** ส่วนต่าง = a − b (ปัด 1 ตำแหน่ง) คืน null เมื่อค่าใดค่าหนึ่งไม่มี */
  function diff(a, b) {
    if (!isNum(a) || !isNum(b)) return null;
    return round1(a - b);
  }
  /** ร้อยละเปลี่ยนแปลง = (ปีหลัก − ปีฐาน) / ปีฐาน × 100 ; ตัวหารเป็นศูนย์หรือไม่มีค่า -> null */
  function pctChange(cur, base) {
    if (!isNum(cur) || !isNum(base) || base === 0) return null;
    return round1((cur - base) / base * 100);
  }

  // ---------------------------------------------------------------- CSV
  /** แยก CSV (รองรับ BOM, เครื่องหมายคำพูด, ขึ้นบรรทัดในช่อง, CRLF) */
  function parseCsv(text) {
    var s = String(text || '');
    if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); if (row.length > 1 || row[0] !== '') rows.push(row); }
    return rows;
  }
  function csvEscape(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) { return rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\r\n'); }
  /** ตรวจว่าข้อความน่าจะเสียการเข้ารหัส (ไม่ใช่ UTF-8) */
  function looksMisencoded(text) { return /\uFFFD/.test(text) || /Ã.|à¸/.test(text); }

  var PERF_CSV_COLUMNS = ['hospital_code', 'hospital_name', 'province', 'fiscal_year',
    'visit_n', 'visit_total_avg', 'visit_appt_n', 'visit_appt_total_avg',
    'screen_n', 'screen_wait_avg', 'screen_serve_avg', 'doctor_n', 'doctor_wait_avg', 'doctor_exam_avg',
    'pharm_n', 'pharm_wait_avg', 'lab_n', 'lab_wait_avg', 'xray_n', 'xray_wait_avg',
    'er1_n', 'er1_wait_avg', 'er1_los_avg', 'er2_n', 'er2_wait_avg', 'er2_los_avg', 'er3_n', 'er3_wait_avg', 'er3_los_avg',
    'er4_n', 'er4_wait_avg', 'er4_los_avg', 'er5_n', 'er5_wait_avg', 'er5_los_avg',
    'op_days', 'total_visits', 'uploaded_at', 'months'];
  var PERF_CSV_REQUIRED = ['hospital_code', 'province', 'fiscal_year'];
  var MEAS_CSV_COLUMNS = ['hospital_code', 'hospital_name', 'province', 'station', 'checked_items', 'updated_at', 'evidence_files'];

  /** แปลงระเบียนผลงาน (รูปแบบ API) -> CSV */
  function perfToCsv(records) {
    var rows = [PERF_CSV_COLUMNS];
    records.forEach(function (r) {
      rows.push(PERF_CSV_COLUMNS.map(function (c) {
        var m = /^er(\d)_(n|wait_avg|los_avg)$/.exec(c);
        if (m) { var st = r.er_stats && r.er_stats[m[1]]; return st ? st[m[2]] : ''; }
        if (c === 'months') return Object.keys(r.monthly || {}).sort().join(';');
        return r[c];
      }));
    });
    return toCsv(rows);
  }
  /** แปลง CSV ผลงาน -> ระเบียนรูปแบบ API ; คืน {records, errors} */
  function parsePerfCsv(text) {
    var errors = [];
    if (looksMisencoded(text)) errors.push('ไฟล์อาจไม่ได้เข้ารหัส UTF-8 (พบอักขระเสีย) กรุณาบันทึกเป็น "CSV UTF-8"');
    var rows = parseCsv(text);
    if (!rows.length) return { records: [], errors: errors.concat(['ไฟล์ว่าง']) };
    var head = rows[0].map(function (h) { return String(h).trim(); });
    PERF_CSV_REQUIRED.forEach(function (c) { if (head.indexOf(c) < 0) errors.push('ไม่พบคอลัมน์ที่จำเป็น: ' + c); });
    if (errors.length) return { records: [], errors: errors };
    var records = [];
    for (var i = 1; i < rows.length; i++) {
      var o = {}, er = {};
      head.forEach(function (h, j) {
        var raw = rows[i][j] === undefined ? '' : String(rows[i][j]).trim();
        var m = /^er(\d)_(n|wait_avg|los_avg)$/.exec(h);
        if (m) { er[m[1]] = er[m[1]] || {}; er[m[1]][m[2]] = toNum(raw); return; }
        if (h === 'hospital_code' || h === 'hospital_name' || h === 'province' || h === 'uploaded_at') { o[h] = raw; return; }
        if (h === 'months') { o._months = raw ? raw.split(/[;|]/) : []; return; }
        if (PERF_CSV_COLUMNS.indexOf(h) >= 0) o[h] = toNum(raw);
      });
      if (Object.keys(er).length) o.er_stats = er;
      o._row = i + 1;
      records.push(o);
    }
    return { records: records, errors: errors };
  }
  function measuresToCsv(list) {
    var rows = [MEAS_CSV_COLUMNS];
    list.forEach(function (h) {
      Object.keys(h.stations || {}).forEach(function (st) {
        var s = h.stations[st];
        rows.push([h.code, h.name, h.province, st, (s.checked || []).join(';'), s.updated_at || '', (s.files || []).length]);
      });
      if (!Object.keys(h.stations || {}).length) rows.push([h.code, h.name, h.province, '', '', '', '']);
    });
    return toCsv(rows);
  }
  /** CSV มาตรการ -> รูปแบบ API ; แถวที่ station ว่าง = รพ.ไม่ได้ส่งรายงานมาตรการ */
  function parseMeasuresCsv(text) {
    var errors = [];
    if (looksMisencoded(text)) errors.push('ไฟล์อาจไม่ได้เข้ารหัส UTF-8 (พบอักขระเสีย) กรุณาบันทึกเป็น "CSV UTF-8"');
    var rows = parseCsv(text);
    if (!rows.length) return { list: [], errors: errors.concat(['ไฟล์ว่าง']) };
    var head = rows[0].map(function (h) { return String(h).trim(); });
    ['hospital_code', 'province', 'station', 'checked_items'].forEach(function (c) { if (head.indexOf(c) < 0) errors.push('ไม่พบคอลัมน์ที่จำเป็น: ' + c); });
    if (errors.length) return { list: [], errors: errors };
    var idx = {}; head.forEach(function (h, j) { idx[h] = j; });
    var map = {}, order = [];
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], code = String(r[idx.hospital_code] || '').trim();
      if (!map[code]) { map[code] = { code: code, name: idx.hospital_name !== undefined ? String(r[idx.hospital_name] || '').trim() : '', province: String(r[idx.province] || '').trim(), stations: {} }; order.push(code); }
      var st = String(r[idx.station] || '').trim().toUpperCase();
      if (!st) continue;
      if (map[code].stations[st]) errors.push('แถว ' + (i + 1) + ': หมวด ' + st + ' ของ ' + code + ' ซ้ำ');
      var items = String(r[idx.checked_items] || '').split(/[;,|\s]+/).filter(Boolean).map(function (x) { return x.trim().toLowerCase(); });
      var nf = idx.evidence_files !== undefined ? toNum(r[idx.evidence_files]) : 0;
      map[code].stations[st] = { checked: items, updated_at: idx.updated_at !== undefined ? String(r[idx.updated_at] || '') : '', files: new Array(isNum(nf) ? nf : 0).fill({}), other_text: '' };
    }
    return { list: order.map(function (c) { return map[c]; }), errors: errors };
  }

  // ---------------------------------------------------------------- validation
  var REQUIRED_PERF_FIELDS = ['hospital_code', 'fiscal_year', 'province'];

  /**
   * ตรวจข้อมูลผลงานก่อนบันทึก: ปี หน่วย จำนวน รหัสพื้นที่ โครงสร้าง ค่าว่าง ข้อมูลซ้ำ
   * opts: {policy, target, expectYears:[...], minHospitalsPerYear}
   * คืน {ok, errors:[], warnings:[], stats:{}}
   */
  function validatePerformance(records, opts) {
    opts = opts || {};
    var policy = merge(DEFAULT_POLICY, opts.policy);
    var target = merge(DEFAULT_TARGET, opts.target);
    var errors = [], warnings = [], seen = {}, perYear = {};
    if (!Array.isArray(records)) return { ok: false, errors: ['โครงสร้างข้อมูลผิด: ต้องเป็นรายการ (array)'], warnings: [], stats: {} };
    if (!records.length) return { ok: false, errors: ['ไม่มีข้อมูลผลงาน'], warnings: [], stats: {} };
    records.forEach(function (r, i) {
      var where = 'แถว ' + (r && r._row ? r._row : i + 1);
      if (!r || typeof r !== 'object') { errors.push(where + ': รูปแบบไม่ถูกต้อง'); return; }
      REQUIRED_PERF_FIELDS.forEach(function (f) {
        if (r[f] === undefined || r[f] === null || r[f] === '') errors.push(where + ': ไม่มีฟิลด์ ' + f);
      });
      var code = String(r.hospital_code || '');
      if (code && !/^\d{5}$/.test(code)) errors.push(where + ': รหัสหน่วยบริการ "' + code + '" ต้องเป็นตัวเลข 5 หลัก');
      var y = Number(r.fiscal_year);
      if (!(y >= policy.min_year && y <= policy.max_year) || Math.floor(y) !== y) errors.push(where + ': ปีงบประมาณ "' + r.fiscal_year + '" ไม่อยู่ในช่วง พ.ศ. ' + policy.min_year + '–' + policy.max_year);
      var key = code + '|' + y;
      if (seen[key]) errors.push(where + ': ข้อมูลซ้ำ รหัส ' + code + ' ปี ' + y + ' (ซ้ำกับ ' + seen[key] + ')');
      else seen[key] = where;
      perYear[y] = (perYear[y] || 0) + 1;
      N_KEYS.forEach(function (k) {
        var v = r[k];
        if (v === undefined || v === null) return;
        if (!isNum(v) || v < 0 || Math.floor(v) !== v) errors.push(where + ': ' + k + ' ต้องเป็นจำนวนเต็มไม่ติดลบ (ได้ "' + v + '")');
      });
      BASE_AVG_KEYS.forEach(function (k) {
        var v = r[k], nk = findIndicator(k).n, n = r[nk];
        if (v === undefined || v === null) { if (n > 0) warnings.push(where + ' (' + code + ' ปี ' + y + '): ' + k + ' ว่าง แต่ ' + nk + ' = ' + n); return; }
        if (!isNum(v)) { errors.push(where + ': ' + k + ' ไม่ใช่ตัวเลข ("' + v + '")'); return; }
        if (v < 0 || v > policy.max_minutes) errors.push(where + ': ' + k + ' = ' + v + ' นาที อยู่นอกช่วง 0–' + policy.max_minutes + ' (ตรวจหน่วย: ต้องเป็นนาที)');
        if (!n) warnings.push(where + ' (' + code + ' ปี ' + y + '): ' + k + ' มีค่าแต่ ' + nk + ' = 0/ว่าง (จะไม่ถูกนำไปเฉลี่ย)');
      });
      Object.keys(r.monthly || {}).forEach(function (m) {
        if (!/^\d{4}-\d{2}$/.test(m)) { errors.push(where + ': รูปแบบเดือน "' + m + '" ผิด (ต้องเป็น YYYY-MM)'); return; }
        if (fiscalYearOfMonth(m) !== y) warnings.push(where + ' (' + code + ' ปี ' + y + '): เดือน ' + m + ' ไม่อยู่ในปีงบประมาณ ' + y);
        if (opts.nowMonth && m > opts.nowMonth) warnings.push(where + ' (' + code + ' ปี ' + y + '): มีข้อมูลเดือน ' + m + ' ซึ่งยังมาไม่ถึง (ตรวจวันที่ในต้นทาง)');
      });
      if (r.er_stats !== undefined && r.er_stats !== null) {
        if (typeof r.er_stats !== 'object') errors.push(where + ': er_stats ผิดรูปแบบ');
        else Object.keys(r.er_stats).forEach(function (lv) {
          if (['1', '2', '3', '4', '5'].indexOf(lv) < 0) errors.push(where + ': ระดับคัดแยก ER "' + lv + '" ไม่รู้จัก (ต้องเป็น 1–5)');
          var st = r.er_stats[lv] || {};
          ['wait_avg', 'los_avg'].forEach(function (f) {
            var v = st[f];
            if (v !== null && v !== undefined && (!isNum(v) || v < 0 || v > policy.max_minutes)) errors.push(where + ': ER ระดับ ' + lv + ' ' + f + ' = ' + v + ' ผิดช่วง');
          });
          if (st.n !== null && st.n !== undefined && (!isNum(st.n) || st.n < 0)) errors.push(where + ': ER ระดับ ' + lv + ' n ผิด');
        });
      }
    });
    var years = Object.keys(perYear).map(Number).sort();
    var targetYears = records.filter(function (r) { return String(r.hospital_code) === target.hospital_code; }).map(function (r) { return Number(r.fiscal_year); });
    if (!targetYears.length) errors.push('ไม่พบข้อมูลของ ' + target.hospital_name + ' (รหัส ' + target.hospital_code + ')');
    (opts.expectYears || []).forEach(function (y) {
      if (targetYears.indexOf(Number(y)) < 0) warnings.push('ไม่พบข้อมูลปี ' + y + ' ของ ' + target.hospital_name);
    });
    if (opts.minHospitalsPerYear) years.forEach(function (y) {
      if (perYear[y] < opts.minHospitalsPerYear && targetYears.indexOf(y) >= 0) warnings.push('ปี ' + y + ' มีข้อมูลเพียง ' + perYear[y] + ' หน่วยบริการ (คาดหมายอย่างน้อย ' + opts.minHospitalsPerYear + ') ค่าเฉลี่ยเขตอาจไม่ครบ');
    });
    var provCount = records.filter(function (r) { return r.province === target.province; }).length;
    if (!provCount) errors.push('ไม่พบข้อมูลจังหวัด ' + target.province + ' (ตรวจชื่อจังหวัด)');
    return { ok: errors.length === 0, errors: errors, warnings: warnings, stats: { records: records.length, years: years, per_year: perYear, target_years: targetYears.sort() } };
  }

  function validateMeasures(list) {
    var errors = [], warnings = [], ids = {}, seen = {};
    MEASURE_CATALOG.forEach(function (g) { g.items.forEach(function (it) { ids[it.id] = g.key; }); });
    if (!Array.isArray(list)) return { ok: false, errors: ['โครงสร้างข้อมูลมาตรการผิด: ต้องเป็นรายการ'], warnings: [], stats: {} };
    if (!list.length) return { ok: false, errors: ['ไม่มีข้อมูลมาตรการ'], warnings: [], stats: {} };
    var reported = 0;
    list.forEach(function (h, i) {
      var where = 'รายการ ' + (i + 1) + ' (' + (h && h.code) + ')';
      if (!h || !/^\d{5}$/.test(String(h.code || ''))) { errors.push(where + ': รหัสหน่วยบริการผิด'); return; }
      if (seen[h.code]) errors.push(where + ': หน่วยบริการซ้ำ'); seen[h.code] = 1;
      if (!h.province) errors.push(where + ': ไม่มีจังหวัด');
      var st = h.stations || {};
      if (typeof st !== 'object' || Array.isArray(st)) { errors.push(where + ': stations ผิดรูปแบบ'); return; }
      if (Object.keys(st).length) reported++;
      Object.keys(st).forEach(function (k) {
        if (!findStation(k)) { errors.push(where + ': หมวดมาตรการ "' + k + '" ไม่รู้จัก'); return; }
        var checked = st[k].checked;
        if (!Array.isArray(checked)) { errors.push(where + ': ' + k + '.checked ต้องเป็นรายการ'); return; }
        checked.forEach(function (id) {
          if (!ids[id]) warnings.push(where + ': รหัสมาตรการ "' + id + '" ไม่อยู่ในแบบฟอร์มที่รู้จัก (แบบฟอร์มต้นทางอาจเปลี่ยน)');
          else if (ids[id] !== k) errors.push(where + ': มาตรการ ' + id + ' อยู่ผิดหมวด (' + k + ')');
        });
      });
    });
    return { ok: errors.length === 0, errors: errors, warnings: warnings, stats: { hospitals: list.length, reported: reported } };
  }
  function findStation(k) { for (var i = 0; i < MEASURE_CATALOG.length; i++) if (MEASURE_CATALOG[i].key === k) return MEASURE_CATALOG[i]; return null; }

  // ---------------------------------------------------------------- normalization (ข้อมูลมาตรฐาน)
  /**
   * แปลงเป็นแถวมาตรฐาน คีย์ = ปี|ระดับพื้นที่|รหัสพื้นที่|ตัวชี้วัด|กลุ่ม|ช่วงเวลา
   * ระดับ HOSP = รายหน่วยบริการ (เก็บใน Sheet ส่วนตัวเท่านั้น ไม่เผยแพร่)
   */
  var STD_HEADER = ['key', 'fiscal_year', 'area_level', 'area_code', 'area_name', 'province', 'indicator', 'group', 'period', 'value', 'n'];
  function normalizePerformance(records) {
    var rows = [];
    function push(r, ind, group, period, v, n) {
      var key = [r.fiscal_year, 'HOSP', r.hospital_code, ind, group, period].join('|');
      rows.push([key, r.fiscal_year, 'HOSP', r.hospital_code, r.hospital_name || '', r.province, ind, group, period, v === undefined ? null : v, n === undefined ? null : n]);
    }
    records.forEach(function (r) {
      BASE_AVG_KEYS.forEach(function (k) { push(r, k, 'ALL', 'ALL', r[k], r[findIndicator(k).n]); });
      ER_LEVELS.forEach(function (L) {
        var st = (r.er_stats || {})[L.lv] || {};
        push(r, 'er_wait_avg', 'ER' + L.lv, 'ALL', st.wait_avg, st.n);
        push(r, 'er_los_avg', 'ER' + L.lv, 'ALL', st.los_avg, st.n);
      });
      Object.keys(r.monthly || {}).sort().forEach(function (m) {
        var mo = r.monthly[m];
        BASE_AVG_KEYS.forEach(function (k) { push(r, k, 'ALL', m, mo[k], mo[findIndicator(k).n]); });
      });
    });
    return rows;
  }
  function findDuplicateKeys(rows) {
    var s = {}, d = [];
    rows.forEach(function (r) { if (s[r[0]]) d.push(r[0]); s[r[0]] = 1; });
    return d;
  }

  // ---------------------------------------------------------------- public summary builder
  function merge(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; if (b) for (k in b) if (b[k] !== undefined && b[k] !== null && b[k] !== '') o[k] = b[k]; return o; }

  function suppressOpd(agg, policy) {
    var out = {};
    Object.keys(agg).forEach(function (k) {
      var a = agg[k], o = { v: a.v, n: a.n };
      if (a.partial) o.partial = true;
      if (a.n !== null && a.n !== undefined && a.n > 0 && a.n < policy.suppress_below) { o.v = null; o.suppressed = true; }
      if (a.n !== null && a.n !== undefined && a.n > 0 && a.n < policy.low_n) o.low_n = true;
      out[k] = o;
    });
    // ผลรวม 5 จุดต้องคำนวณใหม่หากองค์ประกอบถูกซ่อน
    if (out.sum5 && SUM5_KEYS.some(function (k) { return out[k] && out[k].suppressed; })) { out.sum5.v = null; out.sum5.suppressed = true; }
    if (out.visit_all && (out.visit_total_avg.suppressed || out.visit_appt_total_avg.suppressed) && out.visit_all.n < policy.suppress_below) { out.visit_all.v = null; out.visit_all.suppressed = true; }
    return out;
  }
  function suppressEr(er, policy) {
    var levels = {};
    Object.keys(er.levels).forEach(function (lv) {
      var L = er.levels[lv], o = { n: L.n, wait: L.wait, los: L.los };
      if (L.n > 0 && L.n < policy.suppress_below) { o.wait = null; o.los = null; o.suppressed = true; }
      if (L.n > 0 && L.n < policy.low_n) o.low_n = true;
      levels[lv] = o;
    });
    var t = { n: er.total.n, wait: er.total.wait, los: er.total.los };
    if (t.n > 0 && t.n < policy.suppress_below) { t.wait = null; t.los = null; t.suppressed = true; }
    if (t.n > 0 && t.n < policy.low_n) t.low_n = true;
    return { levels: levels, total: t };
  }

  function rowStatsSummary(rs) {
    if (!rs) return null;
    var out = {};
    Object.keys(rs).forEach(function (k) {
      var s = rs[k] || {};
      var excl = (s.missing || 0) + (s.overcap || 0) + (s.disorder || 0) + (s.outscope || 0);
      out[k] = { total: s.total || 0, missing: s.missing || 0, overcap: s.overcap || 0, disorder: s.disorder || 0, outscope: s.outscope || 0,
        excluded_pct: s.total ? round1(Math.min(excl, s.total) / s.total * 100) : null };
    });
    return out;
  }

  function aggregateMeasures(list, filterFn) {
    var hs = list.filter(filterFn);
    var res = { hospitals_total: hs.length, hospitals_reported_any: 0, stations: {} };
    MEASURE_CATALOG.forEach(function (g) {
      var reported = 0, files = 0, items = {};
      g.items.forEach(function (it) { items[it.id] = 0; });
      hs.forEach(function (h) {
        var st = (h.stations || {})[g.key];
        if (!st) return;
        reported++;
        files += (st.files || []).length;
        (st.checked || []).forEach(function (id) { if (items[id] !== undefined) items[id]++; });
      });
      res.stations[g.key] = { reported: reported, evidence_files: files, items: items };
    });
    res.hospitals_reported_any = hs.filter(function (h) { return Object.keys(h.stations || {}).length > 0; }).length;
    return res;
  }
  function hospitalMeasureStatus(h) {
    var out = {};
    MEASURE_CATALOG.forEach(function (g) {
      var st = h && h.stations ? h.stations[g.key] : null;
      var items = {};
      g.items.forEach(function (it) {
        items[it.id] = !st ? 'NOT_REPORTED' : ((st.checked || []).indexOf(it.id) >= 0 ? 'DONE' : 'NOT_SELECTED');
      });
      out[g.key] = { reported: !!st, updated_at: st ? st.updated_at || null : null, evidence_files: st ? (st.files || []).length : 0, items: items };
    });
    return out;
  }

  /**
   * สร้าง JSON สาธารณะ (เฉพาะข้อมูลรวมที่อนุมัติ: แม่สะเรียง / จังหวัด / เขต)
   * ไม่มีค่ารายหน่วยบริการอื่น ไม่มีข้อมูลรายบุคคล
   * meta: {system_version, batch_id, source:{...}, published_at, is_sample, generated_at}
   */
  function buildPublicSummary(perf, measures, meta, opts) {
    opts = opts || {};
    meta = meta || {};
    var policy = merge(DEFAULT_POLICY, opts.policy);
    var target = merge(DEFAULT_TARGET, opts.target);
    var years = uniq(perf.map(function (r) { return Number(r.fiscal_year); })).sort(function (a, b) { return b - a; });
    var tYears = perf.filter(function (r) { return String(r.hospital_code) === target.hospital_code; }).map(function (r) { return Number(r.fiscal_year); });
    years = years.filter(function (y) { return tYears.indexOf(y) >= 0; });
    var data = {};
    years.forEach(function (y) {
      var all = perf.filter(function (r) { return Number(r.fiscal_year) === y; });
      var prov = all.filter(function (r) { return r.province === target.province; });
      var hosp = all.filter(function (r) { return String(r.hospital_code) === target.hospital_code; });
      var h0 = hosp[0] || {};
      var months = uniq([].concat.apply([], all.map(function (r) { return Object.keys(r.monthly || {}).concat(r._months || []); }))).sort();
      var hMonths = Object.keys(h0.monthly || {}).concat(h0._months || []).sort();
      var periods = { ALL: {
        hosp: suppressOpd(aggregateOpd(hosp), policy),
        prov: suppressOpd(aggregateOpd(prov), policy),
        region: suppressOpd(aggregateOpd(all), policy)
      } };
      months.forEach(function (m) {
        function mrec(list) { return list.filter(function (r) { return r.monthly && r.monthly[m]; }).map(function (r) { return r.monthly[m]; }); }
        periods[m] = {
          hosp: suppressOpd(aggregateOpd(mrec(hosp)), policy),
          prov: suppressOpd(aggregateOpd(mrec(prov)), policy),
          region: suppressOpd(aggregateOpd(mrec(all)), policy)
        };
      });
      data[String(y)] = {
        coverage: {
          months: months,
          hosp_months: uniq(hMonths),
          hosp_op_days: isNum(h0.op_days) ? h0.op_days : null,
          hosp_total_visits: isNum(h0.total_visits) ? h0.total_visits : null,
          hosp_uploaded_at: h0.uploaded_at || null,
          hospitals_prov: prov.length,
          hospitals_region: all.length,
          is_partial_year: uniq(hMonths).length < 12,
          hosp_visit_time_n: (aggregateOpd(hosp).visit_all || {}).n || 0,
          rules_version: h0.rules_version || null
        },
        periods: periods,
        er: {
          hosp: suppressEr(aggregateEr(hosp), policy),
          prov: suppressEr(aggregateEr(prov), policy),
          region: suppressEr(aggregateEr(all), policy)
        },
        quality: { hosp_row_stats: rowStatsSummary(h0.row_stats) }
      };
    });
    var mlist = measures || [];
    var mh = mlist.filter(function (h) { return String(h.code) === target.hospital_code; })[0] || null;
    var measuresOut = mlist.length ? {
      hosp: hospitalMeasureStatus(mh),
      hosp_found: !!mh,
      prov: aggregateMeasures(mlist, function (h) { return h.province === target.province; }),
      region: aggregateMeasures(mlist, function () { return true; }),
      updated_max: mlist.reduce(function (a, h) { Object.keys(h.stations || {}).forEach(function (k) { var u = h.stations[k].updated_at || ''; if (u > a) a = u; }); return a; }, '') || null
    } : null;
    var src = meta.source || {};
    return {
      schema_version: 1,
      system_version: meta.system_version || CORE_VERSION,
      core_version: CORE_VERSION,
      is_sample: !!meta.is_sample,
      batch_id: meta.batch_id || null,
      generated_at: meta.generated_at || toBangkokIso(new Date()),
      published_at: meta.published_at || null,
      timezone: 'Asia/Bangkok',
      developer: 'พัฒนาโดย กลุ่มงานประกันสุขภาพและยุทธศาสตร์ โรงพยาบาลแม่สะเรียง',
      target: target,
      policy: { suppress_below: policy.suppress_below, low_n: policy.low_n },
      source: {
        name: src.name || 'ศูนย์ข้อมูลเขตสุขภาพที่ 1 (R1 Data Center) / MOPH Digital Trust Platform',
        pages: src.pages || ['https://r1dc.sansaihospital.go.th/?tab=waiting-time-region', 'https://r1dc.sansaihospital.go.th/?tab=waiting-time-measures'],
        api: src.api || ['https://trust.sansaihospital.go.th/api/public/opd-wait/summary', 'https://trust.sansaihospital.go.th/api/public/opd-wait/measures'],
        method: src.method || 'api',
        perf_fetched_at: src.perf_fetched_at || null,
        measures_fetched_at: src.measures_fetched_at || null,
        perf_source_updated_max: perf.reduce(function (a, r) { return (r.uploaded_at || '') > a ? r.uploaded_at : a; }, '') || null,
        note: src.note || ''
      },
      years: years,
      indicators: OPD_INDICATORS.map(function (i) { return { key: i.key, label: i.label, full: i.full, kind: i.kind, group: i.group }; }),
      er_levels: ER_LEVELS,
      measure_catalog: MEASURE_CATALOG,
      data: data,
      measures: measuresOut
    };
  }
  function uniq(a) { var s = {}, o = []; a.forEach(function (x) { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }

  /** ตรวจ JSON สาธารณะก่อนเผยแพร่ (กันไฟล์เสีย/ไม่ครบ) */
  function validatePublicSummary(pub) {
    var errors = [];
    if (!pub || typeof pub !== 'object') return { ok: false, errors: ['ไม่ใช่ JSON object'] };
    if (pub.schema_version !== 1) errors.push('schema_version ไม่ถูกต้อง');
    if (!Array.isArray(pub.years) || !pub.years.length) errors.push('ไม่มีปีงบประมาณ');
    (pub.years || []).forEach(function (y) {
      var d = pub.data && pub.data[String(y)];
      if (!d || !d.periods || !d.periods.ALL) { errors.push('ปี ' + y + ': ไม่มีข้อมูล OPD'); return; }
      ['hosp', 'prov', 'region'].forEach(function (a) { if (!d.periods.ALL[a]) errors.push('ปี ' + y + ': ไม่มีระดับ ' + a); });
      if (!d.er || !d.er.hosp || Object.keys(d.er.hosp.levels || {}).length !== 5) errors.push('ปี ' + y + ': ER ไม่ครบ 5 ระดับ');
    });
    var s = JSON.stringify(pub);
    if (/"hospital_id"|"uploaded_by"|"row_stats"\s*:\s*\{"ER"/.test(s)) errors.push('พบฟิลด์ภายในที่ไม่ควรเผยแพร่');
    return { ok: !errors.length, errors: errors };
  }

  // ---------------------------------------------------------------- analysis rules (คำวิเคราะห์จากกฎที่ตรวจสอบได้)
  function fmt1(v) { return isNum(v) ? (Math.round(v * 10) / 10).toFixed(1) : '–'; }
  function signed(v) { return isNum(v) ? (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1) : '–'; }
  function usable(a, policy) { return a && isNum(a.v) && !a.suppressed && !(a.n !== null && a.n !== undefined && a.n < (policy ? policy.low_n : 30)); }

  /** ตัวชี้วัดที่ใช้ตีความเร็ว/ช้า (ไม่รวมเวลาให้บริการ: เวลาตรวจสั้นกว่าไม่ได้แปลว่าดีกว่า) */
  function interpretableKeys() { return OPD_INDICATORS.filter(function (i) { return i.kind === 'wait' || i.kind === 'total'; }).map(function (i) { return i.key; }); }

  /** ตารางเทียบพื้นที่ ปีเดียว: ส่วนต่าง = แม่สะเรียง − จังหวัด/เขต */
  function areaComparison(pub, year, period) {
    var d = pub.data[String(year)];
    if (!d) return [];
    var p = d.periods[period || 'ALL'];
    if (!p) return [];
    return OPD_INDICATORS.map(function (ind) {
      var h = p.hosp[ind.key] || {}, pr = p.prov[ind.key] || {}, rg = p.region[ind.key] || {};
      return { key: ind.key, label: ind.label, kind: ind.kind, group: ind.group, hosp: h, prov: pr, region: rg,
        diff_prov: diff(h.v, pr.v), diff_region: diff(h.v, rg.v) };
    });
  }
  /** ตารางเทียบปี เฉพาะแม่สะเรียง: ส่วนต่าง = ปีหลัก − ปีเปรียบเทียบ ; ร้อยละใช้ปีเปรียบเทียบเป็นตัวหาร */
  function yearComparison(pub, yCur, yBase, period, area) {
    area = area || 'hosp';
    var dc = pub.data[String(yCur)], db = pub.data[String(yBase)];
    var pc = dc && dc.periods[period || 'ALL'];
    var basePeriod = period && period !== 'ALL' ? shiftMonth(period, -12) : 'ALL';
    var pb = db && db.periods[basePeriod];
    if (pb && basePeriod !== 'ALL' && area === 'hosp' && db.coverage.hosp_months.indexOf(basePeriod) < 0) pb = null;
    return OPD_INDICATORS.map(function (ind) {
      var c = pc ? pc[area][ind.key] || {} : {}, b = pb ? pb[area][ind.key] || {} : {};
      return { key: ind.key, label: ind.label, kind: ind.kind, group: ind.group, cur: c, base: b, diff: diff(c.v, b.v), pct: pctChange(c.v, b.v), base_period: basePeriod, base_available: !!pb };
    });
  }
  function shiftMonth(ym, delta) {
    var p = String(ym).split('-'), y = Number(p[0]), m = Number(p[1]) - 1 + delta;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad2(m + 1);
  }
  function erComparison(pub, yCur, yBase) {
    var dc = pub.data[String(yCur)], db = pub.data[String(yBase)];
    return ER_LEVELS.map(function (L) {
      var h = dc ? dc.er.hosp.levels[L.lv] : null, pr = dc ? dc.er.prov.levels[L.lv] : null, rg = dc ? dc.er.region.levels[L.lv] : null;
      var hb = db ? db.er.hosp.levels[L.lv] : null;
      return { lv: L.lv, chip: L.chip, th: L.th, color: L.color, hosp: h, prov: pr, region: rg, hosp_base: hb,
        diff_wait_prov: h && pr ? diff(h.wait, pr.wait) : null, diff_los_prov: h && pr ? diff(h.los, pr.los) : null,
        diff_wait_region: h && rg ? diff(h.wait, rg.wait) : null, diff_los_region: h && rg ? diff(h.los, rg.los) : null,
        diff_los_year: h && hb ? diff(h.los, hb.los) : null, diff_wait_year: h && hb ? diff(h.wait, hb.wait) : null };
    });
  }

  /** คำวิเคราะห์เทียบพื้นที่ (คืนรายการ {t, x, tone}) */
  function analyzeArea(pub, year, period) {
    var policy = pub.policy, rows = areaComparison(pub, year, period), out = [];
    var keys = interpretableKeys();
    var lbl = { prov: pub.target.province_label, region: pub.target.region_label };
    ['prov', 'region'].forEach(function (a) {
      var cand = rows.filter(function (r) { return keys.indexOf(r.key) >= 0 && usable(r.hosp, policy) && usable(r[a], policy) && r.key !== 'visit_all'; });
      if (!cand.length) { out.push({ t: 'เทียบ ' + lbl[a], x: 'ข้อมูลไม่พอสำหรับเปรียบเทียบ (n น้อยกว่า ' + policy.low_n + ' หรือไม่มีข้อมูล)', tone: 'warn' }); return; }
      var dk = a === 'prov' ? 'diff_prov' : 'diff_region';
      var worst = cand.slice().sort(function (x, y) { return y[dk] - x[dk]; })[0];
      var best = cand.slice().sort(function (x, y) { return x[dk] - y[dk]; })[0];
      if (worst[dk] > 0) out.push({ t: 'ช่องว่างเวลารอสูงสุดเทียบ ' + lbl[a] + ':', x: worst.label + ' แม่สะเรียง ' + fmt1(worst.hosp.v) + ' นาที เทียบ ' + fmt1(worst[a].v) + ' นาที (ส่วนต่าง ' + signed(worst[dk]) + ' นาที)', tone: 'bad', key: worst.key, area: a });
      if (best[dk] < 0) out.push({ t: 'เร็วกว่า ' + lbl[a] + ' มากที่สุด:', x: best.label + ' แม่สะเรียง ' + fmt1(best.hosp.v) + ' นาที เทียบ ' + fmt1(best[a].v) + ' นาที (ส่วนต่าง ' + signed(best[dk]) + ' นาที)', tone: 'good', key: best.key, area: a });
      var slower = cand.filter(function (r) { return r[dk] > 0; }).length;
      out.push({ t: 'สรุปเทียบ ' + lbl[a] + ':', x: 'ช้ากว่า ' + slower + ' จาก ' + cand.length + ' ตัวชี้วัดเวลารอ/เวลารวมที่เปรียบเทียบได้', tone: 'info' });
    });
    var all = rows.filter(function (r) { return r.key === 'visit_all'; })[0];
    if (all && usable(all.hosp, policy)) out.unshift({ t: 'OPD รวมต่อครั้ง:', x: 'แม่สะเรียง ' + fmt1(all.hosp.v) + ' นาที (' + lbl.prov + ' ' + fmt1(all.prov.v) + ', ' + lbl.region + ' ' + fmt1(all.region.v) + ' นาที)', tone: 'info' });
    out.push({ t: 'หมายเหตุ:', x: 'เวลาคัดกรองและเวลาแพทย์ตรวจเป็นเวลาให้บริการ ไม่นำมาตีความว่าสั้นกว่าดีกว่า', tone: 'info' });
    return out;
  }
  /** คำวิเคราะห์เทียบปี */
  function analyzeYear(pub, yCur, yBase, period) {
    var policy = pub.policy, rows = yearComparison(pub, yCur, yBase, period), out = [];
    if (rows.length && !rows[0].base_available) return [{ t: 'ไม่มีข้อมูลเปรียบเทียบ:', x: 'ไม่มีข้อมูลปี ' + yBase + ' ในช่วงเดือนเดียวกัน', tone: 'warn' }];
    var keys = interpretableKeys();
    var cand = rows.filter(function (r) { return keys.indexOf(r.key) >= 0 && usable(r.cur, policy) && usable(r.base, policy); });
    if (!cand.length) return [{ t: 'ข้อมูลไม่พอ:', x: 'ไม่มีตัวชี้วัดที่มีข้อมูลเพียงพอทั้งสองปี', tone: 'warn' }];
    var dec = cand.slice().sort(function (a, b) { return a.diff - b.diff; })[0];
    var inc = cand.slice().sort(function (a, b) { return b.diff - a.diff; })[0];
    if (dec.diff < 0) out.push({ t: 'ลดลงมากที่สุด:', x: dec.label + ' จาก ' + fmt1(dec.base.v) + ' เป็น ' + fmt1(dec.cur.v) + ' นาที (' + signed(dec.diff) + ' นาที' + (isNum(dec.pct) ? ', ' + signed(dec.pct) + '%' : '') + ')', tone: 'good', key: dec.key });
    if (inc.diff > 0) out.push({ t: 'ช้าลงจากปีก่อนมากที่สุด:', x: inc.label + ' จาก ' + fmt1(inc.base.v) + ' เป็น ' + fmt1(inc.cur.v) + ' นาที (' + signed(inc.diff) + ' นาที' + (isNum(inc.pct) ? ', ' + signed(inc.pct) + '%' : '') + ')', tone: 'bad', key: inc.key });
    var slower = cand.filter(function (r) { return r.diff > 0; }), faster = cand.filter(function (r) { return r.diff < 0; });
    out.push({ t: 'ภาพรวม:', x: 'ลดลง ' + faster.length + ' ตัวชี้วัด, เพิ่มขึ้น ' + slower.length + ' ตัวชี้วัด, เท่าเดิม ' + (cand.length - faster.length - slower.length) + ' ตัวชี้วัด', tone: 'info' });
    var cc = pub.data[String(yCur)].coverage, bc = pub.data[String(yBase)] && pub.data[String(yBase)].coverage;
    if (cc && bc && (cc.hosp_months.length < 12 || bc.hosp_months.length < 12)) out.push({ t: 'ข้อควรระวัง:', x: 'ข้อมูลแม่สะเรียงปี ' + yCur + ' มี ' + cc.hosp_months.length + ' เดือน (' + monthsText(cc.hosp_months) + ') และปี ' + yBase + ' มี ' + bc.hosp_months.length + ' เดือน (' + monthsText(bc.hosp_months) + ') เป็นข้อมูลระหว่างปี ไม่ใช่ข้อมูลเต็มปี ช่วงเดือนต่างกันอาจมีผลจากฤดูกาล', tone: 'warn' });
    return out;
  }
  function monthsText(ms) { if (!ms || !ms.length) return 'ไม่ระบุ'; return ms.length === 1 ? monthLabel(ms[0]) : monthLabel(ms[0]) + '–' + monthLabel(ms[ms.length - 1]); }

  function analyzeEr(pub, yCur, yBase) {
    var policy = pub.policy, rows = erComparison(pub, yCur, yBase), out = [];
    var d = pub.data[String(yCur)];
    if (!d) return out;
    var t = d.er.hosp.total;
    out.push({ t: 'จำนวนเคส ER ที่ผ่านเกณฑ์:', x: 'แม่สะเรียง ' + (t.n || 0).toLocaleString() + ' ราย' + (t.los !== null && t.los !== undefined ? ' LOS รวมเฉลี่ย ' + fmt1(t.los) + ' นาที' : ''), tone: 'info' });
    var ok = rows.filter(function (r) { return r.hosp && r.hosp.n >= policy.low_n && !r.hosp.suppressed; });
    var small = rows.filter(function (r) { return r.hosp && r.hosp.n > 0 && r.hosp.n < policy.low_n; });
    var none = rows.filter(function (r) { return !r.hosp || !r.hosp.n; });
    if (small.length) out.push({ t: 'กลุ่มตัวอย่างน้อย:', x: 'ระดับ ' + small.map(function (r) { return r.chip + ' (n=' + r.hosp.n + ')'; }).join(', ') + ' มี n น้อยกว่า ' + policy.low_n + ' งดจัดอันดับและงดสรุปเชิงเปรียบเทียบ' + (small.some(function (r) { return r.hosp.suppressed; }) ? ' ระดับที่ n < ' + policy.suppress_below + ' ซ่อนค่าเฉลี่ย' : ''), tone: 'warn' });
    if (none.length) out.push({ t: 'ไม่มีข้อมูล:', x: 'ระดับ ' + none.map(function (r) { return r.chip; }).join(', ') + ' ไม่มีเคสในข้อมูลที่ผ่านเกณฑ์ (ไม่ใช่ค่า 0 นาที)', tone: 'info' });
    if (ok.length >= 2) {
      var worst = ok.filter(function (r) { return isNum(r.diff_los_region); }).sort(function (a, b) { return b.diff_los_region - a.diff_los_region; })[0];
      if (worst) out.push({ t: 'LOS ต่างจากเขตมากที่สุด:', x: 'ระดับ' + worst.chip + ' ' + fmt1(worst.hosp.los) + ' นาที เทียบเขต ' + fmt1(worst.region.los) + ' นาที (' + signed(worst.diff_los_region) + ')', tone: worst.diff_los_region > 0 ? 'bad' : 'good' });
    } else out.push({ t: 'การจัดอันดับ:', x: 'งดจัดอันดับระดับคัดแยก เนื่องจากมีระดับที่ข้อมูลเพียงพอ (n ≥ ' + policy.low_n + ') ไม่ถึง 2 ระดับ', tone: 'warn' });
    var rs = d.quality && d.quality.hosp_row_stats && d.quality.hosp_row_stats.ER;
    if (rs && rs.total) out.push({ t: 'คุณภาพข้อมูล ER:', x: 'ต้นทางรับแถว ER ' + rs.total.toLocaleString() + ' แถว ถูกคัดออก ' + fmt1(rs.excluded_pct) + '% (ลำดับเวลาไม่ถูกต้อง ' + rs.disorder + ', ขาดเวลา ' + rs.missing + ', เกินเพดาน ' + rs.overcap + ', นอกขอบเขต ' + rs.outscope + ')', tone: rs.excluded_pct > 50 ? 'bad' : 'info' });
    return out;
  }

  function measureRows(pub) {
    var m = pub.measures;
    if (!m) return [];
    var rows = [];
    MEASURE_CATALOG.forEach(function (g) {
      g.items.forEach(function (it) {
        var hs = m.hosp[g.key];
        var p = m.prov.stations[g.key], r = m.region.stations[g.key];
        rows.push({ station: g.key, station_title: g.title, id: it.id, label: it.label,
          hosp_status: hs.items[it.id], hosp_status_label: MEASURE_STATUS[hs.items[it.id]],
          prov_count: p.items[it.id], prov_den_all: m.prov.hospitals_total, prov_den_reported: p.reported,
          prov_pct_all: m.prov.hospitals_total ? round1(p.items[it.id] / m.prov.hospitals_total * 100) : null,
          prov_pct_reported: p.reported ? round1(p.items[it.id] / p.reported * 100) : null,
          region_count: r.items[it.id], region_den_all: m.region.hospitals_total, region_den_reported: r.reported,
          region_pct_all: m.region.hospitals_total ? round1(r.items[it.id] / m.region.hospitals_total * 100) : null,
          region_pct_reported: r.reported ? round1(r.items[it.id] / r.reported * 100) : null });
      });
    });
    return rows;
  }
  /**
   * ตารางสรุปมาตรการรายหมวด (แบบตารางนำเสนอ)
   * ตัวหาร = รพ.ที่ส่งรายงานมาตรการ (หมวดใดก็ได้) จังหวัดรวมแม่สะเรียง · รพ.ที่ไม่ได้ส่งหมวดนั้นนับเป็น "ไม่ได้ทำ"
   * รวมหมวด = ผลรวมข้อที่ทำ ÷ (รพ.ที่ส่งรายงาน × จำนวนข้อ)
   * star = แม่สะเรียงยังไม่ทำ แต่ รพ.ในจังหวัดที่ส่งรายงานทำแล้ว ≥ starPct% (ข้อที่ทำได้ในบริบทจังหวัดเดียวกัน)
   */
  function measureSummary(pub, starPct) {
    var m = pub && pub.measures;
    if (!m) return null;
    starPct = starPct == null ? 50 : starPct;
    var all = measureRows(pub);
    var maxRep = function (a) { return MEASURE_CATALOG.reduce(function (x, g) { return Math.max(x, a.stations[g.key] ? a.stations[g.key].reported : 0); }, 0); };
    var PD = m.prov.hospitals_reported_any != null ? m.prov.hospitals_reported_any : maxRep(m.prov);
    var RD = m.region.hospitals_reported_any != null ? m.region.hospitals_reported_any : maxRep(m.region);
    var pct = function (n, d) { return d ? round1(n / d * 100) : null; };
    var tot = { items: 0, hosp_done: 0, prov_num: 0, prov_den: 0, region_num: 0, region_den: 0 };
    var groups = MEASURE_CATALOG.map(function (g) {
      var rows = all.filter(function (r) { return r.station === g.key; }).map(function (r) {
        return { id: r.id, label: String(r.label).split(' — ')[0], label_full: r.label, status: r.hosp_status,
          star: r.hosp_status !== 'DONE' && PD > 0 && r.prov_count / PD * 100 >= starPct,
          prov_n: r.prov_count, prov_d: PD, prov_pct: pct(r.prov_count, PD),
          region_n: r.region_count, region_d: RD, region_pct: pct(r.region_count, RD),
          prov_station_reported: r.prov_den_reported, region_station_reported: r.region_den_reported };
      });
      rows.sort(function (a, b) {
        var da = a.status === 'DONE' ? 1 : 0, db = b.status === 'DONE' ? 1 : 0;
        if (da !== db) return db - da;
        return (b.prov_pct || 0) - (a.prov_pct || 0) || (b.region_pct || 0) - (a.region_pct || 0);
      });
      var n = rows.length, done = rows.filter(function (r) { return r.status === 'DONE'; }).length;
      var pn = rows.reduce(function (a, r) { return a + (r.prov_n || 0); }, 0), pd = (rows[0] ? rows[0].prov_d : 0) * n;
      var rn = rows.reduce(function (a, r) { return a + (r.region_n || 0); }, 0), rd = (rows[0] ? rows[0].region_d : 0) * n;
      var reported = !!(m.hosp[g.key] && m.hosp[g.key].reported);
      tot.items += n; tot.hosp_done += done; tot.prov_num += pn; tot.prov_den += pd; tot.region_num += rn; tot.region_den += rd;
      return { key: g.key, title: g.title, full: g.full, rows: rows, items: n, hosp_reported: reported,
        hosp_done: done, hosp_pct: n ? round1(done / n * 100) : null,
        prov_hospitals: rows[0] ? rows[0].prov_d : 0, region_hospitals: rows[0] ? rows[0].region_d : 0,
        prov_pct: pd ? round1(pn / pd * 100) : null, region_pct: rd ? round1(rn / rd * 100) : null };
    });
    return { groups: groups, star_pct: starPct, updated_max: m.updated_max || null,
      total: { items: tot.items, hosp_done: tot.hosp_done, hosp_pct: tot.items ? round1(tot.hosp_done / tot.items * 100) : null,
        prov_pct: tot.prov_den ? round1(tot.prov_num / tot.prov_den * 100) : null,
        region_pct: tot.region_den ? round1(tot.region_num / tot.region_den * 100) : null } };
  }
  function analyzeMeasures(pub) {
    var m = pub.measures;
    if (!m) return [{ t: 'ไม่มีข้อมูลมาตรการ', x: '', tone: 'warn' }];
    var rows = measureRows(pub), out = [];
    var done = rows.filter(function (r) { return r.hosp_status === 'DONE'; });
    var nr = rows.filter(function (r) { return r.hosp_status === 'NOT_REPORTED'; });
    out.push({ t: 'แม่สะเรียงรายงานว่าดำเนินการ:', x: done.length + ' จาก ' + rows.length + ' มาตรการ (' + MEASURE_CATALOG.map(function (g) { return g.title + ' ' + done.filter(function (r) { return r.station === g.key; }).length + '/' + g.items.length; }).join(', ') + ')', tone: 'info' });
    if (nr.length) out.push({ t: 'ไม่ปรากฏในรายงาน:', x: nr.length + ' มาตรการ (หมวดที่ไม่ได้ส่งรายงาน) — ไม่ได้หมายความว่าไม่ดำเนินการ', tone: 'warn' });
    var common = rows.filter(function (r) { return r.hosp_status !== 'DONE' && r.region_pct_reported !== null; }).sort(function (a, b) { return b.region_pct_reported - a.region_pct_reported; })[0];
    if (common) out.push({ t: 'มาตรการที่ รพ.ในเขตรายงานทำมากที่สุดแต่แม่สะเรียงไม่ได้เลือก:', x: common.label + ' (' + common.region_count + '/' + common.region_den_reported + ' รพ.ที่ส่งรายงานหมวดนี้ = ' + fmt1(common.region_pct_reported) + '%)', tone: 'info' });
    var ev = MEASURE_CATALOG.reduce(function (a, g) { return a + (m.hosp[g.key].evidence_files || 0); }, 0);
    out.push({ t: 'หลักฐานประกอบ:', x: ev ? 'มีไฟล์หลักฐานแนบ ' + ev + ' ไฟล์' : 'ยังไม่มีไฟล์หลักฐานแนบในต้นทาง จึงงดเชื่อมโยงมาตรการกับผลลัพธ์เวลารอคอย', tone: ev ? 'info' : 'warn' });
    return out;
  }

  /** สรุปผู้บริหาร: จุดเด่น / จุดที่ต้องเร่งปรับปรุง (ตามข้อมูล) */
  function executiveHighlights(pub, yCur, yBase, period) {
    var area = analyzeArea(pub, yCur, period), yr = analyzeYear(pub, yCur, yBase, period);
    var strengths = area.concat(yr).filter(function (i) { return i.tone === 'good'; });
    var concerns = area.concat(yr).filter(function (i) { return i.tone === 'bad'; });
    return { strengths: strengths, concerns: concerns };
  }

  /** สถานะความครบถ้วนของข้อมูล */
  function completeness(pub, year) {
    var d = pub.data[String(year)];
    if (!d) return { status: 'none', items: [] };
    var p = d.periods.ALL.hosp, items = [];
    OPD_INDICATORS.forEach(function (ind) {
      if (ind.kind === 'sum' || ind.key === 'visit_all') return;
      var a = p[ind.key] || {};
      var st = !a.n ? 'none' : a.suppressed ? 'suppressed' : a.low_n ? 'low' : 'ok';
      items.push({ key: ind.key, label: ind.label, n: a.n, status: st });
    });
    var okc = items.filter(function (i) { return i.status === 'ok'; }).length;
    return { status: okc === items.length ? 'complete' : okc ? 'partial' : 'none', ok: okc, total: items.length, items: items,
      months: d.coverage.hosp_months.length, is_partial_year: d.coverage.is_partial_year };
  }

  return {
    CORE_VERSION: CORE_VERSION, DEFAULT_TARGET: DEFAULT_TARGET, DEFAULT_POLICY: DEFAULT_POLICY,
    OPD_INDICATORS: OPD_INDICATORS, SUM5_KEYS: SUM5_KEYS, BASE_AVG_KEYS: BASE_AVG_KEYS, N_KEYS: N_KEYS,
    ER_LEVELS: ER_LEVELS, MEASURE_CATALOG: MEASURE_CATALOG, MEASURE_STATUS: MEASURE_STATUS, STD_HEADER: STD_HEADER,
    PERF_CSV_COLUMNS: PERF_CSV_COLUMNS, MEAS_CSV_COLUMNS: MEAS_CSV_COLUMNS,
    isNum: isNum, round1: round1, round2: round2, toNum: toNum, toBangkokIso: toBangkokIso, formatThaiDateTime: formatThaiDateTime,
    monthLabel: monthLabel, monthsText: monthsText, fiscalYearOfMonth: fiscalYearOfMonth, shiftMonth: shiftMonth,
    stableStringify: stableStringify, hashString: hashString, hashPayload: hashPayload,
    weightedAvg: weightedAvg, combineAvgs: combineAvgs, erLevelAvg: erLevelAvg, aggregateOpd: aggregateOpd, aggregateEr: aggregateEr,
    findIndicator: findIndicator, diff: diff, pctChange: pctChange,
    parseCsv: parseCsv, toCsv: toCsv, perfToCsv: perfToCsv, parsePerfCsv: parsePerfCsv, measuresToCsv: measuresToCsv, parseMeasuresCsv: parseMeasuresCsv,
    validatePerformance: validatePerformance, validateMeasures: validateMeasures, validatePublicSummary: validatePublicSummary,
    normalizePerformance: normalizePerformance, findDuplicateKeys: findDuplicateKeys,
    aggregateMeasures: aggregateMeasures, hospitalMeasureStatus: hospitalMeasureStatus,
    buildPublicSummary: buildPublicSummary,
    areaComparison: areaComparison, yearComparison: yearComparison, erComparison: erComparison, measureRows: measureRows, measureSummary: measureSummary,
    analyzeArea: analyzeArea, analyzeYear: analyzeYear, analyzeEr: analyzeEr, analyzeMeasures: analyzeMeasures,
    executiveHighlights: executiveHighlights, completeness: completeness, fmt1: fmt1, signed: signed
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WTCore;
