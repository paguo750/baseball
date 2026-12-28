/* ぱぐスタ ミッション記録スクリプト
 * ページ閲覧カテゴリとコメント投稿を、端末内（localStorage）に日次でカウントする。
 * 個人を特定する情報は一切送らない・保存しない（端末内カウントのみ）。
 * 球団運営ゲーム v11 のミッション判定がキー pugstaMissionLog を読む。
 */
(function () {
  'use strict';
  var KEY = 'pugstaMissionLog';
  var CATS = ['news', 'players', 'compare', 'draft', 'board', 'comment', 'game', 'scores', 'yosou'];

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
    if (path === '/scores.html') return 'scores';
    if (path.indexOf('/yosou/') === 0) return 'yosou';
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
                if (j && j.errno === 0 && (location.pathname === '/board.html' || location.pathname === '/game/board.html')) increment('comment');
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
 * ヘッダーのすぐ下に細い固定帯を出し、タップで個人ページ /points/ へ。
 * 個人を特定する情報は送らない・保存しない。 */
(function () {
  'use strict';
  var PKEY = 'pagusta-points-v1';
  // Ikeda 2026-12-21 15:26「ポイントもまだつけないでほしい」：
  // 付与だけ停止し、既存記録は消さない。再開はこの値を true に戻す。
  var POINTS_ENABLED = true;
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
  // ショップ特典（Ikeda 2026-12-21〜22：消費型。2011年以前のドラフトは
  // 1年分30Pで個別交換（2012年以降は無料）。称号は累計獲得 earned で
  // 判定し、消費しても下がらない。残高 total は消費で減る）
  // 救済C（Ikeda 2026-12-22）：移行期間中は2005〜2011年も無料（2000〜2004年は期間中も購入制）。
  // 期間終了後は日付で自動的に1年30Pの購入制へ切り替わる。
  // Ikeda 2026-12-22確定：2026年12月31日まで全解放、2027年1月1日から購入制
  var FREE_UNTIL = '2026-12-31';
  function isFreePeriod() { return todayKey() <= FREE_UNTIL; }
  var SHOP_ITEMS = [2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008,
                    2009, 2010, 2011].map(function (y) {
    return { id: 'draft-' + y, label: y + '年ドラフト解放', cost: 30 };
  });
  // ポイント配布・消費の集計（Ikeda 2026-12-23）：受け取った／使った瞬間に
  // ポイント数入りのGA4イベントを送る（例 pagusta_claim_2p）。
  // イベント数×ポイント数で配布・消費の合計が計算できる。
  // 個人を特定する情報は送らない（ポイント数・種別・残高のみ）。
  function trackPoints(kind, pts, source, total) {
    pts = Math.floor(pts);
    if (!(pts > 0)) return;
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'pagusta_' + kind + '_' + pts + 'p', {
          points: pts, value: pts, source: source || '',
          total_after: total, transport_type: 'beacon'
        });
      }
    } catch (e) {}
  }
  function load() {
    var s = { total: 0, earned: 0, unlocks: {}, days: {}, login: {},
              missions: {}, awards: {}, cumulative: {} };
    try {
      var raw = localStorage.getItem(PKEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (typeof o.total === 'number' && isFinite(o.total) && o.total >= 0)
            s.total = Math.floor(o.total);
          // 既存データ移行：earned が無ければ累計＝残高として引き継ぐ
          s.earned = (typeof o.earned === 'number' && isFinite(o.earned) &&
                      o.earned >= 0) ? Math.floor(o.earned) : s.total;
          if (s.earned < s.total) s.earned = s.total;
          ['days', 'login', 'missions', 'unlocks', 'awards', 'cumulative'].forEach(function (k) {
            if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]))
              s[k] = o[k];
          });
        }
      }
    } catch (e) {}
    return s;
  }
  function isUnlocked(id, s) {
    s = s || load();
    return !!(s.unlocks && s.unlocks[id]);
  }
  // ショップ交換：残高から cost を引いて特典を解放する。
  // 称号判定の累計 earned は減らさない。
  function spend(id) {
    var item = null;
    SHOP_ITEMS.forEach(function (x) { if (x.id === id) item = x; });
    var s = refresh();
    if (!item) return { ok: false, reason: 'unknown', total: s.total, earned: s.earned };
    if (isUnlocked(id, s))
      return { ok: false, reason: 'already', total: s.total, earned: s.earned };
    if (s.total < item.cost)
      return { ok: false, reason: 'short', total: s.total, earned: s.earned,
               cost: item.cost };
    s.total -= item.cost;
    s.unlocks[id] = todayKey();
    save(s);
    trackPoints('spend', item.cost, 'shop-' + id, s.total);
    return { ok: true, total: s.total, earned: s.earned, cost: item.cost };
  }
  // 汎用消費（Ikeda 2026-12-22：育成ゲームのルーレット1回2P・
  // アイテム購入など）。残高 total だけを減らし、称号判定の累計
  // earned は減らさない。残高不足なら何も引かずに short を返す。
  function spendPoints(cost, source) {
    cost = Math.floor(cost);
    var s = refresh();
    if (!(cost > 0))
      return { ok: false, reason: 'invalid', total: s.total, earned: s.earned };
    if (s.total < cost)
      return { ok: false, reason: 'short', total: s.total, earned: s.earned,
               cost: cost };
    s.total -= cost;
    save(s);
    trackPoints('spend', cost, source || 'spend-points', s.total);
    updateStrip(s);
    return { ok: true, total: s.total, earned: s.earned, cost: cost };
  }
  function save(s) {
    try { localStorage.setItem(PKEY, JSON.stringify(s)); } catch (e) {}
  }
  function titleOf(earned) { // 称号は累計獲得で判定
    var cur = TITLES[0], next = null;
    for (var i = 0; i < TITLES.length; i++) {
      if (earned >= TITLES[i][0]) cur = TITLES[i];
      else { next = TITLES[i]; break; }
    }
    return { name: cur[1], at: cur[0],
             nextName: next ? next[1] : null,
             nextAt: next ? next[0] : null,
             toNext: next ? next[0] - earned : 0 };
  }
  function missionLogToday() {
    try {
      var o = JSON.parse(localStorage.getItem('pugstaMissionLog') || '{}');
      return (o && o[todayKey()]) || {};
    } catch (e) { return {}; }
  }
  // デイリーミッション定義（1日1回ずつ。合計の目安は1日10〜20P）
  function missionDefs(s) {
    s = s || load();
    var log = missionLogToday();
    var claimedToday = (s.missions && s.missions[todayKey()]) || {};
    return [
      { id: 'comment', label: '掲示板にコメントをする', pts: 3,
        done: (log.comment || 0) >= 1, href: '/board.html' },
      { id: 'news', label: 'ニュースを一つ見る', pts: 2,
        done: (log.news || 0) >= 1, href: '/news/' },
      { id: 'scores', label: '試合結果を確認する', pts: 1,
        done: (log.scores || 0) >= 1, href: '/scores.html' },
      { id: 'yosou', label: '勝敗予想をする', pts: 2,
        done: (log.yosou || 0) >= 1, href: '/yosou/' },
      { id: 'players', label: '選手名鑑を見る', pts: 2,
        done: (log.players || 0) >= 1, href: '/players/' }
    ].map(function (m) {
      m.claimed = !!claimedToday[m.id];
      m.claimable = m.done && !m.claimed;
      return m;
    });
  }
  // ログインボーナス（Ikeda 2026-12-23）：毎日1回、受け取るボタンを
  // 押したときに付与（自動付与ではない）。
  // 通常2P、7日連続ごとの日は合計5P、30日連続は合計10P、
  // 100日連続は合計20P。記録は awards[日付]['login-bonus'] に置き、
  // 引継ぎコード（awards含む）でも二重付与しない。称号判定 earned にも加算。
  var lastLoginGrant = 0;
  function loginBonusPts(streak) {
    if (streak > 0 && streak % 100 === 0) return 20;
    if (streak > 0 && streak % 30 === 0) return 10;
    if (streak > 0 && streak % 7 === 0) return 5;
    return 2;
  }
  function loginBonusInfo(s) {
    s = s || load();
    var today = todayKey();
    var streak = s.login.streak || 0;
    var todayPts = (s.awards[today] && s.awards[today]['login-bonus']) || 0;
    var targets = [];
    [7, 30, 100].forEach(function (n) {
      var t = streak < n ? n : (Math.floor(streak / n) + 1) * n;
      targets.push(t);
    });
    var nextAt = Math.min.apply(null, targets);
    return { streak: streak, best: s.login.best || 0,
             todayPts: todayPts, claimed: !!todayPts,
             availablePts: todayPts ? 0 : loginBonusPts(streak || 1),
             justGranted: lastLoginGrant,
             bonusTotal: s.login.bonusTotal || 0,
             nextAt: nextAt, nextPts: loginBonusPts(nextAt),
             daysToNext: Math.max(0, nextAt - streak) };
  }
  // 累計ミッション（Ikeda 2026-12-23）：デイリーミッション・
  // ログインボーナスとは別枠。通算の行動回数が節目に届くたび一度だけ付与。
  // 回数は pugstaMissionLog（直近35日）と awards のログイン記録から
  // 差分だけを cumulative.counts へ積み上げる（seen で二重計上を防ぐ。
  // 開始時点では直近35日分がそのまま通算に引き継がれる）。
  // 付与済み節目は cumulative.awarded に記録し、引継ぎコードにも含める。
  var CUMULATIVE_DEFS = [
    { id: 'news', label: 'ニュースを読む', unit: '件', href: '/news/',
      tiers: [[10, 5], [50, 10], [100, 20], [300, 50]] },
    { id: 'players', label: '選手名鑑を見る', unit: '件', href: '/players/',
      tiers: [[10, 5], [50, 10], [100, 20], [300, 50]] },
    { id: 'scores', label: '試合結果を確認する', unit: '回', href: '/scores.html',
      tiers: [[10, 5], [50, 10], [100, 20]] },
    { id: 'comment', label: '掲示板にコメントする', unit: '件', href: '/board.html',
      tiers: [[1, 5], [5, 10], [20, 20], [50, 50]] },
    { id: 'yosou', label: '勝敗予想・順位予想を見る', unit: '回', href: '/yosou/',
      tiers: [[5, 5], [20, 10], [50, 20]] },
    { id: 'login', label: 'ログインする', unit: '日', href: '/points/login-bonus/',
      tiers: [[7, 10], [30, 30], [100, 100]] }
  ];
  function cumulativeState(s) {
    if (!s.cumulative || typeof s.cumulative !== 'object') s.cumulative = {};
    ['counts', 'seen', 'awarded'].forEach(function (k) {
      if (!s.cumulative[k] || typeof s.cumulative[k] !== 'object' ||
          Array.isArray(s.cumulative[k])) s.cumulative[k] = {};
    });
    return s.cumulative;
  }
  function cumulativeMissions(s) {
    s = s || load();
    var c = cumulativeState(s);
    return CUMULATIVE_DEFS.map(function (d) {
      var count = c.counts[d.id] || 0;
      var tiers = d.tiers.map(function (t) {
        var awarded = !!c.awarded[d.id + '-' + t[0]];
        return { target: t[0], pts: t[1], done: count >= t[0],
                 awarded: awarded,
                 claimable: count >= t[0] && !awarded };
      });
      var next = null;
      tiers.forEach(function (t) { if (!next && !t.done) next = t; });
      return { id: d.id, label: d.label, unit: d.unit, href: d.href,
               count: count, tiers: tiers, next: next,
               claimablePts: tiers.reduce(function (a, t) {
                 return a + (t.claimable ? t.pts : 0);
               }, 0),
               prevTarget: next ? (tiers[tiers.indexOf(next) - 1] || {target:0}).target
                                 : tiers[tiers.length - 1].target };
    });
  }
  function refreshCumulative(s) {
    var c = cumulativeState(s);
    var changed = false;
    var log = {};
    try { log = JSON.parse(localStorage.getItem('pugstaMissionLog') || '{}') || {}; }
    catch (e) { log = {}; }
    CUMULATIVE_DEFS.forEach(function (d) {
      if (d.id === 'login') return;
      Object.keys(log).forEach(function (date) {
        var n = (log[date] && log[date][d.id]) || 0;
        if (!c.seen[date] || typeof c.seen[date] !== 'object') c.seen[date] = {};
        var seen = c.seen[date][d.id] || 0;
        if (n > seen) {
          c.counts[d.id] = (c.counts[d.id] || 0) + (n - seen);
          c.seen[date][d.id] = n;
          changed = true;
        }
      });
    });
    // ログイン累計日数：来た日を数える（過去分は awards の
    // ログインボーナス記録日から引き継ぐ）
    if (s.login && s.login.last) {
      var ld = s.login.last;
      if (!c.seen[ld] || typeof c.seen[ld] !== 'object') c.seen[ld] = {};
      if (!c.seen[ld].login) {
        c.seen[ld].login = 1;
        c.counts.login = (c.counts.login || 0) + 1;
        changed = true;
      }
    }
    Object.keys(s.awards).forEach(function (date) {
      if (s.awards[date] && s.awards[date]['login-bonus']) {
        if (!c.seen[date] || typeof c.seen[date] !== 'object') c.seen[date] = {};
        if (!c.seen[date].login) {
          c.seen[date].login = 1;
          c.counts.login = (c.counts.login || 0) + 1;
          changed = true;
        }
      }
    });
    // seen は直近90日分だけ残す（counts 本体は消さない）
    var seenKeys = Object.keys(c.seen).sort();
    while (seenKeys.length > 90) { delete c.seen[seenKeys.shift()]; changed = true; }
    // 節目ボーナスは自動付与しない（Ikeda 2026-12-23）。
    // 受け取るボタン（claimCumulative）を押したときに一度だけ付与。
    return changed;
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
    // ログインボーナス・デイリーミッションは自動加算しない
    // （Ikeda 2026-12-23）。受け取るボタンを押したときに加算する
    // （claimLoginBonus / claimMission）。既に自動付与で受け取った
    // 分の記録はそのまま残り、二重付与しない。
    if (!s.awards[today] || typeof s.awards[today] !== 'object')
      s.awards[today] = {};
    if (!s.missions[today]) s.missions[today] = {};
    if (refreshCumulative(s)) changed = true;
    // 古い記録は90日分だけ残す（合計・連続記録はそのまま）
    ['days', 'missions', 'awards'].forEach(function (k) {
      var keys = Object.keys(s[k]).sort();
      while (keys.length > 90) { delete s[k][keys.shift()]; changed = true; }
    });
    if (changed) save(s);
    return s;
  }
  // 受け取るボタンで加算（Ikeda 2026-12-23）。
  // 付与できたら {added:pts,total,earned}、済んでいたら
  // {added:0,already:true,...}、未達成なら {added:0,notReady:true,...}。
  function claimLoginBonus() {
    var s = refresh();
    if (!POINTS_ENABLED)
      return { added: 0, paused: true, total: s.total, earned: s.earned };
    var today = todayKey();
    if (!s.awards[today] || typeof s.awards[today] !== 'object')
      s.awards[today] = {};
    if (s.awards[today]['login-bonus'])
      return { added: 0, already: true, total: s.total, earned: s.earned };
    var pts = loginBonusPts(s.login.streak || 1);
    s.awards[today]['login-bonus'] = pts;
    s.total += pts;
    s.earned += pts;
    s.login.lastBonusDate = today;
    s.login.lastBonusPts = pts;
    s.login.bonusTotal = (s.login.bonusTotal || 0) + pts;
    lastLoginGrant = pts;
    save(s);
    trackPoints('claim', pts, 'login-bonus', s.total);
    updateStrip(s);
    return { added: pts, total: s.total, earned: s.earned };
  }
  function claimMission(id) {
    var s = refresh();
    if (!POINTS_ENABLED)
      return { added: 0, paused: true, total: s.total, earned: s.earned };
    var today = todayKey();
    if (!s.missions[today]) s.missions[today] = {};
    var m = null;
    missionDefs(s).forEach(function (d) { if (d.id === id) m = d; });
    if (!m || !m.done)
      return { added: 0, notReady: true, total: s.total, earned: s.earned };
    if (s.missions[today][id])
      return { added: 0, already: true, total: s.total, earned: s.earned };
    s.missions[today][id] = m.pts;
    s.total += m.pts;
    s.earned += m.pts;
    save(s);
    trackPoints('claim', m.pts, 'mission-' + id, s.total);
    updateStrip(s);
    return { added: m.pts, total: s.total, earned: s.earned };
  }
  function claimCumulative(id) {
    var s = refresh();
    if (!POINTS_ENABLED)
      return { added: 0, paused: true, total: s.total, earned: s.earned };
    var c = cumulativeState(s);
    var added = 0;
    cumulativeMissions(s).forEach(function (m) {
      if (id && m.id !== id) return;
      m.tiers.forEach(function (t) {
        var key = m.id + '-' + t.target;
        if (t.claimable && !c.awarded[key]) {
          c.awarded[key] = t.pts;
          added += t.pts;
        }
      });
    });
    if (!added)
      return { added: 0, notReady: true, total: s.total, earned: s.earned };
    s.total += added;
    s.earned += added;
    save(s);
    trackPoints('claim', added, 'cumulative-' + (id || 'all'), s.total);
    updateStrip(s);
    return { added: added, total: s.total, earned: s.earned };
  }
  // ドラフトメーカー1000人達成記念プレゼント（Ikeda 2026-12-23）：
  // クリスマスプレゼントも兼ねて、2026年12月23日〜25日だけ、ぱぐスタPページの
  // 「ドラフトメーカー、1000人達成記念プレゼント」リンクを押すと
  // 100Pを1人1回だけ付与する。期間外は付与しない。
  // 受け取り記録は cumulative.awarded（引継ぎコードにも含まれる
  // 一度きりの記録）に置き、日をまたいでも二重付与しない。
  // 集計：受け取り瞬間に pagusta_claim_100p（source=
  // draft-maker-1000-present）と専用イベント
  // pagusta_draft1000_present を送る。GA4で専用イベントの
  // イベント数を数えると、受け取った人数（端末数）が分かる。
  var PRESENT = { id: 'draft-maker-1000-present', pts: 100,
                  from: '2026-12-23', until: '2026-12-25',
                  hideAfter: '2026-12-31' };
  function presentInfo(s) {
    s = s || load();
    var today = todayKey();
    var c = cumulativeState(s);
    var claimed = !!c.awarded[PRESENT.id] ||
      Object.keys(s.awards).some(function (d) {
        return s.awards[d] && s.awards[d][PRESENT.id];
      });
    return { id: PRESENT.id, pts: PRESENT.pts,
             from: PRESENT.from, until: PRESENT.until,
             claimed: claimed,
             inPeriod: today >= PRESENT.from && today <= PRESENT.until,
             ended: today > PRESENT.until,
             visible: today <= PRESENT.hideAfter,
             claimable: POINTS_ENABLED && !claimed &&
               today >= PRESENT.from && today <= PRESENT.until };
  }
  function claimPresent() {
    var s = refresh();
    if (!POINTS_ENABLED)
      return { added: 0, paused: true, total: s.total, earned: s.earned };
    var info = presentInfo(s);
    if (info.claimed)
      return { added: 0, already: true, total: s.total, earned: s.earned };
    if (!info.inPeriod)
      return { added: 0, ended: info.ended, notReady: !info.ended,
               total: s.total, earned: s.earned };
    var today = todayKey();
    if (!s.awards[today] || typeof s.awards[today] !== 'object')
      s.awards[today] = {};
    s.awards[today][PRESENT.id] = PRESENT.pts;
    cumulativeState(s).awarded[PRESENT.id] = PRESENT.pts;
    s.total += PRESENT.pts;
    s.earned += PRESENT.pts;
    save(s);
    trackPoints('claim', PRESENT.pts, PRESENT.id, s.total);
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'pagusta_draft1000_present', {
          points: PRESENT.pts, value: PRESENT.pts, source: PRESENT.id,
          total_after: s.total, transport_type: 'beacon'
        });
      }
    } catch (e) {}
    updateStrip(s);
    return { added: PRESENT.pts, total: s.total, earned: s.earned };
  }
  function claimableTotal(s) {
    s = s || load();
    var n = 0;
    var lb = loginBonusInfo(s);
    if (!lb.claimed) n += lb.availablePts;
    missionDefs(s).forEach(function (m) { if (m.claimable) n += m.pts; });
    cumulativeMissions(s).forEach(function (m) { n += m.claimablePts; });
    return n;
  }
  // 1日1回だけの付与（Ikeda 2026-12-22：球団運営ゲームで優勝したら5P）。
  // 記録は awards[日付][id] に置く。ドラフトメーカーの加算記録 days とは
  // 別枠なので、互いの1日1回判定を潰し合わない。
  // 付与できたら {added:pts,total,earned}、今日分が済んでいたら
  // {added:0,already:true,total,earned} を返す。
  function awardOnce(id, pts) {
    var s = refresh();
    if (!POINTS_ENABLED)
      return { added: 0, paused: true, total: s.total, earned: s.earned };
    var today = todayKey();
    if (!s.awards[today] || typeof s.awards[today] !== 'object')
      s.awards[today] = {};
    if (s.awards[today][id])
      return { added: 0, already: true, total: s.total, earned: s.earned };
    s.awards[today][id] = pts;
    s.total += pts;
    s.earned += pts;
    save(s);
    trackPoints('claim', pts, id, s.total);
    updateStrip(s);
    return { added: pts, total: s.total, earned: s.earned };
  }
  function updateStrip(s) {
    var link = document.getElementById('pagusta-p-strip-total');
    if (!link || !POINTS_ENABLED) return;
    link.innerHTML = '🐾 ぱぐスタP <b style="color:#ffd968">' +
      s.total.toLocaleString('ja-JP') + 'P</b> ' + titleOf(s.earned).name;
    var earn = document.getElementById('pagusta-p-strip-earn');
    if (earn) {
      var defs = missionDefs(s);
      var doneCount = defs.filter(function (m) { return m.done; }).length;
      earn.textContent = claimableTotal(s) > 0
        ? '🎁 受け取れるポイントあり'
        : 'ポイントを貯める ' + doneCount + '/' + defs.length;
    }
  }
  function strip(s) {
    if (document.getElementById('pagusta-p-strip')) return;
    var header = document.querySelector('header.hb');
    if (!header || !header.parentNode) return;
    var t = titleOf(s.earned);
    var defs = missionDefs(s);
    var doneCount = defs.filter(function (m) { return m.done; }).length;
    var bar = document.createElement('div');
    bar.id = 'pagusta-p-strip';
    bar.style.cssText =
      'display:flex;justify-content:space-between;align-items:center;gap:.6em;' +
      'background:linear-gradient(90deg,#0d1f33,#16324f 55%,#1d4066);' +
      'color:#fdf3d7;border-bottom:2px solid #c9a227;' +
      'padding:.34em .8em;font-size:.86rem;font-weight:700;' +
      'position:sticky;z-index:99;line-height:1.5';
    bar.style.top = (header.offsetHeight || 0) + 'px';
    var left = POINTS_ENABLED
      ? '🐾 ぱぐスタP <b style="color:#ffd968">' +
        s.total.toLocaleString('ja-JP') + 'P</b> ' + t.name
      : '🐾 ぱぐスタP <b style="color:#ffd968">準備中</b>';
    bar.innerHTML =
      '<a id="pagusta-p-strip-total" href="/points/" style="color:#fdf3d7;text-decoration:none;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis" ' +
      'aria-label="ぱぐスタPページへ">' + left + '</a>' +
      '<a id="pagusta-p-strip-earn" href="/points/missions/" style="background:#c9a227;color:#12283f;' +
      'text-decoration:none;border-radius:999px;padding:.18em .9em;' +
      'white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.35)" ' +
      'aria-label="ミッションページへ">' +
      (POINTS_ENABLED && claimableTotal(s) > 0
        ? '🎁 受け取れるポイントあり'
        : 'ポイントを貯める ' + doneCount + '/' + defs.length) + '</a>';
    header.parentNode.insertBefore(bar, header.nextSibling);
  }
  // ミッション達成ポップアップ（Ikeda 2026-12-23）：デイリーミッションを
  // 達成した瞬間に、下から「ミッションを達成したよ。ポイントを受け取る」
  // ポップアップを出す。押すとミッションページ（/points/missions/）へ進み、
  // 受け取り自体は従来通り受け取るボタンで加算する。
  // 同じミッションは1日1回だけ通知する（pagusta-mission-toast-v1）。
  var TOAST_KEY = 'pagusta-mission-toast-v1';
  function toastNotified() {
    try {
      var o = JSON.parse(localStorage.getItem(TOAST_KEY) || '{}');
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }
  function markToastNotified(ids) {
    try {
      var o = toastNotified();
      var today = todayKey();
      if (!o[today] || typeof o[today] !== 'object') o[today] = {};
      ids.forEach(function (id) { o[today][id] = 1; });
      var keys = Object.keys(o).sort();
      while (keys.length > 35) delete o[keys.shift()];
      localStorage.setItem(TOAST_KEY, JSON.stringify(o));
    } catch (e) {}
  }
  function showMissionToast(missions) {
    if (document.getElementById('pagusta-mission-toast')) return;
    var pts = missions.reduce(function (a, m) { return a + m.pts; }, 0);
    var names = missions.map(function (m) { return m.label; }).join('・');
    var box = document.createElement('div');
    box.id = 'pagusta-mission-toast';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    // 下部アンカー広告と重ならないよう、画面下から少し浮かせる。
    box.style.cssText =
      'position:fixed;left:12px;right:12px;bottom:84px;z-index:9999;' +
      'max-width:440px;margin:0 auto;background:#12283f;color:#fdf3d7;' +
      'border:2px solid #c9a227;border-radius:16px;padding:14px 16px;' +
      'box-shadow:0 8px 28px rgba(0,0,0,.45);' +
      'transform:translateY(24px);opacity:0;transition:all .35s ease';
    box.innerHTML =
      '<button type="button" id="pagusta-mission-toast-close" aria-label="閉じる" ' +
      'style="position:absolute;top:6px;right:10px;background:none;border:none;' +
      'color:#fdf3d7;font-size:20px;line-height:1;cursor:pointer;padding:6px">×</button>' +
      '<p style="margin:0 28px 4px 0;font-weight:800;font-size:1.05rem">' +
      '🎉 ミッションを達成したよ！</p>' +
      '<p style="margin:0 0 12px;font-size:.92rem;color:#e8edf2">' + names +
      '（+' + pts + 'P）</p>' +
      '<a href="/points/missions/#daily" style="display:block;text-align:center;' +
      'background:#c9a227;color:#12283f;font-weight:800;font-size:16px;' +
      'border-radius:999px;padding:12px 20px;min-height:48px;box-sizing:border-box;' +
      'text-decoration:none">🎁 ポイントを受け取る（+' + pts + 'P）</a>';
    document.body.appendChild(box);
    requestAnimationFrame(function () {
      box.style.transform = 'translateY(0)';
      box.style.opacity = '1';
    });
    function close() {
      box.style.transform = 'translateY(24px)';
      box.style.opacity = '0';
      setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 360);
    }
    document.getElementById('pagusta-mission-toast-close')
      .addEventListener('click', close);
    setTimeout(close, 15000);
  }
  function checkMissionToast() {
    if (!POINTS_ENABLED || !document.body) return;
    // 受け取り画面とゲームのプレイ画面では出さない（邪魔をしない）。
    var path = location.pathname;
    if (path.indexOf('/points/') === 0 ||
        path === '/game/play.html' || path === '/training/play.html' ||
        path === '/draft/maker.html' || path === '/geneki-draft/play.html')
      return;
    var notified = (toastNotified()[todayKey()]) || {};
    var fresh = missionDefs(refresh()).filter(function (m) {
      return m.claimable && !notified[m.id];
    });
    if (!fresh.length) return;
    markToastNotified(fresh.map(function (m) { return m.id; }));
    showMissionToast(fresh);
  }
  var state = refresh();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      strip(state);
      setTimeout(checkMissionToast, 700);
    });
  } else {
    strip(state);
    setTimeout(checkMissionToast, 700);
  }
  // 掲示板コメントなど、ページを開いた後に達成する分も拾う。
  setInterval(checkMissionToast, 2000);
  // 個人ページ（/points/）用API
  window.PagustaP = {
    load: load, save: save, refresh: refresh, titleOf: titleOf,
    missionDefs: missionDefs, todayKey: todayKey, TITLES: TITLES,
    loginBonusInfo: loginBonusInfo, loginBonusPts: loginBonusPts,
    cumulativeMissions: cumulativeMissions,
    claimLoginBonus: claimLoginBonus, claimMission: claimMission,
    claimCumulative: claimCumulative, claimableTotal: claimableTotal,
    presentInfo: presentInfo, claimPresent: claimPresent,
    awardOnce: awardOnce, trackPoints: trackPoints,
    SHOP_ITEMS: SHOP_ITEMS, spend: spend, spendPoints: spendPoints,
    isUnlocked: isUnlocked,
    FREE_UNTIL: FREE_UNTIL, isFreePeriod: isFreePeriod,
    enabled: POINTS_ENABLED
  };
})();

/* ゲーム別プレイ人数の計測（Ikeda 2026-12-28「累計プレイ人数を今後も取れるように」）
   プレイ画面を開いたら game_play_<game> を1セッション1回だけ送る。
   GA4のイベント別ユーザー数がそのまま累計プレイ人数になる。 */
(function () {
  try {
    var map = {
      '/draft/maker.html': 'draft',
      '/game/play.html': 'team',
      '/geneki-draft/play.html': 'geneki',
      '/training/play.html': 'training',
      '/quiz/play.html': 'quiz'
    };
    var g = map[location.pathname];
    if (!g) return;
    var key = 'pagusta-game-play-' + g;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'game_play_' + g, { site: location.hostname, page_path: location.pathname });
    }
  } catch (e) {}
})();
