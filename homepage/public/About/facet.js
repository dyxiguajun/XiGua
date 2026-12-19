import { resolveAboutMode } from "../assets/about-mode.js";
import { applyLanguage, savedLanguage } from "./locale.js?v=planar-1";
import { attachStudio } from "./studio.js?v=planar-1";
import { attachStory } from "./story.js?v=planar-1";
import { attachFriendCopy } from "./friend-info.js";
import { createFriendDirectoryLoader } from "./friend-directory.js?v=friend-depth";
import { randomFlightTiming } from "./motion.js";
import { attachContact } from "./contact.js?v=contact-glass";

const root = document.documentElement;
const mode = resolveAboutMode(location.search);
const lite = mode === "lite";
root.dataset.aboutMode = mode;
// Rendering cost and the user's motion preference are independent.
const motion = matchMedia("(prefers-reduced-motion: reduce)");
if (lite) {
  document.querySelector(".studio-lite").hidden = false;
  delete root.dataset.facetLoading;
}
const shell = document.querySelector(".facet-shell");
const paper = document.querySelector(".facet-paper");
const paperTitle = paper.querySelector("#paper-title");
const sectionTitle = paper.querySelector("#section-title");
const sectionPlaceholder = paper.querySelector("[data-section-placeholder]");
const openSourceProjects = paper.querySelector("#open-source-projects");
const projectCopy = lite ? null : copyProjectList();
if (projectCopy) openSourceProjects.before(projectCopy);
const projectLists = projectCopy ? [projectCopy, openSourceProjects] : [openSourceProjects];
const storyPanel = paper.querySelector("#xi-story");
const storyTitle = storyPanel.querySelector("#story-title");
const portfolioPanel = paper.querySelector("#xi-portfolio");
const portfolioTitle = portfolioPanel.querySelector("#portfolio-title");
const contactPanel = paper.querySelector("#contact-details");
const contactTitle = contactPanel.querySelector("#contact-title");
const heroPanel = shell.querySelector(".facet-panel");
const homeLink = shell.querySelector(".facet-up");
const homeHref = homeLink.getAttribute("href");
const loader = document.querySelector(".facet-loader");
const loaderProgress = loader.querySelector(".facet-loader-progress");
const back = paper.querySelector(".facet-back");
const readPaper = shell.querySelector("[data-paper]");
const friendLinksPanel = document.querySelector("#friend-links");
const loadFriendDirectory = createFriendDirectoryLoader(friendLinksPanel);
attachFriendCopy(friendLinksPanel);
// Standard mode needs the directory for its initial scene geometry. Lite uses
// real HTML links and refreshes them only when that page becomes visible.
const [{ attachPortfolio }, universe, initialFriendDirectory, planarModule] = await Promise.all([
  lite ? import("./portfolio-lite.js?v=planar-1") : import("./portfolio.js?v=column-drift-slow"),
  lite ? null : import("./friend-universe.js?v=about-lite"),
  lite ? false : loadFriendDirectory(),
  lite ? import("./facet-planar.js?v=planar-1") : null,
]);
const stripRows = new Map([
  ["friend-links", [...friendLinksPanel.querySelectorAll(".facet-strip")]],
  ["open-source", projectLists.flatMap(list => [...list.querySelectorAll(".facet-strip")])],
  ["contact", [...contactPanel.querySelectorAll(".facet-strip")]],
]);
const friendLinksTrigger = shell.querySelector("[data-friend-links]");
const friendUniverse = universe?.attachFriendUniverse(paper, friendLinksPanel, motion);
const story = attachStory(paper, storyPanel, motion);
const portfolio = attachPortfolio(paper, portfolioPanel, motion);
const elements = {
  canvas: document.querySelector(".glass-canvas"),
  transitionGlass: document.querySelector(".facet-transition-glass"),
  shell, nav: shell.querySelector(".facet-nav"),
  panel: shell.querySelector(".facet-content"), back,
  shards: [...shell.querySelectorAll(".facet-shard")],
  studioDialog: document.querySelector("#facet-studio"),
  paper, stripRows,
  storyPanel, friendUniverse,
  backGlass: paper.querySelector(".facet-back-glass"),
  scrollGlass: paper.querySelector(".facet-scroll-glass"),
};
const planar = planarModule?.planarMotion(elements, motion);
const sections = new Map(elements.shards.map(button => [button.dataset.section, button]));
const artReady = lite ? null : Promise.allSettled(elements.shards.map(button => button.querySelector("img").decode()));
const MIN_LOADING = 1000;
const PROJECT_GLIDE_MS = 2000;
const PROJECT_WRAP_MARGIN = 40;

