/* =========================================================
   STACK BALL PRO — gameplay (manual steering), audio, HUD, loop
   ========================================================= */

/* ---------------- audio (fully synthesized) ---------------- */
const Sound = {
  ctx: null, master: null, noiseBuf: null, muted: false,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.8);
    const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.15);
  },
  resume() { try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) { } },
  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.04);
  },
  ok() { return this.ctx && !this.muted; },
  tone(freq, dur, gain, type, t0, slideTo) {
    if (!this.ok()) return;
    const c = this.ctx, t = c.currentTime + (t0 || 0);
    const o = c.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  },
  noise(dur, freq, q, gain, type, t0, sweepTo) {
    if (!this.ok()) return;
    const c = this.ctx, t = c.currentTime + (t0 || 0);
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq, t); f.Q.value = q || 1;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t); s.stop(t + dur + 0.03);
  },
  hit(chain) {
    const p = 1 + Math.min(chain, 18) * 0.048;
    this.tone(155 * p, 0.15, 0.55, 'sine', 0, 58 * p);
    this.tone(320 * p, 0.08, 0.14, 'triangle', 0, 200 * p);
    this.noise(0.15, 2400 * p, 0.9, 0.3, 'bandpass', 0, 1000 * p);
  },
  land() {
    this.tone(95, 0.1, 0.22, 'sine', 0, 62);
    this.noise(0.07, 900, 1.2, 0.12, 'bandpass', 0, 500);
  },
  gold() {
    this.tone(880, 0.25, 0.2, 'triangle', 0);
    this.tone(1174, 0.25, 0.18, 'triangle', 0.07);
    this.tone(1568, 0.35, 0.16, 'triangle', 0.14);
    this.noise(0.25, 6000, 1.4, 0.14, 'highpass', 0, 3000);
  },
  crystal() {
    this.noise(0.3, 5200, 1.1, 0.22, 'highpass', 0, 2400);
    this.tone(1320, 0.2, 0.14, 'sine', 0, 1980);
  },
  levelUp() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, 0.28, 0.16, 'triangle', i * 0.075));
    this.noise(0.4, 5000, 1.0, 0.1, 'highpass', 0, 2000);
  },
  rush() {
    [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 0.18, 'square', i * 0.055));
    this.noise(0.55, 7000, 0.8, 0.16, 'highpass', 0, 2600);
    this.tone(98, 0.5, 0.3, 'sine', 0, 60);
  },
  crush() {
    this.tone(96, 0.32, 0.5, 'sawtooth', 0, 40);
    this.noise(0.34, 1000, 0.6, 0.38, 'lowpass', 0, 170);
  },
  shieldHit() {
    this.tone(300, 0.26, 0.3, 'triangle', 0, 900);
    this.noise(0.3, 3200, 1.2, 0.24, 'bandpass', 0, 1200);
  },
  shieldUp() {
    this.tone(660, 0.18, 0.16, 'sine', 0);
    this.tone(990, 0.24, 0.14, 'sine', 0.08);
  },
  die() {
    this.tone(240, 0.7, 0.45, 'sawtooth', 0, 34);
    this.tone(120, 0.6, 0.3, 'square', 0, 28);
    this.noise(0.55, 1400, 0.7, 0.35, 'lowpass', 0, 90);
  },
  ui() { this.tone(680, 0.05, 0.12, 'square', 0); }
};

/* ---------------- DOM ---------------- */
const $ = (id) => document.getElementById(id);
const el = {
  hud: $('hud'), score: $('score'), best: $('best'), level: $('level'),
  chain: $('chain'), chainVal: $('chainVal'), levelFill: $('levelFill'),
  toast: $('toast'), hint: $('hint'), slow: $('slowmo'),
  start: $('startScreen'), over: $('overScreen'), pause: $('pauseScreen'),
  finalScore: $('finalScore'), finalBest: $('finalBest'), medal: $('medal'),
  flash: $('flash'), sound: $('btnSound'), pauseBtn: $('btnPause'),
  startBest: $('startBest'), stats: $('stats'),
  pips: [].slice.call(document.querySelectorAll('#power .pips i')),
  shields: [].slice.call(document.querySelectorAll('#power .shields i')),
  powerBox: $('power'), rushBar: $('rushBar'), rushFill: $('rushBarFill')
};

/* ---------------- control constants ---------------- */
const HOLD_MS = 0.15;      /* press longer than this -> continuous smashing   */
const STILL_MS = 150;      /* the finger must be still this long to start drilling */
const HOLD_BASE = 0.28;    /* pause between automatic smashes (seconds)        */
const HOLD_MIN = 0.15;
const HOLD_STEP = 0.014;   /* each extra auto-smash in a row chews faster      */
const STEER_K = 0.0122;    /* radians of tower rotation per pixel dragged      */
const TAP_SLOP = 9;        /* px of movement that turns a press into a drag    */
const KEY_STEER = 2.4;     /* rad/s with arrow keys                            */

/* ---------------- skills ---------------- */
const POWER_NEED = 5;      /* break 5 plates in one streak -> RUSH             */
const POWER_KEEP = 2.2;    /* seconds of slack before the streak charge drops  */
const RUSH_TIME = 6.5;     /* seconds of RUSH                                  */
const RUSH_SPEED = 0.45;   /* smash cadence multiplier during RUSH             */
const RUSH_FALL = 1.75;    /* fall speed multiplier during RUSH                */
const RUSH_SCORE = 2;      /* extra score multiplier during RUSH               */
const SHIELD_NEED = 12;    /* plates per shield charge                         */
const SHIELD_MAX = 2;

