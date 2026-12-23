import {createContext,useContext,useEffect,useState} from "react";
import {Navigate,useLocation,useNavigate,Link} from "react-router-dom";
import API from "./api";
import { LogOut, Eye, EyeOff, ArrowLeft, Mail } from "lucide-react";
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
  async function completeSignup(email,challenge,otp){
    const {data}=await API.post("/api/auth/verify-registration",{email,challenge,otp});
    sessionStorage.setItem("mvr-session",data.token);setUser(data.user);return data.user;
  }
  async function signOut(){
    try { await API.post("/api/auth/logout"); }
    catch (error) { if (error.response?.status !== 401) throw error; }
    sessionStorage.removeItem("mvr-session");
    setUser(null);
  }
  return <Auth.Provider value={{user,loading,signIn,completeSignup,signOut}}>{children}</Auth.Provider>;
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
  const {signIn,completeSignup,user,loading}=useAuth(),navigate=useNavigate(),location=useLocation();
  const [email,setEmail]=useState(typeof location.state?.email==="string"?location.state.email:""),[password,setPassword]=useState(""),[register,setRegister]=useState(location.state?.signup===true);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[showPassword,setShowPassword]=useState(false),[notice,setNotice]=useState(""),[unverified,setUnverified]=useState(false);
  const [challenge,setChallenge]=useState(""),[otp,setOtp]=useState(""),[deadline,setDeadline]=useState(0),[clock,setClock]=useState(()=>Date.now());
  const requested=location.state?.from;
  const target=typeof requested==="string"&&requested.startsWith("/")&&!requested.startsWith("//")&&!requested.includes("\\")?requested:"/";
  const seconds=Math.max(0,Math.ceil((deadline-clock)/1000));
  useEffect(()=>{
    if(!challenge||seconds===0)return;
    const timer=window.setInterval(()=>setClock(Date.now()),1000);
    return()=>window.clearInterval(timer);
  },[challenge,seconds]);
  function startCooldown(value=60){const now=Date.now();setClock(now);setDeadline(now+value*1000);}
  function switchMode(signup){
    setRegister(signup);setChallenge("");setOtp("");setPassword("");setShowPassword(false);
    setError("");setNotice("");setUnverified(false);setDeadline(0);
  }
  if(loading)return <p className="mvr-account">Checking account…</p>;
  if(user&&!busy)return <Navigate to={user.role==="admin"?"/admin":target} replace/>;
  async function submit(e){
    e.preventDefault();setBusy(true);setError("");setNotice("");setUnverified(false);
    try{
      if(challenge){
        await completeSignup(email,challenge,otp);navigate(target,{replace:true});return;
      }
      if(register){
        const {data}=await API.post("/api/auth/register",{email,password});
        if(typeof data.challenge!=="string"||!data.challenge)throw new Error("Signup unavailable");
        setChallenge(data.challenge);setNotice(data.message);setPassword("");setShowPassword(false);setOtp("");startCooldown(data.resendAfter??60);return;
      }
      const account=await signIn(email,password);navigate(account.role==="admin"?"/admin":target,{replace:true});
    }catch(e){setError(e.response?.data?.message||"Could not connect. Try again.");setUnverified(e.response?.data?.code==="EMAIL_UNVERIFIED");}finally{setBusy(false);}
  }
  async function resend(){
    if(busy||seconds>0)return;
    setBusy(true);setError("");setNotice("");
    try{
      const {data}=await API.post("/api/auth/resend-verification",{email,challenge});
      setNotice(data.message);setOtp("");startCooldown(data.resendAfter??60);
    }catch(e){
      setError(e.response?.data?.message||"Could not resend. Try again.");
      if(e.response?.status===429)startCooldown(60);
    }finally{setBusy(false);}
  }
  return (
    <main className="mvr-login-shell">
      <section className="mvr-login-card">
        <button type="button" className="mvr-back" disabled={busy} onClick={()=>challenge?switchMode(true):navigate("/")}><ArrowLeft size={17}/> {challenge?"Back to signup":"Back to explore"}</button>
        <div className="mvr-brand">MVR<span> PROMPTS</span></div>
        {register&&<div className="mvr-signup-steps"><span className={!challenge?"current":"complete"}>1. Account details</span><span className={challenge?"current":""}>2. Verify email</span></div>}
        {challenge&&<div className="mvr-recovery-icon"><Mail size={28}/></div>}
        <div className="mvr-login-heading"><h1>{challenge?"Enter verification code":register?"Create your account":"Welcome back"}</h1><p>{challenge?"Check your inbox for the 6-digit code.":register?"Enter your email and choose a password to get started.":"Save your favorite AI prompts and find inspiration whenever you need it."}</p></div>
        <form className="mvr-login-form" onSubmit={submit}>
          {challenge?<>
            <div className="mvr-otp-address"><span className="mvr-email-hint">Verification email</span><strong>{email}</strong><button type="button" disabled={busy} className="mvr-retry" onClick={()=>switchMode(true)}>Change details</button></div>
            <label>Verification code<input className="mvr-otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={e=>setOtp(e.target.value.replace(/[^0-9]/g,"").slice(0,6))} disabled={busy}/></label>
            <p className="mvr-email-hint">Keep this screen open. The code expires in 10 minutes. Do not share it with anyone.</p>
          </>:<>
            <label>Email address<input type="email" placeholder="you@example.com" required autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>
            <label>Password<div className="mvr-password-field"><input type={showPassword?"text":"password"} placeholder="At least 8 characters" required minLength={8} maxLength={128} autoComplete={register?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} aria-pressed={showPassword} disabled={busy} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div></label>
            {!register&&<Link className="mvr-recovery-link" to="/forgot-password" state={{email}}>Forgot password?</Link>}
            {register&&<p className="mvr-email-hint">We will email you a one-time code. Enter it here to verify your email and sign in automatically.</p>}
          </>}
          {notice&&<p className="mvr-success" role="status">{notice}</p>}
          {error&&<p className="mvr-error" role="alert">{error}</p>}
          {unverified&&<button className="mvr-guest" type="button" disabled={busy} onClick={()=>switchMode(true)}>Verify email and complete signup</button>}
          <button className="mvr-primary" disabled={busy||Boolean(challenge&&otp.length!==6)}>{busy?"Please wait…":challenge?"Verify & log in":register?"Send verification code":"Log in"}</button>
        </form>
        {challenge?<div className="mvr-otp-resend"><p>Didn't receive a code? Check your spam folder.</p><button className="mvr-retry" type="button" disabled={busy||seconds>0} onClick={resend}>{seconds>0?"Resend code in "+seconds+"s":"Resend code"}</button></div>:<p className="mvr-switch">{register?"Already have an account?":"New to MVR Prompts?"} <button type="button" disabled={busy} onClick={()=>switchMode(!register)}>{register?"Log in":"Sign up"}</button></p>}
        {!register&&<button className="mvr-recovery-link mvr-centered mvr-verify-link" type="button" disabled={busy} onClick={()=>switchMode(true)}>Need to verify your email?</button>}
        <div className="mvr-divider"><span>or</span></div>
        <button className="mvr-guest" type="button" disabled={busy} onClick={()=>navigate("/")}>Continue as guest</button>
      </section>
    </main>
  );
}
