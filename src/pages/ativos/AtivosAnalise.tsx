import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { assetsApi } from '../../api/assets'
import { investimentosApi } from '../../api/investimentos'
import type { AlocacaoAlvo, AssetBenchmarkResponse, AssetHistoryPoint, AssetWithQuote, RendaFixaResponse } from '../../types'
import { agregarPosicao, alocacaoPorTipo, resultadoPorAtivo, retornoTotal, valorPorClasse } from '../../utils/assetAnalytics'
import { StatCard } from '../../components/ui/StatCard'
import { AlocacaoPorTipo } from '../../components/ativos/analise/AlocacaoPorTipo'
import { ResultadoPorAtivo } from '../../components/ativos/analise/ResultadoPorAtivo'
import { EvolucaoPatrimonio } from '../../components/ativos/analise/EvolucaoPatrimonio'
import { CarteiraVsIndices } from '../../components/ativos/analise/CarteiraVsIndices'
import { ReguaAlvoStop } from '../../components/ativos/analise/ReguaAlvoStop'
import { MetaAlocacao } from '../../components/ativos/analise/MetaAlocacao'
import { formatBRL, formatComSinal, formatDate } from '../../utils/format'

const AtivosAnalise: React.FC = () => {
  const navigate = useNavigate()
  const [ativos, setAtivos] = useState<AssetWithQuote[]>([])
  const [pontos, setPontos] = useState<AssetHistoryPoint[]>([])
  const [comparativo, setComparativo] = useState<AssetBenchmarkResponse | null>(null)
  const [rendaFixa, setRendaFixa] = useState<RendaFixaResponse | null>(null)
  const [alvo, setAlvo] = useState<AlocacaoAlvo | null>(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(false)

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro(false)
    const [listaR, histR, compR, fixaR, alvoR] = await Promise.allSettled([
      assetsApi.list(),
      assetsApi.history(90),
      assetsApi.benchmark(90),
      investimentosApi.rendaFixa(),
      investimentosApi.alocacao(),
    ])
    if (listaR.status === 'fulfilled') setAtivos(listaR.value)
    if (histR.status === 'fulfilled') setPontos(histR.value.pontos)
    setComparativo(compR.status === 'fulfilled' ? compR.value : null)
    if (fixaR.status === 'fulfilled') setRendaFixa(fixaR.value)
    setAlvo(alvoR.status === 'fulfilled' ? alvoR.value : null)
    // Sem a renda fixa o patrimônio sairia menor que o real, então também é erro.
    setErro(listaR.status === 'rejected' || fixaR.status === 'rejected')
    setLoading(false)
  }, [])

  useEffect(() => { carregar() }, [carregar])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <span aria-hidden="true" className="material-symbols-outlined text-primary text-4xl animate-spin">progress_activity</span>
      </div>
    )
  }

  if (erro) {
    return (
      <div className="glass-card rounded-2xl border border-error/30 p-4 flex items-center gap-3">
        <span aria-hidden="true" className="material-symbols-outlined text-error">error</span>
        <p className="text-sm text-on-surface flex-1">Erro ao carregar a carteira.</p>
        <button onClick={carregar} className="btn-ghost text-xs min-h-[44px]">Tentar de novo</button>
      </div>
    )
  }

  const titulos = rendaFixa?.titulos ?? []
  if (ativos.length === 0 && titulos.length === 0) {
    return (
      <div className="glass-card rounded-2xl border border-outline-variant/50 p-12 text-center">
        <span aria-hidden="true" className="material-symbols-outlined text-4xl text-on-surface-variant mb-3 block">trending_up</span>
        <p className="text-on-surface font-semibold mb-1">Carteira vazia</p>
        <p className="text-sm text-on-surface-variant mb-4">Cadastre um ativo para ver a análise aqui.</p>
        <button onClick={() => navigate('/ativos/carteira')} className="btn-primary mx-auto">
          <span aria-hidden="true" className="material-symbols-outlined text-lg">add</span>
          Adicionar Ativo
        </button>
      </div>
    )
  }

  const posicao = agregarPosicao(ativos)
  const fixa = rendaFixa?.total ?? { aplicado: 0, bruto: 0, liquido: 0 }
  const titulosAbertos = titulos.filter((t) => !t.encerrado_em).length
  const retorno = retornoTotal(ativos, titulos)
  const positivo = retorno.valor >= 0
  const desatualizados = ativos.filter((a) => a.quote_stale && a.last_quote_at !== null)

  return (
    <div className="space-y-6">
      {desatualizados.length > 0 && (
        <div className="glass-card rounded-2xl border border-outline-variant/50 p-3 flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-warning text-lg">schedule</span>
          <p className="text-xs text-on-surface-variant">
            {desatualizados.length === 1 ? 'Uma cotação é' : `${desatualizados.length} cotações são`} de{' '}
            {formatDate(desatualizados[0].last_quote_at!)} — mercado fechado.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          icon="account_balance_wallet"
          label="Patrimônio"
          value={formatBRL(posicao.patrimonio + fixa.bruto)}
          sub={fixa.bruto > 0 && posicao.patrimonio > 0 ? `${formatBRL(fixa.bruto)} em renda fixa` : undefined}
          iconColor="text-primary"
          iconBg="bg-primary/15"
        />
        <StatCard
          icon="payments"
          label="Investido"
          value={formatBRL(posicao.investido + fixa.aplicado)}
          iconColor="text-on-surface-variant"
          iconBg="bg-surface-container-high"
        />
        <StatCard
          icon={positivo ? 'trending_up' : 'trending_down'}
          label="Retorno total"
          value={formatComSinal(retorno.valor)}
          sub={[
            retorno.pct === null ? null : `${positivo ? '+' : '−'}${Math.abs(retorno.pct).toFixed(1).replace('.', ',')}%`,
            posicao.proventos > 0 || posicao.realizado !== 0 ? 'com vendas e proventos' : null,
          ].filter(Boolean).join(' · ') || undefined}
          iconColor={positivo ? 'text-tertiary' : 'text-error'}
          iconBg={positivo ? 'bg-tertiary/15' : 'bg-error/15'}
        />
        <StatCard
          icon="inventory_2"
          label="Ativos"
          value={posicao.comPosicao}
          sub={[
            titulosAbertos > 0 ? `${titulosAbertos} ${titulosAbertos === 1 ? 'título' : 'títulos'} de renda fixa` : null,
            posicao.watchlist > 0 ? `${posicao.watchlist} em observação` : null,
            posicao.semCotacao > 0 ? `${posicao.semCotacao} sem cotação` : null,
          ].filter(Boolean).join(' · ') || undefined}
          iconColor="text-primary"
          iconBg="bg-primary/15"
        />
      </div>

      <EvolucaoPatrimonio pontos={pontos} desde={pontos.length > 0 ? pontos[0].date : null} />

      {ativos.length > 0 && <CarteiraVsIndices dados={comparativo} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <AlocacaoPorTipo fatias={alocacaoPorTipo(ativos, fixa.bruto)} />
        {alvo && <MetaAlocacao valores={valorPorClasse(ativos, fixa.bruto)} alvo={alvo} onMudou={setAlvo} />}
        {ativos.length > 0 && <ResultadoPorAtivo resultados={resultadoPorAtivo(ativos)} />}
        {ativos.length > 0 && <ReguaAlvoStop ativos={ativos} />}
      </div>
    </div>
  )
}

export default AtivosAnalise
