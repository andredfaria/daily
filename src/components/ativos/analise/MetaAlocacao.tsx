import React, { useState } from 'react'
import { investimentosApi } from '../../../api/investimentos'
import { useToast } from '../../../context/ToastContext'
import type { AlocacaoAlvo, ClasseAtivo } from '../../../types'
import { CORES_CLASSE, rotuloTipo } from '../../../utils/assetAnalytics'
import { erroDaApi } from '../../../utils/erros'
import { formatBRL } from '../../../utils/format'
import { parseNumericInput } from '../../../utils/numberInput'
import { CLASSES, compararComMeta, somaDasMetas, sugerirAporte, temMeta } from '../../../utils/rebalanceamento'
import NumberField from '../../ui/NumberField'

interface Props {
  /** Valor de hoje em cada classe. */
  valores: AlocacaoAlvo
  alvo: AlocacaoAlvo
  onMudou: (alvo: AlocacaoAlvo) => void
}

const pct = (v: number): string => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
const SEM_META: AlocacaoAlvo = { stock: 0, fii: 0, crypto: 0, renda_fixa: 0 }
const paraTexto = (a: AlocacaoAlvo) =>
  Object.fromEntries(CLASSES.map((c) => [c, a[c] > 0 ? String(a[c]).replace('.', ',') : ''])) as Record<ClasseAtivo, string>

/** Quanto a pessoa quer em cada classe, a diferença para hoje e como dividir o próximo aporte. */
export const MetaAlocacao: React.FC<Props> = ({ valores, alvo, onMudou }) => {
  const { success, error: showError } = useToast()
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(paraTexto(alvo))
  const [aporte, setAporte] = useState('')
  const [salvando, setSalvando] = useState(false)

  const digitado = Object.fromEntries(CLASSES.map((c) => [c, parseNumericInput(texto[c]) ?? 0])) as AlocacaoAlvo
  const soma = Math.round(somaDasMetas(digitado) * 100) / 100

  const gravar = async (novo: AlocacaoAlvo, feito: string) => {
    setSalvando(true)
    try {
      onMudou(await investimentosApi.definirAlocacao(novo))
      setEditando(false)
      success(feito)
    } catch (err) {
      showError(erroDaApi(err, 'Não consegui salvar a meta.'))
    } finally {
      setSalvando(false)
    }
  }

  const abrir = () => { setTexto(paraTexto(alvo)); setEditando(true) }
  const sugestao = sugerirAporte(valores, alvo, parseNumericInput(aporte) ?? 0)

  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-on-surface">Meta de alocação</h2>
          <p className="text-xs text-on-surface-variant">Quanto você quer em cada tipo</p>
        </div>
        {!editando && temMeta(alvo) && <button onClick={abrir} className="btn-ghost min-h-[44px] -mt-2 -mr-4">Editar</button>}
      </div>

      {editando ? (
        <form
          onSubmit={(e) => { e.preventDefault(); if (soma === 100) gravar(digitado, 'Meta salva!') }}
          onKeyDown={(e) => e.key === 'Escape' && setEditando(false)}
          className="space-y-4"
          aria-label="Meta de alocação"
        >
          <div className="grid grid-cols-2 gap-4">
            {CLASSES.map((c) => (
              <NumberField
                key={c} label={rotuloTipo(c)} mode="decimal" decimals={1} min={0} max={100} suffix="%" placeholder="0"
                value={texto[c]} onChange={(v) => setTexto((t) => ({ ...t, [c]: v }))}
              />
            ))}
          </div>
          <p className={`text-sm tabular-nums ${soma === 100 ? 'text-tertiary' : 'text-on-surface-variant'}`} role="status">
            Soma: {pct(soma)}{soma < 100 ? `, faltam ${pct(100 - soma)}` : soma > 100 ? `, passou ${pct(soma - 100)}` : ''}
          </p>
          <div className="flex flex-wrap gap-2 justify-end">
            {temMeta(alvo) && (
              <button type="button" onClick={() => gravar(SEM_META, 'Meta retirada.')} disabled={salvando} className="btn-ghost min-h-[44px] mr-auto text-error">Tirar meta</button>
            )}
            <button type="button" onClick={() => setEditando(false)} className="btn-ghost min-h-[44px]">Cancelar</button>
            <button type="submit" disabled={salvando || soma !== 100} className="btn-primary min-h-[44px] disabled:opacity-50">{salvando ? 'Salvando…' : 'Salvar meta'}</button>
          </div>
        </form>
      ) : !temMeta(alvo) ? (
        <div className="space-y-4">
          <p className="text-sm text-on-surface-variant">Defina os percentuais e veja onde colocar o próximo aporte para chegar neles, sem vender nada.</p>
          <button onClick={abrir} className="btn-primary min-h-[44px]">Definir meta</button>
        </div>
      ) : (
        <div className="space-y-6">
          <ul className="space-y-4">
            {compararComMeta(valores, alvo).map((c) => (
              <li key={c.classe} className="space-y-2">
                <p className="flex items-baseline justify-between gap-4 text-sm tabular-nums">
                  <span className="text-on-surface">{rotuloTipo(c.classe)}</span>
                  <span className="text-on-surface-variant"><span className="font-semibold text-on-surface">{pct(c.pct)}</span> de {pct(c.alvoPct)}</span>
                </p>
                <div className="relative h-2 rounded-full bg-surface-container">
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, c.pct)}%`, background: CORES_CLASSE[c.classe] }} />
                  {/* Traço na meta; o anel da cor do fundo o separa da barra. */}
                  <span className="absolute -inset-y-1 w-0.5 bg-on-surface ring-2 ring-surface-container-low rounded-full" style={{ left: `calc(${c.alvoPct}% - 1px)` }} />
                </div>
                <p className="text-xs text-on-surface-variant tabular-nums">
                  {Math.abs(c.diferenca) < 0.01 ? 'Na meta' : c.diferenca > 0 ? `Faltam ${formatBRL(c.diferenca)}` : `Passou ${formatBRL(-c.diferenca)}`}
                </p>
              </li>
            ))}
          </ul>
          <div className="border-t border-outline-variant/30 pt-4 space-y-4">
            <NumberField label="Quanto vou aportar" mode="currency" min={0} prefix="R$" placeholder="0,00" value={aporte} onChange={setAporte} />
            {sugestao.length > 0 && (
              <ul className="space-y-1 text-sm tabular-nums" aria-label="Sugestão de divisão do aporte">
                {sugestao.map((s) => (
                  <li key={s.classe} className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: CORES_CLASSE[s.classe] }} aria-hidden="true" />
                    <span className="flex-1 text-on-surface">{rotuloTipo(s.classe)}</span>
                    <span className="font-semibold text-on-surface">{formatBRL(s.valor)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
