/**
 * plan_3d.js - 3D-вид плана дома: стены с окнами и дверями, полы комнат, тёплый пол, радиаторы, вода, канализация, приборы.
 *
 * Переключатель «2D | 3D» в углу поля плана, как в Revit/AutoCAD. Данные - из plan_walls.js (G.walls3d), ничего своего
 * не хранит: вид пересобирается при каждом открытии. three.js грузится только при первом нажатии «3D»
 * (динамический import, версия закреплена - так же, как в house3d.js).
 *
 * Управление: левая кнопка - вращать, правая - панорама, колесо - зум. «Сверху», «Изометрия», срез по высоте,
 * галочки этажей. Esc или «2D» - назад к плану.
 */
(function (G) {
  'use strict';

  if (!G.wallsEnabled) return;   // только при включённой отрисовке ТП (см. plan_walls.js)

  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
  var M = null;            // загруженные модули { T, OC }
  var loading = null;
  var S = null;            // сцена: { r, scene, cam, ctl, group, box, raf, ro, floors }
  var on = false;
  var box, corner, seg2, seg3, segT, panel, tabOn = false;

  var LAYERS = [['walls', 'Стены'], ['floor', 'Полы'], ['furn', 'Мебель'], ['tp', 'Тёплый пол'], ['rad', 'Радиаторы'], ['water', 'Вода'], ['sewer', 'Канализация'], ['fix', 'Приборы']];
  var FIX_H = { toilet: 0.4, basin: 0.85, bath: 0.55, shower: 0.1, wash: 0.85, dish: 0.85, pump: 0.4 };   // высоты приборов, м
  var mcache = {};
  var doorList = [], furnList = [], radList = [], wxEnvs = [], wxRain = null, wxHemi = null, wxAmb = null, wxSun = null, wxKey = '', wxT = 0;   // двери и окна с поворотными створками, предметы мебели: для режима «Прогулка» (plan_walk.js)
  var PIPE_K = 2;          // трубы на экране в 2 раза толще натуры, иначе их не видно

  var COLORS = {           // цвет пола по типу зоны (светлые, как на иллюстрации)
    room: 0xeef2f8, tp: 0xfbe9e2, wc: 0xdbeafe, boiler: 0xfde0e0, cold: 0xe5e7eb
  };
  var BLUE = 0x2f6fed;     // акцент: контур ключевых помещений, рамки
  var LINE = 0x8fa3bf;     // контур тел

  function css() {
    if (document.getElementById('p3d_css')) return;
    var st = document.createElement('style');
    st.id = 'p3d_css';
    st.textContent =
      '.p3d-corner{position:sticky;top:0;height:0;z-index:7;text-align:left;overflow:visible}' +
      '.p3d-seg{position:relative;top:6px;left:6px;display:inline-flex;border:1px solid rgba(255,255,255,.18);border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.35)}' +
      '.p3d-seg button{border:0;margin:0;padding:6px 14px;font:600 13px system-ui,sans-serif;background:rgba(30,32,38,.92);color:#cbd5e1;cursor:pointer;border-radius:0}' +
      '.p3d-seg button.on{background:#4f6bed;color:#fff}' +
      '.p3d-tb{display:inline-flex;align-items:center;margin:0 4px}.p3d-tb .p3d-seg{top:0;left:0;box-shadow:none}' +
      '.p3d-view{position:relative;width:100%;border-radius:2px;overflow:hidden;background:linear-gradient(#fafcff,#e9eff8)}' +
      '.p3d-view canvas{display:block;width:100%;height:100%;cursor:grab;background:transparent!important}' +
      '.p3d-panel{position:absolute;right:14px;top:14px;max-height:calc(100% - 28px);overflow-y:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;align-items:stretch;min-width:190px;' +
      'padding:10px;border-radius:16px;background:rgba(255,255,255,.82);backdrop-filter:blur(8px);color:#334155;border:1px solid rgba(160,185,225,.45);box-shadow:0 10px 30px rgba(40,70,130,.14);font:12px system-ui,sans-serif}' +
      '.p3d-ph{display:flex;align-items:center;gap:8px;cursor:grab;user-select:none;touch-action:none;margin:-4px -2px 0;padding:2px 2px;font:700 11px system-ui,sans-serif;letter-spacing:.06em;color:#51607a}' +
      '.p3d-ph span{flex:1}.p3d-panel .p3d-ph button{border:0;background:#e8eef9;border-radius:999px;width:24px;height:24px;padding:0;font:700 14px/24px system-ui;color:#51607a}' +
      '.p3d-panel.col{min-width:0;padding:6px 8px}.p3d-panel.col>:not(.p3d-ph){display:none!important}.p3d-panel.col .p3d-ph{margin:0}' +
      '.p3d-kp{display:flex;flex-direction:column;gap:6px}' +
      '.p3d-kp button.kpadd{border:0;border-radius:10px;padding:8px 10px;background:#4f6bed;color:#fff;font:600 12px system-ui,sans-serif;cursor:pointer}' +
      '.p3d-kp button.kpadd:disabled{background:#9aa8d6;cursor:default}' +
      '.p3d-kp .kpn{font:11px system-ui,sans-serif;color:#64748b}' +
      '.p3d-kpl{display:flex;gap:6px}' +
      '.p3d-kpl .kpt{position:relative;width:58px;height:40px;border-radius:6px;overflow:hidden;border:1px solid rgba(160,185,225,.7);background:#fff}' +
      '.p3d-kpl .kpt img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.p3d-kpl .kpt b{position:absolute;right:1px;top:1px;width:16px;height:16px;border-radius:50%;background:rgba(15,23,42,.75);color:#fff;font:700 11px/16px system-ui;text-align:center;cursor:pointer}' +
      '.p3d-segrow{display:flex;gap:2px;padding:3px;border-radius:999px;background:#e8eef9}' +
      '.p3d-panel .p3d-segrow button{flex:1;border:0;background:transparent;color:#51607a;padding:6px 10px;border-radius:999px;font:600 12px system-ui,sans-serif}' +
      '.p3d-panel .p3d-segrow button.on{background:#fff;color:#2f6fed;box-shadow:0 1px 5px rgba(40,70,130,.2)}' +
      '.p3d-panel .p3d-link{border:0;background:transparent;color:#51607a;text-align:left;padding:2px 6px;font:600 12px system-ui,sans-serif}' +
      '.p3d-panel .p3d-more{padding:4px 6px 2px;border-top:1px solid #e1e8f4}' +
      '.p3d-panel button{border:0;background:transparent;color:#1e293b;border-radius:8px;padding:5px 8px;cursor:pointer;font:600 12px system-ui,sans-serif}' +
      '.p3d-panel label{display:flex;align-items:center;gap:6px}' +
      '.p3d-panel input[type=range]{width:100%}' +
      '.p3d-walls{padding:6px 2px 2px;border-top:1px solid #e1e8f4;font:12px system-ui,sans-serif;width:250px;max-width:100%}' +
      '.pw-chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}' +
      '.p3d-panel .pw-chips button{border:1px solid #cfdaf0;background:#fff;padding:4px 8px;border-radius:999px;font-weight:600;font-size:11px}' +
      '.p3d-panel .pw-chips button.on{background:#2f6fed;border-color:#2f6fed;color:#fff}' +
      '.pw-sec{display:flex;align-items:center;gap:4px;font-size:10px;color:#64748b;margin:4px 0 6px}' +
      '.pw-sec div{display:flex;flex:1;height:18px;border:1px solid #94a3b8;border-radius:3px;overflow:hidden}' +
      '.pw-sec i{display:block;min-width:3px;border-right:1px solid rgba(0,0,0,.25)}' +
      '.pw-row{display:flex;align-items:center;gap:4px;margin-bottom:4px}' +
      '.pw-row select{flex:1;min-width:0;font:11px system-ui,sans-serif;padding:3px;border:1px solid #cfdaf0;border-radius:6px;background:#fff;color:#1e293b}' +
      '.pw-row input{width:52px;font:11px system-ui,sans-serif;padding:3px;border:1px solid #cfdaf0;border-radius:6px}' +
      '.pw-row small{color:#64748b}' +
      '.p3d-panel .pw-add{color:#2f6fed;padding:2px 4px}' +
      '.pw-r{margin:6px 0 3px}' +
      '.pw-bar{position:relative;height:8px;background:#e8eef9;border-radius:4px;margin:2px 0 6px}' +
      '.pw-bar i{display:block;height:100%;border-radius:4px;background:#94a3b8}' +
      '.pw-bar i.ok{background:#22c55e}.pw-bar i.bad{background:#f59e0b}' +
      '.pw-bar u{position:absolute;top:-3px;width:2px;height:14px;background:#1e293b}' +
      '.pw-note{font-size:11px;line-height:1.35;margin:3px 0;color:#475569}' +
      '.pw-note.ok{color:#15803d}.pw-note.bad{color:#b45309}' +
      '.pw-hint{font-size:11px;color:#64748b;line-height:1.35;margin:4px 0}' +
      '.pw-sw{display:flex;gap:7px;margin:6px 0}.pw-sw button{width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #cbd5e1;padding:0;cursor:pointer}.pw-sw button.on{box-shadow:0 0 0 2px #2563eb}.pw-sw button i{display:block;width:100%;height:100%;border-radius:50%}' +
      '.pw-ang{display:flex;align-items:center;gap:8px;font-size:12px;color:#475569;margin:6px 0}.pw-ang input{flex:1}.pw-ang b{min-width:32px;text-align:right}' +
      '.pw-sub{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#64748b;margin:10px 0 4px;padding-top:8px;border-top:1px solid #e2e8f0}' +
      '.p3d-panel .pw-go{width:100%;background:#4f6bed;color:#fff;border-radius:10px;padding:7px 8px;margin-top:6px}' +
      '.p3d-panel .pw-go:disabled{background:#9aa8d6;cursor:default}' +
      '.p3d-panel .pw-reset{color:#64748b;font-weight:500;padding:4px}' +
      '.pw-msg{font-size:11px;color:#15803d;margin-top:4px;line-height:1.35}' +
      '.p3d-tbl{padding:14px 16px 40px;background:#141414;color:#d8d8d8;font:13px system-ui,sans-serif;overflow:auto;height:100%;box-sizing:border-box}' +
      '.p3d-tbl h3{margin:0 0 10px;font:700 15px system-ui,sans-serif;display:flex;align-items:center;gap:12px}' +
      '.p3d-tbl h4{margin:18px 0 6px;font:700 11px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#8d8d8d}' +
      '.p3d-tbl table{border-collapse:collapse;width:100%;max-width:980px}' +
      '.p3d-tbl th,.p3d-tbl td{padding:5px 10px;border-bottom:1px solid #262626;text-align:right;white-space:nowrap}' +
      '.p3d-tbl th{color:#8d8d8d;font-weight:600;font-size:12px}' +
      '.p3d-tbl th:first-child,.p3d-tbl td:first-child{text-align:left}' +
      '.p3d-tbl tr.tot td{font-weight:700;border-top:1px solid #555}' +
      '.p3d-tbl .note{color:#8d8d8d;font-size:12px;margin:10px 0}' +
      '.p3d-tbl button{padding:6px 14px;cursor:pointer;font:600 12px system-ui,sans-serif;color:#c9f5d6;background:#173d24;border:1px solid #3fae5a}' +
      '.p3d-msg{position:absolute;left:0;right:0;top:45%;text-align:center;color:#64748b;font:14px system-ui,sans-serif;pointer-events:none}';
    document.head.appendChild(st);
  }

  function mountUi() {
    var cb = document.querySelector('.cvbox');
    if (!cb || document.getElementById('p3d_corner')) return;
    css();
    var segHtml = '<div class="p3d-seg" role="group" aria-label="Вид плана"><button type="button" class="on" id="p3d_b2">2D</button>' +
      '<button type="button" id="p3d_b3" title="Объёмный вид по нарисованным стенам">3D</button>' +
      '<button type="button" id="p3d_bt" title="Сводные таблицы по нарисованному">Таблица</button>' +
      '<button type="button" id="p3d_bw" title="Ходить по дому от первого лица: WASD и мышь, двери, мебель">Прогулка</button></div>';
    // Основное место - панель с кнопками мастера, рядом с «Ещё»: так переключатель не закрывает план.
    // Если панели нет или она скрыта (полный редактор) - в углу поля плана.
    var more = document.getElementById('b_more');
    if (more && more.parentNode) {
      var wrap = document.createElement('span'); wrap.id = 'p3d_corner'; wrap.className = 'p3d-tb ufh-keep';
      wrap.innerHTML = segHtml;
      more.parentNode.insertBefore(wrap, more);
      corner = wrap;
    } else {
      corner = document.createElement('div'); corner.className = 'p3d-corner'; corner.id = 'p3d_corner';
      corner.innerHTML = segHtml;
      cb.insertBefore(corner, cb.firstChild);
    }
    box = document.createElement('div'); box.className = 'p3d-view'; box.id = 'p3d_view'; box.style.display = 'none';
    cb.appendChild(box);
    seg2 = document.getElementById('p3d_b2'); seg3 = document.getElementById('p3d_b3'); segT = document.getElementById('p3d_bt');
    seg2.onclick = close3d; seg3.onclick = open3d; segT.onclick = openTable;
    document.getElementById('p3d_bw').onclick = openWalk;
    document.addEventListener('keydown', function (e) { if (on && e.key === 'Escape') { e.stopImmediatePropagation(); if (S && S.walk) S.walk.exit(); else close3d(); } }, true);
  }

  /** Исходник модуля с CDN -> blob-адрес. Так не нужна import map, а сбой сети даёт понятную ошибку. */
  function blobModule(path, fix) {
    return fetch(THREE_URL + path).then(function (r) {
      if (!r.ok) throw new Error('библиотека 3D не скачалась (' + r.status + ')');
      return r.text();
    }).then(function (t) { return URL.createObjectURL(new Blob([fix ? fix(t) : t], { type: 'text/javascript' })); });
  }

  function loadThree() {
    if (M) return Promise.resolve(M);
    if (loading) return loading;
    loading = blobModule('build/three.module.js').then(function (threeUrl) {
      return Promise.all([import(threeUrl), blobModule('examples/jsm/controls/OrbitControls.js', function (t) {
        return t.replace(/from\s+['"]three['"]/g, "from '" + threeUrl + "'");
      }).then(function (u) { return import(u); }), threeUrl]);
    }).then(function (m) { M = { T: m[0], OC: m[1].OrbitControls, url: m[2] }; return M; });
    loading.catch(function () { loading = null; });
    return loading;
  }

  /** GLTFLoader (+Draco) на том же экземпляре three, что и сцена: для моделей оборудования в режиме прогулки. */
  var gltfP = null;
  function loadGltf() {
    if (gltfP) return gltfP;
    gltfP = loadThree().then(function (m) {
      var P = function (p) { return fetch(THREE_URL + p).then(function (r) { if (!r.ok) throw new Error('библиотека 3D не скачалась (' + r.status + ')'); return r.text(); }); };
      var blob = function (t) { return URL.createObjectURL(new Blob([t], { type: 'text/javascript' })); };
      return Promise.all([P('examples/jsm/utils/BufferGeometryUtils.js'), P('examples/jsm/loaders/GLTFLoader.js'), P('examples/jsm/loaders/DRACOLoader.js')]).then(function (tx) {
        var fx = function (t) { return t.replace(/from\s+['"]three['"]/g, "from '" + m.url + "'"); };
        var bgu = blob(fx(tx[0]));
        var fg = function (t) { return fx(t).replace(/from\s+['"]\.\.\/utils\/BufferGeometryUtils\.js['"]/g, "from '" + bgu + "'"); };
        return Promise.all([import(blob(fg(tx[1]))), import(blob(fx(tx[2])))]);
      }).then(function (r) {
        var dl = new r[1].DRACOLoader(); dl.setDecoderPath(THREE_URL + 'examples/jsm/libs/draco/gltf/');
        var gl = new r[0].GLTFLoader(); gl.setDRACOLoader(dl); return gl;
      });
    });
    gltfP.catch(function () { gltfP = null; });
    return gltfP;
  }

  function fmt(x, d) { var k = Math.pow(10, d == null ? 1 : d); return String(Math.round(x * k) / k).replace('.', ','); }
  function polyLen(pts, pm) { var l = 0, i; for (i = 1; i < (pts || []).length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l / pm; }
  function polyArea2(P) { var a = 0, i; for (i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); }

  /** Сводные таблицы по нарисованному: комнаты, проёмы, инженерия. Считаются из тех же данных, что 2D и 3D. */
  function tablesHtml() {
    var D = G.DATA, e3 = G.walls3d ? G.walls3d() : [], h = '', T = G.TYPES || {};
    try { if (G.computeLeads) G.computeLeads(); if (G.computeVk) G.computeVk(); if (G.computeSewerMain) G.computeSewerMain(); if (G.computeWaterTrunks) G.computeWaterTrunks(); } catch (e) { }
    h += '<div class="p3d-tbl"><h3>Сводка по нарисованному <button type="button" id="p3d_send">Передать в расчёт</button></h3>' +
      '<div class="note">Таблицы собираются из того, что нарисовано и расставлено: стены, окна, двери, комнаты, тёплый пол, радиаторы, вода и канализация. «Передать в расчёт» сохраняет план и переносит комнаты, окна и наружные двери в калькулятор.</div>';
    var anyRoom = false;
    D.floors.forEach(function (f, i) {
      var zs = (f.zones || []).filter(function (z) { return z.type !== 'cold' && z.pts && z.pts.length > 2; });
      if (!zs.length && !(f.walls || []).length) return;
      var pm = f.pxPerM || 100, hgt = (e3[i] && e3[i].h) || 2.7, ly = layersOf(i), tA = 0, tW = 0, tPer = 0, tOut = 0;
      h += '<h4>' + (i + 1) + ' этаж · высота ' + fmt(hgt, 2) + ' м</h4>';
      if (zs.length) {
        anyRoom = true;
        h += '<table><tr><th>Помещение</th><th>Тип</th><th>Площадь, м²</th><th>Периметр, м</th><th>Наружных стен, м</th><th>Окон</th><th>Площадь окон, м²</th><th>Двери (нар./внутр.)</th></tr>';
        zs.forEach(function (z) {
          var g = z.geo || null, a = polyArea2(z.pts) / (pm * pm), wa = 0;
          if (g) (g.wins || []).forEach(function (w) { wa += w.w * w.h; });
          tA += a; tW += wa; if (g) { tPer += g.perim; tOut += g.outer; }
          h += '<tr><td>' + (z.name || 'без названия') + '</td><td>' + ((T[z.type] || [z.type])[0] || z.type) + '</td><td>' + fmt(a) + '</td><td>' + (g ? fmt(g.perim) : '-') + '</td><td>' +
            (g ? fmt(g.outer) : '-') + '</td><td>' + (g ? g.wins.length : '-') + '</td><td>' + (g ? fmt(wa) : '-') + '</td><td>' + (g ? g.doorsExt + ' / ' + g.doorsInt : '-') + '</td></tr>';
        });
        h += '<tr class="tot"><td>Итого</td><td></td><td>' + fmt(tA) + '</td><td>' + fmt(tPer) + '</td><td>' + fmt(tOut) + '</td><td></td><td>' + fmt(tW) + '</td><td></td></tr></table>';
      }
      // стены: тип, материал, толщина, длина и площадь за вычетом проёмов (по данным e3[i].walls - те же, что в 3D)
      var ew = (e3[i] && e3[i].walls) || [];
      if (ew.length) {
        var gr = {};
        ew.forEach(function (w) {
          var L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), op = 0;
          (w.ops || []).forEach(function (o) { op += o.w * o.h; });
          var key = (w.k === 'int' ? 'Внутренняя' : 'Наружная') + '|' + (w.mat || 'не задан') + (w.ins ? ' + ' + String(w.ins.mat || 'утеплитель').toLowerCase() + ' ' + Math.round(w.ins.t * 100) + ' см' : '') + '|' + Math.round(w.t * 100);
          var g = gr[key] = gr[key] || { n: 0, len: 0, area: 0 };
          g.n++; g.len += L; g.area += Math.max(0, L * hgt - op);
        });
        var tl = 0, ta = 0;
        h += '<h4>Стены</h4><table><tr><th>Тип</th><th>Материал</th><th>Толщина, см</th><th>Участков</th><th>Длина, м</th><th>Площадь без проёмов, м²</th></tr>';
        Object.keys(gr).sort().forEach(function (k) {
          var p = k.split('|'), g = gr[k]; tl += g.len; ta += g.area;
          h += '<tr><td>' + p[0] + '</td><td>' + p[1] + '</td><td>' + p[2] + '</td><td>' + g.n + '</td><td>' + fmt(g.len) + '</td><td>' + fmt(g.area) + '</td></tr>';
        });
        h += '<tr class="tot"><td>Итого</td><td></td><td></td><td></td><td>' + fmt(tl) + '</td><td>' + fmt(ta) + '</td></tr></table>';
      }
      var ops = f.openings || [];
      if (ops.length) {
        var wmap = {}; (f.walls || []).forEach(function (w) { wmap[w.id] = w; });
        h += '<h4>Окна и двери</h4><table><tr><th>Тип</th><th>Стена</th><th>Ширина, м</th><th>Высота, м</th><th>Подоконник, м</th></tr>';
        ops.forEach(function (o) {
          var w = wmap[o.wid], kind = o.k === 'win' ? 'Окно' : o.k === 'gate' ? 'Ворота' : ((w && w.k === 'ext') ? 'Наружная дверь' : 'Дверь');
          h += '<tr><td>' + kind + '</td><td>' + (w ? (w.k === 'ext' ? 'наружная' : 'внутренняя') : '-') + '</td><td>' + fmt(o.w, 2) + '</td><td>' + fmt(o.h, 2) + '</td><td>' + (o.k === 'win' ? fmt(o.sill || 0, 2) : '-') + '</td></tr>';
        });
        h += '</table>';
      }
      // инженерия этажа
      var tpL = 0, radW = 0, wL = 0, s50 = 0, s110 = 0, fx = {};
      (ly.loops || []).forEach(function (Lp) { tpL += polyLen(Lp.sup, pm) + polyLen(Lp.ret, pm); });
      (f.rads || []).forEach(function (r) { radW += (r.w || 0) / pm; });
      (ly.wl || []).forEach(function (l) { wL += polyLen(l.pts, pm); });
      (ly.sl || []).forEach(function (l) { if ((l.d || 50) >= 110) s110 += polyLen(l.pts, pm); else s50 += polyLen(l.pts, pm); });
      (ly.sm || []).forEach(function (l) { s110 += polyLen(l.pts, pm); });
      (ly.fix || []).forEach(function (q) { fx[q.t] = (fx[q.t] || 0) + 1; });
      var eng = [];
      if ((ly.loops || []).length) eng.push(['Тёплый пол: петель ' + ly.loops.length, fmt(tpL) + ' м трубы (подача + обратка)']);
      if ((f.rads || []).length) eng.push(['Радиаторы: ' + f.rads.length + ' шт', 'общая длина ' + fmt(radW) + ' м']);
      if ((ly.wl || []).length) eng.push(['Вода: линий ' + ly.wl.length, fmt(wL) + ' м']);
      if (s50 || s110) eng.push(['Канализация: Ø50 / Ø110', fmt(s50) + ' м / ' + fmt(s110) + ' м']);
      var fxs = Object.keys(fx).map(function (k) { return ((G.FIXT && G.FIXT[k]) ? G.FIXT[k][0] : k) + ' ' + fx[k]; }).join(', ');
      if (fxs) eng.push(['Приборы', fxs]);
      if (eng.length) {
        h += '<h4>Инженерия</h4><table>';
        eng.forEach(function (r) { h += '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; });
        h += '</table>';
      }
    });
    if (!anyRoom) h += '<div class="note">Комнат пока нет: на шаге «Стены» нажмите «Комнаты из стен».</div>';
    return h + '</div>';
  }

  function openTable() {
    mountUi();
    if (S) teardown();
    var hh = Math.max(420, box.clientHeight || 520);
    on = false; tabOn = true;
    G.cv.style.display = 'none';
    box.style.display = ''; box.style.height = hh + 'px'; box.style.overflow = 'auto';
    seg2.className = ''; seg3.className = ''; segT.className = 'on';
    box.innerHTML = tablesHtml();
    var send = document.getElementById('p3d_send');
    if (send) send.onclick = function () { try { if (G.ufhDone) G.ufhDone(); else if (G.saveAll) G.saveAll(); } catch (e) { console.error('[plan_3d] передача:', e); } };
  }

  function hasWalls(fl) { return fl.some(function (f) { return f.walls.length; }); }

  function open3d() {
    mountUi();
    // те же расчёты, что делает «Сохранить»: подводки, вода, канализация
    try { if (G.computeLeads) G.computeLeads(); if (G.computeVk) G.computeVk(); if (G.computeSewerMain) G.computeSewerMain(); if (G.computeWaterTrunks) G.computeWaterTrunks(); }
    catch (e) { console.error('[plan_3d] расчёт трасс:', e); }
    try { (G.DATA.floors || []).forEach(function (f, i) { if (f.furn === undefined && G.detectFurniture) G.detectFurniture(i, false); }); } catch (e) { console.warn('[plan_3d] мебель на плане:', e); }
    var data = G.walls3d ? G.walls3d() : [];
    if (!hasWalls(data)) { if (G.hint) G.hint('3D строится по стенам: сначала нарисуйте их на шаге «Стены».'); return; }
    if (G.mode && G.mode !== 'select') G.setMode(G.mode);   // выйти из режима рисования (повторный вызов гасит его)
    on = true;
    var h = Math.max(420, Math.round(G.cv.getBoundingClientRect().height) || 520);
    G.cv.style.display = 'none';
    box.style.display = ''; box.style.height = h + 'px';
    tabOn = false; seg2.className = ''; seg3.className = 'on'; segT.className = '';
    box.style.overflow = 'hidden';
    box.innerHTML = '<div class="p3d-msg">Загрузка 3D…</div>';
    loadThree().then(function (m) {
      if (!on) return;
      build(m, data);
    }).catch(function (e) {
      box.innerHTML = '<div class="p3d-msg">Не удалось запустить 3D: ' + (e && e.message ? e.message : e) + '<br>Проверьте связь и попробуйте ещё раз.</div>';
    });
  }

  function close3d() {
    if (!on && !S && !tabOn) return;
    on = false; tabOn = false;
    teardown();
    if (box) { box.style.display = 'none'; box.innerHTML = ''; }
    G.cv.style.display = '';
    if (seg2) { seg2.className = 'on'; seg3.className = ''; segT.className = ''; }
    G.draw();
  }

  function teardown() {
    if (S && S.walk) S.walk.exit(true);
    pieOvr = undefined; glzOvr = undefined;
    if (S && S.asm) { cancelAnimationFrame(S.asm.raf); S.asm = null; }
    if (!S) return;
    cancelAnimationFrame(S.raf);
    if (S.ro) S.ro.disconnect();
    try { S.ctl.dispose(); } catch (e) { }
    S.group.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (mt) { if (mt.map) mt.map.dispose(); mt.dispose(); }); }
    });
    S.r.dispose();
    mcache = {};
    S = null;
  }

  function label(T, text, sub) {
    var c = document.createElement('canvas'); c.width = 256; c.height = 80;
    var g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.beginPath(); (g.roundRect ? g.roundRect(4, 6, 248, 68, 30) : g.rect(4, 6, 248, 68)); g.fill();
    g.strokeStyle = 'rgba(47,111,237,.35)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#2f6fed'; g.beginPath(); g.arc(26, 40, 7, 0, 6.2832); g.fill();
    g.fillStyle = '#1e293b'; g.font = '600 25px system-ui,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text.slice(0, 14), 44, sub ? 29 : 40);
    if (sub) { g.fillStyle = '#7b8aa3'; g.font = '19px system-ui,sans-serif'; g.fillText(sub, 44, 56); }
    var tx = new T.CanvasTexture(c);
    var sp = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: true, depthWrite: false, transparent: true }));
    sp.scale.set(1.45, 0.45, 1); sp.renderOrder = 10;
    return sp;
  }

  function polyArea(P) {
    var a = 0;
    for (var i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(a / 2);
  }

  function matOf(T, color, extra) {
    var key = color + (extra ? JSON.stringify(extra) : '');
    if (!mcache[key]) mcache[key] = new T.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.55 }, extra || {}));
    return mcache[key];
  }

  // ── материалы стен и кровли ───────────────────────────────────────────
  // Текстуры рисуются на холсте (файлов нет) и кладутся в реальных размерах: кирпич 250x65, блок газобетона 600x250,
  // бревно 200 мм. Размер плитки (tw x th, м) задаёт, сколько метров стены занимает один холст.
  var TEX = {
    brick: { tw: 0.5, th: 0.3, w: 256, h: 160, base: 0xc98a6e, name: 'Кирпич' },
    gas: { tw: 0.6, th: 0.5, w: 256, h: 214, base: 0xe6e0d0, name: 'Газобетон' },
    ceram: { tw: 0.5, th: 0.5, w: 256, h: 256, base: 0xd8b898, name: 'Керамблок' },
    timber: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0xd0a367, name: 'Брус' },
    frame: { tw: 0.2, th: 0.2, w: 128, h: 128, base: 0xe4d5ba, name: 'Каркас' },
    concrete: { tw: 1, th: 1, w: 256, h: 256, base: 0xbcc2c9, name: 'Бетон' },
    gyps: { tw: 1, th: 1, w: 128, h: 128, base: 0xf2f2ee, name: 'Гипсокартон' },
    plaster: { tw: 1, th: 1, w: 128, h: 128, base: 0xe9e4da, name: 'Штукатурка' },
    wool: { tw: 0.5, th: 0.5, w: 256, h: 256, base: 0xe9c46a, name: 'Минвата' },
    eps: { tw: 0.5, th: 0.5, w: 256, h: 256, base: 0xf5f5f0, name: 'Пенополистирол' },
    xps: { tw: 0.6, th: 0.6, w: 256, h: 256, base: 0xf2b680, name: 'XPS' },
    roof: { tw: 0.35, th: 0.35, w: 256, h: 256, base: 0x6b7482, name: 'Графит' },
    rf_red: { tw: 0.35, th: 0.35, w: 256, h: 256, base: 0xb85c4c, name: 'Красная' }, rf_brown: { tw: 0.35, th: 0.35, w: 256, h: 256, base: 0x80594a, name: 'Коричневая' },
    rf_green: { tw: 0.35, th: 0.35, w: 256, h: 256, base: 0x658a73, name: 'Зелёная' }, rf_soft: { tw: 0.33, th: 0.33, w: 256, h: 256, base: 0x5a5f69, name: 'Мягкая кровля' },
    // фасадная отделка (наружный слой): штукатурка fs_, облицовочный кирпич fb_, сайдинг sd_, планкен pl_
    fs_white: { tw: 1, th: 1, w: 128, h: 128, base: 0xf1eee6, name: 'Белая' }, fs_beige: { tw: 1, th: 1, w: 128, h: 128, base: 0xe3d3b4, name: 'Бежевая' },
    fs_grey: { tw: 1, th: 1, w: 128, h: 128, base: 0xb9bcc0, name: 'Серая' }, fs_dark: { tw: 1, th: 1, w: 128, h: 128, base: 0x7d848c, name: 'Графит' },
    fb_red: { tw: 0.5, th: 0.3, w: 256, h: 160, base: 0xc06a52, name: 'Красный' }, fb_yel: { tw: 0.5, th: 0.3, w: 256, h: 160, base: 0xdcc088, name: 'Жёлтый' },
    fb_white: { tw: 0.5, th: 0.3, w: 256, h: 160, base: 0xe9e3d6, name: 'Белый' },
    sd_white: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0xf0efea, name: 'Белый' }, sd_grey: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0xaeb6bd, name: 'Серый' },
    sd_green: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0x9db5a3, name: 'Зелёный' }, sd_dark: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0x77828c, name: 'Графит' },
    pl_light: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0xdcb487, name: 'Светлый' }, pl_dark: { tw: 0.4, th: 0.4, w: 256, h: 256, base: 0x94704f, name: 'Тёмный' }
  };
  // слово из названия материала (поле w.mat плана или name из справочника) -> вид текстуры
  var KIND_BY_WORD = [['газобетон', 'gas'], ['пеноблок', 'gas'], ['кирпич', 'brick'], ['керам', 'ceram'], ['брус', 'timber'], ['каркас', 'frame'], ['железобетон', 'concrete'],
    ['бетон', 'concrete'], ['гипсокартон', 'gyps'], ['штукатурк', 'plaster'], ['минерал', 'wool'], ['минват', 'wool'], ['экструд', 'xps'], ['xps', 'xps'], ['пенополистирол', 'eps'], ['пенопласт', 'eps']];
  var KIND_BY_ID = { brick_clay: 'brick', brick_hollow: 'brick', gas_d400: 'gas', gas_d500: 'gas', gas_d600: 'gas', ceramic_block: 'ceram', wood_pine: 'timber', concrete: 'concrete',
    polystyrene: 'eps', minwool: 'wool', xps: 'xps', plaster_cement: 'plaster', plaster_gypsum: 'gyps' };
  function kindOfName(s) {
    s = String(s || '').toLowerCase();
    for (var i = 0; i < KIND_BY_WORD.length; i++) if (s.indexOf(KIND_BY_WORD[i][0]) >= 0) return KIND_BY_WORD[i][1];
    return null;
  }
  function rnd(seed) { var s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function shade(c, k) {
    function ch(v) { return Math.max(0, Math.min(255, Math.round(v * k))); }
    return 'rgb(' + ch((c >> 16) & 255) + ',' + ch((c >> 8) & 255) + ',' + ch(c & 255) + ')';
  }
  function speckle(g, W, H, R, base, n, amp) {
    var i;
    for (i = 0; i < n; i++) { g.fillStyle = shade(base, 1 + (R() - 0.5) * amp); g.fillRect(R() * W, R() * H, 1 + R() * 1.5, 1 + R() * 1.5); }
  }
  function texDraw(kind, g, W, H, R) {
    var d = TEX[kind], b = d.base, i, j, x, y;
    g.fillStyle = shade(b, 1); g.fillRect(0, 0, W, H);
    if (kind === 'brick' || kind.indexOf('fb_') === 0) {
      g.fillStyle = kind === 'fb_white' ? '#e6e2d8' : '#d8d1c4'; g.fillRect(0, 0, W, H);
      var ch = H / 4, bwb = W / 2, gp = Math.max(1.8, H / 80);
      for (j = 0; j < 4; j++) for (i = -1; i < 3; i++) {
        x = i * bwb + (j % 2) * bwb / 2 + gp / 2; y = j * ch + gp / 2;
        var tone = 0.94 + R() * 0.12, lb = g.createLinearGradient(0, y, 0, y + ch - gp);
        lb.addColorStop(0, shade(b, tone * 1.05)); lb.addColorStop(1, shade(b, tone * 0.95));
        g.fillStyle = lb; rrPath(g, x, y, bwb - gp, ch - gp, 3); g.fill();
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, y + 0.5, bwb - gp - 6, 1.2);
      }
      speckle(g, W, H, R, b, 600, 0.16);
    } else if (kind === 'gas' || kind === 'ceram') {
      var rows = kind === 'gas' ? 2 : 2, bw = kind === 'gas' ? W : W / 2, rh = H / rows;
      speckle(g, W, H, R, b, kind === 'gas' ? 900 : 300, 0.16);
      g.strokeStyle = kind === 'gas' ? '#c9c3b3' : '#b89a78'; g.lineWidth = kind === 'gas' ? 2 : 3;
      for (j = 0; j < rows; j++) {
        g.beginPath(); g.moveTo(0, j * rh); g.lineTo(W, j * rh); g.stroke();
        for (i = 0; i < 3; i++) { x = i * bw + (j % 2) * bw / 2; g.beginPath(); g.moveTo(x, j * rh); g.lineTo(x, (j + 1) * rh); g.stroke(); }
      }
      if (kind === 'ceram') {   // вертикальные пустоты блока: частые тонкие бороздки
        g.strokeStyle = 'rgba(120,90,60,.35)'; g.lineWidth = 1;
        for (i = 0; i < 24; i++) { x = i * (W / 24) + 4; for (j = 0; j < rows; j++) { g.beginPath(); g.moveTo(x, j * rh + 6); g.lineTo(x, (j + 1) * rh - 6); g.stroke(); } }
      }
    } else if (kind === 'timber') {
      for (j = 0; j < 2; j++) {
        var lg = g.createLinearGradient(0, j * 128, 0, j * 128 + 128);
        lg.addColorStop(0, shade(b, 1.12)); lg.addColorStop(0.55, shade(b, 1)); lg.addColorStop(1, shade(b, 0.8));
        g.fillStyle = lg; g.fillRect(0, j * 128, W, 128);
        for (i = 0; i < 36; i++) { g.strokeStyle = shade(b, 0.7 + R() * 0.2); g.globalAlpha = 0.25 + R() * 0.2; g.lineWidth = 1; y = j * 128 + 6 + R() * 112; g.beginPath(); g.moveTo(R() * 60, y); g.lineTo(100 + R() * 156, y + (R() - 0.5) * 3); g.stroke(); }
        g.globalAlpha = 1; g.fillStyle = shade(b, 0.55); g.fillRect(0, j * 128 + 124, W, 4);
      }
    } else if (kind === 'frame') {
      for (j = 0; j < 2; j++) {
        var cg = g.createLinearGradient(0, j * 64, 0, j * 64 + 64);
        cg.addColorStop(0, shade(b, 1.05)); cg.addColorStop(1, shade(b, 0.9));
        g.fillStyle = cg; g.fillRect(0, j * 64, W, 64); g.fillStyle = shade(b, 0.65); g.fillRect(0, j * 64 + 60, W, 4);
      }
    } else if (kind === 'concrete') {
      speckle(g, W, H, R, b, 1800, 0.22);
      g.strokeStyle = 'rgba(80,90,100,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(0, 0); g.lineTo(0, H); g.stroke();
      g.fillStyle = 'rgba(70,80,90,.45)'; [[64, 64], [192, 64], [64, 192], [192, 192]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 4, 0, 6.3); g.fill(); });
    } else if (kind === 'gyps' || kind === 'plaster' || kind.indexOf('fs_') === 0) {
      speckle(g, W, H, R, b, 500, kind === 'gyps' ? 0.06 : 0.12);
      if (kind.indexOf('fs_') === 0) {   // мягкие пятна: фасад не выглядит залитым одним цветом
        for (i = 0; i < 26; i++) { var px = R() * W, py = R() * H, pr = 14 + R() * 26, pg = g.createRadialGradient(px, py, 0, px, py, pr); pg.addColorStop(0, (R() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(80,70,60,.05)')); pg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = pg; g.fillRect(px - pr, py - pr, pr * 2, pr * 2); }
      }
    } else if (kind === 'wool') {
      for (i = 0; i < 1400; i++) { g.strokeStyle = shade(b, 0.8 + R() * 0.4); g.lineWidth = 1; x = R() * W; y = R() * H; var a = R() * 6.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke(); }
    } else if (kind === 'eps') {
      for (i = 0; i < 900; i++) { g.fillStyle = shade(b, 0.9 + R() * 0.1); g.beginPath(); g.arc(R() * W, R() * H, 2 + R() * 2.5, 0, 6.3); g.fill(); }
    } else if (kind === 'xps') {
      speckle(g, W, H, R, b, 500, 0.1); g.strokeStyle = 'rgba(160,90,40,.35)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
    } else if (kind.indexOf('sd_') === 0) {   // сайдинг: доски по 200 мм внахлёст, мягкая тень под нахлёстом
      for (j = 0; j < 2; j++) {
        y = j * 128;
        var sg = g.createLinearGradient(0, y, 0, y + 128);
        sg.addColorStop(0, shade(b, 1.05)); sg.addColorStop(0.55, shade(b, 1.0)); sg.addColorStop(0.9, shade(b, 0.94)); sg.addColorStop(1, shade(b, 0.8));
        g.fillStyle = sg; g.fillRect(0, y, W, 128);
        var sh = g.createLinearGradient(0, y + 112, 0, y + 128);
        sh.addColorStop(0, 'rgba(40,40,40,0)'); sh.addColorStop(1, 'rgba(40,40,40,.22)');
        g.fillStyle = sh; g.fillRect(0, y + 112, W, 16);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, y, W, 1.5);
      }
      speckle(g, W, H, R, b, 300, 0.06);
    } else if (kind.indexOf('pl_') === 0) {   // планкен: доски по 100 мм, мягкий зазор, длинное волокно
      for (j = 0; j < 4; j++) {
        y = j * 64;
        var pb = shade(b, 0.96 + R() * 0.1);
        g.fillStyle = pb; g.fillRect(0, y, W, 64);
        for (i = 0; i < 20; i++) {
          g.strokeStyle = shade(b, 0.78 + R() * 0.2); g.globalAlpha = 0.14 + R() * 0.16; g.lineWidth = 1 + R() * 0.8;
          var gy = y + 4 + R() * 54, gx = R() * W * 0.5;
          g.beginPath(); g.moveTo(gx, gy); g.bezierCurveTo(gx + 60, gy + (R() - 0.5) * 3, gx + 130, gy + (R() - 0.5) * 3, gx + 80 + R() * 170, gy + (R() - 0.5) * 2); g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, y + 1, W, 1.5);
        g.fillStyle = shade(b, 0.6); g.fillRect(0, y + 61, W, 3);
      }
    } else if (kind === 'rf_soft') {   // мягкая кровля: ряды лепестков со сдвигом, зерно посыпки
      g.fillStyle = shade(b, 0.78); g.fillRect(0, 0, W, H);
      for (j = 0; j < 6; j++) for (i = -1; i < 5; i++) {
        x = i * (W / 4) + (j % 2) * (W / 8); y = j * (H / 6);
        g.fillStyle = shade(b, 0.9 + R() * 0.2); rrPath(g, x + 1, y + 1, W / 4 - 2, H / 6 - 1.5, 3); g.fill();
        g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x + 1, y + H / 6 - 4, W / 4 - 2, 2.5);
      }
      speckle(g, W, H, R, b, 1500, 0.3);
    } else if (kind === 'roof' || kind.indexOf('rf_') === 0) {   // металлочерепица: ступени с тенью под нахлёстом и волна профиля
      for (j = 0; j < 2; j++) {
        y = j * 128;
        var rg = g.createLinearGradient(0, y, 0, y + 128);
        rg.addColorStop(0, shade(b, 1.1)); rg.addColorStop(0.8, shade(b, 0.98)); rg.addColorStop(1, shade(b, 0.62));
        g.fillStyle = rg; g.fillRect(0, y, W, 128);
        for (i = 0; i < W; i++) { var wv = Math.cos(i / W * Math.PI * 4); g.fillStyle = wv > 0 ? 'rgba(255,255,255,' + (0.1 * wv).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.14 * -wv).toFixed(3) + ')'; g.fillRect(i, y, 1, 128); }
        g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(0, y + 123, W, 5);
        g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(0, y, W, 2);
      }
      speckle(g, W, H, R, b, 300, 0.06);
    }
  }
  function rrPath(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  /** Карта рельефа (светлое выше, тёмное глубже): швы кладки, стыки досок, нахлёст сайдинга. Нет рельефа у вида - false. */
  function texBump(kind, g, W, H, R) {
    var i, j, x, y;
    if (kind === 'brick' || kind.indexOf('fb_') === 0) {
      g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, W, H);
      var ch = H / 4, bw = W / 2, gp = Math.max(1.8, H / 80);
      for (j = 0; j < 4; j++) for (i = -1; i < 3; i++) { x = i * bw + (j % 2) * bw / 2 + gp / 2; y = j * ch + gp / 2; g.fillStyle = 'rgb(' + (205 + Math.round(R() * 40)) + ',' + (205 + Math.round(R() * 40)) + ',' + (205 + Math.round(R() * 40)) + ')'; rrPath(g, x, y, bw - gp, ch - gp, 3); g.fill(); }
      return true;
    }
    if (kind === 'gas' || kind === 'ceram') {
      g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, W, H);
      var rows = 2, bwg = kind === 'gas' ? W : W / 2, rh = H / rows;
      g.strokeStyle = '#4a4a4a'; g.lineWidth = 2.5;
      for (j = 0; j < rows; j++) { g.beginPath(); g.moveTo(0, j * rh); g.lineTo(W, j * rh); g.stroke(); for (i = 0; i < 3; i++) { x = i * bwg + (j % 2) * bwg / 2; g.beginPath(); g.moveTo(x, j * rh); g.lineTo(x, (j + 1) * rh); g.stroke(); } }
      return true;
    }
    if (kind === 'timber') {
      for (j = 0; j < 2; j++) { var tg = g.createLinearGradient(0, j * 128, 0, j * 128 + 128); tg.addColorStop(0, '#9a9a9a'); tg.addColorStop(0.5, '#f0f0f0'); tg.addColorStop(1, '#9a9a9a'); g.fillStyle = tg; g.fillRect(0, j * 128, W, 128); g.fillStyle = '#202020'; g.fillRect(0, j * 128 + 124, W, 4); }
      return true;
    }
    if (kind.indexOf('sd_') === 0) {
      for (j = 0; j < 2; j++) { y = j * 128; var bg = g.createLinearGradient(0, y, 0, y + 128); bg.addColorStop(0, '#e8e8e8'); bg.addColorStop(0.85, '#f4f4f4'); bg.addColorStop(1, '#4a4a4a'); g.fillStyle = bg; g.fillRect(0, y, W, 128); g.fillStyle = '#202020'; g.fillRect(0, y + 124, W, 4); }
      return true;
    }
    if (kind.indexOf('pl_') === 0) {
      for (j = 0; j < 4; j++) { y = j * 64; g.fillStyle = '#e0e0e0'; g.fillRect(0, y, W, 64); g.fillStyle = '#181818'; g.fillRect(0, y + 61, W, 3); }
      return true;
    }
    if (kind === 'rf_soft') {
      g.fillStyle = '#303030'; g.fillRect(0, 0, W, H);
      for (j = 0; j < 6; j++) for (i = -1; i < 5; i++) { x = i * (W / 4) + (j % 2) * (W / 8); y = j * (H / 6); g.fillStyle = '#e0e0e0'; rrPath(g, x + 1, y + 1, W / 4 - 2, H / 6 - 1.5, 3); g.fill(); }
      return true;
    }
    if (kind === 'roof' || kind.indexOf('rf_') === 0) {
      for (j = 0; j < 2; j++) { y = j * 128; for (i = 0; i < W; i++) { var rv = Math.round(205 + 50 * Math.cos(i / W * Math.PI * 4)); g.fillStyle = 'rgb(' + rv + ',' + rv + ',' + rv + ')'; g.fillRect(i, y, 1, 124); } g.fillStyle = '#202020'; g.fillRect(0, y + 124, W, 4); }
      return true;
    }
    if (kind === 'concrete') { g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, W, H); g.strokeStyle = '#303030'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(0, 0); g.lineTo(0, H); g.stroke(); return true; }
    return false;
  }
  /** Материал вида kind (плитка размером TEX[kind].tw x th). Нет холста - обычный цвет. */
  function texMat(T, mats, kind) {
    var key = 'tm_' + kind;
    if (mats[key]) return mats[key];
    var d = TEX[kind], m;
    try {
      var cv = document.createElement('canvas'), q2 = 2; cv.width = d.w * q2; cv.height = d.h * q2;   // двойное разрешение: рисунок остаётся чётким вблизи
      var cg = cv.getContext('2d'); cg.scale(q2, q2);
      texDraw(kind, cg, d.w, d.h, rnd(kind.length * 7919 + d.w));
      var tx = new T.CanvasTexture(cv);
      tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8;
      m = new T.MeshStandardMaterial({ map: tx, roughness: kind.indexOf('sd_') === 0 ? 0.55 : kind.indexOf('pl_') === 0 ? 0.8 : 0.93, side: T.DoubleSide });
      var bc = document.createElement('canvas'); bc.width = cv.width; bc.height = cv.height;
      var bg2 = bc.getContext('2d'); bg2.scale(q2, q2);
      if (texBump(kind, bg2, d.w, d.h, rnd(kind.length * 4241 + d.h))) {
        var bt = new T.CanvasTexture(bc); bt.wrapS = bt.wrapT = T.RepeatWrapping; bt.anisotropy = 8;
        m.bumpMap = bt; m.bumpScale = 1.6;
      }
    } catch (e) { m = new T.MeshStandardMaterial({ color: d.base, roughness: 0.95, side: T.DoubleSide }); }
    mats[key] = m; return m;
  }
  /** Развёртка коробки в метрах: на большие грани (+-z) - со сдвигом ou, ov от начала стены, чтобы кладка шла сквозь проёмы. */
  function boxUV(g, sx, sy, sz, tw, th, ou, ov) {
    var uv = g.attributes.uv, dm = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]], f, i, k;
    for (f = 0; f < 6; f++) for (i = 0; i < 4; i++) {
      k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dm[f][0] + (f > 3 ? ou || 0 : 0)) / tw, (uv.getY(k) * dm[f][1] + (f > 3 ? ov || 0 : 0)) / th);
    }
    uv.needsUpdate = true;
  }
  // Материалы пирога: те же id и теплопроводности, что в WALL_MATERIALS_DB (catalog.js); сверяет bench/wall_pie_sync.js
  var PIE_MATS = [['brick_clay', 'Кирпич полнотелый', 0.70], ['brick_hollow', 'Кирпич пустотелый', 0.44], ['gas_d400', 'Газобетон D400', 0.117], ['gas_d500', 'Газобетон D500', 0.141],
    ['gas_d600', 'Газобетон D600', 0.163], ['ceramic_block', 'Керамблок', 0.16], ['wood_pine', 'Брус', 0.15], ['concrete', 'Железобетон', 2.04], ['polystyrene', 'Пенополистирол', 0.041],
    ['minwool', 'Минвата', 0.042], ['xps', 'XPS', 0.032], ['plaster_cement', 'Штукатурка', 0.93], ['plaster_gypsum', 'Гипсокартон', 0.21]];
  var PIE_PRESETS = [['Газобетон + утеплитель', [['gas_d500', 300], ['minwool', 100]]], ['Кирпич + утеплитель', [['brick_clay', 380], ['minwool', 100]]],
    ['Керамблок + утеплитель', [['ceramic_block', 380], ['minwool', 50]]], ['Брус', [['wood_pine', 200]]]];
  // Остекление: те же id и сопротивление R, что в GLAZING_DB (catalog.js); [id, название, R, число стёкол в пакете]
  var GLZ = [['glz_single', 'Одинарное стекло', 0.17, 1], ['glz_1cam', '1-камерный пакет', 0.38, 2], ['glz_2cam', '2-камерный пакет', 0.51, 3], ['glz_3cam', '3-камерный, i-стекло', 0.80, 4]];
  var GLZ_DEF = 'glz_2cam';   // по нему калькулятор считает окна, пока остекление не выбрано
  var glzOvr;   // тип окон, который примеряют в панели 3D; undefined - как в калькуляторе
  function glzSpec(id) { for (var i = 0; i < GLZ.length; i++) if (GLZ[i][0] === id) return GLZ[i]; return GLZ[2]; }
  function savedGlz() {
    var st = null, h = hostApp();
    if (h && h.state) st = h.state;
    if (!st) { try { st = JSON.parse(localStorage.getItem('stout_save')); } catch (e) { st = null; } }
    return st && st.glazingEnabled && st.glazingMatId ? glzSpec(st.glazingMatId)[0] : null;
  }
  // Рама окон и дверей, крыльцо с козырьком у входной двери; выбор помнится в браузере
  var FRAMES = [['white', 'Белая', 0xffffff], ['grey', 'Графит', 0x4b535c], ['brown', 'Коричневая', 0x6a4a36], ['wood', 'Дерево', 0xb98a5a]];
  var frameId = (function () { try { var v = localStorage.getItem('p3d_frame'); return FRAMES.some(function (q) { return q[0] === v; }) ? v : 'white'; } catch (e) { return 'white'; } })();
  var PORCH = [['0', 'Нет'], ['m', 'У главной двери'], ['a', 'У каждой двери']];   // главная - самая широкая наружная дверь первого этажа
  var porchMode = (function () { try { var v = localStorage.getItem('p3d_porch'); return v === '0' ? '0' : v === '1' || v === 'a' ? 'a' : 'm'; } catch (e) { return 'm'; } })();
  function frameHex() { for (var i = 0; i < FRAMES.length; i++) if (FRAMES[i][0] === frameId) return FRAMES[i][2]; return 0xffffff; }
  function glzNow() { return glzOvr !== undefined ? glzOvr : (savedGlz() || GLZ_DEF); }
  var pieOvr;   // слои, которые монтажник примеряет в панели 3D (до передачи в расчёт); undefined - брать из калькулятора
  function hostApp() { try { return (G.radHostApp && G.radHostApp()) || null; } catch (e) { return null; } }
  function pieLambda(id) { for (var i = 0; i < PIE_MATS.length; i++) if (PIE_MATS[i][0] === id) return PIE_MATS[i][2]; return 0; }
  function pieR(P) { var R = 0.158; P.forEach(function (l) { var la = pieLambda(l.id); if (la > 0) R += l.thick / 1000 / la; }); return R; }
  /** Слои стены, записанные в калькуляторе (state.wallLayers, изнутри наружу): [{ id, thick мм }] или null, если пирог выключен. */
  function savedPie() {
    var st = null, h = hostApp();
    if (h && h.state) st = h.state;
    if (!st) { try { st = JSON.parse(localStorage.getItem('stout_save')); } catch (e) { st = null; } }
    if (!st || !st.wallLayersEnabled || !Array.isArray(st.wallLayers)) return null;
    var out = [];
    st.wallLayers.forEach(function (l) { var t = parseInt(l && l.thick, 10) || 0; if (t > 0 && l.matId) out.push({ id: l.matId, thick: t }); });
    return out.length ? out : null;
  }
  function pieToLayers(P) {
    if (!P || !P.length) return null;
    return P.map(function (l) { return { kind: KIND_BY_ID[l.id] || null, t: l.thick / 1000 }; });
  }
  function houseLayers() { return pieToLayers(pieOvr !== undefined ? pieOvr : savedPie()); }
  function coreKind(st) { var b = null; st.forEach(function (q) { if (q.kind && (!b || q.t > b.t)) b = q; }); return b ? b.kind : null; }
  /** Из чего сложена стена: [{ kind, t }] изнутри наружу. Свой материал стены главнее общего пирога; слои подгоняются под толщину стены на плане. */
  function wallStack(w, layers) {
    var st = null;
    if (w.k !== 'int' && !w.mat && layers) {
      var tot = 0; layers.forEach(function (l) { tot += l.t; });
      if (tot > 0) st = layers.map(function (l) { return { kind: l.kind, t: l.t * w.t / tot }; });
    }
    if (!st) st = [{ kind: kindOfName(w.mat), t: w.t }];
    // утеплитель, заданный у этой стены на плане («51 кирпич + 10 пенополистирол»): слой снаружи; в общем пироге он уже есть
    if (w.k !== 'int' && w.ins && w.ins.t > 0 && (w.mat || !layers)) st = st.concat([{ kind: kindOfName(w.ins.mat) || 'eps', t: w.ins.t }]);
    var fk = facNow();   // фасадная отделка - тонкий слой снаружи наружных стен
    if (w.k !== 'int' && fk) st = st.concat([{ kind: fk, t: FAC_T }]);
    return st;
  }
  // Фасад: [ключ, название, [[вариант, название], ...]]; id отделки = ключ + '_' + вариант. Чисто для вида, на расчёт не влияет; выбор помнится в браузере.
  var FAC = [['fs', 'Штукатурка'], ['fb', 'Кирпич'], ['sd', 'Сайдинг'], ['pl', 'Планкен']];
  var FAC_T = 0.03;
  var facId = (function () { try { return localStorage.getItem('p3d_facade') || ''; } catch (e) { return ''; } })();
  function facNow() { return facId && TEX[facId] ? facId : null; }

  /** Углы ломаной скругляются дугой (изгиб трубы не острее 5 диаметров): вместо ломаных стыков - плавные повороты. */
  function roundCorners(T, v, R) {
    if (v.length < 3) return v;
    var out = [v[0]], i, s, N = 6;
    for (i = 1; i < v.length - 1; i++) {
      var a = v[i - 1], b = v[i], c = v[i + 1];
      var u1 = a.clone().sub(b), u2 = c.clone().sub(b), l1 = u1.length(), l2 = u2.length();
      if (l1 < 1e-6 || l2 < 1e-6) { out.push(b); continue; }
      u1.divideScalar(l1); u2.divideScalar(l2);
      var cosT = u1.dot(u2);
      if (cosT < -0.9995 || cosT > 0.9995) { out.push(b); continue; }   // прямо или разворот на месте
      var d = Math.min(R / Math.tan(Math.acos(cosT) / 2), Math.min(l1, l2) * 0.5);
      var p1 = b.clone().addScaledVector(u1, d), p2 = b.clone().addScaledVector(u2, d);
      for (s = 0; s <= N; s++) {
        var t = s / N, w0 = (1 - t) * (1 - t), w1 = 2 * (1 - t) * t, w2 = t * t;
        out.push(new T.Vector3(p1.x * w0 + b.x * w1 + p2.x * w2, p1.y * w0 + b.y * w1 + p2.y * w2, p1.z * w0 + b.z * w1 + p2.z * w2));
      }
    }
    out.push(v[v.length - 1]);
    return out;
  }
  /** Круглая труба по точкам: кольцо вершин в каждой точке, гладкие нормали, заглушки на концах. */
  function polyTube(T, pts, rad, radial) {
    var n = pts.length, pos = [], idx = [], i, j, up = new T.Vector3(0, 1, 0), tg = new T.Vector3(), nrm = new T.Vector3(), bn = new T.Vector3();
    for (i = 0; i < n; i++) {
      tg.set(0, 0, 0);
      if (i > 0) tg.add(pts[i].clone().sub(pts[i - 1]).normalize());
      if (i < n - 1) tg.add(pts[i + 1].clone().sub(pts[i]).normalize());
      if (tg.lengthSq() < 1e-9) tg.set(1, 0, 0);
      tg.normalize();
      nrm.crossVectors(up, tg);
      if (nrm.lengthSq() < 1e-6) nrm.set(1, 0, 0);
      nrm.normalize(); bn.crossVectors(tg, nrm).normalize();
      for (j = 0; j < radial; j++) {
        var an = j / radial * Math.PI * 2, c = Math.cos(an) * rad, sn = Math.sin(an) * rad;
        pos.push(pts[i].x + nrm.x * c + bn.x * sn, pts[i].y + nrm.y * c + bn.y * sn, pts[i].z + nrm.z * c + bn.z * sn);
      }
    }
    for (i = 0; i < n - 1; i++) for (j = 0; j < radial; j++) {
      var a = i * radial + j, b = i * radial + (j + 1) % radial, c2 = (i + 1) * radial + j, d = (i + 1) * radial + (j + 1) % radial;
      idx.push(a, c2, b, b, c2, d);
    }
    [0, n - 1].forEach(function (e) {   // заглушки
      var ci = pos.length / 3; pos.push(pts[e].x, pts[e].y, pts[e].z);
      for (j = 0; j < radial; j++) { var p = e * radial + j, q = e * radial + (j + 1) % radial; if (e === 0) idx.push(ci, q, p); else idx.push(ci, p, q); }
    });
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  /** Труба по ломаной (пиксели плана -> метры), на высоте y: подача, обратка, вода, канализация. */
  function tube(T, pts, pm, rad, color, y) {
    var v = [];
    (pts || []).forEach(function (p) {
      var q = new T.Vector3(p[0] / pm, y, p[1] / pm);
      if (!v.length || v[v.length - 1].distanceTo(q) > 1e-3) v.push(q);
    });
    if (v.length < 2) return null;
    var r = rad * PIPE_K, round = roundCorners(T, v, Math.max(0.05, rad * 10));
    return new T.Mesh(polyTube(T, round, r, r > 0.02 ? 14 : 10), matOf(T, color));
  }

  /** Что редактор насчитал по этажу: петли тёплого пола, трассы радиаторов, вода, канализация, приборы, коллекторы. */
  function layersOf(fi) {
    var f = G.DATA.floors[fi], out = { loops: [], bundle: [], radRoutes: [] }, was = G.cur;
    G.cur = fi;
    try {
      var step = (G.UFH_STEP && G.UFH_STEP[fi]) || 150, loops = G.tpLoops ? G.tpLoops(f, step) : {};
      Object.keys(loops).forEach(function (k) { (loops[k] || []).forEach(function (Lp) { if (Lp.sup && Lp.ret) out.loops.push(Lp); }); });
      out.bundle = loops.bundle || [];
      out.radRoutes = G.ufhRadRoutes ? G.ufhRadRoutes(f, step) : [];
    } catch (e) { console.error('[plan_3d] слои этажа:', e); }
    G.cur = was;
    out.wl = f.wlines || []; out.sl = f.slines || []; out.sm = f.smain || []; out.sp = f.spress || [];
    out.fix = f.fixtures || []; out.coll = f.coll || null; out.radColl = f.radColl || null;
    return out;
  }

  /**
   * Пол под неразмеченными комнатами. Внутренность дома находим заливкой на сетке 20 см от границы листа: стены (вместе с
   * проёмами - они считаются закрытыми) не пускают заливку внутрь; что до неё не дошло, то внутри. Клетки, не закрытые
   * размеченными комнатами и не лежащие под стеной, закрашиваются светлым полом одной сеткой. Если контур не замкнут и заливка
   * вытекла внутрь, закрашивать нечего - пол просто не рисуется (лучше пусто, чем залитый двор).
   */
  function fillFloor(T, grp, fl, elev, mats) {
    var cs = 0.2, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, i, j;
    fl.walls.forEach(function (w) { [w.a, w.b].forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }); });
    if (x1 <= x0 || z1 <= z0) return 0;
    x0 -= 1; z0 -= 1; x1 += 1; z1 += 1;
    var nx = Math.ceil((x1 - x0) / cs), nz = Math.ceil((z1 - z0) / cs);
    if (nx * nz > 160000) return 0;
    var big = new Uint8Array(nx * nz), tight = new Uint8Array(nx * nz);
    function stamp(arr, w, r) {
      var L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), st = Math.max(1, Math.ceil(L / (cs * 0.5))), k;
      for (k = 0; k <= st; k++) {
        var px = w.a[0] + (w.b[0] - w.a[0]) * k / st, pz = w.a[1] + (w.b[1] - w.a[1]) * k / st;
        var ia = Math.floor((px - r - x0) / cs), ib = Math.floor((px + r - x0) / cs), ja = Math.floor((pz - r - z0) / cs), jb = Math.floor((pz + r - z0) / cs);
        for (j = Math.max(0, ja); j <= Math.min(nz - 1, jb); j++) for (i = Math.max(0, ia); i <= Math.min(nx - 1, ib); i++) {
          var dx = x0 + (i + 0.5) * cs - px, dz = z0 + (j + 0.5) * cs - pz;
          if (dx * dx + dz * dz <= (r + cs * 0.5) * (r + cs * 0.5)) arr[j * nx + i] = 1;
        }
      }
    }
    fl.walls.forEach(function (w) { var t = Math.max(w.t, 0.2); stamp(big, w, t / 2 + 0.1); stamp(tight, w, t / 2); });
    // заливка снаружи
    var out = new Uint8Array(nx * nz), stack = [0];
    out[0] = 1;
    while (stack.length) {
      var q = stack.pop(), qi = q % nx, qj = (q - qi) / nx;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var ni = qi + d[0], nj = qj + d[1];
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) return;
        var n = nj * nx + ni;
        if (out[n] || big[n]) return;
        out[n] = 1; stack.push(n);
      });
    }
    // размеченные комнаты: пол у них свой
    var polys = fl.zones.filter(function (z) { return z.type !== 'cold' && z.pts && z.pts.length > 2; }).map(function (z) {
      var bx0 = 1e9, bz0 = 1e9, bx1 = -1e9, bz1 = -1e9;
      z.pts.forEach(function (p) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); bz0 = Math.min(bz0, p[1]); bz1 = Math.max(bz1, p[1]); });
      return { P: z.pts, b: [bx0, bz0, bx1, bz1] };
    });
    function inPoly(x, z, P) {
      var inn = false, a, b;
      for (a = 0, b = P.length - 1; a < P.length; b = a++)
        if ((P[a][1] > z) !== (P[b][1] > z) && x < (P[b][0] - P[a][0]) * (z - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) inn = !inn;
      return inn;
    }
    function zoned(x, z) {
      for (var k = 0; k < polys.length; k++) { var b = polys[k].b; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(x, z, polys[k].P)) return true; }
      return false;
    }
    var pos = [], cells = 0, inside = 0;
    for (j = 0; j < nz; j++) {
      var run = -1;
      for (i = 0; i <= nx; i++) {
        var ok = false;
        if (i < nx) {
          var n2 = j * nx + i;
          if (!out[n2]) inside++;
          ok = !out[n2] && !tight[n2] && !zoned(x0 + (i + 0.5) * cs, z0 + (j + 0.5) * cs);
        }
        if (ok && run < 0) run = i;
        else if (!ok && run >= 0) {
          var xa = x0 + run * cs, xb = x0 + i * cs, za = z0 + j * cs, zb = za + cs;
          pos.push(xa, 0, za, xa, 0, zb, xb, 0, zb, xa, 0, za, xb, 0, zb, xb, 0, za);   // обход против часовой при взгляде сверху: нормаль вверх
          cells += i - run; run = -1;
        }
      }
    }
    // заливка вытекла внутрь (контур не замкнут): внутренней части почти нет или она размером со весь лист - не рисуем
    if (!cells || inside > nx * nz * 0.92) return 0;
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    var nrm = []; for (i = 0; i < pos.length / 3; i++) nrm.push(0, 1, 0);
    g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
    var mesh = new T.Mesh(g, mats.rawfloor);
    mesh.position.y = elev + 0.012;   // тень стен на залитом полу не нужна: он выглядел темнее окружения
    grp.add(mesh);
    return cells;
  }

  /** Рамка проёма: левая и правая стойки, верх, низ (у окна) и перемычка. Всё в системе стены, поворот - по её оси. */
  function frameOf(T, grp, mats, w, ux, uy, rotY, mid, y0, width, ya, yb, th, mat, noBottom) {
    var parts = [[-width / 2 + th / 2, (ya + yb) / 2, th, yb - ya], [width / 2 - th / 2, (ya + yb) / 2, th, yb - ya], [0, yb - th / 2, width, th]];
    if (!noBottom) parts.push([0, ya + th / 2, width, th]);
    if (!noBottom && width > 1.1) parts.push([0, (ya + yb) / 2, 0.035, yb - ya]);
    parts.forEach(function (q) {
      var m = new T.Mesh(new T.BoxGeometry(q[2], q[3], w.t * 0.5), mat);
      m.position.set(w.a[0] + ux * (mid + q[0]), y0 + q[1], w.a[1] + uy * (mid + q[0]));
      m.rotation.y = rotY; m.castShadow = true; grp.add(m);
    });
  }

  /** Радиатор с секциями: верхняя и нижняя трубы и частые ребра. Возвращает группу с центром в середине прибора. */
  function radMesh(T, w, mats) {
    var g = new T.Group(), n = Math.max(4, Math.round(w / 0.08)), cw = w / n;
    for (var i = 0; i < n; i++) {
      var f = new T.Mesh(new T.BoxGeometry(cw * 0.78, 0.46, 0.07), mats.rad);
      f.position.set(-w / 2 + cw * (i + 0.5), 0, 0); f.castShadow = true; g.add(f);
    }
    [0.22, -0.22].forEach(function (yy) {
      var b = new T.Mesh(new T.BoxGeometry(w, 0.04, 0.08), mats.rad); b.position.set(0, yy, 0); g.add(b);
    });
    return g;
  }

  // ---------- мебель ----------
  // Условная, по названию комнаты, как интерьер на рекламе застройщика: мягкие цвета, ковры, подушки, лампы, растения.
  // Места выбирает PlanFit.layout (plan_fit.js): по контуру комнаты, мимо стен, перегородок, дверей и радиаторов.
  // Слой «Мебель» выключается в панели 3D.
  var FURN = [
    [/кухн.*гостин|гостин.*кухн|кухн.*столов|студи/i, 'kitliving'], [/гостин|зал/i, 'living'], [/кухн/i, 'kitchen'], [/спальн/i, 'bed'], [/детск/i, 'kids'], [/кабинет|рабоч/i, 'office'],
    [/прихож|холл|тамбур|коридор|вестибюл/i, 'hall'], [/гардероб|кладов/i, 'store'], [/с\/у|санузел|ванн|туалет|душ/i, 'wc']
  ];

  /** Сборка одного блока мебели в своей системе: u вдоль стены от середины, v от стены вглубь, y0 от пола. */
  /** Скруглённый параллелепипед w x h x d: вертикальные рёбра дугой, верх и низ с фаской. Геометрия кэшируется по размеру. */
  var rbCache = {};
  function rbGeo(T, w, h, d, rad) {
    var m = Math.min(w, h, d), r = rad != null ? rad : Math.min(0.045, m * 0.3);
    if (r < 0.006 || m < 0.03) return new T.BoxGeometry(w, h, d);
    var key = [w, h, d, r].map(function (x) { return Math.round(x * 1000); }).join('x');
    if (rbCache[key]) return rbCache[key];
    var b = Math.min(r * 0.5, h * 0.3, 0.035), rr = Math.min(r, w / 2 - b - 0.001, d / 2 - b - 0.001);
    if (rr < 0.004) { var bg = new T.BoxGeometry(w, h, d); rbCache[key] = bg; return bg; }
    var x0 = -(w / 2 - b), x1 = w / 2 - b, y0 = -(d / 2 - b), y1 = d / 2 - b, sh = new T.Shape();
    sh.moveTo(x0 + rr, y0); sh.lineTo(x1 - rr, y0); sh.quadraticCurveTo(x1, y0, x1, y0 + rr); sh.lineTo(x1, y1 - rr); sh.quadraticCurveTo(x1, y1, x1 - rr, y1);
    sh.lineTo(x0 + rr, y1); sh.quadraticCurveTo(x0, y1, x0, y1 - rr); sh.lineTo(x0, y0 + rr); sh.quadraticCurveTo(x0, y0, x0 + rr, y0);
    var gg = new T.ExtrudeGeometry(sh, { depth: Math.max(0.001, h - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4 });
    gg.rotateX(-Math.PI / 2); gg.computeBoundingBox();
    var bb = gg.boundingBox; gg.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2);
    rbCache[key] = gg; return gg;
  }

  function buildBlock(T, g, blk, elev, mats) {
    var sd = blk.sd, W = blk.w, D = blk.d, nm = blk.name;
    function put(m, u, v, y) {
      var tx = -sd.n[1], tz = sd.n[0];
      m.position.set(sd.c[0] + tx * u + sd.n[0] * v, elev + y, sd.c[1] + tz * u + sd.n[1] * v);
      m.rotation.y = Math.atan2(sd.n[0], sd.n[1]); g.add(m); return m;
    }
    function box(w, h, d, u, v, y0, mat, edge, rad) {
      var m = put(new T.Mesh(rbGeo(T, w, h, d, rad), mat || mats.furn), u, v, y0 + h / 2);
      m.castShadow = w * h * d > 0.02; m.receiveShadow = true;
      return m;   // мягкие скруглённые формы без контурных линий
    }
    function cyl(r, h, u, v, y0, mat, r2, sx) {
      var m = new T.Mesh(new T.CylinderGeometry(r2 == null ? r : r2, r, h, 20), mat || mats.furn);
      put(m, u, v, y0 + h / 2); m.castShadow = true; m.receiveShadow = true; return m;
    }
    function ball(r, u, v, y0, mat, sy) {
      var m = new T.Mesh(new T.SphereGeometry(r, 16, 12), mat);
      put(m, u, v, y0 + r * (sy || 1)); m.scale.y = sy || 1; m.castShadow = true; return m;
    }
    function leg(u, v, h, mat) { cyl(0.013, h, u, v, 0, mat || mats.dark, 0.01); }
    function plant(u, v, h) {                                  // фикус в белом кашпо: ствол и кроны листвы
      h = h || 1;
      cyl(0.15, 0.3, u, v, 0, mats.pot, 0.12);
      cyl(0.012, 0.5 * h, u, v, 0.3, mats.wood, 0.012);
      ball(0.2 * h, u, v, 0.55 * h, mats.plant, 1.15); ball(0.15 * h, u + 0.12, v - 0.05, 0.42 * h, mats.plant2, 1.1);
      ball(0.14 * h, u - 0.1, v + 0.07, 0.7 * h, mats.plant2, 1.1); ball(0.12 * h, u + 0.05, v + 0.1, 0.35 * h, mats.plant, 1.1);
    }
    function lamp(u, v, y0) {                                  // настольная лампа: латунное основание, тёплый плафон
      cyl(0.035, 0.03, u, v, y0, mats.brass); cyl(0.01, 0.2, u, v, y0 + 0.03, mats.brass); cyl(0.1, 0.15, u, v, y0 + 0.22, mats.lamp, 0.07);
    }
    function flamp(u, v) {                                     // торшер: тонкая латунная стойка, большой плафон
      cyl(0.11, 0.015, u, v, 0, mats.dark); cyl(0.008, 1.4, u, v, 0.015, mats.brass); cyl(0.17, 0.26, u, v, 1.4, mats.lamp, 0.13);
    }
    function rug(w, d, v, col, rad) { box(w, 0.014, d, 0, v, 0, col || mats.rug, false, rad == null ? 0.1 : rad); }
    function vase(u, v, y0, s) { cyl(0.045 * s, 0.2 * s, u, v, y0, mats.pot, 0.03 * s); cyl(0.004, 0.25 * s, u, v, y0 + 0.2 * s, mats.plant, 0.004); ball(0.05 * s, u, v, y0 + 0.42 * s, mats.plant2, 0.8); }
    function books(u, v, y0, n) { var k; for (k = 0; k < n; k++) box(0.03, 0.2 - (k % 2) * 0.03, 0.15, u + k * 0.034, v, y0, [mats.accent, mats.blue2, mats.linen, mats.sage][k % 4], false, 0.004); }
    var i, n;
    if (nm === 'bed' || nm === 'kbed') {
      var dbl = nm === 'bed', bw = dbl ? 1.6 : 0.9, bl = 2.0, acc = dbl ? mats.accent : mats.blue2, fab = dbl ? mats.sofa : mats.sage;
      if (dbl && W > bw + 0.9) rug(bw + 1.2, 1.7, 1.45, mats.rug, 0.3);
      box(bw + 0.25, 1.0, 0.1, 0, 0.05, 0, fab, false, 0.08);                          // мягкое изголовье во всю ширину
      box(bw + 0.03, 0.3, bl, 0, 0.1 + bl / 2, 0.06, mats.wood, false, 0.05);          // подиум-основание из дуба
      box(bw - 0.02, 0.22, bl - 0.06, 0, 0.1 + bl / 2, 0.36, mats.linen, false, 0.06); // матрас
      box(bw - 0.03, 0.05, bl * 0.62, 0, 0.1 + bl * 0.69, 0.57, fab, false, 0.03);    // покрывало
      box(bw - 0.02, 0.035, 0.38, 0, 0.1 + bl - 0.32, 0.6, acc, false, 0.015);        // плед в ногах
      n = dbl ? 2 : 1;
      for (i = 0; i < n; i++) box(dbl ? 0.62 : 0.5, 0.13, 0.38, n === 1 ? 0 : (i ? 0.4 : -0.4), 0.34, 0.58, mats.linen, false, 0.06);
      if (dbl) { box(0.5, 0.1, 0.2, 0, 0.62, 0.62, acc, false, 0.04); }
      if (dbl && W > bw + 0.9) [-1, 1].forEach(function (sg) {                       // подвесные тумбы с лампами
        var tu = sg * (bw / 2 + 0.38);
        box(0.42, 0.22, 0.38, tu, 0.25, 0.32, mats.wood, false, 0.03); box(0.4, 0.015, 0.36, tu, 0.25, 0.54, mats.top, false, 0);
        lamp(tu, 0.25, 0.55);
      });
    } else if (nm === 'wardrobe' || nm === 'hallw') {
      var wh = 2.2;
      box(W, 0.08, D - 0.04, 0, D / 2 - 0.02, 0, mats.dark, false, 0);                  // тёмный цоколь
      box(W, wh - 0.08, D, 0, D / 2, 0.08, mats.furn, false, 0.012);                    // корпус, матовые фасады
      n = Math.max(2, Math.round(W / 0.55));
      for (i = 1; i < n; i++) box(0.006, wh - 0.14, 0.004, -W / 2 + W * i / n, D + 0.001, 0.11, mats.dark, false, 0);   // стыки фасадов
      for (i = 0; i < n; i++) box(0.012, 0.5, 0.018, -W / 2 + W * (i + 0.5) / n + 0.18 * (i % 2 ? -1 : 1) * Math.min(1, W / n / 0.5), D + 0.012, 0.9, mats.brass, false, 0.004);   // латунные ручки
      if (nm === 'hallw') {
        var mw = Math.min(W - 0.2, 0.7);
        box(mw, 1.5, 0.014, W > 1.2 ? -W / 4 : 0, D + 0.008, 0.45, mats.mirror, false, 0.01);                           // зеркало в полный рост
        box(mw, 0.014, 0.014, W > 1.2 ? -W / 4 : 0, D + 0.011, 1.95, mats.brass, false, 0);
      }
    } else if (nm === 'sofa') {
      rug(W + 0.5 > 2.7 ? 2.7 : W + 0.4, 1.9, 1.35, mats.rug, 0.3);
      var sl = 0.14;
      [[-1, 0.1], [1, 0.1], [-1, 0.82], [1, 0.82]].forEach(function (p) { leg(p[0] * (W / 2 - 0.1), p[1], sl, mats.brass); });
      box(W, 0.26, 0.92, 0, 0.46, sl, mats.sofa, false, 0.1);                          // основание
      box(W, 0.46, 0.2, 0, 0.1, sl + 0.26, mats.sofa, false, 0.09);                    // низкая широкая спинка
      [-1, 1].forEach(function (sg) { box(0.14, 0.3, 0.92, sg * (W / 2 - 0.07), 0.46, sl + 0.26, mats.sofa, false, 0.06); });   // тонкие подлокотники
      var sw = (W - 0.28) / 2;
      for (i = 0; i < 2; i++) box(sw - 0.02, 0.15, 0.66, -sw / 2 - 0.01 + i * (sw + 0.02), 0.58, sl + 0.26, mats.linen2, false, 0.07);   // подушки сиденья
      for (i = 0; i < 2; i++) box(sw - 0.04, 0.34, 0.14, -sw / 2 - 0.01 + i * (sw + 0.02), 0.22, sl + 0.4, mats.linen2, false, 0.07);   // подушки спинки
      box(0.4, 0.4, 0.12, -W / 2 + 0.42, 0.44, sl + 0.41, mats.accent, false, 0.05); box(0.4, 0.4, 0.12, W / 2 - 0.42, 0.44, sl + 0.41, mats.sage, false, 0.05);   // декоративные подушки
      box(0.5, 0.025, 0.3, W / 4, 0.7, sl + 0.41, mats.navy, false, 0.012);          // плед на сиденье
      cyl(0.45, 0.03, 0, 1.6, 0.38, mats.wood, 0.45); cyl(0.42, 0.34, 0, 1.6, 0, mats.dark, 0.42).scale.set(0.2, 1, 0.2);   // большой круглый столик на ножке
      cyl(0.28, 0.025, 0.55, 1.78, 0.28, mats.top, 0.28); cyl(0.024, 0.28, 0.55, 1.78, 0, mats.brass, 0.024);              // малый столик рядом
      vase(0.0, 1.6, 0.41, 1.0);
      flamp(W / 2 + 0.28, 0.2);
    } else if (nm === 'tv') {
      box(W, 0.3, 0.38, 0, 0.2, 0.28, mats.wood, false, 0.025);                          // подвесная консоль из дуба
      box(W - 0.04, 0.02, 0.36, 0, 0.2, 0.58, mats.top, false, 0);
      var tw = Math.min(1.4, W - 0.3);
      box(tw, 0.8, 0.03, 0, 0.1, 0.92, mats.dark, false, 0.012);                         // тонкий телевизор на стене
      box(tw * 0.5, 0.05, 0.08, 0, 0.2, 0.6, mats.dark, false, 0.015);                  // саундбар
      if (W > 1.4) { vase(-W / 2 + 0.2, 0.2, 0.6, 1.0); books(W / 2 - 0.4, 0.2, 0.6, 5); }
      if (W > 1.9) plant(W / 2 + 0.05, 0.25, 1.0);
    } else if (nm === 'kitchen') {
      var fr = W >= 2.4 ? 0.65 : 0, x0 = -W / 2 + fr, cw = W - fr, cc = x0 + cw / 2;
      if (fr) {                                                                        // колонна: холодильник в тон шкафам
        box(0.62, 1.95, 0.64, -W / 2 + 0.33, 0.32, 0, mats.metal, false, 0.02); box(0.012, 0.6, 0.02, -W / 2 + 0.58, 0.66, 1.0, mats.dark, false, 0.005);
        box(0.62, 0.012, 0.64, -W / 2 + 0.33, 0.32, 0.98, mats.dark, false, 0);
      }
      box(cw, 0.08, 0.5, cc, 0.28, 0, mats.dark, false, 0);                              // цоколь
      box(cw, 0.78, 0.6, cc, 0.3, 0.08, mats.kit, false, 0.012);                        // нижние шкафы, матовые фасады
      box(cw + 0.01, 0.035, 0.64, cc, 0.32, 0.86, mats.top, false, 0.006);               // каменная столешница
      box(cw, 0.55, 0.018, cc, 0.01, 0.9, mats.top, false, 0);                           // фартук из камня
      n = Math.max(2, Math.round(cw / 0.6));
      for (i = 1; i < n; i++) box(0.006, 0.7, 0.004, x0 + cw * i / n, 0.602, 0.11, mats.dark, false, 0);
      box(0.6, 0.012, 0.5, cc - cw / 4, 0.32, 0.895, mats.dark, false, 0.01).receiveShadow = false;            // индукционная панель
      box(0.5, 0.012, 0.4, cc + cw / 4, 0.32, 0.893, mats.metal, false, 0.03); cyl(0.012, 0.24, cc + cw / 4, 0.1, 0.895, mats.brass);   // мойка и латунный смеситель
      if (blk.upper) {
        box(cw, 0.7, 0.34, cc, 0.17, 1.5, mats.furn, false, 0.012);                      // верхние шкафы
        for (i = 1; i < n; i++) box(0.006, 0.66, 0.004, x0 + cw * i / n, 0.342, 1.52, mats.dark, false, 0);
        box(0.6, 0.1, 0.4, cc - cw / 4, 0.22, 1.4, mats.dark, false, 0.02);              // плоская вытяжка
      }
    } else if (nm === 'dining') {
      rug(2.6, 2.1, D / 2, mats.rug, 0.4);
      box(1.5, 0.04, 0.85, 0, D / 2, 0.72, mats.wood, false, 0.07);                      // овальный дубовый стол
      [[-0.6, 0], [0.6, 0]].forEach(function (p) { box(0.08, 0.72, 0.7, p[0], D / 2, 0, mats.dark, false, 0.03); });     // ножки-опоры
      vase(0, D / 2, 0.76, 1.2);
      [-0.5, 0.5].forEach(function (uu) {
        [-0.62, 0.62].forEach(function (vv) {
          var sgn = vv > 0 ? 1 : -1;
          box(0.44, 0.06, 0.44, uu, D / 2 + vv, 0.42, mats.accent, false, 0.12);         // мягкое сиденье
          box(0.44, 0.34, 0.05, uu, D / 2 + vv + sgn * 0.2, 0.5, mats.accent, false, 0.1);   // спинка
          [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { leg(uu + q[0] * 0.18, D / 2 + vv + q[1] * 0.18, 0.42, mats.dark); });
        });
      });
    } else if (nm === 'desk2' || nm === 'desk') {
      var dw = Math.min(W, 1.5);
      box(dw, 0.035, 0.7, 0, 0.36, 0.73, mats.wood, false, 0.03);                         // столешница
      [-1, 1].forEach(function (sg) { box(0.04, 0.73, 0.6, sg * (dw / 2 - 0.05), 0.36, 0, mats.dark, false, 0.012); });
      box(0.8, 0.28, 0.5, dw / 2 - 0.45, 0.4, 0.2, mats.furn, false, 0.015);              // тумба
      box(0.56, 0.32, 0.02, -0.1, 0.12, 0.88, mats.dark, false, 0.008); box(0.04, 0.12, 0.04, -0.1, 0.12, 0.77, mats.metal, false, 0.01);   // монитор
      box(0.34, 0.012, 0.13, -0.1, 0.5, 0.765, mats.dark, false, 0.005); box(0.3, 0.012, 0.21, 0.35, 0.5, 0.765, mats.metal, false, 0.006);
      box(0.5, 0.08, 0.48, 0, 1.0, 0.45, mats.dark, false, 0.12); box(0.46, 0.5, 0.06, 0, 1.24, 0.5, mats.dark, false, 0.1); cyl(0.025, 0.4, 0, 1.0, 0.05, mats.metal);   // кресло
      box(0.46, 0.06, 0.06, 0, 1.0, 0.07, mats.dark, false, 0.02);
      lamp(-dw / 2 + 0.15, 0.2, 0.765);
    } else if (nm === 'shelf' || nm === 'shelves') {
      var sh = nm === 'shelf' ? 1.9 : 2.1, lv = nm === 'shelf' ? 5 : 6;
      box(0.025, sh, D, -W / 2 + 0.0125, D / 2, 0, mats.dark, false, 0.004); box(0.025, sh, D, W / 2 - 0.0125, D / 2, 0, mats.dark, false, 0.004);
      for (i = 0; i < lv; i++) box(W - 0.05, 0.03, D, 0, D / 2, 0.03 + i * (sh - 0.06) / (lv - 1), mats.wood, false, 0.006);
      for (i = 0; i < Math.min(lv - 1, 4); i++) {
        var bu = -W / 2 + 0.1 + (i % 2) * 0.1;
        books(bu, D / 2, 0.06 + i * (sh - 0.06) / (lv - 1), Math.max(2, Math.floor((W - 0.35) / 0.034 / 1.6)));
        if (i % 2 === 0 && W > 0.8) vase(W / 2 - 0.2, D / 2, 0.06 + i * (sh - 0.06) / (lv - 1), 0.7);
      }
    } else if (nm === 'bath') {
      box(1.7, 0.55, 0.75, 0, 0.375, 0, mats.white, false, 0.34);                         // отдельно стоящая овальная ванна
      box(1.52, 0.02, 0.58, 0, 0.375, 0.52, mats.glassTop, false, 0.27);                  // вода
      cyl(0.015, 0.34, -0.72, 0.1, 0.55, mats.brass); box(0.02, 0.02, 0.1, -0.72, 0.17, 0.82, mats.brass, false, 0.005);   // напольный смеситель
    } else if (nm === 'toilet') {
      box(0.4, 0.4, 0.18, 0, 0.12, 0.4, mats.white, false, 0.05); box(0.36, 0.38, 0.45, 0, 0.42, 0, mats.white, false, 0.16); box(0.38, 0.04, 0.42, 0, 0.42, 0.4, mats.white, false, 0.1);
      box(0.2, 0.012, 0.1, 0, 0.08, 0.63, mats.metal, false, 0.005);                      // кнопка смыва
    } else if (nm === 'sink') {
      box(W, 0.4, D, 0, D / 2, 0.45, mats.wood, false, 0.03);                             // подвесная тумба под дуб
      box(W - 0.04, 0.03, D, 0, D / 2, 0.85, mats.top, false, 0.012);
      cyl(0.16, 0.08, 0, D / 2, 0.88, mats.white, 0.16);                                  // накладная круглая раковина
      cyl(0.012, 0.22, 0, 0.08, 0.88, mats.brass);
      box(Math.min(W - 0.1, 0.8), 0.7, 0.02, 0, 0.012, 1.2, mats.mirror, false, 0.03);    // зеркало над раковиной
    } else if (nm === 'plant') plant(0, D / 2, 1.2);
    else if (nm === 'psofa') {                                                          // диван с плана: габариты и место как на плане
      var hs = 0.12;
      [[-1, 0.12], [1, 0.12], [-1, D - 0.12], [1, D - 0.12]].forEach(function (p) { leg(p[0] * (W / 2 - 0.1), p[1], hs, mats.brass); });
      var bk = Math.min(0.24, D * 0.28), ar = Math.min(0.16, W * 0.08);
      box(W, 0.28, D, 0, D / 2, hs, mats.sofa, false, 0.09);
      box(W, 0.46, bk, 0, bk / 2, hs + 0.28, mats.sofa, false, 0.09);
      [-1, 1].forEach(function (sg) { box(ar, 0.3, D, sg * (W / 2 - ar / 2), D / 2, hs + 0.28, mats.sofa, false, 0.07); });
      var ns = Math.max(1, Math.round((W - 2 * ar) / 0.75)), sw2 = (W - 2 * ar) / ns;
      for (i = 0; i < ns; i++) {
        box(sw2 - 0.02, 0.14, D - bk - 0.04, -W / 2 + ar + sw2 * (i + 0.5), bk + (D - bk) / 2, hs + 0.28, mats.linen2, false, 0.07);
        box(sw2 - 0.05, 0.34, 0.13, -W / 2 + ar + sw2 * (i + 0.5), bk + 0.07, hs + 0.42, mats.linen2, false, 0.07);
      }
      if (W > 1.6) { box(0.4, 0.38, 0.12, -W / 2 + ar + 0.3, bk + 0.2, hs + 0.42, mats.accent, false, 0.05); box(0.4, 0.38, 0.12, W / 2 - ar - 0.3, bk + 0.2, hs + 0.42, mats.sage, false, 0.05); }
    } else if (nm === 'pchair') {                                                       // стул/кресло лицом по n
      var cs = Math.min(W, D);
      box(cs, 0.06, cs, 0, D / 2, 0.42, mats.accent, false, 0.12);
      box(cs, 0.36, 0.05, 0, 0.04, 0.5, mats.accent, false, 0.1);
      [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(function (q) { leg(q[0] * (cs / 2 - 0.05), D / 2 + q[1] * (cs / 2 - 0.05), 0.42, mats.dark); });
    } else if (nm === 'proundtable') {                                                  // круглый стол диаметром W
      var rr = Math.min(W, D) / 2;
      cyl(rr, 0.04, 0, D / 2, 0.72, mats.wood, rr);
      cyl(0.07, 0.72, 0, D / 2, 0, mats.dark, 0.09);
      cyl(rr * 0.45, 0.02, 0, D / 2, 0.005, mats.dark, rr * 0.45);
      vase(0, D / 2, 0.76, 1.1);
    } else if (nm === 'ptable') {                                                       // стол или обеденный прямоугольный
      box(W, 0.04, D, 0, D / 2, 0.72, mats.wood, false, 0.04);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { leg(q[0] * (W / 2 - 0.07), D / 2 + q[1] * (D / 2 - 0.07), 0.72, mats.dark); });
      vase(0, D / 2, 0.76, 1.1);
    } else if (nm === 'pbed') {                                                         // кровать по габаритам плана
      var bq = Math.min(0.1, D * 0.06), dbl2 = Math.min(W, D) > 1.3;
      box(W + 0.1, 1.0, bq, 0, bq / 2, 0, mats.sofa, false, 0.08);
      box(W, 0.3, D - bq, 0, bq + (D - bq) / 2, 0.1, mats.wood, false, 0.05);
      box(W - 0.04, 0.22, D - bq - 0.06, 0, bq + (D - bq) / 2, 0.36, mats.linen, false, 0.06);
      box(W - 0.05, 0.05, (D - bq) * 0.62, 0, bq + (D - bq) * 0.68, 0.57, mats.sofa, false, 0.03);
      box(W - 0.04, 0.035, 0.36, 0, D - 0.28, 0.6, mats.accent, false, 0.015);
      if (dbl2) { box(0.62, 0.13, 0.38, -W / 4, bq + 0.3, 0.58, mats.linen, false, 0.06); box(0.62, 0.13, 0.38, W / 4, bq + 0.3, 0.58, mats.linen, false, 0.06); }
      else box(0.5, 0.13, 0.36, 0, bq + 0.3, 0.58, mats.linen, false, 0.06);
    } else if (nm === 'pcabinet') {                                                     // шкаф, комод или тумба: высота по глубине
      var ch = D < 0.45 ? 1.9 : (D < 0.6 ? 2.1 : 0.85);
      box(W, ch, D, 0, D / 2, 0.06, mats.furn, false, 0.012); box(W, 0.06, D - 0.04, 0, D / 2 - 0.02, 0, mats.dark, false, 0);
      var ncb = Math.max(2, Math.round(W / 0.55));
      for (i = 1; i < ncb; i++) box(0.006, ch - 0.06, 0.004, -W / 2 + W * i / ncb, D + 0.001, 0.09, mats.dark, false, 0);
      for (i = 0; i < ncb; i++) box(0.012, Math.min(0.4, ch * 0.3), 0.018, -W / 2 + W * (i + 0.5) / ncb + 0.15, D + 0.012, ch * 0.5, mats.brass, false, 0.004);
    }
  }

  /** Мебель, найденная на плане (PlanFurn): места, габариты и повороты - с плана, не выдуманные. Лицом - от ближайшей стены. */
  function planFurnish(T, grp, fl, z, elev, mats, items) {
    var KIND = { sofa: 'psofa', chair: 'pchair', roundtable: 'proundtable', table: 'ptable', bed: 'pbed', cabinet: 'pcabinet' };
    var g = new T.Group(), tables = items.filter(function (m) { return m.kind === 'table' || m.kind === 'roundtable'; });
    function dWall(p) { var best = 1e9; (fl.walls || []).forEach(function (w) { var dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - w.a[0]) * dx + (p[1] - w.a[1]) * dz) / l2)); best = Math.min(best, Math.hypot(p[0] - w.a[0] - dx * t, p[1] - w.a[1] - dz * t) - (w.t || 0.15) / 2); }); return best; }
    items.forEach(function (m) {
      var nm = KIND[m.kind]; if (!nm) return;
      var a = m.ang * Math.PI / 180, n = [-Math.sin(a), Math.cos(a)], hd = m.d / 2, A = [m.x + n[0] * hd, m.y + n[1] * hd], B = [m.x - n[0] * hd, m.y - n[1] * hd];
      if (m.kind === 'chair' && tables.length) {          // стул лицом к ближайшему столу
        var tb = tables.reduce(function (b, t) { return !b || Math.hypot(t.x - m.x, t.y - m.y) < Math.hypot(b.x - m.x, b.y - m.y) ? t : b; }, null);
        if ((tb.x - m.x) * n[0] + (tb.y - m.y) * n[1] < 0) n = [-n[0], -n[1]];
      } else if (dWall(A) < dWall(B)) n = [-n[0], -n[1]];     // ближе к стене - спинка у стены, лицом в комнату
      var sd = { c: [m.x - n[0] * hd, m.y - n[1] * hd], n: n, len: m.w };
      buildBlock(T, g, { sd: sd, w: m.w, d: m.d, name: nm }, elev, mats);
    });
    grp.add(g);
  }

  function furnish(T, grp, fl, z, elev, mats, hasFix) {
    var nm = z.name || '', kind = null, i;
    var own = (fl.furn || []).filter(function (m) { return G.PlanFit && G.PlanFit.inPoly([m.x, m.y], z.pts); });
    if (own.length) { planFurnish(T, grp, fl, z, elev, mats, own); return; }   // что есть на плане - то и рисуем, не сочиняем
    for (i = 0; i < FURN.length; i++) if (FURN[i][0].test(nm)) { kind = FURN[i][1]; break; }
    if (!kind || !G.PlanFit) return;
    var blocks = G.PlanFit.layout(kind, { pts: z.pts }, fl, hasFix);
    if (!blocks.length) return;
    var issues = G.PlanFit.checkBlocks(blocks, { pts: z.pts }, fl);
    if (issues.length) { (G.__p3dIssues = G.__p3dIssues || []).push(nm + ': ' + issues.join('; ')); console.warn('[plan_3d] расстановка «' + nm + '»:', issues); }
    var g = new T.Group(), ovr = (G.DATA.floors[fl.i] && G.DATA.floors[fl.i].furnOvr) || {}, PF = G.PlanFit;
    blocks.forEach(function (b, bi) {
      // каждый предмет в своей группе с началом в центре: так его можно двигать и поворачивать в режиме «Прогулка»
      var c = [0, 0], key = nm + '|' + b.name + '|' + bi, outer = new T.Group(), inner = new T.Group();
      b.rect.forEach(function (p) { c[0] += p[0] / 4; c[1] += p[1] / 4; });
      inner.position.set(-c[0], 0, -c[1]); outer.position.set(c[0], 0, c[1]); outer.add(inner);
      buildBlock(T, inner, b, elev, mats);
      var it = { key: key, name: b.name, tall: !!b.tall, fi: fl.i, zone: nm, rect0: b.rect, c: c, w: Math.hypot(b.rect[1][0] - b.rect[0][0], b.rect[1][1] - b.rect[0][1]),
        d: Math.hypot(b.rect[2][0] - b.rect[1][0], b.rect[2][1] - b.rect[1][1]), outer: outer, dx: 0, dz: 0, rot: 0, hide: false, elev: elev, rect: b.rect };
      var o = ovr[key];
      if (o) {   // сохранённое положение действует, только если и сейчас не упирается в стену или другой предмет
        var rc = o.hide ? b.rect : PF.moveRect(b.rect, o.dx || 0, o.dz || 0, o.rot || 0);
        var others = furnList.filter(function (q) { return q.fi === fl.i && !q.hide; }).map(function (q) { return q.rect; });
        if (o.hide || !PF.canPlace(rc, fl, others, fl.zones, !!b.tall)) { if (o.hide) it.hide = true; else (G.__p3dIssues = G.__p3dIssues || []).push('«' + b.name + '» стоит не там, где вы её оставили: на этом месте теперь стена или другой предмет'); }
        else { it.dx = o.dx || 0; it.dz = o.dz || 0; it.rot = o.rot || 0; it.rect = rc; }
      }
      outer.position.set(c[0] + it.dx, 0, c[1] + it.dz); outer.rotation.y = it.rot; outer.visible = !it.hide; outer.userData.furn = it;
      g.add(outer); furnList.push(it);
    });
    grp.add(g);
  }

  /** Крыльцо у наружной входной двери: площадка, ступень и козырёк на двух стойках. outer - расстояние от оси стены до её наружной грани. */
  function porchOf(T, grp, mats, w, ux, uy, rotY, sgn, outer, mid, y0, dw, top) {
    var odx = -uy * sgn, odz = ux * sgn, cxp = w.a[0] + ux * mid, czp = w.a[1] + uy * mid;
    mats.porch = mats.porch || new T.MeshStandardMaterial({ color: 0xcdd2d8, roughness: 0.95 });
    function blk(wid, hgt, dep, lat, dist, yc, mat) {
      var g = new T.BoxGeometry(wid, hgt, dep), m = new T.Mesh(g, mat);
      m.position.set(cxp + ux * lat + odx * dist, y0 + yc, czp + uy * lat + odz * dist); m.rotation.y = rotY; m.castShadow = true; grp.add(m);
      var ed = new T.LineSegments(new T.EdgesGeometry(g), mats.edge); ed.position.copy(m.position); ed.rotation.copy(m.rotation); grp.add(ed);
    }
    blk(dw + 0.7, 0.16, 1.1, 0, outer + 0.55, 0.08, mats.porch);                    // площадка
    blk(dw + 1.1, 0.08, 0.38, 0, outer + 1.1 + 0.19, 0.04, mats.porch);             // ступень
    var cy = top + 0.32, cw = dw + 0.8;
    blk(cw, 0.08, 1.3, 0, outer + 0.65, cy, mats.white);                             // козырёк
    [-1, 1].forEach(function (sg) { blk(0.08, cy - 0.16 - 0.04, 0.08, sg * (cw / 2 - 0.08), outer + 1.2, 0.16 + (cy - 0.2) / 2, mats.white); });   // стойки
  }

  /** Стена по кускам: между проёмами - на всю высоту, под окном и над проёмом - ниже и выше него. */
  function wallBoxes(T, grp, w, H, y0, mats, wx) {
    var dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy);
    if (L < 1e-6) return;
    var ux = dx / L, uy = dy / L, rotY = -Math.atan2(uy, ux);
    var mat = w.k === 'int' ? mats.int : mats.ext;
    if (w.matC) { mats['m' + w.matC] = mats['m' + w.matC] || new T.MeshStandardMaterial({ color: w.matC, roughness: 0.9 }); mat = mats['m' + w.matC]; }
    var stack = wallStack(w, wx && wx.layers), textured = stack.some(function (q) { return q.kind; }), multi = stack.length > 1;
    // наружу - от центра этажа: у наружной стены слои идут изнутри наружу
    var sgn = 1;
    if (wx && wx.cen) sgn = ((w.a[0] + w.b[0]) / 2 - wx.cen[0]) * (-uy) + ((w.a[1] + w.b[1]) / 2 - wx.cen[1]) * ux >= 0 ? 1 : -1;
    var lo = -w.ea + (multi && w.ea ? 0.002 : 0), hi = L + w.eb - (multi && w.eb ? 0.002 : 0);
    var outerD = -w.t / 2; stack.forEach(function (q) { outerD += q.t; });
    mats.frame.color.setHex(frameHex()); mats.door.color.setHex(frameId === 'white' ? 0xe9dcc8 : frameHex());
    function piece(s0, s1, ya, yb) {
      if (s1 - s0 < 0.005 || yb - ya < 0.005) return;
      var mid = (s0 + s1) / 2, acc = -w.t / 2;
      stack.forEach(function (q) {
        var m = q.kind ? texMat(T, mats, q.kind) : mat, d = q.kind ? TEX[q.kind] : null;
        var g = new T.BoxGeometry(s1 - s0, yb - ya, q.t);
        if (d) boxUV(g, s1 - s0, yb - ya, q.t, d.tw, d.th, s0 - lo, ya);
        var off = sgn * (acc + q.t / 2); acc += q.t;
        var mesh = new T.Mesh(g, m);
        mesh.position.set(w.a[0] + ux * mid - uy * off, y0 + (ya + yb) / 2, w.a[1] + uy * mid + ux * off);
        mesh.rotation.y = rotY;
        mesh.castShadow = true;      // тень стен ложится на основание; сами стены тень не принимают, иначе у проёмов шум из серых треугольников
        grp.add(mesh);
        var ed = new T.LineSegments(new T.EdgesGeometry(g), mats.edge);
        ed.position.copy(mesh.position); ed.rotation.copy(mesh.rotation);
        grp.add(ed);
        // срез: при разрезе по высоте торец слоя закрывается плоской крышкой цвета слоя - на виде сверху видно пирог стены
        if (wx && wx.caps && (textured || multi)) {
          var cm = new T.Mesh(new T.PlaneGeometry(s1 - s0, q.t), mats['cap_' + (q.kind || 'x')] = mats['cap_' + (q.kind || 'x')] || new T.MeshBasicMaterial({ color: q.kind ? TEX[q.kind].base : 0xcfd6e2, side: T.DoubleSide }));
          cm.rotation.order = 'YXZ'; cm.rotation.set(-Math.PI / 2, rotY, 0); cm.position.copy(mesh.position); cm.visible = false;
          cm.userData.ya = y0 + ya; cm.userData.yb = y0 + yb; cm.renderOrder = 1;
          grp.add(cm); wx.caps.push(cm);
        }
      });
    }
    var list = w.ops.slice().sort(function (p, q) { return p.o - q.o; }), cur = lo;
    list.forEach(function (o) {
      var s0 = Math.max(lo, o.o - o.w / 2), s1 = Math.min(hi, o.o + o.w / 2);
      piece(cur, s0, 0, H);
      var top = Math.min(H, o.sill + o.h);
      if (o.k === 'win') {
        piece(s0, s1, 0, Math.min(H, o.sill));            // под окном
        piece(s0, s1, top, H);                            // над окном
        // стеклопакет: столько стёкол, сколько в выбранном типе остекления, с дистанционной рамкой по краю
        var gz = glzSpec(glzNow()), gn = gz[3], gk = 'glz_' + gz[0], gstep = 0.016, gi2, gcx = w.a[0] + ux * (s0 + s1) / 2, gcz = w.a[1] + uy * (s0 + s1) / 2, gcy = y0 + (o.sill + top) / 2;
        mats[gk] = mats[gk] || new T.MeshStandardMaterial({ color: gn === 4 ? 0x86c9bd : gn === 1 ? 0xb4d6ee : 0x93c5fd, transparent: true, opacity: gn === 1 ? 0.3 : 0.22, roughness: 0.08, metalness: gn === 4 ? 0.3 : 0.05, depthWrite: false });
        // створка на петле у левого края проёма: в режиме «Прогулка» окно открывается
        var sash = new T.Group(); sash.position.set(w.a[0] + ux * s0, y0, w.a[1] + uy * s0); sash.rotation.y = rotY; grp.add(sash);
        doorList.push({ kind: 'win', piv: sash, rotY: rotY, w: w, o: o, s0: s0, s1: s1, ux: ux, uy: uy, y0: y0, open: 0, target: 0, maxA: 1.15 });
        var shw = s1 - s0;
        for (gi2 = 0; gi2 < gn; gi2++) {
          var gl = new T.Mesh(new T.BoxGeometry(s1 - s0 - 0.02, top - o.sill - 0.02, 0.005), mats[gk]);
          gl.position.set(shw / 2, gcy - y0, (gi2 - (gn - 1) / 2) * gstep); sash.add(gl);
        }
        if (gn > 1) {
          var gdep = (gn - 1) * gstep + 0.01, gw = s1 - s0 - 0.02, gh = top - o.sill - 0.02;
          [[0, gh / 2 - 0.007, gw, 0.014], [0, -gh / 2 + 0.007, gw, 0.014], [-gw / 2 + 0.007, 0, 0.014, gh], [gw / 2 - 0.007, 0, 0.014, gh]].forEach(function (q) {
            var sp = new T.Mesh(new T.BoxGeometry(q[2], q[3], gdep), mats.dark);
            sp.position.set(shw / 2 + q[0], gcy - y0 + q[1], 0); sash.add(sp);
          });
        }
        if (G.WeatherEnv) {   // гирлянда на окне с двух сторон (weather_env.js)
          var wxe = G.WeatherEnv.windowEnv({ T: T, w: s1 - s0, h: top - o.sill, t: w.t, sky: false, frost: false, precip: false, garland: ['in', 'out'], bulb: 0.024 });
          wxe.group.position.set(gcx, gcy, gcz); wxe.group.rotation.y = rotY; grp.add(wxe.group); wxEnvs.push(wxe);
        }
        // рама окна: четыре бруска и, у широких окон, средняя перемычка; подоконник выступает наружу
        frameOf(T, grp, mats, w, ux, uy, rotY, (s0 + s1) / 2, y0, s1 - s0, o.sill, top, 0.05, mats.frame);
        var sl = new T.Mesh(new T.BoxGeometry(s1 - s0 + 0.1, 0.03, w.t + 0.1), mats.frame);
        sl.position.set(w.a[0] + ux * (s0 + s1) / 2, y0 + o.sill - 0.015, w.a[1] + uy * (s0 + s1) / 2); sl.rotation.y = rotY; sl.castShadow = true; grp.add(sl);
      } else {
        piece(s0, s1, top, H);                            // над дверью
        var dwid = s1 - s0 - 0.08, leaf = new T.Mesh(new T.BoxGeometry(dwid, top - 0.04, 0.05), mats.door), piv = null;
        leaf.castShadow = true;
        if (o.k === 'gate') {
          leaf.position.set(w.a[0] + ux * (s0 + s1) / 2, y0 + top / 2 - 0.02, w.a[1] + uy * (s0 + s1) / 2);
          leaf.rotation.y = rotY; grp.add(leaf);
        } else {   // полотно на петле у края проёма: в режиме «Прогулка» открывается
          piv = new T.Group(); piv.position.set(w.a[0] + ux * (s0 + 0.04), y0, w.a[1] + uy * (s0 + 0.04)); piv.rotation.y = rotY;
          leaf.position.set(dwid / 2, top / 2 - 0.02, 0); piv.add(leaf); grp.add(piv);
          doorList.push({ kind: 'door', piv: piv, rotY: rotY, w: w, o: o, s0: s0, s1: s1, ux: ux, uy: uy, y0: y0, open: 0, target: 0, maxA: 1.75 });
        }
        frameOf(T, grp, mats, w, ux, uy, rotY, (s0 + s1) / 2, y0, s1 - s0, 0, top, 0.04, mats.frame, true);
        if (o.k === 'door' && w.k !== 'int' && porchMode !== '0' && (porchMode === 'a' || (wx && wx.mainDoor === o)) && y0 < 0.1 && wx && wx.cen) porchOf(T, grp, mats, w, ux, uy, rotY, sgn, outerD, (s0 + s1) / 2, y0, s1 - s0, top);
        if (o.k === 'gate') {   // секционные ворота: горизонтальные швы между панелями, без ручки
          var np = Math.max(3, Math.round(top / 0.5)), gi;
          for (gi = 1; gi < np; gi++) {
            var gs = new T.Mesh(new T.BoxGeometry(s1 - s0 - 0.08, 0.014, 0.058), mats.dark);
            gs.position.set(w.a[0] + ux * (s0 + s1) / 2, y0 + top * gi / np - 0.02, w.a[1] + uy * (s0 + s1) / 2); gs.rotation.y = rotY; grp.add(gs);
          }
        } else {
        var hd = new T.Mesh(new T.BoxGeometry(0.12, 0.03, 0.09), mats.metal);
        if (piv) { hd.position.set(s1 - 0.15 - (s0 + 0.04), 1.0, 0); piv.add(hd); }
        else { hd.position.set(w.a[0] + ux * ((s0 + s1) / 2 + (s1 - s0) / 2 - 0.15), y0 + 1.0, w.a[1] + uy * ((s0 + s1) / 2 + (s1 - s0) / 2 - 0.15)); hd.rotation.y = rotY; grp.add(hd); }
        }
      }
      cur = Math.max(cur, s1);
    });
    piece(cur, hi, 0, H);
  }

  // ── крыша: тип, поворот конька, уклон и материал; выбор помнится в браузере ──
  var ROOF_TYPES = [['gable', 'Двускатная'], ['hip', 'Вальмовая'], ['shed', 'Односкатная'], ['flat', 'Плоская']];
  var ROOF_KINDS = ['roof', 'rf_red', 'rf_brown', 'rf_green', 'rf_soft'];
  var roofSet = (function () {
    var o = null; try { o = JSON.parse(localStorage.getItem('p3d_roof')); } catch (e) { }
    o = o && typeof o === 'object' ? o : {};
    return { t: ROOF_TYPES.some(function (q) { return q[0] === o.t; }) ? o.t : 'gable', rot: (o.rot | 0) & 3, a: Math.max(10, Math.min(45, (o.a | 0) || 30)), m: ROOF_KINDS.indexOf(o.m) >= 0 ? o.m : 'roof', ch: !!o.ch, dw: !!o.dw, oh: isFinite(o.oh) && o.oh !== null ? Math.max(0, Math.min(1, +o.oh)) : 0.45, ph: isFinite(o.ph) && o.ph !== null ? Math.max(0, Math.min(1.2, +o.ph)) : 0.34 };
  })();
  function roofSave() { try { localStorage.setItem('p3d_roof', JSON.stringify(roofSet)); } catch (e) { } }
  /** Крышу выбирали (тип, цвет, уклон в блоке «Стены, окна и крыша»): до этого слой «Крыша» выключен - дом без крыши,
   *  которой никто не задавал, и без её тени. */
  function roofChosen() { try { return !!localStorage.getItem('p3d_roof'); } catch (e) { return false; } }

  /**
   * Крыша по габариту верхнего этажа: двускатная, вальмовая, односкатная или плоская; конёк (скат) поворачивается, уклон и цвет выбираются.
   * Скаты - плоские грани с плиткой в реальном размере, конёк и рёбра закрыты планками, по карнизам белые доски, фронтоны из материала стен.
   */
  function buildRoof(T, grp, mats, bx, top, wallKind) {
    var wd = bx.x1 - bx.x0, dp = bx.z1 - bx.z0;
    if (wd < 3 || dp < 3) return;
    var wallTop = top; top += 0.04;   // кровля чуть выше верха стен: иначе линии стен z-борятся с её гранью
    var rs = roofSet, oh = rs.oh, cx = (bx.x0 + bx.x1) / 2, cz = (bx.z0 + bx.z1) / 2, rm = texMat(T, mats, rs.m), rt = TEX[rs.m];
    var cap = mats['rcap_' + rs.m] = mats['rcap_' + rs.m] || new T.MeshStandardMaterial({ color: new T.Color(rt.base).multiplyScalar(0.78), roughness: 0.7 });
    var wm = wallKind ? texMat(T, mats, wallKind) : (mats.extD = mats.extD || new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: T.DoubleSide })), gk = wallKind ? TEX[wallKind] : null;
    // плоская грань: плитка идёт вдоль карниза и вверх по скату; контур - как у стен
    function face(pts, mat, tw, th, edges) {
      var P = pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }), n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).normalize();
      var e2 = new T.Vector3(0, 1, 0).sub(n.clone().multiplyScalar(n.y));
      if (e2.length() < 1e-4) e2.set(0, 0, 1);
      e2.normalize();
      var e1 = e2.clone().cross(n).normalize(), pos = [], uv = [], idx = [], i;
      P.forEach(function (p) { pos.push(p.x, p.y, p.z); var d = p.clone().sub(P[0]); uv.push(d.dot(e1) / tw, d.dot(e2) / th); });
      for (i = 1; i < P.length - 1; i++) idx.push(0, i, i + 1);
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      var m = new T.Mesh(g, mat); m.castShadow = true; grp.add(m);
      if (edges !== false) { var ed = new T.LineSegments(new T.EdgesGeometry(g), mats.edge); grp.add(ed); }
    }
    function bar(a, b, w, h, mat) {   // планка от точки a до точки b сечением w x h
      var A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), L = d.length();
      if (L < 0.05) return;
      var m = new T.Mesh(new T.BoxGeometry(w, h, L), mat); m.position.copy(A.clone().add(B).multiplyScalar(0.5));
      m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), d.normalize()); m.castShadow = true; grp.add(m);
    }
    function gableFill(pts) { face(pts, wm, gk ? gk.tw : 1, gk ? gk.th : 1, false); }
    var ta = Math.tan(rs.a * Math.PI / 180), W = mats.white, th0 = Math.atan(ta);
    // труба: кирпичный короб с оголовком, выше конька не менее чем на 0,6 м
    function chimney(x, z, yBase, yTop) {
      mats.chim = mats.chim || new T.MeshStandardMaterial({ color: 0xcdb8a4, roughness: 0.95 });
      mats.chimCap = mats.chimCap || new T.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.6 });
      mats.chimHole = mats.chimHole || new T.MeshStandardMaterial({ color: 0x3b3f46, roughness: 1 });
      var h = yTop - yBase, g = new T.BoxGeometry(0.55, h, 0.55), m = new T.Mesh(g, mats.chim);
      m.position.set(x, yBase + h / 2, z); m.castShadow = true; grp.add(m);
      var ed = new T.LineSegments(new T.EdgesGeometry(g), mats.edge); ed.position.copy(m.position); grp.add(ed);
      var cp = new T.Mesh(new T.BoxGeometry(0.75, 0.07, 0.75), mats.chimCap); cp.position.set(x, yTop + 0.035, z); cp.castShadow = true; grp.add(cp);
      var ho = new T.Mesh(new T.BoxGeometry(0.4, 0.02, 0.4), mats.chimHole); ho.position.set(x, yTop + 0.075, z); grp.add(ho);
    }
    // мансардное окно в плоскости ската: рама цвета окон дома и стекло; ry - куда смотрит нижний край
    function skylight(x, y, z, ry) {
      var g = new T.Group(); g.rotation.order = 'YXZ'; g.rotation.y = ry; g.rotation.x = th0; g.position.set(x, y, z);
      var fr = new T.Mesh(new T.BoxGeometry(0.95, 0.07, 1.3), mats.frame); fr.castShadow = true; g.add(fr);
      var gl = new T.Mesh(new T.BoxGeometry(0.78, 0.02, 1.13), mats.glass); gl.position.y = 0.045; g.add(gl);
      grp.add(g);
    }
    // труба и мансардные окна на скатах двускатной и вальмовой крыши (half - половина длины конька)
    function roofExtras(P, hr, ca, cc, A, B, alongX, half) {
      if (rs.ch) { var d = B / 2 * 0.3, q = P(ca + half * 0.55, 0, cc - d); chimney(q[0], q[2], hr - d * ta - 0.3, hr + 0.65); }
      if (rs.dw && B >= 5) {
        var dd = B / 4, ry = function (sg) { return alongX ? (sg > 0 ? 0 : Math.PI) : (sg > 0 ? Math.PI / 2 : -Math.PI / 2); };
        var xs = half >= 2.4 ? [-half * 0.5, half * 0.5] : [0];
        xs.forEach(function (o) { var q = P(ca + o, 0, cc + dd); skylight(q[0], hr - dd * ta + 0.045, q[2], ry(1)); });
      }
    }
    if (rs.t === 'gable' || rs.t === 'hip') {
      var alongX = (wd >= dp) !== ((rs.rot & 1) === 1), A = alongX ? wd : dp, B = alongX ? dp : wd, ca = alongX ? cx : cz, cc = alongX ? cz : cx;
      var P = function (a, y, c) { return alongX ? [a, y, c] : [c, y, a]; };
      var hr = top + B / 2 * ta, he = top - oh * ta, s = B / 2 + oh, a0 = ca - A / 2 - oh, a1 = ca + A / 2 + oh;
      if (rs.t === 'gable') {
        [-1, 1].forEach(function (sg) {
          face([P(a0, he, cc + sg * s), P(a1, he, cc + sg * s), P(a1, hr, cc), P(a0, hr, cc)], rm, rt.tw, rt.th);
          bar(P(a0, he - 0.05, cc + sg * s), P(a1, he - 0.05, cc + sg * s), 0.04, 0.16, W);          // карнизная доска
          [a0, a1].forEach(function (e) { bar(P(e, he - 0.04, cc + sg * s), P(e, hr, cc), 0.04, 0.14, W); });   // ветровые доски по краю фронтона
        });
        bar(P(a0, hr + 0.04, cc), P(a1, hr + 0.04, cc), 0.2, 0.12, cap);                                // коньковая планка
        [ca - A / 2, ca + A / 2].forEach(function (e) { gableFill([P(e, wallTop, cc - B / 2), P(e, wallTop, cc + B / 2), P(e, hr, cc)]); });
        roofExtras(P, hr, ca, cc, A, B, alongX, A / 2);
      } else {
        var r = Math.max(0, (A - B) / 2), r0 = ca - r, r1 = ca + r;
        [-1, 1].forEach(function (sg) {
          face([P(a0, he, cc + sg * s), P(a1, he, cc + sg * s), P(r1, hr, cc), P(r0, hr, cc)], rm, rt.tw, rt.th);
          bar(P(a0, he - 0.05, cc + sg * s), P(a1, he - 0.05, cc + sg * s), 0.04, 0.16, W);
        });
        [-1, 1].forEach(function (eg) {
          var ea = eg < 0 ? a0 : a1, rr = eg < 0 ? r0 : r1;
          face([P(ea, he, cc - s), P(ea, he, cc + s), P(rr, hr, cc)], rm, rt.tw, rt.th);
          bar(P(ea, he - 0.05, cc - s), P(ea, he - 0.05, cc + s), 0.04, 0.16, W);
          [-1, 1].forEach(function (sg) { bar(P(ea, he, cc + sg * s), P(rr, hr, cc), 0.16, 0.12, cap); });   // рёбра вальмы
        });
        bar(P(r0, hr + 0.04, cc), P(r1, hr + 0.04, cc), 0.2, 0.12, cap);
        roofExtras(P, hr, ca, cc, A, B, alongX, Math.max(r, 0.6));
      }
    } else if (rs.t === 'shed') {
      var dir = rs.rot & 3, D = (dir & 1) ? wd : dp, Lat = (dir & 1) ? dp : wd, ts = Math.min(ta, 3 / D);
      var Wxz = function (u, ss) { return dir === 0 ? [bx.x0 + u, bx.z0 + ss] : dir === 1 ? [bx.x0 + ss, bx.z0 + u] : dir === 2 ? [bx.x0 + u, bx.z1 - ss] : [bx.x1 - ss, bx.z0 + u]; };
      var P3 = function (u, ss, y) { var q = Wxz(u, ss); return [q[0], y, q[1]]; };
      var hh = function (ss) { return top + (D - ss) * ts; };
      face([P3(-oh, -oh, hh(-oh)), P3(Lat + oh, -oh, hh(-oh)), P3(Lat + oh, D + oh, hh(D + oh)), P3(-oh, D + oh, hh(D + oh))], rm, rt.tw, rt.th);
      bar(P3(-oh, D + oh, hh(D + oh) - 0.05), P3(Lat + oh, D + oh, hh(D + oh) - 0.05), 0.04, 0.16, W);     // низкий карниз
      bar(P3(-oh, -oh, hh(-oh) - 0.05), P3(Lat + oh, -oh, hh(-oh) - 0.05), 0.04, 0.16, W);                  // верхний торец
      [-oh, Lat + oh].forEach(function (u) { bar(P3(u, -oh, hh(-oh) - 0.04), P3(u, D + oh, hh(D + oh) - 0.04), 0.04, 0.14, W); });
      [0, Lat].forEach(function (u) { gableFill([P3(u, 0, wallTop), P3(u, D, wallTop), P3(u, 0, hh(0))]); });
      if (rs.ch) { var qs = P3(Lat * 0.7, D * 0.4, 0); chimney(qs[0], qs[2], hh(D * 0.4) - 0.3, hh(0) + 0.65); }
    } else {   // плоская: плита с парапетом
      var sg2 = new T.BoxGeometry(wd + 2 * oh, 0.22, dp + 2 * oh);
      var fm = mats.rflat = mats.rflat || new T.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.95 });   // плоская кровля - ровная мембрана, не плитка
      var sm = new T.Mesh(sg2, fm); sm.position.set(cx, top + 0.11, cz); sm.castShadow = true; grp.add(sm);
      var x0 = bx.x0 - oh + 0.06, x1 = bx.x1 + oh - 0.06, z0 = bx.z0 - oh + 0.06, z1 = bx.z1 + oh - 0.06, ph = rs.ph, py = top + 0.22 + ph / 2;
      if (ph > 0.02) {   // парапет по периметру плиты; высота и вынос плиты - из настроек
        bar([x0 - 0.06, py, z0], [x1 + 0.06, py, z0], 0.12, ph, W); bar([x0 - 0.06, py, z1], [x1 + 0.06, py, z1], 0.12, ph, W);
        bar([x0, py, z0], [x0, py, z1], 0.12, ph, W); bar([x1, py, z0], [x1, py, z1], 0.12, ph, W);
      }
      if (rs.ch) chimney(bx.x1 - 1.1, bx.z0 + 1.1, top + 0.15, Math.max(top + 1.2, top + 0.22 + ph + 0.6));
    }
  }
  function roofBlock() {
    var rs = roofSet, h = '<div class="pw-sub">Крыша</div><div class="pw-chips">' + ROOF_TYPES.map(function (q) { return '<button type="button" data-rt="' + q[0] + '"' + (rs.t === q[0] ? ' class="on"' : '') + '>' + q[1] + '</button>'; }).join('') + '</div>';
    if (rs.t !== 'flat') {
      h += '<div class="pw-chips"><button type="button" data-rrot="1">\u27f3 ' + (rs.t === 'shed' ? 'Повернуть скат' : 'Повернуть конёк') + '</button></div>';
      h += '<label class="pw-ang">Уклон <input type="range" min="10" max="45" step="1" value="' + rs.a + '" data-ra="1"> <b>' + rs.a + '\u00b0</b></label>';
    }
    h += '<label class="pw-ang">Вынос карниза <input type="range" min="0" max="1" step="0.05" value="' + rs.oh + '" data-rs="oh"> <b>' + Math.round(rs.oh * 100) + ' см</b></label>';
    if (rs.t === 'flat') h += '<label class="pw-ang">Парапет <input type="range" min="0" max="1.2" step="0.05" value="' + rs.ph + '" data-rs="ph"> <b>' + Math.round(rs.ph * 100) + ' см</b></label>';
    h += '<div class="pw-chips"><button type="button" data-rx="ch"' + (rs.ch ? ' class="on"' : '') + '>Труба</button>' +
      (rs.t === 'gable' || rs.t === 'hip' ? '<button type="button" data-rx="dw"' + (rs.dw ? ' class="on"' : '') + '>Мансардные окна</button>' : '') + '</div>';
    h += '<div class="pw-sw">' + ROOF_KINDS.map(function (k) {
      return '<button type="button" data-rm="' + k + '"' + (k === rs.m ? ' class="on"' : '') + ' title="' + TEX[k].name + '"><i style="background:#' + ('000000' + TEX[k].base.toString(16)).slice(-6) + '"></i></button>';
    }).join('') + '</div>';
    return h;
  }
  function roofRebuild() {
    if (!S || !S.roofNow) return;
    var eng = S.eng; if (eng) engToggle(false);
    S.roofNow();
    if (eng) engToggle(true);
  }
  function roofClick(b) {
    if (b.hasAttribute('data-rt')) roofSet.t = b.getAttribute('data-rt');
    else if (b.hasAttribute('data-rrot')) roofSet.rot = (roofSet.rot + 1) & 3;
    else if (b.hasAttribute('data-rm')) roofSet.m = b.getAttribute('data-rm');
    else if (b.hasAttribute('data-rx')) { var kx = b.getAttribute('data-rx'); roofSet[kx] = !roofSet[kx]; }
    roofSave(); roofRebuild(); wallsRender();
    // выбрали крышу - показываем её: слой «Крыша» включается, разрез снимается (под разрезом крыши не видно)
    var rc = panel && panel.querySelector('input[data-l="roof"]'); if (rc) rc.checked = true;
    if (S && S.cutV != null && S.cutV < S.totalH + 0.4) cutToggle(false); else if (S) cutShadows(null);
  }

  function build(m, data) {
    var T = m.T;
    G.__p3dIssues = []; doorList = []; furnList = []; radList = []; wxEnvs = []; wxRain = null; wxKey = '';
    box.innerHTML = '';
    var W = box.clientWidth || 800, Hh = box.clientHeight || 520;
    var r = new T.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(W, Hh);
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    r.localClippingEnabled = true;
    box.appendChild(r.domElement);
    var scene = new T.Scene();
    scene.background = null;                   // фон - градиент самой рамки (CSS), холст прозрачный
    r.setClearColor(0xffffff, 0);
    var cam = new T.OrthographicCamera(-10, 10, 10, -10, -200, 600);
    wxHemi = new T.HemisphereLight(0xffffff, 0xeef3fb, 1.3); scene.add(wxHemi); wxAmb = new T.AmbientLight(0xffffff, 0.45); scene.add(wxAmb);
    var sun = new T.DirectionalLight(0xffffff, 0.6); sun.castShadow = true; wxSun = sun;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
    scene.add(sun); scene.add(sun.target);
    var group = new T.Group(); scene.add(group);

    var mk = function (c, o) { return new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.9 }, o || {})); };
    var mats = {
      ext: mk(0xffffff), int: mk(0xf3f6fb),
      glass: mk(0x93c5fd, { transparent: true, opacity: 0.34, roughness: 0.1, depthWrite: false }),
      door: mk(0xe9dcc8, { roughness: 0.7 }), frame: mk(0xffffff, { roughness: 0.6 }), metal: mk(0x94a3b8, { roughness: 0.35, metalness: 0.5 }),
      slab: mk(0xe3e9f3), rad: mk(0xffffff, { roughness: 0.5 }),
      rug: mk(0xd9d2c6), plant: mk(0x6fa886, { roughness: 0.8 }), pot: mk(0xf3efe8), accent: mk(0xd99580), blue2: mk(0x8ca7b8),
      lamp: mk(0xfff1c2, { emissive: 0xffe9a8, emissiveIntensity: 0.25 }), mirror: mk(0xdbeafe, { roughness: 0.12, metalness: 0.55 }),
      edge: new T.LineBasicMaterial({ color: LINE, transparent: true, opacity: 0.85 }),
      fedge: new T.LineBasicMaterial({ color: 0xa9b8cf, transparent: true, opacity: 0.7 }),
      furn: mk(0xf2eee8, { roughness: 0.6 }), wood: mk(0xd8b88c, { roughness: 0.7 }), sofa: mk(0xbfb8ac, { roughness: 0.95 }), linen: mk(0xf8f5ef, { roughness: 0.95 }), top: mk(0xe8e4dc, { roughness: 0.35 }), dark: mk(0x2f3640, { roughness: 0.45 }),
      brass: mk(0xc9a45c, { roughness: 0.3, metalness: 0.7 }), plant2: mk(0x4f8f6b, { roughness: 0.8 }), sage: mk(0x9db5a3, { roughness: 0.95 }), navy: mk(0x4a5d78, { roughness: 0.95 }),
      linen2: mk(0xd9d3c7, { roughness: 0.95 }), kit: mk(0x4b5560, { roughness: 0.5 }),
      rawfloor: mk(0xf8faff, { side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
      glassTop: mk(0xbfdbfe, { transparent: true, opacity: 0.7 }), white: mk(0xffffff, { roughness: 0.4 }),
      hi: new T.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.13, depthWrite: false, side: T.DoubleSide })
    };

    // этаж с лежаком канализации и этаж коллекторов воды: от них вертикали уходят вверх, на этажи выше
    var elevBy = {}, sewF = -1, wCollF = -1;
    G.DATA.floors.forEach(function (f, i) { if (sewF < 0 && (f.smain || []).length) sewF = i; });
    try { var wc0 = G.DATA.floors[0].water && G.DATA.floors[0].water.coll; if (wc0) wCollF = wc0.fl | 0; } catch (e) { }
    var wlayers = houseLayers(), caps = [], topKind = null, topBox = null, wallJobs = [], extArea = 0, extT = [], winArea = 0;
    var floors = [], elev = 0, minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9, totalH = 0, lg = {};
    LAYERS.forEach(function (l) { lg[l[0]] = []; });
    data.forEach(function (fl) {
      if (!fl.walls.length && !fl.zones.length) { elev += fl.h + 0.2; return; }
      var g = new T.Group(), gl = {}; g.name = 'floor' + fl.i;
      LAYERS.forEach(function (l) { gl[l[0]] = new T.Group(); g.add(gl[l[0]]); lg[l[0]].push(gl[l[0]]); });
      var ly = layersOf(fl.i), pm = fl.ppm; elevBy[fl.i] = elev;
      // полы комнат
      fl.zones.forEach(function (z) {
        if (z.type === 'cold') return;
        var sh = new T.Shape();
        z.pts.forEach(function (p, i) { if (i) sh.lineTo(p[0], p[1]); else sh.moveTo(p[0], p[1]); });
        var gm = new T.ShapeGeometry(sh);
        var mesh = new T.Mesh(gm, new T.MeshStandardMaterial({ color: COLORS[z.type] || COLORS.room, side: T.DoubleSide, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
        mesh.rotation.x = Math.PI / 2; mesh.position.y = elev + 0.02; mesh.receiveShadow = true;
        gl.floor.add(mesh);
        // ключевое помещение (котельная) - голубой полупрозрачный объём с контуром, как выделение на иллюстрациях
        if (z.type === 'boiler') {
          var hs = new T.Shape(); z.pts.forEach(function (p, i) { if (i) hs.lineTo(p[0], p[1]); else hs.moveTo(p[0], p[1]); });
          var hg = new T.ExtrudeGeometry(hs, { depth: fl.h * 0.98, bevelEnabled: false });
          var hm = new T.Mesh(hg, mats.hi); hm.rotation.x = Math.PI / 2; hm.position.y = elev + fl.h * 0.98; hm.renderOrder = 2; gl.floor.add(hm);
          var he = new T.LineSegments(new T.EdgesGeometry(hg), new T.LineBasicMaterial({ color: BLUE })); he.rotation.copy(hm.rotation); he.position.copy(hm.position); gl.floor.add(he);
        }
        if (z.name) {
          var sp = label(T, z.name, (Math.round(polyArea(z.pts) * 10) / 10 + '').replace('.', ',') + ' м²');
          var c = z.seed || z.pts[0];
          sp.position.set(c[0], elev + 1.0, c[1]); sp.userData.lblEl = elev; gl.floor.add(sp);
        }
      });
      // мебель по названиям комнат; у санузла без приборов из плана - условные ванна, унитаз, раковина
      var seenFurn = {}, hasFixIn = function (z) {
        var bb = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
        z.pts.forEach(function (p) { bb.x0 = Math.min(bb.x0, p[0]); bb.x1 = Math.max(bb.x1, p[0]); bb.z0 = Math.min(bb.z0, p[1]); bb.z1 = Math.max(bb.z1, p[1]); });
        return (ly.fix || []).some(function (q) { return q.t !== 'riser' && q.x / pm >= bb.x0 && q.x / pm <= bb.x1 && q.y / pm >= bb.z0 && q.y / pm <= bb.z1; });
      };
      fl.zones.forEach(function (z) {
        if (z.type === 'cold' || (!z.name && !(fl.furn || []).length)) return;
        var kz = JSON.stringify(z.pts); if (seenFurn[kz]) return; seenFurn[kz] = 1;
        try { furnish(T, gl.furn, fl, z, elev, mats, hasFixIn(z)); } catch (e) { console.warn('[plan_3d] мебель:', e); }
      });
      try { fillFloor(T, gl.floor, fl, elev, mats); } catch (e) { console.warn('[plan_3d] пол под неразмеченными комнатами:', e); }
      var wcen = [0, 0], wcn = 0;
      fl.walls.forEach(function (w) { wcen[0] += w.a[0] + w.b[0]; wcen[1] += w.a[1] + w.b[1]; wcn += 2; });
      wcen = [wcen[0] / (wcn || 1), wcen[1] / (wcn || 1)];
      fl.walls.forEach(function (w) {
        [w.a, w.b].forEach(function (p) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); });
        if (w.k !== 'int') {   // для подсказки о теплопотерях: площадь наружных стен без проёмов и их толщина на плане
          var wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), wo = 0; (w.ops || []).forEach(function (o) { wo += o.w * o.h; });
          extArea += Math.max(0, wl * fl.h - wo); extT.push(w.t);
          (w.ops || []).forEach(function (o) { if (o.k === 'win') winArea += o.w * o.h; });
        }
      });
      // стены (и плита перекрытия) собираются заново, когда монтажник меняет слои в панели: см. rebuildWalls
      var fillWalls = (function (fl, gl, elev, wcen) { return function () {
        while (gl.walls.children.length) { var od = gl.walls.children[gl.walls.children.length - 1]; gl.walls.remove(od); if (od.geometry) od.geometry.dispose(); }
        for (var ci = caps.length - 1; ci >= 0; ci--) if (!caps[ci].parent) caps.splice(ci, 1);
        // перекрытие под этажом выше первого: плита по габариту его стен
        if (elev > 0 && fl.walls.length) {
          var bx0 = 1e9, bz0 = 1e9, bx1 = -1e9, bz1 = -1e9;
          fl.walls.forEach(function (w) { [w.a, w.b].forEach(function (p) { bx0 = Math.min(bx0, p[0] - w.t / 2); bx1 = Math.max(bx1, p[0] + w.t / 2); bz0 = Math.min(bz0, p[1] - w.t / 2); bz1 = Math.max(bz1, p[1] + w.t / 2); }); });
          var slab = new T.Mesh(new T.BoxGeometry(bx1 - bx0, 0.2, bz1 - bz0), mats.slab);
          slab.position.set((bx0 + bx1) / 2, elev - 0.1, (bz0 + bz1) / 2); slab.castShadow = slab.receiveShadow = true; gl.walls.add(slab);
        }
        var mainDoor = null, mdw = -1;
        if (elev < 0.1) fl.walls.forEach(function (w) { if (w.k !== 'int') (w.ops || []).forEach(function (o) { if (o.k === 'door' && o.w > mdw) { mdw = o.w; mainDoor = o; } }); });
        fl.walls.forEach(function (w) {
          wallBoxes(T, gl.walls, w, fl.h, elev, mats, { cen: wcen, layers: wlayers, caps: caps, mainDoor: mainDoor });
          if (w.k !== 'int') { var wk = coreKind(wallStack(w, wlayers)); if (wk) topKind = wk; }
        });
      }; })(fl, gl, elev, wcen);
      fillWalls(); wallJobs.push(fillWalls);
      // радиаторы: низ на 120 мм от пола, высота 500 мм; трассы - под ними
      fl.rads.forEach(function (rd0, rk) {
        var rd = rd0, rx = rd.x, ry = rd.y, bw = null, bd = 1e9;
        // прибор не должен уходить в стену: у толстой стены (слои калькулятора) сдвигаем его от грани на 5 см
        fl.walls.forEach(function (w) {
          var dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
          var al = (rx - w.a[0]) * ux + (ry - w.a[1]) * uy, ac = -(rx - w.a[0]) * uy + (ry - w.a[1]) * ux;
          if (al < -0.2 || al > L + 0.2) return;
          if (Math.abs(ac) < bd) { bd = Math.abs(ac); bw = { t: w.t, ac: ac, nx: -uy, ny: ux }; }
        });
        if (bw && bd < bw.t / 2 + 0.05 + 0.04) {
          var need = bw.t / 2 + 0.05 + 0.04, sg = bw.ac >= 0 ? 1 : -1, mv = need - bd;
          rx += bw.nx * sg * mv; ry += bw.ny * sg * mv;
        }
        // не должен входить в перегородки и торцы стен: сужается до свободного участка, нет места - не ставится
        var rw = rd.w;
        if (G.PlanFit) {
          var ft = G.PlanFit.fitRad({ x: rx, y: ry, w: rd.w, ang: rd.ang }, fl.walls);
          if (ft.dropped) { (G.__p3dIssues = G.__p3dIssues || []).push('радиатор у окна не поместился между стенами и не показан'); return; }
          if (ft.changed) { rx = ft.x; ry = ft.y; rw = ft.w; (G.__p3dIssues = G.__p3dIssues || []).push('радиатор сужен до ' + Math.round(rw * 100) + ' см: рядом перегородка'); }
        }
        var rm = radMesh(T, rw, mats);
        rm.position.set(rx, elev + 0.12 + 0.25, ry); rm.rotation.y = -rd.ang * Math.PI / 180;
        gl.rad.add(rm);
        var ro = { fi: fl.i, k: rk, w: rd0.w, mesh: rm }; rm.userData.rad = ro; radList.push(ro);     // для режима «Прогулка»: перенос радиатора
      });
      (ly.radRoutes || []).forEach(function (sg) {
        var t = tube(T, [sg.a, sg.b], pm, 0.009 * Math.sqrt(sg.n || 1), 0xb91c1c, elev + 0.1); if (t) gl.rad.add(t);
      });
      if (ly.radColl) { var rc = new T.Mesh(rbGeo(T, 0.5, 0.35, 0.12, 0.03), matOf(T, 0xdc2626, { roughness: 0.45 })); rc.position.set(ly.radColl.x / pm, elev + 0.3, ly.radColl.y / pm); gl.rad.add(rc); }
      // тёплый пол: подача красная, обратка синяя, трубы 16 мм в стяжке
      (ly.loops || []).forEach(function (Lp) {
        var a1 = tube(T, Lp.sup, pm, 0.012, 0xff2a1f, elev + 0.04), a2 = tube(T, Lp.ret, pm, 0.012, 0x1f5bff, elev + 0.04);
        var a3 = Lp.sup.length && Lp.ret.length ? tube(T, [Lp.sup[Lp.sup.length - 1], Lp.ret[0]], pm, 0.012, 0x1f5bff, elev + 0.04) : null;
        [a1, a2, a3].forEach(function (t) { if (t) gl.tp.add(t); });
      });
      // подводки: у каждой петли пара труб (подача красная, обратка синяя) от коллектора до петли, по тем же путям, что на плане
      var leadDone = false;
      try {
        var allL = (ly.loops || []).filter(function (L) { return L && L.sup && L.lead && L.lead.length >= 2; });
        var fp = G.DATA.floors[fl.i];
        if (allL.length && fp.coll && G.projectPlans && G.projectPlans.leadPairs) {
          G.projectPlans.leadPairs(fp, allL, pm).forEach(function (pr) {
            [[pr.sup, 0xff2a1f], [pr.ret, 0x1f5bff]].forEach(function (q) { var t = tube(T, q[0], pm, 0.009, q[1], elev + 0.05); if (t) gl.tp.add(t); });
            leadDone = true;
          });
        }
      } catch (e) { console.warn('[plan_3d] подводки:', e); }
      if (!leadDone) (ly.bundle || []).forEach(function (sg) { var t = tube(T, [sg.a, sg.b], pm, 0.012 * Math.sqrt(sg.n || 1), 0x8b5cf6, elev + 0.06); if (t) gl.tp.add(t); });
      if (ly.coll) { var cb = new T.Mesh(rbGeo(T, 0.5, 0.35, 0.12, 0.03), matOf(T, 0xea580c, { roughness: 0.45 })); cb.position.set(ly.coll.x / pm, elev + 0.3, ly.coll.y / pm); gl.tp.add(cb); }
      // вода (В1) и канализация: отводы Ø50/110, лежак Ø110, напорная Ø32
      (ly.wl || []).forEach(function (l) { var t = tube(T, l.pts, pm, 0.009, 0x38bdf8, elev + 0.2); if (t) gl.water.add(t); });
      // магистраль воды от коллекторов до санузлов без приборов
      (G.DATA.floors[fl.i].wtr || []).forEach(function (l) { var t = tube(T, l.pts, pm, 0.011, 0x0ea5e9, elev + 0.2); if (t) gl.water.add(t); });
      // подъём воды на этаж выше: вертикаль в точке стояка этажа, от уровня коллекторов
      var wsrc = G.DATA.floors[fl.i].wsrc;
      if (wsrc && wCollF >= 0 && wCollF !== fl.i && elevBy[wCollF] != null) {
        var y0 = elevBy[wCollF] + 1.0, y1 = elev + 0.2;
        // до вертикали — по плану этажа коллекторов, как в расчёте длины: к ближайшему стояку этажа
        try {
          var cf = G.DATA.floors[wCollF], wcl = G.DATA.floors[0].water.coll, sh = [wsrc.x, wsrc.y], sd = 1e18;
          (cf.fixtures || []).forEach(function (q) { if (q.t !== 'riser') return; var dd = Math.hypot(q.x - wsrc.x, q.y - wsrc.y); if (dd < sd) { sd = dd; sh = [q.x, q.y]; } });
          var rt = G.wwRoutes ? G.wwRoutes(cf, wCollF, [wcl.x, wcl.y], [sh], G.getMask(wCollF))[0] : [[wcl.x, wcl.y], sh];
          var tr = tube(T, rt, cf.pxPerM || pm, 0.011, 0x0ea5e9, elevBy[wCollF] + 0.2); if (tr) gl.water.add(tr);
          wsrc = { x: sh[0], y: sh[1] };
          y0 = elevBy[wCollF] + 0.2;
        } catch (e) { console.warn('[plan_3d] магистраль воды к стояку:', e); }
        if (y1 > y0) { var wv = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, y1 - y0, 8), matOf(T, 0x0ea5e9)); wv.position.set(wsrc.x / pm, (y0 + y1) / 2, wsrc.y / pm); gl.water.add(wv); }
      }
      (ly.sl || []).forEach(function (l) { var t = tube(T, l.pts, pm, (l.d || 50) / 2000, 0x9b7f57, elev + 0.07); if (t) gl.sewer.add(t); });
      (ly.sm || []).forEach(function (l) { var t = tube(T, l.pts, pm, 0.055, 0x78593a, elev + 0.07); if (t) gl.sewer.add(t); });
      (ly.sp || []).forEach(function (l) { var t = tube(T, l.pts, pm, 0.016, 0xf59e0b, elev + 0.07); if (t) gl.sewer.add(t); });
      // приборы санузлов и стояки
      (ly.fix || []).forEach(function (q) {
        var d = G.FIXT && G.FIXT[q.t];
        if (!d) return;
        var w = d[2] / 1000, dp = d[3] / 1000, h = FIX_H[q.t] || 0.5, mesh;
        if (q.t === 'riser') {
          // стояк выше этажа с лежаком идёт вниз до лежака, сквозь нижние этажи
          var yb = (sewF >= 0 && sewF !== fl.i && elevBy[sewF] != null && elevBy[sewF] < elev) ? elevBy[sewF] + 0.07 : elev, hh = elev + fl.h - yb;
          mesh = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, hh, 12), matOf(T, 0x9b7f57)); mesh.position.set(q.x / pm, yb + hh / 2, q.y / pm); gl.sewer.add(mesh); return;
        }
        mesh = new T.Mesh(new T.BoxGeometry(w, h, dp), q.t === 'pump' ? matOf(T, 0x64748b) : mats.white);
        mesh.position.set(q.x / pm, elev + h / 2, q.y / pm); mesh.rotation.y = -(q.ang || q.rot || 0) * Math.PI / 180;
        mesh.castShadow = true; gl.fix.add(mesh);
        var fe = new T.LineSegments(new T.EdgesGeometry(mesh.geometry), mats.fedge); fe.position.copy(mesh.position); fe.rotation.copy(mesh.rotation); gl.fix.add(fe);
      });
      fl.zones.forEach(function (z) {
        if (z.type !== 'boiler') return;
        var c = z.seed || z.pts[0], bo = new T.Mesh(rbGeo(T, 0.55, 0.8, 0.4, 0.05), mats.white);
        bo.userData.boilerStub = true; bo.position.set(c[0], elev + 0.4, c[1]); bo.castShadow = true; gl.fix.add(bo);
        var dsp = new T.Mesh(new T.BoxGeometry(0.22, 0.1, 0.01), new T.MeshBasicMaterial({ color: BLUE })); dsp.userData.boilerStub = true; dsp.position.set(c[0], elev + 0.62, c[1] + 0.205); gl.fix.add(dsp);
        var tk = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 1.35, 28), mats.white); tk.userData.boilerStub = true; tk.position.set(c[0] + 0.75, elev + 0.675, c[1]); tk.castShadow = true; gl.fix.add(tk);
      });
      if (fl.walls.length) {
        topBox = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
        fl.walls.forEach(function (w) { [w.a, w.b].forEach(function (p) { topBox.x0 = Math.min(topBox.x0, p[0] - w.t / 2); topBox.x1 = Math.max(topBox.x1, p[0] + w.t / 2); topBox.z0 = Math.min(topBox.z0, p[1] - w.t / 2); topBox.z1 = Math.max(topBox.z1, p[1] + w.t / 2); }); });
      }
      group.add(g);
      floors.push({ i: fl.i, g: g, top: elev + fl.h, h: fl.h, elev: elev, fl: fl, ly: ly, ppm: pm });
      totalH = Math.max(totalH, elev + fl.h);
      elev += fl.h + 0.2;
    });
    // основание под домом
    var cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, span = Math.max(maxX - minX, maxZ - minZ, 4);
    // тёмная тема редактора: фон рамки тёмный (plan_theme.js), сетка и тень под домом - под него
    var darkBg = !document.documentElement.classList.contains('light');
    var base = new T.Mesh(new T.PlaneGeometry(span * 3, span * 3), new T.ShadowMaterial({ color: darkBg ? 0x000000 : 0x1e3a6e, opacity: darkBg ? 0.45 : 0.16 }));
    base.rotation.x = -Math.PI / 2; base.position.set(cx, -0.012, cz); base.receiveShadow = true; group.add(base);
    var grid = new T.GridHelper(span * 2.2, Math.round(span * 2.2), darkBg ? 0x2c313b : 0xd7e1f0, darkBg ? 0x1d2129 : 0xe6edf7); grid.position.set(cx, -0.01, cz);
    grid.material.transparent = true; grid.material.opacity = darkBg ? 0.9 : 0.55; group.add(grid);
    // цоколь под домом и пунктирный контур участка (синий, как размерные линии на иллюстрациях)
    var plinth = new T.Mesh(new T.BoxGeometry(maxX - minX + 0.9, 0.12, maxZ - minZ + 0.9), mats.slab);
    plinth.position.set(cx, -0.07, cz); plinth.receiveShadow = true; plinth.castShadow = true; group.add(plinth);
    var pe = new T.LineSegments(new T.EdgesGeometry(plinth.geometry), mats.edge); pe.position.copy(plinth.position); group.add(pe);
    var dl = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(maxX - minX + 2.4, 0.001, maxZ - minZ + 2.4)), new T.LineDashedMaterial({ color: BLUE, dashSize: 0.25, gapSize: 0.18, transparent: true, opacity: 0.7 }));
    dl.computeLineDistances(); dl.position.set(cx, 0, cz); group.add(dl);
    var roofG = new T.Group(); group.add(roofG); lg.roof = [roofG];
    var roofNow = function () {
      while (roofG.children.length) { var ro = roofG.children[roofG.children.length - 1]; roofG.remove(ro); if (ro.geometry) ro.geometry.dispose(); }
      try { if (topBox) buildRoof(T, roofG, mats, topBox, totalH, topKind); } catch (e) { console.warn('[plan_3d] крыша:', e); }
    };
    roofNow();
    var rebuildWalls = function (layers) {
      wlayers = layers; topKind = null;
      var eng = S.eng; if (eng) engToggle(false);
      wallJobs.forEach(function (f) { f(); });
      roofNow();
      setCut(S.cutV != null ? S.cutV : S.totalH + 0.5);
      if (eng) engToggle(true);
    };
    sun.position.set(cx + span * 0.9, span * 1.7 + totalH, cz + span * 0.6); sun.target.position.set(cx, 0, cz);
    var sc2 = sun.shadow.camera, sr = span * 1.4 + totalH; sc2.left = -sr; sc2.right = sr; sc2.top = sr; sc2.bottom = -sr; sc2.near = 1; sc2.far = span * 5 + totalH * 2 + 20; sc2.updateProjectionMatrix();

    var ctl = new m.OC(cam, r.domElement);
    ctl.enableDamping = true; ctl.target.set(cx, totalH / 3, cz); ctl.zoomSpeed = 1.2;
    if (G.WeatherEnv) { wxRain = G.WeatherEnv.houseRain(T, { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, top: totalH }); scene.add(wxRain.group); }
    S = { darkBg: darkBg, mats: mats, r: r, scene: scene, cam: cam, ctl: ctl, group: group, raf: 0, ro: null, floors: floors, lg: lg, cx: cx, cz: cz, span: span, totalH: totalH,
      plane: new T.Plane(new T.Vector3(0, -1, 0), totalH + 1), T: T, fh: 10, caps: caps, rebuildWalls: rebuildWalls, roofNow: roofNow, extArea: extArea, extT: extT, winArea: winArea };
    view('iso');
    uiPanel();
    cutToggle(true);   // по умолчанию - разрез: дом показан с обстановкой, а не закрытой коробкой
    S.ro = new ResizeObserver(function () {
      if (!S) return;
      var w = box.clientWidth, h = box.clientHeight;
      if (w > 10 && h > 10) { S.r.setSize(w, h); fitCam(); if (S.walk) S.walk.resize(w, h); }
    });
    S.ro.observe(box);
    (function loop() {
      if (!S) return;
      S.raf = requestAnimationFrame(loop);
      // сменили этаж в плане, пока 3D открыто: разрез переезжает на него (если разрез включён и не идёт «Сборка дома»)
      if (S.cutFl !== (G.cur | 0)) { S.cutFl = G.cur | 0; if (S.r.clippingPlanes.length && !S.asm) cutToggle(true); }
      wxTick();
      if (S.walk) { S.walk.tick(); S.r.render(S.scene, S.walk.cam); return; }
      S.ctl.update();
      S.r.render(S.scene, S.cam);
    })();
  }

  /** Рамка ортографической камеры: половина высоты кадра S.fh, ширина - по пропорциям поля. */
  /** Погода и время суток (weather_env.js): свет, небо подложки, тон стёкол, осадки вокруг дома, гирлянда. */
  function wxTick() {
    var WE = G.WeatherEnv; if (!WE || !S) return;
    var now = performance.now(), dt = Math.min(0.1, (now - (wxT || now)) / 1000); wxT = now;
    var st = WE.get(), on = st.enabled, L = on ? WE.lightFor(st) : { color: 0xffffff, k: 1, amb: 1 };
    if (wxSun) { wxSun.color.set(L.color); wxSun.intensity = 0.6 * L.k; }
    if (wxHemi) wxHemi.intensity = 1.3 * L.amb; if (wxAmb) wxAmb.intensity = 0.45 * L.amb;
    var key = st.key + '|' + on + '|' + st.phase;
    if (key !== wxKey) {
      wxKey = key;
      if (box) box.style.background = on && S.darkBg === false ? WE.cssSky(st) : '';
      Object.keys(S.mats || {}).forEach(function (k) {   // стёкла: ночью темнее, в окнах тёплый свет
        if (k !== 'glass' && k.indexOf('glz_') !== 0) return;
        var m = S.mats[k]; if (!m.userData.c0) m.userData.c0 = m.color.getHex();
        var night = on ? 1 - st.dayK : 0; m.color.setHex(m.userData.c0).lerp(new S.T.Color(0x1b2a44), night * 0.8);
        m.emissive.setHex(0xffc470); m.emissiveIntensity = 0.45 * night;
      });
    }
    wxEnvs.forEach(function (e) { e.update(dt, S.walk ? S.walk.cam : S.cam, now / 1000); });
    if (wxRain) wxRain.update(dt, S.walk ? S.walk.cam : S.cam, now / 1000);
  }

  function fitCam() {
    if (!S) return;
    var w = box.clientWidth || 800, h = box.clientHeight || 520, a = w / h, fh = S.fh;
    S.cam.left = -fh * a; S.cam.right = fh * a; S.cam.top = fh; S.cam.bottom = -fh; S.cam.updateProjectionMatrix();
  }

  function view(kind) {
    if (!S) return;
    var d = S.span * 2 + 20, y = S.totalH;
    S.cam.zoom = 1;
    if (kind === 'top') { S.fh = S.span * 0.45 + 0.6; S.cam.position.set(S.cx, d + y, S.cz + 0.001); }
    else { S.fh = S.span * 0.42 + y * 0.4 + 0.3; S.cam.position.set(S.cx + d * 0.57, y / 3 + d * 0.5, S.cz + d * 0.62); }   // изометрия, камера с юго-востока
    S.ctl.target.set(S.cx, y / 3, S.cz);
    fitCam(); S.cam.lookAt(S.ctl.target); S.ctl.update();
  }

  /**
   * Только инженерка: стены, окна, двери, пол и мебель - прозрачные призраки (виден контур), трубы и приборы на месте.
   * У каждой фигуры свой клон материала: общие материалы (рама, металл) делят слои, и менять их сразу нельзя.
   */
  var GHOST_LAYERS = ['walls', 'floor', 'furn', 'roof'];
  function engToggle(force) {
    if (!S) return;
    var on2 = typeof force === 'boolean' ? force : !S.eng;
    S.eng = on2;
    GHOST_LAYERS.forEach(function (name) {
      (S.lg[name] || []).forEach(function (grp) {
        grp.traverse(function (o) {
          if (!o.material) return;
          if (on2) {
            if (!o.userData.origMat) { o.userData.origMat = o.material; o.material = o.material.clone(); }
            var m = o.material; m.transparent = true; m.depthWrite = false;
            m.opacity = o.isLineSegments ? 0.22 : 0.07;
            o.castShadow = false; o.receiveShadow = false;
          } else if (o.userData.origMat) {
            o.material.dispose(); o.material = o.userData.origMat; delete o.userData.origMat;
            o.castShadow = !o.isLineSegments;
          }
        });
      });
    });
    var b = document.getElementById('p3d_engbtn');
    if (b) b.classList.toggle('on', on2);
  }

  var CUT_H = 1.5;   // отметка разреза по умолчанию: стены ниже подоконников и вся обстановка на виду
  /** Разрез - на этаже, открытом в плане: на 2 этаже резали на 1,5 м от земли, и 3D показывало пустой 1 этаж (05.12.2026). */
  function cutAtFloor() {
    var c = G.cur | 0, f = (S.floors || []).filter(function (x) { return x.i === c; })[0];
    return f ? f.elev + Math.min(CUT_H, Math.max(0.5, f.h - 0.3)) : CUT_H;
  }
  function cutToggle(force) {
    if (!S) return;
    var b = document.getElementById('p3d_cutbtn'), rg = document.getElementById('p3d_cut');
    var on2 = typeof force === 'boolean' ? force : (S.r.clippingPlanes.length === 0);
    var v = on2 ? cutAtFloor() : S.totalH + 0.5;
    S.cutFl = G.cur | 0;
    setCut(v); if (rg) rg.value = v;
    if (b) b.classList.toggle('on', on2);
  }

  function setCut(v) {
    if (!S) return;
    S.cutV = v;
    var cut = v < S.totalH + 0.4;
    if (!cut) S.r.clippingPlanes = [];
    else { S.plane.constant = v; S.r.clippingPlanes = [S.plane]; }
    (S.caps || []).forEach(function (c) { c.visible = cut && v > c.userData.ya + 0.001 && v < c.userData.yb - 0.001; if (c.visible) c.position.y = v - 0.002; });
    cutShadows(cut ? v : null);
  }
  /**
   * Срез отрезает видимое, но не тень: плоскость среза three.js в карту теней не идёт. Без этого срезанные крыша и второй
   * этаж бросали на участок большую тень того, чего на экране нет (05.12.2026). Крыша при срезе скрыта целиком,
   * у фигур целиком выше среза тень выключается; без среза всё как было.
   */
  function cutShadows(v) {
    var rc = panel && panel.querySelector('input[data-l="roof"]'), roofOn = rc ? rc.checked : roofChosen();
    (S.lg.roof || []).forEach(function (g) { g.visible = v == null && roofOn; });
    if (!S.box3) S.box3 = new S.T.Box3();
    S.group.traverse(function (o) {
      if (!o.isMesh || o.isLineSegments) return;
      if (o.userData.cs === undefined) { o.userData.cs = o.castShadow; S.box3.setFromObject(o); o.userData.y0 = S.box3.min.y; }
      if (!o.userData.cs || o.userData.origMat) return;          // призрак «только инженерка» тень не бросает и так
      o.castShadow = v == null || o.userData.y0 < v;
    });
    // подписи комнат: стены и плиты их закрывают (иначе 1 этаж просвечивает сквозь фасад);
    // поверх всего - только подписи этажа, по которому идёт разрез
    var lbls = [], top = -1e9;
    S.group.traverse(function (o) { if (o.isSprite && o.userData.lblEl != null) { lbls.push(o); if (v != null && o.userData.lblEl < v) top = Math.max(top, o.userData.lblEl); } });
    lbls.forEach(function (o) { var m = o.material, dt = !(v != null && o.userData.lblEl === top); if (m.depthTest !== dt) { m.depthTest = dt; m.needsUpdate = true; } });
  }

  // ── ролик «Сборка дома»: стены растут вверх (на срезе видны слои), затем фасад, крыша и обстановка ──
  function asmEase(t) { t = Math.max(0, Math.min(1, t)); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function asmLayers() {   // слои и этажи - как отмечено в панели
    if (!panel || !S) return;
    [].forEach.call(panel.querySelectorAll('input[data-l]'), function (t) { (S.lg[t.getAttribute('data-l')] || []).forEach(function (g) { g.visible = t.checked; }); });
  }
  function asmBtn() {
    var b = panel && panel.querySelector('[data-asm]');
    if (b) b.textContent = S && S.asm ? '\u25a0 Остановить сборку' : '\u25b6 Сборка дома';
  }
  function asmStop() {
    var A = S && S.asm;
    if (!A) return;
    cancelAnimationFrame(A.raf); S.asm = null;
    (S.lg.roof || []).forEach(function (g) { g.position.y = 0; });
    if ((A.facade || '') !== (facId || '')) { facId = A.facade || ''; S.rebuildWalls(houseLayers()); }
    asmLayers();
    setCut(A.cut);
    var rg = document.getElementById('p3d_cut'); if (rg) rg.value = A.cut;
    var cb = document.getElementById('p3d_cutbtn'); if (cb) cb.classList.toggle('on', A.cut < S.totalH + 0.4);
    if (A.eng) engToggle(true);
    asmBtn();
  }
  function asmStart() {
    if (!S || S.asm) return;
    var A = S.asm = { t0: performance.now(), cut: S.cutV != null ? S.cutV : S.totalH + 0.5, eng: !!S.eng, facade: facNow() || '', phase: 0, raf: 0, t1: 0, t2: 0 };
    if (A.eng) engToggle(false);
    if (A.facade) { facId = ''; S.rebuildWalls(houseLayers()); }   // фасад появится позже
    Object.keys(S.lg).forEach(function (n) { if (n !== 'walls' && n !== 'floor') (S.lg[n] || []).forEach(function (g) { g.visible = false; }); });
    setCut(0.05);
    asmBtn();
    var HOLD = 700, RISE = 9000;   // пауза на основании, затем рост стен
    (function step(now) {
      var B = S && S.asm;
      if (!B) return;
      var t = now - B.t0, H = S.totalH;
      if (t < HOLD) setCut(0.05);
      else if (t < HOLD + RISE) setCut(0.05 + asmEase((t - HOLD) / RISE) * (H + 0.2));
      else {
        if (B.phase < 1) {
          B.phase = 1; setCut(H + 0.5);
          if (B.facade) { facId = B.facade; S.rebuildWalls(houseLayers()); }
          B.t1 = now + (B.facade ? 1800 : 600);
          var rc = panel && panel.querySelector('input[data-l="roof"]'); if (rc && rc.checked) (S.lg.roof || []).forEach(function (g) { g.visible = true; g.position.y = 4; });
        }
        var tr = now - B.t1;
        if (tr > 0) {
          var k = 1 - Math.pow(1 - Math.min(1, tr / 2600), 3);
          (S.lg.roof || []).forEach(function (g) { g.position.y = (1 - k) * 4; });
          if (tr >= 2600 && B.phase < 2) { B.phase = 2; B.t2 = now; asmLayers(); }
          if (B.phase === 2 && now - B.t2 > 2800) { asmStop(); return; }
        }
      }
      B.raf = requestAnimationFrame(step);
    })(performance.now());
  }

  // ── панель «Материалы стен»: примерка слоёв стены, влияние на теплопотери, передача в расчёт ──
  function wallsOpen() {
    if (!S.pie) { var sp = savedPie(); S.pie = sp ? sp.map(function (l) { return { id: l.id, thick: l.thick }; }) : []; S.pieSel = -1; S.pieMsg = ''; }
    wallsRender();
  }
  function pieInfo(P) {
    var h = hostApp(), st = h && h.state, o = { R: pieR(P), tot: 0, A: S.extArea || 0 }, Tn = null, sp = savedPie(), Rnow = null;
    P.forEach(function (l) { o.tot += l.thick; });
    try { if (st && st.selectedCity && st.selectedCity.temp !== undefined) Tn = +st.selectedCity.temp; } catch (e) { }
    try { o.norm = h && h.wallSp50Req ? h.wallSp50Req() : null; } catch (e) { o.norm = null; }
    if (sp) Rnow = pieR(sp);
    else if (h && h.wallBaseR && Tn != null && !(h.isFlat && h.isFlat())) { try { Rnow = h.wallBaseR(Tn) / ((st && st.mat) || 1); } catch (e) { } }
    o.Tn = Tn; o.Rnow = Rnow; o.host = !!h; o.same = !!sp && JSON.stringify(sp) === JSON.stringify(P);
    if (Tn != null && o.A > 0 && o.R > 0) { o.Q = o.A * (20 - Tn) / o.R / 1000; if (Rnow > 0) o.Qnow = o.A * (20 - Tn) / Rnow / 1000; }
    var ts = (S.extT || []).slice().sort(function (a, b) { return a - b; }); o.planT = ts.length ? ts[ts.length >> 1] : 0;
    return o;
  }
  function wallsRender() {
    var el = panel && panel.querySelector('.p3d-walls');
    if (!el || !S) return;
    var P = S.pie || [], I = pieInfo(P), h = '';
    h += '<div class="pw-chips">' + PIE_PRESETS.map(function (q, i) { return '<button type="button" data-pw="' + i + '"' + (S.pieSel === i ? ' class="on"' : '') + '>' + q[0] + '</button>'; }).join('') + '</div>';
    if (P.length) {
      h += '<div class="pw-sec" title="Разрез стены: слева комната, справа улица"><span>комната</span><div>' + P.map(function (l) {
        var k = KIND_BY_ID[l.id], c = k ? TEX[k].base : 0xcfd6e2;
        return '<i style="flex:' + l.thick + ';background:#' + ('000000' + c.toString(16)).slice(-6) + '"></i>';
      }).join('') + '</div><span>улица</span></div>';
    }
    h += P.map(function (l, i) {
      return '<div class="pw-row"><select data-pl="' + i + '" data-f="id">' + PIE_MATS.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === l.id ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') +
        '</select><input type="number" data-pl="' + i + '" data-f="thick" value="' + l.thick + '" min="10" max="800" step="10"><small>мм</small><button type="button" data-pwdel="' + i + '" title="Убрать слой">\u00d7</button></div>';
    }).join('');
    h += '<button type="button" class="pw-add" data-pwadd="1">+ слой</button>';
    if (P.length) {
      var nm = I.norm, scale = Math.max(I.R, nm ? nm.rreq : 0) * 1.25 || 1;
      h += '<div class="pw-r"><b>R = ' + fmt(I.R, 2) + '</b> м\u00b2\u00b7\u00b0C/Вт, толщина ' + fmt(I.tot / 10, 0) + ' см</div>';
      h += '<div class="pw-bar"><i class="' + (nm ? (I.R >= nm.rreq - 0.005 ? 'ok' : 'bad') : '') + '" style="width:' + Math.round(I.R / scale * 100) + '%"></i>' +
        (nm ? '<u style="left:' + Math.round(nm.rreq / scale * 100) + '%" title="Норма СП 50.13330"></u>' : '') + '</div>';
      if (nm) h += I.R >= nm.rreq - 0.005 ? '<div class="pw-note ok">Не ниже нормы СП 50.13330 для г. ' + nm.city + ' (R не меньше ' + fmt(nm.rreq, 2) + ').</div>'
        : '<div class="pw-note bad">Ниже нормы СП 50.13330 для г. ' + nm.city + ' (R не меньше ' + fmt(nm.rreq, 2) + '): дом будет терять больше.</div>';
      else if (I.host) h += '<div class="pw-note">Город не выбран в калькуляторе: с нормой СП 50 не сравнить.</div>';
      if (I.Q != null) h += '<div class="pw-note">Через наружные стены плана (' + fmt(I.A, 0) + ' м\u00b2 без окон) уходит ' + fmt(I.Q, 1) + ' кВт' +
        (I.Qnow != null ? '; сейчас в расчёте ' + fmt(I.Qnow, 1) + ' кВт (' + (I.Q - I.Qnow >= 0 ? '+' : '\u2212') + fmt(Math.abs(I.Q - I.Qnow), 1) + ').' : '.') + '</div>';
      else if (I.host && I.Tn == null) h += '<div class="pw-note">Выберите город в калькуляторе: тогда посчитаются теплопотери.</div>';
      if (I.planT > 0 && Math.abs(I.tot / 1000 - I.planT) > 0.015) h += '<div class="pw-note">На плане стена ' + fmt(I.planT * 100, 0) + ' см, слои дают ' + fmt(I.tot / 10, 0) + ' см: на модели слои подогнаны под план.</div>';
    } else h += '<div class="pw-hint">Необязательно. Выберите тип стены: она появится на модели со слоями, а ниже будет видно, как это влияет на теплопотери.</div>';
    h += '<button type="button" class="pw-go" data-pwapply="1"' + (!P.length || I.same ? ' disabled' : '') + ' title="Записать слои в калькулятор: пересчитаются теплопотери и мощность котла">' + (I.same ? 'Уже в расчёте' : 'Передать в расчёт') + '</button>';
    if (pieOvr !== undefined && !I.same) h += '<button type="button" class="pw-reset" data-pwreset="1">Вернуть как в расчёте</button>';
    if (S.pieMsg) h += '<div class="pw-msg">' + S.pieMsg + '</div>';
    h += facBlock();
    h += roofBlock();
    h += glzBlock();
    h += frameBlock();
    el.innerHTML = h;
  }
  /** Блок «Фасад»: отделка наружных стен на модели. Только вид: на теплопотери и смету не влияет. */
  function facBlock() {
    var cur = facNow() || '', kind = cur.slice(0, 2), h = '<div class="pw-sub">Фасад</div><div class="pw-chips"><button type="button" data-fc=""' + (cur ? '' : ' class="on"') + '>Как есть</button>';
    FAC.forEach(function (q) { h += '<button type="button" data-fc="' + q[0] + '_' + Object.keys(TEX).filter(function (k) { return k.indexOf(q[0] + '_') === 0; })[0].slice(3) + '"' + (kind === q[0] ? ' class="on"' : '') + '>' + q[1] + '</button>'; });
    h += '</div>';
    if (cur) {
      h += '<div class="pw-sw">' + Object.keys(TEX).filter(function (k) { return k.indexOf(kind + '_') === 0; }).map(function (k) {
        return '<button type="button" data-fc="' + k + '"' + (k === cur ? ' class="on"' : '') + ' title="' + TEX[k].name + '"><i style="background:#' + ('000000' + TEX[k].base.toString(16)).slice(-6) + '"></i></button>';
      }).join('') + '</div><div class="pw-hint">Отделка на модели наружных стен, цвет по кружкам. На теплопотери не влияет.</div>';
    }
    return h;
  }
  function facApply(id) {
    facId = id || '';
    try { localStorage.setItem('p3d_facade', facId); } catch (e) { }
    S.rebuildWalls(houseLayers()); wallsRender();
  }
  /** Блок «Окна»: тип остекления на модели, сопротивление, потери через окна плана и передача в расчёт. */
  function glzBlock() {
    var id = glzNow(), sp = glzSpec(id), hh = hostApp(), st = hh && hh.state, Tn = null, sv = savedGlz(), cur = sv || GLZ_DEF, A = S.winArea || 0, h = '';
    try { if (st && st.selectedCity && st.selectedCity.temp !== undefined) Tn = +st.selectedCity.temp; } catch (e) { }
    var same = id === cur;
    h += '<div class="pw-sub">Окна</div><div class="pw-chips">' + GLZ.map(function (q) { return '<button type="button" data-gz="' + q[0] + '"' + (q[0] === id ? ' class="on"' : '') + '>' + q[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="pw-r"><b>R = ' + fmt(sp[2], 2) + '</b> м\u00b2\u00b7\u00b0C/Вт, окон на плане ' + fmt(A, 1) + ' м\u00b2</div>';
    if (Tn != null && A > 0) {
      var Q = A * (20 - Tn) / sp[2] / 1000, Qn = A * (20 - Tn) / glzSpec(cur)[2] / 1000;
      h += '<div class="pw-note">Через окна плана уходит ' + fmt(Q, 1) + ' кВт' + (same ? '.' : '; сейчас в расчёте ' + fmt(Qn, 1) + ' кВт (' + (Q - Qn >= 0 ? '+' : '\u2212') + fmt(Math.abs(Q - Qn), 1) + ').') + '</div>';
    } else if (hh && Tn == null) h += '<div class="pw-note">Выберите город в калькуляторе: тогда посчитаются теплопотери.</div>';
    h += '<button type="button" class="pw-go" data-gzapply="1"' + (same ? ' disabled' : '') + ' title="Записать тип остекления в калькулятор: пересчитаются теплопотери окон">' + (same ? 'Уже в расчёте' : 'Окна в расчёт') + '</button>';
    if (glzOvr !== undefined && !same) h += '<button type="button" class="pw-reset" data-gzreset="1">Вернуть как в расчёте</button>';
    if (S.glzMsg) h += '<div class="pw-msg">' + S.glzMsg + '</div>';
    return h;
  }
  /** Блок «Рама и вход»: цвет рамы окон и дверей, крыльцо с козырьком у входной двери. Только вид. */
  function frameBlock() {
    var h = '<div class="pw-sub">Рама и вход</div><div class="pw-sw">' + FRAMES.map(function (q) {
      return '<button type="button" data-fr="' + q[0] + '"' + (q[0] === frameId ? ' class="on"' : '') + ' title="' + q[1] + '"><i style="background:#' + ('000000' + q[2].toString(16)).slice(-6) + '"></i></button>';
    }).join('') + '</div>';
    h += '<div class="pw-sub">Крыльцо и козырёк</div><div class="pw-chips">' + PORCH.map(function (q) { return '<button type="button" data-porch="' + q[0] + '"' + (porchMode === q[0] ? ' class="on"' : '') + ' title="Площадка, ступень и козырёк у наружной двери первого этажа">' + q[1] + '</button>'; }).join('') + '</div>';
    return h;
  }
  function frameClick(b) {
    if (b.hasAttribute('data-fr')) { frameId = b.getAttribute('data-fr'); try { localStorage.setItem('p3d_frame', frameId); } catch (e) { } }
    else { porchMode = b.getAttribute('data-porch'); try { localStorage.setItem('p3d_porch', porchMode); } catch (e) { } }
    S.rebuildWalls(houseLayers()); wallsRender();
  }
  function glzApply(id) { glzOvr = id; S.glzMsg = ''; S.rebuildWalls(houseLayers()); wallsRender(); }
  function glzToCalc() {
    var h = hostApp();
    if (!h || !h.state) { S.glzMsg = 'Калькулятор не найден: план открыт отдельно. Остекление можно выбрать в калькуляторе.'; wallsRender(); return; }
    var s = h.state;
    s.glazingMatId = glzNow(); s.glazingEnabled = true;
    try { if (h.syncUI) h.syncUI(); if (h.saveState) h.saveState(); if (h.render) h.render(); } catch (e) { console.warn('[plan_3d] передача окон в расчёт:', e); }
    glzOvr = s.glazingMatId;
    S.glzMsg = s.detailedRooms ? 'Окна переданы: теплопотери пересчитаны.' : 'Остекление записано, но считается в режиме «Подробно по помещениям»: включите его в калькуляторе.';
    wallsRender();
  }
  function pieApply() {
    pieOvr = S.pie.map(function (l) { return { id: l.id, thick: l.thick }; });
    S.pieMsg = '';
    S.rebuildWalls(pieToLayers(pieOvr));
    wallsRender();
  }
  function wallsClick(b) {
    if (!S) return;
    var g = function (n) { return b.getAttribute(n); };
    S.pie = S.pie || [];
    if (b.hasAttribute('data-pw')) { var q = PIE_PRESETS[+g('data-pw')]; S.pie = q[1].map(function (a) { return { id: a[0], thick: a[1] }; }); S.pieSel = +g('data-pw'); pieApply(); }
    else if (b.hasAttribute('data-pwadd')) { S.pie.push({ id: S.pie.length ? 'minwool' : 'gas_d500', thick: S.pie.length ? 50 : 300 }); S.pieSel = -1; pieApply(); }
    else if (b.hasAttribute('data-pwdel')) { S.pie.splice(+g('data-pwdel'), 1); S.pieSel = -1; pieApply(); }
    else if (b.hasAttribute('data-pwreset')) { var sp = savedPie(); S.pie = sp ? sp.map(function (l) { return { id: l.id, thick: l.thick }; }) : []; S.pieSel = -1; pieOvr = undefined; S.pieMsg = ''; S.rebuildWalls(pieToLayers(sp)); wallsRender(); }
    else if (b.hasAttribute('data-pwapply')) wallsToCalc();
    else if (b.hasAttribute('data-rt') || b.hasAttribute('data-rrot') || b.hasAttribute('data-rm') || b.hasAttribute('data-rx')) roofClick(b);
    else if (b.hasAttribute('data-fc')) facApply(g('data-fc'));
    else if (b.hasAttribute('data-fr') || b.hasAttribute('data-porch')) frameClick(b);
    else if (b.hasAttribute('data-gz')) glzApply(g('data-gz'));
    else if (b.hasAttribute('data-gzreset')) { glzOvr = undefined; S.glzMsg = ''; S.rebuildWalls(houseLayers()); wallsRender(); }
    else if (b.hasAttribute('data-gzapply')) glzToCalc();
  }
  function wallsEdit(t) {
    if (!S || !S.pie) return;
    var i = +t.getAttribute('data-pl'), f = t.getAttribute('data-f'), l = S.pie[i];
    if (!l) return;
    if (f === 'id') l.id = t.value; else l.thick = Math.max(10, Math.min(800, Math.round(parseFloat(t.value) || l.thick)));
    S.pieSel = -1; pieApply();
  }
  /** Слои - в калькулятор (state.wallLayers): дальше расчёт идёт сам, как после ручного ввода в параметрах стены. */
  function wallsToCalc() {
    var h = hostApp();
    if (!S.pie || !S.pie.length) return;
    if (!h || !h.state) { S.pieMsg = 'Калькулятор не найден: план открыт отдельно. Слои можно задать в калькуляторе, в параметрах стены.'; wallsRender(); return; }
    var s = h.state;
    s.wallLayers = S.pie.map(function (l) { return { matId: l.id, thick: l.thick }; });
    s.showWallLayersPanel = true; s.wallLayersEnabled = !!s.detailedRooms;
    try {
      if (s.detailedRooms && h.calculateWallResistance) h.calculateWallResistance();
      if (h.syncUI) h.syncUI();
      if (h.saveState) h.saveState();
      if (h.render) h.render();
    } catch (e) { console.warn('[plan_3d] передача слоёв в расчёт:', e); }
    pieOvr = S.pie.map(function (l) { return { id: l.id, thick: l.thick }; });
    S.pieMsg = s.detailedRooms ? 'Слои переданы: теплопотери и мощность котла пересчитаны.' : 'Слои записаны, но считаются в режиме «Подробно по помещениям»: включите его в калькуляторе.';
    wallsRender();
  }

  function furnLabel() {
    var n = 0, had = false;
    (G.DATA.floors || []).forEach(function (f) { if (f.furn) { had = true; n += f.furn.length; } });
    return had ? 'Мебель с плана: ' + n + ' · найти заново' : 'Найти мебель на плане';
  }

  function uiPanel() {
    panel = document.createElement('div'); panel.className = 'p3d-panel';
    var h = '<div class="p3d-ph" title="Потяните, чтобы переместить панель"><span>ВИД И СЛОИ</span><button type="button" data-col="1" title="Свернуть или развернуть панель">–</button></div>' +
      '<div class="p3d-segrow"><button type="button" data-v="iso" class="on">Изометрия</button><button type="button" data-v="top">Сверху</button><button type="button" data-v="cut" id="p3d_cutbtn">Разрез</button><button type="button" data-v="eng" id="p3d_engbtn" title="Стены, окна, двери, пол и мебель становятся прозрачными: видна только инженерка, её можно крутить">Инженерка</button></div>' +
      '<div class="p3d-kp"><button type="button" class="kpadd" data-kp="add" title="Снимок текущего ракурса попадёт в коммерческое предложение, в раздел «Ваш дом». Можно до трёх видов">В КП: добавить этот вид</button><div class="p3d-kpl"></div><div class="kpn"></div></div>' +
      '<button type="button" data-asm="1" class="p3d-link" title="Короткий ролик: стены растут вверх, затем фасад, крыша и обстановка">\u25b6 Сборка дома</button>' +
      '<button type="button" data-furn="1" class="p3d-link" title="Мебель берётся с подложки плана (контуры внутри комнат). Там, где её не нашли, стоит условная по названию комнаты. Нажмите, чтобы найти заново">' + furnLabel() + '</button>' +
      '<button type="button" data-more="1" class="p3d-link">Слои и срез ▸</button><div class="p3d-more" style="display:none;flex-direction:column;gap:7px">' +
      '<label title="Срез по высоте: убирает всё выше выбранной отметки">Срез <input type="range" id="p3d_cut" min="0.3" max="' + (S.totalH + 0.5).toFixed(2) + '" step="0.1" value="' + (S.totalH + 0.5).toFixed(2) + '"></label>';
    h += '<div style="margin-top:4px;font-weight:700;font-size:11px;letter-spacing:.06em;opacity:.7">ЭТАЖИ</div>';
    S.floors.forEach(function (f) {
      h += '<label><input type="checkbox" data-f="' + f.i + '" checked> ' + (f.i + 1) + ' этаж <span style="opacity:.6">h ' + String(Math.round(f.h * 100) / 100).replace('.', ',') + ' м</span></label>';
    });
    h += '<div style="margin-top:4px;font-weight:700;font-size:11px;letter-spacing:.06em;opacity:.7">СЛОИ <span style="font-weight:400;opacity:.7">трубы ×2</span></div>';
    LAYERS.forEach(function (l) { h += '<label><input type="checkbox" data-l="' + l[0] + '" checked> ' + l[1] + '</label>'; });
    h += '<label title="Крыша по габариту дома: тип, поворот, уклон и цвет - в блоке «Стены, окна и крыша». Видна, когда разрез выключен"><input type="checkbox" data-l="roof"' + (roofChosen() ? ' checked' : '') + '> Крыша</label>';
    if (G.WeatherEnv) {
      var wst = G.WeatherEnv.get();
      h += '<label title="Свет, небо и осадки по времени суток и погоде города объекта"><input type="checkbox" data-wx="on"' + (wst.enabled ? ' checked' : '') + '> Погода и время суток</label>';
      if (wst.enabled && wst.garlandSeason) h += '<label><input type="checkbox" data-wx="garland"' + (wst.holiday ? ' checked' : '') + '> Гирлянда на окнах</label>';
      if (wst.enabled) h += '<div class="pw-note">' + G.WeatherEnv.describe(wst).replace(/</g, '&lt;') + '</div>';
    }
    panel.innerHTML = h + '</div><button type="button" data-walls="1" class="p3d-link" title="Необязательно: материал и слои наружных стен и тип окон, отделка фасада, крыша и влияние на теплопотери">Стены, окна и крыша \u25b8</button><div class="p3d-walls" style="display:none"></div>';
    panel.onclick = function (e) {
      var x = e.target.closest && e.target.closest('[data-kpx]');
      if (x) { var vv = kpViews(); vv.splice(parseInt(x.getAttribute('data-kpx'), 10), 1); kpSave(vv); kpRender(); return; }
      var b = e.target.closest && e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-furn')) {
        try { (G.DATA.floors || []).forEach(function (f, i) { if (G.detectFurniture) G.detectFurniture(i, true); }); } catch (e2) { console.warn('[plan_3d] мебель:', e2); }
        close3d(); open3d(); return;
      }
      if (b.hasAttribute('data-col')) { setCol(!panel.classList.contains('col')); return; }
      if (b.getAttribute('data-walls')) {
        var pw = panel.querySelector('.p3d-walls'), po = pw.style.display === 'none';
        pw.style.display = po ? 'block' : 'none'; b.textContent = 'Стены, окна и крыша ' + (po ? '\u25be' : '\u25b8');
        if (po) wallsOpen();
        return;
      }
      if (b.hasAttribute('data-asm')) { if (S) { if (S.asm) asmStop(); else asmStart(); } return; }
      if (b.hasAttribute('data-pw') || b.hasAttribute('data-pwadd') || b.hasAttribute('data-pwdel') || b.hasAttribute('data-pwapply') || b.hasAttribute('data-pwreset') || b.hasAttribute('data-fr') || b.hasAttribute('data-porch') || b.hasAttribute('data-rt') || b.hasAttribute('data-rrot') || b.hasAttribute('data-rm') || b.hasAttribute('data-rx') || b.hasAttribute('data-fc') || b.hasAttribute('data-gz') || b.hasAttribute('data-gzapply') || b.hasAttribute('data-gzreset')) { wallsClick(b); return; }
      if (b.getAttribute('data-kp') === 'add') { kpAdd(); return; }
      if (b.getAttribute('data-more')) {
        var mo = panel.querySelector('.p3d-more'), open = mo.style.display === 'none';
        mo.style.display = open ? 'flex' : 'none'; b.textContent = 'Слои и срез ' + (open ? '▾' : '▸');
      } else if (b.getAttribute('data-v') === 'cut') cutToggle();
      else if (b.getAttribute('data-v') === 'eng') engToggle();
      else {
        view(b.getAttribute('data-v'));
        [].forEach.call(panel.querySelectorAll('.p3d-segrow button[data-v]'), function (x) { if (x.id !== 'p3d_cutbtn' && x.id !== 'p3d_engbtn') x.classList.toggle('on', x === b); });
      }
    };
    panel.onchange = function (e) { var t = e.target; if (t.getAttribute && t.getAttribute('data-pl') != null) wallsEdit(t); };
    panel.oninput = function (e) {
      var t = e.target;
      if (t.id === 'p3d_cut') setCut(parseFloat(t.value));
      else if (t.getAttribute && t.getAttribute('data-rs') != null) {
        var rk = t.getAttribute('data-rs'); roofSet[rk] = Math.max(0, Math.min(rk === 'ph' ? 1.2 : 1, parseFloat(t.value) || 0)); roofSave();
        if (t.nextElementSibling) t.nextElementSibling.textContent = Math.round(roofSet[rk] * 100) + ' см';
        roofRebuild();
      }
      else if (t.getAttribute && t.getAttribute('data-ra') != null) {
        roofSet.a = Math.max(10, Math.min(45, parseInt(t.value, 10) || 30)); roofSave();
        if (t.nextElementSibling) t.nextElementSibling.textContent = roofSet.a + '\u00b0';
        roofRebuild();
      }
      else if (t.getAttribute && t.getAttribute('data-wx') != null) {
        if (t.getAttribute('data-wx') === 'on') G.WeatherEnv.setEnabled(t.checked); else G.WeatherEnv.setGarland(t.checked);
      }
      else if (t.getAttribute && t.getAttribute('data-l') != null) {
        (S.lg[t.getAttribute('data-l')] || []).forEach(function (grp) { grp.visible = t.checked; });
        if (t.getAttribute('data-l') === 'roof') cutShadows(S.cutV != null && S.cutV < S.totalH + 0.4 ? S.cutV : null);
      } else if (t.getAttribute && t.getAttribute('data-f') != null) {
        S.floors.forEach(function (f) { if (String(f.i) === t.getAttribute('data-f')) f.g.visible = t.checked; });
      }
    };
    function setCol(on) {
      panel.classList.toggle('col', on);
      var cb = panel.querySelector('[data-col]'); if (cb) cb.textContent = on ? '+' : '–';
      try { localStorage.setItem('p3d_panel_col', on ? '1' : '0'); } catch (e) { }
    }
    var colSaved = null; try { colSaved = localStorage.getItem('p3d_panel_col'); } catch (e) { }
    setCol(colSaved == null ? true : colSaved === '1');
    // перетаскивание за заголовок; положение не выходит за поле вида
    (function () {
      var ph = panel.querySelector('.p3d-ph'), dr = null;
      ph.onpointerdown = function (e) {
        if (e.target.closest('button')) return;
        var pr = panel.getBoundingClientRect(), br = box.getBoundingClientRect();
        dr = { dx: e.clientX - pr.left, dy: e.clientY - pr.top, br: br };
        panel.style.left = (pr.left - br.left) + 'px'; panel.style.top = (pr.top - br.top) + 'px'; panel.style.right = 'auto';
        ph.setPointerCapture(e.pointerId); ph.style.cursor = 'grabbing'; e.preventDefault();
      };
      ph.onpointermove = function (e) {
        if (!dr) return;
        var x = e.clientX - dr.br.left - dr.dx, y = e.clientY - dr.br.top - dr.dy;
        x = Math.max(0, Math.min(dr.br.width - panel.offsetWidth, x)); y = Math.max(0, Math.min(dr.br.height - 40, y));
        panel.style.left = x + 'px'; panel.style.top = y + 'px';
      };
      ph.onpointerup = ph.onpointercancel = function () { dr = null; ph.style.cursor = ''; };
    })();
    box.appendChild(panel);
    if (G.__p3dIssues && G.__p3dIssues.length) panel.insertAdjacentHTML('beforeend', '<div class="kpn" style="color:#b45309" title="' + G.__p3dIssues.join('; ').replace(/"/g, '') + '">Подгонка расстановки: ' + G.__p3dIssues.length + ' (наведите)</div>');
    kpRender();
  }

  // ── виды дома для коммерческого предложения ───────────────────────────
  // Снимок текущего ракурса кладётся в localStorage (общий с калькулятором того же адреса); при печати КП
  // калькулятор вставляет до трёх видов в раздел «Ваш дом» (app.kpViewsNode).
  var KP_KEY = 'heatcalc_kp_views', KP_MAX = 3;
  function kpViews() {
    try { var a = JSON.parse(localStorage.getItem(KP_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (v) { return v && typeof v.src === 'string'; }) : []; } catch (e) { return []; }
  }
  function kpSave(a) { try { localStorage.setItem(KP_KEY, JSON.stringify(a)); return true; } catch (e) { return false; } }
  function kpRender() {
    if (!panel) return;
    var vv = kpViews(), l = panel.querySelector('.p3d-kpl'), n = panel.querySelector('.kpn'), b = panel.querySelector('.kpadd');
    if (!l) return;
    l.innerHTML = vv.map(function (v, i) { return '<div class="kpt" title="' + (v.title || '') + '"><img src="' + v.src + '"><b data-kpx="' + i + '">\u00d7</b></div>'; }).join('');
    n.textContent = vv.length ? 'В КП видов: ' + vv.length + ' из ' + KP_MAX : 'В КП пока нет видов дома';
    if (b) b.disabled = vv.length >= KP_MAX;
  }
  /** Кадр текущего ракурса крупнее экранного: холст на время снимка растягивается, камера та же. */
  function kpShot() {
    var r = S.r, cam = S.cam, el = r.domElement, W0 = box.clientWidth || 800, H0 = box.clientHeight || 520, pr = r.getPixelRatio();
    var CW = 1400, CH = Math.max(500, Math.min(1000, Math.round(CW * H0 / W0)));
    var l0 = cam.left, r0 = cam.right, t0 = cam.top, b0 = cam.bottom, a = CW / CH, fh = S.fh;
    r.setPixelRatio(1); r.setSize(CW, CH, false);
    cam.left = -fh * a; cam.right = fh * a; cam.top = fh; cam.bottom = -fh; cam.updateProjectionMatrix();
    r.render(S.scene, cam);
    var c = document.createElement('canvas'); c.width = CW; c.height = CH;
    var g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, CH);
    gr.addColorStop(0, '#fafcff'); gr.addColorStop(1, '#e9eff8');
    g.fillStyle = gr; g.fillRect(0, 0, CW, CH); g.drawImage(el, 0, 0);
    var url = c.toDataURL('image/jpeg', 0.86);
    r.setPixelRatio(pr); r.setSize(W0, H0);
    cam.left = l0; cam.right = r0; cam.top = t0; cam.bottom = b0; cam.updateProjectionMatrix();
    r.render(S.scene, cam);
    return url;
  }
  function kpAdd() {
    if (!S) return;
    var vv = kpViews(), n = panel.querySelector('.kpn');
    if (vv.length >= KP_MAX) { n.textContent = 'Уже ' + KP_MAX + ' вида: уберите один крестиком'; return; }
    var url;
    try { url = kpShot(); } catch (e) { console.warn('[plan_3d] снимок вида:', e); n.textContent = 'Не удалось сделать снимок'; return; }
    vv.push({ src: url, title: 'Вид дома ' + (vv.length + 1), t: Date.now() });
    if (!kpSave(vv)) { n.textContent = 'Не хватило места в браузере: уберите старый вид'; return; }
    kpRender();
    n.textContent = 'Добавлено. В КП видов: ' + vv.length + ' из ' + KP_MAX;
  }

  // другой режим рисования во время 3D - сначала вернуться к плану
  function hookSetMode() {
    if (!G.setMode || G.setMode.__p3d) return;
    var base = G.setMode;
    G.setMode = function () { if (on) close3d(); return base.apply(this, arguments); };
    G.setMode.__p3d = true;
  }

  /** Режим «Прогулка»: только тариф «Профи» (или локальная разработка). Сначала включается обычный 3D, затем модуль plan_walk.js. */
  function walkAllowed() {
    try { var h = (window.parent && window.parent !== window && window.parent.app) || (window.opener && !window.opener.closed && window.opener.app); if (h && h.isPro) return !!h.isPro(); } catch (e) { }
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  }
  function openWalk() {
    if (!walkAllowed()) { if (G.hint) G.hint('Режим «Прогулка» доступен на тарифе «Профи».'); return; }
    var go = function () { if (S && G.PlanWalk) G.PlanWalk.start(); };
    if (!on) open3d();
    var t0 = Date.now();
    (function wait() { if (S) return go(); if (on && Date.now() - t0 < 20000) setTimeout(wait, 80); })();
  }
  G.plan3dGltf = loadGltf;
  G.plan3dScene = function () { return S ? { S: S, T: S.T, box: box, doors: doorList.filter(function (d) { var p = d.piv; while (p) { if (p === S.scene) return true; p = p.parent; } return false; }), furn: furnList, rads: radList, floors: S.floors, fit: G.PlanFit, cutOff: function () { try { cutToggle(false); } catch (e) { } } } : null; };
  G.plan3dOpen = open3d; G.plan3dClose = close3d; G.plan3dActive = function () { return on; };
  mountUi(); hookSetMode();
})(window);
