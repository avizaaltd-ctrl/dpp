-- =============================================================================
-- Avizaa DPP — Multi-Tenant EU Digital Battery Passport Schema
-- Dialect: MySQL 8.0+ / MariaDB 10.6+
-- Regulatory Baseline: Regulation (EU) 2023/1542 — Guidance v5 (Dec 2026)
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS tenants (
    id              CHAR(36)     NOT NULL,
    slug            VARCHAR(100) NOT NULL,
    name            VARCHAR(255) NOT NULL,
    eori_number     VARCHAR(64)  NULL,
    contact_email   VARCHAR(255) NOT NULL,
    status          VARCHAR(32)  NOT NULL DEFAULT 'ACTIVE',
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_tenants_slug (slug),
    CONSTRAINT chk_tenants_status CHECK (status IN ('ACTIVE', 'SUSPENDED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
    id                CHAR(36)     NOT NULL,
    tenant_id         CHAR(36)     NULL,
    email             VARCHAR(255) NOT NULL,
    password_hash     VARCHAR(255) NOT NULL,
    role              VARCHAR(32)  NOT NULL,
    access_tier       VARCHAR(32)  NOT NULL,
    organization_name VARCHAR(255) NOT NULL,
    is_verified       SMALLINT     NOT NULL DEFAULT 1,
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_tenant (tenant_id),
    CONSTRAINT fk_users_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
    CONSTRAINT chk_users_role CHECK (role IN ('TENANT_ADMIN', 'TENANT_EDITOR', 'LEGITIMATE_INTEREST', 'AUTHORITIES')),
    CONSTRAINT chk_users_tier CHECK (access_tier IN ('PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES')),
    CONSTRAINT chk_users_verified CHECK (is_verified IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS data_point_catalog (
    point_number       INT          NOT NULL,
    code               VARCHAR(80)  NOT NULL,
    label              VARCHAR(255) NOT NULL,
    section            VARCHAR(64)  NOT NULL,
    annex_reference    VARCHAR(64)  NOT NULL,
    access_tier        VARCHAR(32)  NOT NULL,
    value_type         VARCHAR(32)  NOT NULL,
    ev_rule            VARCHAR(32)  NOT NULL,
    lmt_rule           VARCHAR(32)  NOT NULL,
    industrial_rule    VARCHAR(32)  NOT NULL,
    requires_bms       SMALLINT     NOT NULL DEFAULT 0,
    dormant_feb_2027   SMALLINT     NOT NULL DEFAULT 0,
    is_repetition      SMALLINT     NOT NULL DEFAULT 0,
    requires_doc_hash  SMALLINT     NOT NULL DEFAULT 0,
    PRIMARY KEY (point_number),
    UNIQUE KEY uq_catalog_code (code),
    KEY idx_catalog_tier (access_tier),
    CONSTRAINT chk_catalog_point CHECK (point_number BETWEEN 1 AND 72),
    CONSTRAINT chk_catalog_tier CHECK (access_tier IN ('PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES')),
    CONSTRAINT chk_catalog_valtype CHECK (value_type IN ('TEXT', 'NUMBER', 'UNIT_VALUE', 'JSON', 'URL_WITH_HASH', 'ENUM', 'DATE')),
    CONSTRAINT chk_catalog_ev_rule CHECK (ev_rule IN ('MANDATORY', 'CONDITIONAL', 'OPTIONAL', 'NOT_REQUIRED', 'DORMANT')),
    CONSTRAINT chk_catalog_lmt_rule CHECK (lmt_rule IN ('MANDATORY', 'CONDITIONAL', 'OPTIONAL', 'NOT_REQUIRED', 'DORMANT')),
    CONSTRAINT chk_catalog_ind_rule CHECK (industrial_rule IN ('MANDATORY', 'CONDITIONAL', 'OPTIONAL', 'NOT_REQUIRED', 'DORMANT')),
    CONSTRAINT chk_catalog_flags CHECK (
        requires_bms IN (0, 1) AND
        dormant_feb_2027 IN (0, 1) AND
        is_repetition IN (0, 1) AND
        requires_doc_hash IN (0, 1)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS battery_models (
    id                 CHAR(36)      NOT NULL,
    tenant_id          CHAR(36)      NOT NULL,
    gtin               VARCHAR(14)   NOT NULL,
    model_code         VARCHAR(120)  NOT NULL,
    model_name         VARCHAR(255)  NOT NULL,
    battery_category   VARCHAR(32)   NOT NULL,
    capacity_kwh       DECIMAL(10,3) NOT NULL,
    is_rechargeable    SMALLINT      NOT NULL DEFAULT 1,
    is_stationary_bess SMALLINT      NOT NULL DEFAULT 0,
    has_bms            SMALLINT      NOT NULL DEFAULT 1,
    created_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_models_tenant_gtin (tenant_id, gtin),
    KEY idx_models_tenant_cat (tenant_id, battery_category),
    CONSTRAINT fk_models_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
    CONSTRAINT chk_models_category CHECK (battery_category IN ('EV', 'LMT', 'INDUSTRIAL_GT_2KWH')),
    CONSTRAINT chk_models_capacity CHECK (
        capacity_kwh > 0 AND
        (battery_category <> 'INDUSTRIAL_GT_2KWH' OR capacity_kwh > 2.000)
    ),
    CONSTRAINT chk_models_flags CHECK (
        is_rechargeable IN (0, 1) AND
        is_stationary_bess IN (0, 1) AND
        has_bms IN (0, 1)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS battery_passports (
    id                CHAR(36)     NOT NULL,
    tenant_id         CHAR(36)     NOT NULL,
    model_id          CHAR(36)     NOT NULL,
    unique_identifier VARCHAR(180) NOT NULL,
    gtin              VARCHAR(14)  NOT NULL,
    batch_lot         VARCHAR(64)  NOT NULL,
    serial_number     VARCHAR(64)  NOT NULL,
    battery_status    VARCHAR(32)  NOT NULL DEFAULT 'original',
    is_published      SMALLINT     NOT NULL DEFAULT 0,
    published_at      TIMESTAMP    NULL,
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_passports_uid (unique_identifier),
    UNIQUE KEY uq_passports_gs1 (gtin, batch_lot, serial_number),
    KEY idx_passports_tenant (tenant_id, created_at),
    KEY idx_passports_model (tenant_id, model_id),
    CONSTRAINT fk_passports_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
    CONSTRAINT fk_passports_model FOREIGN KEY (model_id) REFERENCES battery_models (id) ON DELETE RESTRICT,
    CONSTRAINT chk_passports_status CHECK (battery_status IN ('original', 'repurposed', 'reused', 'remanufactured', 'waste')),
    CONSTRAINT chk_passports_pub CHECK (is_published IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS passport_field_values (
    id               CHAR(36)      NOT NULL,
    tenant_id        CHAR(36)      NOT NULL,
    passport_id      CHAR(36)      NOT NULL,
    point_number     INT           NOT NULL,
    field_key        VARCHAR(100)  NOT NULL DEFAULT 'default',
    access_tier      VARCHAR(32)   NOT NULL,
    value_json       JSON          NOT NULL,
    unit             VARCHAR(32)   NULL,
    document_url     VARCHAR(1024) NULL,
    integrity_sha256 VARCHAR(64)   NULL,
    source           VARCHAR(32)   NOT NULL DEFAULT 'MANUAL',
    updated_by       CHAR(36)      NULL,
    updated_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_field_passport_point_key (passport_id, point_number, field_key),
    KEY idx_values_tenant_passport (tenant_id, passport_id),
    KEY idx_values_passport_tier (passport_id, access_tier),
    CONSTRAINT fk_values_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
    CONSTRAINT fk_values_passport FOREIGN KEY (passport_id) REFERENCES battery_passports (id) ON DELETE CASCADE,
    CONSTRAINT fk_values_catalog FOREIGN KEY (point_number) REFERENCES data_point_catalog (point_number) ON DELETE RESTRICT,
    CONSTRAINT fk_values_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_values_tier CHECK (access_tier IN ('PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES')),
    CONSTRAINT chk_values_source CHECK (source IN ('MANUAL', 'LLM_EXTRACTED', 'BMS_SYNC'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS extraction_jobs (
    id                     CHAR(36)     NOT NULL,
    tenant_id              CHAR(36)     NOT NULL,
    passport_id            CHAR(36)     NULL,
    original_filename      VARCHAR(255) NOT NULL,
    llm_model              VARCHAR(120) NOT NULL,
    status                 VARCHAR(32)  NOT NULL,
    extracted_payload_json JSON         NULL,
    gap_report_json        JSON         NULL,
    error_message          TEXT         NULL,
    created_by             CHAR(36)     NULL,
    created_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_jobs_tenant (tenant_id, created_at),
    KEY idx_jobs_passport (tenant_id, passport_id),
    CONSTRAINT fk_jobs_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
    CONSTRAINT fk_jobs_passport FOREIGN KEY (passport_id) REFERENCES battery_passports (id) ON DELETE SET NULL,
    CONSTRAINT fk_jobs_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_jobs_status CHECK (status IN ('COMPLETED', 'FAILED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
    id            CHAR(36)    NOT NULL,
    tenant_id     CHAR(36)    NOT NULL,
    passport_id   CHAR(36)    NULL,
    actor_user_id CHAR(36)    NULL,
    actor_tier    VARCHAR(32) NOT NULL,
    action        VARCHAR(64) NOT NULL,
    metadata_json JSON        NULL,
    created_at    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_audit_tenant_time (tenant_id, created_at),
    KEY idx_audit_passport (passport_id, created_at),
    CONSTRAINT fk_audit_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE,
    CONSTRAINT fk_audit_passport FOREIGN KEY (passport_id) REFERENCES battery_passports (id) ON DELETE SET NULL,
    CONSTRAINT fk_audit_user FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT chk_audit_tier CHECK (actor_tier IN ('PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS compliance_leads (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tenant_api_keys (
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
    CONSTRAINT fk_api_keys_tenant FOREIGN KEY (tenant_id) REFERENCES tenants (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS access_requests (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
