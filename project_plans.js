 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {
  'use strict';

  var AVAIL = { x0: 100, y0: 24, x1: 405, y1: 266 };  
  
  
  var COLT = { tp: '#ff8000', rad: '#d22222', boiler: '#5577aa', wc: '#0b7285', cold: '#7a7a7a', room: '#8a94a6' };
  var NAMES = { tp: 'Тёплый пол', rad: 'Радиаторы', boiler: 'Котельная', wc: 'Санузел', cold: 'Без обогрева', room: 'Помещение' };

  function n(v) { return Math.round(v * 100) / 100; }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function txt(x, y, s, o) {
    o = o || {};
    var a = ' x="' + n(x) + '" y="' + n(y) + '" font-size="' + (o.size || 3.68) + '"';
    if (o.anchor) a += ' text-anchor="' + o.anchor + '"';
    if (o.fill) a += ' style="fill:' + o.fill + '"';
    return '<text' + a + '>' + esc(s) + '</text>';
  }
  function polyPts(pts, X, Y) {
    return pts.map(function (p) { return n(X(p[0])) + ',' + n(Y(p[1])); }).join(' ');
  }
  function centroid(pts) {
    var x = 0, y = 0;
    pts.forEach(function (p) { x += p[0]; y += p[1]; });
    return [x / pts.length, y / pts.length];
  }
  function areaM2(z, f) {
    var s = 0, m = f.pxPerM || 1;
    for (var i = 0; i < z.pts.length; i++) {
      var a = z.pts[i], b = z.pts[(i + 1) % z.pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s / 2) / (m * m);
  }
  
  
  function perimM(z, f) {
    var s = 0, m = f.pxPerM || 1;
    for (var i = 0; i < z.pts.length; i++) {
      var a = z.pts[i], b = z.pts[(i + 1) % z.pts.length];
      s += Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
    }
    return s / m;
  }
  function bbox(pts) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    pts.forEach(function (p) {
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    });
    return [x0, y0, x1, y1];
  }

   
 
  function fit(f, box) {
    var B = box || AVAIL;
    var s = Math.min((B.x1 - B.x0) / f.w, (B.y1 - B.y0) / f.h);
    var ox = B.x0 + ((B.x1 - B.x0) - f.w * s) / 2;
    var oy = B.y0 + ((B.y1 - B.y0) - f.h * s) / 2;
    return {
      s: s, ox: ox, oy: oy,
      X: function (px) { return ox + px * s; },
      Y: function (px) { return oy + px * s; }
    };
  }


   
 
 
 
 
 
  function fitContent(f, box) {
    var g = f.geom, pts = [], noWalls = !g || !(g.walls || []).length;
    if (!f.pxPerM || (noWalls && !(f.zones || []).some(function (z) { return z.pts && z.pts.length > 2; }))) return fit(f, box);
    if (!noWalls) g.walls.forEach(function (pl) { pl.forEach(function (p) { pts.push(p); }); });
    (f.zones || []).forEach(function (z) { (z.pts || []).forEach(function (p) { pts.push(p); }); });
    (f.rads || []).forEach(function (r) { pts.push([r.x, r.y]); });
    if (f.coll) pts.push([f.coll.x, f.coll.y]);
    var b = bbox(pts), pad = 0.35 * f.pxPerM;
    var bx0 = b[0] - pad, by0 = b[1] - pad, bw = b[2] - b[0] + 2 * pad, bh = b[3] - b[1] + 2 * pad;
    var B = box || AVAIL;
    var sc = Math.min((B.x1 - B.x0) / bw, (B.y1 - B.y0) / bh);
    var ox = B.x0 + ((B.x1 - B.x0) - bw * sc) / 2 - bx0 * sc;
    var oy = B.y0 + ((B.y1 - B.y0) - bh * sc) / 2 - by0 * sc;
    return {
      s: sc, ox: ox, oy: oy,
      
      clip: noWalls ? B : null,
      X: function (px) { return ox + px * sc; },
      Y: function (px) { return oy + px * sc; }
    };
  }

  function imageTag(f, t, op) {
    
    
    
    var href = String(f.img || '').replace(/&/g, '&amp;');
    var im = '<image x="' + n(t.ox) + '" y="' + n(t.oy) + '" width="' + n(f.w * t.s) +
      '" height="' + n(f.h * t.s) + '" preserveAspectRatio="none"' +
      (op ? ' opacity="' + op + '"' : '') + ' href="' + href + '"/>';
    if (!t.clip) return im;
    var C = t.clip;
    return '<svg x="' + n(C.x0) + '" y="' + n(C.y0) + '" width="' + n(C.x1 - C.x0) + '" height="' + n(C.y1 - C.y0) +
      '" viewBox="' + n(C.x0) + ' ' + n(C.y0) + ' ' + n(C.x1 - C.x0) + ' ' + n(C.y1 - C.y0) + '" overflow="hidden">' + im + '</svg>';
  }

  function legend(rows, Lx, Ty) {
    var o = [];
    rows.forEach(function (r, i) {
      var y = Ty + i * 6.4;
      o.push('<rect x="' + n(Lx) + '" y="' + n(y) + '" width="5" height="4" style="fill:' +
        r[1] + ';fill-opacity:0.5;stroke:' + r[1] + ';stroke-width:0.3"/>');
      o.push(txt(Lx + 7, y + 3.2, r[0], { size: 3.3 }));
    });
    return o.join('');
  }

  function title(s) {
    return txt(217.5, 14.8, s, { size: 7.36, anchor: 'middle' });
  }

   
 
 
 
 
 
 
 
  function labelPlacer() {
    var boxes = [];
    var over = function (b) {
      var s = 0;
      boxes.forEach(function (c) {
        var w = Math.min(b[2], c[2]) - Math.max(b[0], c[0]), h = Math.min(b[3], c[3]) - Math.max(b[1], c[1]);
        if (w > 0 && h > 0) s += w * h;
      });
      return s;
    };
    return {
      add: function (b) { boxes.push(b); },
      place: function (cands) {
        var best = null, bs = Infinity;
        for (var i = 0; i < cands.length; i++) {
          var s = over(cands[i]) + (cands[i].pen || 0);
          if (s === 0) { best = cands[i]; break; }
          if (s < bs) { bs = s; best = cands[i]; }
        }
        if (best) boxes.push(best);
        return best;
      }
    };
  }
   
  function textW(s, size) { return String(s).length * size * 0.5; }

   
 
 
 
  function fixtureBox(q, t, ppmS, minHalf) {
    var W = (q.w || (FIXT[q.t] || [])[2] || 500) / 2000 * ppmS;
    var D = (q.d || (FIXT[q.t] || [])[3] || 500) / 2000 * ppmS;
    var a = ((q.ang || 0) % 180 + 180) % 180, c = Math.abs(Math.cos(a * Math.PI / 180)), s = Math.abs(Math.sin(a * Math.PI / 180));
    var hx = Math.max(W * c + D * s, minHalf || 0), hy = Math.max(W * s + D * c, minHalf || 0);
    var X = t.X(q.x), Y = t.Y(q.y);
    return [X - hx, Y - hy, X + hx, Y + hy];
  }

   
  function floorBody(f, num) {
    var t = fit(f), o = [];
    o.push(imageTag(f, t));
    o.push('<defs><pattern id="tpH' + num + '" width="2.4" height="2.4" patternUnits="userSpaceOnUse"' +
      ' patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.4"' +
      ' style="stroke:' + COLT.tp + ';stroke-width:0.45"/></pattern></defs>');
    var used = {};
    
    
    
    
    var groups = [];
    (f.zones || []).forEach(function (z) {
      var col = COLT[z.type]; used[z.type] = 1;
      var fill = z.type === 'tp' ? 'url(#tpH' + num + ')'
        : z.type === 'boiler' ? 'rgba(85,119,170,0.18)'
        : z.type === 'cold' ? '#ffffff' : 'none';     
      o.push('<polygon points="' + polyPts(z.pts, t.X, t.Y) + '" style="fill:' + fill +
        ';stroke:' + col + ';stroke-width:0.5' +
        (z.type === 'rad' ? ';stroke-dasharray:2.2,1.2' : '') + '"/>');
      var c = centroid(z.pts), X = t.X(c[0]), Y = t.Y(c[1]), a = areaM2(z, f);
      var g = null;
      groups.forEach(function (q) {
        if (!g && Math.hypot(q.X - X, q.Y - Y) < 3 && Math.abs(q.a - a) <= Math.max(0.3, 0.05 * a)) g = q;
      });
      if (!g) { g = { X: X, Y: Y, a: a, types: [], name: '' }; groups.push(g); }
      if (g.types.indexOf(z.type) < 0) g.types.push(z.type);
      if (z.name && z.name !== NAMES[z.type] && !g.name) g.name = z.name;
    });
    var PRI = { boiler: 0, wc: 1, tp: 2, rad: 3 };
    var lp = labelPlacer();
    groups.forEach(function (g) {
      g.types.sort(function (p, q) { return (p in PRI ? PRI[p] : 9) - (q in PRI ? PRI[q] : 9); });
      
      if (g.types.some(function (k) { return NAMES[k] === g.name; })) g.name = '';
      var label = (g.name ? g.name + ' — ' : '') + g.types.map(function (k) { return NAMES[k]; }).join(', ') +
        ', ' + g.a.toFixed(1) + ' м²';
      var w = label.length * 1.72, col = COLT[g.types[0]];
      var cands = [0, 5.4, -5.4, 10.8, -10.8].map(function (dy) {
        var b = [g.X - w / 2, g.Y + dy - 2.6, g.X + w / 2, g.Y + dy + 2]; b.dy = dy; return b;
      });
      var b = lp.place(cands);
      o.push('<rect x="' + n(b[0]) + '" y="' + n(b[1]) + '" width="' + n(w) + '" height="4.6" rx="0.8" style="fill:#ffffff;fill-opacity:0.82"/>');
      o.push(txt(g.X, g.Y + b.dy + 0.9, label, { size: 3.1, anchor: 'middle', fill: col }));
    });
    
    (f.rads || []).forEach(function (r) {
      used.rad = 1;
      var wl = r.w * t.s, hl = Math.max(1.1, 0.14 * (f.pxPerM || 100) * t.s);
      var g = '<g transform="translate(' + n(t.X(r.x)) + ',' + n(t.Y(r.y)) + ') rotate(' + (r.ang || 0) + ')">';
      g += '<rect x="' + n(-wl / 2) + '" y="' + n(-hl / 2) + '" width="' + n(wl) + '" height="' + n(hl) +
        '" style="fill:rgba(210,34,34,0.3);stroke:#d22222;stroke-width:0.35"/>';
      for (var s2 = -2; s2 <= 2; s2++) {
        var xs = s2 * wl / 5.6;
        g += '<line x1="' + n(xs) + '" y1="' + n(-hl / 2) + '" x2="' + n(xs) + '" y2="' + n(hl / 2) +
          '" style="stroke:#d22222;stroke-width:0.25"/>';
      }
      o.push(g + '</g>');
    });
    if (f.coll) collectorMark(f.coll, t, f, o);
    var rows = Object.keys(used).map(function (k) { return [NAMES[k], COLT[k]]; });
    if (rows.length) {
      o.push(txt(30, 226, 'Условные обозначения', { size: 4.2 }));
      o.push(legend(rows, 30, 230));
    }
    var scale = f.pxPerM ? Math.round(1000 / (f.pxPerM * t.s)) : 0;
    if (scale) o.push(txt(30, 260, 'Масштаб печати ~1:' + scale + ' (лист А3)', { size: 3.3 }));
    o.push(txt(228, 273.8, 'Зоны нанесены в редакторе планов heatcalc.ru по подложке заказчика.', { size: 3.0 }));
    return o.join('');
  }

  function pip(p, pts) {  
    var inn = false;
    for (var a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      if ((pts[a][1] > p[1]) !== (pts[b][1] > p[1]) &&
          p[0] < (pts[b][0] - pts[a][0]) * (p[1] - pts[a][1]) / (pts[b][1] - pts[a][1]) + pts[a][0])
        inn = !inn;
    }
    return inn;
  }

  function lenPoly(pts) {
    var s = 0;
    for (var i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return s;
  }

  
  
  
  
  
  
  
  
  
  

  var CELL_M = 0.1;           
  var SNAKE_BELOW_M = 1.2;    
  var LEAD_PIPE_M = 0.035;    
  var MIN_RECT_M2 = 0.5;      
  
  var SIDE_RECT_M2 = 1.0, SIDE_RECT_MIN_W = 0.5;
  
  var SIDE_LOOP_MIN_M = 12;
  
  var POLY_ON = true, POLY_MAX_M2 = 45;
  
  
  
  var POLY_VOID_M = 0.25, POLY_VOID_MAX = 0.05;
  
  
  
  var SLAB_GAP = 1;
  var MAX_LOOP_M = 100;       
  
   
 
 
 
 
 
 
  function usableLeads(f) {
    return (f.leads || []).filter(function (L) {
      var P = L && L.pts;
      if (!P || P.length < 3) return false;
      for (var j = 1; j < P.length; j++)
        if (Math.abs(P[j][0] - P[j - 1][0]) > 2 && Math.abs(P[j][1] - P[j - 1][1]) > 2) return false;
      return true;
    });
  }
  var COST_FREE = 1, COST_OUT = 2, COST_EDGE = 8, COST_IN = 60, COST_TURN = 3, COST_DRAWN = 0.3;
  
  
  var LEAD_WALL_CELLS = 3, COST_MID = 2;
  
  
  
  var COST_WALL = 30, COST_WALL_DOOR = 300, COST_NEAR_WALL = 3;

   
 
 
 
 
  
  
  
  
  var loopLimits = null;
  function setLoopLimits(map) { loopLimits = map || null; }

  function loopLimit(stepMm) {
    var st = parseInt(stepMm, 10) || 150;
    if (loopLimits && loopLimits[st] > 0) return loopLimits[st];
    try {
      
      if (typeof app !== 'undefined' && app && typeof app.ufhLoopMax === 'function') return app.ufhLoopMax(st);
    } catch (e) {   }
    return MAX_LOOP_M;
  }

   
  function orthoPath(pts) {
    var out = [pts[0].slice()], i;
    for (i = 1; i < pts.length; i++) {
      var a = out[out.length - 1], b = pts[i];
      if (Math.abs(b[0] - a[0]) > 1e-6 && Math.abs(b[1] - a[1]) > 1e-6) out.push([b[0], a[1]]);
      out.push(b.slice());
    }
    return out;
  }

   
 
  function offsetOrtho(pts, h) {
    var p = [], i;
    for (i = 0; i < pts.length; i++)
      if (!p.length || Math.abs(p[p.length - 1][0] - pts[i][0]) > 1e-6 ||
                       Math.abs(p[p.length - 1][1] - pts[i][1]) > 1e-6) p.push(pts[i]);
    if (p.length < 2) return null;
    var segs = [];
    for (i = 0; i + 1 < p.length; i++) {
      var dx = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1];
      var L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L;
      segs.push({ a: [p[i][0] + nx * h, p[i][1] + ny * h],
                  b: [p[i + 1][0] + nx * h, p[i + 1][1] + ny * h],
                  hz: Math.abs(dy) < 1e-6 });
    }
    var out = [segs[0].a];
    for (i = 1; i < segs.length; i++) {
      var pr = segs[i - 1], cu = segs[i];
      if (pr.hz === cu.hz) {
        
        out.push(pr.b); out.push(cu.a);
        continue;
      }
      out.push(pr.hz ? [cu.a[0], pr.a[1]] : [pr.a[0], cu.a[1]]);
    }
    out.push(segs[segs.length - 1].b);
    return out;
  }

  
  
  function floorGrid(f, zs) {
    var ppm = f.pxPerM, c = CELL_M * ppm, xs = [], ys = [];
    zs.forEach(function (z) { z.pts.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); }); });
    if (f.coll) { xs.push(f.coll.x); ys.push(f.coll.y); }
    var mg = 0.4 * ppm;
    var x0 = Math.min.apply(null, xs) - mg, y0 = Math.min.apply(null, ys) - mg;
    var W = Math.ceil((Math.max.apply(null, xs) + mg - x0) / c);
    var H = Math.ceil((Math.max.apply(null, ys) + mg - y0) / c);
    if (W < 3 || H < 3 || W * H > 300000) return null;
    return { W: W, H: H, ox: x0, oy: y0, c: c, ppm: ppm };
  }
  function cellAt(g, p) {
    var x = Math.max(0, Math.min(g.W - 1, Math.floor((p[0] - g.ox) / g.c)));
    var y = Math.max(0, Math.min(g.H - 1, Math.floor((p[1] - g.oy) / g.c)));
    return y * g.W + x;
  }
  function cellXY(g, k) {
    return [g.ox + (k % g.W + 0.5) * g.c, g.oy + (Math.floor(k / g.W) + 0.5) * g.c];
  }

   
 
 
 
 
 
 
  function polyCells(g, pts, cb) {
    var bb = bbox(pts), c0 = cellAt(g, [bb[0], bb[1]]), c1 = cellAt(g, [bb[2], bb[3]]);
    var X0 = c0 % g.W, Y0 = Math.floor(c0 / g.W), X1 = c1 % g.W, Y1 = Math.floor(c1 / g.W);
    var xs = [], x, y, a, b, i;
    for (y = Y0; y <= Y1; y++) {
      var py = g.oy + (y + 0.5) * g.c;
      xs.length = 0;
      for (a = 0, b = pts.length - 1; a < pts.length; b = a++)
        if ((pts[a][1] > py) !== (pts[b][1] > py))
          xs.push((pts[b][0] - pts[a][0]) * (py - pts[a][1]) / (pts[b][1] - pts[a][1]) + pts[a][0]);
      if (!xs.length) continue;
      for (x = X0; x <= X1; x++) {
        var px = g.ox + (x + 0.5) * g.c, cnt = 0;
        for (i = 0; i < xs.length; i++) if (px < xs[i]) cnt++;
        if (cnt & 1) cb(y * g.W + x);
      }
    }
    return [X0, Y0, X1, Y1];
  }

   
  function maxRect(g, ok, bb) {
    var w = bb[2] - bb[0] + 1, hgt = new Int32Array(w), best = null, x, y;
    for (y = bb[1]; y <= bb[3]; y++) {
      for (x = 0; x < w; x++) hgt[x] = ok[y * g.W + bb[0] + x] ? hgt[x] + 1 : 0;
      
      var st = [];
      for (x = 0; x <= w; x++) {
        var hx = x < w ? hgt[x] : 0;
        while (st.length && hgt[st[st.length - 1]] >= hx) {
          var top = st.pop(), hh = hgt[top];
          var left = st.length ? st[st.length - 1] + 1 : 0, ww = x - left;
          if (hh && (!best || hh * ww > best.area))
            best = { x0: bb[0] + left, x1: bb[0] + x - 1, y0: y - hh + 1, y1: y, area: hh * ww };
        }
        st.push(x);
      }
    }
    return best;
  }

   
 
 
 
 
   
 
 
 
 
 
 
 
 
  var BAND_GAIN_M2 = 0.4;
  function zoneRects(g, own, zi, bb, cellsTotal, stepM) {
    var A = zoneRectsGreedy(g, own, zi, bb, cellsTotal, stepM, null);
    var kept = function (R) { return R.reduce(function (s, r) { return s + r.area; }, 0); };
    var left = leftoverBox(g, own, zi, bb, A);
    if (!left) return A;
    var best = A, bk = kept(A), bs = Infinity, tol = 0.3 / (CELL_M * CELL_M);
    
    
    
    
    var lim = stepM ? (loopLimit(stepM * 1000) || 100) : 100;
    var spread = function (R) {
      var per = R.map(function (r) {
        var len = r.area * CELL_M * CELL_M / (stepM || 0.15) * 1.05;
        return len / Math.max(1, Math.ceil(len / lim));
      });
      return per.length > 1 ? Math.max.apply(null, per) / Math.min.apply(null, per) : 1;
    };
    [['rows', left.y0, left.y1, bb[1], bb[3]], ['cols', left.x0, left.x1, bb[0], bb[2]]].forEach(function (b) {
      var atLo = b[1] <= b[3] + SLAB_GAP + 1, atHi = b[2] >= b[4] - SLAB_GAP - 1;
      if (!atLo && !atHi) return;                     
      var room = b[4] - b[3] + 1;
      for (var e = 0; e <= room; e += 2) {
        var lo = atLo ? b[1] : Math.max(b[3], b[1] - e), hi = atLo ? Math.min(b[4], b[2] + e) : b[2];
        if (hi - lo + 1 > room * 0.75) break;           
        var R = zoneRectsGreedy(g, own, zi, bb, cellsTotal, stepM, [b[0], lo, hi]);
        
        
        if (R.length > 1 && R.some(function (r) { return sideRectTooSmall(r, cellsTotal, stepM); })) continue;
        var k = kept(R), s = spread(R);
        
        
        if (best === A ? k < bk + BAND_GAIN_M2 / (CELL_M * CELL_M) : k < bk - tol) continue;
        if (best === A || k > bk + tol || s < bs) { best = R; bk = Math.max(bk, k); bs = s; }
      }
    });
    return best;
  }

   
 
 
 
 
  function leftoverBox(g, own, zi, bb, rects) {
    var W = g.W, mark = new Uint8Array(W * g.H), x, y, k;
    for (y = bb[1]; y <= bb[3]; y++) for (x = bb[0]; x <= bb[2]; x++)
      if (own[y * W + x] === zi + 1) mark[y * W + x] = 1;
    rects.forEach(function (r) {
      for (y = r.y0 - SLAB_GAP; y <= r.y1 + SLAB_GAP; y++) for (x = r.x0 - SLAB_GAP; x <= r.x1 + SLAB_GAP; x++)
        if (x >= 0 && y >= 0 && x < W && y < g.H) mark[y * W + x] = 0;
    });
    var best = null, q = new Int32Array(W * g.H);
    for (y = bb[1]; y <= bb[3]; y++) for (x = bb[0]; x <= bb[2]; x++) {
      k = y * W + x;
      if (mark[k] !== 1) continue;
      var h = 0, t = 0, n = 0, B = { x0: x, x1: x, y0: y, y1: y };
      mark[k] = 2; q[t++] = k;
      while (h < t) {
        var c = q[h++], cx = c % W, cy = (c - cx) / W;
        n++;
        if (cx < B.x0) B.x0 = cx; if (cx > B.x1) B.x1 = cx; if (cy < B.y0) B.y0 = cy; if (cy > B.y1) B.y1 = cy;
        [cx > 0 ? c - 1 : -1, cx < W - 1 ? c + 1 : -1, c - W, c + W].forEach(function (m) {
          if (m >= 0 && m < mark.length && mark[m] === 1) { mark[m] = 2; q[t++] = m; }
        });
      }
      if (!best || n > best.n) { B.n = n; best = B; }
    }
    return best && best.n * CELL_M * CELL_M >= MIN_RECT_M2 ? best : null;
  }

   
  function sideRectTooSmall(r, cellsTotal, stepM) {
    var sideCells = Math.max(SIDE_RECT_M2, stepM ? SIDE_LOOP_MIN_M * stepM / 1.05 : 0) / (CELL_M * CELL_M);
    return r.area < cellsTotal * 0.04 || r.area < sideCells ||
      Math.min(r.x1 - r.x0, r.y1 - r.y0) + 1 < SIDE_RECT_MIN_W / CELL_M;
  }

   
  function zoneRectsGreedy(g, own, zi, bb, cellsTotal, stepM, band) {
    var ok = new Uint8Array(g.W * g.H), x, y, rects = [];
    for (y = bb[1]; y <= bb[3]; y++) for (x = bb[0]; x <= bb[2]; x++)
      if (own[y * g.W + x] === zi + 1) ok[y * g.W + x] = 1;
    var minCells = MIN_RECT_M2 / (CELL_M * CELL_M);
    
    var sideCells = Math.max(SIDE_RECT_M2, stepM ? SIDE_LOOP_MIN_M * stepM / 1.05 : 0) / (CELL_M * CELL_M);
    for (var it = 0; it < 8; it++) {
      var r = (it === 0 && band) ? maxRect(g, ok, band[0] === 'rows'
        ? [bb[0], band[1], bb[2], band[2]] : [band[1], bb[1], band[2], bb[3]]) : maxRect(g, ok, bb);
      if (!r || r.area < minCells) break;
      
      if (rects.length && (r.area < cellsTotal * 0.04 || r.area < sideCells ||
          Math.min(r.x1 - r.x0, r.y1 - r.y0) + 1 < SIDE_RECT_MIN_W / CELL_M)) break;
      rects.push(r);
      for (y = r.y0 - SLAB_GAP; y <= r.y1 + SLAB_GAP; y++) for (x = r.x0 - SLAB_GAP; x <= r.x1 + SLAB_GAP; x++)
        if (x >= 0 && y >= 0 && x < g.W && y < g.H) ok[y * g.W + x] = 0;
    }
    return rects;
  }

   
 
 
 
 
 
 
 
 
 
 
  var TILE_ROWS = 99;           
  
  
  
  
  function splitRect(r, k, w) {
    var W = r.x1 - r.x0 + 1, H = r.y1 - r.y0 + 1, MIN = 4;   
    var wide = W >= H, Lg = wide ? W : H, Sh = wide ? H : W;
    var capS = Math.min(TILE_ROWS, Math.floor((Sh + 1) / (MIN + 1)) || 1);
    var cap = (Math.floor((Lg + 1) / (MIN + 1)) || 1) * capS;
    k = Math.max(1, Math.min(k, cap));
    var best = null;
    for (var nS = 1; nS <= capS; nS++) {
      var nL = Math.ceil(k / nS);
      if (nL * (MIN + 1) - 1 > Lg) continue;
      var tL = (Lg - (nL - 1)) / nL, tS = (Sh - (nS - 1)) / nS;
      var s = Math.max(tL / tS, tS / tL) + 1.0 * (nL * nS - k);
      if (!best || s < best.s) best = { s: s, nx: wide ? nL : nS, ny: wide ? nS : nL };
    }
    if (best && (best.nx > 1 && best.ny > 1)) {
      var cut = function (from, len, n) {
        var use = len - (n - 1) * SLAB_GAP, o = [], pos = from;
        for (var i = 0; i < n; i++) { var l = Math.floor(use / n) + (i < use % n ? 1 : 0); o.push([pos, pos + l - 1]); pos += l + SLAB_GAP; }
        return o;
      };
      var xs = cut(r.x0, W, best.nx), ys = cut(r.y0, H, best.ny), res = [];
      ys.forEach(function (yy) { xs.forEach(function (xx) { res.push({ x0: xx[0], x1: xx[1], y0: yy[0], y1: yy[1] }); }); });
      res.grid = true;
      return res;
    }
    return splitStrips(r, k, w);
  }
  function splitStrips(r, k, w) {
    var horiz = (r.x1 - r.x0) >= (r.y1 - r.y0);
    var L = horiz ? r.x1 - r.x0 + 1 : r.y1 - r.y0 + 1;
    k = Math.max(1, Math.min(k, Math.floor((L + 1) / 4)));      
    var use = L - (k - 1) * SLAB_GAP, out = [], pos = horiz ? r.x0 : r.y0;
    
    var lens = null;
    if (w && w.length === k) {
      lens = [];
      var left = use;
      for (var j = 0; j < k; j++) {
        var lj = j === k - 1 ? left : Math.max(4, Math.min(left - 4 * (k - 1 - j), Math.round(use * w[j])));
        lens.push(lj); left -= lj;
      }
      if (lens.some(function (v) { return v < 4; })) lens = null;
    }
    for (var i = 0; i < k; i++) {
      var len = lens ? lens[i] : Math.floor(use / k) + (i < use % k ? 1 : 0);
      out.push(horiz ? { x0: pos, x1: pos + len - 1, y0: r.y0, y1: r.y1 }
                     : { x0: r.x0, x1: r.x1, y0: pos, y1: pos + len - 1 });
      pos += len + SLAB_GAP;
    }
    return out;
  }

   
  function Heap() { this.k = new Float64Array(1024); this.v = new Int32Array(1024); this.n = 0; }
  Heap.prototype.push = function (key, val) {
    
    
    if (this.n === this.k.length) {
      var nk = new Float64Array(this.k.length * 2), nv = new Int32Array(this.v.length * 2);
      nk.set(this.k); nv.set(this.v); this.k = nk; this.v = nv;
    }
    var k = this.k, v = this.v, i = this.n++;
    k[i] = key; v[i] = val;
    while (i > 0) {
      var p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      var t = k[p]; k[p] = k[i]; k[i] = t; t = v[p]; v[p] = v[i]; v[i] = t; i = p;
    }
  };
  Heap.prototype.pop = function () {
    var k = this.k, v = this.v, top = v[0], tk = k[0], n = --this.n;
    if (n) {
      k[0] = k[n]; v[0] = v[n];
      for (var i = 0; ;) {
        var l = 2 * i + 1, r = l + 1, m = i;
        if (l < n && k[l] < k[m]) m = l;
        if (r < n && k[r] < k[m]) m = r;
        if (m === i) break;
        var t = k[m]; k[m] = k[i]; k[i] = t; t = v[m]; v[m] = v[i]; v[i] = t; i = m;
      }
    }
    this.lastKey = tk;
    return top;
  };

   
 
 
 
 
  
  
  
  
  
  function routeAll(g, cost, src, goal, nGoal) {
    var N = g.W * g.H, dist = new Float64Array(N * 4), prev = new Int32Array(N * 4), d;
    dist.fill(Infinity); prev.fill(-1);
    var DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], h = new Heap();
    var reached = goal ? new Uint8Array(nGoal) : null, left = nGoal || 0, far = -Infinity;
    for (d = 0; d < 4; d++) { dist[src * 4 + d] = 0; h.push(0, src * 4 + d); }
    while (h.n) {
      var s = h.pop(), ds = h.lastKey;
      if (ds > dist[s]) continue;
      if (goal && !left && ds > far) break;
      var k = s >> 2, dir = s & 3, x = k % g.W, y = (k - x) / g.W;
      if (goal && goal[k] >= 0 && !reached[goal[k]]) { reached[goal[k]] = 1; left--; far = Math.max(far, ds); }
      for (d = 0; d < 4; d++) {
        if (d === ((dir + 2) & 3)) continue;
        var nx = x + DX[d], ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
        var nk = ny * g.W + nx, ns = nk * 4 + d;
        var nd = ds + cost[nk] + (d !== dir ? COST_TURN : 0);
        if (nd < dist[ns]) { dist[ns] = nd; prev[ns] = s; h.push(nd, ns); }
      }
    }
    return { dist: dist, prev: prev };
  }

   
  function spiralUV(Lu, Lv, p) {
    var x0 = 0, y0 = 0, x1 = Lu, y1 = Lv, pts = [[0, 0]], e = 1e-6;
    for (var it = 0; it < 400; it++) {
      pts.push([x1, y0]);
      if (y1 - y0 < p - e) break;
      pts.push([x1, y1]);
      if (x1 - x0 < p - e) break;
      pts.push([x0, y1]);
      if (y1 - (y0 + p) < p - e) break;
      pts.push([x0, y0 + p]);
      if ((x1 - p) - x0 < p - e) break;
      x0 += p; y0 += p; x1 -= p; y1 -= p;
    }
    return pts;
  }
   
  function snakeUV(Lu, Lv, p) {
    var pts = [], v = 0, fwd = true;
    for (var it = 0; it < 400 && v <= Lv + 1e-6; it++, v += p) {
      if (fwd) { pts.push([0, v]); pts.push([Lu, v]); } else { pts.push([Lu, v]); pts.push([0, v]); }
      fwd = !fwd;
    }
    return pts;
  }

   
 
 
 
 
  function loopInRect(R, s, kind, entry) {
    if (kind === 'spiral') {
      var S = spiralS(R, s, entry);
      if (S) return S;                 
    }
    var gx0 = R[0] + s, gy0 = R[1] + s, gx1 = R[2] - s, gy1 = R[3] - s;
    var W = gx1 - gx0, H = gy1 - gy0;
    if (W < -1e-6 && H < -1e-6) return null;
    if (W < 0) { gx0 = gx1 = (R[0] + R[2]) / 2; W = 0; }
    if (H < 0) { gy0 = gy1 = (R[1] + R[3]) / 2; H = 0; }
    if (Math.max(W, H) < s) return null;
    var tr = H > W;                                   
    var Lu = tr ? H : W, Lv = tr ? W : H, p = 2 * s;
    var uv = kind === 'snake' ? snakeUV(Lu, Lv, p) : spiralUV(Lu, Lv, p);
    
    var fx = entry ? Math.abs(entry[0] - gx1) < Math.abs(entry[0] - gx0) : false;
    var fy = entry ? Math.abs(entry[1] - gy1) < Math.abs(entry[1] - gy0) : false;
    var P = uv.map(function (q) {
      var dx = tr ? q[1] : q[0], dy = tr ? q[0] : q[1];
      return [fx ? gx1 - dx : gx0 + dx, fy ? gy1 - dy : gy0 + dy];
    });
    var sup = offsetOrtho(P, s / 2), ret = offsetOrtho(P, -s / 2);
    if (!sup || !ret) return null;
    return { guide: P, sup: sup, ret: ret.reverse(), kind: kind };
  }

   
 
 
 
 
 
 
 
 
 
 
 
 
 
 
  function spiralS(R, s, entry) {
    var tr = (R[3] - R[1]) > (R[2] - R[0]);
    var Wr = tr ? R[3] - R[1] : R[2] - R[0], Hr = tr ? R[2] - R[0] : R[3] - R[1];
    var c = Math.floor(Hr / s + 1e-6), use = c - (c % 2);
    var core5 = use % 4 === 0, k = core5 ? (use - 4) / 4 : (use - 2) / 4;
    if (k < 1) return null;
    
    
    
    
    var Wc = Wr + s / 2, Hc = (4 * k + (core5 ? 5 : 3)) * s;
    var v0 = (Hr - (use - 1) * s) / 2;                       
    var fx = entry ? Math.abs(entry[0] - R[2]) < Math.abs(entry[0] - R[0]) : false;
    var fy = entry ? Math.abs(entry[1] - R[3]) < Math.abs(entry[1] - R[1]) : false;
    var map = function (q) {
      var u = q[0] - s / 2, v = v0 + (q[1] - s / 2);
      var dx = tr ? v : u, dy = tr ? u : v;
      return [fx ? R[2] - dx : R[0] + dx, fy ? R[3] - dy : R[1] + dy];
    };
    var h = s / 2, S1 = [[h, h]], i;
    for (i = 0; i <= k; i++) {
      S1.push([Wc - (h + 2 * s * i), h + 2 * s * i]);
      if (i === k) break;
      S1.push([Wc - (h + 2 * s * i), Hc - (3 * h + 2 * s * i)]);
      S1.push([3 * h + 2 * s * i, Hc - (3 * h + 2 * s * i)]);
      S1.push([3 * h + 2 * s * i, h + 2 * s * (i + 1)]);
    }
    var E1 = S1[S1.length - 1], xl = h + 2 * s * k, xr = E1[0], y = E1[1];
    if (xr - xl < s) return null;                      
    
    var core = core5
      ? [[xr, y + s], [xl, y + s], [xl, y + 2 * s], [xr, y + 2 * s], [xr, y + 3 * s], [xl, y + 3 * s]]
      : [[xr, y + s], [xl, y + s]];
    var mi = core5 ? 3 : 1;                             
    var M = [(core[mi - 1][0] + core[mi][0]) / 2, core[mi][1]];
    var S2 = S1.map(function (q) { return [Wc - q[0], Hc - q[1]]; }).slice(2);
    var sup = S1.concat(core.slice(0, mi), [M]).map(map);
    var ret = [M].concat(core.slice(mi), S2.reverse()).map(map);
    return { guide: [map([h, s])], sup: sup, ret: ret, kind: 'spiral' };
  }

  
  
  
  
  
  
  
  

   
  function chebDepth(M, W, H) {
    var D = new Uint16Array(W * H), INF = 60000, x, y, i;
    for (i = 0; i < W * H; i++) D[i] = M[i] ? INF : 0;
    var at = function (xx, yy) { return xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : D[yy * W + xx]; };
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = y * W + x; if (!D[i]) continue;
      var m = Math.min(at(x - 1, y), at(x - 1, y - 1), at(x, y - 1), at(x + 1, y - 1)) + 1;
      if (m < D[i]) D[i] = m;
    }
    for (y = H - 1; y >= 0; y--) for (x = W - 1; x >= 0; x--) {
      i = y * W + x; if (!D[i]) continue;
      var m2 = Math.min(at(x + 1, y), at(x + 1, y + 1), at(x, y + 1), at(x - 1, y + 1)) + 1;
      if (m2 < D[i]) D[i] = m2;
    }
    return D;
  }

   
 
 
 
 
 
  function regionLoops(R, W, H) {
    var DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], edges = [], from = {}, x, y, i;
    var vk = function (px, py) { return py * (W + 1) + px; };
    var add = function (ax, ay, d) {
      var e = { ax: ax, ay: ay, bx: ax + DX[d], by: ay + DY[d], d: d, used: false };
      var k = vk(ax, ay);
      (from[k] = from[k] || []).push(edges.length); edges.push(e);
    };
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (!R[y * W + x]) continue;
      if (y === 0 || !R[(y - 1) * W + x]) add(x, y, 0);
      if (x === W - 1 || !R[y * W + x + 1]) add(x + 1, y, 1);
      if (y === H - 1 || !R[(y + 1) * W + x]) add(x + 1, y + 1, 2);
      if (x === 0 || !R[y * W + x - 1]) add(x, y + 1, 3);
    }
    var loops = [];
    for (i = 0; i < edges.length; i++) {
      if (edges[i].used) continue;
      var pts = [], e = edges[i], guard = 0;
      while (e && !e.used && guard++ < 200000) {
        e.used = true; pts.push([e.ax, e.ay]);
        var cand = from[vk(e.bx, e.by)] || [], nx = null, pref = [1, 0, 3, 2];
        for (var q = 0; q < pref.length && !nx; q++) {
          var want = (e.d + pref[q]) & 3;
          for (var c = 0; c < cand.length; c++) if (!edges[cand[c]].used && edges[cand[c]].d === want) { nx = edges[cand[c]]; break; }
        }
        e = nx;
      }
      if (pts.length < 4) continue;
      var a = 0;
      for (var j = 0, n = pts.length; j < n; j++) { var p1 = pts[j], p2 = pts[(j + 1) % n]; a += p1[0] * p2[1] - p2[0] * p1[1]; }
      loops.push({ pts: pts, area: a / 2 });
    }
    return loops;
  }

   
  function collapseLoop(P) {
    var out = P.slice(), ch = true;
    while (ch && out.length > 3) {
      ch = false;
      for (var i = 0; i < out.length; i++) {
        var a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length];
        var cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
        if ((a[0] === b[0] && a[1] === b[1]) || cross === 0) { out.splice(i, 1); ch = true; break; }
      }
    }
    return out;
  }

   
 
 
 
 
 
  function contourGuide(M, W, H, r, org, s, entry, pick) {
    var n0 = Math.round(s / r), pc = 2 * n0, p = pc * r;           
    if (n0 < 2) return null;
    
    var memo = contourGuide.memo, rings, i;
    if (memo && memo.M === M && memo.W === W && memo.H === H && memo.n0 === n0) {
      if (memo.fail) return null;
      rings = memo.rings;
    } else {
    var D = chebDepth(M, W, H), maxD = 0;
    for (i = 0; i < D.length; i++) if (D[i] > maxD) maxD = D[i];
    var thr = function (k) { var R = new Uint8Array(W * H); for (var q = 0; q < R.length; q++) R[q] = D[q] >= k ? 1 : 0; return R; };
    rings = [];
    var k = n0 + 1;
    for (var j = 0; j < 40; j++, k += pc) {
      
      
      
      var thin = maxD < k + n0 - 1;
      if (maxD < k) break;
      var loops = regionLoops(thr(k), W, H), outer = null, rest = 0, holes = 0;
      loops.forEach(function (L) { if (L.area > 0) { if (!outer || L.area > outer.area) { if (outer) rest += outer.area; outer = L; } else rest += L.area; } else holes++; });
      if (!outer) break;
      if (holes && j === 0) { contourGuide.memo = { M: M, W: W, H: H, n0: n0, fail: true }; return null; }   
      if (rest > 0.12 * outer.area) { if (j === 0) { contourGuide.memo = { M: M, W: W, H: H, n0: n0, fail: true }; return null; } break; }   
      var ring = collapseLoop(outer.pts);
      if (ring.length < 4) break;
      if (thin && j === 0) { contourGuide.memo = { M: M, W: W, H: H, n0: n0, fail: true }; return null; }   
      rings.push({ V: ring, area: outer.area, thin: thin });
      if (thin) break;
    }
    contourGuide.memo = { M: M, W: W, H: H, n0: n0, rings: rings, fail: !rings.length };
    }
    if (!rings.length) return null;

    var cell = function (v) { return [org[0] + v[0] * r, org[1] + v[1] * r]; };
    var len = function (a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); };
    var cross3 = function (a, b, c) { return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); };
    
    
    
    var R0 = rings[0].V, n = R0.length, best = null, cands = [];
    for (var ci = 0; ci < n; ci++) {
      if (cross3(R0[(ci + n - 1) % n], R0[ci], R0[(ci + 1) % n]) <= 0) continue;   
      for (var dir = 1; dir >= -1; dir -= 2) {
        var prev = R0[(ci - dir + n) % n], nxt = R0[(ci + dir + n) % n];
        var lastL = len(prev, R0[ci]) * r, firstL = len(R0[ci], nxt) * r;
        
        
        if (lastL < p - 1e-6 || firstL < p - 1e-6) continue;
        
        
        
        if (rings.length > 1) {
          var Sp = cell(R0[ci]), Pp = cell(prev), uxl = Sp[0] - Pp[0], uyl = Sp[1] - Pp[1], ull = Math.hypot(uxl, uyl) || 1;
          uxl /= ull; uyl /= ull;
          var nrx = -uyl * dir, nry = uxl * dir;
          var Tt = [Sp[0] - uxl * p + nrx * p, Sp[1] - uyl * p + nry * p], okT = false;
          rings[1].V.forEach(function (v1) { if (len(cell(v1), Tt) <= 1.5 * r) okT = true; });
          if (!okT) continue;
        }
        
        var d = entry ? len(cell(R0[ci]), entry) : 0;
        var score = d - (firstL > lastL ? 0.01 * p : 0);
        cands.push({ ci: ci, dir: dir, score: score });
      }
    }
    
    
    cands.sort(function (a, b) { return a.score - b.score; });
    best = cands[pick || 0];
    if (!best) return null;
    var guide = [], dirSign = best.dir, start = best.ci, S = null;
    for (var rj = 0; rj < rings.length; rj++) {
      var V = rings[rj].V, m = V.length, si;
      if (rj === 0) si = start;
      else {
        
        var T = S.target, bd = Infinity; si = -1;
        for (var vi = 0; vi < m; vi++) { var dd = len(cell(V[vi]), T); if (dd < bd) { bd = dd; si = vi; } }
        if (si < 0 || bd > 0.6 * p) break;
        
        var pv = V[(si - dirSign + m) % m];
        if (!rings[rj].thin && len(pv, V[si]) * r < p - 1e-6) break;
      }
      var pts = [cell(V[si])];
      if (rings[rj].thin) {
        
        pts.push(cell(V[((si + dirSign) % m + m) % m]));
        if (len(pts[0], pts[1]) < 0.5 * s) { if (rj > 0) {   } break; }
        if (guide.length) guide.push(pts[0]);
        for (var tp = 0; tp < pts.length; tp++) guide.push(pts[tp]);
        break;
      }
      
      for (var step = 1; step <= m; step++) pts.push(cell(V[((si + dirSign * step) % m + m) % m]));
      
      var cut = p, L2 = pts.length - 1;
      while (L2 > 0 && cut > 0) {
        var sl = len(pts[L2 - 1], pts[L2]);
        if (sl > cut + 1e-6) {
          var t = (sl - cut) / sl;
          pts[L2] = [pts[L2 - 1][0] + (pts[L2][0] - pts[L2 - 1][0]) * t, pts[L2 - 1][1] + (pts[L2][1] - pts[L2 - 1][1]) * t];
          cut = 0; break;
        }
        cut -= sl; pts.length = L2; L2--;
      }
      if (guide.length && pts.length) guide.push(pts[0]);               
      for (var pi = 0; pi < pts.length; pi++) guide.push(pts[pi]);
      
      var E = pts[pts.length - 1], Pm = pts[pts.length - 2] || E, ux = E[0] - Pm[0], uy = E[1] - Pm[1], ul = Math.hypot(ux, uy) || 1;
      ux /= ul; uy /= ul;
      var nxr = -uy, nyr = ux;                                         
      if (dirSign < 0) { nxr = -nxr; nyr = -nyr; }                      
      S = { target: [E[0] + nxr * p, E[1] + nyr * p] };
    }
    
    var G = [guide[0]];
    for (i = 1; i < guide.length; i++) {
      var a = G[G.length - 1], b = guide[i];
      if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) continue;
      G.push(b);
    }
    return { guide: orthoPath(G), rings: rings.length, cands: cands.length };
  }

   
  function bundleSegs(g, paths) {
    var cnt = {}, last = {}, i, j;
    paths.forEach(function (P) {
      for (j = 1; j < P.cells.length; j++) {
        var a = P.cells[j - 1], b = P.cells[j], key = Math.min(a, b) + ':' + Math.max(a, b);
        cnt[key] = (cnt[key] || 0) + 1;
        if (j === P.cells.length - 1) last[key] = P.loop;   
      }
    });
    var runs = {};
    Object.keys(cnt).forEach(function (key) {
      var ab = key.split(':'), a = +ab[0], b = +ab[1], n = cnt[key];
      var hz = b - a === 1, line = hz ? Math.floor(a / g.W) : a % g.W, pos = hz ? a % g.W : Math.floor(a / g.W);
      var rk = (hz ? 'h' : 'v') + line + ':' + n;
      (runs[rk] = runs[rk] || []).push(pos);
    });
    var segs = [];
    Object.keys(runs).forEach(function (rk) {
      var hz = rk[0] === 'h', parts = rk.slice(1).split(':'), line = +parts[0], n = +parts[1];
      var ps = runs[rk].sort(function (x, y) { return x - y; });
      for (i = 0; i < ps.length; i = j) {
        for (j = i + 1; j < ps.length && ps[j] === ps[j - 1] + 1; j++) {   }
        var a0 = hz ? line * g.W + ps[i] : ps[i] * g.W + line;
        var a1 = hz ? line * g.W + ps[j - 1] + 1 : (ps[j - 1] + 1) * g.W + line;
        var sg = { a: cellXY(g, a0), b: cellXY(g, a1), n: n };
        if (n === 1) {                                    
          for (var t = i; t < j; t++) {
            var k0 = hz ? line * g.W + ps[t] : ps[t] * g.W + line, key0 = k0 + ':' + (hz ? k0 + 1 : k0 + g.W);
            if (last[key0]) { sg.own = last[key0]; break; }
          }
        }
        segs.push(sg);
      }
    });
    
    paths.forEach(function (P) {
      if (P.head) segs.push({ a: P.head[0], b: P.head[1], n: P.headN || 1 });
      for (j = 1; j < P.tail.length; j++) segs.push({ a: P.tail[j - 1], b: P.tail[j], n: 1, own: P.loop });
    });
    return segs;
  }

   
 
 
 
 
 
 
  var loopsCache = [];
  function floorLoops(f, stepMm, maxLenM) {
    var out = [];
    out.bundle = [];
    if (!f || !f.pxPerM) return out;
    var lim = maxLenM || loopLimit(stepMm);
    var zs = (f.zones || []).map(function (z, i) { return { z: z, i: i }; })
      .filter(function (Z) { return Z.z.type === 'tp' && Z.z.pts && Z.z.pts.length >= 3; });
    if (!zs.length) return out;
    var key = JSON.stringify([f.pxPerM, f.coll || null, usableLeads(f), stepMm, lim,
      zs.map(function (Z) { return [Z.i, Z.z.pts, Z.z.lay || '', Z.z.name || '']; }),
      (f.zones || []).filter(function (z) { return z.type === 'cold'; }).map(function (z) { return z.pts; })]);
    for (var ci = 0; ci < loopsCache.length; ci++) if (loopsCache[ci].key === key) return loopsCache[ci].val;
    var val = layFloor(f, zs, stepMm, lim);
    loopsCache.unshift({ key: key, val: val });
    if (loopsCache.length > 6) loopsCache.pop();
    return val;
  }

  function layFloor(f, zs, stepMm, lim) {
    var out = [];
    out.bundle = [];
    var ppm = f.pxPerM, s = stepMm / 1000 * ppm;
    var g = floorGrid(f, zs.map(function (Z) { return Z.z; }));
    var N = g ? g.W * g.H : 0;
    
    
    if (g) {
      g.cold = new Uint8Array(N);
      (f.zones || []).forEach(function (z) {
        if (z.type !== 'cold' || !z.pts || z.pts.length < 3) return;
        polyCells(g, z.pts, function (k) { g.cold[k] = 1; });
      });
    }
    
    var own = g ? new Int32Array(N) : null, info = {};
    if (g) zs.forEach(function (Z) {
      var n = 0, all = 0;
      var B = polyCells(g, Z.z.pts, function (k) {
        all++;
        if (g.cold[k]) return;
        own[k] = Z.i + 1; n++;
      });
      info[Z.i] = { bb: B, cells: n, all: all };
    });
    if (g) g.wallD = wallDist(g, own);
    
    var decompose = function (mask) {
      zs.forEach(function (Z) {
        var n = 0;
        if (mask !== own) for (var k = 0; k < N; k++) if (mask[k] === Z.i + 1) n++;
        info[Z.i].rects = zoneRects(g, mask, Z.i, info[Z.i].bb, mask === own ? info[Z.i].cells : n, stepMm / 1000);
        info[Z.i].k = info[Z.i].rects.map(function (r) {
          var a = (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) * CELL_M * CELL_M;
          var cx = (r.x0 + r.x1) / 2 * g.c + g.ox, cy = (r.y0 + r.y1) / 2 * g.c + g.oy;
          var lead = f.coll ? (Math.abs(cx - f.coll.x) + Math.abs(cy - f.coll.y)) / ppm : 0;
          return Math.max(1, Math.ceil((a / (stepMm / 1000) * 1.05 + 2 * lead) / lim));
        });
      });
    };
    
    
    
    if (g) { g.lay = layable(f, g, zs, own, s); decompose(g.lay); }
    
    
    var revertPoly = function (zi) {
      var I = info[zi];
      if (!I || !I.poly) return;
      I.rects = I.polyBackup.rects; I.k = I.polyBackup.k; I.poly = null; I.w = null;
    };
    if (g && POLY_ON) zs.forEach(function (Z) {
      var I = info[Z.i];
      if (I.rects.length < 2 || I.rects.length > 3 || I.cells * CELL_M * CELL_M > POLY_MAX_M2) return;
      var cells = [], X0 = 1e9, X1 = -1, Y0 = 1e9, Y1 = -1, x, y, c;
      for (y = I.bb[1]; y <= I.bb[3]; y++) for (x = I.bb[0]; x <= I.bb[2]; x++) {
        c = y * g.W + x;
        if (g.lay[c] !== Z.i + 1) continue;
        cells.push(c);
        if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y;
      }
      var kp = Math.max(1, Math.ceil(cells.length * CELL_M * CELL_M / (stepMm / 1000) * 1.05 / lim));
      var kr = I.k.reduce(function (a, v) { return a + v; }, 0);
      if (kp > kr) return;
      I.polyBackup = { rects: I.rects, k: I.k };
      I.polyTried = true;
      I.poly = { cells: cells };
      I.rects = [{ x0: X0, x1: X1, y0: Y0, y1: Y1, area: (X1 - X0 + 1) * (Y1 - Y0 + 1) }];
      I.k = [kp];
    });
    var res = null;
    for (var round = 0; round < 8 && g; round++) {
      res = layRound(f, g, own, zs, info, s, lim);
      var failed = Object.keys(res.polyFail || {});
      if (failed.length) { failed.forEach(function (zi) { revertPoly(+zi); }); round--; continue; }
      
      
      var grow = false;
      zs.forEach(function (Z) {
        var worst = {};
        (res.byZone[Z.i] || []).forEach(function (lp) { worst[lp.ri] = Math.max(worst[lp.ri] || 0, lp.lenM); });
        Object.keys(worst).forEach(function (ri) {
          if (worst[ri] <= lim) return;
          var k0 = info[Z.i].k[ri];
          info[Z.i].k[ri] = Math.max(k0 + 1, Math.ceil(k0 * worst[ri] / lim));
          grow = true;
        });
      });
      if (!grow) break;
    }
    if (res) res = balanceLoops(f, g, own, zs, info, s, lim, res);
    
    if (res && Object.keys(res.polyFail || {}).length) {
      Object.keys(res.polyFail).forEach(function (zi) { revertPoly(+zi); });
      res = layRound(f, g, own, zs, info, s, lim);
    }
    zs.forEach(function (Z) {
      
      var I = info[Z.i], S = areaM2(Z.z, f) * (I && I.all ? I.cells / I.all : 1);
      var lp = res && res.byZone[Z.i] && res.byZone[Z.i].length ? res.byZone[Z.i] : null;
      if (!lp) {
        
        var est = S / (stepMm / 1000) * 1.05, k = Math.max(1, Math.ceil(est / lim));
        lp = [];
        for (var j = 0; j < k; j++) lp.push({ lenM: est / k, m: Math.max(5, Math.round(est / k)) });
      }
      out.push({ i: Z.i, name: Z.z.name || '', area: S, perim: perimM(Z.z, f), est: !lp[0].sup, loops: lp });
    });
    if (res) out.bundle = res.bundle;
    
    out.polyTried = zs.filter(function (Z) { return info[Z.i].polyTried; }).length;
    out.polyUsed = zs.filter(function (Z) { return info[Z.i].poly; }).length;
    return out;
  }

   
 
 
 
 
 
 
 
  var WALL_OFFSET_M = 0.1;
  function layable(f, g, zs, own, s) {
    var N = g.W * g.H, lay = new Int32Array(own);
    var need = (WALL_OFFSET_M - s / g.ppm / 2 + CELL_M / 2) * g.ppm;   
    if (need <= 0) return lay;
    var colds = (f.zones || []).filter(function (z) { return z.type === 'cold' && z.pts && z.pts.length > 2; });
    var segDist = function (p, a, b) {
      var dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      var t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    var near = function (p, P) {
      for (var i = 0, j = P.length - 1; i < P.length; j = i++) if (segDist(p, P[j], P[i]) < need) return true;
      return false;
    };
    zs.forEach(function (Z) {
      var bb = bbox(Z.z.pts), c0 = cellAt(g, [bb[0], bb[1]]), c1 = cellAt(g, [bb[2], bb[3]]), x, y;
      for (y = Math.floor(c0 / g.W); y <= Math.floor(c1 / g.W); y++)
        for (x = c0 % g.W; x <= c1 % g.W; x++) {
          var k = y * g.W + x;
          if (own[k] !== Z.i + 1) continue;
          var p = cellXY(g, k);
          if (near(p, Z.z.pts) || colds.some(function (c) { return near(p, c.pts); })) lay[k] = 0;
        }
    });
    return lay;
  }

   
 
 
 
 
 
 
 
 
  var BUNDLE_CLEAR_M = 0.03;
  function snapToWalls(Rp, r, sl, id, g, own, boxes, s, f, entry) {
    var e = 1e-6, reach = 0.3 * g.ppm, h = s / 2;
    
    
    var tall = Rp[3] - Rp[1] > Rp[2] - Rp[0], entrySide = -1;
    if (entry) entrySide = tall ? (Math.abs(entry[1] - Rp[3]) < Math.abs(entry[1] - Rp[1]) ? 3 : 1)
      : (Math.abs(entry[0] - Rp[2]) < Math.abs(entry[0] - Rp[0]) ? 2 : 0);
    var wallOff = WALL_OFFSET_M * g.ppm, clr = BUNDLE_CLEAR_M * g.ppm;
    var walls = [sl.z.pts].concat((f.zones || []).filter(function (z) { return z.type === 'cold' && z.pts && z.pts.length > 2; })
      .map(function (z) { return z.pts; }));
    var inZone = function (x0, x1, y0, y1) {
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        if (x < 0 || y < 0 || x >= g.W || y >= g.H || own[y * g.W + x] !== sl.zi + 1) return false;
      }
      return true;
    };
    
    for (var side = 0; side < 4; side++) {
      var vert = side === 0 || side === 2, cur = Rp[side], lo = vert ? Rp[1] : Rp[0], hi = vert ? Rp[3] : Rp[2];
      var dir = side < 2 ? -1 : 1, pipe = cur - dir * h, target = null;
      
      var take = function (edge, need, inset) {
        var gap = (edge - cur) * dir;
        if (gap > reach || (edge - pipe) * dir < -h) return;   
        var t = edge - dir * (need - inset);
        if (target === null || (t - target) * dir < 0) target = t;
      };
      
      
      
      
      var nS = Math.max(2, Math.ceil((hi - lo) / (0.05 * g.ppm))), wall = Infinity, open = false;
      for (var si = 0; si <= nS && !open; si++) {
        var u = lo + (hi - lo) * (0.02 + 0.96 * si / nS), hit = Infinity;
        walls.forEach(function (P) {
          for (var i = 0, j = P.length - 1; i < P.length; j = i++) {
            var a = P[j], b = P[i];
            var au = vert ? a[1] : a[0], bu = vert ? b[1] : b[0];
            if ((au > u) === (bu > u)) continue;
            var av = vert ? a[0] : a[1], bv = vert ? b[0] : b[1];
            var v = av + (bv - av) * (u - au) / (bu - au), t = (v - cur) * dir;
            if (t > -h && t < hit) hit = t;
          }
        });
        if (hit > reach) open = true; else if (hit < wall) wall = hit;
      }
      if (open || wall === Infinity) continue;        
      take(cur + dir * wall, wallOff, side === entrySide ? 0 : h);
      if (target === null) continue;
      boxes.forEach(function (B) {
        if (B.own === id) return;                     
        var s0 = vert ? B.b[1] : B.b[0], s1 = vert ? B.b[3] : B.b[2];
        if (Math.min(s1, hi) - Math.max(s0, lo) <= e) return;
        
        take(dir < 0 ? (vert ? B.b[2] : B.b[3]) : (vert ? B.b[0] : B.b[1]), clr, 0);
      });
      if ((target - cur) * dir > e) {
        
        var c0, c1, ok;
        if (vert) {
          c0 = Math.floor((Math.min(target, cur) - g.ox) / g.c + e); c1 = Math.ceil((Math.max(target, cur) - g.ox) / g.c - e) - 1;
          ok = inZone(c0, c1, r.y0, r.y1);
        } else {
          c0 = Math.floor((Math.min(target, cur) - g.oy) / g.c + e); c1 = Math.ceil((Math.max(target, cur) - g.oy) / g.c - e) - 1;
          ok = inZone(r.x0, r.x1, c0, c1);
        }
        if (!ok) continue;
      }
      Rp[side] = target;                              
    }
  }

   
  function bundleBoxes(g, paths) {
    var cnt = {}, last = {}, out = [];
    paths.forEach(function (P) {
      if (!P) return;
      for (var j = 1; j < P.cells.length; j++) {
        var key = Math.min(P.cells[j - 1], P.cells[j]) + ':' + Math.max(P.cells[j - 1], P.cells[j]);
        cnt[key] = (cnt[key] || 0) + 1;
        if (j === P.cells.length - 1) last[key] = P.id;   
      }
    });
    Object.keys(cnt).forEach(function (key) {
      var ab = key.split(':'), a = cellXY(g, +ab[0]), b = cellXY(g, +ab[1]);
      var hw = cnt[key] * BUNDLE_DRAW_M * g.ppm;
      out.push({ own: cnt[key] === 1 && last[key] !== undefined ? last[key] : -1,
        b: [Math.min(a[0], b[0]) - hw, Math.min(a[1], b[1]) - hw, Math.max(a[0], b[0]) + hw, Math.max(a[1], b[1]) + hw] });
    });
    return out;
  }

   
 
 
 
 
 
  function wallDist(g, own) {
    var N = g.W * g.H, D = new Uint8Array(N).fill(255), q = new Int32Array(N), h = 0, t = 0, k;
    for (k = 0; k < N; k++) {
      if (!own[k]) continue;
      var x = k % g.W, y = (k - x) / g.W, o = own[k];
      if (x === 0 || y === 0 || x === g.W - 1 || y === g.H - 1 ||
        own[k - 1] !== o || own[k + 1] !== o || own[k - g.W] !== o || own[k + g.W] !== o) { D[k] = 0; q[t++] = k; }
    }
    while (h < t) {
      k = q[h++];
      var nb = [k - 1, k + 1, k - g.W, k + g.W];
      for (var i = 0; i < 4; i++) {
        var m = nb[i];
        if (m < 0 || m >= N || own[m] !== own[k] || D[m] !== 255 || D[k] >= 254) continue;
        if ((i < 2) && Math.floor(m / g.W) !== Math.floor(k / g.W)) continue;   
        D[m] = D[k] + 1; q[t++] = m;
      }
    }
    return D;
  }

   
 
 
 
 
 
 
 
 
 
 
  var BALANCE_FROM = 1.08;       

   
 
 
 
 
  function bundleOnLoops(R, ppm) {
    var loops = [];
    Object.keys(R.byZone || {}).forEach(function (zi) {
      (R.byZone[zi] || []).forEach(function (l) {
        if (!l.sup) return;
        var xs = [], ys = [];
        l.sup.concat(l.ret).forEach(function (p) { xs.push(p[0]); ys.push(p[1]); });
        loops.push({ l: l, bb: [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)] });
      });
    });
    var hits = 0;
    (R.bundle || []).forEach(function (sg) {
      var hw = (sg.n || 1) * 0.02 * ppm;
      var bx = [Math.min(sg.a[0], sg.b[0]) - hw, Math.min(sg.a[1], sg.b[1]) - hw, Math.max(sg.a[0], sg.b[0]) + hw, Math.max(sg.a[1], sg.b[1]) + hw];
      loops.forEach(function (L) {
        if (sg.own === L.l || L.bb[0] > bx[2] || L.bb[2] < bx[0] || L.bb[1] > bx[3] || L.bb[3] < bx[1]) return;
        [L.l.sup, L.l.ret].forEach(function (P) {
          for (var i = 1; i < P.length; i++) {
            var a = P[i - 1], b = P[i];
            if (Math.max(a[0], b[0]) > bx[0] && Math.min(a[0], b[0]) < bx[2] && Math.max(a[1], b[1]) > bx[1] && Math.min(a[1], b[1]) < bx[3]) hits++;
          }
        });
      });
    });
    return hits;
  }
  function balanceLoops(f, g, own, zs, info, s, lim, res) {
    var worstSpread = function (R) {
      var w = 1, over = false;
      zs.forEach(function (Z) {
        var byR = {};
        (R.byZone[Z.i] || []).forEach(function (lp) {
          (byR[lp.ri] = byR[lp.ri] || []).push(lp.lenM);
          if (lp.lenM > lim + 0.5) over = true;
        });
        Object.keys(byR).forEach(function (ri) {
          var L = byR[ri];
          if (L.length > 1) w = Math.max(w, Math.max.apply(null, L) / Math.min.apply(null, L));
        });
      });
      return over ? Infinity : w;
    };
    var sumSpread = function (R) {
      var t = 0;
      zs.forEach(function (Z) {
        var byR = {};
        (R.byZone[Z.i] || []).forEach(function (lp) { (byR[lp.ri] = byR[lp.ri] || []).push(lp.lenM); });
        Object.keys(byR).forEach(function (ri) {
          var L = byR[ri];
          if (L.length > 1) t += Math.max.apply(null, L) / Math.min.apply(null, L) - 1;
        });
      });
      return t;
    };
    for (var pass = 0; pass < 3; pass++) {
      var saved = [], changed = false;
      zs.forEach(function (Z) {
        var I = info[Z.i];
        saved.push(I.w ? I.w.slice() : null);
        var byR = {};
        (res.byZone[Z.i] || []).forEach(function (lp) { (byR[lp.ri] = byR[lp.ri] || []).push(lp); });
        Object.keys(byR).forEach(function (ri) {
          var L = byR[ri], k = I.k[ri];
          if (L.length < 2 || L.length !== k) return;
          if (!I.poly && splitRect(I.rects[ri], k).grid) return;       
          var lens = L.map(function (l) { return l.lenM; });
          if (Math.max.apply(null, lens) / Math.min.apply(null, lens) < BALANCE_FROM) return;
          L.sort(function (a, b) { return a.ti - b.ti; });
          if (L.some(function (l, j) { return l.ti !== j; })) return;
          var T = lens.reduce(function (a, v) { return a + v; }, 0) / k;
          var cur = (I.w && I.w[ri]) || L.map(function () { return 1 / k; });
          var nw = L.map(function (l, j) {
            var lead = (l.lenM - l.loopM) / 2, want = Math.max(0.3 * l.loopM, T - 2 * lead);
            return cur[j] * want / Math.max(1e-6, l.loopM);
          });
          var sum = nw.reduce(function (a, v) { return a + v; }, 0);
          nw = nw.map(function (v) { return Math.max(0.5 / k, Math.min(1.6 / k, v / sum)); });
          sum = nw.reduce(function (a, v) { return a + v; }, 0);
          I.w = I.w || [];
          I.w[ri] = nw.map(function (v) { return v / sum; });
          changed = true;
        });
      });
      if (!changed) break;
      var res2 = layRound(f, g, own, zs, info, s, lim);
      
      
      var pfz = Object.keys(res2.polyFail || {});
      if (pfz.length) {
        pfz.forEach(function (zi) { zs.forEach(function (Z, j) { if (Z.i === +zi) info[Z.i].w = saved[j]; }); });
        res2 = layRound(f, g, own, zs, info, s, lim);
      }
      if (!Object.keys(res2.polyFail || {}).length &&
          worstSpread(res2) <= worstSpread(res) && sumSpread(res2) < sumSpread(res) - 0.02 &&
          bundleOnLoops(res2, g.ppm) <= bundleOnLoops(res, g.ppm)) { res = res2; continue; }
      zs.forEach(function (Z, j) { info[Z.i].w = saved[j]; });   
      break;
    }
    return res;
  }

   
 
 
 
 
 
 
 
  function splitPoly(g, cells, k, w) {
    if (k <= 1) return [cells.slice()];
    var best = null;
    ['x', 'y'].forEach(function (ax) {
      var key = function (c) { return ax === 'x' ? c % g.W : Math.floor(c / g.W); };
      var cnt = {}, keys = [];
      cells.forEach(function (c) { var q = key(c); if (!cnt[q]) { cnt[q] = 0; keys.push(q); } cnt[q]++; });
      keys.sort(function (a, b) { return a - b; });
      var total = cells.length, acc = 0, cut = [], fr = 0, wi = 0, i;
      for (i = 0; i < keys.length && cut.length < k - 1; i++) {
        acc += cnt[keys[i]];
        var want = (w && w.length === k) ? (fr + w[wi]) : (wi + 1) / k;
        if (acc >= want * total) { cut.push(keys[i]); fr = want; wi++; }
      }
      if (cut.length < k - 1) return;
      var parts = [];
      for (i = 0; i < k; i++) parts.push([]);
      cells.forEach(function (c) {
        var q = key(c), pi = 0;
        for (var j = 0; j < cut.length; j++) { if (q === cut[j]) return; if (q > cut[j]) pi = j + 1; }
        parts[pi].push(c);
      });
      var sc = 0;
      for (i = 0; i < k; i++) {
        if (parts[i].length < 20) return;
        
        var set = {}, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
        parts[i].forEach(function (c) { set[c] = 1; var cx = c % g.W, cy = (c - cx) / g.W; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy; });
        var seen = {}, st = [parts[i][0]], n = 0; seen[parts[i][0]] = 1;
        while (st.length) {
          var c0 = st.pop(); n++;
          [c0 - 1, c0 + 1, c0 - g.W, c0 + g.W].forEach(function (m) { if (set[m] && !seen[m]) { seen[m] = 1; st.push(m); } });
        }
        if (n !== parts[i].length) return;
        sc += 1 - parts[i].length / ((x1 - x0 + 1) * (y1 - y0 + 1));
      }
      if (!best || sc < best.sc - 1e-9) best = { sc: sc, parts: parts };
    });
    return best ? best.parts : null;
  }

   
 
 
 
 
 
  function stripOwners(g, own, lay, slabOf, slabs) {
    var N = g.W * g.H, W = g.W, res = new Int32Array(N).fill(-1), k, pass, i;
    var DX = [-1, 0, 1, -1, 1, -1, 0, 1], DY = [-1, -1, -1, 0, 0, 1, 1, 1];
    for (pass = 0; pass < 3; pass++) {
      var upd = [];
      for (k = 0; k < N; k++) {
        if (!own[k] || lay[k] || slabOf[k] >= 0 || res[k] >= 0) continue;
        var x = k % W, y = (k - x) / W, best = -1;
        for (i = 0; i < 8; i++) {
          var xx = x + DX[i], yy = y + DY[i];
          if (xx < 0 || yy < 0 || xx >= W || yy >= g.H) continue;
          var q = yy * W + xx, id = slabOf[q] >= 0 ? slabOf[q] : res[q];
          if (id >= 0 && slabs[id].cells && own[k] === slabs[id].zi + 1 && (best < 0 || id < best)) best = id;
        }
        if (best >= 0) upd.push(k, best);
      }
      for (i = 0; i < upd.length; i += 2) res[upd[i]] = upd[i + 1];
    }
    return res;
  }

   
  function segSegDist2(a, b, c, d) {
    var sd = function (p, u, v) {
      var dx = v[0] - u[0], dy = v[1] - u[1], L2 = dx * dx + dy * dy || 1;
      var t = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / L2));
      return Math.hypot(p[0] - u[0] - t * dx, p[1] - u[1] - t * dy);
    };
    var o = function (p, q, r2) { return (q[0] - p[0]) * (r2[1] - p[1]) - (q[1] - p[1]) * (r2[0] - p[0]); };
    var d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
    if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
    return Math.min(sd(a, c, d), sd(b, c, d), sd(c, a, b), sd(d, a, b));
  }
   
  function pipeClash(P, minD) {
    for (var i = 0; i + 1 < P.length; i++)
      for (var j = i + 3; j + 1 < P.length; j++) {
        var dd = segSegDist2(P[i], P[i + 1], P[j], P[j + 1]);
        if (dd < minD) {
          return true;
        }
      }
    return false;
  }

   
 
 
 
 
 
 
  function polyLoop(f, g, sl, id, slabOf, who, strip, s, entry) {
    var ppm = g.ppm, r = s / 3;
    if (!(r >= 1)) return null;
    var colds = (f.zones || []).filter(function (q) { return q.type === 'cold' && q.pts && q.pts.length > 2; });
    var bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    sl.cells.forEach(function (c) {
      var x = g.ox + (c % g.W) * g.c, y = g.oy + Math.floor(c / g.W) * g.c;
      if (x < bx0) bx0 = x; if (y < by0) by0 = y; if (x + g.c > bx1) bx1 = x + g.c; if (y + g.c > by1) by1 = y + g.c;
    });
    var mg = 3 * g.c;                                   
    bx0 -= mg; by0 -= mg; bx1 += mg; by1 += mg;
    var W = Math.ceil((bx1 - bx0) / r) + 2, H = Math.ceil((by1 - by0) / r) + 2;
    if (W * H > 300000) return null;
    var org = [bx0 - r, by0 - r], hh = Math.max(0, WALL_OFFSET_M * ppm - s / 2) + r / 2;
    var zp = sl.z.pts, M = new Uint8Array(W * H), cnt = 0, x, y;
    var probes = [[0, 0], [hh, 0], [-hh, 0], [0, hh], [0, -hh], [hh, hh], [hh, -hh], [-hh, hh], [-hh, -hh]];
    var nearCells = Math.ceil(hh / g.c) + 1;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var px = org[0] + (x + 0.5) * r, py = org[1] + (y + 0.5) * r;
      var cx = Math.floor((px - g.ox) / g.c), cy = Math.floor((py - g.oy) / g.c);
      if (cx < 0 || cy < 0 || cx >= g.W || cy >= g.H) continue;
      var k = cy * g.W + cx;
      var inSlab = slabOf[k] === id;
      if (!inSlab && strip[k] !== id) continue;
      if (who[k] !== -1 && who[k] !== id) continue;     
      
      if (!(inSlab && g.wallD && g.wallD[k] > nearCells)) {
        var okp = true;
        for (var pi = 0; pi < probes.length && okp; pi++) {
          var q = [px + probes[pi][0], py + probes[pi][1]];
          if (!pip(q, zp)) okp = false;
          else for (var ci = 0; ci < colds.length; ci++) if (pip(q, colds[ci].pts)) { okp = false; break; }
        }
        if (!okp) continue;
      }
      M[y * W + x] = 1; cnt++;
    }
    if (cnt * r * r / (ppm * ppm) < 1.2) return null;       
    
    
    var G = null, sup, ret;
    for (var pick = 0; pick < 8; pick++) {
      var G1 = contourGuide(M, W, H, r, org, s, entry, pick);
      if (!G1) break;
      var su = offsetOrtho(G1.guide, s / 2), re = offsetOrtho(G1.guide, -s / 2);
      if (su && re) {
        re = re.reverse();
        if (!pipeClash(su.concat(re), 0.7 * s)) { G = G1; sup = su; ret = re; break; }
      }
      if (pick + 1 >= G1.cands) break;
    }
    if (!G) return null;
    
    
    
    
    
    var segs = [], si, lim2 = POLY_VOID_M * ppm;
    [sup, ret].forEach(function (Pq) { for (si = 1; si < Pq.length; si++) segs.push([Pq[si - 1], Pq[si]]); });
    var void_ = 0, tot = 0;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (!M[y * W + x]) continue;
      tot++;
      var cxp = org[0] + (x + 0.5) * r, cyp = org[1] + (y + 0.5) * r, near = false;
      for (si = 0; si < segs.length; si++) {
        var a2 = segs[si][0], b2 = segs[si][1];
        if (cxp < Math.min(a2[0], b2[0]) - lim2 || cxp > Math.max(a2[0], b2[0]) + lim2 ||
            cyp < Math.min(a2[1], b2[1]) - lim2 || cyp > Math.max(a2[1], b2[1]) + lim2) continue;
        var ddx = b2[0] - a2[0], ddy = b2[1] - a2[1], L2 = ddx * ddx + ddy * ddy || 1;
        var tt = Math.max(0, Math.min(1, ((cxp - a2[0]) * ddx + (cyp - a2[1]) * ddy) / L2));
        if (Math.hypot(cxp - a2[0] - tt * ddx, cyp - a2[1] - tt * ddy) <= lim2) { near = true; break; }
      }
      if (!near) void_++;
    }
    if (tot && void_ / tot > POLY_VOID_MAX) {
      return null;
    }
    var gx0 = 1e9, gy0 = 1e9, gx1 = -1e9, gy1 = -1e9;
    G.guide.forEach(function (p) { if (p[0] < gx0) gx0 = p[0]; if (p[0] > gx1) gx1 = p[0]; if (p[1] < gy0) gy0 = p[1]; if (p[1] > gy1) gy1 = p[1]; });
    return { guide: G.guide, sup: sup, ret: ret, kind: 'spiral', box: [gx0 - s, gy0 - s, gx1 + s, gy1 + s] };
  }

   
  function layRound(f, g, own, zs, info, s, lim) {
    var N = g.W * g.H, ppm = g.ppm, slabs = [], polyFail = {};
    var slabOf = new Int32Array(N).fill(-1), edge = new Uint8Array(N);
    zs.forEach(function (Z) {
      var I0 = info[Z.i];
      if (I0.poly) {
        
        
        var parts = splitPoly(g, I0.poly.cells, I0.k[0], I0.w && I0.w[0]);
        if (!parts) { polyFail[Z.i] = 1; return; }
        parts.forEach(function (cells, ti) {
          var id = slabs.length, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
          cells.forEach(function (c) {
            var cx = c % g.W, cy = (c - cx) / g.W;
            if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
            slabOf[c] = id;
          });
          slabs.push({ zi: Z.i, ri: 0, ti: ti, z: Z.z, cells: cells, r: { x0: x0, x1: x1, y0: y0, y1: y1 } });
        });
        return;
      }
      info[Z.i].rects.forEach(function (r, ri) {
        splitRect(r, info[Z.i].k[ri], info[Z.i].w && info[Z.i].w[ri]).forEach(function (b, ti) {
          var id = slabs.length, x, y;
          slabs.push({ zi: Z.i, ri: ri, ti: ti, z: Z.z, r: b });
          for (y = b.y0; y <= b.y1; y++) for (x = b.x0; x <= b.x1; x++) {
            slabOf[y * g.W + x] = id;
            if (x === b.x0 || x === b.x1 || y === b.y0 || y === b.y1) edge[y * g.W + x] = 1;
          }
        });
      });
    });
    
    slabs.forEach(function (sl, id) {
      if (!sl.cells) return;
      sl.edgeCells = [];
      sl.cells.forEach(function (c) {
        var x = c % g.W, y = (c - x) / g.W;
        var inner = x > 0 && y > 0 && x < g.W - 1 && y < g.H - 1 &&
          slabOf[c - 1] === id && slabOf[c + 1] === id && slabOf[c - g.W] === id && slabOf[c + g.W] === id;
        if (!inner) { edge[c] = 1; sl.edgeCells.push(c); }
      });
    });
    
    var cost = new Float32Array(N), k, zb = g.zb;
    if (!zb) {                                  
      zb = [g.W, g.H, -1, -1];
      for (k = 0; k < N; k++) if (own[k]) {
        var cx = k % g.W, cy = Math.floor(k / g.W);
        zb = [Math.min(zb[0], cx), Math.min(zb[1], cy), Math.max(zb[2], cx), Math.max(zb[3], cy)];
      }
      g.zb = zb;
    }
    var doorsG = ((f.geom && f.geom.doors) || []).concat(typeof window !== 'undefined' && window.wallsDoorsOf ? window.wallsDoorsOf(f) : []).filter(function (d) { return d && isFinite(d.x) && isFinite(d.y) && d.w > 0; });
    var wallCost = doorsG.length ? COST_WALL_DOOR : COST_WALL;
    for (k = 0; k < N; k++) {
      var kx = k % g.W, ky = Math.floor(k / g.W);
      var outside = kx < zb[0] || ky < zb[1] || kx > zb[2] || ky > zb[3];
      cost[k] = slabOf[k] >= 0 ? (edge[k] ? COST_EDGE : COST_IN) :
        (g.cold[k] || outside ? COST_IN : (own[k] ? COST_FREE : wallCost));
      
      if (own[k] && g.wallD) {
        if (g.wallD[k] > LEAD_WALL_CELLS) cost[k] += COST_MID;
        else if (g.wallD[k] < 3 && slabOf[k] < 0) cost[k] += (3 - g.wallD[k]) * COST_NEAR_WALL;
      }
    }
    
    doorsG.forEach(function (d) {
      var da = (d.ang || 0) * Math.PI / 180, ux = Math.cos(da), uy = Math.sin(da);
      var hu = d.w * 0.4, hv = 0.35 * g.ppm, rr = Math.abs(ux) * hu + Math.abs(uy) * hv, rv = Math.abs(uy) * hu + Math.abs(ux) * hv;
      var c0 = cellAt(g, [d.x - rr, d.y - rv]), c1 = cellAt(g, [d.x + rr, d.y + rv]);
      for (var y = Math.floor(c0 / g.W); y <= Math.floor(c1 / g.W); y++) {
        for (var x = c0 % g.W; x <= c1 % g.W; x++) {
          var q = y * g.W + x, cp = cellXY(g, q), du = (cp[0] - d.x) * ux + (cp[1] - d.y) * uy, dv = -(cp[0] - d.x) * uy + (cp[1] - d.y) * ux;
          if (Math.abs(du) <= hu && Math.abs(dv) <= hv && slabOf[q] < 0 && !g.cold[q] && cost[q] > 3) cost[q] = 3;
        }
      }
    });
    
    usableLeads(f).forEach(function (L) {
      var P = L.pts || [];
      for (var j = 1; j < P.length; j++) {
        var a = P[j - 1], b = P[j], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (g.c / 2)));
        for (var t = 0; t <= n; t++) {
          var q = cellAt(g, [a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]);
          cost[q] = Math.min(cost[q], COST_DRAWN);
        }
      }
    });
    var src = f.coll ? cellAt(g, [f.coll.x, f.coll.y]) : -1;
    
    var goal = new Int32Array(N).fill(-1);
    for (k = 0; k < N; k++) if (edge[k] && slabOf[k] >= 0) goal[k] = slabOf[k];
    var R = src >= 0 ? routeAll(g, cost, src, goal, slabs.length) : null;
    
    var paths = slabs.map(function (sl, id) {
      if (!R) return null;
      var b = sl.r, best = -1, bd = Infinity, x, y, d;
      if (sl.edgeCells) {
        sl.edgeCells.forEach(function (c) {
          for (var d2 = 0; d2 < 4; d2++) {
            var st2 = c * 4 + d2;
            if (R.dist[st2] < bd) { bd = R.dist[st2]; best = st2; }
          }
        });
      } else for (y = b.y0; y <= b.y1; y++) for (x = b.x0; x <= b.x1; x++) {
        if (!(x === b.x0 || x === b.x1 || y === b.y0 || y === b.y1)) continue;
        for (d = 0; d < 4; d++) {
          var st = (y * g.W + x) * 4 + d;
          if (R.dist[st] < bd) { bd = R.dist[st]; best = st; }
        }
      }
      if (best < 0) return null;
      var cells = [];
      for (var q = best; q >= 0; q = R.prev[q]) cells.push(q >> 2);
      cells.reverse();
      return { id: id, cells: cells };
    });
    
    
    
    
    var through = new Int32Array(N), entryOf = new Int32Array(N).fill(-1);
    paths.forEach(function (P) {
      if (!P) return;
      P.cells.forEach(function (c, i) {
        through[c]++;
        if (i >= P.cells.length - 2) entryOf[c] = entryOf[c] === -1 ? P.id : -2;
        else entryOf[c] = -2;
      });
    });
    var who = new Int32Array(N).fill(-1), blocked = new Uint8Array(N);
    for (k = 0; k < N; k++) {
      if (!through[k]) continue;
      var rr = Math.max(1, Math.ceil((through[k] * LEAD_PIPE_M + 0.05) / CELL_M - 0.5));
      var own1 = through[k] === 1 ? entryOf[k] : -2;      
      var x0 = k % g.W, y0 = Math.floor(k / g.W);
      for (var yy = y0 - rr; yy <= y0 + rr; yy++) for (var xx = x0 - rr; xx <= x0 + rr; xx++) {
        if (xx < 0 || yy < 0 || xx >= g.W || yy >= g.H) continue;
        var q = yy * g.W + xx;
        who[q] = (own1 >= 0 && (who[q] === -1 || who[q] === own1)) ? own1 : -2;
        blocked[q] = 1;
      }
    }
    var byZone = {}, used = [], okBuf = new Uint8Array(N), boxes = bundleBoxes(g, paths);
    var strip = null;
    if (slabs.some(function (s0) { return s0.cells; })) strip = stripOwners(g, own, g.lay, slabOf, slabs);
    slabs.forEach(function (sl, id) {
      var Rp, L, P = paths[id], entry;
      if (sl.cells) {
        
        entry = P ? cellXY(g, P.cells[P.cells.length - 1]) : (f.coll ? [f.coll.x, f.coll.y] : null);
        L = polyLoop(f, g, sl, id, slabOf, who, strip, s, entry);
        if (!L) { polyFail[sl.zi] = 1; return; }
        Rp = L.box;
      } else {
      
      var b = sl.r, ok = okBuf, x, y;
      for (y = b.y0; y <= b.y1; y++) for (x = b.x0; x <= b.x1; x++) {
        var wq = who[y * g.W + x];
        ok[y * g.W + x] = (wq === -1 || wq === id) ? 1 : 0;
      }
      var r = maxRect(g, ok, [b.x0, b.y0, b.x1, b.y1]);
      for (y = b.y0; y <= b.y1; y++) for (x = b.x0; x <= b.x1; x++) ok[y * g.W + x] = 0;
      if (!r || r.area * CELL_M * CELL_M < 0.2) return;
      Rp = [g.ox + r.x0 * g.c, g.oy + r.y0 * g.c, g.ox + (r.x1 + 1) * g.c, g.oy + (r.y1 + 1) * g.c];
      entry = P ? cellXY(g, P.cells[P.cells.length - 1]) : (f.coll ? [f.coll.x, f.coll.y] : null);
      snapToWalls(Rp, r, sl, id, g, own, boxes, s, f, entry);
      var shortM = Math.min(Rp[2] - Rp[0], Rp[3] - Rp[1]) / ppm;
      var kind = sl.z.lay === 'snake' || sl.z.lay === 'spiral' ? sl.z.lay : (shortM < SNAKE_BELOW_M ? 'snake' : 'spiral');
      L = loopInRect(Rp, s, kind, entry);
      if (!L) return;
      }
      
      var lead = [];
      if (P) {
        lead = [[f.coll.x, f.coll.y]].concat(P.cells.map(function (c) { return cellXY(g, c); }));
        lead = orthoPath(lead.concat([L.guide[0]]));
        P.head = [[f.coll.x, f.coll.y], cellXY(g, P.cells[0])];
        P.tail = orthoPath([cellXY(g, P.cells[P.cells.length - 1]), L.guide[0]]);
      }
      var loopM = (lenPoly(L.sup) + lenPoly(L.ret) +
        Math.hypot(L.sup[L.sup.length - 1][0] - L.ret[0][0], L.sup[L.sup.length - 1][1] - L.ret[0][1])) / ppm;
      var leadM = lead.length ? lenPoly(lead) / ppm : 0;
      var lenM = loopM + 2 * leadM;
      var loop = { sup: L.sup, ret: L.ret, kind: L.kind, lead: lead,
        lenM: lenM, m: Math.round(lenM), loopM: loopM, ri: sl.ri, ti: sl.ti, rect: Rp };
      (byZone[sl.zi] = byZone[sl.zi] || []).push(loop);
      if (P) { P.loop = loop; used.push(P); }
    });
    var headN = used.length;
    used.forEach(function (P) { P.headN = headN; });
    if (used.length) used.slice(1).forEach(function (P) { P.head = null; });
    return { byZone: byZone, bundle: g && used.length ? bundleSegs(g, used) : [], blocked: blocked, polyFail: polyFail };
  }

   
  function offsetPoly(pts, o) {
    return pts.map(function (p, i) {
      var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var L = Math.hypot(dx, dy) || 1;
      return [p[0] - dy / L * o, p[1] + dx / L * o];
    });
  }

  function pathD(pts, t) {
    return pts.map(function (p, i) {
      return (i ? 'L' : 'M') + n(t.X(p[0])) + ',' + n(t.Y(p[1]));
    }).join('');
  }

   
 
 
 
 
  function pathR(pts, t, r) {
    if (!pts || pts.length < 3) return pathD(pts, t);
    var P = pts.map(function (p) { return [t.X(p[0]), t.Y(p[1])]; });
    var d = ['M' + n(P[0][0]) + ',' + n(P[0][1])];
    for (var i = 1; i < P.length - 1; i++) {
      var a = P[i - 1], b = P[i], c = P[i + 1];
      var l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      var l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      var rr = Math.min(r, l1 / 2, l2 / 2);
      if (rr < 0.05) { d.push('L' + n(b[0]) + ',' + n(b[1])); continue; }
      var p1 = [b[0] + (a[0] - b[0]) / l1 * rr, b[1] + (a[1] - b[1]) / l1 * rr];
      var p2 = [b[0] + (c[0] - b[0]) / l2 * rr, b[1] + (c[1] - b[1]) / l2 * rr];
      d.push('L' + n(p1[0]) + ',' + n(p1[1]));
      d.push('Q' + n(b[0]) + ',' + n(b[1]) + ' ' + n(p2[0]) + ',' + n(p2[1]));
    }
    var L = P[P.length - 1];
    d.push('L' + n(L[0]) + ',' + n(L[1]));
    return d.join('');
  }

   
 
 
 
 
 
 
 
  function wallsBody(f, t) {
    var g = f.geom;
    if (!g || !(g.walls || []).length) return '';
    var o = [];

    
    o.push('<g transform="translate(1.5,1.5)" style="fill:#e2e2e2;stroke:none;fill-rule:evenodd">');
    g.walls.forEach(function (pl) { o.push('<path d="' + pathD(pl, t) + 'Z"/>'); });
    o.push('</g>');
    o.push('<g style="fill:#848484;stroke:#555;stroke-width:0.12;fill-rule:evenodd">');
    g.walls.forEach(function (pl) { o.push('<path d="' + pathD(pl, t) + 'Z"/>'); });
    o.push('</g>');
    
    
    (g.wins || []).forEach(function (w) {
      var L = w.w * t.s, th = Math.max(0.7, 0.32 * (f.pxPerM || 100) * t.s);
      o.push('<g transform="translate(' + n(t.X(w.x)) + ',' + n(t.Y(w.y)) +
        ') rotate(' + (w.ang || 0) + ')">' +
        '<rect x="' + n(-L / 2) + '" y="' + n(-th / 2) + '" width="' + n(L) +
        '" height="' + n(th) + '" style="fill:#ffffff;stroke:#5b6675;stroke-width:0.12"/>' +
        '<line x1="' + n(-L / 2) + '" y1="' + n(-th / 6) + '" x2="' + n(L / 2) +
        '" y2="' + n(-th / 6) + '" style="stroke:#5b6675;stroke-width:0.1"/>' +
        '<line x1="' + n(-L / 2) + '" y1="' + n(th / 6) + '" x2="' + n(L / 2) +
        '" y2="' + n(th / 6) + '" style="stroke:#5b6675;stroke-width:0.1"/></g>');
    });
    

    
    
    (g.doors || []).forEach(function (d) {
      var L = d.w * t.s, th = Math.max(0.7, 0.32 * (f.pxPerM || 100) * t.s);
      var hx = (d.hinge < 0 ? -1 : 1) * L / 2;          
      var sy = (d.side < 0 ? -1 : 1);                   
      var tipX = hx, tipY = sy * L;                     
      var arc = 'M' + n(hx - (d.hinge < 0 ? -L : L)) + ',0' +
        ' A' + n(L) + ',' + n(L) + ' 0 0 ' + ((d.hinge < 0) === (sy > 0) ? 1 : 0) + ' ' +
        n(tipX) + ',' + n(tipY);
      o.push('<g transform="translate(' + n(t.X(d.x)) + ',' + n(t.Y(d.y)) +
        ') rotate(' + (d.ang || 0) + ')">' +
        '<rect x="' + n(-L / 2) + '" y="' + n(-th / 2) + '" width="' + n(L) +
        '" height="' + n(th) + '" style="fill:#ffffff;stroke:none"/>' +
        '<path d="' + arc + '" style="fill:none;stroke:#5b6675;stroke-width:0.12"/>' +
        '<line x1="' + n(hx) + '" y1="0" x2="' + n(tipX) + '" y2="' + n(tipY) +
        '" style="stroke:#5b6675;stroke-width:0.25"/></g>');
    });
    return o.join('');
  }

   
  function collectorMark(c, t, f, o, noLabel) {
    var w = Math.max(3.5, 0.55 * (f.pxPerM || 100) * t.s), h = w * 0.36;
    var X = t.X(c.x), Y = t.Y(c.y), ang = f.coll === c ? collAngle(f, 'tp') : 0, vert = ang % 180 === 90;
    
    
    o.push('<g' + (ang ? ' transform="rotate(' + ang + ' ' + n(X) + ' ' + n(Y) + ')"' : '') + '>');
    o.push('<rect x="' + n(X - w / 2) + '" y="' + n(Y - h / 2) + '" width="' + n(w) + '" height="' + n(h) +
      '" rx="0.5" style="fill:#ffffff;stroke:#b35900;stroke-width:0.5"/>');
    for (var s2 = -1; s2 <= 1; s2++) {
      var xs = X + s2 * w / 3.4;
      o.push('<line x1="' + n(xs) + '" y1="' + n(Y - h / 2 - 1.1) + '" x2="' + n(xs) + '" y2="' + n(Y - h / 2) +
        '" style="stroke:#b35900;stroke-width:0.45"/>');
    }
    o.push('</g>');
    
    if (!noLabel) o.push(txt(X, Y + (vert ? w : h) / 2 + 3.1, 'Коллектор ТП', { size: 2.8, anchor: 'middle', fill: '#b35900' }));
  }

  var COL_SUP = '#c74e28', COL_RET = '#24669b';

  
  
  
  
  
  
  
  var UFH_DT = 5, UFH_C = 1.163;
  function ufhDt() {
    try {
      if (window.app && app._ufhBal && app._ufhBal.dT > 0) return app._ufhBal.dT;
    } catch (e) {   }
    return UFH_DT;
  }

   
  function qUdeFor(stepMm) {
    return stepMm === 100 ? 90 : (stepMm === 200 ? 50 : 70);
  }

   
  function flowLmin(qW) {
    return qW / (UFH_C * ufhDt()) / 60;
  }

   
  function num1(v) { return v.toFixed(1).replace('.', ','); }

   
  function roomOf(zName, rooms) {
    var key = String(zName || '').trim().toLowerCase();
    if (!key) return null;
    for (var i = 0; i < (rooms || []).length; i++)
      if (String(rooms[i].name || '').trim().toLowerCase() === key) return rooms[i];
    return null;
  }

   
 
 
 
 
 
  function zoneHeat(room, area, stepMm) {
    var cap = area * qudOf(room, stepMm);
    return (room && room.q > 0) ? Math.min(room.q, cap) : cap;
  }

   
 
 
 
  function qudOf(room, stepMm) {
    return (room && room.qud > 0) ? room.qud : qUdeFor(stepMm);
  }

   
 
  function serpentine(z, t, f, stepMm, cid) {
    var o = [];
    o.push('<clipPath id="' + cid + '"><polygon points="' + polyPts(z.pts, t.X, t.Y) + '"/></clipPath>');
    var bb = bbox(z.pts);
    var stepPx = stepMm / 1000 * f.pxPerM;          
    var x0 = t.X(bb[0]) + 1, x1 = t.X(bb[2]) - 1;
    var snake = function (yFrom, col) {
      var d = [], dir = 0;
      for (var y = yFrom; y <= bb[3]; y += 2 * stepPx) {
        var Y = t.Y(y);
        if (!d.length) d.push('M' + n(dir ? x1 : x0) + ',' + n(Y));
        d.push('L' + n(dir ? x0 : x1) + ',' + n(Y));
        var yn = y + 2 * stepPx;
        if (yn <= bb[3]) d.push('L' + n(dir ? x0 : x1) + ',' + n(t.Y(yn)));
        dir = 1 - dir;
      }
      if (d.length)
        o.push('<path d="' + d.join('') + '" clip-path="url(#' + cid + ')"' +
          ' style="fill:none;stroke:' + col + ';stroke-width:0.5"/>');
    };
    snake(bb[1] + stepPx / 2, COL_SUP);
    snake(bb[1] + stepPx * 1.5, COL_RET);
    return o.join('');
  }

   
 
 
 
 
 
  function loopRows(f, stepMm, rooms) {
    var out = [], no = 0, zno = 0;
    floorLoops(f, stepMm, loopLimit(stepMm)).forEach(function (Z) {
      var k = Z.loops.length;
      var zName = Z.name || 'зона ' + (++zno);
      
      
      
      
      var rm = roomOf(Z.name, rooms), s = stepMm / 1000;
      var laidSum = Z.est ? 0 : Z.loops.reduce(function (a, lp) { return a + (lp.loopM || 0); }, 0);
      Z.loops.forEach(function (lp, li) {
        var q;
        if (laidSum > 0 && lp.loopM > 0) {
          var cap = lp.loopM * s * qudOf(rm, stepMm);
          q = (rm && rm.q > 0) ? Math.min(rm.q * lp.loopM / laidSum, cap) : cap;
        } else q = zoneHeat(rm, Z.area, stepMm) / k;
        out.push({ no: ++no, name: zName + (k > 1 ? ' ' + (li + 1) + '/' + k : ''),
          area: Z.area / k, step: stepMm, m: lp.m, flow: flowLmin(q),
          byLoss: !!rm, est: !!Z.est, zi: Z.i, k: k, li: li, loop: lp });
      });
    });
    return out;
  }

  

  
  
  

  var ISO_C = Math.cos(Math.PI / 6), ISO_S = Math.sin(Math.PI / 6);
  var ISO_BOX = { x0: 62, y0: 30, x1: 372, y1: 246 };   

   
 
 
 
 
  function isoRect(f) {
    var g = f.geom;
    if (!g || !(g.walls || []).length || !f.pxPerM) return { x0: 0, y0: 0, x1: f.w, y1: f.h };
    var pts = [];
    g.walls.forEach(function (pl) { pl.forEach(function (p) { pts.push(p); }); });
    (f.zones || []).forEach(function (z) { (z.pts || []).forEach(function (p) { pts.push(p); }); });
    var b = bbox(pts), pad = 0.6 * f.pxPerM;
    return { x0: b[0] - pad, y0: b[1] - pad, x1: b[2] + pad, y1: b[3] + pad };
  }

   
 
 
 
  function isoFit(f, box) {
    var B = box || ISO_BOX;
    var raw = function (px, py, z) {
      return [(px - py) * ISO_C, (px + py) * ISO_S - (z || 0)];
    };
    var R = isoRect(f);
    var cor = [raw(R.x0, R.y0, 0), raw(R.x1, R.y0, 0), raw(R.x1, R.y1, 0), raw(R.x0, R.y1, 0)];
    var bb = bbox(cor);
    var s = Math.min((B.x1 - B.x0) / (bb[2] - bb[0]), (B.y1 - B.y0) / (bb[3] - bb[1]));
    var ox = B.x0 + ((B.x1 - B.x0) - (bb[2] - bb[0]) * s) / 2 - bb[0] * s;
    var oy = B.y0 + ((B.y1 - B.y0) - (bb[3] - bb[1]) * s) / 2 - bb[1] * s;
    var P = function (px, py, z) {
      var r = raw(px, py, z);
      return [ox + r[0] * s, oy + r[1] * s];
    };
    return {
      s: s, P: P,
      X: function (px, py, z) { return P(px, py, z)[0]; },
      Y: function (px, py, z) { return P(px, py, z)[1]; },
      
      mm: function (v) { return (v / 1000) * (f.pxPerM || 100); }
    };
  }

   
  function isoPath(pts, t, z) {
    return pts.map(function (p, i) {
      var q = t.P(p[0], p[1], z || 0);
      return (i ? 'L' : 'M') + n(q[0]) + ',' + n(q[1]);
    }).join('');
  }

  function isoPoly(pts, t, z) {
    return pts.map(function (p) {
      var q = t.P(p[0], p[1], z || 0);
      return n(q[0]) + ',' + n(q[1]);
    }).join(' ');
  }

   
 
 
 
 
 
   
 
 
 
 
 
 
 
  function isoWalls(f, t, o, hMm) {
    if (f.geom && (f.geom.walls || []).length) return isoWallsGeom(f, t, o, hMm);
    var h = t.mm(hMm || 2700);
    var R = isoRect(f);
    [[[R.x0, R.y0], [R.x1, R.y0]], [[R.x0, R.y0], [R.x0, R.y1]]].forEach(function (e) {
      var a = t.P(e[0][0], e[0][1], 0), b = t.P(e[1][0], e[1][1], 0);
      var b2 = t.P(e[1][0], e[1][1], h), a2 = t.P(e[0][0], e[0][1], h);
      o.push('<polygon points="' + [a, b, b2, a2].map(function (p) {
        return n(p[0]) + ',' + n(p[1]);
      }).join(' ') + '" style="fill:#eef1f4;fill-opacity:0.5;stroke:#8a9099;stroke-width:0.25"/>');
    });
  }

   
 
 
 
 
 
 
  function isoWallsGeom(f, t, o, hMm) {
    var g = f.geom, ppm = f.pxPerM || 100;
    var hz = t.mm(hMm || 2700), low = t.mm(200);
    var P2 = function (p, z) { var q = t.P(p[0], p[1], z); return n(q[0]) + ',' + n(q[1]); };
    
    var edges = [];
    g.walls.forEach(function (ring) {
      for (var i = 0; i < ring.length; i++) {
        var a = ring[i], b = ring[(i + 1) % ring.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 1) edges.push({ a: a, b: b });
      }
    });
    var dep = function (e) { return e.a[0] + e.a[1] + e.b[0] + e.b[1]; };
    edges.sort(function (p, q) { return dep(p) - dep(q); }).forEach(function (e) {
      o.push('<polygon points="' + [P2(e.a, 0), P2(e.b, 0), P2(e.b, low), P2(e.a, low)].join(' ') +
        '" style="fill:#a9b2bf;stroke:#7d8795;stroke-width:0.12"/>');
    });
    g.walls.forEach(function (ring) {      
      o.push('<path d="' + isoPath(ring, t, low) + 'Z" style="fill:#8b98ab;stroke:#5b6675;stroke-width:0.12"/>');
    });

    
    
    
    
    var rooms = (f.zones || []).filter(function (z) { return z.pts && z.pts.length >= 3 && z.type !== 'cold'; });
    if (!rooms.length) return;
    var inAny = function (p) { return rooms.some(function (z) { return pip(p, z.pts); }); };
    var runs = [], seen = {}, STEP = 0.4 * ppm, K = Math.SQRT1_2;
    rooms.forEach(function (z) {
      for (var i = 0; i < z.pts.length; i++) {
        var a = z.pts[i], b = z.pts[(i + 1) % z.pts.length];
        var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
        if (L < 0.3 * ppm) continue;
        var nx = -dy / L, ny = dx / L;
        
        var mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pip([mid[0] + nx * 0.12 * ppm, mid[1] + ny * 0.12 * ppm], z.pts)) { nx = -nx; ny = -ny; }
        if ((nx + ny) * K > -0.3) continue;             
        var cells = Math.max(1, Math.round(L / STEP)), run = null;
        for (var c = 0; c < cells; c++) {
          var t0 = c / cells, t1 = (c + 1) / cells, tm = (t0 + t1) / 2;
          var sm = [a[0] + dx * tm, a[1] + dy * tm];
          var ext = !inAny([sm[0] + nx * 0.4 * ppm, sm[1] + ny * 0.4 * ppm]);
          if (ext) {
            var p0 = [a[0] + dx * t0, a[1] + dy * t0], p1 = [a[0] + dx * t1, a[1] + dy * t1];
            if (run) run.b = p1; else { run = { a: p0, b: p1, nx: nx, ny: ny }; runs.push(run); }
          } else run = null;
        }
      }
    });
    
    runs = runs.filter(function (r) {
      var k = [r.a[0], r.a[1], r.b[0], r.b[1]].map(function (v) { return Math.round(v / 3); }).join(',');
      if (seen[k]) return false;
      seen[k] = 1; return true;
    });
    runs.sort(function (p, q) { return dep(p) - dep(q); });
    var Tk = 0.22 * ppm, sill = t.mm(900), head = t.mm(2100), usedWin = {};
    runs.forEach(function (r) {
      var tone = Math.abs(r.nx) > Math.abs(r.ny) ? '#e4e8ed' : '#f1f3f6';     
      o.push('<polygon points="' + [P2(r.a, 0), P2(r.b, 0), P2(r.b, hz), P2(r.a, hz)].join(' ') +
        '" style="fill:' + tone + ';stroke:#8a9099;stroke-width:0.2"/>');
      var ao = [r.a[0] + r.nx * Tk, r.a[1] + r.ny * Tk], bo = [r.b[0] + r.nx * Tk, r.b[1] + r.ny * Tk];
      o.push('<polygon points="' + [P2(r.a, hz), P2(r.b, hz), P2(bo, hz), P2(ao, hz)].join(' ') +
        '" style="fill:#c9ced6;stroke:#8a9099;stroke-width:0.2"/>');
      
      var ux = r.b[0] - r.a[0], uy = r.b[1] - r.a[1], RL = Math.hypot(ux, uy) || 1;
      ux /= RL; uy /= RL;
      (g.wins || []).forEach(function (w, wi) {
        if (usedWin[wi]) return;
        var vx = w.x - r.a[0], vy = w.y - r.a[1];
        var along = vx * ux + vy * uy, across = -vx * uy + vy * ux;
        if (along < -0.2 * ppm || along > RL + 0.2 * ppm || Math.abs(across) > 0.6 * ppm) return;
        usedWin[wi] = 1;
        var half = (w.w || 0.9 * ppm) / 2, s0 = Math.max(0, along - half), s1 = Math.min(RL, along + half);
        var A = [r.a[0] + ux * s0, r.a[1] + uy * s0], B = [r.a[0] + ux * s1, r.a[1] + uy * s1];
        var M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        o.push('<polygon points="' + [P2(A, sill), P2(B, sill), P2(B, head), P2(A, head)].join(' ') +
          '" style="fill:#cfe4f5;stroke:#5b6675;stroke-width:0.25"/>');
        var m1 = t.P(M[0], M[1], sill), m2 = t.P(M[0], M[1], head);
        o.push('<line x1="' + n(m1[0]) + '" y1="' + n(m1[1]) + '" x2="' + n(m2[0]) + '" y2="' + n(m2[1]) +
          '" style="stroke:#5b6675;stroke-width:0.2"/>');
      });
    });
  }

   
  function isoShell(f, t, o) {
    var geom = f.geom && (f.geom.walls || []).length;
    if (geom) { isoSlab(f, t, o); isoWalls(f, t, o); }
    else { isoWalls(f, t, o); isoSlab(f, t, o); }
  }

  function isoSlab(f, t, o, thick) {
    var th = t.mm(thick == null ? 250 : thick);
    var R = isoRect(f);
    var top = [[R.x0, R.y0], [R.x1, R.y0], [R.x1, R.y1], [R.x0, R.y1]];
    
    [[[R.x1, R.y0], [R.x1, R.y1]], [[R.x1, R.y1], [R.x0, R.y1]]].forEach(function (e) {
      var a = t.P(e[0][0], e[0][1], 0), b = t.P(e[1][0], e[1][1], 0);
      var a2 = t.P(e[0][0], e[0][1], -th), b2 = t.P(e[1][0], e[1][1], -th);
      o.push('<polygon points="' + [a, b, b2, a2].map(function (p) {
        return n(p[0]) + ',' + n(p[1]);
      }).join(' ') + '" style="fill:#d9dde2;stroke:#8a9099;stroke-width:0.25"/>');
    });
    o.push('<polygon points="' + isoPoly(top, t, 0) +
      '" style="fill:#f2f4f6;stroke:#8a9099;stroke-width:0.3"/>');
  }


   
 
 
 
 
 
 
  function isoCardColumns(o, cards, W) {
    var mid = (ISO_BOX.x0 + ISO_BOX.x1) / 2, L = [], R = [], yMin = 30, yMax = 248, gap = 2.2, extra = [];
    cards.forEach(function (c) { (c.p[0] < mid ? L : R).push(c); });
    [[L, 24, 1], [R, 378, -1]].forEach(function (g) {
      var arr = g[0].slice().sort(function (a, b) { return a.p[1] - b.p[1]; }), x = g[1], dir = g[2], i;
      var fit2 = function (gp) {
        arr.forEach(function (c) {
          c.h = 5.4 * c.lines.length;
          c.y = Math.max(yMin, Math.min(yMax - c.h, c.p[1] - c.h / 2));
        });
        for (i = 1; i < arr.length; i++) if (arr[i].y < arr[i - 1].y + arr[i - 1].h + gp) arr[i].y = arr[i - 1].y + arr[i - 1].h + gp;
        for (i = arr.length - 1; i >= 0; i--) {
          var lim = (i === arr.length - 1 ? yMax : arr[i + 1].y - gp) - arr[i].h;
          if (arr[i].y > lim) arr[i].y = lim;
        }
        return !arr.length || arr[0].y >= yMin - 0.01;
      };
      if (!fit2(gap) && !fit2(0.8)) {
        
        while (arr.length && !fit2(0.8)) extra.push(arr.pop());
      }
      arr.forEach(function (c) {
        isoCard(o, x, c.y, c.lines, W);
        var ex = dir > 0 ? x + W : x, ey = c.y + c.h / 2;
        var pts = Math.abs(ey - c.p[1]) < 0.5 ? [[ex, ey], c.p] : [[ex, ey], [ex + dir * 7, ey], c.p];
        o.push('<polyline points="' + pts.map(function (q) { return n(q[0]) + ',' + n(q[1]); }).join(' ') +
          '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
        o.push('<circle cx="' + n(c.p[0]) + '" cy="' + n(c.p[1]) + '" r="0.6" style="fill:#000"/>');
      });
    });
    extra.forEach(function (c) {
      o.push('<rect x="' + n(c.p[0] - 2.4) + '" y="' + n(c.p[1] - 5) + '" width="4.8" height="4.4" rx="0.6"' +
        ' style="fill:#ffffff;stroke:#000;stroke-width:0.2"/>');
      o.push(txt(c.p[0], c.p[1] - 1.7, String(c.no || c.lines[0].replace(/\D+/g, '')), { size: 3.1, anchor: 'middle' }));
    });
  }


  function isoCard(o, x, y, lines, w) {
    w = w || 30;
    var h = 5.4 * lines.length;
    o.push('<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) +
      '" style="fill:#ffffff;stroke:#000;stroke-width:0.25"/>');
    lines.forEach(function (s, i) {
      if (i) o.push('<line x1="' + n(x) + '" y1="' + n(y + 5.4 * i) + '" x2="' + n(x + w) +
        '" y2="' + n(y + 5.4 * i) + '" style="stroke:#000;stroke-width:0.2"/>');
      o.push(txt(x + w / 2, y + 5.4 * i + 3.6, s, { size: 3.1, anchor: 'middle' }));
    });
    return h;
  }

   
  function isoTpBody(f, num, stepMm, rooms, bare) {
    var t = isoFit(f), o = [];
    if (!bare) isoShell(f, t, o);
    rooms = (rooms || []).filter(function (r) { return (r.floor || 1) === num; });

    var cards = [];
    
    var isoFL = floorLoops(f, stepMm, loopLimit(stepMm)), isoLoops = [];
    isoFL.forEach(function (Z) { Z.loops.forEach(function (l) { isoLoops.push(l); }); });
    var isoPairs = leadPairs(f, isoLoops, f.pxPerM || 100);
    if (isoPairs.length) {
      isoPairs.forEach(function (pr) {
        o.push('<path d="' + isoPath(pr.sup, t) + '" style="fill:none;stroke:' + V_SUP + ';stroke-width:0.32;stroke-linejoin:round"/>');
        o.push('<path d="' + isoPath(pr.ret, t) + '" style="fill:none;stroke:' + V_RET + ';stroke-width:0.32;stroke-linejoin:round"/>');
      });
    } else (isoFL.bundle || []).forEach(function (sg) {
      o.push('<path d="' + isoPath([sg.a, sg.b], t) + '" style="fill:none;stroke:' + COL_BUNDLE +
        ';stroke-opacity:0.85;stroke-width:' + n(Math.max(0.4, sg.n * 2 * BUNDLE_DRAW_M * (f.pxPerM || 100) * t.s)) +
        ';stroke-linecap:square"/>');
    });
    loopRows(f, stepMm, rooms).forEach(function (R) {
      var lp = R.loop;
      if (!lp.sup) return;
      var sE = lp.sup[lp.sup.length - 1], rS = lp.ret[0];
      o.push('<path d="' + isoPath(lp.sup, t) + '" style="fill:none;stroke:' + COL_SUP +
        ';stroke-width:0.4"/>');
      o.push('<path d="' + isoPath([sE, rS], t) + '" style="fill:none;stroke:' + COL_RET +
        ';stroke-width:0.4"/>');
      o.push('<path d="' + isoPath(lp.ret, t) + '" style="fill:none;stroke:' + COL_RET +
        ';stroke-width:0.4"/>');
      var mid = lp.sup[Math.floor(lp.sup.length / 2)];
      cards.push({ p: t.P(mid[0], mid[1], 0), lines: ['Контур ' + R.no,
        'Шаг ' + R.step + ' мм', 'L = ' + R.m + ' м', num1(R.flow) + ' л/мин'] });
    });

    if (bare) {                       
      if (f.coll) {
        var cb = t.P(f.coll.x, f.coll.y, 0);
        o.push('<circle cx="' + n(cb[0]) + '" cy="' + n(cb[1]) +
          '" r="2" style="fill:#fff;stroke:' + COLT.tp + ';stroke-width:0.5"/>');
      }
      return o.join('');
    }
    
    isoCardColumns(o, cards, 34);

    if (f.coll) {
      var c = t.P(f.coll.x, f.coll.y, 0);
      o.push('<circle cx="' + n(c[0]) + '" cy="' + n(c[1]) +
        '" r="2.4" style="fill:#fff;stroke:' + COLT.tp + ';stroke-width:0.5"/>');
      o.push(txt(c[0] + 4, c[1] - 2, 'Коллектор ТП', { size: 3.1 }));
    }

    o.push(txt(24, 258, 'Условные обозначения систем трубопроводов:', { size: 3.4 }));
    o.push('<line x1="24" y1="262" x2="44" y2="262" style="stroke:' + COL_SUP +
      ';stroke-width:0.8"/>');
    o.push(txt(46, 263.2, '— Т11, подающий трубопровод напольного отопления', { size: 3.2 }));
    o.push('<line x1="24" y1="267" x2="44" y2="267" style="stroke:' + COL_RET +
      ';stroke-width:0.8"/>');
    o.push(txt(46, 268.2, '— Т21, обратный трубопровод напольного отопления', { size: 3.2 }));
    return o.join('');
  }

  
  
  
  

  
  

  var RAD_CONN_MM = 120;       
  var RAD_COLL_MM = [900, 750]; 
  var RAD_OUTLET_MM = 50;      
  var RAD_PAIR_MM = 25;        

   
 
 
 
 
  
  
  function boilerLabel(name) {
    var n=String(name || '').toLowerCase().replace(/ё/g,'е').trim()
      .replace(/^(?:№\s*)?\d+(?:\.\d+)*[.)\s-]+/,'').replace(/\s+/g,' ');
    if (/^(?:котельная|топочная|бойлерная|котловая|теплогенераторная)(?:$|[\s,./(-])/.test(n)) return 'boiler';
    if (/^(?:тех(?:ническое)?\.?\s*пом(?:ещение|\.)?|тех(?:ническая)?\.?\s*комната|тепловой пункт|узел отопления|итп)(?:$|[\s,./(-])/.test(n)) return 'possible';
    return '';
  }
  function boilerZone(f) {
    var zs = (f.zones || []).filter(function (z) { return z && z.pts && z.pts.length > 2 && z.type !== 'cold'; });
    var assigned=zs.find(function(z){return z.type==='boiler';});
    if (assigned) return assigned;
    var labels=zs.filter(function(z){return boilerLabel(z.name)==='boiler';});
    return labels.length && labels.every(function(z){return JSON.stringify(z.pts)===JSON.stringify(labels[0].pts);}) ? labels[0] : null;
  }

   
 
 
 
 
  function wallSpot(f, z, to, inM) {
    var P = z.pts, zc = centroid(P), best = null, bd = Infinity, ppm = f.pxPerM || 100;
    for (var i = 0; i < P.length; i++) {
      var a = P[i], b = P[(i + 1) % P.length];
      var dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      if (L2 < (0.5 * ppm) * (0.5 * ppm)) continue;             
      var t = Math.max(0.15, Math.min(0.85, ((to[0] - a[0]) * dx + (to[1] - a[1]) * dy) / L2));
      var q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(to[0] - q[0], to[1] - q[1]);
      if (d < bd) { bd = d; best = { q: q, u: [dx / Math.sqrt(L2), dy / Math.sqrt(L2)] }; }
    }
    if (!best) return { p: zc, u: [1, 0] };
    var vx = zc[0] - best.q[0], vy = zc[1] - best.q[1], vl = Math.hypot(vx, vy) || 1, in3 = Math.min((inM || 0.3) * ppm, vl / 2);
    
    var nx0 = -best.u[1], ny0 = best.u[0];
    if (nx0 * vx + ny0 * vy < 0) { nx0 = -nx0; ny0 = -ny0; }
    return { p: [best.q[0] + nx0 * in3, best.q[1] + ny0 * in3], u: best.u, n: [nx0, ny0], q: best.q };
  }

   
 
  function angFromNormal(n) {
    if (!n) return 0;
    var a = Math.round(Math.atan2(n[0], -n[1]) * 180 / Math.PI / 90) * 90;
    return ((a % 360) + 360) % 360;
  }

   
  function roomAround(f, pt) {
    var zs = (f.zones || []).filter(function (z) { return z && z.pts && z.pts.length > 2 && z.type !== 'cold'; });
    for (var i = 0; i < zs.length; i++) if (pip(pt, zs[i].pts)) return zs[i];
    var best = null, bd = Infinity;
    zs.forEach(function (z) {
      for (var k = 0; k < z.pts.length; k++) {
        var a = z.pts[k], b = z.pts[(k + 1) % z.pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
        var t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L2));
        var d = Math.hypot(pt[0] - a[0] - dx * t, pt[1] - a[1] - dy * t);
        if (d < bd) { bd = d; best = z; }
      }
    });
    return best;
  }

   
 
 
 
 
  function snapCollector(f, pt) {
    var z = roomAround(f, pt);
    if (!z) return null;
    var ppm = f.pxPerM || 100, P = z.pts, best = null, bd = Infinity;
    for (var i = 0; i < P.length; i++) {
      var a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      if (L2 < (0.45 * ppm) * (0.45 * ppm)) continue;                    
      var t = Math.max(0.1, Math.min(0.9, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L2));
      var q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(pt[0] - q[0], pt[1] - q[1]), L = Math.sqrt(L2);
      if (d < bd) { bd = d; best = { q: q, u: [dx / L, dy / L] }; }
    }
    if (!best) return null;
    var zc = centroid(P), nx = -best.u[1], ny = best.u[0];
    if (nx * (zc[0] - best.q[0]) + ny * (zc[1] - best.q[1]) < 0) { nx = -nx; ny = -ny; }
    var inn = 0.16 * ppm;
    return { x: Math.round(best.q[0] + nx * inn), y: Math.round(best.q[1] + ny * inn), ang: angFromNormal([nx, ny]) };
  }

   
 
 
 
 
 
 
  function faceTargets(base, C, targets) {
    if (!targets || !targets.length) return base;
    var a = base * Math.PI / 180, d = [Math.sin(a), -Math.cos(a)], sc = 0;
    targets.forEach(function (q) { sc += (q[0] - C.x) * d[0] + (q[1] - C.y) * d[1]; });
    return sc < 0 ? (base + 180) % 360 : base;
  }

   
  function collAngle(f, kind) {
    var c = kind === 'rad' ? radCollector(f) : (f.coll || null);
    if (kind === 'rad') return typeof f.radCollAng === 'number' ? f.radCollAng : (c ? c.ang || 0 : 0);
    if (!c) return 0;
    if (typeof f.collAng === 'number') return f.collAng;
    var sp = snapCollector(f, [c.x, c.y]);
    if (!sp) return 0;
    var cs = [];
    (f.zones || []).forEach(function (z) { if (z && z.type === 'tp' && z.pts && z.pts.length > 2) cs.push(centroid(z.pts)); });
    return faceTargets(sp.ang, c, cs);
  }

   
  function radsCenter(f) {
    var sx = 0, sy = 0, rs = f.rads || [];
    rs.forEach(function (r) { sx += r.x; sy += r.y; });
    return rs.length ? [sx / rs.length, sy / rs.length] : null;
  }

   
 
 
 
 
 
  function radCollector(f) {
    var rAng = typeof f.radCollAng === 'number' ? f.radCollAng : null;
    if (f.radColl && isFinite(f.radColl.x)) {
      var sm = rAng == null ? snapCollector(f, [f.radColl.x, f.radColl.y]) : null;
      return { x: f.radColl.x, y: f.radColl.y, src: 'manual',
        ang: rAng != null ? rAng : faceTargets(sm ? sm.ang : 0, f.radColl, (f.rads || []).map(function (r) { return [r.x, r.y]; })) };
    }
    var rc = radsCenter(f), bz = boilerZone(f), ppm0 = f.pxPerM || 100;
    
    
    var z = bz || (f.coll ? roomAround(f, [f.coll.x, f.coll.y]) : (rc ? roomAround(f, rc) : null));
    if (z) {
      var s = wallSpot(f, z, rc || centroid(z.pts), 0.16), p = s.p, ppm = ppm0;
      if (f.coll && Math.hypot(p[0] - f.coll.x, p[1] - f.coll.y) < 1.1 * ppm) {
        
        var tries = [[p[0] + s.u[0] * 1.3 * ppm, p[1] + s.u[1] * 1.3 * ppm], [p[0] - s.u[0] * 1.3 * ppm, p[1] - s.u[1] * 1.3 * ppm]];
        p = tries.filter(function (q) { return pip(q, z.pts); })[0] || tries[0];
      }
      var ang0 = rAng != null ? rAng : angFromNormal(s.n);
      if (rAng == null) {
        ang0 = faceTargets(ang0, { x: p[0], y: p[1] }, (f.rads || []).map(function (r) { return [r.x, r.y]; }));
        
        if (f.coll && Math.hypot(p[0] - f.coll.x, p[1] - f.coll.y) < 3.2 * ppm) {
          var ta = collAngle(f, 'tp');
          if (ta % 180 === ang0 % 180) ang0 = ta;
        }
      }
      return { x: p[0], y: p[1], src: bz ? 'boiler' : (f.coll ? 'tp' : 'rads'), ang: ang0 };
    }
    if (f.coll) return { x: f.coll.x, y: f.coll.y, src: 'tp', ang: rAng || 0 };
    return rc ? { x: rc[0], y: rc[1], src: 'rads', ang: rAng || 0 } : { x: 0, y: 0, src: 'rads', ang: rAng || 0 };
  }

   
 
 
 
 
 
 
 
 
 
 
 
  var RAD_IN_M = 0.12;
  
  
  
  
  var RCOST_WALL = 30, RCOST_WALL_DOOR = 300, RCOST_WALL_HARD = 3000, RCOST_MID = 2, RCOST_EDGE = 4, RCOST_TP = 25, RCOST_COLD = 40, RCOST_OUT = 400;
  function radRoutes(f, stepMm, tee, connMap, shareRooms) {
    var rads = (f.rads || []).filter(function (r) { return r && isFinite(r.x) && isFinite(r.y); });
    if (!rads.length || !f.pxPerM) return null;
    var rooms = (f.zones || []).filter(function (z) { return z && z.pts && z.pts.length > 2 && z.type !== 'cold'; });
    if (!rooms.length) return null;
    var ppm = f.pxPerM, C = radCollector(f);
    var g = floorGrid({ pxPerM: ppm, coll: { x: C.x, y: C.y } },
      rooms.concat([{ pts: rads.map(function (r) { return [r.x, r.y]; }) }]));
    if (!g) return null;
    var N = g.W * g.H, own = new Int32Array(N), k;
    rooms.forEach(function (z, i) { polyCells(g, z.pts, function (q) { own[q] = i + 1; }); });
    var cold = new Uint8Array(N), tpM = new Uint8Array(N);
    (f.zones || []).forEach(function (z) {
      if (z && z.type === 'cold' && z.pts && z.pts.length > 2) polyCells(g, z.pts, function (q) { cold[q] = 1; });
    });
    
    try {
      floorLoops(f, stepMm || 150, loopLimit(stepMm || 150)).forEach(function (Z) {
        (Z.loops || []).forEach(function (l) {
          if (!l.rect) return;
          var a = cellAt(g, [l.rect[0], l.rect[1]]), b = cellAt(g, [l.rect[2], l.rect[3]]);
          for (var y = Math.floor(a / g.W); y <= Math.floor(b / g.W); y++)
            for (var x = a % g.W; x <= b % g.W; x++) tpM[y * g.W + x] = 1;
        });
      });
    } catch (e) {   }
    
    
    
    var near = new Uint8Array(N).fill(255), qq = new Int32Array(N), qh = 0, qt = 0;
    for (k = 0; k < N; k++) if (own[k]) { near[k] = 0; qq[qt++] = k; }
    while (qh < qt) {
      var c0 = qq[qh++], cx0 = c0 % g.W;
      if (near[c0] >= 4) continue;
      [cx0 > 0 ? c0 - 1 : -1, cx0 < g.W - 1 ? c0 + 1 : -1, c0 - g.W, c0 + g.W].forEach(function (m2) {
        if (m2 < 0 || m2 >= N || near[m2] !== 255) return;
        near[m2] = near[c0] + 1; qq[qt++] = m2;
      });
    }
    var wd = wallDist(g, own), cost = new Float32Array(N);
    
    
    var doorsG = ((f.geom && f.geom.doors) || []).concat(typeof window !== 'undefined' && window.wallsDoorsOf ? window.wallsDoorsOf(f) : []).filter(function (d) { return d && isFinite(d.x) && isFinite(d.y) && d.w > 0; });
    var wallCost = doorsG.length ? RCOST_WALL_DOOR : RCOST_WALL;
    for (k = 0; k < N; k++) {
      cost[k] = cold[k] ? RCOST_COLD : own[k]
        ? 1 + (wd[k] > 2 ? RCOST_MID : (3 - wd[k]) * RCOST_EDGE) + (tpM[k] ? RCOST_TP : 0)
        : (near[k] > 3 ? RCOST_OUT : wallCost);
    }
    
    
    doorsG.forEach(function (d) {
      var da = (d.ang || 0) * Math.PI / 180, ux = Math.cos(da), uy = Math.sin(da);
      var hu = d.w * 0.4, hv = 0.35 * ppm, rr = Math.abs(ux) * hu + Math.abs(uy) * hv, rv = Math.abs(uy) * hu + Math.abs(ux) * hv;
      var c0 = cellAt(g, [d.x - rr, d.y - rv]), c1 = cellAt(g, [d.x + rr, d.y + rv]);
      for (var y = Math.floor(c0 / g.W); y <= Math.floor(c1 / g.W); y++) {
        for (var x = c0 % g.W; x <= c1 % g.W; x++) {
          var q = y * g.W + x, cp = cellXY(g, q), du = (cp[0] - d.x) * ux + (cp[1] - d.y) * uy, dv = -(cp[0] - d.x) * uy + (cp[1] - d.y) * ux;
          if (Math.abs(du) <= hu && Math.abs(dv) <= hv && !cold[q] && cost[q] > 3) cost[q] = 3;
        }
      }
    });
    
    
    
    
    var sides = [];
    var conn = rads.map(function (r, ri) {
      var a = (r.ang || 0) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
      var hw = (r.w || 0.8 * ppm) / 2 - 0.08 * ppm;
      
      var nx = -uy, ny = ux, s = 1, t1 = cellAt(g, [r.x + nx * 0.3 * ppm, r.y + ny * 0.3 * ppm]);
      if (!own[t1]) s = -1;
      var inx = nx * s, iny = ny * s;
      var room = own[cellAt(g, [r.x + inx * 0.3 * ppm, r.y + iny * 0.3 * ppm])];
      var side = radConnSide(r, room ? rooms[room - 1].name : '', connMap);
      
      var rx = iny, ry = -inx, e;
      if (side === 'C') e = [r.x, r.y];
      else if (side === 'R' || side === 'L') {
        var k = side === 'R' ? 1 : -1;
        e = [r.x + rx * hw * k, r.y + ry * hw * k];
      } else {                                         
        var e1 = [r.x + ux * hw, r.y + uy * hw], e2 = [r.x - ux * hw, r.y - uy * hw];
        e = (Math.abs(e1[0] - C.x) + Math.abs(e1[1] - C.y) <= Math.abs(e2[0] - C.x) + Math.abs(e2[1] - C.y)) ? e1 : e2;
      }
      sides[ri] = { side: side, end: e };
      return [e[0] + inx * RAD_IN_M * ppm, e[1] + iny * RAD_IN_M * ppm];
    });
    var src = cellAt(g, [C.x, C.y]);
    var trace = function (from, goalCell) {
      var goal = new Int32Array(N).fill(-1);
      goal[goalCell] = 0;
      var R = routeAll(g, cost, from, goal, 1), best = -1, bd = Infinity;
      for (var d = 0; d < 4; d++) if (R.dist[goalCell * 4 + d] < bd) { bd = R.dist[goalCell * 4 + d]; best = goalCell * 4 + d; }
      if (best < 0) return null;
      var cells = [];
      for (var q = best; q >= 0; q = R.prev[q]) cells.push(q >> 2);
      return cells.reverse();
    };
    var cnt = {}, items = [];
    var addCells = function (cells, w) {
      for (var j = 1; j < cells.length; j++) {
        var a = cells[j - 1], b = cells[j];
        if (a === b) continue;
        var key = Math.min(a, b) + ':' + Math.max(a, b);
        cnt[key] = (cnt[key] || 0) + w;
      }
    };
    var clean = function (P) {
      var out = [];
      P.forEach(function (p) {
        var L = out.length;
        if (L && Math.abs(out[L - 1][0] - p[0]) < 1e-6 && Math.abs(out[L - 1][1] - p[1]) < 1e-6) return;
        if (L >= 2) {
          var a = out[L - 2], b = out[L - 1];
          if ((Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(b[0] - p[0]) < 1e-6) ||
              (Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(b[1] - p[1]) < 1e-6)) { out[L - 1] = p; return; }
        }
        out.push(p);
      });
      return out;
    };
    var rise = (RAD_COLL_MM[0] + RAD_CONN_MM) / 1000;
    
    var roomOfConn = function (p) {
      for (var j = rooms.length - 1; j >= 0; j--) if (pip(p, rooms[j].pts)) return rooms[j].name || '';
      var z = zoneOfPoint(f, p);
      return z ? z.name || '' : '';
    };
    var shareGroups = [];
    if (!tee) {
      
      var traced = [];
      rads.forEach(function (r, i) {
        var cells = trace(src, cellAt(g, conn[i]));
        if (cells) traced.push({ i: i, cells: cells, room: roomOfConn(conn[i]) });
      });
      
      
      var byRoomT = {};
      if (shareRooms) traced.forEach(function (t) {
        var k = String(t.room || '').trim().toLowerCase();
        if (k && shareRooms[k]) (byRoomT[k] = byRoomT[k] || []).push(t);
      });
      Object.keys(byRoomT).forEach(function (k) {
        var mem = byRoomT[k];
        if (mem.length < 2 || mem.length > 4) return;
        var roomIdx = own[cellAt(g, conn[mem[0].i])], c0 = mem[0].cells, ni = -1, q0;
        for (q0 = 0; q0 < c0.length; q0++) if (own[c0[q0]] === roomIdx) { ni = q0; break; }
        if (ni < 1) return;
        var Ncell = c0[ni];
        var stubs = mem.map(function (t, mi) { return mi === 0 ? c0.slice(ni) : trace(Ncell, cellAt(g, conn[t.i])); });
        if (stubs.some(function (s) { return !s || s.length < 1; })) return;
        mem.forEach(function (t, mi) { t.shared = { key: k, Ncell: Ncell, head: c0.slice(0, ni + 1), stub: stubs[mi], first: mi === 0 }; });
        shareGroups.push({ key: k, Ncell: Ncell, members: mem.map(function (t) { return t.i; }) });
      });
      traced.forEach(function (t) {
        var i = t.i, sh = t.shared, cells = sh ? sh.head.concat(sh.stub.slice(1)) : t.cells;
        if (sh) { if (sh.first) addCells(sh.head, 1); addCells(sh.stub, 1); } else addCells(cells, 1);
        var full = orthoPath([[C.x, C.y]].concat(cells.map(function (q) { return cellXY(g, q); }), [conn[i]]));
        var pts = clean(full);
        var it = { i: i, p: conn[i], pts: pts, full: full, L: 2 * (lenPoly(pts) / ppm + rise), room: t.room };
        it.Lbill = it.L;
        if (sh) {
          var Npt = cellXY(g, sh.Ncell);
          it.share = sh.key; it.shareFirst = sh.first; it.node = Npt;
          it.sharedPts = clean(orthoPath([[C.x, C.y]].concat(sh.head.map(function (q) { return cellXY(g, q); }), [Npt])));
          it.stubPts = clean(orthoPath([Npt].concat(sh.stub.slice(1).map(function (q) { return cellXY(g, q); }), [conn[i]])));
          
          if (!sh.first) it.Lbill = 2 * (lenPoly(it.stubPts) / ppm + rise);
        }
        items.push(it);
      });
    } else {
      var left = rads.map(function (r, i) { return i; }), at = src, prevP = [C.x, C.y], trunk = [[C.x, C.y]];
      while (left.length) {
        var bi = 0, bd = Infinity, ac = cellXY(g, at);
        left.forEach(function (i, j) {
          var d = Math.abs(conn[i][0] - ac[0]) + Math.abs(conn[i][1] - ac[1]);
          if (d < bd) { bd = d; bi = j; }
        });
        var i = left.splice(bi, 1)[0], gc = cellAt(g, conn[i]);
        var cells = trace(at, gc);
        if (cells) {
          addCells(cells, 2);
          var leg = clean(orthoPath([prevP].concat(cells.map(function (q) { return cellXY(g, q); }), [conn[i]])));
          trunk = trunk.concat(leg.slice(1));
          items.push({ i: i, p: conn[i], pts: leg, L: 2 * (lenPoly(leg) / ppm) + 2 * RAD_CONN_MM / 1000, room: roomOfConn(conn[i]) });
          at = gc; prevP = conn[i];
        }
      }
      if (items.length) items[0].L += 2 * RAD_COLL_MM[0] / 1000;
    }
    
    var segs = [], runs = {};
    Object.keys(cnt).forEach(function (key) {
      var ab = key.split(':'), a = +ab[0], b = +ab[1], hz = b - a === 1;
      var line = hz ? Math.floor(a / g.W) : a % g.W, pos = hz ? a % g.W : Math.floor(a / g.W);
      var rk = (hz ? 'h' : 'v') + line + ':' + cnt[key];
      (runs[rk] = runs[rk] || []).push(pos);
    });
    Object.keys(runs).forEach(function (rk) {
      var hz = rk[0] === 'h', parts = rk.slice(1).split(':'), line = +parts[0], n = +parts[1];
      var ps = runs[rk].sort(function (x, y) { return x - y; }), i0, j0;
      for (i0 = 0; i0 < ps.length; i0 = j0) {
        for (j0 = i0 + 1; j0 < ps.length && ps[j0] === ps[j0 - 1] + 1; j0++) {   }
        var a0 = hz ? line * g.W + ps[i0] : ps[i0] * g.W + line;
        var a1 = hz ? line * g.W + ps[j0 - 1] + 1 : (ps[j0 - 1] + 1) * g.W + line;
        segs.push({ a: cellXY(g, a0), b: cellXY(g, a1), n: n });
      }
    });
    items.forEach(function (it) {                  
      var P = it.pts, q = P[P.length - 1], pr = P[P.length - 2];
      if (pr) segs.push({ a: pr, b: q, n: tee ? 2 : 1 });
    });
    var total = items.reduce(function (s, it) { return s + (it.Lbill != null ? it.Lbill : it.L); }, 0);
    items.forEach(function (it) { if (sides[it.i]) { it.side = sides[it.i].side; it.end = sides[it.i].end; } });
    
    var outs = items.filter(function (it) { return !it.share; }).length + shareGroups.length;
    return { C: C, tee: !!tee, items: items, segs: segs, totalM: total, sides: sides, shares: shareGroups, outs: outs };
  }

   
 
 
 
 
 
 
 
  function radConnSide(r, roomName, connMap) {
    if (r && (r.conn === 'R' || r.conn === 'L')) return r.conn;
    var key = String(roomName || '').trim().toLowerCase();
    var s = connMap && key ? connMap[key] : null;
    return (s === 'L' || s === 'C' || s === 'S') ? s : 'R';
  }

   
  function radSideOfModel(name, bottom) {
    if (!bottom) return 'S';
    var n = String(name || '').toLowerCase();
    if (/левосторон|нижн[а-я]*\s+лев|лев[а-я]*\s+нижн/.test(n)) return 'L';
    if (/центральн/.test(n)) return 'C';
    return 'R';
  }

   
  function zoneOfPoint(f, p) {
    var zs = (f.zones || []).filter(function (z) { return z.pts && z.pts.length > 2; });
    for (var i = 0; i < zs.length; i++) if (pip(p, zs[i].pts)) return zs[i];
    
    
    var best = null, bd = 1e18;
    zs.forEach(function (z) {
      z.pts.forEach(function (a, k) {
        var b = z.pts[(k + 1) % z.pts.length];
        [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]].forEach(function (q) {
          var d = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (d < bd) { bd = d; best = z; }
        });
      });
    });
    return best;
  }

   
  function isoRise(o, t, p, z1, z2, col, w) {
    var a = t.P(p[0], p[1], z1), b = t.P(p[0], p[1], z2);
    o.push('<line x1="' + n(a[0]) + '" y1="' + n(a[1]) + '" x2="' + n(b[0]) + '" y2="' + n(b[1]) +
      '" style="stroke:' + col + ';stroke-width:' + (w || 0.45) + '"/>');
  }

   
  function isoRadiator(o, t, f, r, hMm) {
    var ppm = f.pxPerM || 100, ang = (r.ang || 0) * Math.PI / 180;
    var ux = Math.cos(ang), uy = Math.sin(ang), hw = (r.w || 0.8 * ppm) / 2;
    var a = [r.x - ux * hw, r.y - uy * hw], b = [r.x + ux * hw, r.y + uy * hw];
    var z1 = t.mm(RAD_CONN_MM), z2 = t.mm(RAD_CONN_MM + hMm);
    var q = [t.P(a[0], a[1], z1), t.P(b[0], b[1], z1), t.P(b[0], b[1], z2), t.P(a[0], a[1], z2)];
    o.push('<polygon points="' + q.map(function (p) { return n(p[0]) + ',' + n(p[1]); }).join(' ') +
      
      
      '" style="fill:#d22222;fill-opacity:0.2;stroke:#d22222;stroke-width:0.35"/>');
    var ribs = Math.max(3, Math.min(10, Math.round((2 * hw / ppm) / 0.12)));
    for (var k = 1; k < ribs; k++) {
      var s = k / ribs, px = a[0] + (b[0] - a[0]) * s, py = a[1] + (b[1] - a[1]) * s;
      var p1 = t.P(px, py, z1), p2 = t.P(px, py, z2);
      o.push('<line x1="' + n(p1[0]) + '" y1="' + n(p1[1]) + '" x2="' + n(p2[0]) + '" y2="' +
        n(p2[1]) + '" style="stroke:#d22222;stroke-width:0.15"/>');
    }
    return { a: a, b: b };
  }

   
 
 
 
 
  function isoRadBody(f, num, opts) {
    opts = opts || {};
    var t = isoFit(f), o = [];
    if (!opts.bare) isoShell(f, t, o);
    var ppm = f.pxPerM || 100, px = function (mm) { return mm / 1000 * ppm; };
    var rooms = (opts.rooms || []).filter(function (r) { return (r.floor || 1) === num; });
    var hMm = opts.radH || 500;
    var C = radCollector(f);
    var rads = (f.rads || []).slice();
    var zC = [t.mm(RAD_COLL_MM[0]), t.mm(RAD_COLL_MM[1])];
    var e = px(RAD_PAIR_MM);

    
    
    rads.forEach(function (r) { r._a = Math.atan2(r.y - C.y, r.x - C.x); });
    rads.sort(function (a, b) { return a._a - b._a; });

    var cards = [], outlets = [];
    if (!opts.tee) {
      var N = rads.length, step = px(RAD_OUTLET_MM);
      rads.forEach(function (r, i) {
        var xi = C.x + (i - (N - 1) / 2) * step;
        var sup = [[xi - e, C.y], [xi - e, r.y - e], [r.x, r.y - e]];
        var ret = [[xi + e, C.y], [xi + e, r.y + e], [r.x, r.y + e]];
        o.push('<path d="' + isoPath(sup, t) + '" style="fill:none;stroke:' + COL_SUP + ';stroke-width:0.45"/>');
        o.push('<path d="' + isoPath(ret, t) + '" style="fill:none;stroke:' + COL_RET + ';stroke-width:0.45"/>');
        
        isoRise(o, t, sup[0], 0, zC[0], COL_SUP);
        isoRise(o, t, ret[0], 0, zC[1], COL_RET);
        isoRise(o, t, sup[2], 0, t.mm(RAD_CONN_MM), COL_SUP);
        isoRise(o, t, ret[2], 0, t.mm(RAD_CONN_MM), COL_RET);
        outlets.push(xi);
        
        var L = (lenPoly(sup) / ppm) + RAD_COLL_MM[0] / 1000 + RAD_CONN_MM / 1000;
        r._L = Math.round(L * 10) / 10;
      });
    } else {
      
      
      var left = rads.slice(), cur = [C.x, C.y], order = [];
      while (left.length) {
        var bi = 0, bd = 1e18;
        left.forEach(function (r, k) {
          var d = Math.abs(r.x - cur[0]) + Math.abs(r.y - cur[1]);
          if (d < bd) { bd = d; bi = k; }
        });
        var nx = left.splice(bi, 1)[0];
        order.push(nx); cur = [nx.x, nx.y];
      }
      rads = order;
      var trunk = orthoPath([[C.x, C.y]].concat(rads.map(function (r) { return [r.x, r.y]; })));
      var tSup = offsetOrtho(trunk, e) || trunk, tRet = offsetOrtho(trunk, -e) || trunk;
      o.push('<path d="' + isoPath(tSup, t) + '" style="fill:none;stroke:' + COL_SUP + ';stroke-width:0.55"/>');
      o.push('<path d="' + isoPath(tRet, t) + '" style="fill:none;stroke:' + COL_RET + ';stroke-width:0.55"/>');
      isoRise(o, t, tSup[0], 0, zC[0], COL_SUP);
      isoRise(o, t, tRet[0], 0, zC[1], COL_RET);
      rads.forEach(function (r) {
        isoRise(o, t, [r.x, r.y], 0, t.mm(RAD_CONN_MM), '#6b7280', 0.35);
      });
    }

    
    var span = Math.max(px(200), (outlets.length ? outlets[outlets.length - 1] - outlets[0] : 0) + px(120));
    [[zC[0], COL_SUP], [zC[1], COL_RET]].forEach(function (g) {
      var a = t.P(C.x - span / 2, C.y, g[0]), b = t.P(C.x + span / 2, C.y, g[0]);
      o.push('<line x1="' + n(a[0]) + '" y1="' + n(a[1]) + '" x2="' + n(b[0]) + '" y2="' + n(b[1]) +
        '" style="stroke:' + g[1] + ';stroke-width:1.3;stroke-linecap:round"/>');
    });
    var cP = t.P(C.x + span / 2, C.y, zC[0]);
    
    
    var cLbl = opts.tee ? 'Подключение магистрали' : 'Коллектор радиаторов';
    o.push('<rect x="' + n(cP[0] + 2.2) + '" y="' + n(cP[1] - 5.6) + '" width="' + n(cLbl.length * 1.62 + 1.6) +
      '" height="4.6" rx="0.6" style="fill:#ffffff;fill-opacity:0.9;stroke:none"/>');
    o.push(txt(cP[0] + 3, cP[1] - 2.2, cLbl, { size: 3.1 }));

    
    rads.forEach(function (r, i) {
      isoRadiator(o, t, f, r, hMm);
      var z = zoneOfPoint(f, [r.x, r.y]);
      var room = z ? roomOf(z.name, rooms) : null;
      var nm = room ? room.name : (z && z.name ? z.name : '');
      var lines = ['Прибор ' + (i + 1)];
      if (nm) lines.push(nm.length > 18 ? nm.slice(0, 17) + '…' : nm);
      if (!opts.tee && r._L) lines.push('Луч ' + num1(r._L) + ' м');
      else if (room && room.q > 0) lines.push('Пом. ' + Math.round(room.q) + ' Вт');
      var top = t.P(r.x, r.y, t.mm(RAD_CONN_MM + hMm));
      cards.push({ p: top, lines: lines, no: i + 1 });
    });

    if (opts.bare) return o.join('');   
    
    isoCardColumns(o, cards, 34);

    o.push(txt(24, 252, 'Условные обозначения систем трубопроводов:', { size: 3.4 }));
    o.push('<line x1="24" y1="256" x2="44" y2="256" style="stroke:' + COL_SUP + ';stroke-width:0.8"/>');
    o.push(txt(46, 257.2, '— Т1, подающий трубопровод радиаторного отопления', { size: 3.2 }));
    o.push('<line x1="24" y1="261" x2="44" y2="261" style="stroke:' + COL_RET + ';stroke-width:0.8"/>');
    o.push(txt(46, 262.2, '— Т2, обратный трубопровод радиаторного отопления', { size: 3.2 }));
    var notes = [
      (opts.tee ? 'Схема тройниковая. ' : 'Схема коллекторная (лучевая). ') +
        'Трассы показаны схематично, вдоль осей плана; фактическая прокладка — по месту.',
      'Низ радиаторов — ' + RAD_CONN_MM + ' мм от чистого пола; трубы в теплоизоляции, соединения в стяжке не допускаются.'
    ];
    if (C.src === 'tp') notes.push('Котельной на этом этаже нет — коллектор радиаторов показан у коллектора тёплого пола.');
    else if (C.src === 'rads') notes.push('Котельной на этом этаже нет — положение коллектора принято условно.');
    notes.forEach(function (s, i) { o.push(txt(24, 268 + i * 4.4, s, { size: 3.0 })); });
    return o.join('');
  }

   
 
 
 
 
  function isoSumBody(f, num, opts, stepMm) {
    var t = isoFit(f), o = [], legend = [];
    isoShell(f, t, o);
    
    var seen = {};
    (f.zones || []).forEach(function (z) {
      var k = String(z.name || '').trim().toLowerCase();
      if (!k || seen[k] || !z.pts || z.pts.length < 3 || /^(котельная|тёплый пол|радиаторы)$/i.test(z.name)) return;
      seen[k] = 1;
      var c = centroid(z.pts), p = t.P(c[0], c[1], 0);
      o.push(txt(p[0], p[1], z.name, { size: 2.4, anchor: 'middle', fill: '#8a9099' }));
    });
    if ((f.zones || []).some(function (z) { return (z.type || 'tp') === 'tp'; })) {
      o.push(isoTpBody(f, num, stepMm, opts.rooms, true));
      legend.push([COL_SUP, 'Т11 / Т21 — напольное отопление'], [V_SUP, 'Подводки к контурам (парами линий)']);
    }
    if ((f.rads || []).length) {
      o.push(isoRadBody(f, num, { rooms: opts.rooms, tee: !!opts.tee, radH: opts.radH, bare: true }));
      legend.push(['#d22222', 'Т1 / Т2 — радиаторное отопление']);
    }
    if ((f.wlines || []).length || (f.fixtures || []).length) {
      o.push(isoPipeBody(f, num, 'water', true));
      legend.push(['#0b8a8f', 'В1 / Т3 — водоснабжение']);
    }
    if ((f.slines || []).length) {
      o.push(isoPipeBody(f, num, 'sewer', true));
      legend.push(['#7a5c2e', 'К1 — канализация']);
    }
    o.push(txt(24, 250.6, 'Условные обозначения систем трубопроводов:', { size: 3.4 }));
    legend.forEach(function (r, i) {
      var cx = 24 + (i % 2) * 118, y = 254.8 + Math.floor(i / 2) * 4.2;
      o.push('<line x1="' + cx + '" y1="' + n(y) + '" x2="' + (cx + 14) + '" y2="' + n(y) +
        '" style="stroke:' + r[0] + ';stroke-width:0.9"/>');
      o.push(txt(cx + 16, y + 1.1, r[1], { size: 3.0 }));
    });
    o.push(txt(24, 269.4, 'Сети нанесены автоматически по смете и разметке планов; трассы схематичны, прокладка — по месту.',
      { size: 2.8 }));
    return o.join('');
  }

   
  function isoPipeBody(f, num, kind, bare) {
    var t = isoFit(f), o = [];
    if (!bare) isoShell(f, t, o);
    var lines = kind === 'sewer' ? (f.slines || []) : (f.wlines || []);
    lines.forEach(function (L) {
      if (!L.pts || L.pts.length < 2) return;
      o.push('<path d="' + isoPath(L.pts, t) + '" style="fill:none;stroke:' +
        (kind === 'sewer' ? '#7a5c2e' : '#0b8a8f') + ';stroke-width:' +
        (kind === 'sewer' ? 0.7 : 0.5) + '"/>');
    });
    (f.fixtures || []).forEach(function (fx) {
      var p = t.P(fx.x, fx.y, 0);
      o.push('<circle cx="' + n(p[0]) + '" cy="' + n(p[1]) +
        '" r="1.6" style="fill:#fff;stroke:' + COLT.wc + ';stroke-width:0.4"/>');
    });
    if (bare) return o.join('');
    o.push(txt(24, 258, 'Условные обозначения систем трубопроводов:', { size: 3.4 }));
    if (kind === 'sewer') {
      o.push('<line x1="24" y1="262" x2="44" y2="262" style="stroke:#7a5c2e;stroke-width:0.8"/>');
      o.push(txt(46, 263.2, '— К1, трубопровод бытовой канализации', { size: 3.2 }));
    } else {
      o.push('<line x1="24" y1="262" x2="44" y2="262" style="stroke:#0b8a8f;stroke-width:0.8"/>');
      o.push(txt(46, 263.2, '— В1, Т3, трубопроводы водоснабжения', { size: 3.2 }));
    }
    return o.join('');
  }

   
 
 
 
  function iso3dSheets(plans, opts) {
    opts = opts || {};
    var out = [], num = opts.sheetStart || 1;
    var fmt = opts.num || function (v) { return String(v); };
    var kind = opts.kind || 'tp';
    if (!plans || !plans.floors) return out;
    plans.floors.forEach(function (f, i) {
      if (!f || !f.pxPerM || !f.w || !f.h) return;
      if (opts.floor && opts.floor !== i + 1) return;
      var body, ttl;
      if (kind === 'summary') {
        var hasAny = (f.zones || []).some(function (z) { return (z.type || 'tp') === 'tp'; }) ||
          (f.rads || []).length || (f.fixtures || []).length || (f.slines || []).length;
        if (!hasAny) return;
        ttl = 'Сводная схема сетей ' + (i + 1) + ' этажа';
        body = isoSumBody(f, i + 1, { rooms: opts.rooms, tee: !!opts.tee, radH: opts.radH },
          (opts.steps && opts.steps[i]) || opts.stepMm || 150);
      } else if (kind === 'tp') {
        if (!(f.zones || []).some(function (z) { return (z.type || 'tp') === 'tp'; })) return;
        ttl = 'Этаж 0' + (i + 1) + '. 3D вид напольного отопления';
        body = isoTpBody(f, i + 1, opts.stepMm || 150, opts.rooms);
      } else if (kind === 'rad') {
        if (!(f.rads || []).length) return;
        ttl = 'Этаж 0' + (i + 1) + '. 3D вид отопления';
        body = isoRadBody(f, i + 1, { rooms: opts.rooms, tee: !!opts.tee, radH: opts.radH });
      } else if (kind === 'sewer') {
        if (!(f.slines || []).length) return;
        ttl = 'Этаж 0' + (i + 1) + '. 3D вид канализации';
        body = isoPipeBody(f, i + 1, 'sewer');
      } else {
        if (!(f.fixtures || []).length) return;
        ttl = 'Этаж 0' + (i + 1) + '. 3D вид водоснабжения';
        body = isoPipeBody(f, i + 1, 'water');
      }
      out.push({ title: ttl, svg: window.projectSheets.sheet({
        code: opts.code, sheet: fmt(num++), title: ttl, body: body }) });
    });
    return out;
  }

   
   
 
 
 
 
  
  
  var COL_BUNDLE = '#4d3f66', BUNDLE_DRAW_M = 0.02;
  function drawBundle(o, segs, t, f, k) {
    (segs || []).forEach(function (sg) {
      var w = Math.max(0.45, sg.n * 2 * BUNDLE_DRAW_M * (f.pxPerM || 100) * t.s) * (k || 1);
      o.push('<line x1="' + n(t.X(sg.a[0])) + '" y1="' + n(t.Y(sg.a[1])) + '" x2="' + n(t.X(sg.b[0])) +
        '" y2="' + n(t.Y(sg.b[1])) + '" style="stroke:' + COL_BUNDLE + ';stroke-opacity:0.85;stroke-width:' +
        n(w) + ';stroke-linecap:square"/>');
    });
  }

  
  
  
  
  

  var TP_PLAN = { x0: 70, y0: 24, x1: 276, y1: 248 };   
  var TP_CARD = { w: 38, gap: 1.8 };
  var COL_DIM = '#1f4fe0';

   
  function pointAt(P, frac) {
    var L = lenPoly(P) * frac, i;
    for (i = 1; i < P.length; i++) {
      var d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      if (L <= d && d > 0) return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * L / d, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * L / d];
      L -= d;
    }
    return P[P.length - 1];
  }

   
  function dimLine(o, a, b, label, vert) {
    var sz = 2.2;
    o.push('<line x1="' + n(a[0]) + '" y1="' + n(a[1]) + '" x2="' + n(b[0]) + '" y2="' + n(b[1]) +
      '" style="stroke:' + COL_DIM + ';stroke-width:0.18"/>');
    [a, b].forEach(function (p) {
      o.push('<line x1="' + n(p[0] - 0.9) + '" y1="' + n(p[1] + 0.9) + '" x2="' + n(p[0] + 0.9) + '" y2="' +
        n(p[1] - 0.9) + '" style="stroke:' + COL_DIM + ';stroke-width:0.3"/>');
    });
    var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (vert) o.push('<text x="' + n(mx - 0.7) + '" y="' + n(my) + '" font-size="' + sz + '" text-anchor="middle"' +
      ' transform="rotate(-90 ' + n(mx - 0.7) + ' ' + n(my) + ')" style="fill:' + COL_DIM + '">' + esc(label) + '</text>');
    else o.push(txt(mx, my - 0.7, label, { size: sz, anchor: 'middle', fill: COL_DIM }));
  }

   
 
 
 
  function placeCards(cards, cx, rowH, cols, fr) {
    var TP_COL = cols || { left: 24, right: 298 };
    var W = TP_CARD.w, H = rowH * 4, step = H + TP_CARD.gap, top = TP_PLAN.y0, bot = TP_PLAN.y1;
    var cap = Math.max(1, Math.floor((bot - top + TP_CARD.gap) / step));
    var L = cards.filter(function (c) { return c.p[0] < cx; }), R = cards.filter(function (c) { return c.p[0] >= cx; });
    
    var move = function (from, to) {
      from.sort(function (a, b) { return Math.abs(a.p[0] - cx) - Math.abs(b.p[0] - cx); });
      while (from.length > cap && to.length < cap) to.push(from.shift());
    };
    move(L, R); move(R, L);
    
    
    var rows = { B: [], T: [] };
    if (fr) {
      fr.rx0 = TP_COL.left + W + 3; fr.rx1 = TP_COL.right - 3;
      fr.rowCap = Math.max(0, Math.floor((fr.rx1 - fr.rx0 + TP_CARD.gap) / (W + TP_CARD.gap)));
      fr.yB = Math.min(bot - H, fr.pB + 6); fr.yT = Math.max(top, fr.pT - 6 - H);
      fr.okB = fr.yB >= fr.pB + 3; fr.okT = fr.yT + H <= fr.pT - 3;
    }
    
    
    
    var lo = function (c) { return c.bb ? c.bb[1] + 1.2 : c.p[1]; };
    var hi = function (c) { return c.bb ? c.bb[3] - 1.2 : c.p[1]; };
    var layCol = function (A, X) {
      A.sort(function (a, b) { return hi(a) - hi(b) || lo(a) - lo(b); });
      A.forEach(function (c, i) {
        c.x = X; c.side = X === TP_COL.left ? 'L' : 'R';
        var want = Math.min(Math.max(lo(c), c.p[1] - 0.25 * (hi(c) - lo(c))), hi(c)) - rowH;
        c.y = Math.max(i ? A[i - 1].y + step : TP_PLAN.y0, Math.min(want, TP_PLAN.y1 - H));
      });
      for (var i = A.length - 1; i >= 0; i--) {       
        var lim = i === A.length - 1 ? TP_PLAN.y1 - H : A[i + 1].y - step;
        if (A[i].y > lim) A[i].y = Math.max(TP_PLAN.y0, lim);
      }
    };
    var layRow = function (A, Y, side) {
      A.sort(function (a, b) { return a.p[0] - b.p[0]; });
      A.forEach(function (c, k) {
        c.side = side; c.y = Y;
        c.x = Math.max(k ? A[k - 1].x + W + TP_CARD.gap : fr.rx0, Math.min(c.p[0] - W / 2, fr.rx1 - W));
      });
      for (var i = A.length - 1; i >= 0; i--) {
        var lim = i === A.length - 1 ? fr.rx1 - W : A[i + 1].x - W - TP_CARD.gap;
        if (A[i].x > lim) A[i].x = Math.max(fr.rx0, lim);
      }
    };
    
    
    for (var it = 0; it < 12; it++) {
      layCol(L, TP_COL.left); layCol(R, TP_COL.right);
      if (!fr || !fr.rowCap) break;
      var moved = false;
      [L, R].forEach(function (A) {
        for (var k = A.length - 1; k >= 0; k--) {
          var c = A[k], ay = c.y + rowH;
          if (ay >= lo(c) - 0.3 && ay <= hi(c) + 0.3) continue;
          var up = c.p[1] < (fr.pT + fr.pB) / 2;
          var to = up && fr.okT && rows.T.length < fr.rowCap ? rows.T
            : (fr.okB && rows.B.length < fr.rowCap ? rows.B : (fr.okT && rows.T.length < fr.rowCap ? rows.T : null));
          if (!to) continue;
          to.push(A.splice(k, 1)[0]); moved = true;
          break;                                     
        }
      });
      if (!moved) break;
    }
    if (fr && fr.rowCap) { layRow(rows.B, fr.yB, 'B'); layRow(rows.T, fr.yT, 'T'); }
    return L.length <= cap && R.length <= cap;
  }

  function outWord(k) {
    var m = k % 10, h = k % 100;
    return m === 1 && h !== 11 ? 'выход' : (m >= 2 && m <= 4 && (h < 12 || h > 14) ? 'выхода' : 'выходов');
  }
   
  function roomNo(r, num, i) {
    return (r && r.id != null && String(r.id) !== '') ? String(r.id) : num + '.' + (i + 1);
  }

   
 
 
 
 
  function tpRoomTags(o, f, t, rooms, num) {
    if (!rooms || !rooms.length) return;
    var byName = {}, idx = {};
    rooms.forEach(function (r, i) { var k = String(r.name || '').trim().toLowerCase(); if (!(k in byName)) { byName[k] = r; idx[k] = i; } });
    var used = {}, lp = labelPlacer();
    var toImg = function (X, Y) { return [(X - t.ox) / t.s, (Y - t.oy) / t.s]; };
    (f.zones || []).forEach(function (z) {
      var key = String(z.name || '').trim().toLowerCase(), r = byName[key];
      if (!r || used[key] || !z.pts || z.pts.length < 3) return;
      used[key] = 1;
      var c = centroid(z.pts), X0 = t.X(c[0]), Y0 = t.Y(c[1]);
      var w = Math.max(14, textW(r.name, 3.0) + 2), h = 14.4;
      var cands = [];
      for (var dx = -16; dx <= 16; dx += 2) for (var dy = -12; dy <= 12; dy += 1.5) {
        var X = X0 + dx, Y = Y0 + dy;
        var b = [X - w / 2, Y - h / 2, X + w / 2, Y + h / 2]; b.p = [X, Y];
        var out = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]
          .filter(function (p) { return !pip(toImg(p[0], p[1]), z.pts); }).length;
        b.pen = out * 400 + Math.hypot(dx, dy) * 0.05;
        cands.push(b);
      }
      cands.sort(function (a2, b2) { return a2.pen - b2.pen; });
      var b2 = lp.place(cands);
      plainTag(o, b2.p[0], b2.p[1], r, roomNo(r, num, idx[key]), { area1: true });
    });
  }

  function tpBody(f, num, stepMm, rooms, opts) {
    opts = opts || {};
    var t = fitContent(f, TP_PLAN), o = [];
    var vecWalls = wallsBody(f, t);                 
    o.push(vecWalls || imageTag(f, t, 0.32));
    var bundle = floorLoops(f, stepMm, loopLimit(stepMm)).bundle || [];
    var anyAuto = bundle.length > 0, anyCold = false;
    var flowSum = 0, cards = [], ppm = f.pxPerM || 100, Ex0 = 325;   
    rooms = (rooms || []).filter(function (r) { return (r.floor || 1) === num; });
    
    (f.zones || []).forEach(function (z) {
      if (z.type !== 'cold' || !z.pts || z.pts.length < 3) return;
      anyCold = true;
      o.push('<polygon points="' + polyPts(z.pts, t.X, t.Y) + '" style="fill:rgba(120,120,120,0.10);stroke:' +
        COLT.cold + ';stroke-width:0.35"/>');
      var b = bbox(z.pts);
      o.push('<path d="' + pathD([[b[0], b[1]], [b[2], b[3]]], t) + pathD([[b[2], b[1]], [b[0], b[3]]], t) +
        '" style="fill:none;stroke:' + COLT.cold + ';stroke-width:0.2"/>');
    });
    
    
    var dims = [];
    loopRows(f, stepMm, rooms).forEach(function (R) {
      var z = (f.zones || [])[R.zi], lp = R.loop;
      if (R.li === 0) {
        o.push('<polygon points="' + polyPts(z.pts, t.X, t.Y) + '" style="fill:none;stroke:' +
          COLT.tp + ';stroke-width:0.45;stroke-dasharray:1.6,1.2"/>');
        
        if (R.est) o.push(serpentine(z, t, f, stepMm, 'tpz' + num + '_' + R.zi));
      }
      var dot;
      if (lp.sup) {
        var sE = lp.sup[lp.sup.length - 1], rS = lp.ret[0];
        var rr1 = stepMm / 1000 * ppm * t.s * 0.5;   
        o.push('<path d="' + pathR(lp.sup, t, rr1) + '" style="fill:none;stroke:' + COL_SUP +
          ';stroke-width:0.5;stroke-linejoin:round;stroke-linecap:round"/>');
        o.push('<path d="' + pathD([sE, rS], t) + '" style="fill:none;stroke:' + COL_RET + ';stroke-width:0.5"/>');
        o.push('<path d="' + pathR(lp.ret, t, rr1) + '" style="fill:none;stroke:' + COL_RET +
          ';stroke-width:0.5;stroke-linejoin:round;stroke-linecap:round"/>');
        dot = pointAt(lp.sup, 0.72);                  
        
        var bb = bbox(lp.sup.concat(lp.ret));
        var X0 = t.X(bb[0]), X1 = t.X(bb[2]), Y0 = t.Y(bb[1]), Y1 = t.Y(bb[3]);
        var mm = function (px) { return String(Math.round(px / ppm * 100) * 10); };
        if (X1 - X0 > 9) dims.push([[X0, Y0 + (Y1 - Y0) * 0.16], [X1, Y0 + (Y1 - Y0) * 0.16], mm(bb[2] - bb[0]), false]);
        if (Y1 - Y0 > 9) dims.push([[X0 + (X1 - X0) * 0.16, Y0], [X0 + (X1 - X0) * 0.16, Y1], mm(bb[3] - bb[1]), true]);
      } else {
        var c0 = centroid(z.pts);
        dot = [c0[0], c0[1] + (R.li - (R.k - 1) / 2) * 0.4 * ppm];
      }
      flowSum += R.flow;
      
      
      var lpS = lp.sup ? lp.sup.map(function (q) { return [t.X(q[0]), t.Y(q[1])]; }) : null;
      var lb = lpS ? bbox(lpS) : null;
      cards.push({ p: lb ? [(lb[0] + lb[2]) / 2, (lb[1] + lb[3]) / 2] : [t.X(dot[0]), t.Y(dot[1])],
        dot: [t.X(dot[0]), t.Y(dot[1])], poly: lpS, bb: lb,
        lines: ['Контур ' + R.no, 'Шаг ' + R.step + ' мм',
        'L = ' + num1(lp.lenM || R.m) + ' м', num1(R.flow) + ' л/мин'] });
    });

    var allLoops = [];
    floorLoops(f, stepMm, loopLimit(stepMm)).forEach(function (Z) { Z.loops.forEach(function (l) { allLoops.push(l); }); });
    var LPR = leadPairs(f, allLoops, ppm);
    if (LPR.length) {
      LPR.forEach(function (pr) {
        [[pr.sup, V_SUP], [pr.ret, V_RET]].forEach(function (q) {
          o.push('<path d="' + pathR(q[0], t, 0.035 * ppm * t.s * 0.9) + '" style="fill:none;stroke:' + q[1] +
            ';stroke-width:0.32;stroke-linejoin:round;stroke-linecap:round"/>');
        });
      });
    } else drawBundle(o, bundle, t, f, 1);
    dims.forEach(function (D) { dimLine(o, D[0], D[1], D[2], D[3]); });
    if (f.coll) collectorMark(f.coll, t, f, o, true);   
    tpRoomTags(o, f, t, rooms, num);

    
    var zx = [];
    (f.zones || []).forEach(function (z) { (z.pts || []).forEach(function (p) { zx.push(t.X(p[0])); }); });
    var pL = zx.length ? Math.min.apply(null, zx) : TP_PLAN.x0, pR = zx.length ? Math.max.apply(null, zx) : TP_PLAN.x1;
    var cols = { left: Math.max(24, pL - 6 - TP_CARD.w), right: Math.min(Ex0 - 4 - TP_CARD.w, pR + 6) };
    var zy = [];
    (f.zones || []).forEach(function (z) { (z.pts || []).forEach(function (p) { zy.push(t.Y(p[1])); }); });
    var span = zy.length ? Math.max.apply(null, zy) - Math.min.apply(null, zy) : 200;
    var rowH = 4.8, mid = (pL + pR) / 2;
    
    
    var perCol = Math.ceil(cards.length / 2);
    var fr = { pT: zy.length ? Math.min.apply(null, zy) : TP_PLAN.y0, pB: zy.length ? Math.max.apply(null, zy) : TP_PLAN.y1 };

    [4.8, 4.4, 3.3].some(function (rh2) {
      if (rh2 > 3.3 && perCol * (4 * rh2 + TP_CARD.gap) > span + 30) return false;
      rowH = rh2;
      return placeCards(cards, mid, rowH, cols, fr);
    });
    cards.forEach(function (c) {
      var W = TP_CARD.w, ay = c.y + rowH;
      var ex = c.side === 'L' ? c.x + W : c.x, edge = c.side === 'L' ? Math.min(pL - 2, c.x + W + 3) : Math.max(pR + 2, c.x - 3);
      
      
      c.p = c.dot;
      if (c.side === 'B' || c.side === 'T') {
        
        var ax = Math.max(c.x + 2, Math.min(c.x + W - 2, c.dot[0]));
        var ey = c.side === 'B' ? c.y : c.y + rowH * 4, hit = null;
        if (c.poly && ax > c.bb[0] + 0.3 && ax < c.bb[2] - 0.3) {
          var cym = (c.bb[1] + c.bb[3]) / 2;
          for (var j = 1; j < c.poly.length; j++) {
            var a2 = c.poly[j - 1], b2 = c.poly[j];
            if ((a2[0] - ax) * (b2[0] - ax) > 0 || Math.abs(b2[0] - a2[0]) < 1e-6) continue;
            var yv = a2[1] + (b2[1] - a2[1]) * (ax - a2[0]) / (b2[0] - a2[0]);
            if (!hit || Math.abs(yv - cym) < Math.abs(hit[1] - cym)) hit = [ax, yv];
          }
        }
        if (hit) c.p = hit;
        var vpath = hit ? [[ax, ey], hit] : [[ax, ey], [ax, (ey + c.p[1]) / 2], c.p];
        o.push('<polyline points="' + vpath.map(function (p) { return n(p[0]) + ',' + n(p[1]); }).join(' ') +
          '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
      } else if (c.poly) {
        
        var yy0 = Math.max(c.bb[1] + 1.2, Math.min(c.bb[3] - 1.2, ay));
        var cxm = (c.bb[0] + c.bb[2]) / 2, best = null;
        for (var i = 1; i < c.poly.length; i++) {
          var a = c.poly[i - 1], b = c.poly[i];
          if ((a[1] - yy0) * (b[1] - yy0) > 0 || Math.abs(b[1] - a[1]) < 1e-6) continue;
          var x = a[0] + (b[0] - a[0]) * (yy0 - a[1]) / (b[1] - a[1]);
          if (!best || Math.abs(x - cxm) < Math.abs(best[0] - cxm)) best = [x, yy0];
        }
        if (best) c.p = best;
      }
      if (c.side === 'L' || c.side === 'R') {
        var path = Math.abs(ay - c.p[1]) < 0.4 ? [[ex, ay], c.p] : [[ex, ay], [edge, ay], c.p];
        o.push('<polyline points="' + path.map(function (p) { return n(p[0]) + ',' + n(p[1]); }).join(' ') +
          '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
      }
      o.push('<circle cx="' + n(c.p[0]) + '" cy="' + n(c.p[1]) + '" r="0.75" style="fill:#000"/>');
      o.push('<rect x="' + n(c.x) + '" y="' + n(c.y) + '" width="' + W + '" height="' + n(rowH * 4) +
        '" style="fill:#ffffff;stroke:#000;stroke-width:0.22"/>');
      c.lines.forEach(function (s, i) {
        if (i) o.push('<line x1="' + n(c.x) + '" y1="' + n(c.y + rowH * i) + '" x2="' + n(c.x + W) + '" y2="' +
          n(c.y + rowH * i) + '" style="stroke:#000;stroke-width:0.15"/>');
        o.push(txt(c.x + 1.6, c.y + rowH * i + rowH * 0.72, s, { size: rowH > 4.6 ? 3.4 : rowH > 4 ? 3.0 : 2.4 }));
      });
    });

    
    var anchor = null, calls = [];
    if (f.coll) {
      anchor = f.coll;
      var nOut = opts.collOutputs || cards.length;
      calls.push('Коллектор ТП на ' + nOut + ' ' + outWord(nOut));
      (opts.tpAbove || []).forEach(function (k) { calls.push('Подъём на контуры ТП ' + k + '-го этажа'); });
    } else if (opts.tpBelow) {
      anchor = opts.tpBelow;
      calls.push('Опуск к коллектору ТП ' + opts.tpBelow.floor + '-го этажа');
      o.push('<circle cx="' + n(t.X(anchor.x)) + '" cy="' + n(t.Y(anchor.y)) +
        '" r="1.4" style="fill:#fff;stroke:#b35900;stroke-width:0.5"/>');
    }
    if (anchor && calls.length) {
      var aX = t.X(anchor.x), aY = t.Y(anchor.y), sideR = aX >= mid, W2 = TP_CARD.w;
      var busy = cards.filter(function (c) { return c.side === (sideR ? 'R' : 'L'); })
        .map(function (c) { return [c.y - 1, c.y + rowH * 4 + 1]; });
      var colX = sideR ? cols.right : cols.left + W2, placed = [], ok = true;
      calls.forEach(function (txtC) {
        var spot = null;
        for (var dy = 0; dy <= 140 && spot == null; dy += 4.6) {
          [dy, -dy].forEach(function (d) {
            var y = aY + d;
            if (spot != null || y < TP_PLAN.y0 || y > TP_PLAN.y1 + 8) return;
            var hit = busy.concat(placed).some(function (r) { return y + 2.6 > r[0] && y - 2.6 < r[1]; });
            if (!hit) spot = y;
          });
        }
        if (spot == null) { ok = false; return; }
        placed.push([spot - 2.6, spot + 2.6]);
        var bx = sideR ? pR + 3 : pL - 3, tx = sideR ? colX : colX;
        var path = Math.abs(spot - aY) < 0.3 ? [[aX, aY], [tx, spot]] : [[aX, aY], [bx, aY], [bx, spot], [tx, spot]];
        o.push('<polyline points="' + path.map(function (q) { return n(q[0]) + ',' + n(q[1]); }).join(' ') +
          '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
        o.push('<circle cx="' + n(aX) + '" cy="' + n(aY) + '" r="0.75" style="fill:#000"/>');
        o.push(txt(tx + (sideR ? 1 : -1), spot + 1, txtC, { size: 3.0, anchor: sideR ? 'start' : 'end' }));
      });
      if (!ok && f.coll) o.push(txt(aX, aY + 6, 'Коллектор ТП', { size: 2.8, anchor: 'middle', fill: '#b35900' }));
    } else if (f.coll) {
      o.push(txt(t.X(f.coll.x), t.Y(f.coll.y) + 6, 'Коллектор ТП', { size: 2.8, anchor: 'middle', fill: '#b35900' }));
    }

    var eRows = rooms.length
      ? rooms.map(function (r, i) {
          return [roomNo(r, num, i), r.name || '', num1(+r.area || 0) + ' м²', r.q > 0 ? Math.round(r.q) + ' Вт' : '—'];
        })
      : floorLoops(f, stepMm, loopLimit(stepMm)).map(function (Z, i) {
          return [num + '.' + (i + 1), Z.name || 'зона ' + (i + 1), num1(Z.area) + ' м²', '—'];
        });
    var sumA = 0, sumQ = 0;
    rooms.forEach(function (r) { sumA += +r.area || 0; sumQ += +r.q || 0; });
    if (rooms.length) eRows.push(['', '', num1(sumA) + ' м²', Math.round(sumQ) + ' Вт']);
    explTable(o, Ex0, 24, [9, 36, 20, 24], ['№', 'Наименование', 'Площадь', 'Теплопотери'], eRows,
      'Экспликация помещений ' + num + ' этажа');

    var pipe = opts.ufhPipe ? opts.ufhPipe : 'по спецификации';
    var notes = [
      'Трубопроводы напольного отопления — ' + pipe + ';',
      'Подводящие участки трубопроводов проложить в теплоизоляции толщиной 6 мм в слое ЭППС;',
      'Шаг укладки тёплого пола ' + stepMm + ' мм, кроме случаев, указанных отдельно;',
      'Стыки теплоизоляции проклеить армированной лентой;',
      'Размеры, нанесённые синим цветом, уточнить при монтаже;',
      'Отступ контуров тёплого пола от стен 100 мм, кроме случаев, указанных отдельно;',
      'Расход G = Q / (c × ΔT), ΔT = ' + ufhDt() + ' °C; по коллектору ' + num1(flowSum) + ' л/мин (' +
        (flowSum * 0.06).toFixed(2).replace('.', ',') + ' м³/ч); длины контуров — с подводками, как в смете.'
    ];
    if (anyAuto) notes.push('Укладка и трасса подводок построены автоматически — уточнить при монтаже.');
    var Ny = 254;
    o.push(txt(24, Ny, 'Общие условия по системе напольного отопления:', { size: 3.2 }));
    notes.forEach(function (s, i) { o.push(txt(24, Ny + 3.9 * (i + 1), (i + 1) + '. ' + s, { size: 2.7 })); });

    
    var leg = [['Т11 — подающий трубопровод напольного отопления', COL_SUP, 'line'],
      ['Т21 — обратный трубопровод напольного отопления', COL_RET, 'line']];
    if (anyAuto) leg.push(['Подводки к контурам в теплоизоляции (тонкие линии парами)', V_SUP, 'line']);
    if (anyCold) leg.push(['Место без обогрева', COLT.cold, 'box']);
    var Lx2 = 300, Ly2 = 274 - 4.2 * leg.length;
    o.push(txt(Lx2, Ly2 - 2, 'Условные обозначения систем трубопроводов:', { size: 3.0 }));
    leg.forEach(function (r, i) {
      var yy = Ly2 + 2 + i * 4.2;
      if (r[2] === 'box') o.push('<rect x="' + Lx2 + '" y="' + n(yy - 1.4) + '" width="9" height="2.8" style="fill:rgba(120,120,120,0.1);stroke:' + r[1] + ';stroke-width:0.3"/>');
      else o.push('<line x1="' + Lx2 + '" y1="' + n(yy) + '" x2="' + (Lx2 + 9) + '" y2="' + n(yy) +
        '" style="stroke:' + r[1] + ';stroke-width:' + (r[2] === 'band' ? 1.4 : 0.6) + '"/>');
      o.push(txt(Lx2 + 11, yy + 1, r[0], { size: 2.6 }));
    });
    return o.join('');
  }


  
  
  

  
  var FIXT = {
    basin: ['Раковина', 'Р', 600, 450], toilet: ['Унитаз', 'У', 360, 700],
    bath: ['Ванна', 'В', 1700, 700], shower: ['Душ', 'Д', 900, 900],
    wash: ['Стиральная машина', 'СМ', 600, 600],
    dish: ['Посудомоечная машина', 'ПМ', 600, 600],
    riser: ['Стояк канализации', 'Ст', 110, 110],
    pump: ['Насосная станция', 'БН', 400, 300]
  };
  var COL_CW = '#0b7285', COL_HW = '#c92a2a', COL_SEW = '#5f3dc4';

   
 
 
 
 
 
  function fixGlyph(t, W, D, opts) {
    opts = opts || {};
    var r = Math.min(W, D);
    var P = [];
    var rect = function (x, y, w, h, rr) { P.push({ k: 'rect', x: x, y: y, w: w, h: h, r: rr || 0 }); };
    var ell = function (cx, cy, rx, ry) { P.push({ k: 'ell', cx: cx, cy: cy, rx: rx, ry: ry }); };
    var line = function (x1, y1, x2, y2) { P.push({ k: 'line', x1: x1, y1: y1, x2: x2, y2: y2 }); };
    var circ = function (cx, cy, rr) { P.push({ k: 'circ', cx: cx, cy: cy, r: rr }); };
    if (t === 'toilet') {
      rect(-0.42 * W, -0.5 * D, 0.84 * W, 0.28 * D, 0.04 * r);
      ell(0, 0.08 * D, 0.42 * W, 0.42 * D);
      ell(0, 0.1 * D, 0.28 * W, 0.3 * D);
    } else if (t === 'basin' && opts.sink) {
      rect(-0.5 * W, -0.5 * D, W, D, 0.06 * r);
      rect(-0.44 * W, -0.38 * D, 0.4 * W, 0.78 * D, 0.1 * r);
      rect(0.04 * W, -0.38 * D, 0.4 * W, 0.78 * D, 0.1 * r);
      circ(0, -0.44 * D, 0.04 * r);
    } else if (t === 'basin') {
      rect(-0.5 * W, -0.5 * D, W, D, 0.12 * r);
      ell(0, 0.06 * D, 0.38 * W, 0.34 * D);
      circ(0, -0.36 * D, 0.045 * r);
    } else if (t === 'bath') {
      rect(-0.5 * W, -0.5 * D, W, D, 0.2 * r);
      rect(-0.45 * W, -0.42 * D, 0.9 * W, 0.84 * D, 0.3 * r);
      circ(-0.38 * W, 0, 0.06 * r);
      circ(0.43 * W, -0.2 * D, 0.04 * r);
      circ(0.43 * W, 0.2 * D, 0.04 * r);
    } else if (t === 'shower') {
      rect(-0.5 * W, -0.5 * D, W, D, 0.04 * r);
      line(-0.5 * W, -0.5 * D, 0.5 * W, 0.5 * D);
      line(0.5 * W, -0.5 * D, -0.5 * W, 0.5 * D);
      circ(0, 0, 0.07 * r);
    } else if (t === 'wash') {
      rect(-0.5 * W, -0.5 * D, W, D, 0.04 * r);
      rect(-0.4 * W, -0.46 * D, 0.8 * W, 0.1 * D, 0.02 * r);
      circ(0, 0.06 * D, 0.32 * r);
      circ(0, 0.06 * D, 0.2 * r);
    } else if (t === 'pump') {
      
      rect(-0.5 * W, -0.5 * D, W, D, 0.06 * r);
      rect(-0.4 * W, -0.38 * D, 0.8 * W, 0.76 * D, 0.05 * r);
      circ(0, 0, 0.22 * r);
      circ(0.28 * W, -0.26 * D, 0.06 * r);
    } else if (t === 'dish') {
      rect(-0.5 * W, -0.5 * D, W, D, 0.04 * r);
      rect(-0.45 * W, -0.46 * D, 0.9 * W, 0.14 * D, 0.02 * r);
      line(-0.4 * W, 0.0, 0.4 * W, 0.0);
      line(-0.4 * W, 0.2 * D, 0.4 * W, 0.2 * D);
      line(-0.4 * W, 0.38 * D, 0.4 * W, 0.38 * D);
    } else {
      rect(-0.5 * W, -0.5 * D, W, D, 0.04 * r);
    }
    return P;
  }
   
  function glyphSvg(prims, style) {
    var m = function (v) { return Math.round(v * 100) / 100; };
    return prims.map(function (q) {
      if (q.k === 'rect') return '<rect x="' + m(q.x) + '" y="' + m(q.y) + '" width="' + m(q.w) + '" height="' + m(q.h) + '" rx="' + m(q.r) + '" style="' + style + '"/>';
      if (q.k === 'ell') return '<ellipse cx="' + m(q.cx) + '" cy="' + m(q.cy) + '" rx="' + m(q.rx) + '" ry="' + m(q.ry) + '" style="' + style + '"/>';
      if (q.k === 'circ') return '<circle cx="' + m(q.cx) + '" cy="' + m(q.cy) + '" r="' + m(q.r) + '" style="' + style + '"/>';
      return '<line x1="' + m(q.x1) + '" y1="' + m(q.y1) + '" x2="' + m(q.x2) + '" y2="' + m(q.y2) + '" style="' + style + '"/>';
    }).join('');
  }
  var FILL_W = 'fill:#ffffff;fill-opacity:0.92;';

   
 
  function fixtureMark(q, t, f, o, col) {
    if (q.t === 'pump') col = '#7c3aed';
    var ppm = (f.pxPerM || 100) * t.s;
    var W = (q.w || (FIXT[q.t] || [])[2] || 500) / 1000 * ppm;
    var D = (q.d || (FIXT[q.t] || [])[3] || 500) / 1000 * ppm;
    var X = t.X(q.x), Y = t.Y(q.y);
    if (q.t === 'riser') {
      o.push('<circle cx="' + n(X) + '" cy="' + n(Y) + '" r="' + n(Math.max(1.6, W / 2)) +
        '" style="fill:#ffffff;stroke:' + col + ';stroke-width:0.5"/>');
    } else {
      o.push('<g transform="translate(' + n(X) + ',' + n(Y) + ') rotate(' + (q.ang || 0) + ')">' +
        glyphSvg(fixGlyph(q.t, W, D, { sink: q.t === 'basin' && /кухн/i.test(q.z || '') }), FILL_W + 'stroke:' + col + ';stroke-width:0.3') + '</g>');
      return;
    }
    o.push(txt(X, Y + 1.1, (FIXT[q.t] || ['', '?'])[1], { size: 2.9, anchor: 'middle', fill: col }));
  }

   
   
  function wcOutlines(f, t, o) {
    (f.zones || []).forEach(function (z) {
      if (z.type !== 'wc') return;
      o.push('<polygon points="' + polyPts(z.pts, t.X, t.Y) + '" style="fill:none;stroke:' +
        COLT.wc + ';stroke-width:0.4;stroke-dasharray:1.6,1.2"/>');
      var c = centroid(z.pts);
      if (z.name) o.push(txt(t.X(c[0]), t.Y(c[1]) - 4, z.name,
        { size: 3.0, anchor: 'middle', fill: COLT.wc }));
    });
  }

  
  
  
  var WH_Q = { toilet: 0.36, basin: 0.36, shower: 0.54, bath: 0.90, wash: 0.72, dish: 0.54, bidet: 0.36 };
  var WH_MIXER = { basin: 1, shower: 1, bath: 1, bidet: 1 };   
  var WH_MIX = 0.6;
  var PIPE_SIZES = [{ n: '16', dIn: 0.0116 }, { n: '20', dIn: 0.0144 }, { n: '25', dIn: 0.018 }];   
  var V_BRANCH_MAX = 2.0;                                       
  var PLAN_ROOT = null;                                         

  function fixQ(type) {
    var wh = window.waterHydro && window.waterHydro.FIXTURES;
    return (wh && wh[type] && (wh[type].qMax || wh[type].q)) || WH_Q[type] || 0.36;
  }
   
  function fixLs(type) {
    var q = fixQ(type) / 3.6;
    return WH_MIXER[type] ? { c: q * WH_MIX, h: q * WH_MIX } : { c: q, h: 0 };
  }
  function velMs(ls, dIn) { return (ls / 1000) / (Math.PI * dIn * dIn / 4); }
   
  function pickPipe(ls) {
    for (var i = 0; i < PIPE_SIZES.length; i++) if (velMs(ls, PIPE_SIZES[i].dIn) <= V_BRANCH_MAX) return PIPE_SIZES[i];
    return PIPE_SIZES[PIPE_SIZES.length - 1];
  }
  function polyM(pts, ppm) {
    var s = 0;
    for (var i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return s / (ppm || 100);
  }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); }
  function f2(v) { return (Math.round(v * 100) / 100).toFixed(2).replace('.', ','); }
  function clip(s, k) { s = String(s == null ? '' : s); return s.length > k ? s.slice(0, k - 1) + '…' : s; }
   
  function fixTitle(q) {
    var nm = (FIXT[q.t] || ['прибор'])[0];
    if (q.t === 'basin' && /кухн/i.test(q.z || '')) nm = 'Мойка';
    return (q.z ? q.z + ' / ' : '') + nm;
  }
  function planWater() {
    return PLAN_ROOT && PLAN_ROOT.floors && PLAN_ROOT.floors[0] && PLAN_ROOT.floors[0].water || null;
  }

  function waterBody(f, num) {
    var t = fit(f), o = [], rows = [];
    o.push(imageTag(f, t, 0.32));
    wcOutlines(f, t, o);
    var fx = f.fixtures || [], step = Math.max(1.2, 0.09 * (f.pxPerM || 100) * t.s);
    var W0 = planWater(), fi = num - 1;

    
    
    var hasHw = function (q) { return !!(q && !COLD_ONLY.has(q.t)); };
    var lenOf = {};
    (f.wlines || []).forEach(function (w) {
      if (!w.pts || w.pts.length < 2) return;
      lenOf[w.i] = polyM(w.pts, f.pxPerM) + (f.wfeed || 0);
      var hot = hasHw(fx[w.i]);
      o.push('<path d="' + pathD(offsetPoly(w.pts, hot ? -step / 2 : 0), t) +
        '" style="fill:none;stroke:' + COL_CW + ';stroke-width:0.45"/>');
      if (hot) o.push('<path d="' + pathD(offsetPoly(w.pts, step / 2), t) +
        '" style="fill:none;stroke:' + COL_HW + ';stroke-width:0.45"/>');
    });
    var sumC = 0, sumH = 0, pipeM = 0, nC = 0, nH = 0, vMax = 0, nBig = 0, byRoom = {}, roomOrder = [];
    fx.forEach(function (q, qi) {
      if (q.t === 'riser' || q.t === 'pump') return;
      fixtureMark(q, t, f, o, COL_CW);
      var ls = fixLs(q.t), hot = hasHw(q) && ls.h > 0, L = lenOf[qi];
      sumC += ls.c; nC++;
      if (hot) { sumH += ls.h; nH++; }
      if (L != null) pipeM += L * (hot ? 2 : 1);
      var pp = pickPipe(Math.max(ls.c, ls.h));
      vMax = Math.max(vMax, velMs(Math.max(ls.c, ls.h), pp.dIn));
      if (pp.n !== '16') nBig++;
      var rk = q.z || 'без имени';
      if (!byRoom[rk]) { byRoom[rk] = { c: 0, h: 0 }; roomOrder.push(rk); }
      byRoom[rk].c++; if (hot) byRoom[rk].h++;
      rows.push([rows.length + 1, clip(fixTitle(q), 24), f2(ls.c), hot ? f2(ls.h) : '—', L != null ? f1(L) : '—', pp.n]);
    });
    
    if (f.wsrc && f.wsrc.kind === 'riser' && (f.wlines || []).length) {
      var rx = t.X(f.wsrc.x) + 3.2, ry = t.Y(f.wsrc.y) - 3.2;
      o.push('<circle cx="' + n(rx) + '" cy="' + n(ry) + '" r="2.2"' +
        ' style="fill:#ffffff;stroke:' + COL_CW + ';stroke-width:0.5"/>');
      o.push(txt(rx + 3.4, ry + 1, 'Ст. В1, Т3', { size: 2.8, fill: COL_CW }));
    }
    
    var collAt = (f.wsrc && f.wsrc.kind === 'boiler') ? [f.wsrc.x, f.wsrc.y] : null;
    if (!collAt) (f.zones || []).forEach(function (z) { if (z.type === 'boiler') collAt = centroid(z.pts); });
    if (collAt) {
      o.push('<circle cx="' + n(t.X(collAt[0])) + '" cy="' + n(t.Y(collAt[1])) + '" r="3.2"' +
        ' style="fill:#ffffff;stroke:' + COL_CW + ';stroke-width:0.5"/>');
      o.push(txt(t.X(collAt[0]), t.Y(collAt[1]) + 1.1, 'К', { size: 3, anchor: 'middle', fill: COL_CW }));
      o.push(txt(t.X(collAt[0]), t.Y(collAt[1]) + 6, 'Коллекторы ХВС / ГВС' + (W0 && W0.recirc ? ' / Рец.' : ''), { size: 2.8, anchor: 'middle', fill: COL_CW }));
    }
    if (W0 && W0.inp && !W0.inp.auto && W0.inp.fl === fi) {
      var ix = t.X(W0.inp.x), iy = t.Y(W0.inp.y);
      o.push('<circle cx="' + n(ix) + '" cy="' + n(iy) + '" r="2" style="fill:' + COL_CW + ';stroke:#fff;stroke-width:0.4"/>');
      o.push(txt(ix, iy - 3, 'Ввод воды', { size: 2.8, anchor: 'middle', fill: COL_CW }));
    }
    var yb = vkTable(o, 'Потребители воды', ['№', 'Помещение / прибор', 'ХВС л/с', 'ГВС л/с', 'L, м', 'Ø'], rows, [6, 34, 10, 10, 9, 7], { rh: 5.0, size: 2.6 });
    if (rows.length) {
      o.push(txt(22, yb + 4.2, 'Итого: ХВС ' + f2(sumC) + ' л/с, ГВС ' + f2(sumH) + ' л/с, труба ' + f1(pipeM) + ' м', { size: 2.9 }));
      yb += 5.4;
    }
    
    var rr = roomOrder.map(function (k) { return [clip(k, 24), byRoom[k].c, byRoom[k].h, byRoom[k].c + byRoom[k].h]; });
    if (rr.length) yb = vkTable(o, 'Водорозетки по помещениям', ['Помещение', 'ХВС', 'ГВС', 'Всего'], rr, [34, 14, 14, 14], { rh: 5.0, size: 2.6, y0: yb + 10 });
    var ly = yb + 8;
    o.push(txt(22, ly, 'Условные обозначения', { size: 3.4 }));
    [['В1 — холодное водоснабжение', COL_CW], ['Т3 — горячее водоснабжение', COL_HW]].forEach(function (r, i) {
      var yy = ly + 4.2 + i * 4.6;
      o.push('<line x1="22" y1="' + n(yy) + '" x2="31" y2="' + n(yy) +
        '" style="stroke:' + r[1] + ';stroke-width:0.6"/>');
      o.push(txt(33.5, yy + 1.1, r[0], { size: 2.8 }));
    });
    var yn = ly + 4.2 + 2 * 4.6 + 2;
    o.push(txt(22, yn, 'Лучевая схема: от коллекторов к каждой точке отдельная труба PEX; Ø — по скорости не выше 2 м/с.', { size: 2.6 }));
    o.push(txt(22, yn + 3.6, 'Расход — при полностью открытом кране; смеситель: 60 % на каждую линию.' + (nBig ? ' Труба 20 мм и больше: ' + nBig + ' лин.' : ''), { size: 2.6 }));
    if (nC) o.push(txt(22, yn + 7.2, 'Скорость в линиях до ' + f1(vMax) + ' м/с' + (vMax > 2 ? ' — выше 2 м/с, увеличить диаметр' : ' (не выше 2 м/с)') + '.', { size: 2.6 }));
    o.push(txt(228, 273.8, 'Трассы показаны условно: разводку уточнить по месту при монтаже.', { size: 3.0 }));
    return o.join('');
  }

   
  function sewerBody(f, num) {
    var t = fit(f), o = [], rows = [];
    o.push(imageTag(f, t, 0.32));
    wcOutlines(f, t, o);
    var fx = f.fixtures || [], W0 = planWater(), fi = num - 1;
    var dl = [], sum50 = 0, sum110 = 0, sumPress = 0;
    (f.slines || []).forEach(function (s) {
      if (!s.pts || s.pts.length < 2) return;
      o.push('<path d="' + pathD(s.pts, t) + '" style="fill:none;stroke:' + COL_SEW +
        ';stroke-width:' + (s.d >= 110 ? 0.8 : 0.5) + '"/>');
      var q = fx[s.i], L = polyM(s.pts, f.pxPerM);
      s.lenM = L;
      dl.push(s);
      if (s.d >= 110) sum110 += L; else sum50 += L;
      if (q) rows.push([rows.length + 1, clip(fixTitle(q), 24), 'd' + s.d, f1(L) + (s.d < 110 && L > 3 ? ' !' : ''), s.d >= 110 ? '0,02' : '0,03']);
    });
    
    (f.spress || []).forEach(function (s2) {
      if (!s2.pts || s2.pts.length < 2) return;
      o.push('<path d="' + pathD(s2.pts, t) + '" style="fill:none;stroke:#7c3aed;stroke-width:0.7;stroke-dasharray:1.2,1.2"/>');
      sumPress += polyM(s2.pts, f.pxPerM);
    });
    
    var main = (fi === 0 && f.smain) ? f.smain : [];
    main.forEach(function (m) {
      if (!m.pts || m.pts.length < 2) return;
      o.push('<path d="' + pathD(m.pts, t) + '" style="fill:none;stroke:' + COL_SEW + ';stroke-width:1.3"/>');
    });
    var OUT = (fi === 0 && W0 && W0.sewer && W0.sewer.out) ? W0.sewer.out : null;
    if (OUT) {
      var ox = t.X(OUT.x), oy = t.Y(OUT.y);
      o.push('<polygon points="' + n(ox) + ',' + n(oy - 2.6) + ' ' + n(ox + 2.6) + ',' + n(oy + 2.2) + ' ' + n(ox - 2.6) + ',' + n(oy + 2.2) +
        '" style="fill:' + COL_SEW + ';stroke:#fff;stroke-width:0.3"/>');
      o.push(txt(ox, oy - 4, 'Выпуск К1 d110', { size: 2.8, anchor: 'middle', fill: COL_SEW }));
    }
    fx.forEach(function (q) { fixtureMark(q, t, f, o, q.t === 'riser' ? '#7a5c00' : COL_SEW); });
    
    
    
    var lp = labelPlacer(), ppmS = (f.pxPerM || 100) * t.s;
    fx.forEach(function (q) {
      lp.add(fixtureBox(q, t, ppmS, 2.2));         
    });
    (f.zones || []).forEach(function (z) {         
      if (z.type !== 'wc' || !z.name) return;
      var c = centroid(z.pts), X = t.X(c[0]), Y = t.Y(c[1]) - 4, hw = textW(z.name, 3.0) / 2;
      lp.add([X - hw, Y - 2.6, X + hw, Y + 0.6]);
    });
    var labelLine = function (pts, lab, col) {
      var w = textW(lab, 2.8), cands = [];
      
      var segs = [];
      for (var j = 1; j < pts.length; j++)
        segs.push({ j: j, l: Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]) });
      segs.sort(function (a, b) { return b.l - a.l; });
      segs.forEach(function (sg) {
        [0.5, 0.25, 0.75].forEach(function (u) {
          var p = pts[sg.j - 1], q2 = pts[sg.j];
          var X = t.X(p[0] + (q2[0] - p[0]) * u), Y = t.Y(p[1] + (q2[1] - p[1]) * u);
          
          [[0, -1.4], [0, 3.6], [1.2, 1], [-w - 1.2, 1],
           [0, -5], [0, 7.2], [3, -5], [-w - 3, -5], [3, 7.2], [-w - 3, 7.2]].forEach(function (d) {
            var b = [X + d[0], Y + d[1] - 2.4, X + d[0] + w, Y + d[1] + 0.4];
            b.p = [X + d[0], Y + d[1]];
            cands.push(b);
          });
        });
      });
      var b = lp.place(cands);
      if (b) o.push(txt(b.p[0], b.p[1], lab, { size: 2.8, fill: col }));
    };
    main.forEach(function (m) { labelLine(m.pts, 'd110 / ' + f1(m.m) + ' м', COL_SEW); });
    dl.forEach(function (s) { labelLine(s.pts, 'd' + s.d + ' / ' + f1(s.lenM), COL_SEW); });
    var yb = vkTable(o, 'Выпуски канализации', ['№', 'Помещение / прибор', 'Ø, мм', 'L, м', 'Уклон'], rows, [6, 34, 10, 10, 12], { rh: 5.0, size: 2.6 });
    var tot = [['Отводы d50', f1(sum50) + ' м'], ['Отводы d110 (унитазы)', f1(sum110) + ' м']];
    if (W0 && W0.sewer && fi === 0) {
      tot.push(['Лежак d110 до выпуска', f1(W0.sewer.mainM) + ' м']);
      if (sumPress > 0) tot.push(['Напорные Ø32 от станций', f1(sumPress) + ' м']);
      if (W0.sewer.riserM) tot.push(['Стояки по этажам d110', f1(W0.sewer.riserM) + ' м']);
    }
    yb = vkTable(o, 'Длины труб К1', ['Участок', 'Длина'], tot, [46, 26], { rh: 5.0, size: 2.6, y0: yb + 10 });
    var ly = yb + 8;
    o.push(txt(22, ly, 'Условные обозначения', { size: 3.4 }));
    o.push('<line x1="22" y1="' + n(ly + 4.2) + '" x2="31" y2="' + n(ly + 4.2) +
      '" style="stroke:' + COL_SEW + ';stroke-width:0.7"/>');
    o.push(txt(33.5, ly + 5.3, 'К1 — бытовая канализация', { size: 2.8 }));
    o.push(txt(22, ly + 10.5, 'Уклон: d50 — 0,03; d110 — 0,02 в сторону стояка и выпуска.', { size: 2.6 }));
    if (rows.some(function (r) { return /!/.test(r[3]); })) o.push(txt(22, ly + 14.1, '! — отвод d50 длиннее 3 м: перенести прибор или поставить стояк ближе.', { size: 2.6 }));
    o.push(txt(228, 273.8, 'Трассы показаны условно: разводку уточнить по месту при монтаже.', { size: 3.0 }));
    return o.join('');
  }

   
  function vkTable(o, title, hdr, rows, W, opt) {
    opt = opt || {};
    var Lx = 22, Ty = opt.y0 || 40, rh = opt.rh || 6.4, fs = opt.size || 3.2;
    var Wsum = W.reduce(function (a, b) { return a + b; }, 0);
    o.push(txt(Lx + Wsum / 2, Ty - 2.4, title, { size: opt.size ? 3.6 : 4.2, anchor: 'middle' }));
    var all = [hdr].concat(rows.length ? rows : [['—', 'приборы не расставлены', '', '']]);
    all.forEach(function (r, ri) {
      var y = Ty + ri * rh, x = Lx;
      o.push('<rect x="' + n(Lx) + '" y="' + n(y) + '" width="' + n(Wsum) + '" height="' + rh +
        '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
      W.forEach(function (w, ci) {
        o.push(txt(x + w / 2, y + rh / 2 + fs * 0.38, r[ci] == null ? '' : r[ci],
          { size: ri ? fs : fs + 0.2, anchor: 'middle' }));
        if (ri === 0 && ci) o.push('<line x1="' + n(x) + '" y1="' + n(Ty) + '" x2="' + n(x) +
          '" y2="' + n(Ty + all.length * rh) + '" style="stroke:#000;stroke-width:0.15"/>');
        x += w;
      });
    });
    return Ty + all.length * rh;
  }

  
  const COLD_ONLY = new Set(['toilet','wash','dish']);

   
   
 
 
 
 
  function waterSheets(plans, opts) {
    opts = opts || {};
    var out = [], num = opts.sheetStart || 1;
    var fmt = opts.num || function (v) { return String(v); };
    var only = opts.only || null;
    if (!plans || !plans.floors) return out;
    PLAN_ROOT = plans;
    plans.floors.forEach(function (f, i) {
      if (!f.img || !f.pxPerM || !(f.fixtures || []).length) return;
      if (opts.floor && opts.floor !== i + 1) return;
      if (only !== 'sewer') {
        var t1 = 'Водоснабжение ' + (i + 1) + ' этажа';
        out.push({ title: t1, svg: window.projectSheets.sheet({
          code: opts.code, sheet: fmt(num++), body: title(t1) + waterBody(f, i + 1) }) });
      }
      if (only !== 'water' && (f.slines || []).length) {
        var t2 = 'Канализация ' + (i + 1) + ' этажа';
        out.push({ title: t2, svg: window.projectSheets.sheet({
          code: opts.code, sheet: fmt(num++), body: title(t2) + sewerBody(f, i + 1) }) });
      }
    });
    return out;
  }

  
  
  
  

  var SUM_PLAN = { x0: 100, y0: 24, x1: 296, y1: 202 };   
  var SUM_TBL = 300;                                       

   
 
 
 
 
 
  var AX_LET = 'АБВГДЕЖИКЛМНПРСТУФ'.split('');
  function axisGrid(f) {
    var g = f.geom;
    if (!g || !(g.walls || []).length || !f.pxPerM) return null;
    var ppm = f.pxPerM, vs = {}, hs = {};
    g.walls.forEach(function (pl) {
      for (var i = 0; i < pl.length; i++) {
        var a = pl[i], b = pl[(i + 1) % pl.length];
        var dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
        var L = Math.hypot(dx, dy);
        if (L < 1.5 * ppm) continue;                 
        var cell = 0.15 * ppm;
        if (dx < 0.3 * ppm) {
          var kx = Math.round((a[0] + b[0]) / 2 / cell);
          vs[kx] = (vs[kx] || 0) + L;
        } else if (dy < 0.3 * ppm) {
          var ky = Math.round((a[1] + b[1]) / 2 / cell);
          hs[ky] = (hs[ky] || 0) + L;
        }
      }
    });
    var pick = function (map) {
      var arr = Object.keys(map).map(function (k) { return { c: +k * 0.15 * ppm, w: map[k] }; });
      arr.sort(function (a, b) { return b.w - a.w; });
      arr = arr.slice(0, 10).sort(function (a, b) { return a.c - b.c; });
      var out = [];
      arr.forEach(function (r) {                     
        var last = out[out.length - 1];
        if (last && r.c - last.c < 0.8 * ppm) { if (r.w > last.w) last.c = r.c; return; }
        out.push({ c: r.c, w: r.w });
      });
      return out.map(function (r) { return r.c; });
    };
    var xs = pick(vs), ys = pick(hs);
    if (xs.length < 2 || ys.length < 2) return null;
    return { xs: xs, ys: ys };
  }


  function axesBody(f, t, box) {
    var G = axisGrid(f);
    if (!G) return '';
    var mm = function (px) { return Math.round(px / f.pxPerM * 1000); };
    var o = [];
    var X0 = t.X(G.xs[0]), X1 = t.X(G.xs[G.xs.length - 1]);
    var Y0 = t.Y(G.ys[0]), Y1 = t.Y(G.ys[G.ys.length - 1]);
    var LB = box.y1 + 10, LL = box.x0 - 10;          
    var DIM1 = box.y1 + 18, DIM2 = box.y1 + 25;      
    var DML1 = box.x0 - 18, DML2 = box.x0 - 25;
    var dash = 'stroke:#8a8a8a;stroke-width:0.18;stroke-dasharray:6 1.6 1 1.6';
    var mark = function (x, y, s) {
      o.push('<circle cx="' + n(x) + '" cy="' + n(y) + '" r="3.2" style="fill:#fff;stroke:#a0a0a0;stroke-width:0.2"/>');
      o.push(txt(x, y + 1.3, s, { size: 3.2, anchor: 'middle', fill: '#8a8a8a' }));
    };
    
    var chain = function (pts, along, horiz, lab) {
      if (pts.length < 2) return;
      var A = horiz ? [pts[0], along] : [along, pts[0]];
      var B = horiz ? [pts[pts.length - 1], along] : [along, pts[pts.length - 1]];
      o.push('<line x1="' + n(A[0]) + '" y1="' + n(A[1]) + '" x2="' + n(B[0]) + '" y2="' + n(B[1]) +
        '" style="stroke:#777;stroke-width:0.15"/>');
      pts.forEach(function (c) {
        var x = horiz ? c : along, y = horiz ? along : c;
        o.push('<line x1="' + n(x - 1) + '" y1="' + n(y - 1) + '" x2="' + n(x + 1) + '" y2="' + n(y + 1) +
          '" style="stroke:#777;stroke-width:0.2"/>');
      });
      for (var i = 0; i + 1 < pts.length; i++) {
        var mid = (pts[i] + pts[i + 1]) / 2, v = lab[i];
        if (horiz) o.push(txt(mid, along - 1.4, String(v), { size: 3.0, anchor: 'middle', fill: '#666' }));
        else o.push('<text x="' + n(along - 1.4) + '" y="' + n(mid) + '" font-size="3" text-anchor="middle" style="fill:#666"' +
          ' transform="rotate(-90 ' + n(along - 1.4) + ' ' + n(mid) + ')">' + esc(String(v)) + '</text>');
      }
    };
    G.xs.forEach(function (c, i) {
      var x = t.X(c);
      o.push('<line x1="' + n(x) + '" y1="' + n(box.y0) + '" x2="' + n(x) + '" y2="' + n(LB - 3.4) +
        '" style="' + dash + '"/>');
      mark(x, LB, String(i + 1));
    });
    G.ys.forEach(function (c, i) {
      var y = t.Y(c);
      o.push('<line x1="' + n(LL + 3.4) + '" y1="' + n(y) + '" x2="' + n(box.x1) + '" y2="' + n(y) +
        '" style="' + dash + '"/>');
      mark(LL, y, AX_LET[G.ys.length - 1 - i] || String(i + 1));
    });
    var xsMM = [], ysMM = [];
    for (var i2 = 0; i2 + 1 < G.xs.length; i2++) xsMM.push(mm(G.xs[i2 + 1] - G.xs[i2]));
    for (var j2 = 0; j2 + 1 < G.ys.length; j2++) ysMM.push(mm(G.ys[j2 + 1] - G.ys[j2]));
    chain(G.xs.map(t.X), DIM1, true, xsMM);
    chain([X0, X1], DIM2, true, [mm(G.xs[G.xs.length - 1] - G.xs[0])]);
    chain(G.ys.map(t.Y), DML1, false, ysMM);
    chain([Y0, Y1], DML2, false, [mm(G.ys[G.ys.length - 1] - G.ys[0])]);
    return o.join('');
  }

   
  function pieBlock(o, x, y, w, title2, layers) {
    o.push(txt(x + w / 2, y - 1.6, title2, { size: 3.3, anchor: 'middle' }));
    var yy = y, i, labY = -1e9;
    for (i = 0; i < layers.length; i++) {
      var h = Math.max(1.8, Math.min(5, (layers[i].thick || 60) / 40));
      o.push('<rect x="' + n(x) + '" y="' + n(yy) + '" width="' + n(w) + '" height="' + n(h) +
        '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
      if (layers[i].hatch)
        for (var hx = x + 1.2; hx < x + w - 0.6; hx += 2.6)
          o.push(line(hx, yy + h, Math.min(hx + h, x + w), yy));
      
      
      var mid = yy + h / 2, ly2 = Math.max(mid, labY + 3.2);
      o.push('<polyline points="' + n(x + w) + ',' + n(mid) + ' ' + n(x + w + 3) + ',' + n(mid) +
        ' ' + n(x + w + 5) + ',' + n(ly2) + ' ' + n(x + w + 6) + ',' + n(ly2) +
        '" style="fill:none;stroke:#000;stroke-width:0.2"/>');
      o.push(txt(x + w + 7, ly2 + 1, layers[i].name, { size: 2.7 }));
      labY = ly2;
      yy += h;
    }
    return yy;
  }

  function line(x1, y1, x2, y2) {
    return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) +
      '" style="stroke:#000;stroke-width:0.2"/>';
  }

   
  function summaryBody(f, num, opts, stepMm) {
    var t = fitContent(f, SUM_PLAN), o = [];
    stepMm = stepMm || opts.stepMm || 150;
    var vec = wallsBody(f, t);
    o.push(vec || imageTag(f, t, 0.5));
    var axes = vec ? axesBody(f, t, SUM_PLAN) : '';  
    o.push(axes);

    
    var FL = floorLoops(f, stepMm, loopLimit(stepMm));
    FL.forEach(function (Z) {
      Z.loops.forEach(function (lp) {
        if (!lp.sup) return;
        var rr2 = stepMm / 1000 * (f.pxPerM || 100) * t.s * 0.5;
        o.push('<path d="' + pathR(lp.sup, t, rr2) + '" style="fill:none;stroke:' + COL_SUP +
          ';stroke-width:0.28;stroke-linejoin:round;stroke-linecap:round"/>');
        o.push('<path d="' + pathD([lp.sup[lp.sup.length - 1], lp.ret[0]], t) + '" style="fill:none;stroke:' + COL_RET +
          ';stroke-width:0.28;stroke-linecap:round"/>');
        o.push('<path d="' + pathR(lp.ret, t, rr2) + '" style="fill:none;stroke:' + COL_RET +
          ';stroke-width:0.28;stroke-linejoin:round;stroke-linecap:round"/>');
      });
    });
    var sumLoops = [];
    FL.forEach(function (Z) { Z.loops.forEach(function (l) { sumLoops.push(l); }); });
    var SLP = leadPairs(f, sumLoops, f.pxPerM || 100);
    if (SLP.length) {
      SLP.forEach(function (pr) {
        [[pr.sup, V_SUP], [pr.ret, V_RET]].forEach(function (q) {
          o.push('<path d="' + pathR(q[0], t, 0.035 * (f.pxPerM || 100) * t.s * 0.9) + '" style="fill:none;stroke:' + q[1] +
            ';stroke-width:0.28;stroke-linejoin:round;stroke-linecap:round"/>');
        });
      });
    } else drawBundle(o, FL.bundle, t, f, 0.7);
    if (f.coll) collectorMark(f.coll, t, f, o, true);   

    
    (f.rads || []).forEach(function (r) {
      var wl = r.w * t.s, hl = Math.max(0.9, 0.14 * (f.pxPerM || 100) * t.s);
      o.push('<g transform="translate(' + n(t.X(r.x)) + ',' + n(t.Y(r.y)) + ') rotate(' + (r.ang || 0) + ')">' +
        '<rect x="' + n(-wl / 2) + '" y="' + n(-hl / 2) + '" width="' + n(wl) + '" height="' + n(hl) +
        '" style="fill:rgba(210,34,34,0.35);stroke:#d22222;stroke-width:0.3"/></g>');
    });

    
    (f.wlines || []).forEach(function (w) {
      if (w.pts && w.pts.length > 1)
        o.push('<path d="' + pathD(w.pts, t) + '" style="fill:none;stroke:' + COL_CW +
          ';stroke-width:0.28;stroke-dasharray:2,1"/>');
    });
    (f.slines || []).forEach(function (s) {
      if (s.pts && s.pts.length > 1)
        o.push('<path d="' + pathD(s.pts, t) + '" style="fill:none;stroke:' + COL_SEW +
          ';stroke-width:0.35"/>');
    });
    (f.fixtures || []).forEach(function (q) {
      fixtureMark(q, t, f, o, q.t === 'riser' ? '#7a5c00' : COL_CW);
    });

    
    var rooms = (opts.rooms || []).filter(function (r) { return (r.floor || 1) === num; });
    var byName = {};
    rooms.forEach(function (r) { byName[String(r.name || '').trim().toLowerCase()] = r; });
    var used = {};
    
    
    
    
    
    var lp = labelPlacer(), ppmS = (f.pxPerM || 100) * t.s;
    var cw = 0, cX = 0, cY = 0;
    if (f.coll) {
      cw = Math.max(3.5, 0.55 * ppmS); cX = t.X(f.coll.x); cY = t.Y(f.coll.y);
      if (collAngle(f, 'tp') % 180 === 90) lp.add([cX - cw * 0.18 - 1.2, cY - cw / 2, cX + cw * 0.18 + 1.2, cY + cw / 2]);
      else lp.add([cX - cw / 2, cY - cw * 0.18 - 1.2, cX + cw / 2, cY + cw * 0.18]);
    }
    (f.fixtures || []).forEach(function (q) { lp.add(fixtureBox(q, t, ppmS, 2)); });
    
    var toImg = function (X, Y) { return [(X - t.ox) / t.s, (Y - t.oy) / t.s]; };
    (f.zones || []).forEach(function (z) {
      var key = String(z.name || '').trim().toLowerCase();
      var r = byName[key];
      if (!r || used[key]) return;
      used[key] = 1;
      var c = centroid(z.pts), X0 = t.X(c[0]), Y0 = t.Y(c[1]);
      var w2 = Math.max(16, textW(r.name, 3.0) + 2), h2 = 14.4, offs = [];
      for (var ddx = -16; ddx <= 16; ddx += 2) for (var ddy = -12; ddy <= 12; ddy += 1.5) offs.push([ddx, ddy]);
      offs.sort(function (a2, b2) { return Math.hypot(a2[0], a2[1]) - Math.hypot(b2[0], b2[1]); });
      var cands = offs.map(function (d) {
        var X = X0 + d[0], Y = Y0 + d[1], bx = [X - w2 / 2, Y - h2 / 2, X + w2 / 2, Y + h2 / 2]; bx.p = [X, Y];
        var out = [[bx[0], bx[1]], [bx[2], bx[1]], [bx[0], bx[3]], [bx[2], bx[3]]]
          .filter(function (p) { return !pip(toImg(p[0], p[1]), z.pts); }).length;
        bx.pen = out * 400;
        return bx;
      });
      var bp = lp.place(cands);
      plainTag(o, bp.p[0], bp.p[1], r, r.id, { area1: true });
    });
    if (f.coll) {
      var cLab = 'Коллектор ТП', cLw = textW(cLab, 2.8), ch = cw * 0.36;
      
      var vertC = collAngle(f, 'tp') % 180 === 90, eh = vertC ? cw : ch, ew = vertC ? ch : cw;
      var cb = lp.place([[0, eh / 2 + 3.1], [0, -eh / 2 - 2.6], [ew / 2 + 1.5 + cLw / 2, 1], [-ew / 2 - 1.5 - cLw / 2, 1],
        [0, eh / 2 + 6.6], [0, -eh / 2 - 6]].map(function (d) {
        var bx = [cX + d[0] - cLw / 2, cY + d[1] - 2.4, cX + d[0] + cLw / 2, cY + d[1] + 0.4]; bx.p = [cX + d[0], cY + d[1]];
        return bx;
      }));
      o.push(txt(cb.p[0], cb.p[1], cLab, { size: 2.8, anchor: 'middle', fill: '#b35900' }));
    }

    
    var totA = 0, totQ = 0;
    var body = rooms.map(function (r) {
      totA += r.area; totQ += r.q;
      return [r.id, r.name, r.area.toFixed(2) + ' м²', Math.round(r.q) + ' Вт'];
    });
    if (body.length) body.push(['', '', totA.toFixed(2) + ' м²', Math.round(totQ) + ' Вт']);
    explTable(o, SUM_TBL, 24, [10, 40, 24, 30], ['№', 'Наименование', 'Площадь', 'Теплопотери'], body,
      'Экспликация помещений ' + num + ' этажа');

    
    
    
    
    var cy = axes ? SUM_PLAN.y1 + 36 : 216;
    if (opts.floorLayers && opts.floorLayers.length)
      pieBlock(o, 108, cy, 44, 'Состав пола ' + num + ' этажа', opts.floorLayers);
    if (opts.wallLayers && opts.wallLayers.length)
      pieBlock(o, 196, cy, 44, 'Состав наружной стены', opts.wallLayers.map(function (L) {
        return { name: L.name, thick: L.thick, hatch: /утепл|вата|пенопл|эппс|xps/i.test(L.name) };
      }));

    
    var ly = 216;
    o.push(txt(SUM_TBL, ly - 1.6, 'Условные обозначения', { size: 3.3 }));
    var legRows = [];
    if (SLP.length || (FL.bundle || []).length || FL.some(function (Z) { return Z.loops.length; })) {
      legRows.push(['Тёплый пол — подача', COL_SUP], ['Тёплый пол — обратка', COL_RET]);
      if (SLP.length) legRows.push(['Подводки к контурам тёплого пола', V_SUP]);
    }
    if ((f.rads || []).length) legRows.push(['Радиаторы', '#d22222']);
    if ((f.wlines || []).length) legRows.push(['Водоснабжение В1/Т3', COL_CW]);
    if ((f.slines || []).length) legRows.push(['Канализация К1', COL_SEW]);
    legRows.forEach(function (r, i) {
      var yy = ly + 3.4 + i * 4.4;
      o.push('<line x1="' + n(SUM_TBL) + '" y1="' + n(yy) + '" x2="' + n(SUM_TBL + 8) + '" y2="' + n(yy) +
        '" style="stroke:' + r[1] + ';stroke-width:0.6"/>');
      o.push(txt(SUM_TBL + 10, yy + 1, r[0], { size: 2.9 }));
    });
    var scale = f.pxPerM ? Math.round(1000 / (f.pxPerM * t.s)) : 0;
    if (scale) o.push(txt(108, axes ? 271 : 208, 'Масштаб печати ~1:' + scale + ' (лист А3)', { size: 3.0 }));
    o.push(txt(228, 273.8, 'Сети нанесены автоматически по смете и разметке планов heatcalc.ru.', { size: 3.0 }));
    return o.join('');
  }


  
  
  
  
  
  
  var RADP = { x0: 76, y0: 32, x1: 296, y1: 212 };
  function radPlanBody(f, num, opts) {
    opts = opts || {};
    var stepMm = opts.stepMm || 150, ppm = f.pxPerM || 100;
    var t = fitContent(f, RADP), o = [], ppmS = ppm * t.s;
    var vec = wallsBody(f, t);
    o.push(vec || imageTag(f, t, 0.5));
    var axes = vec ? axesBody(f, t, RADP) : '';
    o.push(axes);
    var RR = null;
    try { RR = radRoutes(f, stepMm, !!opts.tee, opts.connMap || null, opts.radShare || null); } catch (e) { RR = null; }
    var rooms = (opts.rooms || []).filter(function (r) { return (r.floor || 1) === num; });
    var lp = labelPlacer();

    
    var rg = 0.032 * ppm, collBody = 0;
    if (RR && RR.items.length) {
      if (!RR.tee && RR.items.every(function (it) { return it.full; })) {
        
        
        var shGroups = {};
        RR.items.forEach(function (it) { if (it.share) (shGroups[it.share] = shGroups[it.share] || []).push(it); });
        var lanes = [], laneOf = [];
        RR.items.forEach(function (it) {
          if (it.share) {
            if (it.shareFirst) { lanes.push({ item: it, group: it.share }); }
          } else lanes.push({ item: it });
        });
        var half = (lanes.length * LANE_PITCH * rg) / 2 + 0.12 * ppm;
        var rl = laneLines(lanes.map(function (ln) {
          var it = ln.item;
          return ln.group
            ? { pts: collectorFan(it.sharedPts, RR.C, RR.C.ang || 0, 0.28 * ppm, half), target: it.node }
            : { pts: collectorFan(it.full, RR.C, RR.C.ang || 0, 0.28 * ppm, half), target: it.p };
        }), rg);
        collBody = lanes.length * LANE_PITCH * rg + 0.16 * ppm;
        var drawPair = function (pair, wd) {
          [[pair[0], V_RSUP], [pair[1], V_RRET]].forEach(function (pr) {
            o.push('<path d="' + pathR(pr[0], t, rg * t.s * 0.9) + '" style="fill:none;stroke:' + pr[1] +
              ';stroke-width:' + wd + ';stroke-linejoin:round;stroke-linecap:round"/>');
          });
        };
        
        var midOf = function (P) {
          var tot = 0, i2;
          for (i2 = 1; i2 < P.length; i2++) tot += Math.hypot(P[i2][0] - P[i2 - 1][0], P[i2][1] - P[i2 - 1][1]);
          var acc = 0, half2 = tot / 2;
          for (i2 = 1; i2 < P.length; i2++) {
            var sl = Math.hypot(P[i2][0] - P[i2 - 1][0], P[i2][1] - P[i2 - 1][1]);
            if (acc + sl >= half2 && sl > 0) { var u = (half2 - acc) / sl; return [P[i2 - 1][0] + (P[i2][0] - P[i2 - 1][0]) * u, P[i2 - 1][1] + (P[i2][1] - P[i2 - 1][1]) * u]; }
            acc += sl;
          }
          return P[0];
        };
        lanes.forEach(function (ln, li) {
          drawPair(rl[li], ln.group ? 0.5 : 0.32);
          if (ln.group) {
            
            var mem = shGroups[ln.group];
            var rs = laneLines(mem.map(function (it) { return { pts: it.stubPts, target: it.p }; }), rg);
            mem.forEach(function (it, mi) {
              drawPair(rs[mi], 0.32);
              
              [[rl[li][0], rs[mi][0], V_RSUP], [rl[li][1], rs[mi][1], V_RRET]].forEach(function (cn) {
                var a2 = cn[0][cn[0].length - 1], b2 = cn[1][0];
                if (Math.hypot(a2[0] - b2[0], a2[1] - b2[1]) > 0.05)
                  o.push('<path d="' + pathR(orthoPath([a2, b2]), t, rg * t.s * 0.9) + '" style="fill:none;stroke:' + cn[2] +
                    ';stroke-width:0.32;stroke-linejoin:round;stroke-linecap:round"/>');
              });
            });
            var dTxt = opts.radShareD && opts.radShareD[ln.group] ? 'Ø' + opts.radShareD[ln.group] : '';
            if (dTxt) {
              var mp = midOf(rl[li][0]);
              o.push(haloTxt(t.X(mp[0]), t.Y(mp[1]) - 1.2, dTxt, { size: 2.6, anchor: 'middle', fill: '#a61b1b' }));
            }
          }
        });
      } else drawBundle(o, RR.segs, t, f, 0.7);
    }

    
    var byI = {};
    if (RR) RR.items.forEach(function (it) { byI[it.i] = it; });
    var radRows = [];
    (f.rads || []).forEach(function (r, i) {
      var a = (r.ang || 0) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
      var wl = r.w * t.s, hl = Math.max(1.2, 0.13 * ppmS), X = t.X(r.x), Y = t.Y(r.y);
      var g = '<g transform="translate(' + n(X) + ',' + n(Y) + ') rotate(' + (r.ang || 0) + ')">' +
        '<rect x="' + n(-wl / 2) + '" y="' + n(-hl / 2) + '" width="' + n(wl) + '" height="' + n(hl) +
        '" style="fill:#fff;stroke:#a61b1b;stroke-width:0.4"/>';
      var ns = Math.max(3, Math.round(wl / 1.6));
      for (var s2 = 1; s2 < ns; s2++) {
        var xs = -wl / 2 + wl * s2 / ns;
        g += '<line x1="' + n(xs) + '" y1="' + n(-hl / 2) + '" x2="' + n(xs) + '" y2="' + n(hl / 2) + '" style="stroke:#a61b1b;stroke-width:0.22"/>';
      }
      o.push(g + '</g>');
      var it = byI[i], side = it ? (Math.sign((t.X(it.p[0]) - X) * nx + (t.Y(it.p[1]) - Y) * ny) || 1) : 1;
      var tx = X + nx * side * (hl / 2 + 2.6), ty = Y + ny * side * (hl / 2 + 2.6);
      o.push(haloTxt(tx, ty + 1.0, 'Р' + (i + 1), { size: 3.0, anchor: 'middle', fill: '#a61b1b' }));
      var half2 = Math.max(wl, hl) / 2 + 1.2;
      lp.add([X - half2, Y - half2, X + half2, Y + half2]);
      lp.add([tx - 2.4, ty - 2.2, tx + 2.4, ty + 1.4]);
      var z0 = zoneOfPoint(f, [r.x, r.y]);
      var rm0 = z0 ? rooms.filter(function (q) { return String(q.name || '').trim().toLowerCase() === String(z0.name || '').trim().toLowerCase(); })[0] : null;
      var rmKey = String(rm0 ? rm0.name : (z0 && z0.name) || '').trim().toLowerCase();
      radRows.push({ no: i + 1, room: rm0 ? rm0.name : (z0 && z0.name) || '', w: (r.w || 0) / ppm, L: it ? it.L : null,
        dia: (opts.radDia && opts.radDia[rmKey]) || 'Ø16' });
    });

    
    if (RR && RR.C && collBody) {
      var cx = t.X(RR.C.x), cy = t.Y(RR.C.y), bw = Math.max(5, collBody * t.s), bh = 1.7;
      o.push('<g transform="rotate(' + (RR.C.ang || 0) + ' ' + n(cx) + ' ' + n(cy) + ')">' +
        '<rect x="' + n(cx - bw / 2) + '" y="' + n(cy - bh / 2) + '" width="' + n(bw) + '" height="' + bh +
        '" rx="0.4" style="fill:#fff;stroke:#a61b1b;stroke-width:0.5"/></g>');
      lp.add([cx - bw / 2 - 1, cy - bw / 2 - 1, cx + bw / 2 + 1, cy + bw / 2 + 1]);
    }

    
    var byName = {}, idxOf = {};
    rooms.forEach(function (r, ri) { var k = String(r.name || '').trim().toLowerCase(); if (!(k in byName)) { byName[k] = r; idxOf[k] = ri; } });
    var used = {};
    var toImg = function (X, Y) { return [(X - t.ox) / t.s, (Y - t.oy) / t.s]; };
    (f.zones || []).forEach(function (z) {
      var key = String(z.name || '').trim().toLowerCase(), r = byName[key];
      if (!r || used[key] || z.type === 'cold') return;
      used[key] = 1;
      var c = centroid(z.pts), X0 = t.X(c[0]), Y0 = t.Y(c[1]);
      var w = Math.max(17, textW(r.name, 3.0) + 2), h = 13.6, offs = [];
      for (var dx = -18; dx <= 18; dx += 2) for (var dy = -14; dy <= 14; dy += 1.5) offs.push([dx, dy]);
      offs.sort(function (a2, b2) { return Math.hypot(a2[0], a2[1]) - Math.hypot(b2[0], b2[1]); });
      var cands = offs.map(function (d) {
        var X = X0 + d[0], Y = Y0 + d[1], bx = [X - w / 2, Y - h / 2, X + w / 2, Y + h / 2]; bx.p = [X, Y];
        var out = [[bx[0], bx[1]], [bx[2], bx[1]], [bx[0], bx[3]], [bx[2], bx[3]]]
          .filter(function (p) { return !pip(toImg(p[0], p[1]), z.pts); }).length;
        bx.pen = out * 400;
        return bx;
      });
      var bp = lp.place(cands);
      plainTag(o, bp.p[0], bp.p[1], r, r.id);
    });
    if (RR && RR.C && collBody) {
      var nOuts = RR.outs || RR.items.length;
      var cLab = 'Коллектор отопления на ' + nOuts + ' ' + outWord(nOuts) +
        (opts.radTrunkTxt ? ', ' + opts.radTrunkTxt : '');
      var cwl = textW(cLab, 3.0), ccx = t.X(RR.C.x), ccy = t.Y(RR.C.y);
      var cp = lp.place([[0, 10], [0, -10], [0, 15], [0, -15], [cwl / 2 + 8, 0], [-cwl / 2 - 8, 0]].map(function (d) {
        var bx = [ccx + d[0] - cwl / 2, ccy + d[1] - 2.6, ccx + d[0] + cwl / 2, ccy + d[1] + 1]; bx.p = [ccx + d[0], ccy + d[1]]; return bx;
      }));
      o.push(haloTxt(cp.p[0], cp.p[1], cLab, { size: 3.0, anchor: 'middle', fill: '#a61b1b' }));
    }

    
    var EX = SUM_TBL, EY = 24, EW = [10, 40, 24, 30];
    var sumA = 0, sumQ = 0;
    rooms.forEach(function (r) { sumA += +r.area || 0; sumQ += +r.q || 0; });
    var rowsE = rooms.map(function (r) { return [r.id, r.name, (+r.area).toFixed(2) + ' м²', Math.round(r.q) + ' Вт']; });
    if (rowsE.length) rowsE.push(['', '', sumA.toFixed(2) + ' м²', Math.round(sumQ) + ' Вт']);
    var yEnd = explTable(o, EX, EY, EW, ['№', 'Наименование', 'Площадь', 'Теплопотери'], rowsE, 'Экспликация помещений ' + num + ' этажа');
    if (radRows.length) {
      var rowsR = radRows.map(function (q) {
        return ['Р' + q.no, q.room, q.w ? q.w.toFixed(1).replace('.', ',') + ' м' : '—', q.L ? q.L.toFixed(1).replace('.', ',') + ' м, ' + q.dia : '—'];
      });
      explTable(o, EX, yEnd + 8, EW, ['№', 'Помещение', 'Длина прибора', 'Труба Т1+Т2, Ø'], rowsR, 'Приборы отопления');
    }

    var notes = [
      'Трубопроводы радиаторного отопления — по спецификации;',
      'Подводящие участки трубопроводов проложить в теплоизоляции;',
      'Стыки теплоизоляции проклеить лентой армированной;',
      'Радиаторы расположить по центру оконных проёмов, длина радиатора не меньше 75 % от светового проёма;',
      'Схема разводки — ' + (RR && RR.tee ? 'тройниковая (одна магистраль через приборы)' : 'лучевая от коллектора') + ';',
      opts.radShareNote ? 'В комнатах с несколькими приборами — один общий луч до комнаты (диаметр подписан на трубе) и отводы Ø16 к приборам;' : null,
      'Размеры, нанесённые синим цветом, уточнить при монтаже;',
      'Трассы построены автоматически по разметке плана — уточнить при монтаже.'
    ].filter(Boolean);
    var Ny = 252;
    o.push(txt(24, Ny, 'Общие условия по системе радиаторного отопления:', { size: 3.2 }));
    notes.forEach(function (s3, i) { o.push(txt(24, Ny + 3.9 * (i + 1), (i + 1) + '. ' + s3, { size: 2.7 })); });
    var leg = [['Т1 — подающий трубопровод отопления', V_RSUP], ['Т2 — обратный трубопровод отопления', V_RRET]];
    var Lx = 300, Ly = 274 - 4.2 * leg.length;
    o.push(txt(Lx, Ly - 2, 'Условные обозначения систем трубопроводов:', { size: 3.0 }));
    leg.forEach(function (r, i) {
      var yy = Ly + 2 + i * 4.2;
      o.push('<line x1="' + Lx + '" y1="' + n(yy) + '" x2="' + (Lx + 9) + '" y2="' + n(yy) + '" style="stroke:' + r[1] + ';stroke-width:0.6"/>');
      o.push(txt(Lx + 11, yy + 1, r[0], { size: 2.6 }));
    });
    var scale = f.pxPerM ? Math.round(1000 / (f.pxPerM * t.s)) : 0;
    if (scale) o.push(txt(24, 244.5, 'Масштаб печати ~1:' + scale + ' (лист А3)', { size: 2.7 }));
    return o.join('');
  }


   
  function boilerRoom(plans) {
    if (!plans || !plans.floors) return null;
    for (var i = 0; i < plans.floors.length; i++) {
      var f = plans.floors[i];
      if (!f.pxPerM) continue;
      for (var j = 0; j < (f.zones || []).length; j++) {
        var z = f.zones[j];
        if (z.type !== 'boiler') continue;
        var bb = bbox(z.pts);
        return {
          w: Math.round((bb[2] - bb[0]) / f.pxPerM * 1000),
          d: Math.round((bb[3] - bb[1]) / f.pxPerM * 1000)
        };
      }
    }
    return null;
  }

   
 
 
 
 
 
 
 
  function sheets(plans, opts) {
    opts = opts || {};
    var out = [], num = opts.sheetStart || 1;
    var fmt = opts.num || function (n) { return String(n); };
    var want = function (k) { return !opts.only || opts.only.indexOf(k) >= 0; };
    if (!plans || !plans.floors) return out;
    
    
    var tpFl = plans.floors.map(function (fl) { return (fl.zones || []).some(function (z) { return z.type === 'tp'; }); });
    var tpOut = plans.floors.map(function (fl, k) {
      try { return tpFl[k] && fl.pxPerM ? loopRows(fl, (opts.steps && opts.steps[k]) || opts.stepMm || 150, opts.rooms).length : 0; }
      catch (e) { return 0; }
    });
    var tpExtra = function (i) {
      var f = plans.floors[i], ex = {}, j;
      if (!tpFl[i]) return ex;
      if (f.coll) {
        var tot = tpOut[i], ups = [];
        for (j = i + 1; j < plans.floors.length && tpFl[j] && !plans.floors[j].coll; j++) { tot += tpOut[j]; ups.push(j + 1); }
        ex.collOutputs = tot; ex.tpAbove = ups;
      } else {
        for (j = i - 1; j >= 0; j--) if (plans.floors[j].coll) {
          if (plans.floors[j].w === f.w && plans.floors[j].h === f.h)
            ex.tpBelow = { floor: j + 1, x: plans.floors[j].coll.x, y: plans.floors[j].coll.y };
          break;
        }
      }
      return ex;
    };
    plans.floors.forEach(function (f, i) {
      if (!f.img || !f.pxPerM) return;

      
      if (opts.floor && opts.floor !== i + 1) return;
      
      var st = (opts.steps && opts.steps[i]) || opts.stepMm || 150;
      
      
      if (want('summary') && (opts.rooms || []).some(function (r) { return (r.floor || 1) === i + 1; })) {
        var t0 = 'Этаж ' + String(i + 1).padStart(2, '0') + '. Сводный план сетей';
        out.push({
          kind: 'summary', title: t0,
          svg: window.projectSheets.sheet({
            code: opts.code, sheet: fmt(num++),
            body: title(t0) + summaryBody(f, i + 1, opts, st)
          })
        });
      }
      if (want('floor')) {
        var tt = 'Этаж ' + String(i + 1).padStart(2, '0') + '. План отопления';
        out.push({
          kind: 'floor', title: tt,
          svg: window.projectSheets.sheet({
            code: opts.code, sheet: fmt(num++),
            body: title(tt) + radPlanBody(f, i + 1, (function () {
              var o2 = {}, k;
              for (k in opts) o2[k] = opts[k];
              o2.stepMm = st;
              return o2;
            })())
          })
        });
      }
      if (want('tp') && (f.zones || []).some(function (z) { return z.type === 'tp'; })) {
        var t2 = 'Этаж ' + String(i + 1).padStart(2, '0') + '. План напольного отопления';
        out.push({
          kind: 'tp', title: t2,
          svg: window.projectSheets.sheet({
            code: opts.code, sheet: fmt(num++),
            body: title(t2) + tpBody(f, i + 1, st, opts.rooms, (function () {
              var o2 = {}, k, ex = tpExtra(i);
              for (k in opts) o2[k] = opts[k];
              for (k in ex) o2[k] = ex[k];
              return o2;
            })())
          })
        });
      }
    });
    return out;
  }

   
 
 
 
 
 
 
 
  
  
  var COL_RAD = '#c62828', COL_RAD_BUNDLE = '#9b2c2c';

   
 
 
 
 
 
 
 
 
 
 
 
 
  var LANE_PITCH = 2.0;
  function laneLines(routes, gap) {
    var pitch = LANE_PITCH * gap;                              
    var key = function (p) { return Math.round(p[0] * 2) / 2 + ',' + Math.round(p[1] * 2) / 2; };
    var R = routes.map(function (r) {
      var out = [];
      orthoPath(r.pts).forEach(function (p) { if (!out.length || key(out[out.length - 1]) !== key(p)) out.push(p); });
      return out;
    });
    var root = { p: R[0] && R[0][0], map: {}, kids: [], ends: [] }, nodesOf = [];
    R.forEach(function (pts, ri) {
      var node = root, list = [root];
      for (var i = 1; i < pts.length; i++) {
        var k = key(pts[i]), ch = node.map[k];
        if (!ch) { ch = { p: pts[i], map: {}, kids: [], ends: [], parent: node }; node.map[k] = ch; node.kids.push(ch); }
        node = ch; list.push(node);
      }
      node.ends.push(ri); nodesOf.push(list);
    });
    var rank = 0, leafRank = [];
    var dirOf = function (a, b) { var dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
    var dfs = function (node, din) {
      node.lo = rank;
      var key2 = function (d) { return din ? -(din[0] * d[1] - din[1] * d[0]) + (din[0] * d[0] + din[1] * d[1] < -0.5 ? 2 : 0) : Math.atan2(d[1], d[0]); };
      var items = node.kids.map(function (c) { var d = dirOf(node, c); return { c: c, d: d, k: key2(d) }; });
      
      
      
      node.ends.forEach(function (ri) {
        var tg = routes[ri].target, d = null;
        if (tg && node.kids.length) {
          var dx = tg[0] - node.p[0], dy = tg[1] - node.p[1], L = Math.hypot(dx, dy);
          if (L > 1e-6) d = [dx / L, dy / L];
        }
        items.push({ ri: ri, k: d ? key2(d) : -1e9 });
      });
      items.sort(function (a, b) { return a.k - b.k; });
      items.forEach(function (o) { if (o.c) dfs(o.c, o.d); else leafRank[o.ri] = rank++; });
      node.hi = rank - 1;
    };
    dfs(root, null);
    var mm = function (v) { return Math.round(v * 10) / 10; };
    var assemble = function (P, offs) {
      var out = [], prev = null;
      for (var e = 1; e < P.length; e++) {
        var a = P[e - 1], b = P[e], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
        if (L < 1e-6) continue;
        var ux = dx / L, uy = dy / L, nx = uy, ny = -ux, o = offs[e];
        var A = [a[0] + nx * o, a[1] + ny * o], B = [b[0] + nx * o, b[1] + ny * o];
        if (!prev) out.push(A);
        else {
          var dot = prev.ux * ux + prev.uy * uy;
          if (Math.abs(dot) < 0.5) {                          
            out.pop();
            out.push(Math.abs(prev.ux) > 0.5 ? [A[0], prev.A[1]] : [prev.A[0], A[1]]);
          } else if (dot < 0 || Math.abs(prev.o - o) > 1e-6) out.push(A);   
          else out.pop();                                      
        }
        out.push(B);
        prev = { ux: ux, uy: uy, o: o, A: A };
      }
      
      var res = [];
      out.forEach(function (p, i) {
        var q = res[res.length - 1], q2 = res[res.length - 2];
        if (q && q2 && Math.abs((q[0] - q2[0]) * (p[1] - q[1]) - (q[1] - q2[1]) * (p[0] - q[0])) < 1e-6) res.pop();
        if (!res.length || Math.abs(res[res.length - 1][0] - p[0]) > 1e-6 || Math.abs(res[res.length - 1][1] - p[1]) > 1e-6) res.push([mm(p[0]), mm(p[1])]);
      });
      return res;
    };
    return R.map(function (P, ri) {
      var nodes = nodesOf[ri], offL = [0], offR = [0];
      for (var e = 1; e < P.length; e++) {
        var nd = nodes[e], idx = leafRank[ri] - nd.lo, cnt = nd.hi - nd.lo + 1;
        var o = (idx - (cnt - 1) / 2) * pitch;
        offL.push(o + gap / 2); offR.push(o - gap / 2);
      }
      var pair = [assemble(P, offL), assemble(P, offR)];
      pair.off0 = offL.length > 1 ? offL[1] - gap / 2 : 0;       
      return pair;
    });
  }

   
 
 
 
 
 
  function collectorFan(pts, C, ang, stub, half) {
    var a = ang * Math.PI / 180, d = [Math.sin(a), -Math.cos(a)], e = [-d[1], d[0]];
    var T = [C.x + d[0] * stub, C.y + d[1] * stub], j = -1, i;
    for (i = 1; i < pts.length; i++) {
      if ((pts[i][0] - C.x) * d[0] + (pts[i][1] - C.y) * d[1] >= stub - 0.01) { j = i; break; }
    }
    if (j < 0) {
      
      
      
      if (!half) return pts;
      var k = -1;
      for (i = 1; i < pts.length; i++) if (Math.abs((pts[i][0] - C.x) * e[0] + (pts[i][1] - C.y) * e[1]) >= half) { k = i; break; }
      if (k < 0) return pts;
      var sg = ((pts[k][0] - C.x) * e[0] + (pts[k][1] - C.y) * e[1]) > 0 ? 1 : -1;
      var T2 = [T[0] + e[0] * sg * half, T[1] + e[1] * sg * half];
      var o2 = [[C.x, C.y], T, T2];
      orthoPath([T2, pts[k]]).slice(1).forEach(function (q) { o2.push(q); });
      for (i = k + 1; i < pts.length; i++) o2.push(pts[i]);
      return o2;
    }
    var out = [[C.x, C.y], T];
    orthoPath([T, pts[j]]).slice(1).forEach(function (q) { out.push(q); });
    for (i = j + 1; i < pts.length; i++) out.push(pts[i]);
    return out;
  }

  
  
  
  
  var V_SUP = '#e0484a', V_RET = '#5560d8';
  
  var V_RSUP = '#a61b1b', V_RRET = '#26359f';
   
 
   
 
 
 
 
  function despur(P) {
    var out = P.slice(), i = 1;
    while (i < out.length - 1) {
      var a = out[i - 1], b = out[i], c = out[i + 1];
      var d1x = b[0] - a[0], d1y = b[1] - a[1], d2x = c[0] - b[0], d2y = c[1] - b[1];
      var cr = d1x * d2y - d1y * d2x, dot = d1x * d2x + d1y * d2y;
      if (Math.abs(cr) < 1e-6 * (Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y) + 1e-9) * 1e3 && dot < 0) {
        out.splice(i, 1); i = Math.max(1, i - 1);
      } else i++;
    }
    return out;
  }
  function roundedD(pts, r) {
    var mm = function (v) { return Math.round(v * 10) / 10; };
    if (!pts || pts.length < 2) return '';
    var d = 'M' + mm(pts[0][0]) + ' ' + mm(pts[0][1]);
    for (var i = 1; i < pts.length - 1; i++) {
      var a = pts[i - 1], b = pts[i], c = pts[i + 1];
      var la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (la < 1e-6 || lc < 1e-6) continue;
      var cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      var rr = Math.min(typeof r === 'function' ? r(a, b, c) : r, la / 2, lc / 2);
      if (Math.abs(cross) < 1e-6 * la * lc || rr < 0.5) { d += 'L' + mm(b[0]) + ' ' + mm(b[1]); continue; }
      d += 'L' + mm(b[0] + (a[0] - b[0]) / la * rr) + ' ' + mm(b[1] + (a[1] - b[1]) / la * rr) +
        'Q' + mm(b[0]) + ' ' + mm(b[1]) + ' ' + mm(b[0] + (c[0] - b[0]) / lc * rr) + ' ' + mm(b[1] + (c[1] - b[1]) / lc * rr);
    }
    var z = pts[pts.length - 1];
    return d + 'L' + mm(z[0]) + ' ' + mm(z[1]);
  }

   
  function haloTxt(x, y, s, o) {
    o = o || {};
    var fill = o.fill || '#000';
    var a = txt(x, y, s, { size: o.size, anchor: o.anchor });
    return a.replace('<text', '<text style="fill:' + fill + ';stroke:#fff;stroke-width:0.9;paint-order:stroke;stroke-linejoin:round"');
  }

   
 
 
 
 
  function plainTag(o, X, Y, r, idText, opts) {
    opts = opts || {};
    var f1 = opts.f1 || 2.4, f2 = opts.f2 || 3.0, step = opts.step || 3.3;
    var lines = ['(' + idText + ')', r.name];
    if (r.q > 0) lines.push(Math.round(r.q) + ' Вт');
    lines.push((opts.area1 ? (+r.area || 0).toFixed(1) : Math.round(+r.area || 0)) + ' м²');
    var w = Math.max(14, textW(r.name, f2) + 2), h = step * lines.length + 0.4;
    lines.forEach(function (s2, i) {
      o.push(haloTxt(X, Y - h / 2 + 2.4 + i * step, s2, { size: i === 0 ? f1 : f2, anchor: 'middle' }));
    });
    o.push('<line x1="' + n(X - w / 2) + '" y1="' + n(Y - h / 2 + 2.4 + step * 1 + 1.3) + '" x2="' + n(X + w / 2) +
      '" y2="' + n(Y - h / 2 + 2.4 + step * 1 + 1.3) + '" style="stroke:#000;stroke-width:0.16"/>');
    return [w, h];
  }

   
  function explTable(o, x0, y0, widths, head, rowsT, ttl, opts) {
    opts = opts || {};
    var rh = opts.rh || 5.6, fs = opts.size || 3.0, Wt = widths.reduce(function (a, b) { return a + b; }, 0);
    var all = [head].concat(rowsT), top = y0 + rh;
    o.push('<rect x="' + n(x0) + '" y="' + n(y0) + '" width="' + n(Wt) + '" height="' + n(rh * (all.length + 1)) +
      '" style="fill:none;stroke:#000;stroke-width:0.35"/>');
    o.push(txt(x0 + Wt / 2, y0 + rh * 0.72, ttl, { size: fs + 0.4, anchor: 'middle' }));
    all.forEach(function (rw, ri) {
      var y = top + ri * rh, x = x0;
      o.push('<line x1="' + n(x0) + '" y1="' + n(y) + '" x2="' + n(x0 + Wt) + '" y2="' + n(y) + '" style="stroke:#000;stroke-width:' + (ri === 0 ? 0.3 : 0.15) + '"/>');
      rw.forEach(function (cell, ci) {
        var s3 = String(cell == null ? '' : cell);
        if (ci === 1 && s3.length > 24) s3 = s3.slice(0, 23) + '…';
        o.push(txt(x + widths[ci] / 2, y + rh * 0.7, s3, { size: ri === 0 ? fs - 0.1 : fs, anchor: 'middle' }));
        if (ci) o.push('<line x1="' + n(x) + '" y1="' + n(y) + '" x2="' + n(x) + '" y2="' + n(y + rh) + '" style="stroke:#000;stroke-width:' + (ri === 0 ? 0.3 : 0.12) + '"/>');
        x += widths[ci];
      });
    });
    return top + all.length * rh;
  }

   
 
 
 
 
  function leadPairs(f, loops, ppm, dbg) {
    var rowsL = (loops || []).filter(function (l) { return l && l.sup && l.lead && l.lead.length >= 2; });
    if (!rowsL.length || !f.coll) return [];
    var leadGap = 0.035 * ppm, tpAng0 = collAngle(f, 'tp');
    if (dbg) dbg.tpColl = { x: f.coll.x, y: f.coll.y, ang: tpAng0 };
    var ll = laneLines(rowsL.map(function (l) {
      return {
        pts: collectorFan(l.lead, f.coll, tpAng0, 0.28 * ppm, (rowsL.length * LANE_PITCH * leadGap) / 2 + 0.12 * ppm),
        target: [(l.sup[0][0] + l.ret[l.ret.length - 1][0]) / 2, (l.sup[0][1] + l.ret[l.ret.length - 1][1]) / 2]
      };
    }), leadGap);
    return rowsL.map(function (l, i) {
      var pair = ll[i], sup0 = l.sup[0], ret1 = l.ret[l.ret.length - 1];
      
      var dA = Math.hypot(pair[0][pair[0].length - 1][0] - sup0[0], pair[0][pair[0].length - 1][1] - sup0[1]) +
        Math.hypot(pair[1][pair[1].length - 1][0] - ret1[0], pair[1][pair[1].length - 1][1] - ret1[1]);
      var dB = Math.hypot(pair[1][pair[1].length - 1][0] - sup0[0], pair[1][pair[1].length - 1][1] - sup0[1]) +
        Math.hypot(pair[0][pair[0].length - 1][0] - ret1[0], pair[0][pair[0].length - 1][1] - ret1[1]);
      var supL = dA <= dB ? pair[0] : pair[1], retL = dA <= dB ? pair[1] : pair[0];
      var tie = function (L, T, horizLast) {            
        var e = L[L.length - 1];
        if (Math.abs(e[0] - T[0]) < 0.5 && Math.abs(e[1] - T[1]) < 0.5) return L;
        return L.concat([horizLast ? [T[0], e[1]] : [e[0], T[1]], [T[0], T[1]]]);
      };
      var lastH = Math.abs(supL[supL.length - 1][1] - supL[supL.length - 2][1]) < 0.5;
      return { loop: l, sup: despur(tie(supL, sup0, lastH)), ret: despur(tie(retL, ret1, lastH)) };
    });
  }

  function ufhView(f, stepMm, rooms, opts) {
    opts = opts || {};
    if (!f || !f.pxPerM) return null;
    
    var radOnly = opts.only === 'rad';
    var hasTp = !radOnly && (f.zones || []).some(function (z) { return z.type === 'tp'; });
    var rows = hasTp ? loopRows(f, stepMm, rooms || []) : [];
    var RR = null;
    if (opts.rads && (f.rads || []).length) {
      try { RR = radRoutes(f, stepMm, !!opts.tee, opts.connMap || null, opts.radShare || null); } catch (e) { RR = null; }
    }
    if (!rows.length && !RR) return null;
    var ppm = f.pxPerM, bundle = hasTp ? (floorLoops(f, stepMm, loopLimit(stepMm)).bundle || []) : [];
    var all = [];
    (f.zones || []).forEach(function (z) { (z.pts || []).forEach(function (p) { all.push(p); }); });
    if (f.coll) all.push([f.coll.x, f.coll.y]);
    if (RR) (f.rads || []).forEach(function (r) { all.push([r.x, r.y]); });
    var b = bbox(all), pad = 0.6 * ppm;
    var X0 = b[0] - pad, Y0 = b[1] - pad, W = b[2] - b[0] + 2 * pad, H = b[3] - b[1] + 2 * pad;
    var m = function (v) { return Math.round(v * 10) / 10; };
    var P = function (pts) { return pts.map(function (p) { return m(p[0]) + ',' + m(p[1]); }).join(' '); };
    var lw = 0.035 * ppm, o = [];
    o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + m(X0) + ' ' + m(Y0) + ' ' + m(W) + ' ' + m(H) +
      '" style="display:block;background:#fff" font-family="system-ui,sans-serif">');
    if (f.img) o.push('<image x="0" y="0" width="' + f.w + '" height="' + f.h + '" preserveAspectRatio="none" opacity="' +
      (opts.imgOpacity != null ? opts.imgOpacity : 0.42) + '" href="' + String(f.img).replace(/&/g, '&amp;') + '"/>');
    
    (f.zones || []).forEach(function (z) {
      if (!z.pts || z.pts.length < 3) return;
      var st = z.type === 'tp' && !radOnly ? 'fill:#fff4e6;fill-opacity:0.45;stroke:#e8a45c;stroke-width:' + m(lw * 0.45)
        : z.type === 'cold' ? 'fill:#e9e9e9;stroke:#9a9a9a;stroke-width:' + m(lw * 0.6)
          : 'fill:none;stroke:#8a94a6;stroke-width:' + m(lw * 0.6) + ';stroke-dasharray:' + m(lw * 3) + ',' + m(lw * 2);
      o.push('<polygon points="' + P(z.pts) + '" style="' + st + '"/>');
    });
    
    
    var pipeBundle = function (sg, w0) {
      var n2 = Math.max(2, Math.round(sg.n * 2)), gap = Math.max(lw * 1.6, BUNDLE_DRAW_M * ppm * 1.05);
      var dx = sg.b[0] - sg.a[0], dy = sg.b[1] - sg.a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      if (n2 > 16) {                                   
        o.push('<line x1="' + m(sg.a[0]) + '" y1="' + m(sg.a[1]) + '" x2="' + m(sg.b[0]) + '" y2="' + m(sg.b[1]) +
          '" style="stroke:' + COL_BUNDLE + ';stroke-opacity:0.85;stroke-linecap:butt;stroke-width:' + m(n2 * gap) + '"/>');
        return;
      }
      for (var k = 0; k < n2; k++) {
        var off = (k - (n2 - 1) / 2) * gap;
        o.push('<line x1="' + m(sg.a[0] + nx * off) + '" y1="' + m(sg.a[1] + ny * off) + '" x2="' + m(sg.b[0] + nx * off) +
          '" y2="' + m(sg.b[1] + ny * off) + '" style="stroke:' + (k % 2 ? V_RET : V_SUP) + ';stroke-width:' + m(w0) +
          ';stroke-linecap:butt"/>');
      }
    };
    
    
    var leadRows = rows.filter(function (R) { return R.loop && R.loop.sup && R.loop.lead && R.loop.lead.length >= 2; });
    var leadGap = Math.max(lw * 1.0, 0.028 * ppm);
    var tpBodyW = 0.6 * ppm;
    if (leadRows.length) {
      var lpairs = leadPairs(f, leadRows.map(function (R) { return R.loop; }), ppm, opts.dbg);
      tpBodyW = Math.max(0.6 * ppm, leadRows.length * LANE_PITCH * leadGap + 0.16 * ppm);
      leadRows.forEach(function (R, i) {
        var supL = lpairs[i].sup, retL = lpairs[i].ret;
        if (opts.dbg) (opts.dbg.tp = opts.dbg.tp || []).push({ no: R.no, lines: [supL, retL] });
        o.push('<g data-pl="L' + R.no + '">');
        [[supL, V_SUP], [retL, V_RET]].forEach(function (pr) {
          o.push('<path d="' + roundedD(pr[0], leadGap * 0.9) + '" style="fill:none;stroke:' + pr[1] + ';stroke-width:' + m(lw * 0.5) +
            ';stroke-linejoin:round;stroke-linecap:round"/>');
        });
        o.push('</g>');
      });
    } else bundle.forEach(function (sg) { pipeBundle(sg, lw * 0.5); });
    var badges = [];
    
    
    
    var s0 = Math.max(lw * 2, stepMm / 1000 * ppm);
    var pairR = function (other) {
      return function (a, b, c) {
        var la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
        var iw = [(a[0] - b[0]) / la + (c[0] - b[0]) / lc, (a[1] - b[1]) / la + (c[1] - b[1]) / lc];
        var bd = Infinity, q = null;
        for (var i = 1; i < other.length; i++) {
          var p0 = other[i - 1], p1 = other[i], dx = p1[0] - p0[0], dy = p1[1] - p0[1], L2 = dx * dx + dy * dy || 1;
          var t = Math.max(0, Math.min(1, ((b[0] - p0[0]) * dx + (b[1] - p0[1]) * dy) / L2));
          var qx = p0[0] + dx * t, qy = p0[1] + dy * t, dd = Math.hypot(qx - b[0], qy - b[1]);
          if (dd < bd) { bd = dd; q = [qx, qy]; }
        }
        if (!q) return s0;
        var inner = ((q[0] - b[0]) * iw[0] + (q[1] - b[1]) * iw[1]) < 0;   
        return inner ? 0.55 * s0 : 1.65 * s0;
      };
    };
    rows.forEach(function (R) {
      var lp = R.loop;
      if (!lp || !lp.sup) return;
      
      var bb = bbox(lp.sup.concat(lp.ret || []));
      o.push('<g data-pl="L' + R.no + '"><rect x="' + m(bb[0]) + '" y="' + m(bb[1]) + '" width="' + m(bb[2] - bb[0]) +
        '" height="' + m(bb[3] - bb[1]) + '" style="fill:#000;fill-opacity:0;stroke:none;pointer-events:all"/>');
      [[lp.sup, V_SUP, lp.ret], [lp.ret, V_RET, lp.sup]].forEach(function (pr) {
        o.push('<path d="' + roundedD(pr[0], pairR(pr[2] || [])) + '" style="fill:none;stroke:' + pr[1] + ';stroke-width:' + m(lw * 0.5) +
          ';stroke-linejoin:round;stroke-linecap:round"/>');
      });
      
      
      var sEnd = lp.sup[lp.sup.length - 1], rBeg = (lp.ret || [])[0];
      if (rBeg && Math.hypot(sEnd[0] - rBeg[0], sEnd[1] - rBeg[1]) > 0.5)
        o.push('<path d="M' + m(sEnd[0]) + ' ' + m(sEnd[1]) + 'L' + m(rBeg[0]) + ' ' + m(rBeg[1]) + '" style="fill:none;stroke:' + V_RET +
          ';stroke-width:' + m(lw * 0.5) + ';stroke-linecap:round"/>');
      o.push('</g>');
      badges.push([pointAt(lp.sup, 0.72), R.no]);
    });
    
    
    var radRows = [], radBadges = [], radBodyW = 0.6 * ppm;
    if (RR) {
      if (!RR.tee && RR.items.length && RR.items.every(function (it) { return it.full; })) {
        var rg = Math.max(lw * 1.0, 0.028 * ppm);
        if (opts.dbg) opts.dbg.radColl = { x: RR.C.x, y: RR.C.y, ang: RR.C.ang || 0, src: RR.C.src };
        var rl = laneLines(RR.items.map(function (it) { return { pts: collectorFan(it.full, RR.C, RR.C.ang || 0, 0.28 * ppm, (RR.items.length * LANE_PITCH * rg) / 2 + 0.12 * ppm), target: it.p }; }), rg);
        radBodyW = Math.max(0.6 * ppm, RR.items.length * LANE_PITCH * rg + 0.16 * ppm);
        RR.items.forEach(function (it, ii) {
          if (opts.dbg) (opts.dbg.rad = opts.dbg.rad || []).push({ no: it.i + 1, lines: [rl[ii][0], rl[ii][1]] });
          o.push('<g data-pl="R' + (it.i + 1) + '">');
          [[rl[ii][0], V_RSUP], [rl[ii][1], V_RRET]].forEach(function (pr) {
            o.push('<path d="' + roundedD(pr[0], rg * 0.9) + '" style="fill:none;stroke:' + pr[1] + ';stroke-width:' + m(lw * 0.5) +
              ';stroke-linejoin:round;stroke-linecap:round"/>');
          });
          o.push('</g>');
        });
      } else RR.segs.forEach(function (sg) { pipeBundle(sg, lw * 0.5); });
      var byI = {}, kc = {};
      RR.items.forEach(function (it) { byI[it.i] = it; });
      (f.rads || []).forEach(function (rd, i) {
        var a = (rd.ang || 0) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
        var it = byI[i], z = zoneOfPoint(f, [rd.x, rd.y]);
        
        
        var rkey = z ? String(z.name || '').trim().toLowerCase() : '';
        var kinds = (opts.kinds && opts.kinds[rkey]) || [];
        
        
        
        var kindOf = rd.rid && opts.kindById ? opts.kindById[rd.rid] : null;
        var isConv;
        if (kindOf) isConv = kindOf === 'conv';
        else if (rd.rid && opts.linkedRids && opts.linkedRids[rd.rid]) isConv = false;
        else { kc[rkey] = kc[rkey] == null ? 0 : kc[rkey] + 1; isConv = kinds[kc[rkey]] === 'conv'; }
        var hw = (rd.w || 0.8 * ppm) / 2, nx = -uy, ny = ux;
        var hd = (isConv ? 0.09 : 0.05) * ppm;
        var quad = function (h, e) {
          return [[rd.x - ux * (hw + e) - nx * h, rd.y - uy * (hw + e) - ny * h], [rd.x + ux * (hw + e) - nx * h, rd.y + uy * (hw + e) - ny * h],
            [rd.x + ux * (hw + e) + nx * h, rd.y + uy * (hw + e) + ny * h], [rd.x - ux * (hw + e) + nx * h, rd.y - uy * (hw + e) + ny * h]];
        };
        var q = quad(hd, 0);
        o.push('<g data-pl="R' + (i + 1) + '"><polygon points="' + P(quad(0.22 * ppm, 0.08 * ppm)) +
          '" style="fill:#000;fill-opacity:0;stroke:none;pointer-events:all"/>');
        if (isConv) {
          
          o.push('<polygon points="' + P(q) + '" style="fill:#fff;fill-opacity:0.85;stroke:' + COL_RAD + ';stroke-width:' + m(lw * 0.55) +
            ';stroke-dasharray:' + m(lw * 2.4) + ',' + m(lw * 1.2) + '"/>');
          var nb = Math.max(3, Math.round(2 * hw / (0.06 * ppm)));
          for (var bI = 1; bI < nb; bI++) {
            var tt = -hw + 2 * hw * bI / nb;
            o.push('<line x1="' + m(rd.x + ux * tt - nx * hd * 0.7) + '" y1="' + m(rd.y + uy * tt - ny * hd * 0.7) +
              '" x2="' + m(rd.x + ux * tt + nx * hd * 0.7) + '" y2="' + m(rd.y + uy * tt + ny * hd * 0.7) +
              '" style="stroke:' + COL_RAD + ';stroke-width:' + m(lw * 0.3) + '"/>');
          }
        } else {
          
          o.push('<polygon points="' + P(q) + '" style="fill:#fff;fill-opacity:0.9;stroke:' + COL_RAD + ';stroke-width:' + m(lw * 0.6) + '"/>');
          var ns = Math.max(3, Math.round(2 * hw / (0.08 * ppm)));
          for (var sI = 1; sI < ns; sI++) {
            var ts = -hw + 2 * hw * sI / ns;
            o.push('<line x1="' + m(rd.x + ux * ts - nx * hd) + '" y1="' + m(rd.y + uy * ts - ny * hd) +
              '" x2="' + m(rd.x + ux * ts + nx * hd) + '" y2="' + m(rd.y + uy * ts + ny * hd) +
              '" style="stroke:' + COL_RAD + ';stroke-width:' + m(lw * 0.25) + '"/>');
          }
        }
        o.push('</g>');
        
        var side = it ? Math.sign((it.p[0] - rd.x) * nx + (it.p[1] - rd.y) * ny) || 1 : 1;
        radBadges.push([[rd.x + nx * side * 0.42 * ppm, rd.y + ny * side * 0.42 * ppm], (isConv ? 'К' : 'Р') + (i + 1), i + 1]);
        var rm = z ? roomOf(z.name, rooms || []) : null;
        radRows.push({ no: i + 1, name: rm ? rm.name : (z && z.name) || '', w: Math.round((rd.w || 0) / ppm * 10) / 10,
          L: it ? Math.round(it.L * 10) / 10 : null, kind: isConv ? 'conv' : 'rad' });
      });
    }
    
    var fs = 0.24 * ppm;
    (f.zones || []).forEach(function (z) {
      if (z.type === 'cold' || !z.name || !z.pts) return;
      var bb = bbox(z.pts);
      if (bb[2] - bb[0] < 1.2 * ppm) return;
      o.push('<text x="' + m((bb[0] + bb[2]) / 2) + '" y="' + m(bb[1] + fs * 1.25) + '" font-size="' + m(fs) +
        '" text-anchor="middle" style="fill:#333;paint-order:stroke;stroke:#fff;stroke-width:' + m(fs * 0.25) + '">' +
        esc(z.name) + '</text>');
    });
    var r = 0.24 * ppm;
    badges.forEach(function (bd) {
      o.push('<g data-pl="L' + bd[1] + '"><circle cx="' + m(bd[0][0]) + '" cy="' + m(bd[0][1]) + '" r="' + m(r) + '" style="fill:#fff;stroke:#333;stroke-width:' + m(lw * 0.5) + '"/>');
      o.push('<text x="' + m(bd[0][0]) + '" y="' + m(bd[0][1] + r * 0.42) + '" font-size="' + m(r * 1.15) +
        '" text-anchor="middle" style="fill:#111;font-weight:700">' + bd[1] + '</text></g>');
    });
    radBadges.forEach(function (bd) {
      var w2 = r * 1.6, h2 = r * 1.3;
      o.push('<g data-pl="R' + bd[2] + '"><rect x="' + m(bd[0][0] - w2 / 2) + '" y="' + m(bd[0][1] - h2 / 2) + '" width="' + m(w2) + '" height="' + m(h2) +
        '" style="fill:#fff;stroke:' + COL_RAD + ';stroke-width:' + m(lw * 0.5) + '"/>');
      o.push('<text x="' + m(bd[0][0]) + '" y="' + m(bd[0][1] + r * 0.38) + '" font-size="' + m(r * 1.0) +
        '" text-anchor="middle" style="fill:' + COL_RAD + ';font-weight:700">' + bd[1] + '</text></g>');
    });
    
    if (RR && (radOnly || !(f.coll && Math.hypot(RR.C.x - f.coll.x, RR.C.y - f.coll.y) < 0.3 * ppm))) {
      var cw2 = radBodyW, ch2 = 0.22 * ppm, ra = RR.C.ang || 0, raV = ra % 180 === 90;
      o.push('<rect x="' + m(RR.C.x - cw2 / 2) + '" y="' + m(RR.C.y - ch2 / 2) + '" width="' + m(cw2) + '" height="' + m(ch2) +
        '" style="fill:#f8d0d0;stroke:' + COL_RAD + ';stroke-width:' + m(lw * 0.7) + '"' +
        (ra ? ' transform="rotate(' + ra + ' ' + m(RR.C.x) + ' ' + m(RR.C.y) + ')"' : '') + '/>');
      o.push('<text x="' + m(RR.C.x) + '" y="' + m(RR.C.y + (raV ? cw2 : ch2) / 2 + fs * 0.95) + '" font-size="' + m(fs * 0.85) +
        '" text-anchor="middle" style="fill:' + COL_RAD + ';font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:' + m(fs * 0.2) + '">' +
        (RR.tee ? 'Магистраль радиаторов' : 'Коллектор радиаторов') + '</text>');
    }
    if (f.coll && !radOnly) {
      var cw = tpBodyW, ch = 0.22 * ppm, ca = collAngle(f, 'tp'), caV = ca % 180 === 90;
      o.push('<rect x="' + m(f.coll.x - cw / 2) + '" y="' + m(f.coll.y - ch / 2) + '" width="' + m(cw) + '" height="' + m(ch) +
        '" style="fill:#ffd9a8;stroke:#c25e00;stroke-width:' + m(lw * 0.7) + '"' +
        (ca ? ' transform="rotate(' + ca + ' ' + m(f.coll.x) + ' ' + m(f.coll.y) + ')"' : '') + '/>');
      o.push('<text x="' + m(f.coll.x) + '" y="' + m(f.coll.y - (caV ? cw : ch) / 2 - fs * 0.35) + '" font-size="' + m(fs * 0.85) +
        '" text-anchor="middle" style="fill:#c25e00;font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:' + m(fs * 0.2) + '">' +
        (RR && Math.hypot(RR.C.x - f.coll.x, RR.C.y - f.coll.y) < 0.3 * ppm ? 'Коллекторы' : 'Коллектор') + '</text>');
    }
    o.push('</svg>');
    return { svg: o.join(''), rows: rows.map(function (R) {
      return { no: R.no, name: R.name, area: R.area, m: (R.loop && R.loop.lenM) || R.m, step: R.step, flow: R.flow, est: R.est };
    }), radRows: radRows, radTee: RR ? RR.tee : null, radM: RR ? Math.round(RR.totalM * 10) / 10 : 0 };
  }

   
 
 
 
 
 
  function routePipes(f, src, dests, wallMask) {
    var rooms = (f.zones || []).filter(function (z) { return z && z.pts && z.pts.length > 2 && z.type !== 'cold'; });
    if (!rooms.length || !f.pxPerM || !dests.length) return null;
    var ppm = f.pxPerM;
    var g = floorGrid({ pxPerM: ppm, coll: { x: src[0], y: src[1] } },
      rooms.concat([{ pts: dests.map(function (d) { return [d[0], d[1]]; }) }]));
    if (!g) return null;
    var N = g.W * g.H, own = new Int32Array(N), cold = new Uint8Array(N), k;
    rooms.forEach(function (z, i) { polyCells(g, z.pts, function (q) { own[q] = i + 1; }); });
    (f.zones || []).forEach(function (z) {
      if (z && z.type === 'cold' && z.pts && z.pts.length > 2) polyCells(g, z.pts, function (q) { cold[q] = 1; });
    });
    
    var near = new Uint8Array(N).fill(255), qq = new Int32Array(N), qh = 0, qt = 0;
    for (k = 0; k < N; k++) if (own[k]) { near[k] = 0; qq[qt++] = k; }
    while (qh < qt) {
      var c0 = qq[qh++], cx0 = c0 % g.W;
      if (near[c0] >= 4) continue;
      [cx0 > 0 ? c0 - 1 : -1, cx0 < g.W - 1 ? c0 + 1 : -1, c0 - g.W, c0 + g.W].forEach(function (m2) {
        if (m2 < 0 || m2 >= N || near[m2] !== 255) return;
        near[m2] = near[c0] + 1; qq[qt++] = m2;
      });
    }
    var wd = wallDist(g, own), cost = new Float32Array(N);
    var doorsG = ((f.geom && f.geom.doors) || []).concat(typeof window !== 'undefined' && window.wallsDoorsOf ? window.wallsDoorsOf(f) : []).filter(function (d) { return d && isFinite(d.x) && isFinite(d.y) && d.w > 0; });
    var wallCost = doorsG.length ? RCOST_WALL_DOOR : RCOST_WALL;
    for (k = 0; k < N; k++) {
      cost[k] = cold[k] ? RCOST_COLD : own[k]
        ? 1 + (wd[k] > 2 ? RCOST_MID : (3 - wd[k]) * RCOST_EDGE)
        : (near[k] > 3 ? RCOST_OUT : wallCost);
    }
    
    
    
    
    if (wallMask && wallMask.bar && wallMask.k > 0) {
      var wmk = wallMask.k, wmW = wallMask.w, wmH = wallMask.h, wbar = wallMask.bar, wsub = [0.15, 0.5, 0.85];
      for (k = 0; k < N; k++) {
        if (cold[k]) continue;
        var cx1 = k % g.W, cy1 = Math.floor(k / g.W), hit = 0, si, sj;
        for (sj = 0; sj < 3 && !hit; sj++) for (si = 0; si < 3; si++) {
          var mx = Math.round((g.ox + (cx1 + wsub[si]) * g.c) * wmk), my = Math.round((g.oy + (cy1 + wsub[sj]) * g.c) * wmk);
          if (mx >= 0 && my >= 0 && mx < wmW && my < wmH && wbar[my * wmW + mx]) { hit = 1; break; }
        }
        if (hit && cost[k] < RCOST_WALL_HARD) cost[k] = RCOST_WALL_HARD;
      }
      
      var freeAt = function (p) {
        var c0 = cellAt(g, [p[0] - 0.2 * ppm, p[1] - 0.2 * ppm]), c1 = cellAt(g, [p[0] + 0.2 * ppm, p[1] + 0.2 * ppm]);
        for (var y = Math.floor(c0 / g.W); y <= Math.floor(c1 / g.W); y++)
          for (var x = c0 % g.W; x <= c1 % g.W; x++) if (cost[y * g.W + x] >= RCOST_WALL_HARD) cost[y * g.W + x] = RCOST_WALL;
      };
      freeAt(src); dests.forEach(freeAt);
    }
    doorsG.forEach(function (d) {
      var da = (d.ang || 0) * Math.PI / 180, ux = Math.cos(da), uy = Math.sin(da);
      var hu = d.w * 0.4, hv = 0.35 * ppm, rr = Math.abs(ux) * hu + Math.abs(uy) * hv, rv = Math.abs(uy) * hu + Math.abs(ux) * hv;
      var c0 = cellAt(g, [d.x - rr, d.y - rv]), c1 = cellAt(g, [d.x + rr, d.y + rv]);
      for (var y = Math.floor(c0 / g.W); y <= Math.floor(c1 / g.W); y++) {
        for (var x = c0 % g.W; x <= c1 % g.W; x++) {
          var q = y * g.W + x, cp = cellXY(g, q), du = (cp[0] - d.x) * ux + (cp[1] - d.y) * uy, dv = -(cp[0] - d.x) * uy + (cp[1] - d.y) * ux;
          if (Math.abs(du) <= hu && Math.abs(dv) <= hv && !cold[q] && cost[q] > 3) cost[q] = 3;
        }
      }
    });
    var srcCell = cellAt(g, src);
    var goal = new Int32Array(N).fill(-1), cells = dests.map(function (d, i) { var c = cellAt(g, d); goal[c] = i; return c; });
    var R = routeAll(g, cost, srcCell, goal, dests.length);
    var clean = function (P) {
      var out = [];
      P.forEach(function (p) {
        var L = out.length;
        if (L && Math.abs(out[L - 1][0] - p[0]) < 1e-6 && Math.abs(out[L - 1][1] - p[1]) < 1e-6) return;
        if (L >= 2) {
          var a = out[L - 2], b = out[L - 1];
          if ((Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(b[0] - p[0]) < 1e-6) ||
              (Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(b[1] - p[1]) < 1e-6)) { out[L - 1] = p; return; }
        }
        out.push(p);
      });
      return out;
    };
    return dests.map(function (d, i) {
      var gc = cells[i], best = -1, bd = Infinity, dd;
      for (dd = 0; dd < 4; dd++) if (R.dist[gc * 4 + dd] < bd) { bd = R.dist[gc * 4 + dd]; best = gc * 4 + dd; }
      if (best < 0) return null;
      var cs = [];
      for (var q = best; q >= 0; q = R.prev[q]) cs.push(q >> 2);
      cs.reverse();
      return clean(orthoPath([[src[0], src[1]]].concat(cs.map(function (q) { return cellXY(g, q); }), [[d[0], d[1]]])));
    });
  }

  
  
  
  

   
  var PUMP_NAMES = { 'RPD-0010-100250': 'S-3', 'RPD-0010-100400': 'R-4', 'RPD-0010-100450': 'R-4S', 'RPD-0010-100500': 'S-3 PLUS', 'RPD-0010-100800': 'R-4 PRO' };
  function wvFixtures(f) {
    var fx = f.fixtures || [], ppm = f.pxPerM || 100, out = [], wl = {}, sl = {};
    (f.wlines || []).forEach(function (l) { if (l.pts && l.pts.length > 1) wl[l.i] = polyM(l.pts, ppm) + (f.wfeed || 0); });
    (f.slines || []).forEach(function (l) { if (l.pts && l.pts.length > 1) sl[l.i] = { m: polyM(l.pts, ppm), d: l.d }; });
    fx.forEach(function (q, qi) {
      if (q.t === 'riser' || q.t === 'pump') return;
      var ls = fixLs(q.t), hot = !!!COLD_ONLY.has(q.t) && ls.h > 0;
      out.push({ no: out.length + 1, i: qi, q: q, room: q.z || '', type: q.t, name: fixTitleOnly(q), hot: hot,
        cLs: ls.c, hLs: hot ? ls.h : 0, wm: wl[qi] != null ? wl[qi] : null, sm: sl[qi] ? sl[qi].m : null, sd: sl[qi] ? sl[qi].d : (q.t === 'toilet' ? 110 : 50) });
    });
    return out;
  }
  function fixTitleOnly(q) {
    var nm = (FIXT[q.t] || ['прибор'])[0];
    if (q.t === 'basin' && /кухн/i.test(q.z || '')) nm = 'Мойка';
    return nm;
  }

   
 
 
 
 
  function waterView(f, opts) {
    opts = opts || {};
    if (!f || !f.pxPerM || !(f.fixtures || []).length) return null;
    var sewer = opts.kind === 'sewer', fi = opts.fi || 0, W0 = opts.water || null, ppm = f.pxPerM;
    var rows = wvFixtures(f);
    if (!rows.length) return null;
    var all = [];
    (f.zones || []).forEach(function (z) { (z.pts || []).forEach(function (p) { all.push(p); }); });
    (f.fixtures || []).forEach(function (q) { all.push([q.x, q.y]); });
    var b = bbox(all), pad = 0.6 * ppm;
    var X0 = b[0] - pad, Y0 = b[1] - pad, W = b[2] - b[0] + 2 * pad, H = b[3] - b[1] + 2 * pad;
    var m = function (v) { return Math.round(v * 10) / 10; };
    var P = function (pts) { return pts.map(function (p) { return m(p[0]) + ',' + m(p[1]); }).join(' '); };
    var lw = 0.035 * ppm, fs = 0.2 * ppm, o = [];
    o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + m(X0) + ' ' + m(Y0) + ' ' + m(W) + ' ' + m(H) +
      '" style="display:block;background:#fff" font-family="system-ui,sans-serif">');
    var img = opts.img || f.img;
    if (img) o.push('<image x="0" y="0" width="' + f.w + '" height="' + f.h + '" preserveAspectRatio="none" opacity="0.42" href="' +
      String(img).replace(/&/g, '&amp;') + '"/>');
    (f.zones || []).forEach(function (z) {
      if (!z.pts || z.pts.length < 3) return;
      o.push('<polygon points="' + P(z.pts) + '" style="fill:none;stroke:' + (z.type === 'wc' ? COLT.wc : '#8a94a6') + ';stroke-width:' + m(lw * 0.6) +
        ';stroke-dasharray:' + m(lw * 3) + ',' + m(lw * 2) + '"/>');
    });
    var colW = sewer ? COL_SEW : COL_CW;
    var path = function (pts, col, wd, dash) {
      o.push('<path d="' + pts.map(function (p, j) { return (j ? 'L' : 'M') + m(p[0]) + ',' + m(p[1]); }).join('') +
        '" style="fill:none;stroke:' + col + ';stroke-width:' + m(wd) + (dash ? ';stroke-dasharray:' + dash : '') + ';stroke-linejoin:round"/>');
    };
    if (!sewer) {
      var step = lw * 1.1;
      (f.wlines || []).forEach(function (l) {
        if (!l.pts || l.pts.length < 2) return;
        var r = rows.filter(function (x) { return x.i === l.i; })[0], hot = !!(r && r.hot);
        o.push('<g data-pl="W' + (r ? r.no : '') + '">');
        path(offsetPoly(l.pts, hot ? -step / 2 : 0), COL_CW, lw * 0.55);
        if (hot) path(offsetPoly(l.pts, step / 2), COL_HW, lw * 0.55);
        o.push('</g>');
      });
      var cp = (f.wsrc && f.wsrc.kind === 'boiler') ? [f.wsrc.x, f.wsrc.y] : null;
      if (cp) {
        o.push('<circle cx="' + m(cp[0]) + '" cy="' + m(cp[1]) + '" r="' + m(0.17 * ppm) + '" style="fill:#fff;stroke:' + COL_CW + ';stroke-width:' + m(lw * 0.7) + '"/>');
        o.push('<text x="' + m(cp[0]) + '" y="' + m(cp[1] + fs * 0.35) + '" text-anchor="middle" font-size="' + m(fs) + '" fill="' + COL_CW + '">К</text>');
        o.push('<text x="' + m(cp[0]) + '" y="' + m(cp[1] + 0.17 * ppm + fs * 1.1) + '" text-anchor="middle" font-size="' + m(fs * 0.85) + '" fill="' + COL_CW + '">Коллекторы' +
          (W0 && W0.recirc ? ' ХВС · ГВС · Рец.' : ' ХВС · ГВС') + '</text>');
      }
      if (W0 && W0.inp && W0.inp.fl === fi) {
        o.push('<circle cx="' + m(W0.inp.x) + '" cy="' + m(W0.inp.y) + '" r="' + m(0.11 * ppm) + '" style="fill:#0696D7;stroke:#fff;stroke-width:' + m(lw * 0.5) + '"/>');
        o.push('<text x="' + m(W0.inp.x) + '" y="' + m(W0.inp.y - 0.15 * ppm) + '" text-anchor="middle" font-size="' + m(fs * 0.85) + '" fill="#0696D7">Ввод воды</text>');
      }
    } else {
      (f.slines || []).forEach(function (l) {
        if (!l.pts || l.pts.length < 2) return;
        var r = rows.filter(function (x) { return x.i === l.i; })[0];
        o.push('<g data-pl="W' + (r ? r.no : '') + '">');
        path(l.pts, COL_SEW, l.d >= 110 ? lw * 0.9 : lw * 0.55);
        o.push('</g>');
      });
      (f.spress || []).forEach(function (l) {
        if (!l.pts || l.pts.length < 2) return;
        path(l.pts, '#7c3aed', lw * 0.8, m(lw * 3) + ',' + m(lw * 2));
        var mid = l.pts[Math.floor(l.pts.length / 2)];
        o.push('<text x="' + m(mid[0]) + '" y="' + m(mid[1] - 0.1 * ppm) + '" text-anchor="middle" font-size="' + m(fs * 0.85) + '" fill="#7c3aed">напорная Ø32 / ' + String(Math.round(polyM(l.pts, ppm) * 10) / 10).replace('.', ',') + ' м</text>');
      });
      if (fi === 0) (f.smain || []).forEach(function (l) {
        if (!l.pts || l.pts.length < 2) return;
        path(l.pts, COL_SEW, lw * 1.5);
        var mid = l.pts[Math.floor(l.pts.length / 2)];
        o.push('<text x="' + m(mid[0]) + '" y="' + m(mid[1] - 0.1 * ppm) + '" text-anchor="middle" font-size="' + m(fs * 0.85) + '" fill="' + COL_SEW + '">d110 · ' + String(Math.round(l.m * 10) / 10).replace('.', ',') + ' м</text>');
      });
      var OUT = (fi === 0 && W0 && W0.sewer && W0.sewer.out) ? W0.sewer.out : null;
      if (OUT) {
        var rr = 0.16 * ppm;
        o.push('<polygon points="' + m(OUT.x) + ',' + m(OUT.y - rr) + ' ' + m(OUT.x + rr) + ',' + m(OUT.y + rr) + ' ' + m(OUT.x - rr) + ',' + m(OUT.y + rr) +
          '" style="fill:' + COL_SEW + ';stroke:#fff;stroke-width:' + m(lw * 0.5) + '"/>');
        o.push('<text x="' + m(OUT.x) + '" y="' + m(OUT.y - rr - 0.06 * ppm) + '" text-anchor="middle" font-size="' + m(fs * 0.85) + '" fill="' + COL_SEW + '">Выпуск К1</text>');
      }
    }
    
    (f.fixtures || []).forEach(function (q) {
      var Wm = (q.w || (FIXT[q.t] || [])[2] || 500) / 1000 * ppm, Dm = (q.d || (FIXT[q.t] || [])[3] || 500) / 1000 * ppm;
      if (q.t === 'riser') {
        o.push('<circle cx="' + m(q.x) + '" cy="' + m(q.y) + '" r="' + m(Math.max(0.1 * ppm, Wm / 2)) + '" style="fill:#fff;stroke:#7a5c00;stroke-width:' + m(lw * 0.7) + '"/>');
        return;
      }
      if (q.t === 'pump') {
        if (!sewer) return;                              
        var pm = ((W0 && W0.pumps) || []).filter(function (pp) { return String(pp.room).trim().toLowerCase() === String(q.z || '').trim().toLowerCase(); })[0];
        o.push('<g transform="translate(' + m(q.x) + ',' + m(q.y) + ') rotate(' + (q.ang || 0) + ')">' +
          glyphSvg(fixGlyph('pump', Wm, Dm), 'fill:#fff;fill-opacity:0.92;stroke:#7c3aed;stroke-width:' + m(lw * 0.7)) + '</g>' +
          '<text x="' + m(q.x) + '" y="' + m(q.y + Dm * 0.95) + '" text-anchor="middle" font-size="' + m(fs * 0.9) + '" fill="#7c3aed" style="font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:' + m(lw * 1.2) + '">' +
          (pm && PUMP_NAMES[pm.id] ? 'BIOLIFT ' + PUMP_NAMES[pm.id] : 'BIOLIFT') + '</text>');
        return;
      }
      var r = rows.filter(function (x) { return x.q === q; })[0];
      o.push('<g data-pl="W' + (r ? r.no : '') + '"><g transform="translate(' + m(q.x) + ',' + m(q.y) + ') rotate(' + (q.ang || 0) + ')">' +
        glyphSvg(fixGlyph(q.t, Wm, Dm, { sink: q.t === 'basin' && /кухн/i.test(q.z || '') }), 'fill:#fff;fill-opacity:0.92;stroke:' + colW + ';stroke-width:' + m(lw * 0.55)) + '</g>' +
        '<text x="' + m(q.x + Wm * 0.55) + '" y="' + m(q.y - Dm * 0.5) + '" text-anchor="middle" font-size="' + m(fs * 0.9) + '" fill="' + colW + '" style="font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:' + m(lw * 1.2) + '">' + (r ? r.no : '') + '</text></g>');
    });
    
    (f.zones || []).forEach(function (z) {
      if (!z.pts || z.pts.length < 3 || !z.name || z.type === 'cold') return;
      var c = centroid(z.pts);
      if (!rows.some(function (x) { return String(x.room).toLowerCase() === String(z.name).toLowerCase(); }) && z.type !== 'wc') return;
      o.push('<text x="' + m(c[0]) + '" y="' + m(c[1] - 0.45 * ppm) + '" text-anchor="middle" font-size="' + m(fs * 0.9) + '" fill="#555">' + esc(z.name) + '</text>');
    });
    o.push('</svg>');
    return { svg: o.join(''), rows: rows };
  }

  
  
  
  
  window.projectPlans = { sheets: sheets, waterSheets: waterSheets, iso3dSheets: iso3dSheets,
    boilerRoom: boilerRoom,
    floorLoops: floorLoops, loopRows: loopRows, leadPairs: leadPairs, num1: num1, ufhView: ufhView, waterView: waterView, fixGlyph: fixGlyph, routePipes: routePipes, wvFixtures: wvFixtures, radRoutes: radRoutes,
    radCollector: radCollector, boilerZone: boilerZone, boilerLabel: boilerLabel, wallSpot: wallSpot,
    snapCollector: snapCollector, collAngle: collAngle, angFromNormal: angFromNormal, roomAround: roomAround,
    radConnSide: radConnSide, radSideOfModel: radSideOfModel,
    contourGuide: contourGuide, offsetOrtho: offsetOrtho,
    
    setPoly: function (on) { POLY_ON = !!on; loopsCache.length = 0; },
    UFH_DT: UFH_DT, ufhDt: ufhDt, UFH_C: UFH_C,
    MAX_LOOP_M: MAX_LOOP_M, loopLimit: loopLimit, setLoopLimits: setLoopLimits };
})();
