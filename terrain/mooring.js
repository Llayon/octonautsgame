/* Find Spark. Both camera paths share one small game and the same controls.
   On the web only the centre-cropped raw feed goes to the landmark matcher.
   In the optional iOS app ARKit sends a projected point, never camera pixels. */
(function mooring(scope){
  "use strict";
  if(!scope.OceanLandmark)return;
  const $=id=>document.getElementById(id);
  const field=$("moorField"),room=$("moorRoom"),target=$("moorNest"),pick=$("moorPick");
  const sound=scope.BulAudio,water=scope.OceanWater,device=scope.BulDevice;
  const mini=scope.BulMiniatures;
  const illustrations={cabin:"assets/cabin.webp",spark:"assets/spark.webp",opal:"assets/opal.webp"};
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const bridge=document.documentElement.hasAttribute("data-native")&&location.protocol==="file:"?
    scope.webkit?.messageHandlers?.moor:null;
  const supported=!!bridge||(!document.documentElement.hasAttribute("data-offline")&&
    location.protocol!=="file:"&&scope.isSecureContext);
  const mid={x:.502,y:.456};
  const source=(el,key)=>{
    if(scope.BulGrotto?.illustrate)scope.BulGrotto.illustrate(el,key,illustrations[key]);
    else el.src=illustrations[key];
  };
  $("anchorPlay").querySelector("img").src=mini?.spark||illustrations.spark;
  let run=null,serial=0,host=null;
  const active=r=>!!r&&r===run;
  const nativeSend=(action,payload={})=>{
    if(host)bridge.postMessage({action,session:host.id,...payload});
  };
  function openNative(interrupt){
    return new Promise(resolve=>{
      host={id:++serial,ready:resolve,interrupt};
      nativeSend("start");
    });
  }
  function nativeEvent(event){
    if(!host||event.session!==host.id)return;
    const {type}=event;
    if(type==="ready"){
      host.ready?.("");host.ready=null;return;
    }
    if(type==="error"||type==="interrupted"){
      const why=type==="interrupted"?"Открытие камеры прервано.":event.reason==="denied"?
        "Нет разрешения на камеру.":"Камера AR недоступна на этом устройстве.";
      if(host.ready){host.ready(why);host.ready=null;}
      else host.interrupt(type==="interrupted"?"interrupted":why);
      return;
    }
    const r=run;
    if(!r?.native||r.step==="win"||event.marker!==r.marker)return;
    if(type==="noSurface"&&r.picking){
      r.picking=false;pick.disabled=false;
      prompt(r,"Выберите видимую поверхность",true);return;
    }
    if(type==="limited"){
      if(r.step!=="pick")missing(r,"limited");
      else prompt(r,"Слегка наклоните телефон");
      return;
    }
    if(type==="normal"&&r.step==="pick"&&!r.picking){prompt(r);return;}
    if(type==="away"){missing(r,"away");return;}
    if(type==="point"&&Number.isFinite(event.x)&&Number.isFinite(event.y)&&
      event.x>=0&&event.x<=1&&event.y>=0&&event.y<=1){
      result(r,{x:event.x,y:event.y,scale:clamp(event.scale||1,.75,1.3)});
    }
  }

  function timing(r){
    const {width,height}=field.getBoundingClientRect();
    const tall=height>width;
    const top=document.querySelector("#dive .toolbar").getBoundingClientRect().top+(tall?76:57);
    const low=$("moorControls").getBoundingClientRect().bottom-(tall?60:54);
    const size=Math.round(Math.min(width*.47,height*.39,Math.max(92,(low-top)*.72),245));
    r.view={width,height,top,low,size};
    r.raster=scope.OceanLandmark?.raster(width,height);
    field.style.setProperty("--shoal-size",size+"px");
  }
  // The panorama is a real test of the browser matcher. The scroll value
  // controls only the crop. No animal coordinates are derived from it.
  function panImage(r){
    const w=room.naturalWidth,h=room.naturalHeight;
    if(!w||!h)return false;
    const {width,height}=r.view;
    const sw=Math.min(w*.446,h*.975*width/height),sh=sw*height/width;
    const sx=clamp(mid.x*w-sw*.5+r.pan*sw,0,w-sw),sy=clamp(mid.y*h-sh*.49,0,h-sh);
    const scale=width/sw;
    r.crop=[sx,sy,sw,sh];
    Object.assign(room.style,{width:w*scale+"px",height:h*scale+"px",
      left:-sx*scale+"px",top:-sy*scale+"px"});
    $("moorAim").style.left=100*(mid.x*w-sx)/sw+"%";
    $("moorAim").style.top=100*(mid.y*h-sy)/sh+"%";
    return true;
  }
  function instruction(r){
    if(r.step==="win")return "Привет, Искорка!";
    if(r.step==="pick")return r.demo?"Коснись синего якоря":r.native?
      "Коснитесь места для тайника":"Коснитесь узора на мебели";
    if(r.missing)return r.demo?"Вернись к подушке":r.native?"Вернись к тайнику":"Верни узор в кадр";
    if(r.step==="return")return r.demo?"Вернись к подушке":"Верните тайник в центр";
    if(r.step==="call")return "Разбуди рыбку! Нажми на раковину";
    if(r.step==="turn")return r.demo?"Нажми на стрелку":"Чуть поверните телефон в сторону";
    return "Вот Искорка! Коснись рыбки";
  }
  function prompt(r,text=instruction(r),force=false){
    if(!active(r))return;
    if(!force&&$("line").textContent===text)return;
    $("line").textContent=text;
    sound.say(text,160);
  }
  function controls(r){
    const select=r.step==="pick",won=r.step==="win";
    field.dataset.step=r.step;
    $("moorLost").hidden=select||!r.missing||won;
    pick.hidden=!select;pick.disabled=r.picking;
    target.hidden=select||r.missing;
    target.disabled=won;
    target.setAttribute("aria-label",r.step==="call"?"Позвать рыбку из раковины":
      r.step==="turn"?"Как найти тайник":"Коснуться рыбки Искорки");
    $("moorStill").hidden=r.step!=="turn"||r.missing;
    $("moorReset").hidden=r.demo||select||won;
    for(const dir of [-1,1]){
      const button=dir<0?$("moorLeft"):$("moorRight");
      button.hidden=!r.demo||select||won;
      button.disabled=!!r.anim||r.pan*dir>.1;
      button.classList.toggle("lit",r.missing&&r.pan*dir<0||r.step==="turn"&&!r.missing);
    }
    $("hint").disabled=won;
  }
  function guide(){
    const r=run;
    if(!r||r.step==="win")return;
    let text=instruction(r);
    if(r.step==="pick"){
      text=r.demo?"На жёлтой подушке синий якорь. Коснись его!":r.native?
        "Коснитесь дивана или пола, чтобы поставить раковину.":"Выберите яркий узор или уголок рядом с серединой экрана.";
    }else if(r.missing){
      text=r.demo?"Нажми на светящуюся стрелку.":"Верните в кадр прежнее место или выберите новый тайник.";
    }else if(r.step==="turn"){
      text=r.demo?"Поверни батискаф стрелкой, а потом вернись.":"Поверните телефон и вернитесь к раковине. Можно нажать «Без поворота».";
    }
    prompt(r,text,true);
    field.setAttribute("data-guide","");
    clearTimeout(r.flash);r.flash=setTimeout(()=>field.removeAttribute("data-guide"),4300);
    if(r.pin&&!r.missing)water.burst(r.pin.x,r.pin.y,15,true);
  }
  function missing(r,why){
    if(!active(r)||r.step==="pick"||r.step==="win")return;
    if(!r.missing){
      r.missing=true;r.missedAt=performance.now();
      field.dataset.track="lost";controls(r);
    }
    if(r.step==="turn"&&why!=="limited"&&why!=="confirm"&&
      (why==="away"||performance.now()-r.missedAt>140))r.step="return";
    if(why==="limited")prompt(r,r.native?"Держите телефон ровно":"Жду картинку с камеры");
    else if(r.step==="return"||performance.now()-r.missedAt>100)prompt(r);
    field.dataset.step=r.step;
  }
  function showPoint(r,hit){
    const {x,y}=hit,{width,height,size,top,low}=r.view;
    const px=x*width,py=y*height;
    if(px<4||px>width-4||py<top-size*.31||py>low+size*.31){
      missing(r,"away");return;
    }
    // A small turn and return is enough. Never require moving towards the
    // furniture, or turning so far that the child cannot see the landmark.
    const delta=Math.hypot(x-r.origin.x,y-r.origin.y);
    const turned=r.step==="turn"&&delta>.23;
    if(turned)r.step="return";
    const back=r.missing;
    r.missing=false;
    const near=Math.abs(x-.5)<.34&&py>=top-12&&py<=low+12;
    const central=Math.hypot(x-.5,y-.5)<.16;
    if(!turned&&r.step==="return"&&near&&(central||delta<.14||back)){
      r.step="ready";sound.play("found");water.burst(x,y,18);
    }
    r.pin={x,y};
    target.style.left=px+"px";target.style.top=py+"px";
    target.style.setProperty("--near",clamp(hit.scale||1,.84,1.19));
    field.dataset.track="visible";
    if(back||target.hidden||field.dataset.step!==r.step){
      controls(r);prompt(r);
    }
  }
  function result(r,hit){
    if(!active(r)||r.step==="win")return;
    if(r.picking){
      r.picking=false;pick.disabled=false;
      if(hit.error){
        const note=hit.error==="edge"?"Выберите место ближе к центру":hit.error==="repeat"?
          "Узор повторяется. Выберите другой":"Нужен узор или уголок поярче";
        prompt(r,note,true);return;
      }
      r.origin={x:hit.x,y:hit.y};
      r.step=r.next|| (r.mode==="together"?"ready":"call");r.next="";
      r.since=performance.now();
      field.removeAttribute("data-guide");
      sound.play("signal");water.burst(hit.x,hit.y,23,true);
      showPoint(r,hit);
      field.focus({preventScroll:true});
      return;
    }
    if(hit.error){
      if(hit.error==="resized"){reset(r);return;}
      missing(r,hit.error);return;
    }
    if(r.step!=="pick")showPoint(r,hit);
  }
  function destroyMatcher(r){
    clearTimeout(r.check);clearTimeout(r.watch);
    if(r.videoToken!=null)r.video?.cancelVideoFrameCallback?.(r.videoToken);
    r.videoToken=null;r.video=null;
    if(r.worker){r.worker.onmessage=null;r.worker.onerror=null;r.worker.terminate();r.worker=null;}
    r.local?.clear();r.local=null;
    r.pending=0;
    if(r.canvas)r.canvas.width=r.canvas.height=1;
  }
  function failed(r){
    if(!active(r))return;
    if(r.step==="turn"||r.step==="return"||r.step==="ready")r.next=r.step==="return"?"turn":r.step;
    r.noWorker=true;
    reset(r,false);prompt(r,"Выберите тайник ещё раз",true);
  }
  function next(r,ms=75){
    clearTimeout(r.check);
    if(!active(r)||r.native||r.step==="pick"||r.step==="win"||r.pending)return;
    if(r.demo&&!r.anim&&r.framesLeft--<=0)return;
    r.check=setTimeout(()=>{
      if(!active(r))return;
      const video=!r.demo&&$("feed");
      if(!video?.requestVideoFrameCallback){read(r);return;}
      // Confirmation needs a new exposure. A stalled video is not evidence
      // that the selected patch is still there.
      r.video=video;
      r.videoToken=video.requestVideoFrameCallback(()=>{
        if(!active(r))return;
        r.videoToken=null;clearTimeout(r.check);
        read(r);
      });
      r.check=setTimeout(()=>{
        if(!active(r))return;
        video.cancelVideoFrameCallback?.(r.videoToken);r.videoToken=null;
        missing(r,"limited");
        next(r,120);
      },670);
    },ms);
  }
  function received(r,id,hit){
    if(!active(r)||!id||id!==r.pending)return;
    r.pending=0;clearTimeout(r.watch);
    const late=performance.now()-r.sent>430;
    if(late&&r.picking){failed(r);return;}
    result(r,late?{error:"late"}:hit);
    next(r,r.missing?110:Math.max(14,79-(performance.now()-r.sent)));
  }
  function createMatcher(r){
    if(!r.demo&&!r.noWorker&&scope.Worker){
      try{
        const worker=r.worker=new Worker("landmark.js?v=reef9");
        worker.onmessage=({data})=>received(r,data.id,data.result);
        worker.onmessageerror=()=>{if(active(r)&&r.worker===worker)failed(r);};
        worker.onerror=e=>{e.preventDefault();if(active(r)&&r.worker===worker)failed(r);};
        return;
      }catch{r.noWorker=true;}
    }
    r.local=scope.OceanLandmark.create();
  }
  function read(r,point=null){
    if(!active(r)||r.pending||r.step==="win"||r.native)return;
    const input=r.demo?room:$("feed");
    const box=r.demo?r.crop:device.crop(input)?.view;
    if(!box||!r.demo&&(input.readyState<2||input.paused)){
      if(point){
        r.picking=false;pick.disabled=false;prompt(r,"Подождите секунду и коснитесь ещё раз");
      }else{missing(r,"limited");next(r,160);}
      return;
    }
    if(!r.local&&!r.worker)createMatcher(r);
    const {w,h}=r.raster;
    const canvas=r.canvas||(r.canvas=document.createElement("canvas"));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    try{
      ctx.drawImage(input,...box,0,0,w,h);
      const rgba=ctx.getImageData(0,0,w,h).data.buffer;
      ctx.clearRect(0,0,w,h);
      const id=r.pending=++serial;r.sent=performance.now();
      const request={rgba,w,h,pick:point,id};
      if(r.worker){
        r.watch=setTimeout(()=>{if(r.pending===id)failed(r);},1250);
        r.worker.postMessage(request,[rgba]);
      }else received(r,id,r.local.sample(request));
    }catch{failed(r);}
  }

  function reset(r,again=true){
    if(!active(r))return;
    destroyMatcher(r);
    cancelAnimationFrame(r.anim);r.anim=0;
    r.picking=false;r.missing=false;r.pin=null;r.origin=null;
    r.pan=0;r.step="pick";r.marker=++serial;r.framesLeft=0;
    if(again)r.next="";
    if(r.native)nativeSend("clear",{marker:r.marker});
    else if(!r.demo&&!r.noWorker)createMatcher(r);
    field.dataset.track="select";
    field.removeAttribute("data-guide");field.removeAttribute("data-direction");
    target.removeAttribute("style");
    if(r.demo)panImage(r);
    controls(r);prompt(r,undefined,true);
  }
  function choose(event){
    const r=run;
    if(!r||r.step!=="pick"||r.picking||performance.now()<r.block)return;
    const {width,height,top,low}=r.view;
    sound.unlock();
    let x=event.detail?event.clientX/width:.5,y=event.detail?event.clientY/height:.5;
    if(r.demo){
      if(!panImage(r)){prompt(r,"Готовлю детскую…");return;}
      const [u,v,w,h]=r.crop;
      const a=(mid.x*room.naturalWidth-u)/w,b=(mid.y*room.naturalHeight-v)/h;
      if(Math.abs(x-a)*w>room.naturalWidth*.098||Math.abs(y-b)*h>room.naturalHeight*.15){
        guide();return;
      }
      x=a;y=b;
    }else if(x<.11||x>.89||y*height<top+4||y*height>low-4){
      prompt(r,"Выберите место ближе к центру",true);return;
    }
    r.picking=true;pick.disabled=true;r.marker=++serial;
    if(r.native)nativeSend("pick",{marker:r.marker,x,y});
    else read(r,{x,y});
  }
  function pan(dir){
    const r=run;
    if(!r?.demo||r.anim||r.step==="pick"||r.step==="win"||r.pan*dir>.1)return;
    const from=r.pan,to=from===0?dir*.61:0;
    sound.play("switch");
    field.removeAttribute("data-guide");
    const t0=performance.now(),duration=r.still?0:805;
    const move=now=>{
      if(!active(r))return;
      const u=duration?clamp((now-t0)/duration,0,1):1;
      r.pan=from+(to-from)*u*u*(3-2*u);
      panImage(r);
      if(u<1)r.anim=requestAnimationFrame(move);
      else{
        r.anim=0;r.pan=to;r.framesLeft=4;
        controls(r);next(r,0);
      }
    };
    r.anim=requestAnimationFrame(move);controls(r);next(r,12);
  }
  function tap(){
    const r=run;
    if(!r||r.missing||r.anim||!r.pin||performance.now()<Math.max(r.block,r.since+240))return;
    if(r.step==="turn"||r.step==="return"){guide();return;}
    field.removeAttribute("data-guide");
    const {x,y}=r.pin;
    if(r.step==="call"){
      r.step="turn";r.origin={x,y};r.since=performance.now();
      controls(r);prompt(r);sound.play("found");water.burst(x,y,18);
    }else if(r.step==="ready"){
      r.step="win";controls(r);prompt(r);sound.play("found");water.burst(x,y,32,true);
      destroyMatcher(r);
      r.finish=setTimeout(()=>{if(active(r))r.complete();},r.still?680:1280);
    }
  }
  function act(key){
    const r=run;
    if(!r||r.step==="win")return;
    if(key==="moorTap")tap();
    else if(key==="moorLeft"||key==="moorRight")pan(key==="moorLeft"?-1:1);
    else if(key==="moorReset"){reset(r);r.block=performance.now()+240;}
    else if(key==="moorStill"&&r.step==="turn"&&!r.missing){
      r.step="ready";r.since=performance.now();
      controls(r);prompt(r);sound.play("pop");
    }
  }
  function resize(){
    const r=run;
    if(!r||r.step==="win"||field.hidden)return;
    const {width,height}=field.getBoundingClientRect(),old=r.view,grid=r.raster;
    if(width===old.width&&height===old.height)return;
    timing(r);
    if(r.native)return;
    // The sample grid belongs to one camera orientation. Avoid carrying an
    // old pixel location into a new crop. Toolbar height changes alone are OK.
    const delta=Math.abs(Math.log((width*old.height)/(height*old.width)));
    if(delta>.22){
      const step=r.step;
      reset(r,false);
      if(step!=="pick")r.next=step==="return"?"turn":step;
    }else{
      r.raster=grid;
      if(r.demo){panImage(r);r.framesLeft=4;next(r,0);}
    }
  }
  function stop(){
    if(host){
      nativeSend("stop");host.ready?.(null);host=null;
    }
    const r=run;run=null;
    if(r){
      clearTimeout(r.flash);clearTimeout(r.finish);cancelAnimationFrame(r.anim);
      destroyMatcher(r);
    }
    field.hidden=true;pick.hidden=target.hidden=true;room.hidden=true;
    target.removeAttribute("style");
    delete room.dataset.portrait;
    room.onload=room.onerror=null;room.removeAttribute("src");room.removeAttribute("style");
    delete field.dataset.step;delete field.dataset.track;delete field.dataset.source;
    $("actors").hidden=false;$("hint").disabled=false;
    $("progress").hidden=false;
    document.documentElement.removeAttribute("data-through");
    delete $("app").dataset.native;
    if(r?.native)delete $("app").dataset.camera;
  }
  function start({mode,demo,still,complete,fail,resume}){
    const r=run={mode,demo,still,complete,native:!demo&&!!bridge,
      next:resume||"",block:performance.now()+225};
    $("actors").hidden=$("answer").hidden=$("progress").hidden=$("caveDoor").hidden=true;
    source(target.querySelector(".moorGuest"),"spark");
    source(target.querySelector(".moorHome"),"opal");
    field.dataset.source=demo?"demo":r.native?"arkit":"camera";
    field.hidden=false;timing(r);
    if(r.native){
      document.documentElement.setAttribute("data-through","");
      $("app").dataset.native=$("app").dataset.camera="on";
    }
    if(demo){
      room.onload=()=>{
        if(!active(r))return;
        if(!panImage(r))return;
        if(r.step==="pick")prompt(r);
        else{r.framesLeft=4;next(r,0);}
      };
      room.onerror=()=>{if(active(r)&&!room.naturalWidth)fail("Не удалось открыть детскую.");};
      room.hidden=false;source(room,"cabin");
    }
    reset(r,false);
    field.focus({preventScroll:true});
  }
  pick.addEventListener("click",choose);
  field.addEventListener("pointerdown",e=>{
    if(run?.demo&&e.isPrimary&&!e.target.closest("#moorControls"))run.finger={x:e.clientX,y:e.clientY,id:e.pointerId};
  });
  field.addEventListener("pointerup",e=>{
    const r=run;
    if(!r?.finger||e.pointerId!==r.finger.id)return;
    const dx=e.clientX-r.finger.x,dy=e.clientY-r.finger.y;r.finger=null;
    if(Math.abs(dx)>Math.max(42,Math.abs(dy)*1.3)&&r.step!=="pick"){
      r.block=performance.now()+280;pan(dx<0?1:-1);
    }
  });
  field.addEventListener("pointercancel",()=>{if(run)run.finger=null;});
  document.addEventListener("keydown",event=>{
    if(!run?.demo||event.repeat||!["ArrowLeft","ArrowRight"].includes(event.key))return;
    event.preventDefault();pan(event.key==="ArrowLeft"?-1:1);
  });
  scope.OceanMoor={start,stop,resize,act,guide,supported,native:!!bridge,nativeEvent,openNative,
    repeat(){if(run)prompt(run,$("line").textContent,true);},
    resumeStep(){return !run||run.step==="pick"?run?.next||"":run.step==="return"?"turn":run.step;}
  };
})(window);
