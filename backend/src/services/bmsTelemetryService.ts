import { z } from 'zod';
import type { UpsertFieldInput } from '../db/repositories/passportRepository.js';

export const BmsNegativeEventSchema = z.object({
  timestamp: z.string().min(1).max(64),
  type: z.string().min(1).max(80),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).default('WARNING'),
  note: z.string().max(400).optional(),
});

export const BmsTelemetryPayloadSchema = z
  .object({
    // Identify passport strictly within caller's tenant_id via passportId OR GS1 triple
    passportId: z.string().uuid().optional(),
    gtin: z.string().min(8).max(14).optional(),
    batchLot: z.string().min(1).max(64).optional(),
    serialNumber: z.string().min(1).max(64).optional(),

    // Dynamic performance fade (Points 51–58, optional)
    ratedCapacityAh: z.number().positive().optional(),
    capacityFadePct: z.number().min(0).max(100).optional(),
    powerW: z.number().positive().optional(),
    powerFadePct: z.number().min(0).max(100).optional(),
    internalResistanceOhm: z.number().positive().optional(),
    internalResistanceIncreasePct: z.number().min(0).max(500).optional(),
    roundTripEfficiencyPct: z.number().min(0).max(100).optional(),
    roundTripEfficiencyFadePct: z.number().min(0).max(100).optional(),

    // EV State of Certified Energy (Point 61)
    socePct: z.number().min(0).max(100).optional(),

    // BMS State of Health mandatory parameters (Points 62–66)
    remainingCapacityAh: z.number().min(0).optional(),
    remainingPowerW: z.number().min(0).optional(),
    remainingRoundTripEfficiencyPct: z.number().min(0).max(100).optional(),
    selfDischargeRatePctPerMonth: z.number().min(0).max(100).optional(),
    ohmicResistanceOhm: z.number().positive().optional(),

    // Lifecycle Status (Point 67)
    batteryStatus: z
      .enum(['original', 'repurposed', 'reused', 'remanufactured', 'waste'])
      .optional(),

    // In-use BMS telemetry (Points 68–71)
    chargeDischargeCycles: z.number().int().min(0).optional(),
    negativeEvents: z.array(BmsNegativeEventSchema).max(100).optional(),
    operatingEnvironment: z
      .object({
        avgTempC: z.number(),
        minRecordedC: z.number(),
        maxRecordedC: z.number(),
      })
      .optional(),
    stateOfCharge: z
      .object({
        currentSocPct: z.number().min(0).max(100),
        deepDischargeEvents: z.number().int().min(0).default(0),
      })
      .optional(),
  })
  .refine(
    (data) => Boolean(data.passportId || (data.gtin && data.batchLot && data.serialNumber)),
    {
      message: 'Specify either passportId or the GS1 triple (gtin, batchLot, serialNumber).',
    },
  );

export type BmsTelemetryPayload = z.infer<typeof BmsTelemetryPayloadSchema>;

/**
 * Maps validated BMS telemetry into Annex XIII Point 4 fields (51–71),
 * strictly tagged source='BMS_SYNC' (access_tier='LEGITIMATE_INTEREST' enforced by catalog).
 */
export function mapBmsTelemetryToFields(payload: BmsTelemetryPayload): UpsertFieldInput[] {
  const fields: UpsertFieldInput[] = [];

  const pushNum = (pointNumber: number, value: number | undefined, unit?: string) => {
    if (value !== undefined) {
      fields.push({
        pointNumber,
        value,
        unit: unit ?? null,
        source: 'BMS_SYNC',
      });
    }
  };

  pushNum(51, payload.ratedCapacityAh, 'Ah');
  pushNum(52, payload.capacityFadePct, '%');
  pushNum(53, payload.powerW, 'W');
  pushNum(54, payload.powerFadePct, '%');
  pushNum(55, payload.internalResistanceOhm, 'Ohm');
  pushNum(56, payload.internalResistanceIncreasePct, '%');
  pushNum(57, payload.roundTripEfficiencyPct, '%');
  pushNum(58, payload.roundTripEfficiencyFadePct, '%');

  pushNum(61, payload.socePct, '%');
  pushNum(62, payload.remainingCapacityAh, 'Ah');
  pushNum(63, payload.remainingPowerW, 'W');
  pushNum(64, payload.remainingRoundTripEfficiencyPct, '%');
  pushNum(65, payload.selfDischargeRatePctPerMonth, '%/month');
  pushNum(66, payload.ohmicResistanceOhm, 'Ohm');

  if (payload.batteryStatus !== undefined) {
    fields.push({ pointNumber: 67, value: payload.batteryStatus, source: 'BMS_SYNC' });
  }
  if (payload.chargeDischargeCycles !== undefined) {
    fields.push({ pointNumber: 68, value: payload.chargeDischargeCycles, source: 'BMS_SYNC' });
  }
  if (payload.negativeEvents !== undefined) {
    fields.push({ pointNumber: 69, value: payload.negativeEvents, source: 'BMS_SYNC' });
  }
  if (payload.operatingEnvironment !== undefined) {
    fields.push({ pointNumber: 70, value: payload.operatingEnvironment, source: 'BMS_SYNC' });
  }
  if (payload.stateOfCharge !== undefined) {
    fields.push({ pointNumber: 71, value: payload.stateOfCharge, source: 'BMS_SYNC' });
  }

  return fields;
}
