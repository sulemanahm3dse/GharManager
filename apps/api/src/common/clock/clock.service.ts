import { Injectable } from '@nestjs/common';
import { DEFAULT_TIMEZONE, todayInTimezone, type DateOnly } from '@gharmanager/shared';

@Injectable()
export class ClockService {
  readonly timeZone = DEFAULT_TIMEZONE;

  now(): Date {
    return new Date();
  }

  today(timeZone: string = this.timeZone): DateOnly {
    return todayInTimezone(this.now(), timeZone);
  }
}
