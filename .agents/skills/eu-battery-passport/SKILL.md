---
name: eu-battery-passport
description: EU Digital Battery Passport compliance rules (Guidance v5, Dec 2026), 3-tier access control, GS1 Digital Link routing, and Avizaa DPP IONOS architecture constraints.
---

# EU Battery Passport Compliance Skill (Avizaa DPP)

## Regulatory Scope (18 February 2027 Deadline)
- Applies to EV batteries, LMT batteries (e-bikes, e-scooters), and industrial batteries > 2 kWh placed on the EU market.
- Exempt from passport duty (covered by separate QR rules): portable batteries and conventional SLI batteries.
- Based on European Commission Guidance Document Version 5 (23 December 2026):
  - 71 regulated data points + Data point 72 (voluntary data).
  - Data points 62–66 (State of Health) are mandatory for batteries with a BMS.
  - Keep carbon footprint label (18), responsible sourcing (19), and recycled share (20–23) fields dormant/optional for Feb 2027.

## Access Tiers (Strict RBAC — Article 77(2))
Every data field must carry one access flag:
1. PUBLIC — accessible via GS1 Digital Link scan without login.
2. LEGITIMATE_INTEREST — repairers, recyclers, second-life operators (login required).
3. AUTHORITIES — market surveillance authorities and notified bodies (login required).

## URL & Tag Format (GS1 Digital Link)
- Resolve public passports at: `/01/{gtin}/10/{batch}/21/{serial}`
- Support mobile-first HTML rendering and QR code export.

## Technical Constraints (IONOS Shared Server)
- Never install or run local ML/LLM models. Call an external LLM API via environment variables (`LLM_API_KEY`, `LLM_MODEL`).
- Enforce strict multi-tenant isolation (`tenant_id` scoping on every query).
- Never expose `LEGITIMATE_INTEREST` or `AUTHORITIES` fields in unauthenticated responses.
