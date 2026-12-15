// ZNReader Comic Source: Mangakakalot / MangaGoku (v2)
// Fixed /search?keyword= route + WebView SPA hydration + full /manga/<slug>/chapter-<N> parsing.
const BASE = "https://www.mangagoku.com";

function parseGokuCards(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll("a[href*='/manga/']")) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!href || /\/chapter/i.test(href)) continue;
    const url = helpers.resolveUrl(href, origin);
    if (!url || seen.has(url)) continue;
    const card = a.closest("article, li, .story_item, .manga-item, .card, div");
    const title = helpers.cleanTitle(
      a.getAttribute("title") ||
        card?.querySelector("h2, h3, h4, .title, .story_name, a[title]")?.textContent ||
        a.textContent,
      ""
    );
    if (!title || title.length < 2 || /^(?:read|home|latest|popular|search)$/i.test(title)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author:
        String(card?.querySelector(".story_author, .author")?.textContent || "")
          .replace(/^Author\(s\)\s*:\s*/i, "")
          .trim() || "Mangakakalot",
      cover: helpers.extractImageUrl(card?.querySelector("img"), origin),
      sourceId: "mangakakalot",
      sourceName: "Mangakakalot",
      mediaType: "comic",
    });
  }
  return out;
}

module.exports = {
  id: "mangakakalot",
  name: "Mangakakalot",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    const urls = [`${BASE}/search?keyword=${enc}`, `${BASE}/search?q=${enc}`];
    for (const u of urls) {
      try {
        const res = await helpers.fetch(u, { referer: `${BASE}/`, timeoutMs: 10000 });
        const list = parseGokuCards(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
      } catch {
        // try next
      }
    }
    try {
      const wv = await helpers.fetch(`${BASE}/search?keyword=${enc}`, {
        referer: `${BASE}/`,
        useWebView: true,
        timeoutMs: 14000,
      });
      return parseGokuCards(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
    } catch {
      return [];
    }
  },

  async getNovel(comicUrl) {
    let res = await helpers.fetch(comicUrl, { referer: BASE });
    let resolved = res.url || comicUrl;
    let origin = helpers.originOf(resolved, BASE);
    let doc = helpers.parseHtml(res.text);

    const collect = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll("a[href*='/chapter'], .chapter-list a[href], #chapterlist a[href], ul.row-content-chapter a[href]")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || seen.has(chUrl)) continue;
        seen.add(chUrl);
        list.push({
          title: helpers.cleanTitle(
            a.querySelector(".chapternum, .chapter-title, span")?.textContent || a.getAttribute("title") || a.textContent,
            `Chapter ${list.length + 1}`
          ),
          url: chUrl,
        });
      }
      return list;
    };

    let chapters = collect(doc);
    if (chapters.length < 2) {
      res = await helpers.fetch(resolved, { referer: BASE, useWebView: true });
      resolved = res.url || resolved;
      origin = helpers.originOf(resolved, BASE);
      doc = helpers.parseHtml(res.text);
      const wvChapters = collect(doc);
      if (wvChapters.length > chapters.length) chapters = wvChapters;
    }

    return {
      sourceId: "mangakakalot",
      sourceName: "Mangakakalot",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1, .manga-info-text h1, .entry-title", "Untitled Comic"),
      author:
        String(doc.querySelector(".author, [itemprop='author']")?.textContent || "")
          .replace(/^Author\(s\)\s*:\s*/i, "")
          .trim() || "Mangakakalot",
      description: String(doc.querySelector("#noidungm, .summary, .description, p")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, ".manga-info-pic img, .thumb img, main img", origin),
      url: resolved,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const extractImgs = (d) => {
      const out = [];
      const seen = new Set();
      for (const img of d.querySelectorAll(".container-chapter-reader img, #readerarea img, .reading-content img, main img")) {
        const src = helpers.extractImageUrl(img, origin);
        if (!src || seen.has(src)) continue;
        if (/logo|icon|avatar|banner|spinner|loading|goku\/icon/i.test(src)) continue;
        seen.add(src);
        out.push(src);
      }
      return out;
    };

    let res = await helpers.fetch(chapterUrl, { referer: `${origin}/` });
    let doc = helpers.parseHtml(res.text);
    let images = extractImgs(doc);
    if (!images.length) {
      res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, useWebView: true });
      doc = helpers.parseHtml(res.text);
      images = extractImgs(doc);
    }
    if (!images.length) throw new Error("No comic pages found on Mangakakalot.");
    return {
      sourceId: "mangakakalot",
      mediaType: "comic",
      url: res.url || chapterUrl,
      title: helpers.pickTitle(doc, "h1, .entry-title, title", "Chapter"),
      images,
      referer: `${origin}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};