 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
const PayReadiness = {
    DAY: 86400000,
    
    LS_KEY: 'pay_readiness_inputs',
    DEFAULTS: { proPrice: 1290, shopPrice: 5900, conv: 20 },

    _data: null,
    _loading: false,
    _error: null,
    _view: null,
    _heatFilter: 'hot',

    
    
    
    
    HOT_FROM: 6,
    WARM_FROM: 3,

    heatOf: function (p) {
        let s = 0;
        if (p.est30 >= 3) s += 3; else if (p.est30 >= 1) s += 2;
        if (p.invoices > 0) s += 3;
        if (p.days >= 3) s += 2;
        if (p.active7) s += 1;
        if (p.maxEst >= 500000) s += 1;
        return s;
    },
    levelOf: function (score) { return score >= this.HOT_FROM ? 'hot' : (score >= this.WARM_FROM ? 'warm' : 'cold'); },

    regionGroup: function (r) {
        const s = String(r || '').toLowerCase();
        if (!s.trim()) return 'Не указан';
        if (s.indexOf('москв') >= 0) return 'Москва и область';
        if (s.indexOf('санкт') >= 0 || s.indexOf('ленинград') >= 0) return 'Санкт-Петербург и область';
        if (s.indexOf('калинин') >= 0) return 'Калининградская область';
        return 'Другие регионы';
    },

    roleOf: function (types) {
        const a = Array.isArray(types) ? types : [];
        const sell = a.indexOf('Продавец') >= 0, inst = a.indexOf('Монтажник') >= 0;
        if (sell && inst) return 'both';
        if (sell) return 'seller';
        if (inst) return 'installer';
        return 'unknown';
    },
    ROLE_LABEL: { seller: 'Продавец', installer: 'Монтажник', both: 'Продавец и монтажник', unknown: 'Не указано' },
    
    OFFER: { seller: 'shop', both: 'shop', installer: 'pro', unknown: 'pro' },

    median: function (arr) {
        const a = arr.filter(x => isFinite(x)).sort((x, y) => x - y);
        if (!a.length) return null;
        const m = a.length >> 1;
        return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    },

     
 
 
 
    
    
    eventOf: function (e) {
        const [src, encoded] = String(e.src || '').split('|q1:');
        if (encoded == null || !src.startsWith('КП · ')) return e;
        const [calc, area, floors, eq, works, items, jobs, codes] = encoded.split(':');
        const result = { ...e, src };
        if (!/^[\w-]{1,36}$/.test(calc)) return result;
        const snapshot = result.snapshot = { calc };
        if (![area, floors, eq, works, items, jobs].every(n => /^\d{1,12}(\.\d+)?$/.test(n || ''))) return result;
        const names = {
            E: ['Электрокотёл','кВт'], G: ['Газовый котёл','кВт'], K: ['Котёл','кВт'], B: ['Котлы','шт.'],
            T: ['Водяной тёплый пол','м²'], F: ['Электрический тёплый пол'], R: ['Радиаторы','шт.'],
            C: ['Конвекторы','шт.'], H: ['Приборы отопления','шт.'], W: ['Горячая вода','л'],
            A: ['Управление отоплением'], P: ['Разводка воды'], I: ['Ввод воды'], S: ['Канализация'],
            D: ['Снеготаяние'], V: ['Стабилизация напряжения'], L: ['Запуск котельной'], X: ['Проверка герметичности']
        };
        const systems = [];
        for (const [, code, value] of (codes || '').matchAll(/([A-Z])(\d+(?:\.\d+)?)?/g)) {
            const info = names[code];
            if (info) systems.push(info[0] + (value && info[1] ? ' ' + Number(value).toLocaleString('ru-RU') + ' ' + info[1] : ''));
        }
        Object.assign(snapshot, { area:+area, floors:+floors, eq:+eq, works:+works, items:+items, jobs:+jobs, systems });
        return result;
    },

    analyze: function (raw) {
        if (raw.events) raw = { ...raw, events:raw.events.map(e => this.eventOf(e)) };
        const now = raw.now || Date.now();
        const t = x => { const v = x ? new Date(x).getTime() : NaN; return isFinite(v) ? v : null; };
        const people = (raw.users || [])
            .filter(u => u.account_type !== 'admin' && u.account_type !== 'viewer' && !u.is_blocked)
            .map(u => ({
                id: u.id, auth: u.auth_user_id,
                name: [u.last_name, u.first_name].filter(Boolean).join(' ') || u.username || u.email || '—',
                email: u.email || '',
                first: u.first_name || '',
                rawRegion: u.region || '',
                type: u.account_type || '',
                role: this.roleOf(u.activity_types),
                region: this.regionGroup(u.region),
                city: u.city || u.region || '',
                dist: u.distributor_id || null,
                reg: t(u.registered_at) || t(u.created_at),
                last: t(u.last_visited),
                days: +u.sess_days || 0,
                est: 0, est30: 0, maxEst: 0, estSum: 0, invoices: 0, payReq: 0, paid: 0
            }));
        const byId = {}, byAuth = {};
        people.forEach(p => { byId[p.id] = p; if (p.auth) byAuth[p.auth] = p; });

        const estSums = [], workSums = [];
        (raw.estimates || []).forEach(e => {
            const p = byId[e.user_id];
            if (!p) return;
            p.est++;
            const sum = +e.total_sum || 0;
            if (t(e.created_at) > now - 30 * this.DAY) p.est30++;
            if (sum > p.maxEst) p.maxEst = sum;
            p.estSum += sum;
            if (sum > 0) estSums.push(sum);
            if (+e.works_sum > 0) workSums.push(+e.works_sum);
        });
        (raw.invoices || []).forEach(i => { const p = byAuth[i.user_id]; if (p) p.invoices++; });
        (raw.payments || []).forEach(x => {
            const p = byId[x.user_id] || byAuth[x.user_id];
            if (!p) return;
            if (x.status === 'paid' && +x.paid_rub > 0) p.paid++; else if (x.status === 'requested') p.payReq++;
        });

        people.forEach(p => {
            p.active30 = !!(p.last && p.last > now - 30 * this.DAY);
            p.active7 = !!(p.last && p.last > now - 7 * this.DAY);
            p.score = this.heatOf(p);
            p.level = this.levelOf(p.score);
            p.offer = this.OFFER[p.role];
        });

        const step = (id, label, test) => {
            const members = new Set(people.filter(test).map(p => p.id));
            return { id, label, n:members.size, members };
        };
        const funnel = [
            step('reg','Всего профилей', () => true),
            step('act','Заходили за 30 дней', p => p.active30),
            step('est','Сохранили смету', p => p.est > 0),
            step('est30','Смета за последние 30 дней', p => p.est30 > 0),
            step('inv','Отправили КП или счёт', p => p.invoices > 0),
            step('req','Нажали «Я оплатил»', p => p.payReq > 0 || p.paid > 0),
            step('paid','Оплатили', p => p.paid > 0)
        ];

        const group = (keyFn, labelFn) => {
            const m = {};
            people.forEach(p => {
                const k = keyFn(p);
                const g = m[k] || (m[k] = { key: k, label: labelFn(k), n: 0, hot: 0, warm: 0, est: 0, inv: 0 });
                g.n++; if (p.level === 'hot') g.hot++; if (p.level === 'warm') g.warm++;
                g.est += p.est; g.inv += p.invoices;
            });
            return Object.keys(m).map(k => m[k]).sort((a, b) => (b.hot * 3 + b.warm) - (a.hot * 3 + a.warm) || b.n - a.n);
        };
        const distName = {};
        (raw.distributors || []).forEach(d => { distName[d.id] = d.company_name || 'Без названия'; });

        return {
            sales: { users: raw.users || [], estimates: raw.estimates || [], payments: raw.payments, events: raw.events },
            now, people, funnel,
            byRole: group(p => p.role, k => this.ROLE_LABEL[k]),
            byRegion: group(p => p.region, k => k),
            byDist: group(p => p.dist || 'none', k => k === 'none' ? 'Без дистрибьютора' : (distName[k] || 'Дистрибьютор')),
            medianEst: this.median(estSums),
            medianWorks: this.median(workSums),
            estCount: estSums.length,
            payments: raw.payments || null,
            path: this.pathOf(raw.events, people)
        };
    },

     
 
 
 
 
 
    pathOf: function (events, people) {
        if (!events) return null;
        events = events.filter(e => !(e.kind==='seen' && e.src?.startsWith('КП · ')) && !e.src?.startsWith('КП · заявка · ') && !e.src?.startsWith('КП · ответ · ') && !e.src?.startsWith('КП · возврат · '));
        const byId = {};
        people.forEach(p => { byId[p.id] = p; });
        const STEPS = [['seen', 'Увидели закрытое (замок, проба)'], ['tariff_open', 'Открыли окно тарифа'], ['pay_open', 'Открыли окно оплаты']];
        const who = {}, bySrc = {};
        STEPS.forEach(s => { who[s[0]] = new Set(); });
        events.forEach(e => {
            if (!Object.hasOwn(who, e.kind)) return;
            who[e.kind].add(e.user_id);
            const key = e.kind + '|' + (e.src || '—');
            (bySrc[key] || (bySrc[key] = { kind: e.kind, src: e.src || '—', users: new Set() })).users.add(e.user_id);
        });
        const inLog = new Set(); STEPS.forEach(s => who[s[0]].forEach(u => inLog.add(u)));
        const ppl = Array.from(inLog).map(id => byId[id]).filter(Boolean);
        who.req = new Set(ppl.filter(p => p.payReq > 0 || p.paid > 0).map(p => p.id));
        who.paid = new Set(ppl.filter(p => p.paid > 0).map(p => p.id));
        const steps = [...STEPS, ['req','Нажали «Я оплатил»'], ['paid','Оплатили']].map(([id,label]) =>
            ({ id, label, n:who[id].size, members:who[id] }));
        const srcs = Object.values(bySrc).map(s => ({ kind:s.kind, src:s.src, n:s.users.size, members:s.users }))
            .sort((a,b) => b.n - a.n).slice(0,25);
        const first = events.reduce((m, e) => { const t = new Date(e.created_at).getTime(); return t && (m === null || t < m) ? t : m; }, null);
        return { steps, srcs, first, total: events.length };
    },

     
 
 
 
 
    forecast: function (a, inp) {
        const conv = Math.max(0, Math.min(100, +inp.conv || 0)) / 100;
        const live = p => p.level !== 'cold';
        const proPool = a.people.filter(p => live(p) && p.offer === 'pro').length;
        const shopDist = {};
        a.people.forEach(p => { if (live(p) && p.offer === 'shop' && p.dist) shopDist[p.dist] = (shopDist[p.dist] || 0) + 1; });
        const shopPool = Object.keys(shopDist).filter(k => shopDist[k] >= 2).length;
        const proN = Math.round(proPool * conv), shopN = Math.round(shopPool * conv);
        const pro = proN * (+inp.proPrice || 0), shop = shopN * (+inp.shopPrice || 0);
        return { proPool, shopPool, proN, shopN, pro, shop, total: pro + shop };
    },

    
    
    _days: 30,
    _segment: 'all',
    salesOf: function (raw, days, segment, now, stages) {
        const msk = 3 * 3600000;
        const start = days ? (Math.floor((now + msk) / this.DAY) - days + 1) * this.DAY - msk : -Infinity;
        const inRange = value => {
            const t = Date.parse(value);
            return Number.isFinite(t) && t >= start && t <= now;
        };
        const ids = new Map(), auth = new Map(), registered = new Map();
        const matches = u => segment === 'all' || (segment === 'shop' ? !!u.distributor_id : !u.distributor_id);
        for (const u of raw.users) {
            if (!u.id) continue;
            ids.set(u.id, u);
            if (u.auth_user_id) auth.set(u.auth_user_id, u);
            if (!matches(u) || u.is_blocked || ['admin','viewer','manager','super_admin'].includes(u.account_type)) continue;
            if (inRange(u.registered_at)) registered.set(u.id, u);
        }
        const bank=new Set(), qrShown=new Set(), issued=new Set(), requested=new Set();
        const tried = new Set(), saved = new Set(), previews = new Set(), clicks = new Set(), paid = new Set(), pending = new Set();
        for (const u of registered.values()) if (+u.calc_used > 0) tried.add(u.id);
        for (const e of raw.estimates) {
            if (registered.has(e.user_id) && +e.total_sum > 0) {
                saved.add(e.user_id);
                tried.add(e.user_id);
            }
        }
        for (const event of raw.events || []) {
            const e = this.eventOf(event);
            if (e.kind==='seen' && registered.has(e.user_id) && inRange(e.created_at)) {
                if (e.src==='КП · расчёт') tried.add(e.user_id);
                if (e.src?.startsWith('КП · банк · ')) bank.add(e.user_id);
                if (e.src?.startsWith('КП · QR · ')) qrShown.add(e.user_id);
                if (e.src?.startsWith('КП · экспорт · ')) issued.add(e.user_id);
            }
            if (e.kind === 'tariff_open' && ['Предпросмотр КП', 'КП · предпросмотр'].includes(e.src)
                && registered.has(e.user_id) && inRange(e.created_at)) previews.add(e.user_id);
            if (e.kind === 'pay_open' && !e.src?.startsWith('КП · заявка · ') && registered.has(e.user_id)) clicks.add(e.user_id);
        }
        let rub = 0, payments = 0, unlinked = 0;
        const buyers = new Set();
        for (const x of raw.payments || []) {
            const u = ids.get(x.user_id) || auth.get(x.user_id);
            if (segment !== 'all' && (!u || !matches(u))) continue;
            const member = u && registered.has(u.id);
            if (member && x.status === 'requested') pending.add(u.id);
            if (member && x.source==='site' && ['requested','paid','rejected'].includes(x.status) && inRange(x.created_at)) requested.add(u.id);
            if (x.status !== 'paid' || !(+x.paid_rub > 0)) continue;
            if (member) paid.add(u.id);
            if (!inRange(x.paid_at)) continue;
            payments++;
            rub += +x.paid_rub;
            if (u) buyers.add(u.id); else unlinked++;
        }
        if (stages) Object.assign(stages, {
            registered: new Set(registered.keys()), tried, saved, previews, clicks, paid, pending, buyers,
            bank, qrShown, issued, requested,
            unpaid: new Set([...clicks].filter(id => !paid.has(id)))
        });
        return {
            registered: registered.size, tried: tried.size, saved: saved.size,
            previews: raw.events ? previews.size : null,
            clicks: raw.events ? clicks.size : null, paid: raw.payments ? paid.size : null,
            pending: raw.payments ? pending.size : null,
            revenue: raw.payments ? { buyers: buyers.size, payments, rub, unlinked } : null
        };
    },

    
    
    quoteOf: function (raw, days, segment, now, stages) {
        if (!raw.events) return null;
        const msk = 3 * 3600000;
        const start = days ? (Math.floor((now + msk) / this.DAY) - days + 1) * this.DAY - msk : -Infinity;
        const users = new Map(), auth = new Map();
        for (const u of raw.users) {
            if (!u.id || u.is_blocked || ['admin','viewer','manager','super_admin'].includes(u.account_type)) continue;
            if (segment !== 'all' && !!u.distributor_id !== (segment === 'shop')) continue;
            users.set(u.id, u);
            if (u.auth_user_id) auth.set(u.auth_user_id, u.id);
        }
        
        
        const day = t => Math.floor((t + msk) / this.DAY);
        const byUser = id => users.has(id) ? id : auth.get(id);
        const first = (map, key, time) => map.set(key, Math.min(time, map.get(key) ?? Infinity));
        const views = new Map(), legacy = new Set(), links = new Map(), buttons = [];
        const answers = new Map(), returns = [];
        const activity = new Map(), requestEvents = new Map();
        const remember = (id, item) => {
            if (!activity.has(id)) activity.set(id, []);
            activity.get(id).push(item);
        };
        for (const event of raw.events) {
            const e = this.eventOf(event);
            const id = byUser(e.user_id), t = Date.parse(e.created_at);
            if (!id || !Number.isFinite(t) || t < start || t > now) continue;
            
            if (e.kind === 'seen') {
                if (e.src?.startsWith('КП · возврат · ') && e.snapshot?.calc) {
                    const [token,action,no,value,plan] = e.src.slice('КП · возврат · '.length).split(':');
                    if (!/^[a-z0-9]{6,20}$/.test(token)) continue;
                    const visit = [id,e.snapshot.calc,token].join('|');
                    returns.push({ id,t,visit,action,attempt:/^[1-9][0-9]*$/.test(no || '') ? visit+'|'+no : null,
                        group:value,plan,request:value,snapshot:e.snapshot });
                    continue;
                }
                const m = /^КП · ответ · ([a-z]+) · (object|sub)$/.exec(e.src || '');
                if (m && Object.hasOwn(this.reasons,m[1]) && (!answers.has(id) || answers.get(id).t < t))
                    answers.set(id,{kind:'answer', reason:m[1], group:m[2], t, snapshot:e.snapshot});
                continue;
            }
            if (e.kind === 'tariff_open') {
                if (e.src === 'КП · предпросмотр') {
                    first(views, id, t);
                    remember(id, { kind:'view', t, snapshot:e.snapshot });
                }
                else if (e.src === 'Предпросмотр КП') {
                    legacy.add(id);
                    remember(id, {kind:'legacy', t});
                }
            } else if (e.kind === 'pay_open') {
                const match = /^КП · (смета|подписка|заявка) · (.+)$/.exec(e.src || '');
                if (!match) continue;
                if (match[1] === 'заявка') {
                    const key = id + '|' + match[2];
                    links.set(key, t);
                    requestEvents.set(key, e.snapshot);
                }
                else buttons.push({ id, t, snapshot:e.snapshot, plan: match[2], group: match[1] === 'смета' ? 'object' : 'sub' });
            }
        }
        const bucket = () => ({ clicks: new Set(), paid: new Set(), waiting: new Set() });
        const all = bucket(), split = { object: bucket(), sub: bucket() };
        const intent = new Map();
        for (const b of buttons) {
            if (!views.has(b.id) || b.t < views.get(b.id)) continue;
            const key = b.id + '|' + b.plan;
            if (!intent.has(key)) intent.set(key, []);
            intent.get(key).push(b);
            remember(b.id, { ...b, kind:'click' });
            all.clicks.add(b.id);
            split[b.group].clicks.add(b.id);
        }
        
        
        for (const x of raw.payments || []) {
            const id = byUser(x.user_id);
            const request = requestEvents.get(id + '|' + x.id);
            
            const click = intent.get(id + '|' + x.plan)?.find(b => b.t <= Date.parse(x.created_at)
                && (!request || !b.snapshot || b.snapshot.calc === request.calc));
            const linked = links.get(id + '|' + x.id);
            const created = Date.parse(x.created_at), paid = Date.parse(x.paid_at);
            if (!id || !x.id || !click || linked == null || !(created >= click.t && created <= linked)) continue;
            const confirmed = x.status === 'paid' && Number(x.paid_rub) > 0 && day(paid) >= day(click.t) && day(paid) <= day(now);
            remember(id, { kind:'request', t:created, plan:x.plan, group:click.group, status:confirmed ? 'paid' : x.status === 'paid' ? 'unknown' : x.status,
                amount:confirmed ? Number(x.paid_rub) : 0, snapshot:request });
            for (const target of [all, split[click.group]]) {
                if (x.status === 'requested') target.waiting.add(id);
                if (confirmed) target.paid.add(id);
            }
        }
        const minus = (a,b) => new Set([...a].filter(id => !b.has(id)));
        if (stages) {
            this.collectReturns(returns,raw.payments,byUser,day,now,stages);
            stages.answers = answers;
            stages.respondents = new Set(answers.keys());
            for (const reason of Object.keys(this.reasons)) stages['reason-'+reason] = new Set();
            for (const [id,a] of answers) stages['reason-'+a.reason].add(id);
            stages.activity = activity;
            stages.qViews = new Set(views.keys());
            stages.qLegacy = legacy;
            stages.qSkipped = minus(stages.qViews, all.clicks);
            for (const [prefix, bucket] of [['q',all], ['object',split.object], ['sub',split.sub]]) {
                stages[prefix+'Clicks'] = bucket.clicks;
                stages[prefix+'Paid'] = bucket.paid;
                stages[prefix+'Unpaid'] = minus(bucket.clicks, bucket.paid);
                stages[prefix+'Waiting'] = minus(bucket.waiting, bucket.paid);
            }
        }
        const totals = b => ({
            clicks: b.clicks.size,
            paid: raw.payments ? b.paid.size : null,
            waiting: raw.payments ? [...b.waiting].filter(id => !b.paid.has(id)).length : null
        });
        return { views: views.size, legacy: legacy.size, ...totals(all), object: totals(split.object), sub: totals(split.sub) };
    },

    
    
    collectReturns: function (rows, payments, byUser, day, now, stages) {
        const people = new Map(), visits = new Map(), opens = new Map(), requests = new Map();
        const remember = (id, item) => {
            if (!people.has(id)) people.set(id, []);
            people.get(id).push(item);
        };
        
        
        const shown = new Set();
        for (const r of rows) {
            if (r.action === 'shown') shown.add(r.visit);
            if (r.action === 'shown' || r.action === 'closed') {
                remember(r.id,{kind:r.action, t:r.t, snapshot:r.snapshot});
            }
        }
        for (const r of rows) {
            if (!['edit','view'].includes(r.action)) continue;
            visits.set(r.visit,r);
            remember(r.id,{kind:'return', via:r.action, matched:shown.has(r.visit), t:r.t, snapshot:r.snapshot});
        }
        for (const r of rows) {
            if (r.action !== 'open' || !visits.has(r.visit) || !r.attempt || !r.plan || !['object','sub'].includes(r.group)) continue;
            
            
            const via = visits.get(r.visit).action;
            opens.set(r.attempt,{...r,via});
            remember(r.id,{kind:'open', via, group:r.group, plan:r.plan, t:r.t, snapshot:r.snapshot});
        }
        for (const r of rows) {
            const o = opens.get(r.attempt);
            if (!o) continue;
            if (r.action === 'link') remember(r.id,{kind:'link', via:o.via, group:o.group, plan:o.plan, t:r.t, snapshot:r.snapshot});
            if (r.action === 'request' && r.request) requests.set(r.id + '|' + r.request,{...o,recorded:r.t});
        }
        
        
        const accounted = new Set();
        for (const p of payments || []) {
            const id = byUser(p.user_id), o = requests.get(id + '|' + p.id);
            if (!id || !p.id || !o || o.plan !== p.plan) continue;
            const t = Date.parse(p.created_at), paid = Date.parse(p.paid_at);
            if (!(t >= o.t && t <= o.recorded)) continue;
            const amount = Number(p.paid_rub);
            const ok = p.status === 'paid' && Number.isFinite(amount) && amount > 0
                && day(paid) >= day(o.t) && day(paid) <= day(now);
            if (ok) {
                if (accounted.has(p.id)) continue;
                accounted.add(p.id);
            }
            remember(id,{kind:'request', via:o.via, t, group:o.group, plan:o.plan, snapshot:o.snapshot,
                amount:ok ? amount : 0, status:ok ? 'paid' : p.status === 'paid' ? 'unknown' : p.status});
        }
        stages.returnActivity = people;
        const select = filter => new Set([...people].filter(([,events]) => events.some(filter)).map(([id]) => id));
        stages.retShown = select(e => e.kind === 'shown');
        stages.retClosed = select(e => e.kind === 'closed');
        stages.retConverted = select(e => e.kind === 'return' && e.matched);
        stages.retUsers = select(e => e.kind === 'return');
        stages.returnSales = {};
        for (const [prefix,via] of [['retEdit','edit'],['retView','view']]) {
            stages[prefix] = select(e => e.kind === 'return' && e.via === via);
            stages[prefix+'Paid'] = select(e => e.status === 'paid' && e.via === via);
            for (const [suffix,group] of [['ObjectPaid','object'],['SubPaid','sub']]) {
                const key = prefix + suffix;
                const buyers = stages[key] = new Set();
                const sales = stages.returnSales[key] = { purchases:0, kopecks:0 };
                for (const id of stages[prefix+'Paid']) {
                    for (const e of people.get(id)) {
                        if (e.status !== 'paid' || e.via !== via || e.group !== group) continue;
                        buyers.add(id);
                        sales.purchases++;
                        sales.kopecks += Math.round(e.amount * 100);
                    }
                }
            }
        }
        stages.retOpen = select(e => e.kind === 'open');
        stages.retLink = select(e => e.kind === 'link');
        stages.retPaid = select(e => e.status === 'paid');
        stages.retWaiting = select(e => e.status === 'requested');
        stages.retUnpaid = new Set(stages.retLink);
        for (const id of stages.retPaid) {
            stages.retWaiting.delete(id);
            stages.retUnpaid.delete(id);
        }
    },

    paymentRub: function (kopecks) {
        return (kopecks / 100).toLocaleString('ru-RU', { minimumFractionDigits:kopecks % 100 ? 2 : 0, maximumFractionDigits:2 }) + ' ₽';
    },

    returnsHtml: function (s, payments) {
        const title = '<strong>Возврат к незавершённой смете</strong>';
        if (!s.returnActivity) return '<section class="pr-quote">' + title + '<div class="ad-warn">Журнал переходов недоступен.</div></section>';
        const n = s.retUsers.size, seen = s.retShown.size, converted = s.retConverted.size;
        const count = (id,label) => this.stageButton(id,label,s[id].size);
        const pct = (value,base) => !base ? '—' : (value && 100*value/base < 0.1 ? '&lt;0,1' :
            (100*value/base).toLocaleString('ru-RU',{maximumFractionDigits:1})) + ' %';
        const ratio = value => n ? pct(value,n) + ' от вернувшихся' : '—';
        const buttonRow = (key,label) => {
            const paidKey = key + 'Paid';
            const object = s.returnSales[key+'ObjectPaid'], sub = s.returnSales[key+'SubPaid'];
            const product = (suffix,name,totals) => payments
                ? this.stageButton(key+suffix,name+' после «'+label+'»',totals.purchases)
                    + '<small>' + this.paymentRub(totals.kopecks) + '</small>'
                : '—';
            return `<tr><th scope="row">${label}</th>
                <td data-l="Нажали">${count(key,'Нажали «'+label+'»')}</td>
                <td data-l="Оплатили">${payments ? count(paidKey,'Оплатили после «'+label+'»') : '—'}</td>
                <td data-l="Конверсия">${payments ? pct(s[paidKey].size,s[key].size) : '—'}</td>
                <td data-l="Разовые сметы">${product('ObjectPaid','Разовые сметы',object)}</td>
                <td data-l="Подписки">${product('SubPaid','Подписки',sub)}</td>
                <td data-l="Выручка">${payments ? this.paymentRub(object.kopecks + sub.kopecks) : '—'}</td></tr>`;
        };
        return `<section class="pr-quote" id="pr_returns">
            ${title}
            <div class="pr-legend">Уникальные клиенты за период. Нажмите на число, чтобы увидеть людей и их сметы.</div>
            <div class="pr-quote-stages">
                <div><span>Увидели карточку</span><b>${count('retShown','Увидели карточку сметы')}</b><small>хотя бы один раз</small></div>
                <div><span>Закрыли крестиком</span><b>${count('retClosed','Закрыли карточку крестиком')}</b><small>без перехода из этой карточки</small></div>
                <div><span>Доля вернувшихся</span><b>${pct(converted,seen)}</b><small>${seen ? 'Вернулись ' +
                    count('retConverted','Вернулись после показа карточки') + ' из ' + seen.toLocaleString('ru-RU') : 'пока нет показов'}</small></div>
            </div>
            ${n > converted ? '<div class="ad-sub">В переходах ниже учтены и возвраты без зарегистрированного показа за период. В расчёт доли они не входят.</div>' : ''}
            <div class="pr-quote-stages">
                <div><span>Вернулись</span><b>${count('retUsers','Вернулись через карточку')}</b><small>через карточку сметы</small></div>
                <div><span>Нажали «Оплатить»</span><b>${count('retLink','Перешли по ссылке на оплату')}</b><small>${ratio(s.retLink.size)}</small></div>
                <div><span>Оплатили</span><b>${payments ? count('retPaid','Оплатили после возврата') : '—'}</b><small>${payments ? ratio(s.retPaid.size) : 'нет данных об оплатах'}</small></div>
            </div>
            <div class="pr-quote-gaps">
                <span>Открыли окно оплаты <b>${count('retOpen','Открыли оплату после возврата')}</b></span>
                ${payments ? `<span>Нажали, но не оплатили <b>${count('retUnpaid','Нажали «Оплатить» без подтверждённой оплаты')}</b></span>
                    <span>На проверке <b>${count('retWaiting','Заявки на проверке после возврата')}</b></span>` : ''}
            </div>
            <div class="ad-sub">По QR-коду можно оплатить без нажатия «Оплатить». В оплатах учитываем оба способа.</div>
            <table class="pr-return-buttons">
                <caption>Покупки и выручка по кнопкам карточки</caption>
                <thead><tr><th scope="col">Кнопка</th><th scope="col">Нажали</th><th scope="col">Оплатили</th><th scope="col">Конверсия</th>
                    <th scope="col">Разовые сметы</th><th scope="col">Подписки</th><th scope="col">Выручка</th></tr></thead>
                <tbody>${buttonRow('retEdit','Продолжить расчёт')}${buttonRow('retView','Получить смету')}</tbody>
            </table>
            <div class="ad-sub">«Нажали» и «Оплатили» считаем по людям. Конверсия — доля оплативших среди нажавших кнопку. В столбцах по тарифам показаны количество покупок и сумма. Каждую подтверждённую оплату относим к кнопке, с которой началась покупка.</div>
            <details class="pr-info"><summary>Как считаем возвраты</summary>
            <p>С версии 19.98 показ учитывается, когда в открытой вкладке видна хотя бы половина карточки и её центр не перекрыт, либо при нажатии на карточку. Закрытием считаем только нажатие на крестик.</p>
            <p>Доля вернувшихся — процент увидевших карточку, которые нажали одну из её двух кнопок. Для этой доли показ и переход с той же карточки должны попасть в выбранный период. Один человек может закрыть одну карточку и вернуться через другую.</p>
            <p>С версии 19.97 считаем нажатия «Продолжить расчёт» и «Получить смету» на карточке. Повторные нажатия одного человека на одну кнопку считаем один раз. Если разовая покупка недоступна, вторая кнопка называется «Открыть КП». В общем итоге человек учитывается один раз.</p>
            <p>Учитываем переход из этой сметы в оплату в той же вкладке до смены расчёта или перезагрузки, максимум в течение суток. Проверяем аккаунт, расчёт, тариф и номер заявки. Заявка «Я оплатил» попадёт в оплаты после подтверждения положительной суммы.</p>
            <p>Период и магазин задаются выше. Возврат и следующие действия должны попасть в выбранный период. Регистрация могла быть раньше.</p></details>
        </section>`;
    },

    reasons: {
        price:'Дорого', sample:'Хотят увидеть пример', trust:'Сомневаются в точности',
        error:'Не получилось оплатить', later:'Вернутся позже', shop:'Хотят промокод магазина'
    },

    reasonsHtml: function (stages) {
        if (!stages.answers) return '';
        const total = stages.answers.size;
        const rows = Object.entries(this.reasons).map(([id,label]) => ({key:'reason-'+id,label,n:stages['reason-'+id].size}))
            .sort((a,b) => b.n-a.n);
        return '<section class="pr-reasons"><strong>Почему закрыли оплату</strong>' +
            '<div class="pr-legend">Ответили ' + this.stageButton('respondents','Ответили на опрос',total) +
            ' чел. · последний ответ каждого за период, включая тех, кто оплатил позже</div>' +
            (total ? rows.map(r => '<div class="pr-step"><span>' + r.label + '</span><b>' +
                this.stageButton(r.key,r.label,r.n) + '</b><span class="pr-rate">' + Math.round(100*r.n/total) +
                ' %</span><div class="pr-track"><div style="background:#7696e4;width:' + (100*r.n/total) + '%"></div></div></div>').join('')
             : '<div class="ad-sub">Пока нет ответов. Опрос добровольный.</div>') + '</section>';
    },

    stageButton: function (key, label, n) {
        if (n == null) return '—';
        if (!n) return '0';
        return `<button type="button" class="pr-count" data-step="${this.esc(key)}" data-label="${this.esc(label)}"
            aria-label="${this.esc(label)} · ${n} · показать клиентов" title="Показать клиентов"
            onclick="PayReadiness.openStage(this)">${n.toLocaleString('ru-RU')}</button>`;
    },

    quoteHtml: function (q) {
        const heading = '<strong>От предпросмотра КП до оплаты</strong>';
        if (!q) return heading + '<div class="ad-warn">Не удалось загрузить журнал КП. Обновите отчёт.</div>';
        const pct = (n, d) => n == null || !d ? '—' : (n && 100*n/d < 0.1 ? '&lt;0,1' :
            (100*n/d).toLocaleString('ru-RU', { maximumFractionDigits: 1 })) + ' %';
        const stage = (key, label, n, caption) => `<div><span>${label}</span><b>${this.stageButton(key,label,n)}</b><small>${caption}</small></div>`;
        const line = (key,title, b) => `<tr><th scope="row">${title}</th>
            <td>${this.stageButton(key+'Clicks',title+' · нажали',b.clicks)}</td>
            <td>${this.stageButton(key+'Unpaid',title+' · без оплаты',b.paid == null ? null : b.clicks-b.paid)}</td>
            <td>${this.stageButton(key+'Paid',title+' · оплатили',b.paid)}</td><td>${pct(b.paid,b.clicks)}</td></tr>`;
        return `<section class="pr-quote">
            ${heading}
            <div class="pr-legend">Уникальные клиенты, открывшие готовое КП за период, включая зарегистрированных раньше</div>
            <div class="pr-quote-stages">
                ${stage('qViews','Открыли КП', q.views, 'уникальные клиенты')}
                ${stage('qClicks','Нажали купить', q.clicks, q.views ? pct(q.clicks,q.views) + ' от просмотров' : '—')}
                ${stage('qPaid','Оплатили', q.paid, q.clicks && q.paid != null ? pct(q.paid,q.clicks) + ' от нажавших' : '—')}
            </div>
            ${q.views ? `<div class="pr-quote-gaps">
                <span>Не нажали купить <b>${this.stageButton('qSkipped','Открыли КП и не нажали «Купить»',q.views-q.clicks)}</b></span>
                ${q.paid != null ? `<span>Без подтверждённой оплаты <b>${this.stageButton('qUnpaid','Нажали «Купить», но оплата не подтверждена',q.clicks-q.paid)}</b> · на проверке <b>${this.stageButton('qWaiting','КП · на проверке',q.waiting)}</b></span>` : ''}
            </div>` : '<div class="ad-sub">За период пока нет просмотров с раздельным учётом кнопок.</div>'}
            <table aria-label="Покупки из КП по типу доступа"><thead><tr><th>Тариф</th><th>Нажали</th><th>Без оплаты</th><th>Оплатили</th><th>Доля оплат</th></tr></thead>
            <tbody>${line('object','Одна смета', q.object)}${line('sub','Подписка', q.sub)}</tbody></table>
            <div class="pr-extra">Из просмотра в оплату <b>${pct(q.paid,q.views)}</b></div>
            ${q.legacy ? `<div class="ad-sub">До разделения кнопок предпросмотр открыли ${this.stageButton('qLegacy','Просмотры до разделения кнопок',q.legacy)} чел. за выбранный период. Эти события не входят в новую воронку.</div>` : ''}
            ${q.paid == null ? '<div class="ad-warn">Статусы оплат недоступны. Обновите отчёт.</div>' : ''}
            <details class="pr-info"><summary>Как считаем покупки из КП</summary>
            <p>Период и магазин задаются выше. Считаем уникальных пользователей на каждом шаге. Можно нажать обе кнопки и попасть в обе строки, но в общем итоге человек учитывается один раз. В последнем столбце — доля оплативших среди нажавших кнопку тарифа.</p>
            <p>Учитываем две кнопки готового КП. Пустая смета, ранее оплаченный расчёт и переход в «Все тарифы» покупкой не считаются. Число заявок на проверке входит в число клиентов без подтверждённой оплаты.</p>
            <p>Оплата засчитывается только по связанной с этим КП заявке с подтверждённой суммой больше нуля. Платежи без такой связи учитываются в общем отчёте.</p></details>
        </section>`;
    },

    stageMembers: function (key) {
        const a = this._data;
        if (key.startsWith('all-')) return a.funnel.find(s => s.id === key.slice(4))?.members;
        if (key.startsWith('path-')) return a.path?.steps.find(s => s.id === key.slice(5))?.members;
        if (key.startsWith('source-')) return a.path?.srcs[+key.slice(7)]?.members;
        return this._stages?.[key];
    },

    stageRows: function (key) {
        const ids = this.stageMembers(key);
        if (!(ids instanceof Set)) return [];
        const raw = this._data.sales, stages = this._stages || {};
        const users = new Map(), saved = new Map(), payments = new Map();
        for (const u of raw.users) {
            users.set(u.id, u);
            if (u.auth_user_id) users.set(u.auth_user_id, u);
        }
        const add = (map, id, item) => {
            if (!map.has(id)) map.set(id, []);
            map.get(id).push(item);
        };
        for (const e of raw.estimates) add(saved, e.user_id, e);
        for (const p of raw.payments || []) add(payments, users.get(p.user_id)?.id, p);
        const product = key.match(/^ret(?:Edit|View)(Object|Sub)Paid$/);
        const group = product ? product[1].toLowerCase() : key.match(/^(object|sub)/)?.[1];
        const via = key.startsWith('retEdit') ? 'edit' : key.startsWith('retView') ? 'view' : null;
        const fromReturn = key.startsWith('ret');
        const fromQuote = fromReturn || /^(q[A-Z]|object|sub)/.test(key);
        return [...ids].map(id => {
            const u = users.get(id), uid = u?.id || id;
            const name = [u?.first_name,u?.last_name].filter(Boolean).join(' ') || u?.username || (u ? 'Без имени' : 'Профиль недоступен');
            const contact = [u?.email, u?.city || u?.region].filter(Boolean).join(' · ');
            const estimates = (saved.get(uid) || []).sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at));
            const events = ((fromReturn ? stages.returnActivity : stages.activity)?.get(uid) || [])
                .filter(e => (!group || e.group === group) && (!via || e.via === via));
            const survey = key === 'respondents' || key.startsWith('reason-');
            const actions = survey ? [stages.answers.get(uid)] : events.filter(e => {
                if (key === 'retShown') return e.kind === 'shown';
                if (key === 'retClosed') return e.kind === 'closed';
                if (key === 'retConverted') return e.kind === 'return' && e.matched;
                if (['retUsers','retEdit','retView'].includes(key)) return e.kind === 'return';
                if (key === 'retOpen') return e.kind === 'open';
                if (key === 'retLink' || key === 'retUnpaid') return e.kind === 'link';
                if (key === 'qLegacy') return e.kind === 'legacy';
                if (e.kind === 'legacy') return key === 'previews';
                if (['qViews','qSkipped','previews'].includes(key)) return e.kind === 'view';
                if (key.endsWith('Paid')) return e.status === 'paid';
                if (key.endsWith('Waiting')) return e.status === 'requested';
                if (fromQuote || ['clicks','unpaid'].includes(key)) return e.kind !== 'view';
                return true;
            }).sort((a,b) => b.t-a.t);
            const pays = payments.get(uid) || [];
            let status = '', tone = '';
            if (survey && !pays.some(p => ['paid','requested','rejected'].includes(p.status))) status = 'Ответил на опрос';
            else if (key === 'qLegacy') status = 'Ранний просмотр КП';
            else if (fromQuote ? events.some(e => e.status === 'paid') : pays.some(p => p.status === 'paid' && +p.paid_rub > 0)) {
                status = 'Оплачено'; tone = 'paid';
            } else if (fromQuote ? events.some(e => e.status === 'requested') : pays.some(p => p.status === 'requested')) {
                status = 'На проверке'; tone = 'waiting';
            } else if (fromQuote ? events.some(e => e.status === 'rejected') : pays.some(p => p.status === 'rejected')) status = 'Заявка отклонена';
            else if (fromReturn) status = events.some(e => e.kind === 'link') ? 'Нажал «Оплатить»'
                : events.some(e => e.kind === 'open') ? 'Открыл оплату'
                : events.some(e => e.kind === 'return') ? 'Вернулся к смете'
                : events.some(e => e.kind === 'closed') ? 'Закрыл карточку' : 'Увидел карточку';
            else if (events.some(e => e.kind === 'click') || stages.clicks?.has(uid) && !fromQuote)
                status = raw.payments && !events.some(e => e.kind === 'request') ? 'Клик без заявки' : 'Нажал купить';
            else if (events.length || stages.previews?.has(uid)) status = 'Открыл КП';
            const time = actions[0]?.t || Date.parse(u?.registered_at || u?.created_at) || 0;
            return { u, name, contact, estimates, actions, status, tone, time };
        }).sort((a,b) => b.time-a.time);
    },

    stageCard: function (row, index) {
        const { u, name, contact, estimates, actions, status, tone } = row;
        const date = t => t && Number.isFinite(+new Date(t)) ? new Date(t).toLocaleString('ru-RU', {
            day:'2-digit', month:'2-digit', year:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'Europe/Moscow'
        }) : '';
        const esc = v => this.esc(v);
        const linked = new Set();
        const savedLink = (e, exact) => {
            const title = [e.project_name || 'Смета', e.share_id || e.calc_id, this.rub(e.total_sum), date(e.created_at)].filter(Boolean).join(' · ');
            return `<button type="button" class="prd-link" data-est="${estimates.indexOf(e)}">${exact ? 'Открыть сохранённую версию · ' : ''}${esc(title)} ↗</button>`;
        };
        const copies = new Map();
        for (const a of actions) {
            const s = a.snapshot;
            const k = JSON.stringify(s) || 'legacy';
            if (!copies.has(k)) copies.set(k, { s, events:[] });
            copies.get(k).events.push(a);
        }
        const blocks = [...copies.values()].map(({s, events}) => {
            const log = events.map(a => {
                const plan = a.group === 'object' ? 'Смета' : 'Подписка';
                const title = a.kind === 'shown' ? 'Показ карточки' : a.kind === 'closed' ? 'Закрыл карточку крестиком'
                    : a.kind === 'return' ? (a.via === 'edit' ? 'Продолжил расчёт' : 'Открыл КП с карточки')
                    : a.kind === 'link' ? plan + ' · нажал «Оплатить»'
                    : a.kind === 'open' ? plan + ' · открыл оплату'
                    : a.kind === 'answer' ? plan + ' · ' + this.reasons[a.reason] : a.kind === 'view' || a.kind === 'legacy' ? 'Просмотр КП' : plan + ' · ' + (a.kind === 'click' ? 'нажал купить'
                    : a.status === 'paid' ? 'оплачено ' + this.paymentRub(Math.round(a.amount * 100)) : a.status === 'requested' ? 'на проверке'
                    : a.status === 'rejected' ? 'заявка отклонена' : 'заявка');
                return '<div>' + esc(title) + ' · ' + date(a.t) + '</div>';
            }).join('');
            const match = s && estimates.filter(e => [e.share_id,e.calc_id].some(n => n != null && String(n) === s.calc));
            const e = match?.length === 1 ? match[0] : null;
            if (e) linked.add(e);
            return `<section class="prd-quote"><div class="prd-note">${log}</div>
                ${s ? `<div class="prd-value"><strong>№ ${esc(s.calc)}${s.area == null ? '' : ' · ' + s.area.toLocaleString('ru-RU') + ' м² · ' + (s.floors ? s.floors + ' эт.' : 'квартира')}</strong>
                ${s.eq == null ? '' : '<strong>' + this.rub(s.eq+s.works) + '</strong>'}</div>
                ${s.eq == null ? '' : `<div class="prd-note">Оборудование (${s.items}) · ${this.rub(s.eq)} &nbsp; Работы (${s.jobs}) · ${this.rub(s.works)}</div>
                <div class="prd-systems">${s.systems.map(t => '<span>' + esc(t) + '</span>').join('')}</div>`}
                ${e ? savedLink(e,true) : '<div class="prd-note">Доступна только сводка на момент действия</div>'}`
                : '<div>Номер расчёта в этом событии не записан</div>'}</section>`;
        });
        const other = estimates.filter(e => !linked.has(e));
        const registered = date(u?.registered_at || u?.created_at);
        return `<article data-person="${index}"><header><div>
            ${u ? `<button type="button" class="prd-name" data-profile>${esc(name)} ↗</button>` : esc(name)}
            <div class="prd-note">${esc(contact)}</div></div>
            ${status ? `<span class="prd-status ${tone}">${esc(status)}</span>` : ''}</header>
            ${registered ? '<div class="prd-note">Регистрация · ' + registered + '</div>' : ''}
            ${blocks[0] || '<div class="prd-note">Нет привязки к конкретному расчёту</div>'}
            ${blocks.length > 1 ? '<details><summary>Ещё расчёты и события · ' + (blocks.length-1) + '</summary>' + blocks.slice(1).join('') + '</details>' : ''}
            ${other.length ? '<details><summary>Сохранённые сметы · ' + other.length + '</summary><div class="prd-note">Связь с этапом не подтверждена</div>' +
                other.map(e => savedLink(e,false)).join('') + '</details>' : ''}</article>`;
    },

    openStage: function (button) {
        if (!app.isAnalyticsOwner() || !this._data) return;
        const { step, label } = button.dataset;
        const rows = this.stageRows(step);
        if (!rows.length) return;
        document.getElementById('pr_drill')?.remove();
        const dialog = document.createElement('dialog');
        dialog.id = 'pr_drill';
        dialog.setAttribute('aria-labelledby','prd_title');
        const scope = step.startsWith('ret') ? 'Карточка незавершённой сметы' : step === 'respondents' || step.startsWith('reason-') ? 'Ответы при закрытии оплаты' : /^(q[A-Z]|object|sub)/.test(step) ? 'Статусы по покупкам из КП' : 'События КП за выбранный период';
        const purchases = this._stages?.returnSales?.[step];
        const subtotal = purchases ? 'Покупок · ' + purchases.purchases + ' &nbsp; Клиентов · ' + rows.length +
            ' &nbsp; Выручка · ' + this.paymentRub(purchases.kopecks) : scope;
        dialog.innerHTML = `<div class="prd-head"><button type="button" aria-label="Закрыть" data-close>×</button>
            <h2 id="prd_title">${this.esc(label)}</h2>
            <div class="prd-note">${subtotal} · время МСК</div>
            <div class="prd-filter"><input type="search" autofocus placeholder="Имя, почта, город или смета" aria-label="Поиск по клиентам и сметам"><output></output></div></div>
            <div class="prd-list"></div>`;
        const list = dialog.querySelector('.prd-list'), input = dialog.querySelector('input');
        const fold = s => s.toLowerCase().replace(/ё/g,'е');
        const cards = rows.map((r,i) => {
            const html = this.stageCard(r,i);
            const terms = [r.name, r.contact, r.status, ...r.estimates.flatMap(e => [e.project_name,e.share_id,e.calc_id]),
                ...r.actions.flatMap(a => [a.snapshot?.calc, ...(a.snapshot?.systems || [])])];
            return {html, search:fold(terms.join(' '))};
        });
        const update = () => {
            const q = fold(input.value.trim());
            const found = cards.filter(c => c.search.includes(q));
            list.innerHTML = found.map(c => c.html).join('') || '<p>По запросу никто не найден</p>';
            dialog.querySelector('output').textContent = found.length + ' из ' + rows.length;
            list.scrollTop = 0;
        };
        input.addEventListener('input',update);
        dialog.addEventListener('close', () => dialog.remove(), {once:true});
        dialog.addEventListener('click', event => {
            const b = event.target.closest('button');
            if (!b) return;
            if (b.hasAttribute('data-close') || !app.isAnalyticsOwner()) return dialog.close();
            const r = rows[b.closest('article').dataset.person];
            dialog.close();
            if (b.hasAttribute('data-profile')) app.openUserPeek(r.u.id);
            else if (b.hasAttribute('data-est')) app.viewAdminEstimate(r.estimates[b.dataset.est].id);
        });
        update();
        (document.getElementById('admin_payready_box') || document.body).append(dialog);
        dialog.showModal();
    },

    
    seoOf: function(raw, sources, days, now) {
        const offset=10800000;
        const since=days ? (Math.floor((now+offset)/this.DAY)-days+1)*this.DAY-offset : -Infinity;
        const range=t=>t>=since && t<=now;
        const organic=v=>{
            const domain=String(v.referrer||'').trim().toLowerCase().replace(/^https?:\/\//,'').split('/')[0];
            return /^(?:(?:www|m|search)\.)?(?:yandex\.(?:ru|com|by|kz|uz)|ya\.ru)$/.test(domain)
                && /^(?:organic|seo)?$/i.test(v.utm_medium||'') && /^(?:yandex|ya)?$/i.test(v.utm_source||'');
        };
        const pages=new Map(), first=new Map(), users=new Map(), linked=new Map();
        const page=v=>{
            const path=String(v.landing||'/').split(/[?#]/)[0].replace(/\/index\.html$/,'/').slice(0,120);
            if(!pages.has(path)) pages.set(path,{path,visits:0,opened:0,reg:0,pros:0,preview:0,clicks:0,mature:0,buyers:0,rub:0});
            return pages.get(path);
        };
        for(const u of raw.users) {
            users.set(u.id,u);
            if(u.auth_user_id) users.set(u.auth_user_id,u);
        }
        for(const v of sources.first) {
            if(!v.user_id) continue;
            const prev=first.get(v.user_id);
            if(!prev || Date.parse(v.created_at)<Date.parse(prev.created_at)) first.set(v.user_id,v);
        }
        for(const v of sources.visits) {
            if(!range(Date.parse(v.created_at)) || !organic(v)) continue;
            const p=page(v);
            p.visits++;
            if(v.calc) p.opened++;
        }
        let unknown=0;
        for(const u of raw.users) {
            const t=Date.parse(u.registered_at);
            if(!range(t) || u.is_blocked || u.is_test || u.distributor_id ||
               ['admin','viewer','manager','super_admin'].includes(u.account_type)) continue;
            const v=first.get(u.id);
            if(!v || Date.parse(v.created_at)>t || (!v.referrer&&!v.utm_source&&!v.utm_medium)) {unknown++;continue;}
            if(!organic(v)) continue;
            const p=page(v);
            p.reg++;
            if(!['installer','both'].includes(this.roleOf(u.activity_types))) continue;
            p.pros++;
            const end=t+7*this.DAY;
            if(end<=now) p.mature++;
            linked.set(u.id,{p,t,end,seen:new Set()});
        }
        for(const event of raw.events||[]) {
            const e=this.eventOf(event), row=linked.get(e.user_id), t=Date.parse(e.created_at);
            if(!row || !(t>=row.t && t<=now)) continue;
            if(e.kind==='tariff_open' && ['Предпросмотр КП','КП · предпросмотр'].includes(e.src)) row.seen.add('preview');
            if(e.kind==='pay_open' && !e.src?.startsWith('КП · заявка · ')) row.seen.add('clicks');
        }
        for(const x of raw.payments||[]) {
            const row=linked.get(users.get(x.user_id)?.id), t=Date.parse(x.paid_at);
            if(!row || row.end>now || !(t>=row.t && t<row.end) || x.status!=='paid' || !(+x.paid_rub>0)) continue;
            row.seen.add('buyers');
            row.p.rub+=+x.paid_rub;
        }
        for(const row of linked.values()) for(const k of row.seen) row.p[k]++;
        return {unknown,pages:[...pages.values()].sort((a,b)=>b.pros-a.pros || b.visits-a.visits)};
    },

    loadSeo: async function() {
        if(!app.isAnalyticsOwner() || !this._data || this._data.seo==='loading') return;
        const a=this._data;
        a.seo='loading';
        const paint=()=>{
            const el=document.getElementById('pr_seo');
            if(el && this._data===a && app.isAnalyticsOwner()) el.innerHTML=this.seoHtml(a);
        };
        paint();
        try {
            const cols='created_at,landing,referrer,utm_source,utm_medium';
            const [fv,v]=await Promise.all([
                app.fetchAllRows('first_visits','user_id,'+cols,{order:'visitor_id',cap:20000}),
                app.fetchAllRows('visits','calc,'+cols,{order:'id',cap:20000})
            ]);
            if(fv.capped || v.capped) throw Error('partial');
            a.seo={first:fv.rows,visits:v.rows};
        } catch (_) {a.seo='error';}
        paint();
    },

    seoHtml: function(a) {
        if(a.seo==='loading') return 'Загружаем источники…';
        if(!a.seo || a.seo==='error') return (a.seo==='error'?'Данные доступны не полностью. ':'')+
            '<button type="button" class="admin-btn" onclick="PayReadiness.loadSeo()">Яндекс · страницы входа и оплаты</button>';
        const {unknown,pages}=this.seoOf(a.sales,a.seo,this._days,a.now);
        const total={};
        for(const p of pages) for(const k of Object.keys(p)) if(k!=='path') total[k]=(total[k]||0)+p[k];
        const rows=pages.length?[{...total,path:'Все страницы'},...pages]:[];
        const line=p=>'<tr>'+[this.esc(p.path),p.visits,p.opened,p.reg,p.pros,
            a.sales.events?p.preview:'—',a.sales.events?p.clicks:'—',
            a.sales.payments && p.mature?p.buyers+' / '+p.mature+' · '+Math.round(1000*p.buyers/p.mature)/10+' %':'—',
            a.sales.payments && p.mature?this.rub(p.rub):'—',
            a.sales.payments && p.mature && p.visits?this.rub(Math.round(100*p.rub/p.visits)):'—'
        ].map(x=>'<td style="padding:8px;white-space:nowrap">'+x+'</td>').join('')+'</tr>';
        return '<h3>Яндекс · вероятные переходы из поиска</h3>'+
            '<p class="ad-sub">Период как вверху. Только клиенты без магазина, независимо от фильтра. Визиты и открытия калькулятора считаем по дате визита с Яндекса без рекламных меток. Регистрации — по дате регистрации и первому известному источнику. Без источника или связи с визитом — '+unknown+'.</p>'+
            (rows.length?'<div style="overflow-x:auto"><table><thead><tr><th>Вход</th><th>Визиты</th><th>Открыли</th><th>Рег.</th><th>Мастера</th><th>КП</th><th>Оплатить</th><th>Оплатили за 7 дней</th><th>Выручка</th><th>На 100 визитов</th></tr></thead><tbody>'+rows.map(line).join('')+'</tbody></table></div>':'За выбранный период переходов не найдено.')+
            '<p class="ad-sub">КП и нажатия — уникальные монтажники после регистрации. В конверсии и выручке учитываем только тех, у кого прошло 7 суток, и подтверждённые платежи за эти 7 суток. На 100 визитов — ориентир по всем визитам страницы за период. Прочерк означает, что данных пока нет. Изменения входа и инструментов — 20.12.2026.</p>';
    },

    salesHtml: function () {
        const a = this._data;
        const stages = this._stages = {};
        const f = this.salesOf(a.sales, this._days, this._segment, a.now, stages);
        const num = n => n == null ? '—' : n.toLocaleString('ru-RU');
        const percent = n => {
            if (!f.registered || n == null) return '—';
            const v = 100 * n / f.registered;
            return (v > 0 && v < 0.1 ? '&lt;0,1' : v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })) + ' %';
        };
        const row = (key,label, n, color) => `<div class="pr-step">
            <span>${label}</span><b>${this.stageButton(key,label,n)}</b><span class="pr-rate">${percent(n)}</span>
            <div class="pr-track"><div style="background:${color};width:${f.registered && n ? 100*n/f.registered : 0}%"></div></div></div>`;
        const select = (label, key, values) => `<label>${label}<select onchange="PayReadiness.setSalesFilter('${key}',this.value)">
            ${values.map(([k,v]) => `<option value="${k}" ${k === this[key] ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
        const r = f.revenue;
        const stamp = new Date(a.now).toLocaleTimeString('ru-RU', { timeZone:'Europe/Moscow', hour:'2-digit', minute:'2-digit' });
        return `<div class="pr-heading"><strong>От регистрации до оплаты</strong>
            <button type="button" class="admin-btn" onclick="PayReadiness.reload()">Обновить</button></div>
            <div class="pr-filter">
                ${select('Период', '_days', [[1,'Сегодня'],[7,'7 дней'],[30,'30 дней'],[90,'90 дней'],[0,'Всё время']])}
                ${select('Клиенты', '_segment', [['all','Все'],['direct','Без магазина'],['shop','С магазином']])}
                <span>На ${stamp} МСК</span>
            </div>
            <div class="pr-legend">Новые клиенты за период · человек и % от регистраций. Нажмите на число, чтобы увидеть клиентов и сметы.</div>
            ${row('registered','Зарегистрировались',f.registered,'var(--primary)')}
            ${row('tried','Попробовали калькулятор',f.tried,'#6495ee')}
            ${row('previews','Открыли предпросмотр КП',f.previews,'#6485ca')}
            ${row('clicks','Открыли форму оплаты',f.clicks,'#9172df')}
                ${f.clicks==null?'':row('bank','Перешли по ссылке в банк',stages.bank.size,'#8e66dc')+row('qrShown','Увидели QR-код',stages.qrShown.size,'#9172df')}
                ${f.paid==null?'':row('requested','Отправили заявку с сайта',stages.requested.size,'#7c76d7')}
            ${row('paid','Оплатили',f.paid,'#16ae83')}
            ${!f.registered ? '<div class="ad-sub">За этот период новых регистраций нет.</div>' : ''}
            <div class="pr-extra">Сохранили смету <b>${this.stageButton('saved','Сохранили смету',f.saved)}</b> · Ждут проверки оплаты <b>${this.stageButton('pending','Ждут проверки оплаты',f.pending)}</b></div>
            ${f.clicks != null && f.paid != null ? `<div class="pr-extra">Открыли форму без оплаты <b>${this.stageButton('unpaid','Открыли форму без оплаты',stages.unpaid.size)}</b></div>` : ''}
            <div class="ad-sub">Переходы в банк, показ QR-кода и экспорт учитываются с версии 20.03. Шаги могут пересекаться. Показ QR не означает оплату. До 19.12 пробы видны по сохранённым сметам.</div>
            <div class="pr-extra">${f.clicks==null?'':'Печать, выгрузка или создание ссылки за период '+this.stageButton('issued','Запустили экспорт или создали ссылку',stages.issued.size)}</div>
            ${f.clicks === null ? '<div class="ad-warn">Журнал нажатий недоступен. Обновите отчёт.</div>' : ''}
            ${r ? `<div class="pr-revenue"><div><b>Оплаты за период</b><div class="ad-sub">Включая тех, кто зарегистрировался раньше</div></div>
                <div><strong>${this.rub(r.rub)}</strong><div class="ad-sub">Плательщиков ${this.stageButton('buyers','Плательщики за период',r.buyers)} · платежей ${num(r.payments)}</div></div></div>
                ${r.unlinked ? `<div class="ad-sub">Платежей без привязки к аккаунту — ${r.unlinked}. Сумма учтена.</div>` : ''}` :
                '<div class="ad-warn">Не удалось загрузить подтверждённые оплаты. Обновите отчёт.</div>'}
            <details class="pr-info"><summary>Как считаем</summary>
            <p>Период включает сегодня по Москве. Вверху — клиенты, завершившие регистрацию за период, без служебных и заблокированных аккаунтов. Каждый учитывается один раз на каждом этапе. Магазин определяем по текущей привязке.</p>
            <p>Проба — изменение параметров, расчёт в новом интерфейсе или сохранённая смета. Нажатие «Оплатить» открывает окно с QR-кодом и ссылкой. Раньше в журнал попадали и прямые открытия по ссылке. Шаги можно пропускать.</p>
            <p>Оплата — подтверждённый платёж с положительной суммой. Подписку и разовый расчёт учитываем вместе. Нажатие «Я оплатил» само по себе в оплату не входит. Внизу — все поступления по дате оплаты, включая повторные платежи и аккаунты без даты регистрации.</p></details>
            ${this.quoteHtml(this.quoteOf(a.sales, this._days, this._segment, a.now, stages))}
            ${this.returnsHtml(stages,a.sales.payments)}
        ${this.reasonsHtml(stages)}
        <section id="pr_seo" style="max-width:100%;margin-top:20px">${this.seoHtml(a)}</section>`;
    },

    setSalesFilter: function (key, value) {
        if (key === '_days') this._days = Number(value);
        else if (key === '_segment') this._segment = value;
        const el = document.getElementById('pr_sales');
        if (el && this._data && app.isAnalyticsOwner()) {
            el.innerHTML = this.salesHtml();
            el.querySelectorAll('select')[key === '_days' ? 0 : 1].focus({ preventScroll: true });
        }
    },

    
    load: async function (force) {
        if (this._data && !force) return this._data;
        if (this._loading) return this._loading;
        this._error = null;
        this._loading = (async () => {
            try {
                if (typeof supabaseClient === 'undefined' || !supabaseClient) throw new Error('нет связи с базой');
                
                
                const q = async (table, cols) => {
                    try {
                        const { rows, capped } = await app.fetchAllRows(table, cols, { order: 'id' });
                        if (capped) throw new Error('Слишком много строк для полного отчёта');
                        return { data: rows };
                    } catch (error) { return { error }; }
                };
                const [u, e, i, p, d, ev] = await Promise.all([
                    q('users', 'id, auth_user_id, account_type, is_blocked, is_test, created_at, registered_at, calc_used:sess_screens->>calc_used, last_visited, activity_types, region, city, distributor_id, sess_days, first_name, last_name, username, email'),
                    q('estimates', 'id, user_id, project_name, share_id, calc_id:calc_data->>calc_id, area:calc_data->>area, total_sum, works_sum, created_at'),
                    q('shared_invoices', 'user_id, created_at'),
                    q('subscription_payments', 'id, user_id, plan, status, paid_rub, paid_at, created_at, source'),
                    q('distributors', 'id, company_name'),
                    q('paywall_events', 'user_id, kind, src, created_at')
                ]);
                
                
                const sv = await supabaseClient.from('offer_savings').select('user_id, base_sum, cheap_sum, save_rub, save_pct').limit(5000);
                this._savings = {};
                if (!sv.error) (sv.data || []).forEach(x => { this._savings[x.user_id] = x; });
                if (u.error) throw u.error;
                if (e.error) throw e.error;
                if (i.error) throw i.error;
                if (d.error) throw d.error;
                
                this._data = this.analyze({
                    users: u.data, estimates: e.data, invoices: i.data,
                    payments: p.error ? null : p.data, distributors: d.data,
                    events: ev.error ? null : ev.data
                });
            } catch (err) {
                this._error = (err && err.message) || String(err);
                this._data = null;
            } finally {
                this._loading = false;
            }
            return this._data;
        })();
        return this._loading;
    },

    
    
    
    _groupBy: 'role',

    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); },
    rub: function (n) { return n == null ? '—' : Math.round(n).toLocaleString('ru-RU') + ' ₽'; },
    pct: function (a, b) { return b ? Math.round(a * 100 / b) + ' %' : '—'; },

    inputs: function () {
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(this.LS_KEY) || '{}') || {}; } catch (e) { }
        const inp = Object.assign({}, this.DEFAULTS, saved);
        
        
        const mp = this.proMonthPrice();
        if (mp > 0) { inp.proPrice = mp; inp.proFromSettings = true; }
        return inp;
    },
    proMonthPrice: function () {
        try {
            if (typeof Subscription === 'undefined') return 0;
            const plan = Subscription.planList(false).find(p => Math.round(Subscription.num(p.months)) === 1);
            return plan ? Math.round(Subscription.num(plan.rub)) : 0;
        } catch (e) { return 0; }
    },
    setInput: function (key, val) {
        const inp = this.inputs();
        inp[key] = parseFloat(val) || 0;
        try { localStorage.setItem(this.LS_KEY, JSON.stringify(inp)); } catch (e) { }
        this.renderForecast();
    },

    render: function () {
        const box = document.getElementById('admin_payready_box');
        if (!box) return;
        box.innerHTML = '<div class="ad-card-note">Считаю по базе…</div>';
        this.load(true).then(() => this.renderAll());
    },
    reload: function () {
        this._data = null;
        const box = document.getElementById('admin_payready_box');
        if (box) box.innerHTML = '<div class="ad-card-note">Перечитываю базу…</div>';
        this.load(true).then(() => this.renderAll());
    },

    card: function (title, note, body) {
        return `<div class="ad-card" style="margin-bottom:14px;">
            <div class="ad-card-h"><span class="ad-card-title">${title}</span></div>
            ${note ? `<div class="ad-card-note" style="padding:0;">${note}</div>` : ''}
            ${body}</div>`;
    },

    renderAll: function () {
        const box = document.getElementById('admin_payready_box');
        if (!box) return;
        if (this._error || !this._data) {
            box.innerHTML = `<div class="ad-card-note ad-warn">Отчёт не загрузился: ${this.esc(this._error || 'нет данных')}</div>
                <button type="button" class="admin-btn" style="margin-top:8px;" onclick="PayReadiness.reload()">Повторить</button>`;
            return;
        }
        const a = this._data;
        const tile = (label, value, sub) => `<div class="control-card"><span class="lbl">${label}</span><span>${value}</span><span>${sub}</span></div>`;
        const hot = a.people.filter(p => p.level === 'hot').length, warm = a.people.filter(p => p.level === 'warm').length;
        const owner = app.isAnalyticsOwner();
        const noPay = a.payments === null
            ? '<div class="ad-card-note ad-warn" style="margin-bottom:12px;">История платежей недоступна. Данные об оплатах в остальных разделах неполные.</div>' : '';

        box.innerHTML = `
            ${owner ? '<section id="pr_sales" class="ad-card" aria-label="Воронка оплат">' + this.salesHtml() + '</section>' : ''}
            <div class="ad-page-h">
                <div><h3>Готовность платить</h3><div class="ad-sub">Дальше — все профили за всё время. Фильтры воронки действуют только на верхний отчёт.</div></div>
                ${owner ? '' : '<button type="button" class="admin-btn" onclick="PayReadiness.reload()">Обновить</button>'}
            </div>
            ${noPay}
            <div class="admin-stat-grid" style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
                ${tile('Человек в расчёте', a.people.length, 'без админов и наблюдателей')}
                ${tile('Горячих', hot, 'тёплых: ' + warm)}
                ${tile('Медианная смета', this.rub(a.medianEst), 'работ в ней: ' + this.rub(a.medianWorks) + ' · смет: ' + a.estCount)}
                ${tile('Сохранили смету', a.people.filter(p => p.est > 0).length, 'человек за всё время')}
            </div>
            <details><summary style="cursor:pointer;margin-bottom:12px;">Активность всех профилей и источники переходов</summary>
            ${this.card('Активность профилей', 'Доля от всех профилей в расчёте, включая незавершённые регистрации.', this.funnelHtml(a))}
            ${this.pathCard(a)}</details>
            ${this.card('Выручка при ваших ценах', 'Ориентир, а не прогноз: сколько вышло бы, если бы часть горячих и тёплых оплатила. Цены и процент хранятся только в этом браузере.', '<div id="pr_forecast"></div>')}
            ${this.card('Кто готов платить', 'Срезы по роли в анкете, региону и дистрибьютору. Строки отсортированы по числу горячих.', '<div id="pr_groups"></div>')}
            ${this.card('Люди', 'Балл: смета за 30 дней 2–3, отправленный КП или счёт 3, заходы в 3+ разных дня 2, визит за неделю 1, смета от 500 тыс. ₽ 1. Горячий — ' + this.HOT_FROM + '+, тёплый — ' + this.WARM_FROM + '–' + (this.HOT_FROM - 1) + '.', '<div id="pr_people"></div>')}`;
        this.renderForecast();
        this.renderGroups();
        this.renderPeople();
    },

    pathCard: function (a) {
        const note = 'Что люди видят и нажимают на пути к оплате. Считаются разные люди, не нажатия. Шаги отсюда не обязаны идти по порядку: окно тарифа открывают и из кабинета.';
        if (!a.path) {
            return this.card('Путь к окну оплаты', note, '<div class="ad-card-note ad-warn" style="padding:0;">Журнала paywall_events в базе нет — выполните supabase/migrations/20261025_paywall_events.sql в SQL Editor, и данные начнут копиться.</div>');
        }
        const p = a.path, top = Math.max(1, ...p.steps.map(s => s.n));
        const since = p.first ? 'Журнал ведётся с ' + new Date(p.first).toLocaleDateString('ru-RU') + '. ' : 'Пока в журнале пусто. ';
        const KIND = { seen: 'увидели', tariff_open: 'окно тарифа', pay_open: 'окно оплаты' };
        const rows = p.srcs.map((s,i) => `<tr><td>${this.esc(s.src)}</td><td>${KIND[s.kind] || s.kind}</td><td class="n">${app.isAnalyticsOwner() ? this.stageButton("source-"+i,s.src,s.n) : s.n}</td></tr>`).join('');
        return this.card('Путь к окну оплаты', since + note,
            this.funnelHtml({ funnel: p.steps }, top) +
            (rows ? `<div class="pr-wrap" style="margin-top:12px;"><table class="pr-table"><thead><tr><th>Откуда</th><th>Шаг</th><th class="n">Людей</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''));
    },

    funnelHtml: function (a, topOverride) {
        const top = topOverride || a.funnel[0].n || 1;
        return '<div class="pr-funnel">' + a.funnel.map(s => {
            const w = s.n ? Math.max(2, Math.round(s.n * 100 / top)) : 0;
            return `<div class="pr-fun-row"><div class="pr-fun-label">${this.esc(s.label)}</div>
                <div class="pr-fun-track"><div class="pr-fun-bar" style="width:${w}%;"></div></div>
                <div class="pr-fun-n"><b>${app.isAnalyticsOwner() ? this.stageButton((topOverride ? "path-" : "all-")+s.id,s.label,s.n) : s.n}</b><span>${this.pct(s.n, top)}</span></div></div>`;
        }).join('') + '</div>';
    },

    setGroupBy: function (g) { this._groupBy = g; this.renderGroups(); },

    renderGroups: function () {
        const el = document.getElementById('pr_groups');
        if (!el || !this._data) return;
        const a = this._data;
        const SETS = [['role', 'По роли', a.byRole], ['region', 'По региону', a.byRegion], ['dist', 'По дистрибьютору', a.byDist]];
        const cur = SETS.find(s => s[0] === this._groupBy) || SETS[0];
        const chips = SETS.map(s => `<button type="button" class="ad-chip${s[0] === cur[0] ? ' active' : ''}" onclick="PayReadiness.setGroupBy('${s[0]}')">${s[1]}</button>`).join('');
        const rows = cur[2].map(g => `<tr><td>${this.esc(g.label)}</td><td class="n">${g.n}</td><td class="n pr-strong">${g.hot}</td><td class="n">${g.warm}</td><td class="n">${g.est}</td><td class="n">${g.inv}</td></tr>`).join('');
        el.innerHTML = `<div class="ad-chips" style="margin:0 0 4px;">${chips}</div>
            <div class="pr-wrap"><table class="pr-table"><thead><tr><th>Группа</th><th class="n">Людей</th><th class="n">Горячих</th><th class="n">Тёплых</th><th class="n">Смет</th><th class="n">КП и счетов</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    },

    renderForecast: function () {
        const el = document.getElementById('pr_forecast');
        if (!el || !this._data) return;
        const a = this._data, inp = this.inputs(), f = this.forecast(a, inp);
        const field = (key, label, suffix) => key === 'proPrice' && inp.proFromSettings
            ? `<div class="pr-field">${label}<span><b>${Math.round(inp.proPrice).toLocaleString('ru-RU')}</b> ${suffix} <span class="ad-card-note" style="padding:0;">из «Оплаты подписки»</span></span></div>`
            : `<label class="pr-field">${label}
            <span><input type="number" min="0" step="${key === 'conv' ? 5 : 100}" value="${inp[key]}" onchange="PayReadiness.setInput('${key}', this.value)" class="pr-input"> ${suffix}</span></label>`;
        let cur = '';
        try {
            if (typeof Subscription !== 'undefined') {
                const p = Subscription.settings().plans;
                if (p.month && p.year) cur = `<div class="ad-card-note" style="padding:0;">Сейчас в «Оплате подписки»: месяц ${this.rub(p.month.rub)}, год ${this.rub(p.year.rub)}.${a.medianEst ? ' Год «Профи» — ' + (Math.round(p.year.rub * 1000 / a.medianEst) / 10) + ' % от медианной сметы.' : ''}</div>`;
            }
        } catch (e) { }
        const res = (label, value) => `<div class="pr-res"><div class="pr-res-l">${label}</div><div class="pr-res-v">${value}</div></div>`;
        el.innerHTML = `<div class="pr-fields">
                ${field('proPrice', 'Профи (монтажник), в месяц', '₽')}
                ${field('shopPrice', 'Магазин, за точку в месяц', '₽')}
                ${field('conv', 'Сколько горячих и тёплых оплатят', '%')}
            </div>
            <div class="pr-results">
                ${res('Профи: из ' + f.proPool + ' человек оплатят ' + f.proN, this.rub(f.pro) + '/мес')}
                ${res('Магазин: из ' + f.shopPool + ' точек оплатят ' + f.shopN, this.rub(f.shop) + '/мес')}
                ${res('Итого в месяц / в год', this.rub(f.total) + ' / ' + this.rub(f.total * 12))}
            </div>
            <div class="ad-card-note" style="padding:0;">Магазин считается по дистрибьюторам, у которых не меньше двух горячих или тёплых продавцов; Профи — по остальным горячим и тёплым.</div>
            ${cur}`;
    },

    
    
    
    
    
    LS_SENT: 'pay_readiness_offers',

    sentMap: function () {
        try { return JSON.parse(localStorage.getItem(this.LS_SENT) || '{}') || {}; } catch (e) { return {}; }
    },

    offerCell: function (p) {
        if (p.type === 'pro') return '<span class="pr-sent">уже Профи</span>';
        const sent = this.sentMap()[p.id];
        const mark = sent ? `<span class="pr-sent" title="Предложение уже отправляли">отправлено ${new Date(sent).toLocaleDateString('ru-RU')}</span>` : '';
        return `<button type="button" class="admin-btn" onclick="PayReadiness.openOffer('${this.esc(p.id)}')">Предложить</button>${mark}`;
    },

    
    PAY_LINK: 'https://heatcalc.ru/?pay=',

    
    OFFER_PERKS: {
        rommer: 'ROMMER и аналоги: смету можно сделать дешевле или дороже в один клик',
        terem: 'Поиск по всему прайсу: нашли позицию и сразу добавили в смету',
        works: 'КП с работами: клиент сразу видит полную сумму, без доплат потом',
        analog: 'Смета «Бюджетнее»: покажите клиенту, на чём сэкономили',
        recognize: 'Смета из проекта: кидаете PDF, Excel или фото, калькулятор разбирает сам',
        design: 'Листы проекта и план этажей: чертежи прямо к смете',
        money: 'Маржа по каждому разделу: видно, сколько вы зарабатываете',
        docs: 'Договор, акты и гарантийный талон: одним нажатием',
        disc1c: 'Скидка клиенту прямо в КП: без ручных пересчётов'
    },

    
    OFFER_PERKS_MAX: 3,

    plural: function (n, one, few, many) {
        const a = Math.abs(n) % 100, b = a % 10;
        if (a > 10 && a < 20) return many;
        if (b > 1 && b < 5) return few;
        return b === 1 ? one : many;
    },

    
    offerText: function (p) {
        const S = (typeof Subscription !== 'undefined') ? Subscription : null;
        const account = (p.role === 'seller' || p.role === 'both') ? 'seller' : 'installer';
        const lines = [];
        
        
        lines.push(p.first ? 'Здравствуйте, ' + p.first + '!' : 'Здравствуйте!');
        lines.push('');
        const used = p.est30 > 0 || p.invoices > 0;
        lines.push(used
            ? 'Вы уже считаете в HeatCalc — значит, инструмент вам подходит. «Профи» добавляет то, что экономит время на каждом объекте:'
            : 'HeatCalc уже считает теплопотери и подбирает оборудование. «Профи» добавляет то, что экономит время на каждом объекте:');
        
        const sv = this._savings && this._savings[p.id];
        if (sv && +sv.save_rub > 0) {
            const rub = Math.round(+sv.save_rub).toLocaleString('ru-RU');
            lines.push('');
            lines.push('Ваша последняя смета могла бы стоить дешевле на ' + rub + ' ₽ (' + (+sv.save_pct).toLocaleString('ru-RU') + ' %) в режиме «Бюджетнее». Это в «Профи».');
        }
        lines.push('');
        const perks = S ? S.benefitRows(account)
            .filter(r => r.pro !== 'off' && r.base === 'off' && this.OFFER_PERKS[r.f.id])
            .map(r => this.OFFER_PERKS[r.f.id]) : [];
        (perks.length ? perks : ['смета быстрее и без ручных пересчётов'])
            .slice(0, this.OFFER_PERKS_MAX).forEach(t => lines.push('✔ ' + t));
        const missing = [];
        if (S) {
            const plans = S.planList(false).map(pl => S.resolve(pl.id, { region: p.rawRegion })).filter(Boolean);
            if (plans.length) {
                lines.push('');
                lines.push('Цена:');
                plans.forEach(r => {
                    let row = r.label + ' — ' + S.fmtRub(r.rub);
                    const pct = r.promo ? r.promoPct : r.termPct;
                    if (r.months > 1) row += ' (' + S.fmtRub(r.perMonth) + ' в месяц)';
                    if (pct > 0) row += ', скидка ' + pct + ' %';
                    if (r.promo && r.promo.title) row += ' · акция «' + r.promo.title + '»';
                    lines.push(row + ': ' + this.PAY_LINK + encodeURIComponent(r.id));
                    if (!r.url) missing.push(r.label);
                });
                lines.push('');
                lines.push('После оплаты нажмите «Я оплатил» — подключим доступ.');
            }
        }
        lines.push('Вопросы? Просто ответьте на это сообщение.');
        return { text: lines.join('\n'), missing: missing };
    },

    _offerFor: null,

    openOffer: function (id) {
        const p = this._data && this._data.people.find(x => x.id === id);
        if (!p) return;
        this._offerFor = p;
        const o = this.offerText(p);
        let el = document.getElementById('pr_offer_overlay');
        if (el) el.remove();
        el = document.createElement('div');
        el.id = 'pr_offer_overlay';
        el.style.cssText = 'position:fixed; inset:0; z-index:2147483000; background:rgba(0,0,0,.45); display:flex; align-items:center; justify-content:center; padding:16px;';
        el.addEventListener('mousedown', e => { if (e.target === el) this.closeOffer(); });
        const warn = o.missing.length ? `<div class="ad-card-note ad-warn" style="padding:0;">У тарифа без ссылки на оплату: ${this.esc(o.missing.join(', '))}. Добавьте её в «Оплате подписки» или впишите в текст вручную.</div>` : '';
        el.innerHTML = `<div class="pr-offer">
            <div class="pr-offer-h"><b>Предложение: ${this.esc(p.name)}</b><button type="button" class="admin-btn" onclick="PayReadiness.closeOffer()">✕</button></div>
            <div class="ad-card-note" style="padding:0;">Текст собран автоматически: преимущества для роли «${this.ROLE_LABEL[p.role]}», цены и ссылки с учётом региона${p.rawRegion ? ' (' + this.esc(p.rawRegion) + ')' : ''}. Можно поправить перед отправкой.</div>
            <textarea id="pr_offer_text" class="pr-offer-text" rows="14" oninput="this.dataset.edited='1'">${this.esc(o.text)}</textarea>
            ${warn}
            <div class="pr-offer-btns">
                <button type="button" class="admin-btn" onclick="PayReadiness.copyOffer()">Скопировать</button>
                <button type="button" class="admin-btn pr-offer-send" onclick="PayReadiness.sendOffer()">Отправить в сообщения</button>
                <span id="pr_offer_status" class="ad-card-note" style="padding:0;"></span>
            </div></div>`;
        document.body.appendChild(el);
        
        
        this.offerStatus('Считаю экономию по смете…');
        this.probeSaving(p).then(r => {
            if (this._offerFor !== p) return;
            const ta = document.getElementById('pr_offer_text');
            if (ta && !ta.dataset.edited) ta.value = this.offerText(p).text;
            if (!r) this.offerStatus('У пользователя нет сметы — строки про экономию не будет.');
            else if (r.error) this.offerStatus('Экономию не посчитали: ' + r.error);
            else if (!(r.save_rub > 0)) this.offerStatus('В «Бюджетнее» смета не дешевле — строки про экономию не будет.');
            else this.offerStatus('Экономия посчитана: ' + Math.round(r.save_rub).toLocaleString('ru-RU') + ' ₽ (' + r.save_pct + ' %).');
        });
    },

    
    
    probeSaving: async function (p) {
        try {
            const { data: est, error } = await supabaseClient.from('estimates')
                .select('id, calc_data').eq('user_id', p.id)
                .order('created_at', { ascending: false }).limit(1).maybeSingle();
            if (error) throw error;
            if (!est || !est.calc_data) return null;
            const res = await this.runProbe(est.calc_data);
            if (res.error) return { error: res.error };
            const save = res.base - res.cheap;
            const row = {
                user_id: p.id, estimate_id: est.id, base_sum: res.base, cheap_sum: res.cheap,
                save_rub: save, save_pct: Math.round(save / res.base * 1000) / 10,
                computed_at: new Date().toISOString()
            };
            const { error: wErr } = await supabaseClient.from('offer_savings').upsert(row, { onConflict: 'user_id' });
            if (wErr) throw wErr;
            this._savings = this._savings || {};
            this._savings[p.id] = row;
            return row;
        } catch (e) {
            return { error: (e && e.message) || String(e) };
        }
    },

    
    
    runProbe: function (state) {
        return new Promise((resolve) => {
            const id = Math.random().toString(36).slice(2);
            const frame = document.createElement('iframe');
            frame.setAttribute('aria-hidden', 'true');
            frame.style.cssText = 'position:fixed; width:1px; height:1px; left:-9999px; top:0; opacity:0; border:0; pointer-events:none;';
            frame.src = new URL('index.html?probe=1', location.href).href;
            let sent = false;
            const finish = (r) => {
                window.removeEventListener('message', onMsg);
                clearTimeout(timer);
                frame.remove();
                resolve(r);
            };
            const onMsg = (e) => {
                if (e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
                if (e.data.type === 'probe-ready' && !sent) {
                    sent = true;
                    frame.contentWindow.postMessage({ type: 'probe', id: id, state: state }, location.origin);
                } else if (e.data.type === 'probe-result' && (e.data.id === id || (!e.data.id && e.data.error))) {
                    finish(e.data);
                }
            };
            const timer = setTimeout(() => finish({ error: 'расчёт не ответил за 90 секунд' }), 90000);
            window.addEventListener('message', onMsg);
            document.body.appendChild(frame);
        });
    },

    closeOffer: function () {
        const el = document.getElementById('pr_offer_overlay');
        if (el) el.remove();
        this._offerFor = null;
    },

    offerStatus: function (msg) {
        const s = document.getElementById('pr_offer_status');
        if (s) s.textContent = msg;
    },

    copyOffer: async function () {
        const ta = document.getElementById('pr_offer_text');
        if (!ta) return;
        try {
            await navigator.clipboard.writeText(ta.value);
            this.offerStatus('Скопировано');
        } catch (e) {
            ta.select();
            this.offerStatus('Выделено — нажмите Ctrl+C');
        }
    },

    
    sendOffer: async function () {
        const p = this._offerFor, ta = document.getElementById('pr_offer_text');
        if (!p || !ta || !ta.value.trim()) return;
        
        const me = (typeof app !== 'undefined') && (app._meRow || app._currentUserRow || await app.resolveMeRow());
        if (!me || !me.id) { this.offerStatus('Не нашёл вашу учётную запись — скопируйте текст и отправьте вручную.'); return; }
        this.offerStatus('Отправляю…');
        try {
            const { data: inserted, error } = await supabaseClient.from('messages')
                .insert({ sender_id: me.id, recipient_id: p.id, text: ta.value.trim(), type: 'private' })
                .select('id').maybeSingle();
            if (error) throw error;
            if (inserted && inserted.id && typeof appPush !== 'undefined') appPush.notify('broadcast', inserted.id);
            const m = this.sentMap(); m[p.id] = Date.now();
            try { localStorage.setItem(this.LS_SENT, JSON.stringify(m)); } catch (e) { }
            this.closeOffer();
            this.renderPeople();
        } catch (e) {
            this.offerStatus('Не отправилось: ' + ((e && e.message) || e));
        }
    },

    
    bulkTargets: function () {
        if (!this._data) return [];
        const sent = this.sentMap();
        return this._data.people.filter(p => p.level === 'hot' && p.type !== 'pro' && !sent[p.id]);
    },

    
    
    bulkOffer: async function () {
        const list = this.bulkTargets();
        if (!list.length) return;
        const ok = await app.confirmChoice(
            'Каждому из ' + list.length + ' горячих без Профи уйдёт личное сообщение в «Сообщения» с их цифрами, преимуществами и ссылками на оплату. Тем, кому уже предлагали, повторно не отправится. Текст можно посмотреть заранее в окне «Предложить» у любого из них.',
            'Предложить всем горячим', 'Отправить ' + list.length, 'Отмена');
        if (!ok) return;
        const me = (app._meRow || app._currentUserRow || await app.resolveMeRow());
        if (!me || !me.id) { app.alert('Не нашёл вашу учётную запись — отправьте по одному через «Предложить».'); return; }
        const rows = list.map(p => ({ sender_id: me.id, recipient_id: p.id, text: this.offerText(p).text, type: 'private' }));
        try {
            const { data, error } = await supabaseClient.from('messages').insert(rows).select('id, recipient_id');
            if (error) throw error;
            const m = this.sentMap(), now = Date.now();
            list.forEach(p => { m[p.id] = now; });
            try { localStorage.setItem(this.LS_SENT, JSON.stringify(m)); } catch (e) { }
            if (typeof appPush !== 'undefined') (data || []).forEach(r => { try { appPush.notify('broadcast', r.id); } catch (e) { } });
            this.renderPeople();
            app.alert('Отправлено: ' + list.length + '.');
        } catch (e) {
            app.alert('Не отправилось: ' + ((e && e.message) || e));
        }
    },

    setHeat: function (f) { this._heatFilter = f; this.renderPeople(); },

    renderPeople: function () {
        const el = document.getElementById('pr_people');
        if (!el || !this._data) return;
        const a = this._data;
        const counts = { hot: 0, warm: 0, cold: 0 };
        a.people.forEach(p => counts[p.level]++);
        const chips = [['hot', 'Горячие'], ['warm', 'Тёплые'], ['cold', 'Холодные']].map(([id, label]) =>
            `<button type="button" class="ad-chip${this._heatFilter === id ? ' active' : ''}" onclick="PayReadiness.setHeat('${id}')">${label} <span class="ad-chip-n">${counts[id]}</span></button>`).join('');
        const list = a.people.filter(p => p.level === this._heatFilter).sort((x, y) => y.score - x.score || y.estSum - x.estSum).slice(0, 200);
        const dn = {}; a.byDist.forEach(g => { dn[g.key] = g.label; });
        const rows = list.map(p => `<tr>
            <td class="pr-who"><b>${this.esc(p.name)}</b><span>${this.esc(p.email)}</span></td>
            <td>${this.ROLE_LABEL[p.role]}</td>
            <td>${this.esc(p.city || '—')}</td>
            <td>${this.esc(p.dist ? (dn[p.dist] || '') : '—')}</td>
            <td class="n">${p.est30} / ${p.est}</td>
            <td class="n">${p.invoices}</td>
            <td class="n">${p.days}</td>
            <td class="n"><span class="pr-score pr-${p.level}">${p.score}</span></td>
            <td>${p.offer === 'shop' ? 'Магазин' : 'Профи'}</td>
            <td class="pr-act">${this.offerCell(p)}</td></tr>`).join('');
        const bulk = this.bulkTargets().length;
        const bulkBtn = this._heatFilter === 'hot' && bulk
            ? `<button type="button" class="admin-btn pr-offer-send" style="margin:8px 0;" onclick="PayReadiness.bulkOffer()">Предложить всем горячим (${bulk})</button>` : '';
        el.innerHTML = `<div class="ad-chips" style="margin:0 0 4px;">${chips}</div>` + bulkBtn + (list.length
            ? `<div class="pr-wrap"><table class="pr-table pr-people"><thead><tr><th>Кто</th><th>Роль</th><th>Город</th><th>Дистрибьютор</th><th class="n">Смет 30д / всего</th><th class="n">КП, счетов</th><th class="n">Дней</th><th class="n">Балл</th><th>Что предлагать</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
            : '<div class="ad-card-note">В этой группе никого нет.</div>');
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = PayReadiness;
