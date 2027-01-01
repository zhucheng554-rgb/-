/*
 * 墨韵象棋 · 楚汉争锋 —— 界面交互、古风渲染与音效 (app.js)
 * 与 engine.js 精确对接：
 *   window.XiangqiEngine.createGame() / findBestMove(board, side, difficulty, options)
 *   棋盘：idx = y * 9 + x，y = 0 为黑方底线（上方），y = 9 为红方底线（下方）；红正黑负。
 *   RED = 1, BLACK = -1；难度 key：beginner / casual / master / grandmaster。
 */
(function () {
  'use strict';

  var E = window.XiangqiEngine;
  function $(id) { return document.getElementById(id); }

  if (!E) {
    var st = $('boardStage');
    if (st) {
      st.innerHTML = '<div style="font-family:KaiTi,STKaiti,serif;font-size:18px;color:#a81c1c;padding:24px;text-align:center;line-height:1.8">未能载入棋局引擎 engine.js，<br>请确认 index.html、engine.js、app.js 位于同一目录。</div>';
    }
    return;
  }

  /* ======================================================================
   * 常量与工具
   * ==================================================================== */
  var RED = E.RED, BLACK = E.BLACK;
  var DIFF_KEYS = ['beginner', 'casual', 'master', 'grandmaster'];
  var CAP_ORDER = [E.ROOK, E.HORSE, E.CANNON, E.ADVISOR, E.ELEPHANT, E.PAWN];
  var INITIAL_COUNTS = [0, 1, 2, 2, 2, 2, 2, 5];
  var VAL = [0, 0, 0, 0, 0, 0, 0, 0];
  (function () {
    for (var t = 2; t <= 7; t++) VAL[t] = E.BASE_VALUES[t];
  })();
  var FONT_KAI = '"STKaiti","KaiTi","Kaiti SC","BiauKai","KaiTi_GB2312","FangSong","SimSun","Songti SC",serif';
  var RED_FILE_LABELS = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
  var MX = 0.94, MY = 1.04;                        // 棋盘逻辑留白（以格宽计）
  var ASPECT = (8 + 2 * MX) / (9 + 2 * MY);       // 棋盘宽高比 ≈ 0.8917
  var ANIM_MS = 180;
  var OWN = Object.prototype.hasOwnProperty;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOutCubic(p) { var q = 1 - p; return 1 - q * q * q; }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fmtTime(ms) {
    if (!(ms >= 0)) return '0ms';
    if (ms < 1000) return Math.round(ms) + 'ms';
    return (ms / 1000).toFixed(2) + 's';
  }
  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
    c.closePath();
    return c;
  }

  /* ======================================================================
   * 状态
   * ==================================================================== */
  var state = {
    mode: 'ai',              // 'ai' | 'pvp'
    difficulty: 'casual',    // beginner | casual | master | grandmaster
    playerSide: RED,         // 人机模式下玩家执子
    sound: true,
    flip: false,
    game: null,
    snapshots: [],           // [{board, side, lastMove, gaveCheck, captured, mover}]
    selected: -1,
    legalTargets: [],        // [{to, capture}]
    hint: null,              // {from, to, notation, score, mateIn, at}
    hintBusy: false,
    thinking: false,
    thinkingStart: 0,
    lastAI: null,            // {depth, timeMs, nodes, book, score, mateIn, difficulty}
    over: null,              // 终局 status 对象
    anim: null,              // {from, to, piece, captured, start, duration}
    replay: { active: false, index: 0 },
    dirty: true
  };

  var dom = {};
  var mainCtx = null;
  var animWaiters = [];
  var aiToken = 0;
  var hintToken = 0;
  var lastThinkUI = 0;
  var toastTimer = 0;
  var layoutScheduled = false;
  var lastLayoutKey = '';

  /* ======================================================================
   * 引擎计算客户端：优先 Blob Web Worker，file:// 受限时无感降级为异步主线程
   * ==================================================================== */
  var client = (function () {
    var worker = null, url = null;
    var ready = false, failed = false;
    var pingTimer = 0, searchToken = 0, nextId = 1;
    var pending = {}, queue = {};

    function workerSource() {
      var factory = window.XiangqiEngineFactory;
      if (typeof factory !== 'function') return null;
      return '(function(){\n' +
        '"use strict";\n' +
        'var engine = (' + factory.toString() + ')();\n' +
        'self.onmessage = function (e) {\n' +
        '  var d = e.data || {};\n' +
        '  if (d.type === "ping") { self.postMessage({ type: "pong", id: d.id }); return; }\n' +
        '  if (d.type === "search") { var res = engine.handleWorkerMessage(d); if (res) self.postMessage(res); }\n' +
        '};\n' +
        '})();';
    }

    function cleanupWorker() {
      clearTimeout(pingTimer);
      ready = false;
      if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
      if (url) { try { URL.revokeObjectURL(url); } catch (e) {} url = null; }
    }

    function fail() {
      if (failed) { cleanupWorker(); }
      var rest = [];
      for (var id in pending) if (OWN.call(pending, id)) rest.push(pending[id]);
      var q = [];
      for (var k in queue) if (OWN.call(queue, k)) q.push(queue[k]);
      pending = {}; queue = {};
      cleanupWorker();
      failed = true;
      for (var i = 0; i < rest.length; i++) asyncRun(rest[i]);
      for (var j = 0; j < q.length; j++) asyncRun(q[j]);
    }

    function ensure() {
      if (failed || worker) return;
      var src = workerSource();
      if (!src || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Worker === 'undefined') {
        fail(); return;
      }
      try {
        var blob = new Blob([src], { type: 'application/javascript' });
        url = URL.createObjectURL(blob);
        worker = new Worker(url);
      } catch (err) {
        fail(); return;
      }
      var w = worker;
      w.onmessage = function (e) {
        var d = e.data || {};
        if (w !== worker) return;
        if (d.type === 'pong') {
          clearTimeout(pingTimer);
          ready = true;
          var q = queue; queue = {};
          for (var k in q) if (OWN.call(q, k)) dispatch(q[k]);
          return;
        }
        if (d.id !== undefined && pending[d.id]) {
          var entry = pending[d.id];
          delete pending[d.id];
          if (entry.token !== searchToken) return;
          if (d.ok) entry.cb(d.result, null);
          else entry.cb(null, d.error || 'engine error');
        }
      };
      w.onerror = function () { if (w === worker) fail(); };
      w.onmessageerror = function () { if (w === worker) fail(); };
      pingTimer = setTimeout(function () {
        if (w === worker && !ready) fail();
      }, 1500);
      try {
        w.postMessage({ type: 'ping', id: 'ping-' + (nextId++) });
      } catch (err) {
        fail();
      }
    }

    function dispatch(entry) {
      if (!worker || !ready) { asyncRun(entry); return; }
      pending[entry.id] = entry;
      try {
        worker.postMessage({
          type: 'search', id: entry.id,
          board: entry.payload.board, side: entry.payload.side,
          difficulty: entry.payload.difficulty, options: entry.payload.options || {}
        });
      } catch (err) {
        delete pending[entry.id];
        asyncRun(entry);
      }
    }

    function asyncRun(entry) {
      if (entry.token !== searchToken) return;
      setTimeout(function () {
        if (entry.token !== searchToken) return;
        var res = null, err = null;
        try {
          res = E.findBestMove(entry.payload.board, entry.payload.side, entry.payload.difficulty, entry.payload.options || {});
        } catch (e) {
          err = String((e && e.message) || e);
        }
        if (entry.token !== searchToken) return;
        try { entry.cb(res, err); } catch (e2) { if (window.console) console.error(e2); }
      }, 30);
    }

    function search(payload, cb) {
      var entry = { id: nextId++, token: searchToken, payload: payload, cb: cb };
      if (failed) { asyncRun(entry); return; }
      if (ready && worker) { dispatch(entry); return; }
      queue[entry.id] = entry;
      ensure();
    }

    function cancel() {
      /* 递增 searchToken 并通过终止 Worker 立即作废所有在途搜索 */
      searchToken++;
      queue = {}; pending = {};
      cleanupWorker();
    }

    function mode() { return failed ? 'async' : (ready ? 'worker' : 'connecting'); }

    return { search: search, cancel: cancel, mode: mode };
  })();

  /* ======================================================================
   * Web Audio 纯合成古风音效
   * ==================================================================== */
  var Sound = (function () {
    var ctx = null, master = null, noiseBuf = null, failed = false;

    function getCtx() {
      if (!state.sound || failed) return null;
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { failed = true; return null; }
        try {
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = 0.9;
          master.connect(ctx.destination);
        } catch (e) { failed = true; ctx = null; return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e2) {} }
      return ctx;
    }
    function ensure() { getCtx(); }

    function noiseSrc(c) {
      if (!noiseBuf) {
        var len = Math.floor(c.sampleRate * 0.6);
        noiseBuf = c.createBuffer(1, len, c.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      var s = c.createBufferSource();
      s.buffer = noiseBuf;
      return s;
    }
    function env(c, t0, peak, attack, decay) {
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0003, peak), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
      return g;
    }
    function tone(c, t0, type, f0, f1, dur, peak, attack) {
      var o = c.createOscillator();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(Math.max(20, f0), t0);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      var g = env(c, t0, peak, attack || 0.004, dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + attack + 0.1);
    }
    function noiseHit(c, t0, freq, q, dur, peak, type) {
      var s = noiseSrc(c);
      var f = c.createBiquadFilter();
      f.type = type || 'bandpass';
      f.frequency.setValueAtTime(freq, t0);
      f.Q.value = q || 1;
      var g = env(c, t0, peak, 0.0015, dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t0); s.stop(t0 + dur + 0.06);
    }
    function pluck(c, t0, freq, peak, dur) {
      tone(c, t0, 'triangle', freq, freq, dur, peak, 0.006);
      tone(c, t0, 'sine', freq * 2, freq * 2, dur * 0.55, peak * 0.32, 0.004);
      tone(c, t0, 'sine', freq * 3, freq * 3, dur * 0.28, peak * 0.14, 0.003);
    }
    function wrap(fn) {
      return function () {
        var c = getCtx(); if (!c) return;
        try { fn(c, c.currentTime + 0.002); } catch (e) {}
      };
    }

    return {
      ensure: ensure,
      /* 选子轻点 */
      select: wrap(function (c, t) {
        tone(c, t, 'sine', 1280, 1160, 0.045, 0.10, 0.003);
        noiseHit(c, t, 3200, 2.0, 0.025, 0.028);
      }),
      /* 柔和的界面点按 */
      soft: wrap(function (c, t) {
        tone(c, t, 'sine', 760, 600, 0.07, 0.08, 0.004);
      }),
      /* 落子：清脆檀木击盘「啪」；吃子：厚重木子相撞 */
      move: function (capture) {
        var c = getCtx(); if (!c) return;
        try {
          var t = c.currentTime + 0.002;
          if (!capture) {
            noiseHit(c, t, 2100, 1.1, 0.05, 0.40);
            tone(c, t, 'sine', 430, 220, 0.052, 0.34, 0.002);
            tone(c, t, 'triangle', 1020, 780, 0.028, 0.11, 0.002);
          } else {
            noiseHit(c, t, 720, 0.9, 0.115, 0.46, 'lowpass');
            noiseHit(c, t, 1250, 1.3, 0.055, 0.30);
            tone(c, t, 'sine', 190, 68, 0.17, 0.55, 0.003);
            tone(c, t + 0.036, 'sine', 380, 210, 0.07, 0.26, 0.003);
            noiseHit(c, t + 0.036, 1700, 1.4, 0.04, 0.22);
          }
        } catch (e) {}
      },
      /* 将军：堂鼓 + 编钟 */
      check: wrap(function (c, t) {
        tone(c, t, 'sine', 132, 48, 0.42, 0.58, 0.004);
        tone(c, t, 'sine', 96, 58, 0.5, 0.34, 0.004);
        noiseHit(c, t, 260, 0.7, 0.06, 0.25, 'lowpass');
        var bell = [[523.25, 0.15], [784.0, 0.095], [1046.5, 0.065], [1568.0, 0.04], [2093.0, 0.022]];
        for (var i = 0; i < bell.length; i++) {
          tone(c, t + 0.05, 'sine', bell[i][0], bell[i][0], 1.0 - i * 0.1, bell[i][1], 0.006);
          tone(c, t + 0.05, 'sine', bell[i][0] * 1.004, bell[i][0] * 1.004, 0.7, bell[i][1] * 0.4, 0.006);
        }
      }),
      /* 终局：五声音阶 */
      result: function (kind) {
        var c = getCtx(); if (!c) return;
        try {
          var t = c.currentTime + 0.02;
          var i;
          if (kind === 'win') {
            var up = [523.25, 587.33, 659.25, 783.99, 880.0];
            for (i = 0; i < up.length; i++) pluck(c, t + i * 0.16, up[i], 0.22, 0.95);
            pluck(c, t + up.length * 0.16, 1046.5, 0.24, 1.2);
            pluck(c, t + up.length * 0.16, 783.99, 0.14, 1.1);
            tone(c, t + up.length * 0.16, 'sine', 130.8, 130.8, 0.9, 0.2, 0.01);
          } else if (kind === 'lose') {
            var down = [659.25, 587.33, 523.25, 440.0, 392.0];
            for (i = 0; i < down.length; i++) {
              pluck(c, t + i * 0.24, down[i], 0.17, 1.15);
              pluck(c, t + i * 0.24, down[i] / 2, 0.12, 1.1);
            }
          } else {
            var flat = [392.0, 523.25, 440.0];
            for (i = 0; i < flat.length; i++) pluck(c, t + i * 0.28, flat[i], 0.18, 1.2);
          }
        } catch (e) {}
      }
    };
  })();

  /* ======================================================================
   * 棋盘几何、离屏背景与棋子精灵
   * ==================================================================== */
  var geo = { ready: false, W: 0, H: 0, dpr: 1, cs: 0, ox: 0, oy: 0, R: 0, bg: null };
  var spriteCache = {};

  function layout() {
    if (!dom.stage || !dom.canvas) return;
    var rect = dom.stage.getBoundingClientRect();
    var aw = Math.floor(rect.width), ah = Math.floor(rect.height);
    if (aw < 60 || ah < 60) return;
    var W = Math.min(aw, ah * ASPECT);
    var H = W / ASPECT;
    if (H > ah) { H = ah; W = H * ASPECT; }
    W = Math.max(120, Math.floor(W));
    H = Math.max(120, Math.floor(H));
    var dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    var key = W + 'x' + H + '@' + dpr;
    if (key === lastLayoutKey && geo.ready) return;
    lastLayoutKey = key;

    dom.canvas.style.width = W + 'px';
    dom.canvas.style.height = H + 'px';
    dom.canvas.width = Math.round(W * dpr);
    dom.canvas.height = Math.round(H * dpr);

    var cs = Math.min(W / (8 + 2 * MX), H / (9 + 2 * MY));
    geo.W = W; geo.H = H; geo.dpr = dpr; geo.cs = cs;
    geo.ox = (W - 8 * cs) / 2;
    geo.oy = (H - 9 * cs) / 2;
    geo.R = cs * 0.44;
    geo.ready = true;
    dom.canvas.style.borderRadius = Math.round(cs * 0.24) + 'px';

    geo.bg = buildBackground(W, H, cs, geo.ox, geo.oy, dpr);
    spriteCache = {};
    state.dirty = true;
  }

  /* ---------- 离屏预渲染棋盘背景 ---------- */
  function buildBackground(W, H, cs, ox, oy, dpr) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
    var c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var rng = mulberry32(0x5eed2024);
    var FR = cs * 0.27;
    var radius = cs * 0.24;
    var i, x, y;

    /* 1. 紫檀 / 花梨木外框 */
    roundRectPath(c, 0, 0, W, H, radius);
    var fg = c.createLinearGradient(0, 0, W, H);
    fg.addColorStop(0, '#5c3019');
    fg.addColorStop(0.24, '#7c4726');
    fg.addColorStop(0.5, '#4a2513');
    fg.addColorStop(0.76, '#6e3e20');
    fg.addColorStop(1, '#2c150a');
    c.fillStyle = fg;
    c.fill();

    /* 木纹 */
    c.save();
    roundRectPath(c, 0, 0, W, H, radius);
    c.clip();
    for (i = 0; i < 96; i++) {
      var gy0 = rng() * H;
      c.beginPath();
      c.moveTo(-12, gy0);
      for (x = -12; x < W + 24; x += 26 + rng() * 44) {
        c.lineTo(x, gy0 + Math.sin(x * 0.011 + i * 1.7) * 3 + (rng() - 0.5) * 5);
      }
      var dark = rng() < 0.68;
      c.strokeStyle = dark ? 'rgba(18,7,2,' + (0.05 + rng() * 0.11).toFixed(3) + ')' : 'rgba(255,182,120,' + (0.03 + rng() * 0.06).toFixed(3) + ')';
      c.lineWidth = 0.6 + rng() * 1.4;
      c.stroke();
    }
    /* 边框高光与内阴影 */
    roundRectPath(c, 1.6, 1.6, W - 3.2, H - 3.2, radius - 1.5);
    c.strokeStyle = 'rgba(255,210,150,0.28)';
    c.lineWidth = 1.4;
    c.stroke();
    roundRectPath(c, 4.4, 4.4, W - 8.8, H - 8.8, radius - 4);
    c.strokeStyle = 'rgba(14,6,2,0.35)';
    c.lineWidth = 2;
    c.stroke();
    c.restore();

    /* 四角古铜回纹细线 */
    (function () {
      var e1 = FR * 0.36, e2 = FR * 0.66;
      var L1 = cs * 0.78, L2 = cs * 0.52;
      var colOut = 'rgba(216,174,98,0.78)', colIn = 'rgba(216,174,98,0.46)';
      var corners = [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]];
      for (var k = 0; k < 4; k++) {
        var co = corners[k];
        c.save();
        c.translate(co[0], co[1]);
        c.scale(co[2], co[3]);
        c.lineJoin = 'miter';
        c.lineCap = 'butt';
        c.strokeStyle = colOut;
        c.lineWidth = Math.max(1.1, cs * 0.022);
        c.beginPath();
        c.moveTo(e1 + L1, e1); c.lineTo(e1, e1); c.lineTo(e1, e1 + L1);
        c.stroke();
        c.strokeStyle = colIn;
        c.lineWidth = Math.max(1, cs * 0.015);
        c.beginPath();
        c.moveTo(e2 + L2, e2); c.lineTo(e2, e2); c.lineTo(e2, e2 + L2);
        c.stroke();
        /* 回纹钩 */
        c.beginPath();
        c.moveTo(e2 + L2 * 0.3, e2 + FR * 0.2); c.lineTo(e2 + FR * 0.2, e2 + FR * 0.2); c.lineTo(e2 + FR * 0.2, e2 + L2 * 0.3);
        c.stroke();
        /* 铜钉 */
        c.fillStyle = 'rgba(226,186,112,0.82)';
        c.beginPath(); c.arc(e1 + L1, e1, cs * 0.028, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(e1, e1 + L1, cs * 0.028, 0, Math.PI * 2); c.fill();
        c.restore();
      }
    })();

    /* 2. 内场：温润老宣纸 / 淡黄花梨 */
    var F = FR;
    var fw = W - 2 * F, fh = H - 2 * F, fr = cs * 0.06;
    roundRectPath(c, F, F, fw, fh, fr);
    var pg = c.createRadialGradient(W * 0.44, H * 0.40, cs * 0.5, W * 0.5, H * 0.5, Math.max(W, H) * 0.74);
    pg.addColorStop(0, '#f2e2bb');
    pg.addColorStop(0.55, '#e9d3a4');
    pg.addColorStop(1, '#d2b17a');
    c.fillStyle = pg;
    c.fill();

    c.save();
    roundRectPath(c, F, F, fw, fh, fr);
    c.clip();
    /* 纸纹 / 木理长纹 */
    for (i = 0; i < 64; i++) {
      var yy = F + rng() * fh;
      c.beginPath();
      c.moveTo(F, yy);
      for (x = F; x <= W - F + cs * 0.6; x += cs * 0.62) {
        c.lineTo(x, yy + Math.sin(x * 0.017 + i * 1.3) * cs * 0.022 + (rng() - 0.5) * 1.6);
      }
      c.strokeStyle = rng() < 0.5
        ? 'rgba(118,78,34,' + (0.03 + rng() * 0.045).toFixed(3) + ')'
        : 'rgba(255,245,216,' + (0.04 + rng() * 0.055).toFixed(3) + ')';
      c.lineWidth = 0.6 + rng() * 1.7;
      c.stroke();
    }
    /* 细纸纤维 */
    for (i = 0; i < 1700; i++) {
      var fx = F + rng() * fw, fy = F + rng() * fh;
      var ang = rng() * Math.PI;
      var len = 2 + rng() * cs * 0.17;
      c.beginPath();
      c.moveTo(fx, fy);
      c.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      c.strokeStyle = rng() < 0.55
        ? 'rgba(108,72,32,' + (0.025 + rng() * 0.065).toFixed(3) + ')'
        : 'rgba(255,248,228,' + (0.05 + rng() * 0.08).toFixed(3) + ')';
      c.lineWidth = 0.5 + rng() * 0.7;
      c.stroke();
    }
    /* 四周做旧暗角 */
    var vg = c.createRadialGradient(W / 2, H / 2, Math.min(fw, fh) * 0.30, W / 2, H / 2, Math.max(fw, fh) * 0.66);
    vg.addColorStop(0, 'rgba(74,44,16,0)');
    vg.addColorStop(0.75, 'rgba(84,50,18,0.07)');
    vg.addColorStop(1, 'rgba(64,36,12,0.24)');
    c.fillStyle = vg;
    c.fillRect(F, F, fw, fh);
    c.restore();

    /* 内场镶边 */
    roundRectPath(c, F, F, fw, fh, fr);
    c.strokeStyle = 'rgba(38,19,7,0.62)';
    c.lineWidth = 2;
    c.stroke();
    roundRectPath(c, F + 1.6, F + 1.6, fw - 3.2, fh - 3.2, fr * 0.9);
    c.strokeStyle = 'rgba(255,236,198,0.30)';
    c.lineWidth = 1;
    c.stroke();

    /* 3. 标准 9×10 线格 */
    function gx(v) { return ox + v * cs; }
    function gy(v) { return oy + v * cs; }
    var lineCol = 'rgba(72,40,18,0.84)';
    var lw = Math.max(1, cs * 0.024);
    c.lineCap = 'round';
    for (x = 0; x <= 8; x++) {
      c.beginPath();
      if (x === 0 || x === 8) {
        c.moveTo(gx(x), gy(0)); c.lineTo(gx(x), gy(9));
      } else {
        c.moveTo(gx(x), gy(0)); c.lineTo(gx(x), gy(4));
        c.moveTo(gx(x), gy(5)); c.lineTo(gx(x), gy(9));
      }
      c.strokeStyle = lineCol;
      c.lineWidth = (x === 0 || x === 8) ? lw * 1.55 : lw;
      c.stroke();
    }
    for (y = 0; y <= 9; y++) {
      c.beginPath();
      c.moveTo(gx(0), gy(y)); c.lineTo(gx(8), gy(y));
      c.strokeStyle = lineCol;
      c.lineWidth = (y === 0 || y === 9) ? lw * 1.55 : lw;
      c.stroke();
    }
    /* 外沿线（双线边框） */
    c.strokeStyle = 'rgba(72,40,18,0.66)';
    c.lineWidth = lw * 1.05;
    c.lineJoin = 'miter';
    c.strokeRect(gx(0) - cs * 0.085, gy(0) - cs * 0.085, 8 * cs + cs * 0.17, 9 * cs + cs * 0.17);

    /* 九宫米字斜线 */
    c.beginPath();
    c.moveTo(gx(3), gy(0)); c.lineTo(gx(5), gy(2));
    c.moveTo(gx(5), gy(0)); c.lineTo(gx(3), gy(2));
    c.moveTo(gx(3), gy(7)); c.lineTo(gx(5), gy(9));
    c.moveTo(gx(5), gy(7)); c.lineTo(gx(3), gy(9));
    c.strokeStyle = lineCol;
    c.lineWidth = lw;
    c.lineJoin = 'round';
    c.stroke();

    /* 14 处兵卒炮位「十」字星位折角 */
    var stars = [
      [0, 3], [2, 3], [4, 3], [6, 3], [8, 3],
      [0, 6], [2, 6], [4, 6], [6, 6], [8, 6],
      [1, 2], [7, 2], [1, 7], [7, 7]
    ];
    var gap = cs * 0.085, tlen = cs * 0.185;
    c.strokeStyle = 'rgba(72,40,18,0.86)';
    c.lineWidth = lw * 1.25;
    c.lineCap = 'butt';
    c.lineJoin = 'miter';
    for (i = 0; i < stars.length; i++) {
      var sx = stars[i][0], sy = stars[i][1];
      var px = gx(sx), py = gy(sy);
      for (var dx = -1; dx <= 1; dx += 2) {
        if (sx + dx < 0 || sx + dx > 8) continue;
        for (var dy = -1; dy <= 1; dy += 2) {
          if (sy + dy < 0 || sy + dy > 9) continue;
          c.beginPath();
          c.moveTo(px + dx * (gap + tlen), py + dy * gap);
          c.lineTo(px + dx * gap, py + dy * gap);
          c.lineTo(px + dx * gap, py + dy * (gap + tlen));
          c.stroke();
        }
      }
    }

    /* 4. 楚河 · 漢界 书法题字与浅印 */
    (function () {
      var ry = oy + 4.5 * cs;
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '900 ' + (cs * 0.72).toFixed(1) + 'px ' + FONT_KAI;
      c.fillStyle = 'rgba(62,36,16,0.60)';
      c.shadowColor = 'rgba(255,244,220,0.55)';
      c.shadowBlur = 1;
      c.shadowOffsetY = 1;
      var chars = ['楚', '河', '漢', '界'];
      var xs = [1.40, 2.50, 5.50, 6.60];
      var ys = [0.02, 0.08, -0.07, 0.01];
      for (i = 0; i < 4; i++) c.fillText(chars[i], ox + xs[i] * cs, ry + ys[i] * cs);
      c.restore();

      /* 中央浅印 */
      c.save();
      var ssz = cs * 0.46;
      c.translate(ox + 4 * cs, ry);
      c.rotate(-0.045);
      c.fillStyle = 'rgba(168,28,28,0.09)';
      roundRectPath(c, -ssz / 2, -ssz / 2, ssz, ssz, ssz * 0.16);
      c.fill();
      c.strokeStyle = 'rgba(168,28,28,0.36)';
      c.lineWidth = Math.max(1, cs * 0.022);
      roundRectPath(c, -ssz / 2, -ssz / 2, ssz, ssz, ssz * 0.16);
      c.stroke();
      c.fillStyle = 'rgba(168,28,28,0.40)';
      c.font = '900 ' + (ssz * 0.60).toFixed(1) + 'px ' + FONT_KAI;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('弈', 0, ssz * 0.04);
      c.restore();
    })();

    return cv;
  }

  /* ---------- 离屏预渲染立体棋子精灵 ---------- */
  function getSprite(piece, R, dpr) {
    var key = piece + '|' + R.toFixed(2) + '|' + dpr;
    var sp = spriteCache[key];
    if (sp) return sp;
    var pad = R * 0.30;
    var logical = (R + pad) * 2;
    var cv = document.createElement('canvas');
    cv.width = Math.ceil(logical * dpr);
    cv.height = Math.ceil(logical * dpr);
    var c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(R + pad, R + pad);

    var red = piece > 0;
    var t = red ? piece : -piece;

    /* 底部投影 */
    c.save();
    c.translate(0, R * 0.17);
    c.scale(1, 0.82);
    var sh = c.createRadialGradient(0, 0, R * 0.5, 0, 0, R * 1.12);
    sh.addColorStop(0, 'rgba(28,13,4,0.44)');
    sh.addColorStop(0.62, 'rgba(28,13,4,0.26)');
    sh.addColorStop(1, 'rgba(28,13,4,0)');
    c.fillStyle = sh;
    c.beginPath(); c.arc(0, 0, R * 1.12, 0, Math.PI * 2); c.fill();
    c.restore();

    /* 棋子厚度下缘 */
    c.fillStyle = red ? '#8a6a3d' : '#6d4c26';
    c.beginPath(); c.arc(0, R * 0.055, R, 0, Math.PI * 2); c.fill();

    /* 棋面：古象牙（红）/ 温润酸枝花梨（黑） */
    var g = c.createRadialGradient(-R * 0.36, -R * 0.42, R * 0.06, 0, 0, R * 1.06);
    if (red) {
      g.addColorStop(0, '#fffdf5');
      g.addColorStop(0.28, '#f9eed3');
      g.addColorStop(0.62, '#ecd6a8');
      g.addColorStop(0.86, '#d3b075');
      g.addColorStop(1, '#a9834b');
    } else {
      g.addColorStop(0, '#fdf6e4');
      g.addColorStop(0.28, '#f1e0bb');
      g.addColorStop(0.62, '#dfc28d');
      g.addColorStop(0.86, '#bf985c');
      g.addColorStop(1, '#8c6536');
    }
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, R * 0.985, 0, Math.PI * 2); c.fill();

    /* 斜边高光与暗部弧 */
    c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, R * 0.925, Math.PI * 1.05, Math.PI * 1.78);
    c.strokeStyle = 'rgba(255,252,240,0.78)'; c.lineWidth = R * 0.07; c.stroke();
    c.beginPath(); c.arc(0, 0, R * 0.925, Math.PI * 0.08, Math.PI * 0.78);
    c.strokeStyle = 'rgba(84,48,16,0.34)'; c.lineWidth = R * 0.065; c.stroke();
    c.beginPath(); c.arc(0, 0, R * 0.975, 0, Math.PI * 2);
    c.strokeStyle = red ? 'rgba(96,58,22,0.72)' : 'rgba(64,38,14,0.78)';
    c.lineWidth = Math.max(1, R * 0.045); c.stroke();

    /* 内嵌双凹雕细圈 */
    c.beginPath(); c.arc(0, 0, R * 0.80, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(92,56,24,0.62)'; c.lineWidth = Math.max(1, R * 0.055); c.stroke();
    c.beginPath(); c.arc(0, 0, R * 0.752, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255,248,228,0.52)'; c.lineWidth = Math.max(1, R * 0.035); c.stroke();
    var ig = c.createRadialGradient(-R * 0.2, -R * 0.24, R * 0.05, 0, 0, R * 0.76);
    ig.addColorStop(0, red ? 'rgba(255,250,236,0.55)' : 'rgba(255,248,230,0.42)');
    ig.addColorStop(0.7, 'rgba(255,244,220,0.05)');
    ig.addColorStop(1, 'rgba(110,70,30,0.16)');
    c.fillStyle = ig;
    c.beginPath(); c.arc(0, 0, R * 0.74, 0, Math.PI * 2); c.fill();

    /* 传统楷体棋子名 */
    var ch = (red ? E.PIECE_NAMES.red : E.PIECE_NAMES.black)[t];
    c.font = '900 ' + (R * 1.14).toFixed(1) + 'px ' + FONT_KAI;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    var ty = R * 0.045;
    c.fillStyle = red ? 'rgba(255,246,225,0.88)' : 'rgba(255,246,228,0.72)';
    c.fillText(ch, 0, ty + Math.max(1, R * 0.03));
    c.fillStyle = red ? '#a81c1c' : '#1b242c';
    c.fillText(ch, 0, ty);

    /* 顶部柔光 */
    var gl = c.createLinearGradient(0, -R, 0, 0);
    gl.addColorStop(0, 'rgba(255,255,250,0.30)');
    gl.addColorStop(1, 'rgba(255,255,250,0)');
    c.save();
    c.beginPath(); c.arc(0, 0, R * 0.9, 0, Math.PI * 2); c.clip();
    c.fillStyle = gl;
    c.beginPath(); c.ellipse(0, -R * 0.36, R * 0.8, R * 0.55, 0, 0, Math.PI * 2); c.fill();
    c.restore();

    sp = { canvas: cv, size: logical, half: logical / 2 };
    spriteCache[key] = sp;
    return sp;
  }

  function drawPieceAt(ctx, piece, x, y, scale) {
    var sp = getSprite(piece, geo.R, geo.dpr);
    var s = sp.size * scale;
    ctx.drawImage(sp.canvas, x - s / 2, y - s / 2, s, s);
  }

  /* ======================================================================
   * 视图与渲染
   * ==================================================================== */
  function currentView() {
    var snaps = state.snapshots;
    if (!snaps.length) return null;
    var idx = state.replay.active ? clamp(state.replay.index, 0, snaps.length - 1) : snaps.length - 1;
    var s = snaps[idx];
    return {
      board: s.board, side: s.side, lastMove: s.lastMove, gaveCheck: s.gaveCheck,
      index: idx, total: snaps.length - 1, live: !state.replay.active
    };
  }

  function fileLabel(side, x) {
    return side === RED ? RED_FILE_LABELS[x] : String(x + 1);
  }

  function drawCoords(ctx) {
    var cs = geo.cs, ox = geo.ox, oy = geo.oy;
    var topSide = state.flip ? RED : BLACK;
    var botSide = state.flip ? BLACK : RED;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + (cs * 0.36).toFixed(1) + 'px ' + FONT_KAI;
    for (var d = 0; d < 9; d++) {
      var ax = state.flip ? 8 - d : d;
      var tx = ox + d * cs;
      ctx.fillStyle = topSide === RED ? 'rgba(156,32,24,0.90)' : 'rgba(27,36,44,0.88)';
      ctx.fillText(fileLabel(topSide, ax), tx, oy - cs * 0.56);
      ctx.fillStyle = botSide === RED ? 'rgba(156,32,24,0.90)' : 'rgba(27,36,44,0.88)';
      ctx.fillText(fileLabel(botSide, ax), tx, oy + 9 * cs + cs * 0.56);
    }
    ctx.restore();
  }

  function drawBracket(ctx, px, py, rad, color, lw, fill) {
    var k = rad * 0.46;
    if (fill) {
      ctx.fillStyle = fill;
      roundRectPath(ctx, px - rad, py - rad, rad * 2, rad * 2, rad * 0.22);
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var sx = -1; sx <= 1; sx += 2) {
      for (var sy = -1; sy <= 1; sy += 2) {
        ctx.beginPath();
        ctx.moveTo(px + sx * rad, py + sy * (rad - k));
        ctx.lineTo(px + sx * rad, py + sy * rad);
        ctx.lineTo(px + sx * (rad - k), py + sy * rad);
        ctx.stroke();
      }
    }
  }

  function drawHintArrow(ctx, pos, hint, now, cs) {
    var a = pos(hint.from), b = pos(hint.to);
    var dx = b.x - a.x, dy = b.y - a.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1) return;
    var ux = dx / dist, uy = dy / dist;
    var startOff = Math.min(cs * 0.46, dist * 0.32);
    var endOff = Math.min(cs * 0.56, dist * 0.34);
    var sx = a.x + ux * startOff, sy = a.y + uy * startOff;
    var ex = b.x - ux * endOff, ey = b.y - uy * endOff;
    var head = Math.min(cs * 0.34, dist * 0.28);
    var hw = head * 0.82;
    var pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
    var shaftEndX = ex - ux * head * 0.62, shaftEndY = ey - uy * head * 0.62;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    /* 柔光 */
    ctx.strokeStyle = 'rgba(255,205,96,' + (0.20 + 0.14 * pulse).toFixed(3) + ')';
    ctx.lineWidth = cs * 0.21;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(shaftEndX, shaftEndY); ctx.stroke();
    /* 金色箭杆 */
    var g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, 'rgba(172,116,34,0.86)');
    g.addColorStop(0.5, 'rgba(226,170,66,0.95)');
    g.addColorStop(1, 'rgba(250,216,122,1)');
    ctx.strokeStyle = g;
    ctx.lineWidth = cs * 0.10;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(shaftEndX, shaftEndY); ctx.stroke();
    /* 箭头 */
    ctx.fillStyle = 'rgba(238,186,80,0.98)';
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - ux * head - uy * hw, ey - uy * head + ux * hw);
    ctx.lineTo(ex - ux * head * 0.72, ey - uy * head * 0.72);
    ctx.lineTo(ex - ux * head + uy * hw, ey - uy * head - ux * hw);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(136,84,18,0.62)';
    ctx.lineWidth = Math.max(1, cs * 0.02);
    ctx.stroke();
    /* 流光 */
    var phase = (now * 0.00048) % 1;
    ctx.setLineDash([cs * 0.22, cs * 0.64]);
    ctx.lineDashOffset = -phase * cs * 0.86;
    ctx.strokeStyle = 'rgba(255,252,226,0.88)';
    ctx.lineWidth = cs * 0.034;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(shaftEndX, shaftEndY); ctx.stroke();
    ctx.setLineDash([]);
    /* 起点金珠 */
    ctx.fillStyle = 'rgba(252,226,146,0.96)';
    ctx.beginPath(); ctx.arc(sx, sy, cs * 0.065, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(140,90,24,0.6)';
    ctx.lineWidth = Math.max(1, cs * 0.018);
    ctx.stroke();
    ctx.restore();
  }

  function render(now) {
    if (!geo.ready || !geo.bg) return;
    var ctx = mainCtx;
    var cs = geo.cs, ox = geo.ox, oy = geo.oy, flip = state.flip;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, dom.canvas.width, dom.canvas.height);
    ctx.drawImage(geo.bg, 0, 0);
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);

    drawCoords(ctx);

    var view = currentView();
    if (!view) return;
    var board = view.board;

    function pos(sq) {
      var x = sq % 9, y = (sq / 9) | 0;
      var dx = flip ? 8 - x : x, dy = flip ? 9 - y : y;
      return { x: ox + dx * cs, y: oy + dy * cs };
    }

    /* 上一步起止点框痕 */
    if (view.lastMove) {
      var lp = pos(view.lastMove.from), lt = pos(view.lastMove.to);
      drawBracket(ctx, lp.x, lp.y, cs * 0.44, 'rgba(150,104,50,0.72)', Math.max(1.5, cs * 0.030), null);
      drawBracket(ctx, lt.x, lt.y, cs * 0.45, 'rgba(198,140,52,0.96)', Math.max(1.8, cs * 0.036), 'rgba(230,176,78,0.11)');
    }

    /* 选中棋子：金色呼吸环 */
    if (view.live && state.selected >= 0) {
      var sp = pos(state.selected);
      var pulse = 0.5 + 0.5 * Math.sin(now * 0.0052);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,214,120,' + (0.20 + 0.18 * pulse).toFixed(3) + ')';
      ctx.lineWidth = cs * 0.11;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, cs * 0.46 + pulse * cs * 0.02, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(226,178,86,' + (0.80 + 0.20 * pulse).toFixed(3) + ')';
      ctx.lineWidth = cs * 0.036;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, cs * 0.458, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    /* 合法落点提示 */
    if (view.live && state.selected >= 0 && state.legalTargets.length) {
      for (var li = 0; li < state.legalTargets.length; li++) {
        var tg = state.legalTargets[li];
        var tp = pos(tg.to);
        var ph = 0.5 + 0.5 * Math.sin(now * 0.0048 + li * 0.85);
        ctx.save();
        if (tg.capture) {
          /* 朱砂靶环 */
          ctx.strokeStyle = 'rgba(190,40,30,' + (0.62 + 0.32 * ph).toFixed(3) + ')';
          ctx.lineWidth = cs * 0.04;
          ctx.lineCap = 'round';
          var rr = cs * 0.505;
          for (var q4 = 0; q4 < 4; q4++) {
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, rr + ph * cs * 0.012, q4 * Math.PI / 2 + 0.3, (q4 + 1) * Math.PI / 2 - 0.3);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(190,40,30,' + (0.55 + 0.3 * ph).toFixed(3) + ')';
          for (var t4 = 0; t4 < 4; t4++) {
            var ta = t4 * Math.PI / 2;
            ctx.beginPath();
            ctx.arc(tp.x + Math.cos(ta) * cs * 0.585, tp.y + Math.sin(ta) * cs * 0.585, cs * 0.03, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          /* 墨绿圆点 */
          var dr = cs * 0.085 + ph * cs * 0.012;
          var dg = ctx.createRadialGradient(tp.x, tp.y, 0, tp.x, tp.y, cs * 0.17);
          dg.addColorStop(0, 'rgba(38,92,66,0.92)');
          dg.addColorStop(0.5, 'rgba(47,107,79,0.66)');
          dg.addColorStop(1, 'rgba(47,107,79,0)');
          ctx.fillStyle = dg;
          ctx.beginPath(); ctx.arc(tp.x, tp.y, cs * 0.16, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#2a6148';
          ctx.beginPath(); ctx.arc(tp.x, tp.y, dr, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,250,230,0.55)';
          ctx.lineWidth = Math.max(1, cs * 0.016);
          ctx.beginPath(); ctx.arc(tp.x, tp.y, dr, Math.PI * 1.05, Math.PI * 1.7); ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* 被将军的将 / 帅：朱红预警环 */
    if (view.gaveCheck) {
      var ks = -1, kTarget = view.side * E.KING;
      for (var ki = 0; ki < 90; ki++) if (board[ki] === kTarget) { ks = ki; break; }
      if (ks >= 0) {
        var kp = pos(ks);
        var kp2 = 0.5 + 0.5 * Math.sin(now * 0.008);
        ctx.save();
        ctx.strokeStyle = 'rgba(200,42,30,' + (0.42 + 0.26 * kp2).toFixed(3) + ')';
        ctx.lineWidth = cs * 0.115;
        ctx.beginPath(); ctx.arc(kp.x, kp.y, cs * 0.50 + kp2 * cs * 0.025, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(218,56,38,' + (0.78 + 0.22 * kp2).toFixed(3) + ')';
        ctx.lineWidth = cs * 0.046;
        ctx.beginPath(); ctx.arc(kp.x, kp.y, cs * 0.492, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }

    /* 棋子 */
    var anim = (state.anim && view.live) ? state.anim : null;
    var ap = anim ? clamp((now - anim.start) / anim.duration, 0, 1) : 1;
    var ae = easeOutCubic(ap);
    var sq, p, pp;
    for (sq = 0; sq < 90; sq++) {
      p = board[sq];
      if (!p) continue;
      if (anim && (sq === anim.to || sq === anim.from)) continue;
      pp = pos(sq);
      var lifted = view.live && state.selected === sq;
      drawPieceAt(ctx, p, pp.x, pp.y - (lifted ? cs * 0.05 : 0), lifted ? 1.06 : 1);
    }
    if (anim) {
      var fp = pos(anim.from), tp2 = pos(anim.to);
      /* 被吃棋子淡出 */
      if (anim.captured) {
        var ca = Math.max(0, 1 - ae * 1.4);
        if (ca > 0.01) {
          ctx.save();
          ctx.globalAlpha = ca;
          drawPieceAt(ctx, anim.captured, tp2.x, tp2.y + ae * cs * 0.06, 1 - ae * 0.16);
          ctx.restore();
        }
      }
      var ax = fp.x + (tp2.x - fp.x) * ae;
      var ay = fp.y + (tp2.y - fp.y) * ae - Math.sin(ap * Math.PI) * cs * 0.09;
      /* 滑行中的额外落影 */
      ctx.save();
      ctx.translate(ax, ay + cs * 0.40);
      ctx.scale(1, 0.36);
      var sg = ctx.createRadialGradient(0, 0, cs * 0.1, 0, 0, cs * 0.42);
      sg.addColorStop(0, 'rgba(28,13,4,' + (0.20 + 0.14 * (1 - Math.sin(ap * Math.PI))).toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(28,13,4,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(0, 0, cs * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawPieceAt(ctx, anim.piece, ax, ay, 1 + Math.sin(ap * Math.PI) * 0.05);
    }

    /* 妙手提示：金色流光箭头 */
    if (state.hint && view.live) drawHintArrow(ctx, pos, state.hint, now, cs);
  }

  function requestRender() { state.dirty = true; }

  /* ======================================================================
   * 主循环
   * ==================================================================== */
  function tick() {
    window.requestAnimationFrame(tick);
    var now = performance.now();

    if (state.anim && now >= state.anim.start + state.anim.duration) {
      state.anim = null;
      state.dirty = true;
      /* 动画期间 canHumanMoveNow() 为 false，落子动画结束后须立刻恢复按钮可用状态 */
      if (dom.btnUndo) updateButtons();
      var ws = animWaiters;
      animWaiters = [];
      if (ws.length) {
        window.setTimeout(function () {
          for (var i = 0; i < ws.length; i++) {
            try { ws[i](); } catch (e) { if (window.console) console.error(e); }
          }
        }, 0);
      }
    }

    if (state.thinking && now - lastThinkUI > 90) {
      lastThinkUI = now;
      if (dom.statAI) dom.statAI.textContent = '推演 ' + ((now - state.thinkingStart) / 1000).toFixed(1) + 's';
    }

    var view = currentView();
    var animating = !!state.anim || !!state.hint ||
      (view && view.gaveCheck) ||
      (state.selected >= 0 && !state.replay.active);
    if (state.dirty || animating) {
      state.dirty = false;
      render(now);
    }
  }

  /* ======================================================================
   * 对局流程
   * ==================================================================== */
  function aiSide() { return -state.playerSide; }
  function makeSnapshot0(game) {
    return { board: game.board.slice(), side: game.side, lastMove: null, gaveCheck: false, captured: 0, mover: 0 };
  }
  function ucciHistory(game) {
    var arr = [];
    for (var i = 0; i < game.history.length; i++) arr.push(E.moveToUCCI(game.history[i].move));
    return arr;
  }
  function searchOptions(game) {
    return {
      history: ucciHistory(game),
      repetitionKeys: game.repetitionKeys(),
      seed: (Math.random() * 0xffffffff) >>> 0
    };
  }

  function cancelSearches() {
    aiToken++;
    hintToken++;
    client.cancel();
    state.thinking = false;
    state.hintBusy = false;
    animWaiters = [];
  }

  function newGame(fen) {
    cancelSearches();
    state.game = fen ? E.createGame({ fen: fen }) : E.createGame();
    state.snapshots = [makeSnapshot0(state.game)];
    state.selected = -1;
    state.legalTargets = [];
    state.hint = null;
    state.anim = null;
    state.over = null;
    state.lastAI = null;
    state.replay.active = false;
    state.replay.index = 0;
    if (!fen) {
      state.flip = state.mode === 'ai' ? state.playerSide === BLACK : false;
    }
    closeModal();
    clearStamp();
    hideToast();
    updateAll();
    maybeStartAI();
  }

  function maybeStartAI() {
    if (state.mode !== 'ai' || !state.game || state.over) return;
    if (state.game.side === aiSide()) startAIThinking();
  }

  function scheduleAfterAnimation(fn) {
    if (!state.anim) { fn(); return; }
    animWaiters.push(fn);
  }

  function startAIThinking() {
    if (state.mode !== 'ai' || !state.game || state.over) return;
    var g = state.game;
    if (g.side !== aiSide()) return;
    var token = ++aiToken;
    state.thinking = true;
    state.thinkingStart = performance.now();
    lastThinkUI = 0;
    updateAll();
    client.search({
      board: g.board.slice(), side: g.side, difficulty: state.difficulty,
      options: searchOptions(g)
    }, function (res, err) {
      if (token !== aiToken) return;
      state.thinking = false;
      if (err || !res || !res.legal) {
        updateAll();
        return;
      }
      state.lastAI = {
        depth: res.depth, timeMs: res.timeMs, nodes: res.nodes, book: !!res.book,
        score: res.score, mateIn: res.mateIn || 0, difficulty: res.difficulty
      };
      updateAll();
      scheduleAfterAnimation(function () {
        if (token !== aiToken || state.over) return;
        var m = E.normalizeMove(res.move);
        var rec = applyMove(m, { ai: true });
        if (!rec) return;
        updateAll();
      });
    });
  }

  function cancelHint() {
    hintToken++;
    state.hintBusy = false;
    if (!state.thinking) client.cancel();
  }

  /* 走子：更新引擎、快照、动效、音效与终局判断 */
  function applyMove(move, meta) {
    var g = state.game;
    if (!g || state.over) return null;
    var m = E.normalizeMove(move);
    if (m === null) return null;
    if (state.hintBusy) cancelHint();
    var rec = g.makeMove(m);
    if (!rec) return null;

    var prev = state.snapshots[state.snapshots.length - 1];
    var nb = prev.board.slice();
    nb[rec.to] = rec.piece;
    nb[rec.from] = 0;
    state.snapshots.push({
      board: nb, side: -rec.side,
      lastMove: { from: rec.from, to: rec.to },
      gaveCheck: !!rec.gaveCheck, captured: rec.captured || 0, mover: rec.side
    });
    state.selected = -1;
    state.legalTargets = [];
    state.hint = null;
    state.anim = {
      from: rec.from, to: rec.to, piece: rec.piece, captured: rec.captured || 0,
      start: performance.now(), duration: ANIM_MS
    };

    Sound.move(rec.captured !== 0);
    if (rec.gaveCheck) {
      showStamp();
      window.setTimeout(function () { Sound.check(); }, 80);
    }

    var st = g.status();
    state.over = st.over ? st : null;
    updateAll();
    if (st.over) {
      (function (statusObj) {
        scheduleAfterAnimation(function () {
          window.setTimeout(function () {
            if (state.over !== statusObj) return;
            openGameOverModal(statusObj);
          }, 380);
        });
      })(st);
    }
    return rec;
  }

  function postMoveFlow() {
    if (!state.game || state.over) return;
    if (state.mode === 'ai' && state.game.side === aiSide()) startAIThinking();
  }

  /* ---------- 人类交互 ---------- */
  function canHumanMoveNow() {
    if (!state.game || state.over || state.replay.active || state.anim || state.thinking) return false;
    if (state.mode === 'pvp') return true;
    return state.game.side === state.playerSide;
  }
  function canUndo() {
    if (!state.game || !state.game.history.length) return false;
    if (state.mode === 'pvp') return true;
    var len = state.game.history.length;
    return state.playerSide === RED ? len >= 1 : len >= 2;
  }

  function deselect() {
    if (state.selected !== -1 || state.legalTargets.length) {
      state.selected = -1;
      state.legalTargets = [];
      state.dirty = true;
    }
  }

  function selectSquare(sq, side, board) {
    state.selected = sq;
    var moves = state.game.legalMoves();
    var list = [];
    for (var i = 0; i < moves.length; i++) {
      var from = (moves[i] >> 8) & 255, to = moves[i] & 255;
      if (from === sq) list.push({ to: to, capture: board[to] !== 0 });
    }
    state.legalTargets = list;
    Sound.select();
    state.dirty = true;
  }

  function onSquareClick(sq) {
    if (!canHumanMoveNow()) return;
    var view = currentView();
    if (!view) return;
    var board = view.board;
    var side = state.game.side;
    if (state.selected >= 0) {
      var hit = null;
      for (var i = 0; i < state.legalTargets.length; i++) {
        if (state.legalTargets[i].to === sq) { hit = state.legalTargets[i]; break; }
      }
      if (hit) {
        var from = state.selected;
        var rec = applyMove(E.encodeMove(from, sq), { human: true });
        if (rec) postMoveFlow();
        return;
      }
      if (sq === state.selected) { deselect(); Sound.select(); return; }
    }
    var p = board[sq];
    if (p !== 0 && (p > 0 ? RED : BLACK) === side) {
      selectSquare(sq, side, board);
    } else {
      deselect();
    }
  }

  function hitSquare(ev) {
    if (!geo.ready) return -1;
    var rect = dom.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    var px = (ev.clientX - rect.left) * (geo.W / rect.width);
    var py = (ev.clientY - rect.top) * (geo.H / rect.height);
    var dc = Math.round((px - geo.ox) / geo.cs);
    var dr = Math.round((py - geo.oy) / geo.cs);
    if (dc < 0 || dc > 8 || dr < 0 || dr > 9) return -1;
    var ix = geo.ox + dc * geo.cs, iy = geo.oy + dr * geo.cs;
    if (Math.sqrt((px - ix) * (px - ix) + (py - iy) * (py - iy)) > geo.cs * 0.62) return -1;
    var x = state.flip ? 8 - dc : dc;
    var y = state.flip ? 9 - dr : dr;
    return y * 9 + x;
  }

  function onPointerDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    ev.preventDefault();
    Sound.ensure();
    var sq = hitSquare(ev);
    if (sq < 0) return;
    onSquareClick(sq);
  }

  function onPointerMove(ev) {
    var cur = 'default';
    var sq = hitSquare(ev);
    if (sq >= 0 && canHumanMoveNow()) {
      var view = currentView();
      if (view) {
        if (state.selected >= 0) {
          for (var i = 0; i < state.legalTargets.length; i++) {
            if (state.legalTargets[i].to === sq) { cur = 'pointer'; break; }
          }
          if (cur !== 'pointer' && sq === state.selected) cur = 'pointer';
        }
        if (cur !== 'pointer') {
          var p = view.board[sq];
          if (p !== 0 && (p > 0 ? RED : BLACK) === state.game.side) cur = 'pointer';
        }
      }
    }
    if (dom.canvas.style.cursor !== cur) dom.canvas.style.cursor = cur;
  }

  function undoMove() {
    if (state.replay.active || !state.game) return;
    var g = state.game;
    var hist = g.history;
    if (!canUndo()) return;
    cancelSearches();
    state.over = null;
    state.anim = null;
    closeModal();
    var guard = 0;
    do {
      if (!g.undo()) break;
      state.snapshots.pop();
      guard++;
    } while (state.mode === 'ai' && hist.length > 0 && g.side !== state.playerSide && guard < 6);
    state.selected = -1;
    state.legalTargets = [];
    state.hint = null;
    state.lastAI = null;
    Sound.soft();
    updateAll();
    maybeStartAI();
  }

  function requestHint() {
    if (!canHumanMoveNow() || state.hintBusy) return;
    var g = state.game;
    var token = ++hintToken;
    state.hintBusy = true;
    updateButtons();
    updateStatusUI();
    client.search({
      board: g.board.slice(), side: g.side, difficulty: 'master',
      options: {
        history: ucciHistory(g),
        repetitionKeys: g.repetitionKeys(),
        seed: (Math.random() * 0xffffffff) >>> 0,
        timeLimitMs: 700
      }
    }, function (res, err) {
      if (token !== hintToken) return;
      state.hintBusy = false;
      if (err || !res || !res.legal) {
        updateAll();
        return;
      }
      var m = E.normalizeMove(res.move);
      if (m === null) { updateAll(); return; }
      var notation = g.notationOf(m) || E.moveToUCCI(m);
      state.hint = {
        from: E.moveFrom(m), to: E.moveTo(m), notation: notation,
        score: res.score, mateIn: res.mateIn || 0, at: performance.now()
      };
      var extra = '';
      if (res.mateIn > 0) extra = '（约 ' + res.mateIn + ' 步成杀）';
      else if (res.mateIn < 0) extra = '（须谨慎防守）';
      showToast('妙手提示：' + notation + extra, 2800);
      Sound.select();
      updateAll();
    });
  }

  function toggleFlip() {
    state.flip = !state.flip;
    state.dirty = true;
    Sound.select();
  }

  function setMode(m) {
    if (m !== 'ai' && m !== 'pvp') return;
    if (state.mode === m) return;
    state.mode = m;
    newGame();
    showToast(m === 'ai' ? '人机对弈 · 请落子' : '双人对弈 · 轮流落子', 1700);
  }

  function setDifficulty(k) {
    if (!E.DIFFICULTIES[k] || state.difficulty === k) return;
    state.difficulty = k;
    updateHeaderUI();
    if (state.thinking) {
      cancelSearches();
      state.anim = null;
      startAIThinking();
    }
    updateAll();
    showToast('AI 棋力：' + E.DIFFICULTIES[k].short + ' · ' + E.DIFFICULTIES[k].title, 1600);
  }

  function setSide(side) {
    if (side !== RED && side !== BLACK) return;
    if (state.playerSide === side) return;
    state.playerSide = side;
    newGame();
    showToast(side === RED ? '执红先行 · 红方在下方' : '执黑后行 · 黑方在下方', 1800);
  }

  function toggleSound() {
    state.sound = !state.sound;
    updateHeaderUI();
    if (state.sound) { Sound.ensure(); Sound.select(); showToast('音效已开启', 1100); }
    else showToast('音效已关闭', 1100);
  }

  /* ---------- 终局 ---------- */
  function openGameOverModal(st) {
    var winner = st.winner;
    var winnerName = winner === RED ? '红' : '黑';
    var loserName = winner === RED ? '黑' : '红';
    var title, reason, seal, sub, titleCls = '';
    if (st.reason === 'checkmate') {
      title = winner === RED ? '紅方勝' : '黑方勝';
      reason = '绝杀 · ' + loserName + '方主帅被将死，无子可解';
      seal = '絕';
    } else if (st.reason === 'stalemate') {
      title = winner === RED ? '紅方勝' : '黑方勝';
      reason = '困毙 · ' + loserName + '方无子可动，' + winnerName + '方胜出';
      seal = '困';
    } else {
      title = '和棋';
      titleCls = 'draw';
      seal = '和';
      reason = E.DRAW_REASON_TEXT[st.reason] || '双方握手言和';
    }
    if (state.mode === 'ai') {
      if (winner === 0) sub = '棋逢对手，将遇良才。';
      else if (winner === state.playerSide) sub = '棋高一着，妙手连珠，恭喜取胜。';
      else sub = '胜负兵家常事，重整旗鼓再来一局。';
    } else {
      sub = winner === 0 ? '楚河汉界风云散，且待他日再论棋。' : '一局终了茶尚温，胜固欣然败亦喜。';
    }
    var totalMoves = state.game.history.length;
    var rounds = Math.ceil(totalMoves / 2);
    var thirdLabel = state.mode === 'ai' ? 'AI 棋力' : '对弈模式';
    var thirdValue = state.mode === 'ai' ? E.DIFFICULTIES[state.difficulty].short : '双人';

    dom.modalSeal.textContent = seal;
    dom.modalTitle.textContent = title;
    dom.modalTitle.className = 'modal-title' + (titleCls ? ' ' + titleCls : '');
    dom.modalReason.textContent = reason;
    dom.modalSub.textContent = sub;
    dom.modalStats.innerHTML =
      '<span>总回合<b>' + rounds + '</b></span>' +
      '<span>总着法<b>' + totalMoves + '</b></span>' +
      '<span>' + thirdLabel + '<b>' + thirdValue + '</b></span>';
    dom.modal.hidden = false;

    var kind = 'win';
    if (winner === 0) kind = 'draw';
    else if (state.mode === 'ai') kind = winner === state.playerSide ? 'win' : 'lose';
    Sound.result(kind);

    window.setTimeout(function () {
      if (!dom.modal.hidden) { try { dom.btnAgain.focus(); } catch (e) {} }
    }, 60);
  }

  function closeModal() {
    if (dom.modal) dom.modal.hidden = true;
  }

  /* ---------- 复盘 ---------- */
  function startReplay() {
    if (state.snapshots.length < 2) return;
    state.replay.active = true;
    state.replay.index = 0;
    state.selected = -1;
    state.legalTargets = [];
    state.hint = null;
    state.anim = null;
    updateAll();
  }
  function exitReplay() {
    state.replay.active = false;
    updateAll();
  }
  function replayGo(idx) {
    if (!state.replay.active) return;
    var total = state.snapshots.length - 1;
    var ni = clamp(idx, 0, total);
    if (ni === state.replay.index) return;
    state.replay.index = ni;
    Sound.select();
    updateAll();
  }

  /* ======================================================================
   * 界面更新
   * ==================================================================== */
  function updateAll() {
    updateHeaderUI();
    updateStatusUI();
    updateNotation();
    updateButtons();
    requestRender();
  }

  function updateHeaderUI() {
    var i, b;
    var mbs = dom.modeGroup.querySelectorAll('[data-mode]');
    for (i = 0; i < mbs.length; i++) {
      b = mbs[i];
      var on = b.getAttribute('data-mode') === state.mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var dbs = dom.diffGroup.querySelectorAll('[data-diff]');
    for (i = 0; i < dbs.length; i++) {
      b = dbs[i];
      var on2 = b.getAttribute('data-diff') === state.difficulty;
      b.classList.toggle('active', on2);
      b.setAttribute('aria-pressed', on2 ? 'true' : 'false');
    }
    var sbs = dom.sideGroup.querySelectorAll('[data-side]');
    for (i = 0; i < sbs.length; i++) {
      b = sbs[i];
      var on3 = (b.getAttribute('data-side') === 'red' ? RED : BLACK) === state.playerSide;
      b.classList.toggle('active', on3);
      b.setAttribute('aria-pressed', on3 ? 'true' : 'false');
    }
    dom.controls.classList.toggle('locked-pvp', state.mode === 'pvp');
    dom.btnSound.classList.toggle('on', state.sound);
    dom.btnSound.classList.toggle('off', !state.sound);
    dom.btnSound.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
  }

  function updateStatusUI() {
    var view = currentView();
    if (!view) return;
    var board = view.board;
    var redSum = 0, blackSum = 0;
    var cntR = [0, 0, 0, 0, 0, 0, 0, 0], cntB = [0, 0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < 90; i++) {
      var p = board[i];
      if (!p) continue;
      if (p > 0) { cntR[p]++; if (p !== E.KING) redSum += VAL[p]; }
      else { var t = -p; cntB[t]++; if (t !== E.KING) blackSum += VAL[t]; }
    }
    var diff = redSum - blackSum;

    /* 回合 */
    var turnNo = Math.floor(view.index / 2) + 1;
    dom.statTurn.textContent = '第 ' + turnNo + ' 回合';

    /* 子力差 */
    if (diff > 0) {
      dom.statDiff.textContent = '红 +' + diff;
      dom.statDiff.className = 'stat-v red';
    } else if (diff < 0) {
      dom.statDiff.textContent = '黑 +' + (-diff);
      dom.statDiff.className = 'stat-v black';
    } else {
      dom.statDiff.textContent = '均势';
      dom.statDiff.className = 'stat-v';
    }
    dom.statDiff.title = '红方子力 ' + redSum + ' · 黑方子力 ' + blackSum;

    /* AI 推演信息 */
    if (state.thinking) {
      var sec = ((performance.now() - state.thinkingStart) / 1000).toFixed(1);
      dom.statAI.textContent = '推演 ' + sec + 's';
      dom.statAI.className = 'stat-v small gold';
      dom.statAI.title = 'AI 沉思中…';
    } else if (state.mode === 'ai' && state.lastAI && view.live) {
      var ai = state.lastAI;
      dom.statAI.textContent = (ai.book ? '开局库' : '深度 ' + ai.depth) + ' · ' + fmtTime(ai.timeMs);
      dom.statAI.className = 'stat-v small';
      dom.statAI.title = '节点 ' + ai.nodes + ' · 评分 ' + ai.score +
        (ai.mateIn ? ' · 杀 ' + ai.mateIn + ' 步' : '') + ' · ' + ai.difficulty;
    } else {
      dom.statAI.textContent = '—';
      dom.statAI.className = 'stat-v small';
      dom.statAI.title = '';
    }

    /* 双方状态卡 */
    var modeAI = state.mode === 'ai';
    var diffShort = E.DIFFICULTIES[state.difficulty].short;
    dom.tagRed.textContent = modeAI ? (state.playerSide === RED ? '你' : diffShort) : '玩家';
    dom.tagBlack.textContent = modeAI ? (state.playerSide === BLACK ? '你' : diffShort) : '玩家';

    var cards = [
      { side: RED, card: dom.cardRed, st: dom.stateRed, cap: dom.capRed },
      { side: BLACK, card: dom.cardBlack, st: dom.stateBlack, cap: dom.capBlack }
    ];
    for (var s = 0; s < 2; s++) {
      var it = cards[s], sd = it.side;
      var isThinking = view.live && state.thinking && modeAI && sd === aiSide();
      var active = view.side === sd && !(view.live && state.over);
      var checked = view.gaveCheck && view.side === sd;
      var txt;
      if (view.live && state.over) {
        txt = state.over.winner === 0 ? '和棋' : (state.over.winner === sd ? '获胜' : '落败');
      } else if (isThinking) {
        txt = '<span class="thinking-pulse">沉思中…</span>';
      } else if (checked) {
        txt = '被将军！';
      } else if (active) {
        txt = view.live ? '行棋中' : '轮到行棋';
      } else {
        txt = '等待';
      }
      it.st.innerHTML = txt;
      it.card.classList.toggle('active', active);
      it.card.classList.toggle('thinking', isThinking);
      it.card.classList.toggle('in-check', checked);

      /* 已吃棋子：本方吃掉的对方棋子 */
      var oppSide = -sd;
      var oppCounts = oppSide === BLACK ? cntB : cntR;
      var names = oppSide === RED ? E.PIECE_NAMES.red : E.PIECE_NAMES.black;
      var html = '';
      for (var k = 0; k < CAP_ORDER.length; k++) {
        var ty = CAP_ORDER[k];
        var missing = INITIAL_COUNTS[ty] - oppCounts[ty];
        for (var m = 0; m < missing; m++) {
          html += '<span class="cap-chip ' + (oppSide === RED ? 'red' : 'black') + '">' + names[ty] + '</span>';
        }
      }
      if (!html) html = '<span class="cap-empty">尚无斩获</span>';
      it.cap.innerHTML = html;
    }
  }

  function updateNotation() {
    var hist = state.game ? state.game.history : [];
    var list = dom.notationList;
    list.classList.toggle('replaying', state.replay.active);
    if (!hist.length) {
      list.innerHTML = '<div class="nt-empty"><span>棋局未启 · 静候落子</span></div>';
      return;
    }
    var lastPly = state.replay.active ? state.replay.index : hist.length;
    var html = '';
    for (var i = 0; i < hist.length; i += 2) {
      var no = (i / 2) + 1;
      var plyR = i + 1, plyB = i + 2;
      html += '<div class="nt-row"><span class="nt-no">' + no + '.</span>';
      html += '<span class="nt-mv red' + (plyR === lastPly ? ' last' : '') + '" data-ply="' + plyR + '">' + hist[i].notation + '</span>';
      if (hist[i + 1]) {
        html += '<span class="nt-mv black' + (plyB === lastPly ? ' last' : '') + '" data-ply="' + plyB + '">' + hist[i + 1].notation + '</span>';
      } else {
        html += '<span class="nt-mv pending">' + (plyR === lastPly ? '…' : '') + '</span>';
      }
      html += '</div>';
    }
    list.innerHTML = html;
    list.scrollTop = list.scrollHeight;
  }

  function updateButtons() {
    if (!dom.btnUndo) return;
    dom.btnUndo.disabled = state.replay.active || !canUndo();
    dom.btnHint.disabled = state.replay.active || !canHumanMoveNow() || state.hintBusy;
    dom.btnHint.classList.toggle('busy', !!state.hintBusy);
    dom.hintLabel.textContent = state.hintBusy ? '推演中…' : '妙手提示';
    dom.btnFlip.disabled = false;
    dom.btnRestart.disabled = false;

    /* 复盘条 */
    var total = state.snapshots.length - 1;
    dom.replayBar.hidden = !state.replay.active;
    if (state.replay.active) {
      var idx = clamp(state.replay.index, 0, total);
      dom.replayInfo.textContent = '第 ' + idx + ' / ' + total + ' 步';
      dom.btnFirst.disabled = idx <= 0;
      dom.btnPrev.disabled = idx <= 0;
      dom.btnNext.disabled = idx >= total;
      dom.btnLast.disabled = idx >= total;
    }
  }

  function showStamp() {
    if (!dom.stamp) return;
    dom.stamp.classList.remove('show');
    void dom.stamp.offsetWidth;
    dom.stamp.classList.add('show');
  }
  function clearStamp() {
    if (dom.stamp) dom.stamp.classList.remove('show');
  }
  function showToast(msg, ms) {
    if (!dom.toast) return;
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('show');
    }, ms || 2400);
  }
  function hideToast() {
    window.clearTimeout(toastTimer);
    if (dom.toast) dom.toast.classList.remove('show');
  }

  /* ======================================================================
   * 事件绑定
   * ==================================================================== */
  function bindEvents() {
    dom.canvas.addEventListener('pointerdown', onPointerDown);
    dom.canvas.addEventListener('pointermove', onPointerMove);
    dom.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    dom.modeGroup.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-mode]') : null;
      if (!b) return;
      Sound.ensure();
      setMode(b.getAttribute('data-mode'));
    });
    dom.diffGroup.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-diff]') : null;
      if (!b) return;
      Sound.ensure();
      setDifficulty(b.getAttribute('data-diff'));
    });
    dom.sideGroup.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-side]') : null;
      if (!b) return;
      Sound.ensure();
      setSide(b.getAttribute('data-side') === 'black' ? BLACK : RED);
    });
    dom.btnSound.addEventListener('click', function () { Sound.ensure(); toggleSound(); });

    dom.btnUndo.addEventListener('click', function () { Sound.ensure(); undoMove(); });
    dom.btnHint.addEventListener('click', function () { Sound.ensure(); requestHint(); });
    dom.btnFlip.addEventListener('click', function () { Sound.ensure(); toggleFlip(); });
    dom.btnRestart.addEventListener('click', function () {
      Sound.ensure();
      newGame();
      Sound.soft();
      showToast('已重新开局', 1200);
    });

    dom.btnAgain.addEventListener('click', function () { Sound.ensure(); newGame(); });
    dom.btnReview.addEventListener('click', function () { Sound.ensure(); closeModal(); startReplay(); });

    dom.btnFirst.addEventListener('click', function () { replayGo(0); });
    dom.btnPrev.addEventListener('click', function () { replayGo(state.replay.index - 1); });
    dom.btnNext.addEventListener('click', function () { replayGo(state.replay.index + 1); });
    dom.btnLast.addEventListener('click', function () { replayGo(state.snapshots.length - 1); });
    dom.btnExitReplay.addEventListener('click', function () { Sound.soft(); exitReplay(); });

    dom.notationList.addEventListener('click', function (e) {
      if (!state.replay.active) return;
      var el = e.target.closest ? e.target.closest('[data-ply]') : null;
      if (!el) return;
      replayGo(parseInt(el.getAttribute('data-ply'), 10) || 0);
    });

    window.addEventListener('keydown', function (e) {
      if (!state.replay.active) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); replayGo(state.replay.index - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); replayGo(state.replay.index + 1); }
      else if (e.key === 'Home') { e.preventDefault(); replayGo(0); }
      else if (e.key === 'End') { e.preventDefault(); replayGo(state.snapshots.length - 1); }
    });

    window.addEventListener('resize', function () { layout(); });
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () {
        if (layoutScheduled) return;
        layoutScheduled = true;
        window.requestAnimationFrame(function () {
          layoutScheduled = false;
          layout();
        });
      });
      ro.observe(dom.stage);
    }
  }

  /* ======================================================================
   * 初始化
   * ==================================================================== */
  function init() {
    dom = {
      stage: $('boardStage'),
      canvas: $('board'),
      stamp: $('checkStamp'),
      toast: $('toast'),
      replayBar: $('replayBar'),
      replayInfo: $('replayInfo'),
      btnFirst: $('btnFirst'), btnPrev: $('btnPrev'), btnNext: $('btnNext'), btnLast: $('btnLast'),
      btnExitReplay: $('btnExitReplay'),
      controls: $('controls'),
      modeGroup: $('modeGroup'),
      diffGroup: $('diffGroup'),
      sideGroup: $('sideGroup'),
      btnSound: $('btnSound'),
      cardRed: $('cardRed'), cardBlack: $('cardBlack'),
      tagRed: $('tagRed'), tagBlack: $('tagBlack'),
      stateRed: $('stateRed'), stateBlack: $('stateBlack'),
      capRed: $('capRed'), capBlack: $('capBlack'),
      statTurn: $('statTurn'), statDiff: $('statDiff'), statAI: $('statAI'),
      notationList: $('notationList'),
      btnUndo: $('btnUndo'), btnHint: $('btnHint'), btnFlip: $('btnFlip'), btnRestart: $('btnRestart'),
      hintLabel: $('hintLabel'),
      modal: $('modal'), modalSeal: $('modalSeal'), modalTitle: $('modalTitle'),
      modalReason: $('modalReason'), modalSub: $('modalSub'), modalStats: $('modalStats'),
      btnAgain: $('btnAgain'), btnReview: $('btnReview')
    };
    mainCtx = dom.canvas.getContext('2d');
    bindEvents();
    layout();
    newGame();
    window.requestAnimationFrame(tick);
  }

  /* 对外诊断接口（便于自动化验收与调试） */
  window.XiangqiApp = {
    engine: E,
    state: state,
    newGame: function () { newGame(); },
    loadFEN: function (fen) { newGame(fen); },
    undo: undoMove,
    hint: requestHint,
    flip: toggleFlip,
    replayGo: replayGo,
    get view() { return currentView(); },
    get geometry() {
      return { W: geo.W, H: geo.H, cs: geo.cs, ox: geo.ox, oy: geo.oy, flip: state.flip, dpr: geo.dpr, R: geo.R };
    },
    get searchMode() { return client.mode(); },
    squareToClient: function (sq) {
      if (!geo.ready) return null;
      var rect = dom.canvas.getBoundingClientRect();
      var x = sq % 9, y = (sq / 9) | 0;
      var dx = state.flip ? 8 - x : x, dy = state.flip ? 9 - y : y;
      var lx = geo.ox + dx * geo.cs, ly = geo.oy + dy * geo.cs;
      return { x: rect.left + lx * rect.width / geo.W, y: rect.top + ly * rect.height / geo.H };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
