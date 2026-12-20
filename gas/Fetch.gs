/**
 * Fetch.gs — ดึงข้อมูลจาก API สาธารณะของต้นทางด้วย UrlFetchApp
 * - ใช้เฉพาะ endpoint ที่ต้นทางเปิดเป็น public (ตรวจแล้ว 20 ธ.ค. 2569)
 * - ไม่ปลอม User-Agent ไม่ข้ามระบบป้องกัน/ยืนยันตัวตนของต้นทาง
 * - ถ้าต้นทางปฏิเสธ (เช่น Cloudflare 403) ให้รายงานตามจริงและใช้ช่องทางนำเข้าไฟล์แทน
 */
function fetchSourceJson_(url) {
  var res;
  try {
    res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'application/json' } });
  } catch (e) {
    return { ok: false, url: url, status: 'NETWORK', message: 'เชื่อมต่อต้นทางไม่ได้: ' + e.message };
  }
  var code = res.getResponseCode();
  var text = res.getContentText('UTF-8');
  var headers = res.getAllHeaders ? res.getAllHeaders() : {};
  var ct = String(headers['Content-Type'] || headers['content-type'] || '');
  if (code !== 200) {
    var cf = /cloudflare/i.test(text) || /cloudflare/i.test(String(headers['Server'] || headers['server'] || ''));
    return { ok: false, url: url, status: 'HTTP ' + code, message: cf ? 'ต้นทาง (Cloudflare) ปฏิเสธคำขอจากเซิร์ฟเวอร์ Google — ใช้การนำเข้าไฟล์ JSON/CSV แทน' : 'ต้นทางตอบกลับ HTTP ' + code };
  }
  if (ct && !/json/i.test(ct)) return { ok: false, url: url, status: 'NOT_JSON', message: 'ต้นทางไม่ได้ส่ง JSON (Content-Type: ' + ct + ') อาจเป็นหน้าตรวจสอบหรือหน้าแจ้งปิดปรับปรุง' };
  try {
    return { ok: true, url: url, status: 'HTTP 200', data: JSON.parse(text), text: text };
  } catch (e2) {
    return { ok: false, url: url, status: 'BAD_JSON', message: 'ข้อมูลจากต้นทางไม่ใช่ JSON ที่อ่านได้' };
  }
}
