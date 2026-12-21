/**
 * Config.gs — ค่าคงที่และการอ่านค่าตั้ง
 *
 * ค่าลับ (เก็บใน Script Properties เท่านั้น ห้ามใส่ในชีตหรือ GitHub):
 *   SPREADSHEET_ID   รหัส Google Sheets ส่วนตัวของระบบ
 *   ADMIN_EMAILS     อีเมลผู้ดูแล คั่นด้วยจุลภาค
 *   GITHUB_TOKEN     fine-grained token สิทธิ์ Contents: Read and write เฉพาะ repo ของ Dashboard
 *   GITHUB_REPO      owner/repo
 *   GITHUB_BRANCH    เช่น main
 *   GITHUB_PATH      เช่น docs/data/public-summary.json
 *   PUBLISHED_BATCH_ID  (ระบบตั้งเอง) ชุดข้อมูลที่เผยแพร่อยู่
 *
 * ค่าตั้งทั่วไป (ไม่ลับ) อยู่ในชีต "ตั้งค่า"
 */
var APP_VERSION = '1.0.0';
var APP_NAME = 'แดชบอร์ดประเมินผลการดำเนินงานด้านระยะเวลารอคอยผู้ป่วยนอก (OPD) และผู้ป่วยฉุกเฉิน (ER) โรงพยาบาลแม่สะเรียง จังหวัดแม่ฮ่องสอน';

var SHEETS = {
  CONFIG: 'ตั้งค่า',
  RAW: 'ข้อมูลรับเข้า',
  STD: 'ข้อมูลมาตรฐาน',
  OPD: 'ผลงาน_OPD',
  ER: 'ผลงาน_ER',
  MEASURES: 'มาตรการ',
  LOG: 'ประวัติการนำเข้า',
  SNAPSHOT: 'ชุดข้อมูลเผยแพร่',
  IMPORT_PERF: 'นำเข้า_ผลงาน',
  IMPORT_MEAS: 'นำเข้า_มาตรการ'
};

var HEADERS = {};
HEADERS[SHEETS.CONFIG] = ['key', 'value', 'คำอธิบาย'];
HEADERS[SHEETS.RAW] = ['batch_id', 'kind', 'source', 'received_at', 'chunk_no', 'chunk_total', 'text'];
HEADERS[SHEETS.STD] = ['key', 'fiscal_year', 'area_level', 'area_code', 'area_name', 'province', 'indicator', 'group', 'period', 'value', 'n', 'batch_id']; // = WTCore.STD_HEADER + batch_id (ตรวจในชุดทดสอบ)
HEADERS[SHEETS.OPD] = ['batch_id', 'fiscal_year', 'period', 'area', 'indicator', 'label', 'kind', 'value_min', 'n', 'flag'];
HEADERS[SHEETS.ER] = ['batch_id', 'fiscal_year', 'area', 'triage_level', 'triage_color', 'n', 'wait_min', 'los_min', 'flag'];
HEADERS[SHEETS.MEASURES] = ['batch_id', 'hospital_code', 'hospital_name', 'province', 'station', 'item_id', 'item_label', 'status', 'status_label', 'updated_at', 'evidence_files'];
HEADERS[SHEETS.LOG] = ['timestamp', 'batch_id', 'user', 'action', 'source', 'status', 'hash', 'records', 'errors', 'warnings', 'message'];
HEADERS[SHEETS.SNAPSHOT] = ['batch_id', 'created_at', 'status', 'hash', 'published_at', 'published_by', 'chunk_no', 'chunk_total', 'json'];

