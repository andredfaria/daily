import React, { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { metricsApi, type DadosMedida, type RegistroMedida } from '../../api/metrics'
import { useToast } from '../../context/ToastContext'
import GraficoMedida from '../../components/checklist/GraficoMedida'
import Modal from '../../components/ui/Modal'
import NumberField from '../../components/ui/NumberField'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { formatDate } from '../../utils/format'
import { formatNumericInput, parseNumericInput } from '../../utils/numberInput'
import { formatMedida, pontosDaMedida, situacaoMedida, type Medida } from '../../utils/medidas'

const erroDaApi = (err: any, padrao: string): string => err?.response?.data?.error ?? padrao
const hojeLocal = () => format(new Date(), 'yyyy-MM-dd')

const SUGESTOES: DadosMedida[] = [
  { name: 'Água', unit: 'ml', mode: 'sum', goal: 2000 },
  { name: 'Peso', unit: 'kg', mode: 'last', goal: null },
  { name: 'Sono', unit: 'h', mode: 'last', goal: 8 },
  { name: 'Passos', unit: '', mode: 'last', goal: null },
]

const FormMedida: React.FC<{
  inicial: DadosMedida
  rotulo: string
  onSalvar: (d: DadosMedida) => Promise<boolean>
  onCancelar: () => void
}> = ({ inicial, rotulo, onSalvar, onCancelar }) => {
  const [nome, setNome] = useState(inicial.name)
  const [unidade, setUnidade] = useState(inicial.unit)
  const [modo, setModo] = useState(inicial.mode)
  const [meta, setMeta] = useState(inicial.goal === null ? '' : formatNumericInput(inicial.goal))
  const [salvando, setSalvando] = useState(false)

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setSalvando(true)
    // Meta vazia ou zero é "sem meta".
    if (!await onSalvar({ name: nome, unit: unidade, mode: modo, goal: parseNumericInput(meta) || null })) setSalvando(false)
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid grid-cols-[1fr_7rem] gap-4">
        <div>
          <label htmlFor="medida-nome" className="label">Nome</label>
          <input id="medida-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} autoFocus placeholder="Café, páginas…" className="input-field" />
        </div>
        <div>
          <label htmlFor="medida-unidade" className="label">Unidade</label>
          <input id="medida-unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={15} placeholder="ml, kg…" className="input-field" />
        </div>
      </div>
      <fieldset>
        <legend className="label">Mais de um registro no dia</legend>
        <div className="grid grid-cols-2 gap-2">
          {([['sum', 'Soma tudo', 'Ex.: água'], ['last', 'Vale o último', 'Ex.: peso']] as const).map(([v, titulo, ex]) => (
            <button
              key={v}
              type="button"
              onClick={() => setModo(v)}
              aria-pressed={modo === v}
              className={`min-h-[52px] rounded-xl border px-4 text-left transition-colors ${
                modo === v ? 'border-primary bg-primary/10' : 'border-outline-variant hover:border-primary/50'
              }`}
            >
              <span className="block text-sm font-medium text-on-surface">{titulo}</span>
              <span className="block text-xs text-on-surface-variant">{ex}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <NumberField
        name="medida-meta" mode="decimal" decimals={2} value={meta} onChange={setMeta} suffix={unidade || undefined}
        label={modo === 'sum' ? 'Meta por dia (opcional)' : 'Meta (opcional)'}
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando || !nome.trim()} className="btn-primary min-h-[44px] disabled:opacity-50">
          {salvando ? 'Salvando…' : rotulo}
        </button>
      </div>
    </form>
  )
}

const CardMedida: React.FC<{
  medida: Medida
  onMudou: (lista?: Medida[]) => void
  onEditar: () => void
  onApagar: () => void
}> = ({ medida: m, onMudou, onEditar, onApagar }) => {
  const { error: showError } = useToast()
  const hoje = hojeLocal()
  const [valor, setValor] = useState('')
  const [dia, setDia] = useState(hoje)
  const [salvando, setSalvando] = useState(false)
  const [registros, setRegistros] = useState<RegistroMedida[] | null>(null)
  const [aberto, setAberto] = useState(false)
  const s = situacaoMedida(m, hoje)

  const carregarRegistros = async () => {
    try {
      setRegistros(await metricsApi.entries(m.id))
    } catch {
      showError('Erro ao carregar os registros.')
      setAberto(false)
    }
  }

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseNumericInput(valor)
    if (!n) return
    setSalvando(true)
    try {
      onMudou(await metricsApi.addEntry(m.id, n, dia))
      setValor('')
      setDia(hoje)
      if (aberto) await carregarRegistros()
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao registrar.'))
    } finally {
      setSalvando(false)
    }
  }

  const apagarRegistro = async (id: string) => {
    try {
      await metricsApi.deleteEntry(id)
      setRegistros((r) => r?.filter((x) => x.id !== id) ?? null)
      onMudou()
    } catch {
      showError('Erro ao apagar o registro.')
    }
  }

  return (
    <li className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-medium text-on-surface-variant truncate">{m.name}</h2>
          <p className="text-xl font-semibold text-on-surface tabular-nums">
            {s.valor === null ? '—' : formatMedida(s.valor, m.unit)}
          </p>
          <p className="text-xs text-on-surface-variant">
            {m.mode === 'sum'
              ? m.goal ? `hoje, de ${formatMedida(m.goal, m.unit)}` : 'hoje'
              : s.dia === null ? 'Sem registro nos últimos 90 dias'
              : [
                  s.dia === hoje ? 'hoje' : `em ${formatDate(s.dia, 'dd/MM')}`,
                  s.diferenca ? `${s.diferenca > 0 ? '+' : '−'}${formatMedida(Math.abs(s.diferenca), m.unit)} desde o anterior` : null,
                  m.goal ? `meta ${formatMedida(m.goal, m.unit)}` : null,
                ].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button onClick={onEditar} aria-label={`Editar medida ${m.name}`} className="w-11 h-11 -mt-2 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-primary">
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">edit</span>
        </button>
        <button onClick={onApagar} aria-label={`Apagar medida ${m.name}`} className="w-11 h-11 -mt-2 -mr-2 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-error">
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">delete</span>
        </button>
      </div>

      {s.progresso !== null && (
        <div className="mt-4 h-2 rounded-full bg-surface-container overflow-hidden" role="progressbar" aria-valuenow={s.progresso} aria-valuemin={0} aria-valuemax={100} aria-label={`Meta de ${m.name}`}>
          <div className={`h-full rounded-full ${s.progresso >= 100 ? 'bg-tertiary' : 'bg-primary'}`} style={{ width: `${s.progresso}%` }} />
        </div>
      )}

      {m.series.length > 1 && <GraficoMedida medida={m} pontos={pontosDaMedida(m, hoje)} />}

      <form onSubmit={registrar} className="mt-4 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_11rem_auto] gap-2">
        <NumberField mode="decimal" decimals={2} name={`medida-valor-${m.id}`} value={valor} onChange={setValor} suffix={m.unit || undefined} placeholder="Valor" className="col-span-2 sm:col-span-1" />
        <input type="date" value={dia} max={hoje} onChange={(e) => setDia(e.target.value || hoje)} aria-label={`Dia do registro de ${m.name}`} className="input-field" />
        <button type="submit" disabled={salvando || !parseNumericInput(valor)} className="btn-secondary min-h-[44px] justify-center disabled:opacity-50">
          Registrar
        </button>
      </form>

      <button
        onClick={() => { setAberto(!aberto); if (!aberto) carregarRegistros() }}
        aria-expanded={aberto}
        className="mt-2 flex items-center gap-1 min-h-[44px] text-xs font-semibold text-primary"
      >
        {aberto ? 'Esconder registros' : 'Ver registros'}
        <span className="material-symbols-outlined text-icone-sm" aria-hidden="true">{aberto ? 'expand_less' : 'expand_more'}</span>
      </button>
      {aberto && (registros === null ? <p className="text-xs text-on-surface-variant">Carregando…</p> : registros.length === 0 ? (
        <p className="text-xs text-on-surface-variant">Nenhum registro.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/30">
          {registros.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1 text-on-surface-variant">{formatDate(r.date)}{r.source === 'whatsapp' && ' · WhatsApp'}</span>
              <span className="text-on-surface tabular-nums">{formatMedida(r.value, m.unit)}</span>
              <button onClick={() => apagarRegistro(r.id)} aria-label={`Apagar registro de ${formatDate(r.date)}`} className="w-11 h-11 -mr-2 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-error">
                <span className="material-symbols-outlined text-icone-md" aria-hidden="true">delete</span>
              </button>
            </li>
          ))}
        </ul>
      ))}
    </li>
  )
}

