import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createSharedComposable, useEventListener } from "@vueuse/core";
import { ABOUT_MODE_KEY, aboutModeQuery, readAboutMode, saveAboutMode } from "../../xigua/static/about-mode.js";

const COLLAPSING_BLOCKS = ".search-rail, .settings-toggle, [data-about-link], .description.cards, "
  + ".social > a, .function > .cards, .right > .module-card, .links .item";
const BLOCK_EXIT_MS = 490;
const AVATAR_FLIGHT_MS = 645;

export function stageAvatar(scrim, avatar) {
  const clone = document.createElement("span");
  clone.className = "about-avatar-bridge";
  clone.setAttribute("aria-hidden", "true");
  clone.append(avatar.cloneNode());
  scrim.parentElement.append(clone);
  function readPortraitPose() {
    const { innerWidth: width, innerHeight: height } = window;
    const box = avatar.getBoundingClientRect();
    const plateSize = clone.offsetWidth;
    const x = box.left + box.width / 2 - width / 2;
    const y = box.top + box.height / 2 - height / 2;
    return `translate(${x}px, ${y}px) scale(${box.width / plateSize})`;
  }
  return { avatar, clone, portraitPose: readPortraitPose(), readPortraitPose };
}

export function collapseHome(scrim, trigger) {
  const { innerWidth: width, innerHeight: height } = window;
  const origin = trigger.getBoundingClientRect();
  const blocks = [...scrim.parentElement.querySelectorAll(COLLAPSING_BLOCKS)].map(element => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    return { element, rect, x, distance: Math.hypot(x - origin.left - origin.width / 2, y - origin.top - origin.height / 2) };
  }).filter(({ rect }) => rect.width && rect.height && rect.bottom > 0 && rect.top < height)
    .sort((a, b) => a.distance - b.distance);

  const animations = blocks.map(({ element, rect, x }, index) => {
    const style = getComputedStyle(element);
    const drop = 145 + Math.min(220, (height - rect.top) * .22);
    if (element.closest(".right")) {
      // Keep the same offset for every glass card in the column so their surfaces never cross.
      const columnDrop = 145 + Math.min(220, height * .22);
      return element.animate([
        { translate: "0 0", opacity: style.opacity, easing: "cubic-bezier(.24,.7,.4,1)" },
        { translate: "0 -6px", opacity: style.opacity, offset: .17, easing: "cubic-bezier(.45,0,.9,.65)" },
        { translate: `0 ${columnDrop * .28}px`, opacity: Number(style.opacity) * .78, offset: .62, easing: "ease-in" },
        { translate: `0 ${columnDrop}px`, opacity: 0 },
      ], { duration: BLOCK_EXIT_MS, fill: "both" });
    }
    const base = style.transform === "none" ? "" : ` ${style.transform}`;
    const sideways = (x - width / 2) * .17 + (index % 2 ? 20 : -20);
    const tip = Math.sign(sideways) * (9 + index % 4 * 4);
    return element.animate([
      { transform: style.transform, opacity: style.opacity, easing: "cubic-bezier(.24,.7,.4,1)" },
      { transform: `perspective(840px) translateY(-6px) rotateX(4deg)${base}`, opacity: style.opacity, offset: .17, easing: "cubic-bezier(.45,0,.9,.65)" },
      { transform: `perspective(840px) translate(${sideways * .45}px,${drop * .28}px) rotateX(-20deg) rotate(${tip * .5}deg) scale(.93)${base}`, opacity: .78, offset: .62, easing: "ease-in" },
      { transform: `perspective(840px) translate(${sideways}px,${drop}px) rotateX(-48deg) rotate(${tip}deg) scale(.76)${base}`, opacity: 0 },
    ], { delay: Math.min(index * 17, 132), duration: BLOCK_EXIT_MS, fill: "both" });
  });
  animations.push(scrim.animate(
    [{ opacity: 0 }, { opacity: .94, offset: .76 }, { opacity: 1 }],
    { duration: AVATAR_FLIGHT_MS, easing: "ease-in-out", fill: "both" },
  ));
  let avatarClone;
  const avatar = trigger.querySelector(".logo-img");
  if (avatar) {
    const { clone, portraitPose } = stageAvatar(scrim, avatar);
    avatarClone = clone;
    animations.push(
      avatar.animate([{ opacity: 0 }, { opacity: 0 }], { duration: AVATAR_FLIGHT_MS, fill: "both" }),
      avatarClone.animate(
        [{ transform: portraitPose }, { transform: "none" }],
        { duration: AVATAR_FLIGHT_MS, easing: "cubic-bezier(.23,1,.32,1)", fill: "both" },
      ),
    );
    const glow = trigger.querySelector(".logo-portrait-glow");
    const opacity = glow ? Number(getComputedStyle(glow).opacity) : 0;
    if (opacity > 0) {
      const movingGlow = glow.cloneNode();
      clone.prepend(movingGlow);
      const originalOrbit = glow.getAnimations().find(animation => animation instanceof CSSAnimation);
      const movingOrbit = movingGlow.getAnimations().find(animation => animation instanceof CSSAnimation);
      if (originalOrbit && movingOrbit) {
        movingOrbit.currentTime = originalOrbit.currentTime;
        movingOrbit.play();
      }
      const timing = { duration: AVATAR_FLIGHT_MS, fill: "both" };
      animations.push(
        glow.animate([{ opacity: 0 }, { opacity: 0 }], timing),
        movingGlow.animate([
          { opacity }, { opacity, offset: .32 }, { opacity: 0, offset: .76 }, { opacity: 0 },
        ], timing),
      );
    }
  }
  return { animations, avatarClone };
}

