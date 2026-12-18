import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(req: NextRequest) {
  try {
    const { token, answers, note } = await req.json();

    if (!token || !Array.isArray(answers) || answers.length !== 22) {
      return NextResponse.json({ message: '請求格式錯誤' }, { status: 400 });
    }

    const valid = answers.every((a) => Number.isInteger(a) && a >= 0 && a <= 4);
    if (!valid) {
      return NextResponse.json({ message: '答案格式錯誤（每題須為 0–4）' }, { status: 400 });
    }

    const survey = await prisma.caregiverBurdenSurvey.findUnique({ where: { token } });
    if (!survey) {
      return NextResponse.json({ message: '連結無效或已失效' }, { status: 404 });
    }
    if (survey.submittedAt) {
      return NextResponse.json({ message: '此量表已填寫過' }, { status: 409 });
    }

    const totalScore = (answers as number[]).reduce((sum, a) => sum + a, 0);

    // 以「尚未提交」為條件寫入：同一連結兩次同時送出只有一次成功。
    const { count } = await prisma.caregiverBurdenSurvey.updateMany({
      where: { token, submittedAt: null },
      data: {
        answers,
        totalScore,
        note: typeof note === 'string' && note.trim() ? note.trim() : null,
        submittedAt: new Date(),
      },
    });
    if (count === 0) {
      return NextResponse.json({ message: '此量表已填寫過' }, { status: 409 });
    }

    return NextResponse.json({ success: true, totalScore });
  } catch {
    return NextResponse.json({ message: '伺服器錯誤，請稍後再試' }, { status: 500 });
  }
}
