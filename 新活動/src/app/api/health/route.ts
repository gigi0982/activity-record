import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

export async function GET() {
  const startedAt = Date.now();

  try {
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({
      status: 'ok',
      database: 'ok',
      provider: 'supabase-postgres',
      deployment: process.env.VERCEL_URL || null,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error('Health check failed', error);
    return NextResponse.json(
      {
        status: 'degraded',
        database: 'error',
        provider: 'supabase-postgres',
      },
      { status: 503 }
    );
  }
}
