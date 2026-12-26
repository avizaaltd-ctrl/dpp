<?php
declare(strict_types=1);

namespace AvizaaDpp;

use PDO;

/**
 * EU Battery Passport 72-point Catalog loader & Regulation (EU) 2023/1542 scope validator.
 */
final class Catalog
{
    /** @var array<int, array<string, mixed>> */
    private array $byPoint = [];

    public function __construct(PDO $pdo)
    {
        $stmt = $pdo->query('SELECT * FROM data_point_catalog ORDER BY point_number ASC');
        foreach ($stmt->fetchAll() as $row) {
            $pt = (int) $row['point_number'];
            $this->byPoint[$pt] = [
                'pointNumber' => $pt,
                'code' => (string) $row['code'],
                'label' => (string) $row['label'],
                'section' => (string) $row['section'],
                'annexReference' => (string) $row['annex_reference'],
                'accessTier' => (string) $row['access_tier'],
                'valueType' => (string) $row['value_type'],
                'evRule' => (string) $row['ev_rule'],
                'lmtRule' => (string) $row['lmt_rule'],
                'industrialRule' => (string) $row['industrial_rule'],
                'requiresBms' => ((int) $row['requires_bms']) === 1,
                'dormantFeb2027' => ((int) $row['dormant_feb_2027']) === 1,
                'isRepetition' => ((int) $row['is_repetition']) === 1,
                'requiresDocHash' => ((int) $row['requires_doc_hash']) === 1,
            ];
        }
    }

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        return array_values($this->byPoint);
    }

    /** @return array<string, mixed>|null */
    public function get(int $pointNumber): ?array
    {
        return $this->byPoint[$pointNumber] ?? null;
    }

    /**
     * Enforces EU Battery Regulation scope (Feb 18, 2027 deadline):
     * - Allowed: EV, LMT, INDUSTRIAL_GT_2KWH (> 2 kWh)
     * - Rejected: PORTABLE, SLI, INDUSTRIAL <= 2 kWh
     *
     * @return array{valid:bool,category?:string,reason?:string}
     */
    public static function validateBatteryScope(string $rawCategory, float $capacityKwh): array
    {
        $norm = strtoupper(trim(str_replace([' ', '-'], '_', $rawCategory)));

        if (in_array($norm, ['PORTABLE', 'PORTABLE_BATTERY'], true)) {
            return [
                'valid' => false,
                'reason' => 'Portable batteries are exempt from the EU Battery Passport requirement (covered by separate QR rules).',
            ];
        }
        if (in_array($norm, ['SLI', 'SLI_BATTERY', 'STARTER'], true)) {
            return [
                'valid' => false,
                'reason' => 'Conventional SLI batteries are exempt from the EU Battery Passport requirement.',
            ];
        }
        if ($capacityKwh <= 0) {
            return ['valid' => false, 'reason' => 'Battery capacity (kWh) must be greater than zero.'];
        }
        if (in_array($norm, ['EV', 'ELECTRIC_VEHICLE'], true)) {
            return ['valid' => true, 'category' => 'EV'];
        }
        if (in_array($norm, ['LMT', 'LIGHT_MEANS_OF_TRANSPORT'], true)) {
            return ['valid' => true, 'category' => 'LMT'];
        }
        if (in_array($norm, ['INDUSTRIAL', 'INDUSTRIAL_GT_2KWH', 'BESS', 'STATIONARY_BESS'], true)) {
            if ($capacityKwh <= 2.0) {
                return [
                    'valid' => false,
                    'reason' => 'Industrial batteries must exceed 2 kWh capacity to fall under EU Battery Passport obligations.',
                ];
            }
            return ['valid' => true, 'category' => 'INDUSTRIAL_GT_2KWH'];
        }

        return [
            'valid' => false,
            'reason' => "Unsupported battery category '$rawCategory'. Allowed in-scope categories: EV, LMT, INDUSTRIAL_GT_2KWH (> 2 kWh).",
        ];
    }
}
