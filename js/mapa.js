// mapa.js — Mapa de mesas del evento
// Datos (normalizados en Supabase):
//   mapa_elementos : mesas y elementos del salón (una fila por elemento)
//   invitados.mesa_id → mapa_elementos.id   (fuente de verdad del asiento)
//   invitados.mesa_asignada = espejo de solo lectura que mantiene la base de datos
const SB_URL='https://nzpujmlienzfetqcgsxz.supabase.co';
const SB_ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im56cHVqbWxpZW56ZmV0cWNnc3h6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2ODYzMzYsImV4cCI6MjA5MDI2MjMzNn0.xl3lsb-KYj5tVLKTnzpbsdEGoV9ySnswH4eyRuyEH1s';
const H={apikey:SB_ANON,Authorization:'Bearer '+SB_ANON,'Content-Type':'application/json'};
const SLUG=document.querySelector('meta[name="evento-slug"]')?.content||'boda-saul-karen', PIN='0711';
const qs=new URLSearchParams(location.search);
const MINI=qs.has('mini');
if(MINI)document.body.classList.add('mini');

const TYPES={
  mesa_redonda:{label:'Mesa',shape:'circle',w:110,h:110,color:'#5a5047',mesa:true,cap:10},
  mesa_cuadrada:{label:'Mesa',shape:'rect',w:110,h:110,color:'#5a5047',mesa:true,cap:8},
  mesa_rect:{label:'Mesa',shape:'rect',w:180,h:80,color:'#5a5047',mesa:true,cap:10},
  mesa_imperial:{label:'Mesa',shape:'rect',w:400,h:90,color:'#5a5047',mesa:true,cap:20},
  mesa_novios:{label:'Novios',shape:'rect',w:260,h:80,color:'#8a6d3b',mesa:true,cap:2},
  escenario:{label:'Escenario',shape:'rect',w:500,h:160,color:'#4b3a5c'},
  pista:{label:'Pista',shape:'rect',w:400,h:400,color:'#2d3e52',pattern:true},
  entrada:{label:'Entrada',shape:'rect',w:180,h:40,color:'#2f6b47'},
  dj:{label:'DJ',shape:'rect',w:140,h:80,color:'#3b3b5c'},
  barra:{label:'Barra',shape:'rect',w:300,h:70,color:'#5c3b3b'},
  regalos:{label:'Regalos',shape:'rect',w:160,h:70,color:'#5c4f3b'},
  dulces:{label:'Dulces',shape:'rect',w:160,h:70,color:'#5c3b55'},
  banos:{label:'Baños',shape:'rect',w:140,h:100,color:'#3b4f5c'},
  texto:{label:'Texto',shape:'none',w:200,h:50,color:'transparent'},
};
const isMesa=i=>!!TYPES[i.type]?.mesa;
const isRegular=i=>isMesa(i)&&i.type!=='mesa_novios';

let eventoId=null, items=[], loadedIds=new Set(), guests=[], edit=false, selId=null, dirty=false;
let hlKey=qs.get('mesa')||null, searchIds=new Set();
const svg=document.getElementById('svg'), world=document.getElementById('world'), itemsG=document.getElementById('items');
let view={x:0,y:0,k:1};

const norm=s=>String(s||'').trim().toLowerCase().replace(/^mesa\s*/,'');
const esperado=g=>g.asiste===false?0:(g.pases_confirmados||g.pases_asignados||0);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g,()=>(Math.random()*16|0).toString(16));
const setStatus=t=>document.getElementById('status').textContent=t;
const pct=(a,b)=>b?Math.round(a*100/b):0;

// ── Datos ──────────────────────────────────────────────────────────
const fromRow=r=>({id:r.id,type:r.tipo,label:r.etiqueta,cap:r.capacidad,ninos:r.ninos,x:r.x,y:r.y,w:r.w,h:r.h,rot:r.rot});
const toRow=i=>({id:i.id,evento_id:eventoId,tipo:i.type,etiqueta:i.label,capacidad:isMesa(i)?(i.cap||null):null,ninos:!!i.ninos,x:i.x,y:i.y,w:i.w,h:i.h,rot:i.rot||0});

