const KEY = "sheetvision-sidebar-hidden";

export function loadSidebarHidden(defaultOnDashboard = false): boolean {
  if (typeof window === "undefined") return defaultOnDashboard;
  const raw = localStorage.getItem(KEY);
  if (raw === null) return defaultOnDashboard;
  return raw === "1";
}

export function saveSidebarHidden(hidden: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, hidden ? "1" : "0");
}
