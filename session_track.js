 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
window.SessionTrack = {

    KEY: 'hc_visit',                 
    GAP_MS: 30 * 60 * 1000,          
    IDLE_MS: 2 * 60 * 1000,          
    TICK_MS: 5000,                   
    FLUSH_SEC: 120,                  

    lastAct: 0,
    token: null,
    uid: null,                       
    authKnown: false,                
    started: false,

    init: function () {
        if (this.started) return;
        this.started = true;
        this.lastAct = Date.now();

        const touch = () => { this.lastAct = Date.now(); };
        ['mousedown', 'keydown', 'wheel', 'touchstart', 'scroll', 'mousemove'].forEach(ev => {
            window.addEventListener(ev, touch, { passive: true });
        });

        setInterval(() => this.tick(), this.TICK_MS);

        
        
        
        
        const edit = e => {
            if (!e.isTrusted || !e.target?.closest?.('.input-panel')) return;
            if (e.type === 'click' && !e.target.closest('.step-btn')) return;
            if (e.type === 'input' && !e.target.isContentEditable && e.target.type !== 'range') return;
            if (e.type !== 'input') this.screen('params');
            this.calcUsed();
            clearTimeout(this._resultTimer);
            const uid=this.uid;
            this._resultTimer=setTimeout(()=>{
                if(this.uid===uid && window.HCPath && window.app?.state?.tgUser) window.HCPath.used();
            },600);
        };
        for (const event of ['change', 'input', 'click']) document.addEventListener(event, edit, true);
        
        
        document.addEventListener('click', (e) => {
            const t = e.target;
            const item = t && t.closest ? t.closest('.lk-rail-item[data-rail]') : null;
            if (item) this.screen('lk:' + item.getAttribute('data-rail'));
        }, true);

        
        
        
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.flush(true); else this.lastAct = Date.now();
        });
        
        window.addEventListener('pagehide', () => this.flush(true));

        
        
        this.refreshToken();
        
        try {
            if (typeof supabaseClient !== 'undefined' && supabaseClient) {
                supabaseClient.auth.onAuthStateChange((event, session) => this.onAuth(session));
            }
        } catch (e) { }
    },

     
 
 
 
 
 
 
 
 
 
 
 
 
 
    onAuth: function (session) {
        const uid = (session && session.user && session.user.id) || null;
        if (this.authKnown && this.uid && uid !== this.uid) {
            this.flush(true);
            try { localStorage.removeItem(this.KEY); } catch (e) { }
        }
        if (this.uid !== uid) { this._calcUid = null; this._flushCalc = false; }
        this.uid = uid;
        this.token = (session && session.access_token) || null;
        this.authKnown = true;
    },

    

    newVisit: function (now) {
        return { id: this.uuid(), uid: this.uid, start: now, beat: now, sec: 0, sent: 0, screens: {} };
    },

    
    
    load: function (now, create) {
        let v = null;
        try { v = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { v = null; }
        
        
        
        const foreign = !!(v && v.uid && this.uid && v.uid !== this.uid);
        const stale = !v || !v.id || foreign || !(now - (v.beat || 0) < this.GAP_MS);
        if (stale) return create ? this.newVisit(now) : null;
        if (!v.screens || typeof v.screens !== 'object') v.screens = {};
        if (!v.uid && this.uid) v.uid = this.uid;          
        return v;
    },

    save: function (v) {
        try { localStorage.setItem(this.KEY, JSON.stringify(v)); } catch (e) { }
    },

    uuid: function () {
        if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        });
    },

    

    tick: function () {
        const now = Date.now();
        if (document.hidden) return;
        if (!this.authKnown) return;                        
        if (now - this.lastAct > this.IDLE_MS) return;      
        const v = this.load(now, true);
        v.sec += Math.round(this.TICK_MS / 1000);
        v.beat = now;
        this.save(v);
        
        
        if (this.token && v.uid === this.uid) this.reportDevice(v.id, this.token);
        if (this._flushCalc || v.sec - (v.sent || 0) >= this.FLUSH_SEC) {
            this._flushCalc = false;
            this.flush(false);
        }
    },

    calcUsed: function () {
        if (!this.uid || !this.token || this._calcUid === this.uid) return;
        this._calcUid = this.uid;
        this.screen('calc_used');
        this._flushCalc = true;
    },

     
 
 
 
 
 
 
 
    screen: function (name) {
        if (!name) return;
        const now = Date.now();
        this.lastAct = now;
        const v = this.load(now, true);
        const key = String(name).slice(0, 40);
        v.screens[key] = (v.screens[key] || 0) + 1;
        v.beat = now;
        this.save(v);
    },

    

    refreshToken: function () {
        try {
            if (typeof supabaseClient === 'undefined' || !supabaseClient) return Promise.resolve(null);
            return supabaseClient.auth.getSession().then(({ data }) => {
                this.onAuth(data && data.session);
                return this.token;
            }).catch(() => null);
        } catch (e) { return Promise.resolve(null); }
    },

     
 
 
 
 
 
    deviceId: function () {
        try {
            let id = localStorage.getItem('hc_device_id');
            if (id && /^[A-Za-z0-9_-]{8,64}$/.test(id)) return id;
            const a = new Uint8Array(16);
            (window.crypto || window.msCrypto).getRandomValues(a);
            id = Array.prototype.map.call(a, b => ('0' + b.toString(16)).slice(-2)).join('');
            localStorage.setItem('hc_device_id', id);
            return id;
        } catch (e) { return null; }
    },

     
    reportDevice: async function (visitId, token) {
        if (!token || !visitId || this._devSent === visitId || this._devPending === visitId) return;
        if (this._devFailed === visitId && Date.now() < this._devRetryAt) return;
        const did = this.deviceId();
        if (!did) return;
        this._devPending = visitId;
        try {
            const r = await fetch(supabaseUrl + '/rest/v1/rpc/record_device', {
                method: 'POST',
                keepalive: true,
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': supabaseKey,
                    'Authorization': 'Bearer ' + token
                },
                body: JSON.stringify({
                    p_visit: visitId,
                    p_device_id: did,
                    p_device: (typeof app !== 'undefined' && app.getDeviceName) ? app.getDeviceName() : null
                })
            });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            if (this._devPending === visitId) this._devSent = visitId;
        } catch (e) {
            if (this._devPending === visitId) {
                this._devFailed = visitId;
                this._devRetryAt = Date.now() + 30000;
            }
        } finally {
            if (this._devPending === visitId) this._devPending = null;
        }
    },

     
 
 
 
 
 
 
 
    flush: function (final) {
        const now = Date.now();
        const v = this.load(now, false);
        if (!v || (!this._flushCalc && (v.sec <= 0 || v.sec === (v.sent || 0)))) return;

        const send = (token) => {
            if (!token) return;                                  
            if (v.uid && v.uid !== this.uid) return;              
            const body = JSON.stringify({
                p_visit: v.id,
                p_sec: v.sec,
                p_screens: v.screens || {},
                p_device: (typeof app !== 'undefined' && app.getDeviceName) ? app.getDeviceName() : null
            });
            fetch(supabaseUrl + '/rest/v1/rpc/record_visit', {
                method: 'POST',
                keepalive: true,
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': supabaseKey,
                    'Authorization': 'Bearer ' + token
                },
                body: body
            }).then(r => {
                if (!r.ok) return;
                
                
                const cur = this.load(Date.now(), false);
                if (cur && cur.id === v.id) { cur.sent = v.sec; this.save(cur); }
            }).catch(() => { });
            this.reportDevice(v.id, token);
        };

        if (final) send(this.token);
        else this.refreshToken().then(send);
    }
};

document.addEventListener('DOMContentLoaded', function () {
    try { window.SessionTrack.init(); } catch (e) { console.warn('[SessionTrack]', e && e.message); }
});
