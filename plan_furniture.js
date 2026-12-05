/**
 * plan_furniture.js — поиск мебели на растровой подложке плана без ИИ.
 *
 * Чистая геометрия без DOM (работает в браузере: window.PlanFurn, и в Node: bench/furniture_detect.js).
 * Мебель на планах рисуют тонкими тёмными контурами внутри комнат; стены залиты цветом, размеры и подписи —
 * мелкий текст. Берём тёмные пиксели внутри комнат, склеиваем близкие линии (стул у стола), выбрасываем текст,
 * размерные линии, лестницы, кружки площадей и красные отметки (ТВ), остальное меряем и называем по размерам.
 *
 * Правило: ничего не выдумывать. Нет уверенности в типе - kind 'block' (нейтральный объём тех же габаритов),
 * но габариты и место всегда с плана. Каждый предмет: src 'plan', conf 0..1.
 *
 * Вход: img = { data: RGBA|RGB-байты, W, H, ch: 3|4 }, ppm - пикселей подложки на метр,
 *       rooms = [{ pts:[[x,y]..], seed?:[x,y] }] в пикселях подложки (без rooms - вся картинка).
 * Выход: [{ kind, x, y, w, d, ang, conf, src:'plan', n? }] — центр в пикселях, w вдоль ang (градусы), d поперёк, метры.
 */
