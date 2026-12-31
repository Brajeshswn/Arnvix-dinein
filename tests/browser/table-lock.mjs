import { chromium } from "playwright-core"; import { execSync } from "child_process";
const sql=(q)=>execSync(`psql -h /tmp/pg -p 5544 -U postgres -d t4 -At`,{input:q}).toString().trim();
const U="http://localhost:3100"; const out=[]; const ok=(n,c,g="")=>{out.push(!!c);console.log(c?"pass":"FAIL",n,c?"":g)};
sql(`delete from bills where status='open' or opened_at>now()-interval '1 day'; delete from orders where created_at>now()-interval '1 day'; update dining_tables set status='free'; delete from private.rate_limits;`);
const [tok,tid]=sql("select qr_token,id from dining_tables order by sort limit 1").split("|"); const code=()=>sql(`select visit_code from dining_tables where id='${tid}'`);
const br=await chromium.launch({executablePath:"/usr/bin/google-chrome",args:["--no-sandbox"]});
const login=async(role,vp)=>{const c=await br.newContext({viewport:vp||{width:1280,height:900}});const p=await c.newPage();p.setDefaultTimeout(8000);p.on("dialog",d=>d.accept());p.on("pageerror",e=>console.log("pageerror",e.message));await p.goto(U+"/login");await p.fill('input[type=email]',role+"@example.com");await p.fill('input[type=password]',"Demo@1234");await p.click('button:has-text("Sign in")');await p.waitForURL(/admin|onboard/);await p.goto(U+(role==="kitchen"?"/admin/kitchen":"/admin/floor"));return p};
const guest=async()=>{const c=await br.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true});const p=await c.newPage();p.setDefaultTimeout(8000);p.on("pageerror",e=>console.log("pageerror",e.message));await p.goto(U+"/t/"+tok);await p.waitForSelector("text=Starters");return p};
const addOpen=async(p)=>{await p.click('button:has-text("Menu")').catch(()=>{});await p.locator('button:text-is("ADD")').first().click();await p.click('text=View cart')};
// switch off
let g=await guest(); await addOpen(g); ok("no code box",await g.locator("#table-code").count()===0); await g.click('button:text-is("Close")').catch(()=>{});
await g.click('button:has-text("Place order")'); await g.waitForSelector("text=KOT #"); ok("off: order placed",true);
// waiter floor: cancel from floor, table frees
let w=await login("waiter"); await w.waitForSelector("text=Floor & Billing"); 
await w.locator('button:has-text("T1")').first().click(); await w.click('aside.fixed >> button:text-is("Cancel")'); await w.waitForSelector("text=No orders on this table");
ok("waiter cancels on Floor, table free",sql(`select status from dining_tables where id='${tid}'`)==="free"); 
await g.waitForTimeout(5500); ok("guest sees Cancelled",await g.locator("text=Cancelled").count()>0);
g=await guest(); let o=await login("owner");
for(let n=0;n<2;n++){ await addOpen(g); await g.click('button:has-text("Place order")'); await g.waitForSelector("text=KOT #"); for(let i=0;i<10&&sql(`select count(*) from orders where table_id='${tid}' and status<>'cancelled' and created_at>now()-interval '5 minutes'`)!==String(n+1);i++)await g.waitForTimeout(300);} ok("two orders placed",true);
// table lock: friend + outsider phones
const T="Table T1 is occupied"; await g.waitForTimeout(400);
let f=await guest(), x=await guest(); await f.waitForSelector("text="+T); await x.waitForSelector("text="+T);
await f.screenshot({path:"/tmp/lock-occupied.png"});
ok("locked phone: no call waiter",await x.locator("text=Call waiter").count()===0); ok("locked phone: no ADD buttons",await x.locator('button:text-is("ADD")').count()===0);
await x.click('button:has-text("My orders")'); ok("locked phone: no bill",await x.locator("text=KOT #").count()===0&&await x.locator("text=Your running bill").count()===0);
await f.click('button:has-text("Ask to join")'); await f.waitForSelector("text=Please enter your name"); await f.fill('input[placeholder="Your name"]',"Ravi"); await f.click('button:has-text("Ask to join")'); await f.waitForSelector("text=Your request is sent");
await x.fill('input[placeholder="Your name"]',"Stranger"); await x.click('button:has-text("Ask to join")'); await x.waitForSelector("text=Your request is sent");
await g.waitForSelector("text=wants to join Table T1"); await g.waitForSelector("text=Stranger"); await g.evaluate(()=>scrollTo(0,0)); await g.screenshot({path:"/tmp/lock-allow.png"});
const card=(n)=>g.locator("div.border-brand-500",{hasText:n+" wants to join"}); await card("Ravi").locator('button:text-is("Allow")').click(); await g.waitForSelector("text=Ravi can now order"); await card("Stranger").locator('button:text-is("Deny")').click(); 
await x.waitForSelector("text=was not allowed"); ok("denied phone is told",true); await f.waitForSelector("text="+T,{state:"detached"}); await addOpen(f); await f.click('button:has-text("Place order")'); await f.waitForSelector("text=KOT #"); {const v=sql(`select count(distinct bill_id)||'/'||count(*) from orders o join bills b on b.id=o.bill_id and b.status='open' where o.table_id='${tid}'`); ok("allowed friend orders",v==="1/3",v);}
await g.click('button:has-text("My orders")'); await g.waitForSelector("text=You denied Stranger"); ok("deny can be undone",true); ok("reload keeps the table",(await g.reload(),await g.waitForSelector("text=ADD"),await g.waitForTimeout(800),await g.locator("text="+T).count()===0));
await w.reload(); await w.waitForSelector("text=🔒"); await w.locator('button:has-text("T1")').first().click(); await w.waitForSelector("text=Locked to 2 phones"); await w.screenshot({path:"/tmp/lock-floor.png"});
await w.click('button:has-text("Release table")'); await w.waitForSelector("text=Table released"); await w.waitForSelector("text=Locked to",{state:"detached"}); await x.waitForSelector("text="+T,{state:"detached"}); ok("staff release opens the table",true);
await g.waitForTimeout(300); await addOpen(g); await g.click('button:has-text("Place order")'); await g.waitForTimeout(1500); await x.waitForSelector("text="+T); ok("next order locks it again",true);
await x.click("text=Demo only: release"); await x.waitForSelector("text="+T,{state:"detached"}); ok("demo visitor can start fresh",true);
sql(`update orders set status='cancelled' where id in (select id from orders where table_id='${tid}' and status<>'cancelled' order by created_at desc limit 2)`);
await g.goto(U+"/t/"+tok); await g.click('button:has-text("My orders")'); 
// kitchen ready → owner cancel
sql(`update orders set status='ready' where table_id='${tid}' and status='accepted'`);
let k=await login("kitchen"); await k.waitForSelector("text=Ready to serve"); await k.waitForTimeout(600); ok("kitchen: no cancel on ready",await k.locator('button[title=Cancel]').count()===0);
await o.goto(U+"/admin/kitchen"); await o.waitForSelector('button[title=Cancel]'); ok("owner: cancel on ready",await o.locator('button[title=Cancel]').count()===2); await o.locator('button[title=Cancel]').first().click(); await o.waitForTimeout(600); ok("one cancelled",sql(`select count(*) from orders where table_id='${tid}' and status='ready'`)==="1");
// settle
await w.reload(); await w.locator('button:has-text("T1")').first().click(); await w.waitForSelector("text=not served yet"); await w.locator("text=not served yet").scrollIntoViewIfNeeded(); await w.screenshot({path:"/tmp/e2e-bill-blocked.png"}); ok("no bill buttons before serving",await w.locator('aside.fixed >> button:text-is("Cash")').count()===0&&await w.locator('text=Print pre-bill').count()===0);
await g.waitForTimeout(5200); ok("guest can't pay before serving",await g.locator("text=You can pay once all your items are served").count()===1&&await g.locator('button:has-text("with UPI (demo)")').count()===0);
await w.click('aside.fixed >> button:text-is("Served")'); await w.waitForSelector('aside.fixed >> button:text-is("Cash")'); ok("bill appears once served",true); await g.waitForTimeout(5200); ok("guest can pay once served",await g.locator('button:has-text("with UPI (demo)")').count()===1);
await w.screenshot({path:"/tmp/e2e-bill-ready.png"}); await w.click('aside.fixed >> button:text-is("Cash")'); await w.waitForSelector("text=Paid"); ok("bill settled",sql(`select status from dining_tables where id='${tid}'`)==="free");
console.log(out.filter(Boolean).length+"/"+out.length); await br.close();
