/* ค่าตั้งของหน้าเว็บสาธารณะ (คัดลอกเป็น config.js แล้วแก้ไข)
 * ห้ามใส่ค่าลับใดๆ ในไฟล์นี้ (token, อีเมลผู้ดูแล, Spreadsheet ID) เพราะทุกคนอ่านได้
 */
window.DASHBOARD_CONFIG = {
  // ไฟล์ JSON สรุปที่ผ่านการอนุมัติ (ระบบ GAS เขียนไฟล์นี้เมื่อกด "เผยแพร่ข้อมูล")
  dataUrl: 'data/public-summary.json',
  // ปีงบเริ่มต้นและปีที่ใช้เทียบ (ถ้าไม่มีในข้อมูล ระบบเลือกปีล่าสุดให้อัตโนมัติ)
  defaultYear: 2570,
  defaultBaseYear: 2569,
  // คีย์สำหรับเก็บข้อมูลชุดล่าสุดที่โหลดสำเร็จในเบราว์เซอร์ (ใช้แสดงเมื่อโหลดใหม่ไม่ได้)
  cacheKey: 'wt-msr-last-good',
  // ลิงก์หน้าผู้ดูแล (URL /exec ของ GAS Web App) เว้นว่างเพื่อซ่อนปุ่ม
  adminUrl: 'https://script.google.com/macros/s/AKfycbzI_4X7vuXsgL-VGF0kqvs-l71hmmp3xPQZxGbafkDfTsvidcsLHVsWrdUMa36VJrxAWw/exec'
};