(function (root) {
  'use strict';

  function inPoly(x, y, P) {
    var inn = false, a, b;
    for (a = 0, b = P.length - 1; a < P.length; b = a++)
      if ((P[a][1] > y) !== (P[b][1] > y) && x < (P[b][0] - P[a][0]) * (y - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) inn = !inn;
    return inn;
  }

  /** Метки пикселей: 1 - тёмный нейтральный (линия мебели), 2 - цвет стены (заливка), 3 - красное/цветное. */
  function classify(img) {
    var W = img.W, H = img.H, ch = img.ch || 4, d = img.data, N = W * H, cls = new Uint8Array(N), soft = new Uint8Array(N), i, p, r, g, b, mx, mn, lum;
    for (i = 0, p = 0; i < N; i++, p += ch) {
      r = d[p]; g = d[p + 1]; b = d[p + 2]; mx = Math.max(r, g, b); mn = Math.min(r, g, b); lum = (r * 299 + g * 587 + b * 114) / 1000;
      if (lum < 200 && mx - mn < 40) soft[i] = 1;                                      // бледные края линий (для замкнутости контуров)
      if (mx - mn > 55 && r > g + 40 && r > b + 40) cls[i] = 3;                       // красный: отметки, знаки
      else if (lum < 150 && mx - mn < 26) cls[i] = 1;                                  // тёмный нейтральный: линия
      else if (lum > 60 && lum < 232 && mx - mn > 12 && mx - mn < 90) cls[i] = 2;   // серо-голубая заливка стен
    }
    cls.soft = soft;
    return cls;
  }

  function dilate(mask, W, H, r) {
    var out = new Uint8Array(W * H), x, y, dx, dy, nx, ny;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      for (dy = -r; dy <= r; dy++) for (dx = -r; dx <= r; dx++) {
        nx = x + dx; ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) out[ny * W + nx] = 1;
      }
    }
    return out;
  }

  /** Главные оси точек компоненты: центр, угол длинной оси, длина и ширина по осям (в пикселях). */
  function orient(pts) {
    var n = pts.length, cx = 0, cy = 0, i, sxx = 0, syy = 0, sxy = 0;
    for (i = 0; i < n; i++) { cx += pts[i][0]; cy += pts[i][1]; }
    cx /= n; cy /= n;
    for (i = 0; i < n; i++) { var dx = pts[i][0] - cx, dy = pts[i][1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    var best = null, k, deg;
    // прямоугольник наименьшей площади по углам через 5 градусов (повёрнутый стул под 45 градусов тоже ловится)
    for (deg = 0; deg < 90; deg += 5) {
      var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (k = 0; k < n; k++) { var u = pts[k][0] * c + pts[k][1] * s, v = -pts[k][0] * s + pts[k][1] * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      var A = (u1 - u0) * (v1 - v0);
      if (!best || A < best.A * 0.97) best = { a: a, A: A, u0: u0, u1: u1, v0: v0, v1: v1 };
    }
    var c2 = Math.cos(best.a), s2 = Math.sin(best.a), mu = (best.u0 + best.u1) / 2, mv = (best.v0 + best.v1) / 2;
    return { x: mu * c2 - mv * s2, y: mu * s2 + mv * c2, a: best.a, L: best.u1 - best.u0 + 1, S: best.v1 - best.v0 + 1 };
  }

  /** Тип по габаритам (м): L - длинная сторона, S - короткая; fill - доля заполнения прямоугольника тёмными пикселями. */
  function kindBySize(L, S, round, parts) {
    if (round && L >= 0.7) return L >= 1.6 && parts >= 3 ? 'dining' : 'roundtable';
    if (L >= 1.7 && L <= 2.6 && S >= 0.7 && S <= 1.2) return 'sofa';
    if (L >= 1.8 && L <= 2.3 && S >= 1.3 && S <= 2.2) return 'bed';
    if (parts >= 3 && L >= 1.5 && S >= 1.2) return 'dining';
    if (L >= 1.0 && L <= 1.9 && S >= 0.3 && S <= 0.75) return 'cabinet';
    if (L >= 1.2 && L <= 2.2 && S >= 0.6 && S <= 1.2) return 'table';
    if (L <= 0.75 && S <= 0.75) return 'chair';
    return 'block';
  }

  /** Склеенная группа (стол со стульями, диван со столиком): внутренности замкнутых контуров внутри рамки группы.
   *  Каждая достаточно крупная и компактная внутренность - отдельный предмет; габарит - внутренность плюс толщина контура. */
  function holesOf(it, soft, W, H, ppm) {
    var m = 3, bx0 = 1e9, bx1 = -1, by0 = 1e9, by1 = -1, kk;
    for (kk = 0; kk < it.pts.length; kk++) { var pp = it.pts[kk]; if (pp[0] < bx0) bx0 = pp[0]; if (pp[0] > bx1) bx1 = pp[0]; if (pp[1] < by0) by0 = pp[1]; if (pp[1] > by1) by1 = pp[1]; }
    var x0 = Math.max(0, bx0 - m), x1 = Math.min(W - 1, bx1 + m), y0 = Math.max(0, by0 - m), y1 = Math.min(H - 1, by1 + m);
    var w = x1 - x0 + 1, h = y1 - y0 + 1, mine = new Uint8Array(w * h), k, p;
    for (var ry = 0; ry < h; ry++) for (var rx = 0; rx < w; rx++) if (soft[(ry + y0) * W + rx + x0]) mine[ry * w + rx] = 1;
    var wall = dilate(mine, w, h, 1), lab = new Int32Array(w * h), q = new Int32Array(w * h), out = [], L = 0, s0, qh, qt;
    // внешняя область: заливка от рамки
    qh = 0; qt = 0;
    for (var xx = 0; xx < w; xx++) { [0, h - 1].forEach(function (yy) { var c = yy * w + xx; if (!wall[c] && !lab[c]) { lab[c] = -1; q[qt++] = c; } }); }
    for (var yy2 = 0; yy2 < h; yy2++) { [0, w - 1].forEach(function (xx2) { var c = yy2 * w + xx2; if (!wall[c] && !lab[c]) { lab[c] = -1; q[qt++] = c; } }); }
    function flood(val) {
      while (qh < qt) {
        var c = q[qh++], cx = c % w, cy = (c / w) | 0;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
          var nx = cx + dd[0], ny = cy + dd[1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
          var ni = ny * w + nx;
          if (!wall[ni] && !lab[ni]) { lab[ni] = val; q[qt++] = ni; }
        });
      }
    }
    flood(-1);
    for (s0 = 0; s0 < w * h; s0++) {
      if (wall[s0] || lab[s0]) continue;
      L++; qh = 0; qt = 0; lab[s0] = L; q[qt++] = s0;
      var pts = [];
      while (qh < qt) {
        var c = q[qh++], cx = c % w, cy = (c / w) | 0; pts.push([cx + x0, cy + y0]);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
          var nx = cx + dd[0], ny = cy + dd[1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
          var ni = ny * w + nx;
          if (!wall[ni] && !lab[ni]) { lab[ni] = L; q[qt++] = ni; }
        });
      }
      if (pts.length < 20) continue;
      var o = orient(pts), Lm = Math.max(o.L, o.S) / ppm, Sm = Math.min(o.L, o.S) / ppm;
      if (Sm < 0.3 || Lm > 2.4 || (Lm > 1.7 && Sm > 1.4)) continue;
      var solid = pts.length / (o.L * o.S);
      if (solid < 0.6) continue;
      out.push({ o: o, Lm: Lm, Sm: Sm, solid: solid, pts: pts });
    }
    return out;
  }

  function kindOf(Lm, Sm, round, fill) {
    if (round && Lm >= 0.75) return 'roundtable';
    if (Sm >= 0.38 && Lm <= 0.8) return 'chair';
    if (Lm >= 1.7 && Lm <= 2.7 && Sm >= 0.75 && Sm <= 1.2) return 'sofa';
    if (Lm >= 1.8 && Lm <= 2.4 && Sm >= 1.3 && Sm <= 2.2) return 'bed';
    if (Lm >= 1.0 && Lm <= 2.0 && Sm >= 0.4 && Sm < 0.75) return 'cabinet';
    if (Lm >= 1.1 && Lm <= 2.4 && Sm >= 0.6 && Sm <= 1.3) return 'table';
    return null;      // непонятная форма (лестница, шахта, штриховка): не выдумываем
  }

  function detect(img, ppm, rooms, opt) {
    opt = opt || {};
    var W = img.W, H = img.H, N = W * H, cls = classify(img), i, x, y;
    var inRoom = new Uint8Array(N);
    if (rooms && rooms.length) {
      rooms.forEach(function (rm) {
        var xs = rm.pts.map(function (p) { return p[0]; }), ys = rm.pts.map(function (p) { return p[1]; });
        var x0 = Math.max(0, Math.floor(Math.min.apply(null, xs))), x1 = Math.min(W - 1, Math.ceil(Math.max.apply(null, xs)));
        var y0 = Math.max(0, Math.floor(Math.min.apply(null, ys))), y1 = Math.min(H - 1, Math.ceil(Math.max.apply(null, ys)));
        for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) if (inPoly(x + 0.5, y + 0.5, rm.pts)) inRoom[y * W + x] = 1;
      });
    } else for (i = 0; i < N; i++) inRoom[i] = 1;
    var wallM = new Uint8Array(N);
    for (i = 0; i < N; i++) if (cls[i] === 2) wallM[i] = 1;
    var wallNear = dilate(wallM, W, H, Math.max(2, Math.round(0.08 * ppm)));
    var dark = new Uint8Array(N);
    for (i = 0; i < N; i++) if (cls[i] === 1 && inRoom[i] && !wallNear[i]) dark[i] = 1;
    var gl = dark;                       // стык линий контура; крупных склеек нет: стул и стол - разные предметы
    var lab = new Int32Array(N), comps = [], q = new Int32Array(N), L = 0, text = [];
    for (var s0 = 0; s0 < N; s0++) {
      if (!gl[s0] || lab[s0]) continue;
      L++; var qh = 0, qt = 0, pts = [], dk = 0;
      lab[s0] = L; q[qt++] = s0;
      while (qh < qt) {
        var c = q[qh++], cx = c % W, cy = (c / W) | 0;
        if (dark[c]) { pts.push([cx, cy]); dk++; }
        for (var d = 0; d < 8; d++) {
          var nx = cx + [1, -1, 0, 0, 1, 1, -1, -1][d], ny = cy + [0, 0, 1, -1, 1, -1, 1, -1][d];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var ni = ny * W + nx;
          if (gl[ni] && !lab[ni]) { lab[ni] = L; q[qt++] = ni; }
        }
      }
      if (pts.length < 6) continue;
      var o = orient(pts), Lm = Math.max(o.L, o.S) / ppm, Sm = Math.min(o.L, o.S) / ppm;
      if (Lm <= 0.36) { text.push({ x: o.x, y: o.y }); continue; }          // цифры и подписи
      if (Sm < 0.12) continue;                                                // одиночные линии, размерные цепи
      if (Lm > 4.2) continue;
      comps.push({ pts: pts, o: o, Lm: Lm, Sm: Sm, dk: dk });
    }
    var cand = [];
    comps.forEach(function (it) {
      var o = it.o, area = o.L * o.S, fill = it.dk / Math.max(1, area);
      var per = it.pts.length / (Math.PI * (o.L + o.S) / 2), round = it.Sm / it.Lm > 0.85 && fill < 0.45 && per > 0.75 && per < 1.2;
      // кружок площади комнаты: кольцо 0,5-0,95 м с цифрами внутри
      if (it.Lm < 1.1) {
        var inside = text.filter(function (t) { return Math.hypot(t.x - o.x, t.y - o.y) < o.L / 2; }).length;
        if (inside >= 2) return;
      }
      var kindWhole = kindOf(it.Lm, it.Sm, round, fill);
      if (!kindWhole && it.Lm >= 0.8 && it.Lm / it.Sm < 3 && fill <= 0.12) {      // склеенная группа: разбираем по внутренностям контуров
        var hs = holesOf(it, cls.soft, W, H, ppm);
        // внутренности вплотную друг к другу (зазор < 5 см) рядами - ступени лестницы, секции шкафа, плитка: не мебель по одиночке
        var near = 0;
        hs.forEach(function (a, ia) {
          if (hs.some(function (b, ib) {
            if (ia === ib) return false;
            var gap = Math.hypot(a.o.x - b.o.x, a.o.y - b.o.y) / ppm - (Math.max(a.Lm, a.Sm) + Math.max(b.Lm, b.Sm)) / 2;
            return gap < 0.05 && Math.abs(a.Lm - b.Lm) < 0.12 * a.Lm && Math.abs(a.Sm - b.Sm) < 0.12 * a.Sm;
          })) near++;
        });
        if (near >= 3) return;
        hs.forEach(function (a) {
          var e = 0.04 * ppm, w2 = Math.max(a.o.L, a.o.S) + 2 * e, d2 = Math.min(a.o.L, a.o.S) + 2 * e, an = a.o.a * 180 / Math.PI;
          if (a.o.S > a.o.L) an += 90;
          var Lm2 = w2 / ppm, Sm2 = d2 / ppm, circ = a.pts.length / (Math.PI / 4 * a.o.L * a.o.S);
          var rnd = Sm2 / Lm2 > 0.88 && circ > 0.6 && circ < 0.95 && a.solid < 0.86, kd = kindOf(Lm2, Sm2, rnd, 0.05);
          if (kd === 'roundtable' && Lm2 > 1.7) return;
          if (!kd) return;
          cand.push({ kind: kd, x: a.o.x, y: a.o.y, w: Lm2, d: Sm2, ang: ((an % 180) + 180) % 180, conf: 0.45, src: 'plan', group: true });
        });
        return;
      }
      if (it.Lm > 1.8 && fill > 0.10) return;      // штриховка, крест шахты, лестница: линий плотнее мебельного контура
      var kind = kindWhole;
      if (opt.debug) opt.debug.push({ x: Math.round(o.x), y: Math.round(o.y), L: +it.Lm.toFixed(2), S: +it.Sm.toFixed(2), fill: +fill.toFixed(3), round: round, kind: kind });
      if (!kind) return;
      var ang = o.a * 180 / Math.PI, w = o.L, dd = o.S;
      if (o.S > o.L) { w = o.S; dd = o.L; ang += 90; }
      ang = ((ang % 180) + 180) % 180;
      cand.push({ kind: kind, x: o.x, y: o.y, w: w / ppm, d: dd / ppm, ang: ang, conf: 0.5, src: 'plan', fill: Math.round(fill * 100) / 100, _r: [o.x - w / 2, o.y - dd / 2] });
    });
    // один предмет найден дважды (контур и внутренность): остаётся тот, что крупнее
    var out = cand.filter(function (a, ia) {
      return !cand.some(function (b, ib) {
        if (ia === ib) return false;
        if (Math.hypot(a.x - b.x, a.y - b.y) / ppm >= 0.3) return false;
        var A = a.w * a.d, B = b.w * b.d;
        return B > A * 1.02 || (Math.abs(B - A) <= A * 0.02 && ib < ia);
      });
    });
    // ряд одинаковых плотно стоящих квадратов - ступени лестницы или секции, не стулья
    out = out.filter(function (a, ia) {
      return !out.some(function (b, ib) {
        if (ia === ib || a.kind !== 'chair' || b.kind !== 'chair') return false;
        var gap = Math.hypot(a.x - b.x, a.y - b.y) / ppm - (a.w + b.w) / 2;
        return gap < 0.06 && Math.abs(a.w - b.w) < 0.15 * a.w;
      });
    });
    out.forEach(function (a) { delete a._r; });
    return refine(out, ppm, rooms);
  }

  /** Отбор по смыслу: одинокий «стул» без стола рядом - не мебель (прибор, узел); кружок площади у метки комнаты - не стол;
   *  шкаф - только у стены комнаты. Лучше пропустить, чем нарисовать то, чего на плане нет. */
  function refine(items, ppm, rooms) {
    var seeds = [], bound = [];
    (rooms || []).forEach(function (r) {
      if (r.seed) seeds.push(r.seed);
      for (var i = 0; i < r.pts.length; i++) bound.push([r.pts[i], r.pts[(i + 1) % r.pts.length]]);
    });
    function distSeg(p, a, b) {
      var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
      return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    }
    var big = items.filter(function (a) { return a.kind === 'table' || a.kind === 'roundtable' || a.kind === 'sofa' || a.kind === 'bed'; });
    return items.filter(function (a) {
      if (seeds.some(function (sd) { return Math.hypot(sd[0] - a.x, sd[1] - a.y) < 0.7 * ppm && Math.max(a.w, a.d) < 1.3; })) return false;
      if (a.kind === 'chair') return big.some(function (b) { return Math.hypot(b.x - a.x, b.y - a.y) / ppm < (Math.max(b.w, b.d) + 0.7) / 2 + 0.25; });
      if (a.kind === 'cabinet' && bound.length) return bound.some(function (e) { return distSeg([a.x, a.y], e[0], e[1]) / ppm < Math.min(a.w, a.d) / 2 + 0.35; });
      return true;
    });
  }


  // ─────────────────────────────────────────────────────────────────────────
  // Мебель по векторным линиям листа (АР из CAD). Значки — не заливка, а контуры:
  // стол — квадрат с крестом, стул — дуги, стеллаж — прямоугольник с диагоналями. Растр их
  // не читает, а в PDF они лежат линиями с координатами и толщиной слоя. Значок = связная
  // группа отрезков одной толщины; размер и поворот — по минимальному прямоугольнику.
  // Вход: segs [{ x0, y0, x1, y1, c (цвет '#rrggbb'), w (толщина), cv (кусок кривой) }] в пунктах
  // листа, ppm — пунктов в метре натуры. Выход — как у detect, но x, y в пунктах листа.
  // ─────────────────────────────────────────────────────────────────────────
  function colorOf(c) {
    var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(c || '');
    if (!m) return null;
    var r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
    return { l: (r + g + b) / 3, gray: Math.abs(r - g) <= 12 && Math.abs(g - b) <= 12 };
  }
  function orientF(pts) {
    var n = pts.length, best = null, deg, k;
    for (deg = 0; deg < 90; deg += 3) {
      var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (k = 0; k < n; k++) { var u = pts[k][0] * c + pts[k][1] * s, v = -pts[k][0] * s + pts[k][1] * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      var A = (u1 - u0) * (v1 - v0);
      if (!best || A < best.A * 0.97) best = { a: a, A: A, u0: u0, u1: u1, v0: v0, v1: v1 };
    }
    var c2 = Math.cos(best.a), s2 = Math.sin(best.a), mu = (best.u0 + best.u1) / 2, mv = (best.v0 + best.v1) / 2;
    return { x: mu * c2 - mv * s2, y: mu * s2 + mv * c2, a: best.a, L: best.u1 - best.u0, S: best.v1 - best.v0 };
  }
  function fromVector(segs, ppm, opt) {
    opt = opt || {};
    var i, j, s, out = [];
    // 1. штриховка стен: короткие серые штрихи самой тонкой толщины; по ней — рамка плана и «стена рядом»
    var CW = 4, wallCell = {}, coarse = {}, hw = [];
    segs.forEach(function (q) {
      var co = colorOf(q.c);
      if (!co || !co.gray || co.l < 60 || co.l > 215) return;
      if (Math.hypot(q.x1 - q.x0, q.y1 - q.y0) > 6) return;
      var mx = (q.x0 + q.x1) / 2, my = (q.y0 + q.y1) / 2, k = Math.floor(mx / CW) * 100000 + Math.floor(my / CW);
      wallCell[k] = (wallCell[k] || 0) + 1;
      var kc = Math.floor(mx / 20) * 100000 + Math.floor(my / 20);
      coarse[kc] = (coarse[kc] || 0) + 1;
      hw.push(q.w);
    });
    if (hw.length < 300) return null;          // штриховки стен нет — лист нарисован иначе, пусть читает растр
    hw.sort(function (a, b) { return a - b; });
    var wH = hw[Math.floor(hw.length / 2)] || 1;                   // толщина самого тонкого слоя (штриховка)
    // рамка плана: наибольшая связная область клеток 20 pt с ≥6 штрихами (зазоры окон до 60 pt не рвут её)
    var cells = Object.keys(coarse).filter(function (k) { return coarse[k] >= 6; }).map(function (k) { return [Math.floor(k / 100000), k % 100000]; });
    var set = {}, seen = {}, region = null;
    cells.forEach(function (c) { set[c[0] * 100000 + c[1]] = 1; });
    cells.forEach(function (c0) {
      var k0 = c0[0] * 100000 + c0[1];
      if (seen[k0]) return;
      var st = [c0], tot = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; seen[k0] = 1;
      while (st.length) {
        var c = st.pop(); tot += coarse[c[0] * 100000 + c[1]];
        x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]);
        for (var dx = -3; dx <= 3; dx++) for (var dy = -3; dy <= 3; dy++) {
          var k = (c[0] + dx) * 100000 + (c[1] + dy);
          if (set[k] && !seen[k]) { seen[k] = 1; st.push([c[0] + dx, c[1] + dy]); }
        }
      }
      if (!region || tot > region.tot) region = { tot: tot, x0: x0 * 20, y0: y0 * 20, x1: (x1 + 1) * 20, y1: (y1 + 1) * 20 };
    });
    if (!region) return null;
    function wallNear(x0, y0, x1, y1, pad) {
      for (var gx = Math.floor((x0 - pad) / CW); gx <= Math.floor((x1 + pad) / CW); gx++)
        for (var gy = Math.floor((y0 - pad) / CW); gy <= Math.floor((y1 + pad) / CW); gy++) if ((wallCell[gx * 100000 + gy] || 0) >= 2) return true;
      return false;
    }
    // 2. отрезки значков: тёмные, толщиной 2,5–4,5 тонких линий; слой A (≈4) — столы, стулья, секции, слой B (≈3) — ящики и приборы
    var cand = [];
    segs.forEach(function (q) {
      var co = colorOf(q.c);
      if (!co || !co.gray || co.l > 110) return;
      var r = q.w / wH;
      if (r < 2.5 || r > 4.5) return;
      var mx = (q.x0 + q.x1) / 2, my = (q.y0 + q.y1) / 2;
      if (mx < region.x0 || mx > region.x1 || my < region.y0 || my > region.y1) return;
      if (Math.hypot(q.x1 - q.x0, q.y1 - q.y0) > 4.5 * ppm) return;
      cand.push({ q: q, layer: r >= 3.5 ? 'A' : 'B' });
    });
    // 3. группы: концы отрезков ближе 0,6 pt — один значок
    var par = cand.map(function (_, k) { return k; });
    function find(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
    var grid = {}, T = 0.6;
    cand.forEach(function (c, k) {
      [[c.q.x0, c.q.y0], [c.q.x1, c.q.y1]].forEach(function (p) {
        var gx = Math.floor(p[0] / 1.2), gy = Math.floor(p[1] / 1.2);
        for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
          var arr = grid[(gx + dx) * 100000 + gy + dy];
          if (arr) arr.forEach(function (o) { if (c.layer === cand[o.k].layer && Math.hypot(o.p[0] - p[0], o.p[1] - p[1]) <= T) par[find(k)] = find(o.k); });
        }
        var kk = gx * 100000 + gy; (grid[kk] = grid[kk] || []).push({ k: k, p: p });
      });
    });
    var groups = {};
    cand.forEach(function (c, k) { var r = find(k); (groups[r] = groups[r] || []).push(c); });
    // 4. значок целиком: крест внутри контура стола и части стула (дуги, спинка) не касаются друг друга,
    //    поэтому группы сливаются ещё по рамкам: меньшая внутри большей — в неё; мелкие части с дугами
    //    рядом (≤4 см) — в один стул. Стол и подставленный стул вместе не сливаются: стул целиком внутри
    //    стола не лежит.
    var G = Object.keys(groups).map(function (key) {
      var g = groups[key], pts = [], ncv = 0;
      g.forEach(function (c) { pts.push([c.q.x0, c.q.y0], [c.q.x1, c.q.y1]); if (c.q.cv) ncv++; });
      return { pts: pts, n: g.length, ncv: ncv, layer: g[0].layer, bb: bbOf(pts) };
    });
    function bbOf(pts) {
      var b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      pts.forEach(function (p) { if (p[0] < b.x0) b.x0 = p[0]; if (p[0] > b.x1) b.x1 = p[0]; if (p[1] < b.y0) b.y0 = p[1]; if (p[1] > b.y1) b.y1 = p[1]; });
      return b;
    }
    var tol = 0.5, near = 0.04 * ppm, maxC = 4.0 * ppm, maxS = 2.8 * ppm;
    function inside(a, b) { return a.x0 >= b.x0 - tol && a.x1 <= b.x1 + tol && a.y0 >= b.y0 - tol && a.y1 <= b.y1 + tol; }
    function small(a) { return Math.max(a.bb.x1 - a.bb.x0, a.bb.y1 - a.bb.y0) <= 0.75 * ppm; }
    function tableish(a) { return a.ncv === 0 && Math.min(a.bb.x1 - a.bb.x0, a.bb.y1 - a.bb.y0) >= 0.55 * ppm; }
    var changed = true, guard = 0;
    while (changed && guard++ < 6) {
      changed = false;
      G.sort(function (a, b) { return (b.bb.x1 - b.bb.x0) * (b.bb.y1 - b.bb.y0) - (a.bb.x1 - a.bb.x0) * (a.bb.y1 - a.bb.y0); });
      for (i = 0; i < G.length; i++) for (j = i + 1; j < G.length; j++) {
        var A = G[i], B = G[j], hit = false;
        if (A.layer !== B.layer) continue;
        var wA = A.bb.x1 - A.bb.x0, hA = A.bb.y1 - A.bb.y0;
        if (inside(B.bb, A.bb) && wA <= maxC && hA <= maxC && Math.min(wA, hA) <= maxS) hit = true;
        else if (small(A) && small(B) && (A.ncv > 0 || B.ncv > 0) && !tableish(A) && !tableish(B) &&
          A.bb.x0 - near <= B.bb.x1 && B.bb.x0 - near <= A.bb.x1 && A.bb.y0 - near <= B.bb.y1 && B.bb.y0 - near <= A.bb.y1) hit = true;
        if (hit) {
          A.pts = A.pts.concat(B.pts); A.n += B.n; A.ncv += B.ncv; A.bb = bbOf(A.pts);
          G.splice(j, 1); j--; changed = true;
        }
      }
    }
    G.forEach(function (g) {
      var pts = g.pts, ncv = g.ncv, n = g.n, layer = g.layer;
      var o = orientF(pts), Lm = Math.max(o.L, o.S) / ppm, Sm = Math.min(o.L, o.S) / ppm;
      var bx0 = g.bb.x0, bx1 = g.bb.x1, by0 = g.bb.y0, by1 = g.bb.y1;
      var wall = wallNear(bx0, by0, bx1, by1, 0.1 * ppm);
      if (n < 3) return;
      var kind = null;
      if (opt.debug) opt.debug.push({ layer: layer, n: n, ncv: ncv, Lm: +Lm.toFixed(2), Sm: +Sm.toFixed(2), wall: wall, x: Math.round(o.x), y: Math.round(o.y) });
      if (layer === 'A') {
        if (ncv >= 2 && (!wall || Lm <= 0.65) && Lm >= 0.3 && Lm <= 0.7 && Sm >= 0.3) kind = 'chair';
        else if (ncv >= 8 && n >= 8 && Math.abs(Lm - Sm) < 0.15 * Lm && Lm >= 0.8 && Lm <= 1.8) kind = 'roundtable';
        else if (ncv === 0 && n >= 4 && Sm >= 0.5 && Lm <= 2.8) kind = 'table';              // квадрат с крестом, письменный стол — контур
        else if (ncv === 0 && n >= 6 && Sm >= 0.3 && Sm < 0.75 && Lm >= 0.8 && Lm <= 4.0) kind = 'cabinet';   // секция с диагоналями
        else if (ncv >= 1 && wall && Sm >= 0.5 && Sm <= 0.75 && Lm >= 1.2 && Lm <= 4.0) kind = 'cabinet';     // кухонный ряд: мойка, плита
      } else if (ncv === 0 && n >= 4 && Sm >= 0.3 && Lm >= 0.5 && Lm <= 4.0 && Sm / Lm < 0.8) kind = 'cabinet';   // ящик, стеллаж, стойка
      if (!kind) return;
      var w = Math.max(o.L, o.S) / ppm, d = Math.min(o.L, o.S) / ppm, ang = o.a * 180 / Math.PI;
      if (o.S > o.L) ang += 90;
      out.push({ kind: kind, x: o.x, y: o.y, w: w, d: d, ang: ((ang % 180) + 180) % 180, conf: 0.8, src: 'plan', vec: true });
    });
    return refine(out, ppm, null);
  }

  var api = { detect: detect, classify: classify, holesOf: holesOf, orient: orient, fromVector: fromVector };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlanFurn = api;
})(typeof window !== 'undefined' ? window : this);
