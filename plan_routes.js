/**
 * plan_routes.js - проверка трасс труб на плане этажа (чистая геометрия, без three.js и DOM).
 * Режим «Прогулка» (plan_walk.js) показывает найденное предупреждением: трассу не блокирует, решает монтажник.
 *
 * Что ищем:
 *  - труба пересекает стену не в проёме: нужна гильза или другой путь (wall);
 *  - труба лежит поперёк дверного проёма: о неё спотыкаются, переход делают под порогом (door);
 *  - трубы разных систем пересекаются в плане: в одном месте им нужно разойтись по высоте (cross).
 *
 * Данные: walls - стены этажа в метрах { a, b, t, ops:[{k, o, w}] } (o - центр проёма от a вдоль стены, м; w - ширина);
 * sets - [{ name, level, pts:[[x,y]...] }] трассы в метрах. Перевод из пикселей плана делает вызывающий.
 * Запуск стенда: node bench/routes.js
 */
(function (G) {
  'use strict';

  var EPS = 1e-9;
  var PASS = 0.10;           // не считаем пересечением касание у самого конца трассы (коллектор у стены), м

  function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
  function cross(a, b) { return a[0] * b[1] - a[1] * b[0]; }

  /** Пересечение отрезков p-p2 и q-q2: { t, u, pt } (t и u - доли вдоль первого и второго) или null. */
  function segX(p, p2, q, q2) {
    var r = sub(p2, p), s = sub(q2, q), d = cross(r, s);
    if (Math.abs(d) < EPS) return null;                       // параллельны
    var qp = sub(q, p), t = cross(qp, s) / d, u = cross(qp, r) / d;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t: t, u: u, pt: [p[0] + r[0] * t, p[1] + r[1] * t] };
  }

  function polySegs(pts) {
    var out = [], i;
    for (i = 1; i < (pts || []).length; i++) if (pts[i] && pts[i - 1]) out.push([pts[i - 1], pts[i]]);
    return out;
  }

  /** Проём стены, в который попадает точка вдоль стены (м от начала a), или null. kinds - какие проёмы пропускают трубу. */
  function openingAt(w, s, kinds) {
    var ops = w.ops || [], i;
    for (i = 0; i < ops.length; i++) {
      var o = ops[i];
      if (kinds.indexOf(o.k) < 0) continue;
      if (Math.abs(s - o.o) <= o.w / 2 + 0.02) return o;
    }
    return null;
  }

  /**
   * Замечания по трассам одного этажа: [{ kind:'wall'|'door'|'cross', msg, pt:[x,y] (м), sys:[имена] }].
   * Одинаковые места (в пределах 15 см, та же система и тип) склеиваются в одно.
   */
  function check(fl) {
    var walls = fl.walls || [], sets = fl.sets || [], out = [], seen = [];
    function add(kind, pt, sys, msg) {
      var k = kind + '|' + sys.join('+'), i;
      for (i = 0; i < seen.length; i++) if (seen[i].k === k && Math.hypot(seen[i].pt[0] - pt[0], seen[i].pt[1] - pt[1]) < 0.15) return;
      seen.push({ k: k, pt: pt });
      out.push({ kind: kind, msg: msg, pt: pt, sys: sys });
    }
    sets.forEach(function (st) {
      polySegs(st.pts).forEach(function (sg) {
        var len = Math.hypot(sg[1][0] - sg[0][0], sg[1][1] - sg[0][1]);
        walls.forEach(function (w) {
          var x = segX(sg[0], sg[1], w.a, w.b);
          if (!x) return;
          // у самого конца трассы (прибор, коллектор у стены): не пересечение
          if (x.t * len < PASS || (1 - x.t) * len < PASS) return;
          var L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), s = x.u * L;
          var door = openingAt(w, s, ['door', 'gate']);
          if (door) {
            // труба поперёк проёма: идёт вдоль стены поперёк двери или просто пересекает порог
            add('door', x.pt, [st.name], st.name + ': труба пересекает дверной проём - переход делают под порогом или в гильзе');
            return;
          }
          add('wall', x.pt, [st.name], st.name + ': труба проходит сквозь стену без проёма - нужна гильза или другой путь');
        });
      });
    });
    // пересечения разных систем в плане (внутри одной системы петли друг друга не пересекают по построению)
    var i, j;
    for (i = 0; i < sets.length; i++) for (j = i + 1; j < sets.length; j++) {
      if (sets[i].name === sets[j].name) continue;
      var A = polySegs(sets[i].pts), B = polySegs(sets[j].pts);
      A.forEach(function (sa) {
        B.forEach(function (sb) {
          var x = segX(sa[0], sa[1], sb[0], sb[1]);
          if (x) add('cross', x.pt, [sets[i].name, sets[j].name], sets[i].name + ' и ' + sets[j].name + ' пересекаются в плане - нужно развести по высоте');
        });
      });
    }
    return out;
  }

  G.PlanRoutes = { check: check, segX: segX };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.PlanRoutes;
})(typeof window !== 'undefined' ? window : globalThis);
