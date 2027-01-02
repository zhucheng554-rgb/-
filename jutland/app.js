/* ============================================================================
 * 困兽犹斗 · 日德兰海战 1916 — app.js
 * Vanilla JS IIFE · zero dependencies · works offline under file:// and GitHub Pages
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
   * 0. Shorthands & generic helpers
   * ------------------------------------------------------------------ */
  var $ = function (id) { return document.getElementById(id); };
  var SQ3 = Math.sqrt(3);
  var TAU = Math.PI * 2;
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
  var SIDE_COLOR = { DE: '#e3c06b', GB: '#ff7a7a' };
  var TYPE_LABEL = { capital: '主力舰', cruiser: '巡洋舰', destroyer: '驱逐舰' };
  var FACE_ZH = { 1: '北', 2: '东北', 3: '东南', 4: '南', 5: '西南', 6: '西北' };
  var EDGE_ZH = { top: '顶边', right: '右边', bottom: '底边', left: '左边' };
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
      plank0: '#071426', plank1: '#0a1c33', sea0: '#0f2440', sea1: '#173457',
      seaHi: 'rgba(52,112,178,0.20)', seaLo: 'rgba(9,28,58,0.12)',
      grid: 'rgba(227,192,107,0.20)', coast: 'rgba(227,192,107,0.66)', coastGlow: 'rgba(227,192,107,0.45)',
      coord: 'rgba(196,220,246,0.62)', plaque: '#081a30', plaqueBorder: 'rgba(227,192,107,0.60)', plaqueBorderSoft: 'rgba(227,192,107,0.26)', plaqueText: 'rgba(240,214,146,0.88)', plaqueSub: 'rgba(214,196,150,0.60)'
    },
    night: {
      plank0: '#02060d', plank1: '#040b16', sea0: '#07101f', sea1: '#0c1b33',
      seaHi: 'rgba(40,96,168,0.18)', seaLo: 'rgba(2,8,20,0.16)',
      grid: 'rgba(126,170,230,0.16)', coast: 'rgba(120,170,230,0.55)', coastGlow: 'rgba(90,150,230,0.65)',
      coord: 'rgba(150,190,240,0.55)', plaque: '#040c18', plaqueBorder: 'rgba(120,170,230,0.50)', plaqueBorderSoft: 'rgba(120,170,230,0.22)', plaqueText: 'rgba(160,200,255,0.82)', plaqueSub: 'rgba(140,175,225,0.55)'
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
   * 1. Cinematic 1916 Battleship & Naval Foley Engine (Web Audio)
   *    Physically modeled Friedlander shockwave + impulsive crackle roar
   * ------------------------------------------------------------------ */
  var SoundFX = {
    ctx: null,
    master: null,
    reverb: null,
    warmSat: null,
    whiteBuf: null,
    pinkBuf: null,
    brownBuf: null,
    cannonBuf: null,
    explosionBuf: null,
    splashBuf: null,
    torpedoBuf: null,
    torpedoHitBuf: null,
    ensure: function () {
      if (!app.soundOn) return null;
      try {
        if (!this.ctx) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
          this._initNodes(this.ctx);
        }
        if (this.ctx.state === 'suspended' && typeof window.AudioContext !== 'undefined' && (this.ctx instanceof window.AudioContext) && this.ctx.resume) {
          this.ctx.resume();
        }
        return this.ctx;
      } catch (e) { return null; }
    },
    // Physically modeled stereo 15-inch battleship gun discharge buffer (ZERO tonal sine "boop"!)
    _buildCannonBuffer: function (ctx) {
      var sr = ctx.sampleRate || 44100;
      var dur = 2.6;
      var len = Math.floor(sr * dur);
      var buf = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var out = buf.getChannelData(ch);
        var chDelay = ch === 0 ? 0 : Math.floor(0.0045 * sr); // subtle stereo deck offset
        var lpSub = 0, lpMid = 0, lpRoar = 0, lpCrack = 0, hpPrev = 0, hpOut = 0;
        var modNoise = 0, rumbleWalk = 0;
        // Deterministic-feel chaotic thunder reflections across ocean waves
        var echoes = [
          { t: 0.032 + ch * 0.005, g: 0.48 },
          { t: 0.088 + ch * 0.009, g: 0.34 },
          { t: 0.195 + ch * 0.014, g: 0.28 },
          { t: 0.360 + ch * 0.022, g: 0.22 },
          { t: 0.620 + ch * 0.031, g: 0.17 },
          { t: 0.980 + ch * 0.040, g: 0.12 }
        ];
        for (var i = 0; i < len; i++) {
          var idx = i - chDelay;
          if (idx < 0) { out[i] = 0; continue; }
          var t = idx / sr;
          var w = Math.random() * 2 - 1;
          // Heavy-tailed impulsive cordite crackle (real explosive air tear, NOT smooth static!)
          var crackle = (w >= 0 ? 1 : -1) * Math.pow(Math.abs(w), 1.65) * 2.2;
          // Slow stochastic rolling modulation (gives real thunder its organic billowing swells)
          modNoise = modNoise * 0.9985 + (Math.random() * 2 - 1) * 0.045;
          var swell = 0.72 + clamp(modNoise * 5.5, -0.35, 0.55);

          // 1) Friedlander blast N-wave shockfront (aperiodic positive spike -> deep rarefaction trough!)
          var tau = 0.019;
          var friedlander = 0;
          if (t < 0.14) {
            var u = t / tau;
            friedlander = (1 - u) * Math.exp(-u * 1.15) * (1 - Math.exp(-t * 1800));
          }

          // 2) Instantaneous supersonic muzzle rip & air shock crack (0..85ms)
          var envCrack = Math.exp(-t / 0.028) * (1 - Math.exp(-t * 2400));
          lpCrack += 0.55 * (crackle - lpCrack);
          var shockCrack = (crackle * 0.55 + lpCrack * 0.45) * envCrack * 1.45;

          // 3) Massive non-tonal chest-slamming sub-pressure concussion (0..550ms)
          rumbleWalk = rumbleWalk * 0.991 + w * 0.12;
          var envSub = Math.exp(-t / 0.24) * (1 - Math.exp(-t * 320));
          lpSub += (0.012 + 0.022 * Math.exp(-t / 0.09)) * ((w * 2.6 + rumbleWalk * 1.4) - lpSub);
          var subPressure = (friedlander * 0.92 + lpSub * 2.9 * envSub);

          // 4) Fiery propellant fireball expansion & cannon barrel roar (0..750ms)
          var envMid = Math.exp(-t / 0.26) * (1 - Math.exp(-t * 500));
          var alphaMid = 0.19 * Math.exp(-t / 0.18) + 0.022;
          lpMid += alphaMid * ((crackle * 0.75 + w * 0.55) - lpMid);
          var fireballRoar = lpMid * envMid * 2.35 * swell;

          // 5) Deep rolling North Sea thunder tail (40ms..2.5s)
          var envTail = Math.pow(Math.max(0, 1 - t / dur), 1.85) * (1 - Math.exp(-t * 22));
          var alphaTail = 0.055 * Math.exp(-t / 0.65) + 0.008;
          lpRoar += alphaTail * ((crackle * 0.45 + w * 0.75) - lpRoar);
          var seaThunder = lpRoar * envTail * 2.6 * swell;

          var raw = shockCrack * 0.72 + subPressure * 0.95 + fireballRoar * 0.85 + seaThunder * 0.80;
          // High-pass DC blocker at ~22 Hz so sub energy stays tight and clean
          hpOut = 0.9968 * (hpOut + raw - hpPrev);
          hpPrev = raw;
          out[i] = hpOut;
        }
        // Bake in subtle multi-path sea-wave & deck blast reflections
        var copy = new Float32Array(out);
        for (var e = 0; e < echoes.length; e++) {
          var off = Math.floor(echoes[e].t * sr);
          var gain = echoes[e].g;
          var eLp = 0;
          var eAlpha = 0.12 / (1 + e * 0.55);
          for (var k = off; k < len; k++) {
            eLp += eAlpha * (copy[k - off] - eLp);
            out[k] += eLp * gain;
          }
        }
        // Gentle warm saturation normalization so peak stays clean & huge
        var maxV = 0.001;
        for (var m = 0; m < len; m++) {
          out[m] = Math.tanh(out[m] * 0.82);
          var av = Math.abs(out[m]);
          if (av > maxV) maxV = av;
        }
        var norm = 0.94 / maxV;
        for (var n = 0; n < len; n++) out[n] *= norm;
      }
      return buf;
    },
    // Physically modeled armor-piercing detonation + shattering steel + ocean plume buffer
    _buildExplosionBuffer: function (ctx) {
      var sr = ctx.sampleRate || 44100;
      var dur = 2.4;
      var len = Math.floor(sr * dur);
      var buf = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var out = buf.getChannelData(ch);
        var lpSub = 0, lpMid = 0, lpWater = 0, hpPrev = 0, hpOut = 0, mod = 0;
        for (var i = 0; i < len; i++) {
          var t = i / sr;
          var w = Math.random() * 2 - 1;
          var crackle = (w >= 0 ? 1 : -1) * Math.pow(Math.abs(w), 1.8) * 2.5;
          mod = mod * 0.998 + (Math.random() * 2 - 1) * 0.05;
          var swell = 0.78 + clamp(mod * 5, -0.3, 0.45);
          // Metallic crunch / armor rupture burst (0..120ms)
          var envMetal = Math.exp(-t / 0.045) * (1 - Math.exp(-t * 1600));
          var metal = (crackle * 0.65 + Math.sin(t * 2400 + w * 4) * 0.14) * envMetal;
          // Deep hull explosion concussion (0..650ms)
          var u = t / 0.024;
          var shock = t < 0.16 ? (1 - u) * Math.exp(-u) * (1 - Math.exp(-t * 1200)) : 0;
          var envSub = Math.exp(-t / 0.34) * (1 - Math.exp(-t * 180));
          lpSub += (0.015 + 0.02 * Math.exp(-t / 0.12)) * (w * 3.0 - lpSub);
          // Fireball roar
          var envMid = Math.exp(-t / 0.38) * (1 - Math.exp(-t * 260));
          lpMid += (0.14 * Math.exp(-t / 0.25) + 0.014) * ((crackle * 0.7 + w * 0.6) - lpMid);
          // Towering 100-ft seawater column erupting & raining down (120ms..2.3s)
          var tw = Math.max(0, t - 0.12);
          var envW = tw > 0 ? Math.exp(-tw / 0.72) * (1 - Math.exp(-tw * 12)) : 0;
          lpWater += (0.18 * Math.exp(-tw / 0.6) + 0.04) * (w - lpWater);
          var raw = metal * 0.65 + (shock * 0.85 + lpSub * 2.8 * envSub) * 0.95 + lpMid * envMid * 2.1 * swell + lpWater * envW * 1.15;
          hpOut = 0.9968 * (hpOut + raw - hpPrev);
          hpPrev = raw;
          out[i] = Math.tanh(hpOut * 0.85);
        }
        var maxV = 0.001;
        for (var m = 0; m < len; m++) { var av = Math.abs(out[m]); if (av > maxV) maxV = av; }
        var norm = 0.92 / maxV;
        for (var n = 0; n < len; n++) out[n] *= norm;
      }
      return buf;
    },
    // Physically modeled heavy artillery near-miss water column splash buffer
    _buildSplashBuffer: function (ctx) {
      var sr = ctx.sampleRate || 44100;
      var dur = 1.65;
      var len = Math.floor(sr * dur);
      var buf = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var out = buf.getChannelData(ch);
        var lpThud = 0, lpSpray = 0, lpFoam = 0, hpPrev = 0, hpOut = 0;
        for (var i = 0; i < len; i++) {
          var t = i / sr;
          var w = Math.random() * 2 - 1;
          // Underwater shell plunge thump (0..180ms)
          var envT = Math.exp(-t / 0.085) * (1 - Math.exp(-t * 140));
          lpThud += 0.018 * (w * 3.5 - lpThud);
          // Towering eruption spray (15ms..1.5s)
          var envS = Math.exp(-t / 0.45) * (1 - Math.exp(-t * 32));
          lpSpray += (0.28 * Math.exp(-t / 0.35) + 0.05) * (w - lpSpray);
          // Falling water cascade (220ms..1.6s)
          var tf = Math.max(0, t - 0.18);
          var envF = tf > 0 ? Math.exp(-tf / 0.52) * (1 - Math.exp(-tf * 8)) : 0;
          lpFoam += 0.12 * (w - lpFoam);
          var raw = lpThud * envT * 2.2 + lpSpray * envS * 1.15 + lpFoam * envF * 0.95;
          hpOut = 0.996 * (hpOut + raw - hpPrev);
          hpPrev = raw;
          out[i] = Math.tanh(hpOut * 0.9);
        }
        var maxV = 0.001;
        for (var m = 0; m < len; m++) { var av = Math.abs(out[m]); if (av > maxV) maxV = av; }
        var norm = 0.72 / maxV;
        for (var n = 0; n < len; n++) out[n] *= norm;
      }
      return buf;
    },
    // Physically modeled 1916 destroyer deck torpedo launch: pneumatic blast -> sea plunge -> underwater cavitation wake
    _buildTorpedoBuffer: function (ctx) {
      var sr = ctx.sampleRate || 44100;
      var dur = 1.45;
      var len = Math.floor(sr * dur);
      var buf = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var out = buf.getChannelData(ch);
        var chOff = ch === 0 ? 0 : Math.floor(0.0025 * sr);
        var lpAir = 0, lpTube = 0, lpPlunge = 0, lpSpray = 0, lpWake = 0, lpSub = 0, hpPrev = 0, hpOut = 0;
        var ph1 = ch * 0.7, ph2 = ch * 1.1;
        for (var i = 0; i < len; i++) {
          var idx = i - chOff;
          if (idx < 0) { out[i] = 0; continue; }
          var t = idx / sr;
          var w = Math.random() * 2 - 1;
          var crackle = (w >= 0 ? 1 : -1) * Math.pow(Math.abs(w), 1.5) * 1.9;

          // 1) Compressed-air launch impulse ("KAA-PSSSSHH-THUNK!", 0..240ms)
          var envAir = Math.exp(-t / 0.085) * (1 - Math.exp(-t * 650));
          lpAir += (0.55 * Math.exp(-t / 0.14) + 0.10) * (w - lpAir);
          var airBlast = (w * 0.35 + lpAir * 0.65) * envAir * 1.15;
          // Heavy bronze-on-steel tube latch clank + recoil thump (non-tonal!)
          var uTube = t / 0.015;
          var tubeThud = t < 0.09 ? (1 - uTube) * Math.exp(-uTube * 1.3) * (1 - Math.exp(-t * 1400)) : 0;
          var envClank = Math.exp(-t / 0.022) * (1 - Math.exp(-t * 2200));
          lpTube += 0.25 * (crackle - lpTube);
          var tubeMech = tubeThud * 0.65 + lpTube * envClank * 0.55;

          // 2) 1.4-ton steel torpedo plunging into the North Sea (150..520ms)
          var tp = Math.max(0, t - 0.15);
          var plunge = 0;
          if (tp > 0) {
            var envPSub = Math.exp(-tp / 0.075) * (1 - Math.exp(-tp * 180));
            lpPlunge += 0.022 * (w * 3.4 - lpPlunge);
            var envPSpray = Math.exp(-tp / 0.19) * (1 - Math.exp(-tp * 48));
            lpSpray += (0.34 * Math.exp(-tp / 0.22) + 0.05) * (w - lpSpray);
            plunge = lpPlunge * envPSub * 2.1 + lpSpray * envPSpray * 1.25;
          }

          // 3) Underwater compressed-air engine & twin contra-rotating propeller bubble wake (280ms..1.42s)
          var tw = Math.max(0, t - 0.26);
          var wake = 0;
          if (tw > 0) {
            var envW = (1 - Math.exp(-tw * 11)) * Math.pow(Math.max(0, 1 - tw / (dur - 0.26)), 1.25);
            // Organic contra-rotating blade flutter (26 Hz + 39 Hz turbulent modulation — NO tonal whistle!)
            ph1 += (2 * Math.PI * (26 + 4 * Math.exp(-tw * 2.5))) / sr;
            ph2 += (2 * Math.PI * (41 - 3 * tw)) / sr;
            var cavMod = 0.62 + 0.24 * Math.sin(ph1) + 0.14 * Math.sin(ph2);
            lpWake += 0.11 * (w - lpWake);
            lpSub += 0.024 * (w * 2.8 - lpSub);
            // High-frequency fizzing bubble trail rushing underwater
            var bubbles = (w - lpWake) * 0.22 * (0.5 + 0.5 * Math.sin(ph2 * 1.7));
            wake = ((lpWake * 1.35 + lpSub * 0.95) * cavMod + bubbles) * envW * 0.85;
          }

          var raw = airBlast * 0.68 + tubeMech * 0.72 + plunge * 0.92 + wake * 0.82;
          hpOut = 0.996 * (hpOut + raw - hpPrev);
          hpPrev = raw;
          out[i] = Math.tanh(hpOut * 0.88);
        }
        var maxV = 0.001;
        for (var m = 0; m < len; m++) { var av = Math.abs(out[m]); if (av > maxV) maxV = av; }
        var norm = 0.84 / maxV;
        for (var n = 0; n < len; n++) out[n] *= norm;
      }
      return buf;
    },
    // Physically modeled underwater warship torpedo detonation: dark keel shock -> tearing hull steel -> boiler burst -> 150-ft ocean geyser
    _buildTorpedoHitBuffer: function (ctx) {
      var sr = ctx.sampleRate || 44100;
      var dur = 2.9;
      var len = Math.floor(sr * dur);
      var buf = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var out = buf.getChannelData(ch);
        var chOff = ch === 0 ? 0 : Math.floor(0.005 * sr);
        var lpKeel = 0, lpHull = 0, lpBlast = 0, lpDeluge = 0, hpPrev = 0, hpOut = 0, mod = 0;
        for (var i = 0; i < len; i++) {
          var idx = i - chOff;
          if (idx < 0) { out[i] = 0; continue; }
          var t = idx / sr;
          var w = Math.random() * 2 - 1;
          var crackle = (w >= 0 ? 1 : -1) * Math.pow(Math.abs(w), 1.85) * 2.6;
          mod = mod * 0.9982 + (Math.random() * 2 - 1) * 0.05;
          var swell = 0.78 + clamp(mod * 5.2, -0.32, 0.48);

          // 1) Underwater keel detonation shockwave (deeper, heavier than deck shell hit: 0..650ms)
          var u = t / 0.032;
          var keelShock = t < 0.22 ? (1 - u) * Math.exp(-u * 0.95) * (1 - Math.exp(-t * 950)) : 0;
          var envKeel = Math.exp(-t / 0.46) * (1 - Math.exp(-t * 160));
          lpKeel += (0.011 + 0.016 * Math.exp(-t / 0.14)) * (w * 3.4 - lpKeel);
          var deepBoom = keelShock * 0.95 + lpKeel * envKeel * 3.1;

          // 2) Violent warship hull steel tearing & buckling crunch (25..420ms)
          var th = Math.max(0, t - 0.02);
          var hullTear = 0;
          if (th > 0) {
            var envHull = Math.exp(-th / 0.14) * (1 - Math.exp(-th * 900));
            lpHull += (0.28 * Math.exp(-th / 0.18) + 0.04) * (crackle - lpHull);
            hullTear = (crackle * 0.45 + lpHull * 0.75) * envHull * 1.15;
          }

          // 3) Secondary compartment/boiler rupture fireball venting upward (110ms..1.4s)
          var tb = Math.max(0, t - 0.10);
          var blastVent = 0;
          if (tb > 0) {
            var envBlast = Math.exp(-tb / 0.42) * (1 - Math.exp(-tb * 70));
            lpBlast += (0.16 * Math.exp(-tb / 0.30) + 0.014) * ((crackle * 0.65 + w * 0.6) - lpBlast);
            blastVent = lpBlast * envBlast * 2.25 * swell;
          }

          // 4) Colossal 150-foot water column erupting & slamming back across the steel deck (180ms..2.85s)
          var tw = Math.max(0, t - 0.18);
          var deluge = 0;
          if (tw > 0) {
            var envW = Math.pow(Math.max(0, 1 - tw / (dur - 0.18)), 1.65) * (1 - Math.exp(-tw * 9));
            lpDeluge += (0.22 * Math.exp(-tw / 0.75) + 0.032) * (w - lpDeluge);
            deluge = lpDeluge * envW * 1.85 * swell;
          }

          var raw = deepBoom * 0.98 + hullTear * 0.72 + blastVent * 0.85 + deluge * 0.82;
          hpOut = 0.9968 * (hpOut + raw - hpPrev);
          hpPrev = raw;
          out[i] = Math.tanh(hpOut * 0.84);
        }
        var maxV = 0.001;
        for (var m = 0; m < len; m++) { var av = Math.abs(out[m]); if (av > maxV) maxV = av; }
        var norm = 0.94 / maxV;
        for (var n = 0; n < len; n++) out[n] *= norm;
      }
      return buf;
    },
    _initNodes: function (ctx) {
      var sr = ctx.sampleRate || 44100;
      var len = Math.floor(sr * 3.0);

      // 1) Stereo decorrelated noise buffers (White / Pink / Brown)
      var wb = ctx.createBuffer(2, len, sr);
      var pb = ctx.createBuffer(2, len, sr);
      var bb = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var wd = wb.getChannelData(ch);
        var pd = pb.getChannelData(ch);
        var bd = bb.getChannelData(ch);
        var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
        for (var i = 0; i < len; i++) {
          var w = Math.random() * 2 - 1;
          wd[i] = w;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          pd[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11, -1, 1);
          b6 = w * 0.115926;
          last = (last + 0.032 * w) / 1.032;
          bd[i] = clamp(last * 4.4, -1, 1);
        }
      }
      this.whiteBuf = wb;
      this.pinkBuf = pb;
      this.brownBuf = bb;

      // 2) Master cinema dynamics limiter bus (zero inter-sample clipping)
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 10;
      comp.ratio.value = 8;
      comp.attack.value = 0.0015;
      comp.release.value = 0.25;
      var outGain = ctx.createGain();
      outGain.gain.value = 0.84;
      comp.connect(outGain);
      outGain.connect(ctx.destination);
      this.master = comp;

      // 3) 2.5s Wide Stereo Open-Sea Impulse Response
      var irLen = Math.floor(sr * 2.5);
      var ir = ctx.createBuffer(2, irLen, sr);
      for (var rch = 0; rch < 2; rch++) {
        var cd = ir.getChannelData(rch);
        var lp = 0;
        for (var k = 0; k < irLen; k++) {
          var t = k / irLen;
          var env = Math.pow(1 - t, 2.4);
          var raw = (Math.random() * 2 - 1) * env;
          var alpha = 0.20 * Math.pow(1 - t, 1.4) + 0.024;
          lp += alpha * (raw - lp);
          cd[k] = lp * 1.85;
        }
      }
      var conv = ctx.createConvolver();
      conv.buffer = ir;
      var wetGain = ctx.createGain();
      wetGain.gain.value = 0.56;
      conv.connect(wetGain);
      wetGain.connect(comp);
      this.reverb = conv;

      // 4) Pre-bake physically modeled stereo battleship ordnance buffers!
      this.cannonBuf = this._buildCannonBuffer(ctx);
      this.explosionBuf = this._buildExplosionBuffer(ctx);
      this.splashBuf = this._buildSplashBuffer(ctx);
      this.torpedoBuf = this._buildTorpedoBuffer(ctx);
      this.torpedoHitBuf = this._buildTorpedoHitBuffer(ctx);
    },
    _noise: function (ctx, buf, start, dur, filterType, f0, f1, Q, peak, sendRev, useSat, atkSec) {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var offset = Math.random() * Math.max(0.05, buf.duration - dur - 0.06);
      var flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.Q.value = Q || 0.8;
      flt.frequency.setValueAtTime(Math.max(20, f0), start);
      if (f1 != null && f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
      var g = ctx.createGain();
      var atk = atkSec != null ? atkSec : Math.min(0.012, dur * 0.2);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(peak, start + Math.max(0.0015, atk));
      g.gain.exponentialRampToValueAtTime(0.0005, start + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.master || ctx.destination);
      if (sendRev && this.reverb) g.connect(this.reverb);
      src.start(start, offset, dur + 0.05);
    },
    _playSample: function (ctx, buf, start, gainVal, rate, sendRev) {
      if (!buf) return;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate || 1.0;
      var g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, start);
      src.connect(g);
      g.connect(this.master || ctx.destination);
      if (sendRev && this.reverb) g.connect(this.reverb);
      src.start(start);
    },
    // Dry oak war-table wooden counter tap
    click: function () {
      var ctx = this.ensure(); if (!ctx || !this.pinkBuf) return;
      try {
        var t = ctx.currentTime;
        this._noise(ctx, this.pinkBuf, t, 0.022, 'bandpass', 920, 620, 1.8, 0.14, false, false, 0.002);
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(88, t + 0.032);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.036);
        o.connect(g); g.connect(this.master || ctx.destination); o.start(t); o.stop(t + 0.04);
      } catch (e) {}
    },
    // Ocean bow-wash & subtle helm detent when sailing / turning
    steer: function () {
      var ctx = this.ensure(); if (!ctx || !this.pinkBuf) return;
      try {
        var t = ctx.currentTime;
        this._noise(ctx, this.pinkBuf, t, 0.24, 'bandpass', 360, 560, 0.7, 0.085, false, false, 0.018);
        this._noise(ctx, this.brownBuf, t + 0.02, 0.26, 'lowpass', 240, 140, 0.6, 0.06, false, false, 0.02);
        this._noise(ctx, this.pinkBuf, t, 0.016, 'bandpass', 1100, 800, 2.2, 0.065, false, false, 0.002);
      } catch (e) {}
    },
    // Authentic WWI bridge Chadburn brass telegraph bell
    telegraph: function () {
      var ctx = this.ensure(); if (!ctx || !this.pinkBuf) return;
      try {
        var t = ctx.currentTime;
        this._noise(ctx, this.pinkBuf, t, 0.025, 'bandpass', 1650, 950, 2.5, 0.10, false, false, 0.002);
        var base = 760;
        var partials = [[1.0, 0.075, 0.42], [2.756, 0.032, 0.24], [5.404, 0.014, 0.12]];
        var self = this;
        partials.forEach(function (p) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'sine'; o.frequency.setValueAtTime(base * p[0], t + 0.006);
          g.gain.setValueAtTime(0.0001, t + 0.006);
          g.gain.linearRampToValueAtTime(p[1], t + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0005, t + 0.006 + p[2]);
          o.connect(g); g.connect(self.master || ctx.destination);
          if (self.reverb) g.connect(self.reverb);
          o.start(t + 0.006); o.stop(t + 0.04 + p[2]);
        });
      } catch (e) {}
    },
    // Cinematic war-movie 15-inch battleship broadside (unified Friedlander shockwave + rolling thunder + incoming shell air-tear)
    cannon: function (opts) {
      var ctx = this.ensure(); if (!ctx || !this.cannonBuf) return;
      opts = opts || {};
      try {
        var t0 = ctx.currentTime;
        var heavy = opts.isHeavy !== false;
        var salvoCount = Math.max(1, Math.min(4, opts.salvoCount || 1));
        var dist = opts.dist != null ? opts.dist : 2;
        var baseRate = heavy ? 0.90 : 1.18;
        // Tight near-simultaneous twin-turret broadside wall of thunder (NO drum-roll!)
        this._playSample(ctx, this.cannonBuf, t0, heavy ? 0.92 : 0.72, baseRate * (0.97 + Math.random() * 0.05), true);
        this._playSample(ctx, this.cannonBuf, t0 + 0.028, heavy ? 0.68 : 0.52, baseRate * 0.91, true);
        if (heavy) {
          // Second heavy turret volley 135ms later for unmistakable dreadnought scale
          this._playSample(ctx, this.cannonBuf, t0 + 0.135, 0.76, baseRate * 0.84, true);
        }
        if (salvoCount >= 2) {
          // Concentrated multi-ship salvo reinforcement
          this._playSample(ctx, this.cannonBuf, t0 + 0.255, 0.72, baseRate * 0.94, true);
        }
        // Subtle heavy artillery shell ripping through cold North Sea air (for ranged shots)
        if (dist >= 1 && this.pinkBuf) {
          this._noise(ctx, this.pinkBuf, t0 + 0.22, 0.42, 'bandpass', heavy ? 1150 : 1450, heavy ? 310 : 440, 3.6, 0.13, true, false, 0.09);
        }
      } catch (e) {}
    },
    // Armor-piercing detonation + optional magazine catastrophe (ship sunk!)
    explosion: function (isDestroyed) {
      var ctx = this.ensure(); if (!ctx || !this.explosionBuf) return;
      try {
        var t = ctx.currentTime;
        this._playSample(ctx, this.explosionBuf, t, 0.92, 0.96 + Math.random() * 0.06, true);
        if (isDestroyed) {
          // Secondary deep magazine/boiler detonation
          this._playSample(ctx, this.explosionBuf, t + 0.24, 0.85, 0.74, true);
        }
      } catch (e) {}
    },
    // Near-miss giant ocean water-column splash
    splash: function () {
      var ctx = this.ensure(); if (!ctx || !this.splashBuf) return;
      try {
        var t = ctx.currentTime;
        this._playSample(ctx, this.splashBuf, t, 0.74, 0.94 + Math.random() * 0.10, true);
      } catch (e) {}
    },
    // Realistic 1916 destroyer torpedo tube pneumatic launch + sea plunge + underwater cavitation run
    torpedo: function () {
      var ctx = this.ensure(); if (!ctx || !this.torpedoBuf) return;
      try {
        var t = ctx.currentTime;
        this._playSample(ctx, this.torpedoBuf, t, 0.92, 0.97 + Math.random() * 0.06, true);
      } catch (e) {}
    },
    // Realistic underwater warship torpedo hull explosion (keel detonation + tearing steel + 150-ft water deluge)
    torpedoHit: function (isDestroyed) {
      var ctx = this.ensure(); if (!ctx || !this.torpedoHitBuf) return;
      try {
        var t = ctx.currentTime;
        this._playSample(ctx, this.torpedoHitBuf, t, 0.96, 0.95 + Math.random() * 0.07, true);
        if (isDestroyed && this.explosionBuf) {
          // Catastrophic magazine/boiler rupture when torpedo sinks the ship
          this._playSample(ctx, this.explosionBuf, t + 0.28, 0.86, 0.72, true);
        }
      } catch (e) {}
    },
    // Deep North Sea dreadnought steam foghorn echoing across water
    horn: function () {
      var ctx = this.ensure(); if (!ctx || !this.pinkBuf) return;
      try {
        var t = ctx.currentTime;
        var dst = this.master || ctx.destination;
        var freqs = [[65.41, 0.11], [66.15, 0.09], [98.0, 0.06], [130.81, 0.045]];
        var master = ctx.createGain();
        master.gain.setValueAtTime(0.0001, t);
        master.gain.linearRampToValueAtTime(0.85, t + 0.24);
        master.gain.setValueAtTime(0.85, t + 0.72);
        master.gain.exponentialRampToValueAtTime(0.0006, t + 1.45);
        var lp = ctx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(290, t); lp.Q.value = 1.4;
        lp.connect(master);
        master.connect(dst);
        if (this.reverb) master.connect(this.reverb);
        freqs.forEach(function (pair) {
          var o = ctx.createOscillator(), og = ctx.createGain();
          o.type = 'sawtooth'; o.frequency.setValueAtTime(pair[0], t);
          og.gain.value = pair[1];
          o.connect(og); og.connect(lp);
          o.start(t); o.stop(t + 1.5);
        });
        this._noise(ctx, this.pinkBuf, t + 0.04, 1.05, 'bandpass', 850, 520, 0.7, 0.028, true, false, 0.04);
      } catch (e) {}
    },
    // Stately low-brass documentary victory chord
    fanfare: function () {
      var ctx = this.ensure(); if (!ctx) return;
      try {
        var t = ctx.currentTime;
        var dst = this.master || ctx.destination;
        var chords = [
          { t: 0, dur: 0.75, notes: [146.83, 220.0, 293.66] },
          { t: 0.55, dur: 1.55, notes: [146.83, 220.0, 293.66, 369.99] }
        ];
        var self = this;
        chords.forEach(function (ch) {
          var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.8;
          var env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t + ch.t);
          env.gain.linearRampToValueAtTime(0.11, t + ch.t + 0.16);
          env.gain.exponentialRampToValueAtTime(0.0006, t + ch.t + ch.dur);
          lp.connect(env); env.connect(dst);
          if (self.reverb) env.connect(self.reverb);
          ch.notes.forEach(function (f) {
            var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t + ch.t);
            o.connect(lp); o.start(t + ch.t); o.stop(t + ch.t + ch.dur + 0.05);
          });
        });
      } catch (e) {}
    },
    // Solemn low-brass minor resolution
    defeat: function () {
      var ctx = this.ensure(); if (!ctx) return;
      try {
        var t = ctx.currentTime;
        var dst = this.master || ctx.destination;
        var chords = [
          { t: 0, dur: 0.8, notes: [146.83, 220.0, 261.63] },
          { t: 0.65, dur: 1.65, notes: [110.0, 164.81, 220.0, 261.63] }
        ];
        var self = this;
        chords.forEach(function (ch) {
          var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 460; lp.Q.value = 0.8;
          var env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t + ch.t);
          env.gain.linearRampToValueAtTime(0.10, t + ch.t + 0.18);
          env.gain.exponentialRampToValueAtTime(0.0006, t + ch.t + ch.dur);
          lp.connect(env); env.connect(dst);
          if (self.reverb) env.connect(self.reverb);
          ch.notes.forEach(function (f) {
            var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t + ch.t);
            o.connect(lp); o.start(t + ch.t); o.stop(t + ch.t + ch.dur + 0.05);
          });
        });
      } catch (e) {}
    }
  };

  /* ------------------------------------------------------------------ *
   * 2. App state
   * ------------------------------------------------------------------ */
  var app = {
    engine: null, ai: null,
    config: defaultConfig(),
    mode: 'ai', playerSide: 'DE', difficulty: 'commander', setupMode: 'recommended',
    selectedId: null, selectedAttackers: [], selectedTargetId: null, useBoost: false,
    facingPickerOpen: false, lastClickHex: null,
    undoStack: [], pendingEnd: false, pendingEndTimer: null,
    showCoords: true, showArcs: true, soundOn: true,
    view: { zoom: 1, panX: 0, panY: 0 },
    cssW: 0, cssH: 0, fit: 30,
    effects: [], callouts: [], hoverHex: null, hoverPetal: null,
    drag: { down: false, button: -1, pointerId: null, pointerType: 'mouse', startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false },
    sheetOpen: false, sheetView: 'dossier', lastMobLayout: null,
    gameToken: 0, aiTimer: null,
    lastKey: '', lastIsNight: false, lastLogSig: '',
    toastTimer: null, bannerTimer: null,
    moveState: null, fireState: null, hasEndWarnings: false,
    ui: {}
  };

  /* ------------------------------------------------------------------ *
   * 3. Geometry / view helpers
   * ------------------------------------------------------------------ */
  var validHexes = D.getAllValidHexes();
  var hexList = validHexes.map(function (h) { var p = D.hexToPixel(h.col, h.row, 1); return { col: h.col, row: h.row, key: D.hexKey(h.col, h.row), x: p.x, y: p.y }; });
  var hexByKey = {};
  hexList.forEach(function (h) { hexByKey[h.key] = h; });
  var CX = 10.5;
  var CY = (21.650635094610966 - 0.8660254037844386) / 2; // world-space map centre (odd-q flat-top)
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

  function isMobileLayout() { return window.innerWidth < 1024; }
  function isTouchUi() {
    return window.innerWidth < 1024 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }
  function viewCenterY() {
    var land = isMobileLayout() && app.cssH <= 500;
    return app.cssH / 2 - (land ? 22 : 0);
  }
  function fitScale() {
    var mob = isMobileLayout();
    var land = mob && app.cssH <= 500;
    var padX = mob ? 8 : 0;
    var padY = land ? 104 : (mob ? 76 : (app.cssH > 520 ? 104 : 64));
    var availW = Math.max(200, app.cssW - padX);
    var availH = Math.max(app.cssH * 0.66, app.cssH - padY);
    return Math.min(availW / (mob ? 24.2 : 24.6), availH / 23.6) * app.view.zoom;
  }
  function zoomBy(factor, anchorX, anchorY) {
    var ax = anchorX != null ? anchorX : app.cssW / 2;
    var ay = anchorY != null ? anchorY : viewCenterY();
    var oldZoom = app.view.zoom;
    var nz = clamp(oldZoom * factor, 0.8, 2.8);
    if (Math.abs(nz - oldZoom) < 0.0005) return;
    var sOld = fitScale(), cyBase = viewCenterY();
    var wx = CX + (ax - app.cssW / 2 - app.view.panX) / sOld;
    var wy = CY + (ay - cyBase - app.view.panY) / sOld;
    app.view.zoom = nz;
    var sNew = fitScale();
    app.view.panX = ax - app.cssW / 2 - (wx - CX) * sNew;
    app.view.panY = ay - cyBase - (wy - CY) * sNew;
  }
  function w2s(x, y) {
    var s = app.fit;
    return [app.cssW / 2 + app.view.panX + (x - CX) * s, viewCenterY() + app.view.panY + (y - CY) * s];
  }
  function s2w(sx, sy) {
    var s = app.fit || 1;
    return [CX + (sx - app.cssW / 2 - app.view.panX) / s, CY + (sy - viewCenterY() - app.view.panY) / s];
  }
  function hexCenter(col, row) {
    var p = D.hexToPixel(col, row, 1);
    return w2s(p.x, p.y);
  }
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

  /* ------------------------------------------------------------------ *
   * 4. Canvas primitives
   * ------------------------------------------------------------------ */
  var ctx2d = null;
  function hexPath(ctx, cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i;
      var x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function addHexSub(ctx, cx, cy, r) {
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i;
      var x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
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
  var FONT_SANS = '"Segoe UI","Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  var FONT_SERIF = 'Georgia,"Times New Roman","Noto Serif SC","Songti SC","SimSun",serif';

  /* ---- Generated realistic WWI art assets (local ./assets/*) ---- */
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
  (function preloadAssets() {
    if (typeof Image === 'undefined') return;
    for (var k in ASSETS) {
      if (!Object.prototype.hasOwnProperty.call(ASSETS, k)) continue;
      var im = new Image();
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
    var scale = Math.max(w / iw, h / ih);
    var dw = iw * scale, dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /* ------------------------------------------------------------------ *
   * 5. Canvas drawing
   * ------------------------------------------------------------------ */
  function draw(now) {
    var canvas = els.mapCanvas, ctx = ctx2d;
    if (!canvas || !ctx) return;
    var dpr = window.devicePixelRatio || 1;
    var parent = canvas.parentElement;
    var cw = canvas.clientWidth || (parent ? parent.clientWidth : 0) || 960;
    var ch = canvas.clientHeight || (parent ? parent.clientHeight : 0) || 640;
    cw = Math.max(1, Math.round(cw)); ch = Math.max(1, Math.round(ch));
    var bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (app.cssW !== cw || app.cssH !== ch || canvas.width !== bw || canvas.height !== bh) {
      app.cssW = cw; app.cssH = ch; canvas.width = bw; canvas.height = bh;
    }
    app.fit = fitScale();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    var eng = app.engine;
    if (!eng) { ctx.fillStyle = '#0a182b'; ctx.fillRect(0, 0, cw, ch); return; }
    var st = eng.state, night = !!st.isNight, P = night ? PAL.night : PAL.day, s = app.fit;
    drawBackdrop(ctx, cw, ch, night, P, now);
    drawSea(ctx, cw, ch, night, P, s, now);
    drawPlaque(ctx, s, P);
    drawWindRose(ctx, s, P, st, now);
    drawCoords(ctx, s, P, st);
    drawZones(ctx, s, st, P, now);
    drawMist(ctx, s, P, st, now);
    drawArcTints(ctx, s, P, st, now);
    drawMovePreview(ctx, s, st, now);
    drawFireOverlays(ctx, s, st, now);
    drawTokens(ctx, s, st, now);
    drawSelectionRings(ctx, s, st, now);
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
      ctx.save();
      drawImageCover(ctx, seaImg, 0, 0, cw, ch);
      ctx.fillStyle = night ? 'rgba(4,9,18,0.68)' : 'rgba(7,15,26,0.58)';
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    } else {
      var g = ctx.createLinearGradient(0, 0, cw, ch);
      g.addColorStop(0, P.plank0); g.addColorStop(1, P.plank1);
      ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    }
    if (night) {
      // subtle rotating searchlight cones
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var cones = [
        { x: cw * 0.08, y: -ch * 0.04, a: 0.72 + Math.sin(now / 5200) * 0.22, len: Math.max(cw, ch) * 1.05 },
        { x: cw * 0.96, y: ch * 1.04, a: -2.42 + Math.sin(now / 6100 + 1.7) * 0.20, len: Math.max(cw, ch) * 1.05 },
        { x: cw * 0.5, y: -ch * 0.1, a: 1.5 + Math.sin(now / 7400 + 0.6) * 0.16, len: Math.max(cw, ch) * 0.9 }
      ];
      for (var i = 0; i < cones.length; i++) {
        var c = cones[i], spread = 0.16;
        var rg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.len);
        rg.addColorStop(0, 'rgba(150,195,255,0.14)'); rg.addColorStop(0.45, 'rgba(120,170,240,0.06)'); rg.addColorStop(1, 'rgba(100,150,230,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.moveTo(c.x, c.y);
        ctx.arc(c.x, c.y, c.len, c.a - spread, c.a + spread); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawSea(ctx, cw, ch, night, P, s, now) {
    ctx.save();
    ctx.beginPath();
    var i, h, p, sx, sy;
    for (i = 0; i < hexList.length; i++) {
      h = hexList[i]; p = w2s(h.x, h.y); sx = p[0]; sy = p[1];
      if (sx < -s * 1.6 || sx > cw + s * 1.6 || sy < -s * 1.6 || sy > ch + s * 1.6) continue;
      addHexSub(ctx, sx, sy, s * 1.0);
    }
    var seaImg = getReadySprite(night ? 'sea_night' : 'sea_day');
    if (seaImg) {
      ctx.save();
      ctx.clip();
      var pTL = w2s(-1.2, -1.2), pBR = w2s(22.4, 22.8);
      drawImageCover(ctx, seaImg, pTL[0], pTL[1], pBR[0] - pTL[0], pBR[1] - pTL[1]);
      // subtle atmospheric tint to guarantee crisp tactical contrast
      ctx.fillStyle = night ? 'rgba(6,16,34,0.18)' : 'rgba(10,28,48,0.14)';
      ctx.fillRect(pTL[0], pTL[1], pBR[0] - pTL[0], pBR[1] - pTL[1]);
      ctx.restore();
    } else {
      var g = ctx.createLinearGradient(0, 0, cw, ch);
      g.addColorStop(0, P.sea0); g.addColorStop(0.55, P.sea1); g.addColorStop(1, P.sea0);
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.lineWidth = 1; ctx.strokeStyle = seaImg ? (night ? 'rgba(130,180,238,0.22)' : 'rgba(227,196,128,0.24)') : P.grid;
    for (i = 0; i < hexList.length; i++) {
      h = hexList[i]; p = w2s(h.x, h.y); sx = p[0]; sy = p[1];
      if (sx < -s * 1.6 || sx > cw + s * 1.6 || sy < -s * 1.6 || sy > ch + s * 1.6) continue;
      hexPath(ctx, sx, sy, s * 0.99);
      ctx.fillStyle = seaImg
        ? ((((h.col + h.row) & 1) === 0) ? 'rgba(255,255,255,0.024)' : 'rgba(0,0,0,0.03)')
        : ((((h.col + h.row) & 1) === 0) ? P.seaHi : P.seaLo);
      ctx.fill();
      ctx.stroke();
    }
    // subtle swell lines (deterministic, slight animation)
    ctx.lineWidth = 1; ctx.strokeStyle = night ? 'rgba(120,170,240,0.07)' : 'rgba(180,220,255,0.07)';
    for (i = 0; i < hexList.length; i += 3) {
      h = hexList[i]; p = w2s(h.x, h.y); sx = p[0]; sy = p[1];
      if (sx < -s || sx > cw + s || sy < -s || sy > ch + s) continue;
      var ph = Math.sin(now / 2600 + h.col * 0.7 + h.row * 0.45) * s * 0.06;
      ctx.beginPath(); ctx.moveTo(sx - s * 0.28, sy + s * 0.18 + ph); ctx.quadraticCurveTo(sx, sy + s * 0.06 + ph, sx + s * 0.28, sy + s * 0.18 + ph); ctx.stroke();
    }
    // coast frame
    if (BORDER_EDGES.length) {
      ctx.beginPath();
      for (i = 0; i < BORDER_EDGES.length; i++) {
        var e = BORDER_EDGES[i], a = w2s(e[0], e[1]), b = w2s(e[2], e[3]);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      ctx.strokeStyle = P.coast; ctx.lineWidth = Math.max(1.6, s * 0.055); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.shadowColor = P.coastGlow; ctx.shadowBlur = 8;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlaque(ctx, s, P) {
    var a = w2s(15.55, 17.42), b = w2s(21.95, 21.62);
    var x0 = a[0], y0 = a[1], w = b[0] - a[0], h = b[1] - a[1];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = s * 0.35; ctx.shadowOffsetY = s * 0.08;
    rr(ctx, x0, y0, w, h, s * 0.34); ctx.fillStyle = P.plaque; ctx.fill();
    ctx.restore();
    ctx.save();
    rr(ctx, x0, y0, w, h, s * 0.34); ctx.strokeStyle = P.plaqueBorder; ctx.lineWidth = Math.max(1.2, s * 0.045); ctx.stroke();
    rr(ctx, x0 + s * 0.14, y0 + s * 0.14, w - s * 0.28, h - s * 0.28, s * 0.22); ctx.strokeStyle = P.plaqueBorderSoft; ctx.lineWidth = 1; ctx.stroke();
    var cx = x0 + w / 2, cy = y0 + h / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var maxTextW = Math.max(24, w - s * 0.55);
    var fs = Math.max(7, s * 0.36);
    ctx.font = '700 ' + fs + 'px ' + FONT_SERIF;
    ctx.fillStyle = P.plaqueText;
    try { ctx.letterSpacing = s > 22 ? '1px' : '0px'; } catch (e) {}
    ctx.fillText('日德兰 1916 · JUTLAND', cx, cy - s * 0.26, maxTextW);
    try { ctx.letterSpacing = '0px'; } catch (e) {}
    var fs2 = Math.max(6, s * 0.18);
    ctx.font = '600 ' + fs2 + 'px ' + FONT_SERIF;
    ctx.fillStyle = P.plaqueSub;
    ctx.fillText('THE BEAST IN CAGE · 困兽犹斗', cx, cy + s * 0.36, maxTextW);
    ctx.strokeStyle = P.plaqueBorderSoft; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - w * 0.30, cy + s * 0.08); ctx.lineTo(cx + w * 0.30, cy + s * 0.08); ctx.stroke();
    ctx.restore();
  }

  function drawWindRose(ctx, s, P, st, now) {
    var hr = D.WIND_ROSE_HEX;
    var c = hexCenter(hr.col, hr.row), cx = c[0], cy = c[1];
    var R = s * 0.62;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = 'rgba(8,20,38,0.58)'; ctx.fill();
    ctx.strokeStyle = P.coast; ctx.lineWidth = Math.max(1, s * 0.035); ctx.stroke();
    // 6-point compass star (points along facings 1..6)
    ctx.beginPath();
    for (var k = 0; k < 12; k++) {
      var a = -Math.PI / 2 + k * Math.PI / 6;
      var rad = (k % 2 === 0) ? R * 0.86 : R * 0.30;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fillStyle = 'rgba(227,192,107,0.30)'; ctx.fill();
    ctx.strokeStyle = 'rgba(227,192,107,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    // live wind arrow
    var v = D.FACING_VECTORS[st.windDir] || [0, -1];
    var px = -v[1], py = v[0];
    var tailX = cx - v[0] * R * 0.46, tailY = cy - v[1] * R * 0.46;
    var headX = cx + v[0] * R * 0.74, headY = cy + v[1] * R * 0.74;
    ctx.shadowColor = 'rgba(255,210,110,0.85)'; ctx.shadowBlur = 8;
    ctx.strokeStyle = '#ffd66b'; ctx.lineWidth = Math.max(2, s * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(headX, headY); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(headX + v[0] * R * 0.16, headY + v[1] * R * 0.16);
    ctx.lineTo(headX + px * R * 0.26, headY + py * R * 0.26);
    ctx.lineTo(headX - px * R * 0.26, headY - py * R * 0.26);
    ctx.closePath(); ctx.fillStyle = '#ffd66b'; ctx.fill();
    ctx.restore();
  }

  function drawCoords(ctx, s, P, st) {
    if (!app.showCoords) return;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var fs = Math.max(8, s * 0.20);
    ctx.font = '600 ' + fs + 'px ' + FONT_SANS;
    ctx.fillStyle = P.coord;
    var coords = D.COORD_HEXES || [];
    for (var i = 0; i < coords.length; i++) {
      var c = coords[i];
      if (c.blocked || !hexByKey[c.key]) continue;
      var p = hexCenter(c.col, c.row);
      ctx.fillText('(' + c.x + ',' + c.y + ')', p[0], p[1] - s * 0.66);
    }
    // edge axis numbers 1..6
    var efs = Math.max(9, s * 0.26);
    ctx.font = '800 ' + efs + 'px ' + FONT_SANS;
    ctx.fillStyle = 'rgba(255,209,107,0.94)';
    for (var k = 1; k <= 6; k++) {
      var cands = ZONE_CAND_CACHE[k] || [];
      for (var j = 0; j < cands.length; j++) {
        var cd = cands[j];
        if (!cd || !cd.center || cd.k !== k) continue;
        var ct = cd.center;
        if (!D.isValidHex(ct.col, ct.row)) continue;
        var q = hexCenter(ct.col, ct.row), lx = q[0], ly = q[1];
        if (cd.edge === 'top') ly = q[1] - s * 1.14;
        else if (cd.edge === 'bottom') ly = q[1] + s * 1.14;
        else if (cd.edge === 'left') lx = q[0] - s * 1.10;
        else lx = q[0] + s * 1.10;
        ctx.globalAlpha = cd.selectable ? 1 : 0.40;
        ctx.fillText(String(k), lx, ly);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  function zoneKeys(zone) {
    if (!zone) return [];
    if (Array.isArray(zone.hexKeys)) return zone.hexKeys;
    if (Array.isArray(zone.hexes)) {
      return zone.hexes.map(function (h) { return typeof h === 'string' ? h : D.hexKey(h.col, h.row); });
    }
    return [];
  }
  function drawChevrons(ctx, sx, sy, dx, dy, size, count, color, now) {
    var px = -dy, py = dx;
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.6, size * 0.17); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var k = 0; k < count; k++) {
      var ph = ((now / 1100) + k / count) % 1;
      var off = (ph - 0.5) * size * 2.2;
      var alpha = Math.sin(ph * Math.PI);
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
    var o = opts || {};
    var keys = zoneKeys(zone);
    if (!keys.length) return;
    var now = o.now || 0;
    var pulse = o.pulse ? (0.62 + 0.38 * Math.sin(now / 330)) : 1;
    var fillA = (o.fill != null ? o.fill : 0.12) * pulse;
    var strokeA = (o.stroke != null ? o.stroke : 0.85) * (o.dim ? 0.7 : pulse);
    ctx.save();
    for (var i = 0; i < keys.length; i++) {
      var h = hexByKey[keys[i]];
      if (!h) continue;
      var p = w2s(h.x, h.y), sx = p[0], sy = p[1];
      hexPath(ctx, sx, sy, s * 0.93);
      ctx.fillStyle = 'rgba(' + style.rgb + ',' + fillA.toFixed(3) + ')'; ctx.fill();
      ctx.setLineDash([s * 0.22, s * 0.15]);
      ctx.lineDashOffset = -(now / 95) % 1000;
      ctx.strokeStyle = 'rgba(' + style.rgb + ',' + strokeA.toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.6, s * 0.055);
      ctx.stroke();
      ctx.setLineDash([]);
      if (o.chevrons && o.edge) {
        var dv = EDGE_VEC[o.edge] || [0, -1];
        drawChevrons(ctx, sx, sy, dv[0], dv[1], s * 0.24, o.chevrons, style.color, now);
      }
    }
    if (o.label && zone.center) {
      var ch = hexByKey[D.hexKey(zone.center.col, zone.center.row)];
      if (ch) {
        var q = w2s(ch.x, ch.y);
        var fs = Math.max(8.5, s * 0.23);
        ctx.font = '800 ' + fs + 'px ' + FONT_SANS;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var tw = ctx.measureText(o.label).width;
        var bw = tw + s * 0.24, bh = fs + s * 0.13;
        var lx = q[0], ly = q[1] + (o.labelDy != null ? o.labelDy : s * 0.66);
        rr(ctx, lx - bw / 2, ly - bh / 2, bw, bh, bh / 2);
        ctx.fillStyle = o.dim ? 'rgba(16,24,36,0.80)' : 'rgba(8,18,34,0.86)'; ctx.fill();
        ctx.strokeStyle = 'rgba(' + style.rgb + ',' + (o.dim ? 0.5 : 0.92) + ')'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = o.dim ? 'rgba(190,202,220,0.75)' : style.color;
        ctx.fillText(o.label, lx, ly + 0.5);
      }
    }
    ctx.restore();
  }
  function drawZones(ctx, s, st, P, now) {
    var human = isHumanControl();
    if (st.germanReinforceZone) drawZoneGroup(ctx, s, st.germanReinforceZone, ZONE_STYLE.germanReinforce, { now: now, label: '德军增援区', fill: 0.10, stroke: 0.72 });
    if (st.britishReinforceZone) drawZoneGroup(ctx, s, st.britishReinforceZone, ZONE_STYLE.britishReinforce, { now: now, label: '英军增援区', fill: 0.10, stroke: 0.72 });
    if (st.germanRetreatZone) drawZoneGroup(ctx, s, st.germanRetreatZone, ZONE_STYLE.germanRetreat, { now: now, label: '德军撤离区', fill: 0.12, stroke: 0.85, chevrons: 3, edge: st.germanRetreatZone.edge });
    var pz = st.pendingZoneChoice;
    if (st.phase === 'PREP_CHOOSE_ZONE' && pz && Array.isArray(pz.candidates)) {
      var style = ZONE_STYLE[pz.type] || ZONE_STYLE.germanReinforce;
      var hov = human && app.hoverHex ? app.hoverHex.key : null;
      for (var i = 0; i < pz.candidates.length; i++) {
        var c = pz.candidates[i];
        var isHover = !!(hov && c.hexKeys && c.hexKeys.indexOf(hov) >= 0);
        if (c.selectable) {
          drawZoneGroup(ctx, s, c, style, { now: now, pulse: true, fill: isHover ? 0.32 : 0.15, stroke: 1.0, label: (EDGE_ZH[c.edge] || c.edge) + ' ' + c.k + (c.clamped ? '（调整）' : ''), chevrons: pz.type === 'germanRetreat' ? 2 : 0, edge: c.edge });
        } else {
          drawZoneGroup(ctx, s, c, ZONE_DIM, { now: now, fill: 0.05, stroke: 0.45, dim: true, label: (EDGE_ZH[c.edge] || c.edge) + ' ✕' });
        }
      }
    }
  }

  function drawMist(ctx, s, P, st, now) {
    var markers = (st.mistMarkers || []).filter(function (m) { return m && D.isValidHex(m.col, m.row) && !D.isBlockedHex(m.col, m.row); });
    if (!markers.length) return;
    ctx.save();
    for (var i = 0; i < markers.length; i++) {
      var m = markers[i];
      var cells = [{ col: m.col, row: m.row }].concat(D.getAllNeighbors(m.col, m.row) || []);
      for (var j = 0; j < cells.length; j++) {
        var h = hexByKey[D.hexKey(cells[j].col, cells[j].row)];
        if (!h) continue;
        var p = w2s(h.x, h.y), sx = p[0], sy = p[1];
        var g = ctx.createRadialGradient(sx, sy, s * 0.1, sx, sy, s * 1.25);
        g.addColorStop(0, 'rgba(205,228,250,0.22)'); g.addColorStop(0.55, 'rgba(180,212,242,0.12)'); g.addColorStop(1, 'rgba(180,212,242,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, s * 1.25, 0, TAU); ctx.fill();
      }
      var c = hexCenter(m.col, m.row), cx = c[0], cy = c[1];
      ctx.save();
      ctx.lineWidth = Math.max(1.2, s * 0.035); ctx.strokeStyle = 'rgba(225,242,255,0.32)';
      for (var ring = 0; ring < 2; ring++) {
        var rad = s * (0.50 + ring * 0.24), rot = (now / 2400) * (ring ? -1 : 1) + ring * 1.2;
        ctx.beginPath(); ctx.arc(cx, cy, rad, rot, rot + Math.PI * 1.10); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, rad, rot + Math.PI, rot + Math.PI * 1.45); ctx.stroke();
      }
      ctx.restore();
      var txt = st.isNight ? '雾 -2' : '雾 -1';
      var fs = Math.max(8.5, s * 0.24);
      ctx.font = '800 ' + fs + 'px ' + FONT_SANS;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var tw = ctx.measureText(txt).width, bw = tw + s * 0.26, bh = fs + s * 0.15;
      rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, bh / 2);
      ctx.fillStyle = 'rgba(14,38,62,0.88)'; ctx.fill();
      ctx.strokeStyle = 'rgba(159,212,255,0.88)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#e6f5ff'; ctx.fillText(txt, cx, cy + 0.5);
    }
    ctx.restore();
  }

  function drawArcTints(ctx, s, P, st, now) {
    if (!app.showArcs) return;
    var sel = app.selectedId ? st.units[app.selectedId] : null;
    if (!sel || sel.status !== 'board' || !sel.facing || sel.type === 'destroyer' || sel.side !== st.activeSide) return;
    if (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') return; // fire overlays take over
    var range = Math.min(sel.maxRange || 0, st.isNight ? 2 : 99);
    if (range <= 0) return;
    var A = { col: sel.col, row: sel.row, facing: sel.facing };
    var a = hexCenter(sel.col, sel.row), ax = a[0], ay = a[1];
    ctx.save();
    for (var i = 0; i < hexList.length; i++) {
      var h = hexList[i];
      var dist = D.hexDist({ col: sel.col, row: sel.row }, { col: h.col, row: h.row });
      if (dist < 1 || dist > range) continue;
      var p = w2s(h.x, h.y), sx = p[0], sy = p[1];
      var arc = 'broadside';
      try { arc = D.getFiringArc(A, { col: h.col, row: h.row }); } catch (e) {}
      hexPath(ctx, sx, sy, s * 0.88);
      if (arc === 'broadside') {
        ctx.fillStyle = 'rgba(255,220,140,0.055)'; ctx.fill();
        ctx.strokeStyle = 'rgba(227,192,107,0.18)'; ctx.lineWidth = 1; ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255,120,90,0.075)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,130,100,0.34)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // bow-arc bearing lines (±30.5°)
    var v = D.FACING_VECTORS[sel.facing] || [0, -1];
    var base = Math.atan2(v[1], v[0]), half = 30.5 * Math.PI / 180, lenW = (range + 0.35) * SQ3;
    ctx.strokeStyle = 'rgba(255,165,115,0.36)'; ctx.lineWidth = 1.2; ctx.setLineDash([s * 0.15, s * 0.11]);
    for (var sgn = -1; sgn <= 1; sgn += 2) {
      var ang = base + sgn * half;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(ang) * lenW * s, ay + Math.sin(ang) * lenW * s); ctx.stroke();
    }
    ctx.restore();
  }

  function drawArrowChevron(ctx, x, y, dx, dy, size, color, alpha) {
    var px = -dy, py = dx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2.2, size * 0.30); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = color; ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x - dx * size * 0.55 + px * size * 0.62, y - dy * size * 0.55 + py * size * 0.62);
    ctx.lineTo(x + dx * size * 0.50, y + dy * size * 0.50);
    ctx.lineTo(x - dx * size * 0.55 - px * size * 0.62, y - dy * size * 0.55 - py * size * 0.62);
    ctx.stroke();
    ctx.restore();
  }
  function drawTorpedoMark(ctx, x, y, r, color, now) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.setLineDash([r * 0.32, r * 0.22]); ctx.lineDashOffset = -now / 50;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color; ctx.font = '800 ' + Math.max(8, r * 0.42) + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('雷击', 0, 1);
    ctx.restore();
  }

  function drawMovePreview(ctx, s, st, now) {
    var ms = app.moveState;
    if (!ms) return;
    var pulse = 0.72 + 0.28 * Math.sin(now / 280);
    var hovKey = (!app.hoverPetal && !app.facingPickerOpen && app.hoverHex) ? app.hoverHex.key : null;

    // 1) Reinforce zone free repositioning hexes (only when ship is currently inside its own reinforce zone)
    if (ms.repositionKeys && ms.repositionKeys.length) {
      for (var ri = 0; ri < ms.repositionKeys.length; ri++) {
        var rk = ms.repositionKeys[ri];
        var rhx = hexByKey[rk];
        if (!rhx) continue;
        var rp = w2s(rhx.x, rhx.y);
        var isRHov = hovKey === rk;
        hexPath(ctx, rp[0], rp[1], s * 0.87);
        ctx.fillStyle = isRHov ? 'rgba(95,224,160,0.34)' : 'rgba(95,224,160,0.14)';
        ctx.fill();
        ctx.strokeStyle = isRHov ? 'rgba(155,255,205,0.95)' : 'rgba(95,224,160,0.55)';
        ctx.lineWidth = isRHov ? Math.max(1.8, s * 0.05) : Math.max(1.1, s * 0.035);
        ctx.stroke();
      }
    }

    // 2) Scheme B: ONLY highlight the single legal forward hex directly ahead of the bow (zero distant misleading hexes!)
    if (ms.fwdHex) {
      var f = w2s(ms.fwdHex.x, ms.fwdHex.y), fx = f[0], fy = f[1];
      var v = D.FACING_VECTORS[ms.facing] || [0, -1];
      var isHov = hovKey === ms.fwdHex.key;
      var si = ms.stepInfo || {};

      if (ms.canTorp) {
        hexPath(ctx, fx, fy, s * 0.88);
        ctx.fillStyle = isHov ? 'rgba(255,205,70,0.34)' : ('rgba(255,196,60,' + (0.14 + 0.08 * pulse).toFixed(3) + ')');
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,220,110,0.95)';
        ctx.lineWidth = Math.max(1.8, s * 0.055);
        ctx.stroke();
        drawArrowChevron(ctx, fx, fy, v[0], v[1], s * 0.34, '#ffd66b', 0.55 + 0.35 * pulse);
        drawTorpedoMark(ctx, fx, fy, s * 0.54, '#ffd66b', now);
      } else if (ms.canStep && !ms.fwdHasFriend) {
        hexPath(ctx, fx, fy, s * 0.88);
        if (si.isRetreat) {
          ctx.fillStyle = isHov ? 'rgba(95,224,160,0.44)' : ('rgba(95,224,160,' + (0.20 + 0.10 * pulse).toFixed(3) + ')');
          ctx.fill();
          ctx.strokeStyle = 'rgba(130,248,196,0.96)';
        } else if (si.entersEnemy) {
          ctx.fillStyle = isHov ? 'rgba(255,95,95,0.40)' : ('rgba(255,90,95,' + (0.18 + 0.09 * pulse).toFixed(3) + ')');
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,140,140,0.95)';
        } else {
          ctx.fillStyle = isHov ? 'rgba(130,235,255,0.38)' : ('rgba(108,220,255,' + (0.16 + 0.09 * pulse).toFixed(3) + ')');
          ctx.fill();
          ctx.strokeStyle = isHov ? '#ffe28a' : 'rgba(155,235,255,0.90)';
        }
        ctx.lineWidth = isHov ? Math.max(2.2, s * 0.065) : Math.max(1.6, s * 0.048);
        ctx.stroke();

        var col = si.isRetreat ? '#7dffb5' : (si.entersEnemy ? '#ff9d8f' : (isHov ? '#ffe28a' : '#a8f0ff'));
        drawArrowChevron(ctx, fx, fy, v[0], v[1], s * 0.42, col, 0.72 + 0.28 * pulse);

        // Crisp inline step cost badge on the single forward hex (when not hovered)
        if (!isHov) {
          var badge = si.isRetreat ? '撤离 ' + si.cost + '移'
            : (si.entersEnemy ? '接舷 ' + si.cost + '移'
              : (si.leavesEnemy ? '离敌 2移'
                : (si.cost === 1.5 ? '雨雾 1.5移' : '前进 ' + si.cost + '移')));
          var fs = Math.max(8, s * 0.20);
          ctx.save();
          ctx.font = '800 ' + fs + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          var tw = ctx.measureText(badge).width, bh = fs + 5;
          rr(ctx, fx - tw / 2 - 5, fy + s * 0.44, tw + 10, bh, bh / 2);
          ctx.fillStyle = 'rgba(8,22,40,0.84)'; ctx.fill();
          ctx.strokeStyle = si.isRetreat ? 'rgba(130,248,196,0.75)' : (si.entersEnemy ? 'rgba(255,140,140,0.75)' : 'rgba(155,235,255,0.65)');
          ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = si.isRetreat ? '#b9ffe0' : (si.entersEnemy ? '#ffd8d0' : '#e0f7ff');
          ctx.fillText(badge, fx, fy + s * 0.44 + bh / 2 + 0.5);
          ctx.restore();
        }
      } else if (ms.canStep && ms.fwdHasFriend) {
        // Forward hex holds another friendly ship: dashed outline signals pass-through via W / 前进 button
        ctx.save();
        hexPath(ctx, fx, fy, s * 0.88);
        ctx.strokeStyle = 'rgba(155,235,255,0.70)';
        ctx.lineWidth = Math.max(1.4, s * 0.042);
        ctx.setLineDash([s * 0.16, s * 0.12]);
        ctx.lineDashOffset = -(now / 90);
        ctx.stroke();
        ctx.restore();
        drawArrowChevron(ctx, fx, fy, v[0], v[1], s * 0.34, '#8fe9ff', 0.45 + 0.25 * pulse);
      }
    }
  }

  function drawHoverCourse(ctx, s, st, now) {
    var ms = app.moveState;
    if (!ms || app.facingPickerOpen || app.hoverPetal) return;
    var hovKey = app.hoverHex ? app.hoverHex.key : null;
    if (!hovKey) return;

    // Hover pill for reinforce-zone free reposition
    if (ms.repositionKeys && ms.repositionKeys.indexOf(hovKey) >= 0) {
      var rhx = hexByKey[hovKey];
      if (rhx) {
        var rp = w2s(rhx.x, rhx.y);
        drawCoursePill(ctx, rp[0], rp[1] - s * 0.68, s, '点击重新编组 (0移)', 'rgba(10,36,26,0.94)', '#5fe0a0', '#b9ffe0');
      }
      return;
    }

    // Hover pill for the single legal forward hex (drawn above tokens so never occluded!)
    if (!ms.fwdHex || hovKey !== ms.fwdHex.key) return;
    var tp = w2s(ms.fwdHex.x, ms.fwdHex.y);
    if (ms.canTorp) {
      drawCoursePill(ctx, tp[0], tp[1] - s * 0.68, s, '🚀 点击发射鱼雷 (1移)', '#2a1c04', '#ffd66b', '#ffe6a6');
    } else if (ms.canStep && ms.fwdHasFriend) {
      drawCoursePill(ctx, tp[0], tp[1] - s * 0.68, s, '点击切换选该舰 · 按 W 借道通过', 'rgba(10,24,42,0.94)', '#8fe9ff', '#e0f7ff');
    } else if (ms.canStep) {
      var u = st.units[ms.unitId];
      var si = ms.stepInfo || {};
      var cost = si.cost != null ? si.cost : 1;
      var mpAfter = (si.isRetreat || si.entersEnemy) ? 0 : Math.round(Math.max(0, (u ? u.mp : 0) - cost) * 100) / 100;
      var reinforceExempt = !!(u && u.inReinforceZone && u.enteredReinforceTurn != null && st.turn <= u.enteredReinforceTurn + 1);
      var momRisk = st.phase === 'MAIN_MOVE' && !si.isRetreat && !reinforceExempt && mpAfter > 1;
      var tag, bg = 'rgba(10,20,34,0.94)', bd = '#e3c06b', fg = '#fff2cc';
      if (si.isRetreat) {
        tag = '⛵ 点击安全撤离 (耗 ' + cost + ' 移)';
        bg = 'rgba(10,36,26,0.94)'; bd = '#5fe0a0'; fg = '#b9ffe0';
      } else if (si.entersEnemy) {
        tag = '⚔ 点击接舷 (耗 ' + cost + ' 移 · 机动清零)';
        bg = 'rgba(48,14,18,0.94)'; bd = '#ff8a7a'; fg = '#ffd8d0';
      } else if (si.leavesEnemy) {
        tag = '点击脱离接舷 · 耗 2 移 · 剩 ' + mpAfter + (momRisk ? ' ⚠动量' : '');
      } else if (cost === 1.5) {
        tag = '🌫 驶入海雾 · 耗 1.5 移 · 剩 ' + mpAfter + (momRisk ? ' ⚠动量' : '');
      } else {
        tag = '点击前进 1 格 · 耗 1 移 · 剩 ' + mpAfter + (momRisk ? ' ⚠动量' : '');
      }
      if (momRisk && !si.isRetreat && !si.entersEnemy) {
        bg = 'rgba(44,28,8,0.94)'; bd = '#ffc857'; fg = '#ffe2a0';
      }
      drawCoursePill(ctx, tp[0], tp[1] - s * 0.68, s, tag, bg, bd, fg);
    }
  }

  function drawCoursePill(ctx, cx, cy, s, text, bg, bd, fg) {
    ctx.save();
    var fs = Math.max(9.5, Math.min(12.5, s * 0.28));
    ctx.font = '800 ' + fs + 'px ' + FONT_SANS;
    var tw = ctx.measureText(text).width;
    var pw = tw + 14, ph = fs + 8;
    var minX = pw / 2 + 8, maxX = Math.max(minX, (app.cssW || 800) - pw / 2 - 8);
    var px = clamp(cx, minX, maxX);
    var py = cy < ph / 2 + 8 ? cy + s * 1.36 : cy;
    rr(ctx, px - pw / 2, py - ph / 2, pw, ph, ph / 2);
    ctx.fillStyle = bg; ctx.fill();
    ctx.strokeStyle = bd; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, px, py + 0.5);
    ctx.restore();
  }

  /* ---- On-ship interactive facing petals (Scheme B) ---- */
  function getActivePetals(s) {
    var ms = app.moveState;
    if (!ms || !app.engine || !isHumanControl()) return [];
    var st = app.engine.state;
    var u = st.units[ms.unitId];
    if (!u || u.status !== 'board' || u.side !== st.activeSide) return [];
    var pos = getUnitScreenPos(u, st, s), cx = pos.x, cy = pos.y;
    var out = [];
    var touch = isTouchUi();
    var rDist = (app.facingPickerOpen
      ? Math.max(touch ? 34 : 28, s * (touch ? 1.38 : 1.15))
      : Math.max(touch ? 28 : 24, s * (touch ? 1.22 : 1.05))) * pos.scale;
    var hitR = Math.max(touch ? 15 : 14, s * (touch ? 0.40 : 0.36));

    if (app.facingPickerOpen) {
      // Full on-ship 6-way compass for in-place turn
      var facings = ms.inPlaceFacings || [];
      var cost = ms.inPlaceCost != null ? ms.inPlaceCost : (u.type === 'destroyer' ? 0 : 1);
      for (var i = 0; i < facings.length; i++) {
        var f = facings[i];
        var v = D.FACING_VECTORS[f] || [0, -1];
        out.push({
          kind: 'inPlace', facing: f, cost: cost,
          x: cx + v[0] * rDist, y: cy + v[1] * rDist, r: hitR,
          vx: v[0], vy: v[1],
          label: cost === 0 ? '免费' : cost + '移'
        });
      }
    } else if (u.pendingFreeTurn) {
      // Two glowing free ±60° petals right on the ship's port & starboard bow!
      var deltas = [-1, 1];
      for (var j = 0; j < deltas.length; j++) {
        var d = deltas[j];
        var f2 = ((u.facing - 1 + d + 6) % 6) + 1;
        var v2 = D.FACING_VECTORS[f2] || [0, -1];
        out.push({
          kind: 'free', delta: d, facing: f2, cost: 0,
          x: cx + v2[0] * rDist, y: cy + v2[1] * rDist, r: hitR,
          vx: v2[0], vy: v2[1],
          label: d < 0 ? '左舵' : '右舵'
        });
      }
    }
    return out;
  }

  function hitTestFacingPetal(sx, sy) {
    var petals = getActivePetals(app.fit || 30);
    var best = null, bestD = Infinity;
    var pad = isTouchUi() ? 1.28 : 1.12;
    for (var i = 0; i < petals.length; i++) {
      var pt = petals[i];
      var d = Math.hypot(sx - pt.x, sy - pt.y);
      if (d <= pt.r * pad && d < bestD) { bestD = d; best = pt; }
    }
    return best;
  }

  function drawFacingPetals(ctx, s, st, now) {
    var petals = getActivePetals(s);
    if (!petals.length) return;
    var pulse = 0.72 + 0.28 * Math.sin(now / 260);
    var hp = app.hoverPetal;
    for (var i = 0; i < petals.length; i++) {
      var pt = petals[i];
      var isHov = !!(hp && hp.kind === pt.kind && hp.facing === pt.facing);
      var isFree = pt.kind === 'free' || pt.cost === 0;
      var rad = pt.r * (isHov ? 1.12 : 1.0);
      ctx.save();
      ctx.shadowColor = isFree ? 'rgba(95,224,160,0.85)' : 'rgba(244,211,126,0.85)';
      ctx.shadowBlur = isHov ? 14 : 7;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, rad, 0, TAU);
      ctx.fillStyle = isHov
        ? (isFree ? 'rgba(32,126,86,0.96)' : 'rgba(130,96,34,0.96)')
        : (isFree ? 'rgba(14,62,44,0.90)' : 'rgba(32,26,14,0.88)');
      ctx.fill();
      ctx.lineWidth = isHov ? 2.2 : 1.5;
      ctx.strokeStyle = isFree
        ? ('rgba(130,255,200,' + (isHov ? 1 : (0.7 + 0.25 * pulse)).toFixed(3) + ')')
        : ('rgba(246,216,138,' + (isHov ? 1 : (0.7 + 0.25 * pulse)).toFixed(3) + ')');
      ctx.stroke();

      // Unmistakable elongated directional arrow inside petal (never suffers from equilateral triangle illusion!)
      var ang = Math.atan2(pt.vy, pt.vx);
      ctx.save();
      ctx.translate(pt.x, pt.y - rad * 0.28);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(rad * 0.40, 0);
      ctx.lineTo(-rad * 0.04, rad * 0.22);
      ctx.lineTo(-rad * 0.04, rad * 0.08);
      ctx.lineTo(-rad * 0.34, rad * 0.08);
      ctx.lineTo(-rad * 0.34, -rad * 0.08);
      ctx.lineTo(-rad * 0.04, -rad * 0.08);
      ctx.lineTo(-rad * 0.04, -rad * 0.22);
      ctx.closePath();
      ctx.fillStyle = isFree ? '#b9ffe0' : '#ffe6a6';
      ctx.fill();
      ctx.restore();

      // Tiny crisp label ('左舵'/'右舵'/'1移'/'免费') cleanly in lower half
      var fs = Math.max(7.5, Math.min(9.5, rad * 0.56));
      ctx.shadowBlur = 0;
      ctx.font = '800 ' + fs + 'px ' + FONT_SANS;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = isFree ? '#e0fff0' : '#fff3cc';
      ctx.fillText(pt.label, pt.x, pt.y + rad * 0.42);
      ctx.restore();
    }
  }

  function drawReticle(ctx, x, y, r, color, strong, now) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color; ctx.lineWidth = strong ? 2.2 : 1.5;
    ctx.setLineDash([r * 0.5, r * 0.32]); ctx.lineDashOffset = -(now / 450);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    var b = r * 0.88, l = r * 0.36;
    ctx.lineWidth = strong ? 2.8 : 1.9;
    var sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (var i = 0; i < 4; i++) {
      var ux = sgn[i][0], uy = sgn[i][1];
      ctx.beginPath(); ctx.moveTo(ux * b, uy * (b - l)); ctx.lineTo(ux * b, uy * b); ctx.lineTo(ux * (b - l), uy * b); ctx.stroke();
    }
    ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.moveTo(-r * 0.24, 0); ctx.lineTo(r * 0.24, 0); ctx.moveTo(0, -r * 0.24); ctx.lineTo(0, r * 0.24); ctx.stroke();
    ctx.restore();
  }
  function drawFireArc(ctx, ax, ay, tx, ty, s, primary, now) {
    var dx = tx - ax, dy = ty - ay, len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var cx = (ax + tx) / 2 + nx * len * 0.07, cy = (ay + ty) / 2 + ny * len * 0.07;
    ctx.save();
    var grad = ctx.createLinearGradient(ax, ay, tx, ty);
    grad.addColorStop(0, 'rgba(255,214,107,0.88)'); grad.addColorStop(1, 'rgba(255,90,80,0.92)');
    ctx.strokeStyle = grad; ctx.lineWidth = primary ? 2.8 : 1.8;
    ctx.shadowColor = 'rgba(255,150,80,0.85)'; ctx.shadowBlur = 10;
    ctx.setLineDash([s * 0.30, s * 0.20]); ctx.lineDashOffset = -(now / 42);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
    ctx.setLineDash([]);
    var ang = Math.atan2(ty - cy, tx - cx);
    ctx.translate(tx, ty); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(s * 0.15, 0); ctx.lineTo(-s * 0.08, s * 0.10); ctx.lineTo(-s * 0.08, -s * 0.10); ctx.closePath();
    ctx.fillStyle = 'rgba(255,110,90,0.96)'; ctx.fill();
    ctx.restore();
  }
  function drawFireOverlays(ctx, s, st, now) {
    var fs = app.fireState;
    if (!fs || !fs.mode) return;
    var i, id, u, pos;
    // eligible (unselected) attackers: faint dashed frame
    for (i = 0; i < fs.eligible.length; i++) {
      id = fs.eligible[i];
      if (fs.attackers.indexOf(id) >= 0) continue;
      u = st.units[id];
      if (!u || u.status !== 'board') continue;
      pos = getUnitScreenPos(u, st, s);
      var boxR = s * pos.scale * 0.64;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,236,180,0.78)'; ctx.lineWidth = Math.max(1.2, s * 0.04);
      ctx.setLineDash([s * 0.13, s * 0.11]); ctx.lineDashOffset = -(now / 170);
      rr(ctx, pos.x - boxR, pos.y - boxR, boxR * 2, boxR * 2, s * 0.2); ctx.stroke();
      ctx.restore();
    }
    // valid target hexes
    if (fs.attackers.length && fs.targets && fs.targets.length) {
      var drawn = {};
      for (i = 0; i < fs.targets.length; i++) {
        var t = fs.targets[i];
        if (drawn[t.key]) continue;
        drawn[t.key] = true;
        var hx = hexByKey[t.key];
        if (!hx) continue;
        var q = w2s(hx.x, hx.y);
        var isSel = !!(fs.targetId && t.ids.indexOf(fs.targetId) >= 0);
        hexPath(ctx, q[0], q[1], s * 0.88);
        ctx.fillStyle = isSel ? 'rgba(255,80,80,0.28)' : 'rgba(255,80,80,0.16)'; ctx.fill();
        ctx.strokeStyle = isSel ? 'rgba(255,130,115,0.95)' : 'rgba(255,115,105,0.68)'; ctx.lineWidth = Math.max(1.2, s * 0.035); ctx.stroke();
        // Draw target reticle directly on the enemy unit's position (works cleanly in same-hex melee too!)
        var repTarget = st.units[isSel ? fs.targetId : t.ids[0]];
        var rp = repTarget ? getUnitScreenPos(repTarget, st, s) : { x: q[0], y: q[1], scale: 1 };
        drawReticle(ctx, rp.x, rp.y, s * rp.scale * 0.64, isSel ? '#ff6b5e' : 'rgba(255,125,112,0.92)', isSel, now);
      }
    }
  }

  function drawFireArcs(ctx, s, st, now) {
    var fs = app.fireState;
    if (!fs || !fs.mode || !fs.attackers.length || !fs.targetId || !fs.preview || !fs.preview.ok) return;
    var tu = st.units[fs.targetId];
    if (!tu || tu.status !== 'board') return;
    var tp = getUnitScreenPos(tu, st, s);
    for (var i = 0; i < fs.attackers.length; i++) {
      var au = st.units[fs.attackers[i]];
      if (!au || au.status !== 'board') continue;
      var ap = getUnitScreenPos(au, st, s);
      drawFireArc(ctx, ap.x, ap.y, tp.x, tp.y, s, i === 0, now);
    }
  }

  function getUnitScreenPos(u, st, s) {
    if (!u || u.status !== 'board' || u.col == null || u.row == null) return { x: 0, y: 0, scale: 1, split: false };
    var c = hexCenter(u.col, u.row);
    var here = boardUnitsAt(st, u.col, u.row);
    var hasDE = false, hasGB = false;
    for (var i = 0; i < here.length; i++) {
      if (here[i].side === 'DE') hasDE = true;
      else if (here[i].side === 'GB') hasGB = true;
    }
    if (hasDE && hasGB) {
      var sign = u.side === 'DE' ? 1 : -1;
      return { x: c[0] + sign * s * 0.34, y: c[1] - sign * s * 0.14, scale: 0.80, split: true };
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

  function hullPath(ctx, L, W) {
    var hl = L / 2, hw = W / 2;
    ctx.beginPath();
    ctx.moveTo(hl, 0);
    ctx.quadraticCurveTo(hl * 0.55, -hw, 0, -hw);
    ctx.lineTo(-hl * 0.78, -hw * 0.92);
    ctx.quadraticCurveTo(-hl, -hw * 0.6, -hl, 0);
    ctx.quadraticCurveTo(-hl, hw * 0.6, -hl * 0.78, hw * 0.92);
    ctx.lineTo(0, hw);
    ctx.quadraticCurveTo(hl * 0.55, hw, hl, 0);
    ctx.closePath();
  }
  function drawShipSilhouette(ctx, u, ts, silCol, accCol) {
    if (u.type === 'capital') {
      var L = ts * 0.56, W = ts * 0.22, hl = L / 2;
      ctx.fillStyle = silCol; ctx.globalAlpha = 0.90;
      hullPath(ctx, L, W); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = accCol;
      // bridge
      ctx.fillRect(-ts * 0.05, -W * 0.34, ts * 0.10, W * 0.68);
      // fore & aft twin turrets with barrels
      var tx = [hl * 0.50, -hl * 0.52];
      for (var i = 0; i < 2; i++) {
        var dir = i === 0 ? 1 : -1;
        ctx.beginPath(); ctx.arc(tx[i], 0, ts * 0.068, 0, TAU); ctx.fill();
        ctx.strokeStyle = accCol; ctx.lineWidth = Math.max(1, ts * 0.026); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx[i], -ts * 0.020); ctx.lineTo(tx[i] + dir * ts * 0.15, -ts * 0.020);
        ctx.moveTo(tx[i], ts * 0.020); ctx.lineTo(tx[i] + dir * ts * 0.15, ts * 0.020);
        ctx.stroke();
      }
    } else if (u.type === 'cruiser') {
      var L2 = ts * 0.54, W2 = ts * 0.165, hl2 = L2 / 2;
      ctx.fillStyle = silCol; ctx.globalAlpha = 0.90;
      hullPath(ctx, L2, W2); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = accCol;
      ctx.beginPath(); ctx.arc(hl2 * 0.50, 0, ts * 0.055, 0, TAU); ctx.fill();
      ctx.strokeStyle = accCol; ctx.lineWidth = Math.max(1, ts * 0.024); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hl2 * 0.50, 0); ctx.lineTo(hl2 * 0.50 + ts * 0.13, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(-hl2 * 0.40, 0, ts * 0.036, 0, TAU); ctx.fill();
    } else {
      var L3 = ts * 0.62, W3 = ts * 0.105, hl3 = L3 / 2;
      ctx.fillStyle = silCol; ctx.globalAlpha = 0.92;
      hullPath(ctx, L3, W3); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = accCol;
      ctx.beginPath(); ctx.arc(hl3 * 0.20, 0, ts * 0.036, 0, TAU); ctx.fill();
      // wake / stern line
      ctx.strokeStyle = silCol; ctx.globalAlpha = 0.45; ctx.lineWidth = Math.max(1, ts * 0.03);
      ctx.beginPath(); ctx.moveTo(-hl3 - ts * 0.03, 0); ctx.lineTo(-hl3 - ts * 0.18, 0); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawToken(ctx, u, cx, cy, R, opts) {
    opts = opts || {};
    var DE = u.side === 'DE';
    var ts = R * 1.24, h = ts / 2;
    var sprite = getReadySprite(unitAssetKey(u));
    var v = D.FACING_VECTORS[u.facing] || [0, -1];
    var ang = Math.atan2(v[1], v[0]);

    ctx.save();

    if (opts.back) {
      // Stacked back plate
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
      rr(ctx, cx - h * 0.86, cy - h * 0.86, ts * 0.86, ts * 0.86, ts * 0.18);
      ctx.fillStyle = DE ? 'rgba(20,26,34,0.86)' : 'rgba(118,22,28,0.86)';
      ctx.fill();
      ctx.strokeStyle = DE ? 'rgba(227,192,107,0.7)' : 'rgba(247,232,208,0.7)';
      ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();
      return;
    }

    // 1. Tactical naval medallion under-plate (keeps faction instantly readable while showcasing the real ocean & ship!)
    var plateR = R * 0.72;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, plateR, 0, TAU);
    var pg = ctx.createRadialGradient(cx, cy - plateR * 0.25, plateR * 0.1, cx, cy, plateR);
    if (DE) {
      pg.addColorStop(0, 'rgba(34,43,56,0.68)');
      pg.addColorStop(0.75, 'rgba(14,19,27,0.78)');
      pg.addColorStop(1, 'rgba(10,14,20,0.88)');
    } else {
      pg.addColorStop(0, 'rgba(150,36,42,0.58)');
      pg.addColorStop(0.75, 'rgba(92,18,22,0.76)');
      pg.addColorStop(1, 'rgba(56,10,13,0.86)');
    }
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.lineWidth = Math.max(1.8, R * 0.068);
    ctx.strokeStyle = DE ? 'rgba(227,192,107,0.92)' : 'rgba(248,222,200,0.92)';
    ctx.stroke();
    // subtle inner ring
    ctx.beginPath();
    ctx.arc(cx, cy, plateR - Math.max(2.5, R * 0.09), 0, TAU);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = DE ? 'rgba(255,232,170,0.26)' : 'rgba(255,215,215,0.28)';
    ctx.stroke();
    ctx.restore();

    // 2. Subtle sea-foam wake & realistic top-down WWI warship sprite!
    ctx.save();
    ctx.translate(cx, cy - R * 0.02);
    ctx.rotate(ang);
    // Faint V-wake trailing astern
    var wakeL = R * 0.82;
    ctx.save();
    var wg = ctx.createLinearGradient(-R * 0.25, 0, -wakeL, 0);
    wg.addColorStop(0, 'rgba(210,238,255,0.34)');
    wg.addColorStop(1, 'rgba(210,238,255,0)');
    ctx.strokeStyle = wg;
    ctx.lineWidth = Math.max(1.2, R * 0.045);
    ctx.beginPath();
    ctx.moveTo(-R * 0.22, -R * 0.07); ctx.lineTo(-wakeL, -R * 0.24);
    ctx.moveTo(-R * 0.22, R * 0.07); ctx.lineTo(-wakeL, R * 0.24);
    ctx.stroke();
    ctx.restore();

    if (sprite) {
      var targetW = u.type === 'capital' ? R * 1.66 : (u.type === 'cruiser' ? R * 1.54 : R * 1.44);
      var aspect = sprite.naturalHeight / sprite.naturalWidth;
      var targetH = targetW * aspect;
      ctx.shadowColor = 'rgba(2,8,18,0.85)';
      ctx.shadowBlur = Math.max(4, R * 0.20);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1.5, R * 0.07);
      ctx.drawImage(sprite, -targetW / 2, -targetH / 2, targetW, targetH);
    } else {
      drawShipSilhouette(ctx, u, ts * 0.92, DE ? '#dfe6f0' : '#fff0d2', DE ? '#e3c06b' : '#ffe7bd');
    }
    ctx.restore();

    // 3. Sharp directional bow chevron right outside the ring
    var chevDist = plateR + R * 0.14;
    var tipX = cx + v[0] * (chevDist + R * 0.16), tipY = cy + v[1] * (chevDist + R * 0.16);
    var bpx = -v[1], bpy = v[0];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(cx + v[0] * (chevDist - R * 0.05) + bpx * R * 0.14, cy + v[1] * (chevDist - R * 0.05) + bpy * R * 0.14);
    ctx.lineTo(cx + v[0] * (chevDist + R * 0.02), cy + v[1] * (chevDist + R * 0.02));
    ctx.lineTo(cx + v[0] * (chevDist - R * 0.05) - bpx * R * 0.14, cy + v[1] * (chevDist - R * 0.05) - bpy * R * 0.14);
    ctx.closePath();
    ctx.fillStyle = DE ? '#f4d37e' : '#ffe5d4';
    ctx.fill();
    ctx.restore();

    // 4. Strength pips along the top rim
    var maxStr = Math.max(1, u.maxStr || 1), str = clamp(u.str || 0, 0, maxStr);
    var pr = Math.max(2.1, R * 0.068), gap = pr * 2.75, py = cy - plateR + R * 0.02;
    var pipBarW = maxStr * gap + pr * 1.4;
    rr(ctx, cx - pipBarW / 2, py - pr * 1.55, pipBarW, pr * 3.1, pr * 1.55);
    ctx.fillStyle = 'rgba(6,11,18,0.84)';
    ctx.fill();
    ctx.strokeStyle = DE ? 'rgba(227,192,107,0.55)' : 'rgba(247,210,200,0.55)';
    ctx.lineWidth = 0.8; ctx.stroke();
    for (var i = 0; i < maxStr; i++) {
      var px = cx + (i - (maxStr - 1) / 2) * gap;
      ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU);
      if (i < str) { ctx.fillStyle = DE ? '#ffd66b' : '#fff6e8'; ctx.fill(); }
      else { ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 1; ctx.stroke(); }
    }

    // 5. Status badges (top-left outside/edge of medallion)
    var badges = [];
    if (u.suppressed) badges.push({ t: '压', bg: '#e8a33d', fg: '#2a1700' });
    if (u.disrupted) badges.push({ t: '乱', bg: '#3fa9e0', fg: '#04202f' });
    if (u.inReinforceZone) badges.push({ t: '援', bg: '#2fae7a', fg: '#032015' });
    var bs = Math.max(11, R * 0.31);
    for (var b = 0; b < badges.length; b++) {
      var bx = cx - plateR - R * 0.08 + b * (bs + 2), by = cy - plateR - R * 0.04;
      rr(ctx, bx, by, bs, bs, bs * 0.25); ctx.fillStyle = badges[b].bg; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 0.9; ctx.stroke();
      ctx.fillStyle = badges[b].fg; ctx.font = '800 ' + (bs * 0.72) + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(badges[b].t, bx + bs / 2, by + bs / 2 + 0.5);
    }

    // 6. Sleek dark nameplate & stat pill along bottom edge (never hides ship hull!)
    var label = shortName(u);
    var st = tryCall(function () { return app.engine.getUnitStats(u); });
    var statTxt = (st && st.effAtk != null) ? (st.effAtk + '-' + st.effDef + '-' + st.effMainMove) : '';
    var pillTxt = label + (statTxt ? ' ' + statTxt : '');
    var nfs = Math.max(8, Math.min(11.5, R * 0.265));
    ctx.font = '800 ' + nfs + 'px ' + FONT_SANS;
    var tw = ctx.measureText(pillTxt).width;
    var pillW = Math.min(R * 1.74, tw + 10);
    var pillH = nfs + 5;
    var pillY = cy + plateR - pillH * 0.52;
    rr(ctx, cx - pillW / 2, pillY - pillH / 2, pillW, pillH, pillH * 0.44);
    ctx.fillStyle = DE ? 'rgba(12,16,24,0.90)' : 'rgba(72,13,17,0.92)';
    ctx.fill();
    ctx.strokeStyle = DE ? 'rgba(227,192,107,0.75)' : 'rgba(247,225,205,0.75)';
    ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = DE ? '#f7df9d' : '#fff6ea';
    ctx.fillText(pillTxt, cx, pillY + 0.5, pillW - 6);

    // 7. Spent checkmark (active side finished) OR already-targeted mark (enemy already fired upon this phase)
    var curSt = app.engine && app.engine.state;
    var isMovePh = curSt && (curSt.phase === 'MAIN_MOVE' || curSt.phase === 'REACT_MOVE');
    var isFirePh = curSt && (curSt.phase === 'MAIN_FIRE' || curSt.phase === 'REACT_FIRE');
    var canStillFreeAct = !!(u.pendingFreeTurn || (u.type === 'destroyer' && !u.usedInPlaceTurn));
    var spent = !!(curSt && u.side === curSt.activeSide && ((isFirePh && u.firedThisPhase) || (isMovePh && u.mp === 0 && !canStillFreeAct)));
    var alreadyShotAt = !!(curSt && isFirePh && u.side !== curSt.activeSide && u.targetedThisPhase);
    if (spent || alreadyShotAt) {
      var cr = Math.max(5.5, R * 0.16), ccx = cx + plateR * 0.78, ccy = cy - plateR * 0.68;
      ctx.beginPath(); ctx.arc(ccx, ccy, cr, 0, TAU);
      ctx.fillStyle = alreadyShotAt ? 'rgba(72,22,26,0.90)' : 'rgba(8,14,22,0.82)';
      ctx.fill();
      ctx.strokeStyle = alreadyShotAt ? 'rgba(255,155,145,0.72)' : 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = alreadyShotAt ? '#ffd4cf' : 'rgba(225,235,248,0.85)';
      ctx.font = '800 ' + (cr * 1.25) + 'px ' + FONT_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(alreadyShotAt ? '✕' : '✓', ccx, ccy + 0.5);
    }

    ctx.restore();
  }

  function drawTokens(ctx, s, st, now) {
    var map = unitsByHex(st), fs = app.fireState;
    function drawStackAt(order, cx, cy, R) {
      var frontId = null;
      if (fs && app.selectedTargetId && order.some(function (u) { return u.id === app.selectedTargetId; })) frontId = app.selectedTargetId;
      else if (app.selectedId && order.some(function (u) { return u.id === app.selectedId; })) frontId = app.selectedId;
      if (frontId) {
        for (var i = 0; i < order.length; i++) { if (order[i].id === frontId) { order.unshift(order.splice(i, 1)[0]); break; } }
      }
      var maxBacks = Math.min(order.length - 1, 3);
      for (var b = maxBacks; b >= 1; b--) {
        var off = b * R * 0.11;
        drawToken(ctx, order[b], cx + off, cy + off * 1.15, R, { back: true, now: now });
      }
      drawToken(ctx, order[0], cx, cy, R, { now: now });
      if (order.length > 1) {
        var txt = '×' + order.length, f = Math.max(8.5, R * 0.22);
        ctx.save();
        ctx.font = '800 ' + f + 'px ' + FONT_SANS;
        var tw = ctx.measureText(txt).width, bw = tw + R * 0.16, bh = f + R * 0.08;
        var bx = cx + R * 0.70 - bw, by = cy - R * 0.74;
        rr(ctx, bx, by, bw, bh, bh / 2);
        ctx.fillStyle = 'rgba(8,20,38,0.93)'; ctx.fill();
        ctx.strokeStyle = '#e3c06b'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#ffe6a6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(txt, bx + bw / 2, by + bh / 2 + 0.5);
        ctx.restore();
      }
    }
    for (var key in map) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
      var hx = hexByKey[key];
      if (!hx) continue;
      var p = w2s(hx.x, hx.y), cx = p[0], cy = p[1];
      var all = map[key].slice().sort(byId);
      var deList = all.filter(function (u) { return u.side === 'DE'; });
      var gbList = all.filter(function (u) { return u.side === 'GB'; });
      if (deList.length && gbList.length) {
        // Close-quarters melee hex: display BOTH sides cleanly side-by-side so neither hides the other!
        var splitR = s * 0.80;
        var deFront = st.activeSide === 'DE';
        if (deFront) {
          drawStackAt(gbList, cx - s * 0.34, cy + s * 0.14, splitR);
          drawStackAt(deList, cx + s * 0.34, cy - s * 0.14, splitR);
        } else {
          drawStackAt(deList, cx + s * 0.34, cy - s * 0.14, splitR);
          drawStackAt(gbList, cx - s * 0.34, cy + s * 0.14, splitR);
        }
        // Crisp melee clash badge at top of hex
        var mf = Math.max(8, s * 0.21);
        ctx.save();
        ctx.font = '800 ' + mf + 'px ' + FONT_SANS;
        var mtxt = '⚔接舷', mtw = ctx.measureText(mtxt).width, mbw = mtw + 10, mbh = mf + 5;
        rr(ctx, cx - mbw / 2, cy - s * 0.86, mbw, mbh, mbh / 2);
        ctx.fillStyle = 'rgba(64,14,18,0.92)'; ctx.fill();
        ctx.strokeStyle = '#ff9880'; ctx.lineWidth = 1.1; ctx.stroke();
        ctx.fillStyle = '#ffe5d8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(mtxt, cx, cy - s * 0.86 + mbh / 2 + 0.5);
        ctx.restore();
      } else {
        drawStackAt(all, cx, cy, s);
      }
    }
  }

  function drawSelectionRings(ctx, s, st, now) {
    var pulse = 0.6 + 0.4 * Math.sin(now / 240);
    function ring(u, color, width, glow, grow) {
      if (!u || u.status !== 'board') return;
      var pos = getUnitScreenPos(u, st, s), rad = s * pos.scale * (0.78 + (grow || 0));
      ctx.save();
      ctx.shadowColor = color; ctx.shadowBlur = glow; ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, rad, 0, TAU); ctx.stroke();
      // 4 crisp naval reticle ticks
      var tick = s * pos.scale * 0.10;
      for (var t = 0; t < 4; t++) {
        var a = t * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(pos.x + Math.cos(a) * (rad - tick * 0.35), pos.y + Math.sin(a) * (rad - tick * 0.35));
        ctx.lineTo(pos.x + Math.cos(a) * (rad + tick * 0.85), pos.y + Math.sin(a) * (rad + tick * 0.85));
        ctx.stroke();
      }
      ctx.restore();
    }
    var i;
    for (i = 0; i < app.selectedAttackers.length; i++) {
      var id = app.selectedAttackers[i];
      ring(st.units[id], i === app.selectedAttackers.length - 1 ? '#ffe08a' : 'rgba(255,224,138,0.82)', 2.6, 10 + 7 * pulse, 0);
    }
    if (app.selectedTargetId && app.fireState && app.fireState.preview && app.fireState.preview.ok) {
      var t = st.units[app.selectedTargetId];
      if (t) ring(t, 'rgba(255,92,82,' + (0.65 + 0.35 * pulse).toFixed(2) + ')', 3, 15, 0.02 * pulse);
    }
    var sel = app.selectedId ? st.units[app.selectedId] : null;
    if (sel && sel.status === 'board' && app.selectedAttackers.indexOf(sel.id) < 0 && sel.id !== app.selectedTargetId) {
      var inFire = !!(app.fireState && app.fireState.mode);
      if (!inFire || sel.side === st.activeSide) ring(sel, '#ffe08a', 2.6, 10 + 7 * pulse, 0);
    }
  }

  function drawHover(ctx, s, st, now) {
    if (!app.hoverHex || app.drag.moved || app.drag.down) return;
    if (!isHumanControl()) return;
    var h = hexByKey[app.hoverHex.key];
    if (!h) return;
    var p = w2s(h.x, h.y);
    ctx.save();
    hexPath(ctx, p[0], p[1], s * 0.955);
    ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }

  /* ---- effects & callouts ---- */
  function drawPolylinePoint(x0, y0, cx, cy, x1, y1, t) {
    var mt = 1 - t;
    return [mt * mt * x0 + 2 * mt * t * cx + t * t * x1, mt * mt * y0 + 2 * mt * t * cy + t * t * y1];
  }
  function drawSplashAt(ctx, s, x, y, p, big) {
    // p in 0..1
    var ease = 1 - Math.pow(1 - clamp(p, 0, 1), 2);
    ctx.save();
    // ring
    ctx.beginPath(); ctx.arc(x, y, s * (0.14 + 0.55 * ease), 0, TAU);
    ctx.strokeStyle = 'rgba(225,242,255,' + (0.85 * (1 - ease)).toFixed(3) + ')'; ctx.lineWidth = Math.max(1.5, s * 0.06 * (1 - 0.5 * ease)); ctx.stroke();
    if (big) {
      var rg = ctx.createRadialGradient(x, y, 0, x, y, s * (0.30 + 0.35 * ease));
      rg.addColorStop(0, 'rgba(255,240,190,' + (0.95 * (1 - ease)).toFixed(3) + ')');
      rg.addColorStop(0.4, 'rgba(255,150,60,' + (0.85 * (1 - ease)).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(200,50,20,0)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, s * (0.30 + 0.35 * ease), 0, TAU); ctx.fill();
      // debris rays
      ctx.strokeStyle = 'rgba(255,205,120,' + (0.8 * (1 - ease)).toFixed(3) + ')'; ctx.lineWidth = 1.6;
      for (var k = 0; k < 8; k++) {
        var a = k * Math.PI / 4 + 0.3, r0 = s * (0.12 + 0.55 * ease), r1 = r0 + s * 0.18 * (1 - ease) + 2;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); ctx.stroke();
      }
    } else {
      // water plume
      ctx.fillStyle = 'rgba(225,242,255,' + (0.7 * (1 - ease)).toFixed(3) + ')';
      for (var j = 0; j < 5; j++) {
        var ang = -Math.PI / 2 + (j - 2) * 0.34;
        var dist = s * 0.55 * ease;
        ctx.beginPath(); ctx.arc(x + Math.cos(ang) * dist, y + Math.sin(ang) * dist + s * 0.25 * ease * ease, s * 0.055 * (1 - ease * 0.6), 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawEffects(ctx, s, now) {
    for (var i = app.effects.length - 1; i >= 0; i--) {
      var e = app.effects[i];
      var t = (now - e.t0) / e.dur;
      if (t < 0) continue;
      if (e.type === 'wake') {
        if (t > 1) { app.effects.splice(i, 1); continue; }
        var wp = w2s(e.x, e.y);
        var ease = 1 - Math.pow(1 - t, 2);
        ctx.save();
        ctx.beginPath();
        ctx.arc(wp[0], wp[1], s * (0.28 + 0.56 * ease), 0, TAU);
        ctx.strokeStyle = 'rgba(205,235,255,' + (0.48 * (1 - ease)).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1.2, s * 0.05 * (1 - 0.6 * ease));
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (t > 1.4) { app.effects.splice(i, 1); continue; }
      var a = w2s(e.x0, e.y0), b = w2s(e.x1, e.y1);
      var ax = a[0], ay = a[1], bx = b[0], by = b[1];
      if (e.type === 'shell') {
        var dist = Math.hypot(bx - ax, by - ay);
        var lift = s * 0.55 + dist * 0.16;
        var mx = (ax + bx) / 2, my = (ay + by) / 2 - lift;
        var tp = clamp(t, 0, 1);
        ctx.save();
        // muzzle flash
        if (t < 0.24) {
          var mf = 1 - t / 0.24;
          var mg = ctx.createRadialGradient(ax, ay, 0, ax, ay, s * 0.42);
          mg.addColorStop(0, 'rgba(255,245,200,' + (0.95 * mf).toFixed(3) + ')'); mg.addColorStop(0.5, 'rgba(255,180,80,' + (0.7 * mf).toFixed(3) + ')'); mg.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(ax, ay, s * 0.42, 0, TAU); ctx.fill();
        }
        if (tp < 1) {
          var h1 = drawPolylinePoint(ax, ay, mx, my, bx, by, tp);
          var h0 = drawPolylinePoint(ax, ay, mx, my, bx, by, Math.max(0, tp - 0.16));
          ctx.strokeStyle = e.color || '#ffd66b'; ctx.lineWidth = Math.max(2, s * 0.075); ctx.lineCap = 'round';
          ctx.shadowColor = 'rgba(255,170,90,0.9)'; ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.moveTo(h0[0], h0[1]); ctx.lineTo(h1[0], h1[1]); ctx.stroke();
          ctx.beginPath(); ctx.arc(h1[0], h1[1], Math.max(2, s * 0.06), 0, TAU); ctx.fillStyle = '#fff3c4'; ctx.fill();
        } else {
          drawSplashAt(ctx, s, bx, by, (t - 1) / 0.4, !!e.big);
        }
        ctx.restore();
      } else if (e.type === 'torpedo') {
        var dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
        var nx = -dy / len, ny = dx / len;
        var cxm = (ax + bx) / 2 + nx * len * 0.10, cym = (ay + by) / 2 + ny * len * 0.10;
        ctx.save();
        if (t < 0.85) {
          var u = t / 0.85;
          var u0 = Math.max(0, u - 0.24);
          var pts = [];
          for (var k = 0; k <= 8; k++) pts.push(drawPolylinePoint(ax, ay, cxm, cym, bx, by, u0 + (u - u0) * k / 8));
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          for (var j = 1; j < pts.length; j++) {
            var al = (j / pts.length) * 0.85;
            ctx.strokeStyle = 'rgba(225,245,255,' + al.toFixed(3) + ')'; ctx.lineWidth = Math.max(1.5, s * 0.075 * (j / pts.length));
            ctx.beginPath(); ctx.moveTo(pts[j - 1][0], pts[j - 1][1]); ctx.lineTo(pts[j][0], pts[j][1]); ctx.stroke();
          }
          var head = pts[pts.length - 1];
          ctx.shadowColor = 'rgba(160,230,255,0.95)'; ctx.shadowBlur = 12;
          ctx.fillStyle = '#f2fbff'; ctx.beginPath(); ctx.arc(head[0], head[1], Math.max(2.2, s * 0.07), 0, TAU); ctx.fill();
        } else {
          var q = clamp((t - 0.85) / 0.25, 0, 1);
          drawSplashAt(ctx, s, bx, by, q, false);
          // spinning dashed ring
          var spin = (t - 0.85) / 0.55;
          ctx.save();
          ctx.translate(bx, by); ctx.rotate(spin * Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,214,107,' + (0.85 * (1 - clamp(spin, 0, 1))).toFixed(3) + ')'; ctx.lineWidth = 2;
          ctx.setLineDash([s * 0.16, s * 0.12]);
          ctx.beginPath(); ctx.arc(0, 0, s * (0.4 + 0.3 * clamp(spin, 0, 1)), 0, TAU); ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }
    }
  }
  function addCallout(col, row, text, color, delay) {
    var hx = hexByKey[D.hexKey(col, row)];
    if (!hx) return;
    var now = performance.now();
    var key = D.hexKey(col, row);
    var active = 0;
    for (var i = 0; i < app.callouts.length; i++) { var c = app.callouts[i]; if (c.key === key && now - c.t0 < c.dur) active++; }
    app.callouts.push({ key: key, x: hx.x, y: hx.y, text: text, color: color || '#ffe6a6', t0: now + (delay || 0), dur: 1750, off: Math.min(active, 4) });
  }
  function drawCallouts(ctx, s, now) {
    if (!app.callouts.length) return;
    for (var i = app.callouts.length - 1; i >= 0; i--) {
      var c = app.callouts[i];
      var t = (now - c.t0) / c.dur;
      if (t < 0) continue;
      if (t > 1) { app.callouts.splice(i, 1); continue; }
      var p = w2s(c.x, c.y);
      var ease = 1 - Math.pow(1 - t, 2.2);
      var y = p[1] - s * (0.20 + 1.05 * ease) - c.off * s * 0.36;
      var alpha = t < 0.10 ? t / 0.10 : (t > 0.68 ? Math.max(0, (1 - t) / 0.32) : 1);
      var fs = Math.max(11, s * 0.34);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 ' + fs + 'px ' + FONT_SANS;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3.5, fs * 0.28); ctx.strokeStyle = 'rgba(4,10,20,0.88)';
      ctx.strokeText(c.text, p[0], y);
      ctx.fillStyle = c.color; ctx.fillText(c.text, p[0], y);
      ctx.restore();
    }
  }

  function addShellEffect(x0, y0, x1, y1, delay, big) {
    app.effects.push({ type: 'shell', x0: x0, y0: y0, x1: x1, y1: y1, t0: performance.now() + (delay || 0), dur: 700, big: !!big, color: '#ffd66b' });
  }

  /* ------------------------------------------------------------------ *
   * 6. DOM element cache & shared state helpers
   * ------------------------------------------------------------------ */
  var els = {};
  var PHASE_SHORT = Object.assign({ PREP_CHOOSE_ZONE: '选择区域', PREP: '准备', END: '增援结算' }, D.PHASE_LABELS || {});

  function cacheEls() {
    [
      'turnBadge', 'dayNightBadge', 'windBadge', 'windArrow', 'windDirText', 'phaseBadge', 'scoreDe', 'scoreGb', 'scoreDiff', 'btnNewGame', 'btnAid', 'btnSound',
      'mapStage', 'mapCanvas', 'mapPrompt', 'btnZoomIn', 'btnZoomOut', 'btnResetView', 'btnToggleCoords', 'btnToggleArcs', 'nightBanner', 'diceToast', 'mobWarnStrip',
      'actionBar', 'setupBar', 'setupPrompt', 'setupFacingGroup', 'btnUseRecommended', 'btnFinishSetup',
      'zonePromptBar', 'zonePromptText', 'zoneButtons', 'moveControls', 'facingPicker', 'btnStepForward', 'btnFreeLeft', 'btnFreeRight', 'btnTurnInPlace', 'btnTorpedo',
      'fireControls', 'fireSummary', 'btnToggleBoost', 'btnExecuteFire', 'btnClearFire',
      'sheetBackdrop', 'sidePanel', 'sheetHead', 'sheetSeg', 'btnCloseSheet',
      'mobileBar', 'btnMobDossier', 'btnMobRoster', 'btnMobUndo', 'btnMobEndPhase', 'mobWarnDot', 'mobDossierLabel', 'mobDossierSub', 'mobRosterSub',
      'turnTrack', 'phaseDesc', 'phaseWarning', 'btnEndPhase', 'btnUndo', 'unitCard',
      'rosterTabs', 'rtabUnits', 'rtabReinforce', 'rtabLog', 'tabUnits', 'tabReinforce', 'tabLog', 'combatLog',
      'newGameModal', 'aidModal', 'gameOverModal', 'playerSideSelect', 'aiDiffSelect', 'setupModeSelect', 'btnStartGame',
      'goTitle', 'goSubtitle', 'goScoreTable', 'btnInspectBoard', 'btnPlayAgain'
    ].forEach(function (id) { els[id] = $(id); });
  }

  function syncSheetUi() {
    if (els.sidePanel) {
      els.sidePanel.classList.toggle('is-sheet-open', !!app.sheetOpen);
      els.sidePanel.setAttribute('data-sheet-view', app.sheetView || 'dossier');
    }
    if (els.sheetBackdrop) els.sheetBackdrop.hidden = !app.sheetOpen;
    if (els.sheetSeg) {
      var btns = els.sheetSeg.querySelectorAll('.sseg-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i].getAttribute('data-sheet-view') === app.sheetView);
      }
    }
    if (els.btnMobDossier) {
      var onD = !!(app.sheetOpen && app.sheetView === 'dossier');
      els.btnMobDossier.classList.toggle('is-active', onD);
      els.btnMobDossier.setAttribute('aria-expanded', onD ? 'true' : 'false');
    }
    if (els.btnMobRoster) {
      var onR = !!(app.sheetOpen && app.sheetView === 'roster');
      els.btnMobRoster.classList.toggle('is-active', onR);
      els.btnMobRoster.setAttribute('aria-expanded', onR ? 'true' : 'false');
    }
  }
  function openSheet(view) {
    if (app.sheetOpen && app.sheetView === view) { closeSheet(); return; }
    app.sheetView = view || 'dossier';
    app.sheetOpen = true;
    syncSheetUi();
  }
  function closeSheet() {
    if (!app.sheetOpen) return;
    app.sheetOpen = false;
    syncSheetUi();
  }
  function setSheetView(view) {
    app.sheetView = view || 'dossier';
    syncSheetUi();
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
      if (app.selectedTargetId) {
        var t = st.units[app.selectedTargetId];
        if (!t || t.status !== 'board' || t.side === st.activeSide) app.selectedTargetId = null;
      }
    }
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') app.lastClickHex = null;
    if (!(app.facingPickerOpen && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE'))) app.facingPickerOpen = false;
  }

  function addWakeEffect(col, row) {
    var hx = hexByKey[D.hexKey(col, row)];
    if (!hx) return;
    app.effects.push({ type: 'wake', x: hx.x, y: hx.y, t0: performance.now(), dur: 520 });
  }

  /* ------------------------------------------------------------------ *
   * 7. Derived UI models (Scheme B step-by-step compass & fire state)
   * ------------------------------------------------------------------ */
  function computeUiModels() {
    var st = app.engine.state, human = isHumanControl(), phase = st.phase, eng = app.engine;
    app.moveState = null; app.fireState = null;

    if ((phase === 'MAIN_MOVE' || phase === 'REACT_MOVE') && human) {
      var sel = app.selectedId ? st.units[app.selectedId] : null;
      if (sel && sel.status === 'board' && sel.side === st.activeSide) {
        var fwd = sel.facing ? D.getNeighbor(sel.col, sel.row, sel.facing) : null;
        var fwdKey = fwd ? D.hexKey(fwd.col, fwd.row) : null;
        var fwdHex = fwdKey ? hexByKey[fwdKey] : null;
        var fwdUnits = fwd ? boardUnitsAt(st, fwd.col, fwd.row) : [];
        var opts = tryCall(function () { return eng.getLegalMoveOptions(sel.id); }) || {};
        var stepInfo = opts.stepInfo || tryCall(function () { return eng.canStepForward(sel.id); }) || { ok: false };
        var canTorp = false;
        if (phase === 'MAIN_MOVE' && sel.type === 'destroyer') {
          var t = tryCall(function () { return eng.canFireTorpedo(sel.id); });
          canTorp = !!(t && t.ok);
        }
        var repositionKeys = [];
        if (sel.inReinforceZone) {
          var rzone = null;
          try { rzone = eng.getReinforceZone(sel.side); } catch (e) { rzone = null; }
          var selKey = D.hexKey(sel.col, sel.row);
          zoneKeys(rzone).forEach(function (zk) {
            if (zk === selKey) return;
            var zh = hexByKey[zk];
            if (zh && !boardUnitsAt(st, zh.col, zh.row).length) repositionKeys.push(zk);
          });
        }
        app.moveState = {
          unitId: sel.id,
          facing: sel.facing,
          fwdHex: fwdHex || null,
          fwdKey: fwdKey,
          canStep: !!stepInfo.ok,
          stepInfo: stepInfo,
          fwdHasEnemy: fwdUnits.some(function (u) { return u.side !== st.activeSide; }),
          fwdHasFriend: fwdUnits.some(function (u) { return u.side === st.activeSide; }),
          canTorp: canTorp,
          repositionKeys: repositionKeys,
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
      // valid targets = intersection of all selected attackers' target lists
      var targets = [];
      if (attackers.length) {
        var first = vtCache[attackers[0]] || getValidTargetsSafe(attackers[0], mode);
        var cnt = {};
        first.forEach(function (tid) { cnt[tid] = 1; });
        for (var a = 1; a < attackers.length; a++) {
          var other = vtCache[attackers[a]] || getValidTargetsSafe(attackers[a], mode);
          var set = {};
          other.forEach(function (tid) { set[tid] = 1; });
          for (var tid in cnt) { if (!set[tid]) delete cnt[tid]; }
        }
        var entryByKey = {};
        for (tid in cnt) {
          var tu = st.units[tid];
          if (!tu || tu.status !== 'board') continue;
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
   * 8. UI rendering
   * ------------------------------------------------------------------ */
  function renderAll() {
    if (!app.engine) return;
    var st = app.engine.state;
    var key = stateKey();
    if (key !== app.lastKey) { app.lastKey = key; onPhaseChanged(); }
    sanitize();
    computeUiModels();
    renderTopbar(st);
    renderTurnTrack(st);
    renderPhasePanel(st);
    renderActionBar(st);
    renderUnitCard(st);
    renderRoster(st);
    renderReinforceTab(st);
    renderLog(st);
    renderMobileBar(st);
    renderMapPrompt(st);
  }

  var MOB_PHASE_SHORT = {
    SETUP: '自定义部署',
    PREP_CHOOSE_ZONE: '选区',
    MAIN_MOVE: '主动移动',
    REACT_MOVE: '反应移动',
    REACT_FIRE: '反应炮击',
    MAIN_FIRE: '主炮击',
    CLEANUP: '清理',
    END_REINFORCE: '增援',
    GAME_OVER: '终局'
  };

  function renderTopbar(st) {
    var mob = isMobileLayout();
    document.body.classList.toggle('is-gb-turn', st.activeSide === 'GB');
    var phaseText = st.phase === 'PREP_CHOOSE_ZONE' ? '准备 · 选区' : (D.PHASE_LABELS[st.phase] || st.phase || '—');
    var phaseMob = MOB_PHASE_SHORT[st.phase] || phaseText;
    if (els.turnBadge) els.turnBadge.textContent = mob ? ('T' + st.turn + (st.isNight ? '🌙' : '☀')) : (st.turn + '/9 · ' + (st.halfTurn === 'FIRST' ? '先手' : '后手'));
    if (els.dayNightBadge) {
      els.dayNightBadge.textContent = st.isNight ? '🌙 夜战' : '☀ 白昼';
      var dnP = els.dayNightBadge.parentElement;
      if (dnP) dnP.classList.toggle('is-night', !!st.isNight);
    }
    if (els.windArrow) els.windArrow.style.transform = 'rotate(' + (((st.windDir || 1) - 1) * 60) + 'deg)';
    if (els.windDirText) els.windDirText.textContent = mob ? (FACE_ZH[st.windDir] || '—') : ((FACE_ZH[st.windDir] || '—') + '风 ' + (D.FACING_NAMES[st.windDir] || ''));
    if (els.phaseBadge) {
      if (mob) {
        var sideTag = st.activeSide ? (SIDE_NAME[st.activeSide].slice(0, 1) + '·') : '';
        els.phaseBadge.textContent = sideTag + phaseMob;
      } else {
        els.phaseBadge.textContent = (st.activeSide ? '[' + (SIDE_NAME[st.activeSide] || st.activeSide) + '] ' : '') + phaseText;
      }
    }
    var sc = st.score;
    try { var c = app.engine.computeScore(); if (c) sc = c; } catch (e) {}
    if (els.scoreDe) els.scoreDe.textContent = String(sc ? sc.deVP : 0);
    if (els.scoreGb) els.scoreGb.textContent = String(sc ? sc.gbVP : 0);
    if (els.scoreDiff) {
      var d = sc ? sc.diff : 0;
      els.scoreDiff.textContent = '差值 ' + signed(d);
      els.scoreDiff.style.color = d >= 3 ? '#ffd66b' : (d <= 2 && st.turn >= 2 ? '#9fe0ff' : '');
      els.scoreDiff.title = '德军净胜 ≥3 分德军胜；否则英军胜';
    }
    if (els.btnSound) {
      var sLbl = els.btnSound.querySelector('.top-lbl');
      if (sLbl) sLbl.textContent = app.soundOn ? '音效' : '静音';
      else els.btnSound.textContent = app.soundOn ? '音效' : '静音';
      els.btnSound.setAttribute('aria-pressed', app.soundOn ? 'true' : 'false');
      els.btnSound.title = app.soundOn ? '音效已开启，点击静音' : '音效已关闭，点击开启';
    }
    if (els.btnToggleCoords) { els.btnToggleCoords.classList.toggle('is-active', app.showCoords); els.btnToggleCoords.setAttribute('aria-pressed', app.showCoords ? 'true' : 'false'); }
    if (els.btnToggleArcs) { els.btnToggleArcs.classList.toggle('is-active', app.showArcs); els.btnToggleArcs.setAttribute('aria-pressed', app.showArcs ? 'true' : 'false'); }
  }

  function renderMobileBar(st) {
    var u = app.selectedId ? st.units[app.selectedId] : null;
    if (els.mobDossierLabel && els.mobDossierSub) {
      if (u) {
        var stats = tryCall(function () { return app.engine.getUnitStats(u); });
        var okS = !!(stats && stats.effAtk != null);
        els.mobDossierLabel.textContent = '⚓ ' + shortName(u) + ' ' + u.str + '/' + u.maxStr;
        if (u.status === 'board') {
          var flags = (u.suppressed ? ' 压' : '') + (u.disrupted ? ' 乱' : '');
          els.mobDossierSub.textContent = '移' + (u.mp != null ? u.mp : 0) + (okS ? (' · 攻' + stats.effAtk + ' 防' + stats.effDef) : '') + flags;
        } else {
          els.mobDossierSub.textContent = u.status === 'offboard' ? '待命增援' : (u.status === 'destroyed' ? '已击沉' : '已撤离');
        }
      } else {
        els.mobDossierLabel.textContent = '⚓ 作战档案';
        els.mobDossierSub.textContent = 'T' + st.turn + '/9 · 点船查详情';
      }
    }
    if (els.mobRosterSub) {
      var deAlive = 0, gbAlive = 0;
      for (var id in st.units) {
        if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
        var uu = st.units[id];
        if (uu.status === 'board') { if (uu.side === 'DE') deAlive++; else gbAlive++; }
      }
      els.mobRosterSub.textContent = '在场 德' + deAlive + ' · 英' + gbAlive;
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
      if (t === st.turn) cell.setAttribute('aria-current', 'true'); else cell.removeAttribute('aria-current');
      var holder = cell.querySelector('.tt-dots');
      if (!holder) { holder = document.createElement('span'); holder.className = 'tt-dots'; cell.appendChild(holder); }
      var dots = [];
      var mist = ttMist[t];
      if (Array.isArray(mist) ? mist.length > 0 : !!mist) dots.push({ cls: 'is-mist', color: '#7fd6ff', title: '海雾标记进入' });
      if (t === 2) dots.push({ cls: 'is-reinforce', color: '#f2c14e', title: '德军增援抵达判定' });
      if (t === gbStart) dots.push({ cls: 'is-reinforce', color: '#ff6b6b', title: '英军增援抵达判定' });
      if (t === 7) dots.push({ cls: 'is-retreat', color: '#5fe0a0', title: '德军撤离区开放' });
      var sig = dots.map(function (d) { return d.cls + ':' + d.title; }).join('|');
      if (holder.getAttribute('data-sig') !== sig) {
        holder.setAttribute('data-sig', sig);
        holder.innerHTML = dots.map(function (d) {
          return '<span class="tt-dot ' + d.cls + '" title="' + esc(d.title) + '" style="display:inline-block;width:6px;height:6px;border-radius:50%;margin:0 1px;background:' + d.color + ';box-shadow:0 0 4px ' + d.color + ';vertical-align:middle"></span>';
        }).join('');
      }
    }
  }

  function phaseDescText(st) {
    var side = SIDE_NAME[st.activeSide] || '当前方';
    switch (st.phase) {
      case 'SETUP': return '自定义部署：选择单位并点击绿色高亮六角格放置；全部就位后点击「完成部署」开始战斗。';
      case 'PREP_CHOOSE_ZONE': return '准备阶段：掷骰决定区域大小，点击地图上高亮的边或下方按钮选择增援/撤离区。';
      case 'MAIN_MOVE': return side + '主动移动：沿舰艏前进、原地转向或驱逐舰雷击。结束阶段时，在场且不在增援区、剩余机动 >1 的舰船将因动量损失 1 点实力。';
      case 'REACT_MOVE': return side + '反应移动：可沿舰艏前进或在原地转向（无动量惩罚、无雷击）。';
      case 'REACT_FIRE': return side + '反应射击：主力舰 1 对 1 射击；红格使驱逐舰混乱、主力舰/巡洋舰被压制，不会造成实力损伤。本阶段每艘敌舰仅可被选为目标一次（未命中亦同）。';
      case 'MAIN_FIRE': return side + '主射击：主力舰与巡洋舰可多舰集火；巡洋舰对主力舰火力减半，艏/艉射界火力减半。本阶段每艘敌舰仅可被选为目标一次（未命中亦同），想集火请一次性选齐再开火。';
      case 'CLEANUP': return '清理阶段：判定混乱恢复，并清除全场压制标记。';
      case 'END_REINFORCE': return '回合结束：增援抵达判定。';
      case 'GAME_OVER': return '战斗结束。';
      default: return '';
    }
  }
  function overdueInfo(st, v) {
    if (v == null) return { side: null, text: '' };
    if (typeof v === 'string') { var u = st.units[v]; return { side: u ? u.side : null, text: u ? unitLabel(u) : v }; }
    var u2 = st.units[v.unitId || v.id];
    return { side: v.side || (u2 && u2.side) || null, text: u2 ? unitLabel(u2) : (v.name || v.unitId || v.id || '未知') };
  }
  function renderPhasePanel(st) {
    var human = isHumanControl(), hasWarn = false, warnLines = [];
    if (els.phaseDesc) els.phaseDesc.textContent = phaseDescText(st);
    if (human && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE')) {
      var w = null;
      try { w = app.engine.getPhaseWarnings(); } catch (e) {}
      if (w) {
        var mom = (w.momentumRisk || []).filter(function (id) { var u = st.units[id]; return u && u.side === st.activeSide && !u.inReinforceZone; });
        if (mom.length) warnLines.push('⚠ 结束移动将受动量惩罚（−1 实力）：' + mom.map(function (id) { return unitLabel(st.units[id]); }).join('、'));
        var stk = (w.stackingViolations || []).filter(function (v) { return v && v.side === st.activeSide; });
        if (stk.length) warnLines.push('⚠ 同格堆叠违规（超限舰船被移除）：' + stk.map(function (v) {
          var ids = v.unitIds || [];
          var names = ids.map(function (id) { return st.units[id] ? shortName(st.units[id]) : id; }).join('+');
          return (names || '未知') + ' @(' + String(v.hexKey || '').replace(',', ', ') + ')';
        }).join('；'));
        var ov = [];
        (w.reinforceExitOverdue || []).forEach(function (v) { var info = overdueInfo(st, v); if (info.side === st.activeSide) ov.push(info.text); });
        if (ov.length) warnLines.push('⚠ 增援区逾期未离开：' + ov.join('、'));
      }
    }
    hasWarn = warnLines.length > 0;
    app.hasEndWarnings = hasWarn;
    if (els.phaseWarning) {
      els.phaseWarning.hidden = !hasWarn;
      if (hasWarn) els.phaseWarning.innerHTML = warnLines.join('<br>');
      else els.phaseWarning.innerHTML = '';
    }
    if (els.mobWarnStrip) {
      els.mobWarnStrip.hidden = !hasWarn;
      els.mobWarnStrip.textContent = hasWarn ? warnLines.join(' · ') : '';
    }
    if (els.mobWarnDot) els.mobWarnDot.hidden = !hasWarn;
    if (!hasWarn && app.pendingEnd) { app.pendingEnd = false; if (app.pendingEndTimer) { clearTimeout(app.pendingEndTimer); app.pendingEndTimer = null; } }
    var canEnd = human && ['MAIN_MOVE', 'REACT_MOVE', 'REACT_FIRE', 'MAIN_FIRE'].indexOf(st.phase) >= 0;
    var label = '结束阶段';
    var mobLabel = '结束阶段 →';
    if (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE') { label = '结束移动阶段'; mobLabel = '结束移动 →'; }
    else if (st.phase === 'REACT_FIRE' || st.phase === 'MAIN_FIRE') { label = '结束射击阶段'; mobLabel = '结束射击 →'; }
    if (els.btnEndPhase) {
      els.btnEndPhase.disabled = !canEnd;
      els.btnEndPhase.textContent = app.pendingEnd ? '⚠ 再点一次确认结束' : label;
      els.btnEndPhase.title = hasWarn ? '仍有舰队将受动量/堆叠惩罚：需要连续点击两次确认' : '结束当前阶段';
      els.btnEndPhase.classList.toggle('is-confirming', !!app.pendingEnd);
    }
    if (els.btnMobEndPhase) {
      els.btnMobEndPhase.disabled = !canEnd;
      els.btnMobEndPhase.textContent = app.pendingEnd ? '⚠ 再点确认' : mobLabel;
      els.btnMobEndPhase.classList.toggle('is-confirming', !!app.pendingEnd);
    }
    var canUndo = human && app.undoStack.length > 0 && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE');
    if (els.btnUndo) {
      els.btnUndo.disabled = !canUndo;
      els.btnUndo.textContent = app.undoStack.length ? '↶ 撤销 (' + app.undoStack.length + ')' : '↶ 撤销';
      els.btnUndo.title = canUndo ? '撤销上一步移动/转向（Z）' : '当前没有可撤销的移动操作';
    }
    if (els.btnMobUndo) {
      els.btnMobUndo.disabled = !canUndo;
      els.btnMobUndo.textContent = app.undoStack.length ? ('↶' + app.undoStack.length) : '↶';
    }
  }

  function renderActionBar(st) {
    var human = isHumanControl();
    var showSetup = st.phase === 'SETUP' && human;
    var showZone = st.phase === 'PREP_CHOOSE_ZONE' && human && !!st.pendingZoneChoice;
    var showMove = human && (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE');
    var showFire = human && (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE');
    if (els.setupBar) els.setupBar.hidden = !showSetup;
    if (els.zonePromptBar) els.zonePromptBar.hidden = !showZone;
    if (els.moveControls) els.moveControls.hidden = !showMove;
    if (els.fireControls) els.fireControls.hidden = !showFire;
    if (els.actionBar) els.actionBar.hidden = !(showSetup || showZone || showMove || showFire);
    if (showSetup) renderSetupBar(st);
    if (showZone) renderZoneBar(st);
    if (showMove) renderMoveControls(st);
    if (showFire) renderFireControls(st);
  }

  function setupOrder(st) {
    // Follow official Rule 3.0 order:
    // 1) GB capitals -> 2) DE Lutzow -> 3) GB escorts -> 4) DE escorts
    var official = [
      'gb_bb5', 'gb_bc12',
      'de_bc',
      'gb_cl1', 'gb_cl2', 'gb_dd1', 'gb_dd2',
      'de_cl1', 'de_dd1', 'de_dd2'
    ];
    return official.filter(function (id) { return !!st.units[id]; });
  }
  function getSetupNext(st) {
    var order = setupOrder(st);
    for (var i = 0; i < order.length; i++) {
      var u = st.units[order[i]];
      if (!u || u.status !== 'board') return order[i];
    }
    return null;
  }
  function getSetupFacingSide(st) {
    var next = getSetupNext(st);
    if (next && st.units[next]) return st.units[next].side;
    return app.setupFacingSide || 'DE';
  }
  function setupErrorText(e, st) {
    var s = String(e || '');
    if (s.indexOf('unplaced:') === 0) { var u = st.units[s.slice(9)]; return (u ? u.fullName : s.slice(9)) + ' 未部署'; }
    var key = s.split(':')[0];
    var map = {
      gb_capital_distance: '巴勒姆与雄狮间距必须为 7 格（间隔 6 个空格）',
      de_bc_distance: '吕佐夫须与任一英军主力间距为 4 格（间隔 3 个空格）',
      gb_escort_adjacency: '英军护卫舰必须相邻于巴勒姆或雄狮',
      de_escort_adjacency: '德军护卫舰必须相邻于吕佐夫',
      duplicate_hex: '六角格重叠',
      distance_bb: '战列五队与战巡一·二队间距必须为 7 格',
      distance_de: '战巡舰队与英军两支主力舰间距必须为 4 格',
      escort_gb: '英军护卫舰必须相邻于英军主力舰',
      escort_de: '德军护卫舰必须相邻于德军战巡舰队',
      occupied: '六角格重叠'
    };
    return map[key] || s;
  }
  function renderSetupBar(st) {
    var next = getSetupNext(st), order = setupOrder(st);
    var placed = order.filter(function (id) { return st.units[id] && st.units[id].status === 'board'; }).length;
    var side = getSetupFacingSide(st);
    if (els.setupPrompt) {
      if (next) {
        var u = st.units[next];
        els.setupPrompt.innerHTML = '<b>' + esc(SIDE_NAME[u.side]) + '</b> 部署 <b>' + esc(u.fullName) + '</b>（' + (TYPE_LABEL[u.type] || u.type) + ' · 实力 ' + u.maxStr + '）— 点击地图绿色高亮格放置 <span style="opacity:.75">(' + placed + '/' + order.length + ')</span>';
      } else {
        var gbF = (st.customFacing && st.customFacing.GB) || 3;
        var deF = (st.customFacing && st.customFacing.DE) || 4;
        els.setupPrompt.innerHTML = '全部 ' + order.length + ' 艘先遣舰已就位（英朝向 <b>' + FACE_ZH[gbF] + '</b> / 德朝向 <b>' + FACE_ZH[deF] + '</b>）— 点击地图舰船可切换调整该方朝向，或点击「完成部署」开战';
      }
    }
    if (els.setupFacingGroup) {
      els.setupFacingGroup.hidden = false;
      var facing = (st.customFacing && st.customFacing[side]) || (side === 'DE' ? 4 : 3);
      var btns = els.setupFacingGroup.querySelectorAll('.face-btn');
      for (var i = 0; i < btns.length; i++) {
        var f = parseInt(btns[i].getAttribute('data-facing'), 10);
        btns[i].disabled = false;
        btns[i].classList.toggle('is-active', f === facing);
        btns[i].setAttribute('aria-pressed', f === facing ? 'true' : 'false');
        btns[i].title = SIDE_NAME[side] + '统一初始朝向：' + FACE_ZH[f] + '（' + D.FACING_NAMES[f] + '）';
      }
    }
    if (els.btnUseRecommended) els.btnUseRecommended.disabled = false;
    if (els.btnFinishSetup) {
      var val = tryCall(function () { return app.engine.validateCustomSetup(); });
      var ok = !!(val && val.ok) && !next;
      els.btnFinishSetup.disabled = !ok;
      els.btnFinishSetup.title = ok ? '全部就位，开始战斗' : ((val && val.errors && val.errors.length) ? val.errors.map(function (e) { return setupErrorText(e, st); }).join('；') : '尚未完成部署');
    }
  }
  function renderZoneBar(st) {
    var pz = st.pendingZoneChoice;
    if (!pz) return;
    var style = ZONE_STYLE[pz.type] || ZONE_STYLE.germanReinforce;
    var isRetreat = pz.type === 'germanRetreat';
    if (els.zonePromptText) {
      els.zonePromptText.innerHTML = '<b style="color:' + style.color + '">' + style.label + '</b> · 掷骰 <b>' + esc(pz.roll) + '</b>' + (isRetreat ? ' — 点击地图高亮的边，或选择：' : ' — 区域大小，点击地图高亮的边或选择：');
    }
    if (els.zoneButtons) {
      var html = '';
      (pz.candidates || []).forEach(function (c) {
        var dis = !c.selectable;
        var zh = EDGE_ZH[c.edge] || c.edge;
        var extra = c.clamped ? ' · 调整 k=' + c.k : (c.k !== pz.roll ? ' · k=' + c.k : '');
        html += '<button type="button" class="zone-btn' + (dis ? ' is-disabled' : '') + '" data-edge="' + esc(c.edge) + '"' + (dis ? ' disabled' : '') + ' style="cursor:' + (dis ? 'not-allowed' : 'pointer') + ';padding:7px 12px;border-radius:8px;border:1px solid ' + (dis ? 'rgba(150,165,190,0.35)' : style.color) + ';background:' + (dis ? 'rgba(20,30,46,0.6)' : 'rgba(' + style.rgb + ',0.16)') + ';color:' + (dis ? 'rgba(190,202,220,0.55)' : style.color) + ';font-weight:700;font-size:13px;opacity:' + (dis ? 0.75 : 1) + '">' + zh + (dis ? '（不可用）' : extra) + '</button>';
      });
      els.zoneButtons.innerHTML = html;
    }
  }

  function setFaceButtons(container, activeFacing, allowedFacings, disabledAll) {
    if (!container) return;
    var btns = container.querySelectorAll('.face-btn');
    for (var i = 0; i < btns.length; i++) {
      var f = parseInt(btns[i].getAttribute('data-facing'), 10);
      var allowed = !disabledAll && (!allowedFacings || allowedFacings.indexOf(f) >= 0);
      btns[i].disabled = !allowed;
      btns[i].classList.toggle('is-active', f === activeFacing);
      btns[i].setAttribute('aria-pressed', f === activeFacing ? 'true' : 'false');
      btns[i].title = (FACE_ZH[f] || '') + ' (' + (D.FACING_NAMES[f] || f) + ')';
    }
  }
  function renderMoveControls(st) {
    var phase = st.phase, mob = isMobileLayout();
    var sel = app.selectedId ? st.units[app.selectedId] : null;
    var own = (sel && sel.status === 'board' && sel.side === st.activeSide) ? sel : null;
    // step forward
    var cs = own ? tryCall(function () { return app.engine.canStepForward(own.id); }) : null;
    var canStep = !!(cs && cs.ok);
    if (els.btnStepForward) {
      els.btnStepForward.disabled = !(own && canStep);
      els.btnStepForward.textContent = mob ? '▲ 前进' : '▲ 前进 (W)';
      els.btnStepForward.title = !own ? '先点击选择一艘己方舰船' : (canStep ? '沿舰艏方向前进一步（W / 空格）' : '无法前进：' + reasonText(cs));
    }
    // free turns
    var showFree = !!(own && own.pendingFreeTurn);
    if (els.btnFreeLeft) { els.btnFreeLeft.hidden = !showFree; els.btnFreeLeft.disabled = !showFree; els.btnFreeLeft.textContent = mob ? '↺ 左转' : '↺ 左转 60° (Q)'; els.btnFreeLeft.title = '本次前进后的自由转向：向左 60°'; }
    if (els.btnFreeRight) { els.btnFreeRight.hidden = !showFree; els.btnFreeRight.disabled = !showFree; els.btnFreeRight.textContent = mob ? '↻ 右转' : '↻ 右转 60° (E)'; els.btnFreeRight.title = '本次前进后的自由转向：向右 60°'; }
    // in-place turn
    var facings = [];
    if (own) {
      for (var f = 1; f <= 6; f++) {
        var r = tryCall((function (ff) { return function () { return app.engine.canTurnInPlace(own.id, ff); }; })(f));
        if (r && r.ok) facings.push(f);
      }
    }
    var canTurn = !!(own && facings.length);
    var isDD = !!(own && own.type === 'destroyer');
    var pickerOpen = !!(own && app.facingPickerOpen);
    if (els.btnTurnInPlace) {
      els.btnTurnInPlace.disabled = !canTurn;
      els.btnTurnInPlace.classList.toggle('is-active', pickerOpen);
      if (mob) {
        els.btnTurnInPlace.textContent = pickerOpen ? '↧ 收起' : (isDD ? '↻ 转向(免)' : '↻ 转向(1移)');
      } else {
        els.btnTurnInPlace.textContent = pickerOpen ? '↧ 收起朝向选择' : (isDD ? '↻ 原地转向 (免费)' : '↻ 原地转向 (1移)');
      }
      els.btnTurnInPlace.title = !own ? '先选择一艘己方舰船' : (canTurn ? (isDD ? '驱逐舰同格原地转向：不消耗移动力（0 MP），每移动阶段限一次' : '主力/巡洋同格原地转向：消耗 1 MP，每移动阶段限一次') : '本阶段已原地转向或移动力不足');
      els.btnTurnInPlace.setAttribute('aria-expanded', pickerOpen ? 'true' : 'false');
    }
    if (els.facingPicker) {
      els.facingPicker.hidden = !pickerOpen;
      if (pickerOpen) {
        var fpTitle = els.facingPicker.querySelector('.fp-title');
        if (fpTitle) fpTitle.textContent = isDD ? '同格转向（驱逐舰免费 · 0 移）· 选择新朝向' : '同格转向（消耗 1 移）· 选择新朝向';
        setFaceButtons(els.facingPicker, own.facing, facings, false);
      }
    }
    // torpedo
    var isMain = phase === 'MAIN_MOVE';
    if (els.btnTorpedo) {
      els.btnTorpedo.hidden = !isMain;
      var tp = (own && isMain) ? tryCall(function () { return app.engine.canFireTorpedo(own.id); }) : null;
      var canTorp = !!(tp && tp.ok);
      els.btnTorpedo.disabled = !(own && isMain && canTorp);
      els.btnTorpedo.textContent = mob ? '🚀 鱼雷' : '🚀 发射鱼雷 (T)';
      els.btnTorpedo.title = canTorp ? '向舰艏方向格内敌舰发射鱼雷（消耗 1 MP，本阶段一次）' : (!own ? '先选择一艘己方舰船' : '无法雷击：' + reasonText(tp));
    }
  }

  function renderFireControls(st) {
    var fs = app.fireState;
    if (!fs || !els.fireSummary) return;
    var attackers = fs.attackers;
    var names = attackers.map(function (id) { var u = st.units[id]; return u ? shortName(u) : id; });
    var summary;
    if (!attackers.length) {
      if (!fs.eligible.length) {
        summary = (fs.mode === 'REACT_FIRE' ? '本方没有可反应射击的主力舰' : '本方没有可主射击的舰船') + '（射程 / 视线 / 分火规则限制）— 点击「结束射击阶段」';
      } else {
        summary = fs.mode === 'REACT_FIRE' ? '点击虚线框内的己方主力舰 → 点击红框目标 → 开火（1 对 1）' : '点击虚线框内的己方主力舰 / 巡洋舰加入火力（可多舰集火）→ 点击红框目标';
      }
    } else if (!fs.targetId) {
      summary = '<b>火力：' + esc(names.join(' + ')) + '</b>（' + attackers.length + ' 艘）— 点击红框敌方目标';
    } else if (fs.preview && fs.preview.ok) {
      var pv = fs.preview;
      var bd = (pv.breakdown || []).map(function (b) {
        var u = st.units[b.attackerId];
        var arcTxt = b.arc === 'bow' ? '艏' : b.arc === 'stern' ? '艉' : b.arc === 'broadside' ? '舷' : '';
        return esc(u ? shortName(u) : (b.name || b.attackerId)) + ' <b>' + b.fp + '</b>' + (arcTxt ? '(' + arcTxt + ')' : '') + (b.dist === 0 ? '[同格]' : '');
      }).join(' + ');
      var needDie = null, redDie = null;
      (pv.outcomes || []).forEach(function (o) { if (o.hit && needDie == null) needDie = o.die; if (o.red && redDie == null) redDie = o.die; });
      summary = '<b>' + esc(names.join(' + ')) + ' → ' + esc(pv.targetName || unitLabel(st.units[fs.targetId])) + '</b><br>' +
        '火力 <b>' + pv.totalFp + '</b>（' + bd + '）· CRT 列 <b>' + esc(pv.crtLabel) + '</b>' +
        (pv.mistMod ? ' · 雨雾 ' + pv.mistMod : '') + (pv.boostMod ? ' · 加成 +' + pv.boostMod : '') +
        '<br>命中值≥防御 ' + pv.targetDef + '：掷骰 ≥ <b>' + (needDie != null ? needDie : '—') + '</b>（命中率 ' + pct(pv.hitChance) + '）' +
        (pv.redChance > 0 ? ' · 红格：掷骰 ≥ <b>' + (redDie != null ? redDie : '—') + '</b>（' + pct(pv.redChance) + ' → ' + (pv.targetType === 'destroyer' ? '混乱' : '压制') + '）' : ' · 无红格效果');
    } else {
      summary = '无法开火：' + esc(reasonText(fs.preview));
    }
    els.fireSummary.innerHTML = summary;
    // German boost
    var ruleOn = !!(st.optionalRules && st.optionalRules.germanBoost);
    if (els.btnToggleBoost) {
      var showBoost = fs.mode === 'MAIN_FIRE' && ruleOn && st.activeSide === 'DE' && !st.germanBoostUsedThisTurn;
      els.btnToggleBoost.hidden = !showBoost;
      els.btnToggleBoost.disabled = !(showBoost && attackers.length > 0 && fs.boostOk);
      els.btnToggleBoost.classList.toggle('is-active', !!app.useBoost);
      els.btnToggleBoost.textContent = app.useBoost ? '★ 德军加成 +1（已启用）' : '☆ 德军加成 +1';
      els.btnToggleBoost.title = !showBoost ? '仅德军主射击且每回合一次' : (attackers.length ? (fs.boostOk ? '本次主射击掷骰 +1（每回合一次）' : '不可用：' + reasonText({ reason: fs.boostReason || 'no_de_capital' })) : '需先选择包含德军主力舰的攻击方');
      els.btnToggleBoost.setAttribute('aria-pressed', app.useBoost ? 'true' : 'false');
    }
    var mob = isMobileLayout();
    var canFire = !!(attackers.length && fs.targetId && fs.preview && fs.preview.ok);
    if (els.btnExecuteFire) {
      els.btnExecuteFire.disabled = !canFire;
      els.btnExecuteFire.textContent = canFire ? (mob ? '🔥 开火' : '🔥 开火 (空格)') : '🔥 开火';
      els.btnExecuteFire.title = canFire ? '执行射击（也可再次点击同一目标确认开火）' : '先选择射击舰船并点击合法目标';
    }
    if (els.btnClearFire) {
      els.btnClearFire.disabled = !(attackers.length || fs.targetId || app.useBoost);
      els.btnClearFire.textContent = mob ? '重选' : '✕ 清除选择';
    }
  }

  function renderUnitCard(st) {
    var card = els.unitCard;
    if (!card) return;
    var u = app.selectedId ? st.units[app.selectedId] : null;
    if (!u) {
      card.classList.add('is-empty');
      card.innerHTML = '<div class="uc-empty">' +
        '<svg class="uc-empty-icon" viewBox="0 0 48 48" aria-hidden="true">' +
        '<circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".55"/>' +
        '<circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="1" opacity=".4" stroke-dasharray="2 3"/>' +
        '<path d="M24 5 L28 20 L43 24 L28 28 L24 43 L20 28 L5 24 L20 20 Z" fill="currentColor" opacity=".9"/>' +
        '<path d="M24 12 L26.2 21.8 L36 24 L26.2 26.2 L24 36 L21.8 26.2 L12 24 L21.8 21.8 Z" fill="#0b1626"/>' +
        '<circle cx="24" cy="24" r="2.4" fill="currentColor"/></svg>' +
        '<div class="uc-empty-text"><strong>未选中舰队</strong><span>点击海图上的舰船，或从舰队名册中选派，查看实力阶梯与状态。</span></div></div>';
      return;
    }
    card.classList.remove('is-empty');
    var def = null;
    try { def = D.getUnitDef(u.id); } catch (e) {}
    def = def || {};
    var stats = tryCall(function () { return app.engine.getUnitStats(u); });
    var okStats = !!(stats && stats.effAtk != null);
    var isGB = u.side === 'GB';
    var pips = '';
    for (var i = 0; i < (u.maxStr || 0); i++) {
      pips += '<span class="dossier-pip' + (i < u.str ? ' is-on' : '') + '"></span>';
    }
    var chip = function (t, cls) { return '<span class="d-chip' + (cls ? ' ' + cls : '') + '">' + t + '</span>'; };
    var chips = [];
    if (u.status === 'offboard') chips.push(chip('待命 / 未入场'));
    else if (u.status === 'destroyed') chips.push(chip('已击沉', 'is-danger'));
    else if (u.status === 'retreated') chips.push(chip('已撤离', 'is-ok'));
    else {
      chips.push(chip('在场', 'is-ok'));
      if (u.inReinforceZone) chips.push(chip('增援区', 'is-ok'));
      if (u.suppressed) chips.push(chip('压制 −1攻', 'is-warn'));
      if (u.disrupted) chips.push(chip('混乱 −1攻 −1防 −1移', 'is-info'));
      if (u.firedThisPhase) chips.push(chip('本阶段已射击'));
      if (u.targetedThisPhase) chips.push(chip('本阶段已被瞄准', 'is-danger'));
      chips.push(chip('机动 ' + (u.mp != null ? u.mp : 0)));
      if (u.usedInPlaceTurn) chips.push(chip('已原地转向'));
      if (u.usedTorpedo) chips.push(chip('已雷击'));
      if (u.pendingFreeTurn) chips.push(chip('可自由转向 ±60°', 'is-gold'));
    }
    var ladder = '';
    var steps = def.steps || {};
    var keys = Object.keys(steps).map(Number).sort(function (a, b) { return b - a; });
    keys.forEach(function (sKey) {
      var row = steps[sKey], active = sKey === u.str;
      ladder += '<tr' + (active ? ' class="is-cur"' : '') + '><td>' + (active ? '▶ ' : '') + (sKey === 1 && keys.length === 1 ? sKey + '*' : sKey) + '</td><td>' + row.atk + '</td><td>' + row.def + '</td><td>' + row.mainMove + '</td><td>' + row.reactMove + '</td></tr>';
    });
    var statBox = function (label, val, cls) {
      return '<div class="d-stat"><div class="d-stat-k">' + label + '</div><div class="d-stat-v' + (cls ? ' ' + cls : '') + '">' + val + '</div></div>';
    };
    var inMist = false;
    if (u.status === 'board') { try { inMist = !!app.engine.isHexInMist(u.col, u.row); } catch (e) {} }
    var html = '<div class="dossier-card' + (isGB ? ' is-gb' : '') + '">';
    html += '<div class="dossier-head">';
    html += '<div class="dossier-seal">' + esc(SIDE_NAME[u.side] || u.side) + '</div>';
    html += '<div class="dossier-id"><div class="dossier-name">' + esc(u.fullName || u.name) + '</div><div class="dossier-meta">' + (TYPE_LABEL[u.type] || u.type) + (u.maxRange ? ' · 射程 ' + Math.min(u.maxRange, st.isNight ? 2 : 99) + (st.isNight && u.maxRange > 2 ? '（夜战）' : '') : ' · 鱼雷（射程 0）') + '</div></div>';
    html += '<div class="dossier-hp"><div class="dossier-pips">' + pips + '</div><div class="dossier-hp-txt">实力 ' + u.str + '/' + u.maxStr + '</div></div>';
    html += '</div>';
    var imgSrc = ASSETS[unitAssetKey(u)];
    if (imgSrc) {
      html += '<div class="dossier-hull"><img src="' + esc(imgSrc) + '" alt="' + esc(u.fullName || u.name) + '" draggable="false"></div>';
    }
    html += '<div class="dossier-body">';
    html += '<div class="dossier-chips">' + chips.join('') + '</div>';
    if (u.status === 'board' && u.col != null) {
      html += '<div class="dossier-pos">坐标 <b>(' + u.col + ', ' + u.row + ')</b>' + (inMist ? ' · 🌫 海雾内' : '') + ' · 朝向 <b>' + (FACE_ZH[u.facing] || '') + ' ' + (D.FACING_NAMES[u.facing] || u.facing || '—') + '</b></div>';
    }
    html += '<div class="dossier-stats">' +
      statBox('有效攻', okStats ? stats.effAtk : '—', 'is-atk') +
      statBox('有效防', okStats ? stats.effDef : '—', 'is-def') +
      statBox('主移', okStats ? stats.effMainMove : '—') +
      statBox('反移', okStats ? stats.effReactMove : '—') +
      statBox('剩余移', u.status === 'board' ? (u.mp != null ? u.mp : 0) : '—', 'is-mp') +
      '</div>';
    if (ladder) {
      html += '<table class="dossier-ladder"><thead><tr><th>实力</th><th>攻</th><th>防</th><th>主移</th><th>反移</th></tr></thead><tbody>' + ladder + '</tbody></table>';
    }
    html += '</div></div>';
    card.innerHTML = html;
  }

  function renderRoster(st) {
    var ul = els.tabUnits;
    if (!ul) return;
    var list = [];
    for (var id in st.units) { if (Object.prototype.hasOwnProperty.call(st.units, id)) list.push(st.units[id]); }
    var html = '';
    var sideOrder = (app.mode === 'ai' ? app.playerSide : st.activeSide) === 'GB' ? ['GB', 'DE'] : ['DE', 'GB'];
    var statusRank = { board: 1, offboard: 2, retreated: 3, destroyed: 4 };
    sideOrder.forEach(function (side) {
      var units = list.filter(function (u) { return u.side === side; }).sort(function (a, b) {
        var sr = (statusRank[a.status] || 9) - (statusRank[b.status] || 9);
        if (sr !== 0) return sr;
        var order = { capital: 0, cruiser: 1, destroyer: 2 };
        return (order[a.type] - order[b.type]) || byId(a, b);
      });
      var isGB = side === 'GB';
      html += '<li class="roster-sec' + (isGB ? ' is-gb' : '') + '">' + SIDE_FULL[side] + ' · ' + SIDE_NAME[side] + '（' + units.length + '）</li>';
      if (!units.length) { html += '<li class="reinf-card">无舰船</li>'; return; }
      units.forEach(function (u) {
        var selected = app.selectedId === u.id || app.selectedAttackers.indexOf(u.id) >= 0;
        var atkSel = app.selectedAttackers.indexOf(u.id) >= 0;
        var dead = u.status === 'destroyed' || u.status === 'retreated';
        var statusTxt = u.status === 'board' ? (u.inReinforceZone ? '增援区 (' + u.col + ',' + u.row + ')' : '(' + u.col + ', ' + u.row + ')') : (u.status === 'offboard' ? '待命' : (u.status === 'destroyed' ? '已击沉' : '已撤离'));
        var pips = '<span class="ri-pips">';
        for (var i = 0; i < (u.maxStr || 0); i++) pips += '<span class="ri-pip' + (i < u.str ? ' is-on' : '') + '"></span>';
        pips += '</span>';
        var marks = (u.suppressed ? '<b style="color:#f1b74e">压</b>' : '') + (u.disrupted ? '<b style="color:#7fd4ec">乱</b>' : '') + (u.inReinforceZone ? '<b style="color:#68dca0">援</b>' : '') + (u.pendingFreeTurn ? '<b style="color:#9cf5c8">↺</b>' : '') + (u.firedThisPhase ? '<span style="opacity:.7">✓</span>' : '') + (u.targetedThisPhase ? '<b style="color:#ff9c94">✕</b>' : '');
        var cls = 'roster-item' + (isGB ? ' is-gb' : '') + (atkSel ? ' is-attacker' : (selected ? ' is-selected' : '')) + (dead ? ' is-dead' : '');
        html += '<li data-unit-id="' + esc(u.id) + '" role="button" tabindex="0" class="' + cls + '">' +
          '<span class="ri-badge">' + esc(shortName(u)) + '</span>' +
          '<span class="ri-main"><span class="ri-name">' + esc(u.name) + (u.ship ? ' · ' + esc(u.ship) : '') + '</span>' +
          '<span class="ri-sub">' + pips + marks + '<span>' + (dead ? '' : u.str + '/' + u.maxStr + ' · ') + statusTxt + '</span></span></span>' +
          '<span class="ri-type">' + (TYPE_LABEL[u.type] || '') + '</span></li>';
      });
    });
    ul.innerHTML = html;
  }

  function renderReinforceTab(st) {
    var box = els.tabReinforce;
    if (!box) return;
    var rules = st.optionalRules || {};
    var gbStart = rules.britishBoost ? 3 : 4;
    var zoneBlock = function (label, zone, color, hint) {
      if (!zone) return '<div class="reinf-card"><b style="color:' + color + '">' + label + '</b><div style="opacity:.78;margin-top:2px">' + hint + '</div></div>';
      var keys = zoneKeys(zone);
      return '<div class="reinf-card"><b style="color:' + color + '">' + label + '</b> · <b>' + (EDGE_ZH_LONG[zone.edge] || zone.edge) + '</b>（k=' + zone.k + (zone.clamped ? '，靠边调整' : '') + '）' +
        '<div style="margin-top:4px">' + keys.map(function (k) { return '<span class="reinf-hex">' + esc(k.replace(',', ', ')) + '</span>'; }).join('') + '</div></div>';
    };
    var html = '';
    html += '<div class="reinf-sec">增援 / 撤离区域</div>';
    html += zoneBlock('德军增援区', st.germanReinforceZone, '#e2be6c', '第 2 回合准备阶段开启：掷骰 3–6 抵达，第 3 回合自动抵达。');
    html += zoneBlock('英军增援区', st.britishReinforceZone, '#ff9c94', rules.britishBoost ? '（大舰队急令）第 3–4 回合 4–6 抵达，第 5 回合自动抵达；位于德军增援区对边。' : '第 4 回合准备阶段开启：掷骰 4–6 抵达，第 5 回合自动抵达；位于德军增援区对边。');
    html += zoneBlock('德军撤离区', st.germanRetreatZone, '#68dca0', '第 7 回合准备阶段开启：德军舰船驶入即安全撤离。');
    ['DE', 'GB'].forEach(function (side) {
      var queued = [];
      for (var id in st.units) {
        if (!Object.prototype.hasOwnProperty.call(st.units, id)) continue;
        var u = st.units[id];
        if (u.side === side && (u.status === 'offboard' || u.inReinforceZone)) queued.push(u);
      }
      queued.sort(byId);
      var color = side === 'DE' ? '#e2be6c' : '#ff9c94';
      if (!queued.length) return;
      html += '<div class="reinf-sec" style="color:' + color + '">' + SIDE_NAME[side] + '待命 / 增援区（' + queued.length + '）</div>';
      queued.forEach(function (u) {
        var tag = u.status === 'offboard' ? '待命' : '增援区内';
        html += '<div class="reinf-card" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span><b>' + esc(u.fullName || u.name) + '</b> <span style="opacity:.75">· ' + (TYPE_LABEL[u.type] || u.type) + ' · ' + u.str + '/' + u.maxStr + '</span></span><span style="flex:0 0 auto;font-size:11px;font-weight:700;color:' + color + '">' + tag + '</span></div>';
      });
    });
    html += '<div class="reinf-card" style="opacity:.86"><b>规则提示</b><br>· 增援区内不受堆叠限制，不可射击/被瞄准/被雷击。<br>· 须在入场后下一回合两移动阶段结束前驶离。<br>· 抵达：德第 2 回合 3–6 / 第 3 自动；英第 ' + gbStart + ' 回合 4–6 / 第 ' + (gbStart + 1) + ' 自动。</div>';
    box.innerHTML = '<div data-reinforce-info="1">' + html + '</div>';
  }

  function renderLog(st) {
    var box = els.combatLog;
    if (!box) return;
    var log = st.log || [];
    var sig = log.length + '|' + (log.length ? log[log.length - 1].id : 0) + '|' + st.turn + '|' + log.length;
    if (sig === app.lastLogSig) return;
    app.lastLogSig = sig;
    var html = '';
    for (var i = log.length - 1; i >= Math.max(0, log.length - 150); i--) {
      var e = log[i], last = i === log.length - 1;
      var phase = PHASE_SHORT[e.phase] || e.phase || '';
      html += '<div class="log-entry' + (last ? ' is-latest' : '') + '"><span class="log-meta">T' + e.turn + ' · ' + esc(phase) + '</span>' + esc(e.text) + '</div>';
    }
    box.innerHTML = html || '<div class="reinf-card" style="opacity:.65">暂无战报</div>';
  }

  function renderMapPrompt(st) {
    var el = els.mapPrompt;
    if (!el) return;
    var phase = st.phase, human = isHumanControl(), mob = isMobileLayout(), text;
    if (phase === 'GAME_OVER') text = mob ? '⚑ 战斗结束 · 点顶栏开新局' : '⚑ 战斗结束 — 可查看棋盘，或点击「新开战局」再战';
    else if (!human) text = 'AI 司令推演中…';
    else if (phase === 'SETUP') {
      var next = getSetupNext(st);
      if (next) {
        var nu = st.units[next];
        var fac = (st.customFacing && st.customFacing[nu.side]) || 3;
        text = mob ? ('部署 ' + shortName(nu) + ' · 点绿格放置') : ('部署阶段 · ' + SIDE_NAME[nu.side] + ' ' + nu.fullName + ' — 点击绿色高亮格放置（统一朝向：' + FACE_ZH[fac] + '）');
      } else text = mob ? '部署完成 · 点「完成初设」开战' : '部署完成 — 点击「完成部署」开始战斗';
    } else if (phase === 'PREP_CHOOSE_ZONE') text = mob ? '点高亮边或下方按钮选区域' : '准备阶段 · 点击地图上高亮的增援/撤离边，或使用下方按钮选择区域';
    else if (phase === 'MAIN_MOVE' || phase === 'REACT_MOVE') {
      var sel = app.selectedId ? st.units[app.selectedId] : null;
      var own = (sel && sel.status === 'board' && sel.side === st.activeSide) ? sel : null;
      if (mob) {
        if (!own) text = '点己方舰船 · 点船头格前进，点船身转向';
        else if (app.facingPickerOpen) text = shortName(own) + ' · 点船边罗盘选新朝向';
        else if (app.moveState && app.moveState.canTorp) text = shortName(own) + ' · 点船头敌格发射鱼雷';
        else if (own.pendingFreeTurn) text = shortName(own) + ' · 点船侧绿标免费转向，或继续前进';
        else text = shortName(own) + ' 移' + own.mp + ' · 点船头格前进 / 点船身转向';
      } else {
        if (!own) text = SIDE_NAME[st.activeSide] + ' · ' + (D.PHASE_LABELS[phase] || phase) + ' — 点击己方舰船：点船头高亮格逐格前进，点船身展开原地转向罗盘（Z 撤销）';
        else if (app.facingPickerOpen) text = shortName(own) + (own.type === 'destroyer' ? ' 免费原地转向（0 移）' : ' 原地转向（耗 1 移）') + ' — 直接点击船边发光罗盘方向，或点空处取消';
        else if (app.moveState && app.moveState.canTorp) text = shortName(own) + ' · 点船头敌格发射鱼雷 (T)，或再点船身免费原地转向';
        else if (own.pendingFreeTurn) text = shortName(own) + ' · 点船侧绿色「左舵/右舵」可免费 ±60° 转向，或点船头高亮格继续前进';
        else text = shortName(own) + ' · 机动 ' + own.mp + ' — 点船头高亮格前进 1 格 · 再点船身展开' + (own.type === 'destroyer' ? '免费' : '') + '原地转向罗盘';
      }
    } else if (phase === 'REACT_FIRE' || phase === 'MAIN_FIRE') {
      var fs = app.fireState;
      if (mob) {
        if (!fs || !fs.attackers.length) text = '点虚线框己方舰船选择开火';
        else if (!fs.targetId) text = '已选 ' + fs.attackers.length + ' 舰 · 点红框敌舰瞄准';
        else text = '锁定 ' + shortName(st.units[fs.targetId]) + ' · 点开火或再点目标';
      } else {
        if (!fs || !fs.attackers.length) text = SIDE_NAME[st.activeSide] + ' · ' + (D.PHASE_LABELS[phase] || phase) + ' — 点击虚线框内的己方' + (phase === 'REACT_FIRE' ? '主力舰' : '主力舰 / 巡洋舰') + '选择开火单位';
        else if (!fs.targetId) text = fs.attackers.map(function (id) { return st.units[id] ? shortName(st.units[id]) : id; }).join(' + ') + ' 已就绪 — 点击红框敌方目标';
        else text = '目标 ' + unitLabel(st.units[fs.targetId]) + ' 已锁定 — 点击「开火」或再次点击目标开火（Esc 取消）';
      }
    } else text = D.PHASE_LABELS[phase] || phase;
    if (el.textContent !== text) el.textContent = text;
  }

  function showToast(html, ms) {
    ms = ms || 3800;
    var t = els.diceToast;
    if (!t) return;
    t.innerHTML = html;
    t.hidden = false;
    t.style.transition = 'opacity .3s ease';
    t.style.opacity = '1';
    if (app.toastTimer) clearTimeout(app.toastTimer);
    if (app.toastFadeTimer) clearTimeout(app.toastFadeTimer);
    app.toastFadeTimer = setTimeout(function () { t.style.opacity = '0'; }, Math.max(300, ms - 320));
    app.toastTimer = setTimeout(function () { t.hidden = true; t.style.opacity = '1'; }, ms);
  }
  function showNightBanner() {
    var b = els.nightBanner;
    if (!b) return;
    b.hidden = false;
    if (app.bannerTimer) clearTimeout(app.bannerTimer);
    app.bannerTimer = setTimeout(function () { b.hidden = true; }, 3400);
    SoundFX.horn();
  }
  function toastText(text) { showToast('<span>' + esc(text) + '</span>', 3200); }

  /* ------------------------------------------------------------------ *
   * 9. Visual effect playback (fire / torpedo)
   * ------------------------------------------------------------------ */
  function fireModeName(m) { return m === 'MAIN_FIRE' ? '主射击' : (m === 'REACT_FIRE' ? '反应射击' : (m || '射击')); }
  function unitNameById(id, st) { var u = st.units[id]; return u ? (u.name + (u.ship ? '·' + u.ship : '')) : id; }

  function playFireResult(r) {
    var ev = (r && r.event) || r;
    if (!ev) return;
    var st = app.engine.state;
    var target = ev.targetId ? st.units[ev.targetId] : null;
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
        } else {
          addShellEffect(ah.x, ah.y, targetHex.x, targetHex.y, i * 110, hitAny);
        }
      }
    });
    var targetLabel = target ? shortName(target) : (ev.targetName ? String(ev.targetName).split('/').pop().trim() : '目标');
    if (tcol != null && trow != null) {
      var delay = 560 + atkIds.length * 110;
      if (ev.destroyed) addCallout(tcol, trow, '击沉 ' + targetLabel + '!', '#ff6b5e', delay);
      else if (ev.damage > 0) addCallout(tcol, trow, '-' + ev.damage + ' 实力!', '#ff8a5c', delay);
      else if (ev.effect === 'suppressed') addCallout(tcol, trow, ev.suppressedApplied === false ? '压制(已压制)' : '压制!', '#ffc857', delay);
      else if (ev.effect === 'disrupted') addCallout(tcol, trow, ev.disruptedApplied === false ? '失去队形(已混乱)' : '失去队形!', '#6fcdf5', delay);
      else addCallout(tcol, trow, '未命中', 'rgba(222,234,248,0.9)', delay);
      if (ev.mistMod) addCallout(tcol, trow, '雨雾 ' + signed(ev.mistMod), '#bfe4ff', delay + 180);
    }
    var outcome;
    if (ev.destroyed) outcome = '击沉！';
    else if (ev.damage > 0) outcome = '损伤 -' + ev.damage + ' 实力！';
    else if (ev.effect === 'suppressed') outcome = ev.suppressedApplied === false ? '压制（已处于压制）' : '压制！';
    else if (ev.effect === 'disrupted') outcome = (ev.fireMode === 'REACT_FIRE' ? '失去队形！（规则7.2：反应炮击红格对驱逐舰生效为失去队形）' : (ev.disruptedApplied === false ? '失去队形（已处于混乱）' : '失去队形！'));
    else outcome = '未命中';
    var toast = '🎲 掷骰 ' + ev.die;
    if (ev.mistMod) toast += ' · 雨雾 ' + signed(ev.mistMod);
    if (ev.boostMod) toast += ' · 加成 +' + ev.boostMod;
    toast += ' → 修正 ' + ev.modDie;
    if (ev.clampedDie != null && ev.clampedDie !== ev.modDie) toast += '（截断 ' + ev.clampedDie + '）';
    toast += ' · 命中值 ' + ev.hitValue + ' [' + (ev.red ? '红格' : '白格') + '] → <b>' + outcome + '</b>';
    var crtLbl = ev.crtLabel || (ev.crtCol != null && D.CRT_COLS[ev.crtCol] ? D.CRT_COLS[ev.crtCol].label : '');
    toast += '<span style="display:block;font-size:11.5px;opacity:.82;margin-top:3px">' + esc(fireModeName(ev.fireMode)) + ' · 火力 ' + ev.totalFp + '（CRT ' + esc(crtLbl) + '，目标防御 ' + ev.targetDef + '）· ' + esc(atkIds.map(function (id) { return unitNameById(id, st); }).join(' + ')) + ' → ' + esc(ev.targetName || (target ? unitLabel(target) : '')) + '</span>';
    showToast(toast);
    SoundFX.cannon({ isHeavy: hasCapital, salvoCount: atkIds.length, dist: minDist === 99 ? 2 : minDist });
    var impactMs = minDist === 0 ? 360 : 680;
    if (ev.destroyed || ev.damage > 0) setTimeout(function () { SoundFX.explosion(!!ev.destroyed); }, impactMs);
    else setTimeout(function () { SoundFX.splash(); }, impactMs);
  }

  function playTorpedoResult(r) {
    var ev = (r && r.event) || r;
    if (!ev) return;
    var st = app.engine.state;
    var attackerId = ev.attackerId || (r && r.attackerId);
    var a = attackerId ? st.units[attackerId] : null;
    var ah = (a && a.status === 'board' && a.col != null) ? hexByKey[D.hexKey(a.col, a.row)] : null;
    var tcol = ev.targetCol, trow = ev.targetRow;
    var th = (tcol != null && trow != null) ? hexByKey[D.hexKey(tcol, trow)] : null;
    if (ah && th) {
      app.effects.push({ type: 'torpedo', x0: a.col === tcol && a.row === trow ? (ah.x + 0.12) : ah.x, y0: ah.y, x1: th.x, y1: th.y, t0: performance.now() + 60, dur: 950 });
    }
    var results = ev.results || (r && r.results) || [];
    var turned = ev.turned || (r && r.turned) || [];
    var parts = [], anyHit = false, anyDestroyed = false;
    if (ev.turnRoll != null && tcol != null) addCallout(tcol, trow, '转向骰 ' + ev.turnRoll, '#ffe6a6', 60);
    results.forEach(function (res, i) {
      var u = st.units[res.unitId];
      var delay = 950 + i * 160;
      var hit = !!res.hit || !!res.damage || !!res.destroyed;
      var txt;
      if (res.destroyed) { txt = '击沉!'; anyDestroyed = true; }
      else if (res.damage > 0) txt = '-' + res.damage + ' 实力!';
      else if (hit && res.effect === 'disrupted') txt = res.wasDisrupted ? '仍混乱!' : '失去队形!';
      else txt = '未命中';
      var prefix = (results.length > 1 && u) ? shortName(u) + ' ' : '';
      addCallout(tcol, trow, prefix + txt + (res.die != null ? ' (' + res.die + ')' : ''), res.destroyed || res.damage > 0 ? '#ff8a5c' : (hit ? '#6fcdf5' : 'rgba(222,234,248,0.9)'), delay);
      if (hit) anyHit = true;
      parts.push((u ? u.name : res.unitId) + ' 掷骰 ' + res.die + ' → ' + (res.destroyed ? '击沉' : (res.damage > 0 ? '-' + res.damage + ' 实力' : (hit ? '失去队形' : '未命中'))));
    });
    var tr = turned.length ? ' · 目标转向 → ' + turned.map(function (t) { return (t.unitId && st.units[t.unitId] ? shortName(st.units[t.unitId]) : t.unitId) + ':' + (D.FACING_NAMES[t.facing] || t.facing); }).join('、') : '';
    showToast('🚀 雷击 · ' + esc(unitNameById(attackerId, st)) + ' → (' + tcol + ', ' + trow + ') · ' + esc(parts.join(' · ') || '无效果') + esc(tr));
    SoundFX.torpedo();
    if (anyHit) setTimeout(function () { SoundFX.torpedoHit(anyDestroyed); }, 920);
  }

  /* ------------------------------------------------------------------ *
   * 10. Game lifecycle & AI runner
   * ------------------------------------------------------------------ */
  function hideToast() {
    if (app.toastTimer) { clearTimeout(app.toastTimer); app.toastTimer = null; }
    if (app.toastFadeTimer) { clearTimeout(app.toastFadeTimer); app.toastFadeTimer = null; }
    if (els.diceToast) { els.diceToast.hidden = true; els.diceToast.style.opacity = '1'; }
  }

  function newGame(cfg) {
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
    app.engine = null; app.ai = null;
    try {
      app.engine = new Engine({ optionalRules: rules, setupMode: app.setupMode, autoStart: app.setupMode !== 'custom' });
      app.ai = app.mode === 'ai' ? new AI({ difficulty: app.difficulty }) : null;
    } catch (e) {
      console.error('[Jutland] newGame failed:', e);
      toastText('无法开始新战局：' + ((e && e.message) || e));
      return;
    }
    app.selectedId = null; app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false;
    app.facingPickerOpen = false; app.lastClickHex = null; app.undoStack = [];
    app.pendingEnd = false; app.effects = []; app.callouts = []; app.hoverHex = null;
    app.moveState = null; app.fireState = null; app.hasEndWarnings = false;
    app.view.zoom = 1; app.view.panX = 0; app.view.panY = 0;
    app.lastLogSig = ''; app.lastKey = ''; app.lastIsNight = !!app.engine.state.isNight;
    app.drag.down = false; app.drag.moved = false;
    closeAllModals();
    hideToast();
    renderAll();
    var st = app.engine.state;
    if (st.phase === 'SETUP') {
      showToast('🛠 <b>自定义部署</b>：依次为先遣舰选择位置（绿色高亮格）与统一朝向，全部就位后点击「完成部署」', 3800);
    }
    scheduleAI();
  }

  function scheduleAI(delayMs) {
    if (!app.engine || app.mode !== 'ai' || !app.ai) return;
    var st = app.engine.state;
    if (st.phase === 'SETUP' || st.phase === 'GAME_OVER') return;
    if (st.activeSide === app.playerSide) return;
    if (app.aiTimer) return;
    var token = app.gameToken;
    var wait = typeof delayMs === 'number' ? delayMs : 300;
    app.aiTimer = setTimeout(function () { aiTick(token); }, wait);
  }

  function zoneTypeLabel(pzType) { var s = ZONE_STYLE[pzType]; return s ? s.label : (pzType || '区域'); }
  function describeZoneChoiceResult(r, who, pzType) {
    var z = r && r.zone;
    if (!z) { showToast('📐 已选定区域', 3000); return; }
    showToast('📐 ' + (who ? esc(who) + ' ' : '') + '选定 <b>' + zoneTypeLabel(pzType) + '</b>：' + (EDGE_ZH_LONG[z.edge] || z.edge) + '（k=' + z.k + (z.clamped ? '，靠边调整' : '') + '）', 3400);
  }

  function handleEndPhaseResult(r) {
    if (!r || !r.ok) return;
    var st = app.engine.state;
    var msgs = [], anyLoss = false;
    var mp = r.movePhaseEnd;
    if (mp) {
      (mp.momentum || []).forEach(function (m) {
        var u = st.units[m.unitId];
        anyLoss = true;
        if (u && u.col != null) addCallout(u.col, u.row, '-' + (m.lost || 1) + ' 动量!', '#ff8a5c', 80);
      });
      (mp.stacking || []).forEach(function (v) {
        anyLoss = true;
        if (v && v.hexKey) {
          var parts = String(v.hexKey).split(',');
          var c = Number(parts[0]), rw = Number(parts[1]);
          if (!isNaN(c) && !isNaN(rw)) addCallout(c, rw, '堆叠移除!', '#ff6b5e', 160);
        }
      });
      (mp.reinforceExit || []).forEach(function (v) {
        anyLoss = true;
        var u = st.units[(v && (v.unitId || v.id)) || v];
        if (u && u.col != null) addCallout(u.col, u.row, '逾期未离!', '#ff8a5c', 220);
      });
    }
    if (r.cleanup) {
      var cleared = (r.cleanup.cleared || []).length;
      if (cleared) msgs.push('混乱恢复 ' + cleared + ' 艘');
    }
    if (r.endReinforce) {
      var arrivals = r.endReinforce.arrivals || [];
      if (arrivals.length) {
        var names = [];
        arrivals.forEach(function (a) {
          var uid = (a && (a.unitId || a.id)) || a;
          var u = st.units[uid];
          names.push(u ? unitLabel(u) : uid);
          if (u && u.status === 'board' && u.col != null) addCallout(u.col, u.row, '增援抵达!', '#ffe6a6', 140);
        });
        msgs.push('增援抵达：' + names.join('、'));
      }
    }
    if (anyLoss) SoundFX.explosion();
    if (msgs.length) showToast('📣 ' + esc(msgs.join(' · ')), 3800);
  }

  function aiTick(token) {
    app.aiTimer = null;
    if (token !== app.gameToken) return;
    var eng = app.engine;
    if (!eng) return;
    var st = eng.state;
    if (st.phase === 'SETUP' || st.phase === 'GAME_OVER' || st.activeSide === app.playerSide) { renderAll(); return; }
    if (!app.ai) return;
    var pz = st.pendingZoneChoice;
    var pzType = pz ? pz.type : null;
    var act = null;
    try { act = app.ai.nextAction(eng); } catch (e) { console.warn('[Jutland] AI nextAction failed:', e); act = null; }
    var result = null;
    if (!act || !act.type) {
      result = tryCall(function () { return eng.endPhase(); });
      if (isOk(result)) { handleEndPhaseResult(result); SoundFX.horn(); }
      else console.warn('[Jutland] AI fallback endPhase rejected:', result);
      afterAction();
      return;
    }
    var nextDelay = 280;
    try { result = app.ai.applyAction(eng, act); } catch (e) { console.warn('[Jutland] AI applyAction failed:', e); result = { ok: false, reason: 'error' }; }
    var ok = !!(result && result.ok);
    if (ok) {
      if (act.unitId) app.selectedId = act.unitId;
      if (act.type === 'executeFire') { app.undoStack = []; playFireResult(result); nextDelay = 720; }
      else if (act.type === 'fireTorpedo') { app.undoStack = []; playTorpedoResult(result); nextDelay = 820; }
      else if (act.type === 'chooseZoneEdge') { SoundFX.telegraph(); describeZoneChoiceResult(result, 'AI', pzType); nextDelay = 520; }
      else if (act.type === 'endPhase') { handleEndPhaseResult(result); SoundFX.horn(); nextDelay = 420; }
      else if (act.type === 'stepForward') {
        SoundFX.steer();
        if (result.from) addWakeEffect(result.from.col, result.from.row);
        if (result.retreated) {
          var u = eng.getUnit(result.unitId);
          var to = result.to || result.from;
          if (to) addCallout(to.col, to.row, '安全撤离!', '#5fe0a0', 80);
          showToast('⛵ ' + esc(unitLabel(u)) + ' 安全撤离！', 3200);
          nextDelay = 520;
        }
      } else if (act.type === 'turnInPlace' || act.type === 'freeTurn' || act.type === 'repositionReinforcement') {
        SoundFX.steer();
        nextDelay = 210;
      }
    } else if (act.type !== 'endPhase') {
      console.warn('[Jutland] AI action rejected:', act.type, result);
      try { app.ai.reset(); } catch (e) {}
      var rec = tryCall(function () { return eng.endPhase(); });
      if (isOk(rec)) { handleEndPhaseResult(rec); SoundFX.horn(); }
    } else {
      console.warn('[Jutland] AI endPhase rejected:', result);
      renderAll();
      return;
    }
    afterAction(nextDelay);
  }

  /* ------------------------------------------------------------------ *
   * 11. Actions (human)
   * ------------------------------------------------------------------ */
  function afterAction(aiDelayMs) {
    if (!app.engine) return;
    var st = app.engine.state;
    var key = stateKey();
    if (key !== app.lastKey) {
      var prevNight = app.lastIsNight;
      app.lastKey = key;
      onPhaseChanged();
      if (st.isNight && !prevNight) showNightBanner();
      app.lastIsNight = !!st.isNight;
    }
    renderAll();
    if (st.phase === 'GAME_OVER') { openGameOver(); return; }
    scheduleAI(aiDelayMs);
  }

  function pushUndo() {
    if (!app.engine || !isHumanControl()) return;
    var st = app.engine.state;
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return;
    try {
      app.undoStack.push(app.engine.serialize());
      if (app.undoStack.length > 60) app.undoStack.shift();
    } catch (e) {}
  }
  function dropUndo() { app.undoStack.pop(); }

  function doUndo() {
    if (!isHumanControl() || !app.undoStack.length) return;
    var snap = app.undoStack.pop();
    try { app.engine.deserialize(snap); } catch (e) { console.warn(e); toastText('无法撤销该操作'); return; }
    if (app.ai) { try { app.ai.reset(); } catch (e) {} }
    app.facingPickerOpen = false; app.hoverPetal = null; app.lastClickHex = null; app.pendingEnd = false;
    SoundFX.click();
    toastText('已撤销上一步');
    afterAction();
  }

  function doStepForward(id) {
    if (!isHumanControl()) return;
    pushUndo();
    var r = tryCall(function () { return app.engine.stepForward(id); });
    if (!isOk(r)) { dropUndo(); toastText('无法前进：' + reasonText(r)); return; }
    SoundFX.steer();
    if (r.from) addWakeEffect(r.from.col, r.from.row);
    if (r.retreated) {
      var u = app.engine.getUnit(id);
      var to = r.to || r.from;
      if (to) addCallout(to.col, to.row, '安全撤离!', '#5fe0a0', 60);
      showToast('⛵ ' + esc(unitLabel(u)) + ' 驶入撤离区，安全撤离！', 3400);
      SoundFX.horn();
    }
    app.facingPickerOpen = false;
    app.hoverPetal = null;
    afterAction();
  }

  function doFreeTurn(delta) {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    var sel = (app.selectedId && st.units[app.selectedId]) || null;
    if (!sel || sel.status !== 'board' || sel.side !== st.activeSide) return;
    pushUndo();
    var r = tryCall(function () { return app.engine.freeTurn(sel.id, delta); });
    if (!isOk(r)) { dropUndo(); toastText('无法自由转向：' + reasonText(r)); return; }
    app.hoverPetal = null;
    SoundFX.steer();
    afterAction();
  }

  function toggleFacingPicker() {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return;
    var sel = (app.selectedId && st.units[app.selectedId]) || null;
    if (!sel || sel.status !== 'board' || sel.side !== st.activeSide) { toastText('请先选择一艘己方舰船'); return; }
    app.facingPickerOpen = !app.facingPickerOpen;
    app.hoverPetal = null;
    SoundFX.click();
    renderAll();
  }

  function doTurnInPlace(facing) {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    var sel = (app.selectedId && st.units[app.selectedId]) || null;
    if (!sel || sel.status !== 'board' || sel.side !== st.activeSide) return;
    pushUndo();
    var r = tryCall(function () { return app.engine.turnInPlace(sel.id, facing); });
    if (!isOk(r)) { dropUndo(); toastText('无法原地转向：' + reasonText(r)); return; }
    app.facingPickerOpen = false;
    app.hoverPetal = null;
    SoundFX.steer();
    afterAction();
  }

  function doFireTorpedo(id) {
    if (!isHumanControl()) return;
    var r = tryCall(function () { return app.engine.fireTorpedo(id); });
    if (!isOk(r)) { toastText('无法雷击：' + reasonText(r)); return; }
    app.undoStack = [];
    app.facingPickerOpen = false;
    playTorpedoResult(r);
    afterAction();
  }

  function afterFireSelChange() {
    var eng = app.engine, st = eng.state, mode = st.phase;
    var boostOk = false;
    if (app.selectedAttackers.length) {
      var b = tryCall(function () { return eng.canUseGermanBoost(app.selectedAttackers, mode); });
      boostOk = !!(b && b.ok);
    }
    if (!boostOk) app.useBoost = false;
    if (app.selectedAttackers.length && app.selectedTargetId) {
      var pv = tryCall(function () { return eng.previewFire(app.selectedAttackers, app.selectedTargetId, mode, { useGermanBoost: !!app.useBoost }); });
      if (!(pv && pv.ok)) app.selectedTargetId = null;
    } else if (!app.selectedAttackers.length) app.selectedTargetId = null;

    // Auto-lock mandatory same-hex enemy target so close-quarters firing takes 1 click!
    var autoLocked = false;
    if (app.selectedAttackers.length && !app.selectedTargetId) {
      var sameHexCandidates = [];
      for (var i = 0; i < app.selectedAttackers.length; i++) {
        var au = st.units[app.selectedAttackers[i]];
        if (!au || au.status !== 'board') continue;
        var here = boardUnitsAt(st, au.col, au.row);
        for (var j = 0; j < here.length; j++) {
          if (here[j].side !== st.activeSide && !here[j].inReinforceZone && sameHexCandidates.indexOf(here[j].id) < 0) {
            sameHexCandidates.push(here[j].id);
          }
        }
      }
      for (var k = 0; k < sameHexCandidates.length; k++) {
        var pv2 = tryCall(function () { return eng.previewFire(app.selectedAttackers, sameHexCandidates[k], mode, { useGermanBoost: !!app.useBoost }); });
        if (pv2 && pv2.ok) {
          app.selectedTargetId = sameHexCandidates[k];
          autoLocked = true;
          break;
        }
      }
    }
    if (autoLocked) SoundFX.telegraph();
    else SoundFX.click();
    renderAll();
  }

  function handleFireSelect(id) {
    var eng = app.engine, st = eng.state, mode = st.phase;
    var unit = st.units[id];
    if (!unit) return;
    if (unit.side !== st.activeSide || unit.status !== 'board') { app.selectedId = id; renderAll(); return; }
    if (unit.inReinforceZone) { app.selectedId = id; toastText('增援区内的舰船不可射击'); renderAll(); return; }
    if (app.selectedAttackers.indexOf(id) >= 0) {
      app.selectedAttackers = app.selectedAttackers.filter(function (x) { return x !== id; });
      app.selectedId = app.selectedAttackers.length ? app.selectedAttackers[app.selectedAttackers.length - 1] : id;
      afterFireSelChange();
      return;
    }
    var vt = getValidTargetsSafe(id, mode);
    if (!vt.length) {
      app.selectedId = id;
      toastText(unit.firedThisPhase ? unitLabel(unit) + ' 本阶段已射击' : (unit.type === 'destroyer' ? '驱逐舰不参与炮战射击（可在主动移动阶段发射鱼雷）' : unitLabel(unit) + ' 没有合法射击目标（射程 / 视线 / 分火规则）'));
      renderAll();
      return;
    }
    if (mode === 'REACT_FIRE') app.selectedAttackers = [id];
    else if (app.selectedAttackers.indexOf(id) < 0) app.selectedAttackers.push(id);
    app.selectedId = id;
    afterFireSelChange();
  }

  function doExecuteFire() {
    if (!isHumanControl()) return;
    var eng = app.engine, st = eng.state, mode = fireModeOfPhase(st.phase);
    if (!mode) return;
    var fs = app.fireState;
    if (!fs) { renderAll(); return; }
    var attackers = fs.attackers.slice();
    if (!attackers.length) { toastText('请先选择开火的己方舰船'); return; }
    var targetId = fs.targetId || app.selectedTargetId;
    if (!targetId) { toastText('请点击红框敌方目标'); return; }
    if (!(fs.preview && fs.preview.ok)) { toastText('无法开火：' + reasonText(fs.preview)); return; }
    var useBoost = !!app.useBoost && !!fs.boostOk;
    var r = tryCall(function () { return eng.executeFire(attackers, targetId, { useGermanBoost: useBoost }); });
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
      toastText('仍有舰队将受动量/堆叠惩罚，再点一次确认结束');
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
    if (!cand || !cand.selectable) { toastText('该边不可用，请选择高亮的边'); return; }
    var pzType = pz.type;
    var r = tryCall(function () { return app.engine.chooseZoneEdge(edge); });
    if (!isOk(r)) { toastText('无法选择区域：' + reasonText(r)); return; }
    SoundFX.telegraph();
    describeZoneChoiceResult(r, null, pzType);
    afterAction();
  }

  function handleSetupHex(col, row) {
    var st = app.engine.state;
    var next = getSetupNext(st);
    if (!next) {
      var unitsHere = boardUnitsAt(st, col, row);
      if (unitsHere.length) {
        app.setupFacingSide = unitsHere[0].side;
        app.selectedId = unitsHere[0].id;
        toastText('已切换调整 ' + SIDE_NAME[app.setupFacingSide] + ' 统一初始朝向');
        renderAll();
        return;
      }
      toastText('全部舰船已就位 — 可点击舰船调整该方朝向，或点击「完成部署」开始战斗');
      return;
    }
    var chk = tryCall(function () { return app.engine.canPlaceCustomUnit(next, col, row); });
    if (!isOk(chk)) { toastText('无法放置：' + reasonText(chk)); return; }
    var r = tryCall(function () { return app.engine.placeCustomUnit(next, col, row); });
    if (!isOk(r)) { toastText('无法放置：' + reasonText(r)); return; }
    app.setupFacingSide = st.units[next].side;
    SoundFX.click();
    addCallout(col, row, '就位!', '#7dffb5', 40);
    var nnext = getSetupNext(app.engine.state);
    if (!nnext) {
      app.setupFacingSide = 'DE';
      SoundFX.telegraph();
      toastText('全部先遣舰已就位 — 可调整德/英统一朝向，或点击「完成部署」开战');
    }
    renderAll();
  }

  function finishSetup() {
    if (!isHumanControl()) return;
    var st = app.engine.state;
    if (st.phase !== 'SETUP') return;
    var val = tryCall(function () { return app.engine.validateCustomSetup(); });
    if (!(val && val.ok)) {
      toastText('尚未完成部署：' + ((val && val.errors) || []).map(function (e) { return setupErrorText(e, st); }).join('；'));
      return;
    }
    var r = tryCall(function () { return app.engine.finishCustomSetup(); });
    if (!isOk(r)) { toastText('无法开始战斗：' + reasonText(r)); return; }
    SoundFX.horn();
    app.undoStack = [];
    afterAction();
  }

  /* ---- hex click routing (Scheme B: step-by-step on-ship compass) ---- */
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
          var order0 = ownHere.slice().sort(byId);
          var idx = 0;
          for (var i = 0; i < order0.length; i++) { if (order0[i].id === selOwn.id) { idx = i; break; } }
          app.selectedId = order0[(idx + 1) % order0.length].id;
          app.lastClickHex = key;
          app.facingPickerOpen = false;
          SoundFX.click();
          renderAll();
        } else {
          // Click already-selected single ship -> toggle on-ship 6-way compass petals!
          var ms0 = app.moveState;
          if (ms0 && ms0.inPlaceFacings && ms0.inPlaceFacings.length) {
            app.facingPickerOpen = !app.facingPickerOpen;
            SoundFX.click();
            renderAll();
          } else {
            toastText(selOwn.usedInPlaceTurn ? '本阶段已使用过同格原地转向' : '当前移动力不足以原地转向');
          }
        }
        return;
      }
      if (app.facingPickerOpen) {
        app.facingPickerOpen = false;
        SoundFX.click();
        renderAll();
        return;
      }
      var ms = app.moveState;
      var fwdKey = ms ? ms.fwdKey : null;
      // 1) Torpedo launch into forward enemy hex (destroyer in MAIN_MOVE)
      if (fwdKey === key && ms && ms.canTorp) {
        doFireTorpedo(selOwn.id);
        return;
      }
      // 2) Clicking another friendly ship selects it (avoids accidental stacking; use W / 前进 to pass through)
      if (ownHere.length) {
        app.selectedId = ownHere.slice().sort(byId)[0].id;
        app.lastClickHex = key;
        app.facingPickerOpen = false;
        SoundFX.click();
        renderAll();
        return;
      }
      // 3) Free reposition within own reinforce zone (empty hex)
      if (ms && ms.repositionKeys && ms.repositionKeys.indexOf(key) >= 0) {
        var rr = tryCall(function () { return eng.repositionReinforcement(selOwn.id, col, row, selOwn.facing); });
        if (isOk(rr)) { SoundFX.steer(); addCallout(col, row, '重新编组', '#b9ffd9', 40); afterAction(); return; }
        if (rr && rr.ok === false) { toastText('无法调整位置：' + reasonText(rr)); return; }
      }
      // 4) Scheme B: Direct 1-hex forward step ONLY on the single highlighted bow hex!
      if (fwdKey === key && ms && ms.canStep) {
        doStepForward(selOwn.id);
        return;
      }
      // 5) Clicking an enemy ship elsewhere inspects its dossier
      if (unitsHere.length) { app.selectedId = unitsHere[0].id; app.lastClickHex = key; SoundFX.click(); renderAll(); return; }
      return;
    }
    if (ownHere.length) {
      var order = ownHere.slice().sort(byId), pick = order[0];
      if (app.lastClickHex === key && order.length > 1) {
        var j = -1;
        for (var k = 0; k < order.length; k++) { if (order[k].id === app.selectedId) { j = k; break; } }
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
    if (!unitsHere.length) {
      if (app.selectedTargetId || app.lastClickHex) { app.selectedTargetId = null; app.lastClickHex = null; renderAll(); }
      return;
    }

    function tryTargetEnemyHere() {
      var chosen = null, lastPv = null;
      for (var e = 0; e < enemies.length; e++) {
        var pv = tryCall(function () { return eng.previewFire(app.selectedAttackers, enemies[e].id, mode, { useGermanBoost: !!app.useBoost }); });
        lastPv = pv;
        if (pv && pv.ok) { chosen = enemies[e].id; break; }
      }
      return { chosen: chosen, lastPv: lastPv };
    }

    // Check if an enemy in this hex is a valid target for currently selected attackers
    var enemyCheck = (enemies.length && app.selectedAttackers.length) ? tryTargetEnemyHere() : { chosen: null, lastPv: null };
    var eligibleUnselectedFriendly = friendly.filter(function (u) {
      if (app.selectedAttackers.indexOf(u.id) >= 0) return false;
      if (u.inReinforceZone || u.firedThisPhase) return false;
      if (mode === 'REACT_FIRE' && (u.type !== 'capital' || app.selectedAttackers.length > 0)) return false;
      if (u.type === 'destroyer') return false;
      return getValidTargetsSafe(u.id, mode).length > 0;
    });

    // When both opposing ships share a hex, check which split medallion side was clicked!
    var clickedEnemySide = false;
    if (friendly.length && enemies.length && sx != null && sy != null) {
      var fPos = getUnitScreenPos(friendly[0], st, app.fit || 30);
      var ePos = getUnitScreenPos(enemies[0], st, app.fit || 30);
      if (Math.hypot(sx - ePos.x, sy - ePos.y) + 2 < Math.hypot(sx - fPos.x, sy - fPos.y)) {
        clickedEnemySide = true;
      }
    }
    var selectedAttackerInThisHex = friendly.some(function (u) { return app.selectedAttackers.indexOf(u.id) >= 0; });

    // Priority 1: If we have attackers selected and this hex holds a valid enemy target,
    // target/fire at the enemy whenever user clicked the enemy side, or no unselected eligible friendly is here,
    // or the attacker is already in this hex (same-hex melee), or this enemy is already locked!
    if (enemyCheck.chosen && (clickedEnemySide || !eligibleUnselectedFriendly.length || selectedAttackerInThisHex || app.selectedTargetId === enemyCheck.chosen)) {
      app.lastClickHex = key;
      if (app.selectedTargetId === enemyCheck.chosen) { doExecuteFire(); return; }
      app.selectedTargetId = enemyCheck.chosen;
      SoundFX.telegraph();
      renderAll();
      return;
    }

    // Priority 2: Clicking friendly units (select / add to salvo / deselect)
    if (friendly.length && !clickedEnemySide) {
      var sameHex = app.lastClickHex === key;
      var pick;
      if (eligibleUnselectedFriendly.length) {
        pick = eligibleUnselectedFriendly[0];
      } else if (sameHex && friendly.some(function (u) { return u.id === app.selectedId; })) {
        if (friendly.length === 1) { app.lastClickHex = null; handleFireSelect(friendly[0].id); return; }
        var idx = 0;
        for (var i = 0; i < friendly.length; i++) { if (friendly[i].id === app.selectedId) { idx = i; break; } }
        pick = friendly[(idx + 1) % friendly.length];
        if (app.selectedAttackers.indexOf(pick.id) >= 0) { app.lastClickHex = null; handleFireSelect(pick.id); return; }
      } else {
        pick = friendly[0];
      }
      app.lastClickHex = key;
      handleFireSelect(pick.id);
      return;
    }

    // Priority 3: Enemy targeting (or clear Chinese explanation if illegal)
    app.lastClickHex = key;
    if (!enemies.length) return;
    if (!app.selectedAttackers.length) { app.selectedTargetId = null; toastText('请先点击己方主力舰 / 巡洋舰选择开火单位'); renderAll(); return; }
    if (!enemyCheck.chosen) { toastText('无法攻击该目标：' + reasonText(enemyCheck.lastPv)); renderAll(); return; }
    if (app.selectedTargetId === enemyCheck.chosen) { doExecuteFire(); return; }
    app.selectedTargetId = enemyCheck.chosen;
    SoundFX.telegraph();
    renderAll();
  }

  function handleHexClick(col, row, sx, sy) {
    if (!app.engine) return;
    var st = app.engine.state;
    if (st.phase === 'GAME_OVER' || !isHumanControl()) return;
    var key = D.hexKey(col, row);
    app.hoverHex = { col: col, row: row, key: key };
    if (st.phase === 'SETUP') { handleSetupHex(col, row); return; }
    if (st.phase === 'PREP_CHOOSE_ZONE') {
      var pz = st.pendingZoneChoice;
      if (!pz) return;
      var cand = (pz.candidates || []).filter(function (c) { return c.hexKeys && c.hexKeys.indexOf(key) >= 0; })[0];
      if (cand && cand.selectable) chooseZone(cand.edge);
      else if (cand) toastText('该边不可用，请选择其他高亮边');
      return;
    }
    if (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE') { handleMoveHex(col, row); return; }
    if (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') { handleFireHex(col, row, sx, sy); return; }
  }

  function onRosterUnitClick(id) {
    if (!app.engine) return;
    var st = app.engine.state;
    var u = st.units[id];
    if (!u) return;
    if (isMobileLayout() && app.sheetOpen) closeSheet();
    if (st.phase === 'SETUP') { app.selectedId = id; SoundFX.click(); renderAll(); return; }
    if (isHumanControl() && (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') && u.status === 'board') {
      if (u.side === st.activeSide) {
        app.lastClickHex = null;
        handleFireSelect(id);
        return;
      } else if (app.selectedAttackers.length) {
        var pv = tryCall(function () { return app.engine.previewFire(app.selectedAttackers, u.id, st.phase, { useGermanBoost: !!app.useBoost }); });
        if (pv && pv.ok) {
          if (app.selectedTargetId === u.id) { doExecuteFire(); return; }
          app.selectedTargetId = u.id;
          app.selectedId = u.id;
          SoundFX.telegraph();
          renderAll();
          return;
        } else {
          app.selectedId = u.id;
          toastText('无法攻击该目标：' + reasonText(pv));
          renderAll();
          return;
        }
      }
    }
    app.selectedId = id;
    app.lastClickHex = null;
    SoundFX.click();
    renderAll();
  }

  /* ------------------------------------------------------------------ *
   * 12. Tabs & modals
   * ------------------------------------------------------------------ */
  function switchTab(tab) {
    var tabs = [['units', els.rtabUnits, els.tabUnits], ['reinforce', els.rtabReinforce, els.tabReinforce], ['log', els.rtabLog, els.tabLog]];
    tabs.forEach(function (t) {
      var on = t[0] === tab;
      if (t[1]) { t[1].classList.toggle('is-active', on); t[1].setAttribute('aria-selected', on ? 'true' : 'false'); }
      if (t[2]) t[2].hidden = !on;
    });
  }
  function openModal(m) { if (m) m.classList.add('is-open'); }
  function closeModal(m) { if (m) m.classList.remove('is-open'); }
  function closeAllModals() { closeModal(els.newGameModal); closeModal(els.aidModal); closeModal(els.gameOverModal); }

  function openGameOver() {
    if (!app.engine) return;
    if (els.gameOverModal && els.gameOverModal.classList.contains('is-open')) return;
    var st = app.engine.state;
    var sc = st.score || tryCall(function () { return app.engine.computeScore(); }) || {};
    var winner = st.winner || ((sc.diff || 0) >= 3 ? 'DE' : 'GB');
    var tone = winner === 'DE' ? '#ffd66b' : '#ff9a9a';
    var title = SIDE_FULL[winner] + '（' + SIDE_NAME[winner] + '）胜利';
    if (app.mode === 'ai') title = (winner === app.playerSide ? '胜利！' : '战败…') + ' ' + title;
    if (els.goTitle) { els.goTitle.textContent = title; els.goTitle.style.color = tone; }
    if (els.goSubtitle) {
      els.goSubtitle.textContent = '第 ' + st.turn + ' 回合 · 德军 ' + (sc.deVP || 0) + ' : ' + (sc.gbVP || 0) + ' 英军 · 差值 ' + signed(sc.diff || 0) + '（德军净胜 ≥ 3 判德军胜，否则英军胜）';
    }
    if (els.goScoreTable) {
      var cellL = 'padding:6px 9px;border-bottom:1px solid rgba(255,255,255,0.08);text-align:left';
      var cellD = 'padding:6px 9px;border-bottom:1px solid rgba(255,255,255,0.08);text-align:right;color:#f6de9d;font-weight:700';
      var cellG = 'padding:6px 9px;border-bottom:1px solid rgba(255,255,255,0.08);text-align:right;color:#ffb3b3;font-weight:700';
      var head = 'padding:6px 9px;font-size:11px;letter-spacing:1px;opacity:.7;border-bottom:1px solid rgba(255,255,255,0.2);text-align:right';
      var deCapVP = 2 * Math.floor((sc.gbCapitalLost || 0) / 2);
      var gbCapVP = (sc.deCapitalLost || 0);
      var rows = '';
      rows += '<tr><td style="' + cellL + '">损失主力舰实力</td><td style="' + cellD + '">' + (sc.deCapitalLost || 0) + '</td><td style="' + cellG + '">' + (sc.gbCapitalLost || 0) + '</td></tr>';
      rows += '<tr><td style="' + cellL + '">损失非主力舰实力</td><td style="' + cellD + '">' + (sc.deNonCapLost || 0) + '</td><td style="' + cellG + '">' + (sc.gbNonCapLost || 0) + '</td></tr>';
      rows += '<tr><td style="' + cellL + '">主力舰积分（VP）</td><td style="' + cellD + '">' + deCapVP + '</td><td style="' + cellG + '">' + gbCapVP + '</td></tr>';
      rows += '<tr><td style="' + cellL + '">非主力舰优势 +1</td><td style="' + cellD + '">' + (sc.nonCapBonusSide === 'DE' ? '+1' : '0') + '</td><td style="' + cellG + '">' + (sc.nonCapBonusSide === 'GB' ? '+1' : '0') + '</td></tr>';
      rows += '<tr><td style="' + cellL + ';font-weight:800;border-bottom:none">总分</td><td style="' + cellD + ';font-size:16px;border-bottom:none">' + (sc.deVP || 0) + '</td><td style="' + cellG + ';font-size:16px;border-bottom:none">' + (sc.gbVP || 0) + '</td></tr>';
      els.goScoreTable.innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr><th style="' + head + ';text-align:left">结算项目</th><th style="' + head + '">德军</th><th style="' + head + '">英军</th></tr></thead><tbody>' + rows + '</tbody></table>';
    }
    openModal(els.gameOverModal);
    if (app.mode === 'ai' && winner !== app.playerSide) SoundFX.defeat(); else SoundFX.fanfare();
  }

  function ruleCheckboxMap() {
    return { lateFeast: 'opt_lateFeast', germanBoost: 'opt_germanBoost', britishBoost: 'opt_britishBoost', northSeaNight: 'opt_northSeaNight', dividedFire: 'opt_dividedFire' };
  }
  function updateModalModeUi() {
    var modeEl = els.newGameModal ? els.newGameModal.querySelector('input[name="mode"]:checked') : null;
    var hot = !!(modeEl && modeEl.value === 'hotseat');
    if (els.playerSideSelect) els.playerSideSelect.disabled = hot;
    if (els.aiDiffSelect) els.aiDiffSelect.disabled = hot;
  }
  function syncNewGameForm() {
    var cfg = app.config || defaultConfig();
    if (els.newGameModal) {
      var radios = els.newGameModal.querySelectorAll('input[name="mode"]');
      for (var i = 0; i < radios.length; i++) radios[i].checked = (radios[i].value === cfg.mode);
    }
    if (els.playerSideSelect) els.playerSideSelect.value = cfg.playerSide;
    if (els.aiDiffSelect) els.aiDiffSelect.value = cfg.difficulty;
    if (els.setupModeSelect) els.setupModeSelect.value = cfg.setupMode;
    var map = ruleCheckboxMap();
    Object.keys(map).forEach(function (k) { var el = $(map[k]); if (el) el.checked = !!(cfg.rules && cfg.rules[k]); });
    updateModalModeUi();
  }
  function startGameFromModal() {
    var modeEl = els.newGameModal ? els.newGameModal.querySelector('input[name="mode"]:checked') : null;
    var mode = (modeEl && modeEl.value === 'hotseat') ? 'hotseat' : 'ai';
    var rules = {};
    var map = ruleCheckboxMap();
    Object.keys(map).forEach(function (k) { var el = $(map[k]); rules[k] = !!(el && el.checked); });
    var cfg = {
      mode: mode,
      playerSide: els.playerSideSelect ? els.playerSideSelect.value : 'DE',
      difficulty: els.aiDiffSelect ? els.aiDiffSelect.value : 'commander',
      setupMode: els.setupModeSelect ? els.setupModeSelect.value : 'recommended',
      rules: rules
    };
    closeModal(els.newGameModal);
    newGame(cfg);
    if (mode === 'ai') {
      var diffLabel = (AI.DIFFICULTIES && AI.DIFFICULTIES[app.difficulty]) || app.difficulty;
      toastText('新战局开始 — 你指挥' + SIDE_NAME[app.playerSide] + ' · AI：' + diffLabel + (app.setupMode === 'custom' ? ' · 自定义部署' : ''));
    } else {
      toastText('双人热座模式 — 双方轮流在同一设备上操作');
    }
  }

  /* ------------------------------------------------------------------ *
   * 13. Input binding
   * ------------------------------------------------------------------ */
  function bindCanvas() {
    var cv = els.mapCanvas;
    if (!cv) return;
    cv.style.touchAction = 'none';
    try { ctx2d = cv.getContext('2d'); } catch (e) { ctx2d = null; }
    var getPos = function (e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    var pointers = new Map();
    var pinch = { active: false, lastDist: 0, lastMidX: 0, lastMidY: 0, suppressTap: false };

    function pinchStats() {
      var vals = Array.from(pointers.values());
      var a = vals[0], b = vals[1];
      return {
        dist: Math.hypot(b.x - a.x, b.y - a.y),
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2
      };
    }

    cv.addEventListener('pointerdown', function (e) {
      SoundFX.ensure();
      if (e.button === 1 || e.button === 2) e.preventDefault();
      var p = getPos(e);
      pointers.set(e.pointerId, { x: p[0], y: p[1] });
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      if (pointers.size >= 2) {
        var ps = pinchStats();
        pinch.active = true;
        pinch.suppressTap = true;
        pinch.lastDist = ps.dist;
        pinch.lastMidX = ps.midX;
        pinch.lastMidY = ps.midY;
        app.drag.down = false; app.drag.moved = false; app.drag.pointerId = null;
        app.hoverHex = null; app.hoverPetal = null;
        return;
      }
      app.drag.down = true; app.drag.button = e.button; app.drag.pointerId = e.pointerId; app.drag.pointerType = e.pointerType || 'mouse';
      app.drag.startX = p[0]; app.drag.startY = p[1]; app.drag.lastX = p[0]; app.drag.lastY = p[1]; app.drag.moved = false;
    });
    cv.addEventListener('pointermove', function (e) {
      var p = getPos(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: p[0], y: p[1] });
      if (pinch.active && pointers.size >= 2) {
        var ps = pinchStats();
        app.view.panX += ps.midX - pinch.lastMidX;
        app.view.panY += ps.midY - pinch.lastMidY;
        if (pinch.lastDist > 10 && ps.dist > 10) {
          zoomBy(ps.dist / pinch.lastDist, ps.midX, ps.midY);
        }
        pinch.lastDist = ps.dist;
        pinch.lastMidX = ps.midX;
        pinch.lastMidY = ps.midY;
        return;
      }
      if (app.drag.down && e.pointerId === app.drag.pointerId) {
        var dx = p[0] - app.drag.lastX, dy = p[1] - app.drag.lastY;
        var thresh = app.drag.pointerType === 'touch' ? 9 : 6;
        if (!app.drag.moved && Math.hypot(p[0] - app.drag.startX, p[1] - app.drag.startY) > thresh) app.drag.moved = true;
        if (app.drag.moved) { app.view.panX += dx; app.view.panY += dy; app.hoverHex = null; app.hoverPetal = null; }
        app.drag.lastX = p[0]; app.drag.lastY = p[1];
      } else if (!pinch.active && e.pointerType !== 'touch') {
        var pt = hitTestFacingPetal(p[0], p[1]);
        if (pt) {
          app.hoverPetal = pt;
          app.hoverHex = null;
          cv.style.cursor = 'pointer';
        } else {
          app.hoverPetal = null;
          var h = screenToHex(p[0], p[1]);
          app.hoverHex = h ? { col: h.col, row: h.row, key: h.key } : null;
          var clickable = !!(h && app.engine && isHumanControl() && app.engine.state.phase !== 'GAME_OVER');
          cv.style.cursor = clickable ? 'pointer' : 'default';
        }
      }
    });
    var endDrag = function (e) {
      pointers.delete(e.pointerId);
      try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
      if (pinch.active || pinch.suppressTap) {
        if (pointers.size < 2) pinch.active = false;
        if (pointers.size === 0) pinch.suppressTap = false;
        app.drag.down = false; app.drag.moved = false; app.drag.pointerId = null;
        return;
      }
      if (!app.drag.down || e.pointerId !== app.drag.pointerId) return;
      var wasLeftClick = (e.type === 'pointerup' && (e.button === 0 || e.pointerType === 'touch') && !app.drag.moved);
      var wasRightClick = (e.type === 'pointerup' && e.button === 2 && !app.drag.moved);
      app.drag.down = false; app.drag.button = -1; app.drag.pointerId = null;
      if (wasLeftClick) {
        var p = getPos(e);
        var pt = hitTestFacingPetal(p[0], p[1]);
        if (pt) {
          if (pt.kind === 'free') doFreeTurn(pt.delta);
          else if (pt.kind === 'inPlace') doTurnInPlace(pt.facing);
        } else {
          var h = screenToHex(p[0], p[1]);
          if (h) handleHexClick(h.col, h.row, p[0], p[1]);
        }
      } else if (wasRightClick && app.facingPickerOpen) {
        app.facingPickerOpen = false;
        app.hoverPetal = null;
        SoundFX.click();
        renderAll();
      }
      app.drag.moved = false;
    };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('pointerleave', function () { if (!app.drag.down) { app.hoverHex = null; app.hoverPetal = null; } });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = getPos(e);
      zoomBy(Math.exp(-e.deltaY * 0.0012), p[0], p[1]);
    }, { passive: false });
  }

  function onKeyDown(e) {
    var key = e.key;
    var modals = [els.newGameModal, els.aidModal, els.gameOverModal];
    if (key === 'Escape' || key === 'Esc') {
      var closed = false;
      modals.forEach(function (m) { if (m && m.classList.contains('is-open')) { closeModal(m); closed = true; } });
      if (closed) { e.preventDefault(); return; }
      if (app.sheetOpen) { closeSheet(); e.preventDefault(); return; }
      if (app.facingPickerOpen) { app.facingPickerOpen = false; SoundFX.click(); renderAll(); e.preventDefault(); return; }
      if (app.selectedTargetId) { app.selectedTargetId = null; renderAll(); e.preventDefault(); return; }
      return;
    }
    var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (modals.some(function (m) { return m && m.classList.contains('is-open'); })) return;
    if (!app.engine || !isHumanControl()) return;
    var st = app.engine.state, phase = st.phase;
    var k = key.length === 1 ? key.toLowerCase() : key;
    if (k === 'z') { if (app.undoStack.length) { e.preventDefault(); doUndo(); } return; }
    if (phase === 'MAIN_MOVE' || phase === 'REACT_MOVE') {
      if (app.facingPickerOpen && k >= '1' && k <= '6') { e.preventDefault(); doTurnInPlace(parseInt(k, 10)); return; }
      if (k === 'w' || k === ' ' || k === 'arrowup') { e.preventDefault(); if (app.moveState) doStepForward(app.moveState.unitId); return; }
      if (k === 'q' || k === 'a') { e.preventDefault(); doFreeTurn(-1); return; }
      if (k === 'e' || k === 'd') { e.preventDefault(); doFreeTurn(1); return; }
      if (k === 't' && phase === 'MAIN_MOVE') { e.preventDefault(); if (app.moveState && app.moveState.canTorp) doFireTorpedo(app.moveState.unitId); else if (app.selectedId) toastText('无法雷击：' + reasonText(tryCall(function () { return app.engine.canFireTorpedo(app.selectedId); }))); return; }
      if (k === 'r') { e.preventDefault(); toggleFacingPicker(); return; }
    } else if (phase === 'MAIN_FIRE' || phase === 'REACT_FIRE') {
      if (k === ' ' || k === 'enter' || k === 'f') { e.preventDefault(); doExecuteFire(); return; }
    }
  }

  function bindUi() {
    var on = function (el, ev, fn) { if (el) el.addEventListener(ev, fn); };
    on(els.btnNewGame, 'click', function () { SoundFX.ensure(); syncNewGameForm(); openModal(els.newGameModal); });
    on(els.btnAid, 'click', function () { SoundFX.ensure(); SoundFX.click(); openModal(els.aidModal); });
    on(els.btnSound, 'click', function () { app.soundOn = !app.soundOn; SoundFX.click(); renderAll(); });
    on(els.btnZoomIn, 'click', function () { SoundFX.ensure(); zoomBy(1.25); SoundFX.click(); });
    on(els.btnZoomOut, 'click', function () { SoundFX.ensure(); zoomBy(1 / 1.25); SoundFX.click(); });
    on(els.btnResetView, 'click', function () { app.view.zoom = 1; app.view.panX = 0; app.view.panY = 0; SoundFX.click(); });
    on(els.btnToggleCoords, 'click', function () { app.showCoords = !app.showCoords; SoundFX.click(); renderAll(); });
    on(els.btnToggleArcs, 'click', function () { app.showArcs = !app.showArcs; SoundFX.click(); renderAll(); });

    // mobile bottom command bar & slide-up Admiralty sheet
    on(els.btnMobDossier, 'click', function () { SoundFX.ensure(); SoundFX.click(); openSheet('dossier'); });
    on(els.btnMobRoster, 'click', function () { SoundFX.ensure(); SoundFX.click(); openSheet('roster'); });
    on(els.btnMobUndo, 'click', function () { SoundFX.ensure(); doUndo(); });
    on(els.btnMobEndPhase, 'click', function () { SoundFX.ensure(); doEndPhase(); });
    on(els.btnCloseSheet, 'click', function () { SoundFX.click(); closeSheet(); });
    on(els.sheetBackdrop, 'click', function () { SoundFX.click(); closeSheet(); });
    on(els.sheetSeg, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.sseg-btn[data-sheet-view]') : null;
      if (!b) return;
      SoundFX.click();
      setSheetView(b.getAttribute('data-sheet-view'));
    });
    if (els.sheetHead) {
      var sy0 = null;
      els.sheetHead.addEventListener('pointerdown', function (e) { sy0 = e.clientY; });
      els.sheetHead.addEventListener('pointerup', function (e) {
        if (sy0 != null && e.clientY - sy0 > 42) { SoundFX.click(); closeSheet(); }
        sy0 = null;
      });
      els.sheetHead.addEventListener('pointercancel', function () { sy0 = null; });
    }
    window.addEventListener('resize', function () {
      var mob = isMobileLayout();
      if (!mob && app.sheetOpen) closeSheet();
      if (app.lastMobLayout !== mob) {
        app.lastMobLayout = mob;
        renderAll();
      }
    });

    // setup bar
    on(els.setupFacingGroup, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.face-btn') : null;
      if (!b || b.disabled) return;
      var st = app.engine && app.engine.state;
      if (!st || st.phase !== 'SETUP') return;
      var f = parseInt(b.getAttribute('data-facing'), 10);
      var side = getSetupFacingSide(st);
      var r = tryCall(function () { return app.engine.setCustomFacing(side, f); });
      if (isOk(r)) { SoundFX.click(); renderAll(); } else toastText('无法设置朝向：' + reasonText(r));
    });
    on(els.btnUseRecommended, 'click', function () {
      SoundFX.ensure();
      var cfg = Object.assign({}, app.config, { setupMode: 'recommended', rules: Object.assign({}, app.config.rules) });
      newGame(cfg);
      toastText('已切换为官方推荐开局');
    });
    on(els.btnFinishSetup, 'click', function () { SoundFX.ensure(); finishSetup(); });

    // zone bar
    on(els.zoneButtons, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-edge]') : null;
      if (!b || b.disabled) return;
      SoundFX.ensure();
      chooseZone(b.getAttribute('data-edge'));
    });

    // move controls
    on(els.facingPicker, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.face-btn') : null;
      if (!b || b.disabled) return;
      SoundFX.ensure();
      doTurnInPlace(parseInt(b.getAttribute('data-facing'), 10));
    });
    on(els.btnStepForward, 'click', function () { SoundFX.ensure(); if (app.moveState) doStepForward(app.moveState.unitId); });
    on(els.btnFreeLeft, 'click', function () { SoundFX.ensure(); doFreeTurn(-1); });
    on(els.btnFreeRight, 'click', function () { SoundFX.ensure(); doFreeTurn(1); });
    on(els.btnTurnInPlace, 'click', function () { SoundFX.ensure(); toggleFacingPicker(); });
    on(els.btnTorpedo, 'click', function () {
      SoundFX.ensure();
      if (!isHumanControl()) return;
      if (app.moveState && app.moveState.canTorp) { doFireTorpedo(app.moveState.unitId); return; }
      if (app.moveState) toastText('无法雷击：' + reasonText(tryCall(function () { return app.engine.canFireTorpedo(app.moveState.unitId); })));
    });

    // fire controls
    on(els.btnToggleBoost, 'click', function () {
      if (!app.fireState || !app.fireState.boostOk || !app.fireState.attackers.length) return;
      app.useBoost = !app.useBoost;
      SoundFX.click();
      renderAll();
    });
    on(els.btnExecuteFire, 'click', function () { SoundFX.ensure(); doExecuteFire(); });
    on(els.btnClearFire, 'click', function () {
      SoundFX.ensure();
      app.selectedAttackers = []; app.selectedTargetId = null; app.useBoost = false; app.lastClickHex = null;
      SoundFX.click();
      renderAll();
    });

    // phase panel
    on(els.btnEndPhase, 'click', function () { SoundFX.ensure(); doEndPhase(); });
    on(els.btnUndo, 'click', function () { SoundFX.ensure(); doUndo(); });

    // roster
    on(els.tabUnits, 'click', function (e) {
      var li = e.target && e.target.closest ? e.target.closest('[data-unit-id]') : null;
      if (!li) return;
      SoundFX.ensure();
      onRosterUnitClick(li.getAttribute('data-unit-id'));
    });
    on(els.tabUnits, 'keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var li = e.target && e.target.closest ? e.target.closest('[data-unit-id]') : null;
      if (!li) return;
      e.preventDefault();
      onRosterUnitClick(li.getAttribute('data-unit-id'));
    });

    // tabs
    on(els.rosterTabs, 'click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
      if (!b) return;
      SoundFX.click();
      switchTab(b.getAttribute('data-tab'));
    });

    // modals
    on(els.btnStartGame, 'click', function () { SoundFX.ensure(); startGameFromModal(); });
    on(els.btnInspectBoard, 'click', function () { closeModal(els.gameOverModal); });
    on(els.btnPlayAgain, 'click', function () {
      SoundFX.ensure();
      var cfg = Object.assign({}, app.config, { rules: Object.assign({}, app.config.rules) });
      newGame(cfg);
      toastText('新战局开始 — ' + (cfg.mode === 'ai' ? '你指挥' + SIDE_NAME[app.playerSide] : '双人热座'));
    });
    [els.newGameModal, els.aidModal, els.gameOverModal].forEach(function (m) {
      if (m) m.addEventListener('click', function (e) { if (e.target === m) closeModal(m); });
    });
    if (els.newGameModal) els.newGameModal.addEventListener('change', function (e) { if (e.target && e.target.name === 'mode') updateModalModeUi(); });
    document.addEventListener('click', function (e) {
      var closer = (e.target && e.target.closest) ? e.target.closest('[data-close-modal]') : null;
      if (!closer) return;
      [els.newGameModal, els.aidModal, els.gameOverModal].forEach(function (m) { if (m && m.contains(closer)) closeModal(m); });
    });
    document.addEventListener('keydown', onKeyDown);
  }

  /* ------------------------------------------------------------------ *
   * 14. Bootstrap
   * ------------------------------------------------------------------ */
  function rafLoop(now) {
    try { draw(now); } catch (e) { if (!rafLoop._warned) { rafLoop._warned = true; console.error('[Jutland] draw error:', e); } }
    window.requestAnimationFrame(rafLoop);
  }

  function init() {
    cacheEls();
    if (els.mapCanvas) {
      els.mapCanvas.style.display = 'block';
      els.mapCanvas.style.width = '100%';
      els.mapCanvas.style.height = '100%';
    }
    bindCanvas();
    bindUi();
    app.lastMobLayout = isMobileLayout();
    syncSheetUi();
    switchTab('units');
    if (els.btnToggleCoords) els.btnToggleCoords.classList.add('is-active');
    if (els.btnToggleArcs) els.btnToggleArcs.classList.add('is-active');
    // start immediately into a playable game (DE vs AI commander, recommended setup)
    newGame(defaultConfig());
    syncNewGameForm();
    window.requestAnimationFrame(rafLoop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
