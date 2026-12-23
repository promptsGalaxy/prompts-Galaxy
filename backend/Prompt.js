const mongoose = require("mongoose");

const PromptSchema = new mongoose.Schema(
  {
    Category: {
      type: [String],
      required: true,
      validate: [(val) => val.length > 0, "Select at least one category"],
    },

    mediaType: String,
    mediaUrl: String,
    // Original URL remains the canonical media and download URL.
    imageVariants: {
      type: new mongoose.Schema({source: String, low: String, medium: String, high: String}, {_id:false}),
      default: undefined,
    },
    Prompt: String,
    Prompt2: String,
    prompts: {
      type: [String],
      default: [],
    },
    promptItems: {
      type: [
        {
          title: { type: String, default: "" },
          text: { type: String, required: true },
        },
      ],
      default: [],
    },
    description: String,
    audioUrls: { type: [String], default: [] },
    videoUrls: { type: [String], default: [] },

    slug: {
      type: String,
      unique: true,
      index: true,
    },

    views: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

PromptSchema.index({ mediaType: 1, _id: -1 });
PromptSchema.index({ Category: 1, _id: -1 });
PromptSchema.index({ views: -1, _id: -1 });
PromptSchema.index({ createdAt: -1, _id: -1 });

module.exports = mongoose.model("Prompt", PromptSchema);
