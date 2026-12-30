<?php
declare(strict_types=1);

namespace AvizaaDpp;

use PDO;
use PDOException;
use RuntimeException;

/**
 * PDO Database connector supporting IONOS MySQL 8 / MariaDB 10.6+ (production)
 * and SQLite (local automated integration tests).
 */
final class Database
{
    public readonly PDO $pdo;
    public readonly string $dialect;
    private bool $saasSchemaEnsured = false;

    public function __construct(Env $env)
    {
        $dialect = strtolower($env->get('DB_DIALECT', 'mysql'));
        $databaseUrl = trim($env->get('DATABASE_URL', ''));

        if ($dialect === 'sqlite' || str_starts_with($databaseUrl, 'sqlite:')) {
            $this->dialect = 'sqlite';
            $path = $databaseUrl !== ''
                ? preg_replace('/^sqlite:/', '', $databaseUrl)
                : ':memory:';
            if ($path !== ':memory:') {
                $dir = dirname((string) $path);
                if (!is_dir($dir)) {
                    mkdir($dir, 0775, true);
                }
            }
            $this->pdo = new PDO('sqlite:' . $path, null, null, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            $this->pdo->exec('PRAGMA foreign_keys = ON;');
            return;
        }

        $this->dialect = 'mysql';
        if ($databaseUrl !== '' && str_starts_with($databaseUrl, 'mysql://')) {
            $parts = parse_url($databaseUrl);
            if ($parts === false || empty($parts['host']) || empty($parts['path'])) {
                throw new RuntimeException('Invalid mysql:// DATABASE_URL format.');
            }
            $host = $parts['host'];
            $port = (int) ($parts['port'] ?? 3306);
            $name = ltrim($parts['path'], '/');
            $user = urldecode((string) ($parts['user'] ?? ''));
            $pass = urldecode((string) ($parts['pass'] ?? ''));
        } else {
            $host = $env->get('DB_HOST', '127.0.0.1');
            $port = $env->getInt('DB_PORT', 3306);
            $name = $env->get('DB_NAME', 'avizaa_dpp');
            $user = $env->get('DB_USER', '');
            $pass = $env->get('DB_PASS', '');
        }

        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $name);
        $this->pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }

    /**
     * Initializes tables for SQLite testing or checks/seeds the 72-point EU catalog on MySQL.
     */
    public function initializeSchema(?string $catalogSqlPath = null): void
    {
        if ($this->dialect === 'sqlite') {
            $this->createSqliteTables();
        } else {
            // On MySQL, run schema.mysql.sql idempotently if tables are not yet created
            $schemaFile = dirname(__DIR__, 2) . '/backend/db/schema.mysql.sql';
            if (!is_file($schemaFile)) {
                $schemaFile = dirname(__DIR__) . '/db/schema.mysql.sql';
            }
            if (is_file($schemaFile)) {
                $sql = (string) file_get_contents($schemaFile);
                foreach (self::splitSqlStatements($sql) as $stmt) {
                    $this->pdo->exec($stmt);
                }
            }
        }

        // Seed all 72 catalog rows idempotently if missing
        $count = (int) $this->pdo->query('SELECT COUNT(*) FROM data_point_catalog')->fetchColumn();
        if ($count < 72) {
            $seedFile = $catalogSqlPath;
            if ($seedFile === null || !is_file($seedFile)) {
                $candidate1 = dirname(__DIR__) . '/db/seed_catalog.sql';
                $candidate2 = dirname(__DIR__, 2) . '/backend/db/seed_catalog.sql';
                $seedFile = is_file($candidate1) ? $candidate1 : $candidate2;
            }
            if (!is_file($seedFile)) {
                throw new RuntimeException('Cannot locate seed_catalog.sql to populate 72 EU data points.');
            }
            $sql = (string) file_get_contents($seedFile);
            if ($this->dialect === 'sqlite') {
                $sql = str_replace('INSERT INTO data_point_catalog', 'INSERT OR IGNORE INTO data_point_catalog', $sql);
            } else {
                $sql = str_replace('INSERT INTO data_point_catalog', 'INSERT IGNORE INTO data_point_catalog', $sql);
            }
            foreach (self::splitSqlStatements($sql) as $stmt) {
                $this->pdo->exec($stmt);
            }
        }
    }

