// Runs before first paint. Marks the page as scripted.
// Content stays visible even if a later script fails. The old first-visit
// start-up overlay is gone so the headline, demo, and form are usable at once.
(function () {
  document.documentElement.classList.add("js");
})();
