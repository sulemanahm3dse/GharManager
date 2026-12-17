import { type ArgumentMetadata, Injectable, type PipeTransform } from '@nestjs/common';
import { type ZodSchema } from 'zod';
import { DomainError } from '../errors/domain-error';

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown, _metadata: ArgumentMetadata) {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw DomainError.validation('Validation failed', {
        issues: result.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }
    return result.data;
  }
}
