import React, { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { COMANDOS_WHATSAPP, EXEMPLOS_ASSISTENTE } from '../utils/comandosWhatsapp'

interface Secao {
  id: string
  titulo: string
  icone: string
}

const SECOES: Secao[] = [
  { id: 'whatsapp', titulo: 'Comandos no WhatsApp', icone: 'chat' },
  { id: 'assistente', titulo: 'Assistente', icone: 'forum' },
  { id: 'contas', titulo: 'Contas', icone: 'receipt_long' },
  { id: 'gastos', titulo: 'Gastos', icone: 'payments' },
  { id: 'planejamento', titulo: 'Planejamento', icone: 'savings' },
  { id: 'checklists', titulo: 'Checklists', icone: 'checklist' },
  { id: 'lembretes', titulo: 'Lembretes, diário e medidas', icone: 'alarm' },
  { id: 'ativos', titulo: 'Ativos', icone: 'trending_up' },
  { id: 'resumos', titulo: 'Resumos', icone: 'summarize' },
  { id: 'conta', titulo: 'Sua conta', icone: 'person' },
  { id: 'duvidas', titulo: 'Dúvidas', icone: 'help' },
]

const Titulo: React.FC<{ secao: Secao }> = ({ secao }) => (
  <div className="flex items-center gap-2 mb-3">
    <span aria-hidden="true" className="material-symbols-outlined text-primary">{secao.icone}</span>
    <h2 className="text-base font-semibold text-on-surface">{secao.titulo}</h2>
  </div>
)

const secao = (id: string): Secao => SECOES.find((s) => s.id === id)!

/** Passos numerados de uma seção. */
const Passos: React.FC<{ itens: React.ReactNode[] }> = ({ itens }) => (
  <ol className="space-y-2.5">
    {itens.map((item, i) => (
      <li key={i} className="flex gap-3 text-sm text-on-surface-variant leading-relaxed">
        <span className="shrink-0 w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-semibold flex items-center justify-center">
          {i + 1}
        </span>
        <span className="pt-0.5">{item}</span>
      </li>
    ))}
  </ol>
)

const Cmd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="px-1.5 py-0.5 rounded bg-surface-container text-primary font-mono text-xs">{children}</code>
)

/** Nome de botão, aba ou cartão, como aparece na tela. */
const Nome: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <strong className="text-on-surface">{children}</strong>
)

const Ir: React.FC<{ para: string; children: React.ReactNode }> = ({ para, children }) => (
  <Link to={para} className="text-primary font-medium">{children}</Link>
)

const Duvida: React.FC<{ pergunta: string; children: React.ReactNode }> = ({ pergunta, children }) => (
  <details className="group border-b border-outline-variant/30 last:border-0">
    <summary className="flex items-center justify-between gap-3 min-h-[48px] cursor-pointer list-none text-sm font-medium text-on-surface">
      {pergunta}
      <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant transition-transform group-open:rotate-180">expand_more</span>
    </summary>
    <div className="pb-4 text-sm text-on-surface-variant leading-relaxed space-y-2">{children}</div>
  </details>
)

