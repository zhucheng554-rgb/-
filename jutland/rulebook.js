/* ============================================================================
 * 困兽犹斗 · 日德兰海战 1916 — 内置官方完整规则书 (rulebook.js)
 * 忠实收录原版《困兽犹斗：日德兰海战》（MINI WAR.007 · 翁烨 / 千伏工作室）
 * 第 1.0 至 10.5 章完整条款、官方图解战例、全舰队逐阶名录与电子版操作指南
 * ========================================================================== */
(function () {
  'use strict';

  /* ---- Crisp Inline SVG Tactical Diagrams (100% offline) ---- */
  var SVG_COUNTER_ANATOMY = '' +
    '<div class="rb-figure">' +
    '<svg viewBox="0 0 430 190" class="rb-svg" role="img" aria-label="海战舰模单位与标牌图解">' +
      '<defs><marker id="rbArr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="#8b621c"/></marker></defs>' +
      /* Circular tactical naval medallion */
      '<circle cx="215" cy="94" r="52" fill="#172434" stroke="#deb860" stroke-width="2.6"/>' +
      '<circle cx="215" cy="94" r="45" fill="none" stroke="rgba(255,232,170,0.32)" stroke-width="1"/>' +
      /* Wake behind stern (SW) & rotated top-down battleship hull pointing NE (dir 2) */
      '<g transform="translate(215,94) rotate(-30)">' +
        '<path d="M-24,-6 L-64,-20 M-24,6 L-64,20" stroke="rgba(180,224,255,0.55)" stroke-width="2" fill="none"/>' +
        '<path d="M-46,0 Q-28,-13 0,-13 Q30,-13 52,0 Q30,13 0,13 Q-28,13 -46,0 Z" fill="#9da9b5" stroke="#eef4fa" stroke-width="1.2"/>' +
        '<rect x="-26" y="-8" width="52" height="16" rx="4" fill="#c7ab7c" opacity="0.88"/>' +
        '<circle cx="-22" cy="0" r="5.5" fill="#52606e" stroke="#222a33" stroke-width="1"/>' +
        '<circle cx="24" cy="0" r="5.5" fill="#52606e" stroke="#222a33" stroke-width="1"/>' +
        '<rect x="-7" y="-6.5" width="14" height="13" rx="2" fill="#465361"/>' +
        '<line x1="28" y1="-2" x2="41" y2="-2" stroke="#2a333d" stroke-width="1.6"/>' +
        '<line x1="28" y1="2" x2="41" y2="2" stroke="#2a333d" stroke-width="1.6"/>' +
      '</g>' +
      /* Directional bow chevron pointing NE (at -30 deg outside rim) */
      '<g transform="translate(215,94) rotate(-30)">' +
        '<polygon points="73,0 56,-10 61,0 56,10" fill="#f6d67e" stroke="#362406" stroke-width="1.4"/>' +
      '</g>' +
      /* Top segmented remaining-strength bar (3/4 alive + 1 damaged hollow socket) */
      '<rect x="176" y="31" width="78" height="18" rx="4" fill="#0d141e" stroke="#e4c26c" stroke-width="1.4"/>' +
      '<rect x="183" y="35.5" width="13" height="9" fill="#ffd862" stroke="#fff4cc" stroke-width="0.8"/>' +
      '<rect x="200" y="35.5" width="13" height="9" fill="#ffd862" stroke="#fff4cc" stroke-width="0.8"/>' +
      '<rect x="217" y="35.5" width="13" height="9" fill="#ffd862" stroke="#fff4cc" stroke-width="0.8"/>' +
      '<rect x="234" y="35.5" width="13" height="9" fill="#18202c" stroke="rgba(255,255,255,0.45)" stroke-width="0.9"/>' +
      /* Status badge top-left */
      '<rect x="155" y="56" width="20" height="20" rx="3" fill="#ebb03c" stroke="#2a1600" stroke-width="1.2"/>' +
      '<text x="165" y="70" text-anchor="middle" font-size="11.5" font-weight="900" fill="#211200">压</text>' +
      /* Bottom tactical nameplate plaque */
      '<rect x="166" y="135" width="98" height="22" rx="4" fill="#0f1722" stroke="#e4c26c" stroke-width="1.4"/>' +
      '<text x="215" y="150" text-anchor="middle" font-size="12" font-weight="900" fill="#fce29d">吕佐夫 4-4-3</text>' +
      /* Callout arrows */
      '<g stroke="#8b621c" stroke-width="1.3" fill="none">' +
        '<path d="M128,40 L172,40" marker-end="url(#rbArr)"/>' +
        '<path d="M128,66 L151,66" marker-end="url(#rbArr)"/>' +
        '<path d="M128,146 L162,146" marker-end="url(#rbArr)"/>' +
        '<path d="M304,54 L283,56" marker-end="url(#rbArr)"/>' +
        '<path d="M304,96 L270,96" marker-end="url(#rbArr)"/>' +
        '<path d="M304,146 L268,146" marker-end="url(#rbArr)"/>' +
      '</g>' +
      '<g font-size="11" font-weight="700" fill="#2c2012">' +
        '<text x="122" y="38" text-anchor="end">剩余兵力格 (3/4)</text>' +
        '<text x="122" y="51" text-anchor="end" font-size="9.5" fill="#6b5638">实心=剩余 / 空框=已损</text>' +
        '<text x="122" y="70" text-anchor="end">状态角标 (压/乱/援)</text>' +
        '<text x="122" y="144" text-anchor="end">舰名与有效数值</text>' +
        '<text x="122" y="157" text-anchor="end" font-size="9.5" fill="#6b5638">格式：攻 - 防 - 主移</text>' +
        '<text x="310" y="52">舰艏朝向箭头 (1–6)</text>' +
        '<text x="310" y="65" font-size="9.5" fill="#6b5638">船体同步朝向航行</text>' +
        '<text x="310" y="94">俯视战舰与阵营圈</text>' +
        '<text x="310" y="107" font-size="9.5" fill="#6b5638">德金钢 / 英绯红</text>' +
        '<text x="310" y="144">点击查看完整档案</text>' +
        '<text x="310" y="157" font-size="9.5" fill="#6b5638">仅剩 1 实力亮红警示</text>' +
      '</g>' +
    '</svg>' +
    '<div class="rb-figcap">图 2.1 · 舰模单位读法：上方兵力条实时展示敌我双方剩余/已损实力（实心块为剩余，空框为受损，残血 1 点亮红警示）；船体与外部箭头指示舰艏朝向；下方铭牌实时显示有效「攻-防-主移」。</div>' +
    '</div>';

  var SVG_FIRING_ARCS = '' +
    '<div class="rb-figure">' +
    '<svg viewBox="0 0 380 185" class="rb-svg" role="img" aria-label="舰首舰尾与舷侧射界图解">' +
      /* Center hex + 6 ring hexes (flat-top orientation, bow facing North=up) */
      '<g transform="translate(190,94)">' +
        /* Bow sector cone (North) */
        '<path d="M0,0 L-52,-88 L52,-88 Z" fill="rgba(196,48,40,0.22)" stroke="#b82e26" stroke-width="1.4" stroke-dasharray="4 3"/>' +
        /* Stern sector cone (South) */
        '<path d="M0,0 L-52,88 L52,88 Z" fill="rgba(196,48,40,0.22)" stroke="#b82e26" stroke-width="1.4" stroke-dasharray="4 3"/>' +
        /* Broadside left & right */
        '<path d="M0,0 L-135,-78 L-135,78 Z" fill="rgba(42,126,184,0.16)" stroke="#2c6f9e" stroke-width="1.2"/>' +
        '<path d="M0,0 L135,-78 L135,78 Z" fill="rgba(42,126,184,0.16)" stroke="#2c6f9e" stroke-width="1.2"/>' +
        /* Center hex outline */
        '<polygon points="28,0 14,24 -14,24 -28,0 -14,-24 14,-24" fill="#233040" stroke="#c89e46" stroke-width="2"/>' +
        /* Ship arrow pointing North */
        '<polygon points="0,-16 8,8 0,3 -8,8" fill="#f5d57e"/>' +
        '<text x="0" y="-58" text-anchor="middle" font-size="12" font-weight="900" fill="#9c221b">舰首射界</text>' +
        '<text x="0" y="-44" text-anchor="middle" font-size="10" font-weight="700" fill="#9c221b">攻击力 ÷2（含正前方）</text>' +
        '<text x="0" y="54" text-anchor="middle" font-size="12" font-weight="900" fill="#9c221b">舰尾射界</text>' +
        '<text x="0" y="68" text-anchor="middle" font-size="10" font-weight="700" fill="#9c221b">攻击力 ÷2（向下取整）</text>' +
        '<text x="-86" y="-4" text-anchor="middle" font-size="12.5" font-weight="900" fill="#1b4d72">左舷侧</text>' +
        '<text x="-86" y="12" text-anchor="middle" font-size="10" font-weight="700" fill="#1b4d72">全额火力</text>' +
        '<text x="86" y="-4" text-anchor="middle" font-size="12.5" font-weight="900" fill="#1b4d72">右舷侧</text>' +
        '<text x="86" y="12" text-anchor="middle" font-size="10" font-weight="700" fill="#1b4d72">全额火力</text>' +
      '</g>' +
    '</svg>' +
    '<div class="rb-figcap">图 2.2 · 射界扇区（对应原书第 4 页）：目标处于舰首/舰尾 60° 扇区时炮击值减半（向下取整）；两侧舷侧与同格目标均享全额火力。</div>' +
    '</div>';

  var SVG_TURN_FLOW = '' +
    '<div class="rb-figure">' +
    '<div class="rb-flow-grid">' +
      '<div class="rbf-col is-prep"><div class="rbf-h">① 准备阶段</div><div class="rbf-item">先后手裁定</div><div class="rbf-item">天气与雨雾漂移</div><div class="rbf-item">昼夜裁定</div><div class="rbf-item">进离场区划定</div></div>' +
      '<div class="rbf-col is-first"><div class="rbf-h">② 先手行动</div><div class="rbf-item">先手方主要移动</div><div class="rbf-item">后手方反应移动</div><div class="rbf-item">后手方反应炮击</div><div class="rbf-item">先手方主要炮击</div><div class="rbf-item">先手方整理</div></div>' +
      '<div class="rbf-col is-second"><div class="rbf-h">③ 后手行动</div><div class="rbf-item">后手方主要移动</div><div class="rbf-item">先手方反应移动</div><div class="rbf-item">先手方反应炮击</div><div class="rbf-item">后手方主要炮击</div><div class="rbf-item">后手方整理</div></div>' +
      '<div class="rbf-col is-end"><div class="rbf-h">④ 结束阶段</div><div class="rbf-item">德/英增援抵达裁定</div><div class="rbf-item">推进回合至下一轮</div><div class="rbf-item">第 9 回合终局计分</div></div>' +
    '</div>' +
    '<div class="rb-figcap">图 4.1 · 单回合完整作战流程图（共 9 回合，每回合依 ①→②→③→④ 依次推进）。</div>' +
    '</div>';

  var SVG_WIND_COMPASS = '' +
    '<div class="rb-figure">' +
    '<svg viewBox="0 0 320 154" class="rb-svg" role="img" aria-label="1-6罗盘朝向与风向图">' +
      '<g transform="translate(160,77)">' +
        '<polygon points="34,0 17,29 -17,29 -34,0 -17,-29 17,-29" fill="#1e2d3f" stroke="#c89e46" stroke-width="2"/>' +
        '<text x="0" y="4" text-anchor="middle" font-size="11" font-weight="800" fill="#f3dca0">中心格</text>' +
        '<g font-size="12" font-weight="900" text-anchor="middle">' +
          '<circle cx="0" cy="-54" r="15" fill="#233040" stroke="#c89e46" stroke-width="1.5"/><text x="0" y="-50" fill="#fce29d">1 北</text>' +
          '<circle cx="48" cy="-27" r="15" fill="#233040" stroke="#c89e46" stroke-width="1.5"/><text x="48" y="-23" fill="#fce29d">2 东北</text>' +
          '<circle cx="48" cy="27" r="15" fill="#233040" stroke="#c89e46" stroke-width="1.5"/><text x="48" y="31" fill="#fce29d">3 东南</text>' +
          '<circle cx="0" cy="54" r="15" fill="#233040" stroke="#c89e46" stroke-width="1.5"/><text x="0" y="58" fill="#fce29d">4 南</text>' +
          '<circle cx="-48" cy="27" r="15" fill="#233040" stroke="#c89e46" stroke-width="1.5"/><text x="48" y="31" fill="none"></text><text x="-48" y="31" fill="#fce29d">5 西南</text>' +
          '<circle cx="-48" cy="-27" r="15" fill="#233040" stroke="#c89e46" stroke-width="1.5"/><text x="-48" y="-23" fill="#fce29d">6 西北</text>' +
        '</g>' +
      '</g>' +
    '</svg>' +
    '<div class="rb-figcap">图 5.1 · 六角格 1–6 罗盘方向：同时用于舰船朝向、风向漂移方向以及鱼雷攻击时的目标强制转向判定。</div>' +
    '</div>';

  /* ---- Build Dynamic Complete Fleet Roster Table from JutlandData ---- */
  function buildFleetAppendixHtml() {
    var D = window.JutlandData;
    if (!D || !D.UNIT_DEFS) return '<p>舰队数据未加载。</p>';
    var defs = [];
    for (var id in D.UNIT_DEFS) {
      if (Object.prototype.hasOwnProperty.call(D.UNIT_DEFS, id)) defs.push(D.UNIT_DEFS[id]);
    }
    var typeLbl = { capital: '主力舰', cruiser: '巡洋舰', destroyer: '驱逐舰' };
    var typeOrd = { capital: 0, cruiser: 1, destroyer: 2 };
    function sideTable(side, title) {
      var list = defs.filter(function (u) { return u.side === side; })
        .sort(function (a, b) { return (typeOrd[a.type] - typeOrd[b.type]) || (a.id < b.id ? -1 : 1); });
      var rows = list.map(function (u) {
        var keys = Object.keys(u.steps || {}).map(Number).sort(function (a, b) { return b - a; });
        var ladder = keys.map(function (k) {
          var s = u.steps[k];
          return '<b>' + k + '</b>:' + s.atk + '-' + s.def + '-' + s.mainMove + '/' + s.reactMove;
        }).join(' → ');
        var role = u.optionalRule ? '可选 10.1' : (u.deployment === 'starting' ? '初设在场' : '增援');
        return '<tr><td><b>' + u.fullName + '</b></td><td>' + (typeLbl[u.type] || u.type) + '</td><td>' + (u.maxRange || '鱼雷') + '</td><td>' + role + '</td><td class="rb-mono-cell">' + ladder + '</td></tr>';
      }).join('');
      return '<h4>' + title + '</h4><div class="rb-tbl-wrap"><table class="rb-tbl"><thead><tr><th>舰队名称</th><th>舰种</th><th>射程</th><th>登场</th><th>逐阶数值（实力: 攻-防-主移/反移）</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }
    return sideTable('DE', '德意志帝国公海舰队（DE）') + sideTable('GB', '英国皇家海军大舰队（GB）');
  }

  /* ---- Complete 11-Chapter Official Rulebook ---- */
  var CHAPTERS = [
    {
      id: 'ch1',
      num: '1.0',
      short: '游戏介绍',
      title: '1.0 游戏介绍与核心概念',
      pages: '原书 P1–P2',
      html: function () {
        return '' +
          '<div class="rb-quote">《困兽犹斗：日德兰海战》（Battle of Jutland · MINI WAR.007）<br><span>作品设计：翁烨 · 千伏工作室 KV-DESIGN</span></div>' +
          '<p>德意志帝国在第一次世界大战中，由于西线陆军陷入无止境的堑壕消耗战，以及英国皇家舰队实施的海上封锁行动，距离其所谋求的胜利越来越远，经济状况也更加堪忧。为了扭转这一不利局势，德国决定集中公海舰队的优势兵力，希望采用引诱并伏击皇家舰队的方式来挣脱锁链、打通海上运输线。然而英军阴差阳错地破获了德军的行动计划，采用同样的诱饵战术来迎击德军。因此，一场人类历史上空前绝后的“大炮巨舰”盛宴即将呈现……</p>' +
          '<p>《困兽犹斗》是以英德<strong>日德兰海战（1916.5.31–1916.6.1）</strong>为背景的六角格海战兵棋。全战局共分为 <strong>9 个回合</strong>，每个回合约等于现实中的 30 分钟，每个算子代表一支分舰队。</p>' +
          '<h3>1.1 规则须知</h3>' +
          '<p>在阅读规则的过程中，玩家无需急于一次背下全部条款。建议先通读本规则书一至两遍建立整体概念，实战中随时点击顶栏「规则书」或「CRT手册」查询具体条款即可很快熟记于心。</p>' +
          '<h3>1.2 基本游戏概念</h3>' +
          '<ul class="rb-list">' +
            '<li><b>实力值：</b>用以表示舰队当前拥有的完好船只规模。舰队每有 1 点实力值，就可以承受 1 点伤害；仅剩 1 点实力值的舰队再次受到伤害时即被击沉移除。</li>' +
            '<li><b>损失：</b>桌面版通过将算子翻面或替换低阶算子表现实力下降；本电子版会自动更新实力方块与阶梯数值。</li>' +
            '<li><b>炮击：</b>在己方炮击环节主动向射程内的敌军发起的舰炮攻击行动。</li>' +
            '<li><b>堆叠：</b>处于同 1 个六角格的同一方单位形成堆叠。通常情况下，一方在 1 个格子里仅能存在 <strong>1 个己方单位</strong>（标记不计入堆叠）。</li>' +
            '<li><b>裁定：</b>按照要求投掷六面骰，投掷 1 枚六面骰记作 <code>1D6</code>，2 枚记作 <code>2D6</code>。</li>' +
          '</ul>';
      }
    },
    {
      id: 'ch2',
      num: '2.0',
      short: '配件算子',
      title: '2.0 地图、辅助卡与算子说明',
      pages: '原书 P2–P5',
      html: function () {
        return '' +
          '<h3>2.1 北海海图（地图）</h3>' +
          '<p>游戏使用 1 张覆盖平顶六角格的北海战区海图，每个六角格的对边距离约合实际海域 <strong>2.5 海里</strong>。海图分为战场海域与回合计数轨两部分：</p>' +
          '<ul class="rb-list">' +
            '<li>海图上刻有纵横各 6 条经纬定位线，每两条线相交点的六角格均标有 <code>(1,1)</code> 至 <code>(6,6)</code> 坐标，用于雨雾生成与进离场定位。</li>' +
            '<li>单位必须始终处于六角格中心，不得停在格边上；单位的朝向必须正对 6 条格边之一（<code>1</code> 北、<code>2</code> 东北、<code>3</code> 东南、<code>4</code> 南、<code>5</code> 西南、<code>6</code> 西北）。</li>' +
          '</ul>' +
          '<h3>2.2 辅助卡</h3>' +
          '<p>收录回合流程、炮击裁定表（CRT）、攻击力距离倍率、鱼雷与雨雾漂移表及移动要点。实战中点右上角「CRT手册」即可随时一页速查。</p>' +
          '<h3>2.3.1 单位算子与射界</h3>' +
          '<p>单位算子共有<strong>主力舰队（战列/战巡）</strong>、<strong>巡洋舰队（重巡/轻巡）</strong>和<strong>驱逐舰队（雷击/驱逐）</strong>三种，全部以满实力状态登场。</p>' +
          SVG_COUNTER_ANATOMY +
          SVG_FIRING_ARCS +
          '<h3>2.3.2 标记算子一览</h3>' +
          '<div class="rb-tbl-wrap"><table class="rb-tbl"><thead><tr><th>标记名称</th><th>界面呈现</th><th>核心效果</th></tr></thead><tbody>' +
            '<tr><td><b>回合 / 先手标记</b></td><td>顶栏回合铭牌</td><td>记录当前回合数（1–9）及本回合先手阵营（德黑金 / 英绯红）。</td></tr>' +
            '<tr><td><b>增援 / 撤退标记</b></td><td>海图虚线边缘区</td><td>标定德/英增援入场 3 格与第 7 回合德军安全撤退 3 格。</td></tr>' +
            '<tr><td><b>胜利分标记</b></td><td>顶栏 VP 天平</td><td>实时统计双方胜利点与净胜差值（德军净胜 ≥ +3 胜）。</td></tr>' +
            '<tr><td><b>昼夜时段标记</b></td><td>白昼 ☀ / 夜幕 🌙</td><td>入夜后所有舰队最大射程缩减至 2 格，雨雾修正升至 −2。</td></tr>' +
            '<tr><td><b>雨雾标记</b></td><td>海雾云团「雨雾 -1/-2」</td><td>覆盖自身+周围 7 格：阻挡视线、进入耗 1.5 移、白昼骰 −1 / 夜幕 −2。</td></tr>' +
            '<tr><td><b>风向标记</b></td><td>海图左上罗盘 &amp; 顶栏</td><td>决定每回合全部雨雾标记的漂移方向（1–6）。</td></tr>' +
            '<tr><td><b>压制标记</b></td><td>橙色角标「压」</td><td>目标舰队攻击力 −1；在己方整理环节自动全部清除。</td></tr>' +
            '<tr><td><b>失去队形标记</b></td><td>冰蓝角标「乱」</td><td>目标攻击力 −1、防御力 −1、主移/反移均 −1；须在整理环节检定恢复。</td></tr>' +
          '</tbody></table></div>';
      }
    },
    {
      id: 'ch3',
      num: '3.0',
      short: '游戏准备',
      title: '3.0 游戏准备与初始部署',
      pages: '原书 P6 · P23',
      html: function () {
        return '' +
          '<h3>3.1 计数器初始化</h3>' +
          '<ol class="rb-list">' +
            '<li>回合标记置于第 <strong>1</strong> 回合，且第 1 回合固定由<strong>德军先手</strong>。</li>' +
            '<li>回合轨 1–6 处各预置 1 枚雨雾标记（白昼 −1 面）；时段标记置于白昼；德军增援置于第 2 回合，英军增援置于第 4 回合；胜利分归零。</li>' +
          '</ol>' +
          '<h3>3.2 单位初设规则（自定义部署）</h3>' +
          '<p>每个六角格仅能放置 1 支舰队，先遣舰队按以下顺序摆放：</p>' +
          '<ol class="rb-list">' +
            '<li>首先<strong>英军</strong>将<strong>战列五队·巴勒姆</strong>与<strong>战巡一·二队·雄狮</strong>放置在海图任意有效格中，两舰之间必须恰好<strong>间隔 6 个空格</strong>（即六角格距离 = 7）。</li>' +
            '<li>随后<strong>德军</strong>将<strong>战巡舰队·吕佐夫</strong>放置在与英军上述任一主力舰恰好<strong>间隔 3 个空格</strong>（六角格距离 = 4）的位置。</li>' +
            '<li><strong>英军</strong>将 2 支轻巡舰队与 2 支驱逐舰队放置在巴勒姆或雄狮的邻格，并将所有英军先遣舰的<strong>朝向调整统一</strong>。</li>' +
            '<li><strong>德军</strong>将 1 支巡洋舰队与 2 支雷击大队放置在吕佐夫的邻格，并将所有德军先遣舰的<strong>朝向调整统一</strong>。</li>' +
            '<li>其余完整舰队集中在场外作为增援编队待命（可选替换舰队见第 10.1 节）。</li>' +
          '</ol>' +
          '<div class="rb-callout"><b>历史推荐初设（一键开战默认采用）：</b>对应原书第 23 页推荐初设图——所有英军先遣舰统一朝向 <b>3（东南 SE）</b>，所有德军先遣舰统一朝向 <b>4（正南 S）</b>，巴勒姆位于左上 <code>(0,0)</code>，雄狮集群与吕佐夫集群在北海中部形成历史接战态势。</div>';
      }
    },
    {
      id: 'ch4',
      num: '4.0',
      short: '回合流程',
      title: '4.0 游戏流程（9 回合）',
      pages: '原书 P7',
      html: function () {
        return '' +
          '<p>整场战役共由 <strong>9 个回合</strong> 构成。每个回合内部严格按照以下四大阶段、十五个环节顺序执行：</p>' +
          SVG_TURN_FLOW +
          '<p>一个阶段内的所有环节执行完毕后自动进入下一阶段；当「增援裁定」环节结束或跳过时，回合数向下一格推进；新回合从准备阶段重新开始，周而复始，直到第 9 回合完成（或德军主力舰提前全部离场/被击沉），游戏结束并结算胜负。</p>';
      }
    },
    {
      id: 'ch5',
      num: '5.0',
      short: '准备阶段',
      title: '5.0 准备阶段（先后手 / 天气 / 昼夜 / 进离场）',
      pages: '原书 P8–P11',
      html: function () {
        return '' +
          '<p>准备阶段依次执行 <strong>先后手裁定 → 天气裁定 → 昼夜裁定 → 进离场裁定</strong> 四个环节。</p>' +
          '<h3>5.1 先后手裁定</h3>' +
          '<p>双方各自投掷 <code>1D6</code>，骰点较大一方成为本回合先手方，较小一方为后手方。<strong>若双方骰点相同，德军自动成为先手方。</strong>（第 1 回合固定德军先手，无需掷骰。）</p>' +
          '<h3>5.2 天气裁定（雨雾与风向）</h3>' +
          '<ol class="rb-list">' +
            '<li><b>雨雾生成：</b>回合计数轨当前回合处每有 1 枚雨雾标记，依次投掷 2 次 <code>1D6</code>，第 1 骰为横坐标、第 2 骰为纵坐标，放置在对应坐标交点格。若投出阻挡区 <code>(6,6)</code>，则保留该标记并顺延至下一回合重新生成。当 6 枚雨雾全部在场时暂不裁定生成。</li>' +
            '<li><b>风向裁定：</b>投掷 <code>1D6</code>，按 1–6 罗盘方向确定本回合风向（所有雨雾将沿该方向漂移）。</li>' +
            '<li><b>雨雾移动：</b>按从左到右顺序，为场上每枚雨雾各掷 <code>1D6</code> 查雨雾漂移表：<code>1</code> → 0 格（原地不动）；<code>2–4</code> → 沿风向移动 1 格；<code>5–6</code> → 沿风向移动 2 格。</li>' +
            '<li><b>离图循环：</b>若有雨雾漂移离开有效海图边界，则移出地图并放回计数轨的<strong>下一回合</strong>处，下回合重新生成入场。</li>' +
          '</ol>' +
          SVG_WIND_COMPASS +
          '<h3>5.3 昼夜裁定</h3>' +
          '<p>第 2 回合起执行（第 1 回合恒为白昼）：投掷 <code>2D6</code>，若两骰之和 <strong>≤ 当前回合数</strong>，则天色入夜——时段标记翻至夜幕面，海图内外全部雨雾翻至夜幕 <code>−2</code> 面；一旦进入夜幕即维持至终局，此后不再裁定昼夜。</p>' +
          '<h3>5.4 进离场裁定</h3>' +
          '<p>增援区与撤退区均由「标记所在边缘格 + 紧邻其两侧的地图边缘格」共 <strong>3 格</strong> 组成：</p>' +
          '<ul class="rb-list">' +
            '<li><b>第 2 回合（德军增援区）：</b>德军掷 <code>1D6</code>，在对应横纵线与地图四边相交的合法边缘点中任选其一设为德军增援区。</li>' +
            '<li><b>第 4 回合（英军增援区）：</b>英军掷 <code>1D6</code>，在<strong>德军增援区的对边</strong>依据骰值划定英军增援区（例如德军选在南边，则英军置于北边对应刻度；若落入右下遮挡角自动贴靠合法边缘）。</li>' +
            '<li><b>第 7 回合（德军撤退区）：</b>德军掷 <code>1D6</code>，在四边合法交点中任选其一设为德军撤退区。英军没有撤退区。</li>' +
          '</ul>';
      }
    },
    {
      id: 'ch6',
      num: '6.0',
      short: '移动鱼雷',
      title: '6.0 移动、动量惩罚、鱼雷与堆叠',
      pages: '原书 P11–P15',
      html: function () {
        return '' +
          '<p>舰队无法将移动力借给其他舰队，也无法把未用完的点数留到下一环节；每次进入新的己方移动环节时，所有舰队移动力重置为当前有效满值。</p>' +
          '<h3>6.1 移动力六大规则</h3>' +
          '<ol class="rb-list">' +
            '<li><b>沿艏前进与免费转舵：</b>沿舰首方向前进 1 格花费 <strong>1 点</strong>移动力。每次前进 1 格后，可不花费移动力免费向左或向右转 <strong>60°</strong> 一次（也可保持原朝向）。</li>' +
            '<li><b>同格原地转向：</b>每移动阶段每舰限用 <strong>1 次</strong>，可转向任意其他格边朝向；主力舰/巡洋舰耗 <strong>1 点</strong>移动力，<strong>驱逐舰免费（0 点）</strong>。</li>' +
            '<li><b>雨雾阻滞：</b>驶入雨雾覆盖格（7 格范围）须额外花费 +0.5 点移动力（总计 <strong>1.5 点</strong>）。</li>' +
            '<li><b>接舷与脱离：</b>进入敌方舰队所在格后，剩余移动力<strong>立即清零</strong>（但仍可执行本步前进后的免费 60° 转向）；从敌方舰队所在格驶离进入舰首邻格固定花费 <strong>2 点</strong>移动力（此时<strong>无视</strong>雨雾额外 +0.5 消耗）。</li>' +
            '<li>剩余移动力不足以支付消耗时，无法继续该移动。</li>' +
            '<li><b>撤离与禁区：</b>德军舰队驶入德军撤退区后立即安全移出游戏并保留当前实力（不视为击沉）；任何舰队<strong>不可驶入敌方增援区或撤退区</strong>。</li>' +
          '</ol>' +
          '<h3>6.2.1 主要移动与动量惩罚</h3>' +
          '<p>使用舰队主移值执行移动。<strong>动量惩罚：</strong>主要移动环节结束时，每个不在增援区内的在场舰队若剩余移动力 <strong>&gt; 1 点</strong>（包括完全未移动导致剩 &gt; 1 点），将因航速动量失控直接承受 <strong>1 点伤害</strong>！失去队形标记会减少主移值（详见 7.4.1）。</p>' +
          '<p>未失去队形的驱逐舰队可在主要移动环节花费 <strong>1 点移动力</strong>，向舰首朝向邻格的敌方舰队发动 1 次<strong>鱼雷射击</strong>（每驱逐每主移限 1 次）。</p>' +
          '<h3>6.2.2 反应移动</h3>' +
          '<p>使用反移值执行。反应移动为<strong>非强制</strong>行动（无动量惩罚），玩家可自由决定哪些舰队需要反应机动。驱逐舰<strong>无法</strong>在反应移动阶段发射鱼雷。</p>' +
          '<h3>6.2.3 鱼雷裁定</h3>' +
          '<p>鱼雷发动后立刻按以下两步结算：</p>' +
          '<ol class="rb-list">' +
            '<li><b>规避转向：</b>先由目标舰队所属方掷 <code>1D6</code>，依 1–6 罗盘方向强制调整目标格内舰船的新朝向。</li>' +
            '<li><b>命中效果：</b>再由攻击方为目标格内每艘舰掷 <code>1D6</code>：正常状态舰队投出 <strong>4–6 → 失去队形</strong>；已失去队形舰队投出 <strong>6 → 实力值 −1</strong>（其余点数无效果）。若敌我双方舰队同处目标格，则双方舰队均需分别执行转向与鱼雷裁定。</li>' +
          '</ol>' +
          '<h3>6.3 堆叠限制</h3>' +
          '<p>常规海域同方堆叠上限为 <strong>1 支舰队/格</strong>（各种状态与天气标记不计）。移动途中允许临时借道穿过友军格，但移动环节结束时必须满足堆叠上限；超员格内多出的舰队由玩家选删并视为消灭。</p>' +
          '<div class="rb-example"><b>原书 P13 移动战例速览：</b><br>• 东弗里斯兰（主移 2）驶入雨雾格耗 1.5 点，免费转舵 60°，剩 0.5 点（≤1 无动量惩罚）安全结束。<br>• 德军巡洋舰队（主移 3）从英驱逐格驶离耗 2 点（无视雨雾），随后执行 1 次免费转舵。<br>• 吕佐夫（主移 3）先耗 1 点同格转向，再前进进入英轻巡所在格，移动力立即清零。</div>';
      }
    },
    {
      id: 'ch7',
      num: '7.0',
      short: '炮击状态',
      title: '7.0 炮击环节与状态 / 雨雾修正',
      pages: '原书 P15–P19',
      html: function () {
        return '' +
          '<h3>7.1 炮击五步流程</h3>' +
          '<ol class="rb-list">' +
            '<li><b>选定目标：</b>每支有效攻击力 &gt; 0 的舰队可射击射程内 1 个敌方目标。<strong>同格存在敌舰时必须优先射击同格敌舰</strong>，且同格目标视为处于舰队舷侧全额射界内。</li>' +
            '<li><b>优先扣状态标记：</b>舰队身上的压制标记（−1）、失去队形标记（−1）先从基础攻击力中扣除。</li>' +
            '<li><b>距离倍率与射界修正：</b>修正后的攻击力按距离乘倍（<strong>0–2 格 ×2</strong>，<strong>3–4 格 ×1</strong>）；若目标位于非同格的<strong>舰首或舰尾扇区</strong>，将乘倍后的炮击值再 <strong>÷2（向下取整）</strong>。</li>' +
            '<li><b>查表掷骰：</b>依炮击类型决定是否加总多舰火力，在炮击裁定表（CRT）找到对应火力竖列，投掷 <code>1D6</code> 并结算雨雾/规则加成修正（截断至 0–6）。</li>' +
            '<li><b>读数结算：</b>修正骰点横行与火力竖列交叉处的数字即为<strong>命中值</strong>，对照目标有效防御与红/白格底色结算战果。</li>' +
          '</ol>' +
          '<p><b>视线阻挡：</b>若攻击方与目标六角格中心连线穿过任意雨雾覆盖格（包括穿过边角），则视线被阻挡，无法射击（特殊情况见 7.4.2）。</p>' +
          '<h3>7.2 反应炮击</h3>' +
          '<p>以压制敌舰为目的。<strong>仅主力舰队</strong>可执行反应炮击，严格<strong>一对一</strong>（不可多打一）。只结算 CRT 的<strong>红色底格效果</strong>（驱逐舰失去队形，主力/巡洋舰被压制），<strong>不会造成实力损伤</strong>。</p>' +
          '<h3>7.3 主要炮击</h3>' +
          '<p><strong>主力舰队与巡洋舰队</strong>均可执行，允许<strong>多支舰队集火同一目标</strong>（加总火力共查一列 CRT）。<strong>巡洋舰队炮击主力舰队时攻击力再减半（向下取整）</strong>。命中值 ≥ 目标防御力时目标损失 1 点实力（剩 1 实力再受损则击沉移除）。</p>' +
          '<div class="rb-callout"><b>本电子版作战规则补充（单阶段限瞄一次）：</b>在主要炮击和反应炮击阶段，<strong>每艘敌舰最多只能被选为目标一次，即使该次炮击未命中也是如此</strong>。若希望多舰集火同一艘敌舰，请在开火前一次性选齐所有参与集火的己方舰船再按下「齐射开火」。驱逐舰鱼雷攻击不受此限制。</div>' +
          '<div class="rb-example"><b>原书 P16–P17 官方经典战例：</b><br>• <b>反应炮击：</b>巴勒姆（攻 5）距 2 格反应炮击吕佐夫（防 4）→ 火力 5×2=10；掷骰 4 受雨雾 −1 变 3，查 CRT [10–11] 列第 3 行为红格，对吕佐夫施加 1 枚压制标记。<br>• <b>舰首减半：</b>东弗里斯兰（攻 6）距 3 格炮击位于舰首扇区的英驱逐（防 2）→ 6×1÷2=3；掷骰 4 查 [1–3] 列得命中值 2 ≥ 2，驱逐损 1 实力！<br>• <b>同在雨雾：</b>两舰均处雨雾中且相邻（距 1 格）仍可互射；若均在雨雾中但不相邻，则无法开火。</div>' +
          '<h3>7.4 标记、雨雾与昼夜修正</h3>' +
          '<ul class="rb-list">' +
            '<li><b>7.4.1 失去队形 / 压制：</b>失去队形使攻/防/主移/反移全部 <strong>−1</strong>；压制使攻击力 <strong>−1</strong>。同类标记不叠加，异类标记效果累加。</li>' +
            '<li><b>7.4.2 雨雾：</b>每枚雨雾覆盖中心及周围 1 圈共 <strong>7 格</strong>，阻挡远距视线；身处雨雾区内的舰队最大射程降为 <strong>1 格</strong>（且也只会被邻格敌人炮击）。若发起炮击的全部攻击舰均在雨雾内，或目标在雨雾内，炮击骰点受修正：<strong>白昼 −1，夜幕 −2</strong>（雨雾重叠时仅生效 1 次）。</li>' +
            '<li><b>7.4.3 昼夜：</b>白昼射程不变（主力 4、巡洋 3）；进入<strong>夜幕</strong>后所有舰队最大射程一律降为 <strong>2 格</strong>。</li>' +
          '</ul>';
      }
    },
    {
      id: 'ch8',
      num: '8.0',
      short: '整理增援',
      title: '8.0 整理环节与增援环节',
      pages: '原书 P19–P20',
      html: function () {
        return '' +
          '<h3>8.1 整理环节</h3>' +
          '<ol class="rb-list">' +
            '<li>己方所有拥有「失去队形」标记的舰队逐一检定恢复：若该舰当前处于<strong>任意敌方主力舰有效射程之外</strong>（计入夜幕 2 格与雨雾阻挡），则<strong>自动直接移除</strong>失去队形标记；若处于敌方主力舰射程之内，则投掷 <code>1D6</code>，投出 <strong>4–6</strong> 移除标记，1–3 继续保留。</li>' +
            '<li><strong>移除全场所有「压制」标记</strong>。</li>' +
          '</ol>' +
          '<h3>8.2 增援环节</h3>' +
          '<ul class="rb-list">' +
            '<li><b>德军增援：</b>第 2 回合结束时，为每支场外德舰掷 <code>1D6</code>，投出 <strong>3–6</strong> 放入德军增援区；未通过检定的剩余德舰在第 3 回合增援环节<strong>自动全部抵达</strong>。</li>' +
            '<li><b>英军增援：</b>第 4 回合结束时，为每支场外英舰掷 <code>1D6</code>，投出 <strong>4–6</strong> 放入英军增援区；未通过检定的剩余英舰在第 5 回合增援环节<strong>自动全部抵达</strong>。（若开启可选规则 10.3「英军加强」，则提前至第 3–5 回合。）</li>' +
            '<li><b>增援区保护与驶离时限：</b>增援区内的舰队<strong>不受堆叠上限限制</strong>，无法发起炮击/雷击，也<strong>不会受到敌方炮击或鱼雷攻击</strong>；入场舰船可在增援区内自由微调空位与朝向，但必须在<strong>下一回合己方 2 个移动环节结束前</strong>驶离增援区，逾期未离将被移除。</li>' +
          '</ul>';
      }
    },
    {
      id: 'ch9',
      num: '9.0',
      short: '胜利条件',
      title: '9.0 胜利条件与计分细则',
      pages: '原书 P20–P21',
      html: function () {
        return '' +
          '<h3>9.1 终局触发条件</h3>' +
          '<p>当<strong>第 9 回合结束</strong>，或者海图上<strong>不再有任何在场德军主力舰</strong>（全部被击沉或经撤退区安全撤离）时，战役立刻结束并计算双方胜利点数（VP）。</p>' +
          '<h3>9.2 双方得分公式</h3>' +
          '<div class="rb-score-cards">' +
            '<div class="rb-sc is-de"><h4>德意志公海舰队得分</h4><p>每击损英军主力舰 <b>2 点实力值</b> → <b>+2 分</b><br><small>（公式：2 × ⌊英主力损血 ÷ 2⌋，奇余 1 点不计分）</small></p></div>' +
            '<div class="rb-sc is-gb"><h4>英国皇家大舰队得分</h4><p>每击损德军主力舰 <b>1 点实力值</b> → <b>+1 分</b><br><small>（公式：德主力损血 × 1；安全撤退的德舰不计损）</small></p></div>' +
          '</div>' +
          '<ul class="rb-list">' +
            '<li><b>非主力舰战果加分：</b>比较双方击损敌方非主力舰（巡洋舰 + 驱逐舰）的总实力值，<strong>击损更多的一方额外 +1 分</strong>（双方持平则均不加分）。</li>' +
          '</ul>' +
          '<div class="rb-callout"><b>最终胜负线：</b>计算 <code>德军得分 − 英军得分</code>：<br>• 差值 <strong>≥ +3 分</strong> → <strong>德意志帝国公海舰队获胜！</strong><br>• 差值 <strong>≤ +2 分</strong> → <strong>英国皇家海军大舰队获胜！</strong></div>';
      }
    },
    {
      id: 'ch10',
      num: '10.0',
      short: '可选规则',
      title: '10.0 五项官方可选历史规则',
      pages: '原书 P21–P22',
      html: function () {
        return '' +
          '<p>在「战役设定」界面可自由勾选任意一项或多项可选规则；全部关闭即为标准竞赛规则：</p>' +
          '<h3>10.1 迟到的盛宴（可选单位）</h3>' +
          '<div class="rb-quote">西线惨烈的战势令所有人惊心动魄，帝国海军决定将行动推迟到秋冬季节。先进的巴伐利亚级战列舰与声望级战列巡洋舰赶工服役，加入恢宏大海战。</div>' +
          '<p>以 <strong>德军·巴伐利亚（4实力 6-4-2/1）</strong> 替换 德意志（3实力），以 <strong>英军·声望（3实力 5-4-3/1）</strong> 替换 无敌（2实力），作为增援编队登场。</p>' +
          '<h3>10.2 “我们这些该死的船今天有点毛病”（德军加强）</h3>' +
          '<div class="rb-quote">英军为增强火力与机动牺牲防护的船只，在德军优质穿甲弹面前不堪一击。目睹旗舰严重受损的战巡指挥官戴维·贝蒂如此感慨。</div>' +
          '<p>德军每回合<strong>限一次</strong>，可在己方主要炮击环节令一场包含德军主力舰的炮击<strong>骰点 +1</strong>。</p>' +
          '<h3>10.3 “向右一齐掉头 16 个罗经点”（英军加强）</h3>' +
          '<div class="rb-quote">前线激烈的交火令任何一名渴望建立“特拉法加式”功名的英军水兵斗志昂扬。目睹皇家舰队庞大战列线的公海舰队司令莱因哈特·舍尔如此下令。</div>' +
          '<p>英军增援检定提前至<strong>第 3–5 回合</strong>：第 3、第 4 回合投 4–6 入场，剩余舰队第 5 回合全部抵达。</p>' +
          '<h3>10.4 北海之夜（简化规则）</h3>' +
          '<p>取消每回合的 2D6 昼夜随机掷骰，固定在<strong>第 7 回合</strong>自动转为夜幕（射程 ≤ 2，雨雾 −2）。</p>' +
          '<h3>10.5 分队射击（目标修正）</h3>' +
          '<p>在主要炮击阶段，每支舰队<strong>只能射击其射程内距离自己最近的合法目标</strong>（存在多个并列最近目标时任选其一），在此前提下仍允许多舰集火。</p>';
      }
    },
    {
      id: 'ch11',
      num: '附录',
      short: '舰队与操作',
      title: '附录 · 全舰队逐阶数值与键鼠 / 触控操作速成',
      pages: '电子版速查',
      html: function () {
        return '' +
          '<h3>一、桌面键鼠与触屏操作指南</h3>' +
          '<ul class="rb-list">' +
            '<li><b>地图浏览：</b>鼠标左键拖拽或单指滑动平移海图，鼠标滚轮或双指捏合缩放（也可点右侧 <code>＋ / － / 全局</code> 按钮）。</li>' +
            '<li><b>移动与转向：</b>点击己方战舰 → 点船头高亮格（或按 <code>W / 空格</code>）前进 1 格；前进后点船侧绿色 <code>左舵 / 右舵</code>（或按 <code>Q / E</code>）免费转 60°；再点船身或按 <code>R</code> 展开 6 向同格原地转向罗盘（可按数字 <code>1–6</code> 选向）；按 <code>T</code> 发射鱼雷。</li>' +
            '<li><b>快速定位与撤销：</b>点击右下角 <code>⏭ 下一舰</code>（或按 <code>Tab</code>）聚焦下一艘未行动战舰；按 <code>Z</code> 撤销上一步移动；点右上 <code>序列·战报</code> 可从战斗序列直接跳转至任意舰船。</li>' +
            '<li><b>炮击集火：</b>炮击阶段依次点击多艘虚线框内的己方舰船加入集火 → 点击红框敌舰查看底部 CRT 命中率预测 → 点击绯红 <code>齐射开火</code>（或按 <code>Enter / F</code>、再点一次目标）开火；按 <code>Esc</code> 关闭弹窗或取消瞄准。</li>' +
          '</ul>' +
          '<h3>二、全舰队逐阶实力数值表</h3>' +
          buildFleetAppendixHtml();
      }
    }
  ];

  /* ---- Interactive Rulebook Modal Controller ---- */
  var state = {
    currentId: 'ch1',
    query: '',
    els: {}
  };

  function stripHtml(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function highlightHtml(html, q) {
    if (!q) return html;
    var safeQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('(' + safeQ + ')', 'gi');
    // Highlight only text nodes outside HTML tags
    return html.replace(/(<[^>]+>)|([^<]+)/g, function (m, tag, text) {
      if (tag) return tag;
      return text.replace(re, '<mark class="rb-mark">$1</mark>');
    });
  }

  function getChapter(id) {
    for (var i = 0; i < CHAPTERS.length; i++) if (CHAPTERS[i].id === id) return CHAPTERS[i];
    return CHAPTERS[0];
  }

  function renderToc() {
    var toc = state.els.toc;
    if (!toc) return;
    var q = state.query.trim().toLowerCase();
    var html = '';
    for (var i = 0; i < CHAPTERS.length; i++) {
      var ch = CHAPTERS[i];
      var matchCnt = 0;
      if (q) {
        var plain = (ch.title + ' ' + stripHtml(ch.html())).toLowerCase();
        var idx = plain.indexOf(q);
        while (idx !== -1) { matchCnt++; idx = plain.indexOf(q, idx + q.length); }
      }
      var active = ch.id === state.currentId;
      var dim = !!(q && matchCnt === 0);
      html += '<button type="button" class="rb-toc-btn' + (active ? ' is-active' : '') + (dim ? ' is-dim' : '') + '" data-rb-ch="' + ch.id + '">' +
        '<span class="rb-toc-num">' + ch.num + '</span>' +
        '<span class="rb-toc-lbl">' + ch.short + '</span>' +
        (matchCnt > 0 ? '<span class="rb-toc-hit">' + matchCnt + '</span>' : '') +
      '</button>';
    }
    toc.innerHTML = html;
  }

  function renderPage() {
    var ch = getChapter(state.currentId);
    var idx = CHAPTERS.indexOf(ch);
    var q = state.query.trim();
    if (state.els.page) {
      var bodyHtml = ch.html();
      if (q) bodyHtml = highlightHtml(bodyHtml, q);
      state.els.page.innerHTML =
        '<div class="rb-page-head">' +
          '<span class="rb-page-num">' + ch.pages + '</span>' +
          '<h2>' + ch.title + '</h2>' +
        '</div>' +
        '<div class="rb-page-content">' + bodyHtml + '</div>';
      if (state.els.reader) {
        var firstMark = q ? state.els.page.querySelector('.rb-mark') : null;
        if (firstMark && firstMark.scrollIntoView) { try { firstMark.scrollIntoView({ block: 'center' }); } catch (e) { state.els.reader.scrollTop = 0; } }
        else state.els.reader.scrollTop = 0;
      }
    }
    if (state.els.pageIndicator) state.els.pageIndicator.textContent = (idx + 1) + ' / ' + CHAPTERS.length + ' · ' + ch.num;
    if (state.els.btnPrev) state.els.btnPrev.disabled = idx <= 0;
    if (state.els.btnNext) state.els.btnNext.disabled = idx >= CHAPTERS.length - 1;
    renderToc();
    // Auto-scroll active TOC chip into view on mobile horizontal strip
    if (state.els.toc) {
      var act = state.els.toc.querySelector('.rb-toc-btn.is-active');
      if (act && act.scrollIntoView) { try { act.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {} }
    }
  }

  function selectChapter(id) {
    state.currentId = id;
    renderPage();
  }

  function onSearchInput(val) {
    state.query = String(val || '');
    var q = state.query.trim().toLowerCase();
    if (q) {
      // If current chapter has no match, jump smoothly to first matching chapter
      var cur = getChapter(state.currentId);
      if ((cur.title + ' ' + stripHtml(cur.html())).toLowerCase().indexOf(q) === -1) {
        for (var i = 0; i < CHAPTERS.length; i++) {
          if ((CHAPTERS[i].title + ' ' + stripHtml(CHAPTERS[i].html())).toLowerCase().indexOf(q) !== -1) {
            state.currentId = CHAPTERS[i].id;
            break;
          }
        }
      }
    }
    renderPage();
  }

  function init() {
    var modal = document.getElementById('rulebookModal');
    if (!modal) return;
    state.els = {
      modal: modal,
      toc: document.getElementById('rbToc'),
      reader: document.getElementById('rbReader'),
      page: document.getElementById('rbPage'),
      search: document.getElementById('rbSearch'),
      btnClearSearch: document.getElementById('rbSearchClear'),
      btnPrev: document.getElementById('rbPrev'),
      btnNext: document.getElementById('rbNext'),
      pageIndicator: document.getElementById('rbPageInd')
    };
    if (state.els.toc) {
      state.els.toc.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-rb-ch]') : null;
        if (b) selectChapter(b.getAttribute('data-rb-ch'));
      });
    }
    if (state.els.search) {
      state.els.search.addEventListener('input', function () {
        if (state.els.btnClearSearch) state.els.btnClearSearch.hidden = !state.els.search.value;
        onSearchInput(state.els.search.value);
      });
    }
    if (state.els.btnClearSearch) {
      state.els.btnClearSearch.addEventListener('click', function () {
        if (state.els.search) state.els.search.value = '';
        state.els.btnClearSearch.hidden = true;
        onSearchInput('');
      });
    }
    if (state.els.btnPrev) {
      state.els.btnPrev.addEventListener('click', function () {
        var idx = CHAPTERS.indexOf(getChapter(state.currentId));
        if (idx > 0) selectChapter(CHAPTERS[idx - 1].id);
      });
    }
    if (state.els.btnNext) {
      state.els.btnNext.addEventListener('click', function () {
        var idx = CHAPTERS.indexOf(getChapter(state.currentId));
        if (idx < CHAPTERS.length - 1) selectChapter(CHAPTERS[idx + 1].id);
      });
    }
    renderPage();
  }

  window.JutlandRulebook = {
    init: init,
    openChapter: function (id) {
      if (id) state.currentId = id;
      renderPage();
    }
  };
})();
