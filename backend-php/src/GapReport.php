<?php
declare(strict_types=1);

namespace AvizaaDpp;

/**
 * EU Digital Battery Passport Compliance Gap Report Engine
 * Baseline: Regulation (EU) 2023/1542 — Guidance Document v5 (23 Dec 2026), Deadline 18 Feb 2027.
 */
final class GapReport
{
    /**
     * @param list<array<string, mixed>> $fields
     * @return array<string, mixed>
     */
    public static function generate(
        Catalog $catalog,
        string $batteryCategory,
        bool $hasBms,
        bool $isRechargeable,
        bool $isStationaryBess,
        array $fields
    ): array {
        $fieldMap = [];
        foreach ($fields as $f) {
            $pt = (int) ($f['pointNumber'] ?? 0);
            if ($pt > 0 && !isset($fieldMap[$pt])) {
                $fieldMap[$pt] = $f;
            }
        }

        $requiredCount = 0;
        $populatedRequiredCount = 0;
        $missingMandatory = [];
        $missingBmsFields = [];
        $missingDocHashes = [];
        $dormantFeb2027 = [];

        foreach ($catalog->all() as $def) {
            $pt = (int) $def['pointNumber'];
            $snap = $fieldMap[$pt] ?? null;
            $populated = self::isPopulated($snap);

            if (!empty($def['dormantFeb2027'])) {
                $dormantFeb2027[] = [
                    'pointNumber' => $pt,
                    'code' => $def['code'],
                    'label' => $def['label'],
                    'populated' => $populated,
                    'note' => 'Dormant/optional for 18 Feb 2027 pending delegated acts (Guidance v5).',
                ];
                continue;
            }

            if (!empty($def['isRepetition']) || $pt === 72) {
                continue;
            }

            [$required, $isBmsSpecific, $reason] = self::evaluateRule(
                $def,
                $batteryCategory,
                $hasBms,
                $isRechargeable,
                $isStationaryBess
            );

            if (!$required) {
                continue;
            }

            $requiredCount++;
            if ($populated) {
                $populatedRequiredCount++;
                if (
                    !empty($def['requiresDocHash']) &&
                    !empty($snap['documentUrl']) &&
                    empty($snap['integritySha256'])
                ) {
                    $missingDocHashes[] = [
                        'pointNumber' => $pt,
                        'code' => $def['code'],
                        'label' => $def['label'],
                        'accessTier' => $def['accessTier'],
                        'annexReference' => $def['annexReference'],
                        'reason' => 'Document URL is present but SHA-256 integrity hash is missing.',
                    ];
                }
            } else {
                $item = [
                    'pointNumber' => $pt,
                    'code' => $def['code'],
                    'label' => $def['label'],
                    'accessTier' => $def['accessTier'],
                    'annexReference' => $def['annexReference'],
                    'reason' => $reason,
                ];
                if ($isBmsSpecific) {
                    $missingBmsFields[] = $item;
                } else {
                    $missingMandatory[] = $item;
                }
            }
        }

        $score = $requiredCount > 0 ? (int) round(($populatedRequiredCount / $requiredCount) * 100) : 100;
        $compliant = count($missingMandatory) === 0 && count($missingBmsFields) === 0;

        return [
            'regulatoryBaseline' => 'Regulation (EU) 2023/1542 — Guidance Document v5 (23 Dec 2026)',
            'deadline' => '2027-02-18',
            'batteryCategory' => $batteryCategory,
            'hasBms' => $hasBms,
            'isRechargeable' => $isRechargeable,
            'isStationaryBess' => $isStationaryBess,
            'readinessScorePercent' => $score,
            'compliantForFeb2027' => $compliant,
            'summary' => [
                'requiredCount' => $requiredCount,
                'populatedRequiredCount' => $populatedRequiredCount,
                'missingMandatoryCount' => count($missingMandatory),
                'missingBmsCount' => count($missingBmsFields),
                'missingIntegrityHashCount' => count($missingDocHashes),
                'dormantFeb2027Count' => count($dormantFeb2027),
            ],
            'missingMandatory' => $missingMandatory,
            'missingBmsFields' => $missingBmsFields,
            'missingDocumentIntegrityHashes' => $missingDocHashes,
            'dormantFeb2027' => $dormantFeb2027,
        ];
    }

    /** @param array<string, mixed>|null $field */
    private static function isPopulated(?array $field): bool
    {
        if ($field === null) {
            return false;
        }
        if (!empty($field['documentUrl']) && trim((string) $field['documentUrl']) !== '') {
            return true;
        }
        $val = $field['value'] ?? null;
        if ($val === null) {
            return false;
        }
        if (is_string($val)) {
            return trim($val) !== '';
        }
        if (is_array($val)) {
            return count($val) > 0;
        }
        return true;
    }

    /**
     * @param array<string, mixed> $point
     * @return array{0:bool, 1:bool, 2:string}
     */
    private static function evaluateRule(
        array $point,
        string $category,
        bool $hasBms,
        bool $isRechargeable,
        bool $isStationaryBess
    ): array {
        if (!empty($point['requiresBms'])) {
            if ($hasBms) {
                return [
                    true,
                    true,
                    'Mandatory State of Health parameter (points 62–66) for batteries equipped with a BMS.',
                ];
            }
            return [false, false, ''];
        }

        $rule = match ($category) {
            'EV' => (string) $point['evRule'],
            'LMT' => (string) $point['lmtRule'],
            default => (string) $point['industrialRule'],
        };

        if ($rule === 'MANDATORY') {
            return [true, false, "Mandatory for {$category} batteries under {$point['annexReference']}."];
        }

        if ($rule === 'CONDITIONAL') {
            $pt = (int) $point['pointNumber'];
            if (in_array($pt, [31, 32, 36, 37, 39], true) && $isRechargeable) {
                return [true, false, "Required for rechargeable {$category} batteries."];
            }
            if ($pt === 50 && $isStationaryBess) {
                return [true, false, 'Required for stationary battery energy storage systems (BESS).'];
            }
        }

        return [false, false, ''];
    }
}