// Move the foreground as a few flat layers, independently of the search rail's centering transform.
function slideHome(scrim, arriving) {
  const timing = {
    duration: arriving ? 220 : 160,
    direction: arriving ? "reverse" : "normal",
    easing: "ease-in",
    fill: arriving ? "backwards" : "both",
  };
  const foreground = scrim.parentElement.querySelectorAll(".search-rail, .settings-toggle, #main .all");
  const animations = Array.from(foreground, element => element.animate([
    { translate: "0 0", opacity: 1 },
    { translate: "0 -12px", opacity: 0 },
  ], timing));
  animations.push(scrim.animate([{ opacity: 0 }, { opacity: 1 }], timing));
  return animations;
}

// The switch, native links and handoff share one preference, even if storage is blocked.
export const useAboutMode = createSharedComposable(() => {
  const mode = ref();
  const aboutOverride = ref("");
  const aboutHref = computed(() => "./About/" + aboutOverride.value);
  const aboutLite = computed({
    get: () => mode.value === "lite",
    set(enabled) {
      mode.value = enabled ? "lite" : "standard";
      aboutOverride.value = saveAboutMode(mode.value) ? "" : aboutModeQuery();
    },
  });

  function syncAboutMode() {
    mode.value = readAboutMode();
    aboutOverride.value = aboutModeQuery();
  }
  syncAboutMode();
  useEventListener(window, "pageshow", (event) => {
    if (event.persisted) syncAboutMode();
  });
  useEventListener(window, "storage", (event) => {
    if (event.key === ABOUT_MODE_KEY || event.key === null) syncAboutMode();
  });
  return { aboutLite, aboutHref, aboutOverride };
});

