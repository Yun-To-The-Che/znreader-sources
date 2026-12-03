// ZNReader Source: LightNovel.to (v2)
const BASE = "https://lightnovel.to";

function parseSearchDoc(doc, origin) {
  const items = doc.querySelectorAll(
    ".novel-item, .list-novel .row, .book-item, .novel-list li, .search-results .item, article, .grid > div"
  );
  const out = [];
  const seen = new Set();
  for (const item of items) {
    const link = item.querySelector(
      "h3 a[href], h4 a[href], .novel-title a[href], a[href*='/novel/'], a[href*='/book/'], a[href*='/light-novel/']"
    );
    if (!link) continue;
    const url = helpers.resolveUrl(link.getAttribute("href"), origin);
    const title = helpers.cleanTitle(
      link.getAttribute("title") ||
        item.querySelector(".novel-title, .title, h3, h4")?.textContent ||
        link.textContent,
      ""
    );
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const author =
      String(item.querySelector(".author, .novel-author")?.textContent || "").trim() ||
      "LightNovel.to";
    const cover = helpers.extractImageUrl(item.querySelector("img.cover, img.lazy, img"), origin);
    out.push({ title, url, author, cover, sourceId: "lightnovelto", sourceName: "LightNovel.to" });
  }
  return out;
}

module.exports = {
  id: "lightnovelto",
  name: "LightNovel.to",
  baseUrl: BASE,

  async search(query) {
    const encoded = encodeURIComponent(query);
    const urls = [`${BASE}/search?keyword=${encoded}`, `${BASE}/search?q=${encoded}`];
    let lastErr = null;
    for (let i = 0; i < urls.length; i++) {
      try {
        const res = await helpers.fetch(urls[i], { referer: BASE });
        let list = parseSearchDoc(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;

        if (i === 0) {
          const wv = await helpers.fetch(urls[i], { referer: BASE, useWebView: true });
          list = parseSearchDoc(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
          if (list.length) return list;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr) throw lastErr;
    return [];
  },

  async getNovel(novelUrl) {
    let res = await helpers.fetch(novelUrl, { referer: BASE });
    let resolvedUrl = res.url || novelUrl;
    let origin = helpers.originOf(resolvedUrl, BASE);
    let doc = helpers.parseHtml(res.text);

    const collect = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll(
        "#chapter-list a[href], .chapter-list a[href], .list-chapter a[href], ul.chapters a[href]"
      )) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        const chTitle = helpers.cleanTitle(
          a.getAttribute("title") || a.querySelector(".chapter-title, .title")?.textContent || a.textContent,
          `Chapter ${list.length + 1}`
        );
        if (chUrl && !seen.has(chUrl)) {
          seen.add(chUrl);
          list.push({ title: chTitle, url: chUrl });
        }
      }
      return list;
    };

    let chapters = collect(doc);
    if (!chapters.length) {
      const subHref = doc.querySelector("a[href*='/chapters']")?.getAttribute("href") || "";
      const subUrl = subHref
        ? helpers.resolveUrl(subHref, origin)
        : `${resolvedUrl.replace(/\/+$/, "")}/chapters`;
      try {
        const subRes = await helpers.fetch(subUrl, { referer: resolvedUrl, allowWebViewFallback: false });
        chapters = collect(helpers.parseHtml(subRes.text));
      } catch {
        // try WebView below
      }
    }

    if (!chapters.length) {
      try {
        res = await helpers.fetch(resolvedUrl, { referer: BASE, useWebView: true });
        resolvedUrl = res.url || resolvedUrl;
        origin = helpers.originOf(resolvedUrl, BASE);
        doc = helpers.parseHtml(res.text);
        chapters = collect(doc);
      } catch {
        // keep best effort
      }
    }

    const title = helpers.pickTitle(doc, "h1.novel-title, .novel-info h1, h1, h3.title", "Untitled Novel");
    const author =
      Array.from(doc.querySelectorAll(".author a, .novel-author a, a[href*='author']"))
        .map((a) => String(a.textContent || "").trim())
        .filter(Boolean)
        .join(", ") || "LightNovel.to";
    const description = String(
      doc.querySelector(".summary .content, .desc-text, .description")?.textContent || ""
    ).trim();
    const cover = helpers.extractCover(doc, ".cover img, .book img, .novel-cover img, img.cover", origin);

    return {
      sourceId: "lightnovelto",
      sourceName: "LightNovel.to",
      title,
      author,
      description,
      cover,
      url: resolvedUrl,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const ref = helpers.originOf(chapterUrl, BASE);
    let res = await helpers.fetch(chapterUrl, { referer: ref });
    let doc = helpers.parseHtml(res.text);
    const contentSel =
      "#chapter-container, #chapter-content, #chr-content, .chapter-content, .reading-content, article";
    let paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel));

    if (!paragraphs.length) {
      res = await helpers.fetch(chapterUrl, { referer: ref, useWebView: true });
      doc = helpers.parseHtml(res.text);
      paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel));
    }

    if (!paragraphs.length) {
      throw new Error("Could not extract chapter text from LightNovel.to.");
    }

    const title = helpers.pickTitle(doc, ".chapter-title, .chr-title, h1, h2", "Chapter");
    return { sourceId: "lightnovelto", url: res.url || chapterUrl, title, paragraphs };
  },
};
