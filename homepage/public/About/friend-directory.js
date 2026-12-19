const seedAvatar = "https://home.dyxiguajun.dpdns.org/About/media/friend-07210700.webp";
const seedAvatarSource = "https://q1.qlogo.cn/g?b=qq&nk=1470458485&s=640";

function text(className, value) {
  const node = document.createElement("span");
  node.className = className;
  node.textContent = value;
  node.setAttribute("data-print", "");
  return node;
}

function avatarFor(value) {
  const avatar = document.createElement("span");
  avatar.className = "friend-link-avatar";
  const image = document.createElement("img");
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.decoding = "async";
  // The bundled copy can share the glass card's WebGL depth buffer.
  if (value === seedAvatar || value === seedAvatarSource) {
    image.className = avatar.className;
    image.dataset.localFriendAvatar = "";
    image.width = image.height = 34;
    image.src = "./media/friend-07210700.webp";
    return image;
  }
  if (!URL.canParse(value)) return avatar;
  const source = new URL(value);
  if (source.protocol !== "https:" || source.username || source.password) return avatar;
  avatar.dataset.remoteFriendAvatar = "";
  image.src = source.href;
  avatar.append(image);
  return avatar;
}

function rowFor(item) {
  const url = new URL(item.url);
  if (!["https:", "http:"].includes(url.protocol)) throw new TypeError("Invalid friend link.");
  const li = document.createElement("li");
  li.dataset.friendId = item.id;
  const row = document.createElement("a");
  row.className = "facet-strip friend-link-row";
  row.href = url.href;
  row.target = "_blank";
  row.rel = "noopener noreferrer";
  row.dataset.description = item.description;
  const copy = document.createElement("span");
  copy.className = "friend-link-copy";
  copy.append(text("friend-link-name", item.name), text("friend-link-domain", url.hostname),
    text("friend-link-description", item.description));
  if (item.tags?.length) {
    const tags = document.createElement("span");
    tags.className = "friend-link-tags";
    for (const label of item.tags) {
      const tag = text("friend-link-tag", label);
      tag.setAttribute("data-print-box", "");
      tags.append(tag);
    }
    copy.append(tags);
  }
  const arrow = text("friend-link-arrow", "→");
  arrow.setAttribute("aria-hidden", "true");
  row.append(avatarFor(item.avatarUrl), copy, arrow);
  li.append(row);
  return li;
}

export function createFriendDirectoryLoader(panel) {
  const list = panel.querySelector(".facet-friend-links");
  const empty = panel.querySelector("[data-friend-empty]");
  let snapshot;
  panel.addEventListener("error", event => {
    if (event.target.matches?.("[data-remote-friend-avatar] img")) event.target.remove();
  }, true);

  return async function loadFriendDirectory() {
    try {
      const response = await fetch(new URL("../api/friends", location.href), {
        cache: "no-store", signal: AbortSignal.timeout(1500),
      });
      if (!response.ok) return false;
      const { items } = await response.json();
      const next = JSON.stringify(items);
      if (next === snapshot) return false;
      const rows = items.map(rowFor);
      list.replaceChildren(...rows);
      empty.hidden = items.length > 0;
      snapshot = next;
      return true;
    } catch {
      // Keep the last rendered directory when the service is unavailable.
      return false;
    }
  };
}

export async function loadFriendAvatar(id, signal) {
  const url = new URL(`../api/friends/avatar/${encodeURIComponent(id)}`, location.href);
  const deadline = performance.now() + 40_000;
  while (!signal.aborted && performance.now() < deadline) {
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) });
    if (response.status === 200 && response.headers.get("content-type") === "image/png") {
      return createImageBitmap(await response.blob());
    }
    if (response.status !== 202) return;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
}
