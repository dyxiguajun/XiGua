export const maximumSuggestions = 10;

// Match the 44px rows and 3px gaps in SearchPanel. Reserve space for the
// search field, panel padding, bottom clearance and optional shortcut panel.
export function suggestionLimit(availableHeight, hasOfficialSite) {
  const reservedHeight = hasOfficialSite ? 170 : 104;
  return Math.max(0, Math.min(maximumSuggestions, Math.floor((availableHeight - reservedHeight) / 47)));
}