async function load(){
  const r=await fetch(`${SB_URL}/rest/v1/eventos?slug=eq.${SLUG}&select=id&limit=1`,{headers:H});
  eventoId=(await r.json())[0]?.id;
  if(!eventoId){setStatus('Evento no encontrado');return;}
  const [rows]=await Promise.all([
    fetch(`${SB_URL}/rest/v1/mapa_elementos?evento_id=eq.${eventoId}&order=created_at`,{headers:H}).then(r=>r.json()),
    loadGuests(), loadCfg()]);
  items=rows.map(fromRow); loadedIds=new Set(items.map(i=>i.id));
  let propuesta=null;
  if(!items.length){ // sin mapa guardado -> propuesta automática con los datos del evento
    propuesta=defaults(); generarCon(propuesta); dirty=!MINI;
  }
  render();
  if(hlKey)focusMesa(hlKey,!MINI); else fitAll();
  if(propuesta)setStatus(`Propuesta automática: ${propuesta.n} mesas de ${propuesta.cap} para ${propuesta.base} invitados`+
    (cfg.max?'':' (según la lista; captura «Número estimado de invitados» en Datos)')+(MINI?'':' · ✏️ Editar → 💾 Guardar'));
  setInterval(async()=>{await loadGuests();render();},20000);
}
// Configuración compartida con datos.html: eventos_config(seccion='invitacion_web')
//   max_invitados    = Número estimado de invitados
//   lugares_por_mesa = Personas por mesa
let cfg={max:null,cap:null};
async function loadCfg(){
  try{
    const r=await (await fetch(`${SB_URL}/rest/v1/eventos_config?evento_id=eq.${eventoId}&seccion=eq.invitacion_web&select=datos`,{headers:H})).json();
    const d=r[0]?.datos||{};
    cfg={max:parseInt(d.max_invitados)||null,cap:parseInt(d.lugares_por_mesa)||null};
  }catch(e){}
}
async function saveCfg(max,cap){
  const campos={};
  if(max)campos.max_invitados=String(max);
  if(cap)campos.lugares_por_mesa=String(cap);
  if(!Object.keys(campos).length)return;
  const r=await fetch(`${SB_URL}/rest/v1/rpc/config_merge_campos`,{method:'POST',headers:H,body:JSON.stringify({p_evento:eventoId,p_seccion:'invitacion_web',p_campos:campos})});
  if(r.ok)cfg={max:max||cfg.max,cap:cap||cfg.cap};
}
const totalLista=()=>guests.reduce((s,g)=>s+esperado(g),0);
function sugerirMesas(base,cap,nov,capNov,nn,capN){return Math.max(0,Math.ceil(Math.max(base-nov*capNov-nn*capN,0)/cap));}
function defaults(){
  const adultos=items.filter(i=>isRegular(i)&&!i.ninos), ninos=items.filter(i=>isRegular(i)&&i.ninos), novios=items.filter(i=>i.type==='mesa_novios');
  const cap=cfg.cap||adultos[0]?.cap||10, capN=ninos[0]?.cap||8, capNov=novios[0]?.cap||2, nov=novios.length||1, nn=ninos.length;
  const base=cfg.max||totalLista();
  return {base,cap,capN,capNov,nov,nn,forma:adultos[0]?.type||'mesa_redonda',
          n:adultos.length||sugerirMesas(base,cap,nov,capNov,nn,capN)};
}
async function loadGuests(){
  const r=await fetch(`${SB_URL}/rest/v1/invitados?evento_id=eq.${eventoId}&select=id,nombre,mesa_id,mesa_asignada,pases_asignados,pases_confirmados,asiste,checkin_at,pases_llegaron&order=nombre`,{headers:H});
  guests=await r.json(); updateStatus();
}
function updateStatus(){
  const mesas=items.filter(isMesa);
  const lugares=mesas.reduce((s,i)=>s+(i.cap||0),0);
  const esp=guests.reduce((s,g)=>s+esperado(g),0);
  const asig=guests.filter(g=>g.mesa_id).reduce((s,g)=>s+esperado(g),0);
  const lleg=guests.filter(g=>g.checkin_at).reduce((s,g)=>s+(g.pases_llegaron||0),0);
  setStatus(`${mesas.length} mesas · ${lugares} lugares · sentados ${asig}/${esp} (${pct(asig,esp)}%) · llegaron ${lleg} (${pct(lleg,esp)}%)`+(dirty?' · ⚠ sin guardar':''));
}

