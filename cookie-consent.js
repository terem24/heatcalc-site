(function() {
    
    
    
    
    
    if (window.__HC_NATIVE__) {
        window.initMetrika = function() {};
        return;
    }

    
    
    
    function reportConsent() {
        try {
            var val = localStorage.getItem('cookieConsent');
            if (val !== 'accepted' && val !== 'declined') return;
            if (localStorage.getItem('hc_noc') === '1') return;
            var v = JSON.parse(localStorage.getItem('hc_av') || 'null');
            if (!v || !v.id || !v.vid) return;
            var mark = v.id + ':' + val;
            if (localStorage.getItem('hc_cs') === mark) return;
            localStorage.setItem('hc_cs', mark);
            fetch('https://ahanbwugsmcyvrwbmtlx.supabase.co/rest/v1/rpc/visit_consent', {
                method: 'POST', keepalive: true,
                headers: { 'apikey': 'sb_publishable_gcMJ-PvJmKavObbnePFGZQ_O-pu5O2p', 'Content-Type': 'application/json' },
                body: JSON.stringify({ p_id: v.id, p_visitor: v.vid, p_value: val })
            }).catch(function() {});
        } catch (e) {}
    }
    
    setTimeout(reportConsent, 4000);
    setTimeout(reportConsent, 15000);

    
    window.initMetrika = function() {
        if (window.ymInitialized) return;
        window.ymInitialized = true;

        (function(m,e,t,r,i,k,a){
            m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
            m[i].l=1*new Date();
            for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
            k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
        })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=109490947', 'ym');

        
        
        
        var isInvoicePage = window.location.pathname.indexOf('invoice.html') !== -1;

        ym(109490947, 'init', {
            ssr: true,
            webvisor: !isInvoicePage,
            clickmap: !isInvoicePage,
            ecommerce: "dataLayer",
            referrer: document.referrer,
            url: location.href,
            accurateTrackBounce: true,
            trackLinks: true
        });
    };

    
    
    if (localStorage.getItem('cookieConsent') === 'accepted') {
        window.initMetrika();
        return;
    }

    if (localStorage.getItem('cookieConsent') === 'declined') return;

    
    window.addEventListener('DOMContentLoaded', function() {
        
        if (localStorage.getItem('cookieConsent') === 'accepted') {
            window.initMetrika();
            return;
        }

        
        var style = document.createElement('style');
        style.textContent = `
            .hc-cookie-banner {
                position: fixed;
                bottom: 24px;
                right: 24px;
                left: 24px;
                max-width: 420px;
                background: rgba(17, 24, 39, 0.95);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 16px;
                padding: 20px;
                box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2);
                color: #F3F4F6;
                font-family: 'Inter', system-ui, -apple-system, sans-serif;
                font-size: 13px;
                line-height: 1.5;
                /* Не максимальный z-index: при 2147483647 баннер оказывался выше всех
                   окон приложения и на телефонах перекрывал их нижнюю часть — кнопки
                   под ним не нажимались (диалоги подтверждения, окно входа).
                   50000000 — выше нижней мобильной навигации (10000002), поэтому
                   кнопки самого баннера работают, но ниже диалогов (99999999).
                   Окно входа (2000000) прячет баннер отдельным правилом в style.css
                   (body.auth-modal-open). */
                z-index: 50000000 !important;
                transform: translateY(40px) scale(0.95);
                opacity: 0;
                pointer-events: none;
                transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.4s ease;
            }
            .hc-cookie-banner.show {
                transform: translateY(0) scale(1);
                opacity: 1;
                pointer-events: auto;
            }
            .hc-cookie-title {
                font-weight: 700;
                font-size: 15px;
                color: #FFFFFF;
                margin-bottom: 8px;
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .hc-cookie-text {
                color: #9CA3AF;
                margin-bottom: 16px;
            }
            .hc-cookie-text a {
                color: #3B82F6;
                text-decoration: none;
                font-weight: 500;
                border-bottom: 1px dashed rgba(59, 130, 246, 0.4);
                transition: border-color 0.2s, color 0.2s;
            }
            .hc-cookie-text a:hover {
                color: #60A5FA;
                border-bottom-color: #60A5FA;
            }
            .hc-cookie-buttons {
                display: flex;
                gap: 10px;
            }
            .hc-cookie-btn {
                padding: 8px 16px;
                border-radius: 8px;
                font-weight: 600;
                font-size: 13px;
                cursor: pointer;
                border: none;
                transition: all 0.2s ease;
                flex: 1;
                text-align: center;
            }
            .hc-cookie-btn-accept {
                background: #3B82F6;
                color: #FFFFFF;
                box-shadow: 0 4px 6px -1px rgba(59, 130, 246, 0.2);
            }
            .hc-cookie-btn-accept:hover {
                background: #2563EB;
                transform: translateY(-1px);
                box-shadow: 0 6px 8px -1px rgba(59, 130, 246, 0.3);
            }
            .hc-cookie-btn-accept:active {
                transform: translateY(0);
            }
            .hc-cookie-btn-decline {
                background: rgba(255, 255, 255, 0.08);
                color: #D1D5DB;
            }
            .hc-cookie-btn-decline:hover {
                background: rgba(255, 255, 255, 0.12);
                color: #FFFFFF;
            }
            @media (max-width: 640px) {
                .hc-cookie-banner {
                    bottom: 16px;
                    right: 16px;
                    left: 16px;
                    max-width: none;
                    padding: 16px;
                }
            }

            /* Окно по центру с затемнением: пока не ответят, калькулятор не нажимается */
            .hc-cookie-overlay {
                position: fixed; inset: 0; z-index: 49999999;
                background: rgba(8, 12, 22, 0.55);
                backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px);
                opacity: 0; transition: opacity 0.3s ease;
            }
            .hc-cookie-overlay.show { opacity: 1; }
            .hc-cookie-banner, .hc-cookie-banner.show {
                top: 50%; left: 50%; right: auto; bottom: auto;
                box-sizing: border-box; width: calc(100% - 32px); max-width: 440px; max-height: 92dvh; overflow-y: auto; overflow-wrap: anywhere;
                padding: 24px;
            }
            .hc-cookie-banner { transform: translate(-50%, -46%) scale(0.96); }
            .hc-cookie-banner.show { transform: translate(-50%, -50%) scale(1); }
            .hc-cookie-banner .hc-cookie-buttons { flex-direction: column; align-items: stretch; gap: 8px; }
            .hc-cookie-banner .hc-cookie-btn-accept { padding: 14px 16px; font-size: 15px; }
            .hc-cookie-banner .hc-cookie-btn-decline {
                background: none; box-shadow: none; padding: 6px 8px; font-size: 12px; font-weight: 500;
                color: #9CA3AF; text-decoration: underline; text-underline-offset: 3px;
            }
            .hc-cookie-banner .hc-cookie-btn-decline:hover { background: none; color: #D1D5DB; }
        `;
        document.head.appendChild(style);

        
        var banner = document.createElement('div');
        banner.className = 'hc-cookie-banner';
        banner.innerHTML = `
            <div class="hc-cookie-title">
                <span>🍪</span> Помогите сделать калькулятор лучше
            </div>
            <div class="hc-cookie-text">
                Мы смотрим, какие разделы нужны, и убираем то, что мешает. Данные анонимные. <a href="/privacy-policy.html" target="_blank">Подробнее</a>
            </div>
            <div class="hc-cookie-buttons">
                <button class="hc-cookie-btn hc-cookie-btn-accept" id="hc-cookie-accept">Принять</button>
                <button class="hc-cookie-btn hc-cookie-btn-decline" id="hc-cookie-decline">Только необходимые</button>
            </div>
        `;
        var overlay = document.createElement('div');
        overlay.className = 'hc-cookie-overlay';
        document.body.appendChild(overlay);
        document.body.appendChild(banner);

        
        setTimeout(function() {
            banner.classList.add('show');
            overlay.classList.add('show');
        }, 1000);

        
        function answered() {
            try { window.dispatchEvent(new Event('hc:cookie-answered')); } catch (e) {}
        }

        
        document.getElementById('hc-cookie-accept').addEventListener('click', function() {
            localStorage.setItem('cookieConsent', 'accepted');
            banner.classList.remove('show');
            overlay.classList.remove('show');
            setTimeout(function() {
                overlay.remove();
                banner.remove();
            }, 400);
            window.initMetrika();
            reportConsent();
            answered();
        });

        
        document.getElementById('hc-cookie-decline').addEventListener('click', function() {
            localStorage.setItem('cookieConsent', 'declined');
            banner.classList.remove('show');
            overlay.classList.remove('show');
            setTimeout(function() {
                overlay.remove();
                banner.remove();
            }, 400);
            reportConsent();
            answered();
        });
    });
})();
