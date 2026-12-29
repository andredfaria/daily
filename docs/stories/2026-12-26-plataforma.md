# Sessão em cookie, app instalável, backup, troca de número e exclusão de conta

**Data:** 2026-12-26
**Status:** Concluída

## Contexto

O roadmap e o `TODO.md` pediam: PWA, exportação e backup de todos os dados, exclusão de conta pelo app, token fora do `localStorage` (S5) e troca de número no primeiro acesso.

## Objetivo

A pessoa instala o app, leva os próprios dados embora, troca de número e apaga a conta sem pedir ajuda. O token de acesso deixa de ficar ao alcance de scripts.

## Solução

- **Sessão em cookie** `rotina_sessao` (`HttpOnly`, `SameSite=Strict`, `Path=/api`). O login não devolve mais o token. Escrita autenticada pelo cookie exige o cabeçalho `X-Rotina`, que outro site não consegue mandar.
- **App instalável**: manifest, ícones e service worker (`src/sw.js`). O Rotina abre com a rede ruim e avisa quando está sem internet.
- **Seus dados** (Configurações): backup completo em JSON e planilhas em CSV por assunto.
- **Apagar minha conta**, com a palavra APAGAR digitada. Sai tudo na hora.
- **Trocar número**: código enviado ao número novo. O antigo recebe um aviso.
- **Boas-vindas** em `/bem-vindo`: confere o número, manda mensagem de teste e cadastra a primeira conta. Dá para pular.

## Decisões

- Sem rede, só a tela abre. Nada de `/api` fica em cache: são dados financeiros.
- Quem está logado continua logado: na primeira abertura, `POST /api/auth/cookie` troca o token antigo pelo cookie. A rota pode sair 90 dias depois do deploy. No app instalado do iPhone é preciso entrar uma vez, porque ele não divide a sessão com o Safari.
- O JWT antigo e a rota `upgrade-session` saíram: o último venceu em novembro.
- "Sair" só conclui quando o servidor responde. Antes, o pedido falhava em silêncio e a sessão continuava valendo.
- O número da conta só muda com código: antes o `PATCH /api/users/me` aceitava qualquer número, sem conferir.
- O backup leva as chaves PIX legíveis, e a tela avisa. Não há restauração a partir do arquivo.
- Administrador não apaga a própria conta pelo app.
- Quem já tinha contas, gastos, checklists ou ativos não vê as boas-vindas.
- O interruptor "Resumo semanal" repetido em Notificações saiu: nada no servidor o lia. O que vale é o do card Resumo e orçamento.

## Checklist

- [x] Migration `043_plataforma`
- [x] Cookie, CSRF, troca de número, exclusão e backup nos testes de integração
- [x] Teste que falha se uma tabela nova ficar fora do backup
- [x] Build de produção conferido no Chrome: cache, abertura sem rede, volta da conexão, downloads e saída
- [x] `nginx -t` com a configuração nova
- [ ] Instalação num iPhone e num Android de verdade

## Arquivos

- `backend/src/services/{cookieSessao,otp,trocaDeNumero,apagarConta,exportacao,csv}.ts`, `routes/{auth,users}.ts`, `middleware/auth.ts`
- `src/sw.js`, `vite.config.ts`, `public/manifest.webmanifest`, `nginx.conf`
- `src/components/conta/`, `src/pages/{Onboarding,Configuracoes}.tsx`, `src/context/AuthContext.tsx`
