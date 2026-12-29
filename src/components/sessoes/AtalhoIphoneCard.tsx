import React, { useCallback, useEffect, useState } from 'react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { atalhoApi, TokenAtalho } from '../../api/atalho'
import { useToast } from '../../context/ToastContext'

// Integração com o app Atalhos do iPhone: o atalho vira widget na tela de
// início, pede "45 mercado" e manda para /api/atalho/gasto com um token próprio.
// O token só lança gasto e consulta o resumo; não abre o resto da conta.
const PASSOS: Array<{ titulo: string; detalhe: React.ReactNode }> = [
  {
    titulo: 'Crie o atalho',
    detalhe: <>Abra o app <b>Atalhos</b>, toque em <b>+</b> e dê o nome <b>Anotar gasto</b>.</>,
  },
  {
    titulo: 'Pedir entrada',
    detalhe: <>Adicione <b>Pedir Entrada</b> (tipo Texto) com a pergunta <i>Quanto e o quê? (ex.: 45 mercado)</i>.</>,
  },
  {
    titulo: 'Obter conteúdo do URL',
    detalhe: (
      <>
        Adicione <b>Obter Conteúdo do URL</b> com o endereço abaixo. Em Mostrar Mais: Método <b>POST</b>; em Cabeçalhos,{' '}
        <code>Authorization</code> = <code>Bearer</code> + espaço + seu token; Corpo da Solicitação <b>JSON</b> com o campo{' '}
        <code>texto</code> = <b>Entrada Fornecida</b>.
      </>
    ),
  },
  {
    titulo: 'Mostrar a confirmação',
    detalhe: (
      <>
        Adicione <b>Obter Valor do Dicionário</b> com a chave <code>mensagem</code> e, depois, <b>Mostrar Notificação</b> com o
        Valor do Dicionário.
      </>
    ),
  },
  {
    titulo: 'Coloque na tela de início',
    detalhe: (
      <>
        Segure a tela de início › <b>Editar</b> › <b>Adicionar Widget</b> › <b>Atalhos</b> e escolha Anotar gasto. Também
        funciona pela Siri (“Anotar gasto”) e no botão de Ação.
      </>
    ),
  },
]

