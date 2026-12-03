// ZNReader Source: NovelPing (v2)
// Explicitly excludes `.chapter` from chapterTitle so comments/body never leak into the heading.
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
    chapterTitle: ".chr-title, .chr-text, .chapter-title, h2 .chr-text, h1, h2",
    chapterContent: "#chr-content, #chapter-content, .chr-c, .chapter-c",
    removeSelectors:
      "#comments, .comments, .comment-section, .chapter-comments, .chapter-nav, .report-btn, .emoji-picker, .sticker-picker",
  },
});
