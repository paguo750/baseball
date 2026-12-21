/* ぱぐスタ ミッション記録スクリプト
 * ページ閲覧カテゴリとコメント投稿を、端末内（localStorage）に日次でカウントする。
 * 個人を特定する情報は一切送らない・保存しない（端末内カウントのみ）。
 * 球団運営ゲーム v11 のミッション判定がキー pugstaMissionLog を読む。
 */
(function () {
  'use strict';
  var KEY = 'pugstaMissionLog';
  var CATS = ['news', 'players', 'compare', 'draft', 'board', 'comment', 'game'];

  function todayKey() {
    var d = new Date();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object') ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function increment(cat) {
    try {
      var obj = load();
      var t = todayKey();
      if (!obj[t] || typeof obj[t] !== 'object') obj[t] = {};
      CATS.forEach(function (c) {
        if (typeof obj[t][c] !== 'number') obj[t][c] = 0;
      });
      obj[t][cat] += 1;
      // 直近35日分だけ保持する（肥大化防止）
      var keys = Object.keys(obj).sort();
      while (keys.length > 35) {
        delete obj[keys.shift()];
      }
      localStorage.setItem(KEY, JSON.stringify(obj));
    } catch (e) {
      /* localStorage が使えない環境では何もしない */
    }
  }

  function categoryOf(path) {
    if (path === '/game/board.html' || path === '/board.html') return 'board';
    if (path.indexOf('/game/') === 0) return 'game';
    if (/^\/news\/\d{4}-\d{2}-\d{2}-.+\.html$/.test(path)) return 'news';
    if (path === '/players/compare.html') return 'compare';
    if (path === '/players.html' || path.indexOf('/players/') === 0) return 'players';
    if (path.indexOf('/draft/') === 0) return 'draft';
    return null;
  }

  var cat = categoryOf(location.pathname);
  if (cat) increment(cat);

  /* コメント投稿の完了検知：Waline（paguo-waline.vercel.app）への
   * POST /api/comment が成功（errno===0）したら comment を +1 する。 */
  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = '';
      var method = '';
      try {
        url = (typeof input === 'string') ? input : (input && input.url) || '';
        method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      } catch (e) { /* noop */ }
      var p = origFetch.apply(this, arguments);
      if (method === 'POST' && url.indexOf('paguo-waline.vercel.app') !== -1 && /\/api\/comment(\?|$)/.test(url)) {
        p.then(function (res) {
          try {
            if (res && res.ok && res.clone) {
              res.clone().json().then(function (j) {
                if (j && j.errno === 0) increment('comment');
              }).catch(function () { /* noop */ });
            }
          } catch (e) { /* noop */ }
        }).catch(function () { /* noop */ });
      }
      return p;
    };
  }
})();

/* ぱぐスタP（Ikeda 2026-12-21）：ポイント・称号・デイリーミッション・
 * 連続ログイン。保存は端末内のみ（キー pagusta-points-v1、ドラフト
 * メーカーの加算記録 total/days と同じ器を拡張する。既存データは消さない）。
 * ヘッダーのすぐ下に細い固定帯を出し、タップで個人ハブ /points/ へ。
 * 個人を特定する情報は送らない・保存しない。 */
