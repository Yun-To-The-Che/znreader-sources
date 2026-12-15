// ZNReader Comic Source: Mangakakalot / MangaGoku (v1)
const BASE = "https://www.mangagoku.com";

function parseGokuSearch(doc, origin) {
  const out = [];
  const seen = new Set();
  const cards = doc.querySelectorAll(".story_item, .search-story-item, .list-truyen-item-wrap, .manga-item, .bsx, article");
  for (const card of cards) {
    const a = card.querySelector("h3 a[href], h2 a[href], .story_name a[href], a[href*='/manga/'], a[href*='/comic/'], a[href]");
    if (!a) continue;
    const url = helpers.resolveUrl(a.getAttribute("href"), origin);
    const title = helpers.cleanTitle(a.getAttribute("title") || a.textContent, "");
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: String(card.querySelector(".story_author, .author")?.textContent || "").replace(/^Author\(s\)\s*:\s*/i, "").trim() || "Mangakakalot",
      cover: helpers.extractImageUrl(card.querySelector("img"), origin),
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
    const slugQ = encodeURIComponent(query.trim().replace(/\s+/g, "_"));
    const urls = [`${BASE}/?s=${enc}`, `${BASE}/search/story/${slugQ}`, `${BASE}/search?q=${enc}`];
    for (const u of urls) {
      try {
        const res = await helpers.fetch(u, { referer: BASE });
        const list = parseGokuSearch(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
      } catch {
        // try next
      }
    }
    return [];
  },

  async getNovel(comicUrl) {
    let res = await helpers.fetch(comicUrl, { referer: BASE });
    let resolved = res.url || comicUrl;
    let origin = helpers.originOf(resolved, BASE);
    let doc = helpers.parseHtml(res.text);

    const collect = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll(".chapter-list a[href], #chapterlist a[href], ul.row-content-chapter a[href], .eph-num a[href], a[href*='chapter']")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || seen.has(chUrl)) continue;
        seen.add(chUrl);
        list.push({
          title: helpers.cleanTitle(a.querySelector(".chapternum, .chapter-title")?.textContent || a.getAttribute("title") || a.textContent, `Chapter ${list.length + 1}`),
          url: chUrl,
        });
      }
      return list;
    };

    let chapters = collect(doc);
    if (!chapters.length) {
      res = await helpers.fetch(resolved, { referer: BASE, useWebView: true });
      resolved = res.url || resolved;
      origin = helpers.originOf(resolved, BASE);
      doc = helpers.parseHtml(res.text);
      chapters = collect(doc);
    }

    return {
      sourceId: "mangakakalot",
      sourceName: "Mangakakalot",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1, .manga-info-text h1, .entry-title", "Untitled Comic"),
      author: String(doc.querySelector(".manga-info-text li:nth-child(2), .author, [itemprop='author']")?.textContent || "").replace(/^Author\(s\)\s*:\s*/i, "").trim() || "Mangakakalot",
      description: String(doc.querySelector("#noidungm, #panel-story-info-description, .entry-content, .summary")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, ".manga-info-pic img, .thumb img, .info-image img, main img", origin),
      url: resolved,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const extractImgs = (d) => {
      const out = [];
      const seen = new Set();
      for (const img of d.querySelectorAll(".container-chapter-reader img, #readerarea img, .reading-content img, .chapter-content img")) {
        const src = helpers.extractImageUrl(img, origin);
        if (!src || seen.has(src)) continue;
        if (/logo|icon|avatar|banner|spinner|loading/i.test(src)) continue;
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