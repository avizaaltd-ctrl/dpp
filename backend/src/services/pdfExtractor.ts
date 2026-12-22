import { createRequire } from 'node:module';
import { z } from 'zod';
import {
  CATALOG_BY_NUMBER,
  DATA_POINT_CATALOG,
  type BatteryCategory,
} from '../domain/catalog.js';
import {
  generateComplianceGapReport,
  type ComplianceGapReport,
} from '../domain/gapReport.js';
import type { ExternalLlmClient } from './llmClient.js';

const require = createRequire(import.meta.url);
// Import internal parser directly to avoid pdf-parse v1 index.js self-test bug in ESM
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer,
) => Promise<{ text: string; numpages: number }>;

const ExtractedFieldSchema = z.object({
  pointNumber: z.number().int().min(1).max(72),
  value: z.unknown(),
  unit: z.string().nullable().optional(),
  documentUrl: z.string().url().nullable().optional(),
  integritySha256: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).default(0.8),
});

const LlmExtractionResponseSchema = z.object({
  fields: z.array(ExtractedFieldSchema).default([]),
  unmappedNotes: z.array(z.string()).default([]),
});

export interface ExtractedPassportField {
  pointNumber: number;
  code: string;
  label: string;
  accessTier: string;
  value: unknown;
  unit: string | null;
  documentUrl: string | null;
  integritySha256: string | null;
  confidence: number;
}

export interface PdfExtractionResult {
  llmModel: string;
  pagesParsed: number;
  extractedFields: ExtractedPassportField[];
  unmappedNotes: string[];
  gapReport: ComplianceGapReport;
}

export async function extractTextFromPdfBuffer(
  buffer: Buffer,
): Promise<{ text: string; numpages: number }> {
  // Support plain UTF-8 fallback when unit tests or text-mode payloads are explicitly handled
  const isPdfHeader = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  if (!isPdfHeader) {
    throw new Error('Uploaded file is not a valid PDF document (missing %PDF- header).');
  }
  const parsed = await pdfParse(buffer);
  return { text: parsed.text ?? '', numpages: parsed.numpages ?? 1 };
}

function buildCatalogPromptSummary(): string {
  return DATA_POINT_CATALOG.filter((p) => !p.isRepetition)
    .map(
      (p) =>
        `${p.pointNumber}. [${p.code}] (${p.accessTier}${p.dormantFeb2027 ? ', DORMANT_FEB_2027' : ''}${p.requiresBms ? ', BMS_SOH' : ''}): ${p.label}`,
    )
    .join('\n');
}

export async function extractPassportFromPdf(params: {
  pdfBuffer?: Buffer;
  rawTextOverride?: string;
  batteryCategory: BatteryCategory;
  hasBms: boolean;
  isRechargeable?: boolean;
  isStationaryBess?: boolean;
  llmClient: ExternalLlmClient;
}): Promise<PdfExtractionResult> {
  let documentText: string;
  let pagesParsed = 1;

  if (params.rawTextOverride !== undefined) {
    documentText = params.rawTextOverride;
  } else if (params.pdfBuffer) {
    const parsed = await extractTextFromPdfBuffer(params.pdfBuffer);
    documentText = parsed.text;
    pagesParsed = parsed.numpages;
  } else {
    throw new Error('Either a PDF file or raw text must be supplied.');
  }

  const trimmedText = documentText.trim().slice(0, 28000);
  if (trimmedText.length === 0) {
    throw new Error('No extractable text found in the uploaded PDF.');
  }

  const systemPrompt = [
    'You are an EU Battery Regulation (EU) 2023/1542 (Guidance v5) compliance extraction engine.',
    'Extract ONLY facts explicitly stated in the provided battery datasheet text and map them to the official 72-point EU Battery Passport catalog below.',
    'Never fabricate values or SHA-256 hashes. Omit any field not present in the source text.',
    'Return strictly valid JSON with shape:',
    '{"fields":[{"pointNumber":10,"value":4.2,"unit":"kg","documentUrl":null,"integritySha256":null,"confidence":0.95}],"unmappedNotes":["..."]}',
    '',
    'EU BATTERY PASSPORT CATALOG (1..72):',
    buildCatalogPromptSummary(),
  ].join('\n');

  const completion = await params.llmClient.complete({
    jsonMode: true,
    temperature: 0,
    maxTokens: 2500,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Battery Category: ${params.batteryCategory}\nHas BMS: ${params.hasBms}\n\nDATASHEET TEXT:\n${trimmedText}`,
      },
    ],
  });

  const cleanJson = completion.content
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsedLlm = LlmExtractionResponseSchema.parse(JSON.parse(cleanJson));

  const extractedFields: ExtractedPassportField[] = [];
  for (const item of parsedLlm.fields) {
    const def = CATALOG_BY_NUMBER.get(item.pointNumber);
    if (!def) continue;
    extractedFields.push({
      pointNumber: def.pointNumber,
      code: def.code,
      label: def.label,
      accessTier: def.accessTier,
      value: item.value,
      unit: item.unit ?? null,
      documentUrl: item.documentUrl ?? null,
      integritySha256: item.integritySha256 ?? null,
      confidence: item.confidence,
    });
  }

  const gapReport = generateComplianceGapReport({
    batteryCategory: params.batteryCategory,
    hasBms: params.hasBms,
    isRechargeable: params.isRechargeable,
    isStationaryBess: params.isStationaryBess,
    fields: extractedFields,
  });

  return {
    llmModel: completion.model,
    pagesParsed,
    extractedFields,
    unmappedNotes: parsedLlm.unmappedNotes,
    gapReport,
  };
}
