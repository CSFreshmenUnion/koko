import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';


afterEach(() => vi.unstubAllGlobals());


describe('App', () => {
  it('renders the Karno development overview', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<App />);
    expect(screen.getByRole('heading', { name: /build the\s*next thing/i })).toBeInTheDocument();
    expect(screen.getByText('React + Vite')).toBeInTheDocument();
  });
});
