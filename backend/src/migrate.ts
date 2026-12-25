import pool from './db'
import { inferirCategoria } from './services/expenseCategories'
import { diaDoMesNoMes, mesDaData } from './services/recorrenciaContas'

async function addColumnIfNotExists(table: string, column: string, definition: string, after?: string): Promise<void> {
  const [rows]: any = await pool.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [process.env.DB_NAME || 'daily', table, column]
  )
  if (rows[0].cnt > 0) return
  const afterClause = after ? ` AFTER ${after}` : ''
  await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}${afterClause}`)
}

async function dropColumnIfExists(table: string, column: string): Promise<void> {
  const [rows]: any = await pool.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [process.env.DB_NAME || 'daily', table, column]
  )
  if (rows[0].cnt === 0) return
  await pool.query(`ALTER TABLE ${table} DROP COLUMN ${column}`)
}

async function dropIndexIfExists(table: string, index: string): Promise<void> {
  const [rows]: any = await pool.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
    [process.env.DB_NAME || 'daily', table, index]
  )
  if (rows[0].cnt === 0) return
  await pool.query(`ALTER TABLE ${table} DROP INDEX ${index}`)
}

async function addIndexIfNotExists(table: string, index: string, columns: string): Promise<void> {
  const [rows]: any = await pool.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
    [process.env.DB_NAME || 'daily', table, index]
  )
  if (rows[0].cnt > 0) return
  await pool.query(`ALTER TABLE ${table} ADD INDEX ${index} (${columns})`)
}

function splitStatements(sql: string): string[] {
  return sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--'))
}

type SqlMigration = { name: string; statements: string[] }
type JsMigration = { name: string; run: () => Promise<void> }
type Migration = SqlMigration | JsMigration

const MIGRATIONS: Migration[] = [
  {
    name: '003_checklists',
    statements: splitStatements(`
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS checklists (
  id          CHAR(36)         NOT NULL DEFAULT (UUID()),
  user_id     CHAR(36)         NOT NULL,
  name        VARCHAR(100)     NOT NULL DEFAULT 'Checklist Diário',
  send_time   TINYINT UNSIGNED NOT NULL DEFAULT 9,
  timezone    VARCHAR(50)      NOT NULL DEFAULT 'America/Sao_Paulo',
  is_active   BOOLEAN          NOT NULL DEFAULT TRUE,
  created_at  DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_checklists_user (user_id),
  KEY idx_checklists_send (send_time, is_active),
  CONSTRAINT fk_checklists_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS checklist_items (
  id           CHAR(36)         NOT NULL DEFAULT (UUID()),
  checklist_id CHAR(36)         NOT NULL,
  text         VARCHAR(255)     NOT NULL,
  sort_order   TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at   DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_items_checklist (checklist_id),
  CONSTRAINT fk_items_checklist FOREIGN KEY (checklist_id) REFERENCES checklists(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS checklist_daily_polls (
  id                  CHAR(36)         NOT NULL DEFAULT (UUID()),
  checklist_id        CHAR(36)         NOT NULL,
  user_id             CHAR(36)         NOT NULL,
  poll_date           DATE             NOT NULL,
  waha_poll_id        VARCHAR(255)     DEFAULT NULL,
  selected_options    JSON             DEFAULT NULL,
  completed_count     TINYINT UNSIGNED DEFAULT 0,
  total_count         TINYINT UNSIGNED DEFAULT 0,
  completion_pct      DECIMAL(5,2)     DEFAULT 0.00,
  last_vote_timestamp BIGINT           DEFAULT NULL,
  status              ENUM('pending','sent','completed') NOT NULL DEFAULT 'pending',
  created_at          DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_daily_poll (checklist_id, poll_date),
  KEY idx_daily_polls_user_date (user_id, poll_date),
  KEY idx_daily_polls_waha (waha_poll_id),
  CONSTRAINT fk_daily_polls_checklist FOREIGN KEY (checklist_id) REFERENCES checklists(id) ON DELETE CASCADE,
  CONSTRAINT fk_daily_polls_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
`),
  },
  {
    name: '004_merge_duplicate_phones',
    run: async () => {
      const [pairs]: any = await pool.query(`
        SELECT
          u13.id          AS id13,
          u13.whatsapp_number AS num13,
          u13.created_at  AS created13,
          u12.id          AS id12,
          u12.whatsapp_number AS num12,
          u12.created_at  AS created12
        FROM users u13
        JOIN users u12 ON (
          CHAR_LENGTH(u13.whatsapp_number) = 13
          AND CHAR_LENGTH(u12.whatsapp_number) = 12
          AND CONCAT(SUBSTRING(u13.whatsapp_number, 1, 4), SUBSTRING(u13.whatsapp_number, 6)) = u12.whatsapp_number
        )
      `)

      for (const pair of pairs) {
        const olderIsThe13 = new Date(pair.created13) <= new Date(pair.created12)
        const keepId  = olderIsThe13 ? pair.id13  : pair.id12
        const keepNum = olderIsThe13 ? pair.num13 : pair.num12
        const dropId  = olderIsThe13 ? pair.id12  : pair.id13
        const dropNum = olderIsThe13 ? pair.num12 : pair.num13

        const conn = await pool.getConnection()
        try {
          await conn.beginTransaction()

          // Se ambos tiverem checklist, remove o do duplicado antes (unique key)
          const [clRows]: any = await conn.query(
            `SELECT COUNT(*) AS cnt FROM checklists WHERE user_id IN (?, ?)`,
            [keepId, dropId]
          )
          if (clRows[0].cnt === 2) {
            await conn.query(`DELETE FROM checklists WHERE user_id = ?`, [dropId])
            console.warn(`[migrate] aviso: historico de checklist_daily_polls de ${dropNum} descartado (conflito de checklist unico)`)
          }

          // notifications nao tem user_id — segue via bills → bill_occurrences → notifications
          await conn.query(`UPDATE bills                 SET user_id      = ? WHERE user_id      = ?`, [keepId,  dropId])
          await conn.query(`UPDATE checklists            SET user_id      = ? WHERE user_id      = ?`, [keepId,  dropId])
          await conn.query(`UPDATE checklist_daily_polls SET user_id      = ? WHERE user_id      = ?`, [keepId,  dropId])
          await conn.query(`UPDATE otp_codes             SET phone_number = ? WHERE phone_number = ?`, [keepNum, dropNum])
          await conn.query(`DELETE FROM users WHERE id = ?`, [dropId])

          await conn.commit()
          console.log(`[migrate] mesclado ${dropNum} → ${keepNum}`)
        } catch (err) {
          await conn.rollback()
          throw err
        } finally {
          conn.release()
        }
      }

      console.log(`[migrate] 004: ${pairs.length} par(es) processado(s)`)
    },
  },
  {
    name: '005_notifications_status_processing',
    statements: splitStatements(`
ALTER TABLE notifications
  MODIFY COLUMN status ENUM('scheduled','processing','sent','failed','skipped') NOT NULL DEFAULT 'scheduled'
`),
  },
  {
    name: '006_bills_category',
    run: async () => {
      await addColumnIfNotExists('bills', 'category', 'VARCHAR(50) DEFAULT NULL', 'name')
    },
  },
  {
    name: '007_users_summary_budget',
    run: async () => {
      await addColumnIfNotExists('users', 'summary_enabled', 'BOOLEAN NOT NULL DEFAULT FALSE', 'whatsapp_alerts_enabled')
      await addColumnIfNotExists('users', 'summary_day_of_week', 'TINYINT UNSIGNED DEFAULT 1', 'summary_enabled')
      await addColumnIfNotExists('users', 'monthly_budget_limit', 'DECIMAL(10,2) DEFAULT NULL', 'summary_day_of_week')
    },
  },
  {
    name: '008_checklists_multi',
    run: async () => {
      // A FK fk_checklists_user depende de um indice em user_id; no MySQL 8 o unico
      // indice e o uq_checklists_user, entao precisamos criar um indice nao-unico
      // substituto ANTES de dropar o unico (senao: "needed in a foreign key constraint").
      await addIndexIfNotExists('checklists', 'idx_checklists_user', 'user_id')
      await dropIndexIfExists('checklists', 'uq_checklists_user')
      await addColumnIfNotExists('checklists', 'recurrence_type', "ENUM('daily','weekdays','custom') NOT NULL DEFAULT 'daily'", 'send_time')
      await addColumnIfNotExists('checklists', 'recurrence_days', 'JSON DEFAULT NULL', 'recurrence_type')
    },
  },
  {
    name: '009_users_onboarding',
    run: async () => {
      await addColumnIfNotExists('users', 'onboarding_completed', 'BOOLEAN NOT NULL DEFAULT FALSE', 'is_active')
    },
  },
  {
    name: '010_remove_payment_fields',
    run: async () => {
      await dropIndexIfExists('bill_occurrences', 'idx_occ_status_due')
      await dropColumnIfExists('bill_occurrences', 'status')
      await dropColumnIfExists('bill_occurrences', 'paid_at')
      await dropColumnIfExists('bill_occurrences', 'confirmation_source')
    },
  },
  {
    name: '011_users_monthly_summary',
    run: async () => {
      await addColumnIfNotExists('users', 'monthly_summary_enabled', 'BOOLEAN NOT NULL DEFAULT TRUE', 'summary_day_of_week')
    },
  },
  {
    name: '012_checklists_consecutive_misses',
    run: async () => {
      await addColumnIfNotExists('checklists', 'consecutive_misses', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0', 'is_active')
    },
  },
  {
    name: '013_checklists_last_miss_poll_date',
    run: async () => {
      await addColumnIfNotExists('checklists', 'last_miss_poll_date', 'DATE DEFAULT NULL', 'consecutive_misses')
    },
  },
  {
    name: '014_assets',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS assets (
  id                  CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id             CHAR(36)      NOT NULL,
  ticker              VARCHAR(20)   NOT NULL,
  kind                ENUM('stock','fii','crypto') NOT NULL DEFAULT 'stock',
  quantity            DECIMAL(18,8) NOT NULL DEFAULT 0,
  avg_price           DECIMAL(18,8) NOT NULL DEFAULT 0,
  target_price        DECIMAL(18,8) DEFAULT NULL,
  stop_price          DECIMAL(18,8) DEFAULT NULL,
  target_triggered_at DATETIME      DEFAULT NULL,
  stop_triggered_at   DATETIME      DEFAULT NULL,
  last_price          DECIMAL(18,8) DEFAULT NULL,
  last_quote_at       DATETIME      DEFAULT NULL,
  is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_ticker (user_id, ticker),
  KEY idx_assets_user_active (user_id, is_active),
  CONSTRAINT fk_assets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    name: '015_users_asset_alerts',
    run: async () => {
      await addColumnIfNotExists('users', 'asset_alerts_enabled', 'BOOLEAN NOT NULL DEFAULT TRUE')
      await addColumnIfNotExists('users', 'asset_alert_hour', 'TINYINT UNSIGNED NOT NULL DEFAULT 11', 'asset_alerts_enabled')
    },
  },
  {
    name: '016_asset_snapshots',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS asset_snapshots (
  id            CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id       CHAR(36)      NOT NULL,
  asset_id      CHAR(36)      NOT NULL,
  snapshot_date DATE          NOT NULL,
  price         DECIMAL(18,8) NOT NULL,
  quantity      DECIMAL(18,8) NOT NULL,
  avg_price     DECIMAL(18,8) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_asset_date (asset_id, snapshot_date),
  KEY idx_user_date (user_id, snapshot_date),
  CONSTRAINT fk_snapshot_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    name: '017_message_claims',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS message_claims (
  id         CHAR(36)    NOT NULL DEFAULT (UUID()),
  user_id    CHAR(36)    NOT NULL,
  kind       VARCHAR(40) NOT NULL,
  ref_key    VARCHAR(60) NOT NULL,
  claimed_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_message_claim (user_id, kind, ref_key),
  KEY idx_claim_claimed_at (claimed_at),
  CONSTRAINT fk_claim_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    // A coluna nasceu com ENUM('monthly','weekly','once') no 001_create_schema, mas
    // a tela, a validação do POST /api/bills e o occurrenceGenerator já tratam
    // quinzenal, trimestral, semestral e anual. Num banco criado do zero, salvar
    // "Trimestral" batia em ER_DATA_TRUNCATED e virava 500.
    name: '018_bills_recurrence_types',
    statements: splitStatements(`
ALTER TABLE bills
  MODIFY COLUMN recurrence_type
    ENUM('monthly','weekly','once','biweekly','quarterly','semiannual','annual') NOT NULL
    `),
  },
  {
    // Gasto avulso do dia a dia (mercado, café), anotado pelo /gasto do WhatsApp
    // ou pelo app. Fica fora de bills: não tem recorrência nem lembrete.
    name: '019_expenses',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS expenses (
  id          CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id     CHAR(36)      NOT NULL,
  amount      DECIMAL(10,2) NOT NULL,
  description VARCHAR(120)  NOT NULL,
  spent_on    DATE          NOT NULL,
  source      ENUM('whatsapp','app') NOT NULL DEFAULT 'app',
  message_ref VARCHAR(40)   DEFAULT NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_expenses_user_date (user_id, spent_on),
  UNIQUE KEY uk_expenses_message (user_id, message_ref),
  CONSTRAINT fk_expenses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    // Itens marcados por /marcar. Ficam separados de selected_options porque o
    // voto da enquete chega com a seleção inteira e sobrescreveria a marcação.
    name: '020_checklist_polls_command_marked',
    run: async () => {
      await addColumnIfNotExists('checklist_daily_polls', 'command_marked', 'JSON DEFAULT NULL', 'selected_options')
    },
  },
  {
    // Categoria do gasto avulso. Os que já existem recebem a deduzida pela
    // descrição, a mesma regra do /gasto.
    name: '021_expenses_category',
    run: async () => {
      await addColumnIfNotExists('expenses', 'category', "VARCHAR(30) NOT NULL DEFAULT 'outro'", 'description')
      const [rows]: any = await pool.query('SELECT id, description FROM expenses')
      for (const r of rows) {
        const categoria = inferirCategoria(r.description)
        if (categoria !== 'outro') {
          await pool.query('UPDATE expenses SET category = ? WHERE id = ?', [categoria, r.id])
        }
      }
      console.log(`[migrate] 021: ${rows.length} gasto(s) categorizado(s)`)
    },
  },
  {
    // Categorias de gasto do usuário. base_key preenchido = ajuste numa padrão
    // (nome, ícone, oculta); vazio = categoria criada por ele, cuja chave em
    // expenses.category é o id — daí o VARCHAR(36).
    name: '022_expense_categories',
    statements: splitStatements(`
ALTER TABLE expenses MODIFY COLUMN category VARCHAR(36) NOT NULL DEFAULT 'outro';
CREATE TABLE IF NOT EXISTS expense_categories (
  id         CHAR(36)    NOT NULL DEFAULT (UUID()),
  user_id    CHAR(36)    NOT NULL,
  base_key   VARCHAR(30) DEFAULT NULL,
  name       VARCHAR(30) NOT NULL,
  icon       VARCHAR(40) NOT NULL,
  hidden     BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_expense_cat_base (user_id, base_key),
  KEY idx_expense_cat_user (user_id),
  CONSTRAINT fk_expense_cat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    // Um registro por tick horário executado. Se o container estava fora no
    // minuto 0, o boot vê que a hora não rodou e roda — sem isso o tick sumia.
    name: '023_scheduler_ticks',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS scheduler_ticks (
  tick_key VARCHAR(13) NOT NULL,
  ran_at   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tick_key),
  KEY idx_tick_ran_at (ran_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    // Sessão por dispositivo, no lugar do JWT de 30 dias: prazo de 90 dias sem
    // uso renovado a cada acesso, e revogável (sair, encerrar outro aparelho).
    // Guarda o hash do token, nunca o token.
    name: '024_sessions',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS sessions (
  id           CHAR(36)     NOT NULL DEFAULT (UUID()),
  user_id      CHAR(36)     NOT NULL,
  token_hash   CHAR(64)     NOT NULL,
  user_agent   VARCHAR(255) NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at   DATETIME     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_sessions_token (token_hash),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `),
  },
  {
    // Conta fixa x variável: na variável (luz, água) bills.amount é estimativa e
    // o valor real de cada mês vai na ocorrência, marcada com amount_is_actual.
    // Gastos ganham limite próprio: monthly_budget_limit passa a ser só de contas.
    name: '025_bills_fixed_expense_budget',
    run: async () => {
      await addColumnIfNotExists('bills', 'is_fixed', 'BOOLEAN NOT NULL DEFAULT TRUE', 'amount')
      await addColumnIfNotExists('bill_occurrences', 'amount_is_actual', 'BOOLEAN NOT NULL DEFAULT FALSE', 'amount')
      await addColumnIfNotExists('users', 'monthly_expense_budget_limit', 'DECIMAL(10,2) DEFAULT NULL', 'monthly_budget_limit')
    },
  },
  {
    // Contas passam a usar as categorias dos gastos (services/expenseCategories.ts).
    // Assinaturas, serviços, educação, saúde, transporte, alimentação e outro têm
    // a mesma chave nas duas listas; só "moradia" muda, para "casa". A coluna
    // cresce para caber o id de categoria criada pelo usuário.
    name: '026_unificar_categorias',
    statements: splitStatements(`
ALTER TABLE bills MODIFY COLUMN category VARCHAR(36) DEFAULT NULL;
UPDATE bills SET category = 'casa' WHERE category = 'moradia'
    `),
  },
  {
    // Pagamento de conta: paga = paid_at preenchido. paid_source diz se foi
    // marcada pelo app ou pelo /paguei do WhatsApp.
    name: '027_pagamento_ocorrencia',
    run: async () => {
      await addColumnIfNotExists('bill_occurrences', 'paid_at', 'DATETIME NULL', 'amount_is_actual')
      await addColumnIfNotExists('bill_occurrences', 'paid_source', "ENUM('app','whatsapp') NULL", 'paid_at')
    },
  },
  {
    // Registro de cada pagamento, com nome, categoria e valor da conta no
    // momento em que foi paga. A ocorrência sozinha não serve de histórico:
    // apagar a conta leva as ocorrências junto (CASCADE), trocar a data apaga
    // as futuras e mudar o valor da fixa reescreve as futuras. Aqui a ligação
    // com conta e ocorrência vira NULL e o pagamento continua no fechamento.
    // O INSERT final traz o que já estava pago antes da tabela existir.
    name: '028_bill_payments',
    statements: splitStatements(`
CREATE TABLE IF NOT EXISTS bill_payments (
  id            CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id       CHAR(36)      NOT NULL,
  occurrence_id CHAR(36)      NULL,
  bill_id       CHAR(36)      NULL,
  bill_name     VARCHAR(255)  NOT NULL,
  category      VARCHAR(36)   NOT NULL DEFAULT 'outro',
  due_date      DATE          NOT NULL,
  amount        DECIMAL(10,2) NOT NULL,
  paid_at       DATETIME      NOT NULL,
  source        ENUM('app','whatsapp') NOT NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_payment_occurrence (occurrence_id),
  KEY idx_payment_user_due (user_id, due_date),
  CONSTRAINT fk_payment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_payment_occurrence FOREIGN KEY (occurrence_id) REFERENCES bill_occurrences(id) ON DELETE SET NULL,
  CONSTRAINT fk_payment_bill FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO bill_payments (user_id, occurrence_id, bill_id, bill_name, category, due_date, amount, paid_at, source)
SELECT b.user_id, o.id, b.id, b.name, COALESCE(b.category, 'outro'), o.due_date, o.amount, o.paid_at, COALESCE(o.paid_source, 'app')
  FROM bill_occurrences o
  JOIN bills b ON b.id = o.bill_id
 WHERE o.paid_at IS NOT NULL
    `),
  },
  {
    // Meta de gasto por fim de semana (quinta a domingo). Só acompanhamento na
    // página de Gastos, sem alerta no WhatsApp.
    name: '029_weekend_expense_goal',
    run: async () => {
      await addColumnIfNotExists('users', 'weekend_expense_goal', 'DECIMAL(10,2) DEFAULT NULL', 'monthly_expense_budget_limit')
    },
  },
  {
    // A meta semanal ganha dias escolhidos (0=domingo; padrão quinta a domingo,
    // podendo virar a semana, ex.: sexta a segunda). expense_goals guarda metas
    // avulsas por período (viagem, feriado), com o total gasto somado na leitura.
    name: '030_expense_goals',
    run: async () => {
      await addColumnIfNotExists('users', 'weekend_goal_start_dow', 'TINYINT NOT NULL DEFAULT 4', 'weekend_expense_goal')
      await addColumnIfNotExists('users', 'weekend_goal_end_dow', 'TINYINT NOT NULL DEFAULT 0', 'weekend_goal_start_dow')
      await pool.query(`
CREATE TABLE IF NOT EXISTS expense_goals (
  id          CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id     CHAR(36)      NOT NULL,
  name        VARCHAR(60)   NOT NULL,
  start_date  DATE          NOT NULL,
  end_date    DATE          NOT NULL,
  amount      DECIMAL(10,2) NOT NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_goal_user_start (user_id, start_date),
  CONSTRAINT fk_goal_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Painel de administrador: users.is_admin e o log de atividade (retenção de 90 dias).
    name: '031_admin_activity_log',
    run: async () => {
      await addColumnIfNotExists('users', 'is_admin', 'BOOLEAN NOT NULL DEFAULT FALSE')
      await pool.query(
        `UPDATE users SET is_admin = TRUE WHERE whatsapp_number IN ('553591404064','5535991404064')`
      )
      await pool.query(`
CREATE TABLE IF NOT EXISTS activity_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     CHAR(36)     NULL,
  kind        VARCHAR(30)  NOT NULL,
  status      ENUM('ok','falha','ignorado') NOT NULL DEFAULT 'ok',
  ref         VARCHAR(60)  NULL,
  detail      TEXT         NULL,
  error       TEXT         NULL,
  meta        JSON         NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_created (created_at),
  KEY idx_activity_user_time (user_id, created_at),
  KEY idx_activity_kind_time (kind, created_at),
  KEY idx_activity_status_time (status, created_at),
  CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Conta parcelada: repete N vezes e se desativa sozinha. NULL = sem fim.
    name: '032_bill_installments',
    run: async () => {
      await addColumnIfNotExists('bills', 'installments', 'TINYINT UNSIGNED NULL DEFAULT NULL', 'recurrence_day_of_week')
    },
  },
  {
    // Compra registrada na aba Compras: é um gasto comum (entra no total e no
    // Dia a dia) marcado como 'purchase', com link do produto e observações.
    // Os gastos existentes e os do /gasto continuam 'expense' (default).
    name: '033_expenses_purchase',
    run: async () => {
      await addColumnIfNotExists('expenses', 'kind', "ENUM('expense','purchase') NOT NULL DEFAULT 'expense'", 'source')
      await addColumnIfNotExists('expenses', 'product_url', 'VARCHAR(500) DEFAULT NULL', 'kind')
      await addColumnIfNotExists('expenses', 'notes', 'VARCHAR(255) DEFAULT NULL', 'product_url')
    },
  },
  {
    // Cada meta (item do checklist) pode ter os próprios dias. `inherit` segue a
    // recorrência do checklist; `daily`, `weekdays` e `custom` valem por si.
    name: '034_checklist_items_recurrence',
    run: async () => {
      await addColumnIfNotExists(
        'checklist_items',
        'recurrence_type',
        "ENUM('inherit','daily','weekdays','custom') NOT NULL DEFAULT 'inherit'",
        'text',
      )
      await addColumnIfNotExists('checklist_items', 'recurrence_days', 'JSON DEFAULT NULL', 'recurrence_type')
    },
  },
  {
    // Itens que realmente foram enviados em cada enquete. É a fonte para
    // estatísticas, heatmap e /marcar: sem isso, uma meta de seg/qua/sex
    // apareceria como "não marcada" nos outros dias. NULL = enquete antiga,
    // quando todas as metas do checklist eram enviadas — vale "todos os itens".
    name: '035_checklist_polls_items',
    run: async () => {
      await addColumnIfNotExists('checklist_daily_polls', 'poll_items', 'JSON DEFAULT NULL', 'selected_options')
    },
  },
  {
    // Atalho do iPhone (app Atalhos, que vira widget na tela de início): lança
    // gasto com um token próprio, que só serve para POST /api/atalho/*. Fica
    // separado de `sessions` para não expirar em 90 dias nem dar acesso ao resto
    // da API. Como na sessão, o banco guarda só o hash.
    name: '036_atalho_tokens',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS atalho_tokens (
  id           CHAR(36)     NOT NULL DEFAULT (UUID()),
  user_id      CHAR(36)     NOT NULL,
  name         VARCHAR(60)  NOT NULL,
  token_hash   CHAR(64)     NOT NULL,
  token_inicio VARCHAR(12)  NOT NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME     DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_atalho_tokens_hash (token_hash),
  KEY idx_atalho_tokens_user (user_id),
  CONSTRAINT fk_atalho_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      await pool.query(
        `ALTER TABLE expenses MODIFY source ENUM('whatsapp','app','atalho') NOT NULL DEFAULT 'app'`,
      )
    },
  },
  {
    // Repara ocorrências duplicadas no mesmo mês para contas que não são
    // semanal/quinzenal (no máximo uma paga e uma ocorrência por mês). Idempotente:
    // só age em grupos (bill_id + mês) com mais de uma ocorrência e roda em
    // transação. Remove os excedentes (notificações caem por CASCADE), apaga os
    // bill_payments vinculados ao grupo e recria um único registro para a
    // ocorrência canônica paga.
    name: '037_reparo_ocorrencias_mes',
    run: async () => {
      const conn = await pool.getConnection()
      try {
        await conn.beginTransaction()

        const [contas]: any = await conn.query(
          `SELECT b.id, b.user_id, b.name, COALESCE(b.category, 'outro') AS category,
                  b.is_fixed, b.recurrence_type, b.recurrence_day_of_month,
                  DATE_FORMAT(b.due_date, '%Y-%m-%d') AS due_date_conta
             FROM bills b
            WHERE b.recurrence_type NOT IN ('weekly','biweekly')`
        )
        const [ocorrencias]: any = await conn.query(
          `SELECT o.id, o.bill_id,
                  DATE_FORMAT(o.due_date, '%Y-%m-%d') AS due_date,
                  DATE_FORMAT(o.due_date, '%Y-%m') AS mes,
                  o.amount, o.amount_is_actual, o.paid_at, o.paid_source
             FROM bill_occurrences o
             JOIN bills b ON b.id = o.bill_id
            WHERE b.recurrence_type NOT IN ('weekly','biweekly')
            ORDER BY o.due_date ASC, o.created_at ASC, o.id ASC`
        )

        const porConta = new Map<string, any[]>()
        for (const o of ocorrencias) {
          const lista = porConta.get(o.bill_id) ?? []
          lista.push(o)
          porConta.set(o.bill_id, lista)
        }

        const comoData = (v: any): Date | null => {
          if (v == null) return null
          const d = v instanceof Date ? v : new Date(v)
          return Number.isNaN(d.getTime()) ? null : d
        }
        // Conta que já foi semanal/quinzenal e virou mensal pode ter várias
        // pagas legítimas no mês. Cadência de 7/14 dias entre elas é histórico
        // real: não apagar (só loga para conferência manual).
        const pareceHistoricoSemanalOuQuinzenal = (datasPagas: string[]): boolean => {
          if (datasPagas.length < 2) return false
          const ordenadas = [...datasPagas].sort()
          return ordenadas.slice(1).every((d, i) => {
            const a = Date.parse(`${ordenadas[i]}T00:00:00Z`)
            const b = Date.parse(`${d}T00:00:00Z`)
            const dias = Math.round((b - a) / 86_400_000)
            return dias === 7 || dias === 14
          })
        }

        const contasCorrigidas = new Set<string>()
        let gruposCorrigidos = 0
        const agora = new Date()

        for (const conta of contas) {
          const lista = porConta.get(conta.id) ?? []
          const porMes = new Map<string, any[]>()
          for (const o of lista) {
            const m = o.mes ?? mesDaData(o.due_date)
            const g = porMes.get(m) ?? []
            g.push(o)
            porMes.set(m, g)
          }
          const variavel = !Number(conta.is_fixed)

          for (const [mes, grupo] of porMes) {
            if (grupo.length <= 1) continue
            const ids = grupo.map((o) => o.id as string)

            const [pagamentos]: any = await conn.query(
              `SELECT id, occurrence_id, paid_at, source, amount, created_at
                 FROM bill_payments
                WHERE occurrence_id IN (?)
                ORDER BY paid_at ASC, created_at ASC, id ASC`,
              [ids]
            )

            const pairados = grupo
              .filter((o) => o.paid_at != null)
              .sort((a, b) => {
                const ta = comoData(a.paid_at)?.getTime() ?? Infinity
                const tb = comoData(b.paid_at)?.getTime() ?? Infinity
                if (ta !== tb) return ta - tb
                return String(a.due_date).localeCompare(String(b.due_date))
              })

            if (pareceHistoricoSemanalOuQuinzenal(
              pairados.map((o) => String(o.due_date).slice(0, 10)),
            )) {
              console.warn(
                `[migrate] 037_reparo_ocorrencias_mes: pulando ${conta.name} ${mes} ` +
                `(parece histórico semanal/quinzenal com ${pairados.length} pagamentos)`,
              )
              continue
            }

            // Pagamento mais antigo do grupo: prioriza bill_payments; cai para a
            // ocorrência paga mais antiga se a tabela estiver sem o registro.
            let maisAntigo: { paid_at: Date; source: string; amount: number } | null = null
            if (pagamentos.length) {
              const d = comoData(pagamentos[0].paid_at)
              if (d) {
                maisAntigo = {
                  paid_at: d,
                  source: pagamentos[0].source ?? 'app',
                  amount: Number(pagamentos[0].amount),
                }
              }
            } else if (pairados.length) {
              const d = comoData(pairados[0].paid_at)
              if (d) {
                maisAntigo = {
                  paid_at: d,
                  source: pairados[0].paid_source ?? 'app',
                  amount: Number(pairados[0].amount),
                }
              }
            }

            const casaDiaAtual = (o: any): boolean => {
              if (conta.recurrence_type === 'once') {
                return conta.due_date_conta != null &&
                  String(o.due_date) === String(conta.due_date_conta)
              }
              if (conta.recurrence_day_of_month == null) return false
              const dia = diaDoMesNoMes(Number(conta.recurrence_day_of_month), mes)
              return Number(String(o.due_date).slice(8, 10)) === dia
            }

            const abertas = grupo.filter((o) => o.paid_at == null)
            const abertaAtual = abertas.find(casaDiaAtual) ?? null
            const pagaAtual = pairados.find(casaDiaAtual) ?? null

            let canonica: any
            let pagarCanonica: { paid_at: Date; source: string; amount: number } | null = null

            if (abertaAtual && maisAntigo) {
              // Mantém a ocorrência atual em aberto como canônica paga, usando o
              // pagamento mais antigo do grupo (caso NUBANK: 22/12 vira paga).
              canonica = abertaAtual
              pagarCanonica = maisAntigo
            } else if (pagaAtual ?? pairados[0]) {
              canonica = pagaAtual ?? pairados[0]
            } else if (maisAntigo && abertas.length) {
              // Pagamento sem ocorrência paga (dado inconsistente): aplica na
              // ocorrência que casa com o dia atual ou na mais recente.
              const escolhida = abertaAtual ?? [...abertas].sort((a, b) =>
                String(b.due_date).localeCompare(String(a.due_date))
              )[0]
              canonica = escolhida
              pagarCanonica = maisAntigo
            } else {
              // Grupo sem pagamento: mantém a que casa com o dia atual ou a mais recente.
              canonica = abertaAtual ?? [...grupo].sort((a, b) =>
                String(b.due_date).localeCompare(String(a.due_date))
              )[0]
            }

            if (pagarCanonica) {
              // Se a ocorrência atual já tem valor real digitado (variável), ele
              // é mais confiável do que o valor da ocorrência antiga duplicada.
              const preservarValorAtual = variavel && Number(canonica.amount_is_actual) === 1
              const amountCanonica = preservarValorAtual
                ? Number(canonica.amount)
                : pagarCanonica.amount
              const isActualCanonica = variavel ? 1 : Number(canonica.amount_is_actual)
              await conn.query(
                `UPDATE bill_occurrences
                    SET paid_at = ?, paid_source = ?, amount = ?,
                        amount_is_actual = ?, updated_at = ?
                  WHERE id = ?`,
                [pagarCanonica.paid_at, pagarCanonica.source, amountCanonica,
                 isActualCanonica, agora, canonica.id]
              )
              canonica = {
                ...canonica,
                paid_at: pagarCanonica.paid_at,
                paid_source: pagarCanonica.source,
                amount: amountCanonica,
                amount_is_actual: isActualCanonica,
              }
              await conn.query(
                `UPDATE notifications SET status = 'skipped', updated_at = ?
                  WHERE bill_occurrence_id = ? AND status = 'scheduled'`,
                [agora, canonica.id]
              )
            }

            const restantes = ids.filter((id) => id !== canonica.id)
            await conn.query('DELETE FROM bill_payments WHERE occurrence_id IN (?)', [ids])
            if (restantes.length) {
              await conn.query('DELETE FROM bill_occurrences WHERE id IN (?)', [restantes])
            }
            if (canonica.paid_at != null) {
              await conn.query(
                `INSERT INTO bill_payments
                   (user_id, occurrence_id, bill_id, bill_name, category, due_date, amount, paid_at, source)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  conta.user_id,
                  canonica.id,
                  conta.id,
                  conta.name,
                  conta.category ?? 'outro',
                  String(canonica.due_date).slice(0, 10),
                  Number(canonica.amount),
                  comoData(canonica.paid_at) ?? canonica.paid_at,
                  canonica.paid_source ?? 'app',
                ]
              )
            }

            contasCorrigidas.add(conta.id)
            gruposCorrigidos++
          }
        }

        await conn.commit()
        console.log(
          `[migrate] 037_reparo_ocorrencias_mes: ${contasCorrigidas.size} conta(s), ` +
          `${gruposCorrigidos} grupo(s) corrigido(s)`
        )
        if (gruposCorrigidos > 0) {
          console.log(`[migrate] contas corrigidas: ${[...contasCorrigidas].join(', ')}`)
        }
      } catch (err) {
        await conn.rollback().catch(() => {})
        throw err
      } finally {
        conn.release()
      }
    },
  },
  {
    // Último registro feito pelo WhatsApp, para o /desfazer. Uma linha por usuário.
    name: '038_whatsapp_last_actions',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS whatsapp_last_actions (
  user_id    CHAR(36)    NOT NULL,
  kind       VARCHAR(20) NOT NULL,
  ref_id     CHAR(36)    NOT NULL,
  meta       JSON        DEFAULT NULL,
  created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  undone_at  DATETIME    DEFAULT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_last_action_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Hora do lembrete do que falta no checklist (São Paulo). NULL = desligado.
    name: '039_checklists_reminder_hour',
    run: async () => {
      await addColumnIfNotExists('checklists', 'reminder_hour', 'TINYINT UNSIGNED NULL DEFAULT NULL', 'send_time')
    },
  },
  {
    // Diário rápido: /nota no WhatsApp e aba Notas.
    name: '040_notes',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS notes (
  id          CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id     CHAR(36)      NOT NULL,
  text        VARCHAR(2000) NOT NULL,
  source      ENUM('app','whatsapp') NOT NULL DEFAULT 'app',
  message_ref VARCHAR(40)   DEFAULT NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notes_user_created (user_id, created_at),
  UNIQUE KEY uk_notes_message (user_id, message_ref),
  CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Link da agenda de vencimentos (ICS), um por usuário. Só o hash do token.
    name: '041_calendar_feeds',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS calendar_feeds (
  user_id      CHAR(36) NOT NULL,
  token_hash   CHAR(64) NOT NULL,
  show_amount  BOOLEAN  NOT NULL DEFAULT FALSE,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME DEFAULT NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uk_calendar_feeds_hash (token_hash),
  CONSTRAINT fk_calendar_feeds_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Lembretes livres (/lembrar). next_at é o instante; day e time_of_day são de São Paulo.
    name: '042_reminders',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS reminders (
  id          CHAR(36)     NOT NULL DEFAULT (UUID()),
  user_id     CHAR(36)     NOT NULL,
  text        VARCHAR(300) NOT NULL,
  recurrence  ENUM('once','daily','weekdays','weekly','monthly') NOT NULL DEFAULT 'once',
  day         TINYINT UNSIGNED DEFAULT NULL,
  time_of_day CHAR(5)      NOT NULL,
  next_at     DATETIME     NOT NULL,
  status      ENUM('active','sent','failed','canceled') NOT NULL DEFAULT 'active',
  source      ENUM('app','whatsapp') NOT NULL DEFAULT 'app',
  message_ref VARCHAR(40)  DEFAULT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reminders_due (status, next_at),
  UNIQUE KEY uk_reminders_message (user_id, message_ref),
  CONSTRAINT fk_reminders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Medidas (/registrar): água, peso, sono e as criadas pelo usuário.
    name: '043_metrics',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS metrics (
  id         CHAR(36)      NOT NULL DEFAULT (UUID()),
  user_id    CHAR(36)      NOT NULL,
  name       VARCHAR(40)   NOT NULL,
  unit       VARCHAR(15)   NOT NULL DEFAULT '',
  mode       ENUM('sum','last') NOT NULL,
  goal       DECIMAL(12,2) DEFAULT NULL,
  created_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_metrics_name (user_id, name),
  CONSTRAINT fk_metrics_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      await pool.query(`
CREATE TABLE IF NOT EXISTS metric_entries (
  id          CHAR(36)      NOT NULL DEFAULT (UUID()),
  metric_id   CHAR(36)      NOT NULL,
  user_id     CHAR(36)      NOT NULL,
  value       DECIMAL(12,2) NOT NULL,
  entry_date  DATE          NOT NULL,
  source      ENUM('app','whatsapp') NOT NULL DEFAULT 'app',
  message_ref VARCHAR(40)   DEFAULT NULL,
  created_at  DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_metric_entries_dia (user_id, entry_date),
  KEY idx_metric_entries_metric (metric_id, entry_date),
  UNIQUE KEY uk_metric_entries_message (user_id, message_ref),
  CONSTRAINT fk_metric_entries_metric FOREIGN KEY (metric_id) REFERENCES metrics(id) ON DELETE CASCADE,
  CONSTRAINT fk_metric_entries_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
  {
    // Limite mensal por categoria de gasto (mesma chave de expenses.category).
    name: '044_category_budgets',
    run: async () => {
      await pool.query(`
CREATE TABLE IF NOT EXISTS category_budgets (
  user_id       CHAR(36)      NOT NULL,
  category      VARCHAR(36)   NOT NULL,
  monthly_limit DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (user_id, category),
  CONSTRAINT fk_category_budgets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    },
  },
]

export async function runMigrations(): Promise<void> {
  // Garante que migration_log existe
  await pool.query(`
    CREATE TABLE IF NOT EXISTS migration_log (
      name    VARCHAR(100) NOT NULL,
      ran_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `)

  // Bootstrap: se checklist_daily_polls ja existe mas 003 nao esta no log, registra
  try {
    const [tableExists]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = ? AND table_name = 'checklist_daily_polls'`,
      [process.env.DB_NAME || 'daily']
    )
    if (tableExists[0].cnt > 0) {
      await pool.query(
        `INSERT IGNORE INTO migration_log (name) VALUES ('003_checklists')`
      )
    }
  } catch {
    // ignora — tenta rodar mesmo assim
  }

  for (const migration of MIGRATIONS) {
    const [logRows]: any = await pool.query(
      `SELECT COUNT(*) AS cnt FROM migration_log WHERE name = ?`,
      [migration.name]
    )
    if (logRows[0].cnt > 0) {
      console.log(`[migrate] ${migration.name} ja executada — pulando`)
      continue
    }

    console.log(`[migrate] executando ${migration.name}...`)

    if ('statements' in migration) {
      for (let i = 0; i < migration.statements.length; i++) {
        const stmt = migration.statements[i]
        try {
          await pool.query(stmt + ';')
        } catch (err: any) {
          console.error(`[migrate] erro na statement ${i + 1} de ${migration.name}:`, err.message)
          console.error(`[migrate] sql: ${stmt.slice(0, 80)}...`)
          throw err
        }
      }
    }

    if ('run' in migration) {
      await migration.run()
    }

    await pool.query(`INSERT INTO migration_log (name) VALUES (?)`, [migration.name])
    console.log(`[migrate] ${migration.name} concluida`)
  }
}
