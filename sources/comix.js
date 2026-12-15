// ZNReader Comic Source: Comix (v2)
// Fixed /browse?keyword= route + WebView Cloudflare clearance during Global Search.
const BASE = "https://comix.li";

function parseComixCards(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll("a[href*='/title/'], a[href*='/comic/'], a[href*='/manga/']")) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!href || /\/(?:chapter|read)\b/i.test(href)) continue;
    const url = helpers.resolveUrl(href, origin);
    if (!url || seen.has(url)) continue;
    const card = a.closest("article, li, .item, .card, div");
    const title = helpers.cleanTitle(
      a.getAttribute("title") ||
        card?.querySelector("h2, h3, .title, .name, a[title]")?.textContent ||
        a.textContent,
      ""
    );
    if (!title || title.length < 2 || /^(?:read|manga|manhwa|manhua|browse|home)$/i.test(title)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "Comix",
      cover: helpers.extractImageUrl(card?.querySelector("img"), origin),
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
    const searchUrl = `${BASE}/browse?keyword=${enc}`;
    try {
      const res = await helpers.fetch(searchUrl, { referer: BASE, timeoutMs: 10000 });
      if (!helpers.isCloudflare(res.text)) {
        const list = parseComixCards(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
      }
    } catch {
      // fall through to WebView
    }
    try {
      const wv = await helpers.fetch(searchUrl, { referer: BASE, useWebView: true, timeoutMs: 15000 });
      return parseComixCards(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
    } catch {
      return [];
    }
  },

  async getNovel(comicUrl) {
    let res = await helpers.fetch(comicUrl, { referer: BASE });
    if (helpers.isCloudflare(res.text)) {
      res = await helpers.fetch(comicUrl, { referer: BASE, useWebView: true });
    }
    let resolved = res.url || comicUrl;
    let origin = helpers.originOf(resolved, BASE);
    let doc = helpers.parseHtml(res.text);

    const collect = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll("a[href*='/title/'][href*='/'], .chapter-list a[href], #chapter-list a[href], a[href*='chapter']")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || chUrl === resolved || seen.has(chUrl)) continue;
        if (!/(?:chapter|ch[-.]?\d|\/\d{4,})/i.test(chUrl)) continue;
        seen.add(chUrl);
        list.push({
          title: helpers.cleanTitle(a.getAttribute("title") || a.textContent, `Chapter ${list.length + 1}`),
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

    let res = await helpers.fetch(chapterUrl, { referer: `${origin}/` });
    let doc = helpers.parseHtml(res.text);
    let images = extractImgs(doc);
    if (!images.length) {
      res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, useWebView: true });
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