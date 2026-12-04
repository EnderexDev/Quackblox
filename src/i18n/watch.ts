// The Watch screen's texts: the vigia, the drop history, the error code lookup.
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // Notices
  loginsExpired: (names: string) => `Login expirado: ${names}`,
  loginsFine: "Todos os logins salvos estão valendo",

  // The watch (rejoin, notices, logins)
  watchTitle: "Vigia",
  watchTitleDim: "das contas",
  vigiaHint: "O que fazer quando uma conta cai. Fechar a janela do Roblox nunca conta como queda.",
  vigiaNotices: "Avisos",
  vigiaLogins: "Logins",
  vigiaMemory: "Memória",
  alertWindows: "Avisar no Windows quando uma conta cai",
  alertWindowsHint: "Sai como notificação do próprio Windows.",
  alertDiscord: "Avisar também num canal do Discord",
  alertDiscordTitle: "Manda o aviso de queda pra um webhook do Discord. Só vai o nome da conta, o que houve e o código; nunca o login.",
  webhookPlaceholder: "https://discord.com/api/webhooks/...",
  webhookSave: "Salvar",
  webhookSaved: "Webhook salvo",
  test: "Testar",
  testSent: "Aviso de teste enviado",
  loginCheck: "Conferir os logins a cada 30 min",
  loginCheckTitle: "Pergunta ao Roblox se cada login salvo ainda vale e avisa assim que um expirar. O Roblox não diz antes quando vai expirar.",
  checkNow: "Conferir agora",
  checking2: "Conferindo...",

  // Memory notice (in the watch block)
  ramLimit: "Avisar quando um Roblox passar de",
  ramLimitTitle: "Se a memória de um Roblox ficar acima disso por um minuto, o Quackblox avisa (no Windows, no Discord se ligado, e no celular).",
  ramReopen: "E abrir ele de novo no mesmo jogo",
  ramReopenHint: "Fecha esse Roblox e abre de novo no jogo em que ele estava.",
  ramLimitInvalid: "O limite vai de 500 a 32768 MB",

  // Drop history
  historyTitle: "Histórico de quedas",
  historyHint: "Cada queda, fechamento sozinho e entrada que falhou, com a hora e o código do Roblox.",
  historyEmpty: "Nenhuma queda guardada.",
  historyAll: "Todas as contas",
  historyClear: "Apagar",
  historyClearConfirm: "Clica de novo pra apagar",
  historyWeek: (n: number) => `${n} ${n === 1 ? "queda" : "quedas"} nos últimos 7 dias`,
  historyMore: (n: number) => `Mais ${n}`,
  dropCrashed: "O Roblox fechou sozinho",
  dropJoinFailed: "Não conseguiu entrar no jogo",
  dropNoCode: "Caiu, sem código no log",

  // Roblox's error codes (the translator, and the reason a client left)
  errorLookup: "Traduzir código de erro do Roblox",
  errorPlaceholder: "Código, ex.: 277",
};

export const en: typeof pt = {
  // Notices
  loginsExpired: (names) => `Login expired: ${names}`,
  loginsFine: "Every saved login still works",

  // The watch (rejoin, notices, logins)
  watchTitle: "Watch",
  watchTitleDim: "over the accounts",
  vigiaHint: "What to do when an account drops. Closing a Roblox window never counts as a drop.",
  vigiaNotices: "Notices",
  vigiaLogins: "Logins",
  vigiaMemory: "Memory",
  alertWindows: "Notify in Windows when an account drops",
  alertWindowsHint: "Shows as a Windows notification.",
  alertDiscord: "Also notify a Discord channel",
  alertDiscordTitle: "Sends the drop notice to a Discord webhook. Only the account's name, what happened and the code go; never the login.",
  webhookPlaceholder: "https://discord.com/api/webhooks/...",
  webhookSave: "Save",
  webhookSaved: "Webhook saved",
  test: "Test",
  testSent: "Test notice sent",
  loginCheck: "Check the logins every 30 min",
  loginCheckTitle: "Asks Roblox whether each saved login still works and tells you as soon as one expires. Roblox doesn't say beforehand when it will.",
  checkNow: "Check now",
  checking2: "Checking...",

  // Memory notice (in the watch block)
  ramLimit: "Tell me when a Roblox goes over",
  ramLimitTitle: "If a Roblox's memory stays above this for a minute, Quackblox tells you (in Windows, on Discord if on, and on the phone).",
  ramReopen: "And open it again in the same game",
  ramReopenHint: "Closes that Roblox and opens it again in the game it was in.",
  ramLimitInvalid: "The limit goes from 500 to 32768 MB",

  // Drop history
  historyTitle: "Drop history",
  historyHint: "Each drop, close by itself and failed join, with the time and Roblox's code.",
  historyEmpty: "No drop kept.",
  historyAll: "All accounts",
  historyClear: "Delete",
  historyClearConfirm: "Click again to delete",
  historyWeek: (n) => `${n} ${n === 1 ? "drop" : "drops"} in the last 7 days`,
  historyMore: (n) => `${n} more`,
  dropCrashed: "Roblox closed by itself",
  dropJoinFailed: "Couldn't get into the game",
  dropNoCode: "Dropped, no code in the log",

  // Roblox's error codes (the translator, and the reason a client left)
  errorLookup: "Translate a Roblox error code",
  errorPlaceholder: "Code, e.g. 277",
};
