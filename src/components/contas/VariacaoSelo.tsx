import React from 'react'
import type { VariacaoDaConta } from '../../types'
import { textoVariacao } from '../../utils/planejamento'

/** Selo da conta que fugiu da média dos últimos pagamentos. */
const VariacaoSelo: React.FC<{ variacao: VariacaoDaConta }> = ({ variacao }) => {
  const subiu = variacao.pct > 0
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold tabular-nums ${
        subiu ? 'bg-error/15 text-error' : 'bg-tertiary/15 text-tertiary'
      }`}
      title={textoVariacao(variacao)}
    >
      <span className="material-symbols-outlined text-icone-sm" aria-hidden="true">{subiu ? 'trending_up' : 'trending_down'}</span>
      <span aria-hidden="true">{subiu ? '+' : '−'}{Math.abs(variacao.pct)}%</span>
      <span className="sr-only">{textoVariacao(variacao)}</span>
    </span>
  )
}

export default VariacaoSelo
