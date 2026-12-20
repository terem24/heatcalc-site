 
(function () {
  'use strict';
  function buildCtx(s,items) {
    const loops=[];
    if (s.tp) loops.push(['SR','Напольное отопление']);
    if (s.rad) loops.push(['SR','Радиаторное отопление']);
    if (s.indirect) loops.push(['CSR','Подпитка и нагрев бойлера']);
    else if (s.elWh || (s.water && s.gas && s.gas.circuits === 2)) loops.push(['DC','Горячая и холодная вода']);
    if (!loops.length) loops.push(['SR','Отопление']);
    const gasCount = s.gas ? s.gas.count || 1 : 0, elCount = s.el ? s.el.count || 1 : 0;
    const wall=window.boilerWall;
    const first = re => (items || []).find(i=>re.test(i.name)) || null;
    return {loops, id:loops.map(l=>l[0]).join(''),gasCount,elCount,
      hydro:!!(s.hydro && !s.hydro.buffer),
      indirect:wall && s.indirect ? wall.boilerTankSize(s.indirect.vol,s.indirect.wall) :
        wall && s.elWh ? wall.elWhSize(s.elWh.vol) : s.indirect || s.elWh,
      tankH:wall && wall.tankSize(s.tankHeating),tankD:wall && wall.tankSize(s.tankDhw),
      sep:gasCount+elCount>1 ? {air:first(/^Сепаратор воздуха/i),slime:first(/^Сепаратор шлама/i)} : null};
  }
  function sheets(scheme,items,opts) {
    if (!scheme) return [];
    opts=opts || {};
    const S=window.projectSheets, result=[], ctx=buildCtx(scheme,items);
    const fmt=opts.num || String;
    function add(view,side,title,lines) {
      
      if (!view || typeof view.url!=='string') return;
      const front=/^img\/nodes3d\/boiler_front_(SR|CSR|DC|SRCSR|SRDC|SRSR|SRSRCSR|SRSRDC)_front\.jpg$/.exec(view.url);
      if (side==='dhw' ? view.url!=='img/nodes3d/boiler_dhw_front.jpg' : !front) return;
      const txt=(x,y,t,size,bold)=>S.text(x,y,t,{size,weight:bold?'bold':null,fill:bold?'#006f70':'#16344a'});
      const body=[
        '<image x="18" y="27" width="247" height="242" preserveAspectRatio="xMidYMid meet" href="'+view.url+'"/>',
        '<path d="M274 29V268" style="stroke:#b6ced2;stroke-width:.35"/>',
        txt(286,45,'ОБЪЁМНАЯ МОДЕЛЬ',3.3,true),
        txt(286,60,side==='dhw'?'Горячая вода':'Котловой контур',6,true),
        txt(286,81,'Состав системы по расчёту',4.2,true),
        ...lines.map((l,i)=>txt(286,94+i*11,String(i+1).padStart(2,'0')+'    '+l,3.8)),
        txt(286,227,'Перед монтажом',4.2,true),
        txt(286,238,'Вид иллюстрирует принцип компоновки.',3.6),
        txt(286,245,'Модели и количество приборов указаны',3.6),
        txt(286,252,'в спецификации. Размеры и зазоры сверьте',3.6),
        txt(286,259,'с паспортами и планом помещения.',3.6)
      ].join('');
      result.push({title,svg:S.sheet({title,code:opts.code,sheet:fmt((opts.sheetStart||1)+result.length),body})});
    }
    const group=opts.front || {};
    const view=group.url ? group : group[ctx.id];
    const lines=ctx.loops.map(l=>l[1]);
    if (scheme.gas) lines.unshift('Газовый котёл');
    if (scheme.el) lines.unshift('Электрический котёл');
    add(view,'front','Котельная   /   3D-вид со стороны котлов',lines);
    if (scheme.indirect) add(opts.frontDhw,'dhw','Котельная   /   3D-вид со стороны бойлера',
      ['Бойлер косвенного нагрева'].concat(scheme.recirc?['Рециркуляция ГВС']:[]));
    return result;
  }
  window.projectLayout={sheets,buildCtx};
})();