// ── Dibujo ─────────────────────────────────────────────────────────
function stats(i){
  const gs=guests.filter(g=>g.mesa_id===i.id);
  const asig=gs.reduce((s,g)=>s+esperado(g),0), lleg=gs.reduce((s,g)=>s+(g.checkin_at?(g.pases_llegaron||0):0),0);
  return {gs,asig,lleg};
}
function render(){
  itemsG.innerHTML='';
  items.forEach(i=>{
    const T=TYPES[i.type]||TYPES.texto;
    const g=document.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('class','it'+(i.id===selId?' sel':'')+(isHl(i)?' hl':''));
    g.setAttribute('transform',`translate(${i.x},${i.y}) rotate(${i.rot||0})`);
    g.dataset.id=i.id;
    let fill=T.color, sub='', sub2='';
    if(T.mesa){
      const s=stats(i);
      fill=s.lleg&&s.lleg>=s.asig?'#2f9a55':s.lleg?'#b08d4f':(i.ninos?'#4f5f7a':T.color);
      sub=(i.ninos?'👶 ':'')+`${s.asig}/${i.cap||'?'}`+(i.cap?` · ${pct(s.asig,i.cap)}%`:'');
      if(s.asig>(i.cap||Infinity))sub='⚠ '+sub;
      if(s.lleg)sub2=`llegaron ${s.lleg}`;
    }
    let shape='';
    if(T.shape==='circle')shape=`<ellipse class="shape" rx="${i.w/2}" ry="${i.h/2}" fill="${fill}" stroke="#0006" stroke-width="2"/>`;
    else if(T.shape==='rect')shape=`<rect class="shape" x="${-i.w/2}" y="${-i.h/2}" width="${i.w}" height="${i.h}" rx="10" fill="${T.pattern?'url(#pista)':fill}" stroke="#0006" stroke-width="2"/>`;
    else shape=`<rect class="shape" x="${-i.w/2}" y="${-i.h/2}" width="${i.w}" height="${i.h}" fill="transparent" stroke="${edit?'#fff3':'none'}" stroke-dasharray="6 6"/>`;
    // arco de ocupación (asignados / lugares)
    if(T.mesa&&i.cap){
      const p=Math.min(stats(i).asig/i.cap,1), R=Math.min(i.w,i.h)/2+7, C=2*Math.PI*R;
      shape+=`<circle r="${R}" fill="none" stroke="#ffffff18" stroke-width="5"/><circle r="${R}" fill="none" stroke="${p>=1?'#2f9a55':'#c9a76a'}" stroke-width="5" stroke-dasharray="${C*p} ${C}" transform="rotate(-90)"/>`;
    }
    const fs=Math.max(14,Math.min(i.w,i.h)*0.22), rr=`transform="rotate(${-(i.rot||0)})"`;
    g.innerHTML=shape+
      `<text text-anchor="middle" dy="${sub?-fs*0.15:fs*0.35}" font-size="${T.shape==='none'?i.h*0.6:fs}" font-weight="700" fill="#f4ede4" ${rr}>${esc(i.label)}</text>`+
      (sub?`<text text-anchor="middle" dy="${fs*0.95}" font-size="${fs*0.62}" fill="#f4ede4cc" ${rr}>${sub}</text>`:'')+
      (sub2?`<text text-anchor="middle" dy="${fs*1.75}" font-size="${fs*0.55}" fill="#bff0cc" ${rr}>${sub2}</text>`:'');
    itemsG.appendChild(g);
  });
  applyView(); renderPanel(); updateStatus();
}
function matchMesa(i,key){return isMesa(i)&&(i.id===key||norm(i.label)===norm(key));}
function isHl(i){
  if(searchIds.size&&isMesa(i)) return stats(i).gs.some(g=>searchIds.has(g.id));
  return hlKey&&matchMesa(i,hlKey);
}
function drawGrid(){
  const step=Math.pow(10,Math.floor(Math.log10(150/view.k)));
  const s=step*view.k<40?step*5:step;
  const W=svg.clientWidth,Hh=svg.clientHeight;
  const x0=Math.floor((-view.x)/view.k/s)*s, y0=Math.floor((-view.y)/view.k/s)*s;
  const x1=x0+W/view.k+s, y1=y0+Hh/view.k+s;
  let d='';
  for(let x=x0;x<=x1;x+=s)d+=`M${x} ${y0}V${y1}`;
  for(let y=y0;y<=y1;y+=s)d+=`M${x0} ${y}H${x1}`;
  document.getElementById('gridG').innerHTML=`<path d="${d}" stroke="#ffffff0d" stroke-width="${1/view.k}"/>`;
}
function applyView(){world.setAttribute('transform',`translate(${view.x},${view.y}) scale(${view.k})`);drawGrid();}

