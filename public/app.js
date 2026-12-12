(function(){
"use strict";
const categories=["All","Trending","Electronics","Fashion","Home","Beauty","Sports","Remix","More"];
let products=[];
let adCampaigns=[];
let adsLoaded=false;
let catalogLoading=true;
let catalogError=false;
let activeCategory="All",activePriceBand="all",query="",saved=new Set(),liked=new Set();
let authenticatedUser=null,csrfToken=null,authMode="login",savedView=false,savedLoading=false,adminProfile=null,adminUserOffset=0;
let appPreferences={language:"en",theme:"system",compactMode:false};

const feed=document.getElementById("feed"),toast=document.getElementById("toast");
function notify(message){toast.textContent=message;toast.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>toast.classList.remove("show"),2300)}
function safeText(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}


function readLocalPreferences(){
 try{const raw=localStorage.getItem("yas-chat-preferences");if(raw){const p=JSON.parse(raw);if(p&&typeof p==="object")appPreferences={...appPreferences,...p}}}catch{}
}
function applyPreferences(){
 window.YAS_THEME=appPreferences.theme||"system";window.YAS_COMPACT=!!appPreferences.compactMode;
 if(window.YAS_I18N)window.YAS_I18N.apply(appPreferences.language||"en");
 const lang=document.getElementById("languageSelect"),theme=document.getElementById("themeSelect"),compact=document.getElementById("compactMode");
 if(lang)lang.value=appPreferences.language||"en";if(theme)theme.value=appPreferences.theme||"system";if(compact)compact.checked=!!appPreferences.compactMode;
 renderCategories();renderFeed();
}
async function loadPreferences(){
 if(authenticatedUser){
  const response=await fetch("/api/preferences",{headers:{"Accept":"application/json"},credentials:"same-origin"});
  if(response.ok){const data=await response.json();appPreferences={...appPreferences,...data.preferences};try{localStorage.setItem("yas-chat-preferences",JSON.stringify(appPreferences))}catch{}}
 }
 applyPreferences();
 document.getElementById("preferencesStatus").textContent=authenticatedUser?"Your preferences are saved to your YAS Chat account.":"Sign in to sync preferences across devices. Your language choice is saved on this device meanwhile.";
}
function showLanguageView(){
 document.getElementById("legalPanel").hidden=true;document.getElementById("adminPanel").hidden=true;document.getElementById("chatPanel").hidden=true;document.getElementById("languagePanel").hidden=false;
 for(const selector of [".welcome","#accountPanel","#categories","#priceFilters",".feed-head","#feed",".disclaimer"])document.querySelector(selector).hidden=true;
 document.getElementById("languagePanel").scrollIntoView({behavior:"smooth",block:"start"});
}
function showLegalView(){
 document.getElementById("adminPanel").hidden=true;document.getElementById("chatPanel").hidden=true;document.getElementById("languagePanel").hidden=true;document.getElementById("legalPanel").hidden=false;
 for(const selector of [".welcome","#accountPanel","#categories","#priceFilters",".feed-head","#feed",".disclaimer"])document.querySelector(selector).hidden=true;
 document.getElementById("legalPanel").scrollIntoView({behavior:"smooth",block:"start"});
}
function saveDevicePreferences(){try{localStorage.setItem("yas-chat-preferences",JSON.stringify(appPreferences))}catch{}}
document.getElementById("languageSelect").addEventListener("change",e=>{appPreferences.language=e.target.value;applyPreferences()});
document.getElementById("themeSelect").addEventListener("change",e=>{appPreferences.theme=e.target.value;applyPreferences()});
document.getElementById("compactMode").addEventListener("change",e=>{appPreferences.compactMode=e.target.checked;applyPreferences()});
document.getElementById("preferencesForm").addEventListener("submit",async e=>{
 e.preventDefault();const button=document.getElementById("savePreferences");button.disabled=true;
 try{
  if(authenticatedUser){
   const response=await fetch("/api/preferences",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({...appPreferences,csrfToken})});
   const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.code||"PREFERENCES_SAVE_FAILED");
   appPreferences={...appPreferences,...data.preferences};
  }
  saveDevicePreferences();applyPreferences();
  document.getElementById("preferencesStatus").textContent=authenticatedUser?"Preferences saved to your account.":"Preferences saved on this device. Sign in to sync them across devices.";
 }catch(error){document.getElementById("preferencesStatus").textContent=error.message}
 finally{button.disabled=false}
});

