import { Download, Music2, Video } from "lucide-react";
import Footer from "../components/Footer";
import downloadItems from "../data/downloads";
import "../styles/Downloads.css";

function DownloadsPage() {
  return (
    <main className="downloads-page">
      <header className="downloads-header">
        <p className="downloads-eyebrow">MVR PROMPTS</p>
        <h1>Audio & Video Downloads</h1>
        <p>Download useful audio and video resources from one place.</p>
      </header>
      {downloadItems.length ? (
        <div className="downloads-grid">
          {downloadItems.map((item, index) => (
            <article className="download-card" key={item.url || index}>
              <div className="download-icon">
                {item.type === "audio" ? <Music2 size={26} /> : <Video size={26} />}
              </div>
              <span className="download-type">{item.type === "audio" ? "AUDIO" : "VIDEO"}</span>
              <h2>{item.title}</h2>
              {item.description && <p>{item.description}</p>}
              {item.type === "audio" ? (
                <audio className="download-player" controls preload="none" src={item.url}>Audio playback is not supported.</audio>
              ) : (
                <video className="download-player" controls playsInline preload="metadata" src={item.url}>Video playback is not supported.</video>
              )}
              <a className="download-link" href={item.url} download target="_blank" rel="noreferrer">
                <Download size={18} /> Download
              </a>
            </article>
          ))}
        </div>
      ) : (
        <div className="downloads-empty">
          <Download size={32} />
          <h2>Downloads are coming soon</h2>
          <p>Audio and video links will appear here once they are added.</p>
        </div>
      )}
      <Footer />
    </main>
  );
}
export default DownloadsPage;
