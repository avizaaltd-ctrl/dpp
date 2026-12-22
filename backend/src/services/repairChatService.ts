import type { PassportFieldRecord, PassportSummaryRecord } from '../db/repositories/passportRepository.js';
import { filterFieldsByAccessTier, type AuthContext } from '../domain/rbac.js';
import type { ExternalLlmClient, LlmChatMessage } from './llmClient.js';

export interface RepairChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface RepairChatResponse {
  accessTierUsed: AuthContext['accessTier'];
  reply: string;
  citedPoints: number[];
  fallbackMode: boolean;
}

/**
 * Answers battery repair, safety, and end-of-life disposal questions grounded
 * EXCLUSIVELY in passport fields authorized for the caller's access_tier.
 */
export async function answerRepairDisposalQuestion(params: {
  passport: PassportSummaryRecord;
  fields: readonly PassportFieldRecord[];
  auth: AuthContext;
  message: string;
  history?: RepairChatTurn[];
  llmClient: ExternalLlmClient;
}): Promise<RepairChatResponse> {
  // Enforce RBAC double-guard BEFORE building any prompt context
  const authorizedFields = filterFieldsByAccessTier(params.fields, params.auth);
  const citedPoints = authorizedFields.map((f) => f.pointNumber);

  // Graceful deterministic fallback when LLM_API_KEY is not configured in local dev
  if (!params.llmClient.isConfigured()) {
    const fallbackReply = buildDeterministicFallbackReply(
      params.passport,
      authorizedFields,
      params.auth,
      params.message,
    );
    return {
      accessTierUsed: params.auth.accessTier,
      reply: fallbackReply,
      citedPoints: citedPoints.filter((n) => [12, 13, 14, 44, 47, 48, 49, 62, 67].includes(n)),
      fallbackMode: true,
    };
  }

  const contextLines = authorizedFields.map((f) => {
    const valStr = typeof f.value === 'string' ? f.value : JSON.stringify(f.value);
    const unitPart = f.unit ? ` ${f.unit}` : '';
    const docPart = f.documentUrl ? ` (Doc: ${f.documentUrl})` : '';
    return `- Point ${f.pointNumber} [${f.code}, ${f.accessTier}]: ${valStr}${unitPart}${docPart}`;
  });

  const systemPrompt = [
    'You are the Avizaa DPP EU Battery Passport Repair & Disposal Assistant.',
    `Active Caller Access Tier: ${params.auth.accessTier}.`,
    'Answer concisely, safely, and accurately using ONLY the authorized battery passport data below.',
    'If the user asks for dismantling sequences, spare part numbers, State of Health telemetry, or test reports that are NOT in the authorized data below, explain clearly that those data points require authenticated LEGITIMATE_INTEREST or AUTHORITIES access under EU Battery Regulation Article 77(2).',
    'Always prioritize high-voltage / thermal safety and EU Article 74 separate collection rules.',
    '',
    `BATTERY SUMMARY: ${params.passport.modelName} (${params.passport.batteryCategory}, ${params.passport.capacityKwh} kWh, Status: ${params.passport.batteryStatus})`,
    'AUTHORIZED PASSPORT FIELDS:',
    ...contextLines,
  ].join('\n');

  const safeHistory: LlmChatMessage[] = (params.history ?? []).slice(-6).map((h) => ({
    role: h.role,
    content: h.content.slice(0, 1200),
  }));

  const completion = await params.llmClient.complete({
    temperature: 0.2,
    maxTokens: 700,
    messages: [
      { role: 'system', content: systemPrompt },
      ...safeHistory,
      { role: 'user', content: params.message.slice(0, 1500) },
    ],
  });

  const mentionedPoints = authorizedFields
    .filter((f) => completion.content.includes(`Point ${f.pointNumber}`) || completion.content.includes(`#${f.pointNumber}`))
    .map((f) => f.pointNumber);

  return {
    accessTierUsed: params.auth.accessTier,
    reply: completion.content,
    citedPoints: mentionedPoints.length > 0 ? mentionedPoints : citedPoints.slice(0, 6),
    fallbackMode: false,
  };
}