function authFeedback(message){document.getElementById("authFeedback").textContent=message}
function updateAccountUI(){
 const referralPanel=document.getElementById("referralPanel");if(referralPanel)referralPanel.hidden=!authenticatedUser;
 if(!authenticatedUser){adminProfile=null;document.getElementById("adminDrawerLink").hidden=true;document.getElementById("adminSidebarLink").hidden=true;}
 const heading=document.getElementById("accountHeading"),status=document.getElementById("accountStatus"),form=document.getElementById("authForm"),logout=document.getElementById("logoutButton");
 if(authenticatedUser){heading.textContent="Signed in";status.textContent="Account: "+authenticatedUser.email+" · Saved products are private to this account.";form.hidden=true;logout.hidden=false;document.getElementById("authMode").hidden=true}
 else{heading.textContent="Your YAS Chat account";status.textContent="Sign in to keep your saved products private across sessions.";form.hidden=false;logout.hidden=true;document.getElementById("authMode").hidden=false;document.getElementById("authMode").textContent=authMode==="login"?"Create account":"Already have an account? Sign in"}
}
async function authRequest(path,body){
 const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},credentials:"same-origin",body:JSON.stringify(body||{})});
 const payload=await response.json().catch(()=>({ok:false,code:"INVALID_SERVER_RESPONSE"}));
 if(!response.ok)throw new Error(payload.code||"REQUEST_FAILED");
 return payload;
}

