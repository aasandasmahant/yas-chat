"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {normalizeIdentity}=require("../product-identity");
test("normalizes supplied maker, brand, marketplace and seller without inventing verification",()=>{
 const value=normalizeIdentity({brand:"Acme",manufacturer:{name:"Acme Ltd",website:"https://acme.example.org"},marketplace:{name:"Shop",website:"https://shop.example.org"},seller:{name:"Seller One"}},{authorized:true});
 assert.equal(value.brand.identityStatus,"source-supplied");
 assert.equal(value.manufacturer.identityStatus,"source-supplied");
 assert.equal(value.marketplace.name,"Shop");
 assert.equal(value.seller.name,"Seller One");
});
test("identity is source-evidenced only with authorised source, explicit evidence flag and safe URL",()=>{
 const verified=normalizeIdentity({seller:{name:"Seller",verified:true,evidenceUrl:"https://shop.co.uk/seller/1"}},{authorized:true});
 assert.equal(verified.seller.identityStatus,"source-evidenced");
 const unsafe=normalizeIdentity({seller:{name:"Seller",verified:true,evidenceUrl:"javascript:alert(1)"}},{authorized:true});
 assert.equal(unsafe.seller.identityStatus,"source-supplied");
 const unauthorized=normalizeIdentity({seller:{name:"Seller",verified:true,evidenceUrl:"https://shop.co.uk/seller/1"}},{authorized:false});
 assert.equal(unauthorized.seller.identityStatus,"source-supplied");
});