    /** @return list<string> */
    private static function splitSqlStatements(string $sql): array
    {
        $lines = preg_split('/\r?\n/', $sql) ?: [];
        $clean = [];
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '--')) {
                continue;
            }
            $clean[] = $line;
        }
        $joined = implode("\n", $clean);
        $rawStmts = explode(';', $joined);
        $result = [];
        foreach ($rawStmts as $s) {
            $t = trim($s);
            if ($t !== '') {
                $result[] = $t;
            }
        }
        return $result;
    }

    private function createSqliteTables(): void
    {
        $ddl = <<<'SQL'
CREATE TABLE IF NOT EXISTS tenants (
    id CHAR(36) PRIMARY KEY,
    slug VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    eori_number VARCHAR(64) NULL,
    contact_email VARCHAR(255) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) PRIMARY KEY,
    tenant_id CHAR(36) NULL REFERENCES tenants(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL,
    access_tier VARCHAR(32) NOT NULL,
    organization_name VARCHAR(255) NOT NULL,
    is_verified INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS data_point_catalog (
    point_number INTEGER PRIMARY KEY,
    code VARCHAR(80) NOT NULL UNIQUE,
    label VARCHAR(255) NOT NULL,
    section VARCHAR(64) NOT NULL,
    annex_reference VARCHAR(64) NOT NULL,
    access_tier VARCHAR(32) NOT NULL,
    value_type VARCHAR(32) NOT NULL,
    ev_rule VARCHAR(32) NOT NULL,
    lmt_rule VARCHAR(32) NOT NULL,
    industrial_rule VARCHAR(32) NOT NULL,
    requires_bms INTEGER NOT NULL DEFAULT 0,
    dormant_feb_2027 INTEGER NOT NULL DEFAULT 0,
    is_repetition INTEGER NOT NULL DEFAULT 0,
    requires_doc_hash INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS battery_models (
    id CHAR(36) PRIMARY KEY,
    tenant_id CHAR(36) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    gtin VARCHAR(14) NOT NULL,
    model_code VARCHAR(120) NOT NULL,
    model_name VARCHAR(255) NOT NULL,
    battery_category VARCHAR(32) NOT NULL,
    capacity_kwh REAL NOT NULL,
    is_rechargeable INTEGER NOT NULL DEFAULT 1,
    is_stationary_bess INTEGER NOT NULL DEFAULT 0,
    has_bms INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(tenant_id, gtin)
);
CREATE TABLE IF NOT EXISTS battery_passports (
    id CHAR(36) PRIMARY KEY,
    tenant_id CHAR(36) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    model_id CHAR(36) NOT NULL REFERENCES battery_models(id) ON DELETE RESTRICT,
    unique_identifier VARCHAR(180) NOT NULL UNIQUE,
    gtin VARCHAR(14) NOT NULL,
    batch_lot VARCHAR(64) NOT NULL,
    serial_number VARCHAR(64) NOT NULL,
    battery_status VARCHAR(32) NOT NULL DEFAULT 'original',
    is_published INTEGER NOT NULL DEFAULT 0,
    published_at TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(gtin, batch_lot, serial_number)
);
CREATE TABLE IF NOT EXISTS passport_field_values (
    id CHAR(36) PRIMARY KEY,
    tenant_id CHAR(36) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    passport_id CHAR(36) NOT NULL REFERENCES battery_passports(id) ON DELETE CASCADE,
    point_number INTEGER NOT NULL REFERENCES data_point_catalog(point_number) ON DELETE RESTRICT,
    field_key VARCHAR(100) NOT NULL DEFAULT 'default',
    access_tier VARCHAR(32) NOT NULL,
    value_json TEXT NOT NULL,
    unit VARCHAR(32) NULL,
    document_url VARCHAR(1024) NULL,
    integrity_sha256 VARCHAR(64) NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
    updated_by CHAR(36) NULL REFERENCES users(id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(passport_id, point_number, field_key)
);
CREATE TABLE IF NOT EXISTS extraction_jobs (
    id CHAR(36) PRIMARY KEY,
    tenant_id CHAR(36) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    passport_id CHAR(36) NULL REFERENCES battery_passports(id) ON DELETE SET NULL,
    original_filename VARCHAR(255) NOT NULL,
    llm_model VARCHAR(120) NOT NULL,
    status VARCHAR(32) NOT NULL,
    extracted_payload_json TEXT NULL,
    gap_report_json TEXT NULL,
    error_message TEXT NULL,
    created_by CHAR(36) NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_logs (
    id CHAR(36) PRIMARY KEY,
    tenant_id CHAR(36) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    passport_id CHAR(36) NULL REFERENCES battery_passports(id) ON DELETE SET NULL,
    actor_user_id CHAR(36) NULL REFERENCES users(id) ON DELETE SET NULL,
    actor_tier VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    metadata_json TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS compliance_leads (
    id CHAR(36) PRIMARY KEY,
    full_name VARCHAR(160) NOT NULL,
    company_name VARCHAR(200) NOT NULL,
    work_email VARCHAR(255) NOT NULL,
    battery_category VARCHAR(64) NOT NULL,
    annual_volume VARCHAR(64) NOT NULL,
    plan_interest VARCHAR(64) NOT NULL,
    notes TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'NEW',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
SQL;
        $this->pdo->exec($ddl);
    }

    public function ensureLeadsTable(): void
    {
        if ($this->dialect === 'sqlite') {
            $this->pdo->exec(
                "CREATE TABLE IF NOT EXISTS compliance_leads (
                    id CHAR(36) PRIMARY KEY,
                    full_name VARCHAR(160) NOT NULL,
                    company_name VARCHAR(200) NOT NULL,
                    work_email VARCHAR(255) NOT NULL,
                    battery_category VARCHAR(64) NOT NULL,
                    annual_volume VARCHAR(64) NOT NULL,
                    plan_interest VARCHAR(64) NOT NULL,
                    notes TEXT NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'NEW',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )"
            );
            return;
        }
        $this->pdo->exec(
            "CREATE TABLE IF NOT EXISTS compliance_leads (
                id               CHAR(36)     NOT NULL,
                full_name        VARCHAR(160) NOT NULL,
                company_name     VARCHAR(200) NOT NULL,
                work_email       VARCHAR(255) NOT NULL,
                battery_category VARCHAR(64)  NOT NULL,
                annual_volume    VARCHAR(64)  NOT NULL,
                plan_interest    VARCHAR(64)  NOT NULL,
                notes            TEXT         NULL,
                status           VARCHAR(32)  NOT NULL DEFAULT 'NEW',
                created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_leads_created (created_at),
                KEY idx_leads_email (work_email)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
    }

    /**
     * Idempotently adds Phase A/B SaaS columns (branding, quotas) and tenant_api_keys table
     * so live IONOS MySQL upgrades require zero manual SQL execution.
     */
    public function ensureSaaSSchema(): void
    {
        if ($this->saasSchemaEnsured) {
            return;
        }
        $this->saasSchemaEnsured = true;
        $tenantCols = [
            'plan_tier' => "VARCHAR(32) NOT NULL DEFAULT 'PILOT'",
            'passport_quota' => 'INTEGER NOT NULL DEFAULT 10',
            'brand_logo_url' => 'VARCHAR(512) NULL',
            'brand_accent_hex' => 'VARCHAR(16) NULL',
            'support_email' => 'VARCHAR(255) NULL',
            'website_url' => 'VARCHAR(512) NULL',
        ];
        foreach ($tenantCols as $col => $def) {
            try {
                $this->pdo->exec("ALTER TABLE tenants ADD COLUMN {$col} {$def}");
            } catch (PDOException) {
                // Column already exists — safe no-op
            }
        }

        if ($this->dialect === 'sqlite') {
            $this->pdo->exec(
                "CREATE TABLE IF NOT EXISTS tenant_api_keys (
                    id CHAR(36) PRIMARY KEY,
                    tenant_id CHAR(36) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
                    label VARCHAR(120) NOT NULL,
                    key_prefix VARCHAR(32) NOT NULL,
                    key_hash VARCHAR(64) NOT NULL UNIQUE,
                    scopes VARCHAR(255) NOT NULL DEFAULT 'bms:write,passports:write,passports:read',
                    last_used_at TEXT NULL,
                    revoked_at TEXT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )"
            );
            $this->pdo->exec(
                "CREATE TABLE IF NOT EXISTS access_requests (
                    id CHAR(36) PRIMARY KEY,
                    applicant_type VARCHAR(32) NOT NULL,
                    full_name VARCHAR(160) NOT NULL,
                    organization_name VARCHAR(200) NOT NULL,
                    email VARCHAR(255) NOT NULL UNIQUE,
                    password_hash VARCHAR(255) NOT NULL,
                    requested_role VARCHAR(32) NOT NULL,
                    country_code VARCHAR(8) NULL,
                    accreditation_ref VARCHAR(255) NULL,
                    notes TEXT NULL,
                    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
                    reviewed_by CHAR(36) NULL,
                    reviewed_at TEXT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )"
            );
            return;
        }

        $this->pdo->exec(
            "CREATE TABLE IF NOT EXISTS tenant_api_keys (
                id           CHAR(36)     NOT NULL,
                tenant_id    CHAR(36)     NOT NULL,
                label        VARCHAR(120) NOT NULL,
                key_prefix   VARCHAR(32)  NOT NULL,
                key_hash     VARCHAR(64)  NOT NULL,
                scopes       VARCHAR(255) NOT NULL DEFAULT 'bms:write,passports:write,passports:read',
                last_used_at TIMESTAMP    NULL,
                revoked_at   TIMESTAMP    NULL,
                created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_api_keys_hash (key_hash),
                KEY idx_api_keys_tenant (tenant_id),
                CONSTRAINT fk_api_keys_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
        $this->pdo->exec(
            "CREATE TABLE IF NOT EXISTS access_requests (
                id                CHAR(36)     NOT NULL,
                applicant_type    VARCHAR(32)  NOT NULL,
                full_name         VARCHAR(160) NOT NULL,
                organization_name VARCHAR(200) NOT NULL,
                email             VARCHAR(255) NOT NULL,
                password_hash     VARCHAR(255) NOT NULL,
                requested_role    VARCHAR(32)  NOT NULL,
                country_code      VARCHAR(8)   NULL,
                accreditation_ref VARCHAR(255) NULL,
                notes             TEXT         NULL,
                status            VARCHAR(32)  NOT NULL DEFAULT 'PENDING',
                reviewed_by       CHAR(36)     NULL,
                reviewed_at       TIMESTAMP    NULL,
                created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_access_req_email (email),
                KEY idx_access_req_status (status, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
        );
    }
}
