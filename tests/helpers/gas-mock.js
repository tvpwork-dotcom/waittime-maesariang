/**
 * จำลองบริการของ Google Apps Script ให้รันไฟล์ .gs ใน Node ได้ (เฉพาะ API ที่ระบบใช้)
 * ใช้ทดสอบตรรกะฝั่งเซิร์ฟเวอร์: สิทธิ์ผู้ดูแล, LockService, การนำเข้าซ้ำ, ต้นทางล่ม, การเผยแพร่/ย้อนกลับ
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

class MockRange {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = this.sheet.data[this.r - 1 + i] || [];
      const o = [];
      for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined ? '' : v); }
      out.push(o);
    }
    return out;
  }
  getDisplayValues() { return this.getValues().map(r => r.map(v => (v === null || v === undefined ? '' : String(v)))); }
  setNumberFormat() { return this; }
  setValues(vals) {
    if (vals.length !== this.nr) throw new Error(`setValues rows mismatch ${vals.length} != ${this.nr}`);
    this.sheet.writes++;
    vals.forEach((row, i) => {
      if (row.length !== this.nc) throw new Error(`setValues cols mismatch ${row.length} != ${this.nc}`);
      const ri = this.r - 1 + i;
      while (this.sheet.data.length <= ri) this.sheet.data.push([]);
      row.forEach((v, j) => {
        if (typeof v === 'string' && v.length > 50000) throw new Error('cell over 50000 chars');
        this.sheet.data[ri][this.c - 1 + j] = v;
      });
    });
    return this;
  }
}
class MockSheet {
  constructor(name) { this.name = name; this.data = []; this.writes = 0; }
  getName() { return this.name; }
  getLastRow() { let n = this.data.length; while (n > 0 && (this.data[n - 1] || []).every(v => v === '' || v === undefined || v === null)) n--; return n; }
  getLastColumn() { return Math.max(0, ...this.data.map(r => r.length)); }
  getRange(r, c, nr, nc) { return new MockRange(this, r, c, nr || 1, nc || 1); }
  getDataRange() { return new MockRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  clearContents() { this.data = []; return this; }
  setFrozenRows() { return this; }
  getMaxRows() { return Math.max(1000, this.data.length); }
  getMaxColumns() { return Math.max(26, this.getLastColumn()); }
}
class MockSpreadsheet {
  constructor(id, name) { this.id = id; this.name = name; this.sheets = [new MockSheet('Sheet1')]; }
  getId() { return this.id; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n) { const s = new MockSheet(n); this.sheets.push(s); return s; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
}

function createGas(opts = {}) {
  const env = {
    owner: opts.owner || 'owner@hospital.go.th',
    activeEmail: opts.owner || 'owner@hospital.go.th',
    props: {}, cache: {}, locked: false, spreadsheets: {}, fetchLog: [],
    fetchHandler: () => ({ code: 404, text: 'not found', headers: {} }),
    now: null
  };
  const Utilities = {
    Charset: { UTF_8: 'UTF-8' },
    formatDate(d, tz, fmt) {
      const t = new Date(d.getTime() + 7 * 3600 * 1000), p = n => String(n).padStart(2, '0');
      return fmt.replace('yyyy', t.getUTCFullYear()).replace('MM', p(t.getUTCMonth() + 1)).replace('dd', p(t.getUTCDate()))
        .replace('HH', p(t.getUTCHours())).replace('mm', p(t.getUTCMinutes())).replace('ss', p(t.getUTCSeconds()));
    },
    base64Encode(s) { return Buffer.from(String(s), 'utf8').toString('base64'); }
  };
  const ctx = {
    console, JSON, Math, Date, Object, Array, String, Number, Boolean, RegExp, Error, Buffer, encodeURIComponent, isFinite, isNaN, parseInt,
    Logger: { log: () => {} },
    Utilities,
    Session: {
      getActiveUser: () => ({ getEmail: () => env.activeEmail }),
      getEffectiveUser: () => ({ getEmail: () => env.owner })
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in env.props ? env.props[k] : null),
      setProperty: (k, v) => { env.props[k] = String(v); }
    }) },
    LockService: { getScriptLock: () => ({
      _mine: false,
      tryLock() { if (env.locked) return false; env.locked = true; this._mine = true; return true; },
      releaseLock() { if (this._mine) { env.locked = false; this._mine = false; } }
    }) },
    CacheService: { getScriptCache: () => ({ get: k => env.cache[k] || null, put: (k, v) => { env.cache[k] = v; } }) },
    SpreadsheetApp: {
      create(name) { const id = 'SS' + (Object.keys(env.spreadsheets).length + 1); env.spreadsheets[id] = new MockSpreadsheet(id, name); return env.spreadsheets[id]; },
      openById(id) { if (!env.spreadsheets[id]) throw new Error('no spreadsheet ' + id); return env.spreadsheets[id]; }
    },
    UrlFetchApp: {
      fetch(url, o) {
        env.fetchLog.push({ url, opts: o });
        const r = env.fetchHandler(url, o || {});
        if (r.throw) throw new Error(r.throw);
        return { getResponseCode: () => r.code, getContentText: () => r.text, getAllHeaders: () => r.headers || {} };
      }
    },
    HtmlService: {
      createTemplateFromFile: name => ({ name, evaluate() { const self = this; return { kind: 'html', template: name, vars: self, setTitle() { return this; }, addMetaTag() { return this; } }; } }),
      createHtmlOutputFromFile: name => ({ getContent: () => '<!-- ' + name + ' -->' })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => ({ text, mime: null, setMimeType(m) { this.mime = m; return this; } })
    }
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', '..', 'gas');
  const order = ['Core.gs', 'Config.gs'].concat(fs.readdirSync(dir).filter(f => f.endsWith('.gs') && !['Core.gs', 'Config.gs'].includes(f)).sort());
  order.forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  const api = {
    env, ctx,
    as(email) { env.activeEmail = email; return api; },
    call(fn, ...args) { ctx.CONFIG_CACHE_ = null; return ctx[fn](...args); },
    sheet(name) { return env.spreadsheets[env.props.SPREADSHEET_ID].getSheetByName(name); },
    rows(name) { return api.sheet(name).getDataRange().getValues().slice(1).filter(r => r.some(v => v !== '')); }
  };
  return api;
}
module.exports = { createGas };