let graphics;
let pending = 0;
let revision = 0;
let currentView = detailFromHash();
let renderedDetail = currentView;
let returnControl = sections.get(currentView) ?? (currentView === "friend-links" ? friendLinksTrigger : readPaper);
let loadingStarted = 0;
let revealTimer, finishTimer, arrivalTimer, loaderTimer, exitTimer;
let shardOverlay;
let homeDestination;
let languageFrame = 0;
let languageOpacity = 1;
let requestedLanguage;
let projectGlideFrame = 0;
let friendDirectoryRefresh;
const stripFlights = new Map();
const initialLanguage = savedLanguage();
applyLanguage(initialLanguage);
const contact = attachContact(contactPanel, row => graphics?.refreshStripPrint(row));
contact.refreshLanguage();
let homeLinkLabel = homeLink.getAttribute("aria-label");
const studio = attachStudio({
  motion,
  currentLanguage: initialLanguage,
  getGraphics: () => graphics,
  changeLanguage,
});

function copyProjectList() {
  const copy = openSourceProjects.cloneNode(true);
  copy.removeAttribute("id");
  copy.removeAttribute("tabindex");
  copy.removeAttribute("aria-labelledby");
  copy.setAttribute("aria-hidden", "true");
  for (const link of copy.querySelectorAll("a")) link.tabIndex = -1;
  return copy;
}

function syncProjectCopies() {
  if (!projectCopy) return;
  const translated = [...openSourceProjects.querySelectorAll("[data-i18n]")];
  projectCopy.querySelectorAll("[data-i18n]").forEach((node, index) => {
    node.textContent = translated[index].textContent;
  });
}

function projectCycleHeight() {
  return openSourceProjects.offsetTop - projectCopy.offsetTop;
}

function startProjectScroll() {
  if (!projectCopy) {
    paper.scrollTop = 0;
    return;
  }
  const cycle = projectCycleHeight();
  const restingOffset = cycle - 52;
  paper.scrollTop = motion.matches ? restingOffset : restingOffset - projectGlideDistance();
}

function projectGlideDistance() {
  return Math.min(192, paper.clientHeight * .25);
}

function stopProjectGlide() {
  cancelAnimationFrame(projectGlideFrame);
  projectGlideFrame = 0;
}

function glideProjects() {
  if (!projectCopy || motion.matches) return;
  const start = performance.now();
  const from = paper.scrollTop;
  const distance = projectGlideDistance();
  function advance(now) {
    const progress = Math.min(1, Math.max(0, (now - start) / PROJECT_GLIDE_MS));
    paper.scrollTop = from + distance * (1 - (1 - progress) ** 2);
    projectGlideFrame = progress < 1 ? requestAnimationFrame(advance) : 0;
  }
  projectGlideFrame = requestAnimationFrame(advance);
}

function visibleProjectRows(rows) {
  const top = paper.scrollTop;
  const bottom = top + paper.clientHeight;
  return rows.filter(row => {
    const item = row.parentElement;
    return item.offsetTop < bottom && item.offsetTop + item.offsetHeight > top;
  });
}

paper.addEventListener("scroll", () => {
  if (!projectCopy || currentView !== "open-source" || openSourceProjects.matches(":has(:focus-visible)")) return;
  const cycle = projectCycleHeight();
  const offset = paper.scrollTop;
  if (!cycle) return;
  // A full cycle lands on the same rows at the same screen positions.
  if (offset < PROJECT_WRAP_MARGIN) paper.scrollTop = offset + cycle;
  else if (offset >= cycle + PROJECT_WRAP_MARGIN) paper.scrollTop = offset - cycle;
}, { passive: true });

paper.addEventListener("wheel", stopProjectGlide, { passive: true });
paper.addEventListener("pointerdown", stopProjectGlide, { passive: true });
paper.addEventListener("keydown", event => {
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Tab"].includes(event.key)) {
    stopProjectGlide();
  }
});
projectCopy?.addEventListener("mousedown", event => {
  if (event.button === 0 && event.target.closest("a")) event.preventDefault();
});

