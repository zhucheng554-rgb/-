/*
 * 墨韵象棋 · 楚汉争锋 —— 规则与 AI 引擎 (engine.js)
 * 纯 JavaScript，自包含：兼容浏览器全局对象、Blob Web Worker 与 Node.js module.exports。
 * 棋盘：9 列 × 10 行；数组下标 idx = y * 9 + x；y=0 为黑方底线（屏幕上方），y=9 为红方底线。
 * 棋子编码：红方为正，黑方为负；1 帥 2 仕 3 相 4 傌 5 俥 6 炮 7 兵。
 */
function XiangqiEngineFactory() {
  'use strict';

  /* ======================================================================
   * 常量
   * ==================================================================== */
  var RED = 1, BLACK = -1;
  var KING = 1, ADVISOR = 2, ELEPHANT = 3, HORSE = 4, ROOK = 5, CANNON = 6, PAWN = 7;
  var MATE = 100000, MATE_BOUND = 90000, INF = 1000000;
  var MAX_PLY = 64;

  var PIECE_NAMES = {
    red: ['', '帥', '仕', '相', '傌', '俥', '炮', '兵'],
    black: ['', '將', '士', '象', '馬', '車', '砲', '卒']
  };
  var CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var BASE = [0, 10000, 200, 200, 400, 900, 450, 90];
  var PAWN_CROSS_BONUS = 90;
  var KING_SQ = [4, 3, 3, 5, 4, 5, 3]; // 未使用，保留占位

  var DIFFICULTIES = {
    beginner: {
      key: 'beginner', name: '初学 · 垂髫', short: '垂髫', title: '初学',
      depth: 1, timeMs: 300, book: false, quiescence: false, qMaxPly: 0, noise: 140,
      desc: '浅层搜索 + 评估噪声，偶尔漏算，适合新手轻松上手。'
    },
    casual: {
      key: 'casual', name: '进阶 · 秀才', short: '秀才', title: '进阶',
      depth: 2, timeMs: 600, book: false, quiescence: true, qMaxPly: 2, noise: 30,
      desc: '两层搜索 + 轻量静态搜索，能攻善守，适合休闲对弈。'
    },
    master: {
      key: 'master', name: '高手 · 举人', short: '举人', title: '高手',
      depth: 4, timeMs: 900, book: true, quiescence: true, qMaxPly: 24, noise: 0,
      desc: '开局库 + 迭代加深 + 置换表 + 完整静态搜索，战术连贯。'
    },
    grandmaster: {
      key: 'grandmaster', name: '宗师 · 国手', short: '国手', title: '宗师',
      depth: 8, timeMs: 2000, book: true, quiescence: true, qMaxPly: 32, noise: 0,
      desc: '开局库 + 深度迭代加深 + 启发排序 + 静态搜索，算路深远犀利。'
    }
  };

  /* ======================================================================
   * 坐标与基础工具
   * ==================================================================== */
  function typeOf(p) { return p < 0 ? -p : p; }
  function sideOf(p) { return p > 0 ? RED : (p < 0 ? BLACK : 0); }
  function sq(x, y) { return y * 9 + x; }
  function sqX(s) { return s % 9; }
  function sqY(s) { return (s / 9) | 0; }
  function onBoard(x, y) { return x >= 0 && x < 9 && y >= 0 && y < 10; }
  function inPalace(x, y, side) {
    if (x < 3 || x > 5) return false;
    return side === RED ? (y >= 7 && y <= 9) : (y >= 0 && y <= 2);
  }
  function encodeMove(from, to) { return (from << 8) | to; }
  function moveFrom(m) { return (m >> 8) & 255; }
  function moveTo(m) { return m & 255; }
  function normalizeMove(move) {
    if (typeof move === 'number' && isFinite(move)) {
      if (move < 0 || move > 65535) return null;
      var f = (move >> 8) & 255, t = move & 255;
      return (f < 90 && t < 90) ? move : null;
    }
    if (move && typeof move === 'object') {
      var from = move.from, to = move.to;
      if (typeof from === 'number' && typeof to === 'number' && from >= 0 && from < 90 && to >= 0 && to < 90) {
        return encodeMove(from, to);
      }
    }
    if (typeof move === 'string') return parseUCCI(move);
    return null;
  }
  function moveToUCCI(m) {
    m = normalizeMove(m);
    if (m === null) return '';
    var f = moveFrom(m), t = moveTo(m);
    var files = 'abcdefghi';
    return files[sqX(f)] + (9 - sqY(f)) + files[sqX(t)] + (9 - sqY(t));
  }
  function parseUCCI(str) {
    if (typeof str !== 'string') return null;
    var s = str.trim().toLowerCase();
    if (!/^[a-i][0-9][a-i][0-9]$/.test(s)) return null;
    var fx = s.charCodeAt(0) - 97, fy = 9 - (s.charCodeAt(1) - 48);
    var tx = s.charCodeAt(2) - 97, ty = 9 - (s.charCodeAt(3) - 48);
    if (!onBoard(fx, fy) || !onBoard(tx, ty)) return null;
    return encodeMove(sq(fx, fy), sq(tx, ty));
  }

  /* ======================================================================
   * 初始棋盘 / FEN
   * ==================================================================== */
  function initialBoard() {
    var b = new Array(90);
    for (var i = 0; i < 90; i++) b[i] = 0;
    var back = [-ROOK, -HORSE, -ELEPHANT, -ADVISOR, -KING, -ADVISOR, -ELEPHANT, -HORSE, -ROOK];
    for (var x = 0; x < 9; x++) {
      b[sq(x, 0)] = back[x];
      b[sq(x, 9)] = -back[x];
    }
    b[sq(1, 2)] = -CANNON; b[sq(7, 2)] = -CANNON;
    b[sq(1, 7)] = CANNON; b[sq(7, 7)] = CANNON;
    var pawnCols = [0, 2, 4, 6, 8];
    for (var k = 0; k < 5; k++) {
      b[sq(pawnCols[k], 3)] = -PAWN;
      b[sq(pawnCols[k], 6)] = PAWN;
    }
    return b;
  }
  var INITIAL_BOARD = initialBoard();
  var INITIAL_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w';

  var FEN_MAP = {
    k: -KING, a: -ADVISOR, b: -ELEPHANT, e: -ELEPHANT, n: -HORSE, h: -HORSE, r: -ROOK, c: -CANNON, p: -PAWN,
    K: KING, A: ADVISOR, B: ELEPHANT, E: ELEPHANT, N: HORSE, H: HORSE, R: ROOK, C: CANNON, P: PAWN
  };
  var FEN_CHARS = { '1': 'k', '2': 'a', '3': 'b', '4': 'n', '5': 'r', '6': 'c', '7': 'p' };

  function parseFEN(fen) {
    if (typeof fen !== 'string') throw new Error('FEN 必须为字符串');
    var parts = fen.trim().split(/\s+/);
    var rows = parts[0].split('/');
    if (rows.length !== 10) throw new Error('FEN 行数必须为 10');
    var board = new Array(90);
    for (var i = 0; i < 90; i++) board[i] = 0;
    for (var y = 0; y < 10; y++) {
      var x = 0, row = rows[y];
      for (var j = 0; j < row.length; j++) {
        var ch = row[j];
        if (ch >= '1' && ch <= '9') {
          x += parseInt(ch, 10);
        } else {
          var p = FEN_MAP[ch];
          if (p === undefined) throw new Error('FEN 含未知字符: ' + ch);
          if (x > 8) throw new Error('FEN 第 ' + (y + 1) + ' 行超出 9 列');
          board[sq(x, y)] = p;
          x++;
        }
      }
      if (x !== 9) throw new Error('FEN 第 ' + (y + 1) + ' 行不是 9 列');
    }
    var side = RED;
    if (parts[1]) {
      var s = parts[1].toLowerCase();
      if (s === 'b' || s === 'black') side = BLACK;
      else if (s === 'w' || s === 'r' || s === 'red') side = RED;
      else throw new Error('FEN 行棋方无效');
    }
    var halfmoveClock = parts[4] !== undefined ? (parseInt(parts[4], 10) || 0) : 0;
    return { board: board, side: side, halfmoveClock: halfmoveClock };
  }

  function toFEN(board, side, opts) {
    opts = opts || {};
    var rows = [];
    for (var y = 0; y < 10; y++) {
      var row = '', empty = 0;
      for (var x = 0; x < 9; x++) {
        var p = board[sq(x, y)];
        if (p === 0) { empty++; continue; }
        if (empty > 0) { row += String(empty); empty = 0; }
        var ch = (p > 0 ? FEN_CHARS[String(typeOf(p))] : FEN_CHARS[String(typeOf(p))]).toUpperCase();
        if (p < 0) ch = ch.toLowerCase();
        row += ch;
      }
      if (empty > 0) row += String(empty);
      rows.push(row);
    }
    return rows.join('/') + ' ' + (side === BLACK ? 'b' : 'w') + ' - - ' +
      (opts.halfmoveClock || 0) + ' ' + (opts.fullmove || 1);
  }

  /* ======================================================================
   * 着法生成（伪合法）
   * ==================================================================== */
  var ORTHO = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  var DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var HORSE_MOVES = [
    [1, 2, 0, 1], [-1, 2, 0, 1], [1, -2, 0, -1], [-1, -2, 0, -1],
    [2, 1, 1, 0], [2, -1, 1, 0], [-2, 1, -1, 0], [-2, -1, -1, 0]
  ];
  var ELEPHANT_MOVES = [[-2, -2], [-2, 2], [2, -2], [2, 2]];

  function genPseudoMoves(board, side) {
    var moves = [];
    for (var from = 0; from < 90; from++) {
      var p = board[from];
      if (p === 0 || (p > 0 ? RED : BLACK) !== side) continue;
      var t = p > 0 ? p : -p;
      var x = from % 9, y = (from / 9) | 0;
      var i, nx, ny, to, q;

      if (t === KING) {
        for (i = 0; i < 4; i++) {
          nx = x + ORTHO[i][0]; ny = y + ORTHO[i][1];
          if (!inPalace(nx, ny, side)) continue;
          q = board[sq(nx, ny)];
          if (q === 0 || (q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, sq(nx, ny)));
        }
        // 飞将：同纵线无子相隔时可“飞”吃对方将帅
        for (var d = -1; d <= 1; d += 2) {
          for (ny = y + d; ny >= 0 && ny <= 9; ny += d) {
            q = board[sq(x, ny)];
            if (q !== 0) {
              if (q === -side * KING) moves.push(encodeMove(from, sq(x, ny)));
              break;
            }
          }
        }
      } else if (t === ADVISOR) {
        for (i = 0; i < 4; i++) {
          nx = x + DIAG[i][0]; ny = y + DIAG[i][1];
          if (!inPalace(nx, ny, side)) continue;
          q = board[sq(nx, ny)];
          if (q === 0 || (q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, sq(nx, ny)));
        }
      } else if (t === ELEPHANT) {
        for (i = 0; i < 4; i++) {
          nx = x + ELEPHANT_MOVES[i][0]; ny = y + ELEPHANT_MOVES[i][1];
          if (!onBoard(nx, ny)) continue;
          if (side === RED ? ny < 5 : ny > 4) continue; // 不可过河
          var ex = x + (ELEPHANT_MOVES[i][0] >> 1), ey = y + (ELEPHANT_MOVES[i][1] >> 1);
          if (board[sq(ex, ey)] !== 0) continue; // 塞象眼
          q = board[sq(nx, ny)];
          if (q === 0 || (q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, sq(nx, ny)));
        }
      } else if (t === HORSE) {
        for (i = 0; i < 8; i++) {
          nx = x + HORSE_MOVES[i][0]; ny = y + HORSE_MOVES[i][1];
          if (!onBoard(nx, ny)) continue;
          var lx = x + HORSE_MOVES[i][2], ly = y + HORSE_MOVES[i][3];
          if (board[sq(lx, ly)] !== 0) continue; // 蹩马腿
          q = board[sq(nx, ny)];
          if (q === 0 || (q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, sq(nx, ny)));
        }
      } else if (t === ROOK) {
        for (i = 0; i < 4; i++) {
          nx = x + ORTHO[i][0]; ny = y + ORTHO[i][1];
          while (onBoard(nx, ny)) {
            to = sq(nx, ny); q = board[to];
            if (q === 0) {
              moves.push(encodeMove(from, to));
            } else {
              if ((q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, to));
              break;
            }
            nx += ORTHO[i][0]; ny += ORTHO[i][1];
          }
        }
      } else if (t === CANNON) {
        for (i = 0; i < 4; i++) {
          nx = x + ORTHO[i][0]; ny = y + ORTHO[i][1];
          var jumped = false;
          while (onBoard(nx, ny)) {
            to = sq(nx, ny); q = board[to];
            if (!jumped) {
              if (q === 0) moves.push(encodeMove(from, to));
              else jumped = true;
            } else if (q !== 0) {
              if ((q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, to));
              break;
            }
            nx += ORTHO[i][0]; ny += ORTHO[i][1];
          }
        }
      } else if (t === PAWN) {
        var fy = y + (side === RED ? -1 : 1);
        if (onBoard(x, fy)) {
          q = board[sq(x, fy)];
          if (q === 0 || (q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, sq(x, fy)));
        }
        var crossed = side === RED ? y <= 4 : y >= 5;
        if (crossed) {
          for (var dx = -1; dx <= 1; dx += 2) {
            nx = x + dx;
            if (!onBoard(nx, y)) continue;
            q = board[sq(nx, y)];
            if (q === 0 || (q > 0 ? RED : BLACK) !== side) moves.push(encodeMove(from, sq(nx, y)));
          }
        }
      }
    }
    return moves;
  }

  /* ======================================================================
   * 攻击判定 / 将军 / 合法性
   * ==================================================================== */
  function isSquareAttacked(board, target, bySide) {
    var x = target % 9, y = (target / 9) | 0;
    var i, nx, ny, q, step, k;

    // 车 / 将帅（飞将、贴身） / 炮
    for (i = 0; i < 4; i++) {
      var dx = ORTHO[i][0], dy = ORTHO[i][1];
      nx = x + dx; ny = y + dy; step = 1;
      while (onBoard(nx, ny)) {
        q = board[sq(nx, ny)];
        if (q !== 0) {
          if (q === bySide * ROOK) return true;
          if (q === bySide * KING) {
            if (dx === 0) return true;        // 同纵线飞将
            if (step === 1) return true;      // 横向贴身
          }
          // 炮：当前子为炮架，继续找下一枚棋子
          var mx = nx + dx, my = ny + dy;
          while (onBoard(mx, my)) {
            var q2 = board[sq(mx, my)];
            if (q2 !== 0) {
              if (q2 === bySide * CANNON) return true;
              break;
            }
            mx += dx; my += dy;
          }
          break;
        }
        nx += dx; ny += dy; step++;
      }
    }

    // 马（反推马的位置与马腿）
    for (i = 0; i < 8; i++) {
      var hx = x + HORSE_MOVES[i][0], hy = y + HORSE_MOVES[i][1];
      if (!onBoard(hx, hy)) continue;
      if (board[sq(hx, hy)] !== bySide * HORSE) continue;
      // 马腿位于马向目标方向、较长轴的第一步
      var hdx = HORSE_MOVES[i][0], hdy = HORSE_MOVES[i][1];
      var legX, legY;
      if (hdx === 2) legX = hx - 1; else if (hdx === -2) legX = hx + 1; else legX = hx;
      if (hdy === 2) legY = hy - 1; else if (hdy === -2) legY = hy + 1; else legY = hy;
      if (board[sq(legX, legY)] === 0) return true;
    }

    // 兵 / 卒
    if (bySide === RED) {
      // 红兵向前为 y 减小：位于目标下方 (x, y+1) 的红兵可攻击目标
      if (y + 1 <= 9 && board[sq(x, y + 1)] === RED * PAWN) return true;
      // 过河红兵（y<=4）可横扫
      if (y <= 4) {
        if (x - 1 >= 0 && board[sq(x - 1, y)] === RED * PAWN) return true;
        if (x + 1 <= 8 && board[sq(x + 1, y)] === RED * PAWN) return true;
      }
    } else {
      if (y - 1 >= 0 && board[sq(x, y - 1)] === BLACK * PAWN) return true;
      if (y >= 5) {
        if (x - 1 >= 0 && board[sq(x - 1, y)] === BLACK * PAWN) return true;
        if (x + 1 <= 8 && board[sq(x + 1, y)] === BLACK * PAWN) return true;
      }
    }

    // 仕 / 士
    for (i = 0; i < 4; i++) {
      nx = x + DIAG[i][0]; ny = y + DIAG[i][1];
      if (onBoard(nx, ny) && board[sq(nx, ny)] === bySide * ADVISOR) return true;
    }
    // 相 / 象
    for (i = 0; i < 4; i++) {
      nx = x + ELEPHANT_MOVES[i][0]; ny = y + ELEPHANT_MOVES[i][1];
      if (!onBoard(nx, ny)) continue;
      if (board[sq(nx, ny)] !== bySide * ELEPHANT) continue;
      var eyeX = x + (ELEPHANT_MOVES[i][0] >> 1), eyeY = y + (ELEPHANT_MOVES[i][1] >> 1);
      if (board[sq(eyeX, eyeY)] === 0) return true;
    }
    return false;
  }

  function findKing(board, side) {
    var target = side * KING;
    for (var i = 0; i < 90; i++) if (board[i] === target) return i;
    return -1;
  }

  function inCheck(board, side) {
    var k = findKing(board, side);
    if (k < 0) return false;
    return isSquareAttacked(board, k, -side);
  }

  function makeRaw(board, m) {
    var from = (m >> 8) & 255, to = m & 255;
    var cap = board[to];
    board[to] = board[from];
    board[from] = 0;
    return cap;
  }
  function unmakeRaw(board, m, cap) {
    var from = (m >> 8) & 255, to = m & 255;
    board[from] = board[to];
    board[to] = cap;
  }

  function generateLegalMoves(board, side) {
    side = side === BLACK ? BLACK : RED;
    var pseudo = genPseudoMoves(board, side), res = [];
    for (var i = 0; i < pseudo.length; i++) {
      var m = pseudo[i];
      var cap = makeRaw(board, m);
      if (!inCheck(board, side)) res.push(m);
      unmakeRaw(board, m, cap);
    }
    return res;
  }

  function isLegalMove(board, side, move) {
    side = side === BLACK ? BLACK : RED;
    var m = normalizeMove(move);
    if (m === null) return false;
    var from = moveFrom(m), to = moveTo(m);
    if (from === to) return false;
    var p = board[from];
    if (p === 0 || (p > 0 ? RED : BLACK) !== side) return false;
    var cap = makeRaw(board, m);
    var ok = !inCheck(board, side);
    unmakeRaw(board, m, cap);
    return ok;
  }

  /* ======================================================================
   * 中文纵线记谱
   * ==================================================================== */
  function fileOf(side, x) { return side === RED ? 9 - x : x + 1; }
  function cnNum(side, n) { return side === RED ? CN_NUM[n] : String(n); }

  function moveToChinese(board, side, move) {
    side = side === BLACK ? BLACK : RED;
    var m = normalizeMove(move);
    if (m === null) return '';
    var from = moveFrom(m), to = moveTo(m);
    var p = board[from];
    if (p === 0 || (p > 0 ? RED : BLACK) !== side) return '';
    var t = typeOf(p);
    var fx = from % 9, fy = (from / 9) | 0, tx = to % 9, ty = (to / 9) | 0;
    var chars = side === RED ? PIECE_NAMES.red : PIECE_NAMES.black;
    var name = chars[t];

    // 同纵线同兵种：前 / 后（三子：前/中/后；四子以上：前/二/三/…/后）
    var same = [];
    for (var y = 0; y <= 9; y++) {
      if (board[sq(fx, y)] === side * t) same.push(y);
    }
    var origin;
    if (same.length >= 2) {
      same.sort(function (a, b) { return side === RED ? a - b : b - a; }); // 前 = 更靠近对方底线
      var idx = same.indexOf(fy);
      var prefix;
      if (same.length === 2) prefix = idx === 0 ? '前' : '后';
      else if (same.length === 3) prefix = idx === 0 ? '前' : (idx === 1 ? '中' : '后');
      else if (idx === 0) prefix = '前';
      else if (idx === same.length - 1) prefix = '后';
      else prefix = CN_NUM[idx + 1];
      origin = prefix + name;
    } else {
      origin = name + cnNum(side, fileOf(side, fx));
    }

    var action, target;
    var forward = side === RED ? (ty < fy) : (ty > fy);
    var straight = (t === ROOK || t === CANNON || t === KING || t === PAWN);
    if (ty === fy) {
      action = '平';
      target = cnNum(side, fileOf(side, tx));
    } else if (forward) {
      action = '進';
      target = straight ? cnNum(side, Math.abs(ty - fy)) : cnNum(side, fileOf(side, tx));
    } else {
      action = '退';
      target = straight ? cnNum(side, Math.abs(ty - fy)) : cnNum(side, fileOf(side, tx));
    }
    return origin + action + target;
  }

  /* ======================================================================
   * Zobrist 哈希
   * ==================================================================== */
  var Z1 = [], Z2 = [], ZS1 = 0, ZS2 = 0;
  (function initZobrist() {
    var s = 0x1a2b3c4d;
    function next() {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17; s >>>= 0;
      s ^= s << 5; s >>>= 0;
      return s >>> 0;
    }
    for (var pi = 0; pi < 15; pi++) {
      Z1.push(new Array(90));
      Z2.push(new Array(90));
      for (var i = 0; i < 90; i++) {
        if (pi === 7) { Z1[pi][i] = 0; Z2[pi][i] = 0; } // 空子编码为 0，不参与哈希
        else { Z1[pi][i] = next(); Z2[pi][i] = next(); }
      }
    }
    ZS1 = next(); ZS2 = next();
    if (ZS1 === 0) ZS1 = 1;
    if (ZS2 === 0) ZS2 = 1;
  })();

  function hashOf(board, side) {
    var h1 = 0, h2 = 0;
    for (var i = 0; i < 90; i++) {
      var p = board[i];
      if (p !== 0) {
        h1 = (h1 ^ Z1[p + 7][i]) >>> 0;
        h2 = (h2 ^ Z2[p + 7][i]) >>> 0;
      }
    }
    if (side === BLACK) { h1 = (h1 ^ ZS1) >>> 0; h2 = (h2 ^ ZS2) >>> 0; }
    return { h1: h1, h2: h2, key: h1 * 65536 + (h2 >>> 16) };
  }
  function hashKey(board, side) { return hashOf(board, side).key; }

  /* ======================================================================
   * 评估函数
   * ==================================================================== */
  // 位置价值表：以红方视角，row 0 = 红方底线（家），row 9 = 黑方底线（敌方）；列 x=0..8。
  // 黑方使用纵向镜像 row = y；红方 row = 9 - y。
  var PST = [];
  PST[KING] = [
    [0, 0, 0, 2, 6, 2, 0, 0, 0],
    [0, 0, 0, 1, 3, 1, 0, 0, 0],
    [0, 0, 0, -3, -1, -3, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0]
  ];
  PST[ADVISOR] = [
    [0, 0, 0, 1, 0, 1, 0, 0, 0],
    [0, 0, 0, 0, 6, 0, 0, 0, 0],
    [0, 0, 0, 2, 0, 2, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0]
  ];
  PST[ELEPHANT] = [
    [0, 0, 2, 0, 0, 0, 2, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [3, 0, 0, 0, 8, 0, 0, 0, 3],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 3, 0, 0, 0, 3, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0]
  ];
  PST[HORSE] = [
    [0, 2, 4, 4, 4, 4, 4, 2, 0],
    [2, 6, 10, 10, 10, 10, 10, 6, 2],
    [4, 10, 14, 16, 16, 16, 14, 10, 4],
    [6, 12, 18, 22, 24, 22, 18, 12, 6],
    [8, 14, 20, 26, 28, 26, 20, 14, 8],
    [8, 14, 20, 26, 28, 26, 20, 14, 8],
    [6, 12, 18, 24, 26, 24, 18, 12, 6],
    [4, 10, 14, 18, 20, 18, 14, 10, 4],
    [0, 4, 8, 10, 12, 10, 8, 4, 0],
    [-4, 0, 4, 4, 6, 4, 4, 0, -4]
  ];
  PST[ROOK] = [
    [-4, 2, 4, 6, 6, 6, 4, 2, -4],
    [2, 8, 10, 12, 12, 12, 10, 8, 2],
    [2, 8, 10, 12, 14, 12, 10, 8, 2],
    [4, 10, 14, 16, 18, 16, 14, 10, 4],
    [6, 12, 16, 20, 22, 20, 16, 12, 6],
    [8, 14, 18, 22, 24, 22, 18, 14, 8],
    [10, 16, 20, 26, 28, 26, 20, 16, 10],
    [10, 18, 22, 28, 30, 28, 22, 18, 10],
    [6, 12, 16, 20, 24, 20, 16, 12, 6],
    [0, 6, 10, 14, 16, 14, 10, 6, 0]
  ];
  PST[CANNON] = [
    [0, 0, 2, 2, 4, 2, 2, 0, 0],
    [0, 2, 4, 4, 4, 4, 4, 2, 0],
    [4, 8, 10, 12, 14, 12, 10, 8, 4],
    [2, 6, 8, 10, 12, 10, 8, 6, 2],
    [2, 6, 10, 12, 14, 12, 10, 6, 2],
    [2, 6, 10, 12, 14, 12, 10, 6, 2],
    [0, 4, 8, 10, 12, 10, 8, 4, 0],
    [-2, 2, 6, 8, 10, 8, 6, 2, -2],
    [-4, 0, 4, 6, 6, 6, 4, 0, -4],
    [-6, -2, 2, 4, 4, 4, 2, -2, -6]
  ];
  PST[PAWN] = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [1, 1, 2, 3, 4, 3, 2, 1, 1],
    [12, 16, 20, 24, 28, 24, 20, 16, 12],
    [18, 26, 34, 42, 48, 42, 34, 26, 18],
    [24, 34, 44, 54, 60, 54, 44, 34, 24],
    [28, 38, 48, 56, 60, 56, 48, 38, 28],
    [20, 30, 38, 44, 48, 44, 38, 30, 20]
  ];

  function evaluateRaw(board) {
    var score = 0;
    var attMatRed = 0, attMatBlack = 0; // 进攻子力总值：车马炮兵
    var i, p, t, s;
    for (i = 0; i < 90; i++) {
      p = board[i];
      if (p === 0) continue;
      t = p > 0 ? p : -p;
      if (t === ROOK || t === HORSE || t === CANNON || t === PAWN) {
        if (p > 0) attMatRed += BASE[t]; else attMatBlack += BASE[t];
      }
    }
    for (i = 0; i < 90; i++) {
      p = board[i];
      if (p === 0) continue;
      s = p > 0 ? RED : BLACK;
      t = p > 0 ? p : -p;
      var x = i % 9, y = (i / 9) | 0;
      var r = s === RED ? 9 - y : y;
      var v = BASE[t] + PST[t][r][x];
      var enemyAtt = s === RED ? attMatBlack : attMatRed;
      if (t === PAWN) {
        // 过河兵 180，未过河兵 90
        if ((s === RED && y <= 4) || (s === BLACK && y >= 5)) v += PAWN_CROSS_BONUS;
      } else if (t === ADVISOR || t === ELEPHANT) {
        if (enemyAtt === 0) {
          // 残局微调：对方已无进攻子力，士象无力助胜，价值大幅下调
          v = 70 + (PST[t][r][x] >> 1);
        } else if (enemyAtt >= 1200) {
          // 士象护宫：对方重子尚在时，留守士象更有价值
          v += t === ADVISOR ? 12 : 8;
        }
      }
      score += s === RED ? v : -v;
    }
    return score;
  }

  function evaluate(board, side) {
    var raw = evaluateRaw(board);
    return side === BLACK ? -raw : raw;
  }

  /* ======================================================================
   * 开局库（UCCI 着法序列 -> 应手，前 3–5 回合经典变化）
   * ==================================================================== */
  var BOOK = {};
  (function buildBook() {
    function addLine(str) {
      var moves = str.trim().split(/\s+/);
      var prefix = [];
      for (var i = 0; i < moves.length; i++) {
        var key = prefix.join(' ');
        if (!BOOK[key]) BOOK[key] = [];
        if (BOOK[key].indexOf(moves[i]) < 0) BOOK[key].push(moves[i]);
        prefix.push(moves[i]);
      }
    }
    // 1. 中炮对屏风马（直车对直车 · 车二进六 · 平炮兑车）
    addLine('h2e2 h9g7 h0g2 b9c7 i0h0 i9h9 g3g4 g6g5 h0h6 h7i7');
    // 1b. 中炮对屏风马（先挺七兵）
    addLine('h2e2 h9g7 h0g2 b9c7 c3c4 g6g5 i0h0 i9h9 h0h6 h7i7');
    // 2. 中炮对反宫马（士角炮）
    addLine('h2e2 h7f7 h0g2 h9g7 i0h0 b9c7 c3c4 d9e8 h0h6 g6g5');
    // 3. 中炮对飞象（柔招）
    addLine('h2e2 h9g7 h0g2 g9e7 i0h0 i9h9 g3g4 c6c5');
    // 4. 左中炮（炮八平五）对右屏风马
    addLine('b2e2 b9c7 b0c2 h9g7 a0b0 i9h9 g3g4 g6g5 b0b6 h7i7');
    // 5. 飞相局对中炮（左右对称）
    addLine('g0e2 b7e7 h0g2 h9g7 i0h0 i9h9 g3g4 g6g5');
    addLine('c0e2 h7e7 b0c2 b9c7 a0b0 a9b9 c3c4 c6c5');
    // 6. 仙人指路（兵七进一 / 兵三进一）
    addLine('c3c4 g6g5 h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 h0h6 h7i7');
    addLine('c3c4 b7c7 h2e2 h9g7 h0g2 i9h9 i0h0 c6c5');
    addLine('g3g4 c6c5 h2e2 h9g7 i0h0 i9h9 h0h6 h7i7');
    // 7. 过宫炮（左右对称）
    addLine('h2d2 h9g7 h0g2 i9h9 i0h0 b9c7 g3g4 g6g5');
    addLine('b2f2 h9g7 b0c2 b9c7 a0b0 i9h9 c3c4 g6g5');
  })();

  function lookupBook(history, legalMoves, rand) {
    if (!Array.isArray(history)) return 0;
    var seq = [];
    for (var i = 0; i < history.length; i++) {
      var h = history[i];
      if (typeof h === 'string') seq.push(h.trim().toLowerCase());
      else {
        var u = moveToUCCI(h);
        if (!u) return 0;
        seq.push(u);
      }
    }
    var list = BOOK[seq.join(' ')];
    if (!list || !list.length) return 0;
    var candidates = [];
    for (var k = 0; k < list.length; k++) {
      var m = parseUCCI(list[k]);
      if (m !== null && legalMoves.indexOf(m) >= 0) candidates.push(m);
    }
    if (!candidates.length) return 0;
    return candidates[Math.floor(rand() * candidates.length) % candidates.length];
  }

  /* ======================================================================
   * 搜索引擎：Negamax + Alpha-Beta + 迭代加深 + 静态搜索 + 置换表
   * ==================================================================== */
  var S = null; // 当前搜索上下文（单线程串行调用）

  function nowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    return Date.now();
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var TT_EXACT = 1, TT_LOWER = 2, TT_UPPER = 3;
  var TT_MAX = 300000;

  function curKey() { return S.h1 * 65536 + (S.h2 >>> 16); }

  function makeSearch(m) {
    var from = (m >> 8) & 255, to = m & 255;
    var moved = S.board[from], cap = S.board[to];
    S.h1 = (S.h1 ^ Z1[moved + 7][from] ^ Z1[moved + 7][to] ^ Z1[cap + 7][to] ^ ZS1) >>> 0;
    S.h2 = (S.h2 ^ Z2[moved + 7][from] ^ Z2[moved + 7][to] ^ Z2[cap + 7][to] ^ ZS2) >>> 0;
    S.board[to] = moved;
    S.board[from] = 0;
    S.side = -S.side;
    return cap;
  }
  function unmakeSearch(m, cap) {
    var from = (m >> 8) & 255, to = m & 255;
    var moved = S.board[to];
    S.h1 = (S.h1 ^ Z1[moved + 7][from] ^ Z1[moved + 7][to] ^ Z1[cap + 7][to] ^ ZS1) >>> 0;
    S.h2 = (S.h2 ^ Z2[moved + 7][from] ^ Z2[moved + 7][to] ^ Z2[cap + 7][to] ^ ZS2) >>> 0;
    S.board[from] = moved;
    S.board[to] = cap;
    S.side = -S.side;
  }

  function timeUp() {
    if (S.stopped) return true;
    if ((S.nodes & 511) === 0 && nowMs() - S.start > S.timeLimit) {
      S.stopped = true;
      return true;
    }
    return false;
  }

  function moveOrderScore(m, ttMove, ply) {
    if (m === ttMove) return 10000000;
    var from = (m >> 8) & 255, to = m & 255;
    var victim = S.board[to];
    if (victim !== 0) {
      // MVV-LVA：优先大吃小
      return 2000000 + BASE[typeOf(victim)] * 16 - BASE[typeOf(S.board[from])];
    }
    var kl = S.killers[ply];
    if (kl) {
      if (m === kl[0]) return 1500000;
      if (m === kl[1]) return 1400000;
    }
    var h = S.history[from * 90 + to];
    return h > 1200000 ? 1200000 : h;
  }

  // 将着法数组原地按启发分数降序排列（打包为 Number 以避免对象分配）
  function orderMoves(moves, ttMove, ply) {
    var n = moves.length;
    if (n < 2) return moves;
    var arr = new Array(n);
    for (var i = 0; i < n; i++) {
      var m = moves[i];
      arr[i] = moveOrderScore(m, ttMove, ply) * 32768 + m;
    }
    arr.sort(function (a, b) { return b - a; });
    for (i = 0; i < n; i++) moves[i] = arr[i] % 32768;
    return moves;
  }

  function ttStore(key, depth, score, flag, move, ply) {
    if (!S.useTT) return;
    var norm = score;
    if (score > MATE_BOUND) norm = score + ply;
    else if (score < -MATE_BOUND) norm = score - ply;
    var e = S.tt.get(key);
    if (!e && S.tt.size >= TT_MAX) return;
    if (e && e.depth > depth + 2) return; // 保留更深的搜索结果
    S.tt.set(key, { depth: depth, score: norm, flag: flag, move: move });
  }

  function negamax(depth, alpha, beta, ply) {
    if (timeUp()) return 0;
    S.nodes++;
    var key = curKey();
    if (ply > 0) {
      var rc = S.pathCounts.get(key) || 0;
      if (rc >= 3) return 0; // 三次重复局面判和
    }
    if (depth <= 0) return quiescence(alpha, beta, ply, 0);

    var ttMove = 0, origAlpha = alpha;
    if (S.useTT) {
      var e = S.tt.get(key);
      if (e) {
        ttMove = e.move;
        if (e.depth >= depth) {
          var ts = e.score;
          if (ts > MATE_BOUND) ts -= ply;
          else if (ts < -MATE_BOUND) ts += ply;
          if (e.flag === TT_EXACT) return ts;
          if (e.flag === TT_LOWER && ts >= beta) return ts;
          if (e.flag === TT_UPPER && ts <= alpha) return ts;
        }
      }
    }

    var moves = genPseudoMoves(S.board, S.side);
    orderMoves(moves, ttMove, ply);
    var best = -INF, bestMove = 0, legal = 0;

    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      var cap = makeSearch(m);
      if (inCheck(S.board, -S.side)) { unmakeSearch(m, cap); continue; }
      legal++;
      var ck = curKey();
      S.pathCounts.set(ck, (S.pathCounts.get(ck) || 0) + 1);
      var score = -negamax(depth - 1, -beta, -alpha, ply + 1);
      var cnt = S.pathCounts.get(ck) - 1;
      if (cnt <= 0) S.pathCounts.delete(ck); else S.pathCounts.set(ck, cnt);
      unmakeSearch(m, cap);
      if (S.stopped) return 0;

      if (score > best) {
        best = score;
        bestMove = m;
      }
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          if (cap === 0) {
            var kl = S.killers[ply];
            if (kl[0] !== m) { kl[1] = kl[0]; kl[0] = m; }
            var hIdx = ((m >> 8) & 255) * 90 + (m & 255);
            var hv = S.history[hIdx] + depth * depth;
            S.history[hIdx] = hv > 1000000 ? 1000000 : hv;
          }
          break;
        }
      }
    }

    if (legal === 0) return -MATE + ply; // 将死或困毙，均判负
    var flag = best <= origAlpha ? TT_UPPER : (best >= beta ? TT_LOWER : TT_EXACT);
    ttStore(key, depth, best, flag, bestMove, ply);
    return best;
  }

  function quiescence(alpha, beta, ply, qply) {
    if (timeUp()) return 0;
    S.nodes++;
    var key = curKey();
    if (ply > 0) {
      var rc = S.pathCounts.get(key) || 0;
      if (rc >= 3) return 0;
    }
    if (!S.useQ) return evaluate(S.board, S.side);
    if (qply >= S.qMaxPly) return evaluate(S.board, S.side);

    var inChk = inCheck(S.board, S.side);
    var best;
    if (!inChk) {
      best = evaluate(S.board, S.side); // stand pat
      if (best >= beta) return best;
      if (best > alpha) alpha = best;
      if (qply >= S.qMaxPly) return best;
    } else {
      best = -INF;
    }

    var pseudo = genPseudoMoves(S.board, S.side);
    var moves = [];
    for (var i = 0; i < pseudo.length; i++) {
      if (inChk || S.board[pseudo[i] & 255] !== 0) moves.push(pseudo[i]);
    }
    orderMoves(moves, 0, Math.min(ply, MAX_PLY - 1));
    var legal = 0;

    for (i = 0; i < moves.length; i++) {
      var m = moves[i];
      var cap = makeSearch(m);
      if (inCheck(S.board, -S.side)) { unmakeSearch(m, cap); continue; }
      legal++;
      var ck = curKey();
      S.pathCounts.set(ck, (S.pathCounts.get(ck) || 0) + 1);
      var score = -quiescence(-beta, -alpha, ply + 1, qply + 1);
      var cnt = S.pathCounts.get(ck) - 1;
      if (cnt <= 0) S.pathCounts.delete(ck); else S.pathCounts.set(ck, cnt);
      unmakeSearch(m, cap);
      if (S.stopped) return 0;

      if (score > best) best = score;
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) break;
      }
    }
    if (inChk && legal === 0) return -MATE + ply;
    return best;
  }

  function mateInFromScore(score) {
    if (score > MATE_BOUND) return Math.ceil((MATE - score) / 2);
    if (score < -MATE_BOUND) return -Math.ceil((MATE + score) / 2);
    return 0;
  }

  function findBestMove(board, side, difficulty, options) {
    options = options || {};
    if (!board || board.length !== 90) throw new Error('findBestMove: 棋盘长度必须为 90');
    side = side === BLACK ? BLACK : RED;
    var base = DIFFICULTIES[difficulty] || DIFFICULTIES.casual;
    var cfg = {
      key: base.key,
      depth: options.maxDepth !== undefined ? Math.max(1, options.maxDepth | 0) : base.depth,
      timeMs: options.timeLimitMs !== undefined ? Math.max(1, +options.timeLimitMs) : base.timeMs,
      book: options.useBook !== undefined ? !!options.useBook : base.book,
      quiescence: options.quiescence !== undefined ? !!options.quiescence : base.quiescence,
      qMaxPly: options.qMaxPly !== undefined ? Math.max(0, options.qMaxPly | 0) : base.qMaxPly,
      noise: options.noise !== undefined ? Math.max(0, +options.noise) : base.noise
    };
    var seed = options.seed !== undefined ? (options.seed >>> 0) : ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    var rand = mulberry32(seed);
    var t0 = nowMs();

    var legal = generateLegalMoves(board, side);
    if (!legal.length) {
      return {
        legal: false, move: 0, from: -1, to: -1, piece: 0, captured: 0,
        score: -MATE, depth: 0, nodes: 0, timeMs: 0, book: false, mateIn: 0,
        difficulty: cfg.key, reason: 'no-legal-move'
      };
    }

    // 开局库（中高难度）
    if (cfg.book && Array.isArray(options.history)) {
      var bm = lookupBook(options.history, legal, rand);
      if (bm) {
        return {
          legal: true, move: bm, from: moveFrom(bm), to: moveTo(bm),
          piece: board[moveFrom(bm)], captured: board[moveTo(bm)],
          score: 0, depth: 0, nodes: 0, timeMs: Math.round(nowMs() - t0),
          book: true, mateIn: 0, difficulty: cfg.key, seed: seed
        };
      }
    }

    var hash = hashOf(board, side);
    var killers = [];
    for (var k = 0; k < MAX_PLY; k++) killers.push([0, 0]);
    S = {
      board: board.slice(), side: side, h1: hash.h1, h2: hash.h2,
      tt: new Map(), killers: killers, history: new Int32Array(8100),
      nodes: 0, start: t0, timeLimit: Infinity, stopped: false,
      pathCounts: new Map(),
      useTT: true, useQ: cfg.quiescence, qMaxPly: cfg.qMaxPly, noise: cfg.noise
    };

    var rootKey = curKey();
    if (Array.isArray(options.repetitionKeys) && options.repetitionKeys.length) {
      for (var rk = 0; rk < options.repetitionKeys.length; rk++) {
        var rkey = options.repetitionKeys[rk];
        S.pathCounts.set(rkey, (S.pathCounts.get(rkey) || 0) + 1);
      }
      if (!S.pathCounts.has(rootKey)) S.pathCounts.set(rootKey, 1);
    } else {
      S.pathCounts.set(rootKey, 1);
    }

    // 根节点初始排序：吃子优先
    var rootMoves = legal.slice();
    orderMoves(rootMoves, 0, 0);
    var rootScores = new Array(rootMoves.length);
    for (var z = 0; z < rootMoves.length; z++) rootScores[z] = 0;

    var bestMove = rootMoves[0], bestRawScore = 0, completedDepth = 0;
    var lastMoves = null, lastScores = null;
    var rootNoise = S.noise > 0;

    for (var depth = 1; depth <= cfg.depth; depth++) {
      // 第一层不允许被时间中断，保证总有可用结果
      S.timeLimit = depth === 1 ? Infinity : cfg.timeMs;
      var alpha = -INF;
      var iterBest = 0, iterBestScore = -INF;
      var iterScores = new Array(rootMoves.length);
      var aborted = false;

      for (var i = 0; i < rootMoves.length; i++) {
        var m = rootMoves[i];
        var cap = makeSearch(m);
        var ck = curKey();
        S.pathCounts.set(ck, (S.pathCounts.get(ck) || 0) + 1);
        // 低难度需要全部根着法的准确分以便施加噪声；中高难度使用根窗口剪枝
        var score = rootNoise
          ? -negamax(depth - 1, -INF, INF, 1)
          : -negamax(depth - 1, -INF, -alpha, 1);
        var cnt = S.pathCounts.get(ck) - 1;
        if (cnt <= 0) S.pathCounts.delete(ck); else S.pathCounts.set(ck, cnt);
        unmakeSearch(m, cap);
        if (S.stopped) { aborted = true; break; }

        iterScores[i] = score;
        if (score > iterBestScore) { iterBestScore = score; iterBest = m; }
        if (score > alpha) alpha = score;
      }

      if (!aborted && iterBest) {
        completedDepth = depth;
        bestMove = iterBest;
        bestRawScore = iterBestScore;
        lastMoves = rootMoves.slice();
        lastScores = iterScores.slice();
        // 下一轮迭代：按本轮得分重排根着法
        var packed = new Array(rootMoves.length);
        for (i = 0; i < rootMoves.length; i++) {
          var ps = iterScores[i];
          packed[i] = { s: ps, m: rootMoves[i] };
        }
        packed.sort(function (a, b) { return b.s - a.s; });
        for (i = 0; i < rootMoves.length; i++) rootMoves[i] = packed[i].m;
        if (Math.abs(iterBestScore) > MATE_BOUND) break; // 已找到必杀/必败
      }
      if (S.stopped) break;
      if (depth < cfg.depth && nowMs() - S.start >= cfg.timeMs) break;
    }

    var chosen = bestMove, chosenScore = bestRawScore;
    if (rootNoise && lastMoves) {
      // 评估噪声：在根着法得分上叠加均匀随机扰动，模拟低段棋手偶尔漏算
      var noisyBest = -Infinity, noisyIdx = 0;
      for (var j = 0; j < lastMoves.length; j++) {
        var raw = lastScores[j];
        var noisy = raw + (Math.abs(raw) > MATE_BOUND ? 0 : (rand() * 2 - 1) * cfg.noise);
        lastScores[j] = noisy;
        if (noisy > noisyBest) { noisyBest = noisy; noisyIdx = j; }
      }
      chosen = lastMoves[noisyIdx];
      chosenScore = lastScores[noisyIdx];
    }

    var elapsed = nowMs() - t0;
    var result = {
      legal: true,
      move: chosen,
      from: moveFrom(chosen),
      to: moveTo(chosen),
      piece: board[moveFrom(chosen)],
      captured: board[moveTo(chosen)],
      score: Math.round(chosenScore),
      depth: completedDepth,
      nodes: S.nodes,
      timeMs: Math.round(elapsed * 10) / 10,
      book: false,
      mateIn: mateInFromScore(chosenScore),
      difficulty: cfg.key,
      seed: seed
    };
    return result;
  }

  /* ======================================================================
   * 对局状态：终局 / 和棋 / 悔棋 / 记谱
   * ==================================================================== */
  function hasAttackingMaterial(board, side) {
    for (var i = 0; i < 90; i++) {
      var p = board[i];
      if (p > 0 ? side === RED : side === BLACK) {
        var t = p > 0 ? p : -p;
        if (t === ROOK || t === HORSE || t === CANNON || t === PAWN) return true;
      }
    }
    return false;
  }
  function insufficientMaterial(board) {
    return !hasAttackingMaterial(board, RED) && !hasAttackingMaterial(board, BLACK);
  }

  var DRAW_REASON_TEXT = {
    'natural-limit': '自然限着 · 六十回合无吃子，握手言和',
    'repetition': '三次重复局面，依例判和',
    'insufficient': '双方均无进攻子力，依例判和'
  };

  function createGame(options) {
    options = options || {};
    var board, side, halfmoveClock = 0;
    if (options.fen) {
      var parsed = parseFEN(options.fen);
      board = parsed.board; side = parsed.side;
      halfmoveClock = options.halfmoveClock !== undefined ? options.halfmoveClock : parsed.halfmoveClock;
    } else {
      board = initialBoard(); side = RED;
    }
    var history = [];
    var positionCounts = {};
    var initialKey = hashKey(board, side);
    positionCounts[initialKey] = 1;
    var statusCache = null;

    function reset(fen) {
      // 就地重置（保持对象引用不变）
      var p = fen ? parseFEN(fen) : { board: initialBoard(), side: RED, halfmoveClock: 0 };
      for (var i = 0; i < 90; i++) board[i] = p.board[i];
      side = p.side;
      halfmoveClock = fen && options.halfmoveClock !== undefined ? options.halfmoveClock : (p.halfmoveClock || 0);
      history.length = 0;
      positionCounts = {};
      initialKey = hashKey(board, side);
      positionCounts[initialKey] = 1;
      statusCache = null;
    }

    function makeMove(move) {
      var m = normalizeMove(move);
      if (m === null) return null;
      var from = moveFrom(m), to = moveTo(m);
      if (from === to) return null;
      var p = board[from];
      if (p === 0 || (p > 0 ? RED : BLACK) !== side) return null;
      // 规则校验：走完后己方不得被将军，且不得形成将帅照面（inCheck 已含飞将判定）
      var testCap = makeRaw(board, m);
      var illegal = inCheck(board, side);
      unmakeRaw(board, m, testCap);
      if (illegal) return null;

      var mover = side;
      var captured = board[to];
      var notation = moveToChinese(board, mover, m);
      var keyBefore = hashKey(board, mover);
      var halfBefore = halfmoveClock;
      makeRaw(board, m);
      side = -side;
      halfmoveClock = captured !== 0 ? 0 : halfmoveClock + 1;
      var keyAfter = hashKey(board, side);
      positionCounts[keyAfter] = (positionCounts[keyAfter] || 0) + 1;
      var rec = {
        move: m, from: from, to: to, piece: p, captured: captured, side: mover,
        notation: notation, gaveCheck: inCheck(board, side),
        keyBefore: keyBefore, keyAfter: keyAfter,
        halfmoveBefore: halfBefore, halfmoveAfter: halfmoveClock
      };
      history.push(rec);
      statusCache = null;
      return rec;
    }

    function undo() {
      var rec = history.pop();
      if (!rec) return null;
      var c = (positionCounts[rec.keyAfter] || 1) - 1;
      if (c <= 0) delete positionCounts[rec.keyAfter]; else positionCounts[rec.keyAfter] = c;
      board[rec.from] = rec.piece;
      board[rec.to] = rec.captured;
      side = rec.side;
      halfmoveClock = rec.halfmoveBefore;
      statusCache = null;
      return rec;
    }

    function getStatus() {
      if (statusCache) return statusCache;
      var check = inCheck(board, side);
      var legal = generateLegalMoves(board, side);
      var st;
      if (legal.length === 0) {
        st = {
          over: true, winner: -side, reason: check ? 'checkmate' : 'stalemate',
          check: check, legalCount: 0, loser: side, sideToMove: side
        };
      } else if (halfmoveClock >= 120) {
        st = { over: true, winner: 0, reason: 'natural-limit', check: check, legalCount: legal.length, sideToMove: side };
      } else {
        var key = hashKey(board, side);
        var rc = positionCounts[key] || 1;
        if (rc >= 3) {
          st = { over: true, winner: 0, reason: 'repetition', check: check, legalCount: legal.length, sideToMove: side, repetitions: rc };
        } else if (insufficientMaterial(board)) {
          st = { over: true, winner: 0, reason: 'insufficient', check: check, legalCount: legal.length, sideToMove: side };
        } else {
          st = { over: false, winner: null, reason: check ? 'check' : 'normal', check: check, legalCount: legal.length, sideToMove: side };
        }
      }
      statusCache = st;
      return st;
    }

    return {
      board: board,
      history: history,
      get side() { return side; },
      get halfmoveClock() { return halfmoveClock; },
      get turnNumber() { return Math.floor(history.length / 2) + 1; },
      legalMoves: function () { return generateLegalMoves(board, side); },
      inCheck: function (s) { return inCheck(board, s === undefined ? side : s); },
      isLegal: function (move) { return isLegalMove(board, side, move); },
      makeMove: makeMove,
      undo: undo,
      reset: reset,
      status: getStatus,
      notationOf: function (move) { return moveToChinese(board, side, move); },
      fen: function () { return toFEN(board, side, { halfmoveClock: halfmoveClock, fullmove: Math.floor(history.length / 2) + 1 }); },
      repetitionKeys: function () {
        var arr = [];
        for (var k in positionCounts) {
          if (!Object.prototype.hasOwnProperty.call(positionCounts, k)) continue;
          var n = positionCounts[k];
          for (var i = 0; i < n; i++) arr.push(Number(k));
        }
        return arr;
      },
      repetitionCounts: function () {
        var out = {};
        for (var k in positionCounts) if (Object.prototype.hasOwnProperty.call(positionCounts, k)) out[k] = positionCounts[k];
        return out;
      }
    };
  }

  /* ======================================================================
   * Worker 消息处理
   * ==================================================================== */
  function handleWorkerMessage(data) {
    if (!data || data.type !== 'search') return null;
    try {
      var result = findBestMove(data.board, data.side, data.difficulty, data.options || {});
      return { id: data.id, ok: true, result: result };
    } catch (err) {
      return { id: data.id, ok: false, error: String((err && err.message) || err) };
    }
  }

  /* ======================================================================
   * 导出
   * ==================================================================== */
  return {
    RED: RED, BLACK: BLACK,
    KING: KING, ADVISOR: ADVISOR, ELEPHANT: ELEPHANT, HORSE: HORSE, ROOK: ROOK, CANNON: CANNON, PAWN: PAWN,
    MATE: MATE, MATE_BOUND: MATE_BOUND,
    PIECE_NAMES: PIECE_NAMES,
    DIFFICULTIES: DIFFICULTIES,
    DRAW_REASON_TEXT: DRAW_REASON_TEXT,
    INITIAL_BOARD: INITIAL_BOARD,
    INITIAL_FEN: INITIAL_FEN,
    BASE_VALUES: BASE,
    PST: PST,
    BOOK: BOOK,
    initialBoard: initialBoard,
    parseFEN: parseFEN,
    toFEN: toFEN,
    sq: sq, sqX: sqX, sqY: sqY,
    encodeMove: encodeMove, normalizeMove: normalizeMove,
    moveFrom: moveFrom, moveTo: moveTo,
    moveToUCCI: moveToUCCI, parseUCCI: parseUCCI,
    generatePseudoMoves: genPseudoMoves,
    generateLegalMoves: generateLegalMoves,
    isLegalMove: isLegalMove,
    isSquareAttacked: isSquareAttacked,
    inCheck: inCheck,
    moveToChinese: moveToChinese,
    evaluate: evaluate,
    createGame: createGame,
    findBestMove: findBestMove,
    handleWorkerMessage: handleWorkerMessage
  };
}

/* --------------------------------------------------------------------------
 * 兼容层：Node.js / 浏览器全局 / Worker
 * ------------------------------------------------------------------------ */
(function (root) {
  'use strict';
  var engine = XiangqiEngineFactory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = engine;
  }
  if (typeof window !== 'undefined') {
    window.XiangqiEngine = engine;
    window.XiangqiEngineFactory = XiangqiEngineFactory;
  }
  if (typeof root !== 'undefined' && root) {
    root.XiangqiEngineFactory = XiangqiEngineFactory;
    if (typeof root.importScripts === 'function' && typeof root.document === 'undefined') {
      try { root.XiangqiEngine = engine; } catch (e) { /* ignore */ }
      root.onmessage = function (e) {
        var res = engine.handleWorkerMessage(e.data);
        if (res) root.postMessage(res);
      };
    }
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
