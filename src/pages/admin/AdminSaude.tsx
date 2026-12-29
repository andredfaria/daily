import React, { useEffect, useState } from 'react'
import { getSaudeAdmin } from '../../api/admin'
import { horaCurta, rotuloAtividade, rotuloProvedor, rotuloTrava, tempoRelativo } from '../../utils/atividade'
import type { SaudeAdmin } from '../../types'

const CARD = 'glass-card rounded-2xl border border-outline-variant/50 p-5'

const Secao: React.FC<{ titulo: string; ajuda?: string; children: React.ReactNode }> = ({ titulo, ajuda, children }) => (
  <section className={CARD}>
    <h2 className="text-base font-semibold text-on-surface">{titulo}</h2>
    {ajuda && <p className="mt-0.5 text-xs text-on-surface-variant">{ajuda}</p>}
    <div className="mt-4">{children}</div>
  </section>
)

const Vazio: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-sm text-on-surface-variant">{children}</p>
)

const LinhaMensagem: React.FC<{ titulo: string; usuario: string | null; detalhe: string; erro: string | null }> = ({
  titulo, usuario, detalhe, erro,
}) => (
  <li className="py-2.5">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <p className="text-sm text-on-surface">{titulo} <span className="text-on-surface-variant">· {usuario ?? 'sem nome'}</span></p>
      <p className="text-xs text-on-surface-variant tabular-nums">{detalhe}</p>
    </div>
    {erro && <p className="mt-0.5 text-xs text-error break-words">{erro}</p>}
  </li>
)

const AdminSaude: React.FC = () => {
  const [dados, setDados] = useState<SaudeAdmin | null>(null)
  const [erro, setErro] = useState(false)

  useEffect(() => { getSaudeAdmin(7).then(setDados).catch(() => setErro(true)) }, [])

  if (erro) return <p className="text-sm text-error text-center py-8">Não foi possível carregar a saúde dos envios.</p>
  if (!dados) return <p className="text-sm text-on-surface-variant text-center py-8">Carregando…</p>

  const { sessao, cotas, envios, reenvios, indefinidos, ticks } = dados
  const maisLento = ticks.reduce((m, t) => Math.max(m, t.duration_ms ?? 0), 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Secao titulo="Sessão do WhatsApp">
        {!sessao ? <Vazio>Ainda não verificada.</Vazio> : (
          <div className="flex items-center gap-3">
            <span className={`material-symbols-outlined rounded-xl p-2 ${sessao.connected ? 'bg-tertiary/10 text-tertiary' : 'bg-error/10 text-error'}`} aria-hidden="true">
              {sessao.connected ? 'wifi' : 'wifi_off'}
            </span>
            <div>
              <p className="text-sm font-semibold text-on-surface">{sessao.connected ? 'Conectada' : `Fora do ar (${sessao.status})`}</p>
              <p className="text-xs text-on-surface-variant">
                {sessao.since && `desde ${horaCurta(sessao.since)}`}
                {sessao.checked_at && ` · verificada ${tempoRelativo(sessao.checked_at)}`}
              </p>
            </div>
          </div>
        )}
      </Secao>

      <Secao titulo="Agendador" ajuda="Duração dos ticks horários das últimas 24 horas.">
        {ticks.length === 0 ? <Vazio>Nenhum tick registrado.</Vazio> : (
          <p className="text-sm text-on-surface">
            Último às {ticks[0].tick_key.slice(11)}h
            {ticks[0].duration_ms != null && ` em ${(ticks[0].duration_ms / 1000).toFixed(1).replace('.', ',')} s`}
            <span className="text-on-surface-variant"> · mais lento {(maisLento / 1000).toFixed(1).replace('.', ',')} s</span>
          </p>
        )}
      </Secao>

      <Secao titulo="Envios por tipo" ajuda="Últimos 7 dias. Ignorado é envio que não precisava sair de novo.">
        {envios.length === 0 ? <Vazio>Nenhum envio no período.</Vazio> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-on-surface-variant">
                  <th scope="col" className="pb-2 font-medium">Mensagem</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Enviadas</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Falhas</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Ignoradas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {envios.map((e) => (
                  <tr key={e.tipo ?? '-'}>
                    <td className="py-2 text-on-surface">
                      {rotuloAtividade('msg_enviada', e.tipo)}
                      {e.ultima_falha && <span className="block text-xs text-on-surface-variant">última falha {tempoRelativo(e.ultima_falha)}</span>}
                    </td>
                    <td className="py-2 pl-3 text-right text-on-surface">{e.ok}</td>
                    <td className={`py-2 pl-3 text-right ${e.falha > 0 ? 'font-semibold text-error' : 'text-on-surface-variant'}`}>{e.falha}</td>
                    <td className="py-2 pl-3 text-right text-on-surface-variant">{e.ignorado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Secao>

      <Secao titulo="Uso das APIs no mês" ajuda="Requisições de cotação e do assistente. Onde há limite, os admins são avisados em 80% e 100%.">
        {cotas.length === 0 ? <Vazio>Nenhuma consulta neste mês.</Vazio> : (
          <ul className="space-y-3">
            {cotas.map((c) => (
              <li key={c.provedor}>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-on-surface">{rotuloProvedor(c.provedor)}</span>
                  <span className="text-on-surface-variant tabular-nums">
                    {c.requisicoes.toLocaleString('pt-BR')}{c.limite ? ` de ${c.limite.toLocaleString('pt-BR')}` : ''}
                  </span>
                </div>
                {c.pct != null && (
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-container" role="progressbar" aria-label={`Cota usada em ${rotuloProvedor(c.provedor)}`} aria-valuenow={Math.min(c.pct, 100)} aria-valuemin={0} aria-valuemax={100}>
                    <div className={`h-full rounded-full ${c.pct >= 100 ? 'bg-error' : c.pct >= 80 ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${Math.min(c.pct, 100)}%` }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Esperando reenvio" ajuda="Mensagens que com certeza não saíram e serão refeitas sozinhas.">
        {reenvios.length === 0 ? <Vazio>Nada na fila.</Vazio> : (
          <ul className="divide-y divide-outline-variant/30">
            {reenvios.map((r) => (
              <LinhaMensagem key={`${r.kind}-${r.id}`} titulo={rotuloTrava(r.kind)} usuario={r.user_name}
                detalhe={`próxima ${horaCurta(r.next_attempt_at)} · ${r.attempts} ${r.attempts === 1 ? 'tentativa' : 'tentativas'}`} erro={r.last_error} />
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Sem confirmação" ajuda="O WhatsApp não respondeu a tempo: podem ter chegado, então não são refeitas para não duplicar.">
        {indefinidos.length === 0 ? <Vazio>Nenhum envio em dúvida.</Vazio> : (
          <ul className="divide-y divide-outline-variant/30">
            {indefinidos.map((i) => (
              <LinhaMensagem key={i.id} titulo={rotuloTrava(i.kind)} usuario={i.user_name} detalhe={horaCurta(i.undefined_at)} erro={i.last_error} />
            ))}
          </ul>
        )}
      </Secao>
    </div>
  )
}

export default AdminSaude
