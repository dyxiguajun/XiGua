import "./vendor/liquidglass/components.js";
import { createSpring, reducedMotion } from "./vendor/liquidglass/liquid-glass.js";

const homeRules = [
  { select: ".engine-menu, .search-result-surface, .project-tour[open], .probe-tip", shape: "panel" },
  { select: ".project-card, .provider-trigger, .tour-control, .console-links a", shape: "button" },
];

const blogRules = [
  { select: ".site-header", shape: "rail" },
  { select: ".blog-module, .post-item, .toc, .tag-card, .post-nav-item, .card", shape: "card", scene: true },
  { select: ".theme-control, .page-head .button, .tag-cloud a", shape: "button", scene: true },
];

const optics = {
  card: { refraction: 24, bezel: 0.36, blur: 2.5, specular: 0.63, "specular-width": 2 },
  rail: { refraction: 24, bezel: 0.84, blur: 3, curvature: 2.5, specular: 0.8, "specular-width": 2.2 },
  panel: { refraction: 18, bezel: 0.34, blur: 5, specular: 0.57, "specular-width": 1.8 },
  button: { refraction: 14, bezel: 0.8, blur: 2, curvature: 3, specular: 0.62, "specular-width": 1.5 },
};

const wallpaperImages = ".cover > img";

function mountLayer(host, shape, backdrop) {
  const box = getComputedStyle(host);
  const lens = document.createElement("lg-panel");
  lens.className = "liquid-optics";
  lens.setAttribute("aria-hidden", "true");
  lens.setAttribute("backdrop", backdrop || "none");
  lens.setAttribute("radius", String(Number.parseFloat(box.borderTopLeftRadius) || 0));
  lens.setAttribute("map-scale", host.offsetWidth > 400 ? "1" : "1.25");
  lens.setAttribute("chroma", "0.13");
  for (const [name, value] of Object.entries(optics[shape])) lens.setAttribute(name, String(value));
  host.toggleAttribute("data-liquid-position", box.position === "static");
  host.dataset.liquidOptics = backdrop ? "scene" : "overlay";
  host.append(lens);

  const listeners = new AbortController();
  let spring;
  if (shape === "button") {
    spring = createSpring(0, p => {
      // The same Surface controller drives the upstream lg-button deformation.
      lens.surface?.setDelta({ x: -3 * p, y: 1.5 * p, w: 6 * p, h: -3 * p });
    }, { stiffness: 600, damping: 36 });
    host.addEventListener("pointerdown", event => {
      if (event.button === 0 && !reducedMotion.matches) spring.set(1);
    }, { signal: listeners.signal });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
      host.addEventListener(type, () => spring.set(0), { signal: listeners.signal });
    }
  }

  return {
    source: backdrop ? document.querySelector(backdrop) : null,
    realign: () => lens.surface?.update(),
    dispose() {
      listeners.abort();
      spring?.stop();
      lens.remove();
      delete host.dataset.liquidOptics;
      host.removeAttribute("data-liquid-position");
    },
  };
}

function watchSurfaces(rules, backgrounds) {
  const selector = rules.map(rule => rule.select).join(", ");
  const imageSelector = backgrounds.join(", ");
  const changedSelector = [selector, imageSelector].filter(Boolean).join(", ");
  const entries = new Map();
  const staticContrast = matchMedia("(prefers-contrast: more), (prefers-reduced-transparency: reduce)");
  let frame = 0;

  const visibility = new IntersectionObserver(results => {
    for (const result of results) {
      const entry = entries.get(result.target);
      if (entry) entry.visible = result.isIntersecting;
    }
    schedule();
  }, { rootMargin: "48px" });

  function update() {
    frame = 0;
    const surfaces = new Set(document.querySelectorAll(selector));
    for (const [host, entry] of entries) {
      if (surfaces.has(host)) continue;
      entry.layer?.dispose();
      visibility.unobserve(host);
      entries.delete(host);
    }
    for (const host of surfaces) {
      if (entries.has(host)) continue;
      const rule = rules.find(candidate => host.matches(candidate.select));
      entries.set(host, { rule, visible: false, layer: null });
      visibility.observe(host);
    }

    const backdrop = backgrounds.find(candidate => {
      const node = document.querySelector(candidate);
      return node && (!(node instanceof HTMLImageElement) || (node.complete && node.naturalWidth > 0));
    });
    const source = backdrop ? document.querySelector(backdrop) : null;
    for (const [host, entry] of entries) {
      const nextSource = entry.rule.scene ? source : null;
      const shouldAttach = entry.visible && !staticContrast.matches && (!entry.rule.scene || nextSource);
      if (entry.layer && (!shouldAttach || entry.layer.source !== nextSource)) {
        entry.layer.dispose();
        entry.layer = null;
      }
      if (shouldAttach && !entry.layer) {
        entry.layer = mountLayer(host, entry.rule.shape, entry.rule.scene ? backdrop : null);
      }
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function realign(event) {
    const moving = event?.detail instanceof Element ? event.detail : null;
    for (const [host, entry] of entries) {
      if (!moving || moving.contains(host)) entry.layer?.realign();
    }
  }

  function loaded(event) {
    if (event.target instanceof HTMLImageElement && event.target.matches(wallpaperImages)) schedule();
  }

  function touchesSurface(record) {
    if (record.type === "attributes") return record.target.matches(wallpaperImages + ", dialog");
    return [...record.addedNodes, ...record.removedNodes].some(node =>
      node instanceof Element && (node.matches(changedSelector) || node.querySelector(changedSelector)),
    );
  }

  const mutations = new MutationObserver(records => {
    if (records.some(touchesSurface)) schedule();
  });
  mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "src", "open"] });
  staticContrast.addEventListener("change", schedule);
  document.addEventListener("animationend", realign, true);
  document.addEventListener("load", loaded, true);
  document.addEventListener("liquid-glass:geometry", realign);
  schedule();

  return () => {
    cancelAnimationFrame(frame);
    mutations.disconnect();
    visibility.disconnect();
    staticContrast.removeEventListener("change", schedule);
    document.removeEventListener("animationend", realign, true);
    document.removeEventListener("load", loaded, true);
    document.removeEventListener("liquid-glass:geometry", realign);
    for (const entry of entries.values()) entry.layer?.dispose();
    entries.clear();
  };
}

export function mountHomeGlass() {
  // Keep the wallpaper on the CSS path instead of sampling it for each surface.
  return watchSurfaces(homeRules, []);
}

export function mountBlogGlass() {
  const scene = document.createElement("span");
  scene.className = "liquid-blog-scene";
  scene.setAttribute("aria-hidden", "true");
  document.body.prepend(scene);
  const dispose = watchSurfaces(blogRules, [".liquid-blog-scene"]);
  return () => { dispose(); scene.remove(); };
}
