import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import Avatar from './Avatar';

afterEach(cleanup);

test.each(['', '   '])('empty display name %j has a visible fallback', displayName => {
  render(<Avatar profile={{ displayName }} />);
  expect(screen.getByText('?')).toBeInTheDocument();
});

test('a failed avatar uses the first full Unicode character of the trimmed name', () => {
  const { container } = render(<Avatar profile={{ displayName: ' 😀名前 ', avatarUrl: 'https://example.invalid/avatar.png' }} />);
  fireEvent.error(container.querySelector('img')!);
  expect(screen.getByText('😀')).toBeInTheDocument();
});