function paintLanguageOpacity(opacity) {
  languageOpacity = opacity;
  if (opacity === 1) root.style.removeProperty("--facet-language-opacity");
  else root.style.setProperty("--facet-language-opacity", opacity);
  graphics?.setTextOpacity(opacity);
}

function commitLanguage(language) {
  applyLanguage(language);
  contact.refreshLanguage();
  friendUniverse?.syncLanguage();
  syncProjectCopies();
  homeLinkLabel = homeLink.getAttribute("aria-label");
  if (currentView) displayDetail(currentView);
  graphics?.refreshLabels();
}
function syncBackLink(links) {
  homeLink.setAttribute("href", links ? "#hero" : homeHref);
  homeLink.setAttribute("aria-label", links ? back.querySelector("[data-i18n='backToGallery']").textContent : homeLinkLabel);
}

function changeLanguage(language) {
  requestedLanguage = language;
  cancelAnimationFrame(languageFrame);
  languageFrame = 0;
  if (motion.matches) {
    commitLanguage(language);
    paintLanguageOpacity(1);
    return;
  }

  function fadeTo(target, duration, done) {
    const from = languageOpacity;
    const distance = Math.abs(target - from);
    if (!distance) {
      done?.();
      return;
    }
    const start = performance.now();
    function update(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / (duration * distance)));
      const eased = 1 - (1 - progress) ** 2;
      paintLanguageOpacity(from + (target - from) * eased);
      languageFrame = progress < 1 ? requestAnimationFrame(update) : 0;
      if (progress === 1) done?.();
    }
    languageFrame = requestAnimationFrame(update);
  }

  if (root.lang === language) {
    fadeTo(1, 160);
    return;
  }
  fadeTo(0, 120, () => {
    commitLanguage(language);
    fadeTo(1, 160);
  });
}
function displayPaper(open) {
  root.dataset.view = open ? "paper" : "hero";
  if (!open) friendLinksTrigger.setAttribute("aria-expanded", "false");
  if (!open && !root.dataset.transition) {
    delete root.dataset.friendView;
    delete root.dataset.stripView;
    syncBackLink(false);
  }
  shell.inert = (open && currentView !== "friend-links") || Boolean(homeDestination);
  heroPanel.inert = open || Boolean(root.dataset.friendView && root.dataset.transition);
  paper.inert = !open;
  root.toggleAttribute("data-story-view", open && currentView === "about-me");
  portfolio.setActive(open && currentView === "portfolio");
  friendUniverse?.setActive(open && currentView === "friend-links");
  contact.setActive(open && currentView === "contact");
  story.refresh();
}

function detailFromHash() {
  const view = location.hash.slice(1);
  return view === "paper" || view === "friend-links" || sections.has(view) ? view : "";
}

function displayDetail(view) {
  const section = sections.get(view);
  const links = view === "friend-links";
  const aboutMe = view === "about-me";
  const isPortfolio = view === "portfolio";
  const isOpenSource = view === "open-source";
  const isContact = view === "contact";
  paperTitle.parentElement.hidden = view !== "paper";
  sectionTitle.parentElement.hidden = !section || isContact;
  sectionTitle.hidden = isOpenSource;
  sectionPlaceholder.hidden = isOpenSource;
  for (const list of projectLists) list.hidden = !isOpenSource;
  storyPanel.hidden = !aboutMe;
  portfolioPanel.hidden = !isPortfolio;
  contactPanel.hidden = !isContact;
  friendLinksPanel.hidden = !links;
  back.hidden = links;
  friendLinksTrigger.setAttribute("aria-expanded", String(links));
  root.toggleAttribute("data-friend-view", links);
  root.toggleAttribute("data-strip-view", stripRows.has(view));
  root.toggleAttribute("data-open-source-view", isOpenSource);
  root.toggleAttribute("data-contact-view", isContact);
  syncBackLink(links);
  if (section) sectionTitle.textContent = section.querySelector(".facet-shard-label").textContent;
  paper.setAttribute("aria-labelledby", links ? friendLinksTrigger.id : aboutMe ? storyTitle.id
    : isPortfolio ? portfolioTitle.id : isContact ? contactTitle.id
      : isOpenSource ? "open-source-label" : section ? sectionTitle.id : paperTitle.id);
}

