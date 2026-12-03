// ZNReader Source: NOVGO (v2)
module.exports = helpers.createNovelFullSource({
  id: "novgo",
  name: "NOVGO",
  baseUrl: "https://novgo.net",
  mirrors: ["https://novgo.co"],
  legacyDomains: ["allnovelfull.net", "allnovelfull.com", "novgo.co"],
  searchPaths: ["/search?keyword={query}", "/search?q={query}"],
  useAjaxFirst: false,
  selectors: {
    chapterTitle: ".chr-title, .chr-text, .chapter-title, h2 .chr-text, h1, h2",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
  },
});
