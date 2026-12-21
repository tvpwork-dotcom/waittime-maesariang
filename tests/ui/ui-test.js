/**
 * ทดสอบหน้าเว็บสาธารณะด้วย Chrome แบบ headless (puppeteer-core)
 * ใช้: NODE_PATH=<โฟลเดอร์ที่ติดตั้ง puppeteer-core chart.js chartjs-plugin-datalabels xlsx> node tests/ui/ui-test.js [--shots โฟลเดอร์]
 * - เสิร์ฟโฟลเดอร์ docs/ ด้วย HTTP server ในเครื่อง
 * - ไลบรารีจาก CDN ถูกแทนด้วยไฟล์จาก node_modules (สภาพแวดล้อมทดสอบไม่มีอินเทอร์เน็ตเต็ม)
 * ครอบคลุม: 7 แท็บ, เดสก์ท็อป/มือถือ, ตัวกรองบนมือถือ, หน้าต่างไม่ระบุตัวตน, ต้นทางล่ม/ไฟล์เสีย -> ชุดเดิม, ส่งออก Excel, ไม่มีคำขอแก้ไขข้อมูล
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..', '..');
const DOCS = path.join(ROOT, 'docs');
const shotsArg = process.argv.indexOf('--shots');
const SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const mod = p => { const dirs = (require.resolve.paths(p) || []).concat((process.env.NODE_PATH || '').split(path.delimiter)); const f = dirs.map(d => path.join(d, p)).find(x => fs.existsSync(x)); if (!f) throw new Error('ไม่พบ ' + p + ' (ตั้ง NODE_PATH)'); return f; };
const CDN = {
  'cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js': mod('chart.js/dist/chart.umd.js'),
  'cdn.jsdelivr.net/npm/chartjs-plugin-datalabels@2.2.0': mod('chartjs-plugin-datalabels/dist/chartjs-plugin-datalabels.min.js'),
  'cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js': mod('xlsx/dist/xlsx.full.min.js')
};
let mode = 'ok'; // ok | down | malformed
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/data/public-summary.json' && mode === 'down') { res.writeHead(503); return res.end('Service Unavailable'); }
  if (u === '/data/public-summary.json' && mode === 'malformed') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"schema_version":1,"years":[2570],"data":{}}'); }
  let file = u.startsWith('/__real/') ? path.join(ROOT, 'sample-data', 'real', path.basename(u)) : path.join(DOCS, u === '/' ? 'index.html' : u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json' }[ext] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const results = [];
function check(name, cond, detail) { results.push({ name, ok: !!cond, detail: detail || '' }); console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); }

async function preparePage(ctx, base, vp) {
  const page = await ctx.newPage();
  await page.setViewport(vp);
  await page.setRequestInterception(true);
  page._methods = []; page._errors = [];
  page.on('pageerror', e => page._errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) page._errors.push(m.text()); });
  page.on('request', r => {
    const url = r.url(); page._methods.push(r.method() + ' ' + url);
    const key = url.replace(/^https?:\/\//, '').split('?')[0];
    if (CDN[key]) return r.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(CDN[key]) });
    if (url.startsWith(base)) return r.continue();
    return r.respond({ status: 200, contentType: url.includes('.css') ? 'text/css' : 'text/plain', body: '' }); // ฟอนต์/ไอคอนภายนอก
  });
  return page;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); }

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'] });
  try {
    // 1) เดสก์ท็อป: ทุกแท็บ (ข้อมูลจริงที่สร้างในเครื่อง ไม่เผยแพร่)
    for (const [label, q] of [['ตัวอย่าง', ''], ['จริง', '?data=__real/public-summary.real.json']]) {
      const ctx = await browser.createBrowserContext();
      const page = await preparePage(ctx, base, { width: 1440, height: 900 });
      await page.goto(base + q, { waitUntil: 'networkidle0' });
      await page.waitForSelector('.section.active');
      const head = await page.$eval('body', b => b.innerText);
      check(`[${label}] แสดงข้อความผู้พัฒนา`, head.includes('พัฒนาโดย กลุ่มงานประกันสุขภาพและยุทธศาสตร์ โรงพยาบาลแม่สะเรียง'));
      check(`[${label}] แสดงเวอร์ชัน วันที่เผยแพร่ และรอบข้อมูล`, /version_\d{12}/.test(head) && /เผยแพร่ข้อมูล/.test(head) && /รอบข้อมูล: ปีงบ 2570/.test(head));
      check(`[${label}] ค่าเริ่มต้นปี 2570 เทียบ 2569`, (await page.$eval('#fYear', e => e.value)) === '2570' && (await page.$eval('#fBase', e => e.value)) === '2569');
      for (const tab of ['exec', 'area', 'year', 'path', 'er', 'measures', 'quality']) {
        await page.click(`[data-tab="${tab}"]`); await wait(250);
        const info = await page.evaluate(() => ({ canv: document.querySelectorAll('.section.active canvas').length, rows: document.querySelectorAll('.section.active tbody tr').length, an: document.querySelectorAll('.section.active .chart-analysis li').length, txt: document.querySelector('.section.active').innerText }));
        check(`[${label}] แท็บ ${tab} แสดงผล`, info.rows > 0 && (tab === 'quality' || info.canv > 0), `กราฟ ${info.canv} · แถว ${info.rows} · คำวิเคราะห์ ${info.an}`);
        if (tab === 'er') check(`[${label}] ER ครบ 5 ระดับ`, ['แดง', 'ส้ม', 'เหลือง', 'เขียว', 'ขาว'].every(c => info.txt.includes(c)));
        if (tab === 'measures') check(`[${label}] มาตรการครบ 26 ข้อ`, (await page.$$eval('#tbMeasures tbody tr', r => r.length)) === 26);
        if (tab === 'area' && label === 'จริง') {
          const row = await page.$$eval('#tbArea tbody tr', rs => rs.map(r => r.innerText));
          const sw = row.find(r => r.startsWith('รอก่อนคัดกรอง'));
          check('[จริง] ตารางเทียบพื้นที่: รอก่อนคัดกรอง 150.6 / เขต 44.1 / ส่วนต่าง +106.5', sw && sw.includes('150.6') && sw.includes('44.1') && sw.includes('106.5'), sw && sw.replace(/\s+/g, ' '));
        }
        if (tab === 'year' && label === 'จริง') {
          const row = (await page.$$eval('#tbYear tbody tr', rs => rs.map(r => r.innerText))).find(r => r.startsWith('รอรับยา'));
          check('[จริง] ตารางเทียบปี: รอรับยา 81.1 vs 112.0 ส่วนต่าง −30.9 (−27.6%)', row && row.includes('81.1') && row.includes('112.0') && row.includes('30.9') && row.includes('27.6'), row && row.replace(/\s+/g, ' '));
        }
        await shot(page, `desktop-${label === 'จริง' ? 'real' : 'sample'}-${tab}`);
      }
      // ส่งออก Excel
      const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
      const cdp = await page.createCDPSession();
      await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
      await page.click('[data-tab="area"]'); await wait(200);
      await page.click('[data-xlsx="tbArea"]'); await wait(1500);
      const files = fs.readdirSync(dl);
      check(`[${label}] ส่งออก Excel ได้`, files.some(f => f.endsWith('.xlsx')), files.join(','));
      if (files[0]) {
        const XLSX = require('xlsx'); const wb = XLSX.readFile(path.join(dl, files[0]));
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
        const r = aoa.find(x => x[0] && String(x[0]).startsWith('รอก่อนคัดกรอง'));
        check(`[${label}] ตัวเลขใน Excel เป็น number`, r && typeof r[1] === 'number', JSON.stringify(r));
      }
      check(`[${label}] ไม่มี JavaScript error`, page._errors.length === 0, page._errors.join(' | '));
      check(`[${label}] หน้าเว็บส่งเฉพาะคำขอ GET (ผู้ชมแก้ไขข้อมูลไม่ได้)`, page._methods.every(m => m.startsWith('GET ')), page._methods.filter(m => !m.startsWith('GET ')).join(','));
      await ctx.close();
    }

    // 2) มือถือ + ตัวกรอง (หน้าต่างไม่ระบุตัวตน = browser context ใหม่ ไม่มีคุกกี้/ล็อกอิน)
    {
      const ctx = await browser.createBrowserContext();
      const page = await preparePage(ctx, base, { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await page.goto(base + '?data=__real/public-summary.real.json', { waitUntil: 'networkidle0' });
      await page.waitForSelector('.section.active');
      check('[มือถือ/ไม่ระบุตัวตน] เปิดได้โดยไม่ต้องล็อกอิน', (await page.cookies()).length === 0 && !(await page.$('input[type=password]')));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check('[มือถือ] ไม่มีการเลื่อนแนวนอนทั้งหน้า', overflow <= 1, 'เกิน ' + overflow + 'px');
      await shot(page, 'mobile-exec');
      await page.tap('[data-tab="area"]'); await wait(250);
      const before = await page.$eval('#tbArea tbody', t => t.innerText);
      await page.select('#fPeriod', '2026-11'); await wait(300);
      const after = await page.$eval('#tbArea tbody', t => t.innerText);
      check('[มือถือ] ตัวกรองเดือนเปลี่ยนตาราง', before !== after);
      const badge = await page.$eval('#hdrRound', e => e.innerText);
      check('[มือถือ] ป้ายรอบข้อมูลตามตัวกรอง', badge.includes('พ.ย. 69'), badge);
      await shot(page, 'mobile-area-nov');
      await page.select('#fYear', '2569'); await wait(300);
      const y69 = await page.$eval('.section.active', e => e.innerText);
      check('[มือถือ] เปลี่ยนปีแล้วหัวข้อเปลี่ยน', y69.includes('ปี 2569 เทียบพื้นที่'));
      await page.tap('[data-tab="year"]'); await wait(250);
      await page.select('#fYear', '2570'); await page.select('#fPeriod', '2026-10'); await wait(300);
      const yr = await page.$eval('.section.active', e => e.innerText);
      check('[มือถือ] เทียบปีรายเดือนเมื่อไม่มีเดือนเดียวกัน แจ้งว่าไม่มีข้อมูล', yr.includes('ไม่มีข้อมูลปี 2569 ในช่วงเดือนเดียวกัน'));
      await page.tap('#homeBtn'); await wait(300);
      check('[มือถือ] ปุ่มหน้าหลักรีเซ็ตตัวกรอง', (await page.$eval('#fPeriod', e => e.value)) === 'ALL' && (await page.$eval('.view-tab[aria-selected="true"]', e => e.dataset.tab)) === 'exec');
      await page.tap('[data-tab="er"]'); await wait(250); await shot(page, 'mobile-er');
      await page.tap('[data-tab="measures"]'); await wait(250); await shot(page, 'mobile-measures');
      check('[มือถือ] ไม่มี JavaScript error', page._errors.length === 0, page._errors.join(' | '));
      await ctx.close();
    }

    // 3) ต้นทางล่ม / ไฟล์เสีย
    {
      const ctx = await browser.createBrowserContext();
      const page = await preparePage(ctx, base, { width: 1280, height: 900 });
      mode = 'ok'; await page.goto(base, { waitUntil: 'networkidle0' }); await page.waitForSelector('.section.active');
      mode = 'down'; await page.click('#refreshBtn'); await page.waitForSelector('.section.active'); await wait(300);
      let t = await page.$eval('body', b => b.innerText);
      check('[ล่ม] โหลดใหม่ไม่ได้ -> แสดงข้อมูลชุดเดิมพร้อมป้ายเตือน', t.includes('แสดงข้อมูลชุดเดิม') && t.includes('HTTP 503'));
      await shot(page, 'fallback-stale');
      mode = 'malformed'; await page.reload({ waitUntil: 'networkidle0' }); await wait(300);
      t = await page.$eval('body', b => b.innerText);
      check('[ไฟล์เสีย] ไม่ใช้ไฟล์เสีย ใช้ชุดเดิม', t.includes('แสดงข้อมูลชุดเดิม') && t.includes('ไฟล์ข้อมูลไม่ถูกต้อง'));
      await ctx.close();
      const ctx2 = await browser.createBrowserContext();
      const p2 = await preparePage(ctx2, base, { width: 1280, height: 900 });
      mode = 'down'; await p2.goto(base, { waitUntil: 'networkidle0' }); await wait(300);
      t = await p2.$eval('body', b => b.innerText);
      check('[ล่ม ไม่มีชุดเดิม] แสดงสถานะดึงข้อมูลไม่ได้', t.includes('ดึงข้อมูลไม่ได้'));
      await shot(p2, 'fallback-error');
      await ctx2.close();
      mode = 'ok';
    }
  } finally {
    await browser.close();
    server.close();
  }
  const fail = results.filter(r => !r.ok);
  console.log(`\nสรุป: ผ่าน ${results.length - fail.length}/${results.length}`);
  fs.writeFileSync(path.join(__dirname, 'last-ui-result.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
  process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(2); });
