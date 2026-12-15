// ZNReader Comic Source: Asura Scans (v3)
// Pure api.asurascans.com JSON for search, poster covers & 100% of ALL unlocked chapters + clean titles + reliable chapter pages.
const BASE = "https://asurascans.com";
const API_BASE = "https://api.asurascans.com";

function cleanAsuraSlug(url) {
  const seg = String(url || "").replace(/\/+$/, "").split("/").pop() || "";
  return seg.replace(/-[0-9a-f]{8}$/i, "");
}

function decodeAstroValue(node) {
  if (!Array.isArray(node) || node.length < 2) return node;
  const tag = node[0];
  const val = node[1];
  if (tag === 0) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const out = {};
      for (const [k, v] of Object.entries(val)) out[k] = decodeAstroValue(v);
      return out;
    }
    return val;
  }
  if (tag === 1 && Array.isArray(val)) return val.map((item) => decodeAstroValue(item));
  return val;
}

function extractAstroIslandProps(doc, hint) {
  for (const el of doc.querySelectorAll("astro-island")) {
    const comp = `${el.getAttribute("component-url") || ""} ${el.getAttribute("component-export") || ""}`;
    const propsAttr = el.getAttribute("props") || "";
    if (!propsAttr) continue;
    if (!hint || comp.includes(hint) || propsAttr.includes(hint)) {
      try {
        const raw = JSON.parse(propsAttr);
        const out = {};
        for (const [k, v] of Object.entries(raw)) out[k] = decodeAstroValue(v);
        return out;
      } catch {
        // continue
      }
    }
  }
  return null;
}

