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
    resposta: '💸 Anotado: mercado — R$ 45,00\n\nAlimentação no mês: R$ 345,00 de R$ 600,00 (57%)\nGastos do mês: R$ 1.240,00 de R$ 2.000,00\nRestam R$ 760,00 (R$ 63,33 por dia até o fim do mês)\n\nErrou? Mande /desfazer',
  },
  {
    comando: '/resumo',
    descricao: 'Gastos de hoje e do mês, e quanto ainda dá para gastar',
    exemplo: '/resumo',
    resposta: '💰 Resumo dos gastos\n\nHoje: R$ 45,00\nFim de semana (17/12 a 20/12): R$ 120,00 de R$ 300,00\n\nGastos do mês: R$ 1.240,00 de R$ 2.000,00\nRestam R$ 760,00 (R$ 63,33 por dia até o fim do mês)',
  },
  {
    comando: '/paguei',
    descricao: 'Marca uma conta do mês como paga (na variável, com o valor)',
    exemplo: '/paguei luz 187,40',
    resposta: '✅ Luz paga (R$ 187,40, venc. 10/10).',
  },
  {
    comando: '/lembrar',
    descricao: 'Avisa você na hora marcada, uma vez ou repetindo. Também funciona sem a barra: “me lembra de…”',
    exemplo: '/lembrar amanhã 15h dentista',
    resposta: '⏰ Vou lembrar você: Dentista\n📅 amanhã às 15:00\n\nErrou? Mande /desfazer',
  },
  {
    comando: '/lembretes',
    descricao: 'Seus lembretes; para cancelar, /cancelar e o número',
    exemplo: '/lembretes',
    resposta: '⏰ Seus lembretes\n\n1. Dentista — amanhã às 15:00\n2. Trocar o filtro — todo dia 10 às 09:00\n\nPara cancelar, mande o número ou o nome: /cancelar 1',
  },
  {
    comando: '/registrar',
    descricao: 'Anota uma medida: água, peso, sono e as que você criar',
    exemplo: '/registrar água 500',
    resposta: '📏 Água: 1.500 de 2.000 ml hoje',
  },
  {
    comando: '/nota',
    descricao: 'Guarda uma nota no diário (aparece também em Checklists › Notas)',
    exemplo: '/nota consulta foi boa, voltar em 6 meses',
    resposta: '📝 Guardei no diário de hoje.\n\nErrou? Mande /desfazer',
  },
  {
    comando: '/notas',
    descricao: 'Suas últimas 5 notas',
    exemplo: '/notas',
    resposta: '📓 Últimas notas\n\n24/12 18:40\nconsulta foi boa, voltar em 6 meses',
  },
  {
    comando: '/desfazer',
    descricao: 'Desfaz o último registro feito pelo WhatsApp (até 24 horas)',
    exemplo: '/desfazer',
    resposta: '↩️ Apaguei: mercado — R$ 45,00',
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
