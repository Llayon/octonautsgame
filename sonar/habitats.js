/* Pure geometry. Decoration uses a separate grid so a change in scenery cannot
   turn a route, move the grass or change the player's current target. */
(function habitats(scope){
  "use strict";
  const WALL=1,BED=2,REEF=3,WINDOW=4,RUG=5,TABLE=6,SOFA=7,CHAIR=8,BACKDROP=9;

  // Separate panes, tables and rugs. Four-neighbour connectivity deliberately
  // does not join two objects touching at a single corner.
  function clusters(details,w,h){
    const used=new Uint8Array(w*h),groups=[];
    for(let i=0;i<details.length;i++){
      const tag=details[i];
      if(used[i]||tag<WINDOW||tag>BACKDROP)continue;
      let left=w,right=0,top=h,bottom=0;
      const cells=[i];
      used[i]=1;
      const visit=k=>{
        if(!used[k]&&details[k]===tag){used[k]=1;cells.push(k);}
      };
      for(let j=0;j<cells.length;j++){
        const k=cells[j],x=k%w,y=Math.floor(k/w);
        left=Math.min(left,x);right=Math.max(right,x+1);
        top=Math.min(top,y);bottom=Math.max(bottom,y+1);
        if(x>0)visit(k-1);if(x+1<w)visit(k+1);
        if(y>0)visit(k-w);if(y+1<h)visit(k+w);
      }
      const cols=right-left,rows=bottom-top;
      if(cols<4||rows<4||cells.length<Math.max(20,w*h*.007))continue;
      groups.push({tag,left,right,top,bottom,cells});
    }
    return groups.sort((a,b)=>b.cells.length-a.cells.length);
  }

  // Fit a single cave in a solid tabletop. Search the grid in display space
  // (not the model's square input). Count cells in constant time with a summed
  // area table, and demand a solid centre so that a pair of legs cannot pass.
  function opening(box,w,h,width,height){
    const stride=w+1,prefix=new Uint16Array((w+1)*(h+1));
    for(const i of box.cells)prefix[(Math.floor(i/w)+1)*stride+i%w+1]=1;
    for(let y=1;y<=h;y++)for(let x=1;x<=w;x++){
      const i=y*stride+x;
      prefix[i]+=prefix[i-1]+prefix[i-stride]-prefix[i-stride-1];
    }
    const density=(l,t,r,b)=>(prefix[b*stride+r]+prefix[t*stride+l]-
      prefix[t*stride+r]-prefix[b*stride+l])/((r-l)*(b-t));
    const dx=width/w,dy=height/h;
    const min=Math.max(32,Math.min(width,height)*.074);
    const largest=Math.min(box.bottom-box.top,Math.floor(.30*Math.min(width,height)/dy));
    for(let rows=largest;rows>=3&&rows*dy>=min;rows--){
      const cols=Math.round(rows*dy*1.72/dx);
      if(cols<5||cols>box.right-box.left)continue;
      const sx=Math.max(1,Math.floor(cols*.23)),sy=Math.max(1,Math.floor(rows*.23));
      let best=0,rect=null;
      for(let y=box.top;y<=box.bottom-rows;y++)for(let x=box.left;x<=box.right-cols;x++){
        const a=density(x,y,x+cols,y+rows);
        if(a<.68||a<=best)continue;
        if(density(x+sx,y+sy,x+cols-sx,y+rows-sy)<.92)continue;
        best=a;
        rect={x:x/w,y:y/h,w:cols/w,h:rows/h};
      }
      if(rect)return rect;
    }
    return null;
  }

  function build(frame,rect){
    const {w,h,mask,details,visible}=frame;
    const surface=mask.slice(),lights=[],seats=new Set();
    let cave=null,meadow=false;
    const zones=details?.length===mask.length?clusters(details,w,h):[];
    for(const zone of zones){
      const {tag,left,right,top,bottom,cells}=zone;
      if(tag===WINDOW){
        if(lights.length>=3||cells.length<(bottom-top)*(right-left)*.34)continue;
        // Anchor the shaft near the lit upper part, centred on an actual pane.
        const x=(left+right)*.5,y=top+(bottom-top)*.34;
        let dist=Infinity,index=0;
        for(const i of cells){
          const d=(i%w+.5-x)**2+(Math.floor(i/w)+.5-y)**2;
          if(d<dist){index=i;dist=d;}
          if(!mask[i])surface[i]=WINDOW;
        }
        lights.push({x:(index%w+.5)/w,y:(Math.floor(index/w)+.5)/h,
          w:(right-left)/w,h:(bottom-top)/h});
      }else if(tag===BACKDROP&&top<h*.46&&cells.length>w*h*.024){
        for(const i of cells)if(!mask[i])surface[i]=BACKDROP;
      }else if(tag===RUG&&visible.includes(BED)&&bottom>h*.55){
        for(const i of cells)if(mask[i]===BED)surface[i]=RUG;
        meadow=true;
      }else if(tag===TABLE&&!cave&&visible.includes(REEF)){
        cave=opening(zone,w,h,rect.width,rect.height);
        if(cave)for(const i of cells)if(mask[i]===REEF)surface[i]=TABLE;
      }else if((tag===SOFA||tag===CHAIR)&&visible.includes(REEF)){
        seats.add(tag);
      }
    }
    const types=visible.filter(tag=>surface.includes(tag));
    if(surface.includes(BACKDROP))types.push(BACKDROP);
    if(lights.length)types.push(WINDOW);
    if(meadow)types.push(RUG);
    if(cave)types.push(TABLE);
    return {surface,types,lights,cave,meadow,seats:[...seats]};
  }
  const api={build,WALL,BED,REEF,WINDOW,RUG,TABLE,SOFA,CHAIR,BACKDROP};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else scope.SeaHabitats=api;
})(globalThis);
