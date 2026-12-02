# Movie Challenge — Product Blueprint

**Versão:** 1.2  
**Data:** 7 de novembro de 2026  
**Status:** Planejamento do produto  
**Contexto:** Projeto pessoal de portfólio, sem finalidade comercial nesta fase.


## 1.1 Restrição obrigatória de orçamento

**Orçamento máximo planejado: R$ 0,00.** O produto deverá ser desenvolvido, publicado e mantido utilizando somente serviços, ferramentas, APIs e franquias gratuitas. Nenhuma funcionalidade essencial poderá depender de assinatura, compra, domínio próprio ou upgrade pago.

Regras:
- Não contratar domínio próprio; utilizar subdomínio gratuito fornecido pela plataforma de hospedagem.
- Não contratar hospedagem, servidor, banco de dados ou armazenamento pagos.
- Não depender de uma IA paga para gerar pistas, curiosidades ou operar o jogo.
- Priorizar processamento e preparação antecipada para reduzir chamadas externas.
- Não habilitar cobranças automáticas nem assumir que uma franquia gratuita é ilimitada.
- Monitorar consumo, limites e mudanças nos termos dos provedores.
- Se um serviço atingir seu limite gratuito, reduzir consumo, adaptar a funcionalidade ou substituí-lo por alternativa gratuita antes de qualquer gasto.
- Antes de adotar qualquer serviço, confirmar que o plano gratuito atende ao uso pretendido e que não exige cartão ou upgrade para a operação essencial.

Essa restrição é um requisito de produto e arquitetura, não apenas uma preferência. A disponibilidade e os limites dos planos gratuitos podem mudar; portanto, o projeto deve ser econômico por concepção e possuir alternativas para serviços externos.


## 1. Visão do produto

Movie Challenge é um jogo diário de adivinhação cinematográfica. O jogador tenta descobrir um filme por meio de imagens de cenas e pistas textuais progressivas, com até cinco tentativas por desafio.

**Propósito**
- Oferecer uma experiência divertida, intuitiva e fácil de começar.
- Estimular observação, memória e raciocínio durante a atividade, sem prometer benefícios cognitivos comprovados.
- Incentivar a descoberta de filmes e curiosidades sobre cinema.
- Demonstrar competências de desenvolvimento de software em um projeto real de portfólio.

**Princípios**
1. Simplicidade: o jogador deve entender rapidamente o que fazer.
2. Diversão antes da competição: rankings são complementares, não obrigatórios.
3. Justiça: todos recebem as mesmas pistas e regras em cada desafio.
4. Descoberta: acertando ou errando, o jogador aprende algo sobre o filme.
5. Automação: publicação sem intervenção diária do administrador.
6. Segurança: respostas e pontuação competitiva protegidas no servidor.
7. Acessibilidade: interface responsiva, legível e navegável por teclado.

## 2. Identidade e experiência

- Estética escura, premium e cinematográfica.
- Referência visual: preto, vinho/vermelho e detalhes dourados.
- Interface limpa, com foco no desafio, imagem, pista e campo de resposta.
- Evitar excesso de painéis, informações simultâneas e jargões.
- Experiência mobile-first, com feedback claro, contraste adequado, foco visível e alvos de toque apropriados.
- O jogador deve conseguir começar sem cadastro.

**Fluxo principal:** acessar o site → visualizar desafio competitivo → ler pista e observar imagem → enviar resposta → desbloquear novas pistas em caso de erro → concluir por acerto ou esgotamento de tentativas → ver resultado e “Você sabia?” → compartilhar ou visitar o arquivo.

## 3. Mecânicas do jogo

### 3.1 Tentativas e pontuação

| Resultado | Pontuação |
|---|---:|
| Acerto na 1ª tentativa | 100 |
| Acerto na 2ª tentativa | 80 |
| Acerto na 3ª tentativa | 60 |
| Acerto na 4ª tentativa | 40 |
| Acerto na 5ª tentativa | 20 |
| Não acertou em cinco tentativas | 0 |

Cada desafio possui cinco tentativas e pontuação independente. A pontuação competitiva é concedida no máximo uma vez por jogador em cada desafio oficial.

### 3.2 Imagens e pistas

- O desafio começa com imagem 1 e pista textual 1.
- Cada resposta incorreta desbloqueia a próxima imagem e pista.
- A imagem nova substitui a anterior na área principal.
- O jogador pode navegar entre todas as imagens já desbloqueadas.
- Não pode navegar para imagens futuras bloqueadas.
- A pista acompanha a imagem selecionada.
- Navegar não consome tentativas nem altera pontuação.
- Após erro, a interface seleciona a nova pista desbloqueada.

