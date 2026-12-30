import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { importacaoApi } from '../../api/importacao'
import BotaoIcone from '../../components/ui/BotaoIcone'
import Interruptor from '../../components/ui/Interruptor'
import Modal from '../../components/ui/Modal'
import Select from '../../components/ui/Select'
import { useToast } from '../../context/ToastContext'
import { useCategorias } from '../../hooks/useCategorias'
import type { ImportacaoRecente, LinhaExtrato, PreviaExtrato } from '../../types'
import type { CategoriaGasto } from '../../utils/categoriasGasto'
import { erroDaApi } from '../../utils/erros'
import { TAMANHO_MAXIMO, agrupar, contagem, decodificar, trocarCategoria } from '../../utils/extrato'
import { formatBRL, formatDate } from '../../utils/format'

const POR_VEZ = 100
const diaMes = (data: string) => formatDate(data, 'dd/MM')
const periodoDe = (de: string, ate: string) => (de === ate ? diaMes(de) : `${diaMes(de)} a ${diaMes(ate)}`)

const Linha: React.FC<{
  linha: LinhaExtrato
  marcada: boolean
  categorias: CategoriaGasto[]
  onMarcar: () => void
  onCategoria: (chave: string) => void
}> = ({ linha, marcada, categorias, onMarcar, onCategoria }) => (
  <li className="flex items-start gap-1 py-1">
    <label className="w-11 h-11 -ml-2 shrink-0 flex items-center justify-center cursor-pointer">
      <input
        type="checkbox"
        checked={marcada}
        onChange={onMarcar}
        aria-label={`Importar ${linha.descricao}, ${formatBRL(linha.valor)}, ${diaMes(linha.data)}`}
        className="w-5 h-5 accent-primary [color-scheme:dark] cursor-pointer"
      />
    </label>
    <div className={`flex-1 min-w-0 pt-2 ${marcada ? '' : 'opacity-70'}`}>
      <p className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium text-on-surface break-words min-w-0">{linha.descricao}</span>
        <span className="text-sm font-semibold text-on-surface tabular-nums whitespace-nowrap">{formatBRL(linha.valor)}</span>
      </p>
      <p className="text-xs text-on-surface-variant tabular-nums">
        {diaMes(linha.data)}{linha.aviso && ` · ${linha.aviso}`}
      </p>
      {linha.categoria !== null && marcada && (
        <Select
          variant="chip"
          className="mt-2"
          aria-label={`Categoria de ${linha.descricao}`}
          value={linha.categoria}
          onChange={onCategoria}
          options={categorias
            .filter((c) => !c.oculta || c.key === linha.categoria)
            .map((c) => ({ value: c.key, label: c.nome, icon: c.icone }))}
        />
      )}
    </div>
  </li>
)

