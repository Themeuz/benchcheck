export * from './profile.schema';
export * from './execution.schema';
export * from './dashboard.schema';
export * from './session.schema';
export * from './session.labels';

/** Formato padrão de erro devolvido pela API. */
export interface ApiErrorDto {
  error: {
    code:
      | 'VALIDATION'
      | 'NOT_FOUND'
      | 'CONFLICT'
      | 'RULE_VIOLATION'
      | 'FORBIDDEN'
      | 'UNAUTHENTICATED'
      | 'RATE_LIMITED'
      | 'INTERNAL';
    message: string;
    details?: unknown;
  };
}
