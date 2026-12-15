// ZNReader Source: NovelPhoenix (v5)
// Ultra-fast chapter loading: 1-shot listChapterDataAjax (up to 10k chapters) + 6-worker parallel pagination.
const BASE = "https://novelphoenix.com";
const base = helpers.createNovelFireSource({
  id: "novelphoenix",
  name: "NovelPhoenix",
  baseUrl: BASE,
  bookPrefix: "/novel",
  maxChapterPages: 120,
});

function collectLinks(doc, origin, out, seen) {
  let added = 0;
  const sel = "ul.chapter-list li a[href], #chpagedlist a[href], .chapter-list a[href], #chapters a[href], a[href*='/chapter-']";
  for (const a of doc.querySelectorAll(sel)) {
    const href = String(a.getAttribute("href") || "").trim();
    if (!helpers.isLikelyChapterHref(href)) continue;
    const chUrl = helpers.resolveUrl(href, origin);
    const chTitle = helpers.cleanTitle(
      a.querySelector(".chapter-title, .nchr-text")?.textContent || a.getAttribute("title") || a.textContent,
      `Chapter ${out.length + 1}`
    );
    if (chUrl && !seen.has(chUrl)) {
      seen.add(chUrl);
      out.push({ index: out.length, title: chTitle, url: chUrl });
      added++;
    }
  }
  return added;
}

function detectMaxChapterPage(doc, rawHtml) {
  let maxP = 1;
  doc.querySelectorAll("a[href*='page='], option[value*='page=']").forEach((el) => {
    const v = String(el.getAttribute("href") || el.getAttribute("value") || "");
    const m = /[?&]page=(\d+)/.exec(v);
    if (m) maxP = Math.max(maxP, Number(m[1]) || 1);
  });
  doc.querySelectorAll(".chapter-range-pager option, select[aria-label*='Chapter' i] option").forEach((opt) => {
    const val = Number(opt.getAttribute("value"));
    if (Number.isFinite(val) && val > maxP && val <= 250) maxP = val;
  });
  for (const m of String(rawHtml || "").matchAll(/[?&]page=(\d+)/g)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > maxP && n <= 250) maxP = n;
  }
  return Math.min(200, Math.max(1, maxP));
}

function parseDataTablesChapters(jsonText, origin, novelSlug) {
  try {
    const parsed = JSON.parse(jsonText);
    const rows = Array.isArray(parsed?.data) ? parsed.data : [];
    if (!rows.length) return [];
    const out = [];
    const seen = new Set();
    for (const row of rows) {
      let href = "";
      let title = "";
      if (row && typeof row === "object") {
        if (typeof row.n_sort === "number" || typeof row.title === "string") {
          title = String(row.title || "");
          if (row.slug) href = `/novel/${novelSlug}/${row.slug}`;
          else if (row.n_sort != null) href = `/novel/${novelSlug}/chapter-${row.n_sort}`;
        }
        const htmlCell = typeof row.title === "string" && row.title.includes("<a")
          ? row.title
          : Array.isArray(row) ? String(row[0] || row[1] || "") : "";
        if (htmlCell && htmlCell.includes("<a")) {
          const frag = helpers.parseHtml(htmlCell);
          const a = frag.querySelector("a[href]");
          if (a) {
            href = a.getAttribute("href") || href;
            title = a.getAttribute("title") || a.textContent || title;
          }
        }
      }
      if (!href) continue;
      const chUrl = helpers.resolveUrl(href, origin);
      if (!chUrl || seen.has(chUrl)) continue;
      seen.add(chUrl);
      out.push({
        index: out.length,
        title: helpers.cleanTitle(title, `Chapter ${out.length + 1}`),
        url: chUrl,
      });
    }
    return out;
  } catch {
    return [];
  }
}

