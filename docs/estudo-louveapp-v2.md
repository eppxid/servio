# Estudo do LouveApp e proposta da V2 do Servio (louvor)

Consulta feita em 28/11/2026. Fontes completas na seção 7. Marcas usadas no texto:

- **[AS]** página da App Store (descrição, avaliações e compras no app).
- **[HV]** histórico de versões da App Store ("Novidades").
- **[C1]…[C10]** capturas de tela do iPhone publicadas na App Store (URLs na seção 7).
- **[GP]** busca na Google Play.
- **inferido** = dedução minha, sem confirmação em fonte.

## 1. Resumo

O LouveApp é um app de celular (iPhone, iPad e Android) para gerir ministérios de louvor. O desenvolvedor é Gilnei Junior. O app tem nota 5,0, cerca de 14 mil avaliações na App Store e 31 mil na Google Play. O núcleo é: escalas por função, repertório do ministério com links de cifra/letra/vídeo/áudio, chat e relatórios de quem toca o quê. O app não toca música nem mostra cifra própria: ele guarda links.

Ideias que mais valem para o Servio:

1. **Biblioteca de músicas do ministério**: cada música é cadastrada uma vez (tom, BPM, versões, links) e o líder escolhe dela ao montar o repertório do culto.
2. **Relatório de função**: uma grade "culto × função" com quem tocou, e quantas vezes cada pessoa fez cada função.
3. **Ensaio e roteiro na escala**: horário de ensaio e a ordem do culto dentro da própria escala.
4. **Folga que se repete**: "não posso às quartas" vale para todas as semanas.
5. **Escala como imagem**: o líder manda a escala pronta no grupo do WhatsApp.

## 2. Funções do LouveApp

