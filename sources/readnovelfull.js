// ZNReader Source: ReadNovelFull (v3)
module.exports = helpers.createNovelFullSource({
  id: "readnovelfull",
  name: "ReadNovelFull",
  baseUrl: "https://readnovelfull.com",
  mirrors: ["https://readnovelfull.me"],
  legacyDomains: ["readnovelfull.me", "readnovelfull.net"],
  searchPaths: ["/novel-list/search?keyword={query}", "/search?keyword={query}"],
  useAjaxFirst: true,
  selectors: {
    chapterTitle: ".chr-text, .chr-title, .chapter-title, h2 .chr-text, h2, h1",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
  },
});
