/** Контуры на фотографии чертежа по подписям комнат и протяжённым линиям. */
(function () {
  function localInk(canvas) {
    var k = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
    var sample = document.createElement('canvas');
    sample.width = Math.round(canvas.width * k);
    sample.height = Math.round(canvas.height * k);
    var w = sample.width, h = sample.height;
    var ctx = sample.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, w, h);
    var rgba = ctx.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h);
    for (var i = 0; i < gray.length; i++) gray[i] = Math.max(0, (244 - rgba[i * 4]) / 244);
    return { k: k, w: w, h: h, gray: gray };
  }

  function lineInk(raster, vertical, long, cross) {
    var x = vertical ? cross : long, y = vertical ? long : cross;
    if (x < 0 || y < 0 || x >= raster.w || y >= raster.h) return 0;
    return raster.gray[y * raster.w + x];
  }

  /** Кандидаты по обе стороны от подписи. Наклон ищем отдельно для каждой линии:
   * перспектива фотографии меняет наклон даже параллельных стен. */
  function edgesNear(raster, seed, vertical, span, breadth) {
    var long = vertical ? seed.y : seed.x, cross = vertical ? seed.x : seed.y;
    var length = vertical ? raster.h : raster.w, width = vertical ? raster.w : raster.h;
    var lo = Math.max(1, Math.floor(long - span)), hi = Math.min(length - 1, Math.ceil(long + span));
    var a = Math.max(1, Math.floor(cross - breadth)), b = Math.min(width - 1, Math.ceil(cross + breadth));
    var candidates = [];
    for (var pos = a; pos < b; pos++) {
      if (Math.abs(pos - cross) < 11) continue;
      var best = null;
      for (var tilt = -0.13; tilt <= 0.131; tilt += 0.013) {
        var local = 0, run = 0, longest = 0;
        var centralSpan = Math.min(span * 0.48, 80);
        for (var p = lo; p <= hi; p += 2) {
          var q = Math.round(pos + tilt * (p - long));
          var ink = Math.max(lineInk(raster, vertical, p, q), lineInk(raster, vertical, p, q - 1) * 0.75,
            lineInk(raster, vertical, p, q + 1) * 0.75);
          if (ink > 0.20) {
            run += 2;
            if (Math.abs(p - long) < centralSpan) local += ink;
          } else {
            run = Math.max(0, run - 3);
          }
          longest = Math.max(run, longest);
        }
        var score = local / centralSpan + Math.min(longest, 130) / 160;
        if (!best || score > best.score) best = { pos: pos, tilt: tilt, score: score };
      }
      if (best.score >= 0.24) candidates.push(best);
    }
    candidates.sort(function (a, b) { return b.score - a.score; });
    function select(side) {
      var selected = [];
      for (var candidate of candidates) {
        if ((candidate.pos - cross) * side <= 0 || selected.some(function (e) { return Math.abs(e.pos - candidate.pos) < 5; })) continue;
        let integral = new Float32Array(hi - lo + 2);
        for (var i = lo; i <= hi; i++) {
          var z = Math.round(candidate.pos + candidate.tilt * (i - long));
          var support = Math.max(lineInk(raster, vertical, i, z), lineInk(raster, vertical, i, z - 1) * 0.8,
            lineInk(raster, vertical, i, z + 1) * 0.8);
          integral[i - lo + 1] = integral[i - lo] + Math.min(1, support * 2);
        }
        candidate.cover = function (from, to) {
          var first = Math.max(lo, Math.floor(from)), last = Math.min(hi, Math.ceil(to));
          if (last <= first) return 0;
          return (integral[last - lo + 1] - integral[first - lo]) / (last - first + 1);
        };
        selected.push(candidate);
        if (selected.length >= 12) break;
      }
      return selected;
    }
    return [select(-1), select(1)];
  }

  function intersection(vertical, horizontal, seed) {
    var x = (vertical.pos + vertical.tilt * (horizontal.pos - seed.y - horizontal.tilt * seed.x)) /
      (1 - vertical.tilt * horizontal.tilt);
    return [x, horizontal.pos + horizontal.tilt * (x - seed.x)];
  }

  function contains(points, seed) {
    return points.every(function (p, i) {
      var q = points[(i + 1) % points.length];
      return (q[0] - p[0]) * (seed.y - p[1]) - (q[1] - p[1]) * (seed.x - p[0]) > 0;
    });
  }

  function square(points) {
    return points.reduce(function (a, p, i) {
      var q = points[(i + 1) % points.length];
      return a + p[0] * q[1] - p[1] * q[0];
    }, 0) / 2;
  }

  function shapeScore(sections, area, target) {
    var required = sections.map(function (s) { return s[0].cover(s[1], s[2]); });
    var minimum = Math.min.apply(null, required);
    var mean = required.reduce(function (s, n) { return s + n; }, 0) / required.length;
    if (minimum < 0.12 || mean < 0.30) return -Infinity;
    return mean + minimum * 0.2 - Math.abs(Math.log(area / target)) * 0.8;
  }

  function encloses(points, seed) {
    var inside = false;
    for (var i = 0, j = points.length - 1; i < points.length; j = i++) {
      var p = points[i], q = points[j];
      if ((p[1] > seed.y) !== (q[1] > seed.y) &&
          seed.x < p[0] + (q[0] - p[0]) * (seed.y - p[1]) / (q[1] - p[1])) inside = !inside;
    }
    return inside;
  }

  /** Ступени дают серию параллельных штрихов с одинаковым шагом.
   * Ищем нижнюю кромку марша, чтобы не принять промежуточную ступень за границу холла. */
  function belowStairFlight(raster, a, b, ppm) {
    var width = b[0] - a[0];
    if (width < ppm * 0.85 || width > ppm * 3.5) return false;
    var rows = [], peak = null, start = Math.floor(-ppm * 1.85), end = Math.ceil(ppm * 0.62);
    for (var dy = start; dy <= end; dy++) {
      var ink = 0, count = 0;
      for (var x = Math.ceil(a[0] + width * 0.13); x < b[0] - width * 0.13; x++) {
        var y = Math.round(a[1] + (b[1] - a[1]) * (x - a[0]) / width + dy);
        ink += lineInk(raster, false, x, y);
        count++;
      }
      var coverage = ink / count;
      if (coverage >= 0.24) {
        if (!peak || coverage > peak.coverage) peak = { dy: dy, coverage: coverage };
      } else if (peak) {
        rows.push(peak.dy); peak = null;
      }
    }
    if (peak) rows.push(peak.dy);
    var last = rows.findLastIndex(function (d) { return d <= ppm * 0.10; });
    if (last < 3 || rows[last] < -ppm * 0.24 || (rows[last + 1] || Infinity) < ppm * 0.48) return false;
    var gaps = rows.slice(last - 3, last).map(function (d, i) { return rows[last - 2 + i] - d; });
    var mean = (gaps[0] + gaps[1] + gaps[2]) / 3;
    return mean >= ppm * 0.16 && mean <= ppm * 0.36 &&
      gaps.every(function (d) { return Math.abs(d - mean) <= mean * 0.26; });
  }

  /** Ступень комнаты на плане оформлена двумя участками одной боковой границы.
   * Для каждого из шести рёбер по-прежнему требуется линия на снимке. */
  function steppedCandidates(raster, rectangles, x, y, seed, others, ppm, target) {
    var steps = [], min = ppm * 0.40;
    var circulation = /^(?:холл|коридор|площадка)(?:\s|$)/i.test(seed.label.name), stairEdges = new Map();
    for (var rect of rectangles) {
      var e = rect.edges;
      for (var split of y[0].concat(y[1])) {
        if (split.pos - e.top.pos < min || e.bottom.pos - split.pos < min) continue;
        for (var side of ['left', 'right']) for (var variant of ['upper', 'lower']) {
          for (var alt of x[side === 'left' ? 0 : 1]) {
            if (Math.abs(alt.pos - e[side].pos) < min) continue;
            var upperLeft = side === 'left' && variant === 'upper' ? alt : e.left;
            var lowerLeft = side === 'left' && variant === 'lower' ? alt : e.left;
            var upperRight = side === 'right' && variant === 'upper' ? alt : e.right;
            var lowerRight = side === 'right' && variant === 'lower' ? alt : e.right;
            var p0 = intersection(upperLeft, e.top, seed), p1 = intersection(upperRight, e.top, seed);
            var p2 = intersection(lowerRight, e.bottom, seed), p3 = intersection(lowerLeft, e.bottom, seed);
            var lu = intersection(upperLeft, split, seed), ll = intersection(lowerLeft, split, seed);
            var ru = intersection(upperRight, split, seed), rl = intersection(lowerRight, split, seed);
            var pts = side === 'left' ? [p0, p1, p2, p3, ll, lu] : [p0, p1, ru, rl, p2, p3];
            var area = square(pts), ratio = area / target;
            if (ratio < 0.76 || ratio > 1.28 || !encloses(pts, seed) ||
                others.some(function (other) { return encloses(pts, other); })) continue;
            var sections = [[e.top, p0[0], p1[0]], [e.bottom, p3[0], p2[0]]];
            if (side === 'left') {
              sections.push([upperLeft, p0[1], lu[1]], [lowerLeft, ll[1], p3[1]], [e.right, p1[1], p2[1]],
                [split, Math.min(lu[0], ll[0]), Math.max(lu[0], ll[0])]);
            } else {
              sections.push([upperRight, p1[1], ru[1]], [lowerRight, rl[1], p2[1]], [e.left, p0[1], p3[1]],
                [split, Math.min(ru[0], rl[0]), Math.max(ru[0], rl[0])]);
            }
            var landing = false;
            if (circulation) {
              var key = [p0[0], p0[1], p1[0], p1[1]].map(Math.round).join(',');
              if (!stairEdges.has(key)) stairEdges.set(key, belowStairFlight(raster, p0, p1, ppm));
              landing = stairEdges.get(key);
            }
            var score = shapeScore(sections, area, target) - 0.075 + (landing ? 0.30 : 0);
            if (score === -Infinity) continue;
            var upperWidth = ru[0] - lu[0], lowerWidth = rl[0] - ll[0];
            // У длинного узкого подхода граница с холлом проходит по створу уступа,
            // где начинается широкий проход. Сохраняем обе линии для проверки площади.
            var hall = landing && lowerWidth - upperWidth >= min && split.pos - e.top.pos >= ppm
              ? [ll, rl, p2, p3] : null;
            steps.push({ pts: pts, score: score, area: area, boxes: [
              [upperLeft.pos, e.top.pos, upperRight.pos, split.pos],
              [lowerLeft.pos, split.pos, lowerRight.pos, e.bottom.pos]
            ], landing: landing, hall: hall && encloses(hall, seed) ? hall : null });
          }
        }
      }
    }
    return steps;
  }

  function roomCandidates(raster, seed, others, ppm) {
    var width = Math.sqrt(seed.label.m2) * ppm;
    var x = edgesNear(raster, seed, true, width * 1.65, width * 1.65);
    var y = edgesNear(raster, seed, false, width * 1.65, width * 1.65);
    var results = [], target = width * width;
    for (var left of x[0]) for (var right of x[1]) {
      if (right.pos - left.pos < ppm * 0.65) continue;
      for (var top of y[0]) for (var bottom of y[1]) {
        if (bottom.pos - top.pos < ppm * 0.65) continue;
        var rough = (right.pos - left.pos) * (bottom.pos - top.pos);
        if (rough < target * 0.65 || rough > target * 1.42) continue;
        var pts = [intersection(left, top, seed), intersection(right, top, seed),
          intersection(right, bottom, seed), intersection(left, bottom, seed)];
        var area = square(pts), ratio = area / target;
        if (ratio < 0.70 || ratio > 1.35 || others.some(function (other) { return contains(pts, other); })) continue;
        var sections = [[left, pts[0][1], pts[3][1]], [right, pts[1][1], pts[2][1]],
          [top, pts[0][0], pts[1][0]], [bottom, pts[3][0], pts[2][0]]];
        var score = shapeScore(sections, area, target);
        if (score > -Infinity) results.push({ pts: pts, score: score, area: area,
          edges: { left: left, right: right, top: top, bottom: bottom },
          boxes: [[left.pos, top.pos, right.pos, bottom.pos]] });
      }
    }
    results.sort(function (a, b) { return b.score - a.score; });
    var rectangles = results.slice(0, 40);
    var steps = steppedCandidates(raster, rectangles, x, y, seed, others, ppm, target);
    steps.sort(function (a, b) { return b.score - a.score; });
    return rectangles.concat(steps.slice(0, 30));
  }

  function overlap(a, b) {
    var intersectionArea = 0;
    for (var u of a.boxes) for (var v of b.boxes) {
      var x = Math.min(u[2], v[2]) - Math.max(u[0], v[0]);
      var y = Math.min(u[3], v[3]) - Math.max(u[1], v[1]);
      if (x > 0 && y > 0) intersectionArea += x * y;
    }
    return intersectionArea / Math.min(a.area, b.area);
  }

  function selectRooms(candidates) {
    var byConstraint = candidates.slice().sort(function (a, b) { return a.options.length - b.options.length; });
    var states = [{ score: 0, rooms: [] }];
    for (var item of byConstraint) {
      var next = [];
      for (var state of states) for (var option of item.options) {
        var largestOverlap = state.rooms.reduce(function (m, room) { return Math.max(m, overlap(room.shape, option)); }, 0);
        if (largestOverlap > 0.18) continue;
        next.push({ score: state.score + option.score - largestOverlap * 2,
          rooms: state.rooms.concat({ label: item.label, shape: option }) });
      }
      next.sort(function (a, b) { return b.score - a.score; });
      states = next.slice(0, 70);
      if (!states.length) return null;
    }
    return states[0];
  }

  function trimStairApproach(shape, label, ppm) {
    if (!shape.hall) return shape;
    var expected = label.m2 * ppm * ppm, hallArea = square(shape.hall);
    var originalError = (shape.area - expected) / expected;
    var hallError = Math.abs(hallArea / expected - 1);
    if (originalError <= 0.10 || hallError >= originalError || hallError > 0.25) return shape;
    // Уступ подтверждён линиями чертежа. Площадь остаётся независимой проверкой,
    // контур не растягиваем до числа из подписи.
    return Object.assign({}, shape, { pts: shape.hall, area: hallArea });
  }

  function read(canvas, labels, ppm) {
    if (labels.length < 3 || labels.length > 35 || !(ppm > 0)) return null;
    var raster = localInk(canvas);
    var seeds = labels.map(function (l) { return { label: l, x: l.x * raster.k, y: l.y * raster.k }; });
    // Цепочки размеров фотографий измеряются по расстоянию между надписями.
    // Допускаем небольшой общий сдвиг масштаба, одинаковый для всех помещений.
    var calibrated = ppm * 0.93, candidates = seeds.map(function (seed) {
      return { label: seed.label, options: roomCandidates(raster, seed, seeds.filter(function (q) { return q !== seed; }),
        calibrated * raster.k) };
    });
    var result = selectRooms(candidates);
    if (!result) return null;
    var areaScale = function (room) { return Math.sqrt(room.shape.area / room.label.m2) / raster.k; };
    var scales = result.rooms.filter(function (room) { return !room.shape.landing; }).map(areaScale)
      .sort(function (a, b) { return a - b; });
    if (scales.length < 3) return null;
    var verified = scales[Math.floor(scales.length / 2)];
    result.rooms.forEach(function (room) {
      room.shape = trimStairApproach(room.shape, room.label, verified * raster.k);
    });
    if (verified / ppm < 0.80 || verified / ppm > 1.20 ||
        result.rooms.some(function (r) {
          return Math.abs(Math.pow(areaScale(r) / verified, 2) - 1) > (r.shape.landing ? 0.30 : 0.10);
        })) return null;
    return { photo: true, ppm: verified, rooms: labels.map(function (label) {
      var chosen = result.rooms.find(function (room) { return room.label === label; });
      return {
        label: label, landing: !!chosen.shape.landing,
        exterior: /^(?:открытая\s+)?(?:терраса|крыльцо)(?:\s|$)/iu.test(label.name),
        pts: chosen.shape.pts.map(function (p) { return [p[0] / raster.k, p[1] / raster.k]; })
      };
    }) };
  }

  window.PlanPhotoRooms = { read: read };
})();
