/**
 * Aplica as migrations pendentes no banco configurado (DATABASE_URL do Turso ou o arquivo local).
 * No Vercel o build de produção já faz isto; o comando serve para rodar à mão.
 */
import { loadConfig } from '../src/infrastructure/config/config';
import { openDatabase } from '../src/infrastructure/persistence/database';

const config = loadConfig();
const { close } = await openDatabase({
  url: config.databaseUrl,
  authToken: config.databaseAuthToken,
  migrate: true,
});
close();
console.log('✔ Banco em dia com as migrations.');
