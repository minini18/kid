/* 듣고 대답하기 — 짧은 이야기를 듣고 질문의 답을 골라 누르는 앱
 * 문제는 levels/01.txt ~ 10.txt 에서 읽는다. (형식은 README.md 참고)
 */
const LEVEL_COUNT = 10;
const store = KidStorage('listentest');
const $app = document.getElementById('app');

let levels = []; // [{ no, title, stories: [{ text, qs: [{ q, a, wrong }] }] }]
let pool = {};   // 질문 종류별 정답 모음 (오답 보기 만들 때 사용)

/* ---------- 작은 도우미 ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const noDot = (s) => s.replace(/[.。]\s*$/, '');
const settings = () => ({ rate: 0.85, choices: 4, daily: 1, showText: false, shuffleQ: true, shuffleS: true, unlockAll: false, ...store.get('settings', {}) });

/* 하루에 새로 열 수 있는 레벨 수 (설정 daily: 0이면 제한 없음)
 * 레벨을 처음 끝낸 날을 기록해 두고, 오늘 끝낸 레벨이 daily개가 되면 다음 레벨은 내일 열린다.
 * 이미 연 레벨은 몇 번이든 다시 할 수 있다. */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const bonusToday = () => { const b = store.get('bonus', {}); return b.date === today() ? b.n : 0; };
const addBonus = () => store.set('bonus', { date: today(), n: bonusToday() + 1 });
/* 레벨 통과 = 모든 질문을 한 번에 맞힘. 통과해야 다음 레벨이 열린다. (cleared 표시가 없던 예전 기록은 만점이면 통과로 본다) */
const isCleared = (p) => !!p && (p.cleared !== undefined ? p.cleared : p.best >= p.total);
const newToday = (prog) => Object.values(prog).filter((p) => isCleared(p) && p.first === today()).length;
const saveSettings = (s) => store.set('settings', s);
const progress = () => store.get('progress', {}); // { "1": { stars, best, total } }

/* 읽어 주는 동안에는 화면을 눌러도 아무 일도 없게 잠근다 (끝나면 풀림) */
let sayToken = null;
function say(text) {
  const token = {};
  sayToken = token;
  document.body.classList.add('busy');
  return KidTTS.speak(text, { lang: 'ko-KR', rate: settings().rate }).then(() => {
    if (sayToken === token) document.body.classList.remove('busy');
  });
}

/* 효과음 (기기 안에서 바로 만든 소리) */
let audioCtx;
function beep(freqs, dur = 0.11) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    let t = audioCtx.currentTime;
    for (const f of freqs) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.6);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + dur * 1.6);
      t += dur;
    }
  } catch {}
}
const sfxGood = () => beep([784, 988, 1319]);
const sfxBad = () => beep([330, 247], 0.14);
const sfxClear = () => beep([523, 659, 784, 1047, 1319], 0.12);

/* ---------- 문제 파일 읽기 ---------- */
function parseLevel(no, text) {
  let title = '';
  const stories = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { cur = null; continue; }
    if (line.startsWith('#')) { title = line.replace(/^#+\s*/, ''); continue; }
    if (line.startsWith('?')) {
      if (!cur) continue;
      const [qa, ...wrong] = line.slice(1).split('|').map((s) => s.trim());
      const i = qa.indexOf('=');
      if (i < 0) continue;
      cur.qs.push({ q: qa.slice(0, i).trim(), a: noDot(qa.slice(i + 1).trim()), wrong: wrong.filter(Boolean).map(noDot) });
      continue;
    }
    if (!cur) { cur = { text: line, qs: [] }; stories.push(cur); }
    else cur.text += ' ' + line;
  }
  return { no, title: title || `레벨 ${no}`, stories: stories.filter((s) => s.qs.length) };
}

async function loadLevels() {
  const nums = Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1);
  const loaded = await Promise.all(nums.map(async (n) => {
    try {
      const r = await fetch(`levels/${String(n).padStart(2, '0')}.txt`, { cache: 'no-cache' });
      if (!r.ok) return null;
      return parseLevel(n, await r.text());
    } catch { return null; }
  }));
  levels = loaded.filter((l) => l && l.stories.length);
  buildPool();
}

