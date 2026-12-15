// ZNReader Comic Source: Weeb Central (v2)
// Preserves real chapter/episode titles and enforces strict ascending chapter order (Ch 1 -> Latest).
const BASE = "https://weebcentral.com";

function parseSeriesCards(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll("a[href*='/series/']")) {
    const rawHref = String(a.getAttribute("href") || "").trim();
    if (!rawHref.includes("/series/")) continue;
    const url = helpers.resolveUrl(rawHref, origin);
    if (!url || seen.has(url)) continue;
    const card = a.closest("article, section, li, div");
    const titleEl = card?.querySelector("h2, h3, .text-ellipsis, .line-clamp-2") || a;
    const title = helpers.cleanTitle(a.getAttribute("title") || titleEl?.textContent || a.textContent, "");
    if (!title || title.length < 2) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "Weeb Central",
      cover: helpers.extractImageUrl(card?.querySelector("img, source"), origin),
      sourceId: "weebcentral",
      sourceName: "Weeb Central",
      mediaType: "comic",
    });
  }
  return out;
}

function extractChapterNum(title) {
  const m = /(?:ch(?:apter)?\.?\s*|ep(?:isode)?\.?\s*|vol(?:ume)?\.?\s*|#)(\d+(?:\.\d+)?)/i.exec(String(title || ""));
  return m ? Number(m[1]) : null;
}

function ensureAscendingChapters(list) {
  if (!Array.isArray(list) || list.length < 2) return list || [];
  const firstN = extractChapterNum(list[0]?.title);
  const lastN = extractChapterNum(list[list.length - 1]?.title);
  const shouldReverse =
    (firstN !== null && lastN !== null && firstN > lastN) ||
    (firstN === null && lastN === null);
  const ordered = shouldReverse ? [...list].reverse() : [...list];
  return ordered.map((ch, idx) => ({ ...ch, index: idx }));
}

module.exports = {
  id: "weebcentral",
  name: "Weeb Central",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    const urls = [
      `${BASE}/search/data?author=&text=${enc}&sort=Best+Match&order=Descending&official=Any&display_mode=Full+Display`,
      `${BASE}/search?text=${enc}`,
    ];
    let lastErr = null;
    for (const u of urls) {
      try {
        const res = await helpers.fetch(u, { referer: `${BASE}/search`, isAjax: u.includes("/data") });
        const list = parseSeriesCards(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;
      } catch (e) {
        lastErr = e;
      }
    }
    if (lastErr) throw lastErr;
    return [];
  },

  async getNovel(seriesUrl) {
    const res = await helpers.fetch(seriesUrl, { referer: BASE });
    const resolved = res.url || seriesUrl;
    const origin = helpers.originOf(resolved, BASE);
    const doc = helpers.parseHtml(res.text);

    const title = helpers.pickTitle(doc, "h1, section h1", "Untitled Comic");
    const cover = helpers.extractCover(doc, "picture img, img[alt*='cover' i], main img", origin);
    const author =
      Array.from(doc.querySelectorAll("a[href*='author='], a[href*='/author/']"))
        .map((a) => String(a.textContent || "").trim())
        .filter(Boolean)
        .join(", ") || "Weeb Central";
    const description = String(
      doc.querySelector("section p.whitespace-pre-line, section p.text-sm, .description")?.textContent || ""
    ).trim();

    const collectChapters = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll("a[href*='/chapters/']")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!href) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || seen.has(chUrl)) continue;
        seen.add(chUrl);
        const labelSpan = a.querySelector("span.grow > span:first-child, span.grow span:first-child");
        const rawT = labelSpan ? labelSpan.textContent : a.textContent;
        const chTitle = helpers.cleanTitle(
          String(rawT || "").replace(/\bLast\s*Read\b/gi, "").replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, ""),
          `Chapter ${list.length + 1}`
        );
        list.push({ title: chTitle, url: chUrl });
      }
      return list;
    };

    let chapters = [];
    const m = /\/series\/([^/?#]+)/i.exec(resolved);
    if (m && m[1]) {
      try {
        const fullRes = await helpers.fetch(`${origin}/series/${m[1]}/full-chapter-list`, {
          referer: resolved,
          isAjax: true,
        });
        chapters = collectChapters(helpers.parseHtml(fullRes.text));
      } catch {
        // fall through to inline list
      }
    }
    if (!chapters.length) chapters = collectChapters(doc);

    return {
      sourceId: "weebcentral",
      sourceName: "Weeb Central",
      mediaType: "comic",
      title,
      author,
      description,
      cover,
      url: resolved,
      chapters: ensureAscendingChapters(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const m = /\/chapters\/([^/?#]+)/i.exec(chapterUrl);
    let doc = null;
    if (m && m[1]) {
      try {
        const imgRes = await helpers.fetch(
          `${origin}/chapters/${m[1]}/images?is_prev=False&current_page=1&reading_style=long_strip`,
          { referer: chapterUrl, isAjax: true }
        );
        doc = helpers.parseHtml(imgRes.text);
      } catch {
        // fallback below
      }
    }
    if (!doc || !doc.querySelectorAll("img").length) {
      const res = await helpers.fetch(chapterUrl, { referer: origin });
      doc = helpers.parseHtml(res.text);
    }

    const images = [];
    const seen = new Set();
    for (const img of doc.querySelectorAll("section img, main img, img")) {
      const src = helpers.extractImageUrl(img, origin);
      if (!src || seen.has(src)) continue;
      if (/avatar|logo|icon|brand|banner|spinner|loading|chapter-badge|new-chapter/i.test(src)) continue;
      seen.add(src);
      images.push(src);
    }
    if (!images.length) throw new Error("No comic pages found on Weeb Central.");
    const realTitle = helpers.pickTitle(doc, "h1", "");
    return {
      sourceId: "weebcentral",
      mediaType: "comic",
      url: chapterUrl,
      title: realTitle || "",
      images,
      referer: `${origin}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};