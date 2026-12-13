import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider, useToast } from './Toast';

function Probe() {
  const { push } = useToast();
  return <button onClick={() => push('Saved it', 'success')}>go</button>;
}

describe('toasts', () => {
  it('shows a pushed message in a live region and lets the user dismiss it', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Probe />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'go' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved it');

    await user.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(screen.queryByText('Saved it')).not.toBeInTheDocument();
  });
});
