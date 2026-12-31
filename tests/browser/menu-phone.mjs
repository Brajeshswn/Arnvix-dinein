import {chromium} from '/opt/node-tools/node_modules/playwright/index.mjs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const ex=["Hyderabad Crispy Chicken Stick (6 pc)","Chicken in Oyster Sauce (Gravy)","Butter Chicken (with bone) (4 pc)","Tai Chi","Tandoori Chicken (Half)"];
let base;const img='https://images.unsplash.com/photo-1696340034876-6245523babfa?auto=format&fit=crop&w=480&h=480&q=70';
async function run(w,h,origin,tag){
 const c=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,isMobile:w<700,hasTouch:w<700});const p=await c.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));const imgs=new Set();p.on('request',r=>{if(r.resourceType()=='image')imgs.add(r.url())});
 let patched=0;const CO={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
 await p.route(/rest\/v1\/categories/,r=>r.request().method()=='OPTIONS'?r.fulfill({status:200,headers:CO}):r.fulfill({headers:CO,json:Array.from({length:32},(_,i)=>({id:'c'+i,name:'Chinese Starters - Non-Veg '+i,sort:i}))}));
 await p.route(/rest\/v1\/menu_items/,r=>{const m=r.request().method();if(m=='OPTIONS')return r.fulfill({status:200,headers:CO});if(m!='GET'){patched++;return r.fulfill({status:204,headers:CO})}
  return r.fulfill({headers:CO,json:Array.from({length:287},(_,i)=>({id:'m'+i,category_id:'c'+(i/9|0),name:ex[i%5],station:'Chinese',prep_minutes:15,gst_rate:5,price:i%4?399:12999,is_veg:i%2==0,is_available:true,is_bestseller:i==0,auto_disabled:i==1,sort:i,image_url:img}))})});
 await p.goto(origin+'/login');await p.fill('input[type=email]','owner@example.com');await p.fill('input[type=password]','Demo@1234');await p.locator('input[type=password]').press('Enter');await p.waitForURL(u=>!u.pathname.startsWith('/login'),{timeout:15000});
 await p.goto(origin+'/admin/menu');await p.waitForSelector('section h2');await p.waitForTimeout(1200);
 const m=await p.evaluate(()=>{const cards=[...document.querySelectorAll('section .card')];let over=0,hs=[],nameW=1e9,ov=0;
  for(const k of cards)for(const r of k.children){hs.push(r.offsetHeight);const K=r.getBoundingClientRect();const n=r.querySelector('.font-medium').parentElement,pr=n.nextElementSibling;nameW=Math.min(nameW,n.offsetWidth);
   for(const e of r.querySelectorAll('*'))if(e.getBoundingClientRect().right>K.right+0.5)over++;
   const a=n.getBoundingClientRect(),q=pr.getBoundingClientRect();const rg=document.createRange();rg.selectNodeContents(n);if([...rg.getClientRects()].some(t=>t.right>q.left+.5))ov++}
  return{rows:hs.length,pageW:document.documentElement.scrollWidth,overflowing:over,nameOverPrice:ov,minNameW:nameW,rowH:[Math.min(...hs),Math.max(...hs)]}});
 const t=await p.evaluate(async()=>{const i=document.querySelector('section input[type=checkbox]');const s=performance.now();i.click();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return[Math.round(performance.now()-s),i.checked]});
 await p.screenshot({path:`${tag}-${w}.png`});
 await p.locator('section button:has-text("Edit")').first().click();const modal=await p.locator('text=Edit dish').isVisible();
 console.log(tag,w,JSON.stringify(m),'toggle ms/checked',t,'patched',patched,'edit',modal,'imgs',[...imgs].filter(u=>u.includes('unsplash')).map(u=>u.split('?')[1]).join(),'errs',errs.length);await c.close();}
await Promise.all([[320,640],[360,780],[412,900],[640,900],[768,1024],[1280,800]].map(([w,h])=>run(w,h,'http://localhost:3111','after')));
await b.close();
