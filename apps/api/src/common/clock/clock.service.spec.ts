import { ClockService } from './clock.service';

describe('ClockService', () => {
  it('returns a YYYY-MM-DD today in Asia/Karachi', () => {
    const clock = new ClockService();
    const today = clock.today();
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
