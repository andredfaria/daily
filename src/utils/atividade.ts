import type { LinhaAtividade, StatusAtividade } from '../types'

const MIN = 60_000
const H = 60 * MIN
const D = 24 * H

// "há 5 min", "há 2 h", "há 3 dias"; passado de 30 dias vira dd/mm/aaaa (São Paulo).
export function tempoRelativo(iso: string, agora: Date = new Date()): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return '—'
  const diff = agora.getTime() - t
  if (diff < MIN) return 'agora'
  if (diff < H) return `há ${Math.floor(diff / MIN)} min`
  if (diff < D) return `há ${Math.floor(diff / H)} h`
  const dias = Math.floor(diff / D)
  if (dias <= 30) return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`
  return new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}

const KINDS: Record<string, string> = {
  login: 'Entrou',
  login_falha: 'Falha no login',
  otp_pedido: 'Pediu código',
  logout: 'Saiu',
  acesso: 'Acessou o app',
  comando: 'Comando do WhatsApp',
  erro_api: 'Erro de API',
  usuario_apagado: 'Apagou usuário',
  sessao_waha: 'Sessão do WhatsApp',
  numero_trocado: 'Trocou o número',
  conta_apagada: 'Uma conta foi apagada pela própria pessoa',
  dados_exportados: 'Baixou os próprios dados',
}

const MSG_REFS: Record<string, string> = {
  lembrete_conta: 'Lembrete de conta',
  lembrete: 'Lembrete livre',
  enquete: 'Enquete do checklist',
  resumo_semanal: 'Resumo semanal',
  resumo_mensal: 'Resumo mensal',
  alerta_ativo: 'Alerta de ativo',
  alerta_orcamento: 'Alerta de orçamento',
  alerta_categoria: 'Alerta de limite da categoria',
  resposta_comando: 'Resposta de comando',
  resposta_notas: 'Resposta do /notas',
  resposta_lembrete: 'Resposta de lembretes',
  resposta_medida: 'Resposta do /registrar',
  lembrete_livre: 'Lembrete livre',
  lembrete_checklist: 'Lembrete do checklist',
  otp: 'Código de acesso',
  apology: 'Pedido de desculpas',
  reenvio: 'Reenvio',
  checklist: 'Checklist',
  checklist_texto: 'Checklist (meta única)',
  aviso_pausa_checklist: 'Aviso de pausa',
  teste_integracao: 'Mensagem de teste',
  alerta_cota: 'Alerta de cota',
  numero_trocado: 'Aviso de troca de número',
  desconhecido: 'Mensagem',
}

export function rotuloAtividade(kind: string, ref: string | null): string {
  if (kind === 'msg_enviada') {
    if (!ref) return 'Mensagem enviada'
    return MSG_REFS[ref] ?? ref
  }
  if (kind === 'usuario_apagado') return ref ? `Apagou o usuário ${ref}` : 'Apagou um usuário'
  if (kind === 'erro_tick') return ref ? `Erro do agendador (${ref})` : 'Erro do agendador'
  return KINDS[kind] ?? kind
}

// A fila de reenvio e as travas guardam o nome interno da trava, não o do envio.
const TRAVAS: Record<string, string> = {
  weekly_summary: 'Resumo semanal',
  monthly_summary: 'Resumo mensal',
  expense_budget_alert: 'Alerta de limite de gastos',
  category_budget_alert: 'Alerta de limite da categoria',
  asset_alert: 'Alerta de ativo',
  checklist_poll: 'Enquete do checklist',
  checklist_inactivity: 'Aviso de pausa',
  reminder: 'Lembrete livre',
  command_reply: 'Resposta de comando',
  quota_alert: 'Alerta de cota',
}

export function rotuloTrava(kind: string): string {
  return TRAVAS[kind] ?? MSG_REFS[kind] ?? kind
}

const PROVEDORES: Record<string, string> = {
  BRAPI_TOKEN: 'brapi · token principal',
  BRAPI_TOKEN_2: 'brapi · contingência',
  brapi_sem_token: 'brapi · sem token',
  coingecko: 'CoinGecko',
  claude: 'Claude · assistente',
}

export function rotuloProvedor(provedor: string): string {
  return PROVEDORES[provedor] ?? provedor
}

/** Hora (ou dia e hora, se não for hoje) em São Paulo: "14:05", "26/12 14:05". */
export function horaCurta(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const dia = (x: Date) => x.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
  return dia(d) === dia(agora) ? hora : `${dia(d)} ${hora}`
}

export function corStatus(status: StatusAtividade | string): 'ok' | 'erro' | 'aviso' {
  if (status === 'ok') return 'ok'
  if (status === 'falha') return 'erro'
  return 'aviso'
}

// "5535991404064" → "+55 35 99140-4064"; LID e formatos fora do padrão BR saem como vieram.
export function formatarNumeroWhats(numero: string): string {
  if (/@lid$/.test(numero)) return `LID ${numero.replace(/@lid$/, '')}`
  const d = numero.replace(/@c\.us$/, '').replace(/\D/g, '')
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d)
  if (m) return `+55 ${m[1]} ${m[2]}-${m[3]}`
  return d ? `+${d}` : numero
}

/**
 * Número para onde o envio foi tentado. Linhas novas trazem `destino` no meta;
 * as antigas caem no número atual do usuário (pode ter mudado desde então).
 */
export function destinoDaAtividade(item: Pick<LinhaAtividade, 'kind' | 'meta' | 'user_whatsapp'>): string | null {
  if (item.kind !== 'msg_enviada') return null
  const meta = item.meta ?? {}
  const bruto = meta.chatId ?? meta.destino
  if (typeof bruto === 'string' && bruto) return formatarNumeroWhats(bruto)
  return item.user_whatsapp ? formatarNumeroWhats(item.user_whatsapp) : null
}
