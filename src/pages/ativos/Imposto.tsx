import React, { useCallback, useEffect, useState } from 'react'
import { investimentosApi } from '../../api/investimentos'
import AvisoErro from '../../components/ui/AvisoErro'
import EstadoVazio from '../../components/ui/EstadoVazio'
import SeletorAno from '../../components/ui/SeletorAno'
import { nomeDoMes } from '../../components/ui/SeletorMes'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { GrupoIr, RelatorioIr } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { formatBRL, formatComSinal, formatDate, formatQuantidade } from '../../utils/format'
import { ROTULO_PROVENTO } from './Proventos'
import { Destaque } from '../../components/ui/Destaque'

const GRUPO: Record<GrupoIr, string> = { acoes: 'Ações', day_trade: 'Day trade', fii: 'FIIs', cripto: 'Cripto' }

const Secao: React.FC<{ titulo: string; texto?: string; children: React.ReactNode }> = ({ titulo, texto, children }) => (
  <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
    <h2 className="text-xl font-semibold text-on-surface">{titulo}</h2>
    {texto && <p className="text-xs text-on-surface-variant">{texto}</p>}
    <ul className="divide-y divide-outline-variant/30 mt-2">{children}</ul>
  </section>
)

/** Linha com nome à esquerda e até dois valores rotulados à direita. */
const Linha: React.FC<{ titulo: string; detalhe?: React.ReactNode; valores: Array<[string, string]> }> = ({ titulo, detalhe, valores }) => (
  <li className="py-4 text-sm tabular-nums sm:flex sm:items-baseline sm:justify-between sm:gap-6">
    <span className="block min-w-0">
      <span className="block font-semibold text-on-surface">{titulo}</span>
      {detalhe && <span className="block text-xs text-on-surface-variant">{detalhe}</span>}
    </span>
    <span className="mt-2 grid grid-cols-2 gap-4 sm:mt-0 sm:flex sm:shrink-0 sm:text-right">
      {valores.map(([rotulo, valor]) => (
        <span key={rotulo} className="sm:min-w-[7rem]">
          <span className="block text-xs text-on-surface-variant">{rotulo}</span>
          <span className="block font-semibold text-on-surface">{valor}</span>
        </span>
      ))}
    </span>
  </li>
)