const ComoUsar: React.FC = () => {
  const { hash } = useLocation()

  // Link de outra página com âncora (/como-usar#whatsapp): o React Router não
  // rola até a seção sozinho.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])

  return (
    <div className="space-y-6 animate-fadeIn max-w-3xl">
      {/* Índice */}
      <nav aria-label="Seções" className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap">
        {SECOES.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="shrink-0 flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-surface-container text-xs font-semibold text-on-surface-variant hover:text-primary transition-colors"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-base">{s.icone}</span>
            {s.titulo}
          </a>
        ))}
      </nav>

      {/* WhatsApp */}
      <section id="whatsapp" className="section-card scroll-mt-20">
        <Titulo secao={secao('whatsapp')} />
        <p className="text-sm text-on-surface-variant leading-relaxed mb-4">
          Dá para consultar e anotar coisas sem abrir o app, mandando uma mensagem para o número do Rotina.
        </p>
        <Passos
          itens={[
            <>Abra a conversa com o <Nome>número do Rotina</Nome>, o mesmo que manda o código de login e os lembretes.</>,
            <>Escreva o comando começando com barra, por exemplo <Cmd>/gasto 45 mercado</Cmd>, e envie.</>,
            <>A resposta chega na mesma conversa em poucos segundos.</>,
          ]}
        />
        <p className="text-xs text-on-surface-variant mt-4 leading-relaxed">
          A mensagem precisa sair do número cadastrado na sua conta e ser numa conversa direta (em grupo não funciona).
          Sem a barra, ele só responde a pedido de lembrete (“me lembra de…”) ou a quem ligou o{' '}
          <a href="#assistente" className="text-primary font-medium">assistente</a>.
        </p>

        <ul className="mt-5 space-y-3">
          {COMANDOS_WHATSAPP.map((c) => (
            <li key={c.comando} className="rounded-xl border border-outline-variant/40 p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <code className="font-mono text-sm font-semibold text-primary">{c.exemplo}</code>
                <span className="text-xs text-on-surface-variant">{c.descricao}</span>
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-xs leading-relaxed text-on-surface bg-surface-container rounded-lg rounded-tl-none px-3 py-2.5">
                {c.resposta}
              </pre>
            </li>
          ))}
        </ul>

        <div className="mt-4 text-xs text-on-surface-variant leading-relaxed space-y-1.5">
          <p>
            <strong className="text-on-surface">/gasto:</strong> o valor pode vir antes ou depois — <Cmd>/gasto pão 12,50</Cmd> também vale.
            Aceita <Cmd>45,90</Cmd>, <Cmd>1.234,56</Cmd> e <Cmd>R$45</Cmd>. A categoria sai do nome (mercado → Alimentação, uber → Transporte);
          para escolher, use <Cmd>#</Cmd> com o nome de qualquer categoria, inclusive as que você criou: <Cmd>/gasto 50 ração #pet</Cmd>.
          </p>
          <p>
            <strong className="text-on-surface">/marcar:</strong> não precisa de acento nem do nome inteiro — <Cmd>/marcar medit</Cmd> acha “Meditação”.
            Se o trecho servir para mais de um item, o Rotina pergunta qual.
          </p>
        </div>
      </section>

      {/* Assistente */}
      <section id="assistente" className="section-card scroll-mt-20">
        <Titulo secao={secao('assistente')} />
        <p className="text-sm text-on-surface-variant leading-relaxed mb-4">
          Com o assistente ligado, você escreve do seu jeito, sem decorar comando:
        </p>
        <ul className="mb-5 space-y-2">
          {EXEMPLOS_ASSISTENTE.map((e) => (
            <li key={e} className="w-fit max-w-full rounded-xl rounded-tr-sm bg-surface-container px-3 py-2 text-sm text-on-surface">{e}</li>
          ))}
        </ul>
        <Passos
          itens={[
            <>Ligue em <Ir para="/configuracoes">Configurações</Ir>, no cartão <Nome>Assistente no WhatsApp</Nome>. Se o cartão não aparece, o recurso está desativado neste servidor.</>,
            <>Mande a <Nome>foto do cupom</Nome> ou do comprovante: vira um gasto com o nome da loja e o total. Se não der para ler o total com certeza, nada é anotado.</>,
            <>Uma mensagem pode ter vários pedidos. Se algo sair errado, <Cmd>/desfazer</Cmd> volta tudo o que ela anotou.</>,
          ]}
        />
        <p className="text-xs text-on-surface-variant mt-4 leading-relaxed">
          O que você manda é lido pela API do Claude, da Anthropic. O cartão em Configurações diz o que é enviado e por quanto tempo fica guardado.
        </p>
      </section>

      {/* Contas */}
      <section id="contas" className="section-card scroll-mt-20">
        <Titulo secao={secao('contas')} />
        <Passos
          itens={[
            <>Em <Ir para="/contas/lista">Contas</Ir>, toque em <Nome>Nova Conta</Nome> e informe valor, recorrência (mensal, semanal, avulsa…) e, se quiser, a chave PIX ou o boleto. Conta parcelada se encerra sozinha depois da última parcela.</>,
            <>Marque a conta como <Nome>Fixa</Nome> quando o valor é sempre o mesmo (aluguel, internet) ou <Nome>Variável</Nome> quando muda todo mês (luz, água). Na variável, o valor cadastrado é uma estimativa: quando a fatura chegar, informe o valor real no card da conta.</>,
            <>Alguns dias antes e no dia do vencimento, chega um lembrete no WhatsApp com os dados de pagamento. A antecedência é de cada conta; o horário fica em <Ir para="/configuracoes">Configurações</Ir>.</>,
            <>Pagou? <Nome>Reaja ao lembrete com 👍</Nome>, marque no card da conta ou mande <Cmd>/paguei luz 187,40</Cmd>. Na variável sem o valor do mês, o Rotina pede o valor. Se ela vier bem acima da média dos últimos pagamentos, o Rotina avisa.</>,
            <>Em <Ir para="/contas/historico">Histórico</Ir> ficam as contas pagas e as que faltam, mês a mês. Em <Ir para="/contas/analise">Análise</Ir>, o total por categoria, o fechamento do mês e a projeção do próximo.</>,
            <>Divide a casa com alguém? Em Configurações, no cartão <Nome>Contas compartilhadas</Nome>, convide a pessoa por link e escolha quais contas ela vê. Os dois recebem o lembrete e qualquer um pode pagar; a conta paga entra nos totais de quem pagou.</>,
          ]}
        />
      </section>

      {/* Gastos */}
      <section id="gastos" className="section-card scroll-mt-20">
        <Titulo secao={secao('gastos')} />
        <Passos
          itens={[
            <>Gastos do dia a dia (mercado, café) ficam à parte das contas e não geram lembrete. Anote em <Ir para="/gastos">Gastos</Ir> ou com <Cmd>/gasto</Cmd> no WhatsApp.</>,
            <>Cada gasto tem uma categoria, e o total de cada uma aparece acima da lista: toque numa para filtrar. Em <Nome>Categorias</Nome> dá para criar as suas (Pet, Filhos…), renomear, trocar o ícone e ocultar as que não usa. O calendário ao lado do mês mostra só um período.</>,
            <>Na aba <Ir para="/gastos/compras">Compras</Ir> você registra o que comprou na internet, com o link do produto e observações. A compra é um gasto normal: soma no total do mês e aparece no Dia a dia com ícone de sacola.</>,
            <>Na aba <Ir para="/gastos/metas">Metas</Ir>, defina quanto quer gastar por categoria, no fim de semana ou num período, como uma viagem. Ao chegar em 80% e em 100% do limite de uma categoria, você recebe um aviso no WhatsApp.</>,
            <>Em <Ir para="/gastos/importar">Importar extrato do banco</Ir>, envie o arquivo OFX ou CSV. Você confere a lista antes de gravar, o que parece já anotado vem desmarcado e dá para desfazer a importação inteira.</>,
          ]}
        />
      </section>

      {/* Planejamento */}
      <section id="planejamento" className="section-card scroll-mt-20">
        <Titulo secao={secao('planejamento')} />
        <Passos
          itens={[
            <>Em <Ir para="/planejamento/saldo">Saldo</Ir>, anote o que você recebe e veja quanto sobra no mês: receitas menos contas menos gastos.</>,
            <>Em <Ir para="/planejamento/economias">Economias</Ir>, crie um objetivo com valor e prazo e anote o que for guardando. O app calcula quanto falta por mês.</>,
            <>Em <Ir para="/planejamento/assinaturas">Assinaturas</Ir> aparecem sozinhos os gastos que se repetem com o mesmo nome e valor parecido, com o custo por ano. Tire da lista o que não for assinatura.</>,
          ]}
        />
      </section>

      {/* Checklists */}
      <section id="checklists" className="section-card scroll-mt-20">
        <Titulo secao={secao('checklists')} />
        <Passos
          itens={[
            <>Em <Ir para="/checklists/lista">Checklists</Ir>, crie uma lista com os hábitos do dia, o horário de envio e os dias da semana.</>,
            <>No horário, chega uma enquete no WhatsApp. Marque o que já fez; dá para voltar e marcar mais ao longo do dia.</>,
            <>Prefere digitar? Use <Cmd>/marcar academia</Cmd>, e <Cmd>/hoje</Cmd> mostra o que falta.</>,
            <>Cada meta pode ter os próprios dias, um horário só dela e quantas vezes por semana você quer cumprir. Com horários diferentes, sai uma enquete para cada horário.</>,
            <>Em <Nome>Lembrar do que falta</Nome>, no formulário do checklist, escolha uma hora para receber uma mensagem com as metas ainda não marcadas.</>,
            <>Se o checklist ficar 3 dias seguidos sem nenhuma resposta, o envio dele é pausado. Retome pelo aviso na Home ou em Checklists. Os lembretes de contas continuam normalmente.</>,
          ]}
        />
      </section>

      {/* Lembretes e diário */}
      <section id="lembretes" className="section-card scroll-mt-20">
        <Titulo secao={secao('lembretes')} />
        <Passos
          itens={[
            <>Mande <Cmd>me lembra de ligar para o dentista amanhã às 9h</Cmd> no WhatsApp ou crie em <Ir para="/checklists/lembretes">Lembretes</Ir>. Na hora marcada chega a mensagem.</>,
            <>Também dá para repetir: “todo dia às 8h”, “toda terça e quinta”, “todo dia 15”. Sem hora na frase, o lembrete sai às 9h.</>,
            <>Com <Cmd>/nota dormi bem, corri 5 km</Cmd> você guarda uma nota no <Ir para="/diario">Diário</Ir>, e <Cmd>/notas</Cmd> traz as últimas. Lá, cada dia junta as notas, os checklists, os gastos e as contas pagas, e a busca acha notas antigas.</>,
            <>Acompanhe água, peso, sono e o que mais quiser em <Ir para="/checklists/medidas">Medidas</Ir>, ou mande <Cmd>/registrar água 500</Cmd>. A semana entra no resumo semanal.</>,
          ]}
        />
      </section>

      {/* Ativos */}
      <section id="ativos" className="section-card scroll-mt-20">
        <Titulo secao={secao('ativos')} />
        <Passos
          itens={[
            <>Em <Ir para="/ativos/carteira">Carteira</Ir>, cadastre ações, FIIs ou criptomoedas com quantidade e preço médio. Depois registre cada compra e venda em <Nome>Comprar ou vender</Nome>, no card: a quantidade e o preço médio saem daí.</>,
            <>Defina um preço-alvo e um stop, se quiser. Uma vez por dia, no horário escolhido em Configurações, o Rotina confere a cotação e avisa no WhatsApp. O aviso sai uma vez; depois reative no app.</>,
            <>Em <Ir para="/ativos/renda-fixa">Renda fixa</Ir>, informe quanto aplicou e a taxa do CDB, Tesouro ou LCI: o app calcula quanto vale hoje e quanto sobra depois do imposto. Em <Ir para="/ativos/proventos">Proventos</Ir>, anote dividendos, JCP e rendimentos.</>,
            <>A <Ir para="/ativos/analise">Análise</Ir> mostra a evolução do patrimônio e compara a carteira com o CDI e o Ibovespa. Com uma <Nome>Meta de alocação</Nome>, ela sugere onde colocar o próximo aporte.</>,
            <><Ir para="/ativos/imposto">Imposto</Ir> junta vendas, proventos e bens de cada ano para a declaração. É uma estimativa: confira com os informes da corretora e do banco.</>,
          ]}
        />
      </section>

      {/* Resumos */}
      <section id="resumos" className="section-card scroll-mt-20">
        <Titulo secao={secao('resumos')} />
        <ul className="space-y-2 text-sm text-on-surface-variant leading-relaxed">
          <li><Nome>Semanal:</Nome> às 8h do dia escolhido, com as contas da semana, os gastos, a variação da carteira, como foram os checklists e suas medidas.</li>
          <li><Nome>Mensal:</Nome> no dia 1º às 8h, o fechamento do mês anterior: contas, gastos e o limite de gastos.</li>
        </ul>
        <p className="text-xs text-on-surface-variant mt-3">
          Os dois são ligados e desligados em <Ir para="/configuracoes">Configurações</Ir>.
        </p>
      </section>

      {/* Sua conta */}
      <section id="conta" className="section-card scroll-mt-20">
        <Titulo secao={secao('conta')} />
        <p className="text-sm text-on-surface-variant leading-relaxed mb-3">Tudo isto fica em <Ir para="/configuracoes">Configurações</Ir>:</p>
        <ul className="space-y-2 text-sm text-on-surface-variant leading-relaxed">
          <li><Nome>Instalar o app:</Nome> coloca o Rotina na tela de início. Sem internet ele abre e avisa; seus dados não ficam guardados no aparelho.</li>
          <li><Nome>Atalho do iPhone:</Nome> um widget que anota gasto sem abrir o app.</li>
          <li><Nome>Trocar número:</Nome> em Perfil, toque em Trocar. O código vai para o número novo, e o antigo recebe um aviso.</li>
          <li><Nome>Seus dados:</Nome> baixe tudo num arquivo só ou cada assunto em planilha. Apagar a conta também é ali, e não tem volta.</li>
          <li><Nome>Dispositivos conectados:</Nome> veja onde sua conta está aberta e desconecte o que não reconhecer.</li>
        </ul>
      </section>

      {/* Dúvidas */}
      <section id="duvidas" className="section-card scroll-mt-20">
        <Titulo secao={secao('duvidas')} />
        <Duvida pergunta="Dá para instalar o Rotina no celular?">
          <p>Sim. No iPhone, abra pelo Safari, toque em Compartilhar e em <strong className="text-on-surface">Adicionar à Tela de Início</strong>. No Android, abra pelo Chrome e escolha <strong className="text-on-surface">Instalar app</strong> no menu.</p>
        </Duvida>
        <Duvida pergunta="Dá para ver os vencimentos na agenda do celular?">
          <p>Sim. Em <Link to="/configuracoes" className="text-primary font-medium">Configurações</Link>, gere o link em “Vencimentos na agenda” e assine no Calendário do iPhone ou no Google Agenda.</p>
        </Duvida>
        <Duvida pergunta="Como escrever a data no /lembrar?">
          <p>Antes ou depois do que lembrar: <Cmd>amanhã 15h</Cmd>, <Cmd>sexta</Cmd>, <Cmd>10/01 às 8h30</Cmd>, <Cmd>em 30 min</Cmd>. Para repetir: <Cmd>todo dia 8h</Cmd>, <Cmd>toda quarta 19h</Cmd>, <Cmd>todo dia 10</Cmd>, <Cmd>todo dia útil 9h</Cmd>.</p>
          <p>Sem hora, o aviso sai às 9h. A resposta sempre repete a data entendida; se não for a certa, mande <Cmd>/desfazer</Cmd>.</p>
        </Duvida>
        <Duvida pergunta="Mandei um comando e não veio resposta">
          <p>Confira se a mensagem começa com <Cmd>/</Cmd>, se saiu do número cadastrado na sua conta e se não foi num grupo.</p>
          <p>Se tudo estiver certo e mesmo assim não vier resposta, mande <Cmd>/ajuda</Cmd>: se nem ele responder, o WhatsApp do Rotina está fora do ar no momento.</p>
        </Duvida>
        <Duvida pergunta="Anotei um gasto errado">
          <p>Pelo WhatsApp, mande <Cmd>/desfazer</Cmd>: ele volta a última coisa anotada por mensagem, até 24 horas depois.</p>
          <p>Em <Ir para="/gastos">Gastos</Ir>, o lápis corrige o nome, o valor, a categoria ou o dia, e a lixeira apaga. Apagou sem querer? Toque em <Nome>Desfazer</Nome> no aviso que aparece.</p>
        </Duvida>
        <Duvida pergunta="Marquei um item pelo /marcar e votei na enquete depois">
          <p>Os dois se somam: o que foi marcado por mensagem continua marcado mesmo que não esteja selecionado na enquete.</p>
        </Duvida>
        <Duvida pergunta="O /marcar diz que não há checklist hoje">
          <p>O item só pode ser marcado depois que a primeira enquete do dia foi enviada. A partir daí dá para adiantar as metas que têm horário mais tarde.</p>
        </Duvida>
        <Duvida pergunta="O assistente não respondeu">
          <p>Veja em <Ir para="/configuracoes">Configurações</Ir> se ele está ligado e quantas mensagens já leu hoje. Áudio e figurinha não são lidos, e “ok” ou “valeu” ficam sem resposta de propósito.</p>
          <p>Os comandos com barra continuam funcionando sem ele.</p>
        </Duvida>
        <Duvida pergunta="Um lançamento do extrato veio desmarcado">
          <p>É o que parece já estar anotado, ser pagamento de uma conta ou da fatura, ou ser dinheiro aplicado. O motivo aparece na linha; marque se quiser gravar mesmo assim.</p>
        </Duvida>
        <Duvida pergunta="Parei de receber o checklist">
          <p>Depois de 3 dias seguidos sem resposta, o envio é pausado. Retome pelo aviso na Home ou em Checklists; "Retomar e enviar agora" já manda a enquete do dia.</p>
        </Duvida>
      </section>
    </div>
  )
}

export default ComoUsar
