// ZNReader Source: NovelArchive (v3 — Standalone)
const BASE = "https://novelarchive.st";
const LEGACY = ["novelarchive.cc", "novelarchive.org"];
const SIDEBAR_SEL = "aside, .sidebar, #sidebar, .hot-novel, .most-popular";

function isGlobalSearch() {
  return Boolean(helpers.isGlobalSearchActive && helpers.isGlobalSearchActive());
}

function parseSearchJson(data, origin) {
  const arr = Array.isArray(data)
    ? data
    : Array.isArray(data?.novels)
      ? data.novels
      : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.results)
          ? data.results
          : [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const id = String(item?._id || item?.id || "").trim();
    const rawUrl = item?.url || item?.link || (id ? `/novel?id=${encodeURIComponent(id)}` : "");
    const url = helpers.resolveUrl(rawUrl, origin);
    const title = helpers.cleanTitle(item?.title || item?.name, "");
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const cover = helpers.resolveUrl(item?.cover || item?.coverUrl || item?.image || "", origin);
    out.push({
      title,
      url,
      author: String(item?.author || "").trim() || "NovelArchive",
      cover,
      sourceId: "novelarchive",
      sourceName: "NovelArchive",
    });
  }
  return out;
}

function parseSearchHtml(doc, origin) {
  const out = [];
  const seen = new Set();
  const cards = doc.querySelectorAll(
    "a[href*='/novel?id='], a[href*='/novel/'], .novel-card, .novel-item, .book-item, article"
  );
  for (const node of cards) {
    if (node.closest(SIDEBAR_SEL)) continue;
    const link = node.tagName === "A" ? node : node.querySelector("a[href*='/novel']");
    if (!link) continue;
    const url = helpers.resolveUrl(link.getAttribute("href"), origin);
    const title = helpers.cleanTitle(
      link.getAttribute("title") ||
        node.querySelector("h2, h3, h4, .title, .novel-title")?.textContent ||
        link.textContent,
      ""
    );
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const author = String(node.querySelector(".author")?.textContent || "").trim() || "NovelArchive";
    const cover = helpers.extractImageUrl(node.querySelector("img"), origin);
    out.push({ title, url, author, cover, sourceId: "novelarchive", sourceName: "NovelArchive" });
  }
  return out;
}

