# Acessibilidade contra o design system

**Data:** 2026-12-28
**Status:** Concluída

## Contexto

O roadmap pedia uma auditoria de contraste e foco contra `design-system/rotina/MASTER.md`. Não havia medida nenhuma registrada.

## Objetivo

Todas as telas utilizáveis por teclado, por leitor de tela e no celular, com as regras escritas no design system.

## Solução

Medição automática (axe, contraste, foco, tamanho de toque e ícones lidos em voz alta) em cada rota, no celular e no computador, com conta cheia, conta vazia, formulários com erro, janelas abertas, itens inativos e API fora do ar.

| O que | Antes (31 telas no celular) | Depois (122 telas e estados) |
| --- | --- | --- |
| Tela sem título principal | 26 | 0 |
| Texto com contraste baixo | 16, o pior 1,7:1 | 0 |
| Alvo de toque menor que 44px | 17 | 0 |
| Ícone lido em inglês pelo leitor de tela | 153 | 0 |
| Falhas do axe | login sem `main`, item de lista solto | 0 |

- O título do `Header` é o `h1` da página e também o título da aba do navegador. Título de card é `h2`.
- Foco visível em tudo, com o mesmo anel, e movimento reduzido para quem pede isso no sistema.
- Cards de Notificações dizem se estão abertos, e o estado do envio é lido também no celular, onde só o ícone aparece.
- Guia `/como-usar` reescrito: cobria só parte do app e tinha afirmações que deixaram de valer.

### Defeito encontrado no caminho

Um "0" solto aparecia no card da conta inativa e ao editar uma conta com forma de pagamento secundária. O MySQL devolve booleano como `0`/`1`, e `{campo && …}` escreve o `0`. Uma varredura em todo o frontend achou só esses dois casos.

## Decisões

- As cores das categorias ficam abaixo de 3:1 sobre o card. Foram mantidas: o design system proíbe trocá-las, e elas sempre vêm com nome e valor em texto.
- Escolha de dias da semana em 4 colunas no celular, para cada botão ter 44px.
- Item inativo fica com opacidade de 85%, o mínimo em que os selos continuam legíveis.

## Não verificado

- Leitor de tela de verdade (VoiceOver, TalkBack, NVDA). As regras foram conferidas pela árvore de acessibilidade do navegador.

## Checklist

- [x] Medir antes e depois
- [x] Corrigir títulos, foco, toque, contraste e ícones
- [x] Escrever as regras em `MASTER.md`, seção Acessibilidade
- [x] Reescrever o guia e o `FUNCIONALIDADES.md`

## Arquivos

- `src/index.css`, `src/components/Layout/Header.tsx`, `src/components/ui/*`
- Todas as páginas em `src/pages` e os cards em `src/components`
- `src/utils/format.ts` (`formatPctComSinal`)
- `design-system/rotina/MASTER.md`, `FUNCIONALIDADES.md`, `docs/MELHORIAS-E-ROADMAP.md`
