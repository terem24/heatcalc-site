 
(function () {
  'use strict';
  const A3 = { w: 420, h: 297 };
  const FRAME = { x: 14, y: 8, w: 395, h: 281 };
  const FR = { l: FRAME.x, r: FRAME.x + FRAME.w, t: 8, b: 289 };
  const ROW_H = 6, BODY_TOP = 23, HEAD_H = 8;
  const LW = { thick: 0.45, thin: 0.18, hair: 0.12 };
  const SZ = { body: 3.35 };
  const FONT = "Arial,'Liberation Sans',sans-serif", FONT_LAT = FONT;
  const ink = '#16344a', sea = '#006f70', muted = '#4c6676', wash = '#e6f3f2', sunset = '#ed713c';
  function fontFor(s, base) { return base; }
  let ORG_LOGO = '';
  function setOrgLogo(url) { ORG_LOGO = url || ''; }

  
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function n(v) { return Math.round(v * 100) / 100; }

  function line(x1, y1, x2, y2, w) {
    return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) +
      '" stroke-width="' + (w || LW.thin) + '"/>';
  }
  function rect(x, y, w, h, sw) {
    return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) +
      '" fill="none" stroke-width="' + (sw || LW.thin) + '"/>';
  }

   
  function text(x, y, s, o) {
    o = o || {};
    var a = { start: 'start', middle: 'middle', end: 'end' }[o.anchor || 'start'];
    var attrs = ' x="' + n(x) + '" y="' + n(y) + '" font-size="' + (o.size || SZ.body) +
      '" text-anchor="' + a + '"';
    if (o.rotate) attrs += ' transform="rotate(' + o.rotate + ' ' + n(x) + ' ' + n(y) + ')"';
    if (o.weight) attrs += ' font-weight="' + o.weight + '"';
    
    
    var fam = fontFor(s, o.font || FONT);
    if (fam !== FONT) attrs += ' font-family="' + fam + '"';
    
    
    
    
    
    var st = (o.fill ? 'fill:' + o.fill + ';' : '') +
      (o.halo ? 'paint-order:stroke;stroke:#fff;stroke-width:' + o.halo +
        ';stroke-linejoin:round;stroke-linecap:round;' : '');
    if (st) attrs += ' style="' + st + '"';
    if (o.fit) attrs += ' textLength="' + n(o.fit) + '" lengthAdjust="spacingAndGlyphs"';
    return '<text' + attrs + '>' + esc(s) + '</text>';
  }

  
  let measure;
  function widthOf(s, size, bold) {
    if (measure === undefined) {
      const canvas = typeof document !== 'undefined' && document.createElement('canvas');
      measure = canvas && canvas.getContext ? canvas.getContext('2d') : null;
      if (!measure || !measure.measureText) measure = null;
    }
    if (!measure) return String(s).length * size * (bold ? .64 : .59);
    measure.font = (bold ? 'bold ' : '') + '100px ' + FONT;
    return measure.measureText(String(s)).width * size / 100;
  }
  function label(x,y,s,size,limit,fill,weight,anchor) {
    return text(x,y,s,{size, fill, weight, anchor, fit:widthOf(s || '',size,weight)>limit ? limit : null});
  }
  function cellText(x, y, w, h, s, o) {
    o = o || {};
    var size = o.size || SZ.body;
    var cx = o.align === 'left' ? x + 1.6 : o.align === 'right' ? x + w - 1.6 : x + w / 2;
    var anchor = o.align === 'left' ? 'start' : o.align === 'right' ? 'end' : 'middle';
    var lim = Math.max(1, Math.min(o.maxW || w, w - 3.2));
    return text(cx, y + h / 2 + size * .34, s,
      { size: size, anchor: anchor, weight: o.weight, font: o.font, fill:o.fill,
        fit: widthOf(s == null ? '' : s, size, o.weight) > lim ? lim : null });
  }

  function cellLines(x, y, w, h, s, o) {
    o = o || {};
    var size = o.size || SZ.body;
    var per = Math.max(4, Math.floor((w - 1.6) / (size * 0.46)));
    var ls = wrap(String(s == null ? '' : s), per);
    var lh = size * 1.15;
    var y0 = y + h / 2 - (ls.length - 1) * lh / 2 + size * 0.35;
    return ls.map(function (ln, i) {
      return text(x + w / 2, y0 + i * lh, ln,
        { size: size, anchor: 'middle', weight: o.weight, font: o.font, fit: (ln.length * size * 0.46 > w - 1.6) ? (w - 1.6) : '' });
    }).join('');
  }

  function wrap(s, maxChars) {
    var words = String(s == null ? '' : s).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) {
      if ((cur + ' ' + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; }
      else cur = (cur ? cur + ' ' : '') + w;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function fillRect(x, y, w, h, color) {
    return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) +
      '" style="fill:' + color + ';stroke:none"/>';
  }

  function table(x, y, cols, rows, o) {
    o = o || {};
    const hh = o.headH || HEAD_H, rh = o.rowH || ROW_H;
    const w = cols.reduce((sum,c) => sum+c.w,0);
    const out = [fillRect(x,y,w,hh,ink)];
    let cy = y;
    function cells(row,head) {
      let left = x;
      cols.forEach((c,i) => {
        if (!head && c.fill) out.push(fillRect(left,cy,c.w,rh,wash));
        out.push(cellText(left,cy,c.w,head ? hh : rh,head ? c.title : row[i],{
          size:head ? 3.15 : Math.min(rh*.68,SZ.body), align:c.align,
          weight:head || c.fill ? 'bold' : null, fill:head ? '#ffffff' : c.fill ? sea : ink
        }));
        left += c.w;
      });
    }
    cells(null,true);
    cy += hh;
    rows.forEach((row,i) => {
      if (row.section || row.plain) {
        out.push(fillRect(x,cy,w,rh,wash),fillRect(x,cy,1,rh,sea));
        out.push(label(x+3,cy+rh/2+1.1,row.section || row[0],3.35,w-52,sea,'bold'));
        if (row.plain) out.push(label(x+w-2,cy+rh/2+1.1,row[row.length-1],3.35,46,ink,'bold','end'));
      } else {
        if (i%2) out.push(fillRect(x,cy,w,rh,'#f3f7f9'));
        cells(row,false);
      }
      cy+=rh;
      out.push(fillRect(x,cy-.12,w,.12,'#c9d8de'));
    });
    return {svg:out.join(''),bottom:cy};
  }

  function sheet(opts) {
    const cover = opts.stampType === 'none';
    const chrome = cover ? '' : [
      fillRect(FR.l,8,2,8,sea),
      label(FR.l+6,14.4,opts.title || '',6,320,ink,'bold'),
      label(FR.r,14,'ИНЖЕНЕРНЫЕ СИСТЕМЫ',3.2,60,sea,'bold','end'),
      fillRect(FR.l,18,FRAME.w,.35,ink),
      fillRect(FR.l,280,FRAME.w,.3,ink),fillRect(FR.l,280,26,1.1,sunset),
      label(FR.l,287.6,opts.code,3.8,130,ink,'bold'),
      label(158,287.6,opts.footer || 'А3   /   420 × 297 мм',3.2,180,muted),
      label(FR.r,287.6,'ЛИСТ   ' + (opts.sheet || '') + (opts.total ? '   /   ' + opts.total : ''),4,65,sea,'bold','end')
    ].join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm" class="sheet-a3">' +
      '<style>.sheet-a3 text{fill:#16344a;stroke:none}.sheet-a3 line,.sheet-a3 rect{stroke:#748d9c;fill:none}</style>' +
      fillRect(0,0,420,297,'#ffffff') +
      '<g font-family="' + FONT + '" font-size="' + SZ.body + '">' + chrome +
      '<g class="sheet-body">' + (opts.body || '') + '</g></g></svg>';
  }

  
  var SPEC_COLS = [
    { w: 15, title: 'Поз.' },
    { w: 171, title: 'Оборудование и материалы', align: 'left' },
    { w: 48, title: 'Артикул' },
    { w: 44, title: 'Производитель' },
    { w: 20, title: 'Ед.' },
    { w: 26, title: 'Кол-во', fill: true },
    { w: 71, title: 'Примечание', align: 'left' }
  ];

  const SPEC_NOTE = [
    'Перед заказом сверьте артикулы, размеры подключений и комплект поставки. Замену оборудования согласуйте с ответственным за проект.',
    'Ведомость учитывает крепёж, указанный отдельными позициями или входящий в комплекты. Остальные крепления уточните по месту прокладки труб.'
  ];
  const SPEC_NOTE_STEP = 4.5;
  
  
  var SPEC_NOTE_H = 6 + (SPEC_NOTE.length + 1) * SPEC_NOTE_STEP;

   
  function specNote(x, y) {
    var o = [text(x, y, 'Примечание:', { size: 3.1, weight: 'bold' })];
    SPEC_NOTE.forEach(function (s, i) {
      o.push(text(x, y + (i + 1) * SPEC_NOTE_STEP, s, { size: 3.1 }));
    });
    return o.join('');
  }

   
 
  function specification(opts) {
    var rows = [], num = 0;
    (opts.items || []).forEach(function (it) {
      if (it.section) { rows.push({ section: it.section }); return; }
      num++;
      rows.push([num, it.name, it.sku || '', it.brand || '', it.unit || 'шт.', it.qty, it.note || '']);
    });
    if (opts.total) rows.push([' ', 'Общий итог', '', '', '', opts.total, '']);
    var cols = SPEC_COLS.map(function (c, i) {
      return i === 0 ? { w: c.w, title: opts.numTitle || c.title, align: c.align } : c;
    });
    var t = table(FR.l, BODY_TOP, cols, rows, {});
    return sheet({
      title: opts.title || 'Спецификация оборудования и материалов',
      code: opts.code, sheet: opts.sheet,
      body: t.svg + (t.bottom + SPEC_NOTE_H <= 281 ? specNote(FR.l, t.bottom + 6) : '')
    });
  }

  function titleSheet(opts) {
    const o = [], x = 26;
    const logo = opts.logo || ORG_LOGO;
    const mark = opts.mark || String(opts.code || '').split(/\s+[–—-]\s+/).pop();
    o.push(fillRect(14,12,395,.5,ink),fillRect(14,12,44,1.6,sunset));
    o.push(label(x,34,opts.docType || 'ПРОЕКТ ИНЖЕНЕРНЫХ СИСТЕМ',4.4,230,sea,'bold'));
    if (logo) o.push('<image x="315" y="19" width="82" height="22" preserveAspectRatio="xMaxYMid meet" href="'+esc(logo)+'"/>');
    o.push(fillRect(14,54,395,117,'#edf5f6'),fillRect(14,54,2.4,117,sea));
    o.push(label(x,78,'РАЗДЕЛ   /   '+mark,4.6,346,sea,'bold'));
    o.push(label(x,112,opts.section,15,365,ink,'bold'));
    o.push(label(x,139,opts.object,7,360,ink,'bold'),label(x,153,opts.region,5.2,360,muted));
    o.push(label(x,199,'ОБОЗНАЧЕНИЕ',3.3,136,muted,'bold'),label(x,215,opts.code,7,150,ink,'bold'));
    (opts.sigs || []).slice(0,3).forEach((sig,i)=>{
      const y=199+19*i;
      o.push(label(204,y,sig.label,3.7,50,muted),label(260,y,sig.name,4,87,ink,'bold'),fillRect(351,y+1,45,.22,muted));
    });
    o.push(fillRect(14,262,395,.4,ink),label(x,279,opts.year || '',6,70,ink,'bold'),
      label(397,279,'А3     /     '+(opts.sheet || mark),4,112,sea,'bold','end'));
    return sheet({ stampType:'none', body:o.join('') });
  }

  
  
  function generalNotes(mark, data) {
    const scheme = data.scheme || {};
    const heat = data.gd || {}, plant = data.gdTm || {}, water = data.gdVk || {};
    const drain = Array.isArray(data.gdK) ? {} : data.gdK || {};
    const notes = [];
    function add(heading, ...lines) {
      lines = lines.filter(Boolean);
      if (lines.length) notes.push({ h: (notes.length + 1) + '. ' + heading, lines });
    }
    
    const number = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(+v);
    const fmt = v => String(Math.round(v * 100) / 100).replace('.', ',');
    const kw = v => fmt(v) + ' кВт';
    const materials = {pex:'сшитый полиэтилен (PE-X)', pert:'PE-RT', metal_plastic:'металлопластик', ppr:'полипропилен'};
    const pipe = key => Object.prototype.hasOwnProperty.call(materials, key) ? materials[key] : '';
    const tank = scheme.indirect;
    const dhw = tank
      ? 'Для горячей воды подобран бойлер косвенного нагрева' +
        (number(tank.vol) && tank.vol > 0 ? ' объёмом ' + fmt(tank.vol) + ' л' : '') + '.'
      : scheme.elWh ? 'Для горячей воды подобран электрический водонагреватель.'
      : scheme.gas && +scheme.gas.circuits === 2 ? 'В расчёте воду нагревает двухконтурный котёл.' : '';

    if (mark === 'tm') {
      const equipment = [scheme.gas, scheme.el].filter(Boolean).map(b =>
        b.name && String(b.name).trim() + (+b.count > 1 ? ' × ' + b.count + ' шт.' : '')).filter(Boolean);
      add('Оборудование и нагрузка',
        number(plant.lossKw) && plant.lossKw > 0 && 'Расчётные теплопотери здания составляют ' + kw(plant.lossKw) + '.',
        ...equipment, dhw,
        !equipment.length && 'Сверьте перечень оборудования с фактической комплектацией котельной. Отметьте позиции, которые уже есть на объекте.');
      add('Привязка к помещению',
        'Отметьте двери, проёмы и места ввода коммуникаций на плане котельной. По габаритам выбранных моделей проверьте, как их занести и установить.',
        'Проверьте, хватит ли места для снятия крышек, замены насоса и обслуживания фильтров.',
        tank && 'Уточните, с какой стороны у бойлера находятся патрубки и сервисный люк.');
      add('Соединения и управление',
        !scheme.noPipes && plant.pipe === 'ss304' && 'Для обвязки выбрана нержавеющая сталь AISI 304.',
        !scheme.noPipes && plant.pipe === 'ss316' && 'Для обвязки выбрана нержавеющая сталь AISI 316L.',
        !scheme.noPipes && plant.pipe === 'ppr' && 'Для обвязки выбран полипропилен.',
        !scheme.noPipes && scheme.dia && 'Размер котловой магистрали в расчёте — ' + scheme.dia + '.',
        'Сопоставьте присоединения каждого прибора с фитингами в спецификации. Отдельно отметьте переходы между разными материалами труб.',
        'Уточните способ управления каждым контуром. Если предусмотрены внешние датчики, укажите место установки и вход контроллера для каждого из них.');
      add('Проверка при сдаче',
        'Запишите рабочие настройки по каждому контуру и результаты проверки автоматики. Передайте владельцу перечень настроек вместе с паспортами оборудования.',
        tank && 'Зафиксируйте, как система переключается между отоплением и нагревом воды.');
    } else if (mark === 'o') {
      const m = heat.modes || {}, rad = heat.radiator, floor = heat.floor;
      const modes = [['comfort','Комфорт'],['econom','Эконом'],['frost','Дежурное отопление']]
        .filter(([k]) => number(m[k])).map(([k,label]) => 'Теплопотери в режиме «' + label + '» — ' + kw(m[k]) + '.');
      add('Исходные условия',
        number(heat.outdoor) && 'Для расчёта принята температура наружного воздуха ' + fmt(heat.outdoor) + ' °C.',
        ...modes,
        'Сверьте площади и назначение помещений с последней планировкой. При изменении остекления или утепления обновите расчёт теплопотерь.');
      if (rad || scheme.rad) add('Радиаторы',
        rad && (rad.tee ? 'Радиаторы подключаются через тройники.' : 'Для радиаторов выбрана коллекторная разводка.'),
        rad && rad.graph && 'Расчётные температуры подачи и обратной линии — ' + rad.graph + ' °C.',
        'Для каждого прибора проверьте место установки, сторону подключения и доступ к регулирующему клапану. При замене модели сравните её теплоотдачу при выбранных температурах.');
      if (floor || scheme.tp) {
        const steps = floor && Array.isArray(floor.steps) ? floor.steps : [];
        add('Водяной тёплый пол',
          floor && floor.graph && 'Расчётные температуры на входе и выходе петель — ' + floor.graph + ' °C.',
          floor && pipe(floor.pipe) && 'Материал труб для петель — ' + pipe(floor.pipe) + '.',
          steps.length && steps.map((v,i) => 'На ' + (i+1) + '-м этаже базовый шаг укладки ' + v + ' мм').join('. ') + '.',
          'До укладки отметьте границы обогрева и места прохода подводок. Запишите длину каждой петли и номер выхода коллектора. Эти же номера нанесите на маркировку.');
      }
      add('Настройка отопления',
        'Сопоставьте обозначения контуров на объекте и в расчёте. Запишите итоговые положения клапанов и показания расходомеров, если они установлены.',
        'При изменении длины трассы или диаметра трубы пересчитайте потери давления и проверьте подбор насоса.');
    } else if (mark === 'v') {
      add('Ввод и распределение воды',
        water.well && 'В составе системы учтена скважина. Уточните место ввода трубы в здание и расположение оборудования на участке.',
        water.zoneCount > 0 && 'Зон водоснабжения в расчёте — ' + water.zoneCount + '.',
        water.fixtureCount > 0 && 'Количество приборов по всем зонам — ' + water.fixtureCount + '. У одного прибора может быть несколько подводок.',
        'Сверьте расположение точек подключения с планами кухни и санузлов. Для встроенной техники уточните требования по паспорту модели.');
      add('Горячая вода', dhw,
        (water.recirc ?? scheme.recirc) && 'В расчёт включена рециркуляция. Отметьте на плане обратную линию и место её подключения.',
        'Согласуйте перечень точек горячей воды. Сверьте расположение выводов с монтажными картами смесителей.');
      add('Трассы и арматура',
        pipe(water.pipe) && 'Материал труб для разводки воды — ' + pipe(water.pipe) + '.',
        'Проверьте фактические расстояния от ввода до потребителей. На участках с общей прокладкой учитывайте место для изоляции и креплений.',
        'Обозначьте, какой кран перекрывает каждую ветвь. Проверьте доступ к соединениям и возможность замены фильтрующих элементов.');
      add('Перед закрытием трасс',
        'Сохраните фотографии подводок с привязкой к стенам и уровню чистого пола. Внесите изменения в план и приложите результаты проверки герметичности.');
    } else if (mark === 'k') {
      const labels = {basin:'Раковины', shower:'Душевые', bath:'Ванны', toilet:'Унитазы', bidet:'Биде',
        wash:'Стиральные машины', dish:'Посудомоечные машины'};
      const counts = drain.fixtures || {};
      add('Приборы и выпуски',
        ...Object.keys(labels).filter(k => number(counts[k]) && counts[k] > 0).map(k => labels[k] + ' — ' + counts[k] + ' шт.'),
        'Сверьте список приборов по помещениям. Для каждого выпуска уточните высоту и направление подключения по монтажной карте прибора.');
      add('Прокладка труб',
        drain.quiet && 'В спецификации есть позиции малошумной канализации. Проверьте совместимость труб, фасонных частей и креплений выбранной серии.',
        'Начните проверку трассы с отметки выпуска из здания. Сопоставьте отметки стояков и отводов с уровнями полов на каждом этаже.',
        'В местах пересечения с балками и другими сетями согласуйте проходы до начала работ. Проверьте, сохраняется ли расчётный уклон по всей длине ветви.');
      add('Доступ для обслуживания',
        'Отметьте ревизии и прочистки. Согласуйте размеры и расположение люков с учётом будущей отделки и мебели.');
      add('Приёмка',
        'Запишите результаты проверки отвода воды от каждого прибора. На исполнительном плане отметьте фактическое положение стояков, выпусков и скрытых соединений.');
    }
    return notes;
  }

  function generalData(opts) {
    const o=[], list = opts.sheetsList || [], stats = (opts.indicators || {}).rows || [];
    const key = opts.legend || [], x=182, width=227;
    const caption = (left,y,s,w) => label(left,y,s,4.2,w,sea,'bold');
    o.push(caption(FR.l,29,opts.listTitle || 'Состав раздела',156));
    const area = 225 - key.length*6 - (stats.length ? 23+stats.length*6 : 0);
    const rh = Math.min(7,area / Math.max(1,list.length));
    const directory = table(FR.l,34,[{w:26,title:'Лист'},{w:132,title:'Содержание',align:'left'}],
      list.map(r=>[r[0],r[1]+(r[2] ? ' · '+r[2] : '')]),{rowH:rh});
    o.push(directory.svg);
    let y = directory.bottom+11;
    if (stats.length) {
      o.push(caption(FR.l,y,'Тепловая нагрузка по этажам, Вт',158));
      const d = table(FR.l,y+4,['Этаж','tн, °C','м²','Отопл.','Вент.','ГВС','Всего'].map((title,i)=>({
        title,w:[30,17,19,23,22,22,25][i],fill:i===6
      })),stats);
      o.push(d.svg);
      y=d.bottom+10;
    }
    key.forEach(k=>{
      o.push(fillRect(FR.l,y-2.2,2,2,k.color),label(FR.l+4,y,k.code,3.3,12,ink,'bold'),label(FR.l+18,y,k.text,3.3,139,muted));
      y+=6;
    });
    o.push(fillRect(177,24,.25,248,'#ccdade'),caption(x,29,opts.notesTitle || 'Общие указания',width));
    function arrange(size) {
      const blocks=[];
      let top=39;
      (opts.notes || []).forEach(section=>{
        blocks.push({top,s:section.h,head:true});
        top+=size*1.9;
        (section.lines || []).forEach(line=>{
          let row='';
          String(line).split(/\s+/).forEach(word=>{
            if(row && widthOf(row+' '+word,size)>width-3){
              blocks.push({top,s:row});top+=size*1.4;row='';
            }
            row+=(row?' ':'')+word;
          });
          blocks.push({top,s:row});
          top+=size*1.65;
        });
        top+=size*.9;
      });
      return {blocks,top};
    }
    let size=3.75, layout=arrange(size);
    while(layout.top>249 && size>2.25) { size-=.1; layout=arrange(size); }
    layout.blocks.forEach(b=>o.push(label(x,b.top,b.s,b.head ? size*1.1 : size,width,b.head ? sea : ink,b.head ? 'bold':null)));
    const f=opts.footer || {};
    (f.checkLines || []).forEach((line,i)=>o.push(label(x,255+i*5,line,3.1,width,muted)));
    if (f.gip) o.push(label(x,272,f.gip,3.4,width,ink));
    return sheet({title:(opts.section || opts.sheetTitle || 'Раздел')+'   /   Общие данные',
      code:opts.code,sheet:opts.sheet,total:opts.total,body:o.join(''),
      footer:[opts.date,opts.object,(opts.people || {}).razrab].filter(Boolean).join('   ·   ')});
  }

  var RD_COLS = [
    { w: 30, title: '№' },
    { w: 155, title: 'Помещение', align: 'left' },
    { w: 60, title: 'Площадь, м²' },
    { w: 84, title: 'Расчётная температура, °C' },
    { w: 66, title: 'Нагрузка, Вт', fill: true }
  ];

   
 
 
 
 
  function roomDataSheets(floors, opts) {
    opts = opts || {};
    var fmtNo = opts.num || function (v) { return String(v); };
    var w = RD_COLS.reduce(function (a, c) { return a + c.w; }, 0);
    var x = FR.l + (FRAME.w - w) / 2;

    var rows = [], totArea = 0, totQ = 0, many = (floors || []).length > 1;
    (floors || []).forEach(function (fl) {
      
      
      if (many) rows.push({ section: fl.label });
      (fl.rooms || []).forEach(function (r) {
        totArea += r.area || 0; totQ += r.total || 0;
        rows.push([r.id, r.name, (r.area || 0).toFixed(2),
          (r.tv === undefined || r.tv === null) ? '—' : String(r.tv),
          String(Math.round(r.total || 0))]);
      });
    });
    if (!rows.length) return [];
    
    
    
    var fin = ['', 'Итого', totArea.toFixed(2), '', String(Math.round(totQ))];
    fin.nofill = true;
    rows.push(fin);

    
    var headH = HEAD_H;
    var perSheet = Math.floor((275 - BODY_TOP - headH) / ROW_H);
    var pages = [], page = [];
    rows.forEach(function (r) {
      if (page.length >= perSheet) { pages.push(page); page = []; }
      page.push(r);
    });
    if (page.length) pages.push(page);
    for (var p = 0; p < pages.length - 1; p++) {
      var tail = pages[p][pages[p].length - 1];
      if (tail && tail.section) { pages[p].pop(); pages[p + 1].unshift(tail); }
    }

    var start = opts.sheetStart || 1;
    return pages.map(function (pageRows, idx) {
      var t = table(x, BODY_TOP, RD_COLS, pageRows, { headH: headH });
      return sheet({
        title: 'Основные данные помещений',
        titleSize: 5.19, titleY: 11.2,
        code: opts.code, sheet: fmtNo(start + idx), body: t.svg
      });
    });
  }

  
  const HL_COLS = ['Пом.', 'Конструкция', 'Кол-во', 'Площадь / объём', 'tв, °C', 'tн, °C',
    'R, м²·К/Вт','n','Расчёт','Потери, Вт'].map((title,i)=>({
      title,w:[22,50,18,33,22,22,39,14,135,40][i],fill:i===9,align:i===1 || i===8 ? 'left' : 'center'
    }));

   
 
 
 
 
 
  function heatLossSheets(floors, opts) {
    opts = opts || {};
    var f1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1); };
    var f2 = function (v) { return (Math.round(v * 100) / 100).toFixed(2); };
    var sheets = [], start = opts.sheetStart || 1;
    var fmtNo = opts.num || function (v) { return String(v); };

    (floors || []).forEach(function (fl) {
      var rows = [], notes = [];
      (fl.rooms || []).forEach(function (r) {
        (r.items || []).forEach(function (it) {
          
          
          var isVent = (it.R === null || it.R === undefined);
          var formula = it.formula || (it.count + ' х ' + f1(it.area) + ' м² х (' + it.Tv +
            ' °C - (' + it.Tn + ' °C)) / ' + f2(it.R) + ' (м²·K)/Вт х ' + it.n);
          
          formula = String(formula).replace(/(\d),(\d)/g, '$1.$2');
          
          if (formula.length > 105) {
            notes.push(r.id + ': ' + formula);
            formula = 'по зонам пола — см. примечание ' + notes.length;
          }
          rows.push([r.id, it.type, it.count,
            f2(it.area) + (isVent ? ' м³' : ' м²'), it.Tv + ' °C',
            it.Tn + ' °C', isVent ? '—' : f2(it.R) + ' (м²·K)/Вт', it.n, formula,
            Math.round(it.Q) + ' Вт']);
        });
        var sub = [r.id, '', '', '', '', '', '', '', '', Math.round(r.total) + ' Вт'];
        sub.nofill = true; sub.plain = true;
        rows.push(sub);
      });
      var fin = [fl.label, '', '', '', '', '', '', '', '', Math.round(fl.total) + ' Вт'];
      fin.nofill = true; fin.plain = true;
      rows.push(fin);

      
      var perSheet = Math.floor((275 - BODY_TOP - HEAD_H) / ROW_H);
      var pages = [], page = [];
      rows.forEach(function (r) {
        if (page.length >= perSheet) { pages.push(page); page = []; }
        page.push(r);
      });
      if (page.length) pages.push(page);

      pages.forEach(function (pageRows, pi) {
        var t = table(FR.l, BODY_TOP, HL_COLS, pageRows);
        var body = t.svg;
        const extra = [];
        if (pi === pages.length - 1 && notes.length) {
          let y = t.bottom + 7;
          let block = '', continuation = false;
          notes.forEach((note,i)=>{
            wrap(note,185).forEach((ln,j)=>{
              if (y + (block ? 4.5 : 10) > 275) {
                if (!continuation) body += block;
                else if (block) extra.push(block);
                block='';
                y=BODY_TOP+7; continuation=true;
              }
              if (!block) {
                block=text(FR.l,y,'Примечания к расчёту',{weight:'bold',fill:sea});
                y+=5.5;
              }
              block+=label(FR.l+(j?5:0),y,(j?'':(i+1)+'. ')+ln,3.2,FRAME.w-6,ink);
              y+=4.5;
            });
          });
          if (!continuation) body += block; else if (block) extra.push(block);
        }
        sheets.push(sheet({
          title: 'Расчет теплопотерь ' + fl.label.replace(/(\d+)\s*этаж/, '$1 этажа'),
          titleSize: 5.19, titleY: 11.2,
          code: opts.code, sheet: fmtNo(start + sheets.length), body: body
        }));
        extra.forEach(noteBody=>sheets.push(sheet({
          title:'Теплопотери   /   '+fl.label+'   /   Пояснения',code:opts.code,
          sheet:fmtNo(start+sheets.length),body:noteBody
        })));
      });
    });
    return sheets;
  }

  
  
  
  
  
  

   
 
 
 
 
  function notesList(x, y, notes, LHn) {
    var o = [], step = LHn || 4.75, ind = 5, maxC = Math.floor((FR.r - x - 12) / (SZ.body * .57));
    o.push(text(x, y, 'Примечания:', { weight: 'bold' }));
    o.push(line(x, y + 1, x + 22, y + 1, 0.2));
    y += step * 1.4;
    notes.forEach(function (ln, i) {
      wrap(ln, maxC).forEach(function (w, j) {
        o.push(label(x + (j ? ind : 0), y, j ? w : (i + 1) + '. ' + w, SZ.body, FR.r-x-ind, ink));
        y += step;
      });
    });
    return [o.join(''), y];
  }

  var HY_RING_COLS = [
    { w: 20, title: '№' },
    { w: 150, title: 'Участок расчетного кольца', align: 'left' },
    { w: 50, title: 'v, м/с' },
    
    
    { w: 40, title: 'предел' },
    
    { w: 45, title: 'R, Па/м' },
    { w: 50, title: 'Потери, кПа', fill: true },
    { w: 40, title: 'Доля, %' }
  ];
  var HY_DEV_COLS = [
    { w: 20, title: '№' },
    { w: 150, title: 'Помещение', align: 'left' },
    { w: 50, title: 'Q, Вт' },
    { w: 50, title: 'G, м³/ч' },
    { w: 55, title: 'Потери кольца, кПа' },
    { w: 35, title: 'Kv, м³/ч' },
    { w: 35, title: 'Настройка', fill: true }
  ];

   
 
 
 
 
 
 
 
 
 
  function hydraulicsSheets(d, opts) {
    if (!d) return [];
    opts = opts || {};
    var f1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); };
    var f2 = function (v) { return (Math.round(v * 100) / 100).toFixed(2).replace('.', ','); };
    var sheets = [], start = opts.sheetStart || 1;
    var fmtNo = opts.num || function (v) { return String(v); };

    
    var colA = [
      ['Схема разводки', d.scheme],
      ['Температурный режим', d.regime + ' °C, перепад ' + d.dT + ' K'],
      ['Приборов отопления', d.devices + ' шт., установлено ' + (d.installedW || d.watt) + ' Вт'],
      ['Расчетная нагрузка', d.watt + ' Вт — по ней расход'],
      ['Расход системы', f2(d.flow) + ' м³/ч'],
      ['Веток (насосных групп)', d.hasGroup === false ? 'без группы, от котла' : String(d.branches)],
      ['Расход через одну ветку', f2(d.flowBranch) + ' м³/ч']
    ];
    var colB = [
      ['Расчетный прибор', d.worst ? (d.worst.room + ', ' + d.worst.watt + ' Вт') : '—'],
      ['Расход через него', f2(d.flowWorst) + ' м³/ч'],
      ['Потери кольца', Math.round(d.dp) + ' кПа'],
      ['Требуемый напор', f1(d.head) + ' м вод. ст.' + (d.antifreeze ? ' (антифриз, ×1,54)' : '')],
      ['Насос', d.pump
        ? (d.pump.label + ' — ' + f1(d.pump.avail) + ' м на рабочем расходе, запас ' +
           Math.round((d.pump.reserve - 1) * 100) + ' %')
        : (d.hasGroup === false ? 'кольцо тяжелее встроенного насоса котла — нужна насосная группа'
                                : 'кольцо тяжелее насоса 25/80')],
      ['Наибольшая скорость', f2(d.vMax) + ' м/с' +
        (d.noisy ? ' — выше предела ' + f1(d.vLimit) + ' м/с' : ' (предел ' + f1(d.vLimit) + ' м/с)')]
    ];

    var LH = 4.75;
    var boxH = Math.max(colA.length, colB.length) * LH + 2.4;
    var body = [];
    body.push(rect(FR.l, BODY_TOP, FR.r - FR.l, boxH, LW.thin));
    var putCol = function (list, x) {
      var y = BODY_TOP + 4.0;
      list.forEach(function (r) {
        body.push(text(x, y, r[0] + ':', { weight: 'bold' }));
        body.push(text(x + 54, y, r[1]));
        y += LH;
      });
    };
    putCol(colA, FR.l + 2.5);
    putCol(colB, FR.l + 200);

    
    var ty = BODY_TOP + boxH + 8.5;
    body.push(text(FR.l + 2.5, ty - 2.4,
      'Таблица 1. Потери давления по участкам расчетного (самого неблагоприятного) кольца',
      { weight: 'bold' }));
    var ringRows = (d.parts || []).map(function (p, i) {
      return [i + 1, p.name, p.v > 0 ? f2(p.v) : '—',
        (p.v > 0 && p.vLim) ? f1(p.vLim) : '—',
        p.r ? Math.round(p.r) : '—', f1(p.dp),
        d.dp > 0 ? Math.round(p.dp / d.dp * 100) : 0];
    });
    var totRow = ['', 'Итого по кольцу', '', '', '', f1(d.dp), 100];
    totRow.nofill = true;
    ringRows.push(totRow);
    var t1 = table(FR.l, ty, HY_RING_COLS, ringRows, {});

    
    var notes = [
      'Расчет ведется по самому неблагоприятному кольцу: ' + (d.scheme === 'тройниковая'
        ? 'насос — магистраль — отвод к самому мощному прибору — прибор — обратно.'
        : 'насос — подводка к коллектору — луч до самого мощного прибора — прибор — обратно.'),
      'Остальные кольца легче расчетного и уравниваются преднастройкой клапанов приборов (таблица 2).',
      'Расход: G = Q / (1,163 х ' + d.dT + ') м³/ч, где Q — расчетная нагрузка прибора. Паспортная ' +
        'мощность приборов выше: секции округляются вверх до типоразмера, но термостатический клапан ' +
        'держит помещение по теплопотерям, и запас мощности в расход не идет.',
      'Потери клапана прибора: (G / Kv)² х 100 кПа.',
      'Длины участков приняты те же, по которым сметой считался метраж трубы.',
      'Предел скорости — по СП 60.13330.2020, п. 6.3.6 и таблице И.1: для жилой комнаты ночью (30 дБА) ' +
        'магистраль с шаровыми кранами при сумме КМС до 10 допускает 1,5 м/с, узел прибора с ' +
        'регулирующей арматурой при сумме КМС до 20 — 0,8 м/с. Приняты 1,2 и 1,0 м/с соответственно.',
      'Диаметр магистрали подобран по двум критериям: скорость (шум) и потери давления. Второй ' +
        'проверяется по запасу насоса на рабочей точке — удельные потери R приведены в таблице ' +
        'справочно, нормативного предела у них нет.'
    ];
    if (d.noisy) notes.push('Внимание: превышен предел скорости на участке — ' +
      (d.loud || []).join(', ') + ' (' + f2(d.vMax) + ' м/с при пределе ' +
      f1(d.vLimit) + ' м/с). Требуется больший внутренний диаметр.');
    if (!d.pump) notes.push(d.hasGroup === false
      ? 'Внимание: встроенного насоса котла на это кольцо не хватает — требуется отдельная насосная группа радиаторного контура.'
      : 'Внимание: требуемый напор не обеспечивает ни один насос насосной группы — ' +
        'необходимо увеличить диаметр разводки или число веток.');
    if (d.hasGroup === false) notes.push('Насосной группы радиаторного контура в комплекте нет: ' +
      'циркуляцию обеспечивает встроенный насос котла, и ее сопротивление в кольцо не входит.');
    var nl1 = notesList(FR.l + 2.5, t1.bottom + 8, notes);
    body.push(nl1[0]);

    sheets.push(sheet({
      title: 'Гидравлический расчет системы отопления',
      titleSize: 5.19, titleY: 11.2,
      code: opts.code, sheet: fmtNo(start), body: body.join('') + t1.svg
    }));

    
    var devRows = (d.balance || []).map(function (r, i) {
      return [i + 1, r.room || 'Прибор ' + (i + 1), Math.round(r.watt), f2(r.flow),
        f1(r.dp), r.kv ? f2(r.kv) : '—',
        r.noSvl ? 'узел, по паспорту' : r.full ? 'открыт' : f1(r.turns).replace(',0', '') + ' об.'];
    });
    if (devRows.length) {
      var perSheet = Math.floor((275 - BODY_TOP - HEAD_H - 31) / ROW_H);
      var pages = [], page = [];
      devRows.forEach(function (r) {
        if (page.length >= perSheet) { pages.push(page); page = []; }
        page.push(r);
      });
      if (page.length) pages.push(page);
      pages.forEach(function (pageRows, idx) {
        var t2 = table(FR.l, BODY_TOP, HY_DEV_COLS, pageRows, {});
        var tail = '';
        if (idx === pages.length - 1) {
          tail += notesList(FR.l + 2.5, t2.bottom + 8, [
            'Настройка — обороты маховичка клапана от закрытого положения; «открыт» — клапан самого ' +
              'тяжелого кольца, его не зажимают.',
            'Kv — требуемая пропускная способность клапана, м³/ч: Kv = G х (100 / dP)^0,5, где dP — ' +
              'разница потерь этого кольца с самым тяжелым, кПа.'
          ])[0];
        }
        sheets.push(sheet({
          title: 'Настройка клапанов приборов отопления',
          titleSize: 5.19, titleY: 11.2,
          code: opts.code, sheet: fmtNo(start + sheets.length), body: t2.svg + tail
        }));
      });
    }
    return sheets;
  }

  
  
  
  
  
  
  var UH_MAN_COLS = [
    { w: 15, title: '№' },
    { w: 85, title: 'Коллектор', align: 'left' },
    { w: 22, title: 'Вых.' },
    { w: 40, title: 'G, м³/ч' },
    { w: 40, title: 'Петля, кПа' },
    { w: 40, title: 'Гребенка' },
    { w: 40, title: 'Клапан' },
    { w: 40, title: 'Транзит' },
    { w: 38, title: 'Треб., м', fill: true },
    { w: 35, title: 'Насос, м' }
  ];
  var UH_LOOP_COLS = [
    { w: 12, title: '№' },
    { w: 65, title: 'Коллектор', align: 'left' },
    { w: 100, title: 'Помещение (петля)', align: 'left' },
    { w: 38, title: 'S, м²' },
    { w: 36, title: 'L, м' },
    { w: 38, title: 'Q, Вт' },
    { w: 45, title: 'Расход, л/мин', fill: true },
    { w: 28, title: 'v, м/с' },
    { w: 33, title: 'Потери, кПа' }
  ];

   
 
 
 
 
 
 
 
 
  function ufhHydraulicsSheets(d, opts) {
    if (!d || !d.mans || !d.mans.length) return [];
    opts = opts || {};
    var f1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); };
    var f2 = function (v) { return (Math.round(v * 100) / 100).toFixed(2).replace('.', ','); };
    var sheets = [], start = opts.sheetStart || 1;
    var fmtNo = opts.num || function (v) { return String(v); };
    var worst = d.mans.filter(function (m) { return m.worst; })[0] || d.mans[0];

    
    var colA = [
      ['Температурный график', d.graph + ' °C, перепад ' + d.dT + ' K'],
      ['Труба петель', d.pipe],
      ['Площадь пола', f1(d.area) + ' м², петель ' + d.loopCount + ' шт.'],
      ['Трубы уложено', Math.round(d.meters) + ' м'],
      ['Тепловая нагрузка', d.Q + ' Вт'],
      ['Коллекторов', d.manCount + ' шт., расход ' + f2(d.flowTotal) + ' м³/ч']
    ];
    var colB = [
      ['Узел подмеса', d.node + ', Kvs ' + String(d.kvs).replace('.', ',')],
      ['Насос узла', d.pump],
      ['Расчетный коллектор', worst.label],
      ['Расход через него', f2(worst.flow) + ' м³/ч'],
      ['Требуемый напор', f1(worst.need) + ' м вод. ст.'],
      ['Насос дает', f1(worst.have) + ' м' + (worst.have > 0 && worst.need > 0
        ? ' — запас ' + Math.round((worst.have / worst.need - 1) * 100) + ' %' : '')]
    ];

    var LH = 4.75;
    var boxH = Math.max(colA.length, colB.length) * LH + 2.4;
    var body = [];
    body.push(rect(FR.l, BODY_TOP, FR.r - FR.l, boxH, LW.thin));
    var putCol = function (list, x) {
      var y = BODY_TOP + 4.0;
      list.forEach(function (r) {
        body.push(text(x, y, r[0] + ':', { weight: 'bold' }));
        body.push(text(x + 54, y, r[1]));
        y += LH;
      });
    };
    putCol(colA, FR.l + 2.5);
    putCol(colB, FR.l + 200);

    
    var ty = BODY_TOP + boxH + 8.5;
    body.push(text(FR.l + 2.5, ty - 2.4,
      'Таблица 1. Требуемый напор по коллекторам напольного отопления', { weight: 'bold' }));
    var manRows = d.mans.map(function (m, i) {
      return [i + 1, m.label + (m.worst ? ' — расчетный' : ''), m.outlets, f2(m.flow),
        f1(m.worstDp), f1(m.manDp), f1(m.dpValve), m.trDp > 0 ? f1(m.trDp) : '—',
        f1(m.need), f1(m.have) + (m.ok ? '' : ' !')];
    });
    var t1 = table(FR.l, ty, UH_MAN_COLS, manRows, {});

    
    var notes = [
      'Требуемый напор коллектора = (самая тяжелая петля + гребенка + смесительный клапан узла + ' +
        'транзит) х 1,15. Запас 15 % — на загрязнение петель и разброс паспортной кривой насоса.',
      'Гребенка (расходомер, шаровой кран, сервопривод) принята ' + f1(d.mans[0].manDp) + ' кПа. ' +
        'Смесительный клапан узла: (G / Kvs)² х 100 кПа при Kvs ' + String(d.kvs).replace('.', ',') + '.',
      'Расход петли: G = Q / (1,163 х ' + d.dT + '), л/мин — это и есть значение, которое ' +
        'выставляется на расходомере гребенки (таблица 2).',
      'Скорость в петле держится в пределах ' + f1(d.vMin) + '…' + f1(d.vLimit) + ' м/с: ниже нижней ' +
        'границы петля не выносит воздух, выше верхней — шумит. Потери петли не выше ' +
        d.loopDpMax + ' кПа.'
    ];
    (d.notes || []).forEach(function (t) { notes.push(t); });
    if (!d.ok) notes.push('Внимание: напора насоса на расчетный коллектор не хватает — ' +
      'разделите его на два или укоротите петли.');
    if (d.vMax > d.vLimit) notes.push('Внимание: скорость в петле ' + f2(d.vMax) +
      ' м/с выше предела ' + f1(d.vLimit) + ' м/с — петлю следует укоротить.');
    var nl2 = notesList(FR.l + 2.5, t1.bottom + 8, notes);
    body.push(nl2[0]);

    sheets.push(sheet({
      title: 'Гидравлический расчет напольного отопления',
      titleSize: 5.19, titleY: 11.2,
      code: opts.code, sheet: fmtNo(start), body: body.join('') + t1.svg
    }));

    
    var loopRows = d.loops.map(function (r, i) {
      return [i + 1, r.man, r.name, f1(r.area), Math.round(r.m), Math.round(r.Q),
        f2(r.flow), f2(r.v), f1(r.dp)];
    });
    if (loopRows.length) {
      var perSheet = Math.floor((275 - BODY_TOP - HEAD_H - 31) / ROW_H);
      var pages = [], page = [];
      loopRows.forEach(function (r) {
        if (page.length >= perSheet) { pages.push(page); page = []; }
        page.push(r);
      });
      if (page.length) pages.push(page);
      pages.forEach(function (pageRows, idx) {
        var t2 = table(FR.l, BODY_TOP, UH_LOOP_COLS, pageRows, {});
        var tail = '';
        if (idx === pages.length - 1) {
          tail += notesList(FR.l + 2.5, t2.bottom + 8, [
            'Расход — уставка расходомера гребенки, л/мин. Длина петли дана с учетом подъема концов ' +
              'к коллектору.',
            'Петли одного помещения, разделенные на несколько контуров, обозначены дробью (1/2, 2/2).'
          ])[0];
        }
        sheets.push(sheet({
          title: 'Настройка расходомеров напольного отопления',
          titleSize: 5.19, titleY: 11.2,
          code: opts.code, sheet: fmtNo(start + sheets.length), body: t2.svg + tail
        }));
      });
    }
    return sheets;
  }

   
 
 
 
 
 
 
 
 
 
 
 
  function mergeSpecItems(items, mapGroup) {
    var out = [], byKey = {}, merged = {};
    (items || []).forEach(function (i) {
      var g = i.group ? mapGroup(i.group) : i.group;
      if (g !== i.group) merged[g] = true;
      var unit = i.unit === 'шт' ? 'шт.' : (i.unit || 'шт.');
      var key = [i.sectionTitle || '', g || '', i.article || '', i.name || '', unit, i.isOpt ? 1 : 0].join('\u0001');
      if (byKey[key]) {
        byKey[key].q = Math.round((Number(byKey[key].q) + Number(i.q || 0)) * 100) / 100;
        return;
      }
      var copy = {};
      for (var k in i) copy[k] = i[k];
      copy.group = g;
      copy.q = Number(i.q || 0);
      byKey[key] = copy;
      out.push(copy);
    });
    
    
    var coll = function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''), 'ru', { numeric: true });
    };
    var res = [], i2 = 0;
    while (i2 < out.length) {
      var it = out[i2];
      if (!merged[it.group]) { res.push(it); i2++; continue; }
      
      var block = out.filter(function (x) {
        return x.group === it.group && x.sectionTitle === it.sectionTitle && !x._taken;
      });
      block.forEach(function (x) { x._taken = true; });
      block.sort(coll).forEach(function (x) { res.push(x); });
      while (i2 < out.length && out[i2]._taken) i2++;
    }
    res.forEach(function (x) { delete x._taken; });
    return res;
  }

  
   
 
 
 
 
 
 
  function fromEquipment(items, opts) {
    opts = opts || {};
    var rows = [], num = 0, lastSec = null, lastGroup = null;
    if (typeof opts.merge === 'function') items = mergeSpecItems(items, opts.merge);
    (items || []).forEach(function (i) {
      
      
      var cleanSec = function (v) {
        return String(v || '').replace(/^\s*\d+(\.\d+)*\.?\s*/, '').replace(/^\[(.*)\]$/, '$1').trim();
      };
      if (i.sectionTitle && i.sectionTitle !== lastSec) {
        rows.push({ section: cleanSec(i.sectionTitle) || i.sectionTitle });
        lastSec = i.sectionTitle;
        lastGroup = null;
      }
      if (i.group && i.group !== lastGroup) {
        
        if (i.group !== lastSec) rows.push({ section: cleanSec(i.group) || i.group });
        lastGroup = i.group;
      }
      num++;
      var unit = i.unit === 'шт' ? 'шт.' : (i.unit || 'шт.');
      rows.push([num, i.name, i.article || '', i.brand || '', unit, i.q,
        i.isOpt ? 'опция' : '']);
    });

    
    const capacity = Math.floor((275 - BODY_TOP - HEAD_H) / ROW_H);
    const lastCapacity = capacity - Math.ceil(SPEC_NOTE_H / ROW_H);
    const pages = [];
    let page = [];
    rows.forEach((row,i)=>{
      const reserve = row.section ? 2 : 1;
      if (page.length && (page.length + reserve > capacity ||
          (rows.length-i <= lastCapacity && page.length + rows.length-i > lastCapacity &&
           page.length >= lastCapacity-1 && !page[page.length-1].section))) {
        pages.push(page); page=[];
      }
      page.push(row);
    });
    if(page.length) pages.push(page);

    var start = opts.sheetStart || 1;
    var fmtNo = opts.num || function (v) { return String(v); };
    return pages.map(function (pageRows, idx) {
      var t = table(FR.l, BODY_TOP, SPEC_COLS, pageRows, { zebra: true });
      var body = t.svg;
      if (idx === pages.length - 1) body += specNote(FR.l + 2.5, t.bottom + 6);
      return sheet({
        title: opts.title || 'Спецификация оборудования и материалов',
        code: opts.code, sheet: fmtNo(start + idx), body: body
      });
    });
  }

  window.projectSheets = {
    A3: A3, FRAME: FRAME, FR: FR, ROW_H: ROW_H,
    sheet: sheet,
    table: table, specification: specification,
    fromEquipment: fromEquipment,
    titleSheet: titleSheet, generalData: generalData, generalNotes: generalNotes, setOrgLogo: setOrgLogo,
    roomDataSheets: roomDataSheets,
    heatLossSheets: heatLossSheets,
    hydraulicsSheets: hydraulicsSheets,
    ufhHydraulicsSheets: ufhHydraulicsSheets,
    text: text, cellText: cellText, cellLines: cellLines, line: line, rect: rect,
    
    
    fontFor: fontFor, FONT: FONT, FONT_LAT: FONT_LAT,
    SPEC_COLS: SPEC_COLS
  };
})();
