import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apagarUsuariosVazios, getUsuariosAdmin } from '../../api/admin'
import Modal from '../../components/ui/Modal'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { tempoRelativo } from '../../utils/atividade'
import type { UsuarioAdmin } from '../../types'

export const SeloVoce: React.FC = () => (
  <span className="px-2 py-1 rounded-full text-xs font-medium bg-primary/15 text-primary">você</span>
)

const SeloFalhas: React.FC<{ n: number }> = ({ n }) =>
  n > 0 ? (
    <span className="px-2 py-1 rounded-full text-xs font-medium bg-error/15 text-error">
      {n} {n === 1 ? 'falha' : 'falhas'}
    </span>
  ) : null

const SeloVazio: React.FC = () => (
  <span className="px-2 py-1 rounded-full text-xs font-medium bg-surface-container-high text-on-surface-variant">vazio</span>
)

const AdminUsuarios: React.FC = () => {
  const navigate = useNavigate()
  const [lista, setLista] = useState<UsuarioAdmin[] | null>(null)
  const [erro, setErro] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [digitado, setDigitado] = useState('')
  const [apagando, setApagando] = useState(false)
  const toast = useToast()
  const { user } = useAuth()

  const carregar = useCallback(() => {
    getUsuariosAdmin()
      .then((l) =>
        setLista(
          [...l].sort((a, b) => (b.ultimo_acesso ? Date.parse(b.ultimo_acesso) : 0) - (a.ultimo_acesso ? Date.parse(a.ultimo_acesso) : 0)),
        ),
      )
      .catch(() => setErro(true))
  }, [])

  useEffect(carregar, [carregar])

  // Admin e a própria conta nunca entram no lote (o servidor também recusa).
  const vazios = (lista ?? []).filter((u) => !!u.vazio && !u.is_admin && u.id !== user?.id)
  const confirmado = digitado.trim().toUpperCase() === 'APAGAR'

  const fecharConfirmacao = () => {
    if (apagando) return
    setConfirmando(false)
    setDigitado('')
  }

  const apagarVazios = async () => {
    if (!confirmado || !vazios.length) return
    setApagando(true)
    try {
      const { apagados, pulados } = await apagarUsuariosVazios(vazios.map((u) => u.id))
      const msg = `${apagados} ${apagados === 1 ? 'usuário apagado' : 'usuários apagados'}`
      toast.success(pulados ? `${msg}; ${pulados} já não estavam vazios e ficaram.` : `${msg}.`)
      setConfirmando(false)
      setDigitado('')
      carregar()
    } catch (e: any) {
      toast.error(e?.response?.data?.error ?? 'Não foi possível apagar os usuários.')
    } finally {
      setApagando(false)
    }
  }

  if (erro) return <p className="text-sm text-error text-center py-8">Não foi possível carregar os usuários.</p>
  if (!lista) return <p className="text-sm text-on-surface-variant text-center py-8">Carregando…</p>
  if (lista.length === 0) return <p className="text-sm text-on-surface-variant text-center py-8">Nenhum usuário.</p>

  const abrir = (id: string) => navigate(`/admin/usuarios/${id}`)

  return (
    <>
      {vazios.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4">
          <p className="text-sm text-on-surface-variant">
            <strong className="text-on-surface">{vazios.length}</strong>{' '}
            {vazios.length === 1 ? 'usuário vazio' : 'usuários vazios'}: sem nenhum dado e sem acesso há mais de 7 dias.
          </p>
          <button onClick={() => setConfirmando(true)} className="btn-ghost min-h-[44px] text-error hover:text-error hover:bg-error/10">
            <span aria-hidden="true" className="material-symbols-outlined text-icone-md">delete_sweep</span>Apagar vazios
          </button>
        </div>
      )}

      {/* Celular: cartões */}
      <ul className="space-y-2 md:hidden">
        {lista.map((u) => (
          <li key={u.id}>
            <button
              onClick={() => abrir(u.id)}
              className="w-full text-left rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 space-y-1"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-on-surface">{u.name ?? 'Sem nome'}</span>
                {!!u.is_admin && <SeloVoce />}
                {!!u.vazio && !u.is_admin && <SeloVazio />}
                <SeloFalhas n={u.falhas_30d} />
              </div>
              <div className="text-xs text-on-surface-variant">{u.whatsapp_number}</div>
              <div className="text-xs text-on-surface-variant">
                {u.ultimo_acesso ? tempoRelativo(u.ultimo_acesso) : 'nunca acessou'} · {u.comandos_30d} comandos · {u.mensagens_30d} mensagens (30d)
              </div>
            </button>
          </li>
        ))}
      </ul>

      {/* Desktop: tabela */}
      <div className="hidden md:block rounded-xl border border-outline-variant/40 bg-surface-container-lowest overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-on-surface-variant bg-surface-container">
            <tr>
              <th className="p-4 font-medium">Nome</th>
              <th className="p-4 font-medium">Número</th>
              <th className="p-4 font-medium">Último acesso</th>
              <th className="p-4 font-medium text-right">Comandos 30d</th>
              <th className="p-4 font-medium text-right">Mensagens 30d</th>
              <th className="p-4 font-medium">Falhas</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.id} onClick={() => abrir(u.id)} className="border-t border-outline-variant/30 cursor-pointer hover:bg-surface-container/50">
                <td className="p-4 text-on-surface">
                  {/* A linha toda abre com o mouse; pelo teclado, é este link. */}
                  <Link to={`/admin/usuarios/${u.id}`} onClick={(e) => e.stopPropagation()} className="mr-2 hover:underline">{u.name ?? 'Sem nome'}</Link>
                  {!!u.is_admin && <SeloVoce />}
                  {!!u.vazio && !u.is_admin && <SeloVazio />}
                </td>
                <td className="p-4 text-on-surface-variant">{u.whatsapp_number}</td>
                <td className="p-4 text-on-surface-variant">{u.ultimo_acesso ? tempoRelativo(u.ultimo_acesso) : 'nunca'}</td>
                <td className="p-4 text-right tabular-nums">{u.comandos_30d}</td>
                <td className="p-4 text-right tabular-nums">{u.mensagens_30d}</td>
                <td className="p-4"><SeloFalhas n={u.falhas_30d} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={confirmando}
        onClose={fecharConfirmacao}
        onConfirm={apagarVazios}
        variant="danger"
        icon="delete_sweep"
        title={`Apagar ${vazios.length} ${vazios.length === 1 ? 'usuário vazio' : 'usuários vazios'}?`}
        description="Saem do sistema com sessões e histórico de atividade. Não dá para desfazer; se alguém entrar de novo, começa do zero."
        confirmLabel="Apagar todos"
        confirmDisabled={!confirmado}
        loading={apagando}
      >
        <ul className="max-h-40 overflow-y-auto text-sm text-on-surface-variant space-y-1 mb-4">
          {vazios.map((u) => (
            <li key={u.id}>
              <span className="text-on-surface">{u.name ?? 'Sem nome'}</span> · {u.whatsapp_number}
            </li>
          ))}
        </ul>
        <label className="block text-sm text-on-surface-variant">
          Digite <strong className="text-on-surface">APAGAR</strong> para confirmar
          <input
            autoFocus
            value={digitado}
            onChange={(e) => setDigitado(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && apagarVazios()}
            className="mt-2 w-full min-h-[44px] px-4 rounded-xl bg-surface-container text-on-surface"
          />
        </label>
      </Modal>
    </>
  )
}

export default AdminUsuarios
