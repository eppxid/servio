"use client";

import { abrirTutorial } from "./Tutorial";

export function BotaoVerTutorial() {
  return (
    <button type="button" className="card row" style={{ minHeight: 0, width: "100%", textAlign: "left", font: "inherit", color: "inherit" }} onClick={() => abrirTutorial()}>
      <span className="row__tx">
        <b>Ver o tutorial de novo</b>
        <span>Passo a passo do app</span>
      </span>
    </button>
  );
}