// ── Navegación: zoom ilimitado + desplazamiento ────────────────────
function zoomAt(px,py,f){
  const k=Math.min(Math.max(view.k*f,1e-4),1e4);
  f=k/view.k; view.x=px-(px-view.x)*f; view.y=py-(py-view.y)*f; view.k=k; applyView();
}
function zoomBy(f){zoomAt(svg.clientWidth/2,svg.clientHeight/2,f);}
function bounds(list){
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
  list.forEach(i=>{const r=Math.max(i.w,i.h)/2;a=Math.min(a,i.x-r);b=Math.min(b,i.y-r);c=Math.max(c,i.x+r);d=Math.max(d,i.y+r);});
  return {a,b,c,d};
}
function fitTo(list,pad=40,maxK=3){
  if(!list.length)return;
  const {a,b,c,d}=bounds(list);
  const W=svg.clientWidth,Hh=svg.clientHeight, top=MINI?0:56;
  const k=Math.min((W-pad*2)/(c-a),(Hh-top-pad*2)/(d-b),maxK);
  view.k=k; view.x=W/2-(a+c)/2*k; view.y=top+(Hh-top)/2-(b+d)/2*k; applyView();
}
function fitAll(){fitTo(items);}
function focusMesa(key,zoomIn){
  hlKey=key; render();
  const it=items.find(i=>matchMesa(i,key));
  fitAll();
  if(!it)return;
  if(zoomIn){const W=svg.clientWidth,Hh=svg.clientHeight;const k=Math.max(view.k,MINI?0.7:0.9);view.k=k;view.x=W/2-it.x*k;view.y=Hh/2-it.y*k;applyView();}
  if(!MINI){selId=it.id;render();}
}

const ptrs=new Map(); let drag=null, pinch=null, moved=false;
const toWorld=(px,py)=>({x:(px-view.x)/view.k,y:(py-view.y)/view.k});
svg.addEventListener('wheel',e=>{e.preventDefault();zoomAt(e.offsetX,e.offsetY,Math.exp(-e.deltaY*0.0015));},{passive:false});
svg.addEventListener('pointerdown',e=>{
  svg.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
  moved=false;
  if(ptrs.size===2){
    const [p,q]=[...ptrs.values()];
    pinch={d:Math.hypot(p.x-q.x,p.y-q.y),cx:(p.x+q.x)/2,cy:(p.y+q.y)/2}; drag=null; return;
  }
  const el=e.target.closest('.it'); const it=el&&items.find(i=>i.id===el.dataset.id);
  if(it&&edit){const w=toWorld(e.offsetX,e.offsetY);drag={mode:'item',it,dx:w.x-it.x,dy:w.y-it.y,downId:it.id};}
  else {drag={mode:'pan',sx:e.offsetX,sy:e.offsetY,vx:view.x,vy:view.y,downId:it?.id||null};svg.classList.add('panning');}
});
svg.addEventListener('pointermove',e=>{
  if(!ptrs.has(e.pointerId))return;
  ptrs.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
  if(pinch&&ptrs.size===2){
    const [p,q]=[...ptrs.values()];
    const d=Math.hypot(p.x-q.x,p.y-q.y), cx=(p.x+q.x)/2, cy=(p.y+q.y)/2;
    view.x+=cx-pinch.cx; view.y+=cy-pinch.cy; zoomAt(cx,cy,d/pinch.d);
    pinch={d,cx,cy}; moved=true; return;
  }
  if(!drag)return;
  if(drag.mode==='pan'){
    if(Math.abs(e.offsetX-drag.sx)+Math.abs(e.offsetY-drag.sy)>4)moved=true;
    view.x=drag.vx+e.offsetX-drag.sx; view.y=drag.vy+e.offsetY-drag.sy; applyView();
  }else{
    const w=toWorld(e.offsetX,e.offsetY), snap=v=>Math.round(v/10)*10;
    drag.it.x=snap(w.x-drag.dx); drag.it.y=snap(w.y-drag.dy); moved=true; dirty=true;
    selId=drag.it.id; render();
  }
});
const up=e=>{
  ptrs.delete(e.pointerId); svg.classList.remove('panning');
  if(ptrs.size<2)pinch=null;
  if(moved&&MINI)miniMovido=true;
  if(drag&&!moved){
    if(MINI&&e.type==='pointerup')abrirCompleto();
    else if(!MINI){selId=drag.downId; hlKey=null; render();}
  }
  drag=null;
};
svg.addEventListener('pointerup',up); svg.addEventListener('pointercancel',up);
// Miniatura: si el iframe estaba oculto (p. ej. tras el PIN del escáner) se centró con tamaño 0 → re-encuadrar al hacerse visible
let miniMovido=false, ultimoW=0;
function abrirCompleto(){window.open('mapa.html'+(hlKey?'?mesa='+encodeURIComponent(hlKey):''),'_blank');}
function reencuadrar(){
  const W=svg.clientWidth; if(!W||W===ultimoW)return; ultimoW=W;
  if(MINI&&!miniMovido){ if(hlKey)focusMesa(hlKey,true); else fitAll(); } else applyView();
}
window.addEventListener('resize',reencuadrar);
if(window.ResizeObserver)new ResizeObserver(reencuadrar).observe(svg);

