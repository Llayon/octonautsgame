/* Mission sprites and their paths. Nothing from the input mask is retained here. */
(function reefStage(){
  "use strict";
  const $=id=>document.getElementById(id);
  const app=$("app"),stage=$("actors"),trails=$("trails");
  const terrain=window.ReefTerrain,passageScale=.44;
  let board=null,step="",selected="";
  function bounds(){
    const {width,height}=stage.getBoundingClientRect();
    const tools=document.querySelector("#dive .toolbar").getBoundingClientRect();
    const progress=$("progress").getBoundingClientRect();
    const dock=app.hasAttribute("data-sonar");
    const pad=Math.max(9,tools.left),isTall=height>width;
    // Leave room for a two-line instruction and the scanner even before they wrap.
    const top=Math.max(tools.bottom,tools.top+(isTall?63:48))+7;
    const bottom=Math.max(8,parseFloat(getComputedStyle($("progress")).bottom)||0)+
      (dock?Math.max(56,$("echoDock").offsetHeight)+6:progress.height+10);
    return {width,height,left:pad,right:pad,top,bottom};
  }
  function place(id,point){
    const el=$(id);
    if(!point){el.removeAttribute("style");delete el.dataset.placed;return;}
    el.dataset.placed="";
    Object.assign(el.style,{left:point.x*100+"%",top:point.y*100+"%",
      width:point.w+"px",height:point.h+"px"});
  }
  function reset(){
    for(const id of ["friend","hold","fish","bubbles","reef","gate","grass","bubble"])place(id,null);
    for(const id of ["fish","bubbles"]){
      const el=$(id);
      el.removeAttribute("data-rock");
      el.setAttribute("aria-label",id==="fish"?"Плыть за рыбками":"Плыть за пузырьками");
    }
    for(const k of ["fork","harbour","detour","reverse","course","wide","probing"])delete app.dataset[k];
    trails.replaceChildren();
    trails.setAttribute("hidden","");
    $("reef").hidden=$("gate").hidden=true;
    stage.style.removeProperty("--shelf");
    board=null;step=selected="";
  }
  function obstructed(route){
    return !!board?.side&&board.side===(route==="fish"?"left":"right");
  }
  function placeMap(map){
    board=map;
    app.toggleAttribute("data-wide",map.wide);
    app.toggleAttribute("data-reverse",map.dir===-1);
    for(const id of ["friend","grass","hold","bubble","fish","bubbles","reef","gate"])place(id,map[id]);
    $("reef").hidden=!map.reef||step==="anchor";
    if(map.grass)stage.style.setProperty("--shelf",map.grass.w+"px");
    if(step==="route"){
      app.dataset.fork=map.side||"open";
      for(const key of ["fish","bubbles"]){
        const blocked=obstructed(key),label=key==="fish"?"За рыбками":"За пузырьками";
        $(key).toggleAttribute("data-rock",blocked);
        $(key).setAttribute("aria-label",label+(blocked?", через риф":", прямой путь"));
      }
      select(selected);
    }else{
      app.dataset.harbour=map.garden?"garden":"floor";
      app.dataset.course=map.target;
      trails.setAttribute("hidden","");
    }
  }
  function layout(name,frame,resume=null){
    if(name==="anchor"&&board?.hold){
      step=name;
      $("reef").hidden=true;
      return;
    }
    step=name;selected="";
    const view=bounds();
    // A brief trip into the grotto only keeps screen positions, never the source
    // image or a segmentation grid. On rotation recompute to fit the new view.
    if(resume&&resume.width===view.width&&resume.height===view.height){
      placeMap(resume);return;
    }
    const map=terrain.compute(frame,{...view,step,side:resume?.side,preferred:resume?.target});
    placeMap(map);
  }
  function resize(){
    if(!board)return;
    const view=bounds();
    if(view.width===board.width&&view.height===board.height)return;
    // Changing the crop invalidates the sampled floor. Keep the chosen direction only.
    placeMap(terrain.compute(null,{...view,step,side:board.side,preferred:board.target}));
  }
  function select(key){
    selected=key;
    if(key)app.dataset.detour=key;
    else delete app.dataset.detour;
    $("gate").hidden=!key||!board.gate;
    for(const id of ["fish","bubbles"])$(id).disabled=key===id;
    app.toggleAttribute("data-reverse",key?key==="fish":board.side==="right");
    draw();
  }

  // Waypoints use the same coordinate system as the visible, cropped video.
  // Interpolation gives the SVG guide, swimmer and bubbles the very same curve.
  function smooth(points){
    const path=[];
    for(let i=0;i<points.length-1;i++){
      const a=points[i-1]||points[i],b=points[i],c=points[i+1],d=points[i+2]||c;
      for(let j=0;j<12;j++){
        const f=j/12;
        const value=k=>b[k]+.5*f*((c[k]-a[k])+f*((2*a[k]-5*b[k]+4*c[k]-d[k])+
          f*(3*(b[k]-c[k])+d[k]-a[k])));
        path.push({x:value("x"),y:value("y")});
      }
    }
    const last=points[points.length-1];
    path.push({x:last.x,y:last.y});
    return path;
  }
  function waypoints(key,via,exit){
    const {friend,wide,gate,reef,width:W,height:H}=board;
    if(key==="grass"){
      const to=board.end;
      return smooth([friend,{x:friend.x+(to.x-friend.x)*.42,
        y:Math.max(friend.h*.25/H,friend.y+(to.y-friend.y)*.28-Math.min(.07,26/H))},to]);
    }
    const marker=board[key],dir=key==="fish"?-1:1;
    const dest={x:marker.x,y:marker.y-marker.h*.095/H};
    const nodes=[friend];
    if(via&&reef){
      // A sliver of free water is enough for the animation, never a tiny button.
      const through=gate||{x:reef.x,y:Math.max(.22,reef.y-(reef.h*.5+friend.h*.36)/H)};
      if(wide)nodes.push({x:friend.x+dir*.018,y:through.y+.012});
      nodes.push(through);
      if(wide)nodes.push({x:dest.x+(through.x-dest.x)*.18,y:through.y+.035});
      else{
        // Keep the entire turn outside the coral, even on a short phone.
        const edge=reef.x+dir*(reef.w+friend.w*passageScale+14)/(2*W);
        const turn=(reef.h+friend.h*.30)/(2*H);
        nodes.push({x:edge,y:reef.y-turn},{x:edge,y:reef.y+turn});
      }
    }else if(!exit&&obstructed(key)&&reef){
      nodes.push(reef);
    }else{
      const dip=wide?Math.min(.095,37/H):.012;
      nodes.push({x:(friend.x+dest.x)*.5+dir*(wide?0:.047),y:(friend.y+dest.y)*.5+dip});
    }
    nodes.push(dest);
    if(exit)nodes.push({x:dir<0?-friend.w/W:1+friend.w/W,y:dest.y-.12});
    return smooth(nodes);
  }
  function trail(points,kind){
    const d=points.map(({x,y},i)=>(i?"L":"M")+(x*board.width).toFixed(1)+" "+(y*board.height).toFixed(1)).join(" ");
    for(const paint of ["rim","light","pearls"]){
      const path=document.createElementNS("http://www.w3.org/2000/svg","path");
      path.setAttribute("d",d);
      path.setAttribute("class",kind+" "+paint);
      trails.append(path);
    }
  }
  function draw(){
    trails.replaceChildren();
    trails.removeAttribute("hidden");
    trails.setAttribute("viewBox","0 0 "+board.width+" "+board.height);
    for(const key of ["fish","bubbles"]){
      if(selected&&key!==selected)continue;
      const rock=obstructed(key);
      const points=rock&&!selected?waypoints(key,false,false):waypoints(key,rock,true).slice(0,-12);
      if(rock&&!selected){
        // Leave a distinct gap over the rock, so a colour cue is never required.
        // Continue behind the opaque rock so the breaks meet its visible edges.
        trail(points.slice(0,12),"blocked");
        trail(points.slice(13),"blocked");
      }else trail(points,rock?"around":"open");
    }
  }
  function depart(route){
    const via=route!=="grass"&&obstructed(route);
    const dir=route==="grass"?board.dir:route==="fish"?-1:1;
    const points=waypoints(route,via,true);
    const fw=board.friend.w;
    const scale=route==="grass"?Math.min(1.05,board.hold.w*.48/fw):via?passageScale:.73;
    const keys=points.map((point,i)=>{
      const progress=i/(points.length-1);
      const zoom=1+(scale-1)*Math.min(1,progress*(via?8:1));
      const x=(point.x-board.friend.x)*board.width,y=(point.y-board.friend.y)*board.height;
      return {transform:"translate("+x+"px,"+y+"px) scale("+zoom*dir+","+zoom+")"};
    });
    trails.setAttribute("hidden","");
    $("gate").hidden=true;
    return {points,via,keys,dir};
  }

  window.ReefStage={layout,resize,reset,select,depart,obstructed,
    get board(){return board;},get selected(){return selected;}};
})();
