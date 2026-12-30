<?php
declare(strict_types=1);

namespace AvizaaDpp;

/**
 * Handles Phase A & Phase B multi-tenant SaaS Platform endpoints for IONOS PHP 8:
 * - Permanent Tenant API Keys (`X-API-Key: avz_live_...`)
 * - Customer Workspace Branding, Plan Quotas, Models, Team & Password rotation
 * - Passport lifecycle (Draft <-> Published, Delete) & EU DPP Registry Export (CSV / JSON-LD)
 * - Strict PLATFORM_ADMIN Tenant & Lead Management + Lead Email Alerts
 */
final class PlatformHandler
{
    private const PLAN_QUOTAS = [
        'PILOT' => 10,
        'STARTER' => 1000,
        'PRO' => 10000,
        'ENTERPRISE' => 1000000,
    ];

    /**
     * Resolves `X-API-Key: avz_live_...` or `Authorization: Bearer avz_live_...` into an auth context.
     * @param array<string, string> $headers
     * @return array<string, mixed>|null
     */
    public static function resolveApiKeyAuth(Database $db, array $headers): ?array
    {
        $rawKey = '';
        if (!empty($headers['x-api-key']) && str_starts_with(trim($headers['x-api-key']), 'avz_live_')) {
            $rawKey = trim($headers['x-api-key']);
        } elseif (!empty($headers['authorization']) && preg_match('/^Bearer\s+(avz_live_\S+)$/i', trim($headers['authorization']), $m)) {
            $rawKey = $m[1];
        }
        if ($rawKey === '') {
            return null;
        }

        $db->ensureSaaSSchema();
        $hash = hash('sha256', $rawKey);
        $stmt = $db->pdo->prepare(
            'SELECT k.id AS key_id, k.tenant_id, t.name AS tenant_name, t.contact_email, t.status AS tenant_status
             FROM tenant_api_keys k
             JOIN tenants t ON t.id = k.tenant_id
             WHERE k.key_hash = ? AND k.revoked_at IS NULL
             LIMIT 1'
        );
        $stmt->execute([$hash]);
        $row = $stmt->fetch();
        if (!is_array($row) || (string) $row['tenant_status'] !== 'ACTIVE') {
            return ['invalidApiKey' => true];
        }

        $upd = $db->pdo->prepare('UPDATE tenant_api_keys SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?');
        $upd->execute([(string) $row['key_id']]);

        return [
            'authenticated' => true,
            'userId' => null,
            'tenantId' => (string) $row['tenant_id'],
            'role' => 'TENANT_EDITOR',
            'accessTier' => 'LEGITIMATE_INTEREST',
            'email' => (string) $row['contact_email'],
            'organizationName' => (string) $row['tenant_name'],
            'isPlatformAdmin' => false,
            'authMethod' => 'API_KEY',
        ];
    }

    /**
     * Loads customer white-label branding for public GS1 passport rendering.
     * @return array<string, mixed>|null
     */
    public static function getTenantBrand(Database $db, string $tenantId): ?array
    {
        $db->ensureSaaSSchema();
        $stmt = $db->pdo->prepare('SELECT * FROM tenants WHERE id = ? LIMIT 1');
        $stmt->execute([$tenantId]);
        $t = $stmt->fetch();
        if (!is_array($t)) {
            return null;
        }
        return [
            'name' => (string) $t['name'],
            'eoriNumber' => !empty($t['eori_number']) ? (string) $t['eori_number'] : null,
            'logoUrl' => !empty($t['brand_logo_url']) ? (string) $t['brand_logo_url'] : null,
            'accentColor' => !empty($t['brand_accent_hex']) ? (string) $t['brand_accent_hex'] : null,
            'supportEmail' => !empty($t['support_email']) ? (string) $t['support_email'] : null,
            'websiteUrl' => !empty($t['website_url']) ? (string) $t['website_url'] : null,
        ];
    }

    /**
     * Best-effort email alert when a prospect submits a Free Compliance Audit request.
     * Never throws or blocks the HTTP response if local mail is disabled.
     * @param array<string, string> $lead
     */
    public static function notifyNewLead(Env $env, array $lead): void
    {
        $to = $env->leadNotifyEmail();
        if ($to === '' || !filter_var($to, FILTER_VALIDATE_EMAIL) || !function_exists('mail')) {
            return;
        }
        if ($env->get('APP_ENV', 'production') === 'test') {
            return;
        }
        $subject = sprintf('[Avizaa DPP Lead] %s (%s)', $lead['companyName'], $lead['planInterest']);
        $body = "New EU Feb 2027 Compliance Audit Request on Avizaa DPP\n\n"
            . "Name:     {$lead['fullName']}\n"
            . "Company:  {$lead['companyName']}\n"
            . "Email:    {$lead['workEmail']}\n"
            . "Category: {$lead['batteryCategory']}\n"
            . "Volume:   {$lead['annualVolume']}\n"
            . "Plan:     {$lead['planInterest']}\n"
            . "Notes:    {$lead['notes']}\n\n"
            . "Open Platform Admin: " . $env->baseUrl() . "/portal\n";
        $headers = "From: noreply@avizaa.com\r\nReply-To: {$lead['workEmail']}\r\nContent-Type: text/plain; charset=UTF-8\r\n";
        @mail($to, $subject, $body, $headers);
    }