async function adminRequest(path,method="GET",payload){
 const response=await fetch(path,{method,credentials:"same-origin",headers:{"Accept":"application/json",...(payload?{"Content-Type":"application/json"}:{})},...(payload?{body:JSON.stringify({...payload,csrfToken})}:{})});
 const data=await response.json().catch(()=>({ok:false,code:"INVALID_SERVER_RESPONSE"}));
 if(!response.ok)throw new Error(data.code||"ADMIN_REQUEST_FAILED");return data;
}
async function loadAdminProfile(){
 if(!authenticatedUser){adminProfile=null;return}
 try{
  const data=await adminRequest("/api/admin/me");adminProfile=data;
  const visible=Array.isArray(data.permissions)&&data.permissions.length>0;
  document.getElementById("adminDrawerLink").hidden=!visible;document.getElementById("adminSidebarLink").hidden=!visible;
 }catch{adminProfile=null;document.getElementById("adminDrawerLink").hidden=true;document.getElementById("adminSidebarLink").hidden=true}
}
function adminMessage(message){document.getElementById("adminStatus").textContent=message}
async function loadAdminUsers(reset=true){
 const section=document.getElementById("adminUsersSection"),box=document.getElementById("adminUsers"),more=document.getElementById("adminUsersMore");
 if(!adminProfile.permissions.includes("users:read")){section.hidden=true;return}
 section.hidden=false;
 if(reset){adminUserOffset=0;box.replaceChildren()}
 const data=await adminRequest("/api/admin/users?limit=50&offset="+adminUserOffset);
 data.users.forEach(user=>{
  const card=document.createElement("article");card.className="admin-user";
  const identity=document.createElement("div");identity.className="admin-user-identity";
  const email=document.createElement("strong");email.textContent=user.email;
  const meta=document.createElement("small");meta.textContent="Account: "+user.status+" · Role: "+user.role;
  identity.append(email,meta);card.append(identity);
  if(adminProfile.permissions.includes("roles:manage")&&user.role!=="owner"){
   const select=document.createElement("select");select.setAttribute("aria-label","Role for "+user.email);
   ["user","admin","ads_manager","support"].forEach(role=>{const option=document.createElement("option");option.value=role;option.textContent=role;option.selected=role===user.role;select.append(option)});
   const save=document.createElement("button");save.type="button";save.className="action";save.textContent="Save role";
   save.addEventListener("click",async()=>{save.disabled=true;try{await adminRequest("/api/admin/users/"+encodeURIComponent(user.id)+"/role","PATCH",{role:select.value});adminMessage("Role updated for "+user.email);await loadAdminUsers();await loadAdminAudit()}catch(error){adminMessage(error.message)}finally{save.disabled=false}});
   card.append(select,save);
  }
  if(adminProfile.permissions.includes("accounts:manage")&&user.role!=="owner"){
   const status=document.createElement("button");status.type="button";status.className="action";status.textContent=user.status==="disabled"?"Reactivate account":"Suspend account";
   status.addEventListener("click",async()=>{status.disabled=true;try{await adminRequest("/api/admin/users/"+encodeURIComponent(user.id)+"/status","PATCH",{status:user.status==="disabled"?"active":"disabled"});adminMessage("Account status updated for "+user.email);await loadAdminUsers();await loadAdminAudit()}catch(error){adminMessage(error.message)}finally{status.disabled=false}});
   const revoke=document.createElement("button");revoke.type="button";revoke.className="action";revoke.textContent="Revoke sessions";
   revoke.addEventListener("click",async()=>{revoke.disabled=true;try{const result=await adminRequest("/api/admin/users/"+encodeURIComponent(user.id)+"/sessions","POST",{});adminMessage("Revoked "+result.revokedSessions+" session(s) for "+user.email);await loadAdminAudit()}catch(error){adminMessage(error.message)}finally{revoke.disabled=false}});
   card.append(status,revoke);
  }
  box.append(card);
 });
 adminUserOffset+=data.users.length;
 more.hidden=!data.pagination.hasMore;
 more.textContent="Load more accounts ("+adminUserOffset+" of "+data.pagination.total+")";
}
async function loadAdminAudit(){
 const section=document.getElementById("adminAuditSection"),box=document.getElementById("adminAudit");
 if(!adminProfile.permissions.includes("audit:read")){section.hidden=true;return}
 section.hidden=false;box.replaceChildren();
 const data=await adminRequest("/api/admin/audit?limit=100");
 if(!data.events.length){box.textContent="No administrative actions recorded yet.";return}
 data.events.forEach(event=>{const row=document.createElement("div");row.className="admin-audit-row";const action=document.createElement("strong");action.textContent=event.action;const detail=document.createElement("small");detail.textContent=new Date(event.createdAt).toLocaleString()+" · target "+(event.targetId||"system");row.append(action,detail);box.append(row)});
}
async function loadAdminAds(){
 const section=document.getElementById("adminAdsSection"),box=document.getElementById("adminAds");
 if(!adminProfile.permissions.includes("ads:manage")){section.hidden=true;return}
 section.hidden=false;box.replaceChildren();
 const data=await adminRequest("/api/admin/ads");
 if(!data.campaigns.length){box.textContent="No campaigns yet. New campaigns start as drafts.";return}
 data.campaigns.forEach(campaign=>{
  const row=document.createElement("article");row.className="admin-user";
  const title=document.createElement("strong");title.textContent=campaign.title+" · "+campaign.advertiser;
  const meta=document.createElement("small");meta.textContent=campaign.status+" · "+campaign.clicks+" clicks · ends "+campaign.endsAt;
  const toggle=document.createElement("button");toggle.type="button";toggle.className="action";toggle.textContent=campaign.status==="active"?"Pause":"Activate";
  toggle.addEventListener("click",async()=>{toggle.disabled=true;try{await adminRequest("/api/admin/ads/"+encodeURIComponent(campaign.id),"PATCH",{status:campaign.status==="active"?"paused":"active"});adminMessage("Campaign status updated.");await loadAdminAds();await loadAdminAudit()}catch(error){adminMessage(error.message)}finally{toggle.disabled=false}});
  row.append(title,meta,toggle);box.append(row);
 });
}
async function openAdminView(){
 document.getElementById("legalPanel").hidden=true;document.getElementById("chatPanel").hidden=true;document.getElementById("languagePanel").hidden=true;document.getElementById("adminPanel").hidden=false;
 for(const selector of [".welcome","#accountPanel","#categories","#priceFilters",".feed-head","#feed",".disclaimer"])document.querySelector(selector).hidden=true;
 if(!authenticatedUser){adminMessage("Sign in with an authorised administrator account.");return}
 try{
  if(!adminProfile)await loadAdminProfile();
  if(!adminProfile||!adminProfile.permissions.length){adminMessage("This account does not have administrator permissions.");return}
  adminMessage("Signed in with role: "+adminProfile.role);
  await Promise.all([loadAdminUsers(),loadAdminAds(),loadAdminAudit()]);
 }catch(error){adminMessage(error.message)}
}
document.getElementById("refreshAdmin").addEventListener("click",async()=>{await loadAdminProfile();await openAdminView()});
document.getElementById("adminUsersMore").addEventListener("click",()=>loadAdminUsers(false));
document.getElementById("adminAdForm").addEventListener("submit",async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;
 try{
  const starts=new Date(document.getElementById("adminAdStart").value),ends=new Date(document.getElementById("adminAdEnd").value);
  if(!Number.isFinite(starts.getTime())||!Number.isFinite(ends.getTime()))throw new Error("Enter valid campaign dates.");
  await adminRequest("/api/admin/ads","POST",{advertiser:document.getElementById("adminAdAdvertiser").value.trim(),title:document.getElementById("adminAdTitle").value.trim(),description:document.getElementById("adminAdDescription").value.trim(),targetUrl:document.getElementById("adminAdTarget").value.trim(),startsAt:starts.toISOString(),endsAt:ends.toISOString()});
  event.target.reset();adminMessage("Draft campaign created. Activate it when ready.");await loadAdminAds();await loadAdminAudit();
 }catch(error){adminMessage(error.message)}finally{button.disabled=false}
});
async function loadReferralProfile(){
 if(!authenticatedUser)return;
 const status=document.getElementById("referralStatus");
 try{const response=await fetch("/api/referrals/me",{headers:{"Accept":"application/json"},credentials:"same-origin"});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.code||"REFERRAL_PROFILE_UNAVAILABLE");const link=window.location.origin+data.profile.sharePath;document.getElementById("referralLink").value=link;status.textContent="Share your link. Your proposed share is 30% of commission actually received and approved by YAS Chat; no payout provider is connected yet.";}catch(error){status.textContent=error.message}
}
async function loadSaved(){
 if(!authenticatedUser){saved.clear();renderFeed();authFeedback("Sign in to view your private saved products.");return}
 savedLoading=true;
 try{const response=await fetch("/api/saved-products",{headers:{"Accept":"application/json"},credentials:"same-origin"});if(response.status===401){authenticatedUser=null;csrfToken=null;saved.clear();updateAccountUI();throw new Error("Please sign in again.")}if(!response.ok)throw new Error("Saved products could not be loaded.");const payload=await response.json();saved=new Set((payload.items||[]).map(item=>item.productId));}
 catch(error){authFeedback(error.message)}
 finally{savedLoading=false;renderFeed()}
}
async function bootstrapSession(){
 try{const me=await fetch("/api/auth/me",{headers:{"Accept":"application/json"},credentials:"same-origin"});if(!me.ok)throw new Error("SIGNED_OUT");const payload=await me.json();authenticatedUser=payload.user;const fresh=await authRequest("/api/auth/csrf",{});csrfToken=fresh.csrfToken;updateAccountUI();await loadAdminProfile();await loadReferralProfile();await loadSaved();await loadPreferences()}
 catch{authenticatedUser=null;csrfToken=null;readLocalPreferences();updateAccountUI();applyPreferences();renderFeed()}
}
document.getElementById("authMode").addEventListener("click",()=>{authMode=authMode==="login"?"register":"login";document.getElementById("authPassword").setAttribute("autocomplete",authMode==="login"?"current-password":"new-password");document.getElementById("authSubmit").textContent=authMode==="login"?"Sign in":"Create account";updateAccountUI();authFeedback("")});
document.getElementById("authForm").addEventListener("submit",async event=>{
 event.preventDefault();const button=document.getElementById("authSubmit");button.disabled=true;authFeedback("Please wait…");
 try{const payload=await authRequest("/api/auth/"+authMode,{email:document.getElementById("authEmail").value,password:document.getElementById("authPassword").value});authenticatedUser=payload.user;csrfToken=payload.csrfToken;document.getElementById("authPassword").value="";updateAccountUI();authFeedback("Account session ready.");await loadAdminProfile();await loadReferralProfile();await loadSaved();await loadPreferences()}
 catch(error){authFeedback(error.message==="PASSWORD_POLICY_FAILED"?"Use a password between 12 and 256 characters.":error.message==="ACCOUNT_ALREADY_EXISTS"?"An account with this email already exists.":error.message==="INVALID_CREDENTIALS"?"Email or password is incorrect.":error.message==="AUTH_RATE_LIMITED"?"Too many attempts. Please try again later.":error.message)}
 finally{button.disabled=false}
});
document.getElementById("logoutButton").addEventListener("click",async()=>{
 try{if(!csrfToken)throw new Error("Session token unavailable. Please reload and sign in again.");await authRequest("/api/auth/logout",{csrfToken});authenticatedUser=null;csrfToken=null;saved.clear();savedView=false;updateAccountUI();renderFeed();authFeedback("You have signed out.")}
 catch(error){authFeedback(error.message)}
});
async function saveProduct(id){
 if(!authenticatedUser){authFeedback("Sign in before saving products.");document.getElementById("authEmail").focus();return}
 if(saved.has(id)){
  const result=await fetch("/api/saved-products/"+encodeURIComponent(id),{method:"DELETE",headers:{"Content-Type":"application/json","Accept":"application/json"},credentials:"same-origin",body:JSON.stringify({csrfToken})});
  if(result.status===403){const fresh=await authRequest("/api/auth/csrf",{});csrfToken=fresh.csrfToken;throw new Error("Security token refreshed. Please tap Save again.")}if(!result.ok)throw new Error("Could not remove saved product.");saved.delete(id)
 }else{
  const result=await fetch("/api/saved-products",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},credentials:"same-origin",body:JSON.stringify({productId:id,csrfToken})});
  if(result.status===403){const fresh=await authRequest("/api/auth/csrf",{});csrfToken=fresh.csrfToken;throw new Error("Security token refreshed. Please tap Save again.")}if(!result.ok)throw new Error("Could not save product.");saved.add(id)
 }
 renderFeed();notify(saved.has(id)?"Saved to your account":"Removed from saved products")
}
function renderCategories(){const box=document.getElementById("categories");box.replaceChildren();categories.forEach(cat=>{const b=document.createElement("button");b.className="chip"+(activeCategory===cat?" active":"");b.textContent=window.YAS_I18N?window.YAS_I18N.category(cat):cat;b.type="button";b.addEventListener("click",()=>{savedView=false;activeCategory=cat;renderCategories();loadCatalog()});box.appendChild(b)})}
function productCard(p){const article=document.createElement("article");article.className="product";article.dataset.id=p.id;
const image=typeof p.imageUrl==="string"&&/^https:\/\//i.test(p.imageUrl)?'<img class="product-image" src="'+safeText(p.imageUrl)+'" alt="'+safeText(p.title)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="visual-placeholder"><b>▧</b>Verified product image unavailable</div>';
article.innerHTML='<div class="visual">'+image+'<span class="price-label">'+safeText(p.price)+(p.currency?' '+safeText(p.currency):'')+'</span></div><div class="product-body"><div class="identity"><div class="brandmark">'+safeText(p.initial)+'</div><div><strong>'+safeText(p.brand&&p.brand.name||p.brand)+'</strong><small>'+safeText(p.maker||p.manufacturer&&p.manufacturer.name||p.manufacturer)+'</small></div></div><h3>'+safeText(p.title)+'</h3><div class="description">'+safeText(p.description)+'</div><div class="metadata">Company: '+safeText(p.brand&&p.brand.name||p.brand||"Not supplied")+' · Category: '+safeText(p.category)+'</div><div class="pills"><span class="pill unknown">'+safeText((p.recommendation&&p.recommendation.label)||"Insufficient evidence")+'</span><span class="pill">Verified source: '+safeText(p.sourceName||p.source||"Not supplied")+'</span></div><div class="actions"><button class="action '+(liked.has(p.id)?"selected":"")+'" data-action="like" type="button">'+(liked.has(p.id)?"♥ Liked":"♡ Like")+'</button><button class="action" data-action="comment" type="button">Comment</button><button class="action" data-action="share" type="button">Share</button><button class="action '+(saved.has(p.id)?"selected":"")+'" data-action="save" type="button">'+(saved.has(p.id)?"✓ Saved":"♡ Save")+'</button><button class="action" data-action="details" type="button">Details</button></div></div>';return article}

