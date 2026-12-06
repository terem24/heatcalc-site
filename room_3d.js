/* room_3d.js — общий вид котельной в 3D: те же узлы, что на кадрах (котлы, коллектор, бойлер), но настоящие модели (glb),
 * трубы строятся по тем же трассам, что и на плоском виде. Вращение, приближение, куб ракурсов (как в Revit),
 * прозрачность деталей по щелчку, «Зафиксировать вид» (для себя — в браузере; администратор — для всех, app_settings.room3d_views).
 *
 * Вход: Room3D.show(host, spec, app), где spec собирает room_view.js:
 *   { sig, layers: [{ kind, key, fid, off:[x,y,z] м, zones:[{ root, x0, x1, z0, z1 }] }], routes: [{ role, pp:[[px,py]..], plane }],
 *     mat, comps: { 'kind|fid|root': { kind, pk, t1, t2, ok } } }
 * Координаты как в сборщиках узлов: метры, X вправо, Y в стену, Z вверх; в three: X, Y=Z, Z=-Y (к зрителю — плюс Z).
 * Трубы: точка плоского вида px -> X = px/1500, Y = -py/1500; глубина от стены — plane (мм).
 */
(function (G) {
  'use strict';

  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
  // Тяжёлые модели лежат не на сайте (лимит GitHub Pages 1 ГБ), а в публичном репозитории моделей и отдаются через jsDelivr.
  // Новая выгрузка = новый тег репозитория: поднять MODELS_TAG здесь. Новые разделы (тёплый пол, радиаторы...) — новые ключи карты,
  // при нехватке места — другой репозиторий. Для проверки с диска: ?models=local (нужна папка models3d/room рядом с сайтом).
  var MODELS_TAG = 'v11';
  var MODEL_HOSTS = { room: 'https://cdn.jsdelivr.net/gh/terem24/heatcalc-models@' + MODELS_TAG + '/room/' };
  var GLB_DIR = (/[?&]models=local/.test(location.search) || /^(localhost|127.0.0.1)$/.test(location.hostname)) ? 'models3d/room/' : MODEL_HOSTS.room;     // на localhost — открытые файлы из папки сайта
  // Модели на CDN зашифрованы (AES-256-GCM: «HCM1» + 12 байт вектора + шифртекст с меткой). Ключ — app.modelKey('room'): его выдаёт база
  // только тарифу «Профи». Расшифровка в браузере; открытый файл (glTF, режим ?models=local) читается как есть.
  var KEYS = {};
  // Ключ берётся из базы (Supabase). На мобильном интернете база бывает недоступна или отвечает минутами — тогда вид оставался
  // без оборудования. Поэтому: ожидание ограничено 12 с, а полученный ключ помнится на этом устройстве 3 дня (без обращения к базе).
  var KEY_TTL = 3 * 24 * 3600 * 1000;
  function keyCached(name) { try { var o = JSON.parse(localStorage.getItem('hc_mk_' + name)); return o && o.k && Date.now() - o.t < KEY_TTL ? o.k : null; } catch (e) { return null; } }
  function keyStore(name, hex) { try { localStorage.setItem('hc_mk_' + name, JSON.stringify({ k: hex, t: Date.now() })); } catch (e) { } }
  function cryptoKey(name) {
    if (!KEYS[name]) {
      var hit = keyCached(name);
      var src = hit ? Promise.resolve(hit) : Promise.race([
        Promise.resolve(window.app && window.app.modelKey ? window.app.modelKey(name) : Promise.reject(new Error('нет приложения'))),
        new Promise(function (_, rej) { setTimeout(function () { rej(new Error('база не ответила за 12 с')); }, 12000); })
      ]).then(function (hex) { keyStore(name, hex); return hex; });
      KEYS[name] = src.then(function (hex) {
        var raw = new Uint8Array(hex.match(/../g).map(function (h) { return parseInt(h, 16); }));
        return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      }).catch(function (e) { delete KEYS[name]; throw e; });
    }
    return KEYS[name];
  }
  // Байты моделей начинают качаться сразу при открытии вида, параллельно с библиотекой three (раньше — только после неё: цепочка
  // «библиотека → модели → фитинги» шла строго по очереди). Результат лежит в PRE, loadGlb забирает его оттуда.
  var PRE = {};
  function fetchBytes(url) {
    if (!PRE[url]) {
      PRE[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).catch(function (e) {
        // jsDelivr для репозитория моделей (>50 МБ) иногда отвечает 403/404 на ещё не прогретые файлы: берём тот же файл напрямую с GitHub
        var m = url.indexOf('https://cdn.jsdelivr.net/gh/terem24/heatcalc-models@') === 0 && url.match(/@([^/]+)\/(.*)$/);
        if (!m) throw e;
        return fetch('https://raw.githubusercontent.com/terem24/heatcalc-models/' + m[1] + '/' + m[2].split('?')[0]).then(function (r) { if (!r.ok) throw e; return r.arrayBuffer(); });
      });
      PRE[url].catch(function () { delete PRE[url]; });
    }
    return PRE[url];
  }
  function glbBuffer(url) {
    return fetchBytes(url).then(function (buf) {
      delete PRE[url];                                                  // повторно из памяти не отдаём: дальше работает кэш браузера
      var h = new Uint8Array(buf, 0, 4);
      if (h[0] === 0x67 && h[1] === 0x6c && h[2] === 0x54 && h[3] === 0x46) return buf;                  // «glTF» — открытый файл
      if (h[0] !== 0x48 || h[1] !== 0x43 || h[2] !== 0x4d || h[3] !== 0x31) throw new Error('неизвестный формат модели');
      return cryptoKey('room').then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 4, 12) }, k, new Uint8Array(buf, 16)); });
    });
  }
  function loadGlb(gl, url, ok, err) {
    glbBuffer(url).then(function (buf) { gl.parse(buf, '', ok, err); }).catch(function (e) { if (err) err(e); });
  }
  var GLB_V = 13;                          // версия моделей: поднимать при перевыгрузке GLB, иначе у тех, у кого вид уже открывали, останутся старые
  var PXM = 1500;
  var STUB = /^(труба|лежак|транзит|подающая труба|медная труба|выпуск)/;   // заводские патрубки: трубу системы ведём от порта сами
  var ROLE_Z = { sup: 0.19, ret: 0.16, ld: 0.05, lr: 0.16 };   // глубины труб от стены; разница с глубиной патрубка узла обязана быть 0 или не меньше 28 мм (пара 45° не встаёт в меньший сдвиг, труба осталась бы изогнутой без фитинга): патрубки узлов 81 и 107 мм дают 31 и 53 мм; обратка на 160 мм — глубина портов коллектора, труба входит в порт без сдвига
  var ROLE_COL = { cw: 0x0891B2, sup: 0xE53935, ret: 0x1E88E5, ld: 0xF57C00, lr: 0x1E88E5 };
  // цвета контуров: труба целиком в цвете своей роли (подача, обратка, бойлер, ХВС), как на схемах; выключено — материал системы с цветными лентами.
  // Выбор у каждого свой (localStorage), по умолчанию включено
  var ROLE_NAME = [['sup', 'Подача'], ['ret', 'Обратка'], ['ld', 'Подача на бойлер'], ['cw', 'ХВС']];
  var PCOL = (function () { try { return localStorage.getItem('rv3d:pcol') !== '0'; } catch (e) { return true; } })();
  var L = null, loading = null;      // библиотеки
  var S = null;                      // живая сцена (одна на страницу)
  var A = null;
  var DEF = null, defLoading = false;   // виды по умолчанию, заданные администратором (app_settings.room3d_views)
  var SNAP = null;                   // последний кадр прежней сцены: на время пересборки лежит поверх новой, чтобы картинка не пропадала
  var KEEP = { cov: 0, room: false };             // состояние теплоизоляции групп между пересборками сцены: 0 — закрыта, 1 — крышки сняты, 2 — сняты и задние половины

  // ── библиотеки с CDN: three и расширения подключаются blob-адресами, import map не нужен (как в plan_3d.js)
  function blobModule(path, fix) {
    return fetch(THREE_URL + path).then(function (r) {
      if (!r.ok) throw new Error('библиотека 3D не скачалась (' + r.status + ')');
      return r.text();
    }).then(function (t) { return URL.createObjectURL(new Blob([fix ? fix(t) : t], { type: 'text/javascript' })); });
  }
  function loadLibs() {
    if (L) return Promise.resolve(L);
    if (loading) return loading;
    // все файлы библиотеки качаются одновременно (текст), правка адресов и подключение — после
    var P = function (p) { return fetch(THREE_URL + p).then(function (r) { if (!r.ok) throw new Error('библиотека 3D не скачалась (' + r.status + ')'); return r.text(); }); };
    var blob = function (t) { return URL.createObjectURL(new Blob([t], { type: 'text/javascript' })); };
    loading = Promise.all([
      P('build/three.module.js'), P('examples/jsm/utils/BufferGeometryUtils.js'), P('examples/jsm/controls/OrbitControls.js'),
      P('examples/jsm/loaders/GLTFLoader.js'), P('examples/jsm/loaders/DRACOLoader.js'), P('examples/jsm/environments/RoomEnvironment.js')
    ]).then(function (tx) {
      var threeUrl = blob(tx[0]);
      var fx = function (t) { return t.replace(/from\s+['"]three['"]/g, "from '" + threeUrl + "'"); };
      var bgu = blob(fx(tx[1]));
      var fg = function (t) { return fx(t).replace(/from\s+['"]\.\.\/utils\/BufferGeometryUtils\.js['"]/g, "from '" + bgu + "'"); };
      return Promise.all([
        import(threeUrl), import(blob(fx(tx[2]))), import(blob(fg(tx[3]))), import(blob(fx(tx[4]))), import(blob(fx(tx[5])))
      ]);
    }).then(function (m) {
      L = { T: m[0], OC: m[1].OrbitControls, GL: m[2].GLTFLoader, DR: m[3].DRACOLoader, RE: m[4].RoomEnvironment };
      return L;
    });
    loading.catch(function () { loading = null; });
    return loading;
  }

  // ── виды: свой (браузер) и по умолчанию от администратора
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function loadDefaults() {
    if (DEF || defLoading || typeof supabaseClient === 'undefined') return;
    defLoading = true;
    supabaseClient.from('app_settings').select('value').eq('key', 'room3d_views').maybeSingle()
      .then(function (r) { DEF = (r && r.data && r.data.value) || {}; defLoading = false; })
      .catch(function () { DEF = {}; defLoading = false; });
  }
  function isAdmin() { return !!(A && A.wmPreviewOn && A.wmPreviewOn()); }
  var MEM = {};                       // камера и прозрачные детали на время сеанса: переключили вид и вернулись — всё на месте
  function vk() { return S.spec.sig + (S.fold ? '|F' + S.fold.mode + (S.fold.side || '') : ''); }       // у угловой расстановки свой сохранённый кадр
  function savedView(sig) { return MEM[sig] || lsGet('rv3d:' + sig) || (DEF && DEF[sig]) || null; }

  // ── сборка
  function css() {
    if (document.getElementById('rv3d_css')) return;
    var st = document.createElement('style'); st.id = 'rv3d_css';
    st.textContent =
      '.r3{position:relative;width:100%;height:100%;background:#fff;overflow:hidden;border-radius:14px;touch-action:none}' +
      '.r3 canvas{display:block;width:100%;height:100%;outline:none}' +
      '.r3.full{position:fixed;inset:0;z-index:99999;border-radius:0;height:100vh}' +
      '.r3-bar{position:absolute;left:10px;top:10px;display:flex;flex-wrap:wrap;gap:6px;max-width:calc(100% - 120px)}' +
      '.r3-bar button{border:1px solid rgba(15,23,42,.14);background:rgba(255,255,255,.88);backdrop-filter:blur(6px);color:#0f172a;font:500 12.5px system-ui,Arial,sans-serif;padding:7px 12px;border-radius:9px;cursor:pointer;transition:background .12s,box-shadow .12s}' +
      '.r3-bar button:hover{background:#fff;box-shadow:0 2px 8px rgba(15,23,42,.15)}.r3-bar button.on{background:#2563EB;border-color:#2563EB;color:#fff}' +
      '.r3-bar button.adm{border-style:dashed}' +
      '.r3-msg{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:8px 14px;border-radius:9px;background:rgba(17,24,39,.9);color:#fff;font:12.5px system-ui,Arial,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s;white-space:nowrap}' +
      '.r3-msg.on{opacity:1}' +
      '.r3-tip{position:absolute;pointer-events:none;z-index:3;max-width:280px;padding:8px 11px;border-radius:10px;background:rgba(17,24,39,.94);color:#fff;font:12px/1.35 system-ui,Arial,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35);opacity:0;transition:opacity .1s}' +
      '.r3-tip.on{opacity:1}.r3-tip b{display:block;font-weight:600;font-size:13px;margin-bottom:2px}.r3-tip span{opacity:.72}' +
      '.r3-load{position:absolute;inset:0;z-index:7;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;font:500 14px system-ui,Arial,sans-serif;color:#475569;background:#fff}' +
      /* заставка: мягкие размытые пятна света под логотипом и стекло поверх них, чтобы первый экран не был пустым; в ночной теме тёмная */
      '.r3-load{overflow:hidden;background:linear-gradient(160deg,#F8FAFC,#E2E8F0);transition:opacity .4s ease-out}' +
      '.r3-load:before,.r3-load:after{content:"";position:absolute;width:55%;aspect-ratio:1;border-radius:50%;filter:blur(60px);opacity:.55;animation:r3drift 7s ease-in-out infinite alternate;pointer-events:none}' +
      '.r3-load:before{left:-8%;top:-12%;background:#FDBA74}.r3-load:after{right:-10%;bottom:-18%;background:#7DD3FC;animation-delay:-3s}' +
      '.r3-load>*{position:relative;z-index:1}' +
      '.r3-load img{filter:drop-shadow(0 4px 18px rgba(255,255,255,.7))}' +
      'body.dark-mode .r3-load{background:linear-gradient(160deg,#1B1E23,#24272C);color:#CBD5E1}' +
      'body.dark-mode .r3-load:before,body.dark-mode .r3-load:after{opacity:.28}' +
      'body.dark-mode .r3-load:before{background:#C2410C}body.dark-mode .r3-load:after{background:#0369A1}' +
      'body.dark-mode .r3-load img{filter:drop-shadow(0 4px 18px rgba(0,0,0,.5))}' +
      '.r3-load.out{opacity:0;pointer-events:none}' +
      '@keyframes r3drift{from{transform:translate(0,0) scale(1)}to{transform:translate(12%,8%) scale(1.15)}}' +
      '.r3-load img,.r3-busy img{width:44px;height:44px;object-fit:contain;animation:r3pulse 1.6s ease-in-out infinite}' +
      '@keyframes r3pulse{0%,100%{transform:scale(.88);opacity:.55}50%{transform:scale(1);opacity:1}}' +
      /* пересборка сцены (замена оборудования, поворот бойлера): прежний кадр остаётся на экране, поверх — маленький значок загрузки, без мигания */
      '.r3 canvas.r3-snap{position:absolute;inset:0;z-index:1;transition:opacity .35s ease-out;pointer-events:none}' +
      '.r3-busy{position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:8;display:flex;align-items:center;gap:8px;padding:6px 14px 6px 8px;border-radius:99px;background:rgba(15,23,42,.88);color:#fff;font:12.5px system-ui,Arial,sans-serif;pointer-events:none}' +
      '.r3-busy img{width:26px;height:26px}' +
      '.r3-cube{position:absolute;z-index:2;right:16px;top:16px;width:84px;height:84px;perspective:420px;cursor:pointer;user-select:none}' +
      '.r3-cube .cb{position:absolute;left:21px;top:21px;width:42px;height:42px;transform-style:preserve-3d}' +
      '.r3-cube .f{position:absolute;width:42px;height:42px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.92);border:1px solid #94A3B8;color:#334155;font:600 8.5px system-ui,Arial,sans-serif;letter-spacing:.02em;backface-visibility:hidden;transition:background .1s}' +
      '.r3-cube .f:hover{background:#BFDBFE}' +
      '.r3-lbl{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}' +
      '.r3-hint{position:absolute;right:12px;bottom:10px;font:11px system-ui,Arial,sans-serif;color:#64748B}' +
      /* навигация: «домой» слева от куба, ракурсы 1–N столбиком справа внизу; легенда цветов труб слева внизу */
      /* все кнопки на сцене (домой, ракурсы, помещение, легенда) — одного вида: высота 34, скругление 10, одна рамка и тень, как панель сверху */
      '.r3-home,.r3-views button,.r3-roomb,.r3-leg{border:1px solid rgba(15,23,42,.12);border-radius:10px;background:rgba(255,255,255,.94);color:#334155;box-shadow:0 2px 8px rgba(15,23,42,.12);box-sizing:border-box;font:500 12.5px system-ui,Arial,sans-serif;cursor:pointer;transition:background .12s,color .12s,box-shadow .12s}' +
      '.r3-home{position:absolute;z-index:2;right:106px;top:22px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;padding:0}' +
      '.r3-home svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
      '.r3-views{position:absolute;z-index:2;right:14px;bottom:34px;display:flex;flex-direction:column;gap:6px}' +
      '.r3-views button{width:34px;height:34px;padding:0;font-weight:600;font-size:13px}' +
      '.r3-home:hover,.r3-views button:hover,.r3-roomb:hover,.r3-leg:hover{background:#fff;box-shadow:0 3px 12px rgba(15,23,42,.18)}' +
      '.r3-views button.on{background:#2563EB;border-color:#2563EB;color:#fff}' +
      '.r3-leg{position:absolute;z-index:2;left:12px;bottom:12px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;min-height:34px;padding:6px 12px;user-select:none;max-width:calc(100% - 90px)}' +
      '.r3-leg.off{color:#64748B}' +
      '.r3-leg span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}.r3-leg i{width:16px;height:5px;border-radius:3px}' +
      /* помещение: кнопка с итогом проверки над легендой, панель слева */
      '.r3-roomb{position:absolute;z-index:3;left:12px;bottom:54px;display:flex;align-items:center;gap:8px;height:34px;padding:0 12px}' +
      '.r3-roomb i{width:8px;height:8px;border-radius:50%;background:#16A34A}.r3-roomb.warn i{background:#F59E0B}.r3-roomb.bad i{background:#EF4444}.r3-roomb.bad{color:#B91C1C}.r3-roomb.on{background:#2563EB;border-color:#2563EB;color:#fff}.r3-roomb.on i{box-shadow:0 0 0 2px #fff}' +
      '.r3-room{position:absolute;z-index:6;left:12px;top:70px;bottom:84px;width:330px;overflow:auto;padding:10px 12px 12px;border-radius:12px;background:rgba(15,23,42,.92);color:#fff;font:12.5px/1.35 system-ui,Arial,sans-serif;box-shadow:0 6px 22px rgba(15,23,42,.35)}' +
      '.r3-room .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}.r3-room .hd b{font-size:14px}.r3-room .hd button{border:0;background:none;color:#fff;font-size:20px;cursor:pointer;line-height:1}' +
      '.r3-room .note{opacity:.7;font-size:11.5px;margin-bottom:6px}.r3-room .note.src{opacity:1;padding:6px 8px;border-radius:7px;background:rgba(37,99,235,.28)}.r3-room input:disabled{opacity:.6}.r3-room .sub{margin:9px 0 4px;font-weight:600;opacity:.85}' +
      '.r3-room .gr{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 8px;align-items:end}.r3-room .gr.mv{grid-template-columns:auto auto 1fr auto}.r3-room label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;opacity:.95}' +
      '.r3-room input,.r3-room select{width:100%;height:34px;box-sizing:border-box;padding:0 8px;border:1px solid rgba(255,255,255,.22);border-radius:7px;background:rgba(255,255,255,.1);color:#fff;font:12.5px system-ui,Arial,sans-serif}.r3-room select{padding:0 4px}.r3-room option{color:#0F172A}' +
      '.r3-room .mv button{height:34px;border:0;border-radius:7px;padding:0 12px;background:rgba(255,255,255,.16);color:#fff;font:600 13px system-ui,Arial,sans-serif;cursor:pointer}.r3-room .mv button.on{background:#2563EB}' +
      '.r3-room .ck div{padding:2px 0 2px 14px;position:relative}.r3-room .ck div:before{content:"";position:absolute;left:2px;top:7px;width:8px;height:8px;border-radius:50%;background:#16A34A}.r3-room .ck .warn:before{background:#F59E0B}.r3-room .ck .bad:before{background:#EF4444}' +
      '.r3-room .ck .fx{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}.r3-room .ck button{border:0;border-radius:7px;padding:5px 10px;background:#2563EB;color:#fff;font:600 12px system-ui,Arial,sans-serif;cursor:pointer}' +
      '.r3-room .gr.one{grid-template-columns:1fr}.r3-room .gr.two{grid-template-columns:1fr 1fr}.r3-room .ops div{padding:1px 0;opacity:.92}' +
      '.r3-room .rs{margin-top:10px;width:100%;border:0;border-radius:8px;padding:8px;background:rgba(255,255,255,.16);color:#fff;font:12.5px system-ui,Arial,sans-serif;cursor:pointer}' +
            'body.dark-mode .r3-home,body.dark-mode .r3-views button,body.dark-mode .r3-leg,body.dark-mode .r3-roomb{background:rgba(36,39,44,.92);border-color:rgba(255,255,255,.16);color:#CBD5E1}' +
      'body.dark-mode .r3-views button.on,body.dark-mode .r3-roomb.on{background:#2563EB;border-color:#2563EB;color:#fff}' +
      '.r3-pk{position:absolute;z-index:4;transform:translate(-50%,0);min-width:120px;max-width:170px;text-align:center;padding:7px 10px;border-radius:11px;background:rgba(255,255,255,.92);color:#0F172A;font:12px/1.3 system-ui,Arial,sans-serif;box-shadow:0 4px 16px rgba(15,23,42,.2);cursor:pointer;transition:background .15s,transform .15s}' +
      '.r3-pk b{display:block;font-weight:600;font-size:12px}.r3-pk span{display:block;opacity:.7;margin-top:1px}.r3-pk i{display:inline-block;margin:4px 2px 0;padding:1px 9px;border-radius:99px;background:#2563EB;color:#fff;font-style:normal;font-size:11px}' +
      '.r3-pk.cur i{background:#16A34A}.r3-pk.hv{background:#fff;transform:translate(-50%,0) scale(1.06)}' +
      '.r3-pkbar{position:absolute;top:70px;left:50%;transform:translateX(-50%);z-index:5;display:flex;align-items:center;gap:12px;padding:8px 14px;border-radius:12px;background:rgba(15,23,42,.88);color:#fff;font:13px system-ui,Arial,sans-serif}' +
      '.r3-pkbar button{border:0;border-radius:8px;padding:5px 12px;background:rgba(255,255,255,.16);color:#fff;font:12px system-ui,Arial,sans-serif;cursor:pointer}.r3-pkbar button:hover{background:rgba(255,255,255,.28)}' +
      '.r3-chk{position:absolute;z-index:5;left:12px;top:70px;max-width:340px;padding:8px 10px;border-radius:12px;background:rgba(15,23,42,.9);color:#fff;font:12px system-ui,Arial,sans-serif;box-shadow:0 4px 16px rgba(15,23,42,.3)}' +
      '.r3-chk b{display:block;margin-bottom:4px;font-size:13px}.r3-chk div{padding:2px 0 2px 14px;position:relative}.r3-chk div:before{content:"";position:absolute;left:2px;top:7px;width:8px;height:8px;border-radius:50%}.r3-chk .bad:before{background:#EF4444}.r3-chk .free:before{background:#F59E0B}' +
      '.r3-tg{position:absolute;z-index:5;transform:translate(-50%,-100%);display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:12px;background:rgba(15,23,42,.9);color:#fff;font:12px system-ui,Arial,sans-serif;box-shadow:0 4px 16px rgba(15,23,42,.3)}' +
      '.r3-tg button{width:32px;height:32px;border:0;border-radius:9px;background:#2563EB;color:#fff;font-size:18px;line-height:1;cursor:pointer}.r3-tg button:hover{background:#1D4ED8}.r3-tg button.sw{background:#475569}.r3-tg button.sw:hover{background:#334155}' +
      '.r3-msg{max-width:calc(100% - 24px);white-space:normal;text-align:center}' +
      /* телефон: панель значков в окне занимает верхние ~60 px, куб ракурсов и плашки опускаются под неё, плашки выбора насоса компактнее */
      '@media (max-width:700px){' +
      '.r3-cube{top:104px;right:8px;width:68px;height:68px;perspective:340px}.r3-cube .cb{left:13px;top:13px}' +
      '.r3-pkbar{top:104px;left:8px;right:84px;transform:none;gap:8px;padding:7px 10px;font-size:12.5px}.r3-pkbar span{flex:1;min-width:0}' +
      '.r3-chk{left:8px;top:104px;right:84px;max-width:none}' +
      '.r3-pk{min-width:104px;max-width:148px;padding:6px 8px;font-size:11.5px}.r3-pk i{padding:3px 10px;margin:3px 2px 0;font-size:11px}' +
      '.r3-tg{max-width:calc(100% - 16px)}' +
      '.r3-hint{display:none}' +
      '.r3-home{top:122px;right:80px}.r3-views{bottom:calc(14px + env(safe-area-inset-bottom,0px));right:8px;gap:6px}' +
      '.r3-leg{bottom:calc(12px + env(safe-area-inset-bottom,0px));left:8px;font-size:11.5px;max-width:calc(100% - 64px)}' +
      '.r3-roomb{left:8px;bottom:calc(54px + env(safe-area-inset-bottom,0px))}' +
      '.r3-room{left:0;right:0;top:auto;bottom:0;width:auto;max-height:58%;border-radius:14px 14px 0 0;padding-bottom:calc(12px + env(safe-area-inset-bottom,0px))}' +
      '}';
    document.head.appendChild(st);
  }

  var FACES = [
    ['Спереди', 'translateZ(21px)', [0, 0, 1]], ['Сзади', 'rotateY(180deg) translateZ(21px)', [0, 0, -1]],
    ['Справа', 'rotateY(90deg) translateZ(21px)', [1, 0, 0]], ['Слева', 'rotateY(-90deg) translateZ(21px)', [-1, 0, 0]],
    ['Сверху', 'rotateX(90deg) translateZ(21px)', [0, 1, 0]], ['Снизу', 'rotateX(-90deg) translateZ(21px)', [0, -1, 0]]
  ];

  function build(host, spec) {
    css();
    var wrap = document.createElement('div'); wrap.className = 'r3';
    var snap = SNAP; SNAP = null;
    var LOGO = '<img src="img/logo_hc_flame.png" alt="">';
    // первая загрузка — полноэкранная заставка с логотипом; пересборка поверх готового вида — прежний кадр и значок в углу, картинка не пропадает
    wrap.innerHTML = (snap ? '<div class="r3-busy">' + LOGO + '<span>Обновляю 3D…</span></div>' : '<div class="r3-load">' + LOGO + '<span>Загружаю 3D-модели…</span></div>') +
      '<svg class="r3-lbl"></svg><div class="r3-cube"><div class="cb"></div></div>' +
      '<button type="button" class="r3-home" title="Исходный вид" aria-label="Исходный вид"><svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/></svg></button><div class="r3-views"></div><button type="button" class="r3-roomb"></button><div class="r3-room" style="display:none"></div><div class="r3-leg" style="display:none" title="Цвета контуров: щёлкните, чтобы включить или выключить"></div>' +
      '<div class="r3-tip"></div><div class="r3-msg"></div><div class="r3-hint">Левая кнопка — вращать, зажатое колесо или правая — сдвиг, прокрутка колеса — приблизить</div>';
    if (snap) { snap.className = 'r3-snap'; wrap.appendChild(snap); }
    try { if (window.matchMedia && matchMedia('(pointer:coarse)').matches) wrap.querySelector('.r3-hint').textContent = 'Один палец — вращать, два — сдвиг и приближение'; } catch (e) { }
    var cb = wrap.querySelector('.cb');
    FACES.forEach(function (f, i) {
      var d = document.createElement('div'); d.className = 'f'; d.textContent = f[0]; d.style.transform = f[1]; d.setAttribute('data-i', i); cb.appendChild(d);
    });
    S = { spec: spec, wrap: wrap, host: host, T: null, hid: {}, comps: {}, mode: false, ready: false, raf: 0, pins: {}, lhover: null, coversOpen: KEEP.cov > 0, backOff: KEEP.cov > 1 };
    // модели и ключ расшифровки качаются параллельно с библиотекой; ошибки здесь глотаем — их покажет сама загрузка в setup
    try {
      spec.layers.forEach(function (Ly) { fetchBytes(GLB_DIR + Ly.kind + '_' + Ly.key + '.glb?v=' + GLB_V).catch(function () { }); });
      cryptoKey('room').catch(function () { });
    } catch (e) { }
    return loadLibs().then(function (lib) { return setup(lib); });
  }

  function setup(lib) {
    var T = lib.T, wrap = S.wrap, spec = S.spec;
    S.T = T;
    var r = new T.WebGLRenderer({ antialias: true, alpha: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    wrap.insertBefore(r.domElement, wrap.firstChild);
    var scene = new T.Scene(); scene.background = new T.Color(bgNow());
    var pm = new T.PMREMGenerator(r); scene.environment = pm.fromScene(new lib.RE(), 0.04).texture;
    var cam = new T.PerspectiveCamera(30, 1, 0.05, 60);
    var ctl = new lib.OC(cam, r.domElement); ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.screenSpacePanning = true;
    ctl.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_PAN };      // палец — вращать, два пальца — приблизить и сдвинуть
    // как в Revit: зажатое колесо — сдвиг (листать влево-вправо, вверх-вниз), правая тоже сдвиг, колесо крутится — зум
    ctl.mouseButtons = { LEFT: 0, MIDDLE: 2, RIGHT: 2 };
    r.domElement.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });   // без значка автопрокрутки браузера
    r.domElement.addEventListener('auxclick', function (e) { if (e.button === 1) e.preventDefault(); });
    ctl.minDistance = 0.25; ctl.maxDistance = 14;
    var sun = new T.DirectionalLight(0xffffff, 1.5); sun.position.set(-2.2, 3.2, 3.5); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012; sun.shadow.radius = 4;
    scene.add(sun); scene.add(sun.target);
    S.r = r; S.scene = scene; S.cam = cam; S.ctl = ctl; S.sun = sun; S.ray = new T.Raycaster(); S.root = new T.Group(); scene.add(S.root);
    var dl = new lib.DR(); dl.setDecoderPath(THREE_URL + 'examples/jsm/libs/draco/gltf/');
    var gl = new lib.GL(); gl.setDRACOLoader(dl); S.gl = gl;
    var jobs = spec.layers.map(function (Ly, i) {
      return new Promise(function (res) {
        loadGlb(gl, GLB_DIR + Ly.kind + '_' + Ly.key + '.glb?v=' + GLB_V, function (g) { res({ L: Ly, g: g }); }, function (e) { console.warn('[3D] модель не загрузилась:', Ly.kind + '_' + Ly.key, e && e.message || e); S.why = S.why || String(e && e.message || e); res({ L: Ly, g: null }); });
      });
    });
    // нержавеющие пресс-фитинги по плану труб: угольники, тройники, муфты нужных размеров (room_fit.js); для других систем остаются шарики
    var fb = (window.app && window.app.state && window.app.state.brandMode === 'rommer') ? '_r' : '';
    S.fit = {};
    return Promise.all(jobs).then(function (rs) {
      var miss = [];
      rs.forEach(function (x) { if (!x.g) { miss.push(x.L.kind + '_' + x.L.key); return; } place(x.L, x.g.scene); });
      S.miss = miss;
      stretchLoops();
      applyTankRot();        // поворот бойлера меняет его габарит: ряд режется уже с учётом поворота
      foldSetup();           // не помещается на одной стене — часть оборудования уходит на боковую стену (Г и П)
      // порты узлов (устья с резьбой) известны только после загрузки моделей: по ним труба получает переходник на резьбу, а проверка — места стыка
      S.mouths = collectMouths();
      S.plan = planPipes(spec, T, S.mouths);
      S.bad = spec.rot ? violations(S.plan, T, spec.side === 'l') : [];          // слева от котла проверяются все трассы, а не только новые трубы бойлера
      S.bad = S.bad || [];          // проверка сборки новых труб бойлера: пересечения, углы без фитинга, нехватка прямого участка
      if (S.bad.length) console.warn('[3D] поворот бойлера не собирается:', S.bad.map(function (v) { return v.t + ' ' + (v.msg || ''); }));
      var keys = {}, fj = []; S.plan.places.forEach(function (pl) { keys[pl.key] = 1; });
      Object.keys(keys).forEach(function (k) {
        fj.push(new Promise(function (res) { loadGlb(gl, GLB_DIR + 'fitting_' + k + fb + '.glb', function (g) { S.fit[k] = g.scene; res(); }, function () { res(); }); }));
      });
      return Promise.all(fj);
    }).then(function () {
      var miss = S.miss;
      split(); applyTankRot(); pipes(); wall(); fit(true); bindUi(); S.ready = true; applyPumps(); applyMixPumps();
      var ld = S.wrap.querySelector('.r3-load'); if (ld) { ld.classList.add('out'); setTimeout(function () { if (ld.parentNode) ld.remove(); }, 450); }
      if (miss.length) { msg('Нет 3D-модели: ' + miss.join(', ')); failBanner(miss.length === S.spec.layers.length ? 'Оборудование не загрузилось' : 'Часть оборудования не загрузилась'); }
      loop();
      if (spec.side === 'l') {
        var nb = (S.bad || []).length;
        msg(nb ? 'Бойлер слева от котла: замечаний сборки ' + nb + ', места видны по кнопке «Проверка сборки»' : 'Бойлер слева от котла: пересечений нет, трубы собираются');
        if (nb) console.warn('[3D] бойлер слева не собирается:', S.bad.map(function (v) { return v.t + ' ' + (v.msg || ''); }));
      }
      // прежний кадр уходит плавно, когда новый уже нарисован (первый кадр — в следующем rAF)
      var sn = S.wrap.querySelector('.r3-snap'), bz = S.wrap.querySelector('.r3-busy');
      if (sn || bz) requestAnimationFrame(function () { requestAnimationFrame(function () {
        if (sn) { sn.style.opacity = '0'; setTimeout(function () { sn.remove(); }, 420); }
        if (bz) bz.remove();
      }); });
    });
  }

  // порты узлов: устья резьбовых гнёзд «устье_<размер>[_ВР|НР]» из моделей (tools/render_*_node.py); размер без указания — G3/4
  // (сепаратор). Положение — центр устья в мире; направление трубы берётся по самой трубе
  function collectMouths() {
    var T = S.T, out = [];
    S.root.updateMatrixWorld(true);
    S.root.traverse(function (o) {
      if (!o.isMesh || !/^устье/.test(o.name)) return;
      var m = /^устье_?(\d+?)?(?:_(ВР|НР))?(\d{3})?$/.exec(o.name); if (!m) return;
      var b = new T.Box3().setFromObject(o), c = b.getCenter(new T.Vector3());
      out.push({ P: c, size: m[1] || '34', male: m[2] === 'НР', used: false, name: o.name });
    });
    return out;
  }
  var THR_TXT = { '12': '1/2"', '34': '3/4"', '1': '1"', '114': '1 1/4"', '112': '1 1/2"' };
  var ADP_OK = {};
  [[22, '1', 'M'], [22, '34', 'M'], [22, '34', 'F'], [22, '12', 'M'], [22, '12', 'F'], [28, '1', 'M'], [28, '1', 'F'], [28, '34', 'M'], [28, '34', 'F'],
   [35, '1', 'M'], [35, '1', 'F'], [35, '114', 'M'], [35, '114', 'F'], [42, '112', 'M'], [42, '112', 'F']].forEach(function (a) { ADP_OK['adp_' + a[0] + 'x' + a[1] + '_' + a[2]] = 1; });

  // деталь узла: на своё место, заводские патрубки скрыть, детали разложить по компонентам сметы
  function place(Ly, obj) {
    var T = S.T, host = obj;
    if (Ly.kind === 'dhw' && Ly.fid === 'w0' && Ly.piv) {
      // бойлер на поворотной оси: вертикаль через центр корпуса (в модели x = 0, глубина = радиус + 50 мм от стены), сдвиг по глубине dz
      var pivot = new T.Group(); pivot.position.set(0, 0, Ly.piv); obj.position.set(0, 0, -Ly.piv); pivot.add(obj);
      var hold = new T.Group(); hold.position.set(Ly.off[0], Ly.off[2] + (Ly.dy || 0), Ly.dz || 0); hold.add(pivot);
      S.tankPivot = pivot; S.tankHold = hold; host = hold;
    } else obj.position.set(Ly.off[0], Ly.off[2], 0);     // глубину не сдвигаем: на плоском виде узлы приведены в одну плоскость, а в 3D патрубки лежат на своих расстояниях от стены
    (S.lobj = S.lobj || {})[Ly.fid] = obj;
    S.root.add(host); host.updateMatrixWorld(true);
    var lkey = Ly.kind === 'dhw' && /^ex/.test(Ly.fid || '') ? 'dhw:' + Ly.fid : Ly.kind;
    (S.lbox = S.lbox || {})[lkey] = new T.Box3().setFromObject(host);
    (S.lhost = S.lhost || {})[Ly.fid] = host; (S.lboxHost = S.lboxHost || {})[lkey] = host;
    var zs = Ly.zones || [];
    var hideStub = Ly.kind === 'boiler' || (Ly.kind === 'dhw' && !/^ex/.test(Ly.fid || ''));
    obj.traverse(function (o) {
      if (!o.isMesh) { if (/^port_/.test(o.name)) (S.ports = S.ports || []).push(o); return; }       // метки патрубков бойлера для подписей: идут вместе с корпусом при повороте
      if (hideStub && STUB.test(o.name.replace(/_\d+$/, ''))) { o.visible = false; o.userData.stub = true; return; }
      o.castShadow = true; o.receiveShadow = true;
      // передняя крышка теплоизоляции группы: закрыта по умолчанию, не часть компонентов сметы (щёлкается отдельно)
      if (/^(крышка[_ ]группы|наклейка[_ ]STOUT[_ ]на[_ ]крышке|плашка[_ ]ROMMER[_ ]на[_ ]крышке)/.test(o.name.replace(/_?\d+$/, ''))) { o.userData.cover = Ly.fid; (S.covers = S.covers || []).push(o); o.visible = !S.coversOpen; return; }
      // задняя половина теплоизоляции группы (задняя стенка, боковины, дно, верх): снимается отдельно от крышки, вторым щелчком / вторым нажатием кнопки.
      // Материал свой, со сдвигом глубины назад: на стыках с крышкой и подложкой поверхности лежат в долях миллиметра друг от друга и мерцали
      if (Ly.kind === 'hydro' && /^кожух[_ ](задняя[_ ]стенка|боковая[_ ]стенка|верх|дно)/.test(o.name.replace(/_?\d+$/, ''))) {
        o.userData.shell = Ly.fid; (S.shells = S.shells || []).push(o); o.visible = !S.backOff;
        var shm = (Array.isArray(o.material) ? o.material : [o.material]).map(function (m) { var c = m.clone(); c.polygonOffset = true; c.polygonOffsetFactor = 1; c.polygonOffsetUnits = 1; return c; });
        o.material = Array.isArray(o.material) ? shm : shm[0];
      }
      // сервопривод и его ручка стоят под крышкой группы: при закрытой крышке не видны (syncServos), открылась — появились
      if (Ly.kind === 'hydro' && /^(сервопривод|ручка|указатель|значок[_ ]|точка[_ ]|окошко)/.test(o.name.replace(/_?\d+$/, ''))) { o.userData.servo = Ly.fid; (S.servos = S.servos || []).push(o); }
      // наклейки (логотипы, экраны, шкалы) — прозрачные плоскости в доле миллиметра над корпусом: без тени и со смещением глубины, иначе мерцают
      var m0 = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m0 && m0.transparent && m0.map) { o.castShadow = false; m0.depthWrite = false; m0.polygonOffset = true; m0.polygonOffsetFactor = -2; m0.polygonOffsetUnits = -2; }
      var b = new T.Box3().setFromObject(o), c = b.getCenter(new T.Vector3());
      var lx = c.x - Ly.off[0], lz = c.y - Ly.off[2], best = null, ba = 1e9;
      zs.forEach(function (z) {
        if (lx >= z.x0 && lx <= z.x1 && lz >= z.z0 && lz <= z.z1) { var a = (z.x1 - z.x0) * (z.z1 - z.z0); if (a < ba) { ba = a; best = z; } }
      });
      var key = Ly.kind + '|' + Ly.fid + '|' + (best ? best.root : 'rest');
      o.userData.comp = key; o.userData.box = b;
      (S.comps[key] = S.comps[key] || []).push(o);
    });
  }

  // детали одного класса, лежащие рядом, — одна деталь сметы (насос, группа, кран); разнесённые — разные: прозрачность и подсветка у каждой своя
  function split() {
    var out = {};
    Object.keys(S.comps).forEach(function (key) {
      var arr = S.comps[key], par = arr.map(function (_, i) { return i; }), i, j;
      var f = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      for (i = 0; i < arr.length; i++) for (j = i + 1; j < arr.length; j++) {
        var a = arr[i].userData.box, b = arr[j].userData.box, e = 0.03;
        if (a.min.x - e <= b.max.x && b.min.x - e <= a.max.x && a.min.y - e <= b.max.y && b.min.y - e <= a.max.y && a.min.z - e <= b.max.z && b.min.z - e <= a.max.z) par[f(i)] = f(j);
      }
      var ids = {}, n = 0;
      arr.forEach(function (o, k) {
        var r = f(k); if (ids[r] === undefined) ids[r] = n++;
        var ik = key + '#' + ids[r]; o.userData.comp = ik; (out[ik] = out[ik] || []).push(o);
      });
    });
    S.comps = out;
  }
  function compOf(k) { return k && S.spec.comps[String(k).split('#')[0]]; }
  function tint(k, on) {
    var T = S.T, arr = k && S.comps[k]; if (!arr || S.hid[k]) return;
    arr.forEach(function (o) {
      if (on) {
        if (o.userData.hm) return;
        o.userData.hm = o.material;
        var ms = (Array.isArray(o.material) ? o.material : [o.material]).map(function (m) { var c = m.clone(); c.emissive = new T.Color(0x2563EB); c.emissiveIntensity = 0.55; return c; });
        o.material = Array.isArray(o.material) ? ms : ms[0];
      } else if (o.userData.hm) { o.material = o.userData.hm; o.userData.hm = null; }
    });
  }

  // трубы системы по трассам плоского вида: горизонтали и вертикали на своей глубине от стены
  function psys(m) { return (window.RoomPipe && window.RoomPipe.sys(m)) || { od: 22, k: m === 'ppr' ? 'ppr' : 'ss' }; }

  // ── план труб и фитингов. Без моделей: нужен заранее, чтобы знать, какие glb загружать.
  // Размеры деталей и правила стыка — room_fit.js (паспорт ROMMER): угольник 90° в углу трубы, пара угольников 45° при смещении по глубине,
  // переходной тройник на отводе другого размера, угольник меньшего размера и переходные муфты при стыке разных размеров.
  var GRPS = { sup: 'h', ld: 'h', ret: 'c', lr: 'c' };
  function planPipes(spec, T, mouths) {
    var PS = psys(spec.mat), steel = PS.k === 'ss' && !!window.RoomFit, built = [], places = [], seen = {}, RF = window.RoomFit, MMV = 0.001;
    // подача на 190 мм и обратка на 160 мм разнесены на 30 мм — это под трубу 22 (зазор 6 мм между стенками, пара 45° на сдвиг 28 мм).
    // Магистрали 28 мм и толще (дом от ~250 м²) в 30 мм не расходятся: стояк подачи упирался в обратку, а переход 190 -> 160 у коллектора
    // некуда было поставить. Тогда подача уходит глубже: обратка + наружный диаметр + 12 мм (28 -> 200 мм, 35 -> 207 мм)
    var odMain = 0;
    spec.routes.forEach(function (rt) { if ((rt.role === 'sup' || rt.role === 'ret') && !rt.p3 && rt.z3 == null) odMain = Math.max(odMain, rt.od || PS.od || 0); });
    var supZ = odMain > 22 ? Math.max(ROLE_Z.sup, ROLE_Z.ret + (odMain + 12) / 1000) : ROLE_Z.sup;
    var dirv = function (a, b) { return b.clone().sub(a).normalize(); };
    var perp = function (u) { var v = new T.Vector3().crossVectors(u, Math.abs(u.x) < 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)); return v.normalize(); };
    // точки трассы: первый и последний участки лежат на глубине патрубка (d0, d1), остальное — на глубине своей роли;
    // переход по глубине — в ближайшем к патрубку углу, так что труба входит в патрубок строго по его оси
    var buildPts = function (rt) {
      if (rt.p3) return rt.p3.map(function (q) { return new T.Vector3(q[0], q[1], q[2]); });
      var zp = rt.z3 != null ? rt.z3 : rt.role === 'cw' ? (rt.plane || 100) / 1000 : rt.role === 'sup' ? supZ : (ROLE_Z[rt.role] || 0.1), pp = rt.pp, n = pp.length, pts = [], V = function (i, z) { return new T.Vector3(pp[i][0] / PXM, -pp[i][1] / PXM, z); };
      var d0 = rt.d0 == null ? null : rt.d0, d1 = rt.d1 == null ? null : rt.d1;
      pts.push(V(0, d0 == null ? zp : d0));
      if (n === 2) {
        // труба из двух точек с портами на другой глубине: ступень (пара 45°) делается не на самом конце, а в 5 см от него по трубе,
        // чтобы было где встать угольникам; без этого труба промахивалась мимо порта на разницу глубин
        var L2 = Math.hypot(pp[1][0] - pp[0][0], pp[1][1] - pp[0][1]) / PXM, ux = (pp[1][0] - pp[0][0]) / PXM / (L2 || 1), uy = -(pp[1][1] - pp[0][1]) / PXM / (L2 || 1);
        var W = function (k, z) { return new T.Vector3(pp[0][0] / PXM + ux * k, -pp[0][1] / PXM + uy * k, z); };
        var s0 = Math.min(0.05, L2 / 3);
        if (d0 != null && Math.abs(d0 - zp) > 0.004) { pts[0] = W(0, d0); pts.push(W(s0, d0)); pts.push(W(s0, zp)); } else pts[0] = W(0, zp);
        if (d1 != null && Math.abs(d1 - zp) > 0.004) { pts.push(W(L2 - s0, zp)); pts.push(W(L2 - s0, d1)); pts.push(W(L2, d1)); } else pts.push(W(L2, d1 != null ? d1 : zp));
        return pts.filter(function (pt, i) { return i === 0 || pt.distanceTo(pts[i - 1]) > 1e-4; });
      }
      if (d0 != null && n > 1) { pts.push(V(1, d0)); if (Math.abs(d0 - zp) > 0.004) pts.push(V(1, zp)); } else if (n > 1) pts.push(V(1, zp));
      for (var q = 2; q < n - 1; q++) pts.push(V(q, zp));
      if (n > 2) {
        if (d1 != null) { if (Math.abs(d1 - zp) > 0.004) { pts.push(V(n - 2, zp)); } pts.push(V(n - 2, d1)); pts.push(V(n - 1, d1)); }
        else { pts.push(V(n - 2, zp)); pts.push(V(n - 1, zp)); }
      }
      return pts.filter(function (pt, i) { return i === 0 || pt.distanceTo(pts[i - 1]) > 1e-4; });
    };
    // трасса, которая доходит до конца магистрали и возвращается по ней назад к ответвлению, — на деле две трубы: магистраль и ответвление от её середины
    // (на плоском виде это одна ломаная, а в 3D возврат ложился бы трубой на трубу и давал угол без фитинга); ответвление встаёт на тройник
    (function () {
      var out = [];
      spec.routes.forEach(function (rt) {
        if (rt.p3 || !rt.pp || rt.pp.length < 4) { out.push(rt); return; }
        var cut = -1, i;
        for (i = 1; i < rt.pp.length - 1 && cut < 0; i++) {
          var a = rt.pp[i - 1], b = rt.pp[i], c = rt.pp[i + 1], x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = c[0] - b[0], y2 = c[1] - b[1];
          if (Math.abs(x1 * y2 - y1 * x2) < 1e-6 * (Math.hypot(x1, y1) * Math.hypot(x2, y2) + 1) && x1 * x2 + y1 * y2 < 0) cut = i;
        }
        if (cut < 0) { out.push(rt); return; }
        var r1 = {}, r2 = {};
        Object.keys(rt).forEach(function (q) { r1[q] = rt[q]; r2[q] = rt[q]; });
        r1.pp = rt.pp.slice(0, cut + 1); r1.d1 = null;
        r2.pp = rt.pp.slice(cut + 1); r2.d0 = null;
        out.push(r1, r2);
      });
      spec.routes = out;
    })();
    spec.routes.forEach(function (rt) { var od = rt.od || PS.od; built.push({ rt: rt, pts: buildPts(rt), cut: [], rad: od / 2000, s: od, nom: rt.nom || od, ok: steel && RF.ok(od) }); });
    if (S.fold) built.forEach(function (r) { r.pts = S.fold.pts(r.pts); });       // угловая расстановка: точки труб — тем же поворотом, что и узлы
    var put = function (key, P, u, v, tag, sc) {
      var k = key + '|' + P.x.toFixed(3) + '|' + P.y.toFixed(3) + '|' + P.z.toFixed(3) + (tag || '');
      if (seen[k]) return; seen[k] = 1; places.push({ key: key, P: P.clone(), u: u.clone(), v: v.clone(), sc: sc || 1 });
    };
    // муфты на плече: от торца раструба узла наружу по направлению dir, большой раструб — к узлу или от него
    var putArm = function (P, dir, tip, cps) {
      cps.forEach(function (c) {
        var cen = tip + c.from + c.len / 2, u = c.bigOut ? dir : dir.clone().negate();
        put(c.key, P.clone().add(dir.clone().multiplyScalar(cen * MMV)), u, perp(u), '#' + cen);
      });
    };
    var cutAt = function (r, i) { return r.cut[i] || 0; };
    {
      // 1) смещение по глубине: пара угольников 45° вместо ножки под 90°. У ППР, металлопластика и стабильной трубы фитингов нет
      // (угол — изгиб трубы), но место перехода выбирается так же: иначе стояк на глубине порта проходит сквозь магистраль
      built.forEach(function (r) {
        if (!(r.ok || (!steel && r.s > 0)) || r.rt.p3) return;     // трассы повёрнутого бойлера уже с готовыми углами: заход на патрубок по его оси, а не косой отвод
        var e45 = r.ok ? RF.e45(r.s) : null, c45 = e45 ? e45.cut * MMV : r.s * 0.6 * MMV, c90 = e45 ? RF.elbow(r.s, r.s).armA.cut * MMV : r.s * MMV, pts = r.pts, i = 1, guard = 0;
        while (i < pts.length - 1 && guard++ < 20) {
          var P = pts[i], Q = pts[i + 1], dl = Q.clone().sub(P), D = Math.abs(dl.z), hasB = i + 2 < pts.length;
          if (D < (2 * c45 + 0.01) / Math.SQRT2 || Math.abs(dl.x) + Math.abs(dl.y) > 0.002) { i++; continue; }
          var ad = dirv(pts[i - 1], P), bd = hasB ? dirv(Q, pts[i + 2]) : null;
          if (Math.abs(ad.z) > 0.02 || (bd && Math.abs(bd.z) > 0.02)) { i++; continue; }
          var perpC = bd ? Math.abs(ad.dot(bd)) < 0.02 : true, s0 = perpC ? c90 + c45 + 0.01 : c45 + 0.02, tail = c45 + c90 + 0.01;
          var Lb = hasB ? Q.distanceTo(pts[i + 2]) : 0, La = P.distanceTo(pts[i - 1]), J1, J2;
          // пара 45° со своим диагональным отрезком не должна ложиться на чужую трубу или фитинг: сдвигаем её вдоль участка шагом 10 мм,
          // пока диагональ и оба угольника не освободятся (труба не пересекает фитинг и другую трубу, сборка физически возможна)
          var jogTry = function (after, off) {
            var a1, a2;
            if (after) { a1 = P.clone().add(bd.clone().multiplyScalar(s0 + off)); a2 = Q.clone().add(bd.clone().multiplyScalar(s0 + D + off)); }
            else { a1 = P.clone().sub(ad.clone().multiplyScalar(s0 + D + off)); a2 = Q.clone().sub(ad.clone().multiplyScalar(s0 + off)); }
            return [a1, a2];
          };
          // участки трубы по обе стороны пары (до первого угольника и после второго) тоже не должны ложиться на чужую трубу: стояк на другой глубине
          // проходит мимо магистрали с зазором не меньше 6 мм между стенками, иначе пару надо увести за магистраль
          var jogLegs = function (after, jj) {
            return after ? [[P, jj[0]], [jj[1], hasB ? pts[i + 2] : jj[1]]] : [[pts[i - 1], jj[0]], [jj[1], Q]];
          };
          var legFree = function (A, B) {
            if (A.distanceTo(B) < 1e-4) return true;
            return built.every(function (o) {
              if (o === r) return true;
              for (var kq = 0; kq < o.pts.length - 1; kq++) {
                var C1 = o.pts[kq], C2 = o.pts[kq + 1];
                if (ptSeg(A, C1, C2) < 0.012 || ptSeg(B, C1, C2) < 0.012 || ptSeg(C1, A, B) < 0.012 || ptSeg(C2, A, B) < 0.012) continue;      // стык
                if (segDist(A, B, C1, C2) < r.rad + o.rad + 0.006) return false;
              }
              return true;
            });
          };
          var jogFree = function (a1, a2, legs) {
            return built.every(function (o) {
              if (o === r) return true;
              for (var kq = 0; kq < o.pts.length - 1; kq++) {
                var C1 = o.pts[kq], C2 = o.pts[kq + 1];
                if (segDist(a1, a2, C1, C2) < r.rad + o.rad + 0.012) return false;
                if (ptSeg(a1, C1, C2) < o.rad + 0.019 || ptSeg(a2, C1, C2) < o.rad + 0.019) return false;      // корпус пресс-фитинга 22 — радиус около 17 мм
              }
              return true;
            }) && legs.every(function (lg) { return legFree(lg[0], lg[1]); });
          };
          var pickJog = function (after, room) {
            for (var off = 0; off <= room; off += 0.01) { var jj = jogTry(after, off); if (jogFree(jj[0], jj[1], jogLegs(after, jj))) return jj; }
            return null;
          };
          var jg = null, jAfter = false;
          if (hasB && Lb >= s0 + D + tail) { jg = pickJog(true, Lb - (s0 + D + tail)); jAfter = !!jg; }
          if (!jg && La >= s0 + D + tail) jg = pickJog(false, La - (s0 + D + tail));
          if (!jg && hasB && Lb >= s0 + D + tail) { jg = jogTry(true, 0); jAfter = true; }      // свободного места нет: ставим как раньше, проверка сборки покажет нарушение
          else if (!jg && La >= s0 + D + tail) jg = jogTry(false, 0);
          if (jg) {
            J1 = jg[0]; J2 = jg[1];
            if (jAfter) pts.splice(i + 1, 1, J1, J2); else pts.splice(i, 1, J1, J2);
            J1.jg = 1; J2.jg = 2; i += 3;
          } else i++;
        }
        if (!e45) return;
        pts.forEach(function (p, k) { if (p.jg) r.cut[k] = c45; });
        pts.forEach(function (p, k) {
          if (p.jg !== 1) return;
          var J1p = pts[k], J2p = pts[k + 1];
          put(e45.key, J1p, dirv(J1p, pts[k - 1]), dirv(J1p, J2p), 'a');
          put(e45.key, J2p, dirv(J2p, J1p), dirv(J2p, pts[k + 2]), 'b');
        });
      });
      // 2) углы внутри трассы: угольник 90° размера трубы
      built.forEach(function (r) {
        if (!r.ok) return;
        var el = RF.elbow(r.s, r.s), c = el.armA.cut * MMV, pts = r.pts, n = pts.length;
        for (var j = 1; j < n - 1; j++) {
          if (r.cut[j]) continue;
          var a = dirv(pts[j - 1], pts[j]), b = dirv(pts[j], pts[j + 1]);
          if (Math.abs(a.dot(b)) > 0.02) continue;
          if (pts[j].distanceTo(pts[j - 1]) < cutAt(r, j - 1) + c + 0.003 || pts[j].distanceTo(pts[j + 1]) < c + 0.003) continue;
          r.cut[j] = c; put(el.key, pts[j], a.clone().negate(), b);
        }
      });
      // 3) концы трасс: тройник на чужой трубе, угольник на стыке двух концов (при разных размерах — меньшего размера и муфты)
      built.forEach(function (r) {
        var n = r.pts.length; if (n < 2 || !r.ok) return;
        [0, n - 1].forEach(function (e) {
          if (r.cut[e]) return;
          var P = r.pts[e], nb = e === 0 ? 1 : n - 2, nd = dirv(P, r.pts[nb]);
          built.some(function (o) {
            if (o === r || !o.ok || GRPS[o.rt.role] !== GRPS[r.rt.role]) return false;
            var m = o.pts.length, oe, k;
            for (oe = 0; oe < 2; oe++) {                      // конец к концу
              var oi = oe ? m - 1 : 0, onb = oe ? m - 2 : 1;
              if (o.pts[oi].distanceTo(P) > 0.004 || o.cut[oi]) continue;
              var od = dirv(P, o.pts[onb]);
              if (Math.abs(nd.dot(od)) > 0.02) continue;
              var el = RF.elbow(r.s, o.s); if (!el) continue;
              var cr = el.armA.cut * MMV, co = el.armB.cut * MMV;
              if (P.distanceTo(r.pts[nb]) < cr + cutAt(r, nb) + 0.003 || P.distanceTo(o.pts[onb]) < co + cutAt(o, onb) + 0.003) continue;
              r.cut[e] = cr; o.cut[oi] = co; put(el.key, P, nd, od);
              putArm(P, nd, el.tip, el.armA.cps); putArm(P, od, el.tip, el.armB.cps);
              return true;
            }
            for (k = 0; k < m - 1; k++) {                      // конец в середину чужой трубы
              var A = o.pts[k], B = o.pts[k + 1], ab = B.clone().sub(A), L2 = ab.lengthSq(); if (L2 < 1e-8) continue;
              var t = P.clone().sub(A).dot(ab) / L2; if (t < 0.02 || t > 0.98) continue;
              var Q = A.clone().add(ab.clone().multiplyScalar(t)); if (Q.distanceTo(P) > 0.004) continue;
              var td = ab.clone().normalize(); if (Math.abs(nd.dot(td)) > 0.02) continue;
              var te = RF.tee(o.s, r.s); if (!te) continue;
              var ct = te.cut * MMV;
              if (P.distanceTo(r.pts[nb]) < ct + cutAt(r, nb) + 0.003) continue;
              r.cut[e] = ct; put(te.key, P, td, nd);
              putArm(P, nd, te.tip, te.cps);
              return true;
            }
            return false;
          });
        });
      });
    }
    // 4) концы труб на резьбовых портах узлов: переходник ВПр-НР (порт с гнездом ВР) или ВПр-ВР (порт с наружной резьбой) по каталогу SSS-2021/2022;
    // переходник ввинчивается в порт, торец трубы уходит в раструб на 13 мм от плоскости устья
    // у ППР, металлопластика и стабильной трубы трубы толще (22 -> Ø32, Ø26, Ø25): переходник на порту берётся по логическому типоразмеру трассы
    // (модель одна на все системы), остальные стыки этих систем остаются без фитингов (угол - скруглённый изгиб)
    if (RF && mouths) {
      built.forEach(function (r) {
        var nm = r.nom || r.s;
        if (!(r.ok || (!steel && RF.ok(nm)))) return;
        var n = r.pts.length;
        [0, n - 1].forEach(function (e) {
          if (r.cut[e] || n < 2) return;
          var P = r.pts[e], mo = null, md = 0.02;
          mouths.forEach(function (q) { var d = q.P.distanceTo(P); if (d < md && !q.used) { md = d; mo = q; } });
          if (!mo) return;
          var key = 'adp_' + nm + 'x' + mo.size + '_' + (mo.male ? 'F' : 'M');
          if (!ADP_OK[key]) return;
          var u = dirv(P, r.pts[e === 0 ? 1 : n - 2]);
          r.cut[e] = 0.013; mo.used = true; mo.adp = key;
          put(key, P, u, perp(u), '#adp');
        });
      });
    }
    return { built: built, places: places, PS: PS, steel: steel };
  }

  // ── проверка сборки: трасса, которую нельзя собрать из фитингов каталога, не показывается (сфера на углу — не деталь каталога).
  // Проверяются только трассы с p3 (новые трубы повёрнутого бойлера): угол без угольника, участок короче суммы вылетов двух фитингов
  // (труба не помещается между раструбами), пересечение с чужой трубой (зазор меньше 6 мм между стенками).
  function segDist(p1, q1, p2, q2) {
    var d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), s, t;
    if (a < 1e-12 && e < 1e-12) return r.length();
    if (a < 1e-12) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
    else {
      var c = d1.dot(r);
      if (e < 1e-12) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else {
        var b = d1.dot(d2), den = a * e - b * b;
        s = den > 1e-12 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
      }
    }
    return p1.clone().add(d1.multiplyScalar(s)).distanceTo(p2.clone().add(d2.multiplyScalar(t)));
  }
  function ptSeg(p, a, b) {
    var ab = b.clone().sub(a), L2 = ab.lengthSq(), t = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / L2));
    return p.distanceTo(a.clone().add(ab.multiplyScalar(t)));
  }
  // all = true: проверить и все трассы (а не только новые трубы бойлера) — для отладки и сверки раскладки по глубине
  function violations(plan, T, all) {
    var bad = [], B = plan.built, HUB = 0.020;
    B.forEach(function (b, bi) {
      if (!all && !b.rt.p3) return;
      var pts = b.pts, n = pts.length, j;
      if (plan.steel && b.ok && b.rt.p3) {
        for (j = 1; j < n - 1; j++) if (!b.cut[j]) bad.push({ t: 'corner', ri: bi, p: pts[j].clone(), msg: 'Угол трубы без фитинга (труба просто изогнута)' });
        for (j = 0; j < n - 1; j++) { var L = pts[j].distanceTo(pts[j + 1]), need = (b.cut[j] || 0) + (b.cut[j + 1] || 0); if (L < need) bad.push({ t: 'short', ri: bi, p: pts[j].clone().add(pts[j + 1]).multiplyScalar(0.5), msg: 'Участок трубы ' + Math.round(L * 1000) + ' мм короче вылетов фитингов (' + Math.round(need * 1000) + ' мм): не собрать' }); }
      }
      B.forEach(function (o, oi) {
        if (oi === bi || (all && oi < bi)) return;
        var ends = [pts[0], pts[n - 1]], oe = [o.pts[0], o.pts[o.pts.length - 1]];
        if (ends.some(function (e) { return oe.some(function (q) { return e.distanceTo(q) < 0.006; }); })) return;      // трассы сходятся в одной точке: стык, не пересечение
        for (j = 0; j < n - 1; j++) for (var k = 0; k < o.pts.length - 1; k++) {
          var A1 = pts[j], A2 = pts[j + 1], C1 = o.pts[k], C2 = o.pts[k + 1];
          if (ptSeg(A1, C1, C2) < 0.012 || ptSeg(A2, C1, C2) < 0.012 || ptSeg(C1, A1, A2) < 0.012 || ptSeg(C2, A1, A2) < 0.012) continue;      // стык: конец одной трубы лежит на другой
          var d = segDist(A1, A2, C1, C2), lim = b.rad + o.rad + 0.006;
          if (d < lim) bad.push({ t: 'cross', ri: bi, other: oi, at: [j, k], p: A1.clone().add(A2).multiplyScalar(0.5), msg: 'Трубы пересекаются или стоят вплотную: ' + Math.round(d * 1000) + ' мм между осями, нужно не меньше ' + Math.round(lim * 1000) });
        }
      });
    });
    return bad;
  }

  // ── проверка правильности сборки (кнопка «Проверка сборки»): подсветка красным мест, где собрать нельзя или нечем:
  // труба никуда не подключена, на резьбовом порту нет переходника, угол без фитинга, труба пересекает трубу, участок короче вылетов фитингов;
  // жёлтым — свободные порты оборудования (не ошибка, но не подключены)
  function assemblyIssues() {
    var T = S.T, plan = S.plan, B = plan.built, out = [], socks = [];
    S.root.traverse(function (o) {
      if (o.isMesh && o.visible && /^(раструб|кольцо_пресс|труба)/.test(o.name)) socks.push(new T.Box3().setFromObject(o));     // раструб переходника или труба-выпуск самого узла
    });
    var onPipe = function (P, skip) {
      return B.some(function (o, oi) {
        if (oi === skip) return false;
        for (var k = 0; k < o.pts.length - 1; k++) if (ptSeg(P, o.pts[k], o.pts[k + 1]) < 0.012) return true;
        return false;
      });
    };
    B.forEach(function (b, bi) {
      var n = b.pts.length;
      [0, n - 1].forEach(function (e) {
        var P = b.pts[e];
        if (b.cut[e] || onPipe(P, bi)) return;                                     // фитинг или другая труба
        if (socks.some(function (bx) { return bx.distanceToPoint(P) < 0.035; })) return;     // раструб переходника в самой модели узла
        var mo = null; (S.mouths || []).forEach(function (q) { if (q.P.distanceTo(P) < 0.02) mo = q; });
        if (mo) out.push({ lvl: 'bad', P: P.clone(), text: 'На порту ' + portThrText(mo) + ' нет переходника на трубу Ø' + b.s });
        else out.push({ lvl: 'bad', P: P.clone(), text: 'Труба Ø' + b.s + ' никуда не подключена' });
      });
    });
    (S.mouths || []).forEach(function (q) {
      if (q.used) return;
      var near = B.some(function (b) { return b.pts.some(function (p) { return p.distanceTo(q.P) < 0.03; }); });
      if (!near) out.push({ lvl: 'free', P: q.P.clone(), text: 'Свободный порт ' + portThrText(q) });
    });
    violations(plan, T, true).forEach(function (v) { out.push({ lvl: 'bad', P: v.p || null, text: v.msg }); });
    return out.filter(function (x) { return x.P; });
  }
  function portThrText(q) { return 'Rp ' + (THR_TXT[q.size] || q.size) + (q.male ? ' (НР)' : ' (ВР)'); }
  function clearChk() {
    if (S.chk) { S.root.remove(S.chk); S.chk = null; }
    var el = S.wrap.querySelector('.r3-chk'); if (el) el.remove();
  }
  function showChk() {
    var T = S.T, list = assemblyIssues(), g = new T.Group(), bad = list.filter(function (x) { return x.lvl === 'bad'; }).length;
    list.forEach(function (it) {
      var col = it.lvl === 'bad' ? 0xEF4444 : 0xF59E0B;
      var m = new T.Mesh(new T.SphereGeometry(0.03, 20, 14), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthTest: false }));
      m.position.copy(it.P); m.renderOrder = 999; m.userData.chk = true; g.add(m);
      var r = new T.Mesh(new T.TorusGeometry(0.036, 0.003, 8, 32), new T.MeshBasicMaterial({ color: col, depthTest: false }));
      r.position.copy(it.P); r.renderOrder = 1000; g.add(r);
    });
    S.root.add(g); S.chk = g;
    var el = document.createElement('div'); el.className = 'r3-chk';
    el.innerHTML = '<b>' + (bad ? 'Замечаний: ' + bad : 'Ошибок сборки нет') + (list.length > bad ? ', свободных портов: ' + (list.length - bad) : '') + '</b>' +
      list.slice(0, 12).map(function (x) { return '<div class="' + x.lvl + '">' + esc(x.text) + '</div>'; }).join('') + (list.length > 12 ? '<div>… ещё ' + (list.length - 12) + '</div>' : '');
    S.wrap.appendChild(el);
    return { msg: bad ? 'Проверка сборки: ' + bad + ' замечаний, места подсвечены красным' : 'Проверка сборки: все трубы подключены, пересечений нет' };
  }
  function checkOn() { return !!(S && S.chk); }

  // трубы системы по трассам плоского вида: горизонтали и вертикали на своей глубине от стены; концы — по плану фитингов (труба входит в раструб)
  function pipes() {
    var T = S.T, plan = S.plan, steel = plan.steel;
    var hex = (window.RoomPipe && window.RoomPipe.hex[plan.PS.k]) || 0xC9CFD5;
    var matSys = new T.MeshStandardMaterial({ color: hex, metalness: steel ? 0.92 : plan.PS.k === 'mp' ? 0.3 : 0.0, roughness: steel ? 0.28 : plan.PS.k === 'mp' ? 0.4 : 0.55 });
    var cmats = {}, colMat = function (role) { return cmats[role] || (cmats[role] = new T.MeshStandardMaterial({ color: ROLE_COL[role] || 0x888888, metalness: 0.05, roughness: 0.42 })); };
    S.segs = [];
    var g = new T.Group(); g.name = 'pipes';
    plan.built.forEach(function (bt) {
      var rt = bt.rt, pts = bt.pts;
      var band = new T.MeshStandardMaterial({ color: ROLE_COL[rt.role] || 0x888888, metalness: 0.1, roughness: 0.5 });
      var mat = PCOL ? colMat(rt.role) : matSys;
      for (var i = 0; i < pts.length - 1; i++) {
        var a0 = pts[i], b0 = pts[i + 1], dv = b0.clone().sub(a0).normalize(), a = a0, b = b0;
        if (a0.distanceTo(b0) < 1e-4) continue;
        var sgo = { role: rt.role, ri: S.spec.routes.indexOf(rt), a: a0.clone(), b: b0.clone() }; (S.segs = S.segs || []).push(sgo);
        if (bt.cut[i]) a = a0.clone().add(dv.clone().multiplyScalar(bt.cut[i]));       // труба входит в раструб фитинга, а не торчит сквозь изгиб
        if (bt.cut[i + 1]) b = b0.clone().sub(dv.clone().multiplyScalar(bt.cut[i + 1]));
        var len = a.distanceTo(b); if (len < 1e-4 || a.clone().sub(b).dot(dv) > 0) continue;
        var cy = new T.Mesh(new T.CylinderGeometry(bt.rad, bt.rad, len, 20, 1), mat);
        cy.position.copy(a).add(b).multiplyScalar(0.5);
        cy.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dv);
        cy.castShadow = true; cy.receiveShadow = true; cy.userData.pipe = rt.role; cy.userData.seg = sgo; g.add(cy);
        if (!PCOL) for (var d = 0.12; d < len - 0.08; d += 0.26) {          // цветные ленты-маркеры потока: красная — подача, синяя — обратка
          var ring = new T.Mesh(new T.CylinderGeometry(bt.rad * 1.12, bt.rad * 1.12, 0.012, 20, 1), band);
          ring.position.copy(a).add(dv.clone().multiplyScalar(d)); ring.quaternion.copy(cy.quaternion); g.add(ring);
        }
      }
      for (var j = 1; j < pts.length - 1; j++) { if (bt.cut[j]) continue; var sp = new T.Mesh(new T.SphereGeometry(steel ? bt.rad : bt.rad * 1.12, 20, 14), mat); sp.position.copy(pts[j]); sp.castShadow = true; g.add(sp); }
    });
    // ППР, металлопластик, стабильная труба: у угла и у отвода от магистрали фитинг виден муфтой-раструбом на каждом плече (штатные детали этих систем
    // отдельных моделей не имеют): на углу - по муфте на оба плеча, у отвода - муфта на магистрали и на самом отводе
    if (!steel) {
      var hexN = (window.RoomPipe && window.RoomPipe.hex[plan.PS.k]) || 0xC9CFD5;
      var cm = new T.MeshStandardMaterial({ color: hexN, metalness: plan.PS.k === 'mp' ? 0.35 : 0.0, roughness: plan.PS.k === 'mp' ? 0.35 : 0.5 });
      var collar = function (P, dir, len, r, centered, role) {
        var c = new T.Mesh(new T.CylinderGeometry(r, r, len, 24, 1), PCOL && role ? colMat(role) : cm);
        c.position.copy(P).add(dir.clone().multiplyScalar(centered ? 0 : len / 2));
        c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
        c.castShadow = true; c.receiveShadow = true; g.add(c);
      };
      plan.built.forEach(function (bt, bi) {
        var pts = bt.pts, n2 = pts.length, rc = bt.rad * 1.22, j2;
        for (j2 = 1; j2 < n2 - 1; j2++) {
          if (bt.cut[j2]) continue;
          collar(pts[j2], pts[j2 - 1].clone().sub(pts[j2]).normalize(), 0.04, rc, false, bt.rt.role);
          collar(pts[j2], pts[j2 + 1].clone().sub(pts[j2]).normalize(), 0.04, rc, false, bt.rt.role);
        }
        [0, n2 - 1].forEach(function (e) {
          if (n2 < 2 || bt.cut[e]) return;
          var P = pts[e], hit = null;
          plan.built.forEach(function (o, oi) {
            if (hit || oi === bi) return;
            for (var k = 0; k < o.pts.length - 1; k++) if (o.pts[k].distanceTo(P) > 0.01 && o.pts[k + 1].distanceTo(P) > 0.01 && ptSeg(P, o.pts[k], o.pts[k + 1]) < 0.012) { hit = { o: o, k: k }; return; }
          });
          if (!hit) return;
          collar(P, hit.o.pts[hit.k + 1].clone().sub(hit.o.pts[hit.k]).normalize(), 0.07, hit.o.rad * 1.22, true, hit.o.rt.role);
          collar(P, pts[e === 0 ? 1 : n2 - 2].clone().sub(P).normalize(), 0.045, rc, false, bt.rt.role);
        });
      });
    }
    var n = 0;
    plan.places.forEach(function (pl) {
      var src = S.fit && S.fit[pl.key]; if (!src) return;
      var o = src.clone(true), U = pl.u, V = pl.v;
      if (/^e45_/.test(pl.key)) {              // угольник 45°: плечи в модели — вдоль +X и под 135° к нему; приводим к осям мира
        var c = Math.cos(Math.PI / 4), Y = V.clone().add(U.clone().multiplyScalar(c)).multiplyScalar(1 / Math.sin(Math.PI / 4));
        if (Y.lengthSq() < 1e-6) return;
        V = Y.normalize();
      }
      var w = new T.Vector3().crossVectors(U, V);
      o.matrixAutoUpdate = true; o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(U, V, w)); o.position.copy(pl.P);
      if (pl.sc && pl.sc !== 1) o.scale.setScalar(pl.sc);
      o.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      g.add(o); n++;
    });
    S.fitCount = n;
    S.root.add(g); S.pipeGroup = g;
    legend();
  }
  // легенда цветов: только роли, что есть в этой сборке (обратка бойлера рисуется как обратка)
  function legend() {
    var el = S.wrap.querySelector('.r3-leg'); if (!el) return;
    if (!S.plan.built.length) { el.style.display = 'none'; return; }
    el.classList.toggle('off', !PCOL);
    if (!PCOL) { el.innerHTML = '<span><i style="background:linear-gradient(90deg,#E53935 33%,#1E88E5 33% 66%,#F57C00 66%)"></i>Цвета контуров</span>'; el.style.display = ''; return; }
    var has = {}; S.plan.built.forEach(function (bt) { has[bt.rt.role === 'lr' ? 'ret' : bt.rt.role] = 1; });
    el.innerHTML = ROLE_NAME.filter(function (r) { return has[r[0]]; }).map(function (r) { return '<span><i style="background:#' + ('00000' + ROLE_COL[r[0]].toString(16)).slice(-6) + '"></i>' + r[1] + '</span>'; }).join('');
    el.style.display = el.innerHTML ? '' : 'none';
  }
  // переключение цветов: трубы строятся заново по тому же плану, видимость группы (скрыта на время выбора насоса) сохраняется
  function setPcol(on) {
    PCOL = !!on; try { localStorage.setItem('rv3d:pcol', PCOL ? '1' : '0'); } catch (e) { }
    if (!S || !S.ready || !S.pipeGroup) return;
    var old = S.pipeGroup, vis = old.visible;
    S.root.remove(old);
    old.traverse(function (o) { if (o.isMesh && o.geometry && /^(Cylinder|Sphere)Geometry$/.test(o.geometry.type)) o.geometry.dispose(); });          // фитинги — клоны общих моделей, их не трогаем
    pipes(); S.pipeGroup.visible = vis;
  }

  // стена и пол: светло-серый фон по размеру сцены, как на кадрах
  // фон: светлая тема - белый, ночная - тёмный; стена из материала (кирпич, блоки, брус) - выбор в RoomView (state.roomWall)
  function bgNow() { return (window.RoomView && window.RoomView.isDark && window.RoomView.isDark()) ? 0x24272C : 0xFFFFFF; }
  // Отделка комнаты: внутренние грани стен — материал из RoomView (кирпич, блоки, брус) или ровная светлая стена; срезы стен и плиты пола —
  // тёмные, как разрез на чертеже. Плитка материала у каждого куска стены своя, но со сдвигом по мировым координатам: швы кладки
  // продолжаются через проёмы окна и двери
  function applyWall() {
    if (!S || !S.wallMesh) return;
    var T = S.T, RV = window.RoomView, dk = !!(RV && RV.isDark && RV.isDark()), kind = (RV && RV.wallKind && A) ? RV.wallKind(A) : 'off';
    S.scene.background = new T.Color(bgNow());
    var TL = 1.28, cv = kind !== 'off' && RV && RV.wallTile ? RV.wallTile(kind, dk) : null;
    var cut = S.room.cutMat;
    cut.color.set(dk ? 0x15171A : 0x5B6068); S.room.revMat.color.set(dk ? 0x3A3E45 : 0xE4E6E9);
    S.room.parts.forEach(function (pt) {
      var m = pt.mesh.material[pt.idx];
      if (m !== cut) { if (m.map) m.map.dispose(); m.dispose(); }
      var o = { roughness: 0.95, metalness: 0, toneMapped: false };
      if (cv) {
        var tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.anisotropy = 8;
        // u идёт вдоль оси вперёд (sg > 0) или назад (sg < 0): повтор со знаком, сдвиг от мирового начала — кладка без разрыва между кусками
        tx.repeat.set(pt.sg * pt.uL / TL, pt.vL / TL);
        tx.offset.set((pt.sg > 0 ? pt.uA : pt.uA + pt.uL) / TL, pt.vA / TL);
        o.map = tx; o.color = 0xC8C8C8;
      } else o.color = dk ? 0x30343A : 0xE3E5E8;          // ровная стена светлее пола, но не сливается с белым фоном
      pt.mesh.material[pt.idx] = new T.MeshStandardMaterial(o);
    });
    var fm = S.room.floor.material[2]; if (fm !== cut) fm.dispose();
    S.room.floor.material[2] = new T.MeshStandardMaterial({ color: dk ? 0x1E2024 : 0xC9CDD2, roughness: 0.9, metalness: 0, toneMapped: false });
    S.wrap.style.background = '#' + ('000000' + bgNow().toString(16)).slice(-6);
  }
  // Петли тёплого пола у коллектора, сдвинутого вверх или вниз, должны доходить до пола: труба петли растягивается по вертикали, а колено с горизонтальным
  // участком, фиксатор 90° и втулка опускаются вместе с её нижним концом. Пол - на 8 см ниже самой нижней детали остального оборудования (как у wall()).
  // уровень пола: напольный бойлер стоит на полу (низ его модели), без бойлера — 8 см ниже самой нижней детали настенного оборудования
  function floorLevel(y0) { var d = S.lbox && S.lbox.dhw; return d && !d.isEmpty() ? Math.min(d.min.y, y0) : y0 - 0.08; }
  function stretchLoops() {
    var T = S.T, others = Object.keys(S.lbox || {}).filter(function (k) { return k !== 'ufhmix'; });
    if (!others.length || !S.lobj) return;
    var y0 = Infinity; others.forEach(function (k) { y0 = Math.min(y0, S.lbox[k].min.y); });
    S.floorY = floorLevel(y0);
    var VER = /^труба_петли(\.?\d+|_\d+)?$/, LOW = /^(труба_петли,_отвод|фиксатор_90|втулка)(\.?\d+|_\d+)?$/;      // three.js убирает точку из имён: «труба петли.001» приходит как «труба_петли001»
    S.spec.layers.forEach(function (Ly) {
      var obj = Ly.kind === 'ufhmix' && S.lobj[Ly.fid]; if (!obj) return;
      obj.updateMatrixWorld(true);
      var ver = [], low = [], run = Infinity, b = new T.Box3();
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        if (VER.test(o.name)) ver.push(o);
        else if (LOW.test(o.name)) { low.push(o); if (/отвод/.test(o.name)) run = Math.min(run, b.setFromObject(o).min.y); }
      });
      if (!ver.length || run === Infinity) return;
      var d = run - S.floorY;                                   // на сколько опустить нижний конец петли (м); меньше нуля - поднять
      var lmin = Infinity; ver.forEach(function (o) { var bb = b.setFromObject(o); lmin = Math.min(lmin, bb.max.y - bb.min.y); });
      d = Math.max(d, -(lmin - 0.08));                          // труба не короче 8 см
      if (Math.abs(d) < 0.002) return;
      ver.forEach(function (o) {
        var bb = b.setFromObject(o), L = bb.max.y - bb.min.y, k = (L + d) / L, top = bb.max.y - obj.position.y;
        o.scale.y *= k; o.position.y = top * (1 - k);
      });
      low.forEach(function (o) { o.position.y -= d; });
      obj.updateMatrixWorld(true);
      ver.concat(low).forEach(function (o) { o.userData.box = new T.Box3().setFromObject(o); });
      S.lbox.ufhmix = new T.Box3().setFromObject(obj);
    });
  }
  // ── комната котельной. Оборудование всегда у «своей» стены (задняя в сцене, плоскость z = 0); комната задаётся в её же координатах:
  // L — длина стены с оборудованием, D — глубина (до стены напротив), H — высота. Стены: b — за оборудованием, f — напротив, l и r — слева и справа.
  // Проёмы (дверь, окно) — на любой стене, положение — от угла: на b и f от левого угла, на l и r от угла у стены с оборудованием.
  // Размеры — из state.boilerRoom (панель «Помещение»); пусто — комната подбирается под оборудование. Источник «план дома» и «карточка
  // помещения» подключаются следующим шагом, сюда приходят те же поля. Стены и проёмы не участвуют в выборе деталей мышью;
  // стена между камерой и оборудованием прячется (roomCull)
  var ROOM = { t: 0.12, slab: 0.12, door: [0.85, 2.05], win: [1.1, 1.2, 0.9], pass: 0.7 };
  var WALL_NAME = { b: 'за оборудованием', f: 'напротив оборудования', l: 'слева', r: 'справа' };
  function r2(v) { return Math.round(v * 100) / 100; }
  function nf(v) { return String(r2(v)).replace('.', ','); }
  function eqInfo() {
    if (S.fold) { var g = S.fold.Bg; return { w: g.len, top: S.fold.top, depth: g.dep, x0: g.x0 }; }       // угловая расстановка: габарит — оборудование на задней стене
    var b = S.eqBox, fy = S.fy;
    return { w: b.max.x - b.min.x, top: b.max.y - fy, depth: Math.max(0, b.max.z - S.zb), x0: b.min.x };
  }
  // Зазоры до стен, потолка и пола по паспортам. Нет данных в паспорте — минимум 10 см (решение владельца 05.12.2026).
  // Котлы STOUT STATUS: паспорт, п. 6.1, рис. 6 — сбоку от стен 0,5 м, до потолка 0,8 м, до пола 0,8 м (для обслуживания).
  // Бойлер STOUT SWH (OptiBase): паспорт, разд. «Монтаж» — до стены не менее 50 мм, над бойлером не менее 1 м (чистка, анод).
  // Haier, ROMMER и прочие узлы — паспорт с расстояниями не найден, берём минимум.
  var CLEAR_MIN = 0.1;
  function clearOf(Ly) {
    if (Ly.kind === 'boiler' && /^status/.test(Ly.key)) return { n: 'Котёл STOUT STATUS', side: 0.5, top: 0.8, bot: 0.8, pass: true, src: 'паспорт котла, рис. 6' };
    if (Ly.kind === 'dhw' && Ly.fid === 'w0' && !(A && A.state && A.state.brandMode === 'rommer'))
      return { n: 'Бойлер', side: 0.05, top: 1.0, bot: 0, pass: true, src: 'паспорт бойлера STOUT: 50 мм до стены, 1 м сверху' };
    if (Ly.kind === 'dhw' && Ly.fid === 'w0') return { n: 'Бойлер', side: CLEAR_MIN, top: CLEAR_MIN, bot: 0, src: 'паспорт не найден, минимум 10 см' };
    var nm = { boiler: 'Котёл', hydro: 'Коллектор с группами', ufhmix: 'Узел подмеса', dhw: 'Расширительный бак' }[Ly.kind];
    return nm ? { n: nm, side: CLEAR_MIN, top: CLEAR_MIN, bot: 0, src: 'паспорт не найден, минимум 10 см' } : null;
  }
  // узлы сцены с их зазорами (габарит — по модели); считаются один раз после сборки
  function clearItems() {
    if (S.clr) return S.clr;
    var T = S.T, out = [];
    (S.spec.layers || []).forEach(function (Ly) {
      var o = S.lobj && S.lobj[Ly.fid], c = clearOf(Ly); if (!o || !c) return;
      // у котла паспорт меряет от корпуса, а не от кранов и труб под ним: берётся деталь «корпус_котла», если она есть в модели
      var body = null; if (Ly.kind === 'boiler') o.traverse(function (m) { if (!body && m.isMesh && /^корпус_котла/.test(m.name)) body = m; });
      var b = new T.Box3().setFromObject(body || o); if (b.isEmpty()) return;
      out.push(Object.assign({ b: b, fid: Ly.fid }, c));
    });
    return (S.clr = out);
  }
  // сколько места нужно слева и справа от габарита оборудования, чтобы каждый узел отстоял от стены на свой зазор, и высота с зазором до потолка
  function clearNeed() {
    var e = eqInfo(), L = 0, R = 0, H = 0, bx = S.eqBox;
    clearItems().forEach(function (it) {
      L = Math.max(L, it.side - (it.b.min.x - bx.min.x));
      R = Math.max(R, it.side - (bx.max.x - it.b.max.x));
      H = Math.max(H, it.b.max.y - S.fy + it.top);
    });
    return { L: Math.max(0, L), R: Math.max(0, R), H: Math.max(H, e.top) };
  }
  function roomDefault() {
    if (S.fold && S.fold.def) return JSON.parse(JSON.stringify(S.fold.def));       // размеры по умолчанию считаются по плоскому ряду, при угловой расстановке остаются теми же
    var e = eqInfo(), cn = clearNeed(), L = Math.max(2.6, r2(e.w + Math.max(cn.L, 0.55) + Math.max(cn.R, 0.55))), D = Math.max(2.4, r2(e.depth + 1.8)), H = Math.max(2.7, r2(cn.H + 0.05));
    return { L: L, D: D, H: H, auto: true, off: r2(Math.max(cn.L, (L - e.w) / 2)),
      door: { wall: 'l', at: r2(Math.max(0.3, D - 1.2)), w: ROOM.door[0] },
      win: { wall: 'r', at: r2(Math.max(0.3, Math.min(D - 0.8, D * 0.55) - ROOM.win[0] / 2)), w: ROOM.win[0], sill: ROOM.win[2], h: ROOM.win[1] } };
  }
  function wallLen(c, w) { return w === 'b' || w === 'f' ? c.L : c.D; }
  // настройки помещения: сохранённые в смете или подобранные; числа приводятся в разумные пределы, проём — в пределы своей стены
  function roomCfg() {
    var d = roomDefault(), s = A && A.state && A.state.boilerRoom, c = d;
    if (s && typeof s === 'object') {
      var num = function (v, lo, hi, df) { v = +v; return isFinite(v) && v > 0 ? Math.max(lo, Math.min(hi, v)) : df; };
      c = { L: num(s.L, 1.2, 15, d.L), D: num(s.D, 1.2, 15, d.D), H: num(s.H, 2, 5, d.H), auto: s.auto !== false, off: +s.off || 0,
        door: s.door ? { wall: WALL_NAME[s.door.wall] ? s.door.wall : 'l', at: +s.door.at || 0, w: num(s.door.w, 0.6, 1.6, ROOM.door[0]) } : d.door,
        win: s.win === null ? null : s.win ? { wall: WALL_NAME[s.win.wall] ? s.win.wall : 'r', at: +s.win.at || 0, w: num(s.win.w, 0.4, 3, ROOM.win[0]), sill: ROOM.win[2], h: ROOM.win[1] } : d.win };
    }
    if (s && s.pw != null) c.pw = +s.pw;
    c.layout = s && /^(wall|G|P)$/.test(s.layout) ? s.layout : 'auto'; c.cside = s && /^(l|r)$/.test(s.cside) ? s.cside : '';
    if (!linkPlan(c)) linkCard(c, s);
    if (c.door) c.door.k = c.door.k || 'door'; if (c.win) c.win.k = 'win';
    opsOf(c).forEach(function (o) { o.at = Math.max(0, Math.min(wallLen(c, o.wall) - o.w, o.at)); });
    if (c.auto) c.off = autoOff(c);
    return c;
  }
  // ── связка с карточкой помещения «Котельная» (расчёт по комнатам). Карточка — главный источник: площадь, окна, высота этажа.
  // Длины стены в карточке нет, она хранится там же полем boilerL (длина стены с оборудованием); глубина = площадь / длина.
  // Окно на виде — первое окно карточки (ширина, высота, подоконник); на какой стене и где оно — раскладка вида (state.boilerRoom).
  // Правка длины, глубины или окна в 3D пишется в карточку и пересчитывает смету; правка площади в карточке меняет глубину на виде
  function boilerCard() {
    var st = A && A.state; if (!st || !st.detailedRooms || !Array.isArray(st.rooms)) return null;
    return st.rooms.filter(function (r) { return (r.roomKind || (A.detectRoomKind && A.detectRoomKind(r.name))) === 'boiler'; })[0] || null;
  }
  function cardH(r) {
    var st = A.state, nh = (parseInt(r.floor) || 1) === 2 ? (st.h2 || 2.7) : (st.h1 || 2.7);
    return r.doubleHeight && r.customHeight > nh ? +r.customHeight : +nh;
  }
  function linkCard(c, s) {
    var r = boilerCard(); c.card = null; if (!r) return;
    var area = parseFloat(String(r.area).replace(',', '.')) || 0, L = +r.boilerL > 0 ? +r.boilerL : c.L;
    c.L = r2(L); if (area > 0) c.D = r2(area / L); c.H = r2(cardH(r));
    var ws = r.windows || [], w = ws[0], lay = s && s.win;
    if (!w) c.win = null;
    else c.win = { wall: lay && WALL_NAME[lay.wall] ? lay.wall : 'r', at: lay ? +lay.at || 0 : r2(Math.max(0.3, c.D * 0.55 - (parseFloat(w.width) || 1) / 2)),
      w: parseFloat(w.width) || 1, h: A.winHeight ? A.winHeight(w) : ROOM.win[1], sill: A.winSill ? A.winSill(w) : ROOM.win[2] };
    c.card = { name: r.name || 'Котельная', area: area, nWin: ws.reduce(function (n, x) { return n + (parseInt(x.count) || 1); }, 0) };
  }
  // изменения вида → в карточку: длина стены, площадь, первое окно (добавить, убрать, ширина); затем пересчёт сметы
  function cardWrite(c) {
    var r = boilerCard(); if (!r) return false;
    r.boilerL = r2(c.L);
    var area = Math.round(c.L * c.D * 10) / 10;
    if (Math.abs(area - (parseFloat(r.area) || 0)) > 0.04) r.area = area;
    r.windows = r.windows || [];
    if (!c.win) { if (r.windows.length) r.windows.shift(); }
    else if (!r.windows.length) r.windows.push({ id: Date.now(), width: r2(c.win.w), isPan: false });
    else if (Math.abs((parseFloat(r.windows[0].width) || 0) - c.win.w) > 0.004) r.windows[0].width = r2(c.win.w);
    try { A.syncRoomsToState(); A.renderRoomsUI(); A.render(); } catch (e) { console.warn('[3D] карточка котельной не обновилась:', e); }
    return true;
  }
  // все проёмы помещения: дверь, окно и остальные из плана дома (k: door, win, gate)
  function opsOf(c) { return [c.door, c.win].concat(c.more || []).filter(Boolean); }
  // ── связка с планом дома: зона «Котельная» редактора планов. План главнее карточки: контур, высота этажа, окна и двери берутся
  // оттуда, в 3D они только показываются, менять — в плане («Изменить в плане»). Своё у вида — какая сторона контура служит
  // стеной с оборудованием (state.boilerRoom.pw, номер стороны) и сдвиг оборудования вдоль неё.
  // Комната вида — прямоугольник: стена с оборудованием — выбранная сторона, глубина — до дальней точки контура.
  // Непрямоугольный контур упрощается до описанного прямоугольника, панель об этом пишет
  function planZone() {
    var P = A && A.currentPlans && A.currentPlans(), fl = (P && P.floors) || [];
    for (var i = 0; i < fl.length; i++) {
      var f = fl[i]; if (!f) continue;
      var z = (f.zones || []).filter(function (q) { return q && q.type === 'boiler' && q.pts && q.pts.length > 2; })[0];
      if (z) return { f: f, i: i, z: z, pm: +f.pxPerM || 100 };
    }
    return null;
  }
  function planSides(pz) {
    var p = pz.z.pts.map(function (q) { return [q[0] / pz.pm, q[1] / pz.pm]; }), a2 = 0, out = [];
    p.forEach(function (q, i) { var n = p[(i + 1) % p.length]; a2 += q[0] * n[1] - n[0] * q[1]; });
    p.forEach(function (a, i) {
      var b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 0.05) return;
      var u = [dx / l, dy / l];
      out.push({ n: out.length, a: a, b: b, len: l, u: u, nv: a2 > 0 ? [-u[1], u[0]] : [u[1], -u[0]] });      // nv — внутрь помещения
    });
    return { pts: p, sides: out };
  }
  // проёмы плана в системе комнаты со стороной s за оборудованием: u — вправо вдоль неё, v — вглубь
  function planLayout(pz, ps, s) {
    var r = [s.nv[1], -s.nv[0]], us = ps.pts.map(function (q) { return (q[0] - s.a[0]) * r[0] + (q[1] - s.a[1]) * r[1]; });
    var u0 = Math.min.apply(null, us), L = Math.max.apply(null, us) - u0;
    var D = Math.max.apply(null, ps.pts.map(function (q) { return (q[0] - s.a[0]) * s.nv[0] + (q[1] - s.a[1]) * s.nv[1]; }));
    var wm = {}, ops = []; (pz.f.walls || []).forEach(function (w) { wm[w.id] = w; });
    (pz.f.openings || []).forEach(function (o) {
      var w = wm[o.wid]; if (!w || !(o.w > 0)) return;
      var wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, wu = [(w.b[0] - w.a[0]) / wl, (w.b[1] - w.a[1]) / wl];
      var cx = w.a[0] / pz.pm + wu[0] * o.o, cy = w.a[1] / pz.pm + wu[1] * o.o;
      var u = (cx - s.a[0]) * r[0] + (cy - s.a[1]) * r[1] - u0, v = (cx - s.a[0]) * s.nv[0] + (cy - s.a[1]) * s.nv[1];
      var along = Math.abs(wu[0] * r[0] + wu[1] * r[1]) > 0.9, across = Math.abs(wu[0] * s.nv[0] + wu[1] * s.nv[1]) > 0.9, tol = 0.45;
      var c = along && u > 0 && u < L ? [['b', Math.abs(v)], ['f', Math.abs(D - v)]] : across && v > 0 && v < D ? [['l', Math.abs(u)], ['r', Math.abs(L - u)]] : [];
      c.sort(function (p, q) { return p[1] - q[1]; });
      if (!c.length || c[0][1] > tol) return;
      var k = o.k === 'win' ? 'win' : o.k === 'gate' ? 'gate' : 'door', wall = c[0][0], mid = wall === 'b' || wall === 'f' ? u : v;
      ops.push({ k: k, wall: wall, at: r2(mid - o.w / 2), w: r2(o.w), h: r2(+o.h || (k === 'win' ? ROOM.win[1] : ROOM.door[1])), sill: k === 'win' ? r2(o.sill != null ? +o.sill : ROOM.win[2]) : 0 });
    });
    return { L: r2(L), D: r2(D), ops: ops, rect: ps.pts.length === 4 && ps.pts.every(function (q) { var e = (q[0] - s.a[0]) * r[0] + (q[1] - s.a[1]) * r[1] - u0, f = (q[0] - s.a[0]) * s.nv[0] + (q[1] - s.a[1]) * s.nv[1]; return (Math.abs(e) < 0.03 || Math.abs(e - L) < 0.03) && (Math.abs(f) < 0.03 || Math.abs(f - D) < 0.03); }) };
  }
  function linkPlan(c) {
    var pz = planZone(); c.plan = null; if (!pz) return false;
    var ps = planSides(pz); if (!ps.sides.length) return false;
    var ew = S && S.flat ? S.flat.w : S && S.eqBox ? eqInfo().w : 1, lays = ps.sides.map(function (s) { return planLayout(pz, ps, s); });
    var pw = c.pw != null && ps.sides[c.pw] ? c.pw : -1;
    if (pw < 0) {          // сторона по умолчанию: оборудование помещается, за ним нет проёмов, длиннее; не помещается нигде — самая длинная
      var sc = function (i) { var s = ps.sides[i], fr = !lays[i].ops.some(function (o) { return o.wall === 'b'; }); return s.len >= ew ? 1000 + (fr ? 100 : 0) + s.len : s.len * 10 + (fr ? 1 : 0); };
      pw = 0; ps.sides.forEach(function (s, i) { if (sc(i) > sc(pw)) pw = i; });
    }
    var ly = lays[pw], st = A.state, h = pz.i ? (+st.h2 || 2.7) : (+st.h1 || 2.7);
    c.pw = pw; c.L = ly.L; c.D = ly.D; c.H = r2(h);
    var ds = ly.ops.filter(function (o) { return o.k !== 'win'; }), ws = ly.ops.filter(function (o) { return o.k === 'win'; });
    c.door = ds[0] || null; c.win = ws[0] || null; c.more = ds.slice(1).concat(ws.slice(1));
    c.plan = { name: pz.z.name || 'Котельная', floor: pz.i + 1, rect: ly.rect, area: r2(Math.abs(ps.pts.reduce(function (s, q, i) { var n = ps.pts[(i + 1) % ps.pts.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2),
      sides: ps.sides.map(function (s, i) { var b = lays[i].ops.filter(function (o) { return o.wall === 'b'; }); return { len: r2(s.len), t: b.length ? b.map(function (o) { return o.k === 'win' ? 'окно' : o.k === 'gate' ? 'ворота' : 'дверь'; }).join(', ') : '' }; }) };
    return true;
  }
  // прямоугольники, занятые оборудованием (в координатах сцены): узлы и отрезки труб — по ним проверяется заход на окно и дверь
  function eqRects() {
    var out = [], T = S.T;
    Object.keys(S.lbox || {}).forEach(function (k) { var b = S.lbox[k]; if (b && !b.isEmpty()) out.push(b); });
    (S.segs || []).forEach(function (s) { var b = new T.Box3().setFromPoints([s.a, s.b]); b.expandByScalar(0.02); out.push(b); });
    return out;
  }
  // проём на стене за оборудованием задевает оборудование, если оно сдвинуто на off от левого угла
  function backHits(c, off, o, pad) {
    if (!o || o.wall !== 'b') return false;
    pad = pad || 0;
    var e = eqInfo(), x0 = e.x0 - off, ua = x0 + o.at - pad, ub = x0 + o.at + o.w + pad, ya = S.fy + (o.k === 'win' ? o.sill : 0), yb = S.fy + (o.k === 'win' ? o.sill + o.h : (o.h || ROOM.door[1]));
    return eqRects().some(function (b) { if (S.fold && b.min.z > S.zb + 0.3) return false; return b.max.x > ua && b.min.x < ub && b.max.y > ya && b.min.y < yb; });
  }
  // авторасстановка: оборудование по центру стены; мешает окно или дверь за ним — ближайшее к центру свободное место
  function autoOff(c) {
    if (S.fold) return r2(S.fold.offFor(c.L));
    var e = eqInfo(), cn = clearNeed(), mid = (c.L - e.w) / 2, best = null;
    if (mid < 0) return r2(mid);
    for (var off = 0.05; off <= c.L - e.w - 0.05 + 1e-6; off += 0.05) {
      if (off < cn.L - 1e-3 || c.L - e.w - off < cn.R - 1e-3) continue;          // зазоры до боковых стен по паспортам
      if (openIssues(c, off, 0.05).some(function (x) { return x.lvl === 'bad'; })) continue;
      if (best === null || Math.abs(off - mid) < Math.abs(best - mid)) best = off;
    }
    return r2(best === null ? mid : best);
  }
  // окно и дверь против оборудования, сдвинутого на off: pad > 0 — с запасом (для авторасстановки), pad < 0 — допуск (для проверки)
  function openIssues(c, off, pad) {
    var e = eqInfo(), out = [], push = function (lvl, t) { out.push({ lvl: lvl, t: t }); }, rgt = c.L - (off + e.w);
    opsOf(c).forEach(function (o) {
      var q = [o.k === 'win' ? 'win' : 'door', o.k === 'win' ? 'Окно' : o.k === 'gate' ? 'Ворота' : 'Дверь'];
      if (backHits(c, off, o, pad)) push('bad', q[1] + ' на стене за оборудованием: оборудование его закрывает');
      // дверь при открытии описывает квадрат со стороной в ширину полотна; оборудование в нём — дверь упрётся
      if (q[0] === 'door') {
        var sw = o.w + pad;
        var hit = o.wall === 'l' ? off < sw && o.at < e.depth + pad : o.wall === 'r' ? rgt < sw && o.at < e.depth + pad
          : o.wall === 'f' ? c.D - sw < e.depth && o.at < off + e.w + pad && o.at + o.w + pad > off : false;
        if (hit) push('bad', q[1] + ' ' + WALL_NAME[o.wall] + ' при открытии упрётся в оборудование');
      } else if ((o.wall === 'l' && off < 0.1 && o.at < e.depth) || (o.wall === 'r' && rgt < 0.1 && o.at < e.depth))
        push('warn', 'Окно ' + WALL_NAME[o.wall] + ' частично закрыто оборудованием');
    });
    return out;
  }
  // ── Угловая расстановка. Оборудование собрано плоским рядом вдоль задней стены. Не помещается на стене — ряд режется по зазору между узлами
  // (узлы, что стоят друг над другом, остаются вместе): часть уходит на боковую стену (Г — одна, П — обе) поворотом на 90° вокруг вертикали.
  // Трубы строятся по плоскому ряду как раньше, затем их точки переносятся тем же поворотом; труба, пересекающая разрез, получает угол
  // в углу комнаты (на глубине своей роли от стены), так что обвязка собирается обычными фитингами.
  // Зазоры: у угла не меньше FOLD_CORNER (место под угольники труб), между узлом на задней стене и боковой группой — FOLD_PIPE_GAP.
  var FOLD_CORNER = 0.35, FOLD_PIPE_GAP = 0.30;
  function nodeList() {
    var T = S.T, out = [];
    (S.spec.layers || []).forEach(function (Ly) {
      var host = S.lhost && S.lhost[Ly.fid]; if (!host) return;
      host.updateMatrixWorld(true);
      var b = new T.Box3().setFromObject(host); if (b.isEmpty()) return;
      out.push({ Ly: Ly, fid: Ly.fid, host: host, b: b });
    });
    return out;
  }
  function clustersOf(nodes) {
    var a = nodes.slice().sort(function (p, q) { return p.b.min.x - q.b.min.x; }), out = [];
    a.forEach(function (n) {
      var c = out[out.length - 1];
      if (c && n.b.min.x < c.x1 + 0.02) { c.nodes.push(n); c.x1 = Math.max(c.x1, n.b.max.x); } else out.push({ nodes: [n], x0: n.b.min.x, x1: n.b.max.x });
    });
    return out;
  }
  function grpStat(cl) {
    var nodes = [], x0 = Infinity, x1 = -Infinity, dep = 0, top = 0, L = 0, R = 0;
    cl.forEach(function (c) { c.nodes.forEach(function (n) { nodes.push(n); x0 = Math.min(x0, n.b.min.x); x1 = Math.max(x1, n.b.max.x); dep = Math.max(dep, n.b.max.z - S.zb); top = Math.max(top, n.b.max.y - S.fy); }); });
    clearItems().forEach(function (it) {
      if (!nodes.some(function (n) { return n.fid === it.fid; })) return;
      L = Math.max(L, it.side - (it.b.min.x - x0)); R = Math.max(R, it.side - (x1 - it.b.max.x));
    });
    return { nodes: nodes, x0: x0, x1: x1, len: x1 - x0, dep: dep, top: top, L: Math.max(0, L), R: Math.max(0, R) };
  }
  // разрез: слева [0, iL) — на левую стену, [iL, iR) — задняя стена, [iR, m) — на правую
  function foldEval(cl, iL, iR, c) {
    var m = cl.length, Lg = iL > 0 ? grpStat(cl.slice(0, iL)) : null, Bg = grpStat(cl.slice(iL, iR)), Rg = iR < m ? grpStat(cl.slice(iR)) : null;
    var gapL = Lg ? Math.max(FOLD_PIPE_GAP, Lg.dep + Bg.L) : Bg.L, gapR = Rg ? Math.max(FOLD_PIPE_GAP, Rg.dep + Bg.R) : Bg.R;
    // Узел не может висеть на окне или двери: группа на боковой стене сдвигается вдоль неё в ближайшее свободное место (отступ от проёма 10 см),
    // группа на задней — вдоль задней. Нет свободного места — вариант не годится
    var ops = opsOf(c), blocked = function (wall, a, b, pad) { return ops.some(function (o) { return o.wall === wall && o.at - pad < b && o.at + o.w + pad > a; }); };
    var blk = 0, start = function (wall, g, d0, far) {
      var last = c.D - g.len - far;
      for (var d = d0; d <= last + 1e-6; d += 0.05) if (!blocked(wall, d, d + g.len, 0.1)) return r2(d);
      blk++; return d0;
    };
    var dL = Lg ? start('l', Lg, Math.max(FOLD_CORNER, Lg.R), Lg.L) : 0, dR = Rg ? start('r', Rg, Math.max(FOLD_CORNER, Rg.L), Rg.R) : 0;
    var needL = gapL + Bg.len + gapR, needD = Math.max(Bg.dep, Lg ? dL + Lg.len + Lg.L : 0, Rg ? dR + Rg.len + Rg.R : 0);
    var defL = Math.max(0, needL - c.L), defD = Math.max(0, needD - c.D);
    var lo = gapL, hi = c.L - Bg.len - gapR, offBest = null;
    if (hi >= lo - 1e-6) {
      var pref = Lg && Rg ? (lo + hi) / 2 : Rg ? hi : lo;
      for (var q = lo; q <= hi + 1e-6; q += 0.05) { var oo = Math.min(q, hi); if (!blocked('b', oo, oo + Bg.len, 0.05) && (offBest === null || Math.abs(oo - pref) < Math.abs(offBest - pref))) offBest = oo; }
      if (offBest === null) { blk++; offBest = pref; }
    }
    return { Lg: Lg, Bg: Bg, Rg: Rg, gapL: gapL, gapR: gapR, dL: dL, dR: dR, needL: needL, needD: needD, offBest: offBest, blocked: blk,
      deficit: defL + defD + blk, ok: defL < 1e-6 && defD < 1e-6 && !blk, top: Math.max(Bg.top, Lg ? Lg.top : 0, Rg ? Rg.top : 0) };
  }
  function foldChoose(c, force) {
    var cl = clustersOf(nodeList()), m = cl.length; if (m < 2) return null;
    var opsOn = function (w) { return opsOf(c).filter(function (o) { return o.wall === w; }).length; };
    var sides = c.cside ? [c.cside] : (opsOn('r') <= opsOn('l') ? ['r', 'l'] : ['l', 'r']);
    // окно или дверь на стене, куда уходит группа, на её отрезке — помеха: такой вариант хуже, чем свободная стена
    var clash = function (r) {
      var n = 0;
      [['l', r.Lg, r.dL], ['r', r.Rg, r.dR]].forEach(function (g) {
        if (!g[1]) return;
        opsOf(c).forEach(function (o) { if (o.wall === g[0] && o.at < g[2] + g[1].len + 0.1 && o.at + o.w > g[2] - 0.1) n++; });
      });
      return n;
    };
    var better = function (r, res) {
      if (!res) return true;
      r.clash = r.clash == null ? clash(r) : r.clash; res.clash = res.clash == null ? clash(res) : res.clash;
      if (r.ok !== res.ok) return r.ok;
      if (r.clash !== res.clash) return r.clash < res.clash;
      return r.ok ? r.Bg.len > res.Bg.len : r.deficit < res.deficit;
    };
    var tryG = function () {
      var res = null;
      sides.forEach(function (sd) {
        for (var k = 1; k < m; k++) { var r = sd === 'r' ? foldEval(cl, 0, k, c) : foldEval(cl, k, m, c); r.mode = 'G'; r.side = sd; if (better(r, res)) res = r; }
      });
      return res;
    };
    var tryP = function () {
      var res = null;
      for (var i = 1; i < m - 1; i++) for (var j = i + 1; j < m; j++) { var r = foldEval(cl, i, j, c); r.mode = 'P'; r.side = ''; if (better(r, res)) res = r; }
      return res;
    };
    if (force === 'G') return tryG();
    if (force === 'P') return tryP();
    // Г или П: подходящий вариант без окон и дверей на пути, при равенстве — Г (меньше переносов)
    var all = [tryG(), tryP()].filter(Boolean); if (!all.length) return null;
    var pool = all.filter(function (r) { return r.ok; });
    if (!pool.length) return all.reduce(function (a, b) { return b.deficit < a.deficit ? b : a; });       // места нет нигде: показывается наименее плохая раскладка, ошибки — красным
    pool.forEach(function (r) { r.clash = clash(r); });
    return pool.reduce(function (a, b) { return b.clash < a.clash ? b : a; });
  }
  function moveHost(host, M) {
    var T = S.T; host.updateMatrix();
    var mm = new T.Matrix4().multiplyMatrices(M, host.matrix); mm.decompose(host.position, host.quaternion, host.scale);
    host.updateMatrixWorld(true);
    host.traverse(function (o) { if (o.isMesh && o.userData.box) o.userData.box = new T.Box3().setFromObject(o); });
  }
  function foldApply(F, c) {
    var T = S.T, zb = S.zb, Lg = F.Lg, Bg = F.Bg, Rg = F.Rg;
    F.offFor = function (L) {
      if (F.offBest != null) return F.offBest;          // место на задней стене выбрано в обход окон и дверей
      if (F.mode === 'P') return F.gapL + Math.max(0, L - F.gapL - Bg.len - F.gapR) / 2;
      if (F.side === 'l') return F.gapL;
      return Math.max(F.gapL, L - Bg.len - F.gapR);
    };
    var off = c.auto ? F.offFor(c.L) : c.off, x0 = Bg.x0 - off, x1 = x0 + c.L;
    F.x0 = x0; F.x1 = x1; F.L = c.L; F.grp = {};
    Bg.nodes.forEach(function (n) { F.grp[n.fid] = 'b'; });
    var mv = function (g, side) {
      var M = new T.Matrix4();
      if (side === 'r') M.makeRotationY(-Math.PI / 2).setPosition(x1 + zb, 0, zb + F.dR - g.x0);
      else M.makeRotationY(Math.PI / 2).setPosition(x0 - zb, 0, zb + F.dL + g.x1);
      g.nodes.forEach(function (n) { moveHost(n.host, M); F.grp[n.fid] = side; });
    };
    if (Rg) mv(Rg, 'r'); if (Lg) mv(Lg, 'l');
    Object.keys(S.lboxHost || {}).forEach(function (k) { S.lbox[k] = new T.Box3().setFromObject(S.lboxHost[k]); });
    S.clr = null;
    var sL = Lg ? (Lg.x1 + Bg.x0) / 2 : -Infinity, sR = Rg ? (Bg.x1 + Rg.x0) / 2 : Infinity;
    var reg = function (x) { return x < sL ? 'l' : x > sR ? 'r' : 'b'; };
    var map = function (p, r) {
      if (r === 'r') return new T.Vector3(x1 - (p.z - zb), p.y, zb + F.dR + (p.x - Rg.x0));
      if (r === 'l') return new T.Vector3(x0 + (p.z - zb), p.y, zb + F.dL + (Lg.x1 - p.x));
      return p.clone();
    };
    var corner = function (r, d, y) { return r === 'r' ? new T.Vector3(x1 - (d - zb), y, d) : new T.Vector3(x0 + (d - zb), y, d); };
    // путь между областями идёт слева направо l -> b -> r; на каждой границе — угол на глубине трубы
    var ORD = { l: 0, b: 1, r: 2 };
    F.pts = function (pts) {
      var out = [], prev = null, pr = null;
      pts.forEach(function (p) {
        var r = reg(p.x);
        if (prev && r !== pr) {
          var d = prev.z, y = prev.y, a = ORD[pr], b = ORD[r], st = a < b ? 1 : -1, k;
          for (k = a; k !== b; k += st) { var edge = st > 0 ? k : k - 1; out.push(corner(edge === 0 ? 'l' : 'r', d, y)); }
        }
        out.push(map(p, r)); prev = p; pr = r;
      });
      return out.filter(function (q, i) { return i === 0 || q.distanceTo(out[i - 1]) > 1e-4; });
    };
    F.top = F.top || Math.max(Bg.top, Lg ? Lg.top : 0, Rg ? Rg.top : 0);
    S.fold = F;
  }
  function flatFits(c) { var f = S.flat; return f.cnL + f.w + f.cnR + 0.12 <= c.L + 0.005; }       // 12 см запаса: фитинги и концы труб выступают за габарит узлов
  // по одной стене: свободное от окон и дверей место есть (автосдвиг или заданное смещение)
  function wallFree(c) { var off = c.auto ? autoOff(c) : c.off; return !openIssues(c, off, 0.05).some(function (x) { return x.lvl === 'bad'; }); }
  function wantFold(c) { return c.layout === 'G' || c.layout === 'P' || (c.layout !== 'wall' && (!flatFits(c) || !wallFree(c))); }
  function foldSetup() {
    var T = S.T; S.fold = null; S.foldFail = false;
    var b = new T.Box3().setFromObject(S.root), x0 = b.min.x, x1 = b.max.x;
    (S.spec.routes || []).forEach(function (rt) {
      (rt.p3 ? rt.p3.map(function (q) { return q[0]; }) : (rt.pp || []).map(function (q) { return q[0] / PXM; })).forEach(function (x) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); });
    });
    var eb = b.clone(); eb.min.x = x0; eb.max.x = x1; S.eqBox = eb; S.zb = -0.004;
    S.fy = Math.min(S.floorY != null ? S.floorY : floorLevel(b.min.y), b.min.y);
    S.clr = null;
    var cn = clearNeed(); S.flat = { x0: x0, x1: x1, w: x1 - x0, cnL: cn.L, cnR: cn.R };
    var def = roomDefault(), c = roomCfg();
    if (!wantFold(c)) return;
    var F = foldChoose(c, c.layout === 'G' || c.layout === 'P' ? c.layout : '');
    if (!F) { S.foldFail = true; return; }
    F.def = def; foldApply(F, c);
  }
  // полный пересбор сцены (панель «Помещение»: смена компоновки, длины, глубины, смещения — оборудование и трубы переставляются)
  var FORCE = false;
  function rebuildScene() {
    if (!S || !S.host) return;
    var h = S.host, sp = S.spec;
    FORCE = true; try { show(h, sp, A); } finally { FORCE = false; }
  }

  // проверка «помещается ли»: каждая строка — уровень (bad — не встанет, warn — неудобно, ok) и текст
  function wallCheck(c) {
    var e = eqInfo(), out = [], push = function (lvl, t) { out.push({ lvl: lvl, t: t }); };
    if (c.off < -0.005 || c.off + e.w > c.L + 0.005) push('bad', 'Оборудование шириной ' + nf(e.w) + ' м не помещается на стене ' + nf(c.L) + ' м' + (e.w <= c.L ? ': сдвиньте его или включите «Авто»' : ': расставьте углом — «Г-образно» или «П-образно» в разделе «Расстановка»'));
    else push('ok', 'По ширине: оборудование ' + nf(e.w) + ' м на стене ' + nf(c.L) + ' м');
    if (e.top > c.H + 0.005) push('bad', 'По высоте: оборудование ' + nf(e.top) + ' м выше потолка ' + nf(c.H) + ' м');
    else push('ok', 'По высоте: ' + nf(e.top) + ' м при потолке ' + nf(c.H) + ' м');
    var pass = c.D - e.depth;
    if (pass < 0) push('bad', 'Глубина помещения ' + nf(c.D) + ' м меньше глубины оборудования ' + nf(e.depth) + ' м');
    else if (pass < ROOM.pass) push('warn', 'Проход перед оборудованием ' + nf(pass) + ' м: для обслуживания нужно не меньше ' + nf(ROOM.pass) + ' м (по практике монтажа)');
    else push('ok', 'Проход перед оборудованием ' + nf(pass) + ' м');
    // зазоры каждого узла до боковых стен, потолка и пола — по паспорту, без паспорта 10 см
    var x0 = S.eqBox.min.x - c.off, x1 = x0 + c.L, yt = S.fy + c.H, bad0 = out.length;
    clearItems().forEach(function (it) {
      var m = [], ok = function (have, need, what) { if (have < need - 0.005) m.push(what + ' ' + nf(Math.max(0, have)) + ' м, нужно не меньше ' + nf(need)); };
      ok(it.b.min.x - x0, it.side, 'до левой стены'); ok(x1 - it.b.max.x, it.side, 'до правой стены');
      ok(yt - it.b.max.y, it.top, 'до потолка');
      if (it.bot) ok(it.b.min.y - S.fy, it.bot, 'до пола');
      if (m.length) push(it.pass ? 'bad' : 'warn', it.n + ': ' + m.join('; ') + ' (' + it.src + ')');
    });
    if (out.length === bad0) push('ok', 'Зазоры до стен и потолка по паспортам соблюдены');
    openIssues(c, c.off, -0.01).forEach(function (x) { out.push(x); });
    var os = opsOf(c);
    os.forEach(function (p, i) { os.slice(i + 1).forEach(function (q) { if (p.wall === q.wall && p.at < q.at + q.w && q.at < p.at + p.w) push('bad', 'Проёмы на стене ' + WALL_NAME[p.wall] + ' перекрывают друг друга'); }); });
    return out;
  }
  // ── общая проверка помещения: стена или угловая расстановка, затем выход за стены (с подсветкой красным) и нормы для газового котла
  var NODE_NAME = { boiler: 'Котёл', hydro: 'Коллектор с группами', ufhmix: 'Узел подмеса', head: 'Головная часть котла' };
  function nodeName(Ly) { return Ly.kind === 'dhw' ? (/^ex/.test(Ly.fid || '') ? 'Расширительный бак' : 'Бойлер') : (NODE_NAME[Ly.kind] || 'Узел'); }
  function dedupe(out) { var seen = {}; return out.filter(function (x) { var k = x.lvl + '|' + x.t; if (seen[k]) return false; seen[k] = 1; return true; }); }
  function roomCheck(c) {
    var out = S.fold ? foldCheck(c) : wallCheck(c), R = S.room;
    if (R) { R.hits = []; R.hitSegs = []; hitCheck(c, out, R); }
    gasCheck(c, out);
    return dedupe(out);
  }
  // каждый узел и труба внутри помещения: выход за стену, потолок или переднюю стену — ошибка, узел подсвечивается красным
  function hitCheck(c, out, R) {
    var push = function (lvl, t) { out.push({ lvl: lvl, t: t }); };
    var tol = 0.01, x0 = R.x0, x1 = x0 + c.L, zb = S.zb, zD = zb + c.D, y1 = S.fy + c.H, nodes = nodeList(), hits = {};
    out.forEach(function (x) { if (x.fid) hits[x.fid] = 1; });          // узел, что закрывает окно или дверь, тоже красный
    var hint = S.fold ? ': увеличьте помещение или смените компоновку' : ': включите расстановку углом («Г-образно» или «П-образно») или увеличьте помещение';
    nodes.forEach(function (n) {
      var b = n.b, m = [], ov = function (v, w, t) { if (v > (t || tol)) m.push(w + ' на ' + nf(v) + ' м'); };
      var gp = S.fold ? S.fold.grp[n.fid] : 'b';
      ov(x0 - b.min.x, 'за левую стену', gp === 'l' ? 0.03 : tol); ov(b.max.x - x1, 'за правую стену', gp === 'r' ? 0.03 : tol); ov(zb - b.min.z, 'за заднюю стену', 0.03);
      ov(b.max.z - zD, 'за переднюю стену'); ov(b.max.y - y1, 'в потолок');
      if (m.length) { push('bad', nodeName(n.Ly) + ' выходит за стены (' + m.join(', ') + ')' + hint); hits[n.fid] = 1; }
    });
    if (S.fold) {
      var o = [0.01, 0.01, 0.01];
      nodes.forEach(function (p, i) {
        nodes.slice(i + 1).forEach(function (q) {
          if (S.fold.grp[p.fid] === S.fold.grp[q.fid]) return;
          var a = p.b, b = q.b;
          if (a.min.x < b.max.x - o[0] && a.max.x > b.min.x + o[0] && a.min.y < b.max.y - o[1] && a.max.y > b.min.y + o[1] && a.min.z < b.max.z - o[2] && a.max.z > b.min.z + o[2]) {
            push('bad', nodeName(p.Ly) + ' и ' + nodeName(q.Ly).toLowerCase() + ' пересекаются: раздвиньте группы или увеличьте помещение'); hits[p.fid] = 1; hits[q.fid] = 1;
          }
        });
      });
    }
    var bad = (S.segs || []).filter(function (sg) {
      return [sg.a, sg.b].some(function (p) { return p.x < x0 - 0.03 || p.x > x1 + 0.03 || p.z > zD + 0.03 || p.z < zb - 0.05 || p.y > y1 + 0.03; });
    });
    if (bad.length) push('bad', 'Трубы выходят за стены помещения (участков: ' + bad.length + ')' + hint);
    R.hits = Object.keys(hits); R.hitSegs = bad;
  }
  // красная подсветка узлов и труб, что вышли за стены; прежняя снимается
  function applyHits(R) {
    var T = S.T;
    (S.hitMesh || []).forEach(function (o) { if (o.userData.rm) { o.material = o.userData.rm; o.userData.rm = null; } });
    S.hitMesh = [];
    var red = function (o) {
      if (o.userData.rm) return;
      o.userData.rm = o.material;
      var ms = (Array.isArray(o.material) ? o.material : [o.material]).map(function (m) { var k = m.clone(); k.emissive = new T.Color(0xFF1F1F); k.emissiveIntensity = 0.95; return k; });
      o.material = Array.isArray(o.material) ? ms : ms[0]; S.hitMesh.push(o);
    };
    (R.hits || []).forEach(function (fid) { var h = S.lhost && S.lhost[fid]; if (h) h.traverse(function (o) { if (o.isMesh && o.visible) red(o); }); });
    if (S.pipeGroup && R.hitSegs && R.hitSegs.length) S.pipeGroup.children.forEach(function (o) { if (o.isMesh && o.userData.seg && R.hitSegs.indexOf(o.userData.seg) >= 0) red(o); });
  }
  // угловая расстановка: ширина стен, проходы, высота, зазоры до потолка, окна и двери
  function foldCheck(c) {
    var F = S.fold, e = eqInfo(), out = [], push = function (lvl, t) { out.push({ lvl: lvl, t: t }); }, Bg = F.Bg, Lg = F.Lg, Rg = F.Rg;
    push('ok', F.mode === 'P' ? 'Расстановка П-образная: оборудование на трёх стенах' : 'Расстановка Г-образная: оборудование на задней и ' + (F.side === 'l' ? 'левой' : 'правой') + ' стене');
    var rl = c.off, rr = c.L - c.off - Bg.len;
    if (rl < F.gapL - 0.005 || rr < F.gapR - 0.005) push('bad', 'Задняя стена ' + nf(c.L) + ' м: оборудованию ' + nf(Bg.len) + ' м с зазорами нужно ' + nf(F.needL) + ' м' + (c.auto ? '' : ': сдвиньте его или включите «Авто»'));
    else push('ok', 'Задняя стена: оборудование ' + nf(Bg.len) + ' м на стене ' + nf(c.L) + ' м');
    [['Левая', Lg, F.dL, Lg && Lg.L], ['Правая', Rg, F.dR, Rg && Rg.R]].forEach(function (s) {
      var g = s[1]; if (!g) return;
      var need = s[2] + g.len + (s[0] === 'Левая' ? g.L : g.R);
      if (need > c.D + 0.005) push('bad', s[0] + ' стена ' + nf(c.D) + ' м: оборудованию ' + nf(g.len) + ' м с зазором у угла и края нужно ' + nf(need) + ' м');
      else push('ok', s[0] + ' стена: оборудование ' + nf(g.len) + ' м на стене ' + nf(c.D) + ' м');
    });
    if (F.top > c.H + 0.005) push('bad', 'По высоте: оборудование ' + nf(F.top) + ' м выше потолка ' + nf(c.H) + ' м');
    else push('ok', 'По высоте: ' + nf(F.top) + ' м при потолке ' + nf(c.H) + ' м');
    var pass = c.D - Bg.dep;
    if (pass < 0) push('bad', 'Глубина помещения ' + nf(c.D) + ' м меньше глубины оборудования ' + nf(Bg.dep) + ' м');
    else if (pass < ROOM.pass) push('warn', 'Проход перед оборудованием на задней стене ' + nf(pass) + ' м: для обслуживания нужно не меньше ' + nf(ROOM.pass) + ' м (по практике монтажа)');
    [['левой', Lg, 1], ['правой', Rg, 1]].forEach(function (s) {
      var g = s[1]; if (!g) return;
      var free = c.L - (Lg ? Lg.dep : 0) - (Rg ? Rg.dep : 0);
      if (free < ROOM.pass - 0.005) push('warn', 'Проход между группами на боковых стенах ' + nf(free) + ' м: для обслуживания нужно не меньше ' + nf(ROOM.pass) + ' м (по практике монтажа)');
    });
    var yt = S.fy + c.H, bad0 = out.length;
    clearItems().forEach(function (it) {
      var m = [], ok = function (have, need, what) { if (have < need - 0.005) m.push(what + ' ' + nf(Math.max(0, have)) + ' м, нужно не меньше ' + nf(need)); };
      ok(yt - it.b.max.y, it.top, 'до потолка'); if (it.bot) ok(it.b.min.y - S.fy, it.bot, 'до пола');
      if (m.length) push(it.pass ? 'bad' : 'warn', it.n + ': ' + m.join('; ') + ' (' + it.src + ')');
    });
    if (out.length === bad0) push('ok', 'Зазоры до потолка и пола по паспортам соблюдены');
    openIssues(c, c.off, -0.01).forEach(function (x) { out.push(x); });
    sideOpenIssues(c).forEach(function (x) { out.push(x); });
    var os = opsOf(c);
    os.forEach(function (p, i) { os.slice(i + 1).forEach(function (q) { if (p.wall === q.wall && p.at < q.at + q.w && q.at < p.at + p.w) push('bad', 'Проёмы на стене ' + WALL_NAME[p.wall] + ' перекрывают друг друга'); }); });
    return out;
  }
  // окна и двери боковых стен против оборудования: закрыто группой на этой стене; дверь при открытии упирается в любой узел
  function sideOpenIssues(c) {
    var F = S.fold, out = [], x0 = F.x0, x1 = x0 + c.L, zb = S.zb, NB = {};
    nodeList().forEach(function (n) { NB[n.fid] = n.b; });
    opsOf(c).forEach(function (o) {
      if (o.wall !== 'l' && o.wall !== 'r') return;
      var nm = o.k === 'win' ? 'Окно' : o.k === 'gate' ? 'Ворота' : 'Дверь', z0 = zb + o.at, z1 = z0 + o.w;
      var ya = S.fy + (o.k === 'win' ? o.sill : 0), yb = S.fy + (o.k === 'win' ? o.sill + o.h : (o.h || ROOM.door[1]));
      Object.keys(NB).forEach(function (fid) {
        if (F.grp[fid] !== o.wall) return;
        var b = NB[fid];
        if (b.min.z < z1 - 0.01 && b.max.z > z0 + 0.01 && b.min.y < yb && b.max.y > ya) out.push({ lvl: 'bad', fid: fid, t: nm + ' ' + WALL_NAME[o.wall] + ' закрыто оборудованием на этой стене' });
      });
      if (o.k === 'win') return;
      var xa = o.wall === 'r' ? x1 - o.w : x0, xb = o.wall === 'r' ? x1 : x0 + o.w;
      Object.keys(NB).forEach(function (fid) {
        var b = NB[fid];
        if (b.min.x < xb && b.max.x > xa && b.min.z < z1 && b.max.z > z0 && b.min.y < S.fy + 2.05) out.push({ lvl: 'bad', fid: fid, t: nm + ' ' + WALL_NAME[o.wall] + ' при открытии упрётся в оборудование' });
      });
    });
    return out;
  }
  // ── газовый котёл: остекление и объём помещения. СП 402.1325800.2018 «Здания жилые. Правила проектирования систем газопотребления»:
  // п. 5.10 — остекление 0,03 м² на 1 м³ объёма (легкосбрасываемые конструкции; вариант — стеклопакеты по ГОСТ Р 56288);
  // п. 5.5 — для котла с открытой камерой сгорания объём не менее 15 м³ при высоте не менее 2,5 м; п. 5.7 — не более двух котлов в помещении.
  // Текст пунктов сверен по неофициальной публикации, перед выпуском проекта сверять с официальной редакцией (с изменением № 1).
  function gasInfo() {
    var gas = (S.spec.layers || []).some(function (l) { return l.kind === 'boiler' && /^(haier|navien|baxi|vaillant)/i.test(l.key || ''); });
    if (!gas) return null;
    var kw = 0, n = 0, open = false;
    var cat = window.catalog, byId = function (id) {            // позиция сметы не несёт мощность и тип: берём из каталога по артикулу
      var r = null; if (cat) Object.keys(cat).some(function (k) { var a = cat[k]; if (!Array.isArray(a)) return false; r = a.filter(function (x) { return x && x.id === id; })[0] || null; return !!r; });
      return r;
    };
    ((A && A.currentEquipmentList) || []).forEach(function (it) {
      var ci = it && byId(it.id); if (!ci || ci.type !== 'gas' || !/котёл|котел/i.test(ci.name || '')) return;
      var q = +(it.qty || it.count || it.quantity) || 1; kw += (+ci.power || 0) * q; n += q; if (/открыт/i.test(ci.name || '')) open = true;
    });
    return { kw: kw, n: n, open: open };
  }
  function ceil05(v) { return Math.ceil(v * 20 - 1e-9) / 20; }
  function gasCheck(c, out) {
    var g = gasInfo(); if (!g) return;
    var push = function (lvl, t, fix) { out.push({ lvl: lvl, t: t, fix: fix || null }); };
    var V = c.L * c.D * c.H, wins = opsOf(c).filter(function (o) { return o.k === 'win'; });
    var glass = function (o) { return Math.max(0, o.w - 0.12) * Math.max(0, o.h - 0.12); };      // стекло без рам по 6 см
    var have = wins.reduce(function (s, o) { return s + glass(o); }, 0), need = 0.03 * V, ref = 'СП 402.1325800.2018, п. 5.10';
    var plan = !!c.plan, planFix = [{ r: 'plan', t: 'Изменить в плане' }];
    if (have + 1e-6 >= need) push('ok', 'Газовый котёл, остекление: стекло ' + nf(have) + ' м² при нужных ' + nf(need) + ' м² (0,03 м² на 1 м³ объёма ' + nf(V) + ' м³), ' + ref);
    else {
      var h = c.win ? c.win.h : ROOM.win[1], others = have - (c.win ? glass(c.win) : 0), wl = c.win ? wallLen(c, c.win.wall) : c.D;
      var Wn = ceil05(Math.max(0, need - others) / Math.max(0.3, h - 0.12) + 0.12), Vmax = have / 0.03, Dn = Math.floor(Vmax / (c.L * c.H) * 20 + 1e-9) / 20;
      var fix = [], tips = [];
      if (Wn <= wl - 0.2 && Wn <= 3) { tips.push('увеличьте окно до ' + nf(Wn) + ' м шириной'); fix.push({ r: 'fixwin', v: Wn, t: 'Окно ' + nf(Wn) + ' м' }); }
      else tips.push('одно окно столько не даст — добавьте второе окно');
      if (Dn >= 1.2 && Dn * c.L >= 2.4 && have > 0) { tips.push('или уменьшите помещение до ' + nf(Vmax) + ' м³ (глубина ' + nf(Dn) + ' м)'); fix.push({ r: 'fixdepth', v: Dn, t: 'Глубина ' + nf(Dn) + ' м' }); }
      push('bad', 'Газовый котёл, остекление: стекло ' + nf(have) + ' м² меньше нужных ' + nf(need) + ' м² (0,03 м² на 1 м³ объёма ' + nf(V) + ' м³), ' + ref + '. ' + tips.join(', ').replace(/^./, function (s) { return s.toUpperCase(); }), plan ? planFix : fix);
    }
    var ref5 = 'СП 402.1325800.2018, п. 5.5';
    var Dv = ceil05(15 / (c.L * c.H)), vfix = plan ? planFix : [{ r: 'fixdepth', v: Dv, t: 'Глубина ' + nf(Dv) + ' м' }];
    if (V + 1e-6 >= 15) push('ok', 'Газовый котёл, объём помещения ' + nf(V) + ' м³ (не меньше 15 м³), ' + ref5);
    else if (g.open) push('bad', 'Газовый котёл с открытой камерой сгорания: объём помещения ' + nf(V) + ' м³ меньше 15 м³, ' + ref5 + '. Увеличьте помещение (глубина ' + nf(Dv) + ' м при длине ' + nf(c.L) + ' м)', vfix);
    else push('warn', 'Объём помещения ' + nf(V) + ' м³ меньше 15 м³: для котла с открытой камерой СП 402 (п. 5.5) требует 15 м³, для закрытой камеры (как у котлов каталога) минимума в тексте нет — уточните у газовой службы', vfix);
    if (g.open && c.H < 2.5 - 0.005) push('bad', 'Газовый котёл с открытой камерой: высота помещения ' + nf(c.H) + ' м меньше 2,5 м, ' + ref5);
    if (g.n > 2) push('bad', 'В помещении ' + g.n + ' газовых котла: не более двух, СП 402.1325800.2018, п. 5.7');
  }
  function wall() {
    var T = S.T, b = new T.Box3().setFromObject(S.root), sz = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
    var w = sz.x + 2.2, h = sz.y + 1.4;
    S.fy = Math.min(S.floorY != null ? S.floorY : floorLevel(b.min.y), b.min.y); S.zb = -0.004; S.eqBox = b;
    S.box = b; buildRoom();
    S.sun.position.set(c.x - 1.6, b.max.y + 2.4, 3.2); S.sun.target.position.set(c.x, c.y, 0);
    var sc = S.sun.shadow.camera; sc.left = -w / 2; sc.right = w / 2; sc.top = h / 2 + 1; sc.bottom = -h / 2 - 1; sc.near = 0.5; sc.far = 12; sc.updateProjectionMatrix();
  }
  function buildRoom() {
    var T = S.T, cfg = roomCfg(), e = eqInfo(), fy = S.fy, zb = S.zb, t = ROOM.t;
    if (S.room) { S.root.remove(S.room.group); S.room.group.traverse(function (o) { if (o.isMesh) { o.geometry.dispose(); } }); }
    var x0 = e.x0 - cfg.off, x1 = x0 + cfg.L, D = zb + cfg.D, H = cfg.H, yt = fy + H;
    var cut = new T.MeshStandardMaterial({ color: 0x5B6068, roughness: 0.9, metalness: 0, toneMapped: false });
    var rev = new T.MeshStandardMaterial({ color: 0xE4E6E9, roughness: 0.9, metalness: 0 });
    var room = new T.Group(); room.name = 'room';
    var R = S.room = { group: room, parts: [], cutMat: cut, revMat: rev, walls: [], cfg: cfg, x0: x0 };
    var noPick = function () { };
    // брусок по границам в мире; inner — номер грани в комнату (порядок BoxGeometry: +x, -x, +y, -y, +z, -z) и раскладка текстуры по ней
    var piece = function (xa, xb, ya, yb, za, zb2, inner, revs, owner) {
      if (xb - xa < 1e-3 || yb - ya < 1e-3 || zb2 - za < 1e-3) return null;
      var mats = [cut, cut, cut, cut, cut, cut]; (revs || []).forEach(function (i) { mats[i] = rev; });
      var m = new T.Mesh(new T.BoxGeometry(xb - xa, yb - ya, zb2 - za), mats);
      m.position.set((xa + xb) / 2, (ya + yb) / 2, (za + zb2) / 2); m.receiveShadow = true; m.raycast = noPick; room.add(m); owner.push(m);
      if (inner) R.parts.push({ mesh: m, idx: inner.idx, uA: inner.ax === 'x' ? xa : za, uL: inner.ax === 'x' ? xb - xa : zb2 - za, vA: ya - fy, vL: yb - ya, sg: inner.sg });
      return m;
    };
    // стена с проёмами. Стена в своих координатах: u вдоль неё от угла (как в настройках), w — толщина от внутренней грани наружу.
    // map(u0, u1, w0, w1) — границы бруска в мире
    var WD = {
      b: { len: cfg.L, ax: 'x', inner: { idx: 4, ax: 'x', sg: 1 }, map: function (u0, u1, w0, w1) { return [x0 + u0, x0 + u1, zb - w1, zb - w0]; }, rv: [0, 1], P: [0, 0, zb], N: [0, 0, 1] },
      f: { len: cfg.L, ax: 'x', inner: { idx: 5, ax: 'x', sg: -1 }, map: function (u0, u1, w0, w1) { return [x0 + u0, x0 + u1, D + w0, D + w1]; }, rv: [0, 1], P: [0, 0, D], N: [0, 0, -1] },
      l: { len: cfg.D, ax: 'z', inner: { idx: 0, ax: 'z', sg: -1 }, map: function (u0, u1, w0, w1) { return [x0 - w1, x0 - w0, zb + u0, zb + u1]; }, rv: [4, 5], P: [x0, 0, 0], N: [1, 0, 0] },
      r: { len: cfg.D, ax: 'z', inner: { idx: 1, ax: 'z', sg: 1 }, map: function (u0, u1, w0, w1) { return [x1 + w0, x1 + w1, zb + u0, zb + u1]; }, rv: [4, 5], P: [x1, 0, 0], N: [-1, 0, 0] }
    };
    var white = new T.MeshStandardMaterial({ color: 0xF4F5F6, roughness: 0.5, metalness: 0 });
    var leafM = new T.MeshStandardMaterial({ color: 0xC9CDD2, roughness: 0.6, metalness: 0 });
    var steelM = new T.MeshStandardMaterial({ color: 0x9AA1A9, roughness: 0.3, metalness: 0.8 });
    var glass = new T.MeshStandardMaterial({ color: 0xBFD9EE, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false });
    var bxw = function (W, mat, u0, u1, ya, yb, w0, w1, owner) {
      var q = W.map(u0, u1, w0, w1), m = W.ax === 'x' ? new T.Mesh(new T.BoxGeometry(q[1] - q[0], yb - ya, q[3] - q[2]), mat) : new T.Mesh(new T.BoxGeometry(q[1] - q[0], yb - ya, q[3] - q[2]), mat);
      m.position.set((q[0] + q[1]) / 2, (ya + yb) / 2, (q[2] + q[3]) / 2); m.castShadow = mat !== glass; m.receiveShadow = true; m.raycast = noPick; room.add(m); owner.push(m); return m;
    };
    Object.keys(WD).forEach(function (k) {
      var W = WD[k], objs = [], ext = W.ax === 'x' ? t : 0;           // задняя и передняя стены перекрывают углы боковых
      var holes = [];
      opsOf(cfg).forEach(function (o) {
        if (o.wall !== k) return;
        holes.push(o.k === 'win' ? { a: o.at, b: o.at + o.w, ya: fy + o.sill, yb: fy + o.sill + o.h, k: 'win' } : { a: o.at, b: o.at + o.w, ya: fy, yb: fy + Math.min(o.h || ROOM.door[1], H - 0.05), k: 'door' });
      });
      holes.sort(function (p, q) { return p.a - q.a; });
      // перекрытые проёмы склеиваются в один, чтобы стена не строилась кусками внахлёст (о перекрытии говорит проверка)
      var hs = []; holes.forEach(function (hh) { var lst = hs[hs.length - 1]; if (lst && hh.a < lst.b) { lst.b = Math.max(lst.b, hh.b); lst.ya = Math.min(lst.ya, hh.ya); lst.yb = Math.max(lst.yb, hh.yb); lst.k = 'mix'; } else hs.push(Object.assign({}, hh)); });
      var u = -ext, U = W.len + ext, uIdx = W.ax === 'x' ? [0, 1] : [4, 5];   // грани откоса: конец куска перед проёмом и начало куска после
      var mk = function (u0, u1, ya, yb, revs) { var q = W.map(u0, u1, 0, t); return piece(q[0], q[1], ya, yb, q[2], q[3], W.inner, revs, objs); };
      // у стен с отрицательным sg направление u в мире обратное: грань «конца» куска — другая
      var flip = false;                             // u на всех стенах идёт в мире вдоль +x или +z
      hs.forEach(function (hh) {
        mk(u, hh.a, fy, yt, [flip ? uIdx[1] : uIdx[0]]);
        mk(hh.a, hh.b, fy, hh.ya, [2]); mk(hh.a, hh.b, hh.yb, yt, [3]);
        u = hh.b;
      });
      mk(u, U, fy, yt, hs.length ? [flip ? uIdx[0] : uIdx[1]] : []);
      // столярка
      var cw = 0.07, cp = 0.015;
      hs.forEach(function (hh) {
        if (hh.k === 'door') {
          var dh = hh.yb - fy;
          bxw(W, white, hh.a - cw, hh.a, fy, fy + dh + cw, -cp, 0, objs); bxw(W, white, hh.b, hh.b + cw, fy, fy + dh + cw, -cp, 0, objs);
          bxw(W, white, hh.a, hh.b, fy + dh, fy + dh + cw, -cp, 0, objs);
          bxw(W, leafM, hh.a + 0.01, hh.b - 0.01, fy + 0.01, fy + dh - 0.01, t / 2 - 0.02, t / 2 + 0.02, objs);
          var hu = flip ? hh.a + 0.05 : hh.b - 0.17;
          bxw(W, steelM, hu, hu + 0.12, fy + 1.0, fy + 1.02, t / 2 - 0.07, t / 2 - 0.02, objs);
        } else if (hh.k === 'win') {
          var f0 = t / 2 - 0.035, f1 = t / 2 + 0.035, fw = 0.06, mid = (hh.a + hh.b) / 2;
          bxw(W, white, hh.a, hh.b, hh.ya, hh.ya + fw, f0, f1, objs); bxw(W, white, hh.a, hh.b, hh.yb - fw, hh.yb, f0, f1, objs);
          bxw(W, white, hh.a, hh.a + fw, hh.ya, hh.yb, f0, f1, objs); bxw(W, white, hh.b - fw, hh.b, hh.ya, hh.yb, f0, f1, objs);
          bxw(W, white, mid - 0.03, mid + 0.03, hh.ya, hh.yb, f0, f1, objs);
          bxw(W, glass, hh.a + fw, hh.b - fw, hh.ya + fw, hh.yb - fw, t / 2 - 0.004, t / 2 + 0.004, objs);
          if (window.WeatherEnv) {          // за окном: небо по времени суток и погоде, осадки, мороз на стекле, гирлянда (weather_env.js)
            var wq = W.map(hh.a, hh.b, 0, t), wcy = (hh.ya + hh.yb) / 2;
            var wenv = window.WeatherEnv.windowEnv({ T: T, w: hh.b - hh.a, h: hh.yb - hh.ya, t: t, sky: true, frost: true, eyeY: fy + 1.45 - wcy, bulb: 0.02 });
            wenv.group.position.set((wq[0] + wq[1]) / 2, wcy, (wq[2] + wq[3]) / 2); wenv.group.rotation.y = Math.atan2(W.N[0], W.N[2]);
            room.add(wenv.group); (R.wx = R.wx || []).push(wenv);
          }
          bxw(W, white, hh.a - 0.06, hh.b + 0.06, hh.ya - 0.03, hh.ya, -0.16, f0, objs);
        }
      });
      R.walls.push({ k: k, objs: objs, P: new T.Vector3(W.P[0], W.P[1], W.P[2]), N: new T.Vector3(W.N[0], W.N[1], W.N[2]) });
    });
    // плита пола: верх — пол комнаты, торцы — разрез
    var fl = new T.Mesh(new T.BoxGeometry(cfg.L + 2 * t, ROOM.slab, cfg.D + 2 * t), [cut, cut, cut, cut, cut, cut]);
    fl.position.set((x0 + x1) / 2, fy - ROOM.slab / 2, (zb + D) / 2); fl.receiveShadow = true; fl.raycast = noPick; room.add(fl);
    R.floor = fl;
    S.root.add(room);
    R.box = new T.Box3(new T.Vector3(x0 - t, fy - ROOM.slab, zb - t), new T.Vector3(x1 + t, yt, D + t));
    S.floor = fl; S.wallMesh = fl; applyWall();
    S.bc = R.box.getCenter(new T.Vector3()); S.br = R.box.getSize(new T.Vector3()).length() / 2 + 0.6;      // глубина камеры — по всей комнате
    R.check = roomCheck(cfg); applyHits(R);
    if (S.cam) roomCull(true);
    roomUi();
  }
  // ── панель «Помещение»: размеры комнаты, дверь и окно, сдвиг оборудования, итог проверки. Значение сохраняется в смете (state.boilerRoom)
  function wxRow() {
    var WE = window.WeatherEnv; if (!WE) return '';
    var st = WE.get();
    return '<div class="sub">Вид из окна</div><label class="wxl" title="Небо, осадки и свет по времени суток и погоде города объекта"><input type="checkbox" data-wx="on"' + (st.enabled ? ' checked' : '') + '> Погода и время суток за окном</label>' +
      (st.enabled ? '<div class="note">' + esc(WE.describe(st)) + '</div>' : '') +
      '';
  }
  if (window.WeatherEnv) window.WeatherEnv.onChange(function () { var a = document.activeElement; if (S && S.wrap && S.wrap.isConnected && !(a && /^(INPUT|SELECT)$/.test(a.tagName) && a.type !== 'checkbox')) roomUi(); });
  function roomUi() {
    var R = S.room; if (!R) return;
    var btn = S.wrap.querySelector('.r3-roomb'), pan = S.wrap.querySelector('.r3-room'); if (!btn) return;
    var c = R.cfg, lv = R.check.some(function (x) { return x.lvl === 'bad'; }) ? 'bad' : R.check.some(function (x) { return x.lvl === 'warn'; }) ? 'warn' : 'ok';
    btn.className = 'r3-roomb ' + lv + (pan.style.display === 'none' ? '' : ' on');
    btn.innerHTML = '<i></i>Помещение ' + nf(c.L) + ' × ' + nf(c.D) + ' м' + (lv === 'bad' ? ': не помещается' : lv === 'warn' ? ': есть замечания' : '');
    if (pan.style.display === 'none') return;
    var inp = function (f, v, st) { return '<input type="number" inputmode="decimal" step="' + (st || 0.05) + '" min="0" data-f="' + f + '" value="' + r2(v) + '">'; };
    var sel = function (f, v, none) { return '<select data-f="' + f + '">' + (none ? '<option value=""' + (v ? '' : ' selected') + '>нет</option>' : '') + ['l', 'r', 'f', 'b'].map(function (k) { return '<option value="' + k + '"' + (v === k ? ' selected' : '') + '>' + WALL_NAME[k] + '</option>'; }).join('') + '</select>'; };
    var dr = c.door, wn = c.win, cd = c.card, pl = c.plan;
    var mv = '<div class="sub">Оборудование на стене</div><div class="gr mv"><button type="button" data-r="auto" class="' + (c.auto ? 'on' : '') + '" title="Оборудование по центру стены, в обход окна и двери за ним">Авто</button>' +
      '<button type="button" data-r="left" aria-label="Левее">‹</button><label>От левого угла, м' + inp('off', c.off) + '</label><button type="button" data-r="right" aria-label="Правее">›</button></div>' +
      '<div class="sub">Проверка</div><div class="ck">' + R.check.map(function (x) {
        return '<div class="' + x.lvl + '">' + esc(x.t) + (x.fix ? '<span class="fx">' + x.fix.map(function (f) { return '<button type="button" data-r="' + f.r + '"' + (f.v != null ? ' data-v="' + f.v + '"' : '') + '>' + esc(f.t) + '</button>'; }).join('') + '</span>' : '') + '</div>'; }).join('') + '</div>';
    var LAYS = [['auto', 'Авто: по стене, не помещается — углом'], ['wall', 'По одной стене'], ['G', 'Г-образно (угол)'], ['P', 'П-образно (три стены)']];
    var layNote = S.fold ? (c.layout === 'auto' ? 'Оборудование не помещается на одной стене, поэтому собрано углом. ' : '') + (S.fold.mode === 'P' ? 'Три стены: слева, сзади, справа.' : 'Две стены: сзади и ' + (S.fold.side === 'l' ? 'слева' : 'справа') + '.')
      : S.foldFail ? 'Ни по одной стене, ни углом оборудование в такое помещение не встаёт: увеличьте его.' : '';
    mv = '<div class="sub">Расстановка оборудования</div><div class="gr' + (c.layout === 'G' || (S.fold && S.fold.mode === 'G' && c.layout === 'auto') ? ' two' : ' one') + '"><label>Компоновка<select data-f="layout">' + LAYS.map(function (k) { return '<option value="' + k[0] + '"' + (c.layout === k[0] ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select></label>' +
      (c.layout === 'G' || (S.fold && S.fold.mode === 'G' && c.layout === 'auto') ? '<label>Угол<select data-f="cside">' + [['', 'Авто'], ['r', 'Справа'], ['l', 'Слева']].map(function (k) { return '<option value="' + k[0] + '"' + (c.cside === k[0] ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select></label>' : '') + '</div>' +
      (layNote ? '<div class="note">' + esc(layNote) + '</div>' : '') + mv;
    if (pl) {
      var ro = function (t, v) { return '<label>' + t + '<input type="text" disabled value="' + v + '"></label>'; };
      var opName = function (o) { return o.k === 'win' ? 'Окно' : o.k === 'gate' ? 'Ворота' : 'Дверь'; };
      var ops = opsOf(c);
      pan.innerHTML = '<div class="hd"><b>Помещение котельной</b><button type="button" data-r="close" aria-label="Закрыть">×</button></div>' +
        '<div class="note src">Взято из плана дома: помещение «' + esc(pl.name) + '», ' + pl.floor + ' этаж, ' + nf(pl.area) + ' м². Размеры, окна и двери меняются в плане, здесь — только расстановка оборудования.' +
        (pl.rect ? '' : ' Контур не прямоугольный: на виде — описанный прямоугольник.') + '</div>' +
        '<div class="gr">' + ro('Длина, м', nf(c.L)) + ro('Глубина, м', nf(c.D)) + ro('Высота, м', nf(c.H)) + '</div>' +
        '<div class="sub">Стена с оборудованием</div><div class="gr one"><label>Сторона контура<select data-f="pw">' + pl.sides.map(function (sd, i) {
          return '<option value="' + i + '"' + (i === c.pw ? ' selected' : '') + '>' + (i + 1) + ': ' + nf(sd.len) + ' м' + (sd.t ? ', ' + sd.t : '') + '</option>'; }).join('') + '</select></label></div>' +
        '<div class="sub">Окна и двери</div><div class="ops">' + (ops.length ? ops.map(function (o) {
          return '<div>' + opName(o) + ' ' + nf(o.w) + ' м — ' + WALL_NAME[o.wall] + ', от угла ' + nf(o.at) + ' м' + (o.k === 'win' ? ', подоконник ' + nf(o.sill) + ' м' : '') + '</div>'; }).join('') : '<div>В плане у помещения нет окон и дверей</div>') + '</div>' +
        mv +
        '<div class="gr two"><button type="button" data-r="plan" class="rs">Изменить в плане</button><button type="button" data-r="reset" class="rs">Сбросить расстановку</button></div>';
      return;
    }
    pan.innerHTML = '<div class="hd"><b>Помещение котельной</b><button type="button" data-r="close" aria-label="Закрыть">×</button></div>' +
      (cd ? '<div class="note src">Связано с помещением «' + esc(cd.name) + '» расчёта по комнатам: площадь ' + nf(cd.area) + ' м² и окно меняются и там, теплопотери пересчитываются. Высота — высота этажа из параметров объекта.' + (cd.nWin > 1 ? ' В карточке окон ' + cd.nWin + ', на виде — первое.' : '') + '</div>'
        : '<div class="note">Размеры задаются здесь и хранятся в смете. Если включить расчёт по комнатам и добавить помещение «Котельная», размеры будут связаны с ним.</div>') +
      '<div class="note">От угла: на стенах слева и справа — от стены с оборудованием, на остальных — от левого угла.</div>' +
      '<div class="gr"><label title="Длина стены, у которой стоит оборудование">Длина, м' + inp('L', c.L) + '</label><label>Глубина, м' + inp('D', c.D) + '</label><label>Высота, м' + (cd ? '<input type="text" disabled value="' + nf(c.H) + '" title="Высота этажа: меняется в параметрах объекта">' : inp('H', c.H)) + '</label></div>' +
      (dr ? '<div class="sub">Дверь</div><div class="gr"><label>Стена' + sel('door.wall', dr.wall) + '</label><label>От угла, м' + inp('door.at', dr.at) + '</label><label>Ширина, м' + inp('door.w', dr.w) + '</label></div>' : '') +
      '<div class="sub">Окно</div><div class="gr"><label>Стена' + sel('win.wall', wn && wn.wall, true) + '</label>' + (wn ? '<label>От угла, м' + inp('win.at', wn.at) + '</label><label>Ширина, м' + inp('win.w', wn.w) + '</label>' : '') + '</div>' +
      mv +
      '<button type="button" data-r="reset" class="rs">' + (cd ? 'Сбросить расстановку: дверь, окно, оборудование' : 'Подобрать помещение под оборудование') + '</button>' + wxRow();
  }
  // правка из панели: текущие настройки + изменение → в смету, комната строится заново (оборудование и трубы не трогаются)
  function roomSet(fn) {
    var c = JSON.parse(JSON.stringify(S.room.cfg));
    fn(c);
    var card = c.card; delete c.card; if (c.plan) { card = null; delete c.more; } delete c.plan;
    A.state.boilerRoom = c; try { A.saveState(); } catch (e) { }
    if (card) cardWrite(c);           // карточка помещения и смета: render() пересоберёт вид, если от площади поменялось оборудование
    if (S && S.room) {
      // угловая расстановка двигает узлы и трубы: нужна пересборка сцены; обычная стена — только комната заново
      if (S.fold || S.flat && wantFold(c)) rebuildScene(); else { buildRoom(); drawViews(); }
    }
  }
  function bindRoomUi() {
    var wrap = S.wrap, pan = wrap.querySelector('.r3-room');
    if (KEEP.room) pan.style.display = '';
    wrap.querySelector('.r3-roomb').addEventListener('click', function () { pan.style.display = pan.style.display === 'none' ? '' : 'none'; roomUi(); });
    pan.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    pan.addEventListener('wheel', function (e) { e.stopPropagation(); }, { passive: true });
    pan.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-r]'); if (!b) return;
      var r = b.getAttribute('data-r');
      if (r === 'close') { pan.style.display = 'none'; roomUi(); return; }
      if (r === 'plan') { if (A.openPlanEditor) A.openPlanEditor(); return; }
      if (r === 'reset') { if (S.room.cfg.plan) { A.state.boilerRoom = null; try { A.saveState(); } catch (x) { } buildRoom(); drawViews(); msg('Расстановка сброшена, помещение — по плану дома'); return; }
        if (S.room.cfg.card && A.state.boilerRoom) { var k = A.state.boilerRoom; A.state.boilerRoom = { L: k.L, D: k.D, H: k.H }; } else A.state.boilerRoom = null; try { A.saveState(); } catch (x) { } buildRoom(); drawViews(); msg(S.room.cfg.card ? 'Расстановка сброшена, размеры — по карточке помещения' : 'Помещение подобрано под оборудование'); return; }
      if (r === 'fixwin') { var wv = +b.getAttribute('data-v'); roomSet(function (c) { if (c.win) { c.win.w = wv; c.win.at = Math.max(0, Math.min(wallLen(c, c.win.wall) - wv, c.win.at)); } else c.win = { wall: 'r', at: Math.max(0.1, r2((c.D - wv) / 2)), w: wv, sill: ROOM.win[2], h: ROOM.win[1], k: 'win' }; }); msg('Окно ' + nf(wv) + ' м: остекление по норме'); return; }
      if (r === 'fixdepth') { var dv = +b.getAttribute('data-v'); roomSet(function (c) { c.D = dv; }); msg('Глубина помещения ' + nf(dv) + ' м'); return; }
      if (r === 'auto') roomSet(function (c) { c.auto = !c.auto; });
      if (r === 'left' || r === 'right') roomSet(function (c) { c.auto = false; c.off = r2(c.off + (r === 'left' ? -0.05 : 0.05)); });
    });
    pan.addEventListener('change', function (e) {
      var wx = e.target.getAttribute && e.target.getAttribute('data-wx');
      if (wx === 'on') { window.WeatherEnv.setEnabled(e.target.checked); return; }
      var f = e.target.getAttribute && e.target.getAttribute('data-f'); if (!f) return;
      var raw = String(e.target.value).replace(',', '.'), v = +raw;
      roomSet(function (c) {
        if (f === 'win.wall') { if (!raw) c.win = null; else { c.win = c.win || { at: 0.5, w: ROOM.win[0] }; c.win.wall = raw; } return; }
        if (f === 'door.wall') { c.door.wall = raw; return; }
        if (f === 'pw') { c.pw = +raw; c.auto = true; return; }
        if (f === 'layout') { c.layout = /^(wall|G|P)$/.test(raw) ? raw : 'auto'; c.auto = true; return; }
        if (f === 'cside') { c.cside = /^(l|r)$/.test(raw) ? raw : ''; c.auto = true; return; }
        if (!isFinite(v)) return;
        var p = f.split('.');
        if (p.length === 2) c[p[0]][p[1]] = v; else c[f] = v;
        if (f === 'off') c.auto = false;
      });
    });
  }

  // план дома сохранён в соседней вкладке (или вернулись в калькулятор): помещение на открытом виде перестраивается,
  // если из плана пришло другое. Калькулятор забирает план своим обработчиком storage, поэтому сверка — после него
  function planRefresh() {
    setTimeout(function () {
      if (!S || !S.room || !S.wrap || !S.wrap.isConnected) return;
      var was = JSON.stringify(S.room.cfg), c; try { c = JSON.stringify(roomCfg()); } catch (e) { return; }
      if (c === was) return;
      if (S.fold || (S.flat && wantFold(JSON.parse(c)))) { rebuildScene(); return; }
      buildRoom(); drawViews(); msg(S.room.cfg.plan ? 'Помещение обновлено по плану дома' : 'Помещение обновлено');
    }, 60);
  }
  window.addEventListener('storage', function (e) { if (!e.key || e.key === 'floor_plans_v1') planRefresh(); });
  window.addEventListener('focus', planRefresh);
  // стена, что оказалась между камерой и комнатой (камера снаружи за её плоскостью), не рисуется — комната видна в разрезе с любой стороны
  function roomCull(force) {
    var R = S.room; if (!R) return;
    var cp = S.cam.position;
    R.walls.forEach(function (w) {
      var vis = cp.clone().sub(w.P).dot(w.N) > 0;
      if (force || w.vis !== vis) { w.vis = vis; w.objs.forEach(function (o) { o.visible = vis; }); }
    });
  }


  // камера: вид спереди по размеру сцены или сохранённый
  function fit(initial) {
    var T = S.T, b = S.box, sz = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
    var sv = initial ? savedView(vk()) : null;
    var asp = Math.max(0.3, S.wrap.clientWidth / Math.max(1, S.wrap.clientHeight));
    var fov = S.cam.fov * Math.PI / 180;
    // Вид спереди: ближние к камере детали (патрубки, выступающие агрегаты) выглядят крупнее, чем у центра сцены, поэтому дистанция
    // считается до плоскости самого переднего угла габарита, а не до центра. На телефоне стоймя запас по краям меньше: модель крупнее.
    var narrow = asp < 0.8, th = Math.tan(fov / 2), mg = narrow ? 1.05 : 1.12, need = Math.max(sz.x / 2 / (th * asp), sz.y / 2 / th) * mg;
    var dist = need + Math.max(0, b.max.z - c.z) + 0.04;
    S.home = { p: [c.x, c.y, c.z + dist], t: [c.x, c.y, 0.05] };
    if (S.fold && S.room) {          // угловая расстановка: кадр на всю комнату, чуть сбоку и сверху, чтобы боковая стена с оборудованием была видна
      var rb = S.room.box, rs = rb.getSize(new T.Vector3()), rc = rb.getCenter(new T.Vector3()), sg = S.fold.mode === 'P' ? 0 : S.fold.side === 'l' ? -1 : 1;
      var nd = Math.max(rs.x / 2 / (th * asp), rs.y / 2 / th) * mg * 0.8 + rs.z * 0.55;
      S.home = { p: [rc.x - sg * nd * 0.4, c.y + nd * 0.2, rc.z + nd], t: [rc.x, c.y, rc.z * 0.8] };
    }
    S.ctl.maxDistance = Math.max(14, dist * 1.6);                     // широкая сцена на телефоне стоймя требует больше 14 м: прежний предел обрезал вид по краям
    var v = sv || S.home;
    S.cam.position.set(v.p[0], v.p[1], v.p[2]); S.ctl.target.set(v.t[0], v.t[1], v.t[2]); S.ctl.update();
    if (sv && sv.hid) { sv.hid.forEach(function (k) { setFade(k, true); }); }
  }

  function setFade(key, on) {
    var T = S.T, arr = S.comps[key]; if (!arr) return;
    if (on) S.hid[key] = 1; else delete S.hid[key];
    arr.forEach(function (o) {
      if (on) {
        if (!o.userData.om) o.userData.om = o.material;
        var ms = (Array.isArray(o.material) ? o.material : [o.material]).map(function (m) { var c = m.clone(); c.transparent = true; c.opacity = 0.1; c.depthWrite = false; return c; });
        o.material = Array.isArray(o.material) ? ms : ms[0]; o.castShadow = false;
      } else if (o.userData.om) { o.material = o.userData.om; o.userData.om = null; o.castShadow = true; }
    });
  }

  // ── насосы групп: кадр группы с базовым насосом (STOUT SPC-0011 или ROMMER PROFI), нужный насос — отдельным GLB поверх по габариту
  // (tools/export_pump_glb.py). Так замена насоса на 3D-виде не требует отдельных кадров групп на каждый насос.
  var PUMP_DIR = 'models3d/pumps/';
  function famOf(pf) { return pf ? String(pf).replace(/^_/, '') : 'default'; }
  function loadPumpGlb(fam) {
    S.pumpGlb = S.pumpGlb || {};
    if (!S.pumpGlb[fam]) S.pumpGlb[fam] = new Promise(function (res) {
      S.gl.load(PUMP_DIR + 'pump_' + fam + '.glb?v=' + GLB_V, function (g) {
        // насос рассматривают вблизи и под углом: без анизотропной фильтрации надписи на лице мотора «плывут» и мылятся
        var an = S.r && S.r.capabilities ? S.r.capabilities.getMaxAnisotropy() : 1;
        g.scene.traverse(function (m) { if (m.isMesh && m.material && m.material.map) { m.material.map.anisotropy = an; m.material.map.needsUpdate = true; } });
        res(g.scene);
      }, null, function () { res(null); });
    });
    return S.pumpGlb[fam];
  }
  // Штатные насосы всех групп коллектора лежат в сцене одним компонентом «kit#0» (их коробки соприкасаются), а заменять надо каждый
  // отдельно: меши делятся на насосы по положению слева направо (перекрывающиеся по X отрезки — один насос), номер = номер группы.
  // детали самого насоса в кадре группы; соседние детали того же компонента (нижняя половина, полка, ребро, гайка и гнездо крана) насосу не принадлежат:
  // раньше они уходили вместе с ним, а их нижняя точка на 6,5 см ниже гайки насоса сдвигала новый насос вниз
  var PUMP_PART = /^(гайка_насоса|корпус_патрубки|улитка|мотор|лицо_мотора|клеммная_коробка|рёбра_крышки|кабельный_ввод|винт_крышки|хвостовик_под_насос)/;
  function tagPumps(fid) {
    S.pumpN = S.pumpN || {};
    if (S.pumpN[fid] !== undefined) return S.pumpN[fid];
    var ms = [];
    Object.keys(S.comps).forEach(function (k) { if (k.indexOf('hydro|' + fid + '|kit#') === 0) S.comps[k].forEach(function (o) { if (!o.userData.overlay && PUMP_PART.test(o.name)) ms.push(o); }); });
    var iv = ms.map(function (o) { var b = new S.T.Box3().setFromObject(o); return { o: o, a: b.min.x, z: b.max.x }; }).sort(function (p, q) { return p.a - q.a; });
    var n = -1, end = -1e9;
    iv.forEach(function (it) {
      if (it.a > end + 0.004) { n++; end = it.z; } else end = Math.max(end, it.z);
      it.o.userData.pump = n;
    });
    S.pumpN[fid] = n + 1;
    return n + 1;
  }
  function isKit(k, fid) { return k.indexOf('hydro|' + fid + '|kit#') === 0 || k.indexOf('ufhmix|' + fid + '|pump#') === 0; }
  function bakedOf(fid, i) {
    var out = [];
    Object.keys(S.comps).forEach(function (k) { if (isKit(k, fid)) S.comps[k].forEach(function (o) { if (!o.userData.overlay && o.userData.pump === i) out.push(o); }); });
    return out;
  }
  function overlayOf(fid, i) {
    var out = [];
    Object.keys(S.comps).forEach(function (k) { if (isKit(k, fid)) S.comps[k].forEach(function (o) { if (o.userData.overlay && o.userData.pump === i) out.push(o); }); });
    return out;
  }
  function boxOf(arr) { var T = S.T, b = new T.Box3(); arr.forEach(function (o) { b.union(new T.Box3().setFromObject(o)); }); return b; }
  // ось подключения насоса: центр нижнего среза (накидная гайка и литой корпус осесимметричны и у всех насосов одинаковые) и нижняя точка.
  // Раньше насос вставал по центру габарита: у моторов с клеммной коробкой сбоку, у P10 и EVO габарит несимметричен, и насос садился
  // мимо патрубков на 3–15 мм (замер по моделям: ось у всех на x = 0, центры габаритов −0,015…0).
  function axisOf(arr) {
    var T = S.T, b = boxOf(arr), lim = b.min.y + 0.012, sl = new T.Box3(), v = new T.Vector3(), any = false;
    arr.forEach(function (o) {
      var p = o.geometry && o.geometry.attributes && o.geometry.attributes.position; if (!p) return;
      o.updateWorldMatrix(true, false);
      for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y < lim) { sl.expandByPoint(v); any = true; } }
    });
    var c = (any ? sl : b).getCenter(new T.Vector3());
    return { x: c.x, z: c.z, y: b.min.y };
  }
  // встать на место штатного насоса: ось на ось, низ на низ
  function seatPump(root, baked) {
    var T = S.T, ms = [];
    root.traverse(function (m) { if (m.isMesh) ms.push(m); });
    var a = axisOf(baked), b = axisOf(ms);
    root.position.add(new T.Vector3(a.x - b.x, a.y - b.y, a.z - b.z));
    root.updateMatrixWorld(true);
  }
  // у каждой группы свой насос: вид накладывает нужную модель на место именно этого штатного насоса (а не всех сразу)
  function applyPumps() {
    if (!S || !S.ready) return;
    S.pumpOv = S.pumpOv || {};
    S.spec.layers.forEach(function (Ly) {
      if (Ly.kind !== 'hydro') return;
      var baked = famOf(Ly.baked), fams = Ly.pfs || [], n = tagPumps(Ly.fid);
      for (var i = 0; i < n; i++) (function (i) {
        var sk = Ly.fid + '#' + i, want = fams[i] != null ? famOf(fams[i]) : famOf(Ly.pf), cur = S.pumpOv[sk];
        if (cur && cur.fam === want) return;
        var bk = bakedOf(Ly.fid, i); if (!bk.length) return;
        if (cur) {
          if (cur.root) S.root.remove(cur.root);
          Object.keys(S.comps).forEach(function (k) { S.comps[k] = S.comps[k].filter(function (o) { return !(o.userData.overlay && o.userData.pump === i && k.indexOf('hydro|' + Ly.fid + '|') === 0); }); });
          delete S.pumpOv[sk];
        }
        if (want === baked) { bk.forEach(function (o) { o.visible = true; }); return; }
        S.pumpOv[sk] = { fam: want, pending: true };
        loadPumpGlb(want).then(function (src) {
          var pend = S && S.pumpOv[sk];
          if (!src || !pend || !pend.pending || pend.fam !== want) { if (pend && pend.pending && pend.fam === want) delete S.pumpOv[sk]; return; }
          var root = src.clone(true), key = bk[0].userData.comp;
          root.position.set(0, 0, 0); root.updateMatrixWorld(true);
          seatPump(root, bk);
          bk.forEach(function (o) { o.visible = false; });
          root.traverse(function (m) {
            if (!m.isMesh) return;
            m.castShadow = true; m.receiveShadow = true; m.userData.comp = key; m.userData.overlay = 1; m.userData.pump = i;
            m.userData.box = new S.T.Box3().setFromObject(m);
            (S.comps[key] = S.comps[key] || []).push(m);
          });
          S.root.add(root); S.pumpOv[sk] = { fam: want, root: root };
        });
      })(i);
    });
  }

  // ── насос узла подмеса SDG-0120-001000: узел продаётся без насоса (гайки G 1 1/2" на 130 мм друг от друга), насос по смете (25/60-130 STOUT или
  // ROMMER PROFI) накладывается отдельной моделью models3d/pumps/pump_<семейство>130.glb: ось — по оси гайки клапана, низ — по низу гайки клапана
  function applyMixPumps() {
    if (!S || !S.ready) return;
    S.pumpOv = S.pumpOv || {};
    S.spec.layers.forEach(function (Ly) {
      if (Ly.kind !== 'ufhmix') return;
      var sk = Ly.fid + '#0', want = Ly.pf ? famOf(Ly.pf) : '', cur = S.pumpOv[sk];
      if (cur && cur.fam === want) return;
      if (cur) {
        if (cur.root) S.root.remove(cur.root);
        Object.keys(S.comps).forEach(function (k) { S.comps[k] = S.comps[k].filter(function (o) { return !(o.userData.overlay && k.indexOf('ufhmix|' + Ly.fid + '|pump#') === 0); }); });
        delete S.pumpOv[sk];
      }
      if (!want) return;
      var nut = [];
      Object.keys(S.comps).forEach(function (k) { if (k.indexOf('ufhmix|' + Ly.fid + '|') === 0) S.comps[k].forEach(function (o) { if (/^гайка_насоса_\(клапан\)/.test(o.name)) nut.push(o); }); });
      if (!nut.length) return;
      S.pumpOv[sk] = { fam: want, pending: true };
      loadPumpGlb(want).then(function (src) {
        var pend = S && S.pumpOv[sk];
        if (!src || !pend || !pend.pending || pend.fam !== want) { if (pend && pend.pending && pend.fam === want) delete S.pumpOv[sk]; return; }
        var root = src.clone(true), key = 'ufhmix|' + Ly.fid + '|pump#0';
        root.position.set(0, 0, 0); root.updateMatrixWorld(true);
        seatPump(root, nut);
        root.traverse(function (m) {
          if (!m.isMesh) return;
          m.castShadow = true; m.receiveShadow = true; m.userData.comp = key; m.userData.overlay = 1; m.userData.pump = 0;
          m.userData.box = new S.T.Box3().setFromObject(m);
          (S.comps[key] = S.comps[key] || []).push(m);
        });
        S.root.add(root); S.pumpOv[sk] = { fam: want, root: root };
      });
    });
  }

  // ── выбор насоса: щелчок по насосу открывает «витрину» — камера подходит к группе, остальное гаснет, перед группой в ряд стоят
  // насосы-варианты (вращаются), под каждым имя и цена; щелчок по варианту заменяет насос в смете и на виде, по пустому месту — закрывает
  function openPicker(compKey, pumpIdx) {
    var T = S.T, fid = compKey.split('|')[1], idx = pumpIdx != null ? pumpIdx : 0;
    var opts = window.RoomView.pumpOptions(idx, fid); if (!opts || !opts.list.length) return;
    var ov = S.pumpOv && S.pumpOv[fid + '#' + idx];
    var meshes = (ov && ov.root ? overlayOf(fid, idx) : bakedOf(fid, idx));
    if (!meshes.length) return;
    var C = boxOf(meshes).getCenter(new T.Vector3());
    var P = { key: compKey, fid: fid, idx: idx, mix: /^ufhmix\|/.test(compKey), many: opts.n > 1, opts: opts, items: [], group: new T.Group(), saved: { p: S.cam.position.toArray(), t: S.ctl.target.toArray() }, faded: [], hover: -1, t0: performance.now(), C: C };
    var n = opts.list.length;
    // раскладка вариантов: в ряд на широком экране, в две колонки на телефоне стоймя (ряд из четырёх не помещался, плашки налезали друг на друга)
    var cw = S.wrap.clientWidth || 1, ch = S.wrap.clientHeight || 1, asp = cw / ch, cols = asp < 0.85 ? Math.min(2, n) : n, rows = Math.ceil(n / cols);
    var gapX = cols < n ? 0.26 : 0.2, gapY = 0.34;
    S.picker = P;
    Promise.all(opts.list.map(function (o) { return loadPumpGlb(o.fam); })).then(function (srcs) {
      if (!S || S.picker !== P) return;
      opts.list.forEach(function (o, i) {
        if (!srcs[i]) return;
        var holder = new T.Group(), root = srcs[i].clone(true);
        root.updateMatrixWorld(true);
        var cc = new T.Box3().setFromObject(root).getCenter(new T.Vector3());
        root.position.set(-cc.x, -cc.y, -cc.z);                       // вращение вокруг своего центра
        holder.add(root);
        holder.position.set(C.x + ((i % cols) - (cols - 1) / 2) * gapX, C.y + 0.02 + ((rows - 1) / 2 - Math.floor(i / cols)) * gapY, C.z + 0.36);
        root.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.userData.pickIdx = i; } });
        P.group.add(holder);
        var el = document.createElement('div'); el.className = 'r3-pk' + (o.cur ? ' cur' : '');
        // при нескольких группах у каждого варианта две кнопки: заменить насос только этой группы или во всех группах сразу
        el.innerHTML = '<b>' + esc(o.name) + '</b><span>' + (o.price ? Number(o.price).toLocaleString('ru-RU') + ' ₽' : '') + '</span>' +
          (P.many ? '<i data-s="one">' + (o.cur ? 'сейчас' : 'этой группе') + '</i><i data-s="all">всем</i>' : '<i data-s="all">' + (o.cur ? 'сейчас' : 'выбрать') + '</i>');
        // плашка — обычный элемент поверх canvas: щелчок по ней до canvas не доходит, поэтому свой обработчик
        el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        el.addEventListener('pointerup', function (e) { e.stopPropagation(); });
        el.addEventListener('click', function (e) { e.stopPropagation(); var b = e.target.closest && e.target.closest('i'); pickerChoose(i, b ? b.getAttribute('data-s') : (P.many ? 'one' : 'all')); });
        el.addEventListener('pointerenter', function () { if (S.picker === P) P.hover = i; });
        el.addEventListener('pointerleave', function () { if (S.picker === P && P.hover === i) P.hover = -1; });
        S.wrap.appendChild(el);
        P.items.push({ o: o, holder: holder, el: el, i: i });
      });
    });
    S.scene.add(P.group);
    // остальное гаснет: трубы скрыты, детали прозрачные (кроме уже прозрачных пользователем)
    if (S.pipeGroup) S.pipeGroup.visible = false;
    Object.keys(S.comps).forEach(function (k) {
      if (S.hid[k]) return;
      if (isKit(k, fid)) return;
      setFade(k, true); P.faded.push(k);
    });
    P.covers = (S.covers || []).map(function (c) { return [c, c.visible]; }); (S.covers || []).forEach(function (c) { c.visible = false; });     // крышка открывается на время выбора
    // насосы остальных групп на время выбора тоже убираются: витрина стоит перед группой, и они только загораживают варианты
    P.others = [];
    for (var j = 0, nn = tagPumps(fid); j < nn; j++) if (j !== idx) {
      var oj = S.pumpOv && S.pumpOv[fid + '#' + j];
      (oj && oj.root ? overlayOf(fid, j) : bakedOf(fid, j)).forEach(function (o) { if (o.visible) { o.visible = false; P.others.push(o); } });
    }
    meshes.forEach(function (o) { o.visible = false; });                  // штатный насос уходит со своего места: варианты рядом, текущий среди них
    var bar = document.createElement('div'); bar.className = 'r3-pkbar'; bar.innerHTML = '<span>Выберите насос группы</span><button type="button">Закрыть</button>';
    bar.querySelector('button').addEventListener('click', function (e) { e.stopPropagation(); closePicker(); });
    S.wrap.appendChild(bar); P.bar = bar;
    // дистанция камеры: все варианты и их плашки в кадре при любой пропорции окна
    var th = Math.tan(S.cam.fov * Math.PI / 360), needW = ((cols - 1) * gapX + 0.26) * 1.15, needH = ((rows - 1) * gapY + 0.5) * 1.2;
    var dd = Math.max(needW / (2 * th * asp), needH / (2 * th), 0.9);
    flyTo([C.x, C.y - 0.02, C.z + 0.36 + dd], [C.x, C.y - 0.02, C.z + 0.36]);
  }
  function pickerHit(e) {
    var T = S.T, cvs = S.r.domElement, rc = cvs.getBoundingClientRect();
    S.ray.setFromCamera(new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1), S.cam);
    var hits = S.ray.intersectObject(S.picker.group, true);
    for (var i = 0; i < hits.length; i++) { var o = hits[i].object; if (o.userData.pickIdx !== undefined) return o.userData.pickIdx; }
    return -1;
  }
  function pickerChoose(i, scope) {
    var P = S.picker; if (!P) return;
    var it = P.items.filter(function (x) { return x.i === i; })[0]; if (!it) return;
    var all = !P.many || scope === 'all';
    if (it.o.cur && !all) { closePicker(); return; }
    var id = it.o.id, nm = it.o.name, idx = P.idx; closePicker();
    var ok = P.mix ? window.RoomView.pumpSwap(id, 0, P.fid) : (all ? window.RoomView.pumpSwap(id) : window.RoomView.pumpSwap(id, idx));
    if (ok) msg('Насос заменён' + (P.mix ? '' : (all ? ' во всех группах' : ' в этой группе')) + ': ' + nm);
    else msg('Не удалось заменить насос: в смете не найден насос группы');
  }
  function pickerClick(e) {
    var i = pickerHit(e);
    if (i < 0) { closePicker(); return; }
    pickerChoose(i);
  }
  function pickerTick() {
    var P = S.picker, t = (performance.now() - P.t0) / 1000, cvs = S.r.domElement, w = cvs.clientWidth, h = cvs.clientHeight;
    P.items.forEach(function (it) {
      var hv = P.hover === it.i;
      it.holder.rotation.y = t * 0.8 + it.i * 0.9;
      var sc = it.holder.scale.x + ((hv ? 1.18 : 1) - it.holder.scale.x) * 0.18; it.holder.scale.setScalar(sc);
      var v = it.holder.position.clone(); v.y -= 0.14; v.project(S.cam);
      it.el.style.left = ((v.x * 0.5 + 0.5) * w) + 'px'; it.el.style.top = ((-v.y * 0.5 + 0.5) * h) + 'px';
      it.el.classList.toggle('hv', hv);
    });
  }
  function closePicker(silent) {
    var P = S.picker; if (!P) return;
    S.picker = null;
    P.items.forEach(function (it) { it.el.remove(); });
    if (P.bar) P.bar.remove();
    S.scene.remove(P.group);
    P.faded.forEach(function (k) { if (S.comps[k]) setFade(k, false); });
    if (S.pipeGroup) S.pipeGroup.visible = true;
    (P.covers || []).forEach(function (q) { q[0].visible = q[1]; });
    var ov = S.pumpOv && S.pumpOv[P.fid + '#' + P.idx];
    if (ov && ov.root) overlayOf(P.fid, P.idx).forEach(function (o) { o.visible = true; });
    else bakedOf(P.fid, P.idx).forEach(function (o) { o.visible = true; });
    (P.others || []).forEach(function (o) { o.visible = true; });
    if (!silent) flyTo(P.saved.p, P.saved.t);
  }


  // ── поворот бойлера: щелчок по бойлеру показывает две стрелки «повернуть на 90°»; бойлер плавно поворачивается, затем сцена пересобирается
  // с новыми трубами (room_view.js: tankRoutes), камера остаётся прежней
  function openTankGizmo() {
    closeTankGizmo();
    if (!S.tankPivot) return;
    var ang = window.RoomView.tankAngle(), box = new S.T.Box3().setFromObject(S.tankHold), c = box.getCenter(new S.T.Vector3());
    var el = document.createElement('div'); el.className = 'r3-tg';
    el.innerHTML = '<span>Бойлер ' + (S.spec.side === 'l' ? 'слева от котла: ' : 'справа от котла: ') + (ang ? 'патрубки к стене, лицевая сторона к вам' : S.spec.side === 'l' ? 'патрубки к котлу, лицевая сторона влево' : 'как в проекте, лицевая сторона вправо') + '</span><button type="button" title="Повернуть бойлер">&#x21BB;</button><button type="button" class="sw" title="Переставить бойлер ' + (S.spec.side === 'l' ? 'вправо от котла' : 'влево от котла') + ': трубы перестроятся и проверятся">&#x21C4;</button>';
    el.addEventListener('click', function (e) {
      e.stopPropagation();
      var bt = e.target.closest && e.target.closest('button');
      if (!bt) return;
      if (bt.classList.contains('sw')) { closeTankGizmo(); window.RoomView.tankSwap(); } else rotateTank();
    });
    S.wrap.appendChild(el); S.tg = { el: el, at: new S.T.Vector3(c.x, box.max.y + 0.08, c.z) };
  }
  function closeTankGizmo() { if (S && S.tg) { S.tg.el.remove(); S.tg = null; } }
  function tankGizmoTick() {
    var g = S.tg; if (!g) return;
    var cvs = S.r.domElement, v = g.at.clone().project(S.cam);
    g.el.style.left = ((v.x * 0.5 + 0.5) * cvs.clientWidth) + 'px'; g.el.style.top = ((-v.y * 0.5 + 0.5) * cvs.clientHeight) + 'px';
  }
  function rotateTank() {
    if (!S || !S.tankPivot || S.rotating) return;
    // справа от котла 0 <-> 90 (по часовой), слева от котла 180 <-> 90: поворот на 90° в сторону стены и обратно
    var base = window.RoomView.tankSide() === 'l' ? 180 : 0, to = window.RoomView.tankAngle() === 90 ? base : 90;
    S.rotating = true; closeTankGizmo();
    if (S.pipeGroup) S.pipeGroup.visible = false;
    var pv = S.tankPivot, y0 = pv.rotation.y, y1 = -to * Math.PI / 180, t0 = performance.now();
    (function st(n) {
      var k = Math.min(1, (n - t0) / 520), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      pv.rotation.y = y0 + (y1 - y0) * e;
      if (k < 1) { requestAnimationFrame(st); return; }
      S.rotating = false;
      carryNext = true;                                    // камера остаётся: сцена пересоберётся с новыми трубами под тем же видом
      window.RoomView.tankRotate();
    })(t0);
  }
  // поворот бойлера применяется после раскладки деталей по компонентам: зоны сметы заданы по неповёрнутой модели
  function applyTankRot() {
    var T = S.T, Ly = S.spec.layers.filter(function (l) { return l.kind === 'dhw' && l.fid === 'w0'; })[0];
    if (!Ly || !S.tankPivot) return;
    S.tankPivot.rotation.y = -(Ly.rot || 0) * Math.PI / 180; S.tankHold.updateMatrixWorld(true);
    Object.keys(S.comps).forEach(function (k) { if (k.indexOf('dhw|w0|') === 0) S.comps[k].forEach(function (o) { o.userData.box = new T.Box3().setFromObject(o); }); });
    (S.lbox = S.lbox || {}).dhw = new T.Box3().setFromObject(S.tankHold);
  }
  var carryNext = false;

  // ── интерфейс
  // постоянная плашка с причиной (короткое сообщение в углу гасло за 2,6 с и на телефоне его не успевали прочесть)
  function failBanner(head) {
    var d = document.createElement('div'); d.className = 'r3-load'; d.style.cssText = 'background:rgba(255,255,255,.94);text-align:center;padding:16px;cursor:pointer';
    d.innerHTML = '<span><b>' + head + '</b><br>' + esc(S.why || 'нет ответа') + '<br>Проверьте вход в аккаунт «Профи» и связь, затем откройте вид снова. Нажмите, чтобы закрыть.</span>';
    d.onclick = function () { d.remove(); }; S.wrap.appendChild(d);
  }
  function msg(t) { var m = S.wrap.querySelector('.r3-msg'); m.textContent = t; m.classList.add('on'); clearTimeout(S.mt); S.mt = setTimeout(function () { m.classList.remove('on'); }, 2600); }
  function bar() { }                       // панель значков — в окне «На весь экран» (room_view.js), здесь только сцена
  function curView() {
    var c = S.cam.position, t = S.ctl.target, rd = function (v) { return Math.round(v * 1000) / 1000; };
    return { p: [rd(c.x), rd(c.y), rd(c.z)], t: [rd(t.x), rd(t.y), rd(t.z)], hid: Object.keys(S.hid) };
  }
  function flyTo(p, t) {
    var T = S.T, p0 = S.cam.position.clone(), t0 = S.ctl.target.clone(), p1 = new T.Vector3(p[0], p[1], p[2]), t1 = new T.Vector3(t[0], t[1], t[2]), t00 = performance.now();
    (function st(n) {
      var k = Math.min(1, (n - t00) / 380), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      S.cam.position.lerpVectors(p0, p1, e); S.ctl.target.lerpVectors(t0, t1, e); S.ctl.update();
      if (k < 1) requestAnimationFrame(st);
    })(t00);
  }
  function faceView(dir) {
    var T = S.T, c = S.box.getCenter(new T.Vector3()), d = S.cam.position.distanceTo(S.ctl.target);
    flyTo([c.x + dir[0] * d, c.y + dir[1] * d + (dir[1] ? 0 : 0), c.z + dir[2] * d + (dir[2] ? 0 : 0)], [c.x, c.y, 0.05]);
  }
  // готовые ракурсы: общий спереди, две изометрии сверху, сверху, затем крупно каждый узел, что есть в сборке.
  // Дистанция — по размеру сцены (как у исходного вида), крупный план — по габариту узла
  var NODE_VIEW = [['boiler', 'Котёл крупно'], ['hydro', 'Коллектор с группами крупно'], ['ufhmix', 'Узел подмеса крупно'], ['dhw', 'Бойлер крупно']];
  function presets() {
    var T = S.T, c = S.box.getCenter(new T.Vector3()), d = new T.Vector3().fromArray(S.home.p).distanceTo(new T.Vector3().fromArray(S.home.t));
    var at = function (box, dir, k) {
      var cc = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3()), u = new T.Vector3().fromArray(dir).normalize();
      var asp = Math.max(0.3, S.wrap.clientWidth / Math.max(1, S.wrap.clientHeight)), th = Math.tan(S.cam.fov * Math.PI / 360);
      var dd = k ? Math.max(sz.x / 2 / (th * asp), sz.y / 2 / th) * k + sz.z / 2 : d * 0.85;          // вид сверху под углом: сцена ужимается по ширине, ближе
      return { p: [cc.x + u.x * dd, cc.y + u.y * dd, cc.z + u.z * dd], t: [cc.x, cc.y, cc.z] };
    };
    var RB = (S.room && S.room.box) || S.box;          // изометрии и вид сверху — на всю комнату
    var out = [
      { t: 'Общий вид спереди', v: S.home },
      { t: 'Сверху слева', v: at(RB, [-0.85, 0.7, 1], 1.3) },
      { t: 'Сверху справа', v: at(RB, [0.85, 0.7, 1], 1.3) },
      { t: 'Сверху', v: at(RB, [0, 1, 0.3], 1.1) }
    ];
    NODE_VIEW.forEach(function (n) { var b = S.lbox && S.lbox[n[0]]; if (b && !b.isEmpty()) out.push({ t: n[1], v: at(b, [-0.3, 0.2, 1], 1.5) }); });
    return out;
  }
  function drawViews() {
    var el = S.wrap.querySelector('.r3-views'); if (!el) return;
    S.views = presets();
    el.innerHTML = S.views.map(function (v, i) { return '<button type="button" data-v="' + i + '" title="' + v.t + '" aria-label="' + v.t + '">' + (i + 1) + '</button>'; }).join('');
  }
  function markView(i) { S.wrap.querySelectorAll('.r3-views button').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-v') === i); }); }
  function saveAll() {
    if (typeof supabaseClient === 'undefined') return Promise.resolve({ msg: 'Нет связи с базой' });
    var all = Object.assign({}, DEF || {}); all[vk()] = curView();
    var me = (A._currentUserRow && A._currentUserRow.email) || null;
    return supabaseClient.from('app_settings').upsert({ key: 'room3d_views', value: all, updated_at: new Date().toISOString(), updated_by: me }, { onConflict: 'key' })
      .then(function (r) { if (r && r.error) return { msg: 'Не сохранилось: ' + r.error.message }; DEF = all; return { msg: 'Вид сохранён для всех пользователей' }; });
  }
  // команды панели окна: прозрачность, фиксация вида (себе / всем), сброс
  function cmd(a) {
    if (!S || !S.ready) return null;
    if (a === 'fade') {
      S.mode = !S.mode;
      if (!S.mode) { Object.keys(S.hid).forEach(function (k) { setFade(k, false); }); return { msg: 'Прозрачность выключена, детали возвращены' }; }
      return { msg: 'Щёлкните по детали, чтобы сделать её прозрачной; ещё раз — вернуть' };
    }
    if (a === 'check') {
      if (S.chk) { clearChk(); return { msg: 'Проверка сборки выключена' }; }
      return showChk();
    }
    if (a === 'covers') {
      // теплоизоляция группы из двух половин: лицевая крышка и задняя часть. Нажатия по кругу: закрыта → крышки сняты → сняты обе → закрыта
      if (!S.covers || !S.covers.length) return { msg: 'В этой сборке нет насосных групп' };
      syncCovState();
      var hasBack = !!(S.shells && S.shells.length);
      if (!S.coversOpen) { S.covers.forEach(function (o) { o.visible = false; }); syncCovState(); return { msg: 'Лицевые крышки сняты: видны насосы и арматура' + (hasBack ? '. Ещё раз — снять и заднюю часть' : '') }; }
      if (hasBack && !S.backOff) { S.shells.forEach(function (o) { o.visible = false; }); syncCovState(); return { msg: 'Задняя часть теплоизоляции снята' }; }
      S.covers.forEach(function (o) { o.visible = true; }); (S.shells || []).forEach(function (o) { o.visible = true; }); syncCovState();
      return { msg: 'Теплоизоляция групп закрыта' };
    }
    if (a === 'pcol') { setPcol(!PCOL); return { msg: PCOL ? 'Трубы окрашены по контурам: подача, обратка, бойлер, ХВС' : 'Трубы в цвете материала, контуры — цветными лентами' }; }
    if (a === 'save') { lsSet('rv3d:' + vk(), curView()); return { msg: 'Вид сохранён у вас: вернётся при следующем открытии' }; }
    if (a === 'saveall') { saveAll().then(function (r) { if (S && S.onMsg) S.onMsg(r.msg); }); return { msg: 'Сохраняю вид для всех…' }; }
    if (a === 'home') { flyTo(S.home.p, S.home.t); Object.keys(S.hid).forEach(function (k) { setFade(k, false); }); try { localStorage.removeItem('rv3d:' + vk()); } catch (e) { } delete MEM[vk()]; return { msg: 'Вид сброшен' }; }
    return null;
  }
  // состояние теплоизоляции по факту: крышки сняты у всех групп / сняты и задние половины
  function syncCovState() {
    S.coversOpen = !!(S.covers && S.covers.length) && S.covers.every(function (c) { return !c.visible; });
    S.backOff = !!(S.shells && S.shells.length) && S.shells.every(function (c) { return !c.visible; });
  }
  function isFade() { return !!(S && S.mode); }
  function coversOpen() { return !!(S && S.coversOpen); }

  // первая видимая деталь под курсором (насквозь через прозрачные не идём): нужна, чтобы щелчок по крышке не попадал в насос за ней
  // номер насоса (группы слева направо) под курсором: насосы разных групп лежат в одном компоненте, различаются меткой userData.pump
  function pumpHit(e) {
    var T = S.T, cvs = S.r.domElement, rc = cvs.getBoundingClientRect();
    S.ray.setFromCamera(new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1), S.cam);
    var hits = S.ray.intersectObject(S.root, true);
    for (var i = 0; i < hits.length; i++) { var o = hits[i].object; if (o.visible && o.userData.pump !== undefined && /^(hydro\|[^|]+\|kit#|ufhmix\|[^|]+\|pump#)/.test(o.userData.comp || '')) return o.userData.pump; }
    return 0;
  }
  function firstHit(e) {
    var T = S.T, cvs = S.r.domElement, rc = cvs.getBoundingClientRect();
    S.ray.setFromCamera(new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1), S.cam);
    var hits = S.ray.intersectObject(S.root, true);
    for (var i = 0; i < hits.length; i++) { var o = hits[i].object; if (o.visible && !(o.material && o.material.transparent && o.material.opacity < 0.5)) return o; }
    return null;
  }

  function bindUi() {
    var wrap = S.wrap, T = S.T;
    bar();
    wrap.querySelector('.r3-cube').addEventListener('click', function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-i'); if (f === null || f === undefined) return;
      faceView(FACES[+f][2]); markView(-1);
    });
    wrap.querySelector('.r3-home').addEventListener('click', function () { flyTo(S.home.p, S.home.t); markView(0); });
    drawViews(); bindRoomUi(); roomUi();
    wrap.querySelector('.r3-views').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button'); if (!b) return;
      var i = +b.getAttribute('data-v'), v = S.views && S.views[i]; if (!v) return;
      flyTo(v.v.p, v.v.t); markView(i);
    });
    wrap.querySelector('.r3-leg').addEventListener('click', function () { var r = cmd('pcol'); if (r && r.msg) msg(r.msg); });
    S.ctl.addEventListener('start', function () { markView(-1); });          // вид повернули руками — номер ракурса гаснет
    var cvs = S.r.domElement, down = null, tip = wrap.querySelector('.r3-tip');
    cvs.addEventListener('pointerdown', function (e) { down = [e.clientX, e.clientY]; });
    // ── перетаскивание коллектора мышью: пока открыта панель «Положение коллектора» (RoomView.moveOn), зажатая кнопка на коллекторе двигает его в плоскости стены;
    // при отпускании сдвиг проверяется и записывается в смету (RoomView.moveLayer: упор в соседнее оборудование, пол, высота), трубы и фитинги строятся заново
    var DR = null;
    var dragHit = function (e) {
      var rc = cvs.getBoundingClientRect();
      S.ray.setFromCamera(new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1), S.cam);
      var hits = S.ray.intersectObject(S.root, true);
      for (var i = 0; i < hits.length; i++) {
        var o = hits[i].object, c = o.visible && o.userData.comp, m = c && /^(hydro|ufhmix)\|([^|]+)\|/.exec(c);
        if (m) return { fid: m[2], pt: hits[i].point };
        if (c) return null;                                    // первой попалась другая деталь - не коллектор
      }
      return null;
    };
    var dragPlanePt = function (e, z) {
      var rc = cvs.getBoundingClientRect(), v = new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      S.ray.setFromCamera(v, S.cam);
      var pl = new T.Plane(new T.Vector3(0, 0, 1), -z), pt = new T.Vector3();
      return S.ray.ray.intersectPlane(pl, pt) ? pt : null;
    };
    var dragParts = function (fid) {
      var out = [S.lobj && S.lobj[fid]];
      Object.keys(S.pumpOv || {}).forEach(function (k) { if (k.indexOf(fid + '#') === 0 && S.pumpOv[k].root) out.push(S.pumpOv[k].root); });
      return out.filter(Boolean);
    };
    wrap.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || S.picker || !window.RoomView || !window.RoomView.moveOn || !window.RoomView.moveOn()) return;
      var h = dragHit(e); if (!h || !window.RoomView.moveable(h.fid)) return;
      var p0 = dragPlanePt(e, h.pt.z); if (!p0) return;
      DR = { fid: h.fid, z: h.pt.z, p0: p0, parts: dragParts(h.fid), d: [0, 0] };
      DR.base = DR.parts.map(function (o) { return o.position.clone(); });
      S.ctl.enabled = false; e.stopPropagation(); e.preventDefault();
      try { cvs.setPointerCapture(e.pointerId); } catch (x) { }
      cvs.style.cursor = 'grabbing';
    }, true);
    window.addEventListener('pointermove', function (e) {
      if (!DR) return;
      var p = dragPlanePt(e, DR.z); if (!p) return;
      DR.d = [Math.round((p.x - DR.p0.x) * 100) / 100, Math.round((p.y - DR.p0.y) * 100) / 100];      // шаг 1 см
      DR.parts.forEach(function (o, i) { o.position.set(DR.base[i].x + DR.d[0], DR.base[i].y + DR.d[1], DR.base[i].z); });
    });
    window.addEventListener('pointerup', function (e) {
      if (!DR) return;
      var d = DR; DR = null; S.ctl.enabled = true; cvs.style.cursor = '';
      if (Math.abs(d.d[0]) + Math.abs(d.d[1]) < 0.01) { d.parts.forEach(function (o, i) { o.position.copy(d.base[i]); }); return; }
      var ok = window.RoomView.moveLayer(d.fid, d.d[0], d.d[1]);
      if (ok === false) d.parts.forEach(function (o, i) { o.position.copy(d.base[i]); });          // сдвиг не принят - коллектор возвращается на место (причина - в плашке окна)
      down = null;
    });
    cvs.addEventListener('pointermove', function (e) {
      if (DR || e.buttons || S.picker || !window.RoomView || !window.RoomView.moveOn || !window.RoomView.moveOn()) return;
      var h = dragHit(e); cvs.style.cursor = h && window.RoomView.moveable(h.fid) ? 'grab' : '';
    });
    var pick = function (e) {
      var rc = cvs.getBoundingClientRect();
      S.ray.setFromCamera(new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1), S.cam);
      var hits = S.ray.intersectObject(S.root, true);
      for (var i = 0; i < hits.length; i++) { var o = hits[i].object; if (o.visible && o.userData.comp && !S.hid[o.userData.comp]) return o.userData.comp; if (o.userData.comp && S.mode) return o.userData.comp; }
      return null;
    };
    cvs.addEventListener('pointerup', function (e) {
      if (!down || Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) > 5) { down = null; return; }
      down = null;
      if (S.picker) { pickerClick(e); return; }
      if (!S.mode) {
        var fh = firstHit(e);
        if (fh && fh.userData.cover) { openCoverAt(fh); syncCovState(); msg('Крышка снята: щёлкните по насосу, чтобы заменить, или по задней части, чтобы снять и её; кнопка на панели закрывает всё'); return; }
        if (fh && fh.userData.shell && S.covers && S.covers.length) { removeShellAt(fh); syncCovState(); msg('Задняя часть теплоизоляции снята; кнопка на панели возвращает всё на место'); return; }
        var kp = pick(e);
        if (kp && /^dhw\|w0\|/.test(kp) && S.tankPivot && window.RoomView && window.RoomView.tankRotate) { if (S.tg) closeTankGizmo(); else openTankGizmo(); return; }
        if (S.tg) closeTankGizmo();
        if (kp && /^hydro\|[^|]+\|kit#/.test(kp) && window.RoomView && window.RoomView.pumpOptions && window.RoomView.pumpOptions()) { openPicker(kp, pumpHit(e)); return; }
        if (kp && /^ufhmix\|[^|]+\|pump#/.test(kp) && window.RoomView && window.RoomView.pumpOptions && window.RoomView.pumpOptions(0, kp.split('|')[1])) { openPicker(kp, 0); return; }
        if (A.state.roomViewLabels) { var k2 = pick(e), c2 = compOf(k2); if (c2) { var ck2 = String(k2).split('#')[0]; S.pins[ck2] = !S.pins[ck2]; } }
        return;
      }
      var k = pick(e); if (!k) return;
      setFade(k, !S.hid[k]);
    });
    cvs.addEventListener('pointermove', function (e) {
      if (S.picker) { S.picker.hover = pickerHit(e); cvs.style.cursor = S.picker.hover >= 0 ? 'pointer' : ''; return; }
      var hl = !!A.state.roomViewHl, lb = !!A.state.roomViewLabels;
      if (e.buttons || (!hl && !lb)) { tip.classList.remove('on'); return; }
      var k = pick(e), c = compOf(k);
      if (lb) S.lhover = c ? String(k).split('#')[0] : null;
      if (!hl) { tip.classList.remove('on'); return; }
      if (S.hover !== k) { tint(S.hover, false); S.hover = k; if (c) tint(k, true); hlRows(c); }
      if (!c) { tip.classList.remove('on'); return; }
      var rc = wrap.getBoundingClientRect();
      tip.innerHTML = '<b>' + esc(c.t1) + '</b><span>' + esc(c.t2) + '</span>';
      tip.style.left = Math.min(e.clientX - rc.left + 14, rc.width - 290) + 'px'; tip.style.top = Math.min(e.clientY - rc.top + 14, rc.height - 70) + 'px'; tip.classList.add('on');
    });
    cvs.addEventListener('pointerleave', function () { tip.classList.remove('on'); hlRows(null); tint(S.hover, false); S.hover = null; S.lhover = null; });
    cvs.addEventListener('dblclick', function (e) { var k = pick(e), c = compOf(k); if (c && A.wmKindRows) { var rs = A.wmKindRows(c.kind, c.pk, '') || []; if (rs[0]) { if (S.wrap.classList.contains('full')) toggleFull(); rs[0].scrollIntoView({ behavior: 'smooth', block: 'center' }); } } });
    if (typeof ResizeObserver !== 'undefined') { S.ro = new ResizeObserver(resize); S.ro.observe(wrap); }
    resize();
  }
  function hlRows(c) {
    document.querySelectorAll('tr.sg-row-hl').forEach(function (e) { e.classList.remove('sg-row-hl'); });
    if (!c || !A || !A.wmKindRows) return;
    (A.wmKindRows(c.kind, c.pk, '') || []).forEach(function (tr) { tr.classList.add('sg-row-hl'); });
  }
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function resize() {
    if (!S || !S.r) return;
    var w = S.wrap.clientWidth, h = S.wrap.clientHeight; if (!w || !h) return;
    S.r.setSize(w, h, false); S.cam.aspect = w / h; S.cam.updateProjectionMatrix();
  }
  // крышки по группам: плита «крышка группы» задаёт полосу по X, всё, что в ней (логотип, нижняя часть, сервопривод), — та же группа
  function coverPlates() {
    if (S.plates) return S.plates;
    S.plates = (S.covers || []).filter(function (c) { return /^крышка[_ ]группы$/.test(c.name.replace(/_?\d+$/, '')); }).map(function (c) {
      var b = new S.T.Box3().setFromObject(c); return { c: c, a: b.min.x - 0.004, z: b.max.x + 0.004 };
    });
    return S.plates;
  }
  function cx(o) { var b = new S.T.Box3().setFromObject(o); return (b.min.x + b.max.x) / 2; }
  function plateOf(o) { var x = cx(o), r = null; coverPlates().forEach(function (p) { if (x >= p.a && x <= p.z) r = p; }); return r; }
  function syncServos() {
    if (!S.servos) return;
    S.servos.forEach(function (o) { var p = plateOf(o); o.visible = p ? !p.c.visible : true; });
  }
  // щелчок по крышке открывает группу целиком: плита, логотип и нижняя часть этой группы, соседние не трогаем
  function openCoverAt(hit) {
    var p = plateOf(hit);
    if (!p) { hit.visible = false; return; }
    (S.covers || []).forEach(function (c) { var x = cx(c); if (x >= p.a && x <= p.z) c.visible = false; });
  }
  // Ближняя и дальняя плоскости камеры по расстоянию до сцены. С постоянными 0,05–60 м буфер глубины на телефонах (часто 16 бит) не
  // различает поверхности ближе миллиметра: тонкие наклейки и стыки теплоизоляции на расстоянии 1,5–2 м мерцают («зависшие» полосы
  // текстур). Диапазон сжат до самой сцены — точность вырастает на порядок.
  function depthRange() {
    var T = S.T, cam = S.cam;
    if (!S.bc) { S.bc = S.box.getCenter(new T.Vector3()); S.br = S.box.getSize(new T.Vector3()).length() / 2 + 0.6; }
    var dc = cam.position.distanceTo(S.bc), near = Math.max(0.03, dc - S.br * 1.1), far = dc + S.br * 1.3 + 1 + (S.room && S.room.wx && S.room.wx.length ? 10 : 0);   // дальняя плоскость захватывает небо за окном (7 м за стеной)
    if (Math.abs(near - cam.near) > cam.near * 0.04 || Math.abs(far - cam.far) > cam.far * 0.04) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
  }
  // щелчок по задней половине снимает её у этой группы целиком (все детали задней части в полосе плиты), соседние группы не трогаем
  function removeShellAt(hit) {
    var p = plateOf(hit);
    if (!p) { hit.visible = false; return; }
    (S.shells || []).forEach(function (o) { var x = cx(o); if (x >= p.a && x <= p.z) o.visible = false; });
  }
  // погода и время суток: свет по высоте солнца, небо и осадки за окнами (weather_env.js)
  function wxTick() {
    var WE = window.WeatherEnv; if (!WE || !S.sun) return;
    var now = performance.now(), dt = Math.min(0.1, (now - (S.wxT || now)) / 1000); S.wxT = now;
    var st = WE.get(), L = st.enabled ? WE.lightFor(st) : { color: 0xffffff, k: 1 };
    S.sun.color.set(L.color); S.sun.intensity = 1.5 * L.k;
    if (S.room && S.room.wx) S.room.wx.forEach(function (e) { e.update(dt, S.cam, now / 1000); });
  }
  function loop() {
    if (!S) return;
    S.raf = requestAnimationFrame(loop);
    if (!S.wrap.isConnected) return;               // вид пересобирается при каждом render(): пока блока нет в документе, не рисуем
    S.ctl.update();
    var e = S.cam.matrixWorldInverse.elements, cb = S.wrap.querySelector('.cb');
    S.cam.updateMatrixWorld();
    cb.style.transform = 'matrix3d(' + [e[0], -e[1], e[2], 0, -e[4], e[5], -e[6], 0, e[8], -e[9], e[10], 0, 0, 0, 0, 1].join(',') + ')';
    syncServos();
    depthRange();
    roomCull();
    wxTick();
    if (S.picker) pickerTick();
    if (S.tg) tankGizmoTick();
    if (S.chk) { var kp = 1 + 0.18 * Math.sin(Date.now() / 220); S.chk.children.forEach(function (m, i) { if (i % 2 === 0) m.scale.setScalar(kp); }); }
    S.r.render(S.scene, S.cam);
    labels();
  }
  // подпись патрубка бойлера по имени метки «port_<код>_<размер>_<M|F>» (tools/render_dhw_node.py): назначение, резьба по паспорту серии
  var PORT_NAME = { cold: 'Вход ХВС', hot: 'Выход ГВС', rec: 'Рециркуляция', safe: 'Патрубок предохранительного клапана', sens: 'Гильза датчика', cin: 'Змеевик: подача', cout: 'Змеевик: обратка' };
  var PORT_SIZE = { G1: 'G1"', G34: 'G3/4"', G12: 'G1/2"', D6: 'Ø6 мм' };
  function portText(name) {
    var m = /^port_([a-z]+)_([A-Z0-9]+)_([MF])/.exec(name); if (!m || !PORT_NAME[m[1]]) return null;
    return PORT_NAME[m[1]] + ', ' + (PORT_SIZE[m[2]] || m[2]) + (m[2] === 'D6' ? '' : (m[3] === 'M' ? ' НР' : ' ВР'));
  }
  // подписи позиций с линиями-выносками: якорь — центр самой крупной детали класса, проекция на экран каждый кадр
  function labels() {
    var svg = S.wrap.querySelector('.r3-lbl'); if (!svg) return;
    if (!A.state.roomViewLabels || !G.RoomLabels) { if (S.lblOn) { svg.innerHTML = ''; S.lblOn = false; } return; }
    var T = S.T, W = S.wrap.clientWidth, H = S.wrap.clientHeight, items = [];
    if (!S.anch) {
      S.anch = {};
      Object.keys(S.comps).forEach(function (ik) {
        var ck = ik.split('#')[0], c = S.spec.comps[ck]; if (!c || /\|rest$/.test(ck)) return;
        var b = new T.Box3(); S.comps[ik].forEach(function (o) { if (o.userData.box) b.union(o.userData.box); });
        var sz = b.getSize(new T.Vector3()), vol = sz.x * sz.y * sz.z;
        if (!S.anch[ck] || vol > S.anch[ck].vol) S.anch[ck] = { vol: vol, p: b.getCenter(new T.Vector3()), text: c.t1 };
      });
    }
    if (S.spec.tank && S.lbox && S.lbox.dhw && !S.anch['dhw|tank']) S.anch['dhw|tank'] = { vol: 1, p: S.lbox.dhw.getCenter(new T.Vector3()), text: S.spec.tank };
    (S.spec.exp || []).forEach(function (e) { var b = S.lbox && S.lbox['dhw:' + e.fid]; if (b && !S.anch['exp|' + e.fid]) { var cc = b.getCenter(new T.Vector3()); cc.y += (b.max.y - b.min.y) * 0.18; S.anch['exp|' + e.fid] = { vol: 1, p: cc, text: e.text }; } });
    Object.keys(S.anch).forEach(function (ck) {
      var a = S.anch[ck];
      if (!G.RoomLabels.isMajor(a.text) && ck !== S.lhover && !S.pins[ck]) return;
      var v = a.p.clone().project(S.cam);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return;
      items.push({ x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, text: a.text });
    });
    (S.ports || []).forEach(function (o) {
      var t = portText(o.name); if (!t) return;
      var wp = new T.Vector3(); o.getWorldPosition(wp);
      var v = wp.project(S.cam);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return;
      items.push({ x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, text: t });
    });
    (S.mouths || []).forEach(function (q) {
      var v = q.P.clone().project(S.cam);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return;
      items.push({ x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, text: 'Порт ' + portThrText(q) });
    });
    G.RoomLabels.draw(svg, items, W, H); S.lblOn = true;
  }

  // ── вход: сцена в окне «На весь экран»; при смене состава сметы собирается заново, при возврате в тот же вид камера та же
  function show(host, spec, app) {
    A = app; loadDefaults();
    if (!FORCE && S && S.spec.sig === spec.sig && S.ready) { S.spec = spec; host.appendChild(S.wrap); resize(); applyPumps(); applyMixPumps(); return; }
    if (!FORCE && S && S.building === spec.sig) { host.appendChild(S.wrap); return; }
    // сцену надо собрать заново (другой состав, поворот бойлера): камера и прозрачные детали переходят в новую, а прежний кадр остаётся
    // на экране, пока она грузится — иначе вид мигал пустым полем с надписью «Загрузка»
    SNAP = null;
    if (S && S.ready) { try { MEM[vk()] = curView(); } catch (e) { } try { SNAP = snapshot(); } catch (e) { SNAP = null; } }
    carryNext = false;
    if (S) dispose();
    S = null;
    host.innerHTML = '';
    var p = build(host, spec);
    if (S) { S.building = spec.sig; host.appendChild(S.wrap); S.onMsg = function (t) { var m = S.wrap.querySelector('.r3-msg'); m.textContent = t; m.classList.add('on'); clearTimeout(S.mt); S.mt = setTimeout(function () { m.classList.remove('on'); }, 2600); }; }
    p.then(function () { if (S) { S.building = null; } }).catch(function (e) {
      console.warn('[3D] не собралось:', e);
      if (S && S.wrap) S.wrap.innerHTML = '<div class="r3-load">3D недоступно: ' + esc(e.message || e) + '. Откройте «Схему» или «Реалистично».</div>';
    });
  }
  function snapshot() {
    var src = S.r.domElement; S.r.render(S.scene, S.cam);                 // drawImage сразу после render: буфер ещё не сброшен
    var c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }
  function dispose() {
    if (!S) return;
    if (S.picker) closePicker(true);
    closeTankGizmo();
    try { var pn0 = S.wrap.querySelector('.r3-room'); KEEP.room = !!pn0 && pn0.style.display !== 'none'; } catch (e) { }
    try { if (S.ready) { MEM[vk()] = curView(); syncCovState(); KEEP.cov = S.backOff ? 2 : S.coversOpen ? 1 : 0; } } catch (e) { }
    cancelAnimationFrame(S.raf); if (S.ro) S.ro.disconnect();
    try { S.r.dispose(); } catch (e) { }
    if (S.wrap.parentNode) S.wrap.remove();
    S = null;
  }
  function hide() { KEEP.cov = 0; SNAP = null; dispose(); KEEP.room = false; }

  var LBLCTX = null;
  function textW(t) { LBLCTX = LBLCTX || document.createElement('canvas').getContext('2d'); LBLCTX.font = '500 12px system-ui, Arial, sans-serif'; return LBLCTX.measureText(t).width; }
  G.RoomLabels = {
    isMajor: function (t) { return /^(Котёл|Котел|Бойлер|Водонагревател|Накопител|Группы? насосн|Насос|Фильтр|Коллектор|Расширительн)/i.test(t) || /бойлер|водонагревател/i.test(t); },
    // items: [{x, y, text}] в пикселях области; подписи — в колонках слева и справа, линия идёт от подписи к детали
    draw: function (svg, items, W, H) {
      var GAP = 22, MG = 18, cols = [[], []], out = '';
      items.forEach(function (it) { cols[it.x < W / 2 ? 0 : 1].push(it); });
      cols.forEach(function (arr, si) {
        arr.sort(function (a, b) { return a.y - b.y; });
        var y = -1e9, i;
        arr.forEach(function (it) { it.ly = Math.max(it.y, y + GAP, 28); y = it.ly; });
        for (i = arr.length - 1; i >= 0; i--) { var lim = (i === arr.length - 1) ? H - 14 : arr[i + 1].ly - GAP; if (arr[i].ly > lim) arr[i].ly = lim; }
        arr.forEach(function (it) {
          var w = textW(it.text), tx = si === 0 ? MG : W - MG, ex = si === 0 ? tx + w + 8 : tx - w - 8, mx = si === 0 ? ex + 16 : ex - 16;
          out += '<polyline points="' + ex.toFixed(1) + ',' + it.ly.toFixed(1) + ' ' + mx.toFixed(1) + ',' + it.ly.toFixed(1) + ' ' + it.x.toFixed(1) + ',' + it.y.toFixed(1) + '" fill="none" stroke="#334155" stroke-width="1"/>' +
            '<circle cx="' + it.x.toFixed(1) + '" cy="' + it.y.toFixed(1) + '" r="2.6" fill="#fff" stroke="#334155" stroke-width="1.2"/>' +
            '<text x="' + tx.toFixed(1) + '" y="' + (it.ly + 4).toFixed(1) + '" text-anchor="' + (si === 0 ? 'start' : 'end') + '" font-size="12" font-weight="500" font-family="system-ui,Arial,sans-serif" fill="#0F172A" stroke="#E3E6EA" stroke-width="3" paint-order="stroke" stroke-linejoin="round">' + esc(it.text) + '</text>';
        });
      });
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.innerHTML = out;
    }
  };
  G.Room3D = { glbBytes: function (kind, key) { return glbBuffer(GLB_DIR + kind + '_' + key + '.glb?v=' + GLB_V); }, wallRefresh: applyWall, checkOn: checkOn, _bad: function () { return S && S.bad; }, _seg: function (a, b, c, d) { return segDist(a, b, c, d); }, _all: function () { return S && violations(S.plan, S.T, true); }, show: show, hide: hide, cmd: cmd, pcolOn: function () { return PCOL; }, isFade: isFade, coversOpen: coversOpen, _scene: function () { return S; } };   // _scene — для проверок стыковки
})(window);
