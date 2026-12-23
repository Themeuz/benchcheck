/**
 * Fila de gravações: uma transação de escrita por vez dentro do processo.
 *
 * O libSQL abre um pool de conexões. Duas transações de escrita no mesmo arquivo, abertas
 * ao mesmo tempo pelo mesmo processo, travam: a espera do SQLite bloqueia a thread do Node e
 * a primeira nunca chega ao commit (SQLITE_BUSY depois do timeout). Enfileirar as gravações
 * mantém o comportamento do driver anterior (tudo em série) e deixa as leituras livres,
 * já que no modo WAL leitura não espera escrita.
 */
export class WriteQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    // Um erro numa gravação não pode travar as seguintes.
    this.tail = result.catch(() => undefined);
    return result;
  }
}
