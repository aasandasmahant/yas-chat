"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createServer}=require("../server");

async function setup(run){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"yas-chat-step8-"));
 const pub=path.join(dir,"public");fs.cpSync(path.join(__dirname,"..","public"),pub,{recursive:true});
 const data=path.join(dir,"products.json");fs.writeFileSync(data,JSON.stringify({version:1,products:[]}));
 const options={dataFile:data,publicDir:pub,authStoreFile:path.join(dir,"private","auth.json"),savedProductsStoreFile:path.join(dir,"private","saved.json"),chatStoreFile:path.join(dir,"private","chat.json"),preferencesStoreFile:path.join(dir,"private","preferences.json")};
 const server=createServer(options);await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+server.address().port;
 try{await run(base,options)}finally{await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true})}
}
async function account(base,email){
 const r=await fetch(base+"/api/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password:"StrongPassphrase123!"})});
 assert.equal(r.status,201);return {cookie:r.headers.get("set-cookie").split(";")[0],...(await r.json())};
}
async function call(base,user,method="GET",body){
 const response=await fetch(base+"/api/preferences",{method,headers:{...(user?{cookie:user.cookie}:{}),...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {response,body:await response.json()};
}
test("preferences are private and require an authenticated account",async()=>{
 await setup(async base=>{
  let result=await call(base,null);assert.equal(result.response.status,401);
  const a=await account(base,"prefs-a@example.com");
  result=await call(base,a);assert.equal(result.response.status,200);assert.deepEqual(result.body.preferences,{language:"en",theme:"system",compactMode:false});
  assert.ok(result.body.supportedLanguages.includes("hi"));
 });
});
test("preferences update validates language, theme and compact mode with CSRF",async()=>{
 await setup(async base=>{
  const a=await account(base,"prefs-b@example.com");
  let result=await call(base,a,"PUT",{language:"hi",theme:"light",compactMode:true});
  assert.equal(result.response.status,403);
  result=await call(base,a,"PUT",{language:"hi",theme:"light",compactMode:true,csrfToken:a.csrfToken});
  assert.equal(result.response.status,200);assert.deepEqual(result.body.preferences,{language:"hi",theme:"light",compactMode:true});
  result=await call(base,a,"PUT",{language:"xx",csrfToken:a.csrfToken});assert.equal(result.response.status,400);assert.equal(result.body.code,"UNSUPPORTED_LANGUAGE");
  result=await call(base,a,"PUT",{theme:"neon",csrfToken:a.csrfToken});assert.equal(result.response.status,400);assert.equal(result.body.code,"INVALID_THEME");
  result=await call(base,a,"PUT",{compactMode:"yes",csrfToken:a.csrfToken});assert.equal(result.response.status,400);assert.equal(result.body.code,"INVALID_COMPACT_MODE");
  result=await call(base,a,"PUT",{language:"fr",unexpected:"value",csrfToken:a.csrfToken});assert.equal(result.response.status,400);
 });
});
test("preferences persist for one account and never leak to another account",async()=>{
 await setup(async base=>{
  const a=await account(base,"prefs-c@example.com"),b=await account(base,"prefs-d@example.com");
  await call(base,a,"PUT",{language:"bn",theme:"dark",csrfToken:a.csrfToken});
  let result=await call(base,a);assert.equal(result.body.preferences.language,"bn");assert.equal(result.body.preferences.theme,"dark");
  result=await call(base,b);assert.deepEqual(result.body.preferences,{language:"en",theme:"system",compactMode:false});
 });
});
test("preferences API rejects unsupported methods and malformed bodies",async()=>{
 await setup(async base=>{
  const a=await account(base,"prefs-e@example.com");
  let response=await fetch(base+"/api/preferences",{method:"POST",headers:{cookie:a.cookie}});assert.equal(response.status,405);
  response=await fetch(base+"/api/preferences",{method:"PUT",headers:{cookie:a.cookie,"content-type":"application/json"},body:"{bad json"});assert.equal(response.status,400);
 });
});
