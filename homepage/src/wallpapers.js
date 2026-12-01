const weights = { loli: 60, deepseek: 25, personified: 15 };

export const loliWallpaper = {
  pool: "loli",
  title: "LoliAPI 随机壁纸",
  source: "https://www.loliapi.com/docs/",
};

export function wallpaperPlan(catalog, layout, currentId, random = Math.random) {
  const remote = { ...loliWallpaper, url: `https://www.loliapi.com/acg/${layout}/` };
  const pools = new Map([[remote.pool, [remote]]]);
  for (const pool of ["deepseek", "personified"]) {
    const images = catalog.filter((image) => image.pool === pool && image.layouts.includes(layout) && image.id !== currentId);
    if (images.length) pools.set(pool, images);
  }

  const plan = [];
  while (pools.size) {
    let ticket = random() * [...pools.keys()].reduce((total, pool) => total + weights[pool], 0);
    for (const [pool, images] of pools) {
      ticket -= weights[pool];
      if (ticket >= 0) continue;
      plan.push(images[Math.floor(random() * images.length)]);
      pools.delete(pool);
      break;
    }
  }

  return [...plan, remote, remote];
}
