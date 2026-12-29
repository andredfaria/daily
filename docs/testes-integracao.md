# Testes de integração

Rodam as migrations e as rotas de verdade contra um MySQL, com um WAHA falso no
lugar do WhatsApp e uma API do Claude falsa. Ficam em `backend/src/__integracao__/`
e não entram no `npm test`.

## Como rodar

Suba um MySQL descartável:

```bash
docker run -d --name rotina-teste-mysql --tmpfs /var/lib/mysql -e MYSQL_ROOT_PASSWORD=teste -p 127.0.0.1:33306:3306 mysql:8.0
```

Rode os testes:

```bash
cd backend && TEST_DB_HOST=127.0.0.1 TEST_DB_PORT=33306 TEST_DB_PASSWORD=teste npm run test:integracao
```

Remova o banco quando terminar:

```bash
docker rm -f rotina-teste-mysql
```

## O que esperar

- Só as variáveis `TEST_DB_*` são lidas. As `DB_*` do `.env` são ignoradas de
  propósito: elas podem apontar para produção.
- Rodam em UTC, como o container (`jest.integracao.config.js`). Para outro fuso,
  defina `TZ`.
- Cada arquivo de teste cria um banco `rotina_teste_<aleatório>` e o apaga no fim.
- `ambiente.ts` oferece `criarUsuario()` (já com sessão), `mandarMensagem()`
  (entrega um texto pelo webhook e devolve a resposta) e `waha.enviadas` (tudo o
  que o app tentou mandar). `waha.falharCom = 422` simula falha de envio.
- O assistente começa desligado: o teste preenche `process.env.ANTHROPIC_API_KEY`
  depois de `iniciarAmbiente()`. `claude.respostas` é a fila do que a API falsa
  devolve (vazia, ela responde 500) e `claude.pedidos` guarda o que foi enviado.
  Nenhum teste chama a API de verdade.
- No GitHub Actions o job `integracao` usa um MySQL de serviço.
