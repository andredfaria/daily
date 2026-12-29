import React, { useCallback, useEffect, useState } from 'react'
import { planejamentoApi } from '../../api/planejamento'
import CardEconomia from '../../components/planejamento/CardEconomia'
import FormEconomia from '../../components/planejamento/FormEconomia'
import AvisoErro from '../../components/ui/AvisoErro'
import EstadoVazio from '../../components/ui/EstadoVazio'
import Modal from '../../components/ui/Modal'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { MetaEconomia } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { formatBRL } from '../../utils/format'

const Economias: React.FC = () => {
  const [metas, setMetas] = useState<MetaEconomia[] | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<string | null>(null) // 'nova' ou o id em edição
  const [apagar, setApagar] = useState<MetaEconomia | null>(null)
  const [apagando, setApagando] = useState(false)
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setMetas(await planejamentoApi.economias())
    } catch {
      setErro(true)
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const gravar = async (acao: () => Promise<void>, feito: string, falha: string): Promise<boolean> => {
    try {
      await acao()
      success(feito)
      await carregar()
      return true
    } catch (err) {
      showError(erroDaApi(err, falha))
      return false
    }
  }

  const confirmarApagar = async () => {
    if (!apagar) return
    setApagando(true)
    if (await gravar(() => planejamentoApi.apagarEconomia(apagar.id), 'Meta excluída.', 'Erro ao excluir a meta.')) setApagar(null)
    setApagando(false)
  }

  if (erro) return <AvisoErro texto="Não foi possível carregar as metas." onTentar={carregar} />
  if (!metas) return <div className="space-y-4"><SkeletonCard /><SkeletonCard /></div>

  const guardado = metas.reduce((s, m) => s + m.guardado, 0)

  return (
    <div className="space-y-5">
      {metas.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-on-surface-variant">
            <span className="text-on-surface font-semibold tabular-nums">{formatBRL(guardado)}</span> guardados
          </p>
          <button onClick={() => setForm('nova')} className="btn-primary min-h-[44px]">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Nova meta
          </button>
        </div>
      )}

      {form === 'nova' && (
        <FormEconomia
          onSalvar={(d) => gravar(() => planejamentoApi.criarEconomia(d), 'Meta criada!', 'Erro ao criar a meta.')}
          onCancelar={() => setForm(null)}
        />
      )}

      {metas.length === 0 && form !== 'nova' && (
        <EstadoVazio icone="savings" titulo="Junte para um objetivo">
          <p className="mb-4">Defina quanto e até quando, e anote o que for guardando. O app calcula quanto falta por mês.</p>
          <button onClick={() => setForm('nova')} className="btn-primary min-h-[44px] mx-auto">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Criar meta
          </button>
        </EstadoVazio>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {metas.map((m) => form === m.id ? (
          <FormEconomia
            key={m.id}
            inicial={m}
            onSalvar={(d) => gravar(() => planejamentoApi.editarEconomia(m.id, d), 'Meta atualizada!', 'Erro ao salvar a meta.')}
            onCancelar={() => setForm(null)}
          />
        ) : (
          <CardEconomia
            key={m.id}
            meta={m}
            onDepositar={(d) => gravar(() => planejamentoApi.depositar(m.id, d), d.retirada ? 'Retirada anotada.' : 'Valor guardado!', 'Erro ao salvar o lançamento.')}
            onApagarDeposito={(id) => gravar(() => planejamentoApi.apagarDeposito(m.id, id), 'Lançamento excluído.', 'Erro ao excluir o lançamento.')}
            onEditar={() => setForm(m.id)}
            onApagar={() => setApagar(m)}
          />
        ))}
      </div>

      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Excluir meta"
        description={`Excluir "${apagar?.name}" e os lançamentos dela? Não dá para desfazer.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={apagando}
      />
    </div>
  )
}

export default Economias
