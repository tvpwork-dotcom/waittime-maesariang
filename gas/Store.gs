/**
 * Store.gs — อ่าน/เขียนชีตแบบเป็นชุด และเก็บข้อความยาวแบบแบ่งท่อน (เซลล์รับได้ ~50,000 ตัวอักษร)
 */
var CHUNK_SIZE = 45000;

function chunkText_(text) {
  var out = [];
  for (var i = 0; i < text.length; i += CHUNK_SIZE) out.push(text.substring(i, i + CHUNK_SIZE));
  return out.length ? out : [''];
}
/** เขียนทับทั้งชีต (คงหัวตาราง) ด้วยการเรียก setValues ครั้งเดียว */
function replaceRows_(sheetName, rows) {
  var sh = getSheet_(sheetName), h = HEADERS[sheetName];
  sh.clearContents();
  sh.getRange(1, 1, 1, h.length).setValues([h]);
  if (rows.length) sh.getRange(2, 1, rows.length, h.length).setValues(rows.map(function (r) { return fitRow_(r, h.length); }));
}
/** ต่อท้ายหลายแถวในครั้งเดียว */
function appendRows_(sheetName, rows) {
  if (!rows.length) return;
  var sh = getSheet_(sheetName), h = HEADERS[sheetName];
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows.map(function (r) { return fitRow_(r, h.length); }));
}
function fitRow_(r, n) {
  var o = r.slice(0, n);
  while (o.length < n) o.push('');
  return o.map(function (v) { return v === null || v === undefined ? '' : v; });
}
function readRows_(sheetName) {
  var v = getSheet_(sheetName).getDataRange().getValues();
  return v.length > 1 ? v.slice(1) : [];
}

// ---------------- ข้อมูลรับเข้า (raw)
function saveRaw_(batchId, kind, source, text) {
  var parts = chunkText_(text), at = nowIso_();
  appendRows_(SHEETS.RAW, parts.map(function (t, i) { return [batchId, kind, source, at, i + 1, parts.length, t]; }));
}
/** ข้อมูลรับเข้าล่าสุดของชนิดนั้นที่อยู่ในชุดข้อมูลที่ผ่านการตรวจ */
function loadLatestRaw_(kind) {
  var okBatches = {};
  readRows_(SHEETS.SNAPSHOT).forEach(function (r) { okBatches[r[0]] = 1; });
  var rows = readRows_(SHEETS.RAW).filter(function (r) { return r[1] === kind && okBatches[r[0]]; });
  if (!rows.length) return null;
  var last = rows[rows.length - 1][0];
  var mine = rows.filter(function (r) { return r[0] === last; }).sort(function (a, b) { return a[4] - b[4]; });
  return { batch_id: last, source: mine[0][2], received_at: mine[0][3], text: mine.map(function (r) { return r[6]; }).join('') };
}

// ---------------- ชุดข้อมูล (snapshot)
function saveSnapshot_(batchId, hash, json) {
  var parts = chunkText_(json), at = nowIso_();
  appendRows_(SHEETS.SNAPSHOT, parts.map(function (t, i) { return [batchId, at, 'STAGED', hash, '', '', i + 1, parts.length, t]; }));
}
function listSnapshots_() {
  var map = {}, order = [];
  readRows_(SHEETS.SNAPSHOT).forEach(function (r) {
    if (!map[r[0]]) { map[r[0]] = { batch_id: r[0], created_at: String(r[1]), status: r[2], hash: r[3], published_at: String(r[4] || ''), published_by: r[5], chunks: 0 }; order.push(r[0]); }
    map[r[0]].chunks++;
  });
  return order.map(function (k) { return map[k]; });
}
function loadSnapshotJson_(batchId) {
  var rows = readRows_(SHEETS.SNAPSHOT).filter(function (r) { return r[0] === batchId; }).sort(function (a, b) { return a[6] - b[6]; });
  if (!rows.length) throw new Error('ไม่พบชุดข้อมูล ' + batchId);
  if (rows.length !== Number(rows[0][7])) throw new Error('ชุดข้อมูล ' + batchId + ' ไม่ครบท่อน (ไฟล์เสีย)');
  return rows.map(function (r) { return r[8]; }).join('');
}
function findSnapshotByHash_(hash) {
  var s = listSnapshots_().filter(function (x) { return x.hash === hash; });
  return s.length ? s[s.length - 1] : null;
}
/** ปรับสถานะชุดข้อมูล: ชุดที่เผยแพร่ใหม่ = PUBLISHED, ชุดที่เคยเผยแพร่ = SUPERSEDED */
function setSnapshotStatus_(batchId, status, publishedAt, publishedBy) {
  var sh = getSheet_(SHEETS.SNAPSHOT), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (v[i][0] === batchId) { v[i][2] = status; if (publishedAt) { v[i][4] = publishedAt; v[i][5] = publishedBy || ''; } }
    else if (status === 'PUBLISHED' && v[i][2] === 'PUBLISHED') v[i][2] = 'SUPERSEDED';
  }
  if (v.length > 1) sh.getRange(2, 1, v.length - 1, v[0].length).setValues(v.slice(1));
}
/** เก็บเฉพาะ KEEP_BATCHES ชุดล่าสุด (ไม่ลบชุดที่เผยแพร่อยู่) */
function pruneBatches_() {
  var keep = Number(getConfig_().KEEP_BATCHES) || 15;
  var published = prop_('PUBLISHED_BATCH_ID');
  var snaps = listSnapshots_();
  var keepIds = {};
  snaps.slice(-keep).forEach(function (s) { keepIds[s.batch_id] = 1; });
  if (published) keepIds[published] = 1;
  [SHEETS.SNAPSHOT, SHEETS.RAW].forEach(function (name) {
    var rows = readRows_(name);
    var kept = rows.filter(function (r) { return keepIds[r[0]]; });
    if (kept.length !== rows.length) replaceRows_(name, kept);
  });
}

// ---------------- ประวัติ
function log_(batchId, user, action, source, status, hash, records, errors, warnings, message) {
  appendRows_(SHEETS.LOG, [[nowIso_(), batchId || '', user || '', action, source || '', status, hash || '', records || 0,
    (errors || []).slice(0, 50).join('\n'), (warnings || []).slice(0, 50).join('\n'), String(message || '').slice(0, 2000)]]);
}
function readLog_(limit) {
  var rows = readRows_(SHEETS.LOG);
  return rows.slice(-(limit || 30)).reverse().map(function (r) {
    return { timestamp: String(r[0]), batch_id: r[1], user: r[2], action: r[3], source: r[4], status: r[5], records: r[7],
      errors: String(r[8] || ''), warnings: String(r[9] || ''), message: r[10] };
  });
}
