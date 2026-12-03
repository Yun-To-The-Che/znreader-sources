// ZNReader Source: NovelBin (v2)
const base = helpers.createNovelFullSource({
  id: "novelbin",
  name: "NovelBin",
  baseUrl: "https://novelbin.com",
  mirrors: ["https://novelbin.me", "https://novelbin.xyz"],
  legacyDomains: [
    "novelbin.com",
    "novelbin.me",
    "novelbin.net",
    "novelbin.xyz",
    "novelbin.lanovels.net",
  ],
  searchPaths: ["/search?keyword={query}"],
  useAjaxFirst: true,
  selectors: {
    detailTitle: "h3.title, .desc h3, h1.title, .book-info h1, h1",
    chapterTitle: ".chr-title, .chr-text, .chapter-title, h2 .chr-text, h1, h2",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
  },
});

module.exports = {
  id: base.id,
  name: base.name,
  baseUrl: base.baseUrl,
  search(query) {
    return base.search(query);
  },
  async getNovel(novelUrl) {
    const details = await base.getNovel(novelUrl);
    if (details.title !== "Untitled Novel" && details.chapters.length > 0) {
      return details;
    }

    // Extra fallback: fetch novel page via WebView + archive endpoint via WebView if CF/shell blocked
    try {
      const wvRes = await helpers.fetch(details.url || novelUrl, {
        referer: base.baseUrl,
        useWebView: true,
      });
      const resolvedUrl = wvRes.url || details.url || novelUrl;
      const origin = helpers.originOf(resolvedUrl, base.baseUrl);
      const doc = helpers.parseHtml(wvRes.text);

      let title = helpers.pickTitle(doc, "h3.title, .desc h3, h1.title, h1", "");
      if (!title) {
        const ogTitle = doc.querySelector("meta[property='og:title']")?.getAttribute("content") || "";
        title = helpers.cleanTitle(ogTitle.replace(/\s*[-|]\s*Novel\s*Bin.*$/i, ""), "");
      }

      const ids = [];
      const ratingId = String(doc.querySelector("#rating")?.getAttribute("data-novel-id") || "").trim();
      if (ratingId) ids.push(ratingId);
      const dataId = String(doc.querySelector("[data-novel-id]")?.getAttribute("data-novel-id") || "").trim();
      if (dataId && !ids.includes(dataId)) ids.push(dataId);
      try {
        const slug = new URL(resolvedUrl).pathname.replace(/\/+$/, "").split("/").pop().replace(/\.html$/i, "");
        if (slug && !ids.includes(slug)) ids.push(slug);
      } catch {
        // ignore
      }

      let chapters = Array.isArray(details.chapters) ? details.chapters : [];
      if (!chapters.length) {
        for (const cid of ids) {
          try {
            const archRes = await helpers.fetch(
              `${origin}/ajax/chapter-archive?novelId=${encodeURIComponent(cid)}`,
              { referer: resolvedUrl, useWebView: true }
            );
            const archDoc = helpers.parseHtml(archRes.text);
            const links = archDoc.querySelectorAll(".list-chapter li a[href], ul.list-chapter a[href], .panel-body li a[href]");
            const list = [];
            const seen = new Set();
            for (const a of links) {
              const href = String(a.getAttribute("href") || "").trim();
              if (!helpers.isLikelyChapterHref(href)) continue;
              const chUrl = helpers.resolveUrl(href, origin);
              const chTitle = helpers.cleanTitle(
                a.getAttribute("title") || a.querySelector(".nchr-text, .chapter-title")?.textContent || a.textContent,
                `Chapter ${list.length + 1}`
              );
              if (chUrl && !seen.has(chUrl)) {
                seen.add(chUrl);
                list.push({ index: list.length, title: chTitle, url: chUrl });
              }
            }
            if (list.length) {
              chapters = list;
              break;
            }
          } catch {
            // try next candidate ID
          }
        }
      }

      const cover = details.cover || helpers.extractCover(doc, ".book img, .books img, img.cover, img.lazy", origin);
      const description = details.description || String(doc.querySelector(".desc-text")?.textContent || "").trim();

      return {
        ...details,
        title: title || details.title || "Untitled Novel",
        cover,
        description,
        url: resolvedUrl,
        chapters,
      };
    } catch {
      return details;
    }
  },
  getChapter(chapterUrl) {
    return base.getChapter(chapterUrl);
  },
};