// ── Paneles ────────────────────────────────────────────────────────
const MESA_FORMAS=[['mesa_redonda','Redonda'],['mesa_cuadrada','Cuadrada'],['mesa_rect','Rectangular'],['mesa_imperial','Imperial'],['mesa_novios','Novios / festejados']];
const formaSel=(id,cur,onch='',sinNovios=false)=>`<select id="${id}" ${onch?`onchange="${onch}"`:''}>${MESA_FORMAS.filter(f=>!sinNovios||f[0]!=='mesa_novios').map(([v,t])=>`<option value="${v}"${v===cur?' selected':''}>${t}</option>`).join('')}</select>`;
function setForma(it,t){const T=TYPES[t];it.type=t;it.w=T.w;it.h=T.h;}

function setupPanel(){
  const d=defaults(), esp=totalLista();
  return `<div style="display:flex;justify-content:space-between;align-items:center"><b>⚙ Configurar mesas</b><button class="sec" onclick="selId=null;render()">✕</button></div>
  <p style="font-size:.8rem;opacity:.75;margin:6px 0">«Invitados estimados» y «Lugares c/u» son los mismos campos de la página Datos. Lista actual: <b>${esp}</b> personas. Nunca se borra una mesa con invitados sentados; forma y lugares se aplican a <b>todas</b> las mesas de ese tipo, tengan o no invitados.</p>
  <div class="row"><div><label>Invitados estimados</label><input id="sMax" type="number" min="0" value="${cfg.max||''}" placeholder="${esp}" oninput="sugUpd(true)"></div><div><label>Lugares c/u</label><input id="sCap" type="number" min="1" value="${d.cap}" oninput="sugUpd(true)"></div></div>
  <div class="row"><div><label>Mesas de invitados</label><input id="sN" type="number" min="0" value="${d.n}" oninput="sugUpd()"></div><div><label>Forma</label>${formaSel('sForma',d.forma,'',true)}</div></div>
  <div class="row"><div><label>Mesas de niños</label><input id="sNN" type="number" min="0" value="${d.nn}" oninput="sugUpd(true)"></div><div><label>Lugares niños</label><input id="sCapN" type="number" min="1" value="${d.capN}" oninput="sugUpd(true)"></div></div>
  <div class="row"><div><label>Mesas de novios/festejados</label><select id="sNov" onchange="sugUpd(true)"><option${d.nov===1?' selected':''}>1</option><option${d.nov===2?' selected':''}>2</option></select></div><div><label>Lugares novios c/u</label><input id="sCapNov" type="number" min="1" value="${d.capNov}" oninput="sugUpd(true)"></div></div>
  <p id="sInfo" style="font-size:.85rem;margin:8px 0"></p>
  <button style="width:100%" onclick="generar()">Aplicar</button>`;
}
function sugUpd(recalc){
  const v=id=>+document.getElementById(id).value||0;
  const esp=v('sMax')||totalLista();
  if(recalc&&v('sCap'))document.getElementById('sN').value=sugerirMesas(esp,v('sCap'),v('sNov'),v('sCapNov'),v('sNN'),v('sCapN'));
  const lug=v('sN')*v('sCap')+v('sNN')*v('sCapN')+v('sNov')*v('sCapNov');
  document.getElementById('sInfo').innerHTML=`Lugares totales: <b>${lug}</b> para ${esp} personas → ${lug>=esp?`✔ sobran ${lug-esp}`:`⚠ faltan ${esp-lug}`} (${pct(esp,lug)}% ocupación)`;
}
function nextNum(){const nums=items.filter(isMesa).map(i=>parseInt(norm(i.label))).filter(n=>!isNaN(n));return (nums.length?Math.max(...nums):0)+1;}
function slot(n){const cols=8,gap=170;return {x:(n%cols-(cols-1)/2)*gap,y:150+Math.floor(n/cols)*gap};}
function freeSlot(){for(let n=0;;n++){const p=slot(n);if(!items.some(i=>Math.abs(i.x-p.x)<60&&Math.abs(i.y-p.y)<60))return p;}}
function ajustar(lista,n,crear){
  // agrega hasta n; quita sobrantes vacías (las de número más alto primero)
  while(lista.length<n){const it=crear();items.push(it);lista.push(it);}
  const sobran=lista.slice().sort((a,b)=>(parseInt(norm(b.label))||0)-(parseInt(norm(a.label))||0));
  let quitar=lista.length-n, bloqueadas=0;
  for(const it of sobran){if(quitar<=0)break;if(stats(it).gs.length){bloqueadas++;continue;}items=items.filter(i=>i!==it);quitar--;}
  return bloqueadas&&quitar>0?quitar:0;
}
async function generar(){
  const v=id=>document.getElementById(id).value;
  const p={n:+v('sN'),cap:+v('sCap'),forma:v('sForma'),nn:+v('sNN'),capN:+v('sCapN'),nov:+v('sNov'),capNov:+v('sCapNov')};
  await saveCfg(+v('sMax')||null,p.cap||null); // mismo campo que en datos.html
  const falt=generarCon(p);
  dirty=true; selId=null; render(); fitAll();
  setStatus((falt?`⚠ ${falt} mesa(s) no se quitaron porque tienen invitados · `:'')+'Aplicado · falta 💾 Guardar');
}
function generarCon({n,cap,forma,nn,capN,nov,capNov}){
  if(!items.some(i=>i.type==='escenario'))items.push({id:uid(),type:'escenario',x:0,y:-560,w:500,h:160,rot:0,label:'Escenario'});
  if(!items.some(i=>i.type==='pista'))items.push({id:uid(),type:'pista',x:0,y:-150,w:420,h:380,rot:0,label:'Pista'});
  if(!items.some(i=>i.type==='entrada'))items.push({id:uid(),type:'entrada',x:0,y:1000,w:200,h:40,rot:0,label:'Entrada'});
  let falt=0;
  falt+=ajustar(items.filter(i=>i.type==='mesa_novios'),nov,()=>{const k=items.filter(i=>i.type==='mesa_novios').length;return {id:uid(),type:'mesa_novios',x:k?300:0,y:-410,w:260,h:80,rot:0,label:k?'Novios '+(k+1):'Novios',cap:capNov};});
  falt+=ajustar(items.filter(i=>isRegular(i)&&!i.ninos),n,()=>{const p=freeSlot(),T=TYPES[forma];return {id:uid(),type:forma,...p,w:T.w,h:T.h,rot:0,label:'Mesa '+nextNum(),cap};});
  falt+=ajustar(items.filter(i=>isRegular(i)&&i.ninos),nn,()=>{const p=freeSlot(),T=TYPES.mesa_redonda;return {id:uid(),type:'mesa_redonda',...p,w:T.w,h:T.h,rot:0,label:'Mesa '+nextNum(),cap:capN,ninos:true};});
  items.forEach(i=>{
    if(i.type==='mesa_novios')i.cap=capNov;
    else if(isRegular(i)&&i.ninos)i.cap=capN;
    else if(isRegular(i)){if(i.type!==forma)setForma(i,forma);i.cap=cap;}
  });
  return falt;
}

