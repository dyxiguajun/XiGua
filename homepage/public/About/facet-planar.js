// One-shot, flat counterparts of the glass flights. No canvas or frame loop.
// Move an entire clipped button: its photo, label and pointer target stay aligned.
const offsets = {
  night: [-1, .32], portrait: [-.46, -1], sunset: [.52, -.86], coast: [.34, 1], day: [1, -.16],
};
const detailRows = {
  "friend-links": ".friend-link-row, .friend-info-card, [data-friend-empty]:not([hidden])",
  "open-source": ".open-source-row",
  contact: ".contact-panel .facet-strip",
  "about-me": ".story-chapters, .story-glass",
  portfolio: ".portfolio-cover-title, .portfolio-explore, .portfolio-nav, .portfolio-stage > h3, .portfolio-lite-hint, .portfolio-reserved-glass",
  paper: "#paper-title, #paper-title ~ p",
  research: "#section-title, [data-section-placeholder]",
};

export function planarMotion({ nav, shards, back, paper }, motion) {
  const running = new Set();
  let observer;
  let pending;

  function clear() {
    observer?.disconnect();
    observer = undefined;
    for (const flight of running) flight.cancel();
    running.clear();
    pending = undefined;
  }

  function slide(node, x, y, enter, duration, delay) {
    const away = { transform: "translate(" + x + "px," + y + "px)", opacity: 0 };
    const rest = { transform: "none", opacity: 1 };
    const flight = node.animate(enter ? [away, rest] : [rest, away], {
      id: enter ? "planar-in" : "planar-out", duration, delay,
      easing: enter ? "cubic-bezier(.18,.83,.23,1)" : "cubic-bezier(.45,0,.8,.45)",
      fill: enter ? "backwards" : "both",
    });
    running.add(flight);
    if (enter) flight.onfinish = () => running.delete(flight);
  }

  function mosaic(enter, detail) {
    const portrait = innerHeight > innerWidth;
    const reach = Math.min(92, Math.max(42, Math.min(innerWidth, innerHeight) * .1));
    if (detail !== "friend-links") slide(nav, 0, -24, enter, enter ? 300 : 150, enter ? 24 : 0);
    shards.forEach((shard, i) => {
      const [dx, dy] = offsets[shard.dataset.shard];
      const selected = shard.dataset.section === detail;
      const delay = enter ? (selected ? 0 : 22 * i) : (selected ? 55 : (shards.length - 1 - i) * 10);
      slide(shard, (portrait ? dy : dx) * reach, (portrait ? dx : dy) * reach,
        enter, enter ? 360 : 170, delay);
    });
  }

  function detailMotion(view, enter) {
    if (!back.hidden) slide(back, -18, 0, enter, enter ? 240 : 145, 0);
    // The gallery owns batch reveal on scroll. Include its visible tiles only
    // when leaving, rather than animating the full 55-image sheet.
    const tiles = !enter && view === "portfolio" ? ", .portfolio-lite-tile" : "";
    const rows = [...paper.querySelectorAll(detailRows[view] + tiles)];
    const top = paper.getBoundingClientRect().top;
    const visible = rows.filter(row => {
      const box = row.getBoundingClientRect();
      return box.bottom > top && box.top < innerHeight && box.height;
    });
    if (!enter) visible.reverse();
    visible.forEach((row, i) => {
      const x = row.matches(".facet-strip") ? (i % 2 ? 26 : -26) : 0;
      slide(row, x, enter ? 24 : 15, enter, enter ? 290 : 145, Math.min(i, 6) * (enter ? 24 : 10));
    });
    // Scroll-reveals run once per visit. Never mask content that hasn't been seen.
    if (!enter || !("IntersectionObserver" in window)) return;
    observer = new IntersectionObserver((entries, source) => {
      if (source !== observer || motion.matches) return;
      for (const item of entries) {
        if (!item.isIntersecting) continue;
        source.unobserve(item.target);
        if (!item.target.matches(":focus-within")) slide(item.target, 0, 20, true, 255, 0);
      }
    }, { root: paper });
    for (const row of rows) if (!visible.includes(row)) observer.observe(row);
  }

  function replaceFriends(rows) {
    if (motion.matches || pending) return;
    for (const row of rows) observer?.observe(row);
  }

  function enter(view, from) {
    clear();
    if (motion.matches) return;
    if (view) detailMotion(view, true);
    else mosaic(true, from);
  }

  function leave(view, to, commit) {
    clear();
    if (motion.matches) return commit();
    if (view) detailMotion(view, false);
    else mosaic(false, to);
    pending = commit;
    Promise.allSettled([...running].map(animation => animation.finished)).then(() => {
      // Back/forward can interrupt either phase. Only the latest route may commit.
      if (pending !== commit) return;
      pending = undefined;
      commit();
    });
  }

  motion.addEventListener("change", () => {
    if (!motion.matches) return;
    const finish = pending;
    clear();
    finish?.();
  });
  return { enter, leave, clear, replaceFriends };
}
