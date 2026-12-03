"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendario, type DiaDoCalendario } from "@/components/app/Calendario";
import { FolhaInferior } from "@/components/app/FolhaInferior";
import { hojeIso, nomeDoDia } from "@/components/app/calendario-grade";
import { desmarcarFolga, marcarFolga } from "./acoes";

/**
 * Toque no dia abre a folha para marcar (com período opcional) ou desmarcar a folga.
 * A folga semanal não se desmarca por aqui: a folha só aponta para "Folga toda semana".
 */
export function CalendarioFolgas({
  folgas,
  avulsas,
  diasSemana,
  rotulosSemana,
}: {
  /** Todos os dias de folga (períodos e semanais), para pintar o calendário. */
  folgas: string[];
  /** Só os dias vindos de períodos: são os que o botão desmarca. */
  avulsas: string[];
  diasSemana: number[];
  /** "toda quarta"… na ordem domingo a sábado. */
  rotulosSemana: string[];
}) {
  const [dia, setDia] = useState<string | null>(null);
  // Cada ação recarrega a página com dados novos: fecha a folha.
  useEffect(() => setDia(null), [folgas]);
  const dias = useMemo(() => {
    const mapa: Record<string, DiaDoCalendario> = {};
    for (const f of folgas) mapa[f] = { tipo: "folga" };
    return mapa;
  }, [folgas]);
  const avulsa = dia ? avulsas.includes(dia) : false;
  // Dia passado não conta: a folga semanal só aparece de hoje em diante.
  const diaSemana = dia && dia >= hojeIso() ? new Date(`${dia}T12:00:00Z`).getUTCDay() : -1;
  const semanal = diasSemana.includes(diaSemana);
  const marcada = avulsa || semanal;

  return (
    <>
      <Calendario
        tour="folgas-calendario"
        dias={dias}
        selecionado={dia}
        aoEscolherDia={setDia}
        legenda={
          <span>
            <i className="off" /> Folga · toque no dia para marcar ou desmarcar
          </span>
        }
      />
      <FolhaInferior
        aberta={dia !== null}
        aoFechar={() => setDia(null)}
        titulo={dia ? (marcada ? `Folga em ${nomeDoDia(dia)}` : `Folga em ${nomeDoDia(dia)}?`) : "Folga"}
        descricao="O líder não escala você nos dias de folga."
      >
        {semanal && (
          <p className="muted" style={{ padding: "0 12px 8px" }}>
            Folga {rotulosSemana[diaSemana]}: altere em Folga toda semana
          </p>
        )}
        {dia && (
          <form
            key={dia}
            action={avulsa ? desmarcarFolga : marcarFolga}
            className="space-y-3"
            style={{ padding: "0 12px 4px" }}
          >
            <input type="hidden" name="dia" value={dia} />
            {!avulsa && (
              // Num dia de folga semanal só faz sentido marcar um período que começa nele.
              <label className="rotulo">
                {semanal ? "Até (para um período que começa neste dia)" : "Até (opcional, para um período)"}
                <input name="ate" type="date" min={dia} required={semanal} className="campo" />
              </label>
            )}
            <button type="submit" className="tbtn tbtn--p" style={{ width: "100%" }}>
              {avulsa ? "Remover folga" : semanal ? "Marcar período" : "Marcar folga"}
            </button>
          </form>
        )}
      </FolhaInferior>
    </>
  );
}
