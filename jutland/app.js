/* ============================================================================
 * 困兽犹斗 · 日德兰海战 1916 — Commercial Hex Wargame Web Edition (app.js)
 * Vanilla JS IIFE · zero dependencies · works offline under file:// and Web
 * Depends on globals: JutlandData (data.js), JutlandEngine (engine.js), JutlandAI (ai.js)
 * ========================================================================== */
(function () {
  'use strict';

  var D = window.JutlandData, Engine = window.JutlandEngine, AI = window.JutlandAI;
  if (!D || !Engine || !AI) {
    console.error('Jutland app.js: 缺少 data.js / engine.js / ai.js，请确认脚本按顺序加载。');
    return;
  }

  /* ------------------------------------------------------------------ *
   * 0. Shorthands, constants & helpers
   * ------------------------------------------------------------------ */
  var $ = function (id) { return document.getElementById(id); };
  var SQ3 = Math.sqrt(3);
  var TAU = Math.PI * 2;
  var SAVE_KEY = 'jutland_wargame_web_save_v1';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;';
    });
  }
  function tryCall(fn) {
    try { return fn(); } catch (e) { console.warn('[Jutland] engine call failed:', e); return { ok: false, reason: 'error', error: String((e && e.message) || e) }; }
  }
  function isOk(r) { return !!(r && r.ok); }
  function byId(a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); }
  function pct(x) { return Math.round((Number(x) || 0) * 100) + '%'; }
  function signed(n) { return (n > 0 ? '+' : '') + n; }

  var SIDE_NAME = { DE: '德军', GB: '英军' };
  var SIDE_FULL = { DE: '德意志帝国海军', GB: '英国皇家海军' };
  var TYPE_LABEL = { capital: '主力舰', cruiser: '巡洋舰', destroyer: '驱逐舰' };
  var TYPE_CODE = { capital: 'BB', cruiser: 'CL', destroyer: 'DD' };
  var FACE_ZH = { 1: '北', 2: '东北', 3: '东南', 4: '南', 5: '西南', 6: '西北' };
  var EDGE_ZH = { top: '北边', right: '东边', bottom: '南边', left: '西边' };
  var EDGE_ZH_LONG = { top: '北侧顶边', right: '东侧右边', bottom: '南侧底边', left: '西侧左边' };
  var EDGE_VEC = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
  var ZONE_STYLE = {
    germanReinforce: { key: 'germanReinforce', label: '德军增援区', color: '#f2c14e', rgb: '242,193,78' },
    britishReinforce: { key: 'britishReinforce', label: '英军增援区', color: '#ff5a5f', rgb: '255,90,95' },
    germanRetreat: { key: 'germanRetreat', label: '德军撤离区', color: '#5fe0a0', rgb: '95,224,160' }
  };
  var ZONE_DIM = { color: '#93a6bf', rgb: '147,166,191' };

  var PAL = {
    day: {
      plank0: '#0a1626', plank1: '#102236', sea0: '#122c49', sea1: '#1a3d61',
      seaHi: 'rgba(62,126,188,0.18)', seaLo: 'rgba(8,26,50,0.14)',
      grid: 'rgba(227,196,128,0.26)', coast: 'rgba(223,192,115,0.78)', coastGlow: 'rgba(223,192,115,0.42)',
      coord: 'rgba(214,232,248,0.68)',
      plaqueBg: '#f1e5ca', plaqueBg2: '#dfd0ad', plaqueBorder: '#7c6230', plaqueBorderSoft: 'rgba(110,82,27,0.42)',
      plaqueText: '#1f160c', plaqueSub: '#51402a'
    },
    night: {
      plank0: '#040912', plank1: '#071120', sea0: '#081326', sea1: '#0e203c',
      seaHi: 'rgba(42,96,168,0.18)', seaLo: 'rgba(3,9,22,0.18)',
      grid: 'rgba(130,178,236,0.20)', coast: 'rgba(126,178,238,0.62)', coastGlow: 'rgba(92,152,235,0.58)',
      coord: 'rgba(162,202,246,0.58)',
      plaqueBg: '#121d2d', plaqueBg2: '#0b131f', plaqueBorder: 'rgba(130,180,240,0.6)', plaqueBorderSoft: 'rgba(130,180,240,0.26)',
      plaqueText: '#cde4ff', plaqueSub: '#86aad4'
    }
  };

  var REASON_TEXT = {
    no_mp: '移动力不足', insufficient_mp: '移动力不足', not_enough_mp: '移动力不足',
    already_turned_in_place: '本阶段已原地转向', same_facing: '与当前朝向相同',
    no_enemy_in_target_hex: '舰艏方向格内没有敌方舰船',
    not_destroyer: '仅驱逐舰可发射鱼雷', not_destroyer_torpedo: '仅驱逐舰可发射鱼雷',
    rule_disabled: '该可选规则未启用', no_de_capital: '需要包含德军主力舰',
    already_used_this_turn: '本回合德军加成已使用', main_fire_only: '仅主射击阶段可用',
    attacker_cannot_main_fire: '该舰种不能进行主射击', attacker_cannot_react_fire: '仅主力舰可进行反应射击',
    react_fire_capital_only: '反应炮击仅主力舰可参与', react_fire_single_attacker: '反应炮击仅限单舰 1 对 1',
    attacker_not_board: '该舰不在场', attacker_not_on_board: '该舰不在场', unit_not_on_board: '该舰不在场',
    attacker_in_reinforce: '增援区内的舰船不可射击', attacker_in_reinforce_zone: '增援区内的舰船不可射击',
    target_in_reinforce: '增援区内的目标不可被攻击', target_in_reinforce_zone: '增援区内的目标不可被攻击',
    in_reinforce_zone: '增援区内的舰船不可执行此操作', reinforce_zone: '不可对增援区内发射鱼雷',
    enemy_reinforce_zone: '不可驶入敌方增援区', enemy_retreat_zone: '不可驶入德军撤离区', off_map: '超出海图边界',
    out_of_range: '超出射程', no_los: '海雾阻挡视线', los_blocked_by_mist: '海雾阻挡视线', mist_range_1: '海雾中仅能射击 1 格内目标',
    must_target_same_hex: '同格敌舰必须优先攻击', must_target_same_hex_enemy: '同格内有敌舰，规则要求必须优先炮击同格敌舰',
    divided_fire_not_nearest: '分火规则：必须优先射击最近的合法敌舰',
    already_fired: '该舰本阶段已射击', fired_this_phase: '该舰本阶段已射击',
    target_already_targeted_this_phase: '该舰本射击阶段已被选为目标（每阶段每舰仅限炮击一次）',
    already_used_torpedo: '本阶段已发射鱼雷', torpedo_already_used: '本阶段已发射鱼雷',
    disrupted: '混乱中无法雷击', attacker_disrupted: '混乱中无法雷击',
    zero_atk: '该舰有效攻击为 0，无法炮击', zero_total_firepower: '合算火力不足 1 点，无法开火',
    no_legal_target: '没有合法目标', target_not_board: '目标不在场', target_not_on_board: '目标不在场',
    friendly_target: '不可炮击友军舰船', not_active_side: '当前不是该方行动阶段', not_active_unit: '当前不是该舰行动阶段',
    no_pending_free_turn: '当前无可用自由转向',
    not_in_setup: '当前不在部署阶段', hex_occupied: '该格已有舰船', invalid_hex: '无效六角格', blocked_hex: '阻挡区不可放置',
    gb_capital_distance: '巴勒姆与雄狮之间须间隔 6 个空格（距离 7 格）',
    de_bc_distance: '吕佐夫须与任一英军主力间隔 3 个空格（距离 4 格）',
    gb_escort_adjacency: '英军护卫舰须放在巴勒姆或雄狮的邻格',
    de_escort_adjacency: '德军护卫舰须放在吕佐夫的邻格',
    gb_anchors_not_placed: '请先部署英军主力舰',
    de_bc_not_placed: '请先部署德军吕佐夫',
    invalid_facing: '无效朝向', unknown_side_or_unit: '未知阵营或单位', not_moving_phase: '当前不是移动阶段',
    not_fire_phase: '当前不是射击阶段', attacker_cannot_fire: '该舰无法射击', target_not_found: '目标不存在',
    unknown_target: '目标不存在', unknown_attacker: '攻击方不存在',
    attacker_not_found: '攻击方不存在', no_attackers: '未选择攻击方', game_over: '战斗已结束', wrong_phase: '当前阶段不可执行',
    no_pending_zone: '当前没有待选区域', invalid_zone: '该区域不可选择', not_in_reinforce_zone: '不在增援区',
    game_over_trigger: '战斗已结束'
  };
  function reasonText(r) {
    if (r == null) return '不可执行';
    if (typeof r === 'string') return REASON_TEXT[r] || r;
    var code = r.reason || (r.error ? 'error' : '');
    if (!code) return '不可执行';
    if (code === 'error') return '执行出错' + (r.error ? '：' + r.error : '');
    return REASON_TEXT[code] || ('不可执行（' + code + '）');
  }

  function defaultRules() {
    var rules = {};
    var defs = D.OPTIONAL_RULE_DEFS || [];
    if (Array.isArray(defs)) defs.forEach(function (d) { rules[d.key] = !!d.default; });
    else Object.keys(defs).forEach(function (k) { rules[k] = !!defs[k].default; });
    return rules;
  }
  function defaultConfig() {
    return { mode: 'ai', playerSide: 'DE', difficulty: 'commander', setupMode: 'recommended', rules: defaultRules() };
  }

  /* ------------------------------------------------------------------ *
   * 1. Real Naval Studio Audio Engine (Photorealistic WAV Recordings)
   *    10 mastered studio & AI-generated WAV assets in ./assets/sfx/
   *    Dual-path playback:
   *      - Web Audio API (XHR -> decodeAudioData -> Compressor) on Android APK & HTTP
   *      - Preloaded multi-voice HTMLAudio pool on desktop file:// & instant fallback
   *    Zero oscillator/cartoon synths; zero CORS errors on file:// preview.
   * ------------------------------------------------------------------ */
  var SFX_FILES = {
    cannon_heavy:   'assets/sfx/cannon_heavy.wav',
    cannon_light:   'assets/sfx/cannon_light.wav',
    explosion_hit:  'assets/sfx/explosion_hit.wav',
    explosion_sink: 'assets/sfx/explosion_sink.wav',
    splash:         'assets/sfx/splash.wav',
    torpedo_launch: 'assets/sfx/torpedo_launch.wav',
    torpedo_hit:    'assets/sfx/torpedo_hit.wav',
    ship_move:      'assets/sfx/ship_move.wav',
    horn:           'assets/sfx/horn.wav',
    telegraph:      'assets/sfx/telegraph.wav'
  };

  var SoundFX = {
    ctx: null,
    master: null,
    clickBuf: null,
    buffers: {},
    _raw: {},
    _fetchState: {},
    _pools: {},
    _poolIdx: {},
    _preloaded: false,
    _lastPlay: {},
    _useXhr: function () {
      try {
        if (window.location && window.location.protocol !== 'file:') return true;
        return /Android/i.test(navigator.userAgent || '');
      } catch (e) { return false; }
    },
    _canPlay: function (key, minGapMs) {
      var now = performance.now();
      var prev = this._lastPlay[key] || 0;
      if (now - prev < (minGapMs || 40)) return false;
      this._lastPlay[key] = now;
      return true;
    },
    _initNodes: function (ctx) {
      // Gentle master limiter so overlapping battleship salvos stay full & never clip
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 10;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;
      var outGain = ctx.createGain();
      outGain.gain.value = 0.88;
      comp.connect(outGain);
      outGain.connect(ctx.destination);
      this.master = comp;

      // Tiny 22ms physical mechanical-switch impulse buffer for subtle UI click
      var sr = ctx.sampleRate || 44100;
      var len = Math.max(64, Math.floor(sr * 0.022));
      var cb = ctx.createBuffer(1, len, sr);
      var cd = cb.getChannelData(0);
      for (var i = 0; i < len; i++) {
        var env = Math.pow(1 - i / len, 3.2);
        cd[i] = (Math.random() * 2 - 1) * env;
      }
      this.clickBuf = cb;
    },
    _ensurePool: function (key) {
      if (this._pools[key]) return this._pools[key];
      var url = SFX_FILES[key];
      if (!url || typeof Audio === 'undefined') return null;
      var voices = [];
      for (var i = 0; i < 3; i++) {
        try {
          var a = new Audio(url);
          a.preload = 'auto';
          if ('preservesPitch' in a) a.preservesPitch = false;
          if ('webkitPreservesPitch' in a) a.webkitPreservesPitch = false;
          if ('mozPreservesPitch' in a) a.mozPreservesPitch = false;
          voices.push(a);
        } catch (e) {}
      }
      this._pools[key] = voices;
      this._poolIdx[key] = 0;
      return voices;
    },
    _decodeKey: function (key) {
      if (!this.ctx || !this._raw[key] || this.buffers[key]) return;
      var ab = this._raw[key];
      delete this._raw[key];
      var self = this;
      try {
        this.ctx.decodeAudioData(
          ab.slice(0),
          function (decoded) { self.buffers[key] = decoded; },
          function () { self._fetchState[key] = 'failed'; }
        );
      } catch (e) {
        this._fetchState[key] = 'failed';
      }
    },
    _decodePending: function () {
      if (!this.ctx) return;
      var keys = Object.keys(this._raw);
      for (var i = 0; i < keys.length; i++) this._decodeKey(keys[i]);
    },
    _fetchKey: function (key) {
      if (!this._useXhr()) return;
      if (this._fetchState[key]) return;
      var url = SFX_FILES[key];
      if (!url) return;
      this._fetchState[key] = 'loading';
      var self = this;
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = function () {
          if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.byteLength > 44) {
            self._fetchState[key] = 'ready';
            self._raw[key] = xhr.response;
            if (self.ctx) self._decodeKey(key);
          } else {
            self._fetchState[key] = 'failed';
          }
        };
        xhr.onerror = function () { self._fetchState[key] = 'failed'; };
        xhr.send();
      } catch (e) {
        this._fetchState[key] = 'failed';
      }
    },
    preload: function () {
      if (this._preloaded) return;
      this._preloaded = true;
      var keys = Object.keys(SFX_FILES);
      var useXhr = this._useXhr();
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        this._ensurePool(k);
        if (useXhr) this._fetchKey(k);
      }
    },
    ensure: function () {
      if (!app.soundOn) return null;
      this.preload();
      try {
        if (!this.ctx) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
          this._initNodes(this.ctx);
        }
        if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume();
        this._decodePending();
        return this.ctx;
      } catch (e) { return null; }
    },
    _playPoolVoice: function (key, vol, rate) {
      if (!app.soundOn) return;
      var pool = this._ensurePool(key);
      if (!pool || !pool.length) return;
      var idx = (this._poolIdx[key] || 0) % pool.length;
      this._poolIdx[key] = (idx + 1) % pool.length;
      var el = pool[idx];
      try {
        el.pause();
        el.currentTime = 0;
        el.volume = clamp((vol == null ? 0.8 : vol) * 0.88, 0, 1);
        el.playbackRate = clamp(rate == null ? 1.0 : rate, 0.5, 2.0);
        var p = el.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    },
    _playSample: function (key, vol, rate, delaySec) {
      if (!app.soundOn) return;
      var d = Math.max(0, delaySec || 0);
      var v = vol == null ? 0.8 : vol;
      var r = rate == null ? 1.0 : rate;
      var ctx = this.ensure();
      var buf = this.buffers[key];
      if (ctx && buf) {
        try {
          var src = ctx.createBufferSource();
          src.buffer = buf;
          src.playbackRate.value = clamp(r, 0.5, 2.0);
          var g = ctx.createGain();
          g.gain.value = clamp(v, 0, 1.25);
          src.connect(g);
          g.connect(this.master || ctx.destination);
          src.start(ctx.currentTime + d);
          return;
        } catch (e) {}
      }
      // Instant fallback to preloaded HTMLAudio pool (desktop file:// or before decode completes)
      var self = this;
      if (d > 0.005) {
        setTimeout(function () { self._playPoolVoice(key, v, r); }, Math.round(d * 1000));
      } else {
        this._playPoolVoice(key, v, r);
      }
    },
    click: function () {
      if (!app.soundOn || !this._canPlay('click', 35)) return;
      var ctx = this.ensure();
      if (!ctx || !this.clickBuf) return;
      try {
        var t = ctx.currentTime;
        var src = ctx.createBufferSource();
        src.buffer = this.clickBuf;
        var flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 1280;
        flt.Q.value = 1.6;
        var g = ctx.createGain();
        g.gain.value = 0.14;
        src.connect(flt); flt.connect(g);
        g.connect(this.master || ctx.destination);
        src.start(t);
      } catch (e) {}
    },
    steer: function () {
      if (!app.soundOn || !this._canPlay('steer', 85)) return;
      this._playSample('ship_move', 0.56, 0.95 + Math.random() * 0.10, 0);
    },
    telegraph: function () {
      if (!app.soundOn || !this._canPlay('telegraph', 60)) return;
      this._playSample('telegraph', 0.62, 0.98 + Math.random() * 0.04, 0);
    },
    cannon: function (opts) {
      if (!app.soundOn || !this._canPlay('cannon', 75)) return;
      opts = opts || {};
      var heavy = opts.isHeavy !== false;
      var salvoCount = Math.max(1, Math.min(4, opts.salvoCount || 1));
      var j = 0.97 + Math.random() * 0.06;
      if (heavy) {
        // Staggered battleship main battery salvo (real heavy naval cannons)
        this._playSample('cannon_heavy', 0.90, j, 0);
        this._playSample('cannon_heavy', 0.60, j * 0.93, 0.12);
        if (salvoCount >= 2) {
          this._playSample('cannon_light', 0.54, j * 0.91, 0.235);
        }
      } else {
        // Crisp cruiser / destroyer deck gun salvo
        this._playSample('cannon_light', 0.84, j, 0);
        if (salvoCount >= 2) {
          this._playSample('cannon_light', 0.56, j * 0.93, 0.11);
        }
      }
    },
    explosion: function (isDestroyed) {
      if (!app.soundOn || !this._canPlay('explosion', 70)) return;
      var j = 0.95 + Math.random() * 0.10;
      if (isDestroyed) {
        this._playSample('explosion_sink', 0.94, j, 0);
      } else {
        this._playSample('explosion_hit', 0.86, j, 0);
      }
    },
    splash: function () {
      if (!app.soundOn || !this._canPlay('splash', 70)) return;
      this._playSample('splash', 0.72, 0.94 + Math.random() * 0.12, 0);
    },
    torpedo: function () {
      if (!app.soundOn || !this._canPlay('torpedo', 95)) return;
      this._playSample('torpedo_launch', 0.78, 0.97 + Math.random() * 0.06, 0);
    },
    torpedoHit: function (isDestroyed) {
      if (!app.soundOn || !this._canPlay('torpedoHit', 85)) return;
      var j = 0.96 + Math.random() * 0.08;
      this._playSample('torpedo_hit', 0.90, j, 0);
      if (isDestroyed) {
        this._playSample('explosion_sink', 0.72, 0.92, 0.36);
      }
    },
    horn: function () {
      if (!app.soundOn || !this._canPlay('horn', 160)) return;
      this._playSample('horn', 0.72, 1.0, 0);
    },
    fanfare: function () {
      if (!app.soundOn) return;
      // Authentic naval victory salute: battleship steam horn + double brass ship bell
      this._playSample('horn', 0.74, 1.02, 0);
      this._playSample('telegraph', 0.58, 1.05, 0.30);
      this._playSample('telegraph', 0.64, 1.12, 0.58);
    },
    defeat: function () {
      if (!app.soundOn) return;
      // Authentic naval defeat atmosphere: deep solitary foghorn + slow ship bell
      this._playSample('horn', 0.70, 0.86, 0);
      this._playSample('telegraph', 0.50, 0.88, 0.65);
    }
  };
  window.__JutlandSFX = SoundFX;

  /* ------------------------------------------------------------------ *
   * 2. App state
   * ------------------------------------------------------------------ */
  var app = {
    engine: null, ai: null,
    config: defaultConfig(),
    mode: 'ai', playerSide: 'DE', difficulty: 'commander', setupMode: 'recommended',
    selectedId: null, selectedAttackers: [], selectedTargetId: null, useBoost: false,
    facingPickerOpen: false, lastClickHex: null, setupFacingSide: 'DE',
    undoStack: [], pendingEnd: false, pendingEndTimer: null,
    showCoords: true, showArcs: true, soundOn: true,
    titleOpen: true,
    ledgerOpen: false, ledgerTab: 'dossier',
    view: { zoom: 1, panX: 0, panY: 0 },
    camAnim: null,
    cssW: 0, cssH: 0, fit: 30,
    effects: [], callouts: [], hoverHex: null, hoverPetal: null,
    drag: { down: false, button: -1, pointerId: null, pointerType: 'mouse', startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false },
    gameToken: 0, aiTimer: null,
    lastKey: '', lastIsNight: false, lastLogSig: '',
    toastTimer: null, toastFadeTimer: null, bannerTimer: null,
    moveState: null, fireState: null, readyUnitIds: [], hasEndWarnings: false,
    renderCache: null, dirty: true, lastDrawMs: 0, hasActiveBattle: false
  };

  function requestDraw() { app.dirty = true; }

  /* ------------------------------------------------------------------ *
   * 3. Geometry & smart camera helpers
   * ------------------------------------------------------------------ */
  var validHexes = D.getAllValidHexes();
  var hexList = validHexes.map(function (h) { var p = D.hexToPixel(h.col, h.row, 1); return { col: h.col, row: h.row, key: D.hexKey(h.col, h.row), x: p.x, y: p.y }; });
  var hexByKey = {};
  hexList.forEach(function (h) { hexByKey[h.key] = h; });
  var CX = 10.5;
  var CY = (21.650635094610966 - 0.8660254037844386) / 2;
  var HEX_V = [[1, 0], [0.5, SQ3 / 2], [-0.5, SQ3 / 2], [-1, 0], [-0.5, -SQ3 / 2], [0.5, -SQ3 / 2]];
  var DIR_EDGE = { 1: [4, 5], 2: [5, 0], 3: [0, 1], 4: [1, 2], 5: [2, 3], 6: [3, 4] };
  var BORDER_EDGES = [];
  (function buildBorder() {
    for (var i = 0; i < hexList.length; i++) {
      var h = hexList[i];
      for (var d = 1; d <= 6; d++) {
        var nb = D.getNeighbor(h.col, h.row, d);
        if (!nb || !D.isValidHex(nb.col, nb.row)) {
          var e = DIR_EDGE[d];
          BORDER_EDGES.push([h.x + HEX_V[e[0]][0], h.y + HEX_V[e[0]][1], h.x + HEX_V[e[1]][0], h.y + HEX_V[e[1]][1]]);
        }
      }
    }
  })();
  var ZONE_CAND_CACHE = {};
  for (var kk = 1; kk <= 6; kk++) {
    try { ZONE_CAND_CACHE[kk] = D.getZoneCandidates(kk) || []; } catch (e) { ZONE_CAND_CACHE[kk] = []; }
  }

  function isPortraitPhone() { return window.innerWidth <= 780 && window.innerHeight > window.innerWidth; }
  function isTouchUi() { return window.innerWidth < 1024 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); }

  function baseFitScale() {
    var cw = Math.max(200, app.cssW || 800);
    var ch = Math.max(180, app.cssH || 500);
    var padX = isPortraitPhone() ? 16 : 66;
    var padY = 44;
    return Math.min((cw - padX) / 24.4, (ch - padY) / 23.8);
  }
  function fitScale() { return baseFitScale() * app.view.zoom; }
  function viewCenterY() { return app.cssH / 2 + 4; }
  function w2s(x, y) {
    var s = app.fit;
    return [app.cssW / 2 + app.view.panX + (x - CX) * s, viewCenterY() + app.view.panY + (y - CY) * s];
  }
  function hexCenter(col, row) { var p = D.hexToPixel(col, row, 1); return w2s(p.x, p.y); }
  function screenToHex(sx, sy) {
    var s = app.fit || 1;
    var cx0 = app.cssW / 2 + app.view.panX, cy0 = viewCenterY() + app.view.panY;
    var best = null, bestD = Infinity, lim = s * 0.97;
    for (var i = 0; i < hexList.length; i++) {
      var h = hexList[i];
      var dx = (h.x - CX) * s + cx0 - sx, dy = (h.y - CY) * s + cy0 - sy;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; best = h; }
    }
    if (best && bestD <= lim * lim) return { col: best.col, row: best.row, key: best.key };
    return null;
  }
  function clampPanFor(z, px, py) {
    var s = baseFitScale() * z;
    var mapW = 24.4 * s, mapH = 23.8 * s;
    var maxX = Math.max(0, (mapW - (app.cssW || 800) * 0.72) / 2);
    var maxY = Math.max(0, (mapH - (app.cssH || 500) * 0.72) / 2);
    if (z <= 1.02) { maxX = Math.min(maxX, 24); maxY = Math.min(maxY, 24); }
    return [clamp(px, -maxX, maxX), clamp(py, -maxY, maxY)];
  }
  function zoomBy(factor, anchorX, anchorY) {
    app.camAnim = null;
    var ax = anchorX != null ? anchorX : app.cssW / 2;
    var ay = anchorY != null ? anchorY : viewCenterY();
    var oldZoom = app.view.zoom;
    var nz = clamp(oldZoom * factor, 0.85, 3.0);
    if (Math.abs(nz - oldZoom) < 0.0005) return;
    var sOld = fitScale(), cyBase = viewCenterY();
    var wx = CX + (ax - app.cssW / 2 - app.view.panX) / sOld;
    var wy = CY + (ay - cyBase - app.view.panY) / sOld;
    app.view.zoom = nz;
    var sNew = fitScale();
    var cl = clampPanFor(nz, ax - app.cssW / 2 - (wx - CX) * sNew, ay - cyBase - (wy - CY) * sNew);
    app.view.panX = cl[0]; app.view.panY = cl[1];
    requestDraw();
  }
  function resetView() {
    app.camAnim = null;
    app.view.zoom = 1; app.view.panX = 0; app.view.panY = 0;
    requestDraw();
  }
  function focusActionZone(instant) {
    // Only auto-zoom on narrow portrait phones; Landscape & Desktop show the crisp full sea chart centered!
    if (!isPortraitPhone()) { resetView(); return; }
    var wantZoom = 1.48;
    var p = D.hexToPixel(7, 3, 1);
    var sTarget = baseFitScale() * wantZoom;
    var cl = clampPanFor(wantZoom, -(p.x - CX) * sTarget, -(p.y - CY) * sTarget);
    if (instant || !app.cssW) {
      app.view.zoom = wantZoom; app.view.panX = cl[0]; app.view.panY = cl[1]; app.camAnim = null;
    } else {
      app.camAnim = { t0: performance.now(), dur: 280, z0: app.view.zoom, z1: wantZoom, x0: app.view.panX, x1: cl[0], y0: app.view.panY, y1: cl[1] };
    }
    requestDraw();
  }
  function panToHex(col, row, minZoom) {
    // If whole board fits nicely and user isn't zoomed in, don't shove map off-center!
    var z1 = Math.max(app.view.zoom, minZoom || (isPortraitPhone() ? 1.45 : 1.0));
    if (!isPortraitPhone() && z1 <= 1.05) { resetView(); return; }
    var p = D.hexToPixel(col, row, 1);
    var sTarget = baseFitScale() * z1;
    var cl = clampPanFor(z1, -(p.x - CX) * sTarget, -(p.y - CY) * sTarget);
    app.camAnim = { t0: performance.now(), dur: 260, z0: app.view.zoom, z1: z1, x0: app.view.panX, x1: cl[0], y0: app.view.panY, y1: cl[1] };
    requestDraw();
  }
  function stepCameraAnim(now) {
    var a = app.camAnim;
    if (!a) return;
    var t = clamp((now - a.t0) / a.dur, 0, 1);
    var ease = 1 - Math.pow(1 - t, 3);
    app.view.zoom = a.z0 + (a.z1 - a.z0) * ease;
    app.view.panX = a.x0 + (a.x1 - a.x0) * ease;
    app.view.panY = a.y0 + (a.y1 - a.y0) * ease;
    if (t >= 1) app.camAnim = null;
  }

  /* ------------------------------------------------------------------ *
   * 4. Canvas primitives & art assets
   * ------------------------------------------------------------------ */
  var ctx2d = null;
  function hexPath(ctx, cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function addHexSub(ctx, cx, cy, r) {
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  var FONT_SANS = '"Microsoft YaHei","PingFang SC","Noto Sans SC","Segoe UI",sans-serif';
  var FONT_SERIF = '"Noto Serif SC","Songti SC","SimSun",Georgia,serif';
  var FONT_MONO = '"Bahnschrift","Consolas","DIN Condensed",monospace';

  var ASSETS = {
    sea_day: './assets/sea_day.jpg',
    sea_night: './assets/sea_night.jpg',
    de_capital: './assets/de_capital.png',
    de_cruiser: './assets/de_cruiser.png',
    de_destroyer: './assets/de_destroyer.png',
    gb_capital: './assets/gb_capital.png',
    gb_cruiser: './assets/gb_cruiser.png',
    gb_destroyer: './assets/gb_destroyer.png'
  };
  var SPRITES = {};
  var BOARD_CACHE = { canvas: null, key: '', wx0: -3.6, wy0: -2.8, ww: 27.6, wh: 26.4, cs: 54 };
  var MIST_PUFF = null;
  function invalidateBoardCache() { BOARD_CACHE.key = ''; requestDraw(); }
  function getMistPuffSprite() {
    if (MIST_PUFF) return MIST_PUFF;
    if (typeof document === 'undefined') return null;
    var c = document.createElement('canvas'); c.width = 96; c.height = 96;
    var gctx = c.getContext('2d');
    var g = gctx.createRadialGradient(48, 48, 4, 48, 48, 48);
    g.addColorStop(0, 'rgba(205,228,250,0.25)');
    g.addColorStop(0.55, 'rgba(180,212,242,0.13)');
    g.addColorStop(1, 'rgba(180,212,242,0)');
    gctx.fillStyle = g; gctx.fillRect(0, 0, 96, 96);
    MIST_PUFF = c;
    return c;
  }
  (function preloadAssets() {
    if (typeof Image === 'undefined') return;
    for (var k in ASSETS) {
      if (!Object.prototype.hasOwnProperty.call(ASSETS, k)) continue;
      var im = new Image();
      im.onload = invalidateBoardCache;
      im.src = ASSETS[k];
      SPRITES[k] = im;
    }
  })();
  function getReadySprite(key) {
    var im = SPRITES[key];
    return (im && im.complete && im.naturalWidth > 0) ? im : null;
  }
  function unitAssetKey(u) {
    if (!u) return null;
    var side = u.side === 'DE' ? 'de' : 'gb';
    var tp = u.type === 'capital' ? 'capital' : (u.type === 'cruiser' ? 'cruiser' : 'destroyer');
    return side + '_' + tp;
  }
  function drawImageCover(ctx, img, x, y, w, h) {
    var iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return;
    var scale = Math.max(w / iw, h / ih), dw = iw * scale, dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /* ------------------------------------------------------------------ *
   * 5. Canvas rendering — Offscreen Cached Chart + Zero-Blur Fast Frame
   * ------------------------------------------------------------------ */
  function ensureBoardCache(night, windDir, showCoords) {
    var seaImg = getReadySprite(night ? 'sea_night' : 'sea_day');
    var key = (night ? '1' : '0') + '|' + (windDir || 1) + '|' + (showCoords ? '1' : '0') + '|' + (seaImg ? '1' : '0');
    if (BOARD_CACHE.canvas && BOARD_CACHE.key === key) return BOARD_CACHE.canvas;
    var cs = BOARD_CACHE.cs, wx0 = BOARD_CACHE.wx0, wy0 = BOARD_CACHE.wy0;
    var cw = Math.ceil(BOARD_CACHE.ww * cs), ch = Math.ceil(BOARD_CACHE.wh * cs);
    var cv = BOARD_CACHE.canvas;
    if (!cv) { cv = document.createElement('canvas'); BOARD_CACHE.canvas = cv; }
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    var ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    var P = night ? PAL.night : PAL.day;
    var toC = function (x, y) { return [(x - wx0) * cs, (y - wy0) * cs]; };
    var hc = function (col, row) { var p = D.hexToPixel(col, row, 1); return toC(p.x, p.y); };

    // 1. Clipped Sea & Crisp Hex Grid (baked ONCE — zero per-frame 180-hex clip!)
    ctx.save();
    ctx.beginPath();
    var i, h, p, sx, sy;
    for (i = 0; i < hexList.length; i++) {
      h = hexList[i]; p = toC(h.x, h.y);
      addHexSub(ctx, p[0], p[1], cs * 1.0);
    }
    if (seaImg) {
      ctx.save();
      ctx.clip();
      var pTL = toC(-1.2, -1.2), pBR = toC(22.4, 22.8);
      drawImageCover(ctx, seaImg, pTL[0], pTL[1], pBR[0] - pTL[0], pBR[1] - pTL[1]);
      ctx.fillStyle = night ? 'rgba(6,16,34,0.14)' : 'rgba(14,34,54,0.10)';
      ctx.fillRect(pTL[0], pTL[1], pBR[0] - pTL[0], pBR[1] - pTL[1]);
      // Subtle cartographic rhumb lines cleanly clipped to sea chart
      var hr0 = D.WIND_ROSE_HEX, r0 = hc(hr0.col, hr0.row);
      ctx.strokeStyle = night ? 'rgba(130,178,236,0.085)' : 'rgba(227,196,128,0.09)';
      ctx.lineWidth = 1.2;
      var rayLen = cs * 24;
      for (var rk = 0; rk < 12; rk++) {
        var ra = rk * Math.PI / 6;
        ctx.beginPath(); ctx.moveTo(r0[0], r0[1]); ctx.lineTo(r0[0] + Math.cos(ra) * rayLen, r0[1] + Math.sin(ra) * rayLen); ctx.stroke();
      }
      ctx.restore();
    } else {
      var g = ctx.createLinearGradient(0, 0, cw, ch);
      g.addColorStop(0, P.sea0); g.addColorStop(0.55, P.sea1); g.addColorStop(1, P.sea0);
      ctx.fillStyle = g; ctx.fill();
    }

    // Batched alternating hex tint + crisp single-stroke hex grid
    ctx.beginPath();
    for (i = 0; i < hexList.length; i++) {
      h = hexList[i]; if (((h.col + h.row) & 1) !== 0) continue;
      p = toC(h.x, h.y); addHexSub(ctx, p[0], p[1], cs * 0.992);
    }
    ctx.fillStyle = seaImg ? 'rgba(255,255,255,0.022)' : P.seaHi;
    ctx.fill();

    ctx.beginPath();
    for (i = 0; i < hexList.length; i++) {
      h = hexList[i]; if (((h.col + h.row) & 1) === 0) continue;
      p = toC(h.x, h.y); addHexSub(ctx, p[0], p[1], cs * 0.992);
    }
    ctx.fillStyle = seaImg ? 'rgba(0,0,0,0.032)' : P.seaLo;
    ctx.fill();

    ctx.beginPath();
    for (i = 0; i < hexList.length; i++) {
      h = hexList[i]; p = toC(h.x, h.y);
      addHexSub(ctx, p[0], p[1], cs * 0.992);
    }
    ctx.lineWidth = Math.max(1.2, cs * 0.032);
    ctx.strokeStyle = P.grid;
    ctx.stroke();

    // Subtle ocean swell markings
    ctx.beginPath();
    for (i = 0; i < hexList.length; i += 3) {
      h = hexList[i]; p = toC(h.x, h.y); sx = p[0]; sy = p[1];
      ctx.moveTo(sx - cs * 0.28, sy + cs * 0.18);
      ctx.quadraticCurveTo(sx, sy + cs * 0.06, sx + cs * 0.28, sy + cs * 0.18);
    }
    ctx.lineWidth = 1.1; ctx.strokeStyle = night ? 'rgba(120,170,240,0.065)' : 'rgba(190,226,255,0.075)';
    ctx.stroke();

    // Glowing outer brass coast border (baked once!)
    if (BORDER_EDGES.length) {
      ctx.beginPath();
      for (i = 0; i < BORDER_EDGES.length; i++) {
        var e = BORDER_EDGES[i], a = toC(e[0], e[1]), b = toC(e[2], e[3]);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      ctx.strokeStyle = P.coast; ctx.lineWidth = Math.max(2.6, cs * 0.065); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.shadowColor = P.coastGlow; ctx.shadowBlur = 10;
      ctx.stroke();
    }
    ctx.restore();

    // 2. Historical Jutland Lat/Lon Markings
    ctx.save();
    ctx.font = '700 ' + (cs * 0.19) + 'px ' + FONT_MONO;
    ctx.fillStyle = night ? 'rgba(145,186,236,0.46)' : 'rgba(227,196,128,0.50)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var lons = [[2, "5°15'E"], [6, "5°30'E"], [10, "5°45'E"], [14, "6°00'E"]];
    for (i = 0; i < lons.length; i++) {
      var q1 = hc(lons[i][0], 0);
      ctx.fillText(lons[i][1], q1[0], q1[1] - cs * 1.72);
    }
    ctx.textAlign = 'right';
    var lats = [[1, "57°10'N"], [5, "57°00'N"], [9, "56°50'N"]];
    for (i = 0; i < lats.length; i++) {
      var q2 = hc(0, lats[i][0]);
      ctx.fillText(lats[i][1], q2[0] - cs * 1.65, q2[1]);
    }
    ctx.restore();

    // 3. Admiralty Vellum Map Cartouche Plaque
    var pa = toC(15.55, 17.42), pb = toC(21.95, 21.62);
    var x0 = pa[0], y0 = pa[1], pw = pb[0] - pa[0], ph = pb[1] - pa[1];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.62)'; ctx.shadowBlur = cs * 0.34; ctx.shadowOffsetY = cs * 0.1;
    var gr = ctx.createLinearGradient(x0, y0, x0, y0 + ph);
    gr.addColorStop(0, P.plaqueBg); gr.addColorStop(1, P.plaqueBg2);
    rr(ctx, x0, y0, pw, ph, cs * 0.22); ctx.fillStyle = gr; ctx.fill();
    ctx.restore();
    ctx.save();
    rr(ctx, x0, y0, pw, ph, cs * 0.22); ctx.strokeStyle = P.plaqueBorder; ctx.lineWidth = Math.max(2, cs * 0.055); ctx.stroke();
    rr(ctx, x0 + cs * 0.16, y0 + cs * 0.16, pw - cs * 0.32, ph - cs * 0.32, cs * 0.12);
    ctx.strokeStyle = P.plaqueBorderSoft; ctx.lineWidth = 1.2; ctx.stroke();
    var pcx = x0 + pw / 2, pcy = y0 + ph / 2, maxW = Math.max(24, pw - cs * 0.6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 ' + (cs * 0.37) + 'px ' + FONT_SERIF;
    ctx.fillStyle = P.plaqueText;
    ctx.fillText('日德兰海战 · 1916', pcx, pcy - cs * 0.32, maxW);
    ctx.strokeStyle = P.plaqueBorderSoft; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(pcx - pw * 0.34, pcy + cs * 0.04); ctx.lineTo(pcx + pw * 0.34, pcy + cs * 0.04); ctx.stroke();
    ctx.font = '700 ' + (cs * 0.20) + 'px ' + FONT_MONO;
    ctx.fillStyle = P.plaqueSub;
    ctx.fillText('THE BEAST IN CAGE · 困兽犹斗', pcx, pcy + cs * 0.36, maxW);
    ctx.restore();

    // 4. Wind Rose Compass (baked per windDir)
    var wr = D.WIND_ROSE_HEX, wrc = hc(wr.col, wr.row), wcx = wrc[0], wcy = wrc[1], wR = cs * 0.66;
    ctx.save();
    ctx.beginPath(); ctx.arc(wcx, wcy, wR, 0, TAU);
    ctx.fillStyle = 'rgba(12,22,36,0.72)'; ctx.fill();
    ctx.strokeStyle = P.coast; ctx.lineWidth = Math.max(1.5, cs * 0.042); ctx.stroke();
    ctx.beginPath();
    for (var wk = 0; wk < 12; wk++) {
      var wa = -Math.PI / 2 + wk * Math.PI / 6;
      var wrad = (wk % 2 === 0) ? wR * 0.86 : wR * 0.30;
      var wx = wcx + Math.cos(wa) * wrad, wy = wcy + Math.sin(wa) * wrad;
      if (wk === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
    }
    ctx.closePath(); ctx.fillStyle = 'rgba(227,192,107,0.34)'; ctx.fill();
    ctx.strokeStyle = 'rgba(227,192,107,0.62)'; ctx.lineWidth = 1.2; ctx.stroke();
    var wv = D.FACING_VECTORS[windDir] || [0, -1], wpx = -wv[1], wpy = wv[0];
    var tailX = wcx - wv[0] * wR * 0.45, tailY = wcy - wv[1] * wR * 0.45;
    var headX = wcx + wv[0] * wR * 0.76, headY = wcy + wv[1] * wR * 0.76;
    ctx.shadowColor = 'rgba(255,214,110,0.85)'; ctx.shadowBlur = 10;
    ctx.strokeStyle = '#ffd872'; ctx.lineWidth = Math.max(2.6, cs * 0.075); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(headX, headY); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headX + wv[0] * wR * 0.16, headY + wv[1] * wR * 0.16);
    ctx.lineTo(headX + wpx * wR * 0.27, headY + wpy * wR * 0.27);
    ctx.lineTo(headX - wpx * wR * 0.27, headY - wpy * wR * 0.27);
    ctx.closePath(); ctx.fillStyle = '#ffd872'; ctx.fill();
    ctx.restore();

    // 5. Coordinate Labels & Sector Edge Plaques (baked once!)
    if (showCoords) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 ' + (cs * 0.20) + 'px ' + FONT_MONO;
      ctx.fillStyle = P.coord;
      var coords = D.COORD_HEXES || [];
      for (i = 0; i < coords.length; i++) {
        var cc = coords[i];
        if (cc.blocked || !hexByKey[cc.key]) continue;
        var cp = hc(cc.col, cc.row);
        ctx.fillText('(' + cc.x + ',' + cc.y + ')', cp[0], cp[1] - cs * 0.67);
      }
      var efs = cs * 0.27, box = efs + 8;
      ctx.font = '900 ' + efs + 'px ' + FONT_MONO;
      for (var ek = 1; ek <= 6; ek++) {
        var cands = ZONE_CAND_CACHE[ek] || [];
        for (var ej = 0; ej < cands.length; ej++) {
          var cd = cands[ej];
          if (!cd || !cd.center || cd.k !== ek) continue;
          var ct = cd.center;
          if (!D.isValidHex(ct.col, ct.row)) continue;
          var eq = hc(ct.col, ct.row), lx = eq[0], ly = eq[1];
          if (cd.edge === 'top') ly = eq[1] - cs * 1.18;
          else if (cd.edge === 'bottom') ly = eq[1] + cs * 1.18;
          else if (cd.edge === 'left') lx = eq[0] - cs * 1.16;
          else lx = eq[0] + cs * 1.16;
          ctx.globalAlpha = cd.selectable ? 1 : 0.42;
          rr(ctx, lx - box / 2, ly - box / 2, box, box, 4);
          ctx.fillStyle = 'rgba(18,26,38,0.88)'; ctx.fill();
          ctx.strokeStyle = 'rgba(223,192,115,0.68)'; ctx.lineWidth = 1.4; ctx.stroke();
          ctx.fillStyle = '#f5dc96';
          ctx.fillText(String(ek), lx, ly + 0.5);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }

    BOARD_CACHE.key = key;
    return cv;
  }

  function draw(now) {
    var canvas = els.mapCanvas, ctx = ctx2d;
    if (!canvas || !ctx) return;
    stepCameraAnim(now);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var parent = canvas.parentElement;
    var cw = Math.max(1, Math.round(canvas.clientWidth || (parent ? parent.clientWidth : 0) || 960));
    var ch = Math.max(1, Math.round(canvas.clientHeight || (parent ? parent.clientHeight : 0) || 640));
    var bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (app.cssW !== cw || app.cssH !== ch || canvas.width !== bw || canvas.height !== bh) {
      app.cssW = cw; app.cssH = ch; canvas.width = bw; canvas.height = bh;
    }
    app.fit = fitScale();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var eng = app.engine;
    if (!eng) { ctx.fillStyle = '#0c1828'; ctx.fillRect(0, 0, cw, ch); return; }
    var st = eng.state, night = !!st.isNight, P = night ? PAL.night : PAL.day, s = app.fit;
    if (!app.renderCache) buildRenderCache(st);

    drawBackdrop(ctx, cw, ch, night, P, now);
    // Single ultra-fast GPU blit of entire static hex sea chart + borders + plaque + compass + coords!
    var bc = ensureBoardCache(night, st.windDir, app.showCoords);
    if (bc) {
      var p0 = w2s(BOARD_CACHE.wx0, BOARD_CACHE.wy0);
      ctx.drawImage(bc, p0[0], p0[1], BOARD_CACHE.ww * s, BOARD_CACHE.wh * s);
    }

    drawZones(ctx, s, st, P, now);
    drawMist(ctx, s, P, st, now);
    drawArcTints(ctx, s, P, st, now);
    drawMovePreview(ctx, s, st, now);
    drawFireOverlays(ctx, s, st, now);
    drawSelectionRings(ctx, s, st, now);
    drawTokens(ctx, s, st, now);
    drawFireArcs(ctx, s, st, now);
    drawHoverCourse(ctx, s, st, now);
    drawFacingPetals(ctx, s, st, now);
    drawEffects(ctx, s, now);
    drawCallouts(ctx, s, now);
    drawHover(ctx, s, st, now);
  }

  function drawBackdrop(ctx, cw, ch, night, P, now) {
    var seaImg = getReadySprite(night ? 'sea_night' : 'sea_day');
    if (seaImg) {
      drawImageCover(ctx, seaImg, 0, 0, cw, ch);
      ctx.fillStyle = night ? 'rgba(4,9,18,0.68)' : 'rgba(8,18,30,0.56)';
      ctx.fillRect(0, 0, cw, ch);
    } else {
      ctx.fillStyle = P.plank0;
      ctx.fillRect(0, 0, cw, ch);
    }
    if (night) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var cones = [
        { x: cw * 0.08, y: -ch * 0.04, a: 0.72 + Math.sin(now / 5200) * 0.22, len: Math.max(cw, ch) * 1.05 },
        { x: cw * 0.96, y: ch * 1.04, a: -2.42 + Math.sin(now / 6100 + 1.7) * 0.20, len: Math.max(cw, ch) * 1.05 }
      ];
      for (var i = 0; i < cones.length; i++) {
        var c = cones[i];
        ctx.fillStyle = 'rgba(115,165,235,0.032)';
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, c.len, c.a - 0.17, c.a + 0.17); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(145,198,255,0.028)';
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, c.len * 0.85, c.a - 0.085, c.a + 0.085); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  function zoneKeys(zone) {
    if (!zone) return [];
    if (Array.isArray(zone.hexKeys)) return zone.hexKeys;
    if (Array.isArray(zone.hexes)) return zone.hexes.map(function (h) { return typeof h === 'string' ? h : D.hexKey(h.col, h.row); });
    return [];
  }
  function drawChevrons(ctx, sx, sy, dx, dy, size, count, color, now) {
    var px = -dy, py = dx;
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.6, size * 0.17); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var k = 0; k < count; k++) {
      var ph = ((now / 1100) + k / count) % 1, off = (ph - 0.5) * size * 2.2, alpha = Math.sin(ph * Math.PI);
      var bx = sx + dx * off, by = sy + dy * off;
      ctx.globalAlpha = 0.25 + 0.75 * alpha;
      ctx.beginPath();
      ctx.moveTo(bx - dx * size * 0.5 + px * size * 0.62, by - dy * size * 0.5 + py * size * 0.62);
      ctx.lineTo(bx + dx * size * 0.5, by + dy * size * 0.5);
      ctx.lineTo(bx - dx * size * 0.5 - px * size * 0.62, by - dy * size * 0.5 - py * size * 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawZoneGroup(ctx, s, zone, style, opts) {
    var o = opts || {}, keys = zoneKeys(zone);
    if (!keys.length) return;
    var now = o.now || 0, pulse = o.pulse ? (0.62 + 0.38 * Math.sin(now / 330)) : 1;
    var fillA = (o.fill != null ? o.fill : 0.12) * pulse;
    var strokeA = (o.stroke != null ? o.stroke : 0.85) * (o.dim ? 0.7 : pulse);
    ctx.save();
    for (var i = 0; i < keys.length; i++) {
      var h = hexByKey[keys[i]]; if (!h) continue;
      var p = w2s(h.x, h.y), sx = p[0], sy = p[1];
      hexPath(ctx, sx, sy, s * 0.93);
      ctx.fillStyle = 'rgba(' + style.rgb + ',' + fillA.toFixed(3) + ')'; ctx.fill();
      ctx.setLineDash([s * 0.22, s * 0.15]); ctx.lineDashOffset = -(now / 95) % 1000;
      ctx.strokeStyle = 'rgba(' + style.rgb + ',' + strokeA.toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.8, s * 0.058); ctx.stroke(); ctx.setLineDash([]);
      if (o.chevrons && o.edge) { var dv = EDGE_VEC[o.edge] || [0, -1]; drawChevrons(ctx, sx, sy, dv[0], dv[1], s * 0.24, o.chevrons, style.color, now); }
    }
    if (o.label && zone.center) {
      var ch = hexByKey[D.hexKey(zone.center.col, zone.center.row)];
      if (ch) {
        var q = w2s(ch.x, ch.y), fs = Math.max(8.5, s * 0.23);
        ctx.font = '800 ' + fs + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var tw = ctx.measureText(o.label).width, bw = tw + s * 0.24, bh = fs + s * 0.14;
        var lx = q[0], ly = q[1] + (o.labelDy != null ? o.labelDy : s * 0.68);
        rr(ctx, lx - bw / 2, ly - bh / 2, bw, bh, 3);
        ctx.fillStyle = o.dim ? 'rgba(16,24,36,0.85)' : 'rgba(10,18,30,0.92)'; ctx.fill();
        ctx.strokeStyle = 'rgba(' + style.rgb + ',' + (o.dim ? 0.5 : 0.92) + ')'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = o.dim ? 'rgba(190,202,220,0.75)' : style.color; ctx.fillText(o.label, lx, ly + 0.5);
      }
    }
    ctx.restore();
  }
  function drawZones(ctx, s, st, P, now) {
    var human = isHumanControl();
    if (st.germanReinforceZone) drawZoneGroup(ctx, s, st.germanReinforceZone, ZONE_STYLE.germanReinforce, { now: now, label: '德军增援区', fill: 0.11, stroke: 0.74 });
    if (st.britishReinforceZone) drawZoneGroup(ctx, s, st.britishReinforceZone, ZONE_STYLE.britishReinforce, { now: now, label: '英军增援区', fill: 0.11, stroke: 0.74 });
    if (st.germanRetreatZone) drawZoneGroup(ctx, s, st.germanRetreatZone, ZONE_STYLE.germanRetreat, { now: now, label: '德军撤离区', fill: 0.13, stroke: 0.88, chevrons: 3, edge: st.germanRetreatZone.edge });
    var pz = st.pendingZoneChoice;
    if (st.phase === 'PREP_CHOOSE_ZONE' && pz && Array.isArray(pz.candidates)) {
      var style = ZONE_STYLE[pz.type] || ZONE_STYLE.germanReinforce;
      var hov = human && app.hoverHex ? app.hoverHex.key : null;
      for (var i = 0; i < pz.candidates.length; i++) {
        var c = pz.candidates[i], isHover = !!(hov && c.hexKeys && c.hexKeys.indexOf(hov) >= 0);
        if (c.selectable) drawZoneGroup(ctx, s, c, style, { now: now, pulse: true, fill: isHover ? 0.34 : 0.16, stroke: 1.0, label: (EDGE_ZH[c.edge] || c.edge) + ' ' + c.k + (c.clamped ? '(调)' : ''), chevrons: pz.type === 'germanRetreat' ? 2 : 0, edge: c.edge });
        else drawZoneGroup(ctx, s, c, ZONE_DIM, { now: now, fill: 0.05, stroke: 0.45, dim: true, label: (EDGE_ZH[c.edge] || c.edge) + ' ✕' });
      }
    }
    // Custom setup legal placement hexes (cached in app.renderCache — zero per-frame engine calls!)
    if (st.phase === 'SETUP' && human && app.renderCache && app.renderCache.setupLegalKeys.length) {
      var lkeys = app.renderCache.setupLegalKeys;
      var pulse = 0.65 + 0.35 * Math.sin(now / 320);
      ctx.save();
      ctx.beginPath();
      for (var k = 0; k < lkeys.length; k++) {
        var hx = hexByKey[lkeys[k]]; if (!hx) continue;
        var hp = w2s(hx.x, hx.y);
        addHexSub(ctx, hp[0], hp[1], s * 0.88);
      }
      ctx.fillStyle = 'rgba(56,201,128,' + (0.14 + 0.10 * pulse).toFixed(3) + ')'; ctx.fill();
      ctx.strokeStyle = 'rgba(110,245,175,0.85)'; ctx.lineWidth = Math.max(1.3, s * 0.04); ctx.stroke();
      ctx.restore();
    }
  }

  function drawMist(ctx, s, P, st, now) {
    var markers = (st.mistMarkers || []).filter(function (m) { return m && D.isValidHex(m.col, m.row) && !D.isBlockedHex(m.col, m.row); });
    if (!markers.length) return;
    var puff = getMistPuffSprite(), radPuff = s * 1.28;
    ctx.save();
    for (var i = 0; i < markers.length; i++) {
      var m = markers[i];
      var cells = [{ col: m.col, row: m.row }].concat(D.getAllNeighbors(m.col, m.row) || []);
      for (var j = 0; j < cells.length; j++) {
        var h = hexByKey[D.hexKey(cells[j].col, cells[j].row)]; if (!h) continue;
        var p = w2s(h.x, h.y), sx = p[0], sy = p[1];
        if (puff) ctx.drawImage(puff, sx - radPuff, sy - radPuff, radPuff * 2, radPuff * 2);
      }
      var c = hexCenter(m.col, m.row), cx = c[0], cy = c[1];
      ctx.save();
      ctx.lineWidth = Math.max(1.2, s * 0.036); ctx.strokeStyle = 'rgba(220,242,255,0.36)';
      for (var ring = 0; ring < 2; ring++) {
        var rad = s * (0.48 + ring * 0.24), rot = (now / 2500) * (ring ? -1 : 1) + ring * 1.2;
        ctx.beginPath(); ctx.arc(cx, cy, rad, rot, rot + Math.PI * 1.1); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, rad, rot + Math.PI, rot + Math.PI * 1.45); ctx.stroke();
      }
      ctx.restore();
      var txt = st.isNight ? '雨雾 -2' : '雨雾 -1', fs = Math.max(8, s * 0.23);
      ctx.font = '800 ' + fs + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var tw = ctx.measureText(txt).width, bw = tw + s * 0.28, bh = fs + s * 0.16;
      rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 3);
      ctx.fillStyle = 'rgba(18,46,72,0.92)'; ctx.fill();
      ctx.strokeStyle = 'rgba(155,214,255,0.92)'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.fillStyle = '#e8f7ff'; ctx.fillText(txt, cx, cy + 0.5);
    }
    ctx.restore();
  }

  function drawArcTints(ctx, s, P, st) {
    if (!app.showArcs) return;
    var sel = app.selectedId ? st.units[app.selectedId] : null;
    if (!sel || sel.status !== 'board' || !sel.facing || sel.type === 'destroyer' || sel.side !== st.activeSide) return;
    if (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') return;
    var range = Math.min(sel.maxRange || 0, st.isNight ? 2 : 99);
    if (range <= 0) return;
    var A = { col: sel.col, row: sel.row, facing: sel.facing }, a = hexCenter(sel.col, sel.row), ax = a[0], ay = a[1];
    ctx.save();
    for (var i = 0; i < hexList.length; i++) {
      var h = hexList[i], dist = D.hexDist({ col: sel.col, row: sel.row }, { col: h.col, row: h.row });
      if (dist < 1 || dist > range) continue;
      var p = w2s(h.x, h.y), arc = 'broadside';
      try { arc = D.getFiringArc(A, { col: h.col, row: h.row }); } catch (e) {}
      hexPath(ctx, p[0], p[1], s * 0.90);
      if (arc === 'broadside') {
        ctx.fillStyle = 'rgba(244,208,120,0.065)'; ctx.fill();
        ctx.strokeStyle = 'rgba(227,192,107,0.22)'; ctx.lineWidth = 1; ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255,118,90,0.08)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,130,100,0.36)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    var v = D.FACING_VECTORS[sel.facing] || [0, -1], base = Math.atan2(v[1], v[0]), half = 30.5 * Math.PI / 180, lenW = (range + 0.35) * SQ3;
    ctx.strokeStyle = 'rgba(255,165,115,0.40)'; ctx.lineWidth = 1.25; ctx.setLineDash([s * 0.16, s * 0.11]);
    for (var sgn = -1; sgn <= 1; sgn += 2) {
      var ang = base + sgn * half;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(ang) * lenW * s, ay + Math.sin(ang) * lenW * s); ctx.stroke();
    }
    ctx.restore();
  }

  function drawArrowChevron(ctx, x, y, dx, dy, size, color, alpha) {
    var px = -dy, py = dx;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - dx * size * 0.55 + px * size * 0.62, y - dy * size * 0.55 + py * size * 0.62);
    ctx.lineTo(x + dx * size * 0.50, y + dy * size * 0.50);
    ctx.lineTo(x - dx * size * 0.55 - px * size * 0.62, y - dy * size * 0.55 - py * size * 0.62);
    ctx.globalAlpha = alpha * 0.28; ctx.strokeStyle = color; ctx.lineWidth = Math.max(5.5, size * 0.62); ctx.stroke();
    ctx.globalAlpha = alpha; ctx.lineWidth = Math.max(2.4, size * 0.32); ctx.stroke();
    ctx.restore();
  }
  function drawTorpedoMark(ctx, x, y, r, color, now) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([r * 0.32, r * 0.22]); ctx.lineDashOffset = -now / 50;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = color; ctx.font = '900 ' + Math.max(8.5, r * 0.44) + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('雷击', 0, 1); ctx.restore();
  }

  function drawMovePreview(ctx, s, st, now) {
    var ms = app.moveState;
    if (!ms) return;
    var pulse = 0.72 + 0.28 * Math.sin(now / 280);
    var hovKey = (!app.hoverPetal && !app.facingPickerOpen && app.hoverHex) ? app.hoverHex.key : null;
    if (ms.repositionKeys && ms.repositionKeys.length) {
      for (var ri = 0; ri < ms.repositionKeys.length; ri++) {
        var rk = ms.repositionKeys[ri], rhx = hexByKey[rk]; if (!rhx) continue;
        var rp = w2s(rhx.x, rhx.y), isRHov = hovKey === rk;
        hexPath(ctx, rp[0], rp[1], s * 0.89);
        ctx.fillStyle = isRHov ? 'rgba(95,224,160,0.34)' : 'rgba(95,224,160,0.16)'; ctx.fill();
        ctx.strokeStyle = isRHov ? 'rgba(155,255,205,0.95)' : 'rgba(95,224,160,0.62)';
        ctx.lineWidth = isRHov ? Math.max(1.8, s * 0.05) : Math.max(1.2, s * 0.036); ctx.stroke();
      }
    }
    if (ms.fwdHex) {
      var f = w2s(ms.fwdHex.x, ms.fwdHex.y), fx = f[0], fy = f[1];
      var v = D.FACING_VECTORS[ms.facing] || [0, -1], isHov = hovKey === ms.fwdHex.key, si = ms.stepInfo || {};
      if (ms.canTorp) {
        hexPath(ctx, fx, fy, s * 0.90);
        ctx.fillStyle = isHov ? 'rgba(255,205,70,0.36)' : ('rgba(255,196,60,' + (0.16 + 0.08 * pulse).toFixed(3) + ')'); ctx.fill();
        ctx.strokeStyle = 'rgba(255,220,110,0.96)'; ctx.lineWidth = Math.max(2.0, s * 0.058); ctx.stroke();
        drawArrowChevron(ctx, fx, fy, v[0], v[1], s * 0.34, '#ffd66b', 0.55 + 0.35 * pulse);
        drawTorpedoMark(ctx, fx, fy, s * 0.54, '#ffd66b', now);
      } else if (ms.canStep && !ms.fwdHasFriend) {
        hexPath(ctx, fx, fy, s * 0.90);
        if (si.isRetreat) { ctx.fillStyle = isHov ? 'rgba(95,224,160,0.44)' : ('rgba(95,224,160,' + (0.20 + 0.10 * pulse).toFixed(3) + ')'); ctx.strokeStyle = 'rgba(130,248,196,0.96)'; }
        else if (si.entersEnemy) { ctx.fillStyle = isHov ? 'rgba(255,95,95,0.42)' : ('rgba(255,90,95,' + (0.18 + 0.09 * pulse).toFixed(3) + ')'); ctx.strokeStyle = 'rgba(255,140,140,0.95)'; }
        else { ctx.fillStyle = isHov ? 'rgba(130,235,255,0.38)' : ('rgba(96,216,255,' + (0.18 + 0.09 * pulse).toFixed(3) + ')'); ctx.strokeStyle = isHov ? '#ffe28a' : 'rgba(155,235,255,0.94)'; }
        ctx.fill();
        ctx.lineWidth = isHov ? Math.max(2.4, s * 0.068) : Math.max(1.8, s * 0.052); ctx.stroke();
        var col = si.isRetreat ? '#7dffb5' : (si.entersEnemy ? '#ff9d8f' : (isHov ? '#ffe28a' : '#a8f0ff'));
        drawArrowChevron(ctx, fx, fy, v[0], v[1], s * 0.42, col, 0.75 + 0.25 * pulse);
        if (!isHov) {
          var badge = si.isRetreat ? '撤离 ' + si.cost + '移' : (si.entersEnemy ? '接舷 ' + si.cost + '移' : (si.leavesEnemy ? '离敌 2移' : (si.cost === 1.5 ? '雨雾 1.5移' : '前进 ' + si.cost + '移')));
          var fs = Math.max(8, s * 0.21);
          ctx.save();
          ctx.font = '800 ' + fs + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          var tw = ctx.measureText(badge).width, bh = fs + 5;
          rr(ctx, fx - tw / 2 - 5, fy + s * 0.44, tw + 10, bh, 3);
          ctx.fillStyle = 'rgba(10,20,34,0.90)'; ctx.fill();
          ctx.strokeStyle = si.isRetreat ? 'rgba(130,248,196,0.82)' : (si.entersEnemy ? 'rgba(255,140,140,0.82)' : 'rgba(155,235,255,0.75)');
          ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = si.isRetreat ? '#b9ffe0' : (si.entersEnemy ? '#ffd8d0' : '#e0f7ff');
          ctx.fillText(badge, fx, fy + s * 0.44 + bh / 2 + 0.5);
          ctx.restore();
        }
      } else if (ms.canStep && ms.fwdHasFriend) {
        ctx.save(); hexPath(ctx, fx, fy, s * 0.90);
        ctx.strokeStyle = 'rgba(155,235,255,0.75)'; ctx.lineWidth = Math.max(1.5, s * 0.045);
        ctx.setLineDash([s * 0.16, s * 0.12]); ctx.lineDashOffset = -(now / 90); ctx.stroke(); ctx.restore();
        drawArrowChevron(ctx, fx, fy, v[0], v[1], s * 0.34, '#8fe9ff', 0.45 + 0.25 * pulse);
      }
    }
  }

  function drawCoursePill(ctx, cx, cy, s, text, bg, bd, fg) {
    ctx.save();
    var fs = Math.max(9.5, Math.min(12.5, s * 0.28));
    ctx.font = '800 ' + fs + 'px ' + FONT_SANS;
    var tw = ctx.measureText(text).width, pw = tw + 14, ph = fs + 8;
    var minX = pw / 2 + 8, maxX = Math.max(minX, (app.cssW || 800) - pw / 2 - 8);
    var px = clamp(cx, minX, maxX), py = cy < ph / 2 + 8 ? cy + s * 1.36 : cy;
    rr(ctx, px - pw / 2, py - ph / 2, pw, ph, 3);
    ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = bd; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, px, py + 0.5); ctx.restore();
  }
  function drawHoverCourse(ctx, s, st) {
    var ms = app.moveState;
    if (!ms || app.facingPickerOpen || app.hoverPetal || !app.hoverHex) return;
    var hovKey = app.hoverHex.key;
    if (ms.repositionKeys && ms.repositionKeys.indexOf(hovKey) >= 0) {
      var rhx = hexByKey[hovKey];
      if (rhx) { var rp = w2s(rhx.x, rhx.y); drawCoursePill(ctx, rp[0], rp[1] - s * 0.72, s, '点击重新编组 (0移)', 'rgba(10,36,26,0.94)', '#5fe0a0', '#b9ffe0'); }
      return;
    }
    if (!ms.fwdHex || hovKey !== ms.fwdHex.key) return;
    var tp = w2s(ms.fwdHex.x, ms.fwdHex.y);
    if (ms.canTorp) drawCoursePill(ctx, tp[0], tp[1] - s * 0.72, s, '⚡ 点击发射鱼雷 (1移)', '#2a1c04', '#ffd66b', '#ffe6a6');
    else if (ms.canStep && ms.fwdHasFriend) drawCoursePill(ctx, tp[0], tp[1] - s * 0.72, s, '点击选该舰 · 点「前进」借道', 'rgba(10,24,42,0.94)', '#8fe9ff', '#e0f7ff');
    else if (ms.canStep) {
      var u = st.units[ms.unitId], si = ms.stepInfo || {}, cost = si.cost != null ? si.cost : 1;
      var mpAfter = (si.isRetreat || si.entersEnemy) ? 0 : Math.round(Math.max(0, (u ? u.mp : 0) - cost) * 100) / 100;
      var reinforceExempt = !!(u && u.inReinforceZone && u.enteredReinforceTurn != null && st.turn <= u.enteredReinforceTurn + 1);
      var momRisk = st.phase === 'MAIN_MOVE' && !si.isRetreat && !reinforceExempt && mpAfter > 1;
      var tag, bg = 'rgba(12,20,32,0.95)', bd = '#e3c06b', fg = '#fff2cc';
      if (si.isRetreat) { tag = '⛵ 点击安全撤离 (耗 ' + cost + '移)'; bg = 'rgba(10,36,26,0.95)'; bd = '#5fe0a0'; fg = '#b9ffe0'; }
      else if (si.entersEnemy) { tag = '⚔ 点击接舷 (耗 ' + cost + '移 · 移清零)'; bg = 'rgba(48,14,18,0.95)'; bd = '#ff8a7a'; fg = '#ffd8d0'; }
      else if (si.leavesEnemy) tag = '脱离接舷 · 耗 2移 · 剩 ' + mpAfter + (momRisk ? ' ⚠动量' : '');
      else if (cost === 1.5) tag = '🌫 驶入海雾 · 耗 1.5移 · 剩 ' + mpAfter + (momRisk ? ' ⚠动量' : '');
      else tag = '点击前进 1格 · 耗 1移 · 剩 ' + mpAfter + (momRisk ? ' ⚠动量' : '');
      if (momRisk && !si.isRetreat && !si.entersEnemy) { bg = 'rgba(46,28,8,0.95)'; bd = '#ffc857'; fg = '#ffe2a0'; }
      drawCoursePill(ctx, tp[0], tp[1] - s * 0.72, s, tag, bg, bd, fg);
    }
  }

  /* ---- On-ship interactive facing petals (Scheme B) ---- */
  function getActivePetals(s) {
    var ms = app.moveState;
    if (!ms || !app.engine || !isHumanControl()) return [];
    var st = app.engine.state, u = st.units[ms.unitId];
    if (!u || u.status !== 'board' || u.side !== st.activeSide) return [];
    var pos = getUnitScreenPos(u, st, s), cx = pos.x, cy = pos.y, out = [], touch = isTouchUi();
    var hitR = clamp(s * (touch ? 0.56 : 0.42), touch ? 13.5 : 12.5, touch ? 19 : 17.5);
    var rDist = (app.facingPickerOpen
      ? Math.max(hitR * 1.95, s * 1.45)
      : Math.max(hitR * 1.85, s * 1.38)) * pos.scale;
    if (app.facingPickerOpen) {
      var facings = ms.inPlaceFacings || [], cost = ms.inPlaceCost != null ? ms.inPlaceCost : (u.type === 'destroyer' ? 0 : 1);
      for (var i = 0; i < facings.length; i++) {
        var f = facings[i], v = D.FACING_VECTORS[f] || [0, -1];
        out.push({ kind: 'inPlace', facing: f, cost: cost, x: cx + v[0] * rDist, y: cy + v[1] * rDist, r: hitR, vx: v[0], vy: v[1], label: cost === 0 ? '免费' : cost + '移' });
      }
    } else if (u.pendingFreeTurn) {
      var deltas = [-1, 1];
      for (var j = 0; j < deltas.length; j++) {
        var d = deltas[j], f2 = ((u.facing - 1 + d + 6) % 6) + 1, v2 = D.FACING_VECTORS[f2] || [0, -1];
        out.push({ kind: 'free', delta: d, facing: f2, cost: 0, x: cx + v2[0] * rDist, y: cy + v2[1] * rDist, r: hitR, vx: v2[0], vy: v2[1], label: d < 0 ? '左舵' : '右舵' });
      }
    }
    return out;
  }
  function hitTestFacingPetal(sx, sy) {
    var petals = getActivePetals(app.fit || 30), best = null, bestD = Infinity;
    for (var i = 0; i < petals.length; i++) {
      var pt = petals[i], d = Math.hypot(sx - pt.x, sy - pt.y);
      if (d <= pt.r * 1.15 && d < bestD) { bestD = d; best = pt; }
    }
    return best;
  }
  function drawFacingPetals(ctx, s, st, now) {
    var petals = getActivePetals(s);
    if (!petals.length) return;
    var pulse = 0.72 + 0.28 * Math.sin(now / 260), hp = app.hoverPetal;
    for (var i = 0; i < petals.length; i++) {
      var pt = petals[i], isHov = !!(hp && hp.kind === pt.kind && hp.facing === pt.facing);
      var isFree = pt.kind === 'free' || pt.cost === 0, rad = pt.r * (isHov ? 1.12 : 1.0);
      ctx.save();
      // Zero-blur crisp outer halo ring
      ctx.beginPath(); ctx.arc(pt.x, pt.y, rad + (isHov ? 3.5 : 2), 0, TAU);
      ctx.fillStyle = isFree ? 'rgba(72,226,152,0.22)' : 'rgba(244,211,126,0.22)'; ctx.fill();
      ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, TAU);
      ctx.fillStyle = isHov ? (isFree ? 'rgba(28,128,84,0.97)' : 'rgba(136,100,34,0.97)') : (isFree ? 'rgba(14,68,45,0.93)' : 'rgba(34,26,14,0.92)');
      ctx.fill();
      ctx.lineWidth = isHov ? 2.2 : 1.6;
      ctx.strokeStyle = isFree ? ('rgba(130,255,200,' + (isHov ? 1 : (0.7 + 0.25 * pulse)).toFixed(3) + ')') : ('rgba(246,216,138,' + (isHov ? 1 : (0.7 + 0.25 * pulse)).toFixed(3) + ')');
      ctx.stroke();
      var ang = Math.atan2(pt.vy, pt.vx);
      ctx.save(); ctx.translate(pt.x, pt.y - rad * 0.27); ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(rad * 0.34, 0); ctx.lineTo(rad * 0.04, rad * 0.21); ctx.lineTo(rad * 0.04, rad * 0.08);
      ctx.lineTo(-rad * 0.28, rad * 0.08); ctx.lineTo(-rad * 0.28, -rad * 0.08);
      ctx.lineTo(rad * 0.04, -rad * 0.08); ctx.lineTo(rad * 0.04, -rad * 0.21);
      ctx.closePath();
      ctx.fillStyle = isFree ? '#c0ffe4' : '#ffe8ab'; ctx.fill(); ctx.restore();
      var fs = Math.max(7.5, Math.min(9.5, rad * 0.54));
      ctx.font = '800 ' + fs + 'px ' + FONT_SANS;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = isFree ? '#e4fff3' : '#fff4d2';
      ctx.fillText(pt.label, pt.x, pt.y + rad * 0.42);
      ctx.restore();
    }
  }

  function drawReticle(ctx, x, y, r, color, strong, now) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = color; ctx.lineWidth = strong ? 2.4 : 1.6;
    ctx.setLineDash([r * 0.48, r * 0.30]); ctx.lineDashOffset = -(now / 420);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    var b = r * 0.90, l = r * 0.34;
    ctx.lineWidth = strong ? 2.8 : 2.0;
    var sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (var i = 0; i < 4; i++) {
      var ux = sgn[i][0], uy = sgn[i][1];
      ctx.beginPath(); ctx.moveTo(ux * b, uy * (b - l)); ctx.lineTo(ux * b, uy * b); ctx.lineTo(ux * (b - l), uy * b); ctx.stroke();
    }
    ctx.restore();
  }
  function drawFireArc(ctx, ax, ay, tx, ty, s, primary, now) {
    var dx = tx - ax, dy = ty - ay, len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len, cx = (ax + tx) / 2 + nx * len * 0.07, cy = (ay + ty) / 2 + ny * len * 0.07;
    ctx.save();
    ctx.setLineDash([s * 0.30, s * 0.18]); ctx.lineDashOffset = -(now / 40);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, tx, ty);
    ctx.strokeStyle = 'rgba(255,150,80,0.28)'; ctx.lineWidth = primary ? 6.5 : 4.5; ctx.stroke();
    ctx.strokeStyle = primary ? 'rgba(255,196,96,0.96)' : 'rgba(255,140,86,0.90)'; ctx.lineWidth = primary ? 2.8 : 2.0; ctx.stroke();
    ctx.setLineDash([]);
    var ang = Math.atan2(ty - cy, tx - cx);
    ctx.translate(tx, ty); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(s * 0.16, 0); ctx.lineTo(-s * 0.08, s * 0.11); ctx.lineTo(-s * 0.08, -s * 0.11); ctx.closePath();
    ctx.fillStyle = 'rgba(255,105,85,0.98)'; ctx.fill(); ctx.restore();
  }
  function drawFireOverlays(ctx, s, st, now) {
    var fs = app.fireState;
    if (!fs || !fs.mode) return;
    var i, id, u, pos;
    for (i = 0; i < fs.eligible.length; i++) {
      id = fs.eligible[i]; if (fs.attackers.indexOf(id) >= 0) continue;
      u = st.units[id]; if (!u || u.status !== 'board') continue;
      pos = getUnitScreenPos(u, st, s);
      var boxR = s * pos.scale * 0.74;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,232,162,0.88)'; ctx.lineWidth = Math.max(1.5, s * 0.048);
      ctx.setLineDash([s * 0.15, s * 0.11]); ctx.lineDashOffset = -(now / 150);
      rr(ctx, pos.x - boxR, pos.y - boxR, boxR * 2, boxR * 2, s * 0.14); ctx.stroke();
      ctx.restore();
    }
    if (fs.attackers.length && fs.targets && fs.targets.length) {
      var drawn = {};
      for (i = 0; i < fs.targets.length; i++) {
        var t = fs.targets[i]; if (drawn[t.key]) continue; drawn[t.key] = true;
        var hx = hexByKey[t.key]; if (!hx) continue;
        var q = w2s(hx.x, hx.y), isSel = !!(fs.targetId && t.ids.indexOf(fs.targetId) >= 0);
        hexPath(ctx, q[0], q[1], s * 0.90);
        ctx.fillStyle = isSel ? 'rgba(255,75,70,0.30)' : 'rgba(255,75,70,0.16)'; ctx.fill();
        ctx.strokeStyle = isSel ? 'rgba(255,135,120,0.98)' : 'rgba(255,115,105,0.72)'; ctx.lineWidth = Math.max(1.4, s * 0.04); ctx.stroke();
        var repTarget = st.units[isSel ? fs.targetId : t.ids[0]];
        var rp = repTarget ? getUnitScreenPos(repTarget, st, s) : { x: q[0], y: q[1], scale: 1 };
        drawReticle(ctx, rp.x, rp.y, s * rp.scale * 0.72, isSel ? '#ff6458' : 'rgba(255,125,112,0.92)', isSel, now);
      }
    }
  }
  function drawFireArcs(ctx, s, st, now) {
    var fs = app.fireState;
    if (!fs || !fs.mode || !fs.attackers.length || !fs.targetId || !fs.preview || !fs.preview.ok) return;
    var tu = st.units[fs.targetId]; if (!tu || tu.status !== 'board') return;
    var tp = getUnitScreenPos(tu, st, s);
    for (var i = 0; i < fs.attackers.length; i++) {
      var au = st.units[fs.attackers[i]]; if (!au || au.status !== 'board') continue;
      var ap = getUnitScreenPos(au, st, s);
      drawFireArc(ctx, ap.x, ap.y, tp.x, tp.y, s, i === 0, now);
    }
  }

  function buildRenderCache(st) {
    var byHex = {}, splitHex = {}, statsById = {}, setupLegalKeys = [];
    var eng = app.engine;
    for (var id in st.units) {
      if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
      var u = st.units[id];
      if (u.status === 'board' && u.col != null && u.row != null) {
        var key = D.hexKey(u.col, u.row);
        if (!byHex[key]) byHex[key] = [];
        byHex[key].push(u);
        statsById[id] = tryCall(function () { return eng.getUnitStats(u); });
      }
    }
    for (var hk in byHex) {
      if (!Object.prototype.hasOwnProperty.call(byHex, hk)) continue;
      byHex[hk].sort(byId);
      var hasDE = false, hasGB = false;
      for (var i = 0; i < byHex[hk].length; i++) {
        if (byHex[hk][i].side === 'DE') hasDE = true;
        else if (byHex[hk][i].side === 'GB') hasGB = true;
      }
      if (hasDE && hasGB) splitHex[hk] = true;
    }
    if (st.phase === 'SETUP' && isHumanControl()) {
      var next = getSetupNext(st);
      if (next) {
        for (var k = 0; k < hexList.length; k++) {
          var hx = hexList[k];
          var chk = tryCall((function (cc, rr2) { return function () { return eng.canPlaceCustomUnit(next, cc, rr2); }; })(hx.col, hx.row));
          if (isOk(chk)) setupLegalKeys.push(hx.key);
        }
      }
    }
    app.renderCache = { byHex: byHex, splitHex: splitHex, statsById: statsById, setupLegalKeys: setupLegalKeys };
  }

  function getUnitScreenPos(u, st, s) {
    if (!u || u.status !== 'board' || u.col == null || u.row == null) return { x: 0, y: 0, scale: 1, split: false };
    var c = hexCenter(u.col, u.row);
    var isSplit = app.renderCache ? !!app.renderCache.splitHex[D.hexKey(u.col, u.row)] : (function () {
      var here = boardUnitsAt(st, u.col, u.row), d = false, g = false;
      for (var i = 0; i < here.length; i++) { if (here[i].side === 'DE') d = true; else if (here[i].side === 'GB') g = true; }
      return d && g;
    })();
    if (isSplit) {
      var sign = u.side === 'DE' ? 1 : -1;
      return { x: c[0] + sign * s * 0.34, y: c[1] - sign * s * 0.14, scale: 0.78, split: true };
    }
    return { x: c[0], y: c[1], scale: 1, split: false };
  }
  function unitsByHex(st) {
    var map = {};
    for (var id in st.units) {
      if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
      var u = st.units[id];
      if (u.status !== 'board' || u.col == null || u.row == null) continue;
      var key = D.hexKey(u.col, u.row);
      if (!map[key]) map[key] = [];
      map[key].push(u);
    }
    return map;
  }
  function boardUnitsAt(st, col, row) {
    var out = [];
    for (var id in st.units) {
      if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
      var u = st.units[id];
      if (u.status === 'board' && u.col === col && u.row === row) out.push(u);
    }
    return out;
  }
  function shortName(u) {
    if (!u) return '';
    if (u.type === 'capital' && u.ship) return u.ship.length > 3 ? u.ship.slice(0, 3) : u.ship;
    var n = u.name || '';
    if (n.indexOf('轻巡') >= 0) return '轻巡';
    if (n.indexOf('重巡') >= 0) return '重巡';
    if (n.indexOf('巡洋') >= 0) return '巡洋';
    if (n.indexOf('雷击') >= 0) return '雷击';
    if (n.indexOf('驱逐') >= 0) return '驱逐';
    if (n.indexOf('战列') >= 0) return '战列';
    return n.slice(0, 2) || '??';
  }
  function unitLabel(u) { return u ? (u.name + (u.ship ? '·' + u.ship : '')) : '未知舰船'; }

  /* ---- FLAGSHIP NAVAL TACTICAL SHIP MODEL RENDERER (Rotated Hull + Clear Strength Bar + Badges) ---- */
  function drawToken(ctx, u, cx, cy, R, opts) {
    opts = opts || {};
    var DE = u.side === 'DE', sprite = getReadySprite(unitAssetKey(u));
    var v = D.FACING_VECTORS[u.facing] || [0, -1], ang = Math.atan2(v[1], v[0]);
    var curSt = app.engine && app.engine.state;
    var isMovePh = curSt && (curSt.phase === 'MAIN_MOVE' || curSt.phase === 'REACT_MOVE');
    var isFirePh = curSt && (curSt.phase === 'MAIN_FIRE' || curSt.phase === 'REACT_FIRE');
    var canStillFreeAct = !!(u.pendingFreeTurn || (u.type === 'destroyer' && !u.usedInPlaceTurn));
    var spent = !!(curSt && u.side === curSt.activeSide && ((isFirePh && u.firedThisPhase) || (isMovePh && u.mp === 0 && !canStillFreeAct)));
    var alreadyShotAt = !!(curSt && isFirePh && u.side !== curSt.activeSide && u.targetedThisPhase);

    ctx.save();
    if (opts.back) {
      ctx.beginPath(); ctx.arc(cx, cy + 1.5, R * 0.67, 0, TAU);
      ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.66, 0, TAU);
      ctx.fillStyle = DE ? 'rgba(22,30,42,0.90)' : 'rgba(104,20,24,0.90)'; ctx.fill();
      ctx.strokeStyle = DE ? 'rgba(227,192,107,0.72)' : 'rgba(247,225,205,0.72)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore(); return;
    }

    // 1. Tactical Naval Medallion Base (zero shadowBlur: crisp offset drop circle + high-contrast rim)
    var plateR = R * 0.72;
    ctx.beginPath(); ctx.arc(cx, cy + Math.max(1.5, R * 0.06), plateR + 1, 0, TAU);
    ctx.fillStyle = 'rgba(2,7,14,0.46)'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, plateR, 0, TAU);
    ctx.fillStyle = DE ? 'rgba(21,30,42,0.86)' : 'rgba(104,21,25,0.85)'; ctx.fill();
    ctx.lineWidth = Math.max(1.8, R * 0.068);
    ctx.strokeStyle = DE ? 'rgba(232,198,112,0.94)' : 'rgba(248,224,202,0.94)';
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, plateR - Math.max(2.4, R * 0.09), 0, TAU);
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = DE ? 'rgba(255,232,170,0.28)' : 'rgba(255,216,216,0.30)';
    ctx.stroke();

    // 2. Sea-foam V-Wake & Rotated Top-Down WWI Warship Illustration (zero shadowBlur!)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    var wakeL = R * 0.86;
    ctx.strokeStyle = 'rgba(218,242,255,0.28)'; ctx.lineWidth = Math.max(1.3, R * 0.048);
    ctx.beginPath();
    ctx.moveTo(-R * 0.20, -R * 0.075); ctx.lineTo(-wakeL, -R * 0.25);
    ctx.moveTo(-R * 0.20, R * 0.075); ctx.lineTo(-wakeL, R * 0.25);
    ctx.stroke();
    if (sprite) {
      var targetW = u.type === 'capital' ? R * 1.72 : (u.type === 'cruiser' ? R * 1.58 : R * 1.48);
      var targetH = targetW * (sprite.naturalHeight / Math.max(1, sprite.naturalWidth));
      if (spent) ctx.globalAlpha = 0.68;
      ctx.drawImage(sprite, -targetW / 2, -targetH / 2, targetW, targetH);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 3. Sharp Directional Bow Pointer Chevron right outside rim
    var chevDist = plateR + R * 0.13, bpx = -v[1], bpy = v[0];
    ctx.beginPath();
    ctx.moveTo(cx + v[0] * (chevDist + R * 0.18), cy + v[1] * (chevDist + R * 0.18));
    ctx.lineTo(cx + v[0] * (chevDist - R * 0.05) + bpx * R * 0.16, cy + v[1] * (chevDist - R * 0.05) + bpy * R * 0.16);
    ctx.lineTo(cx + v[0] * (chevDist + R * 0.02), cy + v[1] * (chevDist + R * 0.02));
    ctx.lineTo(cx + v[0] * (chevDist - R * 0.05) - bpx * R * 0.16, cy + v[1] * (chevDist - R * 0.05) - bpy * R * 0.16);
    ctx.closePath();
    ctx.fillStyle = DE ? '#f6d67e' : '#ffece0'; ctx.fill();
    ctx.strokeStyle = DE ? '#1f1504' : '#4a0d0d'; ctx.lineWidth = Math.max(1.0, R * 0.036); ctx.stroke();

    // 4. HIGH-VISIBILITY SEGMENTED REMAINING STRENGTH BAR (TOP RIM — BOTH DE & GB!)
    var maxStr = Math.max(1, u.maxStr || 1), str = clamp(u.str || 0, 0, maxStr);
    var blkW = Math.max(3.0, Math.min(8.2, R * 0.19));
    var blkH = Math.max(3.2, Math.min(7.2, R * 0.17));
    var blkGap = Math.max(1.2, blkW * 0.28);
    var padX = Math.max(2.2, R * 0.09), padY = Math.max(1.8, R * 0.06);
    var barW = maxStr * blkW + (maxStr - 1) * blkGap + padX * 2;
    var barH = blkH + padY * 2;
    var barX = cx - barW / 2;
    var barY = cy - plateR - barH * 0.56;
    rr(ctx, barX, barY, barW, barH, Math.max(2.5, barH * 0.32));
    ctx.fillStyle = DE ? 'rgba(11,17,26,0.95)' : 'rgba(54,10,13,0.95)'; ctx.fill();
    ctx.strokeStyle = DE ? 'rgba(232,198,112,0.88)' : 'rgba(248,224,202,0.88)';
    ctx.lineWidth = 1.1; ctx.stroke();
    var isCrit = (maxStr >= 2 && str === 1);
    for (var i = 0; i < maxStr; i++) {
      var bx0 = barX + padX + i * (blkW + blkGap);
      var by0 = barY + padY;
      if (i < str) {
        ctx.fillStyle = isCrit ? '#ff6f56' : (DE ? '#ffd862' : '#fff4e0');
        ctx.fillRect(bx0, by0, blkW, blkH);
        ctx.strokeStyle = isCrit ? '#ffd4c8' : (DE ? '#fff4cc' : '#ff9f94');
        ctx.lineWidth = 0.65;
        ctx.strokeRect(bx0, by0, blkW, blkH);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.fillRect(bx0, by0, blkW, blkH);
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = 0.75;
        ctx.strokeRect(bx0 + 0.3, by0 + 0.3, blkW - 0.6, blkH - 0.6);
      }
    }

    // 5. Stamped Tactical Status Badges (top-left: Suppressed / Disrupted / Reinforce)
    var badges = [];
    if (u.suppressed) badges.push({ t: '压', bg: '#ebb03c', fg: '#1e1000' });
    if (u.disrupted) badges.push({ t: '乱', bg: '#4bb8ee', fg: '#031d2b' });
    if (u.inReinforceZone) badges.push({ t: '援', bg: '#32b879', fg: '#041f12' });
    var bs = Math.max(11.5, R * 0.32);
    for (var b = 0; b < badges.length; b++) {
      var bx = cx - plateR - R * 0.10 + b * (bs + 2), by = cy - plateR * 0.56;
      rr(ctx, bx, by, bs, bs, 3); ctx.fillStyle = badges[b].bg; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.72)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = badges[b].fg; ctx.font = '900 ' + (bs * 0.72) + 'px ' + FONT_SANS;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(badges[b].t, bx + bs / 2, by + bs / 2 + 0.5);
    }

    // 6. Crisp Tactical Nameplate & Combat Factor Plaque (uses cached stats — zero per-frame allocation!)
    var stObj = (app.renderCache && app.renderCache.statsById[u.id]) || tryCall(function () { return app.engine.getUnitStats(u); });
    var statTxt = (stObj && stObj.effAtk != null) ? (stObj.effAtk + '-' + stObj.effDef + '-' + stObj.effMainMove) : '';
    var pillTxt = shortName(u) + (statTxt ? (' ' + statTxt) : '');
    var nfs = Math.max(8, Math.min(11.5, R * 0.27));
    ctx.font = '800 ' + nfs + 'px ' + FONT_SANS;
    var tw = ctx.measureText(pillTxt).width, pw = Math.min(R * 1.82, tw + 10), ph = nfs + 5;
    var pillY = cy + plateR - ph * 0.42;
    rr(ctx, cx - pw / 2, pillY - ph / 2, pw, ph, 3.5);
    ctx.fillStyle = DE ? 'rgba(13,19,28,0.95)' : 'rgba(72,14,17,0.95)'; ctx.fill();
    ctx.strokeStyle = DE ? 'rgba(232,198,112,0.84)' : 'rgba(248,224,202,0.84)'; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = DE ? '#fce29d' : '#fff6ea';
    ctx.fillText(pillTxt, cx, pillY + 0.5, pw - 6);

    // 7. Spent (✓) or Already-Targeted (✕) Corner Stamp
    if (spent || alreadyShotAt) {
      var cr = Math.max(5.5, R * 0.17), ccx = cx + plateR * 0.80, ccy = cy - plateR * 0.58;
      ctx.beginPath(); ctx.arc(ccx, ccy, cr, 0, TAU);
      ctx.fillStyle = alreadyShotAt ? '#8c1d1c' : '#141d29'; ctx.fill();
      ctx.strokeStyle = alreadyShotAt ? '#ffaba0' : 'rgba(220,234,250,0.72)'; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.fillStyle = alreadyShotAt ? '#ffe2dc' : '#dce8f6';
      ctx.font = '900 ' + (cr * 1.25) + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(alreadyShotAt ? '✕' : '✓', ccx, ccy + 0.5);
    }

    ctx.restore();
  }

  function drawTokens(ctx, s, st, now) {
    var map = (app.renderCache && app.renderCache.byHex) ? app.renderCache.byHex : unitsByHex(st), fs = app.fireState;
    function drawStackAt(order, cx, cy, R) {
      var frontId = null;
      if (fs && app.selectedTargetId && order.some(function (u) { return u.id === app.selectedTargetId; })) frontId = app.selectedTargetId;
      else if (app.selectedId && order.some(function (u) { return u.id === app.selectedId; })) frontId = app.selectedId;
      if (frontId) {
        order = order.slice();
        for (var i = 0; i < order.length; i++) { if (order[i].id === frontId) { order.unshift(order.splice(i, 1)[0]); break; } }
      }
      var maxBacks = Math.min(order.length - 1, 3);
      for (var b = maxBacks; b >= 1; b--) {
        var off = b * R * 0.11;
        drawToken(ctx, order[b], cx + off, cy + off * 1.12, R, { back: true, now: now });
      }
      drawToken(ctx, order[0], cx, cy, R, { now: now });
      if (order.length > 1) {
        var txt = '×' + order.length, f = Math.max(8, R * 0.23);
        ctx.save(); ctx.font = '900 ' + f + 'px ' + FONT_MONO;
        var tw = ctx.measureText(txt).width, bw = tw + R * 0.20, bh = f + R * 0.12;
        var bx = cx + R * 0.78 - bw * 0.55, by = cy - R * 0.86;
        rr(ctx, bx, by, bw, bh, 3); ctx.fillStyle = 'rgba(12,20,32,0.96)'; ctx.fill();
        ctx.strokeStyle = '#f2d484'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#ffe8a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(txt, bx + bw / 2, by + bh / 2 + 0.5); ctx.restore();
      }
    }
    for (var key in map) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
      var hx = hexByKey[key]; if (!hx) continue;
      var p = w2s(hx.x, hx.y), cx = p[0], cy = p[1], all = map[key];
      if (app.renderCache && app.renderCache.splitHex[key]) {
        var deList = [], gbList = [];
        for (var uIdx = 0; uIdx < all.length; uIdx++) { if (all[uIdx].side === 'DE') deList.push(all[uIdx]); else gbList.push(all[uIdx]); }
        var splitR = s * 0.78, deFront = st.activeSide === 'DE';
        if (deFront) { drawStackAt(gbList, cx - s * 0.34, cy + s * 0.14, splitR); drawStackAt(deList, cx + s * 0.34, cy - s * 0.14, splitR); }
        else { drawStackAt(deList, cx + s * 0.34, cy - s * 0.14, splitR); drawStackAt(gbList, cx - s * 0.34, cy + s * 0.14, splitR); }
        var mf = Math.max(8, s * 0.21);
        ctx.save(); ctx.font = '800 ' + mf + 'px ' + FONT_SANS;
        var mtxt = '⚔接舷', mtw = ctx.measureText(mtxt).width, mbw = mtw + 10, mbh = mf + 5;
        rr(ctx, cx - mbw / 2, cy - s * 0.90, mbw, mbh, 3);
        ctx.fillStyle = 'rgba(78,16,18,0.95)'; ctx.fill(); ctx.strokeStyle = '#ff9880'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#ffe5d8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(mtxt, cx, cy - s * 0.90 + mbh / 2 + 0.5); ctx.restore();
      } else drawStackAt(all, cx, cy, s);
    }
  }

  function drawSelectionRings(ctx, s, st, now) {
    var pulse = 0.6 + 0.4 * Math.sin(now / 240);
    function highlightUnit(u, color, width) {
      if (!u || u.status !== 'board') return;
      var pos = getUnitScreenPos(u, st, s), R = s * pos.scale, rad = R * 0.84;
      ctx.save();
      // Zero-blur double-stroke halo (razor crisp & 10x faster than shadowBlur!)
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.24 + 0.14 * pulse; ctx.lineWidth = width + 5.5;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, rad, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = width + 0.5;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, rad, 0, TAU); ctx.stroke();
      var tick = R * 0.12;
      ctx.beginPath();
      for (var t = 0; t < 4; t++) {
        var a = t * Math.PI / 2;
        ctx.moveTo(pos.x + Math.cos(a) * (rad - tick * 0.25), pos.y + Math.sin(a) * (rad - tick * 0.25));
        ctx.lineTo(pos.x + Math.cos(a) * (rad + tick * 0.9), pos.y + Math.sin(a) * (rad + tick * 0.9));
      }
      ctx.stroke();
      ctx.restore();
    }
    for (var i = 0; i < app.selectedAttackers.length; i++) {
      highlightUnit(st.units[app.selectedAttackers[i]], '#ffe08a', 2.8);
    }
    if (app.selectedTargetId && app.fireState && app.fireState.preview && app.fireState.preview.ok) {
      highlightUnit(st.units[app.selectedTargetId], 'rgba(255,90,80,' + (0.72 + 0.28 * pulse).toFixed(2) + ')', 3.2);
    }
    var sel = app.selectedId ? st.units[app.selectedId] : null;
    if (sel && sel.status === 'board' && app.selectedAttackers.indexOf(sel.id) < 0 && sel.id !== app.selectedTargetId) {
      var inFire = !!(app.fireState && app.fireState.mode);
      if (!inFire || sel.side === st.activeSide) highlightUnit(sel, '#ffe28c', 2.8);
    }
  }

  function drawHover(ctx, s) {
    if (!app.hoverHex || app.drag.moved || app.drag.down || !isHumanControl()) return;
    var h = hexByKey[app.hoverHex.key]; if (!h) return;
    var p = w2s(h.x, h.y);
    ctx.save(); hexPath(ctx, p[0], p[1], s * 0.96);
    ctx.strokeStyle = 'rgba(255,244,200,0.48)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
  }

  /* ---- effects & callouts ---- */
  function drawPolylinePoint(x0, y0, cx, cy, x1, y1, t) {
    var mt = 1 - t;
    return [mt * mt * x0 + 2 * mt * t * cx + t * t * x1, mt * mt * y0 + 2 * mt * t * cy + t * t * y1];
  }
  function drawSplashAt(ctx, s, x, y, p, big) {
    var ease = 1 - Math.pow(1 - clamp(p, 0, 1), 2);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, s * (0.14 + 0.56 * ease), 0, TAU);
    ctx.strokeStyle = 'rgba(225,242,255,' + (0.85 * (1 - ease)).toFixed(3) + ')';
    ctx.lineWidth = Math.max(1.5, s * 0.06 * (1 - 0.5 * ease)); ctx.stroke();
    if (big) {
      var rg = ctx.createRadialGradient(x, y, 0, x, y, s * (0.32 + 0.36 * ease));
      rg.addColorStop(0, 'rgba(255,242,195,' + (0.95 * (1 - ease)).toFixed(3) + ')');
      rg.addColorStop(0.4, 'rgba(255,148,58,' + (0.86 * (1 - ease)).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(200,45,20,0)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, s * (0.32 + 0.36 * ease), 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(225,242,255,' + (0.72 * (1 - ease)).toFixed(3) + ')';
      for (var j = 0; j < 5; j++) {
        var ang = -Math.PI / 2 + (j - 2) * 0.34, dist = s * 0.55 * ease;
        ctx.beginPath(); ctx.arc(x + Math.cos(ang) * dist, y + Math.sin(ang) * dist + s * 0.25 * ease * ease, s * 0.055 * (1 - ease * 0.6), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawEffects(ctx, s, now) {
    for (var i = app.effects.length - 1; i >= 0; i--) {
      var e = app.effects[i], t = (now - e.t0) / e.dur;
      if (t < 0) continue;
      if (e.type === 'wake') {
        if (t > 1) { app.effects.splice(i, 1); continue; }
        var wp = w2s(e.x, e.y), ease = 1 - Math.pow(1 - t, 2);
        ctx.save(); ctx.beginPath(); ctx.arc(wp[0], wp[1], s * (0.28 + 0.56 * ease), 0, TAU);
        ctx.strokeStyle = 'rgba(205,235,255,' + (0.48 * (1 - ease)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1.2, s * 0.05 * (1 - 0.6 * ease)); ctx.stroke(); ctx.restore();
        continue;
      }
      if (t > 1.4) { app.effects.splice(i, 1); continue; }
      var a = w2s(e.x0, e.y0), b = w2s(e.x1, e.y1), ax = a[0], ay = a[1], bx = b[0], by = b[1];
      if (e.type === 'shell') {
        var dist = Math.hypot(bx - ax, by - ay), lift = s * 0.55 + dist * 0.16;
        var mx = (ax + bx) / 2, my = (ay + by) / 2 - lift, tp = clamp(t, 0, 1);
        ctx.save();
        if (t < 0.24) {
          var mf = 1 - t / 0.24, mg = ctx.createRadialGradient(ax, ay, 0, ax, ay, s * 0.42);
          mg.addColorStop(0, 'rgba(255,245,200,' + (0.95 * mf).toFixed(3) + ')'); mg.addColorStop(0.5, 'rgba(255,180,80,' + (0.7 * mf).toFixed(3) + ')'); mg.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(ax, ay, s * 0.42, 0, TAU); ctx.fill();
        }
        if (tp < 1) {
          var h1 = drawPolylinePoint(ax, ay, mx, my, bx, by, tp), h0 = drawPolylinePoint(ax, ay, mx, my, bx, by, Math.max(0, tp - 0.16));
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(h0[0], h0[1]); ctx.lineTo(h1[0], h1[1]);
          ctx.strokeStyle = 'rgba(255,170,90,0.32)'; ctx.lineWidth = Math.max(5.0, s * 0.16); ctx.stroke();
          ctx.strokeStyle = e.color || '#ffd66b'; ctx.lineWidth = Math.max(2.2, s * 0.075); ctx.stroke();
          ctx.beginPath(); ctx.arc(h1[0], h1[1], Math.max(2, s * 0.06), 0, TAU); ctx.fillStyle = '#fff3c4'; ctx.fill();
        } else drawSplashAt(ctx, s, bx, by, (t - 1) / 0.4, !!e.big);
        ctx.restore();
      } else if (e.type === 'torpedo') {
        var dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
        var nx = -dy / len, ny = dx / len, cxm = (ax + bx) / 2 + nx * len * 0.10, cym = (ay + by) / 2 + ny * len * 0.10;
        ctx.save();
        if (t < 0.85) {
          var u = t / 0.85, u0 = Math.max(0, u - 0.24), pts = [];
          for (var k = 0; k <= 8; k++) pts.push(drawPolylinePoint(ax, ay, cxm, cym, bx, by, u0 + (u - u0) * k / 8));
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          for (var j = 1; j < pts.length; j++) {
            ctx.strokeStyle = 'rgba(225,245,255,' + ((j / pts.length) * 0.88).toFixed(3) + ')';
            ctx.lineWidth = Math.max(1.6, s * 0.075 * (j / pts.length));
            ctx.beginPath(); ctx.moveTo(pts[j - 1][0], pts[j - 1][1]); ctx.lineTo(pts[j][0], pts[j][1]); ctx.stroke();
          }
          var head = pts[pts.length - 1];
          ctx.fillStyle = 'rgba(160,230,255,0.34)'; ctx.beginPath(); ctx.arc(head[0], head[1], Math.max(4.5, s * 0.14), 0, TAU); ctx.fill();
          ctx.fillStyle = '#f2fbff'; ctx.beginPath(); ctx.arc(head[0], head[1], Math.max(2.2, s * 0.07), 0, TAU); ctx.fill();
        } else {
          drawSplashAt(ctx, s, bx, by, clamp((t - 0.85) / 0.35, 0, 1), !!e.big);
        }
        ctx.restore();
      }
    }
  }
  function addCallout(col, row, text, color, delay) {
    var hx = hexByKey[D.hexKey(col, row)]; if (!hx) return;
    var now = performance.now(), key = D.hexKey(col, row), active = 0;
    for (var i = 0; i < app.callouts.length; i++) { var c = app.callouts[i]; if (c.key === key && now - c.t0 < c.dur) active++; }
    app.callouts.push({ key: key, x: hx.x, y: hx.y, text: text, color: color || '#ffe6a6', t0: now + (delay || 0), dur: 1750, off: Math.min(active, 4) });
  }
  function drawCallouts(ctx, s, now) {
    for (var i = app.callouts.length - 1; i >= 0; i--) {
      var c = app.callouts[i], t = (now - c.t0) / c.dur;
      if (t < 0) continue;
      if (t > 1) { app.callouts.splice(i, 1); continue; }
      var p = w2s(c.x, c.y), ease = 1 - Math.pow(1 - t, 2.2);
      var y = p[1] - s * (0.24 + 1.05 * ease) - c.off * s * 0.36;
      var alpha = t < 0.10 ? t / 0.10 : (t > 0.68 ? Math.max(0, (1 - t) / 0.32) : 1);
      var fs = Math.max(11.5, s * 0.34);
      ctx.save(); ctx.globalAlpha = alpha;
      ctx.font = '900 ' + fs + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3.5, fs * 0.28); ctx.strokeStyle = 'rgba(4,10,20,0.90)';
      ctx.strokeText(c.text, p[0], y); ctx.fillStyle = c.color; ctx.fillText(c.text, p[0], y); ctx.restore();
    }
  }
  function addShellEffect(x0, y0, x1, y1, delay, big) {
    app.effects.push({ type: 'shell', x0: x0, y0: y0, x1: x1, y1: y1, t0: performance.now() + (delay || 0), dur: 700, big: !!big, color: '#ffd66b' });
  }
  function addWakeEffect(col, row) {
    var hx = hexByKey[D.hexKey(col, row)]; if (!hx) return;
    app.effects.push({ type: 'wake', x: hx.x, y: hx.y, t0: performance.now(), dur: 520 });
  }

  /* ------------------------------------------------------------------ *
   * 6. DOM cache, persistence & state helpers
   * ------------------------------------------------------------------ */
  var els = {};
  var PHASE_SHORT = Object.assign({ PREP_CHOOSE_ZONE: '选区', PREP: '准备', END: '增援' }, D.PHASE_LABELS || {});
  var COMPACT_PHASE = {
    SETUP: '自定义部署', PREP_CHOOSE_ZONE: '划定区域', MAIN_MOVE: '主动移动',
    REACT_MOVE: '反应移动', REACT_FIRE: '反应炮击', MAIN_FIRE: '主炮击',
    CLEANUP: '清理', END_REINFORCE: '增援', GAME_OVER: '战斗结束'
  };

  function cacheEls() {
    [
      'titleScreen', 'btnTitleResume', 'titleResumeSub', 'btnTitleQuick', 'btnTitleSetup', 'btnTitleRulebook', 'btnTitleAid', 'btnTitleSound', 'titleSoundIco', 'titleSoundTxt',
      'gameShell', 'btnMenu', 'turnBadge', 'phaseBadge', 'envPlaque', 'dayNightBadge', 'windArrow', 'windDirText',
      'scoreDe', 'scoreGb', 'scoreDiff', 'vpBarDe', 'vpBarGb', 'btnRulebook', 'btnAid', 'btnLedger', 'ledgerCountBadge', 'btnSound', 'soundBtnIco',
      'mapStage', 'mapCanvas', 'mapPrompt', 'mapPromptText',
      'btnZoomIn', 'btnZoomOut', 'btnResetView', 'btnToggleCoords', 'btnToggleArcs',
      'nightBanner', 'diceToast', 'phaseWarning',
      'cmdDeck', 'deckUnitCard', 'ducEmpty', 'ducEmptyTitle', 'ducEmptySub', 'ducActive', 'ducFactionBar', 'ducShipImg', 'ducName', 'ducClass', 'ducPips', 'ducHpTxt', 'ducFlags', 'ducAtk', 'ducDef', 'ducMp', 'ducRng',
      'actionBar', 'setupBar', 'setupPrompt', 'setupFacingGroup', 'btnUseRecommended', 'btnFinishSetup',
      'zonePromptBar', 'zonePromptText', 'zoneButtons',
      'moveControls', 'facingPicker', 'btnStepForward', 'btnFreeLeft', 'btnFreeRight', 'btnTurnInPlace', 'btnTorpedo',
      'fireControls', 'fireSummary', 'btnToggleBoost', 'btnExecuteFire', 'btnClearFire', 'aiWaitBar', 'aiWaitText',
      'btnNextUnit', 'nextUnitCount', 'btnUndo', 'undoCount', 'btnEndPhase', 'endPhaseLabel', 'endPhaseSub',
      'ledgerBackdrop', 'ledgerDrawer', 'btnCloseLedger', 'ledgerTabs',
      'panelDossier', 'panelUnits', 'panelReinforce', 'panelLog',
      'turnTrack', 'phaseDesc', 'unitCard', 'tabUnits', 'tabReinforce', 'combatLog',
      'menuModal', 'btnMenuNewGame', 'btnMenuRulebook', 'btnMenuAid', 'btnMenuToTitle',
      'newGameModal', 'factionSection', 'aiDiffSelect', 'setupModeSelect', 'btnStartGame',
      'aidModal', 'aidSubtabs', 'crtTable', 'btnAidToRulebook',
      'rulebookModal', 'btnRbToAid',
      'gameOverModal', 'goMedal', 'goTitle', 'goSubtitle', 'goScoreTable', 'btnInspectBoard', 'btnGoTitle', 'btnPlayAgain'
    ].forEach(function (id) { els[id] = $(id); });
  }

  function saveBattle() {
    if (!app.engine) return;
    try {
      var st = app.engine.state;
      if (st.phase === 'GAME_OVER') { localStorage.removeItem(SAVE_KEY); return; }
      var payload = {
        v: 1,
        config: app.config,
        soundOn: app.soundOn,
        state: app.engine.serialize()
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }
  function loadSavedMeta() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.state) return null;
      var st = typeof data.state === 'string' ? JSON.parse(data.state) : data.state;
      if (!st || st.phase === 'GAME_OVER') return null;
      return { raw: data, state: st };
    } catch (e) { return null; }
  }
  function updateTitleScreen() {
    var saved = loadSavedMeta();
    if (els.btnTitleResume) {
      els.btnTitleResume.hidden = !saved;
      if (saved && els.titleResumeSub) {
        var st = saved.state, sc = st.score || { deVP: 0, gbVP: 0 };
        els.titleResumeSub.textContent = '第 ' + (st.turn || 1) + '/9 回合 · ' + (COMPACT_PHASE[st.phase] || st.phase) + ' · 德 ' + (sc.deVP || 0) + ' : ' + (sc.gbVP || 0) + ' 英';
      }
    }
    if (els.titleSoundIco) els.titleSoundIco.textContent = app.soundOn ? '🔊' : '🔇';
    if (els.titleSoundTxt) els.titleSoundTxt.textContent = app.soundOn ? '音效：开' : '音效：关';
    if (els.btnTitleSound) els.btnTitleSound.setAttribute('aria-pressed', app.soundOn ? 'true' : 'false');
  }
  function setTitleOpen(open) {
    app.titleOpen = !!open;
    document.body.classList.toggle('is-title-open', app.titleOpen);
    if (app.titleOpen) {
      if (app.aiTimer) { clearTimeout(app.aiTimer); app.aiTimer = null; }
      if (app.hasActiveBattle) saveBattle();
      updateTitleScreen();
    } else {
      requestDraw();
      scheduleAI(320);
    }
  }

  function openLedger(tab) {
    if (tab) switchLedgerTab(tab);
    app.ledgerOpen = true;
    if (els.ledgerDrawer) { els.ledgerDrawer.classList.add('is-open'); els.ledgerDrawer.setAttribute('aria-hidden', 'false'); }
    if (els.ledgerBackdrop) els.ledgerBackdrop.hidden = false;
  }
  function closeLedger() {
    app.ledgerOpen = false;
    if (els.ledgerDrawer) { els.ledgerDrawer.classList.remove('is-open'); els.ledgerDrawer.setAttribute('aria-hidden', 'true'); }
    if (els.ledgerBackdrop) els.ledgerBackdrop.hidden = true;
  }
  function switchLedgerTab(tab) {
    app.ledgerTab = tab || 'dossier';
    var map = { dossier: els.panelDossier, units: els.panelUnits, reinforce: els.panelReinforce, log: els.panelLog };
    Object.keys(map).forEach(function (k) { if (map[k]) map[k].hidden = (k !== app.ledgerTab); });
    if (els.ledgerTabs) {
      var btns = els.ledgerTabs.querySelectorAll('.dtab');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-tab') === app.ledgerTab;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      }
    }
  }
  function switchAidTab(tab) {
    if (!els.aidModal) return;
    var panes = els.aidModal.querySelectorAll('[data-aid-pane]');
    for (var i = 0; i < panes.length; i++) panes[i].hidden = (panes[i].getAttribute('data-aid-pane') !== tab);
    if (els.aidSubtabs) {
      var btns = els.aidSubtabs.querySelectorAll('.atab');
      for (var j = 0; j < btns.length; j++) btns[j].classList.toggle('is-active', btns[j].getAttribute('data-aid-tab') === tab);
    }
  }
  function highlightLiveCrtColumn() {
    if (!els.crtTable) return;
    var liveCol = (app.fireState && app.fireState.preview && app.fireState.preview.ok && app.fireState.preview.crtCol != null)
      ? app.fireState.preview.crtCol : -1;
    var cells = els.crtTable.querySelectorAll('[data-crt-col]');
    for (var i = 0; i < cells.length; i++) {
      var c = parseInt(cells[i].getAttribute('data-crt-col'), 10);
      cells[i].classList.toggle('is-live-col', c === liveCol);
    }
  }

  function fireModeOfPhase(phase) { return (phase === 'MAIN_FIRE' || phase === 'REACT_FIRE') ? phase : null; }
  function isHumanControl() {
    if (!app.engine) return false;
    var st = app.engine.state;
    if (st.phase === 'GAME_OVER') return false;
    if (st.phase === 'SETUP') return true;
    if (app.mode === 'hotseat') return true;
    return st.activeSide === app.playerSide;
  }
  function stateKey() {
    var st = app.engine.state;
    return [st.turn, st.halfTurn, st.phase, st.activeSide || '-', st.pendingZoneChoice ? 'pz' : ''].join('|');
  }
  function getValidTargetsSafe(id, mode) {
    try { var r = app.engine.getValidTargets(id, mode); return Array.isArray(r) ? r : []; } catch (e) { return []; }
  }
  function onPhaseChanged() {
    app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false;
    app.facingPickerOpen = false; app.lastClickHex = null; app.pendingEnd = false; app.undoStack = [];
    app.hoverPetal = null;
    if (app.pendingEndTimer) { clearTimeout(app.pendingEndTimer); app.pendingEndTimer = null; }
    var st = app.engine.state;
    if (st.phase === 'SETUP' || st.phase === 'GAME_OVER') app.selectedId = null;
    else if (app.selectedId) {
      var u = st.units[app.selectedId];
      if (!u || u.status !== 'board' || u.side !== st.activeSide) app.selectedId = null;
    }
    if (app.ai) { try { app.ai.reset(); } catch (e) {} }
  }
  function sanitize() {
    var st = app.engine.state;
    if (app.selectedId && !st.units[app.selectedId]) app.selectedId = null;
    var mode = fireModeOfPhase(st.phase);
    if (!mode || !isHumanControl()) { app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false; }
    else {
      app.selectedAttackers = app.selectedAttackers.filter(function (id) { var u = st.units[id]; return u && u.status === 'board' && u.side === st.activeSide; });
      if (app.selectedTargetId) { var t = st.units[app.selectedTargetId]; if (!t || t.status !== 'board' || t.side === st.activeSide) app.selectedTargetId = null; }
    }
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') app.lastClickHex = null;
    if (!(app.facingPickerOpen && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE'))) app.facingPickerOpen = false;
  }

  /* ------------------------------------------------------------------ *
   * 7. Derived UI models + Ready Unit Finder (Next Unit button!)
   * ------------------------------------------------------------------ */
  function computeUiModels() {
    var st = app.engine.state, human = isHumanControl(), phase = st.phase, eng = app.engine;
    app.moveState = null; app.fireState = null; app.readyUnitIds = [];

    if ((phase === 'MAIN_MOVE' || phase === 'REACT_MOVE') && human) {
      // Collect only friendly units that still have MP > 0 and at least one legal move/torpedo/turn left!
      // (Never nag players endlessly about 0-MP units that simply skipped an optional post-step free turn.)
      var list = [], optsCache = {};
      for (var uid in st.units) {
        if (!Object.prototype.hasOwnProperty.call(st.units, uid)) continue;
        var uu = st.units[uid];
        if (uu.status !== 'board' || uu.side !== st.activeSide) continue;
        if (!(uu.mp > 0)) continue;
        var uOpts = tryCall((function (id0) { return function () { return eng.getLegalMoveOptions(id0); }; })(uid)) || {};
        optsCache[uid] = uOpts;
        var canUsefulTurn = uu.mp >= 1 && uOpts.canTurnInPlaceFacings && uOpts.canTurnInPlaceFacings.length > 0;
        if (uOpts.canStep || uOpts.canTorpedo || canUsefulTurn) {
          list.push(uu);
        }
      }
      var typeOrd = { capital: 0, cruiser: 1, destroyer: 2 };
      list.sort(function (a, b) { return (typeOrd[a.type] - typeOrd[b.type]) || byId(a, b); });
      app.readyUnitIds = list.map(function (x) { return x.id; });

      var sel = app.selectedId ? st.units[app.selectedId] : null;
      if (sel && sel.status === 'board' && sel.side === st.activeSide) {
        var fwd = sel.facing ? D.getNeighbor(sel.col, sel.row, sel.facing) : null;
        var fwdKey = fwd ? D.hexKey(fwd.col, fwd.row) : null;
        var fwdHex = fwdKey ? hexByKey[fwdKey] : null;
        var fwdUnits = fwd ? boardUnitsAt(st, fwd.col, fwd.row) : [];
        var opts = optsCache[sel.id] || tryCall(function () { return eng.getLegalMoveOptions(sel.id); }) || {};
        var stepInfo = opts.stepInfo || { ok: false };
        var canTorp = !!(phase === 'MAIN_MOVE' && opts.canTorpedo);
        var repositionKeys = [];
        if (sel.inReinforceZone) {
          var rzone = null; try { rzone = eng.getReinforceZone(sel.side); } catch (e) {}
          var selKey = D.hexKey(sel.col, sel.row);
          zoneKeys(rzone).forEach(function (zk) {
            if (zk === selKey) return;
            var zh = hexByKey[zk];
            if (zh && !boardUnitsAt(st, zh.col, zh.row).length) repositionKeys.push(zk);
          });
        }
        app.moveState = {
          unitId: sel.id, facing: sel.facing, fwdHex: fwdHex || null, fwdKey: fwdKey,
          canStep: !!stepInfo.ok, stepInfo: stepInfo,
          fwdHasEnemy: fwdUnits.some(function (u) { return u.side !== st.activeSide; }),
          fwdHasFriend: fwdUnits.some(function (u) { return u.side === st.activeSide; }),
          canTorp: canTorp, repositionKeys: repositionKeys,
          inPlaceFacings: opts.canTurnInPlaceFacings || [],
          inPlaceCost: opts.inPlaceCost != null ? opts.inPlaceCost : (sel.type === 'destroyer' ? 0 : 1)
        };
      }
    }

    if ((phase === 'MAIN_FIRE' || phase === 'REACT_FIRE') && human) {
      var mode = phase;
      var attackers = app.selectedAttackers.filter(function (id) {
        var u = st.units[id]; return u && u.status === 'board' && u.side === st.activeSide && !u.inReinforceZone;
      });
      var eligible = [], vtCache = {}, id, u2;
      for (id in st.units) {
        if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
        u2 = st.units[id];
        if (u2.status !== 'board' || u2.side !== st.activeSide || u2.inReinforceZone || u2.type === 'destroyer') continue;
        var vt = getValidTargetsSafe(id, mode);
        vtCache[id] = vt;
        if (vt.length) eligible.push(id);
      }
      eligible.sort();
      app.readyUnitIds = eligible.slice();
      var targets = [];
      if (attackers.length) {
        var first = vtCache[attackers[0]] || getValidTargetsSafe(attackers[0], mode), cnt = {};
        first.forEach(function (tid) { cnt[tid] = 1; });
        for (var a = 1; a < attackers.length; a++) {
          var other = vtCache[attackers[a]] || getValidTargetsSafe(attackers[a], mode), set = {};
          other.forEach(function (tid) { set[tid] = 1; });
          for (var tid in cnt) { if (!set[tid]) delete cnt[tid]; }
        }
        var entryByKey = {};
        for (tid in cnt) {
          var tu = st.units[tid]; if (!tu || tu.status !== 'board') continue;
          var key = D.hexKey(tu.col, tu.row);
          if (!entryByKey[key]) { entryByKey[key] = { key: key, col: tu.col, row: tu.row, ids: [] }; targets.push(entryByKey[key]); }
          entryByKey[key].ids.push(tid);
        }
      }
      var targetId = app.selectedTargetId;
      if (targetId && !targets.some(function (t2) { return t2.ids.indexOf(targetId) >= 0; })) targetId = null;
      var boostOk = false, boostReason = null, preview = null;
      if (attackers.length) {
        var b = tryCall(function () { return eng.canUseGermanBoost(attackers, mode); });
        boostOk = !!(b && b.ok); boostReason = b && b.reason;
      }
      if (!boostOk) app.useBoost = false;
      if (attackers.length && targetId) {
        var useBoost = !!app.useBoost;
        preview = tryCall(function () { return eng.previewFire(attackers, targetId, mode, { useGermanBoost: useBoost }); });
        if (preview && preview.ok === false && useBoost) {
          app.useBoost = false;
          preview = tryCall(function () { return eng.previewFire(attackers, targetId, mode, { useGermanBoost: false }); });
        }
      }
      app.fireState = { mode: mode, attackers: attackers, eligible: eligible, targets: targets, targetId: targetId, preview: preview, boostOk: boostOk, boostReason: boostReason, vtCache: vtCache };
    }
  }

  /* ------------------------------------------------------------------ *
   * 8. Commercial Wargame UI Rendering
   * ------------------------------------------------------------------ */
  function renderAll() {
    if (!app.engine) return;
    var st = app.engine.state;
    var key = stateKey();
    if (key !== app.lastKey) { app.lastKey = key; onPhaseChanged(); }
    sanitize();
    computeUiModels();
    buildRenderCache(st);
    renderTopbar(st);
    renderDeckUnitCard(st);
    renderTurnTrack(st);
    renderPhasePanel(st);
    renderActionBar(st);
    renderUnitCard(st);
    renderRoster(st);
    renderReinforceTab(st);
    renderLog(st);
    renderMapPrompt(st);
    highlightLiveCrtColumn();
    updateTitleScreen();
    requestDraw();
  }

  function renderTopbar(st) {
    document.body.classList.toggle('is-gb-turn', st.activeSide === 'GB');
    var pShort = COMPACT_PHASE[st.phase] || st.phase;
    var halfLbl = st.halfTurn === 'FIRST' ? '先' : '后';
    if (els.turnBadge) els.turnBadge.textContent = 'T' + st.turn + '/9·' + halfLbl;
    if (els.phaseBadge) els.phaseBadge.textContent = (st.activeSide ? SIDE_NAME[st.activeSide] + '·' : '') + pShort;
    if (els.dayNightBadge) els.dayNightBadge.textContent = st.isNight ? '🌙 夜战' : '☀ 白昼';
    if (els.envPlaque) els.envPlaque.classList.toggle('is-night', !!st.isNight);
    if (els.windArrow) els.windArrow.style.transform = 'rotate(' + (((st.windDir || 1) - 1) * 60) + 'deg)';
    if (els.windDirText) els.windDirText.textContent = (FACE_ZH[st.windDir] || '北') + '风';

    // Visual VP Tug-of-War Gauge (German needs diff >= +3 to win!)
    var sc = st.score;
    try { var c = app.engine.computeScore(); if (c) sc = c; } catch (e) {}
    var deVP = sc ? (sc.deVP || 0) : 0, gbVP = sc ? (sc.gbVP || 0) : 0, diff = deVP - gbVP;
    if (els.scoreDe) els.scoreDe.textContent = String(deVP);
    if (els.scoreGb) els.scoreGb.textContent = String(gbVP);
    // Map diff in [-6..+8] to bar percentage so +3 sits right at the 68% threshold tick!
    var pctDe = clamp(50 + diff * 6, 12, 92);
    if (els.vpBarDe) els.vpBarDe.style.width = pctDe + '%';
    if (els.vpBarGb) els.vpBarGb.style.width = (100 - pctDe) + '%';
    if (els.scoreDiff) {
      els.scoreDiff.textContent = '净胜 ' + signed(diff) + (diff >= 3 ? ' · 德优' : ' · 需≥+3');
      els.scoreDiff.style.color = diff >= 3 ? '#fce29d' : '#cbd6e2';
    }
    if (els.ledgerCountBadge) {
      var onBoard = 0;
      for (var id in st.units) { if (Object.prototype.hasOwnProperty.call(st.units, id) && st.units[id].status === 'board') onBoard++; }
      els.ledgerCountBadge.textContent = String(onBoard);
    }
    if (els.soundBtnIco) els.soundBtnIco.textContent = app.soundOn ? '🔊' : '🔇';
    if (els.btnSound) els.btnSound.setAttribute('aria-pressed', app.soundOn ? 'true' : 'false');
    if (els.btnToggleCoords) { els.btnToggleCoords.classList.toggle('is-active', app.showCoords); els.btnToggleCoords.setAttribute('aria-pressed', app.showCoords ? 'true' : 'false'); }
    if (els.btnToggleArcs) { els.btnToggleArcs.classList.toggle('is-active', app.showArcs); els.btnToggleArcs.setAttribute('aria-pressed', app.showArcs ? 'true' : 'false'); }
  }

  function renderDeckUnitCard(st) {
    var u = app.selectedId ? st.units[app.selectedId] : null;
    if (!els.ducEmpty || !els.ducActive) return;
    if (!u) {
      els.ducEmpty.hidden = false;
      els.ducActive.hidden = true;
      if (els.ducEmptyTitle) els.ducEmptyTitle.textContent = (st.activeSide ? SIDE_NAME[st.activeSide] + ' · ' : '') + (COMPACT_PHASE[st.phase] || '作战中');
      if (els.ducEmptySub) {
        var cnt = app.readyUnitIds.length;
        els.ducEmptySub.textContent = cnt > 0 ? ('待命行动 ' + cnt + ' 艘 · 点「下一舰」定位') : '点击海图舰船查看攻防与阶梯';
      }
      return;
    }
    els.ducEmpty.hidden = true;
    els.ducActive.hidden = false;
    var isGB = u.side === 'GB';
    var stats = tryCall(function () { return app.engine.getUnitStats(u); }) || {};
    if (els.ducFactionBar) els.ducFactionBar.classList.toggle('is-gb', isGB);
    if (els.ducShipImg) {
      var src = ASSETS[unitAssetKey(u)] || '';
      if (els.ducShipImg.getAttribute('src') !== src) els.ducShipImg.setAttribute('src', src);
    }
    if (els.ducName) els.ducName.textContent = u.ship ? (u.name.split(' ')[0] + '·' + u.ship) : (u.fullName || u.name);
    if (els.ducClass) els.ducClass.textContent = TYPE_LABEL[u.type] || '';
    if (els.ducPips) {
      var ph = '';
      for (var i = 0; i < (u.maxStr || 0); i++) ph += '<span class="duc-pip' + (i < u.str ? ' is-on' : '') + (isGB ? ' is-gb' : '') + '"></span>';
      els.ducPips.innerHTML = ph;
    }
    if (els.ducHpTxt) els.ducHpTxt.textContent = u.str + '/' + u.maxStr;
    if (els.ducFlags) {
      var fl = '';
      if (u.suppressed) fl += '<span class="duc-flag is-supp">压</span>';
      if (u.disrupted) fl += '<span class="duc-flag is-disr">乱</span>';
      var inM = false;
      if (u.status === 'board') { try { inM = !!app.engine.isHexInMist(u.col, u.row); } catch (e) {} }
      if (inM) fl += '<span class="duc-flag is-mist">雾</span>';
      els.ducFlags.innerHTML = fl;
    }
    if (els.ducAtk) els.ducAtk.textContent = stats.effAtk != null ? String(stats.effAtk) : '—';
    if (els.ducDef) els.ducDef.textContent = stats.effDef != null ? String(stats.effDef) : '—';
    if (els.ducMp) els.ducMp.textContent = u.status === 'board' ? String(u.mp != null ? u.mp : 0) : '—';
    if (els.ducRng) {
      var rng = u.maxRange ? Math.min(u.maxRange, st.isNight ? 2 : 99) : 0;
      els.ducRng.textContent = rng > 0 ? String(rng) : '雷';
    }
  }

  function renderTurnTrack(st) {
    if (!els.turnTrack) return;
    var cells = els.turnTrack.querySelectorAll('.tt-cell');
    var gbStart = (st.optionalRules && st.optionalRules.britishBoost) ? 3 : 4;
    var ttMist = st.turnTrackMist || {};
    for (var i = 0; i < cells.length; i++) {
      var cell = cells[i], t = i + 1;
      cell.classList.toggle('is-active', t === st.turn);
      cell.classList.toggle('is-past', t < st.turn);
      var holder = cell.querySelector('.tt-dots');
      if (!holder) continue;
      var dots = [];
      var mist = ttMist[t];
      if (Array.isArray(mist) ? mist.length > 0 : !!mist) dots.push({ color: '#7fd6ff', title: '海雾入场' });
      if (t === 2) dots.push({ color: '#f2c14e', title: '德军增援' });
      if (t === gbStart) dots.push({ color: '#ff6b6b', title: '英军增援' });
      if (t === 7) dots.push({ color: '#5fe0a0', title: '德军撤离区' });
      holder.innerHTML = dots.map(function (d) {
        return '<span title="' + esc(d.title) + '" style="display:inline-block;width:5px;height:5px;border-radius:50%;background:' + d.color + '"></span>';
      }).join('');
    }
  }

  function phaseDescText(st) {
    var side = SIDE_NAME[st.activeSide] || '当前方';
    switch (st.phase) {
      case 'SETUP': return '自定义部署：逐艘点击绿色高亮格部署先遣舰，确认统一朝向后点击「完成开战」。';
      case 'PREP_CHOOSE_ZONE': return '准备阶段：请点击海图高亮边或下方按钮划定增援 / 撤离区。';
      case 'MAIN_MOVE': return side + '主动移动：沿舰艏前进、同格转向或驱逐舰雷击。结束时非增援区剩余机动 >1 将受动量惩罚 (−1 实力)。';
      case 'REACT_MOVE': return side + '反应移动：可前进或同格转向（无动量惩罚、无雷击）。';
      case 'REACT_FIRE': return side + '反应炮击：主力舰 1 对 1 炮击；仅结算红格压制/失序，每艘敌舰每阶段限瞄一次。';
      case 'MAIN_FIRE': return side + '主炮击：主力舰与巡洋舰可多舰集火；每艘敌舰每阶段限瞄一次（集火请一次选齐再开火）。';
      case 'CLEANUP': return '清理阶段：判定失序恢复并清除压制标记。';
      case 'END_REINFORCE': return '回合结束：增援抵达检定。';
      case 'GAME_OVER': return '战斗结束。';
      default: return '';
    }
  }

  function renderPhasePanel(st) {
    var human = isHumanControl(), hasWarn = false, warnLines = [];
    if (els.phaseDesc) els.phaseDesc.textContent = phaseDescText(st);
    if (human && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE')) {
      var w = null; try { w = app.engine.getPhaseWarnings(); } catch (e) {}
      if (w) {
        var mom = (w.momentumRisk || []).filter(function (id) { var u = st.units[id]; return u && u.side === st.activeSide && !u.inReinforceZone; });
        if (mom.length) warnLines.push('⚠ 动量惩罚警告 (−1 实力)：' + mom.map(function (id) { return shortName(st.units[id]); }).join('、'));
        var stk = (w.stackingViolations || []).filter(function (v) { return v && v.side === st.activeSide; });
        if (stk.length) warnLines.push('⚠ 同格超堆叠将移除舰船');
        var ov = (w.reinforceExitOverdue || []).filter(function (v) { var uid = (v && (v.unitId || v.id)) || v; var u2 = st.units[uid]; return u2 && u2.side === st.activeSide; });
        if (ov.length) warnLines.push('⚠ 增援区舰船逾期未离开');
      }
    }
    hasWarn = warnLines.length > 0;
    app.hasEndWarnings = hasWarn;
    if (els.phaseWarning) {
      els.phaseWarning.hidden = !hasWarn;
      els.phaseWarning.textContent = hasWarn ? warnLines.join(' · ') : '';
    }
    if (!hasWarn && app.pendingEnd) { app.pendingEnd = false; if (app.pendingEndTimer) { clearTimeout(app.pendingEndTimer); app.pendingEndTimer = null; } }

    var canEnd = human && ['MAIN_MOVE', 'REACT_MOVE', 'REACT_FIRE', 'MAIN_FIRE'].indexOf(st.phase) >= 0;
    var endLbl = (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE') ? '结束移动' : ((st.phase === 'REACT_FIRE' || st.phase === 'MAIN_FIRE') ? '结束炮击' : '结束阶段');
    var allDone = canEnd && app.readyUnitIds.length === 0 && !hasWarn;

    if (els.btnEndPhase) {
      els.btnEndPhase.disabled = !canEnd;
      els.btnEndPhase.classList.toggle('is-confirming', !!app.pendingEnd);
      els.btnEndPhase.classList.toggle('is-ready-pulse', allDone && !app.pendingEnd);
    }
    if (els.endPhaseLabel) els.endPhaseLabel.textContent = app.pendingEnd ? '⚠ 再点确认' : endLbl;
    if (els.endPhaseSub) els.endPhaseSub.textContent = app.pendingEnd ? 'CONFIRM PENALTY' : (allDone ? 'ALL READY ▶' : 'NEXT PHASE ▶');

    if (els.btnNextUnit) {
      var readyN = app.readyUnitIds.length;
      els.btnNextUnit.disabled = !(human && readyN > 0);
      if (els.nextUnitCount) { els.nextUnitCount.textContent = String(readyN); els.nextUnitCount.hidden = readyN <= 0; }
    }
    var canUndo = human && app.undoStack.length > 0 && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE');
    if (els.btnUndo) els.btnUndo.disabled = !canUndo;
    if (els.undoCount) { els.undoCount.textContent = String(app.undoStack.length); els.undoCount.hidden = !canUndo; }
  }

  function renderActionBar(st) {
    var human = isHumanControl();
    var showSetup = st.phase === 'SETUP' && human;
    var showZone = st.phase === 'PREP_CHOOSE_ZONE' && human && !!st.pendingZoneChoice;
    var showMove = human && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE');
    var showFire = human && (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE');
    var showAiWait = !human && st.phase !== 'GAME_OVER';
    if (els.setupBar) els.setupBar.hidden = !showSetup;
    if (els.zonePromptBar) els.zonePromptBar.hidden = !showZone;
    if (els.moveControls) els.moveControls.hidden = !showMove;
    if (els.fireControls) els.fireControls.hidden = !showFire;
    if (els.aiWaitBar) {
      els.aiWaitBar.hidden = !showAiWait;
      if (showAiWait && els.aiWaitText) els.aiWaitText.textContent = SIDE_NAME[st.activeSide] + ' AI 正在执行「' + (COMPACT_PHASE[st.phase] || st.phase) + '」…';
    }
    if (showSetup) renderSetupBar(st);
    if (showZone) renderZoneBar(st);
    if (showMove) renderMoveControls(st);
    if (showFire) renderFireControls(st);
  }

  function setupOrder(st) {
    return ['gb_bb5', 'gb_bc12', 'de_bc', 'gb_cl1', 'gb_cl2', 'gb_dd1', 'gb_dd2', 'de_cl1', 'de_dd1', 'de_dd2'].filter(function (id) { return !!st.units[id]; });
  }
  function getSetupNext(st) {
    var order = setupOrder(st);
    for (var i = 0; i < order.length; i++) { var u = st.units[order[i]]; if (!u || u.status !== 'board') return order[i]; }
    return null;
  }
  function getSetupFacingSide(st) {
    var next = getSetupNext(st);
    return (next && st.units[next]) ? st.units[next].side : (app.setupFacingSide || 'DE');
  }
  function setupErrorText(e, st) {
    var s = String(e || '');
    if (s.indexOf('unplaced:') === 0) { var u = st.units[s.slice(9)]; return (u ? u.fullName : s.slice(9)) + ' 未部署'; }
    var key = s.split(':')[0];
    var map = {
      gb_capital_distance: '巴勒姆与雄狮间距须为 7 格', de_bc_distance: '吕佐夫须与任一英主力间距 4 格',
      gb_escort_adjacency: '英护卫须邻接英主力', de_escort_adjacency: '德护卫须邻接吕佐夫', duplicate_hex: '六角格重叠'
    };
    return map[key] || s;
  }
  function renderSetupBar(st) {
    var next = getSetupNext(st), order = setupOrder(st), side = getSetupFacingSide(st);
    var placed = order.filter(function (id) { return st.units[id] && st.units[id].status === 'board'; }).length;
    if (els.setupPrompt) {
      if (next) {
        var u = st.units[next];
        els.setupPrompt.innerHTML = '<b>' + esc(SIDE_NAME[u.side]) + '</b> 部署 <b>' + esc(u.fullName) + '</b> (' + placed + '/' + order.length + ')';
      } else {
        els.setupPrompt.innerHTML = '全部 ' + order.length + ' 艘就位 — 点舰调朝向，或点「完成开战」';
      }
    }
    if (els.setupFacingGroup) {
      var facing = (st.customFacing && st.customFacing[side]) || (side === 'DE' ? 4 : 3);
      var btns = els.setupFacingGroup.querySelectorAll('.face-btn');
      for (var i = 0; i < btns.length; i++) {
        var f = parseInt(btns[i].getAttribute('data-facing'), 10);
        btns[i].disabled = false; btns[i].classList.toggle('is-active', f === facing);
      }
    }
    if (els.btnFinishSetup) {
      var val = tryCall(function () { return app.engine.validateCustomSetup(); });
      els.btnFinishSetup.disabled = !(val && val.ok && !next);
    }
  }
  function renderZoneBar(st) {
    var pz = st.pendingZoneChoice; if (!pz) return;
    var style = ZONE_STYLE[pz.type] || ZONE_STYLE.germanReinforce;
    if (els.zonePromptText) els.zonePromptText.innerHTML = '<b style="color:' + style.color + '">' + style.label + '</b> · 掷骰 <b>' + esc(pz.roll) + '</b> — 选高亮边：';
    if (els.zoneButtons) {
      var html = '';
      (pz.candidates || []).forEach(function (c) {
        var dis = !c.selectable, zh = EDGE_ZH[c.edge] || c.edge;
        html += '<button type="button" class="zone-btn" data-edge="' + esc(c.edge) + '"' + (dis ? ' disabled' : '') + ' style="border:1px solid ' + (dis ? '#445466' : style.color) + ';background:' + (dis ? '#1a222e' : 'rgba(' + style.rgb + ',0.22)') + ';color:' + (dis ? '#6d7c8e' : style.color) + '">' + zh + (dis ? ' ✕' : (' ' + c.k)) + '</button>';
      });
      els.zoneButtons.innerHTML = html;
    }
  }

  function setFaceButtons(container, activeFacing, allowedFacings) {
    if (!container) return;
    var btns = container.querySelectorAll('.face-btn');
    for (var i = 0; i < btns.length; i++) {
      var f = parseInt(btns[i].getAttribute('data-facing'), 10);
      var allowed = !allowedFacings || allowedFacings.indexOf(f) >= 0;
      btns[i].disabled = !allowed;
      btns[i].classList.toggle('is-active', f === activeFacing);
    }
  }
  function renderMoveControls(st) {
    var phase = st.phase, sel = app.selectedId ? st.units[app.selectedId] : null;
    var own = (sel && sel.status === 'board' && sel.side === st.activeSide) ? sel : null;
    var ms = (own && app.moveState && app.moveState.unitId === own.id) ? app.moveState : null;
    var cs = ms ? ms.stepInfo : null;
    var canStep = !!(ms && ms.canStep);
    if (els.btnStepForward) {
      els.btnStepForward.disabled = !(own && canStep);
      var costLbl = (cs && cs.ok && cs.cost != null) ? (' ' + cs.cost + '移') : '';
      els.btnStepForward.innerHTML = '<span class="cb-ico">▲</span><span class="cb-lbl">前进' + costLbl + '</span>';
    }
    var showFree = !!(own && own.pendingFreeTurn);
    if (els.btnFreeLeft) { els.btnFreeLeft.hidden = !showFree; els.btnFreeLeft.disabled = !showFree; }
    if (els.btnFreeRight) { els.btnFreeRight.hidden = !showFree; els.btnFreeRight.disabled = !showFree; }

    var facings = ms ? (ms.inPlaceFacings || []) : [];
    var canTurn = !!(own && facings.length), isDD = !!(own && own.type === 'destroyer'), pickerOpen = !!(own && app.facingPickerOpen);
    if (els.btnTurnInPlace) {
      els.btnTurnInPlace.disabled = !canTurn;
      els.btnTurnInPlace.classList.toggle('is-active', pickerOpen);
      els.btnTurnInPlace.innerHTML = '<span class="cb-ico">⟳</span><span class="cb-lbl">' + (pickerOpen ? '收起' : (isDD ? '转向(免)' : '转向(1移)')) + '</span>';
    }
    if (els.facingPicker) {
      els.facingPicker.hidden = !pickerOpen;
      if (pickerOpen) {
        var fpTitle = els.facingPicker.querySelector('.fp-title');
        if (fpTitle) fpTitle.textContent = isDD ? '驱逐舰免费转向 (0移) · 选新朝向' : '同格原地转向 (1移) · 选新朝向';
        setFaceButtons(els.facingPicker, own.facing, facings);
      }
    }
    var isMain = phase === 'MAIN_MOVE';
    if (els.btnTorpedo) {
      els.btnTorpedo.hidden = !isMain;
      els.btnTorpedo.disabled = !(own && isMain && ms && ms.canTorp);
    }
  }

  function renderFireControls(st) {
    var fs = app.fireState; if (!fs || !els.fireSummary) return;
    var attackers = fs.attackers;
    var names = attackers.map(function (id) { var u = st.units[id]; return u ? shortName(u) : id; });
    var html;
    if (!attackers.length) {
      html = !fs.eligible.length
        ? '本方无可开火舰船 — 点击右侧「结束炮击」'
        : (fs.mode === 'REACT_FIRE' ? '点虚线框己方主力舰 → 点红框敌舰（1对1）' : '点虚线框己方舰船（可多舰集火）→ 点红框敌舰');
    } else if (!fs.targetId) {
      html = '<div class="ff-row"><span class="ff-match">已选：' + esc(names.join(' + ')) + '</span><span class="ff-chip">点红框敌舰瞄准</span></div>';
    } else if (fs.preview && fs.preview.ok) {
      var pv = fs.preview, needDie = null, redDie = null;
      (pv.outcomes || []).forEach(function (o) { if (o.hit && needDie == null) needDie = o.die; if (o.red && redDie == null) redDie = o.die; });
      var oddsCls = pv.hitChance >= 0.65 ? 'is-odds-hi' : (pv.hitChance >= 0.34 ? 'is-odds-mid' : 'is-odds-lo');
      html = '<div class="ff-row">' +
        '<span class="ff-match">' + esc(names.join('+')) + ' → ' + esc(shortName(st.units[fs.targetId])) + '</span>' +
        '<span class="ff-chip">火力 ' + pv.totalFp + ' · CRT ' + esc(pv.crtLabel) + '</span>' +
        '<span class="ff-chip ' + oddsCls + '">命中 ≥' + (needDie != null ? needDie : '—') + ' (' + pct(pv.hitChance) + ')</span>' +
        (pv.redChance > 0 ? '<span class="ff-chip is-red">红格 ' + pct(pv.redChance) + '</span>' : '') +
        (pv.mistMod ? '<span class="ff-chip">雾 ' + pv.mistMod + '</span>' : '') +
        '</div>';
    } else {
      html = '无法开火：' + esc(reasonText(fs.preview));
    }
    els.fireSummary.innerHTML = html;

    var ruleOn = !!(st.optionalRules && st.optionalRules.germanBoost);
    if (els.btnToggleBoost) {
      var showBoost = fs.mode === 'MAIN_FIRE' && ruleOn && st.activeSide === 'DE' && !st.germanBoostUsedThisTurn;
      els.btnToggleBoost.hidden = !showBoost;
      els.btnToggleBoost.disabled = !(showBoost && attackers.length > 0 && fs.boostOk);
      els.btnToggleBoost.classList.toggle('is-active', !!app.useBoost);
      els.btnToggleBoost.textContent = app.useBoost ? '★ 炮术+1 ✓' : '☆ 炮术+1';
    }
    var canFire = !!(attackers.length && fs.targetId && fs.preview && fs.preview.ok);
    if (els.btnExecuteFire) els.btnExecuteFire.disabled = !canFire;
    if (els.btnClearFire) els.btnClearFire.disabled = !(attackers.length || fs.targetId || app.useBoost);
  }

  function renderUnitCard(st) {
    var card = els.unitCard; if (!card) return;
    var u = app.selectedId ? st.units[app.selectedId] : null;
    if (!u) {
      card.classList.add('is-empty');
      card.innerHTML = '<div class="reinf-card" style="text-align:center;opacity:.75">未选中舰船 — 请点击海图上的战舰或从「战斗序列」中选取</div>';
      return;
    }
    card.classList.remove('is-empty');
    var def = null; try { def = D.getUnitDef(u.id); } catch (e) {}
    def = def || {};
    var stats = tryCall(function () { return app.engine.getUnitStats(u); });
    var okStats = !!(stats && stats.effAtk != null), isGB = u.side === 'GB';
    var pips = '';
    for (var i = 0; i < (u.maxStr || 0); i++) pips += '<span class="dossier-pip' + (i < u.str ? ' is-on' : '') + '"></span>';
    var chip = function (t, cls) { return '<span class="d-chip' + (cls ? ' ' + cls : '') + '">' + t + '</span>'; };
    var chips = [];
    if (u.status === 'offboard') chips.push(chip('待命增援'));
    else if (u.status === 'destroyed') chips.push(chip('已击沉', 'is-danger'));
    else if (u.status === 'retreated') chips.push(chip('已撤离', 'is-ok'));
    else {
      chips.push(chip('在场', 'is-ok'));
      if (u.inReinforceZone) chips.push(chip('增援区', 'is-ok'));
      if (u.suppressed) chips.push(chip('压制 −1攻', 'is-warn'));
      if (u.disrupted) chips.push(chip('失序 −1攻/防/移', 'is-info'));
      if (u.firedThisPhase) chips.push(chip('本阶段已炮击'));
      if (u.targetedThisPhase) chips.push(chip('本阶段已被瞄准', 'is-danger'));
      chips.push(chip('剩余机动 ' + (u.mp != null ? u.mp : 0)));
      if (u.pendingFreeTurn) chips.push(chip('可免费转 ±60°', 'is-gold'));
    }
    var ladder = '', steps = def.steps || {}, keys = Object.keys(steps).map(Number).sort(function (a, b) { return b - a; });
    keys.forEach(function (sKey) {
      var row = steps[sKey], active = sKey === u.str;
      ladder += '<tr' + (active ? ' class="is-cur"' : '') + '><td>' + (active ? '▶ ' : '') + sKey + '</td><td>' + row.atk + '</td><td>' + row.def + '</td><td>' + row.mainMove + '</td><td>' + row.reactMove + '</td></tr>';
    });
    var statBox = function (label, val, cls) { return '<div class="d-stat"><div class="d-stat-k">' + label + '</div><div class="d-stat-v' + (cls ? ' ' + cls : '') + '">' + val + '</div></div>'; };
    var inMist = false;
    if (u.status === 'board') { try { inMist = !!app.engine.isHexInMist(u.col, u.row); } catch (e) {} }
    var html = '<div class="dossier-card' + (isGB ? ' is-gb' : '') + '">';
    html += '<div class="dossier-head"><div class="dossier-seal">' + esc(SIDE_NAME[u.side]) + '</div>';
    html += '<div class="dossier-id"><div class="dossier-name">' + esc(u.fullName || u.name) + '</div><div class="dossier-meta">' + (TYPE_LABEL[u.type] || '') + ' (' + (TYPE_CODE[u.type] || '') + ')' + (u.maxRange ? ' · 射程 ' + Math.min(u.maxRange, st.isNight ? 2 : 99) : ' · 鱼雷') + '</div></div>';
    html += '<div class="dossier-hp"><div class="dossier-pips">' + pips + '</div><div class="dossier-hp-txt">' + u.str + '/' + u.maxStr + '</div></div></div>';
    var imgSrc = ASSETS[unitAssetKey(u)];
    if (imgSrc) html += '<div class="dossier-hull"><img src="' + esc(imgSrc) + '" alt="' + esc(u.fullName || u.name) + '" draggable="false"></div>';
    html += '<div class="dossier-body"><div class="dossier-chips">' + chips.join('') + '</div>';
    if (u.status === 'board' && u.col != null) html += '<div class="dossier-pos">坐标 <b>(' + u.col + ', ' + u.row + ')</b>' + (inMist ? ' · 🌫 海雾内' : '') + ' · 朝向 <b>' + (FACE_ZH[u.facing] || '') + '</b></div>';
    html += '<div class="dossier-stats">' + statBox('有效攻', okStats ? stats.effAtk : '—', 'is-atk') + statBox('有效防', okStats ? stats.effDef : '—', 'is-def') + statBox('主移', okStats ? stats.effMainMove : '—') + statBox('反移', okStats ? stats.effReactMove : '—') + statBox('剩移', u.status === 'board' ? (u.mp != null ? u.mp : 0) : '—', 'is-mp') + '</div>';
    if (ladder) html += '<table class="dossier-ladder"><thead><tr><th>实力</th><th>攻</th><th>防</th><th>主移</th><th>反移</th></tr></thead><tbody>' + ladder + '</tbody></table>';
    html += '</div></div>';
    card.innerHTML = html;
  }

  function renderRoster(st) {
    var ul = els.tabUnits; if (!ul) return;
    var list = [];
    for (var id in st.units) { if (Object.prototype.hasOwnProperty.call(st.units, id)) list.push(st.units[id]); }
    var html = '', sideOrder = (app.mode === 'ai' ? app.playerSide : st.activeSide) === 'GB' ? ['GB', 'DE'] : ['DE', 'GB'];
    var statusRank = { board: 1, offboard: 2, retreated: 3, destroyed: 4 };
    sideOrder.forEach(function (side) {
      var units = list.filter(function (u) { return u.side === side; }).sort(function (a, b) {
        var sr = (statusRank[a.status] || 9) - (statusRank[b.status] || 9);
        if (sr !== 0) return sr;
        var order = { capital: 0, cruiser: 1, destroyer: 2 };
        return (order[a.type] - order[b.type]) || byId(a, b);
      });
      var isGB = side === 'GB';
      html += '<li class="roster-sec' + (isGB ? ' is-gb' : '') + '">' + SIDE_FULL[side] + '（' + units.length + '）</li>';
      units.forEach(function (u) {
        var selected = app.selectedId === u.id || app.selectedAttackers.indexOf(u.id) >= 0;
        var atkSel = app.selectedAttackers.indexOf(u.id) >= 0;
        var dead = u.status === 'destroyed' || u.status === 'retreated';
        var statusTxt = u.status === 'board' ? ('(' + u.col + ',' + u.row + ') · 移' + u.mp) : (u.status === 'offboard' ? '待命' : (u.status === 'destroyed' ? '已击沉' : '已撤离'));
        var pips = '<span class="ri-pips">';
        for (var i = 0; i < (u.maxStr || 0); i++) pips += '<span class="ri-pip' + (i < u.str ? ' is-on' : '') + '"></span>';
        pips += '</span>';
        var marks = (u.suppressed ? '<b style="color:#ebb03c">压</b>' : '') + (u.disrupted ? '<b style="color:#5ec2f0">乱</b>' : '') + (u.targetedThisPhase ? '<b style="color:#ff9c92">✕</b>' : '');
        var cls = 'roster-item' + (isGB ? ' is-gb' : '') + (atkSel ? ' is-attacker' : (selected ? ' is-selected' : '')) + (dead ? ' is-dead' : '');
        html += '<li data-unit-id="' + esc(u.id) + '" role="button" tabindex="0" class="' + cls + '">' +
          '<span class="ri-badge">' + esc(shortName(u)) + '</span>' +
          '<span class="ri-main"><span class="ri-name">' + esc(u.name) + (u.ship ? '·' + esc(u.ship) : '') + '</span>' +
          '<span class="ri-sub">' + pips + marks + '<span>' + statusTxt + '</span></span></span>' +
          '<span class="ri-type">' + (TYPE_LABEL[u.type] || '') + '</span></li>';
      });
    });
    ul.innerHTML = html;
  }

  function renderReinforceTab(st) {
    var box = els.tabReinforce; if (!box) return;
    var rules = st.optionalRules || {}, gbStart = rules.britishBoost ? 3 : 4;
    var zoneBlock = function (label, zone, color, hint) {
      if (!zone) return '<div class="reinf-card"><b style="color:' + color + '">' + label + '</b><div style="opacity:.78;margin-top:2px">' + hint + '</div></div>';
      var keys = zoneKeys(zone);
      return '<div class="reinf-card"><b style="color:' + color + '">' + label + '</b> · <b>' + (EDGE_ZH_LONG[zone.edge] || zone.edge) + '</b>（k=' + zone.k + '）<div style="margin-top:4px">' + keys.map(function (k) { return '<span class="reinf-hex">' + esc(k.replace(',', ', ')) + '</span>'; }).join('') + '</div></div>';
    };
    var html = '<div class="reinf-sec">增援与撤离区域</div>';
    html += zoneBlock('德军增援区', st.germanReinforceZone, '#deb860', '第 2 回合 3–6 抵达，第 3 回合自动抵达。');
    html += zoneBlock('英军增援区', st.britishReinforceZone, '#ff9c92', '第 ' + gbStart + ' 回合 4–6 抵达，第 ' + (gbStart + 1) + ' 回合自动抵达。');
    html += zoneBlock('德军撤离区', st.germanRetreatZone, '#5fe0a0', '第 7 回合起开放：德舰驶入即安全撤离。');
    ['DE', 'GB'].forEach(function (side) {
      var queued = [];
      for (var id in st.units) {
        if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
        var u = st.units[id];
        if (u.side === side && (u.status === 'offboard' || u.inReinforceZone)) queued.push(u);
      }
      if (!queued.length) return;
      queued.sort(byId);
      var col = side === 'DE' ? '#deb860' : '#ff9c92';
      html += '<div class="reinf-sec" style="color:' + col + '">' + SIDE_NAME[side] + '增援编队（' + queued.length + '）</div>';
      queued.forEach(function (u) {
        html += '<div class="reinf-card" style="display:flex;justify-content:space-between;align-items:center"><span><b>' + esc(u.fullName || u.name) + '</b> · ' + u.str + '/' + u.maxStr + '</span><span style="font-size:11px;font-weight:800;color:' + col + '">' + (u.status === 'offboard' ? '待命' : '增援区') + '</span></div>';
      });
    });
    box.innerHTML = html;
  }

  function renderLog(st) {
    var box = els.combatLog; if (!box) return;
    var log = st.log || [];
    var sig = log.length + '|' + (log.length ? log[log.length - 1].id : 0);
    if (sig === app.lastLogSig) return;
    app.lastLogSig = sig;
    var html = '';
    for (var i = log.length - 1; i >= Math.max(0, log.length - 120); i--) {
      var e = log[i], last = i === log.length - 1;
      html += '<div class="log-entry' + (last ? ' is-latest' : '') + '"><span class="log-meta">T' + e.turn + ' · ' + esc(PHASE_SHORT[e.phase] || e.phase || '') + '</span>' + esc(e.text) + '</div>';
    }
    box.innerHTML = html || '<div class="reinf-card" style="opacity:.65">暂无海军电文记录</div>';
  }

  function renderMapPrompt(st) {
    var el = els.mapPromptText; if (!el) return;
    var phase = st.phase, human = isHumanControl(), text;
    if (phase === 'GAME_OVER') text = '⚑ 战斗结束 · 点左上角菜单开新战局';
    else if (!human) text = SIDE_NAME[st.activeSide] + ' AI 司令部推演中…';
    else if (phase === 'SETUP') { var n = getSetupNext(st); text = n ? ('部署 ' + shortName(st.units[n]) + ' · 点击绿色高亮六角格放置') : '全部就位 · 点击下方「完成开战」'; }
    else if (phase === 'PREP_CHOOSE_ZONE') text = '点击地图高亮边或下方按钮划定区域';
    else if (phase === 'MAIN_MOVE' || phase === 'REACT_MOVE') {
      var sel = app.selectedId ? st.units[app.selectedId] : null;
      var own = (sel && sel.status === 'board' && sel.side === st.activeSide) ? sel : null;
      if (!own) text = '点选己方战舰，或按「下一舰」定位待动舰船';
      else if (app.facingPickerOpen) text = shortName(own) + ' · 点击船边罗盘或下方方向键转向';
      else if (app.moveState && app.moveState.canTorp) text = shortName(own) + ' · 点船头敌格发射鱼雷';
      else if (own.pendingFreeTurn) text = shortName(own) + ' · 点船侧绿标免费转 ±60°，或继续前进';
      else text = shortName(own) + ' (移' + own.mp + ') · 点船头格前进，再点船身原地转向';
    } else if (phase === 'REACT_FIRE' || phase === 'MAIN_FIRE') {
      var fs = app.fireState;
      if (!fs || !fs.attackers.length) text = '点虚线框己方战舰加入齐射（可按「下一舰」）';
      else if (!fs.targetId) text = '已选 ' + fs.attackers.length + ' 舰 · 点红框敌舰瞄准';
      else text = '锁定 ' + shortName(st.units[fs.targetId]) + ' · 点击「齐射开火」或再点目标开火';
    } else text = COMPACT_PHASE[phase] || phase;
    if (el.textContent !== text) el.textContent = text;
  }

  /* ------------------------------------------------------------------ *
   * 9. Tactile CRT Combat Resolution Banner & Visual FX
   * ------------------------------------------------------------------ */
  function showToast(html, ms) {
    ms = ms || 4200;
    var t = els.diceToast; if (!t) return;
    t.innerHTML = html; t.hidden = false;
    t.style.transition = 'opacity .25s ease'; t.style.opacity = '1';
    if (app.toastTimer) clearTimeout(app.toastTimer);
    if (app.toastFadeTimer) clearTimeout(app.toastFadeTimer);
    app.toastFadeTimer = setTimeout(function () { t.style.opacity = '0'; }, Math.max(300, ms - 280));
    app.toastTimer = setTimeout(function () { t.hidden = true; t.style.opacity = '1'; }, ms);
  }
  function hideToast() {
    if (app.toastTimer) { clearTimeout(app.toastTimer); app.toastTimer = null; }
    if (app.toastFadeTimer) { clearTimeout(app.toastFadeTimer); app.toastFadeTimer = null; }
    if (els.diceToast) { els.diceToast.hidden = true; els.diceToast.style.opacity = '1'; }
  }
  function toastText(text) { showToast('<div class="ct-plain">' + esc(text) + '</div>', 3200); }
  function showNightBanner() {
    var b = els.nightBanner; if (!b) return;
    b.hidden = false;
    if (app.bannerTimer) clearTimeout(app.bannerTimer);
    app.bannerTimer = setTimeout(function () { b.hidden = true; }, 3400);
    SoundFX.horn();
  }

  function fireModeName(m) { return m === 'MAIN_FIRE' ? '主炮击' : (m === 'REACT_FIRE' ? '反应炮击' : '炮击'); }
  function unitNameById(id, st) { var u = st.units[id]; return u ? shortName(u) : id; }

  function playFireResult(r) {
    var ev = (r && r.event) || r; if (!ev) return;
    var st = app.engine.state, target = ev.targetId ? st.units[ev.targetId] : null;
    var tcol = ev.col, trow = ev.row;
    if ((tcol == null || trow == null) && target) { tcol = target.col; trow = target.row; }
    var targetHex = (tcol != null && trow != null) ? hexByKey[D.hexKey(tcol, trow)] : null;
    var atkIds = ev.attackerIds || (r && r.attackerIds) || [];
    var hitAny = !!(ev.destroyed || ev.damage > 0 || ev.effect === 'suppressed' || ev.effect === 'disrupted');
    var hasCapital = false, minDist = 99;
    atkIds.forEach(function (aid, i) {
      var au = st.units[aid];
      if (au && au.type === 'capital') hasCapital = true;
      var ah = (au && au.status === 'board' && au.col != null) ? hexByKey[D.hexKey(au.col, au.row)] : null;
      if (ah && targetHex) {
        var sameHex = (au.col === tcol && au.row === trow);
        var d0 = sameHex ? 0 : D.hexDist({ col: au.col, row: au.row }, { col: tcol, row: trow });
        if (d0 < minDist) minDist = d0;
        if (sameHex) {
          var sgn = au.side === 'DE' ? 0.34 : -0.34;
          addShellEffect(ah.x + sgn, ah.y - sgn * 0.41, targetHex.x - sgn, targetHex.y + sgn * 0.41, i * 110, hitAny);
        } else addShellEffect(ah.x, ah.y, targetHex.x, targetHex.y, i * 110, hitAny);
      }
    });
    var targetLabel = target ? shortName(target) : '目标';
    if (tcol != null && trow != null) {
      var delay = 560 + atkIds.length * 110;
      if (ev.destroyed) addCallout(tcol, trow, '击沉 ' + targetLabel + '!', '#ff6b5e', delay);
      else if (ev.damage > 0) addCallout(tcol, trow, '-' + ev.damage + ' 实力!', '#ff8a5c', delay);
      else if (ev.effect === 'suppressed') addCallout(tcol, trow, '压制!', '#ffc857', delay);
      else if (ev.effect === 'disrupted') addCallout(tcol, trow, '失去队形!', '#6fcdf5', delay);
      else addCallout(tcol, trow, '未命中', 'rgba(222,234,248,0.9)', delay);
    }

    var stampTxt, stampCls;
    if (ev.destroyed) { stampTxt = '击沉！'; stampCls = 'is-hit'; }
    else if (ev.damage > 0) { stampTxt = '命中 -' + ev.damage + ' 实力'; stampCls = 'is-hit'; }
    else if (ev.effect === 'suppressed') { stampTxt = '红格压制'; stampCls = 'is-supp'; }
    else if (ev.effect === 'disrupted') { stampTxt = '红格失序'; stampCls = 'is-disr'; }
    else { stampTxt = '未命中'; stampCls = 'is-miss'; }

    var crtLbl = ev.crtLabel || (ev.crtCol != null && D.CRT_COLS[ev.crtCol] ? D.CRT_COLS[ev.crtCol].label : '');
    var modTxt = '';
    if (ev.mistMod) modTxt += ' 雾' + signed(ev.mistMod);
    if (ev.boostMod) modTxt += ' 加+' + ev.boostMod;
    var detailSpan = ev.fireMode === 'REACT_FIRE'
      ? ('<span>' + (ev.red ? '命中红格生效' : '白格无效（反应炮击仅红格生效）') + (modTxt ? (' · 修正 ' + ev.modDie + ' (' + esc(modTxt.trim()) + ')') : '') + '</span>')
      : ('<span>命中值 <b>' + ev.hitValue + '</b> vs 防御 <b>' + ev.targetDef + '</b>' + (modTxt ? (' · 修正 ' + ev.modDie + ' (' + esc(modTxt.trim()) + ')') : '') + '</span>');
    var bannerHtml = '<div class="ct-card">' +
      '<div class="ct-die' + (ev.red ? ' is-red' : '') + '"><span class="ct-die-num">' + esc(ev.die) + '</span><span class="ct-die-sub">' + (ev.red ? '红格' : 'D6') + '</span></div>' +
      '<div class="ct-body">' +
      '<div class="ct-top"><span class="ct-stamp ' + stampCls + '">' + esc(stampTxt) + '</span>' + detailSpan + '</div>' +
      '<div class="ct-meta">' + esc(fireModeName(ev.fireMode)) + ' · ' + esc(atkIds.map(function (id) { return unitNameById(id, st); }).join('+')) + ' → ' + esc(targetLabel) + ' · 火力 ' + ev.totalFp + ' (CRT ' + esc(crtLbl) + ')</div>' +
      '</div></div>';
    showToast(bannerHtml, 4500);
    SoundFX.cannon({ isHeavy: hasCapital, salvoCount: atkIds.length, dist: minDist === 99 ? 2 : minDist });
    var impactMs = minDist === 0 ? 340 : 620;
    if (ev.destroyed || ev.damage > 0) setTimeout(function () { SoundFX.explosion(!!ev.destroyed); }, impactMs);
    else setTimeout(function () { SoundFX.splash(); }, impactMs);
    requestDraw();
  }

  function playTorpedoResult(r) {
    var ev = (r && r.event) || r; if (!ev) return;
    var st = app.engine.state, attackerId = ev.attackerId || (r && r.attackerId), a = attackerId ? st.units[attackerId] : null;
    var ah = (a && a.status === 'board' && a.col != null) ? hexByKey[D.hexKey(a.col, a.row)] : null;
    var tcol = ev.targetCol, trow = ev.targetRow, th = (tcol != null && trow != null) ? hexByKey[D.hexKey(tcol, trow)] : null;
    var results = ev.results || (r && r.results) || [], parts = [], anyHit = false, anyDestroyed = false;
    results.forEach(function (res, i) {
      var u = st.units[res.unitId], delay = 720 + i * 150;
      var hit = !!res.hit || !!res.damage || !!res.destroyed, txt;
      if (res.destroyed) { txt = '击沉!'; anyDestroyed = true; }
      else if (res.damage > 0) txt = '-' + res.damage + ' 实力!';
      else if (hit) txt = '失去队形!';
      else txt = '未命中';
      if (hit) anyHit = true;
      addCallout(tcol, trow, txt + (res.die != null ? ' (' + res.die + ')' : ''), res.destroyed || res.damage > 0 ? '#ff8a5c' : (hit ? '#6fcdf5' : '#dce8f6'), delay);
      parts.push((u ? shortName(u) : res.unitId) + ' 骰' + res.die + '→' + txt);
    });
    if (ah && th) app.effects.push({ type: 'torpedo', x0: ah.x, y0: ah.y, x1: th.x, y1: th.y, t0: performance.now() + 40, dur: 740, big: anyHit });
    var firstDie = results.length ? results[0].die : '—';
    showToast('<div class="ct-card"><div class="ct-die' + (anyHit ? ' is-red' : '') + '"><span class="ct-die-num">' + esc(firstDie) + '</span><span class="ct-die-sub">雷击</span></div><div class="ct-body"><div class="ct-top"><span class="ct-stamp ' + (anyHit ? 'is-hit' : 'is-miss') + '">' + (anyDestroyed ? '鱼雷击沉！' : (anyHit ? '鱼雷命中！' : '鱼雷偏出')) + '</span><span>' + esc(parts.join(' · ')) + '</span></div><div class="ct-meta">' + esc(unitNameById(attackerId, st)) + ' → (' + tcol + ', ' + trow + ')</div></div></div>', 4500);
    SoundFX.torpedo();
    setTimeout(function () { if (anyHit) SoundFX.torpedoHit(anyDestroyed); else SoundFX.splash(); }, 680);
    requestDraw();
  }

  /* ------------------------------------------------------------------ *
   * 10. Game lifecycle, autosave resume & AI orchestration
   * ------------------------------------------------------------------ */
  function newGame(cfg, opts) {
    opts = opts || {};
    app.gameToken++;
    if (app.aiTimer) { clearTimeout(app.aiTimer); app.aiTimer = null; }
    app.hoverPetal = null;
    if (app.pendingEndTimer) { clearTimeout(app.pendingEndTimer); app.pendingEndTimer = null; }
    if (app.bannerTimer) { clearTimeout(app.bannerTimer); app.bannerTimer = null; }
    if (els.nightBanner) els.nightBanner.hidden = true;
    app.config = cfg;
    app.mode = cfg.mode === 'hotseat' ? 'hotseat' : 'ai';
    app.playerSide = cfg.playerSide === 'GB' ? 'GB' : 'DE';
    app.difficulty = cfg.difficulty === 'casual' ? 'casual' : 'commander';
    app.setupMode = cfg.setupMode === 'custom' ? 'custom' : 'recommended';
    var rules = {};
    var defs = D.OPTIONAL_RULE_DEFS || [];
    (Array.isArray(defs) ? defs : Object.keys(defs).map(function (k) { return { key: k }; })).forEach(function (d) { rules[d.key] = !!(cfg.rules && cfg.rules[d.key]); });
    try {
      app.engine = new Engine({ optionalRules: rules, setupMode: app.setupMode, autoStart: app.setupMode !== 'custom' });
      app.ai = app.mode === 'ai' ? new AI({ difficulty: app.difficulty }) : null;
    } catch (e) {
      toastText('无法开始新战局：' + ((e && e.message) || e));
      return;
    }
    app.selectedId = null; app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false;
    app.facingPickerOpen = false; app.lastClickHex = null; app.undoStack = [];
    app.pendingEnd = false; app.effects = []; app.callouts = []; app.hoverHex = null;
    app.lastLogSig = ''; app.lastKey = ''; app.lastIsNight = !!app.engine.state.isNight;
    closeAllModals(); closeLedger(); hideToast();
    if (!opts.keepTitle) { app.hasActiveBattle = true; setTitleOpen(false); }
    renderAll();
    if (app.setupMode === 'recommended') {
      // Auto-select flagship so unit card immediately shines on launch!
      var lead = app.engine.state.activeSide === 'DE' ? 'de_bc' : 'gb_bc12';
      if (app.engine.state.units[lead] && app.engine.state.units[lead].status === 'board') app.selectedId = lead;
      renderAll();
      focusActionZone(true);
    } else {
      resetView();
      showToast('<div class="ct-plain">🛠 <b>自定义部署</b>：按顺序点击绿色高亮格摆放舰船，设定朝向后点击「完成开战」</div>', 4000);
    }
    if (!opts.keepTitle) saveBattle();
    if (!app.titleOpen) scheduleAI();
  }

  function resumeSavedBattle() {
    var saved = loadSavedMeta();
    if (!saved) { newGame(defaultConfig()); return; }
    var d = saved.raw;
    if (typeof d.soundOn === 'boolean') app.soundOn = d.soundOn;
    var cfg = d.config || defaultConfig();
    app.config = cfg;
    app.mode = cfg.mode === 'hotseat' ? 'hotseat' : 'ai';
    app.playerSide = cfg.playerSide === 'GB' ? 'GB' : 'DE';
    app.difficulty = cfg.difficulty === 'casual' ? 'casual' : 'commander';
    app.setupMode = cfg.setupMode === 'custom' ? 'custom' : 'recommended';
    try {
      app.engine = new Engine({ optionalRules: cfg.rules || {}, setupMode: app.setupMode, autoStart: false });
      app.engine.deserialize(d.state);
    } catch (e) {
      try { localStorage.removeItem(SAVE_KEY); } catch (err) {}
      newGame(defaultConfig()); return;
    }
    app.ai = app.mode === 'ai' ? new AI({ difficulty: app.difficulty }) : null;
    app.hasActiveBattle = true;
    app.selectedId = null; app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false;
    app.undoStack = []; app.lastKey = stateKey(); app.lastIsNight = !!app.engine.state.isNight; app.lastLogSig = '';
    setTitleOpen(false);
    renderAll();
    focusActionZone(true);
    toastText('已恢复第 ' + app.engine.state.turn + ' 回合战局');
    scheduleAI(360);
  }

  function isBlockingModalOpen() {
    return [els.menuModal, els.newGameModal, els.aidModal, els.rulebookModal].some(function (m) {
      return !!(m && m.classList.contains('is-open'));
    });
  }

  function scheduleAI(delayMs) {
    if (app.titleOpen || isBlockingModalOpen() || !app.engine || app.mode !== 'ai' || !app.ai) return;
    var st = app.engine.state;
    if (st.phase === 'SETUP' || st.phase === 'GAME_OVER' || st.activeSide === app.playerSide) return;
    if (app.aiTimer) return;
    var token = app.gameToken;
    app.aiTimer = setTimeout(function () { aiTick(token); }, typeof delayMs === 'number' ? delayMs : 300);
  }

  function zoneTypeLabel(pzType) { var s = ZONE_STYLE[pzType]; return s ? s.label : '区域'; }
  function describeZoneChoiceResult(r, who, pzType) {
    var z = r && r.zone;
    if (!z) { toastText('已选定区域'); return; }
    toastText((who ? who + ' ' : '') + '选定 ' + zoneTypeLabel(pzType) + '：' + (EDGE_ZH_LONG[z.edge] || z.edge) + ' (k=' + z.k + ')');
  }

  function handleEndPhaseResult(r) {
    if (!r || !r.ok) return;
    var st = app.engine.state, msgs = [], anyLoss = false, mp = r.movePhaseEnd;
    if (mp) {
      (mp.momentum || []).forEach(function (m) { var u = st.units[m.unitId]; anyLoss = true; if (u && u.col != null) addCallout(u.col, u.row, '-' + (m.lost || 1) + ' 动量!', '#ff8a5c', 80); });
      (mp.stacking || []).forEach(function (v) { anyLoss = true; if (v && v.hexKey) { var pts = String(v.hexKey).split(','); addCallout(Number(pts[0]), Number(pts[1]), '堆叠移除!', '#ff6b5e', 160); } });
      (mp.reinforceExit || []).forEach(function (v) { anyLoss = true; var u = st.units[(v && (v.unitId || v.id)) || v]; if (u && u.col != null) addCallout(u.col, u.row, '逾期未离!', '#ff8a5c', 220); });
    }
    if (r.cleanup && (r.cleanup.cleared || []).length) msgs.push('失序恢复 ' + r.cleanup.cleared.length + ' 艘');
    if (r.endReinforce && (r.endReinforce.arrivals || []).length) {
      var names = [];
      r.endReinforce.arrivals.forEach(function (a) {
        var uid = (a && (a.unitId || a.id)) || a, u = st.units[uid];
        names.push(u ? shortName(u) : uid);
        if (u && u.status === 'board' && u.col != null) addCallout(u.col, u.row, '增援抵达!', '#ffe6a6', 140);
      });
      msgs.push('增援抵达：' + names.join('、'));
    }
    if (anyLoss) SoundFX.explosion();
    if (msgs.length) toastText('📣 ' + msgs.join(' · '));
  }

  function aiTick(token) {
    app.aiTimer = null;
    if (token !== app.gameToken || app.titleOpen || isBlockingModalOpen()) return;
    var eng = app.engine; if (!eng) return;
    var st = eng.state;
    if (st.phase === 'SETUP' || st.phase === 'GAME_OVER' || st.activeSide === app.playerSide) { renderAll(); return; }
    if (!app.ai) return;
    var pz = st.pendingZoneChoice, pzType = pz ? pz.type : null, act = null;
    try { act = app.ai.nextAction(eng); } catch (e) { act = null; }
    var result = null;
    if (!act || !act.type) {
      result = tryCall(function () { return eng.endPhase(); });
      if (isOk(result)) { handleEndPhaseResult(result); SoundFX.horn(); }
      afterAction(); return;
    }
    var nextDelay = 280;
    try { result = app.ai.applyAction(eng, act); } catch (e) { result = { ok: false }; }
    if (result && result.ok) {
      if (act.unitId) app.selectedId = act.unitId;
      if (act.type === 'executeFire') { app.undoStack = []; playFireResult(result); nextDelay = 760; }
      else if (act.type === 'fireTorpedo') { app.undoStack = []; playTorpedoResult(result); nextDelay = 860; }
      else if (act.type === 'chooseZoneEdge') { SoundFX.telegraph(); describeZoneChoiceResult(result, 'AI', pzType); nextDelay = 520; }
      else if (act.type === 'endPhase') { handleEndPhaseResult(result); SoundFX.horn(); nextDelay = 420; }
      else if (act.type === 'stepForward') {
        SoundFX.steer(); if (result.from) addWakeEffect(result.from.col, result.from.row);
        if (result.retreated) { var u = eng.getUnit(result.unitId); toastText('⛵ ' + unitLabel(u) + ' 安全撤离'); nextDelay = 520; }
      } else if (act.type === 'turnInPlace' || act.type === 'freeTurn' || act.type === 'repositionReinforcement') {
        SoundFX.steer(); nextDelay = 210;
      }
    } else if (act.type !== 'endPhase') {
      try { app.ai.reset(); } catch (e) {}
      var rec = tryCall(function () { return eng.endPhase(); });
      if (isOk(rec)) { handleEndPhaseResult(rec); SoundFX.horn(); }
    } else { renderAll(); return; }
    afterAction(nextDelay);
  }

  /* ------------------------------------------------------------------ *
   * 11. Human tactical actions
   * ------------------------------------------------------------------ */
  function afterAction(aiDelayMs) {
    if (!app.engine) return;
    var st = app.engine.state, key = stateKey();
    if (key !== app.lastKey) {
      var prevNight = app.lastIsNight;
      app.lastKey = key; onPhaseChanged();
      if (st.isNight && !prevNight) showNightBanner();
      app.lastIsNight = !!st.isNight;
    }
    renderAll();
    saveBattle();
    if (st.phase === 'GAME_OVER') { openGameOver(); return; }
    scheduleAI(aiDelayMs);
  }

  function doNextUnit() {
    if (!app.engine || !isHumanControl() || !app.readyUnitIds.length) return;
    var list = app.readyUnitIds, curIdx = list.indexOf(app.selectedId);
    var nextId = list[(curIdx + 1) % list.length];
    var st = app.engine.state, u = st.units[nextId];
    if (!u || u.status !== 'board') return;
    app.facingPickerOpen = false;
    if (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') {
      app.selectedAttackers = [nextId];
      app.selectedId = nextId;
      afterFireSelChange();
    } else {
      app.selectedId = nextId;
      SoundFX.click();
      renderAll();
    }
    panToHex(u.col, u.row);
  }

  function pushUndo() {
    if (!app.engine || !isHumanControl()) return;
    var st = app.engine.state;
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return;
    try { app.undoStack.push(app.engine.serialize()); if (app.undoStack.length > 60) app.undoStack.shift(); } catch (e) {}
  }
  function dropUndo() { app.undoStack.pop(); }

  function doUndo() {
    if (!isHumanControl() || !app.undoStack.length) return;
    try { app.engine.deserialize(app.undoStack.pop()); } catch (e) { toastText('无法撤销'); return; }
    if (app.ai) { try { app.ai.reset(); } catch (e) {} }
    app.facingPickerOpen = false; app.hoverPetal = null; app.lastClickHex = null; app.pendingEnd = false;
    SoundFX.click(); toastText('已撤销上一步操作'); afterAction();
  }

  function doStepForward(id) {
    if (!isHumanControl()) return;
    pushUndo();
    var r = tryCall(function () { return app.engine.stepForward(id); });
    if (!isOk(r)) { dropUndo(); toastText('无法前进：' + reasonText(r)); return; }
    SoundFX.steer();
    if (r.from) addWakeEffect(r.from.col, r.from.row);
    if (r.retreated) {
      var u = app.engine.getUnit(id), to = r.to || r.from;
      if (to) addCallout(to.col, to.row, '安全撤离!', '#5fe0a0', 60);
      toastText('⛵ ' + unitLabel(u) + ' 已安全撤离！');
      SoundFX.horn();
    }
    app.facingPickerOpen = false; app.hoverPetal = null;
    afterAction();
  }

  function doFreeTurn(delta) {
    if (!isHumanControl()) return;
    var st = app.engine.state, sel = (app.selectedId && st.units[app.selectedId]) || null;
    if (!sel || sel.status !== 'board' || sel.side !== st.activeSide) return;
    pushUndo();
    var r = tryCall(function () { return app.engine.freeTurn(sel.id, delta); });
    if (!isOk(r)) { dropUndo(); toastText('无法自由转向：' + reasonText(r)); return; }
    app.hoverPetal = null; SoundFX.steer(); afterAction();
  }

  function toggleFacingPicker() {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return;
    var sel = (app.selectedId && st.units[app.selectedId]) || null;
    if (!sel || sel.status !== 'board' || sel.side !== st.activeSide) { toastText('请先选择一艘己方战舰'); return; }
    app.facingPickerOpen = !app.facingPickerOpen; app.hoverPetal = null;
    SoundFX.click(); renderAll();
  }

  function doTurnInPlace(facing) {
    if (!isHumanControl()) return;
    var st = app.engine.state, sel = (app.selectedId && st.units[app.selectedId]) || null;
    if (!sel || sel.status !== 'board' || sel.side !== st.activeSide) return;
    pushUndo();
    var r = tryCall(function () { return app.engine.turnInPlace(sel.id, facing); });
    if (!isOk(r)) { dropUndo(); toastText('无法原地转向：' + reasonText(r)); return; }
    app.facingPickerOpen = false; app.hoverPetal = null; SoundFX.steer(); afterAction();
  }

  function doFireTorpedo(id) {
    if (!isHumanControl()) return;
    var r = tryCall(function () { return app.engine.fireTorpedo(id); });
    if (!isOk(r)) { toastText('无法雷击：' + reasonText(r)); return; }
    app.undoStack = []; app.facingPickerOpen = false;
    playTorpedoResult(r); afterAction();
  }

  function afterFireSelChange() {
    var eng = app.engine, st = eng.state, mode = st.phase, boostOk = false;
    if (app.selectedAttackers.length) {
      var b = tryCall(function () { return eng.canUseGermanBoost(app.selectedAttackers, mode); });
      boostOk = !!(b && b.ok);
    }
    if (!boostOk) app.useBoost = false;
    if (app.selectedAttackers.length && app.selectedTargetId) {
      var pv = tryCall(function () { return eng.previewFire(app.selectedAttackers, app.selectedTargetId, mode, { useGermanBoost: !!app.useBoost }); });
      if (!(pv && pv.ok)) app.selectedTargetId = null;
    } else if (!app.selectedAttackers.length) app.selectedTargetId = null;

    var autoLocked = false;
    if (app.selectedAttackers.length && !app.selectedTargetId) {
      var sameHexCandidates = [];
      for (var i = 0; i < app.selectedAttackers.length; i++) {
        var au = st.units[app.selectedAttackers[i]]; if (!au || au.status !== 'board') continue;
        var here = boardUnitsAt(st, au.col, au.row);
        for (var j = 0; j < here.length; j++) {
          if (here[j].side !== st.activeSide && !here[j].inReinforceZone && sameHexCandidates.indexOf(here[j].id) < 0) sameHexCandidates.push(here[j].id);
        }
      }
      for (var k = 0; k < sameHexCandidates.length; k++) {
        var pv2 = tryCall(function () { return eng.previewFire(app.selectedAttackers, sameHexCandidates[k], mode, { useGermanBoost: !!app.useBoost }); });
        if (pv2 && pv2.ok) { app.selectedTargetId = sameHexCandidates[k]; autoLocked = true; break; }
      }
    }
    if (autoLocked) SoundFX.telegraph(); else SoundFX.click();
    renderAll();
  }

  function handleFireSelect(id) {
    var st = app.engine.state, mode = st.phase, unit = st.units[id];
    if (!unit) return;
    if (unit.side !== st.activeSide || unit.status !== 'board') { app.selectedId = id; renderAll(); return; }
    if (unit.inReinforceZone) { app.selectedId = id; toastText('增援区内的舰船不可射击'); renderAll(); return; }
    if (app.selectedAttackers.indexOf(id) >= 0) {
      app.selectedAttackers = app.selectedAttackers.filter(function (x) { return x !== id; });
      app.selectedId = app.selectedAttackers.length ? app.selectedAttackers[app.selectedAttackers.length - 1] : id;
      afterFireSelChange(); return;
    }
    var vt = getValidTargetsSafe(id, mode);
    if (!vt.length) {
      app.selectedId = id;
      toastText(unit.firedThisPhase ? unitLabel(unit) + ' 本阶段已炮击' : (unit.type === 'destroyer' ? '驱逐舰不参与炮战（请在主动移动阶段雷击）' : unitLabel(unit) + ' 没有合法射击目标'));
      renderAll(); return;
    }
    if (mode === 'REACT_FIRE') app.selectedAttackers = [id];
    else if (app.selectedAttackers.indexOf(id) < 0) app.selectedAttackers.push(id);
    app.selectedId = id;
    afterFireSelChange();
  }

  function doExecuteFire() {
    if (!isHumanControl()) return;
    var eng = app.engine, st = eng.state, mode = fireModeOfPhase(st.phase);
    if (!mode || !app.fireState) return;
    var fs = app.fireState, attackers = fs.attackers.slice(), targetId = fs.targetId || app.selectedTargetId;
    if (!attackers.length) { toastText('请先选择开火的己方战舰'); return; }
    if (!targetId) { toastText('请点击红框敌舰锁定目标'); return; }
    if (!(fs.preview && fs.preview.ok)) { toastText('无法开火：' + reasonText(fs.preview)); return; }
    var r = tryCall(function () { return eng.executeFire(attackers, targetId, { useGermanBoost: !!app.useBoost && !!fs.boostOk }); });
    if (!isOk(r)) { toastText('无法开火：' + reasonText(r)); return; }
    app.undoStack = [];
    playFireResult(r);
    app.selectedTargetId = null; app.useBoost = false; app.lastClickHex = null;
    var phaseAfter = app.engine.state.phase;
    if (phaseAfter === 'MAIN_FIRE' || phaseAfter === 'REACT_FIRE') {
      app.selectedAttackers = attackers.filter(function (id) {
        var u = app.engine.getUnit(id);
        return u && u.status === 'board' && !u.inReinforceZone && !u.firedThisPhase && getValidTargetsSafe(id, phaseAfter).length > 0;
      });
    } else app.selectedAttackers = [];
    app.selectedId = attackers[attackers.length - 1] || app.selectedId;
    afterAction();
  }

  function doEndPhase() {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    if (['MAIN_MOVE', 'REACT_MOVE', 'REACT_FIRE', 'MAIN_FIRE'].indexOf(st.phase) < 0) return;
    if (app.hasEndWarnings && !app.pendingEnd) {
      app.pendingEnd = true;
      if (app.pendingEndTimer) clearTimeout(app.pendingEndTimer);
      app.pendingEndTimer = setTimeout(function () { app.pendingEnd = false; app.pendingEndTimer = null; renderAll(); }, 4200);
      renderAll();
      toastText('仍有舰队将受动量 / 堆叠惩罚，再次点击确认结束');
      return;
    }
    app.pendingEnd = false;
    if (app.pendingEndTimer) { clearTimeout(app.pendingEndTimer); app.pendingEndTimer = null; }
    var r = tryCall(function () { return app.engine.endPhase(); });
    if (!isOk(r)) { toastText('无法结束阶段：' + reasonText(r)); return; }
    app.undoStack = []; app.selectedTargetId = null; app.selectedAttackers = []; app.useBoost = false; app.facingPickerOpen = false; app.lastClickHex = null;
    handleEndPhaseResult(r);
    SoundFX.horn();
    afterAction();
  }

  function chooseZone(edge) {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    if (st.phase !== 'PREP_CHOOSE_ZONE' || !st.pendingZoneChoice) return;
    var pz = st.pendingZoneChoice;
    var cand = (pz.candidates || []).filter(function (c) { return c.edge === edge; })[0];
    if (!cand || !cand.selectable) { toastText('该边不可用，请选择高亮边'); return; }
    var r = tryCall(function () { return app.engine.chooseZoneEdge(edge); });
    if (!isOk(r)) { toastText('无法选择：' + reasonText(r)); return; }
    SoundFX.telegraph(); describeZoneChoiceResult(r, null, pz.type); afterAction();
  }

  function handleSetupHex(col, row) {
    var st = app.engine.state, next = getSetupNext(st);
    if (!next) {
      var here = boardUnitsAt(st, col, row);
      if (here.length) { app.setupFacingSide = here[0].side; app.selectedId = here[0].id; toastText('切换调整 ' + SIDE_NAME[app.setupFacingSide] + ' 初始朝向'); renderAll(); }
      return;
    }
    var chk = tryCall(function () { return app.engine.canPlaceCustomUnit(next, col, row); });
    if (!isOk(chk)) { toastText('无法放置：' + reasonText(chk)); return; }
    var r = tryCall(function () { return app.engine.placeCustomUnit(next, col, row); });
    if (!isOk(r)) { toastText('无法放置：' + reasonText(r)); return; }
    app.setupFacingSide = st.units[next].side;
    SoundFX.click(); addCallout(col, row, '就位!', '#7dffb5', 40);
    if (!getSetupNext(app.engine.state)) { app.setupFacingSide = 'DE'; SoundFX.telegraph(); toastText('全部就位 — 点击「完成开战」'); }
    renderAll();
  }
  function finishSetup() {
    if (!isHumanControl() || app.engine.state.phase !== 'SETUP') return;
    var val = tryCall(function () { return app.engine.validateCustomSetup(); });
    if (!(val && val.ok)) { toastText('尚未完成：' + ((val && val.errors) || []).map(function (e) { return setupErrorText(e, app.engine.state); }).join('；')); return; }
    var r = tryCall(function () { return app.engine.finishCustomSetup(); });
    if (!isOk(r)) { toastText('无法开战：' + reasonText(r)); return; }
    SoundFX.horn(); app.undoStack = []; afterAction();
  }

  function handleMoveHex(col, row) {
    var eng = app.engine, st = eng.state, key = D.hexKey(col, row);
    var unitsHere = boardUnitsAt(st, col, row);
    var ownHere = unitsHere.filter(function (u) { return u.side === st.activeSide; });
    var sel = (app.selectedId && st.units[app.selectedId]) || null;
    var selOwn = (sel && sel.status === 'board' && sel.side === st.activeSide) ? sel : null;
    if (selOwn) {
      var selKey = D.hexKey(selOwn.col, selOwn.row);
      if (key === selKey) {
        if (ownHere.length > 1) {
          var order0 = ownHere.slice().sort(byId), idx = 0;
          for (var i = 0; i < order0.length; i++) if (order0[i].id === selOwn.id) { idx = i; break; }
          app.selectedId = order0[(idx + 1) % order0.length].id; app.lastClickHex = key; app.facingPickerOpen = false;
          SoundFX.click(); renderAll();
        } else {
          var ms0 = app.moveState;
          if (ms0 && ms0.inPlaceFacings && ms0.inPlaceFacings.length) { app.facingPickerOpen = !app.facingPickerOpen; SoundFX.click(); renderAll(); }
          else toastText(selOwn.usedInPlaceTurn ? '本阶段已使用过同格原地转向' : '机动不足以原地转向');
        }
        return;
      }
      if (app.facingPickerOpen) { app.facingPickerOpen = false; SoundFX.click(); renderAll(); return; }
      var ms = app.moveState, fwdKey = ms ? ms.fwdKey : null;
      if (fwdKey === key && ms && ms.canTorp) { doFireTorpedo(selOwn.id); return; }
      if (ownHere.length) { app.selectedId = ownHere.slice().sort(byId)[0].id; app.lastClickHex = key; app.facingPickerOpen = false; SoundFX.click(); renderAll(); return; }
      if (ms && ms.repositionKeys && ms.repositionKeys.indexOf(key) >= 0) {
        pushUndo();
        var rr = tryCall(function () { return eng.repositionReinforcement(selOwn.id, col, row, selOwn.facing); });
        if (isOk(rr)) { SoundFX.steer(); addCallout(col, row, '重新编组', '#b9ffd9', 40); afterAction(); return; }
        dropUndo();
        if (rr && rr.ok === false) { toastText('无法调整：' + reasonText(rr)); return; }
      }
      if (fwdKey === key && ms && ms.canStep) { doStepForward(selOwn.id); return; }
      if (unitsHere.length) { app.selectedId = unitsHere[0].id; app.lastClickHex = key; SoundFX.click(); renderAll(); return; }
      return;
    }
    if (ownHere.length) {
      var order = ownHere.slice().sort(byId), pick = order[0];
      if (app.lastClickHex === key && order.length > 1) {
        var j = -1; for (var k = 0; k < order.length; k++) if (order[k].id === app.selectedId) { j = k; break; }
        pick = order[(j + 1) % order.length];
      }
      app.selectedId = pick.id; app.lastClickHex = key; SoundFX.click(); renderAll(); return;
    }
    if (unitsHere.length) { app.selectedId = unitsHere[0].id; app.lastClickHex = key; SoundFX.click(); renderAll(); }
  }

  function handleFireHex(col, row, sx, sy) {
    var eng = app.engine, st = eng.state, key = D.hexKey(col, row), mode = st.phase;
    var unitsHere = boardUnitsAt(st, col, row);
    var friendly = unitsHere.filter(function (u) { return u.side === st.activeSide; }).sort(byId);
    var enemies = unitsHere.filter(function (u) { return u.side !== st.activeSide; }).sort(byId);
    if (!unitsHere.length) { if (app.selectedTargetId || app.lastClickHex) { app.selectedTargetId = null; app.lastClickHex = null; renderAll(); } return; }
    function tryTargetEnemyHere() {
      var chosen = null, lastPv = null;
      for (var e = 0; e < enemies.length; e++) {
        var pv = tryCall(function () { return eng.previewFire(app.selectedAttackers, enemies[e].id, mode, { useGermanBoost: !!app.useBoost }); });
        lastPv = pv; if (pv && pv.ok) { chosen = enemies[e].id; break; }
      }
      return { chosen: chosen, lastPv: lastPv };
    }
    var enemyCheck = (enemies.length && app.selectedAttackers.length) ? tryTargetEnemyHere() : { chosen: null, lastPv: null };
    var eligibleUnselectedFriendly = friendly.filter(function (u) {
      if (app.selectedAttackers.indexOf(u.id) >= 0 || u.inReinforceZone || u.firedThisPhase || u.type === 'destroyer') return false;
      if (mode === 'REACT_FIRE' && (u.type !== 'capital' || app.selectedAttackers.length > 0)) return false;
      return getValidTargetsSafe(u.id, mode).length > 0;
    });
    var clickedEnemySide = false;
    if (friendly.length && enemies.length && sx != null && sy != null) {
      var fPos = getUnitScreenPos(friendly[0], st, app.fit || 30), ePos = getUnitScreenPos(enemies[0], st, app.fit || 30);
      if (Math.hypot(sx - ePos.x, sy - ePos.y) + 2 < Math.hypot(sx - fPos.x, sy - fPos.y)) clickedEnemySide = true;
    }
    var selectedAttackerInThisHex = friendly.some(function (u) { return app.selectedAttackers.indexOf(u.id) >= 0; });
    if (enemyCheck.chosen && (clickedEnemySide || !eligibleUnselectedFriendly.length || selectedAttackerInThisHex || app.selectedTargetId === enemyCheck.chosen)) {
      app.lastClickHex = key;
      if (app.selectedTargetId === enemyCheck.chosen) { doExecuteFire(); return; }
      app.selectedTargetId = enemyCheck.chosen; SoundFX.telegraph(); renderAll(); return;
    }
    if (friendly.length && !clickedEnemySide) {
      var sameHex = app.lastClickHex === key, pick;
      if (eligibleUnselectedFriendly.length) pick = eligibleUnselectedFriendly[0];
      else if (sameHex && friendly.some(function (u) { return u.id === app.selectedId; })) {
        if (friendly.length === 1) { app.lastClickHex = null; handleFireSelect(friendly[0].id); return; }
        var idx = 0; for (var i = 0; i < friendly.length; i++) if (friendly[i].id === app.selectedId) { idx = i; break; }
        pick = friendly[(idx + 1) % friendly.length];
        if (app.selectedAttackers.indexOf(pick.id) >= 0) { app.lastClickHex = null; handleFireSelect(pick.id); return; }
      } else pick = friendly[0];
      app.lastClickHex = key; handleFireSelect(pick.id); return;
    }
    app.lastClickHex = key;
    if (!enemies.length) return;
    if (!app.selectedAttackers.length) { app.selectedTargetId = null; toastText('请先选择己方主力舰 / 巡洋舰'); renderAll(); return; }
    if (!enemyCheck.chosen) { toastText('无法炮击该目标：' + reasonText(enemyCheck.lastPv)); renderAll(); return; }
    if (app.selectedTargetId === enemyCheck.chosen) { doExecuteFire(); return; }
    app.selectedTargetId = enemyCheck.chosen; SoundFX.telegraph(); renderAll();
  }

  function handleHexClick(col, row, sx, sy) {
    if (!app.engine) return;
    var st = app.engine.state;
    if (st.phase === 'GAME_OVER' || !isHumanControl()) return;
    var key = D.hexKey(col, row);
    app.hoverHex = { col: col, row: row, key: key };
    if (st.phase === 'SETUP') { handleSetupHex(col, row); return; }
    if (st.phase === 'PREP_CHOOSE_ZONE') {
      var pz = st.pendingZoneChoice; if (!pz) return;
      var cand = (pz.candidates || []).filter(function (c) { return c.hexKeys && c.hexKeys.indexOf(key) >= 0; })[0];
      if (cand && cand.selectable) chooseZone(cand.edge);
      else if (cand) toastText('该边不可用');
      return;
    }
    if (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE') handleMoveHex(col, row);
    else if (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') handleFireHex(col, row, sx, sy);
  }

  function onRosterUnitClick(id) {
    if (!app.engine) return;
    var st = app.engine.state, u = st.units[id]; if (!u) return;
    closeLedger();
    if (u.status === 'board' && u.col != null) panToHex(u.col, u.row);
    if (st.phase === 'SETUP') { app.selectedId = id; SoundFX.click(); renderAll(); return; }
    if (isHumanControl() && (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') && u.status === 'board') {
      if (u.side === st.activeSide) { app.lastClickHex = null; handleFireSelect(id); return; }
      else if (app.selectedAttackers.length) {
        var pv = tryCall(function () { return app.engine.previewFire(app.selectedAttackers, u.id, st.phase, { useGermanBoost: !!app.useBoost }); });
        if (pv && pv.ok) {
          if (app.selectedTargetId === u.id) { doExecuteFire(); return; }
          app.selectedTargetId = u.id; app.selectedId = u.id; SoundFX.telegraph(); renderAll(); return;
        }
        toastText('无法攻击该目标：' + reasonText(pv));
      }
    }
    app.selectedId = id; app.lastClickHex = null; SoundFX.click(); renderAll();
  }

  /* ------------------------------------------------------------------ *
   * 12. Modals & Campaign Form
   * ------------------------------------------------------------------ */
  function openModal(m) {
    if (!m) return;
    m.classList.add('is-open');
    if (isBlockingModalOpen() && app.aiTimer) { clearTimeout(app.aiTimer); app.aiTimer = null; }
  }
  function closeModal(m) {
    if (!m) return;
    m.classList.remove('is-open');
    requestDraw();
    if (!app.titleOpen && !isBlockingModalOpen()) scheduleAI(260);
  }
  function closeAllModals() { [els.menuModal, els.newGameModal, els.aidModal, els.rulebookModal, els.gameOverModal].forEach(closeModal); }

  function openGameOver() {
    if (!app.engine || (els.gameOverModal && els.gameOverModal.classList.contains('is-open'))) return;
    var st = app.engine.state, sc = st.score || tryCall(function () { return app.engine.computeScore(); }) || {};
    var winner = st.winner || ((sc.diff || 0) >= 3 ? 'DE' : 'GB');
    var title = SIDE_FULL[winner] + ' 获胜';
    if (app.mode === 'ai') title = (winner === app.playerSide ? '战役胜利！' : '战役失利 · ') + SIDE_NAME[winner] + '胜';
    if (els.goTitle) { els.goTitle.textContent = title; els.goTitle.style.color = winner === 'DE' ? '#fce29d' : '#ff9c92'; }
    if (els.goMedal) els.goMedal.textContent = (app.mode === 'ai' && winner !== app.playerSide) ? '⚓' : '★';
    if (els.goSubtitle) els.goSubtitle.textContent = '第 ' + st.turn + ' 回合终局 · 德军 ' + (sc.deVP || 0) + ' : ' + (sc.gbVP || 0) + ' 英军（净胜 ' + signed(sc.diff || 0) + '）';
    if (els.goScoreTable) {
      var deCapVP = 2 * Math.floor((sc.gbCapitalLost || 0) / 2), gbCapVP = (sc.deCapitalLost || 0);
      els.goScoreTable.innerHTML = '<table class="mini-table"><thead><tr><th>战损与计分项</th><th>德意志公海舰队</th><th>英国皇家大舰队</th></tr></thead><tbody>' +
        '<tr><th>主力舰损失实力</th><td>' + (sc.deCapitalLost || 0) + '</td><td>' + (sc.gbCapitalLost || 0) + '</td></tr>' +
        '<tr><th>非主力舰损失实力</th><td>' + (sc.deNonCapLost || 0) + '</td><td>' + (sc.gbNonCapLost || 0) + '</td></tr>' +
        '<tr><th>主力舰战果分</th><td>' + deCapVP + '</td><td>' + gbCapVP + '</td></tr>' +
        '<tr><th>辅助舰优势 (+1)</th><td>' + (sc.nonCapBonusSide === 'DE' ? '+1' : '0') + '</td><td>' + (sc.nonCapBonusSide === 'GB' ? '+1' : '0') + '</td></tr>' +
        '<tr><th>最终胜利点数</th><td><b style="font-size:15px">' + (sc.deVP || 0) + '</b></td><td><b style="font-size:15px">' + (sc.gbVP || 0) + '</b></td></tr>' +
        '</tbody></table>';
    }
    openModal(els.gameOverModal);
    if (app.mode === 'ai' && winner !== app.playerSide) SoundFX.defeat(); else SoundFX.fanfare();
  }

  function ruleCheckboxMap() { return { lateFeast: 'opt_lateFeast', germanBoost: 'opt_germanBoost', britishBoost: 'opt_britishBoost', northSeaNight: 'opt_northSeaNight', dividedFire: 'opt_dividedFire' }; }
  function updateModalModeUi() {
    var modeEl = els.newGameModal ? els.newGameModal.querySelector('input[name="mode"]:checked') : null;
    var hot = !!(modeEl && modeEl.value === 'hotseat');
    if (els.factionSection) {
      var fg = els.factionSection.querySelector('.faction-grid');
      if (fg) fg.classList.toggle('is-disabled', hot);
    }
    if (els.aiDiffSelect) els.aiDiffSelect.disabled = hot;
  }
  function syncNewGameForm() {
    var cfg = app.config || defaultConfig();
    if (els.newGameModal) {
      var mRadios = els.newGameModal.querySelectorAll('input[name="mode"]');
      for (var i = 0; i < mRadios.length; i++) mRadios[i].checked = (mRadios[i].value === cfg.mode);
      var sRadios = els.newGameModal.querySelectorAll('input[name="playerSide"]');
      for (var j = 0; j < sRadios.length; j++) sRadios[j].checked = (sRadios[j].value === cfg.playerSide);
    }
    if (els.aiDiffSelect) els.aiDiffSelect.value = cfg.difficulty;
    if (els.setupModeSelect) els.setupModeSelect.value = cfg.setupMode;
    var map = ruleCheckboxMap();
    Object.keys(map).forEach(function (k) { var el = $(map[k]); if (el) el.checked = !!(cfg.rules && cfg.rules[k]); });
    updateModalModeUi();
  }
  function startGameFromModal() {
    var modeEl = els.newGameModal ? els.newGameModal.querySelector('input[name="mode"]:checked') : null;
    var sideEl = els.newGameModal ? els.newGameModal.querySelector('input[name="playerSide"]:checked') : null;
    var mode = (modeEl && modeEl.value === 'hotseat') ? 'hotseat' : 'ai';
    var rules = {}, map = ruleCheckboxMap();
    Object.keys(map).forEach(function (k) { var el = $(map[k]); rules[k] = !!(el && el.checked); });
    var cfg = {
      mode: mode, playerSide: (sideEl && sideEl.value === 'GB') ? 'GB' : 'DE',
      difficulty: els.aiDiffSelect ? els.aiDiffSelect.value : 'commander',
      setupMode: els.setupModeSelect ? els.setupModeSelect.value : 'recommended',
      rules: rules
    };
    newGame(cfg);
    toastText(mode === 'ai' ? ('战役开始 — 你指挥' + SIDE_NAME[app.playerSide]) : '双人热座战役开始');
  }

  /* ------------------------------------------------------------------ *
   * 13. Input binding (Multi-touch pinch-zoom, drag, keys, buttons)
   * ------------------------------------------------------------------ */
  function bindCanvas() {
    var cv = els.mapCanvas; if (!cv) return;
    cv.style.touchAction = 'none';
    try { ctx2d = cv.getContext('2d', { alpha: false }); } catch (e) { ctx2d = null; }
    var getPos = function (e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    var pointers = new Map();
    var pinch = { active: false, lastDist: 0, lastMidX: 0, lastMidY: 0, suppressTap: false };
    function pinchStats() {
      var vals = Array.from(pointers.values()), a = vals[0], b = vals[1];
      return { dist: Math.hypot(b.x - a.x, b.y - a.y), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
    }

    cv.addEventListener('pointerdown', function (e) {
      SoundFX.ensure(); app.camAnim = null;
      if (e.button === 1 || e.button === 2) e.preventDefault();
      var p = getPos(e); pointers.set(e.pointerId, { x: p[0], y: p[1] });
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      if (pointers.size >= 2) {
        var ps = pinchStats();
        pinch.active = true; pinch.suppressTap = true;
        pinch.lastDist = ps.dist; pinch.lastMidX = ps.midX; pinch.lastMidY = ps.midY;
        app.drag.down = false; app.drag.moved = false; app.drag.pointerId = null;
        app.hoverHex = null; app.hoverPetal = null; return;
      }
      app.drag.down = true; app.drag.button = e.button; app.drag.pointerId = e.pointerId; app.drag.pointerType = e.pointerType || 'mouse';
      app.drag.startX = p[0]; app.drag.startY = p[1]; app.drag.lastX = p[0]; app.drag.lastY = p[1]; app.drag.moved = false;
    });
    cv.addEventListener('pointermove', function (e) {
      var p = getPos(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: p[0], y: p[1] });
      if (pinch.active && pointers.size >= 2) {
        var ps = pinchStats();
        app.view.panX += ps.midX - pinch.lastMidX; app.view.panY += ps.midY - pinch.lastMidY;
        if (pinch.lastDist > 10 && ps.dist > 10) zoomBy(ps.dist / pinch.lastDist, ps.midX, ps.midY);
        pinch.lastDist = ps.dist; pinch.lastMidX = ps.midX; pinch.lastMidY = ps.midY;
        requestDraw(); return;
      }
      if (app.drag.down && e.pointerId === app.drag.pointerId) {
        var dx = p[0] - app.drag.lastX, dy = p[1] - app.drag.lastY;
        var thresh = app.drag.pointerType === 'touch' ? 9 : 6;
        if (!app.drag.moved && Math.hypot(p[0] - app.drag.startX, p[1] - app.drag.startY) > thresh) app.drag.moved = true;
        if (app.drag.moved) {
          var cl = clampPanFor(app.view.zoom, app.view.panX + dx, app.view.panY + dy);
          app.view.panX = cl[0]; app.view.panY = cl[1];
          app.hoverHex = null; app.hoverPetal = null;
          requestDraw();
        }
        app.drag.lastX = p[0]; app.drag.lastY = p[1];
      } else if (!pinch.active && e.pointerType !== 'touch') {
        var pt = hitTestFacingPetal(p[0], p[1]);
        if (pt) {
          if (!app.hoverPetal || app.hoverPetal.facing !== pt.facing || app.hoverPetal.kind !== pt.kind) requestDraw();
          app.hoverPetal = pt; app.hoverHex = null; cv.style.cursor = 'pointer';
        } else {
          if (app.hoverPetal) requestDraw();
          app.hoverPetal = null;
          var h = screenToHex(p[0], p[1]);
          var prevKey = app.hoverHex ? app.hoverHex.key : null;
          var nextKey = h ? h.key : null;
          if (prevKey !== nextKey) requestDraw();
          app.hoverHex = h ? { col: h.col, row: h.row, key: h.key } : null;
          cv.style.cursor = (h && app.engine && isHumanControl() && app.engine.state.phase !== 'GAME_OVER') ? 'pointer' : 'default';
        }
      }
    });
    var endDrag = function (e) {
      pointers.delete(e.pointerId);
      try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
      if (pinch.active || pinch.suppressTap) {
        if (pointers.size < 2) pinch.active = false;
        if (pointers.size === 0) pinch.suppressTap = false;
        app.drag.down = false; app.drag.moved = false; app.drag.pointerId = null; return;
      }
      if (!app.drag.down || e.pointerId !== app.drag.pointerId) return;
      var wasClick = (e.type === 'pointerup' && (e.button === 0 || e.pointerType === 'touch') && !app.drag.moved);
      var wasRight = (e.type === 'pointerup' && e.button === 2 && !app.drag.moved);
      app.drag.down = false; app.drag.button = -1; app.drag.pointerId = null;
      if (wasClick) {
        var p = getPos(e), pt = hitTestFacingPetal(p[0], p[1]);
        if (pt) { if (pt.kind === 'free') doFreeTurn(pt.delta); else if (pt.kind === 'inPlace') doTurnInPlace(pt.facing); }
        else { var h = screenToHex(p[0], p[1]); if (h) handleHexClick(h.col, h.row, p[0], p[1]); }
      } else if (wasRight && app.facingPickerOpen) {
        app.facingPickerOpen = false; app.hoverPetal = null; SoundFX.click(); renderAll();
      }
      app.drag.moved = false;
    };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('pointerleave', function () { if (!app.drag.down) { app.hoverHex = null; app.hoverPetal = null; } });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); var p = getPos(e); zoomBy(Math.exp(-e.deltaY * 0.0012), p[0], p[1]); }, { passive: false });
  }

  function onKeyDown(e) {
    var key = e.key;
    var modals = [els.menuModal, els.newGameModal, els.aidModal, els.rulebookModal, els.gameOverModal];
    if (key === 'Escape' || key === 'Esc') {
      var closed = false;
      modals.forEach(function (m) { if (m && m.classList.contains('is-open')) { closeModal(m); closed = true; } });
      if (closed) { e.preventDefault(); return; }
      if (app.ledgerOpen) { closeLedger(); e.preventDefault(); return; }
      if (app.facingPickerOpen) { app.facingPickerOpen = false; SoundFX.click(); renderAll(); e.preventDefault(); return; }
      if (app.selectedTargetId) { app.selectedTargetId = null; renderAll(); e.preventDefault(); return; }
      return;
    }
    if (app.titleOpen) return;
    var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (modals.some(function (m) { return m && m.classList.contains('is-open'); })) return;
    if (!app.engine || !isHumanControl()) return;
    var st = app.engine.state, phase = st.phase, k = key.length === 1 ? key.toLowerCase() : key;
    if (key === 'Tab') { e.preventDefault(); doNextUnit(); return; }
    if (k === 'z') { if (app.undoStack.length) { e.preventDefault(); doUndo(); } return; }
    if (phase === 'MAIN_MOVE' || phase === 'REACT_MOVE') {
      if (app.facingPickerOpen && k >= '1' && k <= '6') { e.preventDefault(); doTurnInPlace(parseInt(k, 10)); return; }
      if (k === 'w' || k === ' ' || k === 'arrowup') { e.preventDefault(); if (app.moveState) doStepForward(app.moveState.unitId); return; }
      if (k === 'q' || k === 'a') { e.preventDefault(); doFreeTurn(-1); return; }
      if (k === 'e' || k === 'd') { e.preventDefault(); doFreeTurn(1); return; }
      if (k === 't' && phase === 'MAIN_MOVE') { e.preventDefault(); if (app.moveState && app.moveState.canTorp) doFireTorpedo(app.moveState.unitId); return; }
      if (k === 'r') { e.preventDefault(); toggleFacingPicker(); return; }
    } else if (phase === 'MAIN_FIRE' || phase === 'REACT_FIRE') {
      if (k === ' ' || k === 'enter' || k === 'f') { e.preventDefault(); doExecuteFire(); return; }
    }
  }

  function toggleSound() {
    app.soundOn = !app.soundOn;
    SoundFX.click();
    renderAll();
    if (app.hasActiveBattle) saveBattle();
  }

  function bindUi() {
    var on = function (el, ev, fn) { if (el) el.addEventListener(ev, fn); };

    // Title screen
    on(els.btnTitleResume, 'click', function () { SoundFX.ensure(); SoundFX.telegraph(); resumeSavedBattle(); });
    on(els.btnTitleQuick, 'click', function () { SoundFX.ensure(); SoundFX.horn(); newGame(defaultConfig()); });
    on(els.btnTitleSetup, 'click', function () { SoundFX.ensure(); SoundFX.click(); syncNewGameForm(); openModal(els.newGameModal); });
    on(els.btnTitleRulebook, 'click', function () { SoundFX.ensure(); SoundFX.click(); openModal(els.rulebookModal); });
    on(els.btnTitleAid, 'click', function () { SoundFX.ensure(); SoundFX.click(); highlightLiveCrtColumn(); openModal(els.aidModal); });
    on(els.btnTitleSound, 'click', function () { toggleSound(); });

    // Top bar & map rail
    var hubLinks = document.querySelectorAll('a[href="../index.html"]');
    for (var hi = 0; hi < hubLinks.length; hi++) {
      on(hubLinks[hi], 'click', function () {
        if (app.hasActiveBattle && !app.titleOpen) saveBattle();
      });
    }
    on(els.btnMenu, 'click', function () { SoundFX.ensure(); SoundFX.click(); openModal(els.menuModal); });
    on(els.btnRulebook, 'click', function () { SoundFX.ensure(); SoundFX.click(); openModal(els.rulebookModal); });
    on(els.btnAid, 'click', function () { SoundFX.ensure(); SoundFX.click(); highlightLiveCrtColumn(); openModal(els.aidModal); });
    on(els.btnLedger, 'click', function () { SoundFX.ensure(); SoundFX.click(); openLedger(app.ledgerOpen ? null : 'units'); });
    on(els.btnSound, 'click', function () { toggleSound(); });
    on(els.btnZoomIn, 'click', function () { SoundFX.ensure(); zoomBy(1.26); SoundFX.click(); });
    on(els.btnZoomOut, 'click', function () { SoundFX.ensure(); zoomBy(1 / 1.26); SoundFX.click(); });
    on(els.btnResetView, 'click', function () { resetView(); SoundFX.click(); });
    on(els.btnToggleCoords, 'click', function () { app.showCoords = !app.showCoords; SoundFX.click(); renderAll(); });
    on(els.btnToggleArcs, 'click', function () { app.showArcs = !app.showArcs; SoundFX.click(); renderAll(); });
    on(els.diceToast, 'click', function () { hideToast(); });

    // Command Deck
    on(els.deckUnitCard, 'click', function () { SoundFX.ensure(); SoundFX.click(); openLedger('dossier'); });
    on(els.btnNextUnit, 'click', function () { SoundFX.ensure(); doNextUnit(); });
    on(els.btnUndo, 'click', function () { SoundFX.ensure(); doUndo(); });
    on(els.btnEndPhase, 'click', function () { SoundFX.ensure(); doEndPhase(); });

    // Setup / Zone / Move / Fire controls
    on(els.setupFacingGroup, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.face-btn') : null;
      if (!b || b.disabled || !app.engine || app.engine.state.phase !== 'SETUP') return;
      var f = parseInt(b.getAttribute('data-facing'), 10), side = getSetupFacingSide(app.engine.state);
      var r = tryCall(function () { return app.engine.setCustomFacing(side, f); });
      if (isOk(r)) { SoundFX.click(); renderAll(); } else toastText('无法设置朝向：' + reasonText(r));
    });
    on(els.btnUseRecommended, 'click', function () { SoundFX.ensure(); newGame(Object.assign({}, app.config, { setupMode: 'recommended', rules: Object.assign({}, app.config.rules) })); });
    on(els.btnFinishSetup, 'click', function () { SoundFX.ensure(); finishSetup(); });
    on(els.zoneButtons, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-edge]') : null;
      if (b && !b.disabled) { SoundFX.ensure(); chooseZone(b.getAttribute('data-edge')); }
    });
    on(els.facingPicker, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.face-btn') : null;
      if (b && !b.disabled) { SoundFX.ensure(); doTurnInPlace(parseInt(b.getAttribute('data-facing'), 10)); }
    });
    on(els.btnStepForward, 'click', function () { SoundFX.ensure(); if (app.moveState) doStepForward(app.moveState.unitId); });
    on(els.btnFreeLeft, 'click', function () { SoundFX.ensure(); doFreeTurn(-1); });
    on(els.btnFreeRight, 'click', function () { SoundFX.ensure(); doFreeTurn(1); });
    on(els.btnTurnInPlace, 'click', function () { SoundFX.ensure(); toggleFacingPicker(); });
    on(els.btnTorpedo, 'click', function () {
      SoundFX.ensure();
      if (app.moveState && app.moveState.canTorp) doFireTorpedo(app.moveState.unitId);
      else if (app.moveState) toastText('无法雷击：' + reasonText(tryCall(function () { return app.engine.canFireTorpedo(app.moveState.unitId); })));
    });
    on(els.btnToggleBoost, 'click', function () { if (app.fireState && app.fireState.boostOk && app.fireState.attackers.length) { app.useBoost = !app.useBoost; SoundFX.click(); renderAll(); } });
    on(els.btnExecuteFire, 'click', function () { SoundFX.ensure(); doExecuteFire(); });
    on(els.btnClearFire, 'click', function () { app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false; app.lastClickHex = null; SoundFX.click(); renderAll(); });

    // Military Ledger Drawer
    on(els.btnCloseLedger, 'click', function () { SoundFX.click(); closeLedger(); });
    on(els.ledgerBackdrop, 'click', function () { SoundFX.click(); closeLedger(); });
    on(els.ledgerTabs, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
      if (b) { SoundFX.click(); switchLedgerTab(b.getAttribute('data-tab')); }
    });
    on(els.tabUnits, 'click', function (e) {
      var li = e.target && e.target.closest ? e.target.closest('[data-unit-id]') : null;
      if (li) { SoundFX.ensure(); onRosterUnitClick(li.getAttribute('data-unit-id')); }
    });

    // Modals & Pause Menu
    on(els.btnMenuNewGame, 'click', function () { closeModal(els.menuModal); syncNewGameForm(); openModal(els.newGameModal); });
    on(els.btnMenuRulebook, 'click', function () { closeModal(els.menuModal); openModal(els.rulebookModal); });
    on(els.btnMenuAid, 'click', function () { closeModal(els.menuModal); highlightLiveCrtColumn(); openModal(els.aidModal); });
    on(els.btnAidToRulebook, 'click', function () { SoundFX.click(); closeModal(els.aidModal); openModal(els.rulebookModal); });
    on(els.btnRbToAid, 'click', function () { SoundFX.click(); closeModal(els.rulebookModal); highlightLiveCrtColumn(); openModal(els.aidModal); });
    on(els.btnMenuToTitle, 'click', function () { closeModal(els.menuModal); setTitleOpen(true); });
    on(els.btnStartGame, 'click', function () { SoundFX.ensure(); startGameFromModal(); });
    on(els.aidSubtabs, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-aid-tab]') : null;
      if (b) { SoundFX.click(); switchAidTab(b.getAttribute('data-aid-tab')); }
    });
    on(els.btnInspectBoard, 'click', function () { closeModal(els.gameOverModal); });
    on(els.btnGoTitle, 'click', function () { closeModal(els.gameOverModal); setTitleOpen(true); });
    on(els.btnPlayAgain, 'click', function () { SoundFX.ensure(); newGame(Object.assign({}, app.config, { rules: Object.assign({}, app.config.rules) })); });
    [els.menuModal, els.newGameModal, els.aidModal, els.rulebookModal, els.gameOverModal].forEach(function (m) {
      if (m) m.addEventListener('click', function (e) { if (e.target === m) closeModal(m); });
    });
    if (els.newGameModal) els.newGameModal.addEventListener('change', function (e) { if (e.target && e.target.name === 'mode') updateModalModeUi(); });
    document.addEventListener('click', function (e) {
      var closer = (e.target && e.target.closest) ? e.target.closest('[data-close-modal]') : null;
      if (!closer) return;
      [els.menuModal, els.newGameModal, els.aidModal, els.rulebookModal, els.gameOverModal].forEach(function (m) { if (m && m.contains(closer)) closeModal(m); });
    });
    window.addEventListener('resize', function () {
      var cl = clampPanFor(app.view.zoom, app.view.panX, app.view.panY);
      app.view.panX = cl[0]; app.view.panY = cl[1];
      requestDraw();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) requestDraw();
    });
    document.addEventListener('keydown', onKeyDown);

    // Expose tiny Android WebView back-button bridge (used by MainActivity when packaged!)
    window.JutlandAndroidBack = function () {
      var modals = [els.menuModal, els.newGameModal, els.aidModal, els.rulebookModal, els.gameOverModal];
      for (var i = 0; i < modals.length; i++) {
        if (modals[i] && modals[i].classList.contains('is-open')) { closeModal(modals[i]); return true; }
      }
      if (app.ledgerOpen) { closeLedger(); return true; }
      if (app.facingPickerOpen) { app.facingPickerOpen = false; renderAll(); return true; }
      if (!app.titleOpen) { openModal(els.menuModal); return true; }
      return false; // on Title Screen -> let Android close app
    };
  }

  /* ------------------------------------------------------------------ *
   * 14. Bootstrap & Smart Frame Scheduler (60fps active / 24fps idle / 0fps paused)
   * ------------------------------------------------------------------ */
  function rafLoop(now) {
    window.requestAnimationFrame(rafLoop);
    if (document.hidden || app.titleOpen || isBlockingModalOpen()) return;
    var fast = !!(app.dirty || app.camAnim || app.drag.down || app.effects.length || app.callouts.length);
    if (!fast && (now - app.lastDrawMs) < 42) return;
    app.dirty = false;
    app.lastDrawMs = now;
    try { draw(now); } catch (e) { if (!rafLoop._warned) { rafLoop._warned = true; console.error('[Jutland] draw error:', e); } }
  }

  function init() {
    cacheEls();
    SoundFX.preload();
    if (window.JutlandRulebook && window.JutlandRulebook.init) window.JutlandRulebook.init();
    bindCanvas();
    bindUi();
    switchLedgerTab('dossier');
    switchAidTab('crt');
    // Prepare background battle state quietly while showcasing the Commercial Wargame Title Screen
    newGame(defaultConfig(), { keepTitle: true });
    syncNewGameForm();
    updateTitleScreen();
    window.requestAnimationFrame(rafLoop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
