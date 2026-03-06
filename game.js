// ============================================================
// MERGE SURVIVORS: BRAINROT EDITION
// Full CrazyGames-ready build with SDK, ads, mobile, music
// ============================================================

// ===== LOADING =====
const loader = document.getElementById('loader');
const loaderBar = document.getElementById('loader-bar-inner');
const loaderText = document.getElementById('loader-text');
let loadProgress = 0;
function setLoadProgress(pct, msg) {
  loadProgress = pct;
  loaderBar.style.width = pct + '%';
  loaderText.textContent = msg || 'Loading...';
}

// ===== CRAZYGAMES SDK =====
let crazySdk = null;
let adRewardCallback = null;
async function initCrazySDK() {
  try {
    setLoadProgress(20, 'Initializing SDK...');
    if (window.CrazyGames && window.CrazyGames.SDK) {
      crazySdk = window.CrazyGames.SDK;
      await crazySdk.init();
      setLoadProgress(40, 'SDK ready!');
    } else {
      setLoadProgress(40, 'SDK not available (local mode)');
    }
  } catch(e) {
    setLoadProgress(40, 'Running in local mode');
  }
}

function showInterstitialAd() {
  if (!crazySdk) return Promise.resolve();
  return new Promise(resolve => {
    try {
      crazySdk.ad.requestAd('midgame', {
        adStarted: () => { gamePaused = true; },
        adFinished: () => { gamePaused = false; resolve(true); },
        adError: () => { gamePaused = false; resolve(false); }
      });
    } catch(e) { resolve(false); }
  });
}

function showRewardedAd(callback) {
  if (!crazySdk) { callback(); return; }
  try {
    crazySdk.ad.requestAd('rewarded', {
      adStarted: () => { gamePaused = true; },
      adFinished: () => { gamePaused = false; callback(); },
      adError: () => { gamePaused = false; }
    });
  } catch(e) { callback(); }
}

function trackEvent(name, data) {
  if (crazySdk) try { crazySdk.game.gameplayStart(); } catch(e) {}
}

// ===== CANVAS SETUP =====
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let isMobile = /Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 0 && window.innerWidth < 900);
let isPortrait = window.innerHeight > window.innerWidth && isMobile;

// Dynamic layout — all drawing uses these
let W = 800, H = 680;
const GRID_COLS = 5, GRID_ROWS = 4; // always 20 slots
let CELL = 48, GAP = 5;
let GRID_W, GRID_H, GRID_X, GRID_Y, BATTLE_H;

function setupLayout() {
  isPortrait = window.innerHeight > window.innerWidth && isMobile;
  if (isPortrait) {
    W = 480; H = 820;
    CELL = 50; GAP = 5;
    BATTLE_H = 500; GRID_Y = 514;
  } else {
    W = 800; H = 680;
    CELL = 48; GAP = 5;
    BATTLE_H = 415; GRID_Y = 430;
  }
  GRID_W = GRID_COLS * (CELL + GAP) - GAP;
  GRID_H = GRID_ROWS * (CELL + GAP) - GAP;
  GRID_X = (W - GRID_W) / 2;
  canvas.width = W;
  canvas.height = H;
  // Re-clamp existing enemies/projectiles to new bounds
  if (game) {
    for (const e of game.enemies) { e.x = Math.min(Math.max(e.x, 20), W - 20); }
    for (const p of game.projectiles) { p.x = Math.min(Math.max(p.x, 0), W); }
  }
}

function resize() {
  isMobile = /Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(navigator.userAgent)
    || (navigator.maxTouchPoints > 0 && window.innerWidth < 900);
  const wasPortrait = isPortrait;
  setupLayout();
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = (W * scale) + 'px';
  canvas.style.height = (H * scale) + 'px';
}
window.addEventListener('resize', resize);

// Initial layout (before game object exists, skip re-clamp)
const game = {}; // placeholder so setupLayout guard works
setupLayout();
resize();

// ===== PAUSE ON TAB HIDDEN =====
let gamePaused = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    gamePaused = true;
    if (crazySdk) try { crazySdk.game.gameplayStop(); } catch(e) {}
  } else {
    gamePaused = false;
    if (crazySdk) try { crazySdk.game.gameplayStart(); } catch(e) {}
    lastTime = performance.now();
  }
});

// ===== FULLSCREEN =====
document.getElementById('btn-fullscreen').addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
});

// ===== SOUND SYSTEM =====
let soundMuted = false;
const Sound = {
  ctx: null,
  musicGain: null,
  musicOscs: [],
  init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.04;
    this.musicGain.connect(this.ctx.destination);
  },
  play(freq, dur, type = 'square', vol = 0.08) {
    if (!this.ctx || soundMuted) return;
    try {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, this.ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(Math.max(freq * 0.3, 20), this.ctx.currentTime + dur);
      g.gain.setValueAtTime(vol, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch(e) {}
  },
  shoot(tier) { this.play(400 + tier * 100, 0.06, 'square', 0.03); },
  merge() { this.play(500, 0.12, 'sine', 0.1); setTimeout(() => this.play(900, 0.15, 'sine', 0.08), 60); },
  kill() { this.play(180, 0.1, 'sawtooth', 0.05); },
  hit() { this.play(120, 0.04, 'square', 0.02); },
  waveComplete() { this.play(500, 0.1, 'sine', 0.07); setTimeout(() => this.play(700, 0.12, 'sine', 0.05), 80); setTimeout(() => this.play(900, 0.15, 'sine', 0.05), 160); },
  gameOver() { this.play(300, 0.3, 'sawtooth', 0.07); setTimeout(() => this.play(180, 0.4, 'sawtooth', 0.05), 200); },
  buy() { this.play(700, 0.06, 'sine', 0.05); this.play(1000, 0.08, 'sine', 0.04); },
  levelUp() { for (let i = 0; i < 4; i++) setTimeout(() => this.play(500 + i * 200, 0.15, 'sine', 0.07), i * 80); },
  newRecord() { for (let i = 0; i < 6; i++) setTimeout(() => this.play(400 + i * 100, 0.2, 'sine', 0.09), i * 100); },

  musicPlaying: false,
  startMusic() {
    if (!this.ctx || this.musicPlaying || soundMuted) return;
    this.musicPlaying = true;
    this._playMusicLoop();
  },
  stopMusic() {
    this.musicPlaying = false;
    this.musicOscs.forEach(o => { try { o.stop(); } catch(e) {} });
    this.musicOscs = [];
  },
  _playMusicLoop() {
    if (!this.musicPlaying || !this.ctx || soundMuted) return;
    const now = this.ctx.currentTime;
    const notes = [130.81, 164.81, 196.00, 261.63];
    const dur = 4.0;
    notes.forEach((freq, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.015, now + 0.5);
      g.gain.linearRampToValueAtTime(0.015, now + dur - 0.5);
      g.gain.linearRampToValueAtTime(0, now + dur);
      o.connect(g); g.connect(this.musicGain);
      o.start(now); o.stop(now + dur);
      this.musicOscs.push(o);
    });
    const bass = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bass.type = 'triangle'; bass.frequency.value = 65.41;
    bg.gain.setValueAtTime(0, now);
    bg.gain.linearRampToValueAtTime(0.03, now + 0.3);
    bg.gain.linearRampToValueAtTime(0.03, now + dur - 0.3);
    bg.gain.linearRampToValueAtTime(0, now + dur);
    bass.connect(bg); bg.connect(this.musicGain);
    bass.start(now); bass.stop(now + dur);
    this.musicOscs.push(bass);
    setTimeout(() => {
      this.musicOscs = [];
      if (this.musicPlaying) this._playMusicLoop();
    }, dur * 1000 - 100);
  }
};

// Mute button
const btnMute = document.getElementById('btn-mute');
btnMute.addEventListener('click', () => {
  soundMuted = !soundMuted;
  btnMute.innerHTML = soundMuted ? '&#x1f507;' : '&#x1f50a;';
  if (soundMuted) Sound.stopMusic();
  else if (game.state === 'playing') Sound.startMusic();
});

// ===== CONFIG =====
const MAX_TIER = 10;
const TIER_COLORS = ['#ff4444','#ff8800','#ffcc00','#44dd44','#44dddd','#4488ff','#8844ff','#ff44cc','#ffaa00','#ffffff'];
const TIER_NAMES = ['Pea Shooter','Slingshot','Crossbow','Cannon','Laser Gun','Rocket Launcher','Lightning Tower','Plasma Cannon','Black Hole Gun','Sigma Beam'];

