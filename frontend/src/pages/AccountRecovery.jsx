import {useState} from "react";
import {Link,useLocation} from "react-router-dom";
import {Mail,KeyRound,CheckCircle2,ArrowLeft,Eye,EyeOff} from "lucide-react";
import API from "../api";
const options={
  forgot:{title:"Forgot your password?",description:"Enter your email and we will send you a secure password reset link.",action:"Send reset link",path:"forgot-password",complete:false},
  resend:{title:"Verify your email",description:"Request a new verification email to activate your account.",action:"Send verification email",path:"resend-verification",complete:false},
  verify:{title:"Activate your account",description:"Confirm your email by choosing a secure password.",action:"Verify & set password",path:"verify-email",complete:true},
  reset:{title:"Create a new password",description:"Choose a new password for your MVR Prompts account.",action:"Reset password",path:"reset-password",complete:true}
};
export default function AccountRecovery({mode}){
  const config=options[mode],location=useLocation();
  const [email,setEmail]=useState(typeof location.state?.email==="string"?location.state.email:"");
  const [token]=useState(()=>new URLSearchParams(location.hash.slice(1)).get("token")||"");
  const [password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
  const invalidLink=config.complete&&!/^[a-f0-9]{64}$/.test(token);
  async function submit(e){
    e.preventDefault();setError("");
    if(config.complete&&password!==confirm){setError("Passwords do not match.");return;}
    setBusy(true);
    try{
      const {data}=await API.post("/api/auth/"+config.path,config.complete?{token,password}:{email});
      setSuccess(data.message);setPassword("");setConfirm("");
      if(config.complete){
        sessionStorage.removeItem("mvr-session");
        window.history.replaceState(window.history.state,"",location.pathname);
      }
    }catch(e){setError(e.response?.data?.message||"Could not connect. Please try again.");}
    finally{setBusy(false);}
  }
  return <main className="mvr-login-shell"><section className="mvr-login-card">
    <Link className="mvr-back" to="/login"><ArrowLeft size={17}/> Back to login</Link>
    <div className="mvr-brand">MVR<span> PROMPTS</span></div>
    <div className="mvr-recovery-icon">{success?<CheckCircle2 size={28}/>:config.complete?<KeyRound size={28}/>:<Mail size={28}/>}</div>
    <div className="mvr-login-heading"><h1>{success?(config.complete?"All set!":"Check your inbox"):config.title}</h1><p>{success||config.description}</p></div>
    {success?<div className="mvr-recovery-actions">{!config.complete&&<p className="mvr-email-hint">If you do not see an email, check spam. Wait at least one minute before requesting another.</p>}{!config.complete&&<button className="mvr-guest" type="button" onClick={()=>setSuccess("")}>Request another link</button>}<a className="mvr-primary" href="/login">Back to login</a></div>:invalidLink?<div className="mvr-recovery-actions"><p className="mvr-error">This link is missing or invalid. Request a new email.</p><Link className="mvr-primary" to={mode==="verify"?"/resend-verification":"/forgot-password"}>Request new link</Link></div>:
    <form className="mvr-login-form" onSubmit={submit}>
      {config.complete?<><label>New password<div className="mvr-password-field"><input type={visible?"text":"password"} autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/><button type="button" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={20}/>:<Eye size={20}/>}</button></div></label><label>Confirm password<input type={visible?"text":"password"} autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label></>:<label>Email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>}
      {error&&<p className="mvr-error" role="alert">{error}</p>}
      <button className="mvr-primary" disabled={busy}>{busy?"Please wait…":config.action}</button>
      {config.complete&&<Link className="mvr-recovery-link mvr-centered" to={mode==="verify"?"/resend-verification":"/forgot-password"}>Request a new link</Link>}
    </form>}
    <Link className="mvr-recovery-link mvr-centered" to="/">Continue browsing as guest</Link>
  </section></main>;
}
