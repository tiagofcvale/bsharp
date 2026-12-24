import { fireEvent, render, screen } from '@testing-library/react';
import { BarcodeScannerModal } from './BarcodeScannerModal';

describe('BarcodeScannerModal (US-05)', () => {
  it('displays camera unavailable fallback in jsdom and submits manual EAN-13 barcode', async () => {
    const onDetected = vi.fn();
    const onClose = vi.fn();

    render(
      <BarcodeScannerModal
        isOpen={true}
        onClose={onClose}
        onDetected={onDetected}
      />,
    );

    expect(
      await screen.findByText(/Camera is unavailable on this device/i),
    ).toBeInTheDocument();

    const input = screen.getByLabelText(/Manual Barcode Fallback/i);
    const submitBtn = screen.getByRole('button', { name: /Look Up/i });

    // Rejects invalid short barcode
    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(/valid 8 to 14-digit barcode/i);
    expect(onDetected).not.toHaveBeenCalled();

    // Accepts valid EAN-13 with spaces/hyphens and normalizes it
    fireEvent.change(input, { target: { value: '5601-2345-67890' } });
    fireEvent.click(submitBtn);
    expect(onDetected).toHaveBeenCalledWith('5601234567890');
  });
});
