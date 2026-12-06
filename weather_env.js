/*
 * weather_env.js - «жизнь за окном» для 3D-видов (котельная room_3d.js, дом plan_3d.js).
 *
 * Что даёт:
 *  - время суток: высота солнца по часам браузера и координатам города (дом из расчёта, иначе город визита, иначе пояс браузера);
 *  - погода города: ясно, облачно, туман, дождь, снег, гроза и температура (Open-Meteo, без ключа, ответ держим 30 минут);
 *  - картинку неба за окном (градиент, звёзды, луна, облака, линия горизонта с домами и ёлками), осадки, морозный узор на стекле;
 *  - праздничную гирлянду на окнах с 20 декабря по 11 января.
 *
 * В сеть уходит только название или координаты города (для запроса погоды), больше ничего. Нет сети - небо ясное, осадков нет.
 * Для проверки: адрес ?wx=snow&hour=22&temp=-12&garland=1 или WeatherEnv.force({kind:'rain', hour:7}); WeatherEnv.force(null) - сброс.
 * Выключается переключателем «Погода за окном» в панелях 3D (запоминается в браузере).
 */
(function (G) {
  'use strict';
  var KEY_ON = 'hc_wx_on', KEY_WX = 'hc_wx_cache', KEY_GEO = 'hc_wx_geo';
  var WX_TTL = 30 * 60 * 1000;
  var KIND_RU = { clear: 'ясно', cloud: 'облачно', fog: 'туман', rain: 'дождь', snow: 'снег', storm: 'гроза' };

  var cur = { kind: 'clear', power: 0, cloud: 0.15, temp: null, known: false, key: '', at: 0, pending: false };
  var force = null, listeners = [], geoPending = {}, inited = false;

  // ── вспомогательное ────────────────────────────────────────────────────────────────────────────────────────────
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function rgb(h) { return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; }
  function hex(c) { return ((Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2])) >>> 0; }
  function mixC(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function css(c) { return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'; }
  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function emit() { memo = null; listeners.slice().forEach(function (f) { try { f(); } catch (e) { } }); }

  function enabled() { try { return localStorage.getItem(KEY_ON) !== '0'; } catch (e) { return true; } }
  function setEnabled(v) { try { localStorage.setItem(KEY_ON, v ? '1' : '0'); } catch (e) { } emit(); }

  // ── где мы: дом из расчёта → город визита → пояс браузера ────────────────────────────────────────────────────────
  function cityName() {
    try { var a = G.app; if (a && a.state && a.state.selectedCity && a.state.selectedCity.name) return String(a.state.selectedCity.name); } catch (e) { }
    var s = lsGet('stout_save');
    if (s && s.selectedCity && s.selectedCity.name) return String(s.selectedCity.name);
    if (s && s.state && s.state.selectedCity && s.state.selectedCity.name) return String(s.state.selectedCity.name);
    return '';
  }
  function geocode(name) {
    if (geoPending[name] || typeof fetch !== 'function') return;
    geoPending[name] = 1;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 6000) : 0;
    fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ru&name=' + encodeURIComponent(name), ctl ? { signal: ctl.signal } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var p = j && j.results && j.results[0], m = lsGet(KEY_GEO) || {};
        m[name] = p ? { lat: +p.latitude, lon: +p.longitude } : { lat: null, lon: null };
        lsSet(KEY_GEO, m); cur.at = 0; emit();
      }).catch(function () { }).then(function () { if (tm) clearTimeout(tm); });
  }
  function locate() {
    var nm = cityName();
    if (nm) {
      var cg = G.CITY_GEO && G.CITY_GEO[nm];
      if (cg && isFinite(cg.lat) && isFinite(cg.lon)) return { lat: +cg.lat, lon: +cg.lon, name: nm, src: 'object' };
      var m = lsGet(KEY_GEO) || {};
      if (m[nm] && isFinite(m[nm].lat) && m[nm].lat !== null) return { lat: m[nm].lat, lon: m[nm].lon, name: nm, src: 'object' };
      if (!m[nm]) geocode(nm);
    }
    var v = lsGet('hc_geo');
    if (v && isFinite(v.lat) && isFinite(v.lon) && v.lat !== null) return { lat: +v.lat, lon: +v.lon, name: String(v.city || ''), src: 'visit' };
    return { lat: 55.5, lon: -new Date().getTimezoneOffset() / 4, name: '', src: 'tz' };
  }

  // ── солнце ────────────────────────────────────────────────────────────────────────────────────────────────────
  function dayOfYear(d) { return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5); }
  /** высота солнца над горизонтом, градусы; solar - солнечное время в часах (если не задано - по часам и долготе) */
  function sunElev(d, loc, solar) {
    var n = dayOfYear(d), B = 2 * Math.PI * (n - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);   // минуты
    var dec = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + n) / 365), lat = loc.lat * Math.PI / 180;
    if (solar == null) solar = d.getUTCHours() + d.getUTCMinutes() / 60 + loc.lon / 15 + eot / 60;
    var H = (solar - 12) * 15 * Math.PI / 180;
    return { elev: Math.asin(clamp(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), -1, 1)) * 180 / Math.PI, solar: ((solar % 24) + 24) % 24 };
  }

  // ── погода ────────────────────────────────────────────────────────────────────────────────────────────────────
  function mapCode(c, cloud) {
    var k = 'clear', p = 0;
    if (c === 0) { k = 'clear'; }
    else if (c === 1) { k = 'clear'; cloud = Math.min(cloud, 0.25); }
    else if (c === 2) { k = 'cloud'; cloud = clamp(cloud, 0.35, 0.65); }
    else if (c === 3) { k = 'cloud'; cloud = Math.max(cloud, 0.85); }
    else if (c === 45 || c === 48) { k = 'fog'; p = 1; cloud = 1; }
    else if (c >= 51 && c <= 57) { k = 'rain'; p = c <= 51 ? 0.3 : c <= 53 ? 0.45 : 0.6; cloud = Math.max(cloud, 0.85); }
    else if (c === 61 || c === 80) { k = 'rain'; p = 0.5; cloud = Math.max(cloud, 0.85); }
    else if (c === 63 || c === 66 || c === 81) { k = 'rain'; p = 0.75; cloud = Math.max(cloud, 0.9); }
    else if (c === 65 || c === 67 || c === 82) { k = 'rain'; p = 1; cloud = 1; }
    else if (c === 71 || c === 77 || c === 85) { k = 'snow'; p = 0.4; cloud = Math.max(cloud, 0.85); }
    else if (c === 73) { k = 'snow'; p = 0.7; cloud = Math.max(cloud, 0.9); }
    else if (c === 75 || c === 86) { k = 'snow'; p = 1; cloud = 1; }
    else if (c >= 95) { k = 'storm'; p = 1; cloud = 1; }
    return { kind: k, power: p, cloud: cloud };
  }
  function applyWx(o) { cur.kind = o.kind; cur.power = o.power; cur.cloud = o.cloud; cur.temp = o.temp; cur.known = true; }
  function fetchWx() {
    if (cur.pending || typeof fetch !== 'function') return;
    var L = locate(), key = L.lat.toFixed(1) + ',' + L.lon.toFixed(1), c = lsGet(KEY_WX);
    if (c && c.key === key && Date.now() - c.t < WX_TTL) { applyWx(c); cur.key = key; cur.at = c.t; return; }
    cur.pending = true; cur.at = Date.now();     // при ошибке следующая попытка - через полчаса, а не на каждом кадре
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 7000) : 0;
    fetch('https://api.open-meteo.com/v1/forecast?latitude=' + L.lat.toFixed(3) + '&longitude=' + L.lon.toFixed(3) + '&current=temperature_2m,weather_code,cloud_cover&timezone=auto', ctl ? { signal: ctl.signal } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var q = j && j.current; if (!q) return;
        var o = mapCode(+q.weather_code, clamp((+q.cloud_cover || 0) / 100, 0, 1)); o.temp = isFinite(q.temperature_2m) ? +q.temperature_2m : null;
        applyWx(o); cur.key = key; o.key = key; o.t = Date.now(); lsSet(KEY_WX, o); emit();
      }).catch(function () { }).then(function () { cur.pending = false; if (tm) clearTimeout(tm); });
  }
  function init() {
    if (inited) return; inited = true;
    try {
      var q = new URLSearchParams(location.search), f = {}, any = false;
      if (q.get('wx')) { f.kind = q.get('wx'); any = true; }
      if (q.get('hour')) { f.hour = +q.get('hour'); any = true; }
      if (q.get('temp') !== null && q.get('temp') !== '') { f.temp = +q.get('temp'); any = true; }
      if (q.get('garland')) { f.garland = q.get('garland') !== '0'; any = true; }
      if (any) force = f;
    } catch (e) { }
  }

  // гирлянда: ползунок пользователя (хранится в браузере) работает с декабря по февраль; без него горит с 20 декабря по 11 января.
  // Админ может задать app_settings.garland.mode: 'on' (круглый год) / 'off' (не показывать) / 'auto'.
  function garlandMode() {
    var u = null, a = 'auto'; try { u = localStorage.getItem('hc_wx_garland'); } catch (e) { }
    try { var m = G.app && G.app.appSettings && G.app.appSettings.garland && G.app.appSettings.garland.mode; if (m === 'on' || m === 'off') a = m; } catch (e) { }
    return { user: u, admin: a };
  }
  function setGarland(v) { try { localStorage.setItem('hc_wx_garland', v ? '1' : '0'); } catch (e) { } emit(); }

  // ── сводное состояние ─────────────────────────────────────────────────────────────────────────────────────────
  var memo = null, memoAt = 0;
  function get() {
    var nw = Date.now(); if (memo && !force && nw - memoAt < 1000) return memo;
    memo = get0(); memoAt = nw; return memo;
  }
  function get0() {
    init();
    if (Date.now() - cur.at > WX_TTL && !force) fetchWx();
    var L = locate(), now = new Date(), f = force || {}, s;
    s = f.hour != null ? sunElev(now, L, f.hour) : sunElev(now, L);
    var elev = f.elev != null ? f.elev : s.elev, morning = s.solar < 12;
    var kind = f.kind || cur.kind, power = f.power != null ? f.power : (f.kind ? (kind === 'clear' || kind === 'cloud' ? 0 : 1) : cur.power);
    var cloud = f.kind ? (kind === 'clear' ? 0.08 : kind === 'cloud' ? 0.75 : 1) : cur.cloud;
    var temp = f.temp != null ? f.temp : cur.temp;
    var month = now.getMonth() + 1, day = now.getDate();
    var gm = garlandMode(), season = month === 12 || month <= 2, auto = (month === 12 && day >= 20) || (month === 1 && day <= 11);
    var holiday = f.garland != null ? !!f.garland : gm.admin === 'off' ? false : !season ? gm.admin === 'on' : gm.user === '1' ? true : gm.user === '0' ? false : (gm.admin === 'on' || auto);
    var dayK = sstep((elev + 6) / 14), phase = elev >= 8 ? 'day' : elev >= -4 ? (morning ? 'dawn' : 'dusk') : 'night';
    var snowy = kind === 'snow' || (temp !== null && temp <= -2 && cur.known) || (f.temp != null && f.temp <= -2);
    var st = { enabled: enabled(), elev: elev, dayK: dayK, phase: phase, kind: kind, power: power, cloud: cloud, temp: temp, known: cur.known || !!f.kind,
      snowy: snowy, holiday: holiday, garlandSeason: season || gm.admin === 'on', month: month, city: L.name, src: L.src, loc: L };
    st.key = [Math.round(elev / 3), kind, Math.round(power * 3), Math.round(cloud * 3), snowy ? 1 : 0, month >= 4 && month <= 9 ? 1 : 0].join('|');
    return st;
  }

  // ── цвета неба и света ────────────────────────────────────────────────────────────────────────────────────────
  var SKY = [[-18, 0x04060d, 0x0a0f1e], [-8, 0x0e1433, 0x2b2a55], [-2, 0x23336b, 0xd98a62], [4, 0x3f6db5, 0xf4b97a], [12, 0x4c88d6, 0xcfe3f2], [35, 0x3d82d8, 0xa9d3f0]];
  function cfOf(st) { return clamp(Math.max(st.kind === 'clear' ? 0.05 : 0.6, st.cloud * 0.95), 0, 1); }
  function skyColors(st) {
    var e = clamp(st.elev, SKY[0][0], SKY[SKY.length - 1][0]), i = 0;
    while (i < SKY.length - 2 && e > SKY[i + 1][0]) i++;
    var a = SKY[i], b = SKY[i + 1], t = (e - a[0]) / (b[0] - a[0]);
    var top = mixC(rgb(a[1]), rgb(b[1]), t), bot = mixC(rgb(a[2]), rgb(b[2]), t), cf = cfOf(st) * (st.kind === 'fog' ? 1 : 0.85);
    var lum = function (c) { return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; };
    var grey = function (c, add) { var l = lum(c) * 0.92 + add; return [l, l * 1.02, l * 1.07]; };
    var add = 28 * st.dayK + 6;
    top = mixC(top, grey(top, add), cf); bot = mixC(bot, grey(bot, add + 18 * st.dayK), cf);
    return { top: top, bot: bot, cf: cf };
  }
  /** градиент для подложки 3D-вида плана: небо заметно, но не кричит - бледнее на 30 % */
  function cssSky(st) {
    var c = skyColors(st), w = [255, 255, 255], k = 0.3 * st.dayK;
    return 'linear-gradient(180deg,' + css(mixC(c.top, w, 0.12 + k)) + ' 0%,' + css(mixC(c.bot, w, 0.2 + k)) + ' 100%)';
  }
  /** свет: цвет, множитель силы солнца, множитель рассеянного света */
  function lightFor(st) {
    var gold = clamp(1 - Math.abs(st.elev - 3) / 9, 0, 1) * (1 - cfOf(st) * 0.6), c = mixC(rgb(0x8fa8e8), rgb(0xffffff), st.dayK);
    c = mixC(c, rgb(0xffb878), gold * 0.75);
    var cf = cfOf(st);
    return { color: hex(c), k: (0.4 + 0.6 * st.dayK) * (1 - 0.3 * cf), amb: (0.62 + 0.38 * st.dayK) * (1 - 0.08 * cf) };
  }
  function describe(st) {
    var nm = st.city || '', k = KIND_RU[st.kind] || '', tm = st.temp !== null && st.temp !== undefined ? (st.temp > 0 ? '+' : st.temp < 0 ? '−' : '') + Math.abs(Math.round(st.temp)) + '°' : '';
    var ph = { day: 'день', dawn: 'утро', dusk: 'вечер', night: 'ночь' }[st.phase];
    if (!st.known) return (nm ? nm + ': ' : '') + 'погоду получить не удалось, показано ясное небо; сейчас ' + ph;
    return [nm, tm, k].filter(Boolean).join(', ') + '; сейчас ' + ph + (st.holiday ? '; праздничная гирлянда' : '');
  }

  // ── картинка за окном ─────────────────────────────────────────────────────────────────────────────────────────
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function blob(g, x, y, r, col) { var gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
  function drawSky(st, W, H, hz) {
    var cv = mk(W, H), g = cv.getContext('2d'), c = skyColors(st), R = rng(7 + Math.round(st.elev / 3) * 13 + (st.kind.length * 31)), hor = H * hz, night = 1 - st.dayK, cf = c.cf, i, j;
    var gr = g.createLinearGradient(0, 0, 0, hor); gr.addColorStop(0, css(c.top)); gr.addColorStop(1, css(c.bot)); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    if (night > 0.35 && cf < 0.7) {                                                               // звёзды и луна
      var sa = (night - 0.35) / 0.65 * (1 - cf);
      for (i = 0; i < 150; i++) { var sx = R() * W, sy = R() * hor * 0.85, sr = 0.6 + R() * 1.1; g.fillStyle = 'rgba(255,255,255,' + (sa * (0.3 + R() * 0.6)).toFixed(2) + ')'; g.beginPath(); g.arc(sx, sy, sr, 0, 6.2832); g.fill(); }
      blob(g, W * 0.74, H * 0.17, 70, 'rgba(190,205,255,' + (0.35 * sa).toFixed(2) + ')');
      g.fillStyle = 'rgba(240,244,255,' + (0.95 * sa).toFixed(2) + ')'; g.beginPath(); g.arc(W * 0.74, H * 0.17, 20, 0, 6.2832); g.fill();
    }
    if (st.elev > -2 && st.elev < 55 && cf < 0.75) {                                              // солнце
      var sy2 = hor - clamp(st.elev / 48, 0, 1) * hor * 0.78, warm = clamp(1 - st.elev / 25, 0, 1);
      blob(g, W * 0.3, sy2, 150, 'rgba(255,' + Math.round(230 - 70 * warm) + ',' + Math.round(180 - 80 * warm) + ',' + (0.55 * (1 - cf)).toFixed(2) + ')');
      g.fillStyle = 'rgba(255,248,225,' + (0.95 * (1 - cf)).toFixed(2) + ')'; g.beginPath(); g.arc(W * 0.3, sy2, 24, 0, 6.2832); g.fill();
    }
    var nCl = Math.round(cf * 9) + (cf > 0.08 ? 2 : 0);                                           // облака
    var cc = st.dayK > 0.6 ? [255, 255, 255] : st.phase === 'night' ? [64, 70, 92] : [244, 176, 150];
    if (cf > 0.75) cc = mixC(cc, st.dayK > 0.3 ? [168, 176, 188] : [40, 44, 58], 0.55);
    for (i = 0; i < nCl; i++) {
      var cx = R() * W, cy = hor * (0.12 + R() * 0.6), s = 40 + R() * 60;
      for (j = 0; j < 7; j++) blob(g, cx + (j - 3) * s * 0.55 + R() * 20, cy + (R() - 0.5) * s * 0.4, s * (0.7 + R() * 0.5), 'rgba(' + Math.round(cc[0]) + ',' + Math.round(cc[1]) + ',' + Math.round(cc[2]) + ',' + (0.55 + 0.3 * cf).toFixed(2) + ')');
    }
    // земля: снег, зелень или осенняя бурая трава
    var ground = st.snowy ? [226, 235, 246] : (st.month >= 4 && st.month <= 9) ? [92, 138, 78] : [128, 118, 96];
    var gg = g.createLinearGradient(0, hor, 0, H); gg.addColorStop(0, css(mixC(ground, [255, 255, 255], 0.18))); gg.addColorStop(1, css(mixC(ground, [90, 100, 120], 0.2)));
    g.fillStyle = gg; g.fillRect(0, hor - 2, W, H - hor + 2);
    var dk = function (col) { return css(mixC([8, 10, 22], col, 0.28 + 0.72 * st.dayK)); };      // днём цвет как есть, ночью темнее
    for (i = 0; i < 26; i++) {                                                                    // ёлки на горизонте
      var tx = R() * W, th = 50 + R() * 90, tw = th * 0.42, k2;
      for (k2 = 0; k2 < 4; k2++) {
        var y1 = hor - th + k2 * th * 0.24, y2 = y1 + th * 0.4, ww = tw * (0.4 + k2 * 0.22);
        g.fillStyle = dk([44, 92, 64]); g.beginPath(); g.moveTo(tx, y1); g.lineTo(tx + ww, y2); g.lineTo(tx - ww, y2); g.closePath(); g.fill();
        if (st.snowy) { g.fillStyle = dk([240, 246, 252]); g.beginPath(); g.moveTo(tx, y1); g.lineTo(tx + ww * 0.55, y1 + (y2 - y1) * 0.55); g.lineTo(tx - ww * 0.55, y1 + (y2 - y1) * 0.55); g.closePath(); g.fill(); }
      }
    }
    for (i = 0; i < 7; i++) {                                                                     // дома с окнами, ночью с огнями
      var hx = (i + 0.2 + R() * 0.6) / 7 * W, hw = 70 + R() * 50, hh = 44 + R() * 30, hy = hor + 4 + R() * 30;
      g.fillStyle = dk([146, 110, 96]); g.fillRect(hx, hy - hh, hw, hh);
      g.fillStyle = dk(st.snowy ? [240, 244, 250] : [110, 74, 66]); g.beginPath(); g.moveTo(hx - 8, hy - hh); g.lineTo(hx + hw / 2, hy - hh - 36); g.lineTo(hx + hw + 8, hy - hh); g.closePath(); g.fill();
      for (j = 0; j < 3; j++) { g.fillStyle = night > 0.4 && R() > 0.25 ? 'rgba(255,214,120,' + (0.95 * night).toFixed(2) + ')' : dk([160, 190, 214]); g.fillRect(hx + 10 + j * (hw - 20) / 3, hy - hh + 14, 14, 16); }
    }
    if (st.kind === 'fog' || (st.kind === 'rain' && st.power > 0.6)) {                           // дымка у горизонта
      var fg = g.createLinearGradient(0, hor - 160, 0, H); fg.addColorStop(0, 'rgba(200,206,214,0)'); fg.addColorStop(0.5, 'rgba(200,206,214,' + (st.kind === 'fog' ? 0.8 : 0.4) + ')'); fg.addColorStop(1, 'rgba(200,206,214,0.2)');
      g.fillStyle = fg; g.fillRect(0, hor - 160, W, H - hor + 160);
    }
    if (night > 0.1) { g.fillStyle = 'rgba(4,6,16,' + (0.38 * night).toFixed(2) + ')'; g.fillRect(0, hor, W, H - hor); }
    return cv;
  }
  var skyCache = { key: '', tex: null };
  function skyTexture(T, st) {
    var key = st.key; if (skyCache.tex && skyCache.key === key) return skyCache.tex;
    var t = new T.CanvasTexture(drawSky(st, 1024, 512, 0.72)); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    skyCache.tex = t; skyCache.key = key; return t;          // прежняя текстура живёт у тех, кто её держит, пока они не обновятся
  }

  // ── морозный узор на стекле ───────────────────────────────────────────────────────────────────────────────────
  var frostTex = null;
  function frostTexture(T) {
    if (frostTex) return frostTex;
    var S = 512, cv = mk(S, S), g = cv.getContext('2d'), R = rng(99), i, e;
    var edges = [[0, 0, 1, 0], [0, S, 1, 0], [0, 0, 0, 1], [S, 0, 0, 1]];
    [[0, 0, 0, S * 0.26], [0, S, 0, S * 0.74], [0, 0, S * 0.26, 0], [S, 0, S * 0.74, 0]].forEach(function (q) {
      var gr = g.createLinearGradient(q[0], q[1], q[2], q[3]); gr.addColorStop(0, 'rgba(255,255,255,0.78)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
    });
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineCap = 'round';
    for (i = 0; i < 160; i++) {
      e = edges[i & 3]; var x = e[2] ? R() * S : (e[0] ? S : 0), y = e[3] ? R() * S : (e[1] ? S : 0), ang = Math.atan2(S / 2 - y, S / 2 - x) + (R() - 0.5) * 1.5, len = 18 + R() * 70, j;
      g.lineWidth = 0.8 + R() * 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
      for (j = 1; j < 4; j++) { var bx = x + Math.cos(ang) * len * j / 4, by = y + Math.sin(ang) * len * j / 4, bl = len * 0.26; g.lineWidth = 0.7; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(ang + 0.9) * bl, by + Math.sin(ang + 0.9) * bl); g.moveTo(bx, by); g.lineTo(bx + Math.cos(ang - 0.9) * bl, by + Math.sin(ang - 0.9) * bl); g.stroke(); }
    }
    frostTex = new T.CanvasTexture(cv); frostTex.colorSpace = T.SRGBColorSpace; return frostTex;
  }

  // ── осадки ────────────────────────────────────────────────────────────────────────────────────────────────────
  var dotTex = null;
  function dotTexture(T) {
    if (dotTex) return dotTex;
    var cv = mk(64, 64), g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    dotTex = new T.CanvasTexture(cv); return dotTex;
  }
  /** Осадки в объёме: o = { kind: 'snow'|'rain', n, x0, x1, y0, y1, z0, z1, reject(x,z) }; update(dt, cam, t) двигает капли и снежинки по кругу */
  function Precip(T, o) {
    var rain = o.kind === 'rain', n = o.n, i, R = rng(rain ? 5 : 11), sx = o.x1 - o.x0, sy = o.y1 - o.y0, sz = o.z1 - o.z0;
    this.o = o; this.rain = rain; this.n = n;
    this.px = new Float32Array(n); this.py = new Float32Array(n); this.pz = new Float32Array(n); this.v = new Float32Array(n); this.ph = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var x, z, tries = 0;
      do { x = o.x0 + R() * sx; z = o.z0 + R() * sz; tries++; } while (o.reject && o.reject(x, z) && tries < 20);
      this.px[i] = x; this.pz[i] = z; this.py[i] = o.y0 + R() * sy;
      this.v[i] = rain ? 6 + R() * 3 : 0.55 + R() * 0.6; this.ph[i] = R() * 6.28;
    }
    var g = new T.BufferGeometry();
    if (rain) {
      this.pos = new Float32Array(n * 6); g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      this.obj = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xb9cde6, transparent: true, opacity: 0.5, depthWrite: false }));
    } else {
      this.pos = new Float32Array(n * 3); g.setAttribute('position', new T.BufferAttribute(this.pos, 3));
      this.obj = new T.Points(g, new T.PointsMaterial({ color: 0xffffff, map: dotTexture(T), size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false }));
    }
    this.obj.frustumCulled = false; this.obj.raycast = function () { }; this.obj.renderOrder = 5;
    this.update(0, null, 0);
  }
  Precip.prototype.update = function (dt, cam, t) {
    var o = this.o, n = this.n, i, sy = o.y1 - o.y0, p = this.pos, rain = this.rain, len = (o.rainLen || 0.38);
    if (dt > 0.1) dt = 0.1;
    for (i = 0; i < n; i++) {
      var y = this.py[i] - this.v[i] * dt; if (y < o.y0) y += sy; this.py[i] = y;
      var sw = rain ? 0 : Math.sin(t * 0.7 + this.ph[i]) * 0.14, x = this.px[i] + sw, z = this.pz[i] + (rain ? 0 : Math.cos(t * 0.55 + this.ph[i]) * 0.1);
      if (rain) { var k = i * 6; p[k] = x; p[k + 1] = y; p[k + 2] = z; p[k + 3] = x + 0.03; p[k + 4] = y + len; p[k + 5] = z; }
      else { var m = i * 3; p[m] = x; p[m + 1] = y; p[m + 2] = z; }
    }
    this.obj.geometry.attributes.position.needsUpdate = true;
    if (!rain && cam) { var m2 = this.obj.material, px = cam.isOrthographicCamera ? (o.px || 3.2) * Math.min(window.devicePixelRatio || 1, 2) : (o.size || 0.07); if (m2.size !== px) m2.size = px; }
  };

  // ── гирлянда ──────────────────────────────────────────────────────────────────────────────────────────────────
  var BULBS = [0xff3b3b, 0xffc83a, 0x3ad0ff, 0x58e06a, 0xff6ad5];
  /** Гирлянда по ломаной: pts - точки подвеса (T.Vector3), sagDir - куда провисает провод (T.Vector3, единичный); r - радиус лампочки, м */
  function garland(T, segs, r) {
    var g = new T.Group(), bulbs = [], line = [], i, j;
    segs.forEach(function (sg) {
      var a = sg.a, b = sg.b, L = a.distanceTo(b), nb = Math.max(3, Math.round(L / (r * 6))), sag = sg.sag || 0.06 + L * 0.08;
      for (j = 0; j <= nb * 3; j++) {
        var s = j / (nb * 3), p = new T.Vector3().lerpVectors(a, b, s).addScaledVector(sg.dir, -sag * 4 * s * (1 - s));
        line.push(p);
        if (j % 3 === 1) bulbs.push(p.clone());
      }
      line.push(null);
    });
    var lp = []; for (i = 0; i < line.length - 1; i++) { if (line[i] && line[i + 1]) { lp.push(line[i].x, line[i].y, line[i].z, line[i + 1].x, line[i + 1].y, line[i + 1].z); } }
    var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3));
    g.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x24402e })));
    var n = bulbs.length, core = new T.InstancedMesh(new T.SphereGeometry(r, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    var halo = new T.InstancedMesh(new T.SphereGeometry(r * 2.1, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }), n);
    var mtx = new T.Matrix4(), col = new T.Color(), base = [];
    for (i = 0; i < n; i++) {
      mtx.makeTranslation(bulbs[i].x, bulbs[i].y, bulbs[i].z); core.setMatrixAt(i, mtx); halo.setMatrixAt(i, mtx);
      base.push(new T.Color(BULBS[i % BULBS.length])); core.setColorAt(i, base[i]); halo.setColorAt(i, base[i]);
    }
    halo.renderOrder = 6; core.raycast = halo.raycast = function () { };
    g.add(core); g.add(halo);
    g.userData.tick = function (t, dayK) {
      for (var k = 0; k < n; k++) {
        var wave = 0.5 + 0.5 * Math.sin(t * 2.6 - k * 0.95), b2 = 0.4 + 0.6 * wave * wave;
        col.copy(base[k]).multiplyScalar(b2); core.setColorAt(k, col); halo.setColorAt(k, col);
      }
      core.instanceColor.needsUpdate = true; halo.instanceColor.needsUpdate = true;
      halo.material.opacity = 0.08 + 0.22 * (1 - dayK);
    };
    return g;
  }

  // ── сборка «окна»: небо, осадки, мороз, гирлянда ──────────────────────────────────────────────────────────────────
  /**
   * Для одного окна. Координаты группы: начало - центр окна в середине стены, +z - внутрь помещения, x - вдоль стены.
   * o: { T, w, h, t (толщина стены), floorY (низ помещения относительно центра окна), sky: нужен ли задний план (для котельной),
   *      garlandIn / garlandOut: на какой стороне гирлянда, dust: ширина зоны осадков вбок }
   * Возвращает { group, update(dt, cam, t), dispose() }.
   */
  function windowEnv(o) {
    var T = o.T, g = new T.Group(), self = { group: g }, w = o.w, h = o.h, t = o.t || 0.2, keyNow = '', stNow = null, back = null, pr = null, frost = null, gar = null;
    var DEPTH = 7, PW = 30, PH = 15, HZ = 0.72, eye = (o.eyeY != null ? o.eyeY : -h / 2 + 1.4);   // eye - высота горизонта относительно центра окна
    if (o.sky) {
      back = new T.Mesh(new T.PlaneGeometry(PW, PH), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
      // плоскость смотрит на +z - внутрь помещения; снаружи её скрывает update
      back.position.set(0, eye + HZ * PH - PH / 2, -DEPTH); back.raycast = function () { }; back.renderOrder = -2; g.add(back);
    }
    if (o.frost) {
      frost = new T.Mesh(new T.PlaneGeometry(Math.max(0.1, w - 0.1), Math.max(0.1, h - 0.1)), new T.MeshBasicMaterial({ map: frostTexture(T), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      frost.position.set(0, 0, 0.012); frost.raycast = function () { }; frost.renderOrder = 4; g.add(frost);
    }
    function rebuild(st) {
      if (back) { back.material.map = skyTexture(T, st); back.material.needsUpdate = true; }
      if (pr) { g.remove(pr.obj); pr.obj.geometry.dispose(); pr.obj.material.dispose(); pr = null; }
      if (st.enabled && (st.kind === 'rain' || st.kind === 'snow' || st.kind === 'storm') && st.power > 0 && o.precip !== false) {
        var kind = st.kind === 'snow' ? 'snow' : 'rain', box = o.box || { x: w / 2 + 3.5, y0: -h / 2 - 1.5, y1: h / 2 + 3, z: DEPTH };
        pr = new Precip(T, { kind: kind, n: Math.round((kind === 'rain' ? 650 : 520) * (0.4 + 0.6 * st.power)), x0: -box.x, x1: box.x, y0: box.y0, y1: box.y1, z0: -box.z, z1: -t / 2 - 0.08, px: o.px, size: o.size });
        g.add(pr.obj);
      }
      if (frost) { var fo = st.temp !== null && st.known ? clamp((-st.temp - 3) / 14, 0, 0.5) : 0; frost.material.opacity = st.enabled ? fo : 0; frost.visible = frost.material.opacity > 0.02; }
      if (!gar && st.holiday && o.garland) {
        var sides = o.garland, add = function (zz, dir) {
          var m = 0.05, x0 = -w / 2 - m, x1 = w / 2 + m, yT = h / 2 + 0.05, yB = -h / 2 + 0.1, mid = new T.Vector3(0, yT, zz), A = new T.Vector3(x0, yT, zz), B = new T.Vector3(x1, yT, zz), dn = new T.Vector3(0, -1, 0);
          var segs = [{ a: A, b: mid, dir: dn, sag: 0.07 }, { a: mid, b: B, dir: dn, sag: 0.07 }, { a: A, b: new T.Vector3(x0, yB, zz), dir: new T.Vector3(1, 0, 0), sag: 0.05 }, { a: B, b: new T.Vector3(x1, yB, zz), dir: new T.Vector3(-1, 0, 0), sag: 0.05 }];
          var ga = garland(T, segs, o.bulb || 0.018); g.add(ga); (self.gars = self.gars || []).push(ga);
        };
        if (sides.indexOf('in') >= 0) add(t / 2 + 0.035, 1);
        if (sides.indexOf('out') >= 0) add(-t / 2 - 0.035, -1);
        gar = true;
      }
      var vis = st.enabled; if (back) back.visible = vis; if (pr) pr.obj.visible = vis; (self.gars || []).forEach(function (q) { q.visible = vis && st.holiday; });
    }
    self.update = function (dt, cam, tm) {
      var st = get(); stNow = st;
      var k = st.key + '|' + st.enabled + '|' + st.holiday + '|' + (st.temp === null ? 'x' : Math.round(st.temp));
      if (k !== keyNow) { keyNow = k; rebuild(st); }
      if (!st.enabled) return;
      if (cam && (back || pr)) {          // снаружи (камера за плоскостью окна) небо и осадки скрыты
        var wp = g.getWorldPosition(new T.Vector3()), nz = new T.Vector3(0, 0, 1).transformDirection(g.matrixWorld), out = new T.Vector3().subVectors(cam.position, wp).dot(nz) < 0;
        if (cam.isOrthographicCamera) out = false;
        if (back) back.visible = !out; if (pr) pr.obj.visible = !out;
      }
      if (pr) pr.update(dt, cam, tm);
      (self.gars || []).forEach(function (q) { if (q.visible) q.userData.tick(tm, st.dayK); });
    };
    self.dispose = function () {
      g.traverse(function (m) { if (m.geometry) m.geometry.dispose(); if (m.material && m.material !== (back && back.material) && !m.material.map) m.material.dispose(); });
    };
    self.state = function () { return stNow; };
    return self;
  }

  /** Осадки и их движение вокруг дома целиком (план): объём вокруг габарита, без осадков внутри самого дома. */
  function houseRain(T, o) {
    var self = { group: new T.Group() }, pr = null, key = '';
    self.update = function (dt, cam, tm) {
      var st = get(); var k = st.key + st.enabled;
      if (k !== key) {
        key = k;
        if (pr) { self.group.remove(pr.obj); pr.obj.geometry.dispose(); pr.obj.material.dispose(); pr = null; }
        if (st.enabled && (st.kind === 'rain' || st.kind === 'snow' || st.kind === 'storm') && st.power > 0) {
          var m = o.margin || 6, kind = st.kind === 'snow' ? 'snow' : 'rain', pad = 0.4;
          pr = new Precip(T, { kind: kind, n: Math.round((kind === 'rain' ? 1100 : 1000) * (0.4 + 0.6 * st.power)), x0: o.minX - m, x1: o.maxX + m, z0: o.minZ - m, z1: o.maxZ + m, y0: 0, y1: o.top + 7, px: 3.4, size: 0.09, rainLen: 0.55,
            reject: function (x, z) { return x > o.minX - pad && x < o.maxX + pad && z > o.minZ - pad && z < o.maxZ + pad; } });
          self.group.add(pr.obj);
        }
      }
      if (pr) pr.update(dt, cam, tm);
    };
    self.dispose = function () { if (pr) { pr.obj.geometry.dispose(); pr.obj.material.dispose(); } };
    return self;
  }

  G.WeatherEnv = {
    get: get, setGarland: setGarland, enabled: enabled, setEnabled: setEnabled, describe: describe, lightFor: lightFor, cssSky: cssSky, skyColors: skyColors,
    windowEnv: windowEnv, houseRain: houseRain, garland: garland,
    onChange: function (f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; },
    force: function (f) { init(); force = f || null; emit(); },
    _sunElev: sunElev
  };
})(window);
