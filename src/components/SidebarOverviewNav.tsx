"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LayoutGrid, Plus } from "lucide-react";
import type { ProjectOverview } from "@/lib/remake-types";
import { cn } from "@/lib/utils";

interface SidebarOverviewNavProps {
  overviews: ProjectOverview[];
  activeId: string | null;
  isActive: boolean;
  canEdit: boolean;
  onSelect: (overview: ProjectOverview) => void;
  onShowGallery: () => void;
  onOpenCreateDialog: () => void;
}

export function SidebarOverviewNav({
  overviews,
  activeId,
  isActive,
  canEdit,
  onSelect,
  onShowGallery,
  onOpenCreateDialog,
}: SidebarOverviewNavProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const activeOverview = overviews.find((o) => o.id === activeId);
  const onGallery = !activeId;

  const subtitle = activeOverview
    ? activeOverview.name
    : overviews.length > 0
      ? `${overviews.length} overview · Galeri`
      : "Belum ada overview";

  const handleToggle = () => {
    const next = !open;
    if (next && !isActive) {
      onShowGallery();
    }
    setOpen(next);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef}>
      <div
        className={cn(
          "group relative flex w-full items-stretch rounded-lg transition-all duration-200",
          isActive
            ? "bg-indigo-50 text-indigo-700 shadow-sm shadow-indigo-100/60"
            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
          open && "ring-1 ring-indigo-200/80"
        )}
      >
        {isActive && (
          <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-indigo-600" />
        )}

        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={open}
          aria-label={open ? "Tutup daftar overview" : "Buka daftar overview"}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left"
        >
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
              isActive
                ? "bg-indigo-100 text-indigo-600"
                : "bg-slate-100 text-slate-400 group-hover:bg-slate-200/70 group-hover:text-slate-600"
            )}
          >
            <LayoutGrid className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium leading-none">Overview</p>
            <p
              className={cn(
                "mt-1 truncate text-[10px]",
                activeOverview ? "font-medium text-indigo-600/80" : "text-slate-400"
              )}
              title={subtitle}
            >
              {subtitle}
            </p>
          </div>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200",
              open && "rotate-180",
              isActive && "text-indigo-500"
            )}
          />
        </button>

        {canEdit && (
          <div className="flex shrink-0 items-center pr-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCreateDialog();
              }}
              className={cn(
                "rounded-md p-1.5 transition-colors",
                isActive
                  ? "text-indigo-500 hover:bg-indigo-100/80 hover:text-indigo-700"
                  : "text-slate-400 hover:bg-white hover:text-indigo-600"
              )}
              title="Tambah overview"
              aria-label="Tambah overview"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out",
          open ? "mt-1.5 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          <div className="rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-sm backdrop-blur-sm">
            {overviews.length === 0 ? (
              <div className="px-3 py-4 text-center">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Belum ada overview di project ini.
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenCreateDialog();
                      setOpen(false);
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100"
                  >
                    <Plus className="h-3 w-3" />
                    Buat overview pertama
                  </button>
                )}
              </div>
            ) : (
              <ul className="max-h-48 space-y-0.5 overflow-y-auto py-0.5">
                {onGallery && (
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        onShowGallery();
                        setOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50"
                    >
                      <LayoutGrid className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      Semua overview
                    </button>
                  </li>
                )}
                {onGallery && overviews.length > 0 && (
                  <li aria-hidden className="mx-2 my-0.5 border-t border-slate-100" />
                )}
                {overviews.map((ov) => {
                  const selected = ov.id === activeId;
                  return (
                    <li key={ov.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(ov);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                          selected
                            ? "bg-indigo-50 font-semibold text-indigo-900"
                            : "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 shrink-0 rounded-full transition-colors",
                            selected ? "bg-indigo-500" : "bg-slate-300"
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">{ov.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {canEdit && overviews.length > 0 && (
              <div className="mt-0.5 border-t border-slate-100 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenCreateDialog();
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah overview
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
