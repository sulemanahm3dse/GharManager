import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ErrorCodes } from '@gharmanager/shared';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { DomainError } from '../errors/domain-error';

function mockHost(requestId = 'req-1') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const response = { status };
  const request = { requestId };
  return {
    host: {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as never,
    status,
    json,
  };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it('maps DomainError', () => {
    const { host, status, json } = mockHost();
    filter.catch(DomainError.notFound('missing'), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: ErrorCodes.NOT_FOUND,
        message: 'missing',
        details: undefined,
        requestId: 'req-1',
      },
    });
  });

  it('maps HttpException', () => {
    const { host, status, json } = mockHost();
    filter.catch(new NotFoundException('gone'), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json.mock.calls[0]?.[0].error.code).toBe(ErrorCodes.NOT_FOUND);
  });

  it('maps unknown to INTERNAL_ERROR', () => {
    const { host, status, json } = mockHost();
    filter.catch(new Error('boom'), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json.mock.calls[0]?.[0].error.code).toBe(ErrorCodes.INTERNAL_ERROR);
  });

  it('maps validation-style HttpException', () => {
    const { host, json } = mockHost();
    filter.catch(new BadRequestException({ message: ['a', 'b'] }), host);
    expect(json.mock.calls[0]?.[0].error.message).toContain('a');
  });
});
