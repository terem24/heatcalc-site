/* boiler_wall.js — раскладка оборудования котельной по стене, в миллиметрах.
 *
 * Зачем отдельным файлом. По этой раскладке живут ДВА потребителя, и они на
 * разных страницах: лист «Компоновка котельной» рисует её вектором
 * (project_layout.js на project.html), а смета берёт из неё длину котлового
 * контура для расчёта потерь и вердикта по напору (app.js на index.html).
 * app.js на страницу листов не грузится, поэтому «позвать функцию соседа»
 * нельзя ни в одну сторону — а держать две копии одних и тех же чисел уже
 * оборачивалось тихими расхождениями (порог диаметра врезки баков считался в
 * трёх местах и в двух отстал). Поэтому раскладка вынесена сюда, и оба
 * подключают этот файл.
 *
 * Помещение условное: реальных размеров котельной калькулятор не знает. Стена
 * набирается по составу оборудования с зазорами, глубина принята 2000 мм —
 * на листе про это есть примечание.
 *
 * Глобал: window.boilerWall = { C, plan, spans, boilerSpan }
 */
(function () {
  'use strict';

  // Габариты и зазоры. Сняты с листа ТМ-4 проекта-образца 2025-191.
  var C = {
    gap: 150,        // зазор между блоками оборудования
    boilerW: 440,    // газовый котёл: ширина и высота корпуса
    boilerH: 750,
    boilerD: 350,
    elW: 420,        // электрический котёл
    elH: 640,
    elD: 300,
    boilerGap: 60,   // между котлами каскада
    hydroW: 120,     // узел гидроразделения
    hydroPad: 30,
    loopStep: 90,    // шаг отводов гребёнки
    loopPad: 140,
    depth: 2000      // условная глубина помещения
  };

  /**
   * Раскладка стены слева направо: расширительный бак отопления, зона котлов с
   * гребёнкой, узел гидроразделения, бак ГВС, бойлер. Возвращает координаты
   * блоков и общую ширину стены W — всё в миллиметрах от левого края.
   *
   * ctx: { gasCount, elCount, boilerW?, boilerH?, elW?, elH?, hydro,
   *        tankH?: {d}, tankD?: {d}, indirect?: {d}, loops: [] }
   */
  function plan(ctx) {
    ctx = ctx || {};
    var bW = ctx.boilerW || C.boilerW, bH = ctx.boilerH || C.boilerH;
    var eW = ctx.elW || C.elW, eH = ctx.elH || C.elH;
    var gasCount = ctx.gasCount || 0, elCount = ctx.elCount || 0;
    var nLoops = (ctx.loops || []).length;

    var x = C.gap, blocks = {};
    if (ctx.tankH) {
      blocks.tankH = { x: x, w: ctx.tankH.d };
      x += ctx.tankH.d + C.gap;
    }
    // Зона отводов лежит под котлами; её ширина — большее из двух: сколько
    // нужно гребёнке под контуры и сколько занимают сами котлы.
    var bw = gasCount * bW + elCount * eW + (gasCount + elCount - 1) * C.boilerGap;
    var zoneW = Math.max((nLoops - 1) * C.loopStep + C.loopPad, bw);
    blocks.zone = { x: x, w: zoneW };
    // Котлы стоят по центру зоны.
    var bx = x + (zoneW - bw) / 2;
    blocks.boilers = [];
    for (var g = 0; g < gasCount; g++) {
      blocks.boilers.push({ x: bx, w: bW, h: bH, gas: true });
      bx += bW + C.boilerGap;
    }
    for (var e = 0; e < elCount; e++) {
      blocks.boilers.push({ x: bx, w: eW, h: eH, gas: false });
      bx += eW + C.boilerGap;
    }
    x += zoneW;
    if (ctx.hydro) { blocks.hydro = { x: x + C.hydroPad, w: C.hydroW }; x += C.hydroPad + C.hydroW + C.hydroPad; }
    if (ctx.tankD) {
      blocks.tankD = { x: x + C.gap / 2, w: ctx.tankD.d };
      x += ctx.tankD.d + C.gap;
    }
    if (ctx.indirect) {
      blocks.indirect = { x: x + C.gap / 2, w: ctx.indirect.d };
      x += ctx.indirect.d + C.gap;
    }
    // Положение, которое монтажник задал в режиме «Прогулка» (plan_walk.js): сдвиги блоков от расчётного места, мм.
    // Сдвиги, а не абсолютные координаты: расчётное место зависит от состава (баки, число котлов), а сдвиг остаётся смыслом «ближе или дальше».
    var o = ctx.ovr;
    if (o && typeof o === 'object') {
      (blocks.boilers || []).forEach(function (b, i) { b.x += +((o.boilers || [])[i]) || 0; });
      ['hydro', 'tankH', 'tankD', 'indirect'].forEach(function (k) { if (blocks[k]) blocks[k].x += +o[k] || 0; });
    }
    blocks.W = x + C.gap;
    return blocks;
  }

  // Габариты баков и бойлера по объёму: одни и те же числа для сметы, листа компоновки и режима «Прогулка».
  function tankSize(vol) {
    if (!vol) return null;
    if (vol <= 12) return { d: 280, h: 330 };
    if (vol <= 18) return { d: 280, h: 425 };
    if (vol <= 24) return { d: 320, h: 455 };
    if (vol <= 35) return { d: 365, h: 480 };
    if (vol <= 50) return { d: 410, h: 550 };
    if (vol <= 80) return { d: 480, h: 640 };
    return { d: 500, h: 780 };
  }
  function boilerTankSize(vol, wall) {
    if (wall) return { d: 500, h: 900, wall: true };
    if (!vol || vol <= 160) return { d: 530, h: 1200 };
    if (vol <= 200) return { d: 584, h: 1300 };
    if (vol <= 300) return { d: 640, h: 1700 };
    return { d: 700, h: 1900 };
  }
  function elWhSize(vol) {
    var h = !vol || vol <= 30 ? 515 : vol <= 50 ? 675 : vol <= 80 ? 1000 : 1210;
    return { d: 425, h: h, wall: true, z: 900, el: true };
  }

  /**
   * Список блоков стены с габаритами для 3D: { id, kind, name, x, base, w, d, z, h, key, i }.
   * x - с учётом сдвигов ctx.ovr, base - расчётное место (без них). Глубина d - от стены в помещение, z - низ над полом, мм.
   */
  function items(ctx) {
    var B = plan(ctx), B0 = plan(Object.assign({}, ctx, { ovr: null })), out = [];
    var bW = ctx.boilerW || C.boilerW, eW = ctx.elW || C.elW;
    (B.boilers || []).forEach(function (b, i) {
      var gas = b.gas;
      out.push({ id: 'boiler' + i, key: 'boilers', i: i, kind: gas ? 'gas' : 'el', name: gas ? 'Газовый котёл' : 'Электрический котёл', x: b.x, base: B0.boilers[i].x, w: b.w, d: gas ? (ctx.boilerD || C.boilerD) : (ctx.elD || C.elD), z: 1350, h: b.h });
    });
    if (B.hydro) out.push({ id: 'hydro', key: 'hydro', kind: 'hydro', name: 'Гидравлический разделитель', x: B.hydro.x, base: B0.hydro.x, w: B.hydro.w, d: 120, z: 900, h: 800 });
    if (B.tankH) out.push({ id: 'tankH', key: 'tankH', kind: 'tank', name: 'Расширительный бак отопления', x: B.tankH.x, base: B0.tankH.x, w: B.tankH.w, d: B.tankH.w, z: 900, h: (ctx.tankH && ctx.tankH.h) || 400 });
    if (B.tankD) out.push({ id: 'tankD', key: 'tankD', kind: 'tank', name: 'Расширительный бак ГВС', x: B.tankD.x, base: B0.tankD.x, w: B.tankD.w, d: B.tankD.w, z: 900, h: (ctx.tankD && ctx.tankD.h) || 400 });
    if (B.indirect) {
      var ind = ctx.indirect || {};
      out.push({ id: 'indirect', key: 'indirect', kind: 'boiler', name: ind.el ? 'Электрический водонагреватель' : 'Бойлер косвенного нагрева', x: B.indirect.x, base: B0.indirect.x, w: B.indirect.w, d: B.indirect.w, z: ind.z || 0, h: ind.h || 1200 });
    }
    // Глубина (отступ от стены) и подъём настенных приборов - из режима «Прогулка»: ovr.dy[id], ovr.dz[id], мм.
    var oo = (ctx.ovr && typeof ctx.ovr === 'object') ? ctx.ovr : {};
    out.forEach(function (it) {
      it.z0 = it.z; it.hang = it.z > 0;
      it.y = Math.max(0, +(oo.dy || {})[it.id] || 0);
      it.lift = it.hang ? (+(oo.dz || {})[it.id] || 0) : 0;
      it.z += it.lift;
    });
    return out;
  }

  /** Пересечения блоков вдоль стены (зазор между корпусами не меньше gap мм): список { a, b } по id. Пусто - раскладка допустима. */
  function overlaps(list, gap) {
    var g = gap == null ? 30 : gap, out = [], i, j;
    for (i = 0; i < list.length; i++) for (j = i + 1; j < list.length; j++) {
      var a = list[i], b = list[j];
      // выше или ниже друг друга не пересекаются: настенный бак над напольным бойлером и так далее
      if (a.z >= b.z + b.h || b.z >= a.z + a.h) continue;
      // дальше или ближе к стене (глубина): один отодвинули от стены за другого - не пересекаются
      if ((a.y || 0) >= (b.y || 0) + b.d + g || (b.y || 0) >= (a.y || 0) + a.d + g) continue;
      if (a.x < b.x + b.w + g && b.x < a.x + a.w + g) out.push({ a: a.id, b: b.id });
    }
    return out;
  }

  /** Расстояние от оси ближайшего котла до оси бойлера, мм; без бойлера или котлов - null. */
  function tankSpan(ctx) {
    var B = plan(ctx);
    if (!B.indirect || !B.boilers || !B.boilers.length) return null;
    var tx = B.indirect.x + B.indirect.w / 2, best = null;
    B.boilers.forEach(function (b) { var d = Math.abs(tx - (b.x + b.w / 2)); if (best == null || d < best) best = d; });
    return best;
  }

  /**
   * Горизонтальные пролёты от КАЖДОГО котла до узла гидроразделения, мм, в том
   * же порядке, что и blocks.boilers. Смета набирает трубу по каждому котлу
   * отдельно: в каскаде ближний к узлу короче дальнего. Если узла нет, пролётов
   * тоже нет — котёл работает на систему напрямую.
   */
  function spans(ctx) {
    var B = plan(ctx);
    if (!B.hydro || !B.boilers || !B.boilers.length) return [];
    var hx = B.hydro.x + B.hydro.w / 2;
    return B.boilers.map(function (b) { return Math.abs(hx - (b.x + b.w / 2)); });
  }

  /** Худший пролёт каскада: вердикт по напору считается по дальнему котлу. */
  function boilerSpan(ctx) {
    var a = spans(ctx);
    return a.length ? Math.max.apply(null, a) : 0;
  }

  /**
   * Добавка к трубе от котлов из-за глубины и высоты, мм: по одной на котёл, порядок как в spans.
   * dy - на сколько котёл и узел разошлись по глубине (труба идёт в обе стороны), dz - на сколько вертикальный
   * спуск стал длиннее (короче, если отрицательно) против расчётной раскладки, где всё висит на своих высотах.
   */
  function extras(ctx) {
    var it = items(ctx), h = it.filter(function (q) { return q.id === 'hydro'; })[0];
    if (!h) return [];
    return it.filter(function (q) { return q.id.indexOf('boiler') === 0 && q.kind !== 'boiler'; }).map(function (b) {
      return { dy: Math.abs((b.y || 0) - (h.y || 0)), dz: Math.abs(b.z - h.z) - Math.abs(b.z0 - h.z0) };
    });
  }
  /** То же для пары ближайший котёл - бойлер (общая сумма dy + dz, мм); без бойлера или котлов - null. */
  function tankExtra(ctx) {
    var it = items(ctx), t = it.filter(function (q) { return q.id === 'indirect'; })[0];
    var bs = it.filter(function (q) { return q.id.indexOf('boiler') === 0 && q.kind !== 'boiler'; });
    if (!t || !bs.length) return null;
    var tx = t.x + t.w / 2, best = null, bd = 1e18;
    bs.forEach(function (b) { var d = Math.abs(tx - (b.x + b.w / 2)); if (d < bd) { bd = d; best = b; } });
    return Math.abs((best.y || 0) - (t.y || 0)) + (Math.abs(best.z - t.z) - Math.abs(best.z0 - t.z0));
  }

  window.boilerWall = { extras: extras, tankExtra: tankExtra, C: C, plan: plan, spans: spans, boilerSpan: boilerSpan, items: items, overlaps: overlaps, tankSpan: tankSpan, tankSize: tankSize, boilerTankSize: boilerTankSize, elWhSize: elWhSize };
})();
