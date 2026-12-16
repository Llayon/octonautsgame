(function oceanFloor(){
  "use strict";
  // Only game art and the local class grid reach this layer. The <video> stays
  // inline and live underneath it, with the exact same crop as the classifier.
  const canvas=(w,h)=>{const a=document.createElement("canvas");a.width=w;a.height=h;return a;};
  const base=document.currentScript.src;
  const textures=["seabed","lagoon","coral","meadow","grotto"];
  const art=Object.fromEntries(textures.map(key=>[key,new Image()]));
  const sand=art.seabed;
  function prepare(){
    // Fetch all game textures together. Network requests do not reveal
    // which surfaces are present in this particular room.
    for(const key of textures)if(!art[key].src)art[key].src=new URL("assets/"+key+".webp",base).href;
  }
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

  // Fit the painted perspective to the extent of the detected floor. Skip
  // detached specks above it when estimating the far edge. The class mask
  // still clips the result around chair legs and other foreground objects.
  function bedWindow(mask,mw,mh,w,h){
    const rows=new Uint16Array(mh);
    let total=0;
    for(let i=0;i<mask.length;i++)if(mask[i]===2){rows[Math.floor(i/mw)]++;total++;}
    let far=0,near=mh,count=0;
    while(far<mh-1&&count+rows[far]<total*.035)count+=rows[far++];
    count=0;
    while(near>far+1&&count+rows[near-1]<total*.015)count+=rows[--near];
    const top=Math.max(0,far-2)*h/mh,bottom=Math.min(mh,near+1)*h/mh;
    const depth=Math.max(bottom-top,h*.18);
    // Keep the star and shell in the central area of a portrait crop.
    const width=Math.max(w,Math.min(w*1.52,depth*1.5));
    const height=Math.max(depth,width*.37);
    return {x:(w-width)/2,y:bottom-height*.94,width,height};
  }
  function seabed(ctx,w,h,bed){
    // Visible even on a failed or slow texture download.
    const g=ctx.createLinearGradient(0,bed.y,0,bed.y+bed.height);
    g.addColorStop(0,"#13bebb");g.addColorStop(.4,"#add8b1");g.addColorStop(1,"#ffca66");
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    if(sand.naturalWidth){
      ctx.drawImage(sand,bed.x,bed.y,bed.width,bed.height);
      return;
    }
    const p=ctx.createPattern(caustics(),"repeat");
    ctx.scale(w/410,Math.min(w,h)/650);
    ctx.fillStyle=p;ctx.fillRect(0,0,410,h*650/Math.min(w,h));
  }
  function tint(ctx,type,w,h,m){
    const wall=type===1;
    const g=ctx.createLinearGradient(0,0,0,h);
    g.addColorStop(0,wall?"#00dce787":"#1597af85");
    g.addColorStop(.6,wall?"#006aabad":"#017e77a6");
    g.addColorStop(1,wall?"#034078c4":"#023e61b8");
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    if(wall){
      const rays=ctx.createLinearGradient(0,0,0,h*.85);
      rays.addColorStop(0,"#fbffd075");rays.addColorStop(1,"#8cffef00");
      for(const [x,a,b] of [[.13,.08,.54],[.32,.19,.41],[.57,.05,.33],[.69,.13,.26],[.93,.11,.14]]){
        ctx.beginPath();ctx.moveTo(x*w,0);ctx.lineTo((x+a)*w,0);
        ctx.lineTo((x+a)*w-b*h,h);ctx.lineTo(x*w-(b+.16)*h,h);
        ctx.closePath();ctx.fillStyle=rays;ctx.fill();
      }
    }
    const p=ctx.createPattern(caustics(),"repeat");
    ctx.globalAlpha=wall ? .94 : .54;
    ctx.scale(m/320,m/(wall?445:240));ctx.fillStyle=p;
    ctx.fillRect(0,0,1.1*w*320/m,1.1*h*(wall?445:240)/m);
  }

  function cover(ctx,img,x,y,w,h,focus=.5){
    const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const sw=w/scale,sh=h/scale;
    ctx.drawImage(img,(img.naturalWidth-sw)*.5,(img.naturalHeight-sh)*focus,sw,sh,x,y,w,h);
  }
  function lagoon(ctx,w,h,m){
    if(!art.lagoon.naturalWidth){tint(ctx,1,w,h,m);return;}
    // Crop around the sunlit surface without stretching narrow fish into
    // columns on portrait screens or flattening them on landscape screens.
    const sw=art.lagoon.naturalWidth*Math.min(1,1.34*w/h);
    const sh=art.lagoon.naturalHeight*Math.min(1,1.34*h/w);
    ctx.drawImage(art.lagoon,(art.lagoon.naturalWidth-sw)*.51,0,sw,sh,0,0,w,h);
  }
  function reef(ctx,w,h,m){
    if(!art.coral.naturalWidth){tint(ctx,3,w,h,m);return;}
    // Keep the coral at a consistent scale when a portrait phone turns.
    const tile=Math.max(m,Math.max(w,h)*.61);
    const spanX=Math.max(0,w-tile),spanY=Math.max(0,h-tile);
    ctx.drawImage(art.coral,0,0,tile,tile);
    if(spanY>0){
      ctx.save();ctx.translate(0,tile*2);ctx.scale(1,-1);ctx.drawImage(art.coral,0,0,tile,tile);ctx.restore();
    }
    if(spanX>0){
      ctx.save();ctx.translate(tile*2,0);ctx.scale(-1,1);ctx.drawImage(art.coral,0,0,tile,tile);ctx.restore();
    }
    const shade=ctx.createLinearGradient(0,0,0,h);
    shade.addColorStop(0,"#39e0f32b");shade.addColorStop(1,"#00274841");
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
  }
  function grotto(ctx,w,h,box){
    if(!box||!art.grotto.naturalWidth)return;
    const bw=Math.ceil(box.w*w),bh=Math.ceil(box.h*h);
    const c=canvas(bw,bh),p=c.getContext("2d");
    p.drawImage(art.grotto,0,0,bw,bh);
    p.globalCompositeOperation="destination-in";
    p.scale(bw,bh);
    const feather=p.createRadialGradient(.5,.5,.36,.5,.5,.56);
    feather.addColorStop(0,"#000");feather.addColorStop(1,"#0000");
    p.fillStyle=feather;p.fillRect(0,0,1,1);
    ctx.drawImage(c,box.x*w,box.y*h);
    c.width=c.height=1;
  }
  // A soft-sided light shaft. Calculate a small alpha map only once, then
  // aim a few copies from the actual upper part of each recognised window.
  let shaft;
  function sunbeam(){
    if(shaft)return shaft;
    const c=canvas(96,192),p=c.getContext("2d");
    const tex=p.createImageData(c.width,c.height);
    for(let y=0;y<c.height;y++){
      const v=y/c.height,spread=.065+.94*v;
      for(let x=0;x<c.width;x++){
        const d=((x+.5)/c.width*2-1)/spread,k=4*(y*c.width+x);
        tex.data[k]=255;tex.data[k+1]=253;tex.data[k+2]=201+54*v;
        tex.data[k+3]=255*Math.exp(-4.2*d*d)*(1-v)**1.35;
      }
    }
    p.putImageData(tex,0,0);shaft=c;return c;
  }
  function sunlight(ctx,w,h,m,lights,pane){
    ctx.save();ctx.globalCompositeOperation="screen";
    for(const source of lights){
      const x=source.x*w,y=source.y*h;
      const r=Math.max(.15*m,Math.min(.5*m,source.w*w*.87+source.h*h*.31));
      const halo=ctx.createRadialGradient(x,y,0,x,y,r*1.13);
      halo.addColorStop(0,pane?"#fffeddff":"#fff7b4bd");
      halo.addColorStop(.21,pane?"#ffedadaa":"#fff4bf72");
      halo.addColorStop(.54,pane?"#93fff561":"#acf5fe3d");
      halo.addColorStop(1,"#abf7ff00");
      ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
      const dir=source.x<.5?1:-1;
      ctx.save();ctx.translate(x,y);
      const length=Math.min(Math.hypot(w*.8,h*.8),m*1.68);
      for(const [a,spread,amount] of [[-.20,.095,.15],[.06,.062,.28],[.29,.135,.38],[.53,.04,.22],[.72,.085,.29],[.97,.055,.16]]){
        ctx.save();ctx.rotate(-dir*a);
        const reach=length*spread*1.68;
        ctx.globalAlpha=amount*1.23;
        ctx.drawImage(sunbeam(),-reach,-r*.05,reach*2,length*1.12);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function paint(layer,rect,frame,animate){
    const {w:mw,h:mh,mask,visible}=frame;
    const {width,height}=rect,k=Math.min(2,1152/Math.max(width,height));
    const w=layer.width=Math.ceil(width*k),h=layer.height=Math.ceil(height*k),m=Math.min(w,h);
    const image=canvas(w,h),out=image.getContext("2d"),light=layer.getContext("2d");
    const shape=canvas(mw,mh),s=shape.getContext("2d");
    const part=canvas(w,h),p=part.getContext("2d");
    const {surface,types,lights,cave}=frame.habitat;
    const {WALL,BED,REEF,WINDOW,RUG,TABLE,BACKDROP}=window.SeaHabitats;
    const bed=visible.includes(2)?bedWindow(mask,mw,mh,w,h):null;
    const opacity={[WALL]:.79,[BED]:.91,[REEF]:.8,[WINDOW]:.85,[RUG]:.92,[TABLE]:.94,[BACKDROP]:.57};
    for(const id of types){
      const cut=s.createImageData(mw,mh);
      for(let i=0;i<mask.length;i++)if(surface[i]===id)cut.data[i*4+3]=255;
      s.putImageData(cut,0,0);
      p.clearRect(0,0,w,h);p.save();
      if(id===WALL||id===WINDOW||id===BACKDROP){
        lagoon(p,w,h,m);
        if(lights.length)sunlight(p,w,h,m,lights,id===WINDOW);
      }else if(id===BED||id===RUG){
        if(id===RUG&&art.meadow.naturalWidth){
          cover(p,art.meadow,0,bed.y,w,bed.height);
          if(bed.y>0)cover(p,art.meadow,0,0,w,bed.y);
          if(bed.y+bed.height<h)cover(p,art.meadow,0,bed.y+bed.height,w,h-bed.y-bed.height);
        }else seabed(p,w,h,bed);
      }else{
        reef(p,w,h,m);
        if(id===TABLE)grotto(p,w,h,cave);
      }
      p.restore();
      p.save();
      p.globalCompositeOperation="destination-in";
      p.imageSmoothingEnabled=true;
      p.drawImage(shape,0,0,w,h);
      p.restore();
      out.globalAlpha=opacity[id];
      out.drawImage(part,0,0);
    }
    out.globalAlpha=1;
    // A soft rim on lit surfaces and a contact shadow where a chair, for
    // example, meets the sand. Interpolate the grid to avoid dotted outlines.
    if(visible.includes(3)){
      const edge=s.createImageData(mw,mh);
      for(let y=1;y<mh-1;y++)for(let x=1;x<mw-1;x++){
        const i=y*mw+x;
        const beside=mask[i-1]===3||mask[i+1]===3,above=mask[i-mw]===3;
        if(mask[i]===3&&(!above||mask[i-1]!==3||mask[i+1]!==3)){
          edge.data.set([154,255,225,above?48:98],i*4);
        }else if(mask[i]===2&&(beside||above)&&visible.includes(2)){
          edge.data.set([4,72,93,above?75:46],i*4);
        }
      }
      s.putImageData(edge,0,0);
      out.drawImage(shape,0,0,w,h);
    }
    part.width=shape.width=1;
    layer.hidden=false;
    let raf=0;
    const x=w*.5,y=h*.58,rad=Math.hypot(w*.5,h*.58),t0=performance.now();
    const draw=time=>{
      const f=animate?Math.max(0,Math.min(1,(time-t0)/640)):1;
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
        raf=requestAnimationFrame(draw);
      }else image.width=1;
    };
    draw(t0);
    return ()=>{cancelAnimationFrame(raf);image.width=1;};
  }
  function reveal(layer,rect,frame,animate){
    let cancel=paint(layer,rect,frame,animate);
    // Some textures can arrive later than a cached model. Only redraw a
    // still-visible frame and coalesce simultaneous completions.
    let raf=0;
    const repaint=()=>{
      if(!raf)raf=requestAnimationFrame(()=>{
        raf=0;cancel();cancel=paint(layer,rect,frame,false);
      });
    };
    const pending=Object.values(art).filter(img=>!img.complete);
    for(const img of pending)img.addEventListener("load",repaint,{once:true});
    return ()=>{
      for(const img of pending)img.removeEventListener("load",repaint);
      cancelAnimationFrame(raf);
      cancel();
    };
  }
  window.OceanFloor={prepare,reveal};
})();
