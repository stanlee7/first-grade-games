// 공통 도구와 놀이 진행기. 저장하는 것은 소리 켜기/끄기 하나(이 기기 안)뿐입니다.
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
  while (out.size < k && tries < 200) {
    const c = n + rand(-spread, spread);
    if (c !== n && c >= min && c <= max) out.add(c);
    if (++tries % 15 === 0) spread++;
  }
  return [...out];
}

let soundOn = localStorage.getItem('fg-sound') !== 'off';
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
  u.pitch = 1.1;
  if (koVoice) u.voice = koVoice;
  speechSynthesis.speak(u);
}

let ac = null;
function tone(freqs, dur = 0.12) {
  if (!soundOn) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    freqs.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = ac.currentTime + i * dur;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination);
      o.start(t);
      o.stop(t + dur + 0.03);
    });
  } catch (e) { /* 소리가 안 나도 놀이는 계속 */ }
}
const sfx = {
  ok: () => tone([660, 880, 1175]),
  no: () => tone([300, 220], 0.18),
  win: () => tone([523, 659, 784, 1047, 1319], 0.14),
};

function burst(emojis) {
  const box = document.createElement('div');
  box.className = 'burst';
  for (let i = 0; i < 36; i++) {
    const e = document.createElement('i');
    e.textContent = pick(emojis);
    e.style.left = rand(0, 96) + 'vw';
    e.style.animationDuration = (1.6 + Math.random() * 1.8) + 's';
    e.style.animationDelay = (Math.random() * 0.6) + 's';
    box.appendChild(e);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4200);
}

const PRAISE = ['잘했어요!', '정답이에요!', '최고예요!', '멋져요!', '훌륭해요!'];
const RETRY = ['다시 해 볼까요?', '한 번 더!', '괜찮아요, 다시!'];

/*
  setupGame({ title, modes, total })
  modes: [{ id, name, emo, hint, make() }]
  make()는 { html, say, choices: [{ label, value }], answer, layout, onRight } 를 돌려줍니다.
  layout: '' | 'two' | 'pics' | 'words'
*/
function setupGame({ modes, total = 10, cheerEmojis = ['⭐', '🎉', '🌟'] }) {
  const main = document.querySelector('main');
  const soundBtn = document.getElementById('sound');
  const paintSound = () => { soundBtn.textContent = soundOn ? '🔊 소리' : '🔇 소리'; };
  paintSound();
  soundBtn.onclick = () => {
    soundOn = !soundOn;
    localStorage.setItem('fg-sound', soundOn ? 'on' : 'off');
    if (!soundOn && 'speechSynthesis' in window) speechSynthesis.cancel();
    paintSound();
  };

  let mode, idx, results, q, locked, firstTry;

  function showModes() {
    main.innerHTML = `<h2 class="pick-title">어떤 놀이를 할까요?</h2><div class="modes">${
      modes.map(m => `<button class="mode" data-id="${m.id}"><span class="emo">${m.emo}</span>${m.name}<small>${m.hint}</small></button>`).join('')
    }</div>`;
    main.querySelectorAll('.mode').forEach(b => {
      b.onclick = () => start(modes.find(m => m.id === b.dataset.id));
    });
  }

  function start(m) {
    mode = m;
    idx = 0;
    results = [];
    next();
  }

  function next() {
    if (idx >= total) return finish();
    q = mode.make();
    locked = false;
    firstTry = true;
    const dots = Array.from({ length: total }, (_, i) =>
      `<span class="${i < idx ? (results[i] ? 'done' : 'miss') : ''}${i === idx ? ' now' : ''}"></span>`).join('');
    main.innerHTML = `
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
      sfx.ok();
      results[idx] = firstTry;
      const p = pick(PRAISE);
      cheer.textContent = '⭕ ' + p;
      speak(q.onRight || p);
      main.querySelectorAll('.choices button').forEach(b => (b.disabled = true));
      setTimeout(() => { idx++; next(); }, 1300);
    } else {
      firstTry = false;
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
    const msg = stars === 3 ? '정말 잘했어요!' : stars === 2 ? '잘했어요!' : '끝까지 해냈어요!';
    main.innerHTML = `
      <div class="result">
        <div class="stars">${'⭐'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <h2>${msg}</h2>
        <p>${total}문제 중 ${score}문제를 한 번에 맞혔어요</p>
        <div class="row">
          <button class="btn" id="again">다시 하기</button>
          <button class="btn alt" id="other">다른 놀이</button>
        </div>
      </div>`;
    sfx.win();
    speak(msg);
    burst(cheerEmojis);
    document.getElementById('again').onclick = () => start(mode);
    document.getElementById('other').onclick = showModes;
  }

  showModes();
}
