import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {fixtures,discover,audit,formStatus,publicUrl,budgetDecision,identifiers,bookingRecord,briefHtml} from "../public/domain.js";
import {handshake} from "../public/network.js";
const load=async file=>JSON.parse(await fs.readFile(new URL("../public/"+file,import.meta.url)));
test("five fixture states, no outbound requests",()=>{
  assert.deepEqual(fixtures.map(p=>audit(discover(p)).status),["WORKING_HANDLER","UNKNOWN_JS","BROKEN","WORKING_HANDLER","UNKNOWN_JS"]);
  assert.deepEqual(fixtures.slice(0,3).map(p=>p.name),["Casa Lumen","Northline Retreat","Studio Solace"]);
});
test("unsafe URLs and malformed profiles fail closed",()=>{
  for(const url of ["http://real.org","https://127.1","https://2130706433","https://[::1]","https://foo.local","https://user@real.org","https://real.org:444","https://real.org\\@evil.org","file:///etc/passwd","https://localhost"]) assert.throws(()=>publicUrl(url),url);
  assert.throws(()=>discover({...fixtures[0],unexpected:true}));
  assert.throws(()=>discover({...fixtures[0],name:" "}));
});
test("form statuses and placeholder rejects",()=>{
  for(const action of ["#","javascript:void(0)","https://10.0.0.1/","https://example.com/","https://EXAMPLE.COM/x","https://example.com./x","/change-me","https://localhost/x","/bad%ZZ","data:text/html,x"]) assert.equal(formStatus(action,"https://business.org"),"BROKEN",action);
  assert.equal(formStatus("javascript:submit()","https://business.org"),"UNKNOWN_JS");
  assert.equal(formStatus("/contact","https://business.org"),"WORKING_HANDLER");
  assert.equal(formStatus("mailto:hello@business.org","https://business.org"),"WORKING_HANDLER");
  assert.equal(formStatus("mailto:test@example.com","https://business.org"),"BROKEN");
});
test("mailto placeholder domain matching is case-insensitive and preserves local part",()=>{
  for(const action of [
    "mailto:info@example.com",
    "mailto:info@EXAMPLE.COM",
    "mailto:info@Example.com",
    "mailto:Info@EXAMPLE.ORG",
    "mailto:info@sub.Example.Net",
    "mailto:info@EXAMPLE.COM.",
    "mailto:info@Your-Domain.com",
    "mailto:info@clinic.PLACEHOLDER",
    "mailto:hello@business.org,info@EXAMPLE.COM",
    "mailto:test@business.org"
  ]) assert.equal(formStatus(action,"https://business.org"),"BROKEN",action);
  for(const action of [
    "mailto:hello@business.org",
    "mailto:hello@business.org?subject=Book",
    "mailto:Info.Desk@business.org",
    "mailto:hello@business.org,Bookings@clinic.org",
    "mailto:info@my-example.com"
  ]) assert.equal(formStatus(action,"https://business.org"),"WORKING_HANDLER",action);
  const mixed={...fixtures[3],formAction:"mailto:Info.Desk@EXAMPLE.COM"};
  assert.equal(discover(mixed).formAction,"mailto:Info.Desk@EXAMPLE.COM");
  assert.equal(audit(discover(mixed)).status,"BROKEN");
  assert.match(audit(discover(mixed)).evidence,/placeholder host/i);
  const validMixed={...fixtures[3],formAction:"mailto:Info.Desk@business.org"};
  assert.equal(discover(validMixed).formAction,"mailto:Info.Desk@business.org");
  assert.equal(audit(discover(validMixed)).status,"WORKING_HANDLER");
  assert.doesNotMatch(audit(discover(validMixed)).evidence,/placeholder host/i);
});
test("discovery keeps RFC 2606 example URLs while audit explains placeholder host classification",()=>{
  const relativeExample=discover({
    name:"Example Domain Clinic",
    url:"https://example.com",
    language:"EN",
    mobile:true,
    clearCTA:true,
    formAction:"/booking"
  });
  assert.equal(relativeExample.url,"https://example.com/");
  const relativeAudit=audit(relativeExample);
  assert.equal(relativeAudit.status,"BROKEN");
  assert.equal(relativeAudit.score,1);
  assert.match(relativeAudit.evidence,/placeholder host/i);
  const externalAction=discover({
    name:"Example Domain Clinic",
    url:"https://example.com",
    language:"EN",
    mobile:true,
    clearCTA:true,
    formAction:"https://business.org/booking"
  });
  const externalAudit=audit(externalAction);
  assert.equal(externalAudit.status,"WORKING_HANDLER");
  assert.equal(externalAudit.score,0);
  assert.doesNotMatch(externalAudit.evidence,/placeholder host/i);
});
test("cap, retry, and replay decision",()=>{
  assert.equal(budgetDecision(null,1),"RESERVED");
  assert.equal(budgetDecision(null,2),"CAP_REJECTED");
  assert.equal(budgetDecision({status:"DEAD_LETTER"},2),"RETRY");
  assert.equal(budgetDecision({status:"DEAD_LETTER"},2,true),"REPLAY");
  assert.equal(budgetDecision({status:"HUMAN_HANDOFF"},2),"REPLAY");
});
test("tenant hashing and stable trigger",async()=>{
  const profile=discover(fixtures[0]);
  const a=await identifiers(profile,"1");
  assert.match(a.tenantHash,/^[a-f0-9]{64}$/);
  assert.deepEqual(a,await identifiers(profile,"1"));
  assert.notEqual(a.id,(await identifiers(profile,"2")).id);
  const rec=bookingRecord({...a,day:"2026-12-22",profile,trigger:"1",outage:true,auditResult:audit(profile)});
  assert.equal(rec.status,"DEAD_LETTER");
  assert.equal(rec.language,"ES");
  assert.match(rec.updatedAt,/^\d{4}-\d{2}-\d{2}T/);
  assert.equal(rec.updatedAt,rec.createdAt);
  const retried=bookingRecord({...a,day:rec.day,profile,trigger:"1",outage:false,auditResult:audit(profile),existing:rec});
  assert.equal(retried.attempt,2);
  assert.equal(retried.createdAt,rec.createdAt);
  assert.ok(retried.updatedAt>=rec.updatedAt);
});
test("HTML brief escapes supplied content",()=>{
  const payload='<script>alert("x")</script>';
  const profile={...discover(fixtures[4]),name:payload,formAction:payload};
  const result={profile,audit:audit(profile),decision:"CAP_REJECTED",count:2,cap:2,receipt:null,trace:[{from:payload,to:payload,message:payload}]};
  const html=briefHtml(result);
  assert.match(html,/<html lang="es">/);
  assert.match(html,/&lt;script&gt;/);
  assert.ok(!html.includes("<script>"));
  assert.match(html,/No se devolvió un recibo/);
  assert.match(html,/Prioridades y próximos pasos/);
  assert.match(html,/@media print/);
});
test("real graph handshake and rejection of altered graph",async()=>{
  const [m,l,g]=await Promise.all([load("agent-manifest.json"),load("links.json"),load("lead_hub.network.json")]);
  assert.equal(handshake(m,l,g).length,4);
  const bad=structuredClone(g);bad.tools[0].tools.push("missing");
  assert.throws(()=>handshake(m,l,bad));
  const cyclic=structuredClone(g);cyclic.tools[3].tools.push("discovery_scout");
  assert.throws(()=>handshake(m,l,cyclic));
  const wrong=structuredClone(m);wrong.actions.agentTools=[];
  assert.throws(()=>handshake(wrong,l,g));
});

test("discovery aliases and copies are consistent",async()=>{
  const manifest=await load("agent-manifest.json");
  assert.deepEqual(manifest.linking.exports[0].aliases,["lead_hub","discovery_scout"]);
  assert.deepEqual(await load(".well-known/nsdeploy.json"),manifest.linking);
  assert.deepEqual(await load(".well-known/nsdeploy-agent.json"),manifest.agent_mcp);
  assert.deepEqual(await load("agent-mcp.json"),manifest.agent_mcp);
  assert.equal(manifest.agent_mcp.available,false);
});
