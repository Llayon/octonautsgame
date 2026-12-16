(function instruments(){
  "use strict";
  let ctx, gain, voice, loud=true, speak=true, toneToken=0;
  const speech=window.speechSynthesis;
  function refreshVoice(){
    voice=speech?.getVoices().find(v=>v.localService && /^ru\b/i.test(v.lang));
  }
  refreshVoice();
  speech?.addEventListener?.("voiceschanged",refreshVoice);
  function unlock() {
    if(!loud) return;
    try {
      if(!ctx) {
        const Audio=window.AudioContext||window.webkitAudioContext;
        if(!Audio) return;
        ctx=new Audio();
        gain=ctx.createGain();
        gain.gain.value=.45;
        gain.connect(ctx.destination);
      }
      if(ctx.state!=="running") ctx.resume().catch(()=>{});
    } catch {ctx=null;}
  }
  function note(start,end,seconds,delay=0,level=.18,type="sine") {
    if(!loud||!ctx||!gain) return;
    const oscillator=ctx.createOscillator(), envelope=ctx.createGain();
    const t=ctx.currentTime+delay;
    oscillator.type=type;
    oscillator.frequency.setValueAtTime(start,t);
    oscillator.frequency.exponentialRampToValueAtTime(end,t+seconds*.7);
    envelope.gain.setValueAtTime(.0001,t);
    envelope.gain.exponentialRampToValueAtTime(level,t+Math.min(.045,seconds*.24));
    envelope.gain.exponentialRampToValueAtTime(.0001,t+seconds);
    oscillator.connect(envelope);
    envelope.connect(gain);
    oscillator.start(t);
    oscillator.stop(t+seconds+.01);
  }
  function play(effect) {
    if(!loud) return;
    if(effect==="signal"){
      note(720,740,1,0,.24);
      note(740,745,.72,.24,.09);
      note(260,860,.23,.49,.21);
      note(350,1120,.2,.6,.18);
    }else if(effect==="pop"){
      note(480,1340,.17);
      note(240,730,.18,.1);
    }else if(effect==="switch"){
      note(280,490,.09,0,.2,"triangle");
      note(740,1480,.29,.04,.14);
    }else if(effect==="found"){
      [523,659,784,1047].forEach((f,i)=>note(f*.84,f,.36,i*.09,.13));
    }else if(effect==="motor"){
      note(87,132,2.1,0,.22,"triangle");
      note(94,145,1.8,.14,.13);
      [0,.16,.29,.88,1.05,1.2].forEach((t,i)=>note(280+i*45,590+i*80,.16,t,.075));
    }else if(effect==="win"){
      [392,494,587,784].forEach((f,i)=>note(f,f,.64,.14*i,.16));
    }else note(360,680,.15);
  }
  function hush() {
    ++toneToken;
    speech?.cancel();
    if(gain){
      gain.disconnect();
      gain=ctx.createGain();
      gain.gain.value=.45;
      gain.connect(ctx.destination);
    }
  }
  function say(words,delay=0) {
    const current=++toneToken;
    if(!speak||!loud||!speech||!window.SpeechSynthesisUtterance) return;
    speech.cancel();
    const start=()=>{
      if(current!==toneToken||document.hidden) return;
      if(!voice) refreshVoice();
      if(!voice) return;
      const line=new SpeechSynthesisUtterance(words);
      line.lang=voice.lang;
      line.voice=voice;
      line.rate=.91;
      line.volume=.9;
      speech.speak(line);
    };
    if(delay) setTimeout(start,delay);
    else start();
  }
  window.BulAudio={
    play,unlock,hush,say,
    get hasVoice(){refreshVoice();return Boolean(voice);},
    configure(sound,narration){
      loud=sound; speak=narration;
      if(!loud) hush();
      else if(!speak) {++toneToken; speech?.cancel();}
    }
  };
})();

