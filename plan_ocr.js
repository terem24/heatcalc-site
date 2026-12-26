 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {
  var base = (document.currentScript && document.currentScript.src || '').replace(/[^\/]*$/, '');
  var LIB = base + 'ocr/';
  var libraryP = null, explicationP = null, circledP = null, photoP = null, coloredScheduleP = null, workers = {};
  var photos = new WeakMap(), printedLines = new WeakMap();
  var scheduleText = new WeakMap();

  function loadScript(src) {
    return new Promise(function (ok, err) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { err(new Error('не загрузился ' + src)); };
      document.head.appendChild(s);
    });
  }

  function getWorker(lang, onStage, key) {
    key = key || lang;
    if (workers[key]) return workers[key];
    if (!libraryP) {
      libraryP = window.Tesseract ? Promise.resolve() : loadScript(LIB + 'tesseract.min.js');
      libraryP.catch(function () { libraryP = null; });
    }
    workers[key] = libraryP.then(function () {
      if (onStage) onStage('Загружаю модуль чтения цифр');
      return window.Tesseract.createWorker(lang, 1, {
        workerPath: LIB + 'worker.min.js', corePath: LIB + 'core-simd.js', langPath: LIB.replace(/\/$/, ''),
        gzip: true, workerBlobURL: false, logger: function () {}
      });
    }).then(function (w) {
      var params = { tessedit_pageseg_mode: '11' };
      if (lang === 'eng') params.tessedit_char_whitelist = '0123456789 ';
      return w.setParameters(params).then(function () { return w; });
    });
    workers[key].catch(function () { delete workers[key]; });
    return workers[key];
  }

   
  function photoRaster(c) {
    if (photos.has(c)) return photos.get(c);
    var thumb = document.createElement('canvas');
    thumb.width = thumb.height = 12;
    var preview = thumb.getContext('2d', { willReadFrequently: true });
    preview.drawImage(c, 0, 0, 12, 12);
    var pixels = preview.getImageData(1, 1, 10, 10).data, levels = [], chroma = 0;
    for (var j = 0; j < pixels.length; j += 4) {
      var r = pixels[j], green = pixels[j + 1], b = pixels[j + 2];
      levels.push((3 * r + 6 * green + b) / 10);
      chroma += Math.max(r, green, b) - Math.min(r, green, b);
    }
    levels.sort(function (a, b) { return a - b; });
    if (levels[50] >= 190 || levels[90] - levels[10] < 45 || chroma / levels.length > 22) {
      photos.set(c, null);
      return null;
    }
    var flat = document.createElement('canvas');
    flat.width = c.width; flat.height = c.height;
    var g = flat.getContext('2d', { willReadFrequently: true });
    g.drawImage(c, 0, 0);
    var ink = g.getImageData(0, 0, c.width, c.height), d = ink.data;
    var step = Math.max(12, Math.round(Math.min(c.width, c.height) / 50));
    g.filter = 'blur(' + step + 'px)';
    g.drawImage(c, 0, 0);
    g.filter = 'none';
    var light = g.getImageData(0, 0, c.width, c.height).data;
    for (var i = 0; i < d.length; i += 4) {
      var value = 255 + 3 * ((d[i] - light[i]) * 0.3 + (d[i + 1] - light[i + 1]) * 0.6 + (d[i + 2] - light[i + 2]) * 0.1);
      d[i] = d[i + 1] = d[i + 2] = value;
    }
    g.putImageData(ink, 0, 0);
    photos.set(c, flat);
    return flat;
  }

   
  function roomLabels(c, photo) {
    if (photo) return photographedRoomLabels(c);
    var zoom = Math.min(2, 3200 / Math.max(c.width, c.height));
    return getWorker('rus').then(function (worker) {
      return worker.recognize(rotated(c, 0, zoom), {}, { blocks: true });
    }).then(function (r) {
      var lines = readLines(r), out = [];
      printedLines.set(c, lines);
      if (lines.some(function (l) { return /^пло[щш][ао]д[ьъ]/i.test(l.text.trim()); }) &&
          lines.some(function (l) { return /^периметр/i.test(l.text.trim()); })) scheduleText.set(c, { lines: lines, zoom: zoom });
      lines.forEach(function (line) {
        var tokens = [], text = '', nameStart = 0;
        line.words.forEach(function (word) {
          var value = String(word.text || '').trim();
          if (!value) return;
          if (text) text += ' ';
          tokens.push({ start: text.length, end: text.length + value.length, word: word });
          text += value;
        });
        var pattern = /(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s*([мm]\s*[²2?]|кв\.?\s*[мm])(?=\s|$|[.,;])/gi;
        var match;
        while ((match = pattern.exec(text))) {
          var number = tokens.find(function (t) { return t.end > match.index; });
          var name = text.slice(nameStart, match.index).trim().replace(/^\d{1,3}\s*[.)-]?\s*/, '');
          nameStart = pattern.lastIndex;
          var m2 = Number(match[1].replace(',', '.'));
          if (!number || number.word.confidence < 45 || !(m2 >= 0.9 && m2 <= 300)) continue;
          
          
          if (match[2].endsWith('?') && (!/[а-яё]{3}/i.test(name) || !/[.,]/.test(match[1]))) continue;
          var box = number.word.bbox;
          var x = (box.x0 + box.x1) / (2 * zoom), y = (box.y0 + box.y1) / (2 * zoom);
          if (!name) {
            var nearest = lines.filter(function (other) {
              var dy = box.y0 - other.bbox.y1;
              return other !== line && dy >= 0 && dy <= 2 * (box.y1 - box.y0) &&
                box.x1 >= other.bbox.x0 && box.x0 <= other.bbox.x1 &&
                /^[а-яё][а-яё\s-]+$/i.test(other.text.trim());
            }).sort(function (a, b) { return b.bbox.y1 - a.bbox.y1; })[0];
            if (nearest) name = nearest.text.trim();
          }
          out.push({ m2: m2, x: x, y: y, name: name, scan: true });
        }
      });
      return out;
    });
  }

  function readLines(result) {
    return (result.data.blocks || []).flatMap(function (b) {
      return b.paragraphs.flatMap(function (p) { return p.lines; });
    });
  }

  function labelCrop(canvas, box, zoom, contrast) {
    var padding = 12, scale = 4;
    var x = (box.x0 - 4) / zoom, y = (box.y0 - 5) / zoom;
    var w = (box.x1 - box.x0 + 8) / zoom, h = (box.y1 - box.y0 + 12) / zoom;
    var sample = document.createElement('canvas');
    sample.width = Math.ceil(w * scale) + 2 * padding;
    sample.height = Math.ceil(h * scale) + 2 * padding;
    var ctx = sample.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sample.width, sample.height);
    ctx.filter = 'grayscale(1) contrast(' + contrast + ')';
    ctx.drawImage(canvas, x, y, w, h, padding, padding, w * scale, h * scale);
    return sample;
  }

  async function photoArea(original, flat, box, zoom) {
    var worker = await getWorker('eng', null, 'areaDigits');
    var readings = new Map();
    for (var pass of [[flat, 1], [original, 1.4], [original, 2.2], [flat, 0.8]]) {
      var r = await worker.recognize(labelCrop(pass[0], box, zoom, pass[1]), {
        tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,'
      });
      var match = r.data.text.trim().match(/^\d{1,3}[.,]\d{1,2}$/);
      if (!match) continue;
      var value = Number(match[0].replace(',', '.'));
      var score = readings.get(value) || { count: 0, confidence: 0 };
      score.count++;
      score.confidence += r.data.confidence;
      readings.set(value, score);
    }
    var best = Array.from(readings).sort(function (a, b) {
      return b[1].count - a[1].count || b[1].confidence - a[1].confidence;
    })[0];
    return best && (best[1].count > 1 || best[1].confidence >= 75) ? best[0] : 0;
  }

  async function photographedRoomLabels(original) {
    var flat = photoRaster(original);
    
    
    var cached = !flat && printedLines.get(original);
    if (!flat && !cached) return [];
    if (!flat) flat = original;
    var zoom = Math.min(2, 3200 / Math.max(flat.width, flat.height));
    var worker = await getWorker('rus');
    var lines = cached || readLines(await worker.recognize(rotated(flat, 0, zoom), {}, { blocks: true }));
    var labels = [];
    for (var line of lines) {
      var words = line.words;
      if (words.length < 2 || !/^\d{1,4}(?:[.,]\d{1,2})?$/.test(words[0].text) ||
          words[0].confidence < 45 || !/^[мm=]/i.test(words[1].text)) continue;
      var box = words[0].bbox, height = box.y1 - box.y0;
      var nearest = lines.filter(function (other) {
        var dy = box.y0 - other.bbox.y1;
        return other !== line && dy >= 0 && dy <= height * 1.5 && other.confidence >= 35 &&
          other.bbox.x0 < box.x1 && other.bbox.x1 > box.x0 &&
          /^(?:[а-яё][а-яё\s-]{2,}|с\s*\/\s*у)$/i.test(other.text.trim());
      }).sort(function (a, b) { return b.bbox.y1 - a.bbox.y1; })[0];
      if (!nearest) continue;
      var value = /[.,]/.test(words[0].text) ? Number(words[0].text.replace(',', '.')) :
        await photoArea(original, flat, box, zoom);
      if (!(value >= 0.9 && value <= 300)) continue;
      var name = nearest.text.trim().replace(/\s*-\s*/g, '-');
      if (nearest.confidence < 55) {
        var retry = await worker.recognize(labelCrop(original, nearest.bbox, zoom, 1.5), {
          tessedit_pageseg_mode: '7'
        });
        var retryName = retry.data.text.trim();
        if (/^[а-яё][а-яё\s-]{2,}$/i.test(retryName) && retry.data.confidence > nearest.confidence) name = retryName;
      }
      if (/^соуна$/i.test(name)) name = 'Сауна';
      if (/^там[её]уу?р$/i.test(name)) name = 'Тамбур';
      labels.push({ m2: value, x: (box.x0 + box.x1) / (2 * zoom), y: (box.y0 + box.y1) / (2 * zoom), name: name, scan: true });
    }
    return labels;
  }

   
  function rotated(c, rot, k) {
    if (!rot && k === 1) return c;
    var sw = rot === 90 || rot === 270, t = document.createElement('canvas');
    var w = Math.round(c.width * k), h = Math.round(c.height * k);
    t.width = sw ? h : w; t.height = sw ? w : h;
    var g = t.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, t.width, t.height);
    g.translate(t.width / 2, t.height / 2); g.rotate(rot * Math.PI / 180);
    g.drawImage(c, -w / 2, -h / 2, w, h);
    return t;
  }

   
 
  function pass(worker, c, rot, k) {
    var W0 = c.width * k, H0 = c.height * k;
    return worker.recognize(rotated(c, rot, k), {}, { blocks: true }).then(function (r) {
      var ws = [];
      ((r.data && r.data.blocks) || []).forEach(function (b) {
        b.paragraphs.forEach(function (p) { p.lines.forEach(function (l) { l.words.forEach(function (x) {
          var s = String(x.text || '').replace(/\s+/g, '');
          if (/^\d+$/.test(s) && x.confidence >= 45) ws.push({ s: s, b: x.bbox });
        }); }); });
      });
      ws.sort(function (a, b) { return (a.b.y0 - b.b.y0) || (a.b.x0 - b.b.x0); });
      var used = {}, out = [];
      ws.forEach(function (a, i) {
        if (used[i]) return;
        var s = a.s, x1 = a.b.x1, y1 = a.b.y1, h = Math.max(a.b.y1 - a.b.y0, 8);
        if (s.length <= 2) {
          for (var j = 0; j < ws.length; j++) {
            var b = ws[j];
            if (j === i || used[j] || !/^\d{3}$/.test(b.s)) continue;
            if (Math.abs(b.b.y0 - a.b.y0) < h * 0.5 && b.b.x0 - a.b.x1 >= -2 && b.b.x0 - a.b.x1 < h * 1.1) {
              s += b.s; x1 = b.b.x1; y1 = Math.max(y1, b.b.y1); used[j] = true; break;
            }
          }
        }
        if (!/^\d{3,5}$/.test(s)) return;
        var cx = (a.b.x0 + x1) / 2, cy = (a.b.y0 + y1) / 2, x, y;
        if (rot === 0) { x = cx; y = cy; }
        else if (rot === 90) { x = cy; y = H0 - cx; }      
        else { x = W0 - cy; y = cx; }                       
        out.push({ s: s, x: x / k, y: y / k, w: 0, h: h / k, rot: rot });
      });
      return out;
    });
  }

   
  function grayOf(c) {
    var g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
    var a = new Uint8Array(c.width * c.height);
    for (var i = 0, p = 0; i < a.length; i++, p += 4) a[i] = (d[p] * 3 + d[p + 1] * 6 + d[p + 2]) / 10;
    return a;
  }

   
 
 
 
 
 
  function lineLength(gray, W, H, it, horizontal, expected) {
    var dark = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && gray[y * W + x] < 150; };
    var best = 0, span = Math.round(it.h * 2.2);
    var run = function (get, start, max) {                  
      var gap = 0, last = start;
      for (var k = start; k >= 0 && k < max; k += this.dir) {
        if (get(k)) { last = k; gap = 0; } else if (++gap > 3) break;
      }
      return last;
    };
    for (var o = -span; o <= span; o++) {
      var fixed = Math.round(horizontal ? it.y : it.x) + o, pos = Math.round(horizontal ? it.x : it.y);
      var get = horizontal ? function (k) { return dark(k, fixed); } : function (k) { return dark(fixed, k); };
      if (!get(pos) && !get(pos - 1) && !get(pos + 1)) continue;
      var max = horizontal ? W : H;
      var lo = run.call({ dir: -1 }, get, pos, max), hi = run.call({ dir: 1 }, get, pos, max);
      var len = hi - lo;
      if (len > best && Math.abs(len / expected - 1) < 0.12) best = len;
    }
    return best;
  }

   
  function refine(c, items, ppm0) {
    var big = 0;
    items.forEach(function (i) { big = Math.max(big, +i.s); });
    var gray = grayOf(c), ks = [];
    items.forEach(function (i) {
      var mm = +i.s;
      if (mm < big * 0.6 || mm < 3000) return;
      var L = lineLength(gray, c.width, c.height, i, i.rot === 0, mm * ppm0 / 1000);
      if (L) ks.push(L / mm * 1000);
    });
    if (!ks.length) return null;
    ks.sort(function (a, b) { return a - b; });
    return ks[Math.floor(ks.length / 2)];
  }

  
  
  function draftRows(c, color) {
    var w = c.width, h = c.height;
    var d = c.getContext('2d').getImageData(0, 0, w, h).data, n = w * h;
    var ink = new Uint8Array(n), cut = new Uint8Array(n);
    for (var i = 0; i < n; i++) {
      var r = d[i*4], g = d[i*4+1], b = d[i*4+2];
      var gray = Math.round((r + 2*g + b) / 4);
      ink[i] = gray < (color ? 164 : 175) && (!color || b - r < 46 && b - g < 46) ? 1 : 0;
    }
    function clear(offset, stride, length, min) {
      var from = 0;
      for (var a = 0; a <= length; a++) {
        if (a === length || !ink[offset + a * stride]) {
          if (a - from >= min) for (var k = from; k < a; k++) cut[offset + k * stride] = 1;
          from = a + 1;
        }
      }
    }
    for (var y = 0; y < h; y++) clear(y*w,1,w,color ? 24 : 18);
    for (var x = 0; x < w; x++) clear(x,w,h,color ? 21 : 12);
    var copy = document.createElement('canvas');
    copy.width = w; copy.height = h;
    var ctx = copy.getContext('2d'), pixels = ctx.createImageData(w,h);
    var groups = [];
    for (var j = 0; j < n; j++) {
      var shade = cut[j] || color && (d[4*j+2]-Math.min(d[4*j],d[4*j+1])>48) ? 255 :
        Math.max(0, Math.min(255, ((d[4*j]+2*d[4*j+1]+d[4*j+2])/4-45)*(color ? 1.53 : 1.26)));
      pixels.data[j*4] = pixels.data[j*4+1] = pixels.data[j*4+2] = shade;
      pixels.data[j*4+3]=255;
      if (cut[j]) ink[j] = 0;
    }
    ctx.putImageData(pixels,0,0);
    
    var stack = [];
    for (var p = 0; p < n; p++) {
      if (!ink[p]) continue;
      var x0=w, y0=h, x1=0, y1=0, size=0;
      stack.push(p); ink[p]=0;
      while (stack.length) {
        var t=stack.pop(), xx=t%w, yy=Math.floor(t/w);
        x0=Math.min(x0,xx); y0=Math.min(y0,yy); x1=Math.max(x1,xx); y1=Math.max(y1,yy); size++;
        for (var dy=-1; dy<=1; dy++) for (var dx=-1; dx<=1; dx++) {
          var a=t+dy*w+dx;
          if (xx+dx>=0 && xx+dx<w && ink[a]) { ink[a]=0; stack.push(a); }
        }
      }
      var height=y1-y0+1, width=x1-x0+1;
      if (height < (color?5:4) || height>(color?20:11) || width>(color?100:32) || size<4) continue;
      if (groups.length>3200) return {canvas:copy,rows:[]};
      groups.push({ x:x0, y:y0, r:x1+1, b:y1+1 });
    }
    var rows=[];
    groups.sort(function(a,b){return a.x-b.x;}).forEach(function (g) {
      var row=rows.find(function(q){
        return g.x-q.r <= (color?9:3) && Math.abs(q.b+q.y-g.y-g.b) <= (color?7:4);
      });
      if (!row) rows.push(g);
      else { row.r=Math.max(row.r,g.r); row.y=Math.min(row.y,g.y); row.b=Math.max(row.b,g.b); }
    });
    return { canvas:copy, rows:rows.filter(function (q) {
      var width=q.r-q.x, height=q.b-q.y;
      return color ? width>=20 && width<145 && height>=7 && height<=21 : width>=10 && width<=30 && height>=5 && height<=11 && width>=height*1.35;
    }).sort(function(a,b){return a.y-b.y;}) };
  }

  async function draftWords(c, color) {
    var page=draftRows(c,color), rows=page.rows;
    if (rows.length<3 || rows.length>160) return [];
    var worker=await getWorker(color?'rus':'eng'), lines=[];
    
    var strip=document.createElement('canvas'), pitch=66;
    strip.width=color?680:240; strip.height=rows.length*pitch;
    var g=strip.getContext('2d');
    g.fillStyle='white';g.fillRect(0,0,strip.width,strip.height);
    rows.forEach(function (row,i) {
      var width=row.r-row.x, height=row.b-row.y;
      var k=Math.min(40/height,(strip.width-30)/width/1.35);
      g.drawImage(page.canvas,row.x-1,row.y-1,width+2,height+2,10,i*pitch+8,(width+2)*k*1.35,(height+2)*k);
    });
    var result=await worker.recognize(strip,{tessedit_pageseg_mode:'6'},{blocks:true});
    readLines(result).forEach(function (line) {
      var id=Math.floor((line.bbox.y0+line.bbox.y1)/2/pitch), row=rows[id];
      if (!row || lines.some(function(l){return l.row===row;})) return;
      lines.push({row:row,text:line.text.trim(),conf:Math.round(line.confidence)});
    });
    return lines;
  }
  
  
  function draftScale(lines) {
    var rows = [], pairs = [], items = [];
    lines.forEach(function (l) {
      var q = l.row, s = l.text.replace(/\s+/g,'');
      if (!/^\d{3,5}$/.test(s) || +s < 200 || +s > 25000 || l.conf < 40) return;
      var it = { s:s, x:(q.x+q.r)/2, y:(q.y+q.b)/2, rot:0, h:q.b-q.y };
      var row = rows.find(function (r) { return Math.abs(r[0].y-it.y) <= 2; });
      if (!row) rows.push(row=[]);
      row.push(it); items.push(it);
    });
    rows.forEach(function (row) {
      row.sort(function (a,b) { return a.x-b.x; });
      for (var i=1;i<row.length;i++) {
        var a=row[i-1], b=row[i], dx=b.x-a.x;
        if (dx<22) continue;
        var k=2000*dx/(+a.s + +b.s);
        if (k>=5 && k<800) pairs.push({k:k,a:a,b:b});
      }
    });
    var best=[], rival=[];
    pairs.forEach(function (p) {
      var set=pairs.filter(function (q) { return Math.abs(q.k/p.k-1)<0.035; });
      if (set.length<3 || !set.some(function (q) {
        return set.some(function (r) {return q.b===r.a;}) &&
          set.some(function (r) {return Math.abs(q.a.y-r.a.y)>12;});
      })) return;
      if (set.length>best.length) {
        if (best.length && Math.abs(best[0].k/p.k-1)>0.09) rival=best;
        best=set;
      } else if (Math.abs(best[0].k/p.k-1)>0.09 && set.length>rival.length) rival=set;
    });
    if (!best.length || rival.length>=best.length-1) return null;
    var ks=best.map(function(p){return p.k;}).sort(function(a,b){return a-b;});
    return {ppm:ks[Math.floor(ks.length/2)], n:best.length, total:pairs.length, via:'draft', items:items};
  }

  
  
  function fills(c) {
    var w=c.width, h=c.height, size=w*h;
    if (Math.max(w,h)>1500 || Math.min(w,h)<240) return [];
    var d=c.getContext('2d').getImageData(0,0,w,h).data, hist=new Map();
    for (var i=0;i<d.length;i+=8) {
      var r=d[i],g=d[i+1],b=d[i+2];
      if (Math.min(r,g,b)<132 || Math.max(r,g,b)-Math.min(r,g,b)<20) continue;
      var key=(r<<16)|(g<<8)|b;
      hist.set(key,(hist.get(key)||0)+1);
    }
    var colors=[], regions=[];
    Array.from(hist).filter(function(p){return p[1]>size*0.002;}).sort(function(a,b){return b[1]-a[1];})
      .forEach(function(p){
        var rgb=[p[0]>>16,(p[0]>>8)&255,p[0]&255];
        if (!colors.some(function(a){return a.every(function(v,j){return Math.abs(v-rgb[j])<24;});})) colors.push(rgb);
      });
    if (colors.length<3 || colors.length>18) return [];
    var median=function(a){return a.sort(function(x,y){return x-y;})[Math.floor(a.length/2)];};
    colors.forEach(function (col) {
      var rows=[], count=0;
      for (var y=0;y<h;y++) {
        var lo=w,hi=-1,n=0;
        for (var x=0;x<w;x++) {
          var p=(y*w+x)*4;
          if (Math.abs(d[p]-col[0])>16 || Math.abs(d[p+1]-col[1])>16 || Math.abs(d[p+2]-col[2])>16) continue;
          lo=Math.min(lo,x);hi=x+1;n++;
        }
        if (n>=25 && n>=(hi-lo)*0.46) {rows.push({y:y,l:lo,r:hi}); count+=n;}
      }
      if (rows.length<32 || count<size*0.009) return;
      
      rows=rows.map(function (row,i) {
        var near=rows.slice(Math.max(0,i-10),i+11).filter(function(a){return Math.abs(a.y-row.y)<=16;});
        return {y:row.y,l:median(near.map(function(a){return a.l;})),r:median(near.map(function(a){return a.r;}))};
      });
      var bands=[];
      rows.forEach(function (r) {
        var b=bands[bands.length-1];
        if (!b || r.y-b[b.length-1].y>13 || Math.abs(r.l-b[0].l)>15 || Math.abs(r.r-b[0].r)>15) bands.push(b=[]);
        b.push(r);
      });
      var runs=[];
      bands.filter(function(a){return a.length>=9;}).forEach(function(a) {
        var l=median(a.map(function(r){return r.l;})), r=median(a.map(function(r){return r.r;}));
        var b=runs[runs.length-1];
        if (b && Math.abs(b.l-l)<13 && Math.abs(b.r-r)<13 && a[0].y-b.bottom<=16) b.bottom=a[a.length-1].y+1;
        else runs.push({l:l,r:r,top:a[0].y,bottom:a[a.length-1].y+1});
      });
      if (!runs.length || runs.length>3) return;
      if (runs[0].top-rows[0].y<16) runs[0].top=rows[0].y;
      if (rows[rows.length-1].y-runs[runs.length-1].bottom<16) runs[runs.length-1].bottom=rows[rows.length-1].y+1;
      var margin=Math.max(1,Math.min(4,Math.round(Math.min(w,h)*0.005)));
      runs[0].top=Math.max(0,runs[0].top-margin);
      runs[runs.length-1].bottom=Math.min(h,runs[runs.length-1].bottom+margin);
      runs.forEach(function (b){b.l=Math.max(0,b.l-margin);b.r=Math.min(w,b.r+margin);});
      var left=[],right=[], px=0;
      for (var j=0;j<runs.length;j++) {
        var band=runs[j], prev=runs[j-1];
        if (prev) {
          if (band.top-prev.bottom>15 || Math.min(prev.r,band.r)-Math.max(prev.l,band.l)<25) return;
          band.top=prev.bottom;
          if (Math.abs(prev.l-band.l)<9) band.l=prev.l;
          if (Math.abs(prev.r-band.r)<9) band.r=prev.r;
        }
        left.push([band.l,band.top],[band.l,band.bottom]);
        right.push([band.r,band.top],[band.r,band.bottom]);
        px+=(band.r-band.l)*(band.bottom-band.top);
      }
      if (count/px<0.56 || count/px>1.08) return;
      var pts=left.concat(right.reverse()).filter(function(p,i,a){
        if (i && p[0]===a[i-1][0] && p[1]===a[i-1][1]) return false;
        return true;
      });
      pts=pts.filter(function(p,i,a){return !i || !a[i+1] || a[i-1][0]!==p[0] || a[i+1][0]!==p[0];});
      regions.push({pts:pts,px:px,bands:runs});
    });
    return regions;
  }
  function fillScale(regions,items) {
    var dims=[];
    regions.forEach(function (region) {
      var bands=region.bands, top=bands[0].top, bottom=bands[bands.length-1].bottom;
      items.forEach(function (t) {
        var mm=+t.s;
        if (!(mm>=800 && mm<=20000)) return;
        var band=bands.find(function (b) {return t.y>=b.top && t.y<b.bottom && t.x>=b.l && t.x<b.r;});
        if (!band || (t.rot && bands.length>1)) return;
        var span=t.rot?bottom-top:band.r-band.l;
        if (Math.abs(t.rot ? t.y-(top+bottom)/2 : t.x-(band.l+band.r)/2)>span*0.06) return;
        dims.push({region:region,mm:mm,k:span*1000/mm});
      });
    });
    var best=null;
    for (var i=0;i<dims.length;i++) {
      var group=dims.filter(function(q){return Math.abs(q.k/dims[i].k-1)<0.04;});
      var n=new Set(group.map(function(q){return q.region;})).size;
      if (n<3 || new Set(group.map(function(q){return q.mm;})).size<2) continue;
      var k=group.map(function(q){return q.k;}).sort(function(a,b){return a-b;});
      var ppm=k[Math.floor(k.length/2)];
      if (best && Math.abs(best.ppm/ppm-1)>0.08) return null;
      if (!best || n>best.n) best={ppm:ppm,n:n};
    }
    return best;
  }

  
  
  function roomWord(text) {
    var word=text.toLowerCase().replace(/[\s-]/g,'');
    if (!/^[а-яё]{4,24}$/.test(word)) return '';
    var matches='холл кухня санузел кладовая кладовка гостиная детская спальня гараж коридор тамбур ванная кабинет котельная топочная бойлерная теплогенераторная техпомещение крыльцо терраса балкон лоджия веранда лестница'.split(' ').filter(function(name){
      var limit=word.length>=10 ? 2 : word.length>=6 ? 1 : 0;
      if (Math.abs(word.length-name.length)>limit) return false;
      var prev=Array.from({length:name.length+1},function(_,i){return i;});
      for (var i=0;i<word.length;i++) {
        var row=[i+1];
        for (var j=0;j<name.length;j++) row.push(Math.min(prev[j+1]+1,row[j]+1,prev[j]+(name[j]!==word[i])));
        prev=row;
      }
      return prev[name.length]<=limit;
    });
    return matches.length===1 ? matches[0] : '';
  }
  
  
  async function recoverColorArea(c,line,region) {
    var r=line.row,h=r.b-r.y,cx=(r.x+r.r)/2,x=cx-h*2.15,y=r.b+1;
    if (!region.bands.some(function(b){return x>b.l && x+h*4.3<b.r && y>b.top && y+h*1.7<b.bottom;})) return '';
    var worker=await getWorker('rus'), best='';
    for (var stretch of ('filter' in document.createElement('canvas').getContext('2d') ? [1.32,1.65] : [1.32,1.4])) {
      var strip=document.createElement('canvas');
      strip.width=Math.max(450,Math.ceil(4.3*h*4*stretch)+24,Math.ceil((r.r-r.x+4)*3*stretch)+24);strip.height=Math.max(200,Math.ceil(h*6.8)+111);
      var g=strip.getContext('2d');
      g.fillStyle='white';g.fillRect(0,0,strip.width,strip.height);
      g.filter='grayscale(1) contrast(1.7)';
      g.drawImage(c,r.x-2,r.y-2,r.r-r.x+4,h+4,10,9,(r.r-r.x+4)*3*stretch,(h+4)*3);
      g.drawImage(c,x,y,4.3*h,1.7*h,10,99,4.3*h*4*stretch,1.7*h*4);
      var res=await worker.recognize(strip,{tessedit_pageseg_mode:'6',tessedit_char_whitelist:''},{blocks:true});
      var rows=readLines(res).filter(function(l){return l.bbox.y0>90;});
      if (rows.length!==1) return '';
      var text=rows[0].text.trim().replace(/\s/g,'').replace(',','.');
      if (!/^\d{1,3}(\.\d{1,2})?[мm][2²]$/i.test(text)) return '';
      text=text.replace(/[мm][2²]$/i,'');
      if (best && best!==text) return '';
      best=text;
    }
    return best;
  }

  async function filledRooms(c,scale) {
    var regions=fills(c);
    if (regions.length<3) return null;
    
    var measured=fillScale(regions,readDimensions.get(c) || []);
    if (!measured || (scale && scale.ppm && Math.abs(scale.ppm/measured.ppm-1)>0.055)) return null;
    var lines=await draftWords(c,true), reliable=0;
    function center(l) {return [(l.row.x+l.row.r)/2,(l.row.y+l.row.b)/2];}
    var misses=[];
    regions.forEach(function (r) {
      var inside=lines.filter(function(l) {
        var p=center(l);
        return r.bands.some(function(b){return p[0]>b.l && p[0]<b.r && p[1]>b.top && p[1]<b.bottom;});
      });
      var areas=inside.filter(function(l){return /^\d{1,3}([.,]\d{1,2})?\s*[мm]\s*[²2]$/i.test(l.text);});
      var titles=inside.filter(function(l){return !!roomWord(l.text);});
      if (titles.length===1) {
        var word=roomWord(titles[0].text);
        if (/^(крыльцо|терраса|балкон|лоджия|веранда|лестница)$/.test(word)) {
          r.checkKind=word;
          return;
        }
        if (!areas.length) misses.push({region:r,title:titles[0],word:word});
      }
      if (areas.length!==1) return;
      var label=areas[0], xy=center(label);
      var names=inside.filter(function(l){
        var p=center(l);
        return p[1]<xy[1] && xy[1]-p[1]<(label.row.b-label.row.y)*3 &&
          Math.abs(p[0]-xy[0])<label.row.r-label.row.x && /^[а-яё -]{3,30}$/i.test(l.text);
      });
      if (names.length!==1) return;
      var m2=parseFloat(label.text.replace(',','.')), actual=r.px/(measured.ppm*measured.ppm);
      if (Number.isInteger(m2) && m2>=10 && !/[.,]/.test(label.text) && Math.abs(m2/10/actual-1)<0.09) m2/=10;
      if (!(m2>=0.9 && m2<=300) || Math.abs(m2/actual-1)>0.10) return;
      r.suggest=m2;
      if (names[0].conf>=70 && /^(холл|кухня|санузел|кладовая|кладовка|гостиная|детская|спальня|гараж|коридор|тамбур|ванная|кабинет|котельная|топочная|бойлерная|теплогенераторная|техпомещение)$/i.test(names[0].text))
        r.name=names[0].text;
      reliable++;
    });
    if (reliable<2) return null;
    for (var item of misses.slice(0,4)) {
      var raw=await recoverColorArea(c,item.title,item.region).catch(function(){return '';});
      if (!raw) continue;
      var value=Number(raw), area=item.region.px/(measured.ppm*measured.ppm);
      if (!raw.includes('.') && value>=10 && Math.abs(value/10/area-1)<0.06) value/=10;
      if (value>=0.9 && value<=300 && Math.abs(value/area-1)<0.06) {
        item.region.suggest=value;
        item.region.checkKind=item.word;
      }
    }
    
    
    for (var j=0;j<regions.length;j++) for (var k=0;k<j;k++) {
      if (regions[j].bands.some(function(a){return regions[k].bands.some(function(b){
        return Math.min(a.r,b.r)-Math.max(a.l,b.l)>2 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2;
      });})) return null;
    }
    regions.sort(function(a,b){return (b.suggest||0)-(a.suggest||0);});
    return {ppm:measured.ppm,n:measured.n,rooms:regions};
  }

  var readDimensions = new WeakMap();
  window.PlanOcr = {
    filledRooms: filledRooms,
    roomLabels: roomLabels,
    photoRaster: photoRaster,
    coloredSchedule: function (canvas, scaleRead) {
      var page = scheduleText.get(canvas);
      if (!page) return Promise.resolve(null);
      if (!coloredScheduleP) {
        coloredScheduleP = loadScript(base + 'plan_colored_schedule.js?v=1.0');
        coloredScheduleP.catch(function () { coloredScheduleP = null; });
      }
      return coloredScheduleP.then(function () {
        return window.PlanColoredSchedule.read(canvas, page.lines, page.zoom, async function (sample, mode, kind) {
          var digits = kind === 'number';
          var worker = await (digits ? getWorker('eng', null, 'scheduleDigits') : getWorker('rus'));
          var result = await worker.recognize(sample, {
            tessedit_pageseg_mode: String(mode), tessedit_char_whitelist: digits ? '0123456789.,' : ''
          });
          return result.data;
        }, scaleRead);
      });
    },
    photoRooms: function (canvas, labels, ppm) {
      var flat = photoRaster(canvas) || canvas;
      if (!flat || labels.length < 3 || !(ppm > 0)) return Promise.resolve(null);
      if (!photoP) {
        photoP = loadScript(base + 'plan_photo_rooms.js?v=1.1');
        photoP.catch(function () { photoP = null; });
      }
      return photoP.then(function () { return window.PlanPhotoRooms.read(flat, labels, ppm); });
    },
    circledRooms: function (canvas) {
      if (!circledP) {
        circledP = loadScript(base + 'plan_circled_areas.js?v=1.3');
        circledP.catch(function () { circledP = null; });
      }
      return circledP.then(function () {
        return window.PlanCircledAreas.read(canvas, function (sample, mode) {
          return getWorker('eng', null, 'areaDigits').then(function (worker) {
            return worker.recognize(sample, {
              tessedit_pageseg_mode: String(mode), tessedit_char_whitelist: '0123456789.,'
            }).then(function (r) { return r.data; });
          });
        });
      });
    },
    explication: function (image, progress) {
      if (!explicationP) {
        explicationP = loadScript(base + 'plan_explication_ocr.js?v=1.6');
        explicationP.catch(function () { explicationP = null; });
      }
      var c = document.createElement('canvas'), k = Math.min(1, 2600 / Math.max(image.width, image.height));
      c.width = Math.round(image.width * k); c.height = Math.round(image.height * k);
      c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
      return Promise.all([explicationP, getWorker('rus')]).then(function (parts) {
        return window.PlanExplicationOcr.read(c, async function (sample, mode, digits, blocks, grid) {
          var worker = grid && digits ? await getWorker('eng', null, 'gridDigits') : parts[1];
          
          
          var input = sample.width * sample.height <= 200000 ? sample.toDataURL('image/png') : sample;
          var result = await worker.recognize(input, {
            tessedit_pageseg_mode: String(mode), tessedit_char_whitelist: digits ? '0123456789.,' : ''
          }, { blocks: !!blocks });
          if (progress && progress() === false) throw Error('Чтение таблицы отменено');
          return result.data;
        });
      });
    },
    scale: function (c, onStage) {
      return getWorker('eng', onStage).then(function (w) {
        if (onStage) onStage('Читаю цифры размеров');
        
        
        
        var found = function (items) {
          var sc = window.scaleFromDims(items);
          if (sc) return { items: items, sc: sc };
          
          sc = window.scaleFromDims(items, true);
          return sc ? { items: items, sc: sc } : null;
        };
        var stage = function (k, rots, label) {
          return rots.reduce(function (p, rot) {
            return p.then(function (acc) { return pass(w, c, rot, k).then(function (d) { return acc.concat(d); }); });
          }, Promise.resolve([])).then(function (items) {
            if (onStage) onStage(label);
            return items;
          });
        };
        return stage(1, [0, 90], 'Читаю цифры размеров').then(function (items) {
          var r = found(items);
          if (r) return r;
          return stage(1, [270], 'Читаю перевёрнутые размеры').then(function (d) {
            items = items.concat(d);
            r = found(items);
            if (r) return r;
            return stage(2, [0, 90, 270], 'Читаю мелкие цифры').then(function (big) {
              return found(big) || { items: big, sc: null };
            });
          });
        }).then(function (r) {
          readDimensions.set(c,r.items);
          window.PlanOcr.last = r.items;          
          if (!r.sc && Math.max(c.width,c.height) <= 1500 && Math.min(c.width,c.height)>=240) {
            if (onStage) onStage('Сверяю размерные цепочки');
            return draftWords(c,false).then(function (words) {
              var sc=draftScale(words);
              if (!sc) return null;
              window.PlanOcr.last=sc.items;
              return { ppm:sc.ppm, n:sc.n, total:sc.total, via:sc.via };
            });
          }
          if (!r.sc) return null;
          var ppm = r.sc.ppm, via = 'chain', fine = null;
          try { fine = refine(c, r.items, ppm); } catch (e) { console.warn('[plan_ocr] refine:', e && e.message); }
          if (fine && Math.abs(fine / ppm - 1) < 0.15) { ppm = fine; via = 'line'; }
          return { ppm: ppm, n: r.sc.n, total: r.sc.total, via: via };
        });
      });
    }
  };
})();
