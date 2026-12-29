// O container roda em UTC: no fuso da máquina, erro de dia só apareceria em produção.
process.env.TZ ??= 'UTC'

/** Testes contra um MySQL de verdade. Ver docs/testes-integracao.md. */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__integracao__/**/*.test.ts'],
  preset: 'ts-jest',
  testTimeout: 60000,
  maxWorkers: 3,
}