    /**
     * Dispatches all Phase A/B Platform & Tenant Workspace routes.
     * Returns null if route did not match.
     *
     * @param array<string, mixed> $query
     * @param array<string, mixed> $body
     * @param array<string, mixed> $auth
     * @return array{status:int,headers:array<string,string>,body:string}|null
     */
    public static function tryHandle(
        string $method,
        string $path,
        array $query,
        array $body,
        array $auth,
        Env $env,
        Database $db,
        PassportRepo $repo
    ): ?array {
        // 1. Change Password
        if ($method === 'POST' && $path === '/api/v1/auth/change-password') {
            if (empty($auth['authenticated']) || empty($auth['userId']) || empty($auth['email'])) {
                return self::json(401, ['error' => 'UNAUTHORIZED', 'message' => 'Interactive user sign-in required.']);
            }
            $cur = (string) ($body['currentPassword'] ?? '');
            $next = (string) ($body['newPassword'] ?? '');
            if (strlen($next) < 8) {
                return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'New password must be at least 8 characters.']);
            }
            $user = $repo->findUserByEmail((string) $auth['email']);
            if ($user === null || !Security::verifyPassword($cur, (string) $user['passwordHash'])) {
                return self::json(401, ['error' => 'INVALID_CREDENTIALS', 'message' => 'Current password is incorrect.']);
            }
            $hash = Security::hashPassword($next);
            $stmt = $db->pdo->prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
            $stmt->execute([$hash, (string) $user['id']]);
            return self::json(200, ['updated' => true, 'message' => 'Password updated successfully.']);
        }

        // 2. Tenant Workspace Settings & Branding
        if ($path === '/api/v1/tenant/settings' && $method === 'GET') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $tenantId = (string) $auth['tenantId'];
            $stmt = $db->pdo->prepare('SELECT * FROM tenants WHERE id = ? LIMIT 1');
            $stmt->execute([$tenantId]);
            $t = $stmt->fetch();
            if (!is_array($t)) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Workspace not found.']);
            }
            $pCnt = $db->pdo->prepare('SELECT COUNT(*) FROM battery_passports WHERE tenant_id = ?');
            $pCnt->execute([$tenantId]);
            $mCnt = $db->pdo->prepare('SELECT COUNT(*) FROM battery_models WHERE tenant_id = ?');
            $mCnt->execute([$tenantId]);

            return self::json(200, [
                'tenant' => [
                    'id' => (string) $t['id'],
                    'slug' => (string) $t['slug'],
                    'name' => (string) $t['name'],
                    'eoriNumber' => !empty($t['eori_number']) ? (string) $t['eori_number'] : null,
                    'contactEmail' => (string) $t['contact_email'],
                    'status' => (string) $t['status'],
                    'planTier' => (string) ($t['plan_tier'] ?? 'PILOT'),
                    'passportQuota' => (int) ($t['passport_quota'] ?? 10),
                    'passportCount' => (int) $pCnt->fetchColumn(),
                    'modelCount' => (int) $mCnt->fetchColumn(),
                    'brandLogoUrl' => !empty($t['brand_logo_url']) ? (string) $t['brand_logo_url'] : null,
                    'brandAccentHex' => !empty($t['brand_accent_hex']) ? (string) $t['brand_accent_hex'] : null,
                    'supportEmail' => !empty($t['support_email']) ? (string) $t['support_email'] : null,
                    'websiteUrl' => !empty($t['website_url']) ? (string) $t['website_url'] : null,
                ],
            ]);
        }

        if ($path === '/api/v1/tenant/settings' && $method === 'PATCH') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $tenantId = (string) $auth['tenantId'];
            $sets = ['updated_at = CURRENT_TIMESTAMP'];
            $vals = [];

            if (array_key_exists('name', $body)) {
                $name = trim((string) $body['name']);
                if (strlen($name) < 2) {
                    return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Brand name must be at least 2 characters.']);
                }
                $sets[] = 'name = ?';
                $vals[] = substr($name, 0, 200);
            }
            if (array_key_exists('eoriNumber', $body)) {
                $v = trim((string) ($body['eoriNumber'] ?? ''));
                $sets[] = 'eori_number = ?';
                $vals[] = $v !== '' ? substr($v, 0, 64) : null;
            }
            if (array_key_exists('brandLogoUrl', $body)) {
                $v = trim((string) ($body['brandLogoUrl'] ?? ''));
                if ($v !== '' && !filter_var($v, FILTER_VALIDATE_URL)) {
                    return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Brand logo must be a valid URL.']);
                }
                $sets[] = 'brand_logo_url = ?';
                $vals[] = $v !== '' ? substr($v, 0, 512) : null;
            }
            if (array_key_exists('brandAccentHex', $body)) {
                $v = trim((string) ($body['brandAccentHex'] ?? ''));
                if ($v !== '' && !preg_match('/^#[0-9A-Fa-f]{6}$/', $v)) {
                    return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Accent color must be a 6-digit hex like #0066FF.']);
                }
                $sets[] = 'brand_accent_hex = ?';
                $vals[] = $v !== '' ? $v : null;
            }
            if (array_key_exists('supportEmail', $body)) {
                $v = strtolower(trim((string) ($body['supportEmail'] ?? '')));
                if ($v !== '' && !filter_var($v, FILTER_VALIDATE_EMAIL)) {
                    return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Support email must be valid.']);
                }
                $sets[] = 'support_email = ?';
                $vals[] = $v !== '' ? substr($v, 0, 255) : null;
            }
            if (array_key_exists('websiteUrl', $body)) {
                $v = trim((string) ($body['websiteUrl'] ?? ''));
                if ($v !== '' && !filter_var($v, FILTER_VALIDATE_URL)) {
                    return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Website URL must be valid.']);
                }
                $sets[] = 'website_url = ?';
                $vals[] = $v !== '' ? substr($v, 0, 512) : null;
            }

            $vals[] = $tenantId;
            $stmt = $db->pdo->prepare('UPDATE tenants SET ' . implode(', ', $sets) . ' WHERE id = ?');
            $stmt->execute($vals);

            $fetch = $db->pdo->prepare('SELECT * FROM tenants WHERE id = ? LIMIT 1');
            $fetch->execute([$tenantId]);
            $t = $fetch->fetch();
            return self::json(200, [
                'tenant' => [
                    'id' => (string) $t['id'],
                    'slug' => (string) $t['slug'],
                    'name' => (string) $t['name'],
                    'eoriNumber' => !empty($t['eori_number']) ? (string) $t['eori_number'] : null,
                    'contactEmail' => (string) $t['contact_email'],
                    'status' => (string) $t['status'],
                    'planTier' => (string) ($t['plan_tier'] ?? 'PILOT'),
                    'passportQuota' => (int) ($t['passport_quota'] ?? 10),
                    'brandLogoUrl' => !empty($t['brand_logo_url']) ? (string) $t['brand_logo_url'] : null,
                    'brandAccentHex' => !empty($t['brand_accent_hex']) ? (string) $t['brand_accent_hex'] : null,
                    'supportEmail' => !empty($t['support_email']) ? (string) $t['support_email'] : null,
                    'websiteUrl' => !empty($t['website_url']) ? (string) $t['website_url'] : null,
                ],
            ]);
        }

        // 3. Battery Models Overview
        if ($path === '/api/v1/tenant/models' && $method === 'GET') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $stmt = $db->pdo->prepare(
                'SELECT m.id, m.gtin, m.model_code, m.model_name, m.battery_category, m.capacity_kwh, m.has_bms, m.created_at,
                        COUNT(p.id) AS unit_count,
                        SUM(CASE WHEN p.is_published = 1 THEN 1 ELSE 0 END) AS published_count,
                        MIN(p.id) AS sample_passport_id
                 FROM battery_models m
                 LEFT JOIN battery_passports p ON p.model_id = m.id
                 WHERE m.tenant_id = ?
                 GROUP BY m.id
                 ORDER BY m.created_at DESC'
            );
            $stmt->execute([(string) $auth['tenantId']]);
            $models = array_map(static fn (array $m): array => [
                'id' => (string) $m['id'],
                'gtin' => (string) $m['gtin'],
                'modelCode' => (string) $m['model_code'],
                'modelName' => (string) $m['model_name'],
                'batteryCategory' => (string) $m['battery_category'],
                'capacityKwh' => (float) $m['capacity_kwh'],
                'hasBms' => (bool) $m['has_bms'],
                'unitCount' => (int) ($m['unit_count'] ?? 0),
                'publishedCount' => (int) ($m['published_count'] ?? 0),
                'samplePassportId' => !empty($m['sample_passport_id']) ? (string) $m['sample_passport_id'] : null,
                'createdAt' => (string) $m['created_at'],
            ], $stmt->fetchAll());
            return self::json(200, ['models' => $models]);
        }

        // 4. Permanent Tenant API Keys
        if ($path === '/api/v1/tenant/api-keys' && $method === 'GET') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $stmt = $db->pdo->prepare('SELECT * FROM tenant_api_keys WHERE tenant_id = ? ORDER BY created_at DESC');
            $stmt->execute([(string) $auth['tenantId']]);
            $keys = array_map(static fn (array $r): array => [
                'id' => (string) $r['id'],
                'label' => (string) $r['label'],
                'keyPrefix' => (string) $r['key_prefix'],
                'scopes' => (string) $r['scopes'],
                'lastUsedAt' => $r['last_used_at'] !== null ? (string) $r['last_used_at'] : null,
                'revokedAt' => $r['revoked_at'] !== null ? (string) $r['revoked_at'] : null,
                'createdAt' => (string) $r['created_at'],
            ], $stmt->fetchAll());
            return self::json(200, ['apiKeys' => $keys]);
        }

        if ($path === '/api/v1/tenant/api-keys' && $method === 'POST') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $label = trim((string) ($body['label'] ?? ''));
            if (strlen($label) < 2) {
                return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Provide an API key label (min 2 chars).']);
            }
            $db->ensureSaaSSchema();
            $id = Security::uuidV4();
            $rawSecret = 'avz_live_' . bin2hex(random_bytes(24));
            $prefix = substr($rawSecret, 0, 16);
            $hash = hash('sha256', $rawSecret);
            $stmt = $db->pdo->prepare(
                'INSERT INTO tenant_api_keys (id, tenant_id, label, key_prefix, key_hash, scopes) VALUES (?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([$id, (string) $auth['tenantId'], substr($label, 0, 120), $prefix, $hash, 'bms:write,passports:write,passports:read']);
            return self::json(201, [
                'apiKey' => [
                    'id' => $id,
                    'label' => substr($label, 0, 120),
                    'keyPrefix' => $prefix,
                    'scopes' => 'bms:write,passports:write,passports:read',
                    'plainTextKey' => $rawSecret,
                ],
                'warning' => 'Copy this API key now — for security it cannot be viewed again.',
            ]);
        }

        if (preg_match('#^/api/v1/tenant/api-keys/([^/]+)$#', $path, $m) && $method === 'DELETE') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $stmt = $db->pdo->prepare('UPDATE tenant_api_keys SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?');
            $stmt->execute([$m[1], (string) $auth['tenantId']]);
            if ($stmt->rowCount() === 0) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'API key not found.']);
            }
            return self::json(200, ['revoked' => true, 'id' => $m[1]]);
        }

        // 5. Tenant Team Members
        if ($path === '/api/v1/tenant/team' && $method === 'GET') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $stmt = $db->pdo->prepare('SELECT id, email, role, access_tier, created_at FROM users WHERE tenant_id = ? ORDER BY created_at ASC');
            $stmt->execute([(string) $auth['tenantId']]);
            $members = array_map(static fn (array $u): array => [
                'id' => (string) $u['id'],
                'email' => (string) $u['email'],
                'role' => (string) $u['role'],
                'accessTier' => (string) $u['access_tier'],
                'createdAt' => (string) $u['created_at'],
            ], $stmt->fetchAll());
            return self::json(200, ['members' => $members]);
        }

        if ($path === '/api/v1/tenant/team' && $method === 'POST') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $email = strtolower(trim((string) ($body['email'] ?? '')));
            $pass = (string) ($body['password'] ?? '');
            $role = in_array($body['role'] ?? 'TENANT_EDITOR', ['TENANT_ADMIN', 'TENANT_EDITOR'], true)
                ? (string) ($body['role'] ?? 'TENANT_EDITOR')
                : 'TENANT_EDITOR';
            if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8) {
                return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Provide valid email and password (>= 8 chars).']);
            }
            if ($repo->findUserByEmail($email) !== null) {
                return self::json(409, ['error' => 'EMAIL_EXISTS', 'message' => 'A user with this email already exists.']);
            }
            $accessTier = $role === 'TENANT_ADMIN' ? 'AUTHORITIES' : 'LEGITIMATE_INTEREST';
            $createdId = $repo->createUser([
                'tenantId' => (string) $auth['tenantId'],
                'email' => $email,
                'password' => $pass,
                'role' => $role,
                'accessTier' => $accessTier,
                'organizationName' => (string) ($auth['organizationName'] ?? 'Workspace'),
            ]);
            return self::json(201, [
                'member' => [
                    'id' => $createdId,
                    'email' => $email,
                    'role' => $role,
                    'accessTier' => $accessTier,
                ],
            ]);
        }

        // 6. EU DPP Central Registry Export (CSV / JSON-LD)
        if ($path === '/api/v1/passports/registry-export' && $method === 'GET') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $tenantId = (string) $auth['tenantId'];
            $passports = $repo->listByTenant($tenantId);
            $brand = self::getTenantBrand($db, $tenantId);
            $format = strtolower((string) ($query['format'] ?? 'csv'));

            if ($format === 'jsonld' || $format === 'json') {
                $payload = [
                    '@context' => ['https://www.w3.org/ns/credentials/v2', 'https://dpp.avizaa.com/contexts/eu-battery-2023-1542.jsonld'],
                    'standard' => 'Regulation (EU) 2023/1542 · EN 18223 / GS1 Digital Link',
                    'exportedAt' => gmdate('c'),
                    'economicOperator' => [
                        'name' => $brand['name'] ?? '',
                        'eoriNumber' => $brand['eoriNumber'] ?? null,
                    ],
                    'totalPassports' => count($passports),
                    'passports' => array_map(static fn (array $p): array => [
                        'uniqueIdentifier' => $p['uniqueIdentifier'],
                        'gs1DigitalLink' => Security::buildGs1Url($env->baseUrl(), (string) $p['gtin'], (string) $p['batchLot'], (string) $p['serialNumber']),
                        'gtin' => $p['gtin'],
                        'batchLot' => $p['batchLot'],
                        'serialNumber' => $p['serialNumber'],
                        'modelCode' => $p['modelCode'],
                        'modelName' => $p['modelName'],
                        'batteryCategory' => $p['batteryCategory'],
                        'capacityKwh' => $p['capacityKwh'],
                        'batteryStatus' => $p['batteryStatus'],
                        'isPublished' => $p['isPublished'],
                        'publishedAt' => $p['publishedAt'],
                    ], $passports),
                ];
                return [
                    'status' => 200,
                    'headers' => [
                        'Content-Type' => 'application/ld+json; charset=utf-8',
                        'Content-Disposition' => 'attachment; filename="avizaa-eu-dpp-registry.jsonld"',
                    ],
                    'body' => (string) json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                ];
            }

            $fp = fopen('php://temp', 'r+');
            fputcsv($fp, ['uniqueIdentifier', 'gs1DigitalLink', 'gtin', 'batchLot', 'serialNumber', 'modelCode', 'modelName', 'batteryCategory', 'capacityKwh', 'batteryStatus', 'isPublished', 'operatorEori']);
            $eori = (string) ($brand['eoriNumber'] ?? '');
            foreach ($passports as $p) {
                fputcsv($fp, [
                    $p['uniqueIdentifier'],
                    Security::buildGs1Url($env->baseUrl(), (string) $p['gtin'], (string) $p['batchLot'], (string) $p['serialNumber']),
                    $p['gtin'],
                    $p['batchLot'],
                    $p['serialNumber'],
                    $p['modelCode'],
                    $p['modelName'],
                    $p['batteryCategory'],
                    $p['capacityKwh'],
                    $p['batteryStatus'],
                    !empty($p['isPublished']) ? 'true' : 'false',
                    $eori,
                ]);
            }
            rewind($fp);
            $csv = (string) stream_get_contents($fp);
            fclose($fp);
            return [
                'status' => 200,
                'headers' => [
                    'Content-Type' => 'text/csv; charset=utf-8',
                    'Content-Disposition' => 'attachment; filename="avizaa-eu-dpp-registry.csv"',
                ],
                'body' => $csv,
            ];
        }

        // 7. Passport Lifecycle: PATCH (Draft <-> Publish, Status, Name) & DELETE
        if (preg_match('#^/api/v1/passports/([^/]+)$#', $path, $m) && $method === 'PATCH') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $tenantId = (string) $auth['tenantId'];
            $p = $repo->findByIdForTenant($tenantId, $m[1]);
            if ($p === null) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Passport not found for this workspace.']);
            }
            $sets = ['updated_at = CURRENT_TIMESTAMP'];
            $vals = [];
            if (array_key_exists('isPublished', $body)) {
                $pub = (bool) $body['isPublished'];
                $sets[] = 'is_published = ?';
                $vals[] = $pub ? 1 : 0;
                $sets[] = $pub ? 'published_at = CURRENT_TIMESTAMP' : 'published_at = NULL';
            }
            if (!empty($body['batteryStatus']) && in_array($body['batteryStatus'], ['original', 'repurposed', 'reused', 'remanufactured', 'waste'], true)) {
                $sets[] = 'battery_status = ?';
                $vals[] = (string) $body['batteryStatus'];
            }
            $vals[] = $p['id'];
            $vals[] = $tenantId;
            $stmt = $db->pdo->prepare('UPDATE battery_passports SET ' . implode(', ', $sets) . ' WHERE id = ? AND tenant_id = ?');
            $stmt->execute($vals);

            if (!empty($body['modelName']) && trim((string) $body['modelName']) !== '') {
                $mStmt = $db->pdo->prepare('UPDATE battery_models SET model_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ?');
                $mStmt->execute([substr(trim((string) $body['modelName']), 0, 255), $p['modelId'], $tenantId]);
            }

            return self::json(200, ['passport' => $repo->findByIdForTenant($tenantId, (string) $p['id'])]);
        }

        if (preg_match('#^/api/v1/passports/([^/]+)$#', $path, $m) && $method === 'DELETE') {
            $err = self::requireTenantRoles($auth, ['TENANT_ADMIN']);
            if ($err !== null) {
                return $err;
            }
            $stmt = $db->pdo->prepare('DELETE FROM battery_passports WHERE id = ? AND tenant_id = ?');
            $stmt->execute([$m[1], (string) $auth['tenantId']]);
            if ($stmt->rowCount() === 0) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Passport not found for this workspace.']);
            }
            return self::json(200, ['deleted' => true, 'id' => $m[1]]);
        }

        // 8. Platform Admin Console (STRICTLY Avizaa LTD PLATFORM_ADMIN ONLY)
        if ($path === '/api/v1/platform/tenants' && $method === 'GET') {
            $err = self::requirePlatformAdmin($auth);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $rows = $db->pdo->query(
                'SELECT t.id, t.slug, t.name, t.eori_number, t.contact_email, t.status, t.plan_tier, t.passport_quota, t.created_at,
                        COUNT(p.id) AS passport_count
                 FROM tenants t
                 LEFT JOIN battery_passports p ON p.tenant_id = t.id
                 GROUP BY t.id
                 ORDER BY t.created_at DESC'
            )->fetchAll();
            $tenants = array_map(static fn (array $r): array => [
                'id' => (string) $r['id'],
                'slug' => (string) $r['slug'],
                'name' => (string) $r['name'],
                'eoriNumber' => !empty($r['eori_number']) ? (string) $r['eori_number'] : null,
                'contactEmail' => (string) $r['contact_email'],
                'status' => (string) $r['status'],
                'planTier' => (string) ($r['plan_tier'] ?? 'PILOT'),
                'passportQuota' => (int) ($r['passport_quota'] ?? 10),
                'passportCount' => (int) ($r['passport_count'] ?? 0),
                'createdAt' => (string) $r['created_at'],
            ], $rows);
            return self::json(200, ['tenants' => $tenants]);
        }

        if (preg_match('#^/api/v1/platform/tenants/([^/]+)$#', $path, $m) && $method === 'PATCH') {
            $err = self::requirePlatformAdmin($auth);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $sets = ['updated_at = CURRENT_TIMESTAMP'];
            $vals = [];
            if (!empty($body['planTier']) && isset(self::PLAN_QUOTAS[(string) $body['planTier']])) {
                $tier = (string) $body['planTier'];
                $sets[] = 'plan_tier = ?';
                $vals[] = $tier;
                if (!isset($body['passportQuota'])) {
                    $sets[] = 'passport_quota = ?';
                    $vals[] = self::PLAN_QUOTAS[$tier];
                }
            }
            if (isset($body['passportQuota'])) {
                $sets[] = 'passport_quota = ?';
                $vals[] = max(1, min(1000000, (int) $body['passportQuota']));
            }
            if (!empty($body['status']) && in_array($body['status'], ['ACTIVE', 'SUSPENDED'], true)) {
                $sets[] = 'status = ?';
                $vals[] = (string) $body['status'];
            }
            $vals[] = $m[1];
            $stmt = $db->pdo->prepare('UPDATE tenants SET ' . implode(', ', $sets) . ' WHERE id = ?');
            $stmt->execute($vals);
            if ($stmt->rowCount() === 0) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Tenant not found.']);
            }
            $f = $db->pdo->prepare('SELECT * FROM tenants WHERE id = ? LIMIT 1');
            $f->execute([$m[1]]);
            $t = $f->fetch();
            return self::json(200, [
                'tenant' => [
                    'id' => (string) $t['id'],
                    'slug' => (string) $t['slug'],
                    'name' => (string) $t['name'],
                    'planTier' => (string) ($t['plan_tier'] ?? 'PILOT'),
                    'passportQuota' => (int) ($t['passport_quota'] ?? 10),
                    'status' => (string) $t['status'],
                ],
            ]);
        }

        if (preg_match('#^/api/v1/leads/([^/]+)$#', $path, $m) && $method === 'PATCH') {
            $err = self::requirePlatformAdmin($auth);
            if ($err !== null) {
                return $err;
            }
            $status = strtoupper(trim((string) ($body['status'] ?? '')));
            if (!in_array($status, ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'ARCHIVED'], true)) {
                return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Invalid lead status.']);
            }
            $db->ensureLeadsTable();
            $stmt = $db->pdo->prepare('UPDATE compliance_leads SET status = ? WHERE id = ?');
            $stmt->execute([$status, $m[1]]);
            if ($stmt->rowCount() === 0) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Lead not found.']);
            }
            return self::json(200, ['id' => $m[1], 'status' => $status]);
        }

        if (preg_match('#^/api/v1/leads/([^/]+)$#', $path, $m) && $method === 'DELETE') {
            $err = self::requirePlatformAdmin($auth);
            if ($err !== null) {
                return $err;
            }
            $db->ensureLeadsTable();
            $stmt = $db->pdo->prepare('DELETE FROM compliance_leads WHERE id = ?');
            $stmt->execute([$m[1]]);
            if ($stmt->rowCount() === 0) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Lead not found.']);
            }
            return self::json(200, ['deleted' => true, 'id' => $m[1]]);
        }

        // 9. Technician / Recycler / Authority Tier Access Requests (Public apply + Platform Admin 1-click approve/reject)
        if ($path === '/api/v1/public/access-requests' && $method === 'POST') {
            $applicantType = strtoupper(trim((string) ($body['applicantType'] ?? 'INDIVIDUAL')));
            if (!in_array($applicantType, ['INDIVIDUAL', 'ORGANIZATION'], true)) {
                $applicantType = 'INDIVIDUAL';
            }
            $fullName = trim((string) ($body['fullName'] ?? ''));
            $orgName = trim((string) ($body['organizationName'] ?? ''));
            if ($orgName === '') {
                $orgName = $applicantType === 'INDIVIDUAL' ? $fullName . ' (Independent Technician)' : $fullName;
            }
            $email = strtolower(trim((string) ($body['email'] ?? '')));
            $password = (string) ($body['password'] ?? '');
            $requestedRole = strtoupper(trim((string) ($body['requestedRole'] ?? 'LEGITIMATE_INTEREST')));
            if (!in_array($requestedRole, ['LEGITIMATE_INTEREST', 'AUTHORITIES'], true)) {
                return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'requestedRole must be LEGITIMATE_INTEREST or AUTHORITIES.']);
            }
            $countryCode = strtoupper(substr(trim((string) ($body['countryCode'] ?? '')), 0, 8));
            $accreditationRef = trim((string) ($body['accreditationRef'] ?? ''));
            $notes = trim((string) ($body['notes'] ?? ''));

            if (strlen($fullName) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8 || strlen($accreditationRef) < 2) {
                return self::json(400, [
                    'error' => 'VALIDATION_ERROR',
                    'message' => 'Provide your full name, valid email, password (>= 8 chars), and accreditation or license reference.',
                ]);
            }

            if ($repo->findUserByEmail($email) !== null) {
                return self::json(409, ['error' => 'EMAIL_EXISTS', 'message' => 'An active account with this email already exists. Please sign in instead.']);
            }

            $db->ensureSaaSSchema();
            $check = $db->pdo->prepare('SELECT id, status FROM access_requests WHERE email = ? LIMIT 1');
            $check->execute([$email]);
            $existingReq = $check->fetch();
            if (is_array($existingReq) && (string) $existingReq['status'] === 'PENDING') {
                return self::json(409, ['error' => 'REQUEST_PENDING', 'message' => 'An access request for this email is already pending verification.']);
            }

            $reqId = Security::uuidV4();
            $hash = Security::hashPassword($password);
            if (is_array($existingReq)) {
                $upd = $db->pdo->prepare(
                    'UPDATE access_requests
                     SET applicant_type = ?, full_name = ?, organization_name = ?, password_hash = ?, requested_role = ?,
                         country_code = ?, accreditation_ref = ?, notes = ?, status = ?, reviewed_by = NULL, reviewed_at = NULL, created_at = CURRENT_TIMESTAMP
                     WHERE id = ?'
                );
                $upd->execute([
                    $applicantType,
                    substr($fullName, 0, 160),
                    substr($orgName, 0, 200),
                    $hash,
                    $requestedRole,
                    $countryCode !== '' ? $countryCode : null,
                    substr($accreditationRef, 0, 255),
                    $notes !== '' ? substr($notes, 0, 2000) : null,
                    'PENDING',
                    (string) $existingReq['id'],
                ]);
                $reqId = (string) $existingReq['id'];
            } else {
                $ins = $db->pdo->prepare(
                    'INSERT INTO access_requests
                        (id, applicant_type, full_name, organization_name, email, password_hash, requested_role, country_code, accreditation_ref, notes, status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $ins->execute([
                    $reqId,
                    $applicantType,
                    substr($fullName, 0, 160),
                    substr($orgName, 0, 200),
                    $email,
                    $hash,
                    $requestedRole,
                    $countryCode !== '' ? $countryCode : null,
                    substr($accreditationRef, 0, 255),
                    $notes !== '' ? substr($notes, 0, 2000) : null,
                    'PENDING',
                ]);
            }

            self::notifyNewLead($env, [
                'fullName' => $fullName,
                'companyName' => $orgName . " [$applicantType]",
                'workEmail' => $email,
                'batteryCategory' => $requestedRole,
                'annualVolume' => $countryCode !== '' ? $countryCode : 'EU',
                'planInterest' => 'Tier Access Request (' . $accreditationRef . ')',
                'notes' => $notes,
            ]);

            return self::json(201, [
                'requestId' => $reqId,
                'status' => 'PENDING',
                'message' => 'Your accreditation request has been submitted. Once approved by Avizaa compliance review, you can sign in immediately with the email and password you chose.',
            ]);
        }

        if ($path === '/api/v1/platform/access-requests' && $method === 'GET') {
            $err = self::requirePlatformAdmin($auth);
            if ($err !== null) {
                return $err;
            }
            $db->ensureSaaSSchema();
            $rows = $db->pdo->query(
                "SELECT id, applicant_type, full_name, organization_name, email, requested_role,
                        country_code, accreditation_ref, notes, status, reviewed_by, reviewed_at, created_at
                 FROM access_requests
                 ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, created_at DESC
                 LIMIT 200"
            )->fetchAll();
            $requests = array_map(static fn (array $r): array => [
                'id' => (string) $r['id'],
                'applicantType' => (string) $r['applicant_type'],
                'fullName' => (string) $r['full_name'],
                'organizationName' => (string) $r['organization_name'],
                'email' => (string) $r['email'],
                'requestedRole' => (string) $r['requested_role'],
                'countryCode' => $r['country_code'] !== null ? (string) $r['country_code'] : null,
                'accreditationRef' => $r['accreditation_ref'] !== null ? (string) $r['accreditation_ref'] : '',
                'notes' => $r['notes'] !== null ? (string) $r['notes'] : '',
                'status' => (string) $r['status'],
                'reviewedAt' => $r['reviewed_at'] !== null ? (string) $r['reviewed_at'] : null,
                'createdAt' => (string) $r['created_at'],
            ], $rows);
            return self::json(200, ['requests' => $requests]);
        }

        if (preg_match('#^/api/v1/platform/access-requests/([^/]+)/review$#', $path, $m) && $method === 'POST') {
            $err = self::requirePlatformAdmin($auth);
            if ($err !== null) {
                return $err;
            }
            $decision = strtoupper(trim((string) ($body['decision'] ?? '')));
            if (!in_array($decision, ['APPROVED', 'REJECTED'], true)) {
                return self::json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'decision must be APPROVED or REJECTED.']);
            }
            $db->ensureSaaSSchema();
            $stmt = $db->pdo->prepare('SELECT * FROM access_requests WHERE id = ? LIMIT 1');
            $stmt->execute([$m[1]]);
            $reqRow = $stmt->fetch();
            if (!is_array($reqRow)) {
                return self::json(404, ['error' => 'NOT_FOUND', 'message' => 'Access request not found.']);
            }

            $userCreated = false;
            if ($decision === 'APPROVED') {
                $existingUser = $repo->findUserByEmail((string) $reqRow['email']);
                if ($existingUser === null) {
                    $newUserId = Security::uuidV4();
                    $insUser = $db->pdo->prepare(
                        'INSERT INTO users (id, tenant_id, email, password_hash, role, access_tier, organization_name, is_verified)
                         VALUES (?, NULL, ?, ?, ?, ?, ?, 1)'
                    );
                    $insUser->execute([
                        $newUserId,
                        (string) $reqRow['email'],
                        (string) $reqRow['password_hash'],
                        (string) $reqRow['requested_role'],
                        (string) $reqRow['requested_role'],
                        (string) $reqRow['organization_name'],
                    ]);
                    $userCreated = true;
                }
            }

            $upd = $db->pdo->prepare(
                'UPDATE access_requests SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?'
            );
            $upd->execute([$decision, !empty($auth['userId']) ? (string) $auth['userId'] : null, $m[1]]);

            return self::json(200, [
                'id' => $m[1],
                'status' => $decision,
                'userCreated' => $userCreated,
                'email' => (string) $reqRow['email'],
                'requestedRole' => (string) $reqRow['requested_role'],
            ]);
        }

        return null;
    }

    /**
     * @param array<string, mixed> $auth
     * @param list<string> $roles
     * @return array{status:int,headers:array<string,string>,body:string}|null
     */
    private static function requireTenantRoles(array $auth, array $roles): ?array
    {
        if (empty($auth['authenticated'])) {
            return self::json(401, ['error' => 'UNAUTHORIZED', 'message' => 'Authentication required.']);
        }
        if (empty($auth['tenantId']) || !in_array((string) ($auth['role'] ?? ''), $roles, true)) {
            return self::json(403, ['error' => 'FORBIDDEN', 'message' => 'Insufficient tenant workspace permissions.']);
        }
        return null;
    }

    /**
     * @param array<string, mixed> $auth
     * @return array{status:int,headers:array<string,string>,body:string}|null
     */
    private static function requirePlatformAdmin(array $auth): ?array
    {
        if (empty($auth['authenticated'])) {
            return self::json(401, ['error' => 'UNAUTHORIZED', 'message' => 'Authentication required.']);
        }
        if (empty($auth['isPlatformAdmin'])) {
            return self::json(403, [
                'error' => 'PLATFORM_ADMIN_REQUIRED',
                'message' => 'Only Avizaa platform administrators can access this resource.',
            ]);
        }
        return null;
    }

    /**
     * @param array<string, mixed> $payload
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    private static function json(int $status, array $payload): array
    {
        return [
            'status' => $status,
            'headers' => ['Content-Type' => 'application/json; charset=utf-8'],
            'body' => (string) json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ];
    }
}
