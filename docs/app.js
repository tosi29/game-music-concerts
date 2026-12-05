(() => {
  'use strict';

  const DATA_URL = 'data/concerts.json';
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

  const $ = (id) => document.getElementById(id);
  const els = {
    q: $('q'),
    pref: $('pref'),
    showPast: $('show-past'),
    list: $('list'),
    count: $('count'),
  };

  // 日本時間の今日 (YYYY-MM-DD)。公演日の比較は文字列比較で行う。
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

  let concerts = [];

  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

  // http(s) 以外のURLは表示しない
  const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : null);

  const formatDate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}(${wd})`;
  };

  // 各公演に、並び替え・絞り込み用の値を付けておく
  const prepare = (c) => {
    const performances = [...(c.performances || [])].sort((a, b) => a.date.localeCompare(b.date));
    const dates = performances.map((p) => p.date);
    const upcoming = dates.find((d) => d >= today);
    return {
      ...c,
      performances,
      _isPast: !upcoming,
      _sortKey: upcoming || dates[dates.length - 1] || '',
      _prefs: [...new Set(performances.map((p) => p.prefecture).filter(Boolean))],
      _haystack: [
        c.title, ...(c.series || []), ...(c.performers || []),
        ...performances.flatMap((p) => [p.venue, p.prefecture]),
      ].filter(Boolean).join(' ').toLowerCase(),
    };
  };

  const renderConcert = (c) => {
    const url = safeUrl(c.url);
    const ticketUrl = safeUrl(c.ticket_url);
    const title = url
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(c.title)}</a>`
      : escapeHtml(c.title);

    const meta = [];
    if (c.series?.length) meta.push(`作品: ${c.series.map(escapeHtml).join(' / ')}`);
    if (c.performers?.length) meta.push(`出演: ${c.performers.map(escapeHtml).join(' / ')}`);

    const perfs = c.performances.map((p) => {
      const time = [p.open && `開場 ${p.open}`, p.start && `開演 ${p.start}`].filter(Boolean).join(' / ');
      const place = [p.prefecture, p.venue].filter(Boolean).map(escapeHtml).join(' ');
      return `<li class="${p.date < today ? 'is-past' : ''}">
        <span class="date">${escapeHtml(formatDate(p.date))}</span>
        ${time ? `<span>${escapeHtml(time)}</span>` : ''}
        <span>${place}</span>
      </li>`;
    }).join('');

    const links = [
      url && `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">公式サイト</a>`,
      ticketUrl && `<a href="${escapeHtml(ticketUrl)}" target="_blank" rel="noopener">チケット</a>`,
    ].filter(Boolean).join('');

    return `<li class="concert${c._isPast ? ' is-past' : ''}">
      <h2>${title}${c._isPast ? '<span class="badge">終了</span>' : ''}</h2>
      ${meta.length ? `<p class="meta">${meta.join('<br>')}</p>` : ''}
      <ul class="performances">${perfs}</ul>
      ${links ? `<p class="links">${links}</p>` : ''}
      ${c.notes ? `<p class="notes">${escapeHtml(c.notes)}</p>` : ''}
    </li>`;
  };

  const render = () => {
    const q = els.q.value.trim().toLowerCase();
    const pref = els.pref.value;
    const showPast = els.showPast.checked;

    const shown = concerts
      .filter((c) => showPast || !c._isPast)
      .filter((c) => !pref || c._prefs.includes(pref))
      .filter((c) => !q || q.split(/\s+/).every((w) => c._haystack.includes(w)))
      // 開催予定は近い順、終了分はその後ろに新しい順
      .sort((a, b) => {
        if (a._isPast !== b._isPast) return a._isPast ? 1 : -1;
        return a._isPast ? b._sortKey.localeCompare(a._sortKey) : a._sortKey.localeCompare(b._sortKey);
      });

    els.count.textContent = `${shown.length} 件`;
    els.list.innerHTML = shown.length
      ? shown.map(renderConcert).join('')
      : '<li class="empty">条件に合う公演はありません。</li>';
  };

  const init = async () => {
    try {
      const res = await fetch(DATA_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      concerts = (await res.json()).map(prepare);
    } catch (e) {
      els.list.innerHTML = '<li class="empty">データの読み込みに失敗しました。</li>';
      console.error(e);
      return;
    }

    const prefs = [...new Set(concerts.flatMap((c) => c._prefs))].sort((a, b) => a.localeCompare(b, 'ja'));
    els.pref.insertAdjacentHTML('beforeend',
      prefs.map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join(''));

    for (const el of [els.q, els.pref, els.showPast]) el.addEventListener('input', render);
    render();
  };

  init();
})();