function focusDetail() {
  const heading = currentView === "friend-links" ? friendLinksPanel : currentView === "about-me" ? storyTitle
    : currentView === "portfolio" ? portfolioTitle
    : currentView === "contact" ? contactTitle
    : currentView === "open-source" ? openSourceProjects
    : currentView === "paper" ? paperTitle : sectionTitle;
  heading.focus({ preventScroll: true });
}

function stopTransition() {
  clearTimeout(revealTimer);
  clearTimeout(finishTimer);
  clearTimeout(arrivalTimer);
  delete root.dataset.transition;
  delete root.dataset.homeArrival;
  delete root.dataset.detailMotion;
  delete root.dataset.detailMorph;
  delete root.dataset.stripExit;
  if (shardOverlay) {
    shardOverlay.replaceWith(shardOverlay.firstElementChild);
    shardOverlay = undefined;
  }
}

function clearStripFlights(rows) {
  for (const row of rows) {
    stripFlights.get(row)?.cancel();
    stripFlights.delete(row);
  }
}

function refreshFriendDirectory() {
  friendDirectoryRefresh ??= loadFriendDirectory().then(changed => {
    if (!changed) return;
    clearStripFlights(stripRows.get("friend-links"));
    const rows = [...friendLinksPanel.querySelectorAll(".friend-link-row")];
    stripRows.set("friend-links", rows);
    friendUniverse?.replaceRows(rows);
    if (renderedDetail === "friend-links") planar?.replaceFriends(rows);
    graphics?.refreshFriendRows();
  }).finally(() => { friendDirectoryRefresh = undefined; });
}

function refreshVisibleFriendDirectory() {
  if (!document.hidden && currentView === "friend-links") refreshFriendDirectory();
}

function animateStrips(rows, open, wait = 0) {
  if (lite || !rows?.length || motion.matches) return;
  if (rows === stripRows.get("friend-links") && friendUniverse?.usesUniverse()) return;
  if (root.hasAttribute("data-open-source-view") && rows === stripRows.get("open-source")) {
    rows = visibleProjectRows(rows);
  }
  const firstSide = Math.random() < .5 ? -1 : 1;
  const staggerStep = Math.min(48, 240 / Math.max(1, rows.length - 1));
  rows.forEach((row, index) => {
    const current = getComputedStyle(row);
    const last = stripFlights.get(row);
    const flight = last ? Number(current.getPropertyValue("--strip-flight")) : Number(open);
    const opacity = last ? Number(current.opacity) : Number(!open);
    if (!row.style.getPropertyValue("--strip-side") || (open && opacity < .01)) {
      const side = firstSide * (-1) ** index;
      row.style.setProperty("--strip-side", side * (.35 + Math.random() * .65));
    }
    last?.cancel();
    const stagger = open ? index : rows.length - index - 1;
    stripFlights.set(row, row.animate([
      { "--strip-flight": flight, opacity },
      { "--strip-flight": Number(!open), opacity: Number(open) },
    ], {
      delay: wait + staggerStep * stagger,
      duration: open ? 460 : 390,
      easing: open
        ? "linear(0, .409, .706, .907, 1.016, 1.048, 1.055, 1.044, 1.026, 1.008, 1)"
        : "cubic-bezier(.42,0,1,1)",
      fill: "both",
    }));
  });
}

function finishHomeArrival() {
  stopTransition();
  displayPaper(false);
  if (!matchMedia("(any-pointer: coarse)").matches) heroPanel.focus({ preventScroll: true });
}

function dismissLoader(animated = true) {
  clearTimeout(loaderTimer);
  const opacity = animated && !motion.matches ? Number(getComputedStyle(loader).opacity) : 0;
  loader.setAttribute("aria-hidden", "true");
  if (opacity > 0) {
    loader.style.setProperty("--loader-opacity", opacity);
    root.dataset.facetLoading = "leaving";
    loaderTimer = setTimeout(() => { delete root.dataset.facetLoading; }, 350);
  } else {
    delete root.dataset.facetLoading;
  }
}

function setLoaderProgress(fraction) {
  loaderProgress.style.setProperty("--facet-progress", fraction);
  loaderProgress.setAttribute("aria-valuenow", Math.round(fraction * 100));
}

