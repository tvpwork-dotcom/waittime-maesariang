# sample-data

| โฟลเดอร์/ไฟล์ | เนื้อหา | นำขึ้น GitHub |
| --- | --- | --- |
| `raw/opd-wait-summary.json` | ข้อมูลจริงจาก API ผลงานของต้นทาง (ดึง 20 ธ.ค. 2569) ใช้เป็นข้อมูลตั้งต้นของชุดทดสอบ | ❌ (อยู่ใน .gitignore) |
| `raw/measures_compact.txt` | ข้อมูลมาตรการจาก API ต้นทาง (20 ธ.ค. 2569) แบบย่อ | ❌ |
| `raw/opd-wait-measures.json` | สร้างจากไฟล์ข้างบนด้วย `node tools/convert-measures-compact.js` | ❌ |
| `real/public-summary.real.json` | JSON สาธารณะที่สร้างจากข้อมูลจริงเพื่อดูในเครื่อง (`npm run build:real`) เปิดดูได้ที่ `docs/index.html?data=...` เมื่อเสิร์ฟผ่าน HTTP | ❌ |
| `templates/performance-template.csv` | แม่แบบ CSV UTF-8 ผลงาน (ค่าตัวอย่าง รหัส 99999) | ✅ |
| `templates/measures-template.csv` | แม่แบบ CSV UTF-8 มาตรการ | ✅ |

ข้อมูลจริงทุกไฟล์ห้ามเผยแพร่สู่สาธารณะจนกว่าเจ้าของระบบยืนยัน
