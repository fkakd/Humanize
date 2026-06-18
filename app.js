// ===================== 데이터 모델 & 저장 =====================
const STORAGE_KEY = 'suneung_app_data_v2';
const OLD_STORAGE_KEY = 'suneung_app_data_v1';

function makePassageArray() {
  return new Array(100).fill(false);
}

const DEFAULT_SUBJECTS = [
  {
    id: 'kor', name: '국어', teacher: '강기분', type: 'passage', color: '#FF5C39',
    sections: [
      { id: 'reading', name: '독서', passages: makePassageArray() },
      { id: 'literature', name: '문학', passages: makePassageArray() },
    ],
  },
  { id: 'math', name: '수학', teacher: '강영찬 Fine-Tuning', type: 'rounds', stages: ['개념', '기출', '복습', '실모'], stage: 0, rounds: 0, color: '#F5C26B' },
  { id: 'eng', name: '영어', teacher: '학원(기출→수특→수완→실모)', type: 'rounds', stages: ['기출', '수특', '수완', '실모'], stage: 0, rounds: 0, color: '#4ADE9B' },
  { id: 'soc', name: '사회문화', teacher: '임정환', type: 'rounds', stages: ['개념', '기출', '복습', '실모'], stage: 0, rounds: 0, color: '#6FA8FF' },
  { id: 'bio', name: '생명과학1', teacher: '홍준용', type: 'rounds', stages: ['개념', '기출', '복습', '실모'], stage: 0, rounds: 0, color: '#C792FF' },
];

function defaultData() {
  return {
    examDate: '2027-11-18',
    dailyGoalMinutes: 480,
    subjects: JSON.parse(JSON.stringify(DEFAULT_SUBJECTS)),
    routinesByDate: {}, // { 'YYYY-MM-DD': [ {id, name, minutes, done, tplId|null} ] }
    routineTemplates: [], // { id, name, minutes }
    scores: [], // { id, subjectId, type, date, score, grade, memo }
    lastGeneratedDate: null, // 마지막으로 템플릿이 채워진 날짜
  };
}

let data = loadData();
ensureTodayRoutines();

function loadData() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // try migrate from v1
      const oldRaw = localStorage.getItem(OLD_STORAGE_KEY);
      if (oldRaw) {
        try {
          const old = JSON.parse(oldRaw);
          const base = defaultData();
          base.examDate = old.examDate || base.examDate;
          base.routinesByDate = old.routinesByDate || {};
          base.scores = old.scores || [];
          // old subjects had pct/stage; try to carry over stage+teacher where ids match
          if (Array.isArray(old.subjects)) {
            old.subjects.forEach(os => {
              const ns = base.subjects.find(s => s.id === os.id);
              if (ns && ns.type === 'rounds') {
                ns.teacher = os.teacher || ns.teacher;
                ns.stage = os.stage || 0;
              }
            });
          }
          return base;
        } catch (e) { /* fallthrough */ }
      }
      return defaultData();
    }
    const parsed = JSON.parse(raw);
    const base = defaultData();
    const merged = Object.assign(base, parsed);
    // make sure subjects have correct shape (in case of future schema additions)
    if (!Array.isArray(merged.subjects) || merged.subjects.length === 0) {
      merged.subjects = JSON.parse(JSON.stringify(DEFAULT_SUBJECTS));
    }
    if (!merged.routineTemplates) merged.routineTemplates = [];
    if (!merged.dailyGoalMinutes) merged.dailyGoalMinutes = 480;
    return merged;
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

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

function formatMinutes(min) {
  min = Math.round(min);
  if (min < 60) return min + '분';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

// 자정 지나면 고정 루틴 템플릿을 오늘 날짜에 새로 깔아준다 (이전 기록은 그대로 보존됨)
function ensureTodayRoutines() {
  const today = todayStr();
  if (data.lastGeneratedDate === today) return;
  if (!data.routinesByDate[today]) data.routinesByDate[today] = [];

  const existingTplIds = new Set(data.routinesByDate[today].map(r => r.tplId).filter(Boolean));
  data.routineTemplates.forEach(tpl => {
    if (!existingTplIds.has(tpl.id)) {
      data.routinesByDate[today].push({ id: uid(), name: tpl.name, minutes: tpl.minutes, done: false, tplId: tpl.id });
    }
  });
  data.lastGeneratedDate = today;
  saveData();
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
    if (tab.dataset.view === 'stats') renderStats();
    if (tab.dataset.view === 'settings') {
      document.getElementById('examDateInput').value = data.examDate;
      document.getElementById('dailyGoalInput').value = data.dailyGoalMinutes;
      renderTemplateList();
    }
  });
});