### 3.3 Respostas aceitas

Normalizar maiúsculas/minúsculas, acentos, espaços e pontuação irrelevante. Aceitar títulos alternativos, variações e abreviações previamente cadastradas. Evitar aproximações ambíguas que confundam filmes diferentes.

### 3.4 Vitória e derrota

Ao acertar: encerrar o desafio para o jogador, revelar filme, pontuação e tentativa, mostrar “Você sabia?” e permitir compartilhamento.

Ao esgotar as cinco tentativas: revelar o filme, registrar zero ponto competitivo, mostrar a curiosidade e permitir compartilhamento.

## 4. Calendário e ciclo dos desafios

### 4.1 Publicação

- Um desafio competitivo por dia.
- Publicação diária às 08:00.
- Fuso horário oficial: `America/Sao_Paulo`.

### 4.2 Regra do desafio competitivo atual

**Somente o desafio publicado às 08:00 do dia atual é competitivo.**

- O desafio fica competitivo das 08:00 até 07:59 do dia seguinte.
- Às 08:00, o desafio anterior deixa de conceder pontos e passa ao Arquivo de Desafios em modo prática.
- O novo desafio publicado às 08:00 passa a ser o único desafio competitivo.
- O estado competitivo deve ser determinado pelo servidor, usando o fuso `America/Sao_Paulo`, nunca pelo relógio informado pelo navegador.
- Cada jogador pode receber pontuação competitiva apenas uma vez por desafio oficial.

### 4.3 Preparação antecipada

Os desafios devem ser preparados e validados antes do horário de publicação. A publicação não deve depender de uma consulta externa em tempo real. O catálogo deverá manter uma reserva de desafios aprovados para contingências.

## 5. Arquivo de Desafios e modo prática

- Desafios anteriores permanecem disponíveis indefinidamente.
- Desafios perdidos pelo jogador também ficam disponíveis.
- O modo prática é gratuito e mantém cinco tentativas, pistas progressivas e navegação entre imagens.
- Desafios antigos não concedem pontos competitivos e não alteram rankings nem estatísticas competitivas.
- O resultado competitivo original deve permanecer no histórico, quando existir.
- A navegação do arquivo deve permitir encontrar desafios por data.

## 6. Rankings e competição

**Rankings planejados**
1. Desafio atual: participantes do desafio competitivo atual.
2. Semanal: pontos competitivos de segunda-feira a domingo.
3. Mensal: pontos competitivos do mês-calendário.
4. Geral: soma histórica dos pontos competitivos.

**Empates:** no ranking do desafio atual, jogadores com a mesma pontuação compartilham a mesma posição. Não haverá desempate por velocidade de conexão ou horário de acesso.

Os rankings acumulados favorecem naturalmente quem participa de mais desafios. Isso é aceito como medida de participação e consistência, não como medida absoluta de habilidade.

O perfil poderá contextualizar o desempenho com pontos acumulados, desafios concluídos, taxa de acerto, média de pontos por desafio e acertos na primeira tentativa.

**Pendente:** elegibilidade de visitantes sem conta, regras detalhadas de participação nos rankings acumulados, prevenção de abuso e política de posições após empates nesses rankings. Um ranking alternativo por aproveitamento, com mínimo de desafios, é ideia futura ainda não aprovada.

## 7. Contas, perfis e progresso

- Cadastro opcional; qualquer visitante pode jogar.
- Contas oferecem histórico, estatísticas e participação nos rankings.
- O cadastro não deve interromper a experiência.
- É desejável manter progresso anônimo entre sessões e associá-lo à conta quando houver cadastro; mecanismo e limites serão definidos tecnicamente.
- Perfil futuro: nome de usuário, histórico, estatísticas, pontuação e conquistas.

## 8. Medalhas e conquistas futuras

Ideia aprovada para planejamento futuro, sem prioridade inicial: vitórias em primeiro lugar, semanas ou meses campeões, acertos na primeira tentativa, filmes descobertos e sequências de dias jogados. Empates em primeiro lugar devem reconhecer todos os empatados. Cada jogador recebe no máximo uma vitória por desafio. Regras de títulos semanais/mensais ainda precisam ser definidas.

## 9. Compartilhamento

Funcionalidade planejada:
- Cartão visual com identidade cinematográfica.
- Exibir desafio, pontuação e tentativas.
- Não revelar o título no compartilhamento padrão.
- Incluir convite para amigos tentarem.
- Oferecer link e mecanismos nativos de compartilhamento quando disponíveis.
- Não expor dados pessoais desnecessários.

## 10. “Você sabia?” — curiosidades cinematográficas

