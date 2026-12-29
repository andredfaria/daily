interface Props<V extends string> {
  /** Lido pelo leitor de tela. */
  rotulo: string
  opcoes: Array<{ value: V; label: string }>
  valor: V
  onChange: (valor: V) => void
}

/** Escolha única entre poucas opções curtas, lado a lado. */
function Segmentado<V extends string>({ rotulo, opcoes, valor, onChange }: Props<V>) {
  return (
    <div className="flex rounded-xl bg-surface-container p-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={valor === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-h-[44px] px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            valor === o.value ? 'bg-primary text-on-primary-fixed' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default Segmentado
