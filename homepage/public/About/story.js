export function attachStory(viewport, story, motion) {
  const links = [...story.querySelectorAll(".story-chapters a")];
  const chapters = links.map(link => story.querySelector(link.getAttribute("href")));
  const panels = chapters.map(chapter => chapter.querySelector("[data-story-glass]"));
  const touchLayout = matchMedia("(any-pointer: coarse)");
  const lite = document.documentElement.dataset.aboutMode === "lite";
  let active;
  let frame = 0;
  function updateChapters() {
    frame = 0;
    if (story.hidden || viewport.inert) return;
    if (!lite && !motion.matches && !touchLayout.matches) {
      const height = viewport.clientHeight;
      for (const panel of panels) {
        const relativeTop = panel.getBoundingClientRect().top;
        const progress = Math.min(1, Math.max(0, (height - relativeTop) / (height * .49)));
        panel.style.setProperty("--story-reveal", progress.toFixed(3));
      }
    }
    const readingLine = viewport.clientHeight * .44;
    const current = chapters.reduce((result, chapter, index) =>
      chapter.getBoundingClientRect().top <= readingLine ? index : result, 0);
    if (active === current) return;
    active = current;
    links.forEach((link, index) => {
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  function refresh() {
    if (!story.hidden && !viewport.inert && !frame) frame = requestAnimationFrame(updateChapters);
  }
  viewport.addEventListener("scroll", refresh, { passive: true });
  window.addEventListener("resize", refresh, { passive: true });
  motion.addEventListener("change", refresh);
  links.forEach((link, index) => {
    link.addEventListener("click", event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const chapter = chapters[index];
      const top = chapter.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
      viewport.scrollTo({ top, behavior: motion.matches ? "instant" : "smooth" });
      chapter.querySelector("h2").focus({ preventScroll: true });
    });
  });

  const map = story.querySelector("[data-story-map]");
  map.addEventListener("toggle", () => {
    if (!map.open || map.querySelector("iframe")) return;
    const iframe = document.createElement("iframe");
    iframe.title = "Corvallis, Oregon · OpenStreetMap";
    iframe.src = "https://www.openstreetmap.org/export/embed.html?bbox=-123.31%2C44.53%2C-123.22%2C44.60&layer=mapnik&marker=44.5645%2C-123.2620";
    map.querySelector(".story-map-viewport").append(iframe);
  });
  return { refresh };
}
