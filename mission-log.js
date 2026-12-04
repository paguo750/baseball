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
