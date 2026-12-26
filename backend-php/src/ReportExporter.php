<?php
declare(strict_types=1);

namespace AvizaaDpp;

/**
 * Zero-dependency branded PDF 1.4 and RFC-4180 CSV Compliance Gap Report exporter
 * for IONOS Shared Hosting.
 */
final class ReportExporter
{
    /**
     * @param array<string, mixed> $report
     * @param array<string, mixed> $meta
     */
    public static function renderCsv(array $report, array $meta = []): string
    {
        $fp = fopen('php://temp', 'r+');
        if ($fp === false) {
            return '';
        }

        fputcsv($fp, ['Avizaa DPP — EU Battery Passport Compliance Gap Report']);
        fputcsv($fp, ['Baseline', (string) ($report['regulatoryBaseline'] ?? '')]);
        fputcsv($fp, ['Deadline', (string) ($report['deadline'] ?? '2027-02-18')]);
        fputcsv($fp, ['Model', (string) ($meta['modelName'] ?? 'Ad-Hoc Evaluation')]);
        fputcsv($fp, ['GS1 Path', (string) ($meta['gs1Path'] ?? 'N/A')]);
        fputcsv($fp, ['Readiness Score (%)', (string) ($report['readinessScorePercent'] ?? 0)]);
        fputcsv($fp, ['Feb 2027 Compliant', !empty($report['compliantForFeb2027']) ? 'YES' : 'NO']);
        fputcsv($fp, []);
        fputcsv($fp, ['Status', 'Point #', 'Code', 'Label', 'Access Tier', 'Annex Ref', 'Reason / Note']);

        foreach (($report['missingBmsFields'] ?? []) as $item) {
            fputcsv($fp, [
                'MISSING_BMS',
                $item['pointNumber'] ?? '',
                $item['code'] ?? '',
                $item['label'] ?? '',
                $item['accessTier'] ?? '',
                $item['annexReference'] ?? '',
                $item['reason'] ?? '',
            ]);
        }
        foreach (($report['missingMandatory'] ?? []) as $item) {
            fputcsv($fp, [
                'MISSING_MANDATORY',
                $item['pointNumber'] ?? '',
                $item['code'] ?? '',
                $item['label'] ?? '',
                $item['accessTier'] ?? '',
                $item['annexReference'] ?? '',
                $item['reason'] ?? '',
            ]);
        }
        foreach (($report['missingDocumentIntegrityHashes'] ?? []) as $item) {
            fputcsv($fp, [
                'MISSING_DOC_HASH',
                $item['pointNumber'] ?? '',
                $item['code'] ?? '',
                $item['label'] ?? '',
                $item['accessTier'] ?? '',
                $item['annexReference'] ?? '',
                $item['reason'] ?? '',
            ]);
        }
        foreach (($report['dormantFeb2027'] ?? []) as $item) {
            fputcsv($fp, [
                'DORMANT_FEB_2027',
                $item['pointNumber'] ?? '',
                $item['code'] ?? '',
                $item['label'] ?? '',
                'PUBLIC',
                'Guidance v5',
                $item['note'] ?? '',
            ]);
        }

        rewind($fp);
        $csv = (string) stream_get_contents($fp);
        fclose($fp);
        return $csv;
    }

