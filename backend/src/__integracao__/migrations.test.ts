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
    expect(nomes).toContain('052_assistente')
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

  it('048 completa lembretes e notas que já existiam, sem perder nenhum', async () => {
    const { runMigrations } = await import('../migrate')
    const u = await amb.criarUsuario()
    await amb.pool.query('ALTER TABLE reminders DROP COLUMN week_days, DROP COLUMN last_sent_at')
    await amb.pool.query('ALTER TABLE notes DROP INDEX idx_notes_dia, DROP COLUMN entry_date')
    await amb.pool.query(
      `INSERT INTO reminders (user_id, text, recurrence, day, time_of_day, next_at) VALUES
        (?, 'único', 'once', NULL, '09:00', ?), (?, 'diário', 'daily', NULL, '08:00', ?),
        (?, 'úteis', 'weekdays', NULL, '08:00', ?), (?, 'terça', 'weekly', 2, '08:00', ?),
        (?, 'dia 10', 'monthly', 10, '08:00', ?)`, ['02T12:00', '02T11:00', '02T11:01', '02T11:02', '10T11:00'].flatMap((q) => [u.id, new Date(`2030-01-${q}:00Z`)]))
    // 01:30 em UTC ainda é o dia anterior em São Paulo.
    await amb.pool.query("INSERT INTO notes (user_id, text, created_at) VALUES (?, 'de ontem à noite', '2026-12-26 01:30:00')", [u.id])
    await amb.pool.query("DELETE FROM migration_log WHERE name = '048_rotina'")
    await runMigrations()

    const { proximos } = (await u.api.get('/lembretes')).data
    expect(proximos.map((l: any) => [l.texto, l.rotulo, l.hora])).toEqual([
      ['diário', 'todo dia', '08:00'], ['úteis', 'dias úteis', '08:01'], ['terça', 'toda terça', '08:02'],
      ['único', '', '09:00'], ['dia 10', 'todo dia 10', '08:00'],
    ])
    const [[nota]]: any = await amb.pool.query('SELECT text, entry_date FROM notes WHERE user_id = ?', [u.id])
    expect(nota).toEqual({ text: 'de ontem à noite', entry_date: '2026-12-25' })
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
