// ZNReader Source: NovelArchive (v4 — Multi-Endpoint API + Cover + WebView SPA Fallback)
const BASE = "https://novelarchive.st";
const LEGACY = ["novelarchive.cc", "novelarchive.org"];
const SIDEBAR_SEL = "aside, .sidebar, #sidebar, .hot-novel, .most-popular";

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
  return {
    index: idx,
    title: helpers.cleanTitle(rawTitle, `Chapter ${idx + 1}`),
    url: chUrl,
  };
}

function collectChaptersFromDom(doc, origin) {
  const list = [];
  const seen = new Set();
  const links = doc.querySelectorAll(
    "a[href*='chapter'], .chapter-list a[href], #chapter-list a[href], [class*='chapter'] a[href]"
  );
  for (const a of links) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!helpers.isLikelyChapterHref(href)) continue;
    if (/\/(?:login|register|signup|profile|search|home)/i.test(href)) continue;
    const chUrl = helpers.resolveUrl(href, origin);
    const chTitle = helpers.cleanTitle(a.getAttribute("title") || a.textContent, `Chapter ${list.length + 1}`);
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
    if (p.length) return p;
  }
  return str
    .split(/\r?\n+/)
    .map((line) => line.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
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

    let title = "";
    let author = "";
    let description = "";
    let cover = "";
    let chapters = [];

    // 1. Try JSON metadata + multi-endpoint paginated chapter APIs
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
        // continue to chapter endpoints + WebView fallback
      }

      if (!chapters.length) {
        const chEndpoints = [
          `${BASE}/api/novels/${encId}/chapters?page=1&limit=10000&sort=asc`,
          `${BASE}/api/novels/${encId}/chapters?limit=10000`,
          `${BASE}/api/novels/${encId}/chapters`,
          `${BASE}/api/chapters?novelId=${encId}&limit=10000`,
          `${BASE}/api/chapters/novel/${encId}`,
          `${BASE}/api/novel/${encId}/chapters`,
        ];

        for (const ep of chEndpoints) {
          try {
            const chJson = await fetchJsonSafe(ep, targetUrl, 12000);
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

            // Handle paginated JSON responses (e.g. page 1 of N)
            const totalPages = Math.min(
              60,
              Number(chJson?.totalPages || chJson?.pages || chJson?.pagination?.totalPages || 1)
            );
            if (totalPages > 1 && ep.includes("page=1")) {
              for (let p = 2; p <= totalPages; p++) {
                try {
                  const nextJson = await fetchJsonSafe(ep.replace("page=1", `page=${p}`), targetUrl, 10000);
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

    // 2. If API didn't yield chapters (or cover is still missing), render SPA page via HTML / WebView
    let resolvedUrl = targetUrl;
    if (!chapters.length || !title || !cover) {
      try {
        const res = await helpers.fetch(targetUrl, { referer: BASE });
        resolvedUrl = res.url || targetUrl;
        const origin = helpers.originOf(resolvedUrl, BASE);
        let doc = helpers.parseHtml(res.text);
        let domChapters = collectChaptersFromDom(doc, origin);

        if (!domChapters.length) {
          const wv = await helpers.fetch(resolvedUrl, { referer: BASE, useWebView: true });
          resolvedUrl = wv.url || resolvedUrl;
          doc = helpers.parseHtml(wv.text);
          domChapters = collectChaptersFromDom(doc, helpers.originOf(resolvedUrl, BASE));
        }

        if (!title) {
          title = helpers.pickTitle(doc, "h1.novel-title, .novel-title, h1, h2", "");
        }
        if (!author) {
          author = String(doc.querySelector(".author a, .author, [itemprop='author']")?.textContent || "").trim();
        }
        if (!description) {
          description = String(doc.querySelector(".synopsis, .summary, .description")?.textContent || "").trim();
        }
        if (!cover) {
          cover = helpers.extractCover(
            doc,
            ".cover img, img.cover, img[alt*='cover' i], main img, article img",
            helpers.originOf(resolvedUrl, BASE)
          );
        }
        if (!chapters.length && domChapters.length) {
          chapters = domChapters;
        }
      } catch {
        // keep whatever metadata/chapters we already found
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

    // 1. Try JSON chapter API first if query params expose novelId & chapter id
    try {
      const u = new URL(targetUrl);
      const nId = u.searchParams.get("novelId") || "";
      const cId = u.searchParams.get("id") || u.searchParams.get("chapterId") || "";
      const apiCandidates = [];
      if (nId && cId) {
        apiCandidates.push(`${BASE}/api/novels/${encodeURIComponent(nId)}/chapters/${encodeURIComponent(cId)}`);
        apiCandidates.push(`${BASE}/api/chapters/${encodeURIComponent(cId)}`);
        apiCandidates.push(`${BASE}/api/chapters?novelId=${encodeURIComponent(nId)}&id=${encodeURIComponent(cId)}`);
      } else if (cId) {
        apiCandidates.push(`${BASE}/api/chapters/${encodeURIComponent(cId)}`);
      }
      for (const ep of apiCandidates) {
        try {
          const json = await fetchJsonSafe(ep, targetUrl, 12000);
          const obj = json?.chapter || json?.data || json;
          const rawBody = obj?.content || obj?.body || obj?.text || obj?.html || "";
          const paragraphs = Array.isArray(obj?.paragraphs)
            ? obj.paragraphs.map((p) => String(p || "").trim()).filter(Boolean)
            : extractParagraphsFromRawContent(rawBody);
          if (paragraphs.length) {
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
      // fall through to HTML / WebView
    }

    // 2. HTML + WebView SPA fallback
    let res = await helpers.fetch(targetUrl, { referer: ref, headers: { Referer: ref } });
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
