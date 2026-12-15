// ZNReader Comic Source: Comix (v1)
const BASE = "https://comix.li";

function parseComicCards(doc, origin) {
  const out = [];
  const seen = new Set();
  const cards = doc.querySelectorAll("article, .manga-item, .comic-item, .grid a[href*='/comic/'], .grid a[href*='/manga/'], .grid a[href*='/title/'], .list-item");
  for (const el of cards) {
    const a = el.tagName === "A" ? el : el.querySelector("a[href*='/comic/'], a[href*='/manga/'], a[href*='/title/'], h3 a, h2 a, a[href]");
    if (!a) continue;
    const href = String(a.getAttribute("href") || "").trim();
    if (!href || /^#|javascript:|\/(genre|tag|search|login|register)/i.test(href)) continue;
    const url = helpers.resolveUrl(href, origin);
    const title = helpers.cleanTitle(
      a.getAttribute("title") || el.querySelector("h2, h3, .title, .name")?.textContent || a.textContent,
      ""
    );
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "Comix",
      cover: helpers.extractImageUrl(el.querySelector("img"), origin),
      sourceId: "comix",
      sourceName: "Comix",
      mediaType: "comic",
    });
  }
  return out;
}

module.exports = {
  id: "comix",
  name: "Comix",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    const urls = [`${BASE}/browser?keyword=${enc}`, `${BASE}/search?keyword=${enc}`, `${BASE}/search?q=${enc}`];
    for (const u of urls) {
      try {
        const res = await helpers.fetch(u, { referer: BASE });
        let list = parseComicCards(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
        if (!helpers.isGlobalSearchActive()) {
          const wv = await helpers.fetch(u, { referer: BASE, useWebView: true });
          list = parseComicCards(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
          if (list.length) return list;
        }
      } catch {
        // try next URL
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
      for (const a of d.querySelectorAll(".chapter-list a[href], #chapter-list a[href], ul.chapters a[href], a[href*='/chapter'], a[href*='-ch-']")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || seen.has(chUrl)) continue;
        seen.add(chUrl);
        list.push({ title: helpers.cleanTitle(a.getAttribute("title") || a.textContent, `Chapter ${list.length + 1}`), url: chUrl });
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
      sourceId: "comix",
      sourceName: "Comix",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1, .title, .manga-title", "Untitled Comic"),
      author: String(doc.querySelector(".author a, .author, [itemprop='author']")?.textContent || "").trim() || "Comix",
      description: String(doc.querySelector(".synopsis, .summary, .description")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, ".cover img, .poster img, main img", origin),
      url: resolved,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const extractImgs = (d) => {
      const out = [];
      const seen = new Set();
      for (const img of d.querySelectorAll(".reading-content img, .chapter-images img, .reader-area img, main img, img")) {
        const src = helpers.extractImageUrl(img, origin);
        if (!src || seen.has(src)) continue;
        if (/avatar|logo|icon|banner|discord|donate|spinner|loading/i.test(src)) continue;
        seen.add(src);
        out.push(src);
      }
      return out;
    };

    let res = await helpers.fetch(chapterUrl, { referer: origin });
    let doc = helpers.parseHtml(res.text);
    let images = extractImgs(doc);
    if (!images.length) {
      res = await helpers.fetch(chapterUrl, { referer: origin, useWebView: true });
      doc = helpers.parseHtml(res.text);
      images = extractImgs(doc);
    }
    if (!images.length) throw new Error("No comic pages found on Comix.");
    return {
      sourceId: "comix",
      mediaType: "comic",
      url: res.url || chapterUrl,
      title: helpers.pickTitle(doc, "h1, .chapter-title, title", "Chapter"),
      images,
      referer: `${origin}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};