const STREAK_LABELS = [
  { min: 3, text: 'TRIPLE KILL!', color: '#ffcc00', size: 22 },
  { min: 5, text: 'MEGA KILL!', color: '#ff8800', size: 26 },
  { min: 8, text: 'ULTRA KILL!', color: '#ff4444', size: 30 },
  { min: 12, text: 'MONSTER KILL!', color: '#ff00ff', size: 34 },
  { min: 20, text: 'GODLIKE!', color: '#ffffff', size: 40 }
];

// ===== PARTICLES =====
const particles = [];
function emitParticles(x, y, count, color, speed = 3, life = 0.5) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = (Math.random() * 0.5 + 0.5) * speed;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life + Math.random() * 0.3, maxLife: life + 0.3, color, size: Math.random() * 3 + 1 });
  }
}
const floatingTexts = [];
function addFloatingText(x, y, text, color, size = 16) {
  floatingTexts.push({ x, y, text, color, size, life: 1.2, vy: -1.5 });
}
const shake = { x: 0, y: 0, intensity: 0, duration: 0 };
function addShake(i, d) { shake.intensity = Math.max(shake.intensity, i); shake.duration = Math.max(shake.duration, d); }

let screenFlash = { color: '', alpha: 0 };
function flashScreen(color, alpha = 0.3) { screenFlash.color = color; screenFlash.alpha = alpha; }

// ===== LEVEL-UP PERKS =====
const PERK_POOL = [
  { id: 'dmgUp', name: 'DAMAGE +20%', desc: 'All weapons deal more damage', icon: '!', color: '#ff4444', apply() { game.runPerks.damage = (game.runPerks.damage || 1) * 1.2; } },
  { id: 'spdUp', name: 'FIRE RATE +15%', desc: 'Weapons shoot faster', icon: '>', color: '#ff8800', apply() { game.runPerks.fireRate = (game.runPerks.fireRate || 1) * 0.85; } },
  { id: 'hpUp', name: 'MAX HP +30', desc: 'Increase maximum health', icon: '+', color: '#44dd44', apply() { game.maxHp += 30; game.hp = Math.min(game.hp + 30, game.maxHp); } },
  { id: 'heal', name: 'HEAL 40%', desc: 'Restore 40% of max HP', icon: 'H', color: '#44ff88', apply() { game.hp = Math.min(game.hp + Math.ceil(game.maxHp * 0.4), game.maxHp); } },
  { id: 'coinUp', name: 'COINS +25%', desc: 'Enemies drop more coins', icon: '$', color: '#ffcc00', apply() { game.runPerks.coins = (game.runPerks.coins || 1) * 1.25; } },
  { id: 'projSpd', name: 'PROJ SPEED +30%', desc: 'Bullets fly faster', icon: '~', color: '#44dddd', apply() { game.runPerks.projSpeed = (game.runPerks.projSpeed || 1) * 1.3; } },
  { id: 'freeWeapon', name: 'FREE WEAPON', desc: 'Spawn a free weapon', icon: 'W', color: '#8844ff', apply() { spawnWeapon(); } },
  { id: 'freeUpgrade', name: 'FREE MERGE', desc: 'Auto-merge two lowest', icon: 'M', color: '#ff44cc', apply() { autoMergeLowest(); } },
  { id: 'xpUp', name: 'XP +30%', desc: 'Earn more XP this run', icon: 'X', color: '#88aaff', apply() { game.runPerks.xp = (game.runPerks.xp || 1) * 1.3; } },
  { id: 'critChance', name: 'CRIT +10%', desc: 'Chance to deal 3x damage', icon: 'C', color: '#ff3333', apply() { game.runPerks.crit = (game.runPerks.crit || 0) + 0.1; } },
];
function getRandomPerks(n) { return [...PERK_POOL].sort(() => Math.random() - 0.5).slice(0, n); }
function autoMergeLowest() {
  const w = [];
  for (let i = 0; i < game.grid.length; i++) if (game.grid[i]) w.push({ idx: i, tier: game.grid[i].tier });
  w.sort((a, b) => a.tier - b.tier);
  for (let i = 0; i < w.length - 1; i++) {
    if (w[i].tier === w[i+1].tier && w[i].tier < MAX_TIER - 1) { tryMerge(w[i].idx, w[i+1].idx); return; }
  }
  spawnWeapon();
}

// ===== GAME STATE =====
Object.assign(game, {
  state: 'playing', hp: 100, maxHp: 100,
  coins: 0, xp: 0, totalXp: 0,
  wave: 0, highestWave: 0,
  combo: 0, comboTimer: 0, maxCombo: 0, lastStreakShown: 0,
  spawnTimer: 0, spawnInterval: 2500, weaponCost: 5,
  totalKills: 0, runKills: 0, damageDealt: 0, coinsEarned: 0, runTime: 0,
  upgrades: { damage: 0, fireRate: 0, maxHp: 0, coinBonus: 0, spawnSpeed: 0, startTier: 0 },
  prestigeLevel: 0,
  runPerks: {}, perkChoices: [],
  grid: new Array(GRID_COLS * GRID_ROWS).fill(null),
  enemies: [], projectiles: [],
  waveEnemies: 0, waveEnemiesSpawned: 0, waveSpawnTimer: 0,
  betweenWaves: false, betweenWaveTimer: 0, selected: -1,
  tutStep: 0, introTimer: 0,
  lastDailyReward: 0, dailyStreak: 0,
  isNewRecord: false, hasPlayed: false,
  reviveUsed: false,
});

// ===== LEADERBOARD =====
function getLeaderboard() {
  try { return JSON.parse(localStorage.getItem('msLB') || '[]'); } catch(e) { return []; }
}
function saveToLeaderboard() {
  const lb = getLeaderboard();
  const m = Math.floor(game.runTime / 60), s = Math.floor(game.runTime % 60);
  lb.push({ wave: game.wave, kills: game.runKills, time: m + ':' + (s < 10 ? '0' : '') + s, date: Date.now() });
  lb.sort((a, b) => b.wave - a.wave || b.kills - a.kills);
  lb.splice(10);
  localStorage.setItem('msLB', JSON.stringify(lb));
}

// ===== SHARE SCORE =====
function shareScore() {
  const text = 'I reached Wave ' + game.wave + ' with ' + game.runKills + ' kills in Merge Survivors: Brainrot Edition!';
  if (navigator.share) {
    navigator.share({ title: 'Merge Survivors', text, url: location.href }).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text + ' ' + location.href).then(() => {
      addFloatingText(W / 2, H / 2, 'Copied to clipboard!', '#44ff44', 14);
    }).catch(() => {});
  }
}

// ===== SAVE/LOAD =====
function saveGame() {
  localStorage.setItem('mergeSurvivors', JSON.stringify({
    upgrades: game.upgrades, prestigeLevel: game.prestigeLevel,
    totalXp: game.totalXp, highestWave: game.highestWave,
    totalKills: game.totalKills, hasPlayed: game.hasPlayed,
    lastDailyReward: game.lastDailyReward, dailyStreak: game.dailyStreak
  }));
}
function loadGame() {
  try {
    const d = JSON.parse(localStorage.getItem('mergeSurvivors'));
    if (d) {
      Object.assign(game.upgrades, d.upgrades || {});
      game.prestigeLevel = d.prestigeLevel || 0;
      game.totalXp = d.totalXp || 0;
      game.highestWave = d.highestWave || 0;
      game.totalKills = d.totalKills || 0;
      game.hasPlayed = d.hasPlayed || false;
      game.lastDailyReward = d.lastDailyReward || 0;
      game.dailyStreak = d.dailyStreak || 0;
    }
  } catch(e) {}
}

// ===== DAILY REWARD =====
function checkDailyReward() {
  const now = Date.now(), oneDay = 86400000;
  if (now - game.lastDailyReward > oneDay) {
    if (now - game.lastDailyReward > oneDay * 2) game.dailyStreak = 0;
    game.dailyStreak++;
    const reward = 20 + game.dailyStreak * 15;
    game.totalXp += reward;
    game.lastDailyReward = now;
    saveGame();
    return { reward, streak: game.dailyStreak };
  }
  return null;
}