/* ---------- 보기 만들기 ----------
 * 정답은 짧은 말로 적는다. 예) ? 수아는 어디에 갔나요? = 학교 | 병원 | 시장
 * "|" 뒤에 적은 오답을 먼저 쓰고, 모자라면 같은 종류의 질문(언제·어디에서·누구와…)의
 * 다른 정답에서 채운다. 이야기 안에 나오는 말은 헷갈리지 않게 빼고 고른다. */
const QWORDS = ['언제까지', '언제', '어디에서', '어디로', '어디에', '어디를', '어디', '누가', '누구와', '누구에게', '누구의', '누구를', '무엇으로', '무엇을', '무엇', '왜', '어떻게', '어떤'];
const qKey = (q) => QWORDS.find((w) => q.includes(w)) || '?';

function buildPool() {
  pool = {};
  for (const lv of levels) for (const st of lv.stories) for (const qu of st.qs) {
    for (const k of [qKey(qu.q), qKey(qu.q).slice(0, 2), '*']) {
      (pool[k] = pool[k] || new Set()).add(qu.a);
    }
  }
}

function makeChoices(story, qu) {
  const need = settings().choices - 1;
  const wrong = shuffle(qu.wrong.filter((a) => a !== qu.a)).slice(0, need);
  const ok = (a) => a !== qu.a && !wrong.includes(a) && !story.text.includes(a);
  const key = qKey(qu.q);
  for (const k of [key, key.slice(0, 2), '*']) {
    for (const a of shuffle([...(pool[k] || [])])) {
      if (wrong.length >= need) break;
      if (ok(a)) wrong.push(a);
    }
    if (wrong.length >= need) break;
  }
  return shuffle([qu.a, ...wrong]);
}

/* ---------- 화면: 레벨 목록 ---------- */
function starsHtml(n, max = 3) {
  return Array.from({ length: max }, (_, i) => `<span class="${i < n ? 'star-on' : 'star-off'}">★</span>`).join('');
}

/* 'open' 열림 · 'locked' 앞 레벨을 아직 안 함 · 'tomorrow' 앞 레벨은 했지만 오늘 몫을 다 함 */
function levelState(idx, prog) {
  const s = settings();
  if (idx === 0 || s.unlockAll || prog[levels[idx].no]) return 'open';
  const prev = prog[levels[idx - 1].no];
  if (!isCleared(prev)) return 'locked';
  if (prev.first !== today() || !s.daily) return 'open';
  return newToday(prog) < s.daily + bonusToday() ? 'open' : 'tomorrow';
}
const isOpen = (idx, prog) => levelState(idx, prog) === 'open';

function showHome() {
  KidTTS.stop();
  const prog = progress();
  let totalStars = 0;
  let nextMarked = false;
  let waitNo = 0;
  const tiles = levels.map((lv, i) => {
    const p = prog[lv.no];
    totalStars += p ? p.stars : 0;
    const state = levelState(i, prog);
    const open = state === 'open';
    if (state === 'tomorrow') waitNo = lv.no;
    let cls = 'lv';
    if (!open) cls += ' locked';
    else if (isCleared(p)) cls += ' done';
    else if (!nextMarked) { cls += ' next'; nextMarked = true; }
    return `<button class="${cls}" data-i="${i}" ${open ? '' : 'disabled'}>
      <div class="num">${open ? lv.no : state === 'tomorrow' ? '🌙' : '🔒'}</div>
      <div class="lbl">${state === 'tomorrow' ? '내일 열려요' : `레벨 ${lv.no}`}</div>
      <div class="stars">${starsHtml(p ? p.stars : 0)}</div>
    </button>`;
  }).join('');

  $app.innerHTML = `
    <div class="top"><span></span><button class="icon-btn" id="set">⚙️</button></div>
    <div class="hero">
      <div class="big">🎧</div>
      <h1>듣고 대답하기</h1>
      <p>이야기를 잘 듣고 질문에 답해요</p>
    </div>
    ${waitNo ? `<div class="rest-banner">🌙 레벨 ${waitNo}는 내일 열려요!</div>` : ''}
    <div class="levels">${tiles}</div>
    <p class="total">모은 별 <span class="star-on">★</span> ${totalStars} / ${levels.length * 3}</p>`;

  $app.querySelectorAll('.lv:not(.locked)').forEach((b) => b.onclick = () => startLevel(+b.dataset.i));
  $app.querySelector('#set').onclick = () => { if (parentCheck()) showSettings(); };
}

