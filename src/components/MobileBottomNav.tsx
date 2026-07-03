"use client";

import type { ViewId } from "@/lib/types";
import type { UserRole } from "@/lib/auth";
import { flatNavItemsForRole, MOBILE_PRIMARY_VIEWS } from "@/lib/nav-config";
import { cn } from "@/lib/utils";

interface MobileBottomNavProps {
  active: ViewId;
  onChange: (view: ViewId) => void;
  hasData: boolean;
  role?: UserRole;
}

/**
 * Fixed bottom tab bar for the primary consumption views on mobile/tablet.
 * Hidden on desktop (`lg:`), where the sidebar takes over.
 */
export function MobileBottomNav({ active, onChange, hasData, role }: MobileBottomNavProps) {
  const items = flatNavItemsForRole(role).filter((item) =>
    MOBILE_PRIMARY_VIEWS.includes(item.id)
  );

  return (
    <nav className="layer-header fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 pb-safe backdrop-blur-md lg:hidden">
      <ul className="flex items-stretch justify-around">
        {items.map((item) => {
          const locked = Boolean(item.requiresData && !hasData);
          const isActive = active === item.id;
          return (
            <li key={item.id} className="flex-1">
              <button
                type="button"
                onClick={() => onChange(locked ? "overview" : item.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "touch-target flex w-full flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10px] font-medium transition-colors",
                  isActive
                    ? "text-indigo-600"
                    : locked
                      ? "text-slate-300"
                      : "text-slate-500 hover:text-slate-700"
                )}
              >
                <item.icon className={cn("h-5 w-5", isActive && "text-indigo-600")} />
                {item.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
