// ===================== 데이터 모델 & 저장 =====================
const STORAGE_KEY = 'suneung_app_data_v1';

const DEFAULT_SUBJECTS = [
  { id: 'kor', name: '국어', teacher: '강기분', stages: ['기출', '강의', '복습', '실모'], stage: 0, pct: 0, color: '#FF5C39' },
  { id: 'math', name: '수학', teacher: '강영찬 Fine-Tuning', stages: ['개념', '기출', '복습', '실모'], stage: 0, pct: 0, color: '#F5C26B' },
  { id: 'eng', name: '영어', teacher: '학원(기출→수특→수완→실모)', stages: ['기출', '수특', '수완', '실모'], stage: 0, pct: 0, color: '#4ADE9B' },
  { id: 'soc', name: '사회문화', teacher: '임정환', stages: ['개념', '기출', '복습', '실모'], stage: 0, pct: 0, color: '#6FA8FF' },
  { id: 'bio', name: '생명과학1', teacher: '홍준용', stages: ['개념', '기출', '복습', '실모'], stage: 0, pct: 0, color: '#C792FF' },
];

function defaultData() {
  return {
    examDate: '2027-11-18',
    subjects: JSON.parse(JSON.stringify(DEFAULT_SUBJECTS)),
    routinesByDate: {}, // { 'YYYY-MM-DD': [ {id,name,minutes,done} ] }
    scores: [], // { id, subjectId, type, date, score, grade, memo }
  };
}

let data = loadData();

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultData();
    const parsed = JSON.parse(raw);
    // merge in case of missing fields from future updates
    const base = defaultData();
    return Object.assign(base, parsed);
  } catch (e) {
    console.error('load fail', e);
    return defaultData();
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function todayStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

// ===================== TAB NAV =====================
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('view-' + tab.dataset.view).classList.add('active');
    if (tab.dataset.view === 'scores') renderScores();
    if (tab.dataset.view === 'subjects') renderSubjects();
    if (tab.dataset.view === 'settings') document.getElementById('examDateInput').value = data.examDate;
  });
});

// ===================== D-DAY =====================
function renderDday() {
  const exam = new Date(data.examDate + 'T00:00:00');
  const now = new Date();
  now.setHours(0,0,0,0);
  const diffDays = Math.ceil((exam - now) / 86400000);

  const ddayEl = document.getElementById('ddayNum');
  if (diffDays > 0) {
    ddayEl.innerHTML = `D-<span>${diffDays}</span>`;
  } else if (diffDays === 0) {
    ddayEl.innerHTML = `D-DAY`;
  } else {
    ddayEl.innerHTML = `D+<span>${Math.abs(diffDays)}</span>`;
  }

  document.getElementById('examDateLabel').textContent =
    exam.getFullYear() + '.' + String(exam.getMonth()+1).padStart(2,'0') + '.' + String(exam.getDate()).padStart(2,'0') + ' 시행';

  // progress bar: assume a 365-day runway for visual sense, clamp
  const totalRunway = 365;
  const elapsedRatio = Math.min(1, Math.max(0, (totalRunway - diffDays) / totalRunway));
  document.getElementById('ddayBar').style.width = (elapsedRatio * 100) + '%';
}

function saveExamDate() {
  const v = document.getElementById('examDateInput').value;
  if (!v) return;
  data.examDate = v;
  saveData();
  renderDday();
}

// ===================== ROUTINE VIEW =====================
let routineDayOffset = 0;

function changeRoutineDay(delta) {
  routineDayOffset += delta;
  renderRoutine();
}

function renderRoutine() {
  const dateKey = todayStr(routineDayOffset);
  const label = document.getElementById('routineDateLabel');
  const sub = document.getElementById('routineDateSub');

  if (routineDayOffset === 0) label.textContent = '오늘';
  else if (routineDayOffset === -1) label.textContent = '어제';
  else if (routineDayOffset === 1) label.textContent = '내일';
  else label.textContent = dateKey.slice(5).replace('-', '/');

  const d = new Date(dateKey + 'T00:00:00');
  const days = ['일','월','화','수','목','금','토'];
  sub.textContent = dateKey + ' (' + days[d.getDay()] + ')';

  const list = data.routinesByDate[dateKey] || [];
  const listEl = document.getElementById('routineList');

  if (list.length === 0) {
    listEl.innerHTML = `<div class="empty">아직 등록된 루틴이 없어.<br>아래에서 오늘 할 일을 추가해봐.</div>`;
  } else {
    listEl.innerHTML = list.map(r => `
      <div class="routine-item">
        <div class="routine-check ${r.done ? 'done' : ''}" onclick="toggleRoutine('${dateKey}','${r.id}')">${r.done ? '✓' : ''}</div>
        <div class="routine-text">
          <div class="name ${r.done ? 'done' : ''}">${escapeHtml(r.name)}</div>
          <div class="time">${r.minutes ? r.minutes + '분' : '시간 미지정'}</div>
        </div>
        <button class="routine-del" onclick="deleteRoutine('${dateKey}','${r.id}')">×</button>
      </div>
    `).join('');
  }

  const totalMin = list.filter(r => r.done).reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  document.getElementById('todayMinutes').textContent = formatMinutes(totalMin);
  document.getElementById('todayDoneCount').textContent = `${list.filter(r=>r.done).length}/${list.length}`;
}