const Grupo: React.FC<{
  titulo: string
  ajuda: string
  linhas: LinhaExtrato[]
  marcadas: ReadonlySet<string>
  categorias: CategoriaGasto[]
  onMarcar: (refs: string[], sim: boolean) => void
  onCategoria: (ref: string, chave: string) => void
}> = ({ titulo, ajuda, linhas, marcadas, categorias, onMarcar, onCategoria }) => {
  const [visiveis, setVisiveis] = useState(POR_VEZ)
  const todas = useRef<HTMLInputElement>(null)
  const quantas = linhas.filter((l) => marcadas.has(l.ref)).length
  useEffect(() => {
    if (todas.current) todas.current.indeterminate = quantas > 0 && quantas < linhas.length
  }, [quantas, linhas.length])
  if (linhas.length === 0) return null

  return (
    <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 pt-4">
      <label className="flex items-start gap-1 cursor-pointer">
        <span className="w-11 h-11 -ml-2 shrink-0 flex items-center justify-center">
          <input
            ref={todas}
            type="checkbox"
            checked={quantas === linhas.length}
            onChange={() => onMarcar(linhas.map((l) => l.ref), quantas < linhas.length)}
            aria-label={`Marcar tudo em ${titulo}`}
            className="w-5 h-5 accent-primary [color-scheme:dark] cursor-pointer"
          />
        </span>
        <span className="flex-1 min-w-0 pt-2">
          <span className="flex items-baseline justify-between gap-4">
            <span className="text-base font-semibold text-on-surface">{titulo}</span>
            <span className="text-xs text-on-surface-variant tabular-nums whitespace-nowrap">{quantas} de {linhas.length}</span>
          </span>
          <span className="block text-xs text-on-surface-variant">{ajuda}</span>
        </span>
      </label>
      <ul className="mt-2 divide-y divide-outline-variant/30">
        {linhas.slice(0, visiveis).map((l) => (
          <Linha
            key={l.ref}
            linha={l}
            marcada={marcadas.has(l.ref)}
            categorias={categorias}
            onMarcar={() => onMarcar([l.ref], !marcadas.has(l.ref))}
            onCategoria={(chave) => onCategoria(l.ref, chave)}
          />
        ))}
      </ul>
      {linhas.length > visiveis && (
        <button onClick={() => setVisiveis((v) => v + POR_VEZ)} className="btn-ghost min-h-[44px] mx-auto">
          Mostrar mais {Math.min(POR_VEZ, linhas.length - visiveis)}
        </button>
      )}
    </section>
  )
}

