export function getPromptItems(prompt = {}) {
  const parseItems = (values) => {
    if (!Array.isArray(values)) return [];
    return values.map((value) => {
      const text = typeof value === "string" ? value :
        value && typeof value === "object" ?
          (value.text ?? value.prompt ?? value.Prompt ?? value.content ?? "") : "";
      const title = value && typeof value === "object"
        ? (value.title ?? value.name ?? value.label ?? "") : "";
      return { title: typeof title === "string" ? title : "", text };
    }).filter((item) => typeof item.text === "string" && item.text.trim());
  };

  const legacyValues = Object.keys(prompt)
    .filter((key) => /^Prompt\d*$/i.test(key))
    .sort((a, b) => (Number(a.replace(/\D/g, "")) || 1) - (Number(b.replace(/\D/g, "")) || 1))
    .map((key) => prompt[key]);
  const candidates = [
    parseItems(prompt.promptItems),
    parseItems(prompt.prompts),
    parseItems(legacyValues),
  ];

  // Prefer the fullest valid source; ties preserve titles from promptItems.
  return candidates.reduce((best, current) => current.length > best.length ? current : best, []);
}
export function normalizeUrlList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => typeof item === "string" ? item.trim() : item?.url?.trim()).filter(Boolean);
  }
  return typeof value === "string" ? value.split(/\r?\n/).map((url) => url.trim()).filter(Boolean) : [];
}
export function isCloudinaryPlayerUrl(url = "") {
  try { const parsed = new URL(url); return parsed.protocol === "https:" && parsed.hostname === "player.cloudinary.com" && parsed.pathname.startsWith("/embed"); } catch { return false; }
}
