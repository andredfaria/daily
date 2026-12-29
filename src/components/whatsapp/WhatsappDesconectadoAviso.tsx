import React from 'react'
import type { StatusWhatsapp } from '../../types'
import { horaCurta } from '../../utils/atividade'

interface Props {
  sessao: StatusWhatsapp | null
  reconectando: boolean
  onReconectar: () => void
}

/**
 * Fica na tela enquanto a sessão do WhatsApp estiver fora: sem ela nenhum
 * lembrete sai, e o próprio WhatsApp não tem como avisar.
 */
const WhatsappDesconectadoAviso: React.FC<Props> = ({ sessao, reconectando, onReconectar }) => {
  const pendentes = sessao?.pending_retries ?? 0
  return (
    <div role="alert" className="rounded-2xl border border-error/30 bg-error/10 p-5 flex items-center justify-between gap-4 flex-wrap">
      <div className="flex items-start gap-3 min-w-0">
        <span className="material-symbols-outlined text-error" aria-hidden="true">wifi_off</span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-on-surface">
            WhatsApp desconectado{sessao?.since ? ` desde ${horaCurta(sessao.since)}` : ''}
          </p>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Lembretes e enquetes não estão saindo.
            {pendentes > 0 && (pendentes === 1
              ? ' 1 mensagem espera a conexão voltar para sair.'
              : ` ${pendentes} mensagens esperam a conexão voltar para sair.`)}
          </p>
        </div>
      </div>
      <button onClick={onReconectar} disabled={reconectando} className="btn-primary flex-shrink-0">
        {reconectando ? 'Reconectando…' : 'Reconectar'}
      </button>
    </div>
  )
}

export default WhatsappDesconectadoAviso
