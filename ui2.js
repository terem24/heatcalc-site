 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {
  'use strict';
  if (window.UI2) return;

  var SVG = {
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    ring: '<circle cx="12" cy="12" r="8.5"/>',
    tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>'
  };
  function ico(name, cls, style) {
    return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24"' + (style ? ' style="' + style + '"' : '') + '>' + SVG[name] + '</svg>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function rub(n) { return Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ') + ' ₽'; }

  
  function findItem(id) {
    if (typeof catalog === 'undefined') return null;
    var keys = Object.keys(catalog);
    for (var k = 0; k < keys.length; k++) {
      var arr = catalog[keys[k]];
      if (!Array.isArray(arr)) continue;
      for (var j = 0; j < arr.length; j++) if (arr[j] && arr[j].id === id) return arr[j];
    }
    return null;
  }
  function firstOf(key) {
    var arr = typeof catalog !== 'undefined' && catalog[key];
    return Array.isArray(arr) ? arr.find(function (x) { return x && x.id && x.price; }) : null;
  }

  
  
  var partLabels = {
    "109.99.41.6": "Пресс-зажим H PRANDELLI 16 мм",
    "109.99.42.0": "Пресс-зажим H PRANDELLI 20 мм",
    "109.99.42.6": "Пресс-зажим H PRANDELLI 26 мм",
    "109.99.43.2": "Пресс-зажим H PRANDELLI 32 мм",
    "160.01.01.6": "Муфта обжимная PRANDELLI 16 мм",
    "160.01.02.0": "Муфта обжимная PRANDELLI 20 мм",
    "160.01.02.6": "Муфта обжимная PRANDELLI 26 мм",
    "160.01.03.2": "Муфта обжимная PRANDELLI 32 мм",
    "109.80.01.6": "Кольцо уплотнительное PRANDELLI 16 × 2,0 мм",
    "109.80.02.0": "Кольцо уплотнительное PRANDELLI 20 × 2,0 мм",
    "109.80.02.6": "Кольцо уплотнительное PRANDELLI 26 × 3,0 мм",
    "109.80.03.2": "Кольцо уплотнительное PRANDELLI 32 × 3,0 мм"
  };
  function productName(it) {
    var name = window.HcShortName ? window.HcShortName.of(it) : it.name;
    var sku = it.displaySku || it.id || '';
    if (/Эко-пресс REMS/i.test(it.name || '') && Object.prototype.hasOwnProperty.call(partLabels, sku)) name = partLabels[sku];
    if (!name && /^SMS-0917-0000(?:0[2-9]|1[0-3])$/.test(sku)) {
      name = 'Коллектор с расходомерами, ' + Number(sku.slice(-2)) + ' вых.';
    }
    if (name === 'Насос' && /^(?:RCP|SPC)-/.test(sku)) name = 'Насос циркуляционный';
    if (name === 'Переходник') {
      if (/^[RS]FA-0001-/.test(sku)) name = 'Переходник с наружной резьбой';
      var press = /^(?:RSS-102|SSS-202)([12])-/.exec(sku);
      if (press) {
        name = press[1] === '1' ? 'Пресс-переходник с наружной резьбой' : 'Пресс-переходник с внутренней резьбой';
      }
    }
    if (/^RIC-000[12]-/.test(sku)) name = (name || '').replace(/^Трубка /, 'Теплоизоляционная трубка ');
    if (/^RRS-2020-/.test(sku)) name = (name || '').replace(/^Стальной панельный /, 'Радиатор стальной панельный ');
    return esc(name || 'Оборудование');
  }
  function secTitle(t) { return String(t || '').replace(/^\s*[\d.]+\s*/, '').replace(/\s*\(.*$/, '') || 'Прочее'; }
  function noPhoto() {
    return '<span class="u-ph ph0" role="img" aria-label="Нет фотографии">' + ico('tool') + '</span>';
  }
  
  
  function namedExample(it, sku) {
    if (sku === "px_Настенное регулирующее крепление для рас" && /красное/i.test(it.name || '')) return 'analog-askon-red';
    var name = it.name || '';
    if (sku === '4' && /SW300L/i.test(name)) return 'shtil-sw300l';
    if (sku === '6' && /SW1000L/i.test(name)) return 'shtil-sw1000l';
    if (sku === '301' && /разбрызгиватель/i.test(name)) return 'belamos-301';
    if (sku === 'S422100005' && /фильтр/i.test(name)) return 'kiturami-filter';
    if (sku === '40' && /13\s*в\s*1/i.test(name)) return 'rommer-kit13';
    if (sku === '301' && /QUADRO/i.test(name) && /QV40-1750-5/i.test(name)) return 'analog-stout-quadro-5';
    if (sku === 'н/д' && /кронштейн/i.test(name) && /7[хx×]180/i.test(name)) return 'analog-rommer-7180';
    return '';
  }
  
  var exampleSkus = new Set([
    "4", "7", "8", "40",
    "50", "3150", "3224", "3250",
    "3255", "4002", "5212", "5229",
    "6274", "6321", "6354", "10000",
    "12303", "12305", "12307", "12309",
    "12312", "12314", "23238", "47563",
    "100115", "114510", "201545", "306248",
    "dhw_recirc_power", "S422100005", "I-1", "Eco 25.0 IER L",
    "SHQ-S3QQ-008050", "SVB-0010-000020", "0QN101YA", "0QN102YA",
    "0QN103YA", "0QN105YA", "0QN106YA", "M61843.28",
    "220049В", "F12160", "0DTO4ZYA", "0DTO7ZYA",
    "GA0G70E1CRU", "GA0G72E1CRU", "GA0G71E1CRU", "M010202FAA",
    "M010202FAAK", "25НТР2-ВТ", "1300212M", "P5104000Mm",
    "I-2 PLUS", "M42602.02", "Eco 12.5 IER L", "0DTC4YYA",
    "0DTC7YYA", "0DTF4YYA", "0DTF7YYA", "0DTF8YYA",
    "M45890.56", "M45841.56", "M45890.54WIRU", "M45841.54WIRU",
    "F11879", "0DAC4AYA", "0DAF4AYA", "0DAF7AYA",
    "0DAF8AYA", "RDG-0017-005002", "RPF-0001-32120220", "RCP-0002-2581801",
    "SRA-0110-180003", "22160.I.B", "ML00004766", "RPF-0003-40180380",
    "KN-902525", "SKU-0111-130401",
    "4013", "4015", "4023", "200112",
    "333487", "333489", "333491", "333492",
    "457115", "457116", "457117", "815600",
    "6505298", "100025032", "100040075", "**SFA-0037-300000",
    "px_Global", "Style Plus 500 - 2676 серый", "MT71412281", "MT71411961",
    "MT71411981", "MT71411181", "QC.05.03.0004.07", "QC.05.03.0004.09",
    "QC.05.03.0004.11", "QC.05.03.0004.13", "QC.05.03.0004.15", "QC.05.03.0004.16",
    "QC.05.03.0004.18", "QC.05.03.0004.22", "M27410.6", "M27410.1",
    "M66356.84RS15/6", "M61130.1", "M61853.09", "px_Настенное регулирующее крепление для рас",
    "300111050ЛП", "345111050ЛП", "WE-022086", "FD 9150",
    "FD 8985", "07-5807-000-9920", "05-0060-0087", "px_Разъем Т-образный для систем кабельного ",
    "BR-ABF-K", "КЛ-ББ", "МВ7080500200", "MB5054010050",
    "MB5052021000", "MB5052030220",
    "4017", "4019", "4050", "4051", "4052",
    "4063", "12135", "14634", "20410", "20440",
    "22410", "22440", "22453", "22460", "23440",
    "23460", "26079", "26082", "28767", "34825",
    "46778", "47564", "47566", "50715", "50716",
    "53464", "112725", "115755", "115945", "306257",
    "333488", "333490", "333493", "333494", "333495",
    "457111", "475631", "602227", "602272", "620200",
    "656532", "828015", "828018", "828022", "828028",
    "828035", "855822", "881835", "881875", "910990",
    "1181462", "1181463", "1404362", "1407152", "1407153",
    "1440011", "1440019", "3130004", "3130005", "3870010",
    "3870030", "6253606", "6505294", "7206401", "7722582",
    "10004679", "10017685", "10021537", "10026450", "10026881",
    "10050971", "10051822", "10052038", "10079030", "10081351",
    "60155090", "67790250", "69182700", "69182701", "141301834",
    "1531150000", "1831150000", "SCR-6010-000024", "SCR-8125-001500", "SCR-8125-002000",
    "SCR-8125-700500", "SCR-8125-701000", "SCR-8012-800001", "SCR-8012-700250", "SCR-8012-700500",
    "SCR-8012-701000", "SCR-8012-800011", "SCR-8012-800021", "SCR-1116-000751", "SCR-8080-800001",
    "SCR-0080-000045", "SCR-0080-000190", "SCR-8080-000002", "SCR-8080-000004", "SCR-8080-000005",
    "SCR-8080-000006", "SCR-8080-800002", "SCR-8080-800011", "SCR-8080-800012", "SCR-8080-800021",
    "SCR-8080-800022", "SDG-0001-002504", "SDG-0003-002504", "SSN4040", "MVA20-1-010-C",
    "PEXpress 16/20", "PEXpress 25/32", "SFT-0032-001275*", "SFT-0051-000001*", "SFT-0053-000012*",
    "SFT-0053-000034*", "**SFA-0037-100000", "**SFA-0037-200000", "SVS-0001-003025", "SVS-0001-003032",
    "SVS-0001-016015", "SVS-0003-008020", "SVS-0003-010020", "SVS-0003-006025", "SVS-0003-008025",
    "SVS-0003-010025", "SVS-0007-000015", "STE-0004-000133", "SAC-0020-400150", "SAC-0020-400200",
    "SAC-0022-300000", "SAC-0022-601000", "008-9682", "6105500209", "3.80001",
    "3.80002", "3.80003", "STW-0002-001500", "STW-0002-002000", "STW-0002-003000",
    "V42500S", "SIM-1006-801615", "SMN-0010-000015", "RPT-0003-060100", "WGN",
    "RDG-0019-000006", "RDG-0019-000007", "RDG-0019-000008", "RCA-0080-100090", "RCA-8125-002000",
    "px_Ниппель межсекционный 1\" (ALPHA, VEGA)", "px_Комплект из 4-х прокладок O-Ring 1\" для ", "*SFA-0031-000025", "RSP-1003-000007", "RSP-1004-000007",
    "RCA-6010-701751", "Global Sebino 2000 6", "VOX – R 500", "px_KIT 1/2 Присоединительный набор для ради", "px_KIT 3/4 Присоединительный набор для ради",
    "px_Переходник с прокладкой 1/4'' (SN - левы", "px_Клапан выпуска воздуха автомат (левый 1\"", "px_Кронштейн с дюбелем 195 мм (цвет cod.07 ", "px_Кронштейн с дюбелем 195 мм (цвет cod.08 ", "D105203701 03",
    "D205203702", "KMT71405951", "KMT71405981", "MT71414061", "MT71414031",
    "MT71414051", "MT76785890", "3.030033", "3.030034", "GCBY6KYA",
    "GCBY8KYA", "GCBY9KYA", "GCBG82YA", "GCBG92YA", "05.59.214",
    "M27409.3", "M45101.762", "M66832.36WIRU", "M45890.5EARU", "M45841.5EARU",
    "M45811.20", "M45811.30", "M66814.36WI", "M60364.503", "SP8041",
    "M61840", "M61851", "M61861", "M61855.4", "M61810.83",
    "M61840.10", "M66625.2", "M43.550D", "M66306.384", "RP-3",
    "ec01043", "25М/125/40/3", "25М/125/40/5", "25М/125/40/6", "25М/125/40/7",
    "32М/125/50/2", "32М/125/50/4", "32М/125/50/5", "25М/125/40/2+1", "25М/125/40/3+1",
    "25М/125/40/3+2", "25М/125/40/4+1", "25М/125/40/4+2", "25М/125/40/4+3", "25М/125/40/5+2",
    "32М/125/50/4+3", "25М/125/40/2D", "25М/125/40/3D", "25М/125/40/4D", "25М/125/40/5D",
    "32М/125/40/4D", "32М/125/40/6D", "40F/125/40/9D", "32М/125/40/4+2D", "carbo.15.41",
    "carbo.40.41", "hydro.40", "1-2-1205-0007", "1-2-2702-0076", "0-16-2450",
    "0-16-2556", "XF70", "px_Кольцо уплотнительное на штуцер", "*ОГС15932", "6136001030",
    "109.99.41.6", "109.99.42.0", "109.99.42.6", "109.99.43.2", "160.01.01.6",
    "160.01.02.0", "160.01.02.6", "160.01.03.2", "109.80.01.6", "109.80.02.0",
    "109.80.02.6", "109.80.03.2", "*ARL1300320", "*ARL1300430", "*ARL2400434",
    "*ARL2103101", "*ARL2103202", "*ARL2104202", "*ARL2104303", "*ARL2110404",
    "*ARL3803100", "SNK020KLXX", "SNK020KPXX", "SNKP020XXX", "SNKK020XXX",
    "SKS040P20X", "SNSI06325X", "9000006320", "9000006325", "9000006332",
    "9000006340", "9000006350", "9000050112", "9822200020", "9888002012",
    "9888002034", "9888002534", "9888002501", "9300322025", "9000004040",
    "9000001140", "11331693200", "11331793180", "11331893100", "11380621001",
    "AM101/1120-3:1 M71-VE-01", "AM101/1120-4:1 M570-VE-01", "AM101/1120-4:1 M571-VE-01", "AM101/1120-4:1 M578-VE-01", "AM101/1120-4:1 M670-VE-01",
    "AM101/1120-4:1 M671-VE-01", "AM101/1120-4:1 M678-VE-01", "V0056-ND", "140901534*", "SSFL1501/2NEF",
    "526005.С", "ZHWC DR TK", "22110.I.B", "ZB-050", "ZB-110",
    "WE-136504", "26081T", "03300019", "03300024", "03300029",
    "LD 47.142.1.15P", "LD 47.142.1.20P", "LD 47.241.1.15P", "LD 47.306.25 W", "LD 47.241.1.15PW",
    "LD 47.241.1.20PW", "LD 47.242.1.15PW", "LD 47.242.1.20PW", "LD 44.345.15", "LD 46.526.1.15",
    "LD 44.352.15.20", "LD 58.110.1.15 M02", "LD 58.110.1.20", "LD 58.100.25", "LD 58.110.1.32",
    "FA 2389 12300", "FA 2389 12600", "6533008R", "EFXT1102ACU*", "EPRADH2/0B",
    "*EFRM2014/8TKRAL", "*EFRP2011/6TKRAL", "*EFRM3013/2TKRAL", "EFXR2015SU*", "**BCA-PB25/2,3",
    "FV+RH 90A25-FPC PE", "FV+RH200A90-FPC PE", "*4640107333708", "1/2", "BR-ABF-SS",
    "px_MiniPlus-FF06, промываемый фильтр тонкой", "Т1000ФК2З", "px_MANIERO-295 71 М Пульт управления QA/50B", "px_MANIERO-295 72 QA/60С-пульт управления д", "px_MANIERO-295 73 QA/61С-пульт управления д",
    "px_MANIERO-295 74 Пульт управления QA/62С 0", "px_LWR002527013 Кабельная муфта GT-2 4-6 mm", "px_LWR002527012 Кабельная муфта GPS-1.3M (4", "px_SPERONI7105986 Реле откл. при пониженном", "px_SPRN007104269 Шланг в металлической опле",
    "px_SPRN007108207 Шланг в металлической опле", "px_SPRN007108201 Шланг сантехнический 1\" M/", "px_SPRN007108202 Шланг сантехнический 1\" M/", "px_SPRN007108203 Шланг сантехнический 1 1/4", "px_SPRN007108204 Шланг сантехнический 1 1/4",
    "К+22030Р", "100037094300", "TI-900", "MB10110045V4", "ПромПульс",
    "MB2021040010R",
  ]);
  function exampleSku(it) {
    var sku = String(it.displaySku || it.id || '');
    if ((it.imgRef && it.imgRef !== sku) || (it.imgId && it.imgId !== sku)) return '';
    return namedExample(it, sku) || (exampleSkus.has(sku) ? sku : '');
  }
  function photoCaption(it, fallback) {
    var brand = esc(it.brand || fallback || '');
    return exampleSku(it) ? (brand ? brand + ' · ' : '') + 'Фото аналога' : brand;
  }
  function imgHtml(it) {
    
    var sku = it.displaySku || it.id || '';
    var cabinet = '';
    if (/^SCC-1003-0000(?:13|45)$/.test(sku)) cabinet = sku;
    if (/^SSC-0004-(?:000045|000067|000810|001112|001316|001718|001920)$/.test(sku)) {
      cabinet = sku.replace('SSC-0004-', 'SCC-0001-');
    }
    var ids = [cabinet, exampleSku(it), it.imgRef, it.imgId, it.displaySku, it.id].map(function (id) {
      return id === 'МУ-25М' ? 'ASKON-MU-25M' : id;
    }).filter(function (id) {
      return id && id !== 'нет' && !/^(rec|custom|user)_/.test(id);
    });
    if (!ids.length) return noPhoto();
    
    
    var urls = [];
    new Set(ids).forEach(function (id) {
      var name = encodeURIComponent(id);
      if (/[*/":]/.test(id)) {
        var file = 'sku_' + name.replace(/_/g, '_5F').replace(/\*/g, '_2A').replace(/%/g, '_');
        urls.push('img/' + file + '.jpg');
      }
      urls.push('img/' + name + '.jpg');
    });
    return '<img class="u-ph" src="' + esc(urls.shift()) + '" data-fallback="' + esc(urls.join(' ')) +
      '" alt="" loading="lazy" decoding="async" onerror="UI2.noImg(this)">';
  }

  
  function parseText(text) {
    var t = ' ' + String(text || '').toLowerCase().replace(/ё/g, 'е') + ' ';
    var p = { area: null, floors: null, city: null, fuel: null, rad: null, tp: null, hw: null, liters: null, flat: false };
    var src = {};
    var m = t.match(/(\d{2,4}(?:[.,]\d)?)\s*(?:м\s*2|м²|кв\.?\s*м|квадрат|метр)/);
    if (m) { p.area = Math.round(parseFloat(m[1].replace(',', '.'))); src.area = 1; }
    if (/квартир/.test(t)) { p.flat = true; }
    m = t.match(/(\d)\s*-?\s*(?:х\s*)?этаж/);
    if (m) { p.floors = Math.min(2, Math.max(1, +m[1])); src.floors = 1; }
    else if (/двух\s*этаж|2\s*этажа/.test(t)) { p.floors = 2; src.floors = 1; }
    else if (/одно\s*этаж/.test(t)) { p.floors = 1; src.floors = 1; }
    
    
    var t2 = t.replace(/газо(?:бетон|силикат|блок)\S*/g, ' ');
    var noGas = /(?:без|нет)\s+газ|газа?\s+нет/.test(t2);
    var hasGas = !noGas && /газ/.test(t2), hasEl = /электр/.test(t2);
    if (hasGas || hasEl) { p.fuel = hasGas && hasEl ? 'both' : hasGas ? 'gas' : 'el'; src.fuel = 1; }
    else if (noGas) { p.fuel = 'el'; src.fuel = 1; }
    var noRad = /без\s+(?:радиатор|батаре)|(?:радиаторов|батарей)\s+нет/.test(t);
    var noTp = /без\s+тепл\S*\s+пол|теплого\s+пола\s+нет/.test(t);
    if (!noRad && (/радиатор|батаре/.test(t) || noTp)) { p.rad = true; src.sys = 1; }
    if (!noTp && (/тепл\S*\s+пол/.test(t) || noRad)) { p.tp = true; src.sys = 1; }
    if (/бойлер|водонагрев|горяч/.test(t)) { p.hw = true; src.hw = 1; }
    var noHw = /без\s+(?:горяч|бойлер|водонагрев|гвс)|(?:бойлера|горячей воды|гвс)\s+нет/.test(t);
    m = t.match(/(?:^|[^0-9])(1000|[1-9]\d{1,2})\s*(?:л|литр(?:а|ов)?)(?![а-я])/);
    if (noHw) { p.hw = false; src.hw = 1; }
    else if (m && /бойлер|водонагрев|горяч|гвс/.test(t)) { p.liters = +m[1]; src.hw = 1; p.hw = true; }
    
    if (/подмосков|московск\S* обл/.test(t)) { p.city = 'Москва'; p.cityLabel = 'Московская обл.'; src.city = 1; }
    else if (typeof CITIES_DB !== 'undefined') {
      var best = null;
      CITIES_DB.forEach(function (c) {
        var nm = String(c.name || '').toLowerCase().replace(/ё/g, 'е');
        if (nm.length < 4) return;
        var stem = nm.length > 6 ? nm.slice(0, nm.length - 2) : nm.slice(0, nm.length - 1);
        var re = new RegExp('(^|[^а-я])' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        if (re.test(t) && (!best || nm.length > best.name.length)) best = c;
      });
      if (best) { p.city = best.name; src.city = 1; }
    }
    p.src = src;
    return p;
  }

  
  function fuelsOf(f) { return f === 'both' ? ['gas', 'el'] : f === 'el' ? ['el'] : ['gas']; }
  
  var AREA_MIN = 20;
  function areaMax() { var a = typeof UI2 !== "undefined" && UI2.app; return (a && a.MAX_AREA) || 360; }
  function clampArea(v) { v = Math.round(+v || 0); return v > 0 ? Math.min(areaMax(), Math.max(AREA_MIN, v)) : 0; }
  
  function findCity(name) {
    if (typeof CITIES_DB === 'undefined' || !name) return null;
    var key = String(name).trim().toLowerCase();
    if (!key) return null;
    return CITIES_DB.find(function (c) { return String(c.name).toLowerCase() === key; })
      || CITIES_DB.find(function (c) { return String(c.name).toLowerCase().indexOf(key) === 0; }) || null;
  }
  function fuelText(f) { return f === 'both' ? 'газ и электрокотёл' : f === 'el' ? 'электричество' : 'газ'; }

  
  var UI2 = {
    app: null, step: 1, text: '', p: null, snap: null, saveOrig: null, open: false, result: null, _calcT: null,

    noImg: function (el) {
      var urls = el.dataset.fallback;
      if (!urls) { el.outerHTML = noPhoto(); return; }
      var rest = urls.split(' ');
      var next = rest.shift();
      el.dataset.fallback = rest.join(' ');
      el.src = next;
    },
    mount: function (app) {
      this.app = app;
      this.customer = !!app._ui2Customer;
      if (app._ui2Offer && this.open) this.close(false);
      if (!this.customer) this.pill(!!app._ui2Offer);
      else { var pill = document.querySelector('.ui2-pill'); if (pill) pill.remove(); }
      if (this.customer && app._ui2Auto && !this.open && !this._autoOpened) { this._autoOpened = true; this.show(); return; }
      try {
        var q = new URLSearchParams(location.search).get('ui2');
        var fin = new URLSearchParams(location.search).get('final');
        if (q === '1' && !this.open && !this._autoOpened) {
          this._autoOpened = true; this.show();
          if (fin && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fin)) this.openFinal(fin);
        }
      } catch (e) { }
    },
    
    
    pill: function (offer) {
      var old = document.querySelector('.ui2-pill'); if (old) old.remove();
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'ui2-pill';
      b.innerHTML = ico('spark') + (offer ? 'Новый вид' : 'Новый дизайн');
      b.title = offer ? 'Вернуться в новый вид' : 'Новый дизайн для покупателя (тест, видят только администраторы)';
      b.onclick = function () { offer ? UI2.returnToNew() : UI2.show(); };
      document.body.appendChild(b);
    },
    returnToNew: function () {
      try { localStorage.removeItem(this.app.ui2PrefKey()); } catch (e) { }
      var b = document.querySelector('.ui2-pill'); if (b) b.remove();
      this.app._ui2Offer = false; this.app._ui2Customer = true; this.customer = true;
      this.step = 1; this.show();
    },
    destroy: function () {
      if (this.open) this.close(false);
      this._autoOpened = false;
      var b = document.querySelector('.ui2-pill'); if (b) b.remove();
    },

    
    
    restoreCalc: function () {
      var live = this.app.state, saved = JSON.parse(this.snap);
      ['tgUser', 'accountType', 'distributorId', 'distributorInfo'].forEach(function (key) {
        saved[key] = live[key];
      });
      this.app.state = saved;
    },
    
    show: function () {
      var app = this.app; if (!app || this.open) return;
      this.snap = JSON.stringify(app.state);
      this.saveOrig = app.saveState;
      app.saveState = function () { };
      this.open = true;
      var root = document.createElement('div');
      root.id = 'ui2';
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', 'Новый дизайн');
      document.body.appendChild(root);
      document.documentElement.style.overflow = 'hidden';
      document.documentElement.classList.add('ui2-open');
      try { if (window.Tour && Tour.stop) Tour.stop(); } catch (e) { }
      this._onResize = this._onResize || function () { UI2.fitSoon(); };
      window.addEventListener('resize', this._onResize);
      root.addEventListener('input', this._onResize);
      try { this._mo = new MutationObserver(this._onResize); this._mo.observe(root, { childList: true, subtree: true }); } catch (e) { }
      
      if (this.customer) { try { app.closeAuthModal(); } catch (e) { } }
      this.step = 1;
      if (this.customer && !app.state.tgUser && !this.text) {
        try { this.text = sessionStorage.getItem('hc_guest_house') || ''; } catch (e) { }
      }
      this.render();
    },
    close: function (keep) {
      var app = this.app; if (!app || !this.open) return;
      clearTimeout(this._calcT);
      window.removeEventListener('resize', this._onResize); if (this._mo) { this._mo.disconnect(); this._mo = null; }
      if (!keep) {
        try { this.restoreCalc(); } catch (e) { }
      }
      
      if (this._theme) { try { app.state.themeMode = this._theme; app.applyTheme(); } catch (e) { } }
      app.saveState = this.saveOrig;
      this.open = false;
      var root = document.getElementById('ui2'); if (root) root.remove();
      document.documentElement.style.overflow = '';
      document.documentElement.classList.remove('ui2-open');
      try { app.render(); } catch (e) { console.warn('[новый дизайн] render', e); }
      if (keep || this._theme) { try { app.saveState(); } catch (e) { } }
      this._theme = null;
    },
    keepInCalc: async function () {
      var ok = await this.app.confirm('Открыть этот расчёт в обычном калькуляторе? Текущая смета будет заменена.');
      if (ok) { this.track('open_calc'); this.close(true); }
    },

    
    toNormal: async function () {
      if (this.customer && this.fin && this.fin.id) {
        try { localStorage.setItem('hc_ui2_final', this.fin.id); } catch (e) { }
        location.href = 'invoice.html?id=' + encodeURIComponent(this.fin.id); return;
      }
      this.track('to_classic');
      if (this.step < 2 || !this.p || !this.result || this.result.error) { this.rememberClassic(); this.close(false); this.offerBack(); return; }
      var ans = await this.app.confirmChoice('Дом ' + this.p.area + ' м²: параметры и смета. Текущая смета в калькуляторе будет заменена.',
        'Перенести этот расчёт в обычный вид?', 'Перенести расчёт', 'Нет, вернуть как было');
      if (ans === true) { this.rememberClassic(); this.close(true); this.offerBack(); }
      else if (ans === false) { this.rememberClassic(); this.close(false); this.offerBack(); }
    },
    
    offerBack: function () {
      if (!this.customer) return;
      this.app._guestEstimate = false;
      this.customer = false; this.app._ui2Customer = false; this.app._ui2Offer = true;
      this.pill(true);
      if (!this.app.state.tgUser) this.app.showAuthModal();
    },
    
    rememberClassic: function () {
      if (!this.customer) return;
      try { localStorage.setItem(this.app.ui2PrefKey(), 'classic'); } catch (e) { }
    },
    
    toggleTheme: function () {
      var app = this.app, mode = document.body.classList.contains('dark-mode') ? 'light' : 'dark';
      this._theme = mode;
      try {
        var sn = JSON.parse(this.snap); sn.themeMode = mode; this.snap = JSON.stringify(sn);
        app.state.themeMode = mode; app.applyTheme();
      } catch (e) { document.body.classList.toggle('dark-mode', mode === 'dark'); }
      this.render();
    },

    
    track: function (ev, value, lead) {
      try { if (this.app && this.app.uiEvent) this.app.uiEvent(ev, value, this.regionOf(), lead); } catch (e) { }
    },
    go: function (n) {
      if (n === 3 && this.step !== 3) this._trkEst = true;
      if (n === 4 && this.step !== 4) this.track('lead_open');
      this.step = n; this.render(); var r = document.getElementById('ui2'); if (r) r.scrollTop = 0;
    },

    head: function () {
      var prog = '';
      if (this.step > 1) {
        prog = '<div class="u-progress" aria-label="Шаг ' + this.step + ' из 6">';
        for (var i = 1; i <= 6; i++) prog += '<i class="' + (i <= this.step ? 'on' : '') + '"></i>';
        prog += '</div>';
      }
      return '<header class="u-head"><a class="u-logo d" onclick="UI2.go(1)">HeatCalc</a>' + prog +
        '<button type="button" class="u-theme" aria-label="Светлая или тёмная тема" onclick="UI2.toggleTheme()">' + ico(document.body.classList.contains('dark-mode') ? 'sun' : 'moon', '', 'width:18px;height:18px') + '</button>' +
        (this.customer && this.fin && this.fin.id ? '' : '<button type="button" class="u-close" onclick="UI2.toNormal()">По комнатам</button>') + '</header>';
    },
    render: function () {
      var root = document.getElementById('ui2'); if (!root) return;
      var body = this.step === 1 ? this.viewStart() : this.step === 2 ? this.viewParams() : this.step === 3 ? this.viewEstimate() : this.step === 4 ? this.viewLead() : this.step === 5 ? this.viewSent() : this.viewFinal();
      root.innerHTML = this.head() + '<div class="u-wrap">' + body + '</div>';
      if (this.step === 1) {
        var ta = root.querySelector('textarea');
        if (ta) { ta.value = this.text; ta.focus(); this.onType(ta); }
      }
      if (this.step === 2 || this.step === 3) this.calc();
      this.fit();
    },
    
    
    
    fit: function () {
      var root = document.getElementById('ui2'); if (!root) return;
      var w = root.querySelector('.u-wrap'); if (!w) return;
      w.style.zoom = '';
      if ([1, 2, 4, 5].indexOf(this.step) < 0 || window.innerWidth <= 700) return;
      var head = root.querySelector('.u-head');
      var avail = root.clientHeight - (head ? head.offsetHeight : 0) - 4;
      var need = w.scrollHeight;
      if (avail > 100 && need > avail) w.style.zoom = String(Math.max(0.55, Math.floor(avail / need * 100) / 100));
    },
    fitSoon: function () {
      var self = this;
      if (this._fitT) return;
      this._fitT = requestAnimationFrame(function () { self._fitT = 0; self.fit(); });
    },

    
    viewStart: function () {
      var shelf = [
        ['Газовый котёл', findItem('GE0Q6RE0CRU') || firstOf('boilers_gas')],
        ['Бойлер', findItem('SWH-2110-000150') || firstOf('tanks_optibase')],
        ['Радиатор', findItem('SRB-0320-050010') || firstOf('rads')],
        ['Коллектор', firstOf('manifolds')]
      ];
      var tiles = shelf.map(function (entry) {
        var it = entry[1]; if (!it) return '';
        return '<div class="u-tile">' + imgHtml(it) + '<div><div class="u-tn">' + entry[0] + '</div>' +
          '<div class="u-tb">' + photoCaption(it, 'STOUT') + '</div><div class="u-tp">' + rub(it.price) + '</div></div></div>';
      }).join('');
      var chips = [
        ['160 м², газ, радиаторы', 'Дом 160 м² в Подмосковье, газ, радиаторы, бойлер 150 л'],
        ['120 м², тёплый пол', 'Дом 120 м², электричество, тёплый пол'],
        ['200 м², 2 этажа, газ', 'Дом 200 м², 2 этажа, газ, Екатеринбург']
      ];
      return '<section class="u-start">' +
        '<div class="u-eyebrow">Новый расчёт</div>' +
        '<h1>Расскажите о доме.<br><span>Смету соберём сами.</span></h1>' +
        '<div class="u-compose"><div class="u-glow"></div><div class="u-compose-in">' +
        '<textarea rows="2" placeholder="' + (window.matchMedia && matchMedia('(max-width: 900px)').matches ? 'Дом 160 м², газ, радиаторы' : 'Например: дом 160 м² в Подмосковье, газовый котёл, радиаторы и бойлер на 150 литров') + '" oninput="UI2.onType(this)" onkeydown="UI2.onKey(event)"></textarea>' +
        '<div class="u-compose-bar"><span class="u-sub u-hide-m">Площадь, город, газ или электричество, радиаторы или тёплый пол</span>' +
        '<button type="button" class="u-send" id="ui2-send" aria-label="Посчитать" onclick="UI2.submit()">' + ico('up', '', 'stroke-width:2.2') + '</button></div>' +
        '</div></div>' +
        '<div class="u-chips">' + chips.map(function (c) { return '<button type="button" class="u-chip" data-t="' + esc(c[1]) + '" onclick="UI2.chip(this)">' + esc(c[0]) + '</button>'; }).join('') + '</div>' +
        (this.customer && !this.app.state.tgUser && window.HCPath && HCPath.lead() ? '<div class="hc-u-route"><button type="button" class="hc-main" onclick="HCPath.start()">Составить смету клиенту →</button><small>Параметры дома без регистрации · выгрузка от 499 ₽</small><div class="hc-samples"><a target="_blank" rel="noopener" href="/sample-heatcalc.pdf">Пример PDF ↗</a><a href="/sample-heatcalc.xlsx" download>Excel ↓</a><a href="/dom/?src=home">Бюджет для себя ↗</a></div></div>' : '') +
        '<a class="u-manual" onclick="UI2.manual()">Заполнить вручную ›</a>' +
        '<div class="u-shelf"><div class="u-shelf-head"><b>Подбираем из реального каталога</b><span class="u-hide-m">4 700+ позиций · STOUT, ROMMER, Haier, BAXI, Vaillant</span></div>' +
        '<div class="u-tiles">' + tiles + '</div></div>' +
        '</section>';
    },
    onType: function (ta) {
      this.text = ta.value;
      if (this.customer && !this.app.state.tgUser) {
        try { sessionStorage.setItem('hc_guest_house', this.text.slice(0, 2000)); } catch (e) { }
      }
      var b = document.getElementById('ui2-send'); if (b) b.disabled = !ta.value.trim();
      ta.style.height = 'auto'; ta.style.height = Math.min(220, Math.max(64, ta.scrollHeight)) + 'px';
    },
    onKey: function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.submit(); } },
    chip: function (el) { this.text = el.getAttribute('data-t') || el.textContent; this.submit(); },
    manual: function () { this.text = ''; this.p = this.withDefaults(parseText('')); this.go(2); this.track('described'); },
    submit: function () {
      if (!this.text.trim()) return;
      this.p = this.withDefaults(parseText(this.text));
      this.go(2);
      this.track('described');
    },
    
    withDefaults: function (p) {
      if (p.area) { var a = clampArea(p.area); if (a !== p.area) { p.area = a; if (p.src) delete p.src.area; } }
      if (!p.area) p.area = 120;
      if (!p.floors) p.floors = p.area > 180 ? 2 : 1;
      if (!p.fuel) p.fuel = 'gas';
      if (p.rad == null && p.tp == null) { p.rad = true; p.tp = false; }
      p.rad = !!p.rad; p.tp = !!p.tp;
      if (p.hw == null) p.hw = true;
      if (!p.city) { var sc = this.app && this.app.state.selectedCity; p.city = sc && sc.name ? sc.name : 'Москва'; }
      return p;
    },

    
    viewParams: function () {
      var p = this.p, s = p.src || {};
      var ai = function (k) { return s[k] ? ico('spark', 'u-ai') : ''; };
      var ok = p.ok || {};
      var warn = function (k) { return s[k] || ok[k] ? '' : ' warn'; };
      var note = function (k) { return s[k] || ok[k] ? '' : '<button type="button" class="u-note" onclick="UI2.accept(\'' + k + '\')">по умолчанию · подтвердить</button>'; };
      var seg = function (field, opts) {
        return '<div class="u-seg">' + opts.map(function (o) {
          return '<button type="button" class="' + (String(p[field]) === String(o[0]) ? 'on' : '') + '" onclick="UI2.set(\'' + field + '\',' + JSON.stringify(o[0]).replace(/"/g, '&quot;') + ')">' + o[1] + '</button>';
        }).join('') + '</div>';
      };
      var cityList = typeof CITIES_DB !== 'undefined' ? CITIES_DB.map(function (c) { return '<option value="' + esc(c.name) + '">'; }).join('') : '';
      var sysVal = p.rad && p.tp ? 'both' : p.tp ? 'tp' : 'rad';
      var parsedAny = Object.keys(s).length > 0;
      return '<div class="u-cols"><div>' +
        '<a class="u-back" onclick="UI2.go(1)">' + ico('back', '', 'width:16px;height:16px;stroke-width:2.2') + 'Назад</a>' +
        '<h1>' + (parsedAny ? 'Вот что я понял.' : 'Пара вопросов о доме.') + '<br><span>Остальное посчитаю сам.</span></h1>' +
        (p.flat ? '<div class="u-hint u-sub" style="margin-left:0">Квартиры в новом виде пока не считаются — посчитаю как дом.</div>' : '') +
        '<div class="u-cap">Дом</div><div class="u-grp">' +
        '<div class="u-rw' + warn('area') + '">Площадь' + note('area') + '<span class="u-val">' + ai('area') + '<input class="u-num" type="number" min="' + AREA_MIN + '" max="' + areaMax() + '" value="' + p.area + '" onchange="UI2.set(\'area\', this.value)"> м²</span></div>' +
        '<div class="u-rw' + warn('floors') + '">Этажей' + note('floors') + '<span class="u-val">' + ai('floors') + seg('floors', [[1, '1'], [2, '2']]) + '</span></div>' +
        '<div class="u-rw' + (p.cityBad ? ' warn' : warn('city')) + '">Город' + (p.cityBad ? '<span class="u-note">нет в списке, считаю по Москве</span>' : note('city')) + '<span class="u-val">' + ai('city') + '<input class="u-text" list="ui2-cities" value="' + esc(p.city) + '" onchange="UI2.set(\'city\', this.value)"></span></div>' +
        '</div><datalist id="ui2-cities">' + cityList + '</datalist>' +
        '<div class="u-cap">Тепло и вода</div><div class="u-grp">' +
        '<div class="u-rw' + warn('fuel') + '">Котёл' + note('fuel') + '<span class="u-val">' + ai('fuel') + seg('fuel', [['gas', 'Газ'], ['el', 'Электро'], ['both', 'Оба']]) + '</span></div>' +
        '<div class="u-rw' + warn('sys') + '">Отопление' + note('sys') + '<span class="u-val">' + ai('sys') +
        '<div class="u-seg">' + [['rad', 'Радиаторы'], ['tp', 'Тёплый пол'], ['both', 'Оба']].map(function (o) {
          return '<button type="button" class="' + (sysVal === o[0] ? 'on' : '') + '" onclick="UI2.setSys(\'' + o[0] + '\')">' + o[1] + '</button>';
        }).join('') + '</div></span></div>' +
        '<div class="u-rw' + warn('hw') + '">Горячая вода' + note('hw') + '<span class="u-val">' + ai('hw') + seg('hw', [[true, 'Бойлер'], [false, 'Не нужна']]) + '</span></div>' +
        (p.hw ? '<div class="u-rw">Объём бойлера<span class="u-val"><input aria-label="Объём бойлера" class="u-num" type="number" min="10" max="1000" placeholder="Авто" value="' + (p.liters || '') + '" onchange="UI2.set(\'liters\', this.value)"> л</span></div>' : '') +
        '</div>' +
        (parsedAny ? '<div class="u-hint u-sub">' + ico('spark', 'u-ai') + 'взято из вашего описания, можно изменить</div>' : '') +
        '</div>' +
        '<aside class="u-card" id="ui2-card">' + this.cardHtml() + '</aside></div>';
    },
    cardHtml: function () {
      var r = this.result;
      if (!r) return '<div class="u-sub">Считаю…</div>';
      if (r.error) return '<div class="u-empty">Не получилось посчитать: ' + esc(r.error) + '</div>';
      var top = r.items.slice().sort(function (a, b) { return (b.sum || 0) - (a.sum || 0); }).slice(0, 4);
      var mon = this.montageOn();
      return '<div class="u-sub" style="font-weight:500">' + (mon ? 'Предварительно' : 'Оборудование, предварительно') + '</div>' +
        '<div class="u-total d">' + rub(mon ? r.total : r.eq) + '</div>' +
        '<div class="u-sub" style="font-size:14px">' + (mon ? 'Оборудование ' + rub(r.eq) + ' · Монтаж ' + rub(r.works) : 'Монтажа в вашем регионе пока нет') + '</div>' +
        '<div class="u-list" style="margin-top:16px">' + top.map(function (it) {
          return '<div class="u-pr">' + imgHtml(it) + '<div class="u-pmeta"><div class="u-pn">' + productName(it) + '</div><div class="u-sub">' + photoCaption(it) + (it.q > 1 ? ' · ' + it.q + ' ' + esc(it.unit || 'шт') : '') + '</div></div><div class="u-ps">' + rub(it.sum) + '</div></div>';
        }).join('') +
        (r.items.length > 4 ? '<div class="u-sub" style="padding-top:8px">Ещё ' + (r.items.length - 4) + ' позиций</div>' : '') + '</div>' +
        '<button type="button" class="u-cta" onclick="UI2.go(3)">Открыть смету</button>';
    },
    set: function (k, v) {
      var p = this.p;
      if (k === 'area') { v = clampArea(v); if (!v) { this.render(); return; } }
      if (k === 'liters') v = v ? Math.min(1000, Math.max(10, Math.round(+v))) : null;
      if (k === 'city') {
        v = String(v || '').trim(); if (!v) { this.render(); return; }
        var c = findCity(v); p.cityBad = !c; if (c) v = c.name; p.cityLabel = null;
      }
      p[k] = v; p.ok = p.ok || {};
      p.ok[k === 'tp' || k === 'rad' ? 'sys' : k] = 1;
      this.render();
    },
    accept: function (k) { var p = this.p; p.ok = p.ok || {}; p.ok[k] = 1; this.render(); },
    setSys: function (v) { this.p.rad = v !== 'tp'; this.p.tp = v !== 'rad'; this.p.ok = this.p.ok || {}; this.p.ok.sys = 1; this.render(); },

    
    calc: function () {
      var self = this;
      clearTimeout(this._calcT);
      var card = document.getElementById('ui2-card'); if (card) card.classList.add('u-busy');
      this._calcT = setTimeout(function () { self.calcNow(); }, 60);
    },
    calcNow: function () {
      var app = this.app, p = this.p;
      this.checkMontage();
      try {
        
        this.restoreCalc();
        var s = app.state;
        s.objectType = 'house'; s.detailedRooms = false; s.rooms = []; s.swaps = {}; s.qtyOverrides = {};
        s.disabledSections = []; s.customWorks = {}; s.optItems = {}; s.userAddedEq = [];
        s.water = false; s.waterInput = false; s.well = false; s.ventilationEnabled = false; s.snowMelt = false;
        s.selectedCity = null; s.projectName = 'Новый дизайн, дом ' + p.area + ' м²';
        app.applyOprosData({ from: 'ui2', liters: p.liters, area: p.area, floors: p.floors, rad: p.rad, tp: p.tp, fuel: p.fuel === 'el' ? 'el' : 'gas', fuels: fuelsOf(p.fuel), hw: p.hw, city: p.cityBad ? 'Москва' : p.city,
          tpArea: p.tp ? Math.round(p.area * (p.rad ? 0.3 : 0.85)) : 0 });
        app.render();
        var items = (app.currentEquipmentList || []).filter(function (i) { return !i.isOpt && !i.custSupply && (i.sum || 0) > 0; });
        var eq = app.lastEqSum || 0, works = app.lastWorksSum || 0;
        this.result = { items: items, eq: eq, works: works, total: eq + works };
        
        if (this._trkEst && this.step === 3) { this._trkEst = false; this.track('estimate', this.montageOn() ? eq + works : eq); }
      } catch (e) {
        console.warn('[новый дизайн] расчёт', e);
        this.result = { error: e.message || String(e) };
      }
      var card = document.getElementById('ui2-card');
      if (card) { card.innerHTML = this.cardHtml(); card.classList.remove('u-busy'); }
      var est = document.getElementById('ui2-est');
      if (est) est.outerHTML = this.estimateBody();
      var cap = document.getElementById('ui2-capsule');
      if (cap) cap.outerHTML = this.capsuleHtml();
    },

    
    viewEstimate: function () {
      var p = this.p;
      var city = p.cityLabel || p.city;
      var what = [fuelText(p.fuel), p.rad && p.tp ? 'радиаторы и тёплый пол' : p.tp ? 'тёплый пол' : 'радиаторы', p.hw ? 'горячая вода' : ''].filter(Boolean).join(' · ');
      return '<div style="padding-top:28px;max-width:860px">' +
        '<a class="u-back" onclick="UI2.go(2)">' + ico('back', '', 'width:16px;height:16px;stroke-width:2.2') + 'Параметры</a>' +
        '<div class="u-est-head"><div><h1 style="font-size:40px">Дом, ' + p.area + ' м²</h1>' +
        '<div class="u-sub" style="font-size:15px;margin-top:6px">' + esc(city) + ' · ' + esc(what) + '</div></div></div>' +
        this.estimateBody() + '</div>' + this.capsuleHtml();
    },
    estimateBody: function () {
      var r = this.result;
      if (!r) return '<div id="ui2-est" class="u-empty">Считаю…</div>';
      if (r.error) return '<div id="ui2-est" class="u-empty">Не получилось посчитать: ' + esc(r.error) + '</div>';
      var groups = [], byKey = {};
      r.items.forEach(function (it) {
        var k = secTitle(it.sectionTitle);
        if (!byKey[k]) { byKey[k] = { title: k, items: [], sum: 0 }; groups.push(byKey[k]); }
        byKey[k].items.push(it); byKey[k].sum += it.sum || 0;
      });
      var open = this._openSec || {};
      var html = groups.map(function (g, gi) {
        var list = g.items;
        var showAll = !!open[g.title];
        var shown = showAll ? list : list.slice(0, 3);
        var rows = shown.map(function (it) {
          return '<div class="u-rw">' + imgHtml(it) + '<div class="u-pmeta"><div class="u-pn">' + productName(it) + '</div>' +
            '<div class="u-sub">' + photoCaption(it) + '</div></div><span class="u-val">' + esc(it.q || 1) + ' ' + esc(it.unit || 'шт') +
            '<b class="u-ps" style="min-width:96px;text-align:right;color:var(--u-text)">' + rub(it.sum) + '</b></span></div>';
        }).join('');
        if (list.length > 3 && !showAll) rows += '<div class="u-rw u-more" onclick="UI2.openSec(' + gi + ')">Ещё ' + (list.length - 3) + ' позиций<span class="u-val">›</span></div>';
        return '<div class="u-cap"><span>' + esc(g.title) + '</span><span style="margin-left:auto">' + rub(g.sum) + '</span></div><div class="u-grp u-sec">' + rows + '</div>';
      }).join('');
      this._groups = groups;
      return '<div id="ui2-est">' + (html || '<div class="u-empty">Смета пустая — проверьте параметры.</div>') +
        '<div class="u-hint u-sub" style="margin-left:20px">' + ico('check', 'u-ok', 'width:15px;height:15px') + 'Посчитано тем же расчётом, что и калькулятор монтажника: теплопотери, подбор, обвязка</div>' +
        (this.montageOn() ? '' : '<div class="u-hint u-sub" style="margin-left:20px">' + ico('ring', '', 'width:15px;height:15px') + 'Мастеров-партнёров в вашем регионе пока нет, поэтому в смете только оборудование</div>') + '</div>';
    },
    openSec: function (gi) {
      var g = this._groups && this._groups[gi]; if (!g) return;
      this._openSec = this._openSec || {}; this._openSec[g.title] = true;
      var est = document.getElementById('ui2-est'); if (est) est.outerHTML = this.estimateBody();
    },
    
    
    
    
    mt: null,
    regionOf: function () {
      try { return (this.app && this.app.regionByCityName && this.app.regionByCityName(this.p && this.p.city)) || ''; } catch (e) { return ''; }
    },
    checkMontage: function () {
      var self = this, rg = this.regionOf();
      if (this.mt && this.mt.region === rg) return;
      var mt = this.mt = { region: rg, on: null };
      var sb = (typeof supabaseClient !== 'undefined') ? supabaseClient : null;
      if (!sb) { mt.on = true; return; }
      Promise.resolve(sb.rpc('lead_region_state', { p_region: rg })).then(function (r) {
        if (self.mt !== mt) return;
        mt.on = r && !r.error && r.data ? !!r.data.on : true;
        self.refreshMontage();
      }, function () { if (self.mt === mt) { mt.on = true; self.refreshMontage(); } });
    },
    montageOn: function () { return !this.mt || this.mt.on !== false; },
    refreshMontage: function () {
      if (this.step === 2) { var card = document.getElementById('ui2-card'); if (card) card.innerHTML = this.cardHtml(); }
      else if (this.step === 3) {
        var est = document.getElementById('ui2-est'); if (est) est.outerHTML = this.estimateBody();
        var cap = document.getElementById('ui2-capsule'); if (cap) cap.outerHTML = this.capsuleHtml();
      } else if (this.step === 4) this.render();
    },
    
    shareCalc: function (btn) {
      var url = location.origin + '/?opros=' + this.calcPayload();
      this.track('share');
      var done = function () { if (btn) { var was = btn.textContent; btn.textContent = 'Ссылка скопирована'; setTimeout(function () { btn.textContent = was; }, 2200); } };
      if (navigator.share) { navigator.share({ title: 'Смета отопления дома', url: url }).catch(function () { }); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Скопируйте ссылку:', url); });
      else window.prompt('Скопируйте ссылку:', url);
    },

    
    
    hasPlan: function () { return !!(this.p && this.p.plan); },
    
    lead: { name: '', phone: '', place: '', consent: false, err: '', busy: false, id: '' },
    phoneDigits: function (raw) {
      var d = String(raw || '').replace(/\D/g, '');
      if (d.charAt(0) === '8') d = '7' + d.slice(1); else if (d.charAt(0) === '9') d = '7' + d;
      return d.slice(0, 11);
    },
    phoneFormat: function (d) {
      if (!d) return '';
      var o = '+7';
      if (d.length > 1) o += ' (' + d.slice(1, 4);
      if (d.length >= 4) o += ')';
      if (d.length > 4) o += ' ' + d.slice(4, 7);
      if (d.length > 7) o += '-' + d.slice(7, 9);
      if (d.length > 9) o += '-' + d.slice(9, 11);
      return o;
    },
    onLead: function (k, el) {
      if (k === 'phone' && /^(\+?7|8|9)/.test(el.value.trim() || '7')) el.value = this.phoneFormat(this.phoneDigits(el.value));
      this.lead[k] = k === 'consent' ? el.checked : el.value;
      if (this.lead.err) this.leadErr('');
    },
    leadErr: function (msg, field) {
      this.lead.err = msg;
      var e = document.getElementById('ui2-lerr'); if (e) { e.textContent = msg; e.style.display = msg ? 'block' : 'none'; }
      document.querySelectorAll('#ui2 .u-in[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
      if (field) { var f = document.getElementById('ui2-l-' + field); if (f) { f.setAttribute('aria-invalid', 'true'); try { f.focus(); } catch (e2) { } } }
    },
    leadRow: function (id, label, type, ph, auto, extra) {
      return '<label class="u-rw u-fr" for="ui2-l-' + id + '"><span>' + label + '</span><input class="u-in" id="ui2-l-' + id + '" type="' + type + '" placeholder="' + ph + '" autocomplete="' + auto + '" ' + (extra || '') +
        ' value="' + esc(this.lead[id]) + '" oninput="UI2.onLead(\'' + id + '\', this)"></label>';
    },
    
    viewNoMaster: function () {
      var L = this.lead, rg = (this.mt && this.mt.region) || '';
      var opt = function (title, sub, js) {
        return '<div class="u-rw u-more" onclick="' + js + '"><div class="u-pmeta"><div class="u-pn">' + title + '</div><div class="u-sub">' + sub + '</div></div><span class="u-val">›</span></div>';
      };
      return '<div class="u-narrow">' +
        '<a class="u-back" onclick="UI2.go(3)">' + ico('back', '', 'width:16px;height:16px;stroke-width:2.2') + 'Смета</a>' +
        '<h1>Мастера рядом пока нет.<br><span>Оборудование можно поставить своим мастером.</span></h1>' +
        '<div class="u-grp" style="margin-top:28px">' +
        opt('Отправить смету своему мастеру', 'Ссылка откроет полный расчёт со схемой', 'UI2.shareCalc(this.querySelector(\'.u-pn\'))') +
        opt('Открыть в калькуляторе', 'Распечатать, поменять позиции, собрать заказ', 'UI2.keepInCalc()') +
        '</div>' +
        '<div class="u-cap">Сообщим, когда появится мастер' + (rg ? ' в регионе «' + esc(rg) + '»' : '') + '</div>' +
        '<div class="u-grp">' +
        this.leadRow('name', 'Имя', 'text', 'Как к вам обращаться', 'name') +
        this.leadRow('phone', 'Телефон', 'tel', '+7', 'tel', 'inputmode="tel" maxlength="18"') +
        '</div>' +
        '<input type="text" id="ui2-l-website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;opacity:0;height:0;width:0" aria-hidden="true">' +
        '<label class="u-consent"><input type="checkbox" id="ui2-l-consent"' + (L.consent ? ' checked' : '') + ' onchange="UI2.onLead(\'consent\', this)"><span>Согласен, что мои имя и телефон сохранят, чтобы сообщить мне, когда в регионе появится мастер</span></label>' +
        '<div class="u-err" id="ui2-lerr" style="display:' + (L.err ? 'block' : 'none') + '">' + esc(L.err) + '</div>' +
        '<button type="button" class="u-cta" id="ui2-lsend" onclick="UI2.sendLead(\'wait\')"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Отправляем…' : 'Сообщите мне') + '</button>' +
        '</div>';
    },
    viewLead: function () {
      if (!this.montageOn()) return this.viewNoMaster();
      var L = this.lead, r = this.result || {};
      var row = this.leadRow.bind(this);
      return '<div class="u-narrow">' +
        '<a class="u-back" onclick="UI2.go(3)">' + ico('back', '', 'width:16px;height:16px;stroke-width:2.2') + 'Смета</a>' +
        '<h1>Куда позвонить?<br><span>' + (this.hasPlan() ? 'Мастер замерит дом и пришлёт точную смету.' : 'Мастер проверит расчёт и пришлёт точную смету.') + '</span></h1>' +
        '<div class="u-grp" style="margin-top:28px">' +
        row('name', 'Имя', 'text', 'Как к вам обращаться', 'name') +
        row('phone', 'Телефон', 'tel', '+7', 'tel', 'inputmode="tel" maxlength="18"') +
        row('place', 'Где дом', 'text', 'Посёлок или район', 'address-level2') +
        '</div>' +
        '<input type="text" id="ui2-l-website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;opacity:0;height:0;width:0" aria-hidden="true">' +
        '<label class="u-consent"><input type="checkbox" id="ui2-l-consent"' + (L.consent ? ' checked' : '') + ' onchange="UI2.onLead(\'consent\', this)"><span>Согласен, что мои имя, телефон и данные о доме передадут мастеру для связи по этой заявке</span></label>' +
        '<div class="u-err" id="ui2-lerr" style="display:' + (L.err ? 'block' : 'none') + '">' + esc(L.err) + '</div>' +
        '<button type="button" class="u-cta" id="ui2-lsend" onclick="UI2.sendLead()"' + (L.busy ? ' disabled' : '') + '>' + (L.busy ? 'Отправляем…' : 'Отправить заявку') + '</button>' +
        '<div class="u-hint u-sub" style="justify-content:center;text-align:center;margin-top:14px">Расчёт дома' + (r.total ? ' (предварительно ' + rub(r.total) + ')' : '') + ' уйдёт мастеру вместе с заявкой</div>' +
        '</div>';
    },
    leadCheck: function (kind) {
      var L = this.lead, name = L.name.trim(), letters = name.replace(/[^A-Za-zА-Яа-яЁё]/g, '');
      var raw = L.phone.trim(), d = raw.replace(/\D/g, '');
      if (!name) return ['Напишите, как к вам обращаться', 'name'];
      if (letters.length < 2) return ['Имя пишется буквами, хотя бы две', 'name'];
      if (!d) return ['Оставьте телефон, по нему позвонит мастер', 'phone'];
      if (!/^(\+?7|8|9)/.test(raw)) return ['Нужен российский номер: +7 и десять цифр', 'phone'];
      if (d.length !== 11) return ['В номере 11 цифр: +7 и десять цифр номера', 'phone'];
      if (/^(\d)\1+$/.test(d.slice(1))) return ['Проверьте номер: в нём все цифры одинаковые', 'phone'];
      if (kind !== 'wait' && !L.place.trim()) return ['Напишите, где дом: посёлок или район', 'place'];
      if (!L.consent) return ['Отметьте согласие: без него заявку не передать', 'consent'];
      return null;
    },
    
    ensureSender: function () {
      return new Promise(function (resolve, reject) {
        if (window.hcSendLead) return resolve();
        var sc = document.createElement('script');
        sc.src = 'lead_send.js?v=3'; sc.onload = function () { window.hcSendLead ? resolve() : reject(new Error('no sender')); };
        sc.onerror = function () { reject(new Error('load')); };
        document.head.appendChild(sc);
      });
    },
    
    calcPayload: function () {
      var p = this.p;
      var d = { city: p.city, area: p.area, floors: p.floors, rad: !!p.rad, tp: !!p.tp, fuel: p.fuel === 'el' ? 'el' : 'gas', fuels: fuelsOf(p.fuel), hw: !!p.hw, liters: p.hw ? p.liters : null, from: 'ui2',
        comment: 'Из нового вида, дом ' + p.area + ' м²' };
      return btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    sendLead: function (kind) {
      var self = this, L = this.lead, p = this.p, r = this.result || {};
      kind = kind === 'wait' ? 'wait' : 'montage';
      if (L.busy) return;
      var bad = this.leadCheck(kind);
      if (bad) { this.leadErr(bad[0], bad[1] === 'consent' ? null : bad[1]); return; }
      var rg = this.regionOf();
      L.busy = true; this.leadErr('');
      var btn = document.getElementById('ui2-lsend'); if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
      var works = ['boiler']; if (p.rad) works.push('heating'); if (p.tp) works.push('ufh');
      var sys = p.rad && p.tp ? 'радиаторы и тёплый пол' : p.tp ? 'тёплый пол' : 'радиаторы';
      var sum = kind === 'wait' ? r.eq : r.total;
      var body = {
        works: works, place: kind === 'wait' ? (L.place.trim() || p.city || rg || 'не указано') : L.place.trim(),
        area: String(Math.max(1, Math.min(9999, Math.round(p.area)))),
        name: L.name.trim(), phone: L.phone.trim(), region: rg, kind: kind,
        comment: (kind === 'wait' ? 'Ждёт мастера: в регионе монтаж пока не предлагается\n' : '') + 'Из нового вида\nДом: ' + (p.city ? p.city + ', ' : '') + p.area + ' м², ' + (p.floors === 2 ? '2 этажа' : '1 этаж') + ', ' + fuelText(p.fuel) + ', ' + sys +
          ', ' + (p.hw ? 'горячая вода от котла' : 'вода отдельно') + (sum ? '\nПредварительно' + (kind === 'wait' ? ', оборудование' : '') + ': ' + rub(sum) : ''),
        website: (document.getElementById('ui2-l-website') || {}).value || '', consent: true,
        page: location.pathname + '?ui2', src: 'ui2', calc: this.calcPayload()
      };
      var label = kind === 'wait' ? 'Сообщите мне' : 'Отправить заявку';
      var fail = function (m) { L.busy = false; if (UI2.step === 4) { var b = document.getElementById('ui2-lsend'); if (b) { b.disabled = false; b.textContent = label; } UI2.leadErr(m); } };
      this.ensureSender().then(function () { return window.hcSendLead(body); }).then(function (res) {
        if (res.status === 200 && res.data && res.data.ok) {
          L.busy = false; L.id = res.data.id || ''; L.kind = kind;
          self.track(kind === 'wait' ? 'wait_sent' : 'lead_sent', sum, L.id);
          self.go(5); return;
        }
        fail(res.status === 429 ? 'Заявок за час уже много. Попробуйте позже.' : res.status === 422 ? 'Проверьте имя, телефон и адрес.' : 'Не получилось отправить. Попробуйте ещё раз.');
      }, function () { fail('Нет связи. Проверьте интернет и попробуйте ещё раз.'); });
    },

    
    
    
    rt: null,
    callWhen: function () {
      var self = this, rg = this.regionOf(), rt = this.rt;
      if (!rt || rt.region !== rg) {
        rt = this.rt = { region: rg, h: null };
        var sb = (typeof supabaseClient !== 'undefined') ? supabaseClient : null;
        if (sb && rg) Promise.resolve(sb.rpc('lead_response_hours', { p_region: rg })).then(function (r) {
          if (self.rt !== rt || !r || r.error || !r.data || !(r.data.hours > 0)) return;
          rt.h = r.data.hours;
          if (self.step === 5 && self.lead.kind !== 'wait') self.render();
        }, function () { });
      }
      if (!(rt.h > 0)) return 'Позвонит в рабочий день.';
      if (rt.h <= 1) return 'Обычно звонит в течение часа.';
      if (rt.h < 24) return 'Обычно звонит в течение ' + Math.ceil(rt.h) + ' ч.';
      return 'Обычно звонит в течение ' + Math.ceil(rt.h / 24) + ' дн.';
    },
    viewSent: function () {
      var id = this.lead.id;
      var step = function (on, title, sub) {
        return '<div class="u-rw u-st"><span class="u-dot' + (on ? ' on' : '') + '">' + ico(on ? 'check' : 'ring', '', 'width:18px;height:18px;stroke-width:2.2') + '</span>' +
          '<div class="u-pmeta"><div class="u-pn">' + title + '</div><div class="u-sub">' + sub + '</div></div></div>';
      };
      if (this.lead.kind === 'wait') {
        return '<div class="u-narrow u-center">' +
          '<div class="u-done">' + ico('check', '', 'width:30px;height:30px;stroke-width:2.4') + '</div>' +
          '<h1>Записали.<br><span>Позвоним, когда в регионе появится мастер.</span></h1>' +
          '<button type="button" class="u-cta" style="margin-top:32px" onclick="UI2.go(3)">Вернуться к смете</button>' +
          '<button type="button" class="u-btn2" style="margin-top:12px;width:100%" onclick="UI2.shareCalc(this)">Отправить смету своему мастеру</button>' +
          '</div>';
      }
      return '<div class="u-narrow u-center">' +
        '<div class="u-done">' + ico('check', '', 'width:30px;height:30px;stroke-width:2.4') + '</div>' +
        '<h1>Заявка у мастера.<br><span>' + esc(this.callWhen()) + '</span></h1>' +
        '<div class="u-grp" style="margin-top:32px;text-align:left">' +
        step(true, 'Заявка принята', id ? 'Номер ' + esc(id) : 'Мы её получили') +
        (this.hasPlan()
          ? step(false, 'Мастер позвонит', 'Договоритесь о дне замера') + step(false, 'Точная смета', 'Придёт после замера')
          : step(false, 'Мастер позвонит', 'Уточнит детали по дому') + step(false, 'Точная смета', 'Придёт после проверки расчёта, цен и наличия')) +
        '</div>' +
        '<button type="button" class="u-cta" onclick="UI2.go(3)">Вернуться к смете</button>' +
        '<button type="button" class="u-btn2" style="margin-top:12px;width:100%" onclick="UI2.toNormal()">Открыть в обычном виде</button>' +
        '</div>';
    },


    
    
    
    fin: { id: '', st: 'load', data: null, status: '', busy: false, err: '' },
    openFinal: function (id) {
      var self = this, F = this.fin;
      F.id = id; F.st = 'load'; F.data = null; F.status = ''; F.busy = false; F.err = '';
      this.go(6);
      var sb = (typeof supabaseClient !== 'undefined') ? supabaseClient : null;
      if (!sb) { F.st = 'err'; this.render(); return; }
      Promise.resolve(sb.rpc('get_shared_invoice', { p_id: id }).single()).then(function (r) {
        if (r.error || !r.data) { F.st = 'err'; } else { F.st = 'ok'; F.data = r.data; F.status = (r.data.object_info || {}).status || ''; }
        if (self.step === 6) self.render();
      }, function () { F.st = 'err'; if (self.step === 6) self.render(); });
    },
    finLines: function () {
      var d = (this.fin.data || {}), it = d.items || {}, eq = [], total = 0;
      (it.equipment || []).forEach(function (x) {
        if (!x || x.isOpt || x.o === 1) return;
        var sum = Number(x.sum != null ? x.sum : x.m != null ? x.m : (x.p || 0) * (x.q || 0)) || 0;
        eq.push({ id: x.id || x.s || x.originalId, imgId: x.imgId, imgRef: x.imgRef, displaySku: x.displaySku || x.s, name: x.name || x.n || '', brand: x.brand || x.b || '', unit: x.unit || x.u || 'шт', q: x.q || 1, sum: sum, sectionTitle: x.sectionTitle || x.t });
        total += sum;
      });
      var works = [];
      (it.works || []).forEach(function (w) {
        var q = w.q != null ? w.q : (w.qty != null ? w.qty : 1), pr = Number(w.price != null ? w.price : w.p) || 0;
        var sum = Number(w.sum != null ? w.sum : pr * q) || 0;
        var nm = w.name || w.n; if (!nm || !sum) return;
        works.push({ name: nm, q: q, sum: sum }); total += sum;
      });
      if (!total) total = Number((d.totals || {}).grandTotal) || 0;
      return { eq: eq, works: works, total: total };
    },
    viewFinal: function () {
      var F = this.fin;
      if (F.st === 'load') return '<div class="u-narrow u-center"><h1>Открываю смету…</h1></div>';
      if (F.st === 'err') return '<div class="u-narrow u-center"><h1>Смета не нашлась.<br><span>Проверьте ссылку или спросите мастера.</span></h1>' +
        '<button type="button" class="u-btn2" style="margin-top:24px;width:100%" onclick="UI2.toNormal()">' + (this.customer ? 'Обычная страница сметы' : 'Открыть в обычном виде') + '</button></div>';
      var d = F.data, obj = d.object_info || {}, mgr = d.manager_info || {}, L = this.finLines();
      var groups = [], byKey = {};
      L.eq.forEach(function (x) {
        var k = secTitle(x.sectionTitle);
        if (!byKey[k]) { byKey[k] = { title: k, items: [], sum: 0 }; groups.push(byKey[k]); }
        byKey[k].items.push(x); byKey[k].sum += x.sum;
      });
      var html = groups.map(function (g) {
        var rows = g.items.map(function (x) {
          return '<div class="u-rw">' + imgHtml(x) + '<div class="u-pmeta"><div class="u-pn">' + productName(x) + '</div><div class="u-sub">' + photoCaption(x) + '</div></div>' +
            '<span class="u-val">' + esc(x.q) + ' ' + esc(x.unit) + '<b class="u-ps" style="min-width:96px;text-align:right;color:var(--u-text)">' + rub(x.sum) + '</b></span></div>';
        }).join('');
        return '<div class="u-cap"><span>' + esc(g.title) + '</span><span style="margin-left:auto">' + rub(g.sum) + '</span></div><div class="u-grp u-sec">' + rows + '</div>';
      }).join('');
      if (L.works.length) {
        var ws = L.works.reduce(function (a, w) { return a + w.sum; }, 0);
        html += '<div class="u-cap"><span>Монтаж</span><span style="margin-left:auto">' + rub(ws) + '</span></div><div class="u-grp u-sec">' +
          L.works.map(function (w) {
            return '<div class="u-rw"><div class="u-pmeta"><div class="u-pn">' + esc(w.name) + '</div></div><span class="u-val">' + w.q + '<b class="u-ps" style="min-width:96px;text-align:right;color:var(--u-text)">' + rub(w.sum) + '</b></span></div>';
          }).join('') + '</div>';
      }
      var done = F.status === 'confirmed';
      var who = [mgr.name, mgr.phone].filter(Boolean).join(' · ');
      var tel = String(mgr.phone || '').replace(/[^\d+]/g, '');
      var head = '<div class="u-est-head"><div><h1 style="font-size:40px">Итоговая смета</h1>' +
        '<div class="u-sub" style="font-size:15px;margin-top:6px">' + esc(obj.projectName || (obj.area ? 'Дом, ' + obj.area + ' м²' : 'после замера')) + '</div></div></div>';
      var cap = '<div class="u-capsule" id="ui2-capsule"><div style="line-height:1.15"><div class="u-sub">' + (done ? 'Согласовано' : 'Итого, с монтажом') + '</div>' +
        '<div class="d" style="font-size:24px;font-weight:600;letter-spacing:-.8px">' + (L.total ? rub(L.total) : '—') + '</div></div>' +
        (done ? '<span class="u-val" style="margin-left:auto;color:var(--u-ok,#1c8f4c);display:flex;align-items:center;gap:6px">' + ico('check', '', 'width:18px;height:18px;stroke-width:2.4') + 'Мастер получил ваш ответ</span>'
          : (tel ? '<a class="u-btn2" style="margin-left:auto" href="tel:' + esc(tel) + '">Позвонить мастеру</a>' : '<span style="margin-left:auto"></span>') +
            '<button type="button" class="u-cta" id="ui2-fok" onclick="UI2.approve()"' + (F.busy ? ' disabled' : '') + '>' + (F.busy ? 'Отправляем…' : 'Согласовать') + '</button>') + '</div>';
      return '<div style="padding-top:28px;max-width:860px">' + head +
        (who ? '<div class="u-hint u-sub" style="margin:0 0 16px 4px">Смету составил: ' + esc(who) + '</div>' : '') +
        '<div id="ui2-est">' + (html || '<div class="u-empty">В смете нет позиций.</div>') +
        (F.err ? '<div class="u-err" style="display:block;margin:14px 20px">' + esc(F.err) + '</div>' : '') + '</div></div>' + cap;
    },
    approve: async function () {
      var F = this.fin, self = this; if (F.busy || F.status === 'confirmed') return;
      var ok = await this.app.confirmChoice('Мастер получит ваше согласие и приедет с этой сметой. Менять состав после согласования придётся с ним лично.',
        'Согласовать смету?', 'Согласовать', 'Ещё посмотрю');
      if (ok !== true) return;
      F.busy = true; F.err = ''; this.render();
      var sb = (typeof supabaseClient !== 'undefined') ? supabaseClient : null;
      try {
        if (!sb) throw new Error('no client');
        var r = await sb.rpc('set_shared_invoice_status', { p_id: F.id, p_status: 'confirmed', p_comment: null });
        if (r.error) throw r.error;
        F.status = 'confirmed';
        this.tellMaster(sb);
      } catch (e) { F.err = 'Не получилось отправить согласие. Попробуйте ещё раз или позвоните мастеру.'; }
      F.busy = false; this.render();
    },

    
    
    tellMaster: function (sb) {
      var F = this.fin, d = F.data || {}, oi = d.object_info || {}, mi = d.manager_info || {};
      var U = 'https://ahanbwugsmcyvrwbmtlx.supabase.co/functions/v1/';
      var H = { 'Content-Type': 'application/json', apikey: 'sb_publishable_gcMJ-PvJmKavObbnePFGZQ_O-pu5O2p' };
      var post = function (fn, body) {
        return fetch(U + fn, { method: 'POST', headers: H, body: JSON.stringify(body) }).catch(function () {});
      };
      (async function () {
        try {
          var rowId = null;
          if (oi.sequence_id) {
            var r = await sb.from('invoice_events').insert([{
              calc_id: String(oi.sequence_id), event: 'confirmed',
              project_name: oi.projectName || 'Без названия',
              meta: { comment: '', kp_version: oi.kp_version || null, device: 'новый вид', viewer: 'client' }
            }]).select('id');
            if (!r.error && r.data && r.data[0]) rowId = String(r.data[0].id);
          }
          if (rowId) post('send-push', { reason: 'invoice_event', id: rowId });
        } catch (e) {}
        post('send-push', { reason: 'shared_invoice', id: String(F.id) });
        if (mi.email) post('mail-status', {
          to: mi.email, projectName: oi.projectName || 'Новый объект',
          statusText: 'Поздравляем! Смета одобрена заказчиком!', comment: '',
          invoiceUrl: location.origin + '/invoice.html?id=' + F.id,
          calcId: oi.sequence_id ? String(oi.sequence_id) : '', event: 'confirmed'
        });
      })();
    },

    capsuleHtml: function () {
      if (this.step !== 3) return '';
      var r = this.result || {}, mon = this.montageOn(), sum = mon ? r.total : r.eq;
      return '<div class="u-capsule" id="ui2-capsule"><div style="line-height:1.15"><div class="u-sub">' + (mon ? 'Предварительно, с монтажом' : 'Оборудование, предварительно') + '</div>' +
        '<div class="d" style="font-size:24px;font-weight:600;letter-spacing:-.8px">' + (sum ? rub(sum) : '—') + '</div></div>' +
        '<button type="button" class="u-btn2" style="margin-left:auto" onclick="UI2.keepInCalc()">Открыть в калькуляторе</button>' +
        '<button type="button" class="u-cta" onclick="UI2.go(4)">' + (mon ? 'Запросить расчёт у мастера' : 'Отправить смету') + '</button></div>';
    }
  };

  window.UI2 = UI2;
})();
