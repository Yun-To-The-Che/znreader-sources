// ZNReader Source: NovelPhoenix (v5 — Rate-Limit-Safe Full Pagination + Active Probe Fallback)
const ID = "novelphoenix";
const NAME = "NovelPhoenix";
const BASE = "https://novelphoenix.com";
const BOOK_PREFIX = "/novel";
const BATCH_SIZE = 2;
const BATCH_DELAY_MS = 420;
const MAX_CHAPTER_PAGES = 250;
const SIDEBAR_SEL = "aside, .col-novel-side, .col-truyen-side, .sidebar, #sidebar, .hot-novel, .most-popular";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isGlobalSearch() {
  return Boolean(helpers.isGlobalSearchActive && helpers.isGlobalSearchActive());
}

function extractUniqueAuthor(doc, fallback) {
  const primary = Array.from(doc.querySelectorAll(".author a[href*='/author/'], .author a"));
  const nodes = primary.length ? primary : Array.from(doc.querySelectorAll(".author span[itemprop='author']"));
  const seen = new Set();
  const names = [];
  for (const el of nodes) {
    const t = String(el.textContent || "").replace(/\s+/g, " ").trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(t);
    }
  }
  return names.join(", ") || fallback;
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
  const statBoxes = doc.querySelectorAll(
    ".header-stats span, .header-stats div, .novel-stats span, .stats span, .book-stats span"
  );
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
  return 0;
}