Funcionalidade aprovada. Após concluir um desafio, o jogador verá uma curiosidade relevante sobre o filme: bastidores, direção, produção, efeitos especiais, elenco, premiações ou contexto histórico.

Uma curiosidade por desafio é suficiente. O conteúdo será preparado antecipadamente, verificado e armazenado. IA pode auxiliar, mas não será considerada fonte factual por si só. Manter fontes rastreáveis e validações.

## 11. Catálogo e seleção automática de filmes

**Estratégia escolhida: catálogo híbrido automatizado (large-dynamic).**
- Manter catálogo próprio de filmes preparados e validados.
- Descobrir novos candidatos automaticamente, com TMDB como fonte principal inicialmente.
- Validar metadados, imagens, pistas e curiosidades.
- Adicionar apenas candidatos que cumpram os requisitos.
- Selecionar automaticamente um filme por dia para publicação às 08:00.
- Não exigir aprovação diária do administrador.

**Critérios:** popularidade, décadas, gêneros, dificuldade, histórico de uso, prevenção de repetições e disponibilidade de imagens adequadas.

Distribuição inicial sugerida, ainda ajustável: fácil 40%, médio 40%, difícil 20%.

**Dados por filme:** identificador interno e externo, títulos e alternativas, ano, gêneros, direção, sinopse/metadados, dificuldade, cinco pistas, cinco imagens ou referências, curiosidade, fontes e estado de validação.

Rotinas periódicas descobrem candidatos e expandem o catálogo. Desafios devem ser preparados e mantidos em reserva para contingências.

## 12. Imagens e direitos de uso

- Priorizar cenas reais horizontais.
- Evitar pôsteres, logos e imagens promocionais como pistas principais.
- Exigir cinco imagens distintas e adequadas.
- Rejeitar ou adiar filmes sem material suficiente.
- Garantir que as imagens não revelem diretamente a resposta.
- Manter créditos e atribuições exigidos pelas fontes.

TMDB é a fonte principal proposta para descoberta, metadados e pesquisa de imagens. A estratégia final de entrega e armazenamento ainda não foi aprovada. Acesso à API não significa autorização irrestrita para copiar, armazenar ou redistribuir conteúdo. Verificar termos aplicáveis às imagens específicas antes de armazenar cópias ou redistribuí-las.

O projeto está planejado como não comercial. Se houver patrocínio, anúncios, receitas ou exploração comercial, revisar licenças, termos, atribuições e arquitetura antes de ativar atividade comercial.

## 13. Geração e validação por IA

**Pistas:** IA poderá gerar cinco pistas progressivas com base em informações de referência. A primeira deve ser indireta; cada uma acrescenta informação; não revelar título nem inventar fatos; a última pode ser mais específica, sem entregar a resposta. Todos recebem as mesmas pistas.

**Validação:** conferir coerência com fontes, vazamento da resposta, progressão, redundância e completude. Rejeitar conteúdo duvidoso, registrar fontes e estado de validação e permitir revisão no painel.

Pistas e curiosidades serão geradas antes da publicação e armazenadas; não serão geradas a cada acesso.

## 14. Painel administrativo

Painel planejado, protegido e separado da experiência pública. Poderá mostrar catálogo, candidatos em preparação/aprovados/rejeitados, imagens, pistas, curiosidades, próximos desafios, histórico de publicações e métricas. Permitirá corrigir ou bloquear filmes. É para acompanhamento e exceções, não para aprovar desafios diariamente.

## 15. Arquitetura técnica — propostas em avaliação

| Camada | Proposta |
|---|---|
| Front-end | React + TypeScript |
| API e execução | Cloudflare Workers |
| Banco relacional | Cloudflare D1 |
| Arquivos | Cloudflare R2, sujeito a licenças |
| Agendamento | Rotinas agendadas Cloudflare |
| Dados cinematográficos | TMDB |
| Geração de conteúdo | Serviço de IA a escolher |
| Autenticação | Solução a escolher |

Essas tecnologias são propostas, não decisões definitivas. A seleção final deverá respeitar obrigatoriamente o orçamento de R$ 0,00 e os limites vigentes dos planos gratuitos.

**Política operacional:** não utilizar domínio próprio pago; preferir subdomínio gratuito da plataforma. Não depender de geração de IA em tempo real. Preparar pistas e curiosidades antecipadamente com ferramentas gratuitas e revisão humana. Monitorar cotas de execução, banco, armazenamento, tráfego e APIs; não habilitar cobrança automática.

**Requisitos arquiteturais:** servidor determina desafio atual; resposta correta não é enviada ao cliente antes do encerramento; servidor valida respostas e calcula pontos; impede pontuação duplicada; persiste tentativas e resultados; rotinas idempotentes e tolerantes a falhas; segredos no servidor; cliente não altera pontos, horário ou estado competitivo; estratégia de contingência para falhas de preparação.

