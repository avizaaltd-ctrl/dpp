-- =============================================================================
-- Avizaa DPP — EU Battery Passport Catalog Seed (Points 1–71 + Voluntary 72)
-- Compatible with MySQL 8.0+, MariaDB 10.6+, PostgreSQL 15+, and SQLite 3
-- Baseline: Regulation (EU) 2023/1542 — Guidance Document v5 (Dec 2026)
-- =============================================================================

INSERT INTO data_point_catalog (
    point_number, code, label, section, annex_reference, access_tier, value_type,
    ev_rule, lmt_rule, industrial_rule, requires_bms, dormant_feb_2027, is_repetition, requires_doc_hash
) VALUES
-- Points 1–45: Annex XIII Point 1 (PUBLIC)
(1,  'unique_identifier', 'Unique identifier', 'IDENTIFICATION', 'BR Art 77(3)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(2,  'passport_operator_identity', 'Identity of operator registering or responsible for the battery passport', 'IDENTIFICATION', 'BR Art 77(3)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(3,  'manufacturer_name', 'Manufacturer name, registered trade name or trademark', 'IDENTIFICATION', 'BR Annex VI A(1)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(4,  'manufacturer_postal_address', 'Manufacturer single contact postal address', 'IDENTIFICATION', 'BR Annex VI A(1)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(5,  'manufacturer_web_email', 'Manufacturer web and email address (if available)', 'IDENTIFICATION', 'BR Annex VI A(1)', 'PUBLIC', 'JSON', 'OPTIONAL', 'OPTIONAL', 'OPTIONAL', 0, 0, 0, 0),
(6,  'battery_category', 'Battery category', 'IDENTIFICATION', 'BR Annex VI A(2)', 'PUBLIC', 'ENUM', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(7,  'model_batch_serial', 'Model identification and batch or serial number', 'IDENTIFICATION', 'BR Annex VI A(2)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(8,  'place_of_manufacture', 'Place of manufacture (locality, region, country/jurisdiction)', 'IDENTIFICATION', 'BR Annex VI A(3)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(9,  'date_of_manufacture', 'Date of manufacturing (month and year)', 'IDENTIFICATION', 'BR Annex VI A(4)', 'PUBLIC', 'DATE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(10, 'battery_weight', 'Battery weight', 'IDENTIFICATION', 'BR Annex VI A(5)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(11, 'battery_capacity', 'Battery capacity', 'IDENTIFICATION', 'BR Annex VI A(6)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(12, 'battery_chemistry', 'Battery chemistry', 'COMPOSITION_PUBLIC', 'BR Annex VI A(7)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(13, 'hazardous_substances', 'Hazardous substances present (other than Hg, Cd, Pb)', 'COMPOSITION_PUBLIC', 'BR Annex VI A(8)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(14, 'usable_extinguishing_agent', 'Usable extinguishing agent', 'COMPOSITION_PUBLIC', 'BR Annex VI A(9)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(15, 'critical_raw_materials', 'Critical raw materials present (> 0.1% w/w)', 'COMPOSITION_PUBLIC', 'BR Annex VI A(10)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(16, 'material_composition_summary', 'Material composition summary (repetition of points 12, 13, 15)', 'COMPOSITION_PUBLIC', 'BR Annex XIII 1(b)', 'PUBLIC', 'JSON', 'NOT_REQUIRED', 'NOT_REQUIRED', 'NOT_REQUIRED', 0, 0, 1, 0),
(17, 'carbon_footprint_declaration', 'Carbon footprint declaration', 'SUSTAINABILITY', 'BR Annex XIII 1(c)', 'PUBLIC', 'JSON', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(18, 'carbon_footprint_label', 'Carbon footprint performance class label', 'SUSTAINABILITY', 'BR Annex XIII 1(c)', 'PUBLIC', 'TEXT', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(19, 'responsible_sourcing_due_diligence', 'Responsible sourcing information (Art 52(3) due diligence report)', 'SUSTAINABILITY', 'BR Annex XIII 1(d)', 'PUBLIC', 'URL_WITH_HASH', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(20, 'recycled_share_cobalt', 'Percentage share of recycled cobalt in active materials', 'SUSTAINABILITY', 'BR Annex XIII 1(e)', 'PUBLIC', 'UNIT_VALUE', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(21, 'recycled_share_lithium', 'Percentage share of recycled lithium in active materials', 'SUSTAINABILITY', 'BR Annex XIII 1(e)', 'PUBLIC', 'UNIT_VALUE', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(22, 'recycled_share_nickel', 'Percentage share of recycled nickel in active materials', 'SUSTAINABILITY', 'BR Annex XIII 1(e)', 'PUBLIC', 'UNIT_VALUE', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(23, 'recycled_share_lead', 'Percentage share of recycled lead in battery', 'SUSTAINABILITY', 'BR Annex XIII 1(e)', 'PUBLIC', 'UNIT_VALUE', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),
(24, 'renewable_content_share', 'Share of renewable content', 'SUSTAINABILITY', 'BR Annex XIII 1(f)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(25, 'rated_capacity_ah_repeat', 'Rated capacity in Ah (repetition of point 11)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(g)', 'PUBLIC', 'UNIT_VALUE', 'NOT_REQUIRED', 'NOT_REQUIRED', 'NOT_REQUIRED', 0, 0, 1, 0),
(26, 'minimal_voltage', 'Minimal voltage (with temperature range when relevant)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(h)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(27, 'nominal_voltage', 'Nominal voltage (with temperature range when relevant)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(h)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(28, 'maximum_voltage', 'Maximum voltage (with temperature range when relevant)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(h)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(29, 'original_power_capability', 'Original power capability (W)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(i)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(30, 'power_limits', 'Power limits (with temperature range when relevant)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(i)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(31, 'expected_lifetime_cycles', 'Expected battery lifetime expressed in cycles', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(j)', 'PUBLIC', 'NUMBER', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(32, 'expected_lifetime_reference_test', 'Reference test used for expected battery lifetime in cycles', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(j)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(33, 'capacity_threshold_exhaustion', 'Capacity threshold for exhaustion', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(k)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'NOT_REQUIRED', 'NOT_REQUIRED', 0, 0, 0, 0),
(34, 'idle_temperature_range', 'Temperature range battery can withstand when not in use (reference test)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(l)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(35, 'commercial_warranty_period', 'Commercial warranty period for calendar life (if envisaged)', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(m)', 'PUBLIC', 'TEXT', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(36, 'initial_round_trip_efficiency', 'Initial round trip energy efficiency', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(n)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(37, 'round_trip_efficiency_50pct', 'Round trip energy efficiency at 50% of cycle-life', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(n)', 'PUBLIC', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(38, 'internal_cell_pack_resistance', 'Internal battery cell resistance and internal battery pack resistance', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(o)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(39, 'charge_c_rate', 'Charge C-rate of relevant cycle-life test', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(p)', 'PUBLIC', 'NUMBER', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(40, 'discharge_c_rate', 'Discharge C-rate of relevant cycle-life test', 'PERFORMANCE_PUBLIC', 'BR Annex XIII 1(p)', 'PUBLIC', 'NUMBER', 'OPTIONAL', 'OPTIONAL', 'OPTIONAL', 0, 0, 0, 0),
(41, 'marking_article_13_4', 'Separate collection symbol & marking requirements (Art 13(4))', 'COMPLIANCE_PUBLIC', 'BR Annex XIII 1(q)', 'PUBLIC', 'TEXT', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(42, 'marking_article_13_5', 'Cadmium (Cd) or Lead (Pb) symbol if applicable (Art 13(5))', 'COMPLIANCE_PUBLIC', 'BR Annex XIII 1(q)', 'PUBLIC', 'TEXT', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(43, 'eu_declaration_of_conformity', 'EU declaration of conformity (Art 18) web link + integrity hash', 'COMPLIANCE_PUBLIC', 'BR Annex XIII 1(r)', 'PUBLIC', 'URL_WITH_HASH', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 1),
(44, 'waste_battery_management_info', 'Prevention and management of waste batteries info (Art 74(1)(a)-(f))', 'COMPLIANCE_PUBLIC', 'BR Annex XIII 1(s)', 'PUBLIC', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(45, 'printable_instructions_for_use', 'Printable and downloadable instructions for use (pending Omnibus)', 'COMPLIANCE_PUBLIC', 'BR Annex XIII 1(t)', 'PUBLIC', 'URL_WITH_HASH', 'DORMANT', 'DORMANT', 'DORMANT', 0, 1, 0, 0),

-- Points 46–49: Annex XIII Point 2 (LEGITIMATE_INTEREST + AUTHORITIES)
(46, 'detailed_composition', 'Detailed composition (cathode, anode, and electrolyte materials)', 'REPAIR_DISMANTLING', 'BR Annex XIII 2(a)', 'LEGITIMATE_INTEREST', 'JSON', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(47, 'spare_parts_sources', 'Part numbers for components and spare parts supplier contact link + hash', 'REPAIR_DISMANTLING', 'BR Annex XIII 2(b)', 'LEGITIMATE_INTEREST', 'URL_WITH_HASH', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 1),
(48, 'dismantling_information', 'Dismantling info (exploded diagrams, sequences, fasteners, tools, cell layout) + hash', 'REPAIR_DISMANTLING', 'BR Annex XIII 2(c)', 'LEGITIMATE_INTEREST', 'URL_WITH_HASH', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 1),
(49, 'safety_measures', 'Detailed safety measures for dismantling, handling & fire mitigation + hash', 'REPAIR_DISMANTLING', 'BR Annex XIII 2(d)', 'LEGITIMATE_INTEREST', 'URL_WITH_HASH', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 1),

-- Point 50: Annex XIII Point 3 (AUTHORITIES ONLY)
(50, 'compliance_test_reports', 'Results of test reports proving compliance with Regulation (EU) 2023/1542 + hash', 'AUTHORITIES_ONLY', 'BR Annex XIII 3', 'AUTHORITIES', 'URL_WITH_HASH', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 1),

-- Points 51–71: Annex XIII Point 4 (LEGITIMATE_INTEREST — Individual Battery Dynamic & SoH)
(51, 'individual_rated_capacity', 'Individual battery rated capacity (Ah)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(52, 'capacity_fade_pct', 'Capacity fade (%)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(53, 'individual_power_w', 'Individual battery power (W)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(54, 'power_fade_pct', 'Power fade (%)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(55, 'individual_internal_resistance', 'Internal resistance (Ohm)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(56, 'internal_resistance_increase_pct', 'Internal resistance increase (%)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(57, 'individual_round_trip_efficiency', 'Energy round trip efficiency (%) where applicable', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(58, 'round_trip_efficiency_fade_pct', 'Energy round trip efficiency fade (%) where applicable', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(59, 'individual_expected_lifetime_cycles', 'Expected lifetime under reference conditions (cycles)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'NUMBER', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(60, 'individual_expected_lifetime_years', 'Expected lifetime under reference conditions (years)', 'DYNAMIC_PERFORMANCE', 'BR Annex XIII 4(a)', 'LEGITIMATE_INTEREST', 'NUMBER', 'MANDATORY', 'MANDATORY', 'CONDITIONAL', 0, 0, 0, 0),
(61, 'soh_state_of_certified_energy', 'State of Health (Art 14): State of Certified Energy (SOCE)', 'STATE_OF_HEALTH', 'BR Annex XIII 4(b)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'MANDATORY', 'NOT_REQUIRED', 'NOT_REQUIRED', 0, 0, 0, 0),
(62, 'soh_remaining_capacity', 'State of Health (Art 14): Remaining capacity', 'STATE_OF_HEALTH', 'BR Annex XIII 4(b)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'MANDATORY', 'CONDITIONAL', 1, 0, 0, 0),
(63, 'soh_remaining_power_capability', 'State of Health (Art 14): Remaining power capability', 'STATE_OF_HEALTH', 'BR Annex XIII 4(b)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'MANDATORY', 'CONDITIONAL', 1, 0, 0, 0),
(64, 'soh_remaining_round_trip_efficiency', 'State of Health (Art 14): Remaining round trip efficiency', 'STATE_OF_HEALTH', 'BR Annex XIII 4(b)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'MANDATORY', 'CONDITIONAL', 1, 0, 0, 0),
(65, 'soh_self_discharge_evolution', 'State of Health (Art 14): Evolution of self-discharging rates', 'STATE_OF_HEALTH', 'BR Annex XIII 4(b)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'MANDATORY', 'CONDITIONAL', 1, 0, 0, 0),
(66, 'soh_ohmic_resistance', 'State of Health (Art 14): Ohmic resistance', 'STATE_OF_HEALTH', 'BR Annex XIII 4(b)', 'LEGITIMATE_INTEREST', 'UNIT_VALUE', 'CONDITIONAL', 'MANDATORY', 'CONDITIONAL', 1, 0, 0, 0),
(67, 'battery_status', 'Status of the battery (original, repurposed, reused, remanufactured, waste)', 'LIFECYCLE_TELEMETRY', 'BR Annex XIII 4(c)', 'LEGITIMATE_INTEREST', 'ENUM', 'MANDATORY', 'MANDATORY', 'MANDATORY', 0, 0, 0, 0),
(68, 'charge_discharge_cycles', 'Number of charging and discharging cycles', 'LIFECYCLE_TELEMETRY', 'BR Annex XIII 4(d)', 'LEGITIMATE_INTEREST', 'NUMBER', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(69, 'negative_events', 'Negative events such as accidents or thermal excursions', 'LIFECYCLE_TELEMETRY', 'BR Annex XIII 4(d)', 'LEGITIMATE_INTEREST', 'JSON', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(70, 'operating_environmental_conditions', 'Periodically recorded operating environmental conditions (temperature)', 'LIFECYCLE_TELEMETRY', 'BR Annex XIII 4(d)', 'LEGITIMATE_INTEREST', 'JSON', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),
(71, 'state_of_charge_history', 'Periodically recorded state of charge information', 'LIFECYCLE_TELEMETRY', 'BR Annex XIII 4(d)', 'LEGITIMATE_INTEREST', 'JSON', 'CONDITIONAL', 'CONDITIONAL', 'CONDITIONAL', 0, 0, 0, 0),

-- Point 72: Voluntary Data (Extensible)
(72, 'voluntary_data', 'Voluntary manufacturer or economic operator data', 'VOLUNTARY', 'Guidance v5 Pt 72', 'PUBLIC', 'JSON', 'OPTIONAL', 'OPTIONAL', 'OPTIONAL', 0, 0, 0, 0);
