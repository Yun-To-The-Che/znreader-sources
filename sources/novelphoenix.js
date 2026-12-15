// ZNReader Source: NovelPhoenix (v4)
// Full chapter pagination + /chapters & AJAX listChapterDataAjax + WebView fallback.
const base = helpers.createNovelFireSource({
  id: "novelphoenix",
  name: "NovelPhoenix",
  baseUrl: "https://novelphoenix.com",
  bookPrefix: "/novel",
  maxChapterPages: 250,
});

function collectChapterLinks(doc, origin, out, seen) {
  let added = 0;
  const sel = "ul.chapter-list li a[href], .chapter-list a[href], #chapters a[href], .list-chapter a[href], a[href*='/chapter-']";
  for (const a of doc.querySelectorAll(sel)) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!helpers.isLikelyChapterHref(href)) continue;
    const chUrl = helpers.resolveUrl(href, origin);
    const chTitle = helpers.cleanTitle(
      a.querySelector(".chapter-title, .nchr-text")?.textContent || a.getAttribute("title") || a.textContent,
      `Chapter ${out.length + 1}`
    );
    if (chUrl && !seen.has(chUrl)) {
      seen.add(chUrl);
      out.push({ index: out.length, title: chTitle, url: chUrl });
      added++;
    }
  }
  return added;
}

module.exports = {
  id: base.id,
  name: base.name,
  type: "novel",
  baseUrl: base.baseUrl,
  search(query) {
    return base.search(query);
  },
  async getNovel(novelUrl) {
    const details = await base.getNovel(novelUrl);
    if (details.title !== "Untitled Novel" && Array.isArray(details.chapters) && details.chapters.length > 0) {
      return details;
    }
    try {
      const target = (details.url || novelUrl).replace(/\/+$/, "");
      const wvRes = await helpers.fetch(target, { referer: base.baseUrl, useWebView: true });
      const resolved = (wvRes.url || target).replace(/\/+$/, "");
      const origin = helpers.originOf(resolved, base.baseUrl);
      const doc = helpers.parseHtml(wvRes.text);
      const chapters = [];
      const seen = new Set();
      collectChapterLinks(doc, origin, chapters, seen);

      const chPageBase = resolved.endsWith("/chapters") ? resolved : `${resolved}/chapters`;
      for (let p = 1; p <= 80; p++) {
        const pageUrl = p === 1 ? chPageBase : `${chPageBase}?page=${p}`;
        try {
          const r = await helpers.fetch(pageUrl, { referer: resolved, useWebView: p === 1 });
          const added = collectChapterLinks(helpers.parseHtml(r.text), origin, chapters, seen);
          if (added === 0) break;
        } catch {
          break;
        }
      }
      return {
        ...details,
        title: helpers.pickTitle(doc, "h1.novel-title, .novel-info h1, h1", details.title || "Untitled Novel"),
        cover: details.cover || helpers.extractCover(doc, ".fixed-img img, .cover img, img.cover", origin),
        description: details.description || String(doc.querySelector(".summary .content, .description")?.textContent || "").trim(),
        url: resolved,
        chapters: chapters.length ? helpers.normalizeChapterOrder(chapters) : details.chapters,
      };
    } catch {
      return details;
    }
  },
  getChapter(chapterUrl) {
    return base.getChapter(chapterUrl);
  },
};