import { useEffect, useState } from "react";
import { Download, Music2, Video } from "lucide-react";
import API from "../api";

export default function DownloadsSection() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    API.get("/api/downloads")
      .then((response) => {
        if (mounted) setItems(Array.isArray(response.data) ? response.data : []);
      })
      .catch((error) => console.error("Failed to load download links:", error))
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  if (loading || items.length === 0) return null;

  return (
    <section className="downloads-section" style={{ marginTop: 36 }}>
      <h2>Audio &amp; Video Downloads</h2>
      <div className="downloads-grid">
        {items.map((item) => (
          <article className="download-card" key={item._id}>
            <div className="download-icon">
              {item.type === "audio" ? <Music2 size={24} /> : <Video size={24} />}
            </div>
            <span className="download-type">{item.type.toUpperCase()}</span>
            <h3>{item.title}</h3>
            {item.description && <p>{item.description}</p>}
            {item.type === "audio" ? (
              <audio className="download-player" controls preload="none" src={item.url}>Audio playback is not supported.</audio>
            ) : (
              <video className="download-player" controls playsInline preload="metadata" src={item.url}>Video playback is not supported.</video>
            )}
            <a className="download-link" href={item.url} target="_blank" rel="noreferrer" download>
              <Download size={18} /> Download {item.type}
            </a>
          </article>
        ))}
      </div>
    </section>
  );
}