function fallbackArrival() {
  if (root.dataset.facetLoading !== "waiting") return;
  pending = 0;
  revision++;
  revealWhenReady(() => {
    const flightEnds = elements.shards.map(shard => {
      const { delay, speed } = randomFlightTiming();
      const duration = 590 / speed;
      shard.style.setProperty("--random-flight-delay", `${delay * 1000}ms`);
      shard.style.setProperty("--random-flight-duration", `${duration}ms`);
      return delay * 1000 + duration;
    });
    dismissLoader();
    root.dataset.homeArrival = "fallback-crack";
    // The foreground ink also needs time to finish appearing.
    finishTimer = setTimeout(finishHomeArrival, 375 + Math.max(740, ...flightEnds));
  });
}

function revealWhenReady(reveal) {
  clearTimeout(arrivalTimer);
  clearTimeout(loaderTimer);
  setLoaderProgress(1);
  const wait = Math.max(0, MIN_LOADING - (performance.now() - loadingStarted));
  loaderTimer = setTimeout(reveal, wait);
}

function openPlanar(view, trigger) {
  const previous = renderedDetail;
  if (view) returnControl = trigger ?? sections.get(view) ?? (view === "friend-links" ? friendLinksTrigger : readPaper);
  currentView = view;
  const commit = () => {
    delete root.dataset.transition;
    renderedDetail = view;
    if (view) {
      displayDetail(view);
      paper.scrollTop = 0;
      if (view === "friend-links") refreshFriendDirectory();
    }
    displayPaper(Boolean(view));
    planar.enter(view, previous);
    if (view) focusDetail();
    else returnControl.focus({ preventScroll: true });
  };
  // The URL is already up to date. A second back/forward can reverse an
  // in-flight exit before the new detail has even reached the screen.
  if (previous === view || motion.matches) return commit();
  root.dataset.transition = view ? "shatter" : "assemble";
  shell.inert = true;
  paper.inert = true;
  planar.leave(previous, view, commit);
}

function openView(view, trigger) {
  if (currentView === view) return;
  if (lite) {
    clearTimeout(exitTimer);
    homeDestination = undefined;
    return openPlanar(view, trigger);
  }
  if (view === "friend-links") refreshFriendDirectory();
  stopProjectGlide();
  const previousView = currentView;
  currentView = view;
  const open = Boolean(view);
  const links = view === "friend-links";
  const keepNavigation = links || (!open && previousView === "friend-links");
  const previousRows = stripRows.get(previousView);
  const nextRows = stripRows.get(view);
  if (open) {
    friendUniverse?.cancelExit();
    if (previousRows) clearStripFlights(previousRows);
    // Rows that flew out on the previous visit may start offscreen this time.
    if (view === "open-source" || view === "contact") clearStripFlights(nextRows);
    returnControl = trigger ?? sections.get(view) ?? (links ? friendLinksTrigger : readPaper);
    displayDetail(view);
    if (view === "open-source") startProjectScroll();
    else paper.scrollTop = 0;
    if (root.dataset.view === "paper") {
      stopTransition();
      if (previousRows || nextRows) graphics?.setPaper(true, undefined, view);
      displayPaper(true);
      animateStrips(nextRows, true);
      if (view === "open-source") glideProjects();
      focusDetail();
      return;
    }
  }
  stopTransition();
  if (root.dataset.facetLoading) dismissLoader(false);
  if (motion.matches) {
    displayPaper(open);
    if (open) focusDetail();
    else returnControl.focus({ preventScroll: true });
    return;
  }

  root.dataset.transition = open ? "shatter" : "assemble";
  const detailView = open ? view : previousView;
  const selected = sections.get(detailView);
  if (graphics) {
    if (graphics.setPaper(open, selected, detailView)) root.dataset.detailMorph = "";
  } else {
    root.dataset.detailMotion = open ? "out" : "in";
    if (selected) {
      shardOverlay = document.createElement("div");
      shardOverlay.className = "facet-shard-overlay";
      selected.before(shardOverlay);
      shardOverlay.append(selected);
    }
  }
  if (links) {
    const delay = (graphics?.detailFlightDuration ?? 630) / 2;
    displayPaper(true);
    animateStrips(nextRows, true, delay);
    paper.inert = true;
    revealTimer = setTimeout(() => {
      paper.inert = false;
      focusDetail();
    }, delay);
  } else if (open) {
    shell.inert = !keepNavigation;
    heroPanel.inert = true;
    const delay = 280;
    animateStrips(nextRows, true, delay);
    revealTimer = setTimeout(() => {
      displayPaper(true);
      if (view === "open-source") glideProjects();
      focusDetail();
    }, delay);
  } else {
    if (previousRows) {
      root.dataset.stripExit = "";
      if (previousView === "friend-links") friendUniverse?.startExit();
      animateStrips(previousRows, false);
    }
    displayPaper(false);
    shell.inert = !keepNavigation;
  }

  finishTimer = setTimeout(() => {
    stopTransition();
    displayPaper(open);
    if (!open) returnControl.focus({ preventScroll: true });
  }, graphics || !open ? 920 : 670);
}

