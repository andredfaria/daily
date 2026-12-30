import { useCallback, useEffect, useState } from 'react'
import { grupoApi } from '../../api/grupo'
import { useToast } from '../../context/ToastContext'
import type { Grupo } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { formatDate } from '../../utils/format'
import AvisoErro from '../ui/AvisoErro'
import BotaoIcone from '../ui/BotaoIcone'
import Modal from '../ui/Modal'
import EscolherContas from './EscolherContas'

/** Convite, pessoas do grupo e quais contas são divididas com elas. */
const ContasCompartilhadasCard: React.FC = () => {
  const { success, error } = useToast()
  const [grupo, setGrupo] = useState<Grupo | null>()
  const [falhou, setFalhou] = useState(false)
  const [codigo, setCodigo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [escolhendo, setEscolhendo] = useState(false)
  const [saindo, setSaindo] = useState<Grupo['pessoas'][number] | null>(null)

  const carregar = useCallback(async () => {
    setFalhou(false)
    try {
      setGrupo(await grupoApi.ver())
    } catch {
      setFalhou(true)
    }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const fazer = async (acao: () => Promise<unknown>, falha: string) => {
    setOcupado(true)
    try {
      await acao()
      await carregar()
    } catch (err) {
      error(erroDaApi(err, falha))
    } finally {
      setOcupado(false)
    }
  }

  const convidar = () => fazer(async () => setCodigo(await grupoApi.convidar()), 'Não foi possível criar o convite.')
  const cancelar = () => fazer(async () => {
    await grupoApi.cancelarConvite()
    setCodigo(null)
  }, 'Não foi possível cancelar o convite.')
  const tirar = () => fazer(async () => {
    await grupoApi.tirar(saindo!.id)
    success(saindo!.eu ? 'Você saiu do grupo.' : `${saindo!.nome} saiu do grupo.`)
    setSaindo(null)
    setCodigo(null)
  }, 'Não foi possível concluir.')

  const link = `${window.location.origin}/convite/${codigo}`
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link)
      success('Link copiado.')
    } catch {
      error('Não foi possível copiar. Selecione e copie à mão.')
    }
  }
  // Fechar a folha de compartilhar rejeita a promessa: não é erro.
  const enviar = () => navigator.share({ text: 'Vamos dividir as contas pelo Rotina?', url: link }).catch(() => {})

  const sozinho = grupo?.pessoas.length === 1
  const prazo = grupo?.convite_ate && formatDate(grupo.convite_ate, 'dd/MM')

  return (
    <section className="section-card" aria-labelledby="compartilhadas-titulo">
      <div className="flex items-center gap-2 mb-2">
        <span className="material-symbols-outlined text-primary" aria-hidden="true">group</span>
        <h2 id="compartilhadas-titulo" className="text-xl font-semibold text-on-surface">Contas compartilhadas</h2>
      </div>
      <p className="text-sm text-on-surface-variant mb-4">
        Divida as contas da casa com outra pessoa. Só aparece para ela o que você escolher; os dois recebem o lembrete e qualquer um pode pagar.
      </p>

      {falhou ? (
        <AvisoErro texto="Não foi possível carregar o grupo." onTentar={carregar} />
      ) : grupo === undefined ? (
        <div className="h-11 shimmer-bg rounded-xl" />
      ) : (
        <div className="space-y-4">
          {grupo && !sozinho && (
            <ul className="divide-y divide-outline-variant/30 border-y border-outline-variant/30">
              {grupo.pessoas.map((p) => (
                <li key={p.id} className="min-h-[52px] flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-on-surface truncate">{p.nome}{p.eu && ' (você)'}</span>
                  {grupo.posso_tirar && !p.eu && (
                    <BotaoIcone icone="person_remove" rotulo={`Tirar ${p.nome} do grupo`} perigo onClick={() => setSaindo(p)} />
                  )}
                </li>
              ))}
            </ul>
          )}

          {codigo && prazo && (
            <div className="rounded-xl border border-primary/40 bg-primary/5 p-4">
              <p className="text-sm font-medium text-on-surface">Mande este link para a pessoa</p>
              <p className="text-sm text-on-surface-variant mb-2">Vale para uma pessoa, até {prazo}. Ele aparece só agora.</p>
              <code className="block break-all text-xs bg-surface-container rounded-lg p-2 mb-2 select-all">{link}</code>
              <div className="flex gap-2">
                {'share' in navigator && (
                  <button onClick={enviar} className="btn-ghost min-h-[44px] flex-1 justify-center border border-outline-variant/50">
                    <span className="material-symbols-outlined text-icone-md" aria-hidden="true">share</span>
                    Enviar
                  </button>
                )}
                <button onClick={copiar} className="btn-ghost min-h-[44px] flex-1 justify-center border border-outline-variant/50">
                  <span className="material-symbols-outlined text-icone-md" aria-hidden="true">content_copy</span>
                  Copiar
                </button>
              </div>
            </div>
          )}

          {grupo && !codigo && (prazo || sozinho) && (
            <p className="text-sm text-on-surface">
              {prazo ? `Convite sem resposta até agora. Vale até ${prazo}.` : 'O convite venceu sem resposta.'}
            </p>
          )}

          <div className="space-y-2">
            {grupo ? (
              <button onClick={() => setEscolhendo(true)} className="btn-secondary min-h-[44px] w-full justify-center">Escolher contas</button>
            ) : (
              <button onClick={convidar} disabled={ocupado} className="btn-secondary min-h-[44px] w-full justify-center disabled:opacity-50">
                <span className="material-symbols-outlined text-icone-md" aria-hidden="true">person_add</span>
                Convidar
              </button>
            )}
            {grupo && (
              <div className="flex flex-wrap gap-2">
                {!codigo && (
                  <button onClick={convidar} disabled={ocupado} className="btn-ghost min-h-[44px] flex-1 justify-center disabled:opacity-50">
                    {prazo || sozinho ? 'Gerar outro link' : 'Convidar mais alguém'}
                  </button>
                )}
                {(prazo || sozinho) && (
                  <button onClick={cancelar} disabled={ocupado} className="btn-ghost min-h-[44px] flex-1 justify-center disabled:opacity-50">
                    Cancelar convite
                  </button>
                )}
                {!sozinho && (
                  <button
                    onClick={() => setSaindo(grupo.pessoas.find((p) => p.eu)!)}
                    className="btn-ghost min-h-[44px] flex-1 justify-center text-error hover:text-error hover:bg-error/10"
                  >
                    Sair do grupo
                  </button>
                )}
              </div>
            )}
          </div>

          {grupo && !sozinho && (
            <p className="text-sm text-on-surface-variant">
              Nos totais, a conta paga entra para quem pagou. Enquanto está em aberto, entra para quem cadastrou.
            </p>
          )}
        </div>
      )}

      {escolhendo && <EscolherContas onFechar={() => setEscolhendo(false)} />}
      <Modal
        isOpen={!!saindo}
        onClose={() => setSaindo(null)}
        onConfirm={tirar}
        title={saindo?.eu ? 'Sair do grupo?' : `Tirar ${saindo?.nome} do grupo?`}
        description={saindo?.eu
          ? 'Suas contas voltam a ser só suas, e as dos outros somem da sua lista. O que você já pagou continua no seu histórico.'
          : `${saindo?.nome} deixa de ver as contas do grupo, e as contas de ${saindo?.nome} somem da sua lista. O que já foi pago continua no histórico de quem pagou.`}
        confirmLabel={saindo?.eu ? 'Sair' : 'Tirar'}
        variant="danger"
        icon="group_off"
        loading={ocupado}
      />
    </section>
  )
}

export default ContasCompartilhadasCard
