import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { assetsApi } from '../../api/assets'
import { investimentosApi } from '../../api/investimentos'
import FormProvento from '../../components/ativos/FormProvento'
import ProventosPorMes from '../../components/ativos/ProventosPorMes'
import AvisoErro from '../../components/ui/AvisoErro'
import BotaoIcone from '../../components/ui/BotaoIcone'
import EstadoVazio from '../../components/ui/EstadoVazio'
import SeletorAno from '../../components/ui/SeletorAno'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { AssetWithQuote, Provento, ProventosResponse, TipoProvento } from '../../types'
import { hojeLocal } from '../../utils/datas'
import { erroDaApi } from '../../utils/erros'
import { formatBRL, formatDate } from '../../utils/format'

export const ROTULO_PROVENTO: Record<TipoProvento, string> = { dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento' }

const Proventos: React.FC = () => {
  const anoAtual = Number(hojeLocal().slice(0, 4))
  const [ano, setAno] = useState(anoAtual)
  const [dados, setDados] = useState<ProventosResponse | null>(null)
  const [ativos, setAtivos] = useState<AssetWithQuote[] | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<string | null>(null) // 'novo' ou o id em edição
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setDados(await investimentosApi.proventos(ano))
    } catch {
      setErro(true)
    }
  }, [ano])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => { assetsApi.list().then(setAtivos).catch(() => setErro(true)) }, [])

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

  const apagar = async (p: Provento) => {
    try {
      await investimentosApi.apagarProvento(p.id)
      await carregar()
      success('Provento excluído.', p.ativo === null ? undefined : {
        rotulo: 'Desfazer',
        onClick: () => gravar(
          () => investimentosApi.criarProvento({ ativo: p.ativo!, tipo: p.tipo, data: p.data, valor: p.valor }),
          'Provento de volta.', 'Não consegui desfazer.',
        ),
      })
    } catch (err) {
      showError(erroDaApi(err, 'Não consegui excluir o provento.'))
    }
  }

  if (erro) return <AvisoErro texto="Não foi possível carregar os proventos." onTentar={() => { carregar(); assetsApi.list().then(setAtivos).catch(() => setErro(true)) }} />
  if (!dados || !ativos) return <div className="space-y-4"><SkeletonCard /><SkeletonCard /></div>

  const primeiroAno = Math.min(...dados.anos, ano)
  const nunca = dados.anos.length === 0

  if (nunca && ativos.length === 0) {
    return (
      <EstadoVazio icone="payments" titulo="Dividendos, JCP e rendimentos">
        <p className="mb-4">Cadastre um ativo na carteira para anotar o que ele paga.</p>
        <Link to="/ativos/carteira" className="btn-primary min-h-[44px] inline-flex">Ir para a carteira</Link>
      </EstadoVazio>
    )
  }

  return (
    <div className="space-y-5">
      {!nunca && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SeletorAno ano={ano} onChange={setAno} de={primeiroAno} ate={anoAtual} />
          <button onClick={() => setForm('novo')} className="btn-primary min-h-[44px]">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Anotar provento
          </button>
        </div>
      )}

      {form === 'novo' && (
        <FormProvento
          ativos={ativos}
          onSalvar={(d) => gravar(() => investimentosApi.criarProvento(d), 'Provento anotado!', 'Não consegui salvar o provento.')}
          onCancelar={() => setForm(null)}
        />
      )}

      {nunca ? form !== 'novo' && (
        <EstadoVazio icone="payments" titulo="Anote o que seus ativos pagam">
          <p className="mb-4">Dividendos, JCP e rendimentos entram no retorno de cada ativo e no relatório de imposto.</p>
          <button onClick={() => setForm('novo')} className="btn-primary min-h-[44px] mx-auto">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Anotar provento
          </button>
        </EstadoVazio>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3">
            {[[`Recebido em ${ano}`, dados.total], ['Últimos 12 meses', dados.ultimos_12_meses]].map(([rotulo, valor]) => (
              <div key={rotulo} className="glass-card rounded-2xl border border-outline-variant/50 p-4">
                <dt className="text-xs text-on-surface-variant">{rotulo}</dt>
                <dd className="text-xl font-bold text-on-surface">{formatBRL(Number(valor))}</dd>
              </div>
            ))}
          </dl>

          {dados.itens.length > 0 && <ProventosPorMes ano={ano} porMes={dados.por_mes} />}

          <section className="glass-card rounded-2xl border border-outline-variant/50 p-5">
            <h2 className="text-base font-semibold text-on-surface mb-1">Pagamentos</h2>
            {dados.itens.length === 0 ? (
              <p className="text-sm text-on-surface-variant py-2">Nenhum provento em {ano}.</p>
            ) : (
              <ul className="divide-y divide-outline-variant/30">
                {dados.itens.map((p) => form === p.id ? (
                  <li key={p.id} className="py-3">
                    <FormProvento
                      inicial={p}
                      ativos={ativos}
                      onSalvar={(d) => gravar(() => investimentosApi.editarProvento(p.id, d), 'Provento corrigido.', 'Não consegui salvar o provento.')}
                      onCancelar={() => setForm(null)}
                    />
                  </li>
                ) : (
                  <li key={p.id} className="flex items-center gap-3 py-1.5 text-sm">
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-on-surface">{p.ticker}</span>
                      <span className="block text-xs text-on-surface-variant tabular-nums">{ROTULO_PROVENTO[p.tipo]} · {formatDate(p.data, 'dd/MM/yy')}</span>
                    </span>
                    <span className="font-semibold text-on-surface tabular-nums">{formatBRL(p.valor)}</span>
                    <span className="flex -mr-2">
                      <BotaoIcone icone="edit" rotulo={`Editar provento de ${p.ticker} de ${formatDate(p.data, 'dd/MM')}`} onClick={() => setForm(p.id)} />
                      <BotaoIcone icone="delete" rotulo={`Excluir provento de ${p.ticker} de ${formatDate(p.data, 'dd/MM')}`} perigo className="-ml-2" onClick={() => apagar(p)} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export default Proventos
