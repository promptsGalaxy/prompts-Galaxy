const Prompt=require("../Prompt");
const sendTelegramPost=require("../telegram");
const {generateSlug,normalizePromptFields,normalizeImageVariants}=require("../services/promptData");
const {validatePrompt,handleError,assertId}=require("../utils/validation");
const {invalidatePromptCaches}=require("../services/promptQueries");
async function createPrompt(req, res) {
  try {
    req.body = validatePrompt(req.body);
    normalizePromptFields(req.body);
    normalizeImageVariants(req.body);
    req.body.slug = await generateSlug(req.body.Prompt || "video-prompt");

    const prompt = await Prompt.create(req.body);
    invalidatePromptCaches();

    /* Telegram */

    try {
      void sendTelegramPost(prompt).catch(() => console.error("Telegram notification failed"));
    } catch (e) {
      console.error("Telegram notification failed");
    }

    res.status(201).json(prompt);
  } catch (err) {
    return handleError(res, err);
  }
}

/* =========================
   UPDATE PROMPT
========================= */

async function updatePrompt(req, res) {
  try {
    assertId(req.params.id);
    req.body = validatePrompt(req.body, true);
    if(Object.keys(req.body).some(key=>/^Prompt|^prompts$|^promptItems$/.test(key))) {
      const original = {...req.body};
      normalizePromptFields(req.body);
      for(const key of ["audioUrls","videoUrls"])if(!Object.hasOwn(original,key))delete req.body[key];
    }
    const previous = await Prompt.findById(req.params.id).select("slug mediaUrl mediaType imageVariants").lean();
    if (!previous) return res.status(404).json({ message: "Prompt not found" });
    normalizeImageVariants(req.body,previous);
    req.body.slug = previous.slug || await generateSlug(req.body.Prompt || "video-prompt", req.params.id);

    const updatedPrompt = await Prompt.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        returnDocument:"after",
        runValidators: true,
      },
    );

    if (!updatedPrompt) {
      return res.status(404).json({
        message: "Prompt not found",
      });
    }

    invalidatePromptCaches();
    res.json(updatedPrompt);
  } catch (err) {
    return handleError(res, err);
  }
}

/* =========================
   DELETE PROMPT
========================= */

async function deletePrompt(req, res) {
  try {
    assertId(req.params.id);
    const deletedPrompt = await Prompt.findByIdAndDelete(req.params.id);

    if (!deletedPrompt) {
      return res.status(404).json({
        message: "Prompt not found",
      });
    }

    invalidatePromptCaches();
    res.json({
      success: true,
      message: "Deleted Successfully",
    });
  } catch (err) {
    return handleError(res, err);
  }
}
module.exports={createPrompt,updatePrompt,deletePrompt};
