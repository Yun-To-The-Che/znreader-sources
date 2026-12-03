// ZNReader Source: NovelBuddy (v2)
const BASE = "https://novelbuddy.com";
const ORIGINS = ["https://novelbuddy.com", "https://novelbuddy.me"];
const LEGACY = ["novelbuddy.me", "novelbuddy.io"];

function parseSearchDoc(doc, origin) {
  const items = doc.querySelectorAll(".book-item, .book-detailed-item, .list .item");
  const out = [];
  const seen = new Set();
  for (const item of items) {
    const link = item.querySelector(".title h3 a, .meta .title a, h3 a, a[href*='/novel/']");
    if (!link) continue;
    const url = helpers.resolveUrl(link.getAttribute("href"), origin);
    const title = helpers.cleanTitle(link.getAttribute("title") || link.textContent, "");
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const author =
      String(item.querySelector(".author, .meta .author")?.textContent || "").trim() || "NovelBuddy";
    const cover = helpers.extractImageUrl(item.querySelector(".thumb img, img.lazy, img"), origin);
    out.push({ title, url, author, cover, sourceId: "novelbuddy", sourceName: "NovelBuddy" });
  }
  return out;
}

module.exports = {
  id: "novelbuddy",
  name: "NovelBuddy",
  baseUrl: BASE,

  async search(query) {
    const encoded = encodeURIComponent(query);
    let lastErr = null;
    for (const origin of ORIGINS) {
      const url = `${origin}/search?q=${encoded}`;
      try {
        const res = await helpers.fetch(url, { referer: origin });
        let list = parseSearchDoc(helpers.parseHtml(res.text), helpers.originOf(res.url, origin));
        if (list.length) return list;

        const wv = await helpers.fetch(url, { referer: origin, useWebView: true });
        list = parseSearchDoc(helpers.parseHtml(wv.text), helpers.originOf(wv.url, origin));
        if (list.length) return list;
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr) throw lastErr;
    return [];
  },

  async getNovel(novelUrl) {
    const targetUrl = helpers.rewriteLegacyUrl(novelUrl, BASE, LEGACY);
    let res = await helpers.fetch(targetUrl, { referer: BASE });
    let resolvedUrl = res.url || targetUrl;
    let origin = helpers.originOf(resolvedUrl, BASE);
    let doc = helpers.parseHtml(res.text);
    let title = helpers.pickTitle(doc, ".name.box h1, .detail h1, h1", "");

    if (!title) {
      res = await helpers.fetch(resolvedUrl, { referer: origin, useWebView: true });
      resolvedUrl = res.url || resolvedUrl;
      origin = helpers.originOf(resolvedUrl, BASE);
      doc = helpers.parseHtml(res.text);
      title = helpers.pickTitle(doc, ".name.box h1, .detail h1, h1", "Untitled Novel");
    }

    const author =
      Array.from(doc.querySelectorAll(".meta.box a[href*='authors'], .meta a[href*='author'], .author a"))
        .map((a) => String(a.textContent || "").trim())
        .filter(Boolean)
        .join(", ") || "NovelBuddy";
    const description = String(
      doc.querySelector(".summary .content, .section-body.summary, .summary")?.textContent || ""
    ).trim();
    const cover = helpers.extractCover(doc, ".img-cover img, .book-info img, .thumb img", origin);

    const ids = new Set();
    const idMatch = /bookId\s*=\s*['"]?(\d+)['"]?/.exec(res.text);
    if (idMatch?.[1]) ids.add(idMatch[1]);
    try {
      const slug = new URL(resolvedUrl).pathname.replace(/\/+$/, "").split("/").pop();
      if (slug) ids.add(slug);
    } catch {
      // ignore
    }

    const collected = [];
    const seen = new Set();
    const collect = (d) => {
      for (const a of d.querySelectorAll("#chapter-list li a[href], ul.chapter-list li a[href], li a[href]")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        const chTitle = helpers.cleanTitle(
          a.querySelector(".chapter-title")?.textContent || a.getAttribute("title") || a.textContent,
          `Chapter ${collected.length + 1}`
        );
        if (chUrl && !seen.has(chUrl)) {
          seen.add(chUrl);
          collected.push({ title: chTitle, url: chUrl });
        }
      }
    };

    for (const cid of ids) {
      for (const api of [
        `${origin}/api/manga/${cid}/chapters?source=detail`,
        `${origin}/api/manga/${cid}/chapters`,
      ]) {
        try {
          const apiRes = await helpers.fetch(api, {
            referer: resolvedUrl,
            isAjax: true,
            allowWebViewFallback: false,
          });
          collect(helpers.parseHtml(apiRes.text));
          if (collected.length) break;
        } catch {
          // try next endpoint
        }
      }
      if (collected.length) break;
    }

    if (!collected.length) collect(doc);

    return {
      sourceId: "novelbuddy",
      sourceName: "NovelBuddy",
      title: title || "Untitled Novel",
      author,
      description,
      cover,
      url: resolvedUrl,
      chapters: helpers.normalizeChapterOrder(collected),
    };
  },

  async getChapter(chapterUrl) {
    const targetUrl = helpers.rewriteLegacyUrl(chapterUrl, BASE, LEGACY);
    const ref = helpers.originOf(targetUrl, BASE);
    let res = await helpers.fetch(targetUrl, { referer: ref });
    let doc = helpers.parseHtml(res.text);
    const contentSel =
      ".chapter__content .content-inner, #chapter__content .content-inner, #chapter__content, .content-inner";
    let paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel));

    if (!paragraphs.length) {
      res = await helpers.fetch(targetUrl, { referer: ref, useWebView: true });
      doc = helpers.parseHtml(res.text);
      paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel));
    }

    if (!paragraphs.length) {
      throw new Error("Could not extract chapter text from NovelBuddy.");
    }

    const title = helpers.pickTitle(doc, ".chapter__content h1, .chapter-title, h1, h2", "Chapter");
    return { sourceId: "novelbuddy", url: res.url || targetUrl, title, paragraphs };
  },
};