    /**
     * Generates a valid, self-contained branded PDF 1.4 document with Avizaa Nordic Petrol header,
     * readiness KPI summary, and paginated gap findings (zero external dependencies).
     *
     * @param array<string, mixed> $report
     * @param array<string, mixed> $meta
     */
    public static function renderPdf(array $report, array $meta = []): string
    {
        $summary = is_array($report['summary'] ?? null) ? $report['summary'] : [];
        $score = (int) ($report['readinessScorePercent'] ?? 0);
        $compliant = !empty($report['compliantForFeb2027']);
        $model = (string) ($meta['modelName'] ?? 'Battery Passport Evaluation');
        $gs1 = (string) ($meta['gs1Path'] ?? 'N/A');
        $generated = gmdate('Y-m-d H:i') . ' UTC';

        $lines = [];
        $lines[] = ['bold', 'Summary Metrics'];
        $lines[] = ['text', sprintf(
            'Readiness Score: %d%%   |   Status: %s   |   Category: %s   |   BMS: %s',
            $score,
            $compliant ? 'COMPLIANT FOR FEB 2027' : 'ACTION REQUIRED',
            (string) ($report['batteryCategory'] ?? 'N/A'),
            !empty($report['hasBms']) ? 'Yes' : 'No'
        )];
        $lines[] = ['text', sprintf(
            'Required: %d   |   Populated: %d   |   Missing Mandatory: %d   |   Missing BMS (62-66): %d   |   Dormant: %d',
            (int) ($summary['requiredCount'] ?? 0),
            (int) ($summary['populatedRequiredCount'] ?? 0),
            (int) ($summary['missingMandatoryCount'] ?? 0),
            (int) ($summary['missingBmsCount'] ?? 0),
            (int) ($summary['dormantFeb2027Count'] ?? 0)
        )];
        $lines[] = ['spacer', ''];

        $bmsGaps = is_array($report['missingBmsFields'] ?? null) ? $report['missingBmsFields'] : [];
        if (count($bmsGaps) > 0) {
            $lines[] = ['bold', 'Missing Mandatory BMS State of Health Fields (Points 62-66)'];
            foreach ($bmsGaps as $g) {
                $lines[] = ['text', sprintf(
                    '  #%02d [%s] %s - %s',
                    (int) ($g['pointNumber'] ?? 0),
                    (string) ($g['accessTier'] ?? 'LEGITIMATE_INTEREST'),
                    (string) ($g['label'] ?? ''),
                    (string) ($g['reason'] ?? '')
                )];
            }
            $lines[] = ['spacer', ''];
        }

        $mandGaps = is_array($report['missingMandatory'] ?? null) ? $report['missingMandatory'] : [];
        if (count($mandGaps) > 0) {
            $lines[] = ['bold', 'Missing Mandatory EU Passport Fields'];
            foreach ($mandGaps as $g) {
                $lines[] = ['text', sprintf(
                    '  #%02d [%s] %s (%s)',
                    (int) ($g['pointNumber'] ?? 0),
                    (string) ($g['accessTier'] ?? 'PUBLIC'),
                    (string) ($g['label'] ?? ''),
                    (string) ($g['annexReference'] ?? '')
                )];
            }
            $lines[] = ['spacer', ''];
        }

        if (count($bmsGaps) === 0 && count($mandGaps) === 0) {
            $lines[] = ['bold', 'Zero Mandatory Gaps Detected'];
            $lines[] = ['text', 'All mandatory Regulation (EU) 2023/1542 Guidance v5 fields are populated for 18 Feb 2027.'];
        }

        // Wrap long lines cleanly to 88 characters
        $wrapped = [];
        foreach ($lines as [$style, $content]) {
            if ($style === 'spacer') {
                $wrapped[] = ['spacer', ''];
                continue;
            }
            foreach (explode("\n", wordwrap($content, 88, "\n", true)) as $chunk) {
                $wrapped[] = [$style, $chunk];
            }
        }

        // Paginate into A4 pages (595 x 842 pt)
        $pagesContent = [];
        $pageIdx = 0;
        $y = 690;
        $buf = self::pdfHeaderBand($model, $gs1, $generated, $score, $compliant);

        foreach ($wrapped as [$style, $text]) {
            if ($y < 64) {
                $buf .= self::pdfFooter($pageIdx + 1);
                $pagesContent[] = $buf;
                $pageIdx++;
                $buf = '';
                $y = 785;
            }
            if ($style === 'spacer') {
                $y -= 8;
                continue;
            }
            $font = $style === 'bold' ? 'F2' : 'F1';
            $size = $style === 'bold' ? 11 : 9.5;
            $color = $style === 'bold' ? '0.04 0.15 0.20 rg' : '0.15 0.20 0.23 rg';
            $buf .= sprintf(
                "BT /%s %.1f Tf %s 45 %.1f Td (%s) Tj ET\n",
                $font,
                $size,
                $color,
                $y,
                self::escapePdfText($text)
            );
            $y -= ($style === 'bold' ? 16 : 13.5);
        }
        $buf .= self::pdfFooter($pageIdx + 1);
        $pagesContent[] = $buf;

        return self::assemblePdfDocument($pagesContent);
    }

