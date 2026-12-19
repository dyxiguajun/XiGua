// Preserve old prototype bookmarks without shipping a second copy of the dashboard.
const dashboard = new URL("../", location.href);
dashboard.search = location.search;
dashboard.hash = location.hash;
location.replace(dashboard);
