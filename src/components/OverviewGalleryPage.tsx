"use client";

import { Plus, LayoutDashboard, Filter, Boxes, ArrowRight, Sparkles } from "lucide-react";
import type { ProjectOverview } from "@/lib/remake-types";
import type { SheetData } from "@/lib/types";
import { getVisibleWidgets } from "@/lib/layout";
import { buildStatFromWidget } from "@/lib/widget-data";
import { LayoutSilhouettePreview } from "./WidgetSilhouette";
import { cn } from "@/lib/utils";

interface OverviewGalleryPageProps {
  overviews: ProjectOverview[];
  projectName?: string;
  data?: SheetData | null;
  canEdit: boolean;
  onOpen: (overview: ProjectOverview) => void;
  onCreate: () => void;
}

function formatUpdatedAt(iso: string | undefined) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return null;
  }
}

function OverviewCardPreview({
  overview,
  data,
}: {
  overview: ProjectOverview;
  data?: SheetData | null;
}) {
  const widgets = overview.layout ? getVisibleWidgets(overview.layout) : [];
  const previewWidgets = widgets.slice(0, 6);

  if (previewWidgets.length === 0) {
    return (
      <div className="flex h-40 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200/90 bg-gradient-to-b from-slate-50 to-white">
        <div className="mb-2 grid w-24 grid-cols-2 gap-1.5 opacity-40">
          <div className="h-6 rounded-md bg-slate-200" />
          <div className="h-6 rounded-md bg-slate-200" />
          <div className="col-span-2 h-8 rounded-md bg-slate-200" />
        </div>
        <p className="text-[11px] text-slate-400">Belum ada widget</p>
      </div>
    );
  }

  const firstStat =
    data && previewWidgets[0]?.visualShape === "stat"
      ? buildStatFromWidget(data, previewWidgets[0])
      : null;

  return (
    <div className="relative h-40 overflow-hidden rounded-xl border border-slate-100 bg-gradient-to-br from-slate-50 via-white to-indigo-50/30">
      {firstStat ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4">
          <p className="text-2xl font-bold tabular-nums text-slate-900">{firstStat.value}</p>
          <p className="mt-1 line-clamp-2 text-center text-[11px] text-slate-500">
            {firstStat.label}
          </p>
          {previewWidgets.length > 1 && (
            <p className="mt-2 text-[10px] text-indigo-500">
              +{previewWidgets.length - 1} widget lainnya
            </p>
          )}
        </div>
      ) : (
        <div className="absolute inset-0 p-2">
          <div className="h-full origin-top-left scale-[0.72]">
            <LayoutSilhouettePreview
              widgets={previewWidgets}
              className="h-full !border-0 !bg-transparent !p-0"
            />
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white/90 to-transparent" />
    </div>
  );
}

export function OverviewGalleryPage({
  overviews,
  projectName,
  data,
  canEdit,
  onOpen,
  onCreate,
}: OverviewGalleryPageProps) {
  const isEmpty = overviews.length === 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-medium text-indigo-700">
            <LayoutDashboard className="h-3.5 w-3.5" />
            {projectName ? projectName : "Project"}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Overview</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            {isEmpty
              ? "Mulai dengan membuat overview pertama untuk project ini."
              : "Pilih overview untuk membuka dashboard. Setiap kartu menampilkan preview layout."}
          </p>
        </div>
        {canEdit && !isEmpty && (
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 hover:shadow-md hover:shadow-indigo-200/50"
          >
            <Plus className="h-4 w-4" />
            Overview baru
          </button>
        )}
      </header>

      {isEmpty ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Sparkles className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Belum ada overview</h2>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            Overview adalah dashboard terpisah dalam satu project — misalnya untuk tim sales,
            operasional, atau laporan bulanan.
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={onCreate}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Buat overview pertama
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {overviews.map((overview) => {
            const widgetCount = overview.layout
              ? getVisibleWidgets(overview.layout).length
              : 0;
            const filterCount = Object.values(overview.filters ?? {}).filter((v) =>
              v.trim()
            ).length;
            const updated = formatUpdatedAt(overview.updatedAt);

            return (
              <button
                key={overview.id}
                type="button"
                onClick={() => onOpen(overview)}
                className={cn(
                  "group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-left shadow-sm transition-all duration-200",
                  "hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg hover:shadow-indigo-100/40"
                )}
              >
                <div className="p-3 pb-0">
                  <OverviewCardPreview overview={overview} data={data} />
                </div>
                <div className="flex flex-1 flex-col p-4 pt-3">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-1 text-base font-semibold text-slate-900 transition-colors group-hover:text-indigo-700">
                      {overview.name}
                    </h2>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-indigo-500" />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
                      <Boxes className="h-3 w-3" />
                      {widgetCount} widget
                    </span>
                    {filterCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-700">
                        <Filter className="h-3 w-3" />
                        {filterCount} filter
                      </span>
                    )}
                  </div>
                  {updated && (
                    <p className="mt-auto pt-3 text-[10px] text-slate-400">Diperbarui {updated}</p>
                  )}
                </div>
              </button>
            );
          })}

          {canEdit && (
            <button
              type="button"
              onClick={onCreate}
              className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/50 text-slate-500 transition-all duration-200 hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-dashed border-current bg-white/80 transition-transform group-hover:scale-105">
                <Plus className="h-6 w-6" />
              </div>
              <span className="text-sm font-medium">Overview baru</span>
              <span className="mt-1 text-[11px] text-slate-400">Kosong, siap diisi widget</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
