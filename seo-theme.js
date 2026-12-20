 
 
 
 
 
 
 
 
 
 
 
(function () {
    'use strict';

    var KEY = 'stout_save';
    var root = document.documentElement;

    function isDark() {
        return root.classList.contains('dark-mode');
    }

    
    function syncMeta(dark) {
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', dark ? '#000000' : '#F3F4F6');
    }

    function label(btn, dark) {
        var text = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
        btn.setAttribute('aria-label', text);
        btn.setAttribute('title', text);
    }

    function apply(dark) {
        root.classList.toggle('dark-mode', dark);
        
        
        if (document.body) document.body.classList.toggle('dark-mode', dark);
        syncMeta(dark);
        try {
            var saved = JSON.parse(localStorage.getItem(KEY) || 'null') || {};
            saved.darkMode = dark;
            localStorage.setItem(KEY, JSON.stringify(saved));
        } catch (e) {   }
        var btn = document.querySelector('.theme-toggle');
        if (btn) label(btn, dark);
    }

    document.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.theme-toggle') : null;
        if (!btn) return;
        apply(!isDark());
    });

    if (document.body) document.body.classList.toggle('dark-mode', isDark());
    var btn = document.querySelector('.theme-toggle');
    if (btn) label(btn, isDark());
    syncMeta(isDark());

    
    function goal(action) {
        try {
            if (localStorage.getItem('cookieConsent') === 'accepted' && typeof window.ym === 'function')
                window.ym(109490947, 'reachGoal', action, {page:location.pathname});
        } catch (_) {}
    }
    document.addEventListener('click', function(e) {
        var a=e.target.closest('a[href]');
        if(!a || a.origin!==location.origin) return;
        if(a.pathname==='/sample-heatcalc.pdf') goal('sample_pdf');
        else if(a.pathname==='/sample-heatcalc.xlsx') goal('sample_excel');
        else if(a.pathname==='/' && a.search) goal(a.classList.contains('head-link')?'article_header':'article_start');
    });
    document.addEventListener('submit', function(e) {
        if(e.target.matches('.hc-tool')) goal('tool_start');
    },true);
    document.addEventListener('input',function(e) {
        if(e.target.closest('.hc-tool') && !document.body.dataset.toolEdited){
            document.body.dataset.toolEdited='1';
            goal('tool_edit');
        }
    });
    
    try {
        var vp = document.createElement('script');
        vp.src = '/visit_pages.js?v=1.2';
        vp.async = true;
        document.head.appendChild(vp);
    } catch (e) { }
})();
