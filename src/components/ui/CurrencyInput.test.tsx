import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { CurrencyInput } from './CurrencyInput';
import type { Cents } from '@/domain/money';

function Harness() {
  const [raw, setRaw] = useState('');
  const [cents, setCents] = useState<Cents | null>(null);

  return (
    <div>
      <CurrencyInput
        label="Shelf Price"
        value={raw}
        allowZero={false}
        onValueChange={(nextRaw, parsed) => {
          setRaw(nextRaw);
          setCents(parsed);
        }}
        error={raw && cents === null ? 'Invalid EUR amount' : null}
      />
      <output data-testid="parsed-cents">{cents === null ? 'null' : cents}</output>
    </div>
  );
}

describe('CurrencyInput (ADR-03 boundary)', () => {
  it('converts user decimal input into exact integer cents and reports invalid values', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Shelf Price');

    fireEvent.change(input, { target: { value: '14,99' } });
    expect(screen.getByTestId('parsed-cents')).toHaveTextContent('1499');

    fireEvent.change(input, { target: { value: '0.00' } });
    expect(screen.getByTestId('parsed-cents')).toHaveTextContent('null');
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid EUR amount');
  });
});
