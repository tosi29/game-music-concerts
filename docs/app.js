(() => {
  'use strict';

  const DATA_URL = 'data/concerts.json';
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
  const FORMATS = ['オーケストラ', '吹奏楽', 'アンサンブル', 'ピアノ', 'バンド', '歌唱', 'DJ'];
  const MULTI = '複数作品';
  const ORGANIZERS = ['プロ・公式', 'アマチュア'];
  const OTHER_WORK = 'シリーズ全般・その他';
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
    formats: $('formats'), organizers: $('organizers'), regions: $('regions'), q: $('q'), showPast: $('show-past'),
    count: $('count'), index: $('index'), list: $('list'),
  };

  // 日本時間の今日 (YYYY-MM-DD)。公演日の比較は文字列比較で行う。
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

  const state = { formats: new Set(), organizers: new Set(), regions: new Set(), q: '', showPast: false, view: 'franchise' };
  let concerts = [];

  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : null);
  const shortPref = (p) => (p === '北海道' ? p : p.replace(/[都府県]$/, ''));
  const uniq = (arr) => [...new Set(arr)];

  const formatDate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return `${y}/${m}/${d}(${wd})`;
  };

  // ---- 作品（演目） ----
  // 日程ごとの works があればそれを、なければ公演全体の works を使う
  const worksOf = (c, p) => p.works || c.works || [];

  // 作品名末尾のローマ数字で並べる（ドラゴンクエストI〜XI など）
  const ROMAN = { I: 1, V: 5, X: 10, L: 50 };
  const romanValue = (s) => {
    const m = s.match(/([IVXL]+)$/);
    if (!m) return 0;
    let n = 0;
    const r = m[1];
    for (let i = 0; i < r.length; i++) {
      const v = ROMAN[r[i]], next = ROMAN[r[i + 1]] || 0;
      n += v < next ? -v : v;
    }
    return n;
  };
  const byWork = (a, b) => {
    if ((a === OTHER_WORK) !== (b === OTHER_WORK)) return a === OTHER_WORK ? 1 : -1;
    return romanValue(a) - romanValue(b) || a.localeCompare(b, 'ja');
  };

  // 「ドラゴンクエストVII・VIII」のように、シリーズ名が共通なら1回だけ書く
  const worksLabel = (works, franchise) => {
    if (!works.length) return '';
    const sorted = [...works].sort(byWork);
    if (sorted.every((w) => w.startsWith(franchise) && w !== franchise)) {
      return franchise + sorted.map((w) => w.slice(franchise.length)).join('・');
    }
    return sorted.join(' / ');
  };

  const prepare = (c) => {
    const performances = [...(c.performances || [])].sort((a, b) => a.date.localeCompare(b.date));
    return {
      ...c,
      performances,
      franchise: c.franchise || MULTI,
      _organizer: c.amateur ? 'アマチュア' : 'プロ・公式',
      _hasUpcoming: performances.some((p) => p.date >= today),
      _haystack: [
        c.title, c.franchise, ...(c.series || []), ...(c.works || []), ...(c.performers || []),
        ...performances.flatMap((p) => [p.venue, p.prefecture, ...(p.works || [])]),
      ].filter(Boolean).join(' ').toLowerCase(),
    };
  };

  // 条件に合う日程だけを取り出す。合う日程がなければ null。
  const match = (c, { formats = state.formats, organizers = state.organizers, regions = state.regions } = {}) => {
    if (!state.showPast && !c._hasUpcoming) return null;
    if (formats.size && !formats.has(c.format)) return null;
    if (organizers.size && !organizers.has(c._organizer)) return null;
    if (state.q && !state.q.split(/\s+/).every((w) => c._haystack.includes(w))) return null;
    const perfs = c.performances.filter((p) =>
      (state.showPast || p.date >= today) &&
      (!regions.size || regions.has(PREF_TO_REGION[p.prefecture])));
    if (!perfs.length) return null;
    return { c, perfs };
  };

  const isPastRow = (r) => r.perfs.every((p) => p.date < today);
  // 並び替えキー：開催予定は直近の日程、終了分は最後の日程
  const sortPerf = (r) => (isPastRow(r) ? r.perfs[r.perfs.length - 1] : r.perfs.find((p) => p.date >= today));
  const sortKey = (r) => sortPerf(r).date;
  // 同じ日なら開演時刻順（時刻不明は後ろ）
  const sortTime = (r) => (sortPerf(r).start || '99:99').padStart(5, '0');
  const byDate = (a, b) => {
    const ap = isPastRow(a), bp = isPastRow(b);
    if (ap !== bp) return ap ? 1 : -1;
    const d = ap ? sortKey(b).localeCompare(sortKey(a)) : sortKey(a).localeCompare(sortKey(b));
    return d || sortTime(a).localeCompare(sortTime(b));
  };

  // ---- 行の描画 ----
  // r = { c, perfs, single }
  //   single: 日付順表示の1行（同日・同会場の公演回のまとまり）
  const renderRow = (r, { showFranchise, showWorks }) => {
    const { c, perfs, single } = r;
    const isPast = isPastRow(r);
    const key = sortKey(r);
    let sub, place;
    if (single) {
      sub = perfs.map((p) => p.start).filter(Boolean).join(' / ');
      const p = perfs[0];
      place = [p.prefecture && shortPref(p.prefecture), p.venue].filter(Boolean).join(' ');
    } else {
      // 「ほか」は公演回ではなく開催日で数える
      const days = uniq(perfs.map((p) => p.date));
      if (days.length > 1) sub = `ほか${days.length - 1}日`;
      else if (perfs.length > 1) sub = `${perfs.length}回公演`;
      const prefs = uniq(perfs.map((p) => p.prefecture).filter(Boolean)).map(shortPref);
      place = prefs.length > 3 ? `${prefs.slice(0, 3).join('・')} ほか${prefs.length - 3}` : prefs.join('・');
    }
    const works = showWorks ? worksLabel(uniq(perfs.flatMap((p) => worksOf(c, p))), c.franchise) : '';

    const perfHasOwnWorks = c.performances.some((p) => p.works);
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
        ${perfHasOwnWorks ? `<span class="w">${escapeHtml(worksLabel(worksOf(c, p), c.franchise))}</span>` : ''}
      </li>`;
    }).join('');

    const url = safeUrl(c.url);
    const ticketUrl = safeUrl(c.ticket_url);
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
          ${works ? `<span class="r-works">${escapeHtml(works)}</span>` : ''}
        </span>
        <span class="r-format f-${FORMATS.indexOf(c.format)}">${escapeHtml(c.format || '')}${c.amateur ? '<small>アマチュア</small>' : ''}</span>
        <span class="r-place${single ? ' is-venue' : ''}">${escapeHtml(place)}</span>
      </summary>
      <div class="detail">
        ${c.series?.length ? `<p><b>作品</b> ${c.series.map(escapeHtml).join(' / ')}</p>` : ''}
        ${c.performers?.length ? `<p><b>出演</b> ${c.performers.map(escapeHtml).join(' / ')}</p>` : ''}
        <ul class="perfs${perfHasOwnWorks ? ' has-works' : ''}">${detailPerfs}</ul>
        ${c.notes ? `<p class="notes">${escapeHtml(c.notes)}</p>` : ''}
        ${links ? `<p class="links">${links}</p>` : ''}
      </div>
    </details>`;
  };

  // ---- 日付順：同日・同会場の公演回ごとに1行 ----
  const splitByOccurrence = (m) => {
    const occ = new Map();
    for (const p of m.perfs) {
      // 同日・同会場・同演目の公演回だけをまとめる（昼夜で演目が違えば別の行）
      const k = `${p.date}|${p.venue || ''}|${worksOf(m.c, p).join(',')}`;
      if (!occ.has(k)) occ.set(k, []);
      occ.get(k).push(p);
    }
    return [...occ.values()].map((perfs) => ({ c: m.c, perfs, single: true }));
  };

  // ---- 作品別：シリーズ → 作品（ナンバリング等）の2段階 ----
  // 1つの公演が複数の作品を演奏する場合は、それぞれの作品の下に、その作品を演奏する日程だけで表示する
  const splitByWork = (m) => {
    const byW = new Map();
    for (const p of m.perfs) {
      const ws = worksOf(m.c, p);
      for (const w of (ws.length ? ws : [OTHER_WORK])) {
        if (!byW.has(w)) byW.set(w, []);
        byW.get(w).push(p);
      }
    }
    return [...byW.entries()].map(([work, perfs]) => ({ work, row: { c: m.c, perfs } }));
  };

  const groupByFranchise = (matches) => {
    const groups = new Map();
    for (const m of matches) {
      if (!groups.has(m.c.franchise)) groups.set(m.c.franchise, []);
      groups.get(m.c.franchise).push(m);
    }
    return [...groups.entries()]
      .map(([name, ms]) => {
        const parts = ms.flatMap(splitByWork);
        const workNames = uniq(parts.map((x) => x.work));
        // 作品が1種類しかなければ小見出しは作らない
        const subgroups = workNames.length > 1 && name !== MULTI
          ? workNames.sort(byWork).map((w) => [w, parts.filter((x) => x.work === w).map((x) => x.row).sort(byDate)])
          : [[null, ms.map((m) => ({ c: m.c, perfs: m.perfs })).sort(byDate)]];
        return { name, count: ms.length, first: ms.map((m) => ({ c: m.c, perfs: m.perfs })).sort(byDate)[0], subgroups };
      })
      // 件数の多い順。同数なら直近の公演が早い順。「複数作品」は最後。
      .sort((a, b) => {
        if ((a.name === MULTI) !== (b.name === MULTI)) return a.name === MULTI ? 1 : -1;
        return b.count - a.count || byDate(a.first, b.first);
      });
  };

  const slug = (name) => `f-${encodeURIComponent(name).replace(/%/g, '')}`;

  // 各チップに「それを選んだら何件になるか」を表示する（自分以外の条件は反映）
  const updateCounts = () => {
    for (const [container, key] of [[els.formats, 'formats'], [els.organizers, 'organizers'], [els.regions, 'regions']]) {
      for (const label of container.querySelectorAll('label')) {
        const v = label.querySelector('input').value;
        const n = concerts.filter((c) => match(c, { [key]: new Set([v]) })).length;
        label.querySelector('small').textContent = n;
        label.classList.toggle('is-zero', n === 0);
      }
    }
  };

  const render = () => {
    updateCounts();
    const matches = concerts.map((c) => match(c)).filter(Boolean);

    if (!matches.length) {
      els.count.textContent = '0 件';
      els.index.innerHTML = '';
      els.list.innerHTML = '<p class="empty">条件に合う公演はありません。</p>';
      return;
    }

    if (state.view === 'date') {
      const rows = matches.flatMap(splitByOccurrence).sort(byDate);
      els.count.textContent = `${matches.length} 件・${rows.length} 公演`;
      els.index.innerHTML = '';
      els.list.innerHTML = `<div class="rows">${rows.map((r) =>
        renderRow(r, { showFranchise: true, showWorks: true })).join('')}</div>`;
      return;
    }

    els.count.textContent = `${matches.length} 件`;
    const groups = groupByFranchise(matches);
    els.index.innerHTML = groups.map((g) =>
      `<a href="#${slug(g.name)}">${escapeHtml(g.name)}<span>${g.count}</span></a>`).join('');
    els.list.innerHTML = groups.map((g) => `
      <section class="group" id="${slug(g.name)}">
        <h2>${escapeHtml(g.name)}<span>${g.count}件</span></h2>
        ${g.subgroups.map(([work, rows]) => `
          ${work ? `<h3>${escapeHtml(work)}<span>${rows.length}</span></h3>` : ''}
          <div class="rows">${rows.map((r) =>
            renderRow(r, { showFranchise: false, showWorks: !work })).join('')}</div>`).join('')}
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
    renderChips(els.organizers, ORGANIZERS, state.organizers);
    renderChips(els.regions, Object.keys(REGIONS), state.regions);

    els.q.addEventListener('input', () => { state.q = els.q.value.trim().toLowerCase(); render(); });
    els.showPast.addEventListener('change', () => { state.showPast = els.showPast.checked; render(); });
    document.querySelectorAll('input[name="view"]').forEach((el) =>
      el.addEventListener('change', () => { state.view = el.value; render(); }));

    render();
  };

  init();
})();
