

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
            const note = (text, critical = false, risk, stop = false) => issues.push({ text, critical, risk, stop });
            let detail;
            try { detail = run(note); }
            catch (err) {
                console.warn('[Проверка сметы]', title, err);
                note('Проверку выполнить не удалось. Повторите расчёт и сверьте этот раздел вручную.', false, null, true);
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
            if (untested.length) note('Без расчёта баланса — ' + untested.map(r => r.name || 'помещение').join(', ') + '.', false, null, true);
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
                        (r.advice && s.detailedRooms ? ' ' + r.advice : ''), r.verdict === 'fail' && s.detailedRooms,
                        [r.title,r.verdict,r.individual,...(r.flags || [])].join('|'), r.verdict === 'fail');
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
                            water.verdict === 'fail' && !water.data?.provisional, null, water.verdict === 'fail');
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

    
    
    function linkRows(rows) {
        return rows.filter(i => !i.isOpt || i.custSupply).map(i => {
            const row = { name:i.name, unit:i.unit, q:Number(i.q), price:Number(i.price), sum:Number(i.sum) };
            for (const k of ['id','displaySku','imgId','brand','group','sectionTitle','isOpt','custSupply'])
                if (typeof i[k] === 'string' || typeof i[k] === 'boolean' || typeof i[k] === 'number') row[k] = i[k];
            return row;
        });
    }

    function linkChoices(variants, work) {
        if (variants.length < 2 || variants.length > 3) throw Error('Выберите два или три варианта.');
        const names = new Set();
        return variants.map(({name,data:d}) => {
            name = name.trim();
            const key = name.toLocaleLowerCase('ru').replace(/\s+/g,' ');
            if (/[<>]/.test(name)) throw Error('Уберите угловые скобки из названий.');
            if (!key || names.has(key) || name.length > 36) throw Error('Дайте вариантам разные названия до 36 символов.');
            names.add(key);
            const equipment = d.equipmentRows, works = work ? d.workRows : [];
            if (d.incomplete || sum(active(equipment)) !== d.eq ||
                (work && (d.incompleteWorks || !works || sum(works) !== d.work)))
                throw Error('Проверьте цены и количество в каждой комплектации.');
            const totals = {equipment:d.eq, works:work ? d.work : 0, grandTotal:d.eq + (work ? d.work : 0)};
            return { name, equipment, works, totals, boiler:d.boiler, piping:d.piping,
                radiators:d.radiators, floor:d.floor, warranty:d.warranty, draft:d.review };
        });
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
            equipmentRows:linkRows(app.buildSharedEquipment()), workRows:works && linkRows(works),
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

    
    
    const categories = [
        ['boiler', 'Котёл и ГВС', /^1\./],
        ['plant', 'Обвязка котельной', /^2\./],
        ['rad', 'Радиаторы', /^3\./],
        ['floor', 'Тёплый пол', /^4\. /],
        ['water', 'Водоснабжение', /^5\.(?!5\.)/],
        ['inlet', 'Ввод воды и скважина', /^[67]\./]
    ];
    const category = title => categories.find(c => c[2].test(title))?.[0] || title;
    function sections(app) {
        const titles = new Set(active(app.currentEquipmentList).map(i => i.sectionTitle).filter(Boolean));
        if (titles.has('5. Внутреннее водоснабжение')) {
            for (const t of ['5.1. Внутреннее водоснабжение','5.2. Внутреннее ГВС','5.3. Рециркуляция','5.4. Общие материалы']) titles.add(t);
        }
        for (const parts of Object.values(app._budgetCoils || {})) for (const p of parts) titles.add(p.sec);
        return categories.map(([id,label]) => ({ id, label, titles:[...titles].filter(t => category(t) === id) }))
            .filter(g => g.titles.length);
    }
    function budgetSettings(state, option) {
        const map = { ...state.sectionAnalog };
        if (option.global) {
            state.brandMode = 'rommer';
            for (const t of option.titles) delete map[t];
        } else {
            for (const t of option.titles) map[t] = true;
        }
        state.sectionAnalog = map;
        if (option.titles.some(t => category(t) === 'plant')) state.boilerPipeSystem = null;
    }
    function budgetOptions(state, groups, locks) {
        const global = state.brandMode === 'rommer';
        const enabled = title => state.sectionAnalog?.[title] ?? global;
        const eligible = groups.filter(g => !locks.includes(g.id) &&
            (g.titles.some(t => !enabled(t)) || (g.id === 'plant' && (state.boilerPipeSystem ||
                (global && g.titles.some(t => !state.sectionAnalog?.[t]))))));
        const options = [];
        for (let mask = 1; mask < (1 << eligible.length); mask++) {
            const selected = eligible.filter((_,i) => mask & (1 << i));
            options.push({ titles:selected.flatMap(g => g.titles) });
        }
        
        if (!global && !locks.length && groups.length) {
            options.push({ global:true, titles:groups.flatMap(g => g.titles) });
        }
        return options;
    }
    const rowKey = i => JSON.stringify([i.sectionTitle, i.group, i.id, i.name, i.brand, i.q, i.sum, !!i.isOpt, !!i.custSupply]);
    const sorted = rows => JSON.stringify(rows.slice().sort());
    function budgetBill(app, work) {
        const rows = app.currentEquipmentList || [], jobs = work ? active(app.currentWorksList) : [];
        const byGroup = new Map(), manual = [], products = new Map();
        const add = (title, line) => {
            const id = category(title);
            if (!byGroup.has(id)) byGroup.set(id, []);
            byGroup.get(id).push(line);
        };
        const state = app.state;
        for (const i of rows) {
            const line = rowKey(i);
            add(i.sectionTitle, line);
            if (!i.isOpt && !i.custSupply) {
                const key = JSON.stringify([i.id, i.name, i.brand, i.unit]);
                const label = [i.brand, i.name].filter(Boolean).join(' ');
                products.set(key, { label, unit:i.unit, qty:(products.get(key)?.qty || 0) + Number(i.q) });
            }
            const id = i.originalId || i.id;
            if (i.custSupply || state.swaps?.[id] || app.rowOv(state.qtyOverrides || {}, id, i.group || i.sectionTitle) !== undefined)
                manual.push(line);
        }
        for (const [sku,parts] of Object.entries(app._budgetCoils || {})) {
            for (const p of parts) add(p.sec, JSON.stringify(['pipe',sku,p.m]));
        }
        const totals = {};
        for (const i of active(rows)) {
            const key = i.sectionTitle || 'Прочее';
            totals[key] = (totals[key] || 0) + i.sum;
        }
        const eq = app.lastEqSum, labor = work ? app.lastWorksSum : 0;
        const fingerprints = Object.fromEntries([...byGroup].map(([id,lines]) => [id, sorted(lines)]));
        return {
            eq, labor, total:eq+labor, totals, fingerprints, products, manual:sorted(manual),
            signature:sorted([...Object.values(fingerprints), ...jobs.map(rowKey)]),
            invalid: !Number.isFinite(eq+labor) || eq <= 0 || sum(active(rows)) !== eq ||
                active(rows).some(i => !i.custSupply && missing(i)) ||
                (work && (!jobs.length || sum(jobs) !== labor || jobs.some(missing)))
        };
    }

    function budgetCheck(app, engines, work) {
        const bill = budgetBill(app, work);
        const checks = audit(app, engines).filter(g => work || g.title !== 'Монтаж');
        const warnings = [], risks = new Set();
        for (const g of checks) for (const i of g.issues) {
            warnings.push({ group:g.title, text:i.text });
            if (i.critical || i.stop) bill.blocked = g.title;
            risks.add(g.title + '/' + (i.risk || i.text));
        }
        if (bill.invalid) bill.blocked = 'Цены или количество';
        if (app.tempWarns?.some(w => !w.includes('Гидравлика'))) bill.blocked = 'Мощность приборов';
        if (!app.state.detailedRooms && app.state.systems?.includes('rad')) {
            const devices = (app.radDevices || []).filter(r => r.kind === 'rad');
            const watts = devices.reduce((v,r) => v + r.watt, 0);
            const demand = devices.reduce((v,r) => v + r.load, 0);
            if (devices.length && Math.round(watts) < Math.round(demand)) bill.blocked = 'Мощность радиаторов';
        }
        if (app.state.plans?.pending || app.planNeedsCheck?.()) bill.blocked = 'План помещений';
        return { ...bill, risks, warnings };
    }

    function assess(base, candidate, locks) {
        if (candidate.blocked) return candidate.blocked;
        if (candidate.manual !== base.manual) return 'Ручные правки и поставка заказчика';
        const ids = new Set([...Object.keys(base.fingerprints), ...Object.keys(candidate.fingerprints)]);
        const changed = [...ids].filter(k => base.fingerprints[k] !== candidate.fingerprints[k]);
        if (changed.some(k => locks.includes(k))) return 'Защищённые разделы';
        if (changed.some(k => !categories.some(([id]) => id === k) && !/^5\.5\./.test(k)))
            return 'Другие разделы сметы';
        if (Object.keys(base.totals).some(t => !/^5\.5\./.test(t) && !candidate.totals[t]))
            return 'Пропал раздел сметы';
        for (const key of candidate.risks) {
            if (!base.risks.has(key)) return key.split('/')[0];
        }
        candidate.changed = categories.filter(([id]) => changed.includes(id)).map(([,label]) => label);
        return '';
    }

    function preferred(candidate, best, target) {
        if (!best) return true;
        const fits = candidate.total <= target;
        if (fits !== (best.total <= target)) return fits;
        if (!fits) return candidate.total < best.total;
        if (candidate.changed.length !== best.changed.length)
            return candidate.changed.length < best.changed.length;
        return candidate.total > best.total;
    }
    function budgetAccess(app, work) {
        if (!app.canUseAnalog() || app.freeQuoteMode?.() || (work && !app.canUseWorks()))
            throw Error('Подбор недоступен. Проверьте права на замену оборудования и монтаж.');
    }
    const estimateChanged = 'Смета изменилась. Выполните подбор заново.';
    function budgetKey(app, work) {
        const s = app.state;
        return JSON.stringify([s.tgUser?.id, s.calc_id, s.projectName, s.objectType, s.area, s.floors, s.region,
            s.brandMode, s.sectionAnalog, s.boilerPipeSystem, s.pipeBrand, s.swaps, s.qtyOverrides,
            s.eqDiscount, work && s.worksDiscount, budgetBill(app, work).signature]);
    }
    async function fitBudget(app, engines, { target, work, locks = [], progress }) {
        budgetAccess(app, work);
        if (!Number.isSafeInteger(target) || target <= 0) throw Error('Введите бюджет в целых рублях больше нуля.');
        const key = budgetKey(app, work);
        const base = budgetCheck(app, engines, work);
        if (base.invalid) throw Error('Проверьте цены и количество в смете.' +
            (work ? ' Если работы не заданы, отключите монтаж.' : ''));
        const options = budgetOptions(app.state, sections(app), locks);
        const result = { key, base, locks, work, target, best:null, checked:0, excluded:new Set(), failed:0 };
        if (base.total <= target && !base.blocked) return result;
        for (const option of options) {
            if (progress && !(await progress(result.checked, options.length))) return null;
            budgetAccess(app, work);
            if (budgetKey(app, work) !== key) throw Error(estimateChanged);
            result.checked++;
            let trial;
            try {
                trial = app.quoteTrial(s => budgetSettings(s, option), a => budgetCheck(a, engines, work));
            } catch (e) {
                result.failed++;
                console.warn('[Подбор под бюджет]', e);
                continue;
            }
            const reason = assess(base, trial, locks);
            if (reason) { result.excluded.add(reason); continue; }
            if (trial.total >= base.total || !trial.changed.length) continue;
            if (preferred(trial, result.best, target)) result.best = { ...trial, option };
        }
        if (budgetKey(app, work) !== key) throw Error(estimateChanged);
        return result;
    }

    function applyBudget(app, engines, result) {
        const { base, best, locks, work, key } = result;
        budgetAccess(app, work);
        if (!best || budgetKey(app, work) !== key) throw Error(estimateChanged);
        const verify = bill => {
            if (bill.total !== best.total || bill.signature !== best.signature || assess(base, bill, locks))
                throw Error(estimateChanged);
        };
        
        verify(app.quoteTrial(s => budgetSettings(s, best.option), a => budgetCheck(a, engines, work)));
        const pre = app.cheapForkPre(true);
        const before = app.state;
        const previous = app._suppressSaveState;
        try {
            app._suppressSaveState = true;
            app.state = JSON.parse(JSON.stringify(before));
            budgetSettings(app.state, best.option);
            app.render();
            verify(budgetCheck(app, engines, work));
        } catch (e) {
            app.state = before;
            app.render();
            throw e;
        } finally { app._suppressSaveState = previous; }
        app.saveState();
        app.cheapForkPost(pre);
    }

    const api = { linkChoices, audit, snapshot, proposals, comparison, sections, fitBudget, applyBudget };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
    const app = root.app, bar = document.getElementById('quote_review');
    if (!app || !bar) return;

    const inspect = document.getElementById('qr_audit'), compare = document.getElementById('qr_compare');
    const budget = document.getElementById('qr_budget');
    let pin, dialog, pending, frame, lastKey;
    
    function objectKey() {
        const s = app.state, fork = s.kpFork;
        const id = fork?.reason === 'cheaper' && String(s.calc_id) === fork.calc ? fork.from : s.calc_id;
        return JSON.stringify([s.tgUser?.id, String(id || ''), s.projectName, s.objectType, s.area, s.floors, s.selectedCity?.name, ClientLinks.binding(app)]);
    }
    const permitted = () => !!app.state.tgUser && !app.freeQuoteMode?.() && app.lastEqSum > 0;
    function sync() {
        const key = objectKey();
        if (key !== lastKey) { pin = null; lastKey = key; }
        bar.hidden = !permitted() || !['equipment','cheaper','works'].includes(app.state.viewMode);
        compare.hidden = budget.hidden = !app.canUseAnalog();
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

    function budgetReport(result) {
        const { base, best, work, target, failed, excluded, locks, checked } = result;
        const chosen = best || base;
        const fits = chosen.total <= target;
        const diff = Math.abs(target - chosen.total);
        let html = '<div class="qb-verdict' + (fits && !chosen.blocked ? '' : ' qb-over') + '">' +
            '<strong>' + (best ? (fits ? 'Укладываемся в бюджет' : 'Самый доступный из проверенных вариантов') :
                base.blocked ? 'Требуется проверка сметы' : fits ? 'Текущая смета уже в бюджете' :
                    'Более дешёвый вариант не найден') + '</strong>' +
            '<b>' + rub(chosen.total) + '</b><span>' +
            (fits ? (diff ? 'Остаток бюджета ' + rub(diff) : 'Точно по бюджету') : 'Сверх бюджета ' + rub(diff)) +
            (best ? ' · Экономия ' + rub(base.total - best.total) : '') + '</span></div>';
        if (best) {
            const lines = [...new Set([...Object.keys(base.totals), ...Object.keys(best.totals)])];
            function row(name, old, next, cls = '') {
                return '<tr class="' + cls + '"><th scope="row">' + esc(name) + '</th><td>' +
                    (old == null ? '—' : rub(old)) + '</td><td>' + (next == null ? '—' : rub(next)) + '</td></tr>';
            }
            html += '<p class="qb-changes">Изменятся разделы — ' + esc(best.changed.join(', ')) + '.</p>' +
                '<table class="qb-table"><thead><tr><th>Состав</th><th>Сейчас</th><th>Подбор</th></tr></thead><tbody>' +
                lines.filter(t => base.totals[t] !== best.totals[t]).map(t =>
                    row(t.replace(/^\d+(?:\.\d+)*\.?\s*/, ''), base.totals[t], best.totals[t])).join('') +
                row('Оборудование', base.eq, best.eq, 'qb-eq') +
                (work ? row('Монтаж', base.labor, best.labor) : '') +
                row('Итого', base.total, best.total, 'qb-eq') + '</tbody></table>';
            const changes = [...new Set([...base.products.keys(), ...best.products.keys()])].filter(k =>
                base.products.get(k)?.qty !== best.products.get(k)?.qty);
            if (changes.length) html += '<details class="qr-check qb-list"><summary>Изменения по позициям <span>' +
                changes.length + '</span></summary>' + changes.map(k => {
                    const old = base.products.get(k), next = best.products.get(k), item = old || next;
                    return '<div class="qr-point">' + esc(item.label) + ' <strong>' +
                        fmt(old?.qty || 0) + ' → ' + fmt(next?.qty || 0) + ' ' + esc(item.unit || '') + '</strong></div>';
                }).join('') + '</details>';
            if (lines.some(t => /^5\.5\./.test(t))) html += '<p class="qr-caption">Стоимость труб может переходить из общей закупки бухт в отдельные разделы.</p>';
        }
        if (!fits || chosen.blocked) {
            if (chosen.blocked) html += '<p class="qr-alert">Откройте проверку сметы. Причина — ' + esc(chosen.blocked) + '.</p>';
            if (!checked) html += '<p>Нет доступных замен. Проверьте защиту разделов и уже выбранные аналоги.</p>';
            if (locks.length) html += '<p>Защищённые разделы ограничивают подбор. Можно снять защиту и повторить расчёт.</p>';
            if (excluded.size) html += '<p>Часть вариантов исключена. Причины — ' + esc([...excluded].join(', ').toLowerCase()) + '.</p>';
            else if (checked && !fits) html += '<p>Доступных замен оборудования недостаточно для заданного бюджета. Состав систем и скидки сохранены.</p>';
        }
        if (failed) html += '<p class="qr-alert">Не удалось рассчитать вариантов — ' + failed + '. Подбор неполный.</p>';
        if (chosen.warnings.length) html += '<details class="qr-check qr-warn"><summary>Что сверить до заказа <span>' + chosen.warnings.length +
            '</span></summary>' + chosen.warnings.map(i => '<div class="qr-point">' + esc(i.text) + '</div>').join('') + '</details>';
        html += '<p class="qr-caption">' + (checked ? 'Проверено сочетаний — ' + checked + '. ' : '') +
            (work ? 'Монтаж включён.' : 'Суммы без монтажа.') +
            ' Подбор предварительный. Сверьте мощность, напор и комплектацию перед заказом.</p>';
        return html;
    }

    budget.onclick = () => {
        if (!permitted() || !app.canUseAnalog() || !app.checkAccess('pro-brand')) return;
        const d = modal('Подбор под бюджет', 'Закрыть');
        d.classList.add('qb-dialog');
        const body = d.querySelector('.qr-body');
        const groups = sections(app), key = objectKey();
        body.innerHTML = '<form id="qb_form"><div class="qb-head"><label>Бюджет клиента, ₽' +
            '<input required id="qb_amount" inputmode="numeric" autocomplete="off" maxlength="19" placeholder="Например, 1 200 000"></label>' +
            '<div>Текущая смета<strong id="qb_now"></strong></div></div>' +
            (app.canUseWorks() ? '<label class="qb-toggle"><input type="checkbox" id="qb_work" checked> Включить монтаж в бюджет</label>' :
                '<p class="qr-caption">В бюджете только оборудование.</p>') +
            (groups.length ? '<fieldset><legend>Какие разделы оставить без изменений?</legend><div class="qb-grid">' +
                groups.map(g => '<label><input type="checkbox" name="lock" value="' + g.id + '">' + esc(g.label) + '</label>').join('') +
                '</div></fieldset>' : '') +
            '<p class="qr-caption">Сначала ищем вариант с наименьшим числом изменённых разделов. Если уложиться не удастся, покажем самый доступный из проверенных вариантов. Скидки не меняем.</p></form>' +
            '<div class="qb-results" role="status" aria-live="polite"></div>';
        const form = body.querySelector('form'), input = form.querySelector('#qb_amount');
        const include = form.querySelector('#qb_work'), output = body.querySelector('.qb-results');
        const run = document.createElement('button');
        run.type = 'submit';
        run.setAttribute('form', form.id);
        run.className = 'qr-primary';
        d.querySelector('.qr-actions').append(run);
        let result, running = false;
        function reset() {
            result = null;
            output.replaceChildren();
            run.textContent = 'Подобрать';
            form.querySelector('#qb_now').textContent = rub(app.lastEqSum + (include?.checked ? app.lastWorksSum : 0));
        }
        function busy(on) {
            running = run.disabled = on;
            for (const el of form.elements) el.disabled = on;
            output.setAttribute('aria-busy', String(on));
        }
        function message(t) {
            reset();
            output.textContent = t;
            output.scrollIntoView({block:'nearest'});
        }
        form.oninput = reset;
        input.onblur = () => {
            const val = input.value.replace(/\s/g,'');
            if (/^\d+$/.test(val) && Number.isSafeInteger(+val)) input.value = fmt(val);
        };
        form.onsubmit = async e => {
            e.preventDefault();
            if (running || !d.open || !app.checkAccess('pro-brand')) return;
            if (!permitted() || key !== objectKey()) return message('Объект изменился. Откройте подбор заново.');
            try {
                if (result?.best) {
                    applyBudget(app, root, result);
                    d.close();
                    app.kpForkToast?.('Комплектация применена · ' + rub(result.best.total) + (result.work ? ' с монтажом' : ' без монтажа'));
                    return;
                }
                const value = input.value.replace(/\s/g,'');
                if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value) || +value < 1) {
                    message('Укажите положительную сумму в целых рублях.');
                    input.focus();
                    return;
                }
                const locks = [...form.querySelectorAll('[name="lock"]:checked')].map(el => el.value);
                busy(true);
                run.textContent = 'Подбираем…';
                output.innerHTML = '<progress></progress><div class="qr-caption"></div>';
                const bar = output.querySelector('progress'), status = output.querySelector('div');
                output.scrollIntoView({block:'nearest'});
                const found = await fitBudget(app, root, { target:+value, work:!!include?.checked, locks,
                    progress: async (n,total) => {
                        bar.max = total;
                        bar.value = n;
                        status.textContent = 'Пересчитываем смету · ' + (n+1) + ' из ' + total;
                        await new Promise(resolve => setTimeout(resolve, 16));
                        return d.open && permitted() && key === objectKey();
                    }
                });
                if (!d.open) return;
                if (!found) return message(estimateChanged);
                result = found;
                output.innerHTML = budgetReport(found);
                run.textContent = found.best ? (found.best.total > found.target ? 'Применить с превышением' : 'Применить к смете') : 'Повторить';
                output.scrollIntoView({block:'start'});
            } catch (err) {
                message(err.message || 'Не удалось подобрать комплектацию. Повторите расчёт.');
            } finally { busy(false); }
        };
        reset();
        d.showModal();
        input.focus();
    };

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
        const share = document.createElement('button');
        share.type = 'button';
        share.className = 'qr-share';
        share.textContent = 'Ссылка для клиента';
        footer.append(print,share);
        let validity = app.invoiceValidDaysDefault();
        function draw() {
            const distinct = pin && !pair.some(v => JSON.stringify(v.data) === JSON.stringify(pin.data));
            const list = distinct ? [...pair, pin] : pair;
            const valid = !list.some(v => v.data.incomplete || (work && (v.data.incompleteWorks || v.data.work == null)));
            print.disabled = !valid;
            body.innerHTML = '<div class="qr-options">' +
                (app.canUseWorks() ? '<label><input type="checkbox" class="qr-works"' + (work ? ' checked' : '') + '> С монтажом</label>' : '') +
                (app.state.calc_id ? '<button type="button" class="qr-links">История ссылок</button>' : '') +
                '<button type="button" class="qr-pin">' + (pin ? 'Убрать сохранённый вариант' : 'Зафиксировать текущий вариант') +
                '</button></div><p class="qr-caption">' +
                (pin ? (distinct ? 'Третий столбец содержит зафиксированные цены. ' : 'Сохранённый вариант совпадает с одним из двух. Измените комплектацию, чтобы увидеть третий столбец. ') :
                    'Зафиксируйте вариант «' + esc(current.name) + '», затем измените смету для сравнения трёх вариантов. ') +
                'Сохранение действует до закрытия страницы или смены объекта.</p>' +
                (!valid ? '<p class="qr-alert">Перед печатью уточните цены и количество. Проверьте наличие работ или отключите монтаж.</p>' : '') +
                '<div class="qr-names">' + list.map((v,i) => '<label>Вариант ' + (i+1) + (v.current ? ' · текущий' : '') +
                    '<input maxlength="36" value="' + esc(v.name) + '"></label>').join('') +
                '<label class="qr-days">Цены по ссылке действуют, дней <input type="number" required min="0" max="' + app.INVOICE_VALID_DAYS_MAX + '" value="' + esc(validity) + '"><small>0 — без ограничения</small></label>' +
                '<p class="qr-alert qr-share-error" hidden></p>' +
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
            const history = body.querySelector('.qr-links');
            if (history) history.onclick = () => {
                if (!permitted() || objectKey() !== key) return;
                d.close();
                ClientLinks.manage(null,app.state.calc_id);
            };
            const share = d.querySelector('.qr-share');
            const days = body.querySelector('.qr-days input');
            share.disabled = !valid;
            share.onclick = async () => {
                if (!valid || !permitted() || !app.canUseAnalog() || key !== objectKey()) return;
                let choices;
                try {
                    if (!days.reportValidity()) return;
                    choices = linkChoices(list,work);
                } catch (e) {
                    const warning=body.querySelector('.qr-share-error');
                    warning.hidden=false;
                    warning.textContent=e.message;
                    warning.scrollIntoView({block:'nearest'});
                    return;
                }
                const data = JSON.stringify(current.data), state = app.state;
                const origin = ClientLinks.binding(app);
                const same = () => {
                    const now = ClientLinks.binding(app);
                    if (!origin.project) now.project = '';
                    return state === app.state && ClientLinks.identical(origin,now) && data === JSON.stringify(snapshot(app));
                };
                share.disabled=true;
                d.close();
                try { await ClientLinks.shareChoices(app,choices,Number(days.value),same); }
                catch (err) { app.alert(err.message || 'Не удалось создать ссылку. Повторите попытку.'); }
            };
            days.oninput = () => { validity=days.value; };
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
        if (!String(prev[2] || '').trim()) { prev[2] = app.state.projectName; prev[7].project = ClientLinks.binding(app).project; }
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
            '<link rel="stylesheet" href="quote_review.css?v=3"><body class="qr-print">' +
            documentBody(request.list, request.work) + '</body></html>';
        document.body.append(f);
    }};
})(typeof window !== 'undefined' ? window : globalThis);
