import { z } from 'zod';

/** Identificadores que chegam pela URL: tamanho limitado, sem barra nem caractere de controle. */
export const routeId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[\w.-]+$/, 'Identificador inválido.');
