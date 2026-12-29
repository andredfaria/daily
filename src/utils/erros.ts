/** Frase do servidor quando ele mandou uma, senão a da tela. */
export const erroDaApi = (err: unknown, padrao: string): string =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? padrao
