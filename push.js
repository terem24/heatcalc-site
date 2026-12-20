









const appPush = {

    _ready: false,
    _lastToken: null,

    plugin: function () {
        const cap = window.Capacitor;
        return (cap && cap.Plugins && cap.Plugins.PushNotifications) || null;
    },

    isNative: function () {
        const cap = window.Capacitor;
        return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform() && this.plugin());
    },

    
    init: async function () {
        if (!this.isNative() || this._ready) return;
        const push = this.plugin();

        try {
            
            
            
            if (push.createChannel) {
                await push.createChannel({
                    id: 'heatcalc',
                    name: 'Сообщения и статусы смет',
                    description: 'Ответы клиентов, сообщения менеджера, объявления',
                    importance: 4,
                    visibility: 1
                });
            }

            
            
            let perm = await push.checkPermissions();
            if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
                perm = await push.requestPermissions();
            }
            if (perm.receive !== 'granted') {
                console.log('[push] уведомления не разрешены пользователем');
                return;
            }

            push.addListener('registration', (t) => {
                this._lastToken = t && t.value;
                this.saveToken(this._lastToken);
            });

            push.addListener('registrationError', (err) => {
                
                
                console.warn('[push] не удалось зарегистрировать устройство:', err);
            });

            
            push.addListener('pushNotificationActionPerformed', () => {
                this.openFor();
            });

            
            
            
            
            
            
            supabaseClient.auth.onAuthStateChange((event) => {
                if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
                    if (this._lastToken) this.saveToken(this._lastToken);
                }
            });

            await push.register();
            this._ready = true;
        } catch (e) {
            console.warn('[push] инициализация не удалась:', e);
        }
    },

    
    
    
    
    
    
    openFor: function () {
        try {
            if (!window.app) return;
            const show = () => { if (typeof app.openMessagesCenter === 'function') app.openMessagesCenter(); };
            if (typeof app.fetchNotifications === 'function') {
                
                
                Promise.resolve(app.fetchNotifications()).then(show).catch(show);
            } else {
                show();
            }
        } catch (e) {
            console.warn('[push] не удалось открыть раздел:', e);
        }
    },

    saveToken: async function (token) {
        if (!token || typeof supabaseClient === 'undefined') return;
        try {
            const { data: { session } } = await supabaseClient.auth.getSession();
            if (!session || !session.user) return;

            const { data: uRow } = await supabaseClient
                .from('users').select('id').eq('auth_user_id', session.user.id).maybeSingle();
            if (!uRow) return;

            
            
            
            const { error } = await supabaseClient.from('push_tokens').upsert({
                user_id: uRow.id,
                auth_user_id: session.user.id,
                token: token,
                platform: 'android',
                updated_at: new Date().toISOString()
            }, { onConflict: 'token' });

            if (error) console.warn('[push] адрес устройства не сохранён:', error.message);
        } catch (e) {
            console.warn('[push] адрес устройства не сохранён:', e);
        }
    },

    
    
    forgetToken: async function () {
        if (!this._lastToken || typeof supabaseClient === 'undefined') return;
        try {
            await supabaseClient.from('push_tokens').delete().eq('token', this._lastToken);
        } catch (e) {
            console.warn('[push] адрес устройства не удалён:', e);
        }
    },

    
    
    
    
    notify: async function (reason, rowId) {
        if (!rowId || typeof supabaseClient === 'undefined') return;
        try {
            const headers = { 'Content-Type': 'application/json', apikey: supabaseKey };
            const { data: { session } } = await supabaseClient.auth.getSession();
            if (session && session.access_token) {
                headers.Authorization = 'Bearer ' + session.access_token;
            }

            
            
            await supabaseProxyFetch(supabaseUrl + '/functions/v1/send-push', {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({ reason: reason, id: String(rowId) })
            });
        } catch (e) {
            console.warn('[push] уведомление не отправлено:', e);
        }
    }
};
