// The Play screen's texts: the game, its servers, favorites and recents, the numbers, the account cards.
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // Game
  gameTitle: "Jogo",
  chosenGame: "Jogo selecionado",
  clearPicked: "Limpar seleção",
  exitGame: "Sair",
  playWith: (n: number) => `Jogar com ${n}`,
  selectAccount: (name: string) => `Selecionar ${name}`,
  selectedCount: (n: number) => `${n} ${n === 1 ? "selecionada" : "selecionadas"}`,
  gameHint: "Cola o link do jogo ou o ID. Link de servidor e de servidor privado também valem.",
  gamePlaceholder: "roblox.com/games/920587237 ou 920587237",
  use: "Usar",
  serverChosen: "servidor escolhido",
  anyServer: "qualquer servidor",
  changeGame: "Trocar de jogo",
  recents: "Recentes",
  forgetRecent: (name: string) => `Tirar ${name} dos recentes`,
  privateServer: "servidor privado",

  // Servers (the list under the game)
  servers: "Servidores",
  serversTitle: "Ver os servidores públicos do jogo e escolher um",
  fullestFirst: "Mais cheios",
  emptiestFirst: "Mais vazios",
  pickEmptiest: "O mais vazio",
  pickFullest: "O mais cheio com vaga",
  anyServerButton: "Qualquer servidor",
  choose: "Escolher",
  chosen: "Escolhido",
  full: "Cheio",
  pingNote: "Ping e FPS são a média dos jogadores de cada servidor, não os teus.",
  loadMore: "Mais servidores",
  noServers: "Nenhum servidor público aberto agora",
  noRoom: "Nenhum servidor com vaga agora",
  pasteJob: "Ou cola o JobId de um servidor",
  serverPicked: "Servidor escolhido",
  jobIdNeedsGame: "Escolhe o jogo antes de colar o JobId",

  // Following a friend
  followFriend: "Seguir amigo",

  // Accounts
  accountsTitle: "Contas",
  accountsHint: "Cada uma abre num Roblox separado. Segura e arrasta pra mudar a ordem.",
  playAllTitle: "Abre uma por vez, com 3 segundos entre elas",
  sameServer: "Mesmo servidor",
  appAccountSub: "A conta do app do Roblox deste PC",
  readingAppLogin: "Lendo o login do Roblox...",
  loginExpired: "O login expirou. Entra de novo pra continuar usando.",
  moveUp: "Subir na lista",
  removeAccount: "Tirar do Quackblox",
  addAccountHint: "Entra pelo site do Roblox numa janela à parte. O login fica guardado só neste PC, criptografado pelo Windows.",
  robloxAccount: "Conta do Roblox",
  moreOptions: "Mais opções",
  signInAgain: "Entrar de novo",
  opening: "Abrindo...",
  play: "Jogar",
  waitingSeat: (playing: number, max: number) => `Esperando vaga ${playing}/${max}`,
  waitingSeatTitle: "O servidor está cheio. Entra sozinho quando abrir vaga. Clica pra parar de esperar",

  // Open clients (the line on each card, the windows bar)
  openMany: (n: number) => `${n} abertos`,
  focusWindow: "Trazer a janela pra frente",
  ecoOn: "Modo econômico ligado: o Roblox dessa conta roda com prioridade baixa e no Eco do Windows. Clica pra desligar.",
  ecoOff: "Modo econômico: o Roblox dessa conta roda com prioridade baixa e no Eco do Windows, gastando menos CPU. Clica pra ligar.",
  hotkeyChip: (n: number) => `Ctrl+Shift+${n} traz o Roblox dessa conta pra frente`,
  windowsOpen: (n: number) => `${n} ${n === 1 ? "janela do Roblox aberta" : "janelas do Roblox abertas"}`,

  // The watch (rejoin, notices, logins)
  rejoinOn: "Reentrar ligado: se essa conta cair do jogo, o Quackblox fecha o aviso de erro e entra de novo no mesmo jogo. Não reentra quando tu fecha, nem quando a mesma conta entrou em outro lugar. Clica pra desligar.",
  rejoinOff: "Reentrar: se essa conta cair do jogo, o Quackblox entra de novo sozinho no mesmo jogo. Clica pra ligar.",
  rejoinLabel: "Reentrar",
  stateStarting: "Entrando...",
  stateInGame: "No jogo",
  stateDropped: (code: number | null) => (code ? `Caiu (código ${code})` : "Caiu"),
  stateJoinFailed: "Não entrou",

  // Phase 6: per account (mute, restart, window place, nickname and color)
  muteOn: "Mudo: o som desse Roblox está desligado no mixer do Windows. Clica pra ligar.",
  muteOff: "Som ligado. Clica pra deixar essa conta muda (só ela, no mixer do Windows).",
  muteLabel: "Mudo",
  restartChip: (h: number) => `Reinicia a cada ${h} h`,
  placeChip: "Lugar salvo",

  // Favorite private servers
  favorites: "Favoritos",
  favorite: "Favoritar",
  favoriteTitle: "Guarda esse servidor privado com um nome",
  favoriteName: "Nome do servidor",
  favoriteSaved: (name: string) => `${name} nos favoritos`,
  forgetFavorite: (name: string) => `Tirar ${name} dos favoritos`,

  // The site logged in to an account (site.rs)
  openSite: "Abrir o site logado",

  // The Play screen's numbers
  playedToday: "Jogado hoje",
  robloxOpen: "Roblox abertos",
  ofTotal: (m: number) => `de ${m}`,

  // The Play screen's big title: "Jogar" and, dimmed, how many accounts can play
  playTitle: "Jogar",
  playTitleDim: (n: number) => (n === 0 ? "nenhuma conta ainda" : `em ${n} ${n === 1 ? "conta" : "contas"}`),
};

