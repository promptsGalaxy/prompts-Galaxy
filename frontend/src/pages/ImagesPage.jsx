import {Fragment} from "react";
import Masonry from "react-masonry-css";
import {Helmet} from "react-helmet-async";
import ImageCard from "../components/ImageCard";
import AdCard from "../components/AdCard";
import FeedStatus from "../components/FeedStatus";
import ExploreHero from "../components/ExploreHero";
import Footer from "../components/Footer";
import usePromptFeed from "../hooks/usePromptFeed";
import useAds from "../hooks/useAds";
import "../styles/Feed.css";

const columns={default:5,1500:4,1100:3,760:2,360:1};

export default function ImagesPage(){
  const feed=usePromptFeed("/api/feed","mediaType","image");
  const ads=useAds();
  const cards=feed.items.flatMap((item,index)=>{
    const card=<ImageCard key={item._id} item={item}/>;
    return ads.length&&(index+1)%6===0?[card,<div key={"ad-"+item._id} className="feed-ad"><AdCard ad={ads[Math.floor(index/6)%ads.length]}/></div>]:[card];
  });
  return <Fragment>
    <Helmet><title>AI Image Prompts | MVR Prompts</title><meta name="description" content="Explore AI image prompts, creative styles and categories. Copy your favorites and create something new."/><link rel="canonical" href="https://mvrprompts.com/"/></Helmet>
    <main className="explore-main" aria-label="Image prompts">
      <ExploreHero items={feed.items}/>
      <div className="explore-heading"><div><h2>Explore image prompts</h2><p>Discover creative ideas from the latest additions.</p></div></div>
      <Masonry breakpointCols={columns} className="masonry-grid" columnClassName="masonry-column">{cards}</Masonry>
      <FeedStatus feed={feed}/>
    </main>
    <Footer/>
  </Fragment>;
}
