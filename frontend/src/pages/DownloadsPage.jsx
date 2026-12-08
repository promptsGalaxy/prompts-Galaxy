import { Download } from "lucide-react";
import Footer from "../components/Footer";
import DownloadsSection from "../components/DownloadsSection";
import "../styles/Downloads.css";

function DownloadsPage() {
  return (
    <main className="downloads-page">
      <header className="downloads-header">
        <p className="downloads-eyebrow">MVR PROMPTS</p>
        <h1>Audio & Video Downloads</h1>
        <p>Download useful audio and video resources from one place.</p>
      </header>
      <DownloadsSection />
      <Footer />
    </main>
  );
}
export default DownloadsPage;
