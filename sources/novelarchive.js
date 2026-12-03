// ZNReader Source: NovelArchive (v5 — Safe-Limit API + Auto Script Route Discovery + SPA Guard)
const BASE = "https://novelarchive.st";
const LEGACY = ["novelarchive.cc", "novelarchive.org"];
const SIDEBAR_SEL = "aside, .sidebar, #sidebar, .hot-novel, .most-popular";

const JUNK_NAV_TITLE_RE =
  /^(?:schedule\s*latest|menu_book\s*start\s*reading|start\s*reading|continue\s*reading|latest(?:\s*chapter)?|first\s*chapter|previous\s*chapter|next\s*chapter|read\s*now)$/i;

const LOADING_PLACEHOLDER_RE =
  /^(?:loading\s+(?:title|chapter|chapter\s+metadata|chapter\s+content)\.?\.?\.?|chevron_left|chevron_right|chat|chapter\s+comments|previous\s+chapter|next\s+chapter|0)$/i;

let discoveredChapterApiTemplate = "";
let discoveredChapterBodyTemplate = "";

function isGlobalSearch() {
  return Boolean(helpers.isGlobalSearchActive && helpers.isGlobalSearchActive());
}

function apiHeaders(referer = BASE) {
  return {
    Accept: "application/json, text/plain, */*",
    Origin: BASE,
    Referer: referer,
  };
}

function pickCoverFromObj(item, origin) {
  if (!item || typeof item !== "object") return "";
  const raw =
    item.cover ||
    item.coverUrl ||
    item.cover_url ||
    item.coverImage ||
    item.cover_image ||
    item.coverImg ||
    item.image ||
    item.imageUrl ||
    item.image_url ||
    item.thumbnail ||
    item.thumb ||
    item.poster ||
    item.img ||
    "";
  return raw ? helpers.resolveUrl(String(raw).trim(), origin) : "";
}

function extractArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["chapters", "chapterList", "novels", "items", "docs", "results", "list", "data"]) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  if (payload.data && typeof payload.data === "object") {
    for (const key of ["chapters", "chapterList", "novels", "items", "docs", "results", "list"]) {
      if (Array.isArray(payload.data[key])) return payload.data[key];
    }
  }
  return [];
}

