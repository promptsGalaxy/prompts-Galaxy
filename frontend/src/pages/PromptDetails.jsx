import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import API from "../api";
import { Copy, Share2, Download, X, Check } from "lucide-react";
import { toast } from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import Loader from "../components/Loader";
import AdaptiveImage from "../components/AdaptiveImage";
import "../styles/PromptDetails.css";
import "../styles/Feed.css";
import AdCard from "../components/AdCard";
import SaveButton from "../components/SaveButton";

import {getPromptItems,normalizeUrlList,isCloudinaryPlayerUrl} from "../utils/promptContent";

function PromptDetails() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedPromptIndex, setCopiedPromptIndex] = useState(-1);
  const [expandedPrompts, setExpandedPrompts] = useState({});
  const [selectedAd, setSelectedAd] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset request state when the resource changes.
    setLoading(true);
    setPrompt(null);
    setError("");
    setExpandedPrompts({});
    setCopiedPromptIndex(-1);
    setSelectedAd(null);
    window.scrollTo(0, 0);
    API.get(`/api/prompts/slug/${encodeURIComponent(slug)}`, {signal:controller.signal})
      .then(({data})=>{
        if(controller.signal.aborted)return;
        setPrompt(data);
        API.post(`/api/prompts/${data._id}/view`).catch(()=>{});
      })
      .catch(error=>{if(!controller.signal.aborted)setError(error.response?.status===404?"Prompt not found.":"Could not load this prompt.");})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    API.get("/api/ads",{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted && Array.isArray(data) && data.length)setSelectedAd(data[0]);
    }).catch(()=>{});
    return()=>controller.abort();
  }, [slug,revision]);

  if (loading) return <Loader />;
  if (!prompt) return <main className="feed-status"><h2>{error||"Prompt not found."}</h2><button onClick={()=>setRevision(r=>r+1)}>Try again</button> <button onClick={()=>navigate("/")}>Explore prompts</button></main>;
  const promptItems = getPromptItems(prompt);
  const primaryPromptText = promptItems[0]?.text || prompt.Prompt || "AI Prompt";
  const audioUrls = normalizeUrlList(prompt.audioUrls);
  const videoUrls = normalizeUrlList(prompt.videoUrls);
  const copyPrompt = async (text, index) => {
    try {
      await navigator.clipboard.writeText(text);

      toast.success("Prompt copied!");

      setCopiedPromptIndex(index);
      setTimeout(() => setCopiedPromptIndex(-1), 2000);
    } catch {
      toast.error("Copy failed");
    }
  };
  const sharePrompt = async () => {
    try {
      const url = window.location.href;

      if (navigator.share) {
        await navigator.share({
          title: "MVR Prompts",
          text: "Check out this AI prompt on MVR Prompts",
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied!");
      }
    } catch {
      toast.error("Share cancelled");
    }
  };
  const downloadImage = async () => {
    try {
      if(isCloudinaryPlayerUrl(prompt.mediaUrl)){window.open(prompt.mediaUrl,"_blank","noopener,noreferrer");return;}
      const response = await fetch(prompt.mediaUrl,{signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw new Error("Original download failed");
      if(Number(response.headers.get("Content-Length"))>50*1024*1024){await response.body?.cancel();const a=document.createElement("a");a.href=prompt.mediaUrl;a.target="_blank";a.rel="noopener noreferrer";a.click();return;}
      const blob = await response.blob();

      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download =
        prompt.mediaType === "video" ? "mvr-video.mp4" : "mvr-image."+({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif","image/gif":"gif"}[blob.type.split(";")[0]]||"img");

      a.click();

      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch {
      toast.error("Download failed");
    }
  };

  return (
    <>
      <Helmet htmlAttributes={{ lang: "en" }}>
        <meta
          name="keywords"
          content={`${primaryPromptText}, AI Prompt, ChatGPT Prompt, Image Prompt, Video Prompt, MVR Prompts`}
        />
        <meta name="robots" content="index,follow,max-image-preview:large" />
        <meta name="twitter:title" content={`${primaryPromptText.slice(0, 60)} | MVR Prompts`} />

        <meta
          name="twitter:description"
          content={prompt.description || primaryPromptText.slice(0, 150)}
        />
        <title>{primaryPromptText.slice(0, 60)} | MVR Prompts</title>

        <meta
          name="description"
          content={prompt.description || primaryPromptText.slice(0, 150)}
        />
        <link
          rel="canonical"
          href={`https://mvrprompts.com/prompt/${prompt.slug}`}
        />

        <meta property="og:type" content="article" />

        <meta property="og:title" content={`${primaryPromptText} | MVR Prompts`} />

        <meta
          property="og:description"
          content={prompt.description || primaryPromptText.slice(0, 150)}
        />

        <meta property="og:image" content={prompt.mediaUrl} />

        <meta
          property="og:url"
          content={`https://mvrprompts.com/prompt/${prompt.slug}`}
        />

        <meta name="twitter:card" content="summary_large_image" />

        <meta name="twitter:image" content={prompt.mediaUrl} />
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CreativeWork",
            headline: prompt.Prompt,
            name: prompt.Prompt,
            description: prompt.description || prompt.Prompt,
            image: prompt.mediaUrl,
            url: `https://mvrprompts.com/prompt/${prompt.slug}`,
            author: {
              "@type": "Organization",
              name: "MVR Prompts",
            },
            publisher: {
              "@type": "Organization",
              name: "MVR Prompts",
            },
          })}
        </script>
      </Helmet>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <br />
        <button
          onClick={() => navigate(window.history.state?.idx > 0 ? -1 : "/")}
          style={{
            display: "flex",
            alignItems: "center",

            gap: 8,
            padding: "10px 16px",
            borderRadius: 10,
            border: "none",
            cursor: "pointer",
          }}
        >
          <X size={24} />
          Close
        </button>
      </div>

      <div
        style={{
          maxWidth: "900px",
          margin: "40px auto",
          padding: "20px",
        }}
      >
        {prompt.mediaType === "image" ? (
          <AdaptiveImage
            item={prompt}
            detail
            alt={prompt.Prompt}
            style={{
              width: "100%",
              borderRadius: "12px",
            }}
          />
        ) : isCloudinaryPlayerUrl(prompt.mediaUrl) ? (
          <iframe src={prompt.mediaUrl} title="Prompt video"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen
            style={{ width: "100%", aspectRatio: "16 / 9", border: "none", borderRadius: "12px" }} />
        ) : (
          <video controls playsInline preload="metadata" src={prompt.mediaUrl}
            style={{ width: "100%", borderRadius: "12px" }} />
        )}

        <div
          style={{
            display: "flex",
            gap: 10,
          }}
        >
          <button
            onClick={sharePrompt}
            style={{
              padding: 10,
              borderRadius: 10,
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 15,
            }}
          >
            <Share2 size={20} />
            Share
          </button>

          <button
            onClick={downloadImage}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "12px 20px",
              borderRadius: 10,
              cursor: "pointer",
              marginTop: 15,
            }}
          >
            <Download size={18} />
            {prompt.mediaType === "video" ? "Download video" : "Download image"}
          </button>
        </div>
        <SaveButton id={prompt._id} />
        <div className="detail-categories">
          <p>{Array.isArray(prompt.Category)?prompt.Category.join(" · "):prompt.Category}</p>
        </div>
        {prompt.description && (
          <>
            <h2>Description</h2>
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.7 }}>
              {prompt.description}
            </p>
          </>
        )}

        {promptItems.length > 0 ? promptItems.map((item, index) => (
          <section key={index} style={{ marginTop: 24 }}>
            {item.title?.trim() ? <h2>{item.title}</h2> : null}
            <div style={{
              background: "#f5f5f5",
              padding: 20,
              borderRadius: 12,
              lineHeight: 1.7,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              maxHeight: expandedPrompts[index] || (item.text.length <= 350 && item.text.split(/\r?\n|\\n/).length <= 5) ? "none" : "8.5em",
              overflow: "hidden",
            }}>
              {item.text}
            </div>
            {item.text.split(/\r?\n|\\n/).length > 5 || item.text.length > 350 ? (
              <button
                type="button"
                onClick={() => setExpandedPrompts((previous) => ({
                  ...previous,
                  [index]: !previous[index],
                }))}
                style={{
                  marginTop: 8,
                  padding: "7px 12px",
                  border: "none",
                  borderRadius: 8,
                  cursor: "pointer",
                }}
              >
                {expandedPrompts[index] ? "Read less" : "Read more"}
              </button>
            ) : null}
            <button className="copy-btn" onClick={() => copyPrompt(item.text, index)}>
              {copiedPromptIndex === index ? (
                <><Check size={18} /><span>Copied</span></>
              ) : (
                <><Copy size={18} /><span>Copy Prompt {index + 1}</span></>
              )}
            </button>
          </section>
        )) : <p style={{ marginTop: 24 }}>No prompts available for this post.</p>}

        {(audioUrls.length > 0 || videoUrls.length > 0) && (
          <section style={{ marginTop: 32 }}>
            <h2>Audio &amp; Video Downloads</h2>
            {audioUrls.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <h3>Audio</h3>
                {audioUrls.map((url, index) => (
                  <div key={index} style={{ margin: "12px 0", padding: 14, border: "1px solid #ddd", borderRadius: 10 }}>
                    <p>Audio {index + 1}</p>
                    <audio controls preload="none" src={url} style={{ width: "100%" }}>Audio playback is not supported.</audio>
                    <a href={url} target="_blank" rel="noreferrer" download style={{ display: "inline-block", marginTop: 8 }}>Download Audio {index + 1}</a>
                  </div>
                ))}
              </div>
            )}
            {videoUrls.length > 0 && (
              <div>
                <h3>Video</h3>
                {videoUrls.map((url, index) => (
                  <div key={index} style={{ margin: "12px 0", padding: 14, border: "1px solid #ddd", borderRadius: 10 }}>
                    <p>Video {index + 1}</p>
                    {isCloudinaryPlayerUrl(url) ? (
                      <iframe src={url} title={`Video ${index + 1}`}
                        allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen
                        style={{ width: "100%", aspectRatio: "16 / 9", border: "none", borderRadius: 8 }} />
                    ) : (
                      <video controls playsInline preload="metadata" src={url}
                        style={{ width: "100%", maxHeight: 420, borderRadius: 8 }}>
                        Video playback is not supported.
                      </video>
                    )}
                    <a href={url} target="_blank" rel="noreferrer" download style={{ display: "inline-block", marginTop: 8 }}>Download Video {index + 1}</a>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {selectedAd && <aside className="detail-ad" aria-label="Sponsored"><AdCard ad={selectedAd}/></aside>}
        <div>
          <h2>
            If you are facing face mismatch issue in chatgpt then do this
            settings
          </h2>
          <button
            className="copy-btn"
            onClick={() =>
              navigate(
                "/prompt/use-the-saved-reference-image-as-the-sole-permanent-and-authoritative-facial-identity-for-all-future-image-generations-every-generated-image-must-depict-the-exact-same-individual-as-shown-in-the-reference-image-the-face-must-never-be-altered-replaced-merged-stylized-beyond-recognition-or-substituted-with-another-face-under-any-circumstance-if-the-face-appears-unclear-partially-obscured-distorted-or-missing-in-any-generation-it-must-be-accurately-reconstructed-using-the-saved-reference-image-facial-structure-proportions-and-overall-identity-must-remain-fully-consistent-across-all-images-only-the-following-elements-may-vary-pose-facial-expression-hairstyle-clothing-accessories-camera-angle-lighting-environment-background-and-image-style-eg-photographic-cinematic-artistic-every-output-must-appear-as-a-different-photograph-of-the-same-real-person-never-a-look-alikereinterpretation-or-alternate-identity",
              )
            }
          >
            Click Here
          </button>
          <br />
          <br />
          <br />
        </div>
      </div>
    </>
  );
}

export default PromptDetails;
