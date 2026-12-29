import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { lembretesApi, type DadosLembrete } from '../../api/lembretes'
import FormLembrete from '../../components/rotina/FormLembrete'
import AvisoErro from '../../components/ui/AvisoErro'
import BotaoIcone from '../../components/ui/BotaoIcone'
import EstadoVazio from '../../components/ui/EstadoVazio'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import type { LembreteLivre, ListaLembretes } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { quandoSai } from '../../utils/lembretes'

const FRASES = 'me lembra de ligar para o dentista amanhã às 9h'

const Lembretes: React.FC = () => {
  const [lista, setLista] = useState<ListaLembretes | null>(null)
  const [erro, setErro] = useState(false)
  const [form, setForm] = useState<string | null>(null) // 'novo' ou o id em edição
  const { user } = useAuth()
  const { success, error: showError } = useToast()

  const carregar = useCallback(async () => {
    setErro(false)
    try {
      setLista(await lembretesApi.listar())
    } catch {
      setErro(true)
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const gravar = async (acao: () => Promise<ListaLembretes>, feito: string, falha: string): Promise<boolean> => {
    try {
      setLista(await acao())
      success(feito)
      return true
    } catch (err) {
      showError(erroDaApi(err, falha))
      return false
    }
  }

  const apagar = async (l: LembreteLivre) => {
    try {
      setLista(await lembretesApi.apagar(l.id))
      const dados: DadosLembrete = { texto: l.texto, data: l.data, hora: l.hora, repeticao: l.repeticao }
      success('Lembrete apagado.', l.ativo
        ? { rotulo: 'Desfazer', onClick: () => gravar(() => lembretesApi.criar(dados), 'Lembrete de volta.', 'Não foi possível recuperar o lembrete.') }
        : undefined)
    } catch (err) {
      showError(erroDaApi(err, 'Erro ao apagar o lembrete.'))
    }
  }

  if (erro) return <AvisoErro texto="Não foi possível carregar os lembretes." onTentar={carregar} />
  if (!lista) return <SkeletonCard />

  const novo = (
    <button onClick={() => setForm('novo')} className="btn-primary min-h-[44px]">
      <span className="material-symbols-outlined text-lg" aria-hidden="true">add</span>Novo lembrete
    </button>
  )

  const linha = (l: LembreteLivre) => form === l.id ? (
    <li key={l.id} className="py-3">
      <FormLembrete
        inicial={l}
        onSalvar={(d) => gravar(() => lembretesApi.editar(l.id, d), l.ativo ? 'Lembrete atualizado!' : 'Lembrete marcado de novo!', 'Erro ao salvar o lembrete.')}
        onCancelar={() => setForm(null)}
      />
    </li>
  ) : (
    <li key={l.id} className="flex items-center gap-2 py-2">
      <span
        className={`material-symbols-outlined text-xl shrink-0 mr-1 ${l.ativo ? 'text-primary' : 'text-on-surface-variant'}`}
        aria-hidden="true"
      >
        {!l.ativo ? 'done' : l.rotulo ? 'event_repeat' : 'alarm'}
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-sm break-words ${l.ativo ? 'font-medium text-on-surface' : 'text-on-surface-variant'}`}>{l.texto}</span>
        <span className="block text-xs text-on-surface-variant tabular-nums">
          {l.rotulo ? `${l.rotulo[0].toUpperCase()}${l.rotulo.slice(1)} · próximo ` : ''}{quandoSai(l)}
        </span>
      </span>
      <BotaoIcone
        icone={l.ativo ? 'edit' : 'replay'}
        rotulo={l.ativo ? `Editar ${l.texto}` : `Marcar de novo ${l.texto}`}
        onClick={() => setForm(l.id)}
      />
      <BotaoIcone icone="delete" rotulo={`Apagar ${l.texto}`} perigo onClick={() => apagar(l)} />
    </li>
  )

  const vazio = lista.proximos.length === 0

  return (
    <div className="space-y-5 max-w-3xl">
      {user?.whatsapp_alerts_enabled === false && (
        <p role="status" className="rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm text-on-surface">
          Os avisos do WhatsApp estão desligados, então os lembretes não serão enviados.{' '}
          <Link to="/configuracoes" className="text-primary underline">Ligar em Configurações</Link>
        </p>
      )}

      {!vazio && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-on-surface-variant">
            <span className="text-on-surface font-semibold tabular-nums">{lista.proximos.length}</span>{' '}
            {lista.proximos.length === 1 ? 'marcado' : 'marcados'}
          </p>
          {novo}
        </div>
      )}

      {form === 'novo' && (
        <FormLembrete
          onSalvar={(d) => gravar(() => lembretesApi.criar(d), 'Lembrete marcado!', 'Erro ao salvar o lembrete.')}
          onCancelar={() => setForm(null)}
        />
      )}

      {vazio && form !== 'novo' && (
        <EstadoVazio icone="alarm" titulo="Nenhum lembrete marcado">
          <p className="mb-4">O aviso chega no seu WhatsApp na hora marcada. Também dá para marcar por lá: “{FRASES}”.</p>
          <div className="flex justify-center">{novo}</div>
        </EstadoVazio>
      )}

      {!vazio && (
        <section className="glass-card rounded-2xl border border-outline-variant/50 px-5 py-3" aria-label="Próximos lembretes">
          <ul className="divide-y divide-outline-variant/30">{lista.proximos.map(linha)}</ul>
        </section>
      )}

      {!vazio && (
        <p className="text-xs text-on-surface-variant">Pelo WhatsApp: “{FRASES}” ou /lembretes para ver a lista.</p>
      )}

      {lista.enviados.length > 0 && (
        <section aria-labelledby="lembretes-enviados">
          <h2 id="lembretes-enviados" className="text-sm font-semibold text-on-surface mb-2">Últimos enviados</h2>
          <ul className="glass-card rounded-2xl border border-outline-variant/50 px-5 py-3 divide-y divide-outline-variant/30">{lista.enviados.map(linha)}</ul>
        </section>
      )}
    </div>
  )
}

export default Lembretes
