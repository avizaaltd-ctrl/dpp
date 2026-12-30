import { useEffect, useState } from 'react';
import {
  deleteComplianceLead,
  fetchComplianceLeads,
  fetchPlatformTenants,
  updateComplianceLeadStatus,
  updatePlatformTenant,
  type ComplianceLeadRecord,
  type PlatformTenantSummary,
} from '../api/passportClient';

interface PlatformAdminPanelProps {
  token: string;
  onNavigate: (path: string) => void;
}

const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'ARCHIVED'] as const;
const PLAN_QUOTAS: Record<string, number> = {
  PILOT: 10,
  STARTER: 250,
  PRO: 2500,
  ENTERPRISE: 100000,
};

export function PlatformAdminPanel({ token, onNavigate }: PlatformAdminPanelProps) {
  const [tenants, setTenants] = useState<PlatformTenantSummary[]>([]);
  const [leads, setLeads] = useState<ComplianceLeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshAll() {
    setLoading(true);
    setError(null);
    try {
      const [tenantList, leadList] = await Promise.all([
        fetchPlatformTenants(token),
        fetchComplianceLeads(token),
      ]);
      setTenants(tenantList);
      setLeads(leadList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform admin console.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [token]);

  async function handlePlanChange(tenantId: string, nextPlan: string) {
    setError(null);
    setNotice(null);
    try {
      const nextQuota = PLAN_QUOTAS[nextPlan] ?? 10;
      await updatePlatformTenant(tenantId, { planTier: nextPlan, passportQuota: nextQuota }, token);
      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenantId ? { ...t, planTier: nextPlan, passportQuota: nextQuota } : t,
        ),
      );
      setNotice(`Updated workspace plan to ${nextPlan} (${nextQuota.toLocaleString()} passport quota).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update customer plan.');
    }
  }

  async function handleLeadStatusChange(leadId: string, status: string) {
    setError(null);
    setNotice(null);
    try {
      await updateComplianceLeadStatus(leadId, status, token);
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
      setNotice(`Updated lead status to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update lead status.');
    }
  }

  async function handleDeleteLead(leadId: string, companyName: string) {
    if (!window.confirm(`Permanently delete lead from "${companyName}"?`)) return;
    setError(null);
    setNotice(null);
    try {
      await deleteComplianceLead(leadId, token);
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
      setNotice(`Deleted lead for ${companyName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete lead.');
    }
  }

  function exportLeadsCsv() {
    const escape = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const header =
      'createdAt,fullName,companyName,workEmail,batteryCategory,annualVolume,planInterest,status,notes';
    const rows = leads.map((l) =>
      [
        l.createdAt,
        l.fullName,
        l.companyName,
        l.workEmail,
        l.batteryCategory,
        l.annualVolume,
        l.planInterest,
        l.status,
        l.notes,
      ]
        .map((c) => escape(String(c ?? '')))
        .join(','),
    );
    const blob = new Blob([[header, ...rows].join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `avizaa-dpp-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="portal-stack">
      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      {/* CUSTOMER WORKSPACES (TENANTS) */}
      <section className="portal-card">
        <div className="directory-section-header" style={{ marginTop: 0 }}>
          <div>
            <h2>Customer Workspaces ({tenants.length})</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Platform-operator view of all battery brands and EU importers registered on Avizaa DPP. Upgrade customer quotas in 1 click.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => void refreshAll()}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-secondary)', marginTop: 12 }}>Loading customer workspaces…</p>
        ) : (
          <div className="table-scroll-wrap" style={{ marginTop: 14 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Brand / Organization</th>
                  <th>Contact &amp; EORI</th>
                  <th>Passports Used</th>
                  <th>Plan Tier</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <code>{t.slug}</code>
                      </div>
                    </td>
                    <td>
                      <div>{t.contactEmail}</div>
                      {t.eoriNumber && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          EORI: {t.eoriNumber}
                        </div>
                      )}
                    </td>
                    <td>
                      <strong>{t.passportCount}</strong> / {t.passportQuota.toLocaleString()}
                    </td>
                    <td>
                      <select
                        aria-label={`Plan tier for ${t.name}`}
                        className="form-input"
                        style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                        value={t.planTier}
                        onChange={(e) => void handlePlanChange(t.id, e.target.value)}
                      >
                        <option value="PILOT">PILOT (10)</option>
                        <option value="STARTER">STARTER (250)</option>
                        <option value="PRO">PRO (2,500)</option>
                        <option value="ENTERPRISE">ENTERPRISE (100k)</option>
                      </select>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {t.createdAt.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* INBOUND COMPLIANCE AUDIT LEADS */}
      <section className="portal-card">
        <div className="directory-section-header" style={{ marginTop: 0 }}>
          <div>
            <h2>Inbound Compliance Audit Leads ({leads.length})</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Restricted to Avizaa Platform Operators only (strictly isolated from customer brand workspaces).
            </p>
          </div>
          <button
            id="btn-export-leads-csv"
            type="button"
            className="btn btn-primary"
            disabled={leads.length === 0}
            onClick={exportLeadsCsv}
          >
            Export Leads CSV ↓
          </button>
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-secondary)', marginTop: 14 }}>Loading audit leads…</p>
        ) : leads.length === 0 ? (
          <div style={{ marginTop: 14, color: 'var(--text-secondary)' }}>
            No inbound audit requests yet. Share{' '}
            <a
              href="/pricing"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/pricing');
              }}
            >
              /pricing
            </a>{' '}
            with battery brands and importers to capture compliance leads.
          </div>
        ) : (
          <div className="table-scroll-wrap" style={{ marginTop: 14 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Submitted</th>
                  <th>Contact</th>
                  <th>Company</th>
                  <th>Scope</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => (
                  <tr key={lead.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {lead.createdAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td>
                      <strong>{lead.fullName}</strong>
                      <div style={{ fontSize: '0.8rem' }}>
                        <a href={`mailto:${lead.workEmail}`}>{lead.workEmail}</a>
                      </div>
                    </td>
                    <td>{lead.companyName}</td>
                    <td>
                      <span className="badge badge--li">{lead.batteryCategory}</span>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                        {lead.annualVolume} · {lead.planInterest}
                      </div>
                    </td>
                    <td>
                      <select
                        aria-label={`Status for ${lead.companyName}`}
                        className="form-input"
                        style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                        value={lead.status}
                        onChange={(e) => void handleLeadStatusChange(lead.id, e.target.value)}
                      >
                        {LEAD_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ maxWidth: 240, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {lead.notes || '—'}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                        onClick={() => void handleDeleteLead(lead.id, lead.companyName)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
