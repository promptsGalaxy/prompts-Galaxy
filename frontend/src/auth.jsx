import {createContext,useContext,useEffect,useState} from "react";
import {Navigate,useLocation,useNavigate,Link} from "react-router-dom";
import API from "./api";
import { LogOut, Eye, EyeOff, ArrowLeft } from "lucide-react";
import "./styles/Account.css";
const Auth=createContext(null);
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset request state when the resource changes.
    if(!sessionStorage.getItem("mvr-session")){setLoading(false);return;}
    API.get("/api/auth/me").then(r=>{if(active)setUser(r.data);}).catch(e=>{if(active&&e.response?.status===401)sessionStorage.removeItem("mvr-session");}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{const expire=()=>setUser(null);window.addEventListener("mvr-session-expired",expire);return()=>window.removeEventListener("mvr-session-expired",expire);},[]);
  async function signIn(email,password){
    const {data}=await API.post("/api/auth/login",{email,password});
    sessionStorage.setItem("mvr-session",data.token);setUser(data.user);return data.user;
  }
  async function signOut(){
    try { await API.post("/api/auth/logout"); }
    catch (error) { if (error.response?.status !== 401) throw error; }
    sessionStorage.removeItem("mvr-session");
    setUser(null);
  }
  return <Auth.Provider value={{user,loading,signIn,signOut}}>{children}</Auth.Provider>;
}
// eslint-disable-next-line react-refresh/only-export-components -- The auth hook shares this provider context.
export const useAuth=()=>useContext(Auth);
export function LogoutButton(){
  const {signOut}=useAuth(), navigate=useNavigate();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function logout(){
    setBusy(true);setError("");
    try{await signOut();navigate("/",{replace:true});}
    catch{setError("Could not log out. Please check your connection and try again.");setBusy(false);}
  }
  return <div className="mvr-logout-wrap"><button className="mvr-logout" type="button" disabled={busy} onClick={logout}><LogOut size={18}/>{busy?"Logging out…":"Log out"}</button>{error&&<p className="mvr-error" role="alert">{error}</p>}</div>;
}
export function Protected({admin=false,children}){
  const {user,loading}=useAuth(),location=useLocation();
  if(loading)return <p className="mvr-account">Checking account…</p>;
  if(!user)return <Navigate to="/login" state={{from:location.pathname+location.search}} replace/>;
  if(admin&&user.role!=="admin")return <Navigate to="/" replace/>;
  return children;
}
export function Login(){
  const {signIn,user,loading}=useAuth(),navigate=useNavigate(),location=useLocation();
  const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[register,setRegister]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false),[showPassword,setShowPassword]=useState(false);
  const [notice,setNotice]=useState(""),[unverified,setUnverified]=useState(false);
  const requested=location.state?.from;
  const target=typeof requested==="string"&&requested.startsWith("/")&&!requested.startsWith("//")&&!requested.includes("\\")?requested:"/";
  if(loading)return <p className="mvr-account">Checking account…</p>;
  if(user&&!busy)return <Navigate to={user.role==="admin"?"/admin":target} replace/>;
  async function submit(e){
    e.preventDefault();setBusy(true);setError("");setNotice("");setUnverified(false);
    try{
      if(register){const {data}=await API.post("/api/auth/register",{email});setNotice(data.message);setPassword("");return;}
      const account=await signIn(email,password);navigate(account.role==="admin"?"/admin":target,{replace:true});
    }catch(e){setError(e.response?.data?.message||"Could not connect. Try again.");setUnverified(e.response?.data?.code==="EMAIL_UNVERIFIED");}finally{setBusy(false);}
  }
  return (
    <main className="mvr-login-shell">
      <section className="mvr-login-card">
        <button type="button" className="mvr-back" onClick={()=>navigate("/")}><ArrowLeft size={17}/> Back to explore</button>
        <div className="mvr-brand">MVR<span> PROMPTS</span></div>
        <div className="mvr-login-heading"><span className="mvr-eyebrow">YOUR CREATIVE SPACE</span><h1>{register?"Create your account":"Welcome back"}</h1><p>Save your favorite AI prompts and find inspiration whenever you need it.</p></div>
        <form className="mvr-login-form" onSubmit={submit}>
          <label>Email address<input type="email" placeholder="you@example.com" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
          {!register&&<label>Password<div className="mvr-password-field"><input type={showPassword?"text":"password"} placeholder="At least 8 characters" required minLength={8} maxLength={128} autoComplete={register?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div></label>}
          {!register&&<Link className="mvr-recovery-link" to="/forgot-password" state={{email}}>Forgot password?</Link>}
          {register&&<p className="mvr-email-hint">We will email you a secure link to verify your address and create your password.</p>}
          {notice&&<p className="mvr-success" role="status">{notice}</p>}
          {unverified&&<Link className="mvr-recovery-link" to="/resend-verification" state={{email}}>Resend verification email</Link>}
          {error&&<p className="mvr-error" role="alert">{error}</p>}
          <button className="mvr-primary" disabled={busy}>{busy?"Please wait…":register?"Send verification email":"Log in"}</button>
        </form>
        <p className="mvr-switch">{register?"Already have an account?":"New to MVR Prompts?"} <button type="button" onClick={()=>{setRegister(!register);setError("");setNotice("");setUnverified(false);}}>{register?"Log in":"Sign up"}</button></p>
        <Link className="mvr-recovery-link mvr-centered" to="/resend-verification" state={{email}}>Need to verify your email?</Link>
        <div className="mvr-divider"><span>or</span></div>
        <button className="mvr-guest" type="button" onClick={()=>navigate("/")}>Continue as guest</button>
      </section>
    </main>
  );
}