function sponsoredCard(campaign){
 const ad=document.createElement("aside");ad.className="adslot";ad.setAttribute("aria-label","Sponsored advertisement");
 const icon=document.createElement("div");icon.className="ad-icon";icon.textContent="✦";
 const copy=document.createElement("div");copy.className="ad-copy";
 const advertiser=document.createElement("small");advertiser.textContent="Sponsored · "+campaign.advertiser;
 const title=document.createElement("strong");title.textContent=campaign.title;
 const description=document.createElement("span");description.textContent=campaign.description;
 const link=document.createElement("a");link.className="ad-label";link.href=campaign.targetUrl;link.target="_blank";link.rel="noopener noreferrer";link.textContent="ADVERTISEMENT · View offer";
 copy.append(advertiser,title,description);
 if(campaign.imageUrl){const image=document.createElement("img");image.className="ad-image";image.src=campaign.imageUrl;image.alt="";image.loading="lazy";image.referrerPolicy="no-referrer";ad.append(image)}
 ad.append(icon,copy,link);return ad;
}
async function loadAds(){
 try{const response=await fetch("/api/ads",{headers:{"Accept":"application/json"}});if(!response.ok)throw new Error("ADS_UNAVAILABLE");const payload=await response.json();if(!payload||payload.ok!==true||!Array.isArray(payload.campaigns))throw new Error("INVALID_ADS_RESPONSE");adCampaigns=payload.campaigns;adsLoaded=true;}
 catch{adCampaigns=[];adsLoaded=false;}
}
function filterByPriceBand(records,band){
 if(band==="all")return records;
 const groups=new Map();
 records.forEach(p=>{const currency=String(p.currency||"UNKNOWN").toUpperCase();if(!groups.has(currency))groups.set(currency,[]);groups.get(currency).push(p)});
 const chosen=new Set();
 groups.forEach(items=>{items.sort((a,b)=>Number(a.price)-Number(b.price));const n=items.length;items.forEach((p,index)=>{const third=Math.min(2,Math.floor(index*3/n));if((band==="low"&&third===0)||(band==="medium"&&third===1)||(band==="high"&&third===2))chosen.add(p.id)})});
 return records.filter(p=>chosen.has(p.id));
}
function renderPriceFilters(){document.querySelectorAll("[data-price-band]").forEach(button=>{const active=button.dataset.priceBand===activePriceBand;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active))})}
function renderFeed(){
 let visible=products.filter(p=>(!savedView||saved.has(p.id))&&(activeCategory==="All"||activeCategory==="More"||(activeCategory==="Trending"?p.trending===true:p.category===activeCategory))&&(!query||(p.title+" "+(p.brand||"")+" "+p.category).toLowerCase().includes(query)));
 visible=filterByPriceBand(visible,activePriceBand);
 feed.replaceChildren();
 if(!visible.length){const empty=document.createElement("div");empty.className="empty";empty.textContent=savedView&&!authenticatedUser?"Sign in to see your saved products.":savedView&&!savedLoading?"You have no saved products yet. Save a verified product from the Home feed.":catalogLoading?"Loading verified product catalogue…":catalogError?"Product catalogue is temporarily unavailable. Please try again later.":activeCategory==="Trending"?"No verified trending signal is available from the connected product sources yet.":"No verified products match this category and price filter yet.";feed.appendChild(empty)}
 else{visible.forEach((p,i)=>{feed.appendChild(productCard(p));if((i+1)%5===0){if(adCampaigns.length){const campaign=adCampaigns[Math.floor(i/5)%adCampaigns.length];feed.appendChild(sponsoredCard(campaign))}else{const ad=document.createElement("aside");ad.className="adslot";const copy=document.createElement("div");const title=document.createElement("strong");title.textContent="Sponsored placement";const note=document.createElement("small");note.textContent=adsLoaded?"No active sponsored campaign is available.":"Ad inventory is not connected.";copy.append(title,note);const label=document.createElement("span");label.className="ad-label";label.textContent="ADVERTISEMENT";ad.append(copy,label);feed.appendChild(ad)}}})}
 document.getElementById("feedTitle").textContent=savedView?(window.YAS_I18N?window.YAS_I18N.translate("savedTitle"):"Your saved products"):(activeCategory==="All"?"All products":activeCategory==="Trending"?"Trending products":activeCategory+" products");
 document.getElementById("feedCount").textContent=catalogLoading?"Loading catalogue…":catalogError?"Catalogue unavailable":visible.length+" verified catalogue records";
}
document.querySelectorAll("[data-price-band]").forEach(button=>button.addEventListener("click",()=>{activePriceBand=button.dataset.priceBand;renderPriceFilters();renderFeed()}));
let searchTimer=null;
document.getElementById("search").addEventListener("input",e=>{query=e.target.value.trim().toLowerCase();renderFeed();clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadCatalog(),250)});
let catalogRequest=0;
async function loadCatalog(){const requestId=++catalogRequest;catalogLoading=true;catalogError=false;renderFeed();try{if(!adsLoaded)await loadAds();const params=new URLSearchParams({limit:"50"});if(activeCategory==="Trending")params.set("sort","newest");if(query)params.set("q",query);if(activeCategory!=="All"&&activeCategory!=="More"&&activeCategory!=="Trending")params.set("category",activeCategory);const response=await fetch("/api/discover/products?"+params.toString(),{headers:{"Accept":"application/json"}});if(!response.ok)throw new Error("CATALOGUE_REQUEST_FAILED");const payload=await response.json();if(requestId!==catalogRequest)return;if(!payload||payload.ok!==true||!Array.isArray(payload.products))throw new Error("INVALID_CATALOGUE_RESPONSE");products=payload.products.map(p=>({...p,brand:p.brand||p.manufacturer||"Brand not supplied",maker:p.manufacturer||"Manufacturer not supplied",description:p.description||"No verified description supplied.",price:p.price===undefined||p.price===null?"Price unavailable":String(p.price),initial:(p.brand||p.manufacturer||p.title||"?").trim().charAt(0).toUpperCase()}));catalogLoading=false;renderFeed()}catch(error){if(requestId!==catalogRequest)return;catalogLoading=false;catalogError=true;renderFeed()}}
feed.addEventListener("click",async e=>{const b=e.target.closest("[data-action]");if(!b)return;const card=b.closest("[data-id]"),id=card.dataset.id,p=products.find(x=>x.id===id);switch(b.dataset.action){case"like":liked.has(id)?liked.delete(id):liked.add(id);renderFeed();break;case"save":try{await saveProduct(id)}catch(error){authFeedback(error.message)}break;case"share":{const url=location.href.split("#")[0]+"#product="+encodeURIComponent(id);const payload={title:"YAS Chat — "+p.title,text:"Explore this product on YAS Chat",url};try{if(navigator.share)await navigator.share(payload);else if(navigator.clipboard){await navigator.clipboard.writeText(payload.text+" "+url);notify("Demo product link copied")}else notify("Share link: "+url)}catch(err){if(err.name!=="AbortError")notify("Sharing is not available in this browser")}break}case"comment":notify("Comments will be connected after user accounts and moderation are implemented");break;case"details":openProductDetails(id);break}});
async function openProductDetails(id){
 const overlay=document.getElementById("detailOverlay"),body=document.getElementById("detailBody"),title=document.getElementById("detailTitle");
 overlay.classList.add("open");overlay.setAttribute("aria-hidden","false");body.textContent="Loading verified product details…";title.textContent="Product details";document.getElementById("detailClose").focus();
 try{
  const response=await fetch("/api/products/"+encodeURIComponent(id),{headers:{"Accept":"application/json"}});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true||!payload.product)throw new Error(payload.code||"PRODUCT_DETAILS_UNAVAILABLE");
  const p=payload.product;title.textContent=p.title;
  body.replaceChildren();
  const fields=[["Brand",p.brand&&p.brand.name||p.brand],["Manufacturer",p.manufacturer&&p.manufacturer.name||p.manufacturer],["Marketplace",p.marketplace&&p.marketplace.name||p.marketplace],["Seller",p.seller&&p.seller.name||p.seller],["Category",p.category],["Description",p.description],["Price",p.price!==undefined&&p.price!==null?String(p.price)+(p.currency?" "+p.currency:""):null],["Product source",p.source],["Last verified",p.sourceUpdatedAt||p.updatedAt],["Recommendation evidence",p.recommendation&&p.recommendation.reason],["Review evidence score",p.recommendation&&p.recommendation.score!==null?String(p.recommendation.score):null]];
  fields.forEach(([label,value])=>{if(value===undefined||value===null||String(value).trim()==="")return;const row=document.createElement("div");row.className="detail-row";const heading=document.createElement("strong");heading.textContent=label;const valueNode=document.createElement("div");valueNode.textContent=String(value);row.append(heading,valueNode);body.appendChild(row)});
  if(typeof p.purchaseUrl==="string"){try{const linkUrl=new URL(p.purchaseUrl);if(linkUrl.protocol==="https:"||linkUrl.protocol==="http:"){const link=document.createElement("a");link.className="detail-link";link.href="/go/"+encodeURIComponent(p.id);link.target="_blank";link.rel="noopener noreferrer";link.textContent="Visit seller offer";body.appendChild(link)}}catch{}}
  const note=document.createElement("p");note.className="detail-status";note.textContent="Only fields supplied by the catalogue source are displayed. Missing or unverified information is not invented.";body.appendChild(note);
 }catch(error){body.textContent=error.message==="PRODUCT_NOT_FOUND"?"This product is no longer available in the catalogue.":"Verified product details could not be loaded. Please try again later."}
}
function closeProductDetails(){const overlay=document.getElementById("detailOverlay");overlay.classList.remove("open");overlay.setAttribute("aria-hidden","true")}
document.getElementById("detailClose").addEventListener("click",closeProductDetails);
document.getElementById("detailOverlay").addEventListener("click",e=>{if(e.target.id==="detailOverlay")closeProductDetails()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeProductDetails()});
function openDrawer(){document.getElementById("drawer").classList.add("open");document.getElementById("backdrop").classList.add("open")}
function closeDrawer(){document.getElementById("drawer").classList.remove("open");document.getElementById("backdrop").classList.remove("open")}
document.getElementById("menuBtn").addEventListener("click",openDrawer);document.getElementById("closeDrawer").addEventListener("click",closeDrawer);document.getElementById("backdrop").addEventListener("click",closeDrawer);


