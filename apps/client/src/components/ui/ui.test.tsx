import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from './button';
import { Modal } from './modal';
import { Panel } from './panel';
import { PlayerChip } from './player-chip';

describe('PlayerChip (ui-spec §7)', () => {
  it('shows side, seat, name and card count, so colour is never the only signal', () => {
    render(<PlayerChip seat="P3" side="RED" name="Cy" cardCount={4} />);
    const chip = screen.getByTestId('player-chip-P3');
    expect(chip.textContent).toContain('RED');
    expect(chip.textContent).toContain('P3');
    expect(chip.textContent).toContain('Cy');
    expect(screen.getByLabelText('4 cards')).toBeTruthy();
    expect(chip.className).toContain('chip--red');
    expect(chip.getAttribute('data-active')).toBeNull();
  });

  it('marks the active player and lists you / host / bot / away', () => {
    const { rerender } = render(<PlayerChip seat="P1" side="BLUE" name="Ann" active you host />);
    const chip = screen.getByTestId('player-chip-P1');
    expect(chip.getAttribute('data-active')).toBe('true');
    expect(chip.className).toContain('chip--active');
    expect(chip.textContent).toContain('you · host');

    rerender(<PlayerChip seat="P1" side="BLUE" name="Ann" connected={false} />);
    expect(screen.getByTestId('player-chip-P1').textContent).toContain('away');
    rerender(<PlayerChip seat="P1" side="BLUE" name="Ann" connected={false} bot />);
    expect(screen.getByTestId('player-chip-P1').textContent).toContain('bot');
    expect(screen.getByTestId('player-chip-P1').textContent).not.toContain('away');
  });

  it('has no card count before the game', () => {
    render(<PlayerChip seat="P2" side="BLUE" name="Bo" />);
    expect(screen.queryByLabelText(/cards/)).toBeNull();
  });
});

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
