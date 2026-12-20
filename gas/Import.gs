/**
 * Import.gs — ตัวนำเข้า (แยกผลงาน / มาตรการ), ตรวจข้อมูล และจัดเตรียมชุดข้อมูล (stage)
 * การนำเข้าไม่ทำให้ข้อมูลเผยแพร่ทันที: ชุดข้อมูลมีสถานะ STAGED จนกว่าผู้ดูแลจะกด "เผยแพร่ข้อมูล"
 */

/** ดึงข้อมูลจากเว็บ (ทั้งผลงานและมาตรการ) */
function runFetchFromWeb_(user) {
  var cfg = getConfig_();
  var perf = fetchSourceJson_(cfg.SOURCE_SUMMARY_URL);
  var meas = fetchSourceJson_(cfg.SOURCE_MEASURES_URL);
  var fetchedAt = nowIso_();
  var notes = [];
  if (!perf.ok) {
    log_('', user, 'FETCH', perf.url, 'FAILED', '', 0, [perf.status + ': ' + perf.message], [], 'ดึงข้อมูลผลงานไม่สำเร็จ ข้อมูลที่เผยแพร่อยู่ไม่ถูกแก้ไข');
    return { ok: false, stage: 'fetch', fetch: { perf: strip_(perf), measures: strip_(meas) }, message: 'ดึงข้อมูลผลงานจากเว็บไม่สำเร็จ (' + perf.status + ') — ' + perf.message };
  }
  if (!meas.ok) notes.push('ดึงมาตรการไม่สำเร็จ (' + meas.status + ') ใช้ข้อมูลมาตรการชุดล่าสุดที่ผ่านการตรวจแทน');
  var res = stageBatch_({
    user: user, action: 'FETCH',
    perfText: perf.text, perfSource: 'api:' + perf.url, perfFetchedAt: fetchedAt,
    measText: meas.ok ? meas.text : null, measSource: meas.ok ? 'api:' + meas.url : null, measFetchedAt: meas.ok ? fetchedAt : null,
    method: 'api', notes: notes
  });
  res.fetch = { perf: strip_(perf), measures: strip_(meas) };
  return res;
}
function strip_(r) { return { ok: r.ok, url: r.url, status: r.status, message: r.message || '' }; }

/**
 * นำเข้าไฟล์
 * kind: perf-json | perf-csv | measures-json | measures-csv
 */
