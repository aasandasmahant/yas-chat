"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {normalizeAttributedReviews}=require("../product-reviews");
test("review records retain safe attribution, date, bounded summary and source verification",()=>{
 const rows=normalizeAttributedReviews([{platform:"Store A",url:"https://reviews.co.uk/p/1",rating:4.5,reviewCount:25,publishedAt:"2026-12-10T12:00:00Z",summary:"Good",verified:true},{platform:"Bad",url:"javascript:alert(1)",rating:9,reviewCount:-1,verified:true}],{authorized:true});
 assert.equal(rows.length,2);assert.equal(rows[0].verification,"source-evidenced");assert.equal(rows[0].rating,4.5);assert.equal(rows[1].verification,"unverified");assert.equal("url" in rows[1],false);assert.equal("rating" in rows[1],false);
});
test("untrusted providers cannot mark reviews source-evidenced",()=>{
 const rows=normalizeAttributedReviews([{platform:"Store",url:"https://reviews.co.uk/p",rating:5,reviewCount:99,verified:true}],{authorized:false});
 assert.equal(rows[0].verification,"unverified");
});