// ===================== D-DAY + STREAK + AVG PROGRESS =====================
function renderDday() {
  ensureTodayRoutines();
  const exam = new Date(data.examDate + 'T00:00:00');
  const now = new Date();
  now.setHours(0,0,0,0);
  const diffDays = Math.ceil((exam - now) / 86400000);

  const ddayEl = document.getElementById('ddayNum');
  if (diffDays > 0) ddayEl.innerHTML = `D-<span>${diffDays}</span>`;
  else if (diffDays === 0) ddayEl.innerHTML = `D-DAY`;
  else ddayEl.innerHTML = `D+<span>${Math.abs(diffDays)}</span>`;

  document.getElementById('examDateLabel').textContent =
    exam.getFullYear() + '.' + String(exam.getMonth()+1).padStart(2,'0') + '.' + String(exam.getDate()).padStart(2,'0') + ' 시행';

  const totalRunway = 365;
  const elapsedRatio = Math.min(1, Math.max(0, (totalRunway - diffDays) / totalRunway));
  document.getElementById('ddayBar').style.width = (elapsedRatio * 100) + '%';

  document.getElementById('streakVal').textContent = computeStreak() + '일';
  document.getElementById('avgProgressVal').textContent = computeAvgProgress() + '%';
}

function computeStreak() {
  let streak = 0;
  for (let offset = 0; offset > -3650; offset--) {
    const dateKey = todayStr(offset);
    const list = data.routinesByDate[dateKey];
    if (!list || list.length === 0) {
      // 오늘인데 아직 아무것도 안했으면 스트릭 끊긴 걸로 치지 않음(오늘은 진행중)
      if (offset === 0) continue;
      break;
    }
    const allDone = list.every(r => r.done);
    if (allDone) streak++;
    else if (offset === 0) continue; // 오늘은 미완료여도 패스, 어제부터 평가
    else break;
  }
  return streak;
}

function subjectProgressPct(s) {
  if (s.type === 'passage') {
    const total = s.sections.reduce((sum, sec) => sum + sec.passages.length, 0);
    const done = s.sections.reduce((sum, sec) => sum + sec.passages.filter(Boolean).length, 0);
    return total === 0 ? 0 : Math.round((done / total) * 100);
  } else {
    // rounds 기반: stage 비중 + round 보너스로 대략적 진도 추정 (회독 1회당 stage 내에서 비중 누적)
    const stageRatio = s.stages.length > 0 ? (s.stage / s.stages.length) * 100 : 0;
    const roundBonus = Math.min(20, (s.rounds || 0) * 4); // 회독수가 늘수록 가산, 최대 20%
    return Math.min(100, Math.round(stageRatio + roundBonus));
  }
}

function computeAvgProgress() {
  if (data.subjects.length === 0) return 0;
  const total = data.subjects.reduce((sum, s) => sum + subjectProgressPct(s), 0);
  return Math.round(total / data.subjects.length);
}

function saveExamDate() {
  const v = document.getElementById('examDateInput').value;
  if (!v) return;
  data.examDate = v;
  saveData();
  renderDday();
}

function saveDailyGoal() {
  const v = Number(document.getElementById('dailyGoalInput').value);
  if (!v || v <= 0) return;
  data.dailyGoalMinutes = v;
  saveData();
  renderRoutine();
}

// ===================== TIMER =====================
let timerInterval = null;
let timerElapsedSec = 0;
let timerRunning = false;

function timerTick() {
  timerElapsedSec++;
  updateTimerDisplay();
}

function updateTimerDisplay() {
  const h = Math.floor(timerElapsedSec / 3600);
  const m = Math.floor((timerElapsedSec % 3600) / 60);
  const s = timerElapsedSec % 60;
  document.getElementById('timerDisplay').textContent =
    String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
}

function timerToggle() {
  const btn = document.getElementById('timerStartBtn');
  const display = document.getElementById('timerDisplay');
  if (!timerRunning) {
    timerRunning = true;
    timerInterval = setInterval(timerTick, 1000);
    btn.textContent = '종료';
    btn.classList.remove('start');
    btn.classList.add('stop');
    display.classList.add('running');
  } else {
    timerRunning = false;
    clearInterval(timerInterval);
    btn.textContent = '시작';
    btn.classList.remove('stop');
    btn.classList.add('start');
    display.classList.remove('running');

    // 타이머 종료 시 -> 오늘 루틴에 기록으로 추가
    if (timerElapsedSec >= 10) {
      const label = document.getElementById('timerLabelInput').value.trim() || '타이머 공부';
      const minutes = Math.round(timerElapsedSec / 60);
      const dateKey = todayStr();
      if (!data.routinesByDate[dateKey]) data.routinesByDate[dateKey] = [];
      data.routinesByDate[dateKey].push({ id: uid(), name: label, minutes, done: true, tplId: null, fromTimer: true });
      saveData();
      if (routineDayOffset === 0) renderRoutine();
    }
  }
}

