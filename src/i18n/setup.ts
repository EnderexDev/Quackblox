// The installer's and the update window's texts (Setup.tsx).
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // Installer and update window (Setup.tsx)
  setupInstalled: "Quackblox instalado",
  setupUpdateFailed: "A atualização não foi",
  setupInstallFailed: "A instalação não foi",
  setupUpdatingTo: (v: string) => `Atualizando pro Quackblox ${v}`,
  setupLookingForVersion: "Procurando a versão nova…",
  setupDownloading: "Baixando…",
  setupDownloadingPercent: (p: number) => `Baixando… ${p}%`,
  setupInstallingUpdate: "Instalando. O Quackblox abre de novo sozinho.",
  setupInstalling: "Instalando…",
  setupDone: "Várias contas, um pato só.",
  setupAskingGitHub: "Perguntando pro GitHub…",
  setupOverExisting: (v: string) => `O Quackblox ${v} por cima do que já está nesta pasta. Tuas contas e configurações ficam.`,
  setupPitch: "Várias contas do Roblox abertas ao mesmo tempo.",
  setupUpdateTitle: "Atualização do Quackblox",
  setupInstallTitle: "Instalar o Quackblox",
  change: "Alterar…",
  desktopShortcut: "Atalho na área de trabalho",
  install: "Instalar",
  openQuackblox: "Abrir o Quackblox",
  tryAgain: "Tentar de novo",
};

export const en: typeof pt = {
  // Installer and update window (Setup.tsx)
  setupInstalled: "Quackblox installed",
  setupUpdateFailed: "The update failed",
  setupInstallFailed: "The install failed",
  setupUpdatingTo: (v) => `Updating to Quackblox ${v}`,
  setupLookingForVersion: "Looking for the new version…",
  setupDownloading: "Downloading…",
  setupDownloadingPercent: (p) => `Downloading… ${p}%`,
  setupInstallingUpdate: "Installing. Quackblox opens again on its own.",
  setupInstalling: "Installing…",
  setupDone: "Many accounts, one duck.",
  setupAskingGitHub: "Asking GitHub…",
  setupOverExisting: (v) => `Quackblox ${v} over what is already in this folder. Your accounts and settings stay.`,
  setupPitch: "Many Roblox accounts open at the same time.",
  setupUpdateTitle: "Quackblox update",
  setupInstallTitle: "Install Quackblox",
  change: "Change…",
  desktopShortcut: "Desktop shortcut",
  install: "Install",
  openQuackblox: "Open Quackblox",
  tryAgain: "Try again",
};
