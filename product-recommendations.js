"use strict";
function evaluateRecommendation(product={}){
 const sources=Array.isArray(product.reviewSources)?product.reviewSources:[];
 const eligible=sources.filter(s=>s&&s.verification==="source-evidenced"&&typeof s.url==="string"&&Number.isFinite(s.rating)&&s.rating>=0&&s.rating<=5&&Number.isSafeInteger(s.reviewCount)&&s.reviewCount>0);
 const platforms=new Set(eligible.map(s=>String(s.platform||"").toLowerCase()).filter(Boolean));
 const totalReviews=eligible.reduce((sum,s)=>sum+Math.min(s.reviewCount,100000),0);
 if(platforms.size<2||totalReviews<20)return {status:"insufficient-evidence",label:"Insufficient evidence",score:null,verifiedSources:eligible.length,reviewCount:totalReviews,reason:"At least two attributed review platforms and 20 source-evidenced reviews are required."};
 const weighted=eligible.reduce((sum,s)=>sum+s.rating*Math.min(s.reviewCount,100000),0)/totalReviews;
 const score=Math.round(weighted*100)/100;
 const status=score>=4?"positive-evidence":score<=2.5?"negative-evidence":"mixed-evidence";
 return {status,label:status==="positive-evidence"?"Positive review evidence":status==="negative-evidence"?"Negative review evidence":"Mixed review evidence",score,verifiedSources:eligible.length,reviewCount:totalReviews,reason:"Weighted only from source-evidenced review summaries; this is not a guarantee of product quality."};
}
module.exports={evaluateRecommendation};
