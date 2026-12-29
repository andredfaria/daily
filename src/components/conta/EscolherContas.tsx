import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { billsApi } from '../../api/bills'
import { useToast } from '../../context/ToastContext'
import type { Bill } from '../../types'
import { erroDaApi } from '../../utils/erros'
import { formatBRL, getRecurrenceShortLabel } from '../../utils/format'
import AvisoErro from '../ui/AvisoErro'
import Interruptor from '../ui/Interruptor'
import Painel from '../ui/Painel'

/** Liga e desliga o compartilhamento de cada conta da pessoa. Salva na hora. */
const EscolherContas: React.FC<{ onFechar: () => void }> = ({ onFechar }) => {
  const { error } = useToast()
  const [contas, setContas] = useState<Bill[] | null>(null)
  const [falhou, setFalhou] = useState(false)

  const carregar = () => {
    setFalhou(false)
    billsApi.list()
      .then((todas) => setContas(todas.filter((c) => !c.owner_name && c.is_active)))
      .catch(() => setFalhou(true))
  }
  useEffect(carregar, [])

  const mudar = async (conta: Bill, shared: boolean) => {
    const marcar = (valor: boolean) => setContas((atuais) => atuais!.map((c) => (c.id === conta.id ? { ...c, shared: valor } : c)))
    marcar(shared)
    try {
      await billsApi.update(conta.id, { shared })
    } catch (err) {
      marcar(!shared)
      error(erroDaApi(err, 'Não foi possível salvar.'))
    }
  }

  return (
    <Painel titulo="Contas compartilhadas" subtitulo="As ligadas aparecem para o grupo." onFechar={onFechar}>
      {falhou ? (
        <AvisoErro texto="Não foi possível carregar suas contas." onTentar={carregar} />
      ) : !contas ? (
        <div className="h-32 shimmer-bg rounded-xl" />
      ) : contas.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          Você ainda não tem contas ativas. <Link to="/contas/nova" className="text-primary underline">Criar a primeira</Link>
        </p>
      ) : (
        <ul className="divide-y divide-outline-variant/30">
          {contas.map((c) => (
            <li key={c.id} className="py-1.5">
              <Interruptor
                rotulo={c.name}
                descricao={`${formatBRL(Number(c.amount))} · ${getRecurrenceShortLabel(c.recurrence_type)}`}
                ligado={c.shared}
                onChange={(ligado) => mudar(c, ligado)}
              />
            </li>
          ))}
        </ul>
      )}
    </Painel>
  )
}

export default EscolherContas
