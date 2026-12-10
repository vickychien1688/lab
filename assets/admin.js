/* 老師後台邏輯 */
let PW = sessionStorage.getItem('pas_pw') || '';
let USER = sessionStorage.getItem('pas_user') || '';
let ME = { role: 'admin', name: '主帳號' };
let DB = { classes: [], lessons: [], submissions: [], stats: [], rooms: [], students: [], assignments: [], teachers: [] };
let EDIT_MARKS = []; // 課文編輯中的分句點（秒）
let EDITING_EXISTING = false; // 目前彈窗是「編輯既有」還是「新增」

// 讓所有後台 apiCall 自動帶上登入帳號（主帳號 USER 為空）
const _rawApi = window.apiCall;
window.apiCall = (p) => _rawApi(Object.assign({}, p, USER ? { username: USER } : {}));

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 若已有暫存登入，直接嘗試進入
if (PW || USER) tryEnter(USER, PW, true);

async function doLogin() {
  const user = ($('userInput') ? $('userInput').value.trim() : '');
  const pw = $('pwInput').value;
  if (!pw) return;
  $('loginMsg').innerText = '登入中…';
  await tryEnter(user, pw, false);
}
async function tryEnter(user, pw, silent) {
  try {
    const r = await _rawApi({ action: 'adminData', username: user, password: pw });
    if (r.ok) {
      PW = pw; USER = user; ME = r.me || { role: 'admin', name: '主帳號' };
      sessionStorage.setItem('pas_pw', pw); sessionStorage.setItem('pas_user', user);
      DB = r;
      $('loginView').classList.add('hidden');
      $('adminView').classList.remove('hidden');
      applyRole();
      renderAll();
    } else {
      sessionStorage.removeItem('pas_pw'); sessionStorage.removeItem('pas_user');
      if (!silent) $('loginMsg').innerText = '❌ ' + (r.message || '帳號或密碼錯誤');
    }
  } catch (e) {
    if (!silent) $('loginMsg').innerText = '連線失敗，確認 config.js 的 API_URL。';
  }
}
function logout() { sessionStorage.removeItem('pas_pw'); sessionStorage.removeItem('pas_user'); location.reload(); }
function applyRole() {
  const isAdmin = ME.role === 'admin';
  const t = document.querySelector('.tab[data-tab="teachers"]'); if (t) t.classList.toggle('hidden', !isAdmin);
  const ec = $('elevenCard'); if (ec) ec.classList.toggle('hidden', !isAdmin);
  const sc = $('stickerCard'); if (sc) sc.classList.toggle('hidden', !isAdmin);
  const who = $('whoami'); if (who) who.innerText = '👤 ' + (ME.name || '') + (isAdmin ? '（主帳號）' : '');
  updateElevenStatus();
  if (isAdmin) renderStickerAdmin();
}
async function updateElevenStatus() {
  const msg = $('elevenMsg'); if (!msg || ME.role !== 'admin') return;
  try {
    const r = await apiCall({ action: 'hasElevenKey', password: PW });
    if (r.ok) msg.innerText = r.configured ? '✅ 已設定 Key，AI 朗讀可以使用' : '尚未設定 Key';
  } catch (e) {}
}
async function saveElevenKey() {
  const key = ($('elevenKeyInput').value || '').trim();
  if (!key) { $('elevenMsg').innerText = '❌ 請先貼上 Key'; return; }
  $('elevenMsg').innerText = '儲存中…';
  try {
    const r = await apiCall({ action: 'saveElevenKey', password: PW, key });
    if (!r.ok) throw new Error(r.error || r.message || 'fail');
    $('elevenKeyInput').value = '';
    $('elevenMsg').innerText = '✅ 已儲存！所有老師現在都能用 AI 朗讀了';
  } catch (e) { $('elevenMsg').innerText = '❌ ' + (e.message || e); }
}

async function refreshAll() {
  const r = await apiCall({ action: 'adminData', password: PW });
  if (r.ok) { DB = r; ME = r.me || ME; renderAll(); }
}
function renderAll() { renderSubs(); renderStudents(); renderStats(); renderLessons(); populateFilters(); renderRooms(); fillRoomSelects(); renderRoster(); renderAssignments(); renderTeachers(); }

function showTab(t) {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === t));
  document.querySelectorAll('.tabpane').forEach(p => p.classList.add('hidden'));
  $('pane-' + t).classList.remove('hidden');
}

// 書本小工具
function bookById(id) { return DB.classes.find(c => c.classId === id); }
function bookLabel(id) { const b = bookById(id); return b ? (b.bookTitle || b.classId) : id; }

// ---------------- 學生錄音 ----------------
function populateFilters() {
  const fr = $('fRoom'), fc = $('fClass'), fl = $('fLesson');
  if (fr) fr.innerHTML = '<option value="">全部班級</option>' + DB.rooms.map(r => `<option value="${esc(r.roomId)}">${esc(r.roomName)}</option>`).join('');
  fc.innerHTML = '<option value="">全部書本</option>' + DB.classes.map(c => `<option value="${esc(c.classId)}">${esc(bookLabel(c.classId))}</option>`).join('');
  fl.innerHTML = '<option value="">全部課次</option>' + uniqueLessons().map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
}
function uniqueLessons() { return [...new Set(DB.submissions.map(s => s.lessonId).filter(Boolean))]; }

function renderSubs() {
  const fr = $('fRoom') ? $('fRoom').value : '';
  const fc = $('fClass').value, fl = $('fLesson').value, fn = ($('fName').value || '').toLowerCase();
  const rows = DB.submissions.filter(s =>
    (!fr || s.roomId === fr) &&
    (!fc || s.classId === fc) && (!fl || s.lessonId === fl) &&
    (!fn || String(s.studentName).toLowerCase().includes(fn)));
  $('subCount').innerText = `共 ${rows.length} 筆`;
  $('subsTable').innerHTML = `
    <tr><th>時間</th><th>班級</th><th>書</th><th>課次</th><th>學生</th><th>分數</th><th>狀態</th><th>操作</th></tr>
    ${rows.map(s => `
      <tr>
        <td>${esc(s.timestamp)}</td>
        <td>${s.roomId ? esc(roomName(s.roomId)) : '—'}</td>
        <td>${esc(bookLabel(s.classId))}</td>
        <td>${esc(lessonLabelOf(s.classId, s.lessonId))}</td>
        <td><b>${esc(s.studentName)}</b></td>
        <td>${s.score === '' || s.score == null ? '—' : esc(s.score)}</td>
        <td><span class="pill ${s.status === 'reviewed' ? 'reviewed' : 'new'}">${s.status === 'reviewed' ? '已評' : '待評'}</span></td>
        <td>
          <button class="btn btn-primary btn-sm" onclick="playSub('${s.fileId}', this)">▶ 播放</button>
          <button class="btn btn-ghost btn-sm" onclick="gradeSub(${s._row})">✍ 評分</button>
          <button class="btn btn-danger btn-sm" onclick="delSub(${s._row})">🗑</button>
          <div class="playerHolder"></div>
        </td>
      </tr>`).join('')}`;
}

async function playSub(fileId, btn) {
  const holder = btn.parentElement.querySelector('.playerHolder');
  if (holder.dataset.loaded) { holder.querySelector('audio').play(); return; }
  btn.innerText = '載入中…';
  const r = await apiCall({ action: 'getAudio', password: PW, fileId });
  btn.innerText = '▶ 播放';
  if (!r.ok) return alert('讀取失敗：' + (r.error || ''));
  const src = r.url; // 簽名網址，直接串流播放（比 base64 快很多）
  holder.innerHTML = `<audio controls autoplay src="${esc(src)}"></audio>
    <a class="hint" href="${esc(src)}" download="${esc(r.fileName)}" target="_blank">⬇ 下載</a>`;
  holder.dataset.loaded = '1';
}

