"use strict";
const { safeHttpsUrl } = require("./product-source-normalizer");
function clean(value,max=120){return typeof value==="string"?value.replace(/[\\u0000-\\u001f\\u007f]/g," ").trim().slice(0,max):"";}
function normalizeIdentity(input={},source={}){
 const fields=["brand","manufacturer","marketplace","seller"];
 const result={};
 for(const field of fields){
  const raw=input[field];
  const value=typeof raw==="string"?{name:raw}:raw;
  if(!value||typeof value!=="object"||Array.isArray(value))continue;
  const name=clean(value.name||value.displayName,120);
  if(!name)continue;
  const evidenceUrl=safeHttpsUrl(value.evidenceUrl||value.url);
  const independentlyVerified=value.verified===true&&Boolean(evidenceUrl)&&source.authorized===true;
  result[field]={name,...(clean(value.id,100)?{id:clean(value.id,100)}:{}),...(safeHttpsUrl(value.website)?{website:safeHttpsUrl(value.website)}:{}),identityStatus:independentlyVerified?"source-evidenced":"source-supplied",...(evidenceUrl?{evidenceUrl}:{}),...(clean(value.evidenceNote,240)?{evidenceNote:clean(value.evidenceNote,240)}:{})};
 }
 return result;
}
module.exports={normalizeIdentity};
