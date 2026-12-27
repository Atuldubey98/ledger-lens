import {
  buildRejectedResponse,
  type QueryPipelineResponse,
  type RejectedResponseInput
} from './pipeline/responseBuilder.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = 'BAD_REQUEST') {
    super(message, 400, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'API endpoint not found.') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class QueryRejectedError extends AppError {
  public readonly response: QueryPipelineResponse;

  constructor(response: QueryPipelineResponse, statusCode = 422) {
    super(response.summary, statusCode, response.rejectionReason ?? 'QUERY_REJECTED');
    this.response = response;
  }

  public static fromInput(input: RejectedResponseInput, statusCode = 422): QueryRejectedError {
    return new QueryRejectedError(buildRejectedResponse(input), statusCode);
  }
}
