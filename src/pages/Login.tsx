import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { requestOtp, verifyOtp } from '../api/auth'
import { useAuth } from '../context/AuthContext'
import { formatarTelefoneBR } from '../utils/telefone'

type Step = 'phone' | 'otp'

const RESEND_COOLDOWN = 60

export const Login: React.FC = () => {
  const { login } = useAuth()
  const contaApagada = useSearchParams()[0].get('conta') === 'apagada'

  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  // countdown timer
  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(formatarTelefoneBR(e.target.value))
    setError(null)
  }

  const getDigitsOnly = (formatted: string) => formatted.replace(/\D/g, '')

  const handleRequestOtp = useCallback(async () => {
    const raw = getDigitsOnly(phone)
    if (raw.length < 10) {
      setError('Número inválido. Use o formato (XX) XXXXX-XXXX')
      return
    }
    setLoading(true)
    setError(null)
    try {
      await requestOtp(`55${raw}`)
      setStep('otp')
      setCooldown(RESEND_COOLDOWN)
      setTimeout(() => inputRefs.current[0]?.focus(), 100)
    } catch (err: any) {
      setError(err.response?.data?.error ?? 'Erro ao enviar código. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }, [phone])

  const handleOtpInput = (index: number, value: string) => {
    const char = value.replace(/\D/g, '').slice(-1)
    const next = [...digits]
    next[index] = char
    setDigits(next)
    setError(null)
    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
  }

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (pasted.length === 0) return
    e.preventDefault()
    const next = Array(6).fill('')
    pasted.split('').forEach((d, i) => { next[i] = d })
    setDigits(next)
    setError(null)
    inputRefs.current[Math.min(pasted.length, 5)]?.focus()
  }

  const handleVerifyOtp = useCallback(async () => {
    const code = digits.join('')
    if (code.length < 6) {
      setError('Digite todos os 6 dígitos do código')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const raw = getDigitsOnly(phone)
      const { data } = await verifyOtp(`55${raw}`, code)
      login(data.user) // o LoginGuard leva para a tela de destino
    } catch (err: any) {
      setError(err.response?.data?.error ?? 'Código inválido. Tente novamente.')
      setDigits(Array(6).fill(''))
      setTimeout(() => inputRefs.current[0]?.focus(), 50)
    } finally {
      setLoading(false)
    }
  }, [digits, phone, login])

  // submit on Enter
  const handlePhoneKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleRequestOtp()
  }

  return (
    <main className="min-h-dvh flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        {/* Logo / Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-surface-container-high mb-4">
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-3xl">account_balance_wallet</span>
          </div>
          <h1 className="text-2xl font-semibold text-on-surface">Rotina</h1>
          <p className="text-sm text-on-surface-variant mt-1">Gestão de contas pessoais</p>
        </div>

        {contaApagada && (
          <p role="status" className="mb-4 rounded-2xl bg-surface-container px-4 py-3 text-sm text-on-surface-variant text-center">
            Sua conta e todos os seus dados foram apagados.
          </p>
        )}

        {/* Card */}
        <div className="bg-surface-container rounded-3xl p-6 shadow-xl">
          {step === 'phone' ? (
            <>
              <h2 className="text-lg font-medium text-on-surface mb-1">Entrar</h2>
              <p className="text-sm text-on-surface-variant mb-6">
                Digite seu número do WhatsApp para receber o código de acesso.
              </p>

              <div className="mb-4">
                <label htmlFor="login-telefone" className="label">
                  Número de telefone
                </label>
                <div className="flex min-h-[48px] items-stretch gap-2 bg-surface-container-high rounded-xl px-4 border border-outline-variant focus-within:border-primary focus-within:ring-1 focus-within:ring-primary transition-colors">
                  <span className="flex items-center text-on-surface-variant text-sm font-medium shrink-0">+55</span>
                  <input
                    id="login-telefone"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={handlePhoneChange}
                    onKeyDown={handlePhoneKeyDown}
                    placeholder="(11) 99999-9999"
                    className="bg-transparent flex-1 min-w-0 text-on-surface placeholder-on-surface-variant text-base sm:text-sm tabular-nums outline-none"
                    autoComplete="tel"
                    autoFocus
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="text-error text-xs mb-4">{error}</p>
              )}

              <button
                onClick={handleRequestOtp}
                disabled={loading}
                className="w-full bg-primary text-on-primary font-medium py-3 rounded-xl hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                {loading ? 'Enviando...' : 'Enviar código via WhatsApp'}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => { setStep('phone'); setError(null); setDigits(Array(6).fill('')) }}
                className="flex items-center gap-1 min-h-[44px] pr-3 -mt-2 mb-2 text-on-surface-variant text-sm hover:text-on-surface transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-base">arrow_back</span>
                Voltar
              </button>

              <h2 className="text-lg font-medium text-on-surface mb-1">Código de verificação</h2>
              <p className="text-sm text-on-surface-variant mb-6">
                Enviamos um código para <span className="text-on-surface font-medium">+55 {phone}</span> via WhatsApp.
              </p>

              {/* 6 digit inputs */}
              <div className="flex gap-2 justify-center mb-6" onPaste={handleOtpPaste}>
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => { inputRefs.current[i] = el }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={1}
                    value={d}
                    aria-label={`Dígito ${i + 1} de 6 do código`}
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    onChange={(e) => handleOtpInput(i, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(i, e)}
                    className="w-11 h-14 text-center text-xl font-bold text-on-surface bg-surface-container-high border border-outline-variant rounded-xl focus:border-primary focus:outline-none transition-colors"
                  />
                ))}
              </div>

              {error && (
                <p role="alert" className="text-error text-xs mb-4 text-center">{error}</p>
              )}

              <button
                onClick={handleVerifyOtp}
                disabled={loading || digits.join('').length < 6}
                className="w-full bg-primary text-on-primary font-medium py-3 rounded-xl hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed text-sm mb-3"
              >
                {loading ? 'Verificando...' : 'Verificar código'}
              </button>

              <div className="text-center">
                {cooldown > 0 ? (
                  <p className="text-on-surface-variant text-xs">
                    Reenviar código em <span className="text-on-surface font-medium">{cooldown}s</span>
                  </p>
                ) : (
                  <button
                    onClick={handleRequestOtp}
                    disabled={loading}
                    className="min-h-[44px] px-3 text-primary text-sm hover:underline disabled:opacity-50"
                  >
                    Reenviar código
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  )
}

export default Login
