import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  createTenantPassport,
  deleteTenantPassport,
  downloadEuRegistryExport,
  downloadPassportGapReport,
  downloadPreliminaryGapReport,
  extractDatasheetWithLlm,
  fetchCatalog,
  fetchPassportGapReport,
  fetchTenantModels,
  fetchTenantPassports,
  fetchTenantSettings,
  updateTenantPassport,
  upsertPassportFields,
  type AccessTier,
  type AuthSession,
  type BatteryCategory,
  type BatteryModelSummary,
  type CatalogDataPoint,
  type ComplianceGapReport,
  type ExtractedFieldItem,
  type PdfExtractionResponse,
  type TenantPassportSummary,
  type TenantSettings,
  type UpsertFieldPayload,
} from '../api/passportClient';
import { BatchMintPanel } from '../components/BatchMintPanel';
import { BatterySchematic } from '../components/BatterySchematic';
import { BmsTelemetryPanel } from '../components/BmsTelemetryPanel';
import { ComplianceGapDashboard } from '../components/ComplianceGapDashboard';
import { PlatformAdminPanel } from '../components/PlatformAdminPanel';
import { WorkspaceSettingsPanel } from '../components/WorkspaceSettingsPanel';

interface ManufacturerPortalPageProps {
  session: AuthSession | null;
  onOpenLogin: () => void;
  onNavigate: (path: string) => void;
}

type PortalTab =
  | 'PASSPORTS'
  | 'EXTRACT'
  | 'PUBLISH'
  | 'BMS'
  | 'BATCH'
  | 'SETTINGS'
  | 'PLATFORM_ADMIN';

interface EditableDraftField {
  pointNumber: number;
  label: string;
  accessTier: AccessTier;
  valueText: string;
  unit: string;
  documentUrl: string;
  integritySha256: string;
  source: 'MANUAL' | 'LLM_EXTRACTED' | 'BMS_SYNC';
  confidence?: number;
}

const SAMPLE_DATASHEET_TEXT = `MANUFACTURER SPECIFICATION SHEET — AVIZAA MOBILITY GMBH
Registered Manufacturer: Avizaa Energy Systems GmbH
Postal Address: Industriestraße 42, 80939 Munich, Germany
Website & Email: https://avizaa.com | compliance@avizaa.com
Manufacturing Plant: Munich, Bavaria, Germany (Date: 2026-12)
Battery Category: LMT (Light Means of Transport E-Bike Battery Pack)
Model Code: AVZ-LMT-900 | Rated Capacity: 25 Ah (0.90 kWh) | Weight: 4.6 kg
Chemistry: Lithium-ion NMC 811
Hazardous Substances (other than Hg, Cd, Pb): Lithium hexafluorophosphate (LiPF6), Ethylene carbonate
Usable Extinguishing Agent: Water mist (copious cooling) or Class D dry powder
Critical Raw Materials (>0.1% w/w): Cobalt, Lithium, Natural Graphite, Nickel
Share of Renewable Content: 5.2%
Voltages: Minimum 28.0 V, Nominal 36.0 V, Maximum 42.0 V
Original Power Capability: 900 W | Power Limits: Max discharge 1100 W, Max charge 300 W (0–45°C)
Expected Lifetime: 1400 cycles (Reference test: EN 50604-1 at 25°C)
Idle Storage Temperature Range: -20°C to 55°C (IEC 62133-2)
Commercial Warranty: 36 months calendar life
Round Trip Energy Efficiency: Initial 94.6%, at 50% cycle-life 91.8%
Internal Resistance: Cell 13.5 mOhm, Pack 44.0 mOhm
Charge C-Rate: 0.5C | Discharge C-Rate: 1.0C
Markings: Crossed-out wheeled bin symbol (Art 13(4)) and CE marking applied.
Waste Management (Art 74): Do not dispose in household waste; return to authorized EU LMT take-back point.
Detailed Composition: Cathode NMC 811, Anode Graphite + 3% SiOx, Electrolyte 1.1M LiPF6 in EC/DMC.
BMS State of Health (initial factory calibration): Remaining capacity 25.0 Ah, remaining power 900 W, remaining efficiency 94.6%, self-discharge rate 1.5%/month, ohmic resistance 0.044 Ohm.`;

function isManufacturerRole(session: AuthSession | null): boolean {
  return Boolean(
    session &&
      session.user.tenantId &&
      (session.user.role === 'TENANT_ADMIN' ||
        session.user.role === 'TENANT_EDITOR' ||
        session.user.role === 'PLATFORM_ADMIN'),
  );
}

function tierBadgeClass(tier: AccessTier): string {
  if (tier === 'AUTHORITIES') return 'badge badge--auth';
  if (tier === 'LEGITIMATE_INTEREST') return 'badge badge--li';
  return 'badge badge--public';
}