/* ---------------- game state ---------------- */
const G = {
  state: 'menu',
  score: 0, best: store.get('sbp_best', 0),
  chain: 0, chainTimer: 0,
  cur: 0, level: 1, breaks: 0,
  ballY: 0, ballAngle: 0.35,
  falling: false, offset: 0, offsetV: 0, squash: 0,
  holding: false, smashTimer: HOLD_BASE, holdCount: 0, drill: 0,
  shake: 0, fovKick: 0, camPush: 0, hitStop: 0,
  deathT: 0, time: 0, muted: store.get('sbp_mute', false),
  dangerPulse: 0, slow: 0,
  ptr: null, keyHold: false, keyHeld: 0, keyTapBlocked: false, taughtHold: false,
  power: 0, powerTimer: 0, rush: 0, shield: 0, shieldProgress: 0,
  chug: 0, sparkAcc: 0, darkBreaks: 0, rushCount: 0, lastFps: 60
};

function multiplier() { return 1 + Math.min(4, Math.floor(G.chain / 3)); }
function levelForIndex(i) { return Math.floor(Math.max(0, i) / C.LEVEL_PLATES) + 1; }
function isRush() { return G.rush > 0; }
function smashInterval() {
  const base = Math.max(HOLD_MIN, HOLD_BASE - G.holdCount * HOLD_STEP - (G.level - 1) * 0.008);
  return isRush() ? Math.max(0.07, base * RUSH_SPEED) : base;
}

/* ---------------- camera rig (follows the ball's azimuth) ---------------- */
let camAz = 0.35;
const camPos = new THREE.Vector3(0, restY(0) + 7.6, 18);
const camLook = new THREE.Vector3(0, restY(0) - 3.6, 0);
let camFocusY = restY(0);
const shakeOff = new THREE.Vector3();

function shortAngle(a, b) { return ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; }

function camDistance() {
  const t = Math.tan(THREE.MathUtils.degToRad(42 / 2));
  const aspect = camera.aspect;
  const needW = 7.0, needH = 10.6;
  return clamp(Math.max(needW / (2 * t * aspect), needH / (2 * t)), 10.5, 24);
}

function updateCamera(dt) {
  camFocusY = damp(camFocusY, G.ballY, 7.5, dt);

  /* keep the ball slightly off-axis so you can see it sitting on the ring */
  let targetAz = G.ballAngle + 0.45;
  if (G.state === 'menu') targetAz += Math.sin(G.time * 0.32) * 0.3;
  camAz = camAz + shortAngle(camAz, targetAz) * (1 - Math.exp(-9 * dt));

  const dist = camDistance();
  camPos.x = damp(camPos.x, Math.cos(camAz) * dist, 12, dt);
  camPos.y = damp(camPos.y, camFocusY + dist * 0.42, 7.5, dt);
  camPos.z = damp(camPos.z, Math.sin(camAz) * dist, 12, dt);
  camLook.x = damp(camLook.x, 0, 6, dt);
  camLook.y = damp(camLook.y, camFocusY - dist * 0.2, 8, dt);
  camLook.z = damp(camLook.z, 0, 6, dt);

  if (G.shake > 0.0005) {
    G.shake = damp(G.shake, 0, 9, dt);
    const s = G.shake;
    shakeOff.set(rnd(-s, s), rnd(-s, s), rnd(-s, s) * 0.6);
  } else {
    G.shake = 0; shakeOff.set(0, 0, 0);
  }

  camera.position.copy(camPos).add(shakeOff);
  camera.position.y -= G.chug * 0.26;
  camera.lookAt(camLook);

  G.fovKick = damp(G.fovKick, 0, 7, dt);
  camera.fov = damp(camera.fov, 42 + G.fovKick, 12, dt);
  camera.updateProjectionMatrix();

  /* studio light rig rides with the camera so the ball is always readable */
  const y = camFocusY;
  key.position.set(Math.cos(camAz + 0.55) * 15, y + 13, Math.sin(camAz + 0.55) * 15);
  key.target.position.set(0, y, 0);
  fill.position.set(Math.cos(camAz - 1.15) * 14, y - 1, Math.sin(camAz - 1.15) * 14);
  fill.target.position.set(0, y, 0);
  frontLight.position.set(Math.cos(camAz + 0.3) * 13, y + 9, Math.sin(camAz + 0.3) * 13);
  frontLight.target.position.set(0, y, 0);
}

/* ---------------- HUD ---------------- */
let toastTimer = 0;
function showToast(text, ms) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 1200);
}

function updateHud() {
  el.score.textContent = G.score.toLocaleString('en-US');
  el.best.textContent = Math.max(G.best, G.score).toLocaleString('en-US');
  el.level.textContent = G.level;
  const m = multiplier();
  el.chain.classList.toggle('show', m > 1 && G.state === 'playing');
  el.chainVal.textContent = m;
  el.levelFill.style.width = ((G.cur % C.LEVEL_PLATES) / C.LEVEL_PLATES * 100).toFixed(1) + '%';

  const r = isRush();
  if (el.pips.length) {
    for (let i = 0; i < el.pips.length; i++) {
      el.pips[i].className = r ? 'on rush' : (i < G.power ? 'on' : '');
    }
  }
  if (el.shields.length) {
    for (let i = 0; i < el.shields.length; i++) el.shields[i].className = i < G.shield ? 'on' : '';
  }
  if (el.powerBox) el.powerBox.classList.toggle('live', r);
}

