 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
(function () {

    var STORE_URL = 'https://www.rustore.ru/catalog/app/ru.heatcalc.app';
    var KEY = 'hc_rate';
    var START_MS = 20000;         
    var AGAIN_MS = 180 * 864e5;   
    var AGAIN_PDF = 3;            

    if (!window.__HC_NATIVE__) return;

    var st;
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
    if (!st || typeof st !== 'object') st = { pdfs: 0, askedAt: 0, done: false, pending: false };

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { }
    }

    
    
    
    function ask() {
        var overlay = document.createElement('div');
        overlay.className = 'calc-dialog-overlay';

        var card = document.createElement('div');
        card.className = 'calc-dialog-card';

        var title = document.createElement('h3');
        title.className = 'calc-dialog-title';
        title.innerText = 'Оцените приложение';
        card.appendChild(title);

        var msg = document.createElement('p');
        msg.className = 'calc-dialog-message';
        msg.innerText = 'Смета готова. Если приложение пригодилось, поставьте оценку в RuStore — '
            + 'по ней его находят другие монтажники. Это минута.';
        card.appendChild(msg);

        var btns = document.createElement('div');
        btns.className = 'calc-dialog-buttons';

        var later = document.createElement('button');
        later.className = 'calc-dialog-btn calc-dialog-btn-cancel';
        later.innerText = 'Не сейчас';
        later.onclick = function () {
            st.askedAt = Date.now();
            st.pdfs = 0;
            save();
            close();
        };

        var go = document.createElement('button');
        go.className = 'calc-dialog-btn calc-dialog-btn-confirm';
        go.innerText = 'Оценить';
        go.onclick = function () {
            st.done = true;
            save();
            close();
            
            
            
            location.href = STORE_URL;
        };

        btns.appendChild(later);
        btns.appendChild(go);
        card.appendChild(btns);
        overlay.appendChild(card);
        document.body.appendChild(overlay);
        setTimeout(function () { overlay.classList.add('active'); }, 10);

        function close() {
            overlay.classList.remove('active');
            setTimeout(function () { overlay.remove(); }, 200);
        }
    }

    
    
    
    
    document.addEventListener('hc:pdf-done', function () {
        st.pdfs = (st.pdfs || 0) + 1;
        st.pending = true;
        save();
    });

    
    if (st.pending && !st.done) {
        var ready = true;
        if (st.askedAt) {
            
            
            if (Date.now() - st.askedAt < AGAIN_MS) ready = false;
            if (st.pdfs < AGAIN_PDF) ready = false;
        }
        if (ready) {
            setTimeout(function () {
                st.pending = false;
                save();
                ask();
            }, START_MS);
        }
    }

})();
