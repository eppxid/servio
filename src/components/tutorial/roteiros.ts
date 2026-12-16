import type { Passo, Roteiro } from "./tipos";

const p = (rota: string, titulo: string, texto: string, alvo?: string): Passo => ({ rota, alvo, titulo, texto });

// Resumo do voluntário dentro do roteiro do líder: texto próprio e curto.
const RESUMO_VOLUNTARIO: Passo[] = [
  p("/inicio", "Início", "Toque em Início para ver a sua próxima escala. Lá você confirma ou recusa.", "aba-inicio"),
  p("/agenda", "Agenda", "Os dias com escala ficam marcados. Toque num dia para ver os detalhes ou pedir troca.", "aba-agenda"),
  p("/folgas", "Folgas", "Marque aqui os dias em que você não pode servir.", "aba-folgas"),
  p("/perfil", "Perfil", "Escolha onde quer servir, ligue os avisos e veja os seus pontos.", "aba-perfil"),
];

const LIDER_EQUIPE: Passo = p("/lider/equipe", "Equipe", "Aqui você cuida das pessoas do ministério: pedidos, membros e funções.", "aba-equipe");
const LIDER_MINISTERIO: Passo = p("/lider/equipe", "Ministério", "Se você lidera mais de um ministério, toque no nome dele no topo para trocar.", "equipe-ministerio");
const LIDER_FUNCOES: Passo = p("/lider/equipe?aba=funcoes", "Funções do ministério", "Cada ministério tem as suas funções, como Projeção ou Transmissão. Veja e mude a lista na aba Funções.", "equipe-funcoes");
const LIDER_CONVITE: Passo = p("/lider/equipe?aba=membros", "Convidar pessoas", "Escreva o nome da pessoa e toque em Gerar convite. Envie o link pelo WhatsApp. O link vale 14 dias.", "equipe-convite");
const LIDER_PEDIDOS: Passo = p("/lider/equipe?aba=pedidos", "Pedidos de entrada", "Os pedidos de entrada aparecem aqui. Toque em Aprovar tudo ou escolha as funções uma a uma.", "equipe-pedidos");
const LIDER_CULTOS: Passo = p("/lider/cultos", "Cultos", "Aqui você vê os cultos do mês e as vagas de cada um.", "aba-cultos");
const LIDER_CULTOS_CAL: Passo = p("/lider/cultos", "Cores das pílulas", "Cada culto tem uma pílula por ministério. Verde é vaga cheia, amarelo é falta gente e cinza é sem vagas.", "cultos-calendario");
const LIDER_CULTOS_TIPOS: Passo = p("/lider/cultos", "Tipos de culto", "Toque em Tipos de culto para mudar as vagas. A mudança vale para os cultos futuros sem escala publicada.", "cultos-tipos");
const LIDER_TIPOS_LISTA: Passo = p("/lider/tipos", "Lista de tipos", "Cada tipo tem nome, dia, hora e vagas por função. Mude aqui o que o culto precisa.", "tipos-lista");

const ADMIN_MINISTERIOS: Passo = p("/lider/equipe?aba=ministerios", "Ministérios da igreja", "Toque em Criar ministério para criar um. Toque no nome de um ministério, escolha a pessoa e o papel Líder e toque em Definir papel.", "equipe-ministerios-admin");
const ADMIN_INCLUIR: Passo = p("/lider/equipe?aba=membros", "Incluir pessoa", "Inclua aqui quem já tem cadastro no app. Ela entra no ministério sem usar o convite.", "equipe-incluir");
const ADMIN_CULTO_NOVO: Passo = p("/lider/cultos", "Culto avulso", "Toque em Novo culto para criar um culto fora dos tipos cadastrados.", "cultos-novo");
const LIDER_MUSICAS: Passo = p("/lider/musicas", "Músicas", "Cadastre aqui as músicas do ministério. Depois escolha as músicas de cada culto no Repertório.", "aba-musicas");
const ADMIN_CULTO_FORM: Passo = p("/eventos/novo", "Dados do culto", "Defina o título, a data e as vagas. Com Repetir toda semana, o título vira o nome do tipo de culto.", "novo-culto-form");

const ESCALA_E_PAINEL: Passo[] = [
  p("/lider/escalar", "Escalar", "Escolha o ministério e o mês. Aqui você monta a escala.", "aba-escalar"),
  p("/lider/escalar", "Sugerir escala", "Toque em Sugerir escala do mês. O app preenche só as vagas vazias e mostra um resumo. Toque em Desfazer para voltar.", "escalar-sugerir"),
  p("/lider/escalar", "Publicar o mês", "Revise cada culto. Depois toque em Publicar mês e em Publicar e avisar para avisar a equipe.", "escalar-publicar"),
  p("/lider/escalar", "Trocas", "Os pedidos de troca aparecem aqui. Toque em Aprovar ou Recusar.", "escalar-trocas"),
  p("/painel", "Painel", "Veja a presença, as escalas por voluntário e as vagas abertas.", "aba-painel"),
  p("/painel", "Resumo do painel", "Os números mostram como está a sua equipe no mês.", "painel-resumo"),
  p("/painel", "Baixar CSV", "Toque no botão de CSV para baixar os dados do painel.", "painel-csv"),
];

