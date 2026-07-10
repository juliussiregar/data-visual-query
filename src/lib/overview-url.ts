const OVERVIEW_PARAM = "overview";

function isBrowser() {
  return typeof window !== "undefined";
}

export function getOverviewFromUrl(): string | null {
  if (!isBrowser()) return null;
  return new URLSearchParams(window.location.search).get(OVERVIEW_PARAM);
}

export function syncOverviewToUrl(overviewId: string | null) {
  if (!isBrowser()) return;
  const params = new URLSearchParams(window.location.search);
  if (overviewId) params.set(OVERVIEW_PARAM, overviewId);
  else params.delete(OVERVIEW_PARAM);
  const qs = params.toString();
  const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, "", next);
}
