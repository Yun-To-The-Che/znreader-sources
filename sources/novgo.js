// ZNReader Source: NOVGO (v3)
module.exports = helpers.createNovelFullSource({
  id: "novgo",
  name: "NOVGO",
  baseUrl: "https://novgo.net",
  mirrors: ["https://novgo.co"],
  legacyDomains: ["allnovelfull.net", "allnovelfull.com", "novgo.co"],
  searchPaths: ["/search?keyword={query}", "/search?q={query}"],
  useAjaxFirst: false,
  selectors: {
    searchItem:
      "#list-page .col-novel-main .row, .col-novel-main .list-novel .row, .col-truyen-main .list-truyen .row, .list-novel .row, .novel-grid .novel-card, .novel-item, .book-item",
    chapterTitle: ".chr-text, .chr-title, .chapter-title, h2 .chr-text, h2, h1",
    chapterContent: "#chapter-content, #chr-content, .chapter-c, .chr-c",
  },
});
