

(function (root) {
    'use strict';
    const money = n => Math.round(n * 100) / 100;
    const fmt = n => n.toLocaleString('ru-RU', {maximumFractionDigits: 3});
    const rub = n => n == null ? '—' : fmt(money(n)) + ' ₽';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
        ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
    const norm = s => String(s || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
    const code = s => String(s || '').trim().toUpperCase();
    const isAdmin = a => !!a.state.tgUser?.id && ['admin','super_admin'].includes(a.getAdminRole());
    const today = () => new Date().toISOString().slice(0, 10);
    const fresh = date => !!date && date <= today() && Date.now() - Date.parse(date) <= 31 * 86400000;
    const sum = (rows, key) => money(rows.reduce((a, r) => a + (r[key] || 0), 0));

    function basket(items, insulated = []) {
        const bySku = new Map();
        for (const i of items || []) {
            if (i.isOpt || i.custSupply || i.screenOnly || !(i.q > 0) || !isFinite(i.q)) continue;
            const raw = code(i.displaySku || i.article || i.id);
            const sku = /^(нет|без артикула|[-—–]|(?:rec|custom|user)_.*)$/i.test(raw) ? '' : raw;
            
            
            
            const kit = !i.coilPriced && i.unit === 'шт' && insulated.find(p =>
                String(i.originalId || '').split('_')[0] === p.id &&
                Array.isArray(p.rommer) && p.rommer.some(part => part.id === i.id));
            const factor = kit?.len || (i.coilPriced && i.len > 0 ? Number(i.len) : 1);
            const unit = factor > 1 ? 'м' : i.unit || 'шт';
            const key = sku ? JSON.stringify([sku, unit, factor]) : bySku.size;
            const line = bySku.get(key) || {sku, name:i.name, unit, factor, q:0, calc:0};
            line.q = Math.round((line.q + Number(i.q) * factor) * 1e6) / 1e6;
            line.calc += Number(i.sum) || 0;
            bySku.set(key, line);
        }
        const rows = [...bySku.values()];
        
        const seen = new Map();
        for (const r of rows) {
            if (!r.sku) continue;
            if (seen.has(r.sku)) r.ambiguous = seen.get(r.sku).ambiguous = true;
            seen.set(r.sku, r);
        }
        return rows;
    }

    function catalogIndex(roots, backup) {
        const index = new Map(), seen = new Set();
        function walk(item) {
            if (!item || typeof item !== 'object' || seen.has(item)) return;
            seen.add(item);
            if (item.id && typeof item.price === 'number' && !('swapSource' in item) && !item.discontinued) {
                const price = backup?.get(item) ?? item.price;
                const offer = {price, date:item.price_date, stock:item.availability === 'in_stock' ? true :
                    item.availability === 'on_order' ? 0 : null};
                for (const key of [code(item.article), code(item.id)]) {
                    if (key && !index.has(key)) index.set(key, offer);
                }
            }
            Object.values(item).forEach(walk);
        }
        roots.forEach(walk);
        return index;
    }

    function parsePrices(text) {
        const items = Object.create(null);
        const num = raw => {
            const s = raw.replace(/\s/g,'').replace(',', '.');
            return /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
        };
        text.split(/\r?\n/).forEach((line, i) => {
            if (!line.trim()) return;
            const parts = line.split(/[\t;]/).map(v => v.trim().replace(/^"(.*)"$/, '$1').replaceAll('""','"'));
            const [article, p = '', s = ''] = parts, sku = code(article);
            if (/^(артикул|sku)$/i.test(sku) && /^(цена|price)/i.test(p)) return;
            if (sku && parts.length === 3 && !p && !s) return; 
            const price = p ? num(p) : null;
            const stock = !s || s === '?' ? null : /^(да|в наличии|in_stock)$/i.test(s) ? true :
                /^(нет|под заказ|on_order)$/i.test(s) ? 0 : num(s);
            if (!sku || parts.length > 3 || (price == null && stock == null) ||
                (price != null && (!(price > 0) || price > 1e9)) ||
                (stock != null && stock !== true && !Number.isFinite(stock)))
                throw Error('Строка ' + (i+1) + '. Ожидается артикул, цена и остаток через «;» или табуляцию.');
            if (items[sku]) throw Error('Повтор артикула ' + sku + ' в строке ' + (i+1));
            items[sku] = {price, stock};
        });
        if (text.trim() && !Object.keys(items).length) throw Error('В прайсе нет позиций.');
        return items;
    }

    function quote(rows, lookup) {
        const lines = rows.map(r => {
            const o = r.sku && !r.ambiguous ? lookup(r.sku) || {} : {};
            const price = Number.isFinite(o.price) && o.price > 0 ? o.price : null;
            const old = !fresh(o.date);
            const stock = old ? null : o.stock;
            const orderQty = o.orderQty || r.q;
            const shortage = stock === true ? 0 : Number.isFinite(stock) && stock >= 0 ?
                Math.max(0, Math.round((orderQty - stock) * 1e6) / 1e6) : null;
            return {...r, orderQty, price, old, date:o.date, stock, shortage, source:o.source, review:o.review, note:o.note,
                total:price == null ? null : money(price * orderQty),
                missingCost:price == null || shortage == null ? null : money(price * shortage)};
        });
        const missing = lines.filter(r => r.shortage > 0);
        const unknown = lines.filter(r => r.shortage == null).length;
        const priced = lines.filter(r => r.price != null).length;
        const complete = priced === rows.length && priced > 0;
        const stale = lines.some(r => r.price != null && r.old);
        return {lines, missing, unknown, priced, stale, complete, comparable:complete && !stale,
            total:priced ? sum(lines,'total') : null, available:rows.length - missing.length - unknown,
            missingCost:missing.every(r => r.price != null) ? sum(missing,'missingCost') : null};
    }

    function eligible(r, base, isRef, estimate) {
        return !!r?.sku && r.sku === base.sku && r.unit === base.unit && r.q === base.q &&
            !base.ambiguous && !r.ambiguous && !r.review && r.total != null &&
            (!r.old || (estimate && isRef)) && (r.shortage === 0 || (estimate && r.shortage == null));
    }

    
    
    function splitPurchase(reference, sellers, estimate = false) {
        const groups = new Map(), pending = [], selected = [];
        const ordered = [reference, ...sellers.slice().sort((a,b) => a.name.localeCompare(b.name,'ru'))];
        for (const [i, base] of reference.lines.entries()) {
            let best, shop;
            for (const d of ordered) {
                const r = d.lines[i];
                if (!eligible(r,base,d === reference,estimate)) continue;
                if (!best || r.total < best.total ||
                    (r.total === best.total && best.shortage == null && r.shortage === 0)) {
                    shop = d;
                    best = r;
                }
            }
            if (!best) { pending.push(base); continue; }
            const comparable = base.total != null && (!base.old || estimate);
            const line = {...best, refTotal:comparable ? base.total : null,
                saving:comparable ? money(base.total - best.total) : null, refOld:base.old && comparable};
            if (!groups.has(shop.id)) groups.set(shop.id,{shop, lines:[]});
            groups.get(shop.id).lines.push(line);
            selected.push(line);
        }
        const compared = selected.filter(r => r.saving != null);
        const refTotal = compared.length ? sum(compared,'refTotal') : null;
        const total = compared.length ? sum(compared,'total') : null;
        return {groups:[...groups.values()].map(g => ({...g, total:sum(g.lines,'total'),
                saving:g.lines.some(r => r.saving != null) ? sum(g.lines,'saving') : null})),
            pending, count:selected.length, purchase:selected.length ? sum(selected,'total') : null,
            compared:compared.length, refTotal, total, saving:compared.length ? money(refTotal - total) : null,
            checkStock:selected.filter(r => r.shortage == null).length,
            outdated:compared.filter(r => r.refOld).length};
    }

    
    
    
    function purchaseOptions(reference, sellers, estimate = false, fees = new Map(), delivery = false) {
        const charge = d => {
            const fee = fees.get(d.id) ?? (delivery ? null : 0);
            return Number.isFinite(fee) && fee >= 0 ? money(fee) : null;
        };
        const shops = [reference, ...sellers.slice().sort((a,b) => a.name.localeCompare(b.name,'ru'))];
        const rows = reference.lines, indexes = [], pending = [];
        for (const [i,r] of rows.entries()) {
            if (r.total != null && (!r.old || estimate) &&
                shops.some(d => eligible(d.lines[i],r,d === reference,estimate))) indexes.push(i);
            else pending.push(r);
        }
        const goods = sum(indexes.map(i => rows[i]),'total'), refFee = charge(reference);
        const refTotal = refFee == null || !indexes.length ? null : money(goods + refFee);
        const options = [null,null,null];
        const result = {options,refTotal,refFee,goods,pending,count:indexes.length,
            outdated:indexes.filter(i=>rows[i].old).length,unknownFees:0};
        if (!indexes.length) return result;
        const candidates = shops.map(d => ({shop:d,fee:charge(d), lines:indexes.map(i =>
            eligible(d.lines[i],rows[i],d === reference,estimate) ? d.lines[i] : null)}))
            .filter(d => d.lines.some(Boolean));
        result.unknownFees = candidates.filter(d => d.fee == null).length;
        const available = candidates.filter(d => d.fee != null);
        const better = (a,b) => !b || a.cost < b.cost ||
            (a.cost === b.cost && (a.unknown < b.unknown || (a.unknown === b.unknown && a.other < b.other)));
        function trySet(set) {
            const n = set.length, mask = (1 << n) - 1;
            const fee = sum(set,'fee'), slot = n-1;
            let states = [{cost:Math.round(fee*100),unknown:0,other:0}];
            for (let k=0;k<indexes.length;k++) {
                const next = [];
                for (let j=0;j<n;j++) {
                    const r = set[j].lines[k];
                    if (!r) continue;
                    const cents = Math.round(r.total*100);
                    for (let m=0;m<states.length;m++) {
                        const prev = states[m];
                        if (!prev) continue;
                        const key = m | (1 << j);
                        const entry = {prev,j,cost:prev.cost+cents, unknown:prev.unknown+Number(r.shortage == null),
                            other:prev.other+Number(set[j].shop !== reference)};
                        if (better(entry,next[key])) next[key]=entry;
                    }
                }
                if (!next.length) return;
                states=next;
            }
            const last=states[mask];
            if (!last || !better(last,options[slot])) return;
            const groups=set.map(d=>({shop:d.shop, fee:d.fee, lines:[]}));
            let cursor=last;
            for (let k=indexes.length-1;k>=0;k--,cursor=cursor.prev) {
                const r=set[cursor.j].lines[k], base=rows[indexes[k]];
                groups[cursor.j].lines.push({...r,refTotal:base.total,refOld:base.old,saving:money(base.total-r.total)});
            }
            for (const g of groups) {
                g.lines.reverse();
                g.total=sum(g.lines,'total');
                g.saving=sum(g.lines,'saving');
            }
            const total=last.cost/100;
            options[slot]={groups,fee,total,goods:money(total-fee),saving:refTotal==null?null:money(refTotal-total),
                cost:last.cost,unknown:last.unknown,other:last.other};
        }
        function combine(set,start) {
            for (let i=start;i<available.length;i++) {
                const d=available[i];
                if (set.some(a=>a.shop.id===d.shop.id || (a.shop.host && a.shop.host===d.shop.host))) continue;
                const next=[...set,d];
                trySet(next);
                if (next.length<3 && next.length<indexes.length) combine(next,i+1);
            }
        }
        combine([],0);
        return result;
    }

    const minSplitRub = 30000, minSplitPercent = 2;
    
    function purchaseAdvice({options,refTotal,pending,outdated}, searching = false) {
        const cheapest = options.reduce((win,p)=>p && (!win || p.cost < win.cost) ? p : win,null);
        const minimum = refTotal > 0 ? Math.max(minSplitRub * 100,
            Math.ceil(Math.round(refTotal * 100) * minSplitPercent / 100)) : null;
        const single = options[0];
        const below = cheapest && cheapest !== single && minimum != null &&
            Math.round(refTotal * 100) - cheapest.cost < minimum;
        const preferred = below && single ? single : cheapest;
        const ready = !searching && minimum != null && !pending.length && !outdated && cheapest && !cheapest.unknown;
        const recommended = ready && !preferred.unknown && (!below || single) ? preferred : null;
        return {preferred,recommended,cheapest,minimum:minimum == null ? null : minimum/100,
            below:!!(ready && below)};
    }

    function rank(list, sort) {
        const byPrice = (a,b) => Number(b.comparable) - Number(a.comparable) ||
            Number(b.complete) - Number(a.complete) || b.priced - a.priced ||
            (a.complete ? a.total - b.total : 0);
        return list.slice().sort((a,b) => (sort === 'stock' ? b.available - a.available : 0) ||
            byPrice(a,b) || b.available - a.available || a.name.localeCompare(b.name, 'ru'));
    }

    
    
    function supplierGroups(shops, sort, full = false, reference) {
        const verified = [], pending = [];
        for (const shop of shops) {
            const ready = shop.lines.filter(r => eligible(r,r,false,false));
            if (!ready.length) { pending.push(shop); continue; }
            const cheaper = [];
            if (reference) shop.lines.forEach((r,i) => {
                const base = reference.lines[i];
                if (base && eligible(r,base,false,false) && eligible(base,base,true,false) && r.total < base.total)
                    cheaper.push({...r,saving:money(base.total - r.total)});
            });
            verified.push({...shop, ready, readyTotal:sum(ready,'total'), whole:ready.length === shop.lines.length,
                cheaper, goodsSaving:sum(cheaper,'saving')});
        }
        const list = verified.filter(d => !full || d.whole).sort((a,b) =>
            (sort === 'stock' ? b.ready.length - a.ready.length : 0) ||
            Number(b.whole) - Number(a.whole) ||
            (a.whole ? a.readyTotal - b.readyTotal : b.goodsSaving - a.goodsSaving) ||
            b.ready.length - a.ready.length ||
            a.name.localeCompare(b.name,'ru'));
        pending.sort((a,b) => b.priced - a.priced || a.name.localeCompare(b.name,'ru'));
        const winners = {price:Math.min(...list.filter(d => d.whole).map(d => d.readyTotal)),
            stock:Math.max(0,...list.map(d => d.ready.length))};
        return {verified,pending,list,winners};
    }
    function checkReason(d, state) {
        if (state === 'blocked') return 'Сайт ограничил автоматическую проверку';
        if (state === 'error') return 'Не удалось получить ответ магазина';
        if (state === 'waiting') return 'Проверяем сайт';
        if (state === 'stopped') return 'Проверка прервана';
        if (d.lines.some(r => r.review)) return 'Нужно сверить фасовку или единицу продажи';
        const prices = d.lines.filter(r => r.price != null);
        const current = prices.filter(r => !r.old);
        if (!prices.length) return d.host ? 'Нет цен по артикулам сметы' : 'Запросите цены и остатки';
        if (!current.length) return 'Цены устарели';
        if (current.some(r => r.shortage == null)) return 'Есть цены, наличие не подтверждено';
        return 'Нет в наличии или недостаточно для закупки';
    }

    function regionKey(v) {
        return norm(v).replace(/^г\.\s*/, '').replace(/^(спб|санкт[ -]петербург)$/, 'санкт-петербург')
            .replace(/ обл\.?$/, ' область')
            .replace('волгорадская', 'волгоградская').replace('архангельской области', 'архангельская область');
    }
    function matches(d, brand, region) {
        return !d.hidden && (d.brand === 'both' || d.brand === brand) &&
            !!regionKey(region) && d.regions.some(r => regionKey(r) === regionKey(region));
    }

    function requestText(rows, region, pickup = false) {
        return 'Прошу подтвердить цену, наличие и срок поставки. Регион — ' + (region || 'уточняется') +
            (pickup ? '. Самовывоз. Укажите адрес и время выдачи.' : '. Доставку укажите отдельно.') + '\r\n\r\n' + rows.map(r =>
                [r.sku, r.name, quantity({...r,q:r.orderQty || r.q})].filter(Boolean).join(' · ').replace(/[\r\n]+/g,' ')).join('\r\n');
    }
    function quantity(r) {
        return fmt(r.q) + ' ' + r.unit + (r.factor > 1 ? ' (' + fmt(r.q / r.factor) + ' × ' + r.factor + ' м)' : '');
    }

    const TEREM = 'www.teremonline.ru'; 
    const searchPaths = {
        'kit-teplo.ru':'/search/?by=show_counter&order=desc&q=',
        'xn--80ajvfdkjd.xn--p1ai':'/search/?q=',
        'xn--e1aaaable7accb9apbp3lh.xn--p1ai':'/search?search=',
        'spb.teplodvor.ru':'/poisk/?text=',
        'skk-eng.ru':'/search/?search=',
        'www.etm.ru':'/catalog?searchValue=',
        'market.yandex.ru':'/search?text=',
        'www.ozon.ru':'/search/?text=',
        'www.vseinstrumenti.ru':'/search/?q=',
        'petrovich.ru':'/search/?q=',
        'lunda.ru':'/search/?textPattern=',
        'www.maxidom.ru':'/search/catalog/?q=',
        'www.globalterm.ru':'/?s=',
        'www.alpha-legion.ru':'/index.php?option=com_search&searchword=',
        'www.afonya-spb.ru':'/search/?q=',
        'lemanapro.ru':'/search/?q=',
        'xn--80akjimbdhjlnqw.xn--p1ai':'/search/?q=',
        'santehmaster.ru':'/catalog/?q=',
        'santehprofi.spb.ru':'/catalog/?q=',
        'termonline.ru':'/magazin/search?s%5Barticle%5D='
    };
    const federal = {'lunda.ru':'Лунда', 'www.ozon.ru':'Ozon', 'market.yandex.ru':'Яндекс Маркет',
        'www.vseinstrumenti.ru':'ВсеИнструменты.ру', 'petrovich.ru':'Петрович'};
    const petersburg = {'epraktika.ru':'Практика', 'spb.santehmarket.ru':'Сантехмаркет',
        'spb.teplodvor.ru':'Теплодвор', 'skk-eng.ru':'СКК'};
    const networks = {...federal,...petersburg,'www.etm.ru':'ЭТМ','www.maxidom.ru':'Максидом',
        'www.afonya-spb.ru':'Афоня','lemanapro.ru':'Лемана ПРО','xn--80ajvfdkjd.xn--p1ai':'Термосан',
        'xn--80akjimbdhjlnqw.xn--p1ai':'ПроСантехнику.рф','xn--e1aaaable7accb9apbp3lh.xn--p1ai':'Инженерные системы'};
    const onlineHosts = ['akvalink.ru','www.proteplo-spb.ru','100sistem.ru','santehmaster.ru','teplo3000.spb.ru',
        'domsistems.ru','santehprofi.spb.ru','termonline.ru','bigms.ru','santehmarket.ru','fabrikatepla.online','www.teplograd.ru',...Object.keys(petersburg),...Object.keys(searchPaths)];
    function onlineHost(site) {
        try {
            const url = new URL(/^https?:\/\//i.test(site) ? site : 'https://' + site);
            if (url.username || url.password || url.port) return '';
            const host = url.hostname.replace(/^www\./,'');
            if (host === 'inhouse-spb.ru') return 'domsistems.ru';
            return onlineHosts.find(name => name.replace(/^www\./,'') === host) || '';
        } catch {   }
        return '';
    }
    function directoryHost(site) {
        if (!site || !/^(?:https?:\/\/)?[^\/\s:@]+\.[^\/\s:@]+(?:\/|$)/i.test(site)) return '';
        try {
            const url = new URL(/^https?:\/\//i.test(site) ? site : 'https://' + site);
            if (url.username || url.password || url.port || !/^[a-z0-9.-]+\.(ru|su|com|net|org|online|shop|pro|store|xn--p1ai)$/.test(url.hostname) ||
                /^(www\.)?(teremonline|stout|rommer)\.ru$/.test(url.hostname)) return '';
            return onlineHost(site) || url.hostname;
        } catch { return ''; }
    }
    function hostFor(d) {
        return onlineHost(d.site) || (d.network && d.autoHost === directoryHost(d.site) ? d.autoHost : '');
    }
    function expandedSources(directory,brand,region) {
        const extra = regionKey(region) === 'санкт-петербург' ? {...federal,...petersburg} : federal;
        return directory.concat(Object.keys(extra).map(site => ({site,brand,regions:[region],extra:true})));
    }
    function lookupUrl(host,sku) {
        if (Object.hasOwn(searchPaths,host)) return 'https://' + host + searchPaths[host] + encodeURIComponent(sku);
        return 'https://yandex.ru/search/?text=' + encodeURIComponent('site:' + host + ' "' + sku + '"');
    }
    function siteQuote(item, unit, host, qty, name) {
        if (!item || !host || typeof item.url !== 'string' || !item.url.startsWith('https://') ||
            (host === TEREM ? !item.url.startsWith('https://' + TEREM + '/product/') : directoryHost(item.url) !== host) ||
            !(Number.isFinite(item.price) && item.price > 0) || !fresh(item.date)) return;
        const source = item.url;
        if (host === TEREM && /^рул(?:он)?\.?$/.test(norm(unit)) && item.unit === 'шт' && item.lengthM > 0) {
            const roll = norm(name).match(/(?:^|[\s(])(\d+(?:[.,]\d+)?)\s*м(?:[)\s]|$)/);
            if (roll && Number(roll[1].replace(',','.')) === item.lengthM)
                return {...item,source,unit,note:item.note + ' · 1 шт. = 1 рулон ' + item.lengthM + ' м'};
        }
        if (!item.unit || norm(unit).replace(/\.$/,'') !== norm(item.unit))
            return {source,review:item.price,note:item.note || 'Сверьте единицу продажи',date:item.date};
        if (host === TEREM && item.multiple > 1 && qty > 0) {
            const orderQty = Math.ceil(qty/item.multiple - 1e-9)*item.multiple;
            if (orderQty > qty + 1e-6) return {...item,source,orderQty,
                note:item.note + ' · к покупке ' + fmt(orderQty) + ' ' + unit + ' с учётом кратности'};
        }
        return {...item,source};
    }
    function browserQuote(item,row,host) {
        if (!row || row.ambiguous || !item || typeof item.url !== 'string' || typeof item.note !== 'string' ||
            item.note.length>250 || !(item.price>0 && item.price<1e8)) return;
        const lunda=host==='lunda.ru';
        if (!lunda && host!=='www.ozon.ru') return;
        const prefix='https://'+host+(lunda?'/catalog/category/':'/product/');
        if (!item.url.startsWith(prefix) || /[?#\\\s]/.test(item.url)) return;
        
        const unit=lunda ? item.unit : null;
        const stock=lunda && Number.isSafeInteger(item.stock) && item.stock>=0 ? item.stock : null;
        return siteQuote({unit,stock,price:item.price,note:item.note,url:item.url,date:today()},row.unit,host,row.q,row.name);
    }

    function onlineShops(directory, existing, brand, region) {
        const seen = new Set(existing.filter(d => matches({...d,hidden:false},brand,region)).map(hostFor));
        const result = [];
        for (const d of directory) {
            const host = directoryHost(d.site);
            if (!host || seen.has(host) || !matches(d,brand,region)) continue;
            seen.add(host);
            
            result.push({id:'web-' + brand + '-' + regionKey(region) + '-' + host, site:'https://' + host + '/',
                name:networks[host] || host, brand, regions:[region], network:true, autoHost:host,
                city:!d.extra ? 'Справочник ' + brand.toUpperCase() + ' · ' + region :
                    federal[host] ? 'Федеральная площадка · уточните выдачу' : region});
        }
        return result;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {basket, catalogIndex, parsePrices, quote, rank, supplierGroups, checkReason, matches, requestText, isAdmin,
            onlineHost,siteQuote,browserQuote,onlineShops,expandedSources,lookupUrl,hostFor,splitPurchase,purchaseOptions,purchaseAdvice};
        return;
    }

    const app = root.app, button = document.getElementById('qr_buy');
    if (!app || !button) return;
    const external = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
    const search = (site, sku) => external((site === 'Ozon' ? 'https://www.ozon.ru/search/?text=' :
        'https://www.teremonline.ru/search/?q=') + encodeURIComponent(sku), site);
    const emailOk = v => /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v || '');
    function feedUrl(value) {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password) throw Error('Нужна открытая ссылка HTTPS на CSV.');
        return url.href;
    }
    function website(value) {
        if (!value) return '';
        try {
            const u = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
            if (u.hostname.includes('.') && !u.username && !u.password && !/\s|:\/\//.test(u.pathname)) return u.href;
        } catch {   }
        return '';
    }
    const brandOf = () => app.state.brandMode === 'rommer' ? 'rommer' : 'stout';
    const currentRows = () => basket(app.currentEquipmentList, catalog.insulated_pipes);
    const owner = () => String(app.state.tgUser?.id || '');
    const allowed = () => isAdmin(app) && !app.freeQuoteMode?.() && app.lastEqSum > 0;
    let active;
    function sync() {
        button.hidden = !allowed();
        if (active && !active.valid()) active.dialog.close();
    }
    new MutationObserver(sync).observe(document.getElementById('doc_summary'), {childList:true});
    sync();

    function catalogOffers() {
        
        const roots = [catalog, titanRads, steelRads, spaceRuRads, spaceRu350Rads, titanSideRads,
            titanSide350Rads, titanSide200Rads, aluminumRads, aluminum350Rads, rommerProfiAlRads,
            rommerOptimaBmRads, rommerProfiBmRads, rommerPlusBmRads, rommerPlusAlRads, rommerPlusAl200Rads,
            rommerPlusBm200Rads, vegaBmRads, alphaBmRads, titanBottom350Rads, titanGraphiteRads,
            vega500AlRads, oscarRads, sebinoRads, anteprimaRads, tonaleRads, tubeQuadroRads, tubeRoundRads,
            rommerRstRads, radValves, radValvesDesign, radManualValves, hValvesExtra, radKitsExtra,
            radAccessories, towelWarmersElectric];
        return catalogIndex(roots, app._distPriceBackup);
    }

    button.onclick = async () => {
        if (!allowed() || active) return;
        const id = owner(), brand = brandOf(), rows = currentRows(), calc = app.state.calc_id;
        if (!rows.length) return app.alert('В смете нет оборудования для закупки.');
        const snapshot = JSON.stringify(rows);
        const dialog = document.createElement('dialog');
        const valid = () => allowed() && owner() === id && brandOf() === brand &&
            app.state.calc_id === calc && JSON.stringify(currentRows()) === snapshot;
        const ready = () => dialog.open && valid();
        active = {dialog, valid};
        dialog.className = 'qr-dialog buy no-print';
        dialog.setAttribute('aria-labelledby','buy-title');
        dialog.setAttribute('data-html2canvas-ignore','true');
        dialog.innerHTML = `<header><div><small>Администратор · ${brand.toUpperCase()} · ${rows.length} поз.</small>
            <h2 id="buy-title">Где купить</h2></div><button type="button" class="qr-x" aria-label="Закрыть">×</button></header>
            <div class="qr-body">Проверяем доступ…</div>`;
        const body = dialog.querySelector('.qr-body');
        dialog.querySelector('.qr-x').onclick = () => dialog.close();
        document.body.append(dialog);
        dialog.showModal();
        const timer = setInterval(sync, 1500);
        dialog.onclose = () => {clearInterval(timer); dialog.remove(); active = null;};
        dialog.addEventListener('click', e => { if (!ready()) { e.preventDefault(); dialog.close(); } }, true);
        let db;
        try {
            db = supabaseClient;
            const {data, error} = await db.rpc('is_admin');
            if (error || data !== true) throw Error();
        } catch {
            body.textContent = 'Не удалось подтвердить права администратора. Проверьте подключение и вход в аккаунт.';
            return;
        }
        if (!ready()) return;
        
        
        async function supplierRequest(payload) {
            const {data} = await db.auth.getSession();
            if (!data?.session?.access_token || !ready()) return {error:true};
            const result = await fetch('https://proxy.heatcalc.ru/supplier_compare.php', {
                method:'POST', credentials:'omit', cache:'no-store', redirect:'error',
                headers:{'Content-Type':'application/json',Authorization:'Bearer ' + data.session.access_token},
                body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)
            });
            return result.ok ? {data:await result.json()} : {error:true};
        }
        const storage = 'hc_buy_v1_' + id;
        let edits;
        try { edits = JSON.parse(localStorage.getItem(storage) || '{}'); }
        catch { body.textContent = 'Не удалось прочитать локальный список поставщиков.'; return; }
        const profile = app._currentUserRow || {};
        let region = String(app.state.tgUser.region || profile.region ||
            (typeof CITY_REGION_MAP !== 'undefined' && CITY_REGION_MAP[norm(app.state.selectedCity?.name)]) || '').trim();
        const index = catalogOffers(), checked = new Set();
        let sort = 'price', full = false, page = 'compare', warning = '', remote = [], directory = [];
        const official = brand === 'rommer' ? 'https://www.rommer.ru/contacts/' : 'https://www.stout.ru/distributors/';
        const reference = {id:'terem', name:'Терем Онлайн', site:'https://www.teremonline.ru/', regions:[], brand:'both'};
        const keys = Object.keys(DIST_PRICES);
        const label = v => v === 'both' ? 'Оба бренда' : v.toUpperCase();
        const local = d => edits[d.id] || d;
        const choose = (v, text, value) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(text)}</option>`;
        const action = (act, text, key = '', cls = '') => `<button type="button" data-do="${act}" data-key="${esc(key)}" class="${cls}">${esc(text)}</button>`;
        const back = () => action('compare', '← К сравнению');
        const link = d => website(d.site) ? external(website(d.site),'Сайт') : '';
        const savedSellers = () => {
            const all = new Map(remote.map(d => [d.id,d]));
            for (const d of Object.values(edits)) if (d.id !== 'terem') all.set(d.id,d);
            return [...all.values()];
        };
        const sellers = () => {
            const saved = savedSellers();
            return saved.concat(onlineShops(expandedSources(directory,brand,region),saved,brand,region));
        };
        const scanState = new Map(), live = new Map(), byCode = new Map(rows.map(r => [r.sku,r]));
        const priority = sku => !fresh(index.get(sku)?.date) ? 0 : index.get(sku)?.stock == null ? 1 : 2;
        const codes = rows.filter(r => !r.ambiguous && (index.has(r.sku) || /^[SR][A-Z]{2}-\d{4,5}-\d{5,8}$/.test(r.sku)) &&
            /^(?=[A-ZА-ЯЁ0-9-]{5,32}$)(?=.*[0-9])[A-ZА-ЯЁ0-9]+(?:-[A-ZА-ЯЁ0-9]+)*$/.test(r.sku)).map(r => r.sku)
            .sort((a,b) => priority(a)-priority(b) || byCode.get(b).calc-byCode.get(a).calc);
        let run = null, progress = '';
        const browserPrices=new Map();
        let session=null, browserStatus='', renderLookup;
        const supportsBrowser = host => host==='lunda.ru' || host==='www.ozon.ru';
        function browserAction(host,count) {
            if (!supportsBrowser(host) || !region || !count) return '';
            return session ? action('browser-stop','Остановить проверку в браузере') :
                action('browser-scan','Проверить в браузере · '+Math.min(count,150),host);
        }
        function browserPrice(host,sku) {
            const item=browserPrices.get(host)?.[sku];
            return item && Date.now()-item.at<1800000 ? item : null;
        }
        function browserUpdate(message) {
            browserStatus=message;
            const el=body.querySelector('#buy-browser-status');
            if(el) el.textContent=message;
        }
        function stopBrowser(reason='Проверка остановлена') {
            if (!session) return;
            const job=session;
            session=null;
            clearTimeout(job.timeout);
            root.removeEventListener('hc:prices',job.receive);
            root.dispatchEvent(new CustomEvent('hc:catalog',{detail:{id:job.id,stop:true}}));
            browserUpdate(reason+' · '+job.done+' из '+job.codes.length+' · найдено цен '+job.hits);
            if (ready() && page==='compare') compare();
            if (ready() && page==='lookup') renderLookup();
        }
        function startBrowser(host) {
            if (session || !supportsBrowser(host) || !region || !codes.length) return;
            const filter=page==='lookup' ? norm(body.querySelector('#buy-query').value) : '';
            const selected=codes.filter(s=>!filter || norm(s+' '+byCode.get(s).name).includes(filter)).slice(0,150);
            if (!selected.length) return;
            const job=session={id:crypto.randomUUID(),host,codes:selected,done:0,hits:0};
            const hints={
                done:'Проверка завершена', city:'Укажите город «'+region+'» в открытой вкладке магазина и повторите проверку',
                paused:'Проверка приостановлена при переходе в магазин. Вернитесь к сравнению и запустите её снова',
                timeout:'Магазин не показал данные. Проверьте город и доступность страницы',
                blocked:'Магазин ограничил доступ. Проверьте страницу вручную', busy:'Уже идёт проверка в другой вкладке',
                invalid:'Проверьте регион и артикулы', stopped:'Вкладка закрыта или соединение прервано'
            };
            const watchdog=()=>{clearTimeout(job.timeout);job.timeout=setTimeout(()=>stopBrowser(hints.timeout),110000);};
            const report=()=>browserUpdate(networks[host]+' · проверка в браузере · '+job.done+' из '+selected.length+' · найдено цен '+job.hits);
            job.receive=e=>{
                const data=e.detail;
                if(session!==job || data?.id!==job.id) return;
                if(!ready()) return stopBrowser();
                if(data.end) return stopBrowser(networks[host]+' · '+(hints[data.end]||hints.stopped));
                if(data.started) {watchdog();report();return;}
                if(data.sku!==selected[job.done] || job.done>=selected.length) return;
                watchdog();
                const result=browserQuote(data.item,byCode.get(data.sku),host);
                if(!browserPrices.has(host)) browserPrices.set(host,Object.create(null));
                const cache=browserPrices.get(host);
                delete cache[data.sku];
                if(result) { cache[data.sku]={...result,at:Date.now()}; job.hits++; }
                job.done++;
                report();
                if(page==='lookup') renderLookup();
                else if(page==='compare' && !body.querySelector('details[open]') && !body.contains(document.activeElement)) compare();
            };
            root.addEventListener('hc:prices',job.receive);
            job.timeout=setTimeout(()=>stopBrowser('Нужно включить расширение «HeatCalc · Цены в браузере» и обновить страницу'),1800);
            root.dispatchEvent(new CustomEvent('hc:catalog',{detail:{id:job.id,host,codes:selected,region:regionKey(region)}}));
            if(page==='lookup') renderLookup();
            else compare();
        }
        dialog.addEventListener('close',()=>stopBrowser(),{once:true});
        function updateProgress(text) {
            progress = text;
            const el = body.querySelector('#buy-progress');
            if (el) el.textContent = text;
        }
        async function refresh(discover) {
            if (run || !ready() || !region || !codes.length) return;
            const token = run = {};
            scanState.clear();
            live.clear();
            const current = () => ready() && run === token;
            const errors = [];
            let done = 0, hits = 0;
            try {
                if (discover && !directory.length) {
                    updateProgress('Проверяем справочник ' + label(brand) + '…');
                    const {data,error} = await supplierRequest({brand});
                    if (!current()) return;
                    if (error || !Array.isArray(data?.shops)) errors.push('справочник ' + label(brand));
                    else directory = data.shops;
                }
                const hosts = [...new Set(sellers().filter(d => matches(d,brand,region))
                    .map(hostFor).filter(Boolean))].sort((a,b) =>
                        Number(['santehprofi.spb.ru','santehmaster.ru','termonline.ru'].includes(a)) -
                        Number(['santehprofi.spb.ru','santehmaster.ru','termonline.ru'].includes(b)));
                hosts.unshift(TEREM);
                hosts.forEach(h => scanState.set(h,'waiting'));
                const report = () => updateProgress(`Проверено ${done} из ${hosts.length * codes.length} · найдено цен ${hits}`);
                report();
                if (page === 'compare') compare();
                async function scan(host) {
                    if (!current()) return;
                    const dataBySku = Object.create(null);
                    live.set(host,dataBySku);
                    let offset = 0, failures = 0;
                    try {
                        while (current() && offset < codes.length) {
                            const batch = codes.slice(offset,offset+150);
                            const {data,error} = await supplierRequest({action:'prices',host,codes:batch}).catch(()=>({error:true}));
                            if (!current()) return;
                            if (error || !Number.isInteger(data?.processed) || data.processed < 0 || (!data.processed && !data.manual) ||
                                data.processed > batch.length || !data.items) {
                                if (++failures === 1) {
                                    await new Promise(resolve => setTimeout(resolve,1500));
                                    continue;
                                }
                                if (!errors.includes(host)) errors.push(host);
                                if (failures >= 3) {scanState.set(host,'error'); return;}
                                offset++;
                                continue;
                            }
                            failures = 0;
                            for (const sku of batch.slice(0,data.processed)) {
                                const row = byCode.get(sku);
                                const result = siteQuote(data.items[sku],row.unit,host,row.q,row.name);
                                if (result) {dataBySku[sku] = result; hits++;}
                            }
                            done += data.processed;
                            offset += data.processed;
                            if (data.manual) {scanState.set(host,'blocked'); return;}
                            report();
                            if (page === 'compare' && !body.querySelector('details[open]') &&
                                !body.contains(document.activeElement)) compare();
                        }
                        if (current()) scanState.set(host,errors.includes(host) ? 'error' : 'done');
                    } catch {
                        if (current()) {
                            scanState.set(host,'error');
                            if (!errors.includes(host)) errors.push(host);
                        }
                    }
                }
                
                const queue = hosts.slice();
                async function worker() {
                    while (current() && queue.length) await scan(queue.shift());
                }
                await Promise.all([worker(),worker(),worker()]);
                const blocked = [...scanState.values()].filter(s => s === 'blocked').length;
                if (current()) updateProgress(`Проверено ${done} из ${hosts.length * codes.length} · найдено цен ${hits}` +
                    (blocked ? ' · автопроверка ограничена на сайтах — ' + blocked : '') +
                    (errors.length ? '. Ошибки проверки — ' + errors.join(', ') : ''));
            } catch {
                if (current()) updateProgress('Не удалось получить данные магазинов. Повторите проверку позже.');
            } finally {
                if (current()) {
                    run = null;
                    if (page === 'compare') compare();
                }
            }
        }
        function save(key, value) {
            if (!ready()) return false;
            const next = {...edits, [key]:value};
            if (!value) delete next[key];
            try { localStorage.setItem(storage, JSON.stringify(next)); }
            catch { root.alert('Не удалось сохранить. Проверьте свободное место и доступ к хранилищу браузера.'); return false; }
            edits = next;
            return true;
        }

        function offer(d) {
            const ref = d.id === 'terem';
            const host = ref ? TEREM : hostFor(d);
            const key = d.priceKey && keys.includes(d.priceKey) && d.priceKey;
            const list = key && app.distPriceData(key), overrides = list && app.distOverrides(key);
            const q = quote(rows, sku => {
                const manual = d.items && Object.hasOwn(d.items, sku);
                if (manual && fresh(d.date)) return {...d.items[sku], date:d.date};
                const checked=browserPrice(host,sku);
                if (checked) return checked;
                if (live.get(host)?.[sku]) return live.get(host)[sku];
                if (manual) return {...d.items[sku], date:d.date};
                if (ref) return index.get(sku);
                if (list) return {price:app.distEffectivePrice(list.items, overrides, sku), date:list.date};
            });
            return {...d, ...q, host};
        }

        const rowLabel = r => `<div><b>${esc(r.name)}</b><small>${esc(r.sku || 'Без артикула')} · ${esc(quantity(r))}</small></div>`;
        function detail(r, ref) {
            const status = r.ambiguous ? 'Сверьте единицы' : r.shortage == null ? 'Наличие неизвестно' :
                !r.shortage ? 'В наличии' : !r.stock ? 'Нет / под заказ' :
                'Не хватает ' + fmt(r.shortage) + ' ' + r.unit + ' · ' + rub(r.missingCost);
            return `<div class="buy-line">${rowLabel(r)}
                <div>${r.review ? 'На сайте ' + rub(r.review) + ' · вне суммы' :
                    r.price == null ? 'Нет цены' : rub(r.price) + ' × ' + fmt(r.orderQty) + ' = <b>' + rub(r.total) + '</b>'}
                ${r.source ? '<small>' + (Number.isFinite(r.stock) && r.stock > 0 ? 'Остаток ' + fmt(r.stock) + ' ' + esc(r.unit) + ' · ' : '') +
                    esc(r.note || 'Данные сайта') + '</small>' : ''}
                <small>В смете ${rub(r.calc)} · ${esc(status)}${r.date ? ' · ' + esc(r.date) : ''}</small></div>
                ${r.source ? external(r.source,'Карточка') : ref && r.sku ? search('Терем', r.sku) : ''}</div>`;
        }
        function pendingCard(d) {
            const state = d.lines.some(r=>r.source) ? 'done' : scanState.get(d.host);
            const reason = checkReason(d,state === 'waiting' && !run ? 'stopped' : state);
            const found = d.lines.filter(r => r.price != null || r.review || r.stock != null);
            return `<article class="buy-card" data-shop="${esc(d.id)}">
                <div class="buy-flex"><strong>${esc(d.name)}</strong><small>${esc(reason)}</small></div>
                ${found.length ? `<details data-list="${sections.push({subset:found,ref:false})-1}"><summary>Данные для сверки · ${found.length} из ${rows.length}</summary></details>` : ''}
                <div class="buy-actions">${d.host ? action('lookup','По артикулам',d.host) : ''}${browserAction(d.host,codes.length)}
                ${action('request','Запросить счёт',d.id)}${action('edit','Изменить',d.id)}${link(d)}
                ${d.network && !edits[d.id] ? action('hide','Скрыть',d.id) : ''}</div></article>`;
        }
        function card(d, ref, winners) {
            const date = d.lines.map(r => r.date).filter(Boolean).sort()[0];
            const count = rows.length;
            const complete = ref ? d.complete : d.whole;
            const amount = ref ? d.total : d.readyTotal;
            const available = ref ? d.available : d.ready.length;
            const delta = !ref && baseline.comparable && d.whole ? money(d.total - baseline.total) : null;
            const saving = complete ? money(sum(rows,'calc') - d.total) : null;
            const badge = d.whole && amount === winners.price ? 'Лучшая цена' : '';
            const stockBadge = available && available === winners.stock ? 'Максимум в наличии' : '';
            
            const breakdown = (name, subset) => subset.length ?
                `<details data-list="${sections.push({subset,ref}) - 1}"><summary>${esc(name)}</summary></details>` : '';
            return `<article class="buy-card ${ref ? 'buy-ref' : ''}" data-shop="${esc(d.id)}">
                <div class="buy-flex"><div><strong>${esc(d.name)}</strong>
                    ${[badge,stockBadge].filter(Boolean).map(b => '<em>' + b + '</em>').join('')}
                    <small>${ref ? 'Ориентир по артикулам' : esc(d.city || d.regions.join(', '))}
                    ${Object.keys(d.items || {}).length ? ' · с ручным прайсом' : ''}
                    ${d.host ? ' · с сайта ' + d.lines.filter(r => r.source && !r.review).length + ' из ' + count : ''}
                    ${scanState.get(d.host) === 'blocked' && !browserPrices.has(d.host) ? ' · проверена только часть сайта' : ''}
                    ${date ? ' · самая ранняя цена от ' + esc(date) : ''}${d.stale ? ' · цены требуют проверки' : ''}</small></div>
                    <div class="buy-total">${amount == null ? 'По запросу' : rub(amount)}
                    <small>${complete ? 'Вся смета' : ref ? 'Часть сметы · цены ' + d.priced + ' из ' + count : 'К покупке · ' + available + ' из ' + count}
                    ${delta == null ? '' : ' · ' + (delta > 0 ? '+' : '') + rub(delta) + ' к Терему'}</small>
                    ${saving == null ? '' : '<small>' + (saving === 0 ? 'Как в смете' :
                        (saving > 0 ? 'Дешевле сметы на ' : 'Дороже сметы на ') + rub(Math.abs(saving))) + '</small>'}</div></div>
                <div class="buy-stock"><span style="width:${100*available/count}%"></span></div>
                <b>${available === count ? 'Все позиции в наличии' : 'В наличии ' + available + ' из ' + count}</b>
                ${!ref && d.cheaper.length ? breakdown('Дешевле Терема · ' + d.cheaper.length + ' поз. · экономия ' + rub(d.goodsSaving) + ' без поездок и доставки',d.cheaper) : ''}
                ${!ref && !complete ? breakdown('Можно купить · ' + available + ' поз.',d.ready) : ''}
                ${breakdown('Нет / не хватает · ' + d.missing.length + (d.missingCost == null ? ' · стоимость неизвестна' : ' на ' + rub(d.missingCost)), d.missing)}
                ${breakdown('Уточнить наличие · ' + d.unknown, d.lines.filter(r => r.shortage == null))}
                ${breakdown('Сверить единицы продажи', d.lines.filter(r => r.review))}
                ${ref ? breakdown('Без прямой проверки на сайте · каталог или ручной прайс', d.lines.filter(r => !r.source && r.price != null)) : ''}
                ${breakdown('Все позиции и цены', d.lines)}
                <div class="buy-actions">${action('request','Запросить счёт',d.id,'qr-primary')}
                ${action('edit',ref ? 'Обновить прайс' : 'Изменить',d.id)}${link(d)}
                ${!ref && d.host ? action('lookup','По артикулам',d.host) : ''}
                ${d.network && !edits[d.id] ? action('hide','Скрыть',d.id) : ''}</div></article>`;
        }

        let plan, estimate = false, chosen = null, delivery = false;
        const transport = new Map();
        const feeKey = () => JSON.stringify([regionKey(region),delivery]);
        const charges = () => transport.get(feeKey()) || new Map();
        function transportForm() {
            page = 'transport';
            const shops = [baseline,...sellers().filter(d=>matches(d,brand,region))];
            body.innerHTML = `${back()}<h3>${delivery ? 'Доставка' : 'Расходы на самовывоз'} · ${esc(region)}</h3>
                <p>${delivery ? 'Введите полную стоимость доставки от каждого магазина. Укажите 0 для бесплатной доставки. Магазины без тарифа не участвуют.' :
                    'Укажите расходы на одну поездку к каждому поставщику, включая обратный путь. Для бесплатного самовывоза оставьте поле пустым.'}</p>
                <p>Одна сумма на магазин за весь заказ, в рублях. Расходы действуют в этом окне для выбранного региона.</p>
                <form class="buy-form">
                ${shops.map((s,i)=>`<label>${esc(s.name)}
                    <input type="number" step="0.01" min="0" max="10000000" name="fee${i}" placeholder="${delivery ? 'Нет тарифа' : '0'}"
                        value="${charges().get(s.id) ?? ''}"></label>`).join('')}
                <button type="submit" class="qr-primary buy-wide">Пересчитать закупку</button></form>`;
            body.querySelector('form').onsubmit = e => {
                e.preventDefault();
                if (!ready()) return;
                const rates = new Map();
                shops.forEach((s,i)=>{
                    const field=e.target.elements.namedItem('fee'+i);
                    if (field.value !== '') rates.set(s.id,field.valueAsNumber);
                });
                transport.set(feeKey(),rates);
                chosen=null;
                compare();
                body.querySelector('.buy-plan').scrollIntoView({block:'start'});
            };
        }
        function difference(value) {
            if (value == null) return 'Нет сопоставимой цены';
            if (!value) return 'Как у Терема';
            return (value > 0 ? 'Экономия ' : 'Дороже на ') + rub(Math.abs(value));
        }
        function planCard(all) {
            const result=purchaseOptions(baseline,all,estimate,charges(),delivery);
            const {options,refTotal,refFee,count,pending} = result;
            const advice=purchaseAdvice(result,!!run || !!session);
            const selected=options[chosen] || advice.preferred;
            const unlimited=chosen==='all' || !selected;
            const mode=delivery ? 'Доставка' : 'Самовывоз';
            const expense=delivery ? 'Доставка' : 'Поездки';
            plan=unlimited ? splitPurchase(baseline,all,estimate) : {groups:selected.groups,pending};
            const saving=unlimited ? plan.saving : selected.saving;
            const base=unlimited ? plan.refTotal : refTotal;
            const rate = base ? Math.abs(saving) / base * 100 : 0;
            const percent = rate ? ' · ' + (rate < 0.001 ? 'менее 0,001' : fmt(rate)) + '%' : '';
            const unknown=unlimited ? plan.checkStock : selected.unknown;
            const outdated=unlimited ? plan.outdated : result.outdated;
            return `<article class="buy-card buy-plan" data-shop="split">
                <div class="buy-flex"><strong>Сборная закупка</strong>
                    <select id="buy-mode" aria-label="Получение заказа">
                    ${choose('pickup','Самовывоз',delivery?'':'pickup')+choose('delivery','Доставка',delivery?'delivery':'')}</select>
                    ${action('transport',delivery ? 'Тарифы доставки' : 'Расходы на поездки')}</div>
                <label class="buy-estimate"><input id="buy-estimate" type="checkbox" ${estimate ? 'checked' : ''}>
                    Предварительно учесть неизвестное наличие у проверенных поставщиков и Терема, а также старые цены Терема</label>
                <p>${run ? 'Поиск продолжается. ' : ''}Сравниваем ${count} из ${rows.length} поз. на одинаковое количество. ${pending.length ?
                    'Вне сравнения · ' + pending.length + ' поз. без подходящих предложений или цены Терема.' : 'Вся смета.'}</p>
                ${count ? `<div class="buy-reference">Терем Онлайн · ${refTotal == null ? 'укажите доставку' : rub(refTotal)}
                    <small>Товары ${rub(result.goods)} · ${expense} ${rub(refFee)}</small></div>` : ''}
                ${result.unknownFees ? '<p class="buy-note">Без тарифа доставки · '+result.unknownFees+' магазинов. Укажите стоимость, чтобы включить их в расчёт.</p>' : ''}
                <p>Рекомендуем разделить заказ, если экономия с учётом расходов на получение составляет не менее ${rub(minSplitRub)} и не менее ${minSplitPercent}% от итога Терема.${advice.minimum && !pending.length ? ' Порог для этой сметы — '+rub(advice.minimum)+'.' : ''}</p>
                ${advice.below ? '<p><strong>' + (advice.recommended ? 'Рекомендуем одного поставщика.' :
                    'Экономия ниже порога для разделения заказа.') + '</strong> ' +
                    (advice.cheapest.saving > 0 ? 'Максимальная экономия при разделении заказа — '+rub(advice.cheapest.saving)+'.' :
                    'Разделение заказа не даёт экономии относительно Терема.') + '</p>' : ''}
                <div class="buy-choices">${options.map((p,i)=>{
                    const title=(i+1)+(i ? ' поставщика' : ' поставщик');
                    return p ? `<button type="button" class="buy-choice" aria-pressed="${!unlimited && selected===p}" data-do="scenario" data-key="${i}">
                        <span>${title}</span><b>${rub(p.total)}</b>
                        <small class="${p.saving>0?'buy-saving':''}">${difference(p.saving)}</small>
                        <small>${expense} ${rub(p.fee)}</small>
                        ${p===advice.recommended ? '<span class="buy-cheapest">Рекомендуем</span>' : ''}
                        </button>` : `<button class="buy-choice" type="button" disabled><span>${title}</span><small>Нет варианта на этот набор</small></button>`;
                }).join('')}</div>
                <p>${delivery ? 'Тариф начисляется один раз на магазин. Проверьте сумму для выбранного состава заказа.' :
                    'Доставка 0 ₽. Расходы на поездки учитываются один раз на магазин, по умолчанию 0 ₽.'}
                    Терем входит в число поставщиков. Каждый артикул берём целиком в одном месте.</p>
                <div class="buy-actions">${action('scenario','Автовыбор','auto')}${action('scenario','Без лимита · только товары','all')}</div>
                <div class="buy-balance ${saving>0?'buy-positive':''}">
                    <div class="buy-flex"><b>${unlimited ? 'Только товары' : mode} · ${rub(unlimited ? plan.purchase : selected.total)}</b>
                        <b>${difference(saving)}${percent}</b></div>
                    ${unlimited ? '<small>Без расходов на получение. Подобрано '+plan.count+' из '+rows.length+' поз. Сравнили '+plan.compared+' поз. · Терем '+rub(plan.refTotal)+' → '+rub(plan.total)+'</small>' :
                        '<small>Товары '+rub(selected.goods)+' · '+expense+' '+rub(selected.fee)+' · '+count+' из '+rows.length+' поз.</small>'}
                </div>
                ${unknown || outdated ? '<p class="buy-note">Предварительная оценка. Уточнить наличие · '+unknown+' поз. Устаревшие цены Терема · '+outdated+' поз.</p>' : ''}
                ${plan.groups.map(({shop,lines,total,saving,fee},i) =>
                    `<details data-part="${i}"><summary>${esc(shop.name)} · ${lines.length} поз. · ${rub(money(total+(fee||0)))}
                        <small>${unlimited?'':'Товары '+rub(total)+' · '+expense+' '+rub(fee)+' · '}По товарам — ${difference(saving)}</small></summary></details>`).join('')}
                ${plan.pending.length ? '<details data-part="pending"><summary>Вне расчёта · '+plan.pending.length+
                    '</summary><p>Проверьте цены и наличие. Ниже данные Терема для сверки.</p></details>' : ''}
            </article>`;
        }


        let baseline;
        const sections = [];
        body.addEventListener('toggle', e => {
            const el = e.target;
            if (!el.open || !body.contains(el)) return;
            if (el.hasAttribute('data-part')) {
                const part = el.dataset.part;
                el.removeAttribute('data-part');
                if (part === 'pending') {
                    el.insertAdjacentHTML('beforeend', plan.pending.map(r => detail(r,true)).join(''));
                    return;
                }
                const {shop,lines} = plan.groups[part];
                el.insertAdjacentHTML('beforeend', lines.map(r => detail(r,shop.id === 'terem') +
                    '<small class="buy-diff">' + (r.refTotal == null ? 'Нет свежей цены Терема' :
                    'Терем ' + rub(r.refTotal) + (r.refOld ? ' (проверить цену)' : '') + ' · ' + difference(r.saving)) +
                    '</small>').join('') + '<div class="buy-actions">' +
                    action('part-request','Запросить счёт на эти позиции',part,'qr-primary') + link(shop) + '</div>');
                return;
            }
            if (!el.hasAttribute('data-list')) return;
            const {subset,ref} = sections[el.dataset.list];
            el.removeAttribute('data-list');
            el.insertAdjacentHTML('beforeend', subset.map(r => detail(r, ref) + (r.saving > 0 ? '<small class="buy-diff">Экономия ' + rub(r.saving) + '</small>' : '')).join(''));
        },true);
        function compare() {
            const scroll = body.scrollTop;
            const open = [...body.querySelectorAll('details[open]')].map(el =>
                [el.closest('article').dataset.shop,el.querySelector('summary').textContent.split(' · ')[0]]);
            page = 'compare';
            sections.length = 0;
            baseline = offer(local(reference));
            const all = sellers().filter(d => matches(d,brand,region)).map(offer);
            const {verified,pending,list,winners} = supplierGroups(all,sort,full,baseline);
            const regions = new Set([region, ...sellers().flatMap(d => d.regions), ...directory.flatMap(d => d.regions)]);
            body.innerHTML = `<div class="buy-flex"><label>Регион монтажника
                <input id="buy-region" list="buy-regions" value="${esc(region)}" placeholder="Укажите регион">
                <datalist id="buy-regions">${[...regions].sort().map(v => choose(v,v)).join('')}</datalist></label>
                <div class="buy-total">${rub(sum(rows,'calc'))}<small>Оборудование в смете</small></div></div>
                <div class="buy-actions">${action('manage','Поставщики') + action('new','+ Добавить') + action('lookup','Магазины и маркетплейсы','lunda.ru') + action('ozon','Поиск на Ozon')}
                ${external(official,'Где купить ' + label(brand))}</div>
                <div class="buy-actions">${run ? action('stop','Остановить поиск') :
                    region && codes.length ? action('refresh','Найти цены на сайтах','','qr-primary') : ''}
                    <small role="status" id="buy-progress">${esc(progress)}</small></div>
                <p>${!codes.length ? 'В смете нет поддерживаемых артикулов.' :
                    'Автопоиск по артикулу, кэш до 30 минут. Сайты сетей могут не указывать количество. Перед самовывозом уточните остаток в филиале. Свежие ручные цены имеют приоритет.'}</p>
                <div class="buy-actions"><small role="status" id="buy-browser-status">${esc(browserStatus)}</small>
                    ${session ? action('browser-stop','Остановить проверку в браузере') : ''}</div>
                ${warning ? '<p class="buy-note">' + esc(warning) + '</p>' : ''}
                ${card(baseline, true, {})}
                ${planCard(verified)}
                <div class="buy-flex"><h3>Проверенные поставщики · ${full ? list.length + ' из ' : ''}${verified.length}</h3>
                <select id="buy-sort" aria-label="Сортировка">${choose('price','Сначала дешевле',sort) + choose('stock','Больше в наличии',sort)}</select>
                <label><input id="buy-full" type="checkbox" ${full ? 'checked' : ''}> Всё в наличии</label></div>
                <p>В сумме магазина учтены позиции со свежей ценой и наличием. Лучшую цену выбираем только для всей сметы без доставки. Для неполных смет в режиме «Сначала дешевле» выше магазины с большей экономией на выгодных позициях относительно Терема. Расходы на получение учитываются в сборной закупке.</p>
                ${list.map(d => card(d,false,winners)).join('') || '<p class="buy-note">' +
                    (!region ? 'Укажите регион монтажника.' : run ? 'Поиск продолжается.' : full ? 'Нет поставщиков со всей сметой в наличии.' :
                        'Пока нет предложений с подтверждёнными ценой и наличием.') + '</p>'}
                ${pending.length ? `<h3>Требуют проверки · ${pending.length}</h3>
                    <p>Эти магазины не участвуют в рейтинге и расчёте экономии. Как только найдётся цена и наличие хотя бы для одной позиции в нужном количестве, магазин перейдёт в проверенные.</p>
                    ${pending.map(pendingCard).join('')}` : ''}`;
            body.querySelector('#buy-region').onchange = e => {
                stopBrowser(); browserPrices.clear(); browserStatus=''; run = null; progress = ''; live.clear(); scanState.clear(); region = e.target.value.trim(); chosen=null; compare();
                if (region) refresh(true);
            };
            body.querySelector('#buy-sort').onchange = e => {sort = e.target.value; compare();};
            body.querySelector('#buy-full').onchange = e => {full = e.target.checked; compare();};
            body.querySelector('#buy-estimate').onchange = e => {estimate = e.target.checked; chosen=null; compare();};
            body.querySelector('#buy-mode').onchange = e => {
                delivery=e.target.value==='delivery';
                chosen=null;
                if (delivery && !transport.has(feeKey())) {transportForm();body.scrollTop=0;}
                else compare();
            };
            for (const el of body.querySelectorAll('details')) {
                if (open.some(([key,title]) => key === el.closest('article').dataset.shop &&
                    el.querySelector('summary').textContent.split(' · ')[0] === title)) el.open = true;
            }
            body.scrollTop = scroll;
        }

        function manage(message = '') {
            page = 'manage';
            const shops = directory.filter(d => matches(d,brand,region) && !edits[d.id])
                .sort((a,b) => Number(!!onlineHost(b.site)) - Number(!!onlineHost(a.site)));
            const existing = savedSellers().sort((a,b) => Number(matches(b,brand,region)) - Number(matches(a,brand,region)));
            body.innerHTML = `<div class="buy-actions">${back()} ${action('new','+ Добавить вручную')}</div>
                <h3>Мои поставщики</h3>
                <p>В поиск включены сайты из официального списка региона, федеральные сети и маркетплейсы. Филиалы с общим каталогом считаются одним поставщиком. Если автоматическая проверка недоступна, откройте поиск по артикулам.</p>
                <p>Карточки из базы без привязки к бренду видны в обоих режимах. Ваши правки и прайсы хранятся только в этом браузере для вашей учётной записи.</p>
                ${existing.map(d => `<div class="buy-line"><div><b>${esc(d.name)}</b><small>${d.hidden ? 'Скрыт · ' : ''}${label(d.brand)} · ${esc(d.regions.join(', ') || 'Регион не указан')}</small></div>
                    ${action('edit','Изменить',d.id)}
                    ${edits[d.id] ? action('remove',remote.some(r => r.id === d.id) ? 'Сбросить' : 'Удалить',d.id) : action('hide','Скрыть',d.id)}</div>`).join('') || '<p>Пока нет поставщиков.</p>'}
                <h3>Где купить ${label(brand)} · ${esc(region || 'укажите регион в сравнении')}</h3>
                <div class="buy-actions">${action('load','Загрузить точки продаж')} ${external(official,'Официальный справочник')}</div>
                <p role="status">${esc(message || (directory.length ? 'Доступно точек в регионе — ' + shops.length : 'Выберите точку и добавьте её в рейтинг. Цены и остатки в справочнике отсутствуют.'))}</p>
                ${shops.map(d => `<div class="buy-line"><div><b>${esc(d.name)}</b><small>${esc(d.city)}${directoryHost(d.site) ? ' · поиск по артикулу' : ''}</small></div>
                    ${link(d)}${action('edit','Добавить', d.id)}</div>`).join('')}`;
        }

        function edit(d) {
            const previous = page;
            page = 'edit';
            const ref = d.id === 'terem';
            const prices = Object.entries(d.items || {}).map(([sku,o]) =>
                [sku, o.price ?? '', o.stock === true ? 'да' : o.stock ?? ''].join(';')).join('\n');
            const input = (name,title,value,type = 'text') => `<label>${title}<input type="${type}" name="${name}" value="${esc(value)}"></label>`;
            body.innerHTML = `<h3>${esc(d.name || 'Новый поставщик')}</h3><form class="buy-form">
                ${ref ? '<p>Свежие ручные цены заменят ориентир Терема. Для остальных позиций проверим сайт, при отсутствии ответа используем каталог с исходной датой.</p>' :
                `${input('company','Название',d.name)}${input('regions','Регионы через запятую',d.regions.join(', '))}
                <label>Показывать в режиме<select name="brand">${['stout','rommer','both'].map(v => choose(v,label(v),d.brand)).join('')}</select></label>
                ${input('site','Сайт', d.site)}
                <label>Базовый прайс<select name="priceKey">${choose('','Без базового прайса',d.priceKey)}
                ${keys.map(k => choose(k,DIST_PRICES[k].title,d.priceKey)).join('')}</select></label>
                <label><input name="hidden" type="checkbox" ${d.hidden ? 'checked' : ''}> Скрыть из рейтинга</label>`}
                ${input('email','Почта для запроса счёта', emailOk(d.email) ? d.email : '', 'email')}
                ${input('date','Дата цен и остатков',d.date || today(),'date')}
                <div class="buy-wide"><b>Цены и остатки</b>
                ${ref ? '' : '<p>Для подключённых сайтов и поставщиков справочника прайс можно оставить пустым.</p>'}
                ${input('feed','Открытая ссылка HTTPS на CSV поставщика',d.feed,'url')}
                ${action('feed','Загрузить по ссылке')}
                <p>Поставщик должен разрешить чтение файла с другого сайта (CORS). Проверьте дату прайса перед сохранением. По ссылке не передаётся состав сметы.</p>
                <p>Вставьте три колонки из Excel или загрузите CSV в UTF-8. Порядок — артикул, цена в ₽ за единицу, остаток. Для бухт и штанг укажите цену и остаток в метрах. Допустимы «да», «нет» или пустой остаток. Новая загрузка заменит ручной прайс.</p>
                <input type="file" accept=".csv,.tsv,.txt" aria-label="Загрузить прайс">
                <textarea name="prices" rows="6" aria-label="Прайс" placeholder="Артикул;Цена;Остаток&#10;${esc(rows.find(r => r.sku)?.sku || 'ABC')};1250,50;8">${esc(prices)}</textarea>
                <div class="buy-actions">${action('template','Шаблон по смете')}</div>
                <p role="alert"></p></div>
                <div class="buy-actions buy-wide"><button type="submit" class="qr-primary">Сохранить</button>
                ${action(previous === 'manage' ? 'manage' : 'compare','Отмена')}</div></form>`;
            const form = body.querySelector('form'), f = form.elements, error = form.querySelector('[role=alert]');
            f.date.max = today();
            const importPrices = async file => {
                if (file.size > 2000000) throw Error('Размер файла превышает 2 МБ.');
                const text = await file.text();
                if (text.includes('\uFFFD')) throw Error('Сохраните файл в UTF-8.');
                const items = parsePrices(text);
                if (!Object.keys(items).length) throw Error('В файле нет позиций.');
                f.prices.value = text;
                f.date.value = '';
                error.textContent = 'Загружено позиций — ' + Object.keys(items).length + '. Укажите дату прайса.';
            };
            const load = form.querySelector('[data-do=feed]');
            load.onclick = async e => {
                e.stopPropagation();
                if (!ready()) return;
                load.disabled = true;
                try {
                    const response = await fetch(feedUrl(f.feed.value), {credentials:'omit', cache:'no-store',
                        referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000)});
                    if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) throw Error();
                    await importPrices(await response.blob());
                } catch (err) {
                    error.textContent = 'Не удалось прочитать CSV. Проверьте адрес и разрешение CORS или выберите файл. ' + err.message;
                } finally { load.disabled = false; }
            };
            form.querySelector('[type=file]').onchange = async e => {
                const file = e.target.files[0];
                if (!file) return;
                try { await importPrices(file); } catch (err) {error.textContent = err.message;}
            };
            form.onsubmit = e => {
                e.preventDefault();
                if (!ready()) return;
                try {
                    const value = {...d, date:f.date.value, email:f.email.value.trim(), items:parsePrices(f.prices.value)};
                    value.feed = f.feed.value.trim() ? feedUrl(f.feed.value.trim()) : '';
                    if (!value.date || value.date > today()) throw Error('Проверьте дату прайса.');
                    if (value.email && !emailOk(value.email)) throw Error('Проверьте адрес почты.');
                    if (!ref) {
                        Object.assign(value, {name:f.company.value.trim(), regions:f.regions.value.split(',').map(r => r.trim()).filter(Boolean),
                            site:website(f.site.value.trim()), priceKey:f.priceKey.value, brand:f.brand.value, hidden:f.hidden.checked});
                        if (!value.name || !value.regions.length) throw Error('Заполните название и регион.');
                        if (f.site.value.trim() && !value.site) throw Error('Проверьте ссылку на сайт.');
                    }
                    if (save(d.id,value)) {
                        if (!ref && !region) region = value.regions[0];
                        run = null;
                        progress = '';
                        compare();
                        if (!ref && hostFor(value) && !value.hidden) refresh(false);
                        body.scrollTop = 0;
                    }
                } catch (err) { error.textContent = err.message; }
            };
        }

        function request(d, subset = rows) {
            page = 'request';
            const text = requestText(subset, region, !delivery);
            const email = emailOk(d.email) ? d.email : '';
            const mail = 'mailto:' + email + '?subject=' + encodeURIComponent('Запрос счёта на оборудование') + '&body=';
            const inline = mail.length + encodeURIComponent(text).length <= 1800;
            body.innerHTML = `${back()}<h3>Запрос счёта · ${esc(d.name)}</h3>
                <p>${email ? 'Получатель — ' + esc(email) : 'Укажите адрес получателя в почте или добавьте его в карточку.'}
                В запросе только регион, оборудование и количество. Проверьте получателя и отправьте письмо в почтовой программе.</p>
                <textarea rows="9" readonly aria-label="Текст запроса">${esc(text)}</textarea>
                ${inline ? '' : '<p class="buy-note">Длинная смета. Скопируйте список и вставьте в письмо перед отправкой.</p>'}
                <div class="buy-actions">${action('copy','Копировать запрос')}
                ${navigator.share ? action('share','Поделиться сметой') : ''}
                <a class="buy-mail" href="${esc(mail + (inline ? encodeURIComponent(text) : ''))}">Открыть письмо</a>${link(d)}</div>`;
        }
        function lookup(host) {
            page = 'lookup';
            const shops = new Map(sellers().filter(d => matches(d,brand,region) && hostFor(d)).map(d => [hostFor(d),d.name]));
            if (!region) for (const [key,name] of Object.entries(federal)) shops.set(key,name);
            if (!shops.has(host)) host = shops.keys().next().value;
            if (!host) return manage();
            body.innerHTML = `${back()}<h3>Поиск по артикулам · ${esc(region || 'выберите регион на сайте магазина')}</h3>
                <div class="buy-flex"><label>Магазин <select id="buy-shop">${[...shops].sort((a,b)=>a[1].localeCompare(b[1],'ru'))
                    .map(([key,name]) => choose(key,name,host)).join('')}</select></label>
                <label>Фильтр <input type="search" id="buy-query" placeholder="Артикул или название"></label></div>
                <p>Проверьте город, самовывоз, фасовку и остаток. Если карточка не найдена, ссылка ведёт на поиск в магазине или в Яндексе по этому сайту. Результаты поиска вручную не меняют итог.</p>
                <div class="buy-actions" id="buy-browser"></div><small id="buy-browser-status" role="status">${esc(browserStatus)}</small>
                <div id="buy-results"></div>`;
            const select = body.querySelector('#buy-shop'), query = body.querySelector('#buy-query');
            const render = renderLookup = () => {
                const key = select.value;
                const filtered = rows.filter(r => norm(r.sku + ' ' + r.name).includes(norm(query.value)));
                const count=filtered.filter(r=>codes.includes(r.sku)).length;
                body.querySelector('#buy-browser').innerHTML=browserAction(key,count)+(supportsBrowser(key) ?
                    '<small>Нужно расширение HeatCalc для Brave или Chrome. Выберите город на сайте магазина. Откроется одна фоновая вкладка. Проверяются артикулы по фильтру, до 150 за запуск. Цены хранятся в этом окне до 30 минут. Ozon — только для сверки.</small>' : '');
                body.querySelector('#buy-results').innerHTML = (key === 'www.ozon.ru' ? action('ozon','Отметки и корзина Ozon') : '') +
                    filtered.map(r => {
                        const item = browserPrice(key,r.sku) || live.get(key)?.[r.sku];
                        return `<div class="buy-line"><div>${rowLabel(r)}${item?.note ? '<small>'+esc(item.note)+'</small>' : ''}</div>
                            ${item ? external(item.source, 'Карточка · ' + rub(item.price ?? item.review) + (item.review ? ' · сверить' : '')) :
                                r.sku ? external(lookupUrl(key,r.sku),'Искать') : 'Нет артикула'}</div>`;
                    }).join('') + (!filtered.length ? '<p>Нет совпадений</p>' : '');
            };
            select.onchange = query.oninput = render;
            render();
        }
        function ozon() {
            page = 'ozon';
            body.innerHTML = `${back()}<h3>Поиск на Ozon · ${esc(region || 'выберите регион на Ozon')}</h3>
                <p>Укажите адрес доставки на Ozon. Сверьте артикул, фасовку и количество, затем добавьте товар в корзину и отметьте здесь. Отметки действуют до закрытия окна.</p>
                ${rows.map((r,i) => `<div class="buy-line"><input type="checkbox" aria-label="Добавлено в корзину" data-item="${i}" ${checked.has(i) ? 'checked' : ''}>
                    ${rowLabel(r)}${r.sku ? search('Ozon',r.sku) : 'Нет артикула'}</div>`).join('')}
                <div class="buy-actions">${external('https://www.ozon.ru/cart/','Корзина Ozon')}</div>`;
            body.querySelectorAll('[data-item]').forEach(el => el.onchange = () => {
                const i = Number(el.dataset.item);
                if (el.checked) checked.add(i); else checked.delete(i);
            });
        }
        function template() {
            const data = ['Артикул;Цена;Остаток', ...rows.filter(r => r.sku && !r.ambiguous).map(r =>
                '"' + r.sku.replace(/^[=+@-]/,"'$&").replace(/"/g,'""') + '";;')];
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob(['\uFEFF',data.join('\r\n')],{type:'text/csv;charset=utf-8'}));
            a.download = 'price.csv';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }

        body.onclick = async e => {
            const el = e.target.closest('[data-do]');
            if (!el || !ready()) return;
            const {do:act, key} = el.dataset;
            const d = key === 'terem' ? local(reference) : sellers().concat(directory).find(s => s.id === key);
            switch (act) {
                case 'browser-scan': startBrowser(key); return;
                case 'browser-stop': stopBrowser(); return;
                case 'refresh': refresh(true); return;
                case 'stop': run = null; progress = 'Поиск остановлен. Показаны полученные позиции.'; compare(); return;
                case 'compare': compare(); break;
                case 'manage': manage(); break;
                case 'new': edit({id:'local-' + crypto.randomUUID(), brand, regions:[region]}); break;
                case 'edit': {
                    const host = directory.includes(d) && directoryHost(d.site);
                    edit(host ? {...d,network:true,autoHost:host} : d);
                    break;
                }
                case 'template': template(); return;
                case 'remove':
                    if (root.confirm('Убрать локальные настройки и прайс «' + d.name + '»?') && save(key,null)) manage();
                    return;
                case 'hide': if (save(key,{...d, hidden:true})) page === 'compare' ? compare() : manage(); return;
                case 'request': request(d,offer(d).lines); break;
                case 'transport': transportForm(); break;
                case 'scenario':
                    chosen = key==='auto' ? null : key;
                    compare();
                    return;
                case 'part-request': {
                    const group = plan.groups[key];
                    request(group.shop,group.lines);
                    break;
                }
                case 'share':
                    try { await navigator.share({title:'Запрос счёта', text:body.querySelector('textarea').value}); }
                    catch (err) { if (err.name !== 'AbortError') el.textContent = 'Недоступно · скопируйте запрос'; }
                    return;
                case 'lookup': lookup(key); break;
                case 'ozon': ozon(); break;
                case 'copy':
                    try {await navigator.clipboard.writeText(body.querySelector('textarea').value); el.textContent = 'Скопировано';}
                    catch {body.querySelector('textarea')?.select(); el.textContent = 'Скопируйте выделенный текст';}
                    return;
                case 'load':
                    el.disabled = true;
                    el.textContent = 'Загрузка…';
                    try {
                        const {data,error} = await supplierRequest({brand});
                        if (error || !Array.isArray(data?.shops)) throw Error();
                        if (!ready()) return;
                        directory = data.shops;
                        if (page === 'manage') manage();
                    } catch {
                        if (ready() && page === 'manage') manage('Не удалось получить справочник. Откройте официальный сайт и добавьте поставщика вручную.');
                    }
                    return;
            }
            body.scrollTop = 0;
        };

        body.textContent = 'Сверяем прайсы и список поставщиков…';
        try {
            const {data,error} = await db.from('distributors')
                .select('id,company_name,manager_email,regions,price_list_key').eq('is_active', true);
            if (error) throw error;
            remote = data.filter(d => d.company_name).map(d => ({id:'db-' + d.id, name:d.company_name, brand:'both',
                regions:Array.isArray(d.regions) ? d.regions : [], email:d.manager_email, priceKey:d.price_list_key}));
        } catch { warning = 'Список из базы недоступен. Показаны локальные данные.'; }
        if (!ready()) return;
        
        for (const key of keys) {
            if (key === 'kit-service' && !remote.some(d => d.priceKey === key))
                remote.push({id:'price-' + key, name:DIST_PRICES[key].title, regions:['Калининградская область'], priceKey:key, brand:'both'});
            await Promise.allSettled([app.loadRemoteDistPrices(key), app.loadDistOverrides(key)]);
            if (!ready()) return;
        }
        compare();
        if (region && codes.length) refresh(true);
    };
})(typeof window !== 'undefined' ? window : globalThis);
