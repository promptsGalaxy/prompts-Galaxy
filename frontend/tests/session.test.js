import {test} from "node:test";
import assert from "node:assert/strict";
import {createSessionStore,SESSION_KEY} from "../src/session.js";

function storage(){
  const values=new Map();
  return {
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key)
  };
}
function browser(localStorage=storage(),sessionStorage=storage()){
  return {localStorage,sessionStorage};
}
test("session remains available after closing and reopening the browser",()=>{
  const first=browser();
  createSessionStore(first).save("server-issued-token");
  assert.equal(first.sessionStorage.getItem(SESSION_KEY),null);
  const reopened=browser(first.localStorage);
  assert.equal(createSessionStore(reopened).get(),"server-issued-token");
});
test("existing per-tab sessions migrate to persistent storage",()=>{
  const first=browser();
  first.sessionStorage.setItem(SESSION_KEY,"legacy-token");
  assert.equal(createSessionStore(first).get(),"legacy-token");
  assert.equal(first.localStorage.getItem(SESSION_KEY),"legacy-token");
  assert.equal(first.sessionStorage.getItem(SESSION_KEY),null);
});
test("persistent session takes priority over the legacy token",()=>{
  const first=browser();
  first.localStorage.setItem(SESSION_KEY,"current");
  first.sessionStorage.setItem(SESSION_KEY,"old");
  assert.equal(createSessionStore(first).get(),"current");
  assert.equal(first.sessionStorage.getItem(SESSION_KEY),null);
});
test("logout or invalidation removes tokens from both storage locations",()=>{
  const first=browser();
  const session=createSessionStore(first);
  session.save("current");
  first.sessionStorage.setItem(SESSION_KEY,"old");
  assert.equal(session.clear(),true);
  assert.equal(first.localStorage.getItem(SESSION_KEY),null);
  assert.equal(first.sessionStorage.getItem(SESSION_KEY),null);
  assert.equal(createSessionStore(browser(first.localStorage)).get(),null);
});
test("a stale unauthorized response cannot remove a newer login",()=>{
  const session=createSessionStore(browser());
  session.save("old");
  session.save("new");
  assert.equal(session.clear("old"),false);
  assert.equal(session.get(),"new");
  assert.equal(session.clear("new"),true);
  assert.equal(session.get(),null);
});
test("another tab reads the shared session and detects its removal",()=>{
  const first=browser();
  const firstSession=createSessionStore(first);
  const secondSession=createSessionStore(browser(first.localStorage));
  firstSession.save("shared");
  assert.equal(secondSession.get(),"shared");
  firstSession.clear();
  assert.equal(secondSession.get(),null);
});
test("blocked localStorage falls back to the current tab only",()=>{
  const unavailable={
    getItem(){throw Error("blocked");},
    setItem(){throw Error("blocked");},
    removeItem(){throw Error("blocked");}
  };
  const first=browser(unavailable);
  const session=createSessionStore(first);
  session.save("temporary");
  assert.equal(session.get(),"temporary");
  assert.equal(createSessionStore(browser(unavailable)).get(),null);
  session.clear();
  assert.equal(session.get(),null);
});