function renderPanel(){
  const p=document.getElementById('panel');
  if(selId==='__setup'&&!MINI){
    if(!edit){selId=null;p.style.display='none';return;}
    p.innerHTML=setupPanel();p.style.display='block';sugUpd();return;
  }
  const it=items.find(i=>i.id===selId);
  if(!it||MINI){p.style.display='none';return;}
  const T=TYPES[it.type]||TYPES.texto;
  let h=`<div style="display:flex;justify-content:space-between;align-items:center"><b>${esc(it.label)}</b><button class="sec" onclick="selId=null;render()">✕</button></div>`;
  if(edit){
    h+=`<label>Nombre</label><input value="${esc(it.label)}" onchange="upd('label',this.value)">`;
    if(T.mesa){
      h+=`<div class="row"><div><label>Forma</label>${formaSel('fSel',it.type,"cambiarForma(this.value)")}</div><div><label>Tipo</label><select onchange="upd('ninos',this.value==='1')"><option value="0">Adultos</option><option value="1"${it.ninos?' selected':''}>Niños 👶</option></select></div></div>`;
      h+=`<div class="row"><div><label>Lugares</label><input type="number" min="1" value="${it.cap||''}" onchange="upd('cap',+this.value||null)"></div></div>`;
    }
    h+=`<div class="row"><div><label>Ancho</label><input type="number" value="${it.w}" onchange="upd('w',+this.value)"></div><div><label>Alto</label><input type="number" value="${it.h}" onchange="upd('h',+this.value)"></div><div><label>Giro°</label><input type="number" step="15" value="${it.rot||0}" onchange="upd('rot',+this.value)"></div></div>`;
    h+=`<div class="row" style="margin-top:10px"><button class="sec" onclick="dup()">⧉ Duplicar</button><button class="sec" onclick="del()" style="background:#8e2525">🗑 Borrar</button></div>`;
  }
  if(T.mesa){
    const s=stats(it);
    h+=`<label>Invitados · ${s.asig}/${it.cap||'?'} lugares (${pct(s.asig,it.cap)}%) · llegaron ${s.lleg}${it.cap&&s.asig>it.cap?' · ⚠ excede lugares':''}</label>`;
    h+=s.gs.map(g=>`<div class="g"><span>${g.checkin_at?'✅':'⏳'} ${esc(g.nombre)} <small>(${esperado(g)})</small></span>${edit?`<button class="sec" onclick="asignar('${g.id}',null)">quitar</button>`:''}</div>`).join('')||'<div class="g">Sin invitados</div>';
    if(edit){
      const libres=guests.filter(g=>!g.mesa_id&&g.asiste!==false);
      h+=loadedIds.has(it.id)
        ? `<label>Sentar invitado sin mesa</label><select onchange="if(this.value)asignar(this.value,'${it.id}')"><option value="">— elegir (${libres.length}) —</option>${libres.map(g=>`<option value="${g.id}">${esc(g.nombre)} (${esperado(g)})</option>`).join('')}</select>`
        : `<p style="font-size:.8rem;opacity:.7">Guarda el mapa para poder sentar invitados en esta mesa.</p>`;
    }
  }
  p.innerHTML=h; p.style.display='block';
}
function upd(k,v){const it=items.find(i=>i.id===selId);if(!it)return;
  if(k==='label'){v=String(v).trim();if(!v)return render();
    if(isMesa(it)&&items.some(i=>i!==it&&isMesa(i)&&norm(i.label)===norm(v))){alert('Ya existe una mesa con ese nombre');return render();}}
  it[k]=v;dirty=true;render();}
