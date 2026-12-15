// Texto do aviso depois de retomar um checklist pausado. A retomada vale mesmo
// quando o envio falha, então a mensagem precisa separar as duas coisas.
export function mensagemRetomada(
  nome: string,
  pediuEnvio: boolean,
  resultado: { sent: boolean; sendError: string | null },
): { tipo: 'success' | 'warning'; texto: string } {
  if (!pediuEnvio) {
    return { tipo: 'success', texto: `"${nome}" retomado. A próxima enquete sai no horário de sempre.` }
  }
  if (resultado.sendError) {
    return { tipo: 'warning', texto: `"${nome}" retomado, mas a enquete de hoje não foi enviada. Tente "Enviar agora".` }
  }
  if (!resultado.sent) {
    // Sem erro explícito, o envio pode ter sido pulado por não haver 2 metas
    // ativas hoje — não dá para prometer que saiu.
    return { tipo: 'warning', texto: `"${nome}" retomado, mas a enquete de hoje não foi enviada. Use "Enviar agora" para tentar.` }
  }
  return { tipo: 'success', texto: `"${nome}" retomado. A enquete de hoje está no seu WhatsApp.` }
}
