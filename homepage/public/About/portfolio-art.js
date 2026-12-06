const media = new URL("./media/portfolio/", import.meta.url);
const span = 3;
const wrap = (value, size) => ((value % size) + size) % size;

function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function loadPortfolioWorks(onImageReady) {
  const response = await fetch(new URL("works.json", media));
  if (!response.ok) throw new Error("The portfolio catalogue could not be loaded.");
  return (await response.json()).map(work => {
    const picture = new Image();
    picture.addEventListener("load", onImageReady, { once: true });
    picture.src = new URL(work.thumbnail, media).href;
    return {
      ...work, picture,
      image: new URL(work.image, media).href,
      back: work.back ? { ...work.back, image: new URL(work.back.image, media).href } : undefined,
    };
  });
}

export function makePortfolioLayout(works) {
  const groups = Map.groupBy(works, work => work.title.toLowerCase());
  const sets = shuffle(groups.values()).sort((a, b) => b.length - a.length);
  const cellsPerLane = Math.max(1, Math.ceil(works.length / span ** 2) + (sets[0]?.length ?? 1) - 1);
  const columns = Math.max(3, Math.ceil(Math.sqrt(cellsPerLane * 1.25))) * span;
  const rows = Math.max(3, Math.ceil(cellsPerLane / (columns / span))) * span;
  const slots = Array(columns * rows).fill(null);
  const lanes = Array.from({ length: span ** 2 }, () => []);
  slots.forEach((_, i) => lanes[(i % columns) % span + span * (Math.floor(i / columns) % span)].push(i));
  for (const group of sets) {
    const lane = shuffle(lanes).filter(pool => pool.length >= group.length).sort((a, b) => a.length - b.length)[0];
    for (const work of shuffle(group)) {
      const slot = Math.floor(Math.random() * lane.length);
      slots[lane.splice(slot, 1)[0]] = work;
    }
  }
  const at = (x, y) => slots[wrap(y, rows) * columns + wrap(x, columns)];
  for (let i = 0; i < slots.length; i++) {
    if (slots[i]) continue;
    const neighbors = new Set();
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const work = at(i % columns + dx, Math.floor(i / columns) + dy);
        if (work) neighbors.add(work.title.toLowerCase());
      }
    }
    slots[i] = shuffle(works).find(work => !neighbors.has(work.title.toLowerCase())) ?? null;
  }
  return { at, columns, rows };
}
