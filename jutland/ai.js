/* Jutland AI v2 — Tactical Naval Commander (UMD module)
 * Browser: window.JutlandAI (constructor), consumes window.JutlandData
 * Node:    module.exports = JutlandAI, requires ./data.js
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.JutlandAI = factory(root.JutlandData);
  }
})(typeof self !== 'undefined' ? self : this, function (Data) {
  'use strict';

  var D = Data;
  var TYPE_ORDER = { destroyer: 0, cruiser: 1, capital: 2 };

  function safeArc(a, b) {
    if (!a || !b) return null;
    if (a.col === b.col && a.row === b.row) return 'broadside';
    try { return D.getFiringArc(a, b); } catch (e) { return null; }
  }

  function wrapFacing(f) {
    return ((f - 1) % 6 + 6) % 6 + 1;
  }

  function facingAlignment(from, facing, to) {
    if (from.col === to.col && from.row === to.row) return 1;
    var p1 = D.hexToPixel(from.col, from.row, 1);
    var p2 = D.hexToPixel(to.col, to.row, 1);
    var dx = p2.x - p1.x, dy = p2.y - p1.y;
    var len = Math.hypot(dx, dy) || 1;
    var fv = D.FACING_VECTORS[facing] || [0, -1];
    return (dx * fv[0] + dy * fv[1]) / len; // -1..+1
  }

  function JutlandAI(opts) {
    opts = opts || {};
    this.difficulty = (opts.difficulty === 'casual') ? 'casual' : 'commander';
    this.difficultyLabel = JutlandAI.DIFFICULTIES[this.difficulty];
    this._queue = [];
    this._planned = new Set();
    this._planKey = null;
    this._replans = 0;
  }

  JutlandAI.DIFFICULTIES = {
    casual: '副官 · 休闲',
    commander: '司令 · 进阶'
  };

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  JutlandAI.prototype.reset = function () {
    this._queue = [];
    this._planned = new Set();
    this._planKey = null;
    this._replans = 0;
  };

  JutlandAI.prototype.applyAction = function (engine, action) {
    if (!action || !action.type) throw new Error('Invalid action: ' + JSON.stringify(action));
    switch (action.type) {
      case 'chooseZoneEdge':
        return engine.chooseZoneEdge(action.edge);
      case 'repositionReinforcement':
        return engine.repositionReinforcement(action.unitId, action.col, action.row, action.facing);
      case 'stepForward':
        return engine.stepForward(action.unitId);
      case 'freeTurn':
        return engine.freeTurn(action.unitId, action.delta);
      case 'turnInPlace':
        return engine.turnInPlace(action.unitId, action.facing);
      case 'fireTorpedo':
        return engine.fireTorpedo(action.unitId);
      case 'executeFire':
        return engine.executeFire(action.attackerIds, action.targetId, { useGermanBoost: !!action.useGermanBoost });
      case 'endPhase':
        return engine.endPhase();
      default:
        throw new Error('Unknown action type: ' + action.type);
    }
  };

  JutlandAI.prototype.nextAction = function (engine) {
    if (!engine || !engine.state) return null;
    var st = engine.state;
    if (!st || st.phase === 'GAME_OVER' || st.phase === 'SETUP') return null;

    if (st.phase === 'PREP_CHOOSE_ZONE' && !st.pendingZoneChoice) {
      if (typeof engine.startTurnPrep === 'function') {
        try { engine.startTurnPrep(); } catch (e) { /* ignore */ }
      }
      st = engine.state;
      this.reset();
      if (!st || st.phase === 'GAME_OVER' || st.phase === 'SETUP') return null;
    }

    var key = [st.turn, st.halfTurn, st.phase, st.activeSide].join('|');
    if (key !== this._planKey) {
      this._planKey = key;
      this._queue = [];
      this._planned = new Set();
      this._replans = 0;
    }

    if (st.phase === 'PREP_CHOOSE_ZONE') {
      this._queue = [];
      return this._chooseZone(engine, st);
    }
    if (st.phase === 'REACT_FIRE') {
      this._queue = [];
      return this._planReactFire(engine, st);
    }
    if (st.phase === 'MAIN_FIRE') {
      this._queue = [];
      return this._planMainFire(engine, st);
    }
    if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') {
      return { type: 'endPhase' };
    }

    // Movement phases: queued atomic actions with smart front-to-back unit order
    for (var attempt = 0; attempt < 8; attempt++) {
      while (this._queue.length) {
        var qa = this._queue.shift();
        if (this._isLegal(engine, qa)) return qa;
        this._queue = [];
        this._replans++;
        break;
      }
      if (this._replans > 45) return { type: 'endPhase' };

      var side = st.activeSide || (engine.getMovingSide ? engine.getMovingSide() : null);
      var self = this;
      var remaining = engine.getUnits().filter(function (u) {
        return u.side === side && u.status === 'board' && u.col != null && !self._planned.has(u.id);
      });
      if (!remaining.length) return { type: 'endPhase' };

      var picked = this._pickNextUnitToMove(engine, remaining, st);
      this._planned.add(picked.id);

      // If unit is in reinforce zone, check whether repositioning across the 3 zone hexes helps it exit cleanly
      var preActions = [];
      if (picked.inReinforceZone && typeof engine.repositionReinforcement === 'function') {
        var bestRepo = this._chooseReinforceReposition(engine, picked, st);
        if (bestRepo) {
          preActions.push(bestRepo);
        }
      }

      var plan = [];
      try {
        // If repositioning first, emit reposition now and re-plan movement on next tick so simulator sees new pos/facing!
        if (preActions.length) {
          if (this._isLegal(engine, preActions[0])) {
            // Unmark planned so unit still moves out immediately after repositioning!
            this._planned.delete(picked.id);
            return preActions[0];
          }
        }
        plan = this._planMovement(engine, picked, st) || [];
      } catch (e) {
        plan = [];
      }

      if (plan.length) {
        this._queue = plan.slice(1);
        if (this._isLegal(engine, plan[0])) return plan[0];
        this._queue = [];
        this._replans++;
      }
    }
    return { type: 'endPhase' };
  };

  /**
   * Smart front-to-back unit ordering so lead ships clear hexes before trailing ships step in.
   */
  JutlandAI.prototype._pickNextUnitToMove = function (engine, remaining, st) {
    var remSet = {};
    for (var i = 0; i < remaining.length; i++) remSet[remaining[i].id] = remaining[i];

    // Check which units are NOT blocked right in front by another unmoved friendly unit
    function isBlockedAhead(u) {
      if (!u.facing || u.inReinforceZone) return false;
      var nb = D.getNeighbor(u.col, u.row, u.facing);
      if (!nb) return false;
      var at = engine.getUnitsAt(nb.col, nb.row) || [];
      for (var k = 0; k < at.length; k++) {
        if (at[k].side === u.side && remSet[at[k].id]) return true;
      }
      return false;
    }

    var sorted = remaining.slice().sort(function (a, b) {
      // 1. Units in reinforce zone move out first (especially ones that can leave immediately)
      var az = a.inReinforceZone ? 0 : 1;
      var bz = b.inReinforceZone ? 0 : 1;
      if (az !== bz) return az - bz;

      // 2. Unblocked units go BEFORE units whose forward hex holds an unmoved friendly ship
      var ab = isBlockedAhead(a) ? 1 : 0;
      var bb = isBlockedAhead(b) ? 1 : 0;
      if (ab !== bb) return ab - bb;

      // 3. In MAIN_MOVE, move destroyers before capitals (so DDs screen/torpedo & clear lanes);
      //    in REACT_MOVE, move capitals first so they claim optimal reaction-fire hexes!
      var isMain = st.phase === 'MAIN_MOVE';
      var at = TYPE_ORDER[a.type] != null ? TYPE_ORDER[a.type] : 3;
      var bt = TYPE_ORDER[b.type] != null ? TYPE_ORDER[b.type] : 3;
      if (at !== bt) return isMain ? (at - bt) : (bt - at);

      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });

    return sorted[0];
  };

  /**
   * Before moving a unit out of its 3-hex reinforce zone, pick the zone hex + inward facing
   * that points best toward the fight and avoids already-occupied exit hexes.
   */
  JutlandAI.prototype._chooseReinforceReposition = function (engine, unit, st) {
    if (unit.movedThisPhase) return null;
    var zone = engine.getReinforceZone(unit.side);
    if (!zone || !zone.hexes || !zone.hexes.length) return null;

    var all = engine.getUnits();
    var enemies = all.filter(function (u) {
      return u.status === 'board' && u.side !== unit.side && !u.inReinforceZone;
    });
    var enemyCaps = enemies.filter(function (u) { return u.type === 'capital'; });
    var targetPool = enemyCaps.length ? enemyCaps : enemies;
    var anchor = { col: 7, row: 5 };
    if (targetPool.length) {
      var sc = 0, sr = 0;
      for (var i = 0; i < targetPool.length; i++) { sc += targetPool[i].col; sr += targetPool[i].row; }
      anchor = { col: Math.round(sc / targetPool.length), row: Math.round(sr / targetPool.length) };
    }

    var zoneKeys = new Set(zone.hexKeys || []);
    var best = null;
    for (var h = 0; h < zone.hexes.length; h++) {
      var hx = zone.hexes[h];
      for (var f = 1; f <= 6; f++) {
        var nb = D.getNeighbor(hx.col, hx.row, f);
        if (!nb || !D.isValidHex(nb.col, nb.row) || zoneKeys.has(D.hexKey(nb.col, nb.row))) continue;
        // Prefer empty exit hexes leading toward the main battle
        var occ = (engine.getUnitsAt(nb.col, nb.row) || []).filter(function (x) { return x.side === unit.side; }).length;
        var dist = D.hexDist(nb, anchor);
        var align = facingAlignment(hx, f, anchor);
        var score = -dist * 10 + align * 8 - occ * 45;
        if (!best || score > best.score) {
          best = { score: score, col: hx.col, row: hx.row, facing: f };
        }
      }
    }
    if (!best) return null;
    if (best.col === unit.col && best.row === unit.row && best.facing === unit.facing) return null;
    return { type: 'repositionReinforcement', unitId: unit.id, col: best.col, row: best.row, facing: best.facing };
  };

  JutlandAI.prototype._isLegal = function (engine, action) {
    if (!engine || !action || !action.type) return false;
    var st = engine.state;
    if (!st || st.phase === 'GAME_OVER') return false;
    try {
      switch (action.type) {
        case 'chooseZoneEdge': {
          if (st.phase !== 'PREP_CHOOSE_ZONE') return false;
          var p = st.pendingZoneChoice;
          if (!p || !p.candidates) return false;
          for (var i = 0; i < p.candidates.length; i++) {
            if (p.candidates[i].edge === action.edge) return !!p.candidates[i].selectable;
          }
          return false;
        }
        case 'repositionReinforcement': {
          if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return false;
          var ru = engine.getUnit(action.unitId);
          if (!ru || ru.status !== 'board' || !ru.inReinforceZone || ru.side !== st.activeSide) return false;
          var rz = engine.getReinforceZone(ru.side);
          return !!(rz && rz.hexKeys && rz.hexKeys.indexOf(D.hexKey(action.col, action.row)) !== -1);
        }
        case 'stepForward': {
          if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return false;
          var rs = engine.canStepForward(action.unitId);
          return !!(rs && rs.ok === true);
        }
        case 'freeTurn': {
          if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return false;
          if (action.delta !== -1 && action.delta !== 1) return false;
          var of = engine.getLegalMoveOptions(action.unitId);
          return !!(of && of.canFreeTurn === true);
        }
        case 'turnInPlace': {
          if (st.phase !== 'MAIN_MOVE' && st.phase !== 'REACT_MOVE') return false;
          var ot = engine.getLegalMoveOptions(action.unitId);
          return !!(ot && ot.canTurnInPlaceFacings && ot.canTurnInPlaceFacings.indexOf(action.facing) !== -1);
        }
        case 'fireTorpedo': {
          if (st.phase !== 'MAIN_MOVE') return false;
          var rt = engine.canFireTorpedo(action.unitId);
          return !!(rt && rt.ok === true);
        }
        case 'executeFire': {
          if (st.phase !== 'REACT_FIRE' && st.phase !== 'MAIN_FIRE') return false;
          var ids = action.attackerIds;
          if (!Array.isArray(ids) || !ids.length) return false;
          for (var k = 0; k < ids.length; k++) {
            var au = engine.getUnit(ids[k]);
            if (!au || au.status !== 'board' || au.firedThisPhase) return false;
          }
          if (action.useGermanBoost) {
            var rb = engine.canUseGermanBoost(ids, st.phase);
            if (!rb || !rb.ok) return false;
          }
          var pf = engine.previewFire(ids, action.targetId, st.phase, { useGermanBoost: !!action.useGermanBoost });
          return !!(pf && pf.ok);
        }
        case 'endPhase':
          return !(st.phase === 'PREP_CHOOSE_ZONE' && st.pendingZoneChoice);
        default:
          return false;
      }
    } catch (e) {
      return false;
    }
  };

  /* ------------------------------------------------------------------ */
  /* Tactical LOS & Combat Value Helpers                                 */
  /* ------------------------------------------------------------------ */

  JutlandAI.prototype._isLosBlocked = function (a, b, mistSet, mistHexes) {
    if (!mistHexes || !mistHexes.length) return false;
    var pa = D.hexToPixel(a.col, a.row, 1);
    var pb = D.hexToPixel(b.col, b.row, 1);
    for (var i = 0; i < mistHexes.length; i++) {
      var h = mistHexes[i];
      if (D.segmentIntersectsHex(pa, pb, h.col, h.row, 1)) return true;
    }
    return false;
  };

  /**
   * Fast expected firepower & CRT hit/red probability from virtual position `a` to `b`.
   */
  JutlandAI.prototype._estimateShot = function (a, aStats, b, bStats, isNight, mistSet, mistHexes) {
    if (!aStats || aStats.effAtk <= 0 || a.type === 'destroyer') {
      return { ok: false, fp: 0, hitChance: 0, redChance: 0 };
    }
    var d = D.hexDist(a, b);
    var maxR = Math.min(a.type === 'capital' ? 4 : 3, isNight ? 2 : 99);
    if (d > maxR) return { ok: false, fp: 0, hitChance: 0, redChance: 0 };
    var aMist = mistSet.has(a.col + ',' + a.row);
    var bMist = mistSet.has(b.col + ',' + b.row);
    if ((aMist || bMist) && d > 1) return { ok: false, fp: 0, hitChance: 0, redChance: 0 };
    if (d >= 2 && this._isLosBlocked(a, b, mistSet, mistHexes)) {
      return { ok: false, fp: 0, hitChance: 0, redChance: 0 };
    }

    var arc = d === 0 ? 'broadside' : safeArc(a, b);
    var fp = aStats.effAtk * (d <= 2 ? 2 : 1);
    if (d > 0 && (arc === 'bow' || arc === 'stern')) fp = Math.floor(fp / 2);
    if (a.type === 'cruiser' && b.type === 'capital') fp = Math.floor(fp / 2);
    if (fp < 1) return { ok: false, fp: 0, hitChance: 0, redChance: 0 };

    var mistMod = (aMist || bMist) ? (isNight ? -2 : -1) : 0;
    var targetDef = bStats ? bStats.effDef : 2;
    var hits = 0, reds = 0;
    for (var die = 1; die <= 6; die++) {
      var res = D.lookupCRT(fp, die + mistMod);
      if (res.hitValue >= targetDef) hits++;
      if (res.red) reds++;
    }
    return { ok: true, dist: d, arc: arc, fp: fp, hitChance: hits / 6, redChance: reds / 6 };
  };

  /* ------------------------------------------------------------------ */
  /* Zone selection (Turn 2 German Reinforce / Turn 7 German Retreat)    */
  /* ------------------------------------------------------------------ */

  JutlandAI.prototype._chooseZone = function (engine, st) {
    var pending = st.pendingZoneChoice;
    if (!pending) return { type: 'endPhase' };
    var all = pending.candidates || [];
    var sel = all.filter(function (c) { return c && c.selectable; });
    var list = sel.length ? sel : all;
    if (!list.length) return { type: 'endPhase' };
    if (list.length === 1) return { type: 'chooseZoneEdge', edge: list[0].edge };

    var units = engine.getUnits().filter(function (u) { return u.status === 'board' && u.col != null; });
    var side = pending.side || 'DE';
    var own = units.filter(function (u) { return u.side === side; });
    var foes = units.filter(function (u) { return u.side !== side && !u.inReinforceZone; });
    var ownCaps = own.filter(function (u) { return u.type === 'capital'; });
    var foeCaps = foes.filter(function (u) { return u.type === 'capital'; });

    var bestEdge = list[0].edge;
    var bestScore = -Infinity;

    for (var n = 0; n < list.length; n++) {
      var c = list[n];
      var center = c.center || (c.hexes && c.hexes[0]);
      if (!center) continue;
      var score = 0;

      if (pending.type === 'germanReinforce') {
        // Close to own Lutzow + close to British battlecruisers (so reinforcements join fast),
        // while slightly preferring edges where GB opposite-edge reinforcements arrive further away!
        var anchors = ownCaps.length ? ownCaps : own;
        for (var a = 0; a < anchors.length; a++) {
          score -= D.hexDist(center, anchors[a]) * 10;
        }
        for (var f = 0; f < foeCaps.length; f++) {
          var df = D.hexDist(center, foeCaps[f]);
          // Ideal: 4-7 hexes away so DE BBs arrive safely and enter broadside range next turn
          score -= Math.abs(df - 5) * 4;
        }
      } else if (pending.type === 'germanRetreat') {
        // Strongly favor edge closest to damaged German capitals, and away from British capitals
        var dmgCaps = ownCaps.filter(function (u) { return u.str <= 2; });
        var prio = dmgCaps.length ? dmgCaps : (ownCaps.length ? ownCaps : own);
        for (var p = 0; p < prio.length; p++) {
          var weight = prio[p].str === 1 ? 18 : (prio[p].str === 2 ? 13 : 8);
          score -= D.hexDist(center, prio[p]) * weight;
        }
        for (var fc = 0; fc < foeCaps.length; fc++) {
          score += Math.min(8, D.hexDist(center, foeCaps[fc])) * 2.5;
        }
      }

      if (score > bestScore) { bestScore = score; bestEdge = c.edge; }
    }
    return { type: 'chooseZoneEdge', edge: bestEdge };
  };

  /* ------------------------------------------------------------------ */
  /* Reaction Fire — Exact Maximum-Weight 1-to-1 Matching                */
  /* ------------------------------------------------------------------ */

  JutlandAI.prototype._reactTargetPriority = function (engine, target, ownSide, st, mistSet, mistHexes) {
    // Same marker does NOT stack (Rule 7.4.1):
    // suppressing an already-suppressed capital/cruiser or disrupting an already-disrupted DD does NOTHING!
    if (target.type === 'destroyer' && target.disrupted) return 0.01;
    if (target.type !== 'destroyer' && target.suppressed) return 0.01;

    var tStats = engine.getUnitStats(target);
    var v = 0;
    if (target.type === 'capital') {
      // Base value scales strongly with effective attack about to fire in enemy MAIN_FIRE!
      v = 12 + (tStats ? tStats.effAtk * 2.6 : 8);
      if (target.str === 1) v += 2;
      // Extra priority if this enemy capital has an active close-range broadside on our capitals!
      var ownCaps = engine.getUnits().filter(function (u) {
        return u.side === ownSide && u.status === 'board' && !u.inReinforceZone && u.type === 'capital';
      });
      for (var i = 0; i < ownCaps.length; i++) {
        var oc = ownCaps[i];
        var d = D.hexDist(target, oc);
        if (d <= 2) {
          var arc = d === 0 ? 'broadside' : safeArc(target, oc);
          v += (arc === 'broadside') ? 10 : 4;
          if (oc.str <= 2) v += 5;
        } else if (d <= 4) {
          v += 2;
        }
      }
    } else if (target.type === 'destroyer') {
      // Disrupting an enemy destroyer ruins its defense AND blocks next-turn torpedoes!
      v = 8;
      var ownUnits = engine.getUnits().filter(function (u) {
        return u.side === ownSide && u.status === 'board' && !u.inReinforceZone && u.type === 'capital';
      });
      for (var j = 0; j < ownUnits.length; j++) {
        var d2 = D.hexDist(target, ownUnits[j]);
        if (d2 <= 2) v += 8;
        else if (d2 === 3) v += 3;
      }
    } else {
      // Cruiser
      v = 5 + (tStats ? tStats.effAtk * 1.5 : 1);
    }
    return v;
  };

  JutlandAI.prototype._planReactFire = function (engine, st) {
    var side = st.activeSide || (engine.getReactorSide && engine.getReactorSide());
    var units = engine.getUnits();
    var byId = {};
    for (var i = 0; i < units.length; i++) byId[units[i].id] = units[i];

    var shooters = units.filter(function (u) {
      return u.side === side && u.status === 'board' && !u.firedThisPhase && u.type === 'capital' && !u.inReinforceZone;
    });
    if (!shooters.length) return { type: 'endPhase' };

    var mistSet = engine.getMistHexSet ? engine.getMistHexSet() : new Set();
    var mistHexes = Array.from(mistSet).map(function (k) { return D.parseHexKey(k); });

    // Build edges shooter -> valid targets with score = redChance * priority
    var shooterEdges = [];
    for (var s = 0; s < shooters.length; s++) {
      var u = shooters[s];
      var targets = [];
      try { targets = engine.getValidTargets(u.id, 'REACT_FIRE') || []; } catch (e) { targets = []; }
      var edges = [];
      for (var ti = 0; ti < targets.length; ti++) {
        var tid = (typeof targets[ti] === 'string') ? targets[ti] : (targets[ti] && (targets[ti].targetId || targets[ti].id));
        if (!tid || !byId[tid]) continue;
        var p = null;
        try { p = engine.previewFire([u.id], tid, 'REACT_FIRE', {}); } catch (e) { p = null; }
        if (!p || !p.ok || !(p.redChance > 0)) continue;
        var prio = this._reactTargetPriority(engine, byId[tid], side, st, mistSet, mistHexes);
        // Only spend fire if it can meaningfully affect a target (skip useless 0.01 re-suppression unless commander? Actually skip re-suppression cleanly!)
        var score = p.redChance * prio;
        if (this.difficulty === 'casual') score *= (0.8 + Math.random() * 0.4);
        if (prio > 0.1) {
          edges.push({ uid: u.id, tid: tid, score: score, redChance: p.redChance });
        }
      }
      edges.sort(function (a, b) { return b.score - a.score; });
      if (edges.length) shooterEdges.push({ uid: u.id, edges: edges });
    }
    if (!shooterEdges.length) return { type: 'endPhase' };

    // Exact maximum-weight 1-to-1 matching (at most 6 capitals -> <= 100 recursive calls)
    var bestTotal = -1;
    var bestPick = null;
    var usedTargets = {};

    function search(idx, curTotal, firstChoice) {
      if (idx >= shooterEdges.length) {
        if (curTotal > bestTotal) {
          bestTotal = curTotal;
          bestPick = firstChoice;
        }
        return;
      }
      // Option: skip this shooter
      search(idx + 1, curTotal, firstChoice);
      var edges = shooterEdges[idx].edges;
      for (var e = 0; e < edges.length; e++) {
        var ed = edges[e];
        if (usedTargets[ed.tid]) continue;
        usedTargets[ed.tid] = true;
        search(idx + 1, curTotal + ed.score, firstChoice || ed);
        usedTargets[ed.tid] = false;
      }
    }

    search(0, 0, null);
    if (!bestPick) return { type: 'endPhase' };
    return {
      type: 'executeFire',
      attackerIds: [bestPick.uid],
      targetId: bestPick.tid,
      useGermanBoost: false
    };
  };

  /* ------------------------------------------------------------------ */
  /* Main Fire — Global Multi-Target Concentrated Fire Optimizer         */
  /* ------------------------------------------------------------------ */

  JutlandAI.prototype._vpTargetValue = function (t, attackerSide, st) {
    var losses = st.losses || { DE: { capital: 0, nonCapital: 0 }, GB: { capital: 0, nonCapital: 0 } };
    var v = 0;
    if (t.type === 'capital') {
      if (attackerSide === 'DE') {
        // DE earns +2 VP on every EVEN GB capital strength loss!
        var nextGbCapLost = (losses.GB ? losses.GB.capital : 0) + 1;
        v = (nextGbCapLost % 2 === 0) ? 24 : 18;
      } else {
        // GB earns +1 VP per DE capital strength loss + crippling DE's 4 scarce capitals!
        v = 22;
      }
      // Finishing a str===1 capital eliminates its guns permanently!
      if (t.str === 1) v += 14;
      else if (t.str === 2) v += 4;
      // Threat bonus for high-attack healthy capitals
      v += (t.str || 1) * 1.2;
    } else if (t.type === 'destroyer') {
      // Non-capital tiebreaker + neutralizing torpedo threats!
      v = 8.5 + (t.str === 1 ? 4.5 : 0) + (t.disrupted ? 2 : 0);
    } else {
      // Cruiser
      v = 7.0 + (t.str === 1 ? 3.5 : 0);
    }
    return v;
  };

  JutlandAI.prototype._planMainFire = function (engine, st) {
    var side = st.activeSide || (engine.getActorSide && engine.getActorSide());
    var units = engine.getUnits();
    var byId = {};
    for (var i = 0; i < units.length; i++) byId[units[i].id] = units[i];

    var attackers = units.filter(function (u) {
      return u.side === side && u.status === 'board' && !u.firedThisPhase && u.type !== 'destroyer' && !u.inReinforceZone;
    });
    if (!attackers.length) return { type: 'endPhase' };

    // Build shooter -> legal targets & individual FP contribution
    var shooterTargets = {}; // aid -> [{ tid, fp }]
    var targetShooters = {}; // tid -> [aid]
    for (var a = 0; a < attackers.length; a++) {
      var au = attackers[a];
      var tlist = [];
      try { tlist = engine.getValidTargets(au.id, 'MAIN_FIRE') || []; } catch (e) { tlist = []; }
      shooterTargets[au.id] = [];
      for (var ti = 0; ti < tlist.length; ti++) {
        var tid = (typeof tlist[ti] === 'string') ? tlist[ti] : (tlist[ti] && (tlist[ti].targetId || tlist[ti].id));
        if (!tid || !byId[tid]) continue;
        var cf = null;
        try { cf = engine.canFireAt(au.id, tid, 'MAIN_FIRE'); } catch (e) { cf = null; }
        if (!cf || !cf.ok || !(cf.fp > 0)) continue;
        shooterTargets[au.id].push({ tid: tid, fp: cf.fp });
        if (!targetShooters[tid]) targetShooters[tid] = [];
        targetShooters[tid].push(au.id);
      }
    }

    var activeAttackers = attackers.filter(function (u) { return shooterTargets[u.id].length > 0; });
    if (!activeAttackers.length) return { type: 'endPhase' };

    var allowBoost = side === 'DE' && st.optionalRules && st.optionalRules.germanBoost && !st.germanBoostUsedThisTurn &&
      !(this.difficulty === 'casual' && Math.random() < 0.5);

    // Precompute target VP values
    var targetVal = {};
    var allTargetIds = Object.keys(targetShooters);
    for (var tk = 0; tk < allTargetIds.length; tk++) {
      targetVal[allTargetIds[tk]] = this._vpTargetValue(byId[allTargetIds[tk]], side, st);
    }

    // Evaluate all valid attacker-groupings (size 1..4) per target via exact engine.previewFire
    var groupCandidates = [];
    for (var k = 0; k < allTargetIds.length; k++) {
      var tid2 = allTargetIds[k];
      var tgt = byId[tid2];
      var tv = targetVal[tid2];
      var pool = targetShooters[tid2].slice();
      // Sort pool by individual FP desc so top 6 shooters cover all optimal combos
      pool.sort(function (x, y) {
        var fx = 0, fy = 0;
        for (var q = 0; q < shooterTargets[x].length; q++) if (shooterTargets[x][q].tid === tid2) fx = shooterTargets[x][q].fp;
        for (var w = 0; w < shooterTargets[y].length; w++) if (shooterTargets[y][w].tid === tid2) fy = shooterTargets[y][w].fp;
        return fy - fx;
      });
      if (pool.length > 6) pool = pool.slice(0, 6);

      // Generate subsets of size 1..Math.min(4, pool.length)
      var subsets = [];
      (function genSub(start, cur) {
        if (cur.length > 0) subsets.push(cur.slice());
        if (cur.length >= 4) return;
        for (var idx = start; idx < pool.length; idx++) {
          cur.push(pool[idx]);
          genSub(idx + 1, cur);
          cur.pop();
        }
      })(0, []);

      for (var si = 0; si < subsets.length; si++) {
        var combo = subsets[si];
        var pv = null;
        try { pv = engine.previewFire(combo, tid2, 'MAIN_FIRE', {}); } catch (e) { pv = null; }
        if (!pv || !pv.ok) continue;
        var hc = pv.hitChance || 0;
        var expVal = hc * tv;
        if (expVal > 0) {
          groupCandidates.push({
            attackerIds: combo,
            targetId: tid2,
            useGermanBoost: false,
            expVal: expVal,
            hitChance: hc,
            fp: pv.totalFp
          });
        }
        if (allowBoost && hc < 1) {
          var cb = null;
          try { cb = engine.canUseGermanBoost(combo, 'MAIN_FIRE'); } catch (e) { cb = null; }
          if (cb && cb.ok) {
            var pvb = null;
            try { pvb = engine.previewFire(combo, tid2, 'MAIN_FIRE', { useGermanBoost: true }); } catch (e) { pvb = null; }
            if (pvb && pvb.ok && (pvb.hitChance || 0) > hc + 1e-9) {
              var boostGain = ((pvb.hitChance || 0) - hc) * tv;
              // Reserve germanBoost for meaningful capital-ship impact (gain >= 2.5 VP-units)
              var boostBonus = (tgt.type === 'capital') ? boostGain * 0.12 : -3;
              groupCandidates.push({
                attackerIds: combo,
                targetId: tid2,
                useGermanBoost: true,
                expVal: (pvb.hitChance || 0) * tv + boostBonus,
                hitChance: pvb.hitChance || 0,
                fp: pvb.totalFp
              });
            }
          }
        }
      }
    }

    if (!groupCandidates.length) return { type: 'endPhase' };

    // Remove strictly dominated groups (same targetId + same boost + same attacker count or superset with no better hitChance)
    groupCandidates.sort(function (a, b) {
      return (b.expVal / b.attackerIds.length) - (a.expVal / a.attackerIds.length);
    });
    if (groupCandidates.length > 48) groupCandidates = groupCandidates.slice(0, 48);

    // Solve global disjoint-attacker AND disjoint-target assignment (each target may be fired on at most once per fire phase!)
    var atkIndex = {};
    for (var ai = 0; ai < activeAttackers.length; ai++) atkIndex[activeAttackers[ai].id] = ai;
    var tgtIndex = {};
    for (var tji = 0; tji < allTargetIds.length; tji++) tgtIndex[allTargetIds[tji]] = tji;
    var candMasks = groupCandidates.map(function (c) {
      var mask = 0;
      for (var m = 0; m < c.attackerIds.length; m++) {
        var idx = atkIndex[c.attackerIds[m]];
        if (idx != null) mask |= (1 << idx);
      }
      return mask;
    });
    var candTargetMasks = groupCandidates.map(function (c) {
      var ti = tgtIndex[c.targetId];
      return ti != null ? (1 << ti) : 0;
    });

    var bestTotalVal = -1;
    var bestPlan = null;
    var visitedNodes = 0;
    var MAX_SEARCH = 600;

    function solve(startIdx, usedMask, usedTgtMask, usedBoost, curVal, firstGroup) {
      visitedNodes++;
      if (curVal > bestTotalVal + 1e-9) {
        bestTotalVal = curVal;
        bestPlan = firstGroup;
      }
      if (visitedNodes >= MAX_SEARCH || startIdx >= groupCandidates.length) return;
      for (var i = startIdx; i < groupCandidates.length; i++) {
        if (visitedNodes >= MAX_SEARCH) return;
        var g = groupCandidates[i];
        if (g.useGermanBoost && usedBoost) continue;
        var m = candMasks[i];
        if (usedMask & m) continue;
        var tm = candTargetMasks[i];
        if (usedTgtMask & tm) continue;
        solve(i + 1, usedMask | m, usedTgtMask | tm, usedBoost || g.useGermanBoost, curVal + g.expVal, firstGroup || g);
      }
    }

    solve(0, 0, 0, false, 0, null);

    if (!bestPlan) return { type: 'endPhase' };
    if (this.difficulty === 'casual' && groupCandidates.length > 1 && Math.random() < 0.25) {
      bestPlan = groupCandidates[Math.min(groupCandidates.length - 1, 1)];
    }
    return {
      type: 'executeFire',
      attackerIds: bestPlan.attackerIds.slice(),
      targetId: bestPlan.targetId,
      useGermanBoost: !!bestPlan.useGermanBoost
    };
  };

  /* ------------------------------------------------------------------ */
  /* Tactical Movement Planner (Exact Rule Simulator + Best-First BFS)   */
  /* ------------------------------------------------------------------ */

  JutlandAI.prototype._planMovement = function (engine, unit, st) {
    var self = this;
    var phase = st.phase;
    var isMain = phase === 'MAIN_MOVE';
    var side = unit.side;
    var type = unit.type;
    var isDE = side === 'DE';
    var isNight = !!st.isNight;
    var isCommander = this.difficulty === 'commander';
    var noiseAmp = isCommander ? 1.5 : 32;
    var noise = function () { return (Math.random() * 2 - 1) * noiseAmp; };

    var mistSet = engine.getMistHexSet ? (engine.getMistHexSet() || new Set()) : new Set();
    var mistHexes = [];
    mistSet.forEach(function (k) { mistHexes.push(D.parseHexKey(k)); });

    var ownZone = engine.getReinforceZone ? engine.getReinforceZone(side) : null;
    var enemyZone = engine.getReinforceZone ? engine.getReinforceZone(side === 'DE' ? 'GB' : 'DE') : null;
    var ownZoneSet = new Set((ownZone && ownZone.hexKeys) ? ownZone.hexKeys : []);
    var enemyZoneSet = new Set((enemyZone && enemyZone.hexKeys) ? enemyZone.hexKeys : []);

    var rr = st.germanRetreatZone;
    var retreatHexKeys = (rr && rr.hexKeys) ? rr.hexKeys : [];
    var retreatSet = new Set(retreatHexKeys);
    var retreatHexes = [];
    if (rr && rr.hexes && rr.hexes.length) retreatHexes = rr.hexes;
    else for (var ri = 0; ri < retreatHexKeys.length; ri++) retreatHexes.push(D.parseHexKey(retreatHexKeys[ri]));

    var opts = engine.getLegalMoveOptions ? (engine.getLegalMoveOptions(unit.id) || {}) : {};
    var myStats = engine.getUnitStats ? (engine.getUnitStats(unit.id) || {}) : {};
    var str = unit.str != null ? unit.str : (myStats.str != null ? myStats.str : 1);
    var inPlaceCost2 = Math.round((opts.inPlaceCost != null ? opts.inPlaceCost : (type === 'destroyer' ? 0 : 1)) * 2);

    var diff = 0;
    try {
      var sc = engine.computeScore ? engine.computeScore() : st.score;
      if (sc && typeof sc.diff === 'number') diff = sc.diff;
    } catch (e) { /* ignore */ }

    var turn = st.turn || 1;
    var retreatActive = isDE && retreatHexKeys.length > 0 && turn >= 7 && (
      (type === 'capital' && (str <= 2 || diff >= 3 || (turn >= 8 && diff >= 2))) ||
      (type !== 'capital' && str === 1 && diff >= 3)
    );
    var retreatBonus = type === 'capital'
      ? (str === 1 ? 420 : (diff >= 3 ? 340 : 240))
      : 120;

    // Gather board snapshot with live stats
    var all = engine.getUnits();
    var friendlyOcc = {}, enemyOcc = {};
    var enemies = [], friendlyCaps = [], friendlyUnits = [];
    for (var i = 0; i < all.length; i++) {
      var u = all[i];
      if (!u || u.status !== 'board' || u.col == null || u.row == null) continue;
      var hk = u.col + ',' + u.row;
      if (u.side === side) {
        friendlyOcc[hk] = (friendlyOcc[hk] || 0) + 1;
        if (u.id !== unit.id) {
          friendlyUnits.push(u);
          if (u.type === 'capital' && !u.inReinforceZone) friendlyCaps.push(u);
        }
      } else if (!u.inReinforceZone) {
        enemyOcc[hk] = (enemyOcc[hk] || 0) + 1;
        var eStats = engine.getUnitStats ? engine.getUnitStats(u.id) : null;
        enemies.push({
          id: u.id, col: u.col, row: u.row, facing: u.facing,
          type: u.type, str: u.str, maxStr: u.maxStr,
          suppressed: !!u.suppressed, disrupted: !!u.disrupted,
          stats: eStats
        });
      }
    }

    var enemyCaps = enemies.filter(function (e) { return e.type === 'capital'; });
    var enemyCruisers = enemies.filter(function (e) { return e.type === 'cruiser'; });
    var enemyDDs = enemies.filter(function (e) { return e.type === 'destroyer'; });

    var startKey = unit.col + ',' + unit.row;
    var reinforceExempt = !!(unit.inReinforceZone && unit.enteredReinforceTurn != null && turn <= unit.enteredReinforceTurn + 1);

    var ctx = {
      unit: unit, side: side, type: type, str: str, myStats: myStats,
      isMain: isMain, isNight: isNight, turn: turn, diff: diff,
      ownZoneSet: ownZoneSet, enemyZoneSet: enemyZoneSet,
      mistSet: mistSet, mistHexes: mistHexes,
      retreatActive: retreatActive, retreatBonus: retreatBonus, retreatHexes: retreatHexes,
      friendlyOcc: friendlyOcc, enemyOcc: enemyOcc,
      enemies: enemies, enemyCaps: enemyCaps, enemyCruisers: enemyCruisers, enemyDDs: enemyDDs,
      friendlyCaps: friendlyCaps, friendlyUnits: friendlyUnits,
      startKey: startKey, startedInRZ: !!unit.inReinforceZone,
      reinforceExempt: reinforceExempt
    };

    var startSim = {
      col: unit.col, row: unit.row, facing: unit.facing,
      mp2: Math.round((unit.mp || 0) * 2),
      pendingFree: !!unit.pendingFreeTurn,
      usedInPlace: !!unit.usedInPlaceTurn,
      usedTorp: !!unit.usedTorpedo,
      inRZ: !!unit.inReinforceZone,
      moved: !!unit.movedThisPhase,
      retreated: false,
      torpBonus: 0,
      actions: []
    };

    var bestScore = this._evalMoveState(startSim, ctx) + noise();
    var bestActions = [];

    function consider(sim) {
      var sc = self._evalMoveState(sim, ctx) + noise() - sim.actions.length * 0.18;
      if (sc > bestScore) {
        bestScore = sc;
        bestActions = sim.actions;
      }
    }

    function keyOf(sim) {
      return sim.col + ',' + sim.row + ',' + sim.facing + ',' + sim.mp2 + ',' +
        (sim.pendingFree ? 1 : 0) + (sim.usedInPlace ? 1 : 0) + (sim.usedTorp ? 1 : 0) +
        (sim.inRZ ? 1 : 0) + ',' + Math.round(sim.torpBonus);
    }

    // Breadth-first expansion guarantees all short/direct sequences are explored first!
    var MAX_NODES = (type === 'destroyer') ? 650 : 520;
    var visited = new Set();
    var queue = [startSim];
    visited.add(keyOf(startSim));
    var head = 0;

    while (head < queue.length && head < MAX_NODES) {
      var sim = queue[head++];
      if (sim.retreated || sim.actions.length >= 8) continue;

      // 1) Step forward (EXACT engine cost rules!)
      if (sim.mp2 > 0) {
        var nb = D.getNeighbor(sim.col, sim.row, sim.facing);
        if (nb && D.isValidHex(nb.col, nb.row) && !D.isBlockedHex(nb.col, nb.row)) {
          var dk = nb.col + ',' + nb.row;
          var forbidden = enemyZoneSet.has(dk) || (!isDE && retreatSet.has(dk));
          if (!forbidden) {
            var leavingEnemy = (enemyOcc[sim.col + ',' + sim.row] || 0) > 0;
            var entersEnemy = (enemyOcc[dk] || 0) > 0;
            // Leaving enemy hex costs FLAT 2 MP (4 half-MP) ignoring mist!
            var cost2 = leavingEnemy ? 4 : (mistSet.has(dk) ? 3 : 2);
            if (sim.mp2 >= cost2) {
              var isRetreatHex = isDE && retreatSet.has(dk);
              var nextMp2 = (isRetreatHex || entersEnemy) ? 0 : (sim.mp2 - cost2);
              var child = {
                col: nb.col, row: nb.row, facing: sim.facing, mp2: nextMp2,
                pendingFree: !isRetreatHex, usedInPlace: sim.usedInPlace, usedTorp: sim.usedTorp,
                inRZ: isRetreatHex ? false : (sim.inRZ && ownZoneSet.has(dk)),
                moved: true, retreated: isRetreatHex, torpBonus: sim.torpBonus,
                actions: sim.actions.concat([{ type: 'stepForward', unitId: unit.id }])
              };
              consider(child);
              if (!isRetreatHex) {
                var ck = keyOf(child);
                if (!visited.has(ck)) { visited.add(ck); queue.push(child); }
              }
            }
          }
        }
      }

      // 2) Free ±60° turn after a forward step
      if (sim.pendingFree) {
        for (var di = 0; di < 2; di++) {
          var delta = di === 0 ? -1 : 1;
          var nf = wrapFacing(sim.facing + delta);
          var cf = {
            col: sim.col, row: sim.row, facing: nf, mp2: sim.mp2, pendingFree: false,
            usedInPlace: sim.usedInPlace, usedTorp: sim.usedTorp, inRZ: sim.inRZ,
            moved: sim.moved, retreated: false, torpBonus: sim.torpBonus,
            actions: sim.actions.concat([{ type: 'freeTurn', unitId: unit.id, delta: delta }])
          };
          consider(cf);
          var cfk = keyOf(cf);
          if (!visited.has(cfk)) { visited.add(cfk); queue.push(cf); }
        }
      }

      // 3) Torpedo (MAIN_MOVE only, non-disrupted destroyer, not in reinforce zone)
      if (isMain && type === 'destroyer' && !unit.disrupted && !sim.inRZ && !sim.usedTorp && sim.mp2 >= 2) {
        var fwd = D.getNeighbor(sim.col, sim.row, sim.facing);
        if (fwd && D.isValidHex(fwd.col, fwd.row) && !enemyZoneSet.has(fwd.col + ',' + fwd.row)) {
          var fKey = fwd.col + ',' + fwd.row;
          var foesHere = enemies.filter(function (e) { return e.col === fwd.col && e.row === fwd.row; });
          if (foesHere.length > 0) {
            var alliesHere = (friendlyOcc[fKey] || 0) - (fKey === startKey ? 1 : 0);
            var bonus = 0;
            for (var fi = 0; fi < foesHere.length; fi++) {
              var fo = foesHere[fi];
              if (fo.type === 'capital') bonus += fo.disrupted ? 340 : 270;
              else if (fo.type === 'cruiser') bonus += fo.disrupted ? 150 : 120;
              else bonus += fo.disrupted ? 105 : 85;
            }
            if (alliesHere > 0) bonus -= 520; // strictly avoid friendly-fire hexes
            var ctp = {
              col: sim.col, row: sim.row, facing: sim.facing, mp2: sim.mp2 - 2, pendingFree: false,
              usedInPlace: sim.usedInPlace, usedTorp: true, inRZ: sim.inRZ,
              moved: sim.moved, retreated: false, torpBonus: sim.torpBonus + bonus,
              actions: sim.actions.concat([{ type: 'fireTorpedo', unitId: unit.id }])
            };
            consider(ctp);
            var ctpk = keyOf(ctp);
            if (!visited.has(ctpk)) { visited.add(ctpk); queue.push(ctp); }
          }
        }
      }

      // 4) In-place turn (once per move phase)
      if (!sim.usedInPlace && sim.mp2 >= inPlaceCost2) {
        for (var f = 1; f <= 6; f++) {
          if (f === sim.facing) continue;
          var ct = {
            col: sim.col, row: sim.row, facing: f, mp2: sim.mp2 - inPlaceCost2, pendingFree: false,
            usedInPlace: true, usedTorp: sim.usedTorp, inRZ: sim.inRZ,
            moved: sim.moved, retreated: false, torpBonus: sim.torpBonus,
            actions: sim.actions.concat([{ type: 'turnInPlace', unitId: unit.id, facing: f }])
          };
          consider(ct);
          var ctk = keyOf(ct);
          if (!visited.has(ctk)) { visited.add(ctk); queue.push(ct); }
        }
      }
    }

    return bestActions;
  };

  JutlandAI.prototype._evalMoveState = function (sim, ctx) {
    var s = 0;

    if (sim.retreated) {
      return ctx.retreatActive ? ctx.retreatBonus : -160;
    }

    var curKey = sim.col + ',' + sim.row;

    // 1. Hard rule safety: momentum damage (>1 MP left in MAIN_MOVE) & friendly stacking
    if (ctx.isMain && sim.mp2 > 2 && !(sim.inRZ && ctx.reinforceExempt)) {
      s -= (ctx.type === 'capital' ? 900 : 650);
    }
    var otherFriends = (ctx.friendlyOcc[curKey] || 0) - (curKey === ctx.startKey ? 1 : 0);
    if (otherFriends > 0 && !sim.inRZ) {
      s -= 1100;
    }

    // 2. Always get reinforcements out of the reinforce zone cleanly!
    if (ctx.startedInRZ && !sim.inRZ) s += 320;
    if (sim.inRZ) s -= 90;

    // 3. Torpedo bonuses accumulated along the path
    s += sim.torpBonus;

    var pos = { col: sim.col, row: sim.row, facing: sim.facing, type: ctx.type };
    var inMist = ctx.mistSet.has(curKey);
    var damaged = ctx.str <= 1 || (ctx.type === 'capital' && ctx.str <= 2 && (ctx.unit.maxStr || 3) >= 4);

    // 4. Mist awareness: healthy shooters avoid mist; badly damaged capitals / disrupted DDs use mist for cover!
    if (inMist) {
      if (ctx.type === 'capital' && ctx.str === 1) s += 36;
      else if (ctx.unit.disrupted) s += 16;
      else if (ctx.type === 'capital') s -= 32;
      else s -= 12;
    }

    // 5. German retreat pull (Turn >= 7 when hurt or ahead on VP)
    if (ctx.retreatActive && ctx.retreatHexes.length) {
      var dRet = Infinity;
      for (var r = 0; r < ctx.retreatHexes.length; r++) {
        var dh = D.hexDist(pos, ctx.retreatHexes[r]);
        if (dh < dRet) dRet = dh;
      }
      if (dRet !== Infinity) {
        s -= dRet * (ctx.type === 'capital' ? 24 : 12);
        s += facingAlignment(pos, sim.facing, ctx.retreatHexes[0]) * 10;
      }
      if (ctx.type === 'capital' && ctx.str === 1) return s; // pure survival retreat!
    }

    var enemies = ctx.enemies;
    if (!enemies.length) return s;

    // Compute closest enemy & closest enemy capital for smooth global distance gradients!
    var nearestCap = null, nearestCapDist = Infinity;
    for (var ci = 0; ci < ctx.enemyCaps.length; ci++) {
      var dc = D.hexDist(pos, ctx.enemyCaps[ci]);
      if (dc < nearestCapDist) { nearestCapDist = dc; nearestCap = ctx.enemyCaps[ci]; }
    }
    var nearestEnemy = null, nearestEnemyDist = Infinity;
    for (var ei = 0; ei < enemies.length; ei++) {
      var de = D.hexDist(pos, enemies[ei]);
      if (de < nearestEnemyDist) { nearestEnemyDist = de; nearestEnemy = enemies[ei]; }
    }

    var sameHexEnemy = (ctx.enemyOcc[curKey] || 0) > 0;

    // 6. Role-specific naval tactics!
    if (ctx.type === 'capital') {
      var bestOffense = 0;
      var totalOffense = 0;
      var totalDanger = 0;

      // Evaluate actual firing opportunities (respecting mist LOS, night, bow/stern, CRT!)
      for (var i = 0; i < enemies.length; i++) {
        var en = enemies[i];
        var shot = this._estimateShot(pos, ctx.myStats, en, en.stats, ctx.isNight, ctx.mistSet, ctx.mistHexes);
        if (shot.ok) {
          var targetW = en.type === 'capital' ? (en.str === 1 ? 130 : 95) : (en.type === 'destroyer' ? 42 : 34);
          var val = ctx.isMain
            ? (shot.hitChance * targetW + shot.fp * 1.4)
            : (shot.redChance * (en.type === 'capital' && !en.suppressed ? 88 : (en.type === 'destroyer' && !en.disrupted ? 50 : 12)));
          if (val > bestOffense) bestOffense = val;
          totalOffense += val * 0.2;
          // Crossing the T bonus: our broadside vs enemy bow/stern!
          if (shot.arc === 'broadside' && en.type === 'capital') {
            var eArc = safeArc(en, pos);
            if (eArc === 'bow' || eArc === 'stern') s += 20;
          }
        }

        // Evaluate incoming enemy fire danger
        var d = D.hexDist(pos, en);
        if (en.type === 'capital') {
          var eShot = this._estimateShot(en, en.stats, pos, ctx.myStats, ctx.isNight, ctx.mistSet, ctx.mistHexes);
          if (eShot.ok) {
            var selfFragility = ctx.str === 1 ? 1.8 : (ctx.str === 2 ? 1.25 : 0.78);
            totalDanger += eShot.hitChance * 58 * selfFragility;
            if (!ctx.isMain && eShot.dist <= 2 && eShot.arc === 'broadside') {
              // In REACT_MOVE, enemy MAIN_FIRE comes right after! Dodging enemy's 2-hex broadside is huge!
              totalDanger += 18 * selfFragility;
            }
          }
        } else if (en.type === 'destroyer' && !en.disrupted) {
          // Avoid sitting directly in front of an enemy destroyer's torpedo bow!
          if (d === 1) {
            var ddArc = safeArc(en, pos);
            totalDanger += (ddArc === 'bow') ? 45 : 14;
          } else if (d === 2 && safeArc(en, pos) === 'bow') {
            totalDanger += 10;
          }
        }
      }

      s += bestOffense + totalOffense - totalDanger;

      // Smooth global pull toward the fight when no capital is in prime close-range broadside!
      var anchor = nearestCap || nearestEnemy;
      if (anchor) {
        var ad = D.hexDist(pos, anchor);
        var idealDist = ctx.isNight ? 1.5 : (damaged ? 3 : 2);
        if (ad > idealDist) {
          s -= (ad - idealDist) * 18; // STRONG continuous gradient from any distance (fixes wandering Barham & reinforcements!)
          // Encourage bow pointing generally toward the fight when far away (> 3 hexes)
          if (ad >= 4) {
            s += facingAlignment(pos, sim.facing, anchor) * 11;
          } else {
            // At dist 3, prefer angling broadside-ready (~60 deg) rather than nose-in!
            var al = Math.abs(facingAlignment(pos, sim.facing, anchor));
            s += (1 - al) * 8;
          }
        }
      }

      // Line-of-battle cohesion: staying within 2-4 hexes of friendly capitals enables lethal combined main fire!
      if (ctx.friendlyCaps.length) {
        var dAllyCap = Infinity;
        for (var fc = 0; fc < ctx.friendlyCaps.length; fc++) {
          var dca = D.hexDist(pos, ctx.friendlyCaps[fc]);
          if (dca < dAllyCap) dAllyCap = dca;
        }
        if (dAllyCap >= 1 && dAllyCap <= 3) s += 14;
        else if (dAllyCap > 4) s -= Math.min(18, (dAllyCap - 4) * 4);
      }

      // Mild penalty for ramming into an enemy hex (zeroes MP & costs 2 MP to escape) unless already desperate
      if (sameHexEnemy && !ctx.isNight) s -= 14;

    } else if (ctx.type === 'cruiser') {
      var bestCruShot = 0;
      for (var j = 0; j < enemies.length; j++) {
        var en2 = enemies[j];
        var d2 = D.hexDist(pos, en2);
        var cShot = this._estimateShot(pos, ctx.myStats, en2, en2.stats, ctx.isNight, ctx.mistSet, ctx.mistHexes);
        if (cShot.ok && ctx.isMain) {
          var cw = en2.type === 'destroyer' ? 52 : (en2.type === 'cruiser' ? 44 : 28);
          var cv = cShot.hitChance * cw + cShot.fp * 4;
          if (cv > bestCruShot) bestCruShot = cv;
        }
        // Avoid point-blank broadside of healthy enemy capitals
        if (en2.type === 'capital' && d2 <= 2) {
          var capThreat = this._estimateShot(en2, en2.stats, pos, ctx.myStats, ctx.isNight, ctx.mistSet, ctx.mistHexes);
          if (capThreat.ok) s -= capThreat.hitChance * 36;
        }
        if (en2.type === 'destroyer' && !en2.disrupted && d2 === 1 && safeArc(en2, pos) === 'bow') {
          s -= 26;
        }
      }
      s += bestCruShot;

      // Smooth gradient toward enemy escorts (or battle center near friendly capitals)
      var cTarget = null, cMin = Infinity;
      var escorts = ctx.enemyDDs.concat(ctx.enemyCruisers);
      var cPool = escorts.length ? escorts : ctx.enemyCaps;
      for (var cp = 0; cp < cPool.length; cp++) {
        var dc2 = D.hexDist(pos, cPool[cp]);
        if (dc2 < cMin) { cMin = dc2; cTarget = cPool[cp]; }
      }
      if (cTarget) {
        if (cMin > 2) {
          s -= (cMin - 2) * 14;
          if (cMin >= 4) s += facingAlignment(pos, sim.facing, cTarget) * 9;
        } else if (cMin >= 1 && cMin <= 2 && safeArc(pos, cTarget) === 'broadside') {
          s += 18;
        }
      }
      // Stay near friendly capitals to combine fire and screen against DDs
      if (ctx.friendlyCaps.length) {
        var dCapC = Infinity;
        for (var k = 0; k < ctx.friendlyCaps.length; k++) {
          var dk2 = D.hexDist(pos, ctx.friendlyCaps[k]);
          if (dk2 < dCapC) dCapC = dk2;
        }
        if (dCapC >= 1 && dCapC <= 3) s += 14;
        else if (dCapC > 4) s -= Math.min(18, (dCapC - 4) * 3);
      }

    } else if (ctx.type === 'destroyer') {
      // If disrupted: pull outside enemy capital range (>4 day, >2 night) to auto-clear disrupted in Cleanup!
      if (ctx.unit.disrupted) {
        var safeRange = ctx.isNight ? 2 : 4;
        if (nearestCapDist > safeRange) s += 55;
        else s += nearestCapDist * 14;
      } else {
        // Healthy destroyer: aggressively hunt enemy capitals for lethal torpedo runs!
        var prey = nearestCap || nearestEnemy;
        if (prey) {
          var pd = D.hexDist(pos, prey);
          if (pd === 0) {
            s -= 35; // don't sit on top of enemy, sit adjacent facing them!
          } else if (pd === 1) {
            var bowOn = safeArc(pos, prey) === 'bow';
            s += bowOn ? (ctx.isMain ? 75 : 55) : 18;
          } else {
            s -= pd * 19; // STRONG continuous closing gradient from any distance!
            s += facingAlignment(pos, sim.facing, prey) * 13;
          }
        }
        // Mild survival check against enemy cruisers/capitals in REACT_MOVE
        if (!ctx.isMain) {
          for (var e3 = 0; e3 < enemies.length; e3++) {
            var en3 = enemies[e3];
            if (en3.type === 'destroyer') continue;
            var d3 = D.hexDist(pos, en3);
            if (d3 <= 2) {
              var e3s = this._estimateShot(en3, en3.stats, pos, ctx.myStats, ctx.isNight, ctx.mistSet, ctx.mistHexes);
              if (e3s.ok) s -= e3s.hitChance * 24;
            }
          }
        }
      }
    }

    // Keep ships away from dead map corners unless retreating
    if (!ctx.retreatActive && (sim.col === 0 || sim.col === 14 || sim.row === 0 || sim.row >= 11)) {
      s -= 4;
    }

    return s;
  };

  return JutlandAI;
});