function extractSelectRangeUrls(docs, chBaseUrl, origin) {
  const urls = [];
  const seen = new Set();
  for (const doc of docs) {
    if (!doc) continue;
    const candidates = [
      ...Array.from(doc.querySelectorAll("[aria-label='Chapter range'] option")),
      ...Array.from(doc.querySelectorAll("[aria-label*='chapter' i] option, [aria-label*='range' i] option")),
      ...Array.from(doc.querySelectorAll("select option")).filter((opt) => {
        const txt = String(opt.textContent || "").trim();
        const val = String(opt.getAttribute("value") || "").trim();
        return /page=|\/chapters|\b1\s*[-–]\s*\d+|\b101\s*[-–]/i.test(`${txt} ${val}`);
      }),
    ];
    for (const opt of candidates) {
      const val = String(opt.getAttribute("value") || "").trim();
      if (!val || val === "#") continue;
      let pageUrl = "";
      if (/^https?:\/\//i.test(val) || val.startsWith("/")) {
        pageUrl = helpers.resolveUrl(val, origin);
      } else if (val.startsWith("?")) {
        pageUrl = `${chBaseUrl}${val}`;
      } else if (/^\d+$/.test(val)) {
        pageUrl = `${chBaseUrl}?page=${val}`;
      } else {
        pageUrl = helpers.resolveUrl(val, `${chBaseUrl}/`);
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
  if (!doc) return 1;
  doc.querySelectorAll(".pagination a[href*='page='], ul.pagination li a, nav a[href*='page=']").forEach((a) => {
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

// Retries automatically on HTTP 429 / 503 rate limits instead of aborting!
async function fetchResilient(url, opts, maxRetries = 3) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await helpers.fetch(url, opts);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || "");
      const isRateLimited = /429|503|502|timeout|timed out/i.test(msg);
      if (attempt < maxRetries && isRateLimited) {
        await sleep(1600 + attempt * 1400);
        continue;
      }
      break;
    }
  }
  throw lastErr;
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
        const res = await helpers.fetch(searchUrls[i], { referer: BASE, timeoutMs: 12000 });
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
    let res = await fetchResilient(novelUrl, { referer: BASE }, 2);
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

    const author = extractUniqueAuthor(doc, NAME);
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

    let firstPageDoc = doc;
    let firstPageUrl = chBaseUrl;
    try {
      const p1Res = await fetchResilient(chBaseUrl, { referer: resolvedUrl }, 2);
      firstPageUrl = p1Res.url || chBaseUrl;
      firstPageDoc = helpers.parseHtml(p1Res.text);
    } catch {
      // use detail doc
    }

    const activeOrigin = helpers.originOf(firstPageUrl, origin);
    const activeChBase = firstPageUrl.split("?")[0].replace(/\/+$/, "");

    const chapters = [];
    const seen = new Set();
    const page1Count = collectChaptersFromDoc(firstPageDoc, activeOrigin, chapters, seen);

    // 1. Build known page URLs from <select aria-label="Chapter range">, pagination, or declared chapter count
    const selectUrls = extractSelectRangeUrls([firstPageDoc, doc], activeChBase, activeOrigin);
    const paginationMax = Math.max(
      extractMaxPageFromPagination(firstPageDoc),
      extractMaxPageFromPagination(doc)
    );
    const estimatedMax =
      declaredChapters > 0 && page1Count >= 10
        ? Math.ceil(declaredChapters / page1Count)
        : 1;
    const knownMaxPage = Math.min(MAX_CHAPTER_PAGES, Math.max(paginationMax, estimatedMax));

    const remainingUrls = [];
    const queued = new Set([activeChBase, `${activeChBase}?page=1`, firstPageUrl]);

    if (selectUrls.length >= 2) {
      for (const u of selectUrls) {
        if (!queued.has(u) && !/[?&]page=1(?:&|$)/i.test(u)) {
          queued.add(u);
          remainingUrls.push(u);
        }
      }
    } else if (knownMaxPage > 1) {
      for (let p = 2; p <= knownMaxPage; p++) {
        const u = `${activeChBase}?page=${p}`;
        if (!queued.has(u)) {
          queued.add(u);
          remainingUrls.push(u);
        }
      }
    }

    const fetchPageUrlsPaced = async (urlList) => {
      let rateLimitHits = 0;
      for (let i = 0; i < urlList.length; i += BATCH_SIZE) {
        if (i > 0) await sleep(BATCH_DELAY_MS);
        const slice = urlList.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          slice.map((u) =>
            fetchResilient(
              u,
              { referer: activeChBase, allowWebViewFallback: false, timeoutMs: 14000 },
              3
            )
          )
        );
        let okCount = 0;
        let addedInBatch = 0;
        for (const s of settled) {
          if (s.status === "fulfilled") {
            okCount++;
            addedInBatch += collectChaptersFromDoc(
              helpers.parseHtml(s.value.text),
              activeOrigin,
              chapters,
              seen
            );
          } else {
            const msg = String(s.reason?.message || "");
            if (/429|503/i.test(msg)) rateLimitHits++;
          }
        }
        // Only stop early if HTTP 200 pages genuinely had 0 new chapters (NEVER stop because of a 429!)
        if (okCount === slice.length && addedInBatch === 0) break;
        if (rateLimitHits >= 4) await sleep(2500);
      }
    };

    if (remainingUrls.length > 0) {
      await fetchPageUrlsPaced(remainingUrls);
    } else if (page1Count >= 20) {
      // Unbreakable active probe fallback (fixes NovelPhoenix 100-chapter cap even if dropdown/pagination changes)
      let pageNum = 2;
      let altPattern = null;
      while (pageNum <= MAX_CHAPTER_PAGES) {
        if (pageNum > 2) await sleep(BATCH_DELAY_MS);
        const probeUrls = [];
        for (let k = 0; k < BATCH_SIZE && pageNum + k <= MAX_CHAPTER_PAGES; k++) {
          const p = pageNum + k;
          probeUrls.push(altPattern ? altPattern(p) : `${activeChBase}?page=${p}`);
        }
        const settled = await Promise.allSettled(
          probeUrls.map((u) =>
            fetchResilient(
              u,
              { referer: activeChBase, allowWebViewFallback: false, timeoutMs: 14000 },
              2
            )
          )
        );
        let added = 0;
        for (const s of settled) {
          if (s.status === "fulfilled") {
            added += collectChaptersFromDoc(
              helpers.parseHtml(s.value.text),
              activeOrigin,
              chapters,
              seen
            );
          }
        }
        if (added === 0) {
          // On page 2 only, try alternate path-based pagination once before stopping
          if (pageNum === 2 && !altPattern) {
            const candidates = [
              (p) => `${activeChBase}/page-${p}`,
              (p) => `${activeChBase}/${p}`,
            ];
            let foundAlt = false;
            for (const fn of candidates) {
              try {
                const altRes = await helpers.fetch(fn(2), {
                  referer: activeChBase,
                  allowWebViewFallback: false,
                  timeoutMs: 10000,
                });
                const altAdded = collectChaptersFromDoc(
                  helpers.parseHtml(altRes.text),
                  activeOrigin,
                  chapters,
                  seen
                );
                if (altAdded > 0) {
                  altPattern = fn;
                  pageNum = 3;
                  foundAlt = true;
                  break;
                }
              } catch {
                // try next pattern
              }
            }
            if (foundAlt) continue;
          }
          break;
        }
        pageNum += probeUrls.length;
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
    const contentSel = "#content, .chapter-content, #chapter-container, #chapter-content, article .content";
    const titleSel = ".chapter-title, .chr-title, .titles h2, .chapter-header h1, h2, h1";
    const removeSel = ".nf-ads, .box-ads, .chapter-note";

    let res = await fetchResilient(chapterUrl, { referer: ref }, 3);
    let doc = helpers.parseHtml(res.text);
    let paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel), removeSel);

    // If NovelFire returned a soft rate-limited empty shell, wait briefly and retry before WebView
    if (!paragraphs.length) {
      await sleep(1800);
      try {
        res = await fetchResilient(chapterUrl, { referer: ref }, 2);
        doc = helpers.parseHtml(res.text);
        paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel), removeSel);
      } catch {
        // fall through to WebView
      }
    }

    if (!paragraphs.length) {
      res = await helpers.fetch(chapterUrl, { referer: ref, useWebView: true });
      doc = helpers.parseHtml(res.text);
      paragraphs = helpers.extractParagraphs(doc.querySelector(contentSel), removeSel);
    }

    if (!paragraphs.length) {
      throw new Error(`Could not extract chapter text from ${NAME} (site may be rate-limiting — retry in a moment).`);
    }

    const title = helpers.pickTitle(doc, titleSel, "Chapter");
    return { sourceId: ID, url: res.url || chapterUrl, title, paragraphs };
  },
};
