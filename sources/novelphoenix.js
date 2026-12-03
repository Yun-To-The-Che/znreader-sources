// ZNReader Source: NovelPhoenix (v4 — Full Chapter Pagination + Select Range + DataTables Loop)
const ID = "novelphoenix";
const NAME = "NovelPhoenix";
const BASE = "https://novelphoenix.com";
const BOOK_PREFIX = "/novel";
const PREFER_SELECT_RANGE = true;
const MAX_CHAPTER_PAGES = 220;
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
  const links = doc.querySelectorAll(
    "ul.chapter-list li a[href], .chapter-list a[href], #chapters a[href], .chapters-list a[href]"
  );
  let added = 0;
  for (const a of links) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!helpers.isLikelyChapterHref(href)) continue;
    const chUrl = helpers.resolveUrl(href, origin);
    const numSpan = String(a.querySelector(".chapter-no, .chapter-number")?.textContent || "").trim();
    const titleSpan = String(a.querySelector(".chapter-title")?.textContent || "").trim();
    let rawTitle = titleSpan || a.getAttribute("title") || a.textContent || "";
    if (numSpan && titleSpan && !titleSpan.toLowerCase().includes(numSpan.toLowerCase())) {
      rawTitle = /^\d+$/.test(numSpan) ? `Chapter ${numSpan}: ${titleSpan}` : `${numSpan} ${titleSpan}`;
    }
    const chTitle = helpers.cleanTitle(rawTitle, `Chapter ${out.length + 1}`);
    if (chUrl && !seen.has(chUrl)) {
      seen.add(chUrl);
      out.push({ index: out.length, title: chTitle, url: chUrl });
      added++;
    }
  }
  return added;
}

function parseDeclaredChapterCount(doc) {
  if (!doc) return 0;
  // LightNovelPub / NovelFire / NovelPhoenix header stats box
  const statBoxes = doc.querySelectorAll(".header-stats span, .header-stats div, .novel-stats span, .stats span");
  for (const box of statBoxes) {
    const txt = String(box.textContent || "").replace(/\s+/g, " ").trim();
    if (/chapters?/i.test(txt)) {
      const strong = box.querySelector("strong, b, .count");
      const m = /([\d,]+)/.exec(strong ? strong.textContent : txt);
      if (m) {
        const n = Number(m[1].replace(/,/g, ""));
        if (Number.isFinite(n) && n > 0 && n < 50000) return n;
      }
    }
  }
  const headingText = String(doc.querySelector("#chapters, .chapters-header, .chapter-list-header")?.textContent || "");
  const hm = /([\d,]+)\s+chapters?/i.exec(headingText);
  if (hm) {
    const n = Number(hm[1].replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0 && n < 50000) return n;
  }
  return 0;
}

function extractSelectRangeUrls(doc, chBaseUrl, origin) {
  const urls = [];
  const seen = new Set();
  const selects = doc.querySelectorAll(
    "select[aria-label='Chapter range'], select[aria-label*='chapter' i], select[aria-label*='range' i], select.chapter-range, .pagination select, #chapters select"
  );
  for (const sel of selects) {
    const opts = sel.querySelectorAll("option");
    if (opts.length < 2) continue;
    for (const opt of opts) {
      const val = String(opt.getAttribute("value") || "").trim();
      if (!val || val === "#") continue;
      let pageUrl = "";
      if (/^https?:\/\//i.test(val) || val.startsWith("/")) {
        pageUrl = helpers.resolveUrl(val, origin);
      } else if (val.startsWith("?")) {
        pageUrl = `${chBaseUrl}${val}`;
      } else if (/^\d+$/.test(val)) {
        pageUrl = `${chBaseUrl}?page=${val}`;
      } else if (/page=\d+/i.test(val)) {
        pageUrl = helpers.resolveUrl(val, chBaseUrl);
      }
      if (pageUrl && !seen.has(pageUrl)) {
        seen.add(pageUrl);
        urls.push(pageUrl);
      }
    }
    if (urls.length >= 2) break;
  }
  return urls;
}

