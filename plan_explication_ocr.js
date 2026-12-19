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

  /** Проектная экспликация с тремя колонками и отдельными строками «Всего». */
  function dottedGrid(raster, rules) {
    var possible = [];
    for (var i = 0; i < rules.length; i++) {
      var first = rules[i], span = first.x1 - first.x0;
      if (span < raster.w * 0.075 || span > raster.w * 0.42) continue;
      var group = [first];
      for (var line of rules.slice(i + 1)) {
        if (Math.abs(line.x0 - first.x0) > 3 || Math.abs(line.x1 - first.x1) > 3) continue;
        if (line.y - group[group.length - 1].y > span * 0.2) break;
        if (line.y - group[group.length - 1].y >= 7) group.push(line);
      }
      if (group.length < 7) continue;
      var last = group[group.length - 1];
      var columns = columnRules(raster, first.x0 - 2, first.x1 + 2, first.y + 2, last.y - 1);
      if (columns.length !== 4 || columns[2] - columns[1] < span * 0.36) continue;
      var rows = group.slice(1, -1).map(function (line, j) { return [line.last + 1, group[j + 2].y]; });
      if (rows.some(function (r) { return r[1] - r[0] < 6; })) continue;
      possible.push({ columns: columns, rows: rows, left: first.x0, top: first.y });
    }
    return possible.sort(function (a, b) { return b.rows.length - a.rows.length; })[0] || null;
  }

  function readDottedNumber(text) {
    var m = String(text).replace(/\s/g, '').match(/^(\d{1,2})[.,](\d{1,2})$/);
    return m && { floor: m[1], room: Number(m[2]), no: m[1] + '.' + Number(m[2]) };
  }

  function stackedCells(canvas, col, rows, zoom, contrast) {
    var pad = 18, width = col[1] - col[0];
    var step = Math.ceil(Math.max.apply(null, rows.map(function (r) { return r[1] - r[0]; })) * zoom) + 10;
    var out = document.createElement('canvas');
    out.width = width * zoom + pad * 2;
    out.height = rows.length * step + pad * 2;
    var ctx = out.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.filter = 'grayscale(1) contrast(' + contrast + ')';
    rows.forEach(function (r, i) {
      var h = r[1] - r[0];
      ctx.drawImage(canvas, col[0], r[0], width, h, pad, pad + i * step + (step - h * zoom) / 2, width * zoom, h * zoom);
    });
    return { canvas: out, step: step, pad: pad };
  }

  async function columnText(canvas, col, rows, recognize, digits) {
    var sample = stackedCells(canvas, col, rows, 5, digits ? 1.5 : 1.2);
    var result = await recognize(sample.canvas, 6, digits, true, true);
    var cells = rows.map(function () { return ''; });
    for (var block of result.blocks || []) for (var paragraph of block.paragraphs) for (var line of paragraph.lines) {
      for (var word of line.words) {
        var index = Math.floor(((word.bbox.y0 + word.bbox.y1) / 2 - sample.pad) / sample.step);
        if (index >= 0 && index < cells.length) cells[index] = (cells[index] + ' ' + word.text).trim();
      }
    }
    return cells;
  }

  async function gridVotes(canvas, raster, col, row, recognize, initial, number, reread) {
    var counts = new Map(), spaced = function (s) { return s.trim().replace(/\s/g, '').replace(',', '.'); };
    function vote(text, weight) {
      text = spaced(text);
      if (number) {
        if (!/^\d{1,2}(?:\.\d{1,2})?$|^\d{3,4}$/.test(text)) return;
        counts.set(text, (counts.get(text) || 0) + weight);
      } else {
        var m2 = parseArea(text);
        if (m2) counts.set(m2, (counts.get(m2) || 0) + weight * 1.4);
        else if (/^\d{2,5}$/.test(text)) for (var base of [10, 100]) {
          var value = Number(text) / base;
          if (value >= 0.3 && value < 650) counts.set(value, (counts.get(value) || 0) + weight * 0.35);
        }
      }
    }
    vote(initial, 0.6);
    var crisp = cellSample(raster, col, row, 1.4);
    var variants = reread ? [
      [crop(canvas, col, row, 9, 'grayscale(1)'), 13, false],
      [crop(canvas, col, row, 8, 'grayscale(1) contrast(0.8)'), 7, false],
      [crop(canvas, col, row, 10, 'grayscale(1) contrast(1.7)'), 8, true],
      [cellSample(raster, col, row, 0.9), 13, true]
    ] : [
      [crop(canvas, col, row, 6, 'grayscale(1)'), 7],
      [crisp, 7],
      [crop(canvas, col, row, 7, 'grayscale(1) contrast(2)'), 8]
    ];
    for (var variant of variants) {
      if (!variant[0]) continue;
      var r = await recognize(variant[0], variant[1], true, false, variant[2] !== false);
      vote(r.text, 1 + r.confidence / 100);
      var strongest = Math.max.apply(null, Array.from(counts.values()));
      if (!reread && strongest >= 3.8) break;
    }
    return Array.from(counts, function (p) { return { value: p[0], weight: p[1] }; })
      .sort(function (a, b) { return b.weight - a.weight; }).slice(0, 7);
  }

  function groupAmounts(rows, totals) {
    var needed = new Set(totals.map(function (t) { return Math.round(t.value * 100); }));
    var max = Math.max.apply(null, Array.from(needed));
    var paths = new Map([[0, { score: 0, values: [] }]]);
    for (var row of rows) {
      var next = new Map();
      for (var [sum, path] of paths) for (var pick of row.votes) {
        var key = sum + Math.round(pick.value * 100);
        if (key > max) continue;
        var score = path.score + pick.weight, existing = next.get(key);
        if (!existing || score > existing.score) next.set(key, { score: score, values: path.values.concat(pick.value) });
      }
      paths = next;
      if (!paths.size) return null;
    }
    var matches = totals.map(function (t) {
      var key = Math.round(t.value * 100), path = paths.get(key);
      return path && { score: path.score + t.weight, values: path.values, total: key };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
    return matches[0] || null;
  }

  function gridRoomName(raw, knownOnly) {
    var text = raw.replace(/\s+\d.*$/, '').replace(/\s+/g, ' ').trim();
    if (/^[сc]\s*[./]?\s*[уy]$/i.test(text)) return 'С/у';
    var known = ['Прихожая', 'Холл', 'Сауна', 'Спальня', 'Гардероб', 'Гостиная',
      'Кухня', 'Кладовая', 'Кабинет', 'Техпомещение', 'Крыльцо', 'Терраса'];
    var key = text.toLowerCase().replace(/[^а-яё]/g, '');
    if (/^гардер[а-яё]{1,3}$/.test(key)) return 'Гардероб';
    function edits(a, b) {
      var row = Array.from({ length: b.length + 1 }, function (_, i) { return i; });
      for (var i = 1; i <= a.length; i++) {
        var before = row[0]; row[0] = i;
        for (var j = 1; j <= b.length; j++) {
          var saved = row[j];
          var x = a[i - 1], y = b[j - 1];
          var cost = x === y ? 0 : ['аз', 'нк', 'бо', 'вс', 'лп'].some(function (s) {
            return s.includes(x) && s.includes(y);
          }) ? 0.35 : 1;
          row[j] = Math.min(row[j] + 1, row[j - 1] + 1, before + cost);
          before = saved;
        }
      }
      return row[b.length];
    }
    var names = known.map(function (n) { return { name: n, d: edits(key, n.toLowerCase()) }; })
      .sort(function (a, b) { return a.d - b.d; });
    if (names[0].d <= Math.max(1, names[0].name.length * 0.24) && names[0].d < names[1].d) return names[0].name;
    return !knownOnly && /[а-яё]{2}/i.test(text) ? text : '';
  }

  function gridPhysicalArea(text, credited) {
    var expression = text.match(/(\d{1,3}[.,]\d{1,2})\s*[xх×*·]\s*(0[.,]\d{1,2})/i);
    if (!expression) return null;
    var measured = parseFloat(expression[1].replace(',', '.'));
    var factor = parseFloat(expression[2].replace(',', '.'));
    return factor > 0 && Math.abs(measured * factor - credited) <= 0.015 ? measured : null;
  }

  async function readDottedGrid(canvas, raster, grid, recognize) {
    var x = grid.columns, rows = grid.rows;
    var numberCol = [x[0] + 3, x[1] - 2], nameCol = [x[1] + 2, x[2] - 2], areaCol = [x[2] + 2, x[3] - 2];
    var numbers = await columnText(canvas, numberCol, rows, recognize, true);
    var names = await columnText(canvas, nameCol, rows, recognize, false);
    var areas = await columnText(canvas, areaCol, rows, recognize, true);
    var cells = rows.map(function (row, i) {
      return { row: row, number: numbers[i], name: names[i], area: areas[i],
        footer: /^(?:всего|итого)\b/i.test(names[i]) || /^(?:всего|итого)[\s:.;]*$/i.test(names[i]) };
    });
    if (!cells.at(-1).footer || !/^итого/i.test(cells.at(-1).name)) return null;
    var numbered = cells.filter(function (c) { return !c.footer; });
    for (var cell of cells) {
      cell.votes = await gridVotes(canvas, raster, areaCol, cell.row, recognize, cell.area, false);
      if (!cell.votes.length) return null;
      if (cell.footer) continue;
      cell.ids = await gridVotes(canvas, raster, numberCol, cell.row, recognize, cell.number, true);
      var reread = await recognize(crop(canvas, nameCol, cell.row, 7, 'grayscale(1) contrast(1.45)'), 7, false);
      cell.description = [cell.name, reread.text];
      cell.name = gridRoomName(reread.text, true) || gridRoomName(cell.name, true) || gridRoomName(reread.text) || gridRoomName(cell.name);
      if (!cell.name) return null;
    }
    var prefixes = new Set(numbered.flatMap(function (cell) {
      return cell.ids.map(function (n) { var d = readDottedNumber(n.value); return d && d.floor; }).filter(Boolean);
    }));
    var matches = function (cell, prefix, i) {
      return cell.ids.some(function (n) { return n.value === prefix + '.' + (i + 1) || n.value === prefix + (i + 1); });
    };
    var prefixesRanked = Array.from(prefixes).map(function (p) {
      return { floor: p, count: numbered.filter(function (cell, i) { return matches(cell, p, i); }).length };
    }).sort(function (a, b) { return b.count - a.count; });
    var lead = prefixesRanked[0];
    if (!lead || lead.count < numbered.length * 0.8 || (prefixesRanked[1] && prefixesRanked[1].count === lead.count)) return null;
    var result = [], group = [], summed = 0, grand = cells.pop();
    var retryAmounts = async function (items) {
      for (var b of items) {
        var extra = await gridVotes(canvas, raster, areaCol, b.row, recognize, '', false, true);
        for (var vote of extra) {
          var existing = b.votes.find(function (p) { return p.value === vote.value; });
          if (existing) existing.weight += vote.weight;
          else b.votes.push(vote);
        }
      }
    };
    for (var c of cells) {
      if (!c.footer) { group.push(c); continue; }
      var matched = groupAmounts(group, c.votes);
      if (!matched && group.length) {
        await retryAmounts(group);
        matched = groupAmounts(group, c.votes);
      }
      if (!group.length || !matched) return null;
      summed += matched.total;
      group.forEach(function (b, i) {
        result.push({ no: lead.floor + '.' + (result.length + 1), name: b.name, m2: matched.values[i] });
      });
      group = [];
    }
    if (group.length) {
      var remainder = grand.votes.map(function (v) { return { value: v.value - summed / 100, weight: v.weight }; });
      var tail = groupAmounts(group, remainder);
      if (!tail) return null;
      summed += tail.total;
      group.forEach(function (b, i) {
        result.push({ no: lead.floor + '.' + (result.length + 1), name: b.name, m2: tail.values[i] });
      });
    }
    if (!grand.votes.some(function (t) { return Math.round(t.value * 100) === summed; })) await retryAmounts([grand]);
    if (result.length < 5 || !grand.votes.some(function (t) { return Math.round(t.value * 100) === summed; })) return null;
    for (var i = 0; i < result.length; i++) {
      var row = result[i], source = numbered[i];
      if (!/^(?:Крыльцо|Терраса|Балкон|Лоджия|Веранда)$/i.test(row.name)) continue;
      var physical = source.description.map(function (text) { return gridPhysicalArea(text, row.m2); }).find(Boolean);
      if (!physical) {
        var formula = [Math.round(nameCol[0] + (nameCol[1] - nameCol[0]) * 0.40), nameCol[1]];
        var print = await recognize(crop(canvas, formula, source.row, 8, 'grayscale(1) contrast(1.6)'), 7, false);
        physical = gridPhysicalArea(print.text, row.m2);
      }
      if (physical) row.physicalM2 = physical;
    }
    return { rows: result, total: summed / 100, numberCol: numberCol,
      digits: numbered.map(function (cell, i) { return matches(cell, lead.floor, i) ? cell.row : null; }) };
  }

  /** Круглые марки ищем по кольцу, даже когда его пересекает размерная линия. */
  function dottedCircles(raster, grid) {
    var w = raster.w, h = raster.h, gray = raster.data, candidates = [];
    var rowHeight = grid.rows[0][1] - grid.rows[0][0];
    var minR = Math.max(5, Math.round(rowHeight * 0.39));
    var maxR = Math.min(20, Math.round(rowHeight * 0.65));
    var stop = Math.min(w, grid.left - 4);
    for (var r = minR; r <= maxR; r++) {
      var rings = Array.from({ length: 28 }, function (_, i) {
        var a = i * Math.PI / 14, c = Math.cos(a), s = Math.sin(a);
        return [r - 0.7, r, r + 0.7, r + 2.8].map(function (n) {
          return Math.round(c * n) + Math.round(s * n) * w;
        });
      });
      for (var y = r + 4; y < h - r - 4; y++) for (var x = r + 4; x < stop - r - 4; x++) {
        var p = y * w + x, t = p - r * w, b = p + r * w;
        if (Math.min(gray[t], gray[t - w], gray[t + w]) > 176 ||
            Math.min(gray[b], gray[b - w], gray[b + w]) > 176 ||
            Math.min(gray[p - r], gray[p - r - 1], gray[p - r + 1]) > 176 ||
            Math.min(gray[p + r], gray[p + r - 1], gray[p + r + 1]) > 176) continue;
        var ring = 0, outside = 0;
        for (var a of rings) {
          if (Math.min(gray[p + a[0]], gray[p + a[1]], gray[p + a[2]]) < 157) ring++;
          if (gray[p + a[3]] < 157) outside++;
        }
        if (ring >= 23 && outside <= 13) candidates.push({ x: x, y: y, r: r, score: ring - outside * 0.8 });
      }
    }
    candidates.sort(function (a, b) { return b.score - a.score; });
    var marks = [];
    for (var circle of candidates) {
      if (circle.score < 25 || marks.length >= 70) break;
      if (!marks.some(function (q) { return Math.hypot(circle.x - q.x, circle.y - q.y) < Math.max(circle.r, q.r); })) {
        marks.push(circle);
      }
    }
    return marks;
  }

  function markSample(raster, mark, inset, shift) {
    var r = mark.r, w = Math.ceil(1.7 * r), h = Math.ceil(r * 1.05);
    var left = Math.round(mark.x - w / 2), top = Math.round(mark.y + shift - h / 2);
    var inner = document.createElement('canvas');
    inner.width = w; inner.height = h;
    var g = inner.getContext('2d'), pixels = g.createImageData(w, h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var px = left + x, py = top + y, j = (y * w + x) * 4;
      var v = Math.hypot(px - mark.x, py - mark.y) <= r - inset ? raster.data[py * raster.w + px] : 255;
      pixels.data[j] = pixels.data[j + 1] = pixels.data[j + 2] = v;
      pixels.data[j + 3] = 255;
    }
    g.putImageData(pixels, 0, 0);
    return crop(inner, [0, w], [0, h], 8, 'contrast(1.4)');
  }

  /** У длинных номеров префикс соприкасается с окружностью. Положение вертикального
   * штриха «1» отделяет однозначный суффикс от двузначного без чтения префикса у рамки. */
  function markLayout(raster, mark) {
    var columns = [];
    for (var x = -5; x <= 1; x++) {
      var ink = 0;
      for (var y = -4; y <= 2; y++) if (raster.data[(mark.y + y) * raster.w + mark.x + x] < 192) ink++;
      columns.push({ x: x, ink: ink });
    }
    var strongest = function (part) { return part.reduce(function (a, b) { return a.ink >= b.ink ? a : b; }); };
    var left = strongest(columns.slice(0, 4)), middle = strongest(columns.slice(4));
    if (left.ink >= 5 && left.ink >= middle.ink + 2) return { long: false, stem: left.x };
    if (middle.ink >= 5 && middle.ink >= left.ink + 2) return { long: true, stem: middle.x };
    return null;
  }

  function suffixSample(raster, mark, layout, inset, shift) {
    var left = Math.max(mark.x, mark.x + layout.stem + (layout.long ? 2 : 5)) + shift;
    var right = mark.x + mark.r;
    var top = mark.y - 5, h = 10, w = right - left;
    if (w < 3) return null;
    var patch = document.createElement('canvas');
    patch.width = w; patch.height = h;
    var g = patch.getContext('2d'), pixels = g.createImageData(w, h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var px = left + x, py = top + y, j = (y * w + x) * 4;
      var v = Math.hypot(px - mark.x, py - mark.y) <= mark.r - inset ? raster.data[py * raster.w + px] : 255;
      pixels.data[j] = pixels.data[j + 1] = pixels.data[j + 2] = v;
      pixels.data[j + 3] = 255;
    }
    g.putImageData(pixels, 0, 0);
    return crop(patch, [0, w], [0, h], 10, 'contrast(1.25)');
  }

  function glyph(raster, left, top, w, h, permit) {
    var values = new Float32Array(w * h), x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (permit && !permit(left + x, top + y)) continue;
      var ink = Math.max(0, (225 - raster.data[(top + y) * raster.w + left + x]) / 225);
      values[y * w + x] = ink;
      if (ink > 0.15) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    if (x1 < x0 || y1 - y0 < 2) return null;
    var out = new Float32Array(160), power = 0;
    for (var j = 0; j < 16; j++) for (var i = 0; i < 10; i++) {
      var u = Math.max(x0, Math.min(x1, x0 + (i + 0.5) * (x1 - x0 + 1) / 10 - 0.5));
      var v = Math.max(y0, Math.min(y1, y0 + (j + 0.5) * (y1 - y0 + 1) / 16 - 0.5));
      var a = Math.floor(u), b = Math.floor(v), c = Math.min(a + 1, x1), d = Math.min(b + 1, y1);
      var row0 = values[b * w + a] * (1 - u + a) + values[b * w + c] * (u - a);
      var row1 = values[d * w + a] * (1 - u + a) + values[d * w + c] * (u - a);
      var p = row0 * (1 - v + b) + row1 * (v - b);
      out[j * 10 + i] = p; power += p * p;
    }
    var norm = Math.sqrt(power);
    if (!norm) return null;
    for (var n = 0; n < out.length; n++) out[n] /= norm;
    return out;
  }

  /** Эталон цифры берём из уже сверенной строки этой же экспликации. */
  function digitTemplates(raster, schedule) {
    var out = Array.from({ length: 10 }, function () { return []; });
    var col = schedule.numberCol;
    schedule.digits.forEach(function (row, i) {
      if (!row) return;
      var projection = new Uint8Array(col[1] - col[0]);
      for (var x = col[0]; x < col[1]; x++) for (var y = row[0]; y < row[1]; y++) {
        if (raster.data[y * raster.w + x] < 198) projection[x - col[0]]++;
      }
      var last = rangeRuns(projection, function (n) { return n >= 2; }, 0)
        .filter(function (span) { return span[1] - span[0] >= 2; }).at(-1);
      if (!last) return;
      var sample = glyph(raster, col[0] + last[0], row[0], last[1] - last[0], row[1] - row[0]);
      if (sample) out[(i + 1) % 10].push(sample);
    });
    return out;
  }

  function suffixScores(raster, mark, layout, templates) {
    var best = new Float32Array(10);
    for (var offset of (layout.long ? [2, 3] : [5, 6])) for (var pad of [0.3, 0.7, 1.1, 1.65]) for (var dy of [-1, 0, 1]) {
      var left = Math.max(mark.x, mark.x + layout.stem + offset), right = mark.x + mark.r;
      if (right - left < 2) continue;
      var current = glyph(raster, left, mark.y - 5 + dy, right - left, 10, function (x, y) {
        return Math.hypot(x - mark.x, y - mark.y) <= mark.r - pad;
      });
      if (!current) continue;
      for (var id = 0; id < 10; id++) for (var reference of templates[id]) {
        var similarity = 0;
        for (var i = 0; i < current.length; i++) similarity += current[i] * reference[i];
        best[id] = Math.max(best[id], similarity);
      }
    }
    return best;
  }

  function matchMarkGroup(candidates, ids) {
    var states = new Map([[0, { score: 0, marks: [] }]]);
    for (var entry of candidates) {
      var next = new Map(states);
      for (var [mask, state] of states) for (var p of entry.options) {
        var index = ids.indexOf(p.no);
        if (index < 0 || (mask & (1 << index))) continue;
        var key = mask | (1 << index), score = state.score + p.score, old = next.get(key);
        if (!old || score > old.score) next.set(key, { score: score, marks: state.marks.concat({ no: p.no, mark: entry.mark }) });
      }
      states = next;
    }
    var ranked = Array.from(states.values()).sort(function (a, b) { return b.marks.length - a.marks.length || b.score - a.score; });
    return ranked[0].marks;
  }

  async function dottedMarks(raster, grid, schedule, recognize) {
    var circles = dottedCircles(raster, grid), candidates = [], rows = schedule.rows;
    if (rows.length >= 20) return [];
    var templates = digitTemplates(raster, schedule);
    var preferred = new Map();
    circles.filter(function (c) { return c.score >= 27.5; }).forEach(function (c) {
      preferred.set(c.r, (preferred.get(c.r) || 0) + 1);
    });
    var common = Array.from(preferred).sort(function (a, b) { return b[1] - a[1]; })[0];
    for (var mark of circles) {
      if (common && (mark.r > common[0] || mark.r < common[0] - 1)) continue;
      var layout = markLayout(raster, mark);
      if (!layout) continue;
      var hints = new Map(), similarities = suffixScores(raster, mark, layout, templates);
      var add = function (no, weight) { hints.set(no, Math.max(hints.get(no) || 0, weight)); };
      var first = layout.long ? 10 : 1, last = Math.min(rows.length, layout.long ? 19 : 9);
      var leading = Array.from({ length: last - first + 1 }, function (_, i) { return similarities[(first + i) % 10]; })
        .sort(function (a, b) { return b - a; });
      if (leading[0] < 0.7) continue;
      for (var [inset, shift, mode] of [[1.45, 0, 7], [2, 0.5, 8]]) {
        var result = await recognize(markSample(raster, mark, inset, shift), mode, true);
        var text = result.text.trim().replace(/\s/g, ''), direct = readDottedNumber(text);
        var row = rows.find(function (p) { return direct ? p.no === direct.no : p.no.replace('.', '') === text; });
        if (row && (Number(row.no.split('.')[1]) >= 10) === layout.long && result.confidence >= 12) {
          add(row.no, result.confidence * 0.22 + (direct ? 8 : 0));
        }
      }
      for (var [inner, offset, psm] of [[0.55, 0, 10], [0.8, 0, 13], [0.55, 1, 10]]) {
        var sample = suffixSample(raster, mark, layout, inner, offset);
        if (!sample) continue;
        var digit = await recognize(sample, psm, true, false, true);
        var parsed = digit.text.trim().match(/^([0-9])\.?$/);
        if (!parsed || digit.confidence < 15) continue;
        var ordinal = Number(parsed[1]) + (layout.long ? 10 : 0);
        if (!rows[ordinal - 1]) continue;
        add(rows[ordinal - 1].no, digit.confidence * 0.19);
      }
      var options = [];
      for (var i = first; i <= last; i++) {
        var no = rows[i - 1].no, similarity = similarities[i % 10], hint = hints.get(no) || 0;
        if (similarity >= 0.76 || hint >= 17) options.push({ no: no, score: similarity * 100 + hint + mark.score * 0.4 });
      }
      if (options.length) candidates.push({ mark: mark, long: layout.long, options: options });
    }
    var short = matchMarkGroup(candidates.filter(function (c) { return !c.long; }), rows.slice(0, 9).map(function (r) { return r.no; }));
    var long = matchMarkGroup(candidates.filter(function (c) { return c.long; }), rows.slice(9).map(function (r) { return r.no; }));
    return short.concat(long).map(function (p) {
      return { no: p.no, x: p.mark.x, y: p.mark.y, r: p.mark.r };
    });
  }

  function planLines(ink, w, h, minimum, pairDistance, thick, opening) {
    var wall = new Uint8Array(ink.length);
    for (var vertical of [false, true]) {
      var length = vertical ? h : w, count = vertical ? w : h;
      var index = vertical ? function (i, j) { return i * w + j; } : function (i, j) { return j * w + i; };
      var lines = Array.from({ length: count }, function () { return []; });
      var samples = new Uint8Array(length);
      for (var j = 0; j < count; j++) {
        for (var i = 0; i < length; i++) {
          samples[i] = ink[index(i, j)] && (!thick || j + 1 < count && ink[index(i, j + 1)]) ? 1 : 0;
        }
        lines[j] = rangeRuns(samples, Boolean, 2).filter(function (run) {
          if (run[1] - run[0] < minimum) return false;
          var dark = 0;
          for (var p = run[0]; p < run[1]; p++) dark += samples[p];
          return dark >= (run[1] - run[0]) * 0.82;
        });
      }
      var faces = lines.map(function (runs, j) {
        if (!pairDistance) return runs;
        return runs.filter(function (run) {
          for (var delta = 3; delta <= pairDistance; delta++) {
            for (var other of [lines[j - delta], lines[j + delta]]) {
              if (other && other.some(function (q) { return Math.min(run[1], q[1]) - Math.max(run[0], q[0]) >= minimum * 0.75; })) return true;
            }
          }
          return false;
        });
      });
      faces.forEach(function (runs, j) {
        for (var run of runs) {
          for (var i = run[0]; i < run[1]; i++) wall[index(i, j)] = 1;
          for (var list of [faces[j - 1], runs, faces[j + 1]]) {
            if (!list) continue;
            for (var next of list) {
              if (next[0] < run[1] || next[0] - run[1] > opening) continue;
              for (var p = run[1]; p < next[0]; p++) wall[index(p, j)] = 1;
            }
          }
        }
      });
    }
    return wall;
  }

  function regionLinks(ids, w, h, count, gap) {
    var links = Array.from({ length: count }, function () { return new Map(); });
    function scan(first, end, step) {
      var previous = 0, last = first;
      for (var i = first; i < end; i += step) {
        var id = ids[i];
        if (!id) continue;
        if (previous && previous !== id && i - last <= step * gap) {
          var len = (links[previous].get(id) || 0) + 1;
          links[previous].set(id, len);
          links[id].set(previous, len);
        }
        previous = id;
        last = i;
      }
    }
    for (var y = 0; y < h; y++) scan(y * w, (y + 1) * w, 1);
    for (var x = 0; x < w; x++) scan(x, w * h, w);
    return links;
  }

  function joinedRegions(regions, links, id, fixed, target, unit, exterior) {
    var initial = regions[id], visited = new Set([String(id)]), found = [];
    var frontier = [{ group: [id], size: initial.pixels.length, box: initial, weak: 0 }];
    for (var step = 0; step < (exterior ? 14 : 6) && frontier.length; step++) {
      var next = [];
      for (var subset of frontier) {
        var compact = subset.size / ((subset.box.x1 - subset.box.x0 + 1) * (subset.box.y1 - subset.box.y0 + 1));
        var ratio = subset.size / target;
        if (ratio >= 0.60 && ratio <= 1.35) {
          var shapeWeight = exterior ? (target < unit * unit * 420 ? 0.59 : 0.14) : 0.24;
          subset.score = Math.abs(Math.log(ratio)) + (1 - compact) * shapeWeight +
            subset.weak * 0.027 + (subset.group.length - 1) * 0.009;
          found.push(subset);
        }
        var near = new Map();
        for (var part of subset.group) for (var [other, edge] of links[part]) {
          if (!fixed.has(other) && !subset.group.includes(other)) near.set(other, (near.get(other) || 0) + edge);
        }
        for (var [other, edge] of near) {
          var r = regions[other], size = subset.size + r.pixels.length;
          var span = Math.sqrt(r.pixels.length);
          if (r.edge || r.pixels.length < unit * unit * 1.85 || size > target * 1.35 ||
              edge < Math.max(unit * (exterior ? 0.88 : 1.25), 0.15 * span)) continue;
          var group = subset.group.concat(other).sort(function (a, b) { return a - b; }), key = group.join(',');
          if (visited.has(key)) continue;
          visited.add(key);
          next.push({ group: group, size: size, weak: subset.weak + 1 - Math.min(1, edge / span),
            box: { x0: Math.min(subset.box.x0, r.x0), y0: Math.min(subset.box.y0, r.y0),
              x1: Math.max(subset.box.x1, r.x1), y1: Math.max(subset.box.y1, r.y1) } });
        }
      }
      function priority(item) { return Math.abs(item.size / target - 1) + item.weak * 0.03; }
      next.sort(function (a, b) { return priority(a) - priority(b); });
      frontier = next.slice(0, 40);
    }
    return found.sort(function (a, b) { return a.score - b.score; }).slice(0, 12);
  }

  function bridgeRegion(pixels, w, h, gap) {
    var grown = pixels.slice();
    function scan(first, end, stride) {
      var last = first - (gap + 1) * stride;
      for (var i = first; i < end; i += stride) {
        if (!pixels[i]) continue;
        if (i - last <= gap * stride) for (var k = last + stride; k < i; k += stride) grown[k] = 1;
        last = i;
      }
    }
    for (var y = 0; y < h; y++) scan(y * w, (y + 1) * w, 1);
    for (var x = 0; x < w; x++) scan(x, w * h, w);
    return grown;
  }

  function exteriorLimit(ink, w, h, from, direction, minRun, wallWidth) {
    var closest = null, edge = direction < 0 ? 0 : w - 1;
    for (var x = from; direction * (edge - x) > 0; x += direction) {
      if (closest != null && Math.abs(closest - x) > wallWidth) break;
      var first = -1, last = -1, count = 0, found = false;
      for (var y = 0; y <= h; y++) {
        var index = y * w + x;
        if (y < h && ink[index] && ink[index + direction]) {
          if (first < 0) first = y;
          last = y;
          count++;
        } else if (first >= 0 && (y === h || y - last > 3)) {
          if (count >= minRun && count >= (last - first + 1) * 0.85) { found = true; break; }
          first = -1;
          count = 0;
        }
      }
      if (found) {
        if (closest == null) closest = x;
        edge = x + direction * wallWidth;
        if (edge < 0 || edge >= w) edge = direction < 0 ? 0 : w - 1;
      }
    }
    return edge;
  }

  function numberedContours(canvas, anchors, ppm) {
    if (anchors.length < 5 || !(ppm > 0)) return null;
    var raster = grayscale(canvas);
    var unit = anchors.reduce(function (s, a) { return s + a.r; }, 0) / anchors.length || ppm / 6;
    var x = Math.max(0, Math.floor(Math.min(...anchors.map(function (a) { return a.x; })) - ppm * 3.4));
    var y = Math.max(0, Math.floor(Math.min(...anchors.map(function (a) { return a.y; })) - ppm * 1.4));
    var w = Math.min(raster.w, Math.ceil(Math.max(...anchors.map(function (a) { return a.x; })) + ppm * 4.2)) - x;
    var h = Math.min(raster.h, Math.ceil(Math.max(...anchors.map(function (a) { return a.y; })) + ppm * 2.8)) - y;
    if (w < 50 || h < 50 || w * h > 3000000) return null;
    var ink = new Uint8Array(w * h), gap = Math.max(3, Math.round(unit / 2));
    for (var row = 0; row < h; row++) for (var col = 0; col < w; col++) {
      ink[row * w + col] = raster.data[(y + row) * raster.w + x + col] < 180 ? 1 : 0;
    }
    var minX = Math.min(...anchors.map(function (a) { return a.x; })) - x;
    var maxX = Math.max(...anchors.map(function (a) { return a.x; })) - x;
    var minY = Math.min(...anchors.map(function (a) { return a.y; }));
    var maxY = Math.max(...anchors.map(function (a) { return a.y; }));
    var longFace = (maxY - minY) * 0.55, side = Math.round(ppm * 0.35);
    var west = exteriorLimit(ink, w, h, Math.max(1, Math.round(minX - side)), -1, longFace, side);
    var east = exteriorLimit(ink, w, h, Math.min(w - 2, Math.round(maxX + side)), 1, longFace, side);
    var options = anchors.map(function () { return []; });
    // Варьируем длину участка стены и ширину проёма: часть стен на скане показана двумя линиями.
    var variants = [
      [22, 16, 70, true], [22, 16, 42, true], [22, 16, 55, true], [28, 16, 58, true],
      [33, 25, 66, true], [45, 0, 42, true], [40, 0, 52, true], [32, 16, 55, false],
      [45, 16, 55, true], [45, 25, 55, true], [65, 0, 56, true], [35, 16, 56, true],
      [55, 0, 76, true], [30, 25, 0, true]
    ];
    var px = function (n) { return Math.round(n * unit / 8); };
    for (var [min, pair, width, thick] of variants) {
      var wall = planLines(ink, w, h, px(min), px(pair), thick, px(width));
      var regions = [null].concat(components(w, h, function (i) { return !wall[i]; }, false));
      var map = new Uint32Array(w * h);
      for (var i = 1; i < regions.length; i++) {
        var r = regions[i];
        r.edge = !r.x0 || !r.y0 || r.x1 === w - 1 || r.y1 === h - 1;
        for (var p of r.pixels) map[p] = i;
      }
      var links = regionLinks(map, w, h, regions.length, gap);
      var seeds = anchors.map(function (a) {
        var ax = Math.round(a.x) - x, ay = Math.round(a.y) - y;
        for (var r = 0; r <= Math.ceil(unit * 1.25); r++) {
          var best = 0;
          for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
            var id = map[(ay + dy) * w + ax + dx];
            if (id && regions[id].pixels.length >= unit * unit * 15 &&
                (!best || regions[id].pixels.length > regions[best].pixels.length)) best = id;
          }
          if (best) return best;
        }
        return 0;
      });
      var seen = new Set(seeds.filter(function (id, index) { return id && seeds.indexOf(id) !== index; }));
      var fixed = new Set(seeds);
      anchors.forEach(function (a, i) {
        var id = seeds[i];
        if (!id || regions[id].edge || seen.has(id)) return;
        var target = (a.physicalM2 || a.m2) * ppm * ppm;
        joinedRegions(regions, links, id, fixed, target, unit, !!a.physicalM2).forEach(function (choice) {
          if (a.physicalM2 && (choice.box.x0 < west || choice.box.x1 > east)) return;
          options[i].push({ choice: choice, parts: choice.group.map(function (id) { return regions[id].pixels; }) });
        });
      });
    }
    var occupied = new Uint8Array(w * h), result = [];
    var order = options.map(function (choices, i) {
      choices.sort(function (a, b) { return a.choice.score - b.choice.score; });
      return { i: i, choices: choices };
    }).sort(function (a, b) { return a.choices.length - b.choices.length; });
    for (var item of order) {
      for (var option of item.choices) {
        var choice = option.choice, cells = option.parts.flat();
        var overlap = cells.reduce(function (n, p) { return n + occupied[p]; }, 0);
        if (overlap > choice.size * 0.055) continue;
        var pixels = new Uint8Array(w * h);
        for (var p of cells) if (!occupied[p]) pixels[p] = 1;
        var filled = bridgeRegion(pixels, w, h, gap);
        var a = anchors[item.i], sx = Math.round(a.x) - x, sy = Math.round(a.y) - y;
        var seed = sy * w + sx;
        if (!filled[seed] && !occupied[seed]) {
          for (var r = 1; r <= Math.ceil(unit) && !filled[seed]; r++) {
            for (var j = -r; j <= r && !filled[seed]; j++) for (var i = -r; i <= r && !filled[seed]; i++) {
              var to = seed + j * w + i;
              if (!filled[to]) continue;
              for (var d = -1; d <= 1; d++) for (var s = 0; s <= r; s++) {
                var p = (sy + Math.round(j * s / r)) * w + sx + Math.round(i * s / r) + d;
                if (!occupied[p]) filled[p] = 1;
              }
            }
          }
        }
        if (!filled[seed]) continue;
        // Обводим только связную часть, содержащую марку. Соседние обрывки в контур не попадают.
        var region = [seed], done = new Uint8Array(w * h), first = seed;
        done[seed] = 1;
        for (var t = 0; t < region.length; t++) {
          var p = region[t];
          first = Math.min(first, p);
          for (var q of [p - 1, p + 1, p - w, p + w]) {
            if (filled[q] && !done[q] && !occupied[q]) { done[q] = 1; region.push(q); }
          }
        }
        if (region.length < choice.size * 0.92) continue;
        for (var p of region) occupied[p] = 1;
        result.push({ no: a.no, first: first, pixels: done });
        break;
      }
    }
    return { x: x, y: y, w: w, h: h, contours: result };
  }

  window.PlanExplicationOcr = {
    numberedContours: numberedContours,
    read: async function (canvas, recognize) {
      var raster = grayscale(canvas);
      var rules = horizontalRules(raster, Math.max(30, Math.round(raster.w * 0.055)));
      var grid = dottedGrid(raster, rules);
      if (grid) {
        var numbered = await readDottedGrid(canvas, raster, grid, recognize);
        if (numbered) {
          var anchors = await dottedMarks(raster, grid, numbered, recognize);
          return { rows: numbered.rows, total: numbered.total, numberedGrid: true, anchors: anchors,
            width: canvas.width, height: canvas.height };
        }
      }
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