(function () {
  'use strict';
  var PKEY = 'pagusta-points-v1';
  // Ikeda 2026-12-21 15:26「ポイントもまだつけないでほしい」：
  // 付与だけ停止し、既存記録は消さない。再開はこの値を true に戻す。
  var POINTS_ENABLED = false;
  var TITLES = [
    [0, '入団したて'], [10, '二軍の星'], [30, '一軍登録'],
    [70, '一軍の顔'], [150, 'レギュラー'], [300, '中軸・守護神'],
    [600, '球宴出場'], [1200, 'タイトルホルダー'], [2500, 'MVP級'],
    [5000, '球団の顔'], [12000, 'レジェンド'], [25000, '殿堂入り'],
    [50000, '永久欠番級'], [100000, 'ぱぐスタの神様']
  ];
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) +
      '-' + ('0' + d.getDate()).slice(-2);
  }
  function shiftKey(key, days) {
    var p = key.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2] + days);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) +
      '-' + ('0' + d.getDate()).slice(-2);
  }
  function load() {
    var s = { total: 0, days: {}, login: {}, missions: {} };
    try {
      var raw = localStorage.getItem(PKEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (typeof o.total === 'number' && isFinite(o.total) && o.total >= 0)
            s.total = Math.floor(o.total);
          ['days', 'login', 'missions'].forEach(function (k) {
            if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]))
              s[k] = o[k];
          });
        }
      }
    } catch (e) {}
    return s;
  }
  function save(s) {
    try { localStorage.setItem(PKEY, JSON.stringify(s)); } catch (e) {}
  }
  function titleOf(total) {
    var cur = TITLES[0], next = null;
    for (var i = 0; i < TITLES.length; i++) {
      if (total >= TITLES[i][0]) cur = TITLES[i];
      else { next = TITLES[i]; break; }
    }
    return { name: cur[1], at: cur[0],
             nextName: next ? next[1] : null,
             nextAt: next ? next[0] : null,
             toNext: next ? next[0] - total : 0 };
  }
  function missionLogToday() {
    try {
      var o = JSON.parse(localStorage.getItem('pugstaMissionLog') || '{}');
      return (o && o[todayKey()]) || {};
    } catch (e) { return {}; }
  }
  // デイリーミッション定義（1日1回ずつ。合計の目安は1日10〜20P）
  function missionDefs(s) {
    var log = missionLogToday();
    var draftDone = !!(s.days[todayKey()] &&
      Object.keys(s.days[todayKey()]).length);
    return [
      { id: 'login', label: '今日ぱぐスタに来る（連続ログイン）',
        pts: 2 + (s.login.streak >= 30 ? 2 : s.login.streak >= 7 ? 1 : 0),
        done: true, href: '/' },
      { id: 'news', label: '野球ニュースを1本読む', pts: 2,
        done: (log.news || 0) >= 1, href: '/news/' },
      { id: 'players', label: '選手名鑑を1人見る', pts: 2,
        done: (log.players || 0) >= 1, href: '/players/' },
      { id: 'draft', label: 'ベストドラフトメーカーを1回終える', pts: 3,
        done: draftDone, href: '/draft/maker.html' },
      { id: 'board', label: '掲示板か投票をのぞく', pts: 1,
        done: (log.board || 0) >= 1 ||
          location.pathname.indexOf('/vote/') === 0, href: '/board.html' }
    ];
  }
  function refresh() {
    var s = load();
    if (!POINTS_ENABLED) return s;
    var today = todayKey();
    var changed = false;
    // 連続ログイン
    if (s.login.last !== today) {
      s.login.streak = (s.login.last === shiftKey(today, -1))
        ? (s.login.streak || 0) + 1 : 1;
      s.login.last = today;
      if (!s.login.best || s.login.streak > s.login.best)
        s.login.best = s.login.streak;
      changed = true;
    }
    // デイリーミッション加算（達成済みで未加算のものだけ）
    if (!s.missions[today]) s.missions[today] = {};
    missionDefs(s).forEach(function (m) {
      if (m.done && !s.missions[today][m.id]) {
        s.missions[today][m.id] = m.pts;
        s.total += m.pts;
        changed = true;
      }
    });
    // 古い記録は90日分だけ残す（合計・連続記録はそのまま）
    ['days', 'missions'].forEach(function (k) {
      var keys = Object.keys(s[k]).sort();
      while (keys.length > 90) { delete s[k][keys.shift()]; changed = true; }
    });
    if (changed) save(s);
    return s;
  }
  function strip(s) {
    if (document.getElementById('pagusta-p-strip')) return;
    var header = document.querySelector('header.hb');
    if (!header || !header.parentNode) return;
    var t = titleOf(s.total);
    var defs = missionDefs(s);
    var doneCount = defs.filter(function (m) {
      return s.missions[todayKey()] && s.missions[todayKey()][m.id];
    }).length;
    var a = document.createElement('a');
    a.id = 'pagusta-p-strip';
    a.href = '/points/';
    a.setAttribute('aria-label', POINTS_ENABLED
      ? 'ぱぐスタP ' + s.total + 'ポイント、称号' + t.name + '。使い道は順次展開。個人ポイントハブへ'
      : 'ぱぐスタPは準備中です。個人ポイントハブへ');
    a.style.cssText =
      'display:flex;justify-content:center;align-items:center;gap:.6em;' +
      'flex-wrap:wrap;background:#fdf3d7;color:#5a4300;' +
      'border-bottom:1px solid #e3cf8f;padding:.32em .8em;' +
      'font-size:.82rem;font-weight:700;text-decoration:none;' +
      'position:sticky;z-index:99;line-height:1.5';
    a.style.top = (header.offsetHeight || 0) + 'px';
    a.innerHTML = POINTS_ENABLED
      ? '<span>🐾 ぱぐスタP <b>' + s.total.toLocaleString('ja-JP') +
        'P</b></span><span>' + t.name + '</span>' +
        '<span>ミッション ' + doneCount + '/' + defs.length + '</span>' +
        '<span aria-hidden="true">›</span>'
      : '<span>🐾 ぱぐスタP</span><span><b>準備中</b></span>' +
        '<span aria-hidden="true">›</span>';
    header.parentNode.insertBefore(a, header.nextSibling);
  }
  var state = refresh();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { strip(state); });
  } else {
    strip(state);
  }
  // 個人ハブ（/points/）用API
  window.PagustaP = {
    load: load, save: save, refresh: refresh, titleOf: titleOf,
    missionDefs: missionDefs, todayKey: todayKey, TITLES: TITLES,
    enabled: POINTS_ENABLED
  };
})();
