import React, { useCallback, useEffect, useState } from 'react'
import { planejamentoApi } from '../../api/planejamento'
import AvisoErro from '../../components/ui/AvisoErro'
import BotaoIcone from '../../components/ui/BotaoIcone'
import EstadoVazio from '../../components/ui/EstadoVazio'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { Assinatura, AssinaturasResponse } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { formatBRL, formatDate } from '../../utils/format'
import { rotuloAssinatura } from '../../utils/planejamento'

const Linha: React.FC<{ a: Assinatura; acao: React.ReactNode }> = ({ a, acao }) => (
  <li className="flex items-center gap-2 py-2">
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-medium text-on-surface truncate">{a.nome}</span>
      <span className="block text-xs text-on-surface-variant tabular-nums">
        {rotuloAssinatura(a)}
        {a.origem === 'conta' ? ' · em Contas' : a.ultima && ` · última em ${formatDate(a.ultima, 'dd/MM')}`}
      </span>
      {a.valorAnterior !== null && (
        <span className={`block text-xs tabular-nums ${a.valor > a.valorAnterior ? 'text-error' : 'text-tertiary'}`}>
          {a.valor > a.valorAnterior ? 'Subiu' : 'Baixou'}: a cobrança anterior foi de {formatBRL(a.valorAnterior)}
        </span>
      )}
    </span>
    <span className="text-right">
      <span className="block text-sm font-semibold text-on-surface tabular-nums">{formatBRL(a.totalAnual)}</span>
      <span className="block text-xs text-on-surface-variant">por ano</span>
    </span>
    {acao}
  </li>
)

const Assinaturas: React.FC = () => {
  const [dados, setDados] = useState<AssinaturasResponse | null>(null)
  const [erro, setErro] = useState(false)
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setDados(await planejamentoApi.assinaturas())
    } catch {
      setErro(true)
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const ignorar = async (a: Assinatura, sim: boolean) => {
    try {
      setDados(await planejamentoApi.ignorarAssinatura(a.chave, sim))
      if (sim) success(`"${a.nome}" saiu da lista.`, { rotulo: 'Desfazer', onClick: () => ignorar(a, false) })
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao atualizar a lista.'))
    }
  }

  if (erro) return <AvisoErro texto="Não foi possível carregar as assinaturas." onTentar={carregar} />
  if (!dados) return <SkeletonCard />

  return (
    <div className="space-y-6 md:space-y-8">
      {dados.itens.length === 0 ? (
        <EstadoVazio icone="subscriptions" titulo="Nenhuma assinatura encontrada">
          <p>
            Aparecem aqui os gastos que se repetem todo mês (ou todo ano) com o mesmo nome e valor parecido, e as contas
            na categoria Assinaturas.
          </p>
        </EstadoVazio>
      ) : (
        <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
          <div>
            <h2 className="text-sm font-medium text-on-surface-variant">
              {dados.itens.length === 1 ? '1 assinatura custa' : `${dados.itens.length} assinaturas custam`} por ano
            </h2>
            <p className="text-3xl font-semibold tracking-tight text-on-surface tabular-nums">{formatBRL(dados.totalAnual)}</p>
            <p className="text-xs text-on-surface-variant mt-1 tabular-nums">
              {formatBRL(dados.totalMensal)} por mês, em média. Encontradas pelos gastos que se repetem e pelas contas na categoria Assinaturas.
            </p>
          </div>
          <ul className="divide-y divide-outline-variant/30">
            {dados.itens.map((a) => (
              <Linha key={a.chave} a={a} acao={<BotaoIcone icone="close" rotulo={`${a.nome} não é assinatura`} onClick={() => ignorar(a, true)} />} />
            ))}
          </ul>
        </section>
      )}

      {dados.ignoradas.length > 0 && (
        <details className="group glass-card rounded-2xl border border-outline-variant/50 px-6">
          <summary className="flex items-center justify-between gap-4 min-h-[48px] cursor-pointer list-none text-sm font-medium text-on-surface-variant">
            Fora da lista ({dados.ignoradas.length})
            <span className="material-symbols-outlined transition-transform group-open:rotate-180" aria-hidden="true">expand_more</span>
          </summary>
          <ul className="divide-y divide-outline-variant/30 pb-4">
            {dados.ignoradas.map((a) => (
              <Linha key={a.chave} a={a} acao={<BotaoIcone icone="undo" rotulo={`Voltar a contar ${a.nome}`} onClick={() => ignorar(a, false)} />} />
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export default Assinaturas
