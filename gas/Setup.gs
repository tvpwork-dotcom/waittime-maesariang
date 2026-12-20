/**
 * Setup.gs — สร้างโครงสร้าง Google Sheets ของระบบ
 * รัน setupSystem() จากตัวแก้ไขสคริปต์ 1 ครั้งหลังติดตั้ง (รันซ้ำได้ ไม่ลบข้อมูลเดิม)
 */
function setupSystem() {
  requireOwner_();
  var p = props_();
  var id = p.getProperty('SPREADSHEET_ID');
  var ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else {
    ss = SpreadsheetApp.create('WaitTime-MaeSariang-DATA (ส่วนตัว ห้ามแชร์สาธารณะ)');
    p.setProperty('SPREADSHEET_ID', ss.getId());
  }
  ensureSheets_(ss);
  if (!p.getProperty('GITHUB_BRANCH')) p.setProperty('GITHUB_BRANCH', 'main');
  if (!p.getProperty('GITHUB_PATH')) p.setProperty('GITHUB_PATH', 'docs/data/public-summary.json');
  Logger.log('พร้อมใช้งาน: ' + ss.getUrl());
  Logger.log('ขั้นต่อไป: เพิ่มผู้ดูแลด้วย editorAddAdmin() และตั้ง GITHUB_TOKEN / GITHUB_REPO ใน Project Settings > Script properties');
  return ss.getUrl();
}

function ensureSheets_(ss) {
  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var h = HEADERS[name];
    var first = sh.getLastRow() >= 1 ? sh.getRange(1, 1, 1, h.length).getValues()[0] : [];
    if (first.join('|') !== h.join('|')) {
      sh.getRange(1, 1, 1, h.length).setValues([h]);
      sh.setFrozenRows(1);
    }
  });
  // ค่าตั้งเริ่มต้น (เพิ่มเฉพาะ key ที่ยังไม่มี)
  var cfg = ss.getSheetByName(SHEETS.CONFIG);
  var have = {};
  cfg.getDataRange().getValues().forEach(function (r) { have[String(r[0])] = 1; });
  var add = DEFAULT_CONFIG.filter(function (r) { return !have[r[0]]; });
  if (add.length) cfg.getRange(cfg.getLastRow() + 1, 1, add.length, 3).setValues(add);
  // แท็บสำหรับวางข้อมูลจาก Excel
  [[SHEETS.IMPORT_PERF, WTCore.PERF_CSV_COLUMNS], [SHEETS.IMPORT_MEAS, WTCore.MEAS_CSV_COLUMNS]].forEach(function (x) {
    var sh = ss.getSheetByName(x[0]) || ss.insertSheet(x[0]);
    if (sh.getLastRow() < 1) { sh.getRange(1, 1, 1, x[1].length).setValues([x[1]]); sh.setFrozenRows(1); }
    // เก็บเป็นข้อความล้วน กัน Google Sheets แปลงวันที่/ตัวเลขเองตอนวางข้อมูล
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
  });
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่นที่1') || ss.getSheetByName('ชีต1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
}
