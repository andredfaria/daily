import React, { useId, useLayoutEffect, useRef } from 'react'
import {
  DEFAULT_DECIMALS,
  contarDigitos,
  interpretarNumeroColado,
  mascaraMoeda,
  normalizeNumericInput,
  posicaoDoCursor,
  sanitizeNumericInput,
  stepNumericInput,
  type NumericMode,
} from '../../utils/numberInput'

export interface NumberFieldProps {
  /** Texto do campo. Sempre string — "" significa campo vazio, não zero. */
  value: string
  onChange: (value: string) => void
  label?: string
  /** integer = dia/quantidade inteira · decimal = quantidade · currency = R$ */
  mode?: NumericMode
  decimals?: number
  min?: number
  max?: number
  /** Passo das setas ↑/↓ do teclado. */
  step?: number
  prefix?: string
  suffix?: string
  placeholder?: string
  hint?: string
  error?: string
  required?: boolean
  disabled?: boolean
  clearable?: boolean
  autoFocus?: boolean
  name?: string
  className?: string
  /** Sobrescreve o visual do input (ex.: card mais escuro do onboarding). */
  inputClassName?: string
  onBlur?: () => void
}

/**
 * Campo numérico do Rotina.
 *
 * Por que não `type="number"`:
 * - a roda do mouse altera o valor sem querer e as setinhas ocupam área de toque;
 * - no Brasil o usuário digita vírgula, que o navegador descarta silenciosamente;
 * - o valor fica inacessível quando inválido, o que atrapalha a validação.
 *
 * Aqui usamos `type="text"` + `inputMode`, que abre o teclado numérico no
 * celular do mesmo jeito, e mantemos o estado como string para o campo poder
 * ficar vazio de verdade.
 *
 * Em dinheiro (`mode="currency"`) o texto passa pela `mascaraMoeda`: os
 * dígitos entram pela direita (centavos) e o milhar formata ao vivo, com o
 * cursor ancorado pela quantidade de dígitos à direita. Assim nenhuma tecla
 * é descartada e dá para digitar no fim, no meio ou apagar no meio sem o
 * cursor saltar. Fora do dinheiro, a normalização (vírgula solta, min/max,
 * centavos) acontece no blur — nunca a cada tecla, para não brigar com quem
 * está digitando.
 */
