"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {createServer}=require("../server");

async function setup(run){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"yas-chat-step7-"));
 const pub=path.join(dir,"public");fs.cpSync(path.join(__dirname,"..","public"),pub,{recursive:true});
 const data=path.join(dir,"products.json");fs.writeFileSync(data,JSON.stringify({version:1,products:[]}));
 const server=createServer({dataFile:data,publicDir:pub,authStoreFile:path.join(dir,"private","auth.json"),savedProductsStoreFile:path.join(dir,"private","saved.json"),chatStoreFile:path.join(dir,"private","chat.json")});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+server.address().port;
 try{await run(base)}finally{await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true})}
}
async function account(base,email){
 const r=await fetch(base+"/api/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password:"StrongPassphrase123!"})});
 assert.equal(r.status,201);const cookie=r.headers.get("set-cookie").split(";")[0];const body=await r.json();
 return {email,cookie,csrf:body.csrfToken,user:body.user};
}
async function request(base,path,user,method="GET",body){
 const response=await fetch(base+path,{method,headers:{...(user?{cookie:user.cookie}:{}),...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {response,body:await response.json()};
}
test("chat requires authentication and never exposes another user's inbox",async()=>{
 await setup(async base=>{
  const a=await account(base,"alice@example.com"),b=await account(base,"bob@example.com");
  let r=await request(base,"/api/chat/conversations",null);assert.equal(r.response.status,401);
  r=await request(base,"/api/chat/conversations",a,"POST",{recipientEmail:b.email,csrfToken:a.csrf});assert.equal(r.response.status,201);
  const id=r.body.conversation.id;
  let sent=await request(base,"/api/chat/conversations/"+id+"/messages",a,"POST",{text:"Hello Bob",csrfToken:a.csrf});assert.equal(sent.response.status,201);assert.equal(sent.body.message.senderId,a.user.id);
  let own=await request(base,"/api/chat/conversations",b);assert.equal(own.response.status,200);assert.equal(own.body.conversations[0].unreadCount,1);
  let denied=await request(base,"/api/chat/conversations/"+id+"/messages",null);assert.equal(denied.response.status,401);
  denied=await request(base,"/api/chat/conversations/"+id+"/messages",{cookie:"yas_session=invalid"});assert.equal(denied.response.status,401);
  const outsider=await account(base,"eve@example.com");
  denied=await request(base,"/api/chat/conversations/"+id+"/messages",outsider);assert.equal(denied.response.status,404);assert.equal(denied.body.code,"CONVERSATION_NOT_FOUND");
 });
});
test("chat writes require CSRF and reject invalid or oversized message content",async()=>{
 await setup(async base=>{
  const a=await account(base,"one@example.com"),b=await account(base,"two@example.com");
  const created=await request(base,"/api/chat/conversations",a,"POST",{recipientEmail:b.email,csrfToken:a.csrf});
  const id=created.body.conversation.id;
  let r=await request(base,"/api/chat/conversations/"+id+"/messages",a,"POST",{text:"Hi"});assert.equal(r.response.status,403);
  r=await request(base,"/api/chat/conversations/"+id+"/messages",a,"POST",{text:"   ",csrfToken:a.csrf});assert.equal(r.response.status,400);
  r=await request(base,"/api/chat/conversations/"+id+"/messages",a,"POST",{text:"x".repeat(4001),csrfToken:a.csrf});assert.equal(r.response.status,400);
  r=await request(base,"/api/chat/conversations",a,"POST",{recipientEmail:a.email,csrfToken:a.csrf});assert.equal(r.response.status,400);
 });
});
test("chat supports idempotent conversation creation, read receipts and persistence",async()=>{
 await setup(async base=>{
  const a=await account(base,"first@example.com"),b=await account(base,"second@example.com");
  const one=await request(base,"/api/chat/conversations",a,"POST",{recipientEmail:b.email,csrfToken:a.csrf});
  const two=await request(base,"/api/chat/conversations",a,"POST",{recipientEmail:b.email,csrfToken:a.csrf});
  assert.equal(two.response.status,200);assert.equal(two.body.conversation.id,one.body.conversation.id);assert.equal(two.body.duplicate,true);
  const id=one.body.conversation.id;
  await request(base,"/api/chat/conversations/"+id+"/messages",a,"POST",{text:"Persistent message",csrfToken:a.csrf});
  let inbox=await request(base,"/api/chat/conversations",b);assert.equal(inbox.body.conversations[0].unreadCount,1);
  const read=await request(base,"/api/chat/conversations/"+id+"/read",b,"POST",{csrfToken:b.csrf});assert.equal(read.response.status,200);
  inbox=await request(base,"/api/chat/conversations",b);assert.equal(inbox.body.conversations[0].unreadCount,0);
  const messages=await request(base,"/api/chat/conversations/"+id+"/messages",b);assert.equal(messages.body.messages[0].text,"Persistent message");
 });
});
test("chat rejects malformed message pagination and unknown recipients",async()=>{
 await setup(async base=>{
  const a=await account(base,"a@example.com");
  let r=await request(base,"/api/chat/conversations",a,"POST",{recipientEmail:"missing@example.com",csrfToken:a.csrf});assert.equal(r.response.status,404);
  r=await request(base,"/api/chat/conversations/not-a-valid-id/messages?limit=101",a);assert.equal(r.response.status,400);
 });
});
