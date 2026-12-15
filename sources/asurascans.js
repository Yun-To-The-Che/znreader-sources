// ZNReader Comic Source: Asura Scans (v1)
const BASE = "https://asurascans.com";

function parseAsuraSearch(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll("a[href*='/comics/'], a[href*='/series/']")) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!href || /\/chapter\//i.test(href)) continue;
    const url = helpers.resolveUrl(href, origin);
    const title = helpers.cleanTitle(
      a.getAttribute("title") || a.querySelector("span.block, h3, h4, .font-bold")?.textContent || a.textContent,
      ""
    );
    if (!url || !title || title.length < 2 || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "Asura Scans",
      cover: helpers.extractImageUrl(a.querySelector("img"), origin),
      sourceId: "asurascans",
      sourceName: "Asura Scans",
      mediaType: "comic",
    });
  }
  return out;
}

module.exports = {
  id: "asurascans",
  name: "Asura Scans",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    const urls = [`${BASE}/comics?name=${enc}`, `${BASE}/series?name=${enc}`, `${BASE}/?s=${enc}`];
    for (const u of urls) {
      try {
        const res = await helpers.fetch(u, { referer: `${BASE}/comics` });
        let list = parseAsuraSearch(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
        if (!helpers.isGlobalSearchActive()) {
          const wv = await helpers.fetch(u, { referer: `${BASE}/comics`, useWebView: true });
          list = parseAsuraSearch(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
          if (list.length) return list;
        }
      } catch {
        // try next
      }
    }
    return [];
  },

  async getNovel(comicUrl) {
    let res = await helpers.fetch(comicUrl, { referer: `${BASE}/comics` });
    let resolved = res.url || comicUrl;
    let origin = helpers.originOf(resolved, BASE);
    let doc = helpers.parseHtml(res.text);

    const collect = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll("a[href*='/chapter/'], .chapter-list a[href], #chapterlist a[href]")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || seen.has(chUrl)) continue;
        seen.add(chUrl);
        const chTitle = helpers.cleanTitle(a.querySelector("h3, span")?.textContent || a.textContent, `Chapter ${list.length + 1}`);
        list.push({ title: chTitle, url: chUrl });
      }
      return list;
    };

    let chapters = collect(doc);
    if (!chapters.length) {
      res = await helpers.fetch(resolved, { referer: `${BASE}/comics`, useWebView: true });
      resolved = res.url || resolved;
      origin = helpers.originOf(resolved, BASE);
      doc = helpers.parseHtml(res.text);
      chapters = collect(doc);
    }

    return {
      sourceId: "asurascans",
      sourceName: "Asura Scans",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1, span.text-xl.font-bold, .entry-title", "Untitled Comic"),
      author: "Asura Scans",
      description: String(doc.querySelector(".font-medium.text-sm, .entry-content, .synopsis")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, "img[alt*='poster' i], img[alt*='cover' i], main img", origin),
      url: resolved,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const extractImgs = (d) => {
      const out = [];
      const seen = new Set();
      for (const img of d.querySelectorAll("img[alt*='chapter page' i], #readerarea img, .reading-content img, main img")) {
        const src = helpers.extractImageUrl(img, origin);
        if (!src || seen.has(src)) continue;
        if (/logo|icon|avatar|discord|end-page|credit|banner|placeholder/i.test(src)) continue;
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
    if (!images.length) throw new Error("No comic pages found on Asura Scans.");
    return {
      sourceId: "asurascans",
      mediaType: "comic",
      url: res.url || chapterUrl,
      title: helpers.pickTitle(doc, "h1, h2, title", "Chapter"),
      images,
      referer: `${origin}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};