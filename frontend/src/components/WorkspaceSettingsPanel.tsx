import { useEffect, useState, type FormEvent } from 'react';
import {
  addTenantTeamMember,
  changeAccountPassword,
  createTenantApiKey,
  fetchTenantApiKeys,
  fetchTenantTeam,
  revokeTenantApiKey,
  updateTenantSettings,
  type TenantApiKeyRecord,
  type TenantSettings,
  type TenantTeamMember,
} from '../api/passportClient';

interface WorkspaceSettingsPanelProps {
  token: string;
  userRole: string;
  settings: TenantSettings | null;
  onSettingsUpdated: (next: TenantSettings) => void;
  onNavigate: (path: string) => void;
}

export function WorkspaceSettingsPanel({
  token,
  userRole,
  settings,
  onSettingsUpdated,
  onNavigate,
}: WorkspaceSettingsPanelProps) {
  const isAdmin = userRole === 'TENANT_ADMIN' || userRole === 'PLATFORM_ADMIN';

  // Brand white-label form state
  const [name, setName] = useState(settings?.name ?? '');
  const [eoriNumber, setEoriNumber] = useState(settings?.eoriNumber ?? '');
  const [brandLogoUrl, setBrandLogoUrl] = useState(settings?.brandLogoUrl ?? '');
  const [brandAccentHex, setBrandAccentHex] = useState(settings?.brandAccentHex ?? '#0066FF');
  const [supportEmail, setSupportEmail] = useState(settings?.supportEmail ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(settings?.websiteUrl ?? '');
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandMessage, setBrandMessage] = useState<string | null>(null);
  const [brandError, setBrandError] = useState<string | null>(null);

  // API keys state
  const [apiKeys, setApiKeys] = useState<TenantApiKeyRecord[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{ apiKey: string; label: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  // Team members state
  const [team, setTeam] = useState<TenantTeamMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [memberRole, setMemberRole] = useState<'TENANT_EDITOR' | 'TENANT_ADMIN'>('TENANT_EDITOR');
  const [addingMember, setAddingMember] = useState(false);
  const [teamMessage, setTeamMessage] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setName(settings.name ?? '');
    setEoriNumber(settings.eoriNumber ?? '');
    setBrandLogoUrl(settings.brandLogoUrl ?? '');
    setBrandAccentHex(settings.brandAccentHex || '#0066FF');
    setSupportEmail(settings.supportEmail ?? '');
    setWebsiteUrl(settings.websiteUrl ?? '');
  }, [settings]);

  useEffect(() => {
    let active = true;
    setLoadingKeys(true);
    fetchTenantApiKeys(token)
      .then((list) => {
        if (active) setApiKeys(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingKeys(false);
      });

    setLoadingTeam(true);
    fetchTenantTeam(token)
      .then((list) => {
        if (active) setTeam(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingTeam(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function handleSaveBrand(e: FormEvent) {
    e.preventDefault();
    setSavingBrand(true);
    setBrandError(null);
    setBrandMessage(null);
    try {
      const updated = await updateTenantSettings(
        {
          name: name.trim(),
          eoriNumber: eoriNumber.trim() || null,
          brandLogoUrl: brandLogoUrl.trim() || null,
          brandAccentHex: brandAccentHex.trim() || null,
          supportEmail: supportEmail.trim() || null,
          websiteUrl: websiteUrl.trim() || null,
        },
        token,
      );
      onSettingsUpdated(updated);
      setBrandMessage('White-label brand settings saved. All public QR passports now display your branding.');
    } catch (err) {
      setBrandError(err instanceof Error ? err.message : 'Unable to save brand settings.');
    } finally {
      setSavingBrand(false);
    }
  }

  async function handleCreateApiKey(e: FormEvent) {
    e.preventDefault();
    if (!newKeyLabel.trim()) return;
    setCreatingKey(true);
    setKeyError(null);
    setCopiedKey(false);
    try {
      const created = await createTenantApiKey(newKeyLabel.trim(), token);
      setRevealedKey({ apiKey: created.apiKey.plainTextKey, label: created.apiKey.label });
      setNewKeyLabel('');
      const refreshed = await fetchTenantApiKeys(token);
      setApiKeys(refreshed);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Unable to create API key.');
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRevokeKey(id: string, label: string) {
    if (!window.confirm(`Revoke API key "${label}"? Any ERP or BMS integration using it will immediately stop working.`)) {
      return;
    }
    setKeyError(null);
    try {
      await revokeTenantApiKey(id, token);
      const refreshed = await fetchTenantApiKeys(token);
      setApiKeys(refreshed);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Unable to revoke API key.');
    }
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    setAddingMember(true);
    setTeamError(null);
    setTeamMessage(null);
    const addedEmail = memberEmail.trim();
    const addedRole = memberRole;
    try {
      await addTenantTeamMember(
        {
          email: addedEmail,
          password: memberPassword,
          role: addedRole,
        },
        token,
      );
      const refreshedTeam = await fetchTenantTeam(token);
      setTeam(refreshedTeam);
      setMemberEmail('');
      setMemberPassword('');
      setTeamMessage(`Added ${addedEmail} (${addedRole}) to your workspace.`);
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : 'Unable to add team member.');
    } finally {
      setAddingMember(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await changeAccountPassword(currentPassword, newPassword, token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Password updated successfully.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPassword(false);
    }
  }

  const quotaPct =
    settings && settings.passportQuota > 0
      ? Math.min(100, Math.round(((settings.passportCount ?? 0) / settings.passportQuota) * 100))
      : 0;

  return (
    <div className="portal-stack">
      {/* PLAN & QUOTA OVERVIEW */}
      {settings && (
        <section className="portal-card">
          <div className="directory-section-header" style={{ marginTop: 0 }}>
            <div>
              <h2>Subscription Plan &amp; Passport Quota</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Workspace slug: <code>{settings.slug}</code> · Status:{' '}
                <strong>{settings.status}</strong>
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="badge badge--public">{settings.planTier} Plan</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('/pricing')}
              >
                Upgrade Plan →
              </button>
            </div>
          </div>

          <div className="quota-bar-wrap">
            <div className="quota-bar-header">
              <span>Active Serialized Passports</span>
              <strong>
                {settings.passportCount ?? 0} / {settings.passportQuota.toLocaleString()} ({quotaPct}%)
              </strong>
            </div>
            <div className="soh-bar-track">
              <div
                className="soh-bar-fill"
                style={{
                  width: `${Math.max(quotaPct, 3)}%`,
                  background: quotaPct >= 90 ? 'hsl(12, 80%, 50%)' : undefined,
                }}
              />
            </div>
          </div>
        </section>
      )}

      {/* WHITE-LABEL BRANDING */}
      <section className="portal-card">
        <h2 style={{ margin: '0 0 6px' }}>White-Label Public Passport Branding</h2>
        <p style={{ margin: '0 0 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Customize how your brand appears whenever buyers, technicians, or customs inspectors scan your GS1 QR codes.
        </p>

        {brandError && <div className="alert-error">{brandError}</div>}
        {brandMessage && <div className="alert-success">{brandMessage}</div>}

        <form onSubmit={handleSaveBrand} className="portal-form-grid">
          <div className="form-field">
            <label htmlFor="brand-name">Brand / Legal Entity Name</label>
            <input
              id="brand-name"
              className="form-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!isAdmin}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="brand-eori">EU EORI Number</label>
            <input
              id="brand-eori"
              className="form-input"
              placeholder="e.g. DE123456789012345"
              value={eoriNumber}
              onChange={(e) => setEoriNumber(e.target.value)}
              disabled={!isAdmin}
            />
          </div>

          <div className="form-field">
            <label htmlFor="brand-logo-url">Brand Logo URL (HTTPS PNG/SVG)</label>
            <input
              id="brand-logo-url"
              type="url"
              className="form-input"
              placeholder="https://yourbrand.com/logo.png"
              value={brandLogoUrl}
              onChange={(e) => setBrandLogoUrl(e.target.value)}
              disabled={!isAdmin}
            />
          </div>

          <div className="form-field">
            <label htmlFor="brand-accent-hex">Brand Accent Color</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="color"
                aria-label="Pick brand accent color"
                value={/^#[0-9a-fA-F]{6}$/.test(brandAccentHex) ? brandAccentHex : '#0066FF'}
                onChange={(e) => setBrandAccentHex(e.target.value)}
                disabled={!isAdmin}
                style={{ width: 42, height: 38, padding: 2, borderRadius: 6, border: '1px solid var(--border-strong)' }}
              />
              <input
                id="brand-accent-hex"
                className="form-input"
                style={{ flex: 1 }}
                placeholder="#0066FF"
                value={brandAccentHex}
                onChange={(e) => setBrandAccentHex(e.target.value)}
                disabled={!isAdmin}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="brand-support-email">Customer Compliance / Support Email</label>
            <input
              id="brand-support-email"
              type="email"
              className="form-input"
              placeholder="compliance@yourbrand.com"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              disabled={!isAdmin}
            />
          </div>

          <div className="form-field">
            <label htmlFor="brand-website-url">Brand Website URL</label>
            <input
              id="brand-website-url"
              type="url"
              className="form-input"
              placeholder="https://yourbrand.com"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              disabled={!isAdmin}
            />
          </div>

          {isAdmin && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                id="btn-save-brand-settings"
                type="submit"
                className="btn btn-primary"
                disabled={savingBrand}
              >
                {savingBrand ? 'Saving Brand Settings…' : 'Save Brand Settings'}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* PERMANENT TENANT API KEYS */}
      <section className="portal-card">
        <h2 style={{ margin: '0 0 6px' }}>Permanent API Keys (ERP / MES / BMS Webhooks)</h2>
        <p style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Authenticate automated factory batch minting or cloud BMS State-of-Health updates using{' '}
          <code>X-API-Key: avz_live_...</code> without short-lived browser sessions.
        </p>

        {keyError && <div className="alert-error">{keyError}</div>}

        {revealedKey && (
          <div className="api-key-reveal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong>Save your new API key for “{revealedKey.label}” — it will not be shown again:</strong>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  void navigator.clipboard?.writeText(revealedKey.apiKey);
                  setCopiedKey(true);
                }}
              >
                {copiedKey ? 'Copied ✓' : 'Copy Key'}
              </button>
            </div>
            <code className="api-key-secret-value">{revealedKey.apiKey}</code>
            <pre className="api-key-curl-example">
{`curl -X POST https://dpp.avizaa.com/api/v1/bms/telemetry \\
  -H "X-API-Key: ${revealedKey.apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"gtin":"04012345678901","batchLot":"BATCH1","serialNumber":"SN001","remainingCapacityAh":19.4}'`}
            </pre>
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={handleCreateApiKey}
            style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14, alignItems: 'flex-end' }}
          >
            <div className="form-field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
              <label htmlFor="new-api-key-label">New Key Label</label>
              <input
                id="new-api-key-label"
                className="form-input"
                placeholder="e.g. Munich Factory MES or Cloud BMS Sync"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                required
              />
            </div>
            <button
              id="btn-create-api-key"
              type="submit"
              className="btn btn-primary"
              disabled={creatingKey}
            >
              {creatingKey ? 'Generating…' : '+ Generate API Key'}
            </button>
          </form>
        )}

        {loadingKeys ? (
          <p style={{ color: 'var(--text-secondary)' }}>Loading API keys…</p>
        ) : apiKeys.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            No API keys generated yet.
          </p>
        ) : (
          <div className="table-scroll-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Key Prefix</th>
                  <th>Status</th>
                  <th>Last Used</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {apiKeys.map((k) => (
                  <tr key={k.id}>
                    <td><strong>{k.label}</strong></td>
                    <td><code>{k.keyPrefix}…</code></td>
                    <td>
                      <span className={k.revokedAt ? 'badge badge--auth' : 'badge badge--public'}>
                        {k.revokedAt ? 'Revoked' : 'Active'}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {k.lastUsedAt ? k.lastUsedAt.slice(0, 16).replace('T', ' ') : 'Never'}
                    </td>
                    <td>
                      {!k.revokedAt && isAdmin ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                          onClick={() => void handleRevokeKey(k.id, k.label)}
                        >
                          Revoke
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* TEAM MEMBERS */}
      <section className="portal-card">
        <h2 style={{ margin: '0 0 6px' }}>Workspace Team Members</h2>
        <p style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Collaborate with compliance engineers and factory production leads inside your isolated tenant.
        </p>

        {teamError && <div className="alert-error">{teamError}</div>}
        {teamMessage && <div className="alert-success">{teamMessage}</div>}

        {loadingTeam ? (
          <p style={{ color: 'var(--text-secondary)' }}>Loading team…</p>
        ) : (
          <div className="table-scroll-wrap" style={{ marginBottom: 16 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Added</th>
                </tr>
              </thead>
              <tbody>
                {team.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.email}</strong></td>
                    <td><span className="badge badge--li">{m.role}</span></td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {m.createdAt.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {isAdmin && (
          <form onSubmit={handleAddMember} className="portal-form-grid">
            <div className="form-field">
              <label htmlFor="team-email">Teammate Email</label>
              <input
                id="team-email"
                type="email"
                className="form-input"
                placeholder="engineer@yourbrand.com"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="team-password">Temporary Password (min 8 chars)</label>
              <input
                id="team-password"
                type="password"
                className="form-input"
                minLength={8}
                value={memberPassword}
                onChange={(e) => setMemberPassword(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="team-role">Workspace Role</label>
              <select
                id="team-role"
                className="form-input"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as 'TENANT_EDITOR' | 'TENANT_ADMIN')}
              >
                <option value="TENANT_EDITOR">Editor (Create &amp; edit passports)</option>
                <option value="TENANT_ADMIN">Admin (Full branding, API keys &amp; team)</option>
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', marginBottom: 13 }}>
              <button type="submit" className="btn btn-secondary" disabled={addingMember}>
                {addingMember ? 'Adding…' : '+ Add Team Member'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* CHANGE PASSWORD */}
      <section className="portal-card">
        <h2 style={{ margin: '0 0 6px' }}>Account Security — Change Password</h2>
        <p style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Update your sign-in password at any time. Recommended immediately after initial workspace setup.
        </p>

        {passwordError && <div className="alert-error">{passwordError}</div>}
        {passwordMessage && <div className="alert-success">{passwordMessage}</div>}

        <form onSubmit={handleChangePassword} className="portal-form-grid">
          <div className="form-field">
            <label htmlFor="pw-current">Current Password</label>
            <input
              id="pw-current"
              type="password"
              className="form-input"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="pw-new">New Password (min 8 chars)</label>
            <input
              id="pw-new"
              type="password"
              className="form-input"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="pw-confirm">Confirm New Password</label>
            <input
              id="pw-confirm"
              type="password"
              className="form-input"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', marginBottom: 13 }}>
            <button
              id="btn-change-password"
              type="submit"
              className="btn btn-primary"
              disabled={savingPassword}
            >
              {savingPassword ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
