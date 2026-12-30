import React, { useEffect, useState } from 'react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { agendaApi, type LinkAgenda } from '../../api/agenda'
import { useToast } from '../../context/ToastContext'

/** Link ICS com os vencimentos em aberto, para assinar no celular ou no Google Agenda. */
const AgendaCard: React.FC = () => {
  const { success, error: showError } = useToast()
  const [feed, setFeed] = useState<LinkAgenda | null | undefined>(undefined)
  const [link, setLink] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    agendaApi.get().then(setFeed).catch(() => setFeed(null))
  }, [])

  const executar = async (acao: () => Promise<void>, falha: string) => {
    setOcupado(true)
    try {
      await acao()
    } catch {
      showError(falha)
    } finally {
      setOcupado(false)
    }
  }

  const gerar = () => executar(async () => {
    const r = await agendaApi.create()
    setLink(window.location.origin + r.path)
    setFeed(r.feed)
  }, 'Não foi possível gerar o link.')

  const alternarValor = () => executar(async () => {
    setFeed(await agendaApi.mostrarValor(!feed?.show_amount))
  }, 'Não foi possível salvar.')

  const revogar = () => executar(async () => {
    await agendaApi.revoke()
    setFeed(null)
    setLink(null)
    success('Link desativado')
  }, 'Não foi possível desativar o link.')

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link!)
      success('Link copiado')
    } catch {
      showError('Não foi possível copiar. Selecione e copie à mão.')
    }
  }

  return (
    <div className="section-card">
      <div className="flex items-center gap-2 mb-2">
        <span className="material-symbols-outlined text-primary" aria-hidden="true">calendar_month</span>
        <h2 className="text-base font-semibold text-on-surface">Vencimentos na agenda</h2>
      </div>
      <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
        Um link para o Calendário do iPhone ou o Google Agenda mostrar as contas em aberto no dia do vencimento. Quem decide
        de quanto em quanto tempo atualizar é o aplicativo de agenda, então o lembrete no WhatsApp continua sendo o aviso em dia.
      </p>

      {link && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 mb-4">
          <p className="text-sm font-medium text-on-surface mb-1">Seu link</p>
          <p className="text-xs text-on-surface-variant mb-2 leading-relaxed">
            Ele aparece só agora, e quem tiver o link vê seus vencimentos. No Google Agenda (pelo computador): Outras agendas ›
            Do URL.
          </p>
          <code className="block break-all text-xs bg-surface-container rounded-lg p-2 mb-2 select-all">{link}</code>
          <div className="flex flex-wrap gap-2">
            <button onClick={copiar} className="btn-primary flex-1 justify-center min-h-[44px]">
              <span className="material-symbols-outlined text-lg" aria-hidden="true">content_copy</span>
              Copiar
            </button>
            {/* webcal:// abre direto a tela de assinatura do iPhone e do Mac. */}
            <a href={link.replace(/^https?:/, 'webcal:')} className="btn-ghost flex-1 justify-center min-h-[44px] whitespace-nowrap">
              <span className="material-symbols-outlined text-lg" aria-hidden="true">event_available</span>
              Abrir no iPhone
            </a>
          </div>
        </div>
      )}

      {feed === undefined ? (
        <div className="h-12 rounded-xl bg-surface-container animate-pulse" />
      ) : feed ? (
        <>
          <label className="flex items-center gap-3 min-h-[44px] text-sm text-on-surface cursor-pointer">
            <input type="checkbox" checked={feed.show_amount} onChange={alternarValor} disabled={ocupado} className="w-5 h-5 accent-primary" />
            Mostrar o valor das contas
          </label>
          <p className="text-xs text-on-surface-variant mb-2">
            {feed.last_used_at
              ? `Consultado há ${formatDistanceToNow(parseISO(feed.last_used_at), { locale: ptBR })}`
              : 'Nenhuma agenda consultou o link ainda'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={gerar} disabled={ocupado} className="btn-ghost flex-1 justify-center min-h-[44px] whitespace-nowrap">
              <span className="material-symbols-outlined text-lg" aria-hidden="true">refresh</span>
              Trocar link
            </button>
            <button
              onClick={revogar}
              disabled={ocupado}
              className="flex-1 min-h-[44px] px-4 rounded-xl text-sm font-medium text-error hover:bg-error/10 transition-colors disabled:opacity-50"
            >
              Desativar
            </button>
          </div>
        </>
      ) : (
        <button onClick={gerar} disabled={ocupado} className="btn-ghost w-full justify-center">
          <span className="material-symbols-outlined text-lg" aria-hidden="true">link</span>
          {ocupado ? 'Gerando...' : 'Gerar link da agenda'}
        </button>
      )}
    </div>
  )
}

export default AgendaCard
