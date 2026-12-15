// ZNReader Source: NovelFire (v4)
// Unlimited chapter pagination (up to 250 pages) + AJAX & WebView fallback for 429/CF spikes.
const base = helpers.createNovelFireSource({
  id: "novelfire",
  name: "NovelFire",
  baseUrl: "https://novelfire.net",
  bookPrefix: "/book",
  maxChapterPages: 250,
});

module.exports = {
  id: base.id,
  name: base.name,
  type: "novel",
  baseUrl: base.baseUrl,
  async search(query) {
    try {
      const list = await base.search(query);
      if (list && list.length) return list;
    } catch {
      // retry via WebView search page
    }
    try {
      const url = `${base.baseUrl}/search?keyword=${encodeURIComponent(query)}`;
      const res = await helpers.fetch(url, { referer: base.baseUrl, useWebView: true });
      const origin = helpers.originOf(res.url, base.baseUrl);
      const doc = helpers.parseHtml(res.text);
      const out = [];
      const seen = new Set();
      for (const card of doc.querySelectorAll(".novel-list .novel-item, ul.novel-list li, .novel-item")) {
        const a = card.querySelector("a[href*='/book/'], h4 a, h3 a");
        if (!a) continue;
        const nUrl = helpers.resolveUrl(a.getAttribute("href"), origin);
        const title = helpers.cleanTitle(a.getAttribute("title") || card.querySelector(".novel-title, h4, h3")?.textContent || a.textContent, "");
        if (!nUrl || !title || seen.has(nUrl)) continue;
        seen.add(nUrl);
        out.push({
          title,
          url: nUrl,
          author: String(card.querySelector(".author, .novel-author")?.textContent || "").trim() || "NovelFire",
          cover: helpers.extractImageUrl(card.querySelector("img"), origin),
          sourceId: "novelfire",
          sourceName: "NovelFire",
        });
      }
      return out;
    } catch {
      return [];
    }
  },
  getNovel(novelUrl) {
    return base.getNovel(novelUrl);
  },
  getChapter(chapterUrl) {
    return base.getChapter(chapterUrl);
  },
};