export function useAboutTransition(reducedMotion, clearCardFeedback) {
  const { aboutLite } = useAboutMode();
  const skipBridge = computed(() => reducedMotion.value || aboutLite.value);
  const aboutScrim = ref(null);
  const leavingForAbout = ref(false);
  const fromFacetLite = location.hash === "#from-facet-lite";
  const fromFacet = fromFacetLite || location.hash === "#from-facet";
  const facetReturn = ref(fromFacet && !fromFacetLite && !skipBridge.value ? "waiting" : "");
  let liteArrival = [];
  let aboutAnimations = [];
  let exitRecovery;
  let aboutAvatarClone;
  let returningAvatar;

  function finishFacetReturn() {
    facetReturn.value = "";
    for (const animation of liteArrival) animation.cancel();
    liteArrival = [];
    returningAvatar?.avatar.classList.remove("facet-avatar-handoff");
    returningAvatar?.clone.remove();
    returningAvatar = undefined;
    delete document.documentElement.dataset.facetReturn;
  }

  onMounted(() => {
    if (!fromFacet) return;
    const root = document.documentElement;
    if (facetReturn.value) {
      root.dataset.facetReturn = facetReturn.value;
      const avatar = aboutScrim.value.parentElement.querySelector(".logo-img");
      if (avatar) returningAvatar = stageAvatar(aboutScrim.value, avatar);
    } else {
      delete root.dataset.facetReturn;
    }
    history.replaceState(history.state, "", location.pathname + location.search);
    // The return URL, not storage, identifies a one-visit lite handoff. Never boot the avatar bridge.
    if (fromFacetLite && !reducedMotion.value && aboutScrim.value?.animate) {
      facetReturn.value = "lite";
      liteArrival = slideHome(aboutScrim.value, true);
      void Promise.all(liteArrival.map(animation => animation.finished)).then(finishFacetReturn, finishFacetReturn);
      return;
    }
    if (!facetReturn.value) return;

    async function revealHome() {
      if (facetReturn.value !== "waiting") return;
      root.dataset.facetReturn = facetReturn.value = "arriving";
      const handoff = returningAvatar;
      const modulesReady = new Promise(resolve => setTimeout(resolve, 900));
      if (handoff) {
        const { avatar, clone, readPortraitPose } = handoff;
        const destination = readPortraitPose();
        const arrival = clone.animate(
          [{ transform: "none" }, { transform: destination }],
          { delay: 170, duration: 540, easing: "cubic-bezier(.23,1,.32,1)", fill: "both" },
        );
        await arrival.finished.catch(() => {});
        if (returningAvatar !== handoff) return;
        const landed = readPortraitPose();
        if (landed !== destination) {
          const correction = clone.animate(
            [{ transform: destination }, { transform: landed }],
            { duration: 110, easing: "ease-out", fill: "both" },
          );
          await correction.finished.catch(() => {});
        }
        if (returningAvatar !== handoff) return;
        avatar.classList.add("facet-avatar-handoff");
        await clone.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "both" }).finished.catch(() => {});
      }
      await modulesReady;
      if (facetReturn.value === "arriving") finishFacetReturn();
    }

    const photo = aboutScrim.value.parentElement.querySelector(".cover img:last-of-type");
    const resources = [
      returningAvatar?.avatar.decode(),
      photo?.decode(),
      document.fonts.ready,
    ].filter(Boolean);
    Promise.allSettled(resources).then(() => {
      setTimeout(revealHome, 150);
    });
  });

  async function openAbout(event) {
    const link = event.target.closest("[data-about-link]");
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey || link.hash || reducedMotion.value || !aboutScrim.value?.animate) return;
    event.preventDefault();
    if (leavingForAbout.value) return;
    clearCardFeedback();
    const lite = aboutLite.value;
    const transition = lite ? { animations: slideHome(aboutScrim.value, false) } : collapseHome(aboutScrim.value, link);
    aboutAnimations = transition.animations;
    aboutAvatarClone = transition.avatarClone;
    leavingForAbout.value = true;
    try {
      await Promise.all(aboutAnimations.map(animation => animation.finished));
      if (aboutAnimations !== transition.animations) return;
      const destination = new URL(link.href);
      if (!lite && !skipBridge.value) destination.hash = "from-home";
      window.location.assign(destination.href);
      // A stopped navigation can leave the document active without another pageshow.
      if (lite) exitRecovery = setTimeout(resetAboutExit, 2500);
    } catch {
      if (aboutAnimations === transition.animations) resetAboutExit();
    }
  }

  function resetAboutExit() {
    clearTimeout(exitRecovery);
    for (const animation of aboutAnimations) animation.cancel();
    aboutAnimations = [];
    aboutAvatarClone?.remove();
    aboutAvatarClone = undefined;
    leavingForAbout.value = false;
  }

  function resetHandoff() {
    resetAboutExit();
    if (facetReturn.value) finishFacetReturn();
  }

  watch([reducedMotion, aboutLite], ([reduced, lite]) => {
    if (!reduced && !lite) return;
    if (facetReturn.value && (reduced || !fromFacetLite)) finishFacetReturn();
    for (const animation of aboutAnimations) animation.finish();
  });
  useEventListener(window, "keydown", event => {
    if (event.key === "Escape" && leavingForAbout.value) resetAboutExit();
  });
  useEventListener(window, "pagehide", resetHandoff);
  useEventListener(window, "pageshow", event => {
    if (event.persisted) resetHandoff();
  });
  onBeforeUnmount(resetHandoff);

  return { aboutScrim, leavingForAbout, fromFacet, facetReturn, openAbout };
}
