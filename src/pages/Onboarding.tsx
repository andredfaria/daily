import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import client from '../api/client'
import { wahaApi } from '../api/waha'
import TrocarNumero from '../components/conta/TrocarNumero'
import SeletorCategoria from '../components/contas/SeletorCategoria'
import NumberField from '../components/ui/NumberField'
import { useAuth } from '../context/AuthContext'
import { useCategorias } from '../hooks/useCategorias'
import { erroDaApi } from '../utils/erros'
import { parseNumericInput } from '../utils/numberInput'
import { exibirTelefone } from '../utils/telefone'

const PASSOS = ['seu WhatsApp', 'sua primeira conta'] as const

/** Primeiro acesso: confirma o número que recebe os lembretes e cadastra a primeira conta. */
const Onboarding: React.FC = () => {
  const navigate = useNavigate()
  const { user, refreshUser } = useAuth()
  const categorias = useCategorias()

  const [passo, setPasso] = useState<0 | 1>(0)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const [trocando, setTrocando] = useState(false)
  const [conectado, setConectado] = useState<boolean | null>(null)
  const [testando, setTestando] = useState(false)
  const [teste, setTeste] = useState<{ ok: boolean; texto: string } | null>(null)

  const [nome, setNome] = useState('')
  const [valor, setValor] = useState('')
  const [dia, setDia] = useState('')
  const [categoria, setCategoria] = useState('casa')

  useEffect(() => {
    wahaApi.getStatus().then((s) => setConectado(s.connected)).catch(() => setConectado(false))
  }, [])

  const concluir = async () => {
    setSalvando(true)
    setErro('')
    try {
      await client.patch('/users/me', { onboarding_completed: true })
      await refreshUser()
      navigate('/', { replace: true })
    } catch (err) {
      setErro(erroDaApi(err, 'Não foi possível concluir. Tente de novo.'))
      setSalvando(false)
    }
  }

  const testar = async () => {
    setTestando(true)
    setTeste(null)
    try {
      const r = await wahaApi.sendTest()
      setTeste(r.ok
        ? { ok: true, texto: 'Mensagem enviada. Confira seu WhatsApp.' }
        : { ok: false, texto: r.error || 'A mensagem não saiu. Tente de novo.' })
    } catch (err) {
      setTeste({ ok: false, texto: erroDaApi(err, 'A mensagem não saiu. Tente de novo.') })
    } finally {
      setTestando(false)
    }
  }

  const criarConta = async (e: React.FormEvent) => {
    e.preventDefault()
    const quanto = parseNumericInput(valor)
    const vence = parseNumericInput(dia)
    if (!nome.trim()) return setErro('Informe o nome da conta.')
    if (quanto === null || quanto <= 0) return setErro('Informe um valor maior que zero.')
    if (vence === null || vence < 1 || vence > 31) return setErro('O dia do vencimento vai de 1 a 31.')

    setErro('')
    setSalvando(true)
    try {
      await client.post('/bills', {
        name: nome.trim(),
        category: categoria,
        amount: quanto,
        recurrence_type: 'monthly',
        recurrence_day_of_month: vence,
        is_active: true,
      })
    } catch (err) {
      setErro(erroDaApi(err, 'Não foi possível criar a conta.'))
      setSalvando(false)
      return
    }
    await concluir()
  }

  return (
    <main className="min-h-dvh flex items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-sm">
        <header className="text-center mb-6">
          <span className="material-symbols-outlined text-icone-xl text-primary" aria-hidden="true">event_repeat</span>
          <h1 className="mt-2 text-3xl tracking-tight font-semibold text-on-surface">Bem-vindo ao Rotina</h1>
          <p className="mt-1 text-sm text-on-surface-variant">Passo {passo + 1} de {PASSOS.length}: {PASSOS[passo]}</p>
          <div className="mt-4 flex justify-center gap-2" aria-hidden="true">
            {PASSOS.map((p, i) => (
              <span key={p} className={`h-1.5 w-8 rounded-full ${i <= passo ? 'bg-primary' : 'bg-outline-variant'}`} />
            ))}
          </div>
        </header>

        <section className="rounded-3xl bg-surface-container p-6" aria-label={PASSOS[passo]}>
          {erro && <p role="alert" className="mb-4 rounded-xl bg-error/15 px-4 py-2 text-sm text-error">{erro}</p>}

          {passo === 0 ? (
            <div className="space-y-4">
              <p className="text-sm text-on-surface-variant">Os lembretes chegam neste número, o mesmo que você usa para entrar.</p>
              <div className="rounded-xl bg-surface-container-high px-4 py-2 flex items-center justify-between gap-2">
                <span className="text-base font-medium text-on-surface tabular-nums">{exibirTelefone(user?.whatsapp_number)}</span>
                <button onClick={() => setTrocando(true)} className="btn-ghost min-h-[44px] -mr-2 text-primary">Trocar</button>
              </div>

              <button
                onClick={testar}
                disabled={testando || conectado === false}
                className="btn-ghost min-h-[44px] w-full justify-center border border-outline-variant/50 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-icone-md" aria-hidden="true">send</span>
                {testando ? 'Enviando...' : 'Mandar mensagem de teste'}
              </button>
              {conectado === false && (
                <p className="text-sm text-warning">O WhatsApp do Rotina está fora do ar. Você pode seguir e testar depois, em Configurações.</p>
              )}
              {teste && <p role="status" className={`text-sm ${teste.ok ? 'text-tertiary' : 'text-error'}`}>{teste.texto}</p>}

              <button onClick={() => { setErro(''); setPasso(1) }} className="btn-primary min-h-[48px] w-full justify-center">Continuar</button>
            </div>
          ) : (
            <form onSubmit={criarConta} className="space-y-4" noValidate>
              <p className="text-sm text-on-surface-variant">Cadastre uma conta que vence todo mês. O Rotina avisa antes do vencimento.</p>
              <div>
                <label htmlFor="onb-nome" className="label">Nome</label>
                <input id="onb-nome" type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Aluguel" className="input-field" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <NumberField label="Valor" mode="currency" min={0} prefix="R$" placeholder="0,00" value={valor} onChange={setValor} />
                <NumberField label="Vence dia" mode="integer" min={1} max={31} placeholder="10" value={dia} onChange={setDia} />
              </div>
              <SeletorCategoria id="onb-categoria" categorias={categorias} valor={categoria} onChange={setCategoria} />
              <button type="submit" disabled={salvando} className="btn-primary min-h-[48px] w-full justify-center disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Criar conta e começar'}
              </button>
            </form>
          )}
        </section>

        <button onClick={concluir} disabled={salvando} className="btn-ghost min-h-[44px] w-full justify-center mt-4 disabled:opacity-50">
          {passo === 0 ? 'Pular as boas-vindas' : 'Fazer isso depois'}
        </button>
      </div>

      {trocando && <TrocarNumero onFechar={() => setTrocando(false)} onTrocado={() => setTeste(null)} />}
    </main>
  )
}

export default Onboarding
