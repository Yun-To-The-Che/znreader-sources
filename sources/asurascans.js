// ZNReader Comic Source: Asura Scans (v2)
// Uses api.asurascans.com JSON search + Astro island ChapterListReact & ChapterReader decoder for ALL chapters.
const BASE = "https://asurascans.com";
const API_BASE = "https://api.asurascans.com";

function decodeAstroValue(node) {
  if (!Array.isArray(node) || node.length < 2) return node;
  const tag = node[0];
  const val = node[1];
  if (tag === 0) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        out[k] = decodeAstroValue(v);
      }
      return out;
    }
    return val;
  }
  if (tag === 1 && Array.isArray(val)) {
    return val.map((item) => decodeAstroValue(item));
  }
  return val;
}

function extractAstroIslandProps(doc, componentHint) {
  const islands = doc.querySelectorAll("astro-island");
  for (const el of islands) {
    const compUrl = String(el.getAttribute("component-url") || "");
    const compExp = String(el.getAttribute("component-export") || "");
    const propsAttr = el.getAttribute("props") || "";
    if (!propsAttr) continue;
    if (
      !componentHint ||
      compUrl.includes(componentHint) ||
      compExp.includes(componentHint) ||
      propsAttr.includes(componentHint)
    ) {
      try {
        const raw = JSON.parse(propsAttr);
        const out = {};
        for (const [k, v] of Object.entries(raw)) {
          out[k] = decodeAstroValue(v);
        }
        return out;
      } catch {
        // try next island
      }
    }
  }
  return null;
}

function parseAsuraSearchHtml(doc, origin) {
  const out = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll("a[href*='/comics/'], a[href*='/series/']")) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!href || /\/chapter\//i.test(href)) continue;
    const url = helpers.resolveUrl(href, origin);
    const title = helpers.cleanTitle(
      a.getAttribute("title") || a.querySelector("span.block, h3, h4, .font-bold")?.textContent || a.textContent,
      ""
    );
    if (!url || !title || title.length < 2 || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title,
      url,
      author: "Asura Scans",
      cover: helpers.extractImageUrl(a.querySelector("img"), origin),
      sourceId: "asurascans",
      sourceName: "Asura Scans",
      mediaType: "comic",
    });
  }
  return out;
}

