import axios from "axios";
import {getSessionToken,clearSessionToken} from "./session";
import {retryRead} from "./utils/retryRead";
const API=axios.create({baseURL:import.meta.env.VITE_API_URL,timeout:30000});
API.interceptors.request.use(config=>{
  // Public feed/search/ad reads do not require an Authorization preflight.
  if(config.publicRead)return config;
  const token=getSessionToken();
  if(token)config.headers.Authorization="Bearer "+token;
  return config;
});
API.interceptors.response.use(response=>response,error=>{
  const token=getSessionToken();
  if(error.response?.status===401&&token&&error.config?.headers?.Authorization==="Bearer "+token)clearSessionToken(token);
  return Promise.reject(error);
});
// Use this only for existing public GET endpoints. Signed-in/admin calls
// continue through the normal authenticated client without automatic retries.
export function getPublicWithRetry(endpoint, config={}) {
  return retryRead(() => API.get(endpoint,{...config,publicRead:true}), {signal:config.signal});
}
export default API;
