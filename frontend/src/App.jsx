import { BrowserRouter, Routes, Route } from "react-router-dom";
import Navbar from "./components/Navbar";
import ImagesPage from "./pages/ImagesPage";
import VideosPage from "./pages/VideosPage";
import SearchResultsPage from "./pages/SearchResultsPage";
import PromptDetails from "./pages/PromptDetails";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import DataDeletion from "./pages/DataDeletion";
import Categories from "./pages/Categories";
import CategoryPrompts from "./pages/CategoryPrompts";
import "./App.css";
import {AuthProvider,Login,Protected} from "./auth";
import SavedPrompts from "./pages/SavedPrompts";
import AdminPanel from "./pages/AdminPanel";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
      <Navbar />

      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/saved" element={<Protected><SavedPrompts /></Protected>} />
        <Route path="/admin" element={<Protected admin><AdminPanel /></Protected>} />
        <Route path="/" element={<ImagesPage />} />
        <Route path="/videos" element={<VideosPage />} />
        <Route path="/search" element={<SearchResultsPage />} />
        <Route path="/prompt/:slug" element={<PromptDetails />} />
        <Route path="/categories" element={<Categories />} />

        <Route path="/categories/:slug" element={<CategoryPrompts />} />

        {/* Privacy Policy */}
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms-of-service" element={<TermsOfService />} />
        <Route path="/data-deletion" element={<DataDeletion />} />
      </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
