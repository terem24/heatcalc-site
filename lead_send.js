/* Отправка заявки на монтаж со страниц /dom/ и /montazh-otopleniya-spb/.
 *
 * Основной приёмник — функция базы lead_submit (Supabase, supabase/migrations/20261204_lead_submit.sql):
 * проверка полей, журнал lead_inbox, лента мастеров. Публичный ключ сайта — тот же, что в app.js.
 * Пока функция в базе не создана (ответ 404), заявка уходит по-старому на lead.php (Beget).
 *
 * Ответ приводится к виду прежнего lead.php, чтобы страницы не менять: { status, data }, где
 * status 200 — принято, 422 — поля, 429 — слишком часто, иначе — сбой.
 */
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

  // Одна попытка: быстрая, чтобы на медленной связи не висеть. Сбой сети или тайм-аут — повтор (см. ниже).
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
        // Функции ещё нет в базе — старый путь
        if (res.status === 404 || (data && data.code === 'PGRST202')) return viaBeget(body);
        if (res.status !== 200 || !data) return { status: res.status || 500, data: { ok: false } };
        if (data.ok) return { status: 200, data: data };
        if (data.error === 'rate') return { status: 429, data: data };
        if (data.error === 'fields') return { status: 422, data: data };
        return { status: 500, data: data };
      });
    }, function (e) { t.done(); throw e; });
  }

  // Повтор только при обрыве или тайм-ауте: ответ базы (в том числе отказ по полям или частоте) не повторяем.
  // Если первая попытка всё же дошла, дубль заявки гасит лимит по телефону (3 в час).
  window.hcSendLead = function (body) {
    return once(body, 9000).catch(function () { return once(body, 12000); });
  };
})();
