import React from 'react';
import TraceHeroInspector from '@/components/TraceHeroInspector';
import { prisma } from '@/lib/prisma';
import { formatRunToPathData } from '@/lib/data';
import { getCurrentUser, canReadRun } from '@/lib/auth';
import { getDemoRun } from '@/lib/demoRuns';
import { notFound } from 'next/navigation';

interface RunInspectorPageProps {
  params: Promise<{ id: string }>;
}

export default async function RunInspectorPage({ params }: RunInspectorPageProps) {
  const { id } = await params;

  const demoRun = getDemoRun(id);
  if (demoRun) {
    return <TraceHeroInspector run={formatRunToPathData(demoRun)} />;
  }

  const run = await prisma.run.findUnique({
    where: { id },
    include: {
      agent: true,
      spans: {
        orderBy: { createdAt: 'asc' }
      }
    }
  });

  // Someone else's run is reported as missing rather than forbidden, so ids can't be probed
  if (!run || !canReadRun(run, await getCurrentUser())) {
    notFound();
  }

  return <TraceHeroInspector run={formatRunToPathData(run)} />;
}
