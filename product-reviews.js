"use strict";
const {safeHttpsUrl}=require("./product-source-normalizer");
function clean(value,max){return typeof value==="string"?value.replace(/[\\u0000-\\u001f\\u007f]/g," ").trim().slice(0,max):"";}
function normalizeAttributedReviews(value,source={}){
 if(!Array.isArray(value))return [];
 return value.slice(0,20).flatMap(item=>{
  if(!item||typeof item!=="object"||Array.isArray(item))return [];
  const platform=clean(item.platform,60),url=safeHttpsUrl(item.url),publishedAt=clean(item.publishedAt,40),time=publishedAt?Date.parse(publishedAt):NaN;
  const rating=item.rating===undefined||item.rating===null||item.rating===""?NaN:Number(item.rating);
  const reviewCount=item.reviewCount===undefined||item.reviewCount===null||item.reviewCount===""?NaN:Number(item.reviewCount);
  const summary=clean(item.summary,700);
  return [{...(platform?{platform}:{}),...(url?{url}:{}),...(Number.isFinite(time)?{publishedAt:new Date(time).toISOString()}:{}),...(Number.isFinite(rating)&&rating>=0&&rating<=5?{rating}:{}),...(Number.isSafeInteger(reviewCount)&&reviewCount>=0?{reviewCount}:{}),...(summary?{summary}:{}),verification:url&&source.authorized===true&&item.verified===true?"source-evidenced":"unverified",verified:Boolean(url&&source.authorized===true&&item.verified===true)}];
 });
}
module.exports={normalizeAttributedReviews};
