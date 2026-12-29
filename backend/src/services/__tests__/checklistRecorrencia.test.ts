import {
  aindaHoje,
  itensParaEnviar,
  periodoDaHora,
  shouldSendToday,
  getDayOfWeekSaoPaulo,
  diasDaRecorrencia,
  diasEfetivosDoItem,
  itensAtivosNoDia,
  diasComEnquete,
  diasComEnvio,
  contarDiasComEnqueteNaJanela,
  contarDiasComEnvioNaJanela,
  modoDeEnvio,
  normalizarDias,
} from '../checklistRecurrence'

// Datas em UTC para o teste não depender do relógio da máquina.
const emUtc = (iso: string) => new Date(iso)

describe('getDayOfWeekSaoPaulo', () => {
  it('usa o dia da semana de São Paulo, não o do processo em UTC', () => {
    // Sexta 21h BRT já é sábado em UTC — era aqui que a recorrência errava.
    expect(getDayOfWeekSaoPaulo(emUtc('2026-09-05T00:00:00Z'))).toBe(5)
    expect(new Date('2026-09-05T00:00:00Z').getUTCDay()).toBe(6)
  })

  it('acerta um horário no meio do dia', () => {
    expect(getDayOfWeekSaoPaulo(emUtc('2026-09-02T15:00:00Z'))).toBe(3)
  })
})

describe('shouldSendToday', () => {
  it('daily envia todo dia', () => {
    for (let dia = 0; dia <= 6; dia++) {
      expect(shouldSendToday('daily', null, dia)).toBe(true)
    }
  })

  it('weekdays envia de segunda a sexta', () => {
    expect(shouldSendToday('weekdays', null, 0)).toBe(false)
    expect(shouldSendToday('weekdays', null, 1)).toBe(true)
    expect(shouldSendToday('weekdays', null, 5)).toBe(true)
    expect(shouldSendToday('weekdays', null, 6)).toBe(false)
  })

  it('custom envia só nos dias escolhidos', () => {
    expect(shouldSendToday('custom', [1, 3, 5], 3)).toBe(true)
    expect(shouldSendToday('custom', [1, 3, 5], 2)).toBe(false)
  })

  it('custom sem dias definidos cai no padrão de enviar', () => {
    expect(shouldSendToday('custom', null, 2)).toBe(true)
  })
})

describe('normalizarDias', () => {
  it('aceita JSON em string, remove repetidos e ordena', () => {
    expect(normalizarDias('[5,1,3,3]')).toEqual([1, 3, 5])
    expect(normalizarDias([6, 0, 6])).toEqual([0, 6])
  })

  it('descarta valores fora da semana e entradas inválidas', () => {
    expect(normalizarDias('[1, 9, -1, 2]')).toEqual([1, 2])
    expect(normalizarDias(null)).toBeNull()
    expect(normalizarDias('não é json')).toBeNull()
  })
})

