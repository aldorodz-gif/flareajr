import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SourceBadge from './SourceBadge';

afterEach(cleanup);

describe('source evidence on lead cards', () => {
  const url = 'https://example.org/program';

  it.each([undefined, false])('shows a located link when reachability is %s', checked => {
    render(<SourceBadge url={url} linkResponded={checked} />);
    const link = screen.getByRole('link', { name: /Source located/ });
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('limits a successful check to link reachability', () => {
    render(<SourceBadge url={url} linkResponded />);
    expect(screen.getByRole('link', { name: /Link checked/ })).toHaveAttribute(
      'title', expect.stringContaining('URL responded during the scan'),
    );
  });

  it.each([null, ' ', 'bad URL', 'about:blank'])('handles unusable source %s', value => {
    render(<SourceBadge url={value} linkResponded />);
    expect(screen.getByText('No source link')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('preserves the expanded card link', () => {
    render(<SourceBadge url={url} details />);
    expect(screen.getByRole('link', { name: /View source/ })).toHaveAttribute('href', url);
  });
});
