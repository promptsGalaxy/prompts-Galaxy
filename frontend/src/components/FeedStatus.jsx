import Loader from "./Loader";
export default function FeedStatus({feed,empty="No prompts available yet."}){
  return <div className="feed-status" aria-live="polite">
    {feed.loading?<Loader/>:feed.error?<><p role="alert">{feed.error}</p><button onClick={feed.retry}>Try again</button></>:!feed.items.length?<p>{empty}</p>:feed.cursor?<button onClick={feed.loadMore}>Load more prompts</button>:null}
  </div>;
}
