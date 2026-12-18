(function homeOcean(){

  "use strict";
  const $=id=>document.getElementById(id);
  const app=$("app"),panel=$("panel"),sheet=$("sheet");
  // The main Pages link shares the terrain asset directory via <base>.
  document.querySelector(".skip").href=location.href.split("#")[0]+"#play";
  const sound=window.BulAudio,device=window.BulDevice,water=window.OceanWater;
  const sonar=window.RoomSonar,reef=window.ReefStage,grotto=window.BulGrotto;
  let illustration="left",preparation=null,scanToken=0,waiting=0,choiceMade=false,arrive=null;
  let photoScene="living";
  // A shared demo link preselects a built-in scene on the first setup only.
  // It can never opt into a camera, nor start any download on its own.
  let demoRequested=!!sonar?.supported&&new URLSearchParams(location.search).get("demo")==="playroom";
  const source=()=>sampleOn?(photoScene==="playroom"?"playroom":"sample"):wantCamera?"camera":"illustration";
  const usesSonar=()=>sonar?.supported&&(sampleOn||(wantCamera&&scanOn));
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
    gate:"Покажи проход над рифом!",
    bay:"За что конёк зацепится хвостом?",
    anchor:"Где у конька якорь? Покажи!",
    swim:"Конёк плывёт к травинке!"
  };
  const hints={
    signal:"Нажми на оранжевую кнопку.",
    help:"Найди зелёные листочки.",
    route:"Выбери рыбок или пузырьки. Оба пути ведут в бухту.",
    gate:"Коснись золотого кольца над рифом.",
    bay:"Поищи длинную зелёную травинку.",
    anchor:"Чем конёк держится за травинку?"
  };
  const targets={signal:["sonar"],help:["grass"],route:["fish","bubbles"],gate:["gate"],bay:["grass"],anchor:["tail"]};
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
  const CAVE_KEY="home-ocean-grotto-v1";
  const finds={octopus:false,hermit:false,last:""};
  try{
    const book=JSON.parse(localStorage.getItem(CAVE_KEY)||"{}");
    finds.octopus=book?.octopus===true;
    finds.hermit=book?.hermit===true;
    if(["octopus","hermit"].includes(book?.last))finds.last=book.last;
  }catch{stored=false;}
  function saveFinds(){
    try{
      if(finds.octopus||finds.hermit)localStorage.setItem(CAVE_KEY,JSON.stringify(finds));
      else localStorage.removeItem(CAVE_KEY);
    }catch{stored=false;}
  }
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
  const segment=(key,label,symbol,active)=>
    '<button type="button" class="segment" data-do="'+key+'" aria-pressed="'+active+'">'+
      (symbol?icon(symbol):"")+label+"</button>";
  function cameraToggle(full=false,paused=false){
    const standalone=document.documentElement.hasAttribute("data-offline");
    const secure=!standalone&&window.isSecureContext&&location.protocol!=="file:";
    const drawing=source()==="illustration",demo=full||paused;
    const tabs='<div class="segments" role="group" aria-label="Что за иллюминатором">'+
      segment("illustration","Рисунок","Image",drawing)+
      (sonar?.supported?segment("sample","Фото","Images",sampleOn):"")+
      (secure?segment("camera","Камера","Camera",wantCamera):"")+"</div>";
    let field="";
    const canChoose=demo&&!quest&&["signal","route","help"].includes(state.step);
    if(drawing&&canChoose){
      field='<div class="variants"><p class="fine">Риф на рисунке</p>'+
        '<div class="segments" role="group" aria-label="Где будет риф">'+
        segment("left","Слева","ArrowLeft",illustration==="left")+
        segment("right","Справа","ArrowRight",illustration==="right")+
        segment("none","Без рифа","",illustration==="none")+"</div></div>";
    }else if(wantCamera&&sonar?.supported){
      field=toggle("scanner","Сонар комнаты","Radio",scanOn,
        scanOn?"Сам распознаёт комнату при поворотах. Кадры остаются на устройстве. 18 МБ.":"Только декорация у края экрана. Без распознавания.");
    }else if(sampleOn){
      const room=photoScene==="playroom";
      const photoNote=quest?(room?"Детская с окном и ковром.":"Гостиная со столиком.")+" Карта дна готова. Камера не нужна.":
        room?"Пример с окном и ковром. Без камеры, около 19 МБ.":"Фото со столиком и креслом. Без камеры, около 21 МБ.";
      field='<div class="variants"><div class="segments" role="group" aria-label="Комната для пробы">'+
        segment("living","Гостиная","",!room)+segment("playroom","Детская","",room)+'</div>'+
        '<p class="fine">'+photoNote+'</p></div>';
    }
    if(full&&usesSonar()&&!(sampleOn&&quest)&&(quest||!["lock","moving"].includes(state.step))){
      field+='<div class="prepare">'+btn("prepare","Подготовить сонар","Radio")+
        '<span id="prepStatus" role="status">Камера выключена</span></div>';
    }
    const note=secure||standalone?"":'<p class="fine">Для камеры откройте игру по HTTPS.</p>';
    if(standalone&&!field)return "";
    return '<div class="sources">'+(secure||sonar?.supported?tabs:"")+field+note+'</div>';
  }
  function showPreparation(){
    const el=sheet.querySelector('[data-do="prepare"]');
    if(!el||!preparation||page!=="setup")return;
    const {status,text}=preparation;
    el.disabled=status!=="error";
    el.innerHTML=icon(status==="ready"?"Check":"Radio")+
      (status==="ready"?"Сонар готов":status==="error"?"Повторить":"Готовлю сонар");
    $("prepStatus").textContent=status==="ready"?(quest?"Можно позвать рака":"Можно дать сигнал"):text;
    sheet.querySelector('[data-do="begin"]').innerHTML=icon("Play")+
      (status!=="ready"?"Играть сразу":resuming?"Продолжить":"Погрузиться");
  }
  function prepare(){
    if(page!=="setup"||!usesSonar()||(sampleOn&&quest))return;
    sonar.prepare(source(),(status,text)=>{
      if(page!=="setup")return;
      preparation={status,text};
      showPreparation();
    });
  }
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
    ++scanToken;
    clearTimeout(waiting);
    arrive=null;
    clearTimeout(timer);
    clearTimeout(hintTimer);
    clearTimeout(noteTimer);
    $("notice").hidden=true;
    motion?.cancel();
    motion=null;
    document.querySelectorAll(".guide,.ping").forEach(el=>el.classList.remove("guide","ping"));
  }
  function rest(keepWarm=false){
    cancel();
    preparation=null;
    if(phase==="moor"){moor?.stop();$("dive").hidden=true;}
    if(phase==="shell"){shell?.stop();$("dive").hidden=true;}
    if(!keepWarm)sonar?.stop();
    reef.reset();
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
    for(const pic of sheet.querySelectorAll("img[data-portrait]")){
      const kind=pic.dataset.portrait;
      grotto.illustrate(pic,kind,fieldGuide[kind].src);
    }
    const previous=focused?sheet.querySelector(`[data-do="${focused}"]`):null;
    const systemSwitch=sheet.querySelector('[data-do="motion"]');
    if(systemSwitch&&reduced.matches)systemSwitch.disabled=true;
    focusOn(previous||$("heading"));
    panel.scrollTop=same?oldScroll:0;
  }


  function home(){
    grotto?.stop();visit=null;pausedMap=null;
    $("cavePlay").hidden=!grotto;
    rest();
    dismiss();
    quest=mooring=null;
    $("anchorPlay").hidden=!moor;
    app.dataset.scene=phase="home";
    delete app.dataset.mirror;
    $("home").hidden=false;
    document.querySelector(".skip").hidden=false;
    $("dive").hidden=$("ocean").hidden=true;
    $("playText").textContent=data.saved?"Продолжить":"Играть";
    $("newGame").hidden=!data.saved;
    document.querySelector(".journal").classList.toggle("has-entry",data.discovered||finds.octopus||finds.hermit||sparkFound);
    wantCamera=false;
    sampleOn=false;
    scanOn=true;
    applyPreferences();
    water.scene("home");
  }
  function modeChoices(currentMode){
    const mode=(id,title,age,symbol)=>`<button type="button" class="select" aria-pressed="${currentMode===id}" data-do="${id}">${icon(symbol)}<b>${title}</b><small>${age}</small></button>`;
    return `<div class="modes">${mode("together","Вместе","3–4 года","UsersRound")}${mode("explorer","Исследователь","5–7 лет","Compass")}</div>`;
  }
  function setup(){
    water.pause();
    if(quest){shellSetup();return;}
    const options=modeChoices(state.mode);
    const current=`<p>${state.mode==="together"?"Вместе · 3–4 года":"Исследователь · 5–7 лет"}</p>`;
    show("setup",resuming?"Вернуться к коньку?":"Кто за штурвалом?",
      '<div class="crew">'+(resuming?current:options)+`<p class="fine">${intro}</p></div>`+
      cameraToggle(true)+progressNote()+primary("begin",resuming?"Продолжить":"Погрузиться"),true);
    showPreparation();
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
      '<p>Выберите «Камера» и задержите телефон. На стенах появится океан, на полу — песок, на мебели — кораллы.</p>'+
      '<p class="fine">На ковре может вырасти морской луг, на столе открыться грот, а от окна засиять лучи. Для пробы без камеры выберите «Фото» и «Детская».</p>'+
      '<p class="fine">Сонар проверяет кадр на устройстве при старте, в бухте и после поворота. Игра не сохраняет и не отправляет снимки. Пока сонар ищет пол, песок внизу служит декорацией. Играйте сидя.</p>'+
      '<p class="fine">Сигнал может открыть риф рядом с мебелью или траву на дне. Кнопка с волнами даёт новый сигнал. Нажмите на глазки в гроте или на слово «Грот», чтобы включить фонарик внутри. Сонар иногда ошибается.</p>'+
      '<p class="fine source-credit">Фото «Living room area» · Adele Berenstein · CC BY 2.0. <a href="sonar/CREDITS.txt" target="_blank" rel="noopener noreferrer">Источники и лицензии</a></p>'+
      btn("settings","К настройкам","ChevronLeft"),true);
  }
  function clearDialog(){
    show("clear","Стереть прогресс?",
      `<p>Все карточки и незаконченные миссии исчезнут из этого браузера.</p>`+
      actions(btn("settings","Отмена"),btn("erase","Стереть","Trash2")),true);
  }
  const fieldGuide={
    spark:{name:"Рыбка Искорка",src:"assets/spark.webp",alt:"Бирюзовая рыбка с золотым хвостом и тремя звёздочками",
      fact:"У Искорки на боку три звёздочки. Помнишь, где она спряталась?"},
    horse:{name:"Морской конёк",src:"assets/hold.webp",alt:"Хвост конька обвился вокруг травинки",fact},
    octopus:{name:"Осьминог",src:"assets/octopus.webp",alt:"Осьминог с присосками на щупальцах",
      fact:"Осьминог умеет менять цвет кожи. Рядом с камнями он может стать похожим на камень."},
    newhome:{name:"Рак-отшельник",src:"assets/newhome.webp",alt:"Рак-отшельник машет клешнёй из большой раковины со звездой",
      fact:"Рак-отшельник вырос и нашёл пустую раковину побольше. Если увидим раковину на берегу, оставим её для других раков."},
    hermit:{name:"Рак-отшельник",src:"assets/hermit.webp",alt:"Рак-отшельник выглядывает из полосатой раковины",
      fact:"Рак-отшельник прячет мягкое брюшко в пустой раковине улитки. Когда вырастет, подыщет раковину побольше."}
  };
  const cardKey=id=>id==="hermit"&&shellBook?.moved?"newhome":id;
  const portrait=key=>key!=="horse"&&grotto?.illustrate?
    'data-portrait="'+key+'"':'src="'+fieldGuide[key].src+'"';
  function bookCard(key,label){
    key=cardKey(key);
    const c=fieldGuide[key];
    return '<div class="entry">'+icon("BookOpen")+label+'</div>'+
      '<img class="reward'+(key==="horse"?"":" caveReward")+'" '+portrait(key)+' alt="'+c.alt+'">'+
      '<p class="fact">'+c.fact+'</p>';
  }
  function journal(finished=false,key){
    rest();
    const available=["horse","octopus","hermit","spark"].filter(id=>id==="horse"?data.discovered:id==="spark"?sparkFound:finds[id]);
    if(!available.length){
      show("journal","Журнал открытий",
        badge("BookOpen")+'<p>Помоги коньку, загляни в грот или найди Искорку. Здесь появятся карточки твоих друзей.</p>'+
        progressNote()+actions(primary("setup",data.saved?"Продолжить":"Играть"),grotto?btn("grotto","Кто в гроте?","Lightbulb"):""),true);
      return;
    }
    const selected=finished?"horse":available.includes(key)?key:available[0];
    const label=finished?"Открытие в журнале":"Журнал открытий";
    const tabs=!finished&&available.length>1?'<div class="speciesTabs" role="group" aria-label="Обитатели океана">'+
      available.map(id=>'<button type="button" aria-pressed="'+(id===selected)+'" data-do="'+id+'" aria-label="'+
        fieldGuide[id].name+'"><img alt="" '+portrait(cardKey(id))+'></button>').join("")+'</div>':"";
    const invitation=state.mode==="together"?"Согнём пальчик, как конёк сгибает хвостик?":"Как ты назовёшь нашего конька?";
    show(finished?"finish":"journal",fieldGuide[selected].name,
      bookCard(selected,label)+tabs+
      (finished?'<p class="fine">'+invitation+'</p>':"")+progressNote()+
      (finished?actions(primary("again","Ещё раз","RotateCcw"),homeButton())+
        (grotto?btn("grotto","Кто в гроте?","Lightbulb","minor caveLink"):""):actions(btn("close","Готово","Check"),selected==="hermit"?shellLink():selected==="spark"&&moor?btn("mooring","Где рыбка?","Play"):"")),!finished);
    if(finished) {
      sound.play("win");
      sound.say("Держится хвостиком! "+fact+" "+invitation,720);
    }else if(key)sound.say(fieldGuide[selected].name+". "+fieldGuide[cardKey(selected)].fact,210);
  }

  // A dive can remember the game step, never a camera frame, a signature or
  // a room. Returning from a break always starts with a fresh selection.
  const moor=window.OceanMoor,MOOR_KEY="home-ocean-moor-v1";
  let mooring=null,sparkFound=false;
  try{sparkFound=localStorage.getItem(MOOR_KEY)==="1";}catch{stored=false;}
  function moorSetup(){
    if(!moor)return;
    const {demo,mode}=mooring;
    const directions=demo?(mode==="together"?"Найдите якорь на подушке и поздоровайтесь с Искоркой.":
      "Разбуди рыбку. Поверни батискаф стрелкой, а потом найди рыбку снова."):
      (moor.native?"Сядьте рядом. Взрослый держит телефон. Коснитесь пола или дивана. Место забывается на паузе.":
        "Сядьте рядом. Взрослый держит телефон. Выберите яркий узор на диване или кресле. Игра не сохраняет кадры.");
    const radar=!demo&&!moor.native&&sonar?.supported?
      toggle("moorRadar","Сонар комнаты","Radio",mooring.radar,
        mooring.radar?"Песок на полу, рифы на мебели. 18 МБ.":"Только поиск узора. Можно играть без сонара."):"";
    const choice=moor.supported?'<div class="segments" role="group" aria-label="Где играть">'+
      segment("moorDraw","Рисунок","Image",demo)+segment("moorCamera",moor.native?"Камера AR":"Камера","Camera",!demo)+"</div>":"";
    show("moorSetup",'<span class="moorTitle"><img alt="" src="'+(window.BulMiniatures?.spark||fieldGuide.spark.src)+'">Где рыбка?</span>',
      modeChoices(mode)+choice+'<p class="fine moorNote">'+directions+'</p>'+radar+
      primary("moorBegin",demo?"Погрузиться":"Включить камеру",demo?"Play":"Camera"),true);
  }
  function openMoor(){
    if(!moor)return;
    rest();
    mooring={mode:mooring?.mode||data.mode,demo:mooring?.demo??!moor.native,radar:mooring?.radar??true,resume:""};
    moorSetup();
  }
  function moorFail(reason){
    if(phase!=="moor"||!mooring)return;
    if(moor.resumeStep()==="win"){moorResult(true);return;}
    mooring.resume=moor.resumeStep()||mooring.resume;
    rest();
    show("moorError","Продолжим поиск?",badge(mooring.demo?"Image":"CameraOff")+'<p>'+reason+'</p>'+
      (mooring.demo?actions(primary("moorBegin","Повторить","RotateCcw"),homeButton()):
        actions(primary("moorFallback","На рисунке","Image"),btn("moorBegin","Повторить","Camera"))+homeButton()));
  }
  async function beginMoor(){
    if(!mooring)return;
    rest();
    const current=epoch;
    app.dataset.scene=phase="moor";
    delete app.dataset.mirror;delete app.dataset.bay;
    $("home").hidden=document.querySelector(".skip").hidden=true;
    $("ocean").hidden=false;
    $("dive").hidden=true;
    if(!mooring.demo){
      show("request","Включаем камеру",
        '<p class="fine">Игра ищет тайник на телефоне. Кадры остаются на устройстве.</p>'+
        actions(btn("moorFallback","Играть на рисунке","Image"),homeButton()));
      const result=await (moor.native?moor.openNative(reason=>{
        if(current!==epoch)return;
        if(reason==="interrupted")pauseMoor();
        else moorFail(reason);
      }):device.camera(()=>{if(current===epoch)moorFail("Камера отключилась.");}));
      if(current!==epoch||result===null)return;
      if(result){moorFail(result);return;}
    }
    dismiss();
    $("dive").hidden=false;water.scene("moor");lockedUntil=lastAction+200;
    // The sonar updates only the ocean backdrop. Never infer the landmark
    // from a decorated frame or wait on the room model to start playing.
    if(!mooring.demo&&!moor.native&&mooring.radar&&sonar?.supported){
      sonar.start("camera",still());sonar.scene("moor");
    }
    moor.start({...mooring,still:still(),complete:()=>{if(current===epoch)moorResult();},
      fail:reason=>{if(current===epoch)moorFail(reason);}});
    mooring.resume="";
  }
  function pauseMoor(){
    if(!mooring||page&&page!=="request")return;
    if(moor.resumeStep()==="win"){moorResult(true);return;}
    mooring.resume=moor.resumeStep()||mooring.resume;
    rest();
    show("moorPause","Пауза",badge("Pause")+
      '<p class="fine">'+(mooring.demo?"Начнём с подушки и продолжим поиск.":"Камера выключена. При продолжении выберите тайник ещё раз.")+'</p>'+
      actions(primary("moorBegin",mooring.demo?"Продолжить":"С камерой",mooring.demo?"Play":"Camera"),homeButton())+
      (mooring.demo?"":btn("moorChange","Другая комната","DoorOpen","minor")+btn("moorFallback","На рисунке","Image","minor")));
  }
  function moorResult(quiet=false){
    rest();
    sparkFound=true;
    try{localStorage.setItem(MOOR_KEY,"1");}catch{stored=false;}
    show("moorResult","Искорка нашлась!",bookCard("spark","Открытие в журнале")+progressNote()+
      actions(primary("moorAgain","Ещё раз","RotateCcw"),homeButton()));
    if(!quiet){sound.play("win");sound.say(fieldGuide.spark.fact,720);}
  }

  // A separate checkpoint leaves the seahorse's route and the two visitors
  // intact. Only the stage and the permutation go into browser storage.
  const SHELL_KEY="home-ocean-shell-v1";
  let quest=null,shellBook=window.ShellQuest?.read();
  const shell=window.ShellQuest?.create({water,sound,sonar,say,still,isPhoto:()=>sampleOn,save:saveShell,complete:shellResult});
  if(shell){
    try{shellBook=window.ShellQuest.read(JSON.parse(localStorage.getItem(SHELL_KEY)||"{}"));}
    catch{stored=false;}
    if(shellBook.moved)finds.hermit=true;
    $("shellPlay").hidden=false;
  }
  function saveShell(){
    if(!quest)return;
    const {mode,step,order}=quest;
    if(step==="win"){
      shellBook.moved=true;shellBook.saved=null;shellBook.turn=(order+1)%3;
      finds.hermit=true;finds.last="hermit";saveFinds();
    }else shellBook.saved={mode,step,order};
    try{localStorage.setItem(SHELL_KEY,JSON.stringify(shellBook));}
    catch{stored=false;}
  }
  function shellLink(){
    if(!shell)return "";
    return '<button type="button" class="minor shellLink" data-do="shell">'+
      '<img alt="" src="'+(window.BulMiniatures?.opal||"assets/opal.webp")+'">'+
      (shellBook.saved?"Продолжить поиск":shellBook.moved?"Дом на вырост":"Найти новый дом")+'</button>';
  }
  function openShell(restart=false){
    if(!shell)return;
    const mode=quest?.mode||visit?.mode||data.mode;
    const back=quest?.back||(visit?.inDive?{board:visit.board,camera:wantCamera,sample:sampleOn,photoScene,scanOn}:null);
    const saved=!restart&&shellBook.saved;
    if(!quest){
      if(visit)home();
      wantCamera=false;scanOn=true;
      sampleOn=demoRequested;photoScene=demoRequested?"playroom":"living";demoRequested=false;
    }
    quest={mode,step:"call",order:shellBook.turn,...saved,attempts:0,touched:false,back};
    resuming=!!saved;
    setup();
  }
  function shellSetup(){
    const age=quest.mode==="together"?"Вместе · 3–4 года":"Исследователь · 5–7 лет";
    const note=quest.mode==="together"?"Позови рака и покажи ему новый дом.":"Какая из трёх раковин подойдёт раку?";
    const crew=resuming?'<div class="shellResume"><b>'+age+'</b>'+btn("newShell","Сначала","RotateCcw","minor")+'</div>':modeChoices(quest.mode);
    show("setup","Дом на вырост",'<div class="crew">'+crew+
      '<p class="fine">'+note+' Играйте сидя, малышу помогает взрослый.</p></div>'+
      cameraToggle(true)+progressNote()+primary("begin",resuming?"Продолжить":"Погрузиться"),true);
    showPreparation();
  }
  function shellResult(quiet=false){
    if(!quest||quest.step!=="win"||page==="shellResult")return;
    rest();
    show("shellResult","С новосельем!",
      bookCard("hermit","Рак-отшельник")+progressNote()+
      actions(primary("newShell","Ещё раз","RotateCcw"),homeButton())+
      (quest.back?returnButton(quest.back.camera):""));
    if(!quiet){sound.play("win");sound.say("С новосельем! "+fieldGuide.newhome.fact,520);}
  }
  function leaveShell(){
    if(!quest?.back)return;
    const back=quest.back;
    rest();quest=null;
    wantCamera=back.camera;sampleOn=back.sample;photoScene=back.photoScene;scanOn=back.scanOn;
    begin(back.board);
  }

  // This short visit is independent of the seahorse checkpoint. The journal
  // has its own tiny key, so older versions may still save their own progress.
  let visit=null,caveMode=data.mode,alternateSide=false,pausedMap=null;
  const canVisit=()=>!!grotto&&["signal","route","help","bay"].includes(phase);
  function caveSetup(){
    water.pause();
    const note=caveMode==="explorer"?
      "Веди фонарик пальцем. Осьминог умеет прятаться дважды!":
      "Включи фонарик и коснись того, кто прячется в гроте.";
    show("grottoSetup","Кто в гроте?",
      '<div class="grottoBadge" aria-hidden="true"><span class="peekEyes"><i></i><i></i></span></div>'+
      modeChoices(caveMode)+'<p class="fine">'+note+'</p><p class="fine">Играйте сидя. Камера не нужна.</p>'+
      progressNote()+primary("caveBegin","В грот","Lightbulb"),true);
  }
  function firstGuest(){
    if(!finds.octopus)return "octopus";
    if(!finds.hermit)return "hermit";
    return finds.last==="octopus"?"hermit":"octopus";
  }
  function enterCave(inDive){
    const fromPause=inDive&&page==="pause";
    if(!grotto||(inDive&&!canVisit()))return;
    if(inDive&&!fromPause&&(page||$("caveDoor").hidden||app.hasAttribute("data-probing")))return;
    if(!inDive&&page!=="grottoSetup")return;
    // Grab only the layout of our buttons and the side of the entrance.
    // The local video, motion sensor and sonar are stopped before zooming in.
    const cave=$("caveDoor").getBoundingClientRect();
    const side=inDive&&!fromPause?(cave.left+cave.width/2<innerWidth*.5?"left":"right"):(alternateSide?"left":"right");
    alternateSide=!alternateSide;
    visit={inDive,board:fromPause?pausedMap:inDive?reef.board:null,mode:inDive?state.mode:caveMode,kind:firstGuest(),side};
    if(!inDive){data.mode=caveMode;save();}
    playCave();
  }
  function playCave(){
    rest();dismiss();
    document.querySelector(".skip").hidden=true;
    $("home").hidden=$("ocean").hidden=$("dive").hidden=true;
    app.dataset.scene=phase="grotto";
    const token=epoch;
    const {mode,kind,side}=visit;
    grotto.start({mode,kind,side,portrait:cardKey(kind),image:fieldGuide[cardKey(kind)].src,tilt,still:still(),found:kind=>{
      if(!visit||page||phase!=="grotto"||token!==epoch)return;
      grotto.freeze();sound.hush();
      const first=!finds[kind];
      finds[kind]=true;finds.last=kind;saveFinds();
      const back=visit.inDive?returnButton():homeButton();
      const again=primary("nextGuest",finds.octopus&&finds.hermit?"Ещё в грот":"Кто ещё?","Lightbulb");
      const animal=fieldGuide[cardKey(kind)];
      show("caveResult",animal.name,
        bookCard(kind,first?"Открытие в журнале":"Снова встретились")+progressNote()+
        actions(again,back)+(kind==="hermit"?shellLink():""));
      sound.play("win");sound.say(animal.name+". "+animal.fact,520);
    }});
  }
  function returnButton(camera=wantCamera){
    return btn("returnDive",camera?"Вернуться с камерой":"К коньку","ChevronLeft");
  }
  function leaveCave(){
    if(!visit?.inDive)return;
    const former=visit.board;
    grotto.stop();visit=null;
    begin(former);
  }
  function pauseCave(){
    if(page)return;
    grotto.freeze();sound.hush();
    show("cavePause","Пауза",badge("Lightbulb")+
      '<p class="fine">Продолжим поиск с того же места?</p>'+
      actions(primary("caveResume","Продолжить"),visit.inDive?returnButton():homeButton())+
      (visit.inDive?homeButton():"")+progressNote());
  }
  function pause(){
    if(phase==="moor"){pauseMoor();return;}
    if(phase==="grotto"){pauseCave();return;}
    if(quest?.step==="win"){shellResult();return;}
    if(phase==="home"||["lock","moving","finish"].includes(page))return;
    if(page!=="pause")pausedMap=canVisit()?reef.board:null;
    rest();
    show("pause","Пауза",
      badge("Pause")+`<p class="fine">Камера выключена. Миссия ждёт вас.</p>`+cameraToggle(false,true)+
      actions(primary("begin","Продолжить"),homeButton())+
      (quest?.back?returnButton(quest.back.camera):canVisit()?btn("enterCave","Заглянуть в грот","Lightbulb","minor caveLink"):"")+progressNote());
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
  async function begin(former=null){
    pausedMap=null;
    rest(usesSonar()&&sonar.prepared(source())&&(quest||!["lock","moving"].includes(state.step)));
    if(quest){
      data.mode=quest.mode;save();saveShell();
    }else{
      checkpoint();
      if(state.step==="lock"){lock();return;}
      if(state.step==="moving"){moving();return;}
    }
    // Make the scene visible behind the permission dialog for inline video on iOS.
    app.dataset.scene=phase=quest?"shell":state.step;
    app.toggleAttribute("data-mirror",!quest&&source()==="illustration"&&illustration==="right"&&!["bay","anchor"].includes(state.step));
    app.toggleAttribute("data-bay",!quest&&["bay","anchor"].includes(state.step));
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
    if(usesSonar()){
      sonar.start(source(),still(),quest&&sampleOn?window.ShellQuest.example:null);
    }
    if(quest){
      water.scene("shell");sonar?.scene("shell");
      lockedUntil=lastAction+200;
      shell.start(quest);
    }else render("",former);
  }


  function say(line,delay=0){
    $("line").textContent=line;
    sound.say(line,delay);
  }
  function question(){
    if(phase==="route"&&reef.board?.side)return "Где можно проплыть сразу?";
    return lines[phase];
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
    say(phase==="route"&&reef.board?.side?"Светлая дорожка ведёт прямо. Над рифом есть проход.":hints[phase]);
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{
      if(!page&&lines[phase]) $("line").textContent=question();
    },5500);
  }
  function scheduleHint(){
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{
      if(page)return;
      sound.say(question());
      hintTimer=setTimeout(guide,6500);
    },10000);
  }
  function showTargets(frame,fromSignal,former=null){
    const step=state.step;
    delete app.dataset.probing;
    $("hint").disabled=false;
    const visible={
      signal:["sonar"],
      route:["friend","fish","bubbles"],
      help:["friend","grass"],
      bay:["friend","bubble","grass"],
      anchor:["hold","answer"]
    }[step];
    for(const id of ["friend","hold","fish","bubbles","bubble","grass","sonar","answer"])$(id).hidden=!visible.includes(id);
    $("line").textContent=lines[step];
    if(step!=="signal")reef.layout(step,frame,former);
    sonar?.layerDoor?.();
    $("line").textContent=question();
    sound.say((fromSignal?"Вот морской конёк! ":"")+question(),fromSignal?350:0);
    if(fromSignal&&reef.board?.reef){
      const rock=reef.board.reef;
      water.burst(rock.x,rock.y,14);
    }
    device.monitor(tilt&&!still());
    scheduleHint();
    if(document.activeElement===document.body||!document.activeElement?.getClientRects().length)focusOn($("actors"));
  }
  function render(effect="",former=null){
    cancel();
    dismiss();
    const step=state.step;
    if(step!=="anchor")reef.reset();
    choiceMade=false;
    app.dataset.scene=phase=step;
    const steps=paths[state.mode], index=steps.indexOf(step);
    $("progress").innerHTML=steps.map((s,i)=>'<i class="'+(i===index?"current":i<index?"done":"")+'"></i>').join("");
    $("progress").setAttribute("aria-label","Шаг "+(index+1)+" из "+steps.length);
    $("bubble").style.visibility="";
    document.querySelectorAll("#actors button").forEach(el=>{el.disabled=false;});
    water.scene(step);
    sonar?.scene(step);
    const fromSignal=effect==="signal";
    if(effect)sound.play(effect);
    lockedUntil=(effect?performance.now():lastAction)+210;
    if(fromSignal)water.burst(.5,.55,32,true);
    if(fromSignal&&sonar?.isReady()){
      // Mask processing is optional. Give this signal one wave, never a delayed rearrangement.
      $("sonar").hidden=true;
      $("hint").disabled=true;
      $("line").textContent="Кто там в глубине?";
      app.dataset.probing="";
      const id=++scanToken,deadline=performance.now()+1200;
      const complete=frame=>{
        if(id!==scanToken||page||phase!==step)return false;
        ++scanToken;
        clearTimeout(waiting);
        const timely=performance.now()<=deadline;
        showTargets(timely?frame:null,true);
        return timely;
      };
      waiting=setTimeout(()=>complete(null),1200);
      if(!sonar.request(complete,true))complete(null);
      return;
    }
    const drawing=source()==="illustration"&&["route","help"].includes(step);
    showTargets(drawing?window.ReefTerrain.preset(illustration):null,fromSignal,former);
    if(step==="bay"){
      water.arrive(state.route,reef.board.friend);
      if(!still()&&$("friend").animate){
        const edge=state.route==="fish"?-1:1;
        motion=$("friend").animate([
          {transform:"translate("+edge*innerWidth*.45+"px,-5vh)",opacity:0},
          {transform:"translate(0,0)",opacity:1}
        ],{duration:900,easing:"ease-out"});
      }
    }
  }
  function scan(){
    if(page||choiceMade||app.hasAttribute("data-probing")||!["help","route","bay"].includes(phase))return;
    const id=++scanToken;
    if(sonar?.request(frame=>{
      // Preserve the last playable arrangement if the explicit new reading failed.
      if(!frame||id!==scanToken||page||choiceMade)return false;
      motion?.cancel();motion=null;
      showTargets(frame,false);
    })){
      sound.play("signal");
      water.burst(.5,.55,24,true);
    }
  }
  function choose(key){
    if(phase==="gate"&&key!==reef.selected){swim(key);return;}
    if(phase!=="route")return;
    if(!reef.obstructed(key)||!reef.board.gate){swim(key);return;}
    cancel();
    choiceMade=true;
    phase="gate";
    sonar?.scene("gate");
    reef.select(key);
    sound.play("tap");
    say(lines.gate,140);
    water.burst(reef.board.gate.x,reef.board.gate.y,12);
    lockedUntil=performance.now()+210;
    scheduleHint();
    focusOn($("gate"));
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
    choiceMade=true;
    const course=reef.depart(route);
    const duration=still()?420:sailing?(course.via?2700:2200):1850;
    phase=sailing?"travel":"swim";
    sonar?.scene(phase);
    document.querySelectorAll("#actors button").forEach(el=>el.disabled=true);
    $("hint").disabled=true;
    $(route).classList.add("guide");
    if(sailing)$(route==="fish"?"bubbles":"fish").hidden=true;
    else $("bubble").hidden=true;
    $("line").textContent=sailing?(course.via?"Проход найден! ":"")+names[route]+"!":lines.swim;
    sound.play(still()?"pop":"motor");
    water.travel(route,duration,course);
    if(!still()&&$("friend").animate){
      motion=$("friend").animate(course.keys,{duration,easing:"linear",fill:"forwards"});
    }
    arrive=()=>{
      if(epoch!==start||page||!arrive)return;
      clearTimeout(timer);arrive=null;
      if(sailing){
        state.route=route;
        setStep("lock");
      }else if(state.mode==="together"){
        $("grass").hidden=$("friend").hidden=true;
        $("hold").hidden=false;
        $("tail").disabled=true;
        $("line").textContent="Держится хвостиком!";
        sound.play("pop");
        water.burst(reef.board.end.x,reef.board.end.y,16);
        timer=setTimeout(()=>{if(start===epoch&&!page)finish();},still()?310:1250);
      }
      else setStep("anchor","pop");
    };
    timer=setTimeout(arrive,duration);
  }
  function pop(){
    const el=$("bubble");
    if(el.disabled)return;
    ++scanToken;choiceMade=true;
    sonar?.scene("choice");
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
    sampleOn=demoRequested;
    photoScene=demoRequested?"playroom":"living";
    demoRequested=false;
    scanOn=true;
    setup();
  }
  function changeSource(key){
    if(key===source()||(sampleOn&&(key===photoScene||key==="sample")))return;
    sonar?.stop();preparation=null;
    if(key==="scanner")scanOn=!scanOn;
    else if(key==="living"||key==="playroom"){photoScene=key;sampleOn=true;wantCamera=false;}
    else if(["left","right","none"].includes(key))illustration=key;
    else{sampleOn=key==="sample";wantCamera=key==="camera";}
    if(quest&&!quest.touched)quest.board=null;
    if(page==="pause"){pausedMap=null;pause();}
    else if(page==="lock")lock();
    else if(page==="moving")moving();
    else setup();
  }
  function back(){
    if(page==="clear"||page==="aboutSonar"){settings();return;}
    if(["setup","settings","journal","grottoSetup","moorSetup"].includes(page)){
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
        data.discovered=sparkFound=false;
        try{localStorage.removeItem(MOOR_KEY);}catch{stored=false;}
        finds.octopus=finds.hermit=false;finds.last="";
        shellBook=window.ShellQuest?.read();
        try{localStorage.removeItem(SHELL_KEY);}catch{stored=false;}
        data.saved=null;
        data.mode="together";
        state=startState();
        save();saveFinds();
        home();
        toast("Журнал и прогресс очищены.");
        break;
      case "journal":journal();break;
      case "horse":case "octopus":case "hermit":case "spark":if(page==="journal")journal(false,key);break;
      case "mooring":case "moorAgain":openMoor();break;
      case "moorDraw":case "moorCamera":mooring.demo=key==="moorDraw";sound.play("tap");moorSetup();break;
      case "moorRadar":mooring.radar=!mooring.radar;sound.play("tap");moorSetup();break;
      case "moorFallback":mooring.demo=true;beginMoor();break;
      case "moorBegin":beginMoor();break;
      case "moorChange":
        rest();mooring.resume="";
        show("moorMove","В другую комнату",
          '<p>Уберите телефон. Продолжайте, когда все снова сядут.</p><p class="fine">Камера выключена. Выберем новый тайник.</p>'+
          actions(primary("moorBegin","Мы уже сели","Check"),homeButton()));
        break;
      case "moorLeft":case "moorRight":case "moorStill":case "moorTap":case "moorReset":
        if(!page&&phase==="moor")moor.act(key);break;
      case "shell":openShell();break;
      case "newShell":openShell(true);break;
      case "shellCall":
        if(phase==="shell"){lockedUntil=performance.now()+230;shell.call();}
        break;
      case "opal":case "spiral":case "snail":if(phase==="shell")shell.choose(key);break;
      case "grotto":caveMode=data.mode;caveSetup();break;
      case "caveBegin":enterCave(false);break;
      case "enterCave":enterCave(true);break;
      case "lamp":if(phase==="grotto")grotto.switchOn();break;
      case "caveResume":if(page==="cavePause"){dismiss();grotto.resume(still());}break;
      case "returnDive":if(quest)leaveShell();else leaveCave();break;
      case "nextGuest":
        if(page==="caveResult"&&visit){
          visit.kind=visit.kind==="hermit"?"octopus":"hermit";
          visit.side=visit.side==="left"?"right":"left";
          playCave();
        }
        break;
      case "close":back();break;
      case "home":home();break;
      case "sound":case "settingsSound":
        data.quiet=!data.quiet;
        applyPreferences();
        save();
        if(!data.quiet){
          sound.unlock();
          sound.play("pop");
          if(!page&&phase==="moor")moor.repeat();
          else if(!page&&phase==="grotto")grotto.repeat();
          else if(!page&&quest)shell.repeat();
          else if(!page&&lines[phase])sound.say(question(),270);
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
        if(page==="moorSetup"){mooring.mode=key;sound.play("tap");moorSetup();break;}
        if(page==="grottoSetup"){caveMode=key;sound.play("tap");caveSetup();break;}
        if(quest)quest.mode=key;else state.mode=key;
        sound.play("tap");
        setup();break;
      case "illustration":case "left":case "right":case "none":
      case "living":case "playroom":
      case "camera":case "sample":case "scanner":changeSource(key);break;
      case "prepare":prepare();break;
      case "scan":if(quest)shell.rescan();else scan();break;
      case "retry":wantCamera=true;begin();break;
      case "draw":sampleOn=wantCamera=false;begin();break;
      case "begin":begin();break;
      case "pause":pause();break;
      case "here":state.step="bay";begin();break;
      case "lock":setStep("lock");break;
      case "move":setStep("moving");break;
      case "hint":if(phase==="moor")moor.guide();else if(phase==="grotto")grotto.guide();else if(quest)shell.guide();else guide();break;
      case "signal":
        if(phase==="signal")setStep(state.mode==="together"?"help":"route","signal");
        break;
      case "fish":case "bubbles":choose(key);break;
      case "gate":if(phase==="gate")swim(reef.selected);break;
      case "grass":if(phase==="help"||phase==="bay")swim(key);break;
      case "bubble":if(phase==="bay")pop();break;
      case "answer":case "tail":if(phase==="anchor")finish();break;
    }
  }
  // A held finger owns the current target until release. A new mask cannot move it.
  document.addEventListener("pointerdown",e=>{
    if(e.target.closest("#actors button"))++scanToken;
    if(quest&&e.target.closest("#shellField button"))shell.hold();
  });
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
    // A second visibility event (iOS pagehide after visibilitychange) must not
    // invalidate the paused search or its completion callback.
    if(phase==="grotto"){if(!page)pauseCave();else sound.hush();return;}
    if(!page&&quest?.step==="win"){shellResult(true);return;}
    if((!page&&phase!=="home")||page==="request")pause();
    else{
      rest();
      if(page==="setup")setup();
    }
  }
  window.addEventListener("resize",()=>{
    if(!page&&phase==="moor"){moor.resize();return;}
    if(!page&&phase==="shell"){shell.resize();return;}
    if(page||!reef.board||phase==="home")return;
    const {width,height}=$("actors").getBoundingClientRect();
    if(reef.board.width===width&&reef.board.height===height)return;
    ++scanToken;
    if(phase==="travel"){arrive?.();return;}
    reef.resize();sonar?.layerDoor?.();
    if(phase==="swim"){arrive?.();return;}
    if(phase==="gate"&&!reef.board.gate)swim(reef.selected);
  });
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
  const search=new URLSearchParams(location.search);
  if(search.get("anchor")==="1"||moor?.native){
    if(moor)openMoor();
    else toast("Искорка не загрузилась. Можно поиграть с коньком.");
  }else if(search.get("shell")==="1"){
    if(shell)openShell();
    else toast("Раковины не загрузились. Можно поиграть с коньком.");
  }else if(search.get("grotto")==="1"){
    if(grotto)caveSetup();
    else toast("Грот не загрузился. Можно поиграть с коньком.");
  }
})();
