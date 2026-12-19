import sites from "./assets/officialSites.json" with { type: "json" };

const aliases = new Map();
const hosts = new Map();
const bangs = new Map();

const normalize = value => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const normalizeHost = value => value.replace(/^www\./, "");

for (const site of sites) {
  hosts.set(normalizeHost(site.host), site);
  aliases.set(normalize(site.name), site);
  for (const bang of site.bangs ?? []) bangs.set(bang, site);
}
// The homepage's explicit aliases take precedence over site display names.
for (const site of sites) {
  for (const alias of site.aliases) aliases.set(normalize(alias), site);
}

export function findOfficialSite(query) {
  const text = normalize(query);
  const site = text.startsWith("!")
    ? bangs.get(text.slice(1))
    : aliases.get(text) ?? hosts.get(normalizeHost(text.replace(/^https:\/\//, "").replace(/\/$/, "")));
  if (site) return { ...site, url: `https://${site.host}/` };
}
