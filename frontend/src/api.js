import axios from "axios";
const API=axios.create({baseURL:import.meta.env.VITE_API_URL,timeout:15000});
API.interceptors.request.use(config=>{
  const token=sessionStorage.getItem("mvr-session");
  if(token)config.headers.Authorization="Bearer "+token;
  return config;
});
API.interceptors.response.use(response=>response,error=>{
  const token=sessionStorage.getItem("mvr-session");
  if(error.response?.status===401&&token&&error.config?.headers?.Authorization==="Bearer "+token){sessionStorage.removeItem("mvr-session");window.dispatchEvent(new Event("mvr-session-expired"));}
  return Promise.reject(error);
});
export default API;