function flashScreen() {
  el.flash.classList.remove('on');
  void el.flash.offsetWidth;
  el.flash.classList.add('on');
}
function overlay(id, show) { $(id).classList.toggle('hidden', !show); }

/* ---------------- flow ---------------- */
function resetTower() {
  for (const p of platePool) { p.index = -9999; p.broken = false; p.group.visible = false; }
  ensurePlates(0, C.VISIBLE);
}

function startGame() {
  Sound.init(); Sound.resume();
  G.state = 'playing';
  G.score = 0; G.chain = 0; G.chainTimer = 0;
  G.cur = 0; G.level = 1; G.breaks = 0;
  G.ballAngle = 0.35; G.ballY = restY(0);
  G.falling = false; G.offset = 0; G.offsetV = 0; G.squash = 0;
  G.holding = false; G.smashTimer = HOLD_BASE; G.holdCount = 0; G.drill = 0;
  G.shake = 0; G.fovKick = 0; G.camPush = 0; G.hitStop = 0; G.deathT = 0;
  G.slow = 0; G.dangerPulse = 0;
  G.ptr = null; G.keyHold = false; G.keyHeld = 0; G.keyTapBlocked = true;
  G.power = 0; G.powerTimer = 0; G.shield = 0; G.shieldProgress = 0;
  G.chug = 0; G.sparkAcc = 0; G.darkBreaks = 0; G.rush = 0;
  document.body.classList.remove('rush');
  if (el.rushBar) el.rushBar.classList.remove('show');

  resetTower();
  ballGroup.visible = true;
  camAz = G.ballAngle;
  ballGroup.position.set(Math.cos(G.ballAngle) * C.ORBIT, G.ballY, Math.sin(G.ballAngle) * C.ORBIT);
  for (const v of trailPts) v.copy(ballGroup.position);

  camFocusY = G.ballY;
  const d = camDistance();
  camPos.set(Math.cos(camAz) * d, G.ballY + d * 0.42, Math.sin(camAz) * d);
  camLook.set(0, G.ballY - d * 0.2, 0);
  camera.fov = 42;

  overlay('startScreen', false); overlay('overScreen', false); overlay('pauseScreen', false);
  el.hud.classList.remove('hidden');
  el.hint.classList.remove('hidden');
  clearTimeout(el.hint._t);
  el.hint._t = setTimeout(() => el.hint.classList.add('hidden'), 8000);

  updateHud();
  showToast('اسحب للتوجيه · انقر للتحطيم', 1400);
  Sound.ui();
}

/* one plate ---------------------------------------------------------- */
function smashOnce() {
  if (G.state !== 'playing' || G.falling) return;
  const p = getPlate(G.cur);
  if (!p) return;

  const danger = isDanger(p, G.ballAngle);
  let darkBreak = false;

  if (danger) {
    if (isRush()) {
      darkBreak = true;                       /* RUSH eats the black plates   */
    } else if (G.shield > 0) {
      G.shield--;
      darkBreak = true;
      Sound.shieldHit();
      showToast('الدرع تحطّم بدلاً عنك', 1000);
      spawnFlash(0, p.y + C.THICK * 0.5, 0, 0x6fe6ff, 5.5, 0.4);
      spawnWave(p.y, 0x6fe6ff, 0.4, 6.0, 0.7, 0.95);
      G.shake = 0.34; G.fovKick = 8;
      updateHud();
    } else {
      die(); return;
    }
  }

  /* razor-thin timing reward (only on deliberate single taps) */
  if (!G.holding && !darkBreak) {
    const gap = darkGap(p, G.ballAngle);
    if (gap >= 0 && gap < 0.16) {
      G.slow = 0.26;
      el.slow.style.opacity = '1';
      clearTimeout(el.slow._t);
      el.slow._t = setTimeout(() => { el.slow.style.opacity = '0'; }, 320);
    }
  }

  G.chain++;
  G.chainTimer = 1.3;
  const mult = multiplier();

  let gained = 10 * mult;
  if (p.type === 'gold') gained += 90 * mult;
  if (p.type === 'goal') gained += 400;
  if (p.type === 'crystal') gained += 20;
  if (darkBreak) gained += 70 * mult;
  if (isRush()) gained *= RUSH_SCORE;

  breakPlateFx(p, darkBreak ? 1.3 : 1, darkBreak);
  let advance = 1;
  const yBreak = plateTopY(p);

  if (p.type === 'crystal') {
    const p2 = getPlate(G.cur + 1);
    if (p2) { breakPlateFx(p2, 0.9, false); advance = 2; gained += 30; }
    Sound.crystal();
  } else if (p.type === 'gold') {
    Sound.gold();
    spawnWave(yBreak, 0xffc247, 0.5, 4.0, 0.6, 0.7);
    showToast('مكافأة ذهبية  +' + (90 * mult), 900);
  } else if (p.type === 'goal') {
    Sound.levelUp();
    spawnWave(yBreak, 0x2fe9ff, 0.4, 5.0, 0.8, 0.9);
    spawnWave(yBreak + 0.4, 0xffffff, 0.3, 3.4, 0.6, 0.7);
  }

  if (darkBreak) { Sound.crush(); if (isRush()) { G.darkBreaks++; } }
  Sound.hit(G.chain);
  if (navigator.vibrate) {
    try { navigator.vibrate(darkBreak ? 18 : G.holding ? 5 : Math.max(6, 16 - Math.min(mult, 6) * 2)); } catch (e) { }
  }

  G.cur += advance;
  G.breaks += advance;
  G.score += gained;
  ensurePlates(G.cur, C.VISIBLE);

  G.falling = true;
  G.hitStop = G.holding ? 0 : 0.04;
  G.shake = (G.holding ? 0.09 : 0.15) + 0.025 * Math.min(mult, 5) + (darkBreak ? 0.12 : 0);
  G.fovKick = (G.holding ? 2.5 : 5.5 + Math.min(3, mult)) + (darkBreak ? 4 : 0);
  G.squash = 0.1;

  /* ---- skills progress ---- */
  if (!isRush()) {
    G.power++;
    G.powerTimer = POWER_KEEP;
    if (G.power >= POWER_NEED) activateRush();
  }
  G.shieldProgress++;
  if (G.shieldProgress >= SHIELD_NEED) {
    G.shieldProgress = 0;
    if (G.shield < SHIELD_MAX) {
      G.shield++;
      Sound.shieldUp();
      showToast('درع جاهز  +1', 900);
    }
  }

  const lv = levelForIndex(G.cur);
  if (lv !== G.level) {
    G.level = lv;
    G.score += 100;
    showToast('المستوى ' + lv, 1400);
    Sound.levelUp();
  }
  updateHud();
}

