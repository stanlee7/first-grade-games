// 공통 도구, 소리, 기록, 놀이 진행기.
// 기록(이름, 별, 레벨, 스티커, 소리 설정)은 이 기기의 브라우저 안에만 저장되고 어디로도 보내지 않습니다.
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// 정답 n 근처에서 서로 다른 오답 k개
function near(n, min, max, k = 3) {
  const out = new Set();
  let spread = 2, tries = 0;
  while (out.size < k && tries < 300) {
    const c = n + rand(-spread, spread);
    if (c !== n && c >= min && c <= max) out.add(c);
    if (++tries % 15 === 0) spread++;
  }
  return [...out];
}

/* ---------- 기록 ---------- */
const STORE = 'fg-progress';
function prog() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { p = {}; }
  p.modes = p.modes || {};
  p.stars = p.stars || 0;
  p.stickers = p.stickers || [];
  p.name = p.name || '';
  return p;
}
function saveProg(p) { localStorage.setItem(STORE, JSON.stringify(p)); }

const STICKERS = ['🐶', '🐱', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧',
  '🐤', '🦄', '🐝', '🦋', '🐢', '🐙', '🐬', '🐳', '🦖', '🦕', '🦔', '🦉', '🦩', '🐞', '🌈'];
const TITLES = [[0, '🌱 새싹'], [10, '🐣 꼬마 탐험가'], [30, '✏️ 똑똑이'], [60, '🎓 꼬마 박사'],
  [100, '👑 놀이터 대장'], [160, '🚀 천재 박사']];
function titleOf(stars) {
  let t = TITLES[0][1];
  for (const [n, s] of TITLES) if (stars >= n) t = s;
  return t;
}
function nextTitle(stars) { return TITLES.find(([n]) => n > stars) || null; }

