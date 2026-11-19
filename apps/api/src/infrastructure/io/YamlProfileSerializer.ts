import { parse, stringify } from 'yaml';
import type { ProfileContent } from '../../domain';

const HEADER = [
  'BenchCheck — perfil de empresa (formato de intercâmbio).',
  'Seguro para versionar: valores de variáveis secretas NÃO são exportados.',
  'Após importar, preencha os segredos pela interface.',
].map((l) => `# ${l}`);

/** Converte perfis para/de YAML legível, adequado para versionamento em Git. */
export class YamlProfileSerializer {
  serialize(content: ProfileContent): string {
    const doc = {
      schema: 'benchcheck/profile@1',
      name: content.name,
      description: content.description,
      variables: content.variables.map((v) => ({
        key: v.key,
        label: v.label,
        isSecret: v.isSecret,
        value: v.isSecret ? null : v.value,
      })),
      categories: content.categories,
    };
    return `${HEADER.join('\n')}\n${stringify(doc, { lineWidth: 0 })}`;
  }

  /** Retorna o objeto bruto; a validação de formato fica a cargo do contrato (Zod). */
  parse(text: string): unknown {
    const parsed = parse(text) as Record<string, unknown> | null;
    if (parsed && typeof parsed === 'object') {
      const { schema: _schema, ...rest } = parsed;
      return rest;
    }
    return parsed;
  }
}
