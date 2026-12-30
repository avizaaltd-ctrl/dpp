<?php
declare(strict_types=1);

namespace AvizaaDpp;

/**
 * Pure-PHP JWT (HS256), bcrypt password hashing, UUIDv4, GS1 validation,
 * and strict Regulation (EU) 2023/1542 Article 77(2) 3-tier RBAC helpers.
 */
final class Security
{
    public static function uuidV4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }

    public static function hashPassword(string $plain): string
    {
        return password_hash($plain, PASSWORD_BCRYPT, ['cost' => 10]);
    }

    public static function verifyPassword(string $plain, string $hash): bool
    {
        return password_verify($plain, $hash);
    }

    /** @param array<string, mixed> $claims */
    public static function signJwt(array $claims, Env $env): string
    {
        $now = time();
        $payload = array_merge($claims, [
            'iat' => $now,
            'exp' => $now + $env->jwtExpiresSeconds(),
        ]);

        $headerB64 = self::b64UrlEncode((string) json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $payloadB64 = self::b64UrlEncode((string) json_encode($payload));
        $sig = hash_hmac('sha256', "$headerB64.$payloadB64", $env->jwtSecret(), true);
        return "$headerB64.$payloadB64." . self::b64UrlEncode($sig);
    }

    /** @return array<string, mixed>|null */
    public static function verifyJwt(string $token, Env $env): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }
        [$headerB64, $payloadB64, $sigB64] = $parts;
        $expectedSig = self::b64UrlEncode(
            hash_hmac('sha256', "$headerB64.$payloadB64", $env->jwtSecret(), true)
        );
        if (!hash_equals($expectedSig, $sigB64)) {
            return null;
        }
        $payloadJson = self::b64UrlDecode($payloadB64);
        $payload = json_decode($payloadJson, true);
        if (!is_array($payload)) {
            return null;
        }
        if (isset($payload['exp']) && time() > (int) $payload['exp']) {
            return null;
        }
        return $payload;
    }

    /** @return array{authenticated:bool,userId:?string,tenantId:?string,role:?string,accessTier:string,email:?string,organizationName:?string} */
    public static function extractAuth(?string $authHeader, Env $env): array
    {
        $anon = [
            'authenticated' => false,
            'userId' => null,
            'tenantId' => null,
            'role' => null,
            'accessTier' => 'PUBLIC',
            'email' => null,
            'organizationName' => null,
        ];
        if ($authHeader === null || !preg_match('/^Bearer\s+(.+)$/i', trim($authHeader), $m)) {
            return $anon;
        }
        $claims = self::verifyJwt(trim($m[1]), $env);
        if ($claims === null || empty($claims['sub'])) {
            return $anon;
        }
        $tier = (string) ($claims['accessTier'] ?? 'PUBLIC');
        if (!in_array($tier, ['PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES'], true)) {
            $tier = 'PUBLIC';
        }
        $email = isset($claims['email']) ? (string) $claims['email'] : null;
        $role = isset($claims['role']) ? (string) $claims['role'] : null;
        return [
            'authenticated' => true,
            'userId' => (string) $claims['sub'],
            'tenantId' => isset($claims['tenantId']) && $claims['tenantId'] !== '' ? (string) $claims['tenantId'] : null,
            'role' => $role,
            'accessTier' => $tier,
            'email' => $email,
            'organizationName' => isset($claims['organizationName']) ? (string) $claims['organizationName'] : null,
            'isPlatformAdmin' => $role === 'PLATFORM_ADMIN' || self::isPlatformAdminEmail($email, $env->platformAdminEmails()),
            'authMethod' => 'JWT',
        ];
    }

    public static function isPlatformAdminEmail(?string $email, string $configuredList): bool
    {
        if ($email === null || trim($email) === '') {
            return false;
        }
        $normalized = strtolower(trim($email));
        foreach (explode(',', $configuredList) as $entry) {
            if (strtolower(trim($entry)) === $normalized && $normalized !== '') {
                return true;
            }
        }
        return false;
    }

    /**
     * Article 77(2) strict tier mapping: unauthenticated callers ALWAYS get ['PUBLIC'] ONLY.
     * @param array<string, mixed> $auth
     * @return list<string>
     */
    public static function allowedTiersForAuth(array $auth): array
    {
        if (empty($auth['authenticated'])) {
            return ['PUBLIC'];
        }
        $tier = (string) ($auth['accessTier'] ?? 'PUBLIC');
        return match ($tier) {
            'AUTHORITIES' => ['PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES'],
            'LEGITIMATE_INTEREST' => ['PUBLIC', 'LEGITIMATE_INTEREST'],
            default => ['PUBLIC'],
        };
    }

    /** @return array{valid:bool,message?:string} */
    public static function validateGs1Segments(string $gtin, string $batch, string $serial): array
    {
        if (!preg_match('/^(\d{8}|\d{12,14})$/', $gtin)) {
            return ['valid' => false, 'message' => 'GTIN (AI 01) must be 8, 12, 13, or 14 numeric digits.'];
        }
        if (!preg_match('/^[A-Za-z0-9._-]{1,64}$/', $batch)) {
            return ['valid' => false, 'message' => 'Batch/Lot (AI 10) must be 1–64 alphanumeric/._- characters.'];
        }
        if (!preg_match('/^[A-Za-z0-9._-]{1,64}$/', $serial)) {
            return ['valid' => false, 'message' => 'Serial (AI 21) must be 1–64 alphanumeric/._- characters.'];
        }
        return ['valid' => true];
    }

    public static function buildGs1Url(string $baseUrl, string $gtin, string $batch, string $serial): string
    {
        return rtrim($baseUrl, '/') . '/01/' . rawurlencode($gtin) . '/10/' . rawurlencode($batch) . '/21/' . rawurlencode($serial);
    }

    private static function b64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function b64UrlDecode(string $data): string
    {
        $pad = strlen($data) % 4;
        if ($pad > 0) {
            $data .= str_repeat('=', 4 - $pad);
        }
        return (string) base64_decode(strtr($data, '-_', '+/'));
    }
}