/* ---------------- skills ---------------- */
function activateRush() {
  G.power = 0;
  G.powerTimer = 0;
  G.rush = RUSH_TIME;
  G.rushCount++;
  G.shake = 0.4;
  G.fovKick = 11;
  Sound.rush();
  document.body.classList.add('rush');
  if (el.rushBar) {
    el.rushBar.classList.add('show');
    if (el.rushFill) el.rushFill.style.width = '100%';
  }
  showToast('طاقة خارقة! اكسر حتى الأسود', 1800);
  const p = getPlate(G.cur);
  const yy = p ? p.y : G.ballY;
  spawnWave(yy, 0xffc247, 0.4, 6.8, 0.9, 1.0);
  spawnWave(yy, 0xffffff, 0.3, 4.2, 0.6, 0.8);
  spawnFlash(0, G.ballY, 0, 0xffd479, 7.5, 0.5);
  spawnSparks(Math.cos(G.ballAngle) * C.ORBIT, G.ballY, Math.sin(G.ballAngle) * C.ORBIT, 52, 0xffc247, 1.7);
  if (navigator.vibrate) { try { navigator.vibrate([12, 30, 12, 30, 18]); } catch (e) { } }
  updateHud();
}

function endRush() {
  const was = G.rush > 0 || document.body.classList.contains('rush');
  G.rush = 0;
  document.body.classList.remove('rush');
  if (el.rushBar) { el.rushBar.classList.remove('show'); el.rushBar.classList.remove('ending'); }
  if (was) showToast('انتهت الطاقة', 900);
  updateHud();
}

function breakPlateFx(p, power, dark) {
  p.broken = true;
  p.group.visible = false;
  const pw = power || 1;
  const holding = G.holding;
  const col = dark ? 0x2a0a14 : p.colorHex;
  spawnShatter({ x: 0, y: p.y, vx: 0, vy: 0.4, vz: 0 }, col,
    (p.type === 'gold' ? 52 : 36) + (holding ? 12 : 0), pw, C.OUTER);
  spawnWave(p.y + C.THICK * 0.5, dark ? 0xff5a2a : p.colorHex, 0.55, 3.8 * pw, 0.42, dark ? 0.9 : 0.65);
  spawnFlash(0, p.y + C.THICK * 0.5, 0, dark ? 0xff7a2a : 0xffffff, holding ? 4.1 : 3.0, 0.22);
  const bx = Math.cos(G.ballAngle) * C.ORBIT, bz = Math.sin(G.ballAngle) * C.ORBIT;
  spawnSparks(bx, p.y + C.THICK * 0.5, bz, holding ? 16 : 8, dark ? 0xff8a3a : p.colorHex, holding ? 1.4 : 1.05);
  if (holding) G.chug = 1;
}

function land() {
  G.falling = false;
  G.offsetV = -5.2;
  G.squash = 0.48;
  G.shake = Math.max(G.shake, 0.06);
  Sound.land();
  const p = getPlate(G.cur);
  if (p) spawnWave(plateTopY(p) + 0.02, 0xbfeaff, 0.7, 2.1, 0.3, 0.3);
  if (G.holding) G.smashTimer = smashInterval();
}

