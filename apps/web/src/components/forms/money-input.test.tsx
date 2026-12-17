import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MoneyInput } from './money-input';

function Harness() {
  const [value, setValue] = useState('');
  return (
    <>
      <MoneyInput value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe('MoneyInput', () => {
  it('keeps value as a decimal string', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('textbox'), '1500.5');
    expect(screen.getByTestId('value')).toHaveTextContent('1500.5');
  });
});