function cambiarForma(t){const it=items.find(i=>i.id===selId);if(!it)return;setForma(it,t);dirty=true;render();}
function addItem(){
  const t=document.getElementById('addType').value, T=TYPES[t];
  const c=toWorld(svg.clientWidth/2,svg.clientHeight/2);
  let label=T.label;
  if(T.mesa&&t!=='mesa_novios')label='Mesa '+nextNum();
  else if(t==='mesa_novios'){const k=items.filter(i=>i.type==='mesa_novios').length;label=k?'Novios '+(k+1):'Novios';}
  const it={id:uid(),type:t,x:Math.round(c.x),y:Math.round(c.y),w:T.w,h:T.h,rot:0,label,cap:T.cap};
  items.push(it); selId=it.id; dirty=true; render();
}
function dup(){const it=items.find(i=>i.id===selId);if(!it)return;const n={...it,id:uid(),x:it.x+40,y:it.y+40};
  if(isMesa(n))n.label=n.type==='mesa_novios'?'Novios '+(items.filter(i=>i.type==='mesa_novios').length+1):'Mesa '+nextNum();
  items.push(n);selId=n.id;dirty=true;render();}
function del(){const it=items.find(i=>i.id===selId);if(!it)return;
  const n=isMesa(it)?stats(it).gs.length:0;
  if(!confirm(n?`Esta mesa tiene ${n} invitado(s). Al guardar quedarán sin mesa. ¿Borrar?`:'¿Borrar este elemento del mapa?'))return;
  items=items.filter(i=>i.id!==selId);selId=null;dirty=true;render();}
