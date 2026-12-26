<?php
declare(strict_types=1);

namespace AvizaaDpp;

use RuntimeException;

/**
 * Outbound HTTPS external LLM client (Gemini / OpenAI-compatible) for IONOS Shared Hosting.
 * Zero local ML/LLM models are ever installed or executed.
 */
final class LlmClient
{
    public function __construct(private readonly Env $env)
    {
    }

    public function isConfigured(): bool
    {
        return $this->env->llmApiKey() !== '';
    }

    public function model(): string
    {
        return $this->env->llmModel();
    }

    /**
     * @param list<array{role:string,content:string}> $messages
     */
    public function completeChat(array $messages, int $maxTokens = 1024, bool $jsonMode = false): string
    {
        if (!$this->isConfigured()) {
            throw new RuntimeException('LLM_NOT_CONFIGURED');
        }

        $url = $this->env->llmBaseUrl() . '/chat/completions';
        $body = [
            'model' => $this->env->llmModel(),
            'messages' => $messages,
            'temperature' => 0.1,
            'max_tokens' => $maxTokens,
        ];
        if ($jsonMode) {
            $body['response_format'] = ['type' => 'json_object'];
        }

        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Unable to initialize cURL for external LLM API.');
        }

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 45,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $this->env->llmApiKey(),
            ],
            CURLOPT_POSTFIELDS => (string) json_encode($body),
        ]);

        $response = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($response === false) {
            throw new RuntimeException("External LLM network error: $curlErr");
        }
        if ($httpCode < 200 || $httpCode >= 300) {
            throw new RuntimeException("External LLM API returned HTTP $httpCode: " . substr($response, 0, 500));
        }

        $decoded = json_decode($response, true);
        $content = $decoded['choices'][0]['message']['content'] ?? null;
        if (!is_string($content) || trim($content) === '') {
            throw new RuntimeException('External LLM API returned empty message content.');
        }
        return $content;
    }

    /**
     * Lightweight pure-PHP PDF text extractor (handles uncompressed & FlateDecode streams).
     */
    public static function extractTextFromPdfBytes(string $pdfBytes): string
    {
        $chunks = [];
        if (preg_match_all('/stream\r?\n(.*?)\r?\nendstream/s', $pdfBytes, $matches)) {
            foreach ($matches[1] as $rawStream) {
                $decoded = @gzuncompress($rawStream);
                if ($decoded === false) {
                    $decoded = @gzinflate($rawStream);
                }
                $textSrc = $decoded !== false ? $decoded : $rawStream;
                if (preg_match_all('/\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\)\s*Tj/s', $textSrc, $tj)) {
                    foreach ($tj[1] as $s) {
                        $chunks[] = stripcslashes($s);
                    }
                }
                if (preg_match_all('/\[(.*?)\]\s*TJ/s', $textSrc, $tjArr)) {
                    foreach ($tjArr[1] as $arrBody) {
                        if (preg_match_all('/\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\)/s', $arrBody, $sub)) {
                            $chunks[] = implode('', array_map('stripcslashes', $sub[1]));
                        }
                    }
                }
            }
        }

        $extracted = trim(preg_replace('/\s+/', ' ', implode("\n", $chunks)) ?? '');
        if ($extracted !== '') {
            return substr($extracted, 0, 28000);
        }

        // Fallback printable ASCII scan
        $fallback = preg_replace('/[^\x20-\x7E\r\n]+/', ' ', $pdfBytes) ?? '';
        return substr(trim(preg_replace('/\s+/', ' ', $fallback) ?? ''), 0, 28000);
    }

    /**
     * Answers Repair & Disposal questions grounded strictly in fields authorized for caller's RBAC tier.
     *
     * @param array<string, mixed> $passport
     * @param list<array<string, mixed>> $authorizedFields
     * @param array<string, mixed> $auth
     * @param list<array{role:string,content:string}> $history
     * @return array<string, mixed>
     */
    public function answerRepairChat(
        array $passport,
        array $authorizedFields,
        array $auth,
        string $message,
        array $history = []
    ): array {
        $tier = (string) ($auth['accessTier'] ?? 'PUBLIC');
        $cited = array_map(static fn (array $f): int => (int) $f['pointNumber'], $authorizedFields);

        if (!$this->isConfigured()) {
            $byPt = [];
            foreach ($authorizedFields as $f) {
                $byPt[(int) $f['pointNumber']] = $f;
            }
            $parts = [
                sprintf(
                    'Battery: %s (%s, %.2f kWh) — Active Access Tier: %s.',
                    (string) ($passport['modelName'] ?? 'EU Battery'),
                    (string) ($passport['batteryCategory'] ?? 'EV'),
                    (float) ($passport['capacityKwh'] ?? 0),
                    $tier
                ),
            ];
            if (isset($byPt[12])) {
                $parts[] = 'Chemistry (#12): ' . self::stringifyVal($byPt[12]['value']);
            }
            if (isset($byPt[14])) {
                $parts[] = 'Extinguishing Agent (#14): ' . self::stringifyVal($byPt[14]['value']);
            }
            if (isset($byPt[44])) {
                $parts[] = 'End-of-Life & Disposal (#44): ' . self::stringifyVal($byPt[44]['value']);
            }
            if ($tier === 'PUBLIC') {
                $parts[] = 'Note: Detailed dismantling manuals, spare parts, and BMS diagnostics require Legitimate Interest sign-in (EU Art. 77(2)).';
            } else {
                if (isset($byPt[48])) {
                    $parts[] = 'Dismantling Manual (#48): ' . self::stringifyVal($byPt[48]['value']);
                }
                if (isset($byPt[49])) {
                    $parts[] = 'Safety & Protective Measures (#49): ' . self::stringifyVal($byPt[49]['value']);
                }
            }
            return [
                'accessTierUsed' => $tier,
                'reply' => implode("\n\n", $parts),
                'citedPoints' => array_values(array_intersect($cited, [12, 13, 14, 44, 47, 48, 49, 62, 67])),
                'fallbackMode' => true,
            ];
        }

        $contextLines = [];
        foreach ($authorizedFields as $f) {
            $unit = !empty($f['unit']) ? ' ' . $f['unit'] : '';
            $contextLines[] = sprintf(
                '#%d %s (%s): %s%s',
                (int) $f['pointNumber'],
                (string) $f['label'],
                (string) $f['accessTier'],
                self::stringifyVal($f['value']),
                $unit
            );
        }

        $systemPrompt = "You are Avizaa DPP Repair & Disposal Assistant compliant with Regulation (EU) 2023/1542.\n"
            . "Caller Access Tier: {$tier}. Use ONLY the authorized battery passport data below.\n"
            . "NEVER invent or speculate about restricted fields not present in the context. Cite point numbers like (#14).\n\n"
            . "BATTERY: {$passport['modelName']} ({$passport['batteryCategory']}, {$passport['capacityKwh']} kWh)\n"
            . implode("\n", $contextLines);

        $msgs = [['role' => 'system', 'content' => $systemPrompt]];
        foreach (array_slice($history, -8) as $turn) {
            $msgs[] = ['role' => $turn['role'], 'content' => $turn['content']];
        }
        $msgs[] = ['role' => 'user', 'content' => $message];

        $reply = $this->completeChat($msgs, 900, false);
        return [
            'accessTierUsed' => $tier,
            'reply' => $reply,
            'citedPoints' => array_values(array_slice($cited, 0, 12)),
            'fallbackMode' => false,
        ];
    }

    /**
     * Extracts EU 72-point Battery Passport fields from datasheet text using external LLM API.
     *
     * @return array<string, mixed>
     */
    public function extractPassportFields(
        Catalog $catalog,
        string $datasheetText,
        string $batteryCategory,
        bool $hasBms,
        bool $isRechargeable,
        bool $isStationaryBess
    ): array {
        $catalogBrief = [];
        foreach ($catalog->all() as $pt) {
            if (!empty($pt['dormantFeb2027']) || !empty($pt['isRepetition'])) {
                continue;
            }
            $catalogBrief[] = "{$pt['pointNumber']}:{$pt['code']} ({$pt['label']})";
        }

        $prompt = "Extract EU Battery Passport fields from the battery datasheet text below.\n"
            . "Return ONLY compact minified JSON with key \"fields\": array of {\"pointNumber\":int,\"value\":any,\"unit\":string|null,\"confidence\":number}.\n"
            . "Omit missing fields. Keep values concise.\n\n"
            . "CATALOG:\n" . implode("\n", $catalogBrief) . "\n\n"
            . "DATASHEET:\n" . substr($datasheetText, 0, 18000);

        $raw = $this->completeChat([
            ['role' => 'system', 'content' => 'You are an EU Battery Regulation (EU) 2023/1542 datasheet extractor. Output valid JSON only.'],
            ['role' => 'user', 'content' => $prompt],
        ], 4096, true);

        $cleaned = preg_replace('/^```json\s*|\s*```$/i', '', trim($raw)) ?? trim($raw);
        $decoded = json_decode($cleaned, true);
        $rawFields = is_array($decoded['fields'] ?? null) ? $decoded['fields'] : [];

        $extracted = [];
        foreach ($rawFields as $item) {
            $pt = (int) ($item['pointNumber'] ?? 0);
            $def = $catalog->get($pt);
            if ($def === null || !array_key_exists('value', $item) || $item['value'] === null) {
                continue;
            }
            $extracted[] = [
                'pointNumber' => $pt,
                'code' => $def['code'],
                'label' => $def['label'],
                'accessTier' => $def['accessTier'],
                'value' => $item['value'],
                'unit' => isset($item['unit']) && is_string($item['unit']) ? $item['unit'] : null,
                'confidence' => isset($item['confidence']) ? (float) $item['confidence'] : 0.85,
            ];
        }

        $gapReport = GapReport::generate(
            $catalog,
            $batteryCategory,
            $hasBms,
            $isRechargeable,
            $isStationaryBess,
            $extracted
        );

        return [
            'llmModel' => $this->model(),
            'extractedFields' => $extracted,
            'gapReport' => $gapReport,
        ];
    }

    private static function stringifyVal(mixed $val): string
    {
        if (is_string($val)) {
            return $val;
        }
        if (is_scalar($val)) {
            return (string) $val;
        }
        return (string) json_encode($val, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
