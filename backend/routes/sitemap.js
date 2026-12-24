const router=require("express").Router();
const Prompt=require("../Prompt");
const {SitemapStream,streamToPromise}=require("sitemap");
router.get("/sitemap.xml", async (req, res) => {
  try {
    const smStream = new SitemapStream({
      hostname: process.env.PUBLIC_SITE_URL || "https://mvrprompts.com",
    });

    const result = streamToPromise(smStream);
    result.catch(()=>{});

    /* HOME */

    smStream.write({
      url: "/",
      changefreq: "daily",
      priority: 1.0,
    });


    /* VIDEOS */

    smStream.write({
      url: "/videos",
      changefreq: "daily",
      priority: 0.8,
    });

    /* CATEGORIES */

    smStream.write({
      url: "/categories",
      changefreq: "weekly",
      priority: 0.9,
    });

    const categories = await Prompt.distinct("Category").maxTimeMS(5000);

    categories.forEach((category) => {
      if (!category) return;

      const slug = String(category)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

      if (slug) {
        smStream.write({
          url: `/categories/${slug}`,
          changefreq: "daily",
          priority: 0.7,
        });
      }
    });

    /* PROMPTS */

    const prompts = Prompt.find({}, "slug updatedAt",{maxTimeMS:10000}).lean().cursor();

    for await (const prompt of prompts) {
      if (prompt.slug) {
        smStream.write({
          url: `/prompt/${prompt.slug}`,
          lastmod: prompt.updatedAt,
          changefreq: "weekly",
          priority: 0.8,
        });
      }
    }

    smStream.end();

    const sitemap = await result;

    res.header("Content-Type", "application/xml");
    res.set("Cache-Control", "public, max-age=300, stale-while-revalidate=600");

    res.send(sitemap.toString());
  } catch (err) {
    console.error("Sitemap failed:", err.name);

    res.status(500).send("Sitemap unavailable");
  }
});
module.exports=router;
