<?php
declare(strict_types=1);

namespace AvizaaDpp;

/**
 * Lightweight zero-dependency .env loader for IONOS Shared Hosting.
 */
final class Env
{
    /** @var array<string, string> */
    private array $values = [];

    /** @param array<string, string> $overrides */
    public function __construct(?string $envFilePath = null, array $overrides = [])
    {
        if ($envFilePath !== null && is_file($envFilePath) && is_readable($envFilePath)) {
            $lines = file($envFilePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if ($lines !== false) {
                foreach ($lines as $line) {
                    $trimmed = trim($line);
                    if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                        continue;
                    }
                    $eqPos = strpos($trimmed, '=');
                    if ($eqPos === false) {
                        continue;
                    }
                    $key = trim(substr($trimmed, 0, $eqPos));
                    $val = trim(substr($trimmed, $eqPos + 1));
                    if (
                        (str_starts_with($val, '"') && str_ends_with($val, '"')) ||
                        (str_starts_with($val, "'") && str_ends_with($val, "'"))
                    ) {
                        $val = substr($val, 1, -1);
                    }
                    $this->values[$key] = $val;
                }
            }
        }

        foreach ($overrides as $k => $v) {
            $this->values[$k] = $v;
        }
    }

    public function get(string $key, string $default = ''): string
    {
        if (array_key_exists($key, $this->values)) {
            return $this->values[$key];
        }
        $sys = getenv($key);
        if ($sys !== false) {
            return (string) $sys;
        }
        if (isset($_ENV[$key])) {
            return (string) $_ENV[$key];
        }
        return $default;
    }

    public function getInt(string $key, int $default): int
    {
        $raw = $this->get($key, '');
        return is_numeric($raw) ? (int) $raw : $default;
    }

    public function baseUrl(): string
    {
        return rtrim($this->get('APP_BASE_URL', 'https://dpp.avizaa.com'), '/');
    }

    public function jwtSecret(): string
    {
        return $this->get('JWT_SECRET', 'avizaa-dpp-dev-jwt-secret-change-in-production');
    }

    public function jwtExpiresSeconds(): int
    {
        return $this->getInt('JWT_EXPIRES_SECONDS', 28800);
    }

    public function llmApiKey(): string
    {
        return trim($this->get('LLM_API_KEY', ''));
    }

    public function llmModel(): string
    {
        return trim($this->get('LLM_MODEL', 'gemini-3.5-flash-lite'));
    }

    public function llmBaseUrl(): string
    {
        return rtrim(trim($this->get('LLM_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta/openai')), '/');
    }

    public function corsOrigin(): string
    {
        return trim($this->get('CORS_ORIGIN', '*'));
    }

    public function maxPdfUploadBytes(): int
    {
        return max(1, min(25, $this->getInt('MAX_PDF_UPLOAD_MB', 10))) * 1024 * 1024;
    }

    public function platformAdminEmails(): string
    {
        return trim($this->get('PLATFORM_ADMIN_EMAILS', 'admin@avizaa.com'));
    }

    public function leadNotifyEmail(): string
    {
        return trim($this->get('LEAD_NOTIFY_EMAIL', 'support@avizaa.com'));
    }
}
