import {lazy,Suspense} from "react";
import {Toaster} from "react-hot-toast";
import {Helmet} from "react-helmet-async";
import Loader from "./components/Loader";
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
const ImagesPage=lazy(()=>import("./pages/ImagesPage"));
const VideosPage=lazy(()=>import("./pages/VideosPage"));
const SearchResultsPage=lazy(()=>import("./pages/SearchResultsPage"));
const PromptDetails=lazy(()=>import("./pages/PromptDetails"));
const PrivacyPolicy=lazy(()=>import("./pages/PrivacyPolicy"));
const TermsOfService=lazy(()=>import("./pages/TermsOfService"));
const DataDeletion=lazy(()=>import("./pages/DataDeletion"));
const Categories=lazy(()=>import("./pages/Categories"));
const CategoryPrompts=lazy(()=>import("./pages/CategoryPrompts"));
import "./App.css";
import {AuthProvider,Login,Protected} from "./auth";
const SavedPrompts=lazy(()=>import("./pages/SavedPrompts"));
const AdminPanel=lazy(()=>import("./pages/AdminPanel"));
const AccountRecovery=lazy(()=>import("./pages/AccountRecovery"));

function RouteMetadata(){
 const {pathname}=useLocation();
 const privateRoute=/^\/(login|admin|saved|forgot-password|resend-verification|verify-email|reset-password)(\/|$)/.test(pathname);
 return privateRoute?<Helmet><meta name="robots" content="noindex,nofollow"/></Helmet>:null;
}
function VerificationRedirect(){const {state}=useLocation();return <Navigate to="/login" state={{...state,signup:true}} replace/>;}
function CategoryRoute(){const {pathname}=useLocation();return <CategoryPrompts key={pathname}/>;}
function DetailRoute(){const {pathname}=useLocation();return <PromptDetails key={pathname}/>;}
function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
      <Navbar />
      <Toaster position="top-center"/>

      <RouteMetadata/>
      <Suspense fallback={<Loader/>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<AccountRecovery key="forgot" mode="forgot"/>}/>
        <Route path="/resend-verification" element={<VerificationRedirect/>}/>
        <Route path="/verify-email" element={<AccountRecovery key="verify" mode="verify"/>}/>
        <Route path="/reset-password" element={<AccountRecovery key="reset" mode="reset"/>}/>
        <Route path="/saved" element={<Protected><SavedPrompts /></Protected>} />
        <Route path="/admin" element={<Protected admin><AdminPanel /></Protected>} />
        <Route path="/" element={<ImagesPage />} />
        <Route path="/images" element={<Navigate to="/" replace/>}/>
        <Route path="/videos" element={<VideosPage />} />
        <Route path="/search" element={<SearchResultsPage />} />
        <Route path="/prompt/:slug" element={<DetailRoute />} />
        <Route path="/categories" element={<Categories />} />

        <Route path="/categories/:slug" element={<CategoryRoute />} />

        {/* Privacy Policy */}
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms-of-service" element={<TermsOfService />} />
        <Route path="/data-deletion" element={<DataDeletion />} />
        <Route path="*" element={<main className="feed-status"><Helmet><title>Page not found | MVR Prompts</title><meta name="robots" content="noindex"/></Helmet><h1>Page not found</h1><Link to="/">Explore prompts</Link></main>}/>
      </Routes>
      </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