// ===== UPGRADES =====
const UPGRADES = [
  { key: 'damage', name: 'DAMAGE', desc: '+10% weapon damage', baseCost: 25, maxLevel: 20, icon: '!' },
  { key: 'fireRate', name: 'FIRE RATE', desc: '+8% attack speed', baseCost: 35, maxLevel: 15, icon: '>' },
  { key: 'maxHp', name: 'MAX HP', desc: '+20 max HP', baseCost: 20, maxLevel: 20, icon: '+' },
  { key: 'coinBonus', name: 'COIN BONUS', desc: '+12% coins', baseCost: 40, maxLevel: 15, icon: '$' },
  { key: 'spawnSpeed', name: 'SPAWN SPEED', desc: 'Weapons spawn faster', baseCost: 40, maxLevel: 15, icon: '*' },
  { key: 'startTier', name: 'START TIER', desc: 'Start with higher tier', baseCost: 150, maxLevel: 3, icon: '^' }
];
function getUpgradeCost(u) { return Math.floor(u.baseCost * Math.pow(1.4, game.upgrades[u.key])); }

// ===== WEAPON STATS =====
function getWeaponDamage(tier) {
  const base = Math.pow(2.2, tier) * 2.5;
  const perm = 1 + game.upgrades.damage * 0.1;
  const prest = 1 + game.prestigeLevel * 0.5;
  const perk = game.runPerks.damage || 1;
  let d = Math.ceil(base * perm * prest * perk);
  if (Math.random() < (game.runPerks.crit || 0)) { d *= 3; }
  return d;
}
function getWeaponFireRate(tier) {
  return Math.max(150, (800 - tier * 50) * (1 - game.upgrades.fireRate * 0.08) * (game.runPerks.fireRate || 1));
}

// ===== ENEMY SCALING =====
function getDiffMult(w) {
  if (w <= 5) return 1 + (w-1) * 0.1;
  if (w <= 15) return 1.4 + (w-5) * 0.25;
  if (w <= 25) return 3.9 + (w-15) * 0.5;
  return 8.9 + (w-25) * 1.0;
}
function getSpdMult(w) {
  if (w <= 5) return 1.0;
  if (w <= 15) return 1.0 + (w-5) * 0.05;
  if (w <= 25) return 1.5 + (w-15) * 0.08;
  return 2.3 + (w-25) * 0.06;
}
function getEnemyHp(hp, w) { return Math.ceil(hp * getDiffMult(w)); }
function getEnemySpeed(s, w) { return s * getSpdMult(w); }
function getEnemyReward(r, w) {
  return Math.ceil(r * (1 + game.upgrades.coinBonus * 0.12) * (1 + game.prestigeLevel * 0.25)
    * (1 + game.combo * 0.1) * (game.runPerks.coins || 1) * (1 + (w-1) * 0.12));
}

// typeIdx determines visual shape (0=circle, 1=triangle, 2=square, 3=diamond, 4=star)
const ENEMY_TYPES = [
  { name: 'Skibidi Scout', hp: 5, speed: 0.35, reward: 2, color: '#ff5555', size: 12 },
  { name: 'Rizz Runner', hp: 3, speed: 0.7, reward: 3, color: '#ff9944', size: 10 },
  { name: 'Ohio Brute', hp: 18, speed: 0.22, reward: 6, color: '#cc3333', size: 18 },
  { name: 'Gyatt Tank', hp: 45, speed: 0.16, reward: 12, color: '#aa2222', size: 22 },
  { name: 'Sigma Boss', hp: 120, speed: 0.12, reward: 50, color: '#ff00ff', size: 28 }
];

// ===== GRID =====
function gridToScreen(c, r) { return { x: GRID_X + c * (CELL+GAP) + CELL/2, y: GRID_Y + r * (CELL+GAP) + CELL/2 }; }
function screenToGrid(sx, sy) {
  const c = Math.floor((sx - GRID_X) / (CELL+GAP));
  const r = Math.floor((sy - GRID_Y) / (CELL+GAP));
  if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return -1;
  const cx = GRID_X + c * (CELL+GAP), cy = GRID_Y + r * (CELL+GAP);
  if (sx < cx || sx > cx + CELL || sy < cy || sy > cy + CELL) return -1;
  return r * GRID_COLS + c;
}
function findEmptyCell() {
  const e = []; for (let i = 0; i < game.grid.length; i++) if (!game.grid[i]) e.push(i);
  return e.length ? e[Math.floor(Math.random() * e.length)] : -1;
}
function spawnWeapon(tier = null) {
  const c = findEmptyCell(); if (c === -1) return false;
  const t = tier !== null ? tier : Math.min(game.upgrades.startTier, MAX_TIER - 1);
  game.grid[c] = { tier: t, lastShot: 0, mergeAnim: 0 };
  const p = gridToScreen(c % GRID_COLS, Math.floor(c / GRID_COLS));
  emitParticles(p.x, p.y, 8, TIER_COLORS[t], 2, 0.3);
  return true;
}
function tryMerge(i1, i2) {
  const w1 = game.grid[i1], w2 = game.grid[i2];
  if (!w1 || !w2 || i1 === i2 || w1.tier !== w2.tier || w1.tier >= MAX_TIER - 1) return false;
  game.grid[i1] = { tier: w1.tier + 1, lastShot: 0, mergeAnim: 1 };
  game.grid[i2] = null;
  const p = gridToScreen(i1 % GRID_COLS, Math.floor(i1 / GRID_COLS));
  emitParticles(p.x, p.y, 25, TIER_COLORS[w1.tier + 1], 5, 0.6);
  addFloatingText(p.x, p.y - 25, TIER_NAMES[w1.tier + 1] + '!', TIER_COLORS[w1.tier + 1], 16);
  addShake(5, 0.2);
  flashScreen(TIER_COLORS[w1.tier + 1], 0.15);
  Sound.merge();
  return true;
}

// ===== WAVES =====
function startWave() {
  game.wave++; game.highestWave = Math.max(game.highestWave, game.wave);
  game.betweenWaves = false; game.lastStreakShown = 0;
  let label = 'WAVE ' + game.wave, color = '#fff', size = 20;
  if (game.wave % 10 === 0) { label = 'BOSS WAVE ' + game.wave + '!'; color = '#ff3333'; size = 28; addShake(8, 0.3); }
  else if (game.wave % 5 === 0) { label = 'MINI-BOSS ' + game.wave; color = '#ffaa00'; size = 24; addShake(5, 0.2); }
  else if (game.wave > 20) { label = 'WAVE ' + game.wave + ' - DANGER!'; color = '#ff6644'; size = 22; }
  addFloatingText(W / 2, 80, label, color, size);
  const w = game.wave;
  game.waveEnemies = Math.min(w <= 5 ? 2 + w : w <= 15 ? 7 + (w-5)*2 : 27 + (w-15)*3, 50);
  game.waveEnemiesSpawned = 0; game.waveSpawnTimer = 0;
}
function spawnEnemy() {
  const w = game.wave, roll = Math.random();
  let t = 0;
  if (w <= 3) t = 0;
  else if (w <= 7) t = roll < 0.6 ? 0 : 1;
  else if (w <= 14) t = roll < 0.4 ? 0 : roll < 0.7 ? 1 : 2;
  else if (w <= 24) t = roll < 0.25 ? 0 : roll < 0.45 ? 1 : roll < 0.7 ? 2 : 3;
  else t = roll < 0.15 ? 0 : roll < 0.3 ? 1 : roll < 0.55 ? 2 : roll < 0.8 ? 3 : 4;
  if (w % 10 === 0 && game.waveEnemiesSpawned === game.waveEnemies - 1) t = Math.min(4, Math.floor(w / 10));
  else if (w % 5 === 0 && game.waveEnemiesSpawned === game.waveEnemies - 1) t = Math.min(3, Math.floor(w / 5));
  const type = ENEMY_TYPES[t];
  game.enemies.push({
    x: 30 + Math.random() * (W - 60), y: -type.size,
    hp: getEnemyHp(type.hp, w), maxHp: getEnemyHp(type.hp, w),
    speed: getEnemySpeed(type.speed, w), reward: type.reward,
    color: type.color, size: type.size, typeIdx: t, hitFlash: 0
  });
}