function parseSearchJson(data, origin) {
  const arr = extractArray(data);
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const id = String(item._id || item.id || item.novelId || item.slug || "").trim();
    const rawUrl = item.url || item.link || (id ? `/novel?id=${encodeURIComponent(id)}` : "");
    const url = helpers.resolveUrl(rawUrl, origin);
    const title = helpers.cleanTitle(item.title || item.name, "");
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const cover = pickCoverFromObj(item, origin);
    out.push({
      title,
      url,
      author: String(item.author || item.authorName || "").trim() || "NovelArchive",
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

function buildChapterFromJson(c, idx, novelId, origin) {
  if (!c || typeof c !== "object") return null;
  const cid = c._id ?? c.id ?? c.chapterId ?? c.chapter_id ?? c.number ?? c.chapterNumber ?? c.num ?? idx + 1;
  const num = c.number ?? c.chapterNumber ?? c.chapter_number ?? c.num;
  const rawUrl =
    c.url ||
    c.link ||
    (c.slug
      ? `/novel/${encodeURIComponent(novelId)}/${c.slug}`
      : `/chapter?novelId=${encodeURIComponent(novelId)}&id=${encodeURIComponent(cid)}`);
  const chUrl = helpers.resolveUrl(rawUrl, origin);
  if (!chUrl) return null;

  let rawTitle = String(c.title || c.name || c.chapterTitle || "").trim();
  if (!rawTitle && num != null) rawTitle = `Chapter ${num}`;
  else if (num != null && rawTitle && !/ch(?:apter)?\.?\s*\d/i.test(rawTitle) && !rawTitle.startsWith(String(num))) {
    rawTitle = `Chapter ${num}: ${rawTitle}`;
  }
  const clean = helpers.cleanTitle(rawTitle, `Chapter ${idx + 1}`);
  if (JUNK_NAV_TITLE_RE.test(clean)) return null;
  return { index: idx, title: clean, url: chUrl };
}

function collectChaptersFromDom(doc, origin) {
  const list = [];
  const seen = new Set();
  const links = doc.querySelectorAll(
    "#chapter-list a[href], .chapter-list a[href], [class*='chapter-item'] a[href], a[href*='chapter']"
  );
  for (const a of links) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!helpers.isLikelyChapterHref(href)) continue;
    if (/\/(?:login|register|signup|profile|search|home)/i.test(href)) continue;

    // Strip Material Symbol icon spans (e.g., "schedule", "menu_book") before reading link text
    const clone = a.cloneNode(true);
    clone.querySelectorAll(".material-icons, .material-symbols-outlined, .material-symbols-rounded, svg, i").forEach((el) => el.remove());
    const rawText = String(a.getAttribute("title") || clone.textContent || "").replace(/\s+/g, " ").trim();
    if (!rawText || JUNK_NAV_TITLE_RE.test(rawText)) continue;

    const chUrl = helpers.resolveUrl(href, origin);
    const chTitle = helpers.cleanTitle(rawText, `Chapter ${list.length + 1}`);
    if (chUrl && !seen.has(chUrl)) {
      seen.add(chUrl);
      list.push({ title: chTitle, url: chUrl });
    }
  }
  return list;
}

function extractParagraphsFromRawContent(raw) {
  const str = String(raw || "").trim();
  if (!str) return [];
  if (/<(?:p|div|br)\b/i.test(str)) {
    const doc = helpers.parseHtml(`<div id="zn-wrap">${str}</div>`);
    const p = helpers.extractParagraphs(doc.querySelector("#zn-wrap"));
    if (p.length) return p.filter((line) => !LOADING_PLACEHOLDER_RE.test(line));
  }
  return str
    .split(/\r?\n+/)
    .map((line) => line.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line && !LOADING_PLACEHOLDER_RE.test(line));
}

async function fetchJsonSafe(url, referer = BASE, timeoutMs = 10000) {
  const res = await helpers.fetch(url, {
    referer,
    headers: apiHeaders(referer),
    isAjax: true,
    allowWebViewFallback: false,
    timeoutMs,
  });
  const t = res.text.trim();
  if (!t.startsWith("{") && !t.startsWith("[")) return null;
  return res.json();
}

// Inspect NovelArchive's own JS bundle/inline script to auto-discover its exact /api/... chapter routes
async function discoverApiRoutesFromPage(pageHtml, pageUrl) {
  if (discoveredChapterApiTemplate && discoveredChapterBodyTemplate) return;
  const sources = [String(pageHtml || "")];
  try {
    const doc = helpers.parseHtml(pageHtml);
    const scriptUrls = Array.from(doc.querySelectorAll("script[src]"))
      .map((s) => helpers.resolveUrl(s.getAttribute("src"), pageUrl))
      .filter((u) => u.startsWith(BASE) && !/analytics|gtag|ads|cloudflare/i.test(u))
      .slice(0, 4);
    for (const su of scriptUrls) {
      try {
        const sRes = await helpers.fetch(su, { referer: pageUrl, allowWebViewFallback: false, timeoutMs: 8000 });
        if (sRes.text) sources.push(sRes.text);
      } catch {
        // ignore script fetch failure
      }
    }
  } catch {
    // ignore
  }

  for (const src of sources) {
    if (!discoveredChapterApiTemplate) {
      const m = /[`'"](\/api\/[^`'"\n]*chapters[^`'"\n]*)[`'"]/i.exec(src);
      if (m?.[1]) discoveredChapterApiTemplate = m[1];
    }
    if (!discoveredChapterBodyTemplate) {
      const m2 = /[`'"](\/api\/[^`'"\n]*chapter[^s][^`'"\n]*)[`'"]/i.exec(src);
      if (m2?.[1]) discoveredChapterBodyTemplate = m2[1];
    }
  }
}

function hydrateTemplate(tpl, novelId, chapterId = "") {
  if (!tpl) return "";
  let out = tpl
    .replace(/\$\{[^}]*(?:novel|book)[^}]*\}/gi, encodeURIComponent(novelId))
    .replace(/\$\{[^}]*(?:chapter|ch)[^}]*\}/gi, encodeURIComponent(chapterId))
    .replace(/\$\{[^}]*id[^}]*\}/gi, encodeURIComponent(chapterId || novelId))
    .replace(/\$\{[^}]*page[^}]*\}/gi, "1")
    .replace(/\$\{[^}]*limit[^}]*\}/gi, "100");
  if (out.includes("${")) return "";
  return helpers.resolveUrl(out, BASE);
}

