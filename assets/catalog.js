(function () {
  'use strict';

  const DATA_URL = 'products.json';
  const PRESETS = [
    { id: '0-200', label: '¥0–200', min: 0, max: 200 },
    { id: '200-500', label: '¥200–500', min: 200, max: 500 },
    { id: '500-1000', label: '¥500–1000', min: 500, max: 1000 },
    { id: '1000+', label: '¥1000+', min: 1000, max: null }
  ];
  const PALETTE = ['#014d55', '#236a70', '#3d7d7a', '#5a8d84', '#1b5f68', '#2f7778', '#426b63', '#0d5b62', '#668c80'];
  const FALLBACK_IMG = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#EEF1F5"/><g fill="#D4DBE4"><rect x="150" y="115" width="100" height="70" rx="8"/><circle cx="172" cy="110" r="9"/><circle cx="228" cy="110" r="9"/></g></svg>'
  );

  const state = {
    products: [],
    series: new Set(),
    min: null,
    max: null
  };

  const el = {
    seriesFilters: document.getElementById('seriesFilters'),
    priceFilters: document.getElementById('priceFilters'),
    resultCount: document.getElementById('resultCount'),
    grid: document.getElementById('productGrid'),
    toast: document.getElementById('toast'),
    shareModal: document.getElementById('shareModal'),
    qrBox: document.getElementById('qrBox'),
    shareUrl: document.getElementById('shareUrl'),
    lightbox: document.getElementById('lightbox'),
    lbImg: document.getElementById('lbImg'),
    lbTitle: document.getElementById('lbTitle'),
    lbCount: document.getElementById('lbCount'),
    lbPrev: document.getElementById('lbPrev'),
    lbNext: document.getElementById('lbNext'),
    lbClose: document.getElementById('lbClose')
  };

  const viewer = { photos: [], index: 0 };
  let toastTimer = null;
  function toast(msg, isError) {
    el.toast.textContent = msg;
    el.toast.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.className = 'toast'; }, 2600);
  }

  function colorFor(series) {
    const list = Array.from(new Set(state.products.map(p => p.series).filter(Boolean)));
    const idx = list.indexOf(series);
    return PALETTE[(idx < 0 ? 0 : idx) % PALETTE.length];
  }

  function resolveImage(src) {
    if (!src) return FALLBACK_IMG;
    const s = String(src).trim();
    if (/^(https?:)?\/\//i.test(s) || /^data:/i.test(s)) return s;
    const clean = s.replace(/^\.?\//, '');
    return './' + (clean.startsWith('images/') ? clean : 'images/' + clean);
  }

  function formatPrice(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return String(v);
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  function loadFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const rawSeries = params.getAll('series');
    rawSeries.forEach(item => String(item).split(',').map(s => s.trim()).filter(Boolean).forEach(s => state.series.add(s)));
    ['min', 'max'].forEach(key => {
      const v = params.get(key);
      if (v !== null && v.trim() !== '') {
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0) state[key] = n;
      }
    });
  }

  function baseParams() {
    const params = new URLSearchParams(window.location.search);
    params.delete('series');
    params.delete('min');
    params.delete('max');
    params.delete('t');
    return params;
  }

  function syncUrl() {
    const params = baseParams();
    if (state.series.size) params.set('series', Array.from(state.series).join(','));
    if (state.min !== null) params.set('min', String(state.min));
    if (state.max !== null) params.set('max', String(state.max));
    const qs = params.toString();
    const next = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    try { window.history.replaceState(null, '', next); } catch (e) { /* ignore */ }
  }

  function activePresetId() {
    const found = PRESETS.find(p => p.min === state.min && p.max === state.max);
    return found ? found.id : null;
  }

  function renderFilters() {
    const seriesList = Array.from(new Set(state.products.map(p => p.series).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-CN'));

    el.seriesFilters.innerHTML = '';
    const allBtn = makeChip('全部系列', !state.series.size, null);
    allBtn.addEventListener('click', () => { state.series.clear(); applyFilters(); });
    el.seriesFilters.appendChild(allBtn);

    seriesList.forEach(name => {
      const chip = makeChip(name, state.series.has(name), colorFor(name));
      chip.addEventListener('click', () => {
        if (state.series.has(name)) state.series.delete(name);
        else state.series.add(name);
        applyFilters();
      });
      el.seriesFilters.appendChild(chip);
    });

    el.priceFilters.innerHTML = '';
    const presetId = activePresetId();
    const allPrice = makeChip('全部价格', state.min === null && state.max === null, null);
    allPrice.addEventListener('click', () => { state.min = null; state.max = null; applyFilters(); });
    el.priceFilters.appendChild(allPrice);

    PRESETS.forEach(p => {
      const chip = makeChip(p.label, presetId === p.id, null);
      chip.addEventListener('click', () => {
        const already = presetId === p.id;
        state.min = already ? null : p.min;
        state.max = already ? null : p.max;
        applyFilters();
      });
      el.priceFilters.appendChild(chip);
    });

    const custom = document.createElement('div');
    custom.className = 'price-custom';
    custom.innerHTML = '<span>自定义</span><input type="number" min="0" step="1" id="minInput" placeholder="最低" aria-label="最低价格"><span class="sep">—</span><input type="number" min="0" step="1" id="maxInput" placeholder="最高" aria-label="最高价格"><span>元</span>';
    el.priceFilters.appendChild(custom);

    const minInput = custom.querySelector('#minInput');
    const maxInput = custom.querySelector('#maxInput');
    minInput.value = state.min === null ? '' : String(state.min);
    maxInput.value = state.max === null ? '' : String(state.max);
    const onCustom = () => {
      state.min = minInput.value.trim() === '' ? null : Math.max(0, Number(minInput.value));
      state.max = maxInput.value.trim() === '' ? null : Math.max(0, Number(maxInput.value));
      if (state.min !== null && !Number.isFinite(state.min)) state.min = null;
      if (state.max !== null && !Number.isFinite(state.max)) state.max = null;
      applyFilters();
    };
    minInput.addEventListener('change', onCustom);
    maxInput.addEventListener('change', onCustom);
  }

  function makeChip(text, active, color) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip' + (active ? ' active' : '');
    if (color) {
      btn.style.setProperty('--chip-color', color);
      const dot = document.createElement('span');
      dot.className = 'dot';
      btn.appendChild(dot);
    }
    btn.appendChild(document.createTextNode(text));
    return btn;
  }

  function getFiltered() {
    return state.products.filter(p => {
      if (state.series.size && !state.series.has(p.series)) return false;
      const price = Number(p.price);
      if (!Number.isFinite(price)) return false;
      if (state.min !== null && price < state.min) return false;
      if (state.max !== null && price > state.max) return false;
      return true;
    });
  }

  function renderSummary(count, list) {
    el.resultCount.innerHTML = '';
    el.resultCount.appendChild(document.createTextNode('筛选结果 '));
    const strong = document.createElement('strong');
    strong.textContent = String(count);
    el.resultCount.appendChild(strong);
    el.resultCount.appendChild(document.createTextNode(' 件' + (count === state.products.length ? '（全部产品）' : ' / 共 ' + state.products.length + ' 件')));

    const tags = document.createElement('span');
    tags.className = 'result-tags';
    if (state.series.size) {
      Array.from(state.series).forEach(s => {
        const t = document.createElement('span');
        t.className = 'tag';
        t.textContent = s;
        tags.appendChild(t);
      });
    }
    if (state.min !== null || state.max !== null) {
      const t = document.createElement('span');
      t.className = 'tag';
      const lo = state.min === null ? 0 : state.min;
      t.textContent = state.max === null ? ('¥' + lo + ' 以上') : ('¥' + lo + '–' + state.max);
      tags.appendChild(t);
    }
    el.resultCount.appendChild(tags);
    return list;
  }

  function renderCards(list) {
    el.grid.innerHTML = '';
    if (!list.length) {
      const box = document.createElement('div');
      box.className = 'state-box';
      const hasFilters = state.series.size || state.min !== null || state.max !== null;
      box.innerHTML = hasFilters
        ? '<div class="state-icon">🧱</div><h3>没有找到符合条件的产品</h3><p>试试放宽系列或价格区间，或者清空筛选看看全部新品</p><button class="btn btn-primary" id="btnReset">清空筛选</button>'
        : '<div class="state-icon">📦</div><h3>图册暂时还没有产品</h3><p>管理员上架新品后，页面会自动显示在这里</p><button class="btn" id="btnReload">重新加载</button>';
      el.grid.appendChild(box);
      const reset = document.getElementById('btnReset');
      if (reset) reset.addEventListener('click', resetAll);
      const reload = document.getElementById('btnReload');
      if (reload) reload.addEventListener('click', loadData);
      return;
    }

    list.forEach(p => {
      const card = document.createElement('article');
      card.className = 'card';
      const photos = [p.image].concat(Array.isArray(p.gallery) ? p.gallery : []).filter(Boolean).map(resolveImage);

      const media = document.createElement('div');
      media.className = 'card-media';
      media.title = photos.length > 1 ? '点击查看全部 ' + photos.length + ' 张图片' : '点击查看大图';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = p.name || '产品图片';
      img.src = photos[0] || FALLBACK_IMG;
      img.addEventListener('error', () => {
        if (img.src !== FALLBACK_IMG) { img.src = FALLBACK_IMG; img.classList.add('fallback'); }
      });
      media.appendChild(img);
      if (photos.length) media.addEventListener('click', () => openLightbox(photos, 0, p.name || ''));
      if (p.series) {
        const badge = document.createElement('span');
        badge.className = 'card-series';
        badge.textContent = p.series;
        badge.style.setProperty('--chip-color', colorFor(p.series));
        media.appendChild(badge);
      }
      card.appendChild(media);

      const body = document.createElement('div');
      body.className = 'card-body';
      const name = document.createElement('h3');
      name.className = 'card-name';
      name.textContent = p.name || '未命名产品';
      body.appendChild(name);

      const price = document.createElement('div');
      price.className = 'card-price';
      const yen = document.createElement('small');
      yen.textContent = '¥';
      price.appendChild(yen);
      price.appendChild(document.createTextNode(formatPrice(p.price)));
      body.appendChild(price);

      if (p.releaseDate) {
        const meta = document.createElement('div');
        meta.className = 'card-meta';
        meta.textContent = '上市 ' + p.releaseDate;
        body.appendChild(meta);
      }
      if (p.description) {
        const desc = document.createElement('p');
        desc.className = 'card-desc';
        desc.textContent = p.description;
        body.appendChild(desc);
      }
      if (photos.length > 1) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'card-more';
        more.textContent = '查看全部 ' + photos.length + ' 张图片 ›';
        more.addEventListener('click', () => openLightbox(photos, 0, p.name || ''));
        body.appendChild(more);
      }
      card.appendChild(body);
      el.grid.appendChild(card);
    });
  }

  function applyFilters() {
    syncUrl();
    renderFilters();
    const list = getFiltered();
    renderSummary(list.length, state.products);
    renderCards(list);
  }

  function resetAll() {
    state.series.clear();
    state.min = null;
    state.max = null;
    applyFilters();
  }

  async function loadData() {
    try {
      const params = baseParams();
      params.set('t', String(Date.now()));
      const resp = await fetch(DATA_URL + '?' + params.toString(), { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const raw = await resp.json();
      const products = Array.isArray(raw) ? raw : (Array.isArray(raw.products) ? raw.products : []);
      state.products = products.filter(p => p && typeof p === 'object');
      const statProducts = document.getElementById('statProducts');
      const statSeries = document.getElementById('statSeries');
      if (statProducts) statProducts.textContent = String(state.products.length);
      if (statSeries) statSeries.textContent = String(new Set(state.products.map(p => p.series).filter(Boolean)).size);
      renderFilters();
      const list = getFiltered();
      renderSummary(list.length, state.products);
      renderCards(list);
    } catch (err) {
      el.grid.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'state-box';
      box.innerHTML = '<div class="state-icon">⚠️</div><h3>产品数据加载失败</h3><p>请确认 products.json 存在且格式为合法 JSON，然后重试</p><button class="btn btn-primary" id="btnRetry">重新加载</button>';
      el.grid.appendChild(box);
      document.getElementById('btnRetry').addEventListener('click', loadData);
      el.resultCount.textContent = '加载失败';
      toast('无法读取 products.json：' + err.message, true);
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fallback */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    return ok;
  }

  function openShareModal() {
    const url = window.location.href;
    el.shareUrl.textContent = url;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      el.qrBox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) {
      el.qrBox.textContent = '二维码生成失败，请直接复制上方链接分享';
    }
    el.shareModal.classList.add('open');
  }

  function downloadQr() {
    const svg = el.qrBox.querySelector('svg');
    if (!svg) { toast('当前没有可下载的二维码', true); return; }
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const data = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([data], { type: 'image/svg+xml;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lego-catalog-qr.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('二维码已下载');
  }

  function renderLightbox() {
    const total = viewer.photos.length;
    el.lbImg.src = viewer.photos[viewer.index] || FALLBACK_IMG;
    el.lbImg.alt = (viewer.title || '产品图片') + ' 第 ' + (viewer.index + 1) + ' 张';
    el.lbTitle.textContent = viewer.title || '产品图片';
    el.lbCount.textContent = total > 1 ? (viewer.index + 1) + ' / ' + total : '';
    el.lbPrev.hidden = total < 2;
    el.lbNext.hidden = total < 2;
  }

  function openLightbox(photos, index, title) {
    viewer.photos = photos;
    viewer.index = index || 0;
    viewer.title = title || '';
    renderLightbox();
    el.lightbox.classList.add('open');
  }

  function closeLightbox() {
    el.lightbox.classList.remove('open');
    viewer.photos = [];
  }

  function stepLightbox(delta) {
    if (viewer.photos.length < 2) return;
    viewer.index = (viewer.index + delta + viewer.photos.length) % viewer.photos.length;
    renderLightbox();
  }

  el.lbPrev.addEventListener('click', () => stepLightbox(-1));
  el.lbNext.addEventListener('click', () => stepLightbox(1));
  el.lbClose.addEventListener('click', closeLightbox);
  el.lightbox.addEventListener('click', e => {
    if (e.target === el.lightbox || e.target === el.lbImg) closeLightbox();
  });
  document.addEventListener('keydown', e => {
    if (!el.lightbox.classList.contains('open')) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') stepLightbox(-1);
    else if (e.key === 'ArrowRight') stepLightbox(1);
  });

  document.getElementById('btnShare').addEventListener('click', openShareModal);
  const btnHeroShare = document.getElementById('btnHeroShare');
  if (btnHeroShare) btnHeroShare.addEventListener('click', openShareModal);
  document.getElementById('btnCopyLink').addEventListener('click', async () => {
    const ok = await copyText(window.location.href);
    toast(ok ? '筛选链接已复制' : '复制失败，请手动复制地址栏链接', !ok);
  });
  document.getElementById('btnRefresh').addEventListener('click', async () => {
    await loadData();
    toast('已同步最新产品数据');
  });
  document.getElementById('btnModalCopy').addEventListener('click', async () => {
    toast((await copyText(window.location.href)) ? '链接已复制，可直接发给朋友' : '复制失败，请手动选择链接复制');
  });
  document.getElementById('btnQrDownload').addEventListener('click', downloadQr);
  document.getElementById('btnModalClose').addEventListener('click', () => el.shareModal.classList.remove('open'));
  el.shareModal.addEventListener('click', e => {
    if (e.target === el.shareModal) el.shareModal.classList.remove('open');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') el.shareModal.classList.remove('open');
  });

  function preserveHostParamsInLinks() {
    const keep = baseParams().toString();
    if (!keep) return;
    document.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (href && !/^(https?:|#|mailto:)/i.test(href) && !href.includes('?')) {
        a.setAttribute('href', href + '?' + keep);
      }
    });
  }

  preserveHostParamsInLinks();
  loadFromUrl();
  loadData();
})();
