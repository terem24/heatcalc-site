 
(function () {
  const dir = 'img/nodes3d/';
  let index;
  async function load() {
    if (index) return index;
    const r=await fetch(dir+'print.json');
    if (!r.ok) return {};
    return index=await r.json();
  }
  function node(key) {
    if (!index || !Object.hasOwn(index,key)) return null;
    const f=index[key].front;
    return f && f.w>0 && f.h>0 ? {url:dir+key+'_front.jpg',ratio:f.w/f.h} : null;
  }
  window.projectNodes3D={load,node};
})();
