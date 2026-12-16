import { VERSOES } from "@/lib/passagens/biblia";
import { CATEGORIAS, MAX_OBSERVACAO } from "@/lib/passagens/nucleo";

export interface ValoresPassagem {
  id: number;
  categoria: string;
  referencia: string;
  versao: string | null;
  observacao: string | null;
}

/** Formulário de inclusão (sem `valores`) e de edição (com `valores`). Sem `id` fixo nos campos. */
export function FormPassagem({
  acao,
  eventoId,
  rotulo,
  valores,
}: {
  acao: (f: FormData) => Promise<void>;
  eventoId: number;
  rotulo: string;
  valores?: ValoresPassagem;
}) {
  return (
    <form action={acao} className="space-y-2">
      <input type="hidden" name="evento" value={eventoId} />
      {valores && <input type="hidden" name="item" value={valores.id} />}
      <label className="rotulo">
        <span className="text-ink font-semibold">Categoria</span>
        <select name="categoria" defaultValue={valores?.categoria} className="campo">
          {CATEGORIAS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="rotulo col-span-2">
          <span className="text-ink font-semibold">Referência</span>
          <input
            name="referencia"
            defaultValue={valores?.referencia}
            placeholder="Lucas 21:1-3"
            required
            maxLength={100}
            autoComplete="off"
            className="campo"
          />
        </label>
        <label className="rotulo">
          <span className="text-ink font-semibold">Versão</span>
          <select name="versao" defaultValue={valores?.versao ?? ""} className="campo">
            <option value="">—</option>
            {VERSOES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="rotulo">
        <span className="text-ink font-semibold">Observação</span>
        <input
          name="observacao"
          defaultValue={valores?.observacao ?? ""}
          maxLength={MAX_OBSERVACAO}
          autoComplete="off"
          className="campo"
        />
      </label>
      <button className="btn btn--primary btn--block">{rotulo}</button>
    </form>
  );
}