/* ---------- 레벨 진행 ----------
 * 레벨 → 이야기 고르기(1~5) → 듣기 → 질문 → 다시 보기 → 이야기 고르기 …
 * 이야기마다 결과를 기기에 저장해서 여러 번에 나눠 해도 된다. 5개를 다 하면 레벨 결과. */
let run = null; // { lvIdx, si, qi, firstTry, total, tries, missed:Set }

const storyRecs = (lvNo) => (store.get('stories', {})[lvNo] || {});
function saveStoryRec(lvNo, si, rec) {
  const all = store.get('stories', {});
  all[lvNo] = { ...(all[lvNo] || {}), [si]: rec };
  store.set('stories', all);
}
function clearStoryRecs(lvNo) {
  const all = store.get('stories', {});
  delete all[lvNo];
  store.set('stories', all);
  const orders = store.get('storyOrder', {});
  delete orders[lvNo]; // 처음부터 다시 하면 이야기 순서도 새로 섞는다
  store.set('storyOrder', orders);
  const saved = store.get('resultSaved', {});
  delete saved[lvNo];
  store.set('resultSaved', saved);
}
/* 처음부터 다시: 이야기 기록을 지우고 그 레벨의 별도 0으로 (다음 레벨이 열린 것은 그대로) */
function resetLevel(lvNo) {
  clearStoryRecs(lvNo);
  const prog = progress();
  if (prog[lvNo]) { prog[lvNo].stars = 0; store.set('progress', prog); }
}
/* 레벨 안의 이야기 순서: 버튼 "이야기 N"이 몇 번째 이야기를 틀지.
 * 섞기를 켜면 레벨마다 한 번 섞어 저장해 두고, 처음부터 다시 할 때 새로 섞는다. */
function storyOrder(lvIdx) {
  const lv = levels[lvIdx];
  const plain = lv.stories.map((_, i) => i);
  if (!settings().shuffleS) return plain;
  const orders = store.get('storyOrder', {});
  const o = orders[lv.no];
  const valid = Array.isArray(o) && o.length === plain.length && plain.every((i) => o.includes(i));
  if (valid) return o;
  orders[lv.no] = shuffle(plain);
  store.set('storyOrder', orders);
  return orders[lv.no];
}
const allStoriesDone = (lvIdx) => levels[lvIdx].stories.every((_, si) => storyRecs(levels[lvIdx].no)[si]);

function startLevel(i) {
  showStoryPicker(i);
}

