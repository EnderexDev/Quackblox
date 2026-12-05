// The Settings screen's texts: the phone page and Discord, carrying the accounts, the app's switches, the language, the version.
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // The screen's title
  settingsTitle: "Ajustes",
  settingsTitleDim: "do Quackblox",

  // Top bar
  languageLabel: "Idioma",

  // Phone and Discord
  extrasTitle: "Celular e Discord",
  extrasHint: "Tudo aqui vem desligado. Nada disso entrega o login de conta nenhuma.",
  phone: "Página do celular na rede de casa",
  phoneTitle: "Abre, fecha e troca o jogo das contas pelo celular, e mostra a tela de cada uma (só olhar). Só responde a aparelhos da rede de casa e do Tailscale.",
  phoneScan: "Escaneia com a câmera do celular, no mesmo Wi-Fi do PC. O link leva a chave do pareamento: não manda pra ninguém.",
  phoneLan: "Rede de casa",
  phoneTailscale: "Tailscale (fora de casa)",
  phoneTailscaleHint: "Pra usar fora de casa: Tailscale no PC e no celular, na mesma conta. Nenhuma porta do roteador abre.",
  phoneNoAddress: "Não achei o endereço do PC na rede de casa.",
  phoneFirewall: "Na primeira vez o Windows pergunta se libera o Quackblox na rede: libera em redes privadas.",
  phoneNewKey: "Trocar a chave",
  phoneNewKeyConfirm: "Trocar a chave? Todo celular pareado para de funcionar até escanear o QR novo.",
  phoneKeyChanged: "Chave trocada: escaneia o QR novo no celular",
  copyLink: "Copiar link",
  linkCopied: "Link copiado",
  richPresence: "Mostrar no Discord o jogo em que as contas estão",
  richPresenceTitle: "Aparece no teu perfil do Discord como \"Jogando Quackblox\", com o jogo e quantas contas estão nele. Nunca o nome das contas. Precisa do Discord aberto no PC.",

  // Carrying the accounts to another PC
  transferTitle: "Levar as contas pra outro PC",
  transferHint:
    "O login de cada conta só abre neste usuário do Windows. Pra levar pra outro PC, salva um arquivo trancado com uma senha tua e abre ele no Quackblox de lá. Vão junto apelidos, grupos, perfis, favoritos e a agenda (desligada).",
  transferWarn: "O arquivo tem o login de todas as contas: guarda num lugar só teu e apaga depois de usar.",
  transferPassword: "Senha do arquivo",
  transferPassword2: "Repete a senha",
  transferMismatch: "As senhas não batem",
  transferShort: "A senha precisa de pelo menos 8 letras",
  transferExport: "Salvar arquivo",
  transferImport: "Abrir arquivo",
  transferWorking: "Um momento...",
  transferSaved: (path: string) => `Contas salvas em ${path}`,
  transferDone: (added: number, updated: number) => `${added} ${added === 1 ? "conta nova" : "contas novas"}, ${updated} ${updated === 1 ? "atualizada" : "atualizadas"}`,

  // Footer
  startWithWindows: "Iniciar com o Windows",
  startWithWindowsHint: "Quando o Windows liga, o Quackblox abre na bandeja, sem a janela.",
  autoClose: "Fechar sozinho o Roblox que trava o multi",
  autoCloseTitle: "Quando um Roblox aberto antes do Quackblox trava o multi, ele é fechado sozinho",
  hotkeys: "Atalhos Ctrl+Shift",
  hotkeysTitle: "Ctrl+Shift+1 a 9 traz pra frente o Roblox da conta salva naquela posição; Ctrl+Shift+0 minimiza todas menos a principal",
  trayTitle: "Fechar a janela deixa o Quackblox na bandeja, com o multi ligado.",
  trayTitleDev: "Fechar a janela deixa o Quackblox Dev na bandeja. O multi fica com o Quackblox oficial.",
  updateTo: (v: string) => `Atualizar pro ${v}`,
  updateStarting: "Abrindo a atualização…",
  checking: "Procurando…",
  checkUpdate: "Procurar atualização",

  // The Settings screen
  settingsGeneral: "Geral",
  aboutTitle: "Sobre",
};

export const en: typeof pt = {
  // The screen's title
  settingsTitle: "Settings",
  settingsTitleDim: "for Quackblox",

  // Top bar
  languageLabel: "Language",

  // Phone and Discord
  extrasTitle: "Phone and Discord",
  extrasHint: "Everything here starts off. None of it hands out any account's login.",
  phone: "Phone page on the home network",
  phoneTitle: "Open, close and switch the accounts' game from the phone, and see each one's screen (look only). Answers only devices on the home network and on Tailscale.",
  phoneScan: "Scan it with the phone's camera, on the same Wi-Fi as the PC. The link carries the pairing key: don't send it to anyone.",
  phoneLan: "Home network",
  phoneTailscale: "Tailscale (away from home)",
  phoneTailscaleHint: "To use it away from home: Tailscale on the PC and on the phone, same account. No router port opens.",
  phoneNoAddress: "Couldn't find the PC's address on the home network.",
  phoneFirewall: "The first time, Windows asks whether to let Quackblox on the network: allow it on private networks.",
  phoneNewKey: "Change the key",
  phoneNewKeyConfirm: "Change the key? Every paired phone stops working until it scans the new QR.",
  phoneKeyChanged: "Key changed: scan the new QR on the phone",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  richPresence: "Show on Discord the game the accounts are in",
  richPresenceTitle: "Shows on your Discord profile as \"Playing Quackblox\", with the game and how many accounts are in it. Never the accounts' names. Needs Discord open on the PC.",

  // Carrying the accounts to another PC
  transferTitle: "Carry the accounts to another PC",
  transferHint:
    "Each account's login only opens for this Windows user. To carry them to another PC, save a file locked with a password of yours and open it in Quackblox there. Nicknames, groups, profiles, favorites and the schedule (turned off) go along.",
  transferWarn: "The file holds every account's login: keep it somewhere only yours and delete it after use.",
  transferPassword: "File password",
  transferPassword2: "Repeat the password",
  transferMismatch: "The passwords don't match",
  transferShort: "The password needs at least 8 characters",
  transferExport: "Save file",
  transferImport: "Open file",
  transferWorking: "One moment...",
  transferSaved: (path) => `Accounts saved to ${path}`,
  transferDone: (added, updated) => `${added} new ${added === 1 ? "account" : "accounts"}, ${updated} updated`,

  // Footer
  startWithWindows: "Start with Windows",
  startWithWindowsHint: "When Windows starts, Quackblox opens in the tray, without the window.",
  autoClose: "Close the Roblox that blocks the multi on its own",
  autoCloseTitle: "When a Roblox opened before Quackblox blocks the multi, it gets closed on its own",
  hotkeys: "Ctrl+Shift hotkeys",
  hotkeysTitle: "Ctrl+Shift+1 to 9 brings forward the Roblox of the saved account in that spot; Ctrl+Shift+0 minimizes all but the main one",
  trayTitle: "Closing the window keeps Quackblox in the tray, with the multi on.",
  trayTitleDev: "Closing the window keeps Quackblox Dev in the tray. The multi stays with the official Quackblox.",
  updateTo: (v) => `Update to ${v}`,
  updateStarting: "Opening the update…",
  checking: "Checking…",
  checkUpdate: "Check for updates",

  // The Settings screen
  settingsGeneral: "General",
  aboutTitle: "About",
};
