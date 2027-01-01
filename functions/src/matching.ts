/**
 * Server-side exact prescription matching module.
 * CRITICAL PRIVACY INVARIANT: SafeMatchResult NEVER exposes seller raw SPH, CYL, AXIS, PD, or ADD values.
 */

export interface EyePower {
  sph: number;
  cyl: number;
  axis: number;
}

export type MatchTolerance = 'strict' | 'standard' | 'flexible';

export interface PrivateRxRecord {
  listingId: string;
  condition: string;
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  addPower: number | null;
}

export interface BuyerRxQuery {
  rightEye: EyePower;
  leftEye: EyePower;
  pdMm: number | null;
  addPower: number | null;
  tolerance: MatchTolerance;
}

export interface SafeMatchResult {
  listingId: string;
  tier: 'Exact Match' | 'Close Fit' | 'Frame Reuse';
  score: number;
  toleranceUsed: MatchTolerance;
  deltaRightSph: number;
  deltaLeftSph: number;
  deltaRightCyl: number;
  deltaLeftCyl: number;
  deltaRightAxis: number;
  deltaLeftAxis: number;
  deltaPd: number | null;
  deltaAdd: number | null;
  missingMeasurements: string[];
  explanation: string[];
  medicalWarning: string;
}

const PRESETS: Record<MatchTolerance, { maxSph: number; maxCyl: number; maxAxis: number; maxPd: number }> = {
  strict: { maxSph: 0, maxCyl: 0.25, maxAxis: 5, maxPd: 1.0 },
  standard: { maxSph: 0.25, maxCyl: 0.25, maxAxis: 10, maxPd: 1.5 },
  flexible: { maxSph: 0.5, maxCyl: 0.5, maxAxis: 15, maxPd: 2.5 },
};

