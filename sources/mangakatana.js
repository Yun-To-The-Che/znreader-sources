// ZNReader Comic Source: MangaKatana (v1)
// Fast zero-Cloudflare manga & manhwa source with clean server-rendered chapters and thzq image extraction.
const BASE = "https://mangakatana.com";

function parseKatanaCards(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const item of doc.querySelectorAll("#book_list .item, .item")) {
    const a = item.querySelector("h3.title a[href], .title a[href], a[href*='/manga/']");
    if (!a) continue;
    const url = helpers.resolveUrl(a.getAttribute("href"), origin);
    const title = helpers.cleanTitle(a.getAttribute("title") || a.textContent, "");
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "MangaKatana",
      cover: helpers.extractImageUrl(item.querySelector(".wrap_img img, img"), origin),
      sourceId: "mangakatana",
      sourceName: "MangaKatana",
      mediaType: "comic",
    });
  }
  return out;
}

module.exports = {
  id: "mangakatana",
  name: "MangaKatana",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    const url = `${BASE}/?search=${enc}&search_by=book_name`;
    const res = await helpers.fetch(url, { referer: BASE, timeoutMs: 12000 });
    const resolved = res.url || url;
    const origin = helpers.originOf(resolved, BASE);
    const doc = helpers.parseHtml(res.text);

    if (/\/manga\/[^/?#]+/i.test(resolved) && !resolved.includes("search=")) {
      const title = helpers.pickTitle(doc, "h1.heading, h1", query);
      return [{
        title,
        url: resolved,
        author: String(doc.querySelector(".authors a")?.textContent || "").trim() || "MangaKatana",
        cover: helpers.extractCover(doc, ".cover img, .d-cell-small img", origin),
        sourceId: "mangakatana",
        sourceName: "MangaKatana",
        mediaType: "comic",
      }];
    }
    return parseKatanaCards(doc, origin);
  },

  async getNovel(comicUrl) {
    const res = await helpers.fetch(comicUrl, { referer: BASE, timeoutMs: 12000 });
    const resolved = res.url || comicUrl;
    const origin = helpers.originOf(resolved, BASE);
    const doc = helpers.parseHtml(res.text);

    const chapters = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll(".chapters .chapter a[href], tr .chapter a[href]")) {
      const href = String(a.getAttribute("href") || "").trim();
      if (!helpers.isLikelyChapterHref(href)) continue;
      const chUrl = helpers.resolveUrl(href, origin);
      if (!chUrl || seen.has(chUrl)) continue;
      seen.add(chUrl);
      chapters.push({
        title: helpers.cleanTitle(a.textContent, `Chapter ${chapters.length + 1}`),
        url: chUrl,
      });
    }

    chapters.reverse();
    const indexed = chapters.map((c, idx) => ({ ...c, index: idx }));

    return {
      sourceId: "mangakatana",
      sourceName: "MangaKatana",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1.heading, h1", "Untitled Comic"),
      author:
        Array.from(doc.querySelectorAll(".authors a"))
          .map((a) => String(a.textContent || "").trim())
          .filter(Boolean)
          .join(", ") || "MangaKatana",
      description: String(doc.querySelector(".summary p, .summary")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, ".cover img, .d-cell-small img", origin),
      url: resolved,
      chapters: indexed,
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, timeoutMs: 12000 });
    const raw = String(res.text || "");
    const images = [];
    const seen = new Set();

    for (const m of raw.matchAll(/var\s+(?:thzq|ytaw|htzq)\s*=\s*\[([\s\S]*?)\]\s*;/gi)) {
      for (const u of m[1].matchAll(/['"](https?:\/\/[^'"]+\.(?:jpg|jpeg|png|webp|gif)[^'"]*)['"]/gi)) {
        const src = u[1].trim();
        if (src && !seen.has(src)) {
          seen.add(src);
          images.push(src);
        }
      }
      if (images.length) break;
    }

    if (!images.length) {
      const doc = helpers.parseHtml(raw);
      for (const img of doc.querySelectorAll("#imgs img, .wrap_img img")) {
        const src = helpers.extractImageUrl(img, origin);
        if (src && !seen.has(src)) {
          seen.add(src);
          images.push(src);
        }
      }
    }

    if (!images.length) throw new Error("No comic pages found on MangaKatana.");
    return {
      sourceId: "mangakatana",
      mediaType: "comic",
      url: res.url || chapterUrl,
      title: "",
      images,
      referer: `${BASE}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};