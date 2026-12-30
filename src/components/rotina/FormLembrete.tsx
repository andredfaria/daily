import React, { useState } from 'react'
import type { DadosLembrete } from '../../api/lembretes'
import type { LembreteLivre, RepeticaoLembrete } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { modoDaRepeticao, type ModoRepeticao } from '../../utils/lembretes'
import { DAYS_LABELS } from '../checklist/constants'
import Select from '../ui/Select'

interface Props {
  inicial?: LembreteLivre
  onSalvar: (dados: DadosLembrete) => Promise<boolean>
  onCancelar: () => void
}

const REPETE: Array<{ value: ModoRepeticao; label: string; icon: string }> = [
  { value: 'uma_vez', label: 'Só uma vez', icon: 'event' },
  { value: 'todo_dia', label: 'Todo dia', icon: 'event_repeat' },
  { value: 'semana', label: 'Em dias da semana', icon: 'date_range' },
  { value: 'mes', label: 'Todo mês', icon: 'calendar_month' },
]

const FormLembrete: React.FC<Props> = ({ inicial, onSalvar, onCancelar }) => {
  const [texto, setTexto] = useState(inicial?.texto ?? '')
  const [modo, setModo] = useState<ModoRepeticao>(inicial ? modoDaRepeticao(inicial.repeticao) : 'uma_vez')
  const [data, setData] = useState(inicial?.ativo ? inicial.data : hojeLocal())
  const [hora, setHora] = useState(inicial?.hora ?? '09:00')
  const [dias, setDias] = useState<number[]>(inicial?.repeticao.tipo === 'weekly' ? inicial.repeticao.dias : [])
  const [diaDoMes, setDiaDoMes] = useState(String(inicial?.repeticao.tipo === 'monthly' ? inicial.repeticao.dia : new Date().getDate()))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const id = inicial?.id ?? 'novo'

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!texto.trim()) return setErro('Escreva do que quer ser lembrado.')
    if (!hora) return setErro('Informe a hora.')
    if (modo === 'uma_vez' && !data) return setErro('Informe o dia.')
    if (modo === 'semana' && dias.length === 0) return setErro('Escolha pelo menos um dia da semana.')
    const repeticao: RepeticaoLembrete =
      modo === 'uma_vez' ? { tipo: 'once' }
        : modo === 'mes' ? { tipo: 'monthly', dia: Number(diaDoMes) }
          : { tipo: 'weekly', dias: modo === 'todo_dia' ? [0, 1, 2, 3, 4, 5, 6] : dias }
    setErro(null)
    setSalvando(true)
    const dados = { texto: texto.trim(), data: modo === 'uma_vez' ? data : hojeLocal(), hora, repeticao }
    if (await onSalvar(dados)) onCancelar()
    else setSalvando(false)
  }

  return (
    <form
      onSubmit={salvar}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
      className="glass-card rounded-2xl border border-primary/30 p-4 md:p-6 space-y-4"
      aria-label={inicial ? `Editar lembrete ${inicial.texto}` : 'Novo lembrete'}
    >
      <div>
        <label className="label" htmlFor={`lembrete-texto-${id}`}>Lembrar de</label>
        <input
          id={`lembrete-texto-${id}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={300}
          placeholder="Ligar para o dentista"
          autoFocus
          className="input-field"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="label" htmlFor={`lembrete-repete-${id}`}>Repete</label>
          <Select id={`lembrete-repete-${id}`} value={modo} onChange={setModo} options={REPETE} />
        </div>
        {modo === 'uma_vez' && (
          <div>
            <label className="label" htmlFor={`lembrete-dia-${id}`}>Dia</label>
            <input id={`lembrete-dia-${id}`} type="date" value={data} min={hojeLocal()} onChange={(e) => setData(e.target.value)} className="input-field" />
          </div>
        )}
        {modo === 'mes' && (
          <div>
            <label className="label" htmlFor={`lembrete-mes-${id}`}>Dia do mês</label>
            <Select
              id={`lembrete-mes-${id}`}
              value={diaDoMes}
              onChange={setDiaDoMes}
              options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `Dia ${i + 1}` }))}
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor={`lembrete-hora-${id}`}>Hora</label>
          <input id={`lembrete-hora-${id}`} type="time" value={hora} onChange={(e) => setHora(e.target.value)} className="input-field" />
        </div>
      </div>
      {modo === 'semana' && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Dias da semana">
          {DAYS_LABELS.map((rotulo, d) => {
            const ligado = dias.includes(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={ligado}
                onClick={() => setDias(ligado ? dias.filter((x) => x !== d) : [...dias, d].sort())}
                className={`px-4 min-h-[44px] min-w-[44px] rounded-lg text-xs font-semibold border transition-colors ${
                  ligado
                    ? 'bg-primary/15 text-primary border-primary'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:border-primary/50'
                }`}
              >
                {rotulo}
              </button>
            )
          })}
        </div>
      )}
      {modo === 'mes' && Number(diaDoMes) > 28 && (
        <p className="text-xs text-on-surface-variant">Em mês mais curto, sai no último dia.</p>
      )}
      {erro && <p role="alert" className="text-xs text-error">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="btn-ghost min-h-[44px]">Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]">{salvando ? 'Salvando…' : 'Salvar lembrete'}</button>
      </div>
    </form>
  )
}

export default FormLembrete
