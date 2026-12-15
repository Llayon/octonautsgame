/* One local, screen-space decision per signal. No video, history or metric depth. */
(function terrainModule(global){
  "use strict";
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const other=side=>side==="left"?"right":"left";
  const valid=frame=>frame?.w===64 && frame.h===64 && frame.mask?.length===4096;
  function preset(side){
    if(side!=="left"&&side!=="right")return null;
    const mask=new Uint8Array(4096);
    for(let i=0;i<mask.length;i++){
      const u=(i%64+.5)/64, x=side==="left"?u:1-u, y=(Math.floor(i/64)+.5)/64;
      mask[i]=x>.06&&x<.43&&y>.34&&y<.83 ? 3 : y>=.63?2:1;
    }
    return {mask,w:64,h:64};
  }

  // Reject speckled masks even when their total area passes the side thresholds.
  function zone(mask,start,end){
    const tiles=new Set();
    let count=0;
    for(let y=0;y<64;y++){
      if((y+.5)/64<.35||(y+.5)/64>=.70)continue;
      for(let x=0;x<64;x++){
        if((x+.5)/64<start||(x+.5)/64>=end)continue;
        count++;
        const i=y*64+x;
        if(mask[i]===3)tiles.add(i);
      }
    }
    const occupied=tiles.size;
    let biggest=0;
    while(tiles.size){
      const first=tiles.values().next().value;
      tiles.delete(first);
      const group=[first];
      // The sampling zones never touch the image border, so +/-1 cannot wrap.
      for(let i=0;i<group.length;i++){
        const n=group[i];
        for(const k of [n-1,n+1,n-64,n+64])if(tiles.delete(k))group.push(k);
      }
      biggest=Math.max(biggest,group.length);
    }
    return {share:occupied/count,joined:occupied>0 && biggest>=occupied*.5};
  }
  function reefSide(frame){
    if(!valid(frame))return "";
    const left=zone(frame.mask,.1,.4),right=zone(frame.mask,.6,.9);
    const winner=left.share>right.share?left:right;
    if(!winner.joined||winner.share<.35||Math.min(left.share,right.share)>.20||
       Math.abs(left.share-right.share)<.20)return "";
    return winner===left?"left":"right";
  }
  function floorPatches(frame,height){
    const patches=[];
    if(!valid(frame))return patches;
    const {mask}=frame, bound=1-Math.max(64/height,.12);
    for(let y=1;y<63;y++)for(let x=2;x<62;x++){
      const u=(x+.5)/64,v=(y+.5)/64;
      if(u<.16||u>.84||v<.55||v>bound||mask[y*64+x]!==2)continue;
      let n=0;
      for(let j=y-1;j<=y+1;j++)for(let i=x-2;i<=x+2;i++)if(mask[j*64+i]===2)n++;
      if(n>=12)patches.push({x:u,y:v,n});
    }
    return patches;
  }

  // All centers and endpoints are image fractions. Widths, heights and insets are CSS px.
  function field(view){
    const {width:W,height:H,left=12,right=12,top=74,bottom=52,obstacles=[]}=view;
    const w=W-left-right,h=H-top-bottom;
    const at=(u,v,width,height=width)=>({x:(left+w*u)/W,y:(top+h*v)/H,w:width,h:height});
    const meets=(a,b,gap=5)=>!!a&&!!b&&Math.abs(a.x-b.x)*W<(a.w+b.w)/2+gap &&
        Math.abs(a.y-b.y)*H<(a.h+b.h)/2+gap;
    const fits=r=>r.x*W>=left+r.w/2-.01 && r.x*W<=W-right-r.w/2+.01 &&
      r.y*H>=top+r.h/2-.01 && r.y*H<=H-bottom-r.h/2+.01 && !obstacles.some(o=>meets(r,o));
    return {W,H,w,h,left,top,at,meets,fits,wide:w>=450&&w>h*1.04};
  }

  function fork(f,side){
    const {w,h,wide,at,meets,fits}=f;
    const size=wide?Math.min(w*.22,h*.88,300):Math.min(w*.46,h*.36,310);
    const width=Math.max(86,size), height=Math.max(84,Math.min(h*(wide?.89:.36),width*1.13));
    const limb=wide?.12:.245, y=wide?.53:1-height/h*.53;
    const fish=at(limb,y,width,height),bubbles=at(1-limb,y,width,height);
    // On a short portrait screen, leave a lane outside the coral. Moving the
    // guide only keeps both choice buttons at the same familiar coordinates.
    const short=side&&!wide&&h<w*1.56;
    const guideX=short?(side==="left"?.617:.383):.5;
    const fw=wide?Math.min(w*.155,h*.56):Math.min(side?w*(short?.27:.29):w*.44,h*.33);
    const guideY=short?Math.max(.212,.75*fw/h+.005):wide?.48:side?.252:.285;
    const friend=at(guideX,guideY,fw,fw*1.5);
    const map={side,fish,bubbles,friend,gate:null,reef:null};
    if(!side)return map;
    const x=side==="left"?(wide?.325:.176):(wide?.675:.824);
    const rw=wide?Math.min(w*.167,h*.66):Math.min(w*(short?.30:.34),h*.322);
    const reef=at(wide?x:side==="left"?.31:.69,wide?.699:.475,rw,rw*.607);
    const diameter=Math.max(72,Math.min(145,wide?w*.155:w*.30,h*(wide?.44:.235)));
    const gate=at(x,wide?.257:Math.min(.248,.47-(diameter+rw*.607)*.52/h),diameter);
    const clear=r=>fits(r)&&![friend,fish,bubbles].some(a=>meets(a,r,2));
    if(clear(reef))map.reef=reef;
    else if(!wide){
      const small=at(side==="left"?.31:.69,.475,rw*.82,rw*.82*.607);
      if(clear(small))map.reef=small;
    }
    if(map.reef&&clear(gate)&&!meets(map.reef,gate,2))map.gate=gate;
    map.reason=map.gate?"pass":"auto";
    return map;
  }

  function rescue(f,step,side,patches,preferred){
    const {W,H,w,h,top,left,at,fits,meets,wide}=f;
    const bay=step==="bay"||step==="anchor";
    const primary=preferred||(side?other(side):"right");
    // Reserve room for the answer in portrait, including after a rotation at the tail step.
    const bottom=top+h-(bay&&W<=H?Math.min(h*.22,64):0);
    const maxGrass=wide?Math.min(w*(bay?.28:.34),h*.80):Math.min(w*(bay?.48:side?.494:.535),h*.405);
    const g=Math.max(90,maxGrass);
    const options=[];
    function arrangement(target){
      const dir=target==="right"?1:-1;
      const toward=v=>dir===1?v:1-v;
      const short=bay&&!wide&&h<390;
      const fw=wide?Math.min(w*(bay?.188:.24),h*(side&&!bay?.415:.54)):
                    Math.min(w*(bay?.44:.51),h*(short?.245:.325));
      const friend=at(toward(bay?.50:wide?.26:.315),wide?(side&&!bay?.34:.46):short?.201:.26,fw,fw*1.5);
      const bw=Math.max(74,Math.min(w*(wide?.212:.321),h*(wide?.51:.26),244));
      const bubble=bay?at(toward(wide?.134:.19),wide?.55:.737,bw):null;
      const rw=Math.min(w*(wide?.337:.398),h*(wide?.52:.327));
      const rockX=side==="left"?(wide?.258:.226):(wide?.742:.774);
      const reef=side&&!bay?at(rockX,wide?.83:.73,rw,rw*.607):null;
      const ideal=at(toward(wide?(bay?.82:.755):.737),.837,0);
      return {friend,bubble,reef,dir,target,ideal};
    }
    // The stone is at (45%,90%) in grass.webp and (57%,90%) in hold.webp.
    // Keep that anchor fixed when swapping the two sprites.
    function sprites(plan,root,size){
      const {dir}=plan;
      const grass={x:root.x+dir*.05*size/W,y:root.y-.40*size/H,w:size,h:size};
      const near=dir===1?root.x*W-left:left+w-root.x*W;
      const hs=Math.min(w*.91,h*.97,(root.y*H-top)/.9,(bottom-root.y*H)/.10,near/.57,(w-near)/.43);
      const hold={x:root.x-dir*.07*hs/W,y:root.y-.4*hs/H,w:hs,h:hs};
      return {grass,hold};
    }
    for(const target of [primary,other(primary)]){
      const plan=arrangement(target);
      for(const root of patches){
        if(target==="left"?root.x>=.5:root.x<=.5)continue;
        for(const scale of [1,.92,.82]){
          const {grass,hold}=sprites(plan,root,Math.max(90,g*scale));
          if(hold.w<142||!fits(hold))break;
          if(!fits(grass)||[plan.friend,plan.reef,plan.bubble].some(o=>meets(grass,o)))continue;
          const score=(target===primary?20:0)+root.n+.9*scale-
            Math.hypot((root.x-plan.ideal.x)*1.45,root.y-plan.ideal.y);
          options.push({score,plan,root,grass,hold});
          break;
        }
      }
    }
    let choice=options.sort((a,b)=>b.score-a.score)[0];
    const garden=!choice;
    if(!choice){
      const plan=arrangement(primary);
      let size=g,grass,hold,root;
      // The fallback is an accessible floating ledge. It does not imply a detected floor.
      for(;;){
        const edge=Math.max(size*.45+2,Math.min(w*.26,142*.43+1));
        const x=clamp(plan.ideal.x*W,left+edge,left+w-edge);
        const y=Math.min(top+h*.877,bottom-Math.min(w*.91,h*.97)*.10-1);
        root={x:x/W,y:y/H};
        ({grass,hold}=sprites(plan,root,size));
        if((fits(grass)&&![plan.friend,plan.reef,plan.bubble].some(o=>meets(grass,o)))||size<=90)break;
        size=Math.max(90,size-4);
      }
      choice={plan,root,grass,hold};
    }
    const {plan,root,grass,hold}=choice;
    const {target,dir,friend,bubble,reef}=plan;
    const end={x:hold.x-dir*.225*hold.w/W,y:hold.y-.11*hold.h/H};
    return {side,target,dir,friend,bubble,reef,grass,hold,end,root:{x:root.x,y:root.y},garden,
      reason:garden?(patches.length?"fit":"no-floor"):"floor"};
  }
  function compute(frame,view){
    const f=field(view),side=view.side??reefSide(frame);
    const map=view.step==="route"?fork(f,side):rescue(f,view.step,side,floorPatches(frame,f.H),view.preferred);
    return {...map,width:f.W,height:f.H,wide:f.wide};
  }

  const api={compute,preset,reefSide,floorPatches};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else global.ReefTerrain=api;
})(globalThis);
