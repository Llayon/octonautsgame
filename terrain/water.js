(function ocean(){

  "use strict";
  const canvas=document.getElementById("water"),ctx=canvas.getContext("2d",{alpha:true});
  const shoal=document.getElementById("school").getContext("2d");
  let w=1,h=1,dpr=1,m=1,t=0,last=0,frame=0,scene="home",reduced=false,paused=false;
  let rings=[],particles=[],path=null,heroTime=0;
  const TAU=Math.PI*2;
  const random=(a,b)=>a+(b-a)*Math.random();
  const circle=(c,x,y,r,color)=>{
    c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
  };
  function fish(c,x,y,width,dir,phase,tint=0){
    c.save();
    c.translate(x,y);
    c.scale(width/124*dir,width/124);
    c.rotate(.05*Math.sin(phase));
    const tail=Math.sin(phase*1.6)*7;
    const gradient=c.createLinearGradient(0,-29,0,29);
    const colors=tint?["#f9ffff","#7fe6ec","#128fc0","#167698","#b9fff7"]:["#fffed3","#ffef75","#ffb224","#f68509","#ffda78"];
    colors.forEach((v,i)=>gradient.addColorStop(i*.25,v));
    const fin=(a,b,d,e,f,g,j,k,l,n)=>{
      c.beginPath();c.moveTo(a,b);c.bezierCurveTo(d,e,f,g,j,k);c.quadraticCurveTo(l,n,a,b);c.fillStyle=tint?"#ffbb36":"#f2780b";c.fill();
    };
    fin(-34,-6,-65,-29,-71,-31,-63,-2+tail,-48,5);
    fin(-34,4,-66,31,-68,25,-63,-2+tail,-50,-6);
    fin(12,-21,-14,-47,-26,-39,-25,-14,-12,-12);
    fin(10,18,-18,42,-21,31,-19,16,-11,11);
    c.save();
    c.beginPath();c.moveTo(-44,0);
    c.bezierCurveTo(-22,-29,12,-38,38,-19);
    c.bezierCurveTo(51,-11,57,3,44,14);
    c.bezierCurveTo(26,34,-16,34,-44,0);
    c.closePath();
    c.fillStyle=gradient;c.fill();c.clip();
    for(let i=0;i<2;i++){
      const left=-30+i*22;
      c.beginPath();c.moveTo(left,-30);c.quadraticCurveTo(left+18,5,left+6,30);
      c.lineTo(left+17,30);c.quadraticCurveTo(left+25,-4,left+13,-30);
      c.fillStyle=tint?"#005482":"#fff7dd";c.fill();
    }
    const sheen=c.createLinearGradient(0,-23,0,3);
    sheen.addColorStop(0,"#ffffff65");sheen.addColorStop(1,"#ffffff00");
    c.fillStyle=sheen;c.fillRect(-43,-30,94,30);
    c.restore();
    fin(9,6,-21,-3,-9,24+tail*.56,4,13,9,10);
    circle(c,30,-5,11,"#fff8df");
    circle(c,32,-5,7.8,"#052947");
    circle(c,34,-8,2.7,"#fff");
    c.beginPath();c.moveTo(35,10);c.quadraticCurveTo(42,14,48,7);
    c.strokeStyle="#793b0d";c.lineWidth=2;c.lineCap="round";c.stroke();
    c.restore();
  }
  function school(){
    shoal.clearRect(0,0,380,304);
    fish(shoal,230,63,143,-1,t,1);
    fish(shoal,133,145,214,-1,t+2);
    fish(shoal,235,230,167,-1,t-1.6,1);
  }
  function bubble(x,y,r,opacity) {
    ctx.globalAlpha=opacity;
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);
    ctx.strokeStyle="#b6ffff";ctx.lineWidth=Math.max(.65,r*.065);ctx.stroke();
    ctx.fillStyle="#9cedff1a";ctx.fill();
    ctx.beginPath();ctx.arc(x,y,r*.79,3.8,4.55);
    ctx.lineWidth=Math.max(1,r*.14);ctx.strokeStyle="white";ctx.stroke();
    ctx.beginPath();ctx.arc(x,y,r*.83,.52,1.52);
    ctx.lineWidth=Math.max(1,r*.1);ctx.strokeStyle="#62ebff";ctx.stroke();
    ctx.globalAlpha=1;
  }
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    m=Math.max(1,Math.min(w,h));
    dpr=Math.min(devicePixelRatio||1,2,1900/Math.max(1,w,h));
    canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));
    ctx.setTransform(dpr,0,0,dpr,0,0);
    paint(0);
  }

  const drift=Array.from({length:42},(_,i)=>({x:Math.random(),y:Math.random(),r:random(.003,.017),speed:random(.025,.092),p:random(0,TAU)}));
  function ambience(){
    const home=scene==="home";
    if(!home&&scene!=="route"){
      for(let j=0;j<4;j++){
        const s=(t*.04+j*.3)%1;
        fish(ctx,w*(s*1.35-.16),h*(.27+.055*Math.sin(j+t*.45)),m*(.06+j*.014),1,t*3+j,j%2);
      }
    }
    const fields=home?10:drift.length;
    for(let i=0;i<fields;i++){
      const p=drift[i];
      let y=(p.y+1-(p.speed*t%1))%1,x=p.x;
      if(home)x=i%2?.02+p.x*.13:.86+p.x*.13;
      const radius=Math.max(2,p.r*m);
      bubble(x*w+Math.sin(t*1.1+p.p)*10,y*h,radius,home?.36:.52);
    }
    if(scene==="signal") {
      for(let i=0;i<13;i++){
        const f=(i/13+t*.49)%1;
        bubble(w*.5+Math.sin(7*f+i)*f*m*.115,h*.53-f*h*.37,m*(.009+.02*f),.86*(1-f));
      }
    }
  }
  function burst(x,y,n,signal=false){
    if(reduced)return;
    for(let j=0;j<n;j++){
      const a=random(0,TAU),v=random(.065,.42);
      particles.push({x:x*w,y:y*h,vx:m*v*Math.cos(a),vy:m*v*Math.sin(a),r:random(2,m*.024),life:random(.7,1.3)});
    }
    if(signal)rings=[0,-.25,-.55];
    start();
  }
  function journey(){
    const u=(performance.now()-path.start)/path.duration;
    if(u>1.3){path=null;return;}
    const {points,type,dir,via}=path;
    const at=k=>{
      const v=Math.min(1,Math.max(0,k))*(points.length-1);
      const a=points[Math.floor(v)],b=points[Math.ceil(v)],f=v%1;
      return [(a.x+(b.x-a.x)*f)*w,(a.y+(b.y-a.y)*f)*h];
    };
    const count=type==="fish"?10:30;
    for(let i=0;i<count;i++){
      const k=u+.08-.34*i/count;
      if(k<0||k>1)continue;
      const [x,y]=at(k);
      const cx=x+Math.sin(i*18)*m*.042,cy=y+m*.066*Math.sin(i*3.5);
      if(type==="fish")fish(ctx,cx,cy,m*(.084+i*.003),dir,t*7+i,i%2);
      else bubble(cx,cy,m*(.009+i%5*.006),Math.max(0,Math.min(1,k*6,(1-k)*6)));
    }
    if(via)for(let i=0;i<5;i++){
      const k=u-.045*i;
      if(k<.24||k>1)continue;
      const [x,y]=at(k);
      fish(ctx,x-dir*m*.07,y+(i%3-1)*m*.048,m*(.053+i*.008),dir,t*7+i,i%2);
    }
  }

  // Project a small field of intersecting wave fronts onto the camera view.
  // Only a translucent light texture is generated here. The camera is never sampled.
  const light=document.createElement("canvas");
  const lc=light.getContext("2d");
  let texture,lightTime=-1;
  function illuminate(){
    const ratio=w/h;
    const cols=Math.round(Math.min(280,190*ratio)),rows=Math.round(Math.min(240,168/ratio));
    const time=reduced?0:t;
    if(!texture || cols!==light.width || rows!==light.height || time-lightTime>.09 || time<lightTime) {
      if(!texture||cols!==light.width||rows!==light.height){
        light.width=cols;light.height=rows;
        texture=lc.createImageData(cols,rows);
      }
      lightTime=time;
      const bytes=texture.data;
      const u=.55*time;
      for(let j=0,i=0;j<rows;j++){
        const py=j/rows;
        const y=py*8+.4*Math.sin(u),v=Math.sin(.86*y+u*.44);
        const d=1.35+.3*py;
        for(let k=0;k<cols;k++,i+=4){
          const x=(k/cols-.5)*8*ratio;
          const a=Math.sin(1.7*x-.7*y+u*.76),b=Math.cos(.85*x+2.6*y+u*.48);
          const sx=x+.38*b+.32*Math.sin(x*2.7+u);
          const sy=y+.39*a+.51*v+.14*Math.cos(x*3-y+u*.9);
          const delta=Math.sin(sx*3+u*.45)*Math.cos(sy*2.9-u*.94)
            +Math.sin(2*sx+sy*1.6-u*.8)*.38;
          const lines=1/(1+delta*delta*92);
          const beams=Math.max(0,Math.sin((x+y*.52)/d*4+v*.45+u*.33)*.46+
            Math.cos((x+y*.52)/d*6+u*.47)*.33+.18);
          bytes[i]=166;bytes[i+1]=246;bytes[i+2]=239;
          bytes[i+3]=lines*(19+42*py)+beams*(1-py)*30;
        }
      }
      lc.putImageData(texture,0,0);
    }
    ctx.save();
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(light,0,0,w,h);
    ctx.restore();
  }

  function paint(dt) {
    ctx.clearRect(0,0,w,h);
    if(paused)return;
    if(document.getElementById("app").hasAttribute("data-camera"))illuminate();
    if(scene==="route")school();
    if(!reduced||scene!=="home")ambience();
    if(reduced)return;
    for(const p of particles){
      p.x+=dt*p.vx;p.y+=dt*p.vy;
      p.vx*=Math.exp(-1.7*dt);
      p.vy-=dt*m*.16;p.life-=dt;
      bubble(p.x,p.y,p.r,Math.max(0,Math.min(.9,p.life)));
    }
    particles=particles.filter(p=>p.life>0);
    rings=rings.map(age=>age+dt).filter(age=>age<1.2);
    for(const age of rings){
      if(age<=0)continue;
      ctx.strokeStyle=`rgba(196,255,255,${.8-age*.6})`;
      ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(w/2,h*.55,m*age*.75,0,TAU);ctx.stroke();
    }
    if(path)journey();
  }
  function tick(time){
    frame=0;
    if(paused||reduced||document.hidden)return;
    if(time-last>31) {
      const dt=last?Math.min((time-last)/1000,.09):0;
      t+=dt;
      last=time;
      paint(dt);
    }
    if(scene!=="home"||t-heroTime<4.8)start();
  }
  function start(){
    if(!paused&&!frame&&!reduced&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  function pause(){
    cancelAnimationFrame(frame);
    frame=last=0;
    paused=true;
    path=null;
    particles=[];rings=[];
  }
  window.addEventListener("resize",resize);
  window.OceanWater={
    pause,burst,
    scene(name){pause();scene=name;paused=false;heroTime=t;paint(0);start();},
    reduce(isReduced){reduced=isReduced;paint(0);start();},
    travel(type,duration,{points,dir,via}){
      if(!reduced)path={type,points,dir,via,duration,start:performance.now()};
    },
    arrive(route,to){
      if(reduced)return;
      const dir=route==="fish"?1:-1;
      path={type:route,duration:1500,start:performance.now(),dir,
        points:[{x:dir>0?0:1,y:to.y-.06},{x:to.x,y:to.y}]};
    }
  };
  resize();
})();