| Função | Descrição curta | Fonte |
|---|---|---|
| Repertório / biblioteca de músicas | Lista das músicas do ministério, com abas "Músicas" e "Artistas", busca e filtro. Cada música mostra artista, classificação (ex.: Louvor, Adoração) e tom. | [AS], [C5] |
| Ficha da música | Capa, álbum, artista, observações, classificação, tom, BPM e lista de referências (links). | [C6] |
| Versões da mesma música | Uma música pode ter versões (ex.: "Original" e a versão de um cantor), cada uma com seus dados. | [C5], [C6] |
| Pastas, importar/exportar repertório | Repertório em pastas; importação e exportação; exclusão em lote. | [HV] 4.4.2 e 4.2.3 |
| Cifras | Não tem cifra própria. Guarda o **link** da cifra de cada música. | [AS], [C6] |
| Transposição de tom | Não transpõe a cifra. Permite **trocar o tom da música na escala** (o tom do dia). | [HV] 4.5.0 |
| Letras | Não mostra letra própria. Guarda o **link** da letra. | [AS], [C6] |
| Áudio, vídeo, player, multitrack | Guarda links de áudio e vídeo. Player e multitrack: **não encontrado**. | [AS]; [HV] sem menção |
| Metrônomo | Metrônomo no app (sem detalhe de uso). | [HV] 215 |
| Escalas | Lista de próximas e anteriores; cada escala mostra data, hora, nº de músicas, participantes e "confirmados x/y". | [C2] |
| Detalhe da escala | Data, hora, contagem regressiva, confirmados, estado "Em construção", histórico de alterações, alerta de confirmação pendente, abas "Músicas" e "Participantes". | [C3] |
| Rascunho da escala | Escala em rascunho só aparece para os gestores. | [HV] 4.5.0 |
| Escalas recorrentes | O líder cria a escala uma vez e ela se repete. | [HV] 211 |
| Escala automática | O app gera a escala e sugere membros e músicas com base no histórico. | [HV] 211 |
| Panorama de escalas e conflitos | Visão geral com edição rápida; avisa quando a mesma pessoa está em duas escalas. | [HV] 4.6 e 215 |
| Roteiro da escala | Roteiro com a descrição de cada momento do evento. | [HV] 4.2.0 |
| Ensaios | Não há módulo de ensaio. A escala mostra o texto "Ensaio às 16hrs". | [C1], [C2]; módulo: não encontrado |
| Disponibilidade | Indisponibilidades recorrentes; o motivo só aparece para administradores. | [HV] 4.6 |
| Faltas | Registro de faltas na escala. | [HV] 4.2.3 |
| Compartilhar escala | Compartilha a escala como imagem ou texto. | [HV] 215 |
| Comunicação | Chat em tempo real do ministério; administrador limpa o histórico. | [AS], [C7], [HV] 210 |
| Avisos | Recurso com o nome "aviso": não encontrado. O chat faz esse papel. | [AS], [HV] |
| WhatsApp | Notificação e confirmação de presença pelo WhatsApp. | [HV] 4.6 e 210 |
| Google Agenda | Integração com o Google Agenda. | [HV] 4.5.2 |
| Holyrics | Conexão com o Holyrics (projeção de letras) por um código gerado no app. | [HV] 210 |
| Aniversariantes | Bloco "Aniversariantes" na tela inicial; data de aniversário no perfil. | [C1], [C4] |
| Perfil do membro | Foto, aniversário e instrumentos que a pessoa toca. | [C4] |
| Papéis e permissões | Funções por pessoa; administradores; permissão para editar só as músicas da escala; classificações próprias. | [AS], [C4], [C8], [HV] 4.2.0 |
| Ministério | Vários ministérios por pessoa; foto; abas "Informações" e "Membros (10/20)"; menu Equipes, Funções, Classificações, Administradores. | [C1], [C8] |
| Convite | Convite por link, texto ou QR Code; ministério criado a partir de modelo. | [HV] 4.5.0 |
| Relatórios | Grade "culto × função" com quem fez cada função; frequência por pessoa em cada função; relatórios de escalas, músicas, membros e faltas. | [C9], [C10], [HV] 4.2.3 |
| Lixeira | Administrador recupera escala ou música apagada em até 30 dias. | [HV] 215 |
| Uso offline | Não encontrado em nenhuma fonte. | [AS], [HV] |
| Plataformas | iPhone, iPad, Mac (M1) e Vision; Android ("LouveApp - Ministérios", 100 mil+ downloads). Versão web: não encontrado. | [AS], [GP] |
| Planos e preço (28/11/2026) | Grátis para baixar, com compras no app: Bronze R$ 14,99; Prata R$ 24,99; Ouro R$ 34,99; +10 R$ 14,99; +20 R$ 24,99; Esmeralda I R$ 44,90; Esmeralda II R$ 54,90; Rubi I R$ 64,90; Diamante II R$ 99,90; Bronze Anual R$ 159,90. A página não diz o período nem o limite de cada plano. "Membros (10/20)" na captura indica plano com limite de membros (**inferido**). | [AS], [C8], [HV] 211 |

## 3. Layout e fluxos

**Navegação principal.** Barra fixa embaixo com 5 ícones: Início, Escalas (calendário), Repertório (notas musicais), Mensagens (balão) e Ministério (grupo de pessoas). O ícone ativo ganha um fundo em pílula e o nome embaixo. Um menu lateral (ícone de 3 linhas) fica no topo à esquerda. Fonte: [C4], [C7].

**Telas-chave.**

1. **Início** [C1]: cartões grandes dos ministérios com foto, nº de escalas, músicas e membros. Abaixo, "Minhas escalas" em cartões que correm para o lado: data grande à esquerda (dia, mês, dia da semana), nome do culto, "daqui a 4 dias", texto do ensaio, fotos dos escalados, hora, nº de músicas e confirmados. No fim, "Aniversariantes" do mês.
2. **Escalas** [C2]: abas em pílula "Próximas" e "Anteriores". Linha do tempo por dia, com a data à esquerda. Cada culto é um cartão. Um sino vermelho mostra confirmações faltando (ex.: 0/6). Botão "+" flutuante embaixo à direita.
3. **Escala** [C3]: bloco de dados (dia, data, hora, contagem regressiva, confirmados), estado "Em construção", "Histórico de alterações", faixa vermelha "Confirmação pendente" e abas "Músicas" e "Participantes". Cada música mostra ícones coloridos dos links (letra, cifra, áudio, vídeo).
4. **Repertório** [C5]: abas "Músicas" e "Artistas", capa do álbum, nome, artista, classificação e tom. Ícones coloridos dizem quais links a música tem. Músicas com mais de uma versão mostram "2 versões".
5. **Música** [C6]: capa e artista no topo, seletor de versão em pílula, observações, classificação, tom, BPM e a lista de referências.
6. **Mensagens** [C7]: chat em balões; as minhas à direita em azul, as dos outros à esquerda com foto e nome.
7. **Ministério** [C8]: foto grande, abas "Informações" e "Membros", e uma lista de configurações.
8. **Perfil** [C4]: cartão sobre a tela com foto, aniversário e ícones dos instrumentos.
9. **Relatórios** [C9], [C10]: grade com cultos nas colunas e funções nas linhas (ícone do instrumento), com as fotos de quem fez; e uma lista por pessoa com barra e "3x", "1x".

