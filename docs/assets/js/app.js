/* แดชบอร์ดระยะเวลารอคอย โรงพยาบาลแม่สะเรียง — หน้าสาธารณะ (อ่านอย่างเดียว)
 * อ่าน JSON สรุปที่ผ่านการอนุมัติแล้ว (data/public-summary.json) ไม่มีค่าลับใดๆ ในไฟล์นี้
 * ทุกกราฟ ตาราง และคำวิเคราะห์ ใช้ตัวกรองชุดเดียวกัน (state)
 */
(function () {
  'use strict';
  var C = window.WTCore;
  var CFG = window.DASHBOARD_CONFIG || {};
  var COLORS = { hosp: '#8B5CF6', hospPrev: '#C4B5FD', prov: '#14B8A6', region: '#F59E0B', good: '#0D9488', bad: '#DC2626', neutral: '#94A3B8' };
  var TABS = [
    { id: 'exec', icon: 'fa-gauge-high', t: 'สรุปผู้บริหาร', s: 'KPI จุดเด่น จุดที่ต้องเร่ง' },
    { id: 'report', icon: 'fa-file-medical', t: 'รายงานสรุปผู้บริหาร', s: 'ข้อค้นพบ จุดแข็ง จุดต้องปรับ' },
    { id: 'area', icon: 'fa-map-location-dot', t: 'เทียบพื้นที่', s: 'แม่สะเรียง / จังหวัด / เขต' },
    { id: 'year', icon: 'fa-code-compare', t: 'แม่สะเรียงเทียบสองปี', s: 'ปีหลักเทียบปีก่อน' },
    { id: 'path', icon: 'fa-route', t: 'เส้นทาง OPD Lab X-ray ยา', s: 'เวลารอ vs เวลาบริการ' },
    { id: 'er', icon: 'fa-truck-medical', t: 'ห้องฉุกเฉิน ER', s: 'LOS และ 5 ระดับคัดแยก' },
    { id: 'measures', icon: 'fa-list-check', t: 'มาตรการลดเวลารอคอย', s: 'สถานะเทียบจังหวัด/เขต' },
    { id: 'quality', icon: 'fa-shield-halved', t: 'คุณภาพข้อมูลและแหล่งอ้างอิง', s: 'ความครอบคลุม นิยาม' }
  ];
  var state = { pub: null, tab: 'exec', year: null, base: null, period: 'ALL', loadedFrom: null, stale: false };
  var charts = {};
  var $ = function (id) { return document.getElementById(id); };

  // ------------------------------------------------------------ utilities
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f1(v) { return v === null || v === undefined || isNaN(v) ? '–' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function nfmt(v) { return v === null || v === undefined ? '–' : Number(v).toLocaleString('th-TH'); }
  function dcls(v) { return v === null || v === undefined ? 'muted' : v > 0 ? 'd-pos' : v < 0 ? 'd-neg' : 'd-zero'; }
  function dtxt(v, unit) { return v === null || v === undefined ? '–' : (v > 0 ? '▲ +' : v < 0 ? '▼ −' : '± ') + Math.abs(v).toFixed(1) + (unit || ''); }
  function vcell(a) {
    if (!a) return '<td class="num muted">–</td>';
    if (a.suppressed) return '<td class="num"><span class="flag flag-hide" title="n น้อยกว่าเกณฑ์ ซ่อนค่าตามนโยบายข้อมูลกลุ่มเล็ก">ซ่อน</span></td>';
    if (a.v === null || a.v === undefined) return '<td class="num muted" title="ไม่มีข้อมูล (ไม่ใช่ศูนย์)">ไม่มีข้อมูล</td>';
    return '<td class="num">' + f1(a.v) + (a.low_n ? ' <span class="flag flag-low" title="n น้อยกว่า ' + state.pub.policy.low_n + '">n น้อย</span>' : '') + '</td>';
  }
  function kindFlag(k) { return '<span class="flag flag-' + k + '">' + ({ wait: 'เวลารอ', service: 'เวลาบริการ', total: 'เวลารวม', sum: 'ผลรวม' }[k] || k) + '</span>'; }
  function areaLabel(a) { var t = state.pub.target; return a === 'hosp' ? 'แม่สะเรียง' : a === 'prov' ? t.province_label : t.region_label; }
  function yv(a) { return a && !a.suppressed && a.v !== null && a.v !== undefined ? a.v : null; }
  function periodText() { return state.period === 'ALL' ? 'ทุกเดือนที่มีข้อมูล' : C.monthLabel(state.period); }
  function cur() { return state.pub.data[String(state.year)]; }

  // ------------------------------------------------------------ load data
  function dataUrl() {
    var q = new URLSearchParams(location.search).get('data');
    if (q && /^[\w\-./]+\.json$/.test(q) && q.indexOf('//') < 0 && q.indexOf('..') < 0) return q; // อนุญาตเฉพาะไฟล์ในเว็บเดียวกัน
    return CFG.dataUrl || 'data/public-summary.json';
  }
  function setState(html, cls) { var el = $('dataState'); el.innerHTML = html; el.className = 'pill ' + (cls || ''); }
  function load() {
    $('content').innerHTML = '<div class="state-box"><i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดข้อมูล…</div>';
    setState('<i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดข้อมูล…');
    var url = dataUrl(), sep = url.indexOf('?') >= 0 ? '&' : '?';
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
    fetch(url + sep + 't=' + Date.now(), { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (pub) {
        clearTimeout(timer);
        var v = C.validatePublicSummary(pub);
        if (!v.ok) throw new Error('ไฟล์ข้อมูลไม่ถูกต้อง: ' + v.errors.join('; '));
        try { localStorage.setItem(CFG.cacheKey || 'wt-msr-last-good', JSON.stringify(pub)); } catch (e) { /* พื้นที่เต็มหรือปิด storage */ }
        start(pub, url, false, null);
      })
      .catch(function (err) {
        clearTimeout(timer);
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(CFG.cacheKey || 'wt-msr-last-good') || 'null'); } catch (e) { cached = null; }
        if (cached && C.validatePublicSummary(cached).ok) start(cached, 'cache', true, err);
        else {
          setState('<i class="fa-solid fa-triangle-exclamation"></i> ดึงข้อมูลไม่ได้', 'err');
          $('content').innerHTML = '<div class="state-box err"><i class="fa-solid fa-plug-circle-xmark"></i> ดึงข้อมูลไม่ได้ในขณะนี้ (' + esc(err.message || err) + ')<br>กรุณาลองกด "โหลดใหม่" อีกครั้งภายหลัง</div>';
        }
      });
  }
  function start(pub, from, stale, err) {
    state.pub = pub; state.loadedFrom = from; state.stale = stale;
    var years = pub.years.slice();
    var dy = CFG.defaultYear && years.indexOf(CFG.defaultYear) >= 0 ? CFG.defaultYear : years[0];
    var db = CFG.defaultBaseYear && years.indexOf(CFG.defaultBaseYear) >= 0 ? CFG.defaultBaseYear : (years[years.indexOf(dy) + 1] || years[0]);
    state.defaults = { year: dy, base: db };
    var hash = parseHash();
    state.tab = hash.tab || 'exec';
    state.year = hash.year && years.indexOf(hash.year) >= 0 ? hash.year : dy;
    state.base = hash.base && years.indexOf(hash.base) >= 0 ? hash.base : db;
    var ms = pub.data[String(state.year)] ? pub.data[String(state.year)].coverage.hosp_months : [];
    state.period = hash.period && ms.indexOf(hash.period) >= 0 ? hash.period : 'ALL';
    renderHeader(err);
    buildFilters();
    buildTabs();
    $('downloadBtn').disabled = false;
    renderAll();
  }

  // ------------------------------------------------------------ header / banners
  function renderHeader(err) {
    var p = state.pub;
    var ver = (document.querySelector('meta[name="app-version"]') || {}).content || '';
    $('appVersion').innerHTML = '<i class="fa-solid fa-code-branch"></i> ' + esc(ver) + ' · ระบบ v' + esc(p.system_version);
    $('footVersion').textContent = ver + ' (ระบบ v' + p.system_version + ')';
    var srcPerf = p.source && p.source.perf_source_updated_max, srcMeas = p.measures && p.measures.updated_max;
    var tPerf = srcPerf ? new Date(srcPerf).getTime() : NaN, mm = srcMeas ? /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(srcMeas) : null;
    var tMeas = mm ? new Date(mm[1] + 'T' + mm[2] + ':00Z').getTime() : NaN;
    var tSrc = Math.max(isNaN(tPerf) ? -Infinity : tPerf, isNaN(tMeas) ? -Infinity : tMeas);
    $('hdrSource').innerHTML = 'ข้อมูลศูนย์ข้อมูลเขตสุขภาพที่ 1 อัปเดตล่าสุด <b class="nowrap">' + esc(isFinite(tSrc) ? C.formatThaiDateTime(new Date(tSrc).toISOString()) : '–') + '</b>';
    $('hdrSource').parentNode.title = 'ข้อมูลเวลารอคอย: ' + C.formatThaiDateTime(srcPerf) + ' · ข้อมูลมาตรการ: ' + measTime(srcMeas);
    $('hdrPublished').textContent = 'เผยแพร่ข้อมูล ' + (p.published_at ? C.formatThaiDateTime(p.published_at) : 'ยังไม่เผยแพร่');
    $('footPublished').textContent = p.published_at ? C.formatThaiDateTime(p.published_at) : '–';
    $('footBatch').textContent = p.batch_id || '–';
    var b = [];
    if (p.is_sample) b.push('<div class="banner sample"><i class="fa-solid fa-flask"></i><div><b>ข้อมูลตัวอย่างสำหรับทดสอบระบบ</b> — ตัวเลขในหน้านี้ไม่ใช่ข้อมูลจริง ห้ามนำไปอ้างอิง</div></div>');
    if (state.stale) b.push('<div class="banner stale"><i class="fa-solid fa-clock-rotate-left"></i><div><b>แสดงข้อมูลชุดเดิม</b> — ดึงข้อมูลล่าสุดไม่ได้ (' + esc(err && err.message || '') + ') จึงแสดงชุดที่เคยโหลดสำเร็จ (เผยแพร่ ' + esc(C.formatThaiDateTime(p.published_at)) + ')</div></div>');
    if (!p.published_at && !p.is_sample) b.push('<div class="banner info"><i class="fa-solid fa-eye"></i><div><b>ตัวอย่างก่อนเผยแพร่</b> — ชุดข้อมูลนี้ยังไม่ได้รับอนุมัติให้เผยแพร่</div></div>');
    $('banners').innerHTML = b.join('');
    setState(state.stale ? '<i class="fa-solid fa-clock-rotate-left"></i> ข้อมูลชุดเดิม' : '<i class="fa-solid fa-circle-check"></i> โหลดข้อมูลสำเร็จ', state.stale ? 'warn' : 'ok');
  }
  function updateRoundPills() {
    var d = cur();
    $('hdrBadge').textContent = 'ปีงบ ' + state.year + ' เทียบ ' + state.base;
    $('hdrRound').innerHTML = '<i class="fa-solid fa-layer-group"></i> รอบข้อมูล: ปีงบ ' + state.year + ' (' + esc(C.monthsText(d.coverage.hosp_months)) + ')' + (state.period !== 'ALL' ? ' · เดือน ' + esc(C.monthLabel(state.period)) : '');
  }

  // ------------------------------------------------------------ filters & tabs
  function buildFilters() {
    var ys = state.pub.years;
    $('fYear').innerHTML = ys.map(function (y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
    $('fBase').innerHTML = ys.map(function (y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
    syncFilters();
  }
  function syncFilters() {
    $('fYear').value = state.year; $('fBase').value = state.base;
    var months = cur().coverage.hosp_months;
    $('fPeriod').innerHTML = '<option value="ALL">ทุกเดือนที่มีข้อมูล (' + esc(C.monthsText(months)) + ')</option>' + months.map(function (m) { return '<option value="' + m + '">เดือน ' + C.monthLabel(m) + '</option>'; }).join('');
    if (state.period !== 'ALL' && months.indexOf(state.period) < 0) state.period = 'ALL';
    $('fPeriod').value = state.period;
    $('filterNote').textContent = state.period === 'ALL' ? 'ตัวกรองมีผลกับทุกกราฟ ตาราง และคำวิเคราะห์' : 'เลือกรายเดือน: เทียบกับเดือนเดียวกันของปีเปรียบเทียบ · ข้อมูล ER มีเฉพาะทั้งปี';
  }
  function buildTabs() {
    $('viewTabs').innerHTML = TABS.map(function (t, i) {
      return '<a class="view-tab" role="tab" id="tab-' + t.id + '" data-tab="' + t.id + '" href="' + esc(stateUrl(t.id)) + '" aria-selected="false"><span class="view-icon"><i class="fa-solid ' + t.icon + '"></i></span><span><b>' + 'กขคงจฉชซ'[i] + '. ' + esc(t.t) + '</b><small>' + esc(t.s) + '</small></span></a>';
    }).join('');
  }
  // สถานะหน้าเก็บใน query string (?tab=&y=&b=) เพื่อให้กด Enter ที่แถบที่อยู่ / รีเฟรช / เปิดลิงก์ที่คัดลอกไว้ แล้วได้แท็บเดิมพร้อมข้อมูลล่าสุด
  // ยังอ่าน #tab=… แบบเดิมได้ (ลิงก์เก่า)
  function parseHash() {
    var o = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[p[0]] = decodeURIComponent(p[1] || ''); });
    var q = new URLSearchParams(location.search);
    ['tab', 'y', 'b', 'p'].forEach(function (k) { if (q.get(k)) o[k] = q.get(k); });
    return { tab: TABS.some(function (t) { return t.id === o.tab; }) ? o.tab : null, year: Number(o.y) || null, base: Number(o.b) || null, period: /^\d{4}-\d{2}$/.test(o.p || '') ? o.p : null };
  }
  function stateUrl(tab) {
    var q = new URLSearchParams(location.search);
    q.set('tab', tab || state.tab); q.set('y', state.year); q.set('b', state.base); q.delete('t');
    if (state.period && state.period !== 'ALL') q.set('p', state.period); else q.delete('p');
    return location.pathname + '?' + q.toString();
  }
  function writeHash() { try { if (location.pathname + location.search !== stateUrl() || location.hash) history.replaceState(null, '', stateUrl()); } catch (e) { /* file:// */ } }

  // ------------------------------------------------------------ render
  function destroyCharts() { Object.keys(charts).forEach(function (k) { charts[k].destroy(); }); charts = {}; }
  function renderAll() {
    destroyCharts();
    updateRoundPills();
    document.querySelectorAll('.view-tab').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === state.tab)); b.setAttribute('href', stateUrl(b.getAttribute('data-tab'))); });
    var fn = { report: renderReport, exec: renderExec, area: renderArea, year: renderYear, path: renderPath, er: renderEr, measures: renderMeasures, quality: renderQuality }[state.tab];
    document.body.classList.toggle('tab-report', state.tab === 'report');
    var html = fn();
    $('content').innerHTML = '<section class="section active" id="sec-' + state.tab + '" role="tabpanel" aria-labelledby="tab-' + state.tab + '">' + html.html + '</section>';
    if (html.after) html.after();
    addPngButtons();
    writeHash();
    updateHomeFab();
  }

  function legend(items) { return '<div class="legend-row">' + items.map(function (i) { return '<span><span class="sw" style="background:' + i[1] + '"></span>' + esc(i[0]) + '</span>'; }).join('') + '</div>'; }
  function card(color, cls, title, sub, body) {
    return '<article class="card card-top-' + color + ' ' + (cls || 'col-12') + '"><div class="card-head"><div><h3>' + esc(title) + '</h3>' + (sub ? '<div class="card-sub">' + sub + '</div>' : '') + '</div></div>' + body + '</article>';
  }
  function chartBox(id, tall) { return '<div class="chart-box' + (tall ? ' tall' : '') + '"><canvas id="' + id + '" role="img" aria-label="กราฟ"></canvas></div>'; }
  function analysisHtml(items) {
    if (!items.length) return '';
    return '<div class="chart-analysis"><h5><i class="fa-solid fa-magnifying-glass-chart"></i> วิเคราะห์จากข้อมูล</h5><ul class="insight-list">' + items.map(function (i) { return '<li><span class="insight-highlight">' + esc(i.t) + '</span> ' + esc(i.x) + '</li>'; }).join('') + '</ul></div>';
  }
  function tableBox(id, title, headHtml, bodyHtml, open) {
    return '<details class="data-table-box"' + (open === false ? '' : ' open') + '><summary><span><i class="fa-solid fa-table"></i> ' + esc(title) + '</span><button type="button" class="source-btn" data-xlsx="' + id + '"><i class="fa-solid fa-file-excel"></i> ส่งออก Excel</button></summary><div class="table-wrap dt-wrap"><table id="' + id + '"><thead>' + headHtml + '</thead><tbody>' + bodyHtml + '</tbody></table></div></details>';
  }

  // ---- ข. รายงานสรุปผู้บริหาร (report.js)
  function renderReport() {
    if (!window.WTReport) return { html: '<div class="state-box err">โหลดส่วนรายงานไม่ได้ กรุณากด "โหลดใหม่"</div>' };
    return window.WTReport.render(state.pub, state.year, state.base, C);
  }

  // ---- ก. สรุปผู้บริหาร
  function renderExec() {
    var pub = state.pub, y = state.year, b = state.base, d = cur(), p = d.periods[state.period] || d.periods.ALL;
    var yr = C.yearComparison(pub, y, b, state.period), ar = C.areaComparison(pub, y, state.period);
    var comp = C.completeness(pub, y);
    function kpi(key, icon) {
      var a = ar.filter(function (r) { return r.key === key; })[0], q = yr.filter(function (r) { return r.key === key; })[0];
      var chips = '';
      if (a.diff_prov !== null) chips += '<span class="chip ' + (a.diff_prov > 0 ? 'bad' : a.diff_prov < 0 ? 'good' : '') + '">vs จังหวัด ' + dtxt(a.diff_prov) + '</span>';
      if (a.diff_region !== null) chips += '<span class="chip ' + (a.diff_region > 0 ? 'bad' : a.diff_region < 0 ? 'good' : '') + '">vs เขต ' + dtxt(a.diff_region) + '</span>';
      if (q.diff !== null) chips += '<span class="chip ' + (q.diff > 0 ? 'bad' : q.diff < 0 ? 'good' : '') + '">vs ปี ' + b + ' ' + dtxt(q.diff) + '</span>';
      var v = a.hosp.suppressed ? 'ซ่อน' : f1(a.hosp.v);
      return '<div class="kpi"><i class="fa-solid ' + icon + ' kpi-ico"></i><div class="kpi-title">' + esc(a.label) + ' (แม่สะเรียง)</div><div class="kpi-value">' + v + '</div><div class="kpi-unit">นาที</div><div class="kpi-n">n = ' + nfmt(a.hosp.n) + (a.hosp.low_n ? ' · ข้อมูลน้อย' : '') + '</div><div class="kpi-sub">' + chips + '</div></div>';
    }
    var erT = d.er.hosp.total;
    var pct = comp.total ? comp.ok / comp.total * 100 : 0;
    var kpis = kpi('visit_all', 'fa-hospital-user') + kpi('screen_wait_avg', 'fa-clipboard-list') + kpi('doctor_wait_avg', 'fa-user-doctor') + kpi('pharm_wait_avg', 'fa-pills') +
      '<div class="kpi"><i class="fa-solid fa-truck-medical kpi-ico"></i><div class="kpi-title">ER: LOS รวม (แม่สะเรียง)</div><div class="kpi-value">' + (erT.suppressed ? 'ซ่อน' : f1(erT.los)) + '</div><div class="kpi-unit">นาที · ทั้งปีงบ</div><div class="kpi-n">n = ' + nfmt(erT.n) + ' ราย' + (erT.low_n ? ' · ข้อมูลน้อย' : '') + '</div></div>' +
      '<div class="kpi has-ring"><i class="fa-solid fa-clipboard-check kpi-ico"></i><div class="ring-wrap"><div class="ring" style="--p:' + pct.toFixed(1) + '"></div><span>' + Math.round(pct) + '%</span></div><div class="kpi-title">ความครบถ้วนข้อมูล</div><div class="kpi-value">' + comp.ok + '/' + comp.total + '</div><div class="kpi-unit">ตัวชี้วัดที่มี n ≥ ' + pub.policy.low_n + '</div><div class="kpi-n">ข้อมูล ' + comp.months + ' เดือน' + (comp.is_partial_year ? ' (ระหว่างปี)' : '') + '</div></div>';
    var hl = C.executiveHighlights(pub, y, b, state.period);
    function list(items, cls, empty) { return items.length ? items.map(function (i) { return '<div class="insight ' + cls + '"><strong>' + esc(i.t) + '</strong>' + esc(i.x) + '</div>'; }).join('') : '<div class="insight">' + esc(empty) + '</div>'; }
    var warn = C.analyzeYear(pub, y, b, state.period).filter(function (i) { return i.tone === 'warn'; });
    var html = '<h2 class="section-title">ก. สรุปผู้บริหาร <span class="tag">ปีงบ ' + y + ' · ' + esc(periodText()) + '</span></h2>' +
      '<div class="kpi-grid">' + kpis + '</div>' +
      '<div class="main-grid">' +
      card('green', 'col-6', 'จุดเด่น', 'ตัวชี้วัดเวลารอ/เวลารวมที่แม่สะเรียงเร็วกว่าพื้นที่เปรียบเทียบหรือลดลงจากปีก่อน', '<div class="insight-stack">' + list(hl.strengths, 'good', 'ไม่พบจุดเด่นที่ข้อมูลเพียงพอ') + '</div>') +
      card('orange', 'col-6', 'จุดที่ต้องเร่งปรับปรุง (ตามข้อมูล)', 'ตัวชี้วัดที่มีช่องว่างเวลารอสูงสุดหรือช้าลงจากปีก่อน', '<div class="insight-stack">' + list(hl.concerns, 'bad', 'ไม่พบตัวชี้วัดที่ช้ากว่าอย่างมีข้อมูลเพียงพอ') + list(warn, 'warn', '') + '</div>') +
      card('purple', 'col-6', 'มุมมองที่ 1: แม่สะเรียงเทียบจังหวัดและเขต', 'เวลารอเฉลี่ย (นาที) ปีงบ ' + y + ' · ' + esc(periodText()), legend([['แม่สะเรียง', COLORS.hosp], [pub.target.province_label, COLORS.prov], [pub.target.region_label, COLORS.region]]) + chartBox('chExecArea') + '<div id="chExecArea_an"></div>') +
      card('pink', 'col-6', 'มุมมองที่ 2: แม่สะเรียงปี ' + y + ' เทียบ ' + b, 'เวลารอเฉลี่ย (นาที)', legend([['ปี ' + y, COLORS.hosp], ['ปี ' + b, COLORS.hospPrev]]) + chartBox('chExecYear') + '<div id="chExecYear_an"></div>') +
      card('blue', 'col-12', 'สถานะความครบถ้วนของข้อมูลแม่สะเรียง', 'ปีงบ ' + y + ' · เกณฑ์ข้อมูลน้อย n < ' + pub.policy.low_n + ' · ซ่อนค่าเมื่อ n < ' + pub.policy.suppress_below,
        '<div class="table-wrap"><table id="tbComplete"><thead><tr><th>ตัวชี้วัด</th><th class="num">n</th><th>สถานะ</th></tr></thead><tbody>' + comp.items.map(function (i) {
          var s = { ok: '<span class="st-chip st-DONE">✔ เพียงพอ</span>', low: '<span class="st-chip st-NOT_SELECTED">⚠ ข้อมูลน้อย</span>', suppressed: '<span class="st-chip st-NOT_REPORTED">ซ่อนค่า (n น้อยมาก)</span>', none: '<span class="st-chip st-NOT_REPORTED">✖ ไม่มีข้อมูล</span>' }[i.status];
          return '<tr><td>' + esc(i.label) + '</td><td class="num">' + nfmt(i.n) + '</td><td>' + s + '</td></tr>';
        }).join('') + '</tbody></table></div>') +
      '</div>';
    var keys = ['screen_wait_avg', 'doctor_wait_avg', 'pharm_wait_avg', 'lab_wait_avg', 'xray_wait_avg'];
    return { html: html, after: function () {
      barChart('chExecArea', keys.map(lab), [
        ds('แม่สะเรียง', keys.map(function (k) { return yv(p.hosp[k]); }), COLORS.hosp),
        ds(pub.target.province_label, keys.map(function (k) { return yv(p.prov[k]); }), COLORS.prov),
        ds(pub.target.region_label, keys.map(function (k) { return yv(p.region[k]); }), COLORS.region)]);
      $('chExecArea_an').outerHTML = analysisHtml(C.analyzeArea(pub, y, state.period).slice(0, 4));
      barChart('chExecYear', keys.map(lab), [
        ds('ปี ' + y, keys.map(function (k) { return yv(yr.filter(function (r) { return r.key === k; })[0].cur); }), COLORS.hosp),
        ds('ปี ' + b, keys.map(function (k) { return yv(yr.filter(function (r) { return r.key === k; })[0].base); }), COLORS.hospPrev)]);
      $('chExecYear_an').outerHTML = analysisHtml(C.analyzeYear(pub, y, b, state.period));
    } };
  }
  function lab(k) { return C.findIndicator(k).label; }
  function ds(label, data, color) { return { label: label, data: data, backgroundColor: color, borderColor: color, borderRadius: 6, maxBarThickness: 38 }; }

  // ---- ค. เทียบพื้นที่
  function renderArea() {
    var pub = state.pub, y = state.year, rows = C.areaComparison(pub, y, state.period), d = cur();
    var body = rows.map(function (r) {
      return '<tr><td>' + esc(r.label) + ' ' + kindFlag(r.kind) + '</td>' + vcell(r.hosp) + '<td class="num">' + nfmt(r.hosp.n) + '</td>' + vcell(r.prov) + '<td class="num">' + nfmt(r.prov.n) + '</td>' + vcell(r.region) + '<td class="num">' + nfmt(r.region.n) + '</td>' +
        '<td class="num ' + dcls(r.kind === 'service' ? null : r.diff_prov) + '">' + dtxt(r.diff_prov) + '</td><td class="num ' + dcls(r.kind === 'service' ? null : r.diff_region) + '">' + dtxt(r.diff_region) + '</td></tr>';
    }).join('');
    var head = '<tr><th>ตัวชี้วัด</th><th class="num">แม่สะเรียง (นาที)</th><th class="num">n</th><th class="num">' + esc(pub.target.province_label) + '</th><th class="num">n</th><th class="num">' + esc(pub.target.region_label) + '</th><th class="num">n</th><th class="num">ส่วนต่าง vs จังหวัด</th><th class="num">ส่วนต่าง vs เขต</th></tr>';
    var keys = rows.filter(function (r) { return r.key !== 'sum5'; }).map(function (r) { return r.key; });
    var html = '<h2 class="section-title">ค. ปี ' + y + ' เทียบพื้นที่ <span class="tag">' + esc(periodText()) + '</span></h2>' +
      '<div class="main-grid">' +
      card('purple', 'col-12', 'แม่สะเรียงเทียบ ' + pub.target.province_label + ' และ ' + pub.target.region_label + ' ทุกตัวชี้วัด', 'ค่าเฉลี่ยถ่วงน้ำหนักด้วยจำนวนครั้งบริการ (นาที) · หน่วยบริการในจังหวัด ' + d.coverage.hospitals_prov + ' แห่ง · ในเขต ' + d.coverage.hospitals_region + ' แห่ง',
        legend([['แม่สะเรียง', COLORS.hosp], [pub.target.province_label, COLORS.prov], [pub.target.region_label, COLORS.region]]) + chartBox('chArea', true) +
        analysisHtml(C.analyzeArea(pub, y, state.period)) +
        tableBox('tbArea', 'ตารางค่าจริง จำนวนข้อมูล และส่วนต่าง (ส่วนต่าง = แม่สะเรียง − จังหวัดหรือเขต; ค่าบวก = แม่สะเรียงใช้เวลานานกว่า)', head, body)) +
      '</div>';
    return { html: html, after: function () {
      var p = d.periods[state.period] || d.periods.ALL;
      barChart('chArea', keys.map(lab), [
        ds('แม่สะเรียง', keys.map(function (k) { return yv(p.hosp[k]); }), COLORS.hosp),
        ds(pub.target.province_label, keys.map(function (k) { return yv(p.prov[k]); }), COLORS.prov),
        ds(pub.target.region_label, keys.map(function (k) { return yv(p.region[k]); }), COLORS.region)], { horizontal: true });
    } };
  }

  // ---- ง. เทียบสองปี
  function renderYear() {
    var pub = state.pub, y = state.year, b = state.base, rows = C.yearComparison(pub, y, b, state.period);
    var dc = cur(), db = pub.data[String(b)];
    var body = rows.map(function (r) {
      return '<tr><td>' + esc(r.label) + ' ' + kindFlag(r.kind) + '</td>' + vcell(r.cur) + '<td class="num">' + nfmt(r.cur.n) + '</td>' + vcell(r.base) + '<td class="num">' + nfmt(r.base.n) + '</td>' +
        '<td class="num ' + dcls(r.kind === 'service' ? null : r.diff) + '">' + dtxt(r.diff) + '</td><td class="num">' + (r.pct === null ? '<span class="muted" title="คำนวณไม่ได้ (ไม่มีค่าหรือตัวหารเป็นศูนย์)">–</span>' : C.signed(r.pct) + '%') + '</td></tr>';
    }).join('');
    var head = '<tr><th>ตัวชี้วัด</th><th class="num">ปี ' + y + ' (นาที)</th><th class="num">n</th><th class="num">ปี ' + b + ' (นาที)</th><th class="num">n</th><th class="num">ส่วนต่าง (นาที)</th><th class="num">ร้อยละเปลี่ยนแปลง</th></tr>';
    var keys = rows.filter(function (r) { return r.key !== 'sum5'; }).map(function (r) { return r.key; });
    var same = y === b ? '<div class="banner info"><i class="fa-solid fa-circle-info"></i><div>ปีหลักและปีเปรียบเทียบเป็นปีเดียวกัน กรุณาเลือกปีเปรียบเทียบอื่น</div></div>' : '';
    var cov = '<div class="note-box"><b>ช่วงข้อมูล:</b> ปี ' + y + ' = ' + esc(C.monthsText(dc.coverage.hosp_months)) + ' (' + dc.coverage.hosp_months.length + ' เดือน) · ปี ' + b + ' = ' + esc(db ? C.monthsText(db.coverage.hosp_months) : '–') + ' (' + (db ? db.coverage.hosp_months.length : 0) + ' เดือน)' + (state.period !== 'ALL' ? ' · กำลังเทียบเดือน ' + esc(C.monthLabel(state.period)) + ' กับ ' + esc(C.monthLabel(rows[0].base_period)) : '') + '</div>';
    var html = '<h2 class="section-title">ง. แม่สะเรียงเทียบสองปี <span class="tag">ปีงบ ' + y + ' เทียบ ' + b + '</span></h2>' + same +
      '<div class="main-grid">' +
      card('pink', 'col-12', 'รพ.แม่สะเรียง ปี ' + y + ' เทียบ ' + b, 'ส่วนต่าง = ปี ' + y + ' − ปี ' + b + ' · ร้อยละใช้ปี ' + b + ' เป็นตัวหาร', legend([['ปี ' + y, COLORS.hosp], ['ปี ' + b, COLORS.hospPrev]]) + chartBox('chYear', true) + cov +
        analysisHtml(C.analyzeYear(pub, y, b, state.period)) + tableBox('tbYear', 'ตารางค่าทั้งสองปี จำนวนข้อมูล ส่วนต่าง และร้อยละเปลี่ยนแปลง', head, body)) +
      '</div>';
    return { html: html, after: function () {
      barChart('chYear', keys.map(lab), [
        ds('ปี ' + y, keys.map(function (k) { return yv(rows.filter(function (r) { return r.key === k; })[0].cur); }), COLORS.hosp),
        ds('ปี ' + b, keys.map(function (k) { return yv(rows.filter(function (r) { return r.key === k; })[0].base); }), COLORS.hospPrev)], { horizontal: true });
    } };
  }

  // ---- จ. เส้นทาง OPD
  function renderPath() {
    var pub = state.pub, y = state.year, b = state.base, d = cur(), p = d.periods[state.period] || d.periods.ALL;
    var ar = C.areaComparison(pub, y, state.period), yr = C.yearComparison(pub, y, b, state.period);
    var steps = ['screen_wait_avg', 'screen_serve_avg', 'doctor_wait_avg', 'doctor_exam_avg', 'pharm_wait_avg'];
    var flow = '<div class="flow">' + steps.map(function (k) {
      var ind = C.findIndicator(k), a = p.hosp[k];
      return '<div class="flow-step ' + ind.kind + '"><div class="t">' + esc(ind.label) + '</div><div class="v">' + (a.suppressed ? 'ซ่อน' : f1(a.v)) + '</div><div class="c">นาที · ' + (ind.kind === 'wait' ? 'เวลารอ' : 'เวลาให้บริการ') + ' · n ' + nfmt(a.n) + '</div></div>';
    }).join('') + '</div>';
    var order = ['visit_all', 'visit_total_avg', 'visit_appt_total_avg', 'screen_wait_avg', 'screen_serve_avg', 'doctor_wait_avg', 'doctor_exam_avg', 'pharm_wait_avg', 'sum5', 'lab_wait_avg', 'xray_wait_avg'];
    var body = order.map(function (k) {
      var a = ar.filter(function (r) { return r.key === k; })[0], q = yr.filter(function (r) { return r.key === k; })[0];
      var svc = a.kind === 'service';
      return '<tr><td>' + esc(a.label) + ' ' + kindFlag(a.kind) + '</td>' + vcell(a.hosp) + vcell(a.prov) + vcell(a.region) + '<td class="num ' + dcls(svc ? null : a.diff_prov) + '">' + dtxt(a.diff_prov) + '</td><td class="num ' + dcls(svc ? null : a.diff_region) + '">' + dtxt(a.diff_region) + '</td>' + vcell(q.base) + '<td class="num ' + dcls(svc ? null : q.diff) + '">' + dtxt(q.diff) + '</td></tr>';
    }).join('');
    var head = '<tr><th>ตัวชี้วัด</th><th class="num">แม่สะเรียง ' + y + '</th><th class="num">' + esc(pub.target.province_label) + '</th><th class="num">' + esc(pub.target.region_label) + '</th><th class="num">ต่าง vs จังหวัด</th><th class="num">ต่าง vs เขต</th><th class="num">แม่สะเรียง ' + b + '</th><th class="num">ต่าง vs ปี ' + b + '</th></tr>';
    var sumNote = '<div class="note-box"><b>ทำไม "ผลรวมค่าเฉลี่ย 5 จุด" ไม่เท่ากับ "OPD รวมต่อครั้ง":</b> ผลรวม 5 จุดเป็นการบวกค่าเฉลี่ยของแต่ละจุด ซึ่งแต่ละจุดคำนวณจากจำนวนครั้งบริการที่ต่างกัน (เช่น คัดกรอง n ' + nfmt(p.hosp.screen_wait_avg.n) + ', พบแพทย์ n ' + nfmt(p.hosp.doctor_wait_avg.n) + ', ห้องยา n ' + nfmt(p.hosp.pharm_wait_avg.n) + ') และไม่รวมช่วงเดินทางระหว่างจุดหรือรอผล Lab/X-ray ส่วน OPD รวมต่อครั้งวัดจากเวลามาถึงจนเสร็จสิ้นต่อ visit เฉพาะ visit ที่มีเวลาครบ (n ' + nfmt(p.hosp.visit_all.n) + ') จึงใช้ฐานคำนวณต่างกันและไม่ควรนำมาเทียบกันโดยตรง</div>' +
      '<div class="note-box"><b>เวลารอ กับ เวลาให้บริการ:</b> เวลาคัดกรองและเวลาแพทย์ตรวจเป็นเวลาให้บริการ ระบบไม่ตีความว่าเวลาสั้นกว่าหมายถึงคุณภาพการรักษาที่ดีกว่า จึงไม่ใส่สีดี/แย่ให้ส่วนต่างของตัวชี้วัดกลุ่มนี้</div>';
    var html = '<h2 class="section-title">จ. เส้นทาง OPD, Lab, X-ray และห้องยา <span class="tag">ปีงบ ' + y + ' · ' + esc(periodText()) + '</span></h2>' +
      '<div class="main-grid">' +
      card('blue', 'col-12', 'เวลาเฉลี่ยแต่ละจุดบริการของแม่สะเรียง', '<span class="flag flag-wait">เวลารอ</span> <span class="flag flag-service">เวลาให้บริการ</span>', flow + sumNote) +
      card('purple', 'col-6', 'มุมมองเทียบพื้นที่: เวลา 5 จุดบริการ', 'แท่งซ้อนตามจุดบริการ (นาที) ความยาวรวม = ผลรวมค่าเฉลี่ย 5 จุด', chartBox('chPathStack') + '<div id="chPathStack_an"></div>') +
      card('pink', 'col-6', 'มุมมองเทียบปี: เวลา 5 จุดบริการของแม่สะเรียง', 'ปี ' + y + ' เทียบ ' + b + ' (นาที)', chartBox('chPathYear')) +
      card('teal', 'col-6', 'Lab และ X-ray: เวลาสั่งตรวจถึงผลออก/ถ่ายเสร็จ', 'นาที · เทียบพื้นที่', legend([['แม่สะเรียง', COLORS.hosp], [pub.target.province_label, COLORS.prov], [pub.target.region_label, COLORS.region]]) + chartBox('chLabXray')) +
      card('orange', 'col-6', 'OPD รวมต่อครั้ง รายเดือน', 'แม่สะเรียงเทียบเขต (นาที) ทุกเดือนที่มีข้อมูล', legend([['แม่สะเรียง', COLORS.hosp], [pub.target.region_label, COLORS.region]]) + chartBox('chMonthly') + '<div id="chMonthly_an"></div>') +
      card('green', 'col-12', 'ตารางเส้นทางบริการทั้งสองมุมเปรียบเทียบ', '', tableBox('tbPath', 'ค่าจริงและส่วนต่าง (เทียบพื้นที่ และเทียบปี)', head, body)) +
      '</div>';
    return { html: html, after: function () {
      var stackColors = ['#8B5CF6', '#38BDF8', '#A855F7', '#0EA5E9', '#EC4899'];
      var areas = ['hosp', 'prov', 'region'];
      barChart('chPathStack', areas.map(areaLabel), steps.map(function (k, i) { return ds(lab(k), areas.map(function (a) { return yv(p[a][k]); }), stackColors[i]); }), { horizontal: true, stacked: true });
      var sums = areas.map(function (a) { return areaLabel(a) + ' ' + f1(p[a].sum5.v) + ' นาที'; });
      $('chPathStack_an').outerHTML = analysisHtml([{ t: 'ผลรวมค่าเฉลี่ย 5 จุด:', x: sums.join(' · ') }]);
      barChart('chPathYear', steps.map(lab), [
        ds('ปี ' + y, steps.map(function (k) { return yv(yr.filter(function (r) { return r.key === k; })[0].cur); }), COLORS.hosp),
        ds('ปี ' + b, steps.map(function (k) { return yv(yr.filter(function (r) { return r.key === k; })[0].base); }), COLORS.hospPrev)]);
      var lx = ['lab_wait_avg', 'xray_wait_avg'];
      barChart('chLabXray', lx.map(lab), [
        ds('แม่สะเรียง', lx.map(function (k) { return yv(p.hosp[k]); }), COLORS.hosp),
        ds(pub.target.province_label, lx.map(function (k) { return yv(p.prov[k]); }), COLORS.prov),
        ds(pub.target.region_label, lx.map(function (k) { return yv(p.region[k]); }), COLORS.region)]);
      monthlyChart();
    } };
  }
  function monthlyChart() {
    var pub = state.pub, pts = [];
    pub.years.slice().sort().forEach(function (y) {
      var d = pub.data[String(y)];
      d.coverage.hosp_months.forEach(function (m) { if (d.periods[m]) pts.push({ m: m, h: d.periods[m].hosp.visit_all, r: d.periods[m].region.visit_all }); });
    });
    pts.sort(function (a, b) { return a.m < b.m ? -1 : 1; });
    var gaps = pts.map(function (p, i) { return i > 0 && C.shiftMonth(pts[i - 1].m, 1) !== p.m; });
    var c = lineChart('chMonthly', pts.map(function (p) { return C.monthLabel(p.m); }), [
      { label: 'แม่สะเรียง', data: pts.map(function (p) { return yv(p.h); }), color: COLORS.hosp, gaps: gaps },
      { label: pub.target.region_label, data: pts.map(function (p) { return yv(p.r); }), color: COLORS.region, gaps: gaps }]);
    var an = [];
    if (pts.length >= 2) {
      var hv = pts.filter(function (p) { return yv(p.h) !== null; });
      if (hv.length) {
        var mx = hv.slice().sort(function (a, b) { return b.h.v - a.h.v; })[0], mn = hv.slice().sort(function (a, b) { return a.h.v - b.h.v; })[0];
        an.push({ t: 'เดือนที่สูงสุด/ต่ำสุดของแม่สะเรียง:', x: C.monthLabel(mx.m) + ' ' + f1(mx.h.v) + ' นาที / ' + C.monthLabel(mn.m) + ' ' + f1(mn.h.v) + ' นาที' });
      }
      if (gaps.some(Boolean)) an.push({ t: 'ช่วงข้อมูลขาด:', x: 'เส้นประแสดงช่วงที่ไม่มีข้อมูลระหว่างเดือน ไม่สรุปแนวโน้มข้ามช่วงที่ขาด' });
      an.push({ t: 'จำนวน visit ที่ใช้คำนวณ:', x: pts.map(function (p) { return C.monthLabel(p.m) + ' n ' + nfmt(p.h.n); }).join(', ') });
    }
    $('chMonthly_an').outerHTML = analysisHtml(an);
    return c;
  }

  // ---- ฉ. ER
  function renderEr() {
    var pub = state.pub, y = state.year, b = state.base, d = cur(), rows = C.erComparison(pub, y, b);
    function cellEr(L, f) { if (!L || !L.n) return '<td class="num muted">ไม่มีเคส</td>'; if (L.suppressed) return '<td class="num"><span class="flag flag-hide">ซ่อน</span></td>'; return '<td class="num">' + f1(L[f]) + (L.low_n ? ' <span class="flag flag-low">n น้อย</span>' : '') + '</td>'; }
    var body = rows.map(function (r) {
      return '<tr><td><span class="er-dot" style="background:' + r.color + '"></span>' + r.lv + ' ' + esc(r.chip) + ' <span class="muted">' + esc(r.th) + '</span></td>' +
        '<td class="num">' + nfmt(r.hosp.n) + '</td>' + cellEr(r.hosp, 'wait') + cellEr(r.hosp, 'los') +
        '<td class="num">' + nfmt(r.prov.n) + '</td>' + cellEr(r.prov, 'wait') + cellEr(r.prov, 'los') +
        '<td class="num">' + nfmt(r.region.n) + '</td>' + cellEr(r.region, 'wait') + cellEr(r.region, 'los') +
        '<td class="num ' + dcls(r.diff_los_prov) + '">' + dtxt(r.diff_los_prov) + '</td><td class="num ' + dcls(r.diff_los_region) + '">' + dtxt(r.diff_los_region) + '</td>' +
        '<td class="num">' + nfmt(r.hosp_base ? r.hosp_base.n : null) + '</td><td class="num ' + dcls(r.diff_los_year) + '">' + dtxt(r.diff_los_year) + '</td></tr>';
    }).join('');
    var t = { h: d.er.hosp.total, p: d.er.prov.total, r: d.er.region.total };
    body += '<tr style="font-weight:700;background:#F8FAFC"><td>รวม 5 ระดับ</td><td class="num">' + nfmt(t.h.n) + '</td>' + cellEr(t.h, 'wait') + cellEr(t.h, 'los') + '<td class="num">' + nfmt(t.p.n) + '</td>' + cellEr(t.p, 'wait') + cellEr(t.p, 'los') + '<td class="num">' + nfmt(t.r.n) + '</td>' + cellEr(t.r, 'wait') + cellEr(t.r, 'los') +
      '<td class="num ' + (t.h.low_n ? 'muted' : dcls(C.diff(t.h.los, t.p.los))) + '" title="' + (t.h.low_n ? 'n น้อย ไม่ตีความ' : '') + '">' + dtxt(C.diff(t.h.los, t.p.los)) + '</td><td class="num ' + (t.h.low_n ? 'muted' : dcls(C.diff(t.h.los, t.r.los))) + '">' + dtxt(C.diff(t.h.los, t.r.los)) + '</td><td class="num">' + nfmt(pub.data[String(b)] ? pub.data[String(b)].er.hosp.total.n : null) + '</td><td class="num">–</td></tr>';
    var head = '<tr><th rowspan="2">ระดับคัดแยก</th><th colspan="3">แม่สะเรียง ปี ' + y + '</th><th colspan="3">' + esc(pub.target.province_label) + '</th><th colspan="3">' + esc(pub.target.region_label) + '</th><th colspan="2">ส่วนต่าง LOS</th><th colspan="2">แม่สะเรียง ปี ' + b + '</th></tr>' +
      '<tr><th class="num">เคส</th><th class="num">รอแพทย์</th><th class="num">LOS</th><th class="num">เคส</th><th class="num">รอแพทย์</th><th class="num">LOS</th><th class="num">เคส</th><th class="num">รอแพทย์</th><th class="num">LOS</th><th class="num">vs จังหวัด</th><th class="num">vs เขต</th><th class="num">เคส</th><th class="num">ต่าง LOS</th></tr>';
    function kp(label, T, color) { return '<div class="kpi" style="--kc:' + color + ';--kbg:#F8FAFC"><i class="fa-solid fa-stopwatch kpi-ico"></i><div class="kpi-title">LOS รวม ' + esc(label) + '</div><div class="kpi-value">' + (T.suppressed ? 'ซ่อน' : f1(T.los)) + '</div><div class="kpi-unit">นาที</div><div class="kpi-n">n = ' + nfmt(T.n) + ' ราย · รอแพทย์เฉลี่ย ' + (T.suppressed ? 'ซ่อน' : f1(T.wait)) + ' นาที</div></div>'; }
    var monthNote = state.period !== 'ALL' ? '<div class="banner info"><i class="fa-solid fa-circle-info"></i><div>ต้นทางไม่มีข้อมูล ER รายเดือน แท็บนี้จึงแสดงข้อมูลทั้งปีงบ ' + y + '</div></div>' : '';
    var html = '<h2 class="section-title">ฉ. ห้องฉุกเฉิน ER <span class="tag">ปีงบ ' + y + ' (ทั้งปีที่มีข้อมูล)</span></h2>' + monthNote +
      '<div class="kpi-grid">' + kp('แม่สะเรียง', t.h, COLORS.hosp) + kp(pub.target.province_label, t.p, COLORS.prov) + kp(pub.target.region_label, t.r, COLORS.region) + '</div>' +
      '<div class="main-grid">' +
      card('pink', 'col-12', 'LOS (เวลาอยู่ใน ER) แยกระดับคัดแยก', 'นาที · ระดับที่ n < ' + pub.policy.suppress_below + ' ซ่อนค่า และไม่จัดอันดับเมื่อ n < ' + pub.policy.low_n, legend([['แม่สะเรียง', COLORS.hosp], [pub.target.province_label, COLORS.prov], [pub.target.region_label, COLORS.region]]) + chartBox('chEr') +
        analysisHtml(C.analyzeEr(pub, y, b)) + tableBox('tbEr', 'ตาราง ER ครบ 5 ระดับ: จำนวนเคส เวลารอแพทย์ เวลาอยู่ใน ER และส่วนต่าง', head, body)) +
      '</div>';
    return { html: html, after: function () {
      var labels = rows.map(function (r) { return r.lv + ' ' + r.chip; });
      function v(L) { return L && L.n && !L.suppressed ? L.los : null; }
      barChart('chEr', labels, [
        ds('แม่สะเรียง', rows.map(function (r) { return v(r.hosp); }), COLORS.hosp),
        ds(pub.target.province_label, rows.map(function (r) { return v(r.prov); }), COLORS.prov),
        ds(pub.target.region_label, rows.map(function (r) { return v(r.region); }), COLORS.region)]);
    } };
  }

  // ---- ช. มาตรการ
  function renderMeasures() {
    var pub = state.pub;
    if (!pub.measures) return { html: '<h2 class="section-title">ช. มาตรการลดเวลารอคอย</h2><div class="state-box">ยังไม่มีข้อมูลมาตรการในชุดข้อมูลที่เผยแพร่</div>' };
    var m = pub.measures, rows = C.measureRows(pub);
    var cards = '<div class="kpi-grid">' + C.MEASURE_CATALOG.map(function (g) {
      var hs = m.hosp[g.key], done = rows.filter(function (r) { return r.station === g.key && r.hosp_status === 'DONE'; }).length;
      var sub = hs.reported ? 'ส่งรายงานล่าสุด ' + esc(measTime(hs.updated_at)) + ' · หลักฐานแนบ ' + hs.evidence_files + ' ไฟล์' : 'ไม่ปรากฏในรายงานของแม่สะเรียง';
      return '<div class="kpi"><i class="fa-solid fa-list-check kpi-ico"></i><div class="kpi-title">' + esc(g.full) + '</div><div class="kpi-value">' + (hs.reported ? done + '/' + g.items.length : '–') + '</div><div class="kpi-unit">มาตรการที่แม่สะเรียงรายงานว่าทำ</div><div class="kpi-n">' + sub + '</div><div class="kpi-sub"><span class="chip">จังหวัดส่งรายงานหมวดนี้ ' + m.prov.stations[g.key].reported + '/' + m.prov.hospitals_total + ' รพ.</span><span class="chip">เขต ' + m.region.stations[g.key].reported + '/' + m.region.hospitals_total + ' รพ.</span></div></div>';
    }).join('') + '</div>';
    var head = '<tr><th>หมวด</th><th>มาตรการ</th><th>แม่สะเรียง</th><th class="num">จังหวัด: รพ.ที่ทำ</th><th class="num">% ของ รพ.ทั้งหมด</th><th class="num">% ของ รพ.ที่ส่งหมวดนี้</th><th class="num">เขต: รพ.ที่ทำ</th><th class="num">% ของ รพ.ทั้งหมด</th><th class="num">% ของ รพ.ที่ส่งหมวดนี้</th></tr>';
    var body = rows.map(function (r) {
      return '<tr><td>' + esc(r.station_title) + '</td><td>' + esc(r.label) + '</td><td><span class="st-chip st-' + r.hosp_status + '">' + esc(r.hosp_status_label) + '</span></td>' +
        '<td class="num">' + r.prov_count + '</td><td class="num">' + f1(r.prov_pct_all) + '% <span class="muted">(÷' + r.prov_den_all + ')</span></td><td class="num">' + (r.prov_pct_reported === null ? '–' : f1(r.prov_pct_reported) + '%') + ' <span class="muted">(÷' + r.prov_den_reported + ')</span></td>' +
        '<td class="num">' + r.region_count + '</td><td class="num">' + f1(r.region_pct_all) + '% <span class="muted">(÷' + r.region_den_all + ')</span></td><td class="num">' + (r.region_pct_reported === null ? '–' : f1(r.region_pct_reported) + '%') + ' <span class="muted">(÷' + r.region_den_reported + ')</span></td></tr>';
    }).join('');
    var html = '<h2 class="section-title">ช. มาตรการลดเวลารอคอย <span class="tag">ข้อมูลศูนย์ข้อมูลเขตสุขภาพที่ 1 อัปเดตล่าสุด ' + esc(measTime(m.updated_max)) + '</span></h2>' + '<div class="main-grid">' + measureOnePage(pub) + measureReport(pub) + '</div>' + measureBoard(pub) + cards +
      '<div class="main-grid">' +
      card('teal', 'col-12', 'ร้อยละของโรงพยาบาลที่รายงานว่าทำแต่ละมาตรการ', 'ตัวหาร = โรงพยาบาลที่ส่งรายงานหมวดนั้น · เครื่องหมาย ✔ หน้าชื่อ = แม่สะเรียงรายงานว่าทำ', legend([[pub.target.province_label, COLORS.prov], [pub.target.region_label, COLORS.region]]) + '<div class="chart-box" style="height:' + Math.max(520, rows.length * 34) + 'px"><canvas id="chMeasures" role="img" aria-label="กราฟมาตรการ"></canvas></div>' +
        analysisHtml(C.analyzeMeasures(pub)) +
        '<div class="note-box"><b>การอ่านสถานะ:</b> "รายงานว่าดำเนินการ" = เลือกข้อนี้ในแบบรายงาน · "ส่งรายงานหมวดนี้ แต่ไม่ได้เลือกข้อนี้" = ส่งรายงานหมวดนั้นแล้วแต่ไม่ได้เลือก (แบบรายงานต้นทางไม่มีช่องยืนยันว่า "ไม่ดำเนินการ") · "ไม่ปรากฏในรายงาน" = ไม่ได้ส่งรายงานหมวดนั้น จึงไม่ทราบสถานะ · ตัวหาร "รพ.ทั้งหมด" = ' + m.region.hospitals_total + ' แห่งในเขต / ' + m.prov.hospitals_total + ' แห่งในจังหวัด · ระบบไม่เชื่อมโยงมาตรการกับผลลัพธ์เวลารอคอยจนกว่าจะมีหลักฐานและข้อมูลก่อน-หลังดำเนินการ</div>' +
        tableBox('tbMeasures', 'ตารางมาตรการครบทุกข้อ (' + rows.length + ' ข้อ) พร้อมตัวหาร', head, body)) +
      '</div>';
    return { html: html, after: function () {
      var labels = rows.map(function (r) { return (r.hosp_status === 'DONE' ? '✔ ' : '') + '[' + r.station_title + '] ' + r.label.split(' — ')[0]; });
      barChart('chMeasures', labels, [
        ds(pub.target.province_label, rows.map(function (r) { return r.prov_pct_reported; }), COLORS.prov),
        ds(pub.target.region_label, rows.map(function (r) { return r.region_pct_reported; }), COLORS.region)], { horizontal: true, unit: '%', max: 100 });
    } };
  }

  // เวลาในข้อมูลมาตรการของต้นทางเป็น UTC (รูปแบบ "YYYY-MM-DD HH:MM") แปลงเป็นเวลาไทย
  function measTime(u) {
    if (!u) return '–';
    var m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(u));
    return m ? C.formatThaiDateTime(m[1] + 'T' + m[2] + ':00Z') : String(u);
  }
  function measHospLatest(m) {
    return Object.keys(m.hosp || {}).reduce(function (a, k) { var u = m.hosp[k] && m.hosp[k].updated_at; return u && u > a ? u : a; }, '') || null;
  }

  // อินโฟกราฟิกสรุปหน้าเดียว (one-page) — ตารางมาตรการ 4 หมวด แม่สะเรียง เทียบจังหวัด/เขต
  function measureOnePage(pub) {
    var S = C.measureSummary(pub);
    if (!S) return '';
    var m = pub.measures, t = S.total, pl = pub.target.province_label, rl = pub.target.region_label;
    var pc = function (v) { return v == null ? '–' : Math.round(v) + '%'; };
    var nd = function (n, d, p) { return d ? n + '/' + d + ' (' + pc(p) + ')' : '–'; };
    var icons = { SCREEN: 'fa-clipboard-list', DOCTOR: 'fa-stethoscope', PHARM: 'fa-capsules', ER: 'fa-truck-medical' };
    var pd = m.prov.hospitals_reported_any, rd = m.region.hospitals_reported_any;
    var mark = function (r) {
      if (r.status === 'DONE') return '<i class="fa-solid fa-check op-yes" title="ดำเนินการแล้ว"></i>';
      if (r.status === 'NOT_REPORTED') return '<span class="op-na">–</span>';
      return '<i class="fa-solid fa-xmark op-no" title="ยังไม่ได้เลือก"></i>' + (r.star ? '<i class="fa-solid fa-star op-star" title="รพ.ในจังหวัดทำแล้ว ≥ ' + S.star_pct + '%"></i>' : '');
    };
    var box = function (g) {
      var rows = g.rows.map(function (r, i) {
        return '<tr><td class="op-i"><span>' + (i + 1) + '</span></td><td class="op-l" title="' + esc(r.label_full) + '">' + esc(r.label) + '</td><td class="op-c">' + mark(r) + '</td><td class="op-n">' + nd(r.prov_n, r.prov_d, r.prov_pct) + '</td><td class="op-n">' + nd(r.region_n, r.region_d, r.region_pct) + '</td></tr>';
      }).join('');
      return '<section class="op-box"><h4><span class="op-ico"><i class="fa-solid ' + (icons[g.key] || 'fa-list-check') + '"></i></span>' + esc(g.full) + '</h4>' +
        '<table class="op-table"><thead><tr><th colspan="2">มาตรการ</th><th class="op-h-msr">แม่สะเรียง</th><th class="op-h-prov">จังหวัด</th><th class="op-h-reg">เขต</th></tr></thead><tbody>' + rows +
        '<tr class="op-tot"><td colspan="2">รวมหมวด (' + g.items + ' ข้อ)</td><td class="op-c"><span class="op-pill">' + (g.hosp_reported ? g.hosp_done + ' ข้อ (' + pc(g.hosp_pct) + ')' : 'ไม่ได้ส่ง') + '</span></td><td class="op-n"><b>' + pc(g.prov_pct) + '</b></td><td class="op-n"><b>' + pc(g.region_pct) + '</b></td></tr></tbody></table></section>';
    };
    var sheet = '<div class="op-sheet" id="opSheet">' +
      '<header class="op-head"><div class="op-brand"><span class="op-logo"><i class="fa-solid fa-hospital"></i></span><div><b>โรงพยาบาลแม่สะเรียง</b><small>MAESARIANG HOSPITAL</small></div></div>' +
      '<div class="op-title"><h3>สรุปมาตรการลดเวลารอคอย: <em>คัดกรอง · พบแพทย์ · รับยา · ER</em></h3><p>รพ.แม่สะเรียง เทียบ' + esc(pl) + ' (' + pd + ' รพ.) และ' + esc(rl) + ' (' + rd + ' รพ.)</p><div class="op-date"><i class="fa-regular fa-calendar-check"></i> ข้อมูลศูนย์ข้อมูลเขตสุขภาพที่ 1 อัปเดตล่าสุด <b>' + esc(measTime(m.updated_max)) + '</b> · แม่สะเรียงส่งรายงานล่าสุด <b>' + esc(measTime(measHospLatest(m))) + '</b></div></div></header>' +
      '<div class="op-grid">' + S.groups.map(box).join('') + '</div>' +
      '<section class="op-analysis"><h4><i class="fa-solid fa-magnifying-glass-chart"></i> สรุปวิเคราะห์มาตรการ</h4><ul>' + measureAnalysisItems(S).map(function (i) { return '<li><b>' + esc(i.t) + '</b> ' + esc(i.x) + '</li>'; }).join('') + '</ul></section>' +
      '<footer class="op-foot"><div class="op-sum"><i class="fa-solid fa-chart-column"></i> รวม ' + t.items + ' มาตรการ: <b>แม่สะเรียง ' + t.hosp_done + ' ข้อ (' + pc(t.hosp_pct) + ')</b> | ' + esc(pl) + ' ' + pc(t.prov_pct) + ' | ' + esc(rl) + ' ' + pc(t.region_pct) + '</div>' +
      '<div class="op-note"><b>หมายเหตุ:</b> <i class="fa-solid fa-check op-yes"></i> ดำเนินการแล้ว · <i class="fa-solid fa-xmark op-no"></i> ยังไม่ได้เลือก · <i class="fa-solid fa-star op-star"></i> รพ.ในจังหวัดทำแล้ว ≥ ' + S.star_pct + '% · n/N = รพ.ที่ทำ/รพ.ที่ส่งรายงาน (จังหวัดรวมแม่สะเรียง) · ไม่รวมข้อ "อื่นๆ (ระบุเอง)" · ที่มา: ศูนย์ข้อมูลเขตสุขภาพที่ 1</div></footer></div>';
    return '<article class="card card-top-green col-12 op-card"><div class="card-head"><div><h3>อินโฟกราฟิกสรุปมาตรการ (หน้าเดียว)</h3><div class="card-sub">ใช้ตัวเลขชุดล่าสุดที่เผยแพร่ ปรับอัตโนมัติทุกครั้งที่อัปเดตข้อมูล</div></div>' +
      '<div class="op-actions no-print"><button type="button" class="source-btn btn-xlsx" data-xlsx="tbMxAll"><i class="fa-solid fa-file-excel"></i> ส่งออก Excel</button><button type="button" class="source-btn" data-op="png"><i class="fa-solid fa-image"></i> บันทึกรูป PNG</button><button type="button" class="source-btn" data-op="print"><i class="fa-solid fa-print"></i> พิมพ์ / PDF หน้าเดียว</button></div></div>' + sheet + '</article>';
  }

  function onePageAction(kind) {
    var el = document.getElementById('opSheet');
    if (!el) return;
    if (kind === 'print') {
      document.body.classList.add('print-op');
      var done = function () { document.body.classList.remove('print-op'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      return;
    }
    exportPng(el, 'measures-onepage');
  }

  // ---- ส่งออกรูป PNG: ทุกการ์ด (info) และทุกตาราง
  function loadHtml2canvas(cb) {
    if (window.html2canvas) return cb();
    var sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
    sc.onload = cb;
    sc.onerror = function () { setState('<i class="fa-solid fa-triangle-exclamation"></i> โหลดเครื่องมือบันทึกรูปไม่สำเร็จ กรุณาใช้ปุ่มพิมพ์ / PDF แทน', 'err'); };
    document.head.appendChild(sc);
  }
  function exportPng(el, key, btn) {
    if (!el) return;
    if (btn) { btn.disabled = true; btn.setAttribute('data-label', btn.innerHTML); btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังสร้างรูป…'; }
    var done = function () { if (btn) { btn.disabled = false; btn.innerHTML = btn.getAttribute('data-label'); } };
    var mark = 'png-' + Date.now();
    el.setAttribute('data-png-root', mark);
    loadHtml2canvas(function () {
      window.html2canvas(el, {
        scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false,
        windowWidth: Math.max(document.documentElement.clientWidth, 1280),
        onclone: function (doc) {
          doc.body.classList.add('png-capture');
          var root = doc.querySelector('[data-png-root="' + mark + '"]');
          if (root && root.tagName === 'DETAILS') root.open = true;
          if (root) root.querySelectorAll('details').forEach(function (d) { d.open = true; });
        }
      }).then(function (cv) {
        el.removeAttribute('data-png-root');
        var a = document.createElement('a');
        a.href = cv.toDataURL('image/png');
        a.download = 'waittime-' + String(key || 'export').replace(/[^\w-]+/g, '-') + '-' + new Date().toISOString().slice(0, 10) + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        done();
      }, function () { el.removeAttribute('data-png-root'); done(); });
    });
  }
  var PNG_BTN = '<i class="fa-solid fa-image"></i> PNG';
  function addPngButtons() {
    var root = $('content');
    // ตาราง: ปุ่ม PNG ข้างปุ่มส่งออก Excel ของตารางที่มองเห็น
    root.querySelectorAll('[data-xlsx]').forEach(function (b) {
      var id = b.getAttribute('data-xlsx'), t = document.getElementById(id);
      if (!t || t.hidden || b.closest('.op-actions') || b.parentNode.querySelector('[data-png-table="' + id + '"]')) return;
      var x = document.createElement('button');
      x.type = 'button'; x.className = 'source-btn png-btn no-print'; x.setAttribute('data-png-table', id);
      x.title = 'บันทึกตารางนี้เป็นรูป PNG'; x.innerHTML = PNG_BTN;
      b.insertAdjacentElement('afterend', x);
    });
    // การ์ด (info): ปุ่ม PNG ที่หัวการ์ด
    root.querySelectorAll('article.card').forEach(function (c, i) {
      if (c.classList.contains('op-card')) return;
      var head = c.querySelector(':scope > .card-head');
      if (!head || head.querySelector('[data-png-card]')) return;
      if (!c.id) c.id = 'pngCard' + (i + 1);
      var x = document.createElement('button');
      x.type = 'button'; x.className = 'source-btn png-btn no-print'; x.setAttribute('data-png-card', c.id);
      x.title = 'บันทึกการ์ดนี้เป็นรูป PNG'; x.innerHTML = PNG_BTN;
      head.appendChild(x);
    });
    // แถว KPI
    root.querySelectorAll('.kpi-grid').forEach(function (g, i) {
      if (g.previousElementSibling && g.previousElementSibling.classList.contains('png-bar')) return;
      if (!g.id) g.id = 'pngKpi' + (i + 1);
      var bar = document.createElement('div');
      bar.className = 'png-bar no-print';
      bar.innerHTML = '<button type="button" class="source-btn png-btn" data-png-card="' + g.id + '" title="บันทึกการ์ดตัวเลขชุดนี้เป็นรูป PNG">' + PNG_BTN + '</button>';
      g.insertAdjacentElement('beforebegin', bar);
    });
  }
  function onPngClick(e) {
    var b = e.target.closest('[data-png-card],[data-png-table]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var tid = b.getAttribute('data-png-table');
    if (tid) {
      var t = document.getElementById(tid);
      var box = t && (t.closest('.data-table-box') || t.closest('article.card') || t.closest('.table-wrap') || t);
      return exportPng(box, state.tab + '-' + tid, b);
    }
    var cid = b.getAttribute('data-png-card');
    exportPng(document.getElementById(cid), state.tab + '-' + cid, b);
  }

  // ตารางมาตรการรายหมวด (แม่สะเรียง เทียบจังหวัด/เขต) พร้อมส่งออก Excel แบบตัวเลข
  // รายงานสรุปมาตรการ (คำนวณจาก measureSummary · วิเคราะห์อย่างเดียว ไม่เชื่อมโยงกับผลลัพธ์เวลารอ)
  function measureAnalysisItems(S) {
    var t = S.total;
    var pc = function (v) { return v == null ? '–' : Math.round(v) + '%'; };
    var cmp = function (a, b) { return a == null || b == null ? '' : a > b ? 'สูงกว่า' : a < b ? 'ต่ำกว่า' : 'เท่ากับ'; };
    var rows = [];
    S.groups.forEach(function (g) { g.rows.forEach(function (r) { rows.push({ g: g, r: r }); }); });
    var star = rows.filter(function (x) { return x.r.star; });
    var lead = rows.filter(function (x) { return x.r.status === 'DONE' && x.r.region_pct != null && x.r.region_pct < 35; });
    var notDone = rows.filter(function (x) { return x.r.status !== 'DONE'; });
    var best = S.groups.slice().sort(function (a, b) { return (b.hosp_pct || 0) - (a.hosp_pct || 0); });
    var items = [
      { t: 'ภาพรวม:', x: 'แม่สะเรียงรายงานว่าดำเนินการ ' + t.hosp_done + ' จาก ' + t.items + ' มาตรการ (' + pc(t.hosp_pct) + ') ' + cmp(t.hosp_pct, t.prov_pct) + 'ค่าเฉลี่ยจังหวัด (' + pc(t.prov_pct) + ') และ' + cmp(t.hosp_pct, t.region_pct) + 'ค่าเฉลี่ยเขต (' + pc(t.region_pct) + ')' },
      { t: 'รายหมวด:', x: best.map(function (g) { return g.title + ' ' + g.hosp_done + '/' + g.items; }).join(' · ') }
    ];
    if (lead.length) items.push({ t: 'แม่สะเรียงทำแล้ว แต่ในเขตยังทำน้อย (ต่ำกว่า 35%):', x: lead.map(function (x) { return x.r.label + ' (เขต ' + pc(x.r.region_pct) + ')'; }).join(' · ') });
    if (star.length) items.push({ t: 'ยังไม่ได้เลือก แต่ รพ.ในจังหวัดทำแล้วตั้งแต่ ' + S.star_pct + '% (★):', x: star.map(function (x) { return x.r.label + ' (จังหวัด ' + pc(x.r.prov_pct) + ')'; }).join(' · ') });
    if (notDone.length) items.push({ t: 'ข้อที่แม่สะเรียงยังไม่ได้เลือก ' + notDone.length + ' ข้อ:', x: notDone.map(function (x) { return x.r.label; }).join(' · ') });
    else items.push({ t: 'ครบทุกข้อ:', x: 'แม่สะเรียงรายงานว่าดำเนินการครบทั้ง ' + t.items + ' มาตรการ' });
    items.push({ t: 'ข้อควรระวัง:', x: 'สถานะมาจากแบบรายงานที่ รพ.เลือกเอง ระบบไม่เชื่อมโยงมาตรการกับผลลัพธ์เวลารอคอยจนกว่าจะมีหลักฐานและข้อมูลก่อน-หลังดำเนินการ' });
    return items;
  }

  function measureReport(pub) {
    var S = C.measureSummary(pub);
    if (!S) return '';
    var t = S.total, pl = pub.target.province_label, rl = pub.target.region_label;
    var pc = function (v) { return v == null ? '–' : Math.round(v) + '%'; };
    var cmp = function (a, b) { return a == null || b == null ? '' : a > b ? 'สูงกว่า' : a < b ? 'ต่ำกว่า' : 'เท่ากับ'; };
    var icons = { SCREEN: 'fa-clipboard-list', DOCTOR: 'fa-stethoscope', PHARM: 'fa-capsules', ER: 'fa-truck-medical' };
    var pd = S.groups[0] ? S.groups[0].prov_hospitals : 0, rd = S.groups[0] ? S.groups[0].region_hospitals : 0;
    var kpi = '<div class="mr-kpis">' +
      '<div class="mr-kpi mr-msr"><span>แม่สะเรียง</span><b>' + t.hosp_done + '<small>/' + t.items + ' ข้อ</small></b><em>' + pc(t.hosp_pct) + '</em></div>' +
      '<div class="mr-kpi mr-prov"><span>' + esc(pl) + ' (' + pd + ' รพ.)</span><b>' + pc(t.prov_pct) + '</b><em>เฉลี่ยร้อยละที่ทำ</em></div>' +
      '<div class="mr-kpi mr-reg"><span>' + esc(rl) + ' (' + rd + ' รพ.)</span><b>' + pc(t.region_pct) + '</b><em>เฉลี่ยร้อยละที่ทำ</em></div></div>';
    var bars = '<div class="mr-cats">' + S.groups.map(function (g) {
      var bar = function (cls, lab, v) { return '<div class="mr-bar"><span class="mr-bl">' + lab + '</span><span class="mr-track"><i class="' + cls + '" style="width:' + (v == null ? 0 : Math.min(100, v)) + '%"></i></span><b>' + pc(v) + '</b></div>'; };
      return '<div class="mr-cat"><div class="mr-cat-h"><span class="mr-ic"><i class="fa-solid ' + (icons[g.key] || 'fa-list-check') + '"></i></span>' + esc(g.full) + '<span class="mr-cnt">' + (g.hosp_reported ? g.hosp_done + '/' + g.items + ' ข้อ' : 'ไม่ได้ส่งรายงาน') + '</span></div>' +
        bar('b-msr', 'แม่สะเรียง', g.hosp_pct) + bar('b-prov', 'จังหวัด', g.prov_pct) + bar('b-reg', 'เขต', g.region_pct) + '</div>';
    }).join('') + '</div>';
    var items = measureAnalysisItems(S);
    return '<article class="card card-top-green col-12 mr-card"><div class="card-head"><div><h3>รายงานสรุปมาตรการลดเวลารอคอย</h3><div class="card-sub">รพ.แม่สะเรียง เทียบ' + esc(pl.replace(/^จ\./, 'จังหวัด')) + ' (' + pd + ' รพ.) และ' + esc(rl) + ' (' + rd + ' รพ.) ที่ส่งรายงานมาตรการ · ข้อมูลศูนย์ข้อมูลเขตสุขภาพที่ 1 อัปเดตล่าสุด ' + esc(measTime(S.updated_max)) + '</div></div></div>' +
      kpi + bars + analysisHtml(items) + '</article>';
  }

  function measureBoard(pub) {
    var S = C.measureSummary(pub);
    if (!S) return '';
    var pl = pub.target.province_label, rl = pub.target.region_label, colors = ['blue', 'purple', 'teal', 'orange'];
    var mark = function (r) {
      if (r.status === 'DONE') return '<span class="ms-yes" title="รายงานว่าดำเนินการ">✓</span>';
      if (r.status === 'NOT_REPORTED') return '<span class="ms-na" title="ไม่ปรากฏในรายงาน">–</span>';
      return '<span class="ms-no" title="ส่งรายงานหมวดนี้ แต่ไม่ได้เลือกข้อนี้">✗</span>' + (r.star ? '<span class="ms-star" title="รพ.ในจังหวัดทำแล้ว ≥ ' + S.star_pct + '%">★</span>' : '');
    };
    var nd = function (n, d, pct) { return d ? n + '/' + d + ' <span class="muted">(' + Math.round(pct) + '%)</span>' : '–'; };
    var pc = function (v) { return v == null ? '–' : Math.round(v) + '%'; };
    var xHead = '<tr><th>หมวด</th><th>ลำดับ</th><th>มาตรการ</th><th>แม่สะเรียง</th><th>ข้อที่จังหวัดทำ ≥ ' + S.star_pct + '%</th><th class="num">จังหวัด: รพ.ที่ทำ</th><th class="num">จังหวัด: รพ.ที่ส่งรายงาน</th><th class="num">จังหวัด %</th><th class="num">เขต: รพ.ที่ทำ</th><th class="num">เขต: รพ.ที่ส่งรายงาน</th><th class="num">เขต %</th></tr>';
    var xRows = function (g) {
      return g.rows.map(function (r, i) {
        return '<tr><td>' + esc(g.full) + '</td><td class="num">' + (i + 1) + '</td><td>' + esc(r.label_full) + '</td><td>' + esc(C.MEASURE_STATUS[r.status]) + '</td><td>' + (r.star ? 'ใช่' : '') + '</td><td class="num">' + r.prov_n + '</td><td class="num">' + r.prov_d + '</td><td class="num">' + (r.prov_pct == null ? '' : r.prov_pct) + '</td><td class="num">' + r.region_n + '</td><td class="num">' + r.region_d + '</td><td class="num">' + (r.region_pct == null ? '' : r.region_pct) + '</td></tr>';
      }).join('') + '<tr><td>' + esc(g.full) + '</td><td></td><td>รวมหมวด (' + g.items + ' ข้อ)</td><td>ทำ ' + g.hosp_done + ' ข้อ</td><td></td><td></td><td></td><td class="num">' + (g.prov_pct == null ? '' : g.prov_pct) + '</td><td></td><td></td><td class="num">' + (g.region_pct == null ? '' : g.region_pct) + '</td></tr>';
    };
    var boards = S.groups.map(function (g, gi) {
      var id = 'tbMx_' + g.key;
      var body = g.rows.map(function (r, i) {
        return '<tr' + (r.status === 'DONE' ? ' class="ms-done"' : '') + '><td class="ms-no-col"><span class="ms-idx">' + (i + 1) + '</span></td><td title="' + esc(r.label_full) + '">' + esc(r.label) + '</td><td class="ms-c">' + mark(r) + '</td><td class="num">' + nd(r.prov_n, r.prov_d, r.prov_pct) + '</td><td class="num">' + nd(r.region_n, r.region_d, r.region_pct) + '</td></tr>';
      }).join('');
      var foot = '<tr class="ms-total"><td colspan="2">รวมหมวด (' + g.items + ' ข้อ)</td><td class="ms-c"><span class="ms-pill">' + (g.hosp_reported ? g.hosp_done + ' ข้อ (' + pc(g.hosp_pct) + ')' : 'ไม่ได้ส่งรายงาน') + '</span></td><td class="num"><b>' + pc(g.prov_pct) + '</b></td><td class="num"><b>' + pc(g.region_pct) + '</b></td></tr>';
      var exp = '<table id="' + id + '" hidden><thead>' + xHead + '</thead><tbody>' + xRows(g) + '</tbody></table>';
      return '<article class="card card-top-' + colors[gi % 4] + ' col-6 ms-card"><div class="card-head"><div><h3>' + esc(g.full) + '</h3><div class="card-sub">' + esc(pl) + ' ' + g.prov_hospitals + ' รพ. · ' + esc(rl) + ' ' + g.region_hospitals + ' รพ. ที่ส่งรายงานหมวดนี้</div></div><button type="button" class="source-btn" data-xlsx="' + id + '"><i class="fa-solid fa-file-excel"></i> ส่งออก Excel</button></div>' +
        '<div class="table-wrap"><table class="ms-table"><thead><tr><th colspan="2">มาตรการ</th><th class="ms-c ms-h-msr">แม่สะเรียง</th><th class="num ms-h-prov">จังหวัด</th><th class="num ms-h-reg">เขต</th></tr></thead><tbody>' + body + foot + '</tbody></table></div>' + exp + '</article>';
    }).join('');
    var t = S.total;
    var allExp = '<table id="tbMxAll" hidden><thead>' + xHead + '</thead><tbody>' + S.groups.map(xRows).join('') + '<tr><td>รวมทุกหมวด</td><td></td><td>รวม ' + t.items + ' มาตรการ</td><td>ทำ ' + t.hosp_done + ' ข้อ (' + t.hosp_pct + '%)</td><td></td><td></td><td></td><td class="num">' + t.prov_pct + '</td><td></td><td></td><td class="num">' + t.region_pct + '</td></tr></tbody></table>';
    var banner = '<div class="ms-banner"><i class="fa-solid fa-chart-column"></i><div>รวม ' + t.items + ' มาตรการ: <b>แม่สะเรียง ' + t.hosp_done + ' ข้อ (' + pc(t.hosp_pct) + ')</b> · ' + esc(pl) + ' ' + pc(t.prov_pct) + ' · ' + esc(rl) + ' ' + pc(t.region_pct) + '</div><button type="button" class="source-btn" data-xlsx="tbMxAll"><i class="fa-solid fa-file-excel"></i> ส่งออก Excel ทั้ง ' + t.items + ' มาตรการ</button></div>';
    var note = '<div class="note-box"><b>วิธีอ่าน:</b> ✓ = แม่สะเรียงรายงานว่าดำเนินการ · ✗ = ส่งรายงานหมวดนี้แต่ไม่ได้เลือกข้อนี้ · ★ = แม่สะเรียงยังไม่ทำ แต่ รพ.ในจังหวัดที่ส่งรายงานทำแล้วตั้งแต่ ' + S.star_pct + '% ขึ้นไป · – = ไม่ปรากฏในรายงาน · ตัวเลข n/N = รพ.ที่ทำ / รพ.ที่ส่งรายงานมาตรการ (หมวดใดก็ได้ จังหวัดรวมแม่สะเรียง) ถ้า รพ.ไม่ได้ส่งหมวดนั้นจะนับเป็นไม่ได้ทำ · รวมหมวด = ข้อที่ทำทั้งหมด ÷ (รพ.ที่ส่งรายงาน × จำนวนข้อ) · เรียงข้อที่แม่สะเรียงทำก่อน แล้วตามร้อยละของจังหวัด</div>';
    return allExp; // ตารางรายหมวดถูกแทนด้วยอินโฟกราฟิกหน้าเดียว คงไว้เฉพาะตารางสำหรับส่งออก Excel
  }

  // ---- ซ. คุณภาพข้อมูล
  function renderQuality() {
    var pub = state.pub, src = pub.source;
    var cov = pub.years.map(function (y) {
      var c = pub.data[String(y)].coverage;
      return '<tr><td>' + y + '</td><td>' + esc(C.monthsText(c.hosp_months)) + ' (' + c.hosp_months.length + ' เดือน)</td><td>' + (c.is_partial_year ? '<span class="st-chip st-NOT_SELECTED">ข้อมูลระหว่างปี</span>' : '<span class="st-chip st-DONE">เต็มปี</span>') + '</td><td class="num">' + nfmt(c.hosp_op_days) + '</td><td class="num">' + nfmt(c.hosp_total_visits) + '</td><td class="num">' + nfmt(c.hosp_visit_time_n) + (c.hosp_total_visits ? ' <span class="muted">(' + f1(c.hosp_visit_time_n / c.hosp_total_visits * 100) + '%)</span>' : '') + '</td><td class="num">' + c.hospitals_prov + '</td><td class="num">' + c.hospitals_region + '</td><td>' + esc(C.formatThaiDateTime(c.hosp_uploaded_at)) + '</td></tr>';
    }).join('');
    var covHead = '<tr><th>ปีงบ</th><th>ช่วงข้อมูลแม่สะเรียง</th><th>สถานะ</th><th class="num">วันทำการ</th><th class="num">visit ทั้งหมด</th><th class="num">visit ที่มีเวลาครบ (ใช้คำนวณเวลารวม)</th><th class="num">รพ.ในจังหวัด</th><th class="num">รพ.ในเขต</th><th>ต้นทางอัปโหลดล่าสุด</th></tr>';
    var rs = cur().quality.hosp_row_stats || {};
    var rsBody = Object.keys(rs).map(function (k) { var s = rs[k]; return '<tr><td>' + esc(k) + '</td><td class="num">' + nfmt(s.total) + '</td><td class="num">' + nfmt(s.missing) + '</td><td class="num">' + nfmt(s.disorder) + '</td><td class="num">' + nfmt(s.overcap) + '</td><td class="num">' + nfmt(s.outscope) + '</td><td class="num">' + f1(s.excluded_pct) + '%</td></tr>'; }).join('');
    var rsHead = '<tr><th>จุดบริการ</th><th class="num">แถวที่รับ</th><th class="num">ขาดเวลา</th><th class="num">ลำดับเวลาผิด</th><th class="num">เกินเพดาน</th><th class="num">นอกขอบเขต</th><th class="num">ถูกคัดออก (ประมาณ)</th></tr>';
    var comp = C.completeness(pub, state.year);
    var miss = comp.items.filter(function (i) { return i.status !== 'ok'; });
    var defs = pub.indicators.map(function (i) { return '<li><b>' + esc(i.label) + '</b> ' + kindFlag(i.kind) + ' — ' + esc(i.full) + '</li>'; }).join('');
    var html = '<h2 class="section-title">ซ. คุณภาพข้อมูลและแหล่งอ้างอิง</h2>' +
      '<div class="main-grid">' +
      card('blue', 'col-12', 'ข้อมูลชุดที่แสดง', '', '<div class="cover-grid">' +
        ci('ชุดข้อมูล', pub.batch_id || '–') + ci('วันเผยแพร่ล่าสุด', pub.published_at ? C.formatThaiDateTime(pub.published_at) : 'ยังไม่เผยแพร่') +
        ci('ดึงข้อมูลผลงานสำเร็จล่าสุด', C.formatThaiDateTime(src.perf_fetched_at)) + ci('ดึงข้อมูลมาตรการสำเร็จล่าสุด', C.formatThaiDateTime(src.measures_fetched_at)) +
        ci('ข้อมูลศูนย์ข้อมูลเขตสุขภาพที่ 1 (เวลารอคอย) อัปเดตล่าสุด', C.formatThaiDateTime(src.perf_source_updated_max)) + ci('วิธีรับข้อมูล', src.method === 'api' ? 'ดึงจาก API สาธารณะของต้นทาง' : src.method === 'file' ? 'นำเข้าไฟล์โดยผู้ดูแล' : src.method) +
        ci('เกณฑ์ข้อมูลกลุ่มเล็ก', 'ซ่อนค่าเมื่อ n < ' + pub.policy.suppress_below + ' · ข้อมูลน้อยเมื่อ n < ' + pub.policy.low_n) + ci('สถานะการโหลดในหน้านี้', state.stale ? 'ข้อมูลชุดเดิม (โหลดใหม่ไม่สำเร็จ)' : 'โหลดสำเร็จ') +
        '</div>' + (src.note ? '<div class="note-box">' + esc(src.note) + '</div>' : '')) +
      card('purple', 'col-12', 'ช่วงที่ข้อมูลครอบคลุม', 'ข้อมูลปีงบประมาณที่ยังไม่ครบ 12 เดือนเป็นข้อมูลระหว่างปี การเทียบกับข้อมูลเต็มปีหรือช่วงเดือนต่างกันต้องระวังผลจากฤดูกาล', tableBox('tbCoverage', 'ความครอบคลุมรายปี', covHead, cov)) +
      card('orange', 'col-6', 'ข้อมูลที่ขาดหายหรือไม่เพียงพอ (ปีงบ ' + state.year + ')', 'ค่า 0 กับ "ไม่มีข้อมูล" แยกกัน: ช่องว่างแสดง "ไม่มีข้อมูล" ไม่ถูกแทนด้วย 0', miss.length ? '<ul class="def-list">' + miss.map(function (i) { return '<li>' + esc(i.label) + ': ' + ({ none: 'ไม่มีข้อมูล', low: 'ข้อมูลน้อย (n=' + nfmt(i.n) + ')', suppressed: 'ซ่อนค่า (n=' + nfmt(i.n) + ')' }[i.status]) + '</li>'; }).join('') + '</ul>' : '<div class="insight good"><strong>ครบทุกตัวชี้วัด</strong>ทุกตัวชี้วัดมี n ≥ ' + pub.policy.low_n + '</div>') +
      card('teal', 'col-6', 'การคัดกรองข้อมูลของต้นทาง (แม่สะเรียง ปีงบ ' + state.year + ')', 'จำนวนแถวที่ต้นทางรับและคัดออกตามกฎความสมเหตุสมผล (rules v' + esc(cur().coverage.rules_version || '–') + ')', rsBody ? tableBox('tbRowStats', 'สถิติการคัดกรองแถว', rsHead, rsBody) : '<div class="muted">ไม่มีข้อมูล</div>') +
      card('green', 'col-12', 'แหล่งอ้างอิงและคำอธิบายตัวชี้วัด', '', '<ul class="def-list">' +
        '<li>หน้าเว็บต้นทาง: ' + src.pages.map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>'; }).join(' · ') + '</li>' +
        '<li>ช่องทางข้อมูล (API สาธารณะ อ่านอย่างเดียว): ' + src.api.map(esc).join(' · ') + '</li>' +
        '<li>ผู้ให้บริการข้อมูล: ' + esc(src.name) + '</li>' +
        '<li>สูตร: ค่าเฉลี่ยของจังหวัด/เขต = ค่าเฉลี่ยถ่วงน้ำหนักด้วยจำนวนครั้งบริการ (Σ ค่าเฉลี่ย×n ÷ Σ n) ปัดทศนิยม 1 ตำแหน่ง ตรงกับวิธีของหน้าเว็บต้นทาง · ส่วนต่างพื้นที่ = แม่สะเรียง − จังหวัด/เขต · ส่วนต่างปี = ปีหลัก − ปีเปรียบเทียบ · ร้อยละเปลี่ยนแปลง = ส่วนต่าง ÷ ปีเปรียบเทียบ × 100 (ไม่คำนวณเมื่อตัวหารเป็น 0 หรือไม่มีค่า)</li>' +
        '</ul><h4>คำอธิบายตัวชี้วัด</h4><ul class="def-list">' + defs + '<li><b>ER LOS</b> — เวลาอยู่ในห้องฉุกเฉินเฉลี่ย แยก 5 ระดับคัดแยก (แดง ส้ม เหลือง เขียว ขาว); <b>รอแพทย์</b> — เวลารอพบแพทย์เฉลี่ย</li></ul>') +
      '</div>';
    return { html: html };
    function ci(k, v) { return '<div class="cover-item"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>'; }
  }

  // ------------------------------------------------------------ charts
  function chartReady() { return typeof window.Chart !== 'undefined'; }
  function barChart(id, labels, datasets, opt) {
    opt = opt || {};
    var el = $(id); if (!el) return null;
    if (!chartReady()) { el.parentElement.innerHTML = '<div class="muted" style="padding:20px">โหลดไลบรารีกราฟไม่ได้ ดูตัวเลขได้จากตาราง</div>'; return null; }
    var unit = opt.unit || ' นาที', horizontal = !!opt.horizontal, stacked = !!opt.stacked;
    var valueAxis = { beginAtZero: true, min: 0, stacked: stacked, title: { display: true, text: unit === '%' ? 'ร้อยละ' : 'นาที' }, grid: { color: '#EEF2F7' } };
    if (opt.max) valueAxis.max = opt.max;
    var catAxis = { stacked: stacked, grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 } } };
    var c = new Chart(el, {
      type: 'bar',
      data: { labels: labels, datasets: datasets },
      options: {
        indexAxis: horizontal ? 'y' : 'x', responsive: true, maintainAspectRatio: false,
        layout: { padding: { top: horizontal ? 4 : 22, right: horizontal ? 46 : 8 } },
        scales: horizontal ? { x: valueAxis, y: catAxis } : { y: valueAxis, x: catAxis },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: function (ctx) { var v = ctx.raw; return ctx.dataset.label + ': ' + (v === null ? 'ไม่มีข้อมูล/ซ่อน' : f1(v) + unit); } } },
          datalabels: stacked ? { color: '#fff', font: { size: 10, weight: '700' }, display: function (ctx) { var v = ctx.dataset.data[ctx.dataIndex]; return v !== null && v >= 8; }, formatter: function (v) { return f1(v); } }
            : { anchor: 'end', align: 'end', offset: 2, clamp: true, color: '#334155', font: { size: 10, weight: '700' }, display: function (ctx) { return ctx.dataset.data[ctx.dataIndex] !== null; }, formatter: function (v) { return f1(v); } }
        }
      }
    });
    charts[id] = c;
    return c;
  }
  function lineChart(id, labels, series) {
    var el = $(id); if (!el) return null;
    if (!chartReady()) { el.parentElement.innerHTML = '<div class="muted" style="padding:20px">โหลดไลบรารีกราฟไม่ได้</div>'; return null; }
    var c = new Chart(el, {
      type: 'line',
      data: { labels: labels, datasets: series.map(function (s) {
        return { label: s.label, data: s.data, borderColor: s.color, backgroundColor: s.color, borderWidth: 3, tension: 0.25, pointRadius: 5, pointBackgroundColor: s.color, pointBorderColor: '#fff', pointBorderWidth: 2, spanGaps: true,
          segment: { borderDash: function (ctx) { return s.gaps[ctx.p1DataIndex] ? [6, 5] : undefined; } },
          datalabels: { align: 'top', offset: 6, color: '#fff', backgroundColor: s.color, borderRadius: 4, padding: { top: 2, bottom: 1, left: 4, right: 4 }, font: { size: 10, weight: '700' }, display: function (ctx) { return ctx.dataset.data[ctx.dataIndex] !== null; }, formatter: function (v) { return f1(v); } } };
      }) },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 26, right: 16, left: 8 } },
        scales: { y: { beginAtZero: true, min: 0, title: { display: true, text: 'นาที' }, grid: { color: '#EEF2F7' } }, x: { grid: { display: false } } },
        plugins: { legend: { display: false } } }
    });
    charts[id] = c;
    return c;
  }

  // ------------------------------------------------------------ Excel export (ตัวเลขเป็น number ช่องว่างคงว่าง)
  function tableToAoa(table) {
    var aoa = [];
    table.querySelectorAll('tr').forEach(function (tr) {
      var row = [];
      tr.querySelectorAll('th,td').forEach(function (cell) {
        var t = cell.textContent.replace(/\s+/g, ' ').trim();
        var span = Number(cell.getAttribute('colspan') || 1);
        var num = t.replace(/[▲▼±%]/g, '').replace(/\(÷\d+\)/, '').replace(/−/g, '-').replace(/,/g, '').replace(/\s*n น้อย$/, '').trim();
        var v = /^[+-]?\d+(\.\d+)?$/.test(num) ? Number(num) : (t === '–' || t === 'ไม่มีข้อมูล' ? '' : t);
        row.push(v);
        for (var i = 1; i < span; i++) row.push('');
      });
      aoa.push(row);
    });
    return aoa;
  }
  function exportTable(id) {
    var t = $(id);
    if (!t) return;
    if (typeof XLSX === 'undefined') { alertBox('โหลดไลบรารีส่งออก Excel ไม่ได้'); return; }
    var aoa = tableToAoa(t);
    aoa.unshift([]); aoa.unshift(['แหล่งข้อมูล: ศูนย์ข้อมูลเขตสุขภาพที่ 1 · ชุดข้อมูล ' + (state.pub.batch_id || '-') + ' · เผยแพร่ ' + C.formatThaiDateTime(state.pub.published_at) + ' · ปีงบ ' + state.year + ' เทียบ ' + state.base + ' · ' + periodText()]);
    aoa.unshift(['แดชบอร์ดประเมินผลการดำเนินงานด้านระยะเวลารอคอยผู้ป่วยนอก (OPD) และผู้ป่วยฉุกเฉิน (ER) โรงพยาบาลแม่สะเรียง จังหวัดแม่ฮ่องสอน — พัฒนาโดย กลุ่มงานประกันสุขภาพและยุทธศาสตร์ โรงพยาบาลแม่สะเรียง']);
    var wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = (aoa[3] || []).map(function (h, c) { return { wch: Math.min(60, Math.max.apply(null, aoa.slice(3).map(function (r) { return String(r[c] == null ? '' : r[c]).length; })) + 2) }; });
    XLSX.utils.book_append_sheet(wb, ws, 'data');
    XLSX.writeFile(wb, 'waittime-msr-' + id + '-' + state.year + '-' + new Date().toISOString().slice(0, 10) + '.xlsx', { compression: true });
  }
  function alertBox(msg) { $('banners').insertAdjacentHTML('beforeend', '<div class="banner error"><i class="fa-solid fa-circle-exclamation"></i><div>' + esc(msg) + '</div></div>'); }
  function downloadJson() {
    var blob = new Blob([JSON.stringify(state.pub, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'waittime-msr-public-summary-' + (state.pub.batch_id || 'data') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
  }

  // ------------------------------------------------------------ home / events
  function isOnHome() { return state.tab === 'exec' && state.year === state.defaults.year && state.base === state.defaults.base && state.period === 'ALL'; }
  function updateHomeFab() { var f = $('homeFab'); if (f && state.defaults) f.hidden = !(window.scrollY > 500 || !isOnHome()); }
  function goHome() {
    if (!state.pub) return;
    state.tab = 'exec'; state.year = state.defaults.year; state.base = state.defaults.base; state.period = 'ALL';
    syncFilters(); renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function bind() {
    if (window.Chart) {
      if (window.ChartDataLabels) Chart.register(window.ChartDataLabels);
      Chart.defaults.font.family = '"Noto Sans Thai","Segoe UI",Tahoma,sans-serif';
      Chart.defaults.color = '#475569';
      Chart.defaults.plugins.tooltip.padding = 10;
    }
    // กดแท็บ = เปลี่ยน URL แล้วโหลดข้อมูลล่าสุดใหม่ (เหมือนรีเฟรช) · Ctrl/กลางเมาส์ = เปิดแท็บใหม่ตามปกติ
    $('viewTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]'); if (!b || !state.pub) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;
      e.preventDefault(); state.tab = b.getAttribute('data-tab');
      try { history.pushState(null, '', stateUrl()); } catch (x) { /* file:// */ }
      load();
    });
    window.addEventListener('popstate', function () { if (state.pub) load(); });
    window.addEventListener('hashchange', function () { if (state.pub) load(); });
    $('viewTabs').addEventListener('keydown', function (e) {
      if (['ArrowRight', 'ArrowLeft'].indexOf(e.key) < 0 || !state.pub) return;
      var i = TABS.map(function (t) { return t.id; }).indexOf(state.tab); i = (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
      state.tab = TABS[i].id; renderAll(); $('tab-' + state.tab).focus();
    });
    $('fYear').addEventListener('change', function () { state.year = Number(this.value); syncFilters(); renderAll(); });
    $('fBase').addEventListener('change', function () { state.base = Number(this.value); renderAll(); });
    $('fPeriod').addEventListener('change', function () { state.period = this.value; syncFilters(); renderAll(); });
    $('content').addEventListener('click', function (e) { var b = e.target.closest('[data-xlsx]'); if (b) { e.preventDefault(); exportTable(b.getAttribute('data-xlsx')); } });
    $('content').addEventListener('click', onPngClick, true);
    var pngTimer = null;
    new MutationObserver(function () { clearTimeout(pngTimer); pngTimer = setTimeout(addPngButtons, 120); }).observe($('content'), { childList: true, subtree: true });
    $('content').addEventListener('click', function (e) { var b = e.target.closest('[data-op]'); if (b) { e.preventDefault(); onePageAction(b.getAttribute('data-op')); } });
    $('homeBtn').addEventListener('click', goHome);
    $('homeFab').addEventListener('click', goHome);
    $('refreshBtn').addEventListener('click', load);
    // ลิงก์หน้าผู้ดูแล (GAS Web App) ระบบตรวจสิทธิ์อีเมลฝั่งเซิร์ฟเวอร์ ลิงก์นี้ไม่ใช่ความลับ
    var adm = String(CFG.adminUrl || '');
    if (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(adm)) { $('adminLink').href = adm; $('adminLink').hidden = false; }
    $('printBtn').addEventListener('click', function () { window.print(); });
    $('downloadBtn').addEventListener('click', downloadJson);
    window.addEventListener('scroll', updateHomeFab, { passive: true });
  }
  bind();
  load();
})();