function die() {
  if (G.state !== 'playing') return;
  G.state = 'dying';
  G.deathT = 0;
  G.falling = false;
  G.chain = 0; G.holding = false; G.ptr = null; G.keyHold = false;
  G.shake = 0.55;
  G.fovKick = -7;
  G.camPush = -2.4;
  Sound.die();
  endRush();
  if (navigator.vibrate) { try { navigator.vibrate([28, 40, 70]); } catch (e) { } }
  flashScreen();

  spawnShatter({ x: 0, y: G.ballY, vx: 0, vy: 1.6, vz: 0 }, 0xe8f7ff, 46, 2.0, 0.45);
  spawnWave(G.ballY, 0xff2f45, 0.35, 5.2, 0.7, 1.0);
  spawnWave(G.ballY - 0.6, 0xffffff, 0.25, 3.0, 0.45, 0.6);
  ballGroup.visible = false;
  document.body.classList.remove('danger');

  if (G.score > G.best) { G.best = G.score; store.set('sbp_best', G.best); }
}

function gameOver() {
  G.state = 'over';
  endRush();
  ballGroup.visible = false;
  el.finalScore.textContent = G.score.toLocaleString('en-US');
  el.finalBest.textContent = G.best.toLocaleString('en-US');
  let medal = 'حاول مرة أخرى';
  if (G.best >= 5000) medal = 'أسطورة التحطيم 🏆';
  else if (G.score >= 2500) medal = 'محترف 🔥';
  else if (G.score >= 1000) medal = 'متمكّن ⚡';
  else if (G.score >= 400) medal = 'بداية جيدة ✦';
  el.medal.textContent = medal;
  overlay('overScreen', true);
  el.hud.classList.add('hidden');
  document.body.classList.remove('danger');
  updateHud();
}

function setPaused(v) {
  if (v) {
    if (G.state !== 'playing') return;
    G.state = 'paused';
    if (el.stats) {
      const pr = renderer.getPixelRatio();
      el.stats.textContent = 'FPS ' + Math.round(G.lastFps) + ' · دقة ' + pr.toFixed(2) + '× · ' +
        renderer.info.render.calls + ' draw · ' + (renderer.info.render.triangles / 1000).toFixed(0) + 'k مثلث';
    }
    G.holding = false; G.ptr = null; G.keyHold = false;
    overlay('pauseScreen', true);
  } else {
    if (G.state !== 'paused') return;
    G.state = 'playing';
    G.keyTapBlocked = true;
    overlay('pauseScreen', false);
  }
  Sound.ui();
}

function gotoMenu() {
  overlay('pauseScreen', false); overlay('overScreen', false); overlay('startScreen', true);
  G.state = 'menu'; G.cur = 0; G.ballY = restY(0); G.ballAngle = 0.35;
  G.falling = false; G.holding = false; G.ptr = null; G.keyHold = false;
  G.camPush = 0; G.fovKick = 0; G.drill = 0;
  G.rush = 0; G.power = 0; G.shield = 0;
  document.body.classList.remove('rush');
  if (el.rushBar) el.rushBar.classList.remove('show');
  resetTower();
  ballGroup.visible = true;
  camFocusY = G.ballY; camAz = G.ballAngle;
  el.hud.classList.add('hidden');
  document.body.classList.remove('danger');
}

/* ---------------- steering + press handling ---------------- */
function safeSnapTarget(p, ang) {
  if (!p || !p.darkCount) return null;
  let bestD = Infinity, bestC = 0;
  for (let j = 0; j < p.darkCount; j++) {
    const a1 = p.offset + j * p.step + p.each;
    const a0n = (j === p.darkCount - 1) ? p.offset + TAU : p.offset + (j + 1) * p.step;
    const center = (a1 + a0n) / 2;
    const d = Math.abs(shortAngle(ang, center));
    if (d < bestD) { bestD = d; bestC = center; }
  }
  return { d: bestD, c: bestC };
}

function steer(radians) {
  if (G.state !== 'playing' && G.state !== 'menu') return;
  G.ballAngle += radians;
}

function pressStart() {
  if (G.state !== 'playing') return;
  if (G.ptr) return;
  G.ptr = { t0: performance.now(), heldT: 0, stillT: 0, x: 0, y: 0, moved: 0, far: false };
}

function pressMove(dx) {
  if (!G.ptr) return;
  G.ptr.stillT = 0;                        /* moving = aiming, not drilling */
  G.ptr.moved += Math.abs(dx);
  if (G.ptr.moved > TAP_SLOP) G.ptr.far = true;
  steer(-dx * STEER_K);
}

function pressEnd() {
  if (!G.ptr) return;
  const wasTap = !G.ptr.far && (G.ptr.heldT || 0) < HOLD_MS;
  G.ptr = null;
  G.holding = false;
  G.holdCount = 0;
  G.smashTimer = HOLD_BASE;
  if (wasTap && G.state === 'playing') smashOnce();
}

/* pointer */
window.addEventListener('pointerdown', (e) => {
  if (e.target && e.target.closest && e.target.closest('button')) return;
  Sound.init(); Sound.resume();
  if (G.state === 'menu' || G.state === 'over') { startGame(); return; }
  if (G.state === 'paused') { setPaused(false); return; }
  if (G.state !== 'playing') return;
  e.preventDefault();
  pressStart();
  if (G.ptr) { G.ptr.x = e.clientX; G.ptr.y = e.clientY; G.ptr.id = e.pointerId; }
}, { passive: false });

window.addEventListener('pointermove', (e) => {
  if (!G.ptr || e.pointerId !== G.ptr.id) return;
  const dx = e.clientX - G.ptr.x;
  G.ptr.x = e.clientX;
  G.ptr.y = e.clientY;
  if (dx) pressMove(dx);
}, { passive: true });