/* ---------- 소리 ---------- */
let soundOn = localStorage.getItem('fg-sound') !== 'off';
let musicOn = localStorage.getItem('fg-music') !== 'off';
let koVoice = null;
function loadVoice() {
  if (!('speechSynthesis' in window)) return;
  koVoice = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('ko')) || null;
}
if ('speechSynthesis' in window) {
  loadVoice();
  speechSynthesis.onvoiceschanged = loadVoice;
}
function speak(text) {
  if (!soundOn || !('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ko-KR';
  u.rate = 0.9;
  u.pitch = 1.15;
  if (koVoice) u.voice = koVoice;
  speechSynthesis.speak(u);
}

let ac = null;
function audio() {
  if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function note(f, t, dur, type = 'sine', vol = 0.2) {
  const a = audio();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}
function tone(freqs, dur = 0.12, vol = 0.22, type = 'sine') {
  if (!soundOn) return;
  try {
    const t0 = audio().currentTime;
    freqs.forEach((f, i) => note(f, t0 + i * dur, dur * 1.3, type, vol));
  } catch (e) { /* 소리가 안 나도 놀이는 계속 */ }
}
const sfx = {
  tap: () => tone([700], 0.05, 0.08, 'triangle'),
  ok: () => tone([784, 988, 1319], 0.09, 0.22, 'triangle'),
  no: () => tone([330, 247], 0.16, 0.16, 'sine'),
  combo: () => tone([784, 988, 1175, 1568, 1976], 0.07, 0.2, 'triangle'),
  win: () => tone([523, 659, 784, 1047, 1319], 0.13, 0.22, 'triangle'),
  levelup: () => tone([523, 523, 523, 659, 784, 659, 784, 1047], 0.11, 0.24, 'square'),
  sticker: () => tone([1047, 1319, 1568, 2093], 0.08, 0.18, 'sine'),
};

// 배경 음악: 밝은 5음계 반복(웹 오디오로 바로 만듦, 음원 파일 없음)
const MEL = [523, 659, 784, 659, 880, 784, 659, 0, 587, 659, 523, 0, 392, 440, 523, 0,
  523, 659, 784, 880, 1047, 880, 784, 0, 659, 587, 523, 587, 659, 0, 523, 0];
const BASS = [131, 131, 175, 196, 131, 220, 175, 196];
let musicTimer = null, musicStep = 0, musicNext = 0;
function startMusic() {
  if (!musicOn || musicTimer) return;
  try {
    const a = audio();
    musicNext = a.currentTime + 0.1;
    const step = 0.24;
    musicTimer = setInterval(() => {
      if (musicNext < a.currentTime) musicNext = a.currentTime + 0.05;
      while (musicNext < a.currentTime + 0.5) {
        const i = musicStep % MEL.length;
        if (MEL[i]) note(MEL[i], musicNext, step * 0.9, 'triangle', 0.035);
        if (i % 4 === 0) note(BASS[(i / 4) % BASS.length], musicNext, step * 3.5, 'sine', 0.05);
        musicNext += step;
        musicStep++;
      }
    }, 100);
  } catch (e) { /* 무시 */ }
}
function stopMusic() {
  clearInterval(musicTimer);
  musicTimer = null;
}

// 머리글의 소리, 음악 단추와 누를 때 나는 소리
function initControls() {
  const soundBtn = document.getElementById('sound');
  const musicBtn = document.getElementById('music');
  const paint = () => {
    if (soundBtn) soundBtn.textContent = soundOn ? '🔊' : '🔇';
    if (musicBtn) musicBtn.textContent = musicOn ? '🎵' : '🎵✕';
    if (soundBtn) soundBtn.title = soundOn ? '목소리와 효과음 끄기' : '목소리와 효과음 켜기';
    if (musicBtn) musicBtn.title = musicOn ? '배경 음악 끄기' : '배경 음악 켜기';
  };
  paint();
  if (soundBtn) soundBtn.onclick = () => {
    soundOn = !soundOn;
    localStorage.setItem('fg-sound', soundOn ? 'on' : 'off');
    if (!soundOn && 'speechSynthesis' in window) speechSynthesis.cancel();
    paint();
  };
  if (musicBtn) musicBtn.onclick = () => {
    musicOn = !musicOn;
    localStorage.setItem('fg-music', musicOn ? 'on' : 'off');
    musicOn ? startMusic() : stopMusic();
    paint();
  };
  // 브라우저는 처음 한 번 눌러야 소리를 낼 수 있어요
  document.addEventListener('pointerdown', e => {
    startMusic();
    if (e.target.closest('button, a')) sfx.tap();
  });
}

function burst(emojis, n = 40) {
  const box = document.createElement('div');
  box.className = 'burst';
  for (let i = 0; i < n; i++) {
    const e = document.createElement('i');
    e.textContent = pick(emojis);
    e.style.left = rand(0, 96) + 'vw';
    e.style.animationDuration = (1.6 + Math.random() * 1.8) + 's';
    e.style.animationDelay = (Math.random() * 0.7) + 's';
    box.appendChild(e);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4500);
}

/* ---------- 상장 ---------- */
function wrapText(ctx, text, maxW) {
  // 띄어쓰기 단위로 줄을 바꿔 낱말이 잘리지 않게 합니다
  const lines = [];
  let line = '';
  for (const w of text.split(' ')) {
    const tryLine = line ? line + ' ' + w : w;
    if (ctx.measureText(tryLine).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = tryLine;
  }
  if (line) lines.push(line);
  return lines;
}
async function drawCertificate({ name, body }) {
  try { await document.fonts.load('60px Jua'); } catch (e) { /* 기본 글꼴 */ }
  const W = 1200, H = 850;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const font = s => `${s}px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  x.fillStyle = '#fffaf0'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#d4a017'; x.lineWidth = 18; x.strokeRect(30, 30, W - 60, H - 60);
  x.strokeStyle = '#e9c46a'; x.lineWidth = 4; x.strokeRect(62, 62, W - 124, H - 124);
  x.font = font(46); x.textAlign = 'center';
  ['🌟', '🌈', '⭐', '🎈'].forEach((e, i) => {
    x.fillText(e, i % 2 ? W - 120 : 120, i < 2 ? 140 : H - 95);
  });
  x.fillStyle = '#3b2f2a';
  x.font = font(110); x.fillText('상  장', W / 2, 200);
  x.font = font(40); x.fillStyle = '#c0392b'; x.fillText('🏅 참 잘했어요 상 🏅', W / 2, 270);
  x.fillStyle = '#3b2f2a';
  x.font = font(52); x.fillText(`${name || '우리 친구'} 어린이`, W / 2, 370);
  x.font = font(38);
  wrapText(x, body, 860).forEach((l, i) => x.fillText(l, W / 2, 450 + i * 58));
  const d = new Date();
  x.font = font(34); x.fillText(`${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`, W / 2, 670);
  x.font = font(44); x.fillText('1학년 놀이터', W / 2, 740);
  // 도장
  x.save();
  x.translate(W / 2 + 200, 725);
  x.rotate(-0.2);
  x.strokeStyle = '#d63031'; x.lineWidth = 6;
  x.beginPath(); x.arc(0, 0, 52, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#d63031'; x.font = font(26);
  x.fillText('참', 0, -8); x.fillText('잘했어요', 0, 26);
  x.restore();
  return c.toDataURL('image/png');
}
function askName(done) {
  const p = prog();
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="sheet">
      <h2>상장에 쓸 이름을 알려 주세요</h2>
      <input id="nm" maxlength="8" placeholder="이름" value="${esc(p.name)}">
      <div class="row"><button class="btn" id="ok">확인</button><button class="btn alt" id="skip">이름 없이</button></div>
      <p class="small">이름은 이 기기 안에만 저장돼요</p>
    </div>`;
  document.body.appendChild(ov);
  const inp = ov.querySelector('#nm');
  inp.focus();
  const fin = name => {
    const q = prog();
    q.name = name;
    saveProg(q);
    ov.remove();
    done(name);
  };
  ov.querySelector('#ok').onclick = () => fin(inp.value.trim());
  ov.querySelector('#skip').onclick = () => fin('');
  inp.onkeydown = e => { if (e.key === 'Enter') fin(inp.value.trim()); };
}
function showCertificate(body) {
  const go = async name => {
    const url = await drawCertificate({ name, body });
    const ov = document.createElement('div');
    ov.className = 'overlay cert';
    ov.innerHTML = `<div class="sheet wide">
        <img src="${url}" alt="상장">
        <div class="row no-print">
          <a class="btn" download="상장_1학년놀이터.png" href="${url}">📥 그림으로 저장</a>
          <button class="btn alt" id="pr">🖨️ 인쇄</button>
          <button class="btn alt" id="cl">닫기</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    sfx.levelup();
    speak(`${name ? name + ', ' : ''}상장을 받았어요! 축하해요!`);
    burst(['🏅', '🎉', '⭐', '🌟'], 50);
    ov.querySelector('#pr').onclick = () => window.print();
    ov.querySelector('#cl').onclick = () => ov.remove();
  };
  const p = prog();
  if (p.name) go(p.name); else askName(go);
}

/* ---------- 놀이 진행기 ---------- */
const PRAISE = ['잘했어요!', '정답이에요!', '최고예요!', '멋져요!', '훌륭해요!', '대단해요!'];
const RETRY = ['다시 해 볼까요?', '한 번 더!', '괜찮아요, 다시!'];

/*
  setupGame({ page, pageName, modes, total })
  modes: [{ id, name, emo, levels: ['레벨1 설명', ...], make(lv) }]
  make(lv)는 { html, say, choices: [{ label, value }], answer, layout, onRight } 를 돌려줍니다.
*/
function setupGame({ page, pageName, modes, total = 10, cheerEmojis = ['⭐', '🎉', '🌟'] }) {
  initControls();
  const main = document.querySelector('main');
  let mode, lv, idx, results, q, locked, firstTry, streak;
  const key = m => `${page}.${m.id}`;
  const unlockedOf = m => Math.min(prog().modes[key(m)]?.level || 1, m.levels.length);

  function showModes() {
    const p = prog();
    main.innerHTML = `<h2 class="pick-title">어떤 놀이를 할까요?</h2><div class="modes">${
      modes.map(m => {
        const u = unlockedOf(m), max = m.levels.length;
        const crown = p.modes[key(m)]?.master ? ' 👑' : '';
        return `<button class="mode" data-id="${m.id}"><span class="emo">${m.emo}</span>${m.name}
          <span class="lv">레벨 ${u} / ${max}${crown}</span></button>`;
      }).join('')
    }</div>`;
    main.querySelectorAll('.mode').forEach(b => {
      b.onclick = () => pickLevel(modes.find(m => m.id === b.dataset.id));
    });
  }

  function pickLevel(m) {
    const u = unlockedOf(m);
    if (u === 1) return start(m, 1);
    main.innerHTML = `<h2 class="pick-title">${m.emo} ${m.name}: 레벨을 골라요</h2>
      <div class="levels">${m.levels.map((d, i) => {
        const n = i + 1, open = n <= u;
        return `<button class="level ${n === u ? 'cur' : ''}" data-lv="${n}" ${open ? '' : 'disabled'}>
          <b>${open ? '' : '🔒 '}레벨 ${n}</b><small>${d}</small></button>`;
      }).join('')}</div>
      <div class="row" style="margin-top:16px"><button class="btn alt" id="back">◀ 놀이 고르기</button></div>`;
    main.querySelectorAll('.level').forEach(b => {
      b.onclick = () => start(m, +b.dataset.lv);
    });
    document.getElementById('back').onclick = showModes;
  }

  function start(m, level) {
    mode = m;
    lv = level;
    idx = 0;
    results = [];
    streak = 0;
    next();
  }

  function next() {
    if (idx >= total) return finish();
    q = mode.make(lv);
    locked = false;
    firstTry = true;
    window.__fgAnswer = q.choices.findIndex(c => c.value === q.answer); // 자동 점검용
    const dots = Array.from({ length: total }, (_, i) =>
      `<span class="${i < idx ? (results[i] ? 'done' : 'miss') : ''}${i === idx ? ' now' : ''}"></span>`).join('');
    main.innerHTML = `
      <div class="topline"><span class="badge">${mode.emo} ${mode.name} · 레벨 ${lv}</span>${streak >= 2 ? `<span class="badge fire">🔥 ${streak}연속</span>` : ''}</div>
      <div class="progress">${dots}</div>
      <div class="prompt">${q.html}${q.say ? '<button class="say-btn" id="again">🔈 다시 듣기</button>' : ''}</div>
      <div class="choices ${q.layout || ''}">${
        q.choices.map((c, i) => `<button data-i="${i}">${c.label}</button>`).join('')
      }</div>
      <div class="cheer" id="cheer"></div>`;
    const again = document.getElementById('again');
    if (again) again.onclick = () => speak(q.say);
    main.querySelectorAll('.choices button').forEach(b => {
      b.onclick = () => choose(b, q.choices[+b.dataset.i]);
    });
    setTimeout(() => speak(q.say), 250);
  }

  function choose(btn, c) {
    if (locked || btn.disabled) return;
    const cheer = document.getElementById('cheer');
    if (c.value === q.answer) {
      locked = true;
      btn.classList.add('ok');
      results[idx] = firstTry;
      streak = firstTry ? streak + 1 : 0;
      let line = q.onRight || pick(PRAISE);
      if (streak >= 3 && streak % 1 === 0 && firstTry) {
        sfx.combo();
        cheer.innerHTML = `<span class="pop">🔥 ${streak}연속 정답!</span>`;
        line = `${streak}연속 정답! ${q.onRight || ''}`;
        if (streak % 5 === 0) burst(['🔥', '⭐'], 18);
      } else {
        sfx.ok();
        cheer.innerHTML = `<span class="pop">⭕ ${pick(PRAISE)}</span>`;
      }
      speak(line);
      main.querySelectorAll('.choices button').forEach(b => (b.disabled = true));
      setTimeout(() => { idx++; next(); }, 1400);
    } else {
      firstTry = false;
      streak = 0;
      btn.classList.add('no');
      btn.disabled = true;
      sfx.no();
      const r = pick(RETRY);
      cheer.textContent = r;
      speak(r);
    }
  }

  function finish() {
    const score = results.filter(Boolean).length;
    const stars = score >= 9 ? 3 : score >= 6 ? 2 : 1;
    const max = mode.levels.length;
    const p = prog();
    const rec = p.modes[key(mode)] || { level: 1 };
    const beforeTitle = titleOf(p.stars);
    p.stars += stars;
    let levelUp = false, sticker = null;
    if (stars === 3) {
      if (lv === (rec.level || 1) && lv < max) { rec.level = lv + 1; levelUp = true; }
      if (lv === max) rec.master = true;
      const left = STICKERS.filter(s => !p.stickers.includes(s));
      if (left.length) { sticker = pick(left); p.stickers.push(sticker); }
    }
    p.modes[key(mode)] = rec;
    saveProg(p);
    const afterTitle = titleOf(p.stars);
    const titleUp = afterTitle !== beforeTitle;

    const msg = stars === 3 ? '정말 잘했어요!' : stars === 2 ? '잘했어요!' : '끝까지 해냈어요!';
    const gifts = [];
    if (levelUp) gifts.push(`<div class="gift up">🎉 레벨 업! 이제 <b>레벨 ${lv + 1}</b>에 도전할 수 있어요</div>`);
    if (stars === 3 && lv === max) gifts.push(`<div class="gift up">👑 ${mode.name} 마지막 레벨을 해냈어요!</div>`);
    if (sticker) gifts.push(`<div class="gift">새 스티커를 받았어요 <span class="stk">${sticker}</span></div>`);
    if (titleUp) gifts.push(`<div class="gift">칭호가 올랐어요: <b>${afterTitle}</b></div>`);
    if (stars === 2) gifts.push(`<div class="gift soft">한 번에 9문제 넘게 맞히면 별 3개와 상장을 받아요!</div>`);
    if (stars === 1) gifts.push(`<div class="gift soft">천천히 다시 해 보면 별이 늘어날 거예요</div>`);

    main.innerHTML = `
      <div class="result">
        <div class="stars">${'⭐'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <h2>${msg}</h2>
        <p>${mode.name} 레벨 ${lv} · ${total}문제 중 ${score}문제를 한 번에 맞혔어요</p>
        ${gifts.join('')}
        <div class="row" style="margin-top:20px">
          ${stars === 3 ? '<button class="btn gold" id="cert">🏆 상장 받기</button>' : ''}
          ${levelUp ? `<button class="btn" id="up">레벨 ${lv + 1} 하기 ▶</button>` : '<button class="btn" id="again">다시 하기</button>'}
          <button class="btn alt" id="other">다른 놀이</button>
        </div>
      </div>`;
    if (levelUp) sfx.levelup(); else sfx.win();
    if (sticker) setTimeout(sfx.sticker, 900);
    speak(levelUp ? `${msg} 레벨 업!` : msg);
    burst(levelUp ? ['🎉', '⬆️', '⭐', '🌟'] : cheerEmojis, levelUp ? 60 : 36);
    const certBtn = document.getElementById('cert');
    if (certBtn) certBtn.onclick = () => showCertificate(
      `위 어린이는 1학년 놀이터 ${pageName} 「${mode.name}」 레벨 ${lv}에서 ${total}문제 중 ${score}문제를 한 번에 맞혔기에 이 상장을 주어 칭찬합니다.`);
    const up = document.getElementById('up');
    if (up) up.onclick = () => start(mode, lv + 1);
    const again = document.getElementById('again');
    if (again) again.onclick = () => start(mode, lv);
    document.getElementById('other').onclick = showModes;
  }

  showModes();
}
