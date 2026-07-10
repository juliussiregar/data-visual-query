"use client";

import type { ReactNode } from "react";
import { Database, Sparkles, Trash2 } from "lucide-react";
import type { MasterColumnDef } from "@/lib/remake-types";
import { describeConcept } from "@/lib/master-bi-concepts";
import { groupColumnsByLayer, LAYER_META } from "@/lib/master-bi-layers";
import { cn } from "@/lib/utils";

interface MasterDataLayersPanelProps {
  columns: MasterColumnDef[];
  onDeleteConcept?: (columnKey: string) => void;
  onAddConcept?: () => void;
  className?: string;
}

export function MasterDataLayersPanel({
  columns,
  onDeleteConcept,
  onAddConcept,
  className,
}: MasterDataLayersPanelProps) {
  const { source, transform } = groupColumnsByLayer(columns);
  if (source.length === 0 && transform.length === 0) return null;

  return (
    <div className={cn("space-y-3", className)}>
      <LayerCard icon={Database} layer="source" count={source.length}>
        <div className="flex flex-wrap gap-1.5">
          {source.map((col) => (
            <span
              key={col.key}
              className={cn(
                "inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-medium",
                LAYER_META.source.badgeClass
              )}
            >
              {col.label}
            </span>
          ))}
        </div>
      </LayerCard>

      <LayerCard
        icon={Sparkles}
        layer="transform"
        count={transform.length}
        action={
          onAddConcept ? (
            <button
              type="button"
              onClick={onAddConcept}
              className="rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-700"
            >
              + Konsep
            </button>
          ) : null
        }
      >
        {transform.length === 0 ? (
          <p className="text-xs text-slate-500">
            Belum ada konsep transformasi. Semua konsep otomatis tersedia untuk overview.
          </p>
        ) : (
          <div className="space-y-2">
            {transform.map((col) => (
              <div
                key={col.key}
                className="flex items-start justify-between gap-2 rounded-lg border border-violet-100 bg-white px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">{col.label}</p>
                  <p className="mt-0.5 truncate text-xs text-violet-700">
                    {describeConcept(col, columns)}
                  </p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                    {col.type}
                  </p>
                </div>
                {onDeleteConcept ? (
                  <button
                    type="button"
                    title="Hapus konsep"
                    onClick={() => onDeleteConcept(col.key)}
                    className="shrink-0 rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </LayerCard>
    </div>
  );
}

function LayerCard({
  icon: Icon,
  layer,
  count,
  action,
  children,
}: {
  icon: typeof Database;
  layer: keyof typeof LAYER_META;
  count: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  const meta = LAYER_META[layer];

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Icon
              className={cn(
                "h-4 w-4",
                layer === "transform" ? "text-violet-600" : "text-indigo-600"
              )}
            />
            {meta.label}
          </h3>
          <p className="mt-1 text-xs text-slate-500">{meta.description}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            {count} kolom
          </span>
          {action}
        </div>
      </div>
      {children}
    </div>
  );
}
