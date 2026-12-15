// ZNReader Comic Source: MangaFire (v2)
// Solves Cloudflare challenge shell during Global Search via WebView fallback.
const BASE = "https://mangafire.to";

function parseFireCards(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const unit of doc.querySelectorAll(".unit, .original.card-lg .unit, .item")) {
    const a = unit.querySelector(".info a[href*='/manga/'], a.poster[href*='/manga/'], a[href*='/manga/']");
    if (!a) continue;
    const url = helpers.resolveUrl(a.getAttribute("href"), origin);
    const title = helpers.cleanTitle(
      unit.querySelector(".info a")?.textContent || a.getAttribute("title") || a.textContent,
      ""
    );
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "MangaFire",
      cover: helpers.extractImageUrl(unit.querySelector("img"), origin),
      sourceId: "mangafire",
      sourceName: "MangaFire",
      mediaType: "comic",
    });
  }
  return out;
}

module.exports = {
  id: "mangafire",
  name: "MangaFire",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const url = `${BASE}/filter?keyword=${encodeURIComponent(query)}`;
    try {
      const res = await helpers.fetch(url, { referer: BASE, timeoutMs: 9000 });
      if (!helpers.isCloudflare(res.text)) {
        const list = parseFireCards(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
      }
    } catch {
      // fall through to WebView
    }
    try {
      const wv = await helpers.fetch(url, { referer: BASE, useWebView: true, timeoutMs: 15000 });
      return parseFireCards(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
    } catch {
      return [];
    }
  },

  async getNovel(comicUrl) {
    const res = await helpers.fetch(comicUrl, { referer: BASE, useWebView: true });
    const resolved = res.url || comicUrl;
    const origin = helpers.originOf(resolved, BASE);
    const doc = helpers.parseHtml(res.text);

    const chapters = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll("ul.scroll-sm li a[href], .list-body a[href*='/read/'], a[href*='/read/']")) {
      const href = String(a.getAttribute("href") || "").trim();
      if (!href.includes("/read/")) continue;
      const chUrl = helpers.resolveUrl(href, origin);
      if (!chUrl || seen.has(chUrl)) continue;
      seen.add(chUrl);
      const chTitle = helpers.cleanTitle(
        a.getAttribute("title") || a.querySelector("span")?.textContent || a.textContent,
        `Chapter ${chapters.length + 1}`
      );
      chapters.push({ title: chTitle, url: chUrl });
    }

    return {
      sourceId: "mangafire",
      sourceName: "MangaFire",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1[itemprop='name'], .info h1, h1", "Untitled Comic"),
      author: String(doc.querySelector("a[href*='/author/']")?.textContent || "").trim() || "MangaFire",
      description: String(doc.querySelector(".description, #synopsis")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, ".poster img, main img", origin),
      url: resolved,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, useWebView: true });
    const doc = helpers.parseHtml(res.text);
    const images = [];
    const seen = new Set();
    for (const img of doc.querySelectorAll(".pages img, .page img, #pages img, main img")) {
      const src = helpers.extractImageUrl(img, origin);
      if (!src || seen.has(src)) continue;
      if (/logo|icon|avatar|spinner|loading/i.test(src)) continue;
      seen.add(src);
      images.push(src);
    }
    if (!images.length) throw new Error("No readable pages extracted from MangaFire.");
    return {
      sourceId: "mangafire",
      mediaType: "comic",
      url: res.url || chapterUrl,
      title: helpers.pickTitle(doc, "h1, .chapter-title, title", "Chapter"),
      images,
      referer: `${origin}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};