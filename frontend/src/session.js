// Persist only the server-issued session token, never the user's password.
export const SESSION_KEY="mvr-session";
export const SESSION_EXPIRED="mvr-session-expired";

export function createSessionStore(browser){
  const read=(name)=>{try{return browser[name].getItem(SESSION_KEY);}catch{return null;}};
  const remove=(name)=>{try{browser[name].removeItem(SESSION_KEY);}catch{/* Storage may be blocked. */}};
  function save(token){
    try{
      browser.localStorage.setItem(SESSION_KEY,token);
      remove("sessionStorage");
    }catch{
      // Keep the previous per-tab behavior if persistent storage is unavailable.
      remove("localStorage");
      browser.sessionStorage.setItem(SESSION_KEY,token);
    }
  }
  function get(){
    const persistent=read("localStorage");
    if(persistent){remove("sessionStorage");return persistent;}
    const legacy=read("sessionStorage");
    if(legacy)save(legacy);
    return legacy;
  }
  function clear(expectedToken){
    if(expectedToken!==undefined&&get()!==expectedToken)return false;
    remove("localStorage");
    remove("sessionStorage");
    return true;
  }
  return {get,save,clear};
}

const store=createSessionStore(globalThis.window);
export const getSessionToken=store.get;
export const saveSessionToken=store.save;
export function clearSessionToken(expectedToken){
  if(!store.clear(expectedToken))return false;
  window.dispatchEvent(new Event(SESSION_EXPIRED));
  return true;
}
