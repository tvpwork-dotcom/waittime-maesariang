/**
 * Auto.gs — ดึงและเผยแพร่ข้อมูลเวลารอคอยอัตโนมัติวันละครั้ง ตอนเที่ยงคืน (เวลาไทย)
 * เจ้าของระบบอนุญาตให้เผยแพร่อัตโนมัติเมื่อข้อมูลผ่านการตรวจ (22 ธ.ค. 2569)
 * - ติดตั้ง: เลือกฟังก์ชัน installAutoSync ในตัวแก้ไขสคริปต์ แล้วกด "เรียกใช้" หนึ่งครั้ง
 * - ยกเลิก: เรียกใช้ removeAutoSync
 * - ข้อมูลมาตรการดึงจากเซิร์ฟเวอร์ไม่ได้ (ต้นทางป้องกันบอท) ระบบจึงใช้ข้อมูลมาตรการชุดล่าสุดที่มี
 *   และ Publish.gs จะคงข้อมูลมาตรการที่ใหม่กว่าบนหน้าเว็บไว้เสมอ
 */
var AUTO_USER = 'auto-daily';

function autoSyncDaily() {
  var res;
  try { res = runFetchFromWeb_(AUTO_USER); }
  catch (e) { log_('', AUTO_USER, 'AUTO_SYNC', '', 'FAILED', '', 0, [String(e && e.message || e)], [], 'ดึงอัตโนมัติไม่สำเร็จ หน้าเว็บยังแสดงชุดเดิม'); return { ok: false, message: String(e && e.message || e) }; }
  if (!res || !res.ok) return res;
  if (res.duplicate && res.status === 'PUBLISHED') return { ok: true, skipped: true, message: 'ข้อมูลไม่เปลี่ยน (' + res.batch_id + ')' };
  if (['STAGED', 'SUPERSEDED', 'PUBLISHED'].indexOf(res.status || 'STAGED') < 0) return res;
  if (res.duplicate && res.batch_id === props_().getProperty('PUBLISHED_BATCH_ID')) return { ok: true, skipped: true, message: 'ข้อมูลไม่เปลี่ยน' };
  return runPublish_(AUTO_USER, res.batch_id, 'PUBLISH');
}

function installAutoSync() {
  removeAutoSync();
  ScriptApp.newTrigger('autoSyncDaily').timeBased().everyDays(1).atHour(0).inTimezone('Asia/Bangkok').create();
  return 'ติดตั้งการดึงและเผยแพร่อัตโนมัติทุกวันตอนเที่ยงคืนแล้ว';
}

function removeAutoSync() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['autoSyncDaily', 'autoSyncHourly'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  return 'ยกเลิกการดึงอัตโนมัติแล้ว';
}