module.exports = {
  id: "asurascans",
  name: "Asura Scans",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    try {
      const apiRes = await helpers.fetch(
        `${API_BASE}/api/series?search=${enc}&sort=latest&order=desc&limit=25&offset=0`,
        { referer: `${BASE}/`, headers: { Accept: "application/json" }, allowWebViewFallback: false, timeoutMs: 9000 }
      );
      const parsed = JSON.parse(apiRes.text);
      const arr = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : [];
      if (arr.length) {
        return arr
          .filter((x) => x && (x.slug || x.url))
          .map((x) => ({
            title: helpers.cleanTitle(x.title || x.name, "Untitled Comic"),
            url: x.url ? helpers.resolveUrl(x.url, BASE) : `${BASE}/comics/${x.slug}`,
            author: String(x.author || "").trim() || "Asura Scans",
            cover: helpers.resolveUrl(x.cover || x.cover_url || x.thumbnail || "", BASE),
            sourceId: "asurascans",
            sourceName: "Asura Scans",
            mediaType: "comic",
          }));
      }
    } catch {
      // fall through to HTML search
    }

    const htmlRes = await helpers.fetch(`${BASE}/comics?name=${enc}`, { referer: `${BASE}/comics` });
    return parseAsuraSearchHtml(helpers.parseHtml(htmlRes.text), helpers.originOf(htmlRes.url, BASE));
  },

  async getNovel(comicUrl) {
    let res;
    try {
      res = await helpers.fetch(comicUrl, { referer: `${BASE}/comics`, timeoutMs: 12000 });
      if (helpers.isCloudflare(res.text) || String(res.text || "").length < 8000) {
        res = await helpers.fetch(comicUrl, { referer: `${BASE}/comics`, useWebView: true });
      }
    } catch {
      res = await helpers.fetch(comicUrl, { referer: `${BASE}/comics`, useWebView: true });
    }

    const resolved = (res.url || comicUrl).replace(/\/+$/, "");
    const origin = helpers.originOf(resolved, BASE);
    const doc = helpers.parseHtml(res.text);
    const slug = resolved.split("/").pop() || "";

    const chapters = [];
    const seen = new Set();

    const listProps = extractAstroIslandProps(doc, "ChapterListReact") || extractAstroIslandProps(doc, "chapters");
    const rawChapters = Array.isArray(listProps?.chapters) ? listProps.chapters : [];
    for (const c of rawChapters) {
      if (!c || typeof c !== "object") continue;
      if (c.is_locked || c.premium || c.isPremium) continue;
      const num = c.number ?? c.chapter_number ?? c.slug ?? "";
      const chSlug = c.slug ? String(c.slug) : `chapter-${num}`;
      const chUrl = c.url
        ? helpers.resolveUrl(c.url, origin)
        : num !== ""
          ? `${origin}/comics/${slug}/chapter/${encodeURIComponent(String(num))}`
          : `${origin}/comics/${slug}/chapter/${encodeURIComponent(chSlug)}`;
      if (!chUrl || seen.has(chUrl)) continue;
      seen.add(chUrl);
      const label = c.title
        ? `Chapter ${num}${String(c.title).toLowerCase().includes("chapter") ? "" : ` - ${c.title}`}`
        : `Chapter ${num || chapters.length + 1}`;
      chapters.push({ title: helpers.cleanTitle(label, `Chapter ${chapters.length + 1}`), url: chUrl });
    }

    if (!chapters.length && slug) {
      try {
        const apiCh = await helpers.fetch(`${API_BASE}/api/series/${encodeURIComponent(slug)}/chapters?limit=1000`, {
          referer: resolved,
          headers: { Accept: "application/json" },
          allowWebViewFallback: false,
        });
        const parsed = JSON.parse(apiCh.text);
        const arr = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed?.chapters) ? parsed.chapters : [];
        for (const c of arr) {
          const num = c.number ?? c.chapter_number ?? "";
          if (num === "" && !c.slug) continue;
          const chUrl = `${origin}/comics/${slug}/chapter/${encodeURIComponent(String(num || c.slug))}`;
          if (seen.has(chUrl)) continue;
          seen.add(chUrl);
          chapters.push({
            title: helpers.cleanTitle(c.title ? `Chapter ${num} - ${c.title}` : `Chapter ${num}`, `Chapter ${chapters.length + 1}`),
            url: chUrl,
          });
        }
      } catch {
        // fall through to DOM anchors
      }
    }

    if (!chapters.length) {
      for (const a of doc.querySelectorAll("a[href*='/chapter/'], .chapter-list a[href]")) {
        const href = String(a.getAttribute("href") || "").trim();
        if (!helpers.isLikelyChapterHref(href)) continue;
        const chUrl = helpers.resolveUrl(href, origin);
        if (!chUrl || seen.has(chUrl)) continue;
        seen.add(chUrl);
        chapters.push({
          title: helpers.cleanTitle(a.querySelector("h3, span")?.textContent || a.textContent, `Chapter ${chapters.length + 1}`),
          url: chUrl,
        });
      }
    }

    return {
      sourceId: "asurascans",
      sourceName: "Asura Scans",
      mediaType: "comic",
      title: helpers.pickTitle(doc, "h1, span.text-xl.font-bold, .entry-title", "Untitled Comic"),
      author: "Asura Scans",
      description: String(doc.querySelector(".font-medium.text-sm, .entry-content, .synopsis")?.textContent || "").trim(),
      cover: helpers.extractCover(doc, "img[alt*='poster' i], img[alt*='cover' i], main img", origin),
      url: resolved,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    let res;
    try {
      res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, timeoutMs: 12000 });
      if (helpers.isCloudflare(res.text) || String(res.text || "").length < 5000) {
        res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, useWebView: true });
      }
    } catch {
      res = await helpers.fetch(chapterUrl, { referer: `${origin}/`, useWebView: true });
    }

    const doc = helpers.parseHtml(res.text);
    const images = [];
    const seen = new Set();

    const readerProps = extractAstroIslandProps(doc, "ChapterReader") || extractAstroIslandProps(doc, "pages");
    const rawPages = Array.isArray(readerProps?.pages)
      ? readerProps.pages
      : Array.isArray(readerProps?.chapter?.pages)
        ? readerProps.chapter.pages
        : [];
    for (const p of rawPages) {
      const rawUrl = typeof p === "string" ? p : p?.url || p?.image || p?.src || "";
      const src = helpers.resolveUrl(rawUrl, origin);
      if (src && !seen.has(src)) {
        seen.add(src);
        images.push(src);
      }
    }

    if (!images.length) {
      for (const img of doc.querySelectorAll("img[alt*='chapter page' i], #readerarea img, .reading-content img, main img")) {
        const src = helpers.extractImageUrl(img, origin);
        if (!src || seen.has(src)) continue;
        if (/logo|icon|avatar|discord|end-page|credit|banner|placeholder/i.test(src)) continue;
        seen.add(src);
        images.push(src);
      }
    }

    if (!images.length) throw new Error("No comic pages found on Asura Scans.");
    return {
      sourceId: "asurascans",
      mediaType: "comic",
      url: res.url || chapterUrl,
      title: helpers.pickTitle(doc, "h1, h2, title", "Chapter"),
      images,
      referer: `${origin}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};