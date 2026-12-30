import React from 'react'
import type { TituloRendaFixa } from '../../types'
import { formatBRL, formatComSinal, formatDate } from '../../utils/format'
import { TIPOS_TITULO, rotuloTaxa, rotuloTipoTitulo } from '../../utils/rendaFixa'
import BotaoIcone from '../ui/BotaoIcone'

interface Props {
  titulo: TituloRendaFixa
  onEditar: () => void
  onResgatar: () => void
  onApagar: () => void
}

const pct = (v: number): string => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

const CardTitulo: React.FC<Props> = ({ titulo: t, onEditar, onResgatar, onApagar }) => {
  const descontos = t.hoje && [
    t.hoje.ir > 0 && `IR de ${pct(t.hoje.aliquota)}`,
    t.hoje.iof > 0 && 'IOF',
  ].filter(Boolean).join(' e ')

  return (
    <article className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 flex flex-col gap-4" aria-label={t.nome}>
      <div className="flex items-start gap-4">
        <span className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center bg-primary/15 text-primary">
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">{TIPOS_TITULO.find((x) => x.value === t.tipo)?.icon ?? 'savings'}</span>
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold text-on-surface break-words">{t.nome}</h2>
          <p className="text-xs text-on-surface-variant">{rotuloTipoTitulo(t.tipo)} · {rotuloTaxa(t.indexador, t.taxa)}</p>
        </div>
        <span className="flex -mt-1 -mr-2">
          <BotaoIcone icone="edit" rotulo={`Editar ${t.nome}`} onClick={onEditar} />
          <BotaoIcone icone="delete" rotulo={`Excluir ${t.nome}`} perigo className="-ml-2" onClick={onApagar} />
        </span>
      </div>

      <div className="flex items-end justify-between gap-4 mt-auto">
        <div className="min-w-0">
          <p className="text-base font-semibold text-on-surface">{formatBRL(t.hoje?.bruto ?? t.valor)}</p>
          <p className="text-xs text-on-surface-variant tabular-nums">
            {formatBRL(t.valor)} em {formatDate(t.inicio, 'dd/MM/yy')}
          </p>
        </div>
        {t.hoje && t.hoje.rendimento !== 0 && (
          <p className={`text-sm font-semibold tabular-nums ${t.hoje.rendimento > 0 ? 'text-tertiary' : 'text-error'}`}>
            {formatComSinal(t.hoje.rendimento)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-on-surface-variant tabular-nums">
          {t.hoje
            ? <>Líquido hoje: <span className="text-on-surface font-medium">{formatBRL(t.hoje.liquido)}</span>{t.isento ? ' (isento)' : descontos ? `, com ${descontos}` : ''}</>
            : 'Índice indisponível agora: mostrando o valor aplicado.'}
          {t.vencimento && (
            <span className={`block ${t.vencido ? 'text-warning font-medium' : ''}`}>
              {t.vencido ? 'Venceu' : 'Vence'} em {formatDate(t.vencimento, 'dd/MM/yyyy')}
            </span>
          )}
        </p>
        <button onClick={onResgatar} className="btn-ghost min-h-[44px] bg-primary/10 text-primary">Resgatar</button>
      </div>
    </article>
  )
}

export default CardTitulo
