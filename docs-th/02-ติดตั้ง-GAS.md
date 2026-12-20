# 2. ติดตั้งและ Deploy ฝั่ง Google Apps Script

## สิ่งที่ต้องมี

- บัญชี Google ของหน่วยงาน (Google Workspace ของโรงพยาบาล) สำหรับเป็น **เจ้าของสคริปต์**
- บัญชีทดสอบ 2 บัญชี: บัญชีผู้ดูแล และบัญชีผู้ไม่มีสิทธิ์ (ใช้ตรวจการตั้งค่า deployment จริง)

## วิธีที่ 1: คัดลอกไฟล์ด้วยมือ

1. เปิด https://script.google.com → **New project** ตั้งชื่อ `WaitTime-MaeSariang-Admin`
2. **Project Settings** → เปิด "Show appsscript.json manifest file in editor" แล้วคัดลอกเนื้อหา `gas/appsscript.json` ไปวางทับ
3. สร้างไฟล์สคริปต์ตามชื่อและคัดลอกเนื้อหา **เรียงลำดับนี้** (ไฟล์ `Core.gs` ต้องอยู่บนสุด)
   `Core.gs`, `Config.gs`, `Auth.gs`, `Setup.gs`, `Store.gs`, `Fetch.gs`, `Import.gs`, `Publish.gs`, `Code.gs`
4. สร้างไฟล์ HTML: `Admin`, `AdminCss`, `AdminJs`, `Denied` (ไม่ต้องใส่นามสกุล .html)
5. บันทึก

## วิธีที่ 2: ใช้ clasp (แนะนำสำหรับการอัปเดตเวอร์ชัน)

```bash
npm install -g @google/clasp
clasp login
cd gas
cp .clasp.json.example .clasp.json   # ใส่ scriptId ของโปรเจกต์
clasp push
```

`.clasp.json` อยู่ใน `.gitignore` ไม่ต้อง commit

## ตั้งค่าครั้งแรก

1. ในตัวแก้ไข เลือกฟังก์ชัน `setupSystem` → **Run** → อนุญาตสิทธิ์
   ระบบสร้าง Google Sheets ส่วนตัวชื่อ `WaitTime-MaeSariang-DATA (ส่วนตัว ห้ามแชร์สาธารณะ)` ใน Drive ของเจ้าของสคริปต์ และบันทึก `SPREADSHEET_ID` ใน Script Properties
2. ห้ามแชร์ Spreadsheet นี้แบบ "ทุกคนที่มีลิงก์"
3. **Project Settings → Script properties** ตรวจ/เพิ่มค่า

| Property | ตัวอย่าง | ความลับ |
| --- | --- | --- |
| `SPREADSHEET_ID` | (ระบบตั้งให้) | ลับ |
| `ADMIN_EMAILS` | `admin1@hospital.go.th,admin2@hospital.go.th` | ลับ |
| `GITHUB_TOKEN` | token แบบ fine-grained (ดูคู่มือ 03) | ลับมาก |
| `GITHUB_REPO` | `owner/waittime-dashboard` | – |
| `GITHUB_BRANCH` | `main` | – |
| `GITHUB_PATH` | `docs/data/public-summary.json` | – |

4. เพิ่มผู้ดูแล: เปิดไฟล์ `Auth.gs` แก้อีเมลในฟังก์ชัน `editorAddAdmin` แล้ว Run (หรือพิมพ์ใน Script properties โดยตรง) **อย่าบันทึกอีเมลจริงลง GitHub**

## Deploy หน้าผู้ดูแล

1. **Deploy → New deployment → Web app**
2. ตั้งค่า (สอดคล้องกับ `appsscript.json`)
   - **Execute as:** Me (เจ้าของสคริปต์) — ทำให้ผู้ดูแลไม่ต้องมีสิทธิ์เข้าถึง Spreadsheet โดยตรง
   - **Who has access:** Anyone within *โดเมนโรงพยาบาล* — ผู้ใช้นอกโดเมนเปิดไม่ได้ตั้งแต่ชั้น Google
3. คัดลอก URL `/exec` ให้ผู้ดูแล

ชั้นป้องกันที่ 2: แม้อยู่ในโดเมน ระบบตรวจอีเมลจาก `Session.getActiveUser()` ทุกคำสั่ง ถ้าไม่อยู่ใน `ADMIN_EMAILS` หรืออ่านอีเมลไม่ได้ จะแสดงหน้า "ไม่มีสิทธิ์เข้าถึง" และปฏิเสธคำสั่ง

> ถ้าโรงพยาบาลไม่ได้ใช้ Google Workspace (ใช้ Gmail ทั่วไป) ตัวเลือก "Anyone within domain" จะไม่มี และเมื่อ Execute as Me ระบบมักอ่านอีเมลผู้ใช้อื่นไม่ได้ จึงจะปฏิเสธทุกคน (ปลอดภัยไว้ก่อน) ให้ใช้ **Execute as: User accessing the web app** + **Who has access: Anyone with Google account** และแชร์ Spreadsheet ให้ผู้ดูแลแบบ Editor เฉพาะคน (แก้ `webapp.executeAs` เป็น `USER_ACCESSING` และ `access` เป็น `ANYONE`)

## ทางเลือก: อ่าน JSON สาธารณะจาก Web App (ไม่แนะนำเป็นช่องทางหลัก)

ตั้ง `PUBLIC_API_ENABLED = TRUE` แล้ว `https://script.google.com/macros/s/<ID>/exec?api=public` จะส่งเฉพาะชุดที่เผยแพร่แล้ว
ใช้ได้เมื่อ deploy แบบ **Anyone** เท่านั้น ซึ่งขัดกับการจำกัดหน้าผู้ดูแล จึงต้องแยกเป็นอีกโปรเจกต์ และต้องทดสอบ redirect ไป `script.googleusercontent.com` กับการอ่านข้ามโดเมนจาก GitHub Pages ก่อนใช้ ระบบนี้จึงใช้การเขียนไฟล์ไป GitHub เป็นช่องทางหลัก
