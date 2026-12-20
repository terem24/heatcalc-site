 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 

const RecognizeSketch = {

    
    CACHE_KEY: 'rec_sketch_v2',
    CACHE_MAX: 20,

    KINDS: {
        boiler: 'Котёл',
        tank: 'Бойлер',
        hydro: 'Гидрострелка',
        pump: 'Насос',
        exp_tank: 'Расширительный бак',
        manifold: 'Коллектор',
    },
    FUELS: { el: 'электрический', gas: 'газовый', solid: 'твердотопливный' },

    STAGES: [
        'Готовим изображение',
        'Ищем котлы, бойлеры и насосы',
        'Читаем подписи: мощность, объём, расход',
        'Раскладываем приборы по эскизу',
    ],
    TIPS: [
        () => 'Ищу котлы: прямоугольник с подписью «Эл» или «Газ» и мощностью',
        () => 'Бойлер — цилиндр со змеевиком внутри, рядом объём в литрах',
        () => 'Насос — кружок с треугольником внутри',
        () => 'Гидрострелка — труба между котлами и насосами, рядом расход в м³/ч',
        () => 'Надписи на полях пропускаю: нужны подписи на самих приборах',
    ],

    _items: [],      
    _notes: [],      
    _img: null,      
    _sel: -1,        
    _draw: false,    
    _area: null,     
    _undo: null,     
    _calls: 0,
    _fromCache: 0,
    _deleted: [],

    reset() {
        this._items = [];
        this._notes = [];
        this._img = null;
        this._sel = -1;
        this._draw = false;
        this._area = null;
        this._calls = 0;
        this._fromCache = 0;
        this._deleted = [];
        this._pv = null;
        this._pvKey = '';
        this._autoTurned = false;
        this._rotating = false;
        this._warning = '';
        this._readInfo = null;
    },

    isSketchResult(parsed) {
        return !!(parsed && typeof parsed === 'object' && parsed.docKind === 'boiler_sketch');
    },

    
    
    
    

    promptVersion() {
        if (this._promptV) return this._promptV;
        
        this._promptV = String((window.RECOGNIZE_REV || {}).boiler_sketch || '0');
        return this._promptV;
    },

    readCache() {
        try {
            const raw = localStorage.getItem(this.CACHE_KEY);
            const data = raw ? JSON.parse(raw) : null;
            return (data && typeof data === 'object') ? data : {};
        } catch (e) { return {}; }
    },

    cached(b64) {
        const key = RecognizeUI.sheetKey(b64);
        if (!key) return null;
        const rec = this.readCache()[key];
        return (rec && rec.v === this.promptVersion() && rec.data) ? rec.data : null;
    },

    remember(b64, parsed) {
        const key = RecognizeUI.sheetKey(b64);
        if (!key) return;
        try {
            const all = this.readCache();
            all[key] = { v: this.promptVersion(), at: Date.now(), data: parsed };
            const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
            for (const k of keys.slice(this.CACHE_MAX)) delete all[k];
            localStorage.setItem(this.CACHE_KEY, JSON.stringify(all));
        } catch (e) {
            try { localStorage.removeItem(this.CACHE_KEY); } catch (e2) {   }
        }
    },

    
    
    

    num(v) {
        if (v === null || v === undefined || v === '') return null;
        const n = parseFloat(String(v).replace(',', '.').replace(/[^\d.\-]/g, ''));
        return isNaN(n) || n <= 0 ? null : n;
    },

     
    toBox(b) {
        if (!Array.isArray(b) || b.length !== 4) return null;
        let [y0, x0, y1, x1] = b.map(v => Math.max(0, Math.min(1000, +v || 0)) / 1000);
        if (x1 < x0) [x0, x1] = [x1, x0];
        if (y1 < y0) [y0, y1] = [y1, y0];
        if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return null;
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    },

    normalize(parsed) {
        const items = (Array.isArray(parsed.items) ? parsed.items : []).map(r => {
            r = r || {};
            const kind = this.KINDS[r.kind] ? r.kind : '';
            const fuel = /^(el|gas|solid)$/.test(String(r.fuel || '')) ? r.fuel : null;
            const conf = +r.confidence;
            const it = {
                kind,
                fuel: kind === 'boiler' ? fuel : null,
                power: kind === 'boiler' ? this.num(r.power) : null,
                vol: (kind === 'tank' || kind === 'exp_tank') ? this.num(r.vol) : null,
                flow: kind === 'hydro' ? this.num(r.flow) : null,
                outputs: kind === 'manifold' ? (Math.round(this.num(r.outputs)) || null) : null,
                label: r.label ? String(r.label).trim() : '',
                note: r.note ? String(r.note).trim() : '',
                box: this.toBox(r.box_2d),
                confidence: isNaN(conf) ? 0.5 : conf,
                edited: false,
            };
            it._orig = this.snap(it);
            return it;
        }).filter(it => it.kind);
        
        items.sort((a, b) => ((a.box ? a.box.y : 1) - (b.box ? b.box.y : 1)) || ((a.box ? a.box.x : 1) - (b.box ? b.box.x : 1)));
        const notes = (Array.isArray(parsed.notes) ? parsed.notes : []).map(s => String(s || '').trim()).filter(Boolean);
        return { items, notes };
    },

    snap(it) {
        return { kind: it.kind, fuel: it.fuel, power: it.power, vol: it.vol, flow: it.flow, outputs: it.outputs };
    },

    edits(it) {
        if (!it._orig) return null;
        const o = it._orig, d = {};
        ['kind', 'fuel', 'power', 'vol', 'flow', 'outputs'].forEach(k => {
            if ((o[k] ?? null) !== (it[k] ?? null)) d[k] = { was: o[k] ?? null, now: it[k] ?? null };
        });
        return Object.keys(d).length ? d : null;
    },

     
    async readOnce(img) {
        const ui = RecognizeUI;
        const data = await ui.askModel([
            { text: 'Разбери этот эскиз котельной по правилам. Верни только JSON.' },
            { inline_data: { mime_type: 'image/jpeg', data: img } },
        ], 'boiler_sketch');
        const cand = data?.candidates?.[0];
        const text = cand?.content?.parts?.[0]?.text;
        if (!text) throw new Error('Разбор эскиза вернулся пустым. Попробуйте ещё раз.');
        const parsed = ui.parseModelJson(text, cand.finishReason);
        return { parsed, warn: !!ui._parseWarning };
    },

    
    
    
    
    
    
    

     
    rawBox(r) {
        const b = this.toBox(r && r.box_2d);
        return b ? { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } : null;
    },

     
    overlap(a, b) {
        const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        const inter = (w > 0 && h > 0) ? w * h : 0;
        const aa = (a.x1 - a.x0) * (a.y1 - a.y0), ab = (b.x1 - b.x0) * (b.y1 - b.y0);
        return { iou: inter / ((aa + ab - inter) || 1), inA: inter / (aa || 1), inB: inter / (ab || 1), aa, ab };
    },

     
    mergeReads(a, b) {
        const wrap = (p) => (Array.isArray(p && p.items) ? p.items : [])
            .filter(r => r && this.KINDS[r.kind]).map(r => ({ r, box: this.rawBox(r), taken: false, group: false }));
        const A = wrap(a), B = wrap(b);
        const conf = (x) => { const c = +x.r.confidence; return isNaN(c) ? 0.5 : c; };

        
        
        const markGroups = (X, Y) => X.forEach(x => {
            if (!x.box) return;
            const inside = Y.filter(y => y.box && y.r.kind === x.r.kind && this.overlap(x.box, y.box).inB >= 0.7
                && this.overlap(x.box, y.box).aa >= 1.5 * this.overlap(x.box, y.box).ab);
            if (inside.length >= 2) x.group = true;
        });
        markGroups(A, B); markGroups(B, A);

        
        const pairs = [];
        A.forEach((x, i) => B.forEach((y, j) => {
            if (x.group || y.group || x.r.kind !== y.r.kind || !x.box || !y.box) return;
            const o = this.overlap(x.box, y.box).iou;
            if (o >= 0.25) pairs.push({ i, j, o });
        }));
        pairs.sort((p, q) => q.o - p.o);
        const matched = [];
        pairs.forEach(p => {
            if (A[p.i].taken || B[p.j].taken) return;
            A[p.i].taken = B[p.j].taken = true;
            matched.push([A[p.i], B[p.j]]);
        });
        
        Object.keys(this.KINDS).forEach(k => {
            const xs = A.filter(x => !x.taken && !x.group && !x.box && x.r.kind === k);
            const ys = B.filter(y => !y.taken && !y.group && !y.box && y.r.kind === k);
            for (let n = 0; n < Math.min(xs.length, ys.length); n++) { xs[n].taken = ys[n].taken = true; matched.push([xs[n], ys[n]]); }
        });

        const FIELD = { power: 'мощность, кВт', vol: 'объём, л', flow: 'расход, м³/ч', outputs: 'выходов' };
        const items = [];
        let conflicts = 0;
        matched.forEach(([x, y]) => {
            const hi = conf(x) >= conf(y) ? x : y, lo = hi === x ? y : x;
            const m = Object.assign({}, hi.r);
            const diff = [];
            Object.keys(FIELD).forEach(f => {
                const vx = this.num(x.r[f]), vy = this.num(y.r[f]);
                if (vx != null && vy != null && vx !== vy) { diff.push(`${FIELD[f]} — ${vx} и ${vy}`); m[f] = this.num(hi.r[f]); }
                else m[f] = vx != null ? vx : vy;
            });
            const fx = /^(el|gas|solid)$/.test(String(x.r.fuel || '')) ? x.r.fuel : null;
            const fy = /^(el|gas|solid)$/.test(String(y.r.fuel || '')) ? y.r.fuel : null;
            if (fx && fy && fx !== fy) { diff.push(`тип котла — ${fx} и ${fy}`); m.fuel = hi.r.fuel; } else m.fuel = fx || fy || null;
            m.label = hi.r.label || lo.r.label || '';
            if (x.box && y.box) {
                m.box_2d = [(x.box.y0 + y.box.y0) / 2, (x.box.x0 + y.box.x0) / 2, (x.box.y1 + y.box.y1) / 2, (x.box.x1 + y.box.x1) / 2].map(v => Math.round(v * 1000));
            }
            if (diff.length) {
                conflicts++;
                m.confidence = 0.5;
                m.note = ('Два чтения разошлись: ' + diff.join('; ') + '. ' + (m.note || '')).trim();
            } else {
                m.confidence = Math.min(1, Math.max(conf(x), conf(y)) + 0.05);
            }
            items.push(m);
        });
        let only = 0, byGroup = 0;
        
        
        
        const coveredBy = (x, others) => others.some(g => g.group && g.box && x.box && g.r.kind === x.r.kind
            && this.overlap(g.box, x.box).inB >= 0.5);
        [[A, B], [B, A]].forEach(([mine, other]) => mine.forEach(x => {
            if (x.taken || x.group) return;
            if (coveredBy(x, other)) {
                byGroup++;
                items.push(Object.assign({}, x.r, { confidence: Math.min(1, conf(x) + 0.05) }));
                return;
            }
            only++;
            items.push(Object.assign({}, x.r, {
                confidence: Math.min(conf(x), 0.6),
                note: ('Найден только при одном из двух чтений — проверьте, есть ли он на эскизе. ' + (x.r.note || '')).trim(),
            }));
        }));

        const seen = new Set(), notes = [];
        [...(a.notes || []), ...(b.notes || [])].forEach(s => {
            const t = String(s || '').trim(), k = t.toLowerCase().replace(/[\s.,-]+/g, '');
            if (t && !seen.has(k)) { seen.add(k); notes.push(t); }
        });
        return { docKind: 'boiler_sketch', items, notes, _merge: { both: matched.length + byGroup, only, conflicts } };
    },

     
    async run(img) {
        const ui = RecognizeUI;
        this.reset();
        this._img = img;
        let parsed = this.cached(img);
        if (parsed) {
            this._fromCache = 1;
        } else {
            ui.setStatus('Читаю эскиз котельной — дважды, чтобы ничего не пропустить…');
            const before = ui._apiCalls || 0;
            const rs = await Promise.allSettled([this.readOnce(img), this.readOnce(img)]);
            this._calls += (ui._apiCalls || 0) - before;
            const ok = rs.filter(r => r.status === 'fulfilled').map(r => r.value);
            
            
            if (!ok.length) throw rs[0].reason;
            const sk = ok.filter(r => this.isSketchResult(r.parsed));
            if (sk.length === 2) {
                parsed = this.mergeReads(sk[0].parsed, sk[1].parsed);
                if (!sk[0].warn && !sk[1].warn) this.remember(img, parsed);
            } else if (sk.length === 1) {
                
                
                parsed = sk[0].parsed;
                parsed._merge = { single: true };
            } else {
                parsed = ok[0].parsed;
            }
        }
        this._readInfo = (parsed && parsed._merge) || null;
        
        
        
        
        if (!this.isSketchResult(parsed)) {
            this._items = [];
            this._notes = [];
            this._warning = 'На снимке не нашлось оборудования котельной — котлов, бойлеров, насосов, гидрострелки.';
            return;
        }
        const n = this.normalize(parsed);
        this._items = n.items;
        this._notes = n.notes;
        if (!this._items.length) {
            this._warning = 'Приборов на снимке не нашлось. Сфотографируйте лист целиком и поровнее — или отметьте приборы вручную.';
        }
    },

    async startReview() {
        RecognizeUI.progressStop();
        RecognizeUI.setStatus('');
        RecognizeUI.step(2);
        RecognizeUI.setHead('sketch');
        const st = app.state || {};
        if (!(st.area > 0) && !(this._area > 0)) this._area = this.areaGuess();
        
        
        
        const sz = await this.imgSize(this._img);
        if (sz && sz.h > sz.w) {
            await this.rotate(true);
            this._autoTurned = true;
        }
        this.renderReview();
    },

    imgSize(b64) {
        return new Promise((res) => {
            const im = new Image();
            im.onload = () => res({ w: im.width, h: im.height });
            im.onerror = () => res(null);
            im.src = 'data:image/jpeg;base64,' + b64;
        });
    },

     
 
 
 
 
 
 
    async rotate(silent) {
        if (!this._img || this._rotating) return;
        this._rotating = true;
        try {
            const turned = await RecognizeUI.turnBase64(this._img);
            if (!turned) return;
            this._img = turned;
            this._items.forEach(it => {
                const b = it.box;
                if (!b) return;
                it.box = { x: 1 - (b.y + b.h), y: b.x, w: b.h, h: b.w };
            });
            this._autoTurned = false;
            if (!silent) this.renderReview();
        } finally {
            this._rotating = false;
        }
    },

    
    
    

     
    readInfoHtml() {
        const m = this._readInfo;
        if (!m || !this._items.length) return '';
        const t = m.single
            ? 'Эскиз прочитан один раз — второе чтение не удалось, проверьте, все ли приборы найдены.'
            : `Эскиз прочитан дважды и сведён: в обоих чтениях совпало ${m.both}` +
              (m.only ? `, только в одном — ${m.only}` : '') +
              (m.conflicts ? `, цифры разошлись у ${m.conflicts}` : '') +
              (m.only || m.conflicts ? ' — они отмечены янтарным, проверьте.' : '.');
        return `<div class="rec-tcheck-sub" style="margin-top:3px">${this.esc(t)}</div>`;
    },

     
 
 
 
 
    howToHtml() {
        const rows = [
            ['▭', 'Котёл', 'прямоугольник, внутри подпись «Эл» или «Газ» и мощность в кВт: «Эл 12».'],
            ['⚙', 'Бойлер', 'цилиндр или овал со змеевиком (спираль, петли) внутри, рядом объём в литрах: «200 л».'],
            ['◎', 'Насос', 'кружок с треугольником внутри. Каждый насос — свой кружок, даже если стоят в ряд.'],
            ['▬', 'Гидрострелка', 'толстая труба между котлами и насосами, рядом расход в м³/ч.'],
            ['○', 'Расширительный бак', 'кружок без треугольника и без змеевика, рядом объём в литрах.'],
        ];
        return `<details class="rs-howto">
            <summary>📐 Как рисовать эскиз, чтобы распознавание работало лучше</summary>
            <div class="rs-howto-body">
              ${rows.map(([ico, name, text]) => `<div class="rs-howto-row"><span class="rs-howto-ico">${ico}</span><div><b>${this.esc(name)}</b> — ${this.esc(text)}</div></div>`).join('')}
              <div class="rs-howto-row"><span class="rs-howto-ico">✎</span><div>Число подписывайте прямо у прибора, а не сбоку списком — надписи на полях в расчёт не попадают.</div></div>
            </div>
          </details>`;
    },

    esc(s) {
        return String(s ?? '').replace(/[&<>"]/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    },

    fmt(n) {
        return (Math.round(n * 10) / 10).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
    },

     
    title(it) {
        switch (it.kind) {
            case 'boiler': {
                const t = it.fuel === 'el' ? 'Электрокотёл' : it.fuel === 'gas' ? 'Газовый котёл'
                    : it.fuel === 'solid' ? 'Твердотопливный котёл' : 'Котёл';
                return t + (it.power ? ` ${this.fmt(it.power)} кВт` : '');
            }
            case 'tank': return 'Бойлер' + (it.vol ? ` ${this.fmt(it.vol)} л` : '');
            case 'hydro': return 'Гидрострелка' + (it.flow ? ` ${this.fmt(it.flow)} м³/ч` : '');
            case 'exp_tank': return 'Расширительный бак' + (it.vol ? ` ${this.fmt(it.vol)} л` : '');
            case 'manifold': return 'Коллектор' + (it.outputs ? ` на ${it.outputs}` : '');
            case 'pump': return 'Насос';
            default: return 'Что это?';
        }
    },

     
    missing(it) {
        if (!it.kind) return 'выберите, что это за прибор';
        if (it.kind === 'boiler') {
            if (!it.fuel) return 'укажите тип котла';
            if (!it.power) return 'впишите мощность';
        }
        return '';
    },

     
 
 
 
 
 
    soft(it) {
        if (it.kind === 'tank' && !it.vol) return 'объём не прочитан — подберём по числу проживающих; впишите, если он есть на эскизе';
        return '';
    },

     
    isSure(it) {
        return !this.missing(it) && !this.soft(it) && (it.edited || it.confidence >= 0.7);
    },

     
 
 
 
 
 
 
 
 
    areaGuess() {
        const sum = (fuel) => this._items.filter(it => it.kind === 'boiler' && it.fuel === fuel && it.power)
            .reduce((a, it) => a + it.power, 0);
        const gas = sum('gas'), el = sum('el');
        const kw = gas || el;
        const maxA = (typeof app !== 'undefined' && app.MAX_AREA) || 360;
        if (!kw) return null;
        let perM2 = 0.1;
        try {
            const st = app.state, was = st.area;
            st.area = 100;
            const q = +app.getHouseHeatLoss() || 0;
            st.area = was;
            if (q > 0) perM2 = q / 100;
        } catch (e) {   }
        const k = gas ? (app.BOILER_RESERVE_K || 1.15) : 1;
        
        
        const a = kw / k / perM2;
        return Math.max(20, Math.min(maxA, Math.floor(a / 5) * 5));
    },

    renderReview() {
        const body = document.getElementById('rec_body');
        if (!body) return;
        const esc = (s) => this.esc(s);
        const st = app.state || {};
        const needArea = !(st.area > 0);

        const boxes = this._items.map((it, i) => {
            if (!it.box) return '';
            const b = it.box;
            const cls = ['rs-box', this.isSure(it) ? 'ok' : 'warn', i === this._sel ? 'sel' : ''].join(' ');
            
            
            const below = b.y < 0.06 ? ' below' : '';
            return `<div class="${cls}" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%"
                        onclick="event.stopPropagation();RecognizeSketch.pick(${i})">
                      <span class="rs-tag${below}">${esc(this.title(it))}</span></div>`;
        }).join('');

        const counts = {};
        this._items.forEach(it => { counts[it.kind] = (counts[it.kind] || 0) + 1; });
        const bad = this._items.filter(it => this.missing(it)).length;
        const unsure = this._items.filter(it => !this.isSure(it)).length;

        const sumLine = Object.keys(this.KINDS).filter(k => counts[k])
            .map(k => `${this.KINDS[k].toLowerCase()}${counts[k] > 1 ? ' ×' + counts[k] : ''}`).join(', ');

        const cards = this._items.map((it, i) => this.cardHtml(it, i)).join('');

        const areaHtml = needArea ? `
            <div class="rs-area">
              <label>Площадь дома, м²
                <input class="rec-f rec-f-s" type="number" min="10" step="1" value="${this._area || ''}"
                       onchange="RecognizeSketch.setArea(this.value)"></label>
              <div class="rec-tcheck-sub">В расчёте площадь не задана, а без неё котёл не подбирается.
                ${this._area ? 'Подставлена оценка: при такой площади расчёт калькулятора даёт мощность котла с эскиза. Поправьте, если знаете точную.' : 'Впишите площадь.'}</div>
            </div>` : '';

        const canApply = this._items.some(it => ['boiler', 'tank', 'hydro'].includes(it.kind) && !this.missing(it))
            && (!needArea || this._area > 0) && !bad;

        const hasBoiler = this._items.some(it => it.kind === 'boiler' && !this.missing(it));
        const anyBoiler = this._items.some(it => it.kind === 'boiler');
        const pv = (hasBoiler && (!needArea || this._area > 0)) ? this.preview()
            : { notes: [], bill: [], err: hasBoiler ? 'Впишите площадь дома — без неё котёл не подбирается.'
                : anyBoiler ? 'Укажите у котла тип и мощность.'
                : 'Для предварительного подбора добавьте котёл.' };
        
        
        const quickAdd = !anyBoiler ? `<div class="rs-quick">Добавьте недостающее:
            <button class="rec-btn-g" onclick="RecognizeSketch.addItem('boiler')">➕ Котёл</button>
            ${this._items.some(it => it.kind === 'tank') ? '' : `<button class="rec-btn-g" onclick="RecognizeSketch.addItem('tank')">➕ Бойлер</button>`}
          </div>` : '';
        const statusHtml = pv.err ? '<div class="rec-tcheck-sub">' + esc(pv.err) + quickAdd + '</div>' : '';
        const billHtml = pv.bill.length ? `<div class="rs-bill"><b>В смету встанет:</b> ${
            pv.bill.map(b => esc((b.q > 1 ? b.q + ' × ' : '') + b.name)).join(' · ')}</div>` : '';
        const missingList = this._items.filter(it => this.missing(it));
        const missingNote = missingList.length
            ? [`Не хватает данных для подбора оборудования. Проверьте карточки ${
                missingList.map(it => this.title(it)).join(', ')}.`]
            : [];
        const pvNotesList = pv.notes.concat(missingNote);
        const pvNotes = pvNotesList.length ? `<div class="rs-pv-notes">${pvNotesList.map(t => `<div>⚠ ${esc(t)}</div>`).join('')}</div>` : '';

        body.innerHTML = `
          <div class="rec-tcheck ${bad || !this._items.length ? 'warn' : 'ok'}" style="display:block">
            <div style="display:flex;gap:10px;align-items:center">
              <div class="rec-tcheck-ico">${bad || !this._items.length ? '!' : '✓'}</div>
              <div style="font-weight:600">На эскизе: ${esc(sumLine || 'ничего не найдено')}</div>
            </div>
            <div class="rec-tcheck-sub" style="margin-top:4px">${!this._items.length
                ? esc(this._warning || 'Приборов не найдено.') + ' Нажмите «➕ Отметить прибор» и обведите котёл, бойлер, насосы — дальше всё как обычно.'
                : bad
                ? `У ${bad} ${RecognizeUI.plural(bad, 'прибора', 'приборов', 'приборов')} не хватает данных — они отмечены на эскизе янтарным. Нажмите на рамку и допишите.`
                : unsure
                    ? `Янтарным — прочитано неуверенно (${unsure}), проверьте. Нажмите на рамку, чтобы поправить.`
                    : 'Нажмите на рамку, чтобы поправить прибор. Обвязку по этим приборам калькулятор соберёт сам.'}</div>
            ${this.readInfoHtml()}
          </div>
          ${this.howToHtml()}
          <div class="rs-wrap">
            <div class="rs-left">
              <div class="rs-col-h">Эскиз</div>
              <div class="rs-toolbar">
                <button class="rec-btn-g ${this._draw ? 'rec-btn-accent' : ''}" onclick="RecognizeSketch.toggleDraw()"
                        title="Прибор не нашёлся — обведите его на эскизе">${this._draw ? '✕ Отменить' : '➕ Отметить прибор'}</button>
                <button class="rec-btn-g" onclick="RecognizeSketch.rotate()"
                        title="Повернуть снимок на 90° — рамки приборов повернутся вместе с ним">⟳ Повернуть</button>
                ${this._draw ? '<span class="rec-tcheck-sub">Обведите прибор на эскизе — протяните рамку</span>'
                    : this._autoTurned ? '<span class="rec-tcheck-sub">Снимок развёрнут — ⟳, если лист лёг не той стороной</span>' : ''}
              </div>
              <div class="rs-stage${this._draw ? ' drawing' : ''}" id="rs_stage" onclick="RecognizeSketch.pick(-1)">
                <img src="data:image/jpeg;base64,${this._img}" alt="эскиз котельной" draggable="false">
                ${boxes}
                <div class="rs-box rs-ghost" id="rs_ghost" style="display:none"></div>
              </div>
            </div>
            <div class="rs-right">
              <div class="rs-col-h">Предварительный подбор</div>
              ${statusHtml}
              ${billHtml}
              ${pvNotes}
            </div>
          </div>
          <div class="rs-bottom">
            <div class="rs-cards">${cards}</div>
            <div class="rs-side">
              ${areaHtml}
              ${this._notes.length ? `<details class="rs-notes"><summary>Надписи на полях — в расчёт не идут (${this._notes.length})</summary>
                  ${this._notes.map(t => `<div>${esc(t)}</div>`).join('')}</details>` : ''}
            </div>
          </div>
          <div class="rec-foot">
            <div class="rec-total">Приборов: <b>${this._items.length}</b></div>
            <button class="rec-btn-g" onclick="RecognizeUI.resetAll()">↩ Другой файл</button>
            <button class="calc-dialog-btn calc-dialog-btn-confirm" ${canApply ? '' : 'disabled'}
                    onclick="RecognizeSketch.apply()">В расчёт</button>
          </div>`;

        this.bindDraw();
        this.mountVoice();
    },

    
    
    
    
    

    KIND_WORDS: [
        ['tank', /бойлер|водонагреват/i],
        ['hydro', /гидрострелк|гидравлическ\S*\s+раздел/i],
        ['exp_tank', /расширительн\S*\s+бак/i],
        ['manifold', /коллектор|гребёнк|гребенк/i],
        ['boiler', /кот[её]л/i],
        ['pump', /насос/i],
    ],

     
    parseVoiceText(text) {
        const raw = ' ' + String(text || '').toLowerCase().replace(/ё/g, 'е') + ' ';
        
        const t = (typeof app !== 'undefined' && app._numeralsToDigits) ? app._numeralsToDigits(raw) : raw;
        const res = {};
        for (const [kind, re] of this.KIND_WORDS) { if (re.test(t)) { res.kind = kind; break; } }
        if (/электр|(?<![а-я])эл(?![а-я])/i.test(t)) res.fuel = 'el';
        else if (/газов|(?<![а-я])газ(?![а-я])/i.test(t)) res.fuel = 'gas';
        else if (/твердотопливн|дров[а-я]*|(?<![а-я])тт(?![а-я])/i.test(t)) res.fuel = 'solid';
        const num = (re) => { const m = t.match(re); return m ? parseFloat(m[1].replace(',', '.')) : null; };
        let v = num(/(\d+(?:[.,]\d+)?)\s*(?:квт|киловатт)/); if (v != null) res.power = v;
        v = num(/(\d+(?:[.,]\d+)?)\s*(?:л|литр[а-я]*)(?![а-я])/); if (v != null) res.vol = v;
        v = num(/(\d+(?:[.,]\d+)?)\s*(?:м3|м³|куб[а-я]*)/); if (v != null) res.flow = v;
        v = num(/(\d+)\s*(?:выход[а-я]*|контур[а-я]*)/); if (v != null) res.outputs = Math.round(v);
        return res;
    },

     
 
 
 
 
    applyVoiceText(i, text) {
        const it = this._items[i];
        if (!it || !String(text || '').trim()) return;
        const r = this.parseVoiceText(text);
        if (!Object.keys(r).length) {
            const mount = document.querySelector(`.rs-voice-mount[data-i="${i}"]`);
            if (mount) {
                const note = document.createElement('div');
                note.className = 'rec-tcheck-sub';
                note.textContent = 'Не разобрал — назовите прибор, тип и число с единицей: «электрический 12 квт».';
                mount.parentElement.appendChild(note);
                setTimeout(() => note.remove(), 4000);
            }
            return;
        }
        if (r.kind && r.kind !== it.kind) {
            it.kind = r.kind;
            if (it.kind !== 'boiler') { it.fuel = null; it.power = null; }
            if (it.kind !== 'tank' && it.kind !== 'exp_tank') it.vol = null;
            if (it.kind !== 'hydro') it.flow = null;
            if (it.kind !== 'manifold') it.outputs = null;
        }
        if (r.fuel && it.kind === 'boiler') it.fuel = r.fuel;
        if (r.power != null && it.kind === 'boiler') it.power = r.power;
        if (r.vol != null && (it.kind === 'tank' || it.kind === 'exp_tank')) it.vol = r.vol;
        if (r.flow != null && it.kind === 'hydro') it.flow = r.flow;
        if (r.outputs != null && it.kind === 'manifold') it.outputs = r.outputs;
        it.edited = true;
        if (r.power != null && !(app.state.area > 0)) this._area = this.areaGuess() || this._area;
        this.renderReview();
    },

     
    mountVoice() {
        const mount = document.querySelector('.rs-voice-mount');
        if (!mount || typeof app === 'undefined' || !app._createVoiceMicButton) return;
        const i = +mount.dataset.i;
        const mic = app._createVoiceMicButton((text) => this.applyVoiceText(i, text));
        if (!mic) return;
        mount.appendChild(mic.micBtn);
        mount.appendChild(mic.micStatus);
    },

    cardHtml(it, i) {
        const esc = (s) => this.esc(s);
        const open = i === this._sel;
        const miss = this.missing(it) || this.soft(it);
        const head = `<div class="rs-card-head" onclick="RecognizeSketch.pick(${open ? -1 : i})">
            <span class="rs-dot ${this.isSure(it) ? 'ok' : 'warn'}"></span>
            <b>${esc(this.title(it))}</b>
            ${it.label ? `<span class="rec-art">«${esc(it.label)}»</span>` : ''}
            ${miss ? `<span class="rs-miss">${esc(miss)}</span>` : ''}
          </div>`;
        if (!open) return `<div class="rs-card">${head}</div>`;

        const opt = (v, t, cur) => `<option value="${v}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${t}</option>`;
        const numIn = (field, val, unit, step) => `<label>${unit}
            <input class="rec-f rec-f-s" type="number" min="0" step="${step || 1}" value="${val ?? ''}"
                   onchange="RecognizeSketch.set(${i}, '${field}', this.value)"></label>`;
        let fields = '';
        if (it.kind === 'boiler') {
            fields = `<label>Тип
                <select class="rec-f" onchange="RecognizeSketch.set(${i}, 'fuel', this.value)">
                  ${opt('', '— выберите —', it.fuel)}${opt('el', 'электрический', it.fuel)}${opt('gas', 'газовый', it.fuel)}${opt('solid', 'твердотопливный', it.fuel)}
                </select></label>${numIn('power', it.power, 'Мощность, кВт', 0.5)}`;
        } else if (it.kind === 'tank') {
            fields = numIn('vol', it.vol, 'Объём, л', 10);
        } else if (it.kind === 'hydro') {
            fields = numIn('flow', it.flow, 'Расход, м³/ч', 0.1);
        } else if (it.kind === 'exp_tank') {
            fields = numIn('vol', it.vol, 'Объём, л', 1);
        } else if (it.kind === 'manifold') {
            fields = numIn('outputs', it.outputs, 'Выходов', 1);
        }
        return `<div class="rs-card open">${head}
            <div class="rs-card-body">
              <label>Прибор
                <select class="rec-f" onchange="RecognizeSketch.set(${i}, 'kind', this.value)">
                  ${it.kind ? '' : opt('', '— выберите —', '')}
                  ${Object.keys(this.KINDS).map(k => opt(k, this.KINDS[k], it.kind)).join('')}
                </select></label>
              ${fields}
              ${it.note ? `<div class="rec-tcheck-sub">${esc(it.note)}</div>` : ''}
              <div class="rs-voice">
                <input class="rec-f rs-voice-input" type="text" placeholder="Или скажите/напишите: «газовый 24 квт», «бойлер 200 литров»"
                       onkeydown="if(event.key==='Enter'){event.preventDefault();RecognizeSketch.applyVoiceText(${i}, this.value); this.value='';}">
                <span class="rs-voice-mount" data-i="${i}"></span>
              </div>
              <div class="rs-card-acts">
                <button class="rec-btn-g" onclick="RecognizeSketch.del(${i})">✕ Убрать прибор</button>
              </div>
            </div></div>`;
    },

    pick(i) {
        if (this._drawJustEnded) { this._drawJustEnded = false; return; }
        if (this._draw) return;
        this._sel = (i >= 0 && i < this._items.length) ? i : -1;
        this.renderReview();
        const card = document.querySelector('.rs-card.open');
        if (card) try { card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
    },

    set(i, field, val) {
        const it = this._items[i];
        if (!it) return;
        if (field === 'kind') {
            it.kind = this.KINDS[val] ? val : '';
            if (it.kind !== 'boiler') { it.fuel = null; it.power = null; }
            if (it.kind !== 'tank' && it.kind !== 'exp_tank') it.vol = null;
            if (it.kind !== 'hydro') it.flow = null;
            if (it.kind !== 'manifold') it.outputs = null;
        } else if (field === 'fuel') {
            it.fuel = /^(el|gas|solid)$/.test(val) ? val : null;
        } else if (field === 'outputs') {
            it.outputs = Math.round(this.num(val)) || null;
        } else {
            it[field] = this.num(val);
        }
        it.edited = true;
        if (field === 'power' && !(app.state.area > 0)) this._area = this.areaGuess() || this._area;
        this.renderReview();
    },

    setArea(v) {
        const n = this.num(v);
        const maxA = (typeof app !== 'undefined' && app.MAX_AREA) || 360;
        this._area = n ? Math.min(maxA, Math.round(n)) : null;
        this.renderReview();
    },

    del(i) {
        const it = this._items[i];
        if (!it) return;
        if (it._orig && !it._hand) this._deleted.push(Object.assign({ label: it.label }, it._orig));
        this._items.splice(i, 1);
        this._sel = -1;
        this.renderReview();
    },

    
    
    

     
    addItem(kind) {
        if (!this.KINDS[kind]) return;
        this._items.push({ kind, fuel: null, power: null, vol: null, flow: null, outputs: null,
            label: '', note: '', box: null, confidence: 1, edited: true, _hand: true });
        this._sel = this._items.length - 1;
        this.renderReview();
        const card = document.querySelector('.rs-card.open');
        if (card) try { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
    },

    toggleDraw() {
        this._draw = !this._draw;
        this._sel = -1;
        this.renderReview();
    },

    bindDraw() {
        const stage = document.getElementById('rs_stage');
        const ghost = document.getElementById('rs_ghost');
        if (!stage || !ghost || !this._draw) return;
        let start = null;
        const at = (e) => {
            const r = stage.getBoundingClientRect();
            return {
                x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
                y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
            };
        };
        const boxOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
        const show = (b) => {
            ghost.style.display = '';
            ghost.style.left = b.x * 100 + '%'; ghost.style.top = b.y * 100 + '%';
            ghost.style.width = b.w * 100 + '%'; ghost.style.height = b.h * 100 + '%';
        };
        stage.onpointerdown = (e) => {
            e.preventDefault();
            start = at(e);
            try { stage.setPointerCapture(e.pointerId); } catch (_) {}
            show({ x: start.x, y: start.y, w: 0, h: 0 });
        };
        stage.onpointermove = (e) => { if (start) show(boxOf(start, at(e))); };
        stage.onpointerup = (e) => {
            if (!start) return;
            const b = boxOf(start, at(e));
            start = null;
            ghost.style.display = 'none';
            
            if (b.w < 0.02 || b.h < 0.02) return;
            const it = { kind: '', fuel: null, power: null, vol: null, flow: null, outputs: null,
                label: '', note: '', box: b, confidence: 1, edited: true, _hand: true };
            this._items.push(it);
            this._draw = false;
            this._drawJustEnded = true;
            this._sel = this._items.length - 1;
            this.renderReview();
            setTimeout(() => { this._drawJustEnded = false; }, 0);
        };
    },

    
    
    

     
    tankFor(vol) {
        const pools = [['optibase', catalog.tanks_optibase || []], ['standard', catalog.tanks_standard || []]];
        let best = null;
        pools.forEach(([type, list]) => list.forEach(t => {
            if (!(t.vol > 0)) return;
            const c = { type, vol: t.vol };
            if (t.vol >= vol) { if (!best || !best.fits || t.vol < best.vol) best = Object.assign(c, { fits: true }); }
            else if (!best || (!best.fits && t.vol > best.vol)) best = Object.assign(c, { fits: false });
        }));
        return best;
    },

     
    gasFor(power, withTank) {
        const list = (catalog.boilers_gas || []).slice().sort((a, b) => a.power - b.power);
        const want = withTank ? 1 : 2;
        return list.find(b => b.power >= power && b.circuits === want)
            || list.find(b => b.power >= power)
            || list[list.length - 1] || null;
    },

     
    billPumpGroups() {
        return (app.currentEquipmentList || [])
            .filter(i => !i.isOpt && /(насосн\S*\s+групп|групп\S*\s+насосн)/i.test(String(i.name || '')) && !/коллектор/i.test(String(i.name || '')))
            .reduce((a, i) => a + Math.max(1, Math.round(+i.q) || 1), 0);
    },

     
 
 
 
 
 
 
    toState(st) {
        const items = this._items.filter(it => !this.missing(it));
        const boilers = items.filter(it => it.kind === 'boiler');
        const tanks = items.filter(it => it.kind === 'tank');
        const hydro = items.find(it => it.kind === 'hydro') || null;
        const pumps = items.filter(it => it.kind === 'pump').length;
        const out = [], notes = [];

        if (!(st.area > 0) && this._area > 0) {
            st.area = this._area;
            out.push(`Площадь дома: ${this._area} м² — оценка, поправьте в расчёте`);
        }

        
        const el = boilers.filter(b => b.fuel === 'el');
        const gas = boilers.filter(b => b.fuel === 'gas');
        const solid = boilers.filter(b => b.fuel === 'solid');
        const fuels = [];
        if (gas.length) fuels.push('gas');
        if (el.length) fuels.push('el');
        if (fuels.length) st.fuels = fuels;

        
        
        
        
        let elMixed = false;
        if (el.length === 1) {
            st.elBoilerPower = el[0].power;
            st.elBoilerCount = null;
            out.push(`Электрокотёл ${this.fmt(el[0].power)} кВт`);
        } else if (el.length > 1) {
            elMixed = el.some(b => b.power !== el[0].power);
            if (elMixed) {
                st.elBoilerPower = null;
                st.elBoilerCount = null;
                out.push(`Электрокотлов: ${el.length}`);
            } else {
                st.elBoilerPower = el[0].power;
                st.elBoilerCount = Math.min(4, el.length);
                out.push(`Электрокотлы: ${el.length} × ${this.fmt(el[0].power)} кВт`);
            }
        } else if (fuels.length) {
            st.elBoilerPower = null;
            st.elBoilerCount = null;
        }
        if (gas.length) {
            const g = this.gasFor(Math.max.apply(null, gas.map(b => b.power)), tanks.length > 0);
            st.swaps = st.swaps || {};
            if (g) st.swaps['gas_boiler_auto'] = g.id;
            out.push(`Газовый котёл ${this.fmt(gas[0].power)} кВт` + (gas.length > 1 ? ` ×${gas.length}` : ''));
            if (g && g.power !== gas[0].power) notes.push(`Газового котла ${this.fmt(gas[0].power)} кВт в линейке нет — взят ближайший: ${g.name}.`);
        } else if (fuels.length && st.swaps) {
            delete st.swaps['gas_boiler_auto'];
        }
        if (solid.length) notes.push('Твердотопливный котёл калькулятор не подбирает — добавьте его в смету вручную.');

        
        
        
        if (tanks.length) {
            const vols = tanks.map(t => t.vol).filter(v => v > 0);
            st.hotWater = true;
            if (!st.res) st.res = 3;
            st.tankMount = 'floor';
            st.tankHeat = 'cos';
            if (vols.length) {
                const vol = Math.max.apply(null, vols);
                const t = this.tankFor(vol);
                if (t) { st.boilerType = t.type; st.tankVol = t.vol; }
                out.push(`Бойлер ${t ? t.vol : this.fmt(vol)} л`);
                if (t && !t.fits) notes.push(`Бойлера на ${this.fmt(vol)} л в каталоге нет — взят самый большой, ${t.vol} л.`);
            } else {
                st.tankVol = null;
                out.push('Бойлер — объём на эскизе не прочитан, калькулятор подобрал по числу проживающих');
            }
            if (tanks.length > 1) notes.push(`На эскизе ${tanks.length} бойлера — калькулятор ставит один; второй добавьте в смету вручную.`);
        }

        if (hydro) {
            st.boilerScheme = 'hydro';
            out.push('Схема с гидрострелкой' + (hydro.flow ? ` (на эскизе ${this.fmt(hydro.flow)} м³/ч)` : ''));
        }

        
        
        
        
        if ((pumps || hydro) && !(st.systems || []).length) {
            st.systems = ['rad'];
            out.push('Отопление: радиаторы — тип отопления в расчёте не был задан, поправьте в левой панели');
        }

        return { out, notes, el, elMixed, hydro, pumps };
    },

     
    billNotes(r) {
        const notes = [];
        const list = (app.currentEquipmentList || []).filter(i => !i.isOpt);
        
        
        
        if (r.el.length > 1 && r.elMixed) {
            const got = list.filter(i => /котёл электрическ|котел электрическ/i.test(String(i.name || '')))
                .map(i => (Math.round(+i.q) > 1 ? Math.round(+i.q) + ' × ' : '') + i.name);
            notes.push(`На эскизе ${r.el.length} электрокотла (${r.el.map(b => this.fmt(b.power) + ' кВт').join(' + ')}), ` +
                `калькулятор по теплопотерям поставил: ${got.join(', ') || 'ничего'}. Если нужны именно такие котлы — замените в смете.`);
        }
        if (r.hydro && !list.some(i => /гидрострел|гидравлическ\S*\s+(стрелк|раздел)/i.test(String(i.name || '')))) {
            notes.push('Гидрострелка встанет в смету, когда в расчёте будут системы отопления — радиаторы или тёплый пол (левая панель, «Тип отопления»).');
        }
        if (r.pumps) {
            const groups = this.billPumpGroups();
            if (groups !== r.pumps) {
                notes.push(`Насосов на эскизе: ${r.pumps}, насосных групп в смете: ${groups}. Группы подбираются по системам дома — радиаторы и тёплый пол по этажам; задайте их в левой панели.`);
            }
        }
        return notes;
    },

     
 
 
 
 
 
 
    preview() {
        const key = JSON.stringify([this._items.map(it => this.snap(it)), this._area]);
        if (this._pv && this._pvKey === key) return this._pv;
        const pv = { notes: [], bill: [], err: '' };
        const st = app.state;
        const snapshot = JSON.parse(JSON.stringify(st));
        app._cheapComparing = true;
        try {
            const r = this.toState(st);
            app._boilerRangeCache = null;
            app.render(true);
            pv.notes = r.notes.concat(this.billNotes(r));
            pv.bill = (app.currentEquipmentList || [])
                .filter(i => !i.isOpt && /котёл|котел|бойлер|водонагреват|гидрострел|гидравлическ\S*\s+раздел|(насосн\S*\s+групп|групп\S*\s+насосн)/i.test(String(i.name || ''))
                    && !/коллектор|кронштейн|комплект|бак для/i.test(String(i.name || '')))
                .map(i => ({ q: Math.max(1, Math.round(+i.q) || 1), name: String(i.name || '') }));
        } catch (e) {
            console.warn('[эскиз] пробный расчёт:', e);
            pv.err = 'Не удалось рассчитать предварительный состав оборудования.';
        } finally {
            Object.keys(st).forEach(k => { if (!(k in snapshot)) delete st[k]; });
            Object.assign(st, snapshot);
            app._boilerRangeCache = null;
            try { app.render(true); } catch (e) {   }
            app._cheapComparing = false;
        }
        this._pv = pv; this._pvKey = key;
        return pv;
    },

    apply() {
        const st = app.state;
        this._undo = JSON.parse(JSON.stringify({
            fuels: st.fuels || [], elBoilerPower: st.elBoilerPower ?? null, elBoilerCount: st.elBoilerCount ?? null,
            gasSwap: (st.swaps || {})['gas_boiler_auto'] ?? null,
            hotWater: st.hotWater, res: st.res, tankVol: st.tankVol ?? null,
            boilerType: st.boilerType, tankMount: st.tankMount, tankHeat: st.tankHeat,
            boilerScheme: st.boilerScheme, area: st.area, systems: st.systems || [],
        }));

        const r = this.toState(st);

        RecognizeUI.step(3);
        this.archive();

        app.syncUI();
        app.render();
        if (typeof app.saveState === 'function') app.saveState();

        const notes = r.notes.concat(this.billNotes(r));

        const undoBtn = document.getElementById('rec_undo_sketch');
        if (undoBtn) undoBtn.style.display = '';

        RecognizeUI.dropDraft();
        RecognizeUI.clearFileState();
        this.reset();
        const panel = document.getElementById('panel_recognize');
        if (panel) panel.innerHTML = '';
        RecognizeUI.close();

        app.alert('В расчёт перенесено:\n' + r.out.map(s => '• ' + s).join('\n') +
            (notes.length ? '\n\nПроверьте:\n' + notes.map(s => '• ' + s).join('\n') : '') +
            '\n\nОбвязка котельной собрана по этим приборам. Вернуть как было — кнопка «↶ Вернуть котельную» во вкладке распознавания.', 'Готово');
    },

    async undoApply() {
        if (!this._undo || typeof app === 'undefined') return;
        if (!await app.confirm('Вернуть котлы, бойлер, тип отопления и схему котельной такими, какими они были до переноса с эскиза?')) return;
        const u = this._undo, st = app.state;
        st.fuels = u.fuels; st.elBoilerPower = u.elBoilerPower; st.elBoilerCount = u.elBoilerCount ?? null;
        st.swaps = st.swaps || {};
        if (u.gasSwap) st.swaps['gas_boiler_auto'] = u.gasSwap; else delete st.swaps['gas_boiler_auto'];
        st.hotWater = u.hotWater; st.res = u.res; st.tankVol = u.tankVol;
        st.boilerType = u.boilerType; st.tankMount = u.tankMount; st.tankHeat = u.tankHeat;
        st.boilerScheme = u.boilerScheme; st.area = u.area;
        if (u.systems) st.systems = u.systems;
        this._undo = null;
        app.syncUI();
        app.render();
        if (typeof app.saveState === 'function') app.saveState();
        const b = document.getElementById('rec_undo_sketch');
        if (b) b.style.display = 'none';
        app.alert('Котельная возвращена.');
    },

     
    async archive() {
        try {
            const ui = RecognizeUI;
            const urow = (typeof app.accessUserRow === 'function')
                ? (app.accessUserRow() || {}) : (app._currentUserRow || {});
            const payload = {
                user: ui.userKey(),
                region: urow.region || '',
                distributorId: urow.distributor_id || (app.state && app.state.distributorId) || '',
                source: 'boiler_sketch',
                fileName: 'Эскиз котельной · ' + (ui._fileName || ''),
                mode: 'sketch',
                counts: {
                    recognized: this._items.filter(it => !it._hand).length + this._deleted.length,
                    applied: this._items.filter(it => !this.missing(it)).length,
                    replaced: this._items.filter(it => it._hand || this.edits(it)).length + this._deleted.length,
                    fromMemory: 0, noMatch: 0,
                },
                calcId: app.state.calc_id || null,
                projectName: app.state.projectName || '',
                calls: this._calls || 0,
                fromCache: this._fromCache || 0,
                result: this._items.map(it => ({
                    kind: it.kind, fuel: it.fuel, power: it.power, vol: it.vol, flow: it.flow,
                    outputs: it.outputs, label: it.label, box: it.box, hand: it._hand || undefined,
                    edits: this.edits(it) || undefined,
                })).concat(this._deleted.map(o => Object.assign({ deleted: true }, o))),
            };
            if (this._img) { payload.file = true; payload.fileExt = 'jpg'; payload.fileData = this._img; }
            await fetch('https://proxy.heatcalc.ru/recognize_archive.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
        } catch (e) {
            console.warn('Эскиз не заархивирован:', e.message);
        }
    },
};

 
 
 
 


window.RecognizeSketch = RecognizeSketch;
