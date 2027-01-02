/*!
 * engine.js — 困兽犹斗 · 日德兰海战 (The Beast in Cage: Battle of Jutland 1916)
 * Game rules engine (rules-faithful to SPEC.md). UMD, zero dependencies:
 *   - Browser: window.JutlandEngine (consumes window.JutlandData)
 *   - Node:    module.exports = require('./engine.js') (requires ./data.js)
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.JutlandEngine = factory(root.JutlandData);
  }
})(typeof self !== 'undefined' ? self : this, function (Data) {
  'use strict';

  var EPS = 1e-9;
  var MAX_LOG = 300;

  /* ------------------------------------------------------------------ */
  /* small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function otherSide(side) { return side === 'DE' ? 'GB' : 'DE'; }

  function inBounds(col, row) {
    if (!isInt(col) || !isInt(row)) return false;
    if (col < 0 || col >= Data.COLS) return false;
    var rows = (col & 1) ? Data.ROWS_ODD : Data.ROWS_EVEN;
    return row >= 0 && row < rows;
  }

  function isInt(v) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v;
  }

  function round2(v) { return Math.round(v * 100) / 100; }
  function wrapFacing(f) { return ((Math.round(f) - 1) % 6 + 6) % 6 + 1; }
  function deepCopy(o) { return JSON.parse(JSON.stringify(o)); }

  function inwardFacing(edge) {
    return { top: 4, bottom: 1, left: 3, right: 5 }[edge] || 1;
  }

  var TYPE_RANK = { destroyer: 0, cruiser: 1, capital: 2 };

  function emptyLosses() {
    return {
      DE: { capital: 0, nonCapital: 0 },
      GB: { capital: 0, nonCapital: 0 }
    };
  }

  function emptyScore() {
    return {
      deVP: 0, gbVP: 0, diff: 0,
      deCapitalLost: 0, gbCapitalLost: 0,
      deNonCapLost: 0, gbNonCapLost: 0,
      nonCapBonusSide: null
    };
  }

  /* ------------------------------------------------------------------ */
  /* constructor                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * new JutlandEngine({ rng, optionalRules, setupMode, autoStart })
   *   rng           : () => number in [0,1) (default Math.random)
   *   optionalRules : { lateFeast, germanBoost, britishBoost, northSeaNight, dividedFire }
   *   setupMode     : 'recommended' (default) | 'custom'
   *   autoStart     : internal (default true). When false, the constructor
   *                   does not run startTurnPrep()/finishCustomSetup().
   */
  function JutlandEngine(options) {
    options = options || {};
    this.rng = (typeof options.rng === 'function') ? options.rng : Math.random;
    var rules = options.optionalRules || {};
    var optionalRules = {
      lateFeast: !!rules.lateFeast,
      germanBoost: !!rules.germanBoost,
      britishBoost: !!rules.britishBoost,
      northSeaNight: !!rules.northSeaNight,
      dividedFire: !!rules.dividedFire
    };
    var setupMode = (options.setupMode === 'custom') ? 'custom' : 'recommended';
    this.state = this._createInitialState(optionalRules, setupMode);
    var autoStart = options.autoStart !== false;
    if (autoStart && setupMode === 'recommended') {
      this.startTurnPrep();
    }
  }

  /* ------------------------------------------------------------------ */
  /* state creation / (de)serialization                                  */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype._createUnit = function (def) {
    return {
      id: def.id,
      side: def.side,
      type: def.type,
      name: def.name,
      ship: def.ship,
      fullName: def.fullName,
      maxRange: def.maxRange,
      str: def.maxStr,
      maxStr: def.maxStr,
      col: null,
      row: null,
      facing: null,
      status: 'offboard', // 'board' | 'offboard' | 'destroyed' | 'retreated'
      suppressed: false,
      disrupted: false,
      inReinforceZone: false,
      enteredReinforceTurn: null,
      mp: 0,
      movedThisPhase: false,
      usedInPlaceTurn: false,
      usedTorpedo: false,
      pendingFreeTurn: false,
      firedThisPhase: false,
      targetedThisPhase: false
    };
  };

  JutlandEngine.prototype._createInitialState = function (optionalRules, setupMode) {
    var defs = Data.getActiveUnitDefs(optionalRules);
    var units = {};
    for (var i = 0; i < defs.length; i++) {
      units[defs[i].id] = this._createUnit(defs[i]);
    }
    var state = {
      turn: 1,
      phase: setupMode === 'custom' ? 'SETUP' : 'PREP_CHOOSE_ZONE',
      halfTurn: 'FIRST',
      firstPlayer: 'DE',
      secondPlayer: 'GB',
      activeSide: null,
      isNight: false,
      windDir: null,
      mistMarkers: [],
      turnTrackMist: { 1: ['m1'], 2: ['m2'], 3: ['m3'], 4: ['m4'], 5: ['m5'], 6: ['m6'] },
      germanReinforceZone: null,
      britishReinforceZone: null,
      germanRetreatZone: null,
      pendingZoneChoice: null,
      units: units,
      germanBoostUsedThisTurn: false,
      movePhasesCompletedThisTurn: { DE: 0, GB: 0 },
      pendingFireAssignments: [],
      losses: emptyLosses(),
      log: [],
      logSeq: 0,
      lastEvent: null,
      winner: null,
      score: emptyScore(),
      optionalRules: {
        lateFeast: !!optionalRules.lateFeast,
        germanBoost: !!optionalRules.germanBoost,
        britishBoost: !!optionalRules.britishBoost,
        northSeaNight: !!optionalRules.northSeaNight,
        dividedFire: !!optionalRules.dividedFire
      },
      setupMode: setupMode,
      customFacing: { GB: 3, DE: 4 },
      initiative: null
    };
    this.state = state;

    if (setupMode === 'recommended') {
      for (var k = 0; k < Data.RECOMMENDED_SETUP.length; k++) {
        var s = Data.RECOMMENDED_SETUP[k];
        var u = units[s.id];
        if (!u) continue;
        u.col = s.col;
        u.row = s.row;
        u.facing = s.facing;
        u.status = 'board';
      }
    }
    return state;
  };

  /** Deep JSON clone of the engine (same rng function). */
  JutlandEngine.prototype.clone = function () {
    var e = new JutlandEngine({
      rng: this.rng,
      optionalRules: this.state.optionalRules,
      setupMode: this.state.setupMode,
      autoStart: false
    });
    e.state = deepCopy(this.state);
    return e;
  };

  /** JSON string of the state. */
  JutlandEngine.prototype.serialize = function () {
    return JSON.stringify(this.state);
  };

  /** Restore state from a JSON string or plain object. */
  JutlandEngine.prototype.deserialize = function (data) {
    var obj = (typeof data === 'string') ? JSON.parse(data) : deepCopy(data);
    this.state = obj;
    return this.state;
  };

  /** Roll one D6 (1..6) using the injected rng. */
  JutlandEngine.prototype.rollD6 = function () {
    var v = Number(this.rng());
    if (!isFinite(v)) v = 0;
    if (v < 0) v = 0;
    if (v >= 1) v = 1 - EPS;
    return Math.floor(v * 6) + 1;
  };

  /* ------------------------------------------------------------------ */
  /* unit lookup helpers                                                 */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype.getUnit = function (id) {
    return (id && Object.prototype.hasOwnProperty.call(this.state.units, id))
      ? this.state.units[id] : null;
  };

  /** All units sorted by id. */
  JutlandEngine.prototype.getUnits = function () {
    return this._sortedUnits(null);
  };

  JutlandEngine.prototype._sortedUnits = function (filterFn) {
    var units = this.state.units;
    var ids = Object.keys(units).sort();
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var u = units[ids[i]];
      if (!filterFn || filterFn(u)) out.push(u);
    }
    return out;
  };

  /** Side that is currently moving (MAIN_MOVE -> actor, REACT_MOVE -> reactor). */
  JutlandEngine.prototype.getMovingSide = function () {
    var st = this.state;
    if (st.phase === 'MAIN_MOVE') return st.activeSide;
    if (st.phase === 'REACT_MOVE') return st.activeSide;
    return null;
  };

  /** Actor of the current half-turn (does MAIN_MOVE and MAIN_FIRE). */
  JutlandEngine.prototype.getActorSide = function () {
    return this.state.halfTurn === 'SECOND' ? this.state.secondPlayer : this.state.firstPlayer;
  };

  /** Reactor of the current half-turn (does REACT_MOVE and REACT_FIRE). */
  JutlandEngine.prototype.getReactorSide = function () {
    return this.state.halfTurn === 'SECOND' ? this.state.firstPlayer : this.state.secondPlayer;
  };

  /** On-board units (status === 'board') at a hex, sorted by id. */
  JutlandEngine.prototype.getUnitsAt = function (col, row) {
    return this._sortedUnits(function (u) {
      return u.status === 'board' && u.col === col && u.row === row;
    });
  };

  /** On-board, targetable enemy units at a hex (units in a reinforce zone are protected). */
  JutlandEngine.prototype._enemiesAt = function (col, row, side) {
    return this._sortedUnits(function (u) {
      return u.status === 'board' && u.col === col && u.row === row &&
        u.side !== side && !u.inReinforceZone;
    });
  };

  /** Reinforce zone of a side (or null). */
  JutlandEngine.prototype.getReinforceZone = function (side) {
    return side === 'DE' ? this.state.germanReinforceZone : this.state.britishReinforceZone;
  };

  JutlandEngine.prototype._hexInZone = function (col, row, zone) {
    if (!zone || !zone.hexKeys) return false;
    return zone.hexKeys.indexOf(Data.hexKey(col, row)) !== -1;
  };

  /* ------------------------------------------------------------------ */
  /* log / events                                                        */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype._log = function (text, detail) {
    var st = this.state;
    st.logSeq = (st.logSeq || 0) + 1;
    st.log.push({
      id: st.logSeq,
      turn: st.turn,
      phase: st.phase,
      text: text,
      detail: detail || null
    });
    if (st.log.length > MAX_LOG) {
      st.log.splice(0, st.log.length - MAX_LOG);
    }
    return st.log[st.log.length - 1];
  };

  /* ------------------------------------------------------------------ */
  /* custom setup (Section 4)                                            */
  /* ------------------------------------------------------------------ */

  /** Ids of the starting units of a side (all starting units when side omitted). */
  JutlandEngine.prototype.getStartingUnitIds = function (side) {
    return this._sortedUnits(function (u) {
      if (side && u.side !== side) return false;
      var def = Data.getUnitDef(u.id);
      return !!(def && def.role === 'starting');
    }).map(function (u) { return u.id; });
  };

  JutlandEngine.prototype._placedAnchorIds = function () {
    var st = this.state;
    var out = [];
    var ids = ['gb_bb5', 'gb_bc12'];
    for (var i = 0; i < ids.length; i++) {
      var u = st.units[ids[i]];
      if (u && u.status === 'board') out.push(u);
    }
    return out;
  };

  /**
   * Check whether `unitId` may be placed at (col,row) during custom SETUP.
   * Enforces space + distance/adjacency rules of SPEC Section 4.
   * @returns {{ok:boolean, reason:string|null, detail?:object}}
   */
  JutlandEngine.prototype.canPlaceCustomUnit = function (unitId, col, row) {
    var st = this.state;
    if (st.phase !== 'SETUP' || st.setupMode !== 'custom') {
      return { ok: false, reason: 'not_in_setup' };
    }
    var u = this.getUnit(unitId);
    if (!u) return { ok: false, reason: 'unknown_unit' };
    var def = Data.getUnitDef(unitId);
    if (!def || def.role !== 'starting') return { ok: false, reason: 'not_starting_unit' };
    if (u.status === 'board') return { ok: false, reason: 'already_placed' };
    if (!Data.isValidHex(col, row)) return { ok: false, reason: 'invalid_hex' };

    // distinct hexes
    var placed = this._sortedUnits(function (x) { return x.status === 'board'; });
    for (var i = 0; i < placed.length; i++) {
      if (placed[i].col === col && placed[i].row === row) {
        return { ok: false, reason: 'hex_occupied', detail: { by: placed[i].id } };
      }
    }

    var here = { col: col, row: row };
    var anchors = this._placedAnchorIds();

    if (unitId === 'gb_bb5' || unitId === 'gb_bc12') {
      var otherId = unitId === 'gb_bb5' ? 'gb_bc12' : 'gb_bb5';
      var ou = st.units[otherId];
      if (ou && ou.status === 'board') {
        var d7 = Data.hexDist(here, { col: ou.col, row: ou.row });
        if (d7 !== 7) {
          return { ok: false, reason: 'gb_capital_distance', detail: { need: 7, got: d7, anchor: otherId } };
        }
      }
      return { ok: true, reason: null };
    }

    if (unitId === 'de_bc') {
      if (!anchors.length) return { ok: false, reason: 'gb_anchors_not_placed' };
      var dists = anchors.map(function (a) { return Data.hexDist(here, { col: a.col, row: a.row }); });
      if (dists.indexOf(4) === -1) {
        return { ok: false, reason: 'de_bc_distance', detail: { need: 4, got: dists, anchors: anchors.map(function (a) { return a.id; }) } };
      }
      return { ok: true, reason: null };
    }

    if (def.side === 'GB') {
      // GB escorts: adjacent to gb_bb5 or gb_bc12
      if (!anchors.length) return { ok: false, reason: 'gb_anchors_not_placed' };
      var adjG = anchors.some(function (a) { return Data.hexDist(here, { col: a.col, row: a.row }) === 1; });
      if (!adjG) return { ok: false, reason: 'gb_escort_adjacency', detail: { anchors: anchors.map(function (a) { return a.id; }) } };
      return { ok: true, reason: null };
    }

    // DE escorts: adjacent to de_bc
    var bc = st.units.de_bc;
    if (!bc || bc.status !== 'board') return { ok: false, reason: 'de_bc_not_placed' };
    var d = Data.hexDist(here, { col: bc.col, row: bc.row });
    if (d !== 1) return { ok: false, reason: 'de_escort_adjacency', detail: { need: 1, got: d } };
    return { ok: true, reason: null };
  };

  /** Place one starting unit during custom SETUP. */
  JutlandEngine.prototype.placeCustomUnit = function (unitId, col, row) {
    var r = this.canPlaceCustomUnit(unitId, col, row);
    if (!r.ok) return r;
    var st = this.state;
    var u = st.units[unitId];
    u.col = col;
    u.row = row;
    u.facing = st.customFacing[u.side];
    u.status = 'board';
    this._log('部署: ' + u.name + (u.ship ? ' / ' + u.ship : '') + ' → (' + col + ',' + row + ')', { setup: true, unitId: unitId, col: col, row: row });
    return { ok: true, reason: null, unitId: unitId, col: col, row: row };
  };

  /**
   * Set the unified initial facing of one side during custom SETUP.
   * Accepts a side ('DE'|'GB') or a placed unit id (resolves to its side).
   */
  JutlandEngine.prototype.setCustomFacing = function (sideOrUnitId, facing) {
    var st = this.state;
    if (st.phase !== 'SETUP' || st.setupMode !== 'custom') {
      return { ok: false, reason: 'not_in_setup' };
    }
    var side = sideOrUnitId;
    if (side !== 'DE' && side !== 'GB') {
      var u = this.getUnit(sideOrUnitId);
      if (!u) return { ok: false, reason: 'unknown_side_or_unit' };
      side = u.side;
    }
    if (!isInt(facing) || facing < 1 || facing > 6) return { ok: false, reason: 'invalid_facing' };
    st.customFacing[side] = facing;
    var list = this._sortedUnits(function (x) { return x.side === side && x.status === 'board'; });
    for (var i = 0; i < list.length; i++) list[i].facing = facing;
    return { ok: true, reason: null, side: side, facing: facing };
  };

  /**
   * Validate the custom (or current) setup against Section 4:
   *  - all starting units placed, distinct valid hexes
   *  - gb_bb5 <-> gb_bc12 hexDist === 7
   *  - de_bc hexDist === 4 from gb_bb5 or gb_bc12
   *  - GB escorts adjacent to gb_bb5 or gb_bc12; DE escorts adjacent to de_bc
   *  - unified facing per side
   */
  JutlandEngine.prototype.validateCustomSetup = function () {
    var st = this.state;
    var self = this;
    var errors = [];
    var missing = [];
    var starting = this._sortedUnits(function (u) {
      var def = Data.getUnitDef(u.id);
      return !!(def && def.role === 'starting');
    });

    var placed = [];
    var seen = {};
    for (var i = 0; i < starting.length; i++) {
      var u = starting[i];
      if (u.status !== 'board') {
        missing.push(u.id);
        errors.push('unplaced:' + u.id);
        continue;
      }
      placed.push(u);
      if (!Data.isValidHex(u.col, u.row)) {
        errors.push('invalid_hex:' + u.id);
      }
      var key = Data.hexKey(u.col, u.row);
      if (seen[key]) errors.push('duplicate_hex:' + u.id + '/' + seen[key]);
      else seen[key] = u.id;
      if (u.facing !== st.customFacing[u.side]) errors.push('facing_mismatch:' + u.id);
    }

    function at(id) {
      var x = st.units[id];
      return (x && x.status === 'board') ? x : null;
    }
    function dist(a, b) { return Data.hexDist({ col: a.col, row: a.row }, { col: b.col, row: b.row }); }

    var bb5 = at('gb_bb5');
    var bc12 = at('gb_bc12');
    if (bb5 && bc12 && dist(bb5, bc12) !== 7) {
      errors.push('gb_capital_distance:' + dist(bb5, bc12));
    }
    var anchors = [bb5, bc12].filter(function (x) { return !!x; });

    var deBc = at('de_bc');
    if (deBc) {
      if (!anchors.length) {
        errors.push('de_bc_no_gb_anchor');
      } else if (!anchors.some(function (a) { return dist(deBc, a) === 4; })) {
        errors.push('de_bc_distance');
      }
    }

    var gbEscorts = ['gb_cl1', 'gb_cl2', 'gb_dd1', 'gb_dd2'];
    for (var g = 0; g < gbEscorts.length; g++) {
      var ge = at(gbEscorts[g]);
      if (!ge) continue;
      if (!anchors.some(function (a) { return dist(ge, a) === 1; })) {
        errors.push('gb_escort_adjacency:' + gbEscorts[g]);
      }
    }
    var deEscorts = ['de_cl1', 'de_dd1', 'de_dd2'];
    for (var d = 0; d < deEscorts.length; d++) {
      var de = at(deEscorts[d]);
      if (!de) continue;
      if (!deBc || dist(de, deBc) !== 1) {
        errors.push('de_escort_adjacency:' + deEscorts[d]);
      }
    }

    // only validate faces of placed starting units when all are placed,
    // otherwise `missing` already flags incompleteness.
    return {
      ok: errors.length === 0 && missing.length === 0,
      errors: errors,
      missing: missing
    };
  };

  /** Finish custom SETUP: validate, apply unified facing and start Turn 1 prep. */
  JutlandEngine.prototype.finishCustomSetup = function () {
    var st = this.state;
    if (st.phase !== 'SETUP') return { ok: false, reason: 'not_in_setup' };
    var v = this.validateCustomSetup();
    if (!v.ok) {
      return { ok: false, reason: 'invalid_setup', errors: v.errors, missing: v.missing };
    }
    var self = this;
    this._sortedUnits(function (u) {
      var def = Data.getUnitDef(u.id);
      return !!(def && def.role === 'starting');
    }).forEach(function (u) { u.facing = st.customFacing[u.side]; });
    this._log('自定义部署完成', { setup: true });
    st.phase = 'PREP_CHOOSE_ZONE';
    this.startTurnPrep();
    return { ok: true, reason: null, phase: st.phase, activeSide: st.activeSide };
  };

  /* ------------------------------------------------------------------ */
  /* Prep phase: 5.1 initiative, 5.2 weather, 5.3 day/night, 5.4 zones   */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype._addTrackMist = function (turn, id) {
    var tt = this.state.turnTrackMist;
    if (!tt[turn]) tt[turn] = [];
    tt[turn].push(id);
  };

  JutlandEngine.prototype._removeMistMarker = function (id) {
    var list = this.state.mistMarkers;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { list.splice(i, 1); return true; }
    }
    return false;
  };

  /**
   * Run the Prep phase of the current turn (5.1..5.4).
   * Pauses in phase 'PREP_CHOOSE_ZONE' when the German player must pick an
   * edge (Turn 2 reinforce / Turn 7 retreat); otherwise begins the FIRST
   * half-turn in 'MAIN_MOVE'.
   */
  JutlandEngine.prototype.startTurnPrep = function () {
    var st = this.state;
    if (st.phase === 'SETUP') return { ok: false, reason: 'setup_not_finished' };
    if (st.phase === 'GAME_OVER') return { ok: false, reason: 'game_over' };

    st.pendingZoneChoice = null;
    st.germanBoostUsedThisTurn = false;
    st.pendingFireAssignments = [];
    st.movePhasesCompletedThisTurn = { DE: 0, GB: 0 };
    st.halfTurn = 'FIRST';

    var events = {
      type: 'prep',
      turn: st.turn,
      initiative: null,
      mistEntered: [],
      mistDeferred: [],
      mistDrifts: [],
      windDir: null,
      night: { wasNight: st.isNight, rolled: false, dice: null, sum: null, nowNight: st.isNight },
      zone: null
    };

    /* 5.1 Initiative ------------------------------------------------- */
    if (st.turn === 1) {
      st.firstPlayer = 'DE';
      st.secondPlayer = 'GB';
      events.initiative = { deRoll: null, gbRoll: null, first: 'DE', tie: false, special: 'turn1_de_first' };
    } else {
      var deRoll = this.rollD6();
      var gbRoll = this.rollD6();
      var first = (deRoll >= gbRoll) ? 'DE' : 'GB'; // tie => DE
      st.firstPlayer = first;
      st.secondPlayer = otherSide(first);
      events.initiative = { deRoll: deRoll, gbRoll: gbRoll, first: first, tie: deRoll === gbRoll };
      this._log('先攻判定: DE 掷 ' + deRoll + ' / GB 掷 ' + gbRoll + ' → ' + first + ' 先手', { initiative: events.initiative });
    }
    st.initiative = events.initiative;

    /* 5.2 Weather: mist entry --------------------------------------- */
    var entering = (st.turnTrackMist[st.turn] || []).slice();
    st.turnTrackMist[st.turn] = [];
    for (var i = 0; i < entering.length; i++) {
      var id = entering[i];
      var x = this.rollD6();
      var y = this.rollD6();
      if (x === 6 && y === 6) {
        this._addTrackMist(st.turn + 1, id);
        events.mistDeferred.push({ id: id, roll: [x, y], toTurn: st.turn + 1 });
        this._log('天气: 海雾标记 ' + id + ' 掷出 (6,6)，推迟到第 ' + (st.turn + 1) + ' 回合', { mist: true, deferred: true, id: id, roll: [x, y] });
        continue;
      }
      var col = 2 * x;
      var row = 2 * y - 1;
      if (!inBounds(col, row)) {
        // defensive: only (6,6) is out of bounds/blocked among coord hexes
        this._addTrackMist(st.turn + 1, id);
        events.mistDeferred.push({ id: id, roll: [x, y], toTurn: st.turn + 1 });
        continue;
      }
      st.mistMarkers.push({ id: id, col: col, row: row });
      events.mistEntered.push({ id: id, col: col, row: row, roll: [x, y] });
      this._log('天气: 海雾标记 ' + id + ' 进入 (' + x + ',' + y + ') → 六角格 (' + col + ',' + row + ')', { mist: true, entered: true, id: id, col: col, row: row, roll: [x, y] });
    }

    /* 5.2 Weather: wind + drift ------------------------------------- */
    st.windDir = this.rollD6();
    events.windDir = st.windDir;
    var sortedMist = st.mistMarkers.slice().sort(function (a, b) {
      if (a.col !== b.col) return a.col - b.col;
      if (a.row !== b.row) return a.row - b.row;
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
    for (var m = 0; m < sortedMist.length; m++) {
      var mk = sortedMist[m];
      var driftRoll = this.rollD6();
      var steps = Data.MIST_DRIFT_TABLE[driftRoll] || 0;
      var from = { col: mk.col, row: mk.row };
      var leftMap = false;
      for (var s = 0; s < steps; s++) {
        var nb = Data.getNeighbor(mk.col, mk.row, st.windDir);
        if (!nb) { leftMap = true; break; }
        mk.col = nb.col;
        mk.row = nb.row;
      }
      var driftEv = {
        id: mk.id,
        windDir: st.windDir,
        roll: driftRoll,
        steps: steps,
        from: from,
        to: leftMap ? null : { col: mk.col, row: mk.row },
        leftMap: leftMap
      };
      events.mistDrifts.push(driftEv);
      if (leftMap) {
        this._removeMistMarker(mk.id);
        this._addTrackMist(st.turn + 1, mk.id);
        this._log('天气: 海雾标记 ' + mk.id + ' 随风漂出地图 → 第 ' + (st.turn + 1) + ' 回合重新入场', { mist: true, drift: true, leftMap: true, id: mk.id, from: from });
      } else if (steps > 0) {
        this._log('天气: 海雾标记 ' + mk.id + ' 漂移 ' + steps + ' 格: (' + from.col + ',' + from.row + ') → (' + mk.col + ',' + mk.row + ')', { mist: true, drift: true, id: mk.id, from: from, to: driftEv.to, windDir: st.windDir, roll: driftRoll });
      }
    }

    /* 5.3 Day / Night ----------------------------------------------- */
    if (!st.isNight) {
      if (st.optionalRules.northSeaNight) {
        if (st.turn >= 7) {
          st.isNight = true;
          events.night.northSeaNight = true;
        }
      } else if (st.turn >= 2) {
        var d1 = this.rollD6();
        var d2 = this.rollD6();
        var sum = d1 + d2;
        events.night.rolled = true;
        events.night.dice = [d1, d2];
        events.night.sum = sum;
        if (sum <= st.turn) st.isNight = true;
      }
    }
    events.night.nowNight = st.isNight;
    if (st.isNight && !events.night.wasNight) {
      this._log('昼夜: 进入夜晚' + (events.night.northSeaNight ? '（北海之夜，第7回合起）' : '（2D6=' + events.night.sum + ' <= ' + st.turn + '）'), { night: true, dice: events.night.dice, sum: events.night.sum });
    }

    /* 5.4 Entry / Exit Zones ---------------------------------------- */
    if (st.turn === 2) {
      var gRoll = this.rollD6();
      var gCands = Data.getZoneCandidates(gRoll);
      st.pendingZoneChoice = { type: 'germanReinforce', side: 'DE', roll: gRoll, candidates: gCands };
      events.zone = { type: 'germanReinforce', roll: gRoll, awaitingChoice: true };
      st.phase = 'PREP_CHOOSE_ZONE';
      st.activeSide = 'DE';
      st.lastEvent = events;
      this._log('增援区: 德军掷出 ' + gRoll + '，等待选择入场边缘', { zone: 'germanReinforce', roll: gRoll });
      return { ok: true, awaitingZoneChoice: true, type: 'germanReinforce', roll: gRoll, candidates: gCands, phase: st.phase, events: events };
    }

    var britishReinforceTurn = st.optionalRules.britishBoost ? (st.turn === 3) : (st.turn === 4);
    if (britishReinforceTurn) {
      var bRoll = this.rollD6();
      var gerEdge = st.germanReinforceZone ? st.germanReinforceZone.edge : 'top';
      var oppEdge = Data.getOppositeEdge(gerEdge) || 'bottom';
      var bZone = Data.getZone(oppEdge, bRoll);
      st.britishReinforceZone = bZone ? deepCopy(bZone) : null;
      events.zone = { type: 'britishReinforce', roll: bRoll, edge: oppEdge, zone: st.britishReinforceZone };
      this._log('增援区: 英军掷出 ' + bRoll + '，自动放置于德军增援区对侧边缘 ' + oppEdge + (st.britishReinforceZone && st.britishReinforceZone.clamped ? '（k=6 夹紧为 k=5）' : ''), { zone: 'britishReinforce', roll: bRoll, edge: oppEdge });
    }

    if (st.turn === 7) {
      var rRoll = this.rollD6();
      var rCands = Data.getZoneCandidates(rRoll);
      st.pendingZoneChoice = { type: 'germanRetreat', side: 'DE', roll: rRoll, candidates: rCands };
      events.zone = { type: 'germanRetreat', roll: rRoll, awaitingChoice: true };
      st.phase = 'PREP_CHOOSE_ZONE';
      st.activeSide = 'DE';
      st.lastEvent = events;
      this._log('撤退区: 德军掷出 ' + rRoll + '，等待选择撤退边缘', { zone: 'germanRetreat', roll: rRoll });
      return { ok: true, awaitingZoneChoice: true, type: 'germanRetreat', roll: rRoll, candidates: rCands, phase: st.phase, events: events };
    }

    st.lastEvent = events;
    this._beginHalf('FIRST');
    return { ok: true, awaitingZoneChoice: false, phase: st.phase, activeSide: st.activeSide, events: events };
  };

  /**
   * Resolve the pending German zone choice ('germanReinforce' | 'germanRetreat').
   * @param {string} edge 'top' | 'right' | 'bottom' | 'left'
   */
  JutlandEngine.prototype.chooseZoneEdge = function (edge) {
    var st = this.state;
    if (st.phase !== 'PREP_CHOOSE_ZONE' || !st.pendingZoneChoice) {
      return { ok: false, reason: 'no_pending_zone_choice' };
    }
    var p = st.pendingZoneChoice;
    var cands = p.candidates || [];
    var chosen = null;
    var found = null;
    for (var i = 0; i < cands.length; i++) {
      if (cands[i].edge === edge) {
        found = cands[i];
        if (cands[i].selectable) chosen = cands[i];
      }
    }
    if (!found) return { ok: false, reason: 'invalid_edge', roll: p.roll };
    if (!chosen) return { ok: false, reason: 'edge_unavailable', roll: p.roll, edge: edge };

    var zone = deepCopy(chosen);
    if (p.type === 'germanReinforce') st.germanReinforceZone = zone;
    else if (p.type === 'germanRetreat') st.germanRetreatZone = zone;
    else return { ok: false, reason: 'unknown_zone_type' };
    st.pendingZoneChoice = null;

    this._log((p.type === 'germanReinforce' ? '增援区' : '撤退区') + ': 德军选择边缘 ' + edge + '（中心 (' + zone.center.col + ',' + zone.center.row + ')）', { zone: p.type, edge: edge, roll: p.roll });
    if (st.lastEvent && st.lastEvent.type === 'prep') {
      st.lastEvent.zone = { type: p.type, roll: p.roll, edge: edge, zone: zone, awaitingChoice: false };
    }

    this._beginHalf('FIRST');
    return { ok: true, reason: null, zone: zone, phase: st.phase, activeSide: st.activeSide };
  };

  /** Begin a half-turn: actor starts MAIN_MOVE with fresh MP. */
  JutlandEngine.prototype._beginHalf = function (half) {
    var st = this.state;
    st.halfTurn = half;
    var actor = (half === 'SECOND') ? st.secondPlayer : st.firstPlayer;
    this._initMovePhase(actor, true);
    st.phase = 'MAIN_MOVE';
    st.activeSide = actor;
    st.lastEvent = { type: 'phase', phase: 'MAIN_MOVE', halfTurn: half, activeSide: actor, turn: st.turn };
    this._log('第' + st.turn + '回合·' + (half === 'FIRST' ? '前半' : '后半') + '：' + actor + ' 主动移动', { phase: 'MAIN_MOVE', halfTurn: half, actor: actor });
  };

  /** Set MP and reset per-phase flags for every unit. */
  JutlandEngine.prototype._initMovePhase = function (side, isMain) {
    var self = this;
    this._sortedUnits().forEach(function (u) {
      u.movedThisPhase = false;
      u.usedInPlaceTurn = false;
      u.usedTorpedo = false;
      u.pendingFreeTurn = false;
      u.firedThisPhase = false;
      u.targetedThisPhase = false;
      if (u.side === side && u.status === 'board') {
        var s = self.getUnitStats(u);
        u.mp = isMain ? s.effMainMove : s.effReactMove;
      } else {
        u.mp = 0;
      }
    });
  };

  /** Reset firedThisPhase for all units and set the firing side. */
  JutlandEngine.prototype._initFirePhase = function (side) {
    this.state.activeSide = side;
    this._sortedUnits().forEach(function (u) {
      u.firedThisPhase = false;
      u.targetedThisPhase = false;
      u.pendingFreeTurn = false;
    });
  };

  /* ------------------------------------------------------------------ */
  /* unit stats & mist queries                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Current step values for a unit (base) plus effective values after
   * suppressed (-1 atk) and disrupted (-1 atk, -1 def, -1 move).
   */
  JutlandEngine.prototype.getUnitStats = function (unitOrId) {
    var u = (typeof unitOrId === 'string') ? this.getUnit(unitOrId) : unitOrId;
    if (!u) return null;
    var def = Data.getUnitDef(u.id);
    var steps = def ? def.steps : null;
    var step = null;
    if (steps) {
      step = steps[u.str] || null;
      if (!step) {
        var keys = Object.keys(steps).map(Number).sort(function (a, b) { return b - a; });
        var pick = null;
        for (var i = 0; i < keys.length; i++) {
          if (keys[i] <= u.str) { pick = keys[i]; break; }
        }
        if (pick === null) pick = keys[keys.length - 1];
        step = steps[pick];
      }
    }
    var sup = u.suppressed ? 1 : 0;
    var dis = u.disrupted ? 1 : 0;
    var out = {
      str: u.str,
      atk: step ? step.atk : 0,
      def: step ? step.def : 0,
      mainMove: step ? step.mainMove : 0,
      reactMove: step ? step.reactMove : 0,
      baseAtk: step ? step.atk : 0,
      baseDef: step ? step.def : 0,
      baseMainMove: step ? step.mainMove : 0,
      baseReactMove: step ? step.reactMove : 0,
      effAtk: step ? Math.max(0, step.atk - sup - dis) : 0,
      effDef: step ? Math.max(0, step.def - dis) : 0,
      effMainMove: step ? Math.max(0, step.mainMove - dis) : 0,
      effReactMove: step ? Math.max(0, step.reactMove - dis) : 0,
      suppressed: !!u.suppressed,
      disrupted: !!u.disrupted,
      type: u.type,
      maxRange: u.maxRange,
      active: u.status === 'board'
    };
    return out;
  };

  /**
   * Set of hexKeys covered by any on-map mist marker (hexDist <= 1).
   * Includes in-bounds blocked hexes (their polygons still block LOS).
   */
  JutlandEngine.prototype.getMistHexSet = function () {
    var st = this.state;
    var markers = st.mistMarkers;
    var n = markers ? markers.length : 0;
    if (n === 0) {
      if (!this._emptyMistSet) this._emptyMistSet = new Set();
      return this._emptyMistSet;
    }
    var sig = '';
    for (var s = 0; s < n; s++) {
      sig += markers[s].col + ',' + markers[s].row + ';';
    }
    if (this._mistCacheSig === sig && this._mistCacheSet) {
      return this._mistCacheSet;
    }
    var set = new Set();
    for (var i = 0; i < n; i++) {
      var m = markers[i];
      for (var c = m.col - 1; c <= m.col + 1; c++) {
        for (var r = m.row - 1; r <= m.row + 1; r++) {
          if (!inBounds(c, r)) continue;
          if (Data.hexDist({ col: m.col, row: m.row }, { col: c, row: r }) <= 1) {
            set.add(Data.hexKey(c, r));
          }
        }
      }
    }
    this._mistCacheSig = sig;
    this._mistCacheSet = set;
    return set;
  };

  JutlandEngine.prototype.isHexInMist = function (col, row) {
    if (!isInt(col) || !isInt(row)) return false;
    return this.getMistHexSet().has(Data.hexKey(col, row));
  };

  /* ------------------------------------------------------------------ */
  /* movement (MAIN_MOVE / REACT_MOVE)                                   */
  /* ------------------------------------------------------------------ */

  /**
   * Units that arrived in the reinforce zone at the end of turn T are exempt
   * from momentum damage while still inside the zone on turn T and T+1.
   */
  JutlandEngine.prototype._isReinforceMomentumExempt = function (u) {
    return !!u.inReinforceZone &&
      u.enteredReinforceTurn !== null && u.enteredReinforceTurn !== undefined &&
      this.state.turn <= u.enteredReinforceTurn + 1;
  };

  /**
   * Can `unitId` step one hex forward (in its facing direction)?
   * @returns {{ok:boolean, reason:string|null, destCol:number|null, destRow:number|null,
   *            cost:number|null, entersEnemy:boolean, leavesEnemy:boolean, isRetreat:boolean}}
   */
  JutlandEngine.prototype.canStepForward = function (unitId) {
    var st = this.state;
    var u = this.getUnit(unitId);
    function fail(reason, extra) {
      var o = {
        ok: false, reason: reason, destCol: null, destRow: null, cost: null,
        entersEnemy: false, leavesEnemy: false, isRetreat: false
      };
      if (extra) {
        for (var k in extra) {
          if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
        }
      }
      return o;
    }
    if (!u) return fail('unknown_unit');
    var movingSide = this.getMovingSide();
    if (!movingSide) return fail('wrong_phase');
    if (u.side !== movingSide || st.activeSide !== u.side) return fail('not_active_side');
    if (u.status !== 'board') return fail('unit_not_on_board');
    if (!u.facing) return fail('no_facing');
    if (!(u.mp > 0)) return fail('no_mp');

    var dest = Data.getNeighbor(u.col, u.row, u.facing);
    if (!dest) return fail('off_map');

    var side = u.side;
    var enemyReinforce = side === 'DE' ? st.britishReinforceZone : st.germanReinforceZone;
    if (this._hexInZone(dest.col, dest.row, enemyReinforce)) {
      return fail('enemy_reinforce_zone', { destCol: dest.col, destRow: dest.row });
    }
    var isRetreat = false;
    if (side === 'DE') {
      if (this._hexInZone(dest.col, dest.row, st.germanRetreatZone)) isRetreat = true;
    } else {
      if (this._hexInZone(dest.col, dest.row, st.germanRetreatZone)) {
        return fail('enemy_retreat_zone', { destCol: dest.col, destRow: dest.row });
      }
    }

    var leavesEnemy = this._enemiesAt(u.col, u.row, side).length > 0;
    var entersEnemy = this._enemiesAt(dest.col, dest.row, side).length > 0;

    var cost;
    if (leavesEnemy) cost = 2; // flat 2, ignores mist
    else if (this.isHexInMist(dest.col, dest.row)) cost = 1.5;
    else cost = 1;

    var base = {
      destCol: dest.col, destRow: dest.row, cost: cost,
      entersEnemy: entersEnemy, leavesEnemy: leavesEnemy, isRetreat: isRetreat
    };
    if (u.mp + EPS < cost) return fail('insufficient_mp', base);
    base.ok = true;
    base.reason = null;
    return base;
  };

  /**
   * Move `unitId` one hex forward. Deducts MP (zeroes MP on entering an enemy
   * hex), sets pendingFreeTurn = true, and resolves German retreat exit.
   */
  JutlandEngine.prototype.stepForward = function (unitId) {
    var st = this.state;
    var check = this.canStepForward(unitId);
    if (!check.ok) return check;
    var u = this.getUnit(unitId);
    var from = { col: u.col, row: u.row };

    u.pendingFreeTurn = false;
    u.col = check.destCol;
    u.row = check.destRow;
    u.movedThisPhase = true;
    if (check.entersEnemy) u.mp = 0;
    else u.mp = round2(u.mp - check.cost);

    var steppedOut = false;
    if (u.inReinforceZone) {
      var zone = this.getReinforceZone(u.side);
      if (!this._hexInZone(u.col, u.row, zone)) {
        u.inReinforceZone = false;
        u.enteredReinforceTurn = null;
        steppedOut = true;
      }
    }

    var ev = {
      type: 'move',
      unitId: u.id,
      side: u.side,
      from: from,
      to: { col: u.col, row: u.row },
      cost: check.cost,
      entersEnemy: check.entersEnemy,
      leavesEnemy: check.leavesEnemy,
      isRetreat: check.isRetreat,
      mpLeft: u.mp,
      steppedOutOfReinforce: steppedOut,
      retreated: false,
      turn: st.turn,
      phase: st.phase,
      halfTurn: st.halfTurn
    };

    if (check.isRetreat && u.side === 'DE') {
      // German entering germanRetreatZone exits safely: NOT counted as lost.
      u.status = 'retreated';
      u.inReinforceZone = false;
      u.enteredReinforceTurn = null;
      u.pendingFreeTurn = false;
      u.mp = 0;
      ev.retreated = true;
      this._log('第' + st.turn + '回合: 德军 ' + u.fullName + ' 进入撤退区 (' + u.col + ',' + u.row + ') 安全撤离', { retreat: true, unitId: u.id, col: u.col, row: u.row });
      var go = this.checkGameOver();
      ev.gameOver = go;
      st.lastEvent = ev;
      return {
        ok: true, reason: null, unitId: u.id, from: from, to: ev.to, cost: check.cost,
        entersEnemy: check.entersEnemy, leavesEnemy: check.leavesEnemy, isRetreat: true,
        retreated: true, pendingFreeTurn: false, mpLeft: 0, steppedOutOfReinforce: steppedOut,
        gameOver: go, event: ev
      };
    }

    u.pendingFreeTurn = true;
    st.lastEvent = ev;
    return {
      ok: true, reason: null, unitId: u.id, from: from, to: ev.to, cost: check.cost,
      entersEnemy: check.entersEnemy, leavesEnemy: check.leavesEnemy, isRetreat: false,
      retreated: false, pendingFreeTurn: true, mpLeft: u.mp, steppedOutOfReinforce: steppedOut,
      gameOver: st.phase === 'GAME_OVER', event: ev
    };
  };

  /**
   * Free ±60° turn after a forward step.
   * @param {string} unitId
   * @param {number} delta -1 (CCW) or +1 (CW)
   */
  JutlandEngine.prototype.freeTurn = function (unitId, delta) {
    var st = this.state;
    var u = this.getUnit(unitId);
    if (!u) return { ok: false, reason: 'unknown_unit' };
    var movingSide = this.getMovingSide();
    if (!movingSide) return { ok: false, reason: 'wrong_phase' };
    if (u.side !== movingSide || st.activeSide !== u.side) return { ok: false, reason: 'not_active_unit' };
    if (u.status !== 'board') return { ok: false, reason: 'unit_not_on_board' };
    if (!u.pendingFreeTurn) return { ok: false, reason: 'no_pending_free_turn' };
    if (delta !== -1 && delta !== 1) return { ok: false, reason: 'invalid_delta' };
    var old = u.facing;
    u.facing = wrapFacing(u.facing + delta);
    u.pendingFreeTurn = false;
    st.lastEvent = {
      type: 'freeTurn', unitId: u.id, delta: delta, from: old, to: u.facing,
      col: u.col, row: u.row, turn: st.turn, phase: st.phase, halfTurn: st.halfTurn
    };
    return { ok: true, reason: null, unitId: u.id, from: old, facing: u.facing, pendingFreeTurn: false };
  };

  /** In-place turn: once per move phase per unit; cost 1 (capital/cruiser) or 0 (destroyer). */
  JutlandEngine.prototype.canTurnInPlace = function (unitId, newFacing) {
    var st = this.state;
    var u = this.getUnit(unitId);
    if (!u) return { ok: false, reason: 'unknown_unit', cost: null };
    var movingSide = this.getMovingSide();
    if (!movingSide) return { ok: false, reason: 'wrong_phase', cost: null };
    if (u.side !== movingSide || st.activeSide !== u.side) return { ok: false, reason: 'not_active_side', cost: null };
    if (u.status !== 'board') return { ok: false, reason: 'unit_not_on_board', cost: null };
    var cost = (u.type === 'destroyer') ? 0 : 1;
    if (!isInt(newFacing) || newFacing < 1 || newFacing > 6) return { ok: false, reason: 'invalid_facing', cost: cost };
    if (newFacing === u.facing) return { ok: false, reason: 'same_facing', cost: cost };
    if (u.usedInPlaceTurn) return { ok: false, reason: 'already_turned_in_place', cost: cost };
    if (u.mp + EPS < cost) return { ok: false, reason: 'insufficient_mp', cost: cost };
    return { ok: true, reason: null, cost: cost, from: u.facing, facing: newFacing };
  };

  JutlandEngine.prototype.turnInPlace = function (unitId, newFacing) {
    var r = this.canTurnInPlace(unitId, newFacing);
    if (!r.ok) return r;
    var st = this.state;
    var u = this.getUnit(unitId);
    var from = u.facing;
    u.facing = newFacing;
    u.mp = round2(u.mp - r.cost);
    u.usedInPlaceTurn = true;
    u.pendingFreeTurn = false;
    st.lastEvent = {
      type: 'turnInPlace', unitId: u.id, from: from, to: newFacing, cost: r.cost,
      mpLeft: u.mp, col: u.col, row: u.row, turn: st.turn, phase: st.phase, halfTurn: st.halfTurn
    };
    return {
      ok: true, reason: null, unitId: u.id, from: from, facing: newFacing,
      cost: r.cost, mpLeft: u.mp, usedInPlaceTurn: true, pendingFreeTurn: false
    };
  };

  /* ------------------------------------------------------------------ */
  /* torpedo (MAIN_MOVE only, non-disrupted destroyer, once/phase)       */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype.canFireTorpedo = function (unitId) {
    var st = this.state;
    var u = this.getUnit(unitId);
    function fail(reason, extra) {
      var o = { ok: false, reason: reason, targetCol: null, targetRow: null, targets: [], mpCost: 1 };
      if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
      return o;
    }
    if (!u) return fail('unknown_unit');
    if (st.phase !== 'MAIN_MOVE') return fail('wrong_phase');
    if (u.side !== st.activeSide) return fail('not_active_side');
    if (u.status !== 'board') return fail('unit_not_on_board');
    if (u.type !== 'destroyer') return fail('not_destroyer');
    if (u.disrupted) return fail('disrupted');
    if (u.inReinforceZone) return fail('in_reinforce_zone');
    if (u.usedTorpedo) return fail('torpedo_already_used');
    if (u.mp + EPS < 1) return fail('insufficient_mp');
    if (!u.facing) return fail('no_facing');
    var target = Data.getNeighbor(u.col, u.row, u.facing);
    if (!target) return fail('off_map');
    var enemyZone = u.side === 'DE' ? st.britishReinforceZone : st.germanReinforceZone;
    if (this._hexInZone(target.col, target.row, enemyZone)) {
      return fail('reinforce_zone', { targetCol: target.col, targetRow: target.row });
    }
    var targets = this._enemiesAt(target.col, target.row, u.side);
    if (!targets.length) return fail('no_enemy_in_target_hex', { targetCol: target.col, targetRow: target.row });
    return {
      ok: true, reason: null, targetCol: target.col, targetRow: target.row,
      targets: targets.map(function (t) { return t.id; }), mpCost: 1
    };
  };

  /**
   * Resolve a torpedo attack:
   *   1) attacker rolls 1D6: EVERY unit in the target hex (even friendly)
   *      turns to that facing (1..6);
   *   2) attacker rolls 1D6 per unit in the target hex: normal unit 4-6 =>
   *      disrupted; already-disrupted unit 6 => 1 strength damage.
   */
  JutlandEngine.prototype.fireTorpedo = function (unitId) {
    var st = this.state;
    var check = this.canFireTorpedo(unitId);
    if (!check.ok) return check;
    var u = this.getUnit(unitId);

    // snapshot all on-board units in the target hex, sorted by id
    var inHex = this.getUnitsAt(check.targetCol, check.targetRow);
    u.mp = round2(u.mp - 1);
    u.usedTorpedo = true;
    u.pendingFreeTurn = false;

    // Rule 6.2.3: each unit in the target hex rolls its own 1D6 to turn.
    var turned = [];
    for (var i = 0; i < inHex.length; i++) {
      var tu = inHex[i];
      var unitTurnRoll = this.rollD6();
      tu.facing = unitTurnRoll;
      turned.push({ unitId: tu.id, side: tu.side, turnRoll: unitTurnRoll, facing: unitTurnRoll });
    }
    // convenience: top-level turnRoll mirrors the first unit's turn roll/facing
    var turnRoll = turned.length ? turned[0].facing : null;

    var results = [];
    for (var j = 0; j < inHex.length; j++) {
      var t = inHex[j];
      // a unit destroyed by an earlier roll (impossible: one roll per unit) guard anyway
      if (t.status !== 'board') continue;
      var wasDisrupted = !!t.disrupted;
      var die = this.rollD6();
      var res = Data.lookupTorpedo(die, wasDisrupted);
      var entry = {
        unitId: t.id, side: t.side, type: t.type, die: die, wasDisrupted: wasDisrupted,
        hit: res.hit, effect: res.effect, damage: 0, destroyed: false
      };
      if (res.hit) {
        if (res.effect === 'disrupted') {
          t.disrupted = true;
          entry.disrupted = true;
        } else if (res.effect === 'damage') {
          var loss = this._applyStrengthLoss(t, res.damage, 'torpedo');
          entry.damage = loss.lost;
          entry.destroyed = loss.destroyed;
        }
      }
      results.push(entry);
    }

    var ev = {
      type: 'torpedo',
      attackerId: u.id,
      attackerSide: u.side,
      targetCol: check.targetCol,
      targetRow: check.targetRow,
      turnRoll: turnRoll,
      turned: turned,
      results: results,
      mpLeft: u.mp,
      turn: st.turn,
      phase: st.phase,
      halfTurn: st.halfTurn
    };
    st.lastEvent = ev;

    var summary = results.map(function (r) {
      var nm = st.units[r.unitId].fullName;
      if (r.effect === 'disrupted') return nm + '(混乱)';
      if (r.effect === 'damage') return nm + '(' + (r.destroyed ? '击沉' : '-1强度') + ')';
      return nm + '(无效)';
    }).join(', ');
    var turnText = turned.map(function (t) { return t.unitId + '→' + t.facing; }).join(', ');
    this._log('鱼雷: ' + u.fullName + ' 攻击 (' + check.targetCol + ',' + check.targetRow + ')，转向骰 [' + turnText + ']；' + summary, { torpedo: true, attackerId: u.id, targetCol: check.targetCol, targetRow: check.targetRow, turnRoll: turnRoll, turned: turned, results: results });

    var go = this.checkGameOver();
    ev.gameOver = go;
    return {
      ok: true, reason: null, attackerId: u.id, targetCol: check.targetCol, targetRow: check.targetRow,
      turnRoll: turnRoll, turned: turned, results: results, mpLeft: u.mp, gameOver: go, event: ev
    };
  };

  /** Apply strength loss (fire, torpedo, momentum, stacking elimination). */
  JutlandEngine.prototype._applyStrengthLoss = function (unit, amount, cause) {
    var st = this.state;
    if (!unit || unit.status !== 'board') return { lost: 0, destroyed: false };
    var amt = Math.min(amount, unit.str);
    var cat = (unit.type === 'capital') ? 'capital' : 'nonCapital';
    if (amt > 0) {
      st.losses[unit.side][cat] += amt;
      unit.str -= amt;
    }
    var destroyed = false;
    if (unit.str <= 0) {
      destroyed = true;
      unit.str = 0;
      unit.status = 'destroyed';
      unit.col = null;
      unit.row = null;
      unit.inReinforceZone = false;
      unit.enteredReinforceTurn = null;
      unit.suppressed = false;
      unit.disrupted = false;
      unit.mp = 0;
      unit.movedThisPhase = false;
      unit.usedInPlaceTurn = false;
      unit.usedTorpedo = false;
      unit.pendingFreeTurn = false;
      unit.firedThisPhase = false;
      unit.targetedThisPhase = false;
    }
    return { lost: amt, destroyed: destroyed, cause: cause || null };
  };

  /* ------------------------------------------------------------------ */
  /* combat: fire arcs, range, LOS, firepower, CRT                      */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype._resolveFireMode = function (fireMode) {
    if (fireMode === 'MAIN_FIRE' || fireMode === 'REACT_FIRE') return fireMode;
    if (this.state.phase === 'MAIN_FIRE' || this.state.phase === 'REACT_FIRE') return this.state.phase;
    return 'MAIN_FIRE';
  };

  /** True iff the closed center-to-center segment intersects any mist hex polygon. */
  JutlandEngine.prototype._losBlockedByMist = function (a, b) {
    var set = this.getMistHexSet();
    if (!set.size) return false;
    var pa = Data.hexToPixel(a.col, a.row);
    var pb = Data.hexToPixel(b.col, b.row);
    var blocked = false;
    set.forEach(function (key) {
      if (blocked) return;
      var h = Data.parseHexKey(key);
      if (Data.segmentIntersectsHex(pa, pb, h.col, h.row)) blocked = true;
    });
    return blocked;
  };

  /**
   * Core legality + firepower of one attacker vs one target.
   * @param {object} attacker unit runtime object
   * @param {object} target   unit runtime object
   * @param {string} fireMode 'MAIN_FIRE' | 'REACT_FIRE'
   * @param {object} [opts]   { skipDivided:boolean }
   * @returns {{ok:boolean, reason:string|null, dist:number|null, arc:string|null,
   *            fp:number|null, atk:number|null, targetDef:number|null,
   *            attackerInMist:boolean, targetInMist:boolean, maxRange:number|null}}
   */
  JutlandEngine.prototype._canFireAtCore = function (attacker, target, fireMode, opts) {
    opts = opts || {};
    var st = this.state;
    var res = {
      ok: false, reason: null,
      attackerId: attacker ? attacker.id : null,
      targetId: target ? target.id : null,
      fireMode: fireMode,
      dist: null, arc: null, fp: null, atk: null, targetDef: null,
      attackerInMist: false, targetInMist: false, maxRange: null
    };
    function fail(reason) { res.ok = false; res.reason = reason; return res; }

    if (!attacker) return fail('unknown_attacker');
    if (!target) return fail('unknown_target');
    if (fireMode !== 'MAIN_FIRE' && fireMode !== 'REACT_FIRE') return fail('invalid_fire_mode');
    if (st.phase !== fireMode) return fail('wrong_phase');
    if (attacker.side === target.side) return fail('friendly_target');
    if (attacker.status !== 'board') return fail('attacker_not_on_board');
    if (target.status !== 'board') return fail('target_not_on_board');
    if (attacker.side !== st.activeSide) return fail('not_active_side');
    if (attacker.firedThisPhase) return fail('already_fired');
    if (target.targetedThisPhase) return fail('target_already_targeted_this_phase');
    if (attacker.inReinforceZone) return fail('attacker_in_reinforce_zone');
    if (target.inReinforceZone) return fail('target_in_reinforce_zone');
    if (fireMode === 'REACT_FIRE') {
      if (attacker.type !== 'capital') return fail('react_fire_capital_only');
    } else {
      if (attacker.type !== 'capital' && attacker.type !== 'cruiser') return fail('attacker_cannot_main_fire');
    }

    // Same-hex enemy priority: an untargeted enemy in the same hex MUST be targeted first.
    var sameHex = (attacker.col === target.col && attacker.row === target.row);
    if (!sameHex) {
      var sameHexEnemies = this._enemiesAt(attacker.col, attacker.row, attacker.side).filter(function (e) {
        return !e.targetedThisPhase;
      });
      if (sameHexEnemies.length > 0) return fail('must_target_same_hex_enemy');
    }

    var dist = Data.hexDist({ col: attacker.col, row: attacker.row }, { col: target.col, row: target.row });
    res.dist = dist;
    var arc = sameHex ? 'broadside' : Data.getFiringArc(
      { col: attacker.col, row: attacker.row, facing: attacker.facing },
      { col: target.col, row: target.row }
    );
    res.arc = arc;

    var maxR = Math.min(attacker.maxRange, st.isNight ? 2 : 99);
    res.maxRange = maxR;
    if (dist > maxR) return fail('out_of_range');

    var aMist = this.isHexInMist(attacker.col, attacker.row);
    var tMist = this.isHexInMist(target.col, target.row);
    res.attackerInMist = aMist;
    res.targetInMist = tMist;
    if (dist >= 1) {
      if ((aMist || tMist) && dist > 1) return fail('mist_range_1');
      if (dist >= 2 && this._losBlockedByMist(attacker, target)) return fail('los_blocked_by_mist');
    }

    var stA = this.getUnitStats(attacker);
    var stT = this.getUnitStats(target);
    res.atk = stA.effAtk;
    res.targetDef = stT.effDef;
    if (stA.effAtk <= 0) return fail('zero_atk');

    var fp = stA.effAtk * (dist <= 2 ? 2 : 1);
    if (dist > 0 && (arc === 'bow' || arc === 'stern')) fp = Math.floor(fp / 2);
    if (attacker.type === 'cruiser' && target.type === 'capital') fp = Math.floor(fp / 2);
    res.fp = fp;

    if (fireMode === 'MAIN_FIRE' && st.optionalRules.dividedFire && !opts.skipDivided) {
      var minDist = this._minLegalTargetDist(attacker, fireMode);
      res.minLegalDist = minDist;
      if (minDist !== null && dist > minDist) return fail('divided_fire_not_nearest');
    }

    res.ok = true;
    res.reason = null;
    return res;
  };

  /** Minimum distance among legal targets for `attacker` (ignoring dividedFire). */
  JutlandEngine.prototype._minLegalTargetDist = function (attacker, fireMode) {
    var min = null;
    var units = this._sortedUnits(function (u) {
      return u.status === 'board' && u.side !== attacker.side && !u.inReinforceZone;
    });
    for (var i = 0; i < units.length; i++) {
      var r = this._canFireAtCore(attacker, units[i], fireMode, { skipDivided: true });
      if (r.ok && (min === null || r.dist < min)) min = r.dist;
    }
    return min;
  };

  /**
   * @param {string} attackerId
   * @param {string} targetId
   * @param {string} [fireMode] 'MAIN_FIRE' | 'REACT_FIRE' (defaults to current fire phase)
   * @returns {{ok:boolean, reason:string|null, dist:number|null, arc:string|null,
   *            fp:number|null, mistMod:number|null, targetDef:number|null}}
   */
  JutlandEngine.prototype.canFireAt = function (attackerId, targetId, fireMode) {
    var fm = this._resolveFireMode(fireMode);
    var a = (attackerId && typeof attackerId === 'object') ? attackerId : this.getUnit(attackerId);
    var t = (targetId && typeof targetId === 'object') ? targetId : this.getUnit(targetId);
    var r = this._canFireAtCore(a, t, fm);
    if (a && t) {
      var aMist = this.isHexInMist(a.col, a.row);
      var tMist = this.isHexInMist(t.col, t.row);
      r.mistMod = (aMist || tMist) ? (this.state.isNight ? -2 : -1) : 0;
    } else {
      r.mistMod = null;
    }
    return r;
  };

  /** Ids of all legal targets for `attackerId` in the given fire phase. */
  JutlandEngine.prototype.getValidTargets = function (attackerId, fireMode) {
    var fm = this._resolveFireMode(fireMode);
    var a = (attackerId && typeof attackerId === 'object') ? attackerId : this.getUnit(attackerId);
    if (!a) return [];
    var candidates = this._sortedUnits(function (u) {
      return u.status === 'board' && u.side !== a.side && !u.inReinforceZone;
    });
    var out = [];
    for (var i = 0; i < candidates.length; i++) {
      if (this._canFireAtCore(a, candidates[i], fm).ok) out.push(candidates[i].id);
    }
    return out;
  };

  /** Mist die modifier for a group of attackers vs one target (once only). */
  JutlandEngine.prototype._computeMistMod = function (attackers, target) {
    var self = this;
    var allInMist = attackers.length > 0 && attackers.every(function (a) {
      return self.isHexInMist(a.col, a.row);
    });
    var targetInMist = this.isHexInMist(target.col, target.row);
    if (allInMist || targetInMist) return this.state.isNight ? -2 : -1;
    return 0;
  };

  /** 10.2 germanBoost: may DE add +1 to this main-fire roll? */
  JutlandEngine.prototype.canUseGermanBoost = function (attackerIds, fireMode) {
    var st = this.state;
    var fm = this._resolveFireMode(fireMode);
    if (!st.optionalRules.germanBoost) return { ok: false, reason: 'rule_disabled' };
    if (fm !== 'MAIN_FIRE') return { ok: false, reason: 'main_fire_only' };
    if (st.germanBoostUsedThisTurn) return { ok: false, reason: 'already_used_this_turn' };
    var ids = Array.isArray(attackerIds) ? attackerIds : [attackerIds];
    var hasDeCap = false;
    for (var i = 0; i < ids.length; i++) {
      var u = this.getUnit(ids[i]);
      if (u && u.side === 'DE' && u.type === 'capital' && u.status === 'board') { hasDeCap = true; break; }
    }
    if (!hasDeCap) return { ok: false, reason: 'no_de_capital' };
    return { ok: true, reason: null };
  };

  /**
   * Pure preview of a fire attack (no dice rolled).
   * @param {string|string[]} attackerIds
   * @param {string} targetId
   * @param {string} [fireMode]
   * @param {object} [options] { useGermanBoost:boolean }
   * @returns {{ok:boolean, reason:string|null, breakdown:Array, totalFp:number, crtCol:number,
   *            mistMod:number, boostMod:number, targetDef:number, hitChance:number,
   *            redChance:number, outcomes:Array}}
   *
   * `hitChance` = fraction of dice (1..6) causing damage (MAIN_FIRE: hitValue >=
   * targetDef) or an effect (REACT_FIRE: red cell). `outcomes[i]` is the exact
   * outcome for raw die i+1.
   */
  JutlandEngine.prototype.previewFire = function (attackerIds, targetId, fireMode, options) {
    options = options || {};
    var st = this.state;
    var fm = this._resolveFireMode(fireMode);
    var ids = Array.isArray(attackerIds) ? attackerIds.slice() : (attackerIds ? [attackerIds] : []);
    var target = (targetId && typeof targetId === 'object') ? targetId : this.getUnit(targetId);
    function fail(reason, extra) {
      var o = {
        ok: false, reason: reason, fireMode: fm, attackerIds: ids,
        targetId: target ? target.id : targetId
      };
      if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
      return o;
    }
    if (!ids.length) return fail('no_attackers');
    var seen = {};
    for (var d = 0; d < ids.length; d++) {
      if (seen[ids[d]]) return fail('duplicate_attacker', { attackerId: ids[d] });
      seen[ids[d]] = true;
    }
    if (!target) return fail('unknown_target');
    if (ids.indexOf(target.id) !== -1) return fail('attacker_is_target');

    var attackers = [];
    var breakdown = [];
    var totalFp = 0;
    for (var i = 0; i < ids.length; i++) {
      var a = this.getUnit(ids[i]);
      var r = this._canFireAtCore(a, target, fm, {});
      if (!r.ok) return fail(r.reason, { failedAttackerId: ids[i], check: r });
      attackers.push(a);
      breakdown.push({
        attackerId: a.id, name: a.fullName, side: a.side, type: a.type,
        atk: r.atk, dist: r.dist, arc: r.arc, fp: r.fp, inMist: r.attackerInMist
      });
      totalFp += r.fp;
    }
    if (fm === 'REACT_FIRE' && ids.length > 1) return fail('react_fire_single_attacker');
    if (totalFp < 1) return fail('zero_total_firepower');

    var mistMod = this._computeMistMod(attackers, target);
    var boostMod = 0;
    if (options.useGermanBoost) {
      var bc = this.canUseGermanBoost(ids, fm);
      if (!bc.ok) return fail('german_boost_unavailable', { boostReason: bc.reason });
      boostMod = 1;
    }

    var stT = this.getUnitStats(target);
    var targetDef = stT.effDef;
    var crtCol = Data.lookupCRT(totalFp, 0).col;
    var outcomes = [];
    var hitCount = 0;
    var redCount = 0;
    for (var die = 1; die <= 6; die++) {
      var modDie = die + mistMod + boostMod;
      var row = Data.lookupCRT(totalFp, modDie);
      var hit;
      var effect;
      if (fm === 'REACT_FIRE') {
        hit = row.red;
        effect = row.red ? (target.type === 'destroyer' ? 'disrupted' : 'suppressed') : 'none';
      } else {
        hit = row.hitValue >= targetDef;
        effect = hit ? 'damage' : 'none';
      }
      if (hit) hitCount++;
      if (row.red) redCount++;
      outcomes.push({
        die: die, modDie: modDie, clampedDie: row.die, hitValue: row.hitValue,
        red: row.red, hit: hit, effect: effect, targetDef: targetDef
      });
    }

    return {
      ok: true, reason: null, fireMode: fm, attackerIds: ids, targetId: target.id,
      targetType: target.type, targetName: target.fullName,
      breakdown: breakdown, totalFp: totalFp, crtCol: crtCol,
      crtLabel: Data.CRT_COLS[crtCol] ? Data.CRT_COLS[crtCol].label : null,
      mistMod: mistMod, boostMod: boostMod,
      targetDef: targetDef, baseTargetDef: stT.def, targetDisrupted: !!target.disrupted,
      hitChance: hitCount / 6, redChance: redCount / 6, outcomes: outcomes
    };
  };

  /**
   * Resolve a fire attack immediately (rolls 1D6): updates suppressed /
   * disrupted / str / losses, marks attackers firedThisPhase, checks game over.
   * @param {string|string[]} attackerIds
   * @param {string} targetId
   * @param {object} [options] { useGermanBoost:boolean }
   */
  JutlandEngine.prototype.executeFire = function (attackerIds, targetId, options) {
    options = options || {};
    var st = this.state;
    var pv = this.previewFire(attackerIds, targetId, options.fireMode, options);
    if (!pv.ok) return pv;
    var fm = pv.fireMode;
    var target = this.getUnit(pv.targetId);
    var ids = pv.attackerIds;
    var tcol = target.col;
    var trow = target.row;

    var die = this.rollD6();
    var modDie = die + pv.mistMod + pv.boostMod;
    var row = Data.lookupCRT(pv.totalFp, modDie);

    for (var i = 0; i < ids.length; i++) {
      var a = this.getUnit(ids[i]);
      a.firedThisPhase = true;
      a.pendingFreeTurn = false;
    }
    // Each enemy ship may be targeted at most once per MAIN_FIRE / REACT_FIRE phase (even on a miss).
    target.targetedThisPhase = true;
    if (pv.boostMod > 0) st.germanBoostUsedThisTurn = true;

    var hit = false;
    var effect = 'none';
    var damage = 0;
    var destroyed = false;
    var suppressedApplied = false;
    var disruptedApplied = false;

    if (fm === 'REACT_FIRE') {
      // Red cell => DD disrupted, capital/cruiser suppressed; never damages.
      hit = row.red;
      if (row.red) {
        if (target.type === 'destroyer') {
          target.disrupted = true;
          disruptedApplied = true;
          effect = 'disrupted';
        } else {
          target.suppressed = true;
          suppressedApplied = true;
          effect = 'suppressed';
        }
      }
    } else {
      hit = row.hitValue >= pv.targetDef;
      if (hit) {
        var loss = this._applyStrengthLoss(target, 1, 'fire');
        damage = loss.lost;
        destroyed = loss.destroyed;
        effect = 'damage';
      }
    }

    var names = ids.map(function (id) { return st.units[id].fullName; }).join(' + ');
    var modText = '掷骰 ' + die +
      (pv.mistMod ? ' 雾 ' + pv.mistMod : '') +
      (pv.boostMod ? ' 加成 +' + pv.boostMod : '') +
      ' → ' + modDie + '（截断 ' + row.die + '）, FP ' + pv.totalFp + '（' + pv.crtLabel + '）';
    var resultText;
    if (fm === 'REACT_FIRE') {
      resultText = row.red
        ? '红格 → ' + target.fullName + (disruptedApplied ? ' 失去队形（规则7.2：驱逐吃压制转为失去队形）' : ' 压制')
        : '白格 → 无效果';
    } else {
      resultText = hit
        ? '命中值 ' + row.hitValue + ' >= 防御 ' + pv.targetDef + ' → ' + target.fullName + (destroyed ? ' 被击沉' : ' -1 强度') + ' (剩余 ' + target.str + ')'
        : '命中值 ' + row.hitValue + ' < 防御 ' + pv.targetDef + ' → 未命中';
    }
    this._log((fm === 'REACT_FIRE' ? '反应射击: ' : '主射击: ') + names + ' → ' + target.fullName + ' @(' + tcol + ',' + trow + ')；' + modText + '；' + resultText, {
      fire: true, fireMode: fm, attackerIds: ids.slice(), targetId: target.id,
      die: die, mistMod: pv.mistMod, boostMod: pv.boostMod, modDie: modDie, hitValue: row.hitValue,
      totalFp: pv.totalFp, red: row.red, hit: hit, targetDef: pv.targetDef, damage: damage, destroyed: destroyed, effect: effect
    });

    var ev = {
      type: 'fire',
      fireMode: fm,
      attackerIds: ids.slice(),
      targetId: target.id,
      targetSide: target.side,
      targetType: target.type,
      die: die,
      mistMod: pv.mistMod,
      boostMod: pv.boostMod,
      modDie: modDie,
      clampedDie: row.die,
      crtCol: row.col,
      totalFp: pv.totalFp,
      hitValue: row.hitValue,
      red: row.red,
      hit: hit,
      targetDef: pv.targetDef,
      effect: effect,
      damage: damage,
      destroyed: destroyed,
      suppressedApplied: suppressedApplied,
      disruptedApplied: disruptedApplied,
      col: tcol,
      row: trow,
      turn: st.turn,
      phase: st.phase,
      halfTurn: st.halfTurn
    };
    var go = this.checkGameOver();
    ev.gameOver = go;
    ev.winner = st.winner;
    st.lastEvent = ev;

    return {
      ok: true, reason: null, fireMode: fm, attackerIds: ids, targetId: target.id,
      targetName: target.fullName, targetType: target.type,
      die: die, mistMod: pv.mistMod, boostMod: pv.boostMod, modDie: modDie,
      clampedDie: row.die, crtCol: row.col, crtLabel: pv.crtLabel, totalFp: pv.totalFp,
      hitValue: row.hitValue, red: row.red, hit: hit, targetDef: pv.targetDef,
      effect: effect, damage: damage, destroyed: destroyed,
      suppressedApplied: suppressedApplied, disruptedApplied: disruptedApplied,
      gameOver: go, winner: st.winner, event: ev
    };
  };

  /* ------------------------------------------------------------------ */
  /* move options / reachable preview / warnings / legal actions         */
  /* ------------------------------------------------------------------ */

  /**
   * Legal movement options of one unit in the current move phase.
   * @returns {{canStep:boolean, stepInfo:object, canFreeTurn:boolean,
   *            canTurnInPlaceFacings:number[], inPlaceCost:number|null,
   *            canTorpedo:boolean, torpedoInfo:object}}
   */
  JutlandEngine.prototype.getLegalMoveOptions = function (unitId) {
    var st = this.state;
    var u = this.getUnit(unitId);
    var movingSide = this.getMovingSide();
    var inMovePhase = (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE');
    var stepInfo = this.canStepForward(unitId);
    var torpedoInfo = this.canFireTorpedo(unitId);
    var activeUnit = !!(u && inMovePhase && movingSide && u.side === movingSide &&
      st.activeSide === u.side && u.status === 'board');
    var facings = [];
    var inPlaceCost = u ? ((u.type === 'destroyer') ? 0 : 1) : null;
    if (activeUnit) {
      for (var f = 1; f <= 6; f++) {
        if (f === u.facing) continue;
        if (this.canTurnInPlace(unitId, f).ok) facings.push(f);
      }
    }
    return {
      unitId: unitId,
      canStep: !!stepInfo.ok,
      stepInfo: stepInfo,
      canFreeTurn: !!(activeUnit && u.pendingFreeTurn),
      canTurnInPlaceFacings: facings,
      inPlaceCost: inPlaceCost,
      canTorpedo: !!torpedoInfo.ok,
      torpedoInfo: torpedoInfo
    };
  };

  /**
   * Preview of reachable hexes during MAIN_MOVE / REACT_MOVE (Dijkstra over
   * states {col,row,facing,usedInPlace}). Models forward steps, mist cost
   * (1.5), leaving an enemy hex (flat 2), entering an enemy hex (MP -> 0),
   * the free ±60° turn after each step, the once-per-phase in-place turn,
   * enemy reinforce/retreat zones and German retreat exit.
   * @returns {Array<{col:number,row:number,key:string,minCost:number,
   *                  isRetreat:boolean,entersEnemy:boolean}>}
   */
  JutlandEngine.prototype.getReachablePreview = function (unitId) {
    var st = this.state;
    var self = this;
    var u = this.getUnit(unitId);
    if (!u) return [];
    var movingSide = this.getMovingSide();
    if (!movingSide) return [];
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return [];
    if (u.side !== movingSide || st.activeSide !== u.side) return [];
    if (u.status !== 'board') return [];
    if (!u.facing) return [];
    if (!(u.mp > 0)) return [];

    var startMp = u.mp;
    var enemyZone = u.side === 'DE' ? st.britishReinforceZone : st.germanReinforceZone;
    var retreatZone = st.germanRetreatZone;
    var inPlaceCost = (u.type === 'destroyer') ? 0 : 1;

    function stateKey(s) {
      return s.col + ',' + s.row + ',' + s.facing + ',' + (s.usedInPlace ? 1 : 0);
    }
    var best = {};
    var queue = [];
    var startState = { col: u.col, row: u.row, facing: u.facing, usedInPlace: !!u.usedInPlaceTurn, spent: 0 };
    best[stateKey(startState)] = 0;
    queue.push(startState);
    if (u.pendingFreeTurn) {
      for (var fd = -1; fd <= 1; fd += 2) {
        pushState({ col: u.col, row: u.row, facing: wrapFacing(u.facing + fd), usedInPlace: !!u.usedInPlaceTurn, spent: 0 });
      }
    }

    var reach = {};

    function pushState(ns) {
      var k = stateKey(ns);
      if (Object.prototype.hasOwnProperty.call(best, k) && best[k] <= ns.spent + EPS) return;
      best[k] = ns.spent;
      queue.push(ns);
    }

    while (queue.length) {
      // pick the lowest-cost state (Dijkstra)
      var bi = 0;
      for (var qi = 1; qi < queue.length; qi++) {
        if (queue[qi].spent < queue[bi].spent) bi = qi;
      }
      var cur = queue.splice(bi, 1)[0];
      if (best[stateKey(cur)] + EPS < cur.spent) continue;
      var rem = round2(startMp - cur.spent);
      if (rem < 0) continue;

      // in-place turn (once per move phase, any other facing)
      if (!cur.usedInPlace && rem + EPS >= inPlaceCost) {
        for (var f = 1; f <= 6; f++) {
          if (f === cur.facing) continue;
          pushState({
            col: cur.col, row: cur.row, facing: f, usedInPlace: true,
            spent: round2(cur.spent + inPlaceCost)
          });
        }
      }

      // one forward step in the current facing
      if (rem > 0) {
        var dest = Data.getNeighbor(cur.col, cur.row, cur.facing);
        if (!dest) continue;
        if (self._hexInZone(dest.col, dest.row, enemyZone)) continue;
        var isRetreat = false;
        if (self._hexInZone(dest.col, dest.row, retreatZone)) {
          if (u.side === 'DE') isRetreat = true;
          else continue; // GB may never enter the German retreat zone
        }
        var leavesEnemy = self._enemiesAt(cur.col, cur.row, u.side).length > 0;
        var entersEnemy = self._enemiesAt(dest.col, dest.row, u.side).length > 0;
        var cost;
        if (leavesEnemy) cost = 2; // flat 2, ignores mist
        else if (self.isHexInMist(dest.col, dest.row)) cost = 1.5;
        else cost = 1;
        if (rem + EPS < cost) continue;

        var spent = round2(cur.spent + cost);
        var key = Data.hexKey(dest.col, dest.row);
        if (!reach[key] || spent < reach[key].minCost - EPS) {
          reach[key] = {
            col: dest.col, row: dest.row, key: key, minCost: spent,
            isRetreat: isRetreat, entersEnemy: entersEnemy
          };
        } else {
          if (isRetreat) reach[key].isRetreat = true;
          if (entersEnemy) reach[key].entersEnemy = true;
        }
        // entering an enemy hex zeroes remaining MP (no further steps); retreat removes the unit.
        if (!isRetreat && !entersEnemy) {
          // free ±60° turn after the step (optional): each choice becomes the next facing
          for (var d = -1; d <= 1; d++) {
            pushState({
              col: dest.col, row: dest.row, facing: wrapFacing(cur.facing + d),
              usedInPlace: cur.usedInPlace, spent: spent
            });
          }
        }
      }
    }

    var out = Object.keys(reach).map(function (k) { return reach[k]; });
    out.sort(function (a, b) {
      if (a.col !== b.col) return a.col - b.col;
      return a.row - b.row;
    });
    return out;
  };

  /**
   * Advisory warnings for the current phase.
   * @returns {{momentumRisk:string[],
   *            stackingViolations:Array<{hexKey:string,side:string,unitIds:string[]}>,
   *            reinforceExitOverdue:string[]}}
   */
  JutlandEngine.prototype.getPhaseWarnings = function () {
    var st = this.state;
    var self = this;
    var out = { momentumRisk: [], stackingViolations: [], reinforceExitOverdue: [] };
    var inMove = (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE');
    var side = st.activeSide;
    var counts = st.movePhasesCompletedThisTurn || { DE: 0, GB: 0 };

    // momentum risk (MAIN_MOVE)
    if (st.phase === 'MAIN_MOVE' && side) {
      out.momentumRisk = this._sortedUnits(function (u) {
        return u.side === side && u.status === 'board' &&
          !self._isReinforceMomentumExempt(u) && u.mp > 1;
      }).map(function (u) { return u.id; });
    }

    // stacking violations (MAIN_MOVE / REACT_MOVE)
    if (inMove && side) {
      var zone = this.getReinforceZone(side);
      var groups = {};
      this._sortedUnits(function (u) {
        return u.side === side && u.status === 'board' && !u.inReinforceZone &&
          !self._hexInZone(u.col, u.row, zone);
      }).forEach(function (u) {
        var key = Data.hexKey(u.col, u.row);
        if (!groups[key]) groups[key] = [];
        groups[key].push(u.id);
      });
      Object.keys(groups).sort().forEach(function (key) {
        if (groups[key].length > 1) {
          out.stackingViolations.push({ hexKey: key, side: side, unitIds: groups[key].slice() });
        }
      });
    }

    // rule 8.2: still in the reinforce zone at the end of turn entered+1's second move phase
    var movingSide = this.getMovingSide();
    var overdue = [];
    this._sortedUnits(function (u) {
      return u.status === 'board' && u.inReinforceZone &&
        u.enteredReinforceTurn !== null && u.enteredReinforceTurn !== undefined;
    }).forEach(function (u) {
      if (st.turn < u.enteredReinforceTurn + 1) return;
      var c = counts[u.side] || 0;
      var inSecondMove = inMove && movingSide === u.side && c === 1;
      if (inSecondMove || c >= 2) overdue.push(u.id);
    });
    out.reinforceExitOverdue = overdue;
    return out;
  };

  /** True iff the active side has any legal action in the current phase. */
  JutlandEngine.prototype.hasAnyLegalAction = function () {
    var st = this.state;
    if (st.phase === 'PREP_CHOOSE_ZONE') return !!st.pendingZoneChoice;
    if (st.phase === 'GAME_OVER' || st.phase === 'SETUP' || st.phase === 'CLEANUP' || st.phase === 'END') return false;

    if (st.phase === 'MAIN_MOVE' || st.phase === 'REACT_MOVE') {
      var moving = this.getMovingSide();
      if (!moving) return false;
      var units = this._sortedUnits(function (u) { return u.side === moving && u.status === 'board'; });
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (u.pendingFreeTurn) return true;
        if (this.canStepForward(u.id).ok) return true;
        for (var f = 1; f <= 6; f++) {
          if (f !== u.facing && this.canTurnInPlace(u.id, f).ok) return true;
        }
        if (st.phase === 'MAIN_MOVE' && this.canFireTorpedo(u.id).ok) return true;
      }
      return false;
    }

    if (st.phase === 'MAIN_FIRE' || st.phase === 'REACT_FIRE') {
      var fireSide = st.activeSide;
      var isReact = (st.phase === 'REACT_FIRE');
      var list = this._sortedUnits(function (u) {
        if (u.side !== fireSide || u.status !== 'board') return false;
        if (u.inReinforceZone || u.firedThisPhase) return false;
        return isReact ? u.type === 'capital' : (u.type === 'capital' || u.type === 'cruiser');
      });
      for (var j = 0; j < list.length; j++) {
        if (this.getValidTargets(list[j].id, st.phase).length > 0) return true;
      }
      return false;
    }
    return false;
  };

  /**
   * Adjust a unit that is currently in its side's reinforce zone: the hex must
   * be one of the zone's 3 hexes; facing (optional) must be 1..6.
   * @returns {{ok:boolean, reason:string|null, unitId?:string, col?:number, row?:number, facing?:number}}
   */
  JutlandEngine.prototype.repositionReinforcement = function (unitId, col, row, facing) {
    var st = this.state;
    var u = this.getUnit(unitId);
    if (!u) return { ok: false, reason: 'unknown_unit' };
    if (st.phase === 'GAME_OVER' || st.phase === 'SETUP') return { ok: false, reason: 'wrong_phase' };
    if (u.status !== 'board') return { ok: false, reason: 'unit_not_on_board' };
    if (!u.inReinforceZone) return { ok: false, reason: 'not_in_reinforce_zone' };
    var zone = this.getReinforceZone(u.side);
    if (!zone) return { ok: false, reason: 'no_reinforce_zone' };
    if (!isInt(col) || !isInt(row) || !Data.isValidHex(col, row) || !this._hexInZone(col, row, zone)) {
      return { ok: false, reason: 'hex_not_in_reinforce_zone' };
    }
    var newFacing = u.facing;
    if (facing !== undefined && facing !== null) {
      if (!isInt(facing) || facing < 1 || facing > 6) return { ok: false, reason: 'invalid_facing' };
      newFacing = facing;
    }
    var from = { col: u.col, row: u.row, facing: u.facing };
    u.col = col;
    u.row = row;
    u.facing = newFacing;
    this._log('增援区调整: ' + u.fullName + ' (' + from.col + ',' + from.row + ')→(' + col + ',' + row + ')，朝向 ' + newFacing, {
      repositionReinforcement: true, unitId: u.id, from: from,
      to: { col: col, row: row, facing: newFacing }
    });
    return {
      ok: true, reason: null, unitId: u.id, col: col, row: row, facing: newFacing, from: from
    };
  };

  /* ------------------------------------------------------------------ */
  /* scoring / game over                                                 */
  /* ------------------------------------------------------------------ */

  /**
   * Victory score per SPEC Section 5. Updates and returns state.score.
   *   deVP = 2 * floor(gbCapitalLost / 2) (+1 if GB lost more non-cap str)
   *   gbVP = deCapitalLost (+1 if DE lost more non-cap str)
   */
  JutlandEngine.prototype.computeScore = function () {
    var st = this.state;
    var L = st.losses || emptyLosses();
    var deCapitalLost = (L.DE && L.DE.capital) || 0;
    var deNonCapLost = (L.DE && L.DE.nonCapital) || 0;
    var gbCapitalLost = (L.GB && L.GB.capital) || 0;
    var gbNonCapLost = (L.GB && L.GB.nonCapital) || 0;
    var nonCapBonusSide = null;
    var bonusDE = 0;
    var bonusGB = 0;
    if (gbNonCapLost > deNonCapLost) { nonCapBonusSide = 'DE'; bonusDE = 1; }
    else if (deNonCapLost > gbNonCapLost) { nonCapBonusSide = 'GB'; bonusGB = 1; }
    var deVP = 2 * Math.floor(gbCapitalLost / 2) + bonusDE;
    var gbVP = deCapitalLost + bonusGB;
    var score = {
      deVP: deVP,
      gbVP: gbVP,
      diff: deVP - gbVP,
      deCapitalLost: deCapitalLost,
      gbCapitalLost: gbCapitalLost,
      deNonCapLost: deNonCapLost,
      gbNonCapLost: gbNonCapLost,
      nonCapBonusSide: nonCapBonusSide
    };
    st.score = score;
    return score;
  };

  /**
   * End the game if `isTurn9End` or no German capital ship remains
   * board/offboard (all destroyed or retreated). Sets phase GAME_OVER and
   * winner = diff >= 3 ? 'DE' : 'GB'. Returns true iff the game is over.
   */
  JutlandEngine.prototype.checkGameOver = function (isTurn9End) {
    var st = this.state;
    if (st.phase === 'GAME_OVER') return true;
    var deCapRemaining = false;
    var ids = Object.keys(st.units);
    for (var i = 0; i < ids.length; i++) {
      var u = st.units[ids[i]];
      if (u.side === 'DE' && u.type === 'capital' && (u.status === 'board' || u.status === 'offboard')) {
        deCapRemaining = true;
        break;
      }
    }
    var over = !!isTurn9End || !deCapRemaining;
    if (!over) return false;
    var score = this.computeScore();
    st.phase = 'GAME_OVER';
    st.winner = (score.diff >= 3) ? 'DE' : 'GB';
    st.lastEvent = {
      type: 'gameOver', turn: st.turn, reason: !deCapRemaining ? 'no_german_capital' : 'turn9_end',
      score: score, winner: st.winner
    };
    this._log('游戏结束: ' + st.winner + ' 获胜（DE ' + score.deVP + ' VP vs GB ' + score.gbVP + ' VP，差 ' + score.diff + '）',
      { gameOver: true, winner: st.winner, score: score, reason: st.lastEvent.reason });
    return true;
  };

  /* ------------------------------------------------------------------ */
  /* move phase end: momentum, stacking, reinforce exit (rule 8.2)      */
  /* ------------------------------------------------------------------ */

  JutlandEngine.prototype._getMovePhaseCounts = function () {
    var st = this.state;
    if (!st.movePhasesCompletedThisTurn || typeof st.movePhasesCompletedThisTurn !== 'object') {
      st.movePhasesCompletedThisTurn = { DE: 0, GB: 0 };
    }
    if (typeof st.movePhasesCompletedThisTurn.DE !== 'number') st.movePhasesCompletedThisTurn.DE = 0;
    if (typeof st.movePhasesCompletedThisTurn.GB !== 'number') st.movePhasesCompletedThisTurn.GB = 0;
    return st.movePhasesCompletedThisTurn;
  };

  /**
   * Resolve end-of-move-phase effects for the moving side (MAIN_MOVE or
   * REACT_MOVE): momentum damage (MAIN_MOVE only), stacking elimination,
   * rule 8.2 reinforce-zone exit check on the side's 2nd move phase of the
   * turn. Increments movePhasesCompletedThisTurn[side] and checks game over.
   */
  JutlandEngine.prototype._resolveMovePhaseEnd = function () {
    var st = this.state;
    var self = this;
    var phase = st.phase;
    if (phase !== 'MAIN_MOVE' && phase !== 'REACT_MOVE') {
      return { ok: false, reason: 'wrong_phase' };
    }
    var side = st.activeSide;
    var counts = this._getMovePhaseCounts();
    var result = {
      ok: true, phase: phase, side: side,
      momentum: [], stacking: [], reinforceExit: [],
      movePhasesCompleted: counts[side] || 0,
      gameOver: false
    };

    /* 1. Momentum penalty (MAIN_MOVE only) */
    if (phase === 'MAIN_MOVE') {
      var risk = this._sortedUnits(function (u) {
        return u.side === side && u.status === 'board' &&
          !self._isReinforceMomentumExempt(u) && u.mp > 1;
      });
      for (var i = 0; i < risk.length; i++) {
        var u = risk[i];
        var mp = u.mp;
        var loss = this._applyStrengthLoss(u, 1, 'momentum');
        result.momentum.push({
          unitId: u.id, side: u.side, mp: mp, lost: loss.lost,
          destroyed: loss.destroyed, cause: 'momentum'
        });
        this._log('动量惩罚: ' + u.fullName + ' 剩余 MP ' + mp + ' (>1) → -1 强度' +
          (loss.destroyed ? '，被击沉' : '（剩余 ' + u.str + '）'),
          { momentum: true, unitId: u.id, mp: mp, lost: loss.lost, destroyed: loss.destroyed });
      }
    }

    /* 2. Stacking limit (MAIN_MOVE and REACT_MOVE) */
    var zone = this.getReinforceZone(side);
    var groups = {};
    this._sortedUnits(function (u) {
      return u.side === side && u.status === 'board' && !u.inReinforceZone &&
        !self._hexInZone(u.col, u.row, zone);
    }).forEach(function (u) {
      var key = Data.hexKey(u.col, u.row);
      if (!groups[key]) groups[key] = [];
      groups[key].push(u);
    });
    var hexKeys = Object.keys(groups).sort();
    for (var g = 0; g < hexKeys.length; g++) {
      var hk = hexKeys[g];
      var list = groups[hk];
      if (list.length <= 1) continue;
      // weakest first: lowest TYPE_RANK, then lowest str, then alphabetical id
      list.sort(function (a, b) {
        var ra = (TYPE_RANK[a.type] !== undefined) ? TYPE_RANK[a.type] : 0;
        var rb = (TYPE_RANK[b.type] !== undefined) ? TYPE_RANK[b.type] : 0;
        if (ra !== rb) return ra - rb;
        if (a.str !== b.str) return a.str - b.str;
        return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
      });
      var victims = list.slice(0, list.length - 1);
      var entryS = { hexKey: hk, side: side, unitIds: list.map(function (x) { return x.id; }), eliminated: [] };
      for (var v = 0; v < victims.length; v++) {
        var vu = victims[v];
        var full = vu.str;
        var vLoss = this._applyStrengthLoss(vu, full, 'stacking');
        entryS.eliminated.push({
          unitId: vu.id, type: vu.type, lost: vLoss.lost,
          destroyed: vLoss.destroyed, cause: 'stacking'
        });
        this._log('堆叠超限: 六角格 (' + hk + ') ' + vu.fullName + ' 被消灭（损失 ' + vLoss.lost + ' 强度）',
          { stacking: true, hexKey: hk, side: side, unitId: vu.id, lost: vLoss.lost });
      }
      result.stacking.push(entryS);
    }

    /* 3. Rule 8.2 reinforce exit check on this side's 2nd move phase */
    var nextCount = (counts[side] || 0) + 1;
    counts[side] = nextCount;
    result.movePhasesCompleted = nextCount;
    if (nextCount >= 2) {
      var overdue = this._sortedUnits(function (u) {
        return u.side === side && u.status === 'board' && u.inReinforceZone &&
          u.enteredReinforceTurn !== null && u.enteredReinforceTurn !== undefined &&
          st.turn >= u.enteredReinforceTurn + 1;
      });
      for (var r = 0; r < overdue.length; r++) {
        var ru = overdue[r];
        var entryR = {
          unitId: ru.id, side: ru.side, enteredReinforceTurn: ru.enteredReinforceTurn,
          steps: [], action: null, lost: 0, destroyed: false
        };
        // auto-step out if possible
        var guard = 0;
        while (st.phase !== 'GAME_OVER' && ru.status === 'board' && ru.inReinforceZone && guard < 6) {
          var chk = this.canStepForward(ru.id);
          if (!chk.ok) break;
          var mv = this.stepForward(ru.id);
          guard++;
          if (!mv.ok) break;
          entryR.steps.push({ from: mv.from, to: mv.to, cost: mv.cost, retreated: !!mv.retreated });
          if (mv.retreated) break;
        }
        if (ru.status === 'board' && ru.inReinforceZone) {
          var l8 = this._applyStrengthLoss(ru, ru.str, 'reinforce_overdue');
          entryR.action = 'eliminated';
          entryR.lost = l8.lost;
          entryR.destroyed = l8.destroyed;
          this._log('增援区逾期: ' + ru.fullName + ' 第 ' + st.turn + ' 回合第 2 个移动阶段结束仍在增援区且无法离开 → 被消灭（损失 ' + l8.lost + ' 强度）',
            { reinforceOverdue: true, unitId: ru.id, lost: l8.lost, destroyed: l8.destroyed });
        } else if (ru.status === 'retreated') {
          entryR.action = 'retreated';
          this._log('增援区逾期: ' + ru.fullName + ' 被迫离开增援区并进入撤退区撤离',
            { reinforceOverdue: true, unitId: ru.id, action: 'retreated' });
        } else {
          entryR.action = 'stepped_out';
          this._log('增援区逾期: ' + ru.fullName + ' 被迫离开增援区 → (' + ru.col + ',' + ru.row + ')',
            { reinforceOverdue: true, unitId: ru.id, to: { col: ru.col, row: ru.row } });
        }
        result.reinforceExit.push(entryR);
      }
    }

    if (st.phase !== 'GAME_OVER') this.checkGameOver(false);
    result.gameOver = (st.phase === 'GAME_OVER');
    return result;
  };

  /* ------------------------------------------------------------------ */
  /* cleanup phase                                                       */
  /* ------------------------------------------------------------------ */

  /**
   * True iff `enemy` (a capital ship) has legal range + LOS to `target`
   * (ignores firedThisPhase / dividedFire / arc; respects night, mist
   * range-1, mist LOS polygons and reinforce-zone protection).
   */
  JutlandEngine.prototype._enemyCapitalThreatens = function (enemy, target) {
    var st = this.state;
    if (!enemy || !target) return false;
    if (enemy.side === target.side) return false;
    if (enemy.type !== 'capital') return false;
    if (enemy.status !== 'board' || target.status !== 'board') return false;
    if (enemy.inReinforceZone || target.inReinforceZone) return false;
    var dist = Data.hexDist({ col: enemy.col, row: enemy.row }, { col: target.col, row: target.row });
    var maxR = Math.min(enemy.maxRange, st.isNight ? 2 : 99);
    if (dist > maxR) return false;
    var eMist = this.isHexInMist(enemy.col, enemy.row);
    var tMist = this.isHexInMist(target.col, target.row);
    if ((eMist || tMist) && dist > 1) return false;
    if (dist >= 2 && this._losBlockedByMist(enemy, target)) return false;
    return true;
  };

  /**
   * Cleanup (actor): each actor disrupted unit outside legal range+LOS of ALL
   * enemy capitals auto-clears disrupted, else rolls 1D6 (4-6 clears). Then
   * clears suppressed on ALL units board-wide. Logs every roll.
   */
  JutlandEngine.prototype._runCleanup = function (actorSide) {
    var st = this.state;
    var result = {
      ok: true, actorSide: actorSide, results: [],
      cleared: [], stayed: [], suppressedCleared: []
    };
    var enemies = this._sortedUnits(function (e) {
      return e.side !== actorSide && e.type === 'capital' && e.status === 'board' && !e.inReinforceZone;
    });
    var disrupted = this._sortedUnits(function (u) {
      return u.side === actorSide && u.status === 'board' && u.disrupted;
    });
    for (var i = 0; i < disrupted.length; i++) {
      var u = disrupted[i];
      var threatIds = [];
      if (!u.inReinforceZone) {
        for (var e = 0; e < enemies.length; e++) {
          if (this._enemyCapitalThreatens(enemies[e], u)) threatIds.push(enemies[e].id);
        }
      }
      var entry = {
        unitId: u.id, side: u.side, threatened: threatIds.length > 0,
        threats: threatIds, roll: null, auto: false, cleared: false
      };
      if (!threatIds.length) {
        u.disrupted = false;
        entry.auto = true;
        entry.cleared = true;
        result.cleared.push(u.id);
        this._log('清理: ' + u.fullName + ' 不在任何敌方主力舰的合法射程+视线内，自动解除混乱',
          { cleanup: true, unitId: u.id, auto: true, cleared: true });
      } else {
        var die = this.rollD6();
        entry.roll = die;
        if (die >= 4) {
          u.disrupted = false;
          entry.cleared = true;
          result.cleared.push(u.id);
          this._log('清理: ' + u.fullName + ' 受威胁（' + threatIds.join(', ') + '），掷骰 ' + die + ' (4-6) → 解除混乱',
            { cleanup: true, unitId: u.id, die: die, cleared: true, threats: threatIds });
        } else {
          result.stayed.push(u.id);
          this._log('清理: ' + u.fullName + ' 受威胁（' + threatIds.join(', ') + '），掷骰 ' + die + ' (1-3) → 保持混乱',
            { cleanup: true, unitId: u.id, die: die, cleared: false, threats: threatIds });
        }
      }
      result.results.push(entry);
    }

    // clear suppressed on ALL units board-wide
    var all = this.getUnits();
    for (var k = 0; k < all.length; k++) {
      if (all[k].suppressed) result.suppressedCleared.push(all[k].id);
      all[k].suppressed = false;
    }
    if (result.suppressedCleared.length) {
      this._log('清理: 移除全图压制标记 (' + result.suppressedCleared.join(', ') + ')',
        { cleanup: true, suppressedCleared: result.suppressedCleared.slice() });
    }
    return result;
  };

  /* ------------------------------------------------------------------ */
  /* end of turn / reinforcements                                        */
  /* ------------------------------------------------------------------ */

  /**
   * End-of-turn reinforcement arrivals (end of turns 2..5):
   *   DE: Turn 2 roll 3-6, Turn 3 remaining auto-arrive.
   *   GB: Turn 4 roll 4-6, Turn 5 auto-arrive
   *       (britishBoost: Turn 3 4-6, Turn 4 4-6, Turn 5 auto-arrive).
   * Then checks game over (turn 9 end) or advances the turn and runs prep.
   */
  JutlandEngine.prototype._runEndReinforce = function () {
    var st = this.state;
    var self = this;
    var result = {
      ok: true, turn: st.turn, arrivals: [], rolls: [], skipped: [],
      gameOver: false, winner: null, nextTurn: null, prep: null, phase: st.phase
    };
    if (st.phase === 'GAME_OVER') {
      result.ok = false;
      result.reason = 'game_over';
      return result;
    }

    function placeUnit(u, zone, auto, die) {
      var edge = zone.edge || 'top';
      var hexes = (zone.hexes && zone.hexes.length) ? zone.hexes : [zone.center || { col: 0, row: 0 }];
      var center = zone.center || hexes[0];
      // Spread arrivals cleanly across all 3 reinforce-zone hexes (preferring least-crowded, tie-break center)
      var pick = center;
      var bestCnt = Infinity;
      for (var hi = 0; hi < hexes.length; hi++) {
        var hx = hexes[hi];
        var cnt = self.getUnitsAt(hx.col, hx.row).filter(function (x) { return x.side === u.side; }).length;
        var isCenter = (hx.col === center.col && hx.row === center.row);
        if (cnt < bestCnt || (cnt === bestCnt && isCenter)) {
          bestCnt = cnt;
          pick = hx;
        }
      }
      u.col = pick.col;
      u.row = pick.row;
      u.facing = inwardFacing(edge);
      u.status = 'board';
      u.inReinforceZone = true;
      u.enteredReinforceTurn = st.turn;
      u.suppressed = false;
      u.disrupted = false;
      u.mp = 0;
      u.movedThisPhase = false;
      u.usedInPlaceTurn = false;
      u.usedTorpedo = false;
      u.pendingFreeTurn = false;
      u.firedThisPhase = false;
      u.targetedThisPhase = false;
      var entry = {
        unitId: u.id, side: u.side, auto: !!auto,
        col: u.col, row: u.row, facing: u.facing,
        edge: edge, enteredReinforceTurn: st.turn
      };
      if (die !== undefined && die !== null) entry.die = die;
      result.arrivals.push(entry);
      self._log('增援抵达: ' + u.fullName + (auto ? '（自动）' : '（掷骰 ' + die + '）') +
        ' → 增援区中心 (' + u.col + ',' + u.row + ')，朝向 ' + u.facing,
        { reinforce: true, unitId: u.id, side: u.side, col: u.col, row: u.row, facing: u.facing, auto: !!auto, die: die });
      return entry;
    }

    function arriveByRoll(side, zone, threshold) {
      var off = self._sortedUnits(function (u) { return u.side === side && u.status === 'offboard'; });
      if (!off.length) return;
      if (!zone) {
        off.forEach(function (u) { result.skipped.push({ unitId: u.id, side: side, reason: 'no_reinforce_zone' }); });
        return;
      }
      for (var i = 0; i < off.length; i++) {
        var u = off[i];
        var die = self.rollD6();
        var arrived = die >= threshold;
        result.rolls.push({ unitId: u.id, side: side, die: die, threshold: threshold, arrived: arrived, turn: st.turn });
        if (arrived) {
          placeUnit(u, zone, false, die);
        } else {
          self._log('增援判定: ' + u.fullName + ' 掷骰 ' + die + ' (<' + threshold + ') → 未抵达', {
            reinforce: true, unitId: u.id, side: side, die: die, threshold: threshold, arrived: false
          });
        }
      }
    }

    function arriveAuto(side, zone) {
      var off = self._sortedUnits(function (u) { return u.side === side && u.status === 'offboard'; });
      if (!off.length) return;
      if (!zone) {
        off.forEach(function (u) { result.skipped.push({ unitId: u.id, side: side, reason: 'no_reinforce_zone' }); });
        return;
      }
      for (var i = 0; i < off.length; i++) placeUnit(off[i], zone, true);
    }

    /* DE: Turn 2 roll 3-6, Turn 3 remaining auto */
    if (st.turn === 2) arriveByRoll('DE', st.germanReinforceZone, 3);
    else if (st.turn === 3) arriveAuto('DE', st.germanReinforceZone);

    /* GB: Turn 4 roll 4-6, Turn 5 auto (britishBoost: Turn 3 4-6, Turn 4 4-6, Turn 5 auto) */
    if (st.optionalRules.britishBoost) {
      if (st.turn === 3 || st.turn === 4) arriveByRoll('GB', st.britishReinforceZone, 4);
      else if (st.turn === 5) arriveAuto('GB', st.britishReinforceZone);
    } else {
      if (st.turn === 4) arriveByRoll('GB', st.britishReinforceZone, 4);
      else if (st.turn === 5) arriveAuto('GB', st.britishReinforceZone);
    }

    /* game over at end of turn 9 (or all DE capitals gone) */
    var over = this.checkGameOver(st.turn >= 9);
    result.gameOver = over;
    result.winner = st.winner;
    if (over) {
      result.phase = st.phase;
      return result;
    }

    st.turn += 1;
    result.nextTurn = st.turn;
    var prep = this.startTurnPrep();
    result.prep = prep;
    result.phase = st.phase;
    result.activeSide = st.activeSide;
    result.turn = st.turn;
    result.awaitingZoneChoice = !!(prep && prep.awaitingZoneChoice);
    return result;
  };

  /**
   * Advance to the next phase:
   *   MAIN_MOVE -> REACT_MOVE -> REACT_FIRE -> MAIN_FIRE ->
   *   CLEANUP (auto-runs _runCleanup) -> SECOND half MAIN_MOVE, or
   *   after the SECOND half -> _runEndReinforce().
   */
  JutlandEngine.prototype.endPhase = function () {
    var st = this.state;
    var self = this;
    var from = st.phase;
    var result = {
      ok: true, reason: null, from: from, phase: st.phase,
      activeSide: st.activeSide, halfTurn: st.halfTurn,
      turn: st.turn, gameOver: false
    };

    if (from === 'GAME_OVER') { result.ok = false; result.reason = 'game_over'; return result; }
    if (from === 'SETUP' || from === 'PREP' || from === 'PREP_CHOOSE_ZONE') {
      result.ok = false;
      result.reason = 'wrong_phase';
      return result;
    }

    function advanceAfterCleanup() {
      if (st.halfTurn === 'FIRST') {
        self._beginHalf('SECOND');
        result.phase = st.phase;
        result.activeSide = st.activeSide;
        result.halfTurn = st.halfTurn;
        return result;
      }
      var endRes = self._runEndReinforce();
      result.endReinforce = endRes;
      result.gameOver = !!endRes.gameOver || st.phase === 'GAME_OVER';
      result.winner = st.winner;
      result.phase = st.phase;
      result.activeSide = st.activeSide;
      result.halfTurn = st.halfTurn;
      result.turn = st.turn;
      return result;
    }

    if (from === 'MAIN_MOVE') {
      result.movePhaseEnd = this._resolveMovePhaseEnd();
      if (st.phase === 'GAME_OVER') {
        result.gameOver = true;
        result.winner = st.winner;
        result.phase = st.phase;
        return result;
      }
      var reactor = this.getReactorSide();
      this._initMovePhase(reactor, false);
      st.phase = 'REACT_MOVE';
      st.activeSide = reactor;
      st.lastEvent = { type: 'phase', phase: 'REACT_MOVE', halfTurn: st.halfTurn, activeSide: reactor, turn: st.turn };
      this._log('第' + st.turn + '回合: ' + reactor + ' 反应移动', { phase: 'REACT_MOVE', halfTurn: st.halfTurn, actor: reactor });
      result.phase = st.phase;
      result.activeSide = st.activeSide;
      return result;
    }

    if (from === 'REACT_MOVE') {
      result.movePhaseEnd = this._resolveMovePhaseEnd();
      if (st.phase === 'GAME_OVER') {
        result.gameOver = true;
        result.winner = st.winner;
        result.phase = st.phase;
        return result;
      }
      var reactorF = this.getReactorSide();
      this._initFirePhase(reactorF);
      st.phase = 'REACT_FIRE';
      st.lastEvent = { type: 'phase', phase: 'REACT_FIRE', halfTurn: st.halfTurn, activeSide: reactorF, turn: st.turn };
      this._log('第' + st.turn + '回合: ' + reactorF + ' 反应射击', { phase: 'REACT_FIRE', halfTurn: st.halfTurn, actor: reactorF });
      result.phase = st.phase;
      result.activeSide = st.activeSide;
      return result;
    }

    if (from === 'REACT_FIRE') {
      var actorF = this.getActorSide();
      this._initFirePhase(actorF);
      st.phase = 'MAIN_FIRE';
      st.lastEvent = { type: 'phase', phase: 'MAIN_FIRE', halfTurn: st.halfTurn, activeSide: actorF, turn: st.turn };
      this._log('第' + st.turn + '回合: ' + actorF + ' 主射击', { phase: 'MAIN_FIRE', halfTurn: st.halfTurn, actor: actorF });
      result.phase = st.phase;
      result.activeSide = st.activeSide;
      return result;
    }

    if (from === 'MAIN_FIRE') {
      var actorC = this.getActorSide();
      st.activeSide = actorC;
      st.phase = 'CLEANUP';
      st.lastEvent = { type: 'phase', phase: 'CLEANUP', halfTurn: st.halfTurn, activeSide: actorC, turn: st.turn };
      this._log('第' + st.turn + '回合: ' + actorC + ' 清理', { phase: 'CLEANUP', halfTurn: st.halfTurn, actor: actorC });
      result.cleanup = this._runCleanup(actorC);
      result.phase = st.phase;
      return advanceAfterCleanup();
    }

    if (from === 'CLEANUP') {
      return advanceAfterCleanup();
    }

    result.ok = false;
    result.reason = 'wrong_phase';
    return result;
  };

  return JutlandEngine;
});
