import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildDemoSnapshot } from '@/db/demoData';
import { ReceiptImportModal } from './ReceiptImportModal';

describe('ReceiptImportModal (Phase 2 — Step 7)', () => {
  it('parses pasted receipt text, lets user review items, and syncs to catalog with optional expense', async () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const commitReceipt = vi.fn().mockResolvedValue({
      catalogCreatedCount: 1,
      catalogUpdatedCount: 1,
      loggedTransactionId: 'tx-rcpt-1',
    });

    render(
      <ReceiptImportModal
        isOpen={true}
        onClose={vi.fn()}
        today="2026-12-26"
        catalogItems={demo.catalogItems}
        plannedBaskets={demo.baskets.filter((b) => b.status === 'planned')}
        commitReceipt={commitReceipt}
      />,
    );

    const textarea = screen.getByLabelText(/Receipt Text/i);
    fireEvent.change(textarea, {
      target: {
        value: [
          'CONTINENTE MODELO',
          'Data: 26/12/2026',
          'LEITE MIMOSA 1L  2 x 1,09  2,18',
          'PAO DE FORMA  1,85',
          'TOTAL  4,03',
        ].join('\n'),
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Extract Items/i }));

    expect(screen.getByDisplayValue('Continente')).toBeInTheDocument();
    expect(screen.getByDisplayValue('LEITE MIMOSA 1L')).toBeInTheDocument();
    expect(screen.getByDisplayValue('PAO DE FORMA')).toBeInTheDocument();

    // Enable logging the receipt total as an actual expense
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: /Also log receipt total as an actual Expense/i,
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Sync 2 Items/i }));

    await waitFor(() => {
      expect(commitReceipt).toHaveBeenCalledTimes(1);
    });
    expect(commitReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        storeName: 'Continente',
        date: '2026-12-26',
        logExpenseTransaction: true,
        finalReceiptTotalCents: 403,
      }),
    );
    expect(
      await screen.findByText(/Receipt synced to Local Catalog/i),
    ).toBeInTheDocument();
  });
});
