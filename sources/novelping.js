// ZNReader Source: NovelPing (v3)
// Strict chapter-heading priority prevents book <h1> from overriding chapter titles.
module.exports = helpers.createNovelFullSource({
  id: "novelping",
  name: "NovelPing",
  baseUrl: "https://novelping.com",
  legacyDomains: ["novelarrow.com", "novelarrow.net"],
  searchPaths: ["/search?keyword={query}"],
  useAjaxFirst: true,
  ignoreTitles: ["Notifications", "Notification"],
  selectors: {
    detailTitle: "h3.title, .desc h3, h1.title, h1",
    chapterTitle: ".chr-text, .chr-title, .chapter-title, h2 .chr-text, h2, h1",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
    removeSelectors:
      "#comments, .comments, .comment-section, .chapter-comments, .chapter-nav, .report-btn, .emoji-picker, .sticker-picker",
  },
});
