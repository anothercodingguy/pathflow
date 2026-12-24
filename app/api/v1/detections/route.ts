import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateAuthToken, getCurrentUser } from '@/lib/auth';
import { formatRunToPathData } from '@/lib/data';
import { runDetections } from '@/lib/detections';
import { getDemoRun, getDemoRuns } from '@/lib/demoRuns';

export async function GET(request: Request) {
  try {
    const user = (await validateAuthToken(request)) || (await getCurrentUser());

    const { searchParams } = new URL(request.url);
    const runId = searchParams.get('runId') || '';
    const type = searchParams.get('type') || '';
    const severity = searchParams.get('severity') || '';

    // If runId is provided, run detections on-demand for that trace
    if (runId) {
      let run: any = getDemoRun(runId);
      if (!run && user) {
        run = await prisma.run.findFirst({
          where: { id: runId, userId: user.id },
          include: { agent: true, spans: { orderBy: { createdAt: 'asc' } } }
        });
      }

      if (!run) {
        return NextResponse.json({ success: false, error: 'Run not found' }, { status: 404 });
      }

      let detections = runDetections(formatRunToPathData(run));
      if (type) detections = detections.filter(d => d.type === type);
      if (severity) detections = detections.filter(d => d.severity === severity);

      return NextResponse.json({ success: true, runId, count: detections.length, detections });
    }

    // Otherwise, run detections across runs
    let runs: any[] = [];
    if (user) {
      try {
        runs = await prisma.run.findMany({
          where: { userId: user.id, isDemo: false },
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { agent: true, spans: { orderBy: { createdAt: 'asc' } } }
        });
      } catch (dbErr) {
        console.warn('Prisma detections fetch failed, showing only the sample runs:', dbErr);
      }
    }

    const allDetections: Array<{ runId: string; runTitle: string; runStatus: string; detection: any }> = [];

    for (const run of [...runs, ...getDemoRuns()]) {
      for (const detection of runDetections(formatRunToPathData(run))) {
        if ((!type || detection.type === type) && (!severity || detection.severity === severity)) {
          allDetections.push({ runId: run.id, runTitle: run.title, runStatus: run.status, detection });
        }
      }
    }

    // Sort by severity
    const severityOrder: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
    allDetections.sort((a, b) => (severityOrder[a.detection.severity] ?? 5) - (severityOrder[b.detection.severity] ?? 5));

    return NextResponse.json({
      success: true,
      count: allDetections.length,
      detections: allDetections,
    });
  } catch (error: any) {
    console.error('API Error /api/v1/detections:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

