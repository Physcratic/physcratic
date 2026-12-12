import assert from "node:assert/strict";
import { test } from "node:test";
import { rankingPreferenceHandler } from "./rankings-preference-handler";

test("ranking publication requires an explicit, same-account, verified, same-origin change", async () => {
  const request = (body: unknown, account="owner") => new Request("https://example.invalid/api/rankings/preference", {
    method:"POST", headers:{"content-type":"application/json","X-Rankings-Account":account},body:JSON.stringify(body),
  });
  const change = {action:"publish",consentVersion:1,handle:"player_one"};
  let saved = 0;
  const defaults = {origin:()=>true,user:async()=>({id:"owner",emailVerified:true}),installed:async()=>true,
    reserve:async()=>true,read:async()=>({handle:null}),save:async()=>{saved++;return {handle:"player_one"};}};
  const enabled = async (patch = {}, body:unknown=change, account="owner") =>
    rankingPreferenceHandler(()=>true, async()=>({...defaults,...patch}))(request(body,account));
  assert.equal((await rankingPreferenceHandler(()=>false,async()=>{throw Error("Unexpected dependency load");})(request(change))).status,404);
  assert.equal((await enabled({origin:()=>false})).status,403);
  assert.equal((await enabled({user:async()=>null})).status,401);
  assert.equal((await enabled({user:async()=>({id:"owner",emailVerified:false})})).status,403);
  assert.equal((await enabled({},change,"other")).status,409);
  assert.equal((await enabled({installed:async()=>false})).status,503);
  const limited=await enabled({reserve:async()=>false});
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get("retry-after"),"60");
  assert.equal((await enabled({}, {...change,consentVersion:2})).status,400);
  assert.equal((await enabled({}, {...change,userId:"other"})).status,400);
  assert.equal((await enabled({}, {...change,handle:"support"})).status,400);
  assert.equal(saved,0);
  assert.equal((await enabled()).status,200);
  assert.equal((await enabled({}, {action:"withdraw"})).status,200);
  assert.equal(saved,2);
});