function runImportFile_(user, kind, filename, text) {
  if (typeof text !== 'string' || !text.length) throw new Error('ไฟล์ว่าง');
  if (text.length > 20 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 20 MB');
  var src = 'file:' + String(filename || '').replace(/[^\w.\-ก-๙ ]/g, '_').slice(0, 120);
  var at = nowIso_();
  var perfText = null, measText = null, preErrors = [];
  if (kind === 'perf-json') perfText = text;
  else if (kind === 'measures-json') measText = text;
  else if (kind === 'perf-csv') {
    var p = WTCore.parsePerfCsv(text);
    if (p.errors.length) preErrors = p.errors; else perfText = JSON.stringify(p.records);
  } else if (kind === 'measures-csv') {
    var m = WTCore.parseMeasuresCsv(text);
    if (m.errors.length) preErrors = m.errors; else measText = JSON.stringify(m.list);
  } else throw new Error('ไม่รู้จักชนิดไฟล์: ' + kind);
  if (preErrors.length) {
    log_('', user, 'IMPORT_FILE', src, 'REJECTED', '', 0, preErrors, [], 'ไฟล์ไม่ผ่านการตรวจโครงสร้าง ข้อมูลเดิมไม่ถูกแก้ไข');
    return { ok: false, stage: 'parse', errors: preErrors, warnings: [], message: 'ไฟล์ไม่ผ่านการตรวจโครงสร้าง' };
  }
  return stageBatch_({ user: user, action: 'IMPORT_FILE', perfText: perfText, perfSource: perfText ? src : null, perfFetchedAt: perfText ? at : null,
    measText: measText, measSource: measText ? src : null, measFetchedAt: measText ? at : null, method: 'file', notes: [] });
}

/** นำเข้าจากแท็บในสเปรดชีต (วางข้อมูลที่คัดลอกจาก Excel) */
function runImportFromTab_(user, kind) {
  var name = kind === 'perf' ? SHEETS.IMPORT_PERF : SHEETS.IMPORT_MEAS;
  var v = getSheet_(name).getDataRange().getDisplayValues();
  if (v.length < 2) throw new Error('แท็บ "' + name + '" ยังไม่มีข้อมูล (แถวที่ 1 = หัวคอลัมน์)');
  var csv = WTCore.toCsv(v);
  return runImportFile_(user, kind === 'perf' ? 'perf-csv' : 'measures-csv', 'tab:' + name, csv);
}

function parseJsonSafe_(text, label) {
  try { return { ok: true, data: JSON.parse(text) }; }
  catch (e) { return { ok: false, error: label + ': ไม่ใช่ JSON ที่ถูกต้อง (' + e.message + ')' }; }
}
function cleanRecords_(arr) {
  return arr.map(function (r) { var o = {}; Object.keys(r).forEach(function (k) { if (k !== '_row') o[k] = r[k]; }); return o; });
}

/**
 * แกนการจัดเตรียมชุดข้อมูล
 * ควบคุมการกดซ้ำ/งานพร้อมกันด้วย LockService และตรวจข้อมูลซ้ำด้วย hash
 */
function stageBatch_(o) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, stage: 'lock', message: 'มีผู้ดูแลกำลังนำเข้าหรือเผยแพร่อยู่ กรุณารอสักครู่แล้วลองใหม่' };
  try {
    CONFIG_CACHE_ = null;
    var opts = coreOpts_();
    var errors = [], warnings = (o.notes || []).slice();
    var perfText = o.perfText, measText = o.measText, perfSrc = o.perfSource, measSrc = o.measSource;
    var perfAt = o.perfFetchedAt, measAt = o.measFetchedAt;
    if (!perfText) {
      var lp = loadLatestRaw_('perf');
      if (!lp) return reject_(o, ['ยังไม่มีข้อมูลผลงานที่ผ่านการตรวจ กรุณาดึงจากเว็บหรือนำเข้าไฟล์ผลงานก่อน'], []);
      perfText = lp.text; perfSrc = lp.source + ' (ชุดเดิม ' + lp.batch_id + ')'; perfAt = lp.received_at;
    }
    if (!measText) {
      var lm = loadLatestRaw_('measures');
      if (lm) { measText = lm.text; measSrc = lm.source + ' (ชุดเดิม ' + lm.batch_id + ')'; measAt = lm.received_at; }
      else warnings.push('ยังไม่มีข้อมูลมาตรการ แท็บมาตรการจะแสดงว่าไม่มีข้อมูล');
    }
    var pj = parseJsonSafe_(perfText, 'ข้อมูลผลงาน');
    if (!pj.ok) return reject_(o, [pj.error], warnings);
    var perf = pj.data;
    var vp = WTCore.validatePerformance(perf, opts);
    errors = errors.concat(vp.errors); warnings = warnings.concat(vp.warnings);
    var meas = [];
    if (measText) {
      var mj = parseJsonSafe_(measText, 'ข้อมูลมาตรการ');
      if (!mj.ok) errors.push(mj.error);
      else { meas = mj.data; var vm = WTCore.validateMeasures(meas); errors = errors.concat(vm.errors); warnings = warnings.concat(vm.warnings); }
    }
    if (errors.length) return reject_(o, errors, warnings, perf.length);
    perf = cleanRecords_(perf);
    var std = WTCore.normalizePerformance(perf);
    var dup = WTCore.findDuplicateKeys(std);
    if (dup.length) return reject_(o, ['พบคีย์ข้อมูลมาตรฐานซ้ำ ' + dup.length + ' รายการ เช่น ' + dup[0]], warnings, perf.length);

    var hash = WTCore.hashPayload({ perf: perf, measures: meas });
    var same = findSnapshotByHash_(hash);
    if (same) {
      log_(same.batch_id, o.user, o.action, perfSrc, 'DUPLICATE', hash, perf.length, [], warnings, 'ข้อมูลเหมือนชุด ' + same.batch_id + ' ทุกประการ ไม่สร้างรายการซ้ำ');
      return { ok: true, duplicate: true, batch_id: same.batch_id, status: same.status, errors: [], warnings: warnings, message: 'ข้อมูลเหมือนชุด ' + same.batch_id + ' ที่มีอยู่แล้ว ไม่ได้สร้างรายการใหม่' };
    }

    var batchId = newBatchId_();
    while (listSnapshots_().some(function (s) { return s.batch_id === batchId; })) batchId += 'x';
    var pub = WTCore.buildPublicSummary(perf, meas, {
      system_version: APP_VERSION, batch_id: batchId, generated_at: nowIso_(),
      source: { method: o.method, perf_fetched_at: perfAt, measures_fetched_at: measAt, note: (o.notes || []).join(' ') }
    }, opts);
    var vpub = WTCore.validatePublicSummary(pub);
    if (!vpub.ok) return reject_(o, vpub.errors, warnings, perf.length);

    // เขียนเป็นชุด (batch write)
    saveRaw_(batchId, 'perf', perfSrc, JSON.stringify(perf));
    if (meas.length) saveRaw_(batchId, 'measures', measSrc, JSON.stringify(meas));
    replaceRows_(SHEETS.STD, std.map(function (r) { return r.concat([batchId]); }));
    replaceRows_(SHEETS.OPD, opdRows_(batchId, pub));
    replaceRows_(SHEETS.ER, erRows_(batchId, pub));
    replaceRows_(SHEETS.MEASURES, measureSheetRows_(batchId, meas));
    saveSnapshot_(batchId, hash, JSON.stringify(pub));
    log_(batchId, o.user, o.action, perfSrc + (measSrc ? ' | ' + measSrc : ''), 'STAGED', hash, perf.length, [], warnings, 'ผ่านการตรวจ รอผู้ดูแลตรวจผลและกดเผยแพร่');
    pruneBatches_();
    return { ok: true, batch_id: batchId, status: 'STAGED', errors: [], warnings: warnings, stats: vp.stats, message: 'นำเข้าสำเร็จ ชุด ' + batchId + ' (ยังไม่เผยแพร่)' };
  } finally {
    lock.releaseLock();
  }
}
function reject_(o, errors, warnings, n) {
  log_('', o.user, o.action, o.perfSource || o.measSource || '', 'REJECTED', '', n || 0, errors, warnings, 'ไม่ผ่านการตรวจ ข้อมูลเดิมและชุดที่เผยแพร่ไม่ถูกแก้ไข');
  return { ok: false, stage: 'validate', errors: errors, warnings: warnings || [], message: 'ข้อมูลไม่ผ่านการตรวจ ' + errors.length + ' รายการ (ข้อมูลที่เผยแพร่อยู่ไม่ถูกแก้ไข)' };
}