function gradeSub(row) {
  const s = DB.submissions.find(x => x._row === row);
  openModal(`
    <div class="title-badge">✍ 評分：${esc(s.studentName)} / ${esc(bookLabel(s.classId))}·${esc(lessonLabelOf(s.classId, s.lessonId))}</div>
    <label class="fld">評等（可不評）</label>
    <select id="gScore">
      ${['', 'A++', 'A+', 'A', 'B++', 'B+', 'B', 'C'].map(g =>
        `<option value="${g}" ${String(s.score) === g ? 'selected' : ''}>${g || '—— 不評等 ——'}</option>`).join('')}
    </select>
    <label class="fld">評語</label>
    <textarea id="gComment">${esc(s.comment || '')}</textarea>
    <label class="fld">附一張圖 🎁（點圖庫挑選，或自己上傳）</label>
    <div id="gGallery" class="hint">圖庫載入中…</div>
    <input type="file" id="gImgFile" accept="image/*" onchange="uploadGradeImg()" style="padding:8px">
    <input type="hidden" id="gImg" value="${esc(s.commentImg || '')}">
    <div id="gImgBox" style="margin:6px 0">${s.commentImg ? `<img src="${esc(s.commentImg)}" style="max-height:90px;border-radius:10px;display:block;margin-bottom:6px"><button type="button" class="btn btn-ghost btn-sm" onclick="removeGradeImg()">✕ 移除圖片</button>` : '<span class="hint">選一張圖，學生會在評語旁看到。</span>'}</div>
    <div style="height:14px"></div>
    <div class="row">
      <button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveGrade(${row})">儲存</button>
    </div>`);
  renderGradeGallery();
}
// ---- 評語圖庫 ----
let STICKERS = null;
async function fetchStickers(force) {
  if (STICKERS && !force) return STICKERS;
  try {
    const r = await apiCall({ action: 'stickers', password: PW });
    STICKERS = r.ok ? (r.stickers || []) : [];
  } catch (e) { STICKERS = []; }
  return STICKERS;
}
async function renderGradeGallery() {
  const box = $('gGallery'); if (!box) return;
  const list = await fetchStickers();
  if (!$('gGallery')) return; // 視窗可能已關
  if (!list.length) { box.innerHTML = '<span class="hint">圖庫還是空的——主帳號可到 ⚙️ 設定「🖼 評語圖庫」上傳。也可以直接用下面的檔案上傳。</span>'; return; }
  box.innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:8px;margin:4px 0">' +
    list.map(s => `<img src="${esc(s.url)}" title="${esc(s.name)}" onclick="pickSticker('${esc(s.url)}')" style="height:64px;border-radius:10px;cursor:pointer;border:2px solid var(--line)">`).join('') + '</div>';
}
function pickSticker(url) {
  $('gImg').value = url;
  $('gImgBox').innerHTML = `<img src="${esc(url)}" style="max-height:90px;border-radius:10px;display:block;margin-bottom:6px"><button type="button" class="btn btn-ghost btn-sm" onclick="removeGradeImg()">✕ 移除圖片</button>`;
}
// 設定頁：圖庫管理（主帳號）
async function renderStickerAdmin() {
  const grid = $('stickerGrid'); if (!grid) return;
  const list = await fetchStickers(true);
  grid.innerHTML = list.length
    ? list.map(s => `<div style="position:relative">
        <img src="${esc(s.url)}" style="height:84px;border-radius:10px;border:1px solid var(--line)">
        <button class="btn btn-danger btn-sm" style="position:absolute;top:-8px;right:-8px;padding:2px 8px" onclick="delSticker('${esc(s.name)}')">✕</button>
      </div>`).join('')
    : '<span class="hint">還沒有圖片，選幾張上傳吧！</span>';
}
async function uploadStickers() {
  const inp = $('stickerFile');
  if (!inp || !inp.files || !inp.files.length) return;
  const files = [...inp.files];
  $('stickerMsg').innerText = `⏳ 上傳中…（共 ${files.length} 張）`;
  let done = 0;
  for (const f of files) {
    if (f.size > 4 * 1024 * 1024) continue;
    try {
      const base64 = await fileToBase64(f);
      const r = await apiCall({ action: 'uploadSticker', password: PW, audio: base64, mime: f.type || 'image/png', filename: f.name });
      if (r.ok) done++;
    } catch (e) {}
  }
  inp.value = '';
  $('stickerMsg').innerText = `✅ 完成，上傳了 ${done} 張`;
  await renderStickerAdmin();
}
async function delSticker(name) {
  if (!confirm('刪除這張圖？（已附在舊評語上的不受影響）')) return;
  await apiCall({ action: 'deleteSticker', password: PW, name });
  await renderStickerAdmin();
}
async function uploadGradeImg() {
  const inp = $('gImgFile');
  if (!inp || !inp.files || !inp.files[0]) return;
  const file = inp.files[0];
  if (file.size > 4 * 1024 * 1024) { alert('圖片請小於 4MB'); inp.value = ''; return; }
  $('gImgBox').innerHTML = '<span class="hint">⏳ 上傳中…</span>';
  try {
    const base64 = await fileToBase64(file);
    const r = await apiCall({ action: 'uploadAudio', password: PW, audio: base64, mime: file.type || 'image/png', filename: 'feedback_' + file.name });
    if (!r.ok) throw new Error(r.error || 'fail');
    $('gImg').value = r.url;
    $('gImgBox').innerHTML = `<img src="${esc(r.url)}" style="max-height:90px;border-radius:10px;display:block;margin-bottom:6px"><button type="button" class="btn btn-ghost btn-sm" onclick="removeGradeImg()">✕ 移除圖片</button>`;
  } catch (e) { $('gImgBox').innerHTML = '<span class="hint" style="color:var(--danger)">❌ 上傳失敗：' + esc(e.message || e) + '</span>'; }
  finally { inp.value = ''; }
}
function removeGradeImg() {
  $('gImg').value = '';
  $('gImgBox').innerHTML = '<span class="hint">選一張圖，學生會在評語旁看到。</span>';
}
async function saveGrade(row) {
  const r = await apiCall({
    action: 'grade', password: PW, row,
    score: $('gScore').value, comment: $('gComment').value, commentImg: $('gImg').value, status: 'reviewed'
  });
  if (r.ok) { closeModal(); await refreshAll(); } else alert('儲存失敗');
}
async function delSub(row) {
  if (!confirm('確定刪除這筆錄音？（含 Drive 檔案）')) return;
  const r = await apiCall({ action: 'deleteSubmission', password: PW, row, deleteFile: true });
  if (r.ok) await refreshAll(); else alert('刪除失敗');
}