function buildDeterministicFallbackReply(
  passport: PassportSummaryRecord,
  authorizedFields: readonly PassportFieldRecord[],
  auth: AuthContext,
  question: string,
): string {
  const byPt = new Map(authorizedFields.map((f) => [f.pointNumber, f]));
  const lower = question.toLowerCase();

  const lines: string[] = [];

  if (lower.includes('fire') || lower.includes('extinguish') || lower.includes('burn')) {
    const ext = byPt.get(14);
    lines.push(
      ext
        ? `Usable extinguishing agent (Point 14): ${String(ext.value)}.`
        : 'Usable extinguishing agent (Point 14) is not recorded on this passport.',
    );
  }

  if (lower.includes('hazard') || lower.includes('chemical') || lower.includes('toxic') || lower.includes('material')) {
    const chem = byPt.get(12);
    const haz = byPt.get(13);
    if (chem) lines.push(`Chemistry (Point 12): ${String(chem.value)}.`);
    if (haz) lines.push(`Hazardous substances (Point 13): ${JSON.stringify(haz.value)}.`);
  }

  if (lower.includes('dispos') || lower.includes('recycl') || lower.includes('waste') || lower.includes('throw')) {
    const waste = byPt.get(44);
    lines.push(
      waste
        ? `End-of-life & Waste Battery Management (Point 44, Art. 74): ${typeof waste.value === 'string' ? waste.value : JSON.stringify(waste.value)}`
        : 'Do not dispose of this battery in unsorted municipal waste. Return it to an authorized EU battery collection or take-back facility (Article 74).',
    );
  }

  if (lower.includes('dismantl') || lower.includes('repair') || lower.includes('spare') || lower.includes('soh') || lower.includes('health')) {
    if (auth.accessTier === 'PUBLIC') {
      lines.push(
        'Detailed dismantling sequences (Point 48), spare part suppliers (Point 47), safety protocols (Point 49), and BMS State of Health telemetry (Points 62–66) are restricted to authenticated LEGITIMATE_INTEREST users (repairers, recyclers, second-life operators) under EU Battery Regulation Article 77(2). Please sign in above to unlock repair data.',
      );
    } else {
      const dismantling = byPt.get(48);
      const spares = byPt.get(47);
      const safety = byPt.get(49);
      const sohCap = byPt.get(62);
      if (dismantling) lines.push(`Dismantling info (Point 48): ${dismantling.documentUrl ?? JSON.stringify(dismantling.value)}`);
      if (spares) lines.push(`Spare parts (Point 47): ${spares.documentUrl ?? JSON.stringify(spares.value)}`);
      if (safety) lines.push(`Safety measures (Point 49): ${safety.documentUrl ?? JSON.stringify(safety.value)}`);
      if (sohCap) lines.push(`Remaining capacity SoH (Point 62): ${JSON.stringify(sohCap.value)} ${sohCap.unit ?? ''}`.trim());
    }
  }

  if (lines.length === 0) {
    const chem = byPt.get(12);
    const ext = byPt.get(14);
    lines.push(
      `${passport.modelName} (${passport.batteryCategory}, ${passport.capacityKwh} kWh).` +
        (chem ? ` Chemistry (Point 12): ${String(chem.value)}.` : '') +
        (ext ? ` Extinguishing agent (Point 14): ${String(ext.value)}.` : '') +
        ' Ask about safe disposal, fire extinguishing agents, hazardous substances, or sign in with Legitimate Interest credentials for dismantling and State of Health guidance.',
    );
  }

  lines.push('\n[Note: External LLM API key (LLM_API_KEY) is not configured — showing verified passport summary.]');
  return lines.join('\n');
}