// ===== COMBAT =====
function updateCombat(dt) {
  const now = performance.now();
  for (let i = 0; i < game.grid.length; i++) {
    const wp = game.grid[i]; if (!wp) continue;
    const pos = gridToScreen(i % GRID_COLS, Math.floor(i / GRID_COLS));
    if (now - wp.lastShot < getWeaponFireRate(wp.tier)) continue;
    let nearest = null, nd = Infinity;
    for (const e of game.enemies) { const d = Math.hypot(e.x - pos.x, e.y - pos.y); if (d < nd) { nearest = e; nd = d; } }
    if (!nearest) continue;
    wp.lastShot = now;
    const dx = nearest.x - pos.x, dy = nearest.y - pos.y, dist = Math.hypot(dx, dy);
    const spd = (8 + wp.tier * 0.8) * (game.runPerks.projSpeed || 1);
    game.projectiles.push({
      x: pos.x, y: pos.y, vx: (dx/dist)*spd, vy: (dy/dist)*spd,
      damage: getWeaponDamage(wp.tier), tier: wp.tier,
      color: TIER_COLORS[wp.tier], life: 2.5, size: 2.5 + wp.tier * 0.5
    });
    Sound.shoot(wp.tier);
  }
  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const p = game.projectiles[i]; p.x += p.vx; p.y += p.vy; p.life -= dt;
    if (p.life <= 0 || p.x < -20 || p.x > W+20 || p.y < -20 || p.y > H+20) { game.projectiles.splice(i, 1); continue; }
    for (let j = game.enemies.length - 1; j >= 0; j--) {
      const e = game.enemies[j];
      if (Math.hypot(p.x - e.x, p.y - e.y) < e.size + p.size) {
        e.hp -= p.damage; e.hitFlash = 0.1; game.damageDealt += p.damage;
        const isCrit = p.damage > Math.pow(2.2, p.tier) * 2.5 * 2;
        addFloatingText(e.x + (Math.random()-0.5)*10, e.y - e.size, isCrit ? 'CRIT '+p.damage : '-'+p.damage, isCrit ? '#ff3333' : '#ffff44', isCrit ? 15 : 10);
        emitParticles(p.x, p.y, 3, p.color, 2, 0.2);
        Sound.hit(); game.projectiles.splice(i, 1);
        if (e.hp <= 0) killEnemy(j);
        break;
      }
    }
  }
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i]; e.y += e.speed; e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.y > GRID_Y - 10) {
      const dmg = Math.ceil(e.maxHp * 0.08) + 3;
      game.hp -= dmg;
      addFloatingText(e.x, GRID_Y - 20, '-' + dmg + ' HP!', '#ff3333', 18);
      addShake(6, 0.2); flashScreen('#ff0000', 0.2);
      emitParticles(e.x, GRID_Y, 15, '#ff3333', 3, 0.4);
      game.enemies.splice(i, 1);
      if (game.hp <= 0) { game.hp = 0; gameOver(); return; }
    }
  }
  if (!game.betweenWaves && game.waveEnemiesSpawned < game.waveEnemies) {
    game.waveSpawnTimer -= dt;
    if (game.waveSpawnTimer <= 0) {
      spawnEnemy(); game.waveEnemiesSpawned++;
      game.waveSpawnTimer = game.wave <= 5 ? 2.5 : game.wave <= 15 ? Math.max(1.0, 2.5 - (game.wave-5)*0.15) : Math.max(0.35, 1.0 - (game.wave-15)*0.05);
    }
  }
  if (!game.betweenWaves && game.waveEnemiesSpawned >= game.waveEnemies && game.enemies.length === 0) {
    game.betweenWaves = true;
    game.betweenWaveTimer = game.wave <= 5 ? 3.5 : game.wave <= 15 ? 2.5 : 1.5;
    Sound.waveComplete();
    addFloatingText(W/2, BATTLE_H/2, 'WAVE '+game.wave+' CLEAR!', '#44ff44', 24);
    const heal = Math.ceil(game.maxHp * 0.08);
    game.hp = Math.min(game.hp + heal, game.maxHp);
    addFloatingText(W/2, BATTLE_H/2 + 30, '+'+heal+' HP', '#44ff88', 13);
    if (game.wave % 3 === 0) { game.perkChoices = getRandomPerks(3); game.state = 'levelup'; Sound.levelUp(); }
  }
  if (game.betweenWaves && game.state === 'playing') {
    game.betweenWaveTimer -= dt;
    if (game.betweenWaveTimer <= 0) startWave();
  }
  if (game.combo > 0) { game.comboTimer -= dt; if (game.comboTimer <= 0) game.combo = 0; }
  game.spawnTimer -= dt * 1000;
  if (game.spawnTimer <= 0) { game.spawnTimer = game.spawnInterval * (1 - game.upgrades.spawnSpeed * 0.05); spawnWeapon(); }
}

function killEnemy(idx) {
  const e = game.enemies[idx];
  const reward = getEnemyReward(e.reward, game.wave);
  const xpReward = Math.ceil(e.reward * 0.5 * (game.runPerks.xp || 1));
  game.coins += reward; game.xp += xpReward; game.coinsEarned += reward;
  game.runKills++; game.totalKills++;
  game.combo++; game.comboTimer = 2.5; game.maxCombo = Math.max(game.maxCombo, game.combo);

  emitParticles(e.x, e.y, 15 + e.typeIdx * 5, e.color, 4, 0.5);
  addFloatingText(e.x, e.y, '+' + reward, '#ffdd44', 12 + Math.min(game.combo, 8));

  for (let i = STREAK_LABELS.length - 1; i >= 0; i--) {
    if (game.combo >= STREAK_LABELS[i].min && game.lastStreakShown < STREAK_LABELS[i].min) {
      const sl = STREAK_LABELS[i];
      addFloatingText(W/2, BATTLE_H/2 - 40, sl.text, sl.color, sl.size);
      addShake(6 + i * 2, 0.2 + i * 0.05);
      flashScreen(sl.color, 0.2);
      game.lastStreakShown = sl.min;
      break;
    }
  }
  if (game.combo > 2) addFloatingText(e.x + 25, e.y - 10, 'x' + game.combo, '#ff44ff', 10 + game.combo);
  addShake(2 + e.typeIdx * 2, 0.1);
  Sound.kill();
  game.enemies.splice(idx, 1);
}

// ===== GAME STATE FUNCTIONS =====
function startGame() {
  game.state = 'playing'; game.maxHp = 100 + game.upgrades.maxHp * 20;
  game.hp = game.maxHp; game.coins = 0; game.xp = 0; game.wave = 0;
  game.combo = 0; game.comboTimer = 0; game.maxCombo = 0; game.lastStreakShown = 0;
  game.spawnTimer = 0; game.weaponCost = 5; game.runKills = 0;
  game.damageDealt = 0; game.coinsEarned = 0; game.runTime = 0;
  game.selected = -1; game.isNewRecord = false; game.reviveUsed = false;
  game.grid.fill(null); game.enemies.length = 0; game.projectiles.length = 0;
  game.betweenWaves = false; game.runPerks = {}; game.perkChoices = [];
  particles.length = 0; floatingTexts.length = 0;
  for (let i = 0; i < 5; i++) spawnWeapon();
  if (!game.hasPlayed) { game.tutStep = 0; game.introTimer = 3.5; }
  else game.tutStep = -1;
  startWave();
  Sound.startMusic();
  if (crazySdk) try { crazySdk.game.gameplayStart(); } catch(e) {}
}

function gameOver() {
  game.state = 'gameover';
  game.totalXp += game.xp;
  game.isNewRecord = game.wave > 1 && game.wave >= game.highestWave;
  game.hasPlayed = true;
  if (game.isNewRecord) Sound.newRecord(); else Sound.gameOver();
  addShake(10, 0.5); flashScreen('#ff0000', 0.4);
  Sound.stopMusic();
  saveGame();
  saveToLeaderboard();
  if (crazySdk) try { crazySdk.game.gameplayStop(); } catch(e) {}
}

function revivePlayer() {
  game.reviveUsed = true;
  game.hp = Math.ceil(game.maxHp * 0.5);
  game.state = 'playing';
  game.enemies.length = 0;
  game.betweenWaves = true;
  game.betweenWaveTimer = 3.0;
  addFloatingText(W/2, BATTLE_H/2, 'REVIVED!', '#44ff44', 28);
  flashScreen('#44ff44', 0.3);
  Sound.startMusic();
}

// ===== INPUT =====
let mouseX = 0, mouseY = 0, hoverCell = -1;
function getCanvasPos(e) {
  const r = canvas.getBoundingClientRect();
  const cx = e.touches ? e.touches[0].clientX : e.clientX;
  const cy = e.touches ? e.touches[0].clientY : e.clientY;
  return { x: (cx - r.left) * (W / r.width), y: (cy - r.top) * (H / r.height) };
}

// Portrait buy button bounds (computed at draw time, stored for hit-testing)
let buyBtnRect = { x: 0, y: 0, w: 130, h: 44 };

