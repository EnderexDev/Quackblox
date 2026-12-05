// The frame's texts: the top bar, the multi's pill, the icon rail, the dock of open Roblox windows,
// the window's own buttons.
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // Top bar
  multiOn: "Multi ligado",
  multiOnTitle: "Cada Roblox aberto pelo Quackblox ou pelo site abre ao lado dos outros",
  multiWaitTitle: "Um Roblox aberto antes do Quackblox está segurando a trava",
  multiClosing: "Fechando o Roblox aberto...",
  multiStuck: "Não consegui fechar o que trava o multi",
  multiBlocked: "Um Roblox aberto está travando o multi",
  closeNow: "Fechar agora",
  // Quackblox Dev leaves the lock to the official app (multi.rs): on while an official Quackblox
  // runs, off otherwise; never a button.
  multiOfficialOn: "Multi ligado pelo Quackblox oficial",
  multiOfficialOnTitle: "Esta é a versão Dev: o multi é do Quackblox oficial, que está aberto. Cada Roblox abre ao lado dos outros",
  multiOfficialOff: "Abre o Quackblox oficial pra ter o multi",
  multiOfficialOffTitle: "Esta é a versão Dev: quem liga o multi é o Quackblox oficial, e ele está fechado. Sem ele, abre uma conta por vez",

  // Open clients (the line on each card, the windows bar)
  gridTitle: "Põe todas as janelas do Roblox lado a lado, no monitor da principal",
  minimizeOthersTitle: "Minimiza todas as janelas do Roblox menos a principal (Ctrl+Shift+0)",

  // Live screens (camera wall) and prints
  screens: "Telas",
  screensTitle: "Ver a tela de cada conta ao vivo (só olhar)",

  // Phase 6: per account (mute, restart, window place, nickname and color)
  applyPlacesTitle: "Leva cada janela com lugar salvo de volta pra ele",

  // Closing many at once
  closeAll: "Fechar todas",
  closeAllTitle: "Fecha todos os Roblox que o Quackblox abriu (os de fora ficam)",
  closeConfirm: "Clica de novo pra fechar",

  // Command palette (Ctrl+K)
  paletteButton: "Comandos (Ctrl+K)",

  // The frame: the icon rail, the screens, the dock of open Roblox windows
  screenPlay: "Jogar",
  screenGroups: "Grupos e perfis",
  screenWatch: "Vigia",
  screenHours: "Horas",
  screenSettings: "Ajustes",
  railLabel: "Telas do Quackblox",
  dockLabel: "Roblox abertos",
  dockCount: (n: number) => `${n} Roblox ${n === 1 ? "aberto" : "abertos"}`,
  dockFocus: (name: string) => `Trazer a janela de ${name} pra frente`,
  dockGrid: "Grade",
  dockMinimize: "Minimizar outras",

  // The window's own buttons (WindowControls.tsx, from the kit, which names its keys this way)
  Minimize: "Minimizar",
  Maximize: "Maximizar",
  Restore: "Restaurar",
  Close: "Fechar",
};

export const en: typeof pt = {
  // Top bar
  multiOn: "Multi on",
  multiOnTitle: "Every Roblox opened by Quackblox or by the website opens next to the others",
  multiWaitTitle: "A Roblox opened before Quackblox is holding the lock",
  multiClosing: "Closing the open Roblox...",
  multiStuck: "Couldn't close what is blocking the multi",
  multiBlocked: "An open Roblox is blocking the multi",
  closeNow: "Close now",
  multiOfficialOn: "Multi on through official Quackblox",
  multiOfficialOnTitle: "This is the Dev version: the multi belongs to the official Quackblox, which is open. Every Roblox opens next to the others",
  multiOfficialOff: "Open the official Quackblox for the multi",
  multiOfficialOffTitle: "This is the Dev version: the official Quackblox turns the multi on, and it is closed. Without it, open one account at a time",

  // Open clients (the line on each card, the windows bar)
  gridTitle: "Puts every Roblox window side by side, on the main one's monitor",
  minimizeOthersTitle: "Minimizes every Roblox window except the main one (Ctrl+Shift+0)",

  // Live screens (camera wall) and prints
  screens: "Screens",
  screensTitle: "See each account's screen live (look only)",

  // Phase 6: per account (mute, restart, window place, nickname and color)
  applyPlacesTitle: "Moves each window with a saved place back to it",

  // Closing many at once
  closeAll: "Close all",
  closeAllTitle: "Closes every Roblox Quackblox opened (the others stay)",
  closeConfirm: "Click again to close",

  // Command palette (Ctrl+K)
  paletteButton: "Commands (Ctrl+K)",

  // The frame: the icon rail, the screens, the dock of open Roblox windows
  screenPlay: "Play",
  screenGroups: "Groups and profiles",
  screenWatch: "Watch",
  screenHours: "Hours",
  screenSettings: "Settings",
  railLabel: "Quackblox screens",
  dockLabel: "Open Roblox",
  dockCount: (n) => `${n} Roblox open`,
  dockFocus: (name) => `Bring the window of ${name} forward`,
  dockGrid: "Grid",
  dockMinimize: "Minimize others",

  // The window's own buttons (WindowControls.tsx, from the kit, which names its keys this way)
  Minimize: "Minimize",
  Maximize: "Maximize",
  Restore: "Restore",
  Close: "Close",
};
