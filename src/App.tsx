export function App() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-6 py-12 text-center">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-[var(--brand-honey)] font-mono text-xl font-bold text-[#0F0F12]">
          B#
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          B# (BSharp)
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Be sharp with every cent. Foresight for your hive, not hindsight.
        </p>
        <div className="mt-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <span className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
            Projected Horizon Balance
          </span>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--brand-honey-text)]">
            €0.00
          </p>
        </div>
      </div>
    </main>
  );
}

export default App;
