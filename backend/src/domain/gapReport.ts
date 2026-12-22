import {
  DATA_POINT_CATALOG,
  type AccessTier,
  type BatteryCategory,
  type DataPointDefinition,
} from './catalog.js';

export interface PassportFieldSnapshot {
  pointNumber: number;
  fieldKey?: string;
  value: unknown;
  unit?: string | null;
  documentUrl?: string | null;
  integritySha256?: string | null;
}

export interface GapItem {
  pointNumber: number;
  code: string;
  label: string;
  accessTier: AccessTier;
  annexReference: string;
  reason: string;
}

export interface ComplianceGapReport {
  regulatoryBaseline: string;
  deadline: string;
  batteryCategory: BatteryCategory;
  hasBms: boolean;
  isRechargeable: boolean;
  isStationaryBess: boolean;
  readinessScorePercent: number;
  compliantForFeb2027: boolean;
  summary: {
    requiredCount: number;
    populatedRequiredCount: number;
    missingMandatoryCount: number;
    missingBmsCount: number;
    missingIntegrityHashCount: number;
    dormantFeb2027Count: number;
  };
  missingMandatory: GapItem[];
  missingBmsFields: GapItem[];
  missingDocumentIntegrityHashes: GapItem[];
  dormantFeb2027: Array<{
    pointNumber: number;
    code: string;
    label: string;
    populated: boolean;
    note: string;
  }>;
}

function isPopulatedValue(field: PassportFieldSnapshot | undefined): boolean {
  if (!field) return false;
  if (field.documentUrl && field.documentUrl.trim().length > 0) return true;
  if (field.value === null || field.value === undefined) return false;
  if (typeof field.value === 'string') return field.value.trim().length > 0;
  if (Array.isArray(field.value)) return field.value.length > 0;
  if (typeof field.value === 'object') return Object.keys(field.value as Record<string, unknown>).length > 0;
  return true;
}

function isRequiredForFeb2027(
  point: DataPointDefinition,
  input: {
    batteryCategory: BatteryCategory;
    hasBms: boolean;
    isRechargeable: boolean;
    isStationaryBess: boolean;
  },
): { required: boolean; isBmsSpecific: boolean; reason: string } {
  if (point.dormantFeb2027 || point.isRepetition || point.pointNumber === 72) {
    return { required: false, isBmsSpecific: false, reason: '' };
  }

  // Guidance v5 rule: Data points 62–66 (State of Health) are mandatory for batteries with a BMS
  // (mandatory for LMT & BMS-equipped batteries; EV uses point 61 SOCE unless BMS SoH explicitly enabled).
  if (point.requiresBms) {
    if (input.hasBms && (input.batteryCategory === 'LMT' || input.batteryCategory === 'INDUSTRIAL_GT_2KWH')) {
      return {
        required: true,
        isBmsSpecific: true,
        reason: 'Mandatory State of Health parameter (points 62–66) for batteries equipped with a BMS.',
      };
    }
    if (input.hasBms && input.batteryCategory === 'EV') {
      return {
        required: true,
        isBmsSpecific: true,
        reason: 'Mandatory State of Health parameter (points 62–66) per Avizaa BMS compliance policy.',
      };
    }
    return { required: false, isBmsSpecific: false, reason: '' };
  }

  const rule =
    input.batteryCategory === 'EV'
      ? point.evRule
      : input.batteryCategory === 'LMT'
        ? point.lmtRule
        : point.industrialRule;

  if (rule === 'MANDATORY') {
    return {
      required: true,
      isBmsSpecific: false,
      reason: `Mandatory for ${input.batteryCategory} batteries by 18 February 2027 (${point.annexReference}).`,
    };
  }

  // Rechargeable industrial batteries require dynamic points 51–56, 59–60
  if (
    input.batteryCategory === 'INDUSTRIAL_GT_2KWH' &&
    input.isRechargeable &&
    [51, 52, 53, 54, 55, 56, 59, 60].includes(point.pointNumber)
  ) {
    return {
      required: true,
      isBmsSpecific: false,
      reason: `Mandatory for rechargeable industrial batteries > 2 kWh (${point.annexReference}).`,
    };
  }

  return { required: false, isBmsSpecific: false, reason: '' };
}

