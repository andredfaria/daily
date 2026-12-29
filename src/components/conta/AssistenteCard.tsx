import { useCallback, useEffect, useState } from 'react'
import { contaApi } from '../../api/conta'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import type { SituacaoAssistente } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { EXEMPLOS_ASSISTENTE } from '../../utils/comandosWhatsapp'
import AvisoErro from '../ui/AvisoErro'
import Interruptor from '../ui/Interruptor'

/** Liga o assistente do WhatsApp e diz o que ele manda para fora. Some quando o servidor não tem a chave da API. */
const AssistenteCard: React.FC = () => {
  const { user } = useAuth()
  const { success, error } = useToast()
  const [situacao, setSituacao] = useState<SituacaoAssistente | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    setFalhou(false)
    try {
      setSituacao(await contaApi.verAssistente())
    } catch {
      setFalhou(true)
    }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const ligar = async (ligado: boolean) => {
    setSalvando(true)
    try {
      setSituacao(await contaApi.ligarAssistente(ligado))
      success(ligado ? 'Assistente ligado. Mande uma mensagem para o número do Rotina.' : 'Assistente desligado.')
    } catch (err) {
      error(erroDaApi(err, 'Não foi possível salvar.'))
    } finally {
      setSalvando(false)
    }
  }

  if (!falhou && (!situacao || (!situacao.disponivel && !user?.is_admin))) return null

  return (
    <section className="section-card" aria-labelledby="assistente-titulo">
      <div className="flex items-center gap-2 mb-2">
        <span className="material-symbols-outlined text-primary" aria-hidden="true">forum</span>
        <h2 id="assistente-titulo" className="text-base font-semibold text-on-surface">Assistente no WhatsApp</h2>
      </div>
      <p className="text-sm text-on-surface-variant mb-4">
        Escreva do seu jeito ou mande a foto do cupom, sem decorar comando.
      </p>

      {falhou && <AvisoErro texto="Não foi possível carregar o assistente." onTentar={carregar} />}

      {situacao && !situacao.disponivel && (
        <p className="text-sm text-on-surface-variant">
          Desativado neste servidor. Para usar, defina <code className="font-mono text-on-surface">ANTHROPIC_API_KEY</code> no backend. Só administradores veem este aviso.
        </p>
      )}

      {situacao?.disponivel && (
        <>
          <Interruptor rotulo="Ler minhas mensagens e fotos" ligado={situacao.ligado} onChange={ligar} disabled={salvando} />

          <ul className="mt-4 space-y-2">
            {EXEMPLOS_ASSISTENTE.map((e) => (
              <li key={e} className="w-fit max-w-full rounded-xl rounded-tr-sm bg-surface-container px-3 py-2 text-sm text-on-surface">{e}</li>
            ))}
          </ul>

          {situacao.ligado && (
            <p className="mt-4 text-sm text-on-surface tabular-nums">Hoje: {situacao.usadas} de {situacao.limite} mensagens lidas</p>
          )}

          <p className="mt-4 pt-4 border-t border-outline-variant/30 text-sm text-on-surface-variant">
            Com ele ligado, o que você mandar sem barra para o número do Rotina vai para a API do Claude, da Anthropic,
            com os nomes das suas contas, categorias e metas do dia. Valores já anotados, saldo e chave PIX não vão.
            A Anthropic guarda esse conteúdo por até 30 dias (mais, se a lei exigir ou houver suspeita de abuso) e, por
            padrão, não treina modelos com ele.
          </p>
        </>
      )}
    </section>
  )
}

export default AssistenteCard