const NumberField: React.FC<NumberFieldProps> = ({
  value,
  onChange,
  label,
  mode = 'currency',
  decimals,
  min,
  max,
  step,
  prefix,
  suffix,
  placeholder,
  hint,
  error,
  required = false,
  disabled = false,
  clearable = true,
  autoFocus = false,
  name,
  className = '',
  inputClassName = '',
  onBlur,
}) => {
  const reactId = useId()
  const inputId = name ?? `num-${reactId}`
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  // Cursor a repor depois que o valor mascarado chega ao DOM.
  const cursorPendente = useRef<{ valor: string; pos: number } | null>(null)

  const casas = decimals ?? DEFAULT_DECIMALS[mode]
  const passo = step ?? 1
  const padDecimals = mode === 'currency'
  const opcoes = { decimals: casas, min, max, padDecimals }

  const emDinheiro = mode === 'currency'
  const mascarar = (texto: string) => mascaraMoeda(texto, casas)
  // O que aparece no campo: dinheiro passa pela máscara mesmo quando o
  // estado do formulário ainda guarda o valor sem o milhar ("1234,56").
  const visivel = emDinheiro ? mascarar(value) : value

  const temValor = visivel !== ''
  const mostraLimpar = clearable && !disabled

  /**
   * Manda o valor para o formulário. Em dinheiro, o texto primeiro vira
   * máscara e o cursor é recolocado onde o usuário estava (medido em
   * dígitos à direita, para não saltar para o fim do campo).
   */
  const emitir = (texto: string, digitosADireita = 0) => {
    if (!emDinheiro) {
      onChange(sanitizeNumericInput(texto, { decimals: casas }))
      return
    }
    const mascarado = mascarar(texto)
    if (mascarado === texto) {
      onChange(texto)
      return
    }
    const pos = posicaoDoCursor(mascarado, digitosADireita)
    cursorPendente.current = { valor: mascarado, pos }
    // Escreve no DOM na hora: quando o valor mascarado é igual ao do estado,
    // o React não re-renderiza e o descartado ficaria visível até a próxima
    // atualização qualquer do campo.
    const campo = inputRef.current
    if (campo && campo.value !== mascarado) {
      campo.value = mascarado
      campo.setSelectionRange(pos, pos)
    }
    onChange(mascarado)
  }

  // Depois do React gravar o valor, devolve o cursor para onde o usuário
  // estava — cobre o caso em que a escrita direta acima não aconteceu.
  useLayoutEffect(() => {
    const pendente = cursorPendente.current
    if (!pendente) return
    cursorPendente.current = null
    const campo = inputRef.current
    if (!campo || pendente.valor !== value || document.activeElement !== campo) return
    campo.setSelectionRange(pendente.pos, pendente.pos)
  }, [value])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const texto = e.target.value
    const caret = e.target.selectionStart ?? texto.length
    emitir(texto, contarDigitos(texto.slice(caret)))
  }

  // Colar não passa pelo handleChange: lá "R$ 1.234,56" já chegaria grudado
  // no que havia no campo e o ponto de milhar viraria vírgula decimal.
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const colado = interpretarNumeroColado(e.clipboardData.getData('text'))
    e.preventDefault()
    if (colado === null) return
    const campo = e.currentTarget
    const inicio = campo.selectionStart ?? visivel.length
    const fim = campo.selectionEnd ?? visivel.length
    const combinado = visivel.slice(0, inicio) + colado + visivel.slice(fim)
    emitir(combinado, contarDigitos(combinado.slice(inicio + colado.length)))
  }

  const handleBlur = () => {
    cursorPendente.current = null
    const normalizado = normalizeNumericInput(value, opcoes)
    const fechado = emDinheiro ? mascarar(normalizado) : normalizado
    if (fechado !== value) onChange(fechado)
    onBlur?.()
  }

  // Setas ↑/↓ repõem o incremento que o spinner nativo daria.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const proximo = stepNumericInput(value, e.key === 'ArrowUp' ? passo : -passo, opcoes)
    onChange(emDinheiro ? mascarar(proximo) : proximo)
  }

  // Focar de fora (Tab, autofoco, clique) seleciona tudo: trocar o valor
  // inteiro vira digitar por cima. Com o campo já focado, o clique deixa o
  // navegador posicionar o cursor — é assim que se edita o meio do valor.
  const focarSelecionando = (e: React.MouseEvent<HTMLInputElement>) => {
    const campo = e.currentTarget
    if (document.activeElement === campo) return
    e.preventDefault()
    campo.focus()
  }

  const handleFocus = () => {
    if (temValor) inputRef.current?.select()
  }

  const limpar = () => {
    onChange('')
    inputRef.current?.focus()
  }

  // Erro e ajuda ocupam o mesmo espaço abaixo do campo — descreve o que existe.
  const descricao = error ? errorId : hint ? hintId : undefined

  return (
    <div className={className}>
      {label && (
        <label htmlFor={inputId} className="label">
          {label}
          {required && <span className="text-error"> *</span>}
        </label>
      )}

      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-medium text-on-surface-variant">
            {prefix}
          </span>
        )}

        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          inputMode={casas > 0 ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          disabled={disabled}
          // Obrigatoriedade é anunciada, mas não delegada ao navegador: o balão
          // nativo apareceria por cima da nossa mensagem de erro no campo.
          aria-required={required}
          value={visivel}
          placeholder={placeholder}
          onChange={handleChange}
          onPaste={handlePaste}
          onBlur={handleBlur}
          onFocus={handleFocus}
          onMouseDown={focarSelecionando}
          onKeyDown={handleKeyDown}
          aria-invalid={!!error}
          aria-describedby={descricao}
          className={[
            'input-field tabular-nums',
            error ? 'error' : '',
            prefix ? 'pl-afixo' : '',
            // Espaço reservado o tempo todo: o botão limpar aparecendo não
            // pode empurrar o que já está escrito.
            suffix && mostraLimpar ? 'pr-afixo-duplo' : suffix || mostraLimpar ? 'pr-afixo' : '',
            inputClassName,
          ]
            .filter(Boolean)
            .join(' ')}
        />

        {suffix && (
          <span
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-sm font-medium text-on-surface-variant ${
              mostraLimpar ? 'right-12' : 'right-4'
            }`}
          >
            {suffix}
          </span>
        )}

        {mostraLimpar && (
          <button
            type="button"
            tabIndex={temValor ? 0 : -1}
            aria-hidden={!temValor}
            aria-label={label ? `Limpar ${label}` : 'Limpar campo'}
            onClick={limpar}
            className={`absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-on-surface-variant transition-all duration-200 hover:bg-surface-container-high hover:text-on-surface ${
              temValor ? 'cursor-pointer opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-icone-md">close</span>
          </button>
        )}
      </div>

      {error ? (
        <p id={errorId} role="alert" className="mt-1 flex items-center gap-1 text-xs text-error">
          <span aria-hidden="true" className="material-symbols-outlined text-icone-sm">error</span>
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="mt-1 text-xs text-on-surface-variant">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

export default NumberField
