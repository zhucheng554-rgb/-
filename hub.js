/* ==========================================================
   奇思游乐场 · 主页交互逻辑（hub.js）
   ========================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'wonder_arcade_stats_v1';
  var catalog = Array.isArray(window.GAMES_CATALOG) ? window.GAMES_CATALOG : [];
  var config = window.HUB_CONFIG || {};

  var state = {
    category: '全部',
    query: '',
    sort: 'featured'
  };

  /* ---------- 本地游玩记录（兼容 file:// 与隐私模式） ---------- */
  function loadStats() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { counts: {}, lastId: null, lastAt: {} };
      var parsed = JSON.parse(raw);
      return {
        counts: parsed && parsed.counts ? parsed.counts : {},
        lastId: parsed && parsed.lastId ? parsed.lastId : null,
        lastAt: parsed && parsed.lastAt ? parsed.lastAt : {}
      };
    } catch (e) {
      return { counts: {}, lastId: null, lastAt: {} };
    }
  }

  function saveStats(stats) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch (e) {
      // 忽略存储配额或隐私模式限制
    }
  }

  function recordPlay(gameId) {
    var stats = loadStats();
    stats.counts[gameId] = (stats.counts[gameId] || 0) + 1;
    stats.lastId = gameId;
    stats.lastAt[gameId] = Date.now();
    saveStats(stats);
    renderHeroAside();
  }

  /* ---------- 工具函数 ---------- */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function findById(id) {
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].id === id) return catalog[i];
    }
    return null;
  }

  function getCategories() {
    var seen = {};
    var list = ['全部'];
    for (var i = 0; i < catalog.length; i++) {
      var cat = catalog[i].category || '其他';
      if (!seen[cat]) {
        seen[cat] = true;
        list.push(cat);
      }
    }
    return list;
  }

  /* ---------- 定制封面渲染 ---------- */
  function renderCoverMarkup(item) {
    var type = item.coverType || 'emoji';

    if (type === 'jutland') {
      return (
        '<div class="card-cover art-jutland">' +
          '<img class="jt-sea-bg" src="./jutland/assets/sea_day.jpg" alt="" loading="lazy" draggable="false">' +
          '<div class="jt-grid" aria-hidden="true"></div>' +
          '<svg class="jt-arc" viewBox="0 0 320 200" aria-hidden="true">' +
            '<path d="M98 122 Q160 66 224 78" fill="none" stroke="#f4d37e" stroke-width="2" stroke-dasharray="5 4" opacity=".92"/>' +
            '<circle cx="224" cy="78" r="5" fill="#ff7d57" opacity=".95"/>' +
          '</svg>' +
          '<div class="jt-ships" aria-hidden="true">' +
            '<img class="jt-ship de" src="./jutland/assets/de_capital.png" alt="" loading="lazy" draggable="false">' +
            '<img class="jt-ship gb" src="./jutland/assets/gb_capital.png" alt="" loading="lazy" draggable="false">' +
          '</div>' +
          '<span class="jt-tag" aria-hidden="true">NORTH SEA · 1916</span>' +
        '</div>'
      );
    }

    if (type === 'xiangqi') {
      return (
        '<div class="card-cover art-xiangqi">' +
          '<div class="xq-grid" aria-hidden="true"></div>' +
          '<div class="xq-river" aria-hidden="true"><span>楚河</span><span>汉界</span></div>' +
          '<div class="xq-pieces" aria-hidden="true">' +
            '<span class="xq-piece red">帥</span>' +
            '<span class="xq-piece black">將</span>' +
          '</div>' +
        '</div>'
      );
    }

    if (type === 'merge') {
      var imgs = item.coverImages || [];
      var orbs = '';
      for (var i = 0; i < Math.min(imgs.length, 4); i++) {
        orbs += '<span class="merge-orb o' + (i + 1) + '"><img src="' + escapeHtml(imgs[i]) + '" alt="" loading="lazy" draggable="false"></span>';
      }
      return (
        '<div class="card-cover art-merge">' +
          '<div class="merge-stage" aria-hidden="true">' +
            '<span class="merge-crown"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M2.6 7.4 7 11.2 12 4.2l5 7 4.4-3.8-1.9 10.9a1 1 0 0 1-1 .8H5.5a1 1 0 0 1-1-.8L2.6 7.4Z"/><circle cx="2.6" cy="5.8" r="1.4"/><circle cx="12" cy="2.9" r="1.5"/><circle cx="21.4" cy="5.8" r="1.4"/></svg></span>' +
            '<div class="merge-ring"></div>' +
            orbs +
          '</div>' +
        '</div>'
      );
    }

    if (type === 'isml') {
      var pImgs = item.coverImages || [];
      var frames = '';
      for (var j = 0; j < Math.min(pImgs.length, 3); j++) {
        frames += '<div class="isml-frame f' + (j + 1) + '"><img src="' + escapeHtml(pImgs[j]) + '" alt="" loading="lazy" draggable="false"></div>';
      }
      return (
        '<div class="card-cover art-isml">' +
          '<div class="isml-triptych" aria-hidden="true">' + frames + '</div>' +
        '</div>'
      );
    }

    if (type === 'image' && item.coverImage) {
      return (
        '<div class="card-cover art-image">' +
          '<img src="' + escapeHtml(item.coverImage) + '" alt="' + escapeHtml(item.title) + ' 封面" loading="lazy">' +
        '</div>'
      );
    }

    var bg = item.coverBg || '#ece8de';
    var emoji = item.coverEmoji || '🎮';
    return (
      '<div class="card-cover art-emoji" style="background:' + escapeHtml(bg) + '">' +
        '<span class="art-emoji-icon" aria-hidden="true">' + escapeHtml(emoji) + '</span>' +
      '</div>'
    );
  }

  /* ---------- 渲染头部数据卡 ---------- */
  function renderHeroAside() {
    var totalEl = document.getElementById('statTotal');
    var gamesEl = document.getElementById('statGames');
    var playsEl = document.getElementById('statPlays');
    var lastEl = document.getElementById('lastPlayedBox');

    var stats = loadStats();
    var gameCount = 0;
    var totalPlays = 0;

    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].kind !== 'exhibit') gameCount++;
      totalPlays += stats.counts[catalog[i].id] || 0;
    }

    if (totalEl) totalEl.textContent = String(catalog.length);
    if (gamesEl) gamesEl.textContent = String(gameCount);
    if (playsEl) playsEl.textContent = String(totalPlays);

    if (lastEl) {
      var lastItem = stats.lastId ? findById(stats.lastId) : null;
      if (lastItem) {
        lastEl.innerHTML =
          '<a href="' + escapeHtml(lastItem.url) + '" data-play-id="' + escapeHtml(lastItem.id) + '">' +
            '<span>继续上次游玩</span>' +
            '<strong>' + escapeHtml(lastItem.title) + ' →</strong>' +
          '</a>';
      } else {
        var first = catalog[0];
        lastEl.innerHTML =
          '<span>不知道玩什么？</span>' +
          '<strong>' + (first ? '试试「' + escapeHtml(first.title) + '」' : '点右侧随机抽一款') + '</strong>';
      }
    }
  }

  /* ---------- 渲染分类标签 ---------- */
  function renderFilters() {
    var wrap = document.getElementById('filterTabs');
    if (!wrap) return;

    var cats = getCategories();
    var counts = { '全部': catalog.length };
    for (var i = 0; i < catalog.length; i++) {
      var c = catalog[i].category || '其他';
      counts[c] = (counts[c] || 0) + 1;
    }

    var html = '';
    for (var j = 0; j < cats.length; j++) {
      var name = cats[j];
      var active = state.category === name ? ' is-active' : '';
      html +=
        '<button type="button" class="filter-tab' + active + '" data-cat="' + escapeHtml(name) + '" aria-pressed="' + (state.category === name ? 'true' : 'false') + '">' +
          '<span>' + escapeHtml(name) + '</span>' +
          '<span class="filter-count">' + (counts[name] || 0) + '</span>' +
        '</button>';
    }
    wrap.innerHTML = html;
  }

  /* ---------- 过滤与排序 ---------- */
  function getFilteredItems() {
    var q = state.query.trim().toLowerCase();
    var stats = loadStats();

    var list = catalog.filter(function (item) {
      if (state.category !== '全部' && (item.category || '其他') !== state.category) {
        return false;
      }
      if (!q) return true;
      var haystack = [
        item.title,
        item.subtitle,
        item.summary,
        item.category,
        (item.tags || []).join(' ')
      ].join(' ').toLowerCase();
      return haystack.indexOf(q) !== -1;
    });

    if (state.sort === 'latest') {
      list.sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
    } else if (state.sort === 'popular') {
      list.sort(function (a, b) {
        var diff = (stats.counts[b.id] || 0) - (stats.counts[a.id] || 0);
        if (diff !== 0) return diff;
        return Number(b.featured) - Number(a.featured);
      });
    }
    return list;
  }

  /* ---------- 渲染作品卡片网格 ---------- */
  function renderGrid() {
    var grid = document.getElementById('cardsGrid');
    if (!grid) return;

    var items = getFilteredItems();
    var stats = loadStats();

    if (items.length === 0) {
      grid.innerHTML =
        '<div class="empty-state">' +
          '<h3>没有找到匹配的作品</h3>' +
          '<p>换个关键词试试，或者清空筛选查看全部收录内容。</p>' +
          '<button type="button" class="reset-btn" id="resetFilterBtn">显示全部作品</button>' +
        '</div>';
      var resetBtn = document.getElementById('resetFilterBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          state.category = '全部';
          state.query = '';
          var searchInput = document.getElementById('searchInput');
          if (searchInput) searchInput.value = '';
          updateSearchChrome();
          renderFilters();
          renderGrid();
        });
      }
      return;
    }

    var html = '';
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var plays = stats.counts[item.id] || 0;
      var ctaLabel = item.kind === 'exhibit' ? '进入展馆' : '立即开玩';
      var accent = item.accent || '#c84b31';
      var tagsHtml = '';
      var tags = item.tags || [];
      for (var t = 0; t < tags.length; t++) {
        tagsHtml += '<span class="tag">' + escapeHtml(tags[t]) + '</span>';
      }

      var playMeta = plays > 0
        ? '已玩 ' + plays + ' 次'
        : escapeHtml(item.duration || item.date || '');

      html +=
        '<article class="game-card" style="--card-accent:' + escapeHtml(accent) + '">' +
          '<a class="card-cover-link" href="' + escapeHtml(item.url) + '" data-play-id="' + escapeHtml(item.id) + '" aria-label="打开 ' + escapeHtml(item.title) + '">' +
            '<div class="cover-badges">' +
              '<span class="issue-pill">NO. ' + escapeHtml(item.issue || String(i + 1).padStart(2, '0')) + '</span>' +
              (item.badge ? '<span class="status-badge">' + escapeHtml(item.badge) + '</span>' : '') +
            '</div>' +
            renderCoverMarkup(item) +
          '</a>' +
          '<div class="card-body">' +
            '<div class="card-meta-row">' +
              '<span class="card-category">' + escapeHtml(item.category || '作品') + '</span>' +
              '<span class="card-play-meta">' + playMeta + '</span>' +
            '</div>' +
            '<h2 class="card-title"><a href="' + escapeHtml(item.url) + '" data-play-id="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + '</a></h2>' +
            (item.subtitle ? '<p class="card-subtitle">' + escapeHtml(item.subtitle) + '</p>' : '') +
            '<p class="card-summary">' + escapeHtml(item.summary || '') + '</p>' +
            (tagsHtml ? '<div class="card-tags">' + tagsHtml + '</div>' : '') +
            '<div class="card-footer">' +
              '<a class="play-cta" href="' + escapeHtml(item.url) + '" data-play-id="' + escapeHtml(item.id) + '">' +
                '<span>' + ctaLabel + '</span>' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>' +
              '</a>' +
              '<button type="button" class="card-icon-btn" data-detail-id="' + escapeHtml(item.id) + '" title="查看详情" aria-label="查看 ' + escapeHtml(item.title) + ' 详情">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>' +
              '</button>' +
              '<a class="card-icon-btn" href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener" data-play-id="' + escapeHtml(item.id) + '" title="在新标签页打开" aria-label="在新标签页打开 ' + escapeHtml(item.title) + '">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5h5v5"/><path d="M10 14 19 5"/><path d="M19 14v5h-14v-14h5"/></svg>' +
              '</a>' +
            '</div>' +
          '</div>' +
        '</article>';
    }

    // 仅在全部视图且无搜索词时展示「虚位以待」扩展卡片
    if (state.category === '全部' && !state.query.trim()) {
      var nextIssue = String(catalog.length + 1).padStart(2, '0');
      html +=
        '<button type="button" class="add-card" id="openGuideCard">' +
          '<span class="add-card-plus" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>' +
          '</span>' +
          '<small>NEXT ISSUE · NO. ' + escapeHtml(nextIssue) + '</small>' +
          '<h3>下一款小游戏虚位以待</h3>' +
          '<p>把新游戏文件夹放进目录，再往 games-data.js 加几行配置就能自动上架。</p>' +
        '</button>';
    }

    grid.innerHTML = html;
  }

  /* ---------- 弹窗控制 ---------- */
  var activeModal = null;

  function openModal(modalEl) {
    if (!modalEl) return;
    if (activeModal && activeModal !== modalEl) closeModal();
    activeModal = modalEl;
    modalEl.classList.add('is-open');
    modalEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  function closeModal() {
    if (!activeModal) return;
    activeModal.classList.remove('is-open');
    activeModal.setAttribute('aria-hidden', 'true');
    activeModal = null;
    document.body.classList.remove('modal-open');
  }

  function openDetailModal(item) {
    var modal = document.getElementById('detailModal');
    if (!modal || !item) return;

    var stats = loadStats();
    var plays = stats.counts[item.id] || 0;
    var ctaLabel = item.kind === 'exhibit' ? '进入展馆' : '立即开玩';

    document.getElementById('detailKicker').textContent = 'NO. ' + (item.issue || '--') + ' · ' + (item.category || '作品');
    document.getElementById('detailTitle').textContent = item.title;

    var highlightsHtml = '';
    if (Array.isArray(item.highlights) && item.highlights.length > 0) {
      highlightsHtml = '<ul class="modal-list">' + item.highlights.map(function (h) {
        return '<li>' + escapeHtml(h) + '</li>';
      }).join('') + '</ul>';
    }

    document.getElementById('detailBody').innerHTML =
      '<div class="modal-specs">' +
        '<div class="spec-box"><span>适合人数</span><strong>' + escapeHtml(item.players || '单人') + '</strong></div>' +
        '<div class="spec-box"><span>单局时长</span><strong>' + escapeHtml(item.duration || '自由') + '</strong></div>' +
        '<div class="spec-box"><span>游玩次数</span><strong>' + plays + ' 次</strong></div>' +
      '</div>' +
      '<p style="margin:0">' + escapeHtml(item.summary || '') + '</p>' +
      highlightsHtml;

    var launchBtn = document.getElementById('detailLaunchBtn');
    var blankBtn = document.getElementById('detailBlankBtn');
    launchBtn.href = item.url;
    launchBtn.textContent = ctaLabel + ' →';
    launchBtn.setAttribute('data-play-id', item.id);
    blankBtn.href = item.url;
    blankBtn.setAttribute('data-play-id', item.id);

    openModal(modal);
  }

  /* ---------- 搜索栏 UI 同步 ---------- */
  function updateSearchChrome() {
    var input = document.getElementById('searchInput');
    var clearBtn = document.getElementById('searchClear');
    var kbd = document.getElementById('searchKbd');
    var hasText = input && input.value.length > 0;
    if (clearBtn) clearBtn.hidden = !hasText;
    if (kbd) kbd.style.display = hasText ? 'none' : '';
  }

  /* ---------- 随机开玩 ---------- */
  function pickRandomGame() {
    var pool = catalog.filter(function (x) { return x.kind !== 'exhibit'; });
    if (pool.length === 0) pool = catalog;
    if (pool.length === 0) return;

    var stats = loadStats();
    // 尽量避开刚玩过的那一款，增加新鲜感
    if (pool.length > 1 && stats.lastId) {
      var others = pool.filter(function (x) { return x.id !== stats.lastId; });
      if (others.length > 0) pool = others;
    }

    var chosen = pool[Math.floor(Math.random() * pool.length)];
    recordPlay(chosen.id);
    window.location.href = chosen.url;
  }

  /* ---------- 初始化事件绑定 ---------- */
  function init() {
    if (config.siteTitle) {
      var brandTitle = document.getElementById('brandTitle');
      if (brandTitle) brandTitle.textContent = config.siteTitle;
    }
    if (config.siteSubtitle) {
      var brandSub = document.getElementById('brandSub');
      if (brandSub) brandSub.textContent = config.siteSubtitle;
    }
    if (config.issueLabel) {
      var kickerText = document.getElementById('heroKickerText');
      if (kickerText) kickerText.textContent = config.issueLabel;
    }
    if (config.tagline) {
      var heroTitle = document.getElementById('heroTitle');
      if (heroTitle) heroTitle.textContent = config.tagline;
    }
    if (config.description) {
      var heroDesc = document.getElementById('heroDesc');
      if (heroDesc) heroDesc.textContent = config.description;
    }

    renderHeroAside();
    renderFilters();
    renderGrid();

    // 分类筛选
    var filterTabs = document.getElementById('filterTabs');
    if (filterTabs) {
      filterTabs.addEventListener('click', function (e) {
        var btn = e.target.closest('.filter-tab');
        if (!btn) return;
        state.category = btn.getAttribute('data-cat') || '全部';
        renderFilters();
        renderGrid();
      });
    }

    // 排序
    var sortSelect = document.getElementById('sortSelect');
    if (sortSelect) {
      sortSelect.addEventListener('change', function () {
        state.sort = sortSelect.value;
        renderGrid();
      });
    }

    // 搜索
    var searchInput = document.getElementById('searchInput');
    var searchClear = document.getElementById('searchClear');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.query = searchInput.value;
        updateSearchChrome();
        renderGrid();
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        state.query = '';
        updateSearchChrome();
        renderGrid();
      });
    }

    // 全局点击代理（记录游玩 / 详情弹窗 / 收录指南）
    document.addEventListener('click', function (e) {
      var playLink = e.target.closest('[data-play-id]');
      if (playLink) {
        var pid = playLink.getAttribute('data-play-id');
        if (pid) recordPlay(pid);
      }

      var detailBtn = e.target.closest('[data-detail-id]');
      if (detailBtn) {
        var did = detailBtn.getAttribute('data-detail-id');
        openDetailModal(findById(did));
        return;
      }

      if (e.target.closest('#openGuideBtn') || e.target.closest('#openGuideCard')) {
        openModal(document.getElementById('guideModal'));
        return;
      }

      if (e.target.closest('[data-close-modal]') || (activeModal && e.target === activeModal)) {
        closeModal();
      }
    });

    // 随机开玩按钮
    var randomBtn = document.getElementById('randomBtn');
    if (randomBtn) {
      randomBtn.addEventListener('click', pickRandomGame);
    }

    // 快捷键：/ 聚焦搜索，Esc 关闭弹窗
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && activeModal) {
        closeModal();
        return;
      }
      if (e.key === '/' && !activeModal && document.activeElement !== searchInput) {
        var tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          if (searchInput) searchInput.focus();
        }
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
