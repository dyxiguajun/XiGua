function projectLink(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

export function readProjects(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row, index) => {
    if (typeof row?.name !== "string" || !row.name.trim()) return [];
    const primary = projectLink(row.url);
    const primaryIsSource = primary && new URL(primary).hostname === "github.com";
    return [{
      id: index,
      name: row.name,
      ...(Number.isInteger(row.featured) && row.featured > 0 ? { featured: row.featured } : {}),
      description: row.description ?? "",
      group: row.group ?? "项目",
      tags: Array.isArray(row.tags) ? row.tags.filter((tag) => typeof tag === "string") : [],
      year: row.year ?? "",
      aliases: Array.isArray(row.aliases) ? row.aliases.filter((alias) => typeof alias === "string") : [],
      source: projectLink(row.source) || (primaryIsSource ? primary : ""),
      demo: projectLink(row.demo) || (primaryIsSource ? "" : primary),
    }];
  });
}

export function featuredProjects(projects, query = "") {
  if (query.trim()) return [];
  return projects.filter(({ featured }) => featured > 0)
    .sort((a, b) => a.featured - b.featured).slice(0, 3);
}

export function groupProjects(projects) {
  const groups = new Map([["自制项目", []], ["参与项目", []]]);
  for (const project of projects) {
    if (!groups.has(project.group)) groups.set(project.group, []);
    groups.get(project.group).push(project);
  }
  return Array.from(groups, ([name, items]) => ({ name, items })).filter(({ items }) => items.length);
}

const normalize = (value) => value.normalize("NFKC").toLowerCase();

export function searchProjects(projects, query) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return projects;
  return projects.filter((project) => {
    const haystack = normalize([
      project.name, project.description, project.group, project.year, ...project.tags, ...project.aliases,
    ].join(" "));
    return terms.every((term) => haystack.includes(term));
  });
}

export function projectTourItems(visible, project, filtered) {
  return filtered ? visible : visible.filter(({ group }) => group === project.group);
}
