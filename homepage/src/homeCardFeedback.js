import { watch } from "vue";
import { useEventListener } from "@vueuse/core";

export function useHomeCardFeedback(reducedMotion) {
  const flatCardPose = [0, 0, 0];
  const cardMotion = new Map();
  let pressedCard;

  function eventCard(event) {
    if (reducedMotion.value || !(event.target instanceof Element)) return null;
    const card = event.target.closest(".cards, .project-card");
    return card && event.currentTarget.contains(card) ? card : null;
  }

  function cardTransform([pitch, yaw, depth]) {
    return `perspective(850px) translateZ(${depth}px) rotateX(${pitch}deg) rotateY(${yaw}deg)`;
  }

  function animateCard(card, destination, held) {
    const previous = cardMotion.get(card);
    const progress = previous?.animation.effect.getComputedTiming().progress ?? 0;
    const start = previous
      ? previous.start.map((value, index) => value + (previous.destination[index] - value) * progress)
      : flatCardPose;
    previous?.animation.cancel();
    const animation = card.animate(
      [{ transform: cardTransform(start) }, { transform: cardTransform(destination) }],
      {
        composite: "add",
        duration: held ? 105 : 320,
        easing: held ? "cubic-bezier(0.2, 0.65, 0.38, 1)" : "cubic-bezier(0.2, 0.8, 0.35, 1.18)",
        fill: held ? "both" : "none",
      },
    );
    cardMotion.set(card, { animation, start, destination });
    if (!held) {
      const forget = () => { if (cardMotion.get(card)?.animation === animation) cardMotion.delete(card); };
      void animation.finished.then(forget, forget);
    }
  }

  function pressCard(event) {
    if (!event.isPrimary || event.button !== 0 || pressedCard) return;
    const card = eventCard(event);
    if (!card) return;
    const bounds = card.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1));
    const y = Math.max(-1, Math.min(1, (event.clientY - bounds.top) / bounds.height * 2 - 1));
    pressedCard = { card, pointer: event.pointerId };
    animateCard(card, [0.45 - y * 2.7, 0.2 + x * 3, -7], true);
  }

  function releaseCard(event) {
    if (!pressedCard || (event.type !== "blur" && event.pointerId !== pressedCard.pointer)) return;
    const { card } = pressedCard;
    pressedCard = undefined;
    animateCard(card, flatCardPose, false);
  }

  function clearCardMotion() {
    pressedCard = undefined;
    for (const { animation } of cardMotion.values()) animation.cancel();
    cardMotion.clear();
  }

  useEventListener(window, ["pointerup", "pointercancel"], releaseCard, { capture: true, passive: true });
  useEventListener(window, "blur", releaseCard);
  watch(reducedMotion, (reduced) => { if (reduced) clearCardMotion(); });

  function rippleCard(event) {
    const card = eventCard(event);
    if (!card) return;

    const bounds = card.getBoundingClientRect();
    const width = card.clientWidth;
    const height = card.clientHeight;
    if (!bounds.width || !bounds.height) return;
    const x = event.detail ? Math.min(width, Math.max(0, (event.clientX - bounds.left) * width / bounds.width)) : width / 2;
    const y = event.detail ? Math.min(height, Math.max(0, (event.clientY - bounds.top) * height / bounds.height)) : height / 2;
    const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));

    const previous = card.querySelector(":scope > .home-card-ripple");
    previous?.firstElementChild?.getAnimations().forEach(animation => animation.cancel());
    const layer = document.createElement("span");
    layer.className = "home-card-ripple";
    layer.setAttribute("aria-hidden", "true");
    const wave = document.createElement("span");
    wave.style.left = `${x - radius}px`;
    wave.style.top = `${y - radius}px`;
    wave.style.width = wave.style.height = `${radius * 2}px`;
    layer.append(wave);
    card.append(layer);

    const animation = wave.animate([
      { scale: 0.015, opacity: 0.85 },
      { scale: 1, opacity: 0 },
    ], { duration: 560, easing: "cubic-bezier(0.18, 0.55, 0.33, 1)" });
    const remove = () => layer.remove();
    void animation.finished.then(remove, remove);
  }

  return { pressCard, rippleCard, clearCardMotion };
}
