export type Passo = {
  /** Caminho com query, ex.: "/lider/equipe?aba=funcoes". */
  rota: string;
  /** Valor do data-tour do elemento. Sem alvo = cartão no centro da tela. */
  alvo?: string;
  titulo: string;
  texto: string;
};
export type Roteiro = Passo[];
