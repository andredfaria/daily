import { iniciarAmbiente, Ambiente } from './ambiente'

let amb: Ambiente
beforeAll(async () => { amb = await iniciarAmbiente() })
afterAll(async () => { await amb.encerrar() })

async function retratoDoSchema(): Promise<string[]> {
  const [colunas]: any = await amb.pool.query(
    `SELECT TABLE_NAME AS t, COLUMN_NAME AS c, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo
       FROM information_schema.COLUMNS WHERE table_schema = DATABASE() ORDER BY 1, 2`)
  const [indices]: any = await amb.pool.query(
    `SELECT TABLE_NAME AS t, INDEX_NAME AS i, SEQ_IN_INDEX AS n, COLUMN_NAME AS c
       FROM information_schema.STATISTICS WHERE table_schema = DATABASE() ORDER BY 1, 2, 3`)
  return [...colunas, ...indices].map((r: any) => JSON.stringify(r))
}

describe('migrations', () => {
  it('sobem do banco vazio e registram cada uma no migration_log', async () => {
    const [rows]: any = await amb.pool.query('SELECT name FROM migration_log')
    const nomes = rows.map((r: any) => r.name)
    expect(nomes).toContain('003_checklists')
    expect(nomes).toContain('038_reenvio_e_monitor')
  })

  it('rodar de novo não muda nada', async () => {
    const { runMigrations } = await import('../migrate')
    const antes = await retratoDoSchema()
    await runMigrations()
    expect(await retratoDoSchema()).toEqual(antes)
  })

  it('reexecutar a partir de um log perdido não quebra nem altera o schema', async () => {
    const { runMigrations } = await import('../migrate')
    const antes = await retratoDoSchema()
    // Restauração de backup sem o migration_log: as mais novas têm de aceitar o schema pronto.
    await amb.pool.query(`DELETE FROM migration_log WHERE name >= '038'`)
    await runMigrations()
    expect(await retratoDoSchema()).toEqual(antes)
  })

  it('toda tabela com user_id sai em cascata quando o usuário é apagado', async () => {
    const [rows]: any = await amb.pool.query(
      `SELECT c.TABLE_NAME AS t FROM information_schema.COLUMNS c
        WHERE c.table_schema = DATABASE() AND c.COLUMN_NAME = 'user_id'
          AND NOT EXISTS (
            SELECT 1 FROM information_schema.KEY_COLUMN_USAGE k
              JOIN information_schema.REFERENTIAL_CONSTRAINTS r
                ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
             WHERE k.table_schema = c.table_schema AND k.TABLE_NAME = c.TABLE_NAME
               AND k.COLUMN_NAME = 'user_id' AND r.DELETE_RULE = 'CASCADE')`)
    // activity_log é SET NULL e é apagado à mão (apagarNaTransacao);
    // asset_snapshots sai junto com o ativo, pela FK de asset_id.
    expect(rows.map((r: any) => r.t).sort()).toEqual(['activity_log', 'asset_snapshots'])
  })
})