module.exports = {
  id: "novelarchive",
  name: "NovelArchive",
  baseUrl: BASE,

  async search(query) {
    const encoded = encodeURIComponent(query);
    const apiEndpoints = [
      `${BASE}/api/novels/search?q=${encoded}`,
      `${BASE}/api/novels?search=${encoded}&limit=40`,
      `${BASE}/api/novels?q=${encoded}&limit=40`,
      `${BASE}/api/search?q=${encoded}`,
    ];
    for (const ep of apiEndpoints) {
      try {
        const json = await fetchJsonSafe(ep, BASE, 8000);
        if (json) {
          const list = parseSearchJson(json, BASE);
          if (list.length) return list;
        }
      } catch {
        // try next endpoint
      }
    }

    const htmlUrls = [`${BASE}/search?q=${encoded}`, `${BASE}/search?keyword=${encoded}`];
    let lastErr = null;
    for (let i = 0; i < htmlUrls.length; i++) {
      try {
        const res = await helpers.fetch(htmlUrls[i], { referer: BASE, timeoutMs: 10000 });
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

    let title = "";
    let author = "";
    let description = "";
    let cover = "";
    let chapters = [];

    // 1. Metadata JSON
    if (novelId) {
      const encId = encodeURIComponent(novelId);
      try {
        const metaJson = await fetchJsonSafe(`${BASE}/api/novels/${encId}`, targetUrl, 10000);
        const novel = metaJson?.novel || metaJson?.data || metaJson;
        if (novel && typeof novel === "object") {
          title = helpers.cleanTitle(novel.title || novel.name, "");
          author = String(novel.author || novel.authorName || "").trim();
          description = String(novel.synopsis || novel.description || novel.summary || "").trim();
          cover = pickCoverFromObj(novel, BASE);

          const embedded = extractArray(novel);
          if (embedded.length) {
            chapters = embedded
              .map((c, i) => buildChapterFromJson(c, i, novelId, BASE))
              .filter(Boolean);
          }
        }
      } catch {
        // continue
      }

      // 2. Discover exact chapter API route from page script if needed
      let staticHtml = "";
      if (!chapters.length) {
        try {
          const shellRes = await helpers.fetch(targetUrl, { referer: BASE, allowWebViewFallback: false, timeoutMs: 8000 });
          staticHtml = shellRes.text;
          await discoverApiRoutesFromPage(staticHtml, targetUrl);
        } catch {
          // ignore
        }

        const chEndpoints = [];
        const discUrl = hydrateTemplate(discoveredChapterApiTemplate, novelId);
        if (discUrl) chEndpoints.push(discUrl);

        // Safe limits FIRST (avoid HTTP 400 on servers rejecting limit=10000!)
        chEndpoints.push(
          `${BASE}/api/novels/${encId}/chapters?page=1&limit=100`,
          `${BASE}/api/novels/${encId}/chapters?page=1&limit=50`,
          `${BASE}/api/novels/${encId}/chapters`,
          `${BASE}/api/chapters?novelId=${encId}&page=1&limit=100`,
          `${BASE}/api/chapters?novel_id=${encId}&page=1&limit=100`,
          `${BASE}/api/chapters?novel=${encId}&page=1&limit=100`,
          `${BASE}/api/chapters/novel/${encId}`,
          `${BASE}/api/v1/novels/${encId}/chapters?page=1&limit=100`
        );

        for (const ep of chEndpoints) {
          try {
            const chJson = await fetchJsonSafe(ep, targetUrl, 10000);
            if (!chJson) continue;
            const rawList = extractArray(chJson);
            if (!rawList.length) continue;

            const seen = new Set();
            const collected = [];
            const pushBatch = (arr) => {
              let added = 0;
              for (const item of arr) {
                const built = buildChapterFromJson(item, collected.length, novelId, BASE);
                if (built && !seen.has(built.url)) {
                  seen.add(built.url);
                  collected.push(built);
                  added++;
                }
              }
              return added;
            };
            pushBatch(rawList);

            const totalPages = Math.min(
              120,
              Number(
                chJson?.totalPages ||
                chJson?.pages ||
                chJson?.pagination?.totalPages ||
                chJson?.pagination?.pages ||
                (chJson?.total && rawList.length ? Math.ceil(chJson.total / rawList.length) : 1)
              )
            );
            const hasPageParam = /[?&]page=1(?:&|$)/i.test(ep);
            const pageBase = hasPageParam ? ep : `${ep}${ep.includes("?") ? "&" : "?"}page=1`;

            if (totalPages > 1 || rawList.length === 10 || rawList.length === 20 || rawList.length === 50 || rawList.length === 100) {
              const limitPages = totalPages > 1 ? totalPages : 80;
              for (let p = 2; p <= limitPages; p++) {
                try {
                  const nextUrl = pageBase.replace(/([?&])page=1(&|$)/i, `$1page=${p}$2`);
                  const nextJson = await fetchJsonSafe(nextUrl, targetUrl, 10000);
                  const nextArr = extractArray(nextJson);
                  if (!nextArr.length || pushBatch(nextArr) === 0) break;
                } catch {
                  break;
                }
              }
            }

            if (collected.length) {
              chapters = collected;
              break;
            }
          } catch {
            // try next endpoint
          }
        }
      }
    }

    // 3. DOM / WebView fallback (strictly filters out Material-icon nav links like scheduleLatest)
    let resolvedUrl = targetUrl;
    if (!chapters.length || !title || !cover) {
      try {
        const res = await helpers.fetch(targetUrl, { referer: BASE, useWebView: true });
        resolvedUrl = res.url || targetUrl;
        const origin = helpers.originOf(resolvedUrl, BASE);
        const doc = helpers.parseHtml(res.text);
        const domChapters = collectChaptersFromDom(doc, origin);

        if (!title) title = helpers.pickTitle(doc, "h1.novel-title, .novel-title, h1, h2", "");
        if (!author) author = String(doc.querySelector(".author a, .author, [itemprop='author']")?.textContent || "").trim();
        if (!description) description = String(doc.querySelector(".synopsis, .summary, .description")?.textContent || "").trim();
        if (!cover) {
          cover = helpers.extractCover(doc, ".cover img, img.cover, img[alt*='cover' i], main img, article img", origin);
        }
        if (!chapters.length && domChapters.length) chapters = domChapters;
      } catch {
        // keep best effort
      }
    }

    return {
      sourceId: "novelarchive",
      sourceName: "NovelArchive",
      title: title || "Untitled Novel",
      author: author || "NovelArchive",
      description,
      cover,
      url: resolvedUrl,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const targetUrl = helpers.rewriteLegacyUrl(chapterUrl, BASE, LEGACY);
    const ref = helpers.originOf(targetUrl, BASE);

    // 1. Try JSON chapter API first
    try {
      const u = new URL(targetUrl);
      const nId = u.searchParams.get("novelId") || u.searchParams.get("novel") || "";
      const cId = u.searchParams.get("id") || u.searchParams.get("chapterId") || u.searchParams.get("chapter") || "";

      if (!discoveredChapterBodyTemplate) {
        try {
          const shell = await helpers.fetch(targetUrl, { referer: ref, allowWebViewFallback: false, timeoutMs: 8000 });
          await discoverApiRoutesFromPage(shell.text, targetUrl);
        } catch {
          // ignore
        }
      }

      const apiCandidates = [];
      const discBody = hydrateTemplate(discoveredChapterBodyTemplate, nId, cId);
      if (discBody) apiCandidates.push(discBody);
      if (nId && cId) {
        apiCandidates.push(
          `${BASE}/api/novels/${encodeURIComponent(nId)}/chapters/${encodeURIComponent(cId)}`,
          `${BASE}/api/chapters/${encodeURIComponent(cId)}`,
          `${BASE}/api/chapters?novelId=${encodeURIComponent(nId)}&id=${encodeURIComponent(cId)}`,
          `${BASE}/api/chapter?novelId=${encodeURIComponent(nId)}&id=${encodeURIComponent(cId)}`
        );
      } else if (cId) {
        apiCandidates.push(`${BASE}/api/chapters/${encodeURIComponent(cId)}`);
      }

      for (const ep of apiCandidates) {
        try {
          const json = await fetchJsonSafe(ep, targetUrl, 12000);
          if (!json) continue;
          const obj = json?.chapter || json?.data || json;
          const rawBody = obj?.content || obj?.body || obj?.text || obj?.html || "";
          const paragraphs = Array.isArray(obj?.paragraphs)
            ? obj.paragraphs.map((p) => String(p || "").trim()).filter((l) => l && !LOADING_PLACEHOLDER_RE.test(l))
            : extractParagraphsFromRawContent(rawBody);
          if (paragraphs.length >= 2) {
            return {
              sourceId: "novelarchive",
              url: targetUrl,
              title: helpers.cleanTitle(obj?.title || obj?.name, "Chapter"),
              paragraphs,
            };
          }
        } catch {
          // try next endpoint
        }
      }
    } catch {
      // fall through
    }

    // 2. HTML + WebView fallback (rejects "Loading chapter content..." SPA skeleton)
    const contentSel = "#chapter-content, .chapter-content, #content, .reading-content, article, main";
    const parseRealChapter = (html) => {
      const doc = helpers.parseHtml(html);
      const rawParas = helpers.extractParagraphs(doc.querySelector(contentSel));
      const cleanParas = rawParas.filter((line) => !LOADING_PLACEHOLDER_RE.test(line));
      const title = helpers.pickTitle(doc, ".chapter-title, h1, h2", "Chapter");
      if (LOADING_PLACEHOLDER_RE.test(title) || cleanParas.length < 2) return null;
      return { title, paragraphs: cleanParas };
    };

    const res = await helpers.fetch(targetUrl, { referer: ref, useWebView: true });
    const parsed = parseRealChapter(res.text);
    if (parsed) {
      return { sourceId: "novelarchive", url: res.url || targetUrl, ...parsed };
    }

    throw new Error("NovelArchive chapter did not finish loading. Try ReadNovelFull or NovelPing for this novel.");
  },
};
