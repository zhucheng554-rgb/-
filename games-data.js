/**
 * 奇思游乐场 · 作品清单配置（games-data.js）
 * ============================================================
 * 以后每做完一个新的网页小游戏：
 * 1. 把新游戏文件夹（里面有 index.html）放进本目录，例如 ./tetris/index.html
 * 2. 复制下面任意一条对象，贴到 GAMES_CATALOG 数组最前面并改掉文字与 url
 * 3. 刷新主页，卡片、分类筛选、搜索、随机开玩和游玩记录都会自动生效！
 *
 * coverType 支持四种封面模式：
 * - 'image'   : 直接展示自定义封面图（填 coverImage: './my-game/cover.jpg'）
 * - 'emoji'   : 极简杂志色块封面（填 coverEmoji: '🐍', coverBg: '#EBF4EE', accent: '#2D6A4F'）
 * - 'xiangqi' / 'merge' / 'isml' : 当前三款作品的专属定制艺术封面
 */

window.HUB_CONFIG = {
  siteTitle: '奇思游乐场',
  siteSubtitle: 'WONDER ARCADE',
  issueLabel: 'VOL. 01 · 个人网页小游戏藏馆',
  tagline: '把每一个奇思妙想，做成点开即玩的小游戏。',
  description: '所有作品均为纯静态网页，零广告、无需安装、打开即玩，持续收录中。'
};

window.GAMES_CATALOG = [
  {
    id: 'jutland',
    issue: '04',
    title: '困兽犹斗 · 日德兰海战',
    subtitle: 'The Beast in Cage · 1916 六角格海战兵棋',
    url: './jutland/index.html',
    category: '战棋兵棋',
    kind: 'game',
    featured: true,
    badge: '最新力作',
    date: '2027-01',
    players: '人机 AI / 双人同屏',
    duration: '15–40 分钟',
    accent: '#1E4E79',
    coverType: 'jutland',
    summary: '忠实还原千伏工作室经典桌游兵棋《困兽犹斗》，全新商业战棋界面、180 格北海海图、舰模兵力直显、10 组真实海战录音音效、内置全图解官方规则书与 60 FPS 流畅引擎，支持自动存档续战与两档战术 AI。',
    highlights: [
      '100% 忠实原版 9 回合交互式「主移→反移→反炮→主炮→整理」机制、CRT 裁定表与 5 条历史可选规则',
      '全新商业兵棋 UI、10 组真实舰炮/爆炸/水下鱼雷实录音效、内置可检索全图解官方规则书与军情簿',
      '60 FPS 离屏海图渲染优化、支持键鼠/触屏双操作、自动存档续战、双人热座与「副官 / 司令」AI'
    ],
    tags: ['六角格兵棋', '日德兰海战', '战术 AI', '可选规则']
  },
  {
    id: 'xiangqi',
    issue: '01',
    title: '墨韵象棋',
    subtitle: '楚汉争锋 · 四档本地 AI 对弈',
    url: './xiangqi/index.html',
    category: '策略棋牌',
    kind: 'game',
    featured: true,
    badge: '人气推荐',
    date: '2027-01',
    players: '单人 / 双人同屏',
    duration: '10–25 分钟',
    accent: '#B5382A',
    coverType: 'xiangqi',
    summary: '宋明古风宣纸与花梨木盘面，内置纯 JS 博弈树搜索象棋引擎，提供垂髫、秀才、举人、国手四档 AI 难度，支持妙手提示、悔棋、棋谱记录与终局复盘。',
    highlights: [
      '纯本地 Alpha-Beta + 静态搜索 + 置换表 + 开局库，断网秒算',
      '完整遵循蹩马腿、塞象眼、飞将、困毙与三次重复和棋规则',
      '支持人机 / 双人对弈、执红执黑切换与合成木质落子音效'
    ],
    tags: ['中国象棋', '本地 AI', '古风', '双人对弈']
  },
  {
    id: 'merge-isml',
    issue: '02',
    title: '合成大萌王',
    subtitle: 'Merge of the Crown · 物理合成玩法',
    url: './merge-isml/index.html',
    category: '休闲合成',
    kind: 'game',
    featured: true,
    badge: '高能上头',
    date: '2026-12',
    players: '单人休闲',
    duration: '3–10 分钟',
    accent: '#3B5BDB',
    coverType: 'merge',
    coverImages: [
      './merge-isml/images/2025.jpg',
      './merge-isml/images/2011.jpg',
      './merge-isml/images/2016.jpg',
      './merge-isml/images/2019.jpg'
    ],
    summary: '以历届世萌冠军头像打造的「合成大西瓜」物理碰撞小游戏，包含全明星精选、早期经典、近年新王三大篇章与 11 阶进化图鉴，轻松解压。',
    highlights: [
      '基于 Matter.js 物理引擎，球体滚动自然顺滑、回弹克制',
      '三大篇章独立进化序列，内置连击计分与历史最高分存档',
      '配齐清扫、摇晃等实用道具，键盘与鼠标/触屏皆可操作'
    ],
    tags: ['合成大西瓜', 'Matter.js', '三篇章', '离线可玩']
  },
  {
    id: 'isml-hall',
    issue: '03',
    title: '历届萌王殿堂',
    subtitle: 'ISML 2008–2025 · 神圣皇冠典藏画廊',
    url: './isml/index.html',
    category: '互动展馆',
    kind: 'exhibit',
    featured: false,
    badge: '专题典藏',
    date: '2026-12',
    players: '自由浏览',
    duration: '随逛随看',
    accent: '#B0832D',
    coverType: 'isml',
    coverImages: [
      './isml/images/2019.jpg',
      './isml/images/2025.jpg',
      './isml/images/2011.jpg'
    ],
    summary: '收录国际最萌大会（ISML）2008 至 2025 年共十八届女子组神圣皇冠得主，支持按姓名、昵称、作品实时检索、年份排序与高清立绘灯箱阅览。',
    highlights: [
      '完整珍藏 18 届冠军角色档案与高清本地立绘',
      '支持别名模糊搜索（如“炮姐”“黑猫”“圣人惠”）与时代筛选',
      '内置联动入口，可一键跳转到「合成大萌王」继续游玩'
    ],
    tags: ['典藏画廊', '搜索筛选', '高清立绘', 'ISML']
  }

  /* ====== 新游戏模板（直接取消注释并修改即可）======
  ,{
    id: 'my-new-game',
    issue: '04',
    title: '你的新游戏名字',
    subtitle: '一句话副标题',
    url: './my-new-game/index.html',
    category: '动作街机',      // 可以写已有分类，也可以自由起新分类名
    kind: 'game',             // 'game'（小游戏）或 'exhibit'（专题/工具页）
    featured: false,
    badge: '新品',
    date: '2027-02',
    players: '单人',
    duration: '5 分钟',
    accent: '#2D6A4F',
    coverType: 'emoji',       // 也可以改成 'image' 并填 coverImage: './my-new-game/cover.png'
    coverEmoji: '🕹️',
    coverBg: '#E9F3EC',
    summary: '在这里写两三句介绍玩法和特色的话。',
    highlights: [
      '亮点一',
      '亮点二'
    ],
    tags: ['标签1', '标签2']
  }
  */
];
