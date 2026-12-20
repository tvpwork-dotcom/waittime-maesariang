/* รายงานนำเสนอผู้บริหาร 9 หน้า (สไลด์ 16:9) — คำนวณทุกตัวเลขและข้อความจากข้อมูลที่เผยแพร่ (public-summary.json)
 * วิเคราะห์เฉพาะระยะเวลารอคอย ไม่รวมมาตรการลดเวลารอคอย
 * ข้อความสรุปสร้างจากกฎที่ตรวจสอบได้ ไม่เดาตัวเลข ไม่ตีความว่าเวลาแพทย์ตรวจสั้นกว่าคือคุณภาพดีกว่า
 */
(function () {
  'use strict';
  var TOTAL = 9;
  var SRC = 'ที่มา: แดชบอร์ดระยะเวลารอคอย เขตสุขภาพที่ 1';
  var LBL = {
    screen_wait_avg: 'รอคัดกรอง', screen_serve_avg: 'เวลาคัดกรอง', doctor_wait_avg: 'รอพบแพทย์', doctor_exam_avg: 'แพทย์ตรวจ',
    pharm_wait_avg: 'รอรับยา', sum5: 'รวมเวลา 5 จุดบริการ', lab_wait_avg: 'รอผล Lab', xray_wait_avg: 'รอผล X-ray',
    visit_total_avg: 'OPD Walk-in', visit_appt_total_avg: 'OPD นัด', visit_all: 'OPD รวม'
  };
  var SHORT = { lab_wait_avg: 'Lab', xray_wait_avg: 'X-ray', visit_total_avg: 'Walk-in', visit_appt_total_avg: 'ผู้ป่วยนัด', pharm_wait_avg: 'รอรับยา', screen_wait_avg: 'รอคัดกรอง', doctor_wait_avg: 'รอพบแพทย์', visit_all: 'OPD รวม', screen_serve_avg: 'เวลาคัดกรอง', doctor_exam_avg: 'เวลาแพทย์ตรวจ' };
  var ORDER = ['screen_wait_avg', 'screen_serve_avg', 'doctor_wait_avg', 'doctor_exam_avg', 'pharm_wait_avg', 'sum5', 'lab_wait_avg', 'xray_wait_avg', 'visit_total_avg', 'visit_appt_total_avg', 'visit_all'];
  var WAITS = ['screen_wait_avg', 'doctor_wait_avg', 'pharm_wait_avg'];
  var SERVICE = ['screen_serve_avg', 'doctor_exam_avg'];
  var COMPARE = ['screen_wait_avg', 'doctor_wait_avg', 'pharm_wait_avg', 'lab_wait_avg', 'xray_wait_avg', 'visit_total_avg', 'visit_appt_total_avg', 'visit_all'];
  var LV = [['1', 'แดง', '#DC2626'], ['2', 'ส้ม', '#F97316'], ['3', 'เหลือง', '#FACC15'], ['4', 'เขียว', '#16A34A'], ['5', 'ขาว', '#CBD5E1']];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function r1(v) { return isNum(v) ? Math.round(v * 10) / 10 : null; }
  function f1(v) { return isNum(v) ? Number(v).toLocaleString('th-TH', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : 'ไม่มีข้อมูล'; }
  function nf(v) { return isNum(v) ? Number(v).toLocaleString('th-TH') : '–'; }
  function absTxt(v) { return f1(Math.abs(v)); }
  function joinAnd(a) { return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' และ ' + a[a.length - 1]; }
  var joinTh = joinAnd;
  var QUEUE = { screen_wait_avg: 'ก่อนคัดกรอง', doctor_wait_avg: 'รอพบแพทย์', pharm_wait_avg: 'ห้องยา' };

  function model(pub, year, base) {
    var dy = pub.data[String(year)], db = pub.data[String(base)];
    function get(d, area, k) { var a = d && d.periods && d.periods.ALL && d.periods.ALL[area] && d.periods.ALL[area][k]; return a && !a.suppressed && isNum(a.v) ? a.v : null; }
    function getN(d, area, k) { var a = d && d.periods && d.periods.ALL && d.periods.ALL[area] && d.periods.ALL[area][k]; return a && isNum(a.n) ? a.n : null; }
    var m = { pub: pub, year: year, base: base, dy: dy, db: db, prov: pub.target.province_label, region: pub.target.region_label, rows: {} };
    ORDER.forEach(function (k) {
      var h = get(dy, 'hosp', k), p = get(dy, 'prov', k), g = get(dy, 'region', k), hb = get(db, 'hosp', k);
      var dif = isNum(h) && isNum(hb) ? r1(h - hb) : null;
      m.rows[k] = { k: k, label: LBL[k], h: h, p: p, g: g, hb: hb, n: getN(dy, 'hosp', k), nb: getN(db, 'hosp', k),
        vsP: isNum(h) && isNum(p) ? r1(h - p) : null, vsG: isNum(h) && isNum(g) ? r1(h - g) : null,
        dif: dif, pct: isNum(dif) && isNum(hb) && hb !== 0 ? r1(dif / hb * 100) : null };
    });
    m.erY = dy && dy.er || null; m.erB = db && db.er || null;
    m.monthsY = dy ? dy.coverage.hosp_months : []; m.monthsB = db ? db.coverage.hosp_months : [];
    return m;
  }

  // ---------------------------------------------------------------- slide frame
  function wave(pos) {
    return '<svg class="sl-wave sl-wave-' + pos + '" viewBox="0 0 1600 120" preserveAspectRatio="none" aria-hidden="true">' +
      (pos === 'top'
        ? '<path d="M0 0H1600V46C1380 96 1180 18 940 52C700 86 520 20 300 44C170 58 80 70 0 58Z" fill="#EAF8F1"/><path d="M0 0H1600V22C1400 60 1200 6 960 30C720 54 520 8 300 26C180 36 80 40 0 34Z" fill="#D4F1E3" opacity=".7"/>'
        : '<path d="M0 120H1600V10C1400 -10 1220 40 980 22C760 6 560 48 320 26C180 14 80 8 0 18Z" fill="#21B573" opacity=".35"/><path d="M0 120H1600V30C1380 4 1200 54 960 38C720 22 520 62 300 42C170 32 80 28 0 34Z" fill="url(#slg)"/><defs><linearGradient id="slg" x1="0" x2="1"><stop offset="0" stop-color="#0F6A45"/><stop offset="1" stop-color="#138A5B"/></linearGradient></defs>') + '</svg>';
  }
  function brand() {
    return '<div class="sl-brand"><span class="sl-logo"><img class="sl-img-logo" src="assets/img/logo.png" alt="ตราโรงพยาบาลแม่สะเรียง"><i class="fa-solid fa-hospital" aria-hidden="true"></i></span><span class="sl-vline"></span><span class="sl-bname"><b>โรงพยาบาลแม่สะเรียง</b><small>MAE SARIANG HOSPITAL</small></span></div>';
  }
  function frame(i, title, sub, badge, body) {
    return '<section class="slide" data-slide="' + i + '" aria-label="หน้า ' + i + ' / ' + TOTAL + '">' + wave('top') +
      '<header class="sl-head">' + brand() +
      '<div class="sl-cap"><h3>' + esc(title) + '</h3><p>' + esc(sub) + '</p></div>' +
      '<div class="sl-bld"><span class="sl-bld-img"><img class="sl-img-bld" src="assets/img/hospital.png" alt="อาคารโรงพยาบาลแม่สะเรียง"><i class="fa-solid fa-hospital" aria-hidden="true"></i></span><span class="sl-yel">' + esc(badge) + '</span></div></header>' +
      '<div class="sl-body">' + body + '</div>' +
      '<footer class="sl-foot">' + wave('bot') + '<span class="sl-src">' + esc(SRC) + '</span><span class="sl-page">หน้า ' + i + ' / ' + TOTAL + '</span></footer></section>';
  }
  function keyPoint(text) { return '<div class="sl-key"><span class="sl-key-cap"><i class="fa-solid fa-bullhorn"></i> สรุปประเด็น</span><span class="sl-key-bar"></span><b>' + esc(text) + '</b></div>'; }
  function warnBox(title, text) { return '<div class="sl-warn"><div class="sl-warn-h"><i class="fa-solid fa-triangle-exclamation"></i> ' + esc(title) + '</div><div>' + esc(text) + '</div></div>'; }
  function legend(items) { return '<div class="sl-legend">' + items.map(function (i) { return '<span><i style="background:' + i[1] + '"></i>' + esc(i[0]) + '</span>'; }).join('') + '</div>'; }
  function cmpWord(v, faster, slower) { return v < 0 ? faster : v > 0 ? slower : 'เท่ากับ'; }

  // ---------------------------------------------------------------- 9 slides
  function s1(m) {
    return '<section class="slide slide-cover" data-slide="1" aria-label="หน้า 1 / ' + TOTAL + '">' +
      '<div class="cv-bg"><img class="sl-img-bld" src="assets/img/hospital.png" alt="อาคารโรงพยาบาลแม่สะเรียง"><i class="fa-solid fa-hospital" aria-hidden="true"></i></div><div class="cv-ov"></div>' +
      '<div class="cv-brand">' + brand() + '</div>' +
      '<div class="cv-text"><span class="sl-yel">ปีงบ ' + m.year + ' เทียบ ' + m.base + '</span>' +
      '<h2>การวิเคราะห์ระยะเวลารอคอย<br>โรงพยาบาลแม่สะเรียง</h2>' +
      '<p>ปีงบประมาณ ' + m.year + ' เปรียบเทียบ' + esc(m.prov.replace(/^จ\./, 'จังหวัด')) + ' ' + esc(m.region) + ' และปี ' + m.base + '</p></div>' +
      '<footer class="cv-foot">' + esc(SRC) + '</footer></section>';
  }

  function s2(m) {
    var R = m.rows, opd = R.visit_all;
    var worse = WAITS.map(function (k) { return R[k]; }).filter(function (r) { return isNum(r.vsG) && r.vsG > 0; }).sort(function (a, b) { return b.vsG - a.vsG; }).slice(0, 2);
    var title = 'OPD รวม' + (isNum(opd.vsG) ? (opd.vsG <= 0 ? 'ดีกว่าเขต' : 'ช้ากว่าเขต') : '') + (worse.length ? ' แต่' + joinTh(worse.map(function (r) { return SHORT[r.k]; })) + 'ยังสูง' : '');
    var kpis = ['visit_all', 'screen_wait_avg', 'pharm_wait_avg', 'sum5'].map(function (k) {
      var r = R[k], d = r.vsG, good = isNum(d) && d < 0;
      var word = k === 'sum5' ? (d > 0 ? 'สูงกว่าเขต' : 'ต่ำกว่าเขต') : (d > 0 ? 'ช้ากว่าเขต' : 'เร็วกว่าเขต');
      return '<div class="kpi5"><div class="kpi5-h"><i class="fa-solid ' + ({ visit_all: 'fa-hospital-user', screen_wait_avg: 'fa-stethoscope', pharm_wait_avg: 'fa-pills', sum5: 'fa-stopwatch' }[k]) + '"></i> ' + esc(k === 'sum5' ? 'ผลรวม 5 จุด' : LBL[k]) + '</div>' +
        '<div class="kpi5-v">' + f1(r.h) + '<small>นาที</small></div>' +
        (isNum(d) ? '<div class="kpi5-d ' + (good ? 'good' : 'bad') + '">' + (good ? '▼ ' : '▲ ') + word + ' ' + absTxt(d) + ' นาที</div>' : '') + '</div>';
    }).join('');
    var strong = COMPARE.concat([]).filter(function (k) { return isNum(R[k].vsG) && R[k].vsG < 0; }).map(function (k) { return SHORT[k]; });
    var er = m.erY && m.erY.hosp && m.erY.hosp.total;
    var rows = [
      ['good', 'จุดแข็ง', strong.length ? joinAnd(strong) + ' เร็วกว่าเขต' : 'ยังไม่มีตัวชี้วัดเวลารอที่เร็วกว่าเขต'],
      ['warn', 'จุดติดขัด', worse.length ? joinTh(worse.map(function (r) { return SHORT[r.k]; })) + ' (สูงกว่าเขตมากที่สุด)' : 'ไม่มีจุดรอที่สูงกว่าเขต'],
      ['bad', 'ข้อควรระวัง', er && isNum(er.n) ? 'ER มีเพียง ' + nf(er.n) + ' เคส และปี ' + m.year + ' เป็นข้อมูลระหว่างปี' : 'ปี ' + m.year + ' เป็นข้อมูลระหว่างปี']
    ];
    var box = '<div class="sl-points"><div class="sl-points-h"><i class="fa-solid fa-bullhorn"></i> สรุปประเด็น</div>' + rows.map(function (r) { return '<div class="sl-pt sl-pt-' + r[0] + '"><b>' + esc(r[1]) + ':</b> ' + esc(r[2]) + '</div>'; }).join('') + '</div>';
    return frame(2, title, 'สรุปตัวชี้วัดสำคัญ ปีงบ ' + m.year + ' (เทียบ' + m.region + ')', 'ปีงบ ' + m.year, '<div class="kpi5-grid">' + kpis + '</div>' + box);
  }

  function hbars(m, keys, marks) {
    var R = m.rows, max = 0;
    keys.forEach(function (k) { [R[k].h, R[k].p, R[k].g].forEach(function (v) { if (isNum(v) && v > max) max = v; }); });
    max = max * 1.12 || 1;
    return '<div class="hb">' + keys.map(function (k) {
      var r = R[k], mk = marks[k] ? ' hb-' + marks[k] : '';
      return '<div class="hb-row' + mk + '"><div class="hb-l">' + esc(r.label) + '</div><div class="hb-bars">' +
        [['h', '#0F6A45'], ['p', '#21B573'], ['g', '#8FA7B8']].map(function (c) {
          var v = r[c[0]];
          return '<div class="hb-b"><span style="width:' + (isNum(v) ? (v / max * 100).toFixed(2) : 0) + '%;background:' + c[1] + '"></span><em' + (c[0] === 'h' ? ' class="hb-me"' : '') + '>' + f1(v) + '</em></div>';
        }).join('') + '</div></div>';
    }).join('') + '</div>';
  }

  function s3(m) {
    var R = m.rows, keys = ['screen_wait_avg', 'doctor_wait_avg', 'pharm_wait_avg', 'lab_wait_avg', 'xray_wait_avg', 'visit_all'];
    var marks = {}, slow = [], fast = [];
    keys.forEach(function (k) {
      var d = R[k].vsG; if (!isNum(d) || k === 'visit_all') return;
      if (d < 0) { marks[k] = 'good'; fast.push(SHORT[k]); }
      else if (R[k].g && d / R[k].g >= 0.5) { marks[k] = 'bad'; slow.push(SHORT[k]); }
    });
    var o = R.visit_all;
    var title = 'แม่สะเรียง' + (o.vsG <= 0 ? 'ดีกว่า' : 'ช้ากว่า') + 'เขตด้าน OPD รวม' + (isNum(o.vsP) ? (o.vsP > 0 ? ' แต่ยังช้ากว่าจังหวัด' : ' และเร็วกว่าจังหวัด') : '');
    var kp = (slow.length ? 'แม่สะเรียงช้ากว่าเขตที่' + joinTh(slow) : '') + (fast.length ? (slow.length ? ' แต่' : 'แม่สะเรียง') + 'เร็วกว่าเขตที่ ' + joinTh(fast) : '');
    return frame(3, title, 'เปรียบเทียบแม่สะเรียง ' + m.prov.replace(/^จ\./, 'จังหวัด') + ' และ' + m.region + ' หน่วย: นาที', 'ปีงบ ' + m.year,
      hbars(m, keys, marks) + legend([['รพ.แม่สะเรียง', '#0F6A45'], [m.prov.replace(/^จ\./, 'จังหวัด'), '#21B573'], [m.region, '#8FA7B8'], ['กรอบแดง = ช้ากว่าเขตตั้งแต่ 50%', '#DC2626'], ['กรอบเขียว = เร็วกว่าเขต', '#138A5B']]) + (kp ? keyPoint(kp) : ''));
  }

  function s4(m) {
    var R = m.rows, sum = R.sum5.h;
    var steps = [['screen_wait_avg', 'รอคัดกรอง', 'wait', 'fa-hourglass-half'], ['screen_serve_avg', 'คัดกรอง', 'serve', 'fa-stethoscope'], ['doctor_wait_avg', 'รอพบแพทย์', 'wait', 'fa-hourglass-half'], ['doctor_exam_avg', 'แพทย์ตรวจ', 'serve', 'fa-user-doctor'], ['pharm_wait_avg', 'รอรับยา', 'wait', 'fa-pills']];
    var ok = isNum(sum) && sum > 0 && steps.every(function (s) { return isNum(R[s[0]].h); });
    var waitSum = ok ? r1(R.screen_wait_avg.h + R.doctor_wait_avg.h + R.pharm_wait_avg.h) : null;
    var wp = ok ? Math.round(waitSum / sum * 100) : null;
    var chev = '<div class="chev">' + steps.map(function (s, i) {
      var v = R[s[0]].h, pc = ok ? Math.round(v / sum * 100) : null;
      return '<div class="chev-i chev-' + s[2] + '"><span class="chev-n">' + (i + 1) + '</span><i class="fa-solid ' + s[3] + '"></i><b>' + esc(s[1]) + '</b><strong>' + f1(v) + ' <small>นาที</small></strong>' + (pc !== null ? '<em>' + pc + '%</em>' : '') + '</div>';
    }).join('') + '</div>';
    var bar = ok ? '<div class="stack">' + steps.map(function (s) { var pc = R[s[0]].h / sum * 100; return '<span class="stack-' + s[2] + '" style="width:' + pc.toFixed(2) + '%">' + Math.round(pc) + '%</span>'; }).join('') + '</div>' : '';
    return frame(4, ok ? wp + '% ของผลรวม 5 จุดเป็นเวลารอระหว่างกระบวนการ' : 'เส้นทางผู้ป่วย 5 จุด', 'เส้นทางผู้ป่วย OPD ของแม่สะเรียง ปีงบ ' + m.year, 'ปีงบ ' + m.year,
      chev + bar + '<div class="sum-row">' + legend([['ช่วงรอ', '#F59E0B'], ['ช่วงให้บริการ', '#138A5B']]) + '<span class="sum-big">ผลรวม 5 จุด ' + f1(sum) + ' นาที</span></div>' +
      (ok ? keyPoint('เวลารอรวม ' + f1(waitSum) + ' นาที คิดเป็นประมาณ ' + wp + '% ของผลรวม 5 จุด') : ''));
  }

  function s5(m) {
    var R = m.rows, keys = ['visit_total_avg', 'visit_appt_total_avg', 'visit_all'], max = 0;
    keys.forEach(function (k) { [R[k].h, R[k].p, R[k].g].forEach(function (v) { if (isNum(v) && v > max) max = v; }); });
    max = max * 1.15 || 1;
    var cols = '<div class="vb">' + keys.map(function (k) {
      return '<div class="vb-g"><div class="vb-bars">' + [['h', '#0F6A45'], ['p', '#21B573'], ['g', '#8FA7B8']].map(function (c) {
        var v = R[k][c[0]]; return '<div class="vb-b"><em>' + f1(v) + '</em><span style="height:' + (isNum(v) ? (v / max * 100).toFixed(2) : 0) + '%;background:' + c[1] + '"></span></div>';
      }).join('') + '</div><div class="vb-l">' + esc({ visit_total_avg: 'Walk-in', visit_appt_total_avg: 'ผู้ป่วยนัด', visit_all: 'OPD รวม' }[k]) + '</div></div>';
    }).join('') + '</div>';
    var w = R.visit_total_avg, a = R.visit_appt_total_avg, o = R.visit_all;
    var calls = [
      ['Walk-in', w.vsP, 'จังหวัด'], ['OPD รวม', o.vsG, 'เขต'], ['ผู้ป่วยนัด', a.vsG, 'เขต']
    ].filter(function (c) { return isNum(c[1]); }).map(function (c) {
      return '<div class="callout ' + (c[1] > 0 ? 'bad' : 'good') + '"><b>' + esc(c[0]) + '</b><span>' + (c[1] > 0 ? 'ช้ากว่า' : 'เร็วกว่า') + c[2] + '</span><strong>' + absTxt(c[1]) + ' นาที</strong></div>';
    }).join('');
    var t1 = 'Walk-in ' + (w.vsP > 0 && w.vsG > 0 ? 'ยังช้ากว่าจังหวัดและเขต' : w.vsP <= 0 && w.vsG <= 0 ? 'เร็วกว่าจังหวัดและเขต' : (w.vsP > 0 ? 'ช้ากว่าจังหวัด แต่เร็วกว่าเขต' : 'เร็วกว่าจังหวัด แต่ช้ากว่าเขต'));
    var t2 = isNum(a.vsG) ? (a.vsG < 0 ? ' ขณะที่ผู้ป่วยนัดดีกว่าเขต' : ' และผู้ป่วยนัดช้ากว่าเขต') : '';
    return frame(5, t1 + t2, 'เวลารวมต่อ visit ผู้ป่วยนอก (OPD) หน่วย: นาที', 'ปีงบ ' + m.year,
      '<div class="s5-wrap"><div class="s5-chart">' + cols + legend([['รพ.แม่สะเรียง', '#0F6A45'], [m.prov.replace(/^จ\./, 'จังหวัด'), '#21B573'], [m.region, '#8FA7B8']]) + '</div><div class="s5-calls">' + calls + '</div></div>');
  }

  function s6(m) {
    var R = m.rows, keys = ['screen_wait_avg', 'doctor_wait_avg', 'pharm_wait_avg', 'lab_wait_avg', 'xray_wait_avg', 'visit_all'], max = 0;
    keys.forEach(function (k) { [R[k].h, R[k].hb].forEach(function (v) { if (isNum(v) && v > max) max = v; }); });
    max = max * 1.1 || 1;
    var rows = '<div class="db">' + keys.map(function (k) {
      var r = R[k]; if (!isNum(r.h) || !isNum(r.hb)) return '<div class="db-row"><div class="db-l">' + esc(r.label) + '</div><div class="db-t"></div><div class="db-d">ไม่มีข้อมูล</div></div>';
      var a = r.hb / max * 100, b = r.h / max * 100, lo = Math.min(a, b), w = Math.abs(a - b), up = r.dif > 0;
      return '<div class="db-row"><div class="db-l">' + esc(r.label) + '</div><div class="db-t">' +
        '<span class="db-line ' + (up ? 'up' : 'down') + '" style="left:' + lo.toFixed(2) + '%;width:' + w.toFixed(2) + '%"></span>' +
        '<span class="db-dot prev" style="left:' + a.toFixed(2) + '%"><em>' + f1(r.hb) + '</em></span>' +
        '<span class="db-dot cur" style="left:' + b.toFixed(2) + '%"><em>' + f1(r.h) + '</em></span></div>' +
        '<div class="db-d ' + (up ? 'bad' : 'good') + '">' + (up ? '▲ +' : '▼ −') + absTxt(r.dif) + '</div></div>';
    }).join('') + '</div>';
    var s = R.sum5, slower = ['lab_wait_avg', 'xray_wait_avg', 'screen_wait_avg', 'doctor_wait_avg', 'pharm_wait_avg'].filter(function (k) { return isNum(R[k].dif) && R[k].dif > 0; }).map(function (k) { return SHORT[k]; });
    var title = isNum(s.dif) ? ('ผลรวม 5 จุด' + (s.dif < 0 ? 'ดีขึ้น ' : 'ช้าลง ') + absTxt(s.dif) + ' นาที' + (slower.length ? (s.dif < 0 ? ' แต่ ' : ' และ ') + joinTh(slower) + ' ช้าลง' : '')) : 'แม่สะเรียง ปี ' + m.year + ' เทียบ ' + m.base;
    var kp = isNum(s.dif) ? 'ผลรวม 5 จุด' + (s.dif < 0 ? 'ลดลง' : 'เพิ่มขึ้น') + 'จาก ' + f1(s.hb) + ' เป็น ' + f1(s.h) + ' นาที (' + (s.dif < 0 ? 'ลด ' : 'เพิ่ม ') + absTxt(s.dif) + ' นาที หรือ ' + absTxt(s.pct) + '%)' : '';
    return frame(6, title, 'แม่สะเรียง ปีงบ ' + m.year + ' เทียบ ' + m.base + ' หน่วย: นาที', 'ปีงบ ' + m.year + ' เทียบ ' + m.base,
      rows + legend([['ปี ' + m.base, '#8FA7B8'], ['ปี ' + m.year, '#0F6A45'], ['เส้นเขียว = ลดลง (ดีขึ้น)', '#21B573'], ['เส้นแดง = เพิ่มขึ้น (ช้าลง)', '#DC2626']]) + (kp ? keyPoint(kp) : ''));
  }

  function s7(m) {
    var R = m.rows, keys = ['pharm_wait_avg', 'visit_total_avg', 'screen_wait_avg', 'visit_all', 'doctor_wait_avg', 'lab_wait_avg', 'xray_wait_avg', 'visit_appt_total_avg'];
    var all = keys.map(function (k) { return R[k]; }).filter(function (r) { return isNum(r.dif) && isNum(r.pct); });
    var up = all.filter(function (r) { return r.dif > 0; }).sort(function (a, b) { return b.pct - a.pct; });
    var down = all.filter(function (r) { return r.dif < 0; }).sort(function (a, b) { return a.pct - b.pct; });
    function li(r, good) { return '<li><span class="ar ' + (good ? 'good' : 'bad') + '">' + (good ? '▼' : '▲') + '</span><b>' + esc(SHORT[r.k] || r.label) + '</b><span>' + (good ? 'ลดลง ' : 'เพิ่มขึ้น ') + '<strong>' + absTxt(r.dif) + '</strong> นาที (' + absTxt(r.pct) + '%)</span></li>'; }
    var title = (down.length ? SHORT[down[0].k] + 'ดีขึ้นมากที่สุด' : 'ไม่มีตัวชี้วัดที่ดีขึ้น') + (up.length ? ' ส่วน ' + SHORT[up[0].k] + ' ช้าลงมากที่สุด' : '');
    var svc = SERVICE.map(function (k) { var r = R[k]; return isNum(r.dif) ? SHORT[k] + ' ' + (r.dif > 0 ? '+' : r.dif < 0 ? '−' : '±') + absTxt(r.dif) + ' นาที' : null; }).filter(Boolean);
    return frame(7, title, 'การเปลี่ยนแปลงของแม่สะเรียง ปีงบ ' + m.year + ' เทียบ ' + m.base, 'ปีงบ ' + m.year + ' เทียบ ' + m.base,
      '<div class="ud"><div class="ud-card good"><div class="ud-h"><i class="fa-solid fa-arrow-trend-down"></i> ดีขึ้น (เวลาลดลง)</div><ul>' + (down.map(function (r) { return li(r, true); }).join('') || '<li>ไม่มี</li>') + '</ul></div>' +
      '<div class="ud-card bad"><div class="ud-h"><i class="fa-solid fa-arrow-trend-up"></i> ช้าลง (เวลาเพิ่มขึ้น)</div><ul>' + (up.map(function (r) { return li(r, false); }).join('') || '<li>ไม่มี</li>') + '</ul></div></div>' +
      (svc.length ? '<div class="sl-note">เวลาให้บริการไม่จัดเป็นดีขึ้นหรือแย่ลง เพราะเวลาสั้นลงไม่ได้หมายถึงคุณภาพดีขึ้น: ' + esc(svc.join(' · ')) + '</div>' : ''));
  }

  function s8(m) {
    var hy = m.erY && m.erY.hosp, hb = m.erB && m.erB.hosp, pol = m.pub.policy || { suppress_below: 5, low_n: 30 };
    function cell(lv, f) {
      if (!lv) return '<td class="hm-na">ไม่มีข้อมูล</td>';
      if (!lv.n) return '<td class="hm-na">ไม่มีข้อมูล</td>';
      if (lv.suppressed || !isNum(lv[f])) return '<td class="hm-hide">ซ่อน (n&lt;' + pol.suppress_below + ')</td>';
      return '<td class="hm-v">' + f1(lv[f]) + '</td>';
    }
    var body = LV.map(function (l) {
      var a = hy && hy.levels[l[0]], b = hb && hb.levels[l[0]];
      return '<tr><th><span class="lvdot" style="background:' + l[2] + '"></span>' + esc(l[1]) + '</th><td class="hm-n">' + nf(a && a.n) + '</td><td class="hm-n">' + nf(b && b.n) + '</td>' + cell(a, 'wait') + cell(b, 'wait') + cell(a, 'los') + cell(b, 'los') + '</tr>';
    }).join('');
    var tbl = '<table class="hm"><thead><tr><th>ระดับ</th><th>เคส ' + m.year + '</th><th>เคส ' + m.base + '</th><th>รอแพทย์ ' + m.year + '</th><th>รอแพทย์ ' + m.base + '</th><th>อยู่ใน ER ' + m.year + '</th><th>อยู่ใน ER ' + m.base + '</th></tr></thead><tbody>' + body + '</tbody></table>';
    var ty = hy && hy.total, tp = m.erY && m.erY.prov && m.erY.prov.total, tg = m.erY && m.erY.region && m.erY.region.total;
    var strip = '<div class="er-strip"><span class="er-t"><i class="fa-solid fa-truck-medical"></i> ER LOS รวม</span>' +
      '<span><b>แม่สะเรียง ' + f1(ty && ty.los) + ' นาที</b> (' + nf(ty && ty.n) + ' เคส)</span><span>' + esc(m.prov.replace(/^จ\./, 'จังหวัด')) + ' ' + f1(tp && tp.los) + '</span><span>' + esc(m.region) + ' ' + f1(tg && tg.los) + '</span></div>';
    var allLow = hy && LV.every(function (l) { var x = hy.levels[l[0]]; return !x || !x.n || x.n < pol.low_n; });
    var n = ty && ty.n;
    return frame(8, isNum(n) && n < pol.low_n ? 'ข้อมูล ER เพียง ' + nf(n) + ' เคส ยังไม่เพียงพอสำหรับสรุปผลงาน' : 'ห้องฉุกเฉิน ER แยก 5 ระดับ', 'แม่สะเรียง ปีงบ ' + m.year + ' เทียบ ' + m.base + ' หน่วย: นาที', 'ปีงบ ' + m.year + ' เทียบ ' + m.base,
      tbl + strip + (allLow ? warnBox('ข้อควรระวัง', 'ทุกระดับมีน้อยกว่า ' + pol.low_n + ' เคส ค่าเฉลี่ยอาจแกว่งสูง ห้ามสรุปว่าแม่สะเรียงทำได้ดีกว่าจังหวัดหรือเขตจากข้อมูลชุดนี้ · ระดับที่มีน้อยกว่า ' + pol.suppress_below + ' เคสซ่อนค่าเฉลี่ยตามนโยบายข้อมูลกลุ่มเล็ก') : ''));
  }

  function s9(m) {
    var R = m.rows;
    var pri = WAITS.map(function (k) { return R[k]; }).filter(function (r) { return isNum(r.vsG) && r.vsG > 0; }).sort(function (a, b) { return b.vsG - a.vsG; });
    var items = pri.map(function (r) { return [r.label + ' ' + f1(r.h) + ' นาที', 'สูงกว่าเขต ' + absTxt(r.vsG) + ' นาที']; });
    var slowSup = ['lab_wait_avg', 'xray_wait_avg'].filter(function (k) { return isNum(R[k].dif) && R[k].dif > 0; }).map(function (k) { return SHORT[k]; });
    if (slowSup.length) items.push(['ติดตาม ' + joinTh(slowSup), (slowSup.length > 1 ? 'ทั้งสองตัวชี้วัด' : 'ตัวชี้วัดนี้') + 'ช้าลงจากปี ' + m.base]);
    var strong = COMPARE.filter(function (k) { return isNum(R[k].vsG) && R[k].vsG < 0; }).map(function (k) { return [SHORT[k] + ' เร็วกว่าเขต', absTxt(R[k].vsG) + ' นาที']; });
    var title = pri.length ? 'ลดคิว' + joinTh(pri.slice(0, 2).map(function (r) { return QUEUE[r.k]; })) + ' เพื่อปิดช่องว่างจากจังหวัดและเขต' : 'สรุปลำดับความสำคัญ';
    return frame(9, title, 'ลำดับความสำคัญและจุดแข็ง ปีงบ ' + m.year, 'ปีงบ ' + m.year,
      '<div class="pr"><div class="pr-card"><div class="pr-h"><i class="fa-solid fa-list-ol"></i> ลำดับความสำคัญ</div><ol>' + items.map(function (it, i) { return '<li><span class="pr-n">' + (i + 1) + '</span><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></li>'; }).join('') + '</ol></div>' +
      '<div class="pr-card good"><div class="pr-h"><i class="fa-solid fa-medal"></i> จุดแข็ง</div><ul>' + (strong.map(function (s) { return '<li><i class="fa-solid fa-circle-check"></i><b>' + esc(s[0]) + '</b><strong>' + esc(s[1]) + '</strong></li>'; }).join('') || '<li>ยังไม่มีตัวชี้วัดเวลารอที่เร็วกว่าเขต</li>') + '</ul></div></div>' +
      '<div class="sl-warn slim"><i class="fa-solid fa-triangle-exclamation"></i> ปี ' + m.year + ' เป็นข้อมูลระหว่างปีงบประมาณ จำนวนเคสต่ำกว่าปี ' + m.base + ' | รวมเวลา 5 จุดไม่ใช่เวลาของผู้ป่วยรายเดียว</div>');
  }

  // ---------------------------------------------------------------- data table + cautions
  function dataTables(m, C) {
    var R = m.rows;
    var t1 = ORDER.map(function (k) { var r = R[k]; return '<tr><td>' + esc(r.label) + '</td><td class="num"><b>' + f1(r.h) + '</b></td><td class="num">' + f1(r.p) + '</td><td class="num">' + f1(r.g) + '</td><td class="num">' + nf(r.n) + '</td><td class="num">' + f1(r.hb) + '</td><td class="num">' + nf(r.nb) + '</td><td class="num">' + (isNum(r.dif) ? (r.dif > 0 ? '+' : '') + r.dif.toFixed(1) : '') + '</td><td class="num">' + (isNum(r.pct) ? (r.pct > 0 ? '+' : '') + r.pct.toFixed(1) : '') + '</td></tr>'; }).join('');
    var e = m.erY || {}, eb = m.erB || {};
    var erRow = '<tr><td>ER LOS รวม</td><td class="num"><b>' + f1(e.hosp && e.hosp.total.los) + '</b></td><td class="num">' + f1(e.prov && e.prov.total.los) + '</td><td class="num">' + f1(e.region && e.region.total.los) + '</td><td class="num">' + nf(e.hosp && e.hosp.total.n) + '</td><td class="num">' + f1(eb.hosp && eb.hosp.total.los) + '</td><td class="num">' + nf(eb.hosp && eb.hosp.total.n) + '</td><td></td><td></td></tr>';
    return '<details class="data-table-box no-print" open><summary><span><i class="fa-solid fa-table"></i> ตารางข้อมูลที่ใช้ในรายงาน (หน่วย: นาที)</span><button type="button" class="source-btn" data-xlsx="tbReport"><i class="fa-solid fa-file-excel"></i> ส่งออก Excel</button></summary><div class="table-wrap dt-wrap"><table id="tbReport"><thead><tr><th>ตัวชี้วัด</th><th>แม่สะเรียง ' + m.year + '</th><th>' + esc(m.prov) + ' ' + m.year + '</th><th>' + esc(m.region) + ' ' + m.year + '</th><th>n แม่สะเรียง ' + m.year + '</th><th>แม่สะเรียง ' + m.base + '</th><th>n แม่สะเรียง ' + m.base + '</th><th>ผลต่าง (นาที)</th><th>ร้อยละเปลี่ยนแปลง</th></tr></thead><tbody>' + t1 + erRow + '</tbody></table></div></details>' +
      '<div class="rp-cautions"><h4><i class="fa-solid fa-triangle-exclamation"></i> ข้อควรระวังในการอ่านรายงาน</h4><ol>' +
      '<li>ปี ' + m.year + ' เป็นข้อมูลระหว่างปีงบประมาณ (' + esc(C.monthsText(m.monthsY)) + ') จำนวนเคสจึงต่ำกว่าปี ' + m.base + ' (' + esc(C.monthsText(m.monthsB)) + ')</li>' +
      '<li>"รวมเวลา 5 จุด" เป็นผลบวกของค่าเฉลี่ยที่มีจำนวนข้อมูลแต่ละจุดไม่เท่ากัน</li>' +
      '<li>"รวมเวลา 5 จุด" ไม่ใช่เวลาของผู้ป่วยรายเดียว และห้ามเปรียบเทียบตรงกับ OPD รวมต่อ visit</li>' +
      '<li>ER ปี ' + m.year + ' มีเพียง ' + nf(e.hosp && e.hosp.total.n) + ' เคส</li>' +
      '<li>ห้ามตีความว่าจำนวนข้อมูลปี ' + m.year + ' ที่ลดลงคือจำนวนผู้รับบริการทั้งปีลดลง</li></ol>' +
      '<div>แหล่งข้อมูล: <a href="https://r1dc.sansaihospital.go.th/?tab=waiting-time-region" target="_blank" rel="noopener">https://r1dc.sansaihospital.go.th/?tab=waiting-time-region</a> · ชุดข้อมูล ' + esc(m.pub.batch_id || '-') + ' · เผยแพร่ ' + esc(C.formatThaiDateTime(m.pub.published_at)) + '</div></div>';
  }

  function render(pub, year, base, C) {
    var m = model(pub, year, base);
    var slides = [s1, s2, s3, s4, s5, s6, s7, s8, s9].map(function (f) { return f(m); }).join('');
    var bar = '<div class="rp-bar no-print"><div><b><i class="fa-solid fa-person-chalkboard"></i> รายงานนำเสนอผู้บริหาร 9 หน้า</b><span>ทุกตัวเลขคำนวณจากข้อมูลที่เผยแพร่ ปีงบ ' + year + ' เทียบ ' + base + ' (ทุกเดือนที่มีข้อมูล) · วิเคราะห์เฉพาะระยะเวลารอคอย</span></div>' +
      '<div class="actions"><button type="button" class="btn btn-primary" id="rpPresent"><i class="fa-solid fa-display"></i> นำเสนอเต็มจอ</button><button type="button" class="btn btn-soft" id="rpPrint"><i class="fa-solid fa-file-pdf"></i> พิมพ์ / PDF (16:9)</button></div></div>';
    return { html: bar + '<div class="deck" id="deck">' + slides + '<div class="deck-nav no-print"><button type="button" id="dkPrev" aria-label="หน้าก่อน"><i class="fa-solid fa-chevron-left"></i></button><span id="dkNum"></span><button type="button" id="dkNext" aria-label="หน้าถัดไป"><i class="fa-solid fa-chevron-right"></i></button><button type="button" id="dkExit" aria-label="ออกจากโหมดนำเสนอ"><i class="fa-solid fa-xmark"></i></button></div></div>' + dataTables(m, C), after: after };
  }

  // ---------------------------------------------------------------- behaviour
  var cur = 0;
  function show(i) {
    var s = document.querySelectorAll('#deck .slide'); if (!s.length) return;
    cur = (i + s.length) % s.length;
    s.forEach(function (el, j) { el.classList.toggle('on', j === cur); });
    var n = document.getElementById('dkNum'); if (n) n.textContent = (cur + 1) + ' / ' + s.length;
  }
  function onKey(e) {
    var d = document.getElementById('deck'); if (!d || !d.classList.contains('presenting')) return;
    if (['ArrowRight', 'PageDown', ' '].indexOf(e.key) >= 0) { e.preventDefault(); show(cur + 1); }
    else if (['ArrowLeft', 'PageUp'].indexOf(e.key) >= 0) { e.preventDefault(); show(cur - 1); }
    else if (e.key === 'Escape') stop();
  }
  function stop() {
    var d = document.getElementById('deck'); if (d) d.classList.remove('presenting');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  }
  // ย่อหัวเรื่องให้อยู่บรรทัดเดียว (ไม่ตัดคำไทยกลางคำ) โดยคงหน่วย cqw เพื่อพิมพ์/เต็มจอได้สัดส่วนเดิม
  function fitTitles() {
    document.querySelectorAll('#deck .sl-cap h3').forEach(function (h) {
      h.style.fontSize = ''; var size = 2.15;
      while (h.scrollWidth > h.clientWidth + 1 && size > 1.3) { size -= 0.05; h.style.fontSize = size.toFixed(2) + 'cqw'; }
    });
  }
  function after() {
    fitTitles();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTitles);
    document.querySelectorAll('#deck img').forEach(function (img) {
      function miss() { img.parentNode.classList.add('img-missing'); img.remove(); }
      if (img.complete && !img.naturalWidth) miss(); else img.addEventListener('error', miss);
    });
    document.getElementById('rpPresent').addEventListener('click', function () {
      var d = document.getElementById('deck'); d.classList.add('presenting'); show(0);
      if (d.requestFullscreen) d.requestFullscreen().catch(function () {});
    });
    document.getElementById('rpPrint').addEventListener('click', function () { window.print(); });
    document.getElementById('dkPrev').addEventListener('click', function () { show(cur - 1); });
    document.getElementById('dkNext').addEventListener('click', function () { show(cur + 1); });
    document.getElementById('dkExit').addEventListener('click', stop);
    document.getElementById('deck').addEventListener('click', function (e) { if (this.classList.contains('presenting') && e.target.closest('.slide')) show(cur + 1); });
  }
  document.addEventListener('keydown', onKey);
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement) { var d = document.getElementById('deck'); if (d) d.classList.remove('presenting'); } });

  window.WTReport = { render: render, model: model };
})();
