// ZNReader Source: NovelBin (v3)
// Resilient chapter extraction across /ajax/chapter-archive, /ajax/chapter-option,
// inline #tab-chapters DOM, and WebView fallback.
const base = helpers.createNovelFullSource({
  id: "novelbin",
  name: "NovelBin",
  baseUrl: "https://novelbin.com",
  mirrors: ["https://novelbin.me", "https://novelbin.xyz"],
  legacyDomains: [
    "novelbin.com",
    "novelbin.me",
    "novelbin.net",
    "novelbin.xyz",
    "novelbin.lanovels.net",
  ],
  searchPaths: ["/search?keyword={query}"],
  useAjaxFirst: true,
  selectors: {
    detailTitle: "h3.title, .desc h3, h1.title, .book-info h1, h1",
    chapterTitle: ".chr-text, .chr-title, .chapter-title, h2 .chr-text, h2, h1",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
    removeSelectors:
      "#comments, .comments, .comment-section, .chapter-comments, .chapter-nav, .report-btn, .unlock-buttons",
  },
});

function collectCandidateIds(doc, htmlText, novelUrl) {
  const ids = [];
  const add = (val) => {
    const clean = String(val || "").trim();
    if (clean && !ids.includes(clean)) ids.push(clean);
  };

  add(doc.querySelector("#rating")?.getAttribute("data-novel-id"));
  doc.querySelectorAll("[data-novel-id]").forEach((el) => add(el.getAttribute("data-novel-id")));
  add(doc.querySelector("input#novel-id, input[name='novelId'], input#truyen-id")?.getAttribute("value"));

  const raw = String(htmlText || "");
  for (const m of raw.matchAll(/data-novel-id\s*=\s*["']([^"']+)["']/gi)) {
    add(m[1]);
  }
  for (const m of raw.matchAll(/novelId\s*[:=]\s*["']([^"'&?#]+)["']/gi)) {
    add(m[1]);
  }

  try {
    const slug = new URL(novelUrl).pathname
      .replace(/\/+$/, "")
      .split("/")
      .pop()
      .replace(/\.html$/i, "");
    add(slug);
  } catch {
    // ignore malformed URL
  }
  return ids;
}

function parseChaptersFromDoc(doc, origin, slug = "") {
  const list = [];
  const seen = new Set();

  const pushChapter = (rawHref, rawTitle) => {
    const href = String(rawHref || "").trim();
    if (!helpers.isLikelyChapterHref(href)) return;
    if (/\/(?:genre|tag|author|sort|search|user|login)\//i.test(href)) return;
    const chUrl = helpers.resolveUrl(href, origin);
    if (!chUrl || seen.has(chUrl)) return;
    seen.add(chUrl);
    const chTitle = helpers.cleanTitle(rawTitle, `Chapter ${list.length + 1}`);
    list.push({ index: list.length, title: chTitle, url: chUrl });
  };

  let links = Array.from(
    doc.querySelectorAll(
      ".list-chapter li a[href], ul.list-chapter a[href], #list-chapter a[href], #tab-chapters a[href], .panel-body li a[href], .chapter-list a[href]"
    )
  );
  if (!links.length && !doc.querySelector("header, nav, .navbar")) {
    links = Array.from(doc.querySelectorAll("a[href]"));
  }
  for (const a of links) {
    const rawTitle =
      a.getAttribute("title") ||
      a.querySelector(".nchr-text, .chapter-title")?.textContent ||
      a.textContent;
    pushChapter(a.getAttribute("href"), rawTitle);
  }
  if (list.length) return helpers.normalizeChapterOrder(list);

  // /ajax/chapter-option returns <select><option value="...">
  const opts = Array.from(doc.querySelectorAll("option[value]"));
  for (const opt of opts) {
    pushChapter(opt.getAttribute("value"), opt.textContent);
  }
  if (list.length) return helpers.normalizeChapterOrder(list);

  // Last-resort scan for direct chapter URLs on the novel page
  const fallbackSel = slug
    ? `a[href*="/${slug}/"], a[href*="chapter"]`
    : 'a[href*="chapter"]';
  for (const a of doc.querySelectorAll(fallbackSel)) {
    const href = String(a.getAttribute("href") || "");
    if (href.includes("#")) continue;
    pushChapter(href, a.getAttribute("title") || a.textContent);
  }
  return helpers.normalizeChapterOrder(list);
}

module.exports = {
  id: base.id,
  name: base.name,
  baseUrl: base.baseUrl,

  search(query) {
    return base.search(query);
  },

  async getNovel(novelUrl) {
    const details = await base.getNovel(novelUrl);
    if (details.title !== "Untitled Novel" && Array.isArray(details.chapters) && details.chapters.length > 1) {
      return details;
    }

    try {
      const targetUrl = details.url || novelUrl;
      const wvRes = await helpers.fetch(targetUrl, {
        referer: base.baseUrl,
        useWebView: true,
      });
      const resolvedUrl = wvRes.url || targetUrl;
      const origin = helpers.originOf(resolvedUrl, base.baseUrl);
      const doc = helpers.parseHtml(wvRes.text);

      let title = helpers.pickTitle(doc, "h3.title, .desc h3, h1.title, .book-info h1, h1", "");
      if (!title) {
        const ogTitle = doc.querySelector("meta[property='og:title']")?.getAttribute("content") || "";
        title = helpers.cleanTitle(ogTitle.replace(/\s*[-|]\s*Novel\s*Bin.*$/i, ""), "");
      }

      const ids = collectCandidateIds(doc, wvRes.text, resolvedUrl);
      const slug = ids.length ? ids[ids.length - 1] : "";
      let bestChapters = Array.isArray(details.chapters) ? details.chapters : [];

      const inlineChapters = parseChaptersFromDoc(doc, origin, slug);
      if (inlineChapters.length > bestChapters.length) {
        bestChapters = inlineChapters;
      }

      if (bestChapters.length <= 1) {
        const epPaths = ["chapter-archive", "chapter-option"];
        outer: for (const cid of ids) {
          const enc = encodeURIComponent(cid);
          for (const ep of epPaths) {
            const ajaxUrl = `${origin}/ajax/${ep}?novelId=${enc}`;
            for (const useWebView of [false, true]) {
              try {
                const res = await helpers.fetch(ajaxUrl, {
                  referer: resolvedUrl,
                  isAjax: !useWebView,
                  useWebView,
                  allowWebViewFallback: false,
                });
                const parsed = parseChaptersFromDoc(helpers.parseHtml(res.text), origin, slug);
                if (parsed.length > bestChapters.length) {
                  bestChapters = parsed;
                  if (bestChapters.length > 1) break outer;
                }
              } catch {
                // try next mode / endpoint
              }
            }
          }
        }
      }

      const cover =
        details.cover ||
        helpers.extractCover(doc, ".book img, .books img, img.cover, img.lazy", origin);
      const description =
        details.description ||
        String(doc.querySelector(".desc-text, .summary .content")?.textContent || "").trim();

      return {
        ...details,
        title: title || details.title || "Untitled Novel",
        cover,
        description,
        url: resolvedUrl,
        chapters: bestChapters,
      };
    } catch {
      return details;
    }
  },

  getChapter(chapterUrl) {
    return base.getChapter(chapterUrl);
  },
};
