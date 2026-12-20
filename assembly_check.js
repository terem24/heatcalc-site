 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function (root) {
  'use strict';

  
  
  
  
  var MATE = { M: ['F', 'N'], F: ['M'], N: ['M'], S: ['P'], P: ['S'] };
  var KIND_RU = { M: 'НР', F: 'ВР', N: 'накидная гайка', S: 'пресс-гнездо', P: 'пресс-конец', U: 'НР или ВР?' };

  function P(kind, size, qty, extra) {
    var p = { kind: kind, size: size, qty: qty || 1 };
    for (var k in extra || {}) p[k] = extra[k];
    return p;
  }
  var EXT = function (role) { return { ext: true, role: role }; };

   
 
 
 
 
  var HAIER_1X = {
    
    
    
    
    
    src: 'Haier NeoSlim Ti, руководство по монтажу, стр. 29–30, 37',
    dhwValve: true,
    ports: [
      P('M', '3/4', 1, { role: 'подача отопления' }),
      P('M', '3/4', 1, { role: 'обратка отопления' }),
      P('M', '3/4', 1, { role: 'подача в змеевик бойлера' }),
      P('U', '3/4', 1, EXT('газ')),
      P('U', '1/2', 1, EXT('вход ХВС (подпитка)'))
    ]
  };
  var OPTIBASE_150_200 = {
    src: 'STOUT SWH-2110, паспорт (stout_4bce0e01b963)',
    ports: [
      P('M', '1', 1, { role: 'вход ХВС' }),
      P('M', '1', 2, { role: 'змеевик' }),
      P('M', '1', 1, { ext: true, role: 'рециркуляция (в дом или заглушка)', usedIf: /_recirc/ }),
      P('M', '3/4', 1, { role: 'выход ГВС' })
    ]
  };
  var OPTIBASE_400_500_SINGLE = [
    P('M', '1', 1, { role: 'вход бака (ХВС)' }),
    P('M', '1', 2, { role: 'вход-выход теплообменника' }),
    P('M', '1', 1, { role: 'выход ГВС, развоздушник' }),
    P('M', '1', 1, { ext: true, role: 'рециркуляция (в дом или заглушка)', usedIf: /_recirc/ })
  ];
  var ROMMER_GT = {
    
    
    src: 'ROMMER GT, паспорт (rommer_e750a8c2fb98)',
    ports: [
      P('M', '3/4', 1, { role: 'вход ХВС' }),
      P('F', '3/4', 2, { role: 'змеевик' }),
      P('F', '3/4', 1, { role: 'выход ГВС' }),
      P('F', '3/4', 1, { ext: true, role: 'рециркуляция (в дом или заглушка)', usedIf: /_recirc/ }),
      P('M', '1/2', 1, { role: 'предохранительный клапан' })
    ]
  };
  var GROUP_DN25 = {
    src: 'паспорта групп STOUT SDG-0001/0002/0003/0007, ROMMER RDG-1001/1002/1003',
    ports: [
      P('F', '1', 2, { role: 'верх — в систему (узел ASKON)' }),
      P('M', '1 1/2', 2, { role: 'к коллектору' }),
      P('N', '1 1/2', 2, { role: 'под насос' })
    ]
  };
  var NAVIEN_ONE = {
    
    
    src: 'Navien Deluxe One, руководство, стр. 36, 63',
    dhwValve: true,
    ports: [
      P('U', '3/4', 2, { role: 'подача и обратка отопления' }),
      P('U', '1/2', 2, { role: 'загрузка и обратка бойлера' }),
      P('U', '3/4', 1, EXT('газ'))
    ]
  };
  var NAVIEN_SYS = {
    
    
    
    
    src: 'Navien NGB210 System, руководство, стр. 32, 36, 49',
    dhwValve: true,
    ports: [
      P('U', '3/4', 2, { role: 'подача и обратка отопления' }),
      P('U', '1/2', 2, { role: 'загрузка и обратка бойлера' }),
      P('U', '3/4', 1, EXT('газ'))
    ]
  };
  var STOUT_STATUS = {
    
    src: 'STOUT STATUS, паспорт (stout_bf87195c29c2)',
    ports: [P('M', '3/4', 2, { role: 'подача и обратка' }), P('U', '1/2', 1, EXT('сброс предохранительного клапана'))]
  };
  var STOUT_POLIS = {
    
    
    
    src: 'STOUT POLIS, паспорт (stout.ru, 18.06.2026), табл. 2 п. 4: патрубки 1" наружная резьба',
    ports: [P('M', '1', 2, { role: 'подача и обратка' })]
  };
  
  
  var ZOTA_MKX = {
    
    
    
    
    src: 'ZOTA MK-X, паспорт от 02.08.2023, табл. 1, разд. 5; НР по аналогии с STOUT STATUS и клапаном ZOTA BPV',
    ports: [P('M', '3/4', 2, { role: 'подача и обратка' }), P('U', '1/2', 1, EXT('сброс предохранительного клапана'))]
  };
  var ZOTA_BALANCE = {
    
    src: 'ZOTA Balance V2, паспорт от 05.02.2025, табл. 1',
    ports: [P('U', '1', 2, { role: 'подача и обратка' })]
  };
  var PROTHERM_RAY = {
    
    src: 'Protherm Ray KE /14, руководство по монтажу 0020266028_01, прил.',
    ports: [P('U', '3/4', 2, { role: 'подача и обратка' })]
  };
  var VAILLANT_ELO = {
    
    src: 'Vaillant eloBLOCK VE, руководство 0020094388_03, п. 4.4, табл. 13.1',
    ports: [P('U', '3/4', 2, { role: 'подача и обратка' })]
  };
  var EVAN_FORWARD = {
    
    src: 'ЭВАН FORWARD, evan.ru (официальная страница изделия): резьба патрубков вход/выход наружная G 3/4',
    ports: [P('M', '3/4', 2, { role: 'подача и обратка' })]
  };
  var THERMEX_BOSS = {
    
    src: 'Thermex Boss 12 Wi-Fi, руководство, разд. 7.3 (присоединительные размеры)',
    ports: [P('U', '3/4', 2, { role: 'подача и обратка' }), P('U', '1/2', 1, EXT('узел подпитки (подпитка системы идёт от узла обвязки, штуцер котла закрыть заглушкой)'))]
  };
  var BAXI_AMPERA_PLUS = {
    
    src: 'Baxi AMPERA Plus, руководство по установке и эксплуатации, разд. 6.1',
    ports: [P('U', '3/4', 2, { role: 'подача и обратка' }), P('U', '1/2', 1, EXT('аварийный сброс теплоносителя'))]
  };
  var BAXI_AMPERA_LITE = {
    
    src: 'Baxi AMPERA Lite, руководство по установке и эксплуатации, разд. 3, табл. 5',
    ports: [P('M', '3/4', 1, { role: 'подача' }), P('F', '3/4', 1, { role: 'обратка' })]
  };
  var EVAN_AQUA = {
    
    src: 'ЭВАН AQUA, руководство ЛИТЯ.494611.001РЭ, табл. 1',
    ports: [P('F', '3/4', 1, { role: 'вход от котла' }), P('M', '3/4', 2, { role: 'выход в отопление и в змеевик бойлера' })]
  };
  var ZOTA_BPV = {
    
    
    src: 'ZOTA BPV, паспорт от 29.09.2020, табл. 1',
    ports: [P('F', '3/4', 1, { role: 'вход от котла' }), P('M', '3/4', 2, { role: 'выход в отопление и в змеевик бойлера' })]
  };
  var SS_DUPLEX = {
    
    src: 'STOUT SWH-4110, паспорт (stout_40ddc5574cba)',
    ports: [
      P('M', '3/4', 1, { role: 'вход ХВС' }),
      P('F', '3/4', 2, { role: 'змеевик' }),
      P('F', '3/4', 1, { role: 'выход ГВС' }),
      P('F', '3/4', 1, { ext: true, role: 'рециркуляция (в дом или заглушка)', usedIf: /_recirc/ }),
      P('M', '1/2', 1, { role: 'предохранительный клапан' })
    ]
  };
   
 
 
 
  function stt(spare, spareSize, sensors, coil) {
    
    
    var usedS = Math.min(sensors, coil ? 1 : 2);
    var ports = [
      P('F', '1 1/2', 4, { role: 'подача и обратка котла и системы' }),
      P('F', '1/2', 1, { role: 'подпитка/дренаж' }),
      P('F', '1/2', usedS, { role: 'воздухоотводчик и термометр' })
    ];
    if (sensors - usedS > 0) ports.push(P('F', '1/2', sensors - usedS, { ext: true, role: 'гильзы датчиков (закрыть по месту)' }));
    if (spare) ports.push(P('F', spareSize, spare, { ext: true, role: 'неиспользуемые патрубки (заглушить)' }));
    if (coil) ports.push(P('F', '1', 2, { ext: true, role: 'змеевик ГВС (в дом)' }));
    return { src: 'STOUT STT-0001…0004, паспорта 2026 («Новые паспорта»)', ports: ports };
  }
  var STT_1 = stt(5, '1 1/2', 3, false), STT_2 = stt(3, '1 1/2', 2, false),
      STT_3 = stt(0, '', 2, false), STT_4 = stt(1, '2', 1, true);
  var STOUT_SEW = {
    
    
    src: 'STOUT SEW, паспорт от 30.09.2026, табл. 2',
    ports: [P('M', '1/2', 2, { role: 'вход ХВС и выход ГВС' })]
  };
  var DEVICES = {
    'SEB-3101-000005': STOUT_STATUS, 'SEB-3101-000007': STOUT_STATUS, 'SEB-3101-000009': STOUT_STATUS, 'SEB-3101-000012': STOUT_STATUS, 'SEB-3101-000014': STOUT_STATUS, 'SEB-3101-000018': STOUT_STATUS, 'SEB-3101-000021': STOUT_STATUS, 'SEB-3101-000024': STOUT_STATUS, 'SEB-3101-000027': STOUT_STATUS,
    'SEB-5101-000006': STOUT_POLIS, 'SEB-5101-000009': STOUT_POLIS, 'SEB-5101-000012': STOUT_POLIS, 'SEB-5101-000015': STOUT_POLIS,
    'PV4932000001': ZOTA_BPV,
    'E8403206--': BAXI_AMPERA_PLUS, 'E8403209--': BAXI_AMPERA_PLUS, 'E8403212--': BAXI_AMPERA_PLUS, 'E8403214--': BAXI_AMPERA_PLUS, 'E8403218--': BAXI_AMPERA_PLUS, 'E8403224--': BAXI_AMPERA_PLUS, 'E8403230--': BAXI_AMPERA_PLUS, 'E8403236--': BAXI_AMPERA_PLUS, 'E8403406--': BAXI_AMPERA_LITE, 'E8403409--': BAXI_AMPERA_LITE, '116002': EVAN_AQUA,
    '14563': EVAN_FORWARD, '14564': EVAN_FORWARD, '14565': EVAN_FORWARD, '14566': EVAN_FORWARD, '14567': EVAN_FORWARD, '14569': EVAN_FORWARD, '14572': EVAN_FORWARD, '14574': EVAN_FORWARD, '14578': EVAN_FORWARD, '14581': EVAN_FORWARD, '14584': EVAN_FORWARD, '14588': EVAN_FORWARD, 'ЭдЭБ05052': THERMEX_BOSS,
    '0010023646': PROTHERM_RAY, '0010023647': PROTHERM_RAY, '0010023648': PROTHERM_RAY, '0010023649': PROTHERM_RAY, '0010023650': PROTHERM_RAY, '0010023651': PROTHERM_RAY, '0010023652': PROTHERM_RAY, '0010023653': PROTHERM_RAY, '0010023654': VAILLANT_ELO, '0010023655': VAILLANT_ELO, '0010023656': VAILLANT_ELO, '0010023657': VAILLANT_ELO, '0010023658': VAILLANT_ELO, '0010023659': VAILLANT_ELO, '0010023660': VAILLANT_ELO, '0010023661': VAILLANT_ELO,
    'ZB3468421003': ZOTA_BALANCE, 'ZB3468421004': ZOTA_BALANCE, 'ZB3468421006': ZOTA_BALANCE, 'ZB3468421007': ZOTA_BALANCE,
    'ZM3468426004': ZOTA_MKX, 'ZM3468426006': ZOTA_MKX, 'ZM3468426007': ZOTA_MKX, 'ZM3468426009': ZOTA_MKX, 'ZM3468426012': ZOTA_MKX, 'ZM3468426015': ZOTA_MKX, 'ZM3468426018': ZOTA_MKX, 'ZM3468426021': ZOTA_MKX, 'ZM3468426024': ZOTA_MKX,
    'PNGB3500024L006': NAVIEN_ONE, 'PNGB3500030L010': NAVIEN_ONE,
    'PNGB3500035L010': NAVIEN_ONE, 'PNGB3500040L006': NAVIEN_ONE,
    'PNGB2100020L002': NAVIEN_SYS, 'PNGB2100024L002': NAVIEN_SYS, 'PNGB2100032L001': NAVIEN_SYS,
    'SWH-4110-050100': SS_DUPLEX, 'SWH-4110-050150': SS_DUPLEX, 'SWH-4110-050200': SS_DUPLEX,
    'SWH-4110-050300': SS_DUPLEX, 'SWH-4110-050500': SS_DUPLEX,
    'RWH-2110-000150': ROMMER_GT, 'RWH-2110-000200': ROMMER_GT,
    'RWH-2110-000300': ROMMER_GT, 'RWH-2110-000500': ROMMER_GT,
    'GE0Q6QE0CRU': HAIER_1X,
    'SEW-030L-01': STOUT_SEW, 'SEW-050L-01': STOUT_SEW, 'SEW-080L-01': STOUT_SEW, 'SEW-100L-01': STOUT_SEW,
    'STT-0001-000200': STT_1, 'STT-0001-000300': STT_1, 'STT-0001-000500': STT_1, 'STT-0001-000750': STT_1, 'STT-0001-001000': STT_1,
    'STT-0001-001200': STT_1, 'STT-0001-001500': STT_1, 'STT-0001-002000': STT_1, 'STT-0001-003000': STT_1, 'STT-0001-005000': STT_1,
    'STT-0002-000200': STT_2, 'STT-0002-000300': STT_2, 'STT-0002-000500': STT_2, 'STT-0002-000750': STT_2, 'STT-0002-001000': STT_2,
    'STT-0002-001200': STT_2, 'STT-0002-001500': STT_2, 'STT-0002-002000': STT_2, 'STT-0002-003000': STT_2, 'STT-0002-005000': STT_2,
    'STT-0003-000200': STT_3, 'STT-0003-000300': STT_3, 'STT-0003-000500': STT_3, 'STT-0003-000750': STT_3, 'STT-0003-001000': STT_3,
    'STT-0003-001200': STT_3, 'STT-0003-001500': STT_3, 'STT-0003-002000': STT_3, 'STT-0003-003000': STT_3, 'STT-0003-005000': STT_3,
    'STT-0004-000300': STT_4, 'STT-0004-000500': STT_4, 'STT-0004-000750': STT_4, 'STT-0004-001000': STT_4,
    'STT-0004-001200': STT_4, 'STT-0004-001500': STT_4, 'STT-0004-002000': STT_4, 'STT-0004-003500': STT_4,
    'GE0Q6RE0CRU': HAIER_1X,
    
    
    
    
    
    
    
    
    
    'SWH-1110-000400': { src: 'паспорт SWH-1110 (stout_c6bfa213731c), стр. 4 и 8; резьба воды — по аналогии (см. выше)',
      ports: [P('M', '1', 2, { role: 'змеевик' }), P('M', '1', 1, { role: 'холодная вода' }), P('M', '3/4', 1, { role: 'горячая вода' })] },
    'SWH-1110-000500': { src: 'паспорт SWH-1110 (stout_c6bfa213731c), стр. 4 и 8; резьба воды — по аналогии (см. выше)',
      ports: [P('M', '1', 2, { role: 'змеевик' }), P('M', '1', 1, { role: 'холодная вода' }), P('M', '1', 1, { role: 'горячая вода' })] },
    
    
    
    
    
    'SWH-2110-000400': { src: 'паспорт OptiBase SWH-2110, ред. 25.03.2025, табл. 3, рис. 2', ports: OPTIBASE_400_500_SINGLE },
    'SWH-2110-000500': { src: 'паспорт OptiBase SWH-2110, ред. 25.03.2025, табл. 3, рис. 2', ports: OPTIBASE_400_500_SINGLE },
    'SWH-2110-000150': OPTIBASE_150_200,
    'SWH-2110-000200': OPTIBASE_150_200,
    
    
    'STH-0004-000018': { src: 'каталог + паспорт SVS-0008', ports: [P('M', '3/4')] },
    'STW-0015-000008': { src: 'каталог + паспорт SVS-0008', ports: [P('M', '3/4')] },
    'STW-0015-000012': { src: 'каталог + паспорт SVS-0008', ports: [P('M', '3/4')] },
    'STW-0015-000018': { src: 'каталог + паспорт SVS-0008', ports: [P('M', '3/4')] },
    'STW-0015-000024': { src: 'каталог + паспорт SVS-0008', ports: [P('M', '3/4')] },
    'SVS-0008-012020': { src: 'паспорт SVS-0008 (stout_2a2bedb466aa)',
      ports: [P('F', '3/4', 1, { role: 'к трубе' }), P('N', '3/4', 1, { role: 'к баку' })] },
    
    
    
    
    
    'RFW-0070-259520': { src: 'паспорт RFW-0070: чертёж (гнёзда с внутренней резьбой) и название «ВР»', ports: [P('F', '3/4', 2)] },
    'RFW-0070-259525': { src: 'паспорт RFW-0070: чертёж (гнёзда с внутренней резьбой) и название «ВР»', ports: [P('F', '1', 2)] },
    
    
    
    'RFW-0081-000820': { src: 'по аналогии с RFW-0070 (тот же поворотный корпус) и названию «ВР»', ports: [P('F', '3/4', 2)] },
    'RFW-0081-000825': { src: 'по аналогии с RFW-0070 (тот же поворотный корпус) и названию «ВР»', ports: [P('F', '1', 2)] },
    'RFW-0081-000832': { src: 'по аналогии с RFW-0070 (тот же поворотный корпус) и названию «ВР»', ports: [P('F', '1 1/4', 2)] },
    'RFW-0081-002920': { src: 'по аналогии с RFW-0070 (тот же поворотный корпус) и названию «ВР»', ports: [P('F', '3/4', 2)] },
    'RFW-0081-002925': { src: 'по аналогии с RFW-0070 (тот же поворотный корпус) и названию «ВР»', ports: [P('F', '1', 2)] },
    'RFW-0081-002932': { src: 'по аналогии с RFW-0070 (тот же поворотный корпус) и названию «ВР»', ports: [P('F', '1 1/4', 2)] },
    
    
    
    'RFW-0080-256620': { src: 'ROMMER RFW-0080-256620: паспорт + карточка rommer.ru (НР 3/4 × НГ 3/4)',
      ports: [P('M', '3/4', 1, { role: 'вход' }), P('N', '3/4', 1, { role: 'выход' })] },
    'SVM-0125-186520': { src: 'паспорт SVM-0110/0120/0125 (stout_d05db7aaeb51)', ports: [P('M', '3/4', 3)] },
    
    
    'SVM-0120-164320': { src: 'технический каталог STOUT, стр. 204–205: три порта, наружная G 3/4"', ports: [P('M', '3/4', 3)] },
    'RVM-0121-164320': { src: 'паспорт ROMMER RMV (17.01.2023), стр. 4–5: 3/4" НР; три порта — по аналогии с STOUT-парой', ports: [P('M', '3/4', 3)] },
    
    
    'SVM-0003-012002': { src: 'технический каталог STOUT, стр. 216: три порта, внутренняя Rp 3/4"', ports: [P('F', '3/4', 3)] },
    'RVM-0003-006320': { src: 'прайс ROMMER 08.2025, стр. 77: резьба не названа, паспорта нет', ports: [P('U', '3/4', 3)] },
    
    
    
    'SPC-1011-000025': { src: 'Терем: одна накидная гайка G 1½ и хвостовик Rp 1 с прокладкой', ports: [P('N', '1 1/2'), P('F', '1')] },
    'SPC-0010-000025': { src: 'название каталога «G 1 1/2" x Rp 1"»; состав в паспорте не описан, принято: пара на насос', ports: [P('N', '1 1/2', 2), P('F', '1', 2)] },
    
    
    'SVM-0120-164325': { src: 'технический каталог STOUT, стр. 204–205: три порта, наружная G 1"', ports: [P('M', '1', 3)] },
    'SVM-0003-012501': { src: 'технический каталог STOUT, стр. 216: три порта, внутренняя Rp 1"', ports: [P('F', '1', 3)] },
    'RVM-0003-010025': { src: 'прайс ROMMER 08.2025: резьба не названа, паспорта нет', ports: [P('U', '1', 3)] },
    'SVC-0011-000025': { src: 'паспорт SVC-0011 (stout_5d5495cc674d): внутренняя резьба на обоих концах', ports: [P('F', '1', 2)] },
    
    'SFT-0001-003430': { src: 'название прайса «внутренняя/наружная резьба 3/4"X30»', ports: [P('F', '3/4'), P('M', '3/4')] },
    'SFT-0032-034100': { src: 'название прайса «сгон 3/4"x100 ВР-НР»', ports: [P('F', '3/4'), P('M', '3/4')] },
    'SFT-0002-000130': { src: 'название прайса «внутренняя/наружная резьба хромированный 1"X30»', ports: [P('F', '1'), P('M', '1')] },
    'SFT-0032-001100': { src: 'название прайса «сгон 1"x100»; ВР-НР как у сгона 3/4"', ports: [P('F', '1'), P('M', '1')] },
    
    
    'SFT-0028-000134': { src: 'каталог STOUT, стр. 92: G 3/4" и G1 1"; род резьбы выведен по правилу футорки', ports: [P('F', '3/4'), P('M', '1')] },
    'SVM-0120-166020': { src: 'паспорт SVM-0110/0120/0125 (stout_d05db7aaeb51)', ports: [P('M', '3/4', 3)] },
    'RVS-0003-006015': { src: 'паспорт RVS-0003 (rommer_a2635d526ee4)',
      ports: [P('F', '1/2', 1, { role: 'вход' }), P('F', '3/4', 1, EXT('сброс в канализацию'))] },
    'SVC-0012-000020': { src: 'паспорт SVC-0012 (stout_884e9edd3a44)', ports: [P('F', '3/4', 2)] },
    
    
    
    
    
    
    
    
    
    
    
    'BX4991100069': { src: 'паспорт BAXI на клапан трёхходовой ГВС (31-08-2023), табл. 1: вход G3/4 внутр., два выхода G3/4 наруж.', ports: [P('F', '3/4', 1, { role: 'вход AB' }), P('M', '3/4', 2, { role: 'выходы A и B' })] },
    'SVC-0011-000020': { src: 'паспорт SVC-0011 (stout_5d5495cc674d)', ports: [P('F', '3/4', 2)] },
    
    
    'SVC-1003-000015': { src: 'паспорт воздухоотводчиков STOUT (stout_bfa5dcc53fb4), как SVS-1003', ports: [P('M', '1/2'), P('F', '1/2')] },
    
    
    
    
    'SDG-0001-002501': GROUP_DN25, 'SDG-0002-002501': GROUP_DN25, 'SDG-0002-002502': GROUP_DN25,
    'SDG-0002-002503': GROUP_DN25, 'SDG-0003-002501': GROUP_DN25, 'SDG-0003-002502': GROUP_DN25,
    'SDG-0003-002503': GROUP_DN25, 'SDG-0007-002501': GROUP_DN25,
    'RDG-1001-002501': GROUP_DN25, 'RDG-1002-002501': GROUP_DN25, 'RDG-1002-012501': GROUP_DN25,
    'RDG-1003-002501': GROUP_DN25, 'RDG-1003-012501': GROUP_DN25,
    
    
    'SPC-0010-2560180': { src: 'технический каталог STOUT, стр. 237–238: G 1 1/2" НР', ports: [P('M', '1 1/2', 2)] },
    'SPC-0002-2560180': { src: 'технический каталог STOUT, стр. 244–245: G 1 1/2"', ports: [P('M', '1 1/2', 2)] },
    'SPC-0003-2560180': { src: 'технический каталог STOUT, стр. 244–245: G 1 1/2"', ports: [P('M', '1 1/2', 2)] },
    'RCP-0004-2560180': { src: 'прайс ROMMER: насос 25/60-180 (G 1 1/2" по типоразмеру, паспорт не открывали)', ports: [P('M', '1 1/2', 2)] },
    'RCP-0030-2560180': { src: 'прайс ROMMER: EVO 25/60-180 «с гайками» (G 1 1/2" по типоразмеру, паспорт не открывали)', ports: [P('M', '1 1/2', 2)] },
    'SPC-0011-2580180': { src: 'stout.ru, SPC-0011-2580180, стандарт подключения 1 1/2"', ports: [P('M', '1 1/2', 2)] },
    'SPC-0011-2560180': { src: 'паспорт SPC-0011 (stout_dbc0cd427cb8)', ports: [P('M', '1 1/2', 2)] },
    'SPC-0011-2540180': { src: 'паспорт STOUT SPC-0011, 25/40-180', ports: [P('M', '1 1/2', 2)] },
    'RCP-0004-2540180': { src: 'паспорт ROMMER PROFI RATE, 25/40-180', ports: [P('M', '1 1/2', 2)] },
    
    
    
    
    
    
    'BM 10030 21': { src: 'GIDRUSS BM-100-4D.21, схема обвязки HeatCalc',
      ports: [P('M', '1 1/4', 2, { role: 'к котлу' }),
              P('M', '1 1/4', 2, { role: 'боковой контур' }), P('M', '1', 6, { role: 'три контура' }),
              P('F', '1/2', 2, { role: 'воздухоотводчик, слив' })] },
    'hydro_high_flow_accessories': { src: 'комплект заглушек по свободным контурам BM-100-4D.21', ports: [] },
    
    'SDG-0018-002502': { src: 'паспорт STOUT SDG, чертёж 4.3.5',
      ports: [P('M', '1', 2, { role: 'к котлу' }), P('N', '1', 4, { role: 'к насосным группам' }), P('F', '1/2', 2, { role: 'воздухоотводчик, слив' })] },
    'SDG-0018-002503': { src: 'паспорт STOUT SDG, чертёж 4.3.5',
      ports: [P('M', '1', 2, { role: 'к котлу' }), P('N', '1', 6, { role: 'к насосным группам' }), P('F', '1/2', 2, { role: 'воздухоотводчик, слив' })] },
    'SDG-0018-004002': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.6, п. 5',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу' }), P('N', '1 1/2', 4, { role: 'к насосным группам' }), P('F', '1/2', 2, { role: 'воздухоотводчик, слив' })] },
    'SDG-0018-004003': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.6, п. 5',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу' }), P('N', '1 1/2', 6, { role: 'к насосным группам' }), P('F', '1/2', 2, { role: 'воздухоотводчик, слив' })] },
    
    
    
    
    'SDG-0016-004002': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.2, п. 1; концы к котлу — по SDG-0018',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу или ёмкости' }), P('N', '1 1/2', 4, { role: 'к насосным группам' })] },
    'SDG-0016-004003': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.2, п. 1; концы к котлу — по SDG-0018',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу или ёмкости' }), P('N', '1 1/2', 6, { role: 'к насосным группам' })] },
    'SDG-0016-004004': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.2, п. 1; концы к котлу — по SDG-0018',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу или ёмкости' }), P('N', '1 1/2', 8, { role: 'к насосным группам' })] },
    'SDG-0016-004005': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.2, п. 1; концы к котлу — по SDG-0018',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу или ёмкости' }), P('N', '1 1/2', 10, { role: 'к насосным группам' })] },
    'SDG-0016-004006': { src: 'паспорт SDG, ред. 30.03.2023 (stout_49e828f28dc3), табл. 4.3.2, п. 1; концы к котлу — по SDG-0018',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу или ёмкости' }), P('N', '1 1/2', 12, { role: 'к насосным группам' })] },
    
    
    'RDG-0017-004002': { src: 'паспорт RDG-0017 (rommer_266bcb1de3b1); гайки к группам и отвод 3/4" НР — по фото изделия rommer.ru', ports: [P('M', '1 1/2', 2, { role: 'к стрелке' }), P('N', '1 1/2', 4, { role: 'к группам' }), P('M', '3/4', 1, { role: 'нижний отвод (заглушка)' })] },
    'RDG-0017-004003': { src: 'паспорт RDG-0017 (rommer_266bcb1de3b1); гайки к группам и отвод 3/4" НР — по фото изделия rommer.ru', ports: [P('M', '1 1/2', 2, { role: 'к стрелке' }), P('N', '1 1/2', 6, { role: 'к группам' }), P('M', '3/4', 1, { role: 'нижний отвод (заглушка)' })] },
    'RDG-1017-004002': { src: 'как RDG-0017 (то же изделие в теплоизоляции, rommer.ru / teremonline.ru: фото — те же отводы); концы по RDG-0017-004002/3', ports: [P('M', '1 1/2', 2, { role: 'к стрелке' }), P('N', '1 1/2', 4, { role: 'к группам' }), P('M', '3/4', 1, { role: 'нижний отвод (заглушка)' })] },
    'RDG-1017-004003': { src: 'как RDG-0017 (то же изделие в теплоизоляции, rommer.ru / teremonline.ru: фото — те же отводы); концы по RDG-0017-004002/3', ports: [P('M', '1 1/2', 2, { role: 'к стрелке' }), P('N', '1 1/2', 6, { role: 'к группам' }), P('M', '3/4', 1, { role: 'нижний отвод (заглушка)' })] },
    'RDG-1017-004004': { src: 'как RDG-0017 (то же изделие в теплоизоляции, rommer.ru / teremonline.ru: фото — те же отводы); концы по RDG-0017-004002/3', ports: [P('M', '1 1/2', 2, { role: 'к стрелке' }), P('N', '1 1/2', 8, { role: 'к группам' }), P('M', '3/4', 1, { role: 'нижний отвод (заглушка)' })] },
    'RDG-1017-004005': { src: 'как RDG-0017 (то же изделие в теплоизоляции, rommer.ru / teremonline.ru: фото — те же отводы); концы по RDG-0017-004002/3', ports: [P('M', '1 1/2', 2, { role: 'к стрелке' }), P('N', '1 1/2', 10, { role: 'к группам' }), P('M', '3/4', 1, { role: 'нижний отвод (заглушка)' })] },
    
    
    
    'SDG-0015-004001': { src: 'технический каталог STOUT, стр. 277–278; стороны НР/ВР — по эскизу',
      ports: [P('M', '1 1/2', 2, { role: 'к котлу' }), P('F', '1 1/2', 2, { role: 'к системе' }), P('F', '1/2', 3, { role: 'воздухоотводчик, слив, термометр' })] },
    
    
    
    'RDG-0015-004003': { src: 'паспорт RDG-0015-004003 (rommer_266bcb1de3b1); НР к котлу и торцевые 3/4" НР — по фото паспорта',
      ports: [P('N', '1 1/2', 2, { role: 'к коллектору' }), P('U', '1 1/2', 2, { role: 'к котлу' }), P('M', '3/4', 2, { role: 'торцевые: грязевик (кран) и заглушка' })] },
    
    
    'GG 40PA0 20': { src: 'web.gidruss.ru, GRSS-40-22PF', ports: [P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    'GG 60PA0 20': { src: 'web.gidruss.ru, GRSS-60-28PF', ports: [P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    'GG 10PA0 20': { src: 'web.gidruss.ru, GRSS-100-35PF', ports: [P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    
    
    'GR 60G0T 04': { src: 'web.gidruss.ru, GR-60-25.EPP', ports: [P('M', '1', 4), P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    'GR 80G0T 04': { src: 'web.gidruss.ru, GR-80-32.EPP', ports: [P('M', '1 1/4', 4), P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    '11 00100 05': { src: 'web.gidruss.ru, GR-100-32', ports: [P('M', '1 1/4', 4), P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    '11 00150 04': { src: 'web.gidruss.ru, GR-150-40', ports: [P('M', '1 1/2', 4), P('U', '1/2', 3, { role: 'воздух, слив, термометр — число гнёзд не указано' })] },
    'SDG-0019-000001': { src: 'прайс STOUT «Соединение с шайбами G 1 1/2 F»; паспорт SDG, п. 4.2', ports: [P('N', '1 1/2', 2)] },
    
    
    
    
    'ASKON-MU-25M': { src: 'чертёж askon.su (резьбы не подписаны), обвязка в смете',
      ports: [P('M', '1', 1, { role: 'в группу' }), P('F', '1', 1, EXT('к трубе системы отопления')), P('F', '1/2', 2, { role: 'отводы 1/2": воздухоотводчик или заглушка' })] },
    
    'STH-0006-000024': { src: 'stout.ru, «Диаметр присоединительных патрубков»', ports: [P('M', '3/4')] },
    
    
    'STH-0005-000035': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'STH-0006-000050': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'STH-0006-000080': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'STH-0006-000100': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'STH-0006-000150': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'STH-0006-000200': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'STH-0006-000300': { src: 'каталог, поле conn (stout.ru)', ports: [P('M', '1')] },
    'SFW-0001-000020': { src: 'Паспорт латунных сетчатых фильтров STOUT SFW, табл. 4', ports: [P('F', '3/4', 2)] },
    'RFW-0001-000020': { src: 'Паспорт фильтра грубой очистки ROMMER RFW-0001, §3', ports: [P('F', '3/4', 2)] },
    '66193': { src: 'Паспорт UNIPUMP PH, §§2 и 3.2, выходы комплектных муфт', ports: [P('M', '3/4', 2)] },
    '23238': { src: 'Feron TM50, розеточный таймер', ports: [] },
    'dhw_recirc_power': { src: 'Кабель питания, гидравлических присоединений нет', ports: [] },
    
    
    'RCP-0005-152080': { src: 'паспорт RCP-0005 PROFI (rommer_25de040cca57)', ports: [P('F', '1/2', 2)] },
    'RCP-0005-151780': { src: 'паспорт RCP-0005 PROFI (rommer_01839daa8561)', ports: [P('F', '1/2', 2)] },
    'RCP-0005-150480': { src: 'паспорт RCP-0005 (rommer_19501b531fce)', ports: [P('F', '1/2', 2)] },
    'SIM-1001-635015': { src: 'паспорт термометров STOUT (stout_fbc3a558125d)', ports: [P('M', '1/2')] }
    
  };

  
  var NO_PORTS = /анкер|профиль монтажн|консоль монтажн|хомут|шпильк|трубка протект|теплоизоляц|k-flex|стабилизатор|дымоход|дюбел/i;

  
  var THREAD_RE = /(\d\s\d\/\d|\d\/\d|\d)\s*(?:"|″|'')/g;
  function threads(name) {
    var out = [], m;
    THREAD_RE.lastIndex = 0;
    while ((m = THREAD_RE.exec(name))) out.push(m[1].replace(/\s+/, ' '));
    return out;
  }
  
  function pressXThread(name) {
    var m = /(\d{2})\s*[хx]\s*(\d\s\d\/\d|\d\/\d|\d)(?![\d.])/.exec(name);
    return m ? { press: m[1], thread: m[2] } : null;
  }
  function pressSize(name) {
    var m = /(?:ВПр|НПр|штанга|труба)[^\d]*(\d{2})\b/i.exec(name) || /\b(\d{2})(?:х\d|\b)/.exec(name);
    return m ? m[1] : null;
  }

  function port(kind, size, qty) { return { kind: kind, size: String(size), qty: qty || 1 }; }

   
 
  function portsFromName(name) {
    var n = String(name || '');
    if (NO_PORTS.test(n)) return [];

    
    var word = function (w) { return new RegExp('(^|[^А-Яа-яЁё])' + w + '([^А-Яа-яЁё]|$)').test(n); };

    if (/^труба/i.test(n)) return [{ kind: 'P', size: pressSize(n) || '?', qty: 0, pipe: true }];

    
    
    
    
    var th = threads(n);
    var isPipeFit = /ВПр|НПр|PP-R/.test(n) || /\d{2}\s*[хx]\s*\d{2}/.test(n) ||
      (/^(угольник|переходник|тройник|муфта)/i.test(n) && /["″']\s*[хx]\s*\d{2}/.test(n));
    if (isPipeFit) {
      var px = pressXThread(n);
      var ps = px ? px.press : (/(\d{2})(?!.*\d{2})/.exec(n.replace(/[хx]?\s*\d+°/g, ' ').replace(/["″'](\s*[хx])?/g, ' ')) || [])[1] || pressSize(n);
      var thr = px ? px.thread : (/["″']\s*[хx]\s*\d{2}/.test(n) || /резьб|с НР|с ВР|-НР|-ВР/.test(n) ? th[0] : null);
      
      
      var ppr = /PP-R/.test(n);
      var male = /наружн\S* резьб|с НР|-НР/.test(n) || (ppr && word('НР')), female = /внутренн\S* резьб|с ВР|-ВР/.test(n) || (ppr && word('ВР'));
      var pk = /НПр/.test(n) && !/ВПр/.test(n) ? 'P' : 'S';
      var nEnds = /тройник/i.test(n) ? 3 : /крестовин/i.test(n) ? 4 : 2;
      var out = [];
      if (/ВПр|НПр/.test(n) && (n.match(/ВПр|НПр/g) || []).length > 1)
        out = n.match(/ВПр|НПр/g).map(function (t) { return port(t === 'ВПр' ? 'S' : 'P', ps); });
      else for (var e = 0; e < nEnds - (thr && (male || female) ? 1 : 0); e++) out.push(port(pk, ps));
      if (thr && male) out.push(port('M', thr));
      else if (thr && female) out.push(port('F', thr));
      return out;
    }
    if (/кронштейн/i.test(n)) return [];

    if (!th.length) return null;
    var t = th[0];

    
    
    if (/муфта переходн/i.test(n) && th.length >= 2) {
      var g2 = /(ВР|НР)\s*[\d\s\/]+["″']\s*[хx×]\s*(ВР|НР)/.exec(n);
      if (g2) return [port(g2[1] === 'НР' ? 'M' : 'F', th[0]), port(g2[2] === 'НР' ? 'M' : 'F', th[1])];
      var g = /НР/.test(n) && !/ВР/.test(n) ? 'M' : 'F';
      return [port(g, th[0]), port(g, th[1])];
    }
    if (/заглушк/i.test(n)) return [port(/ВР/.test(n) ? 'F' : 'M', t)];
    
    if (/^муфта/i.test(n) && th.length === 1 && word('ВР')) return [port('F', t, 2)];
    
    if (/футорк/i.test(n) && th.length >= 2) return [port('M', th[0]), port('F', th[1])];
    if (/ниппел/i.test(n)) return th.length >= 2 ? [port('M', th[0]), port('M', th[1])] : [port('M', t, 2)];
    if (/крестовин/i.test(n)) return [port(/НР/.test(n) ? 'M' : 'F', t, 4)];
    if (/^тройник/i.test(n)) return [port(/НР/.test(n) && !/ВР/.test(n) ? 'M' : 'F', t, 3)];

    
    
    var pair = /(ВР|НР)\s*[\/-]\s*(ВР|НР|накидная гайка)/i.exec(n);
    if (pair) {
      var k = function (s) { return /накид/i.test(s) ? 'N' : (s.toUpperCase() === 'НР' ? 'M' : 'F'); };
      return [port(k(pair[1]), t), port(k(pair[2]), t)];
    }
    if (word('ВН')) return [port('F', t), port('M', t)];
    if (word('НН')) return [port('M', t, 2)];
    if (word('ВВ')) return [port('F', t, 2)];
    
    if (/воздухоотводчик/i.test(n) && /НР/.test(n)) return [port('M', t)];
    if (/термометр|манометр/i.test(n) && /гильз/i.test(n)) return [port('M', t)];
    return null;
  }

  function baseId(it) {
    var id = String(it.originalId || it.id || '');
    return id.replace(/_.*$/, '');
  }

   
 
 
 
 
 
 
  var EXT_ROWS = [
    { re: /^SVB-0006-200020_cold$/, kind: 'M', size: '3/4', n: function (it) { return Number(it.q) || 1; }, role: 'вход ХВС из дома / шланг дренажа' },
    
    
    { re: /^SVB-0006-200020_drain$/, kind: 'M', size: '3/4', n: function (it) { return Number(it.q) || 1; }, role: 'шланг дренажа бойлера' },
    { re: /^SVB-1009-000020_dhwmix/, kind: 'M', size: '3/4', n: function () { return 1; }, role: 'выход ГВС в разводку дома' },
    
    { re: /^SVB-0006-200015_hydro_drain$/, kind: 'M', size: '1/2', n: function (it) { return Number(it.q) || 1; }, role: 'шланг слива гидроразделителя' },
    
    { re: /^SVB-0004-200020_hydro_drain$/, kind: 'M', size: '3/4', n: function (it) { return Number(it.q) || 1; }, role: 'шланг слива гидрострелки' },
    
    { re: /^SVB-0006-200015_buf_drain$/, kind: 'M', size: '1/2', n: function (it) { return Number(it.q) || 1; }, role: 'шланг слива буферной ёмкости' },
    
    
    
    { re: /^dhw_recirc_pump$/, kind: 'F', size: '3/4', n: function () { return 1; }, role: 'рециркуляция из дома' }
  ];

   
  function portsOf(it, loose) {
    
    
    
    
    var ids = [String(it.id || ''), baseId(it)];
    for (var i = 0; i < ids.length; i++) {
      var d = DEVICES[ids[i]];
      if (d) return { ports: d.ports, src: d.src, from: 'passport', dhwValve: !!d.dhwValve, slots: d.slots };
    }
    var p = portsFromName(it.name);
    if (p) return { ports: p, from: 'name' };
    var c = portsFromCatalog(it);
    if (c) return { ports: c, from: 'catalog' };
    if (!loose) return null;
    var cat = catOf(it);
    if (cat && isNoPortsCat(cat)) return { ports: [], from: 'category' };
    var s = portsFromCategory(cat, it.name) || portsFromSizes(it.name);
    return s ? { ports: s, from: 'analogy' } : null;
  }

   
 
 
  var catIndex = null, catSource = null;
  function setCatalog(c) { catSource = c; catIndex = null; }
  function catOf(it) {
    if (!catIndex) {
      var c = catSource || (typeof catalog !== 'undefined' ? catalog : (root.catalog || null));
      if (!c) return null;
      catIndex = {};
      Object.keys(c).forEach(function (k) {
        if (Array.isArray(c[k])) c[k].forEach(function (x) { if (x && x.id && !catIndex[x.id]) catIndex[x.id] = k; });
      });
    }
    return catIndex[String(it.id || '')] || catIndex[baseId(it)] || null;
  }
  var NO_PORT_CATS = /^(chimney_|flush_panels|installations|boiler_automation|air_sensors|ufh_mats|mats$|auto_cables|ufh_cables|thermostats|ufh_mech|ufh_electro|ufh_el_|sealants|cabinets_|snow_auto|leak_sensors|label_kits|protective_sleeves|sewer_silent|sewer_pumps|actuators|heads$|coolants|xps_kit|damper_tape|ss_oring|rad_shoe_set|rad_tube_set|conv_parts|vaillant_acc|well_auto|well_relays|well_parts|axial_fittings_pex|well_pumps|mounting_system|parts$|water_fittings_press_mp|water_parts|water_input_frame|ufh_mat$|radio_modules|leak_actuators|water_heater_power|extra_items|water_leak_protection|water_input_node|snow_axial_20)/;
  function isNoPortsCat(cat) { return NO_PORT_CATS.test(cat); }

   
 
 
  function portsFromCategory(cat, name) {
    var n = String(name || '');
    var dn = /DN\s*(20|25|32)/i.exec(n);
    var DN = { '20': '3/4', '25': '1', '32': '1 1/4' };
    if (!cat) return null;
    if (/^boilers_(baxi|vaillant|navien|gas)$/.test(cat))
      return [P('M', '3/4', 2, { role: 'подача/обратка отопления' }), P('M', '1/2', 2, { role: 'ХВС/ГВС' }), P('U', '3/4', 1, { role: 'газ' })];
    if (/^boilers_(plus|polis)$/.test(cat)) return [P('U', '1', 2, { role: 'подача/обратка отопления' })];
    if (/^(rads|rad_)/.test(cat)) return [P('U', '1/2', 4, { role: 'патрубки радиатора' })];
    if (/^convectors_/.test(cat)) return [P('U', '1/2', 2, { role: 'подача/обратка конвектора' })];
    if (/^exp_/.test(cat)) return [P('U', '3/4', 1, { role: 'патрубок бака' })];
    if (/^manifolds/.test(cat)) return [P('U', '1', 2, { role: 'главная труба коллектора' })];
    if (cat === 'outdoor_faucets') return [P('U', '3/4', 1, { role: 'вход' })];
    if (cat === 'h_valves') return [P('U', '1/2', 2, { role: 'подключение радиатора' })];
    if (cat === 'water_heaters_el') return [P('U', '1/2', 2, { role: 'ХВС/ГВС' })];
    if (/^filter_big_blue/.test(cat)) return [P('U', '1', 2, { role: 'вход/выход фильтра' })];
    if (cat === 'water_fittings') return [P('U', '1/2', 1, { role: 'резьбовой конец' })];
    if (cat === 'flat_water_inlet') return [P('U', '1/2', 2, { role: 'вход/выход' })];
    if (/^(groups_dn|collectors_dn|hydro_|collectorAltsAll|heat_exchanger_groups|mixing_units)/.test(cat)) {
      var sz = dn ? DN[dn[1]] : '1';
      return [P('U', sz, 2, { role: 'присоединение к котлу/контуру' })];
    }
    if (/pumps/.test(cat)) {
      var pm = /(?:^|\s)(15|25|32)\/\d{2}/.exec(n);
      return pm ? [P('U', { '15': '1', '25': '1 1/2', '32': '2' }[pm[1]], 2, { role: 'патрубки насоса' })] : null;
    }
    return null;
  }

   
 
  function portsFromSizes(name) {
    var n = String(name || '');
    var col = /(\d\s\d\/\d|\d\/\d|\d)\s*(?:"|″|'')\s*[хx]\s*(\d\s\d\/\d|\d\/\d|\d)\s*(?:"|″|'')\s*[хx]\s*(\d+)\s*вых/i.exec(n);
    if (col) return [P('U', col[1], 2, { role: 'главная труба' }), P('U', col[2], Number(col[3]), { role: 'выходы' })];
    var th = threads(n);
    if (!th.length) return null;
    return th.length === 1 ? [P('U', th[0], 2)] : [P('U', th[0], 1), P('U', th[1], 1)];
  }

   
 
 
  function portsFromCatalog(it) {
    var cp = it.ports;
    if (!cp && root.app && root.app.findCatalogItemById) cp = (root.app.findCatalogItemById(it.id) || {}).ports;
    if (!cp || !cp.cold) return null;
    var fem = cp.fem || [];
    var kind = function (k) { return fem.indexOf(k) >= 0 ? 'F' : 'M'; };
    var size = function (s) { return String(s).replace(/["″']/g, '').trim(); };
    var out = [];
    if (cp.cold) out.push(P(kind('cold'), size(cp.cold), 1, { role: 'вход ХВС' }));
    if (cp.dhw) out.push(P(kind('dhw'), size(cp.dhw), 1, { role: 'выход ГВС' }));
    if (cp.coil) out.push(P(kind('coil'), size(cp.coil), 2, { role: 'змеевик' }));
    if (cp.recirc) out.push(P(kind('recirc'), size(cp.recirc), 1, { ext: true, role: 'рециркуляция (в дом или заглушка)', usedIf: /_recirc/ }));
    return out;
  }

   
 
  function check(list, filter) {
    filter = filter || function (it) { return /^[12]\./.test(String(it.sectionTitle || it.group || '')); };
    var bal = {};      
    var unknown = [];  
    var ext = [];      
    var pipe = {};     
    var colOut = {}, colItem = {}, grpIn = {}; 
    var selected = (list || []).filter(function (it) { return !(it && it.isOpt) && filter(it); });
    var wide = selected.some(function (it) { return it.id === 'BM 10030 21'; });
    selected.forEach(function (it) {
      var q = Number(it.q) || 1;
      var r = portsOf(it);
      if (!r) { unknown.push(it); return; }
      if (wide && it.id === 'hydro_high_flow_accessories') {
        
        
        
        var ties = function (id) {
          return selected.reduce(function (n, x) {
            return n + (x.originalId === id + '_high_flow_header' ? Number(x.q) || 0 : 0);
          }, 0);
        };
        var side = ties('SPC-1011-000032') > 0;
        var normal = Math.min(3, Math.ceil(ties('SPC-1011-000025') / 2));
        var caps = [];
        if (normal < 3) caps.push(P('F', '1', 2 * (3 - normal)));
        if (!side && ties('SPC-1011-000025') <= 6) caps.push(P('F', '1 1/4', 2));
        r = { ports: caps, from: 'kit' };
      }
      r.ports.forEach(function (p) {
        if (p.pipe) { pipe[p.size] = (pipe[p.size] || 0) + q; return; }
        var n = (p.qty || 1) * q;
        
        if (p.role === 'к насосным группам') { colOut[p.size] = (colOut[p.size] || 0) + n; colItem[p.size] = it; }
        if (p.role === 'к коллектору' && p.kind === 'M') grpIn[p.size] = (grpIn[p.size] || 0) + n;
        
        
        var used = p.usedIf && (list || []).some(function (x) { return p.usedIf.test(String(x.originalId || '')); });
        if (p.ext && !used) { ext.push({ it: it, p: p, n: n }); return; }
        var key = (p.kind === 'S' || p.kind === 'P' ? 'пресс ' + p.size : p.size + '"');
        var b = bal[key] || (bal[key] = { M: 0, F: 0, N: 0, S: 0, P: 0, U: 0, who: [] });
        b[p.kind] += n;
        b.who.push({ id: baseId(it), name: it.name, kind: p.kind, n: n, from: r.from });
      });
      
      EXT_ROWS.forEach(function (x) {
        if (!x.re.test(String(it.originalId || ''))) return;
        var b = bal[x.size + '"']; if (!b) return;
        var k = x.n(it);
        b[x.kind] -= k;
        ext.push({ it: it, p: { kind: x.kind, size: x.size, role: x.role }, n: k });
      });
    });

    
    
    
    Object.keys(colOut).forEach(function (size) {
      var spare = colOut[size] - (grpIn[size] || 0);
      var b = bal[size + '"'];
      if (spare > 0 && b && b.N >= spare) {
        b.N -= spare;
        ext.push({ it: colItem[size], p: { kind: 'N', size: size, role: 'неиспользуемые выходы коллектора (заглушить)' }, n: spare });
      }
    });

    var problems = [];
    Object.keys(bal).forEach(function (key) {
      var b = bal[key];
      if (/^пресс/.test(key)) return; 
      
      
      var male = b.M, female = b.F + b.N, d = male - female;
      if (Math.abs(d) > b.U || (b.U - Math.abs(d)) % 2) problems.push({
        size: key, male: male, female: female, unsure: b.U,
        text: (d > 0
          ? key + ': наружных резьб ' + male + ', ответных (ВР и гаек) ' + female + ' — ' + d + ' НР без пары'
          : key + ': ответных (ВР и гаек) ' + female + ', наружных резьб ' + male + ' — ' + (-d) + ' ВР без пары') +
          (b.U ? ' (концов с неизвестным исполнением ' + b.U + ')' : '')
      });
    });
    
    
    var rows = (list || []).filter(function (it) { return !(it && it.isOpt) && filter(it); });   
    var builtIn = rows.filter(function (it) { var r = portsOf(it); return r && r.dhwValve; });
    
    
    var kit = rows.filter(function (it) { return /^SFB-0001-000001_tankload/.test(String(it.originalId || '')) && /Газов/i.test(String(it.group || '')); });
    if (builtIn.length && kit.length) problems.unshift({
      size: 'узел', text: 'внешний «' + kit[0].name + '» при котле со встроенным трёхходовым клапаном (' +
        builtIn[0].name + ', ' + (builtIn[0].id || '') + ') — комплект лишний'
    });
    var slots = rows.map(function (it) { var r = portsOf(it); return r && r.slots ? it.name + ': ' + r.slots : null; }).filter(Boolean);
    return { balance: bal, problems: problems, unknown: unknown, ext: ext, pipe: pipe, slots: slots };
  }

   
 
 
 
 
 
  function endCounts(r) {
    var cnt = {};
    r.ports.forEach(function (p) {
      
      if (p.pipe || p.usedIf) return;
      cnt[p.kind + p.size] = (cnt[p.kind + p.size] || 0) + (p.qty || 1);
    });
    return cnt;
  }
  function compareEnds(oldIt, newIt) {
    var a = portsOf(oldIt, true), b = portsOf(newIt, true);
    var unknownOld = !a, unknownNew = !b;
    var uncertain = false; 
    if (!unknownOld && !unknownNew) {
      var ca = endCounts(a), cb = endCounts(b);
      uncertain = Object.keys(ca).concat(Object.keys(cb)).some(function (k) { return k.charAt(0) === 'U'; });
    }
    if (unknownOld || unknownNew) return { status: 'unknown', unknownOld: unknownOld, unknownNew: unknownNew };
    if (uncertain) {
      
      var bySize = function (c) {
        var s = {};
        Object.keys(c).forEach(function (k) { var z = k.slice(1); s[z] = (s[z] || 0) + c[k]; });
        return s;
      };
      var sa = bySize(ca), sb = bySize(cb);
      var sdiff = Object.keys(Object.assign({}, sa, sb)).filter(function (z) { return (sa[z] || 0) !== (sb[z] || 0); })
        .map(function (z) { return { label: z + '"', was: sa[z] || 0, now: sb[z] || 0 }; });
      if (sdiff.length) return { status: 'diff', diff: sdiff, bySizeOnly: true };
      return { status: 'unknown', uncertain: true, unknownOld: false, unknownNew: false };
    }
    var keys = Object.keys(Object.assign({}, ca, cb));
    var diff = keys.filter(function (k) { return (ca[k] || 0) !== (cb[k] || 0); }).map(function (k) {
      return { label: (KIND_RU[k.charAt(0)] || k.charAt(0)) + ' ' + k.slice(1) + '"', was: ca[k] || 0, now: cb[k] || 0 };
    });
    return { status: diff.length ? 'diff' : 'same', diff: diff };
  }

  var api = { portsOf: portsOf, portsFromName: portsFromName, check: check, compareEnds: compareEnds, setCatalog: setCatalog, DEVICES: DEVICES, KIND_RU: KIND_RU, MATE: MATE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.assemblyCheck = api;
})(typeof window !== 'undefined' ? window : this);
