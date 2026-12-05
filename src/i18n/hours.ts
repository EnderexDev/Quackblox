// The Hours screen's texts.
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // Hours chart
  chartDays: "Por dia",
  chartWeeks: "Por semana",
  chartAll: "Todas as contas",
  chartEmpty: "Ainda sem horas por dia: o gráfico começa a contar a partir desta versão.",
  chartWeekOf: (day: string) => `Semana de ${day}`,
  chartLabel: (span: string) => `Horas jogadas ${span}`,

  // Hours played
  hoursTitle: "Horas",
  hoursTitleDim: "jogadas",
  statsHint: (since: string) => `Desde ${since}, só o tempo dentro de um jogo`,
  statsEmpty: "Nenhuma hora contada ainda. Conta o tempo de quem entra pelo Quackblox.",
  statsReset: "Zerar",
  statsResetConfirm: "Clica de novo pra zerar",
  hoursToday: "Hoje",
  hoursWeek: "Esta semana",
  hoursSince: "Contando desde",
  statsOthers: (n: number) => `+${n} ${n === 1 ? "jogo" : "jogos"}`,
  hours: (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`),
};

export const en: typeof pt = {
  // Hours chart
  chartDays: "Per day",
  chartWeeks: "Per week",
  chartAll: "All accounts",
  chartEmpty: "No hours per day yet: the chart counts from this version on.",
  chartWeekOf: (day) => `Week of ${day}`,
  chartLabel: (span) => `Hours played ${span}`,

  // Hours played
  hoursTitle: "Hours",
  hoursTitleDim: "played",
  statsHint: (since) => `Since ${since}, only the time inside a game`,
  statsEmpty: "No hours counted yet. It counts the time of whoever joins through Quackblox.",
  statsReset: "Reset",
  statsResetConfirm: "Click again to reset",
  hoursToday: "Today",
  hoursWeek: "This week",
  hoursSince: "Counting since",
  statsOthers: (n) => `+${n} ${n === 1 ? "game" : "games"}`,
  hours: (s) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toLocaleString("en", { maximumFractionDigits: 1 })} h`),
};
