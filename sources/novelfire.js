// ZNReader Source: NovelFire (v5)
// Fast timeout + WebView fallback for strict TLS/CF filtering + parallel chapter pagination.
const BASE = "https://novelfire.net";
const base = helpers.createNovelFireSource({
  id: "novelfire",
  name: "NovelFire",
  baseUrl: BASE,
  bookPrefix: "/book",
  maxChapterPages: 120,
});

function parseFireSearch(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const card of doc.querySelectorAll(".novel-list .novel-item, ul.novel-list li, .novel-item")) {
    const a = card.querySelector("a[href*='/book/'], h4 a, h3 a");
    if (!a) continue;
    const nUrl = helpers.resolveUrl(a.getAttribute("href"), origin);
    const title = helpers.cleanTitle(
      a.getAttribute("title") || card.querySelector(".novel-title, h4, h3")?.textContent || a.textContent,
      ""
    );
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
}

module.exports = {
  id: "novelfire",
  name: "NovelFire",
  type: "novel",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    try {
      const ajaxRes = await helpers.fetch(`${BASE}/ajax/searchLive?inputContent=${enc}`, {
        referer: `${BASE}/search`,
        isAjax: true,
        allowWebViewFallback: false,
        timeoutMs: 6500,
      });
      const trimmed = String(ajaxRes.text || "").trim();
      if (trimmed.startsWith("{")) {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed?.html === "string") {
          const list = parseFireSearch(helpers.parseHtml(parsed.html), BASE);
          if (list.length) return list;
        }
      }
      const list = parseFireSearch(helpers.parseHtml(trimmed), BASE);
      if (list.length) return list;
    } catch {
      // fall through to WebView search
    }

    const searchUrl = `${BASE}/search?keyword=${enc}`;
    try {
      const wvRes = await helpers.fetch(searchUrl, {
        referer: BASE,
        useWebView: true,
        timeoutMs: 14000,
      });
      return parseFireSearch(helpers.parseHtml(wvRes.text), helpers.originOf(wvRes.url, BASE));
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