/* Isolated one-shot scene parsing. No camera handle or frame ever reaches a network call. */
"use strict";
const SIDE=512;
const resources=[
  ["room-q8.onnx",6857204,"e7e4b9275f0eae7a2a7d4163fb5dd39e7f2b5f6c78901ae3fed0e0a94132806f"],
  ["ort-wasm-simd-threaded.wasm",11210254,"71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4"]
];
const total=resources.reduce((n,r)=>n+r[1],0);
let loaded=0,reported=-1,session,started=false,busy=false;
let lastPulse=0;
function progress(n){
  loaded+=n;
  const percent=Math.min(100,Math.floor(loaded*100/total));
  if(reported!==percent||performance.now()-lastPulse>8000){
    lastPulse=performance.now();reported=percent;postMessage({type:"loading",percent});
  }
}
// Only versioned distribution assets are cached, never frame buffers or output masks.
// Several short transfers allow interrupted first downloads to resume on slow links.
const localStore=(async()=>{
  try{return await self.caches?.open("bul-sonar-assets-v1");}catch{return null;}
})();
const options={mode:"same-origin",redirect:"error",cache:"force-cache",credentials:"omit"};
async function read(response,size){
  if(!response.ok)throw Error("resource");
  if(!response.body?.getReader){
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==size)throw Error("incomplete");
    progress(bytes.length);
    return bytes;
  }
  const bytes=new Uint8Array(size);
  const reader=response.body.getReader();
  let offset=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    bytes.set(value,offset);offset+=value.byteLength;progress(value.byteLength);
  }
  if(offset!==size)throw Error("incomplete");
  return bytes;
}
async function stored(store,key,size){
  if(!store)return null;
  try{
    const hit=await store.match(key);
    if(!hit)return null;
    const bytes=new Uint8Array(await hit.arrayBuffer());
    if(bytes.length!==size)return null;
    progress(size);
    return bytes;
  }catch{return null;}
}
async function modelParts(url,size,sha){
  const count=10,step=Math.ceil(size/count);
  const store=await localStore;
  const out=new Uint8Array(size);
  let next=1;
  async function part(index){
    const start=index*step,end=Math.min(start+step,size)-1,len=end-start+1;
    const key=url.href+"?part="+index+"&version="+sha.slice(0,16);
    const cached=await stored(store,key,len);
    if(cached){out.set(cached,start);return false;}
    const response=await fetch(url,{...options,headers:{Range:"bytes="+start+"-"+end}});
    if(response.status===200){
      // A simple web server can ignore Range. Use its one complete response.
      if(index===0)return read(response,size);
      await response.body?.cancel();
      throw Error("range");
    }
    if(response.status!==206||response.headers.get("content-range")!=="bytes "+start+"-"+end+"/"+size)throw Error("range");
    const bytes=await read(response,len);
    out.set(bytes,start);
    if(store)await store.put(key,new Response(bytes)).catch(()=>{});
    return false;
  }
  const full=await part(0);
  if(full)return {bytes:full};
  async function lane(){
    while(next<count)await part(next++);
  }
  const results=await Promise.allSettled([lane(),lane(),lane(),lane()]);
  if(results.some(s=>s.status==="rejected"))throw Error("range");
  return {bytes:out,chunked:true};
}
async function download([file,size,sha]){
  const url=new URL(file,location.href);
  const isModel=file.endsWith(".onnx");
  const store=await localStore;
  const key=url.href+"?version="+sha.slice(0,16);
  let bytes=await stored(store,key,size),chunked=false;
  const reused=!!bytes;
  if(!bytes&&isModel){
    try{({bytes,chunked}=await modelParts(url,size,sha));}
    catch{/* Fall back to the full file on servers without consistent range support. */}
  }
  if(!bytes)bytes=await read(await fetch(url,options),size);
  if(self.crypto?.subtle){
    const hash=new Uint8Array(await self.crypto.subtle.digest("SHA-256",bytes));
    if(Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")!==sha){
      await self.caches?.delete("bul-sonar-assets-v1").catch(()=>{});
      throw Error("integrity");
    }
  }
  // Save full downloads only. A model fetched in ranges is already cached in parts.
  if(store&&!reused&&!chunked)await store.put(key,new Response(bytes)).catch(()=>{});
  return bytes;
}
async function load(){
  importScripts("ort.wasm.min.js");
  ort.env.wasm.numThreads=1;
  ort.env.wasm.proxy=false;
  ort.env.wasm.wasmPaths=new URL("./",location.href).href;
  const [model,wasm]=await Promise.all(resources.map(download));
  ort.env.wasm.wasmBinary=wasm;
  session=await ort.InferenceSession.create(model,{executionProviders:["wasm"],graphOptimizationLevel:"all"});
  ort.env.wasm.wasmBinary=undefined;
  postMessage({type:"ready",side:SIDE});
}
// Keep the original route mask independent of the optional decorations.
// Only the following room categories leave the worker. No raw image,
// unselected class, person label or tensor is sent to the game.
const group=new Uint8Array(150);
group[0]=1; // wall
for(const i of [3,28])group[i]=2; // floor, rug
for(const i of [7,10,15,19,23,24,30,31,33,35,39,44,45,55,56,57,62,64,69,70,73,75,97,99,110,117,131])group[i]=3;
// ADE20K zero-based labels. The small second grid reuses the same argmax.
const feature=new Uint8Array(150);
feature[8]=4; // windowpane
feature[28]=5; // rug
for(const i of [15,33,64])feature[i]=6; // table, desk, coffee table
feature[23]=7; // sofa
feature[30]=8; // armchair
feature[5]=feature[18]=9; // ceiling or curtain, soft continuation of water
function reduce(logits){
  const [,classes,h,w]=logits.dims,n=h*w,src=logits.data;
  if(classes!==150||!n||n>65536)throw Error("shape");
  const max=new Float32Array(n).fill(-Infinity),second=new Float32Array(n).fill(-Infinity);
  const mask=new Uint8Array(n),details=new Uint8Array(n);
  for(let id=0;id<classes;id++){
    const offset=id*n;
    for(let i=0;i<n;i++){
      const v=src[offset+i];
      if(v>max[i]){second[i]=max[i];max[i]=v;mask[i]=group[id];details[i]=feature[id];}
      else if(v>second[i])second[i]=v;
    }
  }
  // Suppress close logit ties, then reject isolated one-cell speckles.
  for(let i=0;i<n;i++)if(max[i]-second[i]<.18)mask[i]=details[i]=0;
  const clean=mask.slice();
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,v=mask[i];
    if(v&&mask[i-1]!==v&&mask[i+1]!==v&&mask[i+w]!==v&&mask[i-w]!==v)clean[i]=0;
  }
  // Windows and the water backdrop are decorative and never enter the
  // floor/furniture mask used to place the playable route.
  for(let i=0;i<n;i++)if(details[i]!==4&&details[i]!==9&&!clean[i])details[i]=0;
  return {mask:clean.buffer,details:details.buffer,w,h};
}
async function infer({pixels,id}){
  const start=performance.now(),n=SIDE*SIDE;
  const rgba=new Uint8ClampedArray(pixels);
  if(rgba.length!==4*n)throw Error("pixels");
  const rgb=new Float32Array(3*n);
  for(let i=0;i<n;i++){
    rgb[i]=(rgba[4*i]/255-.485)/.229;
    rgb[i+n]=(rgba[4*i+1]/255-.456)/.224;
    rgb[i+2*n]=(rgba[4*i+2]/255-.406)/.225;
  }
  rgba.fill(0);
  const tensor=new ort.Tensor("float32",rgb,[1,3,SIDE,SIDE]);
  let output;
  try{
    output=(await session.run({[session.inputNames[0]]:tensor}))[session.outputNames[0]];
    const map=reduce(output);
    postMessage({type:"result",id,...map,ms:Math.round(performance.now()-start)},[map.mask,map.details]);
  }finally{rgb.fill(0);tensor.dispose();output?.dispose();}
}
onmessage=async({data})=>{
  try{
    if(data.type==="load"&&!started){
      started=true;
      await load();
    }else if(data.type==="frame"&&session&&!busy){
      busy=true;
      try{await infer(data);}finally{busy=false;}
    }
  }catch(e){postMessage({type:"error",stage:session?"inference":"load",code:e.name||"Error"});}
};
