
(function () {
    'use strict';
    
    const catalog =  [["Монтаж электрического котла", "шт", 18000], ["Монтаж газового котла", "шт", 20000], ["Монтаж коаксиального дымохода", "шт", 10000], ["Монтаж отверстия под дымоход", "шт", 6000], ["Монтаж стабилизатора напряжения", "шт", 1500], ["Монтаж комплекта 3-х ходового клапана Fugas", "компл", 4500], ["Монтаж водонагревателя / бойлера", "шт", 9000], ["Подключение бойлера косвенного нагрева (монтаж гидравлики)", "компл", 12000], ["Установка расширительного бака водоснабжения", "шт", 4500], ["Монтаж запорной арматуры и американок бойлера", "шт", 950], ["Монтаж гидравлической стрелки", "шт", 6500], ["Монтаж распределительного коллектора котельной", "шт", 5500], ["Монтаж гидравлики ГВС (подпитка СО + подключение ГВС)", "компл", 9000], ["Монтаж системы рециркуляции", "компл", 8000], ["Монтаж коллектора и гидрострелки", "шт", 12000], ["Монтаж насосной группы", "шт", 6500], ["Сборка и установка узла подмеса", "шт", 6000], ["Установка насоса", "шт", 3000], ["Монтаж ГИДРАВЛИКИ: от котла до коллектора т.пола", "компл", 15000], ["Монтаж ГИДРАВЛИКИ: от котла - магистральные трубопроводы радиаторов", "компл", 9000], ["Монтаж ГИДРАВЛИКИ: расширительные баки, предохранительные клапаны", "компл", 9000], ["Опрессовка котельной", "компл", 5000], ["Пусконаладка котельной", "компл", 12000], ["Монтаж электрики котельной", "компл", 12000], ["Монтаж радиатора отопления", "точка", 6500], ["Монтаж внутрипольного конвектора", "шт", 8500], ["Монтаж водяного полотенцесушителя с обвязкой", "шт", 4500], ["Монтаж электрического полотенцесушителя (навеска и подключение)", "шт", 3000], ["Монтаж коллектора радиаторов", "шт", 6000], ["Монтаж тройниковой разводки радиаторов", "точка", 2500], ["Монтаж механической термоголовки", "шт", 350], ["Монтаж узла нижнего подключения радиатора", "шт", 800], ["Монтаж Г-образной трубки подключения радиатора", "шт", 900], ["Монтаж комплекта фиксаторов поворота «башмак»", "шт", 600], ["Монтаж настенного регулятора Vartronic", "шт", 3500], ["Установка коллектора для радиаторов", "пара", 6000], ["Монтаж и обвязка распределительных шкафов", "шт", 4000], ["Монтаж труб водяного тёплого пола", "м²", 750], ["Монтаж утеплителя для укладки ТП", "м²", 350], ["Прокладка транзитной трассы до коллекторов ТП", "м.п.", 450], ["Установка и подключение коллектора теплого пола", "пара", 6500], ["Опрессовка систем водяного тёплого пола", "компл", 5000], ["Монтаж контроллера отопления", "шт", 6000], ["Подключение котла к контроллеру по цифровой шине", "шт", 3500], ["Подключение датчиков температуры контроллера", "компл", 5000], ["Подключение исполнительных устройств контура (насос, сервопривод)", "контур", 2500], ["Монтаж блока расширения и линии RS-485", "шт", 4000], ["Монтаж комнатного датчика / термостата контроллера", "шт", 3500], ["Монтаж радиомодуля", "шт", 2500], ["Монтаж выносной панели управления", "шт", 3500], ["Монтаж датчика протечки", "шт", 1200], ["Монтаж крана защиты от протечки с электроприводом", "шт", 4500], ["Монтаж соленоидного клапана защиты от протечки", "шт", 3000], ["Монтаж датчика давления", "шт", 2000], ["Монтаж узла автоматической подпитки", "компл", 4500], ["Монтаж узла ручной подпитки", "компл", 2500], ["Пусконаладка автоматики отопления (контуры, ПЗА, каскад, сервис)", "компл", 9000], ["Монтаж дополнительного релейного модуля", "шт", 2000], ["Монтаж разветвителя контактных датчиков", "шт", 1500], ["Пусконаладка автоматики отопления (котёл, ГВС, ПЗА)", "компл", 5000], ["Монтаж коммутационного блока", "шт", 5000], ["Монтаж сервоприводов", "шт", 1000], ["Монтаж умной термоголовки Zigbee", "шт", 1000], ["Монтаж и настройка беспроводного шлюза Zigbee", "шт", 2500], ["Монтаж термостатов", "шт", 4500], ["Монтаж закладной для датчика пола", "шт", 1000], ["Прокладка провода на термостаты", "м.п.", 100], ["Монтаж нагревательного мата", "м²", 900], ["Установка терморегулятора тёплого пола", "шт", 2500], ["Штробление под терморегулятор и датчик пола", "шт", 1500], ["Прокладка кабеля питания до щита", "м.п.", 200], ["Установка автомата и УЗО в щит", "линия", 1500], ["Монтаж электрического водонагревателя", "шт", 6000], ["Обвязка водонагревателя (краны и подводки)", "компл", 3500], ["Демонтаж старого радиатора", "шт", 1500], ["Замена радиатора с подключением к стояку", "шт", 5500], ["Монтаж ввода воды (кран, фильтр, счётчик, редуктор)", "ввод", 6000], ["Опрессовка системы водоснабжения квартиры", "компл", 3000], ["Штробление стен под трубы водоснабжения", "точка", 1200], ["Точка присоединения ХВС (монтаж трубопроводов, водорозетки)", "точка", 3700], ["Точка присоединения ГВС (монтаж трубопроводов, водорозетки)", "точка", 4500], ["Точка присоединения рециркуляции ГВС", "точка", 3700], ["Установка и подключение коллектора системы водоснабжения", "шт", 4500], ["Монтаж циркуляционного насоса рециркуляции ГВС", "шт", 4500], ["Подключение ХВС к бойлеру косвенного нагрева ГВС", "компл", 5000], ["Монтаж скважинного насоса (опуск, оголовок, автоматика)", "компл", 15000], ["Прокладка трубы ПНД в траншее", "м.п.", 400], ["Ввод воды в дом (греющий кабель, теплоизоляция)", "компл", 5000], ["Монтаж гидравлики ХВС (узел ввода, фильтры, байпас)", "компл", 20000], ["Монтаж системы фильтрации Big Blue (колбы + картриджи)", "компл", 3500], ["Монтаж незамерзающего уличного крана", "шт", 5000], ["Установка редуктора давления", "шт", 2000], ["Установка счётчика воды", "шт", 2500], ["Монтаж системы защиты от протечки воды", "компл", 6000], ["Сборка узла ввода на монтажном каркасе", "компл", 5000], ["Монтаж труб канализации (без метража)", "точка", 3500], ["Монтаж инсталляции унитаза", "шт", 8000]];
    const n = x => Math.round(x).toLocaleString('ru-RU');
    const money = x => n(x)+' ₽';
    const valid = (x,min,max) => Number.isInteger(x) && x>=min && x<=max;
    function validate(x) {
        if (!x || typeof x!=='object') return null;
        const out={};
        if(valid(x.area,50,360)) out.area=x.area;
        if(['rad','tp','rad+tp'].includes(x.heat)) out.heat=x.heat;
        if(valid(x.floor,1,360) && [100,150,200].includes(x.step)) {
            out.floor=x.floor;
            out.step=x.step;
            out.area=Math.max(x.floor, out.area||120);
            out.heat=out.area===x.floor?'tp':'rad+tp';
            out.note='Тёплый пол '+x.floor+' м² · шаг '+x.step+' мм. Уточните общую площадь дома.';
        } else if(Array.isArray(x.items) && x.items.length && x.items.length<=catalog.length) {
            const seen=new Set();
            out.items=[];
            for(const row of x.items) {
                if(!row || !valid(row.q,1,10000) || !valid(row.price,0,10000000) || seen.has(row.name)) return null;
                const rec=catalog.find(c=>c[0]===row.name);
                if(!rec) return null;
                seen.add(row.name);
                out.items.push({name:rec[0],unit:rec[1],q:row.q,price:row.price});
            }
            out.note='Работы из прайса на '+money(out.items.reduce((s,i)=>s+i.price*i.q,0))+'. Их количество фиксировано. Остальные работы рассчитаем по дому.';
        } else if(out.area && out.heat) {
            out.note='Дом '+out.area+' м² · '+({tp:'тёплый пол',rad:'радиаторы','rad+tp':'радиаторы и тёплый пол'})[out.heat]+'. Уточните город и параметры.';
        } else return null;
        return out;
    }
    window.HCTool={validate};
    const form=document.querySelector('form.hc-tool');
    if(!form) return;
    const kind=form.dataset.tool, from=location.pathname.split('/')[1];
    const output=form.querySelector('output');
    const field=k=>form.elements.namedItem(k);
    const value=k=>+field(k).value;
    const rows=form.querySelector('.ht-rows');
    function append() {
        const row=document.getElementById('ht-row').content.cloneNode(true);
        const select=row.querySelector('select');
        const used=Array.from(rows.querySelectorAll('select'),s=>+s.value);
        const preferred=catalog.findIndex(c=>c[0]==='Монтаж радиатора отопления');
        const idx=!used.length?preferred:catalog.findIndex((_,i)=>!used.includes(i));
        if(idx<0) return;
        catalog.forEach(([name,unit],i)=>select.add(new Option(name+' · '+unit,i)));
        select.value=idx;
        const rate=row.querySelector('.ht-rate');
        const preset=()=>{rate.value=catalog[+select.value][2];};
        preset();
        select.onchange=()=>{preset();update();};
        row.querySelector('button').onclick=()=>{
            if(rows.children.length>1) {select.closest('.ht-line').remove();update();}
        };
        rows.append(row);
        update();
    }
    function update() {
        if(rows) {
            const used=new Set();
            for(const s of rows.querySelectorAll('select')) {
                s.setCustomValidity(used.has(s.value)?'Такая работа уже выбрана. Измените количество.':'');
                used.add(s.value);
            }
            for(const btn of rows.querySelectorAll('button')) btn.hidden=rows.children.length===1;
        }
        if(!form.checkValidity()) {output.textContent='Проверьте значения полей';return;}
        let data;
        if(kind==='rates') {
            const items=Array.from(rows.children,row=>({
                name:catalog[+row.querySelector('select').value][0],
                q:+row.querySelector('.ht-qty').value, price:+row.querySelector('.ht-rate').value
            }));
            data={items};
            output.textContent='Работы · '+money(items.reduce((s,i)=>s+i.q*i.price,0));
        } else if(kind==='floor') {
            const floor=value('floor'), step=value('step');
            const length=floor/(step/1000)*1.1;
            const loops=Math.ceil(length/({100:96,150:87,200:90})[step]);
            output.textContent=n(length)+' м трубы · контуров от '+loops+' · выходов от '+loops;
            data={floor,step};
        } else if(kind==='profit') {
            const cost=value('cost'), total=cost*(1+value('markup')/100)+value('labor');
            const expenses=cost+value('overhead'), net=total*(1-value('discount')/100);
            output.textContent='До скидки '+money(total-expenses)+' · после '+money(net-expenses)+' · маржа '+((net-expenses)*100/net).toFixed(1).replace('.',',')+' %';
        } else if(kind==='hour') {
            output.textContent='Себестоимость часа · '+money((value('cost')+value('overhead'))/value('hours'));
        } else if(kind==='radiator') {
            output.textContent='Приборов · '+Math.ceil(value('load')/value('power'));
        } else if(kind==='pump') {
            output.textContent='Расход воды ≈ '+(0.86*value('load')/value('delta')).toFixed(2).replace('.',',')+' м³/ч';
        } else {
            const area=value('area'), heat=field('heat').value;
            data={area,heat};
            if(kind==='loss' || kind==='boiler') {
                const kw=area*value('watts')/1000;
                output.textContent='Потери ≈ '+kw.toLocaleString('ru-RU')+' кВт · с запасом 15% ≈ '+(kw*1.15).toFixed(1).replace('.',',')+' кВт';
            } else output.textContent='';
        }
        return validate(data);
    }
    if(rows) {append(); form.querySelector('.ht-add').onclick=append;}
    form.oninput=update;
    form.onchange=update;
    update();
    form.onsubmit=e=>{
        e.preventDefault();
        const data=update();
        if(!form.reportValidity()) return;
        const q=new URLSearchParams({from,src:'start'});
        if(data) {
            try {
                sessionStorage.setItem('hc_tool_v1',JSON.stringify({...data,from,at:Date.now()}));
                q.set('src','tool');
            } catch (_) {
                output.textContent='Для переноса нужен доступ к хранилищу вкладки. Можно открыть пустой расчёт по ссылке ниже.';
                form.querySelector('.ht-fallback').hidden=false;
                return;
            }
        }
        location.assign('/?'+q);
    };
})();