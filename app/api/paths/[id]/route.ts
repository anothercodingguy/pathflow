import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, validateAuthToken, canReadRun } from '@/lib/auth';
import { formatRunToPathData } from '@/lib/data';
import { getDemoRun } from '@/lib/demoRuns';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const demoRun = getDemoRun(id);
    if (demoRun) {
      return NextResponse.json({ success: true, path: formatRunToPathData(demoRun) });
    }

    const currentUser = (await validateAuthToken(request)) || (await getCurrentUser());

    const run = await prisma.run.findUnique({
      where: { id },
      include: {
        agent: true,
        spans: {
          orderBy: { createdAt: 'asc' }
        }
      }
    });

    if (run && canReadRun(run, currentUser)) {
      const formattedPath = formatRunToPathData(run);
      return NextResponse.json({ success: true, path: formattedPath });
    }

    // Someone else's run is reported as missing rather than forbidden, so ids can't be probed
    return NextResponse.json({ success: false, error: 'Run not found' }, { status: 404 });
  } catch (error: any) {
    console.error('API Error /api/paths/[id]:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