const endPointer = (e) => {
  if (!G.ptr) return;
  if (e && e.pointerId !== undefined && e.pointerId !== G.ptr.id) return;
  pressEnd();
};
window.addEventListener('pointerup', endPointer, { passive: true });
window.addEventListener('pointercancel', endPointer, { passive: true });
window.addEventListener('blur', () => { if (G.ptr) pressEnd(); G.keyHold = false; keys.left = keys.right = false; });

/* keyboard */
const keys = { left: false, right: false };
window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.left = true; e.preventDefault(); return; }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.right = true; e.preventDefault(); return; }
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    e.preventDefault(); Sound.init(); Sound.resume();
    if (G.state === 'menu' || G.state === 'over') { startGame(); G.keyTapBlocked = true; return; }
    if (G.state === 'paused') { setPaused(false); return; }
    if (G.state === 'playing' && !G.keyHold) { G.keyHold = true; G.keyHeld = 0; }
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (G.state === 'playing') setPaused(true);
    else if (G.state === 'paused') setPaused(false);
  } else if (e.code === 'KeyM') {
    toggleMute();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.left = false; return; }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.right = false; return; }
  if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (!G.keyHold) return;
    const held = G.keyHeld;
    G.keyHold = false;
    G.holding = false;
    G.holdCount = 0;
    G.smashTimer = HOLD_BASE;
    if (held < HOLD_MS && !G.keyTapBlocked && G.state === 'playing') smashOnce();
    G.keyTapBlocked = false;
  }
});

window.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.state === 'playing') setPaused(true);
});

/* ---------------- buttons ---------------- */
const ICON_SOUND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 8.5H3.5v7h3L11 19z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/></svg>';
const ICON_MUTED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 8.5H3.5v7h3L11 19z"/><path d="m16 9.5 5 5"/><path d="m21 9.5-5 5"/></svg>';

function toggleMute() {
  Sound.init();
  G.muted = !G.muted;
  Sound.setMuted(G.muted);
  store.set('sbp_mute', G.muted);
  el.sound.classList.toggle('muted', G.muted);
  el.sound.innerHTML = G.muted ? ICON_MUTED : ICON_SOUND;
  if (!G.muted) Sound.ui();
}

if (el.sound) {
  el.sound.innerHTML = G.muted ? ICON_MUTED : ICON_SOUND;
  el.sound.classList.toggle('muted', G.muted);
  el.sound.addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });
}
if (el.pauseBtn) el.pauseBtn.addEventListener('click', (e) => { e.stopPropagation(); setPaused(true); });

const bind = (id, fn) => {
  const b = $(id);
  if (b) b.addEventListener('click', (e) => { e.stopPropagation(); Sound.init(); Sound.resume(); fn(); });
};
bind('btnStart', () => startGame());
bind('btnRestart', () => startGame());
bind('btnResume', () => setPaused(false));
bind('btnQuit', () => gotoMenu());
bind('btnMenu', () => gotoMenu());

/* ---------------- per-frame update ---------------- */
const _ballPos = new THREE.Vector3();
const _colHeat = new THREE.Color(0xff5a20);
const _colCool = new THREE.Color(0x123642);

