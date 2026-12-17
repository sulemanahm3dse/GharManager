import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { type Request } from 'express';
import { Observable, tap } from 'rxjs';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { requestId?: string; user?: { id?: string } }>();
    const started = Date.now();
    const { method, url } = req;

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(
            JSON.stringify({
              requestId: req.requestId,
              method,
              url,
              userId: req.user?.id,
              durationMs: Date.now() - started,
            }),
          );
        },
        error: () => {
          this.logger.warn(
            JSON.stringify({
              requestId: req.requestId,
              method,
              url,
              userId: req.user?.id,
              durationMs: Date.now() - started,
              failed: true,
            }),
          );
        },
      }),
    );
  }
}
