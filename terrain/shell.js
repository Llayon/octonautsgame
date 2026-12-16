/* Shell hunt. Screen coordinates refer to the current view through the porthole.
   Never store a segmentation mask in the puzzle, its checkpoint or its journal. */
(function shellHunt(scope){
  "use strict";
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const options=["spiral","opal","snail"];
  const validOrder=n=>Number.isInteger(n)&&n>=0&&n<3;
  function read(record){
    const s=record?.saved;
    const valid=s&&["together","explorer"].includes(s.mode)&&["call","choose"].includes(s.step);
    return {moved:record?.moved===true,turn:validOrder(record?.turn)?record.turn:0,
      saved:valid?{mode:s.mode,step:s.step,order:validOrder(s.order)?s.order:0}:null};
  }

  // A slot is a touch area. The shell's foot, not its centre, belongs on sand.
  // Reserve room for the contact shadow, both toolbars and the waiting crab.
  function layout(view,mode,order,patches=[],keepSlot){
    const {width:W,height:H,side,top,bottom}=view;
    const width=W-side*2,height=bottom-top;
    const small=mode==="together",count=small?1:3;
    const wide=width>height*1.36||height<205;
    const lane=width/(count+(wide?1:0));
    const gap=Math.min(13,lane*.085);
    // A single, large target still needs to fit on sand near either edge.
    const size=Math.floor(Math.min(small?242:218,small&&patches.length?width*.45:Infinity,
      lane*.955,height*(wide ? .82 : small ? .43 : .405)));
    const animal=Math.floor(Math.min(258,width*.54,height*(wide ? .81 : .45),size*(wide ? .92 : 1.06)));
    const sizes={opal:size,crab:animal,snail:Math.floor(size*.81),
      spiral:Math.floor(Math.min(size*.82,Math.max(66,size*.63)))};
    const callSize=Math.floor(Math.min(width*.69,height*.71,344));
    const call={x:W*.5,y:top+height*.56,size:callSize};
    const crabY=top+Math.min(height*(small ? .3 : .375),height-size-animal/2-14);
    const waiting={x:W*.5,y:clamp(crabY,top+animal/2,bottom-animal/2),size:animal};
    const minRoot=(wide?top:waiting.y+animal/2+12)+size;
    const preferred=small?[0]:[[1,0,2],[0,2,1],[2,1,0]][order];
    const fixed=preferred.includes(keepSlot);
    // Prefer a real patch for the new home. Clamp neighbouring shells around
    // it in screen order. A table leg or narrow strip of floor should not
    // force the good shell back to a fixed third of the screen.
    function fit(slot,crabAt){
      const ids=["opal"];
      if(!small){
        ids[slot]="opal";
        ids[(slot+(order===1?1:2))%3]="spiral";
        ids[(slot+(order===1?2:1))%3]="snail";
      }
      if(wide)ids.splice(crabAt,0,"crab");
      const items={},centres={};
      const index=ids.indexOf("opal");
      let score=0;
      // Start with the priority shell. Leave enough room on each side for
      // every remaining hit target, including the non-interactive animal.
      for(const i of [index,...ids.map((_,j)=>j).filter(j=>j!==index).sort((a,b)=>Math.abs(a-index)-Math.abs(b-index))]){
        const id=ids[i],s=sizes[id];
        let left=side,right=W-side;
        for(let j=0;j<i;j++){
          const other=ids[j];
          left=(centres[other]!=null?centres[other]+sizes[other]/2:left+sizes[other])+gap;
        }
        for(let j=ids.length-1;j>i;j--){
          const other=ids[j];
          right=(centres[other]!=null?centres[other]-sizes[other]/2:right-sizes[other])-gap;
        }
        left+=s/2;right-=s/2;
        const idealX=clamp(side+lane*(i+.5),left,right);
        if(id==="crab"){
          centres.crab=idealX;
          continue;
        }
        const targetY=clamp(top+height*(small ? .91 : id==="opal" ? .945 : .825),minRoot,bottom);
        // Keep the crab and the shells on separate rows on a tall screen.
        const lower=wide?top+s:minRoot-size+s;
        let foot=null,best=Infinity;
        for(const p of patches){
          const x=p.x*W,y=p.y*H;
          if(x<left||x>right||y<lower||y>bottom)continue;
          const cost=Math.hypot(x-idealX,y-targetY)+(15-p.n)*2;
          if(cost<best){foot={x,y};best=cost;}
        }
        const {x,y}=foot||{x:idealX,y:targetY};
        centres[id]=x;
        items[id]={x,y:y-s/2,size:s,ground:foot?"floor":"bank"};
        if(foot)score+=id==="opal"?5:1;
      }
      const crab=wide?{x:centres.crab,y:top+height*.48,size:animal}:waiting;
      return {view,call,crab,slot,items,score};
    }
    const crabPlaces=wide?(small?[0,1]:[1,2,0,3]):[0];
    let best=null;
    for(const slot of fixed?[keepSlot]:preferred){
      for(const at of crabPlaces){
        const board=fit(slot,at);
        if(!best||board.score>best.score)best=board;
        if(!patches.length||board.items.opal.ground==="floor")return board;
      }
    }
    return best;
  }
  // The original bundled pictures never change. Select a real worker output
  // covering this centre crop, then sample that map in visible coordinates.
  // Keep the live camera on the worker path. Only bundled images have charts.
  function photoFrame(chart,rect){
    const [x,y,width,height]=rect.view;
    if(Math.abs(x*2+width-chart.w)>.5||Math.abs(y*2+height-chart.h)>.5)throw Error("Photo size");
    const views=chart.views.filter(([w,h])=>w+.06>=width&&h+.06>=height)
      .sort(([w,h],[v,k])=>w*h-v*k);
    const [w,h,encoded]=views[0],runs=atob(encoded);
    const raw=new Uint8Array(4096);
    let offset=0;
    for(let i=0;i<runs.length;i+=2){
      const size=runs.charCodeAt(i),code=runs.charCodeAt(i+1);
      if(!size||!(code<40))throw Error("Photo map");
      raw.fill(code,offset,offset+size);
      offset+=size;
    }
    if(offset!==4096)throw Error("Incomplete map");
    const mask=new Uint8Array(4096),details=new Uint8Array(4096);
    for(let row=0;row<64;row++){
      const v=clamp(Math.floor(32+(row-31.5)*height/h),0,63);
      for(let col=0;col<64;col++){
        const u=clamp(Math.floor(32+(col-31.5)*width/w),0,63);
        const cell=raw[v*64+u],i=row*64+col;
        mask[i]=cell%4;details[i]=cell>>2;
      }
    }
    return {mask:mask.buffer,details:details.buffer,w:64,h:64};
  }
  let examples;
  async function example(mode){
    if(mode!=="playroom"&&mode!=="sample")throw Error("Bundled photos only");
    if(!examples){
      const response=await fetch("sonar/examples.json?v=home1",{credentials:"omit"});
      if(!response.ok)throw Error("Photo map unavailable");
      examples=await response.json();
    }
    return rect=>photoFrame(examples[mode],rect);
  }
  if(typeof module!=="undefined"&&module.exports){module.exports={layout,read,photoFrame};return;}

  const $=id=>document.getElementById(id);
  const field=$("shellField"),crab=$("crab"),mini=scope.BulMiniatures;
  const images={opal:"assets/opal.webp",spiral:"assets/spiral.webp",snail:"assets/snail.webp",
    newhome:"assets/newhome.webp",hermit:"assets/hermit.webp"};
  if(mini?.shoal)$("app").style.setProperty("--under-shoal","url("+mini.shoal+")");
  $("shellPlay").querySelector("img").src=mini?.opal||images.opal;
  function picture(id,kind=id){
    const el=$(id).querySelector("img");
    if(scope.BulGrotto?.illustrate)scope.BulGrotto.illustrate(el,kind,images[kind]);
    else el.src=images[kind];
  }
  function geometry(){
    const {width,height}=field.getBoundingClientRect();
    const bar=document.querySelector("#dive .toolbar").getBoundingClientRect();
    const progress=$("progress").getBoundingClientRect();
    const dock=$("echoDock");
    const top=Math.max(bar.bottom+9,bar.top+(width<520?83:62));
    // Reserve the largest reading label even before the first mask arrives.
    const bottom=dock.hidden?progress.top-14:Math.min(dock.getBoundingClientRect().top-12,progress.top-53);
    return {width,height,side:Math.max(9,bar.left-6),top,bottom};
  }
  function place(el,box){
    el.style.left=box.x+"px";el.style.top=box.y+"px";
    el.style.width=el.style.height=box.size+"px";
    if(box.ground)el.dataset.ground=box.ground;
    else delete el.dataset.ground;
    el.hidden=false;
  }
  function same(a,b){
    return !!a&&Object.keys(b).every(key=>Math.abs(a[key]-b[key])<1);
  }
  const lines={
    call:"Рак вырос! Позови его!",
    together:"Покажи новую раковину!",
    explorer:"Найди большую пустую раковину",
    snail:"Тут живёт улитка! Оставим ей дом.",
    spiral:"Тесновато! Поищем побольше.",
    win:"Как просторно!"
  };
  function create(hooks){
    const {water,sound,sonar,say,still,save,complete}=hooks;
    let q=null,version=0,scan=0,deadline=0,hintTimer=0,reminder=0,move=0,arrive=0;
    const question=()=>lines[q.step==="choose"?q.mode:q.step];
    const active=()=>q&&!field.hidden;
    function pulse(box,big=false){
      water.burst(box.x/q.board.view.width,box.y/q.board.view.height,big?34:12,big);
    }
    function focusTarget(){
      if(q.step==="call")crab.classList.add("glowing");
      if(q.step==="choose")$("opal").classList.add("glowing");
    }
    function guide(){
      if(!active()||q.step==="win"||q.scanning)return;
      focusTarget();
      say(q.step==="call"?"Коснись рака. Он машет клешнёй.":"Покажи раковину со звёздочкой!");
      pulse(q.step==="call"?q.board.call:q.board.items.opal);
    }
    function stepDots(){
      $("progress").innerHTML=q.step==="call"?'<i class="current"></i><i></i>':
        '<i class="done"></i><i class="'+(q.step==="win"?"done":"current")+'"></i>';
      $("progress").setAttribute("aria-label",q.step==="call"?"Шаг 1 из 2":"Шаг 2 из 2");
    }
    function position(frame,force=false){
      const view=geometry();
      if(force||!same(q.board?.view,view)){
        const patches=scope.ReefTerrain.floorPatches(frame,view.height);
        q.board=layout(view,q.mode,q.order,patches,force?undefined:q.board?.slot);
      }
      const call=q.step==="call";
      field.dataset.step=q.step;
      place(crab,call?q.board.call:q.board.crab);
      crab.disabled=!call||q.scanning;
      crab.setAttribute("aria-label",call?"Позвать рака-отшельника":"Рак ждёт новую раковину");
      for(const id of options){
        const el=$(id),box=q.board.items[id];
        el.hidden=call||!box;
        el.disabled=q.step!=="choose";
        if(!el.hidden)place(el,box);
      }
      $("app").toggleAttribute("data-shell-locked",q.touched||call);
    }
    function showChoices(frame){
      q.step="choose";q.scanning=false;
      $("hint").disabled=false;
      $("line").textContent=question();
      stepDots();position(frame,true);
      crab.classList.remove("glowing");
      save();
      sound.play("pop");sound.say(question(),190);
      if(q.mode==="together")focusTarget();
      else hintTimer=setTimeout(focusTarget,9500);
      field.focus({preventScroll:true});
    }
    function call(){
      if(!active()||q.scanning||q.step!=="call")return;
      pulse(q.board.call,true);sound.play("signal");
      if(!sonar?.isReady()&&!hooks.isPhoto()){showChoices(null);return;}
      q.scanning=true;crab.disabled=$("hint").disabled=true;
      $("line").textContent="Где же раковины?";
      const token=++scan,until=performance.now()+1200;
      const choose=frame=>{
        if(token!==scan||!active())return false;
        ++scan;clearTimeout(deadline);
        const fresh=performance.now()<until;
        showChoices(fresh?frame:null);
        return fresh;
      };
      deadline=setTimeout(()=>choose(null),1200);
      if(!sonar.request(choose,true))choose(null);
    }
    function rescan(){
      if(!active()||q.touched||q.step!=="choose")return;
      const token=++scan;
      if(sonar?.request(frame=>{
        if(!active()||q.touched||token!==scan||!frame)return false;
        position(frame,true);return true;
      })){
        sound.play("signal");pulse(q.board.call,true);
      }
    }
    function arriveHome(){
      if(!active()||q.step!=="win")return;
      clearTimeout(move);
      for(const el of [crab,...options.map($)])el.hidden=true;
      const {view,crab:old,items:{opal}}=q.board;
      const size=Math.min(view.width*.57,(view.bottom-view.top)*.69,330);
      const oldSize=Math.min(size*.31,old.size*.52);
      const right=opal.x<view.width/2;
      place($("leftShell"),{x:view.width*(right ? .82:.18),y:view.bottom-oldSize*.6,size:oldSize});
      const box={x:view.width*.5,y:view.top+(view.bottom-view.top)*.5,size};
      place($("newhome"),box);
      field.dataset.step="moved";
      pulse(box,true);say(lines.win);
      sound.play("found");
    }
    function choose(id){
      if(!active()||q.step!=="choose"||!q.board.items[id])return;
      ++scan;clearTimeout(reminder);
      q.touched=true;
      $("app").setAttribute("data-shell-locked","");
      const item=$(id),box=q.board.items[id];
      pulse(box);
      if(id!=="opal"){
        sound.play("pop");say(lines[id]);
        if(!still())item.querySelector("img").animate?.([
          {transform:"translateY(0)"},{transform:"translateY(-9%) rotate(-7deg)"},
          {transform:"translateY(-4%) rotate(5deg)"},{transform:"translateY(0)"}
        ],{duration:480,easing:"ease-out"});
        if(++q.attempts>=2)focusTarget();
        reminder=setTimeout(()=>{$("line").textContent=question();},3750);
        return;
      }
      clearTimeout(hintTimer);
      q.step="win";save();
      stepDots();field.dataset.step="win";
      $("hint").disabled=true;
      $("opal").classList.remove("glowing");
      options.forEach(k=>{$(k).disabled=true;});
      say("Примерим!");sound.play("tap");
      const old=q.board.crab,dx=box.x-old.x,dy=box.y-old.y;
      const duration=still()?0:870;
      if(duration&&crab.animate){
        const frames=Array.from({length:11},(_,i)=>{
          const p=i/10,walk=Math.sin(p*Math.PI*5);
          const x=dx*p,y=dy*p-Math.abs(walk)*old.size*.075,scale=1-.56*p*p;
          return {transform:"translate("+x+"px,"+y+"px) rotate("+walk*6+"deg) scale("+scale+")",
            opacity:Math.min(1,(1-p)*6)};
        });
        crab.animate(frames,{duration,easing:"ease-in-out",fill:"forwards"});
      }
      move=setTimeout(arriveHome,duration);
      const token=version;
      arrive=setTimeout(()=>{if(active()&&version===token)complete();},duration+(still()?940:1780));
    }
    function stop(){
      ++version;++scan;
      for(const t of [deadline,hintTimer,reminder,move,arrive])clearTimeout(t);
      if(q)q.scanning=false;
      q=null;
      field.hidden=true;delete field.dataset.step;
      $("actors").hidden=false;
      $("hint").disabled=false;
      $("app").removeAttribute("data-shell-locked");
      for(const el of field.children){
        el.hidden=true;el.classList.remove("glowing");
        for(const a of el.getAnimations?.({subtree:true})||[])a.cancel();
      }
    }
    function start(session){
      stop();q=session;
      field.hidden=false;$("actors").hidden=true;$("answer").hidden=true;$("caveDoor").hidden=true;
      picture("crab","hermit");picture("newhome");picture("leftShell","spiral");
      for(const id of options)if(q.mode==="explorer"||id==="opal")picture(id);
      $("line").textContent=question();
      stepDots();position();
      if(q.step==="win"){
        $("hint").disabled=true;arriveHome();
        arrive=setTimeout(complete,still()?940:1780);return;
      }
      if(q.mode==="together"||q.attempts>=2||q.step==="call")focusTarget();
      else hintTimer=setTimeout(focusTarget,9500);
      sound.say(question(),170);
      field.focus({preventScroll:true});
    }
    function resize(){
      if(!active()||same(q.board.view,geometry()))return;
      if(!q.scanning)++scan;
      position();
      if(q.step==="win")arriveHome();
    }
    function hold(){if(active()&&q.step==="choose")++scan;}
    return {start,stop,call,choose,guide,rescan,hold,resize,repeat(){
      if(active())sound.say($("line").textContent,200);
    }};
  }
  scope.ShellQuest={create,read,example};
})(typeof window==="undefined"?globalThis:window);
