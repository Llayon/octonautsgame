/* The lamp explores a close-up of the grotto. The stage takes no camera,
   model, room image or depth data. The ordinary dive can safely release all of it. */
(function grotto(scope){
  "use strict";
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  // Match the two recesses and the patch of sand in the portrait and landscape
  // artwork. Only the rock/sand plane is cropped. The animals keep their aspect.
  function geometry(w,h,ceiling,lampTop,side,onSand){
    const small=Math.min(w,h),wide=w>h*1.07,ratio=wide?1672/941:1054/1492;
    const W=clamp(h*ratio,w,w*1.075),H=clamp(w/ratio,h,h*1.21);
    const left=(w-W)*.5,top=(h-H)*.455;
    const u=onSand?(side==="left"?.36:.64):wide?(side==="left"?.15:.825):(side==="left"?.18:.815);
    const v=onSand?(wide?.70:.685):wide?.415:.408;
    const size=Math.max(54,Math.min(224,small*(wide?.327:.32),H*(onSand?.27:.218)));
    const half=size/2,pad=Math.min(size*.12+4,Math.max(14,w*.05));
    const x=clamp(left+u*W,half+pad,w-half-pad);
    const bottom=Math.min(h-half-8,Math.abs(x-w/2)<half+47?lampTop-half-7:h-half-12);
    const y=clamp(top+v*H,Math.min(ceiling+half+6,bottom),bottom);
    const r=clamp(small*.212,58,214);
    const hero=Math.min(w*.63,h*.56,418);
    return {w,h,W,H,left,top,x,y,size,wide,r,hero};
  }
  // Include fast swipes between pointer events. A finger can cross the light
  // target even if neither of two consecutive input points was directly on it.
  function distance(x,y,from,to){
    const dx=to.x-from.x,dy=to.y-from.y;
    const f=clamp(((x-from.x)*dx+(y-from.y)*dy)/(dx*dx+dy*dy||1),0,1);
    return Math.hypot(x-from.x-dx*f,y-from.y-dy*f);
  }
  if(typeof module!=="undefined"&&module.exports){
    module.exports={geometry,distance};return;
  }
  const $=id=>document.getElementById(id);
  const root=$("grotto"),field=$("grottoField"),rocks=$("rockscape");
  const guest=$("hideout"),visitor=$("visitor"),lamp=$("caveLamp"),fx=$("torchFx");
  const prompt=$("caveLine"),ring=$("guideRing"),count=$("grottoCount");
  // Keep the hiding spot playable before a slow download finishes. The two
  // opaque background layers use the same framing at both resolutions.
  const small=scope.BulMiniatures;
  if(small){
    rocks.style.setProperty("--under-tall","url("+small.cavernup+")");
    rocks.style.setProperty("--under-wide","url("+small.cavern+")");
  }
  // An image may report its natural size after only a few bytes. Wait for
  // decoding before replacing the tiny copy, including in the journal. Keep
  // a pending octopus load from overwriting the next visitor.
  const loading=new Map();
  function illustrate(img,kind,src){
    img.dataset.portrait=kind;
    if(!small?.[kind]||src.startsWith("data:")){img.src=src;return;}
    img.src=small[kind];
    if(!loading.has(kind)){
      const photo=new Image();
      const done=new Promise(resolve=>{
        photo.onload=async()=>{
          try{if(photo.decode)await photo.decode();resolve(true);}
          catch{resolve(false);}
        };
        photo.onerror=()=>resolve(false);
        photo.src=src;
      });
      loading.set(kind,done);
      done.then(ok=>{if(!ok)loading.delete(kind);});
    }
    loading.get(kind).then(ok=>{
      if(ok&&img.isConnected&&img.dataset.portrait===kind)img.src=src;
    });
  }
  const audio=scope.BulAudio,device=scope.BulDevice;
  const px=n=>n+"px";
  const place=(el,x,y,size)=>Object.assign(el.style,{left:px(x),top:px(y),width:px(size),height:px(size)});
  let run=null;
  const active=r=>!!r&&r===run&&!r.paused&&!document.hidden;
  function words(r,help=false){
    if(r.stage==="off")return help?"Нажми на жёлтую лампу внизу.":"Включи фонарик!";
    if(r.stage==="found"){
      if(r.more&&!r.round)return "Синий, как камни!";
      if(r.round)return "Теперь он цвета песка!";
      return r.kind==="octopus"?"Вот и осьминог!":"Вот и рак-отшельник!";
    }
    if(help)return r.round?"Посвети на песок в кружке.":r.kind==="hermit"?
      "Коснись ракушки в кружке.":"Посвети на глазки в кружке.";
    if(r.round)return "Осьминог на песке. Найди его!";
    if(r.kind==="hermit")return "Чья клешня торчит из ракушки?";
    return r.mode==="together"?"Кто там машет? Посвети!":"Кто моргнул среди камней?";
  }
  function speak(r,help=false,voice=true){
    const line=words(r,help);
    prompt.textContent=line;
    if(voice)audio.say(line,130);
  }
  function guide(){
    const r=run;
    if(!active(r)||r.stage==="found")return;
    clearTimeout(r.hint);
    speak(r,true);
    if(r.stage==="off")lamp.classList.add("hintLamp");
    else{ring.hidden=false;root.dataset.guided="";}
  }
  function guideLater(r){
    clearTimeout(r.hint);
    r.hint=setTimeout(()=>{if(active(r))guide();},r.mode==="together"?6000:9200);
  }
  function setStage(r,stage){
    r.stage=stage;root.dataset.stage=stage;
    root.dataset.spot=r.round?"sand":"rock";
    lamp.classList.remove("hintLamp");
    lamp.disabled=stage==="found";
    lamp.setAttribute("aria-label",stage==="off"?"Включить фонарик":"Показать подсказку фонариком");
    guest.disabled=stage!=="search";
    guest.hidden=stage==="off";
    ring.hidden=true;
    delete root.dataset.guided;
    count.hidden=!r.more;
    count.setAttribute("aria-label",r.round?"Второй поиск из двух":"Первый поиск из двух");
    if(stage!=="found")guideLater(r);
    else clearTimeout(r.hint);
  }
  function layout(r,reset=false){
    const {width:w,height:h}=field.getBoundingClientRect();
    if(!(w&&h))return;
    const bar=root.querySelector(".toolbar").getBoundingClientRect();
    const lens=lamp.getBoundingClientRect();
    const side=r.round?(r.side==="left"?"right":"left"):r.side;
    const box=geometry(w,h,bar.bottom,lens.top,side,r.round>0);
    r.box=box;
    root.dataset.aspect=box.wide?"wide":"tall";
    Object.assign(rocks.style,{left:px(box.left),top:px(box.top),width:px(box.W),height:px(box.H)});
    r.lens={x:w*.5,y:lens.top+lens.height*.5};
    const zoom=Math.min(1.7,1170/Math.max(w,h));
    const W=Math.round(w*zoom),H=Math.round(h*zoom);
    if(fx.width!==W||fx.height!==H){fx.width=W;fx.height=H;}
    place(ring,box.x,box.y,box.size*1.19);
    if(r.stage==="found"){
      place(guest,w*.5,h*.494,box.hero);
      r.aim={x:w*.5,y:h*.494};
    }else{
      place(guest,box.x,box.y,box.size);
      if(reset||!r.aim)r.aim={x:w/2,y:h*.405};
      else r.aim={x:clamp(r.aim.x,0,w),y:clamp(r.aim.y,0,h)};
    }
    paint(r);
  }
  function paint(r){
    if(!r.box||!r.aim)return;
    const {w,h}=r.box,{x,y}=r.aim,l=r.lens;
    const lit=r.stage!=="off",found=r.stage==="found";
    const ctx=fx.getContext("2d");
    ctx.setTransform(fx.width/w,0,0,fx.height/h,0,0);
    ctx.clearRect(0,0,w,h);
    const radius=found?r.box.hero*.84:r.box.r;
    const shade=ctx.createRadialGradient(x,y,0,x,y,lit?radius*1.7:Math.max(w,h)*.69);
    const cover=r.mode==="together"?.52:.64;
    shade.addColorStop(0,lit?"rgba(2,19,49,0)":"rgba(1,27,64,.28)");
    shade.addColorStop(.42,lit?"rgba(2,25,48,.025)":"rgba(2,25,51,.42)");
    shade.addColorStop(.64,"rgba(1,20,47,"+(lit?(found?.1:cover*.86):.53)+")");
    shade.addColorStop(1,"rgba(1,19,42,"+(lit?(found?.32:cover):.7)+")");
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    if(!lit)return;
    // The light originates in the lens, in screen coordinates. Feather the
    // cone with translucent passes and the spot with a single radial gradient.
    const length=Math.hypot(x-l.x,y-l.y);
    ctx.save();ctx.translate(l.x,l.y);ctx.rotate(Math.atan2(y-l.y,x-l.x));
    if(length>36&&!found){
      const cone=ctx.createLinearGradient(0,0,length,0);
      cone.addColorStop(0,"rgba(255,255,194,.072)");
      cone.addColorStop(.5,"rgba(247,255,203,.035)");
      cone.addColorStop(1,"rgba(244,255,226,0)");
      ctx.fillStyle=cone;
      for(let k=0;k<8;k++){
        const span=radius*(.37+k*.079);
        ctx.beginPath();ctx.moveTo(-2,-8);ctx.lineTo(length,-span);ctx.lineTo(length,span);ctx.lineTo(-2,8);
        ctx.closePath();ctx.fill();
      }
    }
    ctx.restore();
    const glow=ctx.createRadialGradient(x,y,0,x,y,radius*1.04);
    glow.addColorStop(0,"rgba(255,249,193,.045)");
    glow.addColorStop(.68,"rgba(255,245,169,.095)");
    glow.addColorStop(.86,found?"rgba(255,250,195,.04)":"rgba(255,244,154,.265)");
    glow.addColorStop(1,"rgba(255,245,170,0)");
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    if(!found){
      ctx.beginPath();ctx.arc(x,y,radius*.858,0,2*Math.PI);
      ctx.strokeStyle="rgba(255,250,184,.51)";ctx.lineWidth=1.6;ctx.stroke();
    }
  }
  function aim(r,p){
    r.aim=p;
    if(r.raf)return;
    r.raf=requestAnimationFrame(()=>{
      r.raf=0;if(active(r))paint(r);
    });
  }
  function stopPointer(r){
    const id=r.finger;
    r.finger=null;r.last=null;r.pendingLamp=null;
    for(const node of [field,lamp])if(id!=null&&node.hasPointerCapture?.(id))node.releasePointerCapture(id);
    clearTimeout(r.dwell);r.dwell=0;
  }
  function finishReveal(r){
    r.reveal=setTimeout(()=>{
      if(!active(r))return;
      if(r.more&&!r.round){
        r.round=1;
        startSearch(r);
      }else r.found(r.kind);
    },r.still?1650:2480);
  }
  function discover(r){
    if(!active(r)||r.stage!=="search")return;
    stopPointer(r);
    device.monitor(false);
    setStage(r,"found");
    const {x,y,w,h,hero,size}=r.box;
    layout(r);
    if(!r.still&&guest.animate){
      // A curved trajectory from the hiding spot towards the porthole.
      const k=size/hero,dx=x-w*.5,dy=y-h*.494;
      const at=(t,s,lift)=>({transform:"translate(-50%, -50%) translate("+
        dx*t+"px,"+(dy*t-lift)+"px) scale("+s+")"});
      r.journey=guest.animate([at(1,k,0),at(.48,(k+1)*.52,h*.05),at(0,1,0)],
        {duration:735,easing:"cubic-bezier(.27,.65,.31,1)"});
    }
    audio.play("found");speak(r);
    finishReveal(r);
  }
  function within(r,a,b=a){
    const {x,y,size}=r.box;
    return distance(x,y,a,b)<=Math.max(31,size*(r.mode==="together"?.68:.53));
  }
  function steer(x,y){
    const r=run;
    if(!active(r)||r.finger!=null||r.stage!=="search"||performance.now()<r.manualUntil)return;
    const {w,h}=r.box;
    const p={x:clamp(x,.02,.98)*w,y:clamp(y,.04,.96)*h};
    aim(r,p);
    if(within(r,p)){
      if(!r.dwell)r.dwell=setTimeout(()=>{r.dwell=0;if(within(r,r.aim))discover(r);},330);
    }else{clearTimeout(r.dwell);r.dwell=0;}
  }
  function startSearch(r){
    r.journey?.cancel();r.journey=null;
    r.misses=0;r.manualUntil=performance.now()+420;
    setStage(r,"search");
    layout(r,true);
    speak(r);
    if(r.tilt&&!r.still)device.monitor(true,steer);
    if(document.activeElement===lamp)field.focus({preventScroll:true});
  }
  function switchOn(){
    const r=run;
    if(!active(r)||performance.now()<r.blockLamp)return;
    if(r.stage==="search"){guide();return;}
    if(r.stage!=="off")return;
    audio.unlock();audio.play("switch");startSearch(r);
  }
  function miss(r){
    if(++r.misses>=2){guide();return;}
    audio.play("pop");
    const p=$("cavePing");
    place(p,r.aim.x,r.aim.y,Math.max(30,r.box.r*.6));
    p.classList.remove("ripple");void p.offsetWidth;p.classList.add("ripple");
  }
  function point(e,r){
    return {x:clamp(e.clientX,0,r.box.w),y:clamp(e.clientY,0,r.box.h)};
  }
  // Children often start a swipe on the lamp itself. Keep a short tap as
  // a switch or hint, but transfer an actual swipe to the same beam as the field.
  function beginDrag(e){
    const r=run;
    if(!active(r)||!e.isPrimary||e.button!==0||r.stage==="found")return;
    const lens=e.currentTarget===lamp;
    audio.unlock();stopPointer(r);
    r.manualUntil=performance.now()+1800;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    r.finger=e.pointerId;r.last=point(e,r);
    if(lens||r.stage==="off"){
      r.pendingLamp={lens};
      return;
    }
    aim(r,r.last);
    if(within(r,r.last))discover(r);
  }
  function drag(e){
    const r=run;
    if(!active(r)||r.finger!==e.pointerId||r.stage==="found")return;
    const next=point(e,r);
    if(r.pendingLamp){
      if(Math.hypot(next.x-r.last.x,next.y-r.last.y)<9)return;
      if(r.stage==="off")switchOn();
      if(r.pendingLamp.lens)r.blockLamp=performance.now()+400;
      r.pendingLamp=null;
    }
    if(r.stage!=="search")return;
    r.manualUntil=performance.now()+1700;
    aim(r,next);
    const hit=within(r,r.last,next);r.last=next;
    if(hit)discover(r);
  }
  function release(e){
    const r=run;
    if(!active(r)||r.finger!==e.pointerId)return;
    drag(e);
    if(r.finger!==e.pointerId)return;
    const waiting=r.pendingLamp;
    if(!waiting&&e.currentTarget===lamp)r.blockLamp=performance.now()+340;
    stopPointer(r);
    if(waiting){
      if(!waiting.lens)switchOn();
    }else miss(r);
  }
  for(const area of [field,lamp]){
    // A quick swipe can leave the browser waiting for a kinetic scroll, even
    // with touch-action:none. It then uses the first tap on the result sheet
    // to stop the fling. Only claim an actual one-finger drag on our beam.
    area.addEventListener("touchmove",e=>{
      if(active(run)&&!run.pendingLamp&&e.cancelable&&e.touches.length===1)e.preventDefault();
    },{passive:false});
    area.addEventListener("pointerdown",beginDrag);
    area.addEventListener("pointermove",drag);
    area.addEventListener("pointerup",release);
    for(const name of ["pointercancel","lostpointercapture"])area.addEventListener(name,e=>{
      if(run?.finger===e.pointerId)stopPointer(run);
    });
  }
  field.addEventListener("pointermove",e=>{
    const r=run;
    if(e.pointerType==="mouse"&&!e.buttons&&active(r)&&r.stage==="search"&&r.finger==null&&!r.tilt)aim(r,point(e,r));
  });
  guest.addEventListener("click",e=>{if(e.detail===0)discover(run);});
  field.addEventListener("keydown",e=>{
    const r=run;
    if(!active(r)||r.stage!=="search")return;
    const move={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
    if(!move)return;
    e.preventDefault();stopPointer(r);r.manualUntil=performance.now()+1800;
    const {w,h,size}=r.box;
    const p={x:clamp(r.aim.x+move[0]*size*.42,0,w),y:clamp(r.aim.y+move[1]*size*.42,0,h)};
    if(within(r,r.aim,p))discover(r);
    else aim(r,p);
  });
  function freeze(){
    const r=run;if(!r)return;
    r.paused=true;stopPointer(r);
    clearTimeout(r.hint);clearTimeout(r.reveal);cancelAnimationFrame(r.raf);r.raf=0;
    r.journey?.cancel();r.journey=null;
    device.monitor(false);root.dataset.paused="";
  }
  function resume(still){
    const r=run;if(!r)return;
    r.paused=false;r.still=still;delete root.dataset.paused;
    layout(r,true);
    if(r.stage==="found")finishReveal(r);
    else guideLater(r);
    if(r.stage==="search"&&r.tilt&&!still)device.monitor(true,steer);
    speak(r);
    (r.stage==="off"?lamp:field).focus({preventScroll:true});
  }
  function stop(){
    if(!run)return;
    freeze();run=null;root.hidden=true;
    fx.width=fx.height=1;
    delete root.dataset.paused;delete root.dataset.stage;
    guest.hidden=true;ring.hidden=true;
    $("cavePing").classList.remove("ripple");
  }
  function start({kind,mode,tilt,side,image,portrait=kind,still,found}){
    stop();
    const r=run={kind,mode,tilt,side,still,found,stage:"off",round:0,paused:false,
      more:mode==="explorer"&&kind==="octopus",finger:null,manualUntil:0,blockLamp:0,raf:0};
    root.hidden=false;root.dataset.kind=kind;root.dataset.mode=mode;
    illustrate(visitor,portrait,image);
    setStage(r,"off");layout(r,true);speak(r);
    lamp.focus({preventScroll:true});
  }
  function resize(){
    if(!active(run))return;
    stopPointer(run);run.journey?.cancel();run.journey=null;
    layout(run,true);
  }
  window.addEventListener("resize",resize);
  scope.BulGrotto={start,stop,freeze,resume,switchOn,guide,illustrate,
    repeat(){if(active(run))speak(run);}};
})(globalThis);
