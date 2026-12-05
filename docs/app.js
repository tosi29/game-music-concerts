(() => {
  'use strict';

  const DATA_URL = 'data/concerts.json';
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
  const FORMATS = ['オーケストラ', '吹奏楽', 'アンサンブル', 'ピアノ', 'バンド', 'DJ'];
  const MULTI = '複数作品';
  const REGIONS = {
    '北海道・東北': ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'],
    '関東': ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'],
    '中部': ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県'],
    '近畿': ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'],
    '中国・四国': ['鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県'],
    '九州・沖縄': ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'],
  };
  const PREF_TO_REGION = Object.fromEntries(
    Object.entries(REGIONS).flatMap(([r, prefs]) => prefs.map((p) => [p, r])));

  const $ = (id) => document.getElementById(id);
  const els = {
    formats: $('formats'), regions: $('regions'), q: $('q'), showPast: $('show-past'),
    count: $('count'), index: $('index'), list: $('list'),
  };

  // 日本時間の今日 (YYYY-MM-DD)。公演日の比較は文字列比較で行う。
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

  const state = { formats: new Set(), regions: new Set(), q: '', showPast: false, view: 'franchise' };
  let concerts = [];

  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : null);
  const shortPref = (p) => (p === '北海道' ? p : p.replace(/[都府県]$/, ''));

  const formatDate = (iso, withYear = true) => {
    const [y, m, d] = iso.split('-').map(Number);
    const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    const md = `${m}/${d}(${wd})`;
    return withYear ? `${y}/${md}` : md;
  };

  const prepare = (c) => {
    const performances = [...(c.performances || [])].sort((a, b) => a.date.localeCompare(b.date));
    return {
      ...c,
      performances,
      franchise: c.franchise || MULTI,
      _hasUpcoming: performances.some((p) => p.date >= today),
      _haystack: [
        c.title, c.franchise, ...(c.series || []), ...(c.performers || []),
        ...performances.flatMap((p) => [p.venue, p.prefecture]),
      ].filter(Boolean).join(' ').toLowerCase(),
    };
  };

  // 条件に合う日程だけを取り出す。合う日程がなければ null。
  const match = (c, { formats = state.formats, regions = state.regions } = {}) => {
    if (!state.showPast && !c._hasUpcoming) return null;
    if (formats.size && !formats.has(c.format)) return null;
    if (state.q && !state.q.split(/\s+/).every((w) => c._haystack.includes(w))) return null;
    const perfs = c.performances.filter((p) =>
      (state.showPast || p.date >= today) &&
      (!regions.size || regions.has(PREF_TO_REGION[p.prefecture])));
    if (!perfs.length) return null;
    return { c, perfs, isPast: perfs.every((p) => p.date < today) };
  };

  // 並び替えキー：開催予定は直近の日程、終了分は最後の日程
  const sortKey = (m) => (m.isPast ? m.perfs[m.perfs.length - 1].date : m.perfs.find((p) => p.date >= today).date);
  const byDate = (a, b) => {
    if (a.isPast !== b.isPast) return a.isPast ? 1 : -1;
    return a.isPast ? sortKey(b).localeCompare(sortKey(a)) : sortKey(a).localeCompare(sortKey(b));
  };

  const renderRow = ({ c, perfs, isPast, single }, showFranchise) => {
    const key = sortKey({ perfs, isPast });
    let sub, place;
    if (single) {
      // 1回の公演：開演時刻と会場をそのまま出す
      sub = perfs.map((p) => p.start).filter(Boolean).join(' / ');
      const p = perfs[0];
      place = [p.prefecture && shortPref(p.prefecture), p.venue].filter(Boolean).join(' ');
    } else {
      const others = perfs.length - 1;
      sub = others > 0 ? `ほか${others}公演` : '';
      const prefs = [...new Set(perfs.map((p) => p.prefecture).filter(Boolean))].map(shortPref);
      place = prefs.length > 3 ? `${prefs.slice(0, 3).join('・')} ほか${prefs.length - 3}` : prefs.join('・');
    }
    const url = safeUrl(c.url);
    const ticketUrl = safeUrl(c.ticket_url);

    const detailPerfs = c.performances.map((p) => {
      const time = [p.open && `開場 ${p.open}`, p.start && `開演 ${p.start}`].filter(Boolean).join(' / ');
      const cls = [
        p.date < today && 'is-past',
        !single && !perfs.includes(p) && 'is-filtered',
        single && perfs.includes(p) && 'is-current',
      ].filter(Boolean).join(' ');
      return `<li class="${cls}">
        <span class="d">${escapeHtml(formatDate(p.date))}</span>
        <span class="t">${escapeHtml(time)}</span>
        <span class="v">${escapeHtml([p.prefecture && shortPref(p.prefecture), p.venue].filter(Boolean).join(' '))}</span>
      </li>`;
    }).join('');

    const links = [
      url && `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">公式サイト</a>`,
      ticketUrl && `<a href="${escapeHtml(ticketUrl)}" target="_blank" rel="noopener">チケット</a>`,
    ].filter(Boolean).join('');

    return `<details class="row${isPast ? ' is-past' : ''}">
      <summary>
        <span class="r-date">${escapeHtml(formatDate(key))}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>
        <span class="r-main">
          ${showFranchise ? `<span class="r-franchise">${escapeHtml(c.franchise)}</span>` : ''}
          <span class="r-title">${escapeHtml(c.title)}</span>
        </span>
        <span class="r-format f-${FORMATS.indexOf(c.format)}">${escapeHtml(c.format || '')}</span>
        <span class="r-place${single ? ' is-venue' : ''}">${escapeHtml(place)}</span>
      </summary>
      <div class="detail">
        ${c.series?.length ? `<p><b>作品</b> ${c.series.map(escapeHtml).join(' / ')}</p>` : ''}
        ${c.performers?.length ? `<p><b>出演</b> ${c.performers.map(escapeHtml).join(' / ')}</p>` : ''}
        <ul class="perfs">${detailPerfs}</ul>
        ${c.notes ? `<p class="notes">${escapeHtml(c.notes)}</p>` : ''}
        ${links ? `<p class="links">${links}</p>` : ''}
      </div>
    </details>`;
  };

  // 日付順表示用に、公演を「日付＋会場」単位に分ける（同日同会場の昼夜公演は1行にまとめる）
  const splitByOccurrence = (m) => {
    const occ = new Map();
    for (const p of m.perfs) {
      const k = `${p.date}|${p.venue || ''}`;
      if (!occ.has(k)) occ.set(k, []);
      occ.get(k).push(p);
    }
    return [...occ.values()].map((perfs) => ({ c: m.c, perfs, isPast: perfs[0].date < today, single: true }));
  };

  const groupByFranchise = (matches) => {
    const groups = new Map();
    for (const m of matches) {
      if (!groups.has(m.c.franchise)) groups.set(m.c.franchise, []);
      groups.get(m.c.franchise).push(m);
    }
    // 件数の多い順。同数なら直近の公演が早い順。「複数作品」は最後。
    return [...groups.entries()]
      .map(([name, items]) => [name, items.sort(byDate)])
      .sort(([an, a], [bn, b]) => {
        if ((an === MULTI) !== (bn === MULTI)) return an === MULTI ? 1 : -1;
        return b.length - a.length || byDate(a[0], b[0]);
      });
  };

  const slug = (name) => `f-${encodeURIComponent(name).replace(/%/g, '')}`;

  // 各チップに「それを選んだら何件になるか」を表示する（自分以外の条件は反映）
  const updateCounts = () => {
    for (const label of els.formats.querySelectorAll('label')) {
      const v = label.querySelector('input').value;
      const n = concerts.filter((c) => match(c, { formats: new Set([v]) })).length;
      label.querySelector('small').textContent = n;
      label.classList.toggle('is-zero', n === 0);
    }
    for (const label of els.regions.querySelectorAll('label')) {
      const v = label.querySelector('input').value;
      const n = concerts.filter((c) => match(c, { regions: new Set([v]) })).length;
      label.querySelector('small').textContent = n;
      label.classList.toggle('is-zero', n === 0);
    }
  };

  const render = () => {
    updateCounts();
    const matches = concerts.map((c) => match(c)).filter(Boolean);
    els.count.textContent = `${matches.length} 件`;

    if (!matches.length) {
      els.index.innerHTML = '';
      els.list.innerHTML = '<p class="empty">条件に合う公演はありません。</p>';
      return;
    }

    if (state.view === 'date') {
      const rows = matches.flatMap(splitByOccurrence).sort(byDate);
      els.count.textContent = `${matches.length} 件・${rows.length} 公演`;
      els.index.innerHTML = '';
      els.list.innerHTML = `<div class="rows">${rows.map((m) => renderRow(m, true)).join('')}</div>`;
      return;
    }

    const groups = groupByFranchise(matches);
    els.index.innerHTML = groups.map(([name, items]) =>
      `<a href="#${slug(name)}">${escapeHtml(name)}<span>${items.length}</span></a>`).join('');
    els.list.innerHTML = groups.map(([name, items]) => `
      <section class="group" id="${slug(name)}">
        <h2>${escapeHtml(name)}<span>${items.length}件</span></h2>
        <div class="rows">${items.map((m) => renderRow(m, false)).join('')}</div>
      </section>`).join('');
  };

  const renderChips = (container, values, set) => {
    container.innerHTML = values.map((v) =>
      `<label class="chip"><input type="checkbox" value="${escapeHtml(v)}">
        <span>${escapeHtml(v)}<small></small></span></label>`).join('');
    container.addEventListener('change', (e) => {
      e.target.checked ? set.add(e.target.value) : set.delete(e.target.value);
      render();
    });
  };

  const init = async () => {
    try {
      const res = await fetch(DATA_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      concerts = (await res.json()).map(prepare);
    } catch (e) {
      els.list.innerHTML = '<p class="empty">データの読み込みに失敗しました。</p>';
      console.error(e);
      return;
    }

    renderChips(els.formats, FORMATS.filter((f) => concerts.some((c) => c.format === f)), state.formats);
    renderChips(els.regions, Object.keys(REGIONS), state.regions);

    els.q.addEventListener('input', () => { state.q = els.q.value.trim().toLowerCase(); render(); });
    els.showPast.addEventListener('change', () => { state.showPast = els.showPast.checked; render(); });
    document.querySelectorAll('input[name="view"]').forEach((el) =>
      el.addEventListener('change', () => { state.view = el.value; render(); }));

    render();
  };

  init();
})();
