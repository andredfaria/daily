import React, { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { remindersApi, type DadosLembrete, type LembreteLivre, type Recorrencia } from '../../api/reminders'
import { useToast } from '../../context/ToastContext'
import Modal from '../../components/ui/Modal'
import Select from '../../components/ui/Select'
import { SkeletonCard } from '../../components/ui/Skeleton'

const REPETICOES: Array<{ value: Recorrencia; label: string }> = [
  { value: 'once', label: 'Uma vez' },
  { value: 'daily', label: 'Todo dia' },
  { value: 'weekdays', label: 'De segunda a sexta' },
  { value: 'weekly', label: 'Toda semana' },
  { value: 'monthly', label: 'Todo mês' },
]
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map((label, i) => ({ value: String(i), label }))
const DIAS_MES = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `Dia ${i + 1}` }))

const erroDaApi = (err: any, padrao: string): string => err?.response?.data?.error ?? padrao

interface FormProps {
  inicial?: LembreteLivre
  onSalvar: (d: DadosLembrete) => Promise<boolean>
  onCancelar?: () => void
}

const FormLembrete: React.FC<FormProps> = ({ inicial, onSalvar, onCancelar }) => {
  const hoje = format(new Date(), 'yyyy-MM-dd')
  const [texto, setTexto] = useState(inicial?.text ?? '')
  const [repeticao, setRepeticao] = useState<Recorrencia>(inicial?.recurrence ?? 'once')
  const [data, setData] = useState(inicial?.date ?? hoje)
  const [diaSemana, setDiaSemana] = useState(String(inicial?.recurrence === 'weekly' ? inicial.day : new Date().getDay()))
  const [diaMes, setDiaMes] = useState(String(inicial?.recurrence === 'monthly' ? inicial.day : new Date().getDate()))
  const [hora, setHora] = useState(inicial?.time ?? '09:00')
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'novo'

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setSalvando(true)
    const ok = await onSalvar({
      text: texto,
      recurrence: repeticao,
      time: hora,
      ...(repeticao === 'once' && { date: data }),
      ...(repeticao === 'weekly' && { day: Number(diaSemana) }),
      ...(repeticao === 'monthly' && { day: Number(diaMes) }),
    })
    setSalvando(false)
    if (ok && !inicial) setTexto('')
  }

  return (
    <form onSubmit={enviar} className="space-y-3">
      <div>
        <label htmlFor={`lembrete-texto-${id}`} className="label">{inicial ? 'Lembrete' : 'Novo lembrete'}</label>
        <input
          id={`lembrete-texto-${id}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={300}
          autoFocus={!!inicial}
          placeholder="O que você quer lembrar?"
          className="input-field"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`lembrete-rep-${id}`} className="label">Repetir</label>
          <Select id={`lembrete-rep-${id}`} value={repeticao} onChange={setRepeticao} options={REPETICOES} />
        </div>
        {repeticao === 'once' && (
          <div>
            <label htmlFor={`lembrete-data-${id}`} className="label">Dia</label>
            <input id={`lembrete-data-${id}`} type="date" value={data} min={hoje} onChange={(e) => setData(e.target.value)} required className="input-field" />
          </div>
        )}
        {repeticao === 'weekly' && (
          <div>
            <label htmlFor={`lembrete-semana-${id}`} className="label">Dia</label>
            <Select id={`lembrete-semana-${id}`} value={diaSemana} onChange={setDiaSemana} options={SEMANA} />
          </div>
        )}
        {repeticao === 'monthly' && (
          <div>
            <label htmlFor={`lembrete-mes-${id}`} className="label">Dia</label>
            <Select id={`lembrete-mes-${id}`} value={diaMes} onChange={setDiaMes} options={DIAS_MES} />
          </div>
        )}
        <div>
          <label htmlFor={`lembrete-hora-${id}`} className="label">Hora</label>
          <input id={`lembrete-hora-${id}`} type="time" value={hora} onChange={(e) => setHora(e.target.value)} required className="input-field" />
        </div>
      </div>
      {repeticao === 'monthly' && Number(diaMes) > 28 && (
        <p className="text-xs text-on-surface-variant">Em mês mais curto, sai no último dia.</p>
      )}
      <div className="flex items-center justify-end gap-2">
        {onCancelar && <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>}
        <button type="submit" disabled={salvando || !texto.trim()} className="btn-primary min-h-[44px] disabled:opacity-50">
          {salvando ? 'Salvando…' : inicial ? 'Salvar' : 'Criar lembrete'}
        </button>
      </div>
    </form>
  )
}

/** Lembretes livres: os do /lembrar e os criados aqui. Saem por WhatsApp na hora marcada. */
const Lembretes: React.FC = () => {
  const { success, error: showError } = useToast()
  const [lista, setLista] = useState<LembreteLivre[] | null>(null)
  const [erro, setErro] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [apagar, setApagar] = useState<LembreteLivre | null>(null)
  const [apagando, setApagando] = useState(false)

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setLista(await remindersApi.list())
    } catch {
      setErro(true)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const salvar = async (d: DadosLembrete, id?: string) => {
    try {
      const l = id ? await remindersApi.update(id, d) : await remindersApi.create(d)
      success(`Marcado: ${l.label}`)
      setEditando(null)
      await carregar()
      return true
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao salvar o lembrete.'))
      return false
    }
  }

  const confirmarApagar = async () => {
    setApagando(true)
    try {
      await remindersApi.delete(apagar!.id)
      setLista((l) => l?.filter((x) => x.id !== apagar!.id) ?? null)
      setApagar(null)
      success('Lembrete apagado.')
    } catch {
      showError('Erro ao apagar o lembrete.')
    } finally {
      setApagando(false)
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="section-card">
        <FormLembrete onSalvar={(d) => salvar(d)} />
        <p className="text-xs text-on-surface-variant mt-3">
          No WhatsApp: <code className="text-primary">/lembrar amanhã 15h dentista</code>
        </p>
      </div>

      {erro ? (
        <div className="glass-card rounded-2xl border border-error/30 p-4 flex items-center gap-3">
          <span className="material-symbols-outlined text-error">error</span>
          <p className="text-sm text-on-surface flex-1">Não foi possível carregar os lembretes.</p>
          <button onClick={carregar} className="btn-ghost text-xs min-h-[44px]">Tentar de novo</button>
        </div>
      ) : lista === null ? (
        <SkeletonCard />
      ) : lista.length === 0 ? (
        <p className="text-sm text-on-surface-variant text-center py-8">Nenhum lembrete marcado.</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((l) => (
            <li key={l.id} className={`glass-card rounded-2xl border p-4 ${l.failed ? 'border-error/40' : 'border-outline-variant/50'}`}>
              {editando === l.id ? (
                <FormLembrete inicial={l} onSalvar={(d) => salvar(d, l.id)} onCancelar={() => setEditando(null)} />
              ) : (
                <div className="flex items-center gap-3">
                  <span className={`material-symbols-outlined ${l.failed ? 'text-error' : 'text-primary'}`}>
                    {l.failed ? 'error' : l.recurrence === 'once' ? 'alarm' : 'event_repeat'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-on-surface break-words">{l.text}</p>
                    <p className={`text-xs ${l.failed ? 'text-error' : 'text-on-surface-variant'}`}>
                      {l.failed ? `Não foi enviado (${l.label}). Edite para marcar de novo.` : l.label}
                    </p>
                  </div>
                  <button
                    onClick={() => setEditando(l.id)}
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-primary"
                    aria-label={`Editar lembrete ${l.text}`}
                  >
                    <span className="material-symbols-outlined text-lg">edit</span>
                  </button>
                  <button
                    onClick={() => setApagar(l)}
                    className="w-11 h-11 -mr-2 shrink-0 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                    aria-label={`Apagar lembrete ${l.text}`}
                  >
                    <span className="material-symbols-outlined text-lg">delete</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Apagar lembrete"
        description={`"${apagar?.text}" não será mais enviado.`}
        confirmLabel="Apagar"
        variant="danger"
        loading={apagando}
      />
    </div>
  )
}

export default Lembretes
