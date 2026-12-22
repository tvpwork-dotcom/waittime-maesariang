/**
 * Publish.gs — เผยแพร่ / ย้อนกลับชุดข้อมูล
 * ช่องทางหลัก: เขียน docs/data/public-summary.json ไปยัง GitHub repo ด้วย token สิทธิ์จำกัด (เก็บใน Script Properties)
 * ตัวชี้ชุดที่เผยแพร่ (PUBLISHED_BATCH_ID) จะเปลี่ยนก็ต่อเมื่อเผยแพร่สำเร็จเท่านั้น
 */
function runPublish_(user, batchId, action) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, message: 'มีผู้ดูแลกำลังนำเข้าหรือเผยแพร่อยู่ กรุณารอสักครู่แล้วลองใหม่' };
  try {
    CONFIG_CACHE_ = null;
    var snap = listSnapshots_().filter(function (s) { return s.batch_id === batchId; })[0];
    if (!snap) return { ok: false, message: 'ไม่พบชุดข้อมูล ' + batchId };
    if (action === 'ROLLBACK' && ['SUPERSEDED', 'PUBLISHED'].indexOf(snap.status) < 0) return { ok: false, message: 'ย้อนกลับได้เฉพาะชุดที่เคยเผยแพร่และผ่านการตรวจแล้ว' };
    if (action === 'PUBLISH' && ['STAGED', 'SUPERSEDED', 'PUBLISHED'].indexOf(snap.status) < 0) return { ok: false, message: 'ชุดข้อมูลสถานะ ' + snap.status + ' เผยแพร่ไม่ได้' };
    var pub;
    try { pub = JSON.parse(loadSnapshotJson_(batchId)); }
    catch (e) { log_(batchId, user, action, '', 'FAILED', snap.hash, 0, [e.message], [], 'อ่านชุดข้อมูลไม่ได้'); return { ok: false, message: e.message }; }
    var v = WTCore.validatePublicSummary(pub);
    if (!v.ok) { log_(batchId, user, action, '', 'FAILED', snap.hash, 0, v.errors, [], 'ชุดข้อมูลไม่ผ่านการตรวจก่อนเผยแพร่'); return { ok: false, message: 'ชุดข้อมูลไม่ผ่านการตรวจ: ' + v.errors.join('; ') }; }
    var cfg = getConfig_();
    // กันข้อมูลมาตรการถอยหลัง: ถ้าหน้าเว็บมีข้อมูลมาตรการที่ใหม่กว่าชุดนี้ ให้คงข้อมูลมาตรการบนหน้าเว็บไว้
    var measNote = '';
    if (String(cfg.PUBLISH_TO_GITHUB).toUpperCase() === 'TRUE') {
      var cur = githubReadPublished_();
      var curM = cur && cur.measures, newM = pub.measures;
      if (curM && curM.updated_max && (!newM || !newM.updated_max || String(curM.updated_max) > String(newM.updated_max))) {
        pub.measures = curM;
        measNote = 'คงข้อมูลมาตรการที่ใหม่กว่าบนหน้าเว็บ (' + curM.updated_max + ') แทนข้อมูลมาตรการในชุดนี้ (' + (newM && newM.updated_max || '-') + ')';
        if (!WTCore.validatePublicSummary(pub).ok) { pub.measures = newM; measNote = ''; }
      }
    }
    var publishedAt = nowIso_();
    pub.published_at = publishedAt;
    pub.system_version = APP_VERSION;
    var json = JSON.stringify(pub);
    var targets = [];
    if (String(cfg.PUBLISH_TO_GITHUB).toUpperCase() === 'TRUE') {
      var gh = githubPutFile_(json, '[dashboard] เผยแพร่ข้อมูลชุด ' + batchId + ' (' + action + ')');
      if (!gh.ok) { log_(batchId, user, action, 'github', 'FAILED', snap.hash, 0, [gh.message], [], 'เผยแพร่ไม่สำเร็จ หน้าเว็บยังใช้ชุดล่าสุดที่เผยแพร่สำเร็จ'); return { ok: false, message: 'เผยแพร่ไป GitHub ไม่สำเร็จ: ' + gh.message + ' — หน้าเว็บยังแสดงชุดเดิม' }; }
      targets.push('GitHub ' + gh.commit);
    }
    if (String(cfg.PUBLIC_API_ENABLED).toUpperCase() === 'TRUE') targets.push('Web App ?api=public');
    if (!targets.length) return { ok: false, message: 'ยังไม่ได้เปิดช่องทางเผยแพร่ (ตั้ง PUBLISH_TO_GITHUB หรือ PUBLIC_API_ENABLED ในชีตตั้งค่า)' };
    // สำเร็จแล้วจึงย้ายตัวชี้
    props_().setProperty('PUBLISHED_BATCH_ID', batchId);
    props_().setProperty('PUBLISHED_AT', publishedAt);
    setSnapshotStatus_(batchId, 'PUBLISHED', publishedAt, user);
    putPublishedCache_(json);
    log_(batchId, user, action, targets.join(', '), 'PUBLISHED', snap.hash, 0, [], [], (action === 'ROLLBACK' ? 'ย้อนกลับไปชุด ' + batchId : 'เผยแพร่สำเร็จ') + (measNote ? ' — ' + measNote : ''));
    return { ok: true, batch_id: batchId, published_at: publishedAt, targets: targets, message: (action === 'ROLLBACK' ? 'ย้อนกลับเป็นชุด ' : 'เผยแพร่ชุด ') + batchId + ' สำเร็จ (' + targets.join(', ') + ')' + (measNote ? ' — ' + measNote : '') };
  } finally {
    lock.releaseLock();
  }
}

