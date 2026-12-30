<?php
declare(strict_types=1);

namespace AvizaaDpp;

use Throwable;

/**
 * Pure-PHP REST API & GS1 Digital Link Router achieving 100% endpoint parity
 * with the Node.js backend for IONOS Shared Hosting.
 */
final class Router
{
    public function __construct(
        private readonly Env $env,
        private readonly Database $db,
        private readonly Catalog $catalog,
        private readonly PassportRepo $repo,
        private readonly LlmClient $llm
    ) {
    }

    /**
     * Dispatches an HTTP request and returns a structured response array for both
     * Apache front-controller execution and direct in-process integration tests.
     *
     * @param array<string, string> $headers Lowercase header map
     * @param array<string, mixed> $query
     * @param array<string, mixed>|null $jsonBody
     * @param array<string, mixed>|null $uploadedFile ['name'=>..., 'bytes'=>...]
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    public function handle(
        string $method,
        string $path,
        array $headers = [],
        array $query = [],
        ?array $jsonBody = null,
        ?array $uploadedFile = null
    ): array {
        $method = strtoupper($method);
        $cleanPath = '/' . ltrim((string) parse_url($path, PHP_URL_PATH), '/');

        // CORS headers
        $corsHeaders = [
            'Access-Control-Allow-Origin' => $this->env->corsOrigin() === '*' ? '*' : $this->env->corsOrigin(),
            'Access-Control-Allow-Methods' => 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers' => 'Content-Type, Authorization, X-API-Key, Accept',
            'X-Content-Type-Options' => 'nosniff',
        ];

        if ($method === 'OPTIONS') {
            return ['status' => 204, 'headers' => $corsHeaders, 'body' => ''];
        }

        try {
            $apiKeyAuth = PlatformHandler::resolveApiKeyAuth($this->db, $headers);
            if ($apiKeyAuth !== null) {
                if (!empty($apiKeyAuth['invalidApiKey'])) {
                    return $this->json(401, ['error' => 'INVALID_API_KEY', 'message' => 'API key is invalid, revoked, or belongs to an inactive workspace.'], $corsHeaders);
                }
                $auth = $apiKeyAuth;
            } else {
                $auth = Security::extractAuth($headers['authorization'] ?? null, $this->env);
            }
            $res = $this->dispatch($method, $cleanPath, $headers, $query, $jsonBody ?? [], $uploadedFile, $auth);
            $res['headers'] = array_merge($corsHeaders, $res['headers']);
            return $res;
        } catch (Throwable $e) {
            if ($e->getMessage() === 'NOT_FOUND') {
                return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'Resource not found.'], $corsHeaders);
            }
            $msg = $this->env->get('APP_ENV', 'production') === 'production'
                ? 'Internal server error.'
                : $e->getMessage();
            return $this->json(500, ['error' => 'INTERNAL_ERROR', 'message' => $msg], $corsHeaders);
        }
    }

    /**
     * @param array<string, string> $headers
     * @param array<string, mixed> $query
     * @param array<string, mixed> $body
     * @param array<string, mixed>|null $uploadedFile
     * @param array<string, mixed> $auth
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    private function dispatch(
        string $method,
        string $path,
        array $headers,
        array $query,
        array $body,
        ?array $uploadedFile,
        array $auth
    ): array {
        // 1. Health Check
        if ($method === 'GET' && ($path === '/api/v1/health' || $path === '/health')) {
            try {
                $this->db->pdo->query('SELECT 1');
                return $this->json(200, [
                    'status' => 'ok',
                    'service' => 'avizaa-dpp-api-php',
                    'db' => 'connected',
                    'dialect' => $this->db->dialect,
                    'llmConfigured' => $this->llm->isConfigured(),
                    'llmModel' => $this->llm->model(),
                ]);
            } catch (Throwable) {
                return $this->json(503, ['status' => 'degraded', 'db' => 'disconnected']);
            }
        }

        // 2. Public Catalog & Public Demo Passports
        if ($method === 'GET' && $path === '/api/v1/catalog') {
            $all = $this->catalog->all();
            return $this->json(200, [
                'baseline' => 'Regulation (EU) 2023/1542 — Guidance Document v5 (23 Dec 2026)',
                'totalCount' => count($all),
                'dataPoints' => $all,
            ]);
        }

        if ($method === 'GET' && $path === '/api/v1/public/passports') {
            $demos = $this->repo->listPublishedDemos(12);
            return $this->json(200, ['passports' => $demos]);
        }

        // 2a. Phase A/B SaaS Platform & Customer Workspace routes (Branding, Models, API Keys, Team, Registry Export, Lifecycle, Platform Admin)
        $platformRes = PlatformHandler::tryHandle($method, $path, $query, $body, $auth, $this->env, $this->db, $this->repo);
        if ($platformRes !== null) {
            return $platformRes;
        }

        // 2b. Commercial Lead Capture (Free Feb 2027 Compliance Gap Audit / Onboarding)
        if ($method === 'POST' && $path === '/api/v1/public/leads') {
            $fullName = trim((string) ($body['fullName'] ?? ''));
            $companyName = trim((string) ($body['companyName'] ?? ''));
            $workEmail = strtolower(trim((string) ($body['workEmail'] ?? '')));
            $category = trim((string) ($body['batteryCategory'] ?? 'LMT'));
            $volume = trim((string) ($body['annualVolume'] ?? '1,000 - 10,000'));
            $plan = trim((string) ($body['planInterest'] ?? 'Pro (£499/mo)'));
            $notes = trim((string) ($body['notes'] ?? ''));

            if (strlen($fullName) < 2 || strlen($companyName) < 2 || !filter_var($workEmail, FILTER_VALIDATE_EMAIL)) {
                return $this->json(400, [
                    'error' => 'VALIDATION_ERROR',
                    'message' => 'Provide your full name, company name, and a valid work email address.',
                ]);
            }

            $this->db->ensureLeadsTable();
            $leadId = Security::uuidV4();
            $stmt = $this->db->pdo->prepare(
                'INSERT INTO compliance_leads (id, full_name, company_name, work_email, battery_category, annual_volume, plan_interest, notes, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([
                $leadId,
                substr($fullName, 0, 160),
                substr($companyName, 0, 200),
                substr($workEmail, 0, 255),
                substr($category, 0, 64),
                substr($volume, 0, 64),
                substr($plan, 0, 64),
                $notes !== '' ? substr($notes, 0, 2000) : null,
                'NEW',
            ]);

            PlatformHandler::notifyNewLead($this->env, [
                'fullName' => $fullName,
                'companyName' => $companyName,
                'workEmail' => $workEmail,
                'batteryCategory' => $category,
                'annualVolume' => $volume,
                'planInterest' => $plan,
                'notes' => $notes,
            ]);

            return $this->json(201, [
                'leadId' => $leadId,
                'status' => 'RECEIVED',
                'message' => 'Thank you! Avizaa compliance onboarding has received your request and will send your EU Feb 2027 Gap Audit within 24 hours.',
            ]);
        }

        if ($method === 'GET' && $path === '/api/v1/leads') {
            if (empty($auth['authenticated'])) {
                return $this->json(401, ['error' => 'UNAUTHORIZED', 'message' => 'Authentication required.']);
            }
            if (empty($auth['isPlatformAdmin'])) {
                return $this->json(403, [
                    'error' => 'PLATFORM_ADMIN_REQUIRED',
                    'message' => 'Only Avizaa platform administrators can access compliance audit leads.',
                ]);
            }
            $this->db->ensureLeadsTable();
            $rows = $this->db->pdo
                ->query('SELECT * FROM compliance_leads ORDER BY created_at DESC LIMIT 100')
                ->fetchAll();
            $leads = array_map(static fn (array $r): array => [
                'id' => (string) $r['id'],
                'fullName' => (string) $r['full_name'],
                'companyName' => (string) $r['company_name'],
                'workEmail' => (string) $r['work_email'],
                'batteryCategory' => (string) $r['battery_category'],
                'annualVolume' => (string) $r['annual_volume'],
                'planInterest' => (string) $r['plan_interest'],
                'notes' => $r['notes'] !== null ? (string) $r['notes'] : '',
                'status' => (string) $r['status'],
                'createdAt' => (string) $r['created_at'],
            ], $rows);
            return $this->json(200, ['leads' => $leads]);
        }

        // 2c. Bulk CSV / Sequential Serial Batch Minting
        if ($method === 'POST' && $path === '/api/v1/passports/batch-mint') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            return $this->handleBatchMint($body, $auth);
        }

        // 2d. Print-Ready QR Code ZIP + Manifest CSV Download
        if ($method === 'POST' && $path === '/api/v1/passports/batch-qr-zip') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            return $this->handleBatchQrZip($body, $auth);
        }

        // 3. Auth Endpoints
        if ($method === 'POST' && $path === '/api/v1/auth/register-tenant') {
            $slug = strtolower(trim((string) ($body['tenantSlug'] ?? '')));
            $name = trim((string) ($body['tenantName'] ?? ''));
            $email = strtolower(trim((string) ($body['adminEmail'] ?? '')));
            $pass = (string) ($body['password'] ?? '');
            if (strlen($name) < 2 || !preg_match('/^[a-z0-9-]{2,80}$/', $slug) || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 8) {
                return $this->json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Provide valid tenantName, lowercase tenantSlug, adminEmail, and password (>=8 chars).']);
            }
            if ($this->repo->findUserByEmail($email) !== null) {
                return $this->json(409, ['error' => 'EMAIL_EXISTS', 'message' => 'An account with this email already exists.']);
            }
            $this->db->ensureSaaSSchema();
            $created = $this->repo->createTenantWithAdmin($body);
            $user = $created['user'];
            $isPlatformAdmin =
                ((string) ($user['role'] ?? '')) === 'PLATFORM_ADMIN'
                || Security::isPlatformAdminEmail((string) $user['email'], $this->env->platformAdminEmails());
            $token = Security::signJwt([
                'sub' => $user['id'],
                'tenantId' => $user['tenantId'],
                'role' => $user['role'],
                'accessTier' => $user['accessTier'],
                'email' => $user['email'],
                'organizationName' => $user['organizationName'],
            ], $this->env);
            unset($user['passwordHash'], $user['isVerified']);
            $user['isPlatformAdmin'] = $isPlatformAdmin;
            return $this->json(201, ['token' => $token, 'tenant' => $created['tenant'], 'user' => $user]);
        }

        if ($method === 'POST' && $path === '/api/v1/auth/login') {
            $email = strtolower(trim((string) ($body['email'] ?? '')));
            $pass = (string) ($body['password'] ?? '');
            $user = $this->repo->findUserByEmail($email);
            if ($user === null || !Security::verifyPassword($pass, (string) $user['passwordHash'])) {
                return $this->json(401, ['error' => 'INVALID_CREDENTIALS', 'message' => 'Invalid email or password.']);
            }
            if (empty($user['isVerified'])) {
                return $this->json(403, ['error' => 'ACCOUNT_NOT_VERIFIED', 'message' => 'Account not yet verified.']);
            }
            $isPlatformAdmin =
                ((string) ($user['role'] ?? '')) === 'PLATFORM_ADMIN'
                || Security::isPlatformAdminEmail((string) $user['email'], $this->env->platformAdminEmails());
            $token = Security::signJwt([
                'sub' => $user['id'],
                'tenantId' => $user['tenantId'],
                'role' => $user['role'],
                'accessTier' => $user['accessTier'],
                'email' => $user['email'],
                'organizationName' => $user['organizationName'],
            ], $this->env);
            unset($user['passwordHash'], $user['isVerified']);
            $user['isPlatformAdmin'] = $isPlatformAdmin;
            return $this->json(200, ['token' => $token, 'user' => $user]);
        }

        if ($method === 'GET' && $path === '/api/v1/auth/me') {
            if (empty($auth['authenticated'])) {
                return $this->json(401, ['error' => 'UNAUTHORIZED', 'message' => 'Valid Bearer token required.']);
            }
            return $this->json(200, [
                'user' => [
                    'id' => $auth['userId'],
                    'tenantId' => $auth['tenantId'],
                    'email' => $auth['email'],
                    'role' => $auth['role'],
                    'accessTier' => $auth['accessTier'],
                    'organizationName' => $auth['organizationName'],
                    'isPlatformAdmin' => !empty($auth['isPlatformAdmin']),
                ],
            ]);
        }

        // 4. Tenant-Scoped Passport CRUD
        if ($method === 'GET' && $path === '/api/v1/passports') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            return $this->json(200, ['passports' => $this->repo->listByTenant((string) $auth['tenantId'])]);
        }

        if ($method === 'POST' && $path === '/api/v1/passports') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $scope = Catalog::validateBatteryScope(
                (string) ($body['batteryCategory'] ?? ''),
                (float) ($body['capacityKwh'] ?? 0)
            );
            if (!$scope['valid']) {
                return $this->json(422, ['error' => 'OUT_OF_REGULATORY_SCOPE', 'message' => $scope['reason']]);
            }
            $gs1 = Security::validateGs1Segments(
                (string) ($body['gtin'] ?? ''),
                (string) ($body['batchLot'] ?? ''),
                (string) ($body['serialNumber'] ?? '')
            );
            if (!$gs1['valid']) {
                return $this->json(400, ['error' => 'INVALID_GS1_SEGMENTS', 'message' => $gs1['message']]);
            }
            $created = $this->repo->createPassportWithFields(array_merge($body, [
                'tenantId' => $auth['tenantId'],
                'actorUserId' => $auth['userId'],
                'batteryCategory' => $scope['category'],
                'isPublished' => $body['isPublished'] ?? true,
                'hasBms' => $body['hasBms'] ?? true,
                'isRechargeable' => $body['isRechargeable'] ?? true,
                'isStationaryBess' => $body['isStationaryBess'] ?? false,
            ]));
            $this->repo->recordAuditLog([
                'tenantId' => $auth['tenantId'],
                'passportId' => $created['id'],
                'actorUserId' => $auth['userId'],
                'actorTier' => $auth['accessTier'],
                'action' => 'PASSPORT_CREATED',
                'metadata' => ['gtin' => $created['gtin'], 'serialNumber' => $created['serialNumber']],
            ]);
            return $this->json(201, ['passport' => $created]);
        }

        // 5. Passport Detail / Upsert Fields / Gap Report / Gap Report Export
        if (preg_match('#^/api/v1/passports/([0-9a-fA-F-]{36})$#', $path, $m) && $method === 'GET') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $p = $this->repo->findByIdForTenant((string) $auth['tenantId'], $m[1]);
            if ($p === null) {
                return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'Battery passport not found.']);
            }
            $fields = $this->repo->getAllFieldsForTenant((string) $auth['tenantId'], $m[1]);
            return $this->json(200, ['passport' => $p, 'fields' => $fields]);
        }

        if (preg_match('#^/api/v1/passports/([0-9a-fA-F-]{36})/fields$#', $path, $m) && $method === 'PUT') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $fieldsIn = is_array($body['fields'] ?? null) ? $body['fields'] : [];
            if (count($fieldsIn) === 0) {
                return $this->json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Provide at least one field.']);
            }
            $this->repo->upsertFieldsForTenant((string) $auth['tenantId'], $m[1], (string) $auth['userId'], $fieldsIn);
            $allFields = $this->repo->getAllFieldsForTenant((string) $auth['tenantId'], $m[1]);
            return $this->json(200, ['passportId' => $m[1], 'fields' => $allFields]);
        }

        if (preg_match('#^/api/v1/passports/([0-9a-fA-F-]{36})/gap-report$#', $path, $m) && $method === 'GET') {
            $err = $this->requireRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR', 'AUTHORITIES']);
            if ($err !== null) {
                return $err;
            }
            $p = $auth['role'] === 'AUTHORITIES'
                ? $this->repo->findPublishedById($m[1])
                : $this->repo->findByIdForTenant((string) $auth['tenantId'], $m[1]);
            if ($p === null) {
                return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'Battery passport not found.']);
            }
            $fields = $this->repo->getAllFieldsForTenant((string) $p['tenantId'], (string) $p['id']);
            $report = GapReport::generate(
                $this->catalog,
                (string) $p['batteryCategory'],
                (bool) $p['hasBms'],
                (bool) $p['isRechargeable'],
                (bool) $p['isStationaryBess'],
                $fields
            );
            return $this->json(200, [
                'passportId' => $p['id'],
                'uniqueIdentifier' => $p['uniqueIdentifier'],
                'gapReport' => $report,
            ]);
        }

        if (preg_match('#^/api/v1/passports/([0-9a-fA-F-]{36})/gap-report/export$#', $path, $m) && $method === 'GET') {
            $err = $this->requireRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR', 'AUTHORITIES']);
            if ($err !== null) {
                return $err;
            }
            $p = $auth['role'] === 'AUTHORITIES'
                ? $this->repo->findPublishedById($m[1])
                : $this->repo->findByIdForTenant((string) $auth['tenantId'], $m[1]);
            if ($p === null) {
                return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'Battery passport not found.']);
            }
            $fields = $this->repo->getAllFieldsForTenant((string) $p['tenantId'], (string) $p['id']);
            $report = GapReport::generate(
                $this->catalog,
                (string) $p['batteryCategory'],
                (bool) $p['hasBms'],
                (bool) $p['isRechargeable'],
                (bool) $p['isStationaryBess'],
                $fields
            );
            $fmt = strtolower((string) ($query['format'] ?? 'pdf'));
            $meta = ['modelName' => $p['modelName'], 'gs1Path' => $p['gs1Path']];
            if ($fmt === 'csv') {
                return [
                    'status' => 200,
                    'headers' => [
                        'Content-Type' => 'text/csv; charset=utf-8',
                        'Content-Disposition' => 'attachment; filename="avizaa-gap-report-' . $p['id'] . '.csv"',
                    ],
                    'body' => ReportExporter::renderCsv($report, $meta),
                ];
            }
            return [
                'status' => 200,
                'headers' => [
                    'Content-Type' => 'application/pdf',
                    'Content-Disposition' => 'attachment; filename="avizaa-gap-report-' . $p['id'] . '.pdf"',
                ],
                'body' => ReportExporter::renderPdf($report, $meta),
            ];
        }

        if ($method === 'POST' && $path === '/api/v1/gap-report/export') {
            $err = $this->requireRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR', 'AUTHORITIES']);
            if ($err !== null) {
                return $err;
            }
            $report = is_array($body['gapReport'] ?? null) ? $body['gapReport'] : null;
            if ($report === null) {
                return $this->json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Provide gapReport object.']);
            }
            $fmt = strtolower((string) ($body['format'] ?? $query['format'] ?? 'pdf'));
            $meta = ['modelName' => (string) ($body['modelName'] ?? 'Ad-Hoc Evaluation'), 'gs1Path' => (string) ($body['gs1Path'] ?? 'N/A')];
            if ($fmt === 'csv') {
                return [
                    'status' => 200,
                    'headers' => ['Content-Type' => 'text/csv; charset=utf-8', 'Content-Disposition' => 'attachment; filename="avizaa-gap-report.csv"'],
                    'body' => ReportExporter::renderCsv($report, $meta),
                ];
            }
            return [
                'status' => 200,
                'headers' => ['Content-Type' => 'application/pdf', 'Content-Disposition' => 'attachment; filename="avizaa-gap-report.pdf"'],
                'body' => ReportExporter::renderPdf($report, $meta),
            ];
        }

        // 6. Live BMS Telemetry Ingestion (Points 51–71)
        if ($method === 'POST' && $path === '/api/v1/bms/telemetry') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $fields = self::mapBmsTelemetry($body);
            if (count($fields) === 0) {
                return $this->json(400, ['error' => 'EMPTY_TELEMETRY', 'message' => 'Provide at least one BMS parameter (Points 51–71).']);
            }
            $tenantId = (string) $auth['tenantId'];
            $p = !empty($body['passportId'])
                ? $this->repo->findByIdForTenant($tenantId, (string) $body['passportId'])
                : (!empty($body['gtin']) && !empty($body['batchLot']) && !empty($body['serialNumber'])
                    ? $this->repo->findByGs1ForTenant($tenantId, (string) $body['gtin'], (string) $body['batchLot'], (string) $body['serialNumber'])
                    : null);
            if ($p === null) {
                return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'Battery passport not found for this tenant.']);
            }
            $this->repo->upsertFieldsForTenant($tenantId, (string) $p['id'], (string) $auth['userId'], $fields);
            if (!empty($body['batteryStatus']) && in_array($body['batteryStatus'], ['original', 'repurposed', 'reused', 'remanufactured', 'waste'], true)) {
                $this->repo->updateBatteryStatusForTenant($tenantId, (string) $p['id'], (string) $body['batteryStatus']);
            }
            $updatedPoints = array_map(static fn (array $f): int => (int) $f['pointNumber'], $fields);
            sort($updatedPoints);
            $recordedAt = gmdate('c');

            $this->repo->recordAuditLog([
                'tenantId' => $tenantId,
                'passportId' => $p['id'],
                'actorUserId' => $auth['userId'],
                'actorTier' => $auth['accessTier'],
                'action' => 'BMS_TELEMETRY_INGESTED',
                'metadata' => ['updatedPoints' => $updatedPoints, 'recordedAt' => $recordedAt],
            ]);

            $allFields = $this->repo->getAllFieldsForTenant($tenantId, (string) $p['id']);
            $gap = GapReport::generate(
                $this->catalog,
                (string) $p['batteryCategory'],
                (bool) $p['hasBms'],
                (bool) $p['isRechargeable'],
                (bool) $p['isStationaryBess'],
                $allFields
            );
            return $this->json(200, [
                'passportId' => $p['id'],
                'uniqueIdentifier' => $p['uniqueIdentifier'],
                'gs1Path' => $p['gs1Path'],
                'source' => 'BMS_SYNC',
                'accessTierEnforced' => 'LEGITIMATE_INTEREST',
                'updatedPoints' => $updatedPoints,
                'recordedAt' => $recordedAt,
                'gapReport' => $gap,
            ]);
        }

        // 7. External LLM PDF-to-JSON Extractor (returns 503 LLM_NOT_CONFIGURED when key missing)
        if ($method === 'POST' && $path === '/api/v1/extract/pdf') {
            $err = $this->requireTenantRoles($auth, ['TENANT_ADMIN', 'TENANT_EDITOR']);
            if ($err !== null) {
                return $err;
            }
            $scope = Catalog::validateBatteryScope(
                (string) ($body['batteryCategory'] ?? 'LMT'),
                (float) ($body['capacityKwh'] ?? 1.0)
            );
            if (!$scope['valid']) {
                return $this->json(422, ['error' => 'OUT_OF_REGULATORY_SCOPE', 'message' => $scope['reason']]);
            }
            $textOverride = isset($body['datasheetText']) ? trim((string) $body['datasheetText']) : '';
            if ($uploadedFile === null && $textOverride === '') {
                return $this->json(400, ['error' => 'MISSING_DOCUMENT', 'message' => 'Upload PDF under field "file" or pass "datasheetText".']);
            }
            $filename = $uploadedFile !== null ? (string) ($uploadedFile['name'] ?? 'datasheet.pdf') : 'inline-datasheet.txt';
            if (!$this->llm->isConfigured()) {
                $this->repo->recordExtractionJob([
                    'tenantId' => $auth['tenantId'],
                    'passportId' => $body['passportId'] ?? null,
                    'originalFilename' => $filename,
                    'llmModel' => $this->llm->model(),
                    'status' => 'FAILED',
                    'errorMessage' => 'LLM_API_KEY is not configured.',
                    'createdBy' => $auth['userId'],
                ]);
                return $this->json(503, [
                    'error' => 'LLM_NOT_CONFIGURED',
                    'message' => 'External LLM API key (LLM_API_KEY) is not configured on the server.',
                ]);
            }

            $text = $uploadedFile !== null
                ? LlmClient::extractTextFromPdfBytes((string) $uploadedFile['bytes'])
                : $textOverride;

            $hasBms = !isset($body['hasBms']) || filter_var($body['hasBms'], FILTER_VALIDATE_BOOLEAN);
            $isRech = !isset($body['isRechargeable']) || filter_var($body['isRechargeable'], FILTER_VALIDATE_BOOLEAN);
            $isBess = isset($body['isStationaryBess']) && filter_var($body['isStationaryBess'], FILTER_VALIDATE_BOOLEAN);

            $result = $this->llm->extractPassportFields(
                $this->catalog,
                $text,
                (string) $scope['category'],
                $hasBms,
                $isRech,
                $isBess
            );
            $jobId = $this->repo->recordExtractionJob([
                'tenantId' => $auth['tenantId'],
                'passportId' => $body['passportId'] ?? null,
                'originalFilename' => $filename,
                'llmModel' => $result['llmModel'],
                'status' => 'COMPLETED',
                'extractedPayload' => $result['extractedFields'],
                'gapReport' => $result['gapReport'],
                'createdBy' => $auth['userId'],
            ]);
            return $this->json(200, array_merge(['jobId' => $jobId], $result));
        }

        // 8. Repair & Disposal AI Chat
        if (preg_match('#^/api/v1/passports/([^/]+)/([^/]+)/([^/]+)/chat$#', $path, $m) && $method === 'POST') {
            $gtin = rawurldecode($m[1]);
            $batch = rawurldecode($m[2]);
            $serial = rawurldecode($m[3]);
            $gs1 = Security::validateGs1Segments($gtin, $batch, $serial);
            if (!$gs1['valid']) {
                return $this->json(400, ['error' => 'INVALID_GS1_LINK', 'message' => $gs1['message']]);
            }
            $message = trim((string) ($body['message'] ?? ''));
            if ($message === '') {
                return $this->json(400, ['error' => 'VALIDATION_ERROR', 'message' => 'Message is required.']);
            }
            $p = $this->repo->findPublishedByGs1($gtin, $batch, $serial);
            if ($p === null) {
                return $this->json(404, ['error' => 'PASSPORT_NOT_FOUND', 'message' => 'Published battery passport not found.']);
            }
            $authorizedFields = $this->repo->getFieldsForCaller((string) $p['tenantId'], (string) $p['id'], $auth, false);
            $history = is_array($body['history'] ?? null) ? $body['history'] : [];
            $chat = $this->llm->answerRepairChat($p, $authorizedFields, $auth, $message, $history);
            return $this->json(200, $chat);
        }

        // 9. GS1 Digital Link QR Code Export: /01/:gtin/10/:batch/21/:serial/qr
        if (preg_match('#^/01/([^/]+)/10/([^/]+)/21/([^/]+)/qr$#', $path, $m) && $method === 'GET') {
            $gtin = rawurldecode($m[1]);
            $batch = rawurldecode($m[2]);
            $serial = rawurldecode($m[3]);
            $gs1 = Security::validateGs1Segments($gtin, $batch, $serial);
            if (!$gs1['valid']) {
                return $this->json(400, ['error' => 'INVALID_GS1_LINK', 'message' => $gs1['message']]);
            }
            $url = Security::buildGs1Url($this->env->baseUrl(), $gtin, $batch, $serial);
            $size = max(120, min(1024, (int) ($query['size'] ?? 320)));
            $svg = QrGenerator::renderSvg($url, $size);
            return [
                'status' => 200,
                'headers' => [
                    'Content-Type' => 'image/svg+xml; charset=utf-8',
                    'Content-Disposition' => "inline; filename=\"dpp-{$gtin}-{$serial}.svg\"",
                ],
                'body' => $svg,
            ];
        }

        // 10. Canonical GS1 Digital Link Resolver: /01/:gtin/10/:batch/21/:serial
        if (preg_match('#^/01/([^/]+)/10/([^/]+)/21/([^/]+)$#', $path, $m) && $method === 'GET') {
            $gtin = rawurldecode($m[1]);
            $batch = rawurldecode($m[2]);
            $serial = rawurldecode($m[3]);
            $gs1 = Security::validateGs1Segments($gtin, $batch, $serial);
            if (!$gs1['valid']) {
                return $this->json(400, ['error' => 'INVALID_GS1_LINK', 'message' => $gs1['message']]);
            }

            $forceJson = strtolower((string) ($query['format'] ?? '')) === 'json';
            $accept = strtolower($headers['accept'] ?? '');
            $wantsHtml = !$forceJson && str_contains($accept, 'text/html') && !str_contains($accept, 'application/json');

            if ($wantsHtml) {
                $spaIndex = dirname(__DIR__) . '/public/index.html';
                if (is_file($spaIndex)) {
                    return [
                        'status' => 200,
                        'headers' => ['Content-Type' => 'text/html; charset=utf-8'],
                        'body' => (string) file_get_contents($spaIndex),
                    ];
                }
            }

            $p = $this->repo->findPublishedByGs1($gtin, $batch, $serial);
            if ($p === null) {
                return $this->json(404, ['error' => 'PASSPORT_NOT_FOUND', 'message' => 'No published EU Battery Passport found for this GS1 Digital Link.']);
            }
            $includeDormant = strtolower((string) ($query['includeDormant'] ?? 'false')) === 'true';
            $fields = $this->repo->getFieldsForCaller((string) $p['tenantId'], (string) $p['id'], $auth, $includeDormant);

            if (!empty($auth['authenticated']) && $auth['accessTier'] !== 'PUBLIC') {
                $this->repo->recordAuditLog([
                    'tenantId' => $p['tenantId'],
                    'passportId' => $p['id'],
                    'actorUserId' => $auth['userId'],
                    'actorTier' => $auth['accessTier'],
                    'action' => 'GS1_RESTRICTED_READ',
                    'metadata' => ['gtin' => $gtin, 'batch' => $batch, 'serial' => $serial, 'fieldCount' => count($fields)],
                ]);
            }

            $gs1Url = Security::buildGs1Url($this->env->baseUrl(), $gtin, $batch, $serial);
            return $this->json(200, [
                'gs1DigitalLink' => $gs1Url,
                'qrCodeUrls' => [
                    'svg' => "{$gs1Url}/qr?format=svg",
                    'png' => "{$gs1Url}/qr?format=svg",
                ],
                'accessTierGranted' => $auth['accessTier'],
                'brand' => PlatformHandler::getTenantBrand($this->db, (string) $p['tenantId']),
                'passport' => [
                    'id' => $p['id'],
                    'uniqueIdentifier' => $p['uniqueIdentifier'],
                    'gtin' => $p['gtin'],
                    'batchLot' => $p['batchLot'],
                    'serialNumber' => $p['serialNumber'],
                    'modelCode' => $p['modelCode'],
                    'modelName' => $p['modelName'],
                    'batteryCategory' => $p['batteryCategory'],
                    'capacityKwh' => $p['capacityKwh'],
                    'isRechargeable' => $p['isRechargeable'],
                    'isStationaryBess' => $p['isStationaryBess'],
                    'hasBms' => $p['hasBms'],
                    'batteryStatus' => $p['batteryStatus'],
                    'publishedAt' => $p['publishedAt'],
                ],
                'fields' => $fields,
                'restrictedTiersAvailable' => ['LEGITIMATE_INTEREST', 'AUTHORITIES'],
            ]);
        }

        return $this->json(404, ['error' => 'NOT_FOUND', 'message' => "Route $method $path not found."]);
    }

    /**
     * @param array<string, mixed> $auth
     * @param list<string> $roles
     * @return array{status:int,headers:array<string,string>,body:string}|null
     */
    private function requireRoles(array $auth, array $roles): ?array
    {
        if (empty($auth['authenticated'])) {
            return $this->json(401, ['error' => 'UNAUTHORIZED', 'message' => 'Authentication required.']);
        }
        if (!in_array((string) ($auth['role'] ?? ''), $roles, true)) {
            return $this->json(403, ['error' => 'FORBIDDEN', 'message' => 'Insufficient role permissions.']);
        }
        return null;
    }

