// Telegram delivery is optional and never blocks a successful admin write.
async function sendTelegramPost(post) {
  if (post.mediaType !== "image") return;
  const token=process.env.BOT_TOKEN;
  if(!token)return;
  const site=(process.env.PUBLIC_SITE_URL||"https://www.mvrprompts.com").replace(/\/$/,"");
  try{
    const response=await fetch("https://api.telegram.org/bot"+token+"/sendPhoto",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({chat_id:process.env.TELEGRAM_CHANNEL||"@mvrprompts",photo:post.mediaUrl,caption:`View this AI prompt\n${site}/prompt/${post.slug}\n\nExplore AI image and video prompts\n${site}`}),
      signal:AbortSignal.timeout(15000)
    });
    const data=await response.json();
    if(!response.ok||!data.ok)throw Error("Telegram rejected notification");
  }catch{throw Error("Telegram notification failed");}
}
module.exports=sendTelegramPost;
