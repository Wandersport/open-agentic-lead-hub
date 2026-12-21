import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const remote=[];
  await page.route("**/*",route=>{
    if(new URL(route.request().url()).origin!=="http://127.0.0.1:8787"){remote.push(route.request().url());return route.abort();}
    return route.continue();
  });
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:8787/");
  await page.locator("#assistant-status").filter({hasText:"Optional chat ready"}).waitFor();
  async function click(id,state) {
    await page.locator(id).click();
    await page.locator("#state").filter({hasText:state}).waitFor();
  }
  await click("#run","RESERVED");
  await click("#duplicate","REPLAY");
  assert.equal(await page.locator("#slots").textContent(),"1 / 2");
  await click("#outage","RESERVED");
  assert.match(await page.locator("#output").textContent(),/DEAD_LETTER/);
  await click("#duplicate","REPLAY");
  assert.match(await page.locator("#output").textContent(),/DEAD_LETTER · Attempt 1/);
  await page.reload();
  await click("#recover","RETRY");
  assert.match(await page.locator("#output").textContent(),/HUMAN_HANDOFF · Attempt 2/);
  await click("#cap","CAP_REJECTED");
  assert.equal(await page.locator("#slots").textContent(),"2 / 2");
  const download=page.waitForEvent("download");
  await page.locator("#json").click();
  assert.equal((await download).suggestedFilename(),"lead-receipt.json");
  const downloadHtml=page.waitForEvent("download");
  await page.locator("#html").click();
  assert.equal((await downloadHtml).suggestedFilename(),"lead-brief.html");
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator("#theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
  assert.deepEqual(errors,[]);
  assert.deepEqual(remote,[]);
  // New context: concurrent distinct submissions cannot exceed two slots.
  const second=await browser.newPage();
  await second.goto("http://127.0.0.1:8787/");
  const result=await second.evaluate(async()=>{
    const {runNetwork}=await import("./network.js");
    const {fixtures}=await import("./domain.js");
    const args=i=>({profile:fixtures[0],trigger:"parallel-"+i,outage:false});
    return Promise.all([0,1,2,3].map(i=>runNetwork(args(i))));
  });
  assert.equal(result.filter(r=>r.decision==="RESERVED").length,2);
  assert.equal(result.filter(r=>r.decision==="CAP_REJECTED").length,2);
  const duplicate=await second.evaluate(async()=>{
    const {runNetwork}=await import("./network.js");
    const {fixtures}=await import("./domain.js");
    return runNetwork({profile:fixtures[0],trigger:"parallel-0",outage:false});
  });
  assert.ok(["REPLAY","CAP_REJECTED"].includes(duplicate.decision));
  const reserved=result.find(r=>r.decision==="RESERVED");
  const conflict=await second.evaluate(async prior=>{
    const {runNetwork}=await import("./network.js");
    const {fixtures}=await import("./domain.js");
    return runNetwork({profile:{...fixtures[0],name:"Changed payload"},trigger:prior.trigger,outage:false});
  },reserved.receipt);
  assert.equal(conflict.decision,"TRIGGER_CONFLICT");
  console.log("Browser lifecycle, download, mobile, theme, outbound isolation and concurrent cap passed.");
} finally {await browser.close();}
