

(function () {
    'use strict';
    const minCount = 10;
    const fmt = (v, n = 1) => v.toFixed(n).replace('.', ',');
    const escape = s => String(s).replace(/[&<>"']/g, c =>
        ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);

    function compare(ref, area, floors, temp, kw) {
        if (!ref?.groups || ![area, temp, kw].every(Number.isFinite) ||
            area <= 0 || kw <= 0 || ![1, 2].includes(floors)) return null;
        const target = Math.round(area);
        const bands = ref.groups[floors + '/' + temp] || [];
        const band = bands.find(([from, to]) => from <= target && target <= to);
        const result = { area, floors, temp, kw, w: kw * 1000 / area };
        if (!band || band[3] < minCount) return result;
        const [, , dt, count, q1, median, q3] = band;
        const radius = dt ? target * .2 : Math.min(20, target * .2);
        return Object.assign(result, { lo: Math.ceil(target - radius), hi: Math.floor(target + radius),
            dt, count, q1, median, q3, delta: (result.w / median - 1) * 100 });
    }

    function compareHtml(r, ref) {
        const source = '<div class="pt-source">Обезличенная статистика · ' + ref.total + ' домов в базе</div>';
        if (!r.median) return '<p>Недостаточно данных. Для сравнения нужно хотя бы ' + minCount +
            ' домов с похожей площадью, такой же этажностью и близкой расчётной температурой.</p>' + source;
        const climate = r.dt ? (r.temp - r.dt) + '…' + (r.temp + r.dt) : r.temp;
        const selection = r.lo + '–' + r.hi + ' м² · ' + (r.floors === 1 ? '1 этаж' : '2 этажа') +
            ' · ' + climate + ' °C · <span style="white-space:nowrap">В группе — ' + r.count + '</span>';
        const delta = Math.round(r.delta);
        const sign = delta > 0 ? '+' : '';
        const scale = Math.max(r.w, r.q3) * 1.08;
        const pos = n => (100 * n / scale).toFixed(3) + '%';
        return '<div>' + selection + '</div><div class="pt-values">' +
            '<span>Ваш дом · ' + fmt(r.kw) + ' кВт<b>' + fmt(r.w) + ' Вт/м²</b></span>' +
            '<span>Медиана группы<b>' + fmt(r.median) + ' Вт/м²</b></span>' +
            '<span>От медианы<b>' + sign + delta + '%</b></span></div>' +
            '<div class="pt-track" aria-hidden="true"><i style="left:' + pos(r.q1) + ';width:' + pos(r.q3-r.q1) +
            '"></i><b style="left:' + pos(r.median) + '"></b><em style="left:' + pos(r.w) + '"></em></div>' +
            '<div class="pt-key"><span>● Ваш дом</span>　│ Медиана　 ▰ Средние 50% домов · ' +
            fmt(r.q1) + '–' + fmt(r.q3) + ' Вт/м²</div>' +
            '<p>Для вашего дома взяты теплопотери при ' + r.temp + ' °C без снеготаяния.' +
            (r.dt ? ' Точных совпадений мало, поэтому диапазон расширен до ±20% по площади и ±2 °C по температуре.' : '') +
            ' Остекление, утепление и вентиляция могут отличаться. Сравнение служит ориентиром и не влияет на подбор.</p>' +
            source;
    }

    function labels(balance) {
        const out = [], perFloor = {};
        for (const m of balance?.mans || []) {
            const floor = Number(m.floor);
            const man = perFloor[floor] = (perFloor[floor] || 0) + 1;
            for (const [i, row] of m.rows.entries()) {
                
                out.push({ floor, man, outlet: i+1, no: row.no, name: String(row.name || 'Петля ' + row.no),
                    m: Math.round(row.m), flow: fmt(Math.round(row.flow * 100) / 100, 2) });
            }
        }
        return out;
    }

    
    
    function sticker(item, width, measure) {
        const head = 'Э' + item.floor + ' · ТП-' + item.man + '   /   выход ' + String(item.outlet).padStart(2, '0');
        const foot = '№' + item.no + '  ·  ' + item.m + ' м  ·  ' + item.flow + ' л/мин';
        const text = (value, y, size, weight) => {
            const limit = measure(value, size, weight) > 414 ? ' textLength="414" lengthAdjust="spacingAndGlyphs"' : '';
            return '<text x="225" y="' + y + '" font-size="' + size + '" font-weight="' + weight + '"' + limit + '>' +
                escape(value) + '</text>';
        };
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + 'mm" height="' + width/2 +
            'mm" viewBox="0 0 450 225" font-family="Arial,sans-serif" text-anchor="middle" fill="#111">' +
            '<rect x="1" y="1" width="448" height="223" fill="white" stroke="#888" stroke-width="2" stroke-dasharray="6 4"/>' +
            text(head, 48, 36, 700) + '<path d="M17 65H433" stroke="#777" stroke-width="2"/>' +
            text(item.name, 131, 46, 700) + text(foot, 192, 34, 400) + '</svg>';
    }

    function printHtml(items, width, copies, measure) {
        const stickers = items.flatMap(item => Array(copies).fill(sticker(item, width, measure)));
        const columns = Math.floor(190 / width), pageSize = columns * Math.floor(260 / (width/2));
        let pages = '';
        for (let i=0; i<stickers.length; i+=pageSize) {
            pages += '<section><header>Тёплый пол · ' + fmt(width,0) + ' × ' + fmt(width/2) +
                ' мм · лист ' + (i/pageSize+1) + '<span>Контрольная линия 100 мм</span></header><main>' +
                stickers.slice(i,i+pageSize).join('') + '</main></section>';
        }
        return '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Маркировка коллекторов ТП</title>' +
            '<style>@page{size:A4 portrait;margin:10mm}body{margin:0;font:9pt Arial;color:black;background:white}' +
            'section+section{break-before:page}header{height:12mm}span{float:right;width:100mm;text-align:center;border-bottom:0.25mm solid black}' +
            'main{display:grid;grid-template-columns:repeat(' + columns + ',' + width + 'mm)}svg{display:block;break-inside:avoid}' +
            '</style><body>' + pages + '</body></html>';
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { compare, compareHtml, labels, sticker, printHtml };
        return;
    }

    const byId = id => document.getElementById(id);
    const tools = byId('project_tools'), details = byId('heat_compare');
    const trigger = byId('ufh_labels'), download = byId('download_ufh_labels');
    const summary = byId('doc_summary');
    if (!tools || !summary || !window.app) return;
    const calc = window.app;
    let activeDialog, printFrame;
    function openLabels() {
        calc.closeDownloadMenu();
        const original = labels(calc._ufhBal);
        if (!original.length || activeDialog) return;
        const items = original.map(item => ({ ...item }));
        const ctx = document.createElement('canvas').getContext('2d');
        const measure = (str, size, weight) => {
            ctx.font = weight + ' ' + size + 'px Arial';
            return ctx.measureText(str).width;
        };
        const dialog = activeDialog = document.createElement('dialog');
        dialog.className = 'pt-dialog no-print';
        dialog.setAttribute('aria-labelledby', 'pt_title');
        dialog.innerHTML = '<header><h2 id="pt_title">Маркировка коллекторов ТП</h2>' +
            '<button type="button" class="pt-close" aria-label="Закрыть">×</button></header>' +
            '<div class="pt-settings"><label>Размер, мм<select id="pt_size">' +
            '<option value="40">40 × 20</option><option value="45" selected>45 × 22,5</option><option value="50">50 × 25</option></select></label>' +
            '<label>Комплект<select id="pt_copies"><option value="1">Один на петлю</option>' +
            '<option value="2">Два на петлю</option></select></label></div>' +
            '<p>Э — этаж, ТП — коллектор на этаже, № — петля на листе настройки. Подписи можно изменить только для этой печати.</p>' +
            '<div class="pt-list"></div><div class="pt-actions"><div>А4 · масштаб 100% · без колонтитулов<br>' +
            'Сверьте контрольную линию и размер места под наклейку.</div>' +
            '<button type="button" class="pt-print">Печать / PDF</button></div>';
        document.body.append(dialog);
        const list = dialog.querySelector('.pt-list');
        const size = byId('pt_size'), copies = byId('pt_copies');
        const print = dialog.querySelector('.pt-print');
        function updatePrint() {
            print.textContent = 'Печать / PDF · ' + items.length * Number(copies.value) + ' шт.';
        }
        const redraw = [];
        for (const [i, item] of items.entries()) {
            const row = document.createElement('div');
            row.className = 'pt-row';
            const preview = document.createElement('div');
            preview.setAttribute('aria-hidden', 'true');
            const label = document.createElement('label');
            label.textContent = item.floor + ' эт. · ТП-' + item.man + ' · выход ' + item.outlet + ' · петля №' + item.no;
            const input = document.createElement('input');
            input.value = input.placeholder = item.name;
            label.append(input);
            row.append(preview, label);
            list.append(row);
            function draw() {
                item.name = input.value.trim() || original[i].name;
                preview.innerHTML = sticker(item, Number(size.value), measure);
                input.setCustomValidity(measure(item.name, 46, 700) > 860 ? 'Сократите подпись для читаемой печати' : '');
            }
            input.addEventListener('input', draw);
            redraw.push(draw);
            draw();
        }
        size.addEventListener('change', () => redraw.forEach(fn => fn()));
        copies.addEventListener('change', updatePrint);
        updatePrint();
        dialog.querySelector('.pt-close').onclick = () => dialog.close();
        dialog.onclose = () => { dialog.remove(); activeDialog = null; };
        print.onclick = () => {
            const invalid = list.querySelector('input:invalid');
            if (invalid) { invalid.reportValidity(); return; }
            if (JSON.stringify(original) !== JSON.stringify(labels(calc._ufhBal))) {
                dialog.close();
                calc.alert('Петли изменились. Откройте маркировку заново.');
                return;
            }
            if (!calc.checkAccess('base')) { dialog.close(); return; }
            
            if (printFrame) printFrame.remove();
            const frame = printFrame = document.createElement('iframe');
            frame.title = 'Печатный лист маркировки';
            frame.className = 'pt-frame no-print';
            frame.onload = () => {
                const w = frame.contentWindow;
                if (!w || !w.document.querySelector('main')) return;
                w.onafterprint = () => setTimeout(() => frame.remove(), 0);
                w.print();
            };
            frame.srcdoc = printHtml(items, Number(size.value), Number(copies.value), measure);
            document.body.append(frame);
        };
        dialog.showModal();
    }

    let lastComparison = '';
    function sync() {
        const s = calc.state;
        const equipment = s.viewMode === 'equipment';
        const ref = window.heatReference;
        const result = equipment && ref?.groups && !calc.isFlat() && Number(s.area) > 0 &&
            compare(ref, Number(s.area), Number(s.floors), Number(calc.getDesignTemp()), Number(calc.getHouseHeatLoss()));
        details.hidden = !result;
        if (result) {
            byId('heat_compare_hint').textContent = result.median ?
                'Медиана ' + fmt(result.median) + ' Вт/м²' : 'Мало данных';
            const body = byId('heat_compare_body');
            const html = compareHtml(result, ref);
            if (lastComparison !== html) body.innerHTML = lastComparison = html;
        }
        const hasLoops = s.systems?.includes('tp') && calc._ufhBal?.mans?.some(m => m.rows?.length);
        trigger.hidden = !equipment || !hasLoops;
        download.style.display = hasLoops && equipment ? '' : 'none';
        tools.hidden = details.hidden && trigger.hidden;
    }
    trigger.onclick = download.onclick = openLabels;
    
    
    new MutationObserver(sync).observe(summary, { childList: true });
    sync();
})();