export function generateComplianceGapReport(params: {
  batteryCategory: BatteryCategory;
  hasBms: boolean;
  isRechargeable?: boolean;
  isStationaryBess?: boolean;
  fields: readonly PassportFieldSnapshot[];
}): ComplianceGapReport {
  const isRechargeable = params.isRechargeable ?? true;
  const isStationaryBess = params.isStationaryBess ?? false;

  const byPoint = new Map<number, PassportFieldSnapshot>();
  for (const field of params.fields) {
    if (!byPoint.has(field.pointNumber) || isPopulatedValue(field)) {
      byPoint.set(field.pointNumber, field);
    }
  }

  const missingMandatory: GapItem[] = [];
  const missingBmsFields: GapItem[] = [];
  const missingDocumentIntegrityHashes: GapItem[] = [];
  const dormantFeb2027: ComplianceGapReport['dormantFeb2027'] = [];

  let requiredCount = 0;
  let populatedRequiredCount = 0;

  for (const point of DATA_POINT_CATALOG) {
    const existing = byPoint.get(point.pointNumber);
    const populated = isPopulatedValue(existing);

    if (point.dormantFeb2027) {
      dormantFeb2027.push({
        pointNumber: point.pointNumber,
        code: point.code,
        label: point.label,
        populated,
        note: 'Dormant/optional for 18 February 2027 under Guidance v5 (retained in schema for phased EU activation).',
      });
      continue;
    }

    const req = isRequiredForFeb2027(point, {
      batteryCategory: params.batteryCategory,
      hasBms: params.hasBms,
      isRechargeable,
      isStationaryBess,
    });

    if (!req.required) {
      continue;
    }

    requiredCount += 1;

    if (!populated) {
      const gapItem: GapItem = {
        pointNumber: point.pointNumber,
        code: point.code,
        label: point.label,
        accessTier: point.accessTier,
        annexReference: point.annexReference,
        reason: req.reason,
      };
      if (req.isBmsSpecific) {
        missingBmsFields.push(gapItem);
      } else {
        missingMandatory.push(gapItem);
      }
      continue;
    }

    if (point.requiresDocHash && (!existing?.integritySha256 || existing.integritySha256.trim().length < 32)) {
      missingDocumentIntegrityHashes.push({
        pointNumber: point.pointNumber,
        code: point.code,
        label: point.label,
        accessTier: point.accessTier,
        annexReference: point.annexReference,
        reason: 'Document link requires a SHA-256 integrity hash confirming document authenticity.',
      });
    } else {
      populatedRequiredCount += 1;
    }
  }

  const readinessScorePercent =
    requiredCount === 0 ? 100 : Math.round((populatedRequiredCount / requiredCount) * 100);

  return {
    regulatoryBaseline: 'Regulation (EU) 2023/1542 — Guidance Document v5 (23 Dec 2026)',
    deadline: '2027-02-18',
    batteryCategory: params.batteryCategory,
    hasBms: params.hasBms,
    isRechargeable,
    isStationaryBess,
    readinessScorePercent,
    compliantForFeb2027:
      missingMandatory.length === 0 &&
      missingBmsFields.length === 0 &&
      missingDocumentIntegrityHashes.length === 0,
    summary: {
      requiredCount,
      populatedRequiredCount,
      missingMandatoryCount: missingMandatory.length,
      missingBmsCount: missingBmsFields.length,
      missingIntegrityHashCount: missingDocumentIntegrityHashes.length,
      dormantFeb2027Count: dormantFeb2027.length,
    },
    missingMandatory,
    missingBmsFields,
    missingDocumentIntegrityHashes,
    dormantFeb2027,
  };
}
