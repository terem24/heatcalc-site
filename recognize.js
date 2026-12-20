 
 
 
 
 
 
 
 
 
 
 

const RecognizeUI = {

    PROXY: 'https://ahanbwugsmcyvrwbmtlx.supabase.co/functions/v1/recognize',

    ADD_HINT: 'Добавить ещё файлы для распознавания: фото, PDF, Excel, Word или HTML',

    
    
    
    

    _img: null,        
    _rows: [],         
    _undo: [],
    _catIndex: null,
    _busy: false,

    
    
    
    _access: null,

    isAllowed() {
        if (typeof app === 'undefined') return false;
        
        
        
        try {
            if (new URLSearchParams(location.search).get('recognize') === '1') return true;
        } catch (e) {   }

        
        
        
        
        
        const acc = this._access;
        
        
        
        
        
        const row = (typeof app.accessUserRow === 'function') ? app.accessUserRow() : (app._currentUserRow || {});
        const login = (row.email || row.username || '').toLowerCase();
        const own = (typeof app.accessFlagFor === 'function')
            ? app.accessFlagFor(acc && acc.users, login)
            : undefined;
        if (own !== undefined) return own;

        
        
        
        
        
        
        const cell = (typeof app.tariffAccess === 'function')
            ? app.tariffAccess('recognize')
            : ((typeof app.isPro === 'function' && !app.isPro()) ? 'off' : 'list');
        if (cell === 'on') return true;
        if (cell === 'off') return this.trialAvailable();

        if (typeof app.hasFeatureRoleAccess === 'function' && app.hasFeatureRoleAccess()) return true;

        if (!acc) return false;
        const region = row.region || '';
        const dist = row.distributor_id || (app.state && app.state.distributorId);
        if (dist && (acc.dists || {})[dist]) return true;
        
        
        
        return (typeof app.regionFlagFor === 'function')
            ? app.regionFlagFor(acc.regions, region)
            : !!(region && acc.regions && acc.regions[region]);
    },

     
 
 
 
 
    async loadAccess() {
        try {
            const data = (typeof app !== 'undefined' && typeof app.loadAccessLists === 'function')
                ? await app.loadAccessLists()
                : await (await fetch('https://proxy.heatcalc.ru/recognize_archive.php?access=1')).json();
            if (data && data.ok) {
                this._access = { users: data.users || {}, regions: data.regions || {}, dists: data.dists || {} };
                this.syncButton();
            }
        } catch (e) {
            console.warn('Списки доступа к распознаванию не получены:', e.message);
        }
    },

     
    syncButton() {
        const tab = document.getElementById('tab_recognize');
        if (tab) tab.style.display = this.isAllowed() ? '' : 'none';
    },

     
    async undoApply() {
        if (!app._recognizeUndo) return;
        if (!await app.confirm('Убрать из сметы все позиции, добавленные распознаванием?')) return;
        app.undoRecognized();
        app.alert('Распознанные позиции убраны из сметы.');
    },

    
    
    

     
 
 
 
 
 
 
    mountInline(container) {
        if (!container) return;

        if (!document.getElementById('rec_body')) {
            container.innerHTML = `
              <div class="rec-panel">
                <div class="rec-head">
                  <div>
                    <div class="rec-title"><span id="rec_title_text">Распознавание сметы или плана этажа</span></div>
                    <div class="rec-steps">
                      <span class="rec-step on" data-s="1">1. Загрузка</span>
                      <span class="rec-step" data-s="2">2. Проверка</span>
                      <span class="rec-step" data-s="3" id="rec_step3">3. Перенос</span>
                    </div>
                  </div>
                  <div class="rec-head-btns">
                    <span class="rec-quota ok" id="rec_quota_badge" tabindex="0" data-tip="Считаю остаток…"
                          onclick="this.classList.toggle('open')" onblur="this.classList.remove('open')">🔍 …</span>
                    <button class="rec-btn-g" id="rec_undo_apply"
                            style="display:none" onclick="RecognizeUI.undoApply()">
                      ↶ Отменить прошлое распознавание</button>
                    <button class="rec-btn-g" id="rec_undo_plan"
                            style="display:none" onclick="RecognizePlan.undoApply()">
                      ↶ Вернуть комнаты</button>
                    <button class="rec-btn-g" id="rec_undo_sketch"
                            style="display:none" onclick="RecognizeSketch.undoApply()">
                      ↶ Вернуть котельную</button>
                  </div>
                </div>
                <div class="rec-body" id="rec_body"></div>
              </div>`;

            this._onPaste = (e) => {
                
                if (app.state.viewMode !== 'recognize' || this._rows.length) return;
                if (typeof RecognizePlan !== 'undefined' && RecognizePlan._rows.length) return;
                if (typeof RecognizeSketch !== 'undefined' && RecognizeSketch._items.length) return;

                
                
                const t = e.target;
                if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;

                const cd = e.clipboardData;
                if (!cd) return;

                const it = [...(cd.items || [])].find(i => i.type.startsWith('image/'));
                if (it) { this.handleFile(it.getAsFile()); return; }

                 
 
 
 
 
 
 
 
                let html = '';
                let plain = '';
                try { html = cd.getData('text/html') || ''; } catch (_) {}
                try { plain = cd.getData('text/plain') || ''; } catch (_) {}
                const src = html.trim() ? html : plain;
                if (!src || !src.trim()) return;

                e.preventDefault();
                const asHtml = !!html.trim();
                this.handleFile(new File(
                    [src],
                    asHtml ? 'вставленный текст.html' : 'вставленный текст.txt',
                    { type: asHtml ? 'text/html' : 'text/plain' }
                ));
            };
            document.addEventListener('paste', this._onPaste);

            
            
            
            this._onKey = (e) => {
                if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                if (app.state.viewMode !== 'recognize' || this._busy) return;
                const t = e.target;
                if (t && (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName) || t.isContentEditable)) return;
                const go = document.getElementById('rec_go');
                if (!go || go.disabled || go.offsetParent === null) return;
                e.preventDefault();
                this.run();
            };
            document.addEventListener('keydown', this._onKey);

            this.renderUpload();
            this.loadPriceIndex();
        }

        const u = document.getElementById('rec_undo_apply');
        if (u) u.style.display = app._recognizeUndo ? '' : 'none';
        const up = document.getElementById('rec_undo_plan');
        if (up) up.style.display = (typeof RecognizePlan !== 'undefined' && RecognizePlan._undo) ? '' : 'none';
        const us = document.getElementById('rec_undo_sketch');
        if (us) us.style.display = (typeof RecognizeSketch !== 'undefined' && RecognizeSketch._undo) ? '' : 'none';
        this.refreshQuotaBadge();
    },

     
    close() {
        app.setViewMode('equipment');
    },

    
    
    
    
    
    
    
    
    
    
    
    
    
    
    
    

     
    syncDocKind() {
        
        
        const plan = !!this._project;
        const t = document.querySelector('#rec_drop .rec-drop-t');
        const s = document.querySelector('#rec_drop .rec-drop-s');
        const ico = document.querySelector('#rec_drop .rec-drop-ico');
        if (t) t.textContent = plan ? 'Перетащите план этажа сюда' : 'Перетащите смету или план этажа сюда';
        if (s) s.textContent = plan
            ? 'чертёж, скан, фото или эскиз от руки · PDF или картинка · один лист — один этаж, несколько этажей грузите несколькими файлами · или нажмите для выбора · или вставьте снимок через Ctrl+V'
            : 'смета — фото, PDF, Excel, Word или HTML · план этажа — чертёж, скан, фото или эскиз от руки, один лист — один этаж · или нажмите для выбора · или вставьте снимок или текст через Ctrl+V';
        if (ico) ico.textContent = plan ? '📐' : '📄';
        const st = document.getElementById('rec_status');
        if (st && !this._img && !(this._imgs && this._imgs.length) && !this._text && !(this._docs && this._docs.length)) {
            st.textContent = plan
                ? 'Планы этажей: PDF, фото, сканы, эскизы'
                : 'Смета или план этажа: фото и сканы, а также PDF, Excel, Word, HTML';
        }
        this.setHead(plan ? 'plan' : 'any');
    },

     
 
 
 
    setHead(kind) {
        const t = document.getElementById('rec_title_text');
        const s3 = document.getElementById('rec_step3');
        if (kind === 'plan') {
            
            
            if (t) t.textContent = this._project ? 'Распознавание проекта' : 'Распознавание плана этажа';
            if (s3) s3.textContent = '3. В расчёт';
        } else if (kind === 'sketch') {
            if (t) t.textContent = 'Распознавание эскиза котельной';
            if (s3) s3.textContent = '3. В расчёт';
        } else if (kind === 'estimate') {
            
            
            if (t) t.textContent = this._specMode ? 'Смета по спецификации проекта' : 'Распознавание рукописной сметы';
            if (s3) s3.textContent = '3. В смету';
        } else {
            if (t) t.textContent = 'Распознавание сметы или плана этажа';
            if (s3) s3.textContent = '3. Перенос';
        }
    },

    
    
    
    
    
    
    
    
    
    
    
    
    
    

     
    async grayOf(b64, side) {
        const max = side || 480;
        const img = await new Promise((res, rej) => {
            const im = new Image();
            im.onload = () => res(im);
            im.onerror = () => rej(new Error('снимок не открылся'));
            im.src = 'data:image/jpeg;base64,' + b64;
        });
        const k = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * k));
        const h = Math.max(1, Math.round((img.height || 1) * k));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h).data;
        const g = new Uint8Array(w * h);
        for (let i = 0, q = 0; i < g.length; i++, q += 4) {
            g[i] = (d[q] * 299 + d[q + 1] * 587 + d[q + 2] * 114) / 1000 | 0;
        }
        return { g, w, h };
    },

     
 
 
 
 
 
 
    flattenLight(px) {
        const g = px.g, w = px.w, h = px.h;
        const cell = Math.max(16, Math.round(Math.min(w, h) / 8));
        const out = new Uint8Array(w * h);
        for (let cy = 0; cy < h; cy += cell) {
            for (let cx = 0; cx < w; cx += cell) {
                const xb = Math.min(w, cx + cell), yb = Math.min(h, cy + cell);
                
                
                const hist = new Uint32Array(256);
                let n = 0;
                for (let y = cy; y < yb; y++) for (let x = cx; x < xb; x++) { hist[g[y * w + x]]++; n++; }
                let acc = 0, bg = 255;
                for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.1) { bg = v || 1; break; } }
                for (let y = cy; y < yb; y++) {
                    for (let x = cx; x < xb; x++) {
                        const i = y * w + x;
                        out[i] = Math.min(255, Math.round(g[i] * 220 / bg));
                    }
                }
            }
        }
        return { g: out, w, h };
    },

     
    otsuThreshold(g) {
        const hist = new Array(256).fill(0);
        for (let i = 0; i < g.length; i++) hist[g[i]]++;
        const total = g.length;
        let sum = 0;
        for (let t = 0; t < 256; t++) sum += t * hist[t];
        let sumB = 0, wB = 0, best = -1, thr = 128, mDark = 0, mLight = 0;
        for (let t = 0; t < 256; t++) {
            wB += hist[t];
            if (!wB) continue;
            const wF = total - wB;
            if (!wF) break;
            sumB += t * hist[t];
            const mB = sumB / wB, mF = (sum - sumB) / wF;
            const v = wB * wF * (mB - mF) * (mB - mF);
            if (v > best) { best = v; thr = t; mDark = mB; mLight = mF; }
        }
        return { thr, contrast: mLight - mDark };
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    planScore(raw) {
        if (!raw.w || !raw.h || raw.w < 80 || raw.h < 80) return { plan: false, why: { small: true } };
        const px = this.flattenLight(raw);
        const g = px.g, w = px.w, h = px.h;
        const o = this.otsuThreshold(g);
        
        if (o.contrast < 40) return { plan: false, why: { contrast: o.contrast } };

        const dark = new Uint8Array(w * h);
        let ink = 0;
        for (let i = 0; i < g.length; i++) if (g[i] <= o.thr) { dark[i] = 1; ink++; }
        const inkFrac = ink / (w * h);

        const MIN_RUN_H = Math.round(w * 0.25), MIN_RUN_V = Math.round(h * 0.25);
        let hLong = 0, bands = 0, inBand = false;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        const hRuns = [];
        for (let y = 0; y < h; y++) {
            let run = 0, max = 0, cnt = 0;
            for (let x = 0; x < w; x++) {
                if (dark[y * w + x]) {
                    cnt++;
                    if (++run > max) max = run;
                    if (x < x0) x0 = x;
                    if (x > x1) x1 = x;
                } else run = 0;
            }
            if (max >= MIN_RUN_H) { hLong++; hRuns.push(max); }
            if (cnt) { if (y < y0) y0 = y; y1 = y; }
            
            
            if (cnt / w > 0.02) { if (!inBand) { bands++; inBand = true; } } else inBand = false;
        }
        let vLong = 0;
        const vRuns = [];
        for (let x = 0; x < w; x++) {
            let run = 0, max = 0;
            for (let y = 0; y < h; y++) {
                if (dark[y * w + x]) { if (++run > max) max = run; } else run = 0;
            }
            if (max >= MIN_RUN_V) { vLong++; vRuns.push(max); }
        }

        
        
        
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
        const partial = hRuns.filter(v => v < bw * 0.85).length
            + vRuns.filter(v => v < bh * 0.85).length;

        
        let empty = 0, cells = 0;
        if (x1 >= x0 && y1 >= y0) {
            const N = 32;
            const cw = (x1 - x0 + 1) / N, ch = (y1 - y0 + 1) / N;
            for (let cy = 0; cy < N; cy++) {
                for (let cx = 0; cx < N; cx++) {
                    const xa = x0 + Math.floor(cx * cw), xb = x0 + Math.floor((cx + 1) * cw);
                    const ya = y0 + Math.floor(cy * ch), yb = y0 + Math.floor((cy + 1) * ch);
                    let has = 0;
                    for (let y = ya; y < yb && !has; y++) {
                        for (let x = xa; x < xb; x++) if (dark[y * w + x]) { has = 1; break; }
                    }
                    cells++;
                    if (!has) empty++;
                }
            }
        }
        const emptyFrac = cells ? empty / cells : 0;

        const why = { inkFrac: inkFrac, hLong: hLong, vLong: vLong, bands: bands,
            emptyFrac: emptyFrac, partial: partial };
        const plan = inkFrac > 0.004 && inkFrac < 0.18
            && hLong >= 2 && vLong >= 2
            && partial >= 2
            && bands <= 12
            && emptyFrac >= 0.45;
        return { plan: plan, why: why };
    },

     
 
 
 
 
 
    async looksLikePlan() {
        if (this._text || (this._docs && this._docs.length)) return false;
        const imgs = (this._imgs && this._imgs.length) ? this._imgs : (this._img ? [this._img] : []);
        if (!imgs.length) return false;
        try {
            for (const b of imgs.slice(0, 3)) {
                if (!this.planScore(await this.grayOf(b)).plan) return false;
            }
            return true;
        } catch (e) {
            return false;   
        }
    },

     
 
 
 
 
 
 
 
    async loadPriceIndex() {
        if (this._priceLoaded || typeof RecognizeMatch === 'undefined') return;
        this._priceLoaded = true;

        
        
        
        const sources = [
            'https://proxy.heatcalc.ru/price_index.php',
            'price_index.json',
        ];

        for (const url of sources) {
            try {
                const r = await fetch(url);
                if (!r.ok) throw new Error('HTTP ' + r.status);
                const idx = await r.json();
                if (!idx.items || !idx.items.length) throw new Error('пустой индекс');

                
                
                
                let items = idx.items;
                if (typeof app !== 'undefined' && typeof app.filterPriceItemsByTariff === 'function') {
                    try { await app.loadAppSettings(); } catch (e) {   }
                    items = app.filterPriceItemsByTariff(items);
                }

                RecognizeMatch.setPriceIndex(items);
                this._priceItems = items;
                this._priceVersion = idx.version || '';
                this._catIndex = null;   
                
                
                
                this._catById = null;
                console.info(`Прайс-лист ${idx.version}: ${idx.items.length} позиций (${url})`);
                return;
            } catch (e) {
                console.warn('Прайс-лист не загружен из ' + url + ':', e.message);
            }
        }
        console.warn('Поиск идёт только по каталогу.');
    },

    step(n) {
        document.querySelectorAll('.rec-step').forEach(el => {
            el.classList.toggle('on', +el.dataset.s <= n);
        });
    },

    
    
    

    renderUpload() {
        this.step(1);
        document.getElementById('rec_body').innerHTML = `
          ${this.draftBanner()}
          <!-- Пустой экран вкладки оформлен тем же, чем пустая смета: бумага в
               крапинку (.empty-state-pad) и та же стопка «значок — заголовок — пояснение»
               (.empty-state-hint). Классы rec-drop-* остаются: по ним syncDocKind()
               подменяет текст, когда становится понятно, что загружен план. -->
          <div class="rec-drop empty-state-pad" id="rec_drop">
            <div class="empty-state-hint">
              <span class="rec-drop-ico empty-state-icon">📄</span>
              <div class="rec-drop-t empty-state-title">Перетащите смету сюда</div>
              <div class="rec-drop-s empty-state-text">фото, PDF, Excel, Word или HTML · или нажмите для выбора · или вставьте скриншот или текст через Ctrl+V</div>
            </div>
          </div>
          <div class="rec-prev-row" id="rec_prev_wrap">
            <div class="rec-prev-wrap">
              <img id="rec_prev" class="rec-prev" alt="">
              <button class="rec-prev-turn" title="Повернуть снимок"
                      onclick="RecognizeUI.rotateSingle()">⟳</button>
              <button class="rec-prev-del" title="Убрать файл"
                      onclick="RecognizeUI.clearFile()">✕</button>
            </div>
            <button class="rec-add-tile" title="${this.ADD_HINT}"
                    onclick="RecognizeUI.pickMore()">+</button>
          </div>
          <div class="rec-actions">
            <button class="calc-dialog-btn calc-dialog-btn-confirm" id="rec_go"
                    style="display:none" disabled>Распознать</button>
            <span class="rec-status" id="rec_status">Фото и сканы, а также PDF, Excel, Word, HTML</span>
            <span class="rec-status" id="rec_quota" style="margin-left:auto"></span>
          </div>
          <div class="rec-err" id="rec_block" style="display:none"></div>`;

        
        
        this.showQuota();
        this.syncDocKind();
        this.tickBlock();

        const drop = document.getElementById('rec_drop');
        drop.onclick = () => this.pickFiles(files => this.handleFiles(files));
        drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
        drop.ondragleave = () => drop.classList.remove('over');
        drop.ondrop = e => {
            e.preventDefault();
            drop.classList.remove('over');
            const files = [...e.dataTransfer.files];
            if (files.length) this.handleFiles(files);
        };
        document.getElementById('rec_go').onclick = () => this.run();
    },

     
    pickFiles(onPicked) {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = (typeof RecognizeFiles !== 'undefined') ? RecognizeFiles.ACCEPT : 'image/*';
        inp.multiple = true;   
        inp.style.display = 'none';
        document.body.appendChild(inp);
        inp.onchange = e => {
            const files = [...e.target.files];
            inp.remove();
            if (files.length) onPicked(files);
        };
        inp.click();
    },

     
    pickMore() {
        this.pickFiles(files => (this._docs && this._docs.length)
            ? this.addDocs(files)
            : this.addSheets(files));
    },

     
 
 
 
 
 
    async addSheets(files) {
        const start = this._imgs && this._imgs.length ? this._imgs.slice() : (this._img ? [this._img] : []);
        const added = [];
        let skipped = 0;

        this.setGoReady(false);

        for (const f of files) {
            const kind = RecognizeFiles ? RecognizeFiles.kindOf(f) : 'image';
            this.setStatus(`Готовлю лист ${start.length + added.length + 1}…`);

            if (kind === 'image') {
                const b = await this.prepareToBase64(f);
                if (b) added.push(b); else skipped++;
                continue;
            }

            
            
            try {
                
                
                
                const r = await RecognizeFiles.extract(f, (m) => this.setStatus(m),
                    { forceImages: !!this._project });
                if (r.images && r.images.length) {
                    this.notePdfNames(r, f.name);
                    added.push(...r.images);
                }
                else skipped++;
            } catch (e) {
                skipped++;
            }
        }

        if (!added.length) {
            this.setGoReady(!!(start.length));
            this.setStatus(skipped
                ? 'Дослать листом можно фото или скан. Файл с текстом распознаётся отдельно — уберите загруженное и выберите его.'
                : 'Ничего не добавлено.');
            return;
        }

        this._imgs = start.concat(added);
        this._img = null;
        this._text = '';
        this._docs = [];
        this._fileKind = 'image';
        this._fileName = `${this._imgs.length} листов`;

        const dl = document.getElementById('rec_docs');
        if (dl) dl.style.display = 'none';
        this.showImagesPreview();
        this.setGoReady(true);

        const dups = this.duplicates().size;
        this.setStatus(`${this._imgs.length} листов готовы — можно распознавать все вместе` +
            (skipped ? ` · не удалось добавить: ${skipped}` : '') +
            (dups ? ` · повторов: ${dups}` : ''));
    },

     
    removeSheet(i) {
        if (!this._imgs) return;
        this._imgs.splice(i, 1);
        if (!this._imgs.length) { this.clearFile(); return; }
        this._fileName = `${this._imgs.length} листов`;
        this.showImagesPreview();
        this.setStatus(`${this._imgs.length} ${this._imgs.length === 1 ? 'лист готов' : 'листов готовы'} — можно распознавать`);
    },

     
 
 
 
 
    syncDrop() {
        const drop = document.getElementById('rec_drop');
        if (!drop) return;
        const has = !!this._img || !!(this._imgs && this._imgs.length) || !!this._text;
        drop.style.display = has ? 'none' : '';
    },

     
    clearFile() {
        this.clearFileState();

        const wrap = document.getElementById('rec_prev_wrap');
        if (wrap) wrap.style.display = 'none';
        const box = document.getElementById('rec_imgs');
        if (box) box.style.display = 'none';
        const dup = document.getElementById('rec_dup');
        if (dup) dup.remove();
        const frame = document.getElementById('rec_frame');
        if (frame) frame.remove();
        const fnote = document.getElementById('rec_filenote');
        if (fnote) fnote.remove();
        const dl = document.getElementById('rec_docs');
        if (dl) dl.style.display = 'none';
        const err = document.querySelector('#rec_body .rec-err');
        if (err) err.remove();
        this.setGoReady(false);
        this.setStatus('Фото и сканы, а также PDF, Excel, Word, HTML');
        this.syncDrop();
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    async resetAll(silent) {
        
        
        if (this._busy) return;
        const planRows = (typeof RecognizePlan !== 'undefined') ? RecognizePlan._rows.length : 0;
        const sketchItems = (typeof RecognizeSketch !== 'undefined') ? RecognizeSketch._items.length : 0;
        const hasWork = !!(this._rows && this._rows.length) || !!this._img ||
            !!(this._imgs && this._imgs.length) || !!this._text || !!planRows || !!sketchItems;
        
        
        
        if (!hasWork) { this.resetScreen(); return; }
        if (!silent && !await app.confirm(
            'Сбросить распознавание? Разобранные строки и загруженный файл будут очищены.')) return;

        this.clearFileState();
        
        
        this.dropDraft();

        this._rows = [];
        this._skipped = [];
        this._onlyBad = false;
        this._profile = null;
        this._sys = null;
        this._sysChosen = null;
        this._convBase = null;
        this._sysFromModel = null;
        this._undo = [];
        this._tab = 'eq';
        this._ourWorks = null;
        this._analogOn = false;
        this._analogSaved = 0;
        this._deep = 0;
        this._mergeInfo = '';
        this._parseWarning = '';
        this._failedSheets = [];
        this._apiCalls = 0;
        this._apiLog = [];
        this._fromCache = 0;
        this._cmpDiscount = null;
        this._cmpApplyDiscount = false;
        if (typeof RecognizePlan !== 'undefined') RecognizePlan.reset();
        if (typeof RecognizeSketch !== 'undefined') RecognizeSketch.reset();

        this.resetScreen();
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
    resetScreen() {
        if (app.state.viewMode === 'recognize' && document.getElementById('rec_body')) {
            this.renderUpload();
            return;
        }
        const panel = document.getElementById('panel_recognize');
        if (panel) panel.innerHTML = '';
    },

     
    clearFileState() {
        this._specMode = false;   
        this._img = null;
        this._imgs = null;
        this._file = null;
        this._files = null;     
        this._text = '';
        this._docs = [];
        this._fileName = '';
        this._fileKind = null;
        this._imgWarn = null;   
        this._fileNote = '';    
        this._fileNoteHead = '';
        if (this._project) {
            this._project = null;
            this.syncDocKind();     
        }
    },

     
 
 
 
 
    setGoReady(ready) {
        const go = document.getElementById('rec_go');
        if (!go) return;
        
        
        go.style.display = ready && !this.hasSpecChoice() ? '' : 'none';
        go.disabled = !ready;
    },

     
 
 
 
 
     
 
 
 
 
 
 
 
     
 
 
 
 
 
 
 
 
 
    async handleFiles(files) {
        const images = files.filter(f => RecognizeFiles && RecognizeFiles.kindOf(f) === 'image');
        if (images.length > 1) {
            this._text = '';
            this._docs = [];
            this._img = null;
            this._imgs = [];
            this._files = images;
            this._fileKind = 'image';
            this._fileName = `${images.length} листов`;
            this.setGoReady(false);
            const dl = document.getElementById('rec_docs');
            if (dl) dl.style.display = 'none';
            for (let i = 0; i < images.length; i++) {
                this.setStatus(`Готовлю лист ${i + 1} из ${images.length}…`);
                this._imgs.push(await this.prepareToBase64(images[i]));
            }
            this.showImagesPreview();
            this.setGoReady(true);
            this.setStatus(`${images.length} листов готовы — можно распознавать все вместе`);
            return;
        }

        await this.handleFile(files[0]);

        
        
        
        const rest = files.slice(1);
        if (!rest.length) return;
        if (this._docs && this._docs.length) return this.addDocs(rest);
        
        
        
        
        if (this._img || (this._imgs && this._imgs.length)) return this.addSheets(rest);
    },

    
    
    
    
    
    
    
    
    
    
    
    
    
    
    

    IMG_MAX: 1600,

     
    imgKey(b) {
        const s = String(b || '');
        return s.length + ':' + s.slice(0, 48) + s.slice(-48);
    },

    frameHintsOf(b) {
        return (this._imgWarn && this._imgWarn.get(this.imgKey(b))) || null;
    },

     
 
 
 
 
 
    noteImgName(b, name) {
        if (!b || !name) return;
        if (!this._imgNames) this._imgNames = new Map();
        this._imgNames.set(this.imgKey(b), String(name));
    },

    imgNameOf(b) {
        return (this._imgNames && this._imgNames.get(this.imgKey(b))) || '';
    },

     
 
 
 
 
    notePdfNames(r, fileName) {
        (r.images || []).forEach((b, k) => this.noteImgName(b,
            r.pageNames && r.pageNames[k] ? `${fileName} — ${r.pageNames[k]}`
                : r.images.length > 1 ? `${fileName} — стр. ${k + 1}` : fileName));
    },

     
 
 
 
 
 
    async decodeImage(file) {
        if (typeof createImageBitmap === 'function') {
            try {
                return await createImageBitmap(file, { imageOrientation: 'from-image' });
            } catch (e) {   }
        }
        return await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('картинка не прочиталась'));
            img.src = URL.createObjectURL(file);
        });
    },

     
    drawScaled(src, turn) {
        const w0 = src.width, h0 = src.height;
        const k = Math.min(1, this.IMG_MAX / Math.max(w0, h0));
        const w = Math.round(w0 * k), h = Math.round(h0 * k);
        const swap = (turn === 90 || turn === 270);

        const c = document.createElement('canvas');
        c.width = swap ? h : w;
        c.height = swap ? w : h;
        const ctx = c.getContext('2d');
        if (turn) {
            ctx.translate(c.width / 2, c.height / 2);
            ctx.rotate(turn * Math.PI / 180);
            ctx.drawImage(src, -w / 2, -h / 2, w, h);
        } else {
            ctx.drawImage(src, 0, 0, w, h);
        }
        return c;
    },

     
 
 
 
 
 
 
 
 
    
    
    
    
    
    
    
     
 
 
 
 
 
 
 
 
 
 
 
    FRAME_DARK: 140,          
    FRAME_EDGE_STEP: 40,      
    FRAME_EDGE_MIN: 0.004,    

    frameHints(canvas) {
        const hints = [];
        try {
            
            const side = Math.min(600, canvas.width, canvas.height);
            const x = Math.round((canvas.width - side) / 2);
            const y = Math.round((canvas.height - side) / 2);
            const d = canvas.getContext('2d').getImageData(x, y, side, side).data;

            let sum = 0, edges = 0, n = 0;
            const gray = new Uint8Array(side * side);
            for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
                gray[p] = g;
                sum += g;
            }
            const mean = sum / gray.length;

            for (let row = 0; row < side; row++) {
                for (let col = 1; col < side; col++) {
                    const p = row * side + col;
                    if (Math.abs(gray[p] - gray[p - 1]) > this.FRAME_EDGE_STEP) edges++;
                    n++;
                }
            }

            if (mean < this.FRAME_DARK) hints.push('темновато — при съёмке добавьте света');
            if (n && edges / n < this.FRAME_EDGE_MIN) {
                hints.push('снимок нерезкий — переснимите, это дешевле переделки сметы');
            }
        } catch (e) {
            
            
            return hints;
        }
        return hints;
    },

     
 
 
 
 
 
 
 
    async prepareImages(files, onStatus) {
        const imgs = [];
        let skipped = 0;
        for (const f of files) {
            const kind = (typeof RecognizeFiles !== 'undefined') ? RecognizeFiles.kindOf(f) : 'image';
            if (onStatus) onStatus(`Готовлю ${f.name}…`);

            if (kind === 'image') {
                const b = await this.prepareToBase64(f);   
                if (b) imgs.push(b); else skipped++;
                continue;
            }
            if (!kind) { skipped++; continue; }

            try {
                const r = await RecognizeFiles.extract(f, (m) => { if (onStatus) onStatus(m); },
                    { forceImages: true });
                if (r.images && r.images.length) {
                    this.notePdfNames(r, f.name);
                    imgs.push(...r.images);
                } else skipped++;
            } catch (e) {
                console.warn('Файл не прочитан:', f.name, e.message);
                skipped++;
            }
        }
        return { imgs, skipped };
    },

     
    async prepareToBase64(file) {
        try {
            const src = await this.decodeImage(file);
            const c = this.drawScaled(src, 0);
            const b = c.toDataURL('image/jpeg', 0.85).split(',')[1];

            const hints = this.frameHints(c);
            if (!this._imgWarn) this._imgWarn = new Map();
            this._imgWarn.set(this.imgKey(b), hints);
            this.noteImgName(b, file.name);
            if (src.close) src.close();
            return b;
        } catch (e) {
            return null;
        }
    },

     
 
 
 
 
 
 
 
    async rotateSheet(i) {
        const list = this._imgs || [];
        const b = list[i];
        if (!b) return;
        const turned = await this.turnBase64(b);
        if (!turned) return;
        list[i] = turned;
        this.showImagesPreview();
    },

    async rotateSingle() {
        if (!this._img) return;
        const turned = await this.turnBase64(this._img);
        if (!turned) return;
        this._img = turned;
        const prev = document.getElementById('rec_prev');
        if (prev) prev.src = 'data:image/jpeg;base64,' + turned;
        this.showFrameHints();
    },

    turnBase64(b) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const c = this.drawScaled(img, 90);
                const out = c.toDataURL('image/jpeg', 0.85).split(',')[1];
                
                
                if (!this._imgWarn) this._imgWarn = new Map();
                this._imgWarn.set(this.imgKey(out), this._imgWarn.get(this.imgKey(b)) || []);
                this.noteImgName(out, this.imgNameOf(b));
                resolve(out);
            };
            img.onerror = () => resolve(null);
            img.src = 'data:image/jpeg;base64,' + b;
        });
    },

     
 
 
 
 
 
 
    showFileNote() {
        const host = document.getElementById('rec_body');
        if (!host || !this._fileNote) return;
        let box = document.getElementById('rec_filenote');
        if (!box) {
            box = document.createElement('div');
            box.id = 'rec_filenote';
            const actions = host.querySelector('.rec-actions');
            if (actions) host.insertBefore(box, actions); else host.appendChild(box);
        }
        const esc = s => String(s).replace(/[&<>]/g, '');
        
        
        
        
        
        
        if (this._project) {
            box.className = 'rec-proj';
            box.innerHTML = this.projectCardHtml() + this.specChoiceHtml();
            if (this.hasSpecChoice()) { const go = document.getElementById('rec_go'); if (go) go.style.display = 'none'; }
            return;
        }
        box.className = 'rec-frame';
        box.innerHTML = `<b>${esc(this._fileNoteHead || 'Файл прочитан не полностью')}</b><div>${esc(this._fileNote)}</div>`;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
    hasSpecChoice() {
        return !!(this._project && this._project.spec && this._project.spec.length);
    },

    
    PROJ_ICONS: {
        ai: '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/>',
        list: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
        house: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
    },
    projIcon(name) {
        return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.PROJ_ICONS[name]}</svg>`;
    },

     
 
 
 
    projectCardHtml() {
        const p = this._project || {};
        const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const total = (p.pages || []).length;
        const eng = p.eng || [];
        
        const sheets = arr => arr.length ? 'л. ' + [...new Set(arr)].sort((a, b) => a - b).join(', ') : '';
        
        const rows = [
            ['Помещения', sheets((p.rooms || []).map(x => x.num))],
            ['Отопление и ТП', sheets(eng.filter(e => e.kind === 'heat').map(e => e.num))],
            ['Вода и канализация', sheets(eng.filter(e => e.kind === 'water').map(e => e.num))],
            ['Вентиляция', sheets(eng.filter(e => e.kind === 'vent').map(e => e.num))],
            ['Спецификация', (p.spec || []).length ? `${p.spec.length} ${this.plural(p.spec.length, 'позиция', 'позиции', 'позиций')}` : ''],
            ['Примечания', (p.notes || []).length ? `${p.notes.length} ${this.plural(p.notes.length, 'блок', 'блока', 'блоков')}` : ''],
        ].filter(r => r[1]);
        const used = new Set([...(p.rooms || []).map(x => x.num), ...eng.map(e => e.num)]).size;
        const sub = total ? `Листы отобраны по штампам: в работу ${used} из ${total}, остальные для сметы не нужны.` : esc(this._fileNote);
        return `<div class="rec-proj-head">
                <div class="rec-proj-ico">${this.projIcon('ai')}</div>
                <div>
                  <div class="rec-proj-title">Проект разобран</div>
                  <div class="rec-proj-sub">${sub}</div>
                </div>
            </div>
            <div class="rec-proj-sheets">${rows.map(([k, v]) => `<div class="rec-proj-row"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
    },

    specChoiceHtml() {
        if (!this.hasSpecChoice()) return '';
        
        
        const opt = (icon, title, text, time, btn, tip, onclick) => `
              <div class="rec-proj-opt">
                <div class="rec-proj-opt-main">
                  <div class="rec-proj-opt-head"><span class="rec-proj-opt-ico">${this.projIcon(icon)}</span><b>${title}</b><span class="rec-proj-time">${time}</span></div>
                  <div class="rec-proj-opt-text">${text}</div>
                </div>
                <button class="calc-dialog-btn calc-dialog-btn-confirm" title="${tip}" onclick="${onclick}">${btn}</button>
              </div>`;
        return `<div class="rec-proj-choice">
            <div class="rec-proj-ask">Как собрать смету — выберите одно, иначе оборудование задвоится</div>
            ${opt('list', 'Смета по проекту',
                'Оборудование из спецификации проектировщика, аналоги — с пометкой «проверьте». Когда заказчик хочет ровно по проекту.',
                '≈10 с', 'Смета по проекту',
                'Смета из таблицы спецификации проектировщика — без расчёта теплопотерь', 'RecognizeUI.startSpecReview()')}
            ${opt('house', 'Свой расчёт по помещениям',
                'ИИ читает помещения с листов, считает теплопотери и подбирает наше оборудование. Когда нужно проверить проект или поставить своё.',
                '≈1–2 мин', 'Посчитать по помещениям',
                'Распознать листы проекта и посчитать по теплопотерям помещений', 'RecognizeUI.run()')}
        </div>`;
    },

     
    showFrameHints() {
        const host = document.getElementById('rec_body');
        if (!host) return;
        let box = document.getElementById('rec_frame');
        const list = (this._imgs && this._imgs.length) ? this._imgs : (this._img ? [this._img] : []);

        const lines = [];
        list.forEach((b, i) => {
            const h = this.frameHintsOf(b);
            if (h && h.length) {
                lines.push((list.length > 1 ? `Лист ${i + 1}: ` : '') + h.join(' · '));
            }
        });

        if (!lines.length) { if (box) box.remove(); return; }
        if (!box) {
            box = document.createElement('div');
            box.id = 'rec_frame';
            box.className = 'rec-frame';
            const actions = host.querySelector('.rec-actions');
            if (actions) host.insertBefore(box, actions); else host.appendChild(box);
        }
        box.innerHTML = `<b>Проверьте кадр</b> — распознать можно и так, но ошибок будет больше.
            <div>${lines.map(l => `<div>${l.replace(/[&<>]/g, '')}</div>`).join('')}</div>`;
    },

     
    showImagesPreview() {
        const wrap = document.getElementById('rec_prev_wrap');
        if (wrap) wrap.style.display = 'none';
        let box = document.getElementById('rec_imgs');
        if (!box) {
            box = document.createElement('div');
            box.id = 'rec_imgs';
            box.className = 'rec-imgs';
            const host = document.getElementById('rec_body');
            const actions = host && host.querySelector('.rec-actions');
            if (actions) host.insertBefore(box, actions); else if (host) host.appendChild(box);
        }
        const dups = this.duplicates();
        box.innerHTML = (this._imgs || []).map((b, i) => {
            const first = dups.get(i);
            return `<div class="rec-thumb${first === undefined ? '' : ' dup'}"${
                first === undefined ? '' : ` title="Тот же лист, что и №${first + 1}"`}>
               <img src="data:image/jpeg;base64,${b}" alt="лист ${i + 1}"><span>${i + 1}</span>
               ${first === undefined ? '' : '<em class="rec-dup-tag">дубль</em>'}
               ${(this.frameHintsOf(b) || []).length ? '<em class="rec-frame-tag" title="Есть замечания по кадру — смотрите под миниатюрами">кадр</em>' : ''}
               <button class="rec-thumb-turn" title="Повернуть лист"
                       onclick="RecognizeUI.rotateSheet(${i})">⟳</button>
               <button class="rec-thumb-del" title="Убрать лист"
                       onclick="RecognizeUI.removeSheet(${i})">✕</button></div>`;
        }).join('') +
            `<button class="rec-add-tile" title="${this.ADD_HINT}"
                     onclick="RecognizeUI.pickMore()">+</button>`;
        box.style.display = 'flex';
        this.showDupNote(dups, box);
        this.showFrameHints();
        this.syncDrop();
    },

     
 
 
 
 
 
 
 
 
    duplicates() {
        const seen = new Map();
        const dups = new Map();
        (this._imgs || []).forEach((b, i) => {
            if (!b) return;
            
            
            const key = b.length + ':' + b.slice(0, 48) + b.slice(-48);
            const first = seen.get(key);
            if (first !== undefined && this._imgs[first] === b) dups.set(i, first);
            else if (first === undefined) seen.set(key, i);
        });
        return dups;
    },

     
    showDupNote(dups, box) {
        let note = document.getElementById('rec_dup');
        if (!dups.size) { if (note) note.remove(); return; }

        if (!note) {
            note = document.createElement('div');
            note.id = 'rec_dup';
            note.className = 'rec-dupnote';
            box.parentNode.insertBefore(note, box.nextSibling);
        }
        const list = [...dups.entries()]
            .map(([i, first]) => `лист ${i + 1} = лист ${first + 1}`).join(', ');
        note.innerHTML = `<span>Похоже, один и тот же файл загружен дважды: ${list}.
            Дубли подсвечены — распознавать их повторно не нужно.</span>
          <button class="rec-btn-g" onclick="RecognizeUI.removeDuplicates()">Убрать повторы (${dups.size})</button>`;
    },

     
    removeDuplicates() {
        const dups = this.duplicates();
        if (!dups.size) return;
        this._imgs = this._imgs.filter((_, i) => !dups.has(i));
        this._fileName = `${this._imgs.length} листов`;
        this.showImagesPreview();
        this.setStatus(`Повторы убраны · ${this._imgs.length} ${
            this._imgs.length === 1 ? 'лист' : 'листов'} — можно распознавать`);
    },

    async handleFile(file) {
        this._img = null;
        this._imgs = null;
        this._text = '';
        this._docs = [];
        this._fileName = file.name || '';
        this._file = file;              
        this._files = null;
        const oldImgs = document.getElementById('rec_imgs');
        if (oldImgs) oldImgs.style.display = 'none';
        const oldDocs = document.getElementById('rec_docs');
        if (oldDocs) oldDocs.style.display = 'none';
        const oldDup = document.getElementById('rec_dup');
        if (oldDup) oldDup.remove();
        const oldPrev = document.getElementById('rec_prev_wrap');
        if (oldPrev) oldPrev.style.display = 'none';

        if (typeof RecognizeFiles === 'undefined') { this.prepare(file); return; }

        const kind = RecognizeFiles.kindOf(file);
        this._fileKind = kind;
        if (!kind) {
            this.setStatus('Формат не поддерживается. Нужны фото, PDF, Excel, Word или HTML.');
            return;
        }
        if (kind === 'image') { this.prepare(file); return; }

        this.setGoReady(false);

        try {
            
            
            
            
            
            const r = await RecognizeFiles.extract(file, (m) => this.setStatus(m));

            
            
            
            
            
            
            this._project = r.project || null;
            this._specMode = false;

            this._fileNote = r.note || '';
            this._fileNoteHead = r.noteHead || '';
            if (this._fileNote) this.showFileNote();

            if (r.images && r.images.length) this.notePdfNames(r, file.name);

            if (this._project && r.images && r.images.length) {
                this._imgs = r.images;
                this._img = null;
                this._fileKind = 'image';
                const dl = document.getElementById('rec_docs');
                if (dl) dl.style.display = 'none';
                this.showImagesPreview();
                this.syncDocKind();     
                this.setStatus('Комплект листов проекта — читаю помещения с ' +
                    (r.images.length > 1 ? `${r.images.length} планов` : 'плана'));
            } else if (r.images && r.images.length > 1) {
                 
 
 
 
 
 
 
 
                this._imgs = r.images;
                this._img = null;
                this._fileKind = 'image';
                const dl = document.getElementById('rec_docs');
                if (dl) dl.style.display = 'none';
                this.showImagesPreview();
                this.setStatus(`${r.images.length} ${
                    this.plural(r.images.length, 'страница', 'страницы', 'страниц')
                    } PDF готовы — распознаю их как листы сметы`);
            } else if (r.images && r.images.length) {
                
                this._img = r.images[0];
                const prev = document.getElementById('rec_prev');
                const wrap = document.getElementById('rec_prev_wrap');
                if (prev) prev.src = 'data:image/jpeg;base64,' + this._img;
                if (wrap) wrap.style.display = 'flex';
                this.syncDrop();
                this.setStatus('Страница PDF готова — распознаю как изображение');
            } else if (r.text) {
                this._docs = [{ name: file.name || 'файл', kind, file, text: this.trimText(r.text) }];
                this.syncDocs();
                this.showDocsPreview();
                this.setStatus(this.docsStatus());
            } else {
                this.setStatus('В файле не нашлось ни текста, ни страниц для распознавания.');
                return;
            }
            this.setGoReady(true);
        } catch (e) {
            this.setStatus('');
            const body = document.getElementById('rec_body');
            if (body) {
                const err = document.createElement('div');
                err.className = 'rec-err';
                err.textContent = 'Не удалось прочитать файл: ' + e.message;
                body.appendChild(err);
            }
        }
    },

     
 
 
 
 
 
 
 
 
     
 
 
 
 
 
 
 
    trimText(text) {
        const MAX = this.TEXT_CHUNK * this.TEXT_MAX_CHUNKS;

        
        
        const m = text.match(/(наименовани[ея][\s\S]{0,60}?(кол|сумм|цена))/i);
        if (m && m.index > 200) {
            text = text.slice(m.index);
        }

        if (text.length > MAX) {
            
            
            
            
            const TAIL = 1500;
            text = text.slice(0, MAX - TAIL) +
                '\n[середина документа обрезана по длине; ниже — его конец]\n' +
                text.slice(-TAIL);
        }
        return text;
    },

    
    
    
    
    
    
    
    
    

    DOC_ICONS: {
        pdf:  { label: 'PDF',  color: '#ef4444' },
        xlsx: { label: 'XLS',  color: '#16a34a' },
        xls:  { label: 'XLS',  color: '#16a34a' },
        docx: { label: 'DOC',  color: '#2563eb' },
        html: { label: 'HTML', color: '#f59e0b' },
        text: { label: 'TXT',  color: '#64748b' },
    },

     
    showDocsPreview() {
        const wrap = document.getElementById('rec_prev_wrap');
        if (wrap) wrap.style.display = 'none';
        const imgs = document.getElementById('rec_imgs');
        if (imgs) imgs.style.display = 'none';

        let box = document.getElementById('rec_docs');
        if (!box) {
            box = document.createElement('div');
            box.id = 'rec_docs';
            box.className = 'rec-imgs';
            const host = document.getElementById('rec_body');
            const actions = host && host.querySelector('.rec-actions');
            if (actions) host.insertBefore(box, actions); else if (host) host.appendChild(box);
        }

        box.innerHTML = (this._docs || []).map((d, i) => {
            const ic = this.DOC_ICONS[d.kind] || this.DOC_ICONS.text;
            const lines = d.text.split('\n').length;
            const name = d.name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
            return `<div class="rec-doc" title="${name}">
               <div class="rec-doc-ic" style="background:${ic.color}">${ic.label}</div>
               <div class="rec-doc-name">${name}</div>
               <div class="rec-doc-sub">${lines} ${this.plural(lines, 'строка', 'строки', 'строк')}</div>
               <button class="rec-thumb-del" title="Убрать файл"
                       onclick="RecognizeUI.removeDoc(${i})">✕</button></div>`;
        }).join('') +
            `<button class="rec-add-tile" title="${this.ADD_HINT}"
                     onclick="RecognizeUI.pickMore()">+</button>`;
        box.style.display = 'flex';
        this.syncDrop();
    },

    plural(n, one, few, many) {
        const a = Math.abs(n) % 100, b = a % 10;
        if (a > 10 && a < 20) return many;
        if (b > 1 && b < 5) return few;
        return b === 1 ? one : many;
    },

     
 
 
 
 
 
 
    syncDocs() {
        const MAX = 24000;
        const docs = this._docs || [];
        let text = docs.length > 1
            ? docs.map(d => `[Файл: ${d.name}]\n${d.text}`).join('\n\n')
            : (docs[0] ? docs[0].text : '');
        if (text.length > MAX) text = text.slice(0, MAX) + '\n[текст обрезан — распознаётся начало сметы]';

        this._text = text;
        this._fileKind = docs.length ? docs[0].kind : null;
        this._file = docs.length ? docs[0].file : null;      
        this._fileName = docs.length === 1
            ? docs[0].name
            : `${docs.length} ${this.plural(docs.length, 'файл', 'файла', 'файлов')}`;
    },

    docsStatus() {
        const docs = this._docs || [];
        const lines = docs.reduce((s, d) => s + d.text.split('\n').length, 0);
        if (docs.length === 1) {
            return `${docs[0].name}: извлечено ${lines} ${
                this.plural(lines, 'строка', 'строки', 'строк')} текста, можно распознавать`;
        }
        return `${docs.length} ${this.plural(docs.length, 'файл готов', 'файла готовы', 'файлов готовы')} · ` +
            `${lines} ${this.plural(lines, 'строка', 'строки', 'строк')} текста — можно распознавать все вместе`;
    },

     
    async addDocs(files) {
        this.setGoReady(false);
        let skipped = 0;

        for (const f of files) {
            const kind = RecognizeFiles ? RecognizeFiles.kindOf(f) : null;
            
            if (!kind || kind === 'image') { skipped++; continue; }
            this.setStatus(`Читаю ${f.name}…`);
            try {
                const r = await RecognizeFiles.extract(f, (m) => this.setStatus(m));
                if (r.text) this._docs.push({ name: f.name || 'файл', kind, file: f, text: this.trimText(r.text) });
                else skipped++;
            } catch (e) {
                skipped++;
            }
        }

        this.syncDocs();
        this.showDocsPreview();
        this.setGoReady(!!this._text);
        this.setStatus(this.docsStatus() +
            (skipped ? ` · не удалось добавить: ${skipped} (фото и сканы к файлу с текстом не добавляются)` : ''));
    },

     
    removeDoc(i) {
        if (!this._docs) return;
        this._docs.splice(i, 1);
        if (!this._docs.length) { this.clearFile(); return; }
        this.syncDocs();
        this.showDocsPreview();
        this.setStatus(this.docsStatus());
    },

    async prepare(file) {
        let src;
        try {
            src = await this.decodeImage(file);
        } catch (e) {
            this.setStatus('Картинка не прочиталась — попробуйте другой файл.');
            return;
        }

        const c = this.drawScaled(src, 0);
        const url = c.toDataURL('image/jpeg', 0.85);
        this._img = url.split(',')[1];

        if (!this._imgWarn) this._imgWarn = new Map();
        this._imgWarn.set(this.imgKey(this._img), this.frameHints(c));
        this.noteImgName(this._img, file.name);
        if (src.close) src.close();

        const prev = document.getElementById('rec_prev');
        const wrap = document.getElementById('rec_prev_wrap');
        if (prev) prev.src = url;
        if (wrap) wrap.style.display = 'flex';
        this.syncDrop();
        
        const dl = document.getElementById('rec_docs');
        if (dl) dl.style.display = 'none';
        this.showFrameHints();
        this.setGoReady(true);
        this.setStatus(`${c.width}×${c.height}, ~${Math.round(this._img.length / 1365)} КБ — можно распознавать`);
    },

    setStatus(t) {
        const el = document.getElementById('rec_status');
        if (el) el.textContent = t;
    },

    
    
    
    
    
    
    

    
    
    STAGES_IMG: [
        'Готовим изображение',
        'Читаем рукописный текст',
        'Ищем позиции в каталоге',
        'Проставляем цены и разделы',
    ],
    STAGES_TEXT: [
        'Отправляем текст',
        'Разбираем позиции',
        'Ищем в каталоге',
        'Проставляем цены и разделы',
    ],
    
    STAGES_PLAN: [
        'Готовим изображение',
        'Читаем план: помещения и площади',
        'Считаем окна и наружные стены',
        'Собираем комнаты для расчёта',
    ],

    
    
    STAGES_PROJECT: [
        'Отбираем листы проекта по штампам',
        'Помещения и площади — из экспликации',
        'Окна, тёплый пол, приборы, сантехника — по листам',
        'Примечания и требования проекта',
    ],
    TIPS_PROJECT: [
        () => 'Стены, подписи и марки берём из самого PDF — это точнее картинки',
        () => 'Окна раскладываю по комнатам по концам выносок на обмерном плане',
        () => 'Зоны тёплого пола — по подписям S=, приборы — по маркам РД',
        () => 'Сантехника — по маркам и таблице спецификации: смеситель и раковина — один прибор',
        () => 'Город и климат — по адресу из штампа',
        () => 'Примечания со всех листов — чтобы требования проекта не потерялись',
    ],

     
    progressStart(kind) {
        const proj = kind === 'plan' && !!this._project;
        const sk = kind === 'sketch' && typeof RecognizeSketch !== 'undefined';
        this.STAGES = sk ? RecognizeSketch.STAGES : proj ? this.STAGES_PROJECT : kind === 'plan' ? this.STAGES_PLAN : (kind ? this.STAGES_TEXT : this.STAGES_IMG);
        this._tips = sk ? RecognizeSketch.TIPS : proj ? this.TIPS_PROJECT : kind === 'plan' ? this.TIPS_PLAN : this.TIPS;
        const host = document.getElementById('rec_body');
        if (!host) return;
        const box = document.createElement('div');
        box.className = 'rec-progress';
        box.id = 'rec_progress';
        box.classList.add('rec-ai');
        box.innerHTML = `
          <div class="rec-ai-head"><span class="rec-ai-orb" aria-hidden="true"></span>
            <span class="rec-ai-title">ИИ разбирает документ</span>
            <span class="rec-ai-live">в работе</span></div>
          <div class="rec-pbar"><div class="rec-pfill" id="rec_pfill"></div></div>
          <div class="rec-prow">
            <div class="rec-pstages">
              ${this.STAGES.map((s, i) =>
                `<div class="rec-pstage" id="rec_st${i}"><span class="dot"></span><span>${s}</span></div>`
              ).join('')}
            </div>
            <div class="rec-pside" id="rec_pside"></div>
          </div>
          <div class="rec-elapsed" id="rec_elapsed">0 с</div>`;
        
        
        
        const sheets = host.querySelector('.rec-imgs, .rec-prev-row');
        if (sheets && sheets.style.display !== 'none' && sheets.parentNode) {
            const wrap = document.createElement('div');
            wrap.className = 'rec-work';
            wrap.id = 'rec_work';
            sheets.parentNode.insertBefore(wrap, sheets);
            wrap.appendChild(sheets);
            wrap.appendChild(box);
            this._workSheets = sheets;
        } else {
            host.appendChild(box);
        }
        
        
        
        try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}

        this._t0 = Date.now();
        this._tipAt = 0;
        this._timer = setInterval(() => this.tickProgress(), 1000);
        this.tickProgress();

        this.progressTo(0);
    },

     
 
 
 
 
 
 
 
 
 
    TIPS: [
        () => 'Разбираю почерк — это самая долгая часть',
        function () {
            const n = (this._priceItems || []).length;
            return n ? `Сверяю с прайсом: ${n.toLocaleString('ru-RU')} позиций` : 'Сверяю с каталогом';
        },
        () => 'Ищу артикулы в прайсе — руками это самое долгое',
        function () {
            return this._sheetsDone
                ? `Прочитано листов: ${this._sheetsDone} из ${this._sheetsTotal}`
                : 'Читаю таблицу: наименования, количество, размеры';
        },
        () => 'Различаю ВР и НР, диаметр и резьбу — их легко перепутать',
        function () {
            const n = this._itemsSoFar || 0;
            return n ? `Уже разобрано позиций: ${n}` : 'Определяю систему: полипропилен, пресс или аксиал';
        },
        
        
        
        
        () => 'Сравниваю проходы и резьбы с каталогом',
        () => 'Пересчитываю метры в бухты, штанги и упаковки',
        () => 'Подбираю замены там, где они выгоднее',
        () => 'Свожу одинаковые артикулы в одну строку',
        () => 'Проверяю, где цена разошлась с документом',
        () => 'Раскладываю позиции по разделам сметы',
        () => 'Проставляю цены из свежего прайса',
    ],

    
    TIPS_PLAN: [
        () => 'Читаю план: стены, помещения, подписи площадей',
        function () {
            return this._sheetsDone
                ? `Прочитано листов: ${this._sheetsDone} из ${this._sheetsTotal}`
                : 'Ищу экспликацию помещений — таблица точнее подписей на чертеже';
        },
        () => 'Считаю окна в наружных стенах — под них встанут приборы',
        function () {
            const n = this._itemsSoFar || 0;
            return n ? `Уже прочитано помещений: ${n}` : 'Определяю, сколько стен помещения выходят на улицу';
        },
        () => 'Различаю террасы и крыльца — их греть не надо',
        () => 'Смотрю подпись высоты потолка и номер этажа',
        () => 'Собираю помещения для расчёта по комнатам',
    ],

     
    isCalm(r) {
        const m = r && r._m;
        if (!m || r._sel || this.isProblem(r)) return false;
        if (m.analog || m.needsApproval || r._priceWarn || r._sectionSure === false || r._sysMiss) return false;
        return !!(r._locked || m.byArticle || (m.score || 0) >= 0.9);
    },

     
    calmRuns() {
        const out = new Map();
        if (this._rows.length <= 10) return out;
        let i = 0;
        while (i < this._rows.length) {
            if (!this.isCalm(this._rows[i])) { i++; continue; }
            let j = i;
            while (j + 1 < this._rows.length && this.isCalm(this._rows[j + 1])) j++;
            if (j - i + 1 >= 4) {
                const run = { start: i, end: j, len: j - i + 1 };
                for (let k = i; k <= j; k++) out.set(k, run);
            }
            i = j + 1;
        }
        return out;
    },

    toggleRun(start) {
        this._openRuns[start] = !this._openRuns[start];
        this.renderReview();
    },

     
    numberingGapless() {
        const nums = (this._rows || []).map(r => /^\d+$/.test(String(r.docNo || '')) ? +r.docNo : null);
        if (nums.length < 3 || nums.some(n => n === null)) return false;
        const sorted = nums.slice().sort((a, b) => a - b);
        return sorted.every((n, i) => n === sorted[0] + i);
    },

     
    apiNote() {
        const log = this._apiLog || [];
        if (!log.length) return '';
        const fails = log.filter(x => !x.ok).length;
        const models = new Set(log.map(x => x.model));
        const ms = log.reduce((a, x) => a + x.ms, 0);
        if (!fails && models.size < 2) return '';
        return ` <span class="rec-art">· ответ ИИ ${this.fmtElapsed(ms / 1000)}${fails ? `, отказов сервиса ${fails}` : ''}${models.size > 1 ? ', часть на запасной модели' : ''}</span>`;
    },

     
    fmtElapsed(sec) {
        sec = Math.max(0, Math.round(sec));
        return sec < 60 ? `${sec} с` : `${Math.round(sec / 60)} мин`;
    },

     
    ROWS_PER_PAGE: 25,

     
    _openRuns: {},

    tickProgress() {
        const el = document.getElementById('rec_elapsed');
        if (!el) return;
        const sec = Math.round((Date.now() - this._t0) / 1000);

        
        
        const tips = this._tips || this.TIPS;
        const idx = Math.floor(sec / 5) % tips.length;
        if (idx !== this._tipAt || !el.dataset.ready) {
            this._tipAt = idx;
            el.dataset.ready = '1';
            let tip;
            try { tip = tips[idx].call(this); } catch (e) { tip = ''; }
            const done = this._itemsSoFar || 0;
            
            
            let saved = done ? Math.round(done * 40 / 60) : 0;
            
            
            
            
            let estimate = false;
            if (!done) {
                const pages = this._imgs ? this._imgs.length : (this._img ? 1 : 0);
                if (pages) { saved = Math.round(pages * this.ROWS_PER_PAGE * 40 / 60); estimate = true; }
            }
            
            
            
            
            
            
            if (this._savePlan && document.getElementById('rec_save_line')) {
                const t = el.querySelector('.rec-tip');
                if (t) t.innerHTML = tip;
                this.tickSaving();
                return;
            }
            let plan = null;
            if (this._project && typeof RecognizeProject !== 'undefined') {
                try { plan = RecognizeProject.savingPlan(this._project, null, 0); } catch (e) { plan = null; }
            }
            this._savePlan = plan;
            this._saveAt = -1;
            const proj = plan && plan.total >= 5;
            el.innerHTML = `<span class="rec-tip">${tip}</span>` +
                `<span class="rec-tip-sec">${this.fmtElapsed(sec)}</span>` +
                (!proj && saved >= 2 ? `<span class="rec-tip-save">вручную было бы ~${this.handTime(saved)}${estimate ? ' (ориентир по листу)' : ''}</span>` : '');
            
            
            const side = document.getElementById('rec_pside');
            if (proj && side) {
                side.innerHTML = `<span class="rec-save-proj"><span class="rec-save-total">≈${RecognizeProject.roughTime(plan.total)} <small>работы руками</small></span>
                         <span class="rec-save-line" id="rec_save_line"></span></span>`;
            }
        } else {
            const s = el.querySelector('.rec-tip-sec');
            if (s) s.textContent = this.fmtElapsed(sec);
        }
        this.tickSaving();
    },

     
 
 
 
 
    tickSaving() {
        const plan = this._savePlan;
        const box = document.getElementById('rec_save_line');
        if (!plan || !box) return;
        const lines = plan.lines.concat([plan.totalLine]);
        const i = Math.floor((Date.now() - this._t0) / 3000) % lines.length;
        if (i === this._saveAt) return;
        this._saveAt = i;
        const last = i === lines.length - 1;
        const next = document.createElement('span');
        next.className = 'rec-save-line' + (last ? ' is-total' : '');
        next.id = 'rec_save_line';
        next.innerHTML = lines[i];
        box.replaceWith(next);
    },

    progressTo(n) {
        
        if (!Array.isArray(this.STAGES)) return;
        this.STAGES.forEach((_, i) => {
            const el = document.getElementById('rec_st' + i);
            if (!el) return;
            el.classList.toggle('done', i < n);
            el.classList.toggle('now', i === n);
        });
        const fill = document.getElementById('rec_pfill');
        if (fill) fill.style.width = Math.round((n / this.STAGES.length) * 100) + '%';
    },

    progressStop() {
        
        if (this._t0) this._elapsed = Date.now() - this._t0;
        if (this._timer) { clearInterval(this._timer); this._timer = null; }
        const box = document.getElementById('rec_progress');
        if (box) box.remove();
        
        const wrap = document.getElementById('rec_work');
        if (wrap) {
            if (this._workSheets && wrap.parentNode) wrap.parentNode.insertBefore(this._workSheets, wrap);
            wrap.remove();
        }
        this._workSheets = null;
        
        this.refreshQuotaBadge();
    },

    
    
    

     
    userKey() {
        
        
        
        
        const row = (typeof app.accessUserRow === 'function') ? app.accessUserRow() : (app._currentUserRow || {});
        return (row.email || row.username || '').trim() || 'admin';
    },

     
 
 
 
 
 
 
 
 
 
     
    PROJECT_MIN_CALLS: 6,

    async checkQuota() {
        if (typeof app.hasAdminAccess === 'function' && app.hasAdminAccess()) return null;
        return this.fetchQuota();
    },

     
    async fetchQuota() {
        try {
            const url = 'https://proxy.heatcalc.ru/recognize_archive.php?quota=1&user=' +
                encodeURIComponent(this.userKey());
            
            
            let headers = {};
            try {
                if (typeof app.recognitionAuthHeaders === 'function') headers = (await app.recognitionAuthHeaders()) || {};
            } catch (e) { headers = {}; }
            const r = await fetch(url, { headers });
            const data = await r.json();
            return data && data.ok ? data : null;
        } catch (e) {
            console.warn('Лимит распознаваний не проверен:', e.message);
            return null;
        }
    },

     
    async showQuota() {
        const el = document.getElementById('rec_quota');
        if (!el) return;
        const q = await this.checkQuota();
        
        this._quota = q; this._quotaAt = Date.now(); this._quotaCalls = this._apiCalls || 0;
        this.renderQuotaBadge();
        if (!q) return;   
        if (!q.personal && q.tariff === 'admin') {
            el.textContent = `Запросов к распознаванию в этом месяце: ${q.used} (администратор — без ограничений)`;
            return;
        }
        const tariff = q.personal ? '' : (q.tariff === 'pro' ? ' (тариф «Профи»)' : q.tariff === 'base' ? ' (тариф «Базовый»)' : '');
        el.textContent = `Запросов к распознаванию в этом месяце: ${q.used} из ${q.limit}${tariff}, осталось ${q.left}`;
        if (q.left <= 3) el.style.color = q.left === 0 ? '#EF4444' : '#F59E0B';
        if (q.left <= 0) this.setBlock(this.nextMonthStart(), 'month');
    },

    
    
    
    
    
    
    
    
    
    
    
    
    

    BLOCK_KEY: 'rec_block_until',

    blockInfo() {
        try {
            const b = JSON.parse(localStorage.getItem(this.BLOCK_KEY) || 'null');
            if (b && b.until > Date.now()) return b;
        } catch (e) {   }
        return null;
    },

    setBlock(until, why) {
        const cur = this.blockInfo();
        if (cur && cur.until >= until) return;   
        try { localStorage.setItem(this.BLOCK_KEY, JSON.stringify({ until, why })); } catch (e) { }
        this.tickBlock();
    },

     
    nextGoogleReset() {
        const now = new Date();
        const p = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Los_Angeles', hourCycle: 'h23',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
        }).formatToParts(now);
        const g = t => +(p.find(x => x.type === t) || { value: 0 }).value;
        const passed = g('hour') * 3600 + g('minute') * 60 + g('second');
        return now.getTime() + (86400 - passed) * 1000 + 60000;   
    },

     
    nextMonthStart() {
        const msk = new Date(Date.now() + 3 * 3600000);
        return Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth() + 1, 1) - 3 * 3600000;
    },

     
    fmtLeft(ms) {
        const s = Math.max(0, Math.ceil(ms / 1000));
        const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600),
            m = Math.floor(s % 3600 / 60), sec = s % 60;
        if (d) return `${d} дн ${h} ч`;
        if (h) return `${h} ч ${String(m).padStart(2, '0')} мин`;
        return m ? `${m} мин ${String(sec).padStart(2, '0')} с` : `${sec} с`;
    },

    blockText(b) {
        if (!b) return '';
        const why = {
            day: 'Распознавание на сегодня исчерпано',
            hour: 'Слишком много запросов к распознаванию за час',
            month: 'Лимит запросов к распознаванию на этот месяц исчерпан',
        }[b.why] || 'Распознавание временно недоступно';
        const at = new Date(b.until);
        const when = at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) +
            (at.toDateString() === new Date().toDateString() ? ''
                : ', ' + at.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }));
        return `${why}. Снова будет доступно через ${this.fmtLeft(b.until - Date.now())} — в ${when}.` +
            (b.why === 'month' ? ' Если нужно раньше — напишите администратору.' : '');
    },

     
    tickBlock() {
        clearTimeout(this._blockTimer);
        this.renderQuotaBadge();
        const el = document.getElementById('rec_block');
        if (!el) {
            
            if (this.blockInfo()) this._blockTimer = setTimeout(() => this.tickBlock(), 1000);
            return;
        }
        const b = this.blockInfo();
        const go = document.getElementById('rec_go');
        if (!b) {
            if (el.style.display !== 'none') {
                el.style.display = 'none';
                try { localStorage.removeItem(this.BLOCK_KEY); } catch (e) { }
                if (go && !this._busy) go.disabled = false;
            }
            return;
        }
        el.style.display = '';
        el.textContent = '⏳ ' + this.blockText(b);
        if (go) go.disabled = true;
        this._blockTimer = setTimeout(() => this.tickBlock(), 1000);
    },

    
    
    
    
    
    
    
    
    

    async refreshQuotaBadge(force) {
        if (!document.getElementById('rec_quota_badge')) return;
        const calls = this._apiCalls || 0;
        const stale = !this._quotaAt || this._quotaCalls !== calls || Date.now() - this._quotaAt > 10 * 60000;
        if (force || stale) {
            this._quotaCalls = calls;
            this._quotaAt = Date.now();
            
            
            this._quota = await this.fetchQuota();
            const q = this._quota;
            const admin = typeof app.hasAdminAccess === 'function' && app.hasAdminAccess();
            if (!admin && q && q.left <= 0 && (q.personal || q.tariff !== 'admin')) this.setBlock(this.nextMonthStart(), 'month');
        }
        this.renderQuotaBadge();
    },

    renderQuotaBadge() {
        const el = document.getElementById('rec_quota_badge');
        if (!el) return;
        const q = this._quota, b = this.blockInfo();
        const reset = new Date(this.nextMonthStart());
        
        
        const resetStr = reset.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }) +
            ', 00:00 МСК — через ' + this.fmtLeft(reset.getTime() - Date.now());
        const perSheet = 'Один лист — один запрос; комплект листов проекта — от шести.';
        
        
        
        const gReset = new Date(this.nextGoogleReset());
        const gWhen = gReset.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' }) +
            ' МСК — через ' + this.fmtLeft(gReset.getTime() - Date.now());
        
        
        const d = q && q.daily && typeof q.daily.total === 'number' ? q.daily : null;
        const admin = typeof app.hasAdminAccess === 'function' && app.hasAdminAccess();
        
        
        const seeSite = admin || !!(q && q.tariff === 'admin' && !q.personal);
        const dayLine = (d && seeSite ? `Сегодня на всём сайте: ${d.total} запросов. ` : '') +
            'Суточный лимит распознавания общий на всех пользователей, обновится через ' + this.fmtLeft(gReset.getTime() - Date.now()) + '.';
        
        
        const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const lvl = f => f >= .9 ? 'bad' : f >= .7 ? 'warn' : 'ok';
        const head = (t, r) => `<div class="rq-h"><span>${e(t)}</span><b>${e(r)}</b></div>`;
        const bar = (label, val, max, right, c) => `<div class="rq-row"><div class="rq-rl"><span>${e(label)}</span><span>${e(right)}</span></div>` +
            `<div class="rq-bar"><i class="${c || lvl(max ? val / max : 0)}" style="width:${Math.round(Math.min(1, Math.max(0, max ? val / max : 0)) * 100)}%"></i></div></div>`;
        const kv = (k, v) => `<div class="rq-kv"><span>${e(k)}</span><b>${e(v)}</b></div>`;
        const cap = t => `<div class="rq-cap">${e(t)}</div>`;
        const sep = '<div class="rq-sep"></div>';
        let pop = '';
        let text, cls = 'ok', tip;
        if (b) {
            text = '⏳ ' + this.fmtLeft(b.until - Date.now());
            cls = 'bad';
            tip = this.blockText(b);
            pop = head('Распознавание приостановлено', '⏳ ' + this.fmtLeft(b.until - Date.now())) + cap(tip);
        } else if (admin) {
            
            
            
            const top = d ? Math.max(0, ...Object.values(d.models || {}).map(Number)) : 0;
            const pct = Math.min(100, Math.round(top / 20 * 100));
            const left = this.fmtLeft(gReset.getTime() - Date.now());
            text = d ? `🔍 ${pct}%` : '🔍 —';
            cls = top >= 20 ? 'bad' : top >= 15 ? 'warn' : 'ok';
            tip = (d ? `Использовано сегодня: ${pct}%. Запросов на всём сайте: ${d.total}.` : 'Данные о запросах пока не получены. Обновится при следующей проверке.') +
                `
Счётчик обновится через ${left}.`;
            pop = head('Использовано сегодня', d ? pct + '%' : '—');
            if (d) pop += bar('Запросов на сайте: ' + d.total, top, 20, '', lvl(top / 20));
            else pop += cap('Данные о запросах пока не получены. Обновится при следующей проверке.');
            pop += kv('Обновится через', left);
            if (q && q.used != null) pop += sep + kv('В этом месяце вами', String(q.used));
        } else if (!q) {
            
            text = '🔍 ∞';
            tip = 'Месячный лимит распознаваний не ограничен.' +
                (this._apiCalls ? `\nЗа этот разбор: ${this._apiCalls}.` : '') +
                `\nСчётчик месяца обнуляется ${resetStr}.\n${dayLine}\n${perSheet}`;
            pop = head('Распознавания', '∞') + cap('Месячный лимит не ограничен.') + sep +
                (this._apiCalls ? kv('За этот разбор', String(this._apiCalls)) : '') +
                kv('Месяц обнулится', resetStr) + cap(dayLine) + cap(perSheet);
        } else if (!q.personal && q.tariff === 'admin') {
            text = `🔍 ${q.used} · ∞`;
            tip = `Запросов в этом месяце: ${q.used}. Администратор — без месячного ограничения.\nСчётчик обнуляется ${resetStr}.\n${dayLine}\n${perSheet}`;
            pop = head('Запросов в этом месяце', String(q.used)) + cap('Администратор — без месячного ограничения.') + sep +
                kv('Месяц обнулится', resetStr) + cap(dayLine) + cap(perSheet);
        } else {
            text = `🔍 ${q.left} из ${q.limit}`;
            cls = q.left <= 0 ? 'bad' : q.left <= 3 ? 'warn' : 'ok';
            const tariff = q.personal ? 'личный лимит' : q.tariff === 'pro' ? 'тариф «Профи»'
                : q.tariff === 'base' ? 'тариф «Базовый»' : 'тариф';
            tip = `Распознаваний осталось: ${q.left} из ${q.limit} (${tariff}), потрачено ${q.used}.` +
                `\nЛимит обнуляется ${resetStr}.\n${dayLine}\n${perSheet}` +
                (q.tariff === 'base' && !q.personal ? '\nБольше — на тарифе «Профи» или по запросу администратору.'
                    : '\nНужно больше — напишите администратору.');
            const lim = Number(q.limit) || 0, usedN = Number(q.used) || 0;
            pop = head(`Распознавания · ${tariff}`, `осталось ${q.left}`) +
                bar('Потрачено за месяц', usedN, lim, `${usedN} из ${lim}`, lvl(lim ? usedN / lim : 1)) +
                kv('Лимит обнулится', resetStr) + sep + cap(dayLine) + cap(perSheet) +
                cap(q.tariff === 'base' && !q.personal ? 'Больше — на тарифе «Профи» или по запросу администратору.'
                    : 'Нужно больше — напишите администратору.');
        }
        
        
        el.innerHTML = `<span class="rq-label">${e(text)}</span><div class="rq-pop" role="tooltip">${pop}</div>`;
        el.className = 'rec-quota ' + cls + (el.classList.contains('open') ? ' open' : '');
        el.setAttribute('data-tip', tip);
    },

    async run() {
        
        
        const hasImgs = this._img || (this._imgs && this._imgs.length);
        if ((!hasImgs && !this._text) || this._busy) return;

        
        
        
        if (!this._project && !this._text && this.canPlanWindow() && await this.looksLikePlan()) {
            this.toPlanWindow();
            return;
        }

        if (this.blockInfo()) { this.tickBlock(); return; }

        const quota = await this.checkQuota();
        
        
        
        
        const need = this._project ? this.PROJECT_MIN_CALLS : 1;
        if (quota && quota.left <= 0) {
            this.setStatus('');
            this.setBlock(this.nextMonthStart(), 'month');
            return;
        }
        if (quota && quota.left < need) {
            this.setStatus('');
            const body = document.getElementById('rec_body');
            if (body) {
                const err = document.createElement('div');
                err.className = 'rec-err';
                err.textContent = (quota.left <= 0
                    ? `Лимит запросов к распознаванию на этот месяц исчерпан: ${quota.used} из ${quota.limit}. `
                    : `Для комплекта листов проекта нужно не меньше ${need} запросов к распознаванию, а осталось ${quota.left} из ${quota.limit}. ` +
                      'Можно распознать один план этажа — загрузите его отдельным файлом. ') +
                    'Лимит обновится первого числа. Если нужно больше — напишите администратору' +
                    (quota.tariff === 'base' ? ' или перейдите на тариф «Профи»' : '') + '.';
                body.appendChild(err);
            }
            return;
        }

        this._busy = true;
        const go = document.getElementById('rec_go');
        if (go) go.disabled = true;
        this.setStatus('');
        
        
        this._sysFromModel = null;
        this._mergeInfo = '';
        this._apiCalls = 0;
        this._apiLog = [];
        this._fromCache = 0;
        
        
        
        const guess = !this._project && await this.looksLikePlan();
        const asPlan = !!this._project || guess;
        
        
        if (asPlan && this.trialMode()) {
            this._busy = false;
            if (go) go.disabled = false;
            this.setStatus('');
            app.logPaywall('seen', 'Распознавание: планы этажей');
            app.showModal('pro', { why: 'Разбор планов этажей и комплектов проекта — в тарифе Профи' });
            return;
        }
        this.progressStart(asPlan ? 'plan' : !!this._text);

        try {
            this.progressTo(1);

            
            
            if (asPlan) {
                let missed = false;
                try {
                    await this.runPlan();
                    app.setViewMode('equipment');
                } catch (e) {
                    
                    
                    if (!guess || !e.notPlan) throw e;
                    missed = true;
                    this.setStatus('На листе не план этажа — читаю его как смету');
                    this.progressStop();
                    this.progressStart(!!this._text);
                    this.progressTo(1);
                }
                if (!missed) {
                    this._busy = false;
                    if (go) go.disabled = false;
                    return;
                }
            }

             
 
 
 
 
 
 
 
 
 
 
 
 
            if (!this._text && this._imgs && this._imgs.length > 1) {
                const res = await this.runBySheets();
                
                
                if (res.floorPlan) {
                    if (this.canPlanWindow()) { this.progressStop(); this.toPlanWindow(); }
                    else { await this.runPlan(true); app.setViewMode('equipment'); }
                    this._busy = false;
                    if (go) go.disabled = false;
                    return;
                }
                this.progressTo(2);
                this.startReview(res);
                this._busy = false;
                if (go) go.disabled = false;
                return;
            }

            
            
            
            if (this._text && this._text.length > this.TEXT_ONE_SHOT) {
                const chunks = this.splitText(this._text);
                if (chunks.length > 1) {
                    const res = await this.runByChunks(chunks);
                    this.progressTo(2);
                    this.startReview(res);
                    this._busy = false;
                    if (go) go.disabled = false;
                    return;
                }
            }

            
            
            let parts;
            if (this._text) {
                parts = [{ text: 'Разбери эту смету по правилам. Верни только JSON, без пояснений до и после него. Это текст, извлечённый из файла:\n\n' + this._text }];
            } else {
                parts = [
                    { text: 'Разбери эту смету по правилам. Верни только JSON.' },
                    { inline_data: { mime_type: 'image/jpeg', data: this._img || this._imgs[0] } },
                ];
            }

             
 
 
 
 
 
 
 
 
 
 
 
            const cacheSrc = this._text || this._img || (this._imgs && this._imgs[0]) || '';
            let parsed = this.cachedSheet(cacheSrc);

            if (parsed) {
                this._fromCache = 1;
            } else {
                
                
                
                const data = await this.askModel(parts);

                const cand = data?.candidates?.[0];
                const text = cand?.content?.parts?.[0]?.text;
                if (!text) throw new Error('Разбор вернулся пустым — в документе не нашлось строк сметы.');

                parsed = this.parseModelJson(text, cand.finishReason);

                
                
                if (!this._text && typeof RecognizePlan !== 'undefined' && RecognizePlan.isPlanResult(parsed)) {
                    if (this.canPlanWindow()) { this.progressStop(); this.toPlanWindow(); }
                    else { await this.runPlan(true); app.setViewMode('equipment'); }
                    this._busy = false;
                    if (go) go.disabled = false;
                    return;
                }
                if (!this._text && typeof RecognizeSketch !== 'undefined' && RecognizeSketch.isSketchResult(parsed)) {
                    await this.runSketch();
                    this._busy = false;
                    if (go) go.disabled = false;
                    return;
                }

                
                
                
                if (!this._parseWarning) this.rememberSheet(cacheSrc, parsed);
            }

            this.progressTo(2);
            this.startReview(parsed);
        } catch (e) {
            this.progressStop();
            this.setStatus('');
            const body = document.getElementById('rec_body');
            if (body) {
                const err = document.createElement('div');
                err.className = 'rec-err';
                err.textContent = e.message;
                body.appendChild(err);
            }
        }
        this._busy = false;
        if (go) go.disabled = false;
    },

     
 
 
 
 
    canPlanWindow() {
        if (this._project || typeof app === 'undefined' || !app.canUseUfhPlan || !app.canUseUfhPlan()) return false;
        return !!((this._files && this._files.length) || this._file);
    },

     
 
 
 
    toPlanWindow() {
        const files = (this._files && this._files.length) ? this._files : [this._file];
        
        
        app.setViewMode('equipment');
        app.openUfhPlan(files);
    },

     
 
 
 
 
 
 
 
    async runPlan(auto) {
        if (typeof RecognizePlan === 'undefined') {
            throw new Error('Разбор планов этажей не загрузился. Обновите страницу.');
        }
        if (this._text || (this._docs && this._docs.length)) {
            throw new Error('План этажа читается с фото, скана или PDF-чертежа, а из этого файла ' +
                'взят текст, а не изображение. Excel, Word и HTML для плана не подходят; ' +
                'если это PDF — уберите файл крестиком и загрузите чертёж картинкой или отдельным файлом.');
        }
        const imgs = (this._imgs && this._imgs.length) ? this._imgs : (this._img ? [this._img] : []);
        if (!imgs.length) throw new Error('Нет снимка для распознавания.');

        if (auto) {
            this.progressStop();
            this.progressStart('plan');
            this.setStatus('Похоже, это план этажа — читаю его как план');
        }
        this.progressTo(1);
        RecognizePlan.reset();
        
        
        
        let preParsed = null;
        if (this._project && typeof RecognizeProject !== 'undefined') {
            try { preParsed = RecognizeProject.plansFromPdf(this._project); } catch (e) { console.warn('Помещения из PDF:', e); preParsed = null; }
        }
        let res;
        try {
            res = await RecognizePlan.run(imgs, imgs.map(b => this.imgNameOf(b)), preParsed ? { preParsed } : undefined);
        } catch (e) {
            
            
            if (e.sketch && !this._project) { await this.runSketch(); return; }
            throw e;
        }

        
        
        const eng = this._project && this._project.eng;
        if (this._project && typeof RecognizeProject !== 'undefined' && res.rows.length) {
            this.progressTo(2);
            RecognizeProject.reset();
            
            res.warnings = (res.warnings || []).concat(RecognizeProject.fitExplication(res, this._project));
            
            RecognizeProject.readCity(this._project);
            
            
            const w = await RecognizeProject.readWindows(res.rows, this._project, (t) => this.setStatus(t));
            res.engSummary = w.summary.slice();
            res.warnings = (res.warnings || []).concat(w.warnings);
            if (eng && eng.length) {
                const e = await RecognizeProject.read(res.rows, this._project, (t) => this.setStatus(t));
                res.engSummary = res.engSummary.concat(e.summary);
                res.warnings = (res.warnings || []).concat(e.warnings);
            }
            
            this.progressTo(3);
            const n = await RecognizeProject.readNotes(this._project, (t) => this.setStatus(t));
            res.warnings = (res.warnings || []).concat(n.warnings);
        }
        this.progressTo(2);
        RecognizePlan.startReview(res);
    },

     
 
 
 
 
    async runSketch() {
        if (this.trialMode()) { this.progressStop(); this.trialOffer(); return; }
        if (typeof RecognizeSketch === 'undefined') {
            throw new Error('Разбор эскизов котельной не загрузился. Обновите страницу.');
        }
        const img = this._img || (this._imgs && this._imgs[0]);
        if (!img) throw new Error('Нет снимка для распознавания.');
        this.progressStop();
        this.progressStart('sketch');
        this.setStatus('Похоже, это эскиз котельной — читаю котлы, бойлеры и насосы');
        this.progressTo(1);
        await RecognizeSketch.run(img);
        this.progressTo(3);
        await RecognizeSketch.startReview();
    },

     
 
 
 
 
 
 
     
    wait(ms) {
        return new Promise((r) => setTimeout(r, ms));
    },

     
 
 
 
 
 
 
 
 
 
    RETRY_WAITS: [4000, 12000, 25000],

     
 
 
 
 
 
 
 
 
 
 
 
    ERR_CLEAN: [
        [/Запрос к \S+ не прошёл:\s*TimeoutError:\s*Signal timed out\.?/gi,
            'Сервис распознавания не ответил вовремя.'],
        [/Запрос к \S+ не прошёл:?\s*/gi, 'Сервис распознавания недоступен. '],
        [/Не удалось связаться с ретранслятором:.*/gi, 'Сервис распознавания недоступен.'],
        [/TimeoutError:\s*Signal timed out\.?/gi, 'превышено время ожидания'],
        [/Модель "[^"]*" не в белом списке[^.]*\.?/gi, 'Сервис распознавания настроен неверно.'],
    ],

     
 
 
 
 
 
 
 
 
 
    ERR_VENDOR_RE: /модел[ьия](?![а-яё])|gemini|google/i,

     
    ERR_GENERIC: 'Сервис распознавания не смог обработать лист. Попробуйте ещё раз.',

    cleanError(msg) {
        let s = String(msg == null ? '' : msg);
        for (const [re, to] of this.ERR_CLEAN) s = s.replace(re, to);
        
        s = s.replace(/(сервис распознавания)(\s+\1)+/gi, '$1')
            .replace(/[ \t]{2,}/g, ' ').trim();
        
        
        
        
        if (/[A-Za-z]{3,}/.test(s) || this.ERR_VENDOR_RE.test(s)) return this.ERR_GENERIC;
        return s || this.ERR_GENERIC;
    },

    async askModel(parts, promptId) {
        const MODELS = ['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3-flash-preview'];

        for (let mi = 0; mi < MODELS.length; mi++) {
            for (let attempt = 0; ; attempt++) {
                
                
                
                
                
                const t0 = Date.now();
                const resp = await this.fetchRetry({
                    mode: 'recognize',
                    model: MODELS[mi],
                    prompt: promptId || 'recognize',
                    messages: [{ role: 'user', parts }],
                });
                const parsed = JSON.parse(resp);
                
                
                (this._apiLog = this._apiLog || []).push({
                    model: MODELS[mi], ms: Date.now() - t0, ok: !parsed.error, attempt,
                    out: typeof resp === 'string' ? resp.length : 0,
                });
                if (!parsed.error) {
                    this._apiCalls = (this._apiCalls || 0) + 1;
                    return parsed;
                }

                const msg = typeof parsed.error === 'string'
                    ? parsed.error : parsed.error.message || '';

                 
 
 
 
 
 
 
 
 
                if (/plan and billing|exceeded your current quota/i.test(msg)) {
                    if (mi < MODELS.length - 1) break;   
                    this.setBlock(this.nextGoogleReset(), 'day');
                    const err = new Error(this.blockText(this.blockInfo()) +
                        ' Уже прочитанные листы сохранены — их не придётся читать заново.');
                    err.quota = true;
                    throw err;
                }

                
                
                const hourly = msg.match(/в час\.[^0-9]*через\s*(\d+)\s*мин/i);
                if (hourly) {
                    this.setBlock(Date.now() + (+hourly[1]) * 60000, 'hour');
                    const err = new Error(this.blockText(this.blockInfo()) +
                        ' Уже прочитанные листы сохранены — их не придётся читать заново.');
                    err.quota = true;
                    throw err;
                }

                 
 
 
 
 
 
 
 
 
                
                
                
                
                if (parsed.code === 'timeout' ||
                    /timed out|timeouterror|timeout|не ответил вовремя/i.test(msg)) {
                    if (mi < MODELS.length - 1) break;   
                    throw new Error(
                        'Лист не успел разобраться за отведённое время.\n' +
                        'Так бывает с очень плотными листами. Нажмите «Дочитать листы» ' +
                        'или переснимите этот лист двумя фотографиями — по половине на каждой.');
                }

                const busy = /high demand|overload|unavailable|503|429|too many requests|resource has been exhausted/i
                    .test(msg);
                if (!busy) {
                    
                    console.warn('Распознавание, ответ сервиса:', msg);
                    throw new Error(this.cleanError(msg));
                }

                if (attempt < this.RETRY_WAITS.length) {
                    
                    const hint = (msg.match(/retry\w*delay["'\s:]+(\d+)/i) || [])[1];
                    const ms = hint ? Math.min(+hint * 1000 + 1000, 40000)
                        : this.RETRY_WAITS[attempt];
                    await this.wait(ms);
                    continue;   
                }

                
                
                
                if (mi === MODELS.length - 1) {
                    throw new Error('Распознавание сейчас перегружено. ' +
                        'Подождите пару минут и попробуйте снова — ' +
                        'уже прочитанные листы сохранены.');
                }
                break;
            }
        }
        throw new Error('Сервис распознавания не ответил. Попробуйте ещё раз.');
    },

     
 
 
 
 
 
 
    
    
    
    
    
    
    
    
    
    
    
    
    
    
    

    TEXT_CHUNK: 7000,        
    TEXT_ONE_SHOT: 9000,     
    TEXT_MAX_CHUNKS: 12,     

     
 
 
 
 
 
 
 
    splitText(text) {
        const out = [];
        let cur = '';
        const flush = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
        const add = (piece, sep) => {
            if (cur && (cur.length + piece.length) > this.TEXT_CHUNK) flush();
            cur += (cur ? sep : '') + piece;
        };

        for (const page of String(text || '').split('\f')) {
            if (page.length <= this.TEXT_CHUNK) { add(page, '\n'); continue; }
            flush();
            for (const line of page.split('\n')) add(line, '\n');
        }
        flush();
        return out;
    },

     
 
 
 
    async runByChunks(chunks) {
        const items = [];
        const skipped = [];
        const warnings = [];
        const docTotals = [];
        let quotaHit = false;

        this._sheetsTotal = chunks.length;
        this._sheetsDone = 0;
        this._itemsSoFar = 0;
        this._fromCache = 0;

        for (let i = 0; i < chunks.length; i++) {
            try {
                let parsed = this.cachedSheet(chunks[i]);
                if (parsed) {
                    this._fromCache++;
                    this.setStatus(`Часть ${i + 1} из ${chunks.length} — из памяти`);
                } else {
                    this.setStatus(`Разбираю часть ${i + 1} из ${chunks.length}…`);
                    const data = await this.askModel([{
                        text: `Разбери эту смету по правилам. Это ЧАСТЬ ${i + 1} из ${chunks.length} ` +
                            'одного документа, текст извлечён из файла. Разбирай только те строки, ' +
                            'которые здесь есть: продолжение придёт отдельно, выдумывать его не надо.\n\n' +
                            chunks[i],
                    }]);
                    const cand = data?.candidates?.[0];
                    const text = cand?.content?.parts?.[0]?.text;
                    if (!text) throw new Error('пустой ответ');

                    parsed = this.parseModelJson(text, cand.finishReason);
                    if (this._parseWarning) warnings.push(`часть ${i + 1}: ${this._parseWarning}`);
                    if (!this._parseWarning) this.rememberSheet(chunks[i], parsed);
                }

                for (const it of (parsed.items || [])) items.push({ ...it, _sheet: i });
                for (const s of (parsed.skipped || [])) skipped.push(s);

                this.mergeDocTotals(docTotals, this.docTotalsOf(parsed));

                this._sheetsDone++;
                this._itemsSoFar = items.length;
            } catch (e) {
                if (e.quota) {
                    quotaHit = true;
                    warnings.push(e.message);
                    break;
                }
                warnings.push(`часть ${i + 1} не разобрана: ${
                    this.cleanError(e.message).split('\n')[0]}`);
            }
        }

        if (!items.length) {
            throw new Error('Не удалось разобрать ни одну часть документа.\n' + warnings.join('\n'));
        }

        const done = this._sheetsDone === chunks.length;
        const merged = quotaHit ? { items } : await this.mergeSheets(items, chunks.length);
        if (merged.warning) warnings.push(merged.warning);

        this._parseWarning = warnings.join(' · ');
        this.setStatus('');
        return {
            items: merged.items, skipped,
            
            
            docTotals: done ? docTotals : [],
        };
    },

    async runBySheets() {
        const imgs = this._imgs;
        const items = [];
        const skipped = [];
        const failed = [];
        const warnings = [];

        this._sheetsTotal = imgs.length;
        this._sheetsDone = 0;
        this._itemsSoFar = 0;
        this._failedSheets = [];
        this._fromCache = 0;
        let quotaHit = false;
        const docTotals = [];

        for (let i = 0; i < imgs.length; i++) {
            try {
                
                let parsed = this.cachedSheet(imgs[i]);
                if (parsed) {
                    this._fromCache++;
                    this.setStatus(`Лист ${i + 1} из ${imgs.length} — из памяти`);
                } else {
                    this.setStatus(`Читаю лист ${i + 1} из ${imgs.length}…`);
                    const data = await this.askModel([
                        { text: `Разбери эту смету по правилам. Это лист ${i + 1} из ${imgs.length}. ` +
                                'Верни только JSON.' },
                        { inline_data: { mime_type: 'image/jpeg', data: imgs[i] } },
                    ]);
                    const cand = data?.candidates?.[0];
                    const text = cand?.content?.parts?.[0]?.text;
                    if (!text) throw new Error('пустой ответ');

                    parsed = this.parseModelJson(text, cand.finishReason);
                    if (this._parseWarning) warnings.push(`лист ${i + 1}: ${this._parseWarning}`);

                     
 
 
 
 
 
 
 
 
 
                    if (typeof RecognizePlan !== 'undefined' && RecognizePlan.isPlanResult(parsed)) {
                        if (!items.length) return { floorPlan: true };
                        failed.push(i + 1);
                        this._failedSheets.push(i);
                        this.markSheet(i, 'fail');
                        warnings.push(`лист ${i + 1} — план этажа, а не смета: пропущен, распознайте его отдельно`);
                        continue;
                    }
                    
                    
                    if (!this._parseWarning) this.rememberSheet(imgs[i], parsed);
                }

                
                for (const it of (parsed.items || [])) items.push({ ...it, _sheet: i });
                for (const s of (parsed.skipped || [])) skipped.push(s);

                
                
                
                this.mergeDocTotals(docTotals, this.docTotalsOf(parsed));

                
                
                this._sheetsDone++;
                this._itemsSoFar = items.length;
                this.markSheet(i, 'done');
            } catch (e) {
                failed.push(i + 1);
                this._failedSheets.push(i);
                this.markSheet(i, 'fail');

                
                
                
                if (e.quota) {
                    quotaHit = true;
                    for (let k = i + 1; k < imgs.length; k++) {
                        this._failedSheets.push(k);
                        this.markSheet(k, 'fail');
                    }
                    warnings.push(e.message);
                    break;
                }
                warnings.push(`лист ${i + 1} не прочитан: ${
                    this.cleanError(e.message).split('\n')[0]}`);
            }
        }

        if (!items.length && failed.length) {
            throw new Error('Не удалось прочитать ни один лист.\n' + warnings.join('\n'));
        }

        
        
        
        const merged = quotaHit ? { items } : await this.mergeSheets(items, imgs.length);
        if (merged.warning) warnings.push(merged.warning);

        this._parseWarning = warnings.join(' · ');
        this.setStatus('');
        
        
        this._sheetsDocTotals = docTotals;

        
        
        
        return {
            items: merged.items, skipped,
            docTotals: failed.length ? [] : docTotals,
        };
    },

     
 
 
 
 
 
 
 
    async retryFailedSheets() {
        const left = (this._failedSheets || []).slice();
        if (!left.length || this._busy) return;

        this._busy = true;
        const rows = this._rows.slice();
        const added = [];
        const stillFailed = [];
        let warning = '';
        const docTotals = (this._sheetsDocTotals || []).slice();

        this.setStatus('');
        this.progressStart(false);
        this.progressTo(1);

        for (const i of left) {
            this.setStatus(`Дочитываю лист ${i + 1}…`);
            try {
                const data = await this.askModel([
                    { text: `Разбери эту смету по правилам. Это лист ${i + 1} из ${
                        this._sheetsTotal}. Верни только JSON.` },
                    { inline_data: { mime_type: 'image/jpeg', data: this._imgs[i] } },
                ]);
                const cand = data?.candidates?.[0];
                const text = cand?.content?.parts?.[0]?.text;
                if (!text) throw new Error('пустой ответ');
                const parsed = this.parseModelJson(text, cand.finishReason);
                for (const it of (parsed.items || [])) added.push(it);
                this.mergeDocTotals(docTotals, this.docTotalsOf(parsed));
                this.markSheet(i, 'done');
            } catch (e) {
                stillFailed.push(i);
                this.markSheet(i, 'fail');
                if (e.quota) {
                    warning = e.message;
                    for (const k of left) if (k > i && !stillFailed.includes(k)) stillFailed.push(k);
                    break;
                }
                warning = `лист ${i + 1} не прочитан: ${
                    this.cleanError(e.message).split('\n')[0]}`;
            }
        }

        this._failedSheets = stillFailed;
        this._parseWarning = warning;
        this._sheetsDocTotals = docTotals;
        this.progressStop();
        this._busy = false;

        if (!added.length) { this.renderReview(); return; }
        
        this.startReview({
            items: rows.concat(added), skipped: this._skipped || [],
            
            docTotals: stillFailed.length ? [] : docTotals,
        });
    },

    
    
    
    
    
    
    
    
    
    
    
    

    SHEET_CACHE_KEY: 'rec_sheets_v1',
    SHEET_CACHE_MAX: 40,

     
 
 
 
 
 
 
    sheetKey(b64) {
        if (!b64) return '';
        return b64.length + ':' + b64.slice(0, 64) + b64.slice(-64);
    },

    readSheetCache() {
        try {
            const raw = localStorage.getItem(this.SHEET_CACHE_KEY);
            const data = raw ? JSON.parse(raw) : null;
            return (data && typeof data === 'object') ? data : {};
        } catch (e) { return {}; }
    },

     
    cachedSheet(b64) {
        const key = this.sheetKey(b64);
        if (!key) return null;
        const rec = this.readSheetCache()[key];
        if (!rec || rec.v !== this.promptVersion()) return null;
        return { items: rec.items || [], skipped: rec.skipped || [] };
    },

    rememberSheet(b64, parsed) {
        const key = this.sheetKey(b64);
        if (!key || !parsed || !Array.isArray(parsed.items)) return;
        try {
            const all = this.readSheetCache();
            all[key] = {
                v: this.promptVersion(),
                at: Date.now(),
                items: parsed.items,
                skipped: parsed.skipped || [],
            };
            
            const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
            for (const k of keys.slice(this.SHEET_CACHE_MAX)) delete all[k];
            localStorage.setItem(this.SHEET_CACHE_KEY, JSON.stringify(all));
        } catch (e) {
            
            try { localStorage.removeItem(this.SHEET_CACHE_KEY); } catch (e2) {   }
        }
    },

     
 
 
 
    promptVersion() {
        if (this._promptV) return this._promptV;
        
        this._promptV = String((window.RECOGNIZE_REV || {}).recognize || '0');
        return this._promptV;
    },

     
 
 
 
 
 
 
    markSheet(i, state) {
        const box = document.getElementById('rec_imgs');
        if (!box) return;
        const thumb = box.querySelectorAll('.rec-thumb')[i];
        if (thumb) thumb.classList.add(state === 'fail' ? 'sheet-fail' : 'sheet-done');
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
     
 
 
 
 
 
 
 
 
 
 
 
 
    HEADER_RE: /^(наименование|товар|№|n[оo]?\s*п\/п|итого|всего|продолжение|стр\.?\s*\d|лист\s*\d)/i,

    mergeLocal(items) {
        const plan = { merge: [], retype: [], drop: [] };
        let suspect = false;
        const norm = (s) => String(s || '').toLowerCase().replace(/[^а-яёa-z0-9]/g, '');
        const qtyOf = (r) => (Number(r.qty) || 0) + (Number(r.qtyExtra) || 0);

        
        
        let prev = null;

        for (let i = 0; i < items.length; i++) {
            const r = items[i];
            const raw = String(r.raw || '').trim();

            
            if (!qtyOf(r) && this.HEADER_RE.test(raw)) { plan.drop.push(i); continue; }

            if (prev && prev.row._sheet !== r._sheet) {
                
                if (norm(prev.row.raw) && norm(prev.row.raw) === norm(raw)) {
                    plan.drop.push(i);
                    continue;
                }
                
                
                
                if (!qtyOf(prev.row) && /^[а-яё]/.test(raw)) suspect = true;
            }
            prev = { row: r, i };
        }
        return { plan, suspect };
    },

    async mergeSheets(items, sheets) {
        if (items.length < 2) return { items };

        
        const local = this.mergeLocal(items);
        if (local.plan.drop.length) {
            const res = this.applyMergePlan(items, local.plan);
            items = res.items;
        }
        
        
        if (!local.suspect) return { items };

        this.setStatus('Свожу листы вместе…');

        const list = items.map((it, i) =>
            `${i}. ${String(it.raw || '').slice(0, 90)}` +
            (it.type && it.type !== 'прочее' ? ` [${it.type}]` : '')).join('\n');

        try {
            const data = await this.askModel(
                [{ text: `Листов: ${sheets}. Строки:\n${list}` }], 'merge');
            const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!text) return { items };

            const plan = this.parseModelJson(text, data.candidates[0].finishReason);
            return this.applyMergePlan(items, plan);
        } catch (e) {
            
            console.warn('Сведение листов не выполнено:', e.message);
            return { items, warning: 'листы не сведены — проверьте строки на стыках страниц' };
        }
    },

     
    applyMergePlan(items, plan) {
        if (!plan || typeof plan !== 'object') return { items };
        const out = items.map(r => ({ ...r }));
        const drop = new Set();
        let changed = 0;

        
        
        for (const pair of (plan.merge || [])) {
            const a = out[pair[0]], b = out[pair[1]];
            if (!a || !b || drop.has(pair[1])) continue;
            a.raw = `${a.raw || ''} ${b.raw || ''}`.replace(/\s+/g, ' ').trim();
            if (!a.qty && b.qty) a.qty = b.qty;
            
            
            if (!a.price && b.price) a.price = b.price;
            if (!a.sum && b.sum) a.sum = b.sum;
            if (!a.type || a.type === 'прочее') a.type = b.type;
            drop.add(pair[1]);
            changed++;
        }

        
        for (const t of (plan.retype || [])) {
            const r = out[t && t.i];
            if (!r || !t.type) continue;
            r.type = t.type;
            changed++;
        }

        
        for (const i of (plan.drop || [])) {
            if (out[i]) { drop.add(i); changed++; }
        }

        const kept = out.filter((_, i) => !drop.has(i));
        this._mergeInfo = changed
            ? `сведение листов: правок ${changed}` + (drop.size ? `, убрано строк ${drop.size}` : '')
            : '';
        
        if (plan.system && ['ppr', 'ss', 'mp', 'pex'].includes(plan.system)) {
            this._sysFromModel = plan.system;
        }
        return { items: kept };
    },

     
 
 
 
 
 
 
 
 
 
    parseModelJson(text, finishReason) {
        this._parseWarning = '';   

        
        let src = String(text || '').trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/```\s*$/, '');

         
 
 
 
 
 
 
 
 
        const first = src.indexOf('{');
        const last = src.lastIndexOf('}');
        if (first >= 0 && last > first) src = src.slice(first, last + 1);

        try {
            return JSON.parse(src);
        } catch (e) {   }

        const repaired = this.repairJson(src);
        try {
            const ok = JSON.parse(repaired);
            console.warn('Ответ модели починен перед разбором.');
            return ok;
        } catch (e) {   }

        const items = this.salvageItems(repaired);
        if (items.length) {
            
            
            console.warn('Разбор по позициям, сырой ответ модели:', text);
            this._parseWarning = finishReason === 'MAX_TOKENS'
                ? `Ответ обрезан по длине — разобрано ${items.length} позиций, конец сметы мог не попасть.`
                : `Ответ пришёл с ошибкой формата — разобрано ${items.length} позиций, часть строк могла потеряться.`;
            return { items, skipped: [] };
        }

        throw new Error(finishReason === 'MAX_TOKENS'
            ? 'Ответ обрезан по длине — попробуйте снять смету двумя фото по половине'
            : 'Ответ пришёл в неожиданном виде и восстановить его не удалось.');
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    repairJson(src) {
        let out = '', i = 0, inStr = false, esc = false;
        const n = src.length;

        
        
        const dropTrailingComma = () => {
            let j = out.length - 1;
            while (j >= 0 && /\s/.test(out[j])) j--;
            if (j >= 0 && out[j] === ',') out = out.slice(0, j) + out.slice(j + 1);
        };

        while (i < n) {
            const ch = src[i];

            if (inStr) {
                if (esc) { out += ch; esc = false; i++; continue; }
                if (ch === '\\') { out += ch; esc = true; i++; continue; }
                if (ch === '\n') { out += '\\n'; i++; continue; }
                if (ch === '\r') { i++; continue; }
                if (ch === '\t') { out += '\\t'; i++; continue; }
                if (ch === '"') {
                    
                    if (/^\s*([,:}\]]|$)/.test(src.slice(i + 1))) { inStr = false; out += ch; }
                    else out += '\\"';
                    i++; continue;
                }
                out += ch; i++; continue;
            }

            if (ch === '"') { inStr = true; out += ch; i++; continue; }
            if (ch === '}' || ch === ']') { dropTrailingComma(); out += ch; i++; continue; }
            if (ch !== ':') { out += ch; i++; continue; }

            
            
            out += ch; i++;
            while (i < n && /\s/.test(src[i])) { out += src[i]; i++; }
            const c = src[i];
            if (c === undefined || c === '"' || c === '{' || c === '[') continue;

            let j = i;
            while (j < n && !/[,}\]\n]/.test(src[j])) j++;
            const token = src.slice(i, j).trim();
            if (!token) continue;

            const isLiteral = /^(true|false|null)$/i.test(token);
            const isNumber = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(token);
            out += (isLiteral || isNumber) ? token : JSON.stringify(token);
            i = j;
        }
        return out;
    },

     
    salvageItems(src) {
        const items = [];
        const re = /\{[^{}]*\}/g;
        let m;
        while ((m = re.exec(src))) {
            try {
                const o = JSON.parse(m[0]);
                if (o && (o.raw || o.type)) items.push(o);
            } catch (e) {   }
        }
        return items;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
    async fetchRetry(payload, attempts = 3) {
        
        if (window.app && typeof app.featureOff === 'function' && app.featureOff('ai_recognize')) {
            throw new Error('Распознавание сейчас недоступно: сервер на обслуживании. Добавьте позиции в смету вручную.');
        }
        let last;
        for (let i = 1; i <= attempts; i++) {
            const ctrl = new AbortController();
            
            
            
            const timer = setTimeout(() => ctrl.abort(), 155000);
            try {
                
                let auth = null;
                try { auth = await app.recognitionAuthHeaders(); } catch (e) { auth = null; }
                const r = await fetch(this.PROXY, {
                    method: 'POST',
                    headers: Object.assign({ 'Content-Type': 'application/json', apikey: supabaseKey }, auth || {}),
                    body: JSON.stringify(payload),
                    signal: ctrl.signal,
                });
                clearTimeout(timer);
                return await r.text();
            } catch (e) {
                clearTimeout(timer);
                last = e;
                
                if (e.name === 'AbortError') {
                    throw new Error(
                        'Распознавание заняло слишком долго и было прервано.\n' +
                        'Скорее всего, в файле слишком много текста — попробуйте смету попроще ' +
                        'или снимите её фотографией.');
                }
                if (i < attempts) {
                     
 
 
 
 
 
 
 
 
 
                    console.warn(`Распознавание, повтор ${i} из ${attempts}:`, e.message);
                    await new Promise(r => setTimeout(r, 3000));
                }
            }
        }
        if (last) console.warn('Распознавание, сеть:', last.message);
        throw new Error('Сервер распознавания не отвечает. Попробуйте через минуту.');
    },

    
    
    

    
    
    
    
    
    
    
    
    
    
    
    
    
    

    DRAFT_KEY: 'rec_draft_v1',
    DRAFT_DAYS: 14,          
    DRAFT_MAX_CHARS: 2000000,

    draftKey() { return this.DRAFT_KEY + ':' + this.userKey(); },

     
    DRAFT_SKIP: ['_m', '_w', '_item', '_roll', '_rolledInto', '_sel',
        'alts', 'alternatives', 'rommer', 'comfort'],

    draftRow(r) {
        const out = {};
        for (const k in r) {
            if (this.DRAFT_SKIP.includes(k)) continue;
            const v = r[k];
            
            
            if (v && typeof v === 'object' && !Array.isArray(v)) continue;
            out[k] = v;
        }
        
        
        if (r._locked && r._m && r._m.item && r._m.item.id != null) out._mId = String(r._m.item.id);
        if (r._wLocked) out._wName = (r._w && r._w.work) ? r._w.work.name : '';
        return out;
    },

    saveDraft() {
        
        
        clearTimeout(this._draftTimer);
        this._draftTimer = setTimeout(() => this.saveDraftNow(), 800);
    },

    saveDraftNow() {
        if (!this._rows || !this._rows.length) return;
        try {
            const data = {
                at: Date.now(),
                rows: this._rows.map(r => this.draftRow(r)),
                skipped: this._skipped || [],
                docTotals: this._docTotals || [],
                parseWarning: this._parseWarning || '',
                mergeInfo: this._mergeInfo || '',
                deep: this._deep || 0,
                fileName: this._fileName || '',
                fileKind: this._fileKind || '',
                sys: this._sys || null,
                profile: this._profile || null,
                tab: this._tab || 'eq',
                onlyBad: !!this._onlyBad,
                useDocPrices: this._useDocPrices,
                useOurWorkPrices: this._useOurWorkPrices,
            };
            const json = JSON.stringify(data);
            
            
            
            if (json.length > this.DRAFT_MAX_CHARS) return;
            localStorage.setItem(this.draftKey(), json);
        } catch (e) {
            console.warn('Черновик разбора не сохранён:', e.message);
        }
    },

    readDraft() {
        try {
            const raw = localStorage.getItem(this.draftKey());
            if (!raw) return null;
            const d = JSON.parse(raw);
            if (!d || !Array.isArray(d.rows) || !d.rows.length) return null;
            if (Date.now() - (d.at || 0) > this.DRAFT_DAYS * 86400000) {
                this.dropDraft();
                return null;
            }
            return d;
        } catch (e) { return null; }
    },

    dropDraft() {
        clearTimeout(this._draftTimer);
        try { localStorage.removeItem(this.draftKey()); } catch (e) {   }
    },

     
    draftBanner() {
        const d = this.readDraft();
        if (!d) return '';
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const when = new Date(d.at).toLocaleString('ru-RU',
            { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const n = d.rows.length;
        const hand = d.rows.filter(r => r._mId).length;

        return `<div class="rec-draft">
            <div>
              <b>Незаконченный разбор от ${when}</b>
              <div class="rec-art">${d.fileName ? esc(d.fileName) + ' · ' : ''}${n} ${
            this.plural(n, 'строка', 'строки', 'строк')}${
            hand ? ` · ${hand} подобрано вручную` : ''}</div>
            </div>
            <span class="rec-tb-right">
              <button class="calc-dialog-btn calc-dialog-btn-confirm"
                      onclick="RecognizeUI.restoreDraft()">Продолжить разбор</button>
              <button class="rec-btn-g" onclick="RecognizeUI.forgetDraft()">Убрать</button>
            </span>
          </div>`;
    },

    forgetDraft() {
        this.dropDraft();
        this.renderUpload();
    },

     
 
 
 
 
 
 
 
    restoreDraft() {
        const d = this.readDraft();
        if (!d) { this.renderUpload(); return; }

        this._skipped = d.skipped || [];
        this._docTotals = Array.isArray(d.docTotals) ? d.docTotals : [];
        this._parseWarning = d.parseWarning || '';
        this._mergeInfo = d.mergeInfo || '';
        this._deep = d.deep || 0;
        this._fileName = d.fileName || '';
        this._fileKind = d.fileKind || '';
        this._sys = d.sys || null;
        this._profile = d.profile || null;
        this._tab = d.tab || 'eq';
        this._onlyBad = !!d.onlyBad;
        this._useDocPrices = d.useDocPrices;
        this._useOurWorkPrices = d.useOurWorkPrices;
        this._undo = [];
        this._analogOn = false;
        this._analogSaved = 0;
        this._ourWorks = null;
        this._missOff = {};

        this._rows = d.rows.map(r => {
            const row = { ...r, _sel: false };
            const id = row._mId, wName = row._wName;
            delete row._mId;
            delete row._wName;

            if (this.looksLikeWork(row)) {
                
                
                if (wName !== undefined) {
                    const w = wName ? this.ourWorks().find(x => x.name === wName) : null;
                    row._w = w ? { work: w, extra: [], score: 1 } : null;
                    row._wLocked = true;
                } else {
                    row._w = this.matchWork(row);
                }
                row._m = null;
                return row;
            }

            if (id) {
                const it = this.memResolve({ id });
                if (it && it.name) {
                    row._m = { item: it, score: 1, alternatives: [] };
                    row._locked = true;
                    return row;
                }
                
                
            }
            row._locked = false;
            this.rematch(row);
            return row;
        });

        this.refreshSuggestions();
        this.step(2);
        this.renderReview();
    },

     
 
 
 
 
 
 
 
 
    startSpecReview() {
        const spec = (this._project && this._project.spec) || [];
        if (!spec.length || typeof RecognizeMatch === 'undefined' || !RecognizeMatch.specItem) return false;
        this._fileNote = '';
        this._specMode = true;     
        this.startReview({ items: spec.map(r => RecognizeMatch.specItem(r)) });
        return true;
    },

    startReview(res) {
        this.markTrial();
        
        
        
        this.setHead('estimate');
        const items = res.items || [];
        this._skipped = res.skipped || [];
        
        
        
        this._docTotals = this.docTotalsOf(res);

        
        
        
        if (this._fileNote) {
            this._parseWarning = [this._fileNote, this._parseWarning].filter(Boolean).join(' · ');
        }
        if (typeof RecognizeMatch !== 'undefined') {
            RecognizeMatch.setPprBrand(app.state.pprSystemBrand || 'proaqua');
        }

        this._sysChosen = null;
        this._convBase = null;
        this._rows = items.map((i, n) => ({ ...i, _seq: n, _sel: false, _locked: false }));
        this._rows.forEach(r => this.attachSpec(r));
        this._rows.forEach(r => this.checkRowSum(r));
        
        try { this._replayItems = JSON.parse(JSON.stringify(items)); this._replayRes = { docTotals: res.docTotals || null }; } catch (e) { this._replayItems = null; }
        this._rows.forEach(r => { if (this.looksLikeWork(r)) r.kind = 'work'; });
        this.roundQty();
        this.inheritRepeats();
        this.inheritDocSections();
        this.restoreDocOrder();

        
        
        
        if (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.typeOf) {
            this._rows.forEach(r => {
                const t = RecognizeMatch.typeOf(r);
                if (t && t !== (r.type || '').toLowerCase()) r.type = t;
            });
        }

        
        
        
        
        const profileOfSystem = () => {
            if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.systemProfile) return null;
            const p = RecognizeMatch.systemProfile(this._rows);
             
 
 
 
 
 
 
 
            if (p && !p.main && this._sysFromModel) p.main = this._sysFromModel;
            return p;
        };

        
        
        
        
        
        this._sys = profileOfSystem();
        this._rows.forEach(r => this.rematch(r));
        this._sys = profileOfSystem();
        this._rows.forEach(r => this.rematch(r));

        this.progressTo(3);
        
        
        
        
        
        this._profile = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.profileOf)
            ? RecognizeMatch.profileOf(this._rows) : null;

        this._undo = [];
        this._tab = 'eq';            
        this._onlyBad = false;       
        this._ourWorks = null;       
        this._analogOn = false;      
        this._analogAny = false;
        this._cmpBrand = 'stout';
        this._openRuns = {};
        this._analogSaved = 0;
        this._deep = 0;
        
        
        
        this.deepPass();

        
        
        
        this._rows.forEach(r => {
            if (typeof RecognizeMatch === 'undefined') return;
            const g = RecognizeMatch.guessSection(r, this._profile);
            r.section = g.section;
            r.sectionGroup = g.group || null;
            r._sectionSure = g.sure;
        });
        
        
        this.refreshSuggestions();
        this.packPipes();
        this.markCoils();
        this.progressStop();
        
        
        
        app.beginRecognitionCard({
            source: this._fileKind || (this._img ? 'image' : 'text'),
            fileName: this._fileName || null,
            rows: this._rows.length,
            title: this.cardTitle(),
        });
        this.step(2);
        this.renderReview();
    },

     
 
 
 
    refreshSuggestions() {
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.suggest) {
            this._sugg = [];
            return;
        }
        this._sugg = RecognizeMatch.suggest(this._rows, this._sys).map(s => {
            
            
            s.match = s.row._item
                ? { item: s.row._item, score: 1, alternatives: [] }
                : RecognizeMatch.matchItem(s.row, this._sys);
            return s;
        });
    },

     
    addSuggestion(i) {
        const s = (this._sugg || [])[i];
        if (!s) return;
        this.snap();
        
        
        
        const g = RecognizeMatch.guessSection({ ...s.row, _m: s.match || null }, this._profile);
        this._rows.push({
            ...s.row,
            raw: 'Рекомендация: ' + s.reason,
            kind: 'equipment',
            confidence: 1,
            note: s.note,
            section: g.section,
            sectionGroup: g.group || null,
            _sectionSure: g.sure,
            _sel: false,
            _locked: false,
            _m: s.match || null,
        });
        this.refreshSuggestions();
        this.renderReview();
    },

     
 
 
 
 
 
 
 
 
    convertSystem(toSys) {
        if (!toSys || !this._rows.length || typeof RecognizeMatch === 'undefined') return;

         
 
 
 
 
 
 
 
 
 
        const cur = this._sysChosen || (this._sys && this._sys.main) || RecognizeMatch.detectSystem(this._rows);
        if (cur === toSys) return;
        const base = this._convBase || { sys: cur, rows: this._rows.map(r => ({ ...r })) };

        this.snap();
        this._convBase = base;
        this._sysChosen = toSys;

        const fresh = base.rows.map(r => ({ ...r }));
        
        const converted = toSys === base.sys ? null : RecognizeMatch.convert(fresh, base.sys, toSys);

        
        this._rows = converted ? converted.map(r => {
            
            
            const row = { ...r, _m: r.match || null, _sel: false, _locked: false, _noMem: true };
            delete row._fromMem;
            delete row.match;
            if (r._note) row.note = [r.note, r._note].filter(Boolean).join('; ');
            return row;
        }) : fresh;

        this._sys = RecognizeMatch.systemProfile(this._rows);
        this._rows.forEach(r => {
            const g = RecognizeMatch.guessSection(r, this._profile);
            r.section = g.section;
            r.sectionGroup = g.group || null;
            r._sectionSure = g.sure;
        });
        this.refreshSuggestions();
        this.renderReview();
    },

     
 
 
 
 
 
 
 
 
 
    attachSpec(r) {
        let code = String(r.code == null ? '' : r.code).replace(/\s+/g, '').trim();
        
        
        if (!code && r.kind !== 'work' && typeof RecognizeMatch !== 'undefined' && RecognizeMatch.findCodes) {
            code = (RecognizeMatch.findCodes(r.raw)[0] || '').replace(/\s+/g, '');
        }
        if (!code || r._spec || r.kind === 'work') return;
        const codes = [code];
        const part = String(r.raw || '').match(/[A-Z]{2,}[A-Z0-9.]*-\d{2,}[A-Z0-9.]*-\d+(?![\dA-Z])/);
        if (part && /^\d+$/.test(code) && !code.startsWith(part[0])) codes.unshift(part[0] + code);
        const tail = String(r.raw || '').match(/,\s*([A-Za-zА-Яа-я][A-Za-zА-Яа-я .\-]{2,24})\s*$/);
        r._spec = { codes, maker: r.maker || (tail ? tail[1].trim() : null), page: null };
    },

     
 
 
 
 
 
 
    checkRowSum(r) {
        delete r._sumBad;
        const price = this.docNum(r.price), sum = this.docNum(r.sum);
        const q = (Number(r.qty) || 0) + (Number(r.qtyExtra) || 0);
        if (!(price > 0 && sum > 0 && q > 0)) return;
        if (Math.abs(price * q - sum) / sum > 0.02) {
            r._sumBad = `${Math.round(price).toLocaleString('ru-RU')} × ${q} = ${
                Math.round(price * q).toLocaleString('ru-RU')} ₽, а в документе ${Math.round(sum).toLocaleString('ru-RU')} ₽`;
        }
    },

     
    dumpReplay(name) {
        const data = { name: name || this._fileName || 'case', items: this._replayItems || [], apiLog: this._apiLog || [], ...(this._replayRes || {}) };
        const json = JSON.stringify(data, null, 1);
        try { navigator.clipboard.writeText(json); } catch (e) {   }
        return json;
    },

     
    noRommerPair() {
        if (!this._analogOn || typeof RecognizeMatch === 'undefined' || !RecognizeMatch.brandOfItem) return [];
        return this._rows.filter(r => r._m && r._m.item && !r._analogBase && !this.looksLikeWork(r)
            && RecognizeMatch.brandOfItem(r._m.item) === 'STOUT');
    },

     
    sourceSummary() {
        let code = 0, analog = 0;
        for (const r of this._rows) {
            const m = r._m;
            if (!m || r._locked) continue;
            if (m.byArticle) code++;
            else if (m.analog) analog++;
        }
        return (code ? ` · по коду ${code}` : '') + (analog ? ` · аналогов (проверьте) ${analog}` : '');
    },

     
 
 
 
 
 
 
 
 
 
 
 
    restoreDocOrder() {
        const num = r => {
            const v = String(r.docNo == null ? '' : r.docNo).trim();
            return /^\d+(?:\.\d+)?$/.test(v) ? parseFloat(v) : null;
        };
        const byNo = (a, b) => (num(a) - num(b)) || ((a._seq || 0) - (b._seq || 0));
        const rows = this._rows;
        if (rows.length < 2) return;

        const nums = rows.map(num);
        if (nums.every(n => n !== null) && new Set(nums).size === nums.length) {
            this._rows = rows.slice().sort(byNo);
            return;
        }
        const out = [];
        for (let i = 0; i < rows.length;) {
            let j = i;
            while (j < rows.length && (rows[j].docSection || '') === (rows[i].docSection || '')) j++;
            const run = rows.slice(i, j);
            const rn = run.map(num);
            const ok = run.length > 1 && rn.every(n => n !== null) && new Set(rn).size === rn.length;
            out.push(...(ok ? run.sort(byNo) : run));
            i = j;
        }
        this._rows = out;
    },

     
 
 
 
 
 
 
 
 
 
 
 
    inheritDocSections() {
        let cur = null;
        this._rows.forEach(r => {
            const s = String(r.docSection == null ? '' : r.docSection).trim();
            if (s) cur = s;
            r.docSection = cur;
            const no = String(r.docNo == null ? '' : r.docNo).trim();
            r.docNo = no || null;
        });
    },

     
 
 
 
 
 
 
 
 
    sysMissText(sys) {
        const label = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.systemLabel)
            ? RecognizeMatch.systemLabel(sys) : '';
        return label
            ? `у нас нет ${label} в этом размере`
            : 'такой позиции у нас нет';
    },

     
 
 
 
 
 
 
    docSectionRow(title, cols) {
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        return `<tr class="rec-docsec"><td colspan="${cols}">${esc(title)}</td></tr>`;
    },

     
 
 
 
 
 
 
 
    docSectionHead(r, cols, state) {
        const sec = (r && r.docSection) ? String(r.docSection) : '';
        if (!sec || sec === state.last) return '';
        state.last = sec;
        return this.docSectionRow(sec, cols);
    },

     
 
 
 
 
 
 
 
    inheritRepeats() {
        
        
        const bare = /^["'«»\-–—\s№\d.)]*(?:[фfdØø]\s*)?\d{2,3}\s*(?:[хx]|$|\s|-)/i;
        
        
        const typeOf = r => (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.typeOf)
            ? RecognizeMatch.typeOf(r) : (r.type || '').toLowerCase();
        let prev = null;

        this._rows.forEach(r => {
            const t = typeOf(r);
            if (t && t !== 'прочее') { prev = { row: r, type: t }; return; }
            if (!prev || !bare.test(String(r.raw || ''))) return;
            r.type = prev.type;
            if (!r.threadType) r.threadType = prev.row.threadType;
            r._inherited = prev.row.raw || '';
        });
    },

     
 
 
 
 
 
 
 
    roundQty() {
        this._rows.forEach(r => {
            ['qty', 'qtyExtra'].forEach(f => {
                const v = Number(r[f]);
                if (v > 0 && v !== Math.floor(v)) r[f] = Math.ceil(v);
            });
        });
    },

     
 
 
 
 
 
 
 
 
 
 
    packPipes() {
        this._rows.forEach(r => {
            const m = r._m;
            if (!m || r._packed) return;
            const qty = (Number(r.qty) || 0) + (Number(r.qtyExtra) || 0);
            if (!qty) return;

            if (m.pack && r.unit === 'м') {
                r._meters = qty;
                r._packed = m.pack;
                r._packNote = `${qty} м → штанги по ${m.pack} м`;
                r.qty = Math.ceil(qty / m.pack);
                r.qtyExtra = 0;
                r.unit = 'шт';
                return;
            }

             
 
 
 
 
 
 
 
 
 
 
 
 
            const coil = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.pipeCoil)
                ? RecognizeMatch.pipeCoil(m.item) : null;
            
            
            if (coil && /^(упак[а-яё]*|уп\.?|бухт[а-яё]*|мот(ок|к[а-яё]*)|рулон[а-яё]*|катушк[а-яё]*)$/i
                .test(String(r.unit || '').trim())) {
                r._packs = qty;
                r._packed = coil;
                r._packNote = `${qty} × ${coil} м → ${qty * coil} м`;
                r.qty = qty * coil;
                r.qtyExtra = 0;
                r.unit = 'м';
                return;
            }

             
 
 
 
 
 
 
 
 
            const area = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.packArea)
                ? RecognizeMatch.packArea(m.item && m.item.name) : null;
            if (area && /^(м2|м²|кв\.?\s*м)$/i.test(String(r.unit || '').trim())) {
                r._area = qty;
                r._packed = area;
                r._packNote = `${qty} м² → рулоны по ${area} м²`;
                r.qty = Math.ceil(qty / area);
                r.qtyExtra = 0;
                r.unit = 'шт';
                return;
            }

             
 
 
 
 
 
 
 
 
 
            const per = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.packSize)
                ? RecognizeMatch.packSize(m.item && m.item.name) : null;

             
 
 
 
 
 
 
 
 
            const countsPacks = /компл|кассет|упак|набор|пач|рулон|бухт|^уп\.?$/i
                .test(String(r.unit || '').trim());

             
 
 
 
 
 
 
 
 
 
 
 
            const own = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.packSize)
                ? RecognizeMatch.packSize(r.raw) : null;
            if (per && countsPacks && own && own !== per) {
                r._packs = qty;
                r._packed = per;
                r._packNote = `${qty} × ${own} шт → упаковки по ${per} шт`;
                r.qty = Math.ceil(qty * own / per);
                r.qtyExtra = 0;
                r.unit = 'шт';
                return;
            }

            if (per && !countsPacks && qty >= per * 3) {
                r._pieces = qty;
                r._packed = per;
                r._packNote = `${qty} шт → упаковки по ${per} шт`;
                r.qty = Math.ceil(qty / per);
                r.qtyExtra = 0;
                r.unit = 'шт';
            }
        });
    },

     
 
 
 
 
 
 
 
 
 
 
 
    markCoils() {
        this._coilMode = 'm';
        this._coilAsked = false;
        this._rows.forEach(r => {
            r._coil = null;
            r._coilFrom = null;
            r._coilNote = null;
            r._coilFixed = null;
            const m = r._m;
            if (!m || r._packed) return;
            if (!/^(м|м\.?п\.?|мп|метр[а-яё]*)$/i.test(String(r.unit || '').trim())) return;
            const len = (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.pipeCoil)
                ? RecognizeMatch.pipeCoil(m.item) : null;
            if (!len) return;

             
 
 
 
 
 
 
 
 
            if (/гофр/i.test(String(m.item.name || '') + ' ' + String(r.raw || ''))) {
                r._coilFixed = len;
                this.roundToCoil(r, len);
                return;
            }
            r._coil = len;
        });

         
 
 
 
 
 
 
 
        let saved = null;
        try { saved = localStorage.getItem('rec_coil_mode'); } catch (e) {   }
        if (saved === 'coil' || saved === 'm') {
            this._coilAsked = true;
            this.applyCoilMode(saved);
        }
    },

     
 
 
 
 
 
    roundToCoil(r, len) {
        const qty = (Number(r.qty) || 0) + (Number(r.qtyExtra) || 0);
        if (!qty) return;
        if (r._coilFrom == null) r._coilFrom = qty;
        const n = Math.ceil(r._coilFrom / len);
        r.qty = n * len;
        r.qtyExtra = 0;
        r._coilNote = r._coilFrom + ' м \u2192 ' + n + ' ' + this.coilWord(n) + ' по ' + len + ' м';
    },

     
    coilRows() {
        return this._rows.filter(r => r._coil);
    },

     
    coilWord(n) {
        const t = n % 10, h = n % 100;
        if (t === 1 && h !== 11) return 'бухта';
        if (t >= 2 && t <= 4 && (h < 12 || h > 14)) return 'бухты';
        return 'бухт';
    },

     
 
 
 
 
 
    setCoilMode(mode) {
        const next = mode === 'coil' ? 'coil' : 'm';
        if (next !== this._coilMode) this.snap();
        this._coilAsked = true;
        try { localStorage.setItem('rec_coil_mode', next); } catch (e) {   }
        this.applyCoilMode(next);
        this.renderReview();
    },

     
 
 
 
 
 
 
    applyCoilMode(mode) {
        const next = mode === 'coil' ? 'coil' : 'm';
        this._coilMode = next;
        this._rows.forEach(r => {
            if (!r._coil) return;
            if (next === 'coil') {
                this.roundToCoil(r, r._coil);
            } else if (r._coilFrom != null) {
                r.qty = r._coilFrom;
                r.qtyExtra = 0;
                r._coilFrom = null;
                r._coilNote = null;
            }
        });
    },

     
 
 
 
 
 
 
    renderCoilBar() {
        const rows = this.coilRows();
        if (!rows.length) return '';
        const src = (r) => Number(r._coilFrom != null ? r._coilFrom : r.qty) || 0;
        const meters = rows.reduce((s, r) => s + src(r), 0);
        const coils = rows.reduce((s, r) => s + Math.ceil(src(r) / r._coil) * r._coil, 0);

        if (!this._coilAsked) {
            const add = coils > meters ? ' — это добавит ' + (coils - meters) + ' м'
                : ' — метраж уже кратен бухтам';
            return `<div class="rec-panel-row rec-coilbar">
                <span class="rec-switch-text">Труба идёт бухтами. Как считать ${
                    rows.length === 1 ? 'эту строку' : 'эти строки (' + rows.length + ')'}?</span>
                <button class="rec-btn-g" title="Оставить метраж как в смете — так считает расчёт"
                        onclick="RecognizeUI.setCoilMode('m')">По метрам, как в расчёте</button>
                <button class="rec-btn-g" title="Округлить вверх до целых бухт — так придётся заказывать${add}"
                        onclick="RecognizeUI.setCoilMode('coil')">Кратно бухтам</button>
              </div>`;
        }

        const on = this._coilMode === 'coil';
        return `<div class="rec-panel-row rec-coilbar">
            <label class="rec-switch${on ? ' on' : ''}"
                   title="Округлить метраж вверх до целых бухт: 137 м это две бухты по 100 м. Выбор запоминается и применяется к следующим сметам">
              <input type="checkbox" ${on ? 'checked' : ''}
                     onchange="RecognizeUI.setCoilMode(this.checked ? 'coil' : 'm')">
              <span class="rec-switch-track"><span class="rec-switch-knob"></span></span>
              <span class="rec-switch-text">Считать бухтами <em>${on ? coils : meters} м</em></span>
            </label>
          </div>`;
    },

     
 
 
 
 
 
 
 
 
 
    deepPass() {
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.matchByName) return;
        const total = this._rows.length;
        if (!total) return;
        const found = this._rows.filter(r => r._m).length;
        if (found / total >= 0.9) return;

        let added = 0;
        for (const r of this._rows) {
            if (r._m || r._locked) continue;
            
            
            if (r._spec) continue;
            
            
            if (this.looksLikeWork(r)) continue;
            const m = RecognizeMatch.matchByName(r, { deep: true });
            if (!m) continue;
            r._m = m;
            r._deep = true;
            added++;
        }
        this._deep = added;
    },

     
 
 
 
 
 
 
 
    missAnalysis() {
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.explainMiss) return null;
        const miss = this._rows.filter(r => !r._m && r.kind !== 'work');
        if (!miss.length) return null;

        const groups = { noHave: [], notInBase: [], weak: [], noWords: [], noType: [] };
        for (const r of miss) {
            
            
            
            if (r._sysMiss) { groups.noHave.push({ row: r, info: null }); continue; }
            let e;
            try { e = RecognizeMatch.explainMiss(r); } catch (err) { e = null; }
            const key = (e && groups[e.reason]) ? e.reason : 'noType';
            groups[key].push({ row: r, info: e });
        }
        return { total: miss.length, groups };
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    WORK_RE: /^\s*(монтаж|демонтаж|установка|укладка|прокладка|опрессовка|пусконаладка|штробление|сборка|наладка|разводка|доставка|подъём|подъем)(\s|$|[.,:;])/i,

    looksLikeWork(row) {
        if (!row) return false;
        if (row.kind === 'work') return true;
        return this.WORK_RE.test(String(row.raw || ''));
    },

    
    
    
    
    
    
    
    
    
    
    

     
 
 
 
 
    WORK_STOP: new Set([
        'монтаж', 'монтажа', 'установка', 'установки', 'подключение', 'сборка',
        'работы', 'работ', 'включая', 'также', 'систем', 'системы', 'система',
        'шт', 'компл', 'комплект', 'точка', 'пара',
    ]),

     
 
 
 
 
 
 
 
 
 
    workStem(w) {
        const s = w.replace(/(иями|ями|ами|иях|ях|ах|ого|его|ому|ему|ыми|ими|ой|ей|ая|яя|ое|ее|ые|ие|ый|ий|ом|ем|ов|ев|ам|ям|ю|я|ы|и|у|о|е|ь|а)$/, '');
        const base = s.length >= 3 ? s : w;
        return base.length > 6 ? base.slice(0, 6) : base;
    },

    workWords(s) {
        const out = new Set();
        String(s || '').toLowerCase().replace(/ё/g, 'е')
            .replace(/[^а-яa-z0-9]+/g, ' ').split(' ')
            .forEach(w => {
                if (w.length < 3 || this.WORK_STOP.has(w)) return;
                out.add(this.workStem(w));
            });
        return out;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    
    
    
    
    WORK_ALIASES: [
        { all: [/тепл[а-яё]*\s*пол/i], work: 'Монтаж труб водяного тёплого пола',
          plus: [{ re: /утеплител/i, work: 'Монтаж утеплителя для укладки ТП' }] },
        { all: [/утеплител/i], work: 'Монтаж утеплителя для укладки ТП' },
        { all: [/коллектор/i, /водоснабж|хвс|вод[аыуе]/i], work: 'Установка и подключение коллектора системы водоснабжения' },
        { all: [/коллектор/i, /радиатор|отоплен|групп/i], work: 'Монтаж коллектора радиаторов' },
        { all: [/водорозет/i], work: 'Точка присоединения ХВС (монтаж трубопроводов, водорозетки)' },
        { all: [/радиатор/i], work: 'Монтаж радиатора отопления' },
        { all: [/конвектор/i], work: 'Монтаж внутрипольного конвектора' },
        { all: [/полотенцесушител/i], work: 'Монтаж водяного полотенцесушителя с обвязкой' },
        { all: [/канализац/i], work: 'Монтаж труб канализации (без метража)' },
        { all: [/инсталляц|унитаз/i], work: 'Монтаж инсталляции унитаза' },
        { all: [/дымоход|коаксиал/i], work: 'Монтаж коаксиального дымохода' },
        { all: [/ввод/i, /вод/i], work: 'Ввод воды в дом (греющий кабель, теплоизоляция)' },
        { all: [/незамерзающ|уличн/i, /кран/i], work: 'Монтаж незамерзающего уличного крана' },
        { all: [/скважинн/i, /насос/i], work: 'Монтаж скважинного насоса (опуск, оголовок, автоматика)' },
        { all: [/насосн/i, /групп/i], work: 'Монтаж насосной группы' },
        { all: [/гидрострелк|гидравлическ[а-яё]*\s*стрелк/i], work: 'Монтаж гидравлической стрелки' },
        { all: [/бойлер|водонагреват/i], work: 'Монтаж водонагревателя / бойлера' },
        
        
        { all: [/газов/i, /котл|котёл|котел(?![ья])/i], work: 'Монтаж газового котла' },
        { all: [/электрическ/i, /котл|котёл|котел(?![ья])/i], work: 'Mонтаж электрического котла' },
        { all: [/опрессовк/i], work: 'Опрессовка котельной' },
        { all: [/пусконаладк/i], work: 'Пусконаладка котельной' },
        { all: [/сервопривод/i], work: 'Монтаж сервоприводов' },
        { all: [/термостат/i], work: 'Монтаж термостатов' },
        { all: [/стабилизатор/i], work: 'Монтаж стабилизатора напряжения' },
        { all: [/фильтрац|big\s*blue|колб/i], work: 'Монтаж системы фильтрации Big Blue (колбы + картриджи)' },
    ],

     
    ourWorks() {
        if (typeof WORK_PRICE_CATALOG === 'undefined') return [];
        if (this._ourWorks) return this._ourWorks;
        this._ourWorks = WORK_PRICE_CATALOG.map(w => ({
            name: w.name,
            unit: w.unit,
            group: w.group,
            price: this.ourWorkPrice(w.name, w.price),
            words: this.workWords(w.name),
        }));
        return this._ourWorks;
    },

     
 
 
 
 
    ourWorkPrice(name, base) {
        const st = (typeof app !== 'undefined' && app.state) || {};
        if (st.customWorks && st.customWorks[name] !== undefined) return Number(st.customWorks[name]) || 0;
        if (typeof app !== 'undefined' && app.wp) return Number(app.wp(name, base)) || 0;
        return Number(base) || 0;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
    WORK_MATCH_MIN: 0.5,

    matchWork(row) {
        const raw = String((row && row.raw) || '');
        if (!raw) return null;

        
        for (const a of this.WORK_ALIASES) {
            if (!a.all.every(re => re.test(raw))) continue;
            const w = this.ourWorks().find(x => x.name === a.work);
            if (!w) continue;
            const extra = (a.plus || [])
                .filter(p => p.re.test(raw))
                .map(p => this.ourWorks().find(x => x.name === p.work))
                .filter(Boolean);
            return { work: w, extra, score: 1, byAlias: true };
        }

        const q = this.workWords(raw);
        if (q.size < 2) return null;   
        let best = null;
        for (const w of this.ourWorks()) {
            let common = 0;
            for (const x of q) if (w.words.has(x)) common++;
            if (common < 2) continue;
            const score = (2 * common) / (q.size + w.words.size);
            if (!best || score > best.score) best = { work: w, extra: [], score };
        }
        return best && best.score >= this.WORK_MATCH_MIN ? best : null;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    WORK_ROLLUPS: [
        {
            work: 'Точка присоединения ХВС (монтаж трубопроводов, водорозетки)',
            lead: [/водорозет/i],
            absorb: [[/труб/i, /водоснабж|хвс|вод[аыуе]/i]],
            note: 'трубы водоснабжения посчитаны отдельной строкой, а в нашу точку они входят',
        },
        {
            work: 'Точка присоединения ГВС (монтаж трубопроводов, водорозетки)',
            lead: [/гвс|горяч/i, /точк|розет/i],
            absorb: [[/труб/i, /гвс|горяч/i]],
            note: 'трубы ГВС посчитаны отдельной строкой, а в нашу точку они входят',
        },
    ],

     
 
 
 
 
 
 
 
 
 
 
 
    UNIT_GROUP: {
        'шт': 'count', 'штук': 'count', 'штука': 'count', 'ед': 'count',
        'точка': 'count', 'точки': 'count', 'точек': 'count',
        'компл': 'count', 'комплект': 'count', 'кт': 'count',
        'пара': 'count', 'пар': 'count',
        'м': 'len', 'мп': 'len', 'погм': 'len', 'пм': 'len',
        'м2': 'area', 'кв2': 'area', 'квм': 'area',
    },

    unitGroup(u) {
        const k = String(u || '').toLowerCase().replace(/ё/g, 'е')
            .replace(/²/g, '2').replace(/[\s./\\-]/g, '');
        return this.UNIT_GROUP[k] || null;
    },

    unitsOk(theirUnit, ourUnit) {
        const a = this.unitGroup(theirUnit);
        const b = this.unitGroup(ourUnit);
        if (!a || !b) return true;
        return a === b;
    },

     
 
 
 
 
 
 
 
 
 
    WORK_GUARD_RATIO: 5,

     
 
 
 
    prepareWorks(works) {
        this.applyRollups(works);
        for (const r of works) {
            delete r._wUnitBad;
            delete r._wAlarm;
            const w = r._w && r._w.work;
            if (!w || r._wLocked || r._rolledInto) continue;

            if (!this.unitsOk(r.unit, w.unit)) { r._wUnitBad = w.unit; continue; }

            const qty = this.docQty(r);
            const their = this.docPrice(r) * qty + (r._roll
                ? r._roll.rows.reduce((s, x) => s + this.docPrice(x) * this.docQty(x), 0) : 0);
            const ours = this.workPriceOf(r._w) * qty;
            if (their <= 0 || ours <= 0) continue;
            const k = ours > their ? ours / their : their / ours;
            if (k >= this.WORK_GUARD_RATIO) r._wAlarm = ours > their ? Math.round(k) : -Math.round(k);
        }
    },

     
    workComparable(r) {
        return !!(r._w && r._w.work && !r._wUnitBad && !r._wAlarm && !r._rolledInto);
    },

    applyRollups(works) {
        works.forEach(r => { delete r._rolledInto; delete r._roll; });
        for (const rule of this.WORK_ROLLUPS) {
            if (this._rollOff && this._rollOff[rule.work]) continue;
            const lead = works.find(r => !r._rolledInto && r._w && r._w.work.name === rule.work
                && rule.lead.every(re => re.test(r.raw || '')));
            if (!lead) continue;
            
            
            const absorbed = works.filter(r => r !== lead && !r._w && !r._rolledInto
                && rule.absorb.some(set => set.every(re => re.test(r.raw || ''))));
            if (!absorbed.length) continue;
            absorbed.forEach(a => { a._rolledInto = lead; });
            lead._roll = { rows: absorbed, note: rule.note, work: rule.work };
        }
    },

     
    unroll(work) {
        if (!this._rollOff) this._rollOff = {};
        this._rollOff[work] = true;
        this.renderReview();
    },

    reroll(work) {
        if (this._rollOff) delete this._rollOff[work];
        this.renderReview();
    },

     
    workPriceOf(w) {
        if (!w || !w.work) return 0;
        return (w.work.price || 0) + (w.extra || []).reduce((s, x) => s + (x.price || 0), 0);
    },

    rematch(row) {
        if (row._locked) return;   
        
        
        if (this.looksLikeWork(row)) {
            row._m = null;
            delete row._priceAlarm;
            if (!row._wLocked) row._w = this.matchWork(row);
            return;
        }
        
        
        
        if (this.memApply(row)) return;
        
        
        
        if (row._spec && typeof RecognizeMatch !== 'undefined' && RecognizeMatch.matchSpec) {
            const r = RecognizeMatch.matchSpec(row, this._sys);
            row._m = r.m;
            row._specWhy = r.why;
            row._sysMiss = null;
            this.priceGuard(row);
            return;
        }
        
        
        
        if (row.code && typeof RecognizeMatch !== 'undefined' && RecognizeMatch.matchByCode) {
            const byCode = RecognizeMatch.matchByCode([String(row.code)], row.raw);
            if (byCode) {
                row._m = byCode;
                row._sysMiss = null;
                this.priceGuard(row);
                return;
            }
        }
        row._sysMiss = null;   
        row._m = (typeof RecognizeMatch !== 'undefined' && typeof catalog !== 'undefined')
            ? RecognizeMatch.matchItem(row, this._sys) : null;
        if (row._m) row._sysMiss = null;
        this.priceGuard(row);
    },

     
 
 
 
 
 
 
 
    PRICE_GUARD_RATIO: 5,

     
    PRICE_WARN_RATIO: 2,

     
 
 
 
 
 
 
 
 
    PRICE_REMATCH_BAND: 2,

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    priceGuard(row) {
        delete row._priceAlarm;
        delete row._priceFixed;
        delete row._priceWarn;
        const m = row._m;
        if (!m || !m.item || row._locked) return;

        const dp = this.docPrice(row);
        
        
        const op = this.ourUnitPriceOf(m.item, row);
        if (!dp || !op) return;

         
 
 
 
 
 
 
 
 
 
        const ratio = Math.max(op / dp, dp / op);
        if (ratio > this.PRICE_WARN_RATIO && ratio <= this.PRICE_GUARD_RATIO) {
            row._priceWarn = op > dp ? Math.round(ratio * 10) / 10 : -Math.round(ratio * 10) / 10;
        }

        const off = p => p > dp * this.PRICE_GUARD_RATIO || p * this.PRICE_GUARD_RATIO < dp;
        if (!off(op)) return;

         
 
 
 
 
 
 
        const deliberate = m.byEquivalent || m.byArticle;
        if (deliberate) {
            row._priceAlarm = op > dp ? Math.round(op / dp) : -Math.round(dp / op);
            return;
        }

        const alt = (m.alternatives || []).find(a =>
            a && Number(a.price) && !off(this.ourUnitPriceOf(a, row)));
        if (alt) {
            row._m = { ...m, item: alt };
            row._priceFixed = true;
            return;
        }

         
 
 
 
 
 
 
 
 
 
 
 
 
        if (typeof RecognizeMatch !== 'undefined' && RecognizeMatch.matchByName) {
            const again = RecognizeMatch.matchByName(row, {
                deep: true,
                priceBand: {
                    min: dp / this.PRICE_REMATCH_BAND,
                    max: dp * this.PRICE_REMATCH_BAND,
                    target: dp,
                },
            });
            if (again && again.item && again.item !== m.item && !off(this.ourUnitPriceOf(again.item, row))) {
                row._m = again;
                row._priceFixed = true;
                return;
            }
        }
        
        
        row._priceAlarm = op > dp ? Math.round(op / dp) : -Math.round(dp / op);
    },

     
 
 
 
 
 
 
 
 
 
    
    
    
    SNAP_SKIP: ['_varCache', 'alts', 'alternatives', 'rommer', 'comfort', '_item', '_rolledInto', '_roll'],

    snap() {
        
        this._convBase = null;
        const seen = new WeakSet();
        const json = JSON.stringify(this._rows, (key, value) => {
            if (this.SNAP_SKIP.includes(key)) return undefined;
            if (value && typeof value === 'object') {
                if (seen.has(value)) return undefined;   
                seen.add(value);
            }
            return value;
        });
        this._undo.push(json);
        if (this._undo.length > 40) this._undo.shift();
    },

    set(i, field, val) {
        this.snap();
        const r = this._rows[i];
        r[field] = (val === '') ? null
            : (['qty', 'qtyExtra', 'd'].includes(field) ? Number(val) : val);
        
        
        if (field === 'section') r.sectionGroup = null;
        r._locked = false;
        
        
        
        if (['type', 'd', 'thread'].includes(field)) { r._noMem = true; delete r._fromMem; }
        this.rematch(r);
        this.renderReview();
    },

    thread(i, t) {
        this.snap();
        const r = this._rows[i];
        r.threadType = (r.threadType === t) ? null : t;
        r._locked = false;
        r._noMem = true;
        delete r._fromMem;
        this.rematch(r);
        this.renderReview();
    },

    del(i) { this.snap(); this._rows.splice(i, 1); this.refreshSuggestions(); this.renderReview(); },
    sel(i, v) { this._rows[i]._sel = v; this.renderReview(); },
     
 
 
 
 
 
 
    allSelected() {
        const vis = this.visibleRows();
        return vis.length > 0 && vis.every(r => r._sel);
    },

    
    
    selAll(v) { this.visibleRows().forEach(r => r._sel = v); this.renderReview(); },

    
    
    
    
    
    
    
    
    

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
     
 
 
 
 
 
 
    notOurRange(r) {
        return !!(typeof RecognizeMatch !== 'undefined' && RecognizeMatch.notOurRange
            && RecognizeMatch.notOurRange(r && r.raw));
    },

    isProblem(r) {
        if (!r) return false;
        
        if (!r._m && this.notOurRange(r)) return false;
        if (!r._m && !this.looksLikeWork(r)) return true;     
        if (r._priceAlarm) return true;                       
        if (r._priceWarn) return true;
        if (r._sumBad) return true;                           
        if (!((r.qty || 0) + (r.qtyExtra || 0))) return true; 
        return false;
    },

     
    visibleRows() {
        return this._onlyBad ? this._rows.filter(r => this.isProblem(r)) : this._rows.slice();
    },

    toggleOnlyBad(on) {
        this._onlyBad = !!on;
        this.renderReview();
    },

    renderBadFilter(badN) {
        
        
        
        if (!badN && !this._onlyBad) return '';
        return `<label class="rec-switch${this._onlyBad ? ' on' : ''}"
                       title="Оставить на экране только строки, требующие решения: без артикула, с несходящейся ценой, без количества или со спорным разделом">
            <input type="checkbox" ${this._onlyBad ? 'checked' : ''}
                   onchange="RecognizeUI.toggleOnlyBad(this.checked)">
            <span class="rec-switch-track"><span class="rec-switch-knob"></span></span>
            <span class="rec-switch-text">Только проблемные <em>${badN}</em></span>
          </label>`;
    },
    delSel() {
        if (!this._rows.some(r => r._sel)) return;
        this.snap();
        this._rows = this._rows.filter(r => !r._sel);
        this.renderReview();
    },

     
    moveSel(section) {
        if (!section || !this._rows.some(r => r._sel)) return;
        this.snap();
        this._rows.forEach(r => {
            if (!r._sel) return;
            r.section = section;
            r.sectionGroup = null;   
            r._sectionSure = true;   
        });
        this.renderReview();
    },
    undo() {
        if (!this._undo.length) return;
        this._rows = JSON.parse(this._undo.pop());
        this._convBase = null;
        this._sysChosen = null;
        
        
        this._analogOn = this._rows.some(r => r._analogBase);
        if (!this._analogOn) this._analogSaved = 0;
        this.renderReview();
    },

     
 
 
 
 
    cardTitle() {
        const clip = (s, n) => {
            s = String(s || '').replace(/\s+/g, ' ').trim();
            return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
        };
        const fn = String(this._fileName || '');
        if (fn && !/^\d+\s+лист/i.test(fn) && !/,\s*\d+\s+файл/i.test(fn)) {
            const base = fn.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim();
            if (base && !/^(img|image|scan|photo|screenshot|снимок|скриншот)[\s\-\d()]*$/i.test(base)) return clip(base, 40);
        }
        const rows = this._rows || [];
        const cnt = {};
        rows.forEach(r => { const s = r.section && String(r.section).trim(); if (s) cnt[s] = (cnt[s] || 0) + 1; });
        const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
        if (top) return clip(top, 40);
        const first = rows.find(r => r.raw || r.name);
        return first ? clip(first.raw || first.name, 40) : '';
    },

    renderReview() {
        
        
        this.saveDraft();

        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const cell = v => (v === null || v === undefined || v === '') ? '' : v;
        const THREADS = ['ВР', 'НР', 'ВВ', 'ВН'];

        
        
        
        const secState = { last: null };

        
        
        
        const runs = this.calmRuns();

        const rows = this._rows.map((r, n) => {
            const run = runs.get(n);
            if (run && !this._onlyBad && !this._openRuns[run.start]) {
                return n === run.start
                    ? `<tr class="rec-fold" onclick="RecognizeUI.toggleRun(${run.start})">
                         <td colspan="8">▸ ${run.len} ${this.plural(run.len, 'позиция подобрана', 'позиции подобраны', 'позиций подобрано')} уверенно
                           <span class="rec-art">(№ ${esc(this._rows[run.start].docNo || run.start + 1)}–${esc(this._rows[run.end].docNo || run.end + 1)}) — показать</span></td></tr>`
                    : '';
            }
            
            
            
            if (this._onlyBad && !this.isProblem(r)) return '';

            const secHead = this.docSectionHead(r, 8, secState) + ((run && n === run.start && this._openRuns[run.start] && !this._onlyBad)
                ? `<tr class="rec-fold open" onclick="RecognizeUI.toggleRun(${run.start})"><td colspan="8">▾ свернуть ${run.len} уверенных</td></tr>` : '');

            const m = r._m;
            const qty = (r.qty || 0) + (r.qtyExtra || 0);
            
            
            const docP = (!m && this.docPricesOn()) ? this.docPrice(r) : 0;
            
            
            
            
            
            
            
            
            
            
            
            const cls = m ? (r._priceAlarm ? 'rec-pricebad' : (r._priceWarn ? 'rec-nomatch' : ''))
                : (this.looksLikeWork(r) ? 'rec-workrow'
                    : (this.notOurRange(r) ? '' : 'rec-nomatch'));

            const tbtns = THREADS.map(t =>
                `<button class="rec-tbtn ${r.threadType === t ? 'on' : ''}"
                         onclick="RecognizeUI.thread(${n},'${t}')">${t}</button>`).join('');

            
            
            
            const chips = [];
            if (m) {
                if (r._fromMem) chips.push(`<span class="rec-chip">из ваших замен · <a href="#" class="rec-memforget"
                     onclick="RecognizeUI.memForget(${n});return false;">забыть</a></span>`);
                else if (r._locked) chips.push('<span class="rec-chip">вручную</span>');
                else if (m.byArticle) chips.push('<span class="rec-chip ok">по коду</span>');
                else if (m.analog) chips.push('<span class="rec-chip warn">аналог</span>');
                else if (m.score < 0.9) chips.push(`<span class="rec-chip warn">совпадение ${Math.round(m.score * 100)}%</span>`);
                if (m.needsApproval && !m.analog && !r._locked) chips.push('<span class="rec-chip warn">согласовать</span>');
                if (r._priceFixed) chips.push('<span class="rec-chip">по цене</span>');
            }
            
            
            const why = m ? [m.substituted, m.guardNote].filter(Boolean) : [];

            const match = m
                ? `<div class="rec-m-name">${esc(m.item.name)}</div>
                   <div class="rec-m-meta">${this.terLink(m.item.article || m.item.id)}${chips.join('')}</div>${
                    r._sumBad ? `<div class="rec-pricebad-note">Сумма строки не сходится: ${esc(r._sumBad)} — проверьте цену и количество</div>` : ''}${
                    r._priceAlarm ? `<div class="rec-pricebad-note">Цена не сходится: ${
                        r._priceAlarm > 0 ? `у нас дороже в ${r._priceAlarm} раз` : `у нас дешевле в ${-r._priceAlarm} раз`
                    } — скорее всего подобрано другое изделие, проверьте 🔍</div>` : ''}${
                    (!r._priceAlarm && r._priceWarn) ? `<div class="rec-pricebad-note">Цена расходится больше чем на 100%: ${
                        r._priceWarn > 0 ? `у нас дороже в ${r._priceWarn} раза` : `у нас дешевле в ${-r._priceWarn} раза`
                    } — проверьте, тот ли это предмет</div>` : ''}${
                    why.length ? `<details class="rec-why"><summary>почему так</summary>${why.map(x => `<div>${esc(x)}</div>`).join('')}</details>` : ''}${
                    this.renderAlts(r, n)}`
                : (this.looksLikeWork(r)
                    ? `<span class="rec-work-tag">монтажная работа</span>
                       <span class="rec-art">уйдёт в раздел работ${
                        docP ? ' со своей ценой из документа' : ' без цены'}</span>`
                    
                    
                    
                    
                    : this.notOurRange(r)
                        ? `<span class="rec-art">не наш ассортимент (расходник монтажника) — уйдёт своей позицией ${
                            docP ? 'с ценой из документа' : 'с ценой 0'}</span>`
                    
                    
                    
                    : r._spec
                        ? `<span class="rec-nohave">нет полного соответствия проекту${
                            r._spec.maker || (r._spec.codes && r._spec.codes[0])
                                ? `: в проекте ${esc([r._spec.maker, r._spec.codes && r._spec.codes[0]].filter(Boolean).join(' '))}` : ''}</span>
                           <span class="rec-art">${r._specWhy ? esc(r._specWhy) + ' — ' : ''}уйдёт своей позицией с ценой 0, подберите через 🔍 или уберите строку</span>`
                    : r._sysMiss
                        ? `<span class="rec-nohave">${esc(this.sysMissText(r._sysMiss))}</span>
                           <span class="rec-art">уйдёт своей позицией ${
                            docP ? 'с ценой из документа' : 'с ценой 0'} — поставьте свою или уберите строку</span>`
                        : docP
                            ? `<span class="rec-art">нет в каталоге — уйдёт своей позицией с ценой из документа</span>`
                            : `<span class="rec-art">нет в каталоге — уйдёт своей позицией с ценой 0</span>`);

            return `${secHead}<tr class="${cls}">
              <td><input type="checkbox" ${r._sel ? 'checked' : ''}
                         onchange="RecognizeUI.sel(${n},this.checked)"></td>
              <td class="rec-raw">${r.docNo ? `<span class="rec-docno">${esc(r.docNo)}</span>` : ''}${esc(r.raw)}
                  ${r._inherited ? `<div class="rec-art">наименование от строки выше: ${esc(r._inherited)}</div>` : ''}</td>
              <td class="rec-params">
                <input class="rec-f" value="${esc(cell(r.type))}" placeholder="тип"
                       onchange="RecognizeUI.set(${n},'type',this.value)">
                <div class="rec-params-row">
                  <input class="rec-f rec-f-s" value="${esc(cell(r.d))}" placeholder="D" title="Диаметр"
                         onchange="RecognizeUI.set(${n},'d',this.value)">
                  <input class="rec-f rec-f-s" value="${esc(cell(r.thread))}" placeholder="резьба" title="Резьба"
                         onchange="RecognizeUI.set(${n},'thread',this.value)">
                </div>
                <div class="rec-tgroup">${tbtns}</div></td>
              <td><input class="rec-f rec-f-s" value="${esc(cell(r.qty))}"
                         onchange="RecognizeUI.set(${n},'qty',this.value)">
                  ${r.qtyExtra ? `<span class="rec-art">+${r.qtyExtra}</span>` : ''}
                  ${r._packNote ? `<div class="rec-art">${esc(r._packNote)}</div>` : ''}
                  ${r._coilNote ? `<div class="rec-art">${esc(r._coilNote)}</div>` : ''}</td>
              <td>${match}</td>
              <td class="rec-money">${m
                ? `<b>${Math.round(this.ourUnitPrice(r) * qty).toLocaleString('ru-RU')} ₽</b>
                   <div class="rec-art">${(Math.round(this.ourUnitPrice(r) * 100) / 100).toLocaleString('ru-RU')} ₽/шт</div>`
                : (docP ? `<span class="rec-art">${Math.round(docP * qty).toLocaleString('ru-RU')} ₽<br>по документу</span>` : '—')}</td>
              <td>
                <select class="rec-f${r._sectionSure === false ? ' rec-guess' : ''}"
                        onchange="RecognizeUI.set(${n},'section',this.value)">
                  ${(RecognizeMatch.SECTIONS || []).map(s =>
                    `<option value="${esc(s)}" ${r.section === s ? 'selected' : ''}>${esc(s)}</option>`
                  ).join('')}
                </select>
                ${r._sectionSure === false ? '<div class="rec-art">раздел под вопросом</div>' : ''}
              </td>
              <td class="rec-acts">
                <button onclick="RecognizeUI.search(${n})" title="Найти в каталоге или выбрать вариант">🔍</button>
                <button onclick="RecognizeUI.del(${n})" title="Удалить строку">✕</button>
              </td></tr>`;
        }).join('');

        
        
        const skipRows = this._onlyBad ? '' : (this._skipped || []).map(s =>
            `<tr class="rec-skip"><td></td><td class="rec-raw">${esc(s.raw)}</td>
             <td colspan="6">${esc(s.reason || 'вычеркнуто')}</td></tr>`).join('');

        const found = this._rows.filter(r => r._m);
        
        
        const works = this._rows.filter(r => this.looksLikeWork(r));
        const eqTotal = this._rows.length - works.length;
        
        
        const sum = this._rows.reduce((s, r) => {
            const q = (r.qty || 0) + (r.qtyExtra || 0);
            if (r._m) return s + this.ourUnitPrice(r) * q;
            return s + (this.docPricesOn() ? this.docPrice(r) * q : 0);
        }, 0);
        const noQty = this._rows.filter(r => !((r.qty || 0) + (r.qtyExtra || 0))).length;
        const selN = this._rows.filter(r => r._sel).length;
        
        
        const badN = this._rows.filter(r => this.isProblem(r)).length;

        
        
        
        if (this._tab === 'works' && (works.length || this.missingWorks(works).length)) {
            this.renderWorksPane(works, sum); return;
        }
        if (!works.length && !this.missingWorks(works).length) this._tab = 'eq';

        document.getElementById('rec_body').innerHTML = `
          ${this.renderTabs(eqTotal, works)}
          ${this.renderStatusCard(found.length, eqTotal, works, noQty, badN)}
          ${this.renderControls(found.length, eqTotal, works, noQty, badN)}
          ${this.renderSelectionBar(selN)}
          <div class="rec-tablewrap">
            <table class="rec-table rec-rev-table">
              <colgroup><col style="width:30px"><col style="width:200px"><col style="width:150px">
                <col style="width:62px"><col><col style="width:104px">
                <col style="width:170px"><col style="width:62px"></colgroup>
              <thead><tr>
                <th><input type="checkbox" ${this.allSelected() ? 'checked' : ''}
                           title="Выделить все строки / снять выделение"
                           onchange="RecognizeUI.selAll(this.checked)"></th>
                <th>Как написано</th><th>Параметры</th><th>Кол.</th>
                <th>Подобрано в каталоге</th><th>Сумма</th>
                <th>Раздел сметы</th><th></th>
              </tr></thead>
              <tbody>${rows}${skipRows}${
            (this._onlyBad && !badN) ? `<tr><td colspan="8" class="rec-allclear">
                 ✓ Проблемных строк не осталось — можно переносить смету.
                 <button class="rec-btn-g" onclick="RecognizeUI.toggleOnlyBad(false)">Показать все</button>
               </td></tr>` : ''}</tbody>
            </table>
          </div>
          ${this.renderMissAnalysis()}
          ${this.renderSuggestions()}
          ${RecognizeUI.trialNote()}<div class="rec-foot">
            <div class="rec-total">Итого: <b>${Math.round(sum).toLocaleString('ru-RU')} ₽</b></div>
            <button class="calc-dialog-btn calc-dialog-btn-cancel" onclick="RecognizeUI.apply('new')">${RecognizeUI.trialLock()}Создать новую смету</button>
            <button class="calc-dialog-btn calc-dialog-btn-confirm" onclick="RecognizeUI.apply('add')">${RecognizeUI.trialLock()}Добавить в текущую смету</button>
          </div>`;
    },

    
    
    

     
 
 
 
 
 
 
 
 
    compareTotals() {
        const brand = this._cmpBrand === 'rommer' ? 'rommer' : 'stout';
        
        
        
        const t = { eqTheir: 0, eqOur: 0, eqOut: 0, eqDoc: 0, wTheir: 0, wOur: 0, wOut: 0 };

        const works = this._rows.filter(r => this.looksLikeWork(r));
        if (works.length) this.prepareWorks(works);

        for (const r of this._rows) {
            const qty = this.docQty(r);
            const dp = this.docPrice(r);

            if (this.looksLikeWork(r)) {
                if (r._rolledInto) continue;      
                const roll = r._roll
                    ? r._roll.rows.reduce((s, x) => s + this.docPrice(x) * this.docQty(x), 0) : 0;
                const their = dp * qty + roll;
                const ours = this.workPriceOf(r._w) * qty;
                if (this.workComparable(r) && their > 0 && ours > 0) {
                    t.wTheir += their; t.wOur += ours;
                } else {
                    t.wOut += their;
                }
                continue;
            }

            const m = r._m;
            const bi = m ? ((r._analogBase && r._analogBase.item) || m.item) : null;
            const op = bi ? this.ourUnitPriceOf(bi, r) : 0;
            const ra = (bi && (!r._locked || r._fromMem)) ? this.pairFor(r, bi, this._analogOn ? !!this._analogAny : true) : null;
            const bp = brand === 'rommer' ? (ra ? (this.ourUnitPriceOf(ra.item, r) || op) : op) : op;
            if (dp > 0 && op > 0 && qty > 0 && !r._priceAlarm) {
                t.eqTheir += dp * qty; t.eqOur += bp * qty;
            } else if (!m && dp > 0 && qty > 0 && this.docPricesOn()) {
                 
 
 
 
 
 
 
 
 
 
                t.eqTheir += dp * qty; t.eqOur += dp * qty; t.eqDoc += dp * qty;
            } else {
                t.eqOut += dp * qty;
            }
        }

        t.their = t.eqTheir + t.wTheir;
        t.our = t.eqOur + t.wOur;
        t.out = t.eqOut + t.wOut;
        t.delta = t.our - t.their;
        
        
        t.pct = t.their > 0 ? (t.delta / t.their) * 100 : 0;
        t.brand = brand;
        return t;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
    renderStatusCard(foundN, eqTotal, works, noQty, badN) {
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const money = n => Math.round(n || 0).toLocaleString('ru-RU') + ' ₽';
        let head = '';
        if (foundN !== null) {
            let code = 0, analog = 0, manual = 0;
            for (const r of this._rows) {
                const m = r._m;
                if (!m) continue;
                if (r._locked) manual++;
                else if (m.byArticle) code++;
                else if (m.analog) analog++;
            }
            const none = eqTotal - foundN;
            const chip = (cls, t, title) => `<span class="rec-chip ${cls}"${title ? ` title="${esc(title)}"` : ''}>${t}</span>`;
            const chips = [
                code ? chip('ok', `по коду ${code}`) : '',
                manual ? chip('', `вручную ${manual}`) : '',
                analog ? chip('warn', `аналогов ${analog} — проверьте`, 'Подобраны по смыслу, а не по артикулу: сверьте размер, резьбу и исполнение') : '',
                none > 0 ? chip('bad', `без пары ${none}`) : '',
                badN ? chip('bad', `требуют решения ${badN}`) : '',
                noQty ? chip('bad', `без количества ${noQty}`) : '',
                this._deep ? chip('', `углублённо ${this._deep}`) : '',
                this.noRommerPair().length ? chip('warn', `остались STOUT ${this.noRommerPair().length} — пары ROMMER нет`,
                    'У этих позиций нет ROMMER-аналога в каталоге и прайсе: ' + this.noRommerPair().map(r => r._m.item.name).join('; ')) : '',
            ].filter(Boolean).join('');
            const secs = Math.round((this._elapsed || 0) / 1000);
            const min = Math.round(foundN * 40 / 60);
            const time = (foundN && min >= 3)
                ? `<span class="rec-status-time" title="Руками: поиск в прайсе, артикул, цена и количество — по 40 секунд на позицию">${secs ? `за ${this.fmtElapsed(secs)} · ` : ''}руками ~${this.handTime(min)}${this.apiNote()}</span>` : '';
            const bad = badN || none > 0;
            head = `<div class="rec-status-head">
                <span class="rec-status-ico ${bad ? 'warn' : 'ok'}">${bad ? '!' : '✓'}</span>
                <b>Подобрано ${foundN} из ${eqTotal}</b>
                <span class="rec-chips">${chips}</span>
                ${time}
              </div>`;
        }

        let totals = '';
        if (this.hasDocPrices()) {
            const t = this.compareTotals();
            if (t.their > 0) {
                const d = t.delta === 0 ? 'разницы нет'
                    : `${t.delta > 0 ? '+' : '−'}${money(Math.abs(t.delta))} (${t.delta > 0 ? '+' : ''}${this.fmtPct(t.pct)}%)`;
                const sub = `оборудование ${money(t.eqTheir)} / ${money(t.eqOur)} · работы ${money(t.wTheir)} / ${money(t.wOur)}${
                    t.eqDoc > 0 ? ` · по ценам документа ${money(t.eqDoc)}` : ''}${t.out > 0 ? ` · вне сравнения ${money(t.out)}` : ''}`;
                totals = `<div class="rec-status-totals" title="${esc(sub)}">
                    <span class="rec-lbl">По документу</span> <b>${money(t.their)}</b>
                    <span class="rec-arrow">→</span>
                    <span class="rec-lbl">У нас · ${t.brand === 'rommer' ? 'ROMMER' : 'STOUT'}</span> <b>${money(t.our)}</b>
                    <span class="rec-delta ${t.delta > 0 ? 'up' : t.delta < 0 ? 'down' : ''}">${d}</span>
                    <span class="rec-status-sub">${esc(sub)}</span>
                  </div>`;
            }
        }

        
        const tc = this.totalCheckView();
        const notes = [];
        if (tc && tc.cls !== 'ok') notes.push({ cls: tc.cls, icon: tc.icon, head: tc.head, sub: tc.sub });
        if (tc && tc.cls === 'ok') notes.push({ cls: 'ok', icon: '✓', head: tc.head, sub: tc.sub });
        if (this._parseWarning) notes.push({ cls: 'warn', icon: '!', head: 'Замечание по разбору', sub: esc(this._parseWarning) + ' Проверьте, все ли строки сметы на месте.' });
        const warn = notes.map(n => `<details class="rec-note ${n.cls}"${this._noteOpen ? ' open' : ''}>
            <summary><span class="rec-note-ico">${n.icon}</span><span class="rec-note-head">${n.head}</span></summary>
            <div class="rec-note-sub">${n.sub}</div></details>`).join('');

        return `<div class="rec-status">${head}${totals}${warn}</div>`;
    },

     
    renderTotalsStrip() {
        if (!this.hasDocPrices()) return '';
        const t = this.compareTotals();
        if (t.their <= 0) return '';
        const money = n => Math.round(n || 0).toLocaleString('ru-RU') + ' ₽';
        const part = (a, b) => `${money(a)} / ${money(b)}`;

        return `<div class="rec-grand${t.delta > 0 ? ' up' : t.delta < 0 ? ' down' : ''}">
            <div class="rec-grand-main">
              <span class="rec-grand-lbl">По документу</span>
              <b>${money(t.their)}</b>
              <span class="rec-grand-arrow">→</span>
              <span class="rec-grand-lbl">У нас · ${t.brand === 'rommer' ? 'ROMMER' : 'STOUT'}</span>
              <b>${money(t.our)}</b>
              <span class="rec-grand-delta">${t.delta === 0 ? 'разницы нет'
                : `${t.delta > 0 ? '+' : '−'}${money(Math.abs(t.delta))} (${t.delta > 0 ? '+' : ''}${this.fmtPct(t.pct)}%)`}</span>
            </div>
            <div class="rec-grand-sub">
              оборудование ${part(t.eqTheir, t.eqOur)} · работы ${part(t.wTheir, t.wOur)}${
            t.eqDoc > 0 ? ` · из них по ценам документа ${money(t.eqDoc)}` : ''}${
            t.out > 0 ? ` · вне сравнения ${money(t.out)}` : ''}
            </div>
          </div>`;
    },

     
 
 
 
 
 
 
 
 
    renderControls(foundN, eqTotal, works, noQty, badN) {
        
        
        const undo = this._undo.length
            ? `<button class="rec-btn-g" title="Отменить последнее изменение"
                       onclick="RecognizeUI.undo()">↶</button>` : '';

        
        
        
        const memN = this.memCount();
        const more = `<details class="rec-more">
            <summary class="rec-btn-g" title="Ещё">⋯</summary>
            <div class="rec-more-pop">
              ${memN ? `<button onclick="RecognizeUI.memAsk()" title="Артикулы, выбранные вами вручную на прошлых сметах">🧠 Мои замены: ${memN}</button>` : ''}
              <button onclick="RecognizeUI.resetAll()" title="Очистить разбор и загрузить другую смету">✕ Сбросить распознавание</button>
            </div></details>`;

        return `<div class="rec-bar">
            <div class="rec-bar-left">
              ${this.renderSystemSelect()}
              ${this.renderBrandSwitch()}
              ${this.renderBadFilter(badN || 0)}
              ${this.renderDocPriceButton()}
            </div>
            <div class="rec-bar-right">
              ${this.renderRetryButton()}${undo}${this.renderCompareButton()}${more}
            </div>
            ${this.renderCoilBar()}
          </div>`;
    },

     
 
 
 
 
 
 
    renderBrandSwitch() {
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.rommerAlt) return '';
        let pairs = 0;
        for (const r of this._rows) {
            const m = r._m;
            if (!m || !m.item) continue;
            const base = (r._analogBase && r._analogBase.item) || m.item;
            if (this.pairFor(r, base, true)) pairs++;
        }
        if (!pairs && !this._analogOn) return '';
        const on = !!this._analogOn;
        return `<span class="rec-seg" title="Бренд сметы: ROMMER подставляется там, где у позиции есть пара (${pairs} поз.)">
            <button class="${on ? '' : 'on'}" onclick="RecognizeUI.setBrand('stout')">STOUT</button>
            <button class="${on ? 'on' : ''}" onclick="RecognizeUI.setBrand('rommer')">ROMMER <em>${pairs}</em></button>
          </span>`;
    },

     
    setBrand(brand) {
        const want = brand === 'rommer';
        if (want === !!this._analogOn) return;
        this.snap();
        if (this._analogOn) this.revertAnalog();
        if (want) this.applyAnalog(true);
        this._cmpBrand = want ? 'rommer' : 'stout';
        this.renderReview();
    },

     
    renderSelectionBar(selN) {
        if (!selN) return '';
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        return `<div class="rec-selbar">
            <span class="rec-selbar-n">Выбрано ${selN}</span>
            <button class="rec-btn-g" onclick="RecognizeUI.searchSelected()"
                    title="Выбрать один артикул и поставить его всем отмеченным строкам">🔍 Подобрать всем</button>
            <button class="rec-btn-g" onclick="RecognizeUI.delSel()">Удалить</button>
            <select class="rec-btn-g"
                    onchange="RecognizeUI.moveSel(this.value); this.selectedIndex=0;">
              <option value="">Перенести в раздел…</option>
              ${(typeof RecognizeMatch !== 'undefined' ? (RecognizeMatch.SECTIONS || []) : []).map(s =>
                `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
            </select>
            <span class="rec-tb-right">
              <button class="rec-btn-g" onclick="RecognizeUI.selAll(false)">Снять выделение</button>
            </span>
          </div>`;
    },

     
 
 
 
 
 
 
 
    renderTabs(eqTotal, works) {
        
        
        if (typeof app.canUseWorks === 'function' && !app.canUseWorks()) return '';
        const miss = this.missingWorks(works);
        if (!works.length && !miss.length) return '';
        const wSum = works.reduce((s, r) => s + this.docPrice(r) * this.docQty(r), 0);
        const on = this._tab === 'works';
        const n = works.length || miss.length;
        return `<div class="rec-tabs">
            <button class="rec-tab${on ? '' : ' on'}" onclick="RecognizeUI.tab('eq')">
              Оборудование <em>${eqTotal}</em></button>
            <button class="rec-tab${on ? ' on' : ''}" onclick="RecognizeUI.tab('works')">
              Монтажные работы <em>${n}</em>${
            works.length ? (wSum > 0 ? ` <i>${Math.round(wSum).toLocaleString('ru-RU')} ₽</i>` : '')
                : ' <i>по оборудованию</i>'}</button>
          </div>`;
    },

    tab(t) {
        this._tab = t;
        this.renderReview();
    },

     
    ourWorkPricesOn() {
        return this._useOurWorkPrices !== false;
    },

    toggleOurWorkPrices(on) {
        this._useOurWorkPrices = !!on;
        this.renderReview();
    },

     
    setWork(n, name) {
        this.snap();
        const row = this._rows[n];
        if (!row) return;
        if (!name) {
            row._w = null;
            row._wLocked = true;          
        } else {
            const w = this.ourWorks().find(x => x.name === name);
            row._w = w ? { work: w, extra: [], score: 1 } : null;
            row._wLocked = true;
        }
        this.renderReview();
    },

     
 
 
 
 
 
 
 
    WORK_HINTS: [
        
        { re: /кот[её]л/i, not: /обвязк|коллектор|автоматик|контроллер|термостат|дымоход|стабилизатор|фильтр|бак|насос/i,
          sub: /газов/i, work: 'Монтаж газового котла' },
        { re: /кот[её]л/i, not: /газов|обвязк|коллектор|автоматик|контроллер|термостат|дымоход|стабилизатор|фильтр|бак|насос/i,
          work: 'Mонтаж электрического котла' },
        { re: /дымоход|коаксиал/i, work: 'Монтаж коаксиального дымохода' },
        { re: /стабилизатор напряж/i, work: 'Монтаж стабилизатора напряжения' },
        
        
        
        
        
        { re: /бойлер|водонагреват/i, not: /насос|кран|американк|клапан|гильз/i,
          work: 'Монтаж водонагревателя / бойлера' },
        { re: /бойлер\s*косвенн|косвенн[а-яё]*\s*нагрев/i, qty: 'one',
          work: 'Подключение бойлера косвенного нагрева (монтаж гидравлики)' },
        { re: /расширительн[а-яё]*\s*бак|гидроаккумулятор|мембранн[а-яё]*\s*бак/i,
          work: 'Установка расширительного бака водоснабжения' },

        
        { re: /гидрострелк|гидравлическ[а-яё]*\s*стрелк/i, work: 'Монтаж гидравлической стрелки' },
        { re: /насосн[а-яё]*\s*групп/i, work: 'Монтаж насосной группы' },
        { re: /насос\s*циркуляционн|циркуляционн[а-яё]*\s*насос/i,
          not: /рециркуляц|гвс|групп|скважин|блок управлени/i, work: 'Установка насоса' },
        { re: /насос\s*гвс|рециркуляц/i, not: /точк|труб/i,
          work: 'Монтаж циркуляционного насоса рециркуляции ГВС' },
        { re: /распределительн[а-яё]*\s*коллектор\s*котельн|коллекторн[а-яё]*\s*балк/i,
          work: 'Монтаж распределительного коллектора котельной' },

        
        
        
        
        { re: /радиатор/i, not: /коллектор|трубк|кронштейн|шкаф|термоголов|узел|переходник|заглушк|футорк|пробк|клапан|кран|уплотнен/i,
          work: 'Монтаж радиатора отопления' },
        { re: /конвектор/i, work: 'Монтаж внутрипольного конвектора' },
        { re: /полотенцесушител/i, work: 'Монтаж водяного полотенцесушителя с обвязкой' },
        { re: /коллектор\s*радиаторн|радиаторн[а-яё]*\s*коллектор/i, qty: 'pairs',
          work: 'Установка коллектора для радиаторов' },
        { re: /шкаф\s*(распределительн|коллекторн)|шрн|шрв/i,
          work: 'Монтаж и обвязка распределительных шкафов' },

        
        
        
        
        { re: /подложк|мат[ыи]?\s*(для\s*)?(т[её]пл|тп(?![а-яё]))|теплоизоляционн[а-яё]*\s*мат/i, qty: 'area',
          work: 'Монтаж труб водяного тёплого пола' },
        { re: /подложк|мат[ыи]?\s*(для\s*)?(т[её]пл|тп(?![а-яё]))|теплоизоляционн[а-яё]*\s*мат/i, qty: 'area',
          work: 'Монтаж утеплителя для укладки ТП' },
        { re: /коллектор.*(т[её]пл[а-яё]*\s*пол|тп(?![а-яё]))|(т[её]пл[а-яё]*\s*пол).*коллектор/i, qty: 'pairs',
          work: 'Установка и подключение коллектора теплого пола' },
        { re: /скоб[аы]\s*якорн|такер|подложк|коллектор.*т[её]пл[а-яё]*\s*пол/i, qty: 'one',
          work: 'Опрессовка систем водяного тёплого пола' },

        
        { re: /сервопривод/i, work: 'Монтаж сервоприводов' },
        { re: /термостат/i, not: /бойлер|водонагреват|с\s*термостатом/i, work: 'Монтаж термостатов' },
        { re: /коммутационн[а-яё]*\s*блок|блок\s*управлени[а-яё]*\s*(смесительн|контур)|контроллер/i,
          not: /насос/i, qty: 'one', work: 'Монтаж коммутационного блока' },

        
        { re: /скважинн[а-яё]*\s*насос|погружн[а-яё]*\s*насос|блок\s*управлени[а-яё]*\s*насос|sirio/i,
          qty: 'one', work: 'Монтаж скважинного насоса (опуск, оголовок, автоматика)' },

        
        { re: /big\s*blue|корпус\s+(для\s+)?(картриджн[а-яё]*\s+)?фильтр|колб[аы]\s+фильтр/i, qty: 'one',
          work: 'Монтаж системы фильтрации Big Blue (колбы + картриджи)' },
        { re: /незамерзающ|уличн[а-яё]*\s*кран/i, work: 'Монтаж незамерзающего уличного крана' },

        
        { re: /водорозетк/i, work: 'Точка присоединения ХВС (монтаж трубопроводов, водорозетки)' },
        { re: /коллектор\s*никелированн|коллектор.*водоснабж|коллектор\s*1["»].*вых/i,
          not: /радиаторн|т[её]пл/i, work: 'Установка и подключение коллектора системы водоснабжения' },

        
        
        
        { re: /трап|сифон|унитаз|инсталляц|раковин|умывальник|мойк|ванн[аы](?![а-яё])|душев/i,
          not: /трапец/i, work: 'Монтаж труб канализации (без метража)' },
        { re: /инсталляц|унитаз/i, work: 'Монтаж инсталляции унитаза' },
    ],

     
 
 
 
 
 
 
 
    hintQty(hits, mode) {
        if (mode === 'one') return 1;
        if (mode === 'area') {
            let a = 0;
            for (const r of hits) {
                const src = ((r._m && r._m.item && r._m.item.name) || '') + ' ' + (r.raw || '');
                const m = src.match(/(\d+(?:[.,]\d+)?)\s*м\s*(?:²|2|кв)/i);
                if (m) a += parseFloat(m[1].replace(',', '.')) * (this.docQty(r) || 1);
            }
            return Math.round(a);
        }
        const sum = hits.reduce((s, r) => s + this.docQty(r), 0) || hits.length;
        if (mode === 'pairs') return Math.max(1, Math.ceil(sum / 2));
        return sum;
    },

     
    hintText(r) {
        return (r.raw || '') + ' ' + ((r._m && r._m.item && r._m.item.name) || '');
    },

    missingWorks(works) {
        const have = new Set((works || []).filter(r => r._w).map(r => r._w.work.name));
        const eq = this._rows.filter(r => !this.looksLikeWork(r) && this.docQty(r) > 0);
        const out = [];
        for (const h of this.WORK_HINTS) {
            if (have.has(h.work) || out.some(o => o.work.name === h.work)) continue;
            const hit = eq.filter(r => {
                const t = this.hintText(r);
                if (!h.re.test(t)) return false;
                if (h.not && h.not.test(t)) return false;
                if (h.sub && !h.sub.test(t)) return false;
                return true;
            });
            if (!hit.length) continue;
            const w = this.ourWorks().find(x => x.name === h.work);
            if (!w) continue;
            const qty = this.hintQty(hit, h.qty);
            if (!(qty > 0)) continue;   
            out.push({ work: w, qty, why: hit.length + (hit.length === 1 ? ' позиция' : ' позиций') });
        }
        return out;
    },

     
    missingWorksOn(works) {
        return this.missingWorks(works).filter(m => !(this._missOff || {})[m.work.name]);
    },

    toggleMiss(name, on) {
        if (!this._missOff) this._missOff = {};
        if (on) delete this._missOff[name]; else this._missOff[name] = true;
        this.renderReview();
    },

    renderWorksPane(works, eqSum) {
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const money = n => Math.round(n || 0).toLocaleString('ru-RU') + ' ₽';

        
        this._ourWorks = null;

        this.prepareWorks(works);

        let theirCmp = 0, ourCmp = 0, theirAll = 0, ourAll = 0;
        let matched = 0, rolled = 0, flagged = 0, cmpN = 0;

        const groups = {};
        for (const w of this.ourWorks()) (groups[w.group] = groups[w.group] || []).push(w);
        const options = sel => Object.keys(groups).map(g =>
            `<optgroup label="${esc(g)}">${groups[g].map(w =>
                `<option value="${esc(w.name)}" ${w.name === sel ? 'selected' : ''}>${
                    esc(w.name)} · ${Math.round(w.price)} ₽/${esc(w.unit)}</option>`).join('')}</optgroup>`).join('');

        const rows = works.map(r => {
            const n = this._rows.indexOf(r);
            const qty = this.docQty(r);
            const dp = this.docPrice(r);
            const dSum = dp * qty;
            const w = r._w && r._w.work;
            const extra = (r._w && r._w.extra) || [];
            const op = this.workPriceOf(r._w);
            const oSum = op * qty;

            theirAll += dSum;

            
            
            if (r._rolledInto) {
                rolled++;
                return `<tr class="rec-rolled">
                  <td class="rec-raw">${esc(r.raw)}</td>
                  <td>${qty || '—'} ${esc(r.unit || 'шт')}</td>
                  <td>${dp > 0 ? money(dp) : '—'}</td>
                  <td><b>${dSum > 0 ? money(dSum) : '—'}</b></td>
                  <td colspan="4"><span class="rec-art">учтено в строке
                    «${esc(r._rolledInto.raw)}» — там наша расценка включает и это</span>
                    <button class="rec-btn-g" style="margin-left:8px"
                            onclick="RecognizeUI.unroll('${esc(r._rolledInto._w.work.name).replace(/'/g, "\\'")}')">Считать отдельно</button>
                  </td></tr>`;
            }

            
            const rollSum = r._roll ? r._roll.rows.reduce((s, x) => s + this.docPrice(x) * this.docQty(x), 0) : 0;
            const dSumAll = dSum + rollSum;

            
            
            
            const ok = this.workComparable(r);
            ourAll += ok ? oSum : dSum;
            if (w) matched++;
            if (w && !ok) flagged++;
            if (ok) { theirCmp += dSumAll; ourCmp += oSum; cmpN++; }

            let diff = '<span class="rec-cmp-eq">—</span>';
            if (ok && dSumAll > 0 && qty > 0) {
                const pct = ((oSum - dSumAll) / dSumAll) * 100;
                diff = pct > 0 ? `<span class="rec-cmp-up">+${this.fmtPct(pct)}%</span>`
                    : pct < 0 ? `<span class="rec-cmp-down">${this.fmtPct(pct)}%</span>`
                        : '<span class="rec-cmp-eq">0%</span>';
            } else if (w) {
                diff = '<span class="rec-cmp-up" title="Не участвует в итогах">✕</span>';
            }

            return `<tr class="${w ? (ok ? '' : 'rec-pricebad') : 'rec-nomatch'}">
              <td class="rec-raw">${esc(r.raw)}${r._roll
                ? `<div class="rec-art">+ ${r._roll.rows.map(x => esc(x.raw)).join('; ')}
                     <br>свёрнуто в одну нашу расценку: ${esc(r._roll.note)}</div>` : ''}</td>
              <td><input class="rec-f rec-f-s" value="${qty || ''}"
                         onchange="RecognizeUI.set(${n},'qty',this.value)"> ${esc(r.unit || 'шт')}</td>
              <td>${dp > 0 ? money(dp) : '—'}</td>
              <td><b>${dSumAll > 0 ? money(dSumAll) : '—'}</b>${r._roll
                ? `<div class="rec-art">в т.ч. ${money(rollSum)} со свёрнутых</div>` : ''}</td>
              <td>
                <select class="rec-f" onchange="RecognizeUI.setWork(${n}, this.value)">
                  <option value="">— нет в нашем прайсе —</option>
                  ${options(w ? w.name : null)}
                </select>
                ${extra.map(x => `<div class="rec-art">+ ${esc(x.name)} · ${
                    Math.round(x.price)} ₽/${esc(x.unit)} — их строка включает и это</div>`).join('')}
                ${r._wUnitBad ? `<div class="rec-pricebad-note">Единицы разные: у них
                    «${esc(r.unit || 'шт')}», у нас «${esc(r._wUnitBad)}» — перемножать нельзя.
                    Строка идёт со своей ценой и в сравнение не входит. Если объём тот же,
                    по нашему прайсу это <b>${money(oSum)}</b> — выберите расценку в списке
                    вручную, и строка вернётся в сравнение.</div>` : ''}
                ${r._wAlarm ? `<div class="rec-pricebad-note">Расценка расходится ${
                    r._wAlarm > 0 ? `в ${r._wAlarm} раз в нашу сторону` : `в ${-r._wAlarm} раз в их сторону`
                } — скорее всего сопоставлено не то. В итоги не идёт.</div>` : ''}
                ${w && !r._wLocked && !r._w.byAlias
                    ? '<div class="rec-art">похоже по названию — сверьте</div>' : ''}
                ${w && r._wLocked ? '<div class="rec-art">выбрано вручную</div>' : ''}
              </td>
              <td>${w ? money(op) + '<div class="rec-art">за ' + esc(w.unit) + '</div>' : '—'}</td>
              <td><b>${w ? money(oSum) : '—'}</b></td>
              <td>${diff}</td></tr>`;
        }).join('');

        const delta = ourCmp - theirCmp;
        const pct = theirCmp > 0 ? (delta / theirCmp) * 100 : 0;
        
        const outN = works.length - rolled - (matched - flagged);

        const miss = this.missingWorks(works);
        const missOff = this._missOff || {};
        const missOn = miss.filter(m => !missOff[m.work.name]);
        const missSum = missOn.reduce((s, m) => s + m.work.price * m.qty, 0);

        document.getElementById('rec_body').innerHTML = `
          ${this.renderTabs(this._rows.length - works.length, works)}
          ${this.renderStatusCard(null)}
          <div class="rec-toolbar">
            <button class="rec-btn-g" onclick="RecognizeUI.undo()" ${this._undo.length ? '' : 'disabled'}>↶ Отменить</button>
            <span class="rec-status">${works.length
                ? `Сопоставлено с нашим прайсом ${matched} из ${works.length}${
                    rolled ? ` · ${rolled} свёрнуто в наши точки` : ''}${
                    flagged ? ` · ${flagged} отложено: единицы или цена не сходятся` : ''}${
                    works.length - matched - rolled > 0
                        ? ` · ${works.length - matched - rolled} уедут своей строкой с ценой из документа` : ''}`
                : `Строк монтажа в документе нет · работ по составу оборудования: ${missOn.length} из ${miss.length}`
            }</span>
            ${Object.keys(this._rollOff || {}).filter(k => this._rollOff[k]).map(k =>
                `<button class="rec-btn-g" onclick="RecognizeUI.reroll('${esc(k).replace(/'/g, "\\'")}')">↩ Вернуть свёртку</button>`).join('')}
            ${works.length ? `<span class="rec-tb-right">
              <label class="rec-switch${this.ourWorkPricesOn() ? ' on' : ''}"
                     title="Чем считать работы в смете: нашим прайсом монтажа или ценами из чужого документа">
                <input type="checkbox" ${this.ourWorkPricesOn() ? 'checked' : ''}
                       onchange="RecognizeUI.toggleOurWorkPrices(this.checked)">
                <span class="rec-switch-track"><span class="rec-switch-knob"></span></span>
                <span class="rec-switch-text">В смету — наши расценки</span>
              </label>
            </span>` : ''}
          </div>

          ${!works.length ? '' : `<div class="rec-cmp-sum">
            <div class="rec-cmp-item">
              <div class="rec-cmp-val">${money(theirCmp)}</div>
              <div class="rec-cmp-lbl">По документу<br><span>${cmpN} ${
                this.plural(cmpN, 'работа', 'работы', 'работ')}, которые можно сравнить</span></div>
            </div>
            <div class="rec-cmp-item">
              <div class="rec-cmp-val">${money(ourCmp)}</div>
              <div class="rec-cmp-lbl">Те же ${cmpN} ${
                this.plural(cmpN, 'работа', 'работы', 'работ')}<br><span>по нашему прайсу</span></div>
            </div>
            ${delta === 0 ? `<div class="rec-cmp-item"><div class="rec-cmp-val">0 ₽</div>
                 <div class="rec-cmp-lbl">Разницы нет<br><span>по этим ${cmpN} ${
                    this.plural(cmpN, 'работе', 'работам', 'работам')}</span></div></div>`
                : `<div class="rec-cmp-item">
                 <div class="rec-cmp-val ${delta > 0 ? 'up' : 'down'}">${
                    delta > 0 ? '+' : '−'}${money(Math.abs(delta))} (${delta > 0 ? '+' : ''}${this.fmtPct(pct)}%)</div>
                 <div class="rec-cmp-lbl">${delta > 0 ? 'У нас дороже' : 'У нас дешевле'}<br><span>только по этим ${
                    cmpN} ${this.plural(cmpN, 'работе', 'работам', 'работам')}</span></div></div>`}
          </div>`}

          ${!works.length ? '' : `<div class="rec-cmp-note">
            <b>Как это считается.</b> Всего работ в документе ${works.length - rolled} на
            ${money(theirAll)}. Из них ${cmpN} ${this.plural(cmpN, 'работа', 'работы', 'работ')}
            на ${money(theirCmp)} ${this.plural(cmpN, 'сопоставлена', 'сопоставлены', 'сопоставлены')}
            с нашим прайсом — только они и участвуют в проценте.${outN > 0 ? `
            Остальные ${outN} ${this.plural(outN, 'работа', 'работы', 'работ')} на
            ${money(theirAll - theirCmp)} <b>в сравнение не идут</b>: нашей расценки для них нет
            либо единицы не сходятся. В смету они уедут своей строкой с ценой из документа.` : ''}
            ${outN > 0 ? `<br>Укрупнённые формулировки вроде «монтаж котельной под ключ» на одну
            нашу работу не ложатся: у нас та же работа разложена на котёл, обвязку, опрессовку и
            пусконаладку — сравнивать их построчно значит сравнивать разное.` : ''}
          </div>`}

          ${miss.length ? `<div class="rec-missing">
            <div class="rec-missing-hd">${works.length
                ? `В документе не нашлось ${miss.length === 1
                    ? 'работы, которая следует' : 'работ, которые следуют'} из состава оборудования`
                : `Работ в документе нет — вот что следует из состава оборудования`} —
              на ${money(missSum)} по нашему прайсу</div>
            <table class="rec-table">
              <tbody>${miss.map(m => `<tr${missOff[m.work.name] ? ' class="rec-skip"' : ''}>
                <td style="width:34px"><input type="checkbox" ${missOff[m.work.name] ? '' : 'checked'}
                    onchange="RecognizeUI.toggleMiss('${esc(m.work.name).replace(/'/g, "\\'")}', this.checked)"></td>
                <td>${esc(m.work.name)}<div class="rec-art">в оборудовании: ${esc(m.why)}</div></td>
                <td style="width:110px">${m.qty} ${esc(m.work.unit)}</td>
                <td style="width:110px">${money(m.work.price)}</td>
                <td style="width:110px"><b>${money(m.work.price * m.qty)}</b></td>
              </tr>`).join('')}</tbody>
            </table>
            <div class="rec-art" style="padding:8px 12px 0;">Отмеченные строки уедут в смету нашей
              расценкой. Количество здесь — прикидка по документу: калькулятор не знает ни площади
              дома, ни числа точек, поэтому проверьте цифры и снимите лишнее.</div>
          </div>` : ''}

          ${!works.length ? '' : `<div class="rec-tablewrap">
            <table class="rec-table rec-works-table">
              <colgroup><col><col style="width:110px"><col style="width:86px"><col style="width:96px">
                <col style="width:300px"><col style="width:96px"><col style="width:96px">
                <col style="width:74px"></colgroup>
              <thead><tr>
                <th>Работа из документа</th><th>Кол.</th><th>Их цена</th><th>Их сумма</th>
                <th>Наша расценка</th><th>Наша цена</th><th>Наша сумма</th><th>Разница</th>
              </tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>`}
          ${RecognizeUI.trialNote()}<div class="rec-foot">
            <div class="rec-total">Работы: <b>${money(
                (this.ourWorkPricesOn() ? ourAll : theirAll) + missSum)}</b>
              <span class="rec-art">оборудование: ${money(eqSum)}</span></div>
            <button class="calc-dialog-btn calc-dialog-btn-cancel" onclick="RecognizeUI.apply('new')">${RecognizeUI.trialLock()}Создать новую смету</button>
            <button class="calc-dialog-btn calc-dialog-btn-confirm" onclick="RecognizeUI.apply('add')">${RecognizeUI.trialLock()}Добавить в текущую смету</button>
          </div>`;
    },

    
    
    

     
 
 
 
 
 
 
 
 
 
 
 
 
    docQty(r) {
        return (Number(r.qty) || 0) + (Number(r.qtyExtra) || 0);
    },

     
    plural(n, one, few, many) {
        const d = Math.abs(n) % 10, h = Math.abs(n) % 100;
        if (d === 1 && h !== 11) return one;
        if (d >= 2 && d <= 4 && (h < 10 || h >= 20)) return few;
        return many;
    },

     
    docPrice(r) {
        const p = Number(r.price);
        if (p > 0) return p;
        const s = Number(r.sum);
        const q = this.docQty(r);
        if (s > 0 && q > 0) return s / q;
        return 0;
    },

    
    
    
    
    
    
    
    
    
    
    
    
    
    

     
 
 
 
 
 
 
    docTotalsOf(parsed) {
        const out = [];
        const push = (sum, label) => {
            const n = this.docNum(sum);
            if (n > 0) out.push({ sum: n, label: String(label || '').slice(0, 60) });
        };
        for (const t of (parsed && parsed.docTotals) || []) {
            if (t) push(t.sum, t.label);
        }
        if (!out.length && parsed) push(parsed.docTotal, parsed.docTotalLabel);
        
        
        if (!out.length && parsed) {
            for (const t of (parsed.sectionTotals || [])) {
                if (t) push(t.sum, 'раздел «' + String(t.section || '').slice(0, 40) + '»');
            }
        }
        return out;
    },

     
 
 
 
 
 
 
    mergeDocTotals(into, more) {
        for (const t of more || []) {
            if (!into.some(x => Math.abs(x.sum - t.sum) < 0.5)) into.push(t);
        }
        return into;
    },

     
    docNum(v) {
        if (typeof v === 'number') return isFinite(v) && v > 0 ? v : 0;
        const s = String(v == null ? '' : v)
            .replace(/[\s ]/g, '').replace(/,/g, '.').replace(/[^\d.]/g, '');
        const n = parseFloat(s);
        return isFinite(n) && n > 0 ? n : 0;
    },

     
 
 
 
 
 
 
 
    fmtPct(p) {
        const v = Math.abs(p) >= 10 ? Math.round(p) : Math.round(p * 10) / 10;
        return v.toLocaleString('ru-RU');
    },

     
    TOTAL_EPS: 0.005,
    NDS_RATE: 0.2,

     
 
 
 
 
 
 
     
 
 
 
 
 
 
 
 
 
 
 
    totalCandidates() {
        const list = (this._docTotals || []).filter(t => t && t.sum > 0);
        if (!list.length) return [];
        const out = list.map(t => ({ sum: t.sum, label: t.label || '', parts: 1 }));
        if (list.length > 1) {
            out.push({
                sum: list.reduce((s, t) => s + t.sum, 0),
                label: list.map(t => t.label).filter(Boolean).join(' + '),
                parts: list.length,
            });
        }
        return out;
    },

    totalCheck() {
        const cands = this.totalCandidates();
        if (!cands.length) return null;

        let sum = 0, priced = 0, blind = 0;
        for (const r of (this._rows || [])) {
            
            
            const s = this.docNum(r.sum) || this.docPrice(r) * this.docQty(r);
            if (s > 0) { sum += s; priced++; } else blind++;
        }
        if (!priced) return null;

        
        
        let best = cands[0];
        for (const c of cands) {
            if (Math.abs(c.sum - sum) < Math.abs(best.sum - sum)) best = c;
        }

        const doc = best.sum;
        const delta = doc - sum;                       
        const pct = Math.abs(delta) / doc;
        const base = {
            doc, sum, delta, pct, blind,
            label: best.label,
            parts: best.parts,
            all: cands.filter(c => c.parts === 1),
        };

        if (pct <= this.TOTAL_EPS) return { ...base, kind: 'ok' };

        
        
        
        if (delta > 0 && Math.abs(doc - sum * (1 + this.NDS_RATE)) / doc <= this.TOTAL_EPS) {
            return { ...base, kind: 'vat' };
        }

        
        
        if (delta > 0 && blind) return { ...base, kind: 'blind' };

        return { ...base, kind: delta > 0 ? 'short' : 'over' };
    },

     
    renderTotalCheck() {
        const v = this.totalCheckView();
        if (!v) return '';
        return `<div class="rec-tcheck ${v.cls}">
            <span class="rec-tcheck-ico">${v.icon}</span>
            <div><b>${v.head}</b><div class="rec-tcheck-sub">${v.sub}</div></div>
          </div>`;
    },

     
    totalCheckView() {
        const t = this.totalCheck();
        if (!t) return null;
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const money = n => Math.round(Math.abs(n) || 0).toLocaleString('ru-RU') + ' ₽';
        const pct = this.fmtPct(t.pct * 100);
        const label = t.label ? ` (${esc(t.label)})` : '';

        
        
        const from = t.parts > 1
            ? `<div>Итогов в документе несколько, сверка идёт по их сумме: ${
                t.all.map(c => `${esc(c.label || 'итог')} ${money(c.sum)}`).join(' + ')}.</div>`
            : '';

        const TEXT = {
            ok: {
                cls: 'ok', icon: '✓',
                head: `Сходится с итогом документа: ${money(t.doc)}${label}`,
                sub: 'Все строки на месте — сумма разобранного совпала с напечатанным итогом.' + from,
            },
            vat: {
                cls: 'ok', icon: '✓',
                head: `Сходится с итогом документа: ${money(t.doc)}${label}`,
                sub: `Строки дают ${money(t.sum)} — итог больше ровно на НДС 20%, значит цены в таблице без налога. Позиции прочитаны все.` + from,
            },
            blind: {
                cls: 'warn', icon: '!',
                head: `Итог документа ${money(t.doc)}${label}, строки таблицы дают ${money(t.sum)}`,
                sub: `Разница ${money(t.delta)} (${pct}%). У ${t.blind} ${
                    this.plural(t.blind, 'строки', 'строк', 'строк')} цена не прочиталась — скорее всего дело в них, но проверьте и то, все ли позиции на месте.` + from,
            },
            short: {
                cls: 'bad', icon: '!',
                head: `Не сходится с итогом документа: не хватает ${money(t.delta)}`,
                sub: `В документе ${money(t.doc)}${label}, строки таблицы дают ${money(t.sum)} — разница ${pct}%. ${this.numberingGapless() ? 'Нумерация позиций идёт без пропусков — вероятно, часть раздела на другом листе или итог раздела включает позиции, которых на этом листе нет: загрузите остальные листы или проверьте итог в оригинале.' : 'Цены есть у всех строк, так что похоже на потерянную позицию: сверьте таблицу с оригиналом и допишите недостающее кнопкой поиска 🔍.'}` + from,
            },
            over: {
                cls: 'bad', icon: '!',
                head: `Не сходится с итогом документа: строки дают на ${money(t.delta)} больше`,
                sub: `В документе ${money(t.doc)}${label}, строки таблицы дают ${money(t.sum)} — разница ${pct}%. Причина может быть в задвоенной на стыке листов строке или в промежуточном итоге, попавшем в список отдельной позицией; посмотрите строки с самыми крупными суммами.` + from,
            },
        };
        return TEXT[t.kind] || null;
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    COIL_LEN_RE: /бухт[аеиы]?\s*(\d+(?:[.,]\d+)?)\s*м(?![а-яё²])/i,

     
    coilLen(item) {
        if (!item || String(item.unit || '').trim().toLowerCase() !== 'м') return 0;
        const m = this.COIL_LEN_RE.exec(String(item.name || ''));
        const L = m ? parseFloat(m[1].replace(',', '.')) : 0;
        return L > 0 ? L : 0;
    },

     
    docInMetres(row) {
        return /^(м|м\.?п\.?|мп|метр\S*|m)$/i.test(String((row && row.unit) || '').trim());
    },

    ourUnitPriceOf(item, row) {
        const p = Number(item && item.price) || 0;
        if (!p) return 0;
        const L = this.coilLen(item);
        return (L && !this.docInMetres(row)) ? p * L : p;
    },

    ourUnitPrice(row) {
        return this.ourUnitPriceOf(row && row._m && row._m.item, row);
    },

     
    hasDocPrices() {
        return (this._rows || []).some(r => this.docPrice(r) > 0);
    },

    renderCompareButton() {
        if (!this.hasDocPrices()) return '';
        return `<button class="rec-btn-g rec-btn-accent" onclick="RecognizeUI.renderCompare()"
                        title="Во сколько тот же объём выйдет на STOUT / ROMMER">⚖ Сравнить цены</button>`;
    },

     
 
 
 
 
 
 
 
 
 
 
 
    docPricesOn() {
        return this._useDocPrices !== false;
    },

    renderDocPriceButton() {
        if (!this.hasDocPrices()) return '';
        const n = this._rows.filter(r => !r._m && this.docPrice(r) > 0).length;
        if (!n) return '';
        return `<label class="rec-switch${this.docPricesOn() ? ' on' : ''}"
                       title="Позициям, которых нет в каталоге, поставить цену из самого документа">
            <input type="checkbox" ${this.docPricesOn() ? 'checked' : ''}
                   onchange="RecognizeUI.toggleDocPrices(this.checked)">
            <span class="rec-switch-track"><span class="rec-switch-knob"></span></span>
            <span class="rec-switch-text">Цены из документа
              <em>${n} поз. без аналога</em></span>
          </label>`;
    },

    toggleDocPrices(on) {
        this._useDocPrices = !!on;
        this.renderReview();
    },

    renderCompare() {
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const money = n => Math.round(n || 0).toLocaleString('ru-RU') + ' ₽';

        
        
        
        const brand = this._cmpBrand === 'rommer' ? 'rommer' : 'stout';

        let docTotal = 0, stoutTotal = 0, rommerTotal = 0;
        let cmpN = 0, matched = 0, priced = 0, alarmed = 0;
        
        
        
        let workN = 0, workSum = 0;
        const eqTotal = this._rows.filter(r => !this.looksLikeWork(r)).length;

        
        
        const secState = { last: null };

        const rows = this._rows.map((r, n) => {
            const secHead = this.docSectionHead(r, 9, secState);

            const isWork = this.looksLikeWork(r);
            const m = isWork ? null : r._m;
            const qty = this.docQty(r);
            const dp = this.docPrice(r);
            
            
            const bi = m ? ((r._analogBase && r._analogBase.item) || m.item) : null;
            const op = bi ? this.ourUnitPriceOf(bi, r) : 0;
            
            
            
            const anyAlt = this._analogOn ? !!this._analogAny : true;
            const ra = (bi && (!r._locked || r._fromMem)) ? this.pairFor(r, bi, anyAlt) : null;
            const rp = ra ? (this.ourUnitPriceOf(ra.item, r) || op) : op;
            const bp = brand === 'rommer' ? rp : op;
            const dSum = dp * qty;
            const bSum = bp * qty;
            if (isWork) { workN++; workSum += dSum; }
            if (m) matched++;
            if (dp > 0 && !isWork) priced++;
            if (r._priceAlarm) alarmed++;

            
            
            
            const comparable = dp > 0 && op > 0 && qty > 0 && !r._priceAlarm;
            if (comparable) {
                docTotal += dSum;
                stoutTotal += op * qty;
                rommerTotal += rp * qty;
                cmpN++;
            }

            let diff = '<span class="rec-cmp-eq">—</span>';
            if (comparable) {
                const pct = ((bp - dp) / dp) * 100;
                diff = pct > 0 ? `<span class="rec-cmp-up">+${this.fmtPct(pct)}%</span>`
                    : pct < 0 ? `<span class="rec-cmp-down">${this.fmtPct(pct)}%</span>`
                        : `<span class="rec-cmp-eq">0%</span>`;
            } else if (r._priceAlarm) {
                diff = `<span class="rec-cmp-up" title="Не участвует в итогах">✕</span>`;
            }
            if (comparable && r._priceWarn) diff += ` <span title="Цена расходится больше чем на 100% — проверьте подбор">⚠</span>`;

            
            const score = m ? (r._locked ? 1 : (m.score || 0)) : 0;
            const dotCls = score >= 0.9 ? 'high' : score >= 0.7 ? 'mid' : score > 0 ? 'low' : 'none';
            const ours = m
                ? `<span class="rec-cmp-dot ${dotCls}"></span><a href="#" class="rec-altlink" title="Посмотреть варианты замены или найти другую позицию"
                       onclick="RecognizeUI.cmpPick(${n});return false;">${esc(bi.name)}</a>${
                    brand === 'rommer' && ra ? ` <span class="rec-art">→ ${esc(ra.item.name)} ${this.terLink(ra.item.article || ra.item.id)}</span>` : ''}
                   <div class="rec-art">${this.terLink(bi.article || bi.id)}${
                    r._fromMem ? ' · по вашему прошлому выбору'
                        : (r._locked ? ' · выбрано вручную'
                            : (m.score < 1 ? ` · совпадение ${Math.round(m.score * 100)}%` : ''))}</div>${
                    r._priceAlarm ? `<div class="rec-pricebad-note">Цена не сходится ${
                        r._priceAlarm > 0 ? `в ${r._priceAlarm} раз` : `в ${-r._priceAlarm} раз`
                    } — подобрано другое изделие, в сравнение не идёт</div>` : ''}`
                : isWork
                    ? `<span class="rec-work-tag">монтажная работа</span>
                       <span class="rec-art">с прайсом не сравнивается</span>`
                    : `<a href="#" class="rec-altlink" onclick="RecognizeUI.cmpPick(${n});return false;">аналог не подобран — найти</a>`;

            return `${secHead}<tr${r._priceAlarm ? ' class="rec-pricebad"' : (r._priceWarn ? ' class="rec-nomatch"' : (isWork ? ' class="rec-workrow"' : ''))}>
              <td>${r.docNo ? esc(r.docNo) : n + 1}</td>
              <td class="rec-raw">${esc(r.raw)}</td>
              <td>${qty || '—'} ${esc(r.unit || 'шт')}</td>
              <td>${dp > 0 ? money(dp) : '—'}</td>
              <td><b>${dp > 0 ? money(dSum) : '—'}</b></td>
              <td>${ours}</td>
              <td>${m ? money(bp) : '—'}</td>
              <td><b>${m ? money(bSum) : '—'}</b></td>
              <td>${diff}</td></tr>`;
        }).join('');

        const ourTotal = brand === 'rommer' ? rommerTotal : stoutTotal;
        const delta = ourTotal - docTotal;
        
        
        
        const pct = docTotal > 0 ? (delta / docTotal) * 100 : 0;
        
        
        
        const partial = cmpN < this._rows.length ? ' · сравнимые позиции' : '';

         
 
 
 
 
 
 
 
        const needDiscount = (total) => (!cmpN || !total || total <= docTotal)
            ? 0 : Math.round((1 - docTotal / total) * 100);

        const discountLine = (total) => {
            if (!cmpN || !total) return '';
            if (total <= docTotal) {
                const cheaper = docTotal > 0 ? Math.round((1 - total / docTotal) * 100) : 0;
                return `<div class="rec-cmp-note down">дешевле на ${cheaper}% без скидки</div>`;
            }
            return `<div class="rec-cmp-note">нужна скидка ${needDiscount(total)}%</div>`;
        };

        const brandTile = (key, label, total) => `
            <div class="rec-cmp-item${brand === key ? ' on' : ''}" onclick="RecognizeUI.cmpBrand('${key}')"
                 title="Пересчитать сравнение на ${label}">
              <div class="rec-cmp-val">${money(total)}</div>
              <div class="rec-cmp-lbl">Итого у нас · ${label}${partial}</div>
              <div class="rec-cmp-sub">цены прайса, без скидки</div>
              ${discountLine(total)}
            </div>`;

         
 
 
 
 
 
 
 
 
 
 
 
 
        const discPct = needDiscount(brand === 'rommer' ? rommerTotal : stoutTotal);
        this._cmpDiscount = discPct ? { brand, pct: discPct } : null;
        if (!discPct) this._cmpApplyDiscount = false;

        const discountStrip = !discPct ? '' : `
          <label class="rec-cmp-apply">
            <input type="checkbox" ${this._cmpApplyDiscount ? 'checked' : ''}
                   onchange="RecognizeUI.cmpApplyDiscount(this.checked)">
            <span>Применить скидку <b>${discPct}%</b> при переносе в смету</span>
            <span class="rec-art">скидка ставится на всю смету целиком, менять её потом можно ползунком в разделе «Оборудование»</span>
          </label>`;

        const deltaBlock = !cmpN ? '' : delta < 0
            ? `<div class="rec-cmp-item"><div class="rec-cmp-val down">${money(-delta)} (${this.fmtPct(-pct)}%)</div>
               <div class="rec-cmp-lbl">У нас дешевле · ${brand === 'rommer' ? 'ROMMER' : 'STOUT'}</div></div>`
            : delta > 0
                ? `<div class="rec-cmp-item"><div class="rec-cmp-val up">+${money(delta)} (+${this.fmtPct(pct)}%)</div>
                   <div class="rec-cmp-lbl">У нас дороже · ${brand === 'rommer' ? 'ROMMER' : 'STOUT'}</div></div>`
                : `<div class="rec-cmp-item"><div class="rec-cmp-val">0 ₽</div>
                   <div class="rec-cmp-lbl">Разницы нет</div></div>`;

        document.getElementById('rec_body').innerHTML = `
          <div class="rec-toolbar">
            <button class="rec-btn-g" onclick="RecognizeUI.renderReview()">← К таблице проверки</button>
            <button class="rec-btn-g" onclick="RecognizeUI.copyCompare()">📋 Скопировать</button>
            <span class="rec-cmp-switch">
              <button class="rec-btn-g${brand === 'stout' ? ' on' : ''}" onclick="RecognizeUI.cmpBrand('stout')">STOUT</button>
              <button class="rec-btn-g${brand === 'rommer' ? ' on' : ''}" onclick="RecognizeUI.cmpBrand('rommer')">ROMMER</button>
            </span>
            <span class="rec-status">Сравнимых позиций: ${cmpN} из ${eqTotal}${
              matched < eqTotal ? ` · без аналога ${eqTotal - matched}` : ''}${
              priced < eqTotal ? ` · без цены в документе ${eqTotal - priced}` : ''}${
              alarmed ? ` · цена не сходится ${alarmed}` : ''}${
              workN ? ` · монтажных работ ${workN} на ${money(workSum)} — считаются отдельно` : ''}</span>
          </div>
          <div class="rec-cmp-sum">
            <div class="rec-cmp-item">
              <div class="rec-cmp-val">${money(docTotal)}</div>
              <div class="rec-cmp-lbl">Итого по документу${partial}</div>
            </div>
            ${brandTile('stout', 'STOUT', stoutTotal)}
            ${brandTile('rommer', 'ROMMER', rommerTotal)}
            ${deltaBlock}
          </div>
          ${discountStrip}
          ${cmpN < eqTotal ? `<div class="rec-art" style="padding:0 0 10px;">
            Суммы посчитаны только по строкам, где известны обе цены и подбор не вызывает
            сомнений — иначе сравнение показывало бы экономию там, где позиция просто не
            подобрана${alarmed ? ', а один промах подбора двигал бы итог на сотни процентов' : ''}.
            Выбор бренда меняет только расчёт: в смету позиции уедут так, как отмечено
            на экране проверки.</div>` : ''}
          <div class="rec-tablewrap">
            <table class="rec-table rec-cmp-table">
              <colgroup><col style="width:34px"><col style="width:200px"><col style="width:74px">
                <col style="width:84px"><col style="width:92px">
                <col><col style="width:84px"><col style="width:92px"><col style="width:70px"></colgroup>
              <thead><tr>
                <th>#</th><th>Позиция из документа</th><th>Кол.</th>
                <th>Их цена</th><th>Их сумма</th>
                <th>Наш аналог</th><th>Наша цена</th><th>Наша сумма</th><th>Разница</th>
              </tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          ${RecognizeUI.trialNote()}<div class="rec-foot">
            <div class="rec-total">Разница: <b>${cmpN ? (delta < 0 ? '−' : delta > 0 ? '+' : '') + money(Math.abs(delta)) : '—'}</b></div>
            <button class="calc-dialog-btn calc-dialog-btn-cancel" onclick="RecognizeUI.apply('new')">${RecognizeUI.trialLock()}Создать новую смету</button>
            <button class="calc-dialog-btn calc-dialog-btn-confirm" onclick="RecognizeUI.apply('add')">${RecognizeUI.trialLock()}Добавить в текущую смету</button>
          </div>`;
    },

     
    terLink(article) {
        const a = String(article == null ? '' : article);
        if (!a) return '';
        const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        return `<a href="https://www.teremonline.ru/search/?q=${encodeURIComponent(a)}" target="_blank" rel="noopener noreferrer"
                   title="Открыть артикул на teremonline.ru">${esc(a)}</a>`;
    },

     
    cmpPick(n) {
        const row = this._rows[n];
        if (!row) return;
        this.openSearch([n], { lead: n, onDone: () => this.renderCompare() });
    },

     
    cmpBrand(brand) {
         
 
 
 
 
 
 
 
        const want = brand === 'rommer';
        if (want !== !!this._analogOn) {
            this.snap();
            if (this._analogOn) this.revertAnalog();
            if (want) this.applyAnalog(true);
        }
        this._cmpBrand = brand;
        this.renderCompare();
    },

     
    cmpApplyDiscount(on) {
        this._cmpApplyDiscount = !!on;
        this.renderCompare();
    },

     
    copyCompare() {
        const lines = [...document.querySelectorAll('.rec-cmp-table tr')].map(tr =>
            [...tr.querySelectorAll('th,td')].map(td =>
                td.innerText.replace(/\s+/g, ' ').trim()).join('\t'));
        const text = lines.join('\n');
        const done = () => app.alert('Таблица сравнения скопирована.');
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(done).catch(() => this._copyFallback(text, done));
        } else {
            this._copyFallback(text, done);
        }
    },

    _copyFallback(text, done) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {   }
        document.body.removeChild(ta);
        done();
    },

     
 
 
 
 
 
 
    renderSystemSelect() {
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.SYSTEMS) return '';
        const cur = this._sysChosen || (this._sys && this._sys.main) || null;
        if (!cur) return '';
        
        const cn = this._sys && this._sys.counts ? this._sys.counts[cur] : 0;
        if (!this._sysChosen && cn < 3) return '';

        const labels = {
            ppr: 'Полипропилен',
            ss: 'Нержавейка',
            mp: 'Металлопластик (пресс)',
            pex: 'Сшитый полиэтилен (аксиал)',
        };
        const opts = Object.keys(labels).map(s =>
            `<option value="${s}" ${s === cur ? 'selected' : ''}>${labels[s]}</option>`).join('');

        return `<select class="rec-btn-g" title="Заменить систему целиком: диаметры пересчитаются по проходу, фитинги подберутся заново"
                        onchange="RecognizeUI.convertSystem(this.value)">${opts}</select>`;
    },

     
 
 
 
    renderRetryButton() {
        const left = this._failedSheets || [];
        if (!left.length) return '';
        const nums = left.map(i => i + 1).join(', ');
        return `<button class="rec-btn-g rec-retry" ${this._busy ? 'disabled' : ''}
                        title="Прочитать только те листы, которые не удались — уже разобранное сохранится"
                        onclick="RecognizeUI.retryFailedSheets()">↻ Дочитать ${
            left.length > 1 ? 'листы' : 'лист'} ${nums}</button>`;
    },

     
 
 
 
 
 
 
 
    analogStats() {
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.rommerAlt) return null;
        let n = 0, save = 0, base = 0;
        for (const r of this._rows) {
            const m = r._m;
            if (!m || !m.item) continue;
            
            const src = (r._analogBase && r._analogBase.item) || m.item;
            const alt = RecognizeMatch.rommerAlt(src);
            if (!alt) continue;
            const qty = (Number(r.qty) || 0) + (Number(r.qtyExtra) || 0);
            n++;
            save += alt.save * qty;
            base += (src.price || 0) * qty;
        }
        return n ? { n, save, base } : null;
    },

    renderAnalogButton() {
        const st = this.analogStats();
        if (!st && !this._analogOn) return '';

        
        
        const save = this._analogOn ? (this._analogSaved || 0) : (st ? st.save : 0);
        const base = this._analogOn ? (this._analogBase0 || 0) : (st ? st.base : 0);
        const pct = base > 0 ? Math.round(save / base * 100) : 0;
        const n = this._analogOn ? (this._analogCount || 0) : st.n;

        return `<label class="rec-switch${this._analogOn ? ' on' : ''}"
                       title="Заменить позиции на аналоги ROMMER там, где они дешевле">
            <input type="checkbox" ${this._analogOn ? 'checked' : ''}
                   onchange="RecognizeUI.toggleAnalog()">
            <span class="rec-switch-track"><span class="rec-switch-knob"></span></span>
            <span class="rec-switch-text">Аналог ROMMER
              <b>−${pct}%</b> · ${Math.round(save).toLocaleString('ru-RU')} ₽
              <em>${n} поз.</em></span>
          </label>`;
    },

     
    toggleAnalog() {
        this.snap();
        if (this._analogOn) this.revertAnalog();
        else this.applyAnalog(false);
        
        this._cmpBrand = this._analogOn ? 'rommer' : 'stout';
        this.renderReview();
    },

     
    pairFor(r, item, any) {
        if (typeof RecognizeMatch === 'undefined' || !item) return null;
        if (!any) return RecognizeMatch.rommerAlt ? RecognizeMatch.rommerAlt(item, false) : null;
        const sys = (this._sys && this._sys.main) || null;
        return RecognizeMatch.rommerPair ? RecognizeMatch.rommerPair(r, item, sys, this.docPrice(r)) : null;
    },

     
    revertAnalog() {
        for (const r of this._rows) {
            if (!r._analogBase) continue;
            r._m = r._analogBase;
            delete r._analogBase;
        }
        this._analogOn = false;
        this._analogAny = false;
        this._analogSaved = 0;
        this._analogBase0 = 0;
        this._analogCount = 0;
    },

     
 
 
 
 
    applyAnalog(any) {
        const st = this.analogStats();
        this._analogBase0 = st ? st.base : 0;
        this._analogCount = st ? st.n : 0;
        let saved = 0, n = 0;
        for (const r of this._rows) {
            const m = r._m;
            
            
            if (!m || !m.item || (r._locked && !r._fromMem)) continue;
            const alt = this.pairFor(r, m.item, !!any);
            if (!alt) continue;
            r._analogBase = m;
            saved += alt.save * ((Number(r.qty) || 0) + (Number(r.qtyExtra) || 0));
            n++;
            r._m = {
                ...m,
                item: alt.item,
                substituted: alt.percent > 0
                    ? `аналог ROMMER вместо «${m.item.name}» — дешевле на ${alt.percent}%`
                    : `аналог ROMMER вместо «${m.item.name}»`,
                needsApproval: true,
            };
        }
        if (any) this._analogCount = n;
        this._analogOn = true;
        this._analogAny = !!any;
        this._analogSaved = saved;
    },

     
 
 
 
 
 
 
 
    renderSavedTime(found) {
        if (!found) return '';
        const min = Math.round(found * 40 / 60);
        if (min < 3) return '';
        const time = this.handTime(min);
        const secs = Math.round((this._elapsed || 0) / 1000);
        return `<div class="rec-saved">
            <b>${found}</b> ${this.plural(found, 'позиция', 'позиции', 'позиций')} перенесено в смету
            ${secs ? `за ${this.fmtElapsed(secs)}` : ''} — вручную это заняло бы около <b>${time}</b>${this.apiNote()}
          </div>`;
    },

     
 
 
 
 
 
 
 
    handTime(min) {
        if (min < 60) return `${min} мин`;
        const h = Math.floor(min / 60), m = min % 60;
        return m ? `${h} ч ${m} мин` : `${h} ч`;
    },

     
    plural(n, one, few, many) {
        const a = Math.abs(n) % 100, b = a % 10;
        if (a > 10 && a < 20) return many;
        if (b > 1 && b < 5) return few;
        if (b === 1) return one;
        return many;
    },

     
 
 
 
 
 
 
    renderMissAnalysis() {
        const a = this.missAnalysis();
        if (!a) return '';
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

        const line = (g) => g.map(({ row, info }) => {
            const near = info && info.item
                ? `<span class="rec-art">ближайшее: ${esc(info.item.name.slice(0, 60))} · ${
                    Math.round((info.rel || 0) * 100)}%</span>`
                : '';
            return `<li>${esc(row.raw || '')}${near ? '<br>' + near : ''}</li>`;
        }).join('');

        const blocks = [];
        if (a.groups.noHave.length) {
            blocks.push(`<div class="rec-miss-b"><b>У нас такого нет (${a.groups.noHave.length})</b>
              <div class="rec-art">подходящее по названию и размеру есть только в другом материале —
                подставлять его нельзя, это другое изделие. Искать вручную нечего:
                поставьте свою цену или уберите строку</div>
              <ul>${line(a.groups.noHave)}</ul></div>`);
        }
        if (a.groups.notInBase.length) {
            blocks.push(`<div class="rec-miss-b"><b>Нет у поставщика (${a.groups.notInBase.length})</b>
              <div class="rec-art">этих предметов нет ни в каталоге, ни в прайсе — расходники и чужой крепёж</div>
              <ul>${line(a.groups.notInBase)}</ul></div>`);
        }
        if (a.groups.weak.length) {
            blocks.push(`<div class="rec-miss-b"><b>Совпадение слишком слабое (${a.groups.weak.length})</b>
              <div class="rec-art">похожее в базе есть, но подставлять его наугад нельзя — выберите вручную через 🔍</div>
              <ul>${line(a.groups.weak)}</ul></div>`);
        }
        const rest = a.groups.noWords.concat(a.groups.noType);
        if (rest.length) {
            blocks.push(`<div class="rec-miss-b"><b>Строка не разобрана (${rest.length})</b>
              <div class="rec-art">не удалось выделить ни предмет, ни размеры</div>
              <ul>${line(rest)}</ul></div>`);
        }
        if (!blocks.length) return '';

        return `<details class="rec-miss">
            <summary>Почему не подобрано: ${a.total} ${
              this.plural(a.total, 'строка', 'строки', 'строк')}</summary>
            ${blocks.join('')}
          </details>`;
    },

     
 
 
 
 
 
 
    renderSuggestions() {
        const list = this._sugg || [];
        if (!list.length) return '';
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

        const rows = list.map((s, i) => {
            const m = s.match;
            const sum = m ? Math.round(m.item.price * (s.row.qty || 0)) : 0;
            return `
              <div class="rec-sugg">
                <div class="rec-sugg-main">
                  <div><b>${s.row.qty} × ${esc(m ? m.item.name : s.row.type)}</b>
                    ${m ? `<span class="rec-art">${m.item.price} ₽ · итого ${sum} ₽</span>`
                        : '<span class="rec-art">нет в каталоге</span>'}</div>
                  <div class="rec-art">${esc(s.reason)} — ${esc(s.note)}</div>
                </div>
                ${s.sure ? '' : '<span class="rec-sugg-guess">прикидка</span>'}
                <button class="rec-btn-g" onclick="RecognizeUI.addSuggestion(${i})">Добавить</button>
              </div>`;
        }).join('');

        return `<div class="rec-suggblock">
            <div class="rec-sugg-h">Возможно, не хватает</div>
            ${rows}
          </div>`;
    },

    
    
    

     
 
 
 
 
 
 
    catIndex() {
        if (this._catIndex) return this._catIndex;
        this._catIndex = [];

         
 
 
 
 
 
 
 
 
 
 
 
        const seen = new Set();
        const key = it => String(it.name).trim().toLowerCase() + '|' + Math.round(Number(it.price) || 0);
        const add = (it) => {
            const k = key(it);
            if (seen.has(k)) return;
            seen.add(k);
            this._catIndex.push(it);
        };

        if (typeof catalog !== 'undefined') {
            for (const k in catalog) {
                const v = catalog[k];
                if (Array.isArray(v)) {
                    for (const it of v) if (it && it.name && it.price != null) add(it);
                } else if (v && v.name && v.price != null) add(v);
            }
        }
        for (const p of (this._priceItems || [])) {
            if (!p || !p.n) continue;
            add({
                id: p.a, article: p.a, name: p.n, price: p.p,
                brand: p.s, _fromPrice: true,
            });
        }
        return this._catIndex;
    },

    
    
    
    
    
    
    
    
    
    
    
    
    
    
    
    
    
    
    

    MEM_KEY: 'rec_memory_v1',
    MEM_MAX: 400,

    memStoreKey() { return this.MEM_KEY + ':' + this.userKey(); },

    memStore() {
        
        
        
        
        const key = this.memStoreKey();
        if (this._mem && this._memKey === key) return this._mem;
        let data = null;
        try { data = JSON.parse(localStorage.getItem(key) || 'null'); }
        catch (e) { data = null; }
        this._mem = (data && data.byRaw && data.bySig) ? data : { byRaw: {}, bySig: {} };
        this._memKey = key;
        return this._mem;
    },

    memSave() {
        const mem = this.memStore();
        
        
        for (const bag of [mem.byRaw, mem.bySig]) {
            const keys = Object.keys(bag);
            if (keys.length <= this.MEM_MAX) continue;
            keys.sort((a, b) => (bag[a].at || 0) - (bag[b].at || 0))
                .slice(0, keys.length - this.MEM_MAX)
                .forEach(k => delete bag[k]);
        }
        try { localStorage.setItem(this.memStoreKey(), JSON.stringify(mem)); }
        catch (e) { console.warn('Замены не сохранены:', e.message); }
    },

     
 
 
 
 
 
    MEM_QTY_RE: /[-–—]?\s*\d+(?:[.,]\d+)?\s*(?:шт|штук\w*|компл\w*|точ\w*|пар\w*|м2|м\.?п\.?|мп|м)\.?\s*$/i,

    memKeyRaw(row) {
        const s = String((row && row.raw) || '').toLowerCase().replace(/ё/g, 'е')
            .replace(this.MEM_QTY_RE, ' ')
            .replace(/[^a-zа-я0-9/.]+/g, ' ')
            .replace(/\s+/g, ' ').trim();
        
        
        return s.length >= 4 ? s : '';
    },

    memKeySig(row) {
        if (!row || !row.type || String(row.type).toLowerCase() === 'прочее') return '';
        const sys = (this._sys && this._sys.main) || '';
        return [sys, String(row.type).toLowerCase(), row.d || '', row.thread || '',
            row.threadType || '', row.angle || '',
            Array.isArray(row.dims) ? row.dims.join('x') : ''].join('|');
    },

     
    memRemember(row, item) {
        if (!row || !item || item.id == null) return;
        
        
        if (this.looksLikeWork(row)) return;

        const mem = this.memStore();
        const rec = {
            id: String(item.id),
            article: String(item.article || item.id),
            name: item.name, price: item.price, brand: item.brand || '',
            raw: String(row.raw || '').slice(0, 120), at: Date.now(),
        };
        const kr = this.memKeyRaw(row);
        if (kr) mem.byRaw[kr] = rec;
        const ks = this.memKeySig(row);
        if (ks) mem.bySig[ks] = rec;
        this.memSave();
    },

    memForgetRow(row) {
        const mem = this.memStore();
        const kr = this.memKeyRaw(row), ks = this.memKeySig(row);
        
        
        if (kr) delete mem.byRaw[kr];
        if (ks) delete mem.bySig[ks];
        this.memSave();
    },

    memCount() { return Object.keys(this.memStore().byRaw).length; },

    memClear() {
        this._memKey = this.memStoreKey();
        this._mem = { byRaw: {}, bySig: {} };
        try { localStorage.removeItem(this._memKey); } catch (e) {   }
    },

     
 
 
 
 
 
 
 
    memResolve(rec) {
        if (!rec || rec.id == null) return null;
        if (!this._catById) {
            this._catById = new Map();
            for (const it of this.catIndex()) {
                const id = it.id != null ? String(it.id) : '';
                if (id && !this._catById.has(id)) this._catById.set(id, it);
                const a = it.article != null ? String(it.article) : '';
                if (a && !this._catById.has(a)) this._catById.set(a, it);
            }
        }
        return this._catById.get(String(rec.id))
            || this._catById.get(String(rec.article || ''))
            || { id: rec.id, article: rec.article, name: rec.name, price: rec.price, brand: rec.brand };
    },

    memLookup(row) {
        const mem = this.memStore();
        const kr = this.memKeyRaw(row);
        let rec = kr ? mem.byRaw[kr] : null;
        if (!rec) {
            const ks = this.memKeySig(row);
            rec = ks ? mem.bySig[ks] : null;
        }
        return rec ? this.memResolve(rec) : null;
    },

     
    memApply(row) {
        if (!row || row._noMem || this.looksLikeWork(row)) return false;
        const it = this.memLookup(row);
        if (!it) return false;

        row._m = { item: it, score: 1, alternatives: [] };
        row._locked = true;          
        row._fromMem = true;
        delete row._priceFixed;
        delete row._priceAlarm;

        
        
        
        const dp = this.docPrice(row), op = this.ourUnitPriceOf(it, row);
        if (dp && op && (op > dp * this.PRICE_GUARD_RATIO || op * this.PRICE_GUARD_RATIO < dp)) {
            row._priceAlarm = op > dp ? Math.round(op / dp) : -Math.round(dp / op);
        }
        return true;
    },

     
    memForget(i) {
        const r = this._rows[i];
        if (!r) return;
        this.snap();
        this.memForgetRow(r);
        r._locked = false;
        delete r._fromMem;
        this.rematch(r);
        this.renderReview();
    },

    renderMemoryButton() {
        const n = this.memCount();
        if (!n) return '';
        return `<button class="rec-btn-g" onclick="RecognizeUI.memAsk()"
                        title="Артикулы, выбранные вами вручную на прошлых сметах. В новых подставляются сразу, без подбора.">🧠 Мои замены: ${n}</button>`;
    },

    async memAsk() {
        const n = this.memCount();
        if (!n) return;
        const ok = await app.confirm(
            `Запомнено ваших замен: ${n}. В новых сметах они подставляются вместо автоподбора.\n\n` +
            'Очистить список целиком? Вернуть его будет нельзя.');
        if (!ok) return;
        this.memClear();
        this._rows.forEach(r => {
            if (!r._fromMem) return;
            delete r._fromMem;
            r._locked = false;
            this.rematch(r);
        });
        this.renderReview();
    },

    
    
    
    
    
    
    
    

     
    altsOf(row) {
        const m = row && row._m;
        if (!m || !m.item) return [];
        const base = (m.alternatives || []).filter(a => a && a.name && a !== m.item);
        if (typeof RecognizeMatch === 'undefined' || !RecognizeMatch.variantsOf) return base;

        
        
        
        const sys = (this._sys && this._sys.main) || null;
        const key = String(m.item.id) + '|' + sys;
        if (!row._varCache || row._varCache.key !== key) {
            let v = { stout: [], rommer: [] };
            try { v = RecognizeMatch.variantsOf(row, m.item, sys, this.docPrice(row), 4); } catch (e) {   }
            row._varCache = { key, list: v.stout.concat(v.rommer) };
        }
        const have = new Set(row._varCache.list.map(a => a.article || a.id));
        const extra = base.filter(a => !have.has(a.article || a.id));
        return row._varCache.list.concat(extra);
    },

    renderAlts(r, n) {
        const alts = this.altsOf(r);
        if (!alts.length) return '';
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const brandOf = a => (RecognizeMatch.brandOfItem ? RecognizeMatch.brandOfItem(a) : 'other');
        const cnt = { STOUT: 0, ROMMER: 0 };
        alts.forEach(a => { const b = brandOf(a); if (cnt[b] !== undefined) cnt[b]++; });
        const split = (cnt.STOUT || cnt.ROMMER)
            ? ` (${[cnt.STOUT ? `STOUT ${cnt.STOUT}` : '', cnt.ROMMER ? `ROMMER ${cnt.ROMMER}` : ''].filter(Boolean).join(', ')})` : '';

        if (!r._altsOpen) {
            return `<div class="rec-art"><a href="#" class="rec-altlink"
                onclick="RecognizeUI.toggleAlts(${n});return false;">ещё ${alts.length} ${
                this.plural(alts.length, 'вариант', 'варианта', 'вариантов')}${split}</a></div>`;
        }

        let last = null;
        return `<div class="rec-alts">
            ${alts.map((a, k) => {
                const b = brandOf(a);
                const head = (b !== last && b !== 'other')
                    ? `<div class="rec-art"><b>${b}</b></div>` : '';
                last = b;
                return `${head}<div class="rec-alt" onclick="RecognizeUI.pickAlt(${n},${k})">
                  <span>${esc(a.name)} <span class="rec-art">${esc(a.article || a.id)}</span></span>
                  <b>${Math.round(Number(a.price) || 0)} ₽</b>
                </div>`;
            }).join('')}
            <a href="#" class="rec-altlink"
               onclick="RecognizeUI.toggleAlts(${n});return false;">свернуть</a>
          </div>`;
    },

    toggleAlts(n) {
        const r = this._rows[n];
        if (!r) return;
        r._altsOpen = !r._altsOpen;
        this.renderReview();
    },

     
 
 
 
 
 
 
    pickAlt(n, k) {
        const r = this._rows[n];
        const alts = this.altsOf(r);
        const picked = alts[k];
        if (!picked) return;

        this.snap();
        
        
        const was = r._m.item;
        r._m = {
            ...r._m,
            item: picked,
            score: 1,
            alternatives: [was].concat(alts.filter(a => a !== picked)),
        };
        r._locked = true;
        r._altsOpen = false;
        delete r._fromMem;
        delete r._noMem;
        delete r._priceAlarm;
        delete r._priceWarn;
        delete r._priceFixed;
        this.memRemember(r, picked);
        this.renderReview();
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
    SEARCH_WORD_EDGE: /[\s(,.\-/х×]/,

    searchScore(item, words, docP) {
        const name = String(item.name || '').toLowerCase().replace(/ё/g, 'е');
        let s = 0;

        for (const w of words) {
            const at = name.indexOf(w);
            if (at < 0) return -100;                                  
            if (at === 0) s += 3;                                     
            else if (this.SEARCH_WORD_EDGE.test(name[at - 1])) s += 2; 
            else s += 1;                                              
        }

        
        
        
        s += Math.max(0, 2 - name.length / 40);

        if (docP > 0 && Number(item.price) > 0) {
            const k = Math.max(docP, item.price) / Math.min(docP, item.price);
            if (k <= 1.5) s += 3;
            else if (k <= 3) s += 1.5;
            else if (k > 10) s -= 2;   
        }
        return s;
    },

     
 
 
 
 
 
 
    search(i) {
        const row = this._rows[i];
        if (!row) return;
        const twins = this.twinsOf(i);
        this.openSearch([i].concat(twins), { lead: i, twins: twins.length });
    },

     
    searchSelected() {
        const idx = this._rows.map((r, n) => (r && r._sel) ? n : -1).filter(n => n >= 0);
        if (!idx.length) return;
        this.openSearch(idx, { lead: idx[0], selected: idx.length });
    },

     
 
 
 
 
 
 
    twinsOf(i) {
        const row = this._rows[i];
        const key = row ? this.memKeyRaw(row) : '';
        if (!key) return [];
        return this._rows.map((r, n) => (n !== i && this.memKeyRaw(r) === key) ? n : -1)
            .filter(n => n >= 0);
    },

    openSearch(indexes, opt) {
        opt = opt || {};
        const row = this._rows[opt.lead != null ? opt.lead : indexes[0]];
        if (!row) return;
        const esc = s => String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        
        
        
        
        
        const guess = [row.type, row.d, row.thread].filter(Boolean).join(' ')
            .replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

        const ov = document.createElement('div');
        ov.className = 'calc-dialog-overlay rec-search-ov active';
        ov.innerHTML = `
          <div class="calc-dialog-card rec-search-card">
            <div class="rec-title" style="font-size:15px">Подбор по каталогу
              <span class="rec-art">${opt.selected
                ? `выбранное применится к ${opt.selected} ${
                    this.plural(opt.selected, 'отмеченной строке', 'отмеченным строкам', 'отмеченным строкам')}`
                : esc(row.raw)}</span></div>
            <input class="calc-dialog-input" id="rec_q" value="${esc(guess)}"
                   placeholder="Название или часть названия">
            ${opt.twins ? `<label class="rec-search-all">
                <input type="checkbox" id="rec_twins" checked>
                <span>Применить ко всем таким же — ещё ${opt.twins} ${
                    this.plural(opt.twins, 'строка', 'строки', 'строк')} с тем же наименованием</span>
              </label>` : ''}
            <div id="rec_vars" class="rec-res"></div>
            <div id="rec_res" class="rec-res"></div>
            <div class="rec-foot" style="border:0;padding-top:6px">
              <button class="calc-dialog-btn calc-dialog-btn-cancel" id="rec_cx">Отмена</button>
            </div>
          </div>`;
        document.body.appendChild(ov);

        const q = ov.querySelector('#rec_q');
        const res = ov.querySelector('#rec_res');
        let found = 0;   
        const close = () => ov.remove();
        ov.querySelector('#rec_cx').onclick = close;
        ov.onclick = e => { if (e.target === ov) close(); };

        
        
        
        const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е');

        
        
        
        
        const docP = this.docPrice(row);

        
        const commit = (picked) => {
            if (!picked) return;
            this.snap();
            
            
            const twinBox = ov.querySelector('#rec_twins');
            const targets = (opt.selected || !twinBox || twinBox.checked)
                ? indexes : [indexes[0]];

            for (const n of targets) {
                const r = this._rows[n];
                if (!r) continue;
                r._m = { item: picked, score: 1, alternatives: [] };
                r._locked = true;
                
                
                
                delete r._fromMem;
                
                
                
                
                delete r._noMem;
                delete r._priceAlarm;
                delete r._priceWarn;
                delete r._priceFixed;
                
                
                delete r._analogBase;
                
                
                this.memRemember(r, picked);
            }
            close();
            if (opt.onDone) opt.onDone(); else this.renderReview();
        };

        
        
        const vars = this.altsOf(row);
        const varsBox = ov.querySelector('#rec_vars');
        if (vars.length && varsBox) {
            const brandOf = a => (RecognizeMatch.brandOfItem ? RecognizeMatch.brandOfItem(a) : 'other');
            let last = null;
            varsBox.innerHTML = '<div class="rec-art"><b>Варианты подбора</b></div>' + vars.map((a, k) => {
                const b = brandOf(a);
                const head = (b !== last && b !== 'other') ? `<div class="rec-art"><b>${b}</b></div>` : '';
                last = b;
                return `${head}<div class="rec-hit" data-v="${k}"><span>${esc(a.name)} <span class="rec-art">${esc(a.article || a.id)}</span></span><b>${Math.round(Number(a.price) || 0)} ₽</b></div>`;
            }).join('') + '<div class="rec-art" style="padding-top:6px"><b>Поиск по каталогу</b></div>';
            varsBox.querySelectorAll('.rec-hit').forEach(el => { el.onclick = () => commit(vars[+el.dataset.v]); });
        }

        const run = () => {
            const w = norm(q.value).split(/\s+/).filter(Boolean);
            const hits = this.catIndex()
                .filter(it => w.every(x => norm(it.name).includes(x)))
                .map(it => ({ it, s: this.searchScore(it, w, docP) }))
                .sort((a, b) => b.s - a.s)
                .slice(0, 50)
                .map(x => x.it);
            found = hits.length;
            res.innerHTML = hits.length
                ? hits.map((it, n) => `<div class="rec-hit" data-i="${n}">
                     <span>${esc(it.name)}${it._fromPrice
                       ? ` <span class="rec-art">· из прайса, ${esc(it.brand)}</span>` : ''}</span>
                     <b>${it.price} ₽</b></div>`).join('')
                : '<div class="rec-art" style="padding:10px">Ничего не найдено</div>';
            res.querySelectorAll('.rec-hit').forEach(el => {
                el.onclick = () => commit(hits[+el.dataset.i]);
            });
        };
        q.oninput = run;

         
 
 
 
 
 
 
 
 
 
 
 
 
        const words = q.value.split(' ').filter(Boolean);
        run();
        while (!found && words.length > 1) {
            words.pop();
            q.value = words.join(' ');
            run();
        }

        setTimeout(() => q.focus(), 30);
    },

    
    
    

    
    
    
    
    
    
    
    
    
    
    _trialKey() {
        const u = (app.state && app.state.tgUser) || {};
        const who = (app._currentUserRow && app._currentUserRow.id) || u.id || u.email || '';
        return who ? 'rec_trial_used_' + who : '';
    },
    trialUsed() {
        try { const k = this._trialKey(); return !k || localStorage.getItem(k) === '1'; } catch (e) { return true; }
    },
    
    trialMode() {
        if (typeof app === 'undefined' || typeof app.tariffAccess !== 'function') return false;
        try { if (new URLSearchParams(location.search).get('recognize') === '1') return false; } catch (e) { }
        return app.tariffAccess('recognize') === 'off' && !(typeof app.isTeremStaff === 'function' && app.isTeremStaff());
    },
    trialAvailable() {
        
        return false;
        if (!this.trialMode() || !(app.state && app.state.tgUser)) return false;
        
        return !!this._trialRun || !this.trialUsed();
    },
    markTrial() {
        if (!this.trialMode()) return;
        this._trialRun = true;
        try { const k = this._trialKey(); if (k) localStorage.setItem(k, '1'); } catch (e) { }
        if (typeof app.logPaywall === 'function') app.logPaywall('seen', 'Распознавание: пробный разбор');
    },
    trialLock() { return this.trialMode() && this._trialRun ? '🔒 ' : ''; },
    trialNote() {
        if (!(this.trialMode() && this._trialRun)) return '';
        return '<div class="rec-trial">Пробный разбор: проверять и править строки можно, а перенос в смету входит в тариф «Профи».' +
            ' <button type="button" class="rec-btn-g" onclick="RecognizeUI.trialOffer()">Что даёт Профи</button></div>';
    },
    trialOffer() {
        app.showModal('pro', { why: 'Вы разобрали документ — перенос распознанного в смету входит в Профи' });
    },

    async apply(mode) {
        if (this.trialMode()) { this.trialOffer(); return; }

        
        
        const hasExisting = (app.state.userAddedEq && app.state.userAddedEq.length) ||
            (app.state.userAddedWorks && app.state.userAddedWorks.length) ||
            (app.state.area > 0);
        if (mode === 'new' && hasExisting) {
            const ok = await app.confirm(
                'Текущая смета будет заменена на распознанное. Продолжить?');
            if (!ok) return;
        }

         
 
 
 
 
 
 
 
 
 
 
 
 
        const noQtyRows = this._rows.filter(r => !this.looksLikeWork(r) &&
            !((Number(r.qty) || 0) + (Number(r.qtyExtra) || 0)));
        let qtyGuessed = 0;
        if (noQtyRows.length) {
            const n = noQtyRows.length;
            const ok = await app.confirm(
                `В документе не указано количество у ${n} ${app.plural(n, 'позиции', 'позиций', 'позиций')}. ` +
                'Перенести их по 1 шт? Количество потом правится прямо в смете.\n\n' +
                'Отмена — вернуться к проверке и проставить количество самому.',
                'Количество не указано');
            if (!ok) return;
            noQtyRows.forEach(r => { r.qty = 1; if (!r.unit) r.unit = 'шт'; });
            qtyGuessed = n;
        }

        
        
        if (this._cmpBrand === 'rommer' && !this._analogOn) this.applyAnalog(true);

        this.step(3);

        
        
        
        this.archive(mode);

        
        
        let discountNote = '';
        if (this._cmpApplyDiscount && this._cmpDiscount) {
            const pct = this._cmpDiscount.pct;
            app.state.eqDiscountMode = 'discount';
            app.state.eqDiscount = pct;
            discountNote = `\n\nПрименена скидка ${pct}% — та, при которой смета сравнялась с чужой. ` +
                `Изменить её можно ползунком скидки в разделе «Оборудование».`;
            this._cmpApplyDiscount = false;
        }

        
        
        
        const docWorks = this._rows.filter(x => this.looksLikeWork(x));
        this.prepareWorks(docWorks);

        
        
        
        
        const addWorks = this.missingWorksOn(docWorks).map(m => ({
            name: m.work.name, q: m.qty, price: Math.round(m.work.price),
            unit: m.work.unit, group: m.work.group, why: m.why,
        }));

        const r = app.applyRecognized(this._rows, mode, {
            docPrices: this.docPricesOn(),
            ourWorkPrices: this.ourWorkPricesOn(),
            addWorks,
        });

        
        
        
        app.markRecognitionApplied();

        
        
        
        this.dropDraft();

        
        this._img = null;
        this._imgs = null;
        this._text = '';
        this._docs = [];
        this._rows = [];
        this._undo = [];
        this._skipped = [];
        this._missOff = {};
        const panel = document.getElementById('panel_recognize');
        if (panel) panel.innerHTML = '';

        this.close();

        const parts = [`Добавлено позиций: ${r.eq}`];
        if (r.works) parts.push(`работ: ${r.works}`);
        if (r.worksOff) parts.push(`строки работ не переносились (монтаж отключён): ${r.worksOff}`);
        if (r.hintWorks) parts.push(`из них по составу оборудования: ${r.hintWorks}`);
        if (r.docPriced) parts.push(`с ценой из документа: ${r.docPriced}`);
        if (r.noPrice) parts.push(`из них без цены: ${r.noPrice}`);
        if (r.skippedNoQty) parts.push(`пропущено без количества: ${r.skippedNoQty}`);
        
        
        if (qtyGuessed) parts.push(`количество не было указано, поставлено по 1 шт: ${qtyGuessed}`);

        app.alert(parts.join('\n') +
            '\n\nДобавленные строки подсвечены в смете. Отменить целиком — кнопка «Отменить распознавание» под сметой.' +
            discountNote);
    },

     
 
 
 
 
 
 
 
 
 
    async archive(mode) {
        try {
            
            
            
            const urow = (typeof app.accessUserRow === 'function')
                ? (app.accessUserRow() || {}) : (app._currentUserRow || {});

            const payload = {
                user: this.userKey(),
                region: urow.region || '',
                distributorId: urow.distributor_id || (app.state && app.state.distributorId) || '',
                source: this._fileKind || (this._img ? 'image' : 'text'),
                fileName: this._fileName || '',
                mode: mode,
                
                
                
                counts: {
                    recognized: this._rows.length,
                    applied: this._rows.filter(r => ((Number(r.qty) || 0) + (Number(r.qtyExtra) || 0)) > 0).length,
                    
                    
                    
                    
                    replaced: this._rows.filter(r => r._locked && !r._fromMem).length,
                    fromMemory: this._rows.filter(r => r._fromMem).length,
                    noMatch: this._rows.filter(r => !r._m).length,
                },
                calcId: app.state.calc_id || null,
                projectName: app.state.projectName || '',
                
                
                
                
                calls: this._apiCalls || 0,
                fromCache: this._fromCache || 0,
                result: this._rows.map(r => ({
                    raw: r.raw, type: r.type, d: r.d, thread: r.thread,
                    threadType: r.threadType, qty: r.qty, qtyExtra: r.qtyExtra,
                    section: r.section,
                    
                    
                    
                    
                    
                    manual: !!(r._locked && !r._fromMem),
                    fromMem: !!r._fromMem,
                    
                    
                    
                    
                    sysMiss: r._sysMiss || null,
                    
                    
                    
                    notOur: this.notOurRange(r) || undefined,
                    matched: r._m ? { id: r._m.item.id, name: r._m.item.name, price: r._m.item.price } : null,
                })),
            };

            const shot = this._img || (this._imgs && this._imgs[0]);
            if (shot) {
                payload.file = true;
                payload.fileExt = 'jpg';
                payload.fileData = shot;
            } else if (this._file && this._file.size <= 25 * 1024 * 1024) {
                payload.file = true;
                payload.fileExt = (this._fileName.split('.').pop() || 'bin').toLowerCase();
                payload.fileData = await this.fileToBase64(this._file);
            }

            await fetch('https://proxy.heatcalc.ru/recognize_archive.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
        } catch (e) {
            console.warn('Смета не заархивирована:', e.message);
        }
    },

    fileToBase64(file) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result).split(',')[1] || '');
            r.onerror = () => reject(new Error('не прочитать файл'));
            r.readAsDataURL(file);
        });
    },
};

 
 
 
 
 
 
 
 






window.RecognizeUI = RecognizeUI;

 
 
 
 
 
 
function recognizeBoot() {
    const tick = () => { try { RecognizeUI.syncButton(); } catch (e) { } };
    tick();
    [300, 1000, 2500, 5000].forEach(ms => setTimeout(tick, ms));
    
    
    RecognizeUI.loadAccess();
}





if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', recognizeBoot);
} else {
    recognizeBoot();
}
