// วางใน javascript_tool บนแท็บ https://trust.sansaihospital.go.th/api/public/opd-wait/measures (เปิดใน Chrome ของผู้ดูแล)
// รูปแบบไม่มีเครื่องหมาย = และ ; (เครื่องมือเบราว์เซอร์บล็อกข้อความที่ดูเหมือน cookie)
// ผลลัพธ์: window.__mc = ข้อความรูปแบบย่อ (1 บรรทัดต่อ รพ.)  และคืน {len, hash, updated_max, n}
// อ่านทีละท่อนด้วย: window.__mc.slice(0, 4000), window.__mc.slice(4000, 8000), ...
(async () => {
  const j = JSON.parse(document.body.innerText);
  const lines = j.map(h => h.code + '|' + h.province + '|' + Object.keys(h.stations || {}).sort().map(k => {
    const s = h.stations[k]; const f = (s.files || []).length;
    return k + ':' + (s.checked || []).join(',') + '@' + (s.updated_at || '') + (f ? '#' + f : '');
  }).join(' ~ ')).sort();
  const mc = lines.join('\n');
  let hash = 0; for (let i = 0; i < mc.length; i++) hash = (hash * 31 + mc.charCodeAt(i)) >>> 0;
  let um = ''; j.forEach(h => Object.values(h.stations || {}).forEach(s => { if ((s.updated_at || '') > um) um = s.updated_at; }));
  window.__mc = mc;
  return { len: mc.length, hash, updated_max: um, n: j.length };
})();