let activeConversationId=null,chatConversations=[];
async function chatRequest(path,method="GET",payload){
 const response=await fetch(path,{method,credentials:"same-origin",headers:{"Accept":"application/json",...(payload?{"Content-Type":"application/json"}:{})},...(payload?{body:JSON.stringify({...payload,csrfToken})}:{})});
 const data=await response.json().catch(()=>({ok:false,code:"INVALID_SERVER_RESPONSE"}));
 if(!response.ok)throw new Error(data.code||"CHAT_REQUEST_FAILED");return data;
}
function showChatView(show){
 document.getElementById("legalPanel").hidden=true;document.getElementById("adminPanel").hidden=true;document.getElementById("languagePanel").hidden=true;
 document.getElementById("accountPanel").hidden=false;
 document.getElementById("chatPanel").hidden=!show;
 document.getElementById("categories").hidden=show;
 document.getElementById("priceFilters").hidden=show;
 document.querySelector(".feed-head").hidden=show;
 document.getElementById("feed").hidden=show;
 document.querySelector(".disclaimer").hidden=show;
 document.querySelector(".welcome").hidden=show;
}
async function loadConversations(){
 if(!authenticatedUser){document.getElementById("conversationList").textContent="Sign in to use private chat.";document.getElementById("chatMessages").textContent="Sign in to start messaging.";return}
 try{
  const data=await chatRequest("/api/chat/conversations");chatConversations=data.conversations||[];
  const list=document.getElementById("conversationList");list.replaceChildren();
  if(!chatConversations.length){list.textContent="No conversations yet. Start one using an account email."}
  chatConversations.forEach(c=>{const b=document.createElement("button");b.type="button";b.className="conversation-item"+(c.id===activeConversationId?" active":"");b.textContent="Conversation · "+c.id.slice(0,8)+(c.unreadCount?" · "+c.unreadCount+" unread":"")+(c.lastMessage?" · "+c.lastMessage.text.slice(0,42):"");b.addEventListener("click",()=>selectConversation(c.id));list.appendChild(b)});
  if(activeConversationId&&!chatConversations.some(c=>c.id===activeConversationId))activeConversationId=null;
  if(!activeConversationId&&chatConversations.length)await selectConversation(chatConversations[0].id);
 }catch(error){document.getElementById("conversationList").textContent=error.message}
}
async function selectConversation(id){
 activeConversationId=id;
 try{
  const data=await chatRequest("/api/chat/conversations/"+encodeURIComponent(id)+"/messages");
  const box=document.getElementById("chatMessages");box.replaceChildren();
  (data.messages||[]).forEach(m=>{const bubble=document.createElement("div");bubble.className="chat-bubble"+(m.senderId===authenticatedUser.id?" mine":"");const content=document.createElement("div");content.textContent=m.text;const meta=document.createElement("small");meta.textContent=new Date(m.createdAt).toLocaleString();bubble.append(content,meta);box.appendChild(bubble)});
  if(!data.messages.length)box.textContent="No messages yet. Say hello.";
  await chatRequest("/api/chat/conversations/"+encodeURIComponent(id)+"/read","POST",{});
  await loadConversationListOnly();
 }catch(error){document.getElementById("chatMessages").textContent=error.message}
}
async function loadConversationListOnly(){
 const data=await chatRequest("/api/chat/conversations");chatConversations=data.conversations||[];
 const list=document.getElementById("conversationList");list.replaceChildren();
 chatConversations.forEach(c=>{const b=document.createElement("button");b.type="button";b.className="conversation-item"+(c.id===activeConversationId?" active":"");b.textContent="Conversation · "+c.id.slice(0,8)+(c.unreadCount?" · "+c.unreadCount+" unread":"");b.addEventListener("click",()=>selectConversation(c.id));list.appendChild(b)});
}
document.getElementById("newChatForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!authenticatedUser){notify("Sign in before starting a chat.");return}
 const button=e.submitter;button.disabled=true;
 try{const result=await chatRequest("/api/chat/conversations","POST",{recipientEmail:document.getElementById("chatRecipient").value.trim()});activeConversationId=result.conversation.id;document.getElementById("chatRecipient").value="";await loadConversations();await selectConversation(activeConversationId);notify("Private conversation ready")}
 catch(error){notify(error.message==="RECIPIENT_NOT_FOUND"?"No YAS Chat account was found for that email.":error.message)}
 finally{button.disabled=false}
});
document.getElementById("sendMessageForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!activeConversationId){notify("Choose or start a conversation first.");return}
 const field=document.getElementById("chatMessage"),textValue=field.value;
 try{await chatRequest("/api/chat/conversations/"+encodeURIComponent(activeConversationId)+"/messages","POST",{text:textValue});field.value="";await selectConversation(activeConversationId)}
 catch(error){notify(error.message)}
});
document.getElementById("refreshChats").addEventListener("click",loadConversations);
async function openChatView(){
 showChatView(true);
 if(!authenticatedUser){document.getElementById("conversationList").textContent="Sign in to use private chat.";document.getElementById("chatMessages").textContent="Create an account or sign in above.";return}
 await loadConversations();
}

