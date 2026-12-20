 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {

    var STORE_URL = 'https://www.rustore.ru/catalog/app/ru.heatcalc.app';
    var PAGE_URL = '/prilozhenie/';
    var KEY = 'hc_app_promo';
    var GAP_MS = 30 * 60 * 1000;          
    var HIDE_CLOSED = 30 * 864e5;         
    var HIDE_WENT = 180 * 864e5;          
    var DELAY_MS = 20000;                 

    if (window.__HC_NATIVE__) return;
    if (!/Android/i.test(navigator.userAgent || '')) return;
    try {
        if (window.matchMedia && matchMedia('(display-mode: standalone)').matches) return;
        if (navigator.standalone) return;
    } catch (e) { }

    var now = Date.now();
    var st;
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
    if (!st || typeof st !== 'object') st = { visits: 0, seen: 0, hide: 0 };
    if (st.hide > now) return;

    
    
    
    if (now - (st.seen || 0) > GAP_MS) st.visits = (st.visits || 0) + 1;
    st.seen = now;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { }

    var shown = false;

    function remember(ms) {
        st.hide = Date.now() + ms;
        try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { }
    }

    function goal(name) {
        try { if (window.ym) ym(109490947, 'reachGoal', name); } catch (e) { }
    }

    function style() {
        var css = document.createElement('style');
        css.textContent = [
            '.hc-app-promo{position:fixed;left:12px;right:12px;z-index:1000000;',
            'display:flex;align-items:center;gap:10px;padding:11px 12px;',
            'background:#fff;color:#111827;border:1px solid #E5E7EB;border-radius:16px;',
            'box-shadow:0 10px 30px rgba(0,0,0,.16);font-family:inherit;',
            'transform:translateY(160%);transition:transform .42s cubic-bezier(.32,.72,0,1);}',
            '.hc-app-promo.open{transform:translateY(0);}',
            'body.dark-mode .hc-app-promo{background:#1E1E1E;color:#F3F4F6;border-color:#2A2A2A;',
            'box-shadow:0 10px 30px rgba(0,0,0,.5);}',
            '.hc-app-promo-icon{flex:none;width:34px;height:34px;border-radius:10px;object-fit:contain;}',
            '.hc-app-promo-text{flex:1;min-width:0;padding-right:8px;text-decoration:none;color:inherit;display:block;}',
            '.hc-app-promo-text b{display:block;font-size:13.5px;font-weight:700;line-height:1.25;}',
            '.hc-app-promo-text span{display:block;font-size:11.5px;line-height:1.35;opacity:.7;margin-top:2px;}',
            '.hc-app-promo-go{flex:none;background:#2563EB;color:#fff;text-decoration:none;',
            'font-size:12.5px;font-weight:700;padding:8px 12px;border-radius:10px;white-space:nowrap;}',
            '.hc-app-promo-go:active{transform:scale(.96);}',
            '.hc-app-promo-close{position:absolute;top:4px;right:6px;background:none;border:0;',
            'color:inherit;opacity:.35;font-size:18px;line-height:1;padding:2px 5px;cursor:pointer;}',
            '@media print{.hc-app-promo{display:none;}}'
        ].join('');
        document.head.appendChild(css);
    }

    function place(box) {
        
        
        var nav = document.querySelector('.mobile-bottom-nav');
        var h = (nav && nav.offsetHeight) ? nav.offsetHeight : 0;
        box.style.bottom = (h + 12) + 'px';
    }

    function show() {
        if (shown) return;
        
        
        
        
        if (document.querySelector('.hc-cookie-banner')) {
            setTimeout(show, 15000);
            return;
        }
        shown = true;
        style();

        var box = document.createElement('div');
        box.className = 'hc-app-promo';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Приложение HeatCalc для Android');
        box.innerHTML =
            '<img class="hc-app-promo-icon" src="/img/logo_HC.png" alt="">' +
            '<a class="hc-app-promo-text" href="' + PAGE_URL + '">' +
            '<b>Приложение HeatCalc</b>' +
            '<span>Смета и PDF без интернета</span>' +
            '</a>' +
            '<a class="hc-app-promo-go" href="' + STORE_URL + '" rel="noopener">Установить</a>' +
            '<button class="hc-app-promo-close" type="button" aria-label="Закрыть">&times;</button>';

        document.body.appendChild(box);
        place(box);
        window.addEventListener('resize', function () { place(box); }, { passive: true });
        requestAnimationFrame(function () { box.classList.add('open'); });
        goal('app_banner_show');

        box.querySelector('.hc-app-promo-go').addEventListener('click', function () {
            goal('app_install_click');
            remember(HIDE_WENT);
        });
        box.querySelector('.hc-app-promo-text').addEventListener('click', function () {
            remember(HIDE_WENT);
        });
        box.querySelector('.hc-app-promo-close').addEventListener('click', function () {
            goal('app_banner_close');
            remember(HIDE_CLOSED);
            box.classList.remove('open');
            setTimeout(function () { box.remove(); }, 450);
        });
    }

    function arm() {
        if (st.visits >= 2) {
            setTimeout(show, DELAY_MS);
            return;
        }
        
        
        
        document.addEventListener('change', function (e) {
            var t = e.target;
            if (t && t.closest && t.closest('.input-panel')) setTimeout(show, DELAY_MS);
        }, true);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', arm);
    } else {
        arm();
    }

})();
