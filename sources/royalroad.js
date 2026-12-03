// ZNReader Source: Royal Road (v5 — Higher Timeout + Cleaner Search)
const BASE = "https://www.royalroad.com";

module.exports = {
  id: "royalroad",
  name: "Royal Road",
  baseUrl: BASE,

  async search(query) {
    const searchUrl = `${BASE}/fictions/search?title=${encodeURIComponent(query)}`;
    const res = await helpers.fetch(searchUrl, {
      referer: `${BASE}/fictions/search`,
      timeoutMs: 18000,
    });
    const origin = helpers.originOf(res.url, BASE);
    const doc = helpers.parseHtml(res.text);
    const out = [];
    const seen = new Set();

    for (const item of doc.querySelectorAll(".fiction-list-item")) {
      const link = item.querySelector("h2.fiction-title a, .fiction-title a");
      if (!link) continue;
      const url = helpers.resolveUrl(link.getAttribute("href"), origin);
      const title = helpers.cleanTitle(link.textContent, "");
      if (!url || !title || seen.has(url)) continue;
      seen.add(url);
      const cover = helpers.extractImageUrl(item.querySelector("img"), origin);
      out.push({ title, url, author: "Royal Road", cover, sourceId: "royalroad", sourceName: "Royal Road" });
    }
    return out;
  },

  async getNovel(novelUrl) {
    const res = await helpers.fetch(novelUrl, { referer: BASE, timeoutMs: 20000 });
    const resolvedUrl = res.url || novelUrl;
    const origin = helpers.originOf(resolvedUrl, BASE);
    const doc = helpers.parseHtml(res.text);

    const title = helpers.pickTitle(doc, ".fic-title h1, h1.font-white, h1", "Untitled Fiction");
    const author =
      String(doc.querySelector(".fic-title h4 a, h4 a[href*='/profile/']")?.textContent || "").trim() ||
      "Royal Road Author";
    const description = String(
      doc.querySelector(".description .hidden-content, .description")?.textContent || ""
    ).trim();
    const cover = helpers.extractCover(doc, ".cover-art-container img", origin);

    const chapters = [];
    for (const script of doc.querySelectorAll("script")) {
      const data = script.textContent || "";
      if (!data.includes("window.chapters")) continue;
      const jsonText = helpers.extractJsonArrayAfter(data, "window.chapters");
      if (!jsonText) continue;
      try {
        const arr = JSON.parse(jsonText);
        arr.forEach((obj, idx) => {
          const chUrl = helpers.resolveUrl(obj?.url, origin);
          if (!chUrl) return;
          chapters.push({
            index: chapters.length,
            title: helpers.cleanTitle(obj?.title, `Chapter ${idx + 1}`),
            url: chUrl,
          });
        });
        if (chapters.length) break;
      } catch {
        // fall through to DOM table
      }
    }

    if (!chapters.length) {
      doc.querySelectorAll("table#chapters tbody tr").forEach((row, idx) => {
        const a = row.querySelector("td a[href]");
        const chUrl = helpers.resolveUrl(a?.getAttribute("href"), origin);
        if (!chUrl) return;
        chapters.push({
          index: chapters.length,
          title: helpers.cleanTitle(a?.textContent, `Chapter ${idx + 1}`),
          url: chUrl,
        });
      });
    }

    return {
      sourceId: "royalroad",
      sourceName: "Royal Road",
      title,
      author,
      description,
      cover,
      url: resolvedUrl,
      chapters,
    };
  },

  async getChapter(chapterUrl) {
    const res = await helpers.fetch(chapterUrl, { referer: BASE, timeoutMs: 20000 });
    const doc = helpers.parseHtml(res.text);
    const title = helpers.pickTitle(doc, "h1.font-white, .fic-header h1, h1", "Chapter");
    const paragraphs = helpers.extractParagraphs(
      doc.querySelector(".chapter-inner.chapter-content, .chapter-content")
    );
    if (!paragraphs.length) {
      throw new Error("Could not extract chapter text from Royal Road.");
    }
    return { sourceId: "royalroad", url: res.url || chapterUrl, title, paragraphs };
  },
};
