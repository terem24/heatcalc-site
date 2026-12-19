/** Экспликация без сетки и контуры помещений с цветной заливкой. */
(function () {
  function centerY(line) { return (line.bbox.y0 + line.bbox.y1) / 2; }

  function middle(values) {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    return sorted[Math.floor(sorted.length / 2)];
  }

  function findSchedule(lines, zoom) {
    for (var header of lines.filter(function (l) { return /^пло[щш][ао]д[ьъ]/i.test(l.text.trim()); })) {
      var first = header.bbox, size = first.y1 - first.y0;
      var perimeter = lines.find(function (l) {
        return /^периметр/i.test(l.text.trim()) && l.bbox.x0 > first.x1 &&
          l.bbox.x0 - first.x0 < size * 12 && Math.abs(centerY(l) - centerY(header)) < size;
      });
      if (!perimeter) continue;
      var total = lines.filter(function (l) {
        var dy = centerY(l) - centerY(header), dx = first.x0 - l.bbox.x0;
        return /^итого\s*[:.]?$/i.test(l.text.trim()) && dy > size * 4 && dy < size * 49 &&
          dx > size * 4 && dx < size * 19;
      }).sort(function (a, b) { return centerY(a) - centerY(b); })[0];
      if (!total) continue;
      var column = lines.filter(function (l) {
        return /^\s*\d/.test(l.text) && Math.abs(l.bbox.x0 - first.x0) <= size * 0.60 &&
          centerY(l) > centerY(header) + size && centerY(l) <= centerY(total) + size * 0.45;
      }).sort(function (a, b) { return centerY(a) - centerY(b); });
      var summed = column.pop();
      if (!summed || Math.abs(centerY(total) - centerY(summed)) > size * 0.45 || column.length < 3) continue;
      var gaps = column.slice(1).map(function (l, i) { return centerY(l) - centerY(column[i]); });
      var pitch = middle(gaps);
      if (pitch < size * 0.85 || pitch > size * 2.4) continue;
      var stop = gaps.findIndex(function (d) { return d > pitch * 1.65; });
      var rows = column.slice(0, stop < 0 ? column.length : stop + 1);
      if (rows.length < 3 || rows.length > 24 ||
          gaps.slice(0, rows.length - 1).some(function (d) { return Math.abs(d / pitch - 1) > 0.30; })) continue;
      var right = perimeter.bbox.x0;
      return { rows: rows, total: summed, pitch: pitch / zoom,
        nameX: total.bbox.x0 / zoom, areaX: first.x0 / zoom, perimeterX: right / zoom,
        gap: (right - first.x0) / zoom, zoom: zoom };
    }
    return null;
  }

  function crop(canvas, x, y, w, h, style) {
    var pad = 14, zoom = Math.max(4, Math.min(9, Math.round(68 / h)));
    var tile = document.createElement('canvas');
    tile.width = Math.ceil(w * zoom) + pad * 2;
    tile.height = Math.ceil(h * zoom) + pad * 2;
    var g = tile.getContext('2d');
    g.fillStyle = 'white';
    g.fillRect(0, 0, tile.width, tile.height);
    g.filter = style;
    g.drawImage(canvas, x, y, w, h, pad, pad, w * zoom, h * zoom);
    return tile;
  }

  /** Пробел перед единицей измерения отделяет цифры от «м²». */
  function numericWidth(canvas, x, y, columnGap, h) {
    var max = Math.round(columnGap * 0.62);
    var pix = canvas.getContext('2d').getImageData(x, y, max, h).data;
    var spans = [], from = -1;
    for (var col = 0; col <= max; col++) {
      var ink = 0;
      if (col < max) for (var row = 0; row < h; row++) {
        if (pix[(row * max + col) * 4] < 180) ink++;
      }
      if (ink) {
        if (from < 0) from = col;
      } else if (from >= 0) {
        spans.push([from, col]); from = -1;
      }
    }
    var unit = spans.find(function (span, i) {
      return i && span[0] - spans[i - 1][1] >= 3 && spans[i - 1][1] >= h * 0.65;
    });
    return unit ? unit[0] : Math.round(columnGap * 0.39);
  }

  /** Запятая в мелком шрифте может быть одним пикселем ниже цифр.
   * Tesseract теряет такой знак, поэтому проверяем штрих в просвете между цифрами. */
  function decimalPosition(canvas, x, y, w, h) {
    var pixels = canvas.getContext('2d').getImageData(x, y, w, h + 1).data;
    var groups = [], start = -1;
    for (var col = 0; col <= w; col++) {
      var ink = 0;
      if (col < w) for (var row = 0; row < h - 2; row++) {
        if (pixels[(row * w + col) * 4] < 204) ink++;
      }
      if (ink >= 2 && start < 0) start = col;
      if (ink < 2 && start >= 0) {
        if (col - start >= 2) groups.push([start, col]);
        start = -1;
      }
    }
    if (groups.length < 2 || groups.length > 4) return null;
    var separated = [];
    for (var i = 1; i < groups.length; i++) {
      var left = groups[i - 1], right = groups[i], signal = 0;
      for (var u = left[1]; u < right[0]; u++) {
        var top = 255, bottom = 255;
        for (var yy = 0; yy <= h; yy++) {
          var shade = pixels[(yy * w + u) * 4];
          if (yy < h - 3) top = Math.min(top, shade);
          else bottom = Math.min(bottom, shade);
        }
        if (top > 205 && bottom < 193 && top - bottom > 42) signal++;
      }
      if (signal && right[0] - left[1] <= 4) separated.push(i);
    }
    return separated.length === 1 ? { digits: groups.length, decimals: groups.length - separated[0] } : null;
  }

  async function areaVotes(canvas, line, table, recognize) {
    var x = Math.floor(table.areaX) - 2, h = Math.round(table.pitch * 0.92);
    var y = Math.round(centerY(line) / table.zoom - h / 2);
    var width = numericWidth(canvas, x, y, table.gap, h), votes = new Map(), explicit = new Set();
    var point = decimalPosition(canvas, x, y, width, h);
    function add(value, score, written) {
      if (!(value >= 0.35 && value <= 600)) return;
      votes.set(value, (votes.get(value) || 0) + score);
      if (written) explicit.add(value);
    }
    for (var pass of [[width, 7, 'grayscale(1)'], [width, 8, 'grayscale(1) contrast(1.7)'],
      [Math.min(width + 2, Math.round(table.gap * 0.41)), 13, 'grayscale(1) contrast(2.5)']]) {
      var found = await recognize(crop(canvas, x, y, pass[0], h, pass[2]), pass[1], 'number');
      var text = found.text.trim().replace(/\s/g, '').replace(',', '.');
      if (/^\d{1,3}\.\d{1,2}$/.test(text)) add(+text, 3, true);
      if (/^\d{1,4}$/.test(text)) {
        if (point && text.length === point.digits) add(+text / 10 ** point.decimals, 2.4, true);
        else { add(+text, 0.65); add(+text / 10, 0.8); add(+text / 100, 0.4); }
      }
    }
    // В обзорном OCR мелкая запятая часто исчезает. Эти варианты допустимы только
    // при согласии с суммой таблицы и масштабом цветных контуров.
    var whole = line.text.trim().match(/^(\d{1,4})(?=\s*[мm]|\s*$)/i);
    if (whole) {
      if (point && whole[1].length === point.digits) add(+whole[1] / 10 ** point.decimals, 1.8, true);
      else { add(+whole[1] / 10, 0.6); add(+whole[1] / 100, 0.25); }
    }
    return Array.from(votes, function (p) { return { value: p[0], weight: p[1], explicit: explicit.has(p[0]) }; })
      .sort(function (a, b) { return b.weight - a.weight; }).slice(0, 6);
  }

  function editDistance(a, b, confusions) {
    var equivalent = ['ао', 'лпин', 'вбд', 'шщ', 'её', 'ср', 'кх', 'сз'];
    var row = Array.from({ length: b.length + 1 }, function (_, i) { return i; });
    for (var i = 1; i <= a.length; i++) {
      var prev = row[0]; row[0] = i;
      for (var j = 1; j <= b.length; j++) {
        var old = row[j];
        var u = a[i - 1], v = b[j - 1];
        var cost = u === v ? 0 : 1;
        if (cost && confusions && equivalent.some(function (group) { return group.includes(u) && group.includes(v); })) cost = 0.4;
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
        prev = old;
      }
    }
    return row[b.length];
  }

  function cleanName(s) {
    var name = s.replace(/^[^а-яё]+|[^а-яё]+$/gi, '').replace(/\s+/g, ' ');
    return /^[а-яё][а-яё .-]{2,}$/i.test(name) ? name : '';
  }

  function roomName(readings) {
    var names = readings.map(cleanName).filter(Boolean);
    if (!names.length) return '';
    var keys = names.map(function (s) { return s.toLowerCase().replace(/[^а-яё]/g, ''); });
    var known = ['Кухня-гостиная', 'Санузел', 'Холл', 'Веранда', 'Техпомещение', 'Лестница',
      'Кладовка', 'Крыльцо', 'Тамбур', 'Коридор', 'Котельная', 'Спальня', 'Гостиная', 'Кухня', 'Терраса'];
    var matches = known.map(function (entry) {
      var target = entry.toLowerCase().replace(/[^а-яё]/g, '');
      return [entry, Math.min.apply(null, keys.map(function (key) { return editDistance(key, target, true); })), target.length];
    }).sort(function (a, b) { return a[1] - b[1]; });
    return matches[0][1] <= Math.max(1, matches[0][2] * 0.27) && matches[1][1] - matches[0][1] >= 0.6
      ? matches[0][0] : names[0].charAt(0).toUpperCase() + names[0].slice(1).toLowerCase();
  }

  function colorRegions(canvas) {
    var k = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
    var sample = document.createElement('canvas');
    sample.width = Math.round(canvas.width * k); sample.height = Math.round(canvas.height * k);
    var w = sample.width, h = sample.height, g = sample.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data, histogram = new Map(), count = w * h;
    for (var j = 0; j < d.length; j += 4) {
      var lo = Math.min(d[j], d[j + 1], d[j + 2]), hi = Math.max(d[j], d[j + 1], d[j + 2]);
      if (hi - lo < 14 || lo < 115 || hi < 165) continue;
      var q = ((d[j] >> 3) << 10) | ((d[j + 1] >> 3) << 5) | (d[j + 2] >> 3);
      histogram.set(q, (histogram.get(q) || 0) + 1);
    }
    var colors = [];
    var distance = function (a, b, c, q) { return (a - q[0]) ** 2 + (b - q[1]) ** 2 + (c - q[2]) ** 2; };
    for (var entry of Array.from(histogram).sort(function (a, b) { return b[1] - a[1]; })) {
      if (entry[1] < count * 0.0025 || colors.length === 16) break;
      var rgb = [(entry[0] >> 10) * 8 + 4, ((entry[0] >> 5) & 31) * 8 + 4, (entry[0] & 31) * 8 + 4];
      if (!colors.some(function (q) { return distance(rgb[0], rgb[1], rgb[2], q) < 27 ** 2; })) colors.push(rgb);
    }
    if (colors.length < 3) return null;
    var marks = new Uint8Array(count);
    for (var p = 0; p < count; p++) {
      var i = p * 4, best = 30 ** 2;
      for (var c = 0; c < colors.length; c++) {
        var dd = distance(d[i], d[i + 1], d[i + 2], colors[c]);
        if (dd < best) { best = dd; marks[p] = c + 1; }
      }
    }
    // У цветной выноски может быть тот же оттенок, что у другой комнаты.
    // Сохраняем цвет только там, где он связан с широкой областью заливки.
    var filled = new Uint8Array(count), queue = new Int32Array(count), end = 0;
    for (var y0c = 2; y0c < h - 2; y0c++) for (var x0c = 2; x0c < w - 2; x0c++) {
      var index = y0c * w + x0c, tone = marks[index];
      if (tone && marks[index - 2] === tone && marks[index + 2] === tone &&
          marks[index - w * 2] === tone && marks[index + w * 2] === tone) {
        filled[index] = tone; queue[end++] = index;
      }
    }
    for (var head = 0; head < end; head++) {
      var here = queue[head], xx = here % w, toneAt = filled[here];
      var around = [xx > 0 ? here - 1 : -1, xx < w - 1 ? here + 1 : -1, here - w, here + w];
      for (var neighbor of around) if (marks[neighbor] === toneAt && !filled[neighbor]) {
        filled[neighbor] = toneAt; queue[end++] = neighbor;
      }
    }
    marks = filled;
    // Размеры и ступени прерывают цвет заливки на несколько пикселей.
    function close(vertical) {
      for (var line = 0; line < (vertical ? w : h); line++) {
        var last = -1, color = 0, start = vertical ? line : line * w, stride = vertical ? w : 1;
        for (var u = 0; u < (vertical ? h : w); u++) {
          var mark = marks[start + u * stride];
          if (!mark) continue;
          if (mark === color && u - last <= 13) {
            var darkRun = 0, wall = false;
            for (var s = last + 1; s < u; s++) {
              var pixel = (start + s * stride) * 4;
              darkRun = Math.max(d[pixel], d[pixel + 1], d[pixel + 2]) < 120 ? darkRun + 1 : 0;
              if (darkRun >= 5) { wall = true; break; }
            }
            if (!wall) for (var v = last + 1; v < u; v++) marks[start + v * stride] = mark;
          }
          last = u; color = mark;
        }
      }
    }
    close(false); close(true); close(false);
    var seen = new Uint8Array(count), regions = [];
    for (var id = 0; id < count; id++) {
      if (!marks[id] || seen[id]) continue;
      var q0 = [id], color = marks[id], x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
      seen[id] = 1;
      for (var at = 0; at < q0.length; at++) {
        var cur = q0[at], x = cur % w, y = (cur / w) | 0;
        x0 = Math.min(x, x0); x1 = Math.max(x, x1); y0 = Math.min(y, y0); y1 = Math.max(y, y1);
        sx += x; sy += y;
        var ns = [x ? cur - 1 : -1, x < w - 1 ? cur + 1 : -1, cur - w, cur + w];
        for (var n of ns) if (marks[n] === color && !seen[n]) { seen[n] = 1; q0.push(n); }
      }
      if (q0.length < count * 0.0016 || x1 - x0 < 12 || y1 - y0 < 12 ||
          q0.length < (x1 - x0 + 1) * (y1 - y0 + 1) * 0.42) continue;
      var cols = new Uint16Array(x1 - x0 + 1), rows = new Uint16Array(y1 - y0 + 1);
      q0.forEach(function (p) { cols[p % w - x0]++; rows[((p / w) | 0) - y0]++; });
      var left = x0 + cols.findIndex(function (n) { return n >= rows.length * 0.26; });
      var right = x0 + cols.findLastIndex(function (n) { return n >= rows.length * 0.26; });
      var top = y0 + rows.findIndex(function (n) { return n >= cols.length * 0.26; });
      var bottom = y0 + rows.findLastIndex(function (n) { return n >= cols.length * 0.26; });
      // Тонкие цветовые перемычки от размеров и рамок не считаем продолжением контура.
      var cx = sx / q0.length, cy = sy / q0.length;
      q0 = q0.filter(function (p) {
        var px = p % w, py = (p / w) | 0;
        return px >= left && px <= right && py >= top && py <= bottom;
      });
      if (!q0.length) continue;
      var center = q0[0], nearest = Infinity, first = q0[0];
      for (var loc of q0) {
        var delta = (loc % w - cx) ** 2 + (((loc / w) | 0) - cy) ** 2;
        if (delta < nearest) { nearest = delta; center = loc; }
        first = Math.min(first, loc);
      }
      regions.push({ pixels: q0, min: first, x: center % w, y: (center / w) | 0, box: [left, top, right, bottom] });
    }
    return { w: w, h: h, k: k, regions: regions.sort(function (a, b) { return b.pixels.length - a.pixels.length; }) };
  }

  function matchAreas(rows, totals, regions, scale) {
    var requiredDecimals = Math.ceil(rows.length / 2);
    if (regions.length !== rows.length || rows.length > 12 || !totals.length ||
        (!scale && rows.filter(function (row) { return row.areas.some(function (a) { return a.explicit; }); }).length < requiredDecimals)) return null;
    var best = null, knownTotals = new Map(totals.map(function (t) { return [Math.round(t.value * 100), t]; }));
    var hypotheses = new Set();
    rows.forEach(function (r) {
      r.areas.forEach(function (a) {
        regions.forEach(function (part) { hypotheses.add(Math.round(Math.sqrt(part.pixels.length / a.value) * 2) / 2); });
      });
    });
    for (var ppm of hypotheses) {
      if (scale && (ppm / scale < 0.80 || ppm / scale > 1.20)) continue;
      var options = rows.map(function (row, index) {
        var step = [];
        for (var i = 0; i < regions.length; i++) for (var area of row.areas) {
          var region = regions[i];
          var factor = regions[i].pixels.length / (ppm * ppm * area.value);
          if (factor < 0.72 || factor > 1.35) continue;
          var perimeterError = 0;
          if (row.perimeters.length) {
            var box = region.box;
            var width = box[2] - box[0] + 1, height = box[3] - box[1] + 1;
            var perimeter = 2 * (width + height), rectangular = region.pixels.length >= width * height * 0.80;
            var compactness = perimeter / Math.sqrt(region.pixels.length);
            perimeterError = Math.min.apply(null, row.perimeters.map(function (p) {
              var scaled = Math.abs(Math.log(perimeter / (p * ppm)));
              if (!rectangular) return scaled + Math.abs(Math.log(compactness * Math.sqrt(area.value) / p));
              // Для прямоугольной заливки площадь и периметр независимо задают
              // отношение длин сторон. Оно различает близкие по площади зоны.
              var half = p / 4, delta = Math.sqrt(Math.max(0, half * half - area.value));
              var longSide = half + delta, expectedAspect = longSide * longSide / area.value;
              var aspect = Math.max(width, height) / Math.min(width, height);
              return scaled + Math.abs(Math.log(aspect / expectedAspect)) * 0.8;
            }));
          }
          step.push({ row: index, region: i, area: area,
            error: Math.abs(Math.log(factor)) * 4 + perimeterError * 5 });
        }
        return step;
      }).sort(function (a, b) { return a.length - b.length; });
      if (!options[0].length) continue;
      var states = [{ sum: 0, mask: 0, picked: [], score: 0 }];
      for (var list of options) {
        var next = [];
        for (var state of states) for (var pick of list) {
          if (state.mask & (1 << pick.region)) continue;
          next.push({ sum: state.sum + Math.round(pick.area.value * 100), mask: state.mask | (1 << pick.region),
            picked: state.picked.concat(pick), score: state.score + pick.area.weight * 1.6 - pick.error });
        }
        states = next.sort(function (a, b) { return b.score - a.score; }).slice(0, 32);
        if (!states.length) break;
      }
      for (var complete of states) {
        var total = knownTotals.get(complete.sum);
        if (!total) continue;
        var explicit = complete.picked.filter(function (r) { return r.area.explicit; }).length;
        if (!scale && explicit < requiredDecimals) continue;
        var score = complete.score + total.weight * 1.6;
        if (!best || score > best.score) best = { score: score, picks: complete.picked, total: total.value };
      }
    }
    return best;
  }

  async function read(canvas, lines, zoom, recognize, scaleRead) {
    var table = findSchedule(lines, zoom);
    if (!table) return null;
    var color = colorRegions(canvas);
    if (!color || color.regions.length !== table.rows.length) return null;
    var rows = [];
    for (var line of table.rows) {
      var y = centerY(line) / zoom, h = table.pitch * 0.92;
      var scanned = lines.find(function (l) {
        return Math.abs(l.bbox.x0 / zoom - table.nameX) < 5 && Math.abs(centerY(l) / zoom - y) < h * 0.38;
      });
      var nameTile = crop(canvas, table.nameX - 2, y - h / 2, table.areaX - table.nameX - 5, h, 'grayscale(1) contrast(1.4)');
      var nameResult = await recognize(nameTile, 7, 'name');
      var name = roomName(scanned ? [nameResult.text, scanned.text] : [nameResult.text]);
      var areas = await areaVotes(canvas, line, table, recognize);
      if (!name || !areas.length) return null;
      var pLine = lines.find(function (l) {
        return Math.abs(l.bbox.x0 / zoom - table.perimeterX) < 5 && Math.abs(centerY(l) / zoom - y) < h * 0.38;
      });
      var distance = pLine && pLine.text.trim().match(/^(\d{2,4})(?:[.,](\d{1,2}))?/);
      var perimeters = !distance ? [] : distance[2] ? [Number(distance[1] + '.' + distance[2])] :
        [Number(distance[1]) / 10, Number(distance[1]) / 100].filter(function (p) { return p >= 2 && p <= 140; });
      rows.push({ name: name, areas: areas, perimeters: perimeters });
    }
    var totals = await areaVotes(canvas, table.total, table, recognize);
    var match = matchAreas(rows, totals, color.regions, 0);
    if (!match && scaleRead) {
      // Когда OCR теряет точку, общий масштаб по размерным линиям исключает
      // неверный порядок величины ещё до проверки суммы экспликации.
      var scale = await scaleRead;
      if (scale && scale.n >= 3) match = matchAreas(rows, totals, color.regions, scale.ppm * color.k);
    }
    if (!match) return null;
    var ordered = match.picks.slice().sort(function (a, b) { return a.row - b.row; });
    return {
      width: canvas.width, height: canvas.height, total: match.total,
      rows: ordered.map(function (p) { return { no: p.row + 1, name: rows[p.row].name, m2: p.area.value }; }),
      geometry: {
        w: color.w, h: color.h, frame: { x: 0, y: 0 }, k: color.k,
        marks: ordered.map(function (p) {
          return Object.assign({ no: p.row + 1 }, color.regions[p.region]);
        })
      }
    };
  }

  window.PlanColoredSchedule = { findSchedule: findSchedule, read: read };
})();