// ---------------- 學生繳交彙整（每位學生可展開全部錄音） ----------------
function renderStudents() {
  const map = {};
  DB.submissions.forEach(s => {
    const k = (s.studentId || '') + '|' + (s.studentName || '(無名)');
    (map[k] = map[k] || []).push(s);
  });
  const keys = Object.keys(map).sort((a, b) => a.split('|')[1].localeCompare(b.split('|')[1], 'zh-Hant'));
  $('studentsTable').innerHTML = `
    <tr><th>學生</th><th>班級</th><th>繳交次數</th><th>最近繳交</th><th></th></tr>
    ${keys.map((k, i) => {
      const list = map[k];
      const n = k.split('|')[1];
      const latest = list.map(s => s.timestamp).sort().slice(-1)[0] || '';
      const room = roomName(list[0].roomId) || '—';
      const rows = list.map(s => {
        const graded = s.status === 'reviewed' && s.score !== '' && s.score != null;
        return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin:6px 0">
          <small style="color:var(--muted)">${esc(s.timestamp)}</small>
          <b>${esc(bookLabel(s.classId))} · ${esc(lessonLabelOf(s.classId, s.lessonId))}</b>
          ${graded ? `<span class="pill reviewed">✅ ${esc(s.score)}${/^\d+$/.test(String(s.score)) ? ' 分' : ''}</span>` : '<span class="pill new">待評分</span>'}
          <button class="btn btn-ghost btn-sm" onclick="playSub('${esc(s.fileId)}', this)">▶ 播放</button>
          <span class="playerHolder"></span>
          <button class="btn btn-ghost btn-sm" onclick="gradeSub(${s._row})">✍ 評分</button>
        </div>`;
      }).join('');
      return `<tr>
        <td><b>${esc(n)}</b></td><td>${esc(room)}</td><td>${list.length}</td><td>${esc(latest)}</td>
        <td><button class="btn btn-ghost btn-sm" onclick="toggleStuRecs(${i}, this)">🎵 全部錄音 ▾</button></td>
      </tr>
      <tr class="hidden" data-sturec="${i}"><td colspan="5">${rows}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="hint">尚無錄音</td></tr>'}`;
}
function toggleStuRecs(i, btn) {
  const tr = document.querySelector(`tr[data-sturec="${i}"]`);
  if (!tr) return;
  tr.classList.toggle('hidden');
  btn.innerText = tr.classList.contains('hidden') ? '🎵 全部錄音 ▾' : '🎵 收合 ▴';
}

