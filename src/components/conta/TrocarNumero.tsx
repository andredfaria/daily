import React, { useState } from 'react'
import { contaApi } from '../../api/conta'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { erroDaApi } from '../../utils/erros'
import { digitosTelefoneBR, exibirTelefone, formatarTelefoneBR } from '../../utils/telefone'
import Painel from '../ui/Painel'

interface Props {
  onFechar: () => void
  onTrocado?: (numero: string) => void
}

/** Troca o número da conta em dois passos: manda o código ao número novo e confere. */
const TrocarNumero: React.FC<Props> = ({ onFechar, onTrocado }) => {
  const { user, refreshUser } = useAuth()
  const { success } = useToast()
  const [telefone, setTelefone] = useState('')
  const [codigo, setCodigo] = useState('')
  const [passo, setPasso] = useState<'numero' | 'codigo'>('numero')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const numero = `55${digitosTelefoneBR(telefone)}`

  const tentar = async (acao: () => Promise<void>, falha: string) => {
    setErro('')
    setOcupado(true)
    try {
      await acao()
    } catch (err) {
      setErro(erroDaApi(err, falha))
    } finally {
      setOcupado(false)
    }
  }

  const pedir = (e: React.FormEvent) => {
    e.preventDefault()
    if (numero.length < 12) return setErro('Informe o número com DDD.')
    void tentar(async () => {
      await contaApi.pedirTrocaDeNumero(numero)
      setCodigo('')
      setPasso('codigo')
    }, 'Não foi possível enviar o código.')
  }

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault()
    if (codigo.length !== 6) return setErro('Digite os 6 dígitos do código.')
    void tentar(async () => {
      const gravado = await contaApi.confirmarNumero(numero, codigo)
      await refreshUser().catch(() => {})
      success('Número trocado!')
      onTrocado?.(gravado)
      onFechar()
    }, 'Não foi possível confirmar o código.')
  }

  return (
    <Painel titulo="Trocar número" subtitulo={`Hoje: ${exibirTelefone(user?.whatsapp_number)}`} onFechar={onFechar}>
      {passo === 'numero' ? (
        <form onSubmit={pedir} className="space-y-4" noValidate>
          <p className="text-sm text-on-surface-variant">
            Você passa a entrar e a receber os lembretes pelo número novo.
          </p>
          <div>
            <label htmlFor="novo-numero" className="label">Novo número do WhatsApp</label>
            <div className="flex items-center gap-2">
              <span className="text-sm text-on-surface-variant" aria-hidden="true">+55</span>
              <input
                id="novo-numero"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                value={telefone}
                onChange={(e) => { setTelefone(formatarTelefoneBR(e.target.value)); setErro('') }}
                placeholder="(11) 99999-9999"
                aria-invalid={!!erro}
                aria-describedby={erro ? 'erro-numero' : undefined}
                className="input-field tabular-nums"
              />
            </div>
          </div>
          {erro && <p id="erro-numero" role="alert" className="text-sm text-error">{erro}</p>}
          <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] w-full justify-center disabled:opacity-50">
            {ocupado ? 'Enviando...' : 'Enviar código'}
          </button>
        </form>
      ) : (
        <form onSubmit={confirmar} className="space-y-4" noValidate>
          <p className="text-sm text-on-surface-variant">
            Mandamos um código no WhatsApp de <span className="text-on-surface font-medium tabular-nums">{exibirTelefone(numero)}</span>. Ele vale por 5 minutos.
          </p>
          <div>
            <label htmlFor="codigo-numero" className="label">Código de 6 dígitos</label>
            <input
              id="codigo-numero"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              value={codigo}
              onChange={(e) => { setCodigo(e.target.value.replace(/\D/g, '')); setErro('') }}
              aria-invalid={!!erro}
              aria-describedby={erro ? 'erro-codigo' : undefined}
              className="input-field text-center text-base tracking-[0.4em] tabular-nums"
            />
          </div>
          {erro && <p id="erro-codigo" role="alert" className="text-sm text-error">{erro}</p>}
          <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] w-full justify-center disabled:opacity-50">
            {ocupado ? 'Conferindo...' : 'Confirmar'}
          </button>
          <button
            type="button"
            onClick={() => { setPasso('numero'); setErro('') }}
            className="btn-ghost min-h-[44px] w-full justify-center"
          >
            Não chegou? Conferir o número
          </button>
        </form>
      )}
    </Painel>
  )
}

export default TrocarNumero