const ImportarExtrato: React.FC = () => {
  const categorias = useCategorias()
  const { success, error: showError, info } = useToast()
  const [lendo, setLendo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [arquivo, setArquivo] = useState<{ nome: string; conteudo: string } | null>(null)
  const [previa, setPrevia] = useState<PreviaExtrato | null>(null)
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [salvando, setSalvando] = useState(false)
  const [feito, setFeito] = useState<{ lote: string; gastos: number; receitas: number; de: string; ate: string } | null>(null)
  const [recentes, setRecentes] = useState<ImportacaoRecente[]>([])
  const [desfazer, setDesfazer] = useState<ImportacaoRecente | null>(null)
  const [desfazendo, setDesfazendo] = useState(false)

  const carregarRecentes = () => { importacaoApi.recentes().then(setRecentes, () => setRecentes([])) }
  useEffect(carregarRecentes, [])

  const pedirPrevia = async (nome: string, conteudo: string, positivoEhGasto?: boolean) => {
    setLendo(true)
    setErro(null)
    try {
      const p = await importacaoApi.previa(conteudo, positivoEhGasto)
      setArquivo({ nome, conteudo })
      setPrevia(p)
      setMarcadas(new Set(p.linhas.filter((l) => l.marcada).map((l) => l.ref)))
      setFeito(null)
    } catch (err) {
      setErro(erroDaApi(err, 'Não foi possível ler o arquivo. Tente de novo.'))
    } finally {
      setLendo(false)
    }
  }

  const escolher = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const escolhido = e.target.files?.[0]
    // Limpa para poder escolher o mesmo arquivo de novo.
    e.target.value = ''
    if (!escolhido) return
    if (escolhido.size > TAMANHO_MAXIMO) return setErro('O arquivo passa de 3 MB. Exporte um período menor.')
    pedirPrevia(escolhido.name, decodificar(await escolhido.arrayBuffer()))
  }

  const voltar = () => {
    setPrevia(null)
    setArquivo(null)
    setErro(null)
    carregarRecentes()
  }

  const marcar = (refs: string[], sim: boolean) =>
    setMarcadas((atual) => {
      const nova = new Set(atual)
      refs.forEach((r) => (sim ? nova.add(r) : nova.delete(r)))
      return nova
    })

  const mudarCategoria = (ref: string, chave: string) => {
    if (!previa) return
    const { linhas, iguais } = trocarCategoria(previa.linhas, ref, chave)
    setPrevia({ ...previa, linhas })
    if (iguais > 1) info(`Categoria aplicada a ${iguais} lançamentos com o mesmo nome.`)
  }

  const importar = async () => {
    if (!previa) return
    setSalvando(true)
    try {
      const r = await importacaoApi.importar(previa.linhas.filter((l) => marcadas.has(l.ref)))
      setFeito({ ...r, de: previa.de, ate: previa.ate })
      voltar()
      window.scrollTo({ top: 0 })
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao importar. Nada foi gravado.'))
    } finally {
      setSalvando(false)
    }
  }

  const confirmarDesfazer = async () => {
    if (!desfazer) return
    setDesfazendo(true)
    try {
      await importacaoApi.desfazer(desfazer.lote)
      success('Importação desfeita.')
      if (feito?.lote === desfazer.lote) setFeito(null)
      setDesfazer(null)
      carregarRecentes()
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao desfazer a importação.'))
    } finally {
      setDesfazendo(false)
    }
  }

  const grupos = previa ? agrupar(previa.linhas) : null
  const escolhidas = previa?.linhas.filter((l) => marcadas.has(l.ref)) ?? []
  const totalGastos = escolhidas.reduce((s, l) => s + (l.tipo === 'gasto' ? l.valor : 0), 0)

  return (
    <div className="space-y-6 md:space-y-8 animate-fadeIn max-w-3xl">
      <Link to="/gastos/dia-a-dia" className="inline-flex items-center gap-1 min-h-[44px] text-sm font-medium text-on-surface-variant hover:text-on-surface">
        <span className="material-symbols-outlined text-icone-md" aria-hidden="true">arrow_back</span>Gastos
      </Link>

      {feito && (
        <section role="status" className="glass-card rounded-2xl border border-tertiary/30 p-4 md:p-6 space-y-4">
          <p className="flex items-center gap-2 text-sm font-medium text-on-surface">
            <span className="material-symbols-outlined text-tertiary" aria-hidden="true">check_circle</span>
            {feito.gastos + feito.receitas > 0
              ? `Importação concluída: ${contagem(feito.gastos, feito.receitas)}.`
              : 'Tudo o que você marcou já tinha sido importado.'}
          </p>
          <Link to={`/gastos/dia-a-dia?de=${feito.de}&ate=${feito.ate}`} className="btn-ghost min-h-[44px] w-fit bg-primary/10 text-primary">
            Ver gastos de {periodoDe(feito.de, feito.ate)}
          </Link>
        </section>
      )}

      {!previa && (
        <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-on-surface">Importar extrato</h2>
            <p className="text-sm text-on-surface-variant mt-1">
              No app ou no site do banco, exporte o extrato da conta ou a fatura do cartão em OFX. CSV também serve.
              Você confere tudo antes de gravar.
            </p>
          </div>
          {/* Sem accept: o iPhone não conhece .ofx e deixaria o arquivo cinza. */}
          <label className={`btn-primary min-h-[44px] w-full sm:w-fit justify-center cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-on-surface ${lendo ? 'opacity-60 pointer-events-none' : ''}`}>
            <input type="file" onChange={escolher} disabled={lendo} className="sr-only" />
            <span className="material-symbols-outlined text-icone-md" aria-hidden="true">upload_file</span>
            {lendo ? 'Lendo…' : 'Escolher arquivo'}
          </label>
          {erro && <p role="alert" className="text-sm text-error">{erro}</p>}
        </section>
      )}

      {!previa && recentes.length > 0 && (
        <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6">
          <h2 className="text-xl font-semibold text-on-surface">Importações recentes</h2>
          <ul className="divide-y divide-outline-variant/30 mt-1">
            {recentes.map((r) => (
              <li key={r.lote} className="flex items-center gap-2 py-1">
                <span className="flex-1 min-w-0 text-sm text-on-surface">
                  {contagem(r.gastos, r.receitas)}
                  <span className="block text-xs text-on-surface-variant tabular-nums">
                    De {periodoDe(r.de, r.ate)}{r.total > 0 && ` · ${formatBRL(r.total)} em gastos`} · importado em {formatDate(r.quando, 'dd/MM')}
                  </span>
                </span>
                <BotaoIcone icone="undo" rotulo={`Desfazer importação de ${contagem(r.gastos, r.receitas)}`} onClick={() => setDesfazer(r)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {previa && grupos && arquivo && (
        <>
          <section className="glass-card rounded-2xl border border-outline-variant/50 p-4 md:p-6 space-y-4">
            <div className="flex items-start gap-4">
              <span className="material-symbols-outlined text-primary mt-1" aria-hidden="true">description</span>
              <div className="flex-1 min-w-0">
                <h2 className="text-xl font-semibold text-on-surface break-all">{arquivo.nome}</h2>
                <p className="text-xs text-on-surface-variant">
                  {previa.cartao ? 'Fatura de cartão' : 'Extrato'} de {periodoDe(previa.de, previa.ate)}
                  {previa.jaImportadas > 0 && ` · ${previa.jaImportadas} já ${previa.jaImportadas === 1 ? 'importado' : 'importados'} antes`}
                  {previa.ignoradas > 0 && ` · ${previa.ignoradas} ${previa.ignoradas === 1 ? 'linha' : 'linhas'} sem data ou valor`}
                </p>
              </div>
              <BotaoIcone icone="close" rotulo="Trocar de arquivo" className="-mt-2 -mr-2" onClick={voltar} />
            </div>
            {previa.positivoEhGasto !== null && (
              <Interruptor
                rotulo="Valor positivo é gasto"
                descricao="Ligue se os gastos apareceram em Entradas."
                ligado={previa.positivoEhGasto}
                disabled={lendo}
                onChange={(sim) => pedirPrevia(arquivo.nome, arquivo.conteudo, sim)}
              />
            )}
            {erro && <p role="alert" className="text-sm text-error">{erro}</p>}
          </section>

          {previa.linhas.length === 0 && (
            <p className="text-sm text-on-surface-variant">Todos os lançamentos deste arquivo já foram importados.</p>
          )}
          <Grupo
            titulo="Gastos novos" ajuda="Entram na categoria sugerida, que você pode trocar."
            linhas={grupos.novos} marcadas={marcadas} categorias={categorias} onMarcar={marcar} onCategoria={mudarCategoria}
          />
          <Grupo
            titulo="Para conferir" ajuda="Parecem repetidos ou não são gasto. Marque só o que faltar."
            linhas={grupos.conferir} marcadas={marcadas} categorias={categorias} onMarcar={marcar} onCategoria={mudarCategoria}
          />
          <Grupo
            titulo="Entradas" ajuda="Marque o que é receita. O resto fica de fora."
            linhas={grupos.entradas} marcadas={marcadas} categorias={categorias} onMarcar={marcar} onCategoria={mudarCategoria}
          />

          {previa.linhas.length > 0 && (
            <div className="sticky bottom-[68px] md:bottom-4 z-20 flex items-center gap-4 rounded-2xl border border-outline-variant/50 bg-surface-container-high p-4 shadow-2xl">
              <p className="flex-1 min-w-0 text-xs text-on-surface-variant">
                {escolhidas.length === 0 ? 'Nada marcado' : contagem(escolhidas.filter((l) => l.tipo === 'gasto').length, escolhidas.filter((l) => l.tipo === 'receita').length)}
                {totalGastos > 0 && <span className="block text-sm font-semibold text-on-surface tabular-nums">{formatBRL(totalGastos)}</span>}
              </p>
              <button onClick={importar} disabled={salvando || escolhidas.length === 0} className="btn-primary min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed">
                {salvando ? 'Importando…' : 'Importar'}
              </button>
            </div>
          )}
        </>
      )}

      <Modal
        isOpen={!!desfazer}
        onClose={() => setDesfazer(null)}
        onConfirm={confirmarDesfazer}
        title="Desfazer importação"
        description={`${desfazer ? contagem(desfazer.gastos, desfazer.receitas) : ''} desta importação serão excluídos, inclusive o que você editou depois.`}
        confirmLabel="Desfazer"
        variant="danger"
        icon="undo"
        loading={desfazendo}
      />
    </div>
  )
}

export default ImportarExtrato