**Padrões visuais.** Fundo branco, cartões cinza-claro com cantos bem arredondados, azul como cor principal, pílulas para abas, ícones ilustrados por instrumento e muitas fotos de rosto. A informação aparece em contagens curtas com ícone ("4 músicas", "1/10 confirmados"). Fonte: [C1]–[C10].

## 4. Comparação com o Servio

| Função | LouveApp | Servio hoje | Fila (075–079) |
|---|---|---|---|
| Ministérios, funções e membros | Sim [C8] | Sim — `src/app/(app)/lider/equipe/`, `src/db/schema.ts` (`ministerios`, `funcoes`, `membroFuncoes`) | 075 incluir pessoa já cadastrada; 076 líder vê só os seus |
| Cultos que se repetem | Escala recorrente [HV] 211 | Sim — tipos de culto com dia, hora e vagas: `src/app/(app)/lider/tipos/`, tabela `recorrencias` | — |
| Escala por função | Sim [C3] | Sim — `src/app/(app)/lider/escalar/` | — |
| Escala automática | Sugere membros e músicas [HV] 211 | Parcial — sugere pessoas para as vagas: `src/app/(app)/lider/escalar/acoes.ts`; músicas não | — |
| Rascunho e publicação | Sim [HV] 4.5.0 | Sim — `statusEscala` "rascunho"/"publicada" em `src/db/schema.ts` | — |
| Confirmação e check-in | Confirmação [C3] | Sim, com check-in — `src/app/(app)/agenda/`, `src/app/(app)/inicio/RespostaEscala.tsx` | — |
| Troca de escala | Não encontrado | Sim — `src/app/(app)/agenda/trocas/`, `src/app/(app)/lider/escalar/TrocasParaAprovar.tsx` | — |
| Conflito de escala | Sim [HV] 4.6 | Não encontrado no código | — |
| Indisponibilidade | Sim, com repetição [HV] 4.6 | Folga por período, sem repetição — `src/app/(app)/folgas/`, tabela `indisponibilidades` | — |
| Faltas | Sim [HV] 4.2.3 | Presença pelo check-in — `src/lib/indicadores/calculo.ts` (`taxaPresenca`) | — |
| Repertório do culto | Músicas da escala [C3] | Sim — `src/app/(app)/escalas/[eventoId]/[ministerioId]/repertorio/` (título, artista, tom, links, observação) | 077 links dinâmicos; 078 sugestão ao digitar |
| Biblioteca de músicas do ministério | Sim [C5] | Não — a música vive só no culto (`repertorio_itens` ligado à escala em `src/db/schema-repertorio.ts`) | 078 sugere ao digitar (não é biblioteca) |
| Versões, BPM, classificação | Sim [C6] | Não — só tom em `src/db/schema-repertorio.ts` | — |
| Cifra, letra, áudio, vídeo | Links [AS] | Links Spotify, Deezer, Cifra Club — `src/db/schema-repertorio.ts` | 077 (YouTube e outros) |
| Player | Não encontrado | Sim — `src/app/(app)/escalas/[eventoId]/[ministerioId]/repertorio/Player.tsx` | — |
| Troca de tom no culto | Sim [HV] 4.5.0 | Sim — campo `tom` por culto em `src/db/schema-repertorio.ts` | — |
| Metrônomo | Sim [HV] 215 | Não | — |
| Roteiro do culto | Sim [HV] 4.2.0 | Não | 079 passagens bíblicas (parte do roteiro) |
| Ensaio | Texto na escala [C2] | Não | — |
| Chat | Do ministério [C7] | Do culto, com marca de aviso — `src/app/(app)/chat/`, tabela `mensagens` (campo `aviso`) | — |
| Aviso no celular | WhatsApp [HV] 210 | Push — `src/lib/push/` | — |
| Agenda do celular | Google Agenda [HV] 4.5.2 | Arquivo de calendário (ICS) — `src/app/(app)/agenda/ics/` | — |
| Compartilhar no WhatsApp | Escala como imagem ou texto [HV] 215 | Repertório e convite como texto — `repertorio/page.tsx` (`linkWhatsAppTexto`), `src/app/(app)/lider/equipe/CompartilharConvite.tsx` | — |
| Relatórios | Grade função × culto e frequência [C9], [C10] | Painel com confirmação, presença, vagas e escalas por voluntário — `src/app/(app)/painel/`, `src/lib/indicadores/` | — |
| Reconhecimento / pontos | Não encontrado | Sim — `src/app/(app)/reconhecimento/` | — |
| Aniversariantes | Sim [C1] | Não — `usuarios` não tem data de nascimento (`src/db/schema.ts`) | — |
| Instrumentos no perfil | Sim [C4] | Funções por membro — `membroFuncoes` em `src/db/schema.ts` | — |
| Holyrics | Sim [HV] 210 | Não | — |
| Lixeira | Sim [HV] 215 | Não | — |
| Offline | Não encontrado | Parcial — o service worker guarda só arquivos fixos (`public/sw.js`) | — |
| Preço | Pago por plano [AS] | Grátis (README.md) | — |

