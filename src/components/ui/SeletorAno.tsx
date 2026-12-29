import React from 'react'
import BotaoIcone from './BotaoIcone'

interface Props {
  ano: number
  onChange: (ano: number) => void
  /** Primeiro e último ano alcançáveis. */
  de: number
  ate: number
}

const SeletorAno: React.FC<Props> = ({ ano, onChange, de, ate }) => (
  <div className="flex items-center gap-1">
    <BotaoIcone icone="chevron_left" rotulo="Ano anterior" onClick={() => onChange(ano - 1)} disabled={ano <= de} />
    <span className="text-sm font-semibold text-on-surface text-center min-w-[48px] tabular-nums" aria-live="polite">{ano}</span>
    <BotaoIcone icone="chevron_right" rotulo="Próximo ano" onClick={() => onChange(ano + 1)} disabled={ano >= ate} />
  </div>
)

export default SeletorAno
