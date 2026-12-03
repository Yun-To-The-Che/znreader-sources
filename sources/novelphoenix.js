// ZNReader Source: NovelPhoenix (v3 — Standalone)
const ID = "novelphoenix";
const NAME = "NovelPhoenix";
const BASE = "https://novelphoenix.com";
const BOOK_PREFIX = "/novel";
const MAX_CHAPTER_PAGES = 45;
const SIDEBAR_SEL = "aside, .col-novel-side, .col-truyen-side, .sidebar, #sidebar, .hot-novel, .most-popular";

function isGlobalSearch() {
  return Boolean(helpers.isGlobalSearchActive && helpers.isGlobalSearchActive());
}

function parseSearchHtml(doc, origin) {
  const out = [];
  const seen = new Set();
  const cards = doc.querySelectorAll(
    ".novel-list .novel-item, ul.novel-list li, .search-results .novel-item, .list-novel .row, .novel-item, article"
  );
  for (const card of cards) {
    if (card.closest(SIDEBAR_SEL)) continue;
    const link = card.querySelector(
      `a[href*='${BOOK_PREFIX}/'], a[href*='/book/'], a[href*='/novel/'], h4 a, h3 a, .novel-title a`
    );
    if (!link) continue;
    const url = helpers.resolveUrl(link.getAttribute("href"), origin);
    const title = helpers.cleanTitle(
      link.getAttribute("title") ||
        card.querySelector(".novel-title, .title, h4, h3")?.textContent ||
        link.textContent,
      ""
    );
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const author = String(card.querySelector(".author, .novel-author")?.textContent || "").trim() || NAME;
    const cover = helpers.extractImageUrl(card.querySelector("img"), origin);
    out.push({ title, url, author, cover, sourceId: ID, sourceName: NAME });
  }
  return out;
}

function parseLiveSearchResponse(text, origin) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.html === "string") {
        return parseSearchHtml(helpers.parseHtml(parsed.html), origin);
      }
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.data) ? parsed.data : [];
      const out = [];
      const seen = new Set();
      for (const item of arr) {
        const slug = String(item?.slug || "").trim();
        const rawUrl = item?.url || item?.link || (slug ? `${BOOK_PREFIX}/${slug}` : "");
        const url = helpers.resolveUrl(rawUrl, origin);
        const title = helpers.cleanTitle(item?.title || item?.name, "");
        if (!url || !title || seen.has(url)) continue;
        seen.add(url);
        const cover = helpers.resolveUrl(item?.image || item?.cover || item?.thumb || "", origin);
        out.push({
          title,
          url,
          author: String(item?.author || "").trim() || NAME,
          cover,
          sourceId: ID,
          sourceName: NAME,
        });
      }
      if (out.length) return out;
    } catch {
      // fall through to HTML parsing
    }
  }
  return parseSearchHtml(helpers.parseHtml(trimmed), origin);
}

function collectChaptersFromDoc(doc, origin, out, seen) {
  const links = doc.querySelectorAll("ul.chapter-list li a[href], .chapter-list a[href], #chapters a[href]");
  let added = 0;
  for (const a of links) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!helpers.isLikelyChapterHref(href)) continue;
    const chUrl = helpers.resolveUrl(href, origin);
    const rawTitle =
      a.querySelector(".chapter-title")?.textContent ||
      a.getAttribute("title") ||
      a.textContent;
    const chTitle = helpers.cleanTitle(rawTitle, `Chapter ${out.length + 1}`);
    if (chUrl && !seen.has(chUrl)) {
      seen.add(chUrl);
      out.push({ index: out.length, title: chTitle, url: chUrl });
      added++;
    }
  }
  return added;
}