export const en: typeof pt = {
  // Game
  gameTitle: "Game",
  chosenGame: "Selected game",
  clearPicked: "Clear selection",
  exitGame: "Leave",
  playWith: (n) => `Play with ${n}`,
  selectAccount: (name) => `Select ${name}`,
  selectedCount: (n) => `${n} selected`,
  gameHint: "Paste the game's link or its ID. A server link or a private server link works too.",
  gamePlaceholder: "roblox.com/games/920587237 or 920587237",
  use: "Use",
  serverChosen: "server picked",
  anyServer: "any server",
  changeGame: "Change game",
  recents: "Recent",
  forgetRecent: (name) => `Remove ${name} from recent`,
  privateServer: "private server",

  // Servers (the list under the game)
  servers: "Servers",
  serversTitle: "See the game's public servers and pick one",
  fullestFirst: "Fullest",
  emptiestFirst: "Emptiest",
  pickEmptiest: "The emptiest",
  pickFullest: "The fullest with room",
  anyServerButton: "Any server",
  choose: "Pick",
  chosen: "Picked",
  full: "Full",
  pingNote: "Ping and FPS are the average of each server's players, not yours.",
  loadMore: "More servers",
  noServers: "No public server open right now",
  noRoom: "No server with room right now",
  pasteJob: "Or paste a server's JobId",
  serverPicked: "Server picked",
  jobIdNeedsGame: "Pick the game before pasting the JobId",

  // Following a friend
  followFriend: "Follow a friend",

  // Accounts
  accountsTitle: "Accounts",
  accountsHint: "Each one opens in its own Roblox. Hold and drag to change the order.",
  playAllTitle: "Opens one at a time, 3 seconds apart",
  sameServer: "Same server",
  appAccountSub: "The account of this PC's Roblox app",
  readingAppLogin: "Reading the Roblox login...",
  loginExpired: "The login expired. Sign in again to keep using it.",
  moveUp: "Move up",
  removeAccount: "Remove from Quackblox",
  addAccountHint: "Sign in on the Roblox website in a separate window. The login is kept only on this PC, encrypted by Windows.",
  robloxAccount: "Roblox account",
  moreOptions: "More options",
  signInAgain: "Sign in again",
  opening: "Opening...",
  play: "Play",
  waitingSeat: (playing, max) => `Waiting for room ${playing}/${max}`,
  waitingSeatTitle: "The server is full. It joins on its own when there's room. Click to stop waiting",

  // Open clients (the line on each card, the windows bar)
  openMany: (n) => `${n} open`,
  focusWindow: "Bring the window forward",
  ecoOn: "Economy mode on: this account's Roblox runs at low priority and in Windows' Eco mode. Click to turn it off.",
  ecoOff: "Economy mode: this account's Roblox runs at low priority and in Windows' Eco mode, using less CPU. Click to turn it on.",
  hotkeyChip: (n) => `Ctrl+Shift+${n} brings this account's Roblox forward`,
  windowsOpen: (n) => `${n} Roblox ${n === 1 ? "window" : "windows"} open`,

  // The watch (rejoin, notices, logins)
  rejoinOn: "Rejoin on: if this account drops from the game, Quackblox closes the error dialog and goes back into the same game. It doesn't rejoin when you close it, or when the same account joined somewhere else. Click to turn it off.",
  rejoinOff: "Rejoin: if this account drops from the game, Quackblox goes back into the same game by itself. Click to turn it on.",
  rejoinLabel: "Rejoin",
  stateStarting: "Joining...",
  stateInGame: "In game",
  stateDropped: (code) => (code ? `Dropped (code ${code})` : "Dropped"),
  stateJoinFailed: "Didn't join",

  // Phase 6: per account (mute, restart, window place, nickname and color)
  muteOn: "Muted: this Roblox's sound is off in Windows' volume mixer. Click to turn it on.",
  muteOff: "Sound on. Click to mute this account (only it, in Windows' volume mixer).",
  muteLabel: "Mute",
  restartChip: (h) => `Restarts every ${h} h`,
  placeChip: "Place saved",

  // Favorite private servers
  favorites: "Favorites",
  favorite: "Favorite",
  favoriteTitle: "Keeps this private server with a name",
  favoriteName: "Server name",
  favoriteSaved: (name) => `${name} added to the favorites`,
  forgetFavorite: (name) => `Remove ${name} from the favorites`,

  // The site logged in to an account (site.rs)
  openSite: "Open the site signed in",

  // The Play screen's numbers
  playedToday: "Played today",
  robloxOpen: "Roblox open",
  ofTotal: (m) => `of ${m}`,

  // The Play screen's big title: "Jogar" and, dimmed, how many accounts can play
  playTitle: "Play",
  playTitleDim: (n) => (n === 0 ? "no account yet" : `on ${n} ${n === 1 ? "account" : "accounts"}`),
};