const Imposto: React.FC = () => {
  const anoAtual = Number(hojeLocal().slice(0, 4))
  const [ano, setAno] = useState(anoAtual)
  const [dados, setDados] = useState<RelatorioIr | null>(null)
  const [erro, setErro] = useState(false)
  const [baixando, setBaixando] = useState(false)
  const { error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setDados(await investimentosApi.ir(ano))
    } catch {
      setErro(true)
    }
  }, [ano])
  useEffect(() => { carregar() }, [carregar])

  const baixar = async () => {
    setBaixando(true)
    try {
      await investimentosApi.baixarIr(ano)
    } catch {
      showError('Não consegui baixar o relatório.')
    } finally {
      setBaixando(false)
    }
  }

  if (erro) return <AvisoErro texto="Não foi possível montar o relatório." onTentar={carregar} />
  if (!dados) return <div className="space-y-4"><SkeletonCard /><SkeletonCard /></div>

  const vazio = !dados.bens.length && !dados.proventos.length && !dados.meses.length && !dados.rendaFixa.length
  if (vazio && dados.anos.length === 0) {
    return (
      <EstadoVazio icone="request_quote" titulo="Resumo para a declaração">
        <p>Com compras, vendas, proventos e renda fixa anotados, esta aba junta o que vai para o imposto de renda, ano a ano.</p>
      </EstadoVazio>
    )
  }

  const imposto = dados.meses.reduce((s, m) => s + m.imposto, 0)
  const fim = dados.ate.endsWith('-12-31') ? `31/12/${dados.ano}` : 'Hoje'
  const antes = `31/12/${dados.ano - 1}`

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SeletorAno ano={ano} onChange={setAno} de={Math.min(...dados.anos, ano)} ate={anoAtual} />
        <button onClick={baixar} disabled={baixando || vazio} className="btn-ghost min-h-[44px] disabled:opacity-50">
          <span className="material-symbols-outlined text-icone-md" aria-hidden="true">download</span>
          {baixando ? 'Baixando…' : 'Baixar CSV'}
        </button>
      </div>

      {dados.meses.length > 0 && <Destaque rotulo={`Imposto estimado nas vendas de ${dados.ano}`} valor={formatBRL(imposto)} />}

      <p className="text-sm text-on-surface-variant">
        Conta feita com o que você anotou aqui. Confira com os informes da corretora e do banco antes de pagar ou declarar.
      </p>

      {vazio && <p className="text-sm text-on-surface-variant">Nada para declarar em {ano}.</p>}

      {dados.meses.length > 0 && (
        <Secao
          titulo="Vendas mês a mês"
          texto={imposto > 0 ? 'O DARF vence no último dia útil do mês seguinte à venda.' : 'Sem imposto a pagar nas vendas do ano.'}
        >
          {dados.meses.map((m) => (
            <Linha
              key={`${m.mes}-${m.grupo}`}
              titulo={`${nomeDoMes(m.mes, 'MMMM')} · ${GRUPO[m.grupo]}`}
              detalhe={<>
                Vendeu {formatBRL(m.vendido)}
                {m.isento && ' · isento, dentro do limite do mês'}
                {m.compensado > 0 && ` · abateu ${formatBRL(m.compensado)} de prejuízo`}
                {m.imposto === 0 && m.prejuizoAcumulado > 0 && ` · ${formatBRL(m.prejuizoAcumulado)} de prejuízo a abater`}
              </>}
              valores={[
                [m.resultado < 0 ? 'Prejuízo' : 'Lucro', formatComSinal(m.resultado)],
                ['Imposto', formatBRL(m.imposto)],
              ]}
            />
          ))}
        </Secao>
      )}

      {dados.bens.length > 0 && (
        <Secao titulo="Bens e direitos" texto="Pelo que você pagou, não pela cotação.">
          {dados.bens.map((b) => (
            <Linha
              key={`${b.ticker}-${b.kind}`}
              titulo={b.ticker}
              detalhe={b.quantidade > 0 ? `${formatQuantidade(b.quantidade)} un.` : 'Vendido por completo'}
              valores={[[antes, formatBRL(b.custoAnterior)], [fim, formatBRL(b.custo)]]}
            />
          ))}
        </Secao>
      )}

      {dados.rendaFixa.length > 0 && (
        <Secao titulo="Renda fixa" texto="O rendimento só entra na declaração quando você resgata; o imposto já vem descontado pelo banco.">
          {dados.rendaFixa.map((t, i) => (
            <Linha
              key={`${t.nome}-${i}`}
              titulo={t.nome}
              detalhe={t.resgatado > 0
                ? `Resgatou ${formatBRL(t.resgatado)} · rendeu ${formatBRL(t.rendimento)}${t.imposto > 0 ? ` · ${formatBRL(t.imposto)} de imposto na fonte` : ''}`
                : `Aplicou ${formatBRL(t.aplicado)}`}
              valores={[
                [antes, t.saldoAnterior === null ? '—' : formatBRL(t.saldoAnterior)],
                [fim, t.saldo === null ? '—' : formatBRL(t.saldo)],
              ]}
            />
          ))}
        </Secao>
      )}

      {dados.proventos.length > 0 && (
        <Secao titulo="Proventos recebidos">
          {dados.proventos.map((p) => (
            <Linha key={`${p.ticker}-${p.tipo}`} titulo={p.ticker} detalhe={ROTULO_PROVENTO[p.tipo]} valores={[['No ano', formatBRL(p.total)]]} />
          ))}
        </Secao>
      )}

      <details className="text-sm text-on-surface-variant">
        <summary className="min-h-[44px] flex items-center cursor-pointer text-primary font-medium">Como a conta é feita</summary>
        <ul className="list-disc pl-6 space-y-2">
          <li>Ações: 15% sobre o lucro, com isenção quando as vendas do mês somam até R$ 20 mil. Day trade: 20%, sem isenção. FIIs: 20%, sem isenção.</li>
          <li>Cripto em corretora no Brasil: 15% sobre o lucro, com isenção até R$ 35 mil vendidos no mês.</li>
          <li>O prejuízo de ações, day trade e FIIs abate o lucro dos meses seguintes no mesmo grupo.</li>
          <li>ETF e BDR não têm a isenção de R$ 20 mil. Se estão cadastrados como ação, a conta daqui não separa.</li>
          <li>O imposto de até 0,005% retido pela corretora não é descontado, e DARF abaixo de R$ 10 se junta ao do mês seguinte.</li>
        </ul>
      </details>
      <p className="sr-only" role="status">Relatório de {dados.ano}, até {formatDate(dados.ate)}.</p>
    </div>
  )
}

export default Imposto
