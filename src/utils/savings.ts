import type { SavingsContribution, SavingsGoal } from '../types/finance';
import { formatTanggalSingkat } from './date';

export interface SavingsProgressSummary {
  totalCollected: number;
  remainingAmount: number;
  percentage: number;
  isAchieved: boolean;
  validContributionCount: number;
  estimatedDateIso: string | null;
  estimatedDateLabel: string;
  estimateNote: string;
  growthSeries: Array<{
    date: string;
    label: string;
    added: number;
    cumulative: number;
    target: number;
  }>;
}

export function calculateSavingsProgress(
  goal: SavingsGoal,
  contributions: SavingsContribution[],
  referenceDateStr = '2026-12-01'
): SavingsProgressSummary {
  const validContributions = contributions
    .filter((c) => c.goalId === goal.id && c.status === 'VALID')
    .sort((a, b) => a.contributionDate.localeCompare(b.contributionDate));

  const totalCollected = validContributions.reduce((sum, c) => sum + c.amount, 0);
  const remainingAmount = Math.max(goal.targetAmount - totalCollected, 0);
  const percentage =
    goal.targetAmount > 0
      ? Math.min((totalCollected / goal.targetAmount) * 100, 100)
      : 0;

  let running = 0;
  const growthSeries = validContributions.map((c) => {
    running += c.amount;
    return {
      date: c.contributionDate,
      label: formatTanggalSingkat(c.contributionDate),
      added: c.amount,
      cumulative: running,
      target: goal.targetAmount,
    };
  });

  // Estimasi tanggal tercapai berdasarkan rata-rata setoran harian jika data mencukupi
  let estimatedDateIso: string | null = null;
  let estimatedDateLabel = 'Belum cukup data';
  let estimateNote =
    'Minimal 2 setoran valid pada tanggal berbeda diperlukan untuk estimasi rata-rata.';

  if (remainingAmount === 0 && goal.targetAmount > 0) {
    estimatedDateIso =
      validContributions[validContributions.length - 1]?.contributionDate ?? referenceDateStr;
    estimatedDateLabel = 'Target sudah tercapai';
    estimateNote = 'Dana terkumpul sudah memenuhi target nominal.';
  } else if (validContributions.length >= 2) {
    const firstDate = new Date(`${validContributions[0].contributionDate}T00:00:00`);
    const lastDate = new Date(
      `${validContributions[validContributions.length - 1].contributionDate}T00:00:00`
    );
    const spanDays = Math.max(
      1,
      Math.round((lastDate.getTime() - firstDate.getTime()) / (1000 * 60 * 60 * 24))
    );

    if (spanDays >= 1 && totalCollected > 0) {
      const dailyRate = totalCollected / spanDays;
      const estimatedDaysLeft = Math.ceil(remainingAmount / dailyRate);
      // Batasi proyeksi maksimal 10 tahun agar tanggal tetap masuk akal
      if (Number.isFinite(estimatedDaysLeft) && estimatedDaysLeft > 0 && estimatedDaysLeft <= 3650) {
        const ref = new Date(`${referenceDateStr}T00:00:00`);
        ref.setDate(ref.getDate() + estimatedDaysLeft);
        estimatedDateIso = ref.toISOString().slice(0, 10);
        estimatedDateLabel = formatTanggalSingkat(estimatedDateIso);
        estimateNote = `Estimasi indikatif dari rata-rata ${validContributions.length} setoran selama ${spanDays} hari (bukan tanggal pasti).`;
      } else {
        estimateNote = 'Laju setoran saat ini terlalu rendah untuk diproyeksikan secara akurat.';
      }
    }
  }

  return {
    totalCollected,
    remainingAmount,
    percentage,
    isAchieved: goal.targetAmount > 0 && totalCollected >= goal.targetAmount,
    validContributionCount: validContributions.length,
    estimatedDateIso,
    estimatedDateLabel,
    estimateNote,
    growthSeries,
  };
}
