/* 回遊クリック計測（PV施策④、2026-12-12新設）
   目的: 「次に読む／関連／人気／LINE／日替わり」等の回遊ブロックが
   実際に押されているかを GA4 イベント recirc_click で測る。
   - 個人情報は送らない（リンク先パス名のみ。クエリ・リンク文言・入力値は送らない）
   - 分類は data-recirc 属性を最優先し、無ければ href/文言の控えめな推定。
     推定に当たらない通常リンクは送らない（イベント量とノイズを抑える）。
   - GA4（gtag）が無いページでは何もしない。二重読み込みでも1回だけ登録。
   GA4 側の前提: カスタムディメンション block / page_type / dest_type の登録
   （未登録でもイベント自体は記録されるが内訳で読めない）。 */
(function () {
  'use strict';
  if (window.__paguoRecirc) return;
  window.__paguoRecirc = true;

  function pageType(path) {
    if (path === '/' || path === '/index.html') return 'top';
    if (/^\/manga\/[^/]+\.html$/.test(path)) return 'manga_episode';
    if (path === '/manga/' || path === '/manga/index.html') return 'manga_index';
    if (/^\/en\/manga\//.test(path)) return 'manga_en';
    if (/^\/news\/[^/]+\.html$/.test(path)) return 'news_article';
    if (path === '/news/' || path === '/news/index.html') return 'news_index';
    if (/^\/tags\//.test(path)) return 'tag';
    if (/kaisetsu/.test(path)) return 'kaisetsu';
    return 'other';
  }

  function classify(a) {
    var tagged = a.getAttribute('data-recirc') ||
      (a.closest && a.closest('[data-recirc]') &&
       a.closest('[data-recirc]').getAttribute('data-recirc'));
    if (tagged) return tagged;
    var href = a.getAttribute('href') || '';
    var text = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (/lin\.ee|line\.me/.test(href)) return 'line';
    if (/twitter\.com\/intent|x\.com\/intent/.test(href)) return 'share';
    if (/次の話|つづきはこちら|次の記事|次に読む/.test(text)) return 'next';
    if (/前の話|前の記事/.test(text)) return 'prev';
    if (/今日の1話|今日の話/.test(text)) return 'daily';
    if (/人気/.test(text)) return 'popular';
    if (/最新|新着/.test(text)) return 'latest';
    if (/ほかの話|この話を読む|テーマ「|テーマ：|一覧へ戻る|図書館トップ|図書館の一覧/.test(text)) return 'related';
    return null;
  }

  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a || typeof window.gtag !== 'function') return;
    var block = classify(a);
    if (!block) return;
    var dest;
    try { dest = new URL(a.href, location.href); } catch (e) { return; }
    if (dest.protocol !== 'http:' && dest.protocol !== 'https:') return;
    window.gtag('event', 'recirc_click', {
      site: location.hostname,
      block: block,
      page_type: pageType(location.pathname),
      dest_type: dest.hostname === location.hostname ? 'internal'
        : (/lin\.ee|line\.me/.test(dest.hostname) ? 'line' : 'external'),
      link_path: dest.pathname,
      transport_type: 'beacon'
    });
  }, true);
})();
