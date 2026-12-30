import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import client from '../api/client'
import { grupoApi } from '../api/grupo'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { erroDaApi } from '../utils/erros'
import { enumerar } from '../utils/format'

/** Aceite do convite para dividir contas (/convite/:codigo). */
const Convite: React.FC = () => {
  const { codigo = '' } = useParams()
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const { success } = useToast()
  const [pessoas, setPessoas] = useState<string[] | null>(null)
  const [erro, setErro] = useState('')
  const [nome, setNome] = useState('')
  const [entrando, setEntrando] = useState(false)
  // Lido uma vez: gravar o nome não pode tirar o campo da tela no meio do envio.
  const [pedirNome] = useState(!user?.name?.trim())

  useEffect(() => {
    grupoApi.lerConvite(codigo).then(setPessoas)
      .catch((err) => setErro(erroDaApi(err, 'Não foi possível abrir o convite. Tente de novo.')))
  }, [codigo])

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pedirNome && !nome.trim()) return setErro('Diga seu nome: é assim que você aparece para o grupo.')
    setErro('')
    setEntrando(true)
    try {
      if (pedirNome) {
        await client.patch('/users/me', { name: nome.trim() })
        await refreshUser()
      }
      await grupoApi.entrar(codigo)
      success('Pronto! As contas compartilhadas aparecem na sua lista.')
      navigate('/contas/lista', { replace: true })
    } catch (err) {
      setErro(erroDaApi(err, 'Não foi possível aceitar. Tente de novo.'))
      setEntrando(false)
    }
  }

  return (
    <main className="min-h-dvh flex items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-sm">
        <header className="text-center mb-6">
          <span className="material-symbols-outlined text-icone-xl text-primary" aria-hidden="true">group</span>
          <h1 className="mt-2 text-3xl tracking-tight font-semibold text-on-surface text-balance">
            {pessoas
              ? `${enumerar(pessoas)} ${pessoas.length > 1 ? 'convidam' : 'convida'} você para dividir contas`
              : 'Convite para dividir contas'}
          </h1>
        </header>

        <section className="rounded-3xl bg-surface-container p-6">
          {erro && <p role="alert" className="mb-4 rounded-xl bg-error/15 px-4 py-2 text-sm text-error">{erro}</p>}
          {pessoas ? (
            <form onSubmit={entrar} className="space-y-4" noValidate>
              <ul className="list-disc pl-6 space-y-2 text-sm text-on-surface">
                <li>Cada um escolhe quais contas mostrar. As outras continuam só suas, assim como gastos, investimentos e diário.</li>
                <li>Todos recebem o lembrete da conta compartilhada, e qualquer um pode pagar.</li>
                <li>Dá para sair quando quiser, em Configurações.</li>
              </ul>
              {pedirNome && (
                <div>
                  <label htmlFor="convite-nome" className="label">Seu nome</label>
                  <input
                    id="convite-nome"
                    type="text"
                    autoComplete="given-name"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    className="input-field"
                  />
                </div>
              )}
              <button type="submit" disabled={entrando} className="btn-primary min-h-[48px] w-full justify-center disabled:opacity-50">
                {entrando ? 'Entrando...' : 'Aceitar'}
              </button>
            </form>
          ) : !erro && <div className="h-40 shimmer-bg rounded-xl" />}
          <Link to="/" className="btn-ghost min-h-[44px] w-full justify-center mt-4">{pessoas ? 'Agora não' : 'Ir para o início'}</Link>
        </section>
      </div>
    </main>
  )
}

export default Convite
