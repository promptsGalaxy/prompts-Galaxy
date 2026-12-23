import axios from "axios";
import {getSessionToken,clearSessionToken} from "./session";
const API=axios.create({baseURL:import.meta.env.VITE_API_URL,timeout:15000});
API.interceptors.request.use(config=>{
  const token=getSessionToken();
  if(token)config.headers.Authorization="Bearer "+token;
  return config;
});
API.interceptors.response.use(response=>response,error=>{
  const token=getSessionToken();
  if(error.response?.status===401&&token&&error.config?.headers?.Authorization==="Bearer "+token)clearSessionToken(token);
  return Promise.reject(error);
});
export default API;
