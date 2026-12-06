/* room_compose.js — ПРОТОТИП общего вида котельной из готовых кадров Blender (scratch, не продукт).
 *
 * Расстановка (как в проектах, замер по листу «Вид котельной спереди» 2025-210):
 *   слева направо — настенные котлы (низ корпуса на 1300 мм от пола), коллектор с насосными группами, напольный бойлер.
 * Трубы — по шагам, каждый шаг проверяется отдельно (параметр steps):
 *   1 — котлы до коллектора: подачи (общая линия) в левый нижний патрубок, обратки (общая линия) в правый;
 *   2 — коллектор с группами (внутри кадра узла);
 *   3 — котёл — бойлер: через трёхходовой клапан котла (патрубок «B»/«I» -> змеевик), либо от отдельной насосной группы загрузки;
 *   4 — бак ГВС над бойлером.
 * Порты — scratch/ports_all.json (трубы котлов и бойлера) и scratch/ports_hydro_all.json (устья коллектора), снимаются
 * tools/dump_ports.py со сборщиков узлов. Все кадры одной проекции (оси кадра котла, 1500 px/м).
 */
(function () {
  'use strict';
  var A = null;                           // приложение: подставляется в RoomView.html(app)
  var PXM = 1500;
  var UFH_BODY_BOT = 0.40, UFH_BODY_ABOVE_LOW = 0.30, UFH_BODY_MIN = 0.32;      // низ узла подмеса от пола (м) и на сколько он выше нижней точки кадра (замер по модели ufhmix: 0,69 и 0,39); UFH_BODY_MIN — ниже магистрали не помещаются над полом
  // ── фон стены: без фона (белый в светлой теме, тёмный в ночной), кирпич, серые блоки, брус; «из описания» берёт материал стены объекта
  var WALL_KINDS = ['off', 'auto', 'brick', 'block', 'wood'];
  var WALL_NAMES = { off: 'Без фона', auto: 'Как в описании объекта', brick: 'Кирпич', block: 'Серые блоки', wood: 'Дерево (брус)' };
  function isDark() { return !!(document.body && document.body.classList.contains('dark-mode')); }
  function wallFromObject(app) {
    var s = app.state || {};
    if (s.objectType === 'flat') return null;
    var ls = (s.detailedRooms && s.wallLayers) || [];
    for (var i = 0; i < ls.length; i++) {
      var id = String(ls[i].matId || '');
      if (/brick/.test(id)) return 'brick';
      if (/wood/.test(id)) return 'wood';
      if (/gas|ceramic|concrete/.test(id)) return 'block';
    }
    return s.mat === 1.3 ? 'wood' : s.mat === 0.8 ? 'block' : 'brick';
  }
  function wallKind(app) {
    var k = (app && app.state && app.state.roomWall) || 'off';
    if (k === 'auto') k = wallFromObject(app) || 'off';
    return k;
  }
  // плитка 1024 px = 1,28 м стены, стыкуется по обеим осям: кирпич 5 в ряду x 16 рядов, блок 2 x 4, брус 8 по высоте
  var WALL_TILES = {};
  function wallTile(kind, dark) {
    var key = kind + (dark ? 'd' : 'l'); if (WALL_TILES[key]) return WALL_TILES[key];
    var S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g = cv.getContext('2d'), seed = kind === 'brick' ? 7 : kind === 'block' ? 11 : 5;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function mix(c, d) { return 'rgb(' + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v + d))); }).join(',') + ')'; }
    if (kind === 'brick') {
      var bw = S / 5, bh = S / 16, m = 6;
      g.fillStyle = '#CDC6BA'; g.fillRect(0, 0, S, S);
      for (var r = 0; r < 16; r++) for (var c = -1; c < 5; c++) {
        var x = c * bw + (r % 2 ? bw / 2 : 0), d = (rnd() - 0.5) * 34, t = (rnd() - 0.5) * 18;
        g.fillStyle = mix([176 + t, 84 + d * 0.6, 58 + d * 0.5], d);
        g.fillRect(x + m / 2, r * bh + m / 2, bw - m, bh - m);
        for (var k = 0; k < 40; k++) { g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,235,210' : '60,25,15') + ',' + (0.05 + rnd() * 0.07).toFixed(3) + ')'; g.fillRect(x + m / 2 + rnd() * (bw - m), r * bh + m / 2 + rnd() * (bh - m), 2 + rnd() * 4, 2 + rnd() * 3); }
      }
    } else if (kind === 'block') {
      var w2 = S / 2, h2 = S / 4, j = 5;
      g.fillStyle = '#9EA2A6'; g.fillRect(0, 0, S, S);
      for (var r2 = 0; r2 < 4; r2++) for (var c2 = -1; c2 < 2; c2++) {
        var x2 = c2 * w2 + (r2 % 2 ? w2 / 2 : 0), d2 = (rnd() - 0.5) * 14;
        g.fillStyle = mix([186, 189, 192], d2); g.fillRect(x2 + j / 2, r2 * h2 + j / 2, w2 - j, h2 - j);
        for (var k2 = 0; k2 < 260; k2++) { g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255' : '70,74,80') + ',' + (0.04 + rnd() * 0.08).toFixed(3) + ')'; g.fillRect(x2 + j / 2 + rnd() * (w2 - j), r2 * h2 + j / 2 + rnd() * (h2 - j), 1 + rnd() * 3, 1 + rnd() * 3); }
      }
    } else {
      var n = 8, bh3 = S / n;
      for (var i = 0; i < n; i++) {
        var d3 = (rnd() - 0.5) * 30, y = i * bh3;
        var gr = g.createLinearGradient(0, y, 0, y + bh3);
        gr.addColorStop(0, mix([206, 160, 106], d3 + 8)); gr.addColorStop(0.5, mix([196, 148, 94], d3)); gr.addColorStop(1, mix([170, 124, 76], d3 - 6));
        g.fillStyle = gr; g.fillRect(0, y, S, bh3);
        for (var q = 0; q < 26; q++) {      // волокна: тонкие линии, стыкуются с началом по ширине
          var yy = y + 6 + rnd() * (bh3 - 12), x0 = rnd() * S, len = 120 + rnd() * 360, j1 = (rnd() - 0.5) * 5, j2 = (rnd() - 0.5) * 5;
          g.strokeStyle = 'rgba(' + (rnd() < 0.6 ? '95,60,28' : '230,196,150') + ',' + (0.10 + rnd() * 0.14).toFixed(3) + ')'; g.lineWidth = 1 + rnd() * 1.6;
          [0, -S].forEach(function (o) { g.beginPath(); g.moveTo(x0 + o, yy); g.bezierCurveTo(x0 + len / 3 + o, yy + j1, x0 + 2 * len / 3 + o, yy + j2, x0 + len + o, yy); g.stroke(); });
        }
        g.fillStyle = 'rgba(70,42,18,.75)'; g.fillRect(0, y, S, 4); g.fillStyle = 'rgba(255,230,190,.35)'; g.fillRect(0, y + 4, S, 2);
      }
    }
    if (dark) { g.fillStyle = 'rgba(8,10,14,.55)'; g.fillRect(0, 0, S, S); }
    WALL_TILES[key] = cv; return cv;
  }

  // труба обвязки по системе: наружный диаметр (как в смете: класс «22» — Ø22 нержавейка, Ø32 ППР, Ø26 металлопластик, Ø25 стабильная), вид и цвет
  var PIPE_SYS = { ss304: { od: 22, k: 'ss' }, ss316: { od: 22, k: 'ss' }, ppr: { od: 32, k: 'ppr' }, mp: { od: 26, k: 'mp' }, mp_r: { od: 26, k: 'mp' }, stable: { od: 25, k: 'stable' }, stable_r: { od: 25, k: 'stable' } };
  var PIPE_PAL = {
    ss: { edge: '#7B838B', mid: '#C7CDD3', hi: '#F7F9FA', ring: '#5E666E' },
    ppr: { edge: '#5E9453', mid: '#8CC57E', hi: '#D3EDCB', ring: '#3F6D38' },
    mp: { edge: '#B4BCC4', mid: '#EEF1F3', hi: '#FFFFFF', ring: '#8A939B' },
    stable: { edge: '#6B7279', mid: '#A5ABB1', hi: '#D8DCDF', ring: '#52585E' }
  };
  var PIPE_HEX = { ss: 0xC9CFD5, ppr: 0x8CC57E, mp: 0xEEF1F3, stable: 0xA5ABB1 };
  function pipeSys(mat) { return PIPE_SYS[mat] || PIPE_SYS.ss316; }
  // наружный диаметр трассы, мм: типоразмер по назначению (подводка котла, магистраль, греющий контур бойлера, ветка бака) из той же подборки, что и смета,
  // затем физический диаметр системы (22 → Ø26 у металлопластика, Ø32 у ППР и т. д.)
  function routeOd(sz, mat) {
    var L = A._bpSz || null, dl = A._dhwLoad && A._dhwLoad.size, lg = null;
    if (L) lg = sz === 'per' ? L.per : sz === 'tank' ? L.tank : sz === 'coil' ? (dl || L.per) : L.main;
    if (!lg) return pipeSys(mat).od;
    return (A.boilerPhysOd ? A.boilerPhysOd(mat, lg) : lg) || pipeSys(mat).od;
  }
  // типоразмер (логический, 22/28/35/42) трассы: у нержавейки равен наружному диаметру, у ППР, металлопластика и стабильной трубы наружный диаметр больше (22 -> Ø32, Ø26, Ø25)
  function routeNom(sz, mat) {
    var L = A._bpSz || null, dl = A._dhwLoad && A._dhwLoad.size, lg = null;
    if (L) lg = sz === 'per' ? L.per : sz === 'tank' ? L.tank : sz === 'coil' ? (dl || L.per) : L.main;
    return lg || pipeSys(mat).od;
  }
  window.RoomPipe = { sys: pipeSys, hex: PIPE_HEX, od: routeOd, nom: routeNom };
  var BOILER_Z = 0.85;                    // низ корпуса настенного котла от пола, м: подключения котла на ~0,8 м от пола (каталог Meibes 2021, схема подключения котла, стр. 125)
  var YP = -0.16;                         // общая плоскость труб вдоль стены (ось патрубков коллектора)
  // Коллекторы висят низко, как в проектах и по практике монтажа (низ коллектора не ниже 300 мм от пола, оптимум около 500; в документах STOUT и СП цифры нет):
  // подключения к котлу — на уровне концов заводских патрубков котла (низ котла − 0,47 м), магистрали идут к ним почти прямо, без подъёмов и спусков.
  // Петли тёплого пола уходят вниз к полу. Положение коллектора можно сдвинуть руками (state.roomViewPos[fid] = [вправо, вверх], м) — запоминается в смете.
  var ZLOW = BOILER_Z - 0.47;
  function posOf(fid) { var P = (A && A.state && A.state.roomViewPos) || {}, q = P[fid], r = q ? [+q[0] || 0, +q[1] || 0] : [0, 0]; if (fid.charAt(0) === 'u') r[1] = Math.max(r[1], UFH_BODY_MIN - UFH_BODY_BOT); return r; }      // сохранённый ранее сдвиг узла подмеса ниже предела (магистрали не поместятся) срезается
  var REF = null;

  // ── бойлер слева или справа от котла (state.roomViewTankSide: 'l' | 'r', по умолчанию справа, как в проектах).
  // Слева бойлер зеркален: кадр отражается по вертикали оси, патрубки змеевика смотрят на котёл; в 3D модель разворачивается на 180° вокруг оси.
  var FORCE_R = false;                 // сторона по умолчанию из админки «слева» не собралась: этот проход строится справа
  function tankSide() {
    var v = A && A.state && A.state.roomViewTankSide;
    if (FORCE_R) return 'r';
    if (v === 'l' || v === 'r') return v;                      // выбор в смете главнее
    var d = A && A.appSettings && A.appSettings.room_view;     // иначе сторона по умолчанию из админки (app_settings.room_view)
    return d && d.tank === 'l' ? 'l' : 'r';
  }
  function mirrorFr(fr) {
    var z = {}; Object.keys(fr.zones || {}).forEach(function (k) { var q = fr.zones[k]; z[k] = [1 - q[2], q[1], 1 - q[0], q[3]]; });
    var o = {}; Object.keys(fr).forEach(function (k) { o[k] = fr[k]; });
    o.o = [fr.w - fr.o[0], fr.o[1]]; o.zones = z; o.mir = true;
    return o;
  }
  function mirrorPorts(pp) {
    return pp.map(function (p) { var q = {}; Object.keys(p).forEach(function (k) { q[k] = p[k]; }); q.pos_m = [-p.pos_m[0], p.pos_m[1], p.pos_m[2]]; if (p.dir) q.dir = [-p.dir[0], p.dir[1], p.dir[2]]; return q; });
  }
  // картинки слоёв декодируются один раз: при сдвиге коллектора сцена пересобирается, а слои те же
  var IMGC = {};
  function img(src) {
    if (IMGC[src]) return IMGC[src];
    var pr;
    if (src.indexOf('mirror:') === 0) {         // зеркальное отражение кадра слева направо (классы деталей _id.png сохраняют цвет: отражение по целым пикселям)
      pr = img(src.slice(7)).then(function (im) {
        var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        var g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(im, 0, 0);
        return new Promise(function (res, rej) {
          var o = new Image(); o.onload = function () { o._orig = im.src; res(o); }; o.onerror = rej;
          if (c.toBlob) c.toBlob(function (bl) { o.src = bl ? URL.createObjectURL(bl) : c.toDataURL('image/png'); }, 'image/png'); else o.src = c.toDataURL('image/png');
        });
      });
    } else pr = new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = src; });
    IMGC[src] = pr; pr.catch(function () { if (IMGC[src] === pr) delete IMGC[src]; });
    return pr;
  }
  function proj(p) {
    return [p[0] * REF.x[0] + p[1] * REF.y[0] + p[2] * REF.z[0], p[0] * REF.x[1] + p[1] * REF.y[1] + p[2] * REF.z[1]];
  }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function at(p, x, y, z) { return [x === null ? p[0] : x, y === null ? p[1] : y, z === null ? p[2] : z]; }

  var HEADF = null;
  function boilerFrames() {
    var cap = null, orig = A.wmSheet, origK = A.boilerFrameKey;
    A.wmSheet = function (o) { cap = o; return ''; };
    var wasOn = A.wmPreviewOn; A.wmPreviewOn = function () { return true; };
    // газовый Haier в смете может стоять под артикулом PNGB…: для кадра он тот же корпус
    A.boilerFrameKey = function (it) { var k = origK.call(A, it); if (k) return k; return /^PNGB/i.test(String(it.displaySku || it.id || '')) && /одноконтур/i.test(String(it.name || '')) ? 'haier1' : null; };
    try { A.renderBoilerNodeScheme(); } finally { A.wmSheet = orig; A.wmPreviewOn = wasOn; A.boilerFrameKey = origK; }
    var fr = cap ? cap.frames.filter(function (f) { return !f.head; }) : [], out = [];
    HEADF = cap ? (cap.frames.filter(function (f) { return f.head; })[0] || null) : null;     // общая труба каскада с одним сепаратором шлама (app.renderBoilerNodeScheme)
    // каскад: одинаковые котлы кадр сметы склеивает в один, а на виде их столько, сколько в смете
    fr.forEach(function (f) { var n = Math.max(1, (f.it && (f.it.q || f.it.qty || f.it.count)) || 1); for (var i = 0; i < n; i++) out.push(f); });
    return out;
  }
  // нужного кадра спереди нет (ROMMER, редкие комплектации) — берём ближайший готовый: сначала без «_rm», затем отрезая хвосты ключа
  function pickKey(idx, key) {
    // Сначала теряем признак каскада «_c» (обратный клапан), а не признаки состава «_nf/_ns»: срезание хвоста
    // с конца дарило котлу фильтр и сепаратор воздуха, которых в смете нет (status_n_c_nf_ns → «status» с красным фильтром).
    var c = [key, String(key).replace(/_rm/, ''), String(key).replace(/_c(?=_|$)/, ''), String(key).replace(/_rm/, '').replace(/_c(?=_|$)/, '')], i, k;
    for (i = 0; i < c.length; i++) if (idx[c[i]]) return c[i];      // точное совпадение раньше любого срезания хвоста
    for (i = 0; i < c.length; i++) {
      k = c[i];
      while (k) { if (idx[k]) return k; var n = k.lastIndexOf('_'); if (n < 1) break; k = k.slice(0, n); }
    }
    return null;
  }
  // кадр коллектора с группами: нужного насоса нет — берём ближайшую модель ТОГО ЖЕ бренда (у ROMMER кадры только с PROFI,
  // у STOUT — с SPC-0011 без суффикса). Раньше pickKey отбрасывал суффиксы по одному и в смете ROMMER с насосом EVO показывал
  // коллектор и группы STOUT. Другой бренд, число групп и тип коллектора не подменяются: нет кадра — нет вида (и плашка).
  function pickHydro(idx, key) {
    if (idx[key]) return key;
    var m = /^(.*?)(_p[a-z0-9]+)$/.exec(String(key));
    if (!m) return null;
    var alt = /_r(_i)?$/.test(m[1]) ? '_pprofi' : '';
    return idx[m[1] + alt] ? m[1] + alt : null;
  }
  function baseKey(k) { return A.blBase(k).replace(/_c(_rm)?$/, '').replace(/_rm$/, ''); }

  function dhwKeys() {
    var eq = A.currentEquipmentList || [], sku = function (it) { return String(it.displaySku || it.id || ''); };
    // все бойлеры каталога: SWH-1110 (стандартный), SWH-2110 (OptiBase), SWH-3110 (электро), SWH-4110 (DUPLEX, нержавейка), RWH-2110 (ROMMER)
    var boiler = eq.find(function (it) { return !it.isOpt && /^(SWH|RWH)-(1110|2110|3110|4110)-0\d{5}$/i.test(sku(it)); });
    if (!boiler) return null;
    var s = sku(boiler).toUpperCase(), vol = parseInt(s.slice(-3), 10); if (vol === 190) vol = 200;
    // кадры бойлеров есть для трёх серий: b (OptiBase), gt (ROMMER), e (электро). Остальные берут кадр ближайшей модели того же объёма
    var BK = { 'SWH-2110': 'b', 'RWH-2110': 'gt', 'SWH-3110': 'e', 'SWH-1110': 's', 'SWH-4110': 'd' };      // SWH-1110 (300 и 500 л) — свой вид «s»; остальные объёмы берут ближайший кадр
    var di = (A.nodeIndex && DATA && DATA.DI) || {};
    var order = [BK[s.slice(0, 8)], 'b', 'gt', 'e', 'd'], tank = null, i, k;
    for (i = 0; i < order.length && !tank; i++) if (di[order[i] + vol + '_k']) tank = order[i] + vol;
    if (!tank) {                       // такого объёма нет ни в одной серии — ближайший по объёму из b
      var best = null; [150, 200, 300, 500].forEach(function (v) { if (best === null || Math.abs(v - vol) < Math.abs(best - vol)) best = v; });
      tank = 'b' + best;
    }
    var exp = eq.find(function (it) { return !it.isOpt && /^STW-0015-0000(24|18|12)$/i.test(sku(it)); });
    return { tank: tank, exp: exp ? 't' + sku(exp).slice(-2) : null };
  }

  // кадр термостатического клапана ГВС по смете: STOUT SVM-0125 — «mix», ROMMER RVM-0122 — «mix_r»
  function mixValve() {
    var it = (A.currentEquipmentList || []).find(function (x) { return !x.isOpt && /^(SVM-0125|RVM-0122)-/i.test(String(x.displaySku || x.id || '')); });
    return it ? (/^RVM/i.test(String(it.displaySku || it.id)) ? 'mix_r' : 'mix') : null;
  }
  // steps: до какого шага включительно рисовать трубы (1..4)
  async function build(steps) {
    steps = steps || 4;
    var bi = A.boilerIndex(), di = A.nodeIndex('dhw', A.DHW_DIR, 'dhw.json?v=4'), hi = A.nodeIndex('hydro', A.HYDRO_DIR, 'hydro.json?v=8');
    var PB = DATA.PB;
    var PH = DATA.PH;
    var bf = boilerFrames();
    if (!bf.length) return null;
    // кадры строго спереди (img/*_front): те же узлы, вид без перспективного наклона
    var BI = DATA.BI; hi = DATA.HI; di = DATA.DI;
    bf = bf.map(function (f) { var kk = pickKey(BI, f.key); return { id: f.id, key: kk || f.key, fr: kk ? BI[kk] : null, path: f.path.replace('/boiler_node/', '/boiler_node_front/').replace(/boiler_[^/]+$/, 'boiler_' + (kk || f.key)), stand: /^haier/.test(f.key) && !!(f.it && f.it.brand && !/Haier/i.test(String(f.it.brand))) }; }).filter(function (f) { return f.fr; });
    if (!bf.length) { return null; }
    REF = bf[0].fr.ax;
    var layers = [], routes = [], notes = [];

    // ── котлы: на стене, низ корпуса на BOILER_Z, патрубки котла приводятся в общую плоскость труб YP (стена на кадре не рисуется)
    // бойлер слева от котла: он стоит первым у левого края (зеркальный кадр, патрубки змеевика справа), котлы и всё правее сдвигаются так,
    // чтобы между бойлером и котлом встали колонки подъёма змеевика (260 и 140 px от конца патрубков) и расширительные баки
    var dk = dhwKeys(), left = false, LT = null, tkey0 = dk ? dk.tank + '_k' : null, SGN = 1;
    if (tankSide() === 'l' && tkey0 && DATA.DI[tkey0] && PB['dhw:' + tkey0]) {
      var frL = DATA.DI[tkey0], axL = Math.abs(frL.ax.x[0]), tpL = mirrorPorts(PB['dhw:' + tkey0]), cfgL = null;
      try { cfgL = A.buildSchemeConfig ? A.buildSchemeConfig() : null; } catch (e) { }
      var off0 = 0.25 + (frL.w - frL.o[0]) / axL, xPort = off0 + tpL[0].pos_m[0];
      LT = { fr: mirrorFr(frL), tp: tpL, off0: off0, right: Math.max(off0 + frL.o[0] / axL, xPort), need: xPort + 260 / PXM + 0.12 };
      LT.body = LT.right + 0.10;                        // корпус котла правее корпуса бойлера
      if (cfgL && (cfgL.tankHeating || cfgL.tankDhw)) LT.body = Math.max(LT.body, xPort + 0.553 + 0.16 + 0.10);   // и правее пары расширительных баков над бойлером (красный стоит в 0,553 м от патрубков, радиус бака до 0,16 м)
      left = true; SGN = -1;
    }
    var bx = 0.25, bports = [];
    bf.forEach(function (f) {
      var q = PB['boiler:' + baseKey(f.key)];
      if (!q) { notes.push('нет портов котла ' + f.key); return; }
      if (left && !bports.length) {        // первый котёл: порты правее колонок змеевика, корпус правее корпуса бойлера
        var minP = Math.min.apply(null, q.map(function (p) { return p.pos_m[0]; })), bodyL = -f.fr.o[0] / Math.abs(f.fr.ax.x[0]);
        bx = Math.max(LT.need - minP, LT.body - bodyL, 0.25);
      }
      var off = [bx, YP - q[0].pos_m[1], BOILER_Z];
      layers.push({ kind: 'boiler', fid: f.id, key: f.key, fr: f.fr, off: off, src: f.path + '.webp', stand: f.stand });
      var P = q.map(function (p) { return add(p.pos_m, off); });
      // 3 конца — подача, выход на бойлер (обратка змеевика уходит в обратку котла), обратка; 4 конца (Navien SYS) — ещё и свой патрубок обратки бойлера
      bports.push({ sup: P[0], mid: P.length >= 3 ? P[1] : null, mr: P.length === 4 ? P[2] : null, ret: P[P.length - 1], key: f.key, dS: -q[0].pos_m[1], dM: P.length >= 3 ? -q[1].pos_m[1] : null, dMR: P.length === 4 ? -q[2].pos_m[1] : null, dR: -q[q.length - 1].pos_m[1] });
      bx += (f.fr.w / PXM) * 0.9 + 0.25;
    });

    // ── общая труба каскада: один сепаратор шлама RFW-0081 на общей обратке для всех котлов (паспорт: «рекомендуется использовать обратный
    //    трубопровод»), стоит правее последнего котла, трубы котлов сходятся на её верх. Один котёл — фильтр у самого котла, головы нет.
    var HEAD = null;
    var _hkE = null; try { _hkE = A.hydroFrameKey(); } catch (e) { _hkE = null; }
    if (HEADF && bports.length > 1 && !_hkE && !dk) {
      var hkk = pickKey(BI, HEADF.key), hfr = hkk ? BI[hkk] : null;
      if (hfr && hfr.o) {
        var hbl = -hfr.o[0] / Math.abs(hfr.ax.x[0]);                 // левый край кадра от его начала, м
        var hox = bx - hbl + 0.05;
        HEAD = { key: hkk, fr: hfr, off: [hox, YP + 0.081, BOILER_Z] };
        layers.push({ kind: 'head', fid: 'bh', key: hkk, fr: hfr, off: HEAD.off, src: HEADF.path.replace('/boiler_node/', '/boiler_node_front/').replace(/boiler_[^/]+$/, 'boiler_' + hkk) + '.webp' });
        // концы труб кадра общей трубы (рендер build_header): подача справа (x +0,10), обратка слева (x −0,10), верх z +0,06, низ z −0,47
        HEAD.top = { sup: add([0.10, -0.081, 0.06], HEAD.off), ret: add([-0.10, -0.081, 0.06], HEAD.off) };
        HEAD.bot = { sup: add([0.10, -0.081, -0.47], HEAD.off), ret: add([-0.10, -0.081, -0.47], HEAD.off) };
        bx = hox + (hfr.w - hfr.o[0]) / Math.abs(hfr.ax.x[0]) + 0.25;
      }
    }

    var cfgE = null; try { cfgE = A.buildSchemeConfig ? A.buildSchemeConfig() : null; } catch (e) { }
    // объём бака отопления: из конфигурации схемы, а если там 0 (бак в смете есть, а схема его не учла) — из строки сметы
    if (cfgE && !cfgE.tankHeating) { var vS = expVolHeat(); if (vS) { cfgE = Object.assign({}, cfgE, { tankHeating: vS }); } }
    var needExp = !!(cfgE && (cfgE.tankHeating || cfgE.tankDhw)), exps = [];
    var tkey = dk ? dk.tank + '_k' : null, willTank = !!(tkey && di[tkey] && PB['dhw:' + tkey]);
    // бак отопления, когда бойлера на виде нет (над бойлером пара баков ставится ниже, у его колонок): настенный 12–24 л висит патрубком вниз
    // на высоте низа котла, больше 24 л — на полу на ножках. xT — ось спуска к обратке, м. Врезка в обратку, как у бака над бойлером
    function heatExpAt(xT) {
      var vH = cfgE && cfgE.tankHeating; if (!vH) return null;
      var floH = vH > 24, vvH = null;
      (floH ? [35, 50, 80, 100, 150, 200, 300] : [12, 18, 24]).forEach(function (v) { var k0 = (floH ? 'f' : 'h') + v; if (di[k0] && PB['dhw:' + k0] && (vvH === null || Math.abs(v - vH) < Math.abs(vvH - vH))) vvH = v; });
      if (vvH === null) { notes.push('нет кадра бака h' + vH); return null; }
      if (vvH !== vH) notes.push('бак ' + vH + ' л показан моделью на ' + vvH + ' л');
      var keyH = (floH ? 'f' : 'h') + vvH, ppH = PB['dhw:' + keyH], frH = di[keyH], RfH = frH.w / 2 / PXM;
      var offH = floH ? [xT + RfH + 0.05, 0, 0] : [xT - ppH[0].pos_m[0], YP - ppH[0].pos_m[1], BOILER_Z - ppH[0].pos_m[2]];
      layers.push({ kind: 'dhw', fid: 'exh', key: keyH, fr: frH, off: offH, src: A.DHW_DIR.replace('dhw_node', 'dhw_node_front') + 'dhw_' + keyH + '.webp' });
      var eH = { fid: 'exh', key: keyH, role: 'ret', text: 'Расширительный бак отопления ' + vH + ' л', port: proj(add(ppH[0].pos_m, offH)), depth: -ppH[0].pos_m[1], floor: floH, side: floH ? (RfH + 0.05) * PXM : 0, wM: floH ? 2 * RfH + 0.10 : 2 * RfH };
      exps.push(eH);
      return eH;
    }

    // ── коллектор с группами: правее котлов, низ коллектора на уровне низа котлов
    var hk = A.hydroFrameKey();
    var hkey = hk ? pickHydro(hi, hk.key) : null, hb = hkey ? hkey.replace(/_p[a-z0-9]+$/, '') : null;
    var hp = hb ? PH[hb] : null;
    var hOff = null;
    if (hkey && hi[hkey] && hp && hp.boiler.length === 2) {
      var ZC = BOILER_Z + 0.075, pH = posOf('h0');          // входы коллектора от котла — на нижнем уровне подключений
      var xHyd = bx + 0.35;
      // бойлера нет: бак отопления на стене между котлом и коллектором, над обраткой; коллектор сдвигается вправо на ширину бака
      if (!willTank && cfgE && cfgE.tankHeating) {
        var eB = heatExpAt(bx + 0.10);
        if (eB && !eB.floor) xHyd += eB.wM + 0.15;          // напольный бак переносится ниже (relocateFloorExp), место у коллектора ему не нужно
      }
      hOff = [xHyd + pH[0], YP - hp.boiler[0].pos_m[1], ZC + pH[1]];
      layers.push({ kind: 'hydro', fid: 'h0', key: hkey, pf: hk.pf || '', pfs: pumpFams(), baked: (/_p[a-z0-9]+$/.exec(hkey) || [''])[0], pid: hk.pid, fr: hi[hkey], off: hOff, src: A.HYDRO_DIR.replace('hydro_node', 'hydro_node_front') + 'hydro_' + hkey + '.webp' });
    } else notes.push('нет кадра коллектора');

    // ── бойлер: напольный (пол z = 0), справа от коллектора; кадр «…_k» — только два подключения змеевика, высоты патрубков по паспорту объёма
    var tankOff = null, tp = null;
    if (willTank) {
      var maxX = hp ? Math.max.apply(null, hp.outlets.map(function (o) { return o.pos_m[0]; })) : 0.3;
      tp = left ? LT.tp : PB['dhw:' + tkey];
      var mixExtra = 0;                                 // широкие узлы подмеса вместо значков: потребителям нужно больше места до бойлера
      if (!hOff && !left) plainCons().forEach(function (cn) { var nn = mixN(cn); if (nn) mixExtra += mixW(nn) / PXM - 0.42; });
      var spanM = (!left && A.boilerTankSpanM) ? A.boilerTankSpanM(plainCons().length) : 1.5;   // расстояние котёл – бойлер: то же число, что в смете (app.boilerTankSpanM)
      tankOff = left ? [LT.off0, YP - tp[0].pos_m[1], 0] : [(hOff ? hOff[0] - posOf('h0')[0] + maxX + 0.40 : bx + spanM + Math.max(0, mixExtra)) + (needExp ? 0.55 : 0) - tp[0].pos_m[0], YP - tp[0].pos_m[1], 0];   // с баками отопления и ГВС между потребителями и бойлером нужно место для пары
      layers.push({ kind: 'dhw', fid: 'w0', key: tkey, fr: left ? LT.fr : di[tkey], fr0: di[tkey], mir: left, off: tankOff, src: A.DHW_DIR.replace('dhw_node', 'dhw_node_front') + 'dhw_' + tkey + '.webp' });
      // расширительные баки парой на стене у колонок змеевика, выше верха бойлера, на одной высоте; красный (отопления) дальше от бойлера, белый (ГВС) ближе.
      // Справа от котла пара стоит слева от бойлера, слева от котла — зеркально, справа от него
      if (needExp) {
        var frT = di[tkey], xb = tankOff[0] + tp[0].pos_m[0], xe0 = xb - SGN * 260 / PXM;
        var topZ = tankOff[2] + frT.o[1] / Math.abs(frT.ax.z[1]), zOrig = topZ + 0.12 - 0.046;   // низ клапана бака на 0,12 м выше верха бойлера
        [['exh', 'h', cfgE.tankHeating, xe0 - SGN * 0.38, 'Расширительный бак отопления', 'ret'], ['exw', 't', cfgE.tankDhw, xe0 - SGN * 0.06, 'Расширительный бак ГВС', 'cw']].forEach(function (e) {
          // модели баков есть на 12, 18 и 24 л; на другой объём (35, 50, 80, 100 л) бак показывается ближайшей по объёму моделью, подпись остаётся с настоящим объёмом
          // настенные баки (12, 18, 24 л) висят патрубком вниз над бойлером; бак отопления больше 24 л стоит на полу на ножках (35-300 л, подключение сверху)
          var flo = e[1] === 'h' && e[2] > 24, vv = null;
          (flo ? [35, 50, 80, 100, 150, 200, 300] : [12, 18, 24]).forEach(function (v) { var k0 = (flo ? 'f' : e[1]) + v; if (di[k0] && PB['dhw:' + k0] && (vv === null || Math.abs(v - e[2]) < Math.abs(vv - e[2]))) vv = v; });
          var key = (flo ? 'f' : e[1]) + (e[2] ? vv : e[2]), pp = PB['dhw:' + key];
          if (!e[2]) return;                                  // бака этого контура в смете нет (у котла свой встроенный)
          if (!vv || !di[key] || !pp) { notes.push('нет кадра бака ' + e[1] + e[2]); return; }
          if (vv !== e[2]) notes.push('бак ' + e[2] + ' л показан моделью на ' + vv + ' л');
          var Rf = di[key].w / 2 / PXM, axT = Math.abs(frT.ax.x[0]), edge = SGN === 1 ? tankOff[0] - frT.o[0] / axT : tankOff[0] + (frT.w - frT.o[0]) / axT;    // бак на полу вплотную к бойлеру со стороны магистралей
          var off = flo ? [edge - SGN * (0.15 + Rf), 0, 0] : [e[3], YP - pp[0].pos_m[1], zOrig];
          layers.push({ kind: 'dhw', fid: e[0], key: key, fr: di[key], off: off, src: A.DHW_DIR.replace('dhw_node', 'dhw_node_front') + 'dhw_' + key + '.webp' });
          exps.push({ fid: e[0], key: key, role: e[5], text: e[4] + ' ' + e[2] + ' л', port: proj(add(pp[0].pos_m, off)), depth: -pp[0].pos_m[1], floor: flo, side: flo ? (di[key].w / 2 / PXM + 0.05) * PXM : 0 });
        });
      }
      // термостатический клапан ГВС (SVM-0125 / RVM-0122): на стене над бойлером, по оси корпуса, на 0,30 м выше его верха.
      // Кадр «mix»/«mix_r» (tools/render_dhw_node.py, mixer) — клапан с кранами на входах; трубы ГВС на виде не рисуются, как и линия ХВС у бака
      var mv = mixValve();
      if (mv && di[mv]) {
        var lw = layers.filter(function (l) { return l.fid === 'w0'; })[0], bw = layerBox(lw, lw.off);
        var offM = [(bw.x0 + bw.x1) / 2, YP, bw.zt + 0.30];
        layers.push({ kind: 'dhw', fid: 'exm', key: mv, fr: di[mv], off: offM, src: A.DHW_DIR.replace('dhw_node', 'dhw_node_front') + 'dhw_' + mv + '.webp' });
        exps.push({ fid: 'exm', key: mv, role: 'mix', text: 'Клапан термостатический ГВС' });
      }
      // коллектор с группами шире своих патрубков (воздухоотводчики, крышки групп): бойлер справа с парой баков не должен в него упираться —
      // сдвигаем бойлер и баки вправо до зазора 0,10 м от габарита коллектора
      if (hOff && !left) {
        var hL = layers.filter(function (l) { return l.kind === 'hydro'; })[0], hx1 = hL ? layerBox(hL, hL.off).x1 : -1e9;
        var mine = layers.filter(function (l) { return l.fid === 'w0' || l.fid === 'exh' || l.fid === 'exw' || l.fid === 'exm'; });
        var minX0 = Math.min.apply(null, mine.map(function (l) { return layerBox(l, l.off).x0; }));
        var dxT = hx1 + 0.10 - minX0;
        if (dxT > 0) {
          mine.forEach(function (l) { l.off[0] += dxT; });              // у бойлера l.off — это сам tankOff
          exps.forEach(function (e) { if (e.port) e.port = [e.port[0] + dxT * PXM, e.port[1]]; });
        }
      }
    } else if (dk) notes.push('нет кадра бойлера ' + tkey);

    // ── напольный бак отопления (больше 24 л) стоял на полу между потребителями и бойлером, а магистрали к змеевику и коллектору
    //    идут на высоте 0,15–0,45 м — прямо сквозь бак. Ставим его в конец ряда, куда магистрали не идут: бойлер справа от котла
    //    (или бойлера нет, а есть коллектор) — слева от котлов, бойлер слева — справа за последним прибором; обратка продлевается до спуска бака
    (function relocateFloorExp() {
      var e = exps.filter(function (x) { return x.fid === 'exh' && x.floor; })[0];
      if (!e || !(willTank || hOff)) return;
      var lt = layers.filter(function (l) { return l.fid === 'exh'; })[0]; if (!lt) return;
      var bxs = layers.filter(function (l) { return l !== lt; }).map(function (l) { return layerBox(l, l.off); });
      if (!bxs.length) return;
      var b0 = layerBox(lt, lt.off), w = b0.x1 - b0.x0, farR = !!left;
      var nx0 = farR ? Math.max.apply(null, bxs.map(function (b) { return b.x1; })) + 0.15 : Math.min.apply(null, bxs.map(function (b) { return b.x0; })) - 0.15 - w;
      var dx = nx0 - b0.x0;
      lt.off = [lt.off[0] + dx, lt.off[1], lt.off[2]];
      e.port = [e.port[0] + dx * PXM, e.port[1]];
      if (!farR) e.side = -Math.abs(e.side);              // слева от котлов труба от патрубка уходит вправо, к котлам
      e.far = farR ? 'r' : 'l';
    })();

    // ── трубы: на картинке только горизонтали и вертикали (вид спереди, как на эталоне владельца). Считаем в пикселях кадра.
    //    Три линии котлов: подача, обратка, подача на змеевик; порядок высот подбирается по числу пересечений.
    var xinfo = null;
    if (HEAD && left) {                         // бойлер слева от котлов: маршруты строятся зеркально, общую трубу на этом виде не рисуем
      layers = layers.filter(function (l) { return l.kind !== 'head'; });
      notes.push('общая труба каскада с сепаратором шлама не показана: бойлер слева от котлов (переключите «справа»)');
      HEAD = null;
    }
    // уровни труб от котлов до общей трубы: выше (обратка) и ниже (подача), шаг 90 px, как у остальных магистралей
    var yEndH = proj([0, YP, BOILER_Z - 0.47])[1], yA = { ret: yEndH + 45, sup: yEndH + 135 };
    // ни коллектора, ни бойлера, но есть потребители или бак отопления: магистрали идут от котла к потребителям (радиаторы на насосе котла,
    // узлы подмеса) и к баку отопления на стене за ними — как на принципиальной схеме этой же сметы
    var plainOnly = !hOff && !(tankOff && tp) && bports.length > 0 && (plainCons().length > 0 || !!(cfgE && cfgE.tankHeating));
    var headOnly = !!HEAD && !hOff && !(tankOff && tp) && !plainOnly;
    if (headOnly) {      // ни коллектора, ни бойлера: только котлы и общая труба, ниже трубы обрезаны («к гидравлике»)
      var hb = bports.map(function (b) { return { sup: proj(b.sup), ret: proj(b.ret), dS: b.dS, dR: b.dR }; });
      var hTs = proj(HEAD.bot.sup), hTr = proj(HEAD.bot.ret);
      var hl = [];
      hb.forEach(function (b) {
        hl.push({ role: 'sup', sz: 'per', d0: b.dS, ext0: [0, -0.23 * PXM], pts: [b.sup, [b.sup[0], yA.sup]] });
        hl.push({ role: 'ret', sz: 'per', d0: b.dR, ext0: [0, -0.23 * PXM], pts: [b.ret, [b.ret[0], yA.ret]] });
      });
      hl.push({ role: 'sup', sz: 'main', d1: 0.081, ext1: [0, -0.23 * PXM], pts: [[Math.min.apply(null, hb.map(function (b) { return b.sup[0]; })), yA.sup], [hTs[0], yA.sup], hTs] });
      hl.push({ role: 'ret', sz: 'main', d1: 0.081, ext1: [0, -0.23 * PXM], pts: [[Math.min.apply(null, hb.map(function (b) { return b.ret[0]; })), yA.ret], [hTr[0], yA.ret], hTr] });
      // над сепаратором обратка продолжается вверх от его верхнего крана до верхнего конца кадра (там труба обрезана — «к гидравлике»)
      var hTopR = proj(HEAD.top.ret), hSepTop = proj(add([-0.10, -0.081, -0.10], HEAD.off));
      hl.push({ role: 'ret', sz: 'main', d0: 0.081, pts: [hTopR, [hTopR[0], hSepTop[1]]] });
      hl.forEach(function (ln) { ln.scr = true; ln.planeMm = ln.role === 'sup' ? 107 : 70; routes.push(ln); });
      xinfo = { c: 0, same: 0 };
    }
    if (bports.length && (hOff || (tankOff && tp) || plainOnly)) {
      var pL = null, pR = null, dL = null, dRr = null;
      if (hOff) {
        var L = hp.boiler[0], R = hp.boiler[1];
        if (L.pos_m[0] > R.pos_m[0]) { var t = L; L = R; R = t; }
        pL = proj(add(L.pos_m, hOff)); pR = proj(add(R.pos_m, hOff)); dL = -L.pos_m[1]; dRr = -R.pos_m[1];
      }
      var haveTank = !!(tankOff && tp);
      var cS = haveTank ? proj(add(tp[0].pos_m, tankOff)) : null, cR = haveTank ? proj(add(tp[1].pos_m, tankOff)) : null;
      // без коллектора подача отопления уходит открытым концом левее подъёма змеевика, обратка принимает возврат бойлера
      var nhCons = [], nhR = [];
      var retEnd = 0;                                    // бойлер слева, коллектора нет: правый конец обратки (дальний порт котла или потребитель)
      if (!hOff) {
        var xPortMax = Math.max.apply(null, bports.map(function (b) { return Math.max(proj(b.sup)[0], proj(b.ret)[0], b.mid ? proj(b.mid)[0] : 0); }));
        if (HEAD && !haveTank) xPortMax = Math.max(xPortMax, (bx - 0.30) * PXM);     // каскад без бойлера: потребители и бак — правее общей трубы с сепаратором
        pL = [left || !haveTank ? xPortMax + 0.30 * PXM : cS[0] - 400, 0]; pR = haveTank ? [cS[0] - 140 * SGN, 0] : [xPortMax, 0]; retEnd = xPortMax;
        nhCons = plainCons();
        if (nhCons.length) {
          var xr0 = xPortMax + 0.30 * PXM;
          var xlim = left || !haveTank ? 1e9 : cS[0] - 260 - (exps.length ? 0.62 : 0.18) * PXM, SEP = 0.125 * PXM, PAIR = Math.min(0.42 * PXM, (xlim - xr0 - SEP) / nhCons.length);
          var yTop = proj([0, YP, BOILER_Z + 0.20])[1];
          var xcur = xr0;
          nhCons.forEach(function (cn, k) {                  // у каждой пары: обратка слева, подача справа — как выходы групп коллектора
            var nn = mixN(cn);
            if (nn) {                                        // узел подмеса целиком: подача — нижний порт клапана, возврат — угольник слева (шаг 72 мм)
              var sfM = mixSfx(cn), sx0 = xcur + 0.06 * PXM, pp = PB['ufhmix:' + nn + sfM], zmin = Math.min(pp[0].pos_m[2], pp[1].pos_m[2]);       // подача — угольник слева, возврат — нижний порт справа
              var pU = posOf('u' + k);
              var offU = [sx0 / PXM - pp[0].pos_m[0] + pU[0], YP - pp[0].pos_m[1], ZLOW - zmin + pU[1]];
              var fsx = sfM || (mixPumpFam() === 'pprofi130' && DATA.UI[nn + '_r'] ? '_r' : '');        // кадр узла с насосом ROMMER (у узла ROMMER — свой кадр «_rm»)
              layers.push({ kind: 'ufhmix', fid: 'u' + k, key: String(nn) + sfM, pf: mixPumpFam(), fr: DATA.UI[String(nn) + fsx], off: offU, src: UFHMIX_DIR + 'ufhmix_' + nn + fsx + '.webp?v=3' });
              cn.sup = add(pp[0].pos_m, offU); cn.ret = add(pp[1].pos_m, offU); cn.noIcon = true; cn.N = nn;
              nhR.push({ rx: proj(cn.ret)[0], sx: proj(cn.sup)[0], y: yTop, ys: proj(cn.sup)[1], yr: proj(cn.ret)[1], d1: -pp[0].pos_m[1] });
              xcur = sx0 + (0.2985 + 0.05 * nn + 0.12) * PXM;
            } else {
              var rx2 = xcur, sx2 = rx2 + SEP;
              nhR.push({ rx: rx2, sx: sx2, y: yTop });
              cn.sup = [sx2 / PXM, YP, -yTop / PXM]; cn.ret = [rx2 / PXM, YP, -yTop / PXM];
              xcur += PAIR;
            }
          });
          pL = [nhR[nhR.length - 1].sx, 0];
          nhR.forEach(function (r) { retEnd = Math.max(retEnd, r.rx); });
        }
        if (left) pR = [retEnd, 0];
        if (!haveTank) {
          pR = [retEnd, 0];
          // бак отопления без бойлера и коллектора: на стене правее последнего потребителя (правее гребёнки узла подмеса с воздухоотводчиком)
          var xT = (nhR.length ? Math.max.apply(null, nhR.map(function (r) { return Math.max(r.sx, r.rx); })) + 0.35 * PXM : xPortMax + 0.35 * PXM) / PXM;
          if (nhCons.some(function (cn) { return cn.N; })) xT += 0.12;
          layers.forEach(function (l) { if (l.kind === 'ufhmix' && l.fr) xT = Math.max(xT, layerBox(l, l.off).x1 + 0.25); });      // ось спуска бака: правее гребёнки на полуширину бака и зазор      // гребёнка шире своих портов: труба бака не должна идти сквозь неё
          var eH = heatExpAt(xT);
          if (eH) pR = [Math.max(retEnd, eH.port[0] - eH.side), 0];
        }
      }
      var loadPump = !!(A.buildSchemeConfig && (A.buildSchemeConfig() || {}).loadPump);
      var useB = haveTank && !loadPump && bports.some(function (b) { return b.mid; });
      if (haveTank && loadPump) notes.push('загрузка бойлера от отдельной группы: нет кадра группы');
      if (haveTank && !loadPump && !useB) notes.push('у котла нет патрубка на бойлер, а загрузка не от насосной группы');
      // у котла свой патрубок обратки бойлера: обратка змеевика идёт к нему отдельной линией (свой уровень), а не в обратку котла
      var MR = useB && bports.some(function (b) { return b.mr; });
      var roles = MR ? ['sup', 'ret', 'ld', 'lr'] : useB ? ['sup', 'ret', 'ld'] : ['sup', 'ret'];
      // трубы от трёхходового клапана котла (подача отопления и патрубок на бойлер) стоят слишком близко: разводим их коленом под клапаном до 75 мм между осями
      var GAP = 0;   // колена под клапаном убраны: выходы A и B клапана идут параллельно вниз, как на образцах проектов
      var bs = bports.map(function (b) {
        var o = { sup: proj(b.sup), ret: proj(b.ret), mid: b.mid ? proj(b.mid) : null, mr: b.mr ? proj(b.mr) : null, jS: 0, jM: 0, dS: b.dS, dM: b.dM, dMR: b.dMR, dR: b.dR };
        if (o.mid && Math.abs(o.mid[0] - o.sup[0]) < GAP) { var dir = o.mid[0] >= o.sup[0] ? 1 : -1, d = (GAP - Math.abs(o.mid[0] - o.sup[0])) / 2; o.jS = -dir * d; o.jM = dir * d; }
        o.supx = o.sup[0] + o.jS; o.midx = o.mid ? o.mid[0] + o.jM : 0;
        return o;
      });
      var yEnd = proj([0, YP, BOILER_Z - 0.47])[1];   // конец заводского патрубка настенного котла (низ корпуса − 0,47 м): уровни линий считаем от него, а не от портов, у разных котлов они разные
      var STEP = 90, Y0 = Math.max(yEnd + 45, haveTank ? cR[1] - STEP + 70 : 0);
      if (HEAD) Y0 = Math.max(Y0, proj(HEAD.bot.ret)[1] + 45);
      // узлы подмеса тёплого пола. Низ узла (насосная группа и гребёнка) висит на UFH_BODY_BOT от пола плюс ручной сдвиг монтажника (posOf).
      // Магистрали идут ПОД узлом: порты узла смотрят вниз, и труба к ним спускается по свободному месту, а не сквозь гребёнку, поэтому верхняя
      // магистраль опускается до «низ самого нижнего узла − 8 см» (ниже она не уйдёт: см. UFH_BODY_MIN и movePos). Петли в кадре свисают ниже узла,
      // в 3D они доходят до пола (room_3d.js, stretchLoops) и магистрали проходят перед ними
      if (!hOff) {
        var ufhLow = 1e9;
        nhCons.forEach(function (cn, k) { if (cn.N) ufhLow = Math.min(ufhLow, UFH_BODY_BOT + posOf('u' + k)[1]); });
        if (ufhLow < 1e9) Y0 = Math.max(Y0, -(ufhLow - 0.08) * PXM);
      }
      if (!hOff) nhCons.forEach(function (cn, k) {
        if (!cn.N) return;
        var lu = layers.filter(function (l) { return l.fid === 'u' + k; })[0]; if (!lu || !lu.fr) return;
        var zBase = layerBox(lu, lu.off).zb - posOf('u' + k)[1], dzAuto = (UFH_BODY_BOT - UFH_BODY_ABOVE_LOW) - zBase;      // ручной сдвиг уже в lu.off, его не трогаем
        if (Math.abs(dzAuto) < 0.005) return;
        var dy = dzAuto * Math.abs(REF.z[1]), dz = dzAuto;
        lu.off[2] += dz; cn.sup = add(cn.sup, [0, 0, dz]); cn.ret = add(cn.ret, [0, 0, dz]);
        var r = nhR[k]; if (r) { if (r.ys != null) r.ys -= dy; if (r.yr != null) r.yr -= dy; }
      });      // уровни магистрали к коллектору — ниже концов общей трубы   // ret ниже порта обратки бойлера минимум на шаг: спуск обратки виден, а не «ступенька» в 20 px
      if (MR && !hOff && !left) pR = [retEnd, 0];     // своя обратка бойлера: обратка котла идёт только к потребителям, не к бойлеру
      function build(perm, sw) {
        var yl = {}; roles.forEach(function (r, i) { yl[r] = Y0 + STEP * perm[i]; });
        var xe = haveTank ? cS[0] - 260 * SGN : 0, xj = haveTank ? cS[0] - 140 * SGN : 0;
        if (sw) { var xt = xe; xe = xj; xj = xt; }   // 4 конца котла: подъём обратки змеевика может стоять и дальше от бойлера, чем подъём подачи   // подъём подачи змеевика дальше от бойлера, чем спуск его обратки: без пересечения (слева от котла — зеркально)
        var lines = [];
        var minX = function (k) { return Math.min.apply(null, bs.filter(function (b) { return b[k]; }).map(function (b) { return k === 'sup' ? b.supx : k === 'mid' ? b.midx : b[k][0]; })); };
        var maxX = function (k) { return Math.max.apply(null, bs.filter(function (b) { return b[k]; }).map(function (b) { return k === 'sup' ? b.supx : k === 'mid' ? b.midx : b[k][0]; })); };
        var hTopS = HEAD ? proj(HEAD.top.sup) : null, hTopR = HEAD ? proj(HEAD.top.ret) : null, hBotS = HEAD ? proj(HEAD.bot.sup) : null, hBotR = HEAD ? proj(HEAD.bot.ret) : null;
        bs.forEach(function (b) {
          lines.push({ role: 'sup', sz: 'per', d0: b.dS, ext0: [0, -0.23 * PXM], jog: b.jS ? [b.jS, 0.06 * PXM] : null, pts: [b.sup, [b.supx, HEAD ? yA.sup : yl.sup]] });
          lines.push({ role: 'ret', sz: 'per', d0: b.dR, ext0: [0, -0.23 * PXM], pts: [b.ret, [b.ret[0], HEAD ? yA.ret : yl.ret]] });
          if (useB && b.mid) lines.push({ role: 'ld', sz: 'coil', d0: b.dM, ext0: [0, -0.23 * PXM], jog: b.jM ? [b.jM, 0.15 * PXM] : null, pts: [b.mid, [b.midx, yl.ld]] });
          // по ходу воды — от магистрали вверх к патрубку (конец d1): «lr с d0» у tankLift/tankRoutes — только труба от самого бойлера
          if (MR && b.mr) lines.push({ role: 'lr', sz: 'coil', d1: b.dMR, ext1: [0, -0.23 * PXM], pts: [[b.mr[0], yl.lr], b.mr] });
        });
        if (HEAD) {          // котлы → верх общей трубы; от низа общей трубы спуск до уровня магистрали (она дальше идёт к коллектору от этой точки)
          lines.push({ role: 'sup', sz: 'main', d1: 0.081, pts: [[minX('sup'), yA.sup], [hTopS[0], yA.sup], hTopS] });
          lines.push({ role: 'ret', sz: 'main', d1: 0.081, pts: [[minX('ret'), yA.ret], [hTopR[0], yA.ret], hTopR] });
          lines.push({ role: 'sup', sz: 'main', d0: 0.081, pts: [hBotS, [hBotS[0], yl.sup]] });
          lines.push({ role: 'ret', sz: 'main', d0: 0.081, pts: [hBotR, [hBotR[0], yl.ret]] });
        }
        exps.forEach(function (e) {      // бак отопления врезается в обратку, бак ГВС заканчивается отводом к линии ХВС
          if (e.role === 'mix') return;   // клапан ГВС: своих труб на виде нет
          if (e.role === 'ret' && e.floor) {          // напольный бак: на плоском виде труба идёт вбок от патрубка и вниз мимо бака, в 3D - вверх, назад к стене и вниз за баком
            var x3 = e.port[0] / PXM, y3 = -e.port[1] / PXM, yr3 = -yl.ret / PXM;
            lines.push({ role: 'ret', sz: 'tank', d0: e.depth, pts: [e.port, [e.port[0] - e.side, e.port[1]], [e.port[0] - e.side, yl.ret]], p3: [[x3, y3, e.depth], [x3, y3 + 0.10, e.depth], [x3, y3 + 0.10, 0.07], [x3, yr3, 0.07]] });
          } else if (e.role === 'ret') lines.push({ role: 'ret', sz: 'tank', d0: e.depth, pts: [e.port, [e.port[0], yl.ret]] });
          else lines.push({ role: 'cw', sz: 'tank', planeMm: e.depth * 1000, pts: [e.port, [e.port[0], e.port[1] + 0.14 * PXM]] });
        });
        // стояки радиаторов на насосе котла уходят в стену (глубина конца 0), а не заканчиваются в воздухе у значка потребителя; у узла подмеса конец - на порту (глубина порта d1)
        nhR.forEach(function (r) { lines.push({ role: 'sup', sz: 'main', d1: r.d1 != null ? r.d1 : 0, pts: [[r.sx, yl.sup], [r.sx, r.ys || r.y]] }); lines.push({ role: 'ret', sz: 'main', d1: r.d1 != null ? r.d1 : 0, pts: [[r.rx, yl.ret], [r.rx, r.yr || r.y]] }); });
        var mS = HEAD ? hBotS[0] : minX('sup'), mR = HEAD ? hBotR[0] : minX('ret');       // с общей трубой магистраль начинается под ней, без неё — у самых котлов
        lines.push({ role: 'sup', sz: 'main', d1: dL, pts: hOff ? [[mS, yl.sup], [pL[0], yl.sup], pL] : [[mS, yl.sup], [pL[0], yl.sup]] });
        if (MR) {                // обратка котла — только к коллектору или потребителям: начинается у дальнего от них котла
          var rS = pR[0] >= mR ? mR : maxX('ret');
          lines.push({ role: 'ret', sz: 'main', d1: dRr, pts: hOff ? [[rS, yl.ret], [pR[0], yl.ret], pR] : [[rS, yl.ret], [pR[0], yl.ret]] });
        } else if (left && useB) lines.push({ role: 'ret', sz: 'main', d1: dRr, pts: hOff ? [[xj, yl.ret], [pR[0], yl.ret], pR] : [[xj, yl.ret], [pR[0], yl.ret]] });     // бойлер слева: обратка начинается у спуска змеевика и идёт через котлы к коллектору
        else lines.push({ role: 'ret', sz: 'main', d1: dRr, pts: hOff ? [[mR, yl.ret], [haveTank && useB ? xj : pR[0], yl.ret]].concat(haveTank && useB ? [[pR[0], yl.ret], pR] : [[pR[0], yl.ret], pR]) : [[mR, yl.ret], [pR[0], yl.ret]] });
        if (useB) {
          lines.push({ role: 'ld', sz: 'coil', d1: -tp[0].pos_m[1], ext1: [0.075 * PXM, 0], pts: [[left ? maxX('mid') : minX('mid'), yl.ld], [xe, yl.ld], [xe, cS[1]], cS] });
          lines.push({ role: 'lr', sz: 'coil', d0: -tp[1].pos_m[1], ext0: [0.075 * PXM, 0], pts: [cR, [xj, cR[1]], [xj, MR ? yl.lr : yl.ret]] });
          if (MR) lines.push({ role: 'lr', sz: 'coil', pts: [[xj, yl.lr], [left ? maxX('mr') : minX('mr'), yl.lr]] });
        }
        // напольный бак в конце ряда: обратка продлевается от своего крайнего конца до спуска бака
        exps.forEach(function (e) {
          if (!e.far) return;
          var xd = e.port[0] - e.side, ext = e.far === 'l' ? 1e9 : -1e9;
          lines.forEach(function (ln) { if (ln.role !== 'ret' || ln.sz === 'tank') return; ln.pts.forEach(function (p) { if (Math.abs(p[1] - yl.ret) < 0.5) ext = e.far === 'l' ? Math.min(ext, p[0]) : Math.max(ext, p[0]); }); });
          if (Math.abs(ext) < 1e8 && (e.far === 'l' ? xd < ext : xd > ext)) lines.push({ role: 'ret', sz: 'main', pts: [[ext, yl.ret], [xd, yl.ret]] });
        });
        return { lines: lines, yl: yl };
      }
      function crossings(lines, all) {
        var segs = [];
        lines.forEach(function (ln) { for (var i = 0; i < ln.pts.length - 1; i++) segs.push({ role: ln.role, a: ln.pts[i], b: ln.pts[i + 1] }); });
        var n = 0;
        for (var i = 0; i < segs.length; i++) for (var j = i + 1; j < segs.length; j++) {
          var p1 = segs[i], q1 = segs[j];
          if (p1.role === q1.role || (!all && ((p1.role === 'ret' && q1.role === 'lr') || (p1.role === 'lr' && q1.role === 'ret')))) continue;
          var ph = Math.abs(p1.a[1] - p1.b[1]) < 1e-6, qh = Math.abs(q1.a[1] - q1.b[1]) < 1e-6;
          if (ph === qh) continue;
          var h = ph ? p1 : q1, v = ph ? q1 : p1, x = v.a[0], y = h.a[1];
          if (x > Math.min(h.a[0], h.b[0]) + 1 && x < Math.max(h.a[0], h.b[0]) - 1 && y > Math.min(v.a[1], v.b[1]) + 1 && y < Math.max(v.a[1], v.b[1]) - 1) n++;
        }
        return n;
      }
      var perms = roles.length === 4 ? perm4() : roles.length === 3 ? (bs.length > 1 || left ? [[2, 1, 0], [2, 0, 1], [1, 2, 0], [1, 0, 2], [0, 2, 1], [0, 1, 2]] : [[2, 1, 0]]) : [[1, 0]], best = null;   // как на эталоне: сверху подача змеевика, ниже обратка, ниже подача
      // 4 конца: подача, обратка и подача змеевика — в том же порядке, что у котла с 3 концами (снизу подача, выше обратка, сверху змеевик): так
      // сборка 3D проходит без сближения подачи (190 мм) и обратки (160 мм); обратка змеевика на своей глубине, её уровень подбирается
      function perm4() { var o = []; [0, 1, 2, 3].forEach(function (a) { [0, 1, 2, 3].forEach(function (b) { [0, 1, 2, 3].forEach(function (c) { [0, 1, 2, 3].forEach(function (d) { if (a !== b && a !== c && a !== d && b !== c && b !== d && c !== d && a > b && b > c) o.push([a, b, c, d]); }); }); }); }); return o; }
      // глубина от стены, мм до оси трубы: подача — в плоскости патрубков котла (105–107), обратка и змеевик ближе к стене; в одной плоскости линии
      // разных контуров не пересекаются, пересечения на виде спереди — это проход одной трубы за другой (основа для 3D).
      // Своя обратка бойлера у котла (4 конца): подача и обратка змеевика на виде спереди пересекаются всегда (подача уходит вверх к верхнему
      // патрубку бойлера), а обратка котла к напольному баку по другую сторону котлов проходит под патрубком обратки бойлера: у обратки бойлера своя
      // плоскость (55 мм на плоском виде, 120 мм от стены в 3D — между подачей змеевика и обраткой котла, от патрубка котла на 87 мм — сдвиг 33 мм)
      var PLANE = { sup: 107, ret: 70, lr: MR ? 55 : 70, ld: 40 };
      var joinRL = function (a, b) { return !MR && ((a === 'ret' && b === 'lr') || (a === 'lr' && b === 'ret')); };
      function same(L) { var n = 0; for (var i = 0; i < L.length; i++) for (var j = i + 1; j < L.length; j++) { if (L[i].role === L[j].role || PLANE[L[i].role] !== PLANE[L[j].role] || L[i].role === 'cw' || L[j].role === 'cw') continue; if (crossings([L[i], L[j]], true) > 0 && !joinRL(L[i].role, L[j].role)) n++; }
        // в 3D подача (190 мм) и обратка котла (160 мм) ближе 34 мм между осями: спуск обратки от котла сквозь магистраль подачи недопустим
        // (проверка сборки 3D); спуск подачи от патрубка идёт на глубине патрубка, его пересечение с обраткой допустимо
        for (i = 0; i < L.length; i++) for (j = 0; j < L.length; j++) if (L[i].role === 'sup' && L[i].sz !== 'per' && L[j].role === 'ret' && L[j].sz === 'per' && crossings([L[i], L[j]]) > 0) n++;
        return n; }
      (MR ? [0, 1] : [0]).forEach(function (sw) {
        perms.forEach(function (pm) { var r = build(pm, sw), c = crossings(r.lines), sc = MR ? same(r.lines) : 0; if (!best || sc < best.sc || (sc === best.sc && c < best.c)) best = { c: c, sc: sc, r: r, pm: pm }; });
      });
      if (MR) best.r.lines.forEach(function (ln) { if (ln.role === 'lr') ln.z3 = 0.12; });
      best.r.lines.forEach(function (ln) { ln.scr = true; routes.push(ln); });
      best.r.lines.forEach(function (ln) { if (ln.role !== 'cw') ln.planeMm = PLANE[ln.role]; });
      var sameCross = 0;
      (function () { var L = best.r.lines; for (var i = 0; i < L.length; i++) for (var j = i + 1; j < L.length; j++) { if (L[i].role === L[j].role || L[i].planeMm !== L[j].planeMm) continue; if (crossings([L[i], L[j]], MR) > 0 && !joinRL(L[i].role, L[j].role)) sameCross++; } })();
      notes.push('пересечений на виде спереди: ' + best.c + ', в одной плоскости: ' + sameCross + ' (глубина от стены, мм: подача 107, обратка 70, змеевик 40' + (MR ? ', обратка змеевика 55' : '') + ')');
      xinfo = { c: best.c, same: sameCross };
    }

    // ── потребители над группами: радиатор или тёплый пол с подписью мощности (значки по образцу владельца), группы по буквам ключа кадра
    var cons = [];
    if (hk && hp && hOff) {
      var og = hp.outlets.slice().sort(function (a1, b1) { return a1.pos_m[0] - b1.pos_m[0]; });
      var kws = groupKw();
      for (var gi = 0; gi < hk.g.length; gi++) {
        var oR = og[2 * gi], oS = og[2 * gi + 1];
        if (!oR || !oS) break;
        if (/[ef]/.test(hk.g[gi])) { var oT = oR; oR = oS; oS = oT; }       // левое исполнение: подача слева, обратка справа
        cons.push({ kind: hk.g[gi] === 'd' ? 'rad' : 'floor', kw: kws[gi] || '', ret: add(oR.pos_m, hOff), sup: add(oS.pos_m, hOff) });
      }
    }
    if (!hOff && typeof nhCons !== 'undefined' && nhCons && nhCons.length && nhCons[0].sup) nhCons.forEach(function (cn) { cons.push(cn); });
    var problems = checkLayout(layers, routes, xinfo);
    if (left && problems.length && !FORCE_R && !(A.state && A.state.roomViewTankSide === 'l')) {     // слева по умолчанию, а не по выбору в смете: не собралось — остаётся справа
      FORCE_R = true;
      try { return await build(steps); } finally { FORCE_R = false; }
    }
    problems.forEach(function (t) { notes.push('раскладка: ' + t); });
    return { layers: layers, routes: routes, notes: notes, cons: cons, exps: exps, problems: problems, side: left ? 'l' : 'r' };
  }
  // проверка раскладки до рисования: корпуса не налезают друг на друга, трубы не идут сквозь чужое оборудование, в одной плоскости трубы разных контуров не пересекаются.
  // Трубы вида спереди лежат в пикселях кадра (1 м = PXM), концы труб у собственных патрубков внутри габарита своего узла — это стык, а не пересечение
  function checkLayout(layers, routes, xi) {
    var out = [], i, j, eps = 0.02;
    for (i = 0; i < layers.length; i++) for (j = i + 1; j < layers.length; j++) {
      var a = layerBox(layers[i], layers[i].off), b = layerBox(layers[j], layers[j].off);
      if (a.x0 < b.x1 - eps && a.x1 > b.x0 + eps && a.zb < b.zt - eps && a.zt > b.zb + eps) out.push(layerName(layers[i]) + ' упирается в ' + layerName(layers[j]));
    }
    // у узла подмеса петли гребёнки свисают ниже его корпуса (в 3D они доходят до пола) и магистрали проходят перед ними: для труб считаем низ самого узла
    var boxes = layers.map(function (l) { var b = layerBox(l, l.off); return { l: l, b: b, zbBody: l.kind === 'ufhmix' ? b.zb + UFH_BODY_ABOVE_LOW : b.zb }; });
    routes.forEach(function (r) {
      if (!r.scr) return;
      var P = r.pts.map(function (p) { return [p[0] / PXM, -p[1] / PXM]; }), ends = [P[0], P[P.length - 1]];
      boxes.forEach(function (o) {
        var b = o.b, pad = 0.06;
        if (ends.some(function (e) { return e[0] > b.x0 - pad && e[0] < b.x1 + pad && e[1] > b.zb - pad && e[1] < b.zt + pad; })) return;     // свой узел
        for (var k = 0; k < P.length - 1; k++) {
          var x0 = Math.min(P[k][0], P[k + 1][0]), x1 = Math.max(P[k][0], P[k + 1][0]), z0 = Math.min(P[k][1], P[k + 1][1]), z1 = Math.max(P[k][1], P[k + 1][1]);
          if (x0 < b.x1 - 0.01 && x1 > b.x0 + 0.01 && z0 < b.zt - 0.01 && z1 > o.zbBody + 0.01) { out.push('труба «' + r.role + '» идёт сквозь ' + layerName(o.l)); return; }
        }
      });
    });
    if (xi && xi.same > 0) out.push('трубы разных контуров пересекаются в одной плоскости: ' + xi.same);
    return out.filter(function (t, k) { return out.indexOf(t) === k; });
  }

  // объём расширительного бака отопления по строке сметы: STOUT STH-0004/0006-0000NN, ROMMER и прочие — по названию «… для отопления NN л»
  function expVolHeat() {
    var eq = (A.currentEquipmentList || []).filter(function (it) { return !it.isOpt; });
    for (var i = 0; i < eq.length; i++) {
      var s = String(eq[i].displaySku || eq[i].id || ''), nm = String(eq[i].name || '');
      var m = /^STH-\d{4}-0*(\d{1,3})$/i.exec(s);
      if (m) return +m[1];
      if (/расширительн\S*\s+бак/i.test(nm) && /отоплени/i.test(nm) && !/ГВС|водоснабж/i.test(nm)) { var v = /(\d{1,3})\s*л/i.exec(nm); if (v) return +v[1]; }
    }
    return 0;
  }
  // мощность контура из названия строки группы («… радиаторы: 15,8 из 48,8 кВт»), по порядку: тёплый пол слева, затем радиаторы, как ключ кадра
  // потребители, когда коллектора нет: узел подмеса тёплого пола (мощность в названии) и радиаторы на насосе котла (мощность из расхода: Q = 1,163·G·ΔT)
  function plainCons() {
    var eq = A.currentEquipmentList || [], out = [], h = null;
    try { h = A.buildHydroCheckData(); } catch (e) { }
    var R = {}; (h && h.rows || []).forEach(function (r) { R[r.id] = r; });
    var reg = A.radRegime ? A.radRegime() : { dt: 20 };
    var fi = 0;
    eq.filter(function (it) { return !it.isOpt && /узел подмеса/i.test(it.name || ''); }).forEach(function (it) {
      var m = /\(([\d.,]+)\s*кВт\)/.exec(it.name || ''), n = Math.max(1, it.q || it.qty || 1), i;
      for (i = 0; i < n; i++) out.push({ kind: 'floor', kw: m ? m[1].replace(',', '.') : '', tag: 'узел подмеса', sku: String(it.displaySku || it.id || ''), fi: fi++ });
    });
    if (R.rad && R.rad.flow) out.push({ kind: 'rad', kw: (R.rad.flow * 1.163 * reg.dt).toFixed(1), tag: '' });
    return out;
  }
  // Узел подмеса SDG-0120-001000 на коллекторе тёплого пола показывается целиком — клапан, тройник и гребёнка (слой «ufhmix», кадры img/ufhmix_node_front,
  // модель models3d/room/ufhmix_<N>.glb). N — число выходов гребёнки этого узла из сметы (app._ufhMans); нет кадра или другой артикул — прежний значок
  var UFHMIX_DIR = 'img/ufhmix_node_front/';
  function mixN(cn) {
    if (!cn || cn.kind !== 'floor' || !/^(SDG-0120-001000|RDG-0120-008100)$/i.test(cn.sku || '') || !DATA || !DATA.UI) return 0;
    var m = (A._ufhMans || [])[cn.fi];
    if (!m) return 0;
    var n = Math.min(13, Math.max(2, m.loops | 0)), sf = mixSfx(cn);
    return DATA.UI[String(n) + sf] && DATA.PB['ufhmix:' + n + sf] ? n : 0;
  }
  // ROMMER RDG-0120-008100: гребёнка RMS-1210 с насосно-смесительным узлом ROMMER — кадры, порты и модели с суффиксом «_rm»
  function mixSfx(cn) { return cn && /^RDG-0120-008100$/i.test(cn.sku || '') ? '_rm' : ''; }
  function mixW(n) { return (0.2985 + 0.05 * n + 0.12) * PXM; }     // от порта возврата до правого края гребёнки с воздухоотводчиком и зазором, px
  function groupKw() {
    var eq = (A.currentEquipmentList || []).filter(function (e) { return !e.isOpt && /групп\S*\s+насосн|насосн\S*\s+групп/i.test(e.name) && !/(коллектор|гидрострелк|для\s+бойлера)/i.test(e.name); });
    var res = [];
    eq.forEach(function (e) { var m = String(e.name).match(/:\s*([\d,\.]+)\s+из/); res.push({ s: /смес|сервопривод|3-х\s*ход/i.test(e.name), kw: m ? m[1].replace(',', '.').replace(/\.0$/, '') : '' }); });
    var d = res.filter(function (r) { return !r.s; }), m2 = res.filter(function (r) { return r.s; });
    return d.concat(m2).map(function (r) { return r.kw; });
  }


  // ── значки потребителей (по образцу владельца): подпись мощности сверху, радиатор — светлая панель, подача красная справа, обратка слева;
  //    тёплый пол — змейка, цвет плавно от оранжевого (подача, справа) к синему (обратка, слева). Рисуются в системе значка (0,0 — верх по центру).
  var HOT = [247, 148, 29], MID = [236, 105, 70], CLD = [59, 111, 182];
  function lerpc(a, b, t) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * t); }); }
  function arcPts(cx, cy, r, a0, a1, n) { var o = []; for (var i = 0; i <= n; i++) { var a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; }
  function gradPath(g, pts, c0, c1, mid, w) {
    var segs = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), n = Math.max(1, Math.floor(L / 2));
      for (var k = 0; k < n; k++) segs.push([[pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / n, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / n], [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * (k + 1) / n, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (k + 1) / n]]);
    }
    g.lineCap = 'round'; g.lineWidth = w;
    segs.forEach(function (sg, i) {
      var t = i / Math.max(1, segs.length - 1), c = mid ? (t < 0.5 ? lerpc(c0, mid, t * 2) : lerpc(mid, c1, (t - 0.5) * 2)) : lerpc(c0, c1, t);
      g.strokeStyle = 'rgb(' + c.join(',') + ')'; g.beginPath(); g.moveTo(sg[0][0], sg[0][1]); g.lineTo(sg[1][0], sg[1][1]); g.stroke();
    });
  }
  function iconRad(g, kw) {
    g.fillStyle = '#111827'; g.font = '16px Arial'; g.textAlign = 'center'; if (kw) g.fillText(kw + ' кВт', 0, 14);
    var w = 76, h = 54, x0 = -w / 2, y0 = 26;
    g.fillStyle = '#F3F4F6'; g.strokeStyle = '#CBD5E1'; g.lineWidth = 1.6; g.beginPath(); g.roundRect(x0, y0, w, h, 4); g.fill(); g.stroke();
    g.fillStyle = '#E5E7EB'; g.beginPath(); g.roundRect(x0 + 3, y0 + 3, w - 6, 5, 2); g.fill();
    g.strokeStyle = '#D1D5DB'; g.lineWidth = 2; g.lineCap = 'round';
    for (var i = 1; i < 12; i++) { g.beginPath(); g.moveTo(x0 + i * w / 12, y0 + 11); g.lineTo(x0 + i * w / 12, y0 + h - 5); g.stroke(); }
    var bottom = y0 + h + 40;
    g.lineWidth = 6; g.strokeStyle = '#E02424'; g.beginPath(); g.moveTo(x0 + w - 6, y0 + h - 4); g.lineTo(x0 + w - 6, bottom); g.stroke();
    g.strokeStyle = '#F2711C'; g.beginPath(); g.moveTo(x0 + 6, y0 + h - 4); g.lineTo(x0 + 6, bottom); g.stroke();
    return { sup: [x0 + w - 6, bottom], ret: [x0 + 6, bottom] };
  }
  function iconFloor(g, kw) {
    g.fillStyle = '#111827'; g.font = '16px Arial'; g.textAlign = 'center'; if (kw) g.fillText(kw + ' кВт', 0, 14);
    var gap = 12, xl = -26, xr = 26, ys = []; for (var i = 0; i < 5; i++) ys.push(30 + i * gap);
    var bottom = ys[4] + 34;
    var pts = [[xr + 6, bottom], [xr + 6, ys[0]], [xr, ys[0]], [xl, ys[0]]];
    for (var j = 1; j < 5; j++) {
      var yy = ys[j - 1] + gap / 2;
      if (j % 2 === 1) pts = pts.concat(arcPts(xl, yy, gap / 2, 270, 90, 10).slice(1), [[xl, ys[j]], [xr, ys[j]]]);
      else pts = pts.concat(arcPts(xr, yy, gap / 2, -90, 90, 10).slice(1), [[xr, ys[j]], [xl, ys[j]]]);
    }
    pts.push([xl - 6, ys[4]], [xl - 6, bottom]);
    gradPath(g, pts, HOT, CLD, MID, 5);
    return { sup: [xr + 6, bottom], ret: [xl - 6, bottom] };
  }
  function drawCons(g, cons, x0, y0) {
    cons.forEach(function (c) {
      if (c.noIcon) return;                                 // узел подмеса нарисован слоем со своими портами
      var ps = proj(c.sup), pr = proj(c.ret); ps = [ps[0] - x0, ps[1] - y0]; pr = [pr[0] - x0, pr[1] - y0];
      // значок масштабируется так, чтобы его выходы стояли ровно над выходами группы: выноски идут прямо вверх, без поворотов
      var K = Math.abs(ps[0] - pr[0]) / 64, cx = (ps[0] + pr[0]) / 2, top = Math.min(ps[1], pr[1]) - 150 - 150 * K;
      g.save(); g.translate(cx, top); g.scale(K, K);
      var e = c.kind === 'rad' ? iconRad(g, c.kw) : iconFloor(g, c.kw);
      if (c.tag) { g.fillStyle = '#475569'; g.font = '12px Arial'; g.textAlign = 'center'; g.fillText(c.tag, 0, -6); }
      g.restore();
      var sy = top + e.sup[1] * K, ry = top + e.ret[1] * K;
      g.setLineDash([22, 14]); g.lineWidth = 6; g.lineCap = 'butt';
      g.strokeStyle = '#DC2626'; g.beginPath(); g.moveTo(ps[0], ps[1] - 10); g.lineTo(ps[0], sy); g.stroke();
      g.strokeStyle = '#2563EB'; g.beginPath(); g.moveTo(pr[0], pr[1] - 10); g.lineTo(pr[0], ry); g.stroke();
      g.setLineDash([]);
      var ym = (Math.min(ps[1], pr[1]) + Math.min(sy, ry)) / 2;
      g.fillStyle = '#fff'; g.strokeStyle = '#DC2626'; g.lineWidth = 3; g.beginPath(); g.moveTo(ps[0] - 12, ym + 8); g.lineTo(ps[0] + 12, ym + 8); g.lineTo(ps[0], ym - 14); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#2563EB'; g.beginPath(); g.moveTo(pr[0] - 12, ym - 8); g.lineTo(pr[0] + 12, ym - 8); g.lineTo(pr[0], ym + 14); g.closePath(); g.fill(); g.stroke();
    });
  }


  // ── трубы: три стиля. scheme — условные цветные линии от арматуры; real — материал и фитинги как в смете; flow — real + подсветка и стрелки потока
  var GRP = { sup: 'h', ld: 'h', ret: 'c', lr: 'c' };
  var FLOWCOL = { sup: '#E02424', ld: '#E02424', ret: '#2563EB', lr: '#2563EB', cw: '#0891B2' };
  function pathOf(g, pp) { g.beginPath(); pp.forEach(function (q, i) { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); }
  function shift(pp, dx, dy) { return pp.map(function (q) { return [q[0] + dx, q[1] + dy]; }); }
  function segs(pp) { var o = []; for (var i = 0; i < pp.length - 1; i++) o.push([pp[i], pp[i + 1]]); return o; }
  function onSeg(pt, a, b) {
    var hz = Math.abs(a[1] - b[1]) < 1;
    return hz ? (Math.abs(pt[1] - a[1]) < 2 && pt[0] > Math.min(a[0], b[0]) + 2 && pt[0] < Math.max(a[0], b[0]) - 2)
              : (Math.abs(pt[0] - a[0]) < 2 && pt[1] > Math.min(a[1], b[1]) + 2 && pt[1] < Math.max(a[1], b[1]) - 2);
  }
  // спрайты нержавеющих пресс-фитингов (img/fit_node, Blender; размеры по паспорту, room_fit.js): угольник 90°, тройник, переходная муфта по размерам;
  // нет спрайта или система не нержавейка — прежний обобщённый кружок. Красное кольцо ROMMER получается перекраской синего при загрузке.
  var FITS = null;
  async function loadFits() {
    var base = 'img/fit_node/';
    var idx = await fetch(base + 'fit.json?v=2').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    if (!idx) return null;
    var names = Object.keys(idx), ims = await Promise.all(names.map(function (n) { return img(base + 'fit_' + n + '.webp').catch(function () { return null; }); }));
    var o = { idx: idx, im: {}, col: {} }; names.forEach(function (n, i) { if (ims[i]) o.im[n] = ims[i]; });
    return o;
  }
  // кольцо пресс-фитинга ROMMER красное, STOUT синее: у спрайтов синее, для ROMMER меняем местами красный и синий каналы у синих пикселей
  function spriteOf(key) {
    var im = FITS.im[key]; if (!im) return null;
    if (!(A.state && A.state.brandMode === 'rommer')) return im;
    if (FITS.col[key]) return FITS.col[key];
    var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    var d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (var i = 0; i < p.length; i += 4) {
      if (p[i + 3] > 0 && p[i + 2] > p[i] * 1.5 + 25 && p[i + 2] > p[i + 1] * 1.3 + 15) { var r0 = p[i], b0 = p[i + 2]; p[i] = Math.min(255, b0 * 1.05); p[i + 1] = Math.round(p[i + 1] * 0.55); p[i + 2] = Math.round(r0 * 0.9); }
    }
    x.putImageData(d, 0, 0);
    return (FITS.col[key] = c);
  }
  function dirOf(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.abs(dy) < 1.5 && Math.abs(dx) > 1) return dx > 0 ? 'R' : 'L';
    if (Math.abs(dx) < 1.5 && Math.abs(dy) > 1) return dy > 0 ? 'D' : 'U';
    return null;
  }
  var DVEC = { R: [1, 0], L: [-1, 0], U: [0, -1], D: [0, 1] }, DOPP = { R: 'L', L: 'R', U: 'D', D: 'U' };
  function putSprite(g, pt, key) {
    var m = FITS.idx[key], im = spriteOf(key); if (!m || !im) return false;
    g.drawImage(im, pt[0] - m.o[0], pt[1] - m.o[1], m.w, m.h);
    return true;
  }
  // план стыков плоского вида: какие спрайты где стоят и на сколько обрезать трубы (px). Возвращает { items, cuts, done } или null (не нержавейка / нет спрайтов)
  function planFlat(R, mat) {
    var RF = window.RoomFit, MM = PXM / 1000;
    if (!FITS || !RF || pipeSys(mat).k !== 'ss') return null;
    var items = [], cuts = R.map(function () { return []; }), done = {};
    R.forEach(function (r) { r.ok = RF.ok(r.od); });
    var has = function (k) { return !!(FITS.idx[k] && FITS.im[k]); };
    var elbKey = function (s, d1, d2) {
      var ab = d1 + d2, hh = /[RL]/.exec(ab), vv = /[UD]/.exec(ab);
      return (!hh || !vv || ab.length !== 2) ? null : 'e90_' + hh[0] + vv[0] + '_' + s;
    };
    var putArm = function (P, dl, tip, cps) {         // переходные муфты на плече узла
      var okAll = true, out = [];
      cps.forEach(function (c) {
        var cen = (tip + c.from + c.len / 2) * MM, o = c.bigOut ? dl : DOPP[dl], key = 'cp_' + o + '_' + c.big + 'x' + c.small;
        if (!has(key)) { okAll = false; return; }
        out.push({ key: key, pt: [P[0] + DVEC[dl][0] * cen, P[1] + DVEC[dl][1] * cen] });
      });
      return okAll ? out : null;
    };
    var armsKeys = function (el, P, nd, od) {
      var k = elbKey(el.size, nd, od); if (!k || !has(k)) return null;
      var a = putArm(P, nd, el.tip, el.armA.cps), b = putArm(P, od, el.tip, el.armB.cps);
      return (a && b) ? [{ key: k, pt: P }].concat(a, b) : null;
    };
    // 1) углы внутри трассы
    R.forEach(function (r, ri) {
      if (!r.ok) return;
      var el = RF.elbow(r.od, r.od), c = el.armA.cut * MM, n = r.pp.length;
      for (var i = 1; i < n - 1; i++) {
        var pt = r.pp[i], d1 = dirOf(pt, r.pp[i - 1]), d2 = dirOf(pt, r.pp[i + 1]), k = d1 && d2 && elbKey(el.size, d1, d2);
        if (!k || !has(k)) continue;
        if (Math.hypot(pt[0] - r.pp[i - 1][0], pt[1] - r.pp[i - 1][1]) < (cuts[ri][i - 1] || 0) + c + 3 || Math.hypot(pt[0] - r.pp[i + 1][0], pt[1] - r.pp[i + 1][1]) < c + 3) continue;
        cuts[ri][i] = c; items.push({ key: k, pt: pt }); done[ri + ':' + i] = 1;
      }
    });
    // 2) концы трасс: угольник на стыке двух концов, тройник на чужой трубе
    R.forEach(function (r, ri) {
      var n = r.pp.length; if (!r.ok || n < 2) return;
      [0, n - 1].forEach(function (e) {
        if (cuts[ri][e] || done[ri + ':' + e]) return;
        var pt = r.pp[e], nbi = e === 0 ? 1 : n - 2, nd = dirOf(pt, r.pp[nbi]); if (!nd) return;
        var legR = Math.hypot(pt[0] - r.pp[nbi][0], pt[1] - r.pp[nbi][1]);
        R.some(function (o, oi) {
          if (oi === ri || !o.ok || GRP[o.role] !== GRP[r.role]) return false;
          var m = o.pp.length, k, oe;
          for (oe = 0; oe < 2; oe++) {                                    // конец к концу
            var oidx = oe ? m - 1 : 0, onb = oe ? m - 2 : 1;
            if (Math.hypot(o.pp[oidx][0] - pt[0], o.pp[oidx][1] - pt[1]) > 3 || cuts[oi][oidx]) continue;
            var od = dirOf(pt, o.pp[onb]); if (!od || od === nd || od === DOPP[nd] || (/[RL]/.test(nd) === /[RL]/.test(od))) continue;
            var el = RF.elbow(r.od, o.od); if (!el) continue;
            var cr = el.armA.cut * MM, co = el.armB.cut * MM, legO = Math.hypot(pt[0] - o.pp[onb][0], pt[1] - o.pp[onb][1]);
            if (legR < cr + (cuts[ri][nbi] || 0) + 3 || legO < co + (cuts[oi][onb] || 0) + 3) continue;
            var arr = armsKeys(el, pt, nd, od); if (!arr) continue;
            cuts[ri][e] = cr; cuts[oi][oidx] = co; arr.forEach(function (q) { items.push(q); }); done[ri + ':' + e] = 1; done[oi + ':' + oidx] = 1;
            return true;
          }
          for (k = 0; k < m - 1; k++) {                                   // конец в середину чужой трубы
            if (!onSeg(pt, o.pp[k], o.pp[k + 1])) continue;
            var hz = Math.abs(o.pp[k][1] - o.pp[k + 1][1]) < 1;
            if ((hz && !/[UD]/.test(nd)) || (!hz && !/[RL]/.test(nd))) continue;
            var te = RF.tee(o.od, r.od); if (!te) continue;
            var key = 'tee_' + nd + '_' + (te.key.slice(4));
            var ct = te.cut * MM;
            if (!has(key) || legR < ct + (cuts[ri][nbi] || 0) + 3) continue;
            var arm = putArm(pt, nd, te.tip, te.cps); if (!arm) continue;
            cuts[ri][e] = ct; items.push({ key: key, pt: pt }); arm.forEach(function (q) { items.push(q); }); done[ri + ':' + e] = 1;
            return true;
          }
          return false;
        });
      });
    });
    return { items: items, cuts: cuts, done: done };
  }
  // трубы режутся у фитингов: края труб входят в раструбы
  function runsOf(pp, cuts) {
    var n = pp.length, runs = [], cur = [], i, u = function (a, b) { var L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    for (i = 0; i < n; i++) {
      var c = cuts[i] || 0, pt = pp[i];
      if (!c) { cur.push(pt); continue; }
      if (i === 0) { var nx = u(pt, pp[1]); cur.push([pt[0] + nx[0] * c, pt[1] + nx[1] * c]); continue; }
      if (i === n - 1) { var pv = u(pt, pp[n - 2]); cur.push([pt[0] + pv[0] * c, pt[1] + pv[1] * c]); continue; }
      var a = u(pt, pp[i - 1]), b = u(pt, pp[i + 1]);
      cur.push([pt[0] + a[0] * c, pt[1] + a[1] * c]); if (cur.length > 1) runs.push(cur);
      cur = [[pt[0] + b[0] * c, pt[1] + b[1] * c]];
    }
    if (cur.length > 1) runs.push(cur);
    return runs;
  }
  function pathRuns(g, runs, dx, dy) {
    g.beginPath();
    runs.forEach(function (run) { run.forEach(function (q, i) { if (i) g.lineTo(q[0] + dx, q[1] + dy); else g.moveTo(q[0] + dx, q[1] + dy); }); });
  }
  function fitting(g, pt, W, kind, pal) {
    var r = W * (kind === 'tee' ? 0.78 : 0.66);
    var gr = g.createRadialGradient(pt[0] - r * 0.35, pt[1] - r * 0.35, r * 0.1, pt[0], pt[1], r);
    gr.addColorStop(0, pal.hi); gr.addColorStop(0.55, pal.mid); gr.addColorStop(1, pal.edge);
    g.fillStyle = gr; g.beginPath(); g.arc(pt[0], pt[1], r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = pal.ring; g.lineWidth = 2; g.beginPath(); g.arc(pt[0], pt[1], r, 0, Math.PI * 2); g.stroke();
  }
  function collar(g, pt, W, vertical, pal) {            // пресс-кольцо на конце трубы
    g.fillStyle = pal.edge; g.strokeStyle = pal.ring; g.lineWidth = 2;
    if (vertical) { g.fillRect(pt[0] - W * 0.62, pt[1] - 7, W * 1.24, 14); g.strokeRect(pt[0] - W * 0.62, pt[1] - 7, W * 1.24, 14); }
    else { g.fillRect(pt[0] - 7, pt[1] - W * 0.62, 14, W * 1.24); g.strokeRect(pt[0] - 7, pt[1] - W * 0.62, 14, W * 1.24); }
  }
  function drawPipes(g, routes, x0, y0, style, mat) {
    var scheme = style === 'scheme', glow = style.indexOf('flow') === 0, PS = pipeSys(mat), W = PS.od * PXM / 1000;
    var PAL = PIPE_PAL[PS.k];
    var order = { ld: 0, lr: 0, cw: 1, ret: 1, sup: 2 };                     // «глубина» от стены: змеевик ближе всех к стене, подача дальше всех
    var R = routes.map(function (r) {
      var pp = r.pts.map(function (p) { var q = r.scr ? p : proj(p); return [q[0] - x0, q[1] - y0]; });
      {
        if (r.ext0) pp[0] = [pp[0][0] + r.ext0[0], pp[0][1] + r.ext0[1]];
        if (r.ext1) pp[pp.length - 1] = [pp[pp.length - 1][0] + r.ext1[0], pp[pp.length - 1][1] + r.ext1[1]];
      }
      if (r.jog && pp.length >= 2) { var t0 = pp[0], yj = t0[1] + r.jog[1], yl2 = pp[pp.length - 1][1]; pp = [t0, [t0[0], yj], [t0[0] + r.jog[0], yj], [t0[0] + r.jog[0], yl2]]; }
      return { role: r.role, sz: r.sz, d0: r.d0, d1: r.d1, pp: pp, od: r.od || PS.od, W: (r.od || PS.od) * PXM / 1000 };
    }).sort(function (a, b) { return order[a.role] - order[b.role]; });
    g.lineJoin = 'round'; g.lineCap = 'butt';
    var flow = [];
    var FP = scheme ? null : planFlat(R, mat);          // стыки по размерам труб (паспорт); null — прежние кружки
    if (FP) R.forEach(function (r, ri) { r.runs = runsOf(r.pp, FP.cuts[ri]); });
    R.forEach(function (r) {
      var W = r.W, col = FLOWCOL[r.role], c = col;
      if (scheme) {
        g.strokeStyle = isDark() ? 'rgba(36,39,44,.92)' : 'rgba(255,255,255,.9)'; g.lineWidth = W + 16; pathOf(g, r.pp); g.stroke();       // кайма одинаковая у всех труб: на пересечениях линия читается, цвет каймы - фон темы
        g.strokeStyle = c; g.lineWidth = W; pathOf(g, r.pp); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 6; pathOf(g, shift(r.pp, -6, -6)); g.stroke();
        return;
      }
      var RN = r.runs || [r.pp];
      if (glow) { g.strokeStyle = col; g.globalAlpha = 0.22; g.lineWidth = W * 2.3; pathRuns(g, RN, 0, 0); g.stroke(); g.globalAlpha = 1; }
      g.strokeStyle = 'rgba(15,23,42,.30)'; g.lineWidth = W + 8; pathRuns(g, RN, 8, 10); g.stroke();       // тень на стене: труба, что ближе к зрителю, ложится на дальнюю
      g.strokeStyle = PAL.edge; g.lineWidth = W; pathRuns(g, RN, 0, 0); g.stroke();
      g.strokeStyle = PAL.mid; g.lineWidth = W * 0.7; pathRuns(g, RN, 0, 0); g.stroke();
      g.strokeStyle = PAL.hi; g.lineWidth = W * 0.22; pathRuns(g, RN, -W * 0.16, -W * 0.16); g.stroke();
      RN.reduce(function (acc, run) { return acc.concat(segs(run)); }, []).forEach(function (sg) {   // цветные ленты-маркеры потока на трубе: красная — подача, синяя — обратка (только на видимых участках между фитингами)
        var a1 = sg[0], b1 = sg[1], L = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]), hz = Math.abs(a1[1] - b1[1]) < 1;
        for (var d = 50; d < L - 30; d += 260) {
          var t = d / L, x = a1[0] + (b1[0] - a1[0]) * t, y = a1[1] + (b1[1] - a1[1]) * t;
          g.fillStyle = col; g.globalAlpha = 0.92;
          if (hz) g.fillRect(x - 6, y - W / 2, 12, W); else g.fillRect(x - W / 2, y - 6, W, 12);
          g.globalAlpha = 1;
        }
      });
      var fp = r.role === 'ret' ? r.pp.slice().reverse() : r.pp;
      flow.push({ role: r.role, col: col, pp: fp, W: W, pieces: flowPieces(r, R) });
    });
    if (scheme) {
      R.forEach(function (r) {
        var W = r.W;
        segs(r.pp).forEach(function (sg) {
          var a1 = sg[0], b1 = sg[1], L = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]); if (L < 500) return;
          var mx = (a1[0] + b1[0]) / 2, my = (a1[1] + b1[1]) / 2, hz = Math.abs(a1[1] - b1[1]) < 1;
          g.fillStyle = '#9AA0A8'; if (hz) g.fillRect(mx - 7, my - W / 2 - 6, 14, W + 12); else g.fillRect(mx - W / 2 - 6, my - 7, W + 12, 14);
        });
      });
      return flow;
    }
    if (FP) FP.items.forEach(function (q) { putSprite(g, q.pt, q.key); });
    // прочие стыки (не нержавейка, нет спрайта, не хватило длины): обобщённые кружки; отвод — поворот линии, тройник — врезка, кольцо — свободный конец
    R.forEach(function (r, ri) {
      var n = r.pp.length, W = r.W;
      r.pp.forEach(function (pt, i) {
        var end = i === 0 || i === n - 1;
        if (!end) {
          var p0 = r.pp[i - 1], p2 = r.pp[i + 1], turn = Math.abs((pt[0] - p0[0]) * (p2[1] - pt[1]) - (pt[1] - p0[1]) * (p2[0] - pt[0])) > 100;
          if (turn && !(FP && FP.done[ri + ':' + i])) fitting(g, pt, W, 'elbow', PAL);
          return;
        }
        var kind = null, od = null, kod = r.od;
        R.forEach(function (o, oi) {
          if (oi === ri || GRP[o.role] !== GRP[r.role] || kind === 'elbow') return;
          o.pp.forEach(function (q, qi) { if (Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 3 && (qi === 0 || qi === o.pp.length - 1)) { kind = 'elbow'; kod = Math.max(kod, o.od); od = dirOf(pt, o.pp[qi === 0 ? 1 : o.pp.length - 2]); } });
          if (!kind) for (var k = 0; k < o.pp.length - 1; k++) if (onSeg(pt, o.pp[k], o.pp[k + 1])) { kind = 'tee'; kod = Math.max(kod, o.od); }
          if (!kind) o.pp.forEach(function (q, qi) { if (Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 3 && qi > 0 && qi < o.pp.length - 1) kind = 'tee'; });
        });
        if (FP && FP.done[ri + ':' + i]) return;
        if (kind) fitting(g, pt, Math.max(W, kod * PXM / 1000), kind, PAL);
        else {
          var nb = i === 0 ? r.pp[1] : r.pp[n - 2], vert = Math.abs(nb[0] - pt[0]) < 2;
          var devEnd = (i === 0 && r.d0 != null) || (i === n - 1 && r.d1 != null) || (r.sz === 'tank' && r.role !== 'cw');
          if (devEnd) collar(g, pt, W, vert, PAL);
          else endCap(g, pt, nb, W, vert, PAL, r.role === 'cw' ? 'к линии ХВС' : (r.sz === 'main' ? 'к потребителям' : ''));
        }
      });
    });
    return flow;
  }
  // длина ломаной и срез по длине [s0, s1]
  function plen(pp) { var t = 0; for (var i = 0; i < pp.length - 1; i++) t += Math.hypot(pp[i + 1][0] - pp[i][0], pp[i + 1][1] - pp[i][1]); return t; }
  function pslice(pp, s0, s1) {
    var out = [], acc = 0, i;
    for (i = 0; i < pp.length - 1; i++) {
      var a = pp[i], b = pp[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), e = acc + L;
      if (e > s0 && acc < s1 && L > 0) {
        var t0 = Math.max(0, (s0 - acc) / L), t1 = Math.min(1, (s1 - acc) / L);
        if (!out.length) out.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]);
        out.push([a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]);
      }
      acc = e;
    }
    return out;
  }
  // положение точки на ломаной (длина от начала) или -1
  function sOn(pt, pp) {
    var acc = 0;
    for (var i = 0; i < pp.length - 1; i++) {
      var a = pp[i], b = pp[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (Math.hypot(pt[0] - a[0], pt[1] - a[1]) < 3) return acc;
      if (Math.hypot(pt[0] - b[0], pt[1] - b[1]) < 3) return acc + L;
      if (onSeg(pt, a, b)) return acc + Math.hypot(pt[0] - a[0], pt[1] - a[1]);
      acc += L;
    }
    return -1;
  }
  // куски трубы с направлением течения (каждый кусок ориентирован по потоку): подача и змеевик - от котла, обратка - к котлу.
  // Магистраль обратки питается с обоих концов (коллектор и возврат змеевика), поэтому делится у первого от начала отвода к котлу.
  // Расширительный бак и линия ХВС - без течения.
  function flowPieces(r, R) {
    if (r.sz === 'tank' || r.role === 'cw') return [];
    if (r.role !== 'ret') return [r.pp];
    var rev = r.pp.slice().reverse();
    if (r.sz !== 'main') return [rev];
    var taps = [];
    R.forEach(function (o) { if (o !== r && o.role === 'ret' && o.sz === 'per') { var s = sOn(o.pp[o.pp.length - 1], r.pp); if (s >= 0) taps.push(s); } });
    if (!taps.length) return [rev];
    var tot = plen(r.pp), lo = Math.min.apply(null, taps), pcs = [];
    if (lo > 6) pcs.push(pslice(r.pp, 0, lo));
    if (tot - lo > 6) pcs.push(pslice(r.pp, lo, tot).reverse());
    return pcs;
  }
  // конец трубы без подключения: заглушка с подписью, куда труба должна идти
  function endCap(g, pt, nb, W, vert, pal, label) {
    var ux = vert ? 0 : Math.sign(pt[0] - nb[0]), uy = vert ? Math.sign(pt[1] - nb[1]) : 0, R0 = W * 0.82;
    g.save(); g.translate(pt[0], pt[1]); g.rotate(Math.atan2(uy, ux));
    g.fillStyle = pal.edge; g.strokeStyle = pal.ring; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-4, -R0 * 0.8); g.lineTo(R0 * 0.55, -R0 * 0.8); g.quadraticCurveTo(R0 * 1.1, -R0 * 0.5, R0 * 1.1, 0); g.quadraticCurveTo(R0 * 1.1, R0 * 0.5, R0 * 0.55, R0 * 0.8); g.lineTo(-4, R0 * 0.8); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, -R0 * 0.62, R0 * 0.5, R0 * 0.22);
    g.restore();
    if (!label) return;
    var fs = Math.max(22, Math.round(W * 0.95));
    g.save(); g.font = '600 ' + fs + 'px Inter,system-ui,Arial,sans-serif'; g.fillStyle = isDark() ? '#E5E7EB' : '#334155'; g.textBaseline = 'middle';
    var tw = g.measureText(label).width, lx = vert ? pt[0] - tw / 2 : (ux > 0 ? pt[0] + R0 * 1.4 : pt[0] - R0 * 1.4 - tw), ly = vert ? pt[1] + uy * (R0 * 1.4 + fs * 0.6) : pt[1];
    g.fillText(label, lx, ly); g.restore();
  }
  // стрелки потока по ломаной, смещение off (пикселей) двигает их вдоль трубы
  function chevrons(g, f, off, W) {
    var step = 120, acc = 0, pp = f.pp, tot = 0, i;
    for (i = 0; i < pp.length - 1; i++) tot += Math.hypot(pp[i + 1][0] - pp[i][0], pp[i + 1][1] - pp[i][1]);
    for (var d = (off % step); d < tot; d += step) {
      var dd = d, k = 0;
      while (k < pp.length - 2 && dd > Math.hypot(pp[k + 1][0] - pp[k][0], pp[k + 1][1] - pp[k][1])) { dd -= Math.hypot(pp[k + 1][0] - pp[k][0], pp[k + 1][1] - pp[k][1]); k++; }
      var a1 = pp[k], b1 = pp[k + 1], L = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]); if (L < 1) continue;
      var ux = (b1[0] - a1[0]) / L, uy = (b1[1] - a1[1]) / L, x = a1[0] + ux * dd, y = a1[1] + uy * dd, h = W * 0.55;
      g.save(); g.translate(x, y); g.rotate(Math.atan2(uy, ux));
      g.fillStyle = '#fff'; g.strokeStyle = f.col; g.lineWidth = 3; g.beginPath(); g.moveTo(h, 0); g.lineTo(-h * 0.7, -h); g.lineTo(-h * 0.3, 0); g.lineTo(-h * 0.7, h); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
  }

  var COL = { sup: [224, 36, 36], ret: [37, 99, 235], ld: [224, 36, 36], lr: [37, 99, 235] };


  // заводские патрубки (класс «tube» карты деталей) стираем с кадра: вместо них рисуется труба выбранной системы, без «хвостов» старого материала
  // результат зависит только от картинки слоя: считается один раз (потом не меняется, только читается и рисуется)
  var ERC = {};
  function eraseTubes(im, mir) {
    var k = im.src;
    if (!ERC[k]) { var pr = eraseTubesRaw(im, mir); ERC[k] = pr; pr.catch(function () { if (ERC[k] === pr) delete ERC[k]; }); }
    return ERC[k];
  }
  async function eraseTubesRaw(im, mir) {
    var idim = await img((mir ? 'mirror:' : '') + (im._orig || im.src).replace(/\.webp(\?.*)?$/, '_id.png$1'));
    var w = im.naturalWidth, h = im.naturalHeight;
    var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    var c2 = document.createElement('canvas'); c2.width = w; c2.height = h; var x2 = c2.getContext('2d', { willReadFrequently: true }); x2.drawImage(idim, 0, 0);
    var d = x.getImageData(0, 0, w, h), d2 = x2.getImageData(0, 0, w, h), m = new Uint8Array(w * h), m2 = new Uint8Array(w * h), i;
    for (i = 0; i < w * h; i++) if (d2.data[4 * i + 2] > 200 && d2.data[4 * i] < 60 && d2.data[4 * i + 1] < 60) m[i] = 1;
    // расширение маски на 2 пикселя во все стороны (квадрат 5x5): сначала по строкам, затем по столбцам, результат тот же, что у прямого перебора
    var mt = new Uint8Array(w * h), yy, xx, q;
    for (yy = 0; yy < h; yy++) for (xx = 0; xx < w; xx++) {
      if (!m[yy * w + xx]) continue;
      for (q = Math.max(0, xx - 2); q <= Math.min(w - 1, xx + 2); q++) mt[yy * w + q] = 1;
    }
    for (yy = 0; yy < h; yy++) for (xx = 0; xx < w; xx++) {
      if (!mt[yy * w + xx]) continue;
      for (q = Math.max(0, yy - 2); q <= Math.min(h - 1, yy + 2); q++) m2[q * w + xx] = 1;
    }
    for (i = 0; i < w * h; i++) if (m2[i]) d.data[4 * i + 3] = 0;
    x.putImageData(d, 0, 0);
    return { c: c, m: m, w: w, h: h };
  }
  // где начинается заводской патрубок (у арматуры): труба системы рисуется от порта до этой точки
  function tubeExtent(l, p, horiz) {
    var s = l.w / l.mw, ix = Math.round((p[0] - l.x) / s), iy = Math.round((p[1] - l.y) / s), m = l.mask, w = l.mw, h = l.mh, miss = 0, best = null, a, b;
    if (!horiz) {
      for (a = iy + 4; a >= 0; a--) { var has = false; for (b = ix - 8; b <= ix + 8; b++) if (b >= 0 && b < w && m[a * w + b]) { has = true; break; } if (has) { best = a; miss = 0; } else if (++miss > 8) break; }
      return best === null ? null : [0, (l.y + best * s) - p[1]];
    }
    if (l.mir) {          // зеркальный бойлер: патрубок справа от корпуса, ищем влево
      for (a = ix + 4; a >= 0; a--) { var hm = false; for (b = iy - 8; b <= iy + 8; b++) if (b >= 0 && b < h && a < w && m[b * w + a]) { hm = true; break; } if (hm) { best = a; miss = 0; } else if (++miss > 8) break; }
      return best === null ? null : [(l.x + (best + 1) * s) - p[0], 0];
    }
    for (a = ix - 4; a < w; a++) { var hs = false; for (b = iy - 8; b <= iy + 8; b++) if (b >= 0 && b < h && a >= 0 && m[b * w + a]) { hs = true; break; } if (hs) { best = a; miss = 0; } else if (++miss > 8) break; }
    return best === null ? null : [(l.x + best * s) - p[0], 0];
  }

  async function canvasOf(steps, style) {
    var S = await build(steps);
    if (!S) return null;
    var sc = function (fr) { return PXM / Math.hypot(fr.ax.x[0], fr.ax.x[1]); };
    var ims = await Promise.all(S.layers.map(function (l) { return img((l.mir ? 'mirror:' : '') + l.src); }));
    var ers = await Promise.all(S.layers.map(function (l, i) { return ((l.kind === 'boiler' || l.kind === 'head' || l.kind === 'dhw') && !/^ex/.test(l.fid || '')) ? eraseTubes(ims[i], l.mir) : null; }));
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    S.layers.forEach(function (l, i) {
      var s = sc(l.fr), p = proj(l.off), ox = l.fr.o[0] * s, oy = l.fr.o[1] * s;
      l.x = p[0] - ox; l.y = p[1] - oy; l.w = ims[i].naturalWidth * s; l.h = ims[i].naturalHeight * s; l.im = ers[i] ? ers[i].c : ims[i]; if (ers[i]) { l.mask = ers[i].m; l.mw = ers[i].w; l.mh = ers[i].h; }
      x0 = Math.min(x0, l.x); y0 = Math.min(y0, l.y); x1 = Math.max(x1, l.x + l.w); y1 = Math.max(y1, l.y + l.h);
    });
    S.routes.forEach(function (r) {            // начало заводских патрубков: труба системы идёт от порта до арматуры
      [['ext0', 0], ['ext1', r.pts.length - 1]].forEach(function (e) {
        if (!r[e[0]]) return;
        var horiz = r[e[0]][1] === 0, p = r.pts[e[1]], best = null, bd = 1e9;
        S.layers.forEach(function (l) { if (!l.mask || (horiz ? l.kind !== 'dhw' : (l.kind !== 'boiler' && l.kind !== 'head'))) return; var d = Math.abs(p[0] - (l.x + l.w / 2)); if (d < bd) { bd = d; best = l; } });
        var v = best ? tubeExtent(best, p, horiz) : null; r[e[0]] = v || [0, 0];
      });
    });
    S.routes.forEach(function (r) { r.pts.forEach(function (p) { var q = r.scr ? p : proj(p); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }); });
    (S.cons || []).forEach(function (c) { var a = proj(c.sup), b = proj(c.ret); y0 = Math.min(y0, Math.min(a[1], b[1]) - 150 - 150 * (Math.abs(a[0] - b[0]) / 64) - 60); x0 = Math.min(x0, Math.min(a[0], b[0]) - 200); x1 = Math.max(x1, Math.max(a[0], b[0]) + 200); });
    var fsd = Math.max(24, (x1 - x0 + 210) / 60);
    x0 -= Math.max(150, fsd * 3.4); y0 -= 60; x1 += 60; y1 += Math.max(130, fsd * 2.8);   // слева и снизу запас под габаритные размеры: подпись высоты (повёрнута) и ширины входят в кадр целиком
    var cv = document.createElement('canvas'); cv.width = Math.round(x1 - x0); cv.height = Math.round(y1 - y0);
    var g = cv.getContext('2d');
    // фон: светлая тема - ровный белый, ночная - ровный тёмный; стена из материала - по выбору (wallKind)
    var dk = isDark(), wk = wallKind(A);
    g.fillStyle = dk ? '#24272C' : '#FFFFFF'; g.fillRect(0, 0, cv.width, cv.height);
    var tl = S.layers.filter(function (l) { return l.kind === 'dhw'; })[0], fy = tl ? tl.y + tl.h - y0 - 8 : cv.height - 120;
    if (wk !== 'off') {
      var pt = g.createPattern(wallTile(wk, dk), 'repeat'), kz = PXM * 1.28 / 1024;
      if (pt.setTransform && window.DOMMatrix) pt.setTransform(new DOMMatrix().scale(kz));
      g.fillStyle = pt; g.fillRect(0, 0, cv.width, fy);
    }
    // без фона пол сливается со стеной (иначе вокруг картинки в карточке видны полосы другого цвета); с материалом стены пол отдельным тоном
    if (wk !== 'off') { g.fillStyle = dk ? '#1B1D21' : '#EEF0F3'; g.fillRect(0, fy, cv.width, cv.height - fy); }
    g.fillStyle = dk ? '#34383F' : '#E3E6EA'; g.fillRect(0, fy, cv.width, 4);
    S.layers.slice().sort(function (a, b) { return b.off[1] - a.off[1] || a.off[0] - b.off[0]; }).forEach(function (l) { g.drawImage(l.im, l.x - x0, l.y - y0, l.w, l.h); });
    var mat = (A.boilerPipeSystem && A.boilerPipeSystem()) || 'ss316';
    S.routes.forEach(function (r) { r.od = routeOd(r.sz, mat); r.nom = routeNom(r.sz, mat); });
    if (!FITS) { try { FITS = await loadFits(); } catch (e) { FITS = null; } }
    cv._flow = drawPipes(g, S.routes, x0, y0, style || 'scheme', mat);
    cv._mat = mat;
    drawCons(g, S.cons || [], x0, y0);
    cv._notes = S.notes;
    cv._dims = dimsOf(S.layers, ims, x0, y0, tl);
    cv._geom = { x0: x0, y0: y0, layers: S.layers.map(function (l) { return { kind: l.kind, key: l.key, off: l.off, fid: l.fid, fr: l.fr, mir: l.mir, x: l.x, y: l.y, w: l.w, h: l.h }; }) };
    cv._s3 = { exp: (S.exps || []).map(function (e) { return { fid: e.fid, text: e.text }; }), mat: mat, side: S.side, problems: S.problems, layers: S.layers.map(function (l) { return { kind: l.kind, key: l.key, fid: l.fid, off: l.off, fr: l.fr, fr0: l.fr0, mir: l.mir, pf: l.pf, baked: l.baked, pid: l.pid }; }), routes: S.routes.map(function (r) {
      var pp = r.pts.map(function (p) { return r.scr ? p.slice() : proj(p); });
      if (r.ext0) pp[0] = [pp[0][0] + r.ext0[0], pp[0][1] + r.ext0[1]];
      if (r.ext1) pp[pp.length - 1] = [pp[pp.length - 1][0] + r.ext1[0], pp[pp.length - 1][1] + r.ext1[1]];
      if (r.jog && pp.length >= 2) { var t0 = pp[0], yj = t0[1] + r.jog[1], yl2 = pp[pp.length - 1][1]; pp = [t0, [t0[0], yj], [t0[0] + r.jog[0], yj], [t0[0] + r.jog[0], yl2]]; }
      return { role: r.role, z3: r.z3 == null ? null : r.z3, od: r.od || null, nom: r.nom || null, p3: r.p3 || undefined, pp: pp, plane: r.planeMm || 100, d0: r.d0 == null ? null : r.d0, d1: r.d1 == null ? null : r.d1 };
    }), cons: (S.cons || []).map(function (c) { return { kind: c.kind, kw: c.kw, sup: proj(c.sup), ret: proj(c.ret) }; }) };
    return cv;
  }


  // ── вход для калькулятора: общий вид котельной по смете (только владелец), подписи и связь со строками сметы
  var PUBLIC_ALL = true;      // решение владельца 20.11.2026: вид открыт всем; «Схема» — бесплатным, «Реалистично» и «3D» — тарифу «Профи»
  var DATA = null, loading = false, cache = {};
  function load(app) {
    if (DATA || loading) return;
    loading = true;
    var j = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }); };
    Promise.all([j('img/room_ports.json?v=12'), j('img/boiler_node_front/boiler.json?v=7'), j('img/hydro_node_front/hydro.json?v=5'), j('img/dhw_node_front/dhw.json?v=6'), j('img/ufhmix_node_front/ufhmix.json?v=4').catch(function () { return null; })])
      .then(function (r) { if (r[0] && r[1] && r[2] && r[3]) { DATA = { PB: r[0].PB, PH: r[0].PH, BI: r[1], HI: r[2], DI: r[3], UI: r[4] || {} }; app.render(); } loading = false; })
      .catch(function () { loading = false; });
  }
  // листы котла, гидравлики и бойлера строятся штатными функциями: берём их подписи и строки сметы, а кадры подставляем свои (спереди)
  function capture(app) {
    var caps = [], orig = app.wmSheet, wp = app.wmPreviewOn, ok = app.boilerFrameKey;
    app.wmSheet = function (o) { caps.push(o); return ''; };
    app.wmPreviewOn = function () { return true; };
    app.boilerFrameKey = function (it) { var k = ok.call(app, it); if (k) return k; return /^PNGB/i.test(String(it.displaySku || it.id || '')) && /одноконтур/i.test(String(it.name || '')) ? 'haier1' : null; };
    try { app.renderBoilerNodeScheme(); app.renderHydroNodeScheme(); app.renderDhwNodeScheme(); }
    finally { app.wmSheet = orig; app.wmPreviewOn = wp; app.boilerFrameKey = ok; }
    return caps;
  }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  var BOUND = false;
  // ── подсветка по контуру детали: карты классов кадров (_id.png) режутся на отдельные детали, под курсором — деталь по пикселю
  var HL_PAL = [['mf', 255, 0, 0], ['ek', 0, 255, 0], ['tube', 0, 0, 255], ['mount', 255, 255, 0], ['feed', 0, 255, 255], ['end', 255, 0, 255], ['head', 255, 255, 255], ['kit', 255, 128, 0], ['sep', 128, 0, 255], ['cap', 0, 128, 255], ['th', 128, 255, 0]];
  var HL_S = 3, HL_R = 2;          // ячейка 3 px кадра; детали, лежащие ближе 2 ячеек, считаются одной
  var HL = null, LB = null, FC_MOVED = 0, hmCache = {};
  function labelMap(kind, key, mir) {
    var ck = kind + '_' + key + (mir ? '_m' : '');
    if (hmCache[ck]) return hmCache[ck];
    hmCache[ck] = new Promise(function (res) {
      img((mir ? 'mirror:' : '') + 'img/' + kind + '_node_front/' + kind + '_' + key + '_id.png').then(function (im) {
        var w = Math.ceil(im.naturalWidth / HL_S), h = Math.ceil(im.naturalHeight / HL_S);
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, w, h);
        var d = g.getImageData(0, 0, w, h).data, cls = new Int8Array(w * h).fill(-1), i, k;
        for (i = 0; i < w * h; i++) {
          var r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
          if (!r && !gg && !b) continue;
          for (k = 0; k < HL_PAL.length; k++) { var p = HL_PAL[k]; if (Math.abs(r - p[1]) < 40 && Math.abs(gg - p[2]) < 40 && Math.abs(b - p[3]) < 40) { cls[i] = (kind !== 'hydro' && p[0] === 'tube') ? -1 : k; break; } }
        }
        var lab = new Int32Array(w * h), n = 0, inst = [0], st, q, x, y, dx, dy, nx, ny, j;
        for (i = 0; i < w * h; i++) {
          if (cls[i] < 0 || lab[i]) continue;
          n++; lab[i] = n; st = [i]; inst[n] = { cls: HL_PAL[cls[i]][0] };
          while (st.length) {
            q = st.pop(); x = q % w; y = (q / w) | 0;
            for (dy = -HL_R; dy <= HL_R; dy++) for (dx = -HL_R; dx <= HL_R; dx++) {
              nx = x + dx; ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
              j = ny * w + nx; if (cls[j] === cls[i] && !lab[j]) { lab[j] = n; st.push(j); }
            }
          }
        }
        res({ w: w, h: h, lab: lab, inst: inst, ring: {} });
      }).catch(function () { res(null); });
    });
    return hmCache[ck];
  }
  function drawOrder(a, b) { return b.L.off[1] - a.L.off[1] || a.L.off[0] - b.L.off[0]; }
  function findHit(mx, my, ctx) {
    ctx = ctx || HL;
    var M = ctx.maps, i, rr, dx, dy, id, x, y;
    for (i = M.length - 1; i >= 0; i--) {
      var L = M[i].L, m = M[i].m, sc = PXM / Math.hypot(L.fr.ax.x[0], L.fr.ax.x[1]);
      var fx = (mx - (L.x - ctx.c.geom.x0)) / sc, fy = (my - (L.y - ctx.c.geom.y0)) / sc;
      if (fx < 0 || fy < 0 || fx >= L.fr.w || fy >= L.fr.h) continue;
      var cx = (fx / HL_S) | 0, cy = (fy / HL_S) | 0; id = 0;
      for (rr = 0; rr <= 2 && !id; rr++) for (dy = -rr; dy <= rr && !id; dy++) for (dx = -rr; dx <= rr && !id; dx++) {
        x = cx + dx; y = cy + dy; if (x >= 0 && y >= 0 && x < m.w && y < m.h) id = m.lab[y * m.w + x];
      }
      if (id) return { L: L, m: m, id: id, cls: m.inst[id].cls, sc: sc };
    }
    return null;
  }
  // тонкая линия вокруг одной детали: маска детали, расширенная на пару ячеек (закрывает щели), и кольцо вокруг неё
  function outline(st, h) {
    var ov = st.querySelector('.rv-ov'); if (!ov) return;
    var r = st.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2), a;
    if (ov.width !== Math.round(r.width * dpr)) { ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr); }
    var g = ov.getContext('2d'); g.clearRect(0, 0, ov.width, ov.height);
    if (!h) return;
    var m = h.m, cl = m.ring[h.id];
    if (!cl) {
      var cv = document.createElement('canvas'); cv.width = m.w; cv.height = m.h;
      var cg = cv.getContext('2d'), im = cg.createImageData(m.w, m.h), i, dx, dy;
      for (i = 0; i < m.w * m.h; i++) if (m.lab[i] === h.id) { im.data[i * 4] = 37; im.data[i * 4 + 1] = 99; im.data[i * 4 + 2] = 235; im.data[i * 4 + 3] = 255; }
      cg.putImageData(im, 0, 0);
      cl = document.createElement('canvas'); cl.width = m.w + 2 * HL_R; cl.height = m.h + 2 * HL_R;
      var cc = cl.getContext('2d');
      for (dy = -HL_R; dy <= HL_R; dy++) for (dx = -HL_R; dx <= HL_R; dx++) cc.drawImage(cv, dx + HL_R, dy + HL_R);
      m.ring[h.id] = cl;
    }
    var k = r.width / HL.c.w * dpr, cell = HL_S * h.sc * k;
    var dw = cl.width * cell, dh = cl.height * cell, x0 = ((h.L.x - HL.c.geom.x0) * k) - HL_R * cell, y0 = ((h.L.y - HL.c.geom.y0) * k) - HL_R * cell;
    var tmp = document.createElement('canvas'); tmp.width = ov.width; tmp.height = ov.height;
    var tg = tmp.getContext('2d'); tg.imageSmoothingEnabled = true;
    var rr = 1.3 * dpr;
    for (a = 0; a < 8; a++) tg.drawImage(cl, x0 + Math.cos(a * Math.PI / 4) * rr, y0 + Math.sin(a * Math.PI / 4) * rr, dw, dh);
    tg.globalCompositeOperation = 'destination-out'; tg.drawImage(cl, x0, y0, dw, dh);
    g.drawImage(tmp, 0, 0);
  }
  function compItems(layers, caps) {
    var comps = {};
    caps.forEach(function (cap) {
      cap.items.forEach(function (it) {
        var root = String(it.pk).split(':')[0];
        it.zs.forEach(function (zz) {
          layers.forEach(function (Ly) {
            if (Ly.kind !== cap.kind || Ly.fid !== zz.line) return;
            comps[Ly.kind + '|' + Ly.fid + '|' + root] = { kind: cap.kind, pk: it.pk, t1: it.lines[0], t2: it.lines.slice(1).join(', ') + (it.ok ? '' : ' — нет в смете'), ok: it.ok };
          });
        });
      });
    });
    return comps;
  }
  function bind(app) {
    if (BOUND) return; BOUND = true;
    var rowsOf = function (c) { return c ? (app.wmKindRows(c.kind, c.pk, '') || []) : []; };
    var clear = function () { document.querySelectorAll('tr.sg-row-hl').forEach(function (e) { e.classList.remove('sg-row-hl'); }); };
    var tipOff = function (st) { var tp = st && st.querySelector('.rv-tip'); if (tp) tp.classList.remove('on'); };
    document.addEventListener('mousemove', function (e) {
      var st = e.target.closest && e.target.closest('.rv-stage[data-hl]');
      if (!st || !HL || !HL.maps.length) { if (HL && HL.cur) { HL.cur = null; clear(); document.querySelectorAll('.rv-stage').forEach(function (s) { outline(s, null); tipOff(s); }); } return; }
      var r = st.getBoundingClientRect(), k = r.width / HL.c.w, h = findHit((e.clientX - r.left) / k, (e.clientY - r.top) / k);
      var key = h ? h.L.kind + '|' + h.L.key + '#' + h.id : null, c = h ? HL.comps[h.L.kind + '|' + h.L.fid + '|' + h.cls] : null;
      if (key !== HL.cur) {
        HL.cur = key; clear(); outline(st, c ? h : null);
        if (c) rowsOf(c).forEach(function (tr) { tr.classList.add('sg-row-hl'); });
      }
      var tp = st.querySelector('.rv-tip');
      if (!tp) return;
      if (!c) { tp.classList.remove('on'); return; }
      tp.innerHTML = '<b>' + esc(c.t1) + '</b><span>' + esc(c.t2) + '</span>';
      tp.style.left = Math.min(e.clientX - r.left + 14, r.width - 270) + 'px'; tp.style.top = Math.min(e.clientY - r.top + 14, r.height - 60) + 'px'; tp.classList.add('on');
    });
    document.addEventListener('mouseout', function (e) {
      var st = e.target.closest && e.target.closest('.rv-stage[data-hl]');
      if (st && !(e.relatedTarget && st.contains(e.relatedTarget))) { if (HL) HL.cur = null; clear(); outline(st, null); tipOff(st); }
    });
    // выноски показаний: захватить и перенести; от выноски к точке съёма идёт пунктир
    var drag = null;
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest && e.target.closest('.fc-b'); if (!b) return;
      var fc = b.parentNode, st = fc.closest('.rv-stage'); if (!st) return;
      drag = { fc: fc, st: st, x0: e.clientX, y0: e.clientY, moved: false };
      try { b.setPointerCapture(e.pointerId); } catch (er) { }
    });
    document.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) < 5) return;
      drag.moved = true;
      var r = drag.st.getBoundingClientRect(), l = Math.max(2, Math.min(98, (e.clientX - r.left) / r.width * 100)), t = Math.max(2, Math.min(98, (e.clientY - r.top) / r.height * 100));
      drag.fc.style.left = l.toFixed(2) + '%'; drag.fc.style.top = t.toFixed(2) + '%';
      var ln = drag.st.querySelector('.rv-fcl line[data-id="' + drag.fc.getAttribute('data-id') + '"]');
      if (ln) { ln.setAttribute('x2', l.toFixed(2) + '%'); ln.setAttribute('y2', t.toFixed(2) + '%'); }
      drag.fc.setAttribute('data-side', l > 62 ? 'l' : 'r');
    });
    document.addEventListener('pointerup', function () {
      if (!drag) return;
      var d = drag; drag = null;
      if (d.moved) {
        var pos = app.state.roomViewFc || (app.state.roomViewFc = {});
        pos[d.fc.getAttribute('data-id')] = [parseFloat(d.fc.style.left), parseFloat(d.fc.style.top)];
        app.saveState(); FC_MOVED = Date.now();
      }
    });
    // подписи: крупное оборудование подписано всегда, остальное — по наведению и щелчку на позицию
    document.addEventListener('mousemove', function (e) {
      var st = e.target.closest && e.target.closest('.rvm .rv-stage');
      if (!st || !LB || !LB.maps) return;
      var r = st.getBoundingClientRect(), k = r.width / LB.c.w, h = findHit((e.clientX - r.left) / k, (e.clientY - r.top) / k, LB);
      var key = h ? h.L.kind + '|' + h.L.fid + '|' + h.cls : null;
      if (key && !LB.comps[key]) key = null;
      if (key !== LB.hover) { LB.hover = key; drawFlatLabels(); }
    });
    document.addEventListener('click', function (e) {
      var st = e.target.closest && e.target.closest('.rvm .rv-stage');
      if (!st || !LB || !LB.maps || e.target.closest('button') || e.target.closest('.rv-fc')) return;
      var r = st.getBoundingClientRect(), k = r.width / LB.c.w, h = findHit((e.clientX - r.left) / k, (e.clientY - r.top) / k, LB);
      var key = h && (h.L.kind + '|' + h.L.fid + '|' + h.cls);
      if (key && LB.comps[key]) { LB.pins[key] = !LB.pins[key]; drawFlatLabels(); }
    });
    document.addEventListener('click', function (e) {
      var fb = e.target.closest && e.target.closest('.fc-b');
      if (fb && Date.now() - FC_MOVED < 300) { e.stopPropagation(); return; }
      if (fb) { var fc = fb.parentNode, was = fc.classList.contains('pin'); document.querySelectorAll('.rv-fc.pin').forEach(function (x) { x.classList.remove('pin'); }); if (!was) fc.classList.add('pin'); e.stopPropagation(); return; }
      var st = e.target.closest && e.target.closest('.rv-stage[data-hl]');
      if (!st || !HL || !HL.maps.length || e.target.closest('button')) return;
      var r = st.getBoundingClientRect(), k = r.width / HL.c.w, h = findHit((e.clientX - r.left) / k, (e.clientY - r.top) / k);
      var c = h && HL.comps[h.L.kind + '|' + h.L.fid + '|' + h.cls], row = rowsOf(c)[0];
      if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  var STYLES = [['scheme', 'Схема'], ['real', 'Реалистично'], ['3d', '3D']];
  // «Реалистично» и «3D»: тариф «Профи» и, с 29.11.2026, все, кто вошёл и привязан к дистрибьютору (любому). Ключ расшифровки моделей
  // отдаёт функция базы model_key, её условие расширено той же привязкой (supabase/migrations/20261129_model_key_distributor.sql)
  function proOf(app) { return !!(app.wmPreviewOn() || (app.wmSchemesOn && app.wmSchemesOn()) || (app.isPro && app.isPro())); }
  function styleOf(app) {
    if (!proOf(app)) return 'scheme';
    var v = app.state.roomViewStyle;
    return v === 'scheme' ? 'scheme' : v === '3d' ? '3d' : (app.state.roomViewFlow ? 'flow' : 'real');
  }
  // состав сцены 3D: узлы с зонами в метрах (привязка деталей модели к строкам сметы), трассы труб, подписи компонентов
  function spec3d(c, caps, sig) {
    var S3 = c.s3, hkNow = null, ang = tankAngle(), sideL = S3.side === 'l', rotInfo = null, routes3 = S3.routes;
    try { hkNow = A && A.hydroFrameKey && A.hydroFrameKey(); } catch (e) { hkNow = null; }     // насос читается заново: сцена в кэше, а насос могли заменить
    var layers = S3.layers.map(function (l) {
      var fr = l.fr0 || l.fr, ax = fr.ax, zs = [];
      Object.keys(fr.zones || {}).forEach(function (zn) {
        var q = fr.zones[zn];
        zs.push({ root: zn.split(':')[0], x0: (q[0] * fr.w - fr.o[0]) / ax.x[0], x1: (q[2] * fr.w - fr.o[0]) / ax.x[0], z0: (fr.o[1] - q[3] * fr.h) / Math.abs(ax.z[1]), z1: (fr.o[1] - q[1] * fr.h) / Math.abs(ax.z[1]) });
      });
      return { kind: l.kind, key: l.key, fid: l.fid, off: l.off, zones: zs, pf: l.kind === 'hydro' && hkNow ? hkNow.pf : (l.kind === 'ufhmix' ? mixPumpFam() : l.pf), pfs: l.kind === 'hydro' ? pumpFams() : null, baked: l.baked, pid: l.kind === 'hydro' && hkNow ? hkNow.pid : l.pid };
    });
    var tk = layers.filter(function (l) { return l.kind === 'dhw' && l.fid === 'w0'; })[0], tpk = tk && DATA && DATA.PB['dhw:' + tk.key];
    if (tk && tpk && tpk.length >= 2) { var dP = -tpk[0].pos_m[1] - 0.05 + 0.05; tk.piv = dP; tk.rot = ang || (sideL ? 180 : 0); if (ang) { try { rotInfo = tankRoutes(tk, tpk, S3.routes, ang); routes3 = rotInfo.routes; tk.dz = rotInfo.dz; tk.dy = rotInfo.dy; } catch (e) { console.warn('[3D] поворот бойлера не построен:', e); rotInfo = null; } } else { try { var li = tankLift(tk, tpk, S3.routes); if (li) { routes3 = li.routes; tk.dy = li.dy; } } catch (e) { console.warn('[3D] подъём бойлера не построен:', e); } } }
    return { sig: sig + (ang && rotInfo ? '|r' + ang : '') + (sideL ? '|L' : ''), baseSig: sig, rot: rotInfo ? ang : (sideL ? 180 : 0), side: S3.side || 'r', problems: S3.problems || [], layers: layers, routes: routes3, mat: S3.mat, comps: compItems(layers, caps), tank: tankName(), exp: S3.exp || [] };
  }
  // ── выноски показаний при включённом потоке: подача, обратка, скорость, расход по каждой системе (числа — из расчётов приложения)
  var FC_ICON = {
    boiler: '<path d="M12 3c.8 3 4 4.6 4 8.6a4 4 0 0 1-8 0c0-1.8.8-3 1.2-4.6C10.2 8 11.2 7 12 3z"/>',
    rad: '<rect x="5" y="5" width="3" height="14" rx="1.2"/><rect x="10.5" y="5" width="3" height="14" rx="1.2"/><rect x="16" y="5" width="3" height="14" rx="1.2"/>',
    floor: '<path d="M3 8c3 0 3 3 6 3s3-3 6-3 3 3 6 3M3 14c3 0 3 3 6 3s3-3 6-3 3 3 6 3"/>',
    dhw: '<path d="M7 5h10v12a5 2.2 0 0 1-10 0z"/><path d="M7 5a5 2.2 0 0 1 10 0"/>'
  };
  function fnum(v, k) { return (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(k).replace('.', ','); }
  function flowCards(app, c) {
    var h; try { h = app.buildHydroCheckData(); } catch (e) { return ''; }
    if (!h || !h.rows) return '';
    var R = {}; h.rows.forEach(function (r) { R[r.id] = r; });
    var reg = app.radRegime(), sup = parseInt(reg.label, 10), ret = sup - reg.dt;
    var ufhDT = (app._ufhBal && app._ufhBal.dT) || parseInt(app.state.ufhDT, 10) || app.UFH_DTS[0], ufhSup = app.ufhSupply(ufhDT);
    var trunk = function (row) { var v = null; (row && row.parts || []).forEach(function (p) { if (v === null || p.v > v) v = p.v; }); return v; };
    // скорость в обвязке котла: расход / сечение трубы Ø22 (внутренний ≈ 20 мм) — оценка, помечена «≈»
    var vPipe = function (g) { return g == null ? null : g / 3600 / (Math.PI * 0.02 * 0.02 / 4); };
    var X = c.geom.x0, Y = c.geom.y0, S3 = c.s3, out = [];
    var saved = app.state.roomViewFc || {}, lines = [];
    // pt — точка съёма показаний на трубе, off — смещение выноски от неё по умолчанию (px сборки); перенесённое запоминается
    var add = function (id, kind, title, pt, a, off) {
      if (!pt) return;
      var ax = (pt[0] - X) / c.w * 100, ay = (pt[1] - Y) / c.h * 100, o = off || [0, 0];
      var left = saved[id] ? saved[id][0] : ax + o[0] / c.w * 100, top = saved[id] ? saved[id][1] : ay + o[1] / c.h * 100, side = left > 62 ? 'l' : 'r';
      var rows = '<div class="fc-r"><i class="d s"></i>Подача<b>' + a.sup + ' °C</b></div><div class="fc-r"><i class="d r"></i>Обратка<b>' + a.ret + ' °C</b></div>' +
        '<div class="fc-r"><i class="d v"></i>Скорость<b>' + (a.vApprox ? '≈ ' : '') + fnum(a.v, 2) + ' м/с</b></div><div class="fc-r"><i class="d g"></i>Расход<b>' + fnum(a.g, 2) + ' м³/ч</b></div>';
      lines.push('<line data-id="' + id + '" x1="' + ax.toFixed(2) + '%" y1="' + ay.toFixed(2) + '%" x2="' + left.toFixed(2) + '%" y2="' + top.toFixed(2) + '%"/><circle cx="' + ax.toFixed(2) + '%" cy="' + ay.toFixed(2) + '%" r="3.5"/>');
      out.push('<div class="rv-fc ' + kind + '" data-id="' + id + '" style="left:' + left.toFixed(2) + '%;top:' + top.toFixed(2) + '%" data-side="' + side + '">' +
        '<button type="button" class="fc-b" aria-label="' + esc(title) + '"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + FC_ICON[kind] + '</svg></button>' +
        '<div class="fc-card"><div class="fc-t">' + esc(title) + '</div>' + rows + '<div class="fc-s">' + esc(a.src) + '. Выноску можно перенести</div></div></div>');
    };
    var rlen = function (r) { var t = 0, i; for (i = 0; i < r.pp.length - 1; i++) t += Math.hypot(r.pp[i + 1][0] - r.pp[i][0], r.pp[i + 1][1] - r.pp[i][1]); return t; };
    var sups = S3.routes.filter(function (r) { return r.role === 'sup'; }), lds = S3.routes.filter(function (r) { return r.role === 'ld'; }).sort(function (a, b) { return rlen(b) - rlen(a); });
    if (R.boiler && sups[0]) add('boiler', 'boiler', 'Котёл: подача в обвязку', [sups[0].pp[0][0], sups[0].pp[0][1] + 150], { sup: sup, ret: ret, v: vPipe(R.boiler.flow), vApprox: true, g: R.boiler.flow, src: 'Режим ' + reg.label + ' из настроек радиаторов; расход — насос котла' }, [-170, 120]);
    if (R.dhw && lds[0]) {
      var pp = lds[0].pp, bi = 0, bl = 0, i;
      for (i = 0; i < pp.length - 1; i++) { var L = Math.hypot(pp[i + 1][0] - pp[i][0], pp[i + 1][1] - pp[i][1]); if (L > bl) { bl = L; bi = i; } }
      add('dhw', 'dhw', 'Бойлер: змеевик', [(pp[bi][0] + pp[bi + 1][0]) / 2, (pp[bi][1] + pp[bi + 1][1]) / 2], { sup: sup, ret: ret, v: vPipe(R.dhw.flow), vApprox: true, g: R.dhw.flow, src: 'Греющая вода с подачи котла, режим ' + reg.label }, [0, 230]);
    }
    var idxRad = 0, idxUfh = 0;
    (S3.cons || []).forEach(function (cn) {
      var tap = [cn.sup[0], Math.min(cn.sup[1], cn.ret[1]) - 120], off = [(cn.ret[0] - cn.sup[0]) / 2 - 0, -260];
      if (cn.kind === 'rad' && R.rad) add('rad' + (cn.kind === 'rad' ? (idxRad++) : ''), 'rad', 'Радиаторы' + (cn.kw ? ' · ' + cn.kw + ' кВт' : ''), tap, { sup: sup, ret: ret, v: trunk(R.rad), vApprox: trunk(R.rad) == null, g: R.rad.flow, src: 'Режим ' + reg.label + '; скорость — по подводке к коллектору' }, off);
      if (cn.kind === 'floor' && R.ufh) add('ufh' + (idxUfh++), 'floor', 'Тёплый пол' + (cn.kw ? ' · ' + cn.kw + ' кВт' : ''), tap, { sup: ufhSup, ret: ufhSup - ufhDT, v: trunk(R.ufh) == null ? vPipe(R.ufh.flow) : trunk(R.ufh), vApprox: trunk(R.ufh) == null, g: R.ufh.flow, src: 'Узел подмеса, перепад ' + ufhDT + ' К' }, off);
    });
    return '<svg class="rv-fcl">' + lines.join('') + '</svg>' + out.join('');
  }
  // ── стили: один раз в head (нужны и встроенному виду, и окну «На весь экран»)
  function css() {
    if (document.getElementById('rv_css')) return;
    var st = document.createElement('style'); st.id = 'rv_css';
    st.textContent =
      '.rv{max-width:1400px;margin:0 auto;padding:6px 0 2px}' +
      '.rv-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 8px}' +
      '.rv-title{font:600 15px/1.2 system-ui,Arial,sans-serif;letter-spacing:.01em;opacity:.85}' +
      '.rv-stage{position:relative;border-radius:14px;overflow:hidden;box-shadow:0 1px 0 rgba(255,255,255,.04) inset,0 6px 24px rgba(0,0,0,.18)}' +
      '.rv-stage.zoomable{cursor:zoom-in}' +
      '.rv-dims{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;color:#111827}body.dark-mode .rv-dims{color:#fff}' +
      '.rv-hr{display:flex;gap:8px;align-items:center}.rv-wall{font:600 12px/1 system-ui,Arial,sans-serif;padding:6px 8px;border-radius:999px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;cursor:pointer;max-width:190px}' +
      '.rv-dimbtn{font:600 12px/1 system-ui,Arial,sans-serif;padding:7px 12px;border-radius:999px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;cursor:pointer}.rv-dimbtn.on{background:#1D4ED8;border-color:#1D4ED8;color:#fff}' +
      '.rv-dimnote{margin:8px 0 0;font:13px/1.45 system-ui,Arial,sans-serif;opacity:.85}' +
      '.rv-stage img,.rv-stage canvas{display:block;width:100%}.rv-stage canvas{position:absolute;inset:0;height:100%}.rv-ov{pointer-events:none}' +
      '.rv-tip{position:absolute;pointer-events:none;z-index:3;max-width:260px;padding:8px 11px;border-radius:10px;background:rgba(17,24,39,.94);color:#fff;font:12px/1.35 system-ui,Arial,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35);opacity:0;transform:translateY(4px);transition:opacity .12s,transform .12s}' +
      '.rv-tip.on{opacity:1;transform:none}.rv-tip b{display:block;font-weight:600;font-size:13px;margin-bottom:2px}.rv-tip span{opacity:.72}' +
      /* выноски показаний потока */
      '.rv-fc{position:absolute;z-index:4;transform:translate(-50%,-50%)}' +
      '.fc-b{position:relative;width:34px;height:34px;border-radius:50%;border:2px solid rgba(255,255,255,.95);background:#2563EB;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;box-shadow:0 3px 10px rgba(15,23,42,.35);transition:transform .15s}' +
      '.fc-b svg{width:18px;height:18px}.fc-b:hover,.rv-fc.pin .fc-b{transform:scale(1.12)}' +
      '.fc-b::after{content:"";position:absolute;inset:-6px;border-radius:50%;border:2px solid currentColor;opacity:0;animation:fcp 2.4s ease-out infinite}' +
      '.rv-fc.boiler .fc-b{background:#E53935;color:#E53935}.rv-fc.rad .fc-b{background:#F57C00;color:#F57C00}.rv-fc.floor .fc-b{background:#7C3AED;color:#7C3AED}.rv-fc.dhw .fc-b{background:#0891B2;color:#0891B2}' +
      '@keyframes fcp{0%{transform:scale(.8);opacity:.55}100%{transform:scale(1.45);opacity:0}}' +
      '.fc-card{position:absolute;top:50%;min-width:206px;padding:10px 12px 9px;border-radius:12px;background:rgba(15,23,42,.95);color:#fff;font:12px/1.3 system-ui,Arial,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.4);opacity:0;pointer-events:none;transform:translateY(-50%) scale(.96);transition:opacity .14s,transform .14s;backdrop-filter:blur(6px)}' +
      '.rv-fc[data-side=r] .fc-card{left:calc(100% + 10px)}.rv-fc[data-side=l] .fc-card{right:calc(100% + 10px)}' +
      '.rv-fc:hover .fc-card,.rv-fc.pin .fc-card{opacity:1;pointer-events:auto;transform:translateY(-50%) scale(1)}.rv-fc:hover,.rv-fc.pin{z-index:6}' +
      '.fc-t{font-weight:600;font-size:13px;margin-bottom:6px}.fc-r{display:flex;align-items:center;gap:7px;padding:2px 0;opacity:.95}.fc-r b{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums;padding-left:12px}' +
      '.fc-r .d{width:8px;height:8px;border-radius:50%;flex:none}.d.s{background:#EF4444}.d.r{background:#3B82F6}.d.v{background:#22C55E}.d.g{background:#A3A3A3}' +
      '.rv-fcl{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}.rv-fcl line{stroke:#334155;stroke-width:1.4;stroke-dasharray:3 4;opacity:.85}.rv-fcl circle{fill:#fff;stroke:#334155;stroke-width:1.4}' +
      '.fc-b{cursor:grab;touch-action:none}.fc-b:active{cursor:grabbing}' +
      '.fc-s{margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,.14);font-size:10.5px;opacity:.6}' +
      /* окно «На весь экран»: панель значков в духе Revit, одна на все виды */
      '.rv-gap{margin:10px 0 0;padding:10px 12px;border-radius:10px;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.55);font:13px/1.45 system-ui,Arial,sans-serif}.rv-gap b{font-weight:600}' +
      /* выше нижней навигации приложения (z-index 10000002): раньше она лежала поверх 3D и закрывала нижнюю часть сцены; touch-action: щепоткой масштабирует сцена, а не страница (иначе панель уезжала за край экрана) */
      '.rvm{position:fixed;inset:0;z-index:10000010;background:#fff;overflow:hidden;font-family:system-ui,Arial,sans-serif;touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none}' +
      'body.rv-open .mobile-bottom-nav,body.rv-open .ai-parse-fab{display:none!important}' +
      '.rvm-stage{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:72px 236px 22px}' +
      '.rvm-stage.is3d{padding:0}.rvm-stage.is3d .r3{position:absolute;inset:0;border-radius:0;height:100%}' +
      '.rvm-stage .rv-stage{box-shadow:0 8px 30px rgba(15,23,42,.18)}' +
      'body.dark-mode .rvm{background:#24272C}body.dark-mode .rvm-stage .rv-stage{box-shadow:none}' +
      '.rvm-load{font:500 14px system-ui,Arial,sans-serif;color:#475569}' +
      '.rvm-stage.rvm-wait>*:not(.rvm-wait-ico){filter:blur(4px);opacity:.75;transition:filter .25s,opacity .25s;pointer-events:none}' +
      '.rvm-wait-ico{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:8;display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 20px;border-radius:14px;background:rgba(255,255,255,.88);box-shadow:0 6px 24px rgba(15,23,42,.18);font:500 14px system-ui,Arial,sans-serif;color:#475569;pointer-events:none}' +
      '.rvm-wait-ico img{width:44px;height:44px;object-fit:contain;animation:rvmpulse 1.6s ease-in-out infinite}' +
      '@keyframes rvmpulse{0%,100%{transform:scale(.88);opacity:.55}50%{transform:scale(1);opacity:1}}' +
      '.rvm-bar{position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:5;display:flex;align-items:center;gap:2px;padding:5px;border-radius:14px;background:rgba(255,255,255,.93);backdrop-filter:blur(8px);box-shadow:0 4px 18px rgba(15,23,42,.18);border:1px solid rgba(15,23,42,.08)}' +
      '.rvm-bar button{position:relative;width:36px;height:36px;border:0;border-radius:9px;background:transparent;color:#334155;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;transition:background .12s,color .12s}' +
      '.rvm-bar button svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
      '.rvm-bar button:hover{background:rgba(37,99,235,.1);color:#1D4ED8}.rvm-bar button.on{background:#2563EB;color:#fff}' +
      '.rvm-bar .sep{width:1px;height:22px;margin:0 5px;background:rgba(15,23,42,.14)}' +
      '.rvm-bar button[data-a=close]:hover{background:rgba(220,38,38,.12);color:#B91C1C}' +
      'body.dark-mode .rvm-bar{background:rgba(36,39,44,.94);border-color:rgba(255,255,255,.1);box-shadow:0 4px 18px rgba(0,0,0,.55)}' +
      'body.dark-mode .rvm-bar button{color:#CBD5E1}body.dark-mode .rvm-bar button:hover{background:rgba(96,165,250,.16);color:#93C5FD}body.dark-mode .rvm-bar button.on{background:#2563EB;color:#fff}' +
      'body.dark-mode .rvm-bar .sep{background:rgba(255,255,255,.16)}body.dark-mode .rvm-bar button[data-a=close]:hover{background:rgba(248,113,113,.18);color:#FCA5A5}' +
      'body.dark-mode .rvm-bar [data-tip]:hover::after{background:#E5E7EB;color:#111827}' +
      'body.dark-mode .rvm-wait-ico{background:rgba(36,39,44,.92);color:#CBD5E1}body.dark-mode .rvm-load{color:#94A3B8}' +
      '.rvm-bar [data-tip]:hover::after{content:attr(data-tip);position:absolute;top:calc(100% + 9px);left:50%;transform:translateX(-50%);white-space:nowrap;background:#0F172A;color:#fff;font:12px system-ui,Arial,sans-serif;padding:5px 9px;border-radius:7px;pointer-events:none;box-shadow:0 4px 12px rgba(0,0,0,.3)}' +
      '.rvm-move{position:absolute;left:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:6;width:236px;padding:10px 12px 12px;border-radius:14px;background:rgba(255,255,255,.96);box-shadow:0 6px 24px rgba(15,23,42,.18);color:#1F2937;font:13px/1.35 system-ui,Arial,sans-serif}' +
      '.rvm-move .mv-t{font-weight:600;margin:0 0 6px}.rvm-move select{width:100%;margin:0 0 8px;padding:5px 6px;border:1px solid #CBD5E1;border-radius:8px;background:#fff;color:inherit;font:inherit}' +
      '.rvm-move .mv-pad{display:grid;grid-template-columns:repeat(3,40px);grid-template-rows:repeat(3,36px);gap:3px;justify-content:center;margin:2px 0 8px}' +
      '.rvm-move button{border:1px solid #CBD5E1;border-radius:9px;background:#F8FAFC;color:#334155;cursor:pointer;font:inherit}.rvm-move button:hover{background:#EFF6FF;border-color:#93C5FD}' +
      '.rvm-move .mv-pad button{font-size:18px;line-height:1}.rvm-move .mv-st{display:flex;gap:4px;margin:0 0 8px}.rvm-move .mv-st button{flex:1;padding:4px 0}.rvm-move .mv-st button.on{background:#2563EB;border-color:#2563EB;color:#fff}' +
      '.rvm-move .mv-r{color:#475569;margin:0 0 8px}.rvm-move .mv-b{display:flex;gap:6px}.rvm-move .mv-b button{flex:1;padding:6px 0}' +
      '.rvm-toast{position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:calc(100% - 28px);text-align:center;padding:8px 14px;border-radius:9px;background:rgba(17,24,39,.9);color:#fff;font:12.5px/1.35 system-ui,Arial,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s;z-index:6}.rvm-toast.on{opacity:1}' +
      '.rvm-list{position:absolute;right:14px;top:70px;bottom:18px;width:318px;z-index:4;overflow:auto;padding:12px 12px 10px;border-radius:14px;background:rgba(255,255,255,.95);backdrop-filter:blur(8px);box-shadow:0 8px 28px rgba(15,23,42,.2);border:1px solid rgba(15,23,42,.08);color:#0f172a;font:12.5px/1.35 system-ui,Arial,sans-serif}' +
      '.rvm-list h4{margin:0 0 2px;font:600 14px system-ui,Arial,sans-serif}.rvm-list .sub{opacity:.6;font-size:11.5px;margin-bottom:8px}' +
      '.rvm-list .grp{margin:10px 0 4px;font:600 11px system-ui,Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;opacity:.55}' +
      '.rvm-list .row{display:flex;align-items:flex-start;gap:8px;padding:4px 0;border-top:1px solid rgba(15,23,42,.06)}' +
      '.rvm-list .dot{flex:none;width:9px;height:9px;margin-top:4px;border-radius:50%;background:#16A34A}.rvm-list .row.no .dot{background:#F59E0B}.rvm-list .row.nos .dot{background:#DC2626}' +
      '.rvm-list .t{flex:1}.rvm-list .q{opacity:.55;white-space:nowrap}.rvm-list .n{display:block;font-size:11px;opacity:.6}' +
      '.rvm-list .sum{margin-top:10px;padding-top:8px;border-top:1px solid rgba(15,23,42,.12);font-size:11.5px;opacity:.75}' +
      '.rvm-lbl{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}' +
      '@media (max-width:900px){.rvm-stage{padding:68px 120px 16px}}' +
      /* телефон: панель значков во всю ширину и переносится на вторую строку, все кнопки на виду (прокрутка прятала «Крышки», «Прозрачность» и «Сброс вида»);
         разделители на телефоне не нужны; под панелью — сцена */
      '@media (max-width:700px){' +
      '.rvm-stage{padding:64px 8px 8px}.rvm-stage.is3d{padding:0}' +
      '.rvm-bar{left:8px;right:8px;top:8px;transform:none;justify-content:center;flex-wrap:wrap;gap:2px;padding:4px}' +
      '.rvm-bar button{flex:none;width:40px;height:40px}.rvm-bar .sep{display:none}' +
      '.rvm-bar [data-tip]:hover::after{display:none}' +
      '.rvm-list{left:8px;right:8px;top:104px;bottom:8px;width:auto}' +
      '}';
    document.head.appendChild(st);
  }
  var IC = {
    scheme: '<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M10 7h4a3 3 0 0 1 3 3v4"/>',
    real: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    flow: '<path d="M3 8h14l-3-3M21 16H7l3 3"/>',
    hl: '<path d="M5 3l14 7-6 2-2 6z"/>',
    tag: '<path d="M3 12l9-9h8v8l-9 9z"/><circle cx="16" cy="8" r="1.3"/>',
    ghost: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5" opacity=".55"/>',
    wall: '<path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v5M15 10v5M9 15v4"/>',
    pin: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    pinall: '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M12 7v6M9 10h6"/>',
    undo: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    check: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    cover: '<rect x="5" y="3" width="14" height="18" rx="3.5"/><circle cx="9.5" cy="8" r="1.7"/><circle cx="14.5" cy="8" r="1.7"/><rect x="8" y="12" width="8" height="5" rx="1"/>',
    tankside: '<rect x="3" y="3" width="6" height="12" rx="2"/><rect x="15" y="3" width="6" height="7" rx="1.5"/><path d="M5 17h14l-3-3M19 20H5l3 3"/>',
    move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
    x: '<path d="M5 5l14 14M19 5L5 19"/>',
    dims: '<path d="M3 7v10M21 7v10M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'
  };
  function ibtn(a, ic, tip, on) { return '<button type="button" data-a="' + a + '" data-tip="' + tip + '" aria-label="' + tip + '" class="' + (on ? 'on' : '') + '"><svg viewBox="0 0 24 24">' + IC[ic] + '</svg></button>'; }

  // ── позиции, которые есть в смете, но на виде не показаны: для них нет кадра. Раньше такой котёл, коллектор или бойлер
  // пропадали молча, а вид выглядел полным. Теперь под видом — плашка «Нет полного соответствия проекту» со списком.
  // база ключа котла без признаков состава сметы и бренда кранов: haier2_rm_ns -> haier2, status27_n -> status27, polis_r -> polis
  function bBase(k) { return String(k).replace(/_(rm|c|n|nf|sf|ns|s1|r)(?=_|$)/g, ''); }
  function hasFrame(idx, key) { var b = bBase(key); return Object.keys(idx).some(function (k) { return bBase(k) === b; }); }
  var CATB = null;
  function boilerIds() {
    if (CATB) return CATB;
    CATB = {};
    try {
      ['boilers_gas', 'boilers_baxi', 'boilers_vaillant', 'boilers_navien', 'boilers_plus', 'boilers_status', 'boilers_polis', 'boilers_el_analogs']
        .forEach(function (k) { (catalog[k] || []).forEach(function (b) { CATB[String(b.id)] = b; }); });
    } catch (e) { CATB = {}; }
    return CATB;
  }
  function gapList(app) {
    var eq = (app.currentEquipmentList || []).filter(function (it) { return !it.isOpt; }), out = [];
    var sk = function (it) { return String(it.displaySku || it.id || ''); };
    var nm = function (it) { return ((it.brand ? it.brand + ' ' : '') + String(it.name || sk(it))).replace(/\s+/g, ' ').trim(); };
    var seen = {};
    var add = function (kind, it) { var k = kind + '|' + nm(it); if (!seen[k]) { seen[k] = 1; out.push({ kind: kind, name: nm(it) }); } };
    // котлы: в списке сметы у них нет ни группы, ни типа, поэтому узнаём их по артикулам каталога (газовые Haier, Baxi, Vaillant,
    // Navien; электрические STATUS, POLIS, PLUS и аналоги). Свой кадр есть у Haier GE0Q6 (и PNGB одноконтурных, как у Haier),
    // STOUT STATUS и POLIS.
    var cb = boilerIds();
    eq.forEach(function (it) {
      if (!cb[String(it.id)] && !cb[sk(it)]) return;
      var key = null;
      try { key = app.boilerFrameKey(it); } catch (e) { key = null; }
      if (!key && /^PNGB/i.test(sk(it)) && /одноконтур/i.test(String(it.name || ''))) key = 'haier1';
      if (!key) { add('котёл', it); return; }
      if (DATA && DATA.BI && !hasFrame(DATA.BI, key)) add('котёл', it);
    });
    // коллектор и насосные группы: вид строится только для коллекторов SDG-0016/0018, RDG-0017/1017 с группами DN25 своего бренда
    // узел подмеса SDG-0120-001000 на коллекторе тёплого пола есть на виде отдельным слоем (кадры ufhmix) — не «нет модели»
    var hyd = eq.filter(function (it) { return /^2\.4/.test(String(it.group || '')) && /^(SDG-00(16|18)|RDG-(0017|1017)|МУ|MU|SDG-0120|RDG-0120|SDG-0038|SVM-0025)/i.test(sk(it)) && !(/^(SDG-0120-001000|RDG-0120-008100)$/i.test(sk(it)) && DATA && DATA.UI && Object.keys(DATA.UI).length); });
    var hk = null;
    try { hk = app.hydroFrameKey(); } catch (e) { hk = null; }
    var hpick = hk && DATA && DATA.HI ? pickHydro(DATA.HI, hk.key) : null;
    if (hyd.length && !hk) hyd.forEach(function (it) { add('коллектор, узел или группа', it); });
    else if (hk && DATA && DATA.HI && !hpick) hyd.forEach(function (it) { add('коллектор, узел или группа', it); });
    else if (hk && hpick && hpick !== hk.key) out.push({ kind: 'насос', name: 'насос ' + hk.pump + ' (на виде показан ближайший по бренду)' });
    // бойлер: кадры есть у SWH-1110/2110/3110/4110 и RWH-2110
    eq.forEach(function (it) {
      if (!/^2\.3/.test(String(it.group || ''))) return;
      if (/^(SWH|RWH)-(1110|2110|3110|4110)-/i.test(sk(it))) return;
      if (/^(Бойлер|Водонагреватель)/i.test(String(it.name || ''))) add('бойлер', it);
    });
    return out;
  }
  // Только для админа (app.wmPreviewOn() — владелец): позиции раздела 2 сметы, которых нет на виде. Проверка идёт по составу сметы, а не по кадру:
  // что нарисовано внутри кадра котла (фильтр, краны обвязки), отсюда не видно, поэтому в списке бывают и позиции, которые на самом деле в кадре.
  // Крепёж (SAC: хомуты, шпильки, консоли, анкеры), фильтр RFW (нарисован в кадре котла) и бак отопления STH (на виде есть) тоже не в списке.
  // Трубы, фитинги, краны, воздухоотводчики, термометры (отдельных моделей нет) и то, что проверяет публичная плашка (котлы, коллекторы, группы,
  // насосы, узлы подмеса, бойлеры), в список не входят.
  var NOT_DEVICE = /^(SSS|SFT|SFA|SVB|SVC|SVS|RSS|SIM|SFC|SMF|RBV|RVA|RVC|RIC|RVS-0003|RVS-0008|ASKON|SAC|RFW|STH)-/i;
  var PUBLIC_CHECKED = /^(SDG-(0016|0018|0001|0002|0003|0007|0015|0038|0120)|RDG-(0017|1017|0015|100\d|1038|0120)|SPC-|RCP-|SVM-0025|МУ|MU|SWH-|RWH-)/i;
  function adminGapList(app) {
    var eq = (app.currentEquipmentList || []).filter(function (it) { return !it.isOpt && /^2\./.test(String(it.group || '')); }), out = [], seen = {};
    var cb = boilerIds(), dk = null;
    try { dk = dhwKeys(); } catch (e) { dk = null; }
    // дымоход (SCR STOUT, RCA ROMMER) и стабилизатор ST 250 нарисованы в кадре газового котла (Haier, Navien), стабилизатор ST 600 — в кадре STATUS
    // (tools/render_boiler_node.py: chimney, stab250, stab600); у POLIS стабилизатора в кадре нет
    var fk = [];
    (app.currentEquipmentList || []).forEach(function (it) {
      var s = String(it.displaySku || it.id || ''), k = null;
      if (it.isOpt || !cb[s]) return;
      try { k = app.boilerFrameKey(it); } catch (e) { k = null; }
      if (!k && /^PNGB/i.test(s) && /одноконтур/i.test(String(it.name || ''))) k = 'haier1';
      if (k && DATA && DATA.BI && hasFrame(DATA.BI, k)) fk.push(k);
    });
    var flueF = fk.some(function (k) { return /^(haier|navien)/.test(k); }), stabF = flueF || fk.some(function (k) { return /^status/.test(k); });
    eq.forEach(function (it) {
      var s = String(it.displaySku || it.id || '');
      if (NOT_DEVICE.test(s) || PUBLIC_CHECKED.test(s) || cb[s]) return;
      if ((/^(SCR|RCA)-/i.test(s) && flueF) || (/^SST-/i.test(s) && stabF)) return;
      // трёхходовой клапан BAXI — в кадре STATUS (three_way): он есть в смете, значит кадр без «_n»; теплоизоляция K-FLEX — не прибор
      if (/^BX4991100069$/i.test(s) && fk.some(function (k) { return /^status/.test(k); })) return;
      if (/^R\d{8,}$/.test(s) && /K-FLEX/i.test(String(it.name || '') + ' ' + String(it.brand || ''))) return;
      if (/^STW-0015-/i.test(s) && dk && dk.exp) return;            // бак ГВС с кадром
      if (/^(SVM-0125|RVM-0122)-/i.test(s) && dk && DATA && DATA.DI && DATA.DI[/^RVM/i.test(s) ? 'mix_r' : 'mix']) return;   // клапан ГВС над бойлером
      var k = s + '|' + it.name; if (seen[k]) return; seen[k] = 1;
      out.push({ kind: 'прочее', name: ((it.brand ? it.brand + ' ' : '') + String(it.name || s)).replace(/\s+/g, ' ').trim() + ' (' + s + ')' });
    });
    return out;
  }
  window.__rvGapOff = function (ev, el) {
    ev.preventDefault(); ev.stopPropagation();
    try { localStorage.setItem('rvGapAdmOff', '1'); } catch (e) { }
    var d = el.closest('details'); if (d) d.style.display = 'none';
  };
  function adminGapHtml(app) {
    var a = [];
    try { if (app.wmPreviewOn && app.wmPreviewOn()) a = adminGapList(app); } catch (e) { a = []; }
    if (!a.length) return '';
    css();
    try { if (localStorage.getItem('rvGapAdmOff') === '1') return ''; } catch (e) { }
    // Свёрнуто в одну строку: подробности по клику, крестик прячет плашку насовсем (только в этом браузере)
    return '<details class="rv-gap rv-gap-adm" style="padding:6px 10px;font-size:12px"><summary style="cursor:pointer;list-style:none;display:flex;gap:8px;align-items:center"><b style="font-weight:600">Админ: ' + a.length + ' поз. из сметы не на виде</b>' +
      '<span style="margin-left:auto;opacity:.6" onclick="window.__rvGapOff(event,this)" title="Скрыть плашку">✕</span></summary>' +
      '<div style="margin-top:6px">Часть позиций может быть внутри кадра котла: ' + a.map(function (x) { return esc(x.name); }).join('; ') + '.</div></details>';
  }
  function pubGapHtml(app) {
    var g;
    try { g = gapList(app); } catch (e) { g = []; }
    if (!g.length) return '';
    css();
    return '<div class="rv-gap"><b>Нет полного соответствия проекту.</b> На виде не показано, потому что для этих позиций нет готовой модели: ' +
      g.map(function (x) { return x.kind === 'насос' ? esc(x.name) : esc(x.name) + ' (' + x.kind + ')'; }).join('; ') +
      '. Они есть в смете и в таблице, на схему не попали.</div>';
  }
  function gapHtml(app) { return pubGapHtml(app) + adminGapHtml(app); }


  // ── габариты котельной: прозрачные поля кадров не считаются — берём по непрозрачным пикселям каждого слоя (оборудование, без труб)
  function opaqueBox(im, w, h) {
    var K = 4, cw = Math.max(1, Math.round(im.width / K)), ch = Math.max(1, Math.round(im.height / K));
    var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    var g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, cw, ch);
    var d = g.getImageData(0, 0, cw, ch).data, x0 = cw, y0 = ch, x1 = -1, y1 = -1, x, y;
    for (y = 0; y < ch; y++) for (x = 0; x < cw; x++) if (d[4 * (y * cw + x) + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    return { l: x0 / cw * w, r: (x1 + 1) / cw * w, t: y0 / ch * h, b: (y1 + 1) / ch * h };
  }
  function dimsOf(layers, ims, x0, y0, tank) {
    var l = 1e9, r = -1e9, t = 1e9, b = -1e9, fl = null;
    layers.forEach(function (ly, i) {
      var bb = opaqueBox(ims[i], ly.w, ly.h); if (!bb) return;
      l = Math.min(l, ly.x + bb.l); r = Math.max(r, ly.x + bb.r); t = Math.min(t, ly.y + bb.t); b = Math.max(b, ly.y + bb.b);
      if (ly === tank) fl = ly.y + bb.b;
    });
    if (r < l) return null;
    var fb = fl === null ? b : fl;
    return { l: l - x0, r: r - x0, t: t - y0, floor: fb - y0, mW: (r - l) / Math.abs(REF.x[0]), mH: (fb - t) / Math.hypot(REF.z[0], REF.z[1]) };
  }
  function mmTxt(m) { var v = Math.round(m * 100) * 10; return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' мм'; }
  function dimsOn(app) { return !!(app && app.state && app.state.roomViewDims); }
  function dimsSvg(c) {
    var d = c && c.dims; if (!d) return '';
    var W = c.w, H = c.h, fs = Math.round(Math.max(24, W / 60)), col = 'currentColor', ay = Math.min(H - fs * 0.6, d.floor + fs * 1.9), ax = Math.max(fs * 0.9, d.l - fs * 2.2), a = fs * 0.45;
    var arrow = function (x, y, dx, dy) { return '<path d="M' + x + ' ' + y + 'l' + (dx * a * 1.6 + dy * a * 0.5) + ' ' + (dy * a * 1.6 + dx * a * 0.5) + 'M' + x + ' ' + y + 'l' + (dx * a * 1.6 - dy * a * 0.5) + ' ' + (dy * a * 1.6 - dx * a * 0.5) + '"/>'; };
    var tx = function (x, y, str, rot) { return '<text x="' + x + '" y="' + y + '" text-anchor="middle"' + (rot ? ' transform="rotate(-90 ' + x + ' ' + y + ')"' : '') + '>' + str + '</text>'; };
    return '<svg class="rv-dims" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<g fill="none" stroke="' + col + '" stroke-width="' + Math.max(2, fs / 14) + '" stroke-linecap="round">' +
      '<path stroke-dasharray="' + fs / 3 + ' ' + fs / 4 + '" opacity=".55" d="M' + d.l + ' ' + d.floor + 'V' + (ay + a) + 'M' + d.r + ' ' + d.floor + 'V' + (ay + a) + 'M' + d.l + ' ' + d.t + 'H' + (ax - a) + 'M' + d.l + ' ' + d.floor + 'H' + (ax - a) + '"/>' +
      '<path d="M' + d.l + ' ' + ay + 'H' + d.r + 'M' + ax + ' ' + d.t + 'V' + d.floor + '"/>' +
      arrow(d.l, ay, 1, 0) + arrow(d.r, ay, -1, 0) + arrow(ax, d.t, 0, 1) + arrow(ax, d.floor, 0, -1) + '</g>' +
      '<g font-family="Inter,system-ui,Arial,sans-serif" font-weight="600" font-size="' + fs + '" fill="' + col + '">' +
      tx((d.l + d.r) / 2, ay - fs * 0.35, 'Ширина ' + mmTxt(d.mW)) + tx(ax - fs * 0.35, (d.t + d.floor) / 2, 'Высота ' + mmTxt(d.mH), true) + '</g></svg>';
  }
  function dimsNote(c) {
    var d = c && c.dims; if (!d) return '';
    return '<div class="rv-dimnote">Габарит оборудования с обвязкой: ширина <b>' + mmTxt(d.mW) + '</b>, высота <b>' + mmTxt(d.mH) + '</b> (от пола до верха самого высокого узла). Котельная должна быть не меньше этого, плюс проходы для монтажа и обслуживания.</div>';
  }

  function wallSet(k) {
    if (!A) return; if (WALL_KINDS.indexOf(k) < 0) k = 'off';
    A.state.roomWall = k; A.saveState();
    if (window.Room3D && window.Room3D.wallRefresh) window.Room3D.wallRefresh();
    if (FULL) renderFull();
    A.render();
  }
  // Перерисовка вида при смене тёмной темы. Реагируем ТОЛЬКО на смену светлая/тёмная: любая другая правка класса <body> (тема бренда ROMMER
  // переставляет класс при каждой отрисовке сметы) раньше вызывала A.render(), та снова меняла класс — бесконечный цикл, страница зависала
  // намертво при переключении на ROMMER (28.11.2026, причина найдена профилем: MutationObserver -> render -> syncBrandTheme -> MutationObserver)
  var lastDark = isDark();
  try { new MutationObserver(function () { if (!A) return; var d = isDark(); if (d === lastDark) return; lastDark = d; if (window.Room3D && window.Room3D.wallRefresh) window.Room3D.wallRefresh(); A.render(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); } catch (e) { }
  function toggleDims() {
    if (!A) return;
    A.state.roomViewDims = !A.state.roomViewDims; A.saveState();
    if (FULL) renderFull();
    A.render();
  }

  // ── встроенный вид: всегда плоская картинка в размер рендера, как у остальных листов; управление — в окне «На весь экран»
  function inlineView(app, c, st) {
    css();
    var dOn = dimsOn(app) && c.dims;
    return '<div class="rv"><div class="rv-head"><div class="rv-title">Общий вид котельной</div>' +
      '<span class="rv-hr"><select class="rv-wall" onchange="RoomView.wallSet(this.value)" title="Фон за оборудованием">' + WALL_KINDS.map(function (k) { return '<option value="' + k + '"' + ((app.state.roomWall || 'off') === k ? ' selected' : '') + '>' + (k === 'off' ? 'Фон: нет' : 'Фон: ' + WALL_NAMES[k].toLowerCase()) + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="rv-dimbtn' + (dOn ? ' on' : '') + '" onclick="RoomView.toggleDims()" title="Габаритные размеры котельной по ширине и высоте">Размеры</button></span></div>' +
      '<div class="rv-stage zoomable" data-style="' + st + '" onclick="RoomView.openFull()" title="Открыть на весь экран"><img src="' + c.url + '" alt="Общий вид котельной">' + (dOn ? dimsSvg(c) : '') +
      '<button type="button" class="scheme-zoom-btn" aria-label="На весь экран">⛶ На весь экран</button></div>' + (dOn ? dimsNote(c) : '') + gapHtml(app) + '</div>';
  }

  // ── окно «На весь экран»
  var FULL = false, MODAL = null, CUR = null;
  function fullStyle(app) {
    if (!proOf(app)) return 'scheme';
    var v = app.state.roomViewStyle;
    return v === 'scheme' ? 'scheme' : v === '3d' ? '3d' : (app.state.roomViewFlow ? 'flow' : 'real');
  }
  function toast(t) { if (!MODAL) return; var e = MODAL.querySelector('.rvm-toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 2600); }
  function barFull(app, st) {
    var pro = proOf(app), h = '';
    if (pro) h += ibtn('v:scheme', 'scheme', 'Схема', st === 'scheme') + ibtn('v:real', 'real', 'Реалистично', st === 'real' || st === 'flow') + ibtn('v:3d', 'cube', '3D: вращение и приближение', st === '3d') + '<i class="sep"></i>';
    h += ibtn('wall', 'wall', 'Фон за оборудованием: нет, как в описании объекта, кирпич, серые блоки, дерево. Сейчас: ' + WALL_NAMES[app.state.roomWall || 'off'].toLowerCase(), (app.state.roomWall || 'off') !== 'off') + '<i class="sep"></i>';
    h += ibtn('hl', 'hl', 'Подсветка деталей и строк сметы', !!app.state.roomViewHl) + ibtn('lbl', 'tag', 'Подписи позиций', !!app.state.roomViewLabels) + ibtn('list', 'list', 'Состав котельной: единый список позиций', !!app.state.roomViewList) + (st !== '3d' ? ibtn('dims', 'dims', 'Габаритные размеры котельной: ширина и высота', dimsOn(app)) : '');
    if (pro && (st === 'real' || st === 'flow')) h += ibtn('flow', 'flow', 'Поток теплоносителя и показания', st === 'flow');
    if (st === '3d') {
      h += '<i class="sep"></i>' + ibtn('check', 'check', 'Проверка сборки: красным подсвечиваются неподключённые трубы и порты, углы без фитинга, пересечения; жёлтым — свободные порты', !!(window.Room3D && window.Room3D.checkOn && window.Room3D.checkOn())) + ibtn('covers', 'cover', 'Крышки теплоизоляции насосных групп: открыть или закрыть все', !!(window.Room3D && window.Room3D.coversOpen && window.Room3D.coversOpen())) + ibtn('fade', 'ghost', 'Прозрачность: щёлкните по детали', !!(window.Room3D && window.Room3D.isFade())) +
        ibtn('save', 'pin', 'Зафиксировать вид для себя') + (app.wmPreviewOn() ? ibtn('saveall', 'pinall', 'Вид по умолчанию для всех') : '') + ibtn('home', 'undo', 'Сбросить вид');
    }
    if (hasTank()) h += '<i class="sep"></i>' + ibtn('tankside', 'tankside', 'Бойлер ' + (tankSide() === 'l' ? 'слева от котла: переставить вправо' : 'справа от котла: переставить влево') + '. Раскладка и трубы перестраиваются и проверяются, выбор запоминается', tankSide() === 'l');
    if (movables().length) h += (hasTank() ? '' : '<i class="sep"></i>') + ibtn('move', 'move', 'Переместить коллектор: влево-вправо, вверх-вниз; положение запоминается', MV.open);
    h += '<i class="sep"></i>' + ibtn('close', 'x', 'Закрыть (Esc)');
    MODAL.querySelector('.rvm-bar').innerHTML = h;
  }
  function openFull() {
    if (!A) return;
    css(); FULL = true;
    if (!MODAL) {
      MODAL = document.createElement('div'); MODAL.className = 'rvm';
      MODAL.innerHTML = '<div class="rvm-bar"></div><div class="rvm-stage"></div><div class="rvm-list" style="display:none"></div><div class="rvm-toast"></div>';
      MODAL.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.rvm-bar button'); if (b) act(b.getAttribute('data-a')); });
      MODAL.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('.rvm-move button'); if (!b) return;
        var m = b.getAttribute('data-m'), s = b.getAttribute('data-s'), st = MV.step;
        if (s) { MV.step = +s; drawMove(); } else if (m === 'reset') resetPos(); else if (m === 'up') movePos(0, st); else if (m === 'down') movePos(0, -st); else if (m === 'left') movePos(-st, 0); else if (m === 'right') movePos(st, 0);
      });
      MODAL.addEventListener('change', function (e) { if (e.target.matches && e.target.matches('.rvm-move select')) { MV.fid = e.target.value; drawMove(); } });
      document.addEventListener('keydown', function (e) {
        if (FULL && e.key === 'Escape') closeFull();
        if (FULL && MV.open && /^Arrow(Left|Right|Up|Down)$/.test(e.key) && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target || {}).tagName || '')) {
          e.preventDefault(); var st = MV.step * (e.shiftKey ? 2 : 1);
          if (e.key === 'ArrowLeft') movePos(-st, 0); else if (e.key === 'ArrowRight') movePos(st, 0); else if (e.key === 'ArrowUp') movePos(0, st); else movePos(0, -st);
        }
      });
      ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (n) { document.addEventListener(n, function (e) { if (FULL) e.preventDefault(); }, { passive: false }); });   // iOS Safari: щепотка не масштабирует страницу
      window.addEventListener('resize', function () { if (FULL) drawFlatLabels(); });
    }
    document.body.appendChild(MODAL); document.body.style.overflow = 'hidden';
    document.body.classList.add('rv-open'); lockZoom(true);
    renderFull();
  }
  // щепоткой двумя пальцами масштабируется сцена (OrbitControls), а не страница: иначе панель кнопок уезжала за край экрана и вернуть её было нечем
  var VP_OLD = null;
  function lockZoom(on) {
    try {
      var m = document.querySelector('meta[name=viewport]'); if (!m) return;
      if (on) { if (VP_OLD === null) VP_OLD = m.getAttribute('content') || ''; m.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no'); }
      else if (VP_OLD !== null) { m.setAttribute('content', VP_OLD); VP_OLD = null; }
    } catch (e) { }
  }
  function closeFull() {
    FULL = false; HL = null; CUR = null;
    if (window.Room3D) window.Room3D.hide();
    if (MODAL && MODAL.parentNode) MODAL.remove();
    document.body.style.overflow = ''; document.body.classList.remove('rv-open'); lockZoom(false);
    if (A) A.render();
  }
  function act(a) {
    var app = A; if (!app) return;
    var st = CUR ? CUR.st : fullStyle(app);
    if (a === 'close') { closeFull(); return; }
    if (a === 'tankside') { tankSwap(); return; }
    if (a === 'move') { MV.open = !MV.open; barFull(app, st); drawMove(); return; }
    if (a.indexOf('v:') === 0) { app.state.roomViewStyle = a.slice(2); app.saveState(); renderFull(); return; }
    if (a === 'flow') { app.state.roomViewFlow = !app.state.roomViewFlow; app.state.roomViewStyle = 'real'; app.saveState(); renderFull(); return; }
    if (a === 'dims') { toggleDims(); return; }
    if (a === 'list') { app.state.roomViewList = !app.state.roomViewList; app.saveState(); barFull(app, st); drawList(); return; }
    if (a === 'wall') { var cur = WALL_KINDS.indexOf(app.state.roomWall || 'off'), nk = WALL_KINDS[(cur + 1) % WALL_KINDS.length]; toast('Фон: ' + WALL_NAMES[nk].toLowerCase() + (nk === 'auto' ? ' (' + (WALL_NAMES[wallFromObject(app) || 'off'] || '').toLowerCase() + ')' : '')); wallSet(nk); return; }
    if (a === 'hl' || a === 'lbl') {
      var k = a === 'hl' ? 'roomViewHl' : 'roomViewLabels';
      app.state[k] = !app.state[k]; app.saveState();
      if (st === '3d') barFull(app, st); else renderFull();
      return;
    }
    if (st === '3d' && window.Room3D && (a === 'fade' || a === 'check' || a === 'covers' || a === 'save' || a === 'saveall' || a === 'home')) {
      var r = window.Room3D.cmd(a);
      if (r && r.msg) toast(r.msg);
      barFull(app, st);
    }
  }
  function renderFull() {
    if (!FULL || !MODAL) return;
    var app = A, st = fullStyle(app), stage = MODAL.querySelector('.rvm-stage');
    barFull(app, st);
    var kk = st === 'flow' ? 'flowbase' : st === '3d' ? 'real' : st;
    var e = entry(app, kk);
    // вид пересобирается (сдвинули коллектор, заменили позицию): прежняя картинка остаётся на экране, размытая, со значком загрузки;
    // раньше окно затиралось надписью «Собираю вид…» и 3D сбрасывалось
    if (e === null && CUR && stage.firstChild && !stage.querySelector('.rvm-load')) {
      stage.classList.add('rvm-wait');
      if (!stage.querySelector('.rvm-wait-ico')) stage.insertAdjacentHTML('beforeend', '<div class="rvm-wait-ico"><img src="img/logo_hc_flame.png" alt=""><span>Обновляю вид…</span></div>');
      return;
    }
    if (!e) { CUR = null; if (window.Room3D) window.Room3D.hide(); stage.className = 'rvm-stage'; stage.innerHTML = '<div class="rvm-load">' + (e === false ? 'Для этой сметы общий вид не собирается: в ней нет котла с обвязкой.' : 'Собираю вид…') + '</div>'; return; }
    CUR = { st: st, c: e.c, caps: e.caps, sig: e.sig };
    barFull(app, st); drawMove();
    drawList();
    if (st === '3d') {
      stage.className = 'rvm-stage is3d'; stage.innerHTML = '';
      if (window.Room3D) window.Room3D.show(stage, spec3d(e.c, e.caps, e.sig), app, { embedded: true });
      else stage.innerHTML = '<div class="rvm-load">3D недоступно</div>';
      return;
    }
    if (window.Room3D) window.Room3D.hide();
    var c = e.c, W = c.w, H = c.h, hl = !!app.state.roomViewHl;
    if (hl) {
      HL = { c: c, comps: compItems(c.geom.layers, e.caps), maps: [], cur: null };
      var mine = HL;
      Promise.all(c.geom.layers.map(function (L) { return labelMap(L.kind, L.key, L.mir).then(function (m) { return m ? { L: L, m: m } : null; }); }))
        .then(function (r) { if (HL === mine) mine.maps = r.filter(Boolean).sort(drawOrder); });
    } else HL = null;
    bind(app);
    flowData = st === 'flow' ? c.flow : null;
    stage.className = 'rvm-stage';
    stage.innerHTML = '<div class="rv-stage" data-style="' + st + '"' + (hl ? ' data-hl="1"' : '') + ' style="aspect-ratio:' + W + '/' + H + ';width:min(100%,calc((100vh - 94px) * ' + (W / H).toFixed(4) + '))"><img src="' + c.url + '" alt="Общий вид котельной">' + (dimsOn(app) ? dimsSvg(c) : '') +
      (st === 'flow' ? '<canvas class="rv-flow" width="' + W + '" height="' + H + '"></canvas>' : '') +
      (hl ? '<canvas class="rv-ov"></canvas>' : '') + (st === 'flow' ? flowCards(app, c) : '') + '<div class="rv-tip"></div></div>' +
      '<svg class="rvm-lbl"></svg>';
    if (st === 'flow') setTimeout(animate, 0);
    var img = stage.querySelector('img'); if (img) img.onload = drawFlatLabels;
    drawFlatLabels();
  }

  // ── единый список позиций: тот же перечень, что строит главную схему (boiler_room_list.js), со статусом «есть на виде»
  var EST_RE = { gas: /котёл газовый|котел газовый/i, el: /котёл электрический|котел электрический|STATUS/i, indirect: /бойлер|водонагревател/i,
    exp_heat: /расширительный бак для отопления/i, exp_dhw: /расширительный бак для ГВС/i, hydro: /коллектор|гидрострелк/i, airsep: /сепаратор воздуха/i,
    tp: /узел подмеса|группа насосн|насосная группа/i, rad: /радиатор|группа насосн|насос/i, snow: /снеготаян/i };
  function viewHas(id, e) {
    var L = e.c.geom.layers, cons = (e.c.s3 && e.c.s3.cons) || [];
    var has = function (kind, re) { return L.some(function (l) { return l.kind === kind && (!re || re.test(l.key)); }); };
    var hk = (L.filter(function (l) { return l.kind === 'hydro'; })[0] || {}).key || '', grp = (hk.split('_')[1] || '');
    var anyB = function (re) { return L.some(function (l) { return l.kind === 'boiler' && re.test(l.key); }); };
    switch (id) {
      case 'gas': return anyB(/^(haier|navien|baxi|vaillant)/i);
      case 'el': return anyB(/^(status|polis)/i);
      case 'indirect': return L.some(function (l) { return l.fid === 'w0'; });
      case 'exp_heat': return L.some(function (l) { return l.fid === 'exh'; });
      case 'exp_dhw': return L.some(function (l) { return l.fid === 'exw'; });
      case 'hydro': return has('hydro');
      case 'airsep': return L.some(function (l) { return l.kind === 'boiler' && !/_ns/.test(l.key); }) || has('hydro');
      case 'rad': return cons.some(function (c) { return c.kind === 'rad'; });
      case 'tp': return cons.some(function (c) { return c.kind === 'floor'; });
      case 'fit_ball': case 'fit_check': return has('boiler');
      case 'fit_pump': return has('hydro');
      case 'fit_servo': return /s/.test(grp);
      case 'fit_therm': return /m/.test(grp);
      case 'fit_airvent': return has('hydro') || L.some(function (l) { return l.kind === 'boiler' && !/_ns/.test(l.key); });
      case 'fit_filter': return L.some(function (l) { return l.kind === 'boiler' && !/_nf/.test(l.key); });
      case 'fit_prio': return anyB(/^status/i);
      case 'line_Т1': case 'line_Т2': return cons.some(function (c) { return c.kind === 'rad'; });
      case 'line_Т11': case 'line_Т21': return cons.some(function (c) { return c.kind === 'floor'; });
      default: return false;
    }
  }
  function listData(app, e) {
    var BRL = window.BoilerRoomList, cfg = app.buildSchemeConfig && app.buildSchemeConfig();
    if (!BRL || !cfg) return null;
    var eq = (app.currentEquipmentList || []).filter(function (it) { return !it.isOpt; });
    var inEst = function (id) { var re = EST_RE[id]; return re ? eq.some(function (it) { return re.test(it.name || ''); }) : null; };
    return BRL.positions(cfg).map(function (p) {
      return { id: p.id, group: p.group, title: p.title, qty: p.qty, onView: viewHas(p.id, e), inEst: p.group === 'equip' || p.group === 'consumer' ? inEst(p.id) : null };
    });
  }
  function drawList() {
    if (!FULL || !MODAL) return;
    var box = MODAL.querySelector('.rvm-list');
    if (!A.state.roomViewList || !CUR) { box.style.display = 'none'; return; }
    var rows = listData(A, CUR);
    if (!rows) { box.style.display = 'none'; return; }
    var G = { equip: 'Оборудование', consumer: 'Потребители', fit: 'Арматура', line: 'Линии (маркировка на схеме)' }, h = '<h4>Состав котельной</h4><div class="sub">Тот же список, по которому строится главная схема. Зелёная точка: позиция есть на общем виде.</div>';
    ['equip', 'consumer', 'fit', 'line'].forEach(function (g) {
      var part = rows.filter(function (r) { return r.group === g; });
      if (!part.length) return;
      h += '<div class="grp">' + G[g] + '</div>';
      part.forEach(function (r) {
        var cls = r.onView ? '' : ((r.inEst === false) ? ' nos' : ' no'), note = r.onView ? '' : (r.inEst === false ? 'есть на схеме, в смете не найдено' : 'есть на схеме, на виде пока нет');
        h += '<div class="row' + cls + '"><i class="dot"></i><span class="t">' + esc(r.title) + (note ? '<span class="n">' + note + '</span>' : '') + '</span>' + (r.qty > 1 ? '<span class="q">× ' + r.qty + '</span>' : '') + '</div>';
      });
    });
    var main = rows.filter(function (r) { return r.group === 'equip' || r.group === 'consumer'; }), on = main.filter(function (r) { return r.onView; }).length;
    h += '<div class="sum">Оборудование и потребители на виде: ' + on + ' из ' + main.length + '.</div>';
    box.innerHTML = h; box.style.display = '';
  }

  // ── подписи позиций с линиями-выносками (плоские виды): якорь — центр самой крупной детали класса на карте кадра
  function instStats(m) {
    if (m.stats) return m.stats;
    var n = m.inst.length, cnt = new Float64Array(n), sx = new Float64Array(n), sy = new Float64Array(n), i, id;
    for (i = 0; i < m.w * m.h; i++) { id = m.lab[i]; if (id) { cnt[id]++; sx[id] += i % m.w; sy[id] += (i / m.w) | 0; } }
    return (m.stats = { cnt: cnt, sx: sx, sy: sy });
  }
  function flatAnchors(c, comps, maps) {
    var best = {};
    maps.forEach(function (o) {
      var L = o.L, m = o.m, sc = PXM / Math.hypot(L.fr.ax.x[0], L.fr.ax.x[1]), s = instStats(m), id, key;
      for (id = 1; id < m.inst.length; id++) {
        key = L.kind + '|' + L.fid + '|' + m.inst[id].cls;
        if (!comps[key] || s.cnt[id] < 6) continue;
        if (!best[key] || s.cnt[id] > best[key].n) best[key] = { key: key, n: s.cnt[id], x: (L.x - c.geom.x0) + (s.sx[id] / s.cnt[id] + 0.5) * HL_S * sc, y: (L.y - c.geom.y0) + (s.sy[id] / s.cnt[id] + 0.5) * HL_S * sc, text: comps[key].t1 };
      }
    });
    return Object.keys(best).map(function (k) { return best[k]; });
  }
  // крупное оборудование подписано всегда; мелкие позиции (американки, муфты, воздухоотводчики…) — только при наведении или щелчке по ним
  function tankName() {
    var it = (A.currentEquipmentList || []).filter(function (e) { return !e.isOpt && /бойлер|водонагревател|накопительн/i.test(e.name || ''); })[0];
    if (!it) return null;
    var n = String(it.name).replace(/\s+/g, ' ');
    return n.length > 46 ? n.slice(0, 44).replace(/\s+\S*$/, '') + '…' : n;
  }
  function isMajor(t) { return /^(Котёл|Котел|Бойлер|Водонагревател|Накопител|Группы? насосн|Насос|Фильтр|Коллектор|Расширительн)/i.test(t) || /бойлер|водонагревател/i.test(t); }
  function drawFlatLabels() {
    if (!FULL || !MODAL || !CUR || CUR.st === '3d') return;
    var svg = MODAL.querySelector('.rvm-lbl'), stg = MODAL.querySelector('.rv-stage'), cont = MODAL.querySelector('.rvm-stage');
    if (!svg || !stg) return;
    if (!A.state.roomViewLabels || !window.RoomLabels) { svg.innerHTML = ''; LB = null; return; }
    var c = CUR.c;
    if (!LB || LB.c !== c) {
      LB = { c: c, comps: compItems(c.geom.layers, CUR.caps), maps: null, hover: null, pins: {}, anchors: null };
      var mine = LB;
      Promise.all(c.geom.layers.map(function (L) { return labelMap(L.kind, L.key, L.mir).then(function (m) { return m ? { L: L, m: m } : null; }); })).then(function (maps) {
        if (LB === mine) { mine.maps = maps.filter(Boolean).sort(drawOrder); drawFlatLabels(); }
      });
      return;
    }
    if (!LB.maps) return;
    if (!LB.anchors) LB.anchors = flatAnchors(c, LB.comps, LB.maps);
    var cr = cont.getBoundingClientRect(), ir = stg.getBoundingClientRect(), k = ir.width / c.w;
    var items = LB.anchors.filter(function (it) { return isMajor(it.text) || it.key === LB.hover || LB.pins[it.key]; }).map(function (it) {
      return { x: ir.left - cr.left + it.x * k, y: ir.top - cr.top + it.y * k, text: it.text };
    });
    var tl = c.geom.layers.filter(function (L) { return L.kind === 'dhw' && !/^ex/.test(L.fid || ''); })[0], tn = tl && tankName();
    ((c.s3 && c.s3.exp) || []).forEach(function (ex) {
      var le = c.geom.layers.filter(function (L) { return L.fid === ex.fid; })[0];
      if (le) items.push({ x: ir.left - cr.left + (le.x - c.geom.x0 + le.w * 0.5) * k, y: ir.top - cr.top + (le.y - c.geom.y0 + le.h * 0.28) * k, text: ex.text });
    });
    if (tn) items.push({ x: ir.left - cr.left + (tl.x - c.geom.x0 + tl.w * 0.5) * k, y: ir.top - cr.top + (tl.y - c.geom.y0 + tl.h * 0.5) * k, text: tn });
    window.RoomLabels.draw(svg, items, cr.width, cr.height);
  }
  // бегущие стрелки потока по трубам (стиль «Поток»): один цикл анимации на страницу, останавливается, когда холста нет в документе
  function chev(g, f, off, Wd) {
    var pcs = f.pieces || [f.pp], step = Math.max(120, Wd * 4.6), h = Wd * 0.66;
    pcs.forEach(function (pp) {
      var tot = plen(pp), d, k, dd;
      if (tot < 30) return;
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash([Wd * 0.45, Wd * 1.35]); g.lineDashOffset = -off * 0.5;   // бегущий пунктир по оси трубы: поток читается и между стрелками
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = Math.max(3, Wd * 0.13); pathOf(g, pp); g.stroke(); g.restore();
      for (d = (off % step); d < tot; d += step) {
        dd = d; k = 0;
        while (k < pp.length - 2 && dd > Math.hypot(pp[k + 1][0] - pp[k][0], pp[k + 1][1] - pp[k][1])) { dd -= Math.hypot(pp[k + 1][0] - pp[k][0], pp[k + 1][1] - pp[k][1]); k++; }
        var a1 = pp[k], b1 = pp[k + 1], L = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]); if (L < 1) continue;
        var ux = (b1[0] - a1[0]) / L, uy = (b1[1] - a1[1]) / L, al = Math.max(0, Math.min(1, d / 36, (tot - d) / 36));   // плавное появление и угасание на концах куска
        g.save(); g.globalAlpha = al; g.translate(a1[0] + ux * dd, a1[1] + uy * dd); g.rotate(Math.atan2(uy, ux));
        g.shadowColor = f.col; g.shadowBlur = 16; g.fillStyle = f.col; g.strokeStyle = '#fff'; g.lineWidth = 3; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(h, 0); g.lineTo(-h * 0.6, -h); g.lineTo(-h * 0.2, 0); g.lineTo(-h * 0.6, h); g.closePath(); g.fill(); g.shadowBlur = 0; g.stroke();
        g.restore();
      }
    });
  }

  var animOn = false, flowData = null;
  function animate() {
    if (animOn) return; animOn = true;
    var t0 = performance.now();
    (function loop(t) {
      var cv = document.querySelector('canvas.rv-flow');
      if (!cv || !flowData) { animOn = false; return; }
      var g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
      flowData.forEach(function (f) { chev(g, f, (t - t0) / 1000 * 90, f.W || (window.RoomPipe && A ? window.RoomPipe.sys(A.boilerPipeSystem()).od : 22) * PXM / 1000); });
      requestAnimationFrame(loop);
    })(t0);
  }
  // вид собирается по составу сметы один раз на сигнатуру (стиль + кадры + бойлер + материал труб + мощности групп)
  function entry(app, kk) {
    app.boilerIndex(); app.nodeIndex('hydro', app.HYDRO_DIR, 'hydro.json?v=8'); app.nodeIndex('dhw', app.DHW_DIR, 'dhw.json?v=4');
    var caps = capture(app);
    var bc = caps.filter(function (c) { return c.kind === 'boiler'; })[0];
    if (!bc) return false;                 // false — вид для этой сметы не собирается (нет котла с обвязкой); null — ещё собирается
    var hk = app.hydroFrameKey(), dk = dhwKeys();
    var sig = JSON.stringify([kk, bc.frames.map(function (f) { return [f.key, f.it && (f.it.q || f.it.qty || 1)]; }), hk && hk.key.replace(/_p[a-z0-9]+$/, ''), dk && dk.tank, app.boilerPipeSystem && app.boilerPipeSystem(), groupKw(), plainCons().map(function (q) { return q.kind + q.kw; }), app._bpSz && [app._bpSz.main, app._bpSz.tank, app._bpSz.per], app._dhwLoad && app._dhwLoad.size, app.state.roomViewPos || null, mixPumpFam(), tankSide(), wallKind(app), isDark(), mixValve()]);
    var c = cache[sig];
    if (c === 'wait') return null;
    if (!c) {
      cache[sig] = 'wait';
      canvasOf(3, kk).then(function (cv) {
        if (!cv) { cache[sig] = { none: true }; return; }
        var ready = function (u) { cache[sig] = { url: u, w: cv.width, h: cv.height, dims: cv._dims, geom: cv._geom, flow: cv._flow, s3: cv._s3 }; app.render(); if (FULL) renderFull(); };
        // в окне 3D плоская картинка не нужна: сцена стартует сразу по геометрии, а PNG кодируется позже (для встроенного вида)
        if (FULL && MODAL && fullStyle(app) === '3d' && cv.toBlob) {
          var c3 = cache[sig] = { url: '', w: cv.width, h: cv.height, dims: cv._dims, geom: cv._geom, flow: cv._flow, s3: cv._s3 };
          renderFull();
          cv.toBlob(function (b) { c3.url = b ? URL.createObjectURL(b) : cv.toDataURL('image/png'); app.render(); if (FULL && MODAL && fullStyle(app) !== '3d') renderFull(); }, 'image/png');
          return;
        }
        if (cv.toBlob) cv.toBlob(function (b) { ready(b ? URL.createObjectURL(b) : cv.toDataURL('image/png')); }, 'image/png'); else ready(cv.toDataURL('image/png'));
      }).catch(function (e) { console.warn('[вид котельной] не собран:', e); cache[sig] = { none: true }; });
      return null;
    }
    if (c.none) return false;
    if (!c.url && !(FULL && MODAL && fullStyle(app) === '3d')) return null;      // картинка ещё кодируется
    return { c: c, caps: caps, sig: sig };
  }
  function html(app) {
    if (!(PUBLIC_ALL || app.wmPreviewOn())) return '';
    A = app;
    if (!DATA) { load(app); return ''; }
    // встроенный вид — всегда плоский: «Схема» или «Реалистично»; 3D и поток открываются только в окне «На весь экран»
    var st = (!proOf(app) || app.state.roomViewStyle === 'scheme') ? 'scheme' : 'real';
    var e = entry(app, st);
    if (!e) {
      var gh = gapHtml(app);
      return gh ? '<div class="rv"><div class="rv-head"><div class="rv-title">Общий вид котельной</div></div>' + gh + '</div>' : '';
    }
    return inlineView(app, e.c, st);
  }

  // ── замена насоса группы прямо на 3D-виде (room_3d.js): варианты по бренду текущего насоса (STOUT: четыре, ROMMER: два), замена —
  // штатной функцией приложения, как щелчком по строке таблицы замен, поэтому пересчитываются смета, подбор и подписи
  var PUMP_FAM = { 'SPC-0011-2580180': 'default', 'SPC-0010-2580180': 'p10', 'SPC-0002-2580180': 'pmini', 'SPC-0003-2580180': 'pminipro', 'SPC-0011-2560180': 'default', 'SPC-0010-2560180': 'p10', 'SPC-0002-2560180': 'pmini', 'SPC-0003-2560180': 'pminipro', 'RCP-0004-2560180': 'pprofi', 'RCP-0030-2560180': 'pevo' };
  // насосы групп слева направо: артикул каждого (основной или заменённый только в этой группе, state.pumpGroupOv) и семейство модели
  function pumpIds() {
    var hk = null;
    try { hk = A && A.hydroFrameKey && A.hydroFrameKey(); } catch (e) { hk = null; }
    if (!hk) return null;
    var ov = (A.state && A.state.pumpGroupOv) || {}, out = [];
    for (var i = 0; i < String(hk.g || '').length; i++) out.push(ov[i] || hk.pid);
    return out;
  }
  function pumpFams() {
    var ids = pumpIds(); if (!ids) return null;
    return ids.map(function (id) { return PUMP_FAM[id] || 'default'; });
  }
  // Насос узла подмеса SDG-0120-001000 (монтажная длина 130 мм): артикулы каталога pumps_mix — STOUT SPC-0011-2560130 и ROMMER RCP-0004-2560130;
  // насос стоит в смете строкой группы 2.4 рядом с узлом, его семейство модели — models3d/pumps/pump_<семейство>.glb
  var PUMP130 = { 'SPC-0011-2560130': 'default130', 'RCP-0004-2560130': 'pprofi130' };
  function mixPumpRow() {
    var eq = (A && A.currentEquipmentList) || [];
    return eq.filter(function (x) { return !x.isOpt && PUMP130[String(x.displaySku || x.id)] && /^2\.4/.test(String(x.group || '')); })[0] || null;
  }
  function mixPumpFam() {
    var r = mixPumpRow(); return r ? PUMP130[String(r.displaySku || r.id)] : '';
  }
  function mixPumpOptions() {
    var r = mixPumpRow(); if (!r) return null;
    var cur = String(r.displaySku || r.id), list = [];
    ((typeof catalog !== 'undefined' && catalog.pumps_mix) || []).forEach(function (p) {
      [p, p.rommer].forEach(function (it) {
        if (it && PUMP130[it.id]) list.push({ id: it.id, name: String(it.name || '').replace(/^Насос\s+/i, ''), price: it.price, fam: PUMP130[it.id], cur: it.id === cur, desc: it.desc || p.desc || '' });
      });
    });
    return list.length ? { cur: cur, list: list, n: 1 } : null;
  }
  // idx — номер группы слева направо (насос, по которому щёлкнули); без него — основной насос; fid слоя узла подмеса (u0, u1…) — насос узла
  function pumpOptions(idx, fid) {
    if (fid && /^u/.test(fid)) return mixPumpOptions();
    var hk = null;
    try { hk = A && A.hydroFrameKey && A.hydroFrameKey(); } catch (e) { hk = null; }
    if (!hk || hk.dn === 20 || hk.dn === 32) return null;               // DN20 (15/60) и DN32: замены насоса на 3D-виде нет
    var ids = pumpIds() || [], cur = (idx != null && ids[idx]) || hk.pid, rm = /^RCP-/.test(hk.pid), seen = {}, list = [];
    ((typeof catalog !== 'undefined' && catalog.pumps_dn25) || []).forEach(function (p) {
      var it = rm ? p.rommer : p;
      if (!it || seen[it.id]) return;
      seen[it.id] = 1;
      list.push({ id: it.id, name: String(it.name || '').replace(/^Насос\s+/i, ''), price: it.price, fam: PUMP_FAM[it.id] || 'default', cur: it.id === cur, desc: p.desc || '' });
    });
    return { cur: cur, list: list, n: ids.length };
  }
  // idx задан и групп больше одной — заменяется насос только этой группы; иначе — во всех группах (штатная замена строки сметы)
  function pumpSwap(id, idx, fid) {
    if (fid && /^u/.test(fid)) {
      var mr = mixPumpRow(); if (!mr) return false;
      A.selectSwapAlternative(mr.originalId || mr.id, id);
      if (FULL) renderFull();
      return true;
    }
    var eq = (A && A.currentEquipmentList) || [];
    var rows = eq.filter(function (x) { return !x.isOpt && /^(SPC|RCP)-\d{4}-2560180$/.test(String(x.displaySku || x.id)) && /^2\.4/.test(String(x.group || '')); });
    var it = rows.filter(function (x) { return A._pumpMainOrig && x.originalId === A._pumpMainOrig; })[0] || rows[0];
    if (!it) return false;
    var ids = pumpIds() || [];
    if (idx != null && ids.length > 1) {
      var base = it.displaySku || it.id, ov = Object.assign({}, A.state.pumpGroupOv || {});
      if (id === base) delete ov[idx]; else ov[idx] = id;
      A.state.pumpGroupOv = ov;
      A.render(); A.saveState();
      if (FULL) renderFull();             // сцена 3D не пересобирается сама: насос на виде меняется только по свежему составу (applyPumps)
      return true;
    }
    A.state.pumpGroupOv = {};
    A.selectSwapAlternative(it.originalId || it.id, id);
    if (FULL) renderFull();
    return true;
  }


  // ── поворот бойлера вокруг своей оси на 3D-виде (0, 90, 180, 270°; 90 — термометром к зрителю, патрубками к стене). Бойлер сдвигается от
  // стены по глубине так, чтобы патрубки с арматурой не упёрлись в неё, а две трубы змеевика (подача и обратка) прокладываются заново:
  // от стыка с магистралью по своим плоскостям (подача 40 мм, обратка 70 мм от стены), в обход корпуса и к патрубку строго по его оси.
  // Точки трасс — в метрах [x, высота, глубина от стены], как у room_3d.js; плоский вид этим не затрагивается.
  // бойлер в исходном положении: если патрубок обратки ниже конца магистрали на пару сантиметров, бойлер приподнимается на регулируемых ножках
  // (они у серий STOUT и ROMMER рассчитаны на 25–40 мм), и обратка идёт к магистрали прямо: обрезок трубы короче вылетов двух фитингов собрать нельзя
  function tankLift(tank, tp, routes) {
    var zl = tp[1].pos_m[2] + tank.off[2], zd = tp[0].pos_m[2] + tank.off[2], dy = 0;
    routes.forEach(function (r) { if (r.role === 'lr' && r.d0 != null && r.pp.length === 3) { var dd = -r.pp[2][1] / PXM - zl; if (Math.abs(dd) < 0.04) dy = dd; } });
    if (Math.abs(dy) < 1e-4) return null;
    var out = routes.map(function (r) {
      var c = {}; Object.keys(r).forEach(function (q) { c[q] = r[q]; });
      if (r.role === 'lr' && r.d0 != null && r.pp.length === 3) { var yy = -(zl + dy) * PXM; c.pp = [[r.pp[0][0], yy], [r.pp[1][0], yy]]; }
      else if (r.role === 'ld' && r.d1 != null && r.pp.length === 4) { var yd = -(zd + dy) * PXM; c.pp = [r.pp[0], r.pp[1], [r.pp[2][0], yd], [r.pp[3][0], yd]]; }
      return c;
    });
    return { routes: out, dy: dy };
  }
  function tankRoutes(tank, tp, routes, ang) {
    // плоскости труб те же, что у room_3d.js (ROLE_Z): подача бойлера 50 мм от стены, обратка 160 мм — иначе новый участок не стыкуется с магистралью
    var ZLD = 0.05, ZLR = 0.16, RUN = 0.102;
    routes.forEach(function (r) { if (r.role === 'lr' && r.z3 != null) ZLR = r.z3; });   // своя обратка бойлера у котла с 4 концами — на своей глубине       // RUN: прямой участок перед патрубком = плечо угольника 22 (57 мм) + 45 мм, иначе угольник не встаёт
    var R = -tp[0].pos_m[1] - 0.05, ax = tank.off[0], dA = R + 0.05;
    var ends = {};                                    // расстояние от оси бойлера до конца трубы на патрубке — по самой трассе плоского вида (конец трубы = край переходника)
    routes.forEach(function (r) {
      if (r.role === 'ld' && r.d1 != null) ends.ld = Math.abs(ax - r.pp[r.pp.length - 1][0] / PXM);
      if (r.role === 'lr' && r.d0 != null) ends.lr = Math.abs(ax - r.pp[0][0] / PXM);
    });
    var xd = Math.max(ends.ld || 0, ends.lr || 0);
    var dt = ZLR + RUN, dz = dt + xd - dA;            // конец трубы на глубине dt; ось бойлера — на dA + dz
    // обратка бойлера встаёт в конец магистрали той же высоты: если патрубок ниже или выше конца магистрали на пару сантиметров, бойлер приподнимается
    // на регулируемых ножках (они у серий STOUT и ROMMER рассчитаны на 25–40 мм), иначе между двумя фитингами остаётся обрезок трубы короче вылетов
    var dy = 0;
    routes.forEach(function (r) { if (r.role === 'lr' && r.d0 != null) { var dd = -r.pp[r.pp.length - 1][1] / PXM - (tp[1].pos_m[2] + tank.off[2]); if (Math.abs(dd) < 0.04) dy = dd; } });
    var out = routes.map(function (r) {
      var ld = r.role === 'ld' && r.d1 != null, lr = r.role === 'lr' && r.d0 != null;
      if (!ld && !lr) return r;
      var k = ld ? 0 : 1, z = tp[k].pos_m[2] + tank.off[2] + dy, xt = ax, pp = r.pp, p3;
      if (ld) {
        var A0 = [pp[0][0] / PXM, -pp[0][1] / PXM, ZLD], xe = pp[1][0] / PXM;
        p3 = [A0, [xe, A0[1], ZLD], [xe, z, ZLD], [xt, z, ZLD], [xt, z, dt]];
      } else {
        var xj = pp[1][0] / PXM, yr = -pp[2][1] / PXM;
        p3 = [[xt, z, dt], [xt, z, ZLR], [xj, z, ZLR], [xj, yr, ZLR]];
      }
      var c = {};
      Object.keys(r).forEach(function (q) { c[q] = r[q]; });
      p3 = p3.filter(function (q, i) { return i === 0 || Math.abs(q[0] - p3[i - 1][0]) + Math.abs(q[1] - p3[i - 1][1]) + Math.abs(q[2] - p3[i - 1][2]) > 1e-4; });   // нулевые участки не нужны
      c.p3 = p3; c.d0 = null; c.d1 = null;
      return c;
    });
    return { routes: out, dz: dz, piv: dA, dy: dy };
  }
  // два положения: 0 — как в кадрах (патрубки влево, лицевая сторона с логотипом вправо) и 90 — патрубки к стене, лицевая сторона к зрителю
  function tankAngle() { return (A && A.state && A.state.roomViewTank === 90) ? 90 : 0; }
  // полный угол бойлера вокруг оси: справа от котла 0 (патрубки влево) или 90 (к стене), слева от котла 180 (патрубки вправо, к котлу) или 90
  function tankRot() { var a = tankAngle(); return a || (tankSide() === 'l' ? 180 : 0); }
  function tankRotate() {
    var a = tankAngle() === 90 ? 0 : 90;
    A.state.roomViewTank = a;
    if (A.saveState) A.saveState();
    A.render();
    if (FULL && MODAL) renderFull();                                 // поворот не меняет плоский вид, поэтому окно обновляем сами
    return a;
  }
  // бойлер слева или справа от котла: раскладка собирается и проверяется заранее (корпуса, трубы сквозь оборудование, пересечения в одной плоскости);
  // слева, если она не собирается, остаётся прежняя. Сторона запоминается в смете (state.roomViewTankSide), поворот к стене (roomViewTank) сохраняется
  function hasTank() { var L = (CUR && CUR.c && CUR.c.s3 && CUR.c.s3.layers) || []; return L.some(function (l) { return l.fid === 'w0'; }); }
  async function tankSwap(to) {
    var app = A; if (!app || !DATA) return null;
    var cur = tankSide(); to = to || (cur === 'l' ? 'r' : 'l');
    if (to === cur) return { ok: true, side: cur };
    var prev = app.state.roomViewTankSide, res = null;
    app.state.roomViewTankSide = to;
    try { res = await build(3); } catch (e) { console.warn('[вид котельной] перестановка бойлера:', e); res = null; }
    if (!res || (to === 'l' && res.problems && res.problems.length)) {
      if (prev === undefined) delete app.state.roomViewTankSide; else app.state.roomViewTankSide = prev;
      var m = !res ? 'Раскладка не собралась: бойлер остался на месте' : 'Слева не собирается, бойлер остался на месте: ' + res.problems.join('; ');
      toast(m); return { ok: false, msg: m };
    }
    if (app.saveState) app.saveState();
    app.render();
    if (FULL && MODAL) renderFull();
    toast('Бойлер ' + (to === 'l' ? 'слева' : 'справа') + ' от котла: раскладка проверена, пересечений нет');
    return { ok: true, side: to };
  }

  // ── перемещение коллекторов: стрелки в окне «На весь экран» (и стрелки клавиатуры), положение запоминается в смете (state.roomViewPos[fid] = [вправо, вверх], м)
  var MV = { fid: null, step: 0.05, open: false };
  function movables() {
    var L = (CUR && CUR.c && CUR.c.s3 && CUR.c.s3.layers) || [], out = [], nu = L.filter(function (l) { return l.kind === 'ufhmix'; }).length, k = 0;
    L.forEach(function (l) {
      if (l.kind === 'hydro') out.push({ fid: l.fid, name: 'Коллектор с группами' });
      else if (l.kind === 'ufhmix') out.push({ fid: l.fid, name: 'Коллектор тёплого пола' + (nu > 1 ? ' ' + (++k) : '') });
    });
    return out;
  }
  function layerName(l) { return l.kind === 'boiler' ? 'котёл' : l.kind === 'head' ? 'общая труба с сепаратором шлама' : l.kind === 'hydro' ? 'коллектор с группами' : l.kind === 'ufhmix' ? 'коллектор тёплого пола' : l.fid === 'exm' ? 'клапан ГВС' : /^ex/.test(l.fid || '') ? 'расширительный бак' : 'бойлер'; }
  // габарит слоя в метрах мира: по кадру (начало координат кадра o, масштаб ax) и смещению слоя
  function layerBox(l, off) {
    var f = l.fr, ax = Math.abs(f.ax.x[0]), az = Math.abs(f.ax.z[1]);
    return { x0: off[0] - f.o[0] / ax, x1: off[0] + (f.w - f.o[0]) / ax, zt: off[2] + f.o[1] / az, zb: off[2] - (f.h - f.o[1]) / az };
  }
  function movePos(dx, dz, fid) {
    if (fid) MV.fid = fid;
    var app = A, L = (CUR && CUR.c && CUR.c.s3 && CUR.c.s3.layers) || [], me = L.filter(function (l) { return l.fid === MV.fid; })[0];
    if (!app || !me) return false;
    var cur = posOf(me.fid), np = [Math.round((cur[0] + dx) * 1000) / 1000, Math.round((cur[1] + dz) * 1000) / 1000];
    var b = layerBox(me, [me.off[0] + dx, me.off[1], me.off[2] + dz]), msg = '';
    var mix = me.kind === 'ufhmix', bz = b.zb + (mix ? UFH_BODY_ABOVE_LOW : 0);        // у узла подмеса петли свисают до пола, считаем по низу самого узла
    if (mix && bz < UFH_BODY_MIN - 0.001) msg = 'Ниже нельзя: магистрали не поместятся над полом (низ узла не ниже ' + String(UFH_BODY_MIN).replace('.', ',') + ' м)';
    else if (!mix && b.zb < 0.05) msg = 'Ниже нельзя: низ коллектора не может быть ниже 5 см от пола';
    else if (b.zt > 2.4) msg = 'Выше нельзя: верх коллектора выше 2,4 м';
    else L.forEach(function (o) {
      if (msg || o.fid === me.fid) return;
      var q = layerBox(o, o.off), bq = mix ? bz : b.zb, qq = o.kind === 'ufhmix' ? q.zb + UFH_BODY_ABOVE_LOW : q.zb;
      if (b.x0 < q.x1 - 0.02 && b.x1 > q.x0 + 0.02 && bq < q.zt - 0.02 && b.zt > qq + 0.02) msg = 'Упрётся в ' + layerName(o) + ': сдвиг не выполнен';
    });
    if (msg) { toast(msg); return false; }
    var P0 = app.state.roomViewPos || {}, had = P0.hasOwnProperty(me.fid), prev = had ? P0[me.fid] : null, probs0 = (CUR.c.s3.problems || []).slice();
    (app.state.roomViewPos = app.state.roomViewPos || {})[me.fid] = np;
    if (app.saveState) app.saveState();
    app.render(); renderFull();
    // трубы перестраиваются под новое место сами; если после пересборки появилось новое пересечение (труба сквозь узел, налезание), сдвиг откатывается
    (function chk(n) {
      var e = A && entry(A, 'real');
      if (!e || !e.c) { if (n < 60) setTimeout(function () { chk(n + 1); }, 250); return; }
      var bad = ((e.c.s3 && e.c.s3.problems) || []).filter(function (t) { return probs0.indexOf(t) < 0; });
      if (!bad.length) return;
      if (had) A.state.roomViewPos[me.fid] = prev; else delete A.state.roomViewPos[me.fid];
      if (A.saveState) A.saveState();
      A.render(); renderFull(); toast('Сдвиг не принят: ' + bad[0]);
    })(0);
    return true;
  }
  function resetPos() {
    if (!A || !MV.fid) return;
    if (A.state.roomViewPos) delete A.state.roomViewPos[MV.fid];
    if (A.saveState) A.saveState();
    A.render(); renderFull();
  }
  function drawMove() {
    if (!MODAL) return;
    var old = MODAL.querySelector('.rvm-move'), mv = movables();
    if (!MV.open || !mv.length) { if (old) old.remove(); return; }
    if (!mv.some(function (m) { return m.fid === MV.fid; })) MV.fid = mv[0].fid;
    var p = posOf(MV.fid), cm = function (v) { return (v > 0 ? '+' : '') + Math.round(v * 100) + ' см'; };
    var h = '<div class="mv-t">Положение коллектора</div>' + (mv.length > 1 ? '<select>' + mv.map(function (m) { return '<option value="' + m.fid + '"' + (m.fid === MV.fid ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('') + '</select>' : '<div class="mv-r">' + esc(mv[0].name) + '</div>') +
      '<div class="mv-pad"><i></i><button type="button" data-m="up" aria-label="Выше">&#8593;</button><i></i><button type="button" data-m="left" aria-label="Левее">&#8592;</button><i></i><button type="button" data-m="right" aria-label="Правее">&#8594;</button><i></i><button type="button" data-m="down" aria-label="Ниже">&#8595;</button><i></i></div>' +
      '<div class="mv-st">' + [0.01, 0.05, 0.1].map(function (v) { return '<button type="button" data-s="' + v + '" class="' + (MV.step === v ? 'on' : '') + '">' + Math.round(v * 100) + ' см</button>'; }).join('') + '</div>' +
      '<div class="mv-r">вправо: ' + cm(p[0]) + ', вверх: ' + cm(p[1]) + '. Положение сохраняется в смете. Коллектор можно тянуть мышью на 3D-виде; стрелки клавиатуры тоже работают.</div><div class="mv-b"><button type="button" data-m="reset">Сбросить</button></div>';
    var el = old || document.createElement('div'); el.className = 'rvm-move'; el.innerHTML = h; if (!old) MODAL.appendChild(el);
  }

  // перетаскивание коллектора мышью на 3D-виде (room_3d.js): включено, пока открыта панель «Положение коллектора»; сдвиг в метрах, проверка и запись — как у стрелок
  function moveOn() { return !!(FULL && MV.open); }
  function moveable(fid) { return movables().some(function (m) { return m.fid === fid; }); }
  window.RoomView = { wallLayers: function (app) { try { var e = entry(app || A, 'real'); return e && e.c && e.c.s3 ? e.c.s3.layers.map(function (l) { return { kind: l.kind, key: l.key, fid: l.fid }; }) : null; } catch (x) { return null; } }, moveOn: moveOn, moveable: moveable, moveLayer: function (fid, dx, dz) { return movePos(dx, dz, fid); }, wallKind: wallKind, wallTile: wallTile, isDark: isDark, wallSet: wallSet, wallNames: WALL_NAMES, wallKinds: WALL_KINDS, toggleDims: toggleDims, html: html, _adminGaps: function (app) { return adminGapList(app); }, _gapList: function (app, data) { var o = DATA; if (data) DATA = data; try { return gapList(app); } finally { DATA = o; } }, openFull: openFull, closeFull: closeFull, pumpOptions: pumpOptions, pumpSwap: pumpSwap, pumpFams: pumpFams, tankAngle: tankAngle, tankRotate: tankRotate, tankSide: tankSide, tankRot: tankRot, tankSwap: tankSwap, _build: build };
})();