function serializeValueForInput(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function parseInputValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  if (!Number.isNaN(Number(trimmed)) && !/^0\d+/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

export function ManufacturerPortalPage({
  session,
  onOpenLogin,
  onNavigate,
}: ManufacturerPortalPageProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('PASSPORTS');
  const [catalog, setCatalog] = useState<CatalogDataPoint[]>([]);
  const [passports, setPassports] = useState<TenantPassportSummary[]>([]);
  const [models, setModels] = useState<BatteryModelSummary[]>([]);
  const [tenantSettings, setTenantSettings] = useState<TenantSettings | null>(null);
  const [loadingPassports, setLoadingPassports] = useState(false);
  const [exportingRegistry, setExportingRegistry] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  // Tab 1: Selected Passport Gap Report state
  const [selectedPassportId, setSelectedPassportId] = useState<string | null>(null);
  const [activeGapReport, setActiveGapReport] = useState<ComplianceGapReport | null>(null);
  const [loadingGap, setLoadingGap] = useState(false);
  const [savingGapFixes, setSavingGapFixes] = useState(false);

  // Tab 2: PDF Extractor state
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [datasheetText, setDatasheetText] = useState('');
  const [extractCategory, setExtractCategory] = useState<BatteryCategory>('LMT');
  const [extractCapacityKwh, setExtractCapacityKwh] = useState('0.90');
  const [extractHasBms, setExtractHasBms] = useState(true);
  const [extractRechargeable, setExtractRechargeable] = useState(true);
  const [extractStationaryBess, setExtractStationaryBess] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractionResult, setExtractionResult] = useState<PdfExtractionResponse | null>(null);
  const [reviewedFields, setReviewedFields] = useState<EditableDraftField[]>([]);
  const [mergeTargetPassportId, setMergeTargetPassportId] = useState('');
  const [mergingExtracted, setMergingExtracted] = useState(false);

  // Tab 3: Create & Publish Passport state
  const [pubGtin, setPubGtin] = useState('04012345679014');
  const [pubBatch, setPubBatch] = useState('BATCH2027B');
  const [pubSerial, setPubSerial] = useState(() => `SN${Date.now().toString().slice(-6)}`);
  const [pubModelCode, setPubModelCode] = useState('AVZ-LMT-900');
  const [pubModelName, setPubModelName] = useState('Touring E-Bike Pack 900Wh');
  const [pubCategory, setPubCategory] = useState<BatteryCategory>('LMT');
  const [pubCapacityKwh, setPubCapacityKwh] = useState('0.90');
  const [pubHasBms, setPubHasBms] = useState(true);
  const [pubRechargeable, setPubRechargeable] = useState(true);
  const [pubStationaryBess, setPubStationaryBess] = useState(false);
  const [pubStatus, setPubStatus] = useState('original');
  const [pubIsPublished, setPubIsPublished] = useState(true);
  const [publishFields, setPublishFields] = useState<EditableDraftField[]>([]);
  const [addPointNumber, setAddPointNumber] = useState<number>(3);
  const [publishing, setPublishing] = useState(false);
  const [publishedResult, setPublishedResult] = useState<TenantPassportSummary | null>(null);

  const authorized = isManufacturerRole(session);
  const isPlatformAdmin = Boolean(session?.user.isPlatformAdmin);

  useEffect(() => {
    document.title = 'Brand & Manufacturer Workspace — Avizaa DPP';
    fetchCatalog().then(setCatalog).catch(() => undefined);
  }, []);

  async function refreshWorkspaceData(token: string) {
    const [list, modelList, settingsObj] = await Promise.all([
      fetchTenantPassports(token),
      fetchTenantModels(token).catch(() => []),
      fetchTenantSettings(token).catch(() => null),
    ]);
    setPassports(list);
    setModels(modelList);
    if (settingsObj) setTenantSettings(settingsObj);
    if (list.length > 0 && !selectedPassportId) {
      setSelectedPassportId(list[0].id);
      setMergeTargetPassportId(list[0].id);
    }
  }

  useEffect(() => {
    if (!authorized || !session) return;
    setLoadingPassports(true);
    setPortalError(null);

    refreshWorkspaceData(session.token)
      .catch((err) => setPortalError(err instanceof Error ? err.message : 'Unable to load workspace.'))
      .finally(() => setLoadingPassports(false));
  }, [authorized, session?.token]);

  useEffect(() => {
    if (!authorized || !session || !selectedPassportId) return;
    setLoadingGap(true);
    fetchPassportGapReport(selectedPassportId, session.token)
      .then((res) => setActiveGapReport(res.gapReport))
      .catch((err) => setPortalError(err instanceof Error ? err.message : 'Failed to load gap report.'))
      .finally(() => setLoadingGap(false));
  }, [authorized, session?.token, selectedPassportId]);

  if (!authorized || !session) {
    return (
      <main className="page-shell">
        <section className="hero-dark">
          <p className="hero-eyebrow">Avizaa DPP · Multi-Tenant SaaS Workspace</p>
          <h1 className="hero-title">Brand &amp; Importer Portal</h1>
          <p className="hero-subtitle" style={{ marginBottom: 20 }}>
            Import battery PDF datasheets with AI, run EU 2023/1542 readiness checks, mint factory QR batches,
            white-label your public passports, and export EU Central Registry payloads.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button id="btn-portal-signin" type="button" className="btn btn-hero" onClick={onOpenLogin}>
              Sign In to Workspace →
            </button>
            <button
              id="btn-portal-signup"
              type="button"
              className="btn btn-ghost-dark"
              onClick={() => onNavigate('/signup')}
            >
              Start Free Pilot Workspace →
            </button>
            <button type="button" className="btn btn-ghost-dark" onClick={() => onNavigate('/lookup')}>
              Lookup Public Passports
            </button>
          </div>
          {session && (
            <p style={{ marginTop: 14, fontSize: '0.82rem', color: 'hsl(42, 90%, 78%)' }}>
              Signed in as <strong>{session.user.role}</strong> ({session.user.email}). Sign in with a brand workspace
              account or create a free pilot workspace to issue passports.
            </p>
          )}
        </section>
      </main>
    );
  }

  const selectedPassport = passports.find((p) => p.id === selectedPassportId) ?? null;

  async function handleTogglePublish(passport: TenantPassportSummary) {
    if (!session) return;
    setPortalError(null);
    setPortalNotice(null);
    try {
      const nextState = !passport.isPublished;
      await updateTenantPassport(passport.id, { isPublished: nextState }, session.token);
      await refreshWorkspaceData(session.token);
      setPortalNotice(
        `${passport.modelName} (${passport.serialNumber}) is now ${nextState ? 'Published (live on GS1 Digital Link)' : 'Draft (hidden from public scans)'}.`,
      );
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Unable to update passport status.');
    }
  }

  async function handleDeletePassport(passport: TenantPassportSummary) {
    if (!session) return;
    if (
      !window.confirm(
        `Delete passport ${passport.modelName} (${passport.gtin} / ${passport.serialNumber})? This permanently removes the serialized record.`,
      )
    ) {
      return;
    }
    setPortalError(null);
    setPortalNotice(null);
    try {
      await deleteTenantPassport(passport.id, session.token);
      if (selectedPassportId === passport.id) {
        setSelectedPassportId(null);
        setActiveGapReport(null);
      }
      await refreshWorkspaceData(session.token);
      setPortalNotice(`Deleted passport ${passport.serialNumber}.`);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Unable to delete passport.');
    }
  }

  async function handleRegistryExport(format: 'csv' | 'jsonld') {
    if (!session) return;
    setExportingRegistry(true);
    setPortalError(null);
    try {
      const filename = await downloadEuRegistryExport(format, session.token);
      setPortalNotice(`Downloaded EU Central Registry export (${filename}).`);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Unable to export EU Registry dataset.');
    } finally {
      setExportingRegistry(false);
    }
  }

  async function handleSaveGapQuickFill(fields: UpsertFieldPayload[]) {
    if (!selectedPassportId || !session) return;
    setSavingGapFixes(true);
    setPortalError(null);
    setPortalNotice(null);
    try {
      await upsertPassportFields(selectedPassportId, fields, session.token);
      const updated = await fetchPassportGapReport(selectedPassportId, session.token);
      setActiveGapReport(updated.gapReport);
      setPortalNotice(`Saved ${fields.length} field(s) and recalculated Feb 2027 readiness.`);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Unable to save gap fixes.');
    } finally {
      setSavingGapFixes(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setPdfFile(file);
    if (file) {
      setDatasheetText('');
    }
  }

  async function handleRunExtraction(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    if (!pdfFile && !datasheetText.trim()) {
      setPortalError('Select a PDF datasheet or paste datasheet text (or click Load Sample Datasheet).');
      return;
    }

    setExtracting(true);
    setPortalError(null);
    setPortalNotice(null);
    setExtractionResult(null);

    try {
      const res = await extractDatasheetWithLlm(
        {
          file: pdfFile,
          datasheetText: pdfFile ? undefined : datasheetText,
          batteryCategory: extractCategory,
          capacityKwh: Number(extractCapacityKwh) || 1.0,
          hasBms: extractHasBms,
          isRechargeable: extractRechargeable,
          isStationaryBess: extractStationaryBess,
        },
        session.token,
      );

      setExtractionResult(res);
      setReviewedFields(
        res.extractedFields.map((item: ExtractedFieldItem) => ({
          pointNumber: item.pointNumber,
          label: item.label,
          accessTier: item.accessTier,
          valueText: serializeValueForInput(item.value),
          unit: item.unit ?? '',
          documentUrl: item.documentUrl ?? '',
          integritySha256: item.integritySha256 ?? '',
          source: 'LLM_EXTRACTED',
          confidence: item.confidence,
        })),
      );
      setPortalNotice(
        `Extracted ${res.extractedFields.length} EU Battery Passport data points using ${res.llmModel}. Review below before publishing.`,
      );
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'PDF extraction failed.');
    } finally {
      setExtracting(false);
    }
  }

  function handleCarryToPublish() {
    setPubCategory(extractCategory);
    setPubCapacityKwh(extractCapacityKwh);
    setPubHasBms(extractHasBms);
    setPubRechargeable(extractRechargeable);
    setPubStationaryBess(extractStationaryBess);
    setPublishFields(reviewedFields);
    setPublishedResult(null);
    setActiveTab('PUBLISH');
    setPortalNotice(`Loaded ${reviewedFields.length} reviewed AI-extracted fields into the Publish Passport form.`);
  }

  async function handleMergeIntoExistingPassport() {
    if (!session || !mergeTargetPassportId || reviewedFields.length === 0) return;
    setMergingExtracted(true);
    setPortalError(null);
    setPortalNotice(null);
    try {
      const payload: UpsertFieldPayload[] = reviewedFields.map((f) => ({
        pointNumber: f.pointNumber,
        value: parseInputValue(f.valueText),
        unit: f.unit.trim() || null,
        documentUrl: f.documentUrl.trim() || null,
        integritySha256: f.integritySha256.trim() || null,
        source: 'LLM_EXTRACTED',
      }));
      await upsertPassportFields(mergeTargetPassportId, payload, session.token);
      setSelectedPassportId(mergeTargetPassportId);
      const refreshedGap = await fetchPassportGapReport(mergeTargetPassportId, session.token);
      setActiveGapReport(refreshedGap.gapReport);
      setActiveTab('PASSPORTS');
      setPortalNotice(`Merged ${payload.length} extracted fields into passport and updated its Feb 2027 Gap Report.`);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Failed to merge fields.');
    } finally {
      setMergingExtracted(false);
    }
  }

  function handleAddCatalogField() {
    const def = catalog.find((c) => c.pointNumber === addPointNumber);
    if (!def) return;
    if (publishFields.some((f) => f.pointNumber === def.pointNumber && def.pointNumber !== 72)) {
      setPortalError(`Data point #${def.pointNumber} (${def.label}) is already in the draft list.`);
      return;
    }
    setPortalError(null);
    setPublishFields((prev) => [
      ...prev,
      {
        pointNumber: def.pointNumber,
        label: def.label,
        accessTier: def.accessTier,
        valueText: '',
        unit: '',
        documentUrl: '',
        integritySha256: '',
        source: 'MANUAL',
      },
    ]);
  }

  async function handlePublishPassport(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setPublishing(true);
    setPortalError(null);
    setPortalNotice(null);
    setPublishedResult(null);

    try {
      const fieldsPayload: UpsertFieldPayload[] = publishFields
        .filter((f) => f.valueText.trim() !== '' || f.documentUrl.trim() !== '')
        .map((f) => ({
          pointNumber: f.pointNumber,
          value: parseInputValue(f.valueText),
          unit: f.unit.trim() || null,
          documentUrl: f.documentUrl.trim() || null,
          integritySha256: f.integritySha256.trim() || null,
          source: f.source,
        }));

      const created = await createTenantPassport(
        {
          gtin: pubGtin.trim(),
          modelCode: pubModelCode.trim(),
          modelName: pubModelName.trim(),
          batteryCategory: pubCategory,
          capacityKwh: Number(pubCapacityKwh),
          isRechargeable: pubRechargeable,
          isStationaryBess: pubStationaryBess,
          hasBms: pubHasBms,
          batchLot: pubBatch.trim(),
          serialNumber: pubSerial.trim(),
          batteryStatus: pubStatus,
          isPublished: pubIsPublished,
          fields: fieldsPayload,
        },
        session.token,
      );

      setPublishedResult(created);
      await refreshWorkspaceData(session.token);
      setSelectedPassportId(created.id);
      setPubSerial(`SN${Date.now().toString().slice(-6)}`);
      setPortalNotice(`Published EU Battery Passport ${created.modelName} (${created.uniqueIdentifier}).`);
    } catch (err) {
      setPortalError(err instanceof Error ? err.message : 'Failed to publish passport.');
    } finally {
      setPublishing(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="hero-dark">
        <div className="hero-layout hero-layout--passport">
          <div>
            <p className="hero-eyebrow">
              {tenantSettings?.name || session.user.organizationName} · Brand Workspace
            </p>
            <h1 className="hero-title">Battery Passport Workspace</h1>
            <p className="hero-subtitle">
              Manage battery models &amp; serialized passports, import PDF datasheets with AI, mint factory QR batches,
              and export EU Central Registry payloads.
            </p>
          </div>
          <div className="hero-actions-col">
            <span className="tier-chip tier-chip--legitimate">
              {tenantSettings ? `${tenantSettings.planTier} Plan` : 'EU Mandate: 18 Feb 2027'}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-on-dark-muted)' }}>
              {passports.length}
              {tenantSettings ? ` / ${tenantSettings.passportQuota.toLocaleString()}` : ''} passport
              {passports.length === 1 ? '' : 's'} · {models.length} model{models.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="portal-tab-bar" role="tablist" aria-label="Workspace sections">
          <button
            id="tab-portal-passports"
            type="button"
            role="tab"
            aria-selected={activeTab === 'PASSPORTS'}
            className={`portal-tab ${activeTab === 'PASSPORTS' ? 'portal-tab--active' : ''}`}
            onClick={() => setActiveTab('PASSPORTS')}
          >
            Passports ({passports.length})
          </button>
          <button
            id="tab-portal-extract"
            type="button"
            role="tab"
            aria-selected={activeTab === 'EXTRACT'}
            className={`portal-tab ${activeTab === 'EXTRACT' ? 'portal-tab--active' : ''}`}
            onClick={() => setActiveTab('EXTRACT')}
          >
            AI PDF Import
          </button>
          <button
            id="tab-portal-publish"
            type="button"
            role="tab"
            aria-selected={activeTab === 'PUBLISH'}
            className={`portal-tab ${activeTab === 'PUBLISH' ? 'portal-tab--active' : ''}`}
            onClick={() => setActiveTab('PUBLISH')}
          >
            New Passport
          </button>
          <button
            id="tab-portal-bms"
            type="button"
            role="tab"
            aria-selected={activeTab === 'BMS'}
            className={`portal-tab ${activeTab === 'BMS' ? 'portal-tab--active' : ''}`}
            onClick={() => setActiveTab('BMS')}
          >
            Live BMS
          </button>
          <button
            id="tab-portal-batch"
            type="button"
            role="tab"
            aria-selected={activeTab === 'BATCH'}
            className={`portal-tab ${activeTab === 'BATCH' ? 'portal-tab--active' : ''}`}
            onClick={() => setActiveTab('BATCH')}
          >
            Batch Mint &amp; QR
          </button>
          <button
            id="tab-portal-settings"
            type="button"
            role="tab"
            aria-selected={activeTab === 'SETTINGS'}
            className={`portal-tab ${activeTab === 'SETTINGS' ? 'portal-tab--active' : ''}`}
            onClick={() => setActiveTab('SETTINGS')}
          >
            Settings &amp; API
          </button>
          {isPlatformAdmin && (
            <button
              id="tab-portal-platform-admin"
              type="button"
              role="tab"
              aria-selected={activeTab === 'PLATFORM_ADMIN'}
              className={`portal-tab ${activeTab === 'PLATFORM_ADMIN' ? 'portal-tab--active' : ''}`}
              onClick={() => setActiveTab('PLATFORM_ADMIN')}
            >
              Platform Admin
            </button>
          )}
        </div>
      </section>

      {portalError && <div className="alert-error">{portalError}</div>}
      {portalNotice && <div className="alert-success">{portalNotice}</div>}

      {/* TAB 1: TENANT MODELS, PASSPORTS & GAP REPORTS */}
      {activeTab === 'PASSPORTS' && (
        <div className="portal-stack">
          {models.length > 0 && (
            <section className="portal-card">
              <div className="directory-section-header" style={{ marginTop: 0 }}>
                <div>
                  <h2>Battery Models ({models.length})</h2>
                  <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Model-level master specs roll down into serialized factory units.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveTab('BATCH')}
                >
                  Mint Serial Batch →
                </button>
              </div>
              <div className="models-strip">
                {models.map((m) => (
                  <div key={m.id} className="model-summary-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                      <span className="badge badge--li">{m.batteryCategory === 'INDUSTRIAL_GT_2KWH' ? 'Industrial' : m.batteryCategory}</span>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {m.publishedCount}/{m.unitCount} live
                      </span>
                    </div>
                    <h3>{m.modelName}</h3>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      GTIN <code>{m.gtin}</code> · {m.capacityKwh} kWh
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="portal-card">
            <div className="directory-section-header" style={{ marginTop: 0 }}>
              <h2>Serialized Battery Passports ({passports.length})</h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  id="btn-export-registry-csv"
                  type="button"
                  className="btn btn-secondary"
                  disabled={exportingRegistry || passports.length === 0}
                  onClick={() => void handleRegistryExport('csv')}
                >
                  EU Registry CSV ↓
                </button>
                <button
                  id="btn-export-registry-jsonld"
                  type="button"
                  className="btn btn-secondary"
                  disabled={exportingRegistry || passports.length === 0}
                  onClick={() => void handleRegistryExport('jsonld')}
                >
                  EU JSON-LD ↓
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setActiveTab('PUBLISH')}
                >
                  + New Passport
                </button>
              </div>
            </div>

            {loadingPassports ? (
              <p style={{ color: 'var(--text-secondary)' }}>Loading passports…</p>
            ) : passports.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)' }}>
                No passports yet. Import a PDF datasheet or create your first battery passport to get started on your Free Pilot.
              </p>
            ) : (
              <div className="directory-grid">
                {passports.map((p) => {
                  const isSelected = p.id === selectedPassportId;
                  const gs1Path = `/01/${p.gtin}/10/${p.batchLot}/21/${p.serialNumber}`;
                  return (
                    <article
                      key={p.id}
                      className={`passport-card ${isSelected ? 'passport-card--selected' : ''}`}
                    >
                      <div className="passport-card-head">
                        <div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <span className="badge badge--li">
                              {p.batteryCategory === 'INDUSTRIAL_GT_2KWH'
                                ? 'Industrial'
                                : p.batteryCategory === 'LMT'
                                  ? 'E-Bike & LMT'
                                  : p.batteryCategory}
                            </span>
                            <span className={p.isPublished ? 'badge badge--public' : 'badge badge--auth'}>
                              {p.isPublished ? 'Published' : 'Draft'}
                            </span>
                          </div>
                          <h3>{p.modelName}</h3>
                        </div>
                        <BatterySchematic category={p.batteryCategory} tone="light" />
                      </div>

                      <div className="passport-card-specs">
                        <span>
                          <strong>{p.capacityKwh} kWh</strong>
                        </span>
                        <span>{p.hasBms ? 'Smart BMS' : 'Standard'}</span>
                        <span style={{ textTransform: 'capitalize' }}>{p.batteryStatus}</span>
                      </div>

                      <div className="passport-card-path">{gs1Path}</div>

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                        <button
                          type="button"
                          className={`btn ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setSelectedPassportId(p.id)}
                        >
                          {isSelected ? 'Viewing Audit' : 'Readiness Audit'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => onNavigate(gs1Path)}
                        >
                          View ↗
                        </button>
                        <a
                          href={`${gs1Path}/qr?format=svg`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary"
                        >
                          QR
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => void handleTogglePublish(p)}
                        >
                          {p.isPublished ? 'Unpublish' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => void handleDeletePassport(p)}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {selectedPassport && (
            <section>
              {loadingGap ? (
                <div className="portal-card">Calculating EU readiness score…</div>
              ) : (
                activeGapReport && (
                  <ComplianceGapDashboard
                    report={activeGapReport}
                    title={`Compliance Readiness — ${selectedPassport.modelName}`}
                    saving={savingGapFixes}
                    onSaveQuickFill={handleSaveGapQuickFill}
                    onExport={(format) =>
                      downloadPassportGapReport(
                        selectedPassport.id,
                        format,
                        session.token,
                        `avizaa-gap-report-${selectedPassport.modelCode}.${format}`,
                      )
                    }
                  />
                )
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 2: PDF DATASHEET EXTRACTOR (EXTERNAL LLM / GEMINI) */}
      {activeTab === 'EXTRACT' && (
        <div className="portal-stack">
          <section className="portal-card">
            <div className="directory-section-header" style={{ marginTop: 0 }}>
              <div>
                <h2>AI Datasheet Import</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  Upload a battery PDF datasheet or paste specifications to automatically map EU Battery Passport
                  fields and flag missing data.
                </p>
              </div>
              <button
                id="btn-load-sample-datasheet"
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setPdfFile(null);
                  setDatasheetText(SAMPLE_DATASHEET_TEXT);
                  setExtractCategory('LMT');
                  setExtractCapacityKwh('0.90');
                  setExtractHasBms(true);
                }}
              >
                Load Sample Datasheet
              </button>
            </div>

            <form onSubmit={handleRunExtraction} className="portal-form-grid">
              <div className="form-field">
                <label htmlFor="extract-category">Battery Category (EU Scope)</label>
                <select
                  id="extract-category"
                  className="form-input"
                  value={extractCategory}
                  onChange={(e) => setExtractCategory(e.target.value as BatteryCategory)}
                >
                  <option value="LMT">LMT (E-Bike / E-Scooter)</option>
                  <option value="EV">EV (Electric Vehicle)</option>
                  <option value="INDUSTRIAL_GT_2KWH">Industrial (&gt; 2 kWh)</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="extract-capacity">Capacity (kWh)</label>
                <input
                  id="extract-capacity"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="form-input"
                  value={extractCapacityKwh}
                  onChange={(e) => setExtractCapacityKwh(e.target.value)}
                  required
                />
              </div>

              <div className="portal-checkbox-row" style={{ gridColumn: '1 / -1' }}>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={extractHasBms}
                    onChange={(e) => setExtractHasBms(e.target.checked)}
                  />
                  <span>Has BMS (enforces State of Health Points 62–66)</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={extractRechargeable}
                    onChange={(e) => setExtractRechargeable(e.target.checked)}
                  />
                  <span>Rechargeable</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={extractStationaryBess}
                    onChange={(e) => setExtractStationaryBess(e.target.checked)}
                  />
                  <span>Stationary BESS</span>
                </label>
              </div>

              <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="extract-pdf-file">Upload Battery Datasheet PDF (Max 10 MB)</label>
                <div className="upload-dropzone">
                  <input
                    id="extract-pdf-file"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handleFileChange}
                  />
                  {pdfFile ? (
                    <div style={{ marginTop: 8, fontSize: '0.84rem', color: 'var(--accent-emerald)' }}>
                      Selected PDF: <strong>{pdfFile.name}</strong> ({Math.round(pdfFile.size / 1024)} KB)
                    </div>
                  ) : (
                    <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Choose a battery specification PDF, or paste datasheet text below.
                    </div>
                  )}
                </div>
              </div>

              <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="extract-raw-text">Or Paste Datasheet Text Directly (Optional if PDF Uploaded)</label>
                <textarea
                  id="extract-raw-text"
                  className="form-input"
                  rows={6}
                  placeholder="Paste technical specification text here, or click 'Load Sample Datasheet' above…"
                  value={datasheetText}
                  onChange={(e) => {
                    setDatasheetText(e.target.value);
                    if (e.target.value.trim()) setPdfFile(null);
                  }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  id="btn-run-llm-extract"
                  type="submit"
                  className="btn btn-primary"
                  disabled={extracting}
                >
                  {extracting ? 'Extracting 72-Point Schema with External LLM…' : 'Extract 72-Point Fields with AI →'}
                </button>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Calls <code>POST /api/v1/extract/pdf</code> (returns <code>503</code> if <code>LLM_API_KEY</code> is unset).
                </span>
              </div>
            </form>
          </section>

          {extractionResult && (
            <>
              <section className="portal-card">
                <div className="directory-section-header" style={{ marginTop: 0 }}>
                  <div>
                    <h2>Review Extracted Data Points ({reviewedFields.length})</h2>
                    <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      Model: <code>{extractionResult.llmModel}</code> · Job ID: <code>{extractionResult.jobId.slice(0, 8)}</code>
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      id="btn-carry-to-publish"
                      type="button"
                      className="btn btn-primary"
                      onClick={handleCarryToPublish}
                    >
                      Send to Publish New Passport →
                    </button>
                  </div>
                </div>

                {passports.length > 0 && (
                  <div className="merge-bar">
                    <label htmlFor="merge-target-passport" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                      Or merge directly into existing passport:
                    </label>
                    <select
                      id="merge-target-passport"
                      className="form-input"
                      style={{ flex: 1, minWidth: 220 }}
                      value={mergeTargetPassportId}
                      onChange={(e) => setMergeTargetPassportId(e.target.value)}
                    >
                      {passports.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.modelName} ({p.gtin} / {p.serialNumber})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={mergingExtracted || reviewedFields.length === 0}
                      onClick={() => void handleMergeIntoExistingPassport()}
                    >
                      {mergingExtracted ? 'Merging…' : 'Merge & Recalculate Gap'}
                    </button>
                  </div>
                )}

                <div className="review-table">
                  {reviewedFields.map((field, index) => (
                    <div key={`${field.pointNumber}-${index}`} className="review-row">
                      <div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className="field-point-tag">Point {field.pointNumber}</span>
                          <span className={tierBadgeClass(field.accessTier)}>
                            {field.accessTier.replace('_', ' ')}
                          </span>
                          {field.confidence !== undefined && (
                            <span className="confidence-pill">
                              {Math.round(field.confidence * 100)}% conf.
                            </span>
                          )}
                        </div>
                        <div className="field-label" style={{ marginTop: 3 }}>
                          {field.label}
                        </div>
                      </div>

                      <div className="review-row-inputs">
                        <input
                          type="text"
                          className="form-input"
                          style={{ flex: 2 }}
                          value={field.valueText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setReviewedFields((prev) =>
                              prev.map((f, i) => (i === index ? { ...f, valueText: val } : f)),
                            );
                          }}
                        />
                        <input
                          type="text"
                          className="form-input"
                          style={{ width: 84 }}
                          placeholder="Unit"
                          value={field.unit}
                          onChange={(e) => {
                            const unit = e.target.value;
                            setReviewedFields((prev) =>
                              prev.map((f, i) => (i === index ? { ...f, unit } : f)),
                            );
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px' }}
                          onClick={() => setReviewedFields((prev) => prev.filter((_, i) => i !== index))}
                          aria-label={`Remove point ${field.pointNumber}`}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {extractionResult.unmappedNotes.length > 0 && (
                  <div className="demo-hint" style={{ marginTop: 14 }}>
                    <strong>LLM Unmapped Notes:</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                      {extractionResult.unmappedNotes.map((note, i) => (
                        <li key={i}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              <ComplianceGapDashboard
                report={extractionResult.gapReport}
                title="Preliminary Feb 2027 Readiness (From Extracted Datasheet)"
                onExport={(format) =>
                  downloadPreliminaryGapReport(
                    `EU Battery Readiness Audit — Preliminary (${extractCategory})`,
                    extractionResult.gapReport,
                    format,
                    session.token,
                  )
                }
              />
            </>
          )}
        </div>
      )}

      {/* TAB 3: CREATE & PUBLISH NEW PASSPORT */}
      {activeTab === 'PUBLISH' && (
        <div className="portal-stack">
          {publishedResult && (
            <section className="portal-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
              <h2 style={{ margin: '0 0 6px' }}>Passport Published Successfully</h2>
              <p style={{ margin: '0 0 12px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                <strong>{publishedResult.modelName}</strong> is now live at{' '}
                <code>
                  /01/{publishedResult.gtin}/10/{publishedResult.batchLot}/21/{publishedResult.serialNumber}
                </code>
                .
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    onNavigate(
                      `/01/${publishedResult.gtin}/10/${publishedResult.batchLot}/21/${publishedResult.serialNumber}`,
                    )
                  }
                >
                  Open Live Public Passport →
                </button>
                <a
                  href={`/01/${publishedResult.gtin}/10/${publishedResult.batchLot}/21/${publishedResult.serialNumber}/qr?format=svg`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                >
                  Download QR SVG
                </a>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveTab('PASSPORTS')}
                >
                  Inspect Feb 2027 Gap Report
                </button>
              </div>
            </section>
          )}

          <form onSubmit={handlePublishPassport} className="portal-card">
            <h2 style={{ margin: '0 0 6px' }}>Create &amp; Publish EU Battery Passport</h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              In-scope categories: <strong>EV</strong>, <strong>LMT</strong>, and <strong>Industrial &gt; 2 kWh</strong>.
              Portable and conventional SLI batteries are exempt under Regulation (EU) 2023/1542.
            </p>

            <div className="gs1-bar" style={{ marginBottom: 16 }}>
              <span className="gs1-uri">
                Canonical GS1 Digital Link: /01/{pubGtin || '{gtin}'}/10/{pubBatch || '{batch}'}/21/
                {pubSerial || '{serial}'}
              </span>
              <span className="badge badge--public">Auto-validated</span>
            </div>

            <div className="portal-form-grid">
              <div className="form-field">
                <label htmlFor="pub-gtin">GTIN (AI 01 — 8/12/13/14 digits)</label>
                <input
                  id="pub-gtin"
                  className="form-input"
                  value={pubGtin}
                  onChange={(e) => setPubGtin(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="pub-batch">Batch / Lot (AI 10)</label>
                <input
                  id="pub-batch"
                  className="form-input"
                  value={pubBatch}
                  onChange={(e) => setPubBatch(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="pub-serial">Serial Number (AI 21)</label>
                <input
                  id="pub-serial"
                  className="form-input"
                  value={pubSerial}
                  onChange={(e) => setPubSerial(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="pub-model-code">Model Code</label>
                <input
                  id="pub-model-code"
                  className="form-input"
                  value={pubModelCode}
                  onChange={(e) => setPubModelCode(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="pub-model-name">Battery Model Name</label>
                <input
                  id="pub-model-name"
                  className="form-input"
                  value={pubModelName}
                  onChange={(e) => setPubModelName(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="pub-category">Battery Category</label>
                <select
                  id="pub-category"
                  className="form-input"
                  value={pubCategory}
                  onChange={(e) => setPubCategory(e.target.value as BatteryCategory)}
                >
                  <option value="LMT">LMT (E-Bike / E-Scooter)</option>
                  <option value="EV">EV (Electric Vehicle)</option>
                  <option value="INDUSTRIAL_GT_2KWH">Industrial (&gt; 2 kWh)</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="pub-capacity">Energy Capacity (kWh)</label>
                <input
                  id="pub-capacity"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="form-input"
                  value={pubCapacityKwh}
                  onChange={(e) => setPubCapacityKwh(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="pub-status">Battery Status (Point 67)</label>
                <select
                  id="pub-status"
                  className="form-input"
                  value={pubStatus}
                  onChange={(e) => setPubStatus(e.target.value)}
                >
                  <option value="original">Original</option>
                  <option value="repurposed">Repurposed</option>
                  <option value="reused">Reused</option>
                  <option value="remanufactured">Remanufactured</option>
                  <option value="waste">Waste</option>
                </select>
              </div>

              <div className="portal-checkbox-row" style={{ gridColumn: '1 / -1' }}>
                <label className="check-label">
                  <input type="checkbox" checked={pubHasBms} onChange={(e) => setPubHasBms(e.target.checked)} />
                  <span>BMS Equipped (Points 62–66)</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={pubRechargeable}
                    onChange={(e) => setPubRechargeable(e.target.checked)}
                  />
                  <span>Rechargeable</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={pubStationaryBess}
                    onChange={(e) => setPubStationaryBess(e.target.checked)}
                  />
                  <span>Stationary BESS</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={pubIsPublished}
                    onChange={(e) => setPubIsPublished(e.target.checked)}
                  />
                  <span>Publish Immediately on GS1 Digital Link</span>
                </label>
              </div>
            </div>

            <div className="catalog-picker-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3 className="section-heading" style={{ fontSize: '0.96rem' }}>
                  72-Point Annex XIII Data Fields ({publishFields.length} staged)
                </h3>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    aria-label="Select EU Battery Passport data point to add"
                    className="form-input"
                    style={{ maxWidth: 320 }}
                    value={addPointNumber}
                    onChange={(e) => setAddPointNumber(Number(e.target.value))}
                  >
                    {catalog.map((pt) => (
                      <option key={pt.pointNumber} value={pt.pointNumber}>
                        #{pt.pointNumber} [{pt.accessTier}] {pt.label}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-secondary" onClick={handleAddCatalogField}>
                    + Add Point
                  </button>
                </div>
              </div>

              {publishFields.length === 0 ? (
                <p style={{ margin: '10px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  No custom fields staged yet. Add fields above or import them from the{' '}
                  <strong>PDF Datasheet Extractor</strong> tab. (Points 1, 6, 7, and 67 are populated automatically.)
                </p>
              ) : (
                <div className="review-table" style={{ marginTop: 12 }}>
                  {publishFields.map((field, index) => (
                    <div key={`${field.pointNumber}-${index}`} className="review-row">
                      <div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className="field-point-tag">Point {field.pointNumber}</span>
                          <span className={tierBadgeClass(field.accessTier)}>
                            {field.accessTier.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="field-label" style={{ marginTop: 3 }}>
                          {field.label}
                        </div>
                      </div>

                      <div className="review-row-inputs">
                        <input
                          type="text"
                          className="form-input"
                          style={{ flex: 2 }}
                          placeholder="Field value or JSON"
                          value={field.valueText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPublishFields((prev) =>
                              prev.map((f, i) => (i === index ? { ...f, valueText: val } : f)),
                            );
                          }}
                        />
                        <input
                          type="text"
                          className="form-input"
                          style={{ width: 84 }}
                          placeholder="Unit"
                          value={field.unit}
                          onChange={(e) => {
                            const unit = e.target.value;
                            setPublishFields((prev) =>
                              prev.map((f, i) => (i === index ? { ...f, unit } : f)),
                            );
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px' }}
                          onClick={() => setPublishFields((prev) => prev.filter((_, i) => i !== index))}
                          aria-label={`Remove point ${field.pointNumber}`}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ marginTop: 18, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                id="btn-submit-publish-passport"
                type="submit"
                className="btn btn-primary"
                disabled={publishing}
              >
                {publishing ? 'Publishing Passport…' : 'Create & Publish Battery Passport →'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: LIVE BMS TELEMETRY INGESTION */}
      {activeTab === 'BMS' && (
        <BmsTelemetryPanel
          passports={passports}
          token={session.token}
          onNavigate={onNavigate}
          onTelemetryIngested={(response) => {
            if (response.passportId === selectedPassportId) {
              setActiveGapReport(response.gapReport);
            }
            fetchTenantPassports(session.token).then(setPassports).catch(() => undefined);
          }}
        />
      )}

      {/* TAB 5: BULK FACTORY BATCH MINTING & PRINT-READY QR ZIP */}
      {activeTab === 'BATCH' && (
        <BatchMintPanel
          passports={passports}
          token={session.token}
          onNavigate={onNavigate}
          onBatchMinted={() => {
            void refreshWorkspaceData(session.token);
          }}
        />
      )}

      {/* TAB 6: CUSTOMER WORKSPACE SETTINGS, WHITE-LABEL BRANDING, API KEYS & TEAM */}
      {activeTab === 'SETTINGS' && (
        <WorkspaceSettingsPanel
          token={session.token}
          userRole={session.user.role}
          settings={tenantSettings}
          onSettingsUpdated={(next) => setTenantSettings(next)}
          onNavigate={onNavigate}
        />
      )}

      {/* TAB 7: PLATFORM OPERATOR CONSOLE (STRICTLY AVIZAA PLATFORM ADMINS ONLY) */}
      {activeTab === 'PLATFORM_ADMIN' && isPlatformAdmin && (
        <PlatformAdminPanel token={session.token} onNavigate={onNavigate} />
      )}
    </main>
  );
}
