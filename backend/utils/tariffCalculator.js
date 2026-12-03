function calculateBillINR(totalUnitsKWh, tariff, avgPowerFactor = 0.95) {
  const units = Math.max(0, Number(totalUnitsKWh) || 0);
  if (!tariff || !Array.isArray(tariff.slabs) || tariff.slabs.length === 0) {
    const energyCharge = units * 6.5;
    return {
      energyChargeINR: round2(energyCharge),
      fixedChargeINR: 120,
      pfPenaltyINR: 0,
      totalBillINR: round2(energyCharge + 120),
      currentMarginalRateINR: 6.5,
      slabBreakdown: [],
    };
  }

  let remaining = units;
  let prevCap = 0;
  let energyCharge = 0;
  let currentMarginalRate = tariff.slabs[0].ratePerUnitINR;
  const slabBreakdown = [];

  for (const slab of tariff.slabs) {
    const cap = slab.upToUnits == null ? Infinity : Number(slab.upToUnits);
    const slabWidth = cap === Infinity ? Infinity : Math.max(0, cap - prevCap);
    const slabUnits = Math.min(remaining, slabWidth);

    if (slabUnits > 0) {
      const cost = slabUnits * slab.ratePerUnitINR;
      energyCharge += cost;
      currentMarginalRate = slab.ratePerUnitINR;
      slabBreakdown.push({
        range: cap === Infinity ? `${prevCap}+` : `${prevCap + 1}-${cap}`,
        units: round2(slabUnits),
        ratePerUnitINR: slab.ratePerUnitINR,
        costINR: round2(cost),
      });
      remaining -= slabUnits;
    }
    prevCap = cap;
    if (remaining <= 0) break;
  }

  const fixedCharge = Number(tariff.fixedChargeINR || 0);
  const pfThreshold = Number(tariff.pfPenaltyThreshold || 0.9);
  const pfRatePct = Number(tariff.pfPenaltyRatePercent || 2.5);

  let pfPenaltyINR = 0;
  if (avgPowerFactor > 0 && avgPowerFactor < pfThreshold) {
    // Each 0.05 PF drop below threshold adds pfPenaltyRatePercent of energyCharge (scaled smoothly)
    const deficitSteps = (pfThreshold - avgPowerFactor) / 0.05;
    pfPenaltyINR = energyCharge * ((pfRatePct / 100) * Math.max(0.5, deficitSteps));
  }

  return {
    energyChargeINR: round2(energyCharge),
    fixedChargeINR: round2(fixedCharge),
    pfPenaltyINR: round2(pfPenaltyINR),
    totalBillINR: round2(energyCharge + fixedCharge + pfPenaltyINR),
    currentMarginalRateINR: currentMarginalRate,
    slabBreakdown,
  };
}

function calculateSlabCliff(mtdUnitsKWh, avgDailyKWh, tariff) {
  const units = Math.max(0, Number(mtdUnitsKWh) || 0);
  const daily = Math.max(0.5, Number(avgDailyKWh) || 1);

  if (!tariff || !Array.isArray(tariff.slabs) || tariff.slabs.length === 0) {
    return {
      inTopSlab: true,
      currentRateINR: 6.5,
      nextRateINR: 6.5,
      nextThresholdUnits: null,
      unitsRemaining: 0,
      daysRemaining: null,
      projectedCrossDate: null,
      progressPercent: 100,
    };
  }

  let prevCap = 0;
  for (let i = 0; i < tariff.slabs.length; i += 1) {
    const slab = tariff.slabs[i];
    const cap = slab.upToUnits == null ? Infinity : Number(slab.upToUnits);
    if (units <= cap || cap === Infinity) {
      const nextSlab = tariff.slabs[i + 1] || null;
      if (cap === Infinity || !nextSlab) {
        return {
          inTopSlab: true,
          currentRateINR: slab.ratePerUnitINR,
          nextRateINR: slab.ratePerUnitINR,
          nextThresholdUnits: null,
          unitsRemaining: 0,
          daysRemaining: null,
          projectedCrossDate: null,
          progressPercent: 100,
        };
      }

      const unitsRemaining = Math.max(0, cap - units);
      const daysRemaining = Math.max(0.5, round1(unitsRemaining / daily));
      const crossDate = new Date(Date.now() + daysRemaining * 86400 * 1000);
      const span = Math.max(1, cap - prevCap);
      const progressPercent = Math.min(100, Math.max(0, round1(((units - prevCap) / span) * 100)));

      return {
        inTopSlab: false,
        currentRateINR: slab.ratePerUnitINR,
        nextRateINR: nextSlab.ratePerUnitINR,
        nextThresholdUnits: cap,
        unitsRemaining: round2(unitsRemaining),
        daysRemaining,
        projectedCrossDate: crossDate.toISOString(),
        progressPercent,
      };
    }
    prevCap = cap;
  }

  return {
    inTopSlab: true,
    currentRateINR: tariff.slabs[tariff.slabs.length - 1].ratePerUnitINR,
    nextRateINR: tariff.slabs[tariff.slabs.length - 1].ratePerUnitINR,
    nextThresholdUnits: null,
    unitsRemaining: 0,
    daysRemaining: null,
    projectedCrossDate: null,
    progressPercent: 100,
  };
}

function calculateEfficiencyScore({
  avgPF = 0.95,
  nightBaselineRatio = 0.15,
  activeAlertCount = 0,
  projectedBillINR = 0,
  monthlyBudgetINR = 5000,
}) {
  let score = 96;

  // Power factor health (up to -28 pts)
  if (avgPF < 0.95) {
    score -= Math.min(28, (0.95 - avgPF) * 180);
  }

  // Night phantom baseline ratio (ideal < 0.18 of avg day load)
  if (nightBaselineRatio > 0.2) {
    score -= Math.min(22, (nightBaselineRatio - 0.2) * 55);
  }

  // Active unresolved alerts (-5 per alert, max -25)
  score -= Math.min(25, activeAlertCount * 5);

  // Budget overrun penalty (max -15)
  if (monthlyBudgetINR > 0 && projectedBillINR > monthlyBudgetINR) {
    const overrunRatio = (projectedBillINR - monthlyBudgetINR) / monthlyBudgetINR;
    score -= Math.min(15, overrunRatio * 30);
  }

  return Math.max(12, Math.min(100, Math.round(score)));
}

function isOutsideOperatingHours(dateObj, operatingHours) {
  if (!operatingHours || !operatingHours.start || !operatingHours.end) return false;
  const day = dateObj.getDay(); // 0=Sun..6=Sat
  const activeDays = Array.isArray(operatingHours.activeDays) ? operatingHours.activeDays : [1, 2, 3, 4, 5];
  if (!activeDays.includes(day)) return true;

  const [sh, sm] = operatingHours.start.split(':').map(Number);
  const [eh, em] = operatingHours.end.split(':').map(Number);
  const mins = dateObj.getHours() * 60 + dateObj.getMinutes();
  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;
  return mins < startMins || mins >= endMins;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function round1(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

module.exports = {
  calculateBillINR,
  calculateSlabCliff,
  calculateEfficiencyScore,
  isOutsideOperatingHours,
  round2,
  round1,
};
