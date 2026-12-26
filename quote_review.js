

(function (root) {
    'use strict';
    const esc = x => String(x ?? '').replace(/[&<>"']/g, c =>
        ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
    const fmt = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    const rub = n => fmt(n) + ' ₽';
    const active = rows => (rows || []).filter(i => i && !i.isOpt);
    const sum = rows => rows.reduce((a, i) => a + Number(i.sum), 0);
    const missing = i => !(Number(i.price) > 0) || !(Number(i.q) > 0) ||
        !Number.isFinite(Number(i.sum)) || !(Number(i.sum) > 0) || !String(i.name || '').trim();

    function audit(app, engines) {
        const s = app.state, items = active(app.currentEquipmentList), works = active(app.currentWorksList);
        const groups = [];
        function check(title, run) {
            const issues = [];
            const note = (text, critical = false) => issues.push({ text, critical });
            let detail;
            try { detail = run(note); }
            catch (err) {
                console.warn('[Проверка сметы]', title, err);
                note('Проверку выполнить не удалось. Повторите расчёт и сверьте этот раздел вручную.');
            }
            groups.push({ title, issues, detail });
        }

        check('Отопление и план', note => {
            const rooms = app.radDeficits();
            for (const r of rooms) note((r.name || 'Помещение') + ' — не хватает ' + fmt(-r.diff) +
                ' Вт. Проверьте площадь обогрева и мощность радиаторов.', true);
            const demand = Number(app.getHouseHeatLoss());
            if (!app.isFlat() && s.fuels?.length && demand > 0 && (app._gasBoilerKw || app._elBoilerKw)) {
                const kw = app._gasBoilerKw || app._elBoilerKw;
                if (kw < demand - 0.05) note('Основной источник даёт ' + fmt(kw) +
                    ' кВт при теплопотерях ' + fmt(demand) + ' кВт. Проверьте доступную мощность.', true);
            }
            if (s.plans?.pending) note('Изменения плана ещё не учтены в смете. Перенесите их из редактора.');
            if (app.planNeedsCheck?.()) note('При распознавании пропущены контуры. Сверьте список помещений с планом.');
            if (!s.detailedRooms) {
                if (!s.systems?.length && s.area > 0) note('Приборы отопления и тёплый пол не выбраны. Сверьте состав сметы.');
                return 'Быстрый расчёт по площади. Баланс по помещениям не проверялся.';
            }
            const untested = (s.rooms || []).filter(r => !(app._roomBalance?.[r.id]?.q > 0));
            if (untested.length) note('Без расчёта баланса — ' + untested.map(r => r.name || 'помещение').join(', ') + '.');
            if (!s.rooms?.length) note('Нет списка помещений для проверки баланса.');
            return 'Помещений в расчёте — ' + ((s.rooms || []).length - untested.length);
        });

        check('Гидравлика', note => {
            const labels = [];
            if (!app.isFlat() && s.fuels?.length && s.area > 0) {
                const res = engines.hydroCheck.evaluate(app.buildHydroCheckData(), { reserve: app.RAD_PUMP_RESERVE });
                if (!res.rows.length) note('Нет данных для проверки напора отопления.');
                else labels.push('Контуров отопления и ГВС — ' + res.rows.length);
                for (const r of res.rows) {
                    if (r.verdict === 'ok' && !r.flags?.length && !r.individual) continue;
                    const values = Number.isFinite(r.have) && Number.isFinite(r.need)
                        ? ' Нужно ' + fmt(r.need) + ' м, доступно ' + fmt(r.have) + ' м.' : '';
                    const verdict = r.individual ? 'нужен индивидуальный подбор' :
                        r.verdict === 'fail' && !s.detailedRooms ? 'по предварительной оценке напора может не хватить' : r.verdictRu;
                    note(r.title + ' — ' + verdict + '.' + values +
                        (r.flags?.length ? ' ' + r.flags.join(', ') + '.' : '') +
                        (r.advice && s.detailedRooms ? ' ' + r.advice : ''), r.verdict === 'fail' && s.detailedRooms);
                }
            }
            if (app._dhwLoad?.requiresSelection) note('Насос загрузки бойлера не подобран. Его стоимость не включена.', true);
            if (s.water) {
                const water = app.waterHydroCheck?.();
                if (!water) note('Нет данных по напору водоснабжения. Сверьте ввод и точки разбора.');
                else {
                    labels.push('Водоснабжение');
                    if (water.verdict !== 'ok' || water.data?.provisional) {
                        note((water.worst?.title || 'Водоснабжение') + ' — ' +
                            (water.verdict === 'fail' ? 'недостаточный напор.' : 'уточните давление на вводе и запас напора.'),
                            water.verdict === 'fail' && !water.data?.provisional);
                    }
                }
            }
            return labels.join(' · ') || 'Нет применимых контуров с расчётом напора.';
        });

        check('Комплектность', note => {
            const supplied = (app.currentEquipmentList || []).filter(i => !i.isOpt || i.custSupply);
            const boilers = supplied.filter(i => /^1\./.test(i.sectionTitle || '') && /^кот[её]л(?:\s|$)/i.test(i.name))
                .map(i => ({ name: i.name, type: /газов/i.test(i.name) ? 'gas' : 'el' }));
            if (!app.isFlat() && s.fuels?.length && !boilers.length) note('В смете не найден котёл. Уточните, кто поставляет источник тепла.');
            const report = engines.completenessCheck.check({
                items: supplied, state:s, boilers, dhwTank: !!app.dhwTankOn(),
                ufh: s.systems?.includes('tp') && (+s.tp1 > 0 || +s.tp2 > 0 || !!app._ufhBal?.mans?.length),
                recirc: !!s.recirc
            });
            for (const finding of report.findings) {
                if (finding.rule !== 'priced') note(finding.title + ' — проверьте наличие в комплекте. Не найдены позиции «' +
                    finding.missing.join('», «') + '».');
            }
            return 'Проверено условий — ' + report.applied.filter(id => id !== 'priced').length +
                '. Встроенные узлы и поставку заказчика сверьте с комплектацией.';
        });

        check('Соединения котельной', note => {
            const rows = items.filter(i => /^[12]\./.test(i.sectionTitle || i.group || ''));
            if (!rows.length) return 'Нет позиций котельной для проверки.';
            const result = engines.assemblyCheck.check(rows);
            for (const p of result.problems) note(p.text);
            if (result.unknown.length) note('Не определены присоединения у ' + result.unknown.length +
                ' поз. Сверьте паспорта — ' + result.unknown.slice(0, 4).map(i => i.name).join(', ') +
                (result.unknown.length > 4 ? ' и др.' : '.'));
            return 'Сверка присоединений по составу разделов 1 и 2. Проверьте найденные расхождения по месту.';
        });
        check('Цены и количество', note => {
            const rows = items.filter(i => !i.custSupply);
            for (const i of rows.filter(missing)) note((i.name || 'Позиция без названия') +
                ' — проверьте цену, количество и сумму.', true);
            if (sum(items) !== app.lastEqSum) note('Сумма строк оборудования расходится с итогом. Пересчитайте смету.', true);
            if (!rows.length) note('Нет оборудования к оплате.');
            return 'Позиций оборудования к оплате — ' + rows.length;
        });
        if (app.canUseWorks()) check('Монтаж', note => {
            for (const w of works.filter(missing)) note((w.name || 'Работа без названия') + ' — проверьте расценку и объём.', true);
            if (sum(works) !== app.lastWorksSum) note('Сумма работ расходится с итогом. Пересчитайте смету.', true);
            if (!works.length && items.length) note('В смете нет работ. Подтвердите, что монтаж не входит в предложение.');
            else {
                const has = (rows, r) => rows.some(i => r.test(i.name));
                for (const [part, job, label] of [
                    [/^кот[её]л\s/i, /монтаж.*котл/i, 'котла'],
                    [/^радиатор\s/i, /монтаж.*радиатор/i, 'радиаторов'],
                    [/^бойлер\s/i, /монтаж.*(?:бойлер|водонагревател)/i, 'бойлера']
                ]) if ((has(items, part) || (label === 'радиаторов' && items.some(i=>i.isPanel))) && !has(works, job)) note('Нет отдельной строки монтажа ' + label + '. Проверьте, включён ли он в другие работы.');
            }
            return 'Строк работ — ' + works.length;
        });
        return groups;
    }

    
    function snapshot(app) {
        const sections = new Map(), items = active(app.currentEquipmentList);
        for (const i of items) {
            const title = String(i.sectionTitle || 'Прочее оборудование').replace(/^\s*\d+(?:\.\d+)*\.?\s*/, '');
            sections.set(title, (sections.get(title) || 0) + Number(i.sum));
        }
        const works = app.canUseWorks() ? active(app.currentWorksList) : null;
        if (!items.length || sum(items) !== app.lastEqSum || (works && sum(works) !== app.lastWorksSum)) {
            throw Error('Сверьте суммы строк и пересчитайте смету.');
        }
        const pipe = { ss304:'Нержавеющая сталь 304', ss316:'Нержавеющая сталь 316L',
            ppr:'Полипропилен', mp:'Металлопластик' };
        const models = rows => {
            const counts = new Map();
            for (const i of rows) {
                const product = (i.brand && !String(i.name).toLowerCase().includes(String(i.brand).toLowerCase()) ?
                    i.brand + ' ' : '') + i.name;
                counts.set(product, (counts.get(product) || 0) + Number(i.q));
            }
            const list = [...counts].map(([label,q]) => label + (q > 1 ? ' × ' + fmt(q) : ''));
            return list.length ? list.slice(0, 3).join(' · ') + (list.length > 3 ? ' и др.' : '') : '—';
        };
        const boiler = models(items.filter(i => /^1\./.test(i.sectionTitle || '') && /^кот[её]л\s/i.test(i.name)));
        const radiators = models(items.filter(i => /^3\./.test(i.sectionTitle || '') &&
            (i.isPanel || /^радиатор\s/i.test(i.name))));
        const floor = items.some(i => /^4\./.test(i.sectionTitle || '')) && app.state.systems?.includes('tp')
            ? (app._ufhBal?.mans || []).flatMap(m => m.rows || []) : [];
        const area = floor.reduce((acc,r) => acc + Number(r.area || 0), 0);
        const warranty = typeof Docs === 'undefined' ? [] : app.warrantyTermGroups();
        return {
            sections: [...sections], eq: app.lastEqSum, work: works ? app.lastWorksSum : null,
            boiler, radiators,
            floor: floor.length ? (area ? fmt(area) + ' м² · ' : '') + 'контуров — ' + floor.length : '—',
            piping: items.some(i => /^2\./.test(i.sectionTitle || '')) ? pipe[app.boilerPipeSystem()] || 'По смете' : '—',
            warranty: warranty.map(g => g.kinds.join(', ') + ' — ' + g.months + ' мес.').join(' · '),
            review: !!app.estimateReview?.() || !!app.radDeficits().length || !!app.state.plans?.pending,
            incomplete: items.some(i => !i.custSupply && missing(i)), incompleteWorks: !!works && (!works.length || works.some(missing))
        };
    }

    function proposals(app) {
        const current = snapshot(app);
        const budget = app.cheapModeOn();
        const trial = app.quoteTrial(budget ? 'stout' : 'rommer', snapshot);
        const pair = budget ? [trial, current] : [current, trial];
        return pair.map((data, i) => ({ data, current: i === Number(budget),
            name: i === 0 ? 'Основной' : app.state.brandMode !== 'rommer' && budget ? 'С аналогами' : 'Бюджетнее' }));
    }

    function comparison(variants, includeWork) {
        const data = variants.map(v => v.data);
        includeWork = includeWork && data.every(d => d.work != null);
        const totals = data.map(d => d.eq + (includeWork ? d.work : 0));
        const groups = data.map(d => new Map(d.sections));
        const keys = [...new Set(data.flatMap(d => d.sections.map(row => row[0])))];
        const row = (title, cells, cls = '') => '<tr class="' + cls + '"><th scope="row">' + esc(title) +
            '</th>' + cells.map(t => '<td>' + esc(t) + '</td>').join('') + '</tr>';
        const diff = n => n ? (n < 0 ? '−' : '+') + rub(Math.abs(n)) : '0 ₽';
        const delta = values => values.map((n,i) => i ? diff(n-values[0]) : 'База');
        let html = (data.some(d => d.review) ? '<p class="qr-draft">Предварительный расчёт. Комплектация требует уточнения.</p>' : '') +
            '<table class="qr-table"><thead><tr><th scope="col">Комплектация</th>' +
            variants.map(v => '<th scope="col">' + esc(v.name) + '</th>').join('') + '</tr></thead><tbody>';
        if (data.some(d => d.boiler !== '—')) html += row('Котёл', data.map(d => d.boiler), 'qr-text');
        if (data.some(d => d.piping !== '—')) html += row('Обвязка', data.map(d => d.piping), 'qr-text');
        if (data.some(d => d.radiators !== '—')) html += row('Радиаторы', data.map(d => d.radiators), 'qr-text');
        if (data.some(d => d.floor !== '—')) html += row('Тёплый пол', data.map(d => d.floor), 'qr-text');
        for (const k of keys) html += row(k, groups.map(g => g.has(k) ? rub(g.get(k)) : '—'));
        html += row('Оборудование', data.map(d => rub(d.eq)), 'qr-subtotal');
        if (includeWork) {
            html += row('Разница по оборудованию', delta(data.map(d => d.eq)), 'qr-diff');
            html += row('Монтаж', data.map(d => rub(d.work)));
        }
        html += row('Итого', totals.map(rub), 'qr-total') + row('Разница с основным', delta(totals), 'qr-diff');
        if (data.some(d => d.warranty)) html += row('Гарантия STOUT¹', data.map(d => d.warranty || '—'), 'qr-text qr-guarantee');
        return html + '</tbody></table><p class="qr-caption">' +
            (includeWork ? 'Итог включает оборудование и монтаж.' : 'Монтаж не включён в сравнение.') +
            ' Прочерк означает отсутствие данных или отдельной строки.' +
            (keys.some(k => /бухты по всей смете/i.test(k)) ? ' Стоимость труб учтена в разделах или вынесена в общую строку бухт.' : '') +
            (data.some(d => d.warranty) ? ' ¹ Сроки для отдельных видов изделий. Уточняйте по паспортам.' : '') +
            '</p>';
    }

    const api = { audit, snapshot, proposals, comparison };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    const app = root.app, bar = document.getElementById('quote_review');
    if (!app || !bar) return;

    const inspect = document.getElementById('qr_audit'), compare = document.getElementById('qr_compare');
    let pin, dialog, pending, frame, lastKey;
    
    function objectKey() {
        const s = app.state, fork = s.kpFork;
        const id = fork?.reason === 'cheaper' && String(s.calc_id) === fork.calc ? fork.from : s.calc_id;
        return JSON.stringify([s.tgUser?.id, String(id || ''), s.projectName, s.objectType, s.area, s.floors, s.selectedCity?.name]);
    }
    const permitted = () => !!app.state.tgUser && !app.freeQuoteMode?.() && app.lastEqSum > 0;
    function sync() {
        const key = objectKey();
        if (key !== lastKey) { pin = null; lastKey = key; }
        bar.hidden = !permitted() || !['equipment','cheaper','works'].includes(app.state.viewMode);
        compare.hidden = !app.canUseAnalog();
        compare.textContent = pin ? 'Сравнить КП · сохранено' : 'Сравнить КП';
    }
    new MutationObserver(sync).observe(document.getElementById('doc_summary'), {childList:true});
    sync();

    function modal(title, action) {
        dialog?.close();
        const d = dialog = document.createElement('dialog');
        d.className = 'qr-dialog no-print';
        d.setAttribute('aria-labelledby', 'qr_title');
        d.innerHTML = '<header><div><small>' + esc(app.state.projectName || 'Смета') +
            ' · ' + fmt(app.state.area) + ' м²</small><h2 id="qr_title">' + title +
            '</h2></div><button type="button" class="qr-x" aria-label="Закрыть">×</button></header>' +
            '<div class="qr-body"></div><div class="qr-actions"><button type="button" class="qr-back">' + action + '</button></div>';
        d.addEventListener('close', () => { d.remove(); if (dialog === d) dialog = null; }, {once:true});
        d.querySelector('.qr-x').onclick = d.querySelector('.qr-back').onclick = () => d.close();
        document.body.append(d);
        return d;
    }

    inspect.onclick = () => {
        if (!permitted() || !app.checkAccess('base')) return;
        const d = modal('Проверка сметы', 'Вернуться к смете');
        const groups = audit(app, root), all = groups.flatMap(g => g.issues);
        const critical = all.filter(t => t.critical).length;
        const desc = critical ? 'Требуют исправления' : all.length ? 'Требуют проверки' : 'Явных ошибок не найдено';
        d.querySelector('.qr-body').innerHTML =
            '<div class="qr-lead"><strong>' + desc + (all.length ? ' · ' + (critical || all.length) : '') +
            '</strong><span>' + (critical ? 'Дополнительно сверить — ' + (all.length - critical) : 'Проверены доступные данные расчёта') +
            '</span></div>' + groups.sort((a,b) => Number(b.issues.some(i=>i.critical)) - Number(a.issues.some(i=>i.critical))).map(g => {
                const state = g.issues.some(t => t.critical) ? 'fix' : g.issues.length ? 'warn' : 'info';
                return '<details class="qr-check qr-' + state + '"' + (g.issues.length ? ' open' : '') +
                    '><summary>' + esc(g.title) + '<span>' +
                    (state === 'fix' ? 'Исправить' : state === 'warn' ? 'Сверить' : 'Сведения') +
                    (g.issues.length ? ' · ' + g.issues.length : '') + '</span></summary>' +
                    (g.detail ? '<p>' + esc(g.detail) + '</p>' : '') +
                    g.issues.map(i => '<div class="qr-point">' + (i.critical ? '<b>Исправить</b> ' : '') +
                        esc(i.text) + '</div>').join('') + '</details>';
            }).join('') + '<p class="qr-caption">Внутренняя проверка текущего варианта. Замечания не попадают в клиентское КП.</p>';
        d.showModal();
    };

    function documentBody(variants, work) {
        return '<article class="qr-sheet"><div class="qr-brand">HEATCALC <span>' +
            new Date().toLocaleDateString('ru-RU') + '</span></div><h1>Сравнение предложений</h1><p>' +
            esc(app.state.projectName || 'Объект') + ' · ' + fmt(app.state.area) + ' м²</p>' +
            comparison(variants, work) + '</article>';
    }

    compare.onclick = async () => {
        if (!permitted() || !app.canUseAnalog() || !app.checkAccess('pro-brand')) return;
        sync();
        const key = lastKey;
        const d = modal('Сравнительное КП', 'К смете');
        const body = d.querySelector('.qr-body');
        body.textContent = 'Считаем оба варианта…';
        d.showModal();
        try { await app.lazy?.('docs'); } catch {   }
        if (!d.open || key !== objectKey() || !permitted() || !app.canUseAnalog()) { d.close(); return; }
        let pair;
        try { pair = proposals(app); }
        catch (e) {
            console.warn('[Сравнение КП]', e);
            body.textContent = 'Сравнение недоступно. Проверьте суммы разделов и повторите расчёт.';
            return;
        }
        let work = app.canUseWorks();
        const current = pair.find(v => v.current), footer = d.querySelector('.qr-actions');
        const print = document.createElement('button');
        print.className = 'qr-primary';
        print.type = 'button';
        print.textContent = 'Печать / PDF';
        footer.append(print);
        function draw() {
            const distinct = pin && !pair.some(v => JSON.stringify(v.data) === JSON.stringify(pin.data));
            const list = distinct ? [...pair, pin] : pair;
            const valid = !list.some(v => v.data.incomplete || (work && (v.data.incompleteWorks || v.data.work == null)));
            print.disabled = !valid;
            body.innerHTML = '<div class="qr-options">' +
                (app.canUseWorks() ? '<label><input type="checkbox" class="qr-works"' + (work ? ' checked' : '') + '> С монтажом</label>' : '') +
                '<button type="button" class="qr-pin">' + (pin ? 'Убрать сохранённый вариант' : 'Зафиксировать текущий вариант') +
                '</button></div><p class="qr-caption">' +
                (pin ? (distinct ? 'Третий столбец содержит зафиксированные цены. ' : 'Сохранённый вариант совпадает с одним из двух. Измените комплектацию, чтобы увидеть третий столбец. ') :
                    'Зафиксируйте вариант «' + esc(current.name) + '», затем измените смету для сравнения трёх вариантов. ') +
                'Сохранение действует до закрытия страницы или смены объекта.</p>' +
                (!valid ? '<p class="qr-alert">Перед печатью уточните цены и количество. Проверьте наличие работ или отключите монтаж.</p>' : '') +
                '<div class="qr-names">' + list.map((v,i) => '<label>Вариант ' + (i+1) + (v.current ? ' · текущий' : '') +
                    '<input maxlength="36" value="' + esc(v.name) + '"></label>').join('') +
                '<div class="qr-hint">Прокрутите таблицу вправо, чтобы увидеть все варианты →</div><div class="qr-scroll" tabindex="0" aria-label="Предпросмотр для клиента"></div>';
            const preview = body.querySelector('.qr-scroll');
            const update = () => { preview.innerHTML = documentBody(list, work); };
            update();
            body.querySelectorAll('.qr-names input').forEach((input,i) => {
                input.oninput = () => { list[i].name = input.value.trim() || 'Вариант ' + (i+1); update(); };
            });
            const check = body.querySelector('.qr-works');
            if (check) check.onchange = () => { work = check.checked; draw(); };
            body.querySelector('.qr-pin').onclick = () => {
                pin = pin ? null : { data: current.data, name: current.name === 'Основной' || current.name === 'Бюджетнее' ?
                    'Сохранённый' : current.name };
                sync();
                draw();
            };
            print.onclick = async () => {
                if (!valid || !permitted() || !app.canUseAnalog() || key !== objectKey()) return;
                const request = pending = { key, list, work, current: JSON.stringify(current.data) };
                d.close();
                try { await app.requestExport('comparison'); }
                finally { if (pending === request) pending = null; }
            };
        }
        draw();
    };

    
    root.quoteReview = { printApproved() {
        const request = pending;
        if (!request || !permitted() || !app.canUseAnalog() || (request.work && !app.canUseWorks())) return;
        const prev = JSON.parse(request.key);
        if (!String(prev[2] || '').trim()) prev[2] = app.state.projectName;
        if (objectKey() !== JSON.stringify(prev) || request.current !== JSON.stringify(snapshot(app))) {
            return app.alert('Смета изменилась. Откройте сравнение повторно.');
        }
        const observation = root.AntiFraud?.captureExport?.(app, 'pdf');
        frame?.remove();
        const f = frame = document.createElement('iframe');
        f.title = 'Сравнение предложений для печати';
        f.className = 'pt-frame no-print';
        f.onload = () => {
            const w = f.contentWindow;
            if (!w?.document.querySelector('.qr-sheet')) return;
            w.onafterprint = () => setTimeout(() => f.remove(), 0);
            w.print();
            app.logPrintedEvent('pdf', observation);
        };
        f.srcdoc = '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Сравнение предложений</title>' +
            '<link rel="stylesheet" href="quote_review.css?v=1"><body class="qr-print">' +
            documentBody(request.list, request.work) + '</body></html>';
        document.body.append(f);
    }};
})(typeof window !== 'undefined' ? window : globalThis);