module.exports = {
  id: ID,
  name: NAME,
  baseUrl: BASE,

  async search(query) {
    const encoded = encodeURIComponent(query);
    let lastErr = null;

    try {
      const ajaxRes = await helpers.fetch(`${BASE}/ajax/searchLive?inputContent=${encoded}`, {
        referer: `${BASE}/search`,
        isAjax: true,
        allowWebViewFallback: false,
        timeoutMs: 9000,
      });
      const live = parseLiveSearchResponse(ajaxRes.text, helpers.originOf(ajaxRes.url, BASE));
      if (live.length) return live;
    } catch (err) {
      lastErr = err;
    }

    const searchUrls = [
      `${BASE}/search?keyword=${encoded}`,
      `${BASE}/search?q=${encoded}`,
    ];
    for (let i = 0; i < searchUrls.length; i++) {
      try {
        const res = await helpers.fetch(searchUrls[i], { referer: BASE });
        const origin = helpers.originOf(res.url, BASE);
        let list = parseSearchHtml(helpers.parseHtml(res.text), origin);
        if (list.length) return list;

        if (!isGlobalSearch() && i === 0) {
          const wv = await helpers.fetch(searchUrls[i], { referer: BASE, useWebView: true });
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
    let res = await helpers.fetch(novelUrl, { referer: BASE });
    let resolvedUrl = res.url || novelUrl;
    let origin = helpers.originOf(resolvedUrl, BASE);
    let doc = helpers.parseHtml(res.text);

    const titleSel = "h1.novel-title, .novel-info h1, .header-body h1, h1";
    let title = helpers.pickTitle(doc, titleSel, "");
    if (!title) {
      res = await helpers.fetch(resolvedUrl, { referer: BASE, useWebView: true });
      resolvedUrl = res.url || resolvedUrl;
      origin = helpers.originOf(resolvedUrl, BASE);
      doc = helpers.parseHtml(res.text);
      title = helpers.pickTitle(doc, titleSel, "Untitled Novel");
    }

    const author =
      Array.from(doc.querySelectorAll(".author span[itemprop='author'], .author a, a[href*='/author/']"))
        .map((a) => String(a.textContent || "").trim())
        .filter(Boolean)
        .join(", ") || NAME;
    const description = String(
      doc.querySelector(".summary .content, .description, .synopsis")?.textContent || ""
    ).trim();
    const cover = helpers.extractCover(
      doc,
      ".fixed-img img, .cover img, .novel-cover img, figure.cover img, img.cover",
      origin
    );

    const chapters = [];
    const seen = new Set();

    // 1. Fast full-list AJAX endpoint if exposed via post_id
    const postIdMatch =
      /post_id['"]?\s*[:=]\s*['"]?(\d+)/i.exec(res.text) ||
      /data-novel-id=['"](\d+)['"]/i.exec(res.text);
    if (postIdMatch?.[1]) {
      try {
        const ajaxUrl = `${origin}/listChapterDataAjax?post_id=${postIdMatch[1]}&draw=1&start=0&length=10000&order[0][column]=2&order[0][dir]=asc`;
        const aRes = await helpers.fetch(ajaxUrl, {
          referer: resolvedUrl,
          isAjax: true,
          allowWebViewFallback: false,
          timeoutMs: 12000,
        });
        const data = aRes.json();
        const rows = Array.isArray(data?.data) ? data.data : [];
        const cleanBook = resolvedUrl.replace(/\/chapters.*$/i, "").replace(/\/+$/, "");
        for (const row of rows) {
          const chNum = row?.n_sort ?? row?.id;
          const chUrl = row?.url
            ? helpers.resolveUrl(row.url, origin)
            : chNum != null
              ? `${cleanBook}/chapter-${chNum}`
              : "";
          const chTitle = helpers.cleanTitle(row?.title, `Chapter ${chapters.length + 1}`);
          if (chUrl && !seen.has(chUrl)) {
            seen.add(chUrl);
            chapters.push({ index: chapters.length, title: chTitle, url: chUrl });
          }
        }
      } catch {
        // fall through to paginated /chapters
      }
    }

    // 2. Paginated /chapters?page=N loader (handles >100 chapter novels cleanly)
    if (!chapters.length) {
      const cleanBook = resolvedUrl.replace(/\/chapters.*$/i, "").replace(/\/+$/, "");
      const chBaseUrl = `${cleanBook}/chapters`;
      let firstPageDoc = doc;
      try {
        const p1Res = await helpers.fetch(chBaseUrl, { referer: resolvedUrl });
        firstPageDoc = helpers.parseHtml(p1Res.text);
      } catch {
        // use detail doc
      }
      collectChaptersFromDoc(firstPageDoc, origin, chapters, seen);

      let totalPages = 1;
      firstPageDoc.querySelectorAll(".pagination a[href*='page='], ul.pagination li a").forEach((a) => {
        const m = /page=(\d+)/.exec(String(a.getAttribute("href") || ""));
        if (m) totalPages = Math.max(totalPages, Number(m[1]) || 1);
        const numText = Number(String(a.textContent || "").trim());
        if (Number.isInteger(numText) && numText > totalPages && numText < 500) {
          totalPages = numText;
        }
      });
      totalPages = Math.min(MAX_CHAPTER_PAGES, totalPages);

      if (totalPages > 1) {
        const BATCH = 4;
        for (let p = 2; p <= totalPages; p += BATCH) {
          const batchPages = [];
          for (let k = p; k < p + BATCH && k <= totalPages; k++) batchPages.push(k);
          const settled = await Promise.allSettled(
            batchPages.map((pg) =>
              helpers.fetch(`${chBaseUrl}?page=${pg}`, {
                referer: chBaseUrl,
                allowWebViewFallback: false,
                timeoutMs: 12000,
              })
            )
          );
          let addedInBatch = 0;
          for (const s of settled) {
            if (s.status === "fulfilled") {
              addedInBatch += collectChaptersFromDoc(helpers.parseHtml(s.value.text), origin, chapters, seen);
            }
          }
          if (addedInBatch === 0) break;
        }
      }
    }

    return {
      sourceId: ID,
      sourceName: NAME,
      title: title || "Untitled Novel",
      author,
      description,
      cover,
      url: resolvedUrl,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const ref = helpers.originOf(chapterUrl, BASE);
    let res = await helpers.fetch(chapterUrl, { referer: ref });
    let doc = helpers.parseHtml(res.text);

    const contentSel = "#content, .chapter-content, #chapter-container, #chapter-content, article .content";
    const titleSel = ".chapter-title, .chr-title, .titles h2, .chapter-header h1, h2, h1";
    const removeSel = ".nf-ads, .box-ads, .chapter-note";

    let paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel), removeSel);
    if (!paragraphs.length) {
      res = await helpers.fetch(chapterUrl, { referer: ref, useWebView: true });
      doc = helpers.parseHtml(res.text);
      paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel), removeSel);
    }

    if (!paragraphs.length) {
      throw new Error(`Could not extract chapter text from ${NAME}.`);
    }

    const title = helpers.pickTitle(doc, titleSel, "Chapter");
    return { sourceId: ID, url: res.url || chapterUrl, title, paragraphs };
  },
};