(function instruments(){
  "use strict";
  // This inactive placeholder never receives a stream. WebKit can retain the
  // previous camera layer's rotation/scale when a video element is reused.
  const idle=document.getElementById("feed");
  const ocean=document.getElementById("ocean"),interior=document.getElementById("interior");
  const app=document.getElementById("app");
  const lamp=document.getElementById("beam");
  let session=0,stream,video=null,orientation=false,reference;

  // One centre crop for both the live preview and the optional scene scanner.
  // Read the window, not the oversized video rectangle that we are about to set.
  function crop(source){
    const w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight;
    const {width,height}=ocean.getBoundingClientRect();
    if(!(w&&h&&width&&height))return null;
    const scale=Math.max(width/w,height/h),sw=width/scale,sh=height/scale;
    return {width,height,view:[(w-sw)/2,(h-sh)/2,sw,sh],
      drawWidth:w*scale,drawHeight:h*scale,size:[w,h,width,height].join("/")};
  }
  function fit(){
    if(!video)return;
    const rect=crop(video);
    if(!rect)return;
    const {width,height,drawWidth,drawHeight}=rect;
    // Keep the element at the frame's true aspect ratio. Only the excess on
    // either side gets clipped by the game viewport. No per-frame canvas copy.
    Object.assign(video.style,{
      width:drawWidth+"px",height:drawHeight+"px",objectFit:"fill",
      left:(width-drawWidth)/2+"px",top:(height-drawHeight)/2+"px",right:"auto",bottom:"auto"
    });
  }
  const resizeObserver=window.ResizeObserver?new ResizeObserver(fit):null;
  function showFeed(feed){
    const next=idle.cloneNode(false);
    next.hidden=false;
    next.playsInline=true;
    next.setAttribute("webkit-playsinline","");
    next.muted=true;
    next.defaultMuted=true;
    for(const type of ["loadedmetadata","resize","playing"])next.addEventListener(type,fit);
    idle.replaceWith(next);
    video=next;
    resizeObserver?.observe(ocean);
    window.addEventListener("resize",fit);
    window.visualViewport?.addEventListener("resize",fit);
    next.srcObject=feed;
    return next.play();
  }
  const stopTracks=s=>s?.getTracks().forEach(t=>t.stop());
  function close() {
    ++session;
    const active=stream;
    stream=null;
    resizeObserver?.disconnect();
    window.removeEventListener("resize",fit);
    window.visualViewport?.removeEventListener("resize",fit);
    if(video){
      const old=video;video=null;
      for(const type of ["loadedmetadata","resize","playing"])old.removeEventListener(type,fit);
      old.pause();
      old.srcObject=null;
      old.replaceWith(idle);
    }
    interior.hidden=false;
    delete app.dataset.camera;
    stopTracks(active);
  }
  async function camera(interrupted) {
    close();
    if(!window.isSecureContext) return "Для камеры нужна защищённая страница HTTPS.";
    if(!navigator.mediaDevices?.getUserMedia) return "Камера недоступна в этом браузере.";
    const id=session;
    try {
      const feed=await navigator.mediaDevices.getUserMedia({
        audio:false,
        video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}}
      });
      if(id!==session||document.hidden){stopTracks(feed);return null;}
      stream=feed;
      const track=feed.getVideoTracks()[0];
      if(!track||track.readyState==="ended") throw Error("ended");
      const lost=()=>{
        if(id===session){close();interrupted();}
      };
      track.addEventListener("ended",lost,{once:true});
      track.addEventListener("mute",()=>{
        setTimeout(()=>{if(track.muted)lost();},1800);
      });
      await showFeed(feed);
      if(id!==session)return null;
      if(document.hidden){close();return null;}
      fit();
      interior.hidden=true;
      app.dataset.camera="on";
      return "";
    } catch (e) {
      if(id!==session)return null;
      close();
      if(e.name==="NotAllowedError"||e.name==="SecurityError") return "Нет разрешения на камеру.";
      if(e.name==="NotFoundError")return "Камера не найдена.";
      return "Камера не включилась. Возможно, она занята.";
    }
  }
  let onTilt=null;
  function point(x,y) {
    const clamp=n=>Math.min(.95,Math.max(.05,n));
    const a=clamp(x),b=clamp(y);
    lamp.style.setProperty("--x",a*100+"%");
    lamp.style.setProperty("--y",b*100+"%");
    document.querySelectorAll("#actors button:not([hidden])").forEach(el=>{
      const r=el.getBoundingClientRect();
      const near=Math.hypot((a*innerWidth-r.left-r.width/2)/Math.max(r.width,98),(b*innerHeight-r.top-r.height/2)/Math.max(r.height,98));
      el.toggleAttribute("data-lit",near<.64);
    });
  }
  function tilt(event) {
    if(!orientation||event.beta==null||event.gamma==null) return;
    const rad=Math.PI/180, a=(event.alpha||0)*rad, b=event.beta*rad, g=event.gamma*rad;
    // The camera looks along the device's negative z axis. Use its horizontal bearing.
    const x=-Math.cos(a)*Math.sin(g)-Math.sin(a)*Math.sin(b)*Math.cos(g);
    const y=-Math.sin(a)*Math.sin(g)+Math.cos(a)*Math.sin(b)*Math.cos(g);
    const heading=Math.atan2(x,y);
    const pitch=Math.asin(Math.max(-1,Math.min(1,-Math.cos(b)*Math.cos(g))));
    if(!reference)reference={heading,pitch};
    const delta=heading-reference.heading;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    // A close-up can use the same permission and calibration as the main dive.
    const aim=onTilt||point;
    aim(.5+turn*1.15,.5-(pitch-reference.pitch)*1.12);
  }
  function monitor(active,callback=null) {
    orientation=active;
    onTilt=active?callback:null;
    reference=null;
    window.removeEventListener("deviceorientation",tilt);
    if(active) window.addEventListener("deviceorientation",tilt);
    point(.5,.5);
  }
  window.addEventListener("resize",()=>{reference=null;});
  document.getElementById("actors").parentElement.addEventListener("pointermove",e=>{
    if(!orientation && e.isPrimary)point(e.clientX/innerWidth,e.clientY/innerHeight);
  });
  async function permission() {
    if(!window.isSecureContext||!window.DeviceOrientationEvent) return false;
    const api=window.DeviceOrientationEvent;
    try {
      return !api.requestPermission || await api.requestPermission()==="granted";
    }catch{return false;}
  }
  window.BulDevice={camera,close,crop,monitor,permission};
})();
