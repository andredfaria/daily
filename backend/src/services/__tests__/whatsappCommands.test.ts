import {
  parseComando,
  textoDaMensagem,
  idDaMensagem,
  ehGrupo,
  candidatosDoRemetente,
  textoContas,
  textoCarteira,
  textoHoje,
  textoAjuda,
  blocoCarteiraSemana,
  blocoChecklistsSemana,
  blocoGastosSemana,
} from '../whatsappCommands'
import { somarDias } from '../datas'

describe('parseComando', () => {
  it('reconhece os comandos com barra, sem ligar para caixa e acento', () => {
    expect(parseComando('/contas')).toBe('contas')
    expect(parseComando('  /CARTEIRA ')).toBe('carteira')
    expect(parseComando('/Hoje por favor')).toBe('hoje')
    expect(parseComando('/ajudá')).toBe('ajuda')
  })

  it('ignora texto sem barra', () => {
    expect(parseComando('contas')).toBeNull()
    expect(parseComando('obrigado')).toBeNull()
    expect(parseComando('')).toBeNull()
    expect(parseComando(undefined)).toBeNull()
  })

  it('separa lembrar de lembretes e nota de notas', () => {
    expect(parseComando('/lembrar pão amanhã')).toBe('lembrar')
    expect(parseComando('/lembrete pão amanhã')).toBe('lembrar')
    expect(parseComando('/lembretes')).toBe('lembretes')
    expect([parseComando('/nota dormi bem'), parseComando('/notas')]).toEqual(['nota', 'notas'])
  })

  it('barra com palavra desconhecida vira desconhecido', () => {
    expect(parseComando('/saldo')).toBe('desconhecido')
    expect(parseComando('/')).toBe('desconhecido')
  })
})

describe('leitura do payload', () => {
  it('acha o texto no body ou no formato do GOWS', () => {
    expect(textoDaMensagem({ body: '/hoje' })).toBe('/hoje')
    expect(textoDaMensagem({ _data: { Message: { conversation: '/contas' } } })).toBe('/contas')
    expect(textoDaMensagem({ _data: { Message: { extendedTextMessage: { text: '/x' } } } })).toBe('/x')
    expect(textoDaMensagem({})).toBeNull()
  })

  it('acha o id como string ou _serialized', () => {
    expect(idDaMensagem({ id: 'ABC' })).toBe('ABC')
    expect(idDaMensagem({ id: { _serialized: 'true_x_ABC' } })).toBe('true_x_ABC')
    expect(idDaMensagem({})).toBeNull()
  })

  it('detecta grupo', () => {
    expect(ehGrupo({ from: '1203@g.us' })).toBe(true)
    expect(ehGrupo({ from: '5511999998888@c.us' })).toBe(false)
  })
})

describe('candidatosDoRemetente', () => {
  it('telefone vira dígitos mais a variante do 9º dígito', () => {
    expect(candidatosDoRemetente({ from: '5511999998888@c.us' }).sort())
      .toEqual(['551199998888', '5511999998888'].sort())
  })

  it('LID entra inteiro, e o telefone alternativo também', () => {
    const c = candidatosDoRemetente({
      from: '51810291171433@lid',
      _data: { Info: { SenderAlt: '5511999998888:12@s.whatsapp.net' } },
    })
    expect(c).toContain('51810291171433@lid')
    expect(c).toContain('5511999998888')
    expect(c).toContain('551199998888')
  })

  it('ignora lixo e grupo', () => {
    expect(candidatosDoRemetente({ from: '1203@g.us', participant: 'x' })).toEqual([])
  })
})

describe('somarDias', () => {
  it('atravessa mês e ano', () => {
    expect(somarDias('2026-09-30', 1)).toBe('2026-10-01')
    expect(somarDias('2027-01-01', -1)).toBe('2026-12-31')
  })
})

describe('textoContas', () => {
  it('lista em ordem com hoje/amanhã e total', () => {
    const t = textoContas(
      [
        { nome: 'Internet', vencimento: '2026-09-28', valor: 99.9 },
        { nome: 'Luz', vencimento: '2026-09-25', valor: 120 },
        { nome: 'Água', vencimento: '2026-09-24', valor: 80 },
      ],
      '2026-09-24',
    )
    const linhas = t.split('\n')
    expect(linhas[2]).toBe('• Água — R$ 80,00 (hoje)')
    expect(linhas[3]).toBe('• Luz — R$ 120,00 (amanhã)')
    expect(linhas[4]).toBe('• Internet — R$ 99,90 (28/09)')
    expect(t).toContain('*Total:* R$ 299,90')
  })

  it('marca o valor estimado de conta variável', () => {
    const t = textoContas([{ nome: 'Luz', vencimento: '2026-09-25', valor: 120, estimado: true }], '2026-09-24')
    expect(t.split('\n')[2]).toBe('• Luz — R$ 120,00 estimado (amanhã)')
  })

  it('sem contas', () => {
    expect(textoContas([], '2026-09-24')).toContain('Nenhuma conta')
  })
})

