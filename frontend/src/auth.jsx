import {createContext,useContext,useEffect,useState} from "react";
import {Navigate,useLocation,useNavigate} from "react-router-dom";
import API from "./api";
import "./styles/Account.css";
const Auth=createContext(null);
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    if(!sessionStorage.getItem("mvr-session")){setLoading(false);return;}
    API.get("/api/auth/me").then(r=>{if(active)setUser(r.data);}).catch(e=>{if(active&&e.response?.status===401)sessionStorage.removeItem("mvr-session");}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[]);
  async function signIn(email,password,register){
    const {data}=await API.post("/api/auth/"+(register?"register":"login"),{email,password});
    sessionStorage.setItem("mvr-session",data.token);setUser(data.user);return data.user;
  }
  async function signOut(){
    try{await API.post("/api/auth/logout");}finally{sessionStorage.removeItem("mvr-session");setUser(null);}
  }
  return <Auth.Provider value={{user,loading,signIn,signOut}}>{children}</Auth.Provider>;
}
export const useAuth=()=>useContext(Auth);
export function Protected({admin=false,children}){
  const {user,loading}=useAuth(),location=useLocation();
  if(loading)return <p className="mvr-account">Checking account…</p>;
  if(!user)return <Navigate to="/login" state={{from:location.pathname+location.search}} replace/>;
  if(admin&&user.role!=="admin")return <Navigate to="/" replace/>;
  return children;
}
export function Login(){
  const {signIn,user,loading}=useAuth(),navigate=useNavigate(),location=useLocation();
  const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[register,setRegister]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const requested=location.state?.from;
  const target=typeof requested==="string"&&requested.startsWith("/")&&!requested.startsWith("//")&&!requested.includes("\\")?requested:"/";
  if(loading)return <p className="mvr-account">Checking account…</p>;
  if(user&&!busy)return <Navigate to={user.role==="admin"?"/admin":target} replace/>;
  async function submit(e){
    e.preventDefault();setBusy(true);setError("");
    try{const account=await signIn(email,password,register);navigate(account.role==="admin"?"/admin":target,{replace:true});}
    catch(e){setError(e.response?.data?.message||"Could not connect. Try again.");}finally{setBusy(false);}
  }
  return <main className="mvr-account"><form onSubmit={submit}><h1>MVR Prompts</h1><h2>{register?"Create account":"Login"}</h2><p>Browse for free. Sign in to save your favorite prompts.</p><label>Email<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" required minLength={12} maxLength={128} autoComplete={register?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?"Please wait…":register?"Create account":"Login"}</button><button type="button" onClick={()=>{setRegister(!register);setError("");}}>{register?"Already have an account? Login":"New here? Create account"}</button><button type="button" onClick={()=>navigate("/")}>Continue as guest</button></form></main>;
}
