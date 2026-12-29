import React, { useState } from 'react'
import type { NotaDiario } from '../../types'
import { formatDate } from '../../utils/format'
import BotaoIcone from '../ui/BotaoIcone'

interface Props {
  nota: NotaDiario
  /** Dia a que a nota pertence (AAAA-MM-DD). */
  dia: string
  onSalvar: (texto: string) => Promise<boolean>
  onApagar: () => void
}

const NotaDoDiario: React.FC<Props> = ({ nota, dia, onSalvar, onApagar }) => {
  const [texto, setTexto] = useState<string | null>(null) // preenchido = editando
  const [salvando, setSalvando] = useState(false)

  if (texto !== null) {
    const salvar = async () => {
      if (!texto.trim()) return
      setSalvando(true)
      if (await onSalvar(texto.trim())) setTexto(null)
      setSalvando(false)
    }
    return (
      <div className="space-y-2">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setTexto(null)}
          maxLength={2000}
          rows={4}
          autoFocus
          aria-label="Editar nota"
          className="input-field"
        />
        <div className="flex gap-2 justify-end">
          <button onClick={() => setTexto(null)} className="btn-ghost min-h-[44px]">Cancelar</button>
          <button onClick={salvar} disabled={salvando || !texto.trim()} className="btn-primary min-h-[44px]">Salvar nota</button>
        </div>
      </div>
    )
  }

  // Nota escrita depois, para um dia que passou, não tem hora daquele dia.
  const hora = formatDate(nota.em, 'yyyy-MM-dd') === dia ? formatDate(nota.em, 'HH:mm') : null
  const rodape = [hora, nota.origem === 'whatsapp' && 'pelo WhatsApp'].filter(Boolean).join(' · ')

  return (
    <div className="flex items-start gap-1">
      <div className="flex-1 min-w-0 pt-2">
        <p className="text-sm text-on-surface whitespace-pre-wrap break-words">{nota.texto}</p>
        {rodape && <p className="text-xs text-on-surface-variant tabular-nums mt-0.5">{rodape}</p>}
      </div>
      <BotaoIcone icone="edit" rotulo="Editar nota" onClick={() => setTexto(nota.texto)} />
      <BotaoIcone icone="delete" rotulo="Apagar nota" perigo onClick={onApagar} />
    </div>
  )
}

export default NotaDoDiario
