import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildDemoSnapshot } from '@/db/demoData';
import { CsvImportModal } from './CsvImportModal';

describe('CsvImportModal (Phase 2 — Step 5)', () => {
  it('uploads a bank CSV, auto-detects EU columns, allows overriding reconciliation, and commits atomically', async () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const commitBatch = vi.fn().mockResolvedValue({
      importBatchId: 'batch-ui-1',
      importedNewCount: 1,
      settledRecurringCount: 0,
      completedBasketsCount: 1,
      purchasedPlannedItemsCount: 0,
      skippedCount: 0,
      netBalanceDeltaCents: -5120,
      appliedToWalletBalance: true,
      createdTransactionIds: ['tx-1', 'tx-2'],
    });

    const csvText = [
      'Data;Descrição;Montante',
      '26/12/2026;Continente Weekend Groceries;-39,20',
      '24/12/2026;Pharmacy;-12,00',
    ].join('\n');

    render(
      <CsvImportModal
        isOpen={true}
        onClose={vi.fn()}
        transactions={demo.transactions}
        recurringRules={demo.recurringRules}
        baskets={demo.baskets}
        plannedItems={demo.plannedItems}
        csvProfiles={[]}
        commitBatch={commitBatch}
      />,
    );

    const fileInput = screen.getByLabelText('Upload bank statement file');
    const file = new File([csvText], 'statement.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', {
      value: () => Promise.resolve(csvText),
    });

    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText(/2 valid rows/i)).toBeInTheDocument();

    // Proceed to Step 2 (Review & Reconcile)
    fireEvent.click(screen.getByRole('button', { name: /Review & Reconcile/i }));

    expect(screen.getByText('Continente Weekend Groceries')).toBeInTheDocument();
    expect(screen.getByText('Pharmacy')).toBeInTheDocument();

    // Override Pharmacy row to Skip, then back to Import as new
    const pharmacySelect = screen.getByLabelText('Action for Pharmacy');
    fireEvent.change(pharmacySelect, { target: { value: 'skip' } });
    expect(screen.getByRole('button', { name: /Confirm Import \(1\)/i })).toBeInTheDocument();
    fireEvent.change(pharmacySelect, { target: { value: 'import-new' } });
    expect(screen.getByRole('button', { name: /Confirm Import \(2\)/i })).toBeInTheDocument();

    // Commit batch
    fireEvent.click(screen.getByRole('button', { name: /Confirm Import \(2\)/i }));

    await waitFor(() => {
      expect(commitBatch).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText(/Bank statement import complete/i),
    ).toBeInTheDocument();
  });
});
