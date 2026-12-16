(function roomSonar(){
  "use strict";
  const $=id=>document.getElementById(id);
  const dock=$("echoDock"),again=$("echoAgain"),label=$("echoState"),app=$("app");
  const sample=$("sample"),layer=$("echoLayer");
  // Preparation can precede permission. Resolve the current video at capture time.
  const source=r=>r.photo?sample:$("feed");
  const supported=/^https?:$/.test(location.protocol)&&!!window.Worker&&!!window.WebAssembly&&!!window.OceanFloor&&!!window.SeaHabitats;
  const canvas=(w,h)=>{const a=document.createElement("canvas");a.width=w;a.height=h;return a;};
  const titles=["","Море","Дно","Риф","Свет","Луг","Грот"];
  const controls=r=>["signal","route","help","bay","shell"].includes(r.phase);
  const auto=r=>current(r)&&!r.prep&&r.ready&&r.loaded&&!r.pending&&!["swim","travel"].includes(r.phase);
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
  // The old mission shares this reader but has no interactive entrance.
  const entrance=window.BulGrotto&&$("caveDoor");
  // A leaf's transparent hit area can cover the eyes while the artwork still
  // looks tappable. Lift the small entrance only when every other control
  // retains a clear centre. The labelled entrance stays available in the dock.
  function layerDoor(){
    if(!entrance||entrance.hidden)return;
    const rect=entrance.getBoundingClientRect();
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    const clear=[...document.querySelectorAll("#actors button:not([hidden]):enabled")].every(el=>{
      const b=el.getBoundingClientRect();
      if(!b.width||!b.height)return true;
      return Math.abs(x-b.x-b.width/2)>rect.width/2+Math.min(b.width*.25,32)||
        Math.abs(y-b.y-b.height/2)>rect.height/2+Math.min(b.height*.25,32);
    });
    entrance.style.zIndex=clear?"2":"0";
  }
  function door(box){
    if(!entrance)return;
    entrance.hidden=!box;
    if(!box){entrance.removeAttribute("style");return;}
    Object.assign(entrance.style,{
      left:(box.x+box.w/2)*100+"%",top:(box.y+box.h/2)*100+"%",
      width:box.w*100+"%",height:box.h*100+"%",maxWidth:"4em",maxHeight:"3em"
    });
    layerDoor();
  }
  const header=(r,state,text,areas)=>{
    if(!current(r))return;
    if(r.prep){r.prep(state,text);return;}
    if(!controls(r)){hide();return;}
    door(r.phase!=="shell"&&state==="shown"&&areas?.includes(6)?r.frame?.habitat.cave:null);
    if(dock.dataset.status!==state)dock.dataset.status=state;
    if(text!==label.textContent){
      label.replaceChildren();
      if(areas)for(const id of areas.slice(0,3)){
        const link=id===6&&!!entrance&&r.phase!=="shell";
        const span=document.createElement(link?"button":"span");
        if(link){
          span.type="button";span.dataset.do="enterCave";
          span.setAttribute("aria-label","Открыть грот с фонариком");
        }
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
    again.setAttribute("aria-label",state==="error"?"Повторить загрузку сонара":r.example?"Разложить раковины на дне":"Повторить сканирование");
    dock.hidden=false;
    app.toggleAttribute("data-sonar",true);
  };
  function hide(){
    door(null);
    label.removeAttribute("aria-label");
    dock.hidden=true;again.hidden=true;
    app.removeAttribute("data-sonar");
    label.replaceChildren();
    delete dock.dataset.status;
  }
  function stopEffect(r){
    clearTimeout(r.checkTimer);
    r.cancelPaint?.();r.cancelPaint=null;
    r.frame?.mask.fill(0);r.frame?.habitat.surface.fill(0);r.frame=null;
    door(null);
    delete layer.dataset.features;
    r.reference=null;
    delete app.dataset.map;delete app.dataset.grounded;
    layer.hidden=true;
    layer.width=layer.height=1;
  }
  function settle(r,frame=null){
    const done=r.done;
    r.done=null;
    if(current(r))return done?.(frame);
  }
  function disconnect(r){
    clearTimeout(r.timeout);clearTimeout(r.next);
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
    if(r.frame||r.pending)return;
    header(r,"ready",r.phase==="signal"?"Сонар готов":"Изучаю комнату…");
    // A cold start must work even when the child already sent the orange
    // signal. Only the decor can change once game targets have appeared.
    schedule(r,r.phase==="signal"?620:100);
  }
  function load(r){
    if(r.worker||!current(r))return;
    if(r.example){
      if(r.receiving||r.ready)return;
      r.receiving=true;r.error=false;
      header(r,"loading","Готовлю фото…");
      r.example(r.mode).then(frameFor=>{
        if(!current(r))return;
        r.receiving=false;r.frameFor=frameFor;r.ready=true;ready(r);
      }).catch(()=>{r.receiving=false;error(r,"Карта недоступна");});
      return;
    }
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
      const worker=r.worker=new Worker("sonar/worker.js?v=lagoon1");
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
    sample.src=r.mode==="playroom"?"sonar/playroom.webp":"sonar/living.jpg";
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
    window.OceanFloor.prepare();
    const photo=mode==="sample"||mode==="playroom";
    run={mode,photo,loaded:!photo,reduced,enabled:false,pending:0,prep};
    if(photo)loadSample(run);
  }
  function prepare(mode,notify){
    create(mode,true,notify);
    scene("signal"); // No camera permission or frame capture during preparation.
  }
  function prepared(mode){return !!run?.prep&&run.mode===mode&&!run.error;}
  function start(mode,reduced,example=null){
    if(!prepared(mode)){
      create(mode,reduced);
      if(run.photo&&example)run.example=example;
      return;
    }
    run.prep=null;run.reduced=reduced;
    if(run.photo&&run.loaded){sample.hidden=false;app.setAttribute("data-sample","");}
    if(!run.ready||!run.loaded)header(run,"loading","Готовлю сонар…");
  }
  function scene(phase){
    const r=run;
    if(!r)return;
    r.phase=phase;
    // The room does not change just because the child tapped a bubble. Keep
    // the same visible floor through choices and the swim. stop() still runs
    // on every pause, adult hand-off, camera change and page hide.
    r.enabled=true;
    if(!controls(r)){r.done=null;hide();}
    if(!r.error)load(r);
    if(r.ready)ready(r);
    again.hidden=phase==="signal"||!controls(r);
  }
  function isReady(){
    return !!(run&&current(run)&&run.loaded&&run.ready&&!run.prep);
  }
  function request(done,first=false){
    const r=run;
    if(!r||!current(r)||!controls(r)||r.phase==="signal"||r.prep)return false;
    if(!r.loaded&&r.photo)loadSample(r);
    if(!r.worker)load(r);
    if(!isReady()){
      if(first&&r.example&&!r.error){r.done=done;return true;}
      return false;
    }
    if(r.pending){
      if(first)r.done=done;
      return first;
    }
    clearTimeout(r.next);
    r.done=done;
    // The opening signal may use a still-current preview. A deliberate rescan
    // from the dock always takes a fresh reading.
    if(first&&r.frame&&!changed(r)){
      const {mask,w,h}=r.frame;settle(r,{mask,w,h});
      return true;
    }
    capture(r);
    return true;
  }
  const crop=r=>window.BulDevice.crop(source(r));
  function grab(r,rect,side){
    const c=canvas(side,side),ctx=c.getContext("2d",{willReadFrequently:true});
    try{
      ctx.drawImage(source(r),...rect.view,0,0,side,side);
      return ctx.getImageData(0,0,side,side).data;
    }finally{c.width=c.height=1;}
  }
  function smallView(r){
    const pixels=grab(r,r.rect,20),values=new Uint8Array(400);
    for(let i=0;i<400;i++)values[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4;
    pixels.fill(0);return values;
  }
  function different(a,b){
    let sum=0,outliers=0;
    for(let i=0;i<a.length;i++){
      const delta=Math.abs(a[i]-b[i]);
      sum+=delta;
      if(delta>39)outliers++;
    }
    return sum/a.length>17||outliers>a.length*.16;
  }
  function changed(r){
    if(!current(r)||crop(r)?.size!==r.rect.size)return true;
    if(r.photo)return false;
    const feed=source(r);
    if(!r.reference||feed.readyState<2||feed.paused||!feed.srcObject?.active)return true;
    try{return different(smallView(r),r.reference);}catch{return true;}
  }
  // At most one inference at a time. A steady scene costs only a tiny motion
  // check. During a turn, wait for the view to settle before re-running the model.
  function schedule(r,delay,stabilize=false){
    clearTimeout(r.next);
    if(!auto(r))return;
    let previous;
    const tick=()=>{
      if(!auto(r)||r.frame)return;
      if(stabilize&&!r.photo){
        try{
          r.rect=crop(r);
          if(!r.rect||source(r).readyState<2){r.next=setTimeout(tick,360);return;}
          const now=smallView(r);
          const moving=!previous||different(now,previous);
          previous=now;
          if(moving){r.next=setTimeout(tick,310);return;}
        }catch{error(r);return;}
      }
      capture(r);
    };
    r.next=setTimeout(tick,delay);
  }
  function watch(r){
    if(r.photo)return;
    const check=()=>{
      if(!current(r)||r.pending||!r.reference)return;
      if(changed(r)){moved(r);return;}
      r.checkTimer=setTimeout(check,230);
    };
    clearTimeout(r.checkTimer);
    r.checkTimer=setTimeout(check,230);
  }
  function capture(r){
    clearTimeout(r.next);
    r.stale=false;
    try{
      // Keep the existing paint during a same-view manual refresh.
      if(r.frame&&changed(r))stopEffect(r);
      const rect=r.rect=crop(r);
      if(!rect||(!r.photo&&source(r).readyState<2)){
        header(r,"retry","Жду камеру…");settle(r);schedule(r,500,true);return;
      }
      if(!r.photo){
        r.reference=smallView(r);
        const light=r.reference.reduce((sum,value)=>sum+value,0)/r.reference.length;
        if(light<10||light>249){
          header(r,"retry",light<10?"Слишком темно":"Слишком ярко");
          settle(r);watch(r);return;
        }
      }
      if(r.example){
        showResult(r,r.frameFor(rect));
        return;
      }
      const pixels=grab(r,rect,r.side).buffer;
      r.started=performance.now();
      r.pending=++serial;
      header(r,"reading",r.photo?"Ищу на фото…":"Изучаю комнату…");
      r.timeout=setTimeout(()=>error(r,"Сонар не ответил"),10000);
      r.worker.postMessage({type:"frame",id:r.pending,pixels},[pixels]);
    }catch{error(r,"Повторите сигнал");}
  }
  function moved(r){
    stopEffect(r);
    header(r,"retry",r.photo?"Обновляю…":"Держите ровно…");
    settle(r);
    const delay=r.photo?180:Math.max(240,(r.started||0)+1450-performance.now());
    schedule(r,delay,true);
  }
  function showResult(r,data){
    if(r.stale||changed(r)){moved(r);return;}
    const mask=new Uint8Array(data.mask),areas=[0,0,0,0];
    for(const id of mask)areas[id]++;
    const visible=[2,1,3].filter(id=>areas[id]/mask.length>(id===2 ? .01 : .018));
    const reference=r.reference;
    stopEffect(r);
    r.reference=reference;
    // Resolve decoration separately. No detail grid is passed to the route
    // planner. A worker from an earlier version still has a useful base mask.
    const details=new Uint8Array(data.details||0);
    const layout={mask,w:data.w,h:data.h,visible};
    const habitat=window.SeaHabitats.build({...layout,details},r.rect);
    details.fill(0);
    if(!habitat.types.length){
      mask.fill(0);
      header(r,"retry",r.photo?"Не разглядел":"Покажите пол");
      settle(r);watch(r);return;
    }
    const frame=r.frame={...layout,habitat};
    // Gameplay can reject a late reading. The corresponding decor can still
    // be used while this view is current, without touching any target.
    settle(r,layout);
    if(!current(r))return;
    const floor=visible.includes(2);
    app.dataset.map=floor?"floor":"room";
    // Auto reads never move a button. If the existing stone already lies on
    // a verified patch of sand we can remove just the floating support.
    const board=window.ReefStage?.board;
    if(floor&&board?.garden&&board.root){
      const onSand=window.ReefTerrain.floorPatches(frame,board.height)
        .some(p=>Math.abs(p.x-board.root.x)<1/frame.w&&Math.abs(p.y-board.root.y)<1/frame.h);
      app.toggleAttribute("data-grounded",onSand);
    }
    const features=[2,6,5,4,3,1].filter(id=>habitat.types.includes(id)||
      (id===1&&habitat.types.includes(window.SeaHabitats.BACKDROP)));
    const keys=["","sea","sand","reef","light","meadow","cave"];
    layer.dataset.features=features.map(id=>keys[id]).join(" ");
    if(!floor&&!r.photo&&features.length===1&&features[0]===1)header(r,"shown","Покажите пол");
    else header(r,"shown",features.slice(0,3).map(i=>titles[i]).join(""),features);
    r.cancelPaint=window.OceanFloor.reveal(layer,r.rect,frame,!r.reduced&&!r.painted);
    r.painted=true;
    watch(r);
  }
  function resized(){
    const r=run;
    if(!r||!r.enabled||!r.rect||r.rect.size===crop(r)?.size)return;
    if(r.pending)r.stale=true;
    else if(r.frame||r.reference)moved(r);
  }
  window.addEventListener("resize",resized);
  $("ocean").addEventListener("resize",resized,true);
  window.RoomSonar={supported,start,stop,scene,request,isReady,prepare,prepared,layerDoor};
})();