function update(dt, raw) {
  G.time += dt;

  /* ---- hold detection (pointer + keyboard) ---- */
  let holdActive = false;
  /* drill only while the finger sits still: dragging is purely for aiming */
  if (G.ptr) { G.ptr.heldT += dt; G.ptr.stillT += dt; }
  if (G.keyHold) G.keyHeld += dt;
  if (G.ptr && G.ptr.heldT >= HOLD_MS && G.ptr.stillT >= HOLD_MS) holdActive = true;
  if (G.keyHold && G.keyHeld >= HOLD_MS) holdActive = true;
  if (G.state !== 'playing') holdActive = false;
  if (holdActive && !G.holding && G.state === 'playing' && !G.taughtHold) {
    G.taughtHold = true;
    showToast('تحطيم متواصل! ارفع إصبعك للتوقف', 1500);
  }
  G.holding = holdActive;

  /* ---- skills: rush countdown + streak charge decay ---- */
  if (G.rush > 0) {
    G.rush -= raw;
    /* self-healing visual state (never desyncs from the timer) */
    if (!document.body.classList.contains('rush')) document.body.classList.add('rush');
    if (el.rushBar && !el.rushBar.classList.contains('show')) el.rushBar.classList.add('show');
    if (G.rush <= 0) {
      endRush();
    } else if (el.rushFill) {
      el.rushFill.style.width = (G.rush / RUSH_TIME * 100).toFixed(1) + '%';
      if (el.rushBar) el.rushBar.classList.toggle('ending', G.rush < 1.6);
    }
  }
  if (G.powerTimer > 0) {
    G.powerTimer -= dt;
    if (G.powerTimer <= 0 && G.power > 0) { G.power = 0; updateHud(); }
  }
  G.chug = damp(G.chug, 0, 16, dt);

  /* ---- continuous smashing cadence ---- */
  if (G.state === 'playing' && G.holding && !G.falling) {
    G.drill = damp(G.drill, 1, 12, dt);
    G.smashTimer -= dt;
    if (G.smashTimer <= 0) {
      G.holdCount++;
      G.smashTimer = smashInterval();
      smashOnce();
    }
  } else {
    G.drill = damp(G.drill, 0, 8, dt);
    if (!G.ptr && !G.keyHold) { G.holdCount = 0; G.smashTimer = HOLD_BASE; }
  }

  /* ---- keyboard steering ---- */
  if (keys.left) steer(KEY_STEER * dt);
  if (keys.right) steer(-KEY_STEER * dt);

  /* ---- magnetic aim assist: settle into the middle of the safe arc ---- */
  if (G.state === 'playing') {
    const cp = getPlate(G.cur);
    const settled = G.ptr ? (G.ptr.stillT > 0.07) : true;
    if (settled && cp && !isDanger(cp, G.ballAngle)) {
      const s = safeSnapTarget(cp, G.ballAngle);
      if (s && s.d > 0.002 && s.d < 0.13) {
        G.ballAngle += shortAngle(G.ballAngle, s.c) * (1 - Math.exp(-16 * dt));
      }
    }
  }

  /* ---- chain decay ---- */
  if (G.chainTimer > 0) {
    G.chainTimer -= dt;
    if (G.chainTimer <= 0 && G.chain > 0) { G.chain = 0; updateHud(); }
  }

  /* ---- falling through smashed plates ---- */
  if (G.falling) {
    G.ballY -= C.FALL_SPEED * (isRush() ? RUSH_FALL : 1) * dt;
    const target = restY(G.cur);
    if (G.ballY <= target) { G.ballY = target; land(); }
  }

  /* ---- death sequence ---- */
  if (G.state === 'dying') {
    G.deathT += raw;
    if (G.deathT > 1.05) gameOver();
  }

  /* ---- ball spring ---- */
  const K = 250, Cd = 21;
  G.offsetV += (-K * G.offset - Cd * G.offsetV) * dt;
  G.offset += G.offsetV * dt;
  G.squash = damp(G.squash, 0, 13, dt);

  /* ---- ball transform ---- */
  const px = Math.cos(G.ballAngle) * C.ORBIT;
  const pz = Math.sin(G.ballAngle) * C.ORBIT;
  const rev = G.holding && !G.falling ? Math.sin(G.time * 58) * 0.014 : 0;
  const by = G.ballY + G.offset + rev;
  const stretch = G.falling ? 0.17 : 0;
  ballGroup.position.set(px, by, pz);
  ballMesh.scale.set(
    1 + G.squash * 0.34 - stretch * 0.42,
    1 - G.squash * 0.42 + stretch,
    1 + G.squash * 0.34 - stretch * 0.42
  );
  ballMesh.rotation.y += dt * (2.4 + G.drill * 18);
  ballMesh.rotation.x += dt * 0.9;

  /* ---- danger / combo readout ---- */
  const curPlate = getPlate(G.cur);
  const active = G.state === 'playing' || G.state === 'menu';
  const dangerNow = active && isDanger(curPlate, G.ballAngle);
  const mult = multiplier();
  let glowCol = dangerNow ? 0xff2540 : mult >= 5 ? 0xffc247 : mult >= 3 ? 0xff5ea8 : 0x46f7e0;
  if (isRush()) glowCol = G.time % 0.5 < 0.25 ? 0xffd76a : 0xfff2b0;

  if (isRush()) {
    ballMat.color.setHex(0xffe6a8);
    ballMat.emissive.setHex(0xffa500);
    ballMat.emissiveIntensity = 1.25 + G.drill * 0.6;
  } else {
    ballMat.color.setHex(dangerNow ? 0xff2f45 : 0xb9cbe0);
    if (dangerNow) {
      ballMat.emissive.setHex(0xff0018);
      ballMat.emissiveIntensity = 1.1;
    } else {
      ballMat.emissive.copy(_colCool).lerp(_colHeat, Math.min(1, G.drill));
      ballMat.emissiveIntensity = 0.6 + G.drill * 0.9;
    }
  }
  document.body.classList.toggle('danger', dangerNow && !isRush());

  ballGlow.material.color.setHex(glowCol);
  ballGlow.material.opacity = (dangerNow ? 0.55 : 0.26) + 0.06 * Math.min(mult, 5) + G.drill * 0.15;
  ballGlow.scale.setScalar(((dangerNow ? 3.4 : 2.8) + 0.22 * Math.min(mult, 5) + G.drill * 0.5) * (isRush() ? 1.5 : 1));
  ballLight.color.setHex(glowCol);
  ballLight.intensity = 9 + 2.2 * Math.min(mult, 5) + G.drill * 6;
  ballLight.position.set(px, by + 1.6, pz);

  /* ---- trail ---- */
  _ballPos.set(px, by, pz);
  updateTrail(_ballPos, glowCol, G.state === 'dying' ? 0 : 0.75 + G.drill * 0.5);

  /* ---- contact shadow + halo ---- */
  if (curPlate) {
    const top = plateTopY(curPlate);
    shadowBlob.position.set(px, top + 0.02, pz);
    const h = Math.abs(by - (top + C.BALL_R));
    shadowBlob.scale.setScalar(0.85 + h * 0.5);
    shadowBlob.material.opacity = clamp(0.6 - h * 0.36, 0.08, 0.62);
    shadowBlob.visible = ballGroup.visible;

    G.dangerPulse += dt * (dangerNow ? 15 : 5);
    const pulse = 0.5 + 0.5 * Math.sin(G.dangerPulse);
    halo.visible = ballGroup.visible && (G.state === 'playing' || G.state === 'menu' || G.state === 'paused');

    let hs = dangerNow ? 1.06 + 0.05 * pulse : 1;
    if (G.holding && !G.falling && G.state === 'playing') {
      const iv = Math.max(0.001, smashInterval());
      const t = clamp(1 - G.smashTimer / iv, 0, 1);
      hs = (dangerNow ? 1.06 : 1) + 0.42 * (1 - t);   /* shrinks right before the next smash */
    }
    halo.scale.setScalar(hs);

    const rm = halo.userData.mat, rm2 = halo.userData.mat2;
    rm.color.setHex(dangerNow ? 0xff2f45 : 0x36f7d6);
    rm2.color.setHex(dangerNow ? 0xff2f45 : 0x36f7d6);
    rm.opacity = (dangerNow ? 0.7 : 0.55) + 0.3 * pulse;
    rm2.opacity = (dangerNow ? 0.2 : 0.12) + 0.12 * pulse;
  } else {
    halo.visible = false;
    shadowBlob.visible = false;
  }

  /* ---- environment rides with the descent ---- */
  dust.position.y = by;
  pole.position.y = by - 40;
  poleGlow.position.y = by - 40;
  poleGlow.material.map.offset.y = (poleGlow.material.map.offset.y || 0) + dt * 0.035;
  backdrop.position.y = by;

  /* ---- drill FX: sparks + gyro rings ---- */
  const rushing = isRush();
  if (G.drill > 0.12 && ballGroup.visible && G.state === 'playing') {
    G.sparkAcc -= dt;
    if (G.sparkAcc <= 0) {
      G.sparkAcc = rushing ? 0.011 : 0.020;
      spawnSparks(px, by + C.BALL_R * 0.15, pz, rushing ? 4 : 3,
        rushing ? 0xffc247 : 0xff8a3c, 1.1 + G.drill * 0.6);
    }
  }
  for (let i = 0; i < drillRings.length; i++) {
    const r = drillRings[i];
    r.rotation.z += dt * (7 + G.drill * 30) * (i ? -1 : 1);
    const base = rushing ? 0.7 : 0.52;
    r.material.opacity = G.drill * (base + 0.28 * (0.5 + 0.5 * Math.sin(G.time * 24 + i * 2)));
    r.material.color.setHex(rushing ? 0xffd76a : 0x8ff6ff);
    r.scale.setScalar(1 + G.drill * 0.14);
  }

  /* ---- particles ---- */
  updateShards(dt);
  updateWaves(dt);
  updateSparks(dt);
  updateFlash(dt);

  updateCamera(dt);
}