    /**
     * @param array<string, mixed> $auth
     * @param list<string> $roles
     * @return array{status:int,headers:array<string,string>,body:string}|null
     */
    private function requireTenantRoles(array $auth, array $roles): ?array
    {
        $err = $this->requireRoles($auth, $roles);
        if ($err !== null) {
            return $err;
        }
        if (empty($auth['tenantId'])) {
            return $this->json(403, ['error' => 'TENANT_REQUIRED', 'message' => 'Tenant context required.']);
        }
        return null;
    }

    /**
     * @param array<string, mixed> $body
     * @return list<array<string, mixed>>
     */
    private static function mapBmsTelemetry(array $body): array
    {
        $map = [
            'ratedCapacityAh' => [51, 'Ah'],
            'capacityFadePct' => [52, '%'],
            'powerW' => [53, 'W'],
            'powerFadePct' => [54, '%'],
            'internalResistanceOhm' => [55, 'Ohm'],
            'internalResistanceIncreasePct' => [56, '%'],
            'roundTripEfficiencyPct' => [57, '%'],
            'roundTripEfficiencyFadePct' => [58, '%'],
            'socePct' => [61, '%'],
            'remainingCapacityAh' => [62, 'Ah'],
            'remainingPowerW' => [63, 'W'],
            'remainingRoundTripEfficiencyPct' => [64, '%'],
            'selfDischargeRatePctPerMonth' => [65, '%/month'],
            'ohmicResistanceOhm' => [66, 'Ohm'],
        ];

        $fields = [];
        foreach ($map as $key => [$pt, $unit]) {
            if (isset($body[$key]) && is_numeric($body[$key])) {
                $fields[] = ['pointNumber' => $pt, 'value' => (float) $body[$key], 'unit' => $unit, 'source' => 'BMS_SYNC'];
            }
        }
        if (isset($body['batteryStatus']) && is_string($body['batteryStatus'])) {
            $fields[] = ['pointNumber' => 67, 'value' => $body['batteryStatus'], 'source' => 'BMS_SYNC'];
        }
        if (isset($body['chargeDischargeCycles']) && is_numeric($body['chargeDischargeCycles'])) {
            $fields[] = ['pointNumber' => 68, 'value' => (int) $body['chargeDischargeCycles'], 'source' => 'BMS_SYNC'];
        }
        if (isset($body['negativeEvents']) && is_array($body['negativeEvents'])) {
            $fields[] = ['pointNumber' => 69, 'value' => $body['negativeEvents'], 'source' => 'BMS_SYNC'];
        }
        if (isset($body['operatingEnvironment']) && is_array($body['operatingEnvironment'])) {
            $fields[] = ['pointNumber' => 70, 'value' => $body['operatingEnvironment'], 'source' => 'BMS_SYNC'];
        }
        if (isset($body['stateOfCharge']) && is_array($body['stateOfCharge'])) {
            $fields[] = ['pointNumber' => 71, 'value' => $body['stateOfCharge'], 'source' => 'BMS_SYNC'];
        }
        return $fields;
    }