module.exports = {
  id: "novelarchive",
  name: "NovelArchive",
  baseUrl: BASE,

  async search(query) {
    const encoded = encodeURIComponent(query);
    const apiEndpoints = [
      `${BASE}/api/novels/search?q=${encoded}`,
      `${BASE}/api/search?q=${encoded}`,
      `${BASE}/api/novels?search=${encoded}`,
    ];
    for (const ep of apiEndpoints) {
      try {
        const res = await helpers.fetch(ep, {
          referer: BASE,
          isAjax: true,
          allowWebViewFallback: false,
          timeoutMs: 8000,
        });
        const t = res.text.trim();
        if (t.startsWith("{") || t.startsWith("[")) {
          const list = parseSearchJson(res.json(), BASE);
          if (list.length) return list;
        }
      } catch {
        // try next endpoint
      }
    }

    const htmlUrls = [
      `${BASE}/search?q=${encoded}`,
      `${BASE}/search?keyword=${encoded}`,
    ];
    let lastErr = null;
    for (let i = 0; i < htmlUrls.length; i++) {
      try {
        const res = await helpers.fetch(htmlUrls[i], { referer: BASE });
        let list = parseSearchHtml(helpers.parseHtml(res.text), helpers.originOf(res.url, BASE));
        if (list.length) return list;

        if (!isGlobalSearch() && i === 0) {
          const wv = await helpers.fetch(htmlUrls[i], { referer: BASE, useWebView: true });
          list = parseSearchHtml(helpers.parseHtml(wv.text), helpers.originOf(wv.url, BASE));
          if (list.length) return list;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr) throw lastErr;
    return [];
  },

  async getNovel(novelUrl) {
    const targetUrl = helpers.rewriteLegacyUrl(novelUrl, BASE, LEGACY);
    let novelId = "";
    try {
      const u = new URL(targetUrl);
      novelId = u.searchParams.get("id") || u.pathname.replace(/\/+$/, "").split("/").pop() || "";
    } catch {
      // ignore
    }

    if (novelId) {
      try {
        const apiRes = await helpers.fetch(`${BASE}/api/novels/${encodeURIComponent(novelId)}`, {
          referer: targetUrl,
          isAjax: true,
          allowWebViewFallback: false,
          timeoutMs: 10000,
        });
        if (apiRes.text.trim().startsWith("{")) {
          const obj = apiRes.json();
          const novel = obj?.novel || obj?.data || obj;
          let rawChapters = Array.isArray(novel?.chapters) ? novel.chapters : [];
          if (!rawChapters.length) {
            try {
              const chRes = await helpers.fetch(
                `${BASE}/api/novels/${encodeURIComponent(novelId)}/chapters`,
                { referer: targetUrl, isAjax: true, allowWebViewFallback: false, timeoutMs: 10000 }
              );
              const ct = chRes.text.trim();
              if (ct.startsWith("{") || ct.startsWith("[")) {
                const chJson = chRes.json();
                rawChapters = Array.isArray(chJson)
                  ? chJson
                  : Array.isArray(chJson?.chapters)
                    ? chJson.chapters
                    : Array.isArray(chJson?.data)
                      ? chJson.data
                      : [];
              }
            } catch {
              // ignore
            }
          }
          if (novel?.title || rawChapters.length) {
            const chapters = rawChapters
              .map((c, i) => {
                const cid = c?._id || c?.id || c?.number || i + 1;
                const chUrl = helpers.resolveUrl(
                  c?.url || `/chapter?novelId=${encodeURIComponent(novelId)}&id=${encodeURIComponent(cid)}`,
                  BASE
                );
                return {
                  index: i,
                  title: helpers.cleanTitle(c?.title || c?.name, `Chapter ${i + 1}`),
                  url: chUrl,
                };
              })
              .filter((c) => c.url);
            return {
              sourceId: "novelarchive",
              sourceName: "NovelArchive",
              title: helpers.cleanTitle(novel?.title, "Untitled Novel"),
              author: String(novel?.author || "").trim() || "NovelArchive",
              description: String(novel?.synopsis || novel?.description || "").trim(),
              cover: helpers.resolveUrl(novel?.cover || novel?.coverUrl || "", BASE),
              url: targetUrl,
              chapters: helpers.normalizeChapterOrder(chapters),
            };
          }
        }
      } catch {
        // fall through to HTML / WebView
      }
    }

    let res = await helpers.fetch(targetUrl, { referer: BASE });
    let resolvedUrl = res.url || targetUrl;
    let origin = helpers.originOf(resolvedUrl, BASE);
    let doc = helpers.parseHtml(res.text);

    const collect = (d) => {
      const list = [];
      const seen = new Set();
      for (const a of d.querySelectorAll("a[href*='chapter'], .chapter-list a[href], #chapter-list a[href]")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        const chTitle = helpers.cleanTitle(a.getAttribute("title") || a.textContent, `Chapter ${list.length + 1}`);
        if (chUrl && !seen.has(chUrl)) {
          seen.add(chUrl);
          list.push({ title: chTitle, url: chUrl });
        }
      }
      return list;
    };

    let chapters = collect(doc);
    if (!chapters.length) {
      try {
        res = await helpers.fetch(resolvedUrl, { referer: BASE, useWebView: true });
        resolvedUrl = res.url || resolvedUrl;
        origin = helpers.originOf(resolvedUrl, BASE);
        doc = helpers.parseHtml(res.text);
        chapters = collect(doc);
      } catch {
        // keep best effort
      }
    }

    const title = helpers.pickTitle(doc, "h1.novel-title, .novel-title, h1, h2", "Untitled Novel");
    const author =
      String(doc.querySelector(".author a, .author, [itemprop='author']")?.textContent || "").trim() ||
      "NovelArchive";
    const description = String(
      doc.querySelector(".synopsis, .summary, .description")?.textContent || ""
    ).trim();
    const cover = helpers.extractCover(doc, ".cover img, img.cover, main img", origin);

    return {
      sourceId: "novelarchive",
      sourceName: "NovelArchive",
      title,
      author,
      description,
      cover,
      url: resolvedUrl,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const targetUrl = helpers.rewriteLegacyUrl(chapterUrl, BASE, LEGACY);
    const ref = helpers.originOf(targetUrl, BASE);
    let res = await helpers.fetch(targetUrl, { referer: ref });
    let doc = helpers.parseHtml(res.text);
    const contentSel = "#chapter-content, .chapter-content, #content, .reading-content, article, main";
    let paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel));

    if (!paragraphs.length) {
      res = await helpers.fetch(targetUrl, { referer: ref, useWebView: true });
      doc = helpers.parseHtml(res.text);
      paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel));
    }

    if (!paragraphs.length) {
      throw new Error("Could not extract chapter text from NovelArchive.");
    }

    const title = helpers.pickTitle(doc, ".chapter-title, h1, h2", "Chapter");
    return { sourceId: "novelarchive", url: res.url || targetUrl, title, paragraphs };
  },
};