// ---------------- 統計 ----------------
function renderStats() {
  const totalSubs = DB.submissions.length;
  const students = new Set(DB.submissions.map(s => s.studentName)).size;
  const graded = DB.submissions.filter(s => s.status === 'reviewed').length;
  $('statCards').innerHTML = [
    ['總繳交數', totalSubs], ['學生人數', students], ['已評分', graded], ['待評分', totalSubs - graded]
  ].map(([l, n]) => `<div class="stat"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');

  $('statTable').innerHTML = `
    <tr><th>書</th><th>課次</th><th>繳交數</th><th>已評</th><th>平均分</th></tr>
    ${DB.stats.map(v => `<tr>
      <td>${esc(bookLabel(v.classId))}</td><td>${esc(lessonLabelOf(v.classId, v.lessonId))}</td>
      <td>${v.count}</td><td>${v.graded}</td><td>${v.avg == null ? '—' : v.avg}</td></tr>`).join('') || '<tr><td colspan="5" class="hint">尚無資料</td></tr>'}`;
}

// ---------------- 課程管理 ----------------
function renderLessons() {
  const books = DB.classes.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  $('classTable').innerHTML = `
    <tr><th>書名</th><th>章節數</th><th>顯示</th><th></th></tr>
    ${books.map(c => `<tr>
      <td><b>${esc(c.bookTitle || c.classId)}</b></td>
      <td>${DB.lessons.filter(l => l.classId === c.classId).length}</td>
      <td>${String(c.active).toLowerCase() === 'no' ? '隱藏' : '✅'}</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editClassById('${esc(c.classId)}')">編輯</button>
          <button class="btn btn-danger btn-sm" onclick="delClass('${esc(c.classId)}')">🗑</button></td>
    </tr>`).join('') || '<tr><td colspan="4" class="hint">還沒有書，按右上「＋ 新增書本」。</td></tr>'}`;

  $('lessonTable').innerHTML = `
    <tr><th>書</th><th>課次</th><th>標題</th><th>課文</th><th>音檔</th><th>顯示</th><th></th></tr>
    ${DB.lessons.map(l => `<tr>
      <td>${esc(bookLabel(l.classId))}</td><td>${esc(l.lessonId)}</td><td>${esc(l.lessonLabel)}</td>
      <td>${esc(String(l.text).slice(0, 24))}…</td>
      <td>${(l.audioUrl || l.audioFileId) ? '🎵' : '—'}${String(l.shadowMode).toLowerCase() === 'yes' ? ' 🎧逐句' : ''}</td>
      <td>${String(l.active).toLowerCase() === 'no' ? '隱藏' : '✅'}</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editLessonById('${esc(l.classId)}','${esc(l.lessonId)}')">編輯</button>
          <button class="btn btn-danger btn-sm" onclick="delLesson('${esc(l.classId)}','${esc(l.lessonId)}')">🗑</button></td>
    </tr>`).join('')}`;
}

// 用 id 查資料再開編輯窗（避免把整筆資料塞進按鈕屬性，內容有引號會壞掉）
function editClassById(id) { editClass(DB.classes.find(c => c.classId === id)); }
function editLessonById(cid, lid) { editLesson(DB.lessons.find(l => l.classId === cid && l.lessonId === lid)); }
function editRoomById(id) { editRoom(DB.rooms.find(r => r.roomId === id)); }
function editStudentById(id) { editStudent(DB.students.find(s => s.studentId === id)); }
function editAssignmentById(id) { editAssignment(DB.assignments.find(a => a.assignId === id)); }
function editTeacherById(u) { editTeacher(DB.teachers.find(t => t.username === u)); }

function editClass(c) {
  EDITING_EXISTING = !!(c && c.classId);
  c = c || { classId: '', className: '', bookTitle: '', active: 'yes', order: 99 };
  openModal(`
    <div class="title-badge">${c.classId ? '編輯' : '新增'}書本</div>
    <label class="fld">書名（例：Wonder）</label><input id="cBook" value="${esc(c.bookTitle)}" placeholder="Wonder">
    <label class="fld">顯示給學生</label>
    <select id="cActive"><option value="yes" ${c.active !== 'no' ? 'selected' : ''}>是</option><option value="no" ${c.active === 'no' ? 'selected' : ''}>否</option></select>
    <p class="hint">💡 建好書之後，到下方「課文 / 示範音檔」幫這本書加 Chapter。要派給哪個班級，去「📌 派作業」選。</p>
    <input type="hidden" id="cId" value="${esc(c.classId)}">
    <input type="hidden" id="cOrder" value="${esc(c.order || '')}">
    <div style="height:12px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveClass()">儲存</button></div>`);
}
async function saveClass() {
  const title = ($('cBook').value || '').trim();
  if (!title) return alert('請填書名');
  // 書本ID 由系統自動產生，老師不用管
  let id = $('cId').value.trim();
  if (!id) id = 'b' + Date.now();
  // 排序自動：新書用「建立時間（秒）」，先建的排前面；既有的書維持原順序
  const order = $('cOrder').value || Math.floor(Date.now() / 1000);
  const r = await apiCall({ action: 'saveClass', password: PW, classId: id,
    className: title, bookTitle: title,
    gradeId: id, gradeName: title,
    order, active: $('cActive').value });
  if (r.ok) { closeModal(); await refreshAll(); } else alert('儲存失敗');
}
async function delClass(id) {
  if (!confirm('刪除書本 ' + id + '？（不會刪已繳交錄音）')) return;
  const r = await apiCall({ action: 'deleteClass', password: PW, classId: id });
  if (r.ok) await refreshAll(); else alert('刪除失敗');
}

function editLesson(l) {
  EDITING_EXISTING = !!(l && l.classId && l.lessonId);
  l = l || { classId: '', lessonId: '', lessonLabel: '', text: '', audioUrl: '', order: 99, active: 'yes', shadowMode: 'no', marks: '', gapMultiplier: '1.5', audioFileId: '' };
  EDIT_MARKS = parseMarkStr(l.marks);
  const shadowOn = String(l.shadowMode).toLowerCase() === 'yes';
  const opts = DB.classes.map(c => `<option value="${esc(c.classId)}" ${c.classId === l.classId ? 'selected' : ''}>${esc(bookLabel(c.classId))}</option>`).join('');
  openModal(`
    <div class="title-badge">${l.lessonId && l.classId ? '編輯' : '新增'}課文</div>
    <label class="fld">書本</label><select id="lClass" ${l.lessonId ? 'disabled' : ''}>${opts}</select>
    <input type="hidden" id="lId" value="${esc(l.lessonId)}">
    <label class="fld">章節標題（例：CH1）</label><input id="lLabel" value="${esc(l.lessonLabel)}" placeholder="CH1">
    <label class="fld">課文</label><textarea id="lText">${esc(l.text)}</textarea>
    <div class="row" style="gap:8px; flex-wrap:wrap; align-items:center; margin:6px 0 2px">
      <input type="file" id="lOcrImg" accept="image/*" onchange="ocrImage()" class="hidden">
      <button type="button" class="btn btn-ghost btn-sm" onclick="$('lOcrImg').click()">📷 上傳圖片辨識文字（OCR）</button>
      <span id="ocrStatus" class="hint"></span>
    </div>
    <label class="fld">示範音檔（擇一即可）</label>
    <input type="file" id="lAudioFile" accept="audio/*" onchange="uploadAudioFile()" style="padding:8px">
    <input type="hidden" id="lAudioFileId" value="${esc(l.audioFileId || '')}">
    <div id="audioStatus" class="hint" style="margin:6px 0">${l.audioFileId ? '✅ 已有上傳的音檔（可直接用，或重新上傳覆蓋）' : '從電腦選 mp3/m4a 直接上傳；或用 AI 朗讀課文；或貼網址。'}</div>
    <div class="row" style="gap:8px; flex-wrap:wrap; align-items:center; margin:4px 0 8px">
      <button type="button" class="btn btn-primary btn-sm" onclick="genTts()">🎙 AI 朗讀課文產生音檔</button>
      <select id="ttsVoice" style="max-width:230px; margin:0">
        <option value="sparkle">Sparkles ✨ 活潑兒童（推薦）</option>
        <option value="josh">Josh 👦 活力老師男聲</option>
        <option value="lily">Lily 🌸 甜美年輕女聲</option>
        <option value="bella">Bella ☀️ 明亮教學女聲</option>
        <option value="kimberly">Kimberly 🍵 溫暖沉穩女聲</option>
        <option value="female">Rachel 標準美式女聲</option>
        <option value="male">Adam 標準美式男聲</option>
      </select>
      <select id="ttsSpeed" style="max-width:120px; margin:0">
        <option value="0.7">🐢 很慢</option>
        <option value="0.8" selected>慢</option>
        <option value="0.9">稍慢</option>
        <option value="1">正常</option>
      </select>
      <span id="ttsStatus" class="hint"></span>
    </div>
    <input id="lAudio" value="${esc(l.audioUrl)}" onblur="reloadMarkAudio()" placeholder="或貼音檔網址（相對路徑 G7/x.mp3 或 https://…）">
    <label class="fld">顯示給學生</label>
    <select id="lActive"><option value="yes" ${l.active !== 'no' ? 'selected' : ''}>是</option><option value="no" ${l.active === 'no' ? 'selected' : ''}>否</option></select>
    <input type="hidden" id="lOrder" value="${esc(l.order || '')}">

    <div style="border-top:1px solid var(--line); margin-top:16px; padding-top:12px">
      <label class="fld" style="display:flex; align-items:center; gap:8px; cursor:pointer; margin:0 0 6px">
        <input type="checkbox" id="lShadow" ${shadowOn ? 'checked' : ''} onchange="toggleShadow()" style="width:auto"> 🎧 開啟逐句交錯跟讀（播一句 → 留空白給學生錄音 → 下一句）
      </label>
      <div id="shadowBox" class="${shadowOn ? '' : 'hidden'}" style="background:var(--card2); border:1px solid var(--line); border-radius:12px; padding:14px">
        <p class="hint">① 按 ▶ 播放音檔，<b>每聽完一句就按一次「✂ 在這裡分句」</b> — 停頓位置完全由你決定。<br>② 空白時間 = 該句長度 × 下方倍數（程度較弱的班級可調高）。</p>
        <audio id="markAudio" controls style="width:100%; margin:6px 0"></audio>
        <canvas id="waveCanvas" onclick="waveSeek(event)" style="width:100%;height:110px;background:#0e2038;border-radius:10px;cursor:crosshair;display:block"></canvas>
        <div class="hint" id="waveHint" style="margin:4px 0 8px">⏳ 波形載入中…</div>
        <div class="row" style="gap:8px; flex-wrap:wrap">
          <button type="button" class="btn btn-primary btn-sm" onclick="addMark()">✂ 在這裡分句</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="autoDetectMarks()">⚡ 自動偵測分句（音檔已含空白用）</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="undoMark()">↩ 復原</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="clearMarks()">🗑 清除</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="reloadMarkAudio()">🔄 重新載入音檔</button>
        </div>
        <div id="markList" style="margin-top:10px"></div>
        <label class="fld">空白倍數（例 1.5；<b>填 0＝音檔本身已含空白</b>，學生端不再停頓、螢光筆照樣逐句亮）</label>
        <input id="lGapMult" type="number" step="0.1" min="0" value="${esc(l.gapMultiplier || '1.5')}" style="max-width:140px">
      </div>
    </div>

    <p class="hint" style="margin-top:12px">⚠ 外部音檔網址需支援 CORS，否則混音錄不進老師聲音；建議把 mp3 放進同個 repo 用相對路徑最穩。</p>
    <div style="height:10px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveLesson()">儲存</button></div>`);
  reloadMarkAudio();
  renderMarks();
}

// ---- 分句標記工具 ----
function parseMarkStr(s) {
  return String(s || '').split(',').map(x => parseFloat(x.trim()))
    .filter(x => !isNaN(x) && x > 0).sort((a, b) => a - b);
}
function toggleShadow() {
  const on = $('lShadow').checked;
  $('shadowBox').classList.toggle('hidden', !on);
  if (on) reloadMarkAudio();
}
async function reloadMarkAudio() {
  const a = $('markAudio'); if (!a) return;
  // 1) 若剛選了本機檔案，直接用它（最即時）
  const inp = $('lAudioFile');
  if (inp && inp.files && inp.files[0]) { const u = URL.createObjectURL(inp.files[0]); a.src = u; a.load(); loadWave(u); return; }
  // 2) 退回音檔網址
  const src = ($('lAudio').value || '').trim();
  if (src) { a.src = src; a.load(); loadWave(src); }
  else { const h = $('waveHint'); if (h) h.innerText = '先上傳音檔或用 AI 朗讀，波形就會出現。'; }
}

// ---- 音檔波形圖（幫助老師看出句間停頓的位置） ----
let WAVE = { peaks: null, dur: 0, raf: 0 };
async function loadWave(src) {
  const c = $('waveCanvas'); if (!c || !src) return;
  WAVE.peaks = null; WAVE.dur = 0;
  const hint = $('waveHint'); if (hint) hint.innerText = '⏳ 波形載入中…';
  try {
    const ab = await fetch(src).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); });
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ac.decodeAudioData(ab);
    WAVE.dur = buf.duration;
    const data = buf.getChannelData(0);
    const W = 1200, step = Math.max(1, Math.floor(data.length / W));
    const peaks = new Array(W).fill(0);
    for (let i = 0; i < W; i++) {
      let m = 0;
      for (let j = i * step, e = Math.min(data.length, (i + 1) * step); j < e; j += 4) {
        const v = Math.abs(data[j]); if (v > m) m = v;
      }
      peaks[i] = m;
    }
    WAVE.peaks = peaks;
    if (ac.close) ac.close();
    if (hint) hint.innerText = '💡 深藍低谷＝句子間的停頓。點波形任一處可跳到該位置，聽完一句就按「✂ 在這裡分句」。';
    startWaveLoop();
  } catch (e) { if (hint) hint.innerText = '（波形載入失敗，仍可直接用上方播放器分句）'; }
}
function drawWave() {
  const c = $('waveCanvas'); if (!c || !WAVE.peaks) return;
  const dpr = 2, W = (c.clientWidth || 600) * dpr, H = 110 * dpr;
  if (c.width !== W) { c.width = W; c.height = H; }
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e2038'; ctx.fillRect(0, 0, W, H);
  const n = WAVE.peaks.length, mid = H / 2;
  const a = $('markAudio');
  const prog = (a && WAVE.dur) ? Math.min(1, a.currentTime / WAVE.dur) : 0;
  const bw = Math.max(1, W / n - 0.5);
  for (let i = 0; i < n; i++) {
    const h = Math.max(2, WAVE.peaks[i] * H * 0.86);
    ctx.fillStyle = (i / n) <= prog ? '#dcbb6a' : '#4a5f7a';
    ctx.fillRect(i / n * W, mid - h / 2, bw, h);
  }
  if (WAVE.dur) {
    EDIT_MARKS.forEach((t, i) => {
      const x = t / WAVE.dur * W;
      ctx.strokeStyle = '#c19a3d'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      ctx.fillStyle = '#efe4c8'; ctx.font = 'bold ' + 13 * dpr + 'px sans-serif';
      ctx.fillText(String(i + 1), x + 4 * dpr, 16 * dpr);
    });
    const px = prog * W;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
  }
}
function startWaveLoop() {
  cancelAnimationFrame(WAVE.raf);
  const tick = () => { if (!$('waveCanvas')) { cancelAnimationFrame(WAVE.raf); return; } drawWave(); WAVE.raf = requestAnimationFrame(tick); };
  WAVE.raf = requestAnimationFrame(tick);
}
// 自動偵測分句：找音檔裡的空白段（給「已剪好、含跟讀空白」的自備音檔用）
function autoDetectMarks() {
  if (!WAVE.peaks || !WAVE.dur) { alert('波形還沒載入好，等波形圖出現後再按一次。'); return; }
  const peaks = WAVE.peaks, n = peaks.length, dur = WAVE.dur;
  const th = Math.max(0.03, Math.max(...peaks) * 0.10); // 靜音門檻
  const minSilence = Math.max(2, Math.round(0.35 / dur * n)); // 至少 0.35 秒的空白才算
  const marks = [];
  let run = 0, seenSpeech = false;
  for (let i = 0; i < n; i++) {
    if (peaks[i] < th) { run++; continue; }
    // 遇到聲音：若前面是一段夠長的空白（且不是音檔開頭的靜音），這裡就是「下一句的開始」
    if (seenSpeech && run >= minSilence) {
      const t = Math.max(0.1, (i / n) * dur - 0.05);
      if (!marks.length || t - marks[marks.length - 1] > 0.5) marks.push(Math.round(t * 10) / 10);
    }
    seenSpeech = true;
    run = 0;
  }
  marks.push(Math.round((dur - 0.05) * 10) / 10); // 最後一句的結尾
  if (marks.length < 2) { alert('偵測不到明顯的空白段。請確認音檔句子之間有停頓，或改用手動「✂ 分句」。'); return; }
  EDIT_MARKS = [...new Set(marks)].sort((a, b) => a - b);
  renderMarks();
  $('lGapMult').value = 0; // 音檔已含空白 → 學生端不再另外停頓
  alert(`⚡ 偵測到 ${EDIT_MARKS.length} 句！\n\n請看波形圖上的金色線對不對（可點波形試聽、✕ 刪掉錯的、✂ 補標漏的）。\n空白倍數已自動設為 0（音檔已含空白，學生端不再另外停頓）。`);
}
function waveSeek(ev) {
  const a = $('markAudio'), c = $('waveCanvas');
  if (!a || !c || !WAVE.dur) return;
  const rect = c.getBoundingClientRect();
  a.currentTime = Math.max(0, Math.min(WAVE.dur, (ev.clientX - rect.left) / rect.width * WAVE.dur));
}
async function uploadAudioFile() {
  const inp = $('lAudioFile');
  if (!inp || !inp.files || !inp.files[0]) return;
  const file = inp.files[0];
  $('audioStatus').innerText = '上傳中…（' + file.name + '）請稍候';
  try {
    const base64 = await fileToBase64(file);
    const r = await apiCall({ action: 'uploadAudio', password: PW, audio: base64, mime: file.type || 'audio/mpeg', filename: file.name });
    if (!r.ok) throw new Error(r.error || 'fail');
    // 上傳後直接得到 CDN 網址，填入音檔網址欄
    $('lAudio').value = r.url;
    if ($('lAudioFileId')) $('lAudioFileId').value = '';
    $('audioStatus').innerText = '✅ 已上傳：' + (r.fileName || file.name) + '（記得按最下面「儲存」才生效）';
    const a = $('markAudio'); if (a) { const u = URL.createObjectURL(file); a.src = u; a.load(); loadWave(u); } // 立即可用來分句
  } catch (e) {
    $('audioStatus').innerText = '❌ 上傳失敗：' + (e.message || e);
  }
}
// ---- 圖片辨識文字（OCR，瀏覽器內建 Tesseract，不需金鑰） ----
let TESS_READY = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (TESS_READY) return TESS_READY;
  TESS_READY = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = resolve; s.onerror = () => reject(new Error('辨識引擎載入失敗，請檢查網路'));
    document.head.appendChild(s);
  });
  return TESS_READY;
}
async function ocrImage() {
  const inp = $('lOcrImg');
  if (!inp || !inp.files || !inp.files[0]) return;
  const file = inp.files[0];
  const st = $('ocrStatus');
  try {
    st.innerText = '⏳ 載入辨識引擎…（第一次會多等幾秒）';
    await loadTesseract();
    const r = await Tesseract.recognize(file, 'eng', {
      logger: m => { if (m.status === 'recognizing text') st.innerText = '⏳ 辨識中… ' + Math.round(m.progress * 100) + '%'; },
    });
    const text = (r.data.text || '').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) { st.innerText = '❌ 沒讀到文字，換張清楚一點的圖片試試'; return; }
    const ta = $('lText');
    ta.value = ta.value.trim() ? (ta.value.trim() + '\n\n' + text) : text;
    st.innerText = '✅ 完成！文字已加進課文欄，請檢查有沒有錯字再儲存。';
  } catch (e) {
    st.innerText = '❌ 辨識失敗：' + (e.message || e);
  } finally { inp.value = ''; }
}

// ---- AI 朗讀（ElevenLabs 文字轉語音） ----
async function genTts() {
  const text = ($('lText').value || '').trim();
  const st = $('ttsStatus');
  if (!text) { st.innerText = '❌ 課文是空的，請先輸入或用 OCR 辨識'; return; }
  if (!confirm('用 AI 朗讀整段課文產生示範音檔？\n（產出後會自動填入音檔欄，可直接做逐句分句）')) return;
  st.innerText = '⏳ AI 朗讀產生中…課文越長越久，請稍候';
  try {
    const r = await apiCall({ action: 'tts', password: PW, text, voice: $('ttsVoice').value, speed: $('ttsSpeed').value });
    if (!r.ok) throw new Error(r.error || 'fail');
    $('lAudio').value = r.url;
    if ($('lAudioFileId')) $('lAudioFileId').value = '';
    st.innerText = '✅ 完成！已填入音檔欄（記得按最下面「儲存」）';
    $('audioStatus').innerText = '✅ 已產生 AI 朗讀音檔，可播放下方分句工具做節點。';
    const a = $('markAudio'); if (a) { a.src = r.url; a.load(); loadWave(r.url); }
  } catch (e) { st.innerText = '❌ 失敗：' + (e.message || e); }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(r.result.split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}
function addMark() {
  const a = $('markAudio');
  if (!a || !a.duration) return alert('請先按 ▶ 播放音檔，再標記分句點');
  const t = Math.round(a.currentTime * 100) / 100;
  if (t <= 0) return;
  EDIT_MARKS.push(t);
  EDIT_MARKS = [...new Set(EDIT_MARKS)].sort((x, y) => x - y);
  renderMarks();
}
function undoMark() { EDIT_MARKS.pop(); renderMarks(); }
function removeMark(i) { EDIT_MARKS.splice(i, 1); renderMarks(); }
function clearMarks() { if (confirm('清除所有分句點？')) { EDIT_MARKS = []; renderMarks(); } }
function fmtT(s) { const m = Math.floor(s / 60), ss = s % 60; return m + ':' + (ss < 10 ? '0' : '') + ss.toFixed(1); }
function renderMarks() {
  const box = $('markList'); if (!box) return;
  if (!EDIT_MARKS.length) { box.innerHTML = '<span class="hint">尚無分句點。播放後按「✂ 在這裡分句」。</span>'; return; }
  box.innerHTML = '<span class="hint">共 ' + EDIT_MARKS.length + ' 句停頓：</span> ' +
    EDIT_MARKS.map((t, i) => `<span class="pill reviewed" style="margin:3px; display:inline-block">${i + 1}. ${fmtT(t)} <a onclick="removeMark(${i})" style="cursor:pointer;color:var(--danger);font-weight:700">✕</a></span>`).join('');
}
async function saveLesson() {
  const classId = $('lClass').value;
  if (!classId) return alert('請選書本');
  if (!($('lLabel').value || '').trim()) return alert('請填章節標題（例：CH1）');
  // 課次ID 由系統自動產生，老師不用管
  let lessonId = $('lId').value.trim();
  if (!lessonId) lessonId = 'l' + Date.now();
  const shadowOn = $('lShadow') && $('lShadow').checked;
  const r = await apiCall({ action: 'saveLesson', password: PW, classId, lessonId,
    lessonLabel: $('lLabel').value, text: $('lText').value, audioUrl: $('lAudio').value,
    audioFileId: ($('lAudioFileId') && $('lAudioFileId').value) || '',
    order: $('lOrder').value || Math.floor(Date.now() / 1000), active: $('lActive').value,
    shadowMode: shadowOn ? 'yes' : 'no',
    marks: EDIT_MARKS.join(','),
    gapMultiplier: ($('lGapMult') && $('lGapMult').value) || '1.5' });
  if (r.ok) { closeModal(); await refreshAll(); } else alert('儲存失敗');
}
async function delLesson(classId, lessonId) {
  if (!confirm(`刪除課文 ${classId}-${lessonId}？`)) return;
  const r = await apiCall({ action: 'deleteLesson', password: PW, classId, lessonId });
  if (r.ok) await refreshAll(); else alert('刪除失敗');
}

// ---------------- 設定 ----------------
async function changePassword() {
  const a = $('np1').value, b = $('np2').value;
  if (!a || a !== b) { $('pwMsg').innerText = '兩次密碼不一致'; return; }
  const r = await apiCall({ action: 'setPassword', password: PW, newPassword: a });
  if (r.ok) { if (!USER) { PW = a; sessionStorage.setItem('pas_pw', a); } $('pwMsg').innerText = '✅ 已更新'; $('np1').value = $('np2').value = ''; }
  else $('pwMsg').innerText = r.message || '更新失敗';
}

// ---------------- 班級 / 學生名單 / 派作業 ----------------
function roomById(id) { return DB.rooms.find(r => r.roomId === id); }
function roomName(id) { const r = roomById(id); return r ? (r.roomName || r.roomId) : id; }
function lessonLabelOf(classId, lessonId) { const l = DB.lessons.find(x => x.classId === classId && x.lessonId === lessonId); return l ? (l.lessonLabel || lessonId) : lessonId; }

function fillRoomSelects() {
  const opts = DB.rooms.map(r => `<option value="${esc(r.roomId)}">${esc(r.roomName)}（${esc(r.code)}）</option>`).join('');
  ['rRoom', 'aRoom'].forEach(id => { const el = $(id); if (el) { const cur = el.value; el.innerHTML = opts || '<option value="">（尚無班級，先到「班級」分頁新增）</option>'; if (cur) el.value = cur; } });
}
function teacherLabel(u) {
  if (!u) return '共用（所有老師）';
  const t = (DB.teachers || []).find(x => x.username === u);
  return t ? (t.name || u) : u;
}
function renderRooms() {
  const t = $('roomTable'); if (!t) return;
  const n = DB.rooms.length;
  t.innerHTML = `
    <tr><th style="width:76px">順序</th><th>班級名稱</th><th>班級代碼</th><th>負責老師</th><th>學生數</th><th>顯示</th><th></th></tr>
    ${DB.rooms.map((r, i) => `<tr>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" title="上移" onclick="moveRoom('${esc(r.roomId)}',-1)" ${i === 0 ? 'disabled style="opacity:.3"' : ''}>↑</button>
        <button class="btn btn-ghost btn-sm" title="下移" onclick="moveRoom('${esc(r.roomId)}',1)" ${i === n - 1 ? 'disabled style="opacity:.3"' : ''}>↓</button>
      </td>
      <td><b>${esc(r.roomName)}</b></td>
      <td><span class="pill reviewed">${esc(r.code)}</span></td>
      <td>${esc(teacherLabel(r.owner))}</td>
      <td>${DB.students.filter(s => s.roomId === r.roomId).length}</td>
      <td>${String(r.active).toLowerCase() === 'no' ? '隱藏' : '✅'}</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editRoomById('${esc(r.roomId)}')">編輯</button>
          <button class="btn btn-danger btn-sm" onclick="delRoom('${esc(r.roomId)}')">🗑</button></td>
    </tr>`).join('') || '<tr><td colspan="7" class="hint">還沒有班級，按右上「＋ 新增班級」。</td></tr>'}`;
}
// 上移/下移班級：畫面立即更新，順序存回雲端
let MOVING_ROOM = false;
async function moveRoom(id, dir) {
  if (MOVING_ROOM) return;
  const arr = DB.rooms;
  const i = arr.findIndex(r => r.roomId === id), j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  renderRooms(); fillRoomSelects();
  MOVING_ROOM = true;
  try {
    const changed = [];
    arr.forEach((r, idx) => { if (Number(r.order) !== idx + 1) { r.order = idx + 1; changed.push(r); } });
    for (const r of changed) {
      await apiCall({ action: 'saveRoom', password: PW, roomId: r.roomId, roomName: r.roomName, code: r.code, owner: r.owner || '', active: r.active, order: r.order });
    }
  } finally { MOVING_ROOM = false; }
}
function editRoom(r) {
  const isNew = !(r && r.roomId);
  r = r || { roomId: '', roomName: '', code: '', active: 'yes', owner: '' };
  // 負責老師：主帳號可指派；一般老師新增的班自動掛在自己名下
  let ownerField;
  if (ME.role === 'admin') {
    const opts = ['<option value="">共用（所有老師）</option>']
      .concat((DB.teachers || []).map(t => `<option value="${esc(t.username)}" ${t.username === r.owner ? 'selected' : ''}>${esc(t.name || t.username)}</option>`))
      .join('');
    ownerField = `<label class="fld">負責老師（老師只會看到自己負責的班）</label><select id="kOwner">${opts}</select>`;
  } else {
    const owner = isNew ? USER : (r.owner || '');
    ownerField = `<input type="hidden" id="kOwner" value="${esc(owner)}">`;
  }
  openModal(`
    <div class="title-badge">${r.roomId ? '編輯' : '新增'}班級</div>
    <label class="fld">班級名稱</label><input id="kName" value="${esc(r.roomName)}" placeholder="例：週三晚班">
    <label class="fld">班級代碼（發給學生登入用，英數字，例 abc123）</label>
    <input id="kCode" value="${esc(r.code)}" placeholder="abc123">
    ${ownerField}
    <label class="fld">顯示</label>
    <select id="kActive"><option value="yes" ${r.active !== 'no' ? 'selected' : ''}>是</option><option value="no" ${r.active === 'no' ? 'selected' : ''}>否</option></select>
    <input type="hidden" id="kId" value="${esc(r.roomId)}">
    <input type="hidden" id="kOrder" value="${esc(r.order || (DB.rooms.length + 1))}">
    <div style="height:12px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveRoom()">儲存</button></div>`);
}
async function saveRoom() {
  const code = ($('kCode').value || '').trim(), name = ($('kName').value || '').trim();
  if (!name) return alert('請填班級名稱');
  if (!code) return alert('請填班級代碼');
  if (DB.rooms.some(r => r.roomId !== $('kId').value && String(r.code).trim().toLowerCase() === code.toLowerCase()))
    return alert('這個班級代碼已被其他班級使用，請換一個');
  const r = await apiCall({ action: 'saveRoom', password: PW, roomId: $('kId').value, roomName: name, code, owner: ($('kOwner') && $('kOwner').value) || '', active: $('kActive').value, order: $('kOrder') ? $('kOrder').value : '' });
  if (r.ok) { closeModal(); await refreshAll(); } else alert('儲存失敗');
}
async function delRoom(id) {
  if (!confirm('刪除這個班級？（學生名單與已派作業會留著）')) return;
  const r = await apiCall({ action: 'deleteRoom', password: PW, roomId: id });
  if (r.ok) await refreshAll(); else alert('刪除失敗');
}

function renderRoster() {
  const t = $('rosterTable'); if (!t) return;
  const roomId = $('rRoom') ? $('rRoom').value : '';
  const list = DB.students.filter(s => s.roomId === roomId).sort((a, b) => (a.order || 0) - (b.order || 0));
  t.innerHTML = `
    <tr><th>學生姓名</th><th>PIN（可空）</th><th>顯示</th><th></th></tr>
    ${list.map(s => `<tr>
      <td><b>${esc(s.name)}</b></td><td>${esc(s.pin) || '—'}</td>
      <td>${String(s.active).toLowerCase() === 'no' ? '隱藏' : '✅'}</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editStudentById('${esc(s.studentId)}')">編輯</button>
          <button class="btn btn-danger btn-sm" onclick="delStudent('${esc(s.studentId)}')">🗑</button></td>
    </tr>`).join('') || `<tr><td colspan="4" class="hint">${DB.rooms.length ? '這個班還沒有學生，按「＋ 新增學生」或「批次貼上名單」。' : '請先到「班級」分頁新增班級。'}</td></tr>`}`;
}
function editStudent(s) {
  const roomId = (s && s.roomId) || ($('rRoom') ? $('rRoom').value : '');
  s = s || { studentId: '', roomId: roomId, name: '', pin: '', active: 'yes' };
  const ropts = DB.rooms.map(r => `<option value="${esc(r.roomId)}" ${r.roomId === s.roomId ? 'selected' : ''}>${esc(r.roomName)}</option>`).join('');
  openModal(`
    <div class="title-badge">${s.studentId ? '編輯' : '新增'}學生</div>
    <label class="fld">班級</label><select id="sRoom">${ropts}</select>
    <label class="fld">學生姓名</label><input id="sName" value="${esc(s.name)}">
    <label class="fld">PIN 碼（4 位數，可留空＝不用 PIN）</label><input id="sPin" value="${esc(s.pin)}" maxlength="6">
    <input type="hidden" id="sId" value="${esc(s.studentId)}">
    <div style="height:12px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveStudent()">儲存</button></div>`);
}
async function saveStudent() {
  const name = ($('sName').value || '').trim();
  if (!name) return alert('請填學生姓名');
  const r = await apiCall({ action: 'saveStudent', password: PW, studentId: $('sId').value, roomId: $('sRoom').value, name, pin: ($('sPin').value || '').trim() });
  if (r.ok) { closeModal(); await refreshAll(); } else alert('儲存失敗');
}
async function delStudent(id) {
  if (!confirm('刪除這個學生？')) return;
  const r = await apiCall({ action: 'deleteStudent', password: PW, studentId: id });
  if (r.ok) await refreshAll(); else alert('刪除失敗');
}
function bulkStudents() {
  const roomId = $('rRoom') ? $('rRoom').value : '';
  if (!roomId) return alert('請先在上面選一個班級');
  openModal(`
    <div class="title-badge">批次新增學生到「${esc(roomName(roomId))}」</div>
    <p class="hint">一行一個名字，貼上後按新增。</p>
    <textarea id="bNames" style="min-height:180px" placeholder="小明&#10;小華&#10;小美"></textarea>
    <div style="height:12px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveBulk('${esc(roomId)}')">新增</button></div>`);
}
async function saveBulk(roomId) {
  const names = ($('bNames').value || '').split('\n').map(x => x.trim()).filter(Boolean);
  if (!names.length) return alert('請至少輸入一個名字');
  const r = await apiCall({ action: 'saveStudentsBulk', password: PW, roomId, names });
  if (r.ok) { closeModal(); await refreshAll(); alert('已新增 ' + r.created + ' 位學生'); } else alert('新增失敗');
}

// 今天日期 yyyy-mm-dd（本機時間＝台灣）
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function renderAssignments() {
  const t = $('assignTable'); if (!t) return;
  const roomId = $('aRoom') ? $('aRoom').value : '';
  // 開始日新的在上面；同一天派的照派的先後
  const made = a => { const m = /^a(\d{13})/.exec(a.assignId || ''); return m ? Number(m[1]) : 0; };
  const list = DB.assignments.filter(a => a.roomId === roomId)
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')) || (made(a) - made(b)));
  const today = todayStr();
  t.innerHTML = `
    <tr><th>指派內容（書 · 課次）</th><th>開始日</th><th>截止日</th><th>顯示</th><th></th></tr>
    ${list.map(a => `<tr>
      <td><b>${esc(bookLabel(a.classId))}</b> · ${esc(lessonLabelOf(a.classId, a.lessonId))}</td>
      <td>${esc(a.startDate) || '—'}${a.startDate && a.startDate > today ? ' <span class="pill new">還沒開始</span>' : ''}</td>
      <td>${esc(a.dueDate) || '—'}</td>
      <td>${String(a.active).toLowerCase() === 'no' ? '隱藏' : '✅'}</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editAssignmentById('${esc(a.assignId)}')">編輯</button>
          <button class="btn btn-danger btn-sm" onclick="delAssignment('${esc(a.assignId)}')">🗑</button></td>
    </tr>`).join('') || `<tr><td colspan="5" class="hint">${DB.rooms.length ? '這個班還沒派作業，按「＋ 指派作業」。' : '請先到「班級」分頁新增班級。'}</td></tr>`}`;
}
function editAssignment(a) {
  const roomId = (a && a.roomId) || ($('aRoom') ? $('aRoom').value : '');
  a = a || { assignId: '', roomId: roomId, classId: '', lessonId: '', startDate: todayStr(), dueDate: '', active: 'yes', note: '' };
  const ropts = DB.rooms.map(r => `<option value="${esc(r.roomId)}" ${r.roomId === a.roomId ? 'selected' : ''}>${esc(r.roomName)}</option>`).join('');
  const bopts = DB.classes.map(c => `<option value="${esc(c.classId)}" ${c.classId === a.classId ? 'selected' : ''}>${esc(bookLabel(c.classId))}</option>`).join('');
  openModal(`
    <div class="title-badge">${a.assignId ? '編輯' : '指派'}作業</div>
    <label class="fld">指派給哪個班級</label><select id="gRoom">${ropts}</select>
    <label class="fld">選書本</label><select id="gBook" onchange="fillAssignLessons()">${bopts}</select>
    <label class="fld">選課次</label><select id="gLesson"></select>
    <div class="grid2">
      <div><label class="fld">開始日（這天起孩子看得到）</label><input id="gStart" type="date" value="${esc(a.startDate || todayStr())}"></div>
      <div><label class="fld">截止日（可空）</label><input id="gDue" type="date" value="${esc(a.dueDate)}"></div>
    </div>
    <input type="hidden" id="gId" value="${esc(a.assignId)}">
    <input type="hidden" id="gLessonCur" value="${esc(a.lessonId)}">
    <div style="height:12px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveAssignment()">儲存</button></div>`);
  fillAssignLessons();
}
function fillAssignLessons() {
  const classId = $('gBook') ? $('gBook').value : '';
  const cur = $('gLessonCur') ? $('gLessonCur').value : '';
  const ls = DB.lessons.filter(l => l.classId === classId).sort((a, b) => (a.order || 0) - (b.order || 0));
  $('gLesson').innerHTML = ls.map(l => `<option value="${esc(l.lessonId)}" ${l.lessonId === cur ? 'selected' : ''}>${esc(l.lessonLabel || l.lessonId)}</option>`).join('') || '<option value="">（這本書還沒有課文）</option>';
}
async function saveAssignment() {
  const roomId = $('gRoom').value, classId = $('gBook').value, lessonId = $('gLesson').value;
  if (!roomId || !classId || !lessonId) return alert('請選班級、書本、課次');
  const startDate = $('gStart').value || todayStr(), dueDate = $('gDue').value;
  if (dueDate && dueDate < startDate) return alert('截止日不能早於開始日');
  const r = await apiCall({ action: 'saveAssignment', password: PW, assignId: $('gId').value, roomId, classId, lessonId, startDate, dueDate });
  if (r.ok) { closeModal(); await refreshAll(); } else alert('儲存失敗');
}
async function delAssignment(id) {
  if (!confirm('取消這個作業指派？（不會刪學生已交的錄音）')) return;
  const r = await apiCall({ action: 'deleteAssignment', password: PW, assignId: id });
  if (r.ok) await refreshAll(); else alert('刪除失敗');
}

// ---------------- 老師帳號（僅主帳號可見）----------------
function renderTeachers() {
  const t = $('teacherTable'); if (!t) return;
  t.innerHTML = `
    <tr><th>帳號</th><th>顯示名稱</th><th>密碼</th><th>角色</th><th>啟用</th><th></th></tr>
    ${(DB.teachers || []).map(x => `<tr>
      <td><b>${esc(x.username)}</b></td><td>${esc(x.name)}</td><td>${esc(x.password)}</td>
      <td>${x.role === 'admin' ? '主帳號級' : '老師'}</td>
      <td>${String(x.active).toLowerCase() === 'no' ? '停用' : '✅'}</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editTeacherById('${esc(x.username)}')">編輯</button>
          <button class="btn btn-danger btn-sm" onclick="delTeacher('${esc(x.username)}')">🗑</button></td>
    </tr>`).join('') || '<tr><td colspan="6" class="hint">還沒有其他老師帳號，按右上「＋ 新增老師」。</td></tr>'}`;
}
function editTeacher(x) {
  x = x || { username: '', password: '', name: '', role: 'teacher', active: 'yes' };
  openModal(`
    <div class="title-badge">${x.username ? '編輯' : '新增'}老師帳號</div>
    <label class="fld">帳號（登入用，英數字，建立後勿改）</label><input id="tUser" value="${esc(x.username)}" ${x.username ? 'readonly' : ''} autocapitalize="off">
    <label class="fld">密碼</label><input id="tPass" value="${esc(x.password)}">
    <label class="fld">顯示名稱</label><input id="tName" value="${esc(x.name)}">
    <div class="grid2">
      <div><label class="fld">角色</label>
        <select id="tRole"><option value="teacher" ${x.role !== 'admin' ? 'selected' : ''}>老師</option><option value="admin" ${x.role === 'admin' ? 'selected' : ''}>主帳號級（可管帳號）</option></select></div>
      <div><label class="fld">啟用</label>
        <select id="tActive"><option value="yes" ${x.active !== 'no' ? 'selected' : ''}>是</option><option value="no" ${x.active === 'no' ? 'selected' : ''}>否</option></select></div>
    </div>
    <div style="height:12px"></div>
    <div class="row"><button class="btn btn-ghost" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveTeacher()">儲存</button></div>`);
}
async function saveTeacher() {
  const u = ($('tUser').value || '').trim();
  if (!u) return alert('請填帳號');
  if (!($('tPass').value || '').trim()) return alert('請填密碼');
  const r = await apiCall({ action: 'saveTeacher', password: PW, username2: u, password2: $('tPass').value, name: $('tName').value, role: $('tRole').value, active: $('tActive').value });
  if (r.ok) { closeModal(); await refreshAll(); } else alert(r.message || '儲存失敗');
}
async function delTeacher(u) {
  if (!confirm('刪除老師帳號「' + u + '」？')) return;
  const r = await apiCall({ action: 'deleteTeacher', password: PW, username2: u });
  if (r.ok) await refreshAll(); else alert(r.message || '刪除失敗');
}

// ---------------- Modal ----------------
function openModal(html) { $('modalBody').innerHTML = html; $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); if (window.WAVE) cancelAnimationFrame(WAVE.raf); }
