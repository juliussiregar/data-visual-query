import type { ViewId } from "./types";
import type { UserRole } from "./auth";
import type { LucideIcon } from "lucide-react";
import {
  Table2,
  BarChart3,
  Database,
  ClipboardList,
} from "lucide-react";

export interface NavItem {
  id: ViewId;
  label: string;
  icon: LucideIcon;
  desc: string;
  requiresData?: boolean;
  adminOnly?: boolean;
}

export interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

/** Primary navigation — remake structure */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    items: [
      {
        id: "master_data",
        label: "Master Data",
        icon: Table2,
        desc: "Tabel master & join",
      },
      {
        id: "example_charts",
        label: "Example Chart",
        icon: BarChart3,
        desc: "Galeri preset chart",
      },
    ],
  },
  {
    id: "setup",
    label: "Settings",
    items: [
      {
        id: "sources",
        label: "Sources",
        icon: Database,
        desc: "Koneksi & sumber data",
      },
      {
        id: "audit",
        label: "Audit Log",
        icon: ClipboardList,
        desc: "Riwayat aktivitas",
        adminOnly: true,
      },
    ],
  },
];

/** Legacy views — hidden from nav, URL compatibility only */
export const LEGACY_NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    icon: Table2,
    desc: "Legacy",
    requiresData: true,
  },
  {
    id: "dashboard",
    label: "Dashboard",
    icon: Table2,
    desc: "Legacy",
    requiresData: true,
  },
  {
    id: "charts",
    label: "Charts",
    icon: BarChart3,
    desc: "Legacy",
    requiresData: true,
  },
  {
    id: "data",
    label: "Data",
    icon: Table2,
    desc: "Legacy",
    requiresData: true,
  },
  {
    id: "query",
    label: "Explore",
    icon: BarChart3,
    desc: "Legacy",
    requiresData: true,
  },
];

export const DATA_VIEW_IDS = new Set<ViewId>(
  NAV_SECTIONS.flatMap((s) => s.items)
    .concat(LEGACY_NAV_ITEMS)
    .filter((i) => i.requiresData)
    .map((i) => i.id)
);

export function navItemsForRole(_role?: UserRole): NavSection[] {
  return NAV_SECTIONS;
}

export function flatNavItemsForRole(role?: UserRole): NavItem[] {
  return navItemsForRole(role).flatMap((s) => s.items);
}

export const MOBILE_PRIMARY_VIEWS: ViewId[] = ["master_data", "example_charts"];

/** Map legacy view IDs to remake primary views */
export function normalizeViewId(view: ViewId): ViewId {
  if (view === "overview") return "dashboard";
  return view;
}
