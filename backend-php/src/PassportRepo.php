<?php
declare(strict_types=1);

namespace AvizaaDpp;

use PDO;
use RuntimeException;

/**
 * Multi-tenant PDO repository enforcing strict tenant_id isolation and
 * Regulation (EU) 2023/1542 Article 77(2) 3-tier access control at SQL & serializer layers.
 */
final class PassportRepo
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly Catalog $catalog,
        private readonly string $dialect = 'mysql'
    ) {
    }

    /** @return array<string, mixed>|null */
    public function findUserByEmail(string $email): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1');
        $stmt->execute([trim($email)]);
        $row = $stmt->fetch();
        return is_array($row) ? $this->mapUser($row) : null;
    }

    /**
     * @param array<string, mixed> $input
     * @return array{tenant:array<string,mixed>,user:array<string,mixed>}
     */
    public function createTenantWithAdmin(array $input): array
    {
        $tenantId = Security::uuidV4();
        $userId = Security::uuidV4();
        $slug = strtolower(trim((string) $input['tenantSlug']));
        $name = trim((string) $input['tenantName']);
        $email = strtolower(trim((string) $input['adminEmail']));
        $eori = isset($input['eoriNumber']) && trim((string) $input['eoriNumber']) !== ''
            ? trim((string) $input['eoriNumber'])
            : null;
        $hash = Security::hashPassword((string) $input['password']);

        $this->pdo->beginTransaction();
        try {
            $stmtT = $this->pdo->prepare(
                'INSERT INTO tenants (id, slug, name, eori_number, contact_email, status) VALUES (?, ?, ?, ?, ?, ?)'
            );
            $stmtT->execute([$tenantId, $slug, $name, $eori, $email, 'ACTIVE']);

            $stmtU = $this->pdo->prepare(
                'INSERT INTO users (id, tenant_id, email, password_hash, role, access_tier, organization_name, is_verified) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
            );
            $stmtU->execute([$userId, $tenantId, $email, $hash, 'TENANT_ADMIN', 'LEGITIMATE_INTEREST', $name]);

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }

        return [
            'tenant' => [
                'id' => $tenantId,
                'slug' => $slug,
                'name' => $name,
                'eoriNumber' => $eori,
                'contactEmail' => $email,
                'status' => 'ACTIVE',
            ],
            'user' => [
                'id' => $userId,
                'tenantId' => $tenantId,
                'email' => $email,
                'passwordHash' => $hash,
                'role' => 'TENANT_ADMIN',
                'accessTier' => 'LEGITIMATE_INTEREST',
                'organizationName' => $name,
                'isVerified' => true,
            ],
        ];
    }

    /** @param array<string, mixed> $input */
    public function createUser(array $input): string
    {
        $id = Security::uuidV4();
        $stmt = $this->pdo->prepare(
            'INSERT INTO users (id, tenant_id, email, password_hash, role, access_tier, organization_name, is_verified) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
        );
        $stmt->execute([
            $id,
            $input['tenantId'] ?? null,
            strtolower(trim((string) $input['email'])),
            Security::hashPassword((string) $input['password']),
            (string) $input['role'],
            (string) $input['accessTier'],
            (string) $input['organizationName'],
        ]);
        return $id;
    }

    /** @return list<array<string, mixed>> */
    public function listPublishedDemos(int $limit = 12): array
    {
        $sql = 'SELECT bp.*, bm.model_code, bm.model_name, bm.battery_category, bm.capacity_kwh, bm.is_rechargeable, bm.is_stationary_bess, bm.has_bms
                FROM battery_passports bp
                INNER JOIN battery_models bm ON bm.id = bp.model_id AND bm.tenant_id = bp.tenant_id
                WHERE bp.is_published = 1
                ORDER BY bp.created_at DESC
                LIMIT ' . max(1, min(50, $limit));
        $rows = $this->pdo->query($sql)->fetchAll();
        return array_map([$this, 'mapPassport'], $rows);
    }

    /** @return list<array<string, mixed>> */
    public function listByTenant(string $tenantId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT bp.*, bm.model_code, bm.model_name, bm.battery_category, bm.capacity_kwh, bm.is_rechargeable, bm.is_stationary_bess, bm.has_bms
             FROM battery_passports bp
             INNER JOIN battery_models bm ON bm.id = bp.model_id AND bm.tenant_id = bp.tenant_id
             WHERE bp.tenant_id = ?
             ORDER BY bp.created_at DESC'
        );
        $stmt->execute([$tenantId]);
        return array_map([$this, 'mapPassport'], $stmt->fetchAll());
    }

    /** @return array<string, mixed>|null */
    public function findByIdForTenant(string $tenantId, string $passportId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT bp.*, bm.model_code, bm.model_name, bm.battery_category, bm.capacity_kwh, bm.is_rechargeable, bm.is_stationary_bess, bm.has_bms
             FROM battery_passports bp
             INNER JOIN battery_models bm ON bm.id = bp.model_id AND bm.tenant_id = bp.tenant_id
             WHERE bp.tenant_id = ? AND bp.id = ? LIMIT 1'
        );
        $stmt->execute([$tenantId, $passportId]);
        $row = $stmt->fetch();
        return is_array($row) ? $this->mapPassport($row) : null;
    }

    /** @return array<string, mixed>|null */
    public function findByGs1ForTenant(string $tenantId, string $gtin, string $batch, string $serial): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT bp.*, bm.model_code, bm.model_name, bm.battery_category, bm.capacity_kwh, bm.is_rechargeable, bm.is_stationary_bess, bm.has_bms
             FROM battery_passports bp
             INNER JOIN battery_models bm ON bm.id = bp.model_id AND bm.tenant_id = bp.tenant_id
             WHERE bp.tenant_id = ? AND bp.gtin = ? AND bp.batch_lot = ? AND bp.serial_number = ? LIMIT 1'
        );
        $stmt->execute([$tenantId, $gtin, $batch, $serial]);
        $row = $stmt->fetch();
        return is_array($row) ? $this->mapPassport($row) : null;
    }

    /** @return array<string, mixed>|null */
    public function findPublishedById(string $passportId): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT bp.*, bm.model_code, bm.model_name, bm.battery_category, bm.capacity_kwh, bm.is_rechargeable, bm.is_stationary_bess, bm.has_bms
             FROM battery_passports bp
             INNER JOIN battery_models bm ON bm.id = bp.model_id AND bm.tenant_id = bp.tenant_id
             WHERE bp.id = ? AND bp.is_published = 1 LIMIT 1'
        );
        $stmt->execute([$passportId]);
        $row = $stmt->fetch();
        return is_array($row) ? $this->mapPassport($row) : null;
    }

    /** @return array<string, mixed>|null */
    public function findPublishedByGs1(string $gtin, string $batch, string $serial): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT bp.*, bm.model_code, bm.model_name, bm.battery_category, bm.capacity_kwh, bm.is_rechargeable, bm.is_stationary_bess, bm.has_bms
             FROM battery_passports bp
             INNER JOIN battery_models bm ON bm.id = bp.model_id AND bm.tenant_id = bp.tenant_id
             WHERE bp.gtin = ? AND bp.batch_lot = ? AND bp.serial_number = ? AND bp.is_published = 1 LIMIT 1'
        );
        $stmt->execute([$gtin, $batch, $serial]);
        $row = $stmt->fetch();
        return is_array($row) ? $this->mapPassport($row) : null;
    }

    /**
     * Creates a tenant-scoped battery model (if needed) + battery passport + initial fields.
     *
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function createPassportWithFields(array $input): array
    {
        $tenantId = (string) $input['tenantId'];
        $gtin = (string) $input['gtin'];
        $batch = (string) $input['batchLot'];
        $serial = (string) $input['serialNumber'];

        $this->pdo->beginTransaction();
        try {
            $stmtModel = $this->pdo->prepare(
                'SELECT id FROM battery_models WHERE tenant_id = ? AND gtin = ? LIMIT 1'
            );
            $stmtModel->execute([$tenantId, $gtin]);
            $modelId = $stmtModel->fetchColumn();

            if ($modelId === false) {
                $modelId = Security::uuidV4();
                $insModel = $this->pdo->prepare(
                    'INSERT INTO battery_models (id, tenant_id, gtin, model_code, model_name, battery_category, capacity_kwh, is_rechargeable, is_stationary_bess, has_bms)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $insModel->execute([
                    $modelId,
                    $tenantId,
                    $gtin,
                    (string) $input['modelCode'],
                    (string) $input['modelName'],
                    (string) $input['batteryCategory'],
                    (float) $input['capacityKwh'],
                    !empty($input['isRechargeable']) ? 1 : 0,
                    !empty($input['isStationaryBess']) ? 1 : 0,
                    !empty($input['hasBms']) ? 1 : 0,
                ]);
            }

            $passportId = Security::uuidV4();
            $uid = "urn:avizaa:dpp:01:{$gtin}:10:{$batch}:21:{$serial}";
            $isPublished = !empty($input['isPublished']) ? 1 : 0;
            $publishedAt = $isPublished === 1 ? gmdate('Y-m-d H:i:s') : null;

            $insP = $this->pdo->prepare(
                'INSERT INTO battery_passports (id, tenant_id, model_id, unique_identifier, gtin, batch_lot, serial_number, battery_status, is_published, published_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $insP->execute([
                $passportId,
                $tenantId,
                (string) $modelId,
                $uid,
                $gtin,
                $batch,
                $serial,
                (string) ($input['batteryStatus'] ?? 'original'),
                $isPublished,
                $publishedAt,
            ]);

            $autoFields = [
                ['pointNumber' => 1, 'value' => $uid],
                ['pointNumber' => 6, 'value' => (string) $input['batteryCategory']],
                [
                    'pointNumber' => 7,
                    'value' => [
                        'modelCode' => (string) $input['modelCode'],
                        'batchLot' => $batch,
                        'serialNumber' => $serial,
                    ],
                ],
                ['pointNumber' => 67, 'value' => (string) ($input['batteryStatus'] ?? 'original')],
            ];
            $userFields = is_array($input['fields'] ?? null) ? $input['fields'] : [];
            $this->upsertFieldsInternal(
                $tenantId,
                $passportId,
                isset($input['actorUserId']) ? (string) $input['actorUserId'] : null,
                array_merge($autoFields, $userFields)
            );

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }

        $created = $this->findByIdForTenant($tenantId, $passportId);
        if ($created === null) {
            throw new RuntimeException('Failed to read created passport.');
        }
        return $created;
    }

    /** @param list<array<string, mixed>> $fields */
    public function upsertFieldsForTenant(string $tenantId, string $passportId, ?string $actorUserId, array $fields): void
    {
        $owned = $this->findByIdForTenant($tenantId, $passportId);
        if ($owned === null) {
            throw new RuntimeException('NOT_FOUND');
        }
        $this->upsertFieldsInternal($tenantId, $passportId, $actorUserId, $fields);
    }

    public function updateBatteryStatusForTenant(string $tenantId, string $passportId, string $status): void
    {
        $stmt = $this->pdo->prepare(
            'UPDATE battery_passports SET battery_status = ?, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = ? AND id = ?'
        );
        $stmt->execute([$status, $tenantId, $passportId]);
    }

    /** @return list<array<string, mixed>> */
    public function getAllFieldsForTenant(string $tenantId, string $passportId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT v.*, c.code, c.label, c.section, c.annex_reference, c.value_type, c.dormant_feb_2027
             FROM passport_field_values v
             INNER JOIN data_point_catalog c ON c.point_number = v.point_number
             WHERE v.tenant_id = ? AND v.passport_id = ?
             ORDER BY v.point_number ASC, v.field_key ASC'
        );
        $stmt->execute([$tenantId, $passportId]);
        return array_map([$this, 'mapFieldRow'], $stmt->fetchAll());
    }

    /**
     * Strict Art. 77(2) RBAC query + serializer double-filter.
     * Unauthenticated callers ONLY receive access_tier = 'PUBLIC' rows.
     *
     * @param array<string, mixed> $auth
     * @return list<array<string, mixed>>
     */
    public function getFieldsForCaller(
        string $tenantId,
        string $passportId,
        array $auth,
        bool $includeDormant = false
    ): array {
        $allowedTiers = Security::allowedTiersForAuth($auth);
        $placeholders = implode(',', array_fill(0, count($allowedTiers), '?'));
        $dormantSql = $includeDormant ? '' : ' AND c.dormant_feb_2027 = 0';

        $sql = "SELECT v.*, c.code, c.label, c.section, c.annex_reference, c.value_type, c.dormant_feb_2027
                FROM passport_field_values v
                INNER JOIN data_point_catalog c ON c.point_number = v.point_number
                WHERE v.tenant_id = ? AND v.passport_id = ? AND v.access_tier IN ($placeholders)$dormantSql
                ORDER BY v.point_number ASC, v.field_key ASC";

        $params = array_merge([$tenantId, $passportId], $allowedTiers);
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);

        $rows = array_map([$this, 'mapFieldRow'], $stmt->fetchAll());
        // Defense-in-depth serializer filter
        return array_values(array_filter(
            $rows,
            static fn (array $r): bool => in_array($r['accessTier'], $allowedTiers, true)
        ));
    }

    /** @param array<string, mixed> $entry */
    public function recordAuditLog(array $entry): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO audit_logs (id, tenant_id, passport_id, actor_user_id, actor_tier, action, metadata_json)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            Security::uuidV4(),
            (string) $entry['tenantId'],
            $entry['passportId'] ?? null,
            $entry['actorUserId'] ?? null,
            (string) ($entry['actorTier'] ?? 'PUBLIC'),
            (string) $entry['action'],
            isset($entry['metadata']) ? (string) json_encode($entry['metadata']) : null,
        ]);
    }

    /** @param array<string, mixed> $entry */
    public function recordExtractionJob(array $entry): string
    {
        $id = Security::uuidV4();
        $stmt = $this->pdo->prepare(
            'INSERT INTO extraction_jobs (id, tenant_id, passport_id, original_filename, llm_model, status, extracted_payload_json, gap_report_json, error_message, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $id,
            (string) $entry['tenantId'],
            $entry['passportId'] ?? null,
            (string) $entry['originalFilename'],
            (string) $entry['llmModel'],
            (string) $entry['status'],
            isset($entry['extractedPayload']) ? (string) json_encode($entry['extractedPayload']) : null,
            isset($entry['gapReport']) ? (string) json_encode($entry['gapReport']) : null,
            $entry['errorMessage'] ?? null,
            $entry['createdBy'] ?? null,
        ]);
        return $id;
    }

    /** @param list<array<string, mixed>> $fields */
    private function upsertFieldsInternal(string $tenantId, string $passportId, ?string $actorUserId, array $fields): void
    {
        foreach ($fields as $f) {
            $pt = (int) ($f['pointNumber'] ?? 0);
            $def = $this->catalog->get($pt);
            if ($def === null) {
                continue;
            }
            $fieldKey = isset($f['fieldKey']) && trim((string) $f['fieldKey']) !== ''
                ? trim((string) $f['fieldKey'])
                : 'default';
            // Enforce catalog's regulatory access tier (only point 72 voluntary may choose custom tier)
            $tier = ($pt === 72 && isset($f['accessTier']) && in_array($f['accessTier'], ['PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES'], true))
                ? (string) $f['accessTier']
                : (string) $def['accessTier'];

            $valJson = (string) json_encode($f['value'] ?? null, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            $unit = isset($f['unit']) && $f['unit'] !== '' ? (string) $f['unit'] : null;
            $docUrl = isset($f['documentUrl']) && $f['documentUrl'] !== '' ? (string) $f['documentUrl'] : null;
            $sha = isset($f['integritySha256']) && $f['integritySha256'] !== '' ? (string) $f['integritySha256'] : null;
            $source = in_array($f['source'] ?? 'MANUAL', ['MANUAL', 'LLM_EXTRACTED', 'BMS_SYNC'], true)
                ? (string) ($f['source'] ?? 'MANUAL')
                : 'MANUAL';

            $existingStmt = $this->pdo->prepare(
                'SELECT id FROM passport_field_values WHERE passport_id = ? AND point_number = ? AND field_key = ? LIMIT 1'
            );
            $existingStmt->execute([$passportId, $pt, $fieldKey]);
            $existingId = $existingStmt->fetchColumn();

            if ($existingId !== false) {
                $upd = $this->pdo->prepare(
                    'UPDATE passport_field_values
                     SET access_tier = ?, value_json = ?, unit = ?, document_url = ?, integrity_sha256 = ?, source = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
                     WHERE id = ? AND tenant_id = ?'
                );
                $upd->execute([$tier, $valJson, $unit, $docUrl, $sha, $source, $actorUserId, (string) $existingId, $tenantId]);
            } else {
                $ins = $this->pdo->prepare(
                    'INSERT INTO passport_field_values (id, tenant_id, passport_id, point_number, field_key, access_tier, value_json, unit, document_url, integrity_sha256, source, updated_by)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $ins->execute([
                    Security::uuidV4(),
                    $tenantId,
                    $passportId,
                    $pt,
                    $fieldKey,
                    $tier,
                    $valJson,
                    $unit,
                    $docUrl,
                    $sha,
                    $source,
                    $actorUserId,
                ]);
            }
        }
    }

    /** @param array<string, mixed> $row @return array<string, mixed> */
    private function mapUser(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'tenantId' => $row['tenant_id'] !== null ? (string) $row['tenant_id'] : null,
            'email' => (string) $row['email'],
            'passwordHash' => (string) $row['password_hash'],
            'role' => (string) $row['role'],
            'accessTier' => (string) $row['access_tier'],
            'organizationName' => (string) $row['organization_name'],
            'isVerified' => ((int) $row['is_verified']) === 1,
        ];
    }

    /** @param array<string, mixed> $row @return array<string, mixed> */
    private function mapPassport(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'tenantId' => (string) $row['tenant_id'],
            'modelId' => (string) $row['model_id'],
            'uniqueIdentifier' => (string) $row['unique_identifier'],
            'gtin' => (string) $row['gtin'],
            'batchLot' => (string) $row['batch_lot'],
            'serialNumber' => (string) $row['serial_number'],
            'modelCode' => (string) $row['model_code'],
            'modelName' => (string) $row['model_name'],
            'batteryCategory' => (string) $row['battery_category'],
            'capacityKwh' => (float) $row['capacity_kwh'],
            'isRechargeable' => ((int) $row['is_rechargeable']) === 1,
            'isStationaryBess' => ((int) $row['is_stationary_bess']) === 1,
            'hasBms' => ((int) $row['has_bms']) === 1,
            'batteryStatus' => (string) $row['battery_status'],
            'isPublished' => ((int) $row['is_published']) === 1,
            'publishedAt' => $row['published_at'] !== null ? (string) $row['published_at'] : null,
            'gs1Path' => sprintf('/01/%s/10/%s/21/%s', $row['gtin'], $row['batch_lot'], $row['serial_number']),
        ];
    }

    /** @param array<string, mixed> $row @return array<string, mixed> */
    private function mapFieldRow(array $row): array
    {
        $rawVal = $row['value_json'] ?? 'null';
        $decodedVal = is_string($rawVal) ? json_decode($rawVal, true) : $rawVal;
        return [
            'pointNumber' => (int) $row['point_number'],
            'fieldKey' => (string) $row['field_key'],
            'code' => (string) $row['code'],
            'label' => (string) $row['label'],
            'section' => (string) $row['section'],
            'annexReference' => (string) $row['annex_reference'],
            'accessTier' => (string) $row['access_tier'],
            'valueType' => (string) $row['value_type'],
            'dormantFeb2027' => ((int) $row['dormant_feb_2027']) === 1,
            'value' => $decodedVal,
            'unit' => $row['unit'] !== null ? (string) $row['unit'] : null,
            'documentUrl' => $row['document_url'] !== null ? (string) $row['document_url'] : null,
            'integritySha256' => $row['integrity_sha256'] !== null ? (string) $row['integrity_sha256'] : null,
            'source' => (string) $row['source'],
            'updatedAt' => (string) $row['updated_at'],
        ];
    }
}
