const test=require("node:test");
const assert=require("node:assert/strict");
const {escapeRegex,categorySlug,validatePrompt,integer,assertId}=require("../utils/validation");
const {searchFilter}=require("../services/promptQueries");
const {normalizePromptFields}=require("../services/promptData");
const {windowKey}=require("../middleware/rateLimit");
test("search treats metacharacters as literal text and covers legacy/new prompt fields",()=>{
  const text="(a+)+[x].*$";
  const escaped=escapeRegex(text);
  assert.equal(new RegExp(escaped).test(text),true);
  assert.equal(new RegExp(escaped).test("aaaaax"),false);
  const filter=searchFilter(text);
  assert.equal(filter.$or.length,7);
  assert.equal(filter.$or[0].Prompt.$regex,escaped);
  assert.throws(()=>searchFilter({$ne:""}));
  assert.throws(()=>searchFilter("x".repeat(121)));
});
test("rejects invalid IDs and pagination; limits bounded",()=>{
  assert.equal(integer("999",24,50),50);
  assert.equal(integer(undefined,24,50),24);
  for(const input of ["0","-1","1x",["2"],{}])assert.throws(()=>integer(input,24,50));
  assert.throws(()=>assertId("bad"));
  assert.equal(assertId("a".repeat(24)),"a".repeat(24));
  assert.equal(categorySlug(" Ganesh Chaturthi "),"ganesh-chaturthi");
});
test("admin writes allowlisted fields and rejects unsafe URLs",()=>{
  const body={Category:["men","men"],mediaType:"image",mediaUrl:"https://media.example/a.jpg",views:999,slug:"override",promptItems:[{title:"One",text:"Create a portrait"}],$set:{views:1}};
  const value=validatePrompt(body);
  assert.deepEqual(value.Category,["men"]);
  assert.equal(value.views,undefined);
  assert.equal(value.slug,undefined);
  assert.equal(value.$set,undefined);
  for(const mediaUrl of ["javascript:alert(1)","data:image/png;foo","https://user:pass@example.com/file"])assert.throws(()=>validatePrompt({...body,mediaUrl}));
  assert.throws(()=>validatePrompt({...body,mediaType:"unknown"}));
  normalizePromptFields(value);
  assert.equal(value.Prompt,"Create a portrait");
  assert.equal(value.promptItems[0].title,"One");
});
test("legacy prompt fields and empty lists remain supported",()=>{
  const body=validatePrompt({Prompt:"one",Prompt2:"two"},true);
  normalizePromptFields(body);
  assert.deepEqual(body.prompts,["one","two"]);
  const empty=validatePrompt({promptItems:[]},true);normalizePromptFields(empty);
  assert.equal(empty.Prompt,"");
});
test("window keys deduplicate by scope, identity and fixed interval",()=>{
  const a=windowKey("view","ip:id",300000,300001);
  assert.equal(a._id,windowKey("view","ip:id",300000,599999)._id);
  assert.notEqual(a._id,windowKey("view","other:id",300000,300001)._id);
  assert.notEqual(a._id,windowKey("view","ip:id",300000,600000)._id);
  assert.equal(a.expiresAt.getTime(),600000);
});
