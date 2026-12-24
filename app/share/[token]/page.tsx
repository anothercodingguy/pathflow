import React from "react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatRunToPathData } from "@/lib/data";
import { runDetections } from "@/lib/detections";
import { withDemoContent } from "@/lib/demoRuns";
import { ShieldCheck, Clock, Zap, DollarSign, Activity, AlertTriangle, ExternalLink, Bot, CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";

interface PublicSharePageProps {
  params: Promise<{ token: string }>;
}

export default async function PublicSharePage({ params }: PublicSharePageProps) {
  const { token } = await params;

  const storedRun = await prisma.run.findUnique({
    where: { shareToken: token },
    include: {
      agent: true,
      spans: { orderBy: { createdAt: "asc" } },
      detections: true,
      evaluation: true,
    },
  });

  if (!storedRun) {
    notFound();
  }

  const run = withDemoContent(storedRun);

  const pathData = formatRunToPathData(run);
  const detections = runDetections(pathData);

  return (
    <div className="min-h-[calc(100dvh-2.75rem)] bg-canvas text-ink p-3 sm:p-6 font-sans text-xs space-y-4 sm:space-y-6">
      
      {/* Top Banner */}
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 bg-surface border border-line rounded-xl px-4 py-3 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center font-bold text-accent-ink">
            PF
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-ink text-sm">PathFlow Shared Trace</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-ok font-mono text-2xs border border-emerald-500/20">
                PUBLIC VIEW
              </span>
            </div>
            <p className="text-ink-2 text-2xs">Read-only execution audit snapshot</p>
          </div>
        </div>

        <Link
          href="/"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent-strong hover:bg-accent text-white font-semibold transition-colors"
        >
          <span>Open in PathFlow</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Main Trace Content */}
      <div className="max-w-6xl mx-auto space-y-4">
        
        {/* Trace Overview Card */}
        <div className="bg-surface border border-line rounded-xl p-5 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 break-words text-lg font-semibold text-ink tracking-tight">{run.title}</h1>
                {run.status === "completed" ? (
                  <span className="flex items-center gap-1 text-2xs text-ok font-mono bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" /> COMPLETED
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-2xs text-bad font-mono bg-red-500/10 px-2 py-0.5 rounded border border-red-500/20">
                    <XCircle className="w-3 h-3" /> FAILED
                  </span>
                )}
              </div>
              <p className="text-ink-2 text-xs">{run.description || "Production agent execution trace"}</p>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono bg-inset border border-line px-3 sm:px-4 py-2 rounded-lg">
              <div className="text-center">
                <div className="text-ink-3 text-2xs">WALL CLOCK</div>
                <div className="text-ink font-bold font-sans">{(run.wallClockMs / 1000).toFixed(2)}s</div>
              </div>
              <div className="w-[1px] h-6 bg-tint/10" />
              <div className="text-center">
                <div className="text-ink-3 text-2xs">TOKENS</div>
                <div className="text-ink font-bold font-sans">{run.totalTokens.toLocaleString()}</div>
              </div>
              <div className="w-[1px] h-6 bg-tint/10" />
              <div className="text-center">
                <div className="text-ink-3 text-2xs">COST</div>
                <div className="text-ok font-bold font-sans">${run.totalCostUsd.toFixed(4)}</div>
              </div>
            </div>
          </div>

          {/* Detections / Anomalies */}
          {detections.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-line">
              <div className="text-2xs font-semibold text-warn uppercase tracking-wider flex items-center gap-1.5 font-mono">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Detected Anomalies ({detections.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {detections.map((d, i) => (
                  <div key={i} className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-lg space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-warn font-mono text-xs">{d.title}</span>
                      <span className="text-2xs text-warn bg-amber-500/10 px-1.5 py-0.2 rounded">{d.severity}</span>
                    </div>
                    <p className="text-ink-2 text-2xs">{d.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Spans Waterfall */}
          <div className="space-y-2 pt-2 border-t border-line">
            <div className="text-2xs font-semibold text-ink-2 uppercase tracking-wider font-mono">
              Execution Spans ({run.spans.length})
            </div>
            <div className="space-y-1.5 font-mono text-xs">
              {run.spans.map((s, idx) => (
                <div key={s.id} className="p-3 bg-inset border border-line rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-ink-3 text-2xs">#{idx + 1}</span>
                    <div>
                      <div className="font-semibold text-ink">{s.name}</div>
                      <div className="text-2xs text-ink-3">{s.type} • {s.model || run.modelFamily}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-ink-2">
                    <span>{s.latencyMs}ms</span>
                    <span>{s.tokens} tok</span>
                    <span className="text-ink-2 font-semibold">${s.cost.toFixed(4)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

      </div>

    </div>
  );
}
