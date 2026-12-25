import PDFDocument from 'pdfkit';
import type { ComplianceGapReport, GapItem } from '../domain/gapReport.js';

export interface GapExportMetadata {
  reportTitle: string;
  organizationName?: string;
  modelName?: string;
  uniqueIdentifier?: string;
  gs1Path?: string;
  generatedAtIso?: string;
}

function csvEscape(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an RFC-4180 CSV audit sheet covering all missing mandatory fields,
 * missing BMS SoH fields (62–66), missing SHA-256 hashes, and dormant Feb 2027 points.
 */
export function renderGapReportCsv(
  report: ComplianceGapReport,
  meta: GapExportMetadata,
): string {
  const generatedAt = meta.generatedAtIso ?? new Date().toISOString();
  const rows: string[][] = [
    [
      'Report Title',
      'Organization',
      'Battery Category',
      'Has BMS',
      'Feb 2027 Readiness (%)',
      'Compliant For Feb 2027',
      'Generated At (UTC)',
    ],
    [
      meta.reportTitle,
      meta.organizationName ?? 'Avizaa DPP Operator',
      report.batteryCategory,
      report.hasBms ? 'Yes' : 'No',
      String(report.readinessScorePercent),
      report.compliantForFeb2027 ? 'YES' : 'ACTION_REQUIRED',
      generatedAt,
    ],
    [],
    [
      'Gap Category',
      'Point Number',
      'Code',
      'Attribute Label',
      'Access Tier',
      'Annex Reference',
      'Status / Action Required',
    ],
  ];

  const pushGapItems = (category: string, items: readonly GapItem[]) => {
    for (const item of items) {
      rows.push([
        category,
        String(item.pointNumber),
        item.code,
        item.label,
        item.accessTier,
        item.annexReference,
        item.reason,
      ]);
    }
  };

  pushGapItems('MISSING_BMS_SOH', report.missingBmsFields);
  pushGapItems('MISSING_DOCUMENT_SHA256', report.missingDocumentIntegrityHashes);
  pushGapItems('MISSING_MANDATORY', report.missingMandatory);

  for (const d of report.dormantFeb2027) {
    rows.push([
      'DORMANT_FEB_2027',
      String(d.pointNumber),
      d.code,
      d.label,
      'PUBLIC',
      'Guidance v5 Dormant',
      d.populated ? 'Pre-populated (dormant for Feb 2027)' : d.note,
    ]);
  }

  return rows.map((row) => row.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

/**
 * Generates a branded multi-page Avizaa DPP EU Readiness Audit Report PDF
 * using pure-JS pdfkit (zero native binaries / zero Chromium — IONOS shared server safe).
 */
export async function renderGapReportPdf(
  report: ComplianceGapReport,
  meta: GapExportMetadata,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 52, left: 44, right: 44 },
      bufferPages: true,
      info: {
        Title: meta.reportTitle,
        Author: meta.organizationName ?? 'Avizaa LTD — Avizaa DPP',
        Subject: 'EU Battery Regulation (EU) 2023/1542 Compliance Gap Audit Report',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 88;
    const generatedAt = (meta.generatedAtIso ?? new Date().toISOString()).replace('T', ' ').slice(0, 19) + ' UTC';

    const ensureSpace = (minHeight: number) => {
      if (doc.y + minHeight > doc.page.height - 68) {
        doc.addPage();
      }
    };

    // 1. Branded Nordic Petrol Header Banner
    doc.save();
    doc.rect(0, 0, pageWidth, 118).fill('#0f242c');
    doc.rect(44, 24, 30, 30).fill('#158c6e');
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('AZ', 44, 33, { width: 30, align: 'center' });

    doc
      .fillColor('#7fe3c4')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('AVIZAA DPP · REGULATION (EU) 2023/1542 · GUIDANCE V5', 84, 25);

    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(meta.reportTitle, 84, 39, { width: contentWidth - 45 });

    const subMetaParts = [
      meta.organizationName ? `Operator: ${meta.organizationName}` : null,
      `Category: ${report.batteryCategory}`,
      `BMS: ${report.hasBms ? 'Equipped (Pts 62–66 Mandatory)' : 'None'}`,
      `Generated: ${generatedAt}`,
    ].filter(Boolean);

    doc
      .fillColor('#b8cfd6')
      .font('Helvetica')
      .fontSize(8.5)
      .text(subMetaParts.join('  |  '), 44, 86, { width: contentWidth });

    if (meta.gs1Path || meta.uniqueIdentifier) {
      doc
        .fillColor('#9be7cf')
        .font('Courier')
        .fontSize(8)
        .text(
          meta.gs1Path ? `GS1 Digital Link: ${meta.gs1Path}` : `UID: ${meta.uniqueIdentifier}`,
          44,
          100,
          { width: contentWidth },
        );
    }
    doc.restore();

    doc.y = 136;

    // 2. Executive Readiness Summary Box
    const score = report.readinessScorePercent;
    const scoreColor = score >= 90 ? '#158c6e' : score >= 50 ? '#c47f17' : '#b83227';

    doc.save();
    doc.roundedRect(44, doc.y, contentWidth, 72, 6).fillAndStroke('#f6f4ef', '#dcd8cf');

    // Score pill
    doc.roundedRect(58, doc.y + 14, 78, 44, 6).fill(scoreColor);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(20)
      .text(`${score}%`, 58, doc.y + 26, { width: 78, align: 'center' });

    const statusLabel = report.compliantForFeb2027
      ? 'COMPLIANT FOR 18 FEBRUARY 2027'
      : 'ACTION REQUIRED BEFORE 18 FEBRUARY 2027';

    doc
      .fillColor(scoreColor)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(statusLabel, 152, doc.y + 16);

    doc
      .fillColor('#243840')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Populated Required: ${report.summary.populatedRequiredCount} / ${report.summary.requiredCount}   ·   ` +
          `Missing Mandatory: ${report.summary.missingMandatoryCount}   ·   ` +
          `Missing BMS SoH (62–66): ${report.summary.missingBmsCount}   ·   ` +
          `Missing SHA-256 Hashes: ${report.summary.missingIntegrityHashCount}`,
        152,
        doc.y + 34,
        { width: contentWidth - 122 },
      );

    doc
      .fillColor('#5b6d75')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Dormant for Feb 2027 (Points 17–23 & 45): ${report.summary.dormantFeb2027Count} fields retained in schema (excluded from launch readiness penalty).`,
        152,
        doc.y + 52,
        { width: contentWidth - 122 },
      );
    doc.restore();

    doc.y += 90;

    // Helper to render a gap section
    const renderGapSection = (heading: string, accentHex: string, items: readonly GapItem[]) => {
      if (items.length === 0) return;
      ensureSpace(62);

      doc.save();
      doc.rect(44, doc.y, 4, 18).fill(accentHex);
      doc
        .fillColor('#0f242c')
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .text(`${heading} (${items.length})`, 56, doc.y + 2);
      doc.restore();

      doc.y += 26;

      for (const item of items) {
        ensureSpace(44);
        const startY = doc.y;

        doc
          .fillColor('#556870')
          .font('Courier-Bold')
          .fontSize(8)
          .text(`POINT ${item.pointNumber}  ·  ${item.annexReference}  ·  [${item.accessTier}]`, 44, startY);

        doc
          .fillColor('#112229')
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(item.label, 44, doc.y + 1, { width: contentWidth });

        doc
          .fillColor('#4a5c63')
          .font('Helvetica')
          .fontSize(8.2)
          .text(item.reason, 44, doc.y + 1, { width: contentWidth });

        doc.y += 6;
        doc
          .moveTo(44, doc.y)
          .lineTo(44 + contentWidth, doc.y)
          .lineWidth(0.5)
          .strokeColor('#e2dfd7')
          .stroke();
        doc.y += 7;
      }

      doc.y += 6;
    };

    if (report.compliantForFeb2027) {
      ensureSpace(44);
      doc.save();
      doc.roundedRect(44, doc.y, contentWidth, 38, 5).fill('#e6f5ef');
      doc
        .fillColor('#0d5945')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(
          'All mandatory 18 February 2027 EU Battery Passport fields, BMS State of Health parameters, and document SHA-256 hashes are satisfied.',
          56,
          doc.y + 11,
          { width: contentWidth - 24 },
        );
      doc.restore();
      doc.y += 52;
    } else {
      renderGapSection('Missing BMS State of Health Parameters (Points 62–66)', '#c47f17', report.missingBmsFields);
      renderGapSection('Document Links Missing SHA-256 Integrity Hashes', '#c47f17', report.missingDocumentIntegrityHashes);
      renderGapSection('Missing Mandatory Data Points for 18 February 2027', '#b83227', report.missingMandatory);
    }

    // 3. Dormant Feb 2027 Tracker
    ensureSpace(65);
    doc.save();
    doc.rect(44, doc.y, 4, 18).fill('#2f649e');
    doc
      .fillColor('#0f242c')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(`Dormant / Phased Post-Feb 2027 Fields (${report.dormantFeb2027.length})`, 56, doc.y + 2);
    doc.restore();
    doc.y += 24;

    for (const d of report.dormantFeb2027) {
      ensureSpace(22);
      doc
        .fillColor('#33474f')
        .font('Helvetica')
        .fontSize(8.5)
        .text(
          `Point ${d.pointNumber} (${d.code}): ${d.label} — ${d.populated ? 'Pre-populated' : 'Dormant for Feb 2027'}`,
          44,
          doc.y,
          { width: contentWidth },
        );
      doc.y += 4;
    }

    // Page footers on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc
        .fillColor('#73848c')
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `Avizaa DPP (Avizaa LTD) · EU Digital Battery Passport Readiness Audit · Page ${i + 1} of ${range.count}`,
          44,
          doc.page.height - 32,
          { width: contentWidth, align: 'center' },
        );
    }

    doc.end();
  });
}
