 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {
  'use strict';
  var SIZES = [22, 28, 35, 42];
  var SZ = {
    22: { n: 25, e90: 57, e45: 40, Lt: 84, Ht: 45.5 },
    28: { n: 25, e90: 67, e45: 44, Lt: 92, Ht: 49 },
    35: { n: 29, e90: 75, e45: 49.5, Lt: 104, Ht: 55.5 },
    42: { n: 36, e90: 94, e45: 62, Lt: 129, Ht: 68 }
  };
  var TEE_RED = { '28x22': { L: 92, H: 48.5 }, '35x22': { L: 104, H: 52.5 }, '35x28': { L: 104, H: 52.5 }, '42x35': { L: 129, H: 59 } };
  var CP = { '28x22': 69, '35x28': 74, '42x35': 84 };

  function ok(s) { return !!SZ[s]; }
  function prevSize(s) { var i = SIZES.indexOf(s); return i > 0 ? SIZES[i - 1] : null; }
  function nextSize(s) { var i = SIZES.indexOf(s); return i >= 0 && i < SIZES.length - 1 ? SIZES[i + 1] : null; }

  
  
  function armChain(x, y) {
    var cps = [], at = 0, c = x;
    if (x > y) {
      while (c > y) { var p = prevSize(c); if (!p || !CP[c + 'x' + p]) return null; cps.push({ big: c, small: p, bigOut: false, from: at, len: CP[c + 'x' + p], key: 'cp_' + c + 'x' + p }); at += CP[c + 'x' + p]; c = p; }
    } else if (x < y) {
      while (c < y) { var q = nextSize(c); if (!q || !CP[q + 'x' + c]) return null; cps.push({ big: q, small: c, bigOut: true, from: at, len: CP[q + 'x' + c], key: 'cp_' + q + 'x' + c }); at += CP[q + 'x' + c]; c = q; }
    }
    return { cps: cps, len: at, end: at - SZ[y].n };
  }

  
  function elbow(a, b) {
    if (!ok(a) || !ok(b)) return null;
    var s = Math.min(a, b), tip = SZ[s].e90, A = armChain(s, a), B = armChain(s, b);
    if (!A || !B) return null;
    return { key: 'e90_' + s, size: s, tip: tip, armA: { cps: A.cps, cut: tip + A.end }, armB: { cps: B.cps, cut: tip + B.end } };
  }

  
  function tee(a, b) {
    if (!ok(a) || !ok(b) || b > a) return null;
    if (a === b) return { key: 'tee_' + a, tip: SZ[a].Ht, cps: [], cut: SZ[a].Ht - SZ[b].n, kind: 'eq' };
    var t = TEE_RED[a + 'x' + b];
    if (t) return { key: 'tee_' + a + 'x' + b, tip: t.H, cps: [], cut: t.H - SZ[b].n, kind: 'red' };
    var ch = armChain(a, b);
    if (!ch) return null;
    return { key: 'tee_' + a, tip: SZ[a].Ht, cps: ch.cps, cut: SZ[a].Ht + ch.end, kind: 'eq+cp' };
  }

  
  function e45(s) { return ok(s) ? { key: 'e45_' + s, tip: SZ[s].e45, cut: SZ[s].e45 - SZ[s].n } : null; }

  window.RoomFit = { SIZES: SIZES, SZ: SZ, TEE_RED: TEE_RED, CP: CP, ok: ok, armChain: armChain, elbow: elbow, tee: tee, e45: e45 };
})();
