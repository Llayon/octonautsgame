(function roomSonar(){
  "use strict";
  const $=id=>document.getElementById(id);
  const dock=$("echoDock"),again=$("echoAgain"),label=$("echoState"),app=$("app");
  const sample=$("sample"),feed=$("feed"),layer=$("echoLayer");
  const supported=/^https?:$/.test(location.protocol)&&!!window.Worker&&!!window.WebAssembly;
  const canvas=(w,h)=>{const a=document.createElement("canvas");a.width=w;a.height=h;return a;};
  const titles=["","Стена","Пол","Мебель"];
  let run=null,serial=0;
  // Some WebKit sessions release worker-only Cache Storage when the last worker
  // is terminated on pause. Keep one page handle to the static asset cache.
  let assets;
  function keepAssets(){
    if(assets)return;
    try{
      assets=window.caches?.open("bul-sonar-assets-v1").catch(()=>{assets=null;});
    }catch{assets=null;}
  }
  const current=r=>run===r&&!document.hidden&&r.enabled;
  const header=(r,state,text,areas)=>{
    if(!current(r))return;
    if(r.prep){r.prep(state,text);return;}
    if(dock.dataset.status!==state)dock.dataset.status=state;
    if(text!==label.textContent){
      label.replaceChildren();
      if(areas)for(const id of areas){
        const span=document.createElement("span");
        span.className="mark mark-"+id;
        span.textContent=titles[id];
        label.append(span);
      }else label.textContent=text;
    }
    if(areas)label.setAttribute("aria-label","Сонар. "+areas.map(i=>titles[i]).join(", "));
    else label.removeAttribute("aria-label");
    const before=r.phase==="signal";
    again.hidden=before;
    again.disabled=state==="reading"||state==="loading";
    again.setAttribute("aria-label",state==="error"?"Повторить загрузку сонара":"Повторить сканирование");
    dock.hidden=false;
    app.toggleAttribute("data-sonar",true);
  };
  function hide(){
    dock.hidden=true;again.hidden=true;
    app.removeAttribute("data-sonar");
    label.replaceChildren();
    delete dock.dataset.status;
  }
  function stopEffect(r){
    cancelAnimationFrame(r.raf);
    clearTimeout(r.checkTimer);clearTimeout(r.fadeTimer);
    r.raf=0;r.reference=null;
    layer.hidden=true;
    layer.width=layer.height=1;
  }
  function settle(r,frame=null){
    const done=r.done;
    r.done=null;
    if(current(r))return done?.(frame);
  }
  function disconnect(r){
    clearTimeout(r.timeout);
    r.worker?.terminate();r.worker=null;r.ready=false;r.pending=0;r.stale=false;
    stopEffect(r);
  }
  function stop(){
    if(!run)return;
    const r=run;run=null;
    disconnect(r);
    hide();
    sample.hidden=true;
    if(r.photo)sample.removeAttribute("src");
    app.removeAttribute("data-sample");
  }
  function error(r,why="Сонар недоступен"){
    if(!current(r))return;
    disconnect(r);
    assets=null;
    r.error=true;
    header(r,"error",why);
    settle(r);
  }
  function ready(r){
    if(!current(r)||!r.ready||!r.loaded)return;
    header(r,"ready",r.phase==="signal"?"Сонар готов":"Дать сигнал");
  }
  function load(r){
    if(r.worker||!current(r))return;
    r.error=false;r.percent=0;
    header(r,"loading","Готовлю сонар…");
    // Idle watchdog, not a cap on total download time.
    const watch=()=>{
      clearTimeout(r.timeout);
      r.timeout=setTimeout(()=>error(r,"Сонар не загрузился"),120000);
    };
    watch();
    keepAssets();
    try{
      const worker=r.worker=new Worker("sonar/worker.js?v=06");
      const alive=()=>current(r)&&r.worker===worker;
      worker.onerror=e=>{e.preventDefault();if(alive())error(r);};
      worker.onmessageerror=()=>{if(alive())error(r);};
      worker.onmessage=({data})=>{
        if(!alive())return;
        if(data.type==="error"){error(r);return;}
        if(data.type==="loading"){
          watch();
          const percent=Math.floor(data.percent/5)*5;
          if(percent!==r.percent){
            r.percent=percent;
            header(r,"loading",percent===100?"Настраиваю сонар…":"Загрузка · "+percent+"%");
          }
        }else if(data.type==="ready"){
          r.side=data.side;r.ready=true;
          if(r.loaded)clearTimeout(r.timeout);
          ready(r);
        }else if(data.type==="result"&&data.id===r.pending){
          clearTimeout(r.timeout);r.pending=0;
          try{showResult(r,data);}catch{error(r);}
        }
      };
      worker.postMessage({type:"load"});
    }catch{error(r);}
  }
  function loadSample(r){
    if(r.loadingSample||r.loaded)return;
    r.loadingSample=true;
    sample.src="sonar/living.jpg";
    sample.decode().then(()=>{
      if(run!==r)return;
      r.loaded=true;r.loadingSample=false;
      if(!r.prep){sample.hidden=false;app.setAttribute("data-sample","");}
      if(r.ready)clearTimeout(r.timeout);
      ready(r);
    }).catch(()=>{
      if(run!==r)return;
      r.loadingSample=false;
      error(r,"Фото недоступно");
    });
  }
  function create(mode,reduced,prep=null){
    stop();
    const photo=mode==="sample";
    run={mode,photo,source:photo?sample:feed,loaded:!photo,reduced,enabled:false,pending:0,prep};
    if(photo)loadSample(run);
  }
  function prepare(mode,notify){
    create(mode,true,notify);
    scene("signal"); // No camera permission or frame capture during preparation.
  }
  function prepared(mode){return !!run?.prep&&run.mode===mode&&!run.error;}
  function start(mode,reduced){
    if(!prepared(mode)){create(mode,reduced);return;}
    run.prep=null;run.reduced=reduced;
    if(run.photo&&run.loaded){sample.hidden=false;app.setAttribute("data-sample","");}
    if(!run.ready||!run.loaded)header(run,"loading","Готовлю сонар…");
  }
  function scene(phase){
    const r=run;
    if(!r)return;
    r.phase=phase;
    r.enabled=["signal","route","help","bay"].includes(phase);
    if(!r.enabled){r.done=null;disconnect(r);hide();return;}
    if(!r.error)load(r);
    if(r.ready)ready(r);
    again.hidden=phase==="signal";
  }
  function isReady(){
    return !!(run&&current(run)&&run.loaded&&run.ready&&!run.pending&&!run.prep);
  }
  function request(done){
    const r=run;
    if(!r||!current(r)||r.phase==="signal"||r.pending||r.prep)return false;
    stopEffect(r);
    if(!r.loaded&&r.photo)loadSample(r);
    if(!r.worker)load(r);
    // Never queue a future frame while the model is loading.
    if(!isReady())return false;
    r.done=done;
    capture(r);
    return true;
  }
  // Match the exact centred object-fit:cover crop of the visible video or trial photo.
  function crop(r){
    const el=r.source,w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight;
    const {width,height}=el.getBoundingClientRect();
    if(!(w&&h&&width&&height))return null;
    const scale=Math.max(width/w,height/h),sw=width/scale,sh=height/scale;
    return {view:[(w-sw)/2,(h-sh)/2,sw,sh],size:[w,h,width,height].join("/"),width,height};
  }
  function grab(r,rect,side){
    const c=canvas(side,side),ctx=c.getContext("2d",{willReadFrequently:true});
    try{
      ctx.drawImage(r.source,...rect.view,0,0,side,side);
      return ctx.getImageData(0,0,side,side).data;
    }finally{c.width=c.height=1;}
  }
  function smallView(r){
    const pixels=grab(r,r.rect,20),values=new Uint8Array(400);
    for(let i=0;i<400;i++)values[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4;
    pixels.fill(0);return values;
  }
  function changed(r){
    if(!current(r)||crop(r)?.size!==r.rect.size)return true;
    if(r.photo)return false;
    if(!r.reference||feed.readyState<2||feed.paused||!feed.srcObject?.active)return true;
    const now=smallView(r);
    let sum=0,different=0;
    for(let i=0;i<now.length;i++){
      const delta=Math.abs(now[i]-r.reference[i]);
      sum+=delta;
      if(delta>32)different++;
    }
    return sum/now.length>14||different>48;
  }
  function capture(r){
    r.stale=false;
    try{
      const rect=r.rect=crop(r);
      if(!rect||(!r.photo&&feed.readyState<2)){header(r,"retry","Повторите сигнал");settle(r);return;}
      if(!r.photo){
        r.reference=smallView(r);
        const light=r.reference.reduce((sum,value)=>sum+value,0)/r.reference.length;
        if(light<10||light>249){
          r.reference=null;header(r,"retry",light<10?"Слишком темно":"Слишком ярко");settle(r);return;
        }
      }
      const pixels=grab(r,rect,r.side).buffer;
      r.started=performance.now();
      r.pending=++serial;
      header(r,"reading",r.photo?"Ищу на фото…":"Держите ровно…");
      r.timeout=setTimeout(()=>error(r,"Сонар не ответил"),10000);
      r.worker.postMessage({type:"frame",id:r.pending,pixels},[pixels]);
    }catch{error(r,"Повторите сигнал");}
  }
  function moved(r){
    stopEffect(r);
    header(r,"retry","Новый сигнал");
    settle(r);
  }
  function showResult(r,data){
    if((!r.photo&&performance.now()-r.started>3500)||r.stale||changed(r)){
      r.stale=false;moved(r);return;
    }
    const mask=new Uint8Array(data.mask),areas=[0,0,0,0];
    for(const id of mask)areas[id]++;
    const visible=[1,2,3].filter(id=>areas[id]/mask.length>0.018);
    if(!visible.length){stopEffect(r);header(r,"retry","Не разглядел. Ещё?");settle(r);return;}
    header(r,"shown",visible.map(i=>titles[i]).join(""),visible);
    try{
      // Commit the layout before doing any decorative texture work. Reject stale
      // readings completely, including their highlights, to avoid a misleading map.
      if(settle(r,{mask,w:data.w,h:data.h})===false){
        stopEffect(r);header(r,"ready","Повторите сигнал");return;
      }
      if(!current(r))return;
      reveal(r,data.w,data.h,mask,visible);
    }finally{mask.fill(0);}
    if(!r.photo){
      const check=()=>{
        if(!current(r)||layer.hidden)return;
        try{if(changed(r)){moved(r);return;}}catch{moved(r);return;}
        r.checkTimer=setTimeout(check,165);
      };
      r.checkTimer=setTimeout(check,165);
    }
    r.fadeTimer=setTimeout(()=>{
      if(!current(r))return;
      stopEffect(r);header(r,"ready","Ещё сигнал");
    },r.photo?10500:6500);
  }
  function resized(){
    const r=run;
    if(!r||!r.enabled||!r.rect||r.rect.size===crop(r)?.size)return;
    if(r.pending)r.stale=true;
    if(!layer.hidden)moved(r);
  }
  window.addEventListener("resize",resized);
  feed.addEventListener("resize",resized);
  window.RoomSonar={supported,start,stop,scene,request,isReady,prepare,prepared};

  // A refracted light tile, a sandy bed and a glowing reef. They only contain
  // procedural artwork, never copies of the camera or the trial photo.
  let shimmer;
  function caustics(){
    if(shimmer)return shimmer;
    const c=canvas(256,256),ctx=c.getContext("2d"),im=ctx.createImageData(256,256);
    const tau=Math.PI*2;
    const hash=(x,y,n)=>{const a=Math.sin(x*11.31+y*73.1+n*9.2)*743.5;return a-Math.floor(a);};
    for(let j=0;j<256;j++)for(let i=0;i<256;i++){
      const u=i/256,v=j/256;
      const x=5*u+.24*Math.cos(tau*v)+.07*Math.sin(tau*(v*3+u));
      const y=5*v+.16*Math.sin(tau*u)+.09*Math.sin(tau*(u*2-v));
      let d1=10,d2=10;
      for(let b=Math.floor(y)-1;b<=Math.floor(y)+1;b++)for(let a=Math.floor(x)-1;a<=Math.floor(x)+1;a++){
        const dx=a+.15+.7*hash((a+10)%5,(b+10)%5,1)-x;
        const dy=b+.15+.7*hash((a+10)%5,(b+10)%5,2)-y;
        const d=dx*dx+dy*dy;
        if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;
      }
      const edge=Math.sqrt(d2)-Math.sqrt(d1),p=(j*256+i)*4;
      im.data[p]=202;im.data[p+1]=255;im.data[p+2]=247;
      im.data[p+3]=(130*Math.exp(-32*edge)+70*Math.exp(-9*edge))*(.8+.2*Math.cos(tau*(u+v)));
    }
    ctx.putImageData(im,0,0);shimmer=c;return c;
  }
  function texture(ctx,type,w,h,m){
    const gradient=ctx.createLinearGradient(0,0,0,h);
    const tone=type===1?["#00cded59","#0053a58a"]:type===2?["#dd933989","#ffdb688f"]:["#009b7959","#036a6475"];
    gradient.addColorStop(0,tone[0]);gradient.addColorStop(1,tone[1]);
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    if(type===1){
      for(let i=1;i<=8;i++){
        const x=i*w/7;
        ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+.046*w,0);
        ctx.lineTo(x-.36*h+.014*w,h);ctx.lineTo(x-.36*h-.11*w,h);
        ctx.closePath();ctx.fillStyle=i%2?"#baffff20":"#8cffef19";ctx.fill();
      }
    }
    if(type===2){
      ctx.beginPath();ctx.lineWidth=Math.max(1,m/240);
      for(let y=0;y<h+m*.08;y+=m*.047){
        for(let x=0;x<=w+7;x+=6){
          const yy=y+m*(.011*Math.sin(x*19/m+y*7/m)+.006*Math.cos(x*36/m-y*4/m));
          if(x===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy);
        }
      }
      ctx.strokeStyle="#fff6bb75";ctx.stroke();
      let seed=35;
      const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
      for(let i=0;i<950;i++){
        ctx.beginPath();ctx.arc(w*rand(),h*rand(),(.001+rand()*.003)*m,0,Math.PI*2);
        ctx.fillStyle=i%3?"#ffed97b3":"#984c1770";ctx.fill();
      }
    }
    if(type!==2){
      ctx.save();
      const p=ctx.createPattern(caustics(),"repeat");
      ctx.globalAlpha=type===1 ? .94 : .35;
      ctx.scale(m/320,m/(type===1?445:240));ctx.fillStyle=p;
      ctx.fillRect(0,0,1.1*w*320/m,1.1*h*(type===1?445:240)/m);ctx.restore();
    }
  }
  function reveal(r,mw,mh,mask,visible){
    const {width,height}=r.rect,k=Math.min(1.75,960/Math.max(width,height));
    const w=layer.width=Math.ceil(width*k),h=layer.height=Math.ceil(height*k),m=Math.min(w,h);
    const image=canvas(w,h),out=image.getContext("2d"),light=layer.getContext("2d");
    const shape=canvas(mw,mh),s=shape.getContext("2d");
    const part=canvas(w,h),p=part.getContext("2d");
    for(const id of visible){
      const cut=s.createImageData(mw,mh);
      for(let i=0;i<mask.length;i++)if(mask[i]===id)cut.data[i*4+3]=255;
      s.putImageData(cut,0,0);
      p.globalCompositeOperation="source-over";p.clearRect(0,0,w,h);
      texture(p,id,w,h,m);
      p.globalCompositeOperation="destination-in";p.drawImage(shape,0,0,w,h);
      out.drawImage(part,0,0);
    }
    // Edge lighting on foreground objects against the glowing water.
    out.beginPath();
    for(let y=1;y<mh-1;y++)for(let x=1;x<mw-1;x++){
      const i=y*mw+x;
      if(mask[i]!==3||!visible.includes(3))continue;
      if(mask[i-mw]!==3||mask[i-1]!==3||mask[i+1]!==3){
        out.moveTo((x+.7)*w/mw,(y+.45)*h/mh);
        out.arc((x+.5)*w/mw,(y+.45)*h/mh,Math.max(1,m/310),0,Math.PI*2);
      }
    }
    out.fillStyle="#aaffd6b8";out.shadowColor="#4effca";out.shadowBlur=6;out.fill();
    part.width=shape.width=1;
    layer.hidden=false;
    const x=w*.5,y=h*.61,rad=Math.hypot(w*.5,h*.61),t0=performance.now();
    const draw=time=>{
      if(!current(r)||layer.hidden)return;
      const f=r.reduced?1:Math.max(0,Math.min(1,(time-t0)/1020));
      const radius=rad*(1-(1-f)**2);
      light.clearRect(0,0,w,h);
      light.save();
      if(f<1){light.beginPath();light.arc(x,y,radius,0,Math.PI*2);light.clip();}
      light.drawImage(image,0,0);
      light.restore();
      if(f<1){
        light.lineWidth=m*.008;
        light.strokeStyle="rgba(173,255,255,"+(.9*(1-f)) +")";
        light.beginPath();light.arc(x,y,radius,0,Math.PI*2);light.stroke();
        r.raf=requestAnimationFrame(draw);
      }else image.width=1;
    };
    draw(t0);
  }
})();
