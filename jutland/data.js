/*!
 * data.js — 困兽犹斗 · 日德兰海战 (The Beast in Cage: Battle of Jutland 1916)
 * Static data + hex geometry helpers matching SPEC.md.
 * UMD, zero dependencies:
 *   - Browser: window.JutlandData
 *   - Node:    module.exports
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.JutlandData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SQRT3 = Math.sqrt(3);

  /* ======================================================================
   * 1. Hex map geometry (odd-q flat-top, R = 1)
   * ==================================================================== */

  var COLS = 15;       // col 0..14
  var ROWS_EVEN = 13;  // even col: row 0..12
  var ROWS_ODD = 12;   // odd  col: row 0..11 (shifted down by +0.5 * hexH)

  /** Blocked hex keys (title banner & day/night box), in SPEC order. */
  var BLOCKED_HEXES = [
    '11,11', '12,11', '12,12',
    '13,10', '13,11',
    '14,10', '14,11', '14,12'
  ];

  /** 'col,row' -> string key. */
  function hexKey(col, row) {
    return col + ',' + row;
  }

  /** 'col,row' -> {col,row}; returns null on malformed input. */
  function parseHexKey(key) {
    if (typeof key !== 'string') return null;
    var parts = key.split(',');
    if (parts.length !== 2) return null;
    var c = Number(parts[0]);
    var r = Number(parts[1]);
    if (!isInt(c) || !isInt(r)) return null;
    return { col: c, row: r };
  }

  function isInt(v) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v;
  }

  function rowsInCol(col) {
    return (col & 1) ? ROWS_ODD : ROWS_EVEN;
  }

  function isBlockedHex(col, row) {
    return BLOCKED_HEXES.indexOf(hexKey(col, row)) !== -1;
  }

  /** True iff hex is in bounds, integer coords, and not blocked. */
  function isValidHex(col, row) {
    if (!isInt(col) || !isInt(row)) return false;
    if (col < 0 || col >= COLS) return false;
    if (row < 0 || row >= rowsInCol(col)) return false;
    return !isBlockedHex(col, row);
  }

  /** All playable hexes as [{col,row}] (col ascending, then row ascending). */
  function getAllValidHexes() {
    var out = [];
    for (var col = 0; col < COLS; col++) {
      var rows = rowsInCol(col);
      for (var row = 0; row < rows; row++) {
        if (!isBlockedHex(col, row)) out.push({ col: col, row: row });
      }
    }
    return out;
  }

  /* Neighbor deltas by direction 1..6 (N, NE, SE, S, SW, NW). */
  var NEIGHBOR_DELTAS_EVEN = {
    1: [0, -1], 2: [1, -1], 3: [1, 0], 4: [0, 1], 5: [-1, 0], 6: [-1, -1]
  };
  var NEIGHBOR_DELTAS_ODD = {
    1: [0, -1], 2: [1, 0], 3: [1, 1], 4: [0, 1], 5: [-1, 1], 6: [-1, 0]
  };

  /**
   * Neighbor of (col,row) in direction dir 1..6.
   * Returns {col,row} if that hex is valid (in bounds and not blocked), else null.
   */
  function getNeighbor(col, row, dir) {
    var table = (col & 1) ? NEIGHBOR_DELTAS_ODD : NEIGHBOR_DELTAS_EVEN;
    var d = table[dir];
    if (!d) return null;
    var nc = col + d[0];
    var nr = row + d[1];
    if (!isValidHex(nc, nr)) return null;
    return { col: nc, row: nr };
  }

  /**
   * All valid neighbors of (col,row) as [{col,row,dir}] in dir order 1..6.
   */
  function getAllNeighbors(col, row) {
    var out = [];
    for (var dir = 1; dir <= 6; dir++) {
      var n = getNeighbor(col, row, dir);
      if (n) out.push({ col: n.col, row: n.row, dir: dir });
    }
    return out;
  }

  /** Offset (odd-q) -> cube: {x, y, z}. */
  function offsetToCube(col, row) {
    var x = col;
    var z = row - ((col - (col & 1)) >> 1);
    return { x: x, y: -x - z, z: z };
  }

  /** Hex distance between two hexes given as {col,row}. */
  function hexDist(a, b) {
    var ca = offsetToCube(a.col, a.row);
    var cb = offsetToCube(b.col, b.row);
    return Math.max(
      Math.abs(ca.x - cb.x),
      Math.abs(ca.y - cb.y),
      Math.abs(ca.z - cb.z)
    );
  }

  /** Hex center in pixels: px = 1.5*col*R, py = sqrt(3)*(row + 0.5*(col&1))*R. */
  function hexToPixel(col, row, R) {
    if (R === undefined || R === null) R = 1;
    return {
      x: 1.5 * col * R,
      y: SQRT3 * (row + 0.5 * (col & 1)) * R
    };
  }

  /**
   * Flat-top hex polygon (6 vertices, angles 0°,60°,...,300°), CCW in math
   * orientation. Returns [{x,y} x6].
   */
  function getHexPolygon(col, row, R) {
    if (R === undefined || R === null) R = 1;
    var c = hexToPixel(col, row, R);
    var poly = [];
    for (var i = 0; i < 6; i++) {
      var ang = (Math.PI / 3) * i;
      poly.push({
        x: c.x + R * Math.cos(ang),
        y: c.y + R * Math.sin(ang)
      });
    }
    return poly;
  }

  /** Facing directions 1..6. */
  var FACING_NAMES = {
    1: 'N', 2: 'NE', 3: 'SE', 4: 'S', 5: 'SW', 6: 'NW'
  };

  /** Facing unit vectors (R = 1), indexed [0]=x, [1]=y. */
  var FACING_VECTORS = {
    1: [0, -1],
    2: [SQRT3 / 2, -0.5],
    3: [SQRT3 / 2, 0.5],
    4: [0, 1],
    5: [-SQRT3 / 2, 0.5],
    6: [-SQRT3 / 2, -0.5]
  };

  /**
   * Firing arc from A to B where A/B are {col,row[,facing]}.
   * A.facing is required; B.facing is ignored.
   * Same hex => 'broadside'; else angle between A's facing vector and
   * (pixel(B) - pixel(A)): <= 30.5° => 'bow', >= 149.5° => 'stern', else 'broadside'.
   */
  function getFiringArc(A, B) {
    if (!A || !B) return 'broadside';
    if (A.col === B.col && A.row === B.row) return 'broadside';
    var fv = FACING_VECTORS[A.facing];
    if (!fv) return 'broadside';
    var pa = hexToPixel(A.col, A.row);
    var pb = hexToPixel(B.col, B.row);
    var dx = pb.x - pa.x;
    var dy = pb.y - pa.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) return 'broadside';
    var cos = (fv[0] * dx + fv[1] * dy) / len;
    if (cos > 1) cos = 1;
    if (cos < -1) cos = -1;
    var angleDeg = Math.acos(cos) * 180 / Math.PI;
    if (angleDeg <= 30.5) return 'bow';
    if (angleDeg >= 149.5) return 'stern';
    return 'broadside';
  }

  /* ---- closed segment / polygon intersection (edges & corners count) ---- */

  var CROSS_EPS = 1e-7;
  var BOUND_EPS = 1e-9;

  function toPoint(p) {
    if (!p) return null;
    if (typeof p.x === 'number' && typeof p.y === 'number') return { x: p.x, y: p.y };
    if (Object.prototype.toString.call(p) === '[object Array]' && p.length >= 2) {
      return { x: Number(p[0]), y: Number(p[1]) };
    }
    return null;
  }

  function cross2(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function pointOnSegment(a, b, p) {
    if (Math.abs(cross2(a, b, p)) > CROSS_EPS) return false;
    return p.x >= Math.min(a.x, b.x) - BOUND_EPS &&
           p.x <= Math.max(a.x, b.x) + BOUND_EPS &&
           p.y >= Math.min(a.y, b.y) - BOUND_EPS &&
           p.y <= Math.max(a.y, b.y) + BOUND_EPS;
  }

  function segmentsIntersect(a, b, c, d) {
    var d1 = cross2(a, b, c);
    var d2 = cross2(a, b, d);
    var d3 = cross2(c, d, a);
    var d4 = cross2(c, d, b);
    if (((d1 > CROSS_EPS && d2 < -CROSS_EPS) || (d1 < -CROSS_EPS && d2 > CROSS_EPS)) &&
        ((d3 > CROSS_EPS && d4 < -CROSS_EPS) || (d3 < -CROSS_EPS && d4 > CROSS_EPS))) {
      return true;
    }
    if (Math.abs(d1) <= CROSS_EPS && pointOnSegment(a, b, c)) return true;
    if (Math.abs(d2) <= CROSS_EPS && pointOnSegment(a, b, d)) return true;
    if (Math.abs(d3) <= CROSS_EPS && pointOnSegment(c, d, a)) return true;
    if (Math.abs(d4) <= CROSS_EPS && pointOnSegment(c, d, b)) return true;
    return false;
  }

  /** Convex polygon test, boundary counts as inside. */
  function pointInPolygon(p, poly) {
    var pos = false;
    var neg = false;
    var n = poly.length;
    for (var i = 0; i < n; i++) {
      var c = cross2(poly[i], poly[(i + 1) % n], p);
      if (c > CROSS_EPS) pos = true;
      else if (c < -CROSS_EPS) neg = true;
      if (pos && neg) return false;
    }
    return true;
  }

  /**
   * True iff closed segment p1-p2 intersects the closed hex polygon of
   * (col,row) (R default 1). Edges and corners count as intersecting; an
   * endpoint inside the hex also counts.
   * p1/p2: {x,y} (or [x,y]).
   */
  function segmentIntersectsHex(p1, p2, col, row, R) {
    var a = toPoint(p1);
    var b = toPoint(p2);
    if (!a || !b) return false;
    var poly = getHexPolygon(col, row, R);
    if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) return true;
    for (var i = 0; i < 6; i++) {
      if (segmentsIntersect(a, b, poly[i], poly[(i + 1) % 6])) return true;
    }
    return false;
  }

  /** Coordinate intersections (X,Y) X=1..6, Y=1..6 => (col=2X, row=2Y-1). */
  var COORD_HEXES = (function () {
    var out = [];
    for (var x = 1; x <= 6; x++) {
      for (var y = 1; y <= 6; y++) {
        var col = 2 * x;
        var row = 2 * y - 1;
        out.push({
          x: x,
          y: y,
          col: col,
          row: row,
          key: hexKey(col, row),
          blocked: isBlockedHex(col, row)
        });
      }
    }
    return out;
  })();

  /** Lookup a coordinate intersection (X,Y) -> {x,y,col,row,key,blocked} or null. */
  function coordToHex(x, y) {
    for (var i = 0; i < COORD_HEXES.length; i++) {
      var c = COORD_HEXES[i];
      if (c.x === x && c.y === y) return c;
    }
    return null;
  }

  /** Wind rose hex (playable sea hex). */
  var WIND_ROSE_HEX = { col: 1, row: 0 };

  /* ======================================================================
   * 2. Entry / Exit Zones (3-hex edge zones for 1D6 = k)
   * ==================================================================== */

  var EDGES = ['top', 'right', 'bottom', 'left'];

  var OPPOSITE_EDGE = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left'
  };

  /** 'top' <-> 'bottom', 'left' <-> 'right'; null for unknown edge. */
  function getOppositeEdge(edge) {
    return OPPOSITE_EDGE[edge] || null;
  }

  /**
   * Build one edge zone.
   *  - top    (k=1..6): center (2k, 0),    hexes [(2k-1,0),(2k,0),(2k+1,0)]
   *  - bottom (k=1..4): center (2k, 12),   hexes [(2k-1,11),(2k,12),(2k+1,11)]
   *           (k=5):   center (10, 12),   hexes [(9,11),(10,12),(10,11)]
   *  - left   (k=1..6): center (0, 2k-1),  hexes [(0,2k-2),(0,2k-1),(0,2k)]
   *  - right  (k=1..4): center (14, 2k-1), hexes [(14,2k-2),(14,2k-1),(14,2k)]
   *           (k=5):   center (14, 9),    hexes [(14,8),(14,9),(13,9)]
   *  - k=6 on bottom/right is a blocked edge => clamped to k=5
   *    (clamped=true, selectable=false: German may not pick it; British
   *    reinforcing on the opposite edge uses the clamped k=5 zone).
   */
  function buildZone(edge, roll) {
    var k = roll;
    var clamped = false;
    if (k === 6 && (edge === 'bottom' || edge === 'right')) {
      k = 5;
      clamped = true;
    }
    var centerCol;
    var centerRow;
    var raw;
    if (edge === 'top') {
      centerCol = 2 * k;
      centerRow = 0;
      raw = [[2 * k - 1, 0], [2 * k, 0], [2 * k + 1, 0]];
    } else if (edge === 'bottom') {
      if (k === 5) {
        centerCol = 10;
        centerRow = 12;
        raw = [[9, 11], [10, 12], [10, 11]];
      } else {
        centerCol = 2 * k;
        centerRow = 12;
        raw = [[2 * k - 1, 11], [2 * k, 12], [2 * k + 1, 11]];
      }
    } else if (edge === 'left') {
      centerCol = 0;
      centerRow = 2 * k - 1;
      raw = [[0, 2 * k - 2], [0, 2 * k - 1], [0, 2 * k]];
    } else { // right
      if (k === 5) {
        centerCol = 14;
        centerRow = 9;
        raw = [[14, 8], [14, 9], [13, 9]];
      } else {
        centerCol = 14;
        centerRow = 2 * k - 1;
        raw = [[14, 2 * k - 2], [14, 2 * k - 1], [14, 2 * k]];
      }
    }
    var hexes = raw.map(function (h) { return { col: h[0], row: h[1] }; });
    return {
      edge: edge,
      roll: roll,          // 1D6 result
      k: k,                // effective k after clamp
      clamped: clamped,    // true iff roll 6 on blocked edge (bottom/right)
      selectable: !clamped, // may the German player choose this edge for this roll
      center: { col: centerCol, row: centerRow },
      hexes: hexes,
      hexKeys: hexes.map(function (h) { return hexKey(h.col, h.row); })
    };
  }

  /**
   * Candidates for a 1D6 roll, always one entry per edge in order:
   * [top, right, bottom, left].
   * Each entry: { edge, roll, k, clamped, selectable, center:{col,row},
   *               hexes:[{col,row}x3], hexKeys:[string x3] }
   * German pick: use entries with selectable === true (roll 6 => top/left only).
   * British auto-placement: take the entry whose edge === getOppositeEdge(germanEdge);
   *   for roll 6 that entry is already clamped to the k=5 corner zone.
   * Returns [] for a roll outside 1..6.
   */
  function getZoneCandidates(roll) {
    var r = Number(roll);
    if (!isFinite(r)) return [];
    r = Math.floor(r);
    if (r < 1 || r > 6) return [];
    return EDGES.map(function (edge) { return buildZone(edge, r); });
  }

  /** Convenience: the single zone entry for (edge, roll), or null. */
  function getZone(edge, roll) {
    if (!OPPOSITE_EDGE[edge]) return null;
    var cands = getZoneCandidates(roll);
    for (var i = 0; i < cands.length; i++) {
      if (cands[i].edge === edge) return cands[i];
    }
    return null;
  }

  /* ======================================================================
   * 3. Complete Unit Roster & Step Ladders
   * ==================================================================== */

  var MAX_RANGE_BY_TYPE = {
    capital: 4,
    cruiser: 3,
    destroyer: 0
  };

  /**
   * ladder: { <strength>: [atk, def, mainMove, reactMove], ... }
   * -> { <strength>: { str, atk, def, mainMove, reactMove }, ... } (desc keys).
   */
  function makeSteps(ladder) {
    var out = {};
    Object.keys(ladder)
      .map(Number)
      .sort(function (a, b) { return b - a; })
      .forEach(function (str) {
        var s = ladder[str];
        out[str] = { str: str, atk: s[0], def: s[1], mainMove: s[2], reactMove: s[3] };
      });
    return out;
  }

  function makeUnitDef(id, side, name, ship, type, role, ladder, extra) {
    extra = extra || {};
    var steps = makeSteps(ladder);
    var maxStr = Math.max.apply(null, Object.keys(steps).map(Number));
    return {
      id: id,
      side: side,                 // 'DE' | 'GB'
      name: name,                 // squadron name (Chinese)
      ship: ship || null,         // flagship name, null for escorts
      fullName: ship ? name + ' / ' + ship : name,
      type: type,                 // 'capital' | 'cruiser' | 'destroyer'
      maxRange: MAX_RANGE_BY_TYPE[type],
      role: role,                 // 'starting' | 'reinforce'
      starting: role === 'starting',
      maxStr: maxStr,
      steps: steps,
      optionalRule: extra.optionalRule || null,                // only with this rule
      excludedByOptionalRule: extra.excludedByOptionalRule || null // excluded when rule on
    };
  }

  var UNIT_DEFS = {};

  /* ---- DE ---- */
  UNIT_DEFS.de_bb3 = makeUnitDef('de_bb3', 'DE', '战列三队', '腓特烈大帝', 'capital', 'reinforce', {
    4: [6, 4, 2, 1],
    3: [5, 4, 2, 1],
    2: [4, 4, 2, 1],
    1: [4, 3, 2, 1]
  });

  UNIT_DEFS.de_bb1 = makeUnitDef('de_bb1', 'DE', '战列一队', '东弗里斯兰', 'capital', 'reinforce', {
    4: [6, 4, 2, 1],
    3: [5, 4, 2, 1],
    2: [4, 4, 2, 1],
    1: [4, 3, 2, 1]
  });

  UNIT_DEFS.de_bb2 = makeUnitDef('de_bb2', 'DE', '战列二队', '德意志', 'capital', 'reinforce', {
    3: [4, 4, 2, 1],
    2: [3, 4, 2, 1],
    1: [3, 3, 2, 1]
  }, { excludedByOptionalRule: 'lateFeast' });

  UNIT_DEFS.de_bb2_bavaria = makeUnitDef('de_bb2_bavaria', 'DE', '战列二队', '巴伐利亚', 'capital', 'reinforce', {
    4: [6, 4, 2, 1],
    3: [5, 4, 2, 1],
    2: [3, 4, 2, 1],
    1: [3, 3, 2, 1]
  }, { optionalRule: 'lateFeast' });

  UNIT_DEFS.de_bc = makeUnitDef('de_bc', 'DE', '战巡舰队', '吕佐夫', 'capital', 'starting', {
    4: [5, 4, 3, 1],
    3: [4, 4, 3, 1],
    2: [3, 4, 3, 1],
    1: [3, 3, 3, 1]
  });

  UNIT_DEFS.de_cl1 = makeUnitDef('de_cl1', 'DE', '巡洋舰队', null, 'cruiser', 'starting', {
    2: [1, 2, 3, 1],
    1: [1, 2, 3, 1]
  });

  UNIT_DEFS.de_cl2 = makeUnitDef('de_cl2', 'DE', '巡洋舰队', null, 'cruiser', 'reinforce', {
    2: [1, 2, 3, 1],
    1: [1, 2, 3, 1]
  });

  ['de_dd1', 'de_dd2'].forEach(function (id) {
    UNIT_DEFS[id] = makeUnitDef(id, 'DE', '雷击大队', null, 'destroyer', 'starting', {
      2: [0, 2, 3, 2],
      1: [0, 2, 3, 2]
    });
  });
  ['de_dd3', 'de_dd4'].forEach(function (id) {
    UNIT_DEFS[id] = makeUnitDef(id, 'DE', '雷击大队', null, 'destroyer', 'reinforce', {
      2: [0, 2, 3, 2],
      1: [0, 2, 3, 2]
    });
  });

  /* ---- GB ---- */
  UNIT_DEFS.gb_bb4 = makeUnitDef('gb_bb4', 'GB', '战列四队', '铁公爵', 'capital', 'reinforce', {
    4: [5, 4, 2, 1],
    3: [4, 4, 2, 1],
    2: [4, 3, 2, 1],
    1: [3, 3, 2, 1]
  });

  UNIT_DEFS.gb_bb2 = makeUnitDef('gb_bb2', 'GB', '战列二队', '乔治五世', 'capital', 'reinforce', {
    4: [5, 4, 2, 1],
    3: [4, 4, 2, 1],
    2: [4, 3, 2, 1],
    1: [3, 3, 2, 1]
  });

  UNIT_DEFS.gb_bb1 = makeUnitDef('gb_bb1', 'GB', '战列一队', '马尔伯勒', 'capital', 'reinforce', {
    4: [5, 4, 2, 1],
    3: [4, 4, 2, 1],
    2: [4, 3, 2, 1],
    1: [3, 3, 2, 1]
  });

  UNIT_DEFS.gb_bb5 = makeUnitDef('gb_bb5', 'GB', '战列五队', '巴勒姆', 'capital', 'starting', {
    3: [5, 4, 3, 1],
    2: [4, 4, 3, 1],
    1: [3, 4, 3, 1]
  });

  UNIT_DEFS.gb_bc12 = makeUnitDef('gb_bc12', 'GB', '战巡一·二队', '雄狮', 'capital', 'starting', {
    2: [4, 3, 3, 1],
    1: [3, 3, 3, 1]
  });

  UNIT_DEFS.gb_bc3 = makeUnitDef('gb_bc3', 'GB', '战巡三队', '无敌', 'capital', 'reinforce', {
    2: [3, 3, 3, 1],
    1: [2, 3, 3, 1]
  }, { excludedByOptionalRule: 'lateFeast' });

  UNIT_DEFS.gb_bc3_renown = makeUnitDef('gb_bc3_renown', 'GB', '战巡三队', '声望', 'capital', 'reinforce', {
    3: [5, 4, 3, 1],
    2: [4, 4, 3, 1],
    1: [3, 3, 3, 1]
  }, { optionalRule: 'lateFeast' });

  UNIT_DEFS.gb_ca1 = makeUnitDef('gb_ca1', 'GB', '重巡舰队', null, 'cruiser', 'reinforce', {
    2: [2, 3, 2, 1],
    1: [1, 3, 2, 1]
  });

  ['gb_cl1', 'gb_cl2'].forEach(function (id) {
    UNIT_DEFS[id] = makeUnitDef(id, 'GB', '轻巡舰队', null, 'cruiser', 'starting', {
      2: [1, 2, 3, 1],
      1: [1, 2, 3, 1]
    });
  });
  UNIT_DEFS.gb_cl3 = makeUnitDef('gb_cl3', 'GB', '轻巡舰队', null, 'cruiser', 'reinforce', {
    2: [1, 2, 3, 1],
    1: [1, 2, 3, 1]
  });

  ['gb_dd1', 'gb_dd2'].forEach(function (id) {
    UNIT_DEFS[id] = makeUnitDef(id, 'GB', '驱逐舰队', null, 'destroyer', 'starting', {
      2: [0, 2, 3, 2],
      1: [0, 2, 3, 2]
    });
  });
  ['gb_dd3', 'gb_dd4', 'gb_dd5'].forEach(function (id) {
    UNIT_DEFS[id] = makeUnitDef(id, 'GB', '驱逐舰队', null, 'destroyer', 'reinforce', {
      2: [0, 2, 3, 2],
      1: [0, 2, 3, 2]
    });
  });

  /** Single unit def by id, or null. */
  function getUnitDef(id) {
    return Object.prototype.hasOwnProperty.call(UNIT_DEFS, id) ? UNIT_DEFS[id] : null;
  }

  /**
   * Active unit defs for the given optional rules object, in roster order
   * (DE first, then GB). `opt.lateFeast` swaps de_bb2 -> de_bb2_bavaria and
   * gb_bc3 -> gb_bc3_renown. Returns an array of unit defs.
   */
  function getActiveUnitDefs(optionalRules) {
    var opts = optionalRules || {};
    var lateFeast = !!opts.lateFeast;
    var out = [];
    for (var id in UNIT_DEFS) {
      if (!Object.prototype.hasOwnProperty.call(UNIT_DEFS, id)) continue;
      var u = UNIT_DEFS[id];
      if (u.optionalRule && !lateFeast) continue;
      if (u.excludedByOptionalRule && lateFeast) continue;
      out.push(u);
    }
    return out;
  }

  /* ======================================================================
   * 4. Official Recommended Setup (Page 17)
   * ==================================================================== */

  /**
   * [{ id, side, col, row, facing }] — Official Page 23 (PDF P17) Recommended Setup.
   * GB all face 3 (SE), DE all face 4 (S).
   */
  var RECOMMENDED_SETUP = [
    { id: 'gb_bb5', side: 'GB', col: 0, row: 0, facing: 3 },
    { id: 'gb_bc12', side: 'GB', col: 6, row: 4, facing: 3 },
    { id: 'gb_cl1', side: 'GB', col: 5, row: 3, facing: 3 },
    { id: 'gb_cl2', side: 'GB', col: 6, row: 3, facing: 3 },
    { id: 'gb_dd1', side: 'GB', col: 7, row: 3, facing: 3 },
    { id: 'gb_dd2', side: 'GB', col: 7, row: 4, facing: 3 },
    { id: 'de_bc', side: 'DE', col: 10, row: 2, facing: 4 },
    { id: 'de_dd1', side: 'DE', col: 10, row: 3, facing: 4 },
    { id: 'de_dd2', side: 'DE', col: 9, row: 2, facing: 4 },
    { id: 'de_cl1', side: 'DE', col: 11, row: 2, facing: 4 }
  ];

  /* ======================================================================
   * 5. CRT, mist drift, torpedo, optional rules, phase labels
   * ==================================================================== */

  /**
   * totalFp columns: 1-3:0, 4-6:1, 7-9:2, 10-11:3, 12-13:4, >=14:5
   */
  var CRT_COLS = [
    { col: 0, label: '1-3', minFp: 1, maxFp: 3 },
    { col: 1, label: '4-6', minFp: 4, maxFp: 6 },
    { col: 2, label: '7-9', minFp: 7, maxFp: 9 },
    { col: 3, label: '10-11', minFp: 10, maxFp: 11 },
    { col: 4, label: '12-13', minFp: 12, maxFp: 13 },
    { col: 5, label: '14+', minFp: 14, maxFp: Infinity }
  ];

  /**
   * CRT_TABLE[die] where die is the modified die clamped to 0..6 (7 rows).
   * Each row: val[col 0..5] = hit value; red[col 0..5] = 1 if red cell.
   */
  var CRT_TABLE = [
    { die: 0, val: [0, 0, 1, 1, 1, 1], red: [0, 0, 0, 0, 0, 0] },
    { die: 1, val: [0, 1, 1, 1, 1, 2], red: [0, 0, 0, 0, 0, 1] },
    { die: 2, val: [1, 1, 1, 1, 2, 3], red: [0, 0, 0, 0, 1, 1] },
    { die: 3, val: [1, 1, 2, 2, 3, 3], red: [0, 0, 0, 1, 1, 1] },
    { die: 4, val: [2, 2, 2, 3, 4, 4], red: [0, 0, 1, 1, 1, 1] },
    { die: 5, val: [2, 2, 3, 4, 4, 4], red: [0, 1, 1, 1, 1, 1] },
    { die: 6, val: [3, 3, 4, 4, 4, 4], red: [1, 1, 1, 1, 1, 1] }
  ];

  /** totalFp -> CRT column 0..5, or -1 if totalFp < 1. */
  function crtColumn(totalFp) {
    if (!(totalFp >= 1)) return -1;
    if (totalFp >= 14) return 5;
    if (totalFp >= 12) return 4;
    if (totalFp >= 10) return 3;
    if (totalFp >= 7) return 2;
    if (totalFp >= 4) return 1;
    return 0;
  }

  /**
   * Look up the CRT.
   * @param {number} totalFp      combined firepower (>= 1)
   * @param {number} modifiedDie  die + modifiers; clamped to 0..6
   * @returns {{col:number, die:number, hitValue:number, red:boolean}}
   *   col is -1 and hitValue 0 / red false when totalFp < 1.
   */
  function lookupCRT(totalFp, modifiedDie) {
    var col = crtColumn(Number(totalFp));
    var rawDie = Number(modifiedDie);
    if (!isFinite(rawDie)) rawDie = 0;
    var die = Math.floor(rawDie);
    if (die < 0) die = 0;
    if (die > 6) die = 6;
    if (col < 0) return { col: -1, die: die, hitValue: 0, red: false };
    var row = CRT_TABLE[die];
    return {
      col: col,
      die: die,
      hitValue: row.val[col],
      red: row.red[col] === 1
    };
  }

  /** Mist drift distance in hexes by wind-direction 1D6. */
  var MIST_DRIFT_TABLE = {
    1: 0,
    2: 1,
    3: 1,
    4: 1,
    5: 2,
    6: 2
  };

  /**
   * Torpedo resolution: attacker rolls 1D6 per unit in the target hex.
   *   normal unit:           die 4-6 => disrupted
   *   already disrupted:     die 6   => takes 1 strength damage
   */
  var TORPEDO_TABLE = {
    mpCost: 1,
    normal: { minDie: 4, effect: 'disrupted', damage: 0 },
    alreadyDisrupted: { minDie: 6, effect: 'damage', damage: 1 }
  };

  /**
   * Convenience torpedo lookup.
   * @returns {{hit:boolean, effect:'none'|'disrupted'|'damage', damage:number}}
   */
  function lookupTorpedo(die, alreadyDisrupted) {
    var roll = Math.floor(Number(die));
    if (!isFinite(roll)) roll = 0;
    var row = alreadyDisrupted ? TORPEDO_TABLE.alreadyDisrupted : TORPEDO_TABLE.normal;
    if (roll >= row.minDie) {
      return { hit: true, effect: row.effect, damage: row.damage };
    }
    return { hit: false, effect: 'none', damage: 0 };
  }

  /** Optional rules; keys match the `opt.*` flags used throughout the spec. */
  var OPTIONAL_RULE_DEFS = [
    {
      key: 'lateFeast',
      name: 'Late Feast',
      nameZh: '迟来的盛宴',
      default: false,
      description: '战列二队换为巴伐利亚号（4步），战巡三队换为声望号（3步）。'
    },
    {
      key: 'britishBoost',
      name: 'British Boost',
      nameZh: '英军增援提前',
      default: false,
      description: '英军增援提前至第3回合准备阶段：第3回合掷骰4-6抵达，第4回合4-6抵达，第5回合自动抵达。'
    },
    {
      key: 'northSeaNight',
      name: 'North Sea Night',
      nameZh: '北海之夜',
      default: false,
      description: '第7回合起自动进入夜晚（不再掷2D6判定）。'
    },
    {
      key: 'dividedFire',
      name: 'Divided Fire',
      nameZh: '分火射击',
      default: false,
      description: '主射击阶段每个单位只能攻击距离最近的合法敌方目标。'
    },
    {
      key: 'germanBoost',
      name: 'German Boost',
      nameZh: '德军加成',
      default: false,
      description: '每回合一次，德军可在一次涉及德军主力舰的主射击掷骰上+1。'
    }
  ];

  /** UI / engine labels for game phases. */
  var PHASE_LABELS = {
    SETUP: '部署',
    PREP: '准备阶段',
    MAIN_MOVE: '主动移动',
    REACT_MOVE: '反应移动',
    REACT_FIRE: '反应射击',
    MAIN_FIRE: '主射击',
    CLEANUP: '清理',
    END: '回合结束 / 增援',
    GAME_OVER: '游戏结束'
  };

  return {
    // hex geometry
    COLS: COLS,
    ROWS_EVEN: ROWS_EVEN,
    ROWS_ODD: ROWS_ODD,
    BLOCKED_HEXES: BLOCKED_HEXES,
    hexKey: hexKey,
    parseHexKey: parseHexKey,
    isValidHex: isValidHex,
    getAllValidHexes: getAllValidHexes,
    getNeighbor: getNeighbor,
    getAllNeighbors: getAllNeighbors,
    offsetToCube: offsetToCube,
    hexDist: hexDist,
    hexToPixel: hexToPixel,
    getHexPolygon: getHexPolygon,
    getFiringArc: getFiringArc,
    segmentIntersectsHex: segmentIntersectsHex,
    FACING_NAMES: FACING_NAMES,
    FACING_VECTORS: FACING_VECTORS,
    COORD_HEXES: COORD_HEXES,
    WIND_ROSE_HEX: WIND_ROSE_HEX,
    // zones
    getZoneCandidates: getZoneCandidates,
    getOppositeEdge: getOppositeEdge,
    // units
    UNIT_DEFS: UNIT_DEFS,
    getActiveUnitDefs: getActiveUnitDefs,
    MAX_RANGE_BY_TYPE: MAX_RANGE_BY_TYPE,
    // setup
    RECOMMENDED_SETUP: RECOMMENDED_SETUP,
    // tables
    CRT_COLS: CRT_COLS,
    CRT_TABLE: CRT_TABLE,
    lookupCRT: lookupCRT,
    MIST_DRIFT_TABLE: MIST_DRIFT_TABLE,
    TORPEDO_TABLE: TORPEDO_TABLE,
    OPTIONAL_RULE_DEFS: OPTIONAL_RULE_DEFS,
    PHASE_LABELS: PHASE_LABELS,
    // extra convenience helpers (not required by spec)
    isBlockedHex: isBlockedHex,
    coordToHex: coordToHex,
    getZone: getZone,
    getUnitDef: getUnitDef,
    lookupTorpedo: lookupTorpedo
  };
});