function handleClick(e) {
  e.preventDefault();
  const pos = getCanvasPos(e); const mx = pos.x, my = pos.y;
  if (!Sound.ctx) Sound.init();

  if (game.state === 'levelup') {
    for (let i = 0; i < game.perkChoices.length; i++) {
      const bx = W/2 - 160, by = 200 + i * 100, bw = 320, bh = 80;
      if (mx > bx && mx < bx+bw && my > by && my < by+bh) {
        game.perkChoices[i].apply(); game.state = 'playing'; Sound.buy(); return;
      }
    }
    return;
  }

  if (game.state === 'gameover') {
    let btnY = 380;
    // Revive
    if (!game.reviveUsed && mx > W/2-120 && mx < W/2+120 && my > btnY && my < btnY+40) {
      showRewardedAd(() => revivePlayer()); return;
    }
    if (!game.reviveUsed) btnY += 50;
    // 2x XP
    if (mx > W/2-120 && mx < W/2+120 && my > btnY && my < btnY+40) {
      showRewardedAd(() => {
        game.totalXp += game.xp;
        addFloatingText(W/2, 300, '+' + game.xp + ' BONUS XP!', '#ffaa00', 20);
        saveGame();
      });
      return;
    }
    btnY += 50;
    // Share
    if (mx > W/2-120 && mx < W/2+120 && my > btnY && my < btnY+40) { shareScore(); return; }
    btnY += 50;
    // Upgrades
    if (mx > W/2-120 && mx < W/2+120 && my > btnY && my < btnY+40) { game.state = 'upgrades'; return; }
    btnY += 50;
    // Play again
    if (mx > W/2-120 && mx < W/2+120 && my > btnY && my < btnY+40) {
      showInterstitialAd().then(() => startGame()); return;
    }
    return;
  }

  if (game.state === 'upgrades') {
    if (mx > 20 && mx < 140 && my > 20 && my < 55) {
      showInterstitialAd().then(() => startGame()); return;
    }
    if (game.highestWave >= 25 && mx > W/2-120 && mx < W/2+120 && my > H-70 && my < H-30) {
      game.prestigeLevel++; game.totalXp = 0;
      Object.keys(game.upgrades).forEach(k => game.upgrades[k] = 0);
      saveGame(); Sound.levelUp(); return;
    }
    UPGRADES.forEach((upg, i) => {
      const uy = 90 + i * 70;
      if (mx > 60 && mx < W - 60 && my > uy && my < uy + 55) {
        const cost = getUpgradeCost(upg);
        if (game.totalXp >= cost && game.upgrades[upg.key] < upg.maxLevel) {
          game.totalXp -= cost; game.upgrades[upg.key]++; Sound.buy(); saveGame();
        }
      }
    });
    return;
  }

  if (game.state === 'playing') {
    if (game.tutStep >= 0 && game.tutStep <= 0 && game.introTimer > 0) return;
    if (game.tutStep === 3) { game.tutStep = -1; game.hasPlayed = true; saveGame(); return; }
    // Buy button
    if (mx > buyBtnRect.x && mx < buyBtnRect.x + buyBtnRect.w &&
        my > buyBtnRect.y && my < buyBtnRect.y + buyBtnRect.h) {
      if (game.coins >= game.weaponCost && findEmptyCell() >= 0) {
        if (spawnWeapon()) { game.coins -= game.weaponCost; game.weaponCost = Math.floor(game.weaponCost * 1.25); Sound.buy(); }
      }
      return;
    }
    // Grid
    const ci = screenToGrid(mx, my);
    if (ci >= 0) {
      if (game.selected >= 0 && game.selected !== ci) {
        if (tryMerge(game.selected, ci)) { game.selected = -1; if (game.tutStep === 2) game.tutStep = 3; }
        else if (game.grid[ci]) game.selected = ci;
        else game.selected = -1;
      } else if (game.grid[ci]) {
        game.selected = (game.selected === ci) ? -1 : ci;
        if (game.tutStep === 1 && game.selected >= 0) game.tutStep = 2;
      } else game.selected = -1;
    } else game.selected = -1;
  }
}

function handleMove(e) {
  const p = getCanvasPos(e); mouseX = p.x; mouseY = p.y;
  hoverCell = screenToGrid(mouseX, mouseY);
}

canvas.addEventListener('mousedown', handleClick);
canvas.addEventListener('mousemove', handleMove);
canvas.addEventListener('touchstart', handleClick, { passive: false });
canvas.addEventListener('touchmove', (e) => { e.preventDefault(); handleMove(e); }, { passive: false });

// ===== ENEMY DRAWING (shape varies by type) =====
function drawEnemyShape(ctx, e) {
  const x = e.x, y = e.y, r = e.size;
  ctx.beginPath();
  switch (e.typeIdx) {
    case 0: // Scout — circle
      ctx.arc(x, y, r, 0, Math.PI * 2);
      break;
    case 1: // Runner — downward triangle (fast, pointy)
      ctx.moveTo(x, y + r);
      ctx.lineTo(x - r * 0.87, y - r * 0.5);
      ctx.lineTo(x + r * 0.87, y - r * 0.5);
      ctx.closePath();
      break;
    case 2: // Brute — square
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case 3: { // Tank — diamond
      const s = r * 1.1;
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s, y);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s, y);
      ctx.closePath();
      break;
    }
    case 4: { // Boss — 6-point star
      for (let p = 0; p < 6; p++) {
        const a1 = (p * 60 - 90) * Math.PI / 180;
        const a2 = (p * 60 - 60) * Math.PI / 180;
        ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r + y - (Math.sin(a1) * r - 0));
        // Use simple star approach
      }
      // Recompute as proper star
      ctx.closePath();
      ctx.beginPath();
      for (let p = 0; p < 6; p++) {
        const outer = (p * 60 - 90) * Math.PI / 180;
        const inner = (p * 60 - 60) * Math.PI / 180;
        if (p === 0) ctx.moveTo(x + Math.cos(outer) * r, y + Math.sin(outer) * r);
        else ctx.lineTo(x + Math.cos(outer) * r, y + Math.sin(outer) * r);
        ctx.lineTo(x + Math.cos(inner) * r * 0.5, y + Math.sin(inner) * r * 0.5);
      }
      ctx.closePath();
      break;
    }
    default:
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

// ===== RENDERING =====
function drawBattleArea() {
  const g = ctx.createLinearGradient(0, 0, 0, BATTLE_H);
  g.addColorStop(0, '#080820'); g.addColorStop(1, '#0a0a1a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, BATTLE_H);
  ctx.strokeStyle = '#0e0e28'; ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, BATTLE_H); ctx.stroke(); }
  for (let y = 0; y < BATTLE_H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = '#ff333355'; ctx.lineWidth = 2; ctx.setLineDash([8, 4]);
  ctx.beginPath(); ctx.moveTo(0, GRID_Y-12); ctx.lineTo(W, GRID_Y-12); ctx.stroke(); ctx.setLineDash([]);
}

