import React, { useCallback, useEffect, useState } from 'react'
import { diarioApi } from '../../api/diario'
import NotaDoDiario from '../../components/rotina/NotaDoDiario'
import AvisoErro from '../../components/ui/AvisoErro'
import EstadoVazio from '../../components/ui/EstadoVazio'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useToast } from '../../context/ToastContext'
import type { DiaDoDiario, NotaDiario } from '../../types'
import { hojeLocal, tituloDoDia } from '../../utils/datas'
import { erroDaApi } from '../../utils/erros'
import { formatBRL } from '../../utils/format'

/** Até três nomes; o resto vira contagem. */
const resumir = (nomes: string[]): string =>
  nomes.length <= 3 ? nomes.join(', ') : `${nomes.slice(0, 3).join(', ')} e mais ${nomes.length - 3}`

const Registro: React.FC<{ icone: string; titulo: string; children: React.ReactNode }> = ({ icone, titulo, children }) => (
  <li className="flex items-start gap-2">
    <span className="material-symbols-outlined text-icone-md text-on-surface-variant shrink-0" aria-hidden="true">{icone}</span>
    <span className="min-w-0 text-sm text-on-surface-variant break-words">
      <span className="text-on-surface font-medium tabular-nums">{titulo}</span>
      {children && <> · {children}</>}
    </span>
  </li>
)

