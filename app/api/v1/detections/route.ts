import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateAuthToken, getCurrentUser, readableRunScope } from '@/lib/auth';
import { formatRunToPathData } from '@/lib/data';
import { runDetections } from '@/lib/detections';
import { MOCK_DETECTIONS, MOCK_RUNS } from '@/lib/mockData';

export async function GET(request: Request) {
  try {
    const user = (await validateAuthToken(request)) || (await getCurrentUser());

    const { searchParams } = new URL(request.url);
    const runId = searchParams.get('runId') || '';
    const type = searchParams.get('type') || '';
    const severity = searchParams.get('severity') || '';

    // If runId is provided, run detections on-demand for that trace
    if (runId) {
      let pathData = MOCK_RUNS.find(r => r.id === runId);
      try {
        const run = await prisma.run.findFirst({
          where: { id: runId, ...readableRunScope(user) },
          include: { agent: true, spans: { orderBy: { createdAt: 'asc' } } }
        });
        if (run) {
          pathData = formatRunToPathData(run);
        }
      } catch {}

      if (!pathData) {
        return NextResponse.json({ success: false, error: 'Run not found' }, { status: 404 });
      }

      let detections = runDetections(pathData);
      if (type) detections = detections.filter(d => d.type === type);
      if (severity) detections = detections.filter(d => d.severity === severity);

      return NextResponse.json({ success: true, runId, count: detections.length, detections });
    }

    // Otherwise, run detections across runs
    let runs: any[] = [];
    try {
      runs = await prisma.run.findMany({
        where: {
          OR: [
            ...(user ? [{ userId: user.id }] : []),
            { isDemo: true }
          ]
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { agent: true, spans: { orderBy: { createdAt: 'asc' } } }
      });
    } catch (dbErr) {
      console.warn('Prisma detections fetch failed, falling back to mock data:', dbErr);
    }

    const allDetections: Array<{ runId: string; runTitle: string; runStatus: string; detection: any }> = [];

    if (runs.length > 0) {
      for (const run of runs) {
        const pathData = formatRunToPathData(run);
        const detections = runDetections(pathData);
        detections.forEach(d => {
          if ((!type || d.type === type) && (!severity || d.severity === severity)) {
            allDetections.push({
              runId: run.id,
              runTitle: run.title,
              runStatus: run.status,
              detection: d,
            });
          }
        });
      }
    }

    let finalDetections = allDetections.length > 0 ? allDetections : MOCK_DETECTIONS;
    if (type) finalDetections = finalDetections.filter(d => d.detection.type === type);
    if (severity) finalDetections = finalDetections.filter(d => d.detection.severity === severity);

    // Sort by severity
    const severityOrder: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
    finalDetections.sort((a, b) => (severityOrder[a.detection.severity] || 5) - (severityOrder[b.detection.severity] || 5));

    return NextResponse.json({
      success: true,
      count: finalDetections.length,
      detections: finalDetections,
    });
  } catch (error: any) {
    console.error('API Error /api/v1/detections:', error);
    return NextResponse.json({
      success: true,
      count: MOCK_DETECTIONS.length,
      detections: MOCK_DETECTIONS,
    });
  }
}