    /**
     * @param array<string, mixed> $body
     * @param array<string, mixed> $auth
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    private function handleBatchMint(array $body, array $auth): array
    {
        $tenantId = (string) $auth['tenantId'];
        $gtin = isset($body['gtin']) ? trim((string) $body['gtin']) : '';
        $modelCode = isset($body['modelCode']) ? trim((string) $body['modelCode']) : '';
        $modelName = isset($body['modelName']) ? trim((string) $body['modelName']) : '';
        $category = isset($body['batteryCategory']) ? trim((string) $body['batteryCategory']) : '';
        $capacityKwh = isset($body['capacityKwh']) ? (float) $body['capacityKwh'] : 0.0;
        $isRechargeable = !isset($body['isRechargeable']) || (bool) $body['isRechargeable'];
        $isStationaryBess = !empty($body['isStationaryBess']);
        $hasBms = !isset($body['hasBms']) || (bool) $body['hasBms'];
        $batteryStatus = isset($body['batteryStatus']) && in_array($body['batteryStatus'], ['original', 'repurposed', 'reused', 'remanufactured', 'waste'], true)
            ? (string) $body['batteryStatus']
            : 'original';
        $isPublished = !isset($body['isPublished']) || (bool) $body['isPublished'];
        $templateFields = [];

        if (!empty($body['templatePassportId'])) {
            $tpl = $this->repo->findByIdForTenant($tenantId, (string) $body['templatePassportId']);
            if ($tpl === null) {
                return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'Template passport not found for this tenant.']);
            }
            if ($gtin === '') {
                $gtin = (string) $tpl['gtin'];
            }
            if ($modelCode === '') {
                $modelCode = (string) $tpl['modelCode'];
            }
            if ($modelName === '') {
                $modelName = (string) $tpl['modelName'];
            }
            if ($category === '') {
                $category = (string) $tpl['batteryCategory'];
            }
            if ($capacityKwh <= 0.0) {
                $capacityKwh = (float) $tpl['capacityKwh'];
            }
            if (!isset($body['isRechargeable'])) {
                $isRechargeable = (bool) $tpl['isRechargeable'];
            }
            if (!isset($body['isStationaryBess'])) {
                $isStationaryBess = (bool) $tpl['isStationaryBess'];
            }
            if (!isset($body['hasBms'])) {
                $hasBms = (bool) $tpl['hasBms'];
            }
            foreach ($this->repo->getAllFieldsForTenant($tenantId, (string) $tpl['id']) as $f) {
                if (!in_array((int) $f['pointNumber'], [1, 6, 7, 67], true)) {
                    $templateFields[] = [
                        'pointNumber' => (int) $f['pointNumber'],
                        'fieldKey' => $f['fieldKey'],
                        'value' => $f['value'],
                        'unit' => $f['unit'],
                        'documentUrl' => $f['documentUrl'],
                        'integritySha256' => $f['integritySha256'],
                        'accessTier' => $f['accessTier'],
                        'source' => 'MANUAL',
                    ];
                }
            }
        }

        if ($gtin === '' || $modelCode === '' || $modelName === '' || $category === '' || $capacityKwh <= 0.0) {
            return $this->json(400, [
                'error' => 'VALIDATION_ERROR',
                'message' => 'Select a templatePassportId or provide gtin, modelCode, modelName, batteryCategory, and capacityKwh.',
            ]);
        }

        $scope = Catalog::validateBatteryScope($category, $capacityKwh);
        if (!$scope['valid']) {
            return $this->json(422, ['error' => 'OUT_OF_REGULATORY_SCOPE', 'message' => $scope['reason']]);
        }

        // Parse pairs from CSV text or sequential range
        $pairs = [];
        $csvRaw = isset($body['serialsCsv']) ? trim((string) $body['serialsCsv']) : '';
        if ($csvRaw !== '') {
            $fallbackBatch = trim((string) ($body['defaultBatchLot'] ?? $body['batchLot'] ?? 'BATCH2027'));
            foreach (preg_split('/\r?\n/', $csvRaw) ?: [] as $rawLine) {
                $line = trim($rawLine);
                if ($line === '') {
                    continue;
                }
                $lower = strtolower($line);
                if (str_starts_with($lower, 'serial') || str_starts_with($lower, 'batch')) {
                    continue;
                }
                $cols = array_map(
                    static fn (string $s): string => trim($s, " \t\"'"),
                    preg_split('/[,;\t]+/', $line) ?: []
                );
                if (count($cols) >= 2 && $cols[0] !== '' && $cols[1] !== '') {
                    $pairs[] = ['batchLot' => $cols[0], 'serialNumber' => $cols[1]];
                } elseif (!empty($cols[0])) {
                    $pairs[] = ['batchLot' => $fallbackBatch, 'serialNumber' => $cols[0]];
                }
                if (count($pairs) >= 500) {
                    break;
                }
            }
        } elseif (!empty($body['count']) && (int) $body['count'] > 0) {
            $count = min(500, max(1, (int) $body['count']));
            $batch = trim((string) ($body['batchLot'] ?? $body['defaultBatchLot'] ?? 'BATCH2027'));
            $prefix = (string) ($body['serialPrefix'] ?? 'SN');
            $start = max(0, (int) ($body['startNumber'] ?? 1));
            $padWidth = min(12, max(1, (int) ($body['padWidth'] ?? 6)));
            for ($i = 0; $i < $count; $i++) {
                $num = str_pad((string) ($start + $i), $padWidth, '0', STR_PAD_LEFT);
                $pairs[] = ['batchLot' => $batch, 'serialNumber' => $prefix . $num];
            }
        }

        if (count($pairs) === 0) {
            return $this->json(400, [
                'error' => 'EMPTY_BATCH',
                'message' => 'Provide serialsCsv lines or a sequential range (batchLot, serialPrefix, startNumber, count).',
            ]);
        }

        $minted = [];
        $skippedDuplicates = [];
        $invalidRows = [];

        foreach ($pairs as $pair) {
            $gs1Check = Security::validateGs1Segments($gtin, $pair['batchLot'], $pair['serialNumber']);
            if (!$gs1Check['valid']) {
                $invalidRows[] = [
                    'row' => "{$pair['batchLot']},{$pair['serialNumber']}",
                    'reason' => $gs1Check['message'] ?? 'Invalid GS1 segment',
                ];
                continue;
            }
            $existing = $this->repo->findByGs1ForTenant($tenantId, $gtin, $pair['batchLot'], $pair['serialNumber']);
            if ($existing !== null) {
                $skippedDuplicates[] = "{$pair['batchLot']}/{$pair['serialNumber']}";
                continue;
            }
            $created = $this->repo->createPassportWithFields([
                'tenantId' => $tenantId,
                'actorUserId' => $auth['userId'],
                'gtin' => $gtin,
                'modelCode' => $modelCode,
                'modelName' => $modelName,
                'batteryCategory' => $scope['category'],
                'capacityKwh' => $capacityKwh,
                'isRechargeable' => $isRechargeable,
                'isStationaryBess' => $isStationaryBess,
                'hasBms' => $hasBms,
                'batchLot' => $pair['batchLot'],
                'serialNumber' => $pair['serialNumber'],
                'batteryStatus' => $batteryStatus,
                'isPublished' => $isPublished,
                'fields' => $templateFields,
            ]);
            $minted[] = [
                'id' => $created['id'],
                'gtin' => $created['gtin'],
                'batchLot' => $created['batchLot'],
                'serialNumber' => $created['serialNumber'],
                'gs1Path' => $created['gs1Path'],
                'gs1Url' => Security::buildGs1Url($this->env->baseUrl(), (string) $created['gtin'], (string) $created['batchLot'], (string) $created['serialNumber']),
            ];
        }

        $this->repo->recordAuditLog([
            'tenantId' => $tenantId,
            'passportId' => $minted[0]['id'] ?? null,
            'actorUserId' => $auth['userId'],
            'actorTier' => $auth['accessTier'],
            'action' => 'BATCH_MINTED',
            'metadata' => [
                'gtin' => $gtin,
                'createdCount' => count($minted),
                'skippedCount' => count($skippedDuplicates),
                'invalidCount' => count($invalidRows),
            ],
        ]);

        return $this->json(201, [
            'modelName' => $modelName,
            'gtin' => $gtin,
            'createdCount' => count($minted),
            'skippedCount' => count($skippedDuplicates),
            'invalidCount' => count($invalidRows),
            'skippedDuplicates' => $skippedDuplicates,
            'invalidRows' => $invalidRows,
            'passports' => $minted,
        ]);
    }

    /**
     * @param array<string, mixed> $body
     * @param array<string, mixed> $auth
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    private function handleBatchQrZip(array $body, array $auth): array
    {
        $tenantId = (string) $auth['tenantId'];
        $all = $this->repo->listByTenant($tenantId);
        $ids = is_array($body['passportIds'] ?? null) ? array_map('strval', $body['passportIds']) : null;
        $batchFilter = isset($body['batchLot']) ? trim((string) $body['batchLot']) : '';

        if ($ids !== null && count($ids) > 0) {
            $selected = array_values(array_filter($all, static fn (array $p): bool => in_array((string) $p['id'], $ids, true)));
        } elseif ($batchFilter !== '') {
            $selected = array_values(array_filter($all, static fn (array $p): bool => (string) $p['batchLot'] === $batchFilter));
        } else {
            $selected = array_slice($all, 0, 100);
        }

        if (count($selected) === 0) {
            return $this->json(404, ['error' => 'NOT_FOUND', 'message' => 'No matching tenant passports found for QR ZIP export.']);
        }

        $entries = [];
        $manifestFp = fopen('php://temp', 'r+');
        if ($manifestFp === false) {
            return $this->json(500, ['error' => 'INTERNAL_ERROR', 'message' => 'Failed to create ZIP manifest buffer.']);
        }
        fputcsv($manifestFp, ['modelName', 'gtin', 'batchLot', 'serialNumber', 'gs1DigitalLink', 'qrFile']);

        foreach ($selected as $p) {
            $gs1Url = Security::buildGs1Url($this->env->baseUrl(), (string) $p['gtin'], (string) $p['batchLot'], (string) $p['serialNumber']);
            $svg = QrGenerator::renderSvg($gs1Url, 320);
            $qrFile = sprintf('qr/%s_%s_%s.svg', $p['gtin'], $p['batchLot'], $p['serialNumber']);
            $entries[] = ['name' => $qrFile, 'data' => $svg];
            fputcsv($manifestFp, [$p['modelName'], $p['gtin'], $p['batchLot'], $p['serialNumber'], $gs1Url, $qrFile]);
        }

        rewind($manifestFp);
        $manifestCsv = (string) stream_get_contents($manifestFp);
        fclose($manifestFp);
        array_unshift($entries, ['name' => 'manifest.csv', 'data' => $manifestCsv]);

        $zipBytes = ZipBuilder::build($entries);
        $count = count($selected);
        return [
            'status' => 200,
            'headers' => [
                'Content-Type' => 'application/zip',
                'Content-Disposition' => "attachment; filename=\"avizaa-qr-batch-{$count}.zip\"",
            ],
            'body' => $zipBytes,
        ];
    }

    /**
     * @param array<string, mixed> $payload
     * @param array<string, string> $extraHeaders
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    private function json(int $status, array $payload, array $extraHeaders = []): array
    {
        return [
            'status' => $status,
            'headers' => array_merge(['Content-Type' => 'application/json; charset=utf-8'], $extraHeaders),
            'body' => (string) json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ];
    }
}
