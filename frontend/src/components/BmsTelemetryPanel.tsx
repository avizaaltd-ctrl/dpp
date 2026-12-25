import { useEffect, useState, type FormEvent } from 'react';
import {
  downloadPreliminaryGapReport,
  ingestBmsTelemetry,
  type BmsTelemetryPayload,
  type BmsTelemetryResponse,
  type TenantPassportSummary,
} from '../api/passportClient';
import { ComplianceGapDashboard } from './ComplianceGapDashboard';

interface BmsTelemetryPanelProps {
  passports: TenantPassportSummary[];
  token: string;
  onNavigate: (path: string) => void;
  onTelemetryIngested: (response: BmsTelemetryResponse) => void;
}

export function BmsTelemetryPanel({
  passports,
  token,
  onNavigate,
  onTelemetryIngested,
}: BmsTelemetryPanelProps) {
  const [targetPassportId, setTargetPassportId] = useState(passports[0]?.id ?? '');
  const [remainingCapacityAh, setRemainingCapacityAh] = useState('19.2');
  const [remainingPowerW, setRemainingPowerW] = useState('705');
  const [remainingEfficiencyPct, setRemainingEfficiencyPct] = useState('93.5');
  const [selfDischargeRate, setSelfDischargeRate] = useState('1.7');
  const [ohmicResistanceOhm, setOhmicResistanceOhm] = useState('0.051');
  const [socePct, setSocePct] = useState('');
  const [batteryStatus, setBatteryStatus] =
    useState<NonNullable<BmsTelemetryPayload['batteryStatus']>>('original');
  const [cycles, setCycles] = useState('68');
  const [avgTempC, setAvgTempC] = useState('21.4');
  const [minTempC, setMinTempC] = useState('3.2');
  const [maxTempC, setMaxTempC] = useState('37.9');
  const [currentSocPct, setCurrentSocPct] = useState('82');
  const [deepDischargeEvents, setDeepDischargeEvents] = useState('0');
  const [eventNote, setEventNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BmsTelemetryResponse | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  useEffect(() => {
    if (!targetPassportId && passports.length > 0) {
      setTargetPassportId(passports[0].id);
    }
  }, [passports, targetPassportId]);

  const targetPassport = passports.find((p) => p.id === targetPassportId) ?? null;

  function loadRealisticSnapshot() {
    if (!targetPassport) return;
    if (targetPassport.batteryCategory === 'EV') {
      setSocePct('97.4');
      setRemainingCapacityAh('204.5');
      setRemainingPowerW('181500');
      setRemainingEfficiencyPct('94.8');
      setSelfDischargeRate('1.2');
      setOhmicResistanceOhm('0.029');
      setCycles('118');
      setCurrentSocPct('76');
    } else if (targetPassport.batteryCategory === 'INDUSTRIAL_GT_2KWH') {
      setSocePct('');
      setRemainingCapacityAh('294.2');
      setRemainingPowerW('7580');
      setRemainingEfficiencyPct('94.7');
      setSelfDischargeRate('1.3');
      setOhmicResistanceOhm('0.013');
      setCycles('215');
      setCurrentSocPct('64');
    } else {
      setSocePct('');
      setRemainingCapacityAh('19.15');
      setRemainingPowerW('702');
      setRemainingEfficiencyPct('93.4');
      setSelfDischargeRate('1.8');
      setOhmicResistanceOhm('0.052');
      setCycles('84');
      setCurrentSocPct('81');
    }
    setAvgTempC('22.1');
    setMinTempC('4.0');
    setMaxTempC('38.5');
    setDeepDischargeEvents('0');
    setBatteryStatus('original');
  }

  function buildPayload(): BmsTelemetryPayload {
    const num = (v: string) => (v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : undefined);

    const payload: BmsTelemetryPayload = {
      passportId: targetPassportId || undefined,
      socePct: num(socePct),
      remainingCapacityAh: num(remainingCapacityAh),
      remainingPowerW: num(remainingPowerW),
      remainingRoundTripEfficiencyPct: num(remainingEfficiencyPct),
      selfDischargeRatePctPerMonth: num(selfDischargeRate),
      ohmicResistanceOhm: num(ohmicResistanceOhm),
      batteryStatus,
      chargeDischargeCycles: num(cycles),
      operatingEnvironment:
        num(avgTempC) !== undefined && num(minTempC) !== undefined && num(maxTempC) !== undefined
          ? {
              avgTempC: Number(avgTempC),
              minRecordedC: Number(minTempC),
              maxRecordedC: Number(maxTempC),
            }
          : undefined,
      stateOfCharge:
        num(currentSocPct) !== undefined
          ? {
              currentSocPct: Number(currentSocPct),
              deepDischargeEvents: Number(deepDischargeEvents) || 0,
            }
          : undefined,
    };

    if (eventNote.trim()) {
      payload.negativeEvents = [
        {
          timestamp: new Date().toISOString(),
          type: 'THERMAL_OR_OPERATIONAL_ALERT',
          severity: 'WARNING',
          note: eventNote.trim(),
        },
      ];
    }

    return payload;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!targetPassportId) {
      setError('Select a battery passport to receive BMS telemetry.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setResult(null);

    try {
      const response = await ingestBmsTelemetry(buildPayload(), token);
      setResult(response);
      onTelemetryIngested(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ingest BMS telemetry.');
    } finally {
      setSubmitting(false);
    }
  }

  const webhookSamplePayload = targetPassport
    ? {
        gtin: targetPassport.gtin,
        batchLot: targetPassport.batchLot,
        serialNumber: targetPassport.serialNumber,
        remainingCapacityAh: Number(remainingCapacityAh) || 19.2,
        remainingPowerW: Number(remainingPowerW) || 705,
        remainingRoundTripEfficiencyPct: Number(remainingEfficiencyPct) || 93.5,
        selfDischargeRatePctPerMonth: Number(selfDischargeRate) || 1.7,
        ohmicResistanceOhm: Number(ohmicResistanceOhm) || 0.051,
        chargeDischargeCycles: Number(cycles) || 68,
        operatingEnvironment: {
          avgTempC: Number(avgTempC) || 21.4,
          minRecordedC: Number(minTempC) || 3.2,
          maxRecordedC: Number(maxTempC) || 37.9,
        },
        stateOfCharge: {
          currentSocPct: Number(currentSocPct) || 82,
          deepDischargeEvents: Number(deepDischargeEvents) || 0,
        },
      }
    : null;

  const curlSnippet = webhookSamplePayload
    ? `curl -X POST "${window.location.origin}/api/v1/bms/telemetry" \\\n  -H "Authorization: Bearer <TENANT_JWT>" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(webhookSamplePayload)}'`
    : '';

  async function handleCopyCurl() {
    if (!curlSnippet) return;
    try {
      await navigator.clipboard.writeText(curlSnippet);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 1800);
    } catch {
      setCopiedCurl(false);
    }
  }

  return (
    <div className="portal-stack">
      <section className="portal-card">
        <div className="directory-section-header" style={{ marginTop: 0 }}>
          <div>
            <h2>Live BMS Telemetry Ingestion (Points 61–71)</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Push real-time Battery Management System State of Health (<code>62–66</code>) and usage telemetry (
              <code>68–71</code>) to <code>POST /api/v1/bms/telemetry</code>. Automatically stamped{' '}
              <code>BMS_SYNC</code> under <code>LEGITIMATE_INTEREST</code> (never exposed publicly).
            </p>
          </div>
          <button
            id="btn-simulate-bms"
            type="button"
            className="btn btn-secondary"
            onClick={loadRealisticSnapshot}
            disabled={!targetPassport}
          >
            Load Realistic BMS Snapshot
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        {passports.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>
            Create a passport first to push BMS telemetry updates.
          </p>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-field" style={{ marginBottom: 16 }}>
              <label htmlFor="bms-target-passport">Target Battery Passport (Tenant-Scoped)</label>
              <select
                id="bms-target-passport"
                className="form-input"
                value={targetPassportId}
                onChange={(e) => setTargetPassportId(e.target.value)}
              >
                {passports.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.modelName} · {p.batteryCategory} · /01/{p.gtin}/10/{p.batchLot}/21/{p.serialNumber}
                  </option>
                ))}
              </select>
            </div>

            <h3 className="section-heading" style={{ fontSize: '0.92rem', marginBottom: 10 }}>
              State of Health Parameters (Article 14 · Points 61–66)
            </h3>
            <div className="portal-form-grid">
              <div className="form-field">
                <label htmlFor="bms-rem-cap">Point 62: Remaining Capacity (Ah)</label>
                <input
                  id="bms-rem-cap"
                  type="number"
                  step="0.01"
                  className="form-input"
                  value={remainingCapacityAh}
                  onChange={(e) => setRemainingCapacityAh(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-rem-power">Point 63: Remaining Power (W)</label>
                <input
                  id="bms-rem-power"
                  type="number"
                  step="1"
                  className="form-input"
                  value={remainingPowerW}
                  onChange={(e) => setRemainingPowerW(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-rem-eff">Point 64: Remaining Efficiency (%)</label>
                <input
                  id="bms-rem-eff"
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={remainingEfficiencyPct}
                  onChange={(e) => setRemainingEfficiencyPct(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-self-dis">Point 65: Self-Discharge (%/month)</label>
                <input
                  id="bms-self-dis"
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={selfDischargeRate}
                  onChange={(e) => setSelfDischargeRate(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-ohmic">Point 66: Ohmic Resistance (Ohm)</label>
                <input
                  id="bms-ohmic"
                  type="number"
                  step="0.001"
                  className="form-input"
                  value={ohmicResistanceOhm}
                  onChange={(e) => setOhmicResistanceOhm(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-soce">Point 61: EV SOCE (%) — EV Only</label>
                <input
                  id="bms-soce"
                  type="number"
                  step="0.1"
                  placeholder="Optional (EV only)"
                  className="form-input"
                  value={socePct}
                  onChange={(e) => setSocePct(e.target.value)}
                />
              </div>
            </div>

            <h3 className="section-heading" style={{ fontSize: '0.92rem', margin: '14px 0 10px' }}>
              Lifecycle Status &amp; Operating Telemetry (Points 67–71)
            </h3>
            <div className="portal-form-grid">
              <div className="form-field">
                <label htmlFor="bms-status">Point 67: Battery Status</label>
                <select
                  id="bms-status"
                  className="form-input"
                  value={batteryStatus}
                  onChange={(e) =>
                    setBatteryStatus(e.target.value as NonNullable<BmsTelemetryPayload['batteryStatus']>)
                  }
                >
                  <option value="original">Original</option>
                  <option value="repurposed">Repurposed</option>
                  <option value="reused">Reused</option>
                  <option value="remanufactured">Remanufactured</option>
                  <option value="waste">Waste</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="bms-cycles">Point 68: Charge/Discharge Cycles</label>
                <input
                  id="bms-cycles"
                  type="number"
                  step="1"
                  className="form-input"
                  value={cycles}
                  onChange={(e) => setCycles(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-soc">Point 71: Current State of Charge (%)</label>
                <input
                  id="bms-soc"
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  className="form-input"
                  value={currentSocPct}
                  onChange={(e) => setCurrentSocPct(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-temp-avg">Point 70: Avg Operating Temp (°C)</label>
                <input
                  id="bms-temp-avg"
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={avgTempC}
                  onChange={(e) => setAvgTempC(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-temp-min">Point 70: Min Recorded Temp (°C)</label>
                <input
                  id="bms-temp-min"
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={minTempC}
                  onChange={(e) => setMinTempC(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bms-temp-max">Point 70: Max Recorded Temp (°C)</label>
                <input
                  id="bms-temp-max"
                  type="number"
                  step="0.1"
                  className="form-input"
                  value={maxTempC}
                  onChange={(e) => setMaxTempC(e.target.value)}
                />
              </div>
              <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="bms-event-note">Point 69: Negative Event / Thermal Alert (Optional)</label>
                <input
                  id="bms-event-note"
                  type="text"
                  className="form-input"
                  placeholder="Leave blank for normal operation, or record an excursion/impact note…"
                  value={eventNote}
                  onChange={(e) => setEventNote(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                id="btn-push-bms-telemetry"
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                {submitting ? 'Ingesting BMS Snapshot…' : 'Push BMS Telemetry Snapshot →'}
              </button>
              {targetPassport && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    onNavigate(
                      `/01/${targetPassport.gtin}/10/${targetPassport.batchLot}/21/${targetPassport.serialNumber}`,
                    )
                  }
                >
                  Open Passport SoH Gauges ↗
                </button>
              )}
            </div>
          </form>
        )}
      </section>

      {result && (
        <>
          <section className="portal-card" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
            <h3 className="section-heading" style={{ marginBottom: 6 }}>
              BMS Telemetry Ingested Successfully
            </h3>
            <p style={{ margin: '0 0 10px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Updated <strong>{result.updatedPoints.length}</strong> data points ({result.updatedPoints.map((p) => `#${p}`).join(', ')}) at{' '}
              <code>{result.recordedAt}</code> · Access Tier Enforced:{' '}
              <span className="badge badge--li">{result.accessTierEnforced}</span>
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate(result.gs1Path)}
            >
              View Live BMS SoH Gauges on Passport →
            </button>
          </section>

          <ComplianceGapDashboard
            report={result.gapReport}
            title="Updated Feb 2027 Readiness (Post-BMS Sync)"
            onExport={(format) =>
              downloadPreliminaryGapReport(
                `EU Battery Readiness Audit — Post-BMS Sync`,
                result.gapReport,
                format,
                token,
              )
            }
          />
        </>
      )}

      {curlSnippet && (
        <section className="portal-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <h3 className="section-heading" style={{ fontSize: '0.94rem' }}>
              IoT / BMS Hardware Webhook Example (cURL)
            </h3>
            <button type="button" className="btn btn-secondary" onClick={() => void handleCopyCurl()}>
              {copiedCurl ? 'Copied!' : 'Copy cURL'}
            </button>
          </div>
          <pre className="code-block">{curlSnippet}</pre>
        </section>
      )}
    </div>
  );
}