function navigate(view, trigger) {
  if (view === currentView) return;
  history.pushState(null, "", view ? `#${view}` : "#hero");
  openView(view, trigger);
}

function dropGraphics() {
  pending = 0;
  revision++;
  graphics?.destroy();
  graphics = undefined;
  delete root.dataset.webgl;
  stopTransition();
  dismissLoader(false);
  displayPaper(Boolean(currentView));
}

async function enableGraphics() {
  if (lite || motion.matches || graphics || pending) return;
  if (!window.WebGL2RenderingContext) {
    await artReady;
    fallbackArrival();
    return;
  }
  const attempt = ++revision;
  let prepared;
  pending = attempt;
  try {
    const resources = [
      import("./scene.js?v=scroll-glass"),
      Promise.all([document.fonts.load("500 48px Inter"), document.fonts.load("650 14px Inter"),
        document.fonts.load("500 72px Unbounded")]),
      artReady,
    ];
    let ready = 0;
    const [{ startGlass }] = await Promise.all(resources.map(resource => resource.then(value => {
      if (revision === attempt && root.dataset.facetLoading === "waiting") {
        setLoaderProgress(++ready / (resources.length + 1));
      }
      return value;
    })));
    if (revision !== attempt || motion.matches) return;
    const depthEntrance = root.dataset.facetLoading === "waiting";
    const friendRowsAtStartup = stripRows.get("friend-links");
    prepared = startGlass(elements, Boolean(currentView), dropGraphics, depthEntrance, currentView);
    if (depthEntrance) await prepared.prepareEntrance();
    if (revision !== attempt || motion.matches) {
      prepared.destroy();
      return;
    }
    if (friendRowsAtStartup !== stripRows.get("friend-links")) prepared.refreshFriendRows();
    graphics = prepared;
    graphics.setTextOpacity(languageOpacity);
    studio.syncGraphics(graphics);
    if (friendUniverse?.usesUniverse()) {
      if (currentView === "friend-links") graphics.warmFriendEntrance();
      else if (window.requestIdleCallback) requestIdleCallback(() => graphics?.warmFriendEntrance(), { timeout: 500 });
      else setTimeout(() => graphics?.warmFriendEntrance(), 160);
    }
    if (depthEntrance) {
      revealWhenReady(() => {
        dismissLoader(false);
        root.dataset.webgl = "";
        root.dataset.transition = "assemble";
        delete root.dataset.homeArrival;
        graphics.revealFromPlate(finishHomeArrival);
      });
    } else {
      root.dataset.webgl = "";
      if (currentView) return;
      root.dataset.transition = "assemble";
      shell.inert = true;
      finishTimer = setTimeout(() => {
        stopTransition();
        displayPaper(false);
      }, 885);
    }
  } catch {
    if (prepared && graphics !== prepared) prepared.destroy();
    if (root.dataset.facetLoading === "waiting") {
      await artReady;
      fallbackArrival();
    }
    else dropGraphics();
  } finally {
    if (pending === attempt) pending = 0;
  }
}

