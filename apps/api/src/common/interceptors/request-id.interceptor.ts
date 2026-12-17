import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Request, type Response } from 'express';
import { Observable } from 'rxjs';
import { v7 as uuidv7 } from 'uuid';

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { requestId?: string }>();
    const res = http.getResponse<Response>();
    const incoming = req.header('x-request-id');
    const requestId = incoming && incoming.length > 0 ? incoming : uuidv7();
    req.requestId = requestId;
    res.setHeader('x-request-id', requestId);
    return next.handle();
  }
}