    private static function pdfHeaderBand(
        string $model,
        string $gs1,
        string $generated,
        int $score,
        bool $compliant
    ): string {
        $s = "0.043 0.145 0.196 rg 0 730 595 112 re f\n"; // Nordic Petrol banner
        $s .= "0.082 0.604 0.451 rg 0 726 595 4 re f\n";   // Emerald accent stripe
        $s .= sprintf(
            "BT /F2 17 Tf 1 1 1 rg 45 804 Td (%s) Tj ET\n",
            self::escapePdfText('AVIZAA DPP - EU Battery Passport Readiness Audit')
        );
        $s .= sprintf(
            "BT /F1 10 Tf 0.82 0.90 0.92 rg 45 784 Td (%s) Tj ET\n",
            self::escapePdfText("Model: $model   |   GS1: $gs1")
        );
        $s .= sprintf(
            "BT /F1 9 Tf 0.72 0.85 0.88 rg 45 766 Td (%s) Tj ET\n",
            self::escapePdfText("Regulation (EU) 2023/1542 (Guidance v5, Deadline 18 Feb 2027) | Generated: $generated")
        );
        $badgeColor = $compliant ? '0.082 0.604 0.451 rg' : '0.72 0.47 0.12 rg';
        $s .= "$badgeColor 45 738 155 20 re f\n";
        $s .= sprintf(
            "BT /F2 9.5 Tf 1 1 1 rg 54 745 Td (%s) Tj ET\n",
            self::escapePdfText(sprintf('READINESS: %d%% (%s)', $score, $compliant ? 'READY' : 'GAPS'))
        );
        return $s;
    }

    private static function pdfFooter(int $pageNum): string
    {
        return sprintf(
            "0.85 0.85 0.85 RG 0.5 w 45 48 m 550 48 l S\nBT /F1 8 Tf 0.45 0.50 0.54 rg 45 34 Td (%s) Tj ET\n",
            self::escapePdfText("Avizaa LTD - Digital Battery Passport Platform | Page $pageNum")
        );
    }

    private static function escapePdfText(string $text): string
    {
        $ascii = preg_replace('/[^\x20-\x7E]/', '-', $text) ?? $text;
        return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $ascii);
    }

    /** @param list<string> $pagesContent */
    private static function assemblePdfDocument(array $pagesContent): string
    {
        $objects = [];
        // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
        $objects[1] = '';
        $objects[2] = '';
        $objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
        $objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

        $pageObjIds = [];
        $nextId = 5;
        foreach ($pagesContent as $stream) {
            $contentId = $nextId++;
            $pageId = $nextId++;
            $objects[$contentId] = sprintf("<< /Length %d >>\nstream\n%sendstream", strlen($stream), $stream);
            $objects[$pageId] = sprintf(
                '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>',
                $contentId
            );
            $pageObjIds[] = "$pageId 0 R";
        }

        $objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        $objects[2] = sprintf('<< /Type /Pages /Kids [%s] /Count %d >>', implode(' ', $pageObjIds), count($pageObjIds));

        ksort($objects);
        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $id => $body) {
            $offsets[$id] = strlen($pdf);
            $pdf .= "$id 0 obj\n$body\nendobj\n";
        }

        $xrefOffset = strlen($pdf);
        $total = count($objects) + 1;
        $pdf .= "xref\n0 $total\n0000000000 65535 f \n";
        for ($i = 1; $i < $total; $i++) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
        }
        $pdf .= "trailer\n<< /Size $total /Root 1 0 R >>\nstartxref\n$xrefOffset\n%%EOF\n";
        return $pdf;
    }
}
