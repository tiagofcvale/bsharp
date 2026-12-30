import { useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, Eye, EyeOff, Globe, LogOut } from 'lucide-react';
import {
  isPriceWorkerConfigured,
  loadOpenFactsAccounts,
  OPEN_FACTS_TARGETS,
  removeOpenFactsAccount,
  saveOpenFactsAccount,
  verifyOpenFactsAccount,
  type OpenFactsAccountsMap,
  type OpenFactsTarget,
} from '@/services';

const INPUT_CLASS =
  'h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:border-[var(--brand-honey)] focus:ring-2 focus:ring-amber-500/25 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900';

export function OpenFactsAccountsSection() {
  const workerConfigured = isPriceWorkerConfigured();
  const [accounts, setAccounts] = useState<OpenFactsAccountsMap>(() =>
    loadOpenFactsAccounts(),
  );
  const [activeTarget, setActiveTarget] = useState<OpenFactsTarget | null>(null);
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openLoginForm = (target: OpenFactsTarget) => {
    setActiveTarget(target);
    setUserId('');
    setPassword('');
    setShowPassword(false);
    setError(null);
  };

  const handleConnect = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeTarget) return;

    const cleanUser = userId.trim();
    if (!cleanUser || !password) {
      setError('Enter your username (not email) and password.');
      return;
    }

    setIsVerifying(true);
    setError(null);
    try {
      const result = await verifyOpenFactsAccount(
        activeTarget,
        cleanUser,
        password,
      );
      if (!result.ok) {
        setError(result.error ?? 'Could not verify credentials.');
        return;
      }
      const updated = saveOpenFactsAccount(
        activeTarget,
        result.userId || cleanUser,
        password,
      );
      setAccounts(updated);
      setActiveTarget(null);
      setUserId('');
      setPassword('');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDisconnect = (target: OpenFactsTarget) => {
    setAccounts(removeOpenFactsAccount(target));
    if (activeTarget === target) {
      setActiveTarget(null);
      setError(null);
    }
  };

  return (
    <section
      aria-label="Open Facts Accounts"
      className="border-t border-neutral-100 pt-6 dark:border-neutral-800/60"
    >
      <div className="flex items-center gap-1.5">
        <Globe
          className="h-3.5 w-3.5 text-[var(--brand-honey-text)] dark:text-[var(--brand-nectar)]"
          aria-hidden="true"
        />
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Open Facts Accounts
        </h2>
      </div>
      <p className="mt-1 text-xs text-[var(--text-muted)]">
        Optional. Connect your own accounts to share barcoded products directly
        from Catalog. Credentials stay on this device only.
      </p>

      {!workerConfigured ? (
        <p className="mt-3 rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5 text-xs text-[var(--text-muted)] dark:border-neutral-800 dark:bg-neutral-900/40">
          Direct sharing requires a configured Cloudflare Worker. Without one,
          Catalog shows quick links to contribute on the Open Food Facts website.
        </p>
      ) : (
        <div className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/60">
          {OPEN_FACTS_TARGETS.map((meta) => {
            const connected = accounts[meta.id];
            const isEditing = activeTarget === meta.id;

            return (
              <div key={meta.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      {meta.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {connected
                        ? `Connected as @${connected.userId}`
                        : meta.subtitle}
                    </p>
                  </div>

                  {connected ? (
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#10B981]/10 px-2 py-1 text-[11px] font-medium text-[#047857] dark:text-[#34D399]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Connected
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDisconnect(meta.id)}
                        aria-label={`Disconnect ${meta.label}`}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-[var(--text-muted)] transition hover:bg-neutral-50 hover:text-[var(--text-primary)] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                      >
                        <LogOut className="h-3 w-3" aria-hidden="true" />
                        Disconnect
                      </button>
                    </div>
                  ) : !isEditing ? (
                    <button
                      type="button"
                      onClick={() => openLoginForm(meta.id)}
                      aria-label={`Connect ${meta.label}`}
                      className="h-7 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--brand-honey)]/60 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800"
                    >
                      Connect
                    </button>
                  ) : null}
                </div>

                {isEditing && (
                  <form
                    onSubmit={(e) => void handleConnect(e)}
                    className="mt-3 space-y-2.5 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-900/50"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`of-user-${meta.id}`}
                          className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                        >
                          Username (not email)
                        </label>
                        <input
                          id={`of-user-${meta.id}`}
                          type="text"
                          autoComplete="username"
                          value={userId}
                          onChange={(e) => {
                            setUserId(e.target.value);
                            if (error) setError(null);
                          }}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`of-pass-${meta.id}`}
                          className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id={`of-pass-${meta.id}`}
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (error) setError(null);
                            }}
                            className={`${INPUT_CLASS} pr-9`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                              showPassword ? 'Hide password' : 'Show password'
                            }
                            title={
                              showPassword ? 'Hide password' : 'Show password'
                            }
                            className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                          >
                            {showPassword ? (
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {error && (
                      <p
                        role="alert"
                        className="text-[11px] font-medium text-[var(--status-critical)]"
                      >
                        {error}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <a
                        href={meta.signupUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand-honey-text)] hover:underline dark:text-[var(--brand-nectar)]"
                      >
                        Create account
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTarget(null);
                            setError(null);
                          }}
                          className="h-8 rounded-lg px-2.5 text-xs font-medium text-[var(--text-muted)] transition hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isVerifying}
                          className="h-8 rounded-lg bg-[var(--brand-honey)] px-3 text-xs font-bold text-[#111111] transition hover:bg-[var(--brand-nectar)] disabled:opacity-50"
                        >
                          {isVerifying ? 'Verifying…' : 'Verify & Connect'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
