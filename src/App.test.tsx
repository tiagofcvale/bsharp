import { render, screen } from '@testing-library/react';
import App from '@/App';

describe('App', () => {
  it('renders the B# brand shell', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /B# \(BSharp\)/i }),
    ).toBeInTheDocument();
  });
});