/* 이야기 고르기: 내용은 보이지 않고 번호 버튼만 */
function showStoryPicker(lvIdx) {
  KidTTS.stop();
  listenToken = null;
  run = { lvIdx };
  const lv = levels[lvIdx];
  const recs = storyRecs(lv.no);
  const done = lv.stories.filter((_, si) => recs[si]).length;
  let nextMarked = false;
  const btns = storyOrder(lvIdx).map((si, pos) => {
    const r = recs[si];
    let cls = 'story-btn';
    if (r) cls += ' done';
    if (!r && !nextMarked) { cls += ' next'; nextMarked = true; }
    return `<button class="${cls}" data-si="${si}" data-pos="${pos}" ${r ? 'disabled' : ''}>
      <div class="ic">${r ? '✅' : '🎧'}</div>
      <div class="num">이야기 ${pos + 1}</div>
      <div class="sc">${r ? `${r.first} / ${r.total}` : '&nbsp;'}</div>
    </button>`;
  }).join('');
  const all = done === lv.stories.length;

  $app.innerHTML = `
    <div class="top"><span class="title">레벨 ${lv.no}</span><button class="icon-btn" id="back">✕</button></div>
    <div class="hero small">
      <h1>${all ? '레벨을 다 했어요' : '이야기를 골라요'}</h1>
      <p>${all ? '다 했어요! 🎉' : `${lv.stories.length}개 중 ${done}개 했어요`}</p>
    </div>
    <div class="stories">${btns}</div>
    <div class="center picker-foot">
      ${all ? '<button class="btn green" id="result">결과 보기 🏆</button>' : ''}
      ${done ? '<button class="btn ghost" id="reset">🔁 처음부터 다시</button>' : ''}
    </div>`;

  $app.querySelectorAll('.story-btn:not(.done)').forEach((b) => b.onclick = () => startStory(+b.dataset.si, +b.dataset.pos));
  $app.querySelector('#back').onclick = showHome;
  if (all) $app.querySelector('#result').onclick = () => showResult(lvIdx);
  if (done) $app.querySelector('#reset').onclick = () => {
    if (confirm(`레벨 ${lv.no}의 이야기 기록을 지우고 처음부터 할까요?`)) { resetLevel(lv.no); showStoryPicker(lvIdx); }
  };
}

function startStory(si, pos = si) {
  const st = levels[run.lvIdx].stories[si];
  const order = st.qs.map((_, i) => i);
  run = { lvIdx: run.lvIdx, si, pos, qi: 0, touched: false, saved: false, doneQ: new Set(), order: settings().shuffleQ ? shuffle(order) : order, firstTry: 0, total: st.qs.length, tries: 0, missed: new Set() };
  showListen();
}

const curLevel = () => levels[run.lvIdx];
const curStory = () => curLevel().stories[run.si];

function topBar() {
  const lv = curLevel();
  const pct = Math.round((run.qi / run.total) * 100);
  return `
    <div class="top">
      <span class="title">레벨 ${lv.no} · 이야기 ${run.pos + 1}</span>
      <button class="icon-btn" id="quit">✕</button>
    </div>
    <div class="bar"><i style="width:${pct}%"></i></div>`;
}

function bindQuit() {
  $app.querySelector('#quit').onclick = () => {
    const msg = run.touched ? '지금 그만하면 남은 질문은 틀린 것으로 기록돼요. 그만할까요?' : '이야기 고르기로 돌아갈까요?';
    if (confirm(msg)) { commitPartial(); showStoryPicker(run.lvIdx); }
  };
}

/* 답을 하나라도 누른 뒤 나가면(✕, 앱 닫기) 그때까지의 결과로 저장한다.
 * 다시 들어와서 처음부터 고쳐 푸는 것을 막기 위해서. 안 푼 질문은 틀린 것으로 센다. */
function commitPartial() {
  if (!run || run.si == null || !run.touched || run.saved) return;
  curStory().qs.forEach((_, i) => { if (!run.doneQ.has(i)) run.missed.add(i); });
  saveStoryRec(curLevel().no, run.si, { first: run.firstTry, total: run.total, missed: [...run.missed] });
  run.saved = true;
}
window.addEventListener('pagehide', commitPartial);

/* 1단계: 이야기 듣기 — 다 읽어 주면 자동으로 질문으로 넘어간다 */
function showListen() {
  const st = curStory();
  const s = settings();
  $app.innerHTML = `
    ${topBar()}
    <div class="listen">
      <div class="guide">이야기를 잘 들어 보세요 👂</div>
      <button class="play" id="play">🔊</button>
      <div class="sub" id="sub">이야기가 끝나면 질문이 나와요</div>
      ${s.showText ? `<div class="story-text">${esc(st.text)}</div>` : ''}
    </div>`;
  bindQuit();

  const play = $app.querySelector('#play');
  const token = {};
  listenToken = token;
  const doPlay = async () => {
    play.classList.add('speaking');
    await say(st.text);
    if (listenToken !== token) return; // 그사이 다른 화면으로 갔으면 멈춤
    play.classList.remove('speaking');
    $app.querySelector('#sub').textContent = '이제 질문이에요!';
    setTimeout(() => { if (listenToken === token) { listenToken = null; run.qi = 0; showQuestion(); } }, 700);
  };
  play.onclick = doPlay; // 소리가 안 나왔으면 눌러서 다시 듣기
  doPlay(); // 이야기 버튼을 누른 직후라 바로 읽어 줄 수 있다
}
let listenToken = null;