function timerReset() {
  timerRunning = false;
  clearInterval(timerInterval);
  timerElapsedSec = 0;
  updateTimerDisplay();
  const btn = document.getElementById('timerStartBtn');
  btn.textContent = '시작';
  btn.classList.remove('stop');
  btn.classList.add('start');
  document.getElementById('timerDisplay').classList.remove('running');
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
        ${r.tplId ? '<div class="routine-tpl-badge">고정</div>' : ''}
        <button class="routine-del" onclick="deleteRoutine('${dateKey}','${r.id}')">×</button>
      </div>
    `).join('');
  }

  const totalMin = list.filter(r => r.done).reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  document.getElementById('todayMinutes').textContent = formatMinutes(totalMin);
  document.getElementById('todayDoneCount').textContent = `${list.filter(r=>r.done).length}/${list.length}`;

  renderDday(); // streak/avg may depend on today routines
}

function addRoutine() {
  const nameInput = document.getElementById('routineNameInput');
  const minInput = document.getElementById('routineMinInput');
  const tplCheck = document.getElementById('routineTplCheck');
  const name = nameInput.value.trim();
  if (!name) return;
  const minutes = Number(minInput.value) || 0;
  const dateKey = todayStr(routineDayOffset);

  if (tplCheck.checked) {
    const tplId = uid();
    data.routineTemplates.push({ id: tplId, name, minutes });
    if (!data.routinesByDate[dateKey]) data.routinesByDate[dateKey] = [];
    data.routinesByDate[dateKey].push({ id: uid(), name, minutes, done: false, tplId });
  } else {
    if (!data.routinesByDate[dateKey]) data.routinesByDate[dateKey] = [];
    data.routinesByDate[dateKey].push({ id: uid(), name, minutes, done: false, tplId: null });
  }

  saveData();
  nameInput.value = '';
  minInput.value = '';
  tplCheck.checked = false;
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

// ===================== SETTINGS: TEMPLATE MGMT =====================
function renderTemplateList() {
  const el = document.getElementById('templateList');
  if (data.routineTemplates.length === 0) {
    el.innerHTML = `<div class="empty">등록된 고정 루틴이 없어.</div>`;
    return;
  }
  el.innerHTML = data.routineTemplates.map(t => `
    <div class="routine-item">
      <div class="routine-text">
        <div class="name">${escapeHtml(t.name)}</div>
        <div class="time">${t.minutes ? t.minutes + '분' : '시간 미지정'} · 매일 반복</div>
      </div>
      <button class="routine-del" onclick="deleteTemplate('${t.id}')">×</button>
    </div>
  `).join('');
}

function deleteTemplate(tplId) {
  if (!confirm('이 고정 루틴을 삭제할까? (오늘 이후로 자동 추가되지 않아. 기존 기록은 남아.)')) return;
  data.routineTemplates = data.routineTemplates.filter(t => t.id !== tplId);
  saveData();
  renderTemplateList();
}

// ===================== SUBJECTS VIEW =====================
let collapsedSubjects = {}; // id -> bool (collapsed)
let koreanActiveSection = {}; // subjectId -> sectionId

function renderSubjects() {
  const listEl = document.getElementById('subjectList');
  listEl.innerHTML = data.subjects.map(s => renderSubjectCard(s)).join('');
}

function renderSubjectCard(s) {
  const pct = subjectProgressPct(s);
  const collapsed = collapsedSubjects[s.id] ? 'collapsed' : '';

  let bodyHtml = '';
  if (s.type === 'passage') {
    if (!koreanActiveSection[s.id]) koreanActiveSection[s.id] = s.sections[0].id;
    const activeSecId = koreanActiveSection[s.id];
    const activeSec = s.sections.find(sec => sec.id === activeSecId);
    const doneCount = activeSec.passages.filter(Boolean).length;

    bodyHtml = `
      <div class="passage-tabs">
        ${s.sections.map(sec => `
          <div class="passage-tab ${sec.id === activeSecId ? 'active' : ''}" onclick="setKoreanSection('${s.id}','${sec.id}')">${escapeHtml(sec.name)} (${sec.passages.filter(Boolean).length}/100)</div>
        `).join('')}
      </div>
      <div class="passage-progress">${escapeHtml(activeSec.name)} · ${doneCount}/100 완료</div>
      <div class="passage-grid">
        ${activeSec.passages.map((done, i) => `
          <div class="passage-btn ${done ? 'done' : ''}" onclick="togglePassage('${s.id}','${activeSecId}',${i})">${String(i+1).padStart(3,'0')}</div>
        `).join('')}
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="round-row">
        <span style="font-size:12px; color:var(--ink-faint);">단계</span>
        ${s.stages.map((stg, i) => `
          <div class="stage-chip" style="font-size:11px; padding:5px 10px; border-radius:7px; background:${i === s.stage ? 'var(--ink)' : 'var(--bg-elevated)'}; border:1px solid var(--line); color:${i === s.stage ? 'var(--bg)' : 'var(--ink-faint)'}; cursor:pointer; font-weight:600;" onclick="setStage('${s.id}', ${i})">${escapeHtml(stg)}</div>
        `).join('')}
      </div>
      <div class="round-row">
        <span style="font-size:12px; color:var(--ink-faint);">회독</span>
        <button class="round-btn" onclick="changeRounds('${s.id}', -1)">−</button>
        <span class="round-count">${s.rounds || 0}회독</span>
        <button class="round-btn" onclick="changeRounds('${s.id}', 1)">+</button>
        <span class="round-note">완료한 회독 횟수를 기록해. 진도%에 일부 반영돼.</span>
      </div>
    `;
  }

  return `
    <div class="subject-card" style="border-left:3px solid ${s.color};">
      <div class="subject-head" onclick="toggleCollapse('${s.id}')">
        <div>
          <div class="subject-name">${escapeHtml(s.name)}</div>
          <div class="subject-meta">${escapeHtml(s.teacher)}</div>
        </div>
        <div class="subject-pct" style="color:${s.color}">${pct}%</div>
      </div>
      <div class="subject-track"><div class="subject-fill" style="width:${pct}%; background:${s.color}"></div></div>
      <div class="subject-body ${collapsed}">
        ${bodyHtml}
        <button class="subject-edit-toggle" onclick="toggleEdit('${s.id}')">강사명 수정</button>
        <div class="subject-edit-panel" id="edit-${s.id}">
          <div class="edit-grid">
            <input type="text" placeholder="강사명" id="teacher-${s.id}" value="${escapeHtml(s.teacher)}">
          </div>
          <button class="btn full" onclick="applyEdit('${s.id}')">적용</button>
        </div>
      </div>
    </div>
  `;
}

function toggleCollapse(id) {
  collapsedSubjects[id] = !collapsedSubjects[id];
  renderSubjects();
}

function setKoreanSection(subjectId, sectionId) {
  koreanActiveSection[subjectId] = sectionId;
  renderSubjects();
}

function togglePassage(subjectId, sectionId, idx) {
  const s = data.subjects.find(x => x.id === subjectId);
  if (!s) return;
  const sec = s.sections.find(x => x.id === sectionId);
  if (!sec) return;
  sec.passages[idx] = !sec.passages[idx];
  saveData();
  renderSubjects();
}

function setStage(id, stageIdx) {
  const s = data.subjects.find(x => x.id === id);
  if (!s) return;
  s.stage = stageIdx;
  saveData();
  renderSubjects();
}

function changeRounds(id, delta) {
  const s = data.subjects.find(x => x.id === id);
  if (!s) return;
  s.rounds = Math.max(0, (s.rounds || 0) + delta);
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
  const teacherVal = document.getElementById('teacher-' + id).value.trim();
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

  const modalSel = document.getElementById('scoreModalSubject');
  modalSel.innerHTML = data.subjects.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  let filtered = data.scores.slice();
  if (selectedScoreSubject !== 'all') filtered = filtered.filter(sc => sc.subjectId === selectedScoreSubject);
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
      plugins: { legend: { display: selectedScoreSubject === 'all', labels: { color: '#8C93A6', font: { size: 11 } } } },
      scales: {
        x: { type: 'time', time: { unit: 'month' }, ticks: { color: '#565D70', font: {size:10} }, grid: { color: '#1A2030' } },
        y: { ticks: { color: '#565D70', font: {size:10} }, grid: { color: '#1A2030' } },
      },
    },
  });
}

function renderScoreList(list) {
  const listEl = document.getElementById('scoreList');
  if (list.length === 0) { listEl.innerHTML = ''; return; }
  listEl.innerHTML = list.map(sc => {
    const subj = data.subjects.find(s => s.id === sc.subjectId);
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

  if (!date || isNaN(score)) { alert('날짜와 점수는 필수야'); return; }

  data.scores.push({ id: uid(), subjectId, type, date, score, grade, memo });
  saveData();

  document.getElementById('scoreModalScore').value = '';
  document.getElementById('scoreModalGrade').value = '';
  document.getElementById('scoreModalMemo').value = '';
  closeScoreModal();
  renderScores();
}

// ===================== STATS VIEW =====================
function renderStats() {
  // 이번 주 = 오늘 포함 최근 7일
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(todayStr(-i));

  const dayTotals = days.map(dateKey => {
    const list = data.routinesByDate[dateKey] || [];
    return list.filter(r => r.done).reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  });

  const weekTotal = dayTotals.reduce((a,b) => a+b, 0);
  const weekAvg = weekTotal / 7;

  document.getElementById('weekTotalMin').textContent = formatMinutes(weekTotal);
  document.getElementById('weekAvgMin').textContent = formatMinutes(weekAvg);

  const maxVal = Math.max(1, ...dayTotals);
  const dayLabels = ['일','월','화','수','목','금','토'];
  const barRow = document.getElementById('weeklyBarRow');
  barRow.innerHTML = days.map((dateKey, i) => {
    const d = new Date(dateKey + 'T00:00:00');
    const heightPct = Math.max(2, (dayTotals[i] / maxVal) * 100);
    return `
      <div class="weekly-bar-col">
        <div class="weekly-bar" style="height:${heightPct}%;"></div>
        <div class="weekly-bar-label">${dayLabels[d.getDay()]}</div>
      </div>
    `;
  }).join('');

  // 과목별 시간 분배: 루틴 이름에 과목명이 포함되어 있는지로 매칭 (느슨한 매칭)
  const subjectMinutes = {};
  data.subjects.forEach(s => subjectMinutes[s.id] = 0);
  let unmatched = 0;

  days.forEach(dateKey => {
    const list = data.routinesByDate[dateKey] || [];
    list.filter(r => r.done).forEach(r => {
      const matched = data.subjects.find(s => r.name.includes(s.name));
      if (matched) subjectMinutes[matched.id] += (Number(r.minutes) || 0);
      else unmatched += (Number(r.minutes) || 0);
    });
  });

  const totalMatched = Object.values(subjectMinutes).reduce((a,b)=>a+b,0) + unmatched;
  const distEl = document.getElementById('subjectDistList');

  if (totalMatched === 0) {
    distEl.innerHTML = `<div class="empty">이번 주 기록된 공부시간이 없어.</div>`;
  } else {
    let rows = data.subjects.map(s => {
      const min = subjectMinutes[s.id];
      const pct = totalMatched === 0 ? 0 : Math.round((min / totalMatched) * 100);
      return `
        <div class="subject-dist-item">
          <div class="subject-dist-dot" style="background:${s.color}"></div>
          <div class="subject-dist-name">${escapeHtml(s.name)}</div>
          <div class="subject-dist-track"><div class="subject-dist-fill" style="width:${pct}%; background:${s.color}"></div></div>
          <div class="subject-dist-val">${formatMinutes(min)}</div>
        </div>
      `;
    }).join('');

    if (unmatched > 0) {
      rows += `
        <div class="subject-dist-item">
          <div class="subject-dist-dot" style="background:var(--ink-faint)"></div>
          <div class="subject-dist-name">기타</div>
          <div class="subject-dist-track"><div class="subject-dist-fill" style="width:${Math.round((unmatched/totalMatched)*100)}%; background:var(--ink-faint)"></div></div>
          <div class="subject-dist-val">${formatMinutes(unmatched)}</div>
        </div>
      `;
    }
    distEl.innerHTML = rows;
  }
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
  ensureTodayRoutines();
  renderDday();
  renderRoutine();
  renderSubjects();
  renderScores();
  renderStats();
  updateTimerDisplay();
}

renderAll();

// 자정 넘어가는 순간 감지해서 자동으로 새 날짜 루틴 깔아주기
setInterval(() => {
  const today = todayStr();
  if (data.lastGeneratedDate !== today) {
    ensureTodayRoutines();
    if (routineDayOffset === 0) renderRoutine();
  }
}, 60000);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