describe('textoCarteira', () => {
  it('mostra patrimônio e variação desde ontem', () => {
    const t = textoCarteira(
      {
        patrimonio: 10500,
        variacao: { inicio: '2026-09-23', fim: '2026-09-24', patrimonio: 10500, ganho: 150.5, pct: 1.455 },
        semCotacao: 0,
      },
      '2026-09-24',
    )
    expect(t).toContain('*Patrimônio:* R$ 10.500,00')
    expect(t).toContain('*Variação desde ontem:* +R$ 150,50 (+1,46%)')
  })

  it('usa a data quando o snapshot anterior não é de ontem, e sinal de queda', () => {
    const t = textoCarteira(
      {
        patrimonio: 900,
        variacao: { inicio: '2026-09-19', fim: '2026-09-22', patrimonio: 900, ganho: -100, pct: -10 },
        semCotacao: 1,
      },
      '2026-09-22',
    )
    expect(t).toContain('*Variação desde 19/09:* −R$ 100,00 (−10,00%)')
    expect(t).toContain('1 ativo sem cotação ficou de fora')
  })

  it('sem histórico mostra só o patrimônio', () => {
    const t = textoCarteira({ patrimonio: 500, variacao: null, semCotacao: 0 }, '2026-09-24')
    expect(t).not.toContain('Variação')
  })

  it('carteira vazia', () => {
    expect(textoCarteira({ patrimonio: 0, variacao: null, semCotacao: 0 }, '2026-09-24'))
      .toContain('Nenhuma posição')
  })
})

describe('textoHoje', () => {
  it('lista só o que falta marcar', () => {
    const t = textoHoje([
      { nome: 'Manhã', itens: ['Água', 'Treino', 'Leitura'], marcados: ['Treino'] },
      { nome: 'Noite', itens: ['Remédio', 'Diário'], marcados: ['Remédio', 'Diário'] },
    ])
    expect(t).toContain('*Manhã* (1/3)\n◻️ Água\n◻️ Leitura')
    expect(t).toContain('*Noite*\n✅ Tudo marcado')
  })

  it('sem poll hoje', () => {
    expect(textoHoje([])).toContain('Nenhum checklist enviado hoje')
  })
})

describe('textoAjuda', () => {
  it('avisa quando o comando não existe', () => {
    expect(textoAjuda(true).startsWith('Não conheço esse comando.')).toBe(true)
    expect(textoAjuda()).toContain('/contas')
  })
})

describe('blocos do resumo semanal', () => {
  it('carteira some sem variação', () => {
    expect(blocoCarteiraSemana(null)).toBeNull()
    expect(
      blocoCarteiraSemana({ inicio: '2026-09-17', fim: '2026-09-24', patrimonio: 2000, ganho: 40, pct: 2 }),
    ).toBe('*Carteira:* R$ 2.000,00\nNa semana: +R$ 40,00 (+2,00%)')
  })

  it('checklists agrupados com frequência individual por item', () => {
    const b = blocoChecklistsSemana([
      { checklistId: 't', nome: 'Treino', marcados: ['Academia', 'Alongamento'], itens: ['Academia', 'Alongamento'] },
      { checklistId: 't', nome: 'Treino', marcados: ['Academia'], itens: ['Academia', 'Alongamento'] },
      { checklistId: 'a', nome: 'Água', marcados: ['Beber água'], itens: ['Beber água'] },
    ])
    expect(b).toBe('*Checklists:*\n*Água:*\n• Beber água: 1/1 dia\n*Treino:*\n• Academia: 2/2 dias\n• Alongamento: 1/2 dias')
  })

  it('item com meta por semana mostra a meta, e o denominador é só dos dias em que foi enviado', () => {
    const b = blocoChecklistsSemana([
      { checklistId: 't', nome: 'Treino', marcados: ['Academia', 'Ler'], itens: ['Academia', 'Ler'], metas: new Map([['Academia', 2]]) },
      { checklistId: 't', nome: 'Treino', marcados: ['Academia'], itens: ['Academia'], metas: new Map([['Academia', 2]]) },
    ])
    expect(b).toBe('*Checklists:*\n*Treino:*\n• Academia: 2/2 da meta ✅\n• Ler: 1/1 dia')
  })

  it('sem polls na semana, bloco some', () => {
    expect(blocoChecklistsSemana([])).toBeNull()
  })

  it('formata total de gastos e omite semana sem lançamentos', () => {
    expect(blocoGastosSemana(87.5, 3)).toBe('*Gastos na semana:* R$ 87,50 em 3 lançamentos')
    expect(blocoGastosSemana(0, 0)).toBeNull()
  })
})
