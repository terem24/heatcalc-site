


window.AntiFraud = (() => {
    'use strict';
    const kinds = { device: 'Устройство', phone: 'Телефон', email: 'Почта', ip: 'IP' };
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const date = v => v ? new Date(v).toLocaleDateString('ru-RU') : '—';
    const name = u => [u.last_name, u.first_name, u.middle_name].filter(Boolean).join(' ') || u.username || u.email || 'Без имени';
    const digits = s => String(s || '').replace(/\D/g, '');
    const phone = value => {
        let n = digits(value);
        if (n.length === 11 && n[0] === '8') n = '7' + n.slice(1);
        if (/^9\d{9}$/.test(n)) n = '7' + n;
        return /^\d{10,15}$/.test(n) && !/(\d)\1{7}/.test(n) ? n : '';
    };
    function mailbox(value) {
        let [local, domain, extra] = String(value || '').trim().toLowerCase().split('@');
        if (!local || !domain || extra !== undefined) return '';
        
        if (['gmail.com', 'googlemail.com'].includes(domain)) {
            local = local.split('+')[0].replace(/\./g, '');
            domain = 'gmail.com';
        } else if (['yandex.ru', 'ya.ru', 'yandex.com', 'yandex.by', 'yandex.kz'].includes(domain)) {
            local = local.split('+')[0].replace(/\./g, '-');
            domain = 'yandex.ru';
        }
        return local ? local + '@' + domain : '';
    }

    function analyze(users, hits, sessions) {
        const people = new Map(users.map(u => [u.id, u]));
        const groups = new Map(), recorded = new Map(), histories = new Map();
        function add(kind, key, uid, at) {
            if (!key || !people.has(uid)) return;
            const id = kind + ':' + key;
            if (!groups.has(id)) groups.set(id, { kind, key, members: new Map(), last: 0 });
            const group = groups.get(id);
            const member = group.members.get(uid) || { user: people.get(uid), count: 0, last: 0 };
            member.count++;
            member.last = Math.max(member.last, Date.parse(at) || 0);
            group.last = Math.max(group.last, member.last);
            group.members.set(uid, member);
        }
        for (const u of users) {
            add('phone', phone(u.phone), u.id, u.created_at);
            add('email', mailbox(u.email), u.id, u.created_at);
        }
        for (const h of hits) {
            recorded.set(h.visit, h.user_id);
            add('device', h.device_id, h.user_id, h.at);
            add('ip', (h.ip || '').trim().toLowerCase(), h.user_id, h.at);
            if (!histories.has(h.user_id)) histories.set(h.user_id, []);
            histories.get(h.user_id).push(h);
        }
        const missing = sessions.filter(s => recorded.get(s.id) !== s.user_id);
        const appMissing = missing.filter(s => /Приложение/i.test(s.device)).length;
        const shared = [...groups.values()].filter(g => g.members.size > 1)
            .sort((a, b) => Number(a.kind === 'ip') - Number(b.kind === 'ip') || b.last - a.last);
        return { people, shared, histories, missing, appMissing, total: sessions.length };
    }

    async function readAll(makeQuery, alive) {
        const rows = [];
        for (;;) {
            if (!alive()) throw new Error('cancelled');
            const { data, error, count } = await makeQuery().range(rows.length, rows.length + 499);
            if (error) throw error;
            if (!data?.length) break;
            rows.push(...data);
            if (count != null ? rows.length >= count : data.length < 500) break;
        }
        return rows;
    }

    async function load(db, days, alive) {
        const { data, error } = await db.rpc('is_admin');
        if (error || data !== true) throw error || { code: '42501' };
        const since = new Date(Date.now() - days * 86400000).toISOString();
        const all = (table, fields, key, time) => readAll(() => {
            let query = db.from(table).select(fields, { count: 'exact' });
            if (time) query = query.gte(time, since);
            return query.order(key);
        }, alive);
        const [users, hits, sessions, payments] = await Promise.allSettled([
            all('users', 'id,first_name,last_name,middle_name,username,email,phone,created_at,account_type,auth_user_id,is_test,tour_done_at', 'id'),
            all('device_hits', 'visit,user_id,device_id,ip,at', 'visit', 'at'),
            all('user_sessions', 'id,user_id,device', 'id', 'started_at'),
            readAll(() => db.rpc('unconfirmed_payments', {p_days:0}, {count:'exact'})
                .order('created_at',{ascending:false}).order('id'), alive)
        ]);
        if (users.status === 'rejected') throw users.reason;
        const result = analyze(users.value, hits.value || [], sessions.value || []);
        result.payments = payments.status === 'fulfilled' ? payments.value : null;
        result.noHits = hits.status === 'rejected';
        result.noSessions = sessions.status === 'rejected';
        return result;
    }

    
    function observeTrials(users, hits, events, payments, estimates, actions, currentDays) {
        const real = users.filter(u => !u.is_test);
        const { shared, histories } = analyze(real, hits.filter(h => h.device_id?.trim()), []);
        const pairs = new Map(), profiles = new Map();
        for (const g of shared) {
            if (g.kind === 'ip') continue;
            const ids = [...g.members.keys()].sort();
            for (let i = 0; i < ids.length; i++) {
                for (const right of ids.slice(i + 1)) {
                    const left = ids[i], key = left + ':' + right;
                    if (!pairs.has(key)) pairs.set(key, { ids:[left,right], reasons:new Set() });
                    pairs.get(key).reasons.add(g.kind);
                    for (const id of [left,right]) if (!profiles.has(id)) profiles.set(id, {
                        user:g.members.get(id).user, events:[], payments:[], trials:[], other:0,
                        saved:new Set(), exported:new Set(), printed:0, excel:0, pdf:0, sent:0, paid:0, rub:0
                    });
                }
            }
        }
        const byId = new Map(profiles), byEmail = new Map();
        const mail = s => (s || '').trim().toLowerCase();
        for (const u of users) {
            if (u.auth_user_id) byId.set(u.auth_user_id,profiles.get(u.id));
            const email = mail(u.email);
            if (email) byEmail.set(email,byEmail.has(email) ? null : profiles.get(u.id));
        }
        const find = (id,email) => id ? byId.get(id) : byEmail.get(mail(email));
        for (const e of events) profiles.get(e.user_id)?.events.push(e);
        for (const p of payments) find(p.user_id,p.email)?.payments.push(p);
        for (const e of estimates) byId.get(e.user_id)?.saved.add(e.id);
        for (const a of actions) {
            const row = find(a.user_id,a.user_email);
            if (!row) continue;
            if (a.event === 'sent') { row.sent++; continue; }
            if (a.event !== 'printed') continue;
            row.printed++;
            if (a.calc_id && !['null','undefined'].includes(a.calc_id)) row.exported.add(a.calc_id);
            if (a.channel === 'excel') row.excel++;
            if (a.channel === 'pdf') row.pdf++;
        }
        for (const row of profiles.values()) {
            for (const p of row.payments) if (p.status === 'paid') {
                row.paid++;
                row.rub += Number(p.paid_rub ?? p.rub) || 0;
            }
            
            
            for (const t of row.events) {
                if (!['granted','returned'].includes(t.kind)) continue;
                const start = Date.parse(t.changed_at), end = Date.parse(t.now_until);
                const days = Math.round((end - start) / 86400000);
                const known = [2,7,14,currentDays].includes(days);
                const bonus = Math.abs(start - Date.parse(row.user.tour_done_at)) < 5000;
                const advance = row.payments.some(p => Date.parse(p.grace_until) === end);
                if (t.kind === 'granted' && !t.paid && !bonus && !advance && known &&
                    (!t.actor_label || t.actor_label === 'Сам пользователь') &&
                    Math.abs(end - start - days * 86400000) <= 120000) {
                    row.trials.push({start,days});
                } else row.other++;
            }
        }
        const rows = [...pairs.values()].map(pair => {
            const members = pair.ids.map(id => profiles.get(id)).sort((a,b) =>
                Date.parse(a.user.created_at) - Date.parse(b.user.created_at));
            return { members, reasons:[...pair.reasons], count:members.filter(r => r.trials.length).length };
        }).sort((a,b) => b.count - a.count || b.reasons.length - a.reasons.length);
        return { rows, real:real.length, covered:real.filter(u => histories.has(u.id)).length, histories };
    }

    async function loadTrials(db, people, alive) {
        const read = (table,fields,key='id',filter=q=>q) => readAll(() =>
            filter(db.from(table).select(fields,{count:'exact'})).order(key),alive);
        const parts = await Promise.all([
            read('device_hits','visit,user_id,device_id,ip,at','visit'),
            read('tariff_events','id,user_id,kind,changed_at,now_until,paid,actor_label','id',
                q => q.in('kind',['granted','returned'])),
            read('subscription_payments','id,user_id,email,status,paid_rub,rub,grace_until'),
            read('estimates','id,user_id'),
            read('invoice_events','id,user_id,user_email,calc_id,event,channel:meta->>channel','id',
                q => q.in('event',['printed','sent']))
        ]);
        const days = typeof Subscription !== 'undefined' ? Subscription.trialSettings().days : 14;
        return observeTrials([...people.values()],...parts,days);
    }

    function trialCard(pair,person) {
        const fmt = t => new Date(t).toLocaleString('ru-RU', {
            timeZone:'Europe/Moscow', dateStyle:'short', timeStyle:'short'
        });
        const status = ['Пробных не найдено','Пробный на одном аккаунте','Возможный повтор'][pair.count];
        return `<section class="af-box"><div class="af-row"><strong>${status}</strong>
            ${pair.reasons.map(k => '<span class="af-badge">' + kinds[k] + '</span>').join('')}</div>
            ${pair.members.map(r => person(r.user) + `
                <div class="af-note"><strong>Пробных · ${r.trials.length}</strong>
                ${r.trials.map(t => fmt(t.start) + ' МСК (' + t.days + ' дн.)').join(' · ')}
                · Прочих выдач Профи · ${r.other}<br>
                Сохранено смет · ${r.saved.size} · Выгружено разных расчётов · ${r.exported.size}<br>
                Выгрузок · ${r.printed} (PDF / печать · ${r.pdf}, Excel · ${r.excel}, без формата · ${r.printed-r.pdf-r.excel})
                · Отправок · ${r.sent}<br>
                Подтверждённых оплат · ${r.paid} · ${r.rub.toLocaleString('ru-RU')} ₽</div>`).join('')}</section>`;
    }

    
    
    const finite = value => !['number','string'].includes(typeof value) || value === '' || !Number.isFinite(+value) ? null : +value;
    function captureExport(app, channel) {
        try {
            const s = app.state, opts = app.printOptions || {};
            if (!s?.tgUser?.id || !s.calc_id) return null;
            const id = window.crypto.randomUUID();
            let device = null, power = null;
            try { device = window.SessionTrack?.deviceId() || null; } catch (_) {}
            try { power = finite(app.getHouseHeatLoss()); } catch (_) {}
            const info = {
                area:finite(s.area), floors:finite(s.floors), windows:finite(s.win), mat:finite(s.mat), power,
                city:String(s.selectedCity?.name || '').trim().slice(0,90), climate:finite(s.region),
                type:s.objectType === 'flat' ? 'flat' : 'house',
                eq:finite(app.lastEqSum), works:finite(app.lastWorksSum),
                showEq:!!opts.eq, showWorks:!!opts.works, version:finite(s.kpVersion),
                count:0, uniqueCount:0
            };
            return {p_user:s.tgUser.id, p_event:id, p_calc:String(s.calc_id), p_channel:channel,
                p_device:device, p_snapshot:{info, items:[],objectOpen:app.objectProState() === 'open'}};
        } catch (_) { return null; }
    }

    
    
    function captureRows(observation, equipment, rows) {
        const snap = observation?.p_snapshot;
        if (!snap?.info.showEq) return;
        try {
            const items = new Map();
            for (const indices of rows) {
                for (const index of indices) {
                    const it = equipment[index];
                    const code = String(it?.id || it?.originalId || '').slice(0,100);
                    if (!code) continue;
                    const line = items.get(code) || [code,0,0];
                    const qty = finite(it.q) ?? 1;
                    line[1] += qty;
                    line[2] += finite(it.sum) ?? qty * (finite(it.price) || 0);
                    items.set(code,line);
                }
            }
            snap.items = [...items.values()];
            snap.info.count = rows.length;
            snap.info.uniqueCount = items.size;
        } catch (_) {   }
    }

    function capturePrintRows(observation, clone, equipment) {
        try {
            const rows = [];
            for (const tr of clone.querySelectorAll('tr[data-eq-index]')) {
                if (tr.matches('.no-print, .hidden-col, .row-opt-out') || tr.style.display === 'none') continue;
                rows.push([Number(tr.dataset.eqIndex)]);
            }
            captureRows(observation, equipment, rows);
        } catch (_) {   }
    }

    function captureLink(app, equipment, eq, works) {
        try {
            const obs = captureExport(app,'link');
            if (!obs) return null;
            Object.assign(obs.p_snapshot.info,{showEq:!!eq,showWorks:!!works});
            const included = equipment.filter(it=>it && !it.isOpt);
            captureRows(obs,included,included.map((_,i)=>[i]));
            return obs;
        } catch (_) { return null; }
    }

    async function recordExport(db, payload) {
        
        for (const delay of [0,1500,6000,30000]) {
            if (delay) await new Promise(resolve => setTimeout(resolve,delay));
            try {
                const {error} = await db.rpc('record_export_observation',payload);
                if (!error) return true;
                if (['42501','P0001','22P02'].includes(error.code)) break;
            } catch (_) {   }
        }
        console.warn('[Антифрод] Не удалось записать выгрузку');
        return false;
    }

    const place = a => (typeof a.city === 'string' && a.city) || ({150:'Сибирь',130:'Сибирь',120:'Урал',100:'Центр',78:'Юг',60:'Юг'})[a.climate] || '';
    const normPlace = a => place(a).toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
    function houseSignals(a,b) {
        const different = k => a[k] != null && b[k] != null && a[k] !== b[k];
        const delta = k => a[k] > 0 && b[k] > 0 ? Math.abs(b[k] - a[k]) / a[k] : 0;
        const area = delta('area'), floors = a.floors > 0 && b.floors > 0 && different('floors');
        const reasons = [];
        if (different('type')) reasons.push('Сменился тип объекта');
        if (normPlace(a) && normPlace(b) && !!a.city === !!b.city && normPlace(a) !== normPlace(b))
            reasons.push(a.city ? 'Сменился город' : 'Сменился регион');
        if (floors && Math.abs(a.floors - b.floors) > 1) reasons.push('Этажность изменилась на два и более этажа');
        if (area > 0.30) reasons.push('Площадь изменилась более чем на 30%');
        else if (area >= 0.20 && (floors || different('mat') || delta('power') >= 0.25))
            reasons.push('Площадь изменилась от 20% вместе с этажностью, стенами или мощностью');
        return reasons;
    }

    
    const modeKey = 'quote_observation';
    const basic = r => r.access_kind === 'base' && ['base','free'].includes(r.tariff);
    const validType = v => ['house','flat'].includes(v);
    function comparePassport(a,b) {
        const area = finite(a.area), next = finite(b.area);
        const areaKnown = area > 0 && next > 0;
        const windows = finite(a.windows), now = finite(b.windows);
        const floors = finite(a.floors), levels = finite(b.floors);
        const delta = areaKnown ? Math.abs(next - area) / area : 0;
        const reasons = [];
        if (validType(a.type) && validType(b.type) && a.type !== b.type)
            reasons.push('Изменился тип объекта');
        if (delta > 0.30) reasons.push('Площадь изменилась более чем на 30%');
        else if (delta > 0.20) {
            if (floors > 0 && levels > 0 && floors !== levels)
                reasons.push('Изменились этажность и площадь более чем на 20%');
            if (windows > 0 && now > 0 && Math.abs(now - windows) / windows > 0.40)
                reasons.push('Площадь изменилась более чем на 20%, число окон — более чем на 40%');
        }
        const partial = !areaKnown || !validType(a.type) || !validType(b.type) ||
            (delta > 0.20 && !(windows > 0 && now > 0 && floors > 0 && levels > 0));
        return {reasons, partial};
    }

    function observeGroup(g) {
        const first = g.rows.find(basic);
        g.passport = first;
        g.restricted = g.compared = g.incomplete = 0;
        for (const r of g.rows) {
            if (!basic(r)) continue;
            if (r === first) { r.forecast = 'Паспорт · первая базовая выгрузка в журнале'; continue; }
            const {reasons,partial} = comparePassport(first.info,r.info);
            g.compared++;
            if (reasons.length) {
                r.wouldLimit = true;
                g.restricted++;
                r.forecast = 'Попала бы под ограничение · ' + reasons.join('. ');
            } else if (partial) {
                g.incomplete++;
                r.forecast = 'Недостаточно данных для полной проверки';
            } else r.forecast = 'Правки в пределах правил';
        }
    }

    
    
    function archiveCoverage(events, rows) {
        const byCalc = new Map();
        const keyOf = r => JSON.stringify([r.user_id,r.calc_id,r.channel === 'link']);
        for (const r of rows) {
            const key = keyOf(r);
            const time = Date.parse(r.created_at);
            if (Number.isFinite(time)) byCalc.set(key,Math.min(byCalc.get(key) ?? Infinity,time));
        }
        let older = 0, missing = 0;
        for (const e of events) {
            const first = byCalc.get(keyOf(e));
            if (first == null) missing++;
            else if (Date.parse(e.created_at) < first - 120000) older++;
        }
        return {total:events.length,links:events.filter(e=>e.channel === 'link').length,older,missing};
    }

    function exportHistory(rows,observe = true) {
        const groups = new Map();
        for (const row of rows) {
            const key = row.user_id + ':' + row.calc_id;
            if (!groups.has(key)) groups.set(key,{user:row.user_id, calc:row.calc_id, rows:[], flags:0});
            groups.get(key).rows.push({...row,info:row.info && typeof row.info === 'object' ? row.info : {}});
        }
        for (const g of groups.values()) {
            g.rows.sort((a,b) => a.id - b.id);
            g.rows = g.rows.map((r,i,list) => {
                const previous = list[i-1]?.info;
                let flags = i ? houseSignals(previous,r.info) : [];
                let fromFirst = false;
                if (i > 1 && !flags.length) {
                    flags = houseSignals(list[0].info,r.info);
                    fromFirst = flags.length > 0;
                }
                if (flags.length) g.flags++;
                return {...r,previous,flags,fromFirst};
            });
            if (observe) observeGroup(g);
        }
        return [...groups.values()].sort((a,b) => Number(!!b.flags) - Number(!!a.flags) ||
            b.rows.at(-1).id - a.rows.at(-1).id);
    }

    function productChanges(before, after) {
        const index = list => new Map(list.filter(line => Array.isArray(line) && typeof line[0] === 'string').map(line => [line[0],line]));
        const a = index(before), b = index(after), result = [];
        for (const code of new Set([...a.keys(),...b.keys()])) {
            const x = a.get(code), y = b.get(code);
            if (!x || !y || x[1] !== y[1] || x[2] !== y[2]) result.push({code,x,y});
        }
        return result;
    }

    const formatN = n => finite(n) === null ? '—' : Number(n).toLocaleString('ru-RU');
    const accessLabels = new Map(Object.entries({
        paid:'Оплаченный Профи', advance:'Аванс «Я оплатил»', permanent:'Бессрочный Профи',
        temporary:'Временный Профи', object:'Профи на объект', object_advance:'Аванс на объект',
        staff:'Служебная роль', base:'Базовый доступ', unknown:'Основание неизвестно'
    }));
    function exportEntry(r,first,details) {
        const b = r.info, a = r.previous;
        const fields = [
            ['Объект',v => v.type === 'flat' ? 'Квартира' : v.type === 'house' ? 'Дом' : '—'],['Город / регион',place],
            ['Площадь, м²',v => formatN(v.area)],['Этажей',v => formatN(v.floors)],
            ['Мощность, кВт',v => formatN(v.power)],['Коэф. стен',v => formatN(v.mat)],
            ['Окон',v => formatN(v.windows)],['Позиций в файле',v => formatN(v.uniqueCount == null ? null : v.count)],
            ['Артикулов',v => formatN(v.uniqueCount ?? v.count)],['Оборудование, ₽',v => formatN(v.eq)],
            ['Монтаж, ₽',v => formatN(v.works)]
        ];
        const info = fields.map(([label,fn]) => {
            const prev = a && fn(a), next = fn(b);
            return '<div><small>' + label + '</small>' + (a && prev !== next ?
                esc(prev || '—') + ' → <b>' + esc(next || '—') + '</b>' : esc(next || '—')) + '</div>';
        }).join('');
        const flags = r.flags.length ? '<div class="af-flag">Возможно, другой дом · ' +
            (r.fromFirst ? 'с первой выгрузки' : 'с предыдущей выгрузки') + '. ' + r.flags.join('. ') +
            (r.fromFirst ? '<br>В начале · ' + fields.slice(0,6).map(([,fn])=>esc(fn(first)||'—')).join(' · ') : '') + '</div>' : '';
        const dateTime = new Date(r.created_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'});
        const plan = new Map([['base','Базовый'],['free','Бесплатный'],['pro','Профи'],['manager','Менеджер'],
            ['admin','Администратор'],['viewer','Наблюдатель']]).get(r.tariff) || r.tariff || '—';
        const sections = [b.showEq && 'оборудование', b.showWorks && 'монтаж'].filter(Boolean).join(' и ') || 'без ценовых разделов';
        return `<article class="af-event"><strong>${dateTime} МСК · ${r.channel==='link'?'Клиентская ссылка':r.channel==='excel'?'Excel':'PDF / печать'}</strong>
            · КП ${esc(b.version || '—')} · ${sections}
            ${b.uniqueCount == null ? '<div class="af-note">Старая запись. Артикулы по расчёту до выгрузки.</div>' : ''}
            <div class="af-note">Тариф «${esc(plan)}» · ${accessLabels.get(r.access_kind) || 'Нет данных'}
            <br>Устройство · ${esc(r.device_id || 'нет ID')}</div>${flags}
            ${r.forecast ? '<div class="' + (r.wouldLimit ? 'af-flag' : 'af-note') + '"><strong>Прогноз</strong> · ' + esc(r.forecast) + '</div>' : ''}
            <div class="af-values">${info}</div>${details}</article>`;
    }

    function equipmentDetails(g,i) {
        if (!g.products) return '';
        const current = g.products.get(g.rows[i].id), prev = i ? g.products.get(g.rows[i-1].id) : [];
        if (!current || !prev) return '<p>Состав недоступен.</p>';
        const changes = productChanges(prev,current);
        if (!changes.length) return '<p class="af-note">' + (i ? 'Состав и суммы по артикулам без изменений.' : 'Нет артикулов.') + '</p>';
        const line = x => x ? 'кол-во ' + formatN(x[1]) + ' / ' + formatN(x[2]) + ' ₽' : '—';
        const title = i ? 'Добавлено ' + changes.filter(c=>!c.x).length + ' · убрано ' + changes.filter(c=>!c.y).length +
            ' · изменено ' + changes.filter(c=>c.x && c.y).length : 'Исходный состав · ' + changes.length;
        return '<details><summary>' + title + '</summary>' + changes.map(c =>
            '<div><b>' + esc(c.code) + '</b> · ' + (i ? line(c.x)+' → ' : '') + line(c.y) + '</div>').join('') + '</details>';
    }

    const css = `<style>
    #admin_antifraud{color:var(--text-main);font-size:14px;line-height:1.45;padding:8px 0 24px}
    #admin_antifraud .af-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    #admin_antifraud .af-title{font-size:20px;font-weight:700;margin:0 auto 0 0}
    #admin_antifraud :is(button,input,select){color:inherit;font:inherit;border:1px solid var(--border);border-radius:9px;padding:8px 12px;background:var(--surface);min-height:38px;max-width:100%}
    #admin_antifraud button{cursor:pointer;overflow-wrap:anywhere}
    #admin_antifraud select{width:auto;min-width:106px}
    #admin_antifraud button:hover{border-color:var(--primary,#4888df)}
    #admin_antifraud input{flex:1;min-width:0;width:100%}
    #admin_antifraud .af-note{font-size:13px;color:var(--text-sec);margin:6px 0 12px}
    #admin_antifraud .af-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}
    #admin_antifraud .af-tabs button{font-size:13px;padding:7px 10px}
    #admin_antifraud button[aria-pressed=true]{background:#295fae;color:white;border-color:#295fae}
    #admin_antifraud .af-box{border:1px solid var(--border);border-radius:12px;background:var(--surface);margin:10px 0;padding:13px 16px;overflow-wrap:anywhere}
    #admin_antifraud .af-person{display:grid;grid-template-columns: minmax(0,1.4fr) minmax(0,1fr) auto;gap:10px;align-items:center;border-top:1px solid var(--border);padding:10px 0}
    #admin_antifraud .af-person:last-child{padding-bottom:0}
    #admin_antifraud .af-person small{display:block;color:var(--text-sec);font-size:12px}
    #admin_antifraud .af-person button{font-size:13px}
    #admin_antifraud .af-link{background:none;border:none;text-align:left;padding:0;min-height:28px;font-size:14px!important;font-weight:600}
    #admin_antifraud .af-link:hover{text-decoration:underline}
    #admin_antifraud .af-badge{background:rgba(78,141,228,.14);padding:4px 9px;border-radius:6px;font-size:12px;font-weight:600}
    #admin_antifraud .af-event{border-top:1px solid var(--border);padding:14px 0;margin-top:12px}
    #admin_antifraud .af-values{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px;margin:12px 0}
    #admin_antifraud .af-values small{display:block;color:var(--text-sec)}
    #admin_antifraud .af-flag{background:rgba(224,150,25,.16);border-left:3px solid #d99023;padding:5px 9px;border-radius:4px}
    #admin_antifraud summary{cursor:pointer}
    @media(max-width:680px){
        #admin_antifraud .af-title{font-size:17px}
        #admin_antifraud .af-row{gap:6px}
        #admin_antifraud .af-row :is(select,button){padding-inline:8px;font-size:13px}
        #admin_antifraud .af-row select{min-width:94px}
        #admin_antifraud input::placeholder{font-size:12px}
        #admin_antifraud .af-person{grid-template-columns:minmax(0,1fr) auto;gap:5px}
        #admin_antifraud .af-person>div:nth-child(2){grid-column:1;font-size:13px}
        #admin_antifraud .af-person>:last-child{grid-column:2;grid-row:1/3}
        #admin_antifraud .af-box{padding:10px}
    }
    </style>`;

    async function paymentPermission(box, app, db, userId) {
        const owner = () => app.getAdminRole() === 'super_admin';
        if (!owner() && app.getAdminRole() !== 'admin') return;
        try {
            const { data: row, error } = await db.from('payment_grace_state')
                .select('reason,retry_at,version').eq('user_id',userId).maybeSingle();
            if (error) throw error;
            if (!box.isConnected) return;
            const pending = !!row?.retry_at;
            const reason = { advance:'Аванс уже выдан', rejected:'Заявка отклонена', removed:'Профи снят вручную' };
            const text = !row ? 'Лимит аванса свободен' : pending ? 'Разрешён один дополнительный аванс' :
                (reason[row.reason] || 'Аванс закрыт') + '. Повтор закрыт';
            box.innerHTML = '<strong>«Я оплатил» · ' + esc(text) + '</strong>';
            if (!owner() || !row) return;
            const button = document.createElement('button');
            button.className = 'admin-btn';
            button.type = 'button';
            button.style.cssText = 'display:block;margin-top:7px;white-space:normal;height:auto;padding:8px 12px';
            button.textContent = pending ? 'Отозвать разрешение на аванс' : 'Разрешить ещё один аванс';
            box.appendChild(button);
            button.onclick = async () => {
                if (button.disabled || !owner()) return;
                button.disabled = true;
                try {
                    const ok = await app.confirm(pending
                        ? 'Отменить неиспользованное разрешение? Текущий доступ сохранится.'
                        : 'Следующая подходящая заявка даст Профи на 24 часа или один расчёт до проверки оплаты. Разрешение действует один раз. Пробный период и статус оплаты не изменятся.',
                        'Аванс по кнопке «Я оплатил»', pending ? 'Отозвать' : 'Разрешить');
                    if (!ok || !box.isConnected || !owner()) return;
                    const { error } = await db.rpc('set_payment_grace_retry', {
                        p_user_id:userId, p_allow:!pending, p_version:row.version
                    });
                    if (error) throw error;
                    if (box.isConnected) await Promise.all([paymentPermission(box,app,db,userId),app.renderAdminTariffHistory(userId)]);
                } catch (e) {
                    if (box.isConnected) await paymentPermission(box,app,db,userId);
                    app.alert(e?.code === '42501' ? 'Изменить разрешение может только владелец.' :
                        'Проверьте текущее состояние аванса. Заявка могла измениться.');
                } finally { button.disabled = false; }
            };
        } catch (e) { box.textContent = 'Не удалось проверить доступ по кнопке «Я оплатил».'; }
    }

    function paymentRow(row, u, person) {
        const fmt = t => new Date(t).toLocaleString('ru-RU', {
            timeZone:'Europe/Moscow', dateStyle:'short', timeStyle:'short'
        });
        const plan = ({month:'Месяц',year:'Год',object:'Один расчёт'})[row.plan] || row.plan || 'Тариф не указан';
        const amount = row.rub == null ? '' : ' · ' + Number(row.rub).toLocaleString('ru-RU') + ' ₽';
        const rejected = row.status === 'rejected';
        const type = row.benefit === 'object' ? 'Один расчёт' : 'Профи на 24 часа';
        const period = row.starts_at ? fmt(row.starts_at) + ' — ' + (row.ends_at ? fmt(row.ends_at) : 'срок не указан') + ' МСК' :
            rejected ? 'Смета не открывалась' : 'Смета ещё не выбрана';
        const details = row.benefit === 'none' ? 'Аванс не выдавался' :
            esc(type + ' · ' + period) + (row.starts_at ?
            '<div>Создано смет · ' + Number(row.saved) + ' &nbsp; Выгружено или отправлено смет · ' + Number(row.exported) +
            '</div><div>PDF / печать · ' + Number(row.pdf) + ' &nbsp; Excel · ' + Number(row.excel) + ' &nbsp; Отправки · ' + Number(row.links) + '</div>' : '');
        return `<section class="af-box"><div class="af-row"><span class="af-badge">${rejected ? 'Отклонена' : 'Ждёт проверки'}</span>
            ${row.is_test ? '<span class="af-badge">Тест</span>' : ''}<strong>${esc(plan)}${esc(amount)}</strong>
            <span>${esc(fmt(row.created_at))} МСК</span></div>
            <div class="af-note">${details}</div>
            ${u ? person(u) : '<div>Без привязки к профилю</div>'}
            ${row.email && row.email !== u?.email ? '<small>Почта заявки · ' + esc(row.email) + '</small>' : ''}</section>`;
    }

    function modePanel(data,groups,canEdit,only) {
        const mode = data.mode;
        const option = (k,title) => '<button type="button" data-mode="' + k + '" aria-pressed="' +
            (mode === k) + '" ' + (!canEdit || data.saving || !mode ? 'disabled' : '') + '>' + title + '</button>';
        const head = '<section class="af-box"><div class="af-row"><strong>Базовый · контроль объекта</strong>' +
            '<div class="af-tabs" role="group" aria-label="Режим контроля объекта">' +
            option('off','Выключено') + option('observe','Наблюдение') +
            '<button type="button" disabled title="Недоступно в этом выпуске">Ограничение выгрузок</button></div></div>' +
            (data.modeError ? '<p role="alert">' + esc(data.modeError) + '</p>' : '') +
            (data.saving ? '<p role="status">Сохраняем настройку…</p>' : '');
        if (mode !== 'observe') return head + '<div class="af-note">Прогноз отключён. Журнал выгрузок сохраняется. Блокировок нет.</div></section>';
        const summary = (label,list) => {
            const n = prop => list.reduce((sum,g) => sum + g[prop],0);
            const flagged = list.filter(g=>g.restricted);
            const profiles = new Set(flagged.map(g=>g.user)).size;
            return '<div><strong>' + label + '</strong> · смет с паспортом ' + list.length +
                ' · повторных выгрузок ' + n('compared') + ' · под ограничение попало бы <b>' + n('restricted') +
                '</b> (смет ' + flagged.length + ', аккаунтов ' + profiles + ')' +
                (n('incomplete') ? ' · неполные данные ' + n('incomplete') : '') + '</div>';
        };
        const target = groups.filter(g=>g.passport);
        const live = target.filter(g=>data.people.has(g.user) && !data.people.get(g.user).is_test);
        const tests = target.filter(g=>data.people.get(g.user)?.is_test);
        const unknown = target.filter(g=>!data.people.has(g.user));
        const arc = data.archive;
        return head + '<div class="af-note">Прогноз за всё время по выбранным аккаунтам и сметам. Контроль объекта никого не блокирует.</div>' +
            summary('Обычные аккаунты',live) + (tests.length ? summary('Тестовые',tests) : '') +
            (unknown.length ? summary('Без профиля',unknown) : '') +
            '<div class="af-tabs"><button type="button" data-action="forecast" aria-pressed="' + only +
            '">Только срабатывания · ' + target.reduce((n,g)=>n+g.restricted,0) + '</button></div>' +
            '<details class="af-note"><summary>Правила прогноза и полнота данных</summary>' +
            'Эталон — первая доступная выгрузка с базовым доступом по аккаунту и номеру сметы. ' +
            'Смена месяца, формата и версии его не меняет. Отмечаем смену типа объекта, изменение площади более чем на 30% ' +
            'или более чем на 20% вместе со сменой этажности или изменением числа окон более чем на 40%. ' +
            'Окна в ранних записях неизвестны. Тариф и основание доступа берём на момент события. Профи и доступ на объект не учитываем. ' +
            'Каждый PDF, Excel и создание ссылки учитываются отдельно. Обычная метка «Возможно, другой дом» шире этих правил.' +
            '<p>По всей базе · ' + (arc ? 'событий печати и Excel в журнале КП ' + (arc.total - arc.links) + ', ссылок ' + arc.links +
            '. Без снимков по номеру, аккаунту и способу выдачи ' + arc.missing + ', раньше первого снимка более чем на две минуты ' +
            arc.older + '. Для прогноза нужны снимки на момент выгрузки.' : 'Сверка с архивом недоступна.') + '</p></details></section>';
    }

    function passportText(g) {
        const p = g.passport, a = p.info;
        const type = a.type === 'house' ? 'дом' : a.type === 'flat' ? 'квартира' : 'тип неизвестен';
        return '<p class="af-note">Паспорт от ' + esc(new Date(p.created_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})) +
            ' МСК · ' + type + ' · ' + esc(place(a) || 'регион неизвестен') + ' · ' + formatN(a.area) + ' м² · этажей ' +
            formatN(a.floors) + ' · окон ' + formatN(a.windows) + ' · ' + formatN(a.power) + ' кВт</p>';
    }

    function mount(root, app, db) {
        const allowed = () => ['super_admin', 'admin'].includes(app.getAdminRole()) &&
            app.tabVisibleFor('antifraud', app.getAdminRole(), app.isAnalyticsOwner());
        if (!allowed()) { root.textContent = 'Нет доступа'; return; }
        const state = app._antiFraudView ||= {};
        state.days ||= 30;
        state.kind ||= 'all';
        state.query ||= '';
        let data, generation = 0, limit = 20;
        root.innerHTML = css + `
            <div class="af-row"><h3 class="af-title">Антифрод</h3>
            <select aria-label="Период журнала">${[7, 30, 90].map(n => `<option value="${n}" ${state.days === n ? 'selected' : ''}>${n} дней</option>`).join('')}</select>
            <button type="button" data-action="reload">Обновить</button></div>
            <p class="af-note">Только наблюдение. Совпадение может объясняться общим компьютером или сетью. Период относится к визитам. Контакты и неподтверждённые оплаты проверяются за всё время.</p>
            <div class="af-row"><input type="search" aria-label="Поиск аккаунтов" placeholder="ФИО, почта, телефон, IP или ID" autocomplete="off">
            <button type="button" data-action="reset">Сбросить</button></div>
            <div class="af-result" aria-live="polite"></div>`;
        const output = root.querySelector('.af-result'), input = root.querySelector('input');
        input.value = state.query;
        function person(u, extra = '') {
            const role = ({ base:'Базовый', free:'Бесплатный', pro:'Профи', admin:'Администратор', manager:'Менеджер', viewer:'Наблюдатель' })[u.account_type] || u.account_type || '—';
            return `<div class="af-person">
                <div><button type="button" class="af-link" data-card="${esc(u.id)}">${esc(name(u))}</button>
                <small>${esc(role)} · регистрация ${date(u.created_at)}</small></div>
                <div>${esc(u.email || '—')}<small>${esc(u.phone || 'Без телефона')}</small>${extra}</div>
                ${state.userId === u.id ? '<span class="af-badge">Выбран</span>' :
                    `<button type="button" data-user="${esc(u.id)}">Связи</button>`}</div>`;
        }
        const aliveFor = current => current === data && root.isConnected && allowed();
        const mayChange = () => allowed() && app.getAdminRole() === 'super_admin';
        async function setMode(current,mode) {
            if (!mayChange() || !current?.mode || current.saving || mode === current.mode ||
                !['off','observe'].includes(mode)) return;
            current.saving = true;
            current.modeError = '';
            render();
            try {
                const {data:row,error} = await db.from('app_settings').upsert({
                    key:modeKey, value:{mode}, updated_at:new Date().toISOString()
                },{onConflict:'key'}).select('value').single();
                if (error || row?.value?.mode !== mode) throw error || new Error();
                current.mode = mode;
                current.exports = exportHistory(current.rawExports,mode === 'observe');
                state.onlyForecast = false;
            } catch (_) {
                current.modeError = 'Не удалось подтвердить смену режима. Нажмите «Обновить».';
            } finally {
                current.saving = false;
                if (aliveFor(current)) render();
            }
        }
        async function fetchExports(current) {
            current.loadingExports = true;
            try {
                const [history,setting,archive] = await Promise.allSettled([
                    readAll(() => db.from('export_observations')
                        .select('id,user_id,calc_id,created_at,channel,device_id,tariff,access_kind,info:snapshot->info',{count:'exact'})
                        .order('id'), () => aliveFor(current)),
                    db.from('app_settings').select('value').eq('key',modeKey).maybeSingle(),
                    readAll(() => db.from('invoice_events').select('id,user_id,calc_id,event,created_at,channel:meta->>channel',{count:'exact'})
                        .in('event',['printed','sent']).order('id'), () => aliveFor(current))
                ]);
                if (history.status === 'rejected') throw history.reason;
                const cfg = setting.value;
                if (!cfg || cfg.error) current.modeError = 'Не удалось прочитать режим. Нажмите «Обновить».';
                else current.mode = cfg.data?.value?.mode === 'off' ? 'off' : 'observe';
                current.rawExports = history.value;
                current.exports = exportHistory(history.value,current.mode === 'observe');
                if (archive.status === 'fulfilled') current.archive = archiveCoverage(
                    archive.value.filter(e=>e.event === 'printed' || e.channel === 'link'),history.value);
                if (current.mode !== 'observe') state.onlyForecast = false;
            } catch (_) { current.exportError = true; }
            if (aliveFor(current)) render();
        }
        async function fetchProducts(current,g,button) {
            if (!g || g.busy) return;
            g.busy = true;
            button.disabled = true;
            button.textContent = 'Загружаем состав…';
            try {
                const rows = await readAll(() => db.from('export_observations')
                    .select('id,items:snapshot->items',{count:'exact'}).eq('user_id',g.user).eq('calc_id',g.calc)
                    .order('id'), () => aliveFor(current));
                g.products = new Map(rows.map(r => [r.id,r.items]));
            } catch (_) { g.failed = true; }
            g.busy = false;
            if (aliveFor(current)) render();
        }
        function showExports(q,ids,badges) {
            const header = '<div class="af-tabs">' + badges + '</div>' +
                (state.userId ? '<button type="button" data-action="reset">Все аккаунты</button>' : '');
            if (!data.exports) {
                output.innerHTML = header + (data.exportError ?
                    '<p role="alert">Не удалось загрузить журнал выгрузок. Нажмите «Обновить».</p>' : '<p>Загружаем историю выгрузок…</p>');
                if (!data.loadingExports) fetchExports(data);
                return;
            }
            const query = q.replace(/^№\s*/,'');
            const groups = data.exports.filter(g => (!state.userId || g.user === state.userId) &&
                (!query || ids.has(g.user) || g.calc.toLowerCase().includes(query) ||
                g.rows.some(r => r.device_id?.toLowerCase().includes(query))));
            const marked = groups.filter(g => g.flags);
            const only = !!state.onlyForecast && data.mode === 'observe';
            const list = only ? groups.filter(g=>g.restricted) : state.onlyFlags ? marked : groups;
            output.innerHTML = header + modePanel(data,groups,mayChange(),only) + `
                <div class="af-row"><strong>Смет · ${groups.length} &nbsp; Выгрузок · ${groups.reduce((n,g)=>n+g.rows.length,0)}</strong>
                <button type="button" data-action="flags" aria-pressed="${!!state.onlyFlags}">Возможно, другой дом · ${marked.length}</button></div>
                <details class="af-note"><summary>Как сравниваем выгрузки</summary>
                Вся история с момента запуска. Сравниваем внутри аккаунта и номера сметы с предыдущей и первой выгрузкой.
                Отмечаем смену города, региона или типа объекта, изменение этажности от двух этажей, площади более чем на 30%
                или от 20% вместе со сменой этажности, коэффициента стен или мощности от 25%.
                Цены и состав сами по себе не дают сигнал. Это повод проверить изменения, автоматических ограничений нет.
                Показаны суммы расчёта и выбранные разделы. Печать не подтверждает скачивание, создание ссылки — её отправку.
                Тариф определён на сервере при записи, параметры переданы приложением. Временный доступ может быть пробным или выданным вручную.</details>
                ` + (list.slice(0,limit).map(g => {
                    const user = data.people.get(g.user);
                    const last = g.rows.at(-1), index = data.exports.indexOf(g);
                    const open = g.open ?? (only || list.length === 1);
                    return `<section class="af-box"><div class="af-row"><strong>Смета № ${esc(g.calc)}</strong>
                        <span class="af-badge">${g.rows.length} выгрузок</span>
                        ${user?.is_test ? '<span class="af-badge">Тест</span>' : ''}
                    ${g.restricted ? '<span class="af-flag">Под ограничение · ' + g.restricted + '</span>' : ''}
                    ${g.flags ? '<span class="af-flag">Возможно, другой дом</span>' : ''}
                        <span>${date(last.created_at)} · ${formatN(last.info.area)} м²</span></div>
                        ${user ? person(user) : 'Профиль недоступен'}
                    ${g.passport ? passportText(g) : ''}
                        <button type="button" data-expand="${index}" aria-expanded="${open}">${open?'Свернуть':'Показать историю'}</button>
                        ${open ? (g.products ? '' : ' <button type="button" data-products="' + index + '"' + (g.busy?' disabled':'') + '>' +
                            (g.failed ? 'Повторить загрузку артикулов' : g.busy ? 'Загружаем…' : 'Сравнить оборудование') + '</button>') +
                            g.rows.map((r,i) => only && !r.wouldLimit ? '' : exportEntry(r,g.rows[0].info,equipmentDetails(g,i))).reverse().join('') : ''}</section>`;
                }).join('') || '<p>По выбранным условиям записей нет.</p>') +
                (list.length > limit ? '<button type="button" data-action="more">Показать ещё</button>' : '');
        }
        function render() {
            if (!data || !root.isConnected || !allowed()) return;
            root.querySelector('select').disabled = ['trials','exports'].includes(state.kind);
            input.placeholder = state.kind === 'exports' ? 'Номер сметы, ФИО, почта, телефон или устройство' : 'ФИО, почта, телефон, IP или ID';
            const { people, histories, missing, appMissing, total, noHits, noSessions } = data;
            const selected = people.get(state.userId);
            const q = state.query.trim().toLowerCase();
            const numbers = /^[+() 0-9-]+$/.test(q) && digits(q);
            const matches = u => [name(u), u.email, u.username, u.id].some(x => x && x.toLowerCase().includes(q)) ||
                (numbers && (digits(u.phone).includes(numbers) || phone(u.phone)?.includes(phone(q) || numbers)));
            const users = q ? [...people.values()].filter(u => matches(u) ||
                histories.get(u.id)?.some(h => [h.device_id, h.ip].some(s => s?.toLowerCase().includes(q)))) : [];
            const ids = new Set(users.map(u => u.id));
            const groups = data.shared.filter(g => (!state.userId || g.members.has(state.userId)) &&
                (!q || g.key.includes(q) || [...g.members.keys()].some(id => ids.has(id))));
            const filtered = groups.filter(g => state.kind === 'all' || g.kind === state.kind);
            const tab = (k, label, n) => `<button type="button" data-kind="${k}" aria-pressed="${state.kind === k}">${label} · ${n}</button>`;
            const payments = (data.payments || []).filter(r => (!state.userId || r.user_id === state.userId) &&
                (!q || ids.has(r.user_id) || [r.email,r.id,r.user_id].some(v => v?.toLowerCase().includes(q))));
            const badges = tab('all','Все группы',groups.length) + Object.keys(kinds).map(k =>
                tab(k, kinds[k], groups.filter(g => g.kind === k).length)).join('') +
                '<button type="button" data-kind="trials" aria-pressed="' + (state.kind === 'trials') + '">Пробные периоды</button>' +
                '<button type="button" data-kind="exports" aria-pressed="' + (state.kind === 'exports') + '">История выгрузок</button>' +
                tab('payments','Неподтверждённые оплаты',data.payments ? payments.length : '—');
            if (state.kind === 'exports') return showExports(q,ids,badges);
            if (state.kind === 'trials') {
                const header = '<div class="af-tabs">' + badges + '</div>' +
                    (state.userId ? '<button type="button" data-action="reset">Все аккаунты</button>' : '');
                if (!data.trials) {
                    output.innerHTML = header + (data.trialError ?
                        '<p role="alert">Не удалось сверить пробные периоды. Нажмите «Обновить».</p>' :
                        '<p>Сверяем выдачи, сметы и оплаты…</p>');
                    if (!data.trialError && !data.loadingTrials) {
                        const current = data;
                        current.loadingTrials = true;
                        const alive = () => current === data && root.isConnected && allowed();
                        loadTrials(db,people,alive).then(report => {
                            if (alive()) { current.trials = report; render(); }
                        }, () => {
                            if (alive()) { current.trialError = true; render(); }
                        });
                    }
                    return;
                }
                const report = data.trials;
                const pairs = report.rows.filter(p => (!state.userId || p.members.some(r => r.user.id === state.userId)) &&
                    (!q || p.members.some(({user:u}) => matches(u) || mailbox(u.email).includes(q) ||
                        report.histories.get(u.id)?.some(h => [h.device_id,h.ip].some(v => v?.toLowerCase().includes(q))))));
                output.innerHTML = header +
                    `<div class="af-box"><strong>Возможных повторов · ${pairs.filter(p => p.count === 2).length} из ${pairs.length} пар</strong>
                    <div class="af-note">Проверено аккаунтов без тестовых · ${report.real}. С ID устройства · ${report.covered}.
                    Весь доступный журнал, независимо от периода визитов. Совпадения только по IP сюда не входят.</div>
                    <details><summary>Как считаем</summary><p class="af-note">
                    В паре должны совпасть устройство, телефон из анкеты или почта с учётом алиасов. Это не доказывает, что владелец один.
                    Возможный повтор означает, что на обоих аккаунтах есть выдача на типичный пробный срок.
                    Исключаем известные бонусы за обучение, авансы, оплаты и выдачи с известным другим автором.
                    В старых записях причина приблизительная. Данные устройств могут быть неполными.
                    За всё время считаем сохранённые в базе сметы без удалённых, разные ID выгруженных расчётов, действия печати и экспорта,
                    отправки и подтверждённые в журнале платежи. Одно действие не гарантирует скачивание файла.</p></details></div>` +
                    (pairs.slice(0,limit).map(p => trialCard(p,person)).join('') || '<p>Совпадений по выбранным условиям нет.</p>') +
                    (pairs.length > limit ? '<button type="button" data-action="more">Показать ещё</button>' : '');
                return;
            }
            if (state.kind === 'payments') {
                const pending = payments.filter(r => r.status === 'requested').length;
                output.innerHTML = '<div class="af-tabs">' + badges + '</div>' +
                    (state.userId ? '<button type="button" data-action="reset">Все аккаунты</button>' : '') +
                    (!data.payments ? '<p role="alert">Заявки недоступны. Нажмите «Обновить».</p>' :
                    '<p class="af-note">За всё время · Ждут проверки ' + pending + ' · Отклонены ' + (payments.length - pending) +
                    ' · С авансом ' + payments.filter(r => r.benefit !== 'none').length +
                    '<br>Сметы считаются один раз за время аванса. PDF, Excel и отправки считаются по действиям. Повторный доступ меняется в карточке пользователя.</p>' +
                    (payments.slice(0,limit).map(r => paymentRow(r, people.get(r.user_id), person)).join('') ||
                        '<p class="af-note">Нет неподтверждённых заявок по выбранным условиям.</p>') +
                    (payments.length > limit ? '<button type="button" data-action="more">Показать ещё</button>' : ''));
                return;
            }
            let html = '';
            if (noHits) html += '<p role="alert">Журнал устройств недоступен. Показаны только совпадения контактов.</p>';
            if (noSessions) html += '<p role="alert">Не удалось загрузить визиты для сверки.</p>';
            if (!noSessions && !noHits) {
                html += `<details class="af-box"><summary>Журнал устройств · ${total - missing.length} из ${total} визитов с ID · без записи ${missing.length}</summary>
                    <p class="af-note">Из приложения без записи — ${appMissing}. Ранние версии Android передавали только название устройства. Для остальных визитов возможны сбои сети или закрытие страницы до отправки.</p>
                    <div>Аккаунты с пропусками за весь период</div>
                    ${[...new Set(missing.map(s => s.user_id))].map(id => people.get(id)).filter(Boolean).map(u => person(u)).join('') || 'Пропусков нет'}</details>`;
            }
            if (state.userId) {
                const history = (histories.get(state.userId) || []).slice().sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
                const linked = new Set(groups.flatMap(g => [...g.members.keys()]));
                linked.delete(state.userId);
                html += `<div class="af-box"><div class="af-row"><strong style="margin-right:auto">Связанные аккаунты · ${linked.size}</strong>
                    <button type="button" data-action="reset">Все аккаунты</button></div>
                    ${selected ? person(selected) : 'Аккаунт не найден'}
                    ${!noHits && selected ? history.length ? `<details><summary>История устройств и IP · ${history.length}</summary>
                        ${history.map(h => `<div>${date(h.at)} · ${esc(h.device_id)} · ${esc(h.ip || 'IP не записан')}</div>`).join('')}</details>` :
                        '<p class="af-note">В журнале нет записей по этому аккаунту. Проверены только контакты.</p>' : ''}</div>`;
            } else if (q && users.length) {
                html += `<div class="af-box"><strong>Найдено аккаунтов · ${users.length}</strong>${users.slice(0, limit).map(u => person(u)).join('')}</div>`;
            }
            html += `<div class="af-tabs">${badges}</div>`;
            if (!filtered.length) html += `<p class="af-note">${q && !users.length && !groups.length ? 'По запросу ничего не найдено.' : 'Совпадений по выбранным условиям нет.'}</p>`;
            for (const g of filtered.slice(0, limit)) {
                const contact = ['phone','email'].includes(g.kind);
                const note = { device: 'Один ID браузера или приложения', phone: 'Телефон из анкеты, владение не проверено', email: 'Совпадение адресов с учётом почтовых алиасов', ip: 'Слабый признак. Возможны общий Wi-Fi, VPN или мобильный оператор' }[g.kind];
                html += `<section class="af-box"><div class="af-row"><span class="af-badge">${kinds[g.kind]}</span>
                    <strong style="flex:1;min-width:120px">${esc(g.key)}</strong><span>Аккаунтов · ${g.members.size}</span></div>
                    <div class="af-note">${note}</div>
                    ${[...g.members.values()].sort((a,b) => b.last - a.last).map(m => person(m.user, contact ? '' :
                        `<small>Визитов · ${m.count} · последний ${date(m.last)}</small>`)).join('')}</section>`;
            }
            if (filtered.length > limit || users.length > limit) html += '<button type="button" data-action="more">Показать ещё</button>';
            output.innerHTML = html;
        }

        async function reload() {
            const current = ++generation;
            const alive = () => current === generation && root.isConnected && allowed();
            data = null;
            output.textContent = 'Сверяем журнал и профили…';
            try {
                const next = await load(db, state.days, alive);
                if (!alive()) return;
                data = next;
                render();
            } catch (e) {
                if (alive()) output.textContent = e.code === '42501' ? 'Нет доступа к журналу.' : 'Не удалось сверить данные. Нажмите «Обновить».';
            }
        }
        input.oninput = () => {
            state.query = input.value;
            state.userId = null;
            if (!['payments','trials','exports'].includes(state.kind)) state.kind = 'all';
            limit = 20;
            render();
        };
        root.querySelector('select').onchange = e => { state.days = Number(e.target.value); reload(); };
        root.onclick = e => {
            const button = e.target.closest('button');
            if (!button || !allowed()) return;
            const { action, user, card, kind } = button.dataset;
            if (action === 'reload') return reload();
            if (button.dataset.mode) return setMode(data,button.dataset.mode);
            if (action === 'flags') { state.onlyFlags = !state.onlyFlags; state.onlyForecast = false; }
            if (action === 'forecast' && data?.mode === 'observe') {
                state.onlyForecast = !state.onlyForecast;
                state.onlyFlags = false;
                for (const g of data.exports) delete g.open;
            }
            if (button.dataset.products != null) return fetchProducts(data,data.exports[button.dataset.products],button);
            if (button.dataset.expand != null) {
                const group = data.exports[button.dataset.expand];
                group.open = button.getAttribute('aria-expanded') !== 'true';
                render();
                return;
            }
            if (card && data?.people.has(card)) return app.viewAdminUser(card);
            if (user || action === 'reset') {
                state.query = input.value = '';
                state.userId = user || null;
                state.onlyForecast = state.onlyFlags = false;
                if (user || state.kind !== 'exports') state.kind = 'all';
                root.scrollIntoView({block:'start'});
            }
            if (kind) state.kind = kind;
            limit = action === 'more' ? limit + 20 : 20;
            render();
        };
        reload();
    }
    return { mount, analyze, load, paymentPermission, observeTrials, captureExport, captureRows, capturePrintRows, captureLink, recordExport, exportHistory, archiveCoverage, productChanges };
})();
