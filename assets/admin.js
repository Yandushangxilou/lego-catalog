(function () {
  'use strict';

  const DATA_URL = 'products.json';
  const CFG_KEY = 'lego_catalog_github_cfg';
  const PALETTE = ['#D01012', '#F57C00', '#0055BF', '#237841', '#7B1FA2', '#00838F', '#C2185B', '#5D4037', '#3949AB'];
  const PINYIN = {
    '城市': 'city', '机械组': 'technic', 'Technic': 'technic', '太空': 'space', '创意百变': 'creator',
    '幻影忍者': 'ninjago', '得宝': 'duplo', 'Icons': 'icons', 'ART': 'art', 'Botanicals': 'botanicals', 'Speed Champions': 'speedchampions', 'Editions': 'editions', 'Super Heroes': 'superheroes', '哈利波特': 'harrypotter', 'Harry Potter': 'harrypotter', 'Ninjago': 'ninjago',
    '星球大战': 'starwars', 'Star Wars': 'starwars', '迪士尼': 'disney', '建筑': 'architecture'
  };

  let products = [];
  let editingId = null;
  let dirty = false;
  const pendingImages = new Map();

  const $ = id => document.getElementById(id);
  const els = {
    form: $('productForm'), formTitle: $('formTitle'), formStatus: $('formStatus'),
    fId: $('fId'), fName: $('fName'), fSeries: $('fSeries'), fPrice: $('fPrice'),
    fImage: $('fImage'), fGallery: $('fGallery'), fImageFile: $('fImageFile'), imageFileHint: $('imageFileHint'),
    fReleaseDate: $('fReleaseDate'), fDescription: $('fDescription'),
    seriesList: $('seriesList'), btnCancelEdit: $('btnCancelEdit'), btnResetForm: $('btnResetForm'),
    tableBody: $('adminTableBody'), stats: $('stats'), searchInput: $('searchInput'),
    publishStatus: $('publishStatus'), syncStatus: $('syncStatus'),
    cfgOwner: $('cfgOwner'), cfgRepo: $('cfgRepo'), cfgBranch: $('cfgBranch'), cfgToken: $('cfgToken'),
    importFile: $('importFile'), toast: $('toast')
  };

  let toastTimer = null;
  function toast(msg, isError) {
    els.toast.textContent = msg;
    els.toast.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.className = 'toast'; }, 3200);
  }

  function setStatus(el, msg, kind) {
    el.textContent = msg || '';
    el.className = 'status-line' + (kind ? ' ' + kind : '');
  }

  function colorFor(series) {
    const list = Array.from(new Set(products.map(p => p.series).filter(Boolean)));
    const idx = list.indexOf(series);
    return PALETTE[(idx < 0 ? 0 : idx) % PALETTE.length];
  }

  function resolveImage(src) {
    if (!src) return '';
    const s = String(src).trim();
    if (/^(https?:)?\/\//i.test(s) || /^data:/i.test(s)) return s;
    const clean = s.replace(/^\.?\//, '');
    return './' + (clean.startsWith('images/') ? clean : 'images/' + clean);
  }

  function formatPrice(v) {
    const n = Number(v);
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  function generateId(existingIds) {
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const prefix = 'p-' + stamp + '-';
    const existing = existingIds || new Set(products.map(p => p.id).filter(Boolean));
    let n = 1;
    while (existing.has(prefix + String(n).padStart(3, '0'))) n++;
    const id = prefix + String(n).padStart(3, '0');
    if (existingIds) existingIds.add(id);
    return id;
  }

  function normalizeFilename(series, ext) {
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const slug = PINYIN[series] || String(series || 'item').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
    const prefix = slug + '-' + stamp + '-';
    let n = 1;
    while (products.some(p => p.image && p.image.includes(prefix + String(n).padStart(3, '0'))) || pendingImages.has(prefix + String(n).padStart(3, '0') + ext)) n++;
    return prefix + String(n).padStart(3, '0') + ext;
  }

  async function loadProducts() {
    try {
      const params = new URLSearchParams(window.location.search);
      params.set('t', String(Date.now()));
      const resp = await fetch(DATA_URL + '?' + params.toString(), { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const raw = await resp.json();
      const list = Array.isArray(raw) ? raw : (Array.isArray(raw.products) ? raw.products : null);
      if (!list) throw new Error('JSON 根节点必须是数组');
      products = list;
      dirty = false;
      renderAll();
      setStatus(els.publishStatus, '已加载 ' + products.length + ' 条产品记录');
    } catch (err) {
      products = [];
      renderAll();
      setStatus(els.publishStatus, '加载 products.json 失败：' + err.message, 'err');
      toast('加载产品数据失败：' + err.message, true);
    }
  }

  function renderAll() {
    renderDatalist();
    renderTable();
  }

  function renderDatalist() {
    const series = Array.from(new Set(products.map(p => p.series).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-CN'));
    els.seriesList.innerHTML = '';
    series.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      els.seriesList.appendChild(opt);
    });
  }

  function renderTable() {
    const q = els.searchInput.value.trim().toLowerCase();
    const list = products.filter(p => !q || String(p.name || '').toLowerCase().includes(q) || String(p.series || '').toLowerCase().includes(q));
    const seriesCount = new Set(products.map(p => p.series).filter(Boolean)).size;
    els.stats.textContent = '共 ' + products.length + ' 件 · ' + seriesCount + ' 个系列' + (dirty ? ' · 有未发布改动' : '');

    els.tableBody.innerHTML = '';
    if (!list.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.style.textAlign = 'center';
      td.style.padding = '36px 10px';
      td.style.color = '#6B7280';
      td.textContent = products.length ? '没有匹配的搜索结果' : '暂无产品，请在左侧录入第一条新品';
      tr.appendChild(td);
      els.tableBody.appendChild(tr);
      return;
    }

    list.forEach(p => {
      const tr = document.createElement('tr');

      const tdImg = document.createElement('td');
      const img = document.createElement('img');
      img.className = 'thumb';
      img.alt = p.name || '';
      img.src = resolveImage(p.image);
      img.addEventListener('error', () => { img.src = ''; img.classList.add('fallback'); });
      tdImg.appendChild(img);
      tr.appendChild(tdImg);

      const tdName = document.createElement('td');
      tdName.textContent = p.name || '未命名';
      tdName.style.fontWeight = '600';
      const photoCount = 1 + (Array.isArray(p.gallery) ? p.gallery.filter(Boolean).length : 0);
      if (photoCount > 1) {
        const hint = document.createElement('span');
        hint.textContent = ' · ' + photoCount + ' 图';
        hint.style.cssText = 'font-size:11px;font-weight:600;color:#6B7280';
        tdName.appendChild(hint);
      }
      tr.appendChild(tdName);

      const tdSeries = document.createElement('td');
      if (p.series) {
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = p.series;
        badge.style.setProperty('--chip-color', colorFor(p.series));
        tdSeries.appendChild(badge);
      }
      tr.appendChild(tdSeries);

      const tdPrice = document.createElement('td');
      tdPrice.textContent = '¥' + formatPrice(p.price);
      tdPrice.style.fontWeight = '700';
      tdPrice.style.color = '#D01012';
      tr.appendChild(tdPrice);

      const tdDate = document.createElement('td');
      tdDate.textContent = p.releaseDate || '—';
      tdDate.style.color = '#6B7280';
      tr.appendChild(tdDate);

      const tdAct = document.createElement('td');
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-sm';
      editBtn.textContent = '编辑';
      editBtn.addEventListener('click', () => startEdit(p.id));
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm btn-danger';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => removeProduct(p.id));
      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      tdAct.appendChild(actions);
      tr.appendChild(tdAct);

      els.tableBody.appendChild(tr);
    });
  }

  function resetForm() {
    els.form.reset();
    editingId = null;
    els.fId.value = '保存时自动生成唯一 ID';
    els.formTitle.textContent = '录入新品';
    els.btnCancelEdit.style.display = 'none';
    els.fImageFile.value = '';
    setStatus(els.formStatus, '');
  }

  function startEdit(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    editingId = id;
    els.fId.value = id;
    els.fName.value = p.name || '';
    els.fSeries.value = p.series || '';
    els.fPrice.value = p.price === undefined ? '' : p.price;
    els.fImage.value = p.image || '';
    els.fGallery.value = Array.isArray(p.gallery) ? p.gallery.join(', ') : '';
    els.fReleaseDate.value = p.releaseDate || '';
    els.fDescription.value = p.description || '';
    els.formTitle.textContent = '编辑产品';
    els.btnCancelEdit.style.display = 'inline-flex';
    setStatus(els.formStatus, '正在编辑：' + (p.name || id));
    els.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function removeProduct(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    if (!window.confirm('确定删除「' + (p.name || id) + '」吗？删除后需点击「提交并发布」才会同步到线上。')) return;
    products = products.filter(x => x.id !== id);
    if (editingId === id) resetForm();
    dirty = true;
    renderAll();
    toast('已从列表删除，点击「提交并发布」同步上线');
  }

  els.form.addEventListener('submit', e => {
    e.preventDefault();
    const name = els.fName.value.trim();
    const series = els.fSeries.value.trim();
    const price = Number(els.fPrice.value);
    const image = els.fImage.value.trim();
    if (!name || !series || !Number.isFinite(price) || price < 0 || !image) {
      setStatus(els.formStatus, '请完整填写名称、系列、价格（≥0）和图片（文件名或 URL）', 'err');
      return;
    }
    const record = {
      id: editingId || generateId(),
      image, name, series, price,
      releaseDate: els.fReleaseDate.value || '',
      description: els.fDescription.value.trim()
    };
    if (!record.releaseDate) delete record.releaseDate;
    if (!record.description) delete record.description;
    const gallery = els.fGallery.value.split(',').map(s => s.trim()).filter(Boolean);
    if (gallery.length) record.gallery = gallery;

    if (editingId) {
      const idx = products.findIndex(x => x.id === editingId);
      if (idx >= 0) products[idx] = record;
    } else {
      products.unshift(record);
    }
    dirty = true;
    renderAll();
    setStatus(els.formStatus, '已保存「' + name + '」' + (editingId ? '（修改）' : '（新增 ID：' + record.id + '）') + '，点击「提交并发布」同步上线', 'ok');
    toast('已保存到列表，记得提交发布');
    resetForm();
  });

  els.btnCancelEdit.addEventListener('click', resetForm);
  els.btnResetForm.addEventListener('click', () => setTimeout(resetForm, 0));
  els.searchInput.addEventListener('input', renderTable);

  els.fImageFile.addEventListener('change', () => {
    const file = els.fImageFile.files && els.fImageFile.files[0];
    if (!file) return;
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const filename = normalizeFilename(els.fSeries.value.trim(), '.' + ext);
    pendingImages.set(filename, file);
    els.fImage.value = 'images/' + filename;
    const sizeKb = Math.round(file.size / 1024);
    els.imageFileHint.textContent = '已就绪：images/' + filename + '（' + sizeKb + ' KB）' + (file.size > 2 * 1024 * 1024 ? ' — 图片偏大，建议压缩到 2MB 以内' : '') + '；发布时会自动上传到仓库 images/ 目录。';
    setStatus(els.formStatus, '图片已按规范命名，记得填写系列后再保存产品');
  });

  function getConfig() {
    return {
      owner: els.cfgOwner.value.trim(),
      repo: els.cfgRepo.value.trim(),
      branch: els.cfgBranch.value.trim() || 'main',
      token: els.cfgToken.value.trim()
    };
  }

  function hasConfig() {
    const c = getConfig();
    return Boolean(c.owner && c.repo && c.token);
  }

  function saveConfig() {
    const c = getConfig();
    if (c.owner && c.repo && c.token) {
      localStorage.setItem(CFG_KEY, JSON.stringify(c));
      setStatus(els.syncStatus, '配置已保存在本机浏览器', 'ok');
    } else {
      localStorage.removeItem(CFG_KEY);
      setStatus(els.syncStatus, '配置已清空');
    }
  }

  function loadConfig() {
    try {
      const c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      els.cfgOwner.value = c.owner || '';
      els.cfgRepo.value = c.repo || '';
      els.cfgBranch.value = c.branch || 'main';
      els.cfgToken.value = c.token || '';
      if (c.owner && c.repo && c.token) setStatus(els.syncStatus, '已读取本机保存的 GitHub 配置');
    } catch (e) { /* ignore */ }
  }

  function encodePath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
  }

  async function ghRequest(path, options) {
    const c = getConfig();
    const resp = await fetch('https://api.github.com' + path, Object.assign({
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + c.token,
        'Content-Type': 'application/json'
      }
    }, options || {}));
    let data = null;
    try { data = await resp.json(); } catch (e) { /* ignore */ }
    if (!resp.ok) {
      const msg = (data && (data.message || data.error)) || ('HTTP ' + resp.status);
      throw new Error(msg);
    }
    return data;
  }

  async function getFileSha(path) {
    const c = getConfig();
    try {
      const data = await ghRequest('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + '/contents/' + encodePath(path) + '?ref=' + encodeURIComponent(c.branch));
      return data && data.sha ? data.sha : null;
    } catch (e) {
      if (/Not Found/i.test(e.message)) return null;
      throw e;
    }
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });
  }

  async function putFile(path, contentBase64, message) {
    const c = getConfig();
    const body = { message, content: contentBase64, branch: c.branch };
    const sha = await getFileSha(path);
    if (sha) body.sha = sha;
    return ghRequest('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + '/contents/' + encodePath(path), {
      method: 'PUT', body: JSON.stringify(body)
    });
  }

  function downloadJson() {
    const text = JSON.stringify(products, null, 2) + '\n';
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'products.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('已导出 products.json（' + products.length + ' 件产品）');
  }

  function validateList(list) {
    if (!Array.isArray(list)) throw new Error('必须是 JSON 数组');
    const ids = new Set(list.map(p => p && p.id).filter(Boolean));
    return list.map((p, i) => {
      if (!p || typeof p !== 'object') throw new Error('第 ' + (i + 1) + ' 条不是对象');
      if (!p.name || !p.series || !p.image) throw new Error('第 ' + (i + 1) + ' 条缺少 name / series / image');
      const price = Number(p.price);
      if (!Number.isFinite(price) || price < 0) throw new Error('第 ' + (i + 1) + ' 条价格无效');
      return Object.assign({}, p, { id: p.id || generateId(ids), price });
    });
  }

  $('btnSaveCfg').addEventListener('click', () => { saveConfig(); toast('GitHub 配置已处理'); });
  $('btnTestCfg').addEventListener('click', async () => {
    if (!hasConfig()) { setStatus(els.syncStatus, '请先填写用户名、仓库名和 Token', 'err'); return; }
    const c = getConfig();
    setStatus(els.syncStatus, '正在连接 GitHub…');
    try {
      const repo = await ghRequest('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo));
      const canPush = repo.permissions && repo.permissions.push;
      setStatus(els.syncStatus, canPush ? '连接成功，有写入权限（' + c.owner + '/' + c.repo + ' @ ' + c.branch + '）' : '连接成功，但该 Token 没有写入权限，请检查 Token 权限', canPush ? 'ok' : 'err');
    } catch (e) {
      setStatus(els.syncStatus, '连接失败：' + e.message, 'err');
    }
  });

  $('btnPullRemote').addEventListener('click', async () => {
    if (!hasConfig()) { setStatus(els.syncStatus, '请先填写 GitHub 配置', 'err'); return; }
    const c = getConfig();
    setStatus(els.syncStatus, '正在从线上拉取…');
    try {
      const data = await ghRequest('/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + '/contents/products.json?ref=' + encodeURIComponent(c.branch));
      const list = validateList(JSON.parse(base64ToUtf8(data.content)));
      products = list;
      dirty = false;
      renderAll();
      setStatus(els.syncStatus, '已从线上拉取 ' + list.length + ' 条产品', 'ok');
      toast('已同步线上最新数据');
    } catch (e) {
      setStatus(els.syncStatus, '拉取失败：' + e.message, 'err');
    }
  });

  $('btnSyncImages').addEventListener('click', async () => {
    if (!hasConfig()) { setStatus(els.syncStatus, '请先填写用户名、仓库名和 Token', 'err'); return; }
    const hostParams = new URLSearchParams(window.location.search);
    hostParams.delete('t');
    const suffix = hostParams.toString() ? '?' + hostParams.toString() : '';
    const paths = Array.from(new Set(products.flatMap(p => [p.image].concat(Array.isArray(p.gallery) ? p.gallery : []))
      .filter(Boolean)
      .map(src => String(src).trim().replace(/^\.?\//, ''))
      .filter(rel => /^images\//i.test(rel) && !/^(https?:|data:)/i.test(rel))));
    if (!paths.length) { setStatus(els.syncStatus, '当前产品列表没有需要同步的本地图片', 'err'); return; }
    const btn = $('btnSyncImages');
    btn.disabled = true;
    let uploaded = 0, existed = 0;
    try {
      for (let i = 0; i < paths.length; i++) {
        const rel = paths[i];
        setStatus(els.syncStatus, '正在同步图片 ' + (i + 1) + '/' + paths.length + '：' + rel + '…');
        let sha = null;
        try { sha = await getFileSha(rel); } catch (e) { if (!/Not Found/i.test(e.message)) throw e; }
        if (sha) { existed++; continue; }
        const resp = await fetch(rel + suffix, { cache: 'no-store' });
        if (!resp.ok) throw new Error('读取图片 ' + rel + ' 失败（HTTP ' + resp.status + '），请确认当前后台与产品图册来自同一站点');
        const b64 = await fileToBase64(await resp.blob());
        await putFile(rel, b64, '上传产品图片 ' + rel);
        uploaded++;
      }
      setStatus(els.syncStatus, '图片同步完成：新上传 ' + uploaded + ' 张，仓库已有 ' + existed + ' 张；接着点「提交并发布」更新 products.json 即可', 'ok');
      toast('已同步 ' + uploaded + ' 张图片到 GitHub');
    } catch (e) {
      setStatus(els.syncStatus, '图片同步失败：' + e.message + '（请检查 Token 的 Contents 读写权限）', 'err');
      toast('图片同步失败：' + e.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $('btnExport').addEventListener('click', downloadJson);
  $('btnImport').addEventListener('click', () => els.importFile.click());
  els.importFile.addEventListener('change', async () => {
    const file = els.importFile.files && els.importFile.files[0];
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const list = validateList(Array.isArray(raw) ? raw : raw.products);
      if (!window.confirm('导入 ' + list.length + ' 条产品，将覆盖当前 ' + products.length + ' 条记录，是否继续？')) return;
      products = list;
      dirty = true;
      renderAll();
      toast('导入成功，共 ' + list.length + ' 条；请点击「提交并发布」同步上线');
    } catch (e) {
      toast('导入失败：' + e.message, true);
    } finally {
      els.importFile.value = '';
    }
  });

  $('btnPublish').addEventListener('click', async () => {
    if (!hasConfig()) {
      downloadJson();
      setStatus(els.publishStatus, '未配置 GitHub 同步：已导出 products.json。请把导出的文件替换项目中的同名文件并重新部署；或展开上方「GitHub 同步发布设置」后即可一键上线。', 'err');
      return;
    }
    const btn = $('btnPublish');
    btn.disabled = true;
    setStatus(els.publishStatus, '正在提交到 GitHub…');
    try {
      let uploaded = 0;
      for (const [filename, file] of pendingImages.entries()) {
        const b64 = await fileToBase64(file);
        await putFile('images/' + filename, b64, '上传新品图片 ' + filename);
        uploaded++;
      }
      pendingImages.clear();
      const text = JSON.stringify(products, null, 2) + '\n';
      await putFile('products.json', utf8ToBase64(text), '更新乐高上新情报局（共 ' + products.length + ' 件产品）');
      dirty = false;
      renderAll();
      const c = getConfig();
      setStatus(els.publishStatus, '发布成功：已提交 products.json' + (uploaded ? ' 和 ' + uploaded + ' 张图片' : '') + ' 到 ' + c.owner + '/' + c.repo + ' @ ' + c.branch + '。GitHub Pages 自动部署约需 1 分钟，访客刷新即可看到最新。', 'ok');
      toast('已提交并发布到线上');
    } catch (e) {
      setStatus(els.publishStatus, '发布失败：' + e.message + '（请检查 Token 权限、仓库名与分支）', 'err');
      toast('发布失败：' + e.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  function preserveHostParamsInLinks() {
    const params = new URLSearchParams(window.location.search);
    params.delete('t');
    const keep = params.toString();
    if (!keep) return;
    document.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (href && !/^(https?:|#|mailto:)/i.test(href) && !href.includes('?')) {
        a.setAttribute('href', href + '?' + keep);
      }
    });
  }

  preserveHostParamsInLinks();
  loadConfig();
  loadProducts();
})();