module.exports = {
  id: "novelphoenix",
  name: "NovelPhoenix",
  type: "novel",
  baseUrl: BASE,

  search(query) {
    return base.search(query);
  },

  async getNovel(novelUrl) {
    let res = await helpers.fetch(novelUrl, { referer: BASE, timeoutMs: 12000 });
    let resolved = (res.url || novelUrl).replace(/\/+$/, "");
    let origin = helpers.originOf(resolved, BASE);
    let doc = helpers.parseHtml(res.text);
    let title = helpers.pickTitle(doc, "h1.novel-title, .novel-info h1, .header-body h1, h1", "");

    if (!title) {
      res = await helpers.fetch(resolved, { referer: BASE, useWebView: true });
      resolved = (res.url || resolved).replace(/\/+$/, "");
      origin = helpers.originOf(resolved, BASE);
      doc = helpers.parseHtml(res.text);
      title = helpers.pickTitle(doc, "h1.novel-title, .novel-info h1, .header-body h1, h1", "Untitled Novel");
    }

    const author =
      Array.from(doc.querySelectorAll(".author span[itemprop='author'], .author a, a[href*='/author/']"))
        .map((a) => String(a.textContent || "").trim())
        .filter(Boolean)
        .join(", ") || "NovelPhoenix";
    const description = String(
      doc.querySelector(".summary .content, .description, .synopsis")?.textContent || ""
    ).trim();
    const cover = helpers.extractCover(
      doc,
      ".fixed-img img, .cover img, .novel-cover img, figure.cover img, img.cover",
      origin
    );

    const novelBase = resolved.replace(/\/chapters$/i, "");
    const slug = novelBase.split("/").pop() || "";

    const postIdMatch = /post_id\s*[:=]\s*["']?(\d+)/i.exec(res.text || "");
    if (postIdMatch && postIdMatch[1]) {
      try {
        const dtUrl = `${origin}/listChapterDataAjax?post_id=${postIdMatch[1]}&draw=1&start=0&length=10000&order%5B0%5D%5Bcolumn%5D=0&order%5B0%5D%5Bdir%5D=asc`;
        const dtRes = await helpers.fetch(dtUrl, {
          referer: novelBase,
          isAjax: true,
          allowWebViewFallback: false,
          timeoutMs: 9000,
        });
        const dtChs = parseDataTablesChapters(dtRes.text, origin, slug);
        if (dtChs.length >= 2) {
          return {
            sourceId: "novelphoenix",
            sourceName: "NovelPhoenix",
            title: title || "Untitled Novel",
            author,
            description,
            cover,
            url: novelBase,
            chapters: helpers.normalizeChapterOrder(dtChs),
          };
        }
      } catch {
        // fall through to parallel pagination
      }
    }

    const chBase = `${novelBase}/chapters`;
    let p1Res;
    try {
      p1Res = await helpers.fetch(chBase, { referer: novelBase, timeoutMs: 12000 });
    } catch {
      p1Res = await helpers.fetch(chBase, { referer: novelBase, useWebView: true });
    }
    const p1Doc = helpers.parseHtml(p1Res.text);
    const maxPage = detectMaxChapterPage(p1Doc, p1Res.text);

    const pageDocs = new Array(maxPage);
    pageDocs[0] = p1Doc;

    if (maxPage > 1) {
      const BATCH = 6;
      for (let start = 2; start <= maxPage; start += BATCH) {
        const end = Math.min(maxPage, start + BATCH - 1);
        const batchNums = [];
        for (let p = start; p <= end; p++) batchNums.push(p);
        const settled = await Promise.all(
          batchNums.map(async (p) => {
            try {
              const r = await helpers.fetch(`${chBase}?page=${p}`, {
                referer: chBase,
                allowWebViewFallback: false,
                timeoutMs: 10000,
              });
              return { p, doc: helpers.parseHtml(r.text) };
            } catch {
              return { p, doc: null };
            }
          })
        );
        let batchHits = 0;
        for (const item of settled) {
          if (item.doc) {
            pageDocs[item.p - 1] = item.doc;
            batchHits++;
          }
        }
        if (batchHits === 0) break;
      }
    }

    const chapters = [];
    const seen = new Set();
    for (const d of pageDocs) {
      if (d) collectLinks(d, origin, chapters, seen);
    }
    if (!chapters.length) {
      collectLinks(doc, origin, chapters, seen);
    }

    return {
      sourceId: "novelphoenix",
      sourceName: "NovelPhoenix",
      title: title || "Untitled Novel",
      author,
      description,
      cover,
      url: novelBase,
      chapters: helpers.normalizeChapterOrder(chapters),
    };
  },

  getChapter(chapterUrl) {
    return base.getChapter(chapterUrl);
  },
};