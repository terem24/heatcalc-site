/**
 * plan_walk.js - режим «Прогулка» в 3D плана: вид от первого лица, как в шутере.
 *
 * Ходьба WASD (стрелки), мышь - взгляд (Pointer Lock; без него - перетаскивание, на телефоне - стик и свайп),
 * Shift - бег. E - открыть/закрыть дверь или окно. Клик или F - взять предмет мебели, ещё раз - поставить;
 * R или колесо - повернуть, Del - убрать, Z - отменить, правая кнопка - вернуть на место, Esc - выйти.
 * Куда нельзя ставить, решает PlanFit.whyNot (стены, двери, радиаторы, другие предметы): предмет туда не встанет.
 * Положение мебели пишется в DATA.floors[i].furnOvr и сохраняется вместе с планом.
 *
 * Данные сцены берутся у plan_3d.js через G.plan3dScene(); своих библиотек нет, работает везде, где работает 3D.
 */
(function (G) {
  'use strict';

  var W = null;
  var EYE = 1.65, RAD = 0.25, REACH_D = 2.6, REACH_F = 3.8, WALK = 2.4, RUN = 4.3;

  function css() {
    if (document.getElementById('p3w_css')) return;
    var st = document.createElement('style');
    st.id = 'p3w_css';
    st.textContent =
      '.p3w-hud{position:absolute;inset:0;pointer-events:none;font:12px system-ui,sans-serif;color:#1e293b;user-select:none;-webkit-user-select:none}' +
      '.p3w-hud *{box-sizing:border-box}' +
      '.p3w-cross{position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px}' +
      '.p3w-cross:before,.p3w-cross:after{content:"";position:absolute;background:rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(30,41,59,.55)}' +
      '.p3w-cross:before{left:6px;top:0;width:2px;height:14px}.p3w-cross:after{left:0;top:6px;width:14px;height:2px}' +
      '.p3w-cross.on:before,.p3w-cross.on:after{background:#4f6bed}' +
      '.p3w-tip{position:absolute;left:50%;top:calc(50% + 22px);transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.92);box-shadow:0 4px 14px rgba(40,70,130,.2);font-weight:600;white-space:nowrap;display:none}' +
      '.p3w-top{position:absolute;left:10px;top:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;pointer-events:auto;max-width:calc(100% - 200px)}' +
      '.p3w-top button,.p3w-top select{border:0;border-radius:999px;padding:6px 12px;background:rgba(255,255,255,.92);color:#1e293b;font:600 12px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(40,70,130,.18)}' +
      '.p3w-top button.on{background:#4f6bed;color:#fff}.p3w-top button.exit{background:#1e293b;color:#fff}' +
      '.p3w-help{position:absolute;left:10px;bottom:10px;max-width:340px;padding:8px 12px;border-radius:14px;background:rgba(255,255,255,.88);box-shadow:0 4px 14px rgba(40,70,130,.15);line-height:1.5;pointer-events:auto}' +
      '.p3w-help b{color:#2f6fed}.p3w-help .x{float:right;cursor:pointer;color:#64748b;margin-left:8px}' +
      '.p3w-help.min{padding:4px 10px}.p3w-help.min .body{display:none}' +
      '.p3d-view .p3w-hud canvas.p3w-map{position:absolute;right:10px;bottom:10px;left:auto;top:auto;width:170px!important;height:170px!important;border-radius:14px;background:rgba(255,255,255,.88)!important;box-shadow:0 4px 14px rgba(40,70,130,.15);cursor:default}' +
      '.p3w-toast{position:absolute;left:50%;top:64px;transform:translateX(-50%);padding:7px 14px;border-radius:12px;background:#1e293b;color:#fff;font-weight:600;opacity:0;transition:opacity .25s;max-width:80%;text-align:center}' +
      '.p3w-toast.bad{background:#b91c1c}.p3w-toast.show{opacity:1}' +
      '.p3w-lock{position:absolute;left:50%;top:38%;transform:translateX(-50%);padding:12px 20px;border-radius:16px;background:rgba(255,255,255,.94);box-shadow:0 8px 30px rgba(40,70,130,.25);font:600 14px system-ui,sans-serif;text-align:center;pointer-events:none}' +
      '.p3w-stick{position:absolute;left:24px;bottom:90px;width:110px;height:110px;border-radius:50%;background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.7);display:none}' +
      '.p3w-stick i{position:absolute;left:35px;top:35px;width:40px;height:40px;border-radius:50%;background:rgba(79,107,237,.8)}' +
      '.p3d-view.p3w-on canvas{cursor:none}';
    document.head.appendChild(st);
  }

  // ── геометрия ───────────────────────────────────────────────────────
  function poleOf(P) {   // точка внутри контура с наибольшим запасом до его сторон
    var xs = P.map(function (p) { return p[0]; }), zs = P.map(function (p) { return p[1]; }), best = null, x, z, i;
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), z0 = Math.min.apply(null, zs), z1 = Math.max.apply(null, zs);
    for (x = x0; x <= x1; x += 0.15) for (z = z0; z <= z1; z += 0.15) {
      if (!G.PlanFit.inPoly([x, z], P)) continue;
      var d = 1e9;
      for (i = 0; i < P.length; i++) {
        var a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
        var t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
        d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
      }
      if (!best || d > best.d) best = { d: d, p: [x, z] };
    }
    return best ? best.p : [(x0 + x1) / 2, (z0 + z1) / 2];
  }
  function areaOf(P) { var a = 0, i; for (i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); }

  /** Круг радиуса r с центром p выталкивается из выпуклого многоугольника poly (p меняется на месте). */
  function pushOut(p, poly, r) {
    var best = 1e9, q = null, i, nx, nz, l;
    for (i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
      var t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)), cx = a[0] + dx * t, cz = a[1] + dz * t, d = Math.hypot(p[0] - cx, p[1] - cz);
      if (d < best) { best = d; q = [cx, cz]; }
    }
    var inside = G.PlanFit.inPoly(p, poly);
    if (!inside && best >= r) return;
    if (inside) { nx = q[0] - p[0]; nz = q[1] - p[1]; l = Math.hypot(nx, nz) || 1; p[0] = q[0] + nx / l * r; p[1] = q[1] + nz / l * r; }
    else { nx = p[0] - q[0]; nz = p[1] - q[1]; l = Math.hypot(nx, nz) || 1; p[0] = q[0] + nx / l * r; p[1] = q[1] + nz / l * r; }
  }

  /** Тела стен этажа четырёхугольниками; дверные проёмы вырезаны (закрытая дверь добавляется отдельно), окна и ворота - стена. */
  function wallPolys(fl) {
    var polys = [];
    (fl.walls || []).forEach(function (w) {
      var dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz);
      if (L < 1e-6) return;
      var u = [dx / L, dz / L], n = [-u[1], u[0]], h = (w.t || 0.15) / 2;
      function seg(s0, s1) {
        if (s1 - s0 < 0.01) return;
        var A = [w.a[0] + u[0] * s0, w.a[1] + u[1] * s0], B = [w.a[0] + u[0] * s1, w.a[1] + u[1] * s1];
        polys.push([[A[0] + n[0] * h, A[1] + n[1] * h], [B[0] + n[0] * h, B[1] + n[1] * h], [B[0] - n[0] * h, B[1] - n[1] * h], [A[0] - n[0] * h, A[1] - n[1] * h]]);
      }
      var gaps = (w.ops || []).filter(function (o) { return o.k === 'door'; }).map(function (o) { return [o.o - o.w / 2, o.o + o.w / 2]; }).sort(function (p, q) { return p[0] - q[0]; });
      var at = -(w.ea || 0), end = L + (w.eb || 0);
      gaps.forEach(function (g) { if (g[0] > at) seg(at, Math.min(g[0], end)); at = Math.max(at, g[1]); });
      if (at < end) seg(at, end);
    });
    return polys;
  }
  function doorPoly(d) {
    var w = d.w, h = (w.t || 0.15) / 2, u = [d.ux, d.uy], n = [-u[1], u[0]];
    var A = [w.a[0] + u[0] * d.s0, w.a[1] + u[1] * d.s0], B = [w.a[0] + u[0] * d.s1, w.a[1] + u[1] * d.s1];
    return [[A[0] + n[0] * h, A[1] + n[1] * h], [B[0] + n[0] * h, B[1] + n[1] * h], [B[0] - n[0] * h, B[1] - n[1] * h], [A[0] - n[0] * h, A[1] - n[1] * h]];
  }

  // ── сохранение положения мебели ────────────────────────────────────
  function applyItem(it) {
    it.rect = it.hide ? it.rect0 : G.PlanFit.moveRect(it.rect0, it.dx, it.dz, it.rot);
    it.outer.position.set(it.c[0] + it.dx, 0, it.c[1] + it.dz); it.outer.rotation.y = it.rot; it.outer.visible = !it.hide;
  }
  function saveFurn() {
    var D = G.DATA && G.DATA.floors;
    if (!D || !W) return;
    D.forEach(function (f) { if (f.furnOvr) delete f.furnOvr; });
    W.ctx.furn.forEach(function (it) {
      if (!(it.dx || it.dz || it.rot || it.hide)) return;
      var f = D[it.fi]; if (!f) return;
      (f.furnOvr = f.furnOvr || {})[it.key] = { dx: Math.round(it.dx * 1000) / 1000, dz: Math.round(it.dz * 1000) / 1000, rot: Math.round(it.rot * 1000) / 1000, hide: !!it.hide };
    });
    clearTimeout(W.saveT);
    W.saveT = setTimeout(function () { try { if (G.saveAll) G.saveAll(); } catch (e) { console.warn('[plan_walk] сохранение:', e); } }, 1800);
  }

  // ── запуск ──────────────────────────────────────────────────────────
  function start(opts) {
    if (W) return;
    var ctx = G.plan3dScene && G.plan3dScene();
    if (!ctx || !G.PlanFit) return;
    var S = ctx.S, T = ctx.T, box = ctx.box, el = S.r.domElement;
    css();
    ctx.cutOff();
    var cam = new T.PerspectiveCamera(74, (box.clientWidth || 800) / (box.clientHeight || 520), 0.05, 400);
    cam.rotation.order = 'YXZ';
    W = { ctx: ctx, S: S, T: T, box: box, el: el, cam: cam, fi: 0, x: 0, z: 0, yaw: 0, pitch: 0, keys: {}, held: null, hov: null, locked: false, drag: false, undo: [], last: performance.now(), hovT: 0, mapT: 0,
      stick: null, lookId: null, saveT: 0, ray: new T.Raycaster(), poly: [], extras: [], hudBoxes: null };
    W.ray.far = 12;
    // потолки: без них в доме видно небо; потолок виден только снизу и тени не отбрасывает
    ctx.floors.forEach(function (f) {
      var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      f.fl.walls.forEach(function (w) { [w.a, w.b].forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }); });
      if (x1 <= x0) return;
      var m = new T.Mesh(new T.PlaneGeometry(x1 - x0 + 0.4, z1 - z0 + 0.4), new T.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 1, side: T.FrontSide }));
      m.rotation.x = Math.PI / 2; m.position.set((x0 + x1) / 2, f.elev + f.h - 0.005, (z0 + z1) / 2);
      S.scene.add(m); W.extras.push(m);
    });
    W.sprites = [];   // подписи комнат висят поверх всего: в прогулке они мешают
    S.scene.traverse(function (o) { if (o.isSprite && o.visible) { o.visible = false; W.sprites.push(o); } });
    S.scene.background = new T.Color(0xd5e4f7);
    S.ctl.enabled = false;
    ctx.doors.forEach(function (d) { d.piv.userData.door = d; });
    // подсветка предмета под прицелом и «след» предмета в руке (зелёный - можно ставить, красный - нельзя)
    W.hi = new T.BoxHelper(new T.Object3D(), 0x2f6fed); W.hi.visible = false; S.scene.add(W.hi); W.extras.push(W.hi);
    var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(new Float32Array(12), 3)); gg.setIndex([0, 1, 2, 0, 2, 3]);
    W.ghost = new T.Mesh(gg, new T.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide })); W.ghost.visible = false; W.ghost.renderOrder = 5; W.ghost.frustumCulled = false;
    S.scene.add(W.ghost); W.extras.push(W.ghost);
    buildHud();
    bind();
    var panel = box.querySelector('.p3d-panel'); if (panel) { W.panel = panel; panel.style.display = 'none'; }
    box.classList.add('p3w-on');
    try { initBoiler(); } catch (e) { console.warn('[plan_walk] котельная:', e); }
    // старт: самая большая комната первого этажа, лучше всего - гостиная
    var f0 = ctx.floors[0];
    var kp = opts && opts.pos;
    setFloor(kp ? kp.fi : 0, true);
    S.walk = { cam: cam, tick: tick, resize: resize, exit: exit };
    teleportTo(bestRoom(f0.fl), true);
    if (kp) { W.x = kp.x; W.z = kp.z; W.yaw = kp.yaw; W.pitch = kp.pitch; }
    var ri = 0; try { ctx.floors.forEach(function (f, k) { ri += routeIssues(k).length; }); } catch (e) { }
    W.routeN = ri;
    if (opts && opts.msg) { toast(opts.msg + (ri ? '. Трассы: ' + ri + ' замеч., K - показать' : '. Трассы без замечаний'), ri > 0); return; }
    toast(W.boilerNote || (ri ? 'Трассы труб: ' + ri + ' замеч., K - показать на плане' : 'Кликните по виду, чтобы управлять мышью'), !!W.boilerNote || ri > 0);
  }

  // ── проверка трасс труб (plan_routes.js): предупреждение, не запрет. K - показать места красными метками на этаже.
  function routeIssues(fi) {
    var f = W.ctx.floors[fi]; if (!f || !G.PlanRoutes || !f.ly) return [];
    if (f.routeIs) return f.routeIs;
    var pm = f.ppm || 100, m = function (p) { return [p[0] / pm, p[1] / pm]; }, sets = [];
    (f.ly.radRoutes || []).forEach(function (sg) { sets.push({ name: 'Радиаторы', pts: [m(sg.a), m(sg.b)] }); });
    (f.ly.wl || []).forEach(function (l) { sets.push({ name: 'Вода', pts: (l.pts || []).map(m) }); });
    var wtr = (G.DATA && G.DATA.floors[f.i] && G.DATA.floors[f.i].wtr) || [];
    wtr.forEach(function (l) { sets.push({ name: 'Вода', pts: (l.pts || []).map(m) }); });
    try { f.routeIs = G.PlanRoutes.check({ walls: f.fl.walls || [], sets: sets }); } catch (e) { console.warn('[plan_walk] проверка трасс:', e); f.routeIs = []; }
    return f.routeIs;
  }
  function showRoutes() {
    var T = W.T, f = W.ctx.floors[W.fi], is = routeIssues(W.fi);
    if (W.routeMarks) { W.routeMarks.forEach(function (o) { W.S.scene.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); W.extras = W.extras.filter(function (o) { return W.routeMarks.indexOf(o) < 0; }); W.routeMarks = null; toast('Метки трасс скрыты', false); return; }
    if (!is.length) { toast('Трассы этажа: замечаний нет', false); return; }
    W.routeMarks = is.map(function (q) {
      var mk = new T.Mesh(new T.SphereGeometry(0.12, 16, 12), new T.MeshBasicMaterial({ color: q.kind === 'cross' ? 0xf59e0b : 0xef4444, transparent: true, opacity: 0.8, depthTest: false }));
      mk.renderOrder = 999; mk.position.set(q.pt[0], f.elev + 0.3, q.pt[1]); W.S.scene.add(mk); W.extras.push(mk); return mk;
    });
    toast('Трассы: ' + is.length + ' замеч. - ' + is[0].msg + (is.length > 1 ? ' (и ещё ' + (is.length - 1) + ')' : ''), true);
  }

  function bestRoom(fl) {
    var zs = (fl.zones || []).filter(function (z) { return z.type !== 'cold' && z.pts.length > 2; });
    zs.sort(function (a, b) { return areaOf(b.pts) - areaOf(a.pts); });
    return zs[0] || null;
  }
  function setFloor(i, quiet) {
    var f = W.ctx.floors[i]; if (!f) return;
    W.fi = i; W.poly = wallPolys(f.fl);
    var btns = W.hud.querySelectorAll('[data-fl]'), k;
    for (k = 0; k < btns.length; k++) btns[k].classList.toggle('on', +btns[k].getAttribute('data-fl') === i);
    if (!quiet) { var z = bestRoom(f.fl); teleportTo(z, true); }
  }
  function teleportTo(z, keepYaw) {
    var f = W.ctx.floors[W.fi], p;
    if (z) p = poleOf(z.pts); else { var w = f.fl.walls[0]; p = w ? [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2] : [0, 0]; }
    W.x = p[0]; W.z = p[1];
    if (!keepYaw) W.yaw = 0;
    W.pitch = -0.05;
  }

  // ── интерфейс ───────────────────────────────────────────────────────
  function buildHud() {
    var h = document.createElement('div'); h.className = 'p3w-hud';
    var fl = W.ctx.floors, i, top = '<div class="p3w-top">';
    for (i = 0; i < fl.length; i++) top += '<button type="button" data-fl="' + i + '">' + (fl[i].i + 1) + ' этаж</button>';
    var opts = '<option value="">Перейти в комнату</option>';
    fl.forEach(function (f, k) {
      (f.fl.zones || []).forEach(function (z, zi) { if (z.type !== 'cold' && z.pts.length > 2 && (z.name || z.type === 'boiler')) opts += '<option value="' + k + ':' + zi + '">' + (f.i + 1) + ' эт. ' + (z.name || 'Котельная') + '</option>'; });
    });
    top += '<select data-room>' + opts + '</select><button type="button" data-undo>Отменить</button><button type="button" data-reset>Вернуть мебель</button><button type="button" class="exit" data-exit>Выйти</button></div>';
    h.innerHTML = '<div class="p3w-cross"></div><div class="p3w-tip"></div>' + top +
      '<div class="p3w-help"><span class="x" data-hmin>_</span><b>Прогулка</b><div class="body">WASD или стрелки: идти, Shift: бежать<br>Мышь: смотреть<br><b>E</b>: открыть дверь или окно<br><b>Клик</b> или <b>F</b>: взять и поставить мебель<br><b>R</b> или колесо: повернуть, <b>Del</b>: убрать<br><b>Z</b>: отменить, правая кнопка: вернуть на место<br><b>T/G</b>, <b>V/B</b>: высота и отступ от стены у взятого прибора котельной<br><b>K</b>: проверка трасс труб<br>Радиатор: клик или <b>F</b>, ведите к стене, клик - поставить<br><b>Esc</b>: выйти</div></div>' +
      '<canvas class="p3w-map" width="340" height="340"></canvas><div class="p3w-toast"></div><div class="p3w-lock" style="display:none">Кликните по виду, чтобы управлять мышью</div><div class="p3w-stick"><i></i></div>';
    W.box.appendChild(h);
    W.hud = h; W.tip = h.querySelector('.p3w-tip'); W.cross = h.querySelector('.p3w-cross'); W.map = h.querySelector('.p3w-map'); W.toastEl = h.querySelector('.p3w-toast'); W.lockEl = h.querySelector('.p3w-lock');
    W.stickEl = h.querySelector('.p3w-stick');
    h.querySelector('[data-exit]').onclick = function () { exit(); };
    h.querySelector('[data-undo]').onclick = undo;
    h.querySelector('[data-reset]').onclick = resetFurn;
    h.querySelector('[data-hmin]').onclick = function () { h.querySelector('.p3w-help').classList.toggle('min'); };
    h.querySelector('[data-room]').onchange = function (e) {
      var v = e.target.value; e.target.value = ''; if (!v) return;
      var a = v.split(':'), k = +a[0], f = W.ctx.floors[k];
      if (k !== W.fi) setFloor(k, true);
      teleportTo(f.fl.zones[+a[1]], true);
    };
    var bs = h.querySelectorAll('[data-fl]');
    for (i = 0; i < bs.length; i++) bs[i].onclick = function (e) { setFloor(+e.currentTarget.getAttribute('data-fl')); };
  }
  function toast(msg, bad) {
    if (!W) return;
    W.toastEl.textContent = msg; W.toastEl.className = 'p3w-toast show' + (bad ? ' bad' : '');
    clearTimeout(W.toastT); W.toastT = setTimeout(function () { if (W) W.toastEl.className = 'p3w-toast'; }, 2400);
  }

  // ── управление ─────────────────────────────────────────────────────
  var GAME = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, ShiftLeft: 1, ShiftRight: 1, KeyE: 1, KeyF: 1, KeyR: 1, KeyZ: 1, Delete: 1, Backspace: 1, KeyX: 1, Space: 1, KeyT: 1, KeyG: 1, KeyV: 1, KeyB: 1, KeyK: 1 };
  function isField(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }

  function bind() {
    var el = W.el, L = W.l = {};
    L.kd = function (e) {
      if (!W || isField(e.target)) return;
      if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey || !e.shiftKey)) { undo(); e.preventDefault(); return; }
      if (!GAME[e.code]) return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      W.keys[e.code] = true;
      if (e.code === 'KeyE') useDoor();
      else if (e.code === 'KeyF') useItem();
      else if (e.code === 'KeyR') rotateHeld(Math.PI / 2);
      else if (e.code === 'KeyK') showRoutes();
      else if (W.heldB && (e.code === 'KeyT' || e.code === 'KeyG')) tuneBlock(0, e.code === 'KeyT' ? 50 : -50);
      else if (W.heldB && (e.code === 'KeyV' || e.code === 'KeyB')) tuneBlock(e.code === 'KeyV' ? 50 : -50, 0);
      else if (e.code === 'Delete' || e.code === 'Backspace' || e.code === 'KeyX') removeItem();
    };
    L.ku = function (e) { if (W) delete W.keys[e.code]; };
    L.blur = function () { if (W) W.keys = {}; };
    L.mm = function (e) {
      if (!W) return;
      if (W.locked) look(e.movementX, e.movementY);
    };
    L.pd = function (e) {
      if (!W) return;
      if (e.pointerType === 'touch') return touchDown(e);
      if (e.button === 2) { cancelHeld(); return; }
      if (e.button !== 0) return;
      if (!W.locked && !W.noLock) { try { el.requestPointerLock(); } catch (x) { W.noLock = true; } if (!W.noLock) return; }
      W.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (!W.noLock) useAny();
    };
    L.pm = function (e) {
      if (!W) return;
      if (e.pointerType === 'touch') return touchMove(e);
      if (W.noLock && W.drag) { var dx = e.clientX - W.drag.x, dy = e.clientY - W.drag.y; W.drag.x = e.clientX; W.drag.y = e.clientY; W.drag.moved += Math.abs(dx) + Math.abs(dy); look(dx, dy); }
    };
    L.pu = function (e) {
      if (!W) return;
      if (e.pointerType === 'touch') return touchUp(e);
      if (W.noLock && W.drag) { if (W.drag.moved < 6) useAny(); W.drag = null; }
    };
    L.wheel = function (e) { if (!W) return; e.preventDefault(); if (W.heldB) tuneBlock(e.shiftKey ? (e.deltaY > 0 ? -50 : 50) : 0, e.shiftKey ? 0 : (e.deltaY > 0 ? -50 : 50)); else if (W.held) rotateHeld(e.deltaY > 0 ? Math.PI / 12 : -Math.PI / 12); };
    L.ctx = function (e) { e.preventDefault(); };
    L.plc = function () {
      if (!W) return;
      W.locked = document.pointerLockElement === el;
      W.lockEl.style.display = (W.locked || W.noLock) ? 'none' : '';
    };
    L.ple = function () { if (W) { W.noLock = true; W.lockEl.style.display = 'none'; toast('Мышь без захвата: перетаскивайте для поворота', false); } };
    document.addEventListener('keydown', L.kd, true); document.addEventListener('keyup', L.ku, true); window.addEventListener('blur', L.blur);
    document.addEventListener('mousemove', L.mm); el.addEventListener('pointerdown', L.pd); window.addEventListener('pointermove', L.pm); window.addEventListener('pointerup', L.pu);
    el.addEventListener('wheel', L.wheel, { passive: false }); el.addEventListener('contextmenu', L.ctx);
    document.addEventListener('pointerlockchange', L.plc); document.addEventListener('pointerlockerror', L.ple);
    W.lockEl.style.display = '';
    if (!el.requestPointerLock) { W.noLock = true; W.lockEl.style.display = 'none'; }
  }
  function look(dx, dy) { W.yaw -= dx * 0.0022; W.pitch = Math.max(-1.45, Math.min(1.45, W.pitch - dy * 0.0022)); }

  // сенсорный ввод: левая половина - стик ходьбы, правая - взгляд; короткое касание справа - действие
  function touchDown(e) {
    var r = W.el.getBoundingClientRect(), left = e.clientX - r.left < r.width / 2;
    if (left && !W.stick) { W.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: 0, vy: 0 }; W.stickEl.style.display = 'block'; W.stickEl.style.left = (e.clientX - r.left - 55) + 'px'; W.stickEl.style.top = (e.clientY - r.top - 55) + 'px'; W.stickEl.style.bottom = 'auto'; }
    else if (!left && W.lookId == null) { W.lookId = e.pointerId; W.lx = e.clientX; W.ly = e.clientY; W.lm = 0; }
  }
  function touchMove(e) {
    if (W.stick && e.pointerId === W.stick.id) { var dx = e.clientX - W.stick.x, dy = e.clientY - W.stick.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 50); W.stick.vx = dx / l * k; W.stick.vy = dy / l * k; var i = W.stickEl.firstChild; i.style.left = (35 + W.stick.vx * 35) + 'px'; i.style.top = (35 + W.stick.vy * 35) + 'px'; }
    else if (e.pointerId === W.lookId) { var ax = e.clientX - W.lx, ay = e.clientY - W.ly; W.lx = e.clientX; W.ly = e.clientY; W.lm += Math.abs(ax) + Math.abs(ay); look(ax * 1.6, ay * 1.6); }
  }
  function touchUp(e) {
    if (W.stick && e.pointerId === W.stick.id) { W.stick = null; W.stickEl.style.display = 'none'; W.stickEl.firstChild.style.left = '35px'; W.stickEl.firstChild.style.top = '35px'; }
    else if (e.pointerId === W.lookId) { if (W.lm < 8) useAny(); W.lookId = null; }
  }

  // ── действия ────────────────────────────────────────────────────────
  function others(excl) { return W.ctx.furn.filter(function (q) { return q.fi === W.ctx.floors[W.fi].i && !q.hide && q !== excl; }).map(function (q) { return q.rect; }); }
  function flNow() { return W.ctx.floors[W.fi]; }

  function useAny() { if (W.heldR) return placeRad(); if (W.heldB) return placeBlock(); if (W.held) return placeHeld(); if (W.hov && W.hov.door) return useDoor(); useItem(); }
  function useDoor() {
    var d = W.hov && W.hov.door; if (!d) return;
    if (d.target) d.target = 0;
    else {
      var w = d.w, n = [-d.uy, d.ux], s = ((W.x - w.a[0]) * n[0] + (W.z - w.a[1]) * n[1]) >= 0 ? 1 : -1;
      d.target = s * d.maxA;
    }
  }
  function useItem() {
    if (W.heldR) return placeRad();
    if (W.hov && W.hov.rad && !W.held && !W.heldB) return grabRad(W.hov.rad);
    if (W.heldB) return placeBlock();
    if (W.held) return placeHeld();
    if (W.hov && W.hov.blk) return grabBlock(W.hov.blk);
    var it = W.hov && W.hov.item; if (!it) return;
    W.held = { it: it, prev: { dx: it.dx, dz: it.dz, rot: it.rot } };
    W.hi.visible = false; toast('Взято: ' + itemName(it) + '. Клик - поставить, R - повернуть, правая кнопка - вернуть', false);
  }
  function placeHeld() {
    var h = W.held; if (!h) return;
    var why = G.PlanFit.whyNot(moved(h.it), flNow().fl, others(h.it), flNow().fl.zones, h.it.tall);
    if (why) { toast('Сюда нельзя: ' + why, true); return; }
    W.undo.push({ it: h.it, p: h.prev }); applyItem(h.it); W.held = null; W.ghost.visible = false; saveFurn(); toast('Поставлено, положение сохранено', false);
  }
  // ── перенос радиаторов: ведём к стене, ставим; положение пишется в план (DATA.floors[i].rads), трассы пересчитываются заново
  function radRec(r) { var d = G.DATA && G.DATA.floors[r.fi]; return d && d.rads && d.rads[r.k]; }
  function setRadData(fi, k, p) {
    var d = G.DATA.floors[fi], rd = d && d.rads && d.rads[k]; if (!rd) return;
    rd.x = p.x; rd.y = p.y; rd.ang = p.ang;
  }
  function grabRad(r) {
    var rd = radRec(r); if (!rd) return;
    W.heldR = { r: r, prev: { x: rd.x, y: rd.y, ang: rd.ang }, p0: [r.mesh.position.x, r.mesh.position.y, r.mesh.position.z, r.mesh.rotation.y], snap: null };
    W.hi.visible = false; toast('Взят радиатор. Ведите вдоль стены, клик - поставить, правая кнопка - вернуть', false);
  }
  function holdRad(f) {
    var T = W.T, h = W.heldR, r = h.r, ray = W.ray, y = f.elev + 0.12 + 0.25, pl = new T.Plane(new T.Vector3(0, 1, 0), -y), pt = new T.Vector3();
    ray.setFromCamera({ x: 0, y: 0 }, W.cam);
    if (!ray.ray.intersectPlane(pl, pt)) return;
    var dx = pt.x - W.x, dz = pt.z - W.z, d = Math.hypot(dx, dz), m = REACH_F + 1.2;
    if (d > m) { pt.x = W.x + dx / d * m; pt.z = W.z + dz / d * m; }
    var sn = G.PlanFit.radSnap([pt.x, pt.z], r.w, f.fl.walls, others(null));
    h.snap = sn;
    r.mesh.position.set(sn.x, y, sn.y); r.mesh.rotation.y = -sn.ang * Math.PI / 180;
    var a = sn.ang * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], hw = r.w / 2, hd = 0.06, pos = W.ghost.geometry.attributes.position, gy = f.elev + 0.03, k;
    var c = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    for (k = 0; k < 4; k++) pos.setXYZ(k, sn.x + u[0] * c[k][0] + n[0] * c[k][1], gy, sn.y + u[1] * c[k][0] + n[1] * c[k][1]);
    pos.needsUpdate = true; W.ghost.visible = true; W.ghost.material.color.setHex(sn.ok ? 0x22c55e : 0xef4444);
    W.hi.visible = false;
  }
  function cancelRad() {
    var h = W.heldR; if (!h) return;
    var p = h.p0; h.r.mesh.position.set(p[0], p[1], p[2]); h.r.mesh.rotation.y = p[3]; W.heldR = null; W.ghost.visible = false;
  }
  function placeRad() {
    var h = W.heldR; if (!h) return;
    if (!h.snap || !h.snap.ok) { toast('Сюда нельзя: ' + (h.snap ? h.snap.why : 'не выбрано место'), true); return; }
    var f = flNow(), pm = f.ppm || 100, sn = h.snap, r = h.r, rd = radRec(r); if (!rd) return;
    W.undo.push({ rad: { fi: r.fi, k: r.k, prev: h.prev } });
    setRadData(r.fi, r.k, { x: Math.round(sn.x * pm), y: Math.round(sn.y * pm), ang: Math.round(sn.ang * 10) / 10 });
    W.heldR = null; W.ghost.visible = false;
    reopen('Радиатор перенесён, трассы пересчитаны');
  }
  /** Пересобрать 3D (трассы и этаж считаются заново по плану) и вернуть игрока на то же место. */
  function reopen(msg) {
    var keep = { fi: W.fi, x: W.x, z: W.z, yaw: W.yaw, pitch: W.pitch };
    saveFurn();
    try { if (G.saveAll) G.saveAll(); } catch (e) { console.warn('[plan_walk] сохранение:', e); }
    exit(true);
    try { G.plan3dClose(); G.plan3dOpen(); } catch (e) { console.warn('[plan_walk] пересборка 3D:', e); return; }
    var t0 = Date.now();
    (function wait() {
      var c = G.plan3dScene && G.plan3dScene();
      if (c && c.S) return start({ pos: keep, msg: msg });
      if (Date.now() - t0 < 20000) setTimeout(wait, 100);
    })();
  }

  function cancelHeld() {
    if (W.heldR) return cancelRad();
    if (W.heldB) return cancelBlock();
    var h = W.held; if (!h) return;
    h.it.dx = h.prev.dx; h.it.dz = h.prev.dz; h.it.rot = h.prev.rot; applyItem(h.it); W.held = null; W.ghost.visible = false;
  }
  function rotateHeld(a) { if (W.held) W.held.it.rot += a; }
  function removeItem() {
    var it = W.held ? W.held.it : (W.hov && W.hov.item); if (!it) return;
    var prev = W.held ? W.held.prev : { dx: it.dx, dz: it.dz, rot: it.rot, hide: false };
    if (W.held) { it.dx = prev.dx; it.dz = prev.dz; it.rot = prev.rot; W.held = null; W.ghost.visible = false; }
    prev.hide = false; W.undo.push({ it: it, p: prev }); it.hide = true; applyItem(it); W.hov = null; saveFurn(); toast('Убрано: ' + itemName(it) + '. Z - вернуть', false);
  }
  function undo() {
    if (!W) return;
    if (W.held || W.heldB || W.heldR) { cancelHeld(); return; }
    var u = W.undo.pop(); if (!u) { toast('Отменять нечего', false); return; }
    if (u.rad) { setRadData(u.rad.fi, u.rad.k, u.rad.prev); reopen('Радиатор возвращён'); return; }
    if (u.ovr !== undefined) { setBoilerOvr(u.ovr, 'Оборудование котельной возвращено'); return; }
    u.it.dx = u.p.dx; u.it.dz = u.p.dz; u.it.rot = u.p.rot; u.it.hide = !!u.p.hide; applyItem(u.it); saveFurn(); toast('Отменено', false);
  }
  function resetFurn() {
    var n = 0;
    W.ctx.furn.forEach(function (it) { if (it.dx || it.dz || it.rot || it.hide) { n++; it.dx = it.dz = it.rot = 0; it.hide = false; applyItem(it); } });
    W.held = null; W.heldB = null; W.ghost.visible = false; W.undo = []; saveFurn();
    if (W.B && W.B.ovr && Object.keys(W.B.ovr).length) { setBoilerOvr(null, 'Мебель и оборудование котельной возвращены на места'); return; }
    toast(n ? 'Мебель возвращена на места' : 'Вся мебель на местах', false);
  }

  var NAMES = { bed: 'кровать', wardrobe: 'шкаф', plant: 'растение', kbed: 'детская кровать', desk: 'стол', sofa: 'диван', tv: 'тумба с ТВ', kitchen: 'кухня', dining: 'обеденный стол', desk2: 'рабочий стол', shelf: 'стеллаж', hallw: 'прихожая', shelves: 'стеллаж', bath: 'ванна', toilet: 'унитаз', sink: 'раковина' };
  function itemName(it) { return NAMES[it.name] || it.name; }
  function moved(it) { return G.PlanFit.moveRect(it.rect0, it.dx, it.dz, it.rot); }

  // ── кадр ───────────────────────────────────────────────────────────
  function tick() {
    if (!W) return;
    var now = performance.now(), dt = Math.min(0.05, (now - W.last) / 1000); W.last = now;
    var f = flNow(), k = W.keys, fx = 0, fz = 0;
    if (k.KeyW || k.ArrowUp) fz += 1; if (k.KeyS || k.ArrowDown) fz -= 1; if (k.KeyD) fx += 1; if (k.KeyA) fx -= 1;
    if (k.ArrowLeft) W.yaw += 1.9 * dt; if (k.ArrowRight) W.yaw -= 1.9 * dt;
    if (W.stick) { fx += W.stick.vx; fz -= W.stick.vy; }
    var l = Math.hypot(fx, fz);
    if (l > 0.01) {
      if (l > 1) { fx /= l; fz /= l; }
      var sp = (k.ShiftLeft || k.ShiftRight ? RUN : WALK) * dt, sy = Math.sin(W.yaw), cy = Math.cos(W.yaw);
      var mx = (-sy * fz + cy * fx) * sp, mz = (-cy * fz - sy * fx) * sp, steps = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.08)), s;
      for (s = 0; s < steps; s++) { W.x += mx / steps; W.z += mz / steps; collide(); }
    }
    // двери и окна плавно поворачиваются
    W.ctx.doors.forEach(function (d) {
      if (Math.abs(d.target - d.open) < 0.002) return;
      d.open += (d.target - d.open) * Math.min(1, dt * 7); d.piv.rotation.y = d.rotY + d.open;
    });
    // предмет в руке идёт за прицелом по полу
    if (W.held) holdUpdate(f);
    if (W.heldB) holdBlock(f);
    if (W.heldR) holdRad(f);
    cam_(f);
    if (now - W.hovT > 80) { W.hovT = now; hover(f); }
    if (now - W.mapT > 120) { W.mapT = now; drawMap(f); }
    if (W.hov && W.hov.obj) W.hi.setFromObject(W.hov.obj);
  }
  function cam_(f) {
    W.cam.position.set(W.x, f.elev + EYE, W.z);
    W.cam.rotation.set(W.pitch, W.yaw, 0);
  }
  function collide() {
    var p = [W.x, W.z], i, r = RAD, f = flNow();
    for (var pass = 0; pass < 2; pass++) {
      for (i = 0; i < W.poly.length; i++) pushOut(p, W.poly[i], r);
      W.ctx.doors.forEach(function (d) { if (d.kind === 'door' && Math.abs(d.y0 - f.elev) < 1e-6 && Math.abs(d.open) < 0.8) pushOut(p, doorPoly(d), r); });
      W.ctx.furn.forEach(function (it) { if (it.fi === f.i && !it.hide && !(W.held && W.held.it === it)) pushOut(p, it.rect, r * 0.8); });
      if (W.B && W.B.fi === W.fi) W.B.items.forEach(function (b) { if (!(W.heldB && W.heldB.it.id === b.id)) pushOut(p, blockRect(b, b.x), r * 0.8); });
    }
    W.x = p[0]; W.z = p[1];
  }
  function hover(f) {
    var T = W.T, ray = W.ray, roots = [], hit, o, found = null;
    ray.setFromCamera({ x: 0, y: 0 }, W.cam);
    W.ctx.doors.forEach(function (d) { if (Math.abs(d.y0 - f.elev) < 1e-6) roots.push(d.piv); });
    W.ctx.furn.forEach(function (it) { if (it.fi === f.i && !it.hide && !(W.held && W.held.it === it)) roots.push(it.outer); });
    if (W.B && W.B.fi === W.fi && !W.heldB) W.B.items.forEach(function (b) { roots.push(W.B.mesh[b.id]); });
    if (!W.heldR) (W.ctx.rads || []).forEach(function (r) { if (r.fi === f.i) roots.push(r.mesh); });
    var wallsGrp = f.g.children[0]; if (wallsGrp) roots.push(wallsGrp);
    var hits = ray.intersectObjects(roots, true);
    for (var i = 0; i < hits.length && !found; i++) {
      hit = hits[i]; o = hit.object;
      if (o.isLineSegments) continue;
      while (o) {
        if (o.userData && o.userData.door) { if (hit.distance <= REACH_D) found = { door: o.userData.door, obj: o }; break; }
        if (o.userData && o.userData.furn) { if (hit.distance <= REACH_F) found = { item: o.userData.furn, obj: o }; break; }
        if (o.userData && o.userData.rad) { if (hit.distance <= REACH_F) found = { rad: o.userData.rad, obj: o }; break; }
        if (o.userData && o.userData.blk) { if (hit.distance <= REACH_F) found = { blk: o.userData.blk, obj: o }; break; }
        o = o.parent;
      }
      if (!found) break;   // первой оказалась стена или другой предмет: сквозь неё не достать
    }
    W.hov = found;
    var txt = '';
    if (W.heldB) txt = 'Клик: поставить   колесо или T/G: высота' + (W.heldB.it.hang ? '' : ' (напольный - не меняется)') + '   Shift+колесо или V/B: от стены   правая кнопка: вернуть';
    else if (W.heldR) txt = (W.heldR.snap && !W.heldR.snap.ok ? 'Нельзя: ' + W.heldR.snap.why + '   ' : '') + 'Клик: поставить радиатор   правая кнопка: вернуть';
    else if (found && found.rad) txt = 'Клик или F: перенести радиатор';
    else if (found && found.blk) txt = 'Клик или F: передвинуть по стене - ' + found.blk.name;
    else if (W.held) txt = 'Клик: поставить   R: повернуть   правая кнопка: вернуть';
    else if (found && found.door) txt = 'E или клик: ' + (found.door.target ? 'закрыть ' : 'открыть ') + (found.door.kind === 'win' ? 'окно' : 'дверь');
    else if (found && found.item) txt = 'Клик или F: взять - ' + itemName(found.item) + '   Del: убрать';
    W.tip.style.display = txt ? 'block' : 'none'; W.tip.textContent = txt;
    W.cross.classList.toggle('on', !!found || !!W.held || !!W.heldB || !!W.heldR);
    W.hi.visible = !!found && !W.held && !W.heldB && !W.heldR;
  }
  function holdUpdate(f) {
    var T = W.T, h = W.held, it = h.it, ray = W.ray, pl = new T.Plane(new T.Vector3(0, 1, 0), -f.elev), pt = new T.Vector3();
    ray.setFromCamera({ x: 0, y: 0 }, W.cam);
    if (ray.ray.intersectPlane(pl, pt)) {
      var dx = pt.x - W.x, dz = pt.z - W.z, d = Math.hypot(dx, dz), m = REACH_F + 0.6;
      if (d > m) { pt.x = W.x + dx / d * m; pt.z = W.z + dz / d * m; }
      it.dx = pt.x - it.c[0]; it.dz = pt.z - it.c[1];
    }
    var rc = moved(it), why = G.PlanFit.whyNot(rc, f.fl, others(it), f.fl.zones, it.tall);
    it.outer.position.set(it.c[0] + it.dx, 0, it.c[1] + it.dz); it.outer.rotation.y = it.rot; it.outer.visible = true;
    var pos = W.ghost.geometry.attributes.position, y = f.elev + 0.03, i;
    for (i = 0; i < 4; i++) pos.setXYZ(i, rc[i][0], y, rc[i][1]);
    pos.needsUpdate = true; W.ghost.visible = true; W.ghost.material.color.setHex(why ? 0xef4444 : 0x22c55e);
    W.hi.visible = false;
    if (why && W.lastWhy !== why) { W.lastWhy = why; }
    if (!why) W.lastWhy = '';
  }
  function drawMap(f) {
    var c = W.map, g = c.getContext('2d'), Wd = c.width, i;
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    f.fl.walls.forEach(function (w) { [w.a, w.b].forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }); });
    if (x1 <= x0) return;
    var sc = (Wd - 24) / Math.max(x1 - x0, z1 - z0, 1), ox = 12 + ((Wd - 24) - (x1 - x0) * sc) / 2, oz = 12 + ((Wd - 24) - (z1 - z0) * sc) / 2;
    function X(x) { return ox + (x - x0) * sc; } function Z(z) { return oz + (z - z0) * sc; }
    g.clearRect(0, 0, Wd, Wd);
    g.lineCap = 'butt';
    f.fl.walls.forEach(function (w) {
      g.strokeStyle = w.k === 'int' ? '#94a3b8' : '#475569'; g.lineWidth = Math.max(2, (w.t || 0.15) * sc);
      g.beginPath(); g.moveTo(X(w.a[0]), Z(w.a[1])); g.lineTo(X(w.b[0]), Z(w.b[1])); g.stroke();
      var dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz) || 1;
      (w.ops || []).forEach(function (o) {
        var a = o.o - o.w / 2, b = o.o + o.w / 2;
        g.strokeStyle = o.k === 'win' ? '#7dd3fc' : '#fb923c'; g.lineWidth = Math.max(3, (w.t || 0.15) * sc * 0.8);
        g.beginPath(); g.moveTo(X(w.a[0] + dx / L * a), Z(w.a[1] + dz / L * a)); g.lineTo(X(w.a[0] + dx / L * b), Z(w.a[1] + dz / L * b)); g.stroke();
      });
    });
    W.ctx.furn.forEach(function (it) {
      if (it.fi !== f.i || it.hide) return;
      g.fillStyle = (W.held && W.held.it === it) ? 'rgba(34,197,94,.7)' : 'rgba(79,107,237,.45)';
      g.beginPath(); it.rect.forEach(function (p, k) { if (k) g.lineTo(X(p[0]), Z(p[1])); else g.moveTo(X(p[0]), Z(p[1])); }); g.closePath(); g.fill();
    });
    if (W.B && W.B.fi === W.fi) W.B.items.forEach(function (b) {
      g.fillStyle = 'rgba(249,115,22,.55)';
      g.beginPath(); blockRect(b, b.x).forEach(function (p, k) { if (k) g.lineTo(X(p[0]), Z(p[1])); else g.moveTo(X(p[0]), Z(p[1])); }); g.closePath(); g.fill();
    });
    // игрок: стрелка по направлению взгляда
    var px = X(W.x), pz = Z(W.z), fxv = -Math.sin(W.yaw), fzv = -Math.cos(W.yaw);
    g.fillStyle = '#ef4444'; g.beginPath();
    g.moveTo(px + fxv * 11, pz + fzv * 11); g.lineTo(px - fxv * 6 - fzv * 6, pz - fzv * 6 + fxv * 6); g.lineTo(px - fxv * 6 + fzv * 6, pz - fzv * 6 - fxv * 6); g.closePath(); g.fill();
  }
  function resize(w, h) { if (!W) return; W.cam.aspect = w / h; W.cam.updateProjectionMatrix(); }

  // ── оборудование котельной на стене ────────────────────────────────
  // Раскладку считает boiler_wall.js, тот же файл, по которому смета берёт длину подводок от котла к узлу и к бойлеру.
  // Здесь оборудование стоит у самой длинной стены зоны «Котельная» в натуральную величину и передвигается вдоль стены:
  // сдвиги уходят в калькулятор (app.setBoilerWallOvr), смета пересчитывается. Модели - условные тела по габаритам; настоящие
  // модели общего вида (room_3d.js) в этот вид пока не встроены.
  function hostApp() {
    try { if (window.parent && window.parent !== window && window.parent.app) return window.parent.app; } catch (e) { }
    try { if (window.opener && !window.opener.closed && window.opener.app) return window.opener.app; } catch (e) { }
    return null;
  }
  function clone(o) { return o ? JSON.parse(JSON.stringify(o)) : o; }
  function curCtx(ovr) { return Object.assign({}, W.B.ctx, { ovr: ovr === undefined ? W.B.ovr : ovr }); }
  function fm(mm) { return String(Math.round(mm / 10) / 100).replace('.', ',') + ' м'; }

  function initBoiler() {
    var BW = window.boilerWall, app = hostApp();
    if (!BW || !app || !app.boilerWallCtx) return;
    var ctx = app.boilerWallCtx(); if (!ctx) return;
    var fi = -1, zone = null;
    W.ctx.floors.forEach(function (f, k) { if (zone) return; (f.fl.zones || []).forEach(function (z) { if (!zone && z.type === 'boiler' && z.pts.length > 2) { zone = z; fi = k; } }); });
    if (!zone) return;
    // стена для оборудования: самая длинная, но лучше без дверей и ворот (за ними оборудование перекрыло бы проход)
    var fwalls = W.ctx.floors[fi].fl.walls || [];
    function hasDoor(e) {
      return fwalls.some(function (w) {
        var dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz) || 1, wu = [dx / L, dz / L];
        return (w.ops || []).some(function (o) {
          if (o.k === 'win') return false;
          var c = [w.a[0] + wu[0] * o.o, w.a[1] + wu[1] * o.o], s = (c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1], d = Math.abs((c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]);
          return s > -o.w / 2 && s < e.l + o.w / 2 && d < (w.t || 0.15) / 2 + 0.3;
        });
      });
    }
    var eds = G.PlanFit.edgesOf(zone.pts).edges.slice().sort(function (a, b) { return b.l - a.l; });
    var ed = eds.filter(function (e) { return !hasDoor(e); })[0] || eds[0];
    if (!ed) return;
    var grp = new W.T.Group();
    W.B = { app: app, ctx: ctx, zone: zone, fi: fi, a: ed.a, u: ed.u, n: ed.n, L: ed.l * 1000, items: [], mesh: {}, ovr: clone(ctx.ovr) || {}, grp: grp, th: Math.atan2(ed.n[0], ed.n[1]) };
    W.S.scene.add(grp); W.extras.push(grp);
    // условные коробки котла и бака из plan_3d: здесь вместо них настоящая раскладка
    W.stubs = []; W.S.scene.traverse(function (o) { if (o.userData && o.userData.boilerStub && o.visible) { o.visible = false; W.stubs.push(o); } });
    layoutBlocks();
    var need = BW.plan(curCtx()).W;
    if (need > W.B.L + 1) W.boilerNote = 'Оборудование занимает ' + fm(need) + ', а стена котельной ' + fm(W.B.L) + ': не помещается';
  }
  function blockRect(b, x) {
    var B = W.B, u = B.u, n = B.n, y = (b.y || 0) / 1000, p0 = [B.a[0] + u[0] * x / 1000 + n[0] * y, B.a[1] + u[1] * x / 1000 + n[1] * y], p1 = [p0[0] + u[0] * b.w / 1000, p0[1] + u[1] * b.w / 1000], d = b.d / 1000;
    return [p0, p1, [p1[0] + n[0] * d, p1[1] + n[1] * d], [p0[0] + n[0] * d, p0[1] + n[1] * d]];
  }
  var BCOL = { gas: 0xf1f4f8, el: 0xe9eef5, hydro: 0xa8b3c2, boiler: 0xf7f9fb };
  function makeBlock(b) {
    var T = W.T, g = new T.Group(), mat, mesh, ed;
    if (b.kind === 'tank' || b.kind === 'boiler') {
      mat = new T.MeshStandardMaterial({ color: b.kind === 'tank' ? (b.id === 'tankH' ? 0xd9534f : 0x4a7fd0) : BCOL.boiler, roughness: 0.45, metalness: 0.15 });
      mesh = new T.Mesh(new T.CylinderGeometry(b.w / 2000, b.w / 2000, b.h / 1000, 32), mat);
    } else {
      mat = new T.MeshStandardMaterial({ color: BCOL[b.kind] || 0xe8edf3, roughness: 0.4, metalness: 0.2 });
      mesh = new T.Mesh(new T.BoxGeometry(b.w / 1000, b.h / 1000, b.d / 1000), mat);
    }
    mesh.castShadow = true; g.add(mesh);
    ed = new T.LineSegments(new T.EdgesGeometry(mesh.geometry), new T.LineBasicMaterial({ color: 0x8fa3bf, transparent: true, opacity: 0.8 })); g.add(ed);
    if (b.kind === 'gas' || b.kind === 'el') {   // панель управления на лицевой стороне
      var pn = new T.Mesh(new T.BoxGeometry(b.w / 1000 * 0.5, 0.09, 0.012), new T.MeshStandardMaterial({ color: 0x2f6fed, roughness: 0.3 }));
      pn.position.set(0, b.h / 2000 - 0.12, b.d / 2000 + 0.006); g.add(pn);
    }
    if (b.kind === 'boiler') {
      var cp = new T.Mesh(new T.CylinderGeometry(b.w / 2000 + 0.004, b.w / 2000 + 0.004, 0.03, 32), new T.MeshStandardMaterial({ color: 0x2f6fed, roughness: 0.4 }));
      cp.position.y = b.h / 2000; g.add(cp);
    }
    g.rotation.y = W.B.th;
    g.userData.plain = g.children.slice();      // условное тело: убирается, когда загрузится настоящая модель
    attachModel(b, g);
    return g;
  }

  // ── настоящие 3D-модели оборудования (те же GLB, что в общем виде котельной, room_3d.js). Ключ расшифровки только у тарифа «Профи»;
  //    нет ключа, сети или кадра сметы - остаются условные тела. Размеры и проверка пересечений от этого не меняются.
  var MODEL_STUB = /^(труба|лежак|транзит|подающая труба|медная труба|выпуск)/;
  function hostWin() {
    try { if (window.parent && window.parent !== window && window.parent.Room3D && window.parent.RoomView) return window.parent; } catch (e) { }
    try { if (window.opener && !window.opener.closed && window.opener.Room3D && window.opener.RoomView) return window.opener; } catch (e) { }
    return window.Room3D && window.RoomView ? window : null;
  }
  function layerFor(b, ls) {
    var pick = function (kind, fid) { return ls.filter(function (l) { return l.kind === kind && (fid == null || l.fid === fid); }); };
    var r;
    if (b.kind === 'gas' || b.kind === 'el') r = pick('boiler')[b.i || 0];
    else if (b.kind === 'hydro') r = pick('hydro', 'h0')[0];
    else if (b.id === 'tankH') r = pick('dhw', 'exh')[0];
    else if (b.id === 'tankD') r = pick('dhw', 'exw')[0];
    else if (b.id === 'indirect') r = pick('dhw', 'w0')[0];
    return r || null;
  }
  function modelLayers(H, tries, cb) {
    var ls = null;
    try { ls = H.RoomView.wallLayers(W.B && W.B.app); } catch (e) { }
    if (ls) return cb(ls);
    if (tries <= 0 || !W) return cb(null);
    setTimeout(function () { modelLayers(H, tries - 1, cb); }, 1500);   // кадр сметы собирается не сразу
  }
  function attachModel(b, g) {
    var H = hostWin();
    if (!H || !G.plan3dGltf) return;
    var gltf = G.plan3dGltf;
    modelLayers(H, 12, function (ls) {
      var Ly = ls && layerFor(b, ls);
      if (!Ly || !W || !W.B || !g.parent) return;
      Promise.all([gltf(), H.Room3D.glbBytes(Ly.kind, Ly.key)]).then(function (r) {
        r[0].parse(r[1], '', function (res) {
          if (!W || !W.B || !g.parent) return;
          var T = W.T, o = res.scene, box = new T.Box3();
          o.traverse(function (m) {
            if (!m.isMesh) return;
            if (/^(boiler|dhw)$/.test(Ly.kind) && MODEL_STUB.test(m.name.replace(/_\d+$/, ''))) { m.visible = false; return; }
            m.castShadow = true; m.receiveShadow = true;
          });
          o.updateMatrixWorld(true);
          o.traverse(function (m) { if (m.isMesh && m.visible) box.expandByObject(m); });
          if (box.isEmpty()) return;
          // модель стоит по центру места вдоль стены, низом на своей высоте, задом к стене (в кадре модели ось z от стены)
          var c = box.getCenter(new T.Vector3());
          o.position.set(-c.x, -b.h / 2000 - box.min.y, -b.d / 2000 - box.min.z);
          (g.userData.plain || []).forEach(function (m) { g.remove(m); });
          g.add(o); g.userData.model = true;
        }, function (e) { console.warn('[plan_walk] модель не разобралась:', Ly.kind + '_' + Ly.key, e && e.message || e); });
      }).catch(function (e) { console.warn('[plan_walk] модель недоступна, условное тело:', Ly.kind + '_' + Ly.key, e && e.message || e); });
    });
  }
  function placeMesh(m, b, x) {
    var B = W.B, f = W.ctx.floors[B.fi], c = [B.a[0] + B.u[0] * (x + b.w / 2) / 1000 + B.n[0] * (b.d / 2 + (b.y || 0)) / 1000, B.a[1] + B.u[1] * (x + b.w / 2) / 1000 + B.n[1] * (b.d / 2 + (b.y || 0)) / 1000];
    m.position.set(c[0], f.elev + (b.z + b.h / 2) / 1000, c[1]);
  }
  function layoutBlocks() {
    var B = W.B, BW = window.boilerWall;
    B.items = BW.items(curCtx());
    var seen = {};
    B.items.forEach(function (b) {
      var m = B.mesh[b.id]; seen[b.id] = 1;
      if (!m) { m = B.mesh[b.id] = makeBlock(b); B.grp.add(m); }
      m.userData.blk = b; placeMesh(m, b, b.x);
    });
    Object.keys(B.mesh).forEach(function (id) { if (!seen[id]) { B.grp.remove(B.mesh[id]); delete B.mesh[id]; } });
  }
  function pipeInfo() {
    var BW = window.boilerWall, sp = BW.spans(curCtx()), ts = BW.tankSpan(curCtx()), t = [];
    if (sp.length) {
      var ex = BW.extras ? BW.extras(curCtx()) : [], tot = sp.map(function (v, i) { var e = ex[Math.min(i, ex.length - 1)] || { dy: 0, dz: 0 }; return v + e.dy + e.dz; });
      t.push('котёл - узел ' + fm(Math.max.apply(null, tot)));
    }
    if (ts != null) t.push('котёл - бойлер ' + fm(ts));
    return t;
  }
  function grabBlock(b) {
    W.heldB = { it: b, prevX: b.x, x: b.x, y: b.y || 0, z: b.z, bad: '' };
    W.hi.visible = false; toast('Взято: ' + b.name + '. Ведите вдоль стены, клик - поставить, правая кнопка - вернуть', false);
  }
  function holdBlock(f) {
    var T = W.T, B = W.B, h = W.heldB, it = h.it, BW = window.boilerWall, ray = W.ray, pl = new T.Plane(new T.Vector3(0, 1, 0), -f.elev), pt = new T.Vector3();
    ray.setFromCamera({ x: 0, y: 0 }, W.cam);
    if (ray.ray.intersectPlane(pl, pt)) {
      var s = ((pt.x - B.a[0]) * B.u[0] + (pt.z - B.a[1]) * B.u[1]) * 1000 - it.w / 2;
      h.x = Math.max(0, Math.min(Math.max(0, B.L - it.w), Math.round(s / 10) * 10));
    }
    var cur = Object.assign({}, it, { x: h.x, y: h.y, z: h.z }), list = B.items.map(function (q) { return q.id === it.id ? cur : q; }), bad = BW.overlaps(list, 30)[0], other = null;
    if (bad) { var oid = bad.a === it.id ? bad.b : (bad.b === it.id ? bad.a : null); if (oid) other = B.items.filter(function (q) { return q.id === oid; })[0]; }
    h.bad = bad && other ? 'пересекается с «' + other.name + '»' : '';
    if (!h.bad && !blockInRoom(cur)) h.bad = 'выходит за стены котельной';
    placeMesh(B.mesh[it.id], cur, h.x);
    var rc = blockRect(cur, h.x), pos = W.ghost.geometry.attributes.position, y = f.elev + 0.03, i;
    for (i = 0; i < 4; i++) pos.setXYZ(i, rc[i][0], y, rc[i][1]);
    pos.needsUpdate = true; W.ghost.visible = true; W.ghost.material.color.setHex(h.bad ? 0xef4444 : 0x22c55e);
    W.hi.visible = false;
  }
  /** Глубина (мм от стены) и высота (мм) удерживаемого прибора. Напольные по высоте не двигаются; предел глубины 600 мм, высоты - потолок. */
  function tuneBlock(dDepth, dLift) {
    var h = W.heldB; if (!h) return;
    var it = h.it, hmax = Math.max(it.z0 || 0, 2300 - it.h);
    h.y = Math.max(0, Math.min(600, (h.y || 0) + dDepth));
    if (dLift) {
      if (!it.hang) { toast('Напольный прибор по высоте не двигается', false); return; }
      h.z = Math.max(150, Math.min(hmax, (h.z || it.z) + dLift));
    }
    toast('От стены ' + Math.round(h.y) + ' мм, низ на высоте ' + Math.round(h.z) + ' мм', false);
  }
  /** Все углы основания внутри контура котельной (PlanFit.inPoly), с запасом 3 см от стен не проверяется: стены пересекает только глубина. */
  function blockInRoom(b) {
    var B = W.B, P = B.zone.pts;
    var rc = blockRect(b, b.x), cx = (rc[0][0] + rc[2][0]) / 2, cz = (rc[0][1] + rc[2][1]) / 2;
    return rc.every(function (p) {      // углы чуть внутрь: при глубине 0 основание лежит ровно на стене
      var d = Math.hypot(cx - p[0], cz - p[1]) || 1;
      return G.PlanFit.inPoly([p[0] + (cx - p[0]) / d * 0.02, p[1] + (cz - p[1]) / d * 0.02], P);
    });
  }
  function placeBlock() {
    var h = W.heldB, B = W.B; if (!h) return;
    if (h.bad) { toast('Сюда нельзя: ' + h.bad, true); return; }
    var it = h.it, dx = Math.round(h.x - it.base), o = clone(B.ovr) || {}, prev = clone(B.ovr);
    if (it.key === 'boilers') { o.boilers = o.boilers || []; o.boilers[it.i] = dx; } else o[it.key] = dx;
    o.dy = o.dy || {}; o.dz = o.dz || {};
    o.dy[it.id] = Math.round(h.y || 0) || 0; o.dz[it.id] = it.hang ? Math.round(h.z - it.z0) : 0;
    if (!o.dy[it.id]) delete o.dy[it.id];
    if (!o.dz[it.id]) delete o.dz[it.id];
    W.undo.push({ ovr: prev || null });
    setBoilerOvr(o, 'Поставлено: ' + it.name);
  }
  function cancelBlock() {
    var h = W.heldB; if (!h) return;
    placeMesh(W.B.mesh[h.it.id], h.it, h.prevX); W.heldB = null; W.ghost.visible = false;
  }
  /** Записать сдвиги в калькулятор, пересчитать смету и обновить вид; msg - первая часть сообщения. */
  function setBoilerOvr(ovr, msg) {
    var B = W.B, BW = window.boilerWall, before = pipeInfo();
    var nz = function (q) { return !!q && Object.keys(q).some(function (k) { return !!q[k]; }); };
    var any = ovr && (ovr.hydro || ovr.tankH || ovr.tankD || ovr.indirect || (ovr.boilers || []).some(Boolean) || nz(ovr.dy) || nz(ovr.dz));
    ovr = any ? clone(ovr) : null;
    if (ovr) {
      var ts = BW.tankSpan(curCtx(ovr)); if (ts != null) ovr.tankSpanMm = Math.round(ts);
      var te = BW.tankExtra && BW.tankExtra(curCtx(ovr));
      if (te) ovr.tankExtraMm = Math.round(te); else delete ovr.tankExtraMm;
    }
    B.ovr = ovr || {};
    try { B.app.setBoilerWallOvr(ovr); } catch (e) { console.warn('[plan_walk] пересчёт сметы:', e); toast('Смета не пересчиталась: ' + (e && e.message || e), true); }
    layoutBlocks(); W.heldB = null; W.ghost.visible = false;
    var after = pipeInfo();
    toast(msg + (after.length ? '. Смета пересчитана: ' + after.join(', ') + (before.join() !== after.join() ? ' (было: ' + before.join(', ') + ')' : '') : '. Смета пересчитана'), false);
  }

  // ── выход ───────────────────────────────────────────────────────────
  function exit(silent) {
    if (!W) return;
    var w = W, S = w.S, L = w.l;
    W = null;
    if (w.held) { w.held.it.dx = w.held.prev.dx; w.held.it.dz = w.held.prev.dz; w.held.it.rot = w.held.prev.rot; applyItemTo(w.held.it); }
    clearTimeout(w.saveT); clearTimeout(w.toastT);
    if (document.pointerLockElement === w.el) { try { document.exitPointerLock(); } catch (e) { } }
    document.removeEventListener('keydown', L.kd, true); document.removeEventListener('keyup', L.ku, true); window.removeEventListener('blur', L.blur);
    document.removeEventListener('mousemove', L.mm); w.el.removeEventListener('pointerdown', L.pd); window.removeEventListener('pointermove', L.pm); window.removeEventListener('pointerup', L.pu);
    w.el.removeEventListener('wheel', L.wheel); w.el.removeEventListener('contextmenu', L.ctx);
    document.removeEventListener('pointerlockchange', L.plc); document.removeEventListener('pointerlockerror', L.ple);
    w.extras.forEach(function (o) { S.scene.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    w.ctx.doors.forEach(function (d) { d.target = 0; d.open = 0; d.piv.rotation.y = d.rotY; });
    if (w.hud.parentNode) w.hud.parentNode.removeChild(w.hud);
    w.box.classList.remove('p3w-on');
    if (w.panel) w.panel.style.display = '';
    w.sprites.forEach(function (o) { o.visible = true; });
    (w.stubs || []).forEach(function (o) { o.visible = true; });
    S.scene.background = null; S.walk = null; S.ctl.enabled = true;
    if (!silent) { try { w.ctx.S.r.setSize(w.box.clientWidth, w.box.clientHeight); } catch (e) { } }
    try { var b = document.getElementById('p3d_cutbtn'); if (b && !b.classList.contains('on')) b.click(); } catch (e) { }
  }
  function applyItemTo(it) { it.rect = it.hide ? it.rect0 : G.PlanFit.moveRect(it.rect0, it.dx, it.dz, it.rot); it.outer.position.set(it.c[0] + it.dx, 0, it.c[1] + it.dz); it.outer.rotation.y = it.rot; it.outer.visible = !it.hide; }

  G.PlanWalk = { start: start, exit: exit, active: function () { return !!W; }, state: function () { return W; } };
})(window);
