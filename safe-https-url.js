"use strict";
const net=require("node:net");
function safeHttpsUrl(value){
 if(typeof value!=="string"||value.length>2048)return undefined;
 try{
  const parsed=new URL(value),hostname=parsed.hostname.toLowerCase().replace(/\.$/,"");
  if(parsed.protocol!=="https:"||parsed.username||parsed.password)return undefined;
  if(!hostname||net.isIP(hostname))return undefined;
  if(hostname==="localhost"||hostname.endsWith(".localhost")||hostname.endsWith(".local")||hostname.endsWith(".internal")||hostname.endsWith(".test")||hostname.endsWith(".invalid")||hostname==="example"||hostname.endsWith(".example")||["example.com","example.net","example.org"].some(domain=>hostname===domain||hostname.endsWith("."+domain)))return undefined;
  return parsed.toString();
 }catch{return undefined;}
}
module.exports={safeHttpsUrl};