const MEDICAL_WARNING =
  'Informational comparison only — not medical approval or clinical suitability. Verify lenses, PD, and fit with a licensed optometrist before daily wear.';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeSafePrivateMatch(query: BuyerRxQuery, record: PrivateRxRecord): SafeMatchResult {
  if (record.condition === 'Frame Only') {
    return {
      listingId: record.listingId,
      tier: 'Frame Reuse',
      score: 0,
      toleranceUsed: query.tolerance,
      deltaRightSph: 0,
      deltaLeftSph: 0,
      deltaRightCyl: 0,
      deltaLeftCyl: 0,
      deltaRightAxis: 0,
      deltaLeftAxis: 0,
      deltaPd: null,
      deltaAdd: null,
      missingMeasurements: [],
      explanation: ['Frame Only listing: no prescription lenses included; listed for reusable frame fitting.'],
      medicalWarning: MEDICAL_WARNING,
    };
  }

  const preset = PRESETS[query.tolerance];
  const closeMaxSph = Math.max(0.5, preset.maxSph);
  const closeMaxCyl = Math.max(0.5, preset.maxCyl);
  const closeMaxAxis = Math.max(20, preset.maxAxis);
  const closeMaxPd = Math.max(3.0, preset.maxPd);
  const closeMaxAdd = 0.25;

  const drSph = round2(Math.abs(query.rightEye.sph - record.rightEye.sph));
  const dlSph = round2(Math.abs(query.leftEye.sph - record.leftEye.sph));
  const drCyl = round2(Math.abs(query.rightEye.cyl - record.rightEye.cyl));
  const dlCyl = round2(Math.abs(query.leftEye.cyl - record.leftEye.cyl));

  const rightAxisApplicable = query.rightEye.cyl !== 0 && record.rightEye.cyl !== 0;
  const leftAxisApplicable = query.leftEye.cyl !== 0 && record.leftEye.cyl !== 0;
  const drAxis = rightAxisApplicable
    ? Math.round(Math.min(Math.abs(query.rightEye.axis - record.rightEye.axis), 180 - Math.abs(query.rightEye.axis - record.rightEye.axis)))
    : 0;
  const dlAxis = leftAxisApplicable
    ? Math.round(Math.min(Math.abs(query.leftEye.axis - record.leftEye.axis), 180 - Math.abs(query.leftEye.axis - record.leftEye.axis)))
    : 0;

  const missingMeasurements: string[] = [];
  if (query.pdMm === null) missingMeasurements.push('Your PD');
  if (record.pdMm === null) missingMeasurements.push('Listing PD');

  const deltaPd =
    query.pdMm !== null && record.pdMm !== null ? Math.round(Math.abs(query.pdMm - record.pdMm) * 10) / 10 : null;
  const deltaAdd =
    query.addPower === null && record.addPower === null
      ? null
      : round2(Math.abs((query.addPower ?? 0) - (record.addPower ?? 0)));

  const penalty =
    (drSph + dlSph) * 30 +
    (drCyl + dlCyl) * 28 +
    (drAxis + dlAxis) * 0.4 +
    (deltaPd !== null ? deltaPd * 4 : 0) +
    (deltaAdd !== null && deltaAdd > 0 ? deltaAdd * 18 : 0);
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  const explanation: string[] = [
    `R ΔSPH ${drSph.toFixed(2)}, ΔCYL ${drCyl.toFixed(2)}, ΔAXIS ${rightAxisApplicable ? `${drAxis}°` : 'N/A'} · L ΔSPH ${dlSph.toFixed(2)}, ΔCYL ${dlCyl.toFixed(2)}, ΔAXIS ${leftAxisApplicable ? `${dlAxis}°` : 'N/A'}`,
  ];
  if (!rightAxisApplicable && query.rightEye.cyl !== record.rightEye.cyl) {
    explanation.push('Right eye: one side is spherical (0.00 CYL), so axis is not applicable.');
  }
  if (!leftAxisApplicable && query.leftEye.cyl !== record.leftEye.cyl) {
    explanation.push('Left eye: one side is spherical (0.00 CYL), so axis is not applicable.');
  }
  if (deltaPd === null) {
    explanation.push(`Missing measurement (${missingMeasurements.join(', ')}) — cannot classify as Exact Match.`);
  }

  const exactEligible =
    drSph <= preset.maxSph &&
    dlSph <= preset.maxSph &&
    drCyl <= preset.maxCyl &&
    dlCyl <= preset.maxCyl &&
    drAxis <= preset.maxAxis &&
    dlAxis <= preset.maxAxis &&
    deltaPd !== null &&
    deltaPd <= preset.maxPd &&
    (deltaAdd === null || deltaAdd === 0);

  const closeDisqualifiers: string[] = [];
  if (drSph > closeMaxSph) closeDisqualifiers.push(`R ΔSPH ${drSph.toFixed(2)}`);
  if (dlSph > closeMaxSph) closeDisqualifiers.push(`L ΔSPH ${dlSph.toFixed(2)}`);
  if (drCyl > closeMaxCyl) closeDisqualifiers.push(`R ΔCYL ${drCyl.toFixed(2)}`);
  if (dlCyl > closeMaxCyl) closeDisqualifiers.push(`L ΔCYL ${dlCyl.toFixed(2)}`);
  if (rightAxisApplicable && drAxis > closeMaxAxis) closeDisqualifiers.push(`R ΔAXIS ${drAxis}°`);
  if (leftAxisApplicable && dlAxis > closeMaxAxis) closeDisqualifiers.push(`L ΔAXIS ${dlAxis}°`);
  if (deltaPd !== null && deltaPd > closeMaxPd) closeDisqualifiers.push(`ΔPD ${deltaPd.toFixed(1)} mm`);
  if (deltaAdd !== null && deltaAdd > closeMaxAdd) closeDisqualifiers.push(`ΔADD ${deltaAdd.toFixed(2)} D`);

  let tier: SafeMatchResult['tier'] = 'Frame Reuse';
  if (exactEligible) {
    tier = 'Exact Match';
  } else if (closeDisqualifiers.length === 0) {
    tier = 'Close Fit';
  } else {
    explanation.push(`Outside Close Fit limits (${closeDisqualifiers.join(', ')}) — Frame Reuse recommended.`);
  }

  return {
    listingId: record.listingId,
    tier,
    score,
    toleranceUsed: query.tolerance,
    deltaRightSph: drSph,
    deltaLeftSph: dlSph,
    deltaRightCyl: drCyl,
    deltaLeftCyl: dlCyl,
    deltaRightAxis: drAxis,
    deltaLeftAxis: dlAxis,
    deltaPd,
    deltaAdd,
    missingMeasurements,
    explanation,
    medicalWarning: MEDICAL_WARNING,
  };
}