describe('diasDaRecorrencia', () => {
  it('daily é a semana inteira', () => {
    expect(diasDaRecorrencia('daily', null)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('weekdays é segunda a sexta', () => {
    expect(diasDaRecorrencia('weekdays', null)).toEqual([1, 2, 3, 4, 5])
  })

  it('custom sem dias válidos cai na semana inteira, como o comportamento antigo', () => {
    expect(diasDaRecorrencia('custom', null)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(diasDaRecorrencia('custom', [])).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})

describe('diasEfetivosDoItem', () => {
  const checklistPadrao = { recurrence_type: 'daily', recurrence_days: null }
  const checklistUteis = { recurrence_type: 'weekdays', recurrence_days: null }

  it('inherit segue os dias do checklist', () => {
    expect(diasEfetivosDoItem({ recurrence_type: 'inherit' }, checklistPadrao)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(diasEfetivosDoItem({ recurrence_type: 'inherit' }, checklistUteis)).toEqual([1, 2, 3, 4, 5])
    expect(diasEfetivosDoItem({}, checklistUteis)).toEqual([1, 2, 3, 4, 5])
  })

  it('meta com dias próprios pode estender além dos dias padrão do checklist', () => {
    expect(diasEfetivosDoItem({ recurrence_type: 'daily' }, checklistUteis)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(diasEfetivosDoItem({ recurrence_type: 'custom', recurrence_days: [0, 6] }, checklistUteis)).toEqual([0, 6])
  })
})

describe('itensAtivosNoDia', () => {
  const checklist = { recurrence_type: 'weekdays', recurrence_days: null }
  const itens = [
    { text: 'Academia', recurrence_type: 'custom', recurrence_days: [1, 3, 5] },
    { text: 'Ler', recurrence_type: 'inherit', recurrence_days: null },
    { text: 'Alongar', recurrence_type: 'daily', recurrence_days: null },
  ]

  it('na segunda entram as três metas', () => {
    expect(itensAtivosNoDia(itens, checklist, 1).map((i) => i.text)).toEqual(['Academia', 'Ler', 'Alongar'])
  })

  it('no sábado entram só as metas com dias próprios que valem no fim de semana', () => {
    expect(itensAtivosNoDia(itens, checklist, 6).map((i) => i.text)).toEqual(['Alongar'])
  })
})

describe('modoDeEnvio', () => {
  it('sem meta ativa não envia nada', () => {
    expect(modoDeEnvio(0)).toBe('nenhum')
  })

  it('com 1 meta manda mensagem de texto (enquete exige 2 opções)', () => {
    expect(modoDeEnvio(1)).toBe('texto')
  })

  it('com 2 ou mais manda enquete', () => {
    expect(modoDeEnvio(2)).toBe('enquete')
    expect(modoDeEnvio(12)).toBe('enquete')
  })
})

describe('diasComEnquete', () => {
  it('só marca o dia que tem pelo menos duas metas ativas', () => {
    const checklist = { recurrence_type: 'daily', recurrence_days: null }
    const itens = [
      { recurrence_type: 'custom', recurrence_days: [1, 3, 5] },
      { recurrence_type: 'daily', recurrence_days: null },
    ]
    // Nos dias sem a meta personalizada só a diária está ativa (1 meta).
    expect(diasComEnquete(itens, checklist)).toEqual([1, 3, 5])
  })

  it('um dia com uma meta só não gera enquete', () => {
    const checklist = { recurrence_type: 'daily', recurrence_days: null }
    const itens = [{ recurrence_type: 'custom', recurrence_days: [1] }]
    expect(diasComEnquete(itens, checklist)).toEqual([])
  })
})

describe('diasComEnvio', () => {
  const checklist = { recurrence_type: 'daily', recurrence_days: null }

  it('inclui o dia com uma meta só, que vai por mensagem', () => {
    const itens = [{ recurrence_type: 'custom', recurrence_days: [1] }]
    expect(diasComEnvio(itens, checklist)).toEqual([1])
  })

  it('sem metas não há dia de envio', () => {
    expect(diasComEnvio([], checklist)).toEqual([])
  })
})

describe('contarDiasComEnqueteNaJanela', () => {
  // 2026-12-15 é uma terça-feira.
  const terça = '2026-12-15'
  const checklist = { recurrence_type: 'daily', recurrence_days: null }

  it('conta os dias ativos dos últimos 7 dias', () => {
    const itens = [{ recurrence_type: 'daily', recurrence_days: null }]
    // Uma meta só: nenhum dia com 2.
    expect(contarDiasComEnqueteNaJanela(itens, checklist, terça, 7)).toBe(0)

    const duas = [
      { recurrence_type: 'daily', recurrence_days: null },
      { recurrence_type: 'weekdays', recurrence_days: null },
    ]
    // Daily + úteis: só os cinco dias úteis da janela têm duas metas ativas.
    expect(contarDiasComEnqueteNaJanela(duas, checklist, terça, 7)).toBe(5)
  })

  it('respeita a data de criação como início da janela', () => {
    const duas = [
      { recurrence_type: 'daily', recurrence_days: null },
      { recurrence_type: 'daily', recurrence_days: null },
    ]
    expect(contarDiasComEnqueteNaJanela(duas, checklist, terça, 7, '2026-12-13')).toBe(3)
  })
})

describe('contarDiasComEnvioNaJanela', () => {
  // 2026-12-15 é uma terça-feira.
  const terça = '2026-12-15'
  const checklist = { recurrence_type: 'daily', recurrence_days: null }

  it('conta também os dias com uma meta só (mensagem)', () => {
    const itens = [{ recurrence_type: 'daily', recurrence_days: null }]
    expect(contarDiasComEnvioNaJanela(itens, checklist, terça, 7)).toBe(7)
  })

  it('respeita a data de criação como início da janela', () => {
    const itens = [{ recurrence_type: 'daily', recurrence_days: null }]
    expect(contarDiasComEnvioNaJanela(itens, checklist, terça, 7, '2026-12-13')).toBe(3)
  })

  it('sem metas ativas não conta nenhum dia', () => {
    expect(contarDiasComEnvioNaJanela([], checklist, terça, 7)).toBe(0)
  })
})

describe('horário próprio por meta', () => {
  const metas = [
    { text: 'Academia', send_hour: null },
    { text: 'Água', send_hour: null },
    { text: 'Ler', send_hour: 20 },
    { text: 'Alongar', send_hour: 22 },
  ]
  const textos = (itens: Array<{ text: string }>) => itens.map((i) => i.text)

  it('no agendador, só as do horário e que ainda não saíram', () => {
    expect(textos(itensParaEnviar(metas, [], 8, 8, 8))).toEqual(['Academia', 'Água'])
    expect(textos(itensParaEnviar(metas, ['Academia', 'Água'], 8, 20, 20))).toEqual(['Ler'])
    expect(textos(itensParaEnviar(metas, ['Ler'], 8, 20, 20))).toEqual([])
  })

  it('a pedido, vão as atrasadas; sem atraso, as do próximo horário', () => {
    expect(textos(itensParaEnviar(metas, ['Academia'], 8, 21))).toEqual(['Água', 'Ler'])
    expect(textos(itensParaEnviar(metas, [], 8, 6))).toEqual(['Academia', 'Água'])
    expect(textos(itensParaEnviar(metas, ['Academia', 'Água'], 8, 10))).toEqual(['Ler'])
    expect(itensParaEnviar(metas, textos(metas), 8, 10)).toEqual([])
  })

  it('aindaHoje agrupa por hora o que falta sair e respeita os dias da meta', () => {
    const comDias = [
      ...metas.map((m) => ({ ...m, recurrence_type: 'inherit' })),
      { text: 'Feira', send_hour: 7, recurrence_type: 'custom', recurrence_days: [6] },
    ]
    const checklist = { send_time: 8, recurrence_type: 'daily' }
    expect(aindaHoje(comDias, checklist, ['Academia', 'Água'], 3)).toEqual([{ hora: 20, itens: ['Ler'] }, { hora: 22, itens: ['Alongar'] }])
    expect(aindaHoje(comDias, checklist, [], 6)[0]).toEqual({ hora: 7, itens: ['Feira'] })
  })

  it('dá nome ao período', () => {
    expect([5, 11, 12, 17, 18, 23, 0, 4].map(periodoDaHora)).toEqual(['manhã', 'manhã', 'tarde', 'tarde', 'noite', 'noite', 'noite', 'noite'])
  })
})
