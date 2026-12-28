/**
 * Edição do texto do `.env` para a troca da MASTER_KEY. Só manipula texto: quem lê e grava o
 * arquivo é o script. Nenhum valor de chave vai para mensagens de erro.
 */

const lineOf = (name: string) => new RegExp(`^${name}=.*$`, 'm');

export function envValue(text: string, name: string): string {
  return (
    lineOf(name)
      .exec(text)?.[0]
      .slice(name.length + 1)
      .trim() ?? ''
  );
}

function setLine(text: string, name: string, value: string): string {
  const line = `${name}=${value}`;
  if (lineOf(name).test(text)) return text.replace(lineOf(name), () => line);
  // Garante a quebra de linha antes de acrescentar, para não emendar com a última variável.
  return `${text.replace(/\n*$/, '')}\n${line}\n`;
}

/** Começa a troca: a chave atual vira MASTER_KEY_PREVIOUS e `newKey` vira MASTER_KEY. */
export function startKeyRotation(text: string, newKey: string): string {
  const current = envValue(text, 'MASTER_KEY');
  if (!current) throw new Error('MASTER_KEY ausente no .env.');
  if (envValue(text, 'MASTER_KEY_PREVIOUS'))
    throw new Error('Já existe uma troca em andamento (MASTER_KEY_PREVIOUS preenchida).');
  return setLine(setLine(text, 'MASTER_KEY_PREVIOUS', current), 'MASTER_KEY', newKey);
}

/** Termina a troca: tira a MASTER_KEY_PREVIOUS do arquivo. */
export function finishKeyRotation(text: string): string {
  if (!envValue(text, 'MASTER_KEY_PREVIOUS')) throw new Error('Não há troca em andamento.');
  return text.replace(/^MASTER_KEY_PREVIOUS=.*\n?/m, '');
}
