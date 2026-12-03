// ZNReader Source: NovelFull (v5 — Priority Title Selector + Domain Fallback)
module.exports = helpers.createNovelFullSource({
  id: "novelfull",
  name: "NovelFull",
  baseUrl: "https://novelfull.com",
  mirrors: ["https://novelfull.net"],
  legacyDomains: ["novelfull.net"],
  searchPaths: ["/search?keyword={query}"],
  useAjaxFirst: false,
  selectors: {
    chapterTitle: ".chr-text, .chr-title, .chapter-title, h2 .chr-text, h2, h1",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
  },
});
