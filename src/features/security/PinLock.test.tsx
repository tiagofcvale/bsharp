import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '@/App';
import { PinLockScreen } from './PinLockScreen';

function tapDigits(digits: string) {
  for (const ch of digits) {
    fireEvent.click(screen.getByRole('button', { name: ch }));
  }
}

describe('PIN-Mode end-to-end flow (US-12 — Steps 4 & 5)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  it('enables PIN-Mode via Recurring tab (Info -> Proceed -> Enter -> Confirm), locks on leave, and unlocks with OK', async () => {
    render(<App />);

    // Open Settings modal from top navbar gear icon and click "Use PIN-Mode"
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: /Use PIN-Mode/i }));

    // Info step shows short explanation with Return & Proceed
    expect(screen.getByText(/How PIN-Mode works/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }));

    // Enter 5-digit PIN (4-6 digits supported) and press OK
    expect(screen.getByText(/Choose a 4–6 digit PIN/i)).toBeInTheDocument();
    tapDigits('48219');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    // Confirm PIN and press OK
    expect(screen.getByText(/Confirm your PIN/i)).toBeInTheDocument();
    tapDigits('48219');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    // Wait for PBKDF2 hashing & modal close
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /Lock Now/i })).toBeInTheDocument();
      },
      { timeout: 10000 },
    );

    // Simulate leaving the app (visibilitychange -> hidden)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Full-app lock gate: zero financial content in DOM
    expect(screen.getByRole('main', { name: 'PIN Lock Screen' })).toBeInTheDocument();
    expect(screen.queryByText('Current balance')).not.toBeInTheDocument();
    expect(screen.queryByText('Safe-to-Spend')).not.toBeInTheDocument();

    // Wrong PIN shows remaining attempts
    tapDigits('0000');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(
      await screen.findByText(
        /Incorrect PIN\. 4 attempts remaining\./i,
        undefined,
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();

    // Correct PIN unlocks full app
    tapDigits('48219');
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(
      () => {
        expect(screen.queryByRole('main', { name: 'PIN Lock Screen' })).not.toBeInTheDocument();
      },
      { timeout: 10000 },
    );
    expect(screen.getByText('Current balance')).toBeInTheDocument();
  }, 15000);

  it('automatically triggers Face or Fingerprint unlock on mount and on returning from background', async () => {
    const onUnlockWithBiometric = vi
      .fn()
      .mockResolvedValue({ ok: false, cancelled: true });

    render(
      <PinLockScreen
        cooldownSecondsRemaining={0}
        biometricMethod="face"
        onUnlock={vi.fn()}
        onUnlockWithBiometric={onUnlockWithBiometric}
        onResetApp={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Unlock with Face/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Unlock with Fingerprint/i })).not.toBeInTheDocument();

    // Prompts immediately on mount (does not loop on cancel)
    await waitFor(() => {
      expect(onUnlockWithBiometric).toHaveBeenCalledTimes(1);
    });

    // Leaving and returning to the app prompts once again automatically
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(onUnlockWithBiometric).toHaveBeenCalledTimes(2);
    });
  });

  it('never prompts for biometrics when biometricMethod is none', async () => {
    const onUnlockWithBiometric = vi.fn().mockResolvedValue({ ok: true });

    render(
      <PinLockScreen
        cooldownSecondsRemaining={0}
        biometricMethod="none"
        onUnlock={vi.fn()}
        onUnlockWithBiometric={onUnlockWithBiometric}
        onResetApp={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /Unlock with Fingerprint/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Unlock with Face/i })).not.toBeInTheDocument();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(onUnlockWithBiometric).not.toHaveBeenCalled();
  });
});
