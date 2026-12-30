import React, { useCallback, useEffect, useRef, useState } from 'react'
import { notesApi, type Nota } from '../../api/notes'
import { useToast } from '../../context/ToastContext'
import Modal from '../../components/ui/Modal'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { formatDate } from '../../utils/format'

const MAX_NOTA = 2000

/** Diário rápido: as notas do /nota e as escritas aqui, mais recentes primeiro. */
const Notas: React.FC = () => {
  const { success, error: showError } = useToast()
  const [notas, setNotas] = useState<Nota[] | null>(null)
  const [temMais, setTemMais] = useState(false)
  const [erro, setErro] = useState(false)
  const [busca, setBusca] = useState('')
  const [nova, setNova] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  const [apagar, setApagar] = useState<Nota | null>(null)
  // Resposta de uma busca antiga não pode cobrir a da busca atual.
  const pedido = useRef(0)

  const carregar = useCallback(async (q: string, offset = 0) => {
    const meu = ++pedido.current
    setErro(false)
    try {
      const r = await notesApi.list(q, offset)
      if (meu !== pedido.current) return
      setNotas((antes) => (offset > 0 && antes ? [...antes, ...r.notes] : r.notes))
      setTemMais(r.hasMore)
    } catch {
      if (meu === pedido.current) setErro(true)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => carregar(busca.trim()), busca ? 300 : 0)
    return () => clearTimeout(t)
  }, [busca, carregar])

  const executar = async (acao: () => Promise<void>, falha: string) => {
    setSalvando(true)
    try {
      await acao()
    } catch {
      showError(falha)
    } finally {
      setSalvando(false)
    }
  }

  const criar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!nova.trim()) return
    executar(async () => {
      await notesApi.create(nova)
      setNova('')
      success('Nota guardada!')
      // Com busca aberta a nota nova poderia não aparecer; limpar a busca recarrega.
      if (busca) setBusca('')
      else await carregar('')
    }, 'Erro ao guardar a nota.')
  }

  const salvarEdicao = () => executar(async () => {
    const atualizada = await notesApi.update(editando!.id, editando!.texto)
    setNotas((ns) => ns?.map((n) => (n.id === atualizada.id ? atualizada : n)) ?? null)
    setEditando(null)
  }, 'Erro ao salvar a nota.')

  const confirmarApagar = () => executar(async () => {
    await notesApi.delete(apagar!.id)
    setNotas((ns) => ns?.filter((n) => n.id !== apagar!.id) ?? null)
    setApagar(null)
    success('Nota apagada.')
  }, 'Erro ao apagar a nota.')

  return (
    <div className="space-y-6 md:space-y-8 max-w-3xl">
      <form onSubmit={criar} className="section-card">
        <label htmlFor="nota-nova" className="label">Nova nota</label>
        <textarea
          id="nota-nova"
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          maxLength={MAX_NOTA}
          rows={3}
          placeholder="O que você quer lembrar?"
          className="input-field resize-y"
        />
        <div className="flex items-center justify-between gap-4 mt-4">
          <p className="text-xs text-on-surface-variant">
            No WhatsApp: <code className="text-primary">/nota</code> e o texto.
          </p>
          <button type="submit" disabled={salvando || !nova.trim()} className="btn-primary min-h-[44px] disabled:opacity-50">
            Guardar
          </button>
        </div>
      </form>

      <input
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        maxLength={100}
        placeholder="Buscar nas notas"
        aria-label="Buscar nas notas"
        className="input-field"
      />

      {erro ? (
        <div className="glass-card rounded-2xl border border-error/30 p-4 md:p-6 flex items-center gap-4">
          <span className="material-symbols-outlined text-error" aria-hidden="true">error</span>
          <p className="text-sm text-on-surface flex-1">Não foi possível carregar as notas.</p>
          <button onClick={() => carregar(busca.trim())} className="btn-ghost text-xs min-h-[44px]">Tentar de novo</button>
        </div>
      ) : notas === null ? (
        <SkeletonCard />
      ) : notas.length === 0 ? (
        <p className="text-sm text-on-surface-variant text-center py-8">
          {busca.trim() ? 'Nenhuma nota com esse texto.' : 'Nenhuma nota ainda.'}
        </p>
      ) : (
        <ul className="space-y-4">
          {notas.map((n) => (
            <li key={n.id} className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
              <div className="flex items-center gap-2">
                <p className="flex-1 min-w-0 text-xs text-on-surface-variant">
                  {formatDate(new Date(n.created_at), "dd/MM/yyyy 'às' HH:mm")}
                  {n.source === 'whatsapp' && ' · WhatsApp'}
                </p>
                {editando?.id !== n.id && (
                  <>
                    <button
                      onClick={() => setEditando({ id: n.id, texto: n.text })}
                      className="w-11 h-11 -my-2 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-primary"
                      aria-label="Editar nota"
                    >
                      <span className="material-symbols-outlined text-icone-md" aria-hidden="true">edit</span>
                    </button>
                    <button
                      onClick={() => setApagar(n)}
                      className="w-11 h-11 -my-2 -mr-2 flex items-center justify-center rounded-lg text-on-surface-variant hover:text-error"
                      aria-label="Apagar nota"
                    >
                      <span className="material-symbols-outlined text-icone-md" aria-hidden="true">delete</span>
                    </button>
                  </>
                )}
              </div>
              {editando?.id === n.id ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    value={editando.texto}
                    onChange={(e) => setEditando({ id: n.id, texto: e.target.value })}
                    maxLength={MAX_NOTA}
                    rows={4}
                    autoFocus
                    aria-label="Texto da nota"
                    className="input-field resize-y"
                  />
                  <div className="flex gap-2">
                    <button onClick={salvarEdicao} disabled={salvando || !editando.texto.trim()} className="btn-primary flex-1 justify-center min-h-[44px] disabled:opacity-50">
                      Salvar
                    </button>
                    <button onClick={() => setEditando(null)} className="btn-ghost flex-1 justify-center min-h-[44px]">Cancelar</button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-on-surface whitespace-pre-wrap break-words">{n.text}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {temMais && !erro && (
        <button onClick={() => carregar(busca.trim(), notas?.length ?? 0)} className="btn-ghost w-full justify-center min-h-[44px]">
          Ver mais
        </button>
      )}

      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Apagar nota"
        description="A nota será apagada de vez."
        confirmLabel="Apagar"
        variant="danger"
        loading={salvando}
      />
    </div>
  )
}

export default Notas
