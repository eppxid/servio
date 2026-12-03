/** O assistente de 1º acesso fica em /lider/configurar: o tutorial espera a próxima tela. */
export function deveAbrirSozinho({ pendente, concluido, caminho }: { pendente: boolean; concluido: boolean; caminho: string }): boolean {
  return pendente && !concluido && !caminho.startsWith("/lider/configurar");
}