/* 2단계: 질문 */
function showQuestion() {
  const st = curStory();
  const qn = run.order[run.qi]; // 섞인 순서에서 지금 질문의 원래 번호
  const qu = st.qs[qn];
  const choices = makeChoices(st, qu);
  run.tries = 0;

  $app.innerHTML = `
    ${topBar()}
    <div class="qcard">
      <button class="say" id="say">🔈</button>
      <div>
        <div class="qn">질문 ${run.qi + 1} / ${st.qs.length}</div>
        <div class="q">${esc(qu.q)}</div>
      </div>
    </div>
    <div class="choices" id="choices">
      ${choices.map((c, i) => `<button class="choice" data-a="${esc(c)}"><span class="mark">${'①②③④⑤'[i]}</span><span>${esc(c)}</span></button>`).join('')}
    </div>
    <div class="feedback" id="fb"></div>
    <button class="btn ghost relisten" id="relisten">🔊 이야기 다시 듣기</button>`;
  bindQuit();

  const fb = $app.querySelector('#fb');
  const box = $app.querySelector('#choices');
  $app.querySelector('#say').onclick = () => say(qu.q);
  $app.querySelector('#relisten').onclick = () => say(st.text);

  box.querySelectorAll('.choice').forEach((btn) => {
    btn.onclick = () => {
      KidTTS.stop();
      run.tries++;
      run.touched = true;
      if (btn.dataset.a === qu.a) {
        btn.classList.add('right');
        btn.querySelector('.mark').textContent = '✓';
        box.classList.add('locked');
        sfxGood();
        if (run.tries === 1) run.firstTry++;
        run.doneQ.add(qn);
        fb.className = 'feedback good';
        fb.textContent = run.tries === 1 ? pick(['딩동댕! 🎉', '맞았어요! 👏', '정답! ⭐', '잘했어요! 💯']) : '맞았어요! 👍';
        setTimeout(nextQuestion, 1100);
      } else {
        btn.classList.add('wrong');
        btn.querySelector('.mark').textContent = '✗';
        sfxBad();
        run.missed.add(qn);
        if (run.tries >= 2) {
          // 두 번 틀리면 정답을 보여 주고 넘어간다
          box.classList.add('locked');
          run.doneQ.add(qn);
          const right = [...box.children].find((b) => b.dataset.a === qu.a);
          right.classList.add('right');
          right.querySelector('.mark').textContent = '✓';
          fb.className = 'feedback bad';
          fb.innerHTML = `정답은 "${esc(qu.a)}"예요<br><button class="btn orange" id="next" style="margin-top:12px">다음 ▶</button>`;
          $app.querySelector('#next').onclick = nextQuestion;
          say(`정답은 ${qu.a}`);
        } else {
          fb.className = 'feedback bad';
          fb.textContent = '다시 한번 생각해 볼까요? 🤔';
        }
      }
    };
  });

  say(qu.q);
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function nextQuestion() {
  run.qi++;
  if (run.qi < curStory().qs.length) showQuestion();
  else showReview();
}

/* 3단계: 이야기 정리 (글로 다시 보기) — 여기서 이 이야기 결과를 저장한다 */
function showReview() {
  const st = curStory();
  const lv = curLevel();
  if (!run.saved) saveStoryRec(lv.no, run.si, { first: run.firstTry, total: run.total, missed: [...run.missed] });
  run.saved = true;
  const all = allStoriesDone(run.lvIdx);
  $app.innerHTML = `
    ${topBar()}
    <div class="review">
      <h2>📖 이야기 다시 보기</h2>
      <div class="story-text">${esc(st.text)}</div>
      <ul>
        ${st.qs.map((qu, i) => `<li class="${run.missed.has(i) ? 'miss' : ''}">${esc(qu.q)}<br>→ <b>${esc(qu.a)}</b></li>`).join('')}
      </ul>
      <div class="center">
        <button class="btn ghost" id="again">🔊 다시 듣기</button>
        <button class="btn orange" id="next">${all ? '결과 보기 🏆' : '다른 이야기 고르기 ▶'}</button>
      </div>
    </div>`;
  $app.querySelector('#quit').onclick = () => showStoryPicker(run.lvIdx); // 이미 저장됐으니 바로 돌아간다
  $app.querySelector('#again').onclick = () => say(st.text);
  $app.querySelector('#next').onclick = () => {
    KidTTS.stop();
    if (all) showResult(run.lvIdx);
    else showStoryPicker(run.lvIdx);
  };
}

/* 4단계: 레벨 결과 (이야기 5개를 다 했을 때) */
function showResult(lvIdx) {
  const lv = levels[lvIdx];
  const savedMap = store.get('resultSaved', {});
  const fresh = !savedMap[lv.no];
  const recs = Object.values(storyRecs(lv.no));
  const first = recs.reduce((n, r) => n + r.first, 0);
  const total = recs.reduce((n, r) => n + r.total, 0);
  const ratio = first / total;
  const perfect = first === total;
  const stars = perfect ? 3 : ratio >= 0.8 ? 2 : 1; // 별 3개는 모두 맞혔을 때만

  if (fresh) {
    const prog = progress();
    const old = prog[lv.no];
    const wasCleared = isCleared(old);
    prog[lv.no] = {
      stars,
      best: Math.max(first, old ? old.best || 0 : 0),
      total,
      cleared: wasCleared || perfect,
      first: wasCleared ? old.first : perfect ? today() : undefined, // 처음 통과한 날 (하루 제한에 씀)
    };
    savedMap[lv.no] = true;
    store.set('resultSaved', savedMap);
    store.set('progress', prog);
    const hist = store.get('history', []);
    hist.unshift({ date: new Date().toISOString(), level: lv.no, score: first, total, stars });
    store.set('history', hist.slice(0, 200));
  }

  const nextState = lvIdx < levels.length - 1 ? levelState(lvIdx + 1, progress()) : 'none';
  const hasNext = nextState === 'open';
  const isLast = lvIdx === levels.length - 1;
  const msg = perfect
    ? (isLast ? '모든 레벨을 통과했어요! 정말 대단해요! 🏆' : '모두 맞았어요! 귀가 정말 좋아요! 👂✨')
    : `${total - first}문제를 놓쳤어요. <b>모두 맞혀야</b> 다음 레벨이 열려요! 다시 도전해요 💪`;
  $app.innerHTML = `
    <div class="result">
      <div class="stars-big">${starsHtml(stars)}</div>
      <div class="score">${perfect ? `레벨 ${lv.no} 통과! 🎉` : `레벨 ${lv.no} 끝!`}</div>
      <div>한 번에 맞힌 문제 <b>${first}</b> / ${total}</div>
      <p class="msg">${msg}</p>
      <div class="btns">
        ${hasNext ? `<button class="btn green" id="nextLv">다음 레벨 ▶</button>` : ''}
        ${nextState === 'tomorrow' ? `<div class="rest-banner">🌙 레벨 ${lv.no + 1}는 내일 열려요!</div>` : ''}
        <button class="btn ${perfect ? 'orange' : 'green'}" id="retry">🔁 이 레벨 다시 하기</button>
        <button class="btn ghost" id="home">레벨 목록</button>
      </div>
    </div>`;
  if (fresh) { if (perfect) sfxClear(); say(perfect ? '모두 맞았어요! 통과!' : '아깝다! 다시 도전해 봐요!'); }
  if (hasNext) $app.querySelector('#nextLv').onclick = () => startLevel(lvIdx + 1);
  $app.querySelector('#retry').onclick = () => { resetLevel(lv.no); showStoryPicker(lvIdx); };
  $app.querySelector('#home').onclick = showHome;
}

/* ---------- 설정 (부모님용) ---------- */
/* 아이가 혼자 설정을 바꾸지 못하게 비밀번호로 확인 (바꾸려면 아래 숫자를 고치세요) */
const PARENT_PASS = '3625';
function parentCheck() {
  const ans = prompt('부모님 비밀번호를 넣어 주세요');
  if (ans === null) return false;
  if (ans.trim() === PARENT_PASS) return true;
  alert('비밀번호가 틀렸어요.');
  return false;
}

function showSettings() {
  const s = settings();
  const seg = (name, opts) => `<div class="seg" data-name="${name}">${opts.map(([v, label]) => `<button data-v="${v}" class="${String(s[name]) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
  $app.innerHTML = `
    <div class="top"><span class="title">⚙️ 설정 (부모님용)</span><button class="icon-btn" id="back">✕</button></div>
    <div class="settings">
      <div class="row"><div>말 빠르기</div>${seg('rate', [[0.7, '느리게'], [0.85, '보통'], [1, '빠르게']])}</div>
      <div class="row"><div>하루에 새로 열 레벨<small>오늘 끝낸 새 레벨 ${newToday(progress())}개</small></div>${seg('daily', [[1, '1개'], [2, '2개'], [0, '제한 없음']])}</div>
      <div class="row"><div>오늘 한 레벨 더<small>다음 레벨을 오늘 바로 열어요</small></div><button class="btn ghost" id="again">🔓 열기</button></div>
      <div class="row"><div>보기 개수<small>질문마다 고를 답의 개수</small></div>${seg('choices', [[3, '3개'], [4, '4개'], [5, '5개']])}</div>
      <div class="row"><div>이야기 순서 섞기<small>레벨 안 이야기 1~5의 순서를 섞어요</small></div>${seg('shuffleS', [[false, '끄기'], [true, '켜기']])}</div>
      <div class="row"><div>질문 순서 섞기<small>이야기마다 질문이 나오는 순서를 바꿔요</small></div>${seg('shuffleQ', [[false, '끄기'], [true, '켜기']])}</div>
      <div class="row"><div>이야기 글자 보기<small>듣기 화면에 이야기를 글로도 보여줘요</small></div>${seg('showText', [[false, '끄기'], [true, '켜기']])}</div>
      <div class="row"><div>모든 레벨 열기<small>앞 레벨을 안 해도 고를 수 있어요</small></div>${seg('unlockAll', [[false, '끄기'], [true, '켜기']])}</div>
      <div class="row"><div>소리 확인</div><button class="btn ghost" id="test">🔊 들어 보기</button></div>
      <div class="row"><div>기록 지우기<small>별과 레벨 기록이 모두 지워져요</small></div><button class="btn ghost" id="reset">🗑️ 지우기</button></div>
    </div>`;
  $app.querySelectorAll('.seg').forEach((g) => {
    g.querySelectorAll('button').forEach((b) => b.onclick = () => {
      const v = b.dataset.v;
      const cur = settings();
      cur[g.dataset.name] = v === 'true' ? true : v === 'false' ? false : Number(v);
      saveSettings(cur);
      showSettings();
    });
  });
  $app.querySelector('#again').onclick = () => { addBonus(); alert('다음 레벨을 열었어요.'); showSettings(); };
  $app.querySelector('#test').onclick = () => say('민수는 토요일마다 할머니 댁에 갑니다.');
  $app.querySelector('#reset').onclick = () => {
    if (confirm('별과 레벨 기록을 모두 지울까요?')) { store.remove('progress'); store.remove('history'); store.remove('stories'); showHome(); }
  };
  $app.querySelector('#back').onclick = showHome;
}

/* ---------- 시작 ---------- */
(async function init() {
  if (location.protocol === 'file:') {
    $app.innerHTML = '<p class="loading">파일을 직접 열면 문제를 못 읽어요.<br>GitHub Pages 주소로 열어 주세요.</p>';
    return;
  }
  await loadLevels();
  if (!levels.length) {
    $app.innerHTML = '<p class="loading">문제 파일을 불러오지 못했어요 😢</p>';
    return;
  }
  showHome();
})();
