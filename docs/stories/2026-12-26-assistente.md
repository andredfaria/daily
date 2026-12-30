# Assistente no WhatsApp e foto de cupom

**Data:** 2026-12-26
**Status:** Concluída. Falta testar com a API de verdade.

## Contexto

Para anotar pelo WhatsApp era preciso lembrar dos comandos com barra. Mensagem sem barra era ignorada, e cupom tinha de ser digitado.

## Objetivo

Escrever do próprio jeito ("gastei 45 no mercado e 12 no café", "paguei a luz, 187,40") ou mandar a foto do cupom, e o Rotina fazer o que os comandos já fazem.

## Solução

- **Cartão "Assistente no WhatsApp"** em Configurações, desligado por padrão. Cada pessoa liga o seu.
- **Frase solta:** anota gastos, paga contas, marca metas, cria lembretes, guarda notas, desfaz e consulta (contas, carteira, metas, gastos por período, categoria ou nome, saldo do mês). Vários pedidos na mesma frase saem numa resposta só.
- **Foto de cupom, recibo ou comprovante:** lê o total, o lugar e a data, anota e mostra o que leu. A legenda ajuda ("metade é minha").
- **`/desfazer`** volta tudo o que a última mensagem gravou.
- Os comandos com barra continuam iguais e não passam pela API.

## Como ligar

1. Crie uma chave em <https://platform.claude.com> e defina um limite de gasto no Console.
2. No servidor, preencha `ANTHROPIC_API_KEY` e reinicie.
3. Em Configurações, ligue "Ler minhas mensagens e fotos".

Sem a chave, o cartão não aparece (o admin vê um aviso) e tudo funciona como antes.

| Variável | Padrão | Para quê |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | vazio | Liga o recurso no servidor |
| `ASSISTENTE_LIMITE_DIA` | 30 | Mensagens lidas por pessoa, por dia |
| `ASSISTENTE_MODELO` | `claude-opus-5-6` | `claude-sonnet-5-6` custa metade; `claude-haiku-5-5`, uma fração |

Custo estimado, não medido: cerca de US$ 0,015 por mensagem no modelo padrão, e US$ 0,01 a mais por foto. As chamadas do mês aparecem em Admin › Saúde.

## Decisões

- **A API só traduz.** Ela devolve uma lista de ações com formato fixo. Quem confere, grava e escreve a resposta é o código dos comandos; nenhum texto do modelo chega à pessoa.
- **O que sai do Rotina:** a mensagem ou a foto, e os nomes de categorias, contas e metas do dia. Valor anotado, saldo e chave PIX não saem. A Anthropic guarda o conteúdo por até 30 dias, ou mais por exigência legal ou suspeita de abuso.
- **O que fica no Rotina:** a foto não é gravada, e o texto não vai para o log.
- "ok", "valeu" e 👍 ficam sem resposta e sem custo. Áudio, figurinha e documento continuam ignorados.
- Sem valor na frase ou total ilegível no cupom, o Rotina pergunta em vez de estimar.
- Data futura ou de mais de um ano vira hoje.
- Não há conversa: cada mensagem é lida sozinha. A exceção é "paguei" em resposta a um lembrete, que sabe qual é a conta.
- Chamada que falha também conta no limite do dia.
- Pedido recusado por engano pela API é refeito por ela em outro modelo (`fallbacks`).

## Checklist

- [x] Migration `052_assistente`
- [x] 44 testes de unidade e 13 de integração, com uma API do Claude falsa
- [x] Cartão conferido no celular e no computador
- [ ] Testar com a API de verdade, com frases e cupons reais

## Arquivos

- `backend/src/services/{assistente,assistenteWhatsapp,claude,acoesWhatsapp}.ts`
- `backend/src/services/{whatsappCommandHandler,whatsappCommands,desfazer}.ts`
- `backend/src/__integracao__/assistente.test.ts`
- `src/components/conta/AssistenteCard.tsx`
