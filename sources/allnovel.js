// ZNReader Source: AllNovel (v2)
module.exports = helpers.createNovelFullSource({
  id: "allnovel",
  name: "AllNovel",
  baseUrl: "https://allnovel.org",
  mirrors: ["https://allnovel.net"],
  legacyDomains: ["allnovel.net"],
  searchPaths: ["/search?keyword={query}"],
  useAjaxFirst: false,
  selectors: {
    chapterTitle: ".chr-title, .chr-text, .chapter-title, h2 .chr-text, h1, h2",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
  },
});