function extractMaxPageFromPagination(doc) {
  let maxPage = 1;
  doc.querySelectorAll(".pagination a[href*='page='], ul.pagination li a, nav[aria-label*='pagination' i] a").forEach((a) => {
    const href = String(a.getAttribute("href") || "");
    const m = /page=(\d+)/i.exec(href);
    if (m) maxPage = Math.max(maxPage, Number(m[1]) || 1);
    const numText = Number(String(a.textContent || "").replace(/,/g, "").trim());
    if (Number.isInteger(numText) && numText > maxPage && numText <= 2000) {
      maxPage = numText;
    }
  });
  return maxPage;
}

async function fetchWithRetry(url, opts) {
  try {
    return await helpers.fetch(url, opts);
  } catch (firstErr) {
    await new Promise((r) => setTimeout(r, 350));
    return helpers.fetch(url, opts);
  }
}

async function fetchViaDataTablesAjax(origin, resolvedUrl, postId) {
  const chapters = [];
  const seen = new Set();
  const cleanBook = resolvedUrl.replace(/\/chapters.*$/i, "").replace(/\/+$/, "");
  const pageSize = 1000;
  let start = 0;
  let draw = 1;
  let expectedTotal = Infinity;

  for (let round = 0; round < 25; round++) {
    const ajaxUrl = `${origin}/listChapterDataAjax?post_id=${encodeURIComponent(postId)}&draw=${draw}&start=${start}&length=${pageSize}&order[0][column]=2&order[0][dir]=asc`;
    const aRes = await fetchWithRetry(ajaxUrl, {
      referer: resolvedUrl,
      isAjax: true,
      allowWebViewFallback: false,
      timeoutMs: 14000,
    });
    const trimmed = aRes.text.trim();
    if (!trimmed.startsWith("{")) break;
    const data = aRes.json();
    const rows = Array.isArray(data?.data) ? data.data : [];
    const total = Number(data?.recordsTotal || data?.recordsFiltered || 0);
    if (total > 0) expectedTotal = total;
    if (!rows.length) break;

    let addedThisRound = 0;
    for (const row of rows) {
      const chNum = row?.n_sort ?? row?.id;
      const rawUrl = row?.url || (row?.slug ? `${cleanBook}/${row.slug}` : null);
      const chUrl = rawUrl
        ? helpers.resolveUrl(rawUrl, origin)
        : chNum != null
          ? `${cleanBook}/chapter-${chNum}`
          : "";
      const chTitle = helpers.cleanTitle(row?.title, `Chapter ${chapters.length + 1}`);
      if (chUrl && !seen.has(chUrl)) {
        seen.add(chUrl);
        chapters.push({ index: chapters.length, title: chTitle, url: chUrl });
        addedThisRound++;
      }
    }

    start += rows.length;
    draw += 1;
    if (addedThisRound === 0 || chapters.length >= expectedTotal || rows.length < 50) {
      break;
    }
  }
  return chapters;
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
    const declaredChapters = parseDeclaredChapterCount(doc);

    const cleanBook = resolvedUrl.replace(/\/chapters.*$/i, "").replace(/\/+$/, "");
    const chBaseUrl = `${cleanBook}/chapters`;

    // Fetch /chapters page 1 up front (needed for select ranges, pagination, AND sometimes post_id)
    let firstPageText = res.text;
    let firstPageDoc = doc;
    let firstPageUrl = chBaseUrl;
    try {
      const p1Res = await helpers.fetch(chBaseUrl, { referer: resolvedUrl });
      firstPageText = p1Res.text;
      firstPageUrl = p1Res.url || chBaseUrl;
      firstPageDoc = helpers.parseHtml(firstPageText);
    } catch {
      // use detail doc
    }

    const activeOrigin = helpers.originOf(firstPageUrl, origin);
    const activeChBase = firstPageUrl.split("?")[0].replace(/\/+$/, "");

    // 1. Check <select aria-label="Chapter range"> (NovelPhoenix & updated LightNovelPub layout)
    const selectUrls = extractSelectRangeUrls(firstPageDoc, activeChBase, activeOrigin);

    // 2. Check DataTables AJAX endpoint (checks both novel page & /chapters page for post_id)
    const postIdMatch =
      /listChapterDataAjax\?post_id=(\d+)/i.exec(firstPageText) ||
      /listChapterDataAjax\?post_id=(\d+)/i.exec(res.text) ||
      /post_id['"]?\s*[:=]\s*['"]?(\d+)/i.exec(firstPageText) ||
      /post_id['"]?\s*[:=]\s*['"]?(\d+)/i.exec(res.text) ||
      /data-novel-id=['"](\d+)['"]/i.exec(res.text);

    let chapters = [];
    if (!PREFER_SELECT_RANGE && postIdMatch?.[1]) {
      try {
        chapters = await fetchViaDataTablesAjax(activeOrigin, resolvedUrl, postIdMatch[1]);
      } catch {
        chapters = [];
      }
    }

    // 3. Full multi-page ToC loader (supports <select aria-label="Chapter range">, ul.pagination, AND declared-count fallback)
    if (!chapters.length || (declaredChapters > 0 && chapters.length < Math.floor(declaredChapters * 0.85))) {
      const pagedChapters = [];
      const seen = new Set();
      const page1Count = collectChaptersFromDoc(firstPageDoc, activeOrigin, pagedChapters, seen);

      const remainingUrls = [];
      const queuedUrlSet = new Set([activeChBase, `${activeChBase}?page=1`, firstPageUrl]);

      if (selectUrls.length >= 2) {
        for (const u of selectUrls) {
          if (!queuedUrlSet.has(u) && !/[?&]page=1(?:&|$)/i.test(u)) {
            queuedUrlSet.add(u);
            remainingUrls.push(u);
          }
        }
      }

      const paginationMax = extractMaxPageFromPagination(firstPageDoc);
      const estimatedMax =
        declaredChapters > 0 && page1Count >= 10
          ? Math.ceil(declaredChapters / page1Count)
          : 1;
      const targetMaxPage = Math.min(MAX_CHAPTER_PAGES, Math.max(paginationMax, estimatedMax));

      if (!remainingUrls.length && targetMaxPage > 1) {
        for (let p = 2; p <= targetMaxPage; p++) {
          const u = `${activeChBase}?page=${p}`;
          if (!queuedUrlSet.has(u)) {
            queuedUrlSet.add(u);
            remainingUrls.push(u);
          }
        }
      }

      const BATCH = 5;
      let consecutiveEmptyBatches = 0;
      for (let i = 0; i < remainingUrls.length; i += BATCH) {
        const slice = remainingUrls.slice(i, i + BATCH);
        const settled = await Promise.allSettled(
          slice.map((u) =>
            fetchWithRetry(u, {
              referer: activeChBase,
              allowWebViewFallback: false,
              timeoutMs: 14000,
            })
          )
        );
        let addedInBatch = 0;
        for (const s of settled) {
          if (s.status === "fulfilled") {
            addedInBatch += collectChaptersFromDoc(
              helpers.parseHtml(s.value.text),
              activeOrigin,
              pagedChapters,
              seen
            );
          }
        }
        if (addedInBatch === 0) {
          consecutiveEmptyBatches++;
          if (consecutiveEmptyBatches >= 2) break;
        } else {
          consecutiveEmptyBatches = 0;
        }
      }

      if (pagedChapters.length > chapters.length) {
        chapters = pagedChapters;
      }
    }

    // 4. Last-resort DataTables try if select-preferred mode still got <= 100 on a bigger book
    if (PREFER_SELECT_RANGE && postIdMatch?.[1] && chapters.length <= 100 && declaredChapters > 100) {
      try {
        const ajaxChapters = await fetchViaDataTablesAjax(activeOrigin, resolvedUrl, postIdMatch[1]);
        if (ajaxChapters.length > chapters.length) chapters = ajaxChapters;
      } catch {
        // keep pagedChapters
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
