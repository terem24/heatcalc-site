 
 
 
 
 
 
 
 
 
(function () {
  'use strict';
  var SB_URL = 'https://ahanbwugsmcyvrwbmtlx.supabase.co/rest/v1/rpc/lead_submit';
  var SB_KEY = 'sb_publishable_gcMJ-PvJmKavObbnePFGZQ_O-pu5O2p';
  var OLD_URL = 'https://proxy.heatcalc.ru/lead.php';

  function withTimeout(ms) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    return { signal: ctrl ? ctrl.signal : undefined, done: function () { clearTimeout(timer); } };
  }
  function readJson(res) { return res.json().catch(function () { return {}; }); }

  function viaBeget(body) {
    var t = withTimeout(15000);
    return fetch(OLD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: t.signal })
      .then(function (res) { t.done(); return readJson(res).then(function (data) { return { status: res.status, data: data }; }); },
            function (e) { t.done(); throw e; });
  }

  
  function once(body, ms) {
    var t = withTimeout(ms);
    return fetch(SB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
      body: JSON.stringify({ p: body }),
      signal: t.signal
    }).then(function (res) {
      t.done();
      return readJson(res).then(function (data) {
        
        if (res.status === 404 || (data && data.code === 'PGRST202')) return viaBeget(body);
        if (res.status !== 200 || !data) return { status: res.status || 500, data: { ok: false } };
        if (data.ok) return { status: 200, data: data };
        if (data.error === 'rate') return { status: 429, data: data };
        if (data.error === 'fields') return { status: 422, data: data };
        return { status: 500, data: data };
      });
    }, function (e) { t.done(); throw e; });
  }

  
  
  
  
  
  
  function abLead(body, res) {
    try {
      if (!res || res.status !== 200 || !res.data || !res.data.id || body.src === 'ui2') return;
      if (localStorage.getItem('hc_noc') === '1') return;
      var grp = localStorage.getItem('hc_ab_ui2'), sid = localStorage.getItem('hc_vid') || '';
      if ((grp !== 'new' && grp !== 'old') || !sid) return;
      fetch(SB_URL.replace(/lead_submit$/, 'ui_event'), {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', 'apikey': SB_KEY, 'Authorization': 'Bearer ' + SB_KEY },
        body: JSON.stringify({ p_sid: sid, p_variant: grp, p_event: 'lead_sent', p_value: null, p_region: null, p_lead: String(res.data.id) })
      }).catch(function () { });
    } catch (e) { }
  }

  window.hcSendLead = function (body) {
    return once(body, 9000).catch(function () { return once(body, 12000); })
      .then(function (res) { abLead(body, res); return res; });
  };
})();
