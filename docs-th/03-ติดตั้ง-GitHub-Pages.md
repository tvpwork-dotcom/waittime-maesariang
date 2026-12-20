# 3. ติดตั้งและ Deploy ฝั่ง GitHub Pages

## สร้าง repo และเปิด Pages

1. สร้าง repo ใหม่ เช่น `waittime-dashboard` (GitHub Pages แบบฟรีต้องเป็น repo **Public** ทุกไฟล์ใน repo จะอ่านได้สาธารณะ)
2. อัปโหลดทั้งโฟลเดอร์โปรเจกต์ (ไฟล์ใน `.gitignore` เช่นข้อมูลจริงใน `sample-data/raw` จะไม่ถูกส่ง)
3. **Settings → Pages → Build and deployment**: Source = Deploy from a branch, Branch = `main`, Folder = `/docs`
4. รอ 1–2 นาที เปิด `https://<owner>.github.io/waittime-dashboard/`

ตอนเริ่มต้น `docs/data/public-summary.json` เป็น **ข้อมูลตัวอย่างสังเคราะห์** มีแถบเหลือง "ข้อมูลตัวอย่างสำหรับทดสอบระบบ" จนกว่าผู้ดูแลจะเผยแพร่ชุดจริงครั้งแรก

## config.js

`docs/config.js` (คัดลอกจาก `config.example.js`) มีเฉพาะค่าไม่ลับ: ที่อยู่ไฟล์ข้อมูล ปีเริ่มต้น (2570) ปีที่เทียบ (2569) และคีย์ cache **ห้ามใส่ token อีเมล หรือ Spreadsheet ID**

## สร้าง token สิทธิ์จำกัดสำหรับ GAS

1. GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → Generate new token
2. Repository access: **Only select repositories** → เลือกเฉพาะ repo ของ Dashboard
3. Permissions → Repository permissions → **Contents: Read and write** (สิทธิ์อื่นไม่ต้องให้)
4. ตั้งวันหมดอายุตามนโยบาย (เช่น 90 วัน) และบันทึกวันต่ออายุ
5. คัดลอก token ไปวางใน GAS **Script properties → `GITHUB_TOKEN`** เท่านั้น
6. ตั้ง `GITHUB_REPO` = `owner/waittime-dashboard`

แนะนำให้ใช้บัญชี GitHub ของหน่วยงาน (ไม่ใช่บัญชีส่วนตัว) เป็นเจ้าของ repo และ token

## สิ่งที่หน้าเว็บทำ/ไม่ทำ

- โหลด `data/public-summary.json` แบบ GET อย่างเดียว ตรวจโครงสร้างก่อนแสดง
- โหลดไม่ได้หรือไฟล์ผิดรูป → แสดงชุดที่เคยโหลดสำเร็จจาก `localStorage` พร้อมแถบ "แสดงข้อมูลชุดเดิม" ถ้าไม่เคยโหลดสำเร็จ แสดง "ดึงข้อมูลไม่ได้"
- มี Content-Security-Policy จำกัดแหล่งสคริปต์เฉพาะ jsDelivr (Chart.js) และ SheetJS
- ไม่มีฟอร์ม ไม่มีการส่งข้อมูลกลับ
