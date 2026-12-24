import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from './button';
import { Modal } from './modal';
import { Panel } from './panel';

describe('Panel and Modal (ui-spec §2.4)', () => {
  it('puts the title and the extra information in one header band', () => {
    render(
      <Panel title="Open rooms" aside="3 rooms">
        body
      </Panel>,
    );
    const band = screen.getByRole('heading', { name: 'Open rooms' }).closest('.panel__head');
    expect(band?.textContent).toContain('3 rooms');
    expect(band?.textContent).not.toContain('body');
  });

  it('has no band without a title', () => {
    const { container } = render(<Panel>body</Panel>);
    expect(container.querySelector('.panel__head')).toBeNull();
  });

  it('a modal is a dialog named by its title', () => {
    render(
      <Modal open title="Leave">
        sure?
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Leave' }).textContent).toContain('sure?');
  });
});

describe('Button (ui-spec §2.4)', () => {
  it('renders the two variants', () => {
    render(
      <>
        <Button>Go</Button>
        <Button variant="secondary">Back</Button>
      </>,
    );
    expect(screen.getByText('Go').className).toContain('btn--primary');
    expect(screen.getByText('Back').className).toContain('btn--secondary');
  });

  it('is a non-submitting button that calls onClick unless disabled', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Play</Button>);
    const button = screen.getByRole('button', { name: 'Play' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <Button onClick={onClick} disabled>
        Play
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
