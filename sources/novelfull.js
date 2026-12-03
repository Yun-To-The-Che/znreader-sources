// ZNReader Source: NovelFull (v2)
module.exports = helpers.createNovelFullSource({
  id: "novelfull",
  name: "NovelFull",
  baseUrl: "https://novelfull.net",
  mirrors: ["https://novelfull.com"],
  legacyDomains: ["novelfull.com"],
  searchPaths: ["/search?keyword={query}"],
  useAjaxFirst: false,
  selectors: {
    chapterTitle: ".chr-title, .chr-text, .chapter-title, h2 .chr-text, h1, h2",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
  },
});
