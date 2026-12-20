 
(function () {
  function runs(size, test, min) {
    var out = [], start = -1;
    for (var i = 0; i <= size; i++) {
      if (i < size && test(i)) { if (start < 0) start = i; }
      else if (start >= 0) {
        if (i - start >= min) out.push([start, i]);
        start = -1;
      }
    }
    return out;
  }

  function raster(canvas) {
    var w = canvas.width, h = canvas.height;
    var rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    var gray = new Uint8Array(w * h), colors = new Map(), wall = new Uint8Array(w * h);
    for (var i = 0; i < gray.length; i++) {
      var p = i * 4, r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
      gray[i] = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
      if (b - r < 15 || g - r < 7 || b - g < 3 || b > 247 || r < 110) continue;
      var color = (r << 16) | (g << 8) | b;
      colors.set(color, (colors.get(color) || 0) + 1);
    }
    var count = 0, selected = 0;
    colors.forEach(function (n, color) { if (n > count) { count = n; selected = color; } });
    if (count < gray.length * 0.015) return null;
    var rgb = [selected >> 16, (selected >> 8) & 255, selected & 255];
    for (var j = 0; j < gray.length; j++) {
      var q = j * 4;
      if (rgb.every(function (v, d) { return Math.abs(v - rgba[q + d]) <= 10; })) wall[j] = 1;
    }
    return { w: w, h: h, gray: gray, wall: wall };
  }

  function circleScore(pic, x, y, radius) {
    var sum = 0;
    for (var i = 0; i < 24; i++) {
      var angle = i * Math.PI / 12, best = 255;
      for (var off = -1; off <= 1; off++) {
        var sx = Math.round(x + Math.cos(angle) * (radius + off));
        var sy = Math.round(y + Math.sin(angle) * (radius + off));
        best = Math.min(best, pic.gray[sy * pic.w + sx]);
      }
      if (best < 190) sum += 0.7 + 0.3 * (255 - best) / 255;
    }
    return sum / 24;
  }

  function circleMarks(pic) {
    var w = pic.w, h = pic.h, gray = pic.gray;
    var seen = new Uint8Array(gray.length), queue = new Int32Array(gray.length), components = [];
    for (var p = 0; p < gray.length; p++) {
      if (seen[p] || gray[p] >= 190) continue;
      seen[p] = 1; queue[0] = p;
      var tail = 1, x0 = w, x1 = 0, y0 = h, y1 = 0;
      for (var j = 0; j < tail; j++) {
        var k = queue[j], x = k % w, y = (k / w) | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            var nx = x + dx, ny = y + dy, next = ny * w + nx;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h || seen[next] || gray[next] >= 190) continue;
            seen[next] = 1; queue[tail++] = next;
          }
        }
      }
      var ww = x1 - x0, hh = y1 - y0, rad = (ww + hh) / 4;
      if (rad < 8 || rad > Math.min(w, h) * 0.045 || Math.abs(ww - hh) > 2 ||
          x0 < 2 || y0 < 2 || x1 > w - 3 || y1 > h - 3 || tail > ww * hh * 0.32) continue;
      var score = circleScore(pic, (x0 + x1) / 2, (y0 + y1) / 2, rad);
      if (score > 0.76) components.push({ x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2), r: Math.round(rad), score: score, isolated: true });
    }
    var sizes = components.map(function (m) { return m.r; });
    var common = sizes.filter(function (r) {
      return sizes.filter(function (s) { return Math.abs(s - r) <= 1; }).length >= 2;
    }).sort(function (a, b) { return a - b; });
    if (!common.length) return [];
    var radius = Math.round(common[Math.floor(common.length / 2)]), marks = [];
    
    for (var cy = radius + 2; cy < h - radius - 2; cy++) {
      for (var cx = radius + 2; cx < w - radius - 2; cx++) {
        if (gray[(cy - radius) * w + cx] > 208 && gray[(cy - radius + 1) * w + cx] > 208 &&
            gray[(cy - radius - 1) * w + cx] > 208) continue;
        var score = circleScore(pic, cx, cy, radius);
        if (score >= 0.73) marks.push({ x: cx, y: cy, r: radius, score: score });
      }
    }
    var distinct = components.filter(function (m) { return Math.abs(m.r - radius) <= 1; });
    marks.sort(function (a, b) { return b.score - a.score; }).forEach(function (m) {
      if (!distinct.some(function (q) { return Math.hypot(m.x - q.x, m.y - q.y) < radius; })) distinct.push(m);
    });
    return distinct.length <= 30 ? distinct : [];
  }

  function wallBands(pic, horizontal) {
    var span = horizontal ? pic.w : pic.h, size = horizontal ? pic.h : pic.w;
    var counts = new Int32Array(size);
    for (var a = 0; a < size; a++) {
      var row = runs(span, function (v) { return pic.wall[horizontal ? a * pic.w + v : v * pic.w + a]; },
        horizontal && (a < size * 0.07 || a > size * 0.93) ? 1 : Math.max(14, Math.round(span * 0.06)));
      row.forEach(function (r) { counts[a] += r[1] - r[0]; });
    }
    return runs(size, function (a) { return counts[a] >= span * 0.07; }, 3);
  }

  function roomBoxes(pic, marks) {
    var cols = wallBands(pic, false), rows = wallBands(pic, true), out = [];
    marks.forEach(function (m) {
      var left = cols.findLast(function (r) { return r[1] < m.x - m.r; });
      var right = cols.find(function (r) { return r[0] > m.x + m.r; });
      if (!left || !right) return;
      var x0 = left[1], x1 = right[0];
      var across = rows.filter(function (r, index) {
        var ink = 0, outerLine = 0;
        for (var y = Math.max(0, r[0] - 1); y <= Math.min(pic.h - 1, r[1]); y++) {
          var dark = 0;
          for (var x = x0; x < x1; x++) {
            if (y >= r[0] && y < r[1]) ink += pic.wall[y * pic.w + x];
            if (pic.gray[y * pic.w + x] < 170) dark++;
          }
          outerLine = Math.max(outerLine, dark / (x1 - x0));
        }
        return ink >= (r[1] - r[0]) * (x1 - x0) * 0.28 ||
          ((index === 0 || index === rows.length - 1) && outerLine >= 0.72);
      });
      var top = across.findLast(function (r) { return r[1] < m.y - m.r; });
      var bottom = across.find(function (r) { return r[0] > m.y + m.r; });
      if (!top || !bottom) return;
      var y0 = top[1], y1 = bottom[0];
      if (marks.filter(function (q) { return x0 < q.x && q.x < x1 && y0 < q.y && q.y < y1; }).length !== 1) return;
      out.push({ mark: m, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], px2: (x1 - x0) * (y1 - y0) });
    });
    return out;
  }

  function numberSample(pic, mark) {
    var cx = mark.x, cy = mark.y, r = mark.r;
    var left = cx - r + (mark.isolated ? 2 : 4), top = cy - Math.ceil(r * 0.30), bottom = cy + Math.ceil(r * 0.34);
    var line = runs(bottom - top, function (i) {
      var ink = 0;
      for (var x = cx - Math.floor(r * 0.65); x <= cx + Math.floor(r * 0.66); x++) {
        if (pic.gray[(top + i) * pic.w + x] < 194) ink++;
      }
      return ink >= 2;
    }, 3).sort(function (a, b) { return (b[1] - b[0]) - (a[1] - a[0]); })[0];
    if (!line || line[1] - line[0] > r * 0.60) return null;
    bottom = top + line[1]; top += line[0];
    
    var space = runs(2 * r, function (i) {
      var x = cx - r + i;
      for (var y = top; y < bottom; y++) if (pic.gray[y * pic.w + x] < 204) return false;
      return true;
    }, 1).filter(function (s) { return s[0] >= r - 2 && s[0] <= r + 4; });
    if (!space.length) return null;
    var right = cx - r + space[0][0], x0 = right, x1 = left, y0 = bottom, y1 = top;
    var unitColumns = 0;
    for (var unit = cx - r + space[0][1]; unit <= cx + r - 2; unit++) {
      var n = 0;
      for (var uy = top; uy < bottom; uy++) if (pic.gray[uy * pic.w + unit] < 185) n++;
      if (n >= 2) unitColumns++;
    }
    if (unitColumns < 4) return null;
    for (var yy = top; yy < bottom; yy++) {
      for (var xx = left; xx < right; xx++) if (pic.gray[yy * pic.w + xx] < 187) {
        x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy);
      }
    }
    var w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < 4 || h < 4) return null;
    var ink = new Float32Array(w * h);
    for (var y2 = 0; y2 < h; y2++) {
      for (var x2 = 0; x2 < w; x2++) ink[y2 * w + x2] = 1 - pic.gray[(y0 + y2) * pic.w + x0 + x2] / 255;
    }
    return { w: w, h: h, x: x0, y: y0, ink: ink };
  }

  async function scaleVotes(canvas, sample, recognize) {
    var t = document.createElement('canvas'), zoom = Math.min(12, Math.ceil(60 / sample.h));
    t.width = (sample.w + 4) * zoom; t.height = (sample.h + 4) * zoom;
    var g = t.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, t.width, t.height);
    g.drawImage(canvas, sample.x, sample.y, sample.w, sample.h, zoom * 2, zoom * 2, sample.w * zoom, sample.h * zoom);
    var out = [];
    for (var mode of [7, 8, 13]) {
      var r = await recognize(t, mode), s = r.text.trim().replace(/\s/g, '').replace(',', '.');
      if (/^\d{1,3}\.\d{1,2}$/.test(s)) out.push(+s);
      if (/^\d{2,4}$/.test(s)) out.push(+s / 10, +s / 100);
    }
    return Array.from(new Set(out.filter(function (a) { return a >= 0.9 && a <= 300; })));
  }

  function estimateScale(rooms) {
    var votes = rooms.map(function (r) { return r.votes.map(function (a) { return Math.sqrt(r.px2 / a); }); });
    var best = [];
    votes.flat().forEach(function (p) {
      var near = votes.map(function (list) {
        return list.reduce(function (a, b) { return Math.abs(a - p) < Math.abs(b - p) ? a : b; }, Infinity);
      }).filter(function (x) { return Math.abs(x / p - 1) < 0.055; });
      if (near.length > best.length) best = near;
    });
    if (best.length < Math.max(3, Math.ceil(rooms.length / 2))) return 0;
    best.sort(function (a, b) { return a - b; });
    return best[Math.floor(best.length / 2)];
  }

   
 
  function glyphInk(ctx, text, font) {
    ctx.font = font;
    var m = ctx.measureText(text), w = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 2;
    var h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 2;
    ctx.clearRect(0, 0, w, h);
    ctx.fillText(text, 1 + m.actualBoundingBoxLeft, 1 + m.actualBoundingBoxAscent);
    var rgba = ctx.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (!rgba[(y * w + x) * 4 + 3]) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    var width = x1 - x0 + 1, height = y1 - y0 + 1, stride = width + 1;
    var sums = new Float32Array(stride * (height + 1));
    for (var yy = 0; yy < height; yy++) {
      var row = 0;
      for (var xx = 0; xx < width; xx++) {
        row += rgba[((yy + y0) * w + xx + x0) * 4 + 3] / 255;
        sums[(yy + 1) * stride + xx + 1] = sums[yy * stride + xx + 1] + row;
      }
    }
    return { sums: sums, w: width, h: height };
  }

  function averageGlyph(glyph, width, height) {
    var out = new Float32Array(width * height), sx = glyph.w / width, sy = glyph.h / height, stride = glyph.w + 1;
    function integral(x, y) {
      var ix = Math.floor(x), iy = Math.floor(y), dx = x - ix, dy = y - iy;
      var a = ix + iy * stride, right = ix < glyph.w ? 1 : 0, down = iy < glyph.h ? stride : 0, s = glyph.sums;
      return (s[a] * (1 - dx) + s[a + right] * dx) * (1 - dy) +
        (s[a + down] * (1 - dx) + s[a + down + right] * dx) * dy;
    }
    for (var y = 0; y < height; y++) for (var x = 0; x < width; x++) {
      var x0 = x * sx, y0 = y * sy, x1 = Math.min(glyph.w, (x + 1) * sx), y1 = Math.min(glyph.h, (y + 1) * sy);
      out[y * width + x] = (integral(x1, y1) - integral(x0, y1) - integral(x1, y0) + integral(x0, y0)) / (sx * sy);
    }
    return out;
  }

  function matchNumber(sample, expected, high) {
    var a = high.getContext('2d', { willReadFrequently: true });
    var sw = sample.w, sh = sample.h, best = { score: 0 }, second = 0;
    var text = function (n) { return String(n / 100).replace('.', ','); };
    var within = expected * 0.10;
    for (var cents = Math.max(90, Math.round((expected - within) * 100)); cents <= Math.round((expected + within) * 100); cents++) {
      if (!(cents % 100)) continue;
      var s = text(cents), precision = s.length - s.indexOf(',') - 1;
      var digits = s.length - 1;
      if (precision > 1 && sw / sh < (digits === 3 ? 2.34 : 2.75)) continue;
      var score = 0;
      for (var font of ['Arial', 'Tahoma', 'Verdana', 'Segoe UI', 'Calibri', 'bold Arial']) {
        var glyph = glyphInk(a, s, font.startsWith('bold ') ? 'bold 80px ' + font.slice(5) : '80px ' + font);
        for (var dw of [-1, 0, 1]) for (var dh of [-1, 0, 1]) {
          var tw = sw + dw, th = sh + dh;
          var alpha = averageGlyph(glyph, tw, th);
          for (var dx of [-1, 0, 1]) for (var dy of [-1, 0, 1]) {
            var both = 0, union = 0;
            for (var y = 0; y < sh; y++) for (var x = 0; x < sw; x++) {
              var sx = x - dx, sy = y - dy;
              var v = sx >= 0 && sx < tw && sy >= 0 && sy < th ? alpha[sy * tw + sx] : 0;
              var ink = sample.ink[y * sw + x];
              both += Math.min(v, ink); union += Math.max(v, ink);
            }
            if (union) score = Math.max(score, both / union);
          }
        }
      }
      if (score > best.score) { second = best.score; best = { score: score, value: cents / 100 }; }
      else if (score > second) second = score;
    }
    return best.score >= 0.56 && best.score - second >= 0.006 ? best.value : 0;
  }

  
  
  
  async function scaleByEdges(canvas, pic, marks, recognize) {
    var isolated = marks.filter(function (m) { return m.isolated; });
    if (isolated.length < 3 || isolated.length > 20 || isolated[0].r > 24) return null;
    var rooms = roomBoxes(pic, marks.filter(function (m) { return m.isolated || m.score >= 0.84; }));
    var votes = [], tile = document.createElement('canvas');
    for (var room of rooms) {
      var x = room.pts[0][0], y = room.pts[0][1], right = room.pts[2][0], bottom = room.pts[2][1];
      var h = Math.round(room.mark.r * 1.15), pad = Math.max(2, Math.round(h / 8));
      if (Math.min(right - x, bottom - y) < 3 * h) continue;
      for (var side of ['top', 'bottom', 'left']) {
        var vertical = side === 'left', span = vertical ? bottom - y : right - x;
        var w = span - 2 * pad, zoom = Math.ceil(50 / h);
        tile.width = w * zoom + 20; tile.height = h * zoom + 20;
        var g = tile.getContext('2d');
        g.fillStyle = 'white'; g.fillRect(0, 0, tile.width, tile.height);
        g.filter = 'contrast(220%)';
        if (vertical) { g.translate(tile.width, 0); g.rotate(Math.PI / 2); }
        var sw = vertical ? h : w, sh = vertical ? w : h;
        g.drawImage(canvas, x + pad, side === 'bottom' ? bottom - pad - h : y + pad,
          sw, sh, 10, 10, sw * zoom, sh * zoom);
        var text = (await recognize(tile, 7)).text.trim();
        if (!/^[1-9]\d{2}$/.test(text)) continue;
        var ppm = span * 100 / Number(text);
        if (Math.max(pic.w, pic.h) / ppm < 5 || Math.max(pic.w, pic.h) / ppm > 60) continue;
        votes.push({ room: room, vertical: vertical, ppm: ppm });
      }
    }
    var best = [];
    votes.forEach(function (v) {
      var group = votes.filter(function (q) { return Math.abs(q.ppm / v.ppm - 1) <= 0.06; });
      if (group.length > best.length) best = group;
    });
    if (best.length < 4 || new Set(best.map(function (q) { return q.room; })).size < 3 ||
        !best.some(function (q) { return q.vertical; }) || !best.some(function (q) { return !q.vertical; })) return null;
    var ppm = best.reduce(function (sum, v) { return sum + v.ppm; }, 0) / best.length;
    return { ppm: ppm, edgeCount: best.length, rooms: rooms.map(function (r) {
      return { pts: r.pts, label: { x: r.mark.x, y: r.mark.y, name: '', scan: true } };
    }) };
  }

  
  
  
  
  function addEnclosedRooms(pic, geometry) {
    if (!geometry || geometry.rooms.length < 3) return geometry;
    var ppm = geometry.ppm, cols = wallBands(pic, false);
    var widths = cols.map(function (r) { return r[1] - r[0]; }).sort(function (a, b) { return a - b; });
    var t = widths[widths.length >> 1];
    if (!t || t < 0.09 * ppm || t > 0.5 * ppm || cols.length > 32) return geometry;
    
    var rows = runs(pic.h, function (y) {
      var line = runs(pic.w, function (x) { return pic.wall[y * pic.w + x]; }, Math.max(t * 1.6, ppm * 0.44));
      return line.some(function (s) { return s[1] - s[0] > t * 1.7; });
    }, Math.ceil(t * 0.55));
    
    var outer = wallBands(pic, true);
    if (!outer.length) return geometry;
    [outer[0], outer[outer.length - 1]].forEach(function (b) {
      if (!rows.some(function (r) { return r[0] < b[1] && r[1] > b[0]; })) rows.push(b);
    });
    rows.sort(function (a, b) { return a[0] - b[0]; });
    if (rows.length > 32) return geometry;

    var cache = new Map();
    function coverage(band, from, to, horizontal, outside) {
      var key = [band[0], from, to, horizontal, outside].join('/');
      if (cache.has(key)) return cache.get(key);
      var n = 0, stroke = 0;
      for (var a = band[0] - 2; a < band[1] + 2; a++) {
        var dark = 0;
        for (var b = from; b < to; b++) {
          var k = horizontal ? a * pic.w + b : b * pic.w + a;
          if (a >= band[0] && a < band[1]) n += pic.wall[k];
          if (pic.gray[k] < 155) dark++;
        }
        stroke = Math.max(stroke, dark / (to - from));
      }
      
      var value = outside && stroke > 0.85 ? 1 : n / ((to - from) * (band[1] - band[0]));
      cache.set(key, value);
      return value;
    }
    function bounded(bands, i, j, a, b, horizontal) {
      var left = coverage(bands[i], a, b, horizontal, i === 0);
      var right = coverage(bands[j], a, b, horizontal, j === bands.length - 1);
      if (Math.min(left, right) < 0.33 || Math.max(left, right) < 0.84) return false;
      for (var k = i + 1; k < j; k++) {
        if (coverage(bands[k], a, b, horizontal, false) > 0.3) return false;
      }
      return true;
    }
    var boxes = geometry.rooms.map(function (r) { return [r.pts[0][0], r.pts[0][1], r.pts[2][0], r.pts[2][1]]; });
    var candidates = [];
    for (var l = 0; l < cols.length - 1; l++) for (var r = l + 1; r < cols.length; r++) {
      var x0 = cols[l][1], x1 = cols[r][0];
      if (x1 - x0 < ppm * 1.4) continue;
      for (var u = 0; u < rows.length - 1; u++) for (var d = u + 1; d < rows.length; d++) {
        var y0 = rows[u][1], y1 = rows[d][0], m2 = (y1 - y0) * (x1 - x0) / (ppm * ppm);
        if (y1 - y0 < ppm * 1.4 || m2 < 4 || m2 > 120) continue;
        if (boxes.some(function (b) { return x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]; })) continue;
        if (bounded(rows, u, d, x0, x1, true) && bounded(cols, l, r, y0, y1, false))
          candidates.push([x0, y0, x1, y1]);
      }
    }
    candidates.forEach(function (b) {
      if (candidates.some(function (q) { return q !== b && q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]; })) return;
      geometry.rooms.push({ pts: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]],
        unmarked: true, label: { name: '', x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 } });
    });
    return geometry;
  }

  window.PlanCircledAreas = {
    read: async function (canvas, recognize) {
      var pic = raster(canvas);
      if (!pic) return null;
      var marks = circleMarks(pic);
      var fallback = async function () { return addEnclosedRooms(pic, await scaleByEdges(canvas, pic, marks, recognize)); };
      var readable = marks.filter(function (m) {
        m.sample = numberSample(pic, m);
        return m.sample;
      });
      if (readable.length < 3) return fallback();
      var rooms = roomBoxes(pic, readable);
      if (rooms.length < 3) return fallback();
      for (var r of rooms) {
        r.sample = r.mark.sample;
        r.votes = await scaleVotes(canvas, r.sample, recognize);
      }
      var ppm = estimateScale(rooms);
      if (!ppm) return fallback();
      var high = document.createElement('canvas');
      high.width = 400; high.height = 120;
      for (var q of rooms) {
        q.m2 = matchNumber(q.sample, q.px2 / (ppm * ppm), high);
        if (!q.m2) return fallback();
      }
      var scales = rooms.map(function (r) { return Math.sqrt(r.px2 / r.m2); }).sort(function (a, b) { return a - b; });
      ppm = scales[Math.floor(scales.length / 2)];
      if (scales.some(function (r) { return Math.abs(r / ppm - 1) > 0.047; })) return fallback();
      return addEnclosedRooms(pic, { ppm: ppm, rooms: rooms.map(function (r) {
        return { pts: r.pts, label: { m2: r.m2, x: r.mark.x, y: r.mark.y, name: '', scan: true } };
      }) });
    }
  };
})();
