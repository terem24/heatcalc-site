/** Чтение растровой экспликации и поиск номерных марок в стенах плана. */
(function () {
  function rangeRuns(values, active, gap) {
    var out = [], first = -1, last = -1;
    for (var i = 0; i < values.length; i++) {
      if (!active(values[i])) continue;
      if (first < 0 || i - last > gap + 1) {
        if (first >= 0) out.push([first, last + 1]);
        first = i;
      }
      last = i;
    }
    if (first >= 0) out.push([first, last + 1]);
    return out;
  }

  function grayscale(canvas) {
    var w = canvas.width, h = canvas.height;
    var rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    var gray = new Uint8Array(w * h);
    for (var i = 0; i < gray.length; i++) {
      var p = i * 4;
      gray[i] = rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114;
    }
    return { data: gray, w: w, h: h };
  }

  function horizontalRules(raster, minLength) {
    var w = raster.w, data = raster.data, out = [];
    for (var y = 0; y < raster.h; y++) {
      var line = data.subarray(y * w, (y + 1) * w);
      rangeRuns(line, function (p) { return p < 208; }, 3).forEach(function (r) {
        if (r[1] - r[0] < minLength) return;
        var prev = out.findLast(function (q) {
          return y - q.last <= 2 && Math.abs(r[0] - q.x0) + Math.abs(r[1] - q.x1) < minLength * 0.15;
        });
        if (prev) {
          prev.last = y; prev.x0 = Math.min(prev.x0, r[0]); prev.x1 = Math.max(prev.x1, r[1]);
        } else out.push({ y: y, last: y, x0: r[0], x1: r[1] });
      });
    }
    return out;
  }

  function sameWidth(a, b) {
    return Math.abs(a.x0 - b.x0) + Math.abs(a.x1 - b.x1) <= (a.x1 - a.x0) * 0.1;
  }

  function columnRules(raster, x0, x1, y0, y1) {
    var hits = new Uint16Array(x1 - x0 + 1);
    for (var y = y0; y < y1; y++) {
      for (var x = x0; x <= x1; x++) if (raster.data[y * raster.w + x] < 213) hits[x - x0]++;
    }
    return rangeRuns(hits, function (n) { return n >= (y1 - y0) * 0.65; }, 1)
      .map(function (r) { return x0 + Math.floor((r[0] + r[1] - 1) / 2); });
  }

  /** Бланк с общей площадью, вспомогательными колонками и отдельной строкой итога. */
  function findSchedules(raster, rules) {
    var candidates = [];
    rules.forEach(function (top, i) {
      var w = top.x1 - top.x0;
      if (w < raster.w * 0.13) return;
      var matching = rules.slice(i + 1).filter(function (r) {
        return r.y - top.y > w * 0.025 && r.y - top.y < w * 0.65 && sameWidth(top, r);
      });
      for (var j = 0; j + 2 < matching.length; j++) {
        var header = matching[j], foot = matching[j + 1], bottom = matching[j + 2];
        if (header.y - top.y < w * 0.06 || foot.y - header.y < w * 0.06 ||
            bottom.y - foot.y > (foot.y - header.y) * 0.65) continue;
        var x0 = Math.min(top.x0, bottom.x0), x1 = Math.max(top.x1, bottom.x1) - 1;
        var columns = columnRules(raster, x0, x1, top.last + 2, header.y - 1);
        if (columns.length < 5) continue;
        var name = columns.slice(0, 4).findIndex(function (x, k) {
          return k > 0 && columns[k + 1] - x > (x - columns[k - 1]) * 1.65;
        });
        if (name < 0) continue;
        var sub = columnRules(raster, columns[name + 1], columns[name + 2], header.y - Math.round(w * 0.038), header.y - 1);
        var left = columns[name + 1], right = columns[name + 2];
        var totalRight = sub.find(function (x) { return x - left > w * 0.045 && right - x > w * 0.04; }) || right;
        candidates.push({ number: [columns[name - 1], columns[name]], name: [columns[name], left],
          area: [left, totalRight], areaEnd: right, top: top.y, bottom: bottom.last,
          bodyTop: header.last + 1, bodyBottom: foot.y, totalTop: foot.last + 1 });
      }
    });
    return candidates.slice(0, 4);
  }

  function rowBounds(raster, table) {
    var a = table.name, start = table.bodyTop, n = table.bodyBottom - start, ink = new Uint16Array(n);
    for (var j = 0; j < n; j++) {
      for (var x = a[0] + 3; x < a[1] - 2; x++) {
        if (raster.data[(start + j) * raster.w + x] < 190) ink[j]++;
      }
    }
    return rangeRuns(ink, function (n) { return n >= 3; }, 1)
      .filter(function (r) { return r[1] - r[0] >= 3; }).map(function (r) { return [start + r[0], start + r[1]]; });
  }

  function crop(canvas, xs, ys, zoom, filter) {
    var out = document.createElement('canvas'), pad = 12;
    var x = xs[0], y = ys[0], w = xs[1] - x, h = ys[1] - y;
    out.width = Math.round(w * zoom) + pad * 2; out.height = Math.round(h * zoom) + pad * 2;
    var ctx = out.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
    ctx.filter = filter || 'grayscale(1)';
    ctx.drawImage(canvas, x, y, w, h, pad, pad, Math.round(w * zoom), Math.round(h * zoom));
    return out;
  }

  function cellSample(raster, xs, ys, contrast) {
    var w = xs[1] - xs[0], h = ys[1] - ys[0], cell = new Uint8Array(w * h);
    var rows = new Uint16Array(h), cols = new Uint16Array(w);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var ink = raster.data[(ys[0] + y) * raster.w + xs[0] + x];
        cell[y * w + x] = ink;
        if (ink < 210) { rows[y]++; cols[x]++; }
      }
    }
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var cy = 0; cy < h; cy++) {
      for (var cx = 0; cx < w; cx++) {
        // Остатки границ таблицы удаляем по заполненности строки и столбца.
        if (rows[cy] > w * 0.60 || cols[cx] > h * 0.82) cell[cy * w + cx] = 255;
        if (cell[cy * w + cx] >= 211) continue;
        x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
      }
    }
    if (x1 - x0 < 1 || y1 - y0 < 2) return null;
    var tight = document.createElement('canvas');
    tight.width = x1 - x0 + 1; tight.height = y1 - y0 + 1;
    var ctx = tight.getContext('2d'), pix = ctx.createImageData(tight.width, tight.height);
    for (var yy = 0; yy < tight.height; yy++) {
      for (var xx = 0; xx < tight.width; xx++) {
        var v = Math.max(0, Math.min(255, 255 - (255 - cell[(y0 + yy) * w + x0 + xx]) * contrast));
        var p = (yy * tight.width + xx) * 4;
        pix.data[p] = pix.data[p + 1] = pix.data[p + 2] = v; pix.data[p + 3] = 255;
      }
    }
    ctx.putImageData(pix, 0, 0);
    return crop(tight, [0, tight.width], [0, tight.height], 4);
  }

  function parseArea(s) {
    var m = s.replace(/\s/g, '').match(/^\d{1,3}[.,]\d{1,2}$/);
    return m ? Number(m[0].replace(',', '.')) : 0;
  }

  function canonicalName(s) {
    var lower = s.toLowerCase();
    // В типовых бланках слово «изолированная» часто сокращено или обрезано.
    if (/^[а-яё]илая\s+и[а-яё]{5,}/.test(lower)) return 'Жилая изолированная комната';
    if (/^с[ао][нм]?у[зс][её]л\s+сов[а-яё.]+/.test(lower)) return 'Совмещённый санузел';
    var key = lower.replace(/[^а-яё]/g, '');
    if (/^(?:[кз]о|о)р[и]?[д]?ор$/.test(key)) return 'Коридор';
    return s;
  }

  async function readSchedule(canvas, raster, table, recognize) {
    var rows = rowBounds(raster, table), result = [];
    if (rows.length < 2 || rows.length > 50) return null;
    var read = async function (xs, ys, numbers, mode) {
      // На фотографии размерные линии иногда похожи на таблицу, но после отступов ячейка пуста.
      if (xs[1] - xs[0] <= (numbers ? 3 : 0) || ys[1] <= ys[0]) return '';
      var picked = { text: '', confidence: -1 };
      var samples = [
        crop(canvas, xs, ys, 4, 'grayscale(1) contrast(1.3)'),
        crop(canvas, [xs[0] + (numbers ? 3 : 0), xs[1]], ys, 4, 'grayscale(1)'),
        cellSample(raster, xs, ys, 1.35)
      ];
      for (var sample of samples) {
        if (!sample) continue;
        var r = await recognize(sample, mode || 7, numbers);
        var s = r.text.trim();
        if (numbers && (mode === 10 ? !/^\d{1,3}$/.test(s) : !parseArea(s))) continue;
        if (s && r.confidence > picked.confidence) picked = { text: s, confidence: r.confidence };
        if (r.confidence >= 92 && s) break;
      }
      return picked.text;
    };
    var money = function (xs, y) { return read([xs[0] + 2, xs[1] - 2], y, true).then(parseArea); };
    var stats = columnRules(raster, table.area[0], table.areaEnd, table.totalTop, table.bottom);
    var cols = Array.from(new Set([table.area[0]].concat(stats, table.areaEnd))).sort(function (a, b) { return a - b; })
      .filter(function (x, i, a) { return !i || x - a[i - 1] > 4; });
    var amountColumns = cols.slice(1).map(function (x, i) { return [cols[i], x]; });
    if (amountColumns.length < 2) amountColumns = [table.area];
    var totalRow = [table.totalTop + 3, table.bottom - 4];
    var totals = [];
    for (var c of amountColumns) totals.push(await money(c, totalRow));
    var subtotal = totals.slice(1).reduce(function (a, v) { return a + v; }, 0);
    var total = totals[0];
    if (totals.length > 2 && totals.slice(1).every(Boolean) && Math.abs(subtotal - total) > 0.025) return null;
    if (!total) return null;
    for (var i = 0; i < rows.length; i++) {
      var y = [Math.max(table.bodyTop, rows[i][0] - 3), Math.min(table.bodyBottom, rows[i][1] + 3)];
      var amounts = [];
      for (var col of amountColumns) amounts.push(await money(col, y));
      var parts = amounts.slice(1).filter(Boolean);
      var area = parts.length === 1 ? parts[0] : amounts[0];
      if (!(area > 0.3 && area <= 500)) continue;
      var number = (await read([table.number[0] + 2, table.number[1] - 2], y, true, 10)).replace(/\s/g, '');
      var name = (await read([table.name[0] + 2, table.name[1] - 2], y, false)).replace(/\s+/g, ' ');
      if (/[а-яё]{3}/i.test(name)) result.push({ no: /^\d{1,3}$/.test(number) ? +number : null, name: canonicalName(name), m2: area });
    }
    // В непрерывной нумерации одна плохо прочитанная цифра восстанавливается по двум соседям.
    var missing = result.map(function (r, i) { return r.no === null ? i : -1; }).filter(function (i) { return i >= 0; });
    if (missing.length === 1) {
      var at = missing[0];
      if (at > 0 && at + 1 < result.length && result[at + 1].no - result[at - 1].no === 2) result[at].no = result[at - 1].no + 1;
    }
    var sum = result.reduce(function (a, row) { return a + row.m2; }, 0);
    if (result.length < 2 || result.some(function (r) { return !r.no; }) || new Set(result.map(function (r) { return r.no; })).size !== result.length ||
        Math.abs(sum - total) > 0.025) return null;
    return { rows: result, total: total, sum: sum, bounds: table };
  }

  function planFrames(raster, rules, table) {
    var out = [];
    rules.forEach(function (top, i) {
      var w = top.x1 - top.x0;
      if (top.y >= table.top && top.y <= table.bottom || w < raster.w * 0.065) return;
      rules.slice(i + 1).forEach(function (bottom) {
        var h = bottom.y - top.y;
        if (h < 0.48 * w || h > 1.8 * w || !sameWidth(top, bottom) ||
            bottom.y >= table.top && top.y <= table.bottom) return;
        var left = Math.min(top.x0, bottom.x0), right = Math.max(top.x1, bottom.x1);
        var side = Math.max(3, Math.round(w * 0.10));
        if (!columnRules(raster, left, left + side, top.y + 2, bottom.y - 2).length ||
            !columnRules(raster, right - side, right - 1, top.y + 2, bottom.y - 2).length) return;
        var margin = Math.round(side / 2);
        var rect = { x: Math.max(0, left - margin), y: Math.max(0, top.y - margin),
          x1: Math.min(raster.w, right + margin), y1: Math.min(raster.h, bottom.last + margin), size: w * h };
        if (!out.some(function (q) { return Math.abs(q.x - rect.x) + Math.abs(q.y - rect.y) +
            Math.abs(q.x1 - rect.x1) + Math.abs(q.y1 - rect.y1) <= side * 2; })) out.push(rect);
      });
    });
    return out.sort(function (a, b) { return a.size - b.size; }).slice(0, 6);
  }

  function wallPixels(raster, frame, horizontalFraction, verticalFraction = horizontalFraction) {
    var w = frame.x1 - frame.x, h = frame.y1 - frame.y, wall = new Uint8Array(w * h);
    [false, true].forEach(function (vertical) {
      var width = vertical ? h : w, height = vertical ? w : h, samples = new Uint8Array(width);
      var min = Math.max(12, Math.round(width * (vertical ? verticalFraction : horizontalFraction)));
      var index = function (x, y) { return vertical ? x * w + y : y * w + x; };
      for (var y = 0; y < height; y++) {
        for (var x = 0; x < width; x++) {
          var p = index(x, y), py = (p / w) | 0, px = p % w;
          samples[x] = raster.data[(frame.y + py) * raster.w + frame.x + px] < 205 ? 1 : 0;
        }
        rangeRuns(samples, Boolean, 2).forEach(function (r) {
          if (r[1] - r[0] < min) return;
          var ink = 0;
          for (var x = r[0]; x < r[1]; x++) ink += samples[x];
          if (ink < (r[1] - r[0]) * 0.75) return;
          for (var xx = r[0]; xx < r[1]; xx++) wall[index(xx, y)] = 1;
        });
      }
    });
    var filled = wall.slice();
    for (var y = 1; y + 1 < h; y++) {
      for (var x = 1; x + 1 < w; x++) {
        var p = y * w + x;
        if (wall[p]) filled[p - 1] = filled[p + 1] = filled[p - w] = filled[p + w] = 1;
      }
    }
    return filled;
  }

  function components(w, h, permitted, diagonals) {
    var seen = new Uint8Array(w * h), out = [];
    for (var p = 0; p < seen.length; p++) {
      if (seen[p] || !permitted(p)) continue;
      var queue = [p], x0 = w, y0 = h, x1 = 0, y1 = 0;
      seen[p] = 1;
      for (var i = 0; i < queue.length; i++) {
        var index = queue[i], x = index % w, y = (index / w) | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || (!diagonals && dx && dy)) continue;
            var nx = x + dx, ny = y + dy, next = ny * w + nx;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h || seen[next] || !permitted(next)) continue;
            seen[next] = 1; queue.push(next);
          }
        }
      }
      out.push({ pixels: queue, x0: x0, x1: x1, y0: y0, y1: y1 });
    }
    return out;
  }

  function enclosedRegions(w, h, wall) {
    return components(w, h, function (p) { return !wall[p]; }, false).filter(function (r) {
      return r.x0 > 0 && r.y0 > 0 && r.x1 < w - 1 && r.y1 < h - 1 &&
        r.pixels.length > w * h * 0.010 && Math.min(r.x1 - r.x0, r.y1 - r.y0) >= 9;
    });
  }

  async function findMarks(canvas, raster, frame, wall, areas, recognize) {
    var w = frame.x1 - frame.x, h = frame.y1 - frame.y;
    var regions = enclosedRegions(w, h, wall);
    if (regions.length < areas.length || regions.length > areas.length * 3) return null;
    var glyphInk = new Uint8Array(w * h);
    for (var y0 = 0; y0 < h; y0++) {
      for (var x0 = 0; x0 < w; x0++) {
        glyphInk[y0 * w + x0] = raster.data[(frame.y + y0) * raster.w + frame.x + x0] < 184 ? 1 : 0;
      }
    }
    // Убираем подчёркивания и стены в слое OCR, сохраняя исходные контуры для заливки.
    for (var y1 = 0; y1 < h; y1++) {
      var line = glyphInk.subarray(y1 * w, (y1 + 1) * w);
      rangeRuns(line, Boolean, 0).forEach(function (r) {
        if (r[1] - r[0] >= Math.max(12, w * 0.10)) line.fill(0, r[0], r[1]);
      });
    }
    var allInk = components(w, h, function (p) { return glyphInk[p]; }, true);
    var matches = [];
    for (var r of regions.sort(function (a, b) { return b.pixels.length - a.pixels.length; })) {
      var allowed = new Uint8Array(w * h);
      r.pixels.forEach(function (p) { allowed[p] = 1; });
      var croppedInk = components(w, h, function (p) {
        var x = p % w, y = (p / w) | 0;
        return allowed[p] && raster.data[(frame.y + y) * raster.w + frame.x + x] < 190;
      }, true);
      var acceptable = function (g) {
        var ht = g.y1 - g.y0 + 1, wt = g.x1 - g.x0 + 1;
        return ht >= Math.max(4, Math.round(h * 0.026)) && ht <= h * 0.15 && wt <= ht * 1.05 &&
          g.x0 > r.x0 && g.y0 > r.y0 && g.x1 < r.x1 && g.y1 < r.y1 && g.pixels.length >= 5 &&
          g.pixels.some(function (p) { return allowed[p] || allowed[p - w] || allowed[p + w]; });
      };
      var glyphs = allInk.filter(acceptable);
      croppedInk.filter(acceptable).forEach(function (g) {
        if (!glyphs.some(function (q) { return Math.abs(q.x0 + q.x1 - g.x0 - g.x1) <= 3 &&
            Math.abs(q.y0 + q.y1 - g.y0 - g.y1) <= 3; })) glyphs.push(g);
      });
      var centerX = (r.x0 + r.x1) / 2, centerY = (r.y0 + r.y1) / 2, candidates = [];
      for (var g of glyphs) {
        var hh = g.y1 - g.y0 + 1;
        var adjacent = glyphs.filter(function(q) {
          return q !== g && (q.x0 > g.x1 || g.x0 > q.x1) && Math.abs(q.y1 - g.y1) < hh * 0.32 &&
            Math.max(q.x0 - g.x1, g.x0 - q.x1) <= hh * 0.62;
        });
        if (adjacent.some(function (q) { return q.x0 < g.x0; }) || adjacent.length > 1) continue;
        var end = adjacent[0] || g;
        var x = (g.x0 + end.x1) / 2, y = (g.y0 + g.y1) / 2;
        var box = crop(canvas, [frame.x + g.x0 - 1, frame.x + end.x1 + 2],
          [frame.y + Math.min(g.y0, end.y0) - 1, frame.y + Math.max(g.y1, end.y1) + 2], 4);
        var ocr = await recognize(box, 10, true);
        var number = ocr.text.trim();
        var row = areas.find(function (p) { return String(p.no) === number; });
        if (!row) continue;
        var standalone = !allInk.some(function (dot) {
          return dot !== g && dot !== end && dot.y1 - dot.y0 < hh * 0.50 &&
            Math.abs(dot.y1 - end.y1) <= 3 &&
            Math.max(dot.x0 - end.x1, g.x0 - dot.x1) <= hh * 0.40 &&
            (dot.x1 < g.x0 || dot.x0 > end.x1);
        });
        if (ocr.confidence < 15) continue;
        var score = (ocr.confidence || 0) - (standalone ? 0 : 18) -
          25 * Math.hypot((x - centerX) / (r.x1 - r.x0), (y - centerY) / (r.y1 - r.y0));
        candidates.push({ row: row, x: x, y: y, score: score });
      }
      candidates.sort(function (a, b) { return b.score - a.score; });
      if (!candidates.length) continue;
      var best = candidates[0];
      if (candidates.some(function (q) { return q.row.no !== best.row.no && best.score - q.score < 9; })) continue;
      matches.push({ no: best.row.no, x: frame.x + best.x, y: frame.y + best.y,
        score: best.score, pixels: r.pixels, min: r.pixels[0] });
    }
    return { marks: matches, regions: regions, frame: frame, w: w, h: h };
  }

  function combineMarks(attempts, rows) {
    if (!attempts.length) return null;
    var marks = [];
    for (var row of rows) {
      var found = attempts.flatMap(function (a) { return a.marks.filter(function (m) { return m.no === row.no; }); });
      if (!found.length) return null;
      found.sort(function (a, b) { return b.score - a.score; });
      var best = found[0];
      if (found.some(function (q) { return best.score - q.score < 9 && Math.hypot(q.x - best.x, q.y - best.y) > 5; })) return null;
      marks.push(best);
    }
    // Марку можно прочитать в одном варианте очистки, а её полный контур — в другом.
    // Принимаем вариант, где все марки попали в разные замкнутые области.
    var bestPlan = null, bestError = Infinity;
    for (var a of attempts) {
      var placed = marks.map(function (m) {
        var x = Math.round(m.x - a.frame.x), y = Math.round(m.y - a.frame.y);
        var r = a.regions.find(function (q) { return q.pixels.includes(y * a.w + x); });
        return r && { no: m.no, x: m.x, y: m.y, pixels: r.pixels, min: r.pixels[0] };
      });
      if (placed.every(Boolean) && new Set(placed.map(function (m) { return m.min; })).size === rows.length) {
        var ratios = placed.map(function (m, i) { return m.pixels.length / rows[i].m2; }).sort(function (a, b) { return a - b; });
        var median = ratios[Math.floor(ratios.length / 2)];
        var error = ratios.reduce(function (s, r) { return s + Math.abs(Math.log(r / median)); }, 0);
        if (error < bestError) {
          bestError = error;
          bestPlan = { marks: placed, frame: a.frame, w: a.w, h: a.h };
        }
      }
    }
    return bestPlan;
  }

  window.PlanExplicationOcr = {
    read: async function (canvas, recognize) {
      var raster = grayscale(canvas);
      var rules = horizontalRules(raster, Math.max(30, Math.round(raster.w * 0.055)));
      var schedules = findSchedules(raster, rules);
      for (var i = 0; i < schedules.length; i++) {
        var schedule = await readSchedule(canvas, raster, schedules[i], recognize);
        if (!schedule) continue;
        var frames = planFrames(raster, rules, schedule.bounds);
        for (var j = 0; j < frames.length; j++) {
          var frame = frames[j], attempts = [];
          for (var ratio of [0.24, 0.20, 0.16, 0.12]) {
            var read = await findMarks(canvas, raster, frame, wallPixels(raster, frame, ratio), schedule.rows, recognize);
            if (read) attempts.push(read);
          }
          if (!attempts.length) continue;
          // Мебель или ванна может разделить комнату длинным штрихом в одном направлении.
          // Проверяем более длинные линии по каждой оси отдельно и используем уже прочитанные марки.
          var w = frame.x1 - frame.x, h = frame.y1 - frame.y;
          for (var fractions of [[0.28, 0.24], [0.24, 0.28]]) {
            var wall = wallPixels(raster, frame, fractions[0], fractions[1]);
            attempts.push({ marks: [], regions: enclosedRegions(w, h, wall), frame: frame, w: w, h: h });
          }
          var marks = combineMarks(attempts, schedule.rows);
          if (marks) return { rows: schedule.rows, total: schedule.total, geometry: marks, width: canvas.width, height: canvas.height };
        }
      }
      return null;
    }
  };
})();
