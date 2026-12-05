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
  function start() {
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
    // старт: самая большая комната первого этажа, лучше всего - гостиная
    var f0 = ctx.floors[0];
    setFloor(0, true);
    S.walk = { cam: cam, tick: tick, resize: resize, exit: exit };
    teleportTo(bestRoom(f0.fl), true);
    toast('Кликните по виду, чтобы управлять мышью', false);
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
      '<div class="p3w-help"><span class="x" data-hmin>_</span><b>Прогулка</b><div class="body">WASD или стрелки: идти, Shift: бежать<br>Мышь: смотреть<br><b>E</b>: открыть дверь или окно<br><b>Клик</b> или <b>F</b>: взять и поставить мебель<br><b>R</b> или колесо: повернуть, <b>Del</b>: убрать<br><b>Z</b>: отменить, правая кнопка: вернуть на место<br><b>Esc</b>: выйти</div></div>' +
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
  var GAME = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, ShiftLeft: 1, ShiftRight: 1, KeyE: 1, KeyF: 1, KeyR: 1, KeyZ: 1, Delete: 1, Backspace: 1, KeyX: 1, Space: 1 };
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
    L.wheel = function (e) { if (!W) return; e.preventDefault(); if (W.held) rotateHeld(e.deltaY > 0 ? Math.PI / 12 : -Math.PI / 12); };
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

  function useAny() { if (W.held) return placeHeld(); if (W.hov && W.hov.door) return useDoor(); useItem(); }
  function useDoor() {
    var d = W.hov && W.hov.door; if (!d) return;
    if (d.target) d.target = 0;
    else {
      var w = d.w, n = [-d.uy, d.ux], s = ((W.x - w.a[0]) * n[0] + (W.z - w.a[1]) * n[1]) >= 0 ? 1 : -1;
      d.target = s * d.maxA;
    }
  }
  function useItem() {
    if (W.held) return placeHeld();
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
  function cancelHeld() {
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
    if (W.held) { cancelHeld(); return; }
    var u = W.undo.pop(); if (!u) { toast('Отменять нечего', false); return; }
    u.it.dx = u.p.dx; u.it.dz = u.p.dz; u.it.rot = u.p.rot; u.it.hide = !!u.p.hide; applyItem(u.it); saveFurn(); toast('Отменено', false);
  }
  function resetFurn() {
    var n = 0;
    W.ctx.furn.forEach(function (it) { if (it.dx || it.dz || it.rot || it.hide) { n++; it.dx = it.dz = it.rot = 0; it.hide = false; applyItem(it); } });
    W.held = null; W.ghost.visible = false; W.undo = []; saveFurn(); toast(n ? 'Мебель возвращена на места' : 'Вся мебель на местах', false);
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
    }
    W.x = p[0]; W.z = p[1];
  }
  function hover(f) {
    var T = W.T, ray = W.ray, roots = [], hit, o, found = null;
    ray.setFromCamera({ x: 0, y: 0 }, W.cam);
    W.ctx.doors.forEach(function (d) { if (Math.abs(d.y0 - f.elev) < 1e-6) roots.push(d.piv); });
    W.ctx.furn.forEach(function (it) { if (it.fi === f.i && !it.hide && !(W.held && W.held.it === it)) roots.push(it.outer); });
    var wallsGrp = f.g.children[0]; if (wallsGrp) roots.push(wallsGrp);
    var hits = ray.intersectObjects(roots, true);
    for (var i = 0; i < hits.length && !found; i++) {
      hit = hits[i]; o = hit.object;
      if (o.isLineSegments) continue;
      while (o) {
        if (o.userData && o.userData.door) { if (hit.distance <= REACH_D) found = { door: o.userData.door, obj: o }; break; }
        if (o.userData && o.userData.furn) { if (hit.distance <= REACH_F) found = { item: o.userData.furn, obj: o }; break; }
        o = o.parent;
      }
      if (!found) break;   // первой оказалась стена или другой предмет: сквозь неё не достать
    }
    W.hov = found;
    var txt = '';
    if (W.held) txt = 'Клик: поставить   R: повернуть   правая кнопка: вернуть';
    else if (found && found.door) txt = 'E или клик: ' + (found.door.target ? 'закрыть ' : 'открыть ') + (found.door.kind === 'win' ? 'окно' : 'дверь');
    else if (found && found.item) txt = 'Клик или F: взять - ' + itemName(found.item) + '   Del: убрать';
    W.tip.style.display = txt ? 'block' : 'none'; W.tip.textContent = txt;
    W.cross.classList.toggle('on', !!found || !!W.held);
    W.hi.visible = !!found && !W.held;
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
    // игрок: стрелка по направлению взгляда
    var px = X(W.x), pz = Z(W.z), fxv = -Math.sin(W.yaw), fzv = -Math.cos(W.yaw);
    g.fillStyle = '#ef4444'; g.beginPath();
    g.moveTo(px + fxv * 11, pz + fzv * 11); g.lineTo(px - fxv * 6 - fzv * 6, pz - fzv * 6 + fxv * 6); g.lineTo(px - fxv * 6 + fzv * 6, pz - fzv * 6 - fxv * 6); g.closePath(); g.fill();
  }
  function resize(w, h) { if (!W) return; W.cam.aspect = w / h; W.cam.updateProjectionMatrix(); }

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
    S.scene.background = null; S.walk = null; S.ctl.enabled = true;
    if (!silent) { try { w.ctx.S.r.setSize(w.box.clientWidth, w.box.clientHeight); } catch (e) { } }
    try { var b = document.getElementById('p3d_cutbtn'); if (b && !b.classList.contains('on')) b.click(); } catch (e) { }
  }
  function applyItemTo(it) { it.rect = it.hide ? it.rect0 : G.PlanFit.moveRect(it.rect0, it.dx, it.dz, it.rot); it.outer.position.set(it.c[0] + it.dx, 0, it.c[1] + it.dz); it.outer.rotation.y = it.rot; it.outer.visible = !it.hide; }

  G.PlanWalk = { start: start, exit: exit, active: function () { return !!W; }, state: function () { return W; } };
})(window);
