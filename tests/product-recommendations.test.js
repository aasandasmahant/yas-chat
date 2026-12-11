"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {evaluateRecommendation}=require("../product-recommendations");
test("does not recommend with sparse or unverified reviews",()=>{
 assert.equal(evaluateRecommendation({reviewSources:[{platform:"A",url:"https://a.co.uk",rating:5,reviewCount:100,verification:"unverified"}]}).status,"insufficient-evidence");
});
test("requires two distinct attributed sources and at least twenty reviews",()=>{
 const low=evaluateRecommendation({reviewSources:[{platform:"A",url:"https://a.co.uk",rating:5,reviewCount:19,verification:"source-evidenced"}]});
 assert.equal(low.status,"insufficient-evidence");
 const high=evaluateRecommendation({reviewSources:[{platform:"A",url:"https://a.co.uk",rating:4.5,reviewCount:15,verification:"source-evidenced"},{platform:"B",url:"https://b.co.uk",rating:4,reviewCount:10,verification:"source-evidenced"}]});
 assert.equal(high.status,"positive-evidence");assert.equal(high.score,4.3);assert.equal(high.reviewCount,25);
});
test("labels low ratings as negative evidence, not a guaranteed buying instruction",()=>{
 const result=evaluateRecommendation({reviewSources:[{platform:"A",url:"https://a.co.uk",rating:2,reviewCount:20,verification:"source-evidenced"},{platform:"B",url:"https://b.co.uk",rating:2.5,reviewCount:10,verification:"source-evidenced"}]});
 assert.equal(result.status,"negative-evidence");assert.match(result.reason,/not a guarantee/);
});