/* ---------------- main loop ---------------- */
let prev = performance.now();
let adaptT = performance.now();
let adaptFrames = 0;
let adaptWarm = 2;                 /* ignore the first two windows (loading jank) */

function frame(now) {
  requestAnimationFrame(frame);
  let raw = (now - prev) / 1000;
  prev = now;
  if (!isFinite(raw) || raw < 0) raw = 0.016;
  raw = Math.min(raw, 0.1);   /* slow devices must not get time-dilation */

  /* ---- adaptive resolution: keeps weak devices smooth ---- */
  adaptFrames++;
  const adaptElapsed = now - adaptT;
  if (adaptElapsed > 1200) {
    const fps = adaptFrames / (adaptElapsed / 1000);
    G.lastFps = fps;
    adaptFrames = 0; adaptT = now;
    if (adaptWarm > 0) adaptWarm--;
    else if (G.state === 'playing' || G.state === 'menu' || G.state === 'dying') {
      if (fps < 45 && renderScale > 0.5) {
        renderScale = Math.max(0.5, renderScale - 0.15);
        applyRendererScale();
      } else if (fps > 57 && renderScale < 1) {
        renderScale = Math.min(1, renderScale + 0.1);
        applyRendererScale();
      }
    }
  }

  if (G.state === 'paused') { renderer.render(scene, camera); return; }

  let dt = raw;
  if (G.slow > 0) { G.slow -= raw; dt = raw * 0.34; }
  if (G.hitStop > 0) { G.hitStop -= raw; dt *= 0.09; }

  update(dt, raw);
  renderer.render(scene, camera);
}

/* ---------------- boot ---------------- */
function boot() {
  resetTower();
  G.ballY = restY(0);
  G.ballAngle = 0.35;
  camAz = G.ballAngle;
  ballGroup.position.set(Math.cos(G.ballAngle) * C.ORBIT, G.ballY, Math.sin(G.ballAngle) * C.ORBIT);
  for (const v of trailPts) v.copy(ballGroup.position);
  camFocusY = G.ballY;
  const d = camDistance();
  camPos.set(Math.cos(camAz) * d, G.ballY + d * 0.42, Math.sin(camAz) * d);
  camLook.set(0, G.ballY - d * 0.2, 0);
  el.hud.classList.add('hidden');
  el.startBest.textContent = G.best.toLocaleString('en-US');
  Sound.muted = !!G.muted;
  if (el.sound) { el.sound.innerHTML = G.muted ? ICON_MUTED : ICON_SOUND; el.sound.classList.toggle('muted', G.muted); }
  updateHud();
  requestAnimationFrame(frame);
}
boot();