const AtalhoIphoneCard: React.FC = () => {
  const { showToast } = useToast()
  const [tokens, setTokens] = useState<TokenAtalho[] | null>(null)
  const [novo, setNovo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [verPassos, setVerPassos] = useState(false)
  const endereco = `${window.location.origin}/api/atalho/gasto`

  const carregar = useCallback(() => {
    atalhoApi
      .list()
      .then((res) => setTokens(res.data))
      .catch(() => setTokens([]))
  }, [])

  useEffect(carregar, [carregar])

  const copiar = async (texto: string, rotulo: string) => {
    try {
      await navigator.clipboard.writeText(texto)
      showToast(`${rotulo} copiado`, 'success')
    } catch {
      showToast('Não foi possível copiar. Selecione e copie à mão.', 'error')
    }
  }

  const criar = async () => {
    setOcupado('criar')
    try {
      const res = await atalhoApi.create('iPhone')
      setNovo(res.data.token)
      setVerPassos(true)
      carregar()
    } catch (err: any) {
      showToast(err?.response?.data?.error ?? 'Não foi possível gerar o token', 'error')
    } finally {
      setOcupado(null)
    }
  }

  const revogar = async (id: string) => {
    setOcupado(id)
    try {
      await atalhoApi.revoke(id)
      setTokens((prev) => prev?.filter((t) => t.id !== id) ?? null)
      showToast('Atalho desconectado', 'success')
    } catch {
      showToast('Não foi possível desconectar', 'error')
    } finally {
      setOcupado(null)
    }
  }

  return (
    <div className="section-card">
      <div className="flex items-center gap-2 mb-2">
        <span aria-hidden="true" className="material-symbols-outlined text-primary">widgets</span>
        <h2 className="text-base font-semibold text-on-surface">Atalho do iPhone</h2>
      </div>
      <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
        Anote um gasto direto da tela de início: um widget do app Atalhos pergunta o valor e o que foi, e o gasto entra aqui
        na hora, com a categoria deduzida pelo nome (ou escolhida com #, como no WhatsApp).
      </p>

      {novo && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 mb-4">
          <p className="text-sm font-medium text-on-surface mb-1">Seu token</p>
          <p className="text-xs text-on-surface-variant mb-2">
            Ele aparece só agora. Copie e cole no atalho; se perder, gere outro.
          </p>
          <code className="block break-all text-xs bg-surface-container rounded-lg p-2 mb-2 select-all">{novo}</code>
          <button onClick={() => copiar(`Bearer ${novo}`, 'Cabeçalho')} className="btn-primary w-full justify-center">
            <span aria-hidden="true" className="material-symbols-outlined text-lg">content_copy</span>
            Copiar "Bearer + token"
          </button>
        </div>
      )}

      <div className="mb-4">
        <p className="text-xs font-medium text-on-surface-variant mb-1">Endereço do atalho</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 min-w-0 break-all text-xs bg-surface-container rounded-lg p-2 select-all">{endereco}</code>
          <button
            onClick={() => copiar(endereco, 'Endereço')}
            className="shrink-0 min-h-[44px] min-w-[44px] rounded-xl hover:bg-surface-container flex items-center justify-center"
            aria-label="Copiar endereço"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-lg">content_copy</span>
          </button>
        </div>
      </div>

      <button onClick={() => setVerPassos((v) => !v)} className="btn-ghost w-full justify-center mb-2">
        <span aria-hidden="true" className="material-symbols-outlined text-lg">{verPassos ? 'expand_less' : 'expand_more'}</span>
        {verPassos ? 'Esconder o passo a passo' : 'Como montar o atalho'}
      </button>
      {verPassos && (
        <ol className="space-y-3 mb-4">
          {PASSOS.map((p, i) => (
            <li key={p.titulo} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center">
                {i + 1}
              </span>
              <div className="text-xs text-on-surface-variant leading-relaxed">
                <p className="text-sm font-medium text-on-surface">{p.titulo}</p>
                {p.detalhe}
              </div>
            </li>
          ))}
          <li className="text-xs text-on-surface-variant leading-relaxed pl-9">
            Para ver quanto já gastou, um segundo atalho pode chamar <code>/api/atalho/resumo</code> (método GET, mesmo
            cabeçalho) e mostrar a chave <code>mensagem</code>.
          </li>
        </ol>
      )}

      {tokens === null ? (
        <div className="h-12 rounded-xl bg-surface-container animate-pulse" />
      ) : (
        tokens.length > 0 && (
          <ul className="divide-y divide-outline-variant/30 mb-2">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">smartphone</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-on-surface truncate">
                    {t.name} <span className="text-on-surface-variant font-mono text-xs">{t.token_inicio}…</span>
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    {t.last_used_at
                      ? `Usado há ${formatDistanceToNow(parseISO(t.last_used_at), { locale: ptBR })}`
                      : 'Ainda não usado'}
                  </p>
                </div>
                <button
                  onClick={() => revogar(t.id)}
                  disabled={ocupado !== null}
                  className="shrink-0 min-h-[44px] px-3 rounded-xl text-sm font-medium text-error hover:bg-error/10 transition-colors disabled:opacity-50"
                >
                  {ocupado === t.id ? 'Saindo...' : 'Desconectar'}
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      <button onClick={criar} disabled={ocupado !== null} className="btn-ghost w-full justify-center">
        <span aria-hidden="true" className="material-symbols-outlined text-lg">key</span>
        {ocupado === 'criar' ? 'Gerando...' : tokens?.length ? 'Gerar token para outro aparelho' : 'Gerar token do atalho'}
      </button>
    </div>
  )
}

export default AtalhoIphoneCard
