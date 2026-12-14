export * from './profile.schema';
export * from './execution.schema';
export * from './dashboard.schema';
export * from './session.schema';

/** Formato padrão de erro devolvido pela API. */
export interface ApiErrorDto {
  error: {
    code: 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'RULE_VIOLATION' | 'INTERNAL';
    message: string;
    details?: unknown;
  };
}