/** อ่านไฟล์ที่เผยแพร่อยู่บน GitHub (คืน null ถ้าอ่านไม่ได้) */
function githubReadPublished_() {
  try {
    var token = prop_('GITHUB_TOKEN'), repo = prop_('GITHUB_REPO'), branch = prop_('GITHUB_BRANCH') || 'main', path = prop_('GITHUB_PATH') || 'docs/data/public-summary.json';
    if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo || '')) return null;
    var url = 'https://api.github.com/repos/' + repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(branch);
    var r = UrlFetchApp.fetch(url, { method: 'get', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return null;
    return JSON.parse(r.getContentText('UTF-8'));
  } catch (e) { return null; }
}

/** เขียนไฟล์ไปยัง GitHub ผ่าน Contents API */
function githubPutFile_(content, message) {
  var token = prop_('GITHUB_TOKEN'), repo = prop_('GITHUB_REPO'), branch = prop_('GITHUB_BRANCH') || 'main', path = prop_('GITHUB_PATH') || 'docs/data/public-summary.json';
  if (!token || !repo) return { ok: false, message: 'ยังไม่ได้ตั้ง GITHUB_TOKEN / GITHUB_REPO ใน Script Properties' };
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return { ok: false, message: 'GITHUB_REPO ต้องอยู่ในรูป owner/repo' };
  var url = 'https://api.github.com/repos/' + repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  var headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  var sha = null;
  var g = UrlFetchApp.fetch(url + '?ref=' + encodeURIComponent(branch), { method: 'get', headers: headers, muteHttpExceptions: true });
  if (g.getResponseCode() === 200) sha = JSON.parse(g.getContentText()).sha;
  else if (g.getResponseCode() !== 404) return { ok: false, message: 'อ่านไฟล์เดิมบน GitHub ไม่ได้ (HTTP ' + g.getResponseCode() + ')' };
  var body = { message: message, content: Utilities.base64Encode(content, Utilities.Charset.UTF_8), branch: branch };
  if (sha) body.sha = sha;
  var r = UrlFetchApp.fetch(url, { method: 'put', headers: headers, contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  var code = r.getResponseCode();
  if (code !== 200 && code !== 201) return { ok: false, message: 'GitHub ตอบกลับ HTTP ' + code };
  var j = JSON.parse(r.getContentText());
  return { ok: true, commit: j.commit && j.commit.sha ? j.commit.sha.slice(0, 7) : '' };
}

function putPublishedCache_(json) {
  try { if (json.length < 95000) CacheService.getScriptCache().put('published_json', json, 21600); } catch (e) { /* ไม่จำเป็น */ }
}
function getPublishedJson_() {
  try { var c = CacheService.getScriptCache().get('published_json'); if (c) return c; } catch (e) { /* ignore */ }
  var id = prop_('PUBLISHED_BATCH_ID');
  if (!id) return null;
  var pub = JSON.parse(loadSnapshotJson_(id));
  pub.published_at = prop_('PUBLISHED_AT') || pub.published_at;
  pub.system_version = APP_VERSION;
  var json = JSON.stringify(pub);
  putPublishedCache_(json);
  return json;
}