root.dataset.enhanced = "";
syncProjectCopies();
if (currentView) displayDetail(currentView);
displayPaper(Boolean(currentView));
if (!initialFriendDirectory) refreshVisibleFriendDirectory();
if (currentView === "open-source") startProjectScroll();
animateStrips(stripRows.get(currentView), true);
if (currentView === "open-source") glideProjects();
if (!lite && !currentView && !motion.matches) {
  loadingStarted = performance.now();
  root.dataset.facetLoading = "waiting";
  shell.inert = true;
  arrivalTimer = setTimeout(fallbackArrival, 8000);
} else {
  dismissLoader(false);
}
planar?.enter(currentView);
if (location.hash === "#from-home") {
  if (!lite && !motion.matches) root.dataset.homeArrival = "waiting";
  history.replaceState(history.state, "", location.pathname + location.search);
}
function goHome() {
  clearTimeout(exitTimer);
  if (!motion.matches) homeDestination.hash = lite ? "from-facet-lite" : "from-facet";
  location.assign(homeDestination.href);
}
homeLink.addEventListener("click", event => {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (root.hasAttribute("data-friend-view")) {
    event.preventDefault();
    navigate("");
    return;
  }
  if (motion.matches) return;
  event.preventDefault();
  if (homeDestination) return;
  friendUniverse?.cancelExit();
  homeDestination = new URL(homeLink.href);
  if (lite) {
    shell.inert = true;
    planar.leave("", "", () => {
      goHome();
      // If navigation is stopped, restore a usable hero instead of a blank tab.
      exitTimer = setTimeout(() => {
        homeDestination = undefined;
        displayPaper(false);
        planar.enter("");
      }, 2500);
    });
    return;
  }
  root.dataset.homeExit = graphics ? "glass" : "static";
  shell.inert = true;
  const duration = graphics ? graphics.leaveForHome() - 130 : 720;
  exitTimer = setTimeout(() => {
    root.dataset.homeExit = "plate";
    exitTimer = setTimeout(goHome, 430);
  }, duration);
});
window.addEventListener("pageshow", event => {
  // A restored tab can own a WebGL scene created before the user changed modes.
  if (event.persisted && resolveAboutMode(location.search) !== mode) {
    location.reload();
    return;
  }
  if (event.persisted) refreshVisibleFriendDirectory();
  if (!event.persisted || !homeDestination) return;
  clearTimeout(exitTimer);
  homeDestination = undefined;
  delete root.dataset.homeExit;
  graphics?.restoreHero();
  displayPaper(Boolean(currentView));
  planar?.enter(currentView);
});
window.addEventListener("focus", refreshVisibleFriendDirectory);
document.addEventListener("visibilitychange", refreshVisibleFriendDirectory);
for (const link of document.querySelectorAll("[data-paper]")) {
  link.addEventListener("click", event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate("paper", link);
  });
}
back.addEventListener("click", event => {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (currentView === "portfolio" && portfolio.returnToGlobe()) return;
  navigate("");
});
window.addEventListener("hashchange", () => openView(detailFromHash()));
window.addEventListener("popstate", () => openView(detailFromHash()));

friendLinksTrigger.addEventListener("click", event => {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(currentView === "friend-links" ? "" : "friend-links", friendLinksTrigger);
});
friendLinksTrigger.addEventListener("pointerenter", () => {
  if (friendUniverse?.usesUniverse()) graphics?.warmFriendEntrance();
});
for (const shard of elements.shards) {
  shard.addEventListener("click", () => navigate(shard.dataset.section, shard));
}

// Printed text remains selectable while a click on it can still open its shard.
elements.panel.addEventListener("click", event => {
  if (event.defaultPrevented || event.target.closest("a") || !getSelection()?.isCollapsed) return;
  document.elementsFromPoint(event.clientX, event.clientY)
    .find(element => element.classList.contains("facet-shard"))?.click();
});
paper.addEventListener("focusin", event => {
  if (event.target.matches(".facet-strip:focus-visible")) stripFlights.get(event.target)?.finish();
});
motion.addEventListener("change", () => {
  if (motion.matches) {
    stopProjectGlide();
    friendUniverse?.cancelExit();
  }
  if (motion.matches) for (const animation of stripFlights.values()) animation.finish();
  if (motion.matches && languageFrame) changeLanguage(requestedLanguage);
  if (lite) return; // The planar controller settles its own pending navigation.
  if (motion.matches && homeDestination) goHome();
  else if (motion.matches) dropGraphics();
  else void enableGraphics();
});
window.addEventListener("pagehide", event => {
  stopProjectGlide();
  if (!event.persisted) {
    planar?.clear();
    dropGraphics();
  }
});
void enableGraphics();