module.exports = {
  id: "asurascans",
  name: "Asura Scans",
  type: "comic",
  baseUrl: BASE,

  async search(query) {
    const enc = encodeURIComponent(query);
    const apiRes = await helpers.fetch(
      `${API_BASE}/api/series?search=${enc}&sort=latest&order=desc&limit=25&offset=0`,
      { referer: `${BASE}/`, headers: { Accept: "application/json" }, allowWebViewFallback: false, timeoutMs: 10000 }
    );
    const parsed = JSON.parse(apiRes.text);
    const arr = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : [];
    return arr
      .filter((x) => x && (x.slug || x.public_url))
      .map((x) => {
        const slug = String(x.slug || cleanAsuraSlug(x.public_url)).trim();
        const rawCover = String(x.cover || x.cover_url || x.thumbnail || "").trim();
        return {
          title: helpers.cleanTitle(x.title || x.name, "Untitled Comic"),
          url: `${BASE}/comics/${slug}`,
          author: String(x.author || "").trim() || "Asura Scans",
          cover: rawCover ? helpers.resolveUrl(rawCover, BASE) : "",
          sourceId: "asurascans",
          sourceName: "Asura Scans",
          mediaType: "comic",
        };
      });
  },

  async getNovel(comicUrl) {
    const slug = cleanAsuraSlug(comicUrl);
    const canonicalUrl = slug ? `${BASE}/comics/${slug}` : comicUrl;
    let title = "";
    let description = "";
    let cover = "";
    const chapters = [];
    const seen = new Set();

    if (slug) {
      try {
        const sRes = await helpers.fetch(
          `${API_BASE}/api/series?search=${encodeURIComponent(slug.replace(/-/g, " "))}&limit=10`,
          { referer: `${BASE}/`, headers: { Accept: "application/json" }, allowWebViewFallback: false, timeoutMs: 9000 }
        );
        const sJson = JSON.parse(sRes.text);
        const list = Array.isArray(sJson?.data) ? sJson.data : [];
        const match = list.find((x) => String(x?.slug || "").toLowerCase() === slug.toLowerCase()) || list[0];
        if (match) {
          title = helpers.cleanTitle(match.title || match.name, "");
          cover = String(match.cover || match.cover_url || "").trim();
          description = String(match.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        }
      } catch {
        // continue
      }

      try {
        let offset = 0;
        const limit = 250;
        for (let page = 0; page < 8; page++) {
          const chRes = await helpers.fetch(
            `${API_BASE}/api/series/${encodeURIComponent(slug)}/chapters?limit=${limit}&offset=${offset}`,
            { referer: `${BASE}/`, headers: { Accept: "application/json" }, allowWebViewFallback: false, timeoutMs: 10000 }
          );
          const chJson = JSON.parse(chRes.text);
          const arr = Array.isArray(chJson?.data) ? chJson.data : [];
          if (!arr.length) break;
          for (const c of arr) {
            if (!c || c.is_premium || c.is_locked) continue;
            const num = c.number ?? c.chapter_number;
            if (num == null && !c.slug) continue;
            const chSlug = c.slug || `chapter-${num}`;
            const chUrl = `${BASE}/comics/${slug}/${chSlug}`;
            if (seen.has(chUrl)) continue;
            seen.add(chUrl);
            const subTitle = String(c.title || "").trim();
            const label =
              subTitle && !/^chapter\s*\d+/i.test(subTitle)
                ? `Chapter ${num} — ${subTitle}`
                : `Chapter ${num}`;
            chapters.push({
              num: Number(num),
              title: helpers.cleanTitle(label, `Chapter ${chapters.length + 1}`),
              url: chUrl,
            });
          }
          if (arr.length < limit) break;
          offset += limit;
        }
      } catch {
        // continue
      }
    }

    chapters.sort((a, b) => (Number.isFinite(a.num) && Number.isFinite(b.num) ? a.num - b.num : 0));
    const finalChapters = chapters.map((c, idx) => ({ index: idx, title: c.title, url: c.url }));

    return {
      sourceId: "asurascans",
      sourceName: "Asura Scans",
      mediaType: "comic",
      title: title || slug.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()) || "Untitled Comic",
      author: "Asura Scans",
      description,
      cover,
      url: canonicalUrl,
      chapters: finalChapters,
    };
  },

  async getChapter(chapterUrl) {
    const origin = helpers.originOf(chapterUrl, BASE);
    const images = [];
    const seen = new Set();
    const pushImg = (raw) => {
      const src = helpers.resolveUrl(String(raw || "").trim(), origin);
      if (!src || seen.has(src)) return;
      if (/logo|icon|avatar|discord|end-page|credit|banner|placeholder|covers\//i.test(src)) return;
      seen.add(src);
      images.push(src);
    };

    const mUrl = /\/comics\/([^/]+)\/(?:chapter\/)?(?:chapter-)?(\d+(?:\.\d+)?)/i.exec(chapterUrl);
    if (mUrl) {
      const slug = cleanAsuraSlug(mUrl[1]);
      const num = mUrl[2];
      for (const apiUrl of [
        `${API_BASE}/api/series/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(num)}`,
        `${API_BASE}/api/series/${encodeURIComponent(slug)}/chapters/chapter-${encodeURIComponent(num)}`,
      ]) {
        try {
          const r = await helpers.fetch(apiUrl, {
            referer: `${BASE}/`,
            headers: { Accept: "application/json" },
            allowWebViewFallback: false,
            timeoutMs: 8000,
          });
          const j = JSON.parse(r.text);
          const pages = j?.data?.pages || j?.pages || j?.chapter?.pages || [];
          if (Array.isArray(pages) && pages.length) {
            for (const p of pages) pushImg(typeof p === "string" ? p : p?.url || p?.image || p?.src);
            if (images.length) break;
          }
        } catch {
          // try next
        }
      }
    }

    if (!images.length) {
      const wvRes = await helpers.fetch(chapterUrl, { referer: `${origin}/`, useWebView: true, timeoutMs: 16000 });
      const doc = helpers.parseHtml(wvRes.text);

      const readerProps = extractAstroIslandProps(doc, "ChapterReader") || extractAstroIslandProps(doc, "pages");
      const rawPages = Array.isArray(readerProps?.pages)
        ? readerProps.pages
        : Array.isArray(readerProps?.chapter?.pages)
          ? readerProps.chapter.pages
          : [];
      for (const p of rawPages) pushImg(typeof p === "string" ? p : p?.url || p?.image || p?.src);

      if (!images.length) {
        for (const img of doc.querySelectorAll("img[alt*='chapter page' i], #readerarea img, .reading-content img, main img")) {
          pushImg(helpers.extractImageUrl(img, origin));
        }
      }
      if (!images.length) {
        for (const m of String(wvRes.text || "").matchAll(/https:\/\/cdn\.asurascans\.com\/[^"'\s\\<>]+\.(?:webp|jpg|jpeg|png)/gi)) {
          pushImg(m[0]);
        }
      }
    }

    if (!images.length) throw new Error("No comic pages found on Asura Scans.");
    const chLabel = mUrl ? `Chapter ${mUrl[2]}` : "";
    return {
      sourceId: "asurascans",
      mediaType: "comic",
      url: chapterUrl,
      title: chLabel,
      images,
      referer: `${BASE}/`,
      paragraphs: [`[Comic Chapter · ${images.length} pages]`],
    };
  },
};