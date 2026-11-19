/**
 * Templates de instruções: `Ingressar no domínio {{domain}}`.
 * Variáveis são definidas por perfil; segredos podem ser mascarados na renderização.
 */
const VARIABLE_REF = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;

export function findVariableReferences(template: string): string[] {
  const keys = new Set<string>();
  for (const match of template.matchAll(VARIABLE_REF)) {
    if (match[1]) keys.add(match[1]);
  }
  return [...keys];
}

export interface TemplateVariable {
  readonly key: string;
  readonly value: string;
  readonly isSecret: boolean;
}

export interface RenderOptions {
  /** Texto usado no lugar de valores secretos. */
  readonly secretMask?: string;
}

export function renderTemplate(
  template: string,
  variables: readonly TemplateVariable[],
  options: RenderOptions = {},
): string {
  const byKey = new Map(variables.map((v) => [v.key, v]));
  const mask = options.secretMask ?? '••••••';
  return template.replace(VARIABLE_REF, (whole, key: string) => {
    const variable = byKey.get(key);
    if (!variable) return whole;
    return variable.isSecret ? mask : variable.value;
  });
}
