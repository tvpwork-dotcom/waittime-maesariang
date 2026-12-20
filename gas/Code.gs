/**
 * Code.gs — จุดเข้า Web App และ API สำหรับหน้าผู้ดูแล
 * ทุกฟังก์ชัน api* ตรวจสิทธิ์ผู้ดูแลฝั่งเซิร์ฟเวอร์ก่อนทำงาน
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.api === 'public') return publicJsonResponse_();
  var email = currentEmail_();
  if (!isAdmin_(email)) {
    var t = HtmlService.createTemplateFromFile('Denied');
    t.email = email;
    return t.evaluate().setTitle('ไม่มีสิทธิ์เข้าถึง').addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  var tpl = HtmlService.createTemplateFromFile('Admin');
  tpl.appVersion = APP_VERSION;
  return tpl.evaluate().setTitle('ผู้ดูแล — ' + APP_NAME).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function include_(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

/** JSON สาธารณะ: ส่งเฉพาะชุดที่เผยแพร่แล้ว (อ่านอย่างเดียว) */
function publicJsonResponse_() {
  var out;
  if (String(getConfig_().PUBLIC_API_ENABLED).toUpperCase() !== 'TRUE') out = JSON.stringify({ error: 'public api disabled' });
  else out = getPublishedJson_() || JSON.stringify({ error: 'no published data' });
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------- API (เรียกผ่าน google.script.run)
function apiGetStatus() {
  var user = requireAdmin_();
  CONFIG_CACHE_ = null;
  var cfg = getConfig_();
  var snaps = listSnapshots_().reverse();
  return {
    user: user, app_version: APP_VERSION, core_version: WTCore.CORE_VERSION,
    published_batch: prop_('PUBLISHED_BATCH_ID') || null, published_at: prop_('PUBLISHED_AT') || null,
    github_ready: !!(prop_('GITHUB_TOKEN') && prop_('GITHUB_REPO')), github_repo: prop_('GITHUB_REPO') || '', github_path: prop_('GITHUB_PATH') || '',
    publish_to_github: String(cfg.PUBLISH_TO_GITHUB).toUpperCase() === 'TRUE', public_api: String(cfg.PUBLIC_API_ENABLED).toUpperCase() === 'TRUE',
    spreadsheet_url: getSpreadsheet_().getUrl(),
    sources: { summary: cfg.SOURCE_SUMMARY_URL, measures: cfg.SOURCE_MEASURES_URL },
    snapshots: snaps.slice(0, 20).map(function (s) { return { batch_id: s.batch_id, created_at: s.created_at, status: s.status, published_at: s.published_at, published_by: s.published_by }; }),
    log: readLog_(25)
  };
}
function apiFetchFromWeb() { var u = requireAdmin_(); return runFetchFromWeb_(u); }
function apiImportFile(kind, filename, text) { var u = requireAdmin_(); return runImportFile_(u, String(kind), String(filename || ''), String(text || '')); }
function apiImportFromTab(kind) { var u = requireAdmin_(); return runImportFromTab_(u, kind === 'perf' ? 'perf' : 'measures'); }
function apiGetPreview(batchId, year, baseYear) {
  requireAdmin_();
  if (!/^B[\dx-]+$/.test(String(batchId))) throw new Error('รหัสชุดข้อมูลไม่ถูกต้อง');
  var p = JSON.parse(loadSnapshotJson_(String(batchId)));
  var y = Number(year) || p.years[0], b = Number(baseYear) || p.years[1] || p.years[0];
  var d = p.data[String(y)];
  return {
    batch_id: p.batch_id, years: p.years, year: y, base: b,
    source: p.source, coverage: d.coverage,
    months_text: WTCore.monthsText(d.coverage.hosp_months),
    fetched_text: WTCore.formatThaiDateTime(p.source.perf_fetched_at),
    area: WTCore.areaComparison(p, y, 'ALL'),
    yearcmp: WTCore.yearComparison(p, y, b, 'ALL'),
    er: WTCore.erComparison(p, y, b),
    analysis: WTCore.analyzeArea(p, y, 'ALL').concat(WTCore.analyzeYear(p, y, b, 'ALL'), WTCore.analyzeEr(p, y, b), WTCore.analyzeMeasures(p))
  };
}
function apiPublish(batchId) { var u = requireAdmin_(); return runPublish_(u, String(batchId), 'PUBLISH'); }
function apiRollback(batchId) { var u = requireAdmin_(); return runPublish_(u, String(batchId), 'ROLLBACK'); }
