 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {
  'use strict';

  
  var C = {
    
    boilerW: 400,    
    boilerH: 725,
    boilerD: 240,
    elW: 426,        
    elH: 741,
    elD: 294,
    hydroW: 120,     
    hydroPad: 30,
    loopStep: 90,    
    loopPad: 140,
    depth: 2000      
  };

   
 
 
 
 
 
 
 
  function plan(ctx) {
    ctx = ctx || {};
    var bW = ctx.boilerW || C.boilerW, bH = ctx.boilerH || C.boilerH;
    var eW = ctx.elW || C.elW, eH = ctx.elH || C.elH;
    var gasCount = ctx.gasCount || 0, elCount = ctx.elCount || 0;
    var nLoops = (ctx.loops || []).length;

    
    
    const spacing = ctx.spacing || {};
    const gap = Number.isFinite(spacing.block) && spacing.block >= 0 ? spacing.block : 2*C.loopStep;
    const boilerGap = Number.isFinite(spacing.boiler) && spacing.boiler >= 0 ? spacing.boiler : C.loopStep;
    var x = gap, blocks = {};
    if (ctx.tankH) {
      blocks.tankH = { x: x, w: ctx.tankH.d };
      x += ctx.tankH.d + gap;
    }
    
    
    var bw = gasCount * bW + elCount * eW + Math.max(0, gasCount + elCount - 1) * boilerGap;
    var zoneW = Math.max((nLoops - 1) * C.loopStep + C.loopPad, bw);
    blocks.zone = { x: x, w: zoneW };
    
    var bx = x + (zoneW - bw) / 2;
    blocks.boilers = [];
    for (var g = 0; g < gasCount; g++) {
      blocks.boilers.push({ x: bx, w: bW, h: bH, gas: true });
      bx += bW + boilerGap;
    }
    for (var e = 0; e < elCount; e++) {
      blocks.boilers.push({ x: bx, w: eW, h: eH, gas: false });
      bx += eW + boilerGap;
    }
    x += zoneW;
    if (ctx.hydro) { blocks.hydro = { x: x + C.hydroPad, w: C.hydroW }; x += C.hydroPad + C.hydroW + C.hydroPad; }
    if (ctx.tankD) {
      blocks.tankD = { x: x + gap / 2, w: ctx.tankD.d };
      x += ctx.tankD.d + gap;
    }
    if (ctx.indirect) {
      blocks.indirect = { x: x + gap / 2, w: ctx.indirect.d };
      x += ctx.indirect.d + gap;
    }
    
    
    var o = ctx.ovr;
    if (o && typeof o === 'object') {
      (blocks.boilers || []).forEach(function (b, i) { b.x += +((o.boilers || [])[i]) || 0; });
      ['hydro', 'tankH', 'tankD', 'indirect'].forEach(function (k) { if (blocks[k]) blocks[k].x += +o[k] || 0; });
    }
    blocks.W = x + gap;
    return blocks;
  }

  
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
    
    var oo = (ctx.ovr && typeof ctx.ovr === 'object') ? ctx.ovr : {};
    out.forEach(function (it) {
      it.z0 = it.z; it.hang = it.z > 0;
      it.y = Math.max(0, +(oo.dy || {})[it.id] || 0);
      it.lift = it.hang ? (+(oo.dz || {})[it.id] || 0) : 0;
      it.z += it.lift;
    });
    return out;
  }

   
  function overlaps(list, gap) {
    var g = gap == null ? 30 : gap, out = [], i, j;
    for (i = 0; i < list.length; i++) for (j = i + 1; j < list.length; j++) {
      var a = list[i], b = list[j];
      
      if (a.z >= b.z + b.h || b.z >= a.z + a.h) continue;
      
      if ((a.y || 0) >= (b.y || 0) + b.d + g || (b.y || 0) >= (a.y || 0) + a.d + g) continue;
      if (a.x < b.x + b.w + g && b.x < a.x + a.w + g) out.push({ a: a.id, b: b.id });
    }
    return out;
  }

   
  function tankSpan(ctx) {
    var B = plan(ctx);
    if (!B.indirect || !B.boilers || !B.boilers.length) return null;
    var tx = B.indirect.x + B.indirect.w / 2, best = null;
    B.boilers.forEach(function (b) { var d = Math.abs(tx - (b.x + b.w / 2)); if (best == null || d < best) best = d; });
    return best;
  }

   
 
 
 
 
 
  function spans(ctx) {
    var B = plan(ctx);
    if (!B.hydro || !B.boilers || !B.boilers.length) return [];
    var hx = B.hydro.x + B.hydro.w / 2;
    return B.boilers.map(function (b) { return Math.abs(hx - (b.x + b.w / 2)); });
  }

   
  function boilerSpan(ctx) {
    var a = spans(ctx);
    return a.length ? Math.max.apply(null, a) : 0;
  }

   
 
 
 
 
  function extras(ctx) {
    var it = items(ctx), h = it.filter(function (q) { return q.id === 'hydro'; })[0];
    if (!h) return [];
    return it.filter(function (q) { return q.id.indexOf('boiler') === 0 && q.kind !== 'boiler'; }).map(function (b) {
      return { dy: Math.abs((b.y || 0) - (h.y || 0)), dz: Math.abs(b.z - h.z) - Math.abs(b.z0 - h.z0) };
    });
  }
   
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
