

window.ClientLinks = (() => {
    'use strict';
    const clean = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g,' ');
    const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const time = v => v ? new Date(v).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}) : '—';
    const money = n => Math.round(Number(n)||0).toLocaleString('ru-RU')+' ₽';
    const labels = {sent:'Опубликовано',confirmed:'Согласовано',invoice_requested:'Запрошен счёт',
        needs_revision:'Нужны правки',refresh_requested:'Запрошено обновление'};
    const binding = app => {
        const c=app.objectDetails(), s=app.state;
        return {kind:app.isFlat()?'flat':'house', address:clean(c.address), client:clean(c.client),
            phone:clean(c.phone).replace(/\D/g,'').replace(/^8(?=\d{10}$)/,'7'),
            city:clean(s.selectedCity?.name || s.projectAddress?.city), project:clean(s.projectName)};
    };
    const identical = (a,b) => !!a && !!b && Object.keys(a).length===Object.keys(b).length &&
        Object.keys(a).every(k=>a[k]===b[k]);
    function reason(link, b, info) {
        if (!link || !link.current.revision || !link.binding) return 'У прежней ссылки нет данных для сверки объекта.';
        if (!link.available) return 'Доступ по прежней ссылке закрыт.';
        if (!identical(link.binding,b)) return 'Изменились заказчик, название, адрес или тип объекта.';
        const base=link.history.at(-1)||link.current;
        const diff=Math.abs(Number(base.area)-Number(info.area))*100;
        if (!(base.area>0 && info.area>0) || diff>base.area*30 ||
            (diff>base.area*20 && (Number(base.floors)!==Number(info.floors) ||
             (base.windows>0 && Math.abs(base.windows-info.windows)*100>base.windows*40))))
            return 'Параметры дома отличаются от первого КП ('+base.area+' м² → '+info.area+' м²).';
        return '';
    }
    function url(id) {
        if(!app.isValidUUID(id)) throw Error('Некорректная ссылка');
        return (HC_LOCAL_DEV ? location.origin : 'https://heatcalc.ru')+'/invoice.html?id='+id;
    }
    async function rpc(name,args) {
        if(typeof navigator!=='undefined' && navigator.onLine===false) throw Error('Для защищённой ссылки нужен интернет. Сохраните расчёт и повторите публикацию после подключения.');
        const request=supabaseClient.rpc(name,args);
        const signal=typeof AbortSignal!=='undefined' && AbortSignal.timeout?.(25000);
        const {data,error}=await (signal && request.abortSignal ? request.abortSignal(signal) : request);
        if(error) {
            if(name==='kp_choices_ready') throw Error('Сервис выбора комплектации недоступен. Ссылка не создана.');
            if(/kp_(stale|other|conflict)/.test(error.message)) throw Error('Данные ссылки изменились. Проверьте историю в «Объектах» и создайте отдельную ссылку.');
            throw Error('Не удалось выполнить действие. Проверьте соединение и обновите историю ссылок.');
        }
        return data;
    }
    const list=calc=>rpc('kp_links',{p_calc:String(calc)});
    
    function panel(title,body,actions) {
        const node=document.createElement('dialog');
        node.className='kp-link-panel';
        node.setAttribute('aria-label',title);
        node.innerHTML='<header><strong>'+esc(title)+'</strong><button type="button" aria-label="Закрыть" data-command="close">×</button></header>'+
            '<main>'+body+'</main><footer>'+actions+'</footer>';
        document.body.appendChild(node);
        node.addEventListener('close',()=>node.remove(),{once:true});
        node.showModal();
        return node;
    }
    const button=(cmd,title,main=false)=>'<button type="button" data-command="'+cmd+'"'+(main?' class="primary"':'')+'>'+esc(title)+'</button>';
    async function choose(link,b,info,links) {
        const why=reason(link,b,info), current=link?.current;
        const desc=why ? esc(why)+' Прежнее КП останется без изменений.' :
            'Обновляйте прежнюю ссылку только для того же заказчика и объекта. Все, у кого есть этот адрес, увидят новые цены и состав. Прежняя версия сохранится в истории.';
        const before=current && link.available ? '<section><b>У клиента сейчас · КП '+esc(current?.version||'—')+'</b><p>'+summary(current)+'</p></section>' : '';
        const after='<section><b>Публикуете</b><p>'+esc(info.projectName)+' · '+esc(info.area)+' м² · этажей '+esc(info.floors)+'</p></section>';
        const other=links.map((l,i)=>l===link || reason(l,b,info) ? '' :
            '<article><b>Ссылка '+(links.length-i)+' · КП '+esc(l.current.version)+'</b><p>'+summary(l.current)+'</p>'+
            button('previous-'+i,'Обновить для того же заказчика')+'</article>').join('');
        const matches=other?'<details><summary>Другие подходящие ссылки</summary><p>Обновление будет видно всем получателям выбранной ссылки.</p>'+other+'</details>':'';
        const d=panel(why&&!matches?'Нужна отдельная ссылка':'Кому предназначено КП?',before+after+'<p>'+desc+'</p>'+matches,
            button('cancel','Отмена')+button('new','Создать отдельную ссылку',true)+
            (why?'':button('update','Тот же заказчик и объект — обновить ссылку '+(links.length-links.indexOf(link)))));
        d.onclick=e=>{ const cmd=e.target.closest('button')?.dataset.command; if(cmd)d.close(cmd); };
        return new Promise(resolve=>d.addEventListener('close',()=>resolve(d.returnValue),{once:true}));
    }
    async function publish(app,payload,b,stamp) {
        const info=payload.object_info;
        const state=app.state,prev=state.shared_invoice_id;
        const links=await list(info.sequence_id);
        let link=links.find(l=>l.id===prev);
        let answer=prev||links.length ? await choose(link,b,info,links) : 'new';
        if(/^previous-\d+$/.test(answer)){
            link=links[Number(answer.slice(9))];
            answer='update';
        }
        if(!['new','update'].includes(answer))return null;
        if(app.state!==state || app.state.shared_invoice_id!==prev || !identical(binding(app),b) ||
            String(app.state.calc_id)!==String(info.sequence_id)||Number(app.state.area)!==Number(info.area)||
            Number(app.state.floors)!==Number(info.floors) || Number(app.state.win||0)!==Number(info.windows||0)) throw Error('Расчёт изменился. Повторите публикацию.');
        if(answer==='update' && reason(link,b,info))throw Error('Создайте отдельную ссылку.');
        stamp();
        if(answer==='update') {
            await rpc('kp_publish',{p_id:link.id,p_revision:link.current.revision,p_payload:payload,p_binding:b});
            return link.id;
        }
        const id=app.generateCustomInvoiceId();
        await rpc('kp_create',{p_id:id,p_payload:payload,p_binding:b});
        return id;
    }
    
    async function shareChoices(app,choices,days,stillCurrent) {
        if (app.freeQuoteMode() || !app.canUseAnalog() || !app.checkAccess('base') || !app.checkAccess('pro-brand')) return;
        const user = window.Telegram?.WebApp?.initDataUnsafe?.user || app.state.tgUser;
        if (!user?.first_name || !app.isPhoneFilled(user.phone) || !user.city || !user.email?.includes('@')) {
            await app.alert('Для ссылки заполните имя, город, телефон и почту в профиле.');
            return app.showProfileModal();
        }
        const s = app.state;
        if (!s.projectName?.trim()) {
            const name = await app.prompt('Введите название объекта для клиента', '');
            if (!name?.trim()) return;
            app.setProjectName(name.trim());
            app.syncUI();
        }
        if (!(await app.sendLimitOk())) return;
        const withWorks = choices.some(c => c.works.length);
        if (withWorks && (!app.canUseWorks() || app.kpWorksLocked())) return app.kpWorksLockedInfo();
        if (!s.calc_id) app.ensureCalcId(true);
        const b = binding(app);
        function check() {
            if (s !== app.state || !identical(binding(app),b) || !app.canUseAnalog() || app.freeQuoteMode() ||
                (withWorks && (!app.canUseWorks() || app.kpWorksLocked())) || !stillCurrent())
                throw Error('Изменилась смета или доступ. Откройте сравнение повторно.');
        }
        check();
        if (!await rpc('kp_choices_ready',{})) throw Error('Сравнение по ссылке пока недоступно.');
        const now = new Date();
        if (!Number.isInteger(days) || days < 0 || days > app.INVOICE_VALID_DAYS_MAX) throw Error('Проверьте срок действия цен.');
        const info = {
            projectName:s.projectName, sequence_id:s.calc_id, building_kind:b.kind, area:s.area, floors:s.floors,
            windows:s.win, res:s.res, mat:s.mat, power:app.getHouseHeatLoss(), region:s.selectedCity?.name || '—',
            showSku:!!s.showSku, fullNames:true, date:now.toLocaleDateString('ru-RU'), sent_at:now.toISOString(),
            valid_days:days, valid_until:days ? new Date(+now + days*86400000).toISOString() : null
        };
        const manager = { name:app.formatShortName(user), phone:user.phone, email:user.email, city:user.city,
            customCompany:app.effectiveCompanyDetails() };
        const first=choices[0];
        const items={equipment:first.equipment,works:first.works,choices};
        let observation;
        const id=await publish(app,{object_info:info,manager_info:manager,items,totals:first.totals},b,()=>{
            check();
            info.kp_version=app.stampKpVersion('link') || null;
            observation=window.AntiFraud?.captureLink?.(app,items.equipment,true,withWorks);
        });
        if(!id)return;
        if (observation) window.AntiFraud?.recordExport?.(supabaseClient,observation);
        if (s!==app.state || s.calc_id!==info.sequence_id || !identical(b,binding(app))) {
            return app.alert('Ссылка сохранена в истории исходного объекта.');
        }
        s.shared_invoice_id=id;
        app.capturePriceSnapshot();
        app.saveState();
        app.queueCloudSave(JSON.parse(JSON.stringify(s)),app.lastEqSum||0,app.lastWorksSum||0);
        app.logInvoiceEvent('sent',{shared_invoice_id:id,channel:'link',kp_version:info.kp_version});
        const link=url(id);
        const msg=app.clientShareMessage({kp:app.kpNumber(),project:info.projectName,url:link,
            validUntil:info.valid_until,name:manager.name,phone:manager.phone})+
            '\nСравните комплектации, выберите подходящую и подтвердите её на странице КП.';
        let copied=false;
        try { await app.copyToClipboard(msg); copied=true; } catch {}
        app.showClientShareMessage('Сравнение по ссылке',copied?'Сообщение скопировано. Отправьте его заказчику.':
            'Скопируйте сообщение для заказчика.',msg,link);
    }
    function summary(v) {
        const selection=v.choice ? 'Выбрано «'+esc(v.choice)+'» · ' : v.options ? 'Вариантов — '+esc(v.options)+' · базовая цена · ' : '';
        return selection+esc(v.name||'Объект')+' · '+esc(v.area)+' м² · этажей '+esc(v.floors||1)+' · '+
            money(v.sum??(Number(v.equipment||0)+Number(v.works||0)));
    }
    function historyRow(v,index,link) {
        const label=Object.prototype.hasOwnProperty.call(labels,v.status)?labels[v.status]:'Опубликовано';
        return '<article><b>КП '+esc(v.version||'—')+(index===0?' · текущая':'')+'</b> · '+esc(label)+
            '<p>'+summary(v)+'</p><small>'+time(v.sent||v.saved)+' · Последний просмотр '+time(v.viewed)+'</small>'+
            '<nav>'+button('details-'+index,'Состав КП')+(index&&link.available?button('restore-'+index,'Восстановить'):'')+'</nav></article>';
    }
    async function details(link,v) {
        const s=await rpc('kp_snapshot',{p_id:link.id,p_revision:v.revision});
        if(!s)throw Error('Версия недоступна.');
        const group=(title,rows)=>Array.isArray(rows)&&rows.length ?
            '<h4>'+title+'</h4>'+rows.filter(x=>x&&!x.isOpt).map(x=>'<article>'+esc(x.name||x.title||x.id||'Позиция')+
             ' × '+esc(x.q??x.qty??x.quantity??1)+' · '+money(x.sum??x.total??Number(x.price||0)*(x.q??x.qty??1))+'</article>').join(''):'';
        const d=panel('КП '+(v.version||'—'),'<p>'+summary(v)+'</p><p>'+esc(labels[v.status]||'')+' '+esc(s.object_info?.client_comment||'')+'</p>'+
            (s.items?.choices ? '<h4>Комплектации</h4>'+s.items.choices.map((o,i)=>'<details><summary>'+esc(o.name)+' · '+money(o.totals.grandTotal)+(s.object_info.choice_index===i?' · Выбор клиента':'')+'</summary>'+group('Оборудование',o.equipment)+group('Монтаж',o.works)+'</details>').join('') : group('Оборудование',s.items?.equipment)+group('Монтаж',s.items?.works)),button('close','Назад'));
        d.onclick=e=>{if(e.target.closest('button'))d.close()};
    }
    async function manage(estimate,calc) {
        if(!calc)return app.cloudRowAction(estimate,'share');
        let links;
        try {links=await list(calc)} catch(e){return app.alert(e.message)}
        const cards=links.map((link,i)=>{
            const state=link.disabled?'Отключена':!link.available?'Срок истёк':link.expires?'Открыта до '+time(link.expires):'Открыта';
            return '<section data-link="'+i+'"><b>Ссылка '+(links.length-i)+' · '+state+'</b>'+
                (link.binding?'':'<p>Прежний формат. Содержимое зафиксировано.</p>')+
                '<nav>'+(link.available?button('open','Открыть')+button('copy','Копировать ссылку')+button('message','Копировать сообщение'):'')+
                button('switch',link.disabled?'Включить':'Отключить')+'</nav>'+
                '<details><summary>Срок доступа</summary><p>После указанного времени ссылка перестанет открываться. Срок показа цен задаётся отдельно.</p>'+
                '<input type="datetime-local" aria-label="Доступ до"><nav>'+button('until','Установить срок')+button('forever','Снять срок')+'</nav></details>'+
                historyRow(link.current,0,link)+(link.history.length?'<details><summary>История версий · '+link.history.length+'</summary>'+
                link.history.map((v,j)=>historyRow(v,j+1,link)).join('')+'</details>':'')+'</section>';
        }).join('');
        const d=panel('Ссылки и версии КП № '+String(calc),cards||'<p>Для этой сметы ещё нет клиентских ссылок.</p>',
            button('close','Закрыть')+(estimate?button('publish','Подготовить КП',true):''));
        d.onclick=async e=>{
            const btn=e.target.closest('button');if(!btn||d.busy)return;
            const cmd=btn.dataset.command;
            if(cmd==='close')return d.close();
            if(cmd==='publish'){d.close();return app.cloudRowAction(estimate,'share')}
            const card=btn.closest('[data-link]'),link=links[Number(card.dataset.link)];
            d.busy=true;btn.disabled=true;
            try {
                const [action,i]=cmd.split('-'),v=[link.current,...link.history][Number(i)];
                if(action==='open')return window.open(url(link.id)+'&preview=1','_blank','noopener');
                if(action==='copy'){await app.copyToClipboard(url(link.id));btn.textContent='Скопировано';return}
                if(action==='message'){
                    const snap=await rpc('kp_snapshot',{p_id:link.id,p_revision:link.current.revision});
                    if(!snap)throw Error('Обновите список ссылок.');
                    const obj=snap.object_info, mgr=snap.manager_info||{};
                    const msg=app.clientShareMessage({kp:String(calc)+(obj.kp_version?'-'+obj.kp_version:''),
                        project:obj.projectName,url:url(link.id),validUntil:obj.valid_until,name:mgr.name,phone:mgr.phone});
                    await app.copyToClipboard(msg);btn.textContent='Скопировано';return;
                }
                if(action==='details')return await details(link,v);
                if(action==='restore') {
                    if(!confirm('Снова показать КП '+v.version+' по этой ссылке? Текущий вариант сохранится в истории. Согласование потребуется заново.'))return;
                    await rpc('kp_publish',{p_id:link.id,p_revision:link.current.revision,p_payload:null,p_binding:null,p_restore:v.revision});
                } else {
                    let until=link.expires,disabled=link.disabled;
                    if(action==='until'){
                        const dt=new Date(card.querySelector('input').value);
                        if(!(dt>Date.now()))throw Error('Выберите дату и время в будущем.');
                        until=dt.toISOString();
                    } else if(action==='forever')until=null;
                    else if(action==='switch')disabled=!disabled;
                    else return;
                    if(!confirm(disabled?'Закрыть доступ по ссылке? Сохранённые клиентом копии останутся у него.':'Применить настройки доступа для всех, у кого есть эта ссылка?'))return;
                    await rpc('kp_access',{p_id:link.id,p_disabled:disabled,p_until:until});
                }
                d.close();await manage(estimate,calc);
            }catch(err){alert(err.message)}finally{d.busy=false;btn.disabled=false}
        };
    }
    
    async function printable(app) {
        const s=app.state;
        try {
            const row=(await list(s.calc_id)).find(l=>l.id===s.shared_invoice_id);
            return !!row?.available && !row.current.options && !!row.current.revision && identical(binding(app),row.binding) &&
                Number(row.current.version)===Number(s.kpVersion) && Number(row.current.area)===Number(s.area) &&
                Number(row.current.floors)===Number(s.floors) && Number(row.current.windows)===Number(s.win);
        } catch {return false}
    }
    return {manage,publish,shareChoices,binding,reason,identical,printable};
})();