async function asignar(gid,mesaId){
  const r=await fetch(`${SB_URL}/rest/v1/invitados?id=eq.${gid}`,{method:'PATCH',headers:Object.assign({},H,{Prefer:'return=minimal'}),body:JSON.stringify({mesa_id:mesaId})});
  if(!r.ok){alert('No se pudo guardar: '+(await r.text()));return;}
  await loadGuests(); render();
}
async function save(){
  setStatus('Guardando…');
  const ids=new Set(items.map(i=>i.id)), borrar=[...loadedIds].filter(id=>!ids.has(id));
  try{
    if(borrar.length){
      const d=await fetch(`${SB_URL}/rest/v1/mapa_elementos?id=in.(${borrar.join(',')})`,{method:'DELETE',headers:H});
      if(!d.ok)throw new Error(await d.text());
    }
    if(items.length){
      const r=await fetch(`${SB_URL}/rest/v1/mapa_elementos?on_conflict=id`,{method:'POST',
        headers:Object.assign({},H,{Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify(items.map(toRow))});
      if(!r.ok)throw new Error(await r.text());
    }
    loadedIds=ids; dirty=false;
    // invitados con mesa escrita como texto (antes del mapa) → enlazar a la mesa del mismo nombre
    await loadGuests();
    const pend=guests.filter(g=>!g.mesa_id&&g.mesa_asignada).map(g=>[g,items.find(i=>isMesa(i)&&norm(i.label)===norm(g.mesa_asignada))]).filter(x=>x[1]);
    await Promise.all(pend.map(([g,m])=>fetch(`${SB_URL}/rest/v1/invitados?id=eq.${g.id}`,{method:'PATCH',headers:Object.assign({},H,{Prefer:'return=minimal'}),body:JSON.stringify({mesa_id:m.id})})));
    if(pend.length)await loadGuests();
    render(); setStatus('✔ Guardado'+(pend.length?` · ${pend.length} invitado(s) enlazados a su mesa`:''));
  }catch(e){setStatus('✖ Error al guardar');alert('Error al guardar: '+e.message);}
}

// ── Edición / búsqueda ─────────────────────────────────────────────
const pinBox=document.getElementById('pinBox');
function toggleEdit(){
  if(edit){if(dirty&&!confirm('Hay cambios sin guardar. ¿Salir de edición de todos modos?'))return;edit=false;applyEdit();return;}
  if(sessionStorage.f7mapa){edit=true;applyEdit();return;}
  pinBox.style.display='flex';document.getElementById('pinIn').focus();
}
function checkPin(){if(document.getElementById('pinIn').value===PIN){sessionStorage.f7mapa=1;pinBox.style.display='none';edit=true;applyEdit();}else alert('PIN incorrecto');}
function applyEdit(){document.body.classList.toggle('edit',edit);document.getElementById('btnEdit').textContent=edit?'👁 Ver':'✏️ Editar';render();}
function buscar(q){
  const n=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  q=n(q.trim());
  searchIds=new Set(q.length<2?[]:guests.filter(g=>n(g.nombre).includes(q)).map(g=>g.id));
  render();
  const hits=items.filter(i=>isMesa(i)&&stats(i).gs.some(g=>searchIds.has(g.id)));
  if(hits.length)fitTo(hits,120,1.2);
}
window.addEventListener('beforeunload',e=>{if(dirty&&edit){e.preventDefault();e.returnValue='';}});
// La miniatura recibe la mesa a resaltar (id o nombre) sin recargar
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data&&'f7mesa' in e.data){loadGuests().then(()=>focusMesa(e.data.f7mesa,!!e.data.f7mesa));}});

svg.insertAdjacentHTML('afterbegin','<defs><pattern id="pista" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#2d3e52"/><rect width="20" height="20" fill="#36506b"/><rect x="20" y="20" width="20" height="20" fill="#36506b"/></pattern></defs>');
load();
