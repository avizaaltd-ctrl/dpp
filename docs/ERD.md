# Entity Relationship Diagram & Data Model (ERD) — Avizaa DPP

**Compatibility**: MySQL 8.0+ / MariaDB 10.6+ and PostgreSQL 15+  
**DDL Scripts**: [`backend/db/schema.mysql.sql`](../backend/db/schema.mysql.sql), [`backend/db/schema.postgres.sql`](../backend/db/schema.postgres.sql), [`backend/db/seed_catalog.sql`](../backend/db/seed_catalog.sql)

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    tenants ||--o{ users : "has members"
    tenants ||--o{ battery_models : "owns models"
    tenants ||--o{ battery_passports : "issues passports"
    tenants ||--o{ passport_field_values : "scopes values"
    tenants ||--o{ extraction_jobs : "runs extractions"
    tenants ||--o{ audit_logs : "records events"

    battery_models ||--o{ battery_passports : "instantiates"
    battery_passports ||--o{ passport_field_values : "contains 1..72 fields"
    data_point_catalog ||--o{ passport_field_values : "defines rules & tier"
    battery_passports ||--o{ extraction_jobs : "populated by"
    users ||--o{ audit_logs : "performs"

    tenants {
        CHAR36 id PK
        VARCHAR100 slug UK
        VARCHAR255 name
        VARCHAR64 eori_number
        VARCHAR255 contact_email
        VARCHAR32 status
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    users {
        CHAR36 id PK
        CHAR36 tenant_id FK
        VARCHAR255 email UK
        VARCHAR255 password_hash
        VARCHAR32 role
        VARCHAR32 access_tier
        VARCHAR255 organization_name
        SMALLINT is_verified
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    data_point_catalog {
        INT point_number PK
        VARCHAR80 code UK
        VARCHAR255 label
        VARCHAR64 section
        VARCHAR64 annex_reference
        VARCHAR32 access_tier
        VARCHAR32 value_type
        VARCHAR32 ev_rule
        VARCHAR32 lmt_rule
        VARCHAR32 industrial_rule
        SMALLINT requires_bms
        SMALLINT dormant_feb_2027
        SMALLINT is_repetition
    }

    battery_models {
        CHAR36 id PK
        CHAR36 tenant_id FK
        VARCHAR14 gtin
        VARCHAR120 model_code
        VARCHAR255 model_name
        VARCHAR32 battery_category
        DECIMAL capacity_kwh
        SMALLINT is_rechargeable
        SMALLINT is_stationary_bess
        SMALLINT has_bms
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    battery_passports {
        CHAR36 id PK
        CHAR36 tenant_id FK
        CHAR36 model_id FK
        VARCHAR180 unique_identifier UK
        VARCHAR14 gtin
        VARCHAR64 batch_lot
        VARCHAR64 serial_number
        VARCHAR32 battery_status
        SMALLINT is_published
        TIMESTAMP published_at
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    passport_field_values {
        CHAR36 id PK
        CHAR36 tenant_id FK
        CHAR36 passport_id FK
        INT point_number FK
        VARCHAR100 field_key
        VARCHAR32 access_tier
        JSON value_json
        VARCHAR32 unit
        VARCHAR1024 document_url
        VARCHAR64 integrity_sha256
        VARCHAR32 source
        CHAR36 updated_by FK
        TIMESTAMP updated_at
    }

    extraction_jobs {
        CHAR36 id PK
        CHAR36 tenant_id FK
        CHAR36 passport_id FK
        VARCHAR255 original_filename
        VARCHAR120 llm_model
        VARCHAR32 status
        JSON extracted_payload_json
        JSON gap_report_json
        TEXT error_message
        CHAR36 created_by FK
        TIMESTAMP created_at
    }

    audit_logs {
        CHAR36 id PK
        CHAR36 tenant_id FK
        CHAR36 passport_id FK
        CHAR36 actor_user_id FK
        VARCHAR32 actor_tier
        VARCHAR64 action
        JSON metadata_json
        TIMESTAMP created_at
    }
```

---

## 2. Architectural Design Decisions

### 2.1 Hybrid Relational + Catalog-Driven 72-Point Model
Instead of creating a brittle 90+ column flat table (which breaks whenever EU implementing acts evolve), Avizaa DPP separates:
- **Indexed Core Identity & Scope Columns** (`battery_models`, `battery_passports`): fast lookups by `(gtin, batch_lot, serial_number)` for GS1 Digital Link resolution, plus scope gating (`battery_category`, `capacity_kwh`, `has_bms`, `tenant_id`).
- **Authoritative Regulatory Catalog** (`data_point_catalog`): exact metadata for **Points 1–71 + Point 72 (Voluntary)**, including Annex XIII reference, default `access_tier`, per-category requirement status, `requires_bms` flag (Points 62–66), and `dormant_feb_2027` flag (Points 17–23, 45).
- **Tier-Tagged Field Values** (`passport_field_values`): each value row stores both `tenant_id` and denormalized `access_tier`. This enables **single-predicate RBAC filtering** directly in SQL (`WHERE passport_id = ? AND access_tier IN (...)`) without risky outer joins.

### 2.2 Multi-Tenant Isolation Rules
- Every tenant-owned record carries a non-null `tenant_id` foreign key pointing to `tenants(id)`.
- Composite indexes lead with `tenant_id` (`idx_passports_tenant`, `idx_values_tenant_passport`, `idx_models_tenant_gtin`) to keep tenant queries fast and isolated.
- Authenticated manufacturer roles (`TENANT_ADMIN`, `TENANT_EDITOR`) are strictly bound to their JWT's `tenant_id` on every read and write.
- External verified roles (`LEGITIMATE_INTEREST`, `AUTHORITIES`) may resolve *published* passports across tenants via GS1 Digital Link, with every restricted read recorded in `audit_logs`.

### 2.3 Cross-Engine Compatibility (MySQL 8 / MariaDB & PostgreSQL)
| Concern | Portable Choice Used | Rationale |
| :--- | :--- | :--- |
| Primary Keys | `CHAR(36)` UUIDv4 generated in application layer | Identical across MySQL, MariaDB, PostgreSQL, and SQLite (tests). |
| Enums | `VARCHAR(32)` + ANSI `CHECK (...)` constraints | Avoids MySQL `ENUM` alter locks and PostgreSQL custom `CREATE TYPE` migration friction. |
| Booleans | `SMALLINT` (`0` / `1`) with `CHECK (col IN (0, 1))` | 100% consistent across MySQL `TINYINT(1)`, PostgreSQL `SMALLINT`, and SQLite. |
| Structured Data | `JSON` column (`JSONB` optional in Postgres DDL) | Stores typed numbers, arrays, temperature ranges, and voluntary Point 72 objects cleanly. |
| Timestamps | `TIMESTAMP DEFAULT CURRENT_TIMESTAMP` (UTC) | Standard ISO-8601 UTC serialization across drivers. |

---

## 3. Data Point Access Tier Distribution (Guidance v5)

| Point Range | Annex XIII Section | Default `access_tier` | Feb 2027 Regulatory Behavior |
| :--- | :--- | :--- | :--- |
| **1–15** | Annex XIII 1(a) / Annex VI A | `PUBLIC` | Mandatory for EV, LMT, Industrial > 2 kWh (Point 5 optional). |
| **16** | Annex XIII 1(b) | `PUBLIC` | Marked `is_repetition = 1` (derived from Points 12, 13, 15). |
| **17–18** | Annex XIII 1(c) | `PUBLIC` | Carbon footprint declaration & label — `dormant_feb_2027 = 1`. |
| **19** | Annex XIII 1(d) | `PUBLIC` | Responsible sourcing (Art. 52(3) due diligence) — `dormant_feb_2027 = 1`. |
| **20–23** | Annex XIII 1(e) | `PUBLIC` | Recycled cobalt, lithium, nickel, lead shares — `dormant_feb_2027 = 1`. |
| **24** | Annex XIII 1(f) | `PUBLIC` | Renewable content share — Mandatory. |
| **25** | Annex XIII 1(g) | `PUBLIC` | Rated capacity — Marked `is_repetition = 1` (same as Point 11). |
| **26–44** | Annex XIII 1(h)–(s) | `PUBLIC` | Performance, voltages, resistance, markings, EU DoC + SHA-256 (43), Art. 74 waste info (44). |
| **45** | Annex XIII 1(t) | `PUBLIC` | Printable instructions for use — `dormant_feb_2027 = 1` (pending Omnibus). |
| **46–49** | Annex XIII 2(a)–(d) | `LEGITIMATE_INTEREST` | Detailed composition, spares link + hash (47), dismantling + hash (48), safety + hash (49). Readable by `LEGITIMATE_INTEREST` and `AUTHORITIES`. |
| **50** | Annex XIII 3 | `AUTHORITIES` | Compliance test report results + hash. Restricted strictly to `AUTHORITIES` (and owning tenant admin). |
| **51–60** | Annex XIII 4(a) | `LEGITIMATE_INTEREST` | Individual battery dynamic performance & lifetime values. |
| **61** | Annex XIII 4(b) | `LEGITIMATE_INTEREST` | EV State of Certified Energy (SOCE). |
| **62–66** | Annex XIII 4(b) | `LEGITIMATE_INTEREST` | BMS State of Health (`requires_bms = 1`): remaining capacity, power, efficiency, self-discharge, ohmic resistance. |
| **67** | Annex XIII 4(c) | `LEGITIMATE_INTEREST` | Battery status (`original`, `repurposed`, `reused`, `remanufactured`, `waste`). |
| **68–71** | Annex XIII 4(d) | `LEGITIMATE_INTEREST` | In-use telemetry: cycles, negative events, operating conditions, state of charge. |
| **72** | Voluntary | `PUBLIC` (configurable) | Extensible tenant-defined voluntary data attributes (`field_key` distinguishes multiple entries). |