const FIM_LIDER: Passo = p("/painel", "Pronto!", "Você viu o essencial do modo líder. Para ver este tutorial de novo, toque em Ver o tutorial de novo no Perfil.");

const INICIO_LIDER: Passo = p("/inicio", "Bem-vindo, líder", "Este tutorial mostra o seu modo voluntário e o modo líder. Toque em Seguir para começar.");
const MODO_LIDER: Passo = p("/inicio", "Modo líder", "Toque na chave Líder para trocar de modo. O app lembra a sua escolha.", "modo-lider");

const LIDER: Roteiro = [
  INICIO_LIDER,
  ...RESUMO_VOLUNTARIO,
  MODO_LIDER,
  LIDER_EQUIPE,
  LIDER_MINISTERIO,
  LIDER_FUNCOES,
  LIDER_CONVITE,
  LIDER_PEDIDOS,
  LIDER_CULTOS,
  LIDER_CULTOS_CAL,
  LIDER_CULTOS_TIPOS,
  LIDER_TIPOS_LISTA,
  LIDER_MUSICAS,
  ...ESCALA_E_PAINEL,
  FIM_LIDER,
];

const ADMIN: Roteiro = [
  INICIO_LIDER,
  ...RESUMO_VOLUNTARIO,
  MODO_LIDER,
  LIDER_EQUIPE,
  ADMIN_MINISTERIOS,
  LIDER_MINISTERIO,
  LIDER_FUNCOES,
  ADMIN_INCLUIR,
  LIDER_CONVITE,
  LIDER_PEDIDOS,
  LIDER_CULTOS,
  LIDER_CULTOS_CAL,
  ADMIN_CULTO_NOVO,
  LIDER_CULTOS_TIPOS,
  LIDER_TIPOS_LISTA,
  ADMIN_CULTO_FORM,
  LIDER_MUSICAS,
  ...ESCALA_E_PAINEL,
  FIM_LIDER,
];

const VOLUNTARIO: Roteiro = [
  p("/inicio", "Bem-vindo ao Servio", "Este tutorial mostra onde fica cada coisa. Toque em Seguir para começar."),
  p("/inicio", "Abas do app", "Use as abas de baixo para ir entre Início, Agenda, Folgas e Perfil.", "aba-inicio"),
  p("/inicio", "Sua próxima escala", "A sua próxima escala aparece aqui, com dia, hora, função e colegas.", "inicio-escala"),
  p("/inicio", "Confirmar presença", "Toque em Confirmar presença. Se não puder, toque em Recusar o mais cedo possível. Recusar com menos de 48 h tira pontos.", "inicio-confirmar"),
  p("/agenda", "Agenda e troca", "Toque num dia marcado para ver os detalhes. Toque em Pedir troca para outra pessoa assumir.", "agenda-calendario"),
  p("/agenda", "Calendário do celular", "Toque em Calendário do celular e em Gerar link do calendário. Toque em Revogar link para cancelar.", "agenda-celular"),
  p("/folgas", "Marcar folga", "Toque no dia em que não pode servir e toque em Marcar folga. Para um período, escreva o último dia em Até.", "folgas-calendario"),
  p("/folgas", "Folga toda semana", "Marque os dias da semana em que você nunca pode servir. Toque em Salvar.", "folgas-semanais"),
  p("/perfil", "Onde quero servir", "Escolha os ministérios e as funções em que quer servir. Você pode mudar quando quiser.", "perfil-servir"),
  p("/perfil", "Avisos do celular", "Ligue os avisos para receber lembretes das suas escalas. No iPhone, instale o app antes.", "perfil-avisos"),
  p("/perfil", "Reconhecimento", "Confirmar a escala dá 10 pontos e fazer check-in dá 5. Veja aqui os seus pontos, medalhas e o ranking do mês.", "perfil-reconhecimento"),
  p("/perfil", "Pronto!", "Você já sabe o essencial. Para ver este tutorial de novo, toque em Ver o tutorial de novo aqui no Perfil."),
];

export const ROTEIROS: Record<"admin" | "lider" | "voluntario", Roteiro> = {
  admin: ADMIN,
  lider: LIDER,
  voluntario: VOLUNTARIO,
};
