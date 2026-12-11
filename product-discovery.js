"use strict";
const { normalizeAuthorizedProduct, safeHttpsUrl } = require("./product-source-normalizer");
const MAX_LIMIT = 50, MAX_QUERY_LENGTH = 100, MAX_OFFSET = 1000000;
function cleanQuery(value, max) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }

function searchCatalogue(products, params = {}) {
  const rawQ=typeof params.q==="string"?params.q.trim():"";
  const rawCategory=typeof params.category==="string"?params.category.trim():"";
  const rawSource=typeof params.source==="string"?params.source.trim():"";
  const q=cleanQuery(rawQ,MAX_QUERY_LENGTH).toLocaleLowerCase();
  const category=cleanQuery(rawCategory,60).toLocaleLowerCase();
  const source=cleanQuery(rawSource,64).toLocaleLowerCase();
  const currency=cleanQuery(params.currency,3).toUpperCase();
  const minPrice=params.minPrice===undefined||params.minPrice===""?null:Number(params.minPrice);
  const maxPrice=params.maxPrice===undefined||params.maxPrice===""?null:Number(params.maxPrice);
  const limit=params.limit===undefined?20:Number(params.limit), offset=params.offset===undefined?0:Number(params.offset);
  const sort=params.sort||"relevance";
  let validCurrency = true;
  if(currency){try{validCurrency=new Intl.NumberFormat("en",{style:"currency",currency}).resolvedOptions().currency===currency;}catch{validCurrency=false;}}
  if(rawQ.length>MAX_QUERY_LENGTH||rawCategory.length>60||rawSource.length>64||!validCurrency||
    (currency&&!/^[A-Z]{3}$/.test(currency))||(minPrice!==null&&(!Number.isFinite(minPrice)||minPrice<0))||
    (maxPrice!==null&&(!Number.isFinite(maxPrice)||maxPrice<0))||(minPrice!==null&&maxPrice!==null&&minPrice>maxPrice)||
    !Number.isInteger(limit)||limit<1||limit>MAX_LIMIT||!Number.isInteger(offset)||offset<0||offset>MAX_OFFSET||
    !["relevance","price_asc","price_desc","newest"].includes(sort)) return {error:"INVALID_DISCOVERY_QUERY"};
  let filtered=(Array.isArray(products)?products:[]).filter(product=>{
    if(!product||typeof product!=="object")return false;
    const text=[product.title,product.brand,product.category,product.description].filter(v=>typeof v==="string").join(" ").toLocaleLowerCase();
    const price=Number(product.price);
    return (!q||text.includes(q))&&(!category||String(product.category||"").toLocaleLowerCase()===category)&&
      (!source||String(product.source||"").toLocaleLowerCase()===source)&&(!currency||String(product.currency||"").toUpperCase()===currency)&&
      (minPrice===null||(Number.isFinite(price)&&price>=minPrice))&&(maxPrice===null||(Number.isFinite(price)&&price<=maxPrice));
  });
  if(sort==="price_asc")filtered.sort((a,b)=>Number(a.price)-Number(b.price)||String(a.id).localeCompare(String(b.id)));
  if(sort==="price_desc")filtered.sort((a,b)=>Number(b.price)-Number(a.price)||String(a.id).localeCompare(String(b.id)));
  if(sort==="newest")filtered.sort((a,b)=>Date.parse(b.updatedAt||b.sourceUpdatedAt||0)-Date.parse(a.updatedAt||a.sourceUpdatedAt||0)||String(a.id).localeCompare(String(b.id)));
  const page=filtered.slice(offset,offset+limit);
  return {products:page,pagination:{limit,offset,total:filtered.length,hasMore:offset+page.length<filtered.length,nextOffset:offset+page.length<filtered.length?offset+page.length:null}};
}

/** Only trusted server code may inject adapters; no HTTP input can provide adapter code or secrets. */
function createProviderRegistry(options={}) {
  const providers=Array.isArray(options.providers)?options.providers:[];
  const timeoutMs=Math.min(10000,Math.max(250,Number(options.timeoutMs)||4000));
  const cacheTtlMs=Math.min(120000,Math.max(0,Number(options.cacheTtlMs)??30000));
  const now=options.now||Date.now,cache=new Map();
  const enabled=providers.filter(p=>p&&p.authorized===true&&/^[a-zA-Z0-9._-]{1,64}$/.test(String(p.id||""))&&
    typeof p.name==="string"&&p.name.trim()&&safeHttpsUrl(p.url)&&typeof p.fetchProducts==="function");
  function list(){return enabled.map(p=>({id:String(p.id),name:String(p.name).trim().slice(0,100),website:safeHttpsUrl(p.url),status:"enabled"}));}
  async function discover(query={}) {
    const output=[];
    for(const provider of enabled){
      const key=provider.id+":"+JSON.stringify({q:cleanQuery(query.q,MAX_QUERY_LENGTH),category:cleanQuery(query.category,60)});
      const cached=cache.get(key);
      if(cached&&cached.expiresAt>now()){output.push(...cached.products);continue;}
      const controller=new AbortController();let timer;
      try{
        const task=Promise.resolve(provider.fetchProducts({query:cleanQuery(query.q,MAX_QUERY_LENGTH),category:cleanQuery(query.category,60),limit:MAX_LIMIT,signal:controller.signal}));
        const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error("PROVIDER_TIMEOUT"));},timeoutMs);});
        const records=await Promise.race([task,timeout]);
        const normalized=(Array.isArray(records)?records:[]).slice(0,MAX_LIMIT).map(record=>normalizeAuthorizedProduct(record,provider)).filter(Boolean);
        const unique=[...new Map(normalized.map(p=>[p.id,p])).values()];
        if(cacheTtlMs>0){cache.delete(key);cache.set(key,{products:unique,expiresAt:now()+cacheTtlMs});while(cache.size>100)cache.delete(cache.keys().next().value);}
        output.push(...unique);
      }catch{/* Provider failure must not interrupt stored catalogue discovery. */}
      finally{if(timer)clearTimeout(timer);}
    }
    return [...new Map(output.map(p=>[p.id,p])).values()];
  }
  return {list,discover};
}
module.exports={searchCatalogue,createProviderRegistry,MAX_LIMIT,MAX_OFFSET};
