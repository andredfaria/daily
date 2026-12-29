import React, { useCallback, useEffect, useState } from 'react'
import { investimentosApi } from '../../api/investimentos'
import CardTitulo from '../../components/ativos/CardTitulo'
import FormTitulo from '../../components/ativos/FormTitulo'
import ResgatarTitulo from '../../components/ativos/ResgatarTitulo'
import AvisoErro from '../../components/ui/AvisoErro'
import EstadoVazio from '../../components/ui/EstadoVazio'
import Modal from '../../components/ui/Modal'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { RendaFixaResponse, TituloRendaFixa } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { formatBRL, formatComSinal, formatDate } from '../../utils/format'

const RendaFixa: React.FC = () => {
  const [dados, setDados] = useState<RendaFixaResponse | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<string | null>(null) // 'novo' ou o id em edição
  const [resgatar, setResgatar] = useState<TituloRendaFixa | null>(null)
  const [apagar, setApagar] = useState<TituloRendaFixa | null>(null)
  const [apagando, setApagando] = useState(false)
  const [verEncerrados, setVerEncerrados] = useState(false)
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setDados(await investimentosApi.rendaFixa())
    } catch {
      setErro(true)
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  // Toda gravação devolve a lista já recalculada.
  const gravar = async (acao: () => Promise<RendaFixaResponse>, feito: string, falha: string): Promise<boolean> => {
    try {
      setDados(await acao())
      success(feito)
      return true
    } catch (err) {
      showError(erroDaApi(err, falha))
      return false
    }
  }

  const confirmarApagar = async () => {
    if (!apagar) return
    setApagando(true)
    if (await gravar(() => investimentosApi.apagarTitulo(apagar.id), 'Título excluído.', 'Não consegui excluir o título.')) setApagar(null)
    setApagando(false)
  }

  if (erro) return <AvisoErro texto="Não foi possível carregar a renda fixa." onTentar={carregar} />
  if (!dados) return <div className="space-y-4"><SkeletonCard /><SkeletonCard /></div>

  const abertos = dados.titulos.filter((t) => !t.encerrado_em)
  const encerrados = dados.titulos.filter((t) => t.encerrado_em)
  const { aplicado, bruto, liquido } = dados.total

  return (
    <div className="space-y-5">
      {dados.titulos.length > 0 && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs text-on-surface-variant">Vale hoje, antes do imposto</p>
            <p className="text-3xl font-bold text-on-surface">{formatBRL(bruto)}</p>
            <p className="text-sm text-on-surface-variant tabular-nums">
              {formatBRL(aplicado)} aplicados · {formatBRL(liquido)} líquidos
            </p>
          </div>
          <button onClick={() => setForm('novo')} className="btn-primary min-h-[44px]">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Novo título
          </button>
        </div>
      )}

      {dados.sem_indice > 0 && (
        <p role="status" className="text-sm text-warning">
          O Banco Central não respondeu agora. {dados.sem_indice === 1 ? 'Um título aparece' : `${dados.sem_indice} títulos aparecem`} pelo valor aplicado.
        </p>
      )}

      {form === 'novo' && (
        <FormTitulo
          onSalvar={(d) => gravar(() => investimentosApi.criarTitulo(d), 'Título adicionado!', 'Não consegui salvar o título.')}
          onCancelar={() => setForm(null)}
        />
      )}

      {dados.titulos.length === 0 && form !== 'novo' && (
        <EstadoVazio icone="account_balance" titulo="CDB, Tesouro, LCI e outros">
          <p className="mb-4">Informe quanto aplicou e a taxa. O app calcula quanto vale hoje e quanto sobra depois do imposto.</p>
          <button onClick={() => setForm('novo')} className="btn-primary min-h-[44px] mx-auto">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Adicionar título
          </button>
        </EstadoVazio>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {abertos.map((t) => form === t.id ? (
          <FormTitulo
            key={t.id}
            inicial={t}
            onSalvar={(d) => gravar(() => investimentosApi.editarTitulo(t.id, d), 'Título atualizado.', 'Não consegui salvar o título.')}
            onCancelar={() => setForm(null)}
          />
        ) : (
          <CardTitulo key={t.id} titulo={t} onEditar={() => setForm(t.id)} onResgatar={() => setResgatar(t)} onApagar={() => setApagar(t)} />
        ))}
      </div>

      {abertos.length > 0 && (
        <p className="text-xs text-on-surface-variant">
          Valores estimados pela taxa contratada. O Tesouro vendido antes do vencimento sai a preço de mercado, que pode ser diferente.
        </p>
      )}

      {encerrados.length > 0 && (
        <section>
          <button onClick={() => setVerEncerrados((v) => !v)} aria-expanded={verEncerrados} className="btn-ghost min-h-[44px] -ml-4">
            Resgatados ({encerrados.length})
            <span className={`material-symbols-outlined text-lg transition-transform ${verEncerrados ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
          </button>
          {verEncerrados && (
            <ul className="glass-card rounded-2xl border border-outline-variant/50 px-5 py-2 divide-y divide-outline-variant/30">
              {encerrados.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 py-2 text-sm">
                  <span className="flex-1 min-w-[10rem]">
                    <span className="block text-on-surface">{t.nome}</span>
                    <span className="block text-xs text-on-surface-variant tabular-nums">
                      {formatBRL(t.hoje?.bruto ?? t.valor)} em {formatDate(t.encerrado_em!, 'dd/MM/yy')}
                      {t.hoje && ` · rendeu ${formatComSinal(t.hoje.rendimento)}`}
                    </span>
                  </span>
                  <button
                    onClick={() => gravar(() => investimentosApi.desfazerResgate(t.id), 'Resgate desfeito.', 'Não consegui desfazer o resgate.')}
                    className="btn-ghost min-h-[44px]"
                  >
                    Desfazer resgate
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {resgatar && (
        <ResgatarTitulo
          titulo={resgatar}
          onResgatar={(d) => gravar(() => investimentosApi.resgatar(resgatar.id, d), 'Resgate registrado.', 'Não consegui registrar o resgate.')}
          onFechar={() => setResgatar(null)}
        />
      )}
      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Excluir título"
        description={`Excluir "${apagar?.nome}"? Se você resgatou, use Resgatar: assim ele continua no relatório de imposto.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={apagando}
      />
    </div>
  )
}

export default RendaFixa
