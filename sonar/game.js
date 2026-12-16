(function homeOcean(){

  "use strict";
  const $=id=>document.getElementById(id);
  const app=$("app"),panel=$("panel"),sheet=$("sheet");
  const sound=window.BulAudio,device=window.BulDevice,water=window.OceanWater;
  const sonar=window.RoomSonar;
  let sampleOn=false,scanOn=true;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const KEY="home-ocean-v1";
  const intro="Сядьте рядом. Пока играете, оставайтесь на месте. Для малышей телефон держит взрослый.";
  const fact="Морской конёк обвивает хвостом морскую траву. Так его не уносит течением.";
  const paths={together:["signal","help"],explorer:["signal","route","bay","anchor"]};
  const names={fish:"За рыбками",bubbles:"За пузырьками"};
  const lines={
    signal:"Кто пускает пузыри? Дай сигнал!",
    help:"Покажи коньку морскую траву!",
    route:"За рыбками или за пузырьками?",
    bay:"За что конёк зацепится хвостом?",
    anchor:"Где у конька якорь? Покажи!",
    swim:"Конёк плывёт к травинке!"
  };
  const hints={
    signal:"Нажми на оранжевую кнопку.",
    help:"Найди зелёные листочки.",
    route:"Выбери рыбок или пузырьки. Оба пути ведут в бухту.",
    bay:"Поищи длинную зелёную травинку.",
    anchor:"Чем конёк держится за травинку?"
  };
  const targets={signal:["sonar"],help:["grass"],route:["fish","bubbles"],bay:["grass"],anchor:["tail"]};
  const startState=()=>({mode:"together",step:"signal",route:""});
  const data={mode:"together",quiet:false,voice:true,still:false,discovered:false,saved:null};
  let stored=true;
  try {
    const raw=JSON.parse(localStorage.getItem(KEY)||"{}");
    for(const key of ["quiet","voice","still","discovered"])data[key]=raw[key]===true||(key==="voice"&&raw[key]!==false);
    if(raw.mode==="explorer")data.mode=raw.mode;
    const s=raw.saved;
    if(s && Object.hasOwn(paths,s.mode) &&
      (paths[s.mode].includes(s.step)||(s.mode==="explorer"&&["lock","moving"].includes(s.step))) &&
      (!["lock","moving","bay","anchor"].includes(s.step)||Object.hasOwn(names,s.route))){
      data.saved={mode:s.mode,step:s.step,route:Object.hasOwn(names,s.route)?s.route:""};
    }
  } catch {stored=false;}
  function save() {
    try{localStorage.setItem(KEY,JSON.stringify(data));stored=true;}
    catch{stored=false;}
  }
  let state=startState(),wantCamera=false,tilt=false,resuming=false,phase="home",page="",epoch=0;
  let timer,hintTimer,noteTimer,motion,restoreFocus,lockedUntil=0,lastAction=0;
  const still=()=>data.still||reduced.matches;
  const icon=name=>{
    const nodes=window.OceanIcons[name];
    const children=nodes.map(([tag,params])=>`<${tag} ${Object.entries(params).map(([k,v])=>`${k}="${v}"`).join(" ")}/>`).join("");
    return `<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24">${children}</svg>`;
  };
  document.querySelectorAll("[data-icon]").forEach(el=>{el.outerHTML=icon(el.dataset.icon);});
  const btn=(action,text,symbol,cls="pill")=>`<button type="button" class="${cls}" data-do="${action}">${symbol?icon(symbol):""}${text}</button>`;
  const primary=(action,text,symbol="Play")=>btn(action,text,symbol,"action gold");
  const toggle=(action,label,symbol,on,detail="")=>`<button type="button" class="switch" role="switch" aria-checked="${on}" data-do="${action}">${icon(symbol)}<span>${label}${detail?`<small>${detail}</small>`:""}</span><i aria-hidden="true"></i></button>`;
  const actions=(...buttons)=>`<div class="actions">${buttons.join("")}</div>`;
  const badge=key=>`<div class="panel-icon">${icon(key)}</div>`;
  const cameraToggle=()=>{
    const secure=window.isSecureContext && location.protocol!=="file:";
    const camera=secure?toggle("camera","Показать мою комнату",wantCamera?"Camera":"CameraOff",wantCamera,
      wantCamera?"Кадры остаются на устройстве. Без записи.":sampleOn?"Камера выключена.":"Играем на рисунке, без камеры."):
      '<p class="fine">Для камеры откройте игру по HTTPS.</p>';
    if(!sonar?.supported)return camera;
    const option=wantCamera?toggle("scanner","Сонар комнаты","Radio",scanOn,
      scanOn?"Сам распознаёт комнату при поворотах. Кадры остаются на устройстве. 18 МБ.":"Только декорация у края экрана. Без распознавания."):
      toggle("sample","Сонар на фото","Radio",sampleOn,
      sampleOn?"Проба на фото гостиной. Без камеры.":"Проверить на готовом снимке · 21 МБ");
    return '<div class="sources">'+camera+option+'</div>';
  };
  const homeButton=()=>btn("home","В меню","House");
  const closeButton=`<button type="button" class="close" data-do="close" aria-label="Закрыть">${icon("X")}</button>`;
  const progressNote=()=>stored?"":'<p class="fine">Память браузера недоступна. Прогресс сохранится только до закрытия страницы.</p>';
  function focusOn(el){
    if(el && !el.hidden)el.focus({preventScroll:true});
  }
  function applyPreferences(){
    sound.configure(!data.quiet,data.voice);
    document.querySelectorAll('[data-do="sound"]').forEach(el=>{
      el.setAttribute("aria-label",data.quiet?"Включить звук":"Выключить звук");
      el.innerHTML=icon(data.quiet?"VolumeX":"Volume2");
    });
    document.documentElement.dataset.motion=still()?"low":"full";
    water.reduce(still());
  }
  function toast(text){
    clearTimeout(noteTimer);
    $("notice").textContent=text;
    $("notice").hidden=false;
    noteTimer=setTimeout(()=>{$("notice").hidden=true;},3200);
  }
  function cancel(){
    ++epoch;
    clearTimeout(timer);
    clearTimeout(hintTimer);
    clearTimeout(noteTimer);
    $("notice").hidden=true;
    motion?.cancel();
    motion=null;
    document.querySelectorAll(".guide,.ping").forEach(el=>el.classList.remove("guide","ping"));
  }
  function rest(){
    cancel();
    sonar?.stop();
    device.close();
    device.monitor(false);
    sound.hush();
    water.pause();
  }
  function dismiss(){
    if(!page)return;
    page="";
    if(panel.close)panel.close();
    else panel.removeAttribute("open");
    app.inert=false;
    sheet.innerHTML="";
    panel.removeAttribute("data-page");
  }
  function show(key,heading,body,close=false){
    const same=page===key;
    const focused=same?document.activeElement?.dataset?.do:null;
    if(!page)restoreFocus=document.activeElement;
    page=key;
    panel.dataset.page=key;
    const oldScroll=panel.scrollTop;
    sheet.innerHTML=`${close?closeButton:""}<h2 tabindex="-1" id="heading">${heading}</h2>${body}`;
    if(!panel.open){
      app.inert=true;
      if(panel.showModal)panel.showModal();
      else panel.setAttribute("open","");
    }
    const previous=focused?sheet.querySelector(`[data-do="${focused}"]`):null;
    const systemSwitch=sheet.querySelector('[data-do="motion"]');
    if(systemSwitch&&reduced.matches)systemSwitch.disabled=true;
    focusOn(previous||$("heading"));
    panel.scrollTop=same?oldScroll:0;
  }


  function home(){
    rest();
    dismiss();
    app.dataset.scene=phase="home";
    $("home").hidden=false;
    document.querySelector(".skip").hidden=false;
    $("dive").hidden=$("ocean").hidden=true;
    $("playText").textContent=data.saved?"Продолжить":"Играть";
    $("newGame").hidden=!data.saved;
    document.querySelector(".journal").classList.toggle("has-entry",data.discovered);
    wantCamera=false;
    sampleOn=false;
    scanOn=true;
    applyPreferences();
    water.scene("home");
  }
  function setup(){
    water.pause();
    const mode=(id,title,age,symbol)=>`<button type="button" class="select" aria-pressed="${state.mode===id}" data-do="${id}">${icon(symbol)}<b>${title}</b><small>${age}</small></button>`;
    const options=`<div class="modes">${mode("together","Вместе","3–4 года","UsersRound")}${mode("explorer","Исследователь","5–7 лет","Compass")}</div>`;
    const current=`<p>${state.mode==="together"?"Вместе · 3–4 года":"Исследователь · 5–7 лет"}</p>`;
    show("setup",resuming?"Вернуться к коньку?":"Кто за штурвалом?",
      (resuming?current:options)+`<p class="fine">${intro}</p>`+cameraToggle()+progressNote()+primary("begin",resuming?"Продолжить":"Погрузиться"),true);
  }
  function settings(message=""){
    water.pause();
    show("settings","Для взрослых",
      toggle("settingsSound","Звуки игры","Volume2",!data.quiet)+
      toggle("voice","Голос Буля","AudioLines",data.voice,sound.hasVoice?"Русский голос устройства":"Устройство не нашло русский голос. Читайте вместе.")+
      toggle("motion","Меньше движения","Waves",still(),reduced.matches?"Включено в системе":"Меньше пузырьков и короче переходы")+
      toggle("tilt","Поворот телефона","Compass",tilt,"Управлять лучом. Можно вести пальцем.")+
      `<p class="fine">${message||"Камеру можно выбрать перед погружением. Кадры и движения телефона не сохраняются."}</p>`+
      (sonar?.supported?btn("aboutSonar","Как работает сонар","Info","minor about-sonar"):"")+
      progressNote()+
      actions(btn("close","Готово","Check"),btn("clear","Стереть прогресс","","minor")),true);
  }
  function aboutSonar(){
    show("aboutSonar","Сонар Буля",
      '<p>Покажите комнату и подержите телефон ровно. Стены станут океаном, пол — песчаным дном, а мебель — рифами. На столе может открыться грот, на ковре вырасти морской луг, а из окна засиять лучи.</p>'+
      '<p class="fine">Сонар проверяет кадр на устройстве при старте, в бухте и после поворота. Он может ошибаться. Играйте сидя. Для нового сигнала нажмите кнопку с волнами внизу.</p>'+
      '<p class="fine">Без камеры попробуйте «Сонар на фото». Миссию можно пройти и без сонара.</p>'+
      '<p class="fine source-credit">Фото «Living room area» · Adele Berenstein · CC BY 2.0. <a href="sonar/CREDITS.txt" target="_blank" rel="noopener noreferrer">Источники и лицензии</a></p>'+
      btn("settings","К настройкам","ChevronLeft"),true);
  }
  function clearDialog(){
    show("clear","Стереть прогресс?",
      `<p>Карточка конька и незаконченная миссия исчезнут из этого браузера.</p>`+
      actions(btn("settings","Отмена"),btn("erase","Стереть","Trash2")),true);
  }
  function journal(finished=false){
    rest();
    if(!data.discovered) {
      show("journal","Журнал открытий",
        badge("BookOpen")+`<p>Первая страница ждёт морского конька. Помоги ему удержаться в течении!</p>`+
        progressNote()+primary("setup",data.saved?"Продолжить":"Играть"),true);
      return;
    }
    const invitation=state.mode==="together"?"Согнём пальчик, как конёк сгибает хвостик?":"Как ты назовёшь нашего конька?";
    const label=finished?"Открытие в журнале":"Журнал открытий";
    show(finished?"finish":"journal","Морской конёк",
      `<div class="entry">${icon("BookOpen")}${label}</div><img class="reward" src="assets/hold.webp" alt="Хвост конька обвился вокруг травинки"><p class="fact">${fact}</p>`+
      (finished?`<p class="fine">${invitation}</p>`:"")+progressNote()+
      (finished?actions(primary("again","Ещё раз","RotateCcw"),homeButton()):btn("close","Готово","Check")),!finished);
    if(finished) {
      sound.play("win");
      sound.say(`Держится хвостиком! ${fact} ${invitation}`,720);
    }
  }
  function pause(){
    if(phase==="home"||["lock","moving","finish"].includes(page))return;
    rest();
    show("pause","Пауза",
      badge("Pause")+`<p class="fine">Камера выключена. Миссия ждёт вас.</p>`+cameraToggle()+
      actions(primary("begin","Продолжить"),homeButton())+progressNote());
  }
  function lock(){
    rest();
    show("lock","Передай штурвал взрослому",
      `<p>${state.route==="fish"?"Рыбки привели нас в бухту!":"Дорожка пузырьков привела нас в бухту!"}</p><p class="fine">Камера выключена. Можно остаться на месте. Если переходите, сначала уберите телефон.</p>`+
      cameraToggle()+actions(primary("here","Остаться здесь","House"),btn("move","Сменить комнату","DoorOpen"))+
      btn("home","В меню","","minor"));
  }
  function moving(){
    rest();
    show("moving","Переход в бухту",
      `<p>Уберите телефон. Продолжайте, когда все снова сядут.</p><p class="fine">Пока вы идёте, камера и звук выключены.</p>`+
      cameraToggle()+actions(primary("here","Мы уже сели","Check"),btn("lock","Назад","ChevronLeft")));
  }
  function fallback(reason){
    rest();
    wantCamera=false;
    sampleOn=false;
    show("cameraError","Плывём дальше?",
      badge("CameraOff")+`<p>${reason}</p><p class="fine">На рисунке можно пройти ту же миссию с этого места.</p>`+
      actions(primary("draw","На рисунке","Image"),btn("retry","Повторить","Camera"))+homeButton());
  }
  function checkpoint(){
    data.mode=state.mode;
    data.saved={...state};
    save();
  }
  async function begin(){
    rest();
    checkpoint();
    if(state.step==="lock"){lock();return;}
    if(state.step==="moving"){moving();return;}
    // Make the scene visible behind the permission dialog for inline video on iOS.
    app.dataset.scene=phase=state.step;
    app.toggleAttribute("data-bay",["bay","anchor"].includes(state.step));
    $("home").hidden=true;
    document.querySelector(".skip").hidden=true;
    $("ocean").hidden=false;
    $("dive").hidden=true;
    if(wantCamera) {
      const current=epoch;
      show("request","Включаем камеру",
        `<p class="fine">Покажем комнату за стеклом батискафа. Игра не записывает видео.</p>`+
        actions(btn("draw","Играть на рисунке","Image"),homeButton()));
      const result=await device.camera(()=>fallback("Камера отключилась."));
      if(current!==epoch||result===null)return;
      if(result){fallback(result);return;}
    }
    dismiss();
    $("dive").hidden=false;
    if(sonar?.supported && ((wantCamera&&scanOn)||sampleOn)){
      sonar.start(sampleOn?"sample":"camera",still());
    }
    render();
  }


  function say(line,delay=0){
    $("line").textContent=line;
    sound.say(line,delay);
  }
  function guide(){
    const list=targets[phase];
    if(!list||page)return;
    for(const id of list) {
      const el=$(id);
      el.classList.remove("guide");
      void el.offsetWidth;
      el.classList.add("guide");
    }
    say(hints[phase]);
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{
      if(!page&&lines[phase]) $("line").textContent=lines[phase];
    },5500);
  }
  function scheduleHint(){
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{
      if(page)return;
      sound.say(lines[phase]);
      hintTimer=setTimeout(guide,6500);
    },10000);
  }
  function render(effect=""){
    cancel();
    dismiss();
    const step=state.step;
    app.dataset.scene=phase=step;
    const steps=paths[state.mode], index=steps.indexOf(step);
    $("progress").innerHTML=steps.map((s,i)=>`<i class="${i===index?"current":i<index?"done":""}"></i>`).join("");
    $("progress").setAttribute("aria-label",`Шаг ${index+1} из ${steps.length}`);
    const visible={
      signal:["sonar"],
      route:["friend","fish","bubbles"],
      help:["friend","grass"],
      bay:["friend","bubble","grass"],
      anchor:["hold","answer"]
    }[step];
    for(const id of ["friend","hold","fish","bubbles","bubble","grass","sonar","answer"])$(id).hidden=!visible.includes(id);
    $("bubble").disabled=false;
    $("bubble").style.visibility="";
    $("hint").disabled=false;
    $("tail").disabled=false;
    document.querySelectorAll("#actors button").forEach(el=>{el.disabled=false;});
    water.scene(step);
    device.monitor(tilt && !still());
    const fromSignal=effect==="signal";
    sonar?.scene(step);
    if(fromSignal)sonar?.request();
    if(effect)sound.play(effect);
    const prompt=fromSignal?"Вот морской конёк! "+lines[step]:lines[step];
    say(prompt,fromSignal?600:0);
    if(fromSignal)water.burst(.5,.55,32,true);
    if(step==="bay"){
      water.arrive(state.route);
      if(!still()&&$("friend").animate){
        const edge=state.route==="fish"?-1:1;
        motion=$("friend").animate([
          {transform:`translate(${edge*innerWidth*.45}px,-5vh)`,opacity:0},
          {transform:"translate(0,0)",opacity:1}
        ],{duration:900,easing:"ease-out"});
      }
    }
    lockedUntil=(effect?performance.now():lastAction)+210;
    scheduleHint();
    if(document.activeElement===document.body||!document.activeElement?.getClientRects().length)focusOn($("actors"));
  }
  function finish(){
    data.saved=null;
    data.discovered=true;
    save();
    phase="finish";
    journal(true);
  }
  function setStep(step,effect){
    state.step=step;
    checkpoint();
    if(step==="lock")lock();
    else if(step==="moving")moving();
    else render(effect);
  }
  function swim(route){
    cancel();
    sound.hush();
    const start=epoch;
    const sailing=route!=="grass";
    const dir=route==="fish"?-1:1;
    const duration=still()?420:sailing?2350:1950;
    phase=sailing?"travel":"swim";
    sonar?.scene(phase);
    // Keep layout pinned during the passage so all hit areas stay in their starting places.
    document.querySelectorAll("#actors button").forEach(el=>el.disabled=true);
    $("hint").disabled=true;
    $(route).classList.add("guide");
    motion?.cancel();
    motion=null;
    if(sailing)$(route==="fish"?"bubbles":"fish").hidden=true;
    else $("bubble").hidden=true;
    $("line").textContent=sailing?names[route]+"!":lines.swim;
    if(!still())sound.play("motor");else sound.play("pop");
    const startPos=$("friend").getBoundingClientRect();
    const end=$(route).getBoundingClientRect();
    const cx=startPos.left+startPos.width/2,cy=startPos.top+startPos.height/2;
    let dx=end.left+end.width/2-cx,dy=end.top+end.height/2-cy;
    if(sailing){dx=dir*innerWidth*.74;dy=(innerHeight*.45-cy);}
    else dx-=end.width*.26;
    water.travel(route,duration,cx,cy,dx,dy);
    if(!still()&&$("friend").animate){
      const dip=Math.min(innerHeight*.07,36);
      const points=[[0,0],[.15,-dip*.72],[.34,-dip],[.55,-dip*.45],[.8,dip*.1],[1,0]];
      motion=$("friend").animate(points.map(([k,offset])=>({
        transform:`translate(${dx*k}px,${dy*k+offset}px) scaleX(${dir})`
      })),{duration,easing:"ease-in-out",fill:"forwards"});
    }
    timer=setTimeout(()=>{
      if(epoch!==start||page)return;
      if(sailing){
        state.route=route;
        setStep("lock");
      }else if(state.mode==="together"){
        $("grass").hidden=$("friend").hidden=true;
        $("hold").hidden=false;
        $("tail").disabled=true;
        $("line").textContent="Держится хвостиком!";
        sound.play("pop");
        water.burst(.5,.57,16);
        timer=setTimeout(()=>{if(start===epoch&&!page)finish();},still()?310:1250);
      }
      else setStep("anchor","pop");
    },duration);
  }
  function pop(){
    const el=$("bubble");
    if(el.disabled)return;
    const r=el.getBoundingClientRect();
    water.burst((r.left+r.width/2)/innerWidth,(r.top+r.height/2)/innerHeight,18);
    el.disabled=true;
    el.style.visibility="hidden";
    sound.play("pop");
    say("Хлоп! Пузырь лопнул. Что ещё попробуем?",180);
    clearTimeout(hintTimer);
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(page||phase!=="bay")return;
      el.disabled=false;
      el.style.visibility="";
      $("line").textContent=lines.bay;
      scheduleHint();
    },4100);
  }


  function openSetup(resume){
    resuming=Boolean(resume&&data.saved);
    state=resuming?{...data.saved}:{...startState(),mode:data.mode};
    wantCamera=false;
    sampleOn=false;
    scanOn=true;
    setup();
  }
  function changeSource(key){
    if(key==="scanner")scanOn=!scanOn;
    else if(key==="camera"){wantCamera=!wantCamera;sampleOn=false;}
    else{sampleOn=!sampleOn;wantCamera=false;}
    if(page==="pause")pause();
    else if(page==="lock")lock();
    else if(page==="moving")moving();
    else setup();
  }
  function back(){
    if(page==="clear"||page==="aboutSonar"){settings();return;}
    if(["setup","settings","journal"].includes(page)){
      home();
      if(restoreFocus?.isConnected)focusOn(restoreFocus);
    }else if(!page&&phase!=="home")pause();
    else if(page==="request")pause();
  }
  async function act(key){
    if(!page&&phase!=="home"&&!["pause","sound","hint"].includes(key)&&performance.now()<lockedUntil)return;
    lastAction=performance.now();
    sound.unlock();
    switch(key){
      case "new":case "again": openSetup(false);break;
      case "setup":openSetup(true);break;
      case "settings":settings();break;
      case "aboutSonar":aboutSonar();break;
      case "clear":clearDialog();break;
      case "erase":
        data.discovered=false;
        data.saved=null;
        data.mode="together";
        state=startState();
        save();
        home();
        toast("Журнал и прогресс очищены.");
        break;
      case "journal":journal();break;
      case "close":back();break;
      case "home":home();break;
      case "sound":case "settingsSound":
        data.quiet=!data.quiet;
        applyPreferences();
        save();
        if(!data.quiet){
          sound.unlock();
          sound.play("pop");
          if(!page&&lines[phase])sound.say(lines[phase],270);
        }
        if(page==="settings")settings();
        break;
      case "voice":
        data.voice=!data.voice;
        applyPreferences();save();settings();
        if(data.voice&&sound.hasVoice)sound.say("Капитан, я Буль! Готов к погружению.");
        break;
      case "motion":
        data.still=!data.still;
        applyPreferences();save();settings();
        break;
      case "tilt":{
        const id=epoch;
        const enabled=!tilt&&await device.permission();
        if(page!=="settings"||id!==epoch)return;
        const denied=!tilt&&!enabled;
        tilt=enabled;
        settings(denied?"Нет доступа к поворотам. Ведите луч пальцем.":tilt&&still()?"Чтобы включить луч, выключите уменьшение движения.":"");
        break;
      }
      case "together":case "explorer":
        state.mode=key;
        sound.play("tap");
        setup();break;
      case "camera":case "sample":case "scanner":changeSource(key);break;
      case "scan":if(sonar?.request())sound.play("signal");break;
      case "retry":wantCamera=true;begin();break;
      case "draw":sampleOn=wantCamera=false;begin();break;
      case "begin":begin();break;
      case "pause":pause();break;
      case "here":state.step="bay";begin();break;
      case "lock":setStep("lock");break;
      case "move":setStep("moving");break;
      case "hint":guide();break;
      case "signal":
        if(phase==="signal")setStep(state.mode==="together"?"help":"route","signal");
        break;
      case "fish":case "bubbles":if(phase==="route")swim(key);break;
      case "grass":if(phase==="help"||phase==="bay")swim(key);break;
      case "bubble":if(phase==="bay")pop();break;
      case "answer":case "tail":if(phase==="anchor")finish();break;
    }
  }
  document.addEventListener("click",event=>{
    const button=event.target.closest("button[data-do]");
    if(!button || button.disabled || (page&&!panel.contains(button)))return;
    act(button.dataset.do);
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&!page){event.preventDefault();back();}
    if(event.repeat && ["Enter"," "].includes(event.key))event.preventDefault();
  });
  panel.addEventListener("cancel",e=>{e.preventDefault();back();});
  function background(){
    if((!page&&phase!=="home")||page==="request")pause();
    else rest();
  }
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden)background();
    else if(phase==="home"&&!page)water.scene("home");
  });
  window.addEventListener("pagehide",background);
  window.addEventListener("pageshow",()=>{if(!page&&phase==="home")water.scene("home");});
  reduced.addEventListener?.("change",()=>{
    applyPreferences();
    if(!page&&phase!=="home")pause();
  });
  home();
})();
