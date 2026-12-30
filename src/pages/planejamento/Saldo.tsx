import React, { useCallback, useEffect, useState } from 'react'
import { planejamentoApi } from '../../api/planejamento'
import FormReceita from '../../components/planejamento/FormReceita'
import AvisoErro from '../../components/ui/AvisoErro'
import BotaoIcone from '../../components/ui/BotaoIcone'
import Modal from '../../components/ui/Modal'
import SeletorMes, { nomeDoMes } from '../../components/ui/SeletorMes'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { Receita, SaldoDoMes } from '../../types'
import { hojeLocal, mesLocal, somarMeses } from '../../utils/datas'
import { erroDaApi } from '../../utils/erros'
import { formatBRL, formatDate } from '../../utils/format'

// Os vencimentos das contas existem até 12 meses à frente.
const MESES_A_FRENTE = 11

const LinhaDoSaldo: React.FC<{ rotulo: string; valor: number; escala: number; cor: string; detalhe?: string }> = ({
  rotulo, valor, escala, cor, detalhe,
}) => (
  <li className="space-y-1">
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <span className="text-on-surface">{rotulo}</span>
      <span className="font-semibold text-on-surface tabular-nums">{formatBRL(valor)}</span>
    </div>
    <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden" aria-hidden="true">
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${escala > 0 ? Math.min(100, (valor / escala) * 100) : 0}%` }} />
    </div>
    {detalhe && <p className="text-xs text-on-surface-variant tabular-nums">{detalhe}</p>}
  </li>
)

const Saldo: React.FC = () => {
  const [mes, setMes] = useState(mesLocal())
  const [saldo, setSaldo] = useState<SaldoDoMes | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<string | null>(null) // 'nova' ou o id em edição
  const [apagar, setApagar] = useState<Receita | null>(null)
  const [apagando, setApagando] = useState(false)
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setSaldo(await planejamentoApi.saldo(mes))
    } catch {
      setErro(true)
    }
  }, [mes])

  useEffect(() => { setForm(null); carregar() }, [carregar])

  /** Grava e recarrega; devolve false (com o aviso na tela) quando não deu. */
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
    if (await gravar(() => planejamentoApi.apagarReceita(apagar.id, mes), 'Receita excluída.', 'Erro ao excluir a receita.')) setApagar(null)
    setApagando(false)
  }

  if (erro) return <AvisoErro texto="Não foi possível carregar o saldo." onTentar={carregar} />

  // A troca de mês mantém o anterior na tela até o novo chegar.
  const dados = saldo
  const hoje = hojeLocal()
  const saidas = dados ? dados.contas.total + dados.gastos : 0
  const escala = dados ? Math.max(dados.receitas.total, saidas) : 0
  const maiorDoHistorico = Math.max(...(dados?.historico.flatMap((h) => [h.receitas, h.saidas]) ?? []), 0)

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="flex -ml-2">
        <SeletorMes mes={mes} onChange={setMes} ate={somarMeses(mesLocal(), MESES_A_FRENTE)} />
      </div>

      {!dados ? (
        <><SkeletonCard /><SkeletonCard /></>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-6">
            <div>
              <h2 className="text-sm font-medium text-on-surface-variant">
                {mes > hoje.slice(0, 7) ? 'Saldo previsto' : 'Saldo do mês'}
              </h2>
              <p className={`text-3xl font-semibold tracking-tight tabular-nums ${dados.saldo < 0 ? 'text-error' : 'text-on-surface'}`}>
                {formatBRL(dados.saldo)}
              </p>
              <p className="text-xs text-on-surface-variant mt-1">
                Receitas menos contas (pagas e a pagar) menos gastos do dia a dia.
              </p>
            </div>
            <ul className="space-y-4">
              <LinhaDoSaldo
                rotulo="Receitas" valor={dados.receitas.total} escala={escala} cor="bg-tertiary"
                detalhe={dados.receitas.total > dados.receitas.recebido
                  ? `${formatBRL(dados.receitas.recebido)} recebidos, ${formatBRL(dados.receitas.total - dados.receitas.recebido)} a receber`
                  : undefined}
              />
              <LinhaDoSaldo
                rotulo="Contas" valor={dados.contas.total} escala={escala} cor="bg-primary"
                detalhe={dados.contas.aberto > 0 ? `${formatBRL(dados.contas.pago)} pagos, ${formatBRL(dados.contas.aberto)} em aberto` : undefined}
              />
              <LinhaDoSaldo rotulo="Gastos do dia a dia" valor={dados.gastos} escala={escala} cor="bg-secondary" />
            </ul>
            {dados.guardado !== 0 && (
              <p className="text-xs text-on-surface-variant border-t border-outline-variant/30 pt-4 tabular-nums">
                {dados.guardado > 0
                  ? `${formatBRL(dados.guardado)} guardados nas metas de economia neste mês (não descontados do saldo).`
                  : `${formatBRL(-dados.guardado)} retirados das metas de economia neste mês (não somados ao saldo).`}
              </p>
            )}
          </section>

          <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl font-semibold text-on-surface">Receitas</h2>
              {form === null && <BotaoIcone icone="add" rotulo="Nova receita" onClick={() => setForm('nova')} />}
            </div>
            {form === 'nova' && (
              <FormReceita
                dia={mes === hoje.slice(0, 7) ? hoje : `${mes}-01`}
                onSalvar={(d) => gravar(() => planejamentoApi.criarReceita(d), 'Receita salva!', 'Erro ao salvar a receita.')}
                onCancelar={() => setForm(null)}
              />
            )}
            {dados.receitas.itens.length === 0 && form === null && (
              <p className="text-sm text-on-surface-variant">
                Nenhuma receita em {nomeDoMes(mes, 'MMMM').toLowerCase()}. Inclua salário e outras entradas para ver quanto sobra.
              </p>
            )}
            <ul className="divide-y divide-outline-variant/30">
              {dados.receitas.itens.map((r) => form === r.id ? (
                <li key={r.id} className="py-4">
                  <FormReceita
                    inicial={r}
                    dia={r.data}
                    onSalvar={(d) => gravar(() => planejamentoApi.editarReceita(r.id, mes, d), 'Receita atualizada!', 'Erro ao salvar a receita.')}
                    onCancelar={() => setForm(null)}
                  />
                </li>
              ) : (
                <li key={r.id} className="flex items-center gap-2 py-1">
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-on-surface truncate">{r.name}</span>
                    <span className="block text-xs text-on-surface-variant">
                      {r.kind === 'monthly' ? `Todo mês, dia ${Number(r.received_on.slice(8, 10))}` : formatDate(r.data, 'dd/MM')}
                      {r.data > hoje && ' · a receber'}
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-on-surface tabular-nums">{formatBRL(r.amount)}</span>
                  <BotaoIcone icone="edit" rotulo={`Editar receita ${r.name}`} onClick={() => setForm(r.id)} />
                  <BotaoIcone icone="delete" rotulo={`Excluir receita ${r.name}`} perigo className="-ml-2" onClick={() => setApagar(r)} />
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 lg:col-span-2">
            <h2 className="text-xl font-semibold text-on-surface">Últimos meses</h2>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant mb-4">
              <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-tertiary" aria-hidden="true" />Receitas</span>
              <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-primary" aria-hidden="true" />Contas e gastos</span>
            </p>
            <ul className="space-y-1">
              {[...dados.historico].reverse().map((h) => (
                <li key={h.mes}>
                  <button
                    onClick={() => setMes(h.mes)}
                    aria-current={h.mes === mes ? 'date' : undefined}
                    className={`w-full min-h-[44px] px-2 py-2 rounded-lg text-left space-y-2 cursor-pointer transition-colors ${
                      h.mes === mes ? 'bg-primary/10' : 'hover:bg-surface-container-high'
                    }`}
                  >
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-on-surface">{nomeDoMes(h.mes, 'MMM/yy')}</span>
                      <span className={`font-semibold tabular-nums ${h.saldo < 0 ? 'text-error' : 'text-on-surface'}`}>{formatBRL(h.saldo)}</span>
                    </span>
                    {([['Receitas', h.receitas, 'bg-tertiary'], ['Contas e gastos', h.saidas, 'bg-primary']] as const).map(([nome, valor, cor]) => (
                      <span key={nome} className="flex items-center gap-2">
                        <span className="flex-1 h-1.5 rounded-full overflow-hidden" aria-hidden="true">
                          <span className={`block h-full rounded-full ${cor}`} style={{ width: `${maiorDoHistorico > 0 ? (valor / maiorDoHistorico) * 100 : 0}%` }} />
                        </span>
                        <span className="w-24 text-right text-xs text-on-surface-variant tabular-nums">
                          <span className="sr-only">{nome}: </span>{formatBRL(valor)}
                        </span>
                      </span>
                    ))}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <Modal
        isOpen={!!apagar}
        onClose={() => setApagar(null)}
        onConfirm={confirmarApagar}
        title="Excluir receita"
        description={apagar?.kind === 'monthly'
          ? `"${apagar.name}" deixa de contar a partir de ${nomeDoMes(mes).toLowerCase()}. Os meses anteriores ficam como estavam.`
          : `Excluir "${apagar?.name}"?`}
        confirmLabel="Excluir"
        variant="danger"
        loading={apagando}
      />
    </div>
  )
}

export default Saldo