## 5. Proposta V2

Cada item diz o ganho para o louvor, o esforço (P = até 1 dia, M = 2 a 4 dias, G = 1 semana ou mais) e de que ele depende. Os itens 075–079 da fila já estão previstos e não entram aqui.

### V2 núcleo

1. **Biblioteca de músicas do ministério.**
   - Valor: o líder cadastra a música uma vez (tom, BPM, links, observação) e só escolhe da lista ao montar o culto. Acaba a digitação repetida.
   - Esforço: G.
   - Depende de: 077 e 078 integradas (os links e a sugestão passam a usar a biblioteca).
2. **Relatório de função do louvor.**
   - Valor: o líder vê quem tocou cada instrumento em cada culto do mês e reveza melhor a equipe.
   - Esforço: M.
   - Depende de: nada novo; usa as escalas e funções que já existem.
3. **Ensaio e roteiro na escala.**
   - Valor: a equipe sabe a hora do ensaio e a ordem do culto (abertura, músicas, palavra, ceia) num só lugar.
   - Esforço: M.
   - Depende de: 079 (as passagens bíblicas entram como um momento do roteiro).
4. **Folga que se repete.**
   - Valor: o músico marca "não posso às quartas" uma vez, e a escala respeita sempre.
   - Esforço: M.
   - Depende de: tela de folgas atual.
5. **Escala como imagem para o WhatsApp.**
   - Valor: o líder manda a escala do mês pronta no grupo, sem montar à mão.
   - Esforço: P.
   - Depende de: nada novo.

### Depois

6. **Aviso de conflito.** Avisar quando a mesma pessoa está em dois ministérios no mesmo culto. Esforço: P. Depende de: nada novo.
7. **Músicas sugeridas pelo histórico.** Sugerir músicas que o ministério toca e não toca há tempos. Esforço: M. Depende de: item 1.
8. **Versões, classificação e BPM da música.** Guardar a versão de cada cantor e o tipo (louvor, adoração). Esforço: P. Depende de: item 1.
9. **Aniversariantes do mês.** Mostrar na tela inicial. Esforço: P. Depende de: pedir a data de nascimento, com aceite (LGPD).
10. **Metrônomo no repertório.** Tocar o BPM da música para o baterista. Esforço: P. Depende de: item 8.

## 6. Riscos e limites