function opdRows_(batchId, pub) {
  var rows = [];
  pub.years.forEach(function (y) {
    var d = pub.data[String(y)];
    Object.keys(d.periods).forEach(function (per) {
      ['hosp', 'prov', 'region'].forEach(function (a) {
        WTCore.OPD_INDICATORS.forEach(function (ind) {
          var x = d.periods[per][a][ind.key] || {};
          rows.push([batchId, y, per, a, ind.key, ind.label, ind.kind, x.v, x.n, x.suppressed ? 'ซ่อน (n น้อย)' : x.low_n ? 'ข้อมูลน้อย' : '']);
        });
      });
    });
  });
  return rows;
}
function erRows_(batchId, pub) {
  var rows = [];
  pub.years.forEach(function (y) {
    var d = pub.data[String(y)];
    ['hosp', 'prov', 'region'].forEach(function (a) {
      WTCore.ER_LEVELS.forEach(function (L) {
        var x = d.er[a].levels[L.lv];
        rows.push([batchId, y, a, L.lv, L.chip, x.n, x.wait, x.los, x.suppressed ? 'ซ่อน (n น้อย)' : x.low_n ? 'ข้อมูลน้อย' : '']);
      });
      var t = d.er[a].total;
      rows.push([batchId, y, a, 'รวม', '', t.n, t.wait, t.los, t.suppressed ? 'ซ่อน (n น้อย)' : t.low_n ? 'ข้อมูลน้อย' : '']);
    });
  });
  return rows;
}
function measureSheetRows_(batchId, meas) {
  var rows = [];
  meas.forEach(function (h) {
    var st = WTCore.hospitalMeasureStatus(h);
    WTCore.MEASURE_CATALOG.forEach(function (g) {
      g.items.forEach(function (it) {
        var s = st[g.key];
        rows.push([batchId, h.code, h.name || '', h.province, g.key, it.id, it.label, s.items[it.id], WTCore.MEASURE_STATUS[s.items[it.id]], s.updated_at || '', s.evidence_files]);
      });
    });
  });
  return rows;
}
