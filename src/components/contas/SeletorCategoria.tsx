import React from 'react'
import Select from '../ui/Select'
import type { CategoriaGasto } from '../../utils/categoriasGasto'

export interface SeletorCategoriaProps {
  id: string
  valor: string
  onChange: (valor: string) => void
  categorias: CategoriaGasto[]
  /** Mostra a opção "Automática" (o backend deduz pela descrição). */
  automatica?: boolean
}

/** Só categorias visíveis — e a atual, se estiver oculta, para editar gasto antigo sem trocá-la. */
const SeletorCategoria: React.FC<SeletorCategoriaProps> = ({ id, valor, onChange, categorias, automatica }) => (
  <div>
    <label className="label" htmlFor={id}>Categoria</label>
    <Select
      id={id}
      value={valor}
      onChange={onChange}
      placeholder="Automática (pelo nome)"
      options={[
        ...(automatica ? [{ value: '', label: 'Automática (pelo nome)', icon: 'auto_awesome' }] : []),
        ...categorias
          .filter((c) => !c.oculta || c.key === valor)
          .map((c) => ({ value: c.key, label: c.nome, icon: c.icone })),
      ]}
    />
  </div>
)

export default SeletorCategoria