function drawEnemies() {
  for (const e of game.enemies) {
    ctx.save();
    ctx.shadowColor = e.color; ctx.shadowBlur = 8;
    ctx.fillStyle = e.hitFlash > 0 ? '#fff' : e.color;
    drawEnemyShape(ctx, e);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Eyes (for circle and square types)
    if (e.typeIdx !== 1) {
      ctx.fillStyle = '#000';
      const eo = e.size * 0.3;
      ctx.beginPath();
      ctx.arc(e.x - eo, e.y - eo * 0.4, e.size * 0.15, 0, Math.PI * 2);
      ctx.arc(e.x + eo, e.y - eo * 0.4, e.size * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    // HP bar
    if (e.hp < e.maxHp) {
      const bw = e.size*2, bx = e.x-bw/2, by = e.y-e.size-7;
      ctx.fillStyle = '#222'; ctx.fillRect(bx, by, bw, 3);
      ctx.fillStyle = e.hp > e.maxHp*0.3 ? '#44ff44' : '#ff4444';
      ctx.fillRect(bx, by, bw*(e.hp/e.maxHp), 3);
    }
    ctx.restore();
  }
}

function drawProjectiles() {
  for (const p of game.projectiles) {
    ctx.save(); ctx.shadowColor = p.color; ctx.shadowBlur = 6; ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill();
    ctx.globalAlpha = 0.3;
    ctx.beginPath(); ctx.arc(p.x-p.vx*0.4, p.y-p.vy*0.4, p.size*0.6, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }
}

function drawGrid() {
  ctx.fillStyle = '#0b0b1e'; ctx.fillRect(0, GRID_Y-12, W, H-GRID_Y+12);
  ctx.fillStyle = '#1a1a40'; ctx.fillRect(0, GRID_Y-12, W, 3);
  for (let r = 0; r < GRID_ROWS; r++) for (let c = 0; c < GRID_COLS; c++) {
    const idx = r*GRID_COLS+c, x = GRID_X+c*(CELL+GAP), y = GRID_Y+r*(CELL+GAP);
    const wp = game.grid[idx];
    ctx.fillStyle = idx === game.selected ? '#2a2a55' : idx === hoverCell ? '#1a1a3a' : '#121230';
    ctx.fillRect(x, y, CELL, CELL);
    ctx.strokeStyle = idx === game.selected ? '#6666ff' : idx === hoverCell && wp ? '#333366' : '#1a1a3a';
    ctx.lineWidth = idx === game.selected ? 2 : 1; ctx.strokeRect(x, y, CELL, CELL);
    if (game.selected >= 0 && wp && idx !== game.selected) {
      const sw = game.grid[game.selected];
      if (sw && wp.tier === sw.tier && wp.tier < MAX_TIER-1) {
        ctx.strokeStyle = '#44ff4488'; ctx.lineWidth = 2; ctx.strokeRect(x, y, CELL, CELL);
      }
    }
    if (!wp) continue;
    let sc = 1; if (wp.mergeAnim > 0) { sc = 1 + wp.mergeAnim * 0.5; wp.mergeAnim = Math.max(0, wp.mergeAnim - 0.04); }
    ctx.save(); ctx.translate(x+CELL/2, y+CELL/2); ctx.scale(sc, sc);
    ctx.shadowColor = TIER_COLORS[wp.tier]; ctx.shadowBlur = 6+wp.tier*2; ctx.fillStyle = TIER_COLORS[wp.tier];
    if (wp.tier < 3) { ctx.beginPath(); ctx.arc(0, 0, CELL*0.3, 0, Math.PI*2); ctx.fill(); }
    else if (wp.tier < 6) { const s = CELL*0.3; ctx.beginPath(); ctx.moveTo(0,-s); ctx.lineTo(s,0); ctx.lineTo(0,s); ctx.lineTo(-s,0); ctx.closePath(); ctx.fill(); }
    else if (wp.tier < 9) {
      const s = CELL*0.32; ctx.beginPath();
      for (let p = 0; p < 5; p++) { const a = (p*72-90)*Math.PI/180, a2 = ((p*72+36)-90)*Math.PI/180; ctx.lineTo(Math.cos(a)*s, Math.sin(a)*s); ctx.lineTo(Math.cos(a2)*s*0.5, Math.sin(a2)*s*0.5); }
      ctx.closePath(); ctx.fill();
    } else {
      const pl = 1+Math.sin(performance.now()*0.005)*0.15;
      ctx.beginPath(); ctx.arc(0, 0, CELL*0.32*pl, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#fff8'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.shadowBlur = 0; ctx.fillStyle = wp.tier >= 7 ? '#000' : '#fff';
    ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(wp.tier+1, 0, 1); ctx.restore();
  }
}

function drawHUD() {
  ctx.save();
  if (isPortrait) {
    // Compact portrait HUD — everything fits in 480px width
    const hpW = W - 24, hpH = 18, hpX = 12, hpY = 8;
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(hpX, hpY, hpW, hpH);
    const hpR = game.hp / game.maxHp;
    ctx.fillStyle = hpR > 0.5 ? '#44cc44' : hpR > 0.25 ? '#ccaa22' : '#cc3333';
    ctx.fillRect(hpX, hpY, hpW * hpR, hpH);
    ctx.strokeStyle = '#333'; ctx.strokeRect(hpX, hpY, hpW, hpH);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('HP '+game.hp+'/'+game.maxHp, hpX+hpW/2, hpY+hpH/2);
    if (hpR < 0.25 && Math.sin(performance.now()*0.008) > 0) { ctx.fillStyle = '#ff000015'; ctx.fillRect(0, 0, W, BATTLE_H); }

    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = 'bold 13px monospace'; ctx.fillStyle = '#fff'; ctx.fillText('WAVE '+game.wave, 12, 32);
    ctx.fillStyle = '#ffdd44'; ctx.fillText('$'+game.coins, 90, 32);
    ctx.fillStyle = '#88aaff'; ctx.font = '11px monospace'; ctx.fillText('XP '+game.xp, 180, 34);
    if (game.combo > 2) {
      ctx.font = 'bold '+(14+game.combo)+'px monospace'; ctx.fillStyle = '#ff44ff'; ctx.textAlign = 'right';
      ctx.shadowColor = '#ff44ff'; ctx.shadowBlur = 6; ctx.fillText('x'+game.combo, W-8, 30); ctx.shadowBlur = 0;
    }

    // Buy button — above grid, right side
    const bx = GRID_X + GRID_W + 8, by = GRID_Y + 4, bw = W - bx - 8, bh = 40;
    buyBtnRect = { x: bx, y: by, w: bw, h: bh };
    const canBuy = game.coins >= game.weaponCost && findEmptyCell() >= 0;
    ctx.textAlign = 'center';
    ctx.fillStyle = canBuy ? '#1a2a1a' : '#121218'; ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = canBuy ? '#44cc44' : '#2a2a2a'; ctx.lineWidth = canBuy ? 2 : 1; ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = canBuy ? '#44ff44' : '#555'; ctx.font = 'bold 10px monospace'; ctx.fillText('BUY', bx+bw/2, by+13);
    ctx.fillStyle = '#ffdd44'; ctx.font = 'bold 11px monospace'; ctx.fillText('$'+game.weaponCost, bx+bw/2, by+28);

    // Selected info
    if (game.selected >= 0 && game.grid[game.selected]) {
      const sw = game.grid[game.selected];
      const ix = bx, iy = by + bh + 6;
      ctx.fillStyle = '#111128'; ctx.fillRect(ix, iy, bw, 50);
      ctx.strokeStyle = TIER_COLORS[sw.tier]; ctx.lineWidth = 1; ctx.strokeRect(ix, iy, bw, 50);
      ctx.fillStyle = TIER_COLORS[sw.tier]; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText(TIER_NAMES[sw.tier], ix+bw/2, iy+14);
      ctx.fillStyle = '#aaa'; ctx.font = '9px monospace';
      ctx.fillText('DMG:'+getWeaponDamage(sw.tier), ix+bw/2, iy+28);
    }
  } else {
    // Landscape HUD (original layout)
    const hpW = 200, hpH = 20, hpX = 12, hpY = 10;
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(hpX, hpY, hpW, hpH);
    const hpR = game.hp / game.maxHp;
    ctx.fillStyle = hpR > 0.5 ? '#44cc44' : hpR > 0.25 ? '#ccaa22' : '#cc3333';
    ctx.fillRect(hpX, hpY, hpW*hpR, hpH);
    ctx.strokeStyle = '#333'; ctx.strokeRect(hpX, hpY, hpW, hpH);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('HP '+game.hp+'/'+game.maxHp, hpX+hpW/2, hpY+hpH/2);
    if (hpR < 0.25 && Math.sin(performance.now()*0.008) > 0) { ctx.fillStyle = '#ff000015'; ctx.fillRect(0, 0, W, BATTLE_H); }

    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = 'bold 15px monospace'; ctx.fillStyle = '#fff'; ctx.fillText('WAVE '+game.wave, 12, 38);
    ctx.fillStyle = '#ffdd44'; ctx.fillText('$ '+game.coins, 12, 56);
    ctx.fillStyle = '#88aaff'; ctx.font = '12px monospace'; ctx.fillText('XP '+game.xp, 12, 74);
    const m = Math.floor(game.runTime/60), s = Math.floor(game.runTime%60);
    ctx.fillStyle = '#444'; ctx.font = '10px monospace'; ctx.fillText(m+':'+(s<10?'0':'')+s, 12, 90);

    if (game.combo > 2) {
      const cs = Math.min(32, 16+game.combo*1.5);
      ctx.font = 'bold '+cs+'px monospace'; ctx.fillStyle = '#ff44ff'; ctx.textAlign = 'right';
      ctx.shadowColor = '#ff44ff'; ctx.shadowBlur = 8; ctx.fillText('x'+game.combo, W-12, 18); ctx.shadowBlur = 0;
    }
    if (game.prestigeLevel > 0) {
      ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#ffaa00'; ctx.textAlign = 'right';
      ctx.fillText('P'+game.prestigeLevel+' x'+(1+game.prestigeLevel*0.5).toFixed(1), W-12, 40);
    }
    const wtp = 3 - (game.wave % 3);
    ctx.font = '10px monospace'; ctx.fillStyle = '#555'; ctx.textAlign = 'right';
    ctx.fillText('Perk in '+wtp+' wave'+(wtp!==1?'s':''), W-12, 56);

    // Buy button
    const px = GRID_X+GRID_W+15, canBuy = game.coins >= game.weaponCost && findEmptyCell() >= 0;
    buyBtnRect = { x: px, y: GRID_Y, w: 130, h: 44 };
    ctx.fillStyle = canBuy ? '#1a2a1a' : '#121218'; ctx.fillRect(px, GRID_Y, 130, 44);
    ctx.strokeStyle = canBuy ? '#44cc44' : '#2a2a2a'; ctx.lineWidth = canBuy ? 2 : 1; ctx.strokeRect(px, GRID_Y, 130, 44);
    ctx.fillStyle = canBuy ? '#44ff44' : '#555'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
    ctx.fillText('BUY WEAPON', px+65, GRID_Y+16);
    ctx.fillStyle = '#ffdd44'; ctx.font = 'bold 12px monospace'; ctx.fillText('$'+game.weaponCost, px+65, GRID_Y+33);
    const wc = game.grid.filter(w => w).length;
    ctx.font = '10px monospace'; ctx.fillStyle = '#444'; ctx.textAlign = 'left';
    ctx.fillText(wc+'/'+(GRID_COLS*GRID_ROWS), px+5, GRID_Y+56);

    if (game.selected >= 0 && game.grid[game.selected]) {
      const sw = game.grid[game.selected];
      ctx.fillStyle = '#111128'; ctx.fillRect(px, GRID_Y+68, 130, 72);
      ctx.strokeStyle = TIER_COLORS[sw.tier]; ctx.lineWidth = 1; ctx.strokeRect(px, GRID_Y+68, 130, 72);
      ctx.fillStyle = TIER_COLORS[sw.tier]; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'left';
      ctx.fillText(TIER_NAMES[sw.tier], px+6, GRID_Y+82);
      ctx.fillStyle = '#aaa'; ctx.font = '9px monospace';
      ctx.fillText('DMG: '+getWeaponDamage(sw.tier), px+6, GRID_Y+96);
      ctx.fillText('SPD: '+(getWeaponFireRate(sw.tier)/1000).toFixed(2)+'s', px+6, GRID_Y+110);
    }
  }

  if (game.betweenWaves && game.state === 'playing') {
    ctx.font = 'bold 14px monospace'; ctx.fillStyle = '#44ff44'; ctx.textAlign = 'center';
    ctx.fillText('NEXT WAVE IN '+Math.ceil(game.betweenWaveTimer)+'...', W/2, BATTLE_H/2+40);
  }
  ctx.restore();
}

function drawTutorial() {
  if (game.tutStep === -1) return;
  ctx.save();
  if (game.tutStep === 0 && game.introTimer > 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px monospace'; ctx.fillStyle = '#fff'; ctx.fillText('HOW TO PLAY', W/2, H/2-80);
    ctx.font = '14px monospace';
    ctx.fillStyle = '#88aaff'; ctx.fillText('Weapons AUTO-SHOOT enemies above', W/2, H/2-35);
    ctx.fillStyle = '#44ff44'; ctx.fillText('CLICK two same weapons to MERGE them', W/2, H/2);
    ctx.fillStyle = '#ffdd44'; ctx.fillText('Merged weapons = MORE DAMAGE!', W/2, H/2+35);
    ctx.fillStyle = '#ff4444'; ctx.fillText('Don\'t let enemies reach the bottom!', W/2, H/2+70);
    ctx.fillStyle = '#555'; ctx.font = '12px monospace'; ctx.fillText('Starting in '+Math.ceil(game.introTimer)+'...', W/2, H/2+115);
    ctx.restore(); return;
  }
  const bx = (W-380)/2, by = GRID_Y-65, bw = 380, bh = 50;
  ctx.fillStyle = '#111133dd'; ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = '#4488ff'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const pulse = 0.7+Math.sin(performance.now()*0.005)*0.3;
  if (game.tutStep === 1) {
    ctx.font = 'bold 13px monospace'; ctx.fillStyle = '#fff'; ctx.fillText('CLICK a weapon to select it', W/2, by+18);
    ctx.font = '10px monospace'; ctx.fillStyle = '#88aaff'; ctx.fillText('(the colored shapes on the grid)', W/2, by+36);
    const fw = game.grid.findIndex(w => w); if (fw >= 0) {
      const p = gridToScreen(fw%GRID_COLS, Math.floor(fw/GRID_COLS));
      ctx.strokeStyle = `rgba(68,136,255,${pulse})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, CELL*0.55, 0, Math.PI*2); ctx.stroke();
    }
  } else if (game.tutStep === 2) {
    ctx.font = 'bold 13px monospace'; ctx.fillStyle = '#44ff44'; ctx.fillText('Click another SAME TIER weapon to MERGE!', W/2, by+18);
    ctx.font = '10px monospace'; ctx.fillStyle = '#888'; ctx.fillText('Green border = can merge', W/2, by+36);
  } else if (game.tutStep === 3) {
    ctx.font = 'bold 15px monospace'; ctx.fillStyle = '#44ff44'; ctx.fillText('NICE! Keep merging to survive!', W/2, by+18);
    ctx.font = '10px monospace'; ctx.fillStyle = '#666'; ctx.fillText('(tap to dismiss)', W/2, by+36);
  }
  ctx.restore();
}

function drawLevelUp() {
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.textAlign = 'center';
  ctx.shadowColor = '#ffaa00'; ctx.shadowBlur = 15;
  ctx.font = 'bold 28px monospace'; ctx.fillStyle = '#ffaa00'; ctx.fillText('LEVEL UP!', W/2, 145);
  ctx.shadowBlur = 0; ctx.font = '13px monospace'; ctx.fillStyle = '#aaa'; ctx.fillText('Choose a perk:', W/2, 175);
  for (let i = 0; i < game.perkChoices.length; i++) {
    const pk = game.perkChoices[i], bx = W/2-160, by = 200+i*100, bw = 320, bh = 80;
    const hov = mouseX > bx && mouseX < bx+bw && mouseY > by && mouseY < by+bh;
    ctx.fillStyle = hov ? '#222244' : '#151530'; ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = hov ? pk.color : '#333'; ctx.lineWidth = hov ? 2 : 1; ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = pk.color; ctx.font = 'bold 22px monospace'; ctx.fillText(pk.icon, bx+30, by+42);
    ctx.textAlign = 'left'; ctx.fillStyle = pk.color; ctx.font = 'bold 14px monospace'; ctx.fillText(pk.name, bx+60, by+32);
    ctx.fillStyle = '#999'; ctx.font = '11px monospace'; ctx.fillText(pk.desc, bx+60, by+52);
    ctx.textAlign = 'center';
  }
  ctx.restore();
}

function drawGameOver() {
  ctx.fillStyle = '#000000cc'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.textAlign = 'center';

  if (game.isNewRecord) {
    ctx.shadowColor = '#ffaa00'; ctx.shadowBlur = 20;
    ctx.font = 'bold 32px monospace'; ctx.fillStyle = '#ffaa00'; ctx.fillText('NEW RECORD!', W/2, 70);
    ctx.shadowBlur = 0;
    if (Math.random() < 0.3) emitParticles(Math.random()*W, Math.random()*150, 3, TIER_COLORS[Math.floor(Math.random()*10)], 3, 0.5);
  }

  ctx.shadowColor = '#ff3333'; ctx.shadowBlur = 10;
  ctx.font = 'bold 30px monospace'; ctx.fillStyle = game.isNewRecord ? '#fff' : '#ff3333';
  ctx.fillText(game.isNewRecord ? 'WAVE '+game.wave : 'GAME OVER', W/2, game.isNewRecord ? 115 : 100);
  ctx.shadowBlur = 0;

  const ly = game.isNewRecord ? 150 : 140;
  ctx.font = '13px monospace'; ctx.fillStyle = '#ccc';
  ctx.fillText('Wave '+game.wave+'  |  Kills '+game.runKills+'  |  Combo x'+game.maxCombo, W/2, ly);
  const m = Math.floor(game.runTime/60), s = Math.floor(game.runTime%60);
  ctx.fillText('Time '+m+':'+(s<10?'0':'')+s+'  |  DMG '+game.damageDealt, W/2, ly+20);
  ctx.fillStyle = '#88aaff'; ctx.font = 'bold 16px monospace'; ctx.fillText('+'+game.xp+' XP', W/2, ly+55);
  ctx.font = '11px monospace'; ctx.fillStyle = '#555'; ctx.fillText('Total: '+game.totalXp+' XP', W/2, ly+75);

  // Buttons
  let btnY = 380;
  function drawBtn(label, bg, border, fg) {
    ctx.fillStyle = bg; ctx.fillRect(W/2-120, btnY, 240, 40);
    ctx.strokeStyle = border; ctx.lineWidth = 2; ctx.strokeRect(W/2-120, btnY, 240, 40);
    ctx.fillStyle = fg; ctx.font = 'bold 13px monospace'; ctx.fillText(label, W/2, btnY+25);
    btnY += 50;
  }

  if (!game.reviveUsed) drawBtn('REVIVE (Watch Ad)', '#1a3a1a', '#44ff44', '#44ff44');
  drawBtn('2x XP (Watch Ad)', '#2a2a1a', '#ffaa00', '#ffaa00');
  drawBtn('SHARE SCORE', '#1a2a3a', '#44aaff', '#88ccff');
  drawBtn('UPGRADES', '#332244', '#884488', '#ffaaff');
  drawBtn('PLAY AGAIN', '#223355', '#4488ff', '#fff');

  // Local leaderboard (top 3)
  const lb = getLeaderboard();
  if (lb.length > 0) {
    ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#333'; ctx.fillText('-- LOCAL BEST --', W/2, btnY + 2);
    lb.slice(0, 3).forEach((entry, i) => {
      const rank = ['#ffaa00', '#aaaaaa', '#cc7700'][i] || '#555';
      ctx.font = '10px monospace'; ctx.fillStyle = rank;
      ctx.fillText((i+1)+'. Wave '+entry.wave+'  '+entry.kills+' kills  '+entry.time, W/2, btnY + 18 + i * 16);
    });
  }

  ctx.restore();
}

function drawUpgrades() {
  ctx.fillStyle = '#0a0a1a'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.fillStyle = '#223355'; ctx.fillRect(20, 20, 120, 35);
  ctx.strokeStyle = '#4488ff'; ctx.lineWidth = 1; ctx.strokeRect(20, 20, 120, 35);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText('PLAY AGAIN', 80, 42);
  ctx.font = 'bold 24px monospace'; ctx.fillStyle = '#fff'; ctx.fillText('UPGRADES', W/2, 45);
  ctx.font = 'bold 14px monospace'; ctx.fillStyle = '#88aaff'; ctx.fillText('XP: '+game.totalXp, W/2, 70);

  const rowH = isPortrait ? 55 : 70;
  UPGRADES.forEach((u, i) => {
    const uy = 90+i*rowH, lv = game.upgrades[u.key], cost = getUpgradeCost(u);
    const mx = lv >= u.maxLevel, ca = game.totalXp >= cost && !mx;
    ctx.fillStyle = ca ? '#152215' : '#121218'; ctx.fillRect(60, uy, W-120, rowH-10);
    ctx.strokeStyle = ca ? '#44cc44' : '#2a2a2a'; ctx.lineWidth = 1; ctx.strokeRect(60, uy, W-120, rowH-10);
    ctx.fillStyle = TIER_COLORS[i]; ctx.font = 'bold 20px monospace'; ctx.textAlign = 'center'; ctx.fillText(u.icon, 85, uy+28);
    ctx.textAlign = 'left'; ctx.font = 'bold 13px monospace'; ctx.fillStyle = '#fff'; ctx.fillText(u.name, 110, uy+20);
    ctx.font = '10px monospace'; ctx.fillStyle = '#777'; ctx.fillText(u.desc, 110, uy+35);
    const barX = isPortrait ? 280 : 380, barW = isPortrait ? 100 : 150;
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(barX, uy+13, barW, 10);
    ctx.fillStyle = TIER_COLORS[i]; ctx.fillRect(barX, uy+13, barW*(lv/u.maxLevel), 10);
    ctx.strokeStyle = '#333'; ctx.strokeRect(barX, uy+13, barW, 10);
    ctx.fillStyle = '#fff'; ctx.font = '9px monospace'; ctx.textAlign = 'center'; ctx.fillText(lv+'/'+u.maxLevel, barX+barW/2, uy+21);
    ctx.textAlign = 'right'; ctx.font = 'bold 12px monospace';
    ctx.fillStyle = mx ? '#ffaa00' : ca ? '#88aaff' : '#444'; ctx.fillText(mx ? 'MAX' : cost+' XP', W-70, uy+28);
  });

  if (game.highestWave >= 25) {
    ctx.textAlign = 'center'; ctx.fillStyle = '#2a2200'; ctx.fillRect(W/2-120, H-70, 240, 40);
    ctx.strokeStyle = '#ffaa00'; ctx.lineWidth = 2; ctx.strokeRect(W/2-120, H-70, 240, 40);
    ctx.fillStyle = '#ffaa00'; ctx.font = 'bold 13px monospace'; ctx.fillText('PRESTIGE (Reset All)', W/2, H-48);
    ctx.font = '10px monospace'; ctx.fillStyle = '#aa8800';
    ctx.fillText('Lv'+game.prestigeLevel+' -> '+(game.prestigeLevel+1)+' (x'+(1+(game.prestigeLevel+1)*0.5).toFixed(1)+')', W/2, H-25);
  }
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) { ctx.globalAlpha = p.life/p.maxLife; ctx.fillStyle = p.color; ctx.fillRect(p.x-p.size/2, p.y-p.size/2, p.size, p.size); }
  ctx.globalAlpha = 1;
}
function drawFloatingTexts() {
  for (const f of floatingTexts) {
    ctx.globalAlpha = Math.min(1, f.life); ctx.font = 'bold '+f.size+'px monospace'; ctx.fillStyle = f.color;
    ctx.textAlign = 'center'; ctx.shadowColor = '#000'; ctx.shadowBlur = 3; ctx.fillText(f.text, f.x, f.y); ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
}
function drawScreenFlash() {
  if (screenFlash.alpha > 0) {
    ctx.fillStyle = screenFlash.color; ctx.globalAlpha = screenFlash.alpha;
    ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }
}

// ===== UPDATE =====
function update(dt) {
  if (screenFlash.alpha > 0) screenFlash.alpha = Math.max(0, screenFlash.alpha - dt * 3);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const f = floatingTexts[i]; f.y += f.vy; f.life -= dt * 1.2;
    if (f.life <= 0) floatingTexts.splice(i, 1);
  }
  if (shake.duration > 0) { shake.duration -= dt; shake.x = (Math.random()-0.5)*shake.intensity*2; shake.y = (Math.random()-0.5)*shake.intensity*2; shake.intensity *= 0.9; }
  else { shake.x = 0; shake.y = 0; }
  if (game.state === 'playing') {
    game.runTime += dt;
    if (game.tutStep === 0 && game.introTimer > 0) { game.introTimer -= dt; if (game.introTimer <= 0) game.tutStep = 1; return; }
    updateCombat(dt);
  }
}

// ===== MAIN LOOP =====
let lastTime = performance.now();
function gameLoop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (!gamePaused) update(dt);

  ctx.clearRect(0, 0, W, H);
  ctx.save(); ctx.translate(shake.x, shake.y);

  if (game.state === 'playing') {
    drawBattleArea(); drawProjectiles(); drawEnemies(); drawGrid(); drawHUD();
    drawParticles(); drawFloatingTexts(); drawScreenFlash(); drawTutorial();
  } else if (game.state === 'levelup') {
    drawBattleArea(); drawProjectiles(); drawEnemies(); drawGrid(); drawHUD();
    drawParticles(); drawFloatingTexts(); drawLevelUp();
  } else if (game.state === 'gameover') {
    drawBattleArea(); drawEnemies(); drawGrid(); drawHUD();
    drawParticles(); drawFloatingTexts(); drawScreenFlash(); drawGameOver();
  } else if (game.state === 'upgrades') {
    drawUpgrades();
  }
  ctx.restore();
  requestAnimationFrame(gameLoop);
}

// ===== INIT =====
async function init() {
  setLoadProgress(10, 'Loading game...');
  loadGame();
  await initCrazySDK();
  setLoadProgress(60, 'Preparing...');

  const dailyReward = checkDailyReward();

  setLoadProgress(80, 'Almost ready...');
  await new Promise(r => setTimeout(r, 300));
  setLoadProgress(100, 'Ready!');
  await new Promise(r => setTimeout(r, 400));

  loader.classList.add('hidden');
  setTimeout(() => { loader.style.display = 'none'; }, 500);

  startGame();

  if (dailyReward) {
    setTimeout(() => {
      addFloatingText(W/2, 150, 'DAILY BONUS +'+dailyReward.reward+' XP!', '#ffaa00', 20);
      addFloatingText(W/2, 180, 'Day '+dailyReward.streak+' streak!', '#ff8800', 13);
    }, 1000);
  }

  requestAnimationFrame(gameLoop);
}

init();
