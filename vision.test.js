const test=require("node:test"),assert=require("node:assert");const {validateImageDataUrl:v,createVisionHandler}=require("./vision.js");
const png="data:image/png;base64,"+Buffer.from([0x89,0x50,0x4e,0x47,0,0,0,0,0,0,0,0,0,0,0,0]).toString("base64");
test("accepts real png",()=>assert.ok(v(png).ok));
test("rejects fake png",()=>assert.equal(v("data:image/png;base64,"+Buffer.from("hello world, not an image").toString("base64")).ok,false));
test("rejects svg and non-strings",()=>{assert.equal(v("data:image/svg+xml;base64,AAAA").ok,false);assert.equal(v(5).ok,false);});
test("rejects too large",()=>assert.equal(v("data:image/png;base64,"+"A".repeat(3600000)).ok,false));
function call(body,key,fetchImpl){const old=global.fetch;global.fetch=fetchImpl;const h=createVisionHandler({groqKey:key,model:"m",log:{error(){}}}).handler;let out;const res={status(c){out={c};return res},json(j){out={...out,j};return res}};return h({body},res).then(()=>{global.fetch=old;return out});}
test("no key -> 503",async()=>assert.equal((await call({image:png},null)).c,503));
test("good answer",async()=>{const o=await call({image:png,question:"x"},"k",async()=>({ok:true,json:async()=>({choices:[{message:{content:"<think>hm</think>A cat"}}]})}));assert.equal(o.j.answer,"A cat");});
test("bad model -> clear error",async()=>{const o=await call({image:png},"k",async()=>({ok:false,status:404,text:async()=>"x"}));assert.match(o.j.error,/GROQ_VISION_MODEL/);});