- **Direitos autorais de cifra e letra.** O Servio deve guardar só o link (como o LouveApp faz). Copiar cifra ou letra para dentro do app exige licença da editora. Recomendo não fazer.
- **APIs pagas ou com chave.** Capa do álbum e busca de música vêm de serviços externos (Spotify, Deezer). Alguns pedem chave e têm limite de uso. A biblioteca deve funcionar só com texto, e a capa é um extra.
- **Uso offline num app web (PWA).** Hoje o Servio guarda só arquivos fixos. Ver a escala e o repertório sem internet exige guardar os dados no aparelho e definir quando eles ficam velhos. É trabalho G e não entra no núcleo.
- **WhatsApp.** Mandar mensagem automática pelo WhatsApp exige a API paga da Meta. O item 5 usa só o botão "compartilhar" do celular, sem custo.
- **Holyrics.** A conexão depende de uma API do Holyrics que não consultei. Fica fora da V2.
- **Dados pessoais.** Aniversário é dado pessoal. Entra só com aceite e com opção de esconder.

## 7. Fontes consultadas / não acessadas

Consultadas em 28/11/2026.

**Acessadas**

- [AS] App Store Brasil, ficha do LouveApp: https://apps.apple.com/br/app/louveapp/id1559225879 — o id abre o LouveApp, sem divergência.
- [AS] Dados da mesma ficha pela busca oficial da Apple (versão 216 de 03/11/2026, nota 4,98, 14.052 avaliações): https://itunes.apple.com/lookup?id=1559225879&country=br
- [HV] Histórico de versões: https://apps.apple.com/br/app/louveapp/id1559225879?see-all=version-history — as versões 4.x e 210–216 vão de junho/2025 a novembro/2026. A página não mostra o ano de algumas datas.
- [GP] Busca na Google Play ("LouveApp - Ministérios", com.gilljunior.louve_app, nota 5,0, cerca de 31,5 mil avaliações, 100 mil+ downloads): https://play.google.com/store/search?q=louveapp&c=apps&hl=pt_BR
- Capturas de tela do iPhone (lidas uma a uma):
  - [C1] Início: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/31/49/9e/31499e18-e390-923a-9a29-2161f9497dec/3e4d0082-a428-416a-aa18-da6c41b533c0_1.png/392x696bb.png
  - [C2] Escalas: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/d6/23/e3/d623e385-55f7-3575-59f6-d056d1b22b06/9d94371c-94e5-4031-a8ee-39e8766fa02b_2.png/392x696bb.png
  - [C3] Escala: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/2d/96/78/2d967899-c03e-1fa5-b8fb-5124e70552d7/fad326af-9777-4f56-85df-9725261ac8b6_3.png/392x696bb.png
  - [C4] Perfil: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/7f/aa/ea/7faaea8e-909f-7c67-4a74-631865bab8cc/12115686-1fd0-4964-8191-9d42008112ce_4.png/392x696bb.png
  - [C5] Repertório: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/4d/01/51/4d0151e5-fc35-677a-36de-fff13aa46e1f/101a69d4-ce0d-4418-91fa-8f2cd22b9803_5.png/392x696bb.png
  - [C6] Música: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/8a/5e/55/8a5e552d-8a82-239a-e418-89b64ea16f86/f1e74ca3-b127-44c5-ad5c-9556274b0706_6.png/392x696bb.png
  - [C7] Mensagens: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/38/5e/07/385e0796-527c-0d45-9331-e7b6e272277d/e4eb30ee-c902-4d4e-b5b7-ecf3f55977b4_7.png/392x696bb.png
  - [C8] Ministério: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/4c/a8/38/4ca83834-93fc-d674-d3e2-b0ed37adbe07/c5bb216f-dbcc-4e0b-8ef6-f12c57fff74f_8.png/392x696bb.png
  - [C9] Relatório de função: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/a0/09/8d/a0098d1a-6fb6-54f1-226d-f39f3b84f629/449f7ce9-79de-431b-ab14-3fb17f781840_9.png/392x696bb.png
  - [C10] Relatório de frequência: https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/a0/52/08/a05208e0-b50c-209a-315f-fe4c882eeb0b/ef46d63e-73e8-428c-a6ae-150fd0424c4b_10.png/392x696bb.png

**Não acessadas (ou sem conteúdo útil)**

- https://louveapp.com — abriu, mas o texto depende de JavaScript e veio vazio.
- https://louveapp.com/documents/terms — erro 404 (link citado na App Store).
- https://play.google.com/store/apps/details?id=com.gilljunior.louve_app&hl=pt_BR — abriu sem a ficha (página depende de JavaScript).
- Tutoriais em vídeo (YouTube) — a busca na web não achou tutorial público do LouveApp.
