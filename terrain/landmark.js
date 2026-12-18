/* Small visual landmark for a seated turn. No depth estimate or camera pose.
   One normalized pattern is kept until reset. Never learn from a drifting match. */
(function landmark(scope){
  "use strict";
  const R=7,N=(2*R+1)**2;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function raster(width,height){
    const scale=Math.min(336/Math.max(width,height),184/Math.min(width,height));
    return {w:Math.round(width*scale),h:Math.round(height*scale)};
  }
  function luma(pixels,w,h){
    const raw=new Uint8Array(w*h),soft=new Uint8Array(w*h);
    for(let i=0;i<raw.length;i++){
      const j=i*4;
      raw[i]=(pixels[j]+2*pixels[j+1]+pixels[j+2])>>2;
    }
    // A small blur suppresses camera noise and sampling changes under rotation.
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      soft[i]=(raw[i]*4+2*(raw[i-1]+raw[i+1]+raw[i-w]+raw[i+w])+
        raw[i-w-1]+raw[i-w+1]+raw[i+w-1]+raw[i+w+1])>>4;
    }
    raw.fill(0);return soft;
  }
  function stencil(width,spacing,scale,angle){
    const offsets=new Int32Array(N);
    const c=spacing*scale*Math.cos(angle),s=spacing*scale*Math.sin(angle);
    let i=0,pad=0;
    for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++){
      const dx=Math.round(x*c-y*s),dy=Math.round(x*s+y*c);
      offsets[i++]=dx+width*dy;
      pad=Math.max(pad,Math.abs(dx),Math.abs(dy));
    }
    return {offsets,pad:pad+2,scale,angle};
  }
  function select(frame,w,h,x,y){
    const spacing=clamp(Math.round(Math.min(w,h)/62),2,4);
    const base=stencil(w,spacing,1,0);
    if(x<base.pad||y<base.pad||x>=w-base.pad||y>=h-base.pad)return {error:"edge"};
    const pattern=new Float32Array(N);
    let sum=0,square=0,xx=0,xy=0,yy=0;
    for(let j=0;j<N;j++){
      const i=y*w+x+base.offsets[j],v=frame[i];
      pattern[j]=v;sum+=v;square+=v*v;
      const gx=frame[i+1]-frame[i-1],gy=frame[i+w]-frame[i-w];
      xx+=gx*gx;yy+=gy*gy;xy+=gx*gy;
    }
    const norm=Math.sqrt(Math.max(0,square-sum*sum/N));
    const corner=(xx+yy-Math.hypot(xx-yy,2*xy))/(2*N);
    // Flat surfaces and a single long edge do not define a unique point.
    if(norm<9*Math.sqrt(N)||corner<12){pattern.fill(0);return {error:"plain"};}
    const mean=sum/N;
    for(let i=0;i<N;i++)pattern[i]=(pattern[i]-mean)/norm;
    const variants=[base];
    for(const [scale,angle] of [[.82,0],[1.2,0],[1,-.2],[1,.2],[.86,-.18],[.86,.18],[1.16,-.18],[1.16,.18]]){
      variants.push(stencil(w,spacing,scale,angle));
    }
    return {pattern,spacing,variants,radius:spacing*R,w,h,contrast:norm};
  }
  // Zero-mean normalized cross-correlation tolerates a change of exposure.
  function score(gray,index,offsets,pattern,minContrast){
    let sum=0,sq=0,dot=0;
    for(let j=0;j<N;j++){
      const v=gray[index+offsets[j]];
      sum+=v;sq+=v*v;dot+=v*pattern[j];
    }
    const variance=sq-sum*sum/N;
    if(variance<minContrast||dot<=0)return 0;
    return dot/Math.sqrt(variance);
  }
  function match(gray,ref,last,picking){
    const {w,h,pattern,variants,radius,spacing}=ref;
    const minContrast=Math.max(N*25,(ref.contrast*.34)**2);
    const candidates=[];
    const stride=spacing;
    function search(shape,cx,cy,range,step){
      const {pad,offsets}=shape;
      const left=Math.max(pad,cx-range),right=Math.min(w-pad-1,cx+range);
      const top=Math.max(pad,cy-range),bottom=Math.min(h-pad-1,cy+range);
      let best=0,bx=0,by=0;
      for(let y=top;y<=bottom;y+=step)for(let x=left;x<=right;x+=step){
        const value=score(gray,y*w+x,offsets,pattern,minContrast);
        if(value>best){best=value;bx=x;by=y;}
      }
      return {x:bx,y:by,value:best,shape};
    }
    // Build a shortlist of spatially distinct peaks. A strong match at a
    // different spot is a reason to hide the animal, never a guess at a jump.
    function scan(shape,global){
      const {pad,offsets}=shape;
      const reach=Math.ceil(radius*2.35);
      const l=global?pad:Math.max(pad,last.x-reach);
      const t=global?pad:Math.max(pad,last.y-reach);
      const r=global?w-pad:Math.min(w-pad,last.x+reach);
      const b=global?h-pad:Math.min(h-pad,last.y+reach);
      for(let y=t;y<b;y+=stride)for(let x=l;x<r;x+=stride){
        const value=score(gray,y*w+x,offsets,pattern,minContrast);
        if(value<.46)continue;
        let found=false;
        for(let i=0;i<candidates.length;i++){
          const peak=candidates[i];
          if((peak.x-x)**2+(peak.y-y)**2<radius*radius*.65){
            if(value>peak.value)candidates[i]={value,x,y,shape};
            found=true;break;
          }
        }
        if(!found)candidates.push({value,x,y,shape});
      }
    }
    const close=!!last&&!picking;
    if(picking)candidates.push({x:last.x,y:last.y,shape:variants[0],value:1});
    if(close){
      const peak=search(last.shape,last.x,last.y,Math.ceil(radius*.54),2);
      if(peak.value>.52)candidates.push(peak);
    }
    // A global scan with the original scale is cheap enough even while locked.
    scan(variants[0],true);
    if(!picking){
      const high=close&&candidates.some(p=>p.value>.925&&Math.abs(p.x-last.x)<radius&&Math.abs(p.y-last.y)<radius);
      if(!high)for(let i=1;i<variants.length;i++)scan(variants[i],!close);
    }
    if(!candidates.length)return {error:"missing"};
    const refine=candidates.sort((a,b)=>b.value-a.value).slice(0,5).map(p=>{
      let best=search(p.shape,p.x,p.y,stride,1);
      if(best.value<.97){
        const {angle,scale}=best.shape;
        for(const da of [-.085,0,.085])for(const ds of [-.08,0,.08]){
          if((!da&&!ds)||Math.abs(angle+da)>.31||scale+ds<.72||scale+ds>1.31)continue;
          const trial=stencil(w,spacing,scale+ds,angle+da);
          const hit=search(trial,best.x,best.y,1,1);
          if(hit.value>best.value)best=hit;
        }
      }
      return best;
    }).sort((a,b)=>b.value-a.value);
    const best=refine[0],next=refine.find(p=>Math.hypot(p.x-best.x,p.y-best.y)>radius);
    const near=close&&Math.hypot(best.x-last.x,best.y-last.y)<radius*1.65;
    if(best.value<(near ? .73 : .81))return {error:"missing"};
    if(next&&next.value>best.value-.065)return {error:"repeat"};
    return best;
  }
  // Two very different rooms can have the same silhouette (e.g. the top
  // edge of a chair). Recheck the leading match against the colours on
  // its four sides and the directions of the edges, including after a jump.
  function tint(bytes,center,offsets){
    const values=new Float32Array(8),totals=new Float32Array(4);
    for(let i=0;i<N;i++){
      const index=(center+offsets[i])*4;
      const r=bytes[index],g=bytes[index+1],b=bytes[index+2];
      const q=(i%(2*R+1)>R?1:0)+(i>=(R+1)*(2*R+1)?2:0);
      values[2*q]+=r-g;values[2*q+1]+=b-g;totals[q]+=r+g+b+60;
    }
    for(let i=0;i<values.length;i++)values[i]/=totals[i>>1];
    return values;
  }
  function appearance(gray,bytes,ref,hit,close){
    const {x,y,shape}=hit;
    const {offsets}=shape,center=y*ref.w+x;
    const colour=tint(bytes,center,offsets);
    let gap=0;
    for(let i=0;i<colour.length;i++){
      gap+=(colour[i]-ref.colour[i])**2;
    }
    colour.fill(0);
    // Compare gradients to reject a similar outline without internal
    // detail. Use differences rather than absolute exposure.
    const {pattern}=ref,steps=[1,2*R+1];
    let xx=0,yy=0,xy=0;
    for(let i=0;i<N;i++){
      for(const delta of steps){
        if(i+delta>=N||delta===1&&(i+1)%(2*R+1)===0)continue;
        const a=pattern[i+delta]-pattern[i];
        const b=gray[center+offsets[i+delta]]-gray[center+offsets[i]];
        xx+=a*a;yy+=b*b;xy+=a*b;
      }
    }
    const detail=xy/Math.sqrt(Math.max(1e-8,xx*yy));
    return detail>(close ? .48 : .615)&&gap<(close ? .069 : .046);
  }
  function create(){
    let ref=null,last=null,pending=null;
    function clear(){
      ref?.pattern.fill(0);ref?.colour.fill(0);ref=last=pending=null;
    }
    function examine(frame,bytes,w,h,pick){
      if(pick){
        clear();
        const x=Math.round(pick.x*w),y=Math.round(pick.y*h);
        if(!Number.isFinite(x+y))return {error:"edge"};
        const selected=select(frame,w,h,x,y);
        if(selected.error)return selected;
        const first=match(frame,selected,{x,y},true);
        if(first.error){selected.pattern.fill(0);return {error:"repeat"};}
        selected.colour=tint(bytes,y*w+x,selected.variants[0].offsets);
        ref=selected;last={x,y,value:1,shape:ref.variants[0]};
      }else{
        if(!ref)return {error:"empty"};
        if(w!==ref.w||h!==ref.h){clear();return {error:"resized"};}
        const hit=match(frame,ref,last,false);
        if(hit.error){last=pending=null;return hit;}
        const jump=!last||Math.hypot(last.x-hit.x,last.y-hit.y)>ref.radius*1.65;
        if(!appearance(frame,bytes,ref,hit,!jump)){
          last=pending=null;return {error:"missing"};
        }
        if(jump&&(!pending||Math.hypot(pending.x-hit.x,pending.y-hit.y)>ref.radius)){
          last=null;pending=hit;return {error:"confirm"};
        }
        pending=null;last=hit;
      }
      return {x:last.x/w,y:last.y/h,scale:last.shape.scale,score:last.value};
    }
    function sample({rgba,w,h,pick}){
      if(!(w>0&&h>0&&w<=352&&h<=352&&rgba?.byteLength===w*h*4))return {error:"size"};
      const bytes=new Uint8ClampedArray(rgba),gray=luma(bytes,w,h);
      try{return examine(gray,bytes,w,h,pick);}
      finally{bytes.fill(0);gray.fill(0);}
    }
    return {clear,sample};
  }
  if(typeof module!=="undefined"&&module.exports){module.exports={create,raster};return;}
  if(typeof document!=="undefined"){scope.OceanLandmark={create,raster};return;}
  const tracker=create();
  scope.onmessage=({data})=>{
    if(data.clear){tracker.clear();return;}
    const result=tracker.sample(data);
    scope.postMessage({id:data.id,result});
  };
})(globalThis);