## 16. Segurança, privacidade e integridade

Detalhar na arquitetura:
- Coletar somente dados necessários.
- Proteger credenciais e tokens.
- Implementar autorização no servidor.
- Validar entradas e limitar abuso.
- Não confiar no relógio, pontuação ou estado do navegador.
- Registrar operações administrativas relevantes.
- Definir retenção e exclusão de dados.
- Considerar requisitos aplicáveis da LGPD.
- Separar dados públicos e privados.

## 17. Roadmap

**Fase 1 — Experiência principal**
- Refinar interface e responsividade.
- Integrar imagens reais licenciadas.
- Implementar pistas e navegação.
- Implementar vitória/derrota.
- Mostrar pontuação e “Você sabia?”.
- Compartilhamento básico.
- Testes de acessibilidade e usabilidade.

**Fase 2 — Backend e desafios oficiais**
- Definir arquitetura final.
- Criar API e banco.
- Modelar catálogo, desafios, tentativas e resultados.
- Implementar publicação às 08h e 20h.
- Implementar janela competitiva e modo prática.
- Proteger respostas e pontuação.

**Fase 3 — Catálogo automatizado**
- Integrar dados cinematográficos.
- Preparar seleção e validação de imagens.
- Implementar geração/validação de pistas.
- Preparar curiosidades com fontes.
- Implementar expansão e reserva de filmes.

**Fase 4 — Contas e perfis**
- Cadastro e login opcionais.
- Identificação de visitantes.
- Associação de progresso anônimo quando possível.
- Histórico e estatísticas.

**Fase 5 — Rankings e comunidade**
- Ranking atual, semanal, mensal e geral.
- Elegibilidade e integridade.
- Compartilhamento aprimorado.
- Medalhas e conquistas como evolução posterior.

**Fase 6 — Painel e lançamento**
- Painel administrativo.
- Monitoramento e tratamento de falhas.
- Testes de segurança.
- Otimização, acessibilidade, documentação e publicação.

## 18. Decisões pendentes

1. Estratégia definitiva de hospedagem e armazenamento de imagens, considerando licenças.
2. Provedor e modelo de autenticação.
3. Serviço de IA e orçamento operacional.
4. Participação de visitantes sem conta nos rankings.
5. Elegibilidade dos rankings semanal, mensal e geral.
6. Posições após empates nos rankings acumulados.
7. Retenção, privacidade e exclusão de dados.
8. Contingência quando não houver desafio preparado.
9. Quantidade inicial de filmes e frequência de expansão.
10. Critérios objetivos para aprovar imagens, pistas e curiosidades.



## 19. Registro de decisões confirmadas

| Tema | Decisão |
|---|---|
| Nome e identidade | Movie Challenge; escuro, premium e cinematográfico |
| Desafios | Um por dia, às 08h |
| Fuso | `America/Sao_Paulo` |
| Competitividade | Apenas o desafio da janela atual |
| Tentativas | Cinco por desafio |
| Pontuação | 100, 80, 60, 40, 20; zero se não acertar |
| Pistas e imagens | Cinco progressivas; navegação entre desbloqueadas |
| Navegação | Não consome tentativa nem altera pontuação |
| Respostas | Normalização e variações cadastradas |
| Arquivo | Desafios anteriores disponíveis indefinidamente |
| Prática | Mesmas regras, sem pontos competitivos |
| Rankings | Atual, semanal, mensal e geral |
| Empates no desafio | Mesma posição para pontuações iguais |
| Contas | Cadastro opcional |
| Catálogo | Híbrido automatizado (large-dynamic) |
| Pistas | IA com validação e possibilidade de revisão |
| Curiosidades | “Você sabia?” após o desafio |
| Administração | Painel para acompanhamento, sem aprovação diária |
| Uso | Projeto pessoal de portfólio, não comercial nesta fase |\n| Orçamento | R$ 0,00; somente serviços e ferramentas gratuitos |

## 20. Histórico e governança do documento

| Versão | Data | Descrição |
|---|---|---|
| 1.0 | 07/11/2026 | Consolidação inicial das decisões e propostas |\n| 1.1 | 07/11/2026 | Inclusão do requisito obrigatório de orçamento zero e avaliação de um desafio diário |\n| 1.2 | 07/11/2026 | Confirmação de um desafio competitivo diário às 08:00 |

Alterações em regras confirmadas devem ser discutidas e registradas. Propostas técnicas permanecem pendentes até aprovação. O status de uma funcionalidade deve refletir sua implementação real, não apenas o planejamento.