const Diario: React.FC = () => {
  const [dias, setDias] = useState<DiaDoDiario[] | null>(null)
  const [proximo, setProximo] = useState<string | null>(null)
  const [erro, setErro] = useState(false)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [texto, setTexto] = useState('')
  const [data, setData] = useState(hojeLocal())
  const [salvando, setSalvando] = useState(false)
  const [soNotas, setSoNotas] = useState(false)
  const [busca, setBusca] = useState('')
  const [achadas, setAchadas] = useState<Array<NotaDiario & { data: string }> | null>(null)
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      const r = await diarioApi.linha()
      setDias(r.dias)
      setProximo(r.proximo)
    } catch {
      setErro(true)
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const buscar = useCallback(async () => {
    try {
      setAchadas(await diarioApi.notas(busca.trim()))
    } catch {
      showError('Erro ao buscar as notas.')
    }
  }, [busca, showError])
  useEffect(() => {
    if (!soNotas) return
    const espera = setTimeout(buscar, 250)
    return () => clearTimeout(espera)
  }, [soNotas, buscar])

  const carregarMais = async () => {
    if (!proximo) return
    setCarregandoMais(true)
    try {
      const r = await diarioApi.linha(proximo)
      setDias((prev) => [...(prev ?? []), ...r.dias])
      setProximo(r.proximo)
    } catch {
      showError('Erro ao carregar os dias anteriores.')
    } finally {
      setCarregandoMais(false)
    }
  }

  const recarregar = () => (soNotas ? Promise.all([carregar(), buscar()]) : carregar())

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!texto.trim()) return
    setSalvando(true)
    try {
      await diarioApi.criar(texto.trim(), data || hojeLocal())
      success('Nota guardada!')
      setTexto('')
      setData(hojeLocal())
      await recarregar()
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao guardar a nota.'))
    } finally {
      setSalvando(false)
    }
  }

  // Editar e apagar mexem na tela sem recarregar: a pessoa pode estar vários dias abaixo.
  const trocar = (id: string, troca: (n: NotaDiario) => NotaDiario | null) => {
    const em = <T extends NotaDiario>(notas: T[]): T[] =>
      notas.flatMap((n) => { const x = n.id === id ? troca(n) : n; return x ? [{ ...n, ...x }] : [] })
    setDias((prev) => prev && prev.map((d) => ({ ...d, notas: em(d.notas) }))
      .filter((d) => d.notas.length + d.checklists.length + d.contas.length > 0 || d.gastos))
    setAchadas((prev) => prev && em(prev))
  }

  const cartaoDaNota = (n: NotaDiario, dia: string) => (
    <NotaDoDiario
      key={n.id}
      nota={n}
      dia={dia}
      onSalvar={async (novo) => {
        try {
          await diarioApi.editar(n.id, novo, dia)
          trocar(n.id, (x) => ({ ...x, texto: novo }))
          return true
        } catch (err) {
          showError(erroDaApi(err, 'Erro ao salvar a nota.'))
          return false
        }
      }}
      onApagar={async () => {
        try {
          await diarioApi.apagar(n.id)
          trocar(n.id, () => null)
          success('Nota apagada.', { rotulo: 'Desfazer', onClick: async () => { await diarioApi.criar(n.texto, dia, n.em); await recarregar() } })
        } catch (err) {
          showError(erroDaApi(err, 'Erro ao apagar a nota.'))
        }
      }}
    />
  )

  if (erro) return <AvisoErro texto="Não foi possível carregar o diário." onTentar={carregar} />

  const secaoDoDia = (dia: string, filhos: React.ReactNode) => (
    <section key={dia} aria-labelledby={`dia-${dia}`}>
      <h2 id={`dia-${dia}`} className="text-xl font-semibold text-on-surface mb-2">{tituloDoDia(dia)}</h2>
      <div className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">{filhos}</div>
    </section>
  )

  const notasPorDia = [...new Set((achadas ?? []).map((n) => n.data))]

  return (
    <div className="space-y-6 md:space-y-8 max-w-3xl">
      <form onSubmit={guardar} className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
        <label className="label" htmlFor="diario-nota">Nova nota</label>
        <textarea
          id="diario-nota"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="Como foi o dia?"
          className="input-field"
        />
        <div className="flex items-center justify-between gap-4">
          <input
            type="date"
            aria-label="Dia da nota"
            value={data}
            max={hojeLocal()}
            onChange={(e) => setData(e.target.value)}
            className="input-field w-auto"
          />
          <button type="submit" disabled={salvando || !texto.trim()} className="btn-primary min-h-[44px]">Guardar nota</button>
        </div>
        <p className="text-xs text-on-surface-variant">Pelo WhatsApp: /nota dormi bem, corri 5 km</p>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        {([['Tudo', false], ['Só notas', true]] as const).map(([rotulo, valor]) => (
          <button
            key={rotulo}
            onClick={() => setSoNotas(valor)}
            aria-pressed={soNotas === valor}
            className={`px-4 min-h-[44px] rounded-full text-sm font-medium transition-colors ${
              soNotas === valor ? 'bg-primary/20 text-primary' : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {rotulo}
          </button>
        ))}
        {soNotas && (
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            maxLength={100}
            placeholder="Buscar nas notas"
            aria-label="Buscar nas notas"
            className="input-field flex-1 min-w-[180px]"
          />
        )}
      </div>

      {soNotas ? (
        !achadas ? <SkeletonCard /> : achadas.length === 0 ? (
          <EstadoVazio icone="auto_stories" titulo={busca.trim() ? 'Nenhuma nota com esse texto' : 'Nenhuma nota ainda'} />
        ) : (
          notasPorDia.map((dia) => secaoDoDia(dia, achadas.filter((n) => n.data === dia).map((n) => cartaoDaNota(n, dia))))
        )
      ) : !dias ? <SkeletonCard /> : dias.length === 0 && !proximo ? (
        <EstadoVazio icone="auto_stories" titulo="Seu diário começa aqui">
          Além das notas, cada dia mostra os checklists, os gastos e as contas pagas.
        </EstadoVazio>
      ) : (
        dias.map((d) => secaoDoDia(d.data, (
          <>
            {d.notas.map((n) => cartaoDaNota(n, d.data))}
            {(d.checklists.length > 0 || d.gastos || d.contas.length > 0) && (
              <ul className={`space-y-2 ${d.notas.length > 0 ? 'pt-4 border-t border-outline-variant/30' : ''}`}>
                {d.checklists.map((c) => (
                  <Registro key={c.nome} icone="checklist" titulo={`${c.nome} ${c.feitos.length}/${c.total}`}>{resumir(c.feitos)}</Registro>
                ))}
                {d.gastos && (
                  <Registro icone="payments" titulo={formatBRL(d.gastos.total)}>
                    {d.gastos.itens.length === 1 ? '1 gasto' : `${d.gastos.itens.length} gastos`}: {resumir(d.gastos.itens.map((g) => g.descricao))}
                  </Registro>
                )}
                {d.contas.map((c, i) => (
                  <Registro key={i} icone="receipt_long" titulo={`${c.nome} paga`}>{formatBRL(c.valor)}</Registro>
                ))}
              </ul>
            )}
          </>
        )))
      )}

      {!soNotas && proximo && (
        <button onClick={carregarMais} disabled={carregandoMais} className="btn-ghost min-h-[44px] w-full justify-center">
          {carregandoMais ? 'Carregando…' : 'Mostrar dias anteriores'}
        </button>
      )}
    </div>
  )
}

export default Diario
