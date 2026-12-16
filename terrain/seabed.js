(function oceanFloor(){
  "use strict";
  // Only game art and the local class grid reach this layer. The <video> stays
  // inline and live underneath it, with the exact same crop as the classifier.
  const canvas=(w,h)=>{const a=document.createElement("canvas");a.width=w;a.height=h;return a;};
  const source=new URL("assets/seabed.webp",document.currentScript.src);
  const sand=new Image();
  function prepare(){
    if(!sand.src)sand.src=source.href;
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
  function water(ctx,type,w,h,m){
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
  function paint(layer,rect,frame,animate){
    const {w:mw,h:mh,mask,visible}=frame;
    const {width,height}=rect,k=Math.min(2,1152/Math.max(width,height));
    const w=layer.width=Math.ceil(width*k),h=layer.height=Math.ceil(height*k),m=Math.min(w,h);
    const image=canvas(w,h),out=image.getContext("2d"),light=layer.getContext("2d");
    const shape=canvas(mw,mh),s=shape.getContext("2d");
    const part=canvas(w,h),p=part.getContext("2d");
    for(const id of visible){
      const cut=s.createImageData(mw,mh);
      for(let i=0;i<mask.length;i++)if(mask[i]===id)cut.data[i*4+3]=255;
      s.putImageData(cut,0,0);
      p.clearRect(0,0,w,h);p.save();
      if(id===2)seabed(p,w,h,bedWindow(mask,mw,mh,w,h));
      else water(p,id,w,h,m);
      p.restore();
      p.save();
      p.globalCompositeOperation="destination-in";
      p.imageSmoothingEnabled=true;
      p.drawImage(shape,0,0,w,h);
      p.restore();
      out.globalAlpha=id===2 ? .91 : 1;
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
    // The local texture can arrive after a cached model.
    const repaint=()=>{cancel();cancel=paint(layer,rect,frame,false);};
    if(!sand.complete&&frame.visible.includes(2))sand.addEventListener("load",repaint,{once:true});
    return ()=>{
      sand.removeEventListener("load",repaint);
      cancel();
    };
  }
  window.OceanFloor={prepare,reveal};
})();