/** ค่าตั้งเริ่มต้นของชีต "ตั้งค่า" (key, value, คำอธิบาย) */
var DEFAULT_CONFIG = [
  ['TARGET_HOSPITAL_CODE', '11205', 'รหัสหน่วยบริการเป้าหมาย (รพ.แม่สะเรียง)'],
  ['TARGET_HOSPITAL_NAME', 'รพ.แม่สะเรียง', 'ชื่อที่แสดง'],
  ['TARGET_PROVINCE', 'แม่ฮ่องสอน', 'ชื่อจังหวัดตามข้อมูลต้นทาง'],
  ['PROVINCE_LABEL', 'จ.แม่ฮ่องสอน', 'ชื่อจังหวัดที่แสดง'],
  ['REGION_LABEL', 'เขตสุขภาพที่ 1', 'ชื่อเขตที่แสดง'],
  ['SUPPRESS_BELOW', '5', 'ซ่อนค่าเฉลี่ยเมื่อ n น้อยกว่าค่านี้ (นโยบายข้อมูลกลุ่มเล็ก)'],
  ['LOW_N', '30', 'ติดป้ายข้อมูลน้อยและงดจัดอันดับเมื่อ n น้อยกว่าค่านี้ (เกณฑ์ต้นทาง)'],
  ['EXPECT_YEARS', '2570,2569', 'ปีงบที่ต้องมีข้อมูลของ รพ.เป้าหมาย (เตือนถ้าไม่มี)'],
  ['MIN_HOSPITALS_PER_YEAR', '90', 'จำนวนหน่วยบริการขั้นต่ำต่อปีที่คาดหมายในเขต (เตือนถ้าน้อยกว่า)'],
  ['SOURCE_SUMMARY_URL', 'https://trust.sansaihospital.go.th/api/public/opd-wait/summary', 'API ผลงานเวลารอคอย (สาธารณะ อ่านอย่างเดียว)'],
  ['SOURCE_MEASURES_URL', 'https://trust.sansaihospital.go.th/api/public/opd-wait/measures', 'API มาตรการลดเวลารอคอย (สาธารณะ อ่านอย่างเดียว)'],
  ['KEEP_BATCHES', '15', 'จำนวนชุดข้อมูลที่เก็บไว้สำหรับย้อนกลับ (ไม่นับชุดที่เผยแพร่อยู่)'],
  ['PUBLISH_TO_GITHUB', 'TRUE', 'TRUE = เผยแพร่ไฟล์ JSON ไปยัง GitHub Pages'],
  ['PUBLIC_API_ENABLED', 'FALSE', 'TRUE = เปิด ?api=public ให้อ่าน JSON ที่เผยแพร่แล้วจาก Web App (ใช้ได้เมื่อ deploy แบบ Anyone)']
];

function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) { return props_().getProperty(k); }

function getSpreadsheet_() {
  var id = prop_('SPREADSHEET_ID');
  if (!id) throw new Error('ยังไม่ได้ตั้งค่า SPREADSHEET_ID — รันฟังก์ชัน setupSystem() ในตัวแก้ไขสคริปต์ก่อน');
  return SpreadsheetApp.openById(id);
}
function getSheet_(name) {
  var sh = getSpreadsheet_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต "' + name + '" — รัน setupSystem() อีกครั้ง');
  return sh;
}

/** อ่านค่าตั้งจากชีต (มี cache ภายในการเรียกครั้งเดียว) */
var CONFIG_CACHE_ = null;
function getConfig_() {
  if (CONFIG_CACHE_) return CONFIG_CACHE_;
  var cfg = {};
  DEFAULT_CONFIG.forEach(function (r) { cfg[r[0]] = r[1]; });
  try {
    var v = getSheet_(SHEETS.CONFIG).getDataRange().getValues();
    for (var i = 1; i < v.length; i++) if (v[i][0]) cfg[String(v[i][0]).trim()] = String(v[i][1]).trim();
  } catch (e) { /* ใช้ค่าเริ่มต้น */ }
  CONFIG_CACHE_ = cfg;
  return cfg;
}
function coreOpts_() {
  var c = getConfig_();
  return {
    target: { hospital_code: c.TARGET_HOSPITAL_CODE, hospital_name: c.TARGET_HOSPITAL_NAME, province: c.TARGET_PROVINCE, province_label: c.PROVINCE_LABEL, region_label: c.REGION_LABEL },
    policy: { suppress_below: Number(c.SUPPRESS_BELOW) || 5, low_n: Number(c.LOW_N) || 30 },
    expectYears: String(c.EXPECT_YEARS || '').split(',').map(function (x) { return Number(x.trim()); }).filter(Boolean),
    minHospitalsPerYear: Number(c.MIN_HOSPITALS_PER_YEAR) || 0,
    nowMonth: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM')
  };
}
function nowIso_() { return WTCore.toBangkokIso(new Date()); }
function newBatchId_() { return 'B' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss'); }
