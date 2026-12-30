import React, { useState } from 'react'
import { contaApi } from '../../api/conta'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { erroDaApi } from '../../utils/erros'
import { PLANILHAS } from '../../utils/exportacao'
import Modal from '../ui/Modal'
import Select from '../ui/Select'

const PALAVRA = 'APAGAR'

/** Cópia dos dados da pessoa e exclusão da conta. */
const SeusDadosCard: React.FC = () => {
  const { user } = useAuth()
  const { success, error } = useToast()
  const [planilha, setPlanilha] = useState(PLANILHAS[0].value)
  const [baixando, setBaixando] = useState<'backup' | 'planilha' | null>(null)
  const [apagando, setApagando] = useState(false)
  const [confirmacao, setConfirmacao] = useState('')
  const [enviando, setEnviando] = useState(false)

  const baixar = async (qual: 'backup' | 'planilha') => {
    setBaixando(qual)
    try {
      await (qual === 'backup' ? contaApi.baixarBackup() : contaApi.baixarPlanilha(planilha))
      success('Arquivo baixado.')
    } catch {
      error('Não foi possível baixar. Tente de novo.')
    } finally {
      setBaixando(null)
    }
  }

  const apagar = async () => {
    setEnviando(true)
    try {
      await contaApi.apagar(confirmacao)
      window.location.href = '/login?conta=apagada'
    } catch (err) {
      error(erroDaApi(err, 'Não foi possível apagar a conta.'))
      setEnviando(false)
    }
  }

  return (
    <section className="section-card" aria-labelledby="seus-dados-titulo">
      <div className="flex items-center gap-2 mb-2">
        <span className="material-symbols-outlined text-primary" aria-hidden="true">database</span>
        <h2 id="seus-dados-titulo" className="text-xl font-semibold text-on-surface">Seus dados</h2>
      </div>
      <p className="text-sm text-on-surface-variant mb-4">
        Baixe tudo o que você anotou. O backup sai em JSON, com chaves PIX visíveis: guarde em lugar seguro.
      </p>

      <button onClick={() => baixar('backup')} disabled={baixando !== null} className="btn-secondary min-h-[44px] w-full justify-center disabled:opacity-50">
        <span className="material-symbols-outlined text-icone-md" aria-hidden="true">download</span>
        {baixando === 'backup' ? 'Preparando...' : 'Baixar backup completo'}
      </button>

      <div className="mt-4 pt-4 border-t border-outline-variant/30">
        <label htmlFor="planilha" className="label">Planilha (CSV)</label>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <Select id="planilha" value={planilha} onChange={setPlanilha} options={PLANILHAS} />
          </div>
          <button onClick={() => baixar('planilha')} disabled={baixando !== null} className="btn-ghost min-h-[48px] border border-outline-variant/50 disabled:opacity-50">
            {baixando === 'planilha' ? 'Preparando...' : 'Baixar'}
          </button>
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-outline-variant/30">
        {user?.is_admin ? (
          <p className="text-sm text-on-surface-variant">Conta de administrador não pode ser apagada pelo app.</p>
        ) : (
          <button onClick={() => { setConfirmacao(''); setApagando(true) }} className="w-full min-h-[44px] rounded-xl text-sm font-medium text-error hover:bg-error/10 transition-colors">
            Apagar minha conta
          </button>
        )}
      </div>

      <Modal
        isOpen={apagando}
        onClose={() => setApagando(false)}
        onConfirm={apagar}
        title="Apagar sua conta?"
        description="Contas, gastos, checklists, investimentos, lembretes e diário são apagados agora, sem volta. Se quiser guardar uma cópia, baixe o backup antes."
        confirmLabel="Apagar tudo"
        variant="danger"
        icon="delete_forever"
        loading={enviando}
        confirmDisabled={confirmacao.trim().toUpperCase() !== PALAVRA}
      >
        <label htmlFor="confirmar-apagar" className="block text-sm text-on-surface mb-2">
          Digite <strong>{PALAVRA}</strong> para confirmar
        </label>
        <input
          id="confirmar-apagar"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          className="input-field"
        />
      </Modal>
    </section>
  )
}

export default SeusDadosCard
