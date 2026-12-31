/* ============================================================
 * 合成大萌王 · Merge of the Crown
 * 纯原生 JS + Canvas 2D + Web Audio，无任何外部依赖，可离线运行
 * ============================================================ */
(function () {
  'use strict';

  /* ───────────────────────── 1. 角色与篇章数据 ───────────────────────── */
  const CHARACTERS = {
    2008: { year: 2008, name: '菲特', full: '菲特·泰斯特罗莎', color: '#ffd66b' },
    2009: { year: 2009, name: '桂雏菊', full: '桂雏菊', color: '#ff9ec4' },
    2010: { year: 2010, name: '秋山澪', full: '秋山澪', color: '#9ec4ff' },
    2011: { year: 2011, name: '御坂美琴', full: '御坂美琴', color: '#ffd98a' },
    2012: { year: 2012, name: '立华奏', full: '立华奏', color: '#cfd8ff' },
    2013: { year: 2013, name: '五更琉璃', full: '五更琉璃（黑猫）', color: '#c7a2ff' },
    2014: { year: 2014, name: '五河琴里', full: '五河琴里', color: '#ff9db0' },
    2015: { year: 2015, name: '千反田爱瑠', full: '千反田爱瑠', color: '#c9a0ff' },
    2016: { year: 2016, name: '夏娜', full: '夏娜', color: '#ff8a66' },
    2017: { year: 2017, name: '加藤惠', full: '加藤惠', color: '#ffc2d2' },
    2018: { year: 2018, name: '雷姆', full: '雷姆', color: '#8fd8ff' },
    2019: { year: 2019, name: '薇尔莉特', full: '薇尔莉特·伊芙加登', color: '#9fe3d6' },
    2020: { year: 2020, name: '雪之下雪乃', full: '雪之下雪乃', color: '#a9c8ff' },
    2021: { year: 2021, name: '伊蕾娜', full: '伊蕾娜', color: '#d7bcff' },
    2022: { year: 2022, name: '御坂美琴', full: '御坂美琴（双冠）', color: '#ffc27a' },
    2023: { year: 2023, name: '黄前久美子', full: '黄前久美子', color: '#ffb07a' },
    2024: { year: 2024, name: '千早爱音', full: '千早爱音', color: '#ffa8cf' },
    2025: { year: 2025, name: '初音未来', full: '初音未来', color: '#7ef0dc' }
  };

  const MODES = {
    allstar: {
      label: '全明星精选', en: 'ALL-STAR', desc: '全明星精选 · 11 阶进化链',
      years: [2008, 2010, 2011, 2012, 2013, 2015, 2016, 2018, 2019, 2021, 2025]
    },
    early: {
      label: '早期经典篇', en: '2008–2018', desc: '2008–2018 · 连续十一届萌王',
      years: [2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018]
    },
    recent: {
      label: '近年新王篇', en: '2015–2025', desc: '2015–2025 · 新王与双冠传奇',
      years: [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]
    }
  };
  const MODE_ALIAS = { classic: 'early', modern: 'recent' };
  const normalizeMode = m => {
    m = String(m || '');
    if (MODES[m]) return m;
    if (MODE_ALIAS[m]) return MODE_ALIAS[m];
    return 'allstar';
  };

  const MAX_TIER = 11;
  const TIER_COLORS = [null, '#b9c6e8', '#8fd0ff', '#8ee6c4', '#ffe08a', '#ffb56e',
    '#ff9cb8', '#cda8ff', '#ffd166', '#ffa25e', '#ff7d95', '#ffe58a'];
  const RADII = [0, 15, 20, 26, 33, 41, 50, 60, 71, 84, 98, 114];
  const SCORE_TABLE = [0, 0, 3, 6, 10, 16, 24, 34, 46, 62, 84, 120];
  const TIER_WEIGHTS = [0, 30, 27, 21, 14, 8];
  const CROWN_BONUS = 888;
  const EXPLODE_BONUS = 2000;

  /* ───────────────────────── 2. 常量与小工具 ───────────────────────── */
  const W = 420, H = 600;
  const WALL_THICK = 80;
  const TAU = Math.PI * 2;
  const FIXED_DT = 1 / 60;
  const SPAWN_Y = 62;
  const DANGER_Y = 118;
  const DANGER_LIMIT = 2.5;
  const DROP_COOLDOWN = 0.42;
  const MAX_SPEED = 24;        // Matter.js 单位：px / frame（约 1440 px/s）
  const MAX_ANG_VEL = 0.22;    // Matter.js 单位：rad / frame
  const PHYS_GRAVITY = 1.5;
  const BALL_PHYS = {
    restitution: 0.28,
    friction: 0.06,
    frictionStatic: 0.10,
    frictionAir: 0.003,
    density: 0.0015,
    slop: 0.01
  };
  const WALL_PHYS = {
    isStatic: true,
    restitution: 0.28,
    friction: 0.08,
    frictionStatic: 0.12,
    slop: 0.01
  };
  const COMBO_WINDOW = 1.6;
  const SANS = '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Noto Sans SC",system-ui,sans-serif';
  const SERIF = '"STZhongsong","Songti SC","Noto Serif SC","SimSun",Georgia,serif';
  const LATIN = 'Georgia,"Times New Roman",serif';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  const easeOutQuint = t => 1 - Math.pow(1 - t, 5);

  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* 忽略隐私模式 */ } }
  };
  const bestKey = m => 'merge-isml:best:' + normalizeMode(m);
  const SOUND_KEY = 'merge-isml:sound';

  /* ───────────────────────── 3. Web Audio 合成音效 ───────────────────────── */
  const Sound = (() => {
    let ctx = null, master = null, enabled = true, noiseBuffer = null;
    const MASTER_VOL = 0.3;

    function ensure() {
      if (!enabled) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
        master = ctx.createGain();
        master.gain.value = MASTER_VOL;
        const comp = ctx.createDynamicsCompressor();
        try {
          comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 5;
          comp.attack.value = 0.003; comp.release.value = 0.22;
        } catch (e) { /* 某些浏览器不支持全部参数 */ }
        master.connect(comp); comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.7);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
      return ctx;
    }
    function ready() {
      if (!enabled) return null;
      const c = ensure();
      return (c && c.state !== 'closed') ? c : null;
    }
    function setEnabled(v) {
      enabled = !!v;
      if (ctx && master) {
        try {
          master.gain.cancelScheduledValues(ctx.currentTime);
          master.gain.setTargetAtTime(enabled ? MASTER_VOL : 0, ctx.currentTime, 0.02);
        } catch (e) { /* ignore */ }
      }
      if (enabled) ensure();
    }
    function tone(freq, opt) {
      const c = ready(); if (!c) return;
      opt = opt || {};
      const type = opt.type || 'sine', when = opt.when || 0, dur = opt.dur || 0.3;
      const vol = opt.vol == null ? 0.2 : opt.vol, pan = opt.pan || 0, attack = opt.attack || 0.006;
      const t0 = c.currentTime + Math.max(0, when);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (opt.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      if (c.createStereoPanner) {
        const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
        g.connect(p); p.connect(master);
      } else { g.connect(master); }
      o.start(t0); o.stop(t0 + dur + 0.06);
    }
    function noise(opt) {
      const c = ready(); if (!c || !noiseBuffer) return;
      opt = opt || {};
      const when = opt.when || 0, dur = opt.dur || 0.25, vol = opt.vol || 0.15;
      const t0 = c.currentTime + Math.max(0, when);
      const src = c.createBufferSource(); src.buffer = noiseBuffer; src.loop = true;
      const f = c.createBiquadFilter(); f.type = opt.type || 'lowpass';
      f.frequency.setValueAtTime(opt.freq || 900, t0); f.Q.value = opt.q || 0.8;
      if (opt.toFreq) f.frequency.exponentialRampToValueAtTime(opt.toFreq, t0 + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.06);
    }

    const SCALE = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00, 1046.50];
    function click() { tone(740, { type: 'sine', dur: 0.07, vol: 0.06, to: 960 }); }
    function drop(tier) {
      const f = 168 + (tier || 1) * 12;
      tone(f, { type: 'sine', dur: 0.11, vol: 0.17, to: f * 0.62 });
      noise({ dur: 0.06, vol: 0.05, freq: 2400, type: 'highpass' });
    }
    function swap() {
      tone(523.25, { type: 'triangle', dur: 0.1, vol: 0.1 });
      tone(783.99, { type: 'triangle', dur: 0.15, vol: 0.11, when: 0.07 });
    }
    function shake() {
      for (let i = 0; i < 7; i++) {
        const w = i * 0.055;
        noise({ when: w, dur: 0.075, vol: 0.11, freq: 520 + Math.random() * 520, type: 'bandpass', q: 1.6 });
        tone(120 + Math.random() * 90, { type: 'sine', when: w, dur: 0.09, vol: 0.07 });
      }
    }
    function merge(tier, combo) {
      combo = combo || 1;
      const idx = clamp(tier - 2, 0, SCALE.length - 1);
      const shift = Math.pow(2, Math.min(Math.max(combo - 1, 0), 5) / 12);
      const f = SCALE[idx] * shift;
      tone(f, { type: 'triangle', dur: 0.42, vol: 0.21 });
      tone(f * 2, { type: 'sine', dur: 0.3, vol: 0.07 });
      if (combo >= 2) {
        tone(f * 1.5, { type: 'sine', when: 0.055, dur: 0.32, vol: 0.115 });
        tone(f * 3, { type: 'sine', when: 0.11, dur: 0.26, vol: 0.065 });
      }
      if (tier >= 9) {
        tone(f * 0.5, { type: 'sine', dur: 0.55, vol: 0.15 });
        tone(f * 1.25, { type: 'triangle', when: 0.08, dur: 0.4, vol: 0.075 });
      }
      noise({ dur: 0.16, vol: 0.045, freq: 5200, type: 'highpass' });
    }
    function coronation() {
      const seq = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98, 2093.00];
      seq.forEach((f, i) => {
        const w = 0.06 + i * 0.085;
        tone(f, { type: 'triangle', when: w, dur: 0.5, vol: 0.17 });
        tone(f * 2, { type: 'sine', when: w, dur: 0.42, vol: 0.06 });
        tone(f / 2, { type: 'sine', when: w, dur: 0.55, vol: 0.08 });
      });
      const w = 0.75;
      [523.25, 659.25, 783.99, 1046.50].forEach(f => tone(f, { type: 'triangle', when: w, dur: 1.3, vol: 0.11 }));
      noise({ when: 0.05, dur: 0.8, vol: 0.055, freq: 9000, type: 'highpass' });
      tone(130.81, { type: 'sine', when: 0.03, dur: 1.1, vol: 0.19 });
    }
    function explode() {
      noise({ dur: 0.55, vol: 0.3, freq: 900, toFreq: 120, type: 'lowpass' });
      noise({ dur: 0.3, vol: 0.13, freq: 5000, type: 'highpass' });
      tone(180, { type: 'sine', dur: 0.5, vol: 0.28, to: 42 });
      const seq = [783.99, 1046.50, 1318.51, 1567.98, 2093.00, 2637.02];
      seq.forEach((f, i) => {
        const w = 0.04 + i * 0.06;
        tone(f, { type: 'triangle', when: w, dur: 0.42, vol: 0.15 });
        tone(f * 2, { type: 'sine', when: w, dur: 0.3, vol: 0.05 });
      });
      const w = 0.44;
      [659.25, 783.99, 1046.50, 1318.51].forEach(f => tone(f, { type: 'triangle', when: w, dur: 1.1, vol: 0.1 }));
    }
    function gameOver() {
      [392.00, 329.63, 261.63, 220.00].forEach((f, i) => {
        tone(f, { type: 'triangle', when: i * 0.17, dur: 0.55, vol: 0.15 });
        tone(f / 2, { type: 'sine', when: i * 0.17, dur: 0.6, vol: 0.09 });
      });
    }
    return { ensure, setEnabled, isEnabled: () => enabled, click, drop, swap, shake, merge, coronation, explode, gameOver };
  })();

  /* ───────────────────────── 4. DOM 引用 ───────────────────────── */
  const $ = id => document.getElementById(id);
  const el = {
    app: $('app'), modeTabs: $('modeTabs'), soundBtn: $('soundBtn'), soundLabel: $('soundLabel'),
    restartBtn: $('restartBtn'), boardFrame: $('boardFrame'), canvas: $('game'),
    crownBanner: $('crownBanner'), crownText: $('crownText'), boardToast: $('boardToast'), boardHint: $('boardHint'),
    scoreVal: $('scoreVal'), bestVal: $('bestVal'), comboVal: $('comboVal'),
    nextOrb: $('nextOrb'), nextImg: $('nextImg'), nextName: $('nextName'), nextYear: $('nextYear'),
    propShake: $('propShake'), propSwap: $('propSwap'), shakeCount: $('shakeCount'), swapCount: $('swapCount'),
    legend: $('legend'), legendSub: $('legendSub'), unlockCount: $('unlockCount'),
    overModal: $('overModal'), resultMode: $('resultMode'), resultAvatarImg: $('resultAvatarImg'),
    resultTierBadge: $('resultTierBadge'), resultCharName: $('resultCharName'), resultCharYear: $('resultCharYear'),
    resultScore: $('resultScore'), newRecordBadge: $('newRecordBadge'), resultBest: $('resultBest'),
    resultMerges: $('resultMerges'), resultCombo: $('resultCombo'), resultTip: $('resultTip'),
    btnAgain: $('btnAgain'), btnPoster: $('btnPoster'),
    confirmModal: $('confirmModal'), confirmCancel: $('confirmCancel'), confirmOk: $('confirmOk'),
    toast: $('toast')
  };
  const ctx = el.canvas.getContext('2d');

  /* ───────────────────────── 5. 图片与离屏精灵 ───────────────────────── */
  const ALL_YEARS = Object.keys(CHARACTERS).map(Number).sort((a, b) => a - b);
  const images = {};
  let imagesPending = ALL_YEARS.length;

  function loadImages() {
    ALL_YEARS.forEach(year => {
      images[year] = { img: null, ok: false };
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => {
        images[year] = { img: im, ok: !!(im.naturalWidth && im.naturalHeight) };
        imagesPending--;
        if (imagesPending <= 0) rebuildSprites();
      };
      im.onerror = () => {
        images[year] = { img: null, ok: false };
        imagesPending--;
        if (imagesPending <= 0) rebuildSprites();
      };
      im.src = 'images/' + year + '.jpg';
    });
  }

  let DPR = 1;
  const sprites = {}; // tier -> { c, size }

  function spriteGeo(tier) {
    const r = RADII[tier];
    const pad = Math.ceil(r * 0.24) + 8;
    return { r, pad, size: (r + pad) * 2 };
  }

  function buildSprite(tier, year) {
    const { r, pad, size } = spriteGeo(tier);
    const c = document.createElement('canvas');
    c.width = c.height = Math.max(2, Math.ceil(size * DPR));
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    const cx = size / 2, cy = size / 2;
    const color = TIER_COLORS[tier];
    const info = images[year] || { img: null, ok: false };

    // 外发光光环
    const halo = g.createRadialGradient(cx, cy, r * 0.86, cx, cy, r + pad);
    halo.addColorStop(0, hexA(color, 0.58));
    halo.addColorStop(0.5, hexA(color, 0.22));
    halo.addColorStop(1, hexA(color, 0));
    g.fillStyle = halo;
    g.beginPath(); g.arc(cx, cy, r + pad, 0, TAU); g.fill();

    // 主体圆形 + 头像
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
    g.fillStyle = '#0b1230';
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (info.ok) {
      const im = info.img, iw = im.naturalWidth, ih = im.naturalHeight;
      const side = Math.min(iw, ih);
      g.drawImage(im, (iw - side) / 2, (ih - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
    } else {
      const fb = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      fb.addColorStop(0, hexA(color, 0.85));
      fb.addColorStop(1, '#1b2a5c');
      g.fillStyle = fb;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
      g.fillStyle = 'rgba(255,244,214,.9)';
      g.font = '700 ' + Math.round(r * 0.8) + 'px ' + SERIF;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(year).slice(2), cx, cy - r * 0.08);
    }
    // 底部暗角，保证年份角标清晰
    const sh = g.createLinearGradient(0, cy + r * 0.18, 0, cy + r);
    sh.addColorStop(0, 'rgba(6,10,26,0)');
    sh.addColorStop(1, 'rgba(6,10,26,.74)');
    g.fillStyle = sh;
    g.fillRect(cx - r, cy + r * 0.18, r * 2, r * 0.82);
    // 左上高光
    const gl = g.createRadialGradient(cx - r * 0.4, cy - r * 0.46, r * 0.04, cx - r * 0.2, cy - r * 0.2, r * 1.15);
    gl.addColorStop(0, 'rgba(255,255,255,.36)');
    gl.addColorStop(0.32, 'rgba(255,255,255,.06)');
    gl.addColorStop(0.7, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(0,0,0,.3)');
    g.fillStyle = gl;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    g.restore();

    // 双层描边
    const lw = Math.max(1.6, r * 0.075);
    g.lineWidth = lw;
    g.strokeStyle = hexA(color, 0.96);
    g.beginPath(); g.arc(cx, cy, r - lw / 2, 0, TAU); g.stroke();
    g.lineWidth = Math.max(1, r * 0.032);
    g.strokeStyle = 'rgba(255,246,220,.82)';
    g.beginPath(); g.arc(cx, cy, r - lw - r * 0.02, 0, TAU); g.stroke();
    // 外侧细金环
    g.lineWidth = Math.max(1, r * 0.026);
    g.strokeStyle = 'rgba(240,208,140,.42)';
    g.beginPath(); g.arc(cx, cy, r + Math.max(2, r * 0.065), 0, TAU); g.stroke();

    // 年份角标
    if (r >= 13) {
      const fpx = clamp(r * 0.37, 8.5, 16);
      g.font = '700 ' + fpx + 'px ' + LATIN;
      const label = String(year);
      const tw = g.measureText(label).width;
      const pillW = Math.min(r * 1.5, tw + fpx * 0.85);
      const pillH = fpx * 1.42;
      const px = cx - pillW / 2;
      const py = cy + r - pillH * 1.08;
      g.save();
      g.beginPath(); g.arc(cx, cy, r * 0.995, 0, TAU); g.clip();
      roundRect(g, px, py, pillW, pillH, pillH / 2);
      g.fillStyle = 'rgba(8,12,30,.84)';
      g.fill();
      g.lineWidth = Math.max(0.8, r * 0.028);
      g.strokeStyle = 'rgba(255,224,150,.78)';
      g.stroke();
      g.fillStyle = '#ffe7ad';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(label, cx, py + pillH / 2 + fpx * 0.04);
      g.restore();
    }

    // 高阶装饰：星芒与皇冠
    if (tier >= 8) {
      const n = tier === MAX_TIER ? 6 : tier === 10 ? 4 : 3;
      g.save();
      g.translate(cx, cy);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * (Math.PI / (n + 0.6));
        const rr = r - Math.max(2, r * 0.065);
        g.save();
        g.translate(Math.cos(a) * rr, Math.sin(a) * rr);
        g.rotate(a + Math.PI / 2);
        g.fillStyle = 'rgba(255,240,196,.95)';
        g.beginPath();
        g.moveTo(0, -r * 0.085); g.lineTo(r * 0.03, 0); g.lineTo(0, r * 0.085); g.lineTo(-r * 0.03, 0);
        g.closePath(); g.fill();
        g.restore();
      }
      if (tier === MAX_TIER) {
        g.font = '700 ' + Math.max(12, r * 0.3) + 'px ' + SERIF;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#fff1c4';
        g.shadowColor = 'rgba(255,214,120,.9)';
        g.shadowBlur = r * 0.2;
        g.fillText('♛', 0, -r * 0.72);
      }
      g.restore();
    }

    return { c, size };
  }

  function rebuildSprites() {
    for (let t = 1; t <= MAX_TIER; t++) {
      sprites[t] = buildSprite(t, mode.years[t - 1]);
    }
  }

  /* ───────────────────────── 6. 图鉴 ───────────────────────── */
  const unlocked = new Set();
  let legendItems = [];

  function buildLegend() {
    el.legend.innerHTML = '';
    legendItems = [];
    for (let t = 1; t <= MAX_TIER; t++) {
      const year = mode.years[t - 1];
      const ch = CHARACTERS[year];
      const li = document.createElement('li');
      li.className = 'legend-item';
      li.dataset.tier = String(t);
      li.innerHTML =
        '<span class="lg-rank">' + (t < 10 ? '0' + t : t) + '</span>' +
        '<span class="lg-orb"><img src="images/' + year + '.jpg" alt="" draggable="false" loading="lazy"></span>' +
        '<span class="lg-info"><b>' + ch.name + '</b><small>' + year + ' · ' + (ch.tag ? ch.tag + ' · ' : '') + '第 ' + t + ' 阶</small></span>' +
        '<span class="lg-star" aria-hidden="true">★</span>';
      const img = li.querySelector('img');
      img.addEventListener('error', function () { this.style.visibility = 'hidden'; });
      el.legend.appendChild(li);
      legendItems.push(li);
    }
    el.legendSub.textContent = mode.desc;
    refreshLegend();
  }

  function refreshLegend() {
    let top = 0;
    unlocked.forEach(t => { if (t > top) top = t; });
    legendItems.forEach((li, i) => {
      const t = i + 1;
      const on = unlocked.has(t);
      li.classList.toggle('is-unlocked', on);
      li.classList.toggle('is-top', on && t === top);
    });
    el.unlockCount.textContent = unlocked.size + '/' + MAX_TIER;
  }

  const legendTimers = {};
  function unlockTier(tier, animate) {
    if (tier < 1 || tier > MAX_TIER) return;
    const isNew = !unlocked.has(tier);
    unlocked.add(tier);
    refreshLegend();
    if (isNew && animate) {
      const li = legendItems[tier - 1];
      if (li) {
        li.classList.remove('is-new');
        void li.offsetWidth;
        li.classList.add('is-new');
        clearTimeout(legendTimers[tier]);
        legendTimers[tier] = setTimeout(() => li.classList.remove('is-new'), 760);
      }
    }
  }

  /* ───────────────────────── 7. 游戏状态 ───────────────────────── */
  let modeKey = 'allstar';
  let mode = MODES[modeKey];
  let state = 'ready';          // ready | playing | over
  let balls = [];
  let nextId = 1;
  let currentTier = 1, nextTier = 1;
  let aimX = W / 2;
  let cooldown = 0;
  let dangerTimer = 0, dangerState = false;
  let comboLeft = 0;
  let lastTime = 0, accumulator = 0, gameTime = 0;
  let paused = false;
  let overTimeout = 0;
  let hintVisible = true;
  let stats = null;

  const mergePairs = [];
  const mergeMarked = new Set();

  function newStats() {
    return { score: 0, merges: 0, combo: 0, maxCombo: 0, bestTier: 0, bestYear: 0, drops: 0, crowns: 0, newRecord: false, prevBest: 0 };
  }

  function randTier() {
    let total = 0;
    for (let t = 1; t <= 5; t++) total += TIER_WEIGHTS[t];
    let r = Math.random() * total;
    for (let t = 1; t <= 5; t++) {
      r -= TIER_WEIGHTS[t];
      if (r <= 0) return t;
    }
    return 1;
  }

  function addScore(n) {
    if (!n) return;
    stats.score += n;
    updateScoreUI(true);
  }

  function registerBestTier(tier) {
    if (tier > stats.bestTier) {
      stats.bestTier = tier;
      stats.bestYear = mode.years[tier - 1];
    }
  }

  /* ───────────────────────── 8. 物理引擎（开源 Matter.js 刚体） ───────────────────────── */
  const MatterLib = window.Matter;
  const { Engine, Bodies, Body, Composite, Events } = MatterLib;
  let engine = null;

  function initPhysicsWorld() {
    if (engine) {
      Events.off(engine);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
    }
    engine = Engine.create({
      gravity: { x: 0, y: PHYS_GRAVITY },
      positionIterations: 10,
      velocityIterations: 8,
      constraintIterations: 4
    });
    const floor = Bodies.rectangle(W / 2, H + WALL_THICK / 2, W + WALL_THICK * 2, WALL_THICK, WALL_PHYS);
    const leftWall = Bodies.rectangle(-WALL_THICK / 2, H / 2, WALL_THICK, H * 3, WALL_PHYS);
    const rightWall = Bodies.rectangle(W + WALL_THICK / 2, H / 2, WALL_THICK, H * 3, WALL_PHYS);
    Composite.add(engine.world, [floor, leftWall, rightWall]);

    const onCollide = evt => {
      const pairs = evt.pairs;
      for (let i = 0; i < pairs.length; i++) {
        const a = pairs[i].bodyA.ballRef;
        const b = pairs[i].bodyB.ballRef;
        if (a) a.landed = true;
        if (b) b.landed = true;
        if (a && b && !a.dead && !b.dead && a.tier === b.tier) {
          if (!mergeMarked.has(a.id) && !mergeMarked.has(b.id)) {
            mergeMarked.add(a.id);
            mergeMarked.add(b.id);
            mergePairs.push([a, b]);
          }
        }
      }
    };
    Events.on(engine, 'collisionStart', onCollide);
    Events.on(engine, 'collisionActive', onCollide);
  }

  function createBallBody(x, y, r, angle) {
    const body = Bodies.circle(x, y, r, BALL_PHYS, 48);
    if (angle) Body.setAngle(body, angle);
    return body;
  }

  function capBodySpeed(body) {
    const vx = body.velocity.x, vy = body.velocity.y;
    const s2 = vx * vx + vy * vy;
    if (s2 > MAX_SPEED * MAX_SPEED) {
      const k = MAX_SPEED / Math.sqrt(s2);
      Body.setVelocity(body, { x: vx * k, y: vy * k });
    }
    if (body.angularVelocity > MAX_ANG_VEL) Body.setAngularVelocity(body, MAX_ANG_VEL);
    else if (body.angularVelocity < -MAX_ANG_VEL) Body.setAngularVelocity(body, -MAX_ANG_VEL);
  }

  function syncBall(b) {
    b.x = b.body.position.x;
    b.y = b.body.position.y;
    b.angle = b.body.angle;
  }

  function processMerges() {
    if (!mergePairs.length) return;
    if (state !== 'playing') { mergePairs.length = 0; return; }
    const pairs = mergePairs.slice();
    mergePairs.length = 0;
    let removed = false;

    for (let k = 0; k < pairs.length; k++) {
      const a = pairs[k][0], b = pairs[k][1];
      if (a.dead || b.dead) continue;
      a.dead = true; b.dead = true; removed = true;
      const ax = a.body.position.x, ay = a.body.position.y;
      const bx = b.body.position.x, by = b.body.position.y;
      const avx = a.body.velocity.x, avy = a.body.velocity.y;
      const bvx = b.body.velocity.x, bvy = b.body.velocity.y;
      const aAng = a.body.angle, bAng = b.body.angle;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;

      Composite.remove(engine.world, a.body);
      Composite.remove(engine.world, b.body);

      // 连击计算
      if (comboLeft > 0) stats.combo++; else stats.combo = 1;
      comboLeft = COMBO_WINDOW;
      if (stats.combo > stats.maxCombo) stats.maxCombo = stats.combo;

      if (a.tier >= MAX_TIER) {
        crownExplode(a, b, mx, my);
        continue;
      }

      const tier = a.tier + 1;
      const r = RADII[tier];
      const year = mode.years[tier - 1];
      const sx = clamp(mx, r + 1, W - r - 1);
      const sy = Math.min(my, H - r - 0.5);
      const body = createBallBody(sx, sy, r, (aAng + bAng) * 0.5);
      Body.setVelocity(body, {
        x: (avx + bvx) * 0.25,
        y: Math.min(0, (avy + bvy) * 0.25) - 1.4
      });
      const nb = {
        id: nextId++, tier: tier, year: year, r: r,
        x: sx, y: sy, angle: body.angle, body: body,
        landed: true, dead: false, pop: 0.5
      };
      body.ballRef = nb;
      Composite.add(engine.world, body);
      balls.push(nb);
      stats.merges++;
      registerBestTier(tier);

      // 推动周围小球
      const reachBase = r + 48;
      for (let i = 0; i < balls.length; i++) {
        const o = balls[i];
        if (o.dead || o === nb) continue;
        const dx = o.body.position.x - sx, dy = o.body.position.y - sy;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const reach = reachBase + o.r;
        if (dist < reach) {
          const f = (1 - dist / reach) * (3.2 + tier * 0.22);
          Body.setVelocity(o.body, {
            x: o.body.velocity.x + (dx / dist) * f,
            y: o.body.velocity.y + (dy / dist) * f * 0.72
          });
          capBodySpeed(o.body);
          o.landed = true;
        }
      }

      // 计分
      const mult = 1 + 0.25 * Math.min(stats.combo - 1, 8);
      const gain = Math.round(SCORE_TABLE[tier] * mult);
      addScore(gain);
      unlockTier(tier, true);

      // 特效与音效
      spawnMergeFx(sx, sy, r, TIER_COLORS[tier], tier);
      addFloat(sx, sy - r * 0.35, '+' + gain, '#ffe9b5', 15 + tier * 0.7);
      if (stats.combo >= 2) {
        addFloat(sx, sy - r * 0.35 - 22, '连击 ×' + stats.combo, '#ffd166', 15);
      }
      if (tier === MAX_TIER) {
        stats.crowns++;
        addScore(CROWN_BONUS);
        const ch = CHARACTERS[year];
        addFloat(sx, sy - r * 0.35 - 46, '加冕 +' + CROWN_BONUS, '#fff3cf', 19);
        Sound.coronation();
        shakeTrigger(10, 0.48);
        showCrownBanner(ch.name + '（' + year + '）· 神圣皇冠加冕 +' + CROWN_BONUS);
      } else {
        Sound.merge(tier, stats.combo);
        if (tier >= 6) shakeTrigger(tier >= 9 ? 7 : 2.5 + (tier - 6) * 0.6, 0.32);
      }
    }

    if (removed) balls = balls.filter(b => !b.dead);
  }

  function crownExplode(a, b, mx, my) {
    const bonus = CROWN_BONUS + EXPLODE_BONUS;
    addScore(bonus);
    stats.crowns++;
    stats.merges++;
    registerBestTier(MAX_TIER);
    unlockTier(MAX_TIER, true);

    const cA = CHARACTERS[a.year], cB = CHARACTERS[b.year];
    const title = cA.name === cB.name ? (cA.name + ' · 双冠合一') : (cA.name + ' × ' + cB.name);

    // 冲击波把周围球向外推
    for (let i = 0; i < balls.length; i++) {
      const o = balls[i];
      if (o.dead) continue;
      const dx = o.body.position.x - mx, dy = o.body.position.y - my;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const reach = 230 + o.r;
      if (dist < reach) {
        const f = (1 - dist / reach) * 9.5;
        Body.setVelocity(o.body, {
          x: o.body.velocity.x + (dx / dist) * f,
          y: o.body.velocity.y + (dy / dist) * f * 0.8 - 1.2
        });
        capBodySpeed(o.body);
        o.landed = true;
      }
    }

    spawnExplosionFx(mx, my);
    addFloat(mx, my - 46, '加冕 +' + fmt(bonus), '#fff3cf', 22);
    if (stats.combo >= 2) addFloat(mx, my - 74, '连击 ×' + stats.combo, '#ffd166', 15);

    Sound.explode();
    Sound.coronation();
    shakeTrigger(15, 0.6);

    showCrownBanner(title + ' · 加冕 +' + fmt(bonus));
  }

  function stepPhysics(dt) {
    gameTime += dt;
    mergePairs.length = 0;
    mergeMarked.clear();

    Engine.update(engine, dt * 1000);
    processMerges();

    // 同步刚体坐标与弹出缩放动画
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      capBodySpeed(b.body);
      syncBall(b);
      if (b.pop < 1) b.pop = Math.min(1, b.pop + dt / 0.26);
    }

    if (comboLeft > 0) {
      comboLeft -= dt;
      if (comboLeft <= 0) { comboLeft = 0; stats.combo = 0; updateComboUI(); }
    }

    if (state === 'playing') {
      if (cooldown > 0) {
        cooldown -= dt;
        if (cooldown < 0) cooldown = 0;
      }
      // 顶部警戒线：仅对已落地/发生碰撞的球计时
      let above = false;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.dead && b.landed && (b.y - b.r) < DANGER_Y) { above = true; break; }
      }
      if (above) dangerTimer += dt;
      else dangerTimer = Math.max(0, dangerTimer - dt * 1.6);

      const isDanger = dangerTimer > 0.06;
      if (isDanger !== dangerState) {
        dangerState = isDanger;
        el.boardFrame.classList.toggle('is-danger', isDanger);
      }
      if (dangerTimer >= DANGER_LIMIT) {
        dangerTimer = DANGER_LIMIT;
        gameOver();
      }
    }

    updateEffects(dt);
  }

  /* ───────────────────────── 9. 特效系统（粒子 / 冲击波 / 飘字 / 震屏） ───────────────────────── */
  const fx = { particles: [], rings: [], texts: [], flash: 0, shakeT: 0, shakeDur: 0.32, shakeMag: 0 };

  function shakeTrigger(mag, dur) {
    fx.shakeMag = Math.max(fx.shakeMag, mag);
    fx.shakeDur = dur || 0.3;
    fx.shakeT = Math.max(fx.shakeT, fx.shakeDur);
  }

  function addFloat(x, y, str, color, size) {
    fx.texts.push({ x: x, y: y, vy: -48, life: 1.15, max: 1.15, str: str, color: color || '#ffe9b5', size: size || 16 });
  }

  function addParticle(x, y, vx, vy, life, size, color, grav, star) {
    fx.particles.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, grav: grav, star: !!star });
  }

  function spawnMergeFx(x, y, r, color, tier) {
    const n = Math.min(46, 9 + tier * 3);
    const spd = 70 + tier * 22;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const v = rand(spd * 0.35, spd);
      addParticle(x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4,
        Math.cos(a) * v, Math.sin(a) * v - rand(10, 90),
        rand(0.35, 0.72 + tier * 0.02), rand(1.6, 2.6 + tier * 0.22),
        i % 3 === 0 ? '#fff3cf' : color, 420, tier >= 8 && i % 4 === 0);
    }
    fx.rings.push({ x: x, y: y, r0: r * 0.6, r1: r * (2.1 + tier * 0.06), life: 0.42, max: 0.42, color: color, lw: Math.max(2, r * 0.12) });
    if (tier >= 7) {
      fx.rings.push({ x: x, y: y, r0: r * 0.3, r1: r * 2.9, life: 0.55, max: 0.55, color: '#ffe9b5', lw: 2.2 });
    }
    if (tier >= 9) fx.flash = Math.max(fx.flash, 0.28 + (tier - 9) * 0.08);
  }

  function spawnExplosionFx(x, y) {
    fx.flash = 1;
    const cols = ['#fff6dc', '#ffe9a8', '#ffd166', '#ffb347', '#ff9cb8', '#ffffff'];
    for (let i = 0; i < 96; i++) {
      const a = rand(0, TAU);
      const v = rand(90, 640) * (i % 5 === 0 ? 0.5 : 1);
      addParticle(x, y, Math.cos(a) * v, Math.sin(a) * v - rand(20, 140),
        rand(0.55, 1.25), rand(2, 5.2), cols[i % cols.length], 520, i % 3 === 0);
    }
    // 皇冠碎片（缓慢飘落的大颗粒）
    for (let i = 0; i < 18; i++) {
      const a = rand(-Math.PI, 0);
      const v = rand(80, 260);
      addParticle(x, y, Math.cos(a) * v, Math.sin(a) * v, rand(1.1, 1.7), rand(3, 5), '#ffe08a', 300, true);
    }
    fx.rings.push({ x: x, y: y, r0: 20, r1: 260, life: 0.62, max: 0.62, color: '#ffe9b5', lw: 7 });
    fx.rings.push({ x: x, y: y, r0: 10, r1: 190, life: 0.45, max: 0.45, color: '#ffffff', lw: 4 });
    fx.rings.push({ x: x, y: y, r0: 40, r1: 320, life: 0.85, max: 0.85, color: '#ffd166', lw: 3 });
  }

  function updateEffects(dt) {
    // 粒子
    const ps = fx.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.vx *= 1 - 1.1 * dt;
      p.vy *= 1 - 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > H - p.size * 0.5 && p.vy > 0) { p.y = H - p.size * 0.5; p.vy *= -0.42; p.vx *= 0.7; }
    }
    // 冲击波
    const rs = fx.rings;
    for (let i = rs.length - 1; i >= 0; i--) {
      rs[i].life -= dt;
      if (rs[i].life <= 0) rs.splice(i, 1);
    }
    // 飘字
    const ts = fx.texts;
    for (let i = ts.length - 1; i >= 0; i--) {
      const t = ts[i];
      t.life -= dt;
      if (t.life <= 0) { ts.splice(i, 1); continue; }
      t.y += t.vy * dt;
      t.vy *= 1 - 1.6 * dt;
    }
    if (fx.flash > 0) fx.flash = Math.max(0, fx.flash - dt * 2.6);
    if (fx.shakeT > 0) {
      fx.shakeT = Math.max(0, fx.shakeT - dt);
      if (fx.shakeT === 0) fx.shakeMag = 0;
    }
  }

  /* ───────────────────────── 10. 渲染 ───────────────────────── */
  let bgCanvas = null;

  function buildBackground() {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * DPR);
    c.height = Math.ceil(H * DPR);
    const g = c.getContext('2d');
    g.scale(DPR, DPR);

    const base = g.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#101b46');
    base.addColorStop(0.42, '#0a1232');
    base.addColorStop(1, '#05091c');
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);

    const glowTop = g.createRadialGradient(W * 0.5, H * 0.08, 10, W * 0.5, H * 0.08, W * 0.95);
    glowTop.addColorStop(0, 'rgba(92,116,226,.30)');
    glowTop.addColorStop(0.5, 'rgba(60,80,190,.10)');
    glowTop.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glowTop;
    g.fillRect(0, 0, W, H);

    const glowGold = g.createRadialGradient(W * 0.82, H * 0.88, 10, W * 0.82, H * 0.88, W * 0.7);
    glowGold.addColorStop(0, 'rgba(230,197,124,.10)');
    glowGold.addColorStop(1, 'rgba(230,197,124,0)');
    g.fillStyle = glowGold;
    g.fillRect(0, 0, W, H);

    // 细微网格
    g.strokeStyle = 'rgba(190,206,255,.028)';
    g.lineWidth = 1;
    for (let y = 40; y < H; y += 40) {
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke();
    }
    for (let x = 35; x < W; x += 35) {
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke();
    }

    // 星空
    const rng = mulberry32(20250808);
    for (let i = 0; i < 78; i++) {
      const x = rng() * W, y = rng() * H * 0.94;
      const rr = 0.35 + rng() * 1.1;
      const a = 0.12 + rng() * 0.5;
      g.fillStyle = 'rgba(230,236,255,' + a.toFixed(3) + ')';
      g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      if (rng() > 0.9) {
        g.fillStyle = 'rgba(255,232,170,' + (a * 0.8).toFixed(3) + ')';
        g.beginPath(); g.arc(x, y, rr * 1.8, 0, TAU); g.fill();
      }
    }

    // 底部圣光弧
    g.strokeStyle = 'rgba(240,208,140,.10)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.ellipse(W / 2, H + 40, W * (0.42 + i * 0.16), 130 + i * 46, 0, Math.PI, TAU); g.stroke();
    }

    // 暗角
    const vg = g.createRadialGradient(W / 2, H * 0.45, H * 0.28, W / 2, H * 0.5, H * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2,4,14,.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    bgCanvas = c;
  }

  function drawDangerLine(g) {
    const active = dangerState || dangerTimer > 0.04;
    const t = clamp(dangerTimer / DANGER_LIMIT, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(gameTime * 14);

    g.save();
    if (active) {
      const band = g.createLinearGradient(0, DANGER_Y - 30, 0, DANGER_Y + 8);
      band.addColorStop(0, 'rgba(255,72,96,0)');
      band.addColorStop(1, 'rgba(255,72,96,' + (0.10 + 0.14 * pulse).toFixed(3) + ')');
      g.fillStyle = band;
      g.fillRect(0, DANGER_Y - 30, W, 38);
    }
    g.setLineDash([7, 7]);
    g.lineDashOffset = -gameTime * 26;
    g.lineWidth = active ? 2.2 : 1.2;
    g.strokeStyle = active
      ? 'rgba(255,96,118,' + (0.6 + 0.35 * pulse).toFixed(3) + ')'
      : 'rgba(240,208,140,.22)';
    g.beginPath(); g.moveTo(6, DANGER_Y); g.lineTo(W - 6, DANGER_Y); g.stroke();
    g.setLineDash([]);

    if (active) {
      g.fillStyle = 'rgba(255,120,136,.95)';
      g.fillRect(6, DANGER_Y - 3.5, (W - 12) * t, 3);
      g.strokeStyle = 'rgba(255,160,172,.55)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(6, DANGER_Y - 5); g.lineTo(W - 6, DANGER_Y - 5); g.stroke();

      const left = Math.max(0, DANGER_LIMIT - dangerTimer);
      const label = '警戒 ' + left.toFixed(1) + 's';
      g.font = '700 12px ' + LATIN;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = g.measureText(label).width;
      roundRect(g, W / 2 - tw / 2 - 11, DANGER_Y - 30, tw + 22, 20, 10);
      g.fillStyle = 'rgba(44,10,20,.86)';
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = 'rgba(255,120,136,' + (0.55 + 0.35 * pulse).toFixed(3) + ')';
      g.stroke();
      g.fillStyle = '#ffd6dc';
      g.fillText(label, W / 2, DANGER_Y - 19.6);
    }
    g.restore();
  }

  function drawBall(g, b) {
    const sp = sprites[b.tier];
    if (!sp) return;
    const t = clamp(b.pop, 0, 1);
    const s = t < 1 ? Math.max(0.15, easeOutBack(t)) : 1;
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.angle);
    g.scale(s, s);
    g.drawImage(sp.c, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
    g.restore();
  }

  function drawAimAndCurrent(g) {
    if (state !== 'playing' || cooldown > 0) return;
    const r = RADII[currentTier];
    const ax = clamp(aimX, r + 1, W - r - 1);
    const bob = Math.sin(gameTime * 3.4) * 2.2;
    const strong = dragging ? 0.8 : 0.42;

    g.save();
    // 瞄准虚线
    const topY = SPAWN_Y + r + 6;
    const grad = g.createLinearGradient(0, topY, 0, H);
    grad.addColorStop(0, 'rgba(255,232,170,' + strong + ')');
    grad.addColorStop(0.72, 'rgba(255,232,170,' + (strong * 0.34).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(255,232,170,0)');
    g.strokeStyle = grad;
    g.lineWidth = dragging ? 2 : 1.3;
    g.setLineDash([5, 9]);
    g.lineDashOffset = -gameTime * 46;
    g.beginPath(); g.moveTo(ax, topY); g.lineTo(ax, H - 6); g.stroke();
    g.setLineDash([]);

    // 落点弧
    g.strokeStyle = 'rgba(255,232,170,' + (dragging ? 0.9 : 0.45) + ')';
    g.lineWidth = 2;
    g.beginPath(); g.ellipse(ax, H - 5, r * 0.82, 4, 0, 0, TAU); g.stroke();

    // 当前待掉落萌王
    const sp = sprites[currentTier];
    if (sp) {
      g.globalAlpha = dragging ? 1 : 0.9;
      g.translate(ax, SPAWN_Y + bob);
      g.drawImage(sp.c, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
    }
    g.restore();
  }

  function drawEffects(g) {
    // 冲击波圆环
    for (let i = 0; i < fx.rings.length; i++) {
      const r = fx.rings[i];
      const k = 1 - r.life / r.max;
      const rad = lerp(r.r0, r.r1, easeOutCubic(k));
      const a = Math.max(0, (1 - k) * 0.85);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = hexA(r.color, a);
      g.lineWidth = Math.max(0.6, r.lw * (1 - k * 0.72));
      g.beginPath(); g.arc(r.x, r.y, rad, 0, TAU); g.stroke();
      g.restore();
    }

    // 粒子
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < fx.particles.length; i++) {
      const p = fx.particles[i];
      const k = clamp(p.life / p.max, 0, 1);
      const a = k > 0.65 ? 1 : k / 0.65;
      g.globalAlpha = a;
      g.fillStyle = p.color;
      if (p.star) {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.life * 5 + i);
        const s = p.size * (0.6 + 0.7 * k);
        g.beginPath();
        g.moveTo(0, -s * 1.9); g.lineTo(s * 0.55, -s * 0.55); g.lineTo(s * 1.9, 0); g.lineTo(s * 0.55, s * 0.55);
        g.lineTo(0, s * 1.9); g.lineTo(-s * 0.55, s * 0.55); g.lineTo(-s * 1.9, 0); g.lineTo(-s * 0.55, -s * 0.55);
        g.closePath(); g.fill();
        g.restore();
      } else {
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.45 + 0.55 * k), 0, TAU); g.fill();
      }
    }
    g.restore();

    // 飘字
    for (let i = 0; i < fx.texts.length; i++) {
      const t = fx.texts[i];
      const k = 1 - t.life / t.max;
      const alpha = k < 0.68 ? 1 : Math.max(0, (1 - k) / 0.32);
      const sc = k < 0.16 ? 0.55 + easeOutBack(k / 0.16) * 0.45 : 1;
      g.save();
      g.globalAlpha = alpha;
      g.translate(t.x, t.y);
      g.scale(sc, sc);
      g.font = '800 ' + t.size + 'px ' + SANS;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = Math.max(2.5, t.size * 0.22);
      g.strokeStyle = 'rgba(8,10,26,.82)';
      g.lineJoin = 'round';
      g.strokeText(t.str, 0, 0);
      g.fillStyle = t.color;
      g.fillText(t.str, 0, 0);
      g.restore();
    }
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 背景
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, W, H);
    else { ctx.fillStyle = '#070c20'; ctx.fillRect(0, 0, W, H); }

    drawDangerLine(ctx);

    // 震屏
    ctx.save();
    if (fx.shakeT > 0 && fx.shakeDur > 0) {
      const k = fx.shakeT / fx.shakeDur;
      const m = fx.shakeMag * k * k;
      ctx.translate(rand(-m, m), rand(-m, m));
    }

    if (state === 'playing') drawAimAndCurrent(ctx);

    for (let i = 0; i < balls.length; i++) drawBall(ctx, balls[i]);
    drawEffects(ctx);
    ctx.restore();

    // 爆闪
    if (fx.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, H * 0.72);
      fg.addColorStop(0, 'rgba(255,240,200,' + (fx.flash * 0.62).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(255,200,110,' + (fx.flash * 0.25).toFixed(3) + ')');
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  /* ───────────────────────── 11. UI 更新 ───────────────────────── */
  let props = { shake: 1, swap: 2 };
  let bumpTimer = 0, boardToastTimer = 0, toastTimer = 0, crownTimer = 0, swapTimer = 0;

  function showToast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-show'), ms || 1900);
  }
  function showBoardToast(msg, ms) {
    el.boardToast.textContent = msg;
    el.boardToast.classList.add('is-show');
    clearTimeout(boardToastTimer);
    boardToastTimer = setTimeout(() => el.boardToast.classList.remove('is-show'), ms || 1700);
  }
  function showCrownBanner(text) {
    el.crownText.textContent = text;
    el.crownBanner.classList.remove('is-show');
    void el.crownBanner.offsetWidth;
    el.crownBanner.classList.add('is-show');
    clearTimeout(crownTimer);
    crownTimer = setTimeout(() => el.crownBanner.classList.remove('is-show'), 2700);
  }
  function hideHint() {
    if (!hintVisible) return;
    hintVisible = false;
    el.boardHint.classList.add('is-hidden');
  }

  function currentBest() {
    return Math.max(stats ? stats.prevBest : 0, stats ? stats.score : 0);
  }
  function updateScoreUI(bump) {
    el.scoreVal.textContent = fmt(stats.score);
    el.bestVal.textContent = fmt(currentBest());
    if (bump) {
      el.scoreVal.classList.remove('is-bump');
      void el.scoreVal.offsetWidth;
      el.scoreVal.classList.add('is-bump');
      clearTimeout(bumpTimer);
      bumpTimer = setTimeout(() => el.scoreVal.classList.remove('is-bump'), 170);
    }
  }
  function updateComboUI() {
    el.comboVal.textContent = '×' + (stats ? stats.maxCombo : 0);
  }
  function updateNextUI(animate) {
    const year = mode.years[nextTier - 1];
    const ch = CHARACTERS[year];
    el.nextImg.src = 'images/' + year + '.jpg';
    el.nextImg.alt = ch.name;
    el.nextName.textContent = ch.name;
    el.nextYear.textContent = year + ' · 第 ' + nextTier + ' 阶';
    if (animate) {
      el.nextOrb.classList.remove('is-swap');
      void el.nextOrb.offsetWidth;
      el.nextOrb.classList.add('is-swap');
      clearTimeout(swapTimer);
      swapTimer = setTimeout(() => el.nextOrb.classList.remove('is-swap'), 460);
    }
  }
  function updatePropsUI() {
    el.shakeCount.textContent = String(props.shake);
    el.swapCount.textContent = String(props.swap);
    const dis = state !== 'playing';
    el.propShake.disabled = dis || props.shake <= 0;
    el.propSwap.disabled = dis || props.swap <= 0;
  }
  function applySoundUI(on) {
    el.soundBtn.classList.toggle('is-muted', !on);
    el.soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.soundLabel.textContent = on ? '音效开' : '音效关';
  }
  function toggleSound(force) {
    const on = force === undefined ? !Sound.isEnabled() : !!force;
    Sound.setEnabled(on);
    store.set(SOUND_KEY, on ? '1' : '0');
    applySoundUI(on);
    if (on) Sound.click();
  }

  /* ───────────────────────── 12. 对局流程 ───────────────────────── */
  function startGame(key) {
    const k = normalizeMode(key === undefined ? modeKey : key);
    modeKey = k;
    mode = MODES[modeKey];

    clearTimeout(overTimeout);
    el.overModal.hidden = true;
    el.confirmModal.hidden = true;

    const tabs = el.modeTabs.querySelectorAll('.mode-tab');
    for (let i = 0; i < tabs.length; i++) {
      const on = normalizeMode(tabs[i].dataset.mode) === modeKey;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    rebuildSprites();
    buildLegend();
    resetRound();
    showBoardToast(mode.en + ' · ' + mode.desc, 1800);
  }

  function resetRound() {
    clearTimeout(overTimeout);
    balls = [];
    nextId = 1;
    initPhysicsWorld();
    fx.particles.length = 0;
    fx.rings.length = 0;
    fx.texts.length = 0;
    fx.flash = 0;
    fx.shakeT = 0;
    fx.shakeMag = 0;
    mergePairs.length = 0;
    mergeMarked.clear();
    unlocked.clear();

    stats = newStats();
    stats.prevBest = parseInt(store.get(bestKey(modeKey), '0'), 10) || 0;
    currentTier = randTier();
    nextTier = randTier();
    if (nextTier === currentTier) nextTier = randTier();
    aimX = W / 2;
    cooldown = 0;
    dangerTimer = 0;
    dangerState = false;
    comboLeft = 0;
    gameTime = 0;
    accumulator = 0;
    paused = false;
    dragging = false;
    pointerId = null;
    props = { shake: 1, swap: 2 };
    state = 'playing';

    el.boardFrame.classList.remove('is-danger');
    el.crownBanner.classList.remove('is-show');
    hintVisible = true;
    el.boardHint.classList.remove('is-hidden');

    refreshLegend();
    updateScoreUI(false);
    updateComboUI();
    updateNextUI(false);
    updatePropsUI();
  }

  function aimLimit(x) {
    const r = RADII[currentTier];
    return clamp(x, r + 1, W - r - 1);
  }

  function dropBall() {
    if (state !== 'playing' || paused || cooldown > 0) return;
    if (!el.overModal.hidden) return;

    const tier = currentTier;
    const r = RADII[tier];
    const year = mode.years[tier - 1];
    const x = aimLimit(aimX);
    const body = createBallBody(x, SPAWN_Y, r, 0);
    Body.setVelocity(body, { x: 0, y: 1.0 });
    const b = {
      id: nextId++, tier: tier, year: year, r: r,
      x: x, y: SPAWN_Y, angle: 0, body: body,
      landed: false, dead: false, pop: 0.55
    };
    body.ballRef = b;
    Composite.add(engine.world, body);
    balls.push(b);
    stats.drops++;
    registerBestTier(tier);
    unlockTier(tier, true);

    cooldown = DROP_COOLDOWN;
    currentTier = nextTier;
    nextTier = randTier();
    aimX = aimLimit(aimX);
    updateNextUI(true);
    updatePropsUI();
    hideHint();
  }

  function gameOver() {
    if (state !== 'playing') return;
    state = 'over';
    dragging = false;
    paused = false;
    dangerState = false;
    el.boardFrame.classList.remove('is-danger');
    Sound.gameOver();
    shakeTrigger(8, 0.5);

    const prev = stats.prevBest;
    stats.newRecord = stats.score > prev && stats.score > 0;
    const best = Math.max(prev, stats.score);
    stats.prevBest = best;
    store.set(bestKey(modeKey), best);
    updateScoreUI(false);
    updatePropsUI();

    clearTimeout(overTimeout);
    overTimeout = setTimeout(showResult, 820);
  }

  function showResult() {
    if (state !== 'over') return;
    const t = clamp(stats.bestTier || 1, 1, MAX_TIER);
    const year = stats.bestYear || mode.years[t - 1];
    const ch = CHARACTERS[year] || CHARACTERS[mode.years[t - 1]];

    el.resultMode.textContent = mode.label + ' · ' + mode.en;
    el.resultAvatarImg.src = 'images/' + year + '.jpg';
    el.resultAvatarImg.alt = ch.name;
    el.resultTierBadge.textContent = '第 ' + t + ' 阶';
    el.resultCharName.textContent = ch.name;
    el.resultCharYear.textContent = ch.full + ' · ' + year + ' 年世萌冠军';
    el.resultScore.textContent = fmt(stats.score);
    el.newRecordBadge.hidden = !stats.newRecord;
    el.resultBest.textContent = fmt(Math.max(stats.prevBest, stats.score));
    el.resultMerges.textContent = String(stats.merges);
    el.resultCombo.textContent = '×' + stats.maxCombo;
    if (stats.newRecord) {
      el.resultTip.textContent = '刷新历史最高分！皇冠为你加冕，下一局继续冲击更高纪录吧。';
    } else if (stats.crowns > 0) {
      el.resultTip.textContent = '终极皇冠已加冕并触发爆裂，下一局继续挑战更高分吧。';
    } else {
      el.resultTip.textContent = '皇冠已为你加冕，下一局继续挑战更高分吧。';
    }
    el.overModal.hidden = false;
  }

  function requestRestart() {
    if (state === 'playing' && (stats.score > 0 || balls.length > 0)) {
      paused = true;
      dragging = false;
      pointerId = null;
      el.confirmModal.hidden = false;
      Sound.click();
    } else {
      Sound.click();
      startGame(modeKey);
    }
  }
  function closeConfirm() {
    el.confirmModal.hidden = true;
    if (state === 'playing') paused = false;
    accumulator = 0;
    lastTime = 0;
  }

  /* ───────────────────────── 13. 道具 ───────────────────────── */
  function useShake() {
    if (state !== 'playing' || paused || props.shake <= 0) return;
    props.shake--;
    updatePropsUI();
    Sound.shake();
    el.propShake.classList.remove('is-shaking');
    void el.propShake.offsetWidth;
    el.propShake.classList.add('is-shaking');
    setTimeout(() => el.propShake.classList.remove('is-shaking'), 540);

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.dead) continue;
      Body.setVelocity(b.body, {
        x: b.body.velocity.x + rand(-4.0, 4.0),
        y: b.body.velocity.y - rand(2.5, 6.2)
      });
      Body.setAngularVelocity(b.body, b.body.angularVelocity + rand(-0.08, 0.08));
      b.landed = true;
      capBodySpeed(b.body);
    }
    shakeTrigger(6, 0.45);
    addFloat(W / 2, H * 0.42, '摇一摇！', '#ffe9b5', 20);
    showBoardToast('摇一摇：盒内萌王抖了三抖～');
  }

  function useSwap() {
    if (state !== 'playing' || paused || props.swap <= 0) return;
    props.swap--;
    let t = currentTier;
    for (let i = 0; i < 6 && t === currentTier; i++) t = randTier();
    currentTier = t;
    aimX = aimLimit(aimX);
    updatePropsUI();
    Sound.swap();
    const swapped = CHARACTERS[mode.years[currentTier - 1]];
    showBoardToast('换一个：已切换为 ' + swapped.name + '（第 ' + currentTier + ' 阶）');
  }

  /* ───────────────────────── 14. 输入绑定 ───────────────────────── */
  let dragging = false;
  let pointerId = null;

  function localX(clientX) {
    const rect = el.canvas.getBoundingClientRect();
    if (!rect.width) return aimX;
    return clamp(((clientX - rect.left) / rect.width) * W, 0, W);
  }

  function bindEvents() {
    // 指针拖动瞄准 / 松手掉落
    el.canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      Sound.ensure();
      if (state !== 'playing' || paused) return;
      e.preventDefault();
      dragging = true;
      pointerId = e.pointerId;
      try { el.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      aimX = aimLimit(localX(e.clientX));
      hideHint();
    });
    el.canvas.addEventListener('pointermove', e => {
      if (dragging && e.pointerId === pointerId) {
        e.preventDefault();
        aimX = aimLimit(localX(e.clientX));
      } else if (e.pointerType === 'mouse' && state === 'playing' && !paused) {
        aimX = aimLimit(localX(e.clientX));
      }
    });
    const release = e => {
      if (!dragging || e.pointerId !== pointerId) return;
      dragging = false;
      pointerId = null;
      try { el.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (state === 'playing' && !paused) dropBall();
    };
    el.canvas.addEventListener('pointerup', release);
    el.canvas.addEventListener('pointercancel', e => {
      if (e.pointerId === pointerId) { dragging = false; pointerId = null; }
    });
    el.canvas.addEventListener('contextmenu', e => e.preventDefault());

    // 键盘
    window.addEventListener('keydown', e => {
      const key = e.key;
      if (!el.confirmModal.hidden) {
        if (key === 'Escape') { e.preventDefault(); closeConfirm(); }
        else if (key === 'Enter') { e.preventDefault(); closeConfirm(); Sound.click(); startGame(modeKey); }
        return;
      }
      if (!el.overModal.hidden) {
        if (key === 'Enter') { e.preventDefault(); Sound.click(); startGame(modeKey); }
        return;
      }
      if (key === 'm' || key === 'M') { toggleSound(); return; }
      if (key === 'r' || key === 'R') { requestRestart(); return; }
      if (state !== 'playing' || paused) return;
      if (key === 'a' || key === 'A' || key === 'ArrowLeft') {
        e.preventDefault();
        aimX = aimLimit(aimX - (e.shiftKey ? 6 : 16));
        hideHint();
      } else if (key === 'd' || key === 'D' || key === 'ArrowRight') {
        e.preventDefault();
        aimX = aimLimit(aimX + (e.shiftKey ? 6 : 16));
        hideHint();
      } else if (e.code === 'Space' || key === ' ') {
        e.preventDefault();
        if (!e.repeat) { hideHint(); dropBall(); }
      }
    });

    // 顶栏按钮
    el.soundBtn.addEventListener('click', () => toggleSound());
    el.restartBtn.addEventListener('click', requestRestart);

    // 篇章切换
    const tabs = el.modeTabs.querySelectorAll('.mode-tab');
    for (let i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', () => {
        const key = normalizeMode(tabs[i].dataset.mode);
        if (key === modeKey) {
          if (state === 'over' && !el.overModal.hidden) { Sound.click(); startGame(modeKey); }
          else showBoardToast('已是当前篇章：' + MODES[key].label);
          return;
        }
        Sound.click();
        startGame(key);
      });
    }

    // 道具
    el.propShake.addEventListener('click', useShake);
    el.propSwap.addEventListener('click', useSwap);

    // 结算弹窗
    el.btnAgain.addEventListener('click', () => { Sound.click(); startGame(modeKey); });
    el.btnPoster.addEventListener('click', exportPoster);
    if (el.overModal) {
      el.overModal.addEventListener('click', e => { if (e.target === el.overModal) { /* 不关闭，避免误触 */ } });
    }

    // 确认弹窗
    el.confirmCancel.addEventListener('click', () => { Sound.click(); closeConfirm(); });
    el.confirmOk.addEventListener('click', () => { Sound.click(); closeConfirm(); startGame(modeKey); });
    el.confirmModal.addEventListener('click', e => { if (e.target === el.confirmModal) closeConfirm(); });

    // 窗口 / 可见性
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    document.addEventListener('visibilitychange', () => {
      lastTime = 0;
      accumulator = 0;
      if (document.hidden) { dragging = false; pointerId = null; }
    });
    window.addEventListener('blur', () => { dragging = false; pointerId = null; });
  }

  let resizeTimer = 0;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const d = clamp(window.devicePixelRatio || 1, 1, 3);
      if (Math.abs(d - DPR) > 0.01) {
        DPR = d;
        el.canvas.width = Math.round(W * DPR);
        el.canvas.height = Math.round(H * DPR);
        buildBackground();
        rebuildSprites();
      }
    }, 160);
  }

  /* ───────────────────────── 15. 战绩图导出（Canvas → PNG） ───────────────────────── */
  function drawPoster(includeAvatar, avatarImg) {
    const PW = 750, PH = 1060;
    const c = document.createElement('canvas');
    c.width = PW; c.height = PH;
    const g = c.getContext('2d');
    const t = clamp(stats.bestTier || 1, 1, MAX_TIER);
    const year = stats.bestYear || mode.years[t - 1];
    const ch = CHARACTERS[year] || CHARACTERS[mode.years[t - 1]];
    const best = Math.max(stats.prevBest, stats.score);

    // 背景
    const bg = g.createLinearGradient(0, 0, 0, PH);
    bg.addColorStop(0, '#17255e');
    bg.addColorStop(0.45, '#0b1335');
    bg.addColorStop(1, '#05081c');
    g.fillStyle = bg;
    g.fillRect(0, 0, PW, PH);

    let rg = g.createRadialGradient(PW / 2, 0, 20, PW / 2, 0, PW * 0.95);
    rg.addColorStop(0, 'rgba(102,126,238,.42)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, PW, PH * 0.72);

    rg = g.createRadialGradient(PW / 2, PH * 0.8, 20, PW / 2, PH * 0.8, PW * 0.72);
    rg.addColorStop(0, 'rgba(230,197,124,.20)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, PW, PH);

    // 星点
    const rng = mulberry32(year * 131 + t * 17 + 7);
    for (let i = 0; i < 110; i++) {
      const x = rng() * PW, y = rng() * PH * 0.86;
      const rr = 0.5 + rng() * 1.8;
      g.fillStyle = 'rgba(232,238,255,' + (0.10 + rng() * 0.45).toFixed(3) + ')';
      g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
    }

    // 边框
    g.strokeStyle = 'rgba(230,197,124,.72)';
    g.lineWidth = 3;
    roundRect(g, 26, 26, PW - 52, PH - 52, 36);
    g.stroke();
    g.strokeStyle = 'rgba(230,197,124,.24)';
    g.lineWidth = 1.5;
    roundRect(g, 40, 40, PW - 80, PH - 80, 27);
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';

    // 标题
    g.fillStyle = '#e6c57c';
    g.font = '700 21px ' + LATIN;
    g.fillText('♛  FINAL RECORD  ♛', PW / 2, 92);
    g.fillStyle = '#f5dfae';
    g.font = '700 62px ' + SERIF;
    g.fillText('合成大萌王', PW / 2, 162);
    g.fillStyle = 'rgba(214,204,180,.88)';
    g.font = '400 21px ' + SANS;
    g.fillText(mode.label + ' · ' + mode.en + ' · 本局战绩', PW / 2, 216);

    // 分隔线
    const sep = g.createLinearGradient(120, 0, PW - 120, 0);
    sep.addColorStop(0, 'rgba(230,197,124,0)');
    sep.addColorStop(0.5, 'rgba(230,197,124,.8)');
    sep.addColorStop(1, 'rgba(230,197,124,0)');
    g.strokeStyle = sep;
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(120, 248); g.lineTo(PW - 120, 248); g.stroke();

    // 头像
    const ax = PW / 2, ay = 408, ar = 132;
    const halo = g.createRadialGradient(ax, ay, ar * 0.9, ax, ay, ar + 46);
    halo.addColorStop(0, 'rgba(255,214,120,.55)');
    halo.addColorStop(1, 'rgba(255,214,120,0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(ax, ay, ar + 46, 0, TAU); g.fill();

    g.save();
    g.beginPath(); g.arc(ax, ay, ar, 0, TAU); g.clip();
    g.fillStyle = '#182452';
    g.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
    if (includeAvatar && avatarImg) {
      const iw = avatarImg.naturalWidth, ih = avatarImg.naturalHeight;
      const side = Math.min(iw, ih);
      g.drawImage(avatarImg, (iw - side) / 2, (ih - side) / 2, side, side, ax - ar, ay - ar, ar * 2, ar * 2);
    } else {
      const fb = g.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
      fb.addColorStop(0, TIER_COLORS[t]);
      fb.addColorStop(1, '#1b2a5c');
      g.fillStyle = fb;
      g.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
      g.fillStyle = 'rgba(10,14,36,.30)';
      g.beginPath(); g.arc(ax, ay, ar * 0.98, 0, TAU); g.fill();
      g.fillStyle = '#fff3d4';
      g.font = '700 ' + Math.round(ar * 0.95) + 'px ' + SERIF;
      g.fillText(ch.name.charAt(0), ax, ay - ar * 0.06);
      g.fillStyle = 'rgba(255,236,186,.92)';
      g.font = '700 ' + Math.round(ar * 0.26) + 'px ' + LATIN;
      g.fillText(String(year), ax, ay + ar * 0.52);
    }
    const gl = g.createRadialGradient(ax - ar * 0.4, ay - ar * 0.46, ar * 0.04, ax - ar * 0.2, ay - ar * 0.2, ar * 1.15);
    gl.addColorStop(0, 'rgba(255,255,255,.32)');
    gl.addColorStop(0.4, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(0,0,0,.32)');
    g.fillStyle = gl;
    g.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
    g.restore();

    g.strokeStyle = TIER_COLORS[t];
    g.lineWidth = 8;
    g.beginPath(); g.arc(ax, ay, ar - 4, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,246,220,.9)';
    g.lineWidth = 3;
    g.beginPath(); g.arc(ax, ay, ar - 13, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(240,208,140,.5)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(ax, ay, ar + 10, 0, TAU); g.stroke();

    // 皇冠
    g.font = '700 46px ' + SERIF;
    g.fillStyle = '#fff1c4';
    g.fillText('♛', ax, ay - ar - 26);

    // 阶数徽章
    const badge = '第 ' + t + ' 阶 · ' + year;
    g.font = '700 21px ' + SANS;
    const bw = g.measureText(badge).width + 38;
    roundRect(g, ax - bw / 2, ay + ar - 16, bw, 34, 17);
    const bgr = g.createLinearGradient(0, ay + ar - 16, 0, ay + ar + 18);
    bgr.addColorStop(0, '#fbeed0');
    bgr.addColorStop(1, '#d9b264');
    g.fillStyle = bgr;
    g.fill();
    g.fillStyle = '#1b1608';
    g.fillText(badge, ax, ay + ar + 2);

    // 角色名
    g.fillStyle = '#f3e2b6';
    g.font = '700 48px ' + SERIF;
    g.fillText(ch.name, PW / 2, 612);
    g.fillStyle = 'rgba(206,196,172,.86)';
    g.font = '400 21px ' + SANS;
    g.fillText(ch.full + ' · ' + year + ' 年世萌冠军', PW / 2, 658);

    // 得分
    g.fillStyle = 'rgba(206,196,172,.72)';
    g.font = '400 19px ' + SANS;
    g.fillText('最 终 得 分', PW / 2, 706);
    g.fillStyle = '#ffdf9e';
    g.font = '700 92px ' + LATIN;
    g.fillText(fmt(stats.score), PW / 2, 766);
    if (stats.newRecord) {
      g.font = '700 20px ' + SANS;
      const nr = '★ 新纪录 ★';
      const nw = g.measureText(nr).width + 34;
      roundRect(g, PW / 2 - nw / 2, 812, nw, 32, 16);
      const ng = g.createLinearGradient(0, 812, 0, 844);
      ng.addColorStop(0, '#ffe9b0');
      ng.addColorStop(1, '#f0b85c');
      g.fillStyle = ng;
      g.fill();
      g.fillStyle = '#3a1d05';
      g.fillText(nr, PW / 2, 829);
    }

    // 三项统计
    const cells = [
      ['历史最高分', fmt(best)],
      ['合成次数', String(stats.merges)],
      ['最大连击', '×' + stats.maxCombo]
    ];
    const cw = 186, chh = 96, gap = 16;
    const totalW = cw * 3 + gap * 2;
    const sx0 = (PW - totalW) / 2;
    const sy = 874;
    for (let i = 0; i < 3; i++) {
      const x = sx0 + i * (cw + gap);
      roundRect(g, x, sy, cw, chh, 18);
      g.fillStyle = 'rgba(7,12,30,.55)';
      g.fill();
      g.strokeStyle = 'rgba(226,196,132,.26)';
      g.lineWidth = 1.5;
      g.stroke();
      g.fillStyle = 'rgba(206,196,172,.72)';
      g.font = '400 18px ' + SANS;
      g.fillText(cells[i][0], x + cw / 2, sy + 32);
      g.fillStyle = '#f0dfb8';
      g.font = '700 32px ' + LATIN;
      g.fillText(cells[i][1], x + cw / 2, sy + 68);
    }

    // 底部
    const d = new Date();
    const ds = d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
    g.fillStyle = 'rgba(180,170,150,.62)';
    g.font = '400 17px ' + SANS;
    g.fillText(ds + ' · 合成大萌王 · ISML 2008–2025 历届萌王合成挑战', PW / 2, PH - 66);
    return c;
  }

  function triggerDownload(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { document.body.removeChild(a); } catch (e) { /* ignore */ }
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function exportPoster() {
    const t = clamp(stats.bestTier || 1, 1, MAX_TIER);
    const year = stats.bestYear || mode.years[t - 1];
    const name = '合成大萌王-' + mode.label + '-' + year + '-' + stats.score + '分.png';
    const info = images[year];
    const img = info && info.ok ? info.img : null;
    let done = false;

    const save = (canvas, vec) => {
      try {
        canvas.toBlob(blob => {
          if (blob) {
            triggerDownload(blob, name);
            showToast(vec ? '战绩图已保存（矢量版）' : '战绩图已保存');
          } else {
            vectorFallback();
          }
        }, 'image/png');
      } catch (err) {
        vectorFallback();
      }
    };
    const vectorFallback = () => {
      if (done) return;
      try {
        done = true;
        const c2 = drawPoster(false, null);
        c2.toBlob(blob => {
          if (blob) { triggerDownload(blob, name); showToast('战绩图已保存（矢量版）'); }
          else showToast('当前浏览器不支持导出图片');
        }, 'image/png');
      } catch (err2) {
        showToast('当前浏览器不支持导出图片');
      }
    };

    try {
      save(drawPoster(!!img, img), false);
    } catch (err) {
      vectorFallback();
    }
  }

  /* ───────────────────────── 16. 主循环与启动 ───────────────────────── */
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTime) lastTime = ts;
    let dt = (ts - lastTime) / 1000;
    lastTime = ts;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;

    if (!paused) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= FIXED_DT && guard < 6) {
        stepPhysics(FIXED_DT);
        accumulator -= FIXED_DT;
        guard++;
      }
      if (guard >= 6) accumulator = 0;
    } else {
      accumulator = 0;
    }
    render();
  }

  function init() {
    DPR = clamp(window.devicePixelRatio || 1, 1, 3);
    el.canvas.width = Math.round(W * DPR);
    el.canvas.height = Math.round(H * DPR);
    buildBackground();

    const savedSound = store.get(SOUND_KEY, '1');
    const soundOn = savedSound !== '0';
    Sound.setEnabled(soundOn);
    applySoundUI(soundOn);

    loadImages();
    rebuildSprites();

    const activeTab = el.modeTabs.querySelector('.mode-tab.is-active') || el.modeTabs.querySelector('.mode-tab');
    const initialMode = normalizeMode(activeTab ? activeTab.dataset.mode : 'allstar');
    bindEvents();
    startGame(initialMode);
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
