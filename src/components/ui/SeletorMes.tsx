import React from 'react'
import BotaoIcone from './BotaoIcone'
import { formatDate } from '../../utils/format'
import { somarMeses } from '../../utils/datas'

interface Props {
  mes: string // AAAA-MM
  onChange: (mes: string) => void
  /** Último mês alcançável. */
  ate: string
  /** Divide a linha com outros controles: no celular mostra "Dez/26". */
  curto?: boolean
}

export const nomeDoMes = (mes: string, pattern = "MMMM 'de' yyyy"): string =>
  formatDate(`${mes}-01`, pattern).replace(/^./, (c) => c.toUpperCase())

const SeletorMes: React.FC<Props> = ({ mes, onChange, ate, curto = false }) => (
  <div className="flex items-center gap-1">
    <BotaoIcone icone="chevron_left" rotulo="Mês anterior" onClick={() => onChange(somarMeses(mes, -1))} />
    <span className={`text-sm font-semibold text-on-surface text-center min-w-[140px] ${curto ? 'max-sm:min-w-[64px]' : ''}`} aria-live="polite">
      {curto && <span className="sm:hidden" aria-hidden="true">{nomeDoMes(mes, 'MMM/yy')}</span>}
      <span className={curto ? 'max-sm:sr-only' : undefined}>{nomeDoMes(mes)}</span>
    </span>
    <BotaoIcone icone="chevron_right" rotulo="Próximo mês" onClick={() => onChange(somarMeses(mes, 1))} disabled={mes >= ate} />
  </div>
)

export default SeletorMes