function formatMinutes(min) {
  if (min < 60) return min + '분';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

function addRoutine() {
  const nameInput = document.getElementById('routineNameInput');
  const minInput = document.getElementById('routineMinInput');
  const name = nameInput.value.trim();
  if (!name) return;
  const minutes = Number(minInput.value) || 0;

  const dateKey = todayStr(routineDayOffset);
  if (!data.routinesByDate[dateKey]) data.routinesByDate[dateKey] = [];
  data.routinesByDate[dateKey].push({ id: uid(), name, minutes, done: false });
  saveData();
  nameInput.value = '';
  minInput.value = '';
  renderRoutine();
}

function toggleRoutine(dateKey, id) {
  const item = (data.routinesByDate[dateKey] || []).find(r => r.id === id);
  if (item) item.done = !item.done;
  saveData();
  renderRoutine();
}

function deleteRoutine(dateKey, id) {
  data.routinesByDate[dateKey] = (data.routinesByDate[dateKey] || []).filter(r => r.id !== id);
  saveData();
  renderRoutine();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ===================== SUBJECTS VIEW =====================
function renderSubjects() {
  const listEl = document.getElementById('subjectList');
  listEl.innerHTML = data.subjects.map(s => `
    <div class="subject-card" style="border-left:3px solid ${s.color};">
      <div class="subject-head">
        <div>
          <div class="subject-name">${escapeHtml(s.name)}</div>
          <div class="subject-meta">${escapeHtml(s.teacher)}</div>
        </div>
        <div class="subject-pct" style="color:${s.color}">${s.pct}%</div>
      </div>
      <div class="subject-track"><div class="subject-fill" style="width:${s.pct}%; background:${s.color}"></div></div>
      <div class="subject-stage-row">
        ${s.stages.map((stg, i) => `
          <div class="stage-chip ${i === s.stage ? 'active' : ''}" onclick="setStage('${s.id}', ${i})">${escapeHtml(stg)}</div>
        `).join('')}
      </div>
      <div style="margin-top:11px; display:flex; justify-content:space-between; align-items:center;">
        <button class="subject-edit-toggle" onclick="toggleEdit('${s.id}')">진도% / 강사 수정</button>
      </div>
      <div class="subject-edit-panel" id="edit-${s.id}">
        <div class="edit-grid">
          <input type="number" min="0" max="100" placeholder="진도 %" id="pct-${s.id}" value="${s.pct}">
          <input type="text" placeholder="강사명" id="teacher-${s.id}" value="${escapeHtml(s.teacher)}">
        </div>
        <button class="btn full" onclick="applyEdit('${s.id}')">적용</button>
      </div>
    </div>
  `).join('');
}

function setStage(id, stageIdx) {
  const s = data.subjects.find(x => x.id === id);
  if (!s) return;
  s.stage = stageIdx;
  saveData();
  renderSubjects();
}

function toggleEdit(id) {
  const panel = document.getElementById('edit-' + id);
  panel.classList.toggle('open');
}

function applyEdit(id) {
  const s = data.subjects.find(x => x.id === id);
  if (!s) return;
  const pctVal = Number(document.getElementById('pct-' + id).value);
  const teacherVal = document.getElementById('teacher-' + id).value.trim();
  s.pct = Math.min(100, Math.max(0, isNaN(pctVal) ? s.pct : pctVal));
  if (teacherVal) s.teacher = teacherVal;
  saveData();
  renderSubjects();
}

// ===================== SCORES VIEW =====================
let selectedScoreSubject = 'all';

function renderScores() {
  const selectEl = document.getElementById('scoreSubjectSelect');
  const pills = [{ id: 'all', name: '전체' }, ...data.subjects];
  selectEl.innerHTML = pills.map(s => `
    <div class="score-pill ${selectedScoreSubject === s.id ? 'active' : ''}" onclick="selectScoreSubject('${s.id}')">${escapeHtml(s.name)}</div>
  `).join('');

  // populate modal subject select
  const modalSel = document.getElementById('scoreModalSubject');
  modalSel.innerHTML = data.subjects.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  let filtered = data.scores.slice();
  if (selectedScoreSubject !== 'all') {
    filtered = filtered.filter(sc => sc.subjectId === selectedScoreSubject);
  }
  filtered.sort((a, b) => a.date.localeCompare(b.date));

  renderScoreChart(filtered);
  renderScoreList(filtered.slice().reverse());
}

function selectScoreSubject(id) {
  selectedScoreSubject = id;
  renderScores();
}

let scoreChartInstance = null;

function renderScoreChart(filtered) {
  const canvas = document.getElementById('scoreChart');
  const wrap = canvas.parentElement;

  if (filtered.length === 0) {
    if (scoreChartInstance) { scoreChartInstance.destroy(); scoreChartInstance = null; }
    canvas.style.display = 'none';
    if (!wrap.querySelector('.chart-empty')) {
      const div = document.createElement('div');
      div.className = 'chart-empty';
      div.textContent = '아직 기록된 성적이 없어. 추가해보자.';
      wrap.appendChild(div);
    }
    return;
  } else {
    canvas.style.display = 'block';
    const emptyEl = wrap.querySelector('.chart-empty');
    if (emptyEl) emptyEl.remove();
  }

  let datasets;
  if (selectedScoreSubject === 'all') {
    const bySubject = {};
    filtered.forEach(sc => {
      if (!bySubject[sc.subjectId]) bySubject[sc.subjectId] = [];
      bySubject[sc.subjectId].push(sc);
    });
    datasets = Object.keys(bySubject).map(subId => {
      const subj = data.subjects.find(s => s.id === subId);
      return {
        label: subj ? subj.name : subId,
        data: bySubject[subId].map(sc => ({ x: sc.date, y: Number(sc.score) })),
        borderColor: subj ? subj.color : '#FF5C39',
        backgroundColor: subj ? subj.color : '#FF5C39',
        tension: 0.3,
        pointRadius: 4,
      };
    });
  } else {
    const subj = data.subjects.find(s => s.id === selectedScoreSubject);
    datasets = [{
      label: subj ? subj.name : '',
      data: filtered.map(sc => ({ x: sc.date, y: Number(sc.score) })),
      borderColor: subj ? subj.color : '#FF5C39',
      backgroundColor: subj ? subj.color : '#FF5C39',
      tension: 0.3,
      pointRadius: 4,
      fill: true,
    }];
  }

  if (scoreChartInstance) scoreChartInstance.destroy();
  scoreChartInstance = new Chart(canvas, {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      plugins: {
        legend: { display: selectedScoreSubject === 'all', labels: { color: '#8C93A6', font: { size: 11 } } },
      },
      scales: {
        x: { type: 'time', time: { unit: 'month' }, ticks: { color: '#565D70', font: {size:10} }, grid: { color: '#1A2030' } },
        y: { ticks: { color: '#565D70', font: {size:10} }, grid: { color: '#1A2030' } },
      },
    },
  });
}

function renderScoreList(list) {
  const listEl = document.getElementById('scoreList');
  if (list.length === 0) {
    listEl.innerHTML = '';
    return;
  }
  listEl.innerHTML = list.map(sc => {
    const subj = data.subjects.find(s => s.id === sc.subjectId);
    const gradeColor = sc.grade <= 2 ? 'var(--good)' : sc.grade <= 4 ? 'var(--warn)' : 'var(--signal)';
    return `
      <div class="score-list-item">
        <div class="score-grade-badge" style="background:${subj ? subj.color+'22' : '#222'}; color:${subj ? subj.color : '#fff'}">${sc.grade ? sc.grade+'등급' : '-'}</div>
        <div class="score-detail">
          <div class="label">${subj ? escapeHtml(subj.name) : ''} · ${escapeHtml(sc.type)}</div>
          <div class="date">${sc.date}${sc.memo ? ' · ' + escapeHtml(sc.memo) : ''}</div>
        </div>
        <div class="score-num">${sc.score}</div>
      </div>
    `;
  }).join('');
}

function openScoreModal() {
  document.getElementById('scoreModalDate').value = todayStr();
  document.getElementById('scoreModal').classList.add('open');
}

function closeScoreModal() {
  document.getElementById('scoreModal').classList.remove('open');
}

function saveScore() {
  const subjectId = document.getElementById('scoreModalSubject').value;
  const type = document.getElementById('scoreModalType').value;
  const date = document.getElementById('scoreModalDate').value;
  const score = Number(document.getElementById('scoreModalScore').value);
  const grade = Number(document.getElementById('scoreModalGrade').value) || null;
  const memo = document.getElementById('scoreModalMemo').value.trim();

  if (!date || isNaN(score)) {
    alert('날짜와 점수는 필수야');
    return;
  }

  data.scores.push({ id: uid(), subjectId, type, date, score, grade, memo });
  saveData();

  document.getElementById('scoreModalScore').value = '';
  document.getElementById('scoreModalGrade').value = '';
  document.getElementById('scoreModalMemo').value = '';
  closeScoreModal();
  renderScores();
}

// ===================== SETTINGS / BACKUP =====================
function exportData() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `study-backup-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      data = Object.assign(defaultData(), imported);
      saveData();
      renderAll();
      alert('가져오기 완료');
    } catch (err) {
      alert('파일을 읽을 수 없어. JSON 형식인지 확인해줘.');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function resetAllData() {
  if (!confirm('모든 데이터를 삭제할까? 되돌릴 수 없어.')) return;
  data = defaultData();
  saveData();
  renderAll();
}

// ===================== INIT =====================
function renderAll() {
  renderDday();
  renderRoutine();
  renderSubjects();
  renderScores();
}

renderAll();

// register service worker for PWA installability
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
