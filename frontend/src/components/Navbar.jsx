import {useState} from "react";
import {useAuth} from "../auth";
import {NavLink,Link,useLocation} from "react-router-dom";
import {Images,Clapperboard,Search,User,LayoutGrid,Bookmark,ShieldCheck,Sparkles} from "lucide-react";
import SearchOverlay from "./SearchOverlay";
import "../styles/Navbar.css";

export default function Navbar(){
  const {user}=useAuth(),{pathname}=useLocation();
  const [showSearch,setShowSearch]=useState(false);
  const isAdmin=pathname==="/admin"&&user?.role==="admin";
  const account=user?.role==="admin"?["/admin","Admin",ShieldCheck]:user?["/saved","Saved",Bookmark]:["/login","Log in",User];
  const AccountIcon=account[2];
  return <><header className="site-header"><div className="site-header-inner">
    <Link className="site-brand" to="/" aria-label="MVR Prompts home"><span className="site-brand-icon"><Sparkles size={22}/></span><span>MVR <strong>Prompts</strong></span></Link>
    {!isAdmin&&<nav className="site-desktop-nav" aria-label="Main navigation"><NavLink end to="/"><Images size={18}/> Images</NavLink><NavLink to="/videos"><Clapperboard size={18}/> Videos</NavLink><NavLink to="/categories"><LayoutGrid size={18}/> Categories</NavLink></nav>}
    <div className="site-header-actions">{!isAdmin&&<button className="site-search-button" onClick={()=>setShowSearch(true)}><Search size={19}/><span>Search prompts</span></button>}<NavLink className="site-account-button" to={account[0]}><AccountIcon size={19}/>{account[1]}</NavLink></div>
  </div></header>
  {!isAdmin&&<nav className="navbar" aria-label="Mobile navigation"><ul className="nav-links"><li><NavLink end to="/"><Images size={23}/><span>Images</span></NavLink></li><li><NavLink to="/videos"><Clapperboard size={23}/><span>Videos</span></NavLink></li><li><button className="search-btn" onClick={()=>setShowSearch(true)}><Search size={23}/><span>Search</span></button></li><li><NavLink to="/categories"><LayoutGrid size={23}/><span>Categories</span></NavLink></li><li><NavLink to={account[0]}><AccountIcon size={23}/><span>{account[1]}</span></NavLink></li></ul></nav>}
  {showSearch&&<SearchOverlay close={()=>setShowSearch(false)}/>}</>;
}
