// Только чтение. Никаких решений о тарифе или доступе. Источники защищены
// действующими политиками RLS. Список админки постраничный, поэтому читаем
// нужные колонки независимо от открытой страницы «Пользователей».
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
        // Не применяем правила публичных сервисов к корпоративным доменам.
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

    // Сравниваем только прямые пары. Общая сеть сама по себе не связывает людей.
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
            // В старых записях source зависел от магазина. Отбор по сроку
            // приблизительный, поэтому показываем даты и не принимаем решений.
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
        function render() {
            if (!data || !root.isConnected || !allowed()) return;
            root.querySelector('select').disabled = state.kind === 'trials';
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
                tab('payments','Неподтверждённые оплаты',data.payments ? payments.length : '—');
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
            if (!['payments','trials'].includes(state.kind)) state.kind = 'all';
            limit = 20;
            render();
        };
        root.querySelector('select').onchange = e => { state.days = Number(e.target.value); reload(); };
        root.onclick = e => {
            const button = e.target.closest('button');
            if (!button || !allowed()) return;
            const { action, user, card, kind } = button.dataset;
            if (action === 'reload') return reload();
            if (card && data?.people.has(card)) return app.viewAdminUser(card);
            if (user || action === 'reset') {
                state.query = input.value = '';
                state.userId = user || null;
                state.kind = 'all';
                root.scrollIntoView({block:'start'});
            }
            if (kind) state.kind = kind;
            limit = action === 'more' ? limit + 20 : 20;
            render();
        };
        reload();
    }
    return { mount, analyze, load, paymentPermission, observeTrials };
})();
