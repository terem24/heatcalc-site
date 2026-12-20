 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function (root) {
  'use strict';

  
  
  
  var RESERVE = 1.15;

  var VERDICT_RU = { ok: 'хватает', tight: 'впритык', fail: 'не хватает', unknown: 'нет данных' };

  function verdictOf(need, have, reserve) {
    if (!(need > 0) || have == null || !isFinite(have)) return 'unknown';
    var k = have / need;
    if (k < 1) return 'fail';
    if (k < reserve) return 'tight';
    return 'ok';
  }

  
  
  
  function adviceFor(r, verdict) {
    if (verdict === 'ok' || verdict === 'unknown') return '';
    var low = verdict === 'fail' ? 'Не хватает напора. ' : 'Запас меньше нормы. ';
    switch (r.id) {
      case 'boiler':
        return low + 'Вести котловой контур через гидрострелку с отдельным насосом или взять трубу обвязки на размер больше.';
      case 'rad':
        return r.hasGroup === false
          ? low + 'Насос котла кольцо не тянет — нужна насосная группа радиаторов на коллекторе. Добавить её можно кнопкой «Что добавить».'
          : low + 'Взять подводку на размер больше или разделить радиаторы на две ветки (каждая — своя группа).';
      case 'ufh':
        return low + 'Разделить коллектор на два (меньше петель на гребёнку — меньше расход), укоротить петли или взять узел с большей пропускной способностью.';
      case 'dhw':
        return low + 'Взять трубу греющего контура на размер больше или насос с большим напором.';
      default:
        return low;
    }
  }

   
 
 
 
 
  function evaluate(data, opts) {
    var reserve = (opts && opts.reserve) || RESERVE;
    var rows = ((data && data.rows) || []).map(function (r) {
      
      
      var verdict = verdictOf(r.need, r.have, r.reserve || reserve);
      if (verdict === 'ok' && r.confirmed === false) verdict = 'unknown';
      var flags = [];
      if (r.confirmed === false && r.have != null) flags.push('кривая насоса не подтверждена паспортом');
      if (r.noisy) flags.push('скорость выше предела по шуму');
      var out = {};
      Object.keys(r).forEach(function (k) { out[k] = r[k]; });
      out.k = (r.need > 0 && r.have != null) ? r.have / r.need : null;
      out.verdict = verdict;
      out.verdictRu = verdict === 'unknown' && r.confirmed === false && r.have != null
        ? 'предварительно' : VERDICT_RU[verdict];
      out.advice = adviceFor(r, verdict);
      out.flags = flags;
      return out;
    });
    var counts = { ok: 0, tight: 0, fail: 0, unknown: 0 };
    rows.forEach(function (r) { counts[r.verdict]++; });
    
    var worst = null;
    rows.forEach(function (r) {
      if (r.k == null) return;
      if (!worst || r.k < worst.k) worst = r;
    });
    return { rows: rows, counts: counts, worst: worst, scheme: (data && data.scheme) || null, reserve: reserve };
  }

  var api = { evaluate: evaluate, verdictOf: verdictOf, RESERVE: RESERVE, VERDICT_RU: VERDICT_RU };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.hydroCheck = api;
})(typeof window !== 'undefined' ? window : this);
