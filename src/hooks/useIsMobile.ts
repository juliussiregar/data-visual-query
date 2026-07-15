"use client";

import { useEffect, useState } from "react";

/** Tailwind `lg` breakpoint — below this we treat the viewport as mobile/tablet. */
const MOBILE_MAX_WIDTH = 1024;

/**
 * Tracks whether the viewport is below the desktop breakpoint.
 * Used to gate desktop-only features (widget builder, SQL editor) and to
 * default the AI chat to fullscreen on small screens.
 */
export function useIsMobile(maxWidth: number = MOBILE_MAX_WIDTH): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${maxWidth - 1}px)`);
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [maxWidth]);

  return isMobile;
}
