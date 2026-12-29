/**
 * Comandos do WhatsApp mostrados no app (Configurações e Como usar).
 * Espelha a ajuda de backend/src/services/whatsappCommands.ts — ao criar ou
 * mudar um comando lá, atualizar aqui.
 */
export interface ComandoWhatsapp {
  comando: string
  descricao: string
  /** Exemplo do que a pessoa digita. */
  exemplo: string
  /** Resposta típica, para a pessoa saber o que esperar. */
  resposta: string
}

/** Frases que o assistente entende, sem comando. */
export const EXEMPLOS_ASSISTENTE = [
  'gastei 45 no mercado e 12 no café',
  'paguei a luz, 187,40',
  'quanto gastei com restaurante este mês?',
]

export const COMANDOS_WHATSAPP: ComandoWhatsapp[] = [
  {
    comando: '/contas',
    descricao: 'O que vence nos próximos 7 dias',
    exemplo: '/contas',
    resposta: '📋 Contas dos próximos 7 dias\n\n• Luz — R$ 120,00 (amanhã)\n• Internet — R$ 99,90 (08/10)\n\nTotal: R$ 219,90',
  },
  {
    comando: '/hoje',
    descricao: 'Itens do checklist ainda não marcados',
    exemplo: '/hoje',
    resposta: '📝 Checklist de hoje\n\nManhã (1/3)\n◻️ Academia\n◻️ Ler',
  },
  {
    comando: '/marcar',
    descricao: 'Marca um item do checklist de hoje',
    exemplo: '/marcar academia',
    resposta: '✅ Academia marcado em Manhã (2/3)',
  },
  {
    comando: '/gasto',
    descricao: 'Anota um gasto do dia (aparece em Gastos)',
    exemplo: '/gasto 45 mercado',
    resposta: '💸 Anotado: mercado — R$ 45,00\n\nAlimentação no mês: R$ 345,00 de R$ 600,00 (57%)\nGastos do mês: R$ 812,40\n\nErrou? Mande /desfazer',
  },
  {
    comando: '/lembrar',
    descricao: 'Manda um lembrete na hora marcada. Também funciona sem a barra: “me lembra de…”',
    exemplo: '/lembrar ligar pro dentista amanhã às 9h',
    resposta: '⏰ Vou lembrar amanhã às 09:00:\nLigar pro dentista\n\nErrou? Mande /desfazer',
  },
  {
    comando: '/lembretes',
    descricao: 'O que está marcado para lembrar',
    exemplo: '/lembretes',
    resposta: '⏰ Seus lembretes\n\n• Ligar pro dentista — amanhã às 09:00\n• Tomar vitamina — todo dia às 08:00',
  },
  {
    comando: '/nota',
    descricao: 'Guarda uma nota no diário de hoje',
    exemplo: '/nota dormi bem, corri 5 km',
    resposta: '📝 Guardei no diário de hoje.\n\nErrou? Mande /desfazer',
  },
  {
    comando: '/desfazer',
    descricao: 'Desfaz o último comando que gravou algo (até 24 h depois)',
    exemplo: '/desfazer',
    resposta: '↩️ Apaguei o gasto mercado de R$ 45,00.',
  },
  {
    comando: '/paguei',
    descricao: 'Marca uma conta do mês como paga (na variável, com o valor)',
    exemplo: '/paguei luz 187,40',
    resposta: '✅ Luz paga (R$ 187,40, venc. 10/10).',
  },
  {
    comando: '/carteira',
    descricao: 'Patrimônio e variação do dia',
    exemplo: '/carteira',
    resposta: '💼 Carteira\n\nPatrimônio: R$ 25.430,00\nVariação desde ontem: +R$ 180,20 (+0,71%)',
  },
  {
    comando: '/ajuda',
    descricao: 'Lista de comandos',
    exemplo: '/ajuda',
    resposta: '🤖 Comandos do Rotina\n\n/contas — o que vence nos próximos 7 dias\n…',
  },
]
