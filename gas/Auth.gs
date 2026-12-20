/**
 * Auth.gs — ยืนยันตัวตนฝั่งเซิร์ฟเวอร์
 * ทุกฟังก์ชันที่หน้าผู้ดูแลเรียก (api*) ต้องเรียก requireAdmin_() ก่อนเสมอ
 * ถ้าอ่านอีเมลไม่ได้ -> ปฏิเสธ (ไม่ถือว่าเป็นผู้ดูแล)
 */
function currentEmail_() {
  var e = '';
  try { e = Session.getActiveUser().getEmail() || ''; } catch (err) { e = ''; }
  return String(e).trim().toLowerCase();
}
function getAdminEmails_() {
  return String(prop_('ADMIN_EMAILS') || '').split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
}
function isAdmin_(email) {
  email = String(email || '').trim().toLowerCase();
  return !!email && getAdminEmails_().indexOf(email) >= 0;
}
function requireAdmin_() {
  var email = currentEmail_();
  if (!email) throw new Error('ไม่สามารถยืนยันอีเมลผู้ใช้ได้ จึงปฏิเสธการเข้าถึง (ตรวจการตั้งค่า deployment และบัญชีที่ล็อกอิน)');
  if (!isAdmin_(email)) throw new Error('บัญชี ' + email + ' ไม่มีสิทธิ์ผู้ดูแลระบบ');
  return email;
}

/**
 * ใช้กับฟังก์ชันที่ต้องรันจากตัวแก้ไขสคริปต์โดยเจ้าของสคริปต์เท่านั้น
 * (ฟังก์ชันที่ไม่ลงท้าย _ สามารถถูกเรียกผ่าน google.script.run ได้ จึงต้องตรวจซ้ำ)
 */
function requireOwner_() {
  var active = currentEmail_();
  var owner = '';
  try { owner = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { owner = ''; }
  if (!active || !owner || active !== owner) throw new Error('ฟังก์ชันนี้รันได้จากตัวแก้ไขสคริปต์โดยเจ้าของสคริปต์เท่านั้น');
  return owner;
}

/* ---- จัดการรายชื่อผู้ดูแล: แก้อีเมลในฟังก์ชันแล้วกด Run จากตัวแก้ไขสคริปต์ ---- */
function editorAddAdmin() {
  requireOwner_();
  addAdminEmail_('admin@example.go.th'); // <- แก้เป็นอีเมลผู้ดูแลจริงก่อนกด Run (ห้าม commit อีเมลจริงขึ้น GitHub)
}
function editorAddMeAsAdmin() {
  requireOwner_();
  addAdminEmail_(Session.getActiveUser().getEmail()); // เพิ่มเจ้าของสคริปต์ (คนที่กด Run) เป็นผู้ดูแล
  editorShowAdmins();
}
function editorRemoveAdmin() {
  requireOwner_();
  removeAdminEmail_('admin@example.go.th'); // <- แก้เป็นอีเมลที่ต้องการลบ
}
function editorShowAdmins() {
  requireOwner_();
  Logger.log('ผู้ดูแลปัจจุบัน: ' + (getAdminEmails_().join(', ') || '(ยังไม่มี)'));
}
function addAdminEmail_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('อีเมลไม่ถูกต้อง');
  var list = getAdminEmails_();
  if (list.indexOf(email) < 0) list.push(email);
  props_().setProperty('ADMIN_EMAILS', list.join(','));
  Logger.log('ผู้ดูแลปัจจุบัน: ' + list.join(', '));
}
function removeAdminEmail_(email) {
  email = String(email || '').trim().toLowerCase();
  var list = getAdminEmails_().filter(function (x) { return x !== email; });
  props_().setProperty('ADMIN_EMAILS', list.join(','));
  Logger.log('ผู้ดูแลปัจจุบัน: ' + list.join(', '));
}
