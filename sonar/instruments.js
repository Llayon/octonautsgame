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
  const video=document.getElementById("feed");
  const app=document.getElementById("app");
  const lamp=document.getElementById("beam");
  let session=0,stream,orientation=false,reference;
  const stopTracks=s=>s?.getTracks().forEach(t=>t.stop());
  function close() {
    ++session;
    const active=stream;
    stream=null;
    video.hidden=true;
    video.pause();
    video.srcObject=null;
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
      video.muted=true;
      video.srcObject=feed;
      video.hidden=false;
      await video.play();
      if(id!==session||document.hidden) return null;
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
    point(.5+turn*1.15,.5-(pitch-reference.pitch)*1.12);
  }
  function monitor(active) {
    orientation=active;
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
  window.BulDevice={camera,close,monitor,permission};
})();
