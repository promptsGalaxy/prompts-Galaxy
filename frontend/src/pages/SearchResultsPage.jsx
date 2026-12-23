import {useSearchParams} from "react-router-dom";
import {Helmet} from "react-helmet-async";
import ImageCard from "../components/ImageCard";
import VideoCard from "../components/VideoCard";
import FeedStatus from "../components/FeedStatus";

import Footer from "../components/Footer";
import usePromptFeed from "../hooks/usePromptFeed";
import "../styles/Feed.css";

export default function SearchResultsPage(){
  const [params]=useSearchParams();
  const query=(params.get("q")||"").trim().slice(0,120);
  const feed=usePromptFeed("/api/search/page","q",query);
  return <>
    <Helmet><title>{query?query+" – ":""}Search AI Prompts | MVR Prompts</title><meta name="robots" content="noindex,follow"/></Helmet>
    <main className="search-results-page">
      <h1 className="search-title">{query?`Search results for “${query}”`:"Search prompts"}</h1>
      <p className="search-subtitle">{feed.items.length?"Showing "+feed.items.length+" loaded prompts":"Find inspiration across images and videos."}</p>
      <div className="grid">{feed.items.map(item=>item.mediaType==="image"?<ImageCard key={item._id} item={item}/>:<VideoCard key={item._id} item={item}/>)}</div>
      <FeedStatus feed={feed} empty={query?"No matching prompts. Try another keyword.":"Enter a keyword to find a prompt."}/>
    </main>
    <Footer/>
  </>;
}
