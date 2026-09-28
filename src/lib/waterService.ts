export type WaterLog = { id: string; amount_ml: number; logged_at: string }

export function calculateWaterProgress(logs: Pick<WaterLog, 'amount_ml'>[], targetMl: number | null) {
  const consumedMl = logs.reduce((total, log) => (
    Number.isFinite(log.amount_ml) && log.amount_ml > 0 ? total + log.amount_ml : total
  ), 0)
  return {
    consumedMl,
    targetMl: targetMl && Number.isFinite(targetMl) && targetMl > 0 ? targetMl : null,
    progressPercent: targetMl && targetMl > 0 ? Math.min(consumedMl / targetMl * 100, 100) : null,
    remainingMl: targetMl && targetMl > consumedMl ? targetMl - consumedMl : 0,
  }
}

export function validateWaterAmount(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 10000
    ? null
    : 'Water amount must be a whole number from 1 to 10,000 ml.'
}