document.querySelectorAll("[data-nav]").forEach(b=>b.addEventListener("click",()=>{const page=b.dataset.nav;closeDrawer();if(page==="chat"){openChatView()}else if(page==="legal"||page==="about"){showLegalView()}else if(page==="admin"){openAdminView()}else if(page==="language"||page==="settings"){showLanguageView()}else if(page==="home"){showChatView(false);document.getElementById("languagePanel").hidden=true;savedView=false;activeCategory="All";activePriceBand="all";renderCategories();renderPriceFilters();renderFeed()}else if(page==="saved"){showChatView(false);savedView=true;loadSaved();notify("Showing your account saved products")}else if(page==="profile"){showChatView(false);document.getElementById("accountPanel").scrollIntoView({behavior:"smooth",block:"center"})}else notify(page==="chat"?"Chat screen is planned for Step 7.":page==="saved"?"Saved items are demo-session only until accounts and database are connected.":page==="profile"?"User profile will be implemented with authentication.":page==="language"?"Choose your preferred language.":page==="legal"?"Privacy Policy, Terms and Commission Policy are planned for Step 12.":page==="about"?"YAS Chat — global product discovery and messaging platform.":page==="report"?"Report workflow will be connected with moderation and support.":"This section will be implemented in its dedicated step.")}));
document.querySelectorAll("[data-category]").forEach(b=>b.addEventListener("click",()=>{savedView=false;activeCategory=b.dataset.category;renderCategories();loadCatalog();closeDrawer()}));
readLocalPreferences();applyPreferences();renderCategories();renderPriceFilters();updateAccountUI();showChatView(false);document.getElementById("languagePanel").hidden=true;loadCatalog();bootstrapSession();
})();