/** Medidas do dia a dia: as do /registrar e as registradas aqui. */
const Medidas: React.FC = () => {
  const { success, error: showError } = useToast()
  const [lista, setLista] = useState<Medida[] | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<{ id: string | null; dados: DadosMedida } | null>(null)
  const [apagar, setApagar] = useState<Medida | null>(null)
  const [apagando, setApagando] = useState(false)

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setLista(await metricsApi.list())
    } catch {
      setErro(true)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const salvar = async (d: DadosMedida) => {
    try {
      setLista(form!.id ? await metricsApi.update(form!.id, d) : await metricsApi.create(d))
      success(form!.id ? 'Medida atualizada!' : 'Medida criada!')
      setForm(null)
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao salvar a medida.'))
      return false
    }
  }

  const confirmarApagar = async () => {
    setApagando(true)
    try {
      await metricsApi.delete(apagar!.id)
      setLista((l) => l?.filter((x) => x.id !== apagar!.id) ?? null)
      setApagar(null)
      success('Medida apagada.')
    } catch {
      showError('Erro ao apagar a medida.')
    } finally {
      setApagando(false)
    }
  }

  if (erro) {
    return (
      <div className="glass-card rounded-2xl border border-error/30 p-4 md:p-6 flex items-center gap-4 max-w-3xl">
        <span className="material-symbols-outlined text-error" aria-hidden="true">error</span>
        <p className="text-sm text-on-surface flex-1">Não foi possível carregar as medidas.</p>
        <button onClick={carregar} className="btn-ghost text-xs min-h-[44px]">Tentar de novo</button>
      </div>
    )
  }
  if (lista === null) return <SkeletonCard />

  const sugestoes = SUGESTOES.filter((s) => !lista.some((m) => m.name.localeCompare(s.name, 'pt-BR', { sensitivity: 'base' }) === 0))

  return (
    <div className="space-y-6 md:space-y-8 max-w-3xl">
      {form && form.id === null ? (
        <div className="section-card">
          <FormMedida inicial={form.dados} rotulo="Criar" onSalvar={salvar} onCancelar={() => setForm(null)} />
        </div>
      ) : (
        <div className="section-card">
          <p className="text-sm text-on-surface-variant mb-4">
            Acompanhe números do dia a dia. No WhatsApp: <code className="text-primary">/registrar água 500</code>
          </p>
          <div className="flex flex-wrap gap-2">
            {sugestoes.map((s) => (
              <button key={s.name} onClick={() => setForm({ id: null, dados: s })} className="min-h-[44px] px-4 rounded-full text-sm bg-surface-container text-on-surface hover:text-primary transition-colors">
                {s.name}
              </button>
            ))}
            <button
              onClick={() => setForm({ id: null, dados: { name: '', unit: '', mode: 'sum', goal: null } })}
              className="flex items-center gap-1 min-h-[44px] px-4 rounded-full text-sm font-medium border border-dashed border-outline-variant text-primary"
            >
              <span className="material-symbols-outlined text-icone-md" aria-hidden="true">add</span>
              Outra medida
            </button>
          </div>
        </div>
      )}

      <ul className="space-y-4">
        {lista.map((m) => form?.id === m.id ? (
          <li key={m.id} className="section-card">
            <FormMedida inicial={form.dados} rotulo="Salvar" onSalvar={salvar} onCancelar={() => setForm(null)} />
          </li>
        ) : (
          <CardMedida
            key={m.id}
            medida={m}
            onMudou={(l) => (l ? setLista(l) : carregar())}
            onEditar={() => setForm({ id: m.id, dados: { name: m.name, unit: m.unit, mode: m.mode, goal: m.goal } })}
            onApagar={() => setApagar(m)}
          />
        ))}
      </ul>

      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Apagar medida"
        description={`"${apagar?.name}" e todos os registros dela serão apagados de vez.`}
        confirmLabel="Apagar"
        variant="danger"
        loading={apagando}
      />
    </div>
  )
}

export default Medidas
