// The texts several parts of the window use: notices, sheets (an account's settings, its friends), the palette and its commands, the live screens, account and game names, Roblox's error codes, updates.
// Both languages here; every key lives in exactly one area file (index.ts checks it).

export const pt = {
  // Game
  searching: "Buscando...",

  // Servers (the list under the game)
  loading: "Carregando...",

  // Presence (the dot on each account)
  presenceOffline: "Offline",
  presenceSite: "No site do Roblox",
  presenceStudio: (place: string) => (place ? `No Studio: ${place}` : "No Studio"),
  presenceGame: (game: string) => (game ? `Jogando ${game}` : "Jogando"),

  // Following a friend
  friendsTitle: (name: string) => `Amigos de ${name} jogando agora`,
  noFriendsInGame: "Nenhum amigo dessa conta está num jogo agora",
  serverHidden: "servidor escondido",
  goWith: "Ir junto",
  friendPicked: (friend: string) => `Servidor de ${friend} escolhido. Clica em Jogar nas contas que vão`,

  // Accounts
  playAll: "Jogar com todas",
  sameServerTitle: "A primeira conta entra e as outras vão no servidor dela. Com um servidor escolhido lá em cima, todas vão nele.",
  waitingFirstServer: (name: string) => `Esperando ${name} entrar num servidor pra levar as outras`,
  sameServerFound: "Achei o servidor. Abrindo as outras nele",
  sameServerTimeout: "A primeira conta não entrou num servidor em 90 s. As outras vão em qualquer um",
  robloxApp: "App do Roblox",
  addAccount: "Adicionar conta",
  seatOpened: (name: string) => `Abriu vaga. Entrando com ${name}`,
  waitStopped: (name: string) => `${name} parou de esperar vaga`,
  neverPlayed: "Ainda não jogou por aqui",
  playedNow: "Jogou agora",
  playedMinutes: (n: number) => `Jogou há ${n} min`,
  playedHours: (n: number) => `Jogou há ${n} h`,
  playedDays: (n: number) => `Jogou há ${n} ${n === 1 ? "dia" : "dias"}`,

  // Open clients (the line on each card, the windows bar)
  openOne: "Aberto",
  ecoLabel: "Eco",
  grid: "Organizar em grade",
  gridDone: (n: number) => `${n} ${n === 1 ? "janela organizada" : "janelas organizadas"}`,
  minimizeOthers: "Minimizar as outras",

  // Mascot
  mascotSleeping: "Dormindo. Nenhum Roblox aberto",
  mascotPlaying: (n: number) => `Jogando. ${n} ${n === 1 ? "Roblox aberto" : "Roblox abertos"}`,

  // Notices
  pickGameFirst: "Escolhe um jogo primeiro, lá em cima",
  openingGame: (game: string, account: string) => `Abrindo ${game} com ${account}`,
  openingWithoutMulti: (account: string) => `Abrindo com ${account}. O multi está esperando, então o Roblox que já estava aberto vai fechar`,
  // Quackblox Dev with no official Quackblox running: no multi, and nothing of its own closes the other.
  openingWithoutMultiDev: (account: string) => `Abrindo com ${account}. Sem o Quackblox oficial não tem multi, então o Roblox que já estava aberto vai fechar. Abre o oficial pra ter o multi`,
  closedRoblox: "Fechei o Roblox que estava aberto pra ligar o multi",
  accountAdded: (name: string) => `${name} entrou no Quackblox`,
  accountRemoved: (name: string) => `${name} saiu da lista`,
  clientLeft: (name: string, why: string) => `${name} saiu do jogo. ${why}`,
  clientCrashed: (name: string) => `O Roblox de ${name} fechou sozinho.`,
  clientJoinFailed: (name: string) => `${name} não conseguiu entrar no jogo em 2 minutos.`,
  rejoinIn: (s: number) => `Entrando de novo em ${s} s.`,
  noRejoin: (why: string) => `Não vou entrar de novo: ${why}.`,
  rejoined: (name: string) => `Entrando de novo com ${name}`,
  rejoinFailed: (name: string, e: string) => `${name} não entrou de novo: ${e}`,

  // Live screens (camera wall) and prints
  wallTitle: "Telas ao vivo",
  wallHint: "Só olhar: nada daqui mexe nas janelas. Captura só enquanto esta tela está aberta.",
  wallMinimized: "Minimizada: a janela não desenha enquanto está minimizada",
  wallNoWindow: "Sem janela ainda",
  wallGone: "Não consegui ver essa janela",
  wallEmpty: "Nenhum Roblox aberto pelo Quackblox.",
  print: "Print",
  printAll: "Print de todas",
  printSaved: (path: string) => `Print salvo em ${path}`,
  showInFolder: "Mostrar na pasta",

  // Phase 6: per account (mute, restart, window place, nickname and color)
  cmdMute: (name: string, on: boolean) => `${on ? "Deixar mudo" : "Ligar o som de"} ${name}`,
  accountSettings: "Ajustes da conta",
  nickname: "Apelido",
  nicknamePlaceholder: "Um nome teu pra essa conta",
  nicknameHint: "Aparece no cartão, no título da janela do Roblox e no celular. O nome do Roblox continua embaixo.",
  color: "Cor",
  noColor: "Sem cor",
  appLabelHint: "O apelido e a cor do app do Roblox vêm da conta salva que estiver logada nele.",
  restartEvery: "Reiniciar no mesmo jogo a cada",
  restartOff: "Nunca",
  restartHours: (h: number) => `${h} h`,
  restartHint: "Conta o tempo desde que o Roblox abriu e só reinicia dentro do jogo, nunca carregando nem caído. Vai pro jogo, não pro mesmo servidor; servidor privado continua.",
  windowPlace: "Lugar da janela",
  windowPlaceHint: "Deixa a janela dessa conta onde e do tamanho que quer e salva: as próximas abrem ali. O Roblox não fica menor que uns 800x630.",
  savePlace: "Salvar onde está agora",
  forgetPlace: "Esquecer o lugar",
  placeSaved: "Lugar da janela salvo",
  placeNeedsWindow: "Abre essa conta antes: o lugar é o da janela dela",
  applyPlaces: "Pôr nos lugares",
  placesApplied: (n: number) => `${n} ${n === 1 ? "janela posta" : "janelas postas"} no lugar`,
  restarted: (name: string) => `${name} reiniciada no mesmo jogo`,
  restartFailed: (name: string, e: string) => `${name} não reiniciou: ${e}`,
  ramHigh: (name: string, mb: number, reopen: boolean) => `${name} está usando ${mb} MB de memória${reopen ? ". Abrindo de novo" : ""}`,

  // Closing many at once
  closedCount: (n: number) => (n === 0 ? "Nenhum Roblox aberto pra fechar" : `${n} ${n === 1 ? "Roblox fechado" : "Roblox fechados"}`),
  cmdCloseAll: "Fechar todos os Roblox",
  cmdCloseGroup: (name: string) => `Fechar o grupo ${name}`,
  cmdCloseProfile: (name: string) => `Fechar o perfil ${name}`,

  // Mascot moods
  mascotCheering: "Todas entraram!",
  mascotPanic: (name: string) => `${name} caiu!`,

  // Roblox's error codes (the translator, and the reason a client left)
  errorUnknown: (code: number, name: string | undefined) =>
    name ? `Código ${code} (${name}): ainda sem explicação aqui.` : `O Roblox não tem o código ${code}.`,
  errors: {
    264: "A mesma conta entrou no jogo por outro cliente ou aparelho.",
    265: "O ticket de entrada já tinha sido usado. Clica em Jogar de novo.",
    266: "O servidor parou de responder e a conexão expirou.",
    267: "O jogo expulsou a conta (um script do próprio jogo).",
    268: "O Roblox viu algo estranho no cliente e desconectou.",
    273: "A mesma conta entrou em outro servidor ou aparelho, e esta sessão caiu.",
    274: "O dono do jogo fechou os servidores pra manutenção.",
    275: "O Roblox está em manutenção.",
    276: "A mesma conta entrou de novo no mesmo servidor, e esta sessão caiu.",
    277: "A conexão com o servidor caiu (internet, ou o servidor parou).",
    278: "A conta ficou parada tempo demais e o Roblox desconectou.",
    279: "Não conseguiu conectar ao servidor (internet, firewall ou servidor fora do ar).",
    280: "O Roblox está desatualizado. Fecha todos e abre de novo pra atualizar.",
    282: "O servidor bloqueou o IP desta rede.",
    284: "O cliente do Roblox falhou.",
    285: "Saiu por conta própria (fechou a janela ou clicou em Sair).",
    286: "Saiu do servidor privado: o dono tirou a conta ou o servidor fechou.",
    287: "O jogo foi moderado pelo Roblox.",
    288: "O servidor foi desligado.",
    291: "O jogo tirou a conta do servidor.",
    517: "O servidor já tinha fechado.",
    518: "O servidor está cheio.",
    522: "A pessoa seguida saiu do jogo antes da entrada.",
    523: "O jogo está restrito: fechado ao público ou só pra alguns.",
    524: "Sem permissão pra entrar nesse servidor (privado, ou acesso negado).",
    525: "Entradas demais em pouco tempo. Espera um pouco e tenta de novo.",
    529: "O Roblox teve um erro de rede na entrada. Tenta de novo.",
    533: "A privacidade da pessoa não deixa entrar no servidor dela.",
    541: "O dono do servidor privado não está nele.",
    600: "A conta está banida desse jogo pelo criador.",
    610: "O jogo recusou a entrada com uma mensagem própria.",
    769: "O teleporte pra outro lugar do jogo falhou.",
    770: "O teleporte não achou o lugar de destino.",
    771: "O servidor de destino do teleporte já fechou.",
    772: "O servidor de destino do teleporte está cheio.",
    773: "Sem permissão pra ir pro destino do teleporte.",
  } as Record<number, string>,

  // Groups, profiles and the schedule (phase 4)
  save: "Salvar",
  cancel: "Cancelar",
  runDone: (opened: number, failed: number) => (failed ? `${opened} aberta(s), ${failed} não abriu` : `${opened} ${opened === 1 ? "conta aberta" : "contas abertas"}`),

  // Command palette (Ctrl+K)
  paletteTitle: "Comandos",
  palettePlaceholder: "Digita um comando ou o nome de uma conta",
  paletteEmpty: "Nenhum comando com esse nome",
  cmdPlay: (name: string) => `Jogar com ${name}`,
  cmdPlayGroup: (name: string) => `Jogar com o grupo ${name}`,
  cmdRunProfile: (name: string) => `Abrir o perfil ${name}`,
  cmdFocus: (name: string) => `Trazer ${name} pra frente`,
  cmdEco: (name: string, on: boolean) => `${on ? "Ligar" : "Desligar"} o econômico de ${name}`,
  cmdRejoin: (name: string, on: boolean) => `${on ? "Ligar" : "Desligar"} o reentrar de ${name}`,
  cmdSite: (name: string) => `Abrir o site como ${name}`,
  cmdGame: (name: string) => `Usar o jogo ${name}`,
  cmdLanguage: "Switch to English",

  // Footer
  hotkeysFailed: (keys: string) => `Outro programa já usa ${keys}. Esses atalhos ficaram de fora`,

  // Updates (update.ts)
  upToDate: "O Quackblox está na versão mais nova",
  newVersion: (v: string) => `Saiu o Quackblox ${v}`,
  update: "Atualizar",
  checkFailed: (e: string) => `Não consegui procurar atualização: ${e}`,
  updateFailed: (e: string) => `Não consegui atualizar: ${e}`,

  // Installer and update window (Setup.tsx)
  close: "Fechar",

  // The frame: the icon rail, the screens, the dock of open Roblox windows
  cmdScreen: (name: string) => `Ir pra ${name}`,
};

export const en: typeof pt = {
  // Game
  searching: "Searching...",

  // Servers (the list under the game)
  loading: "Loading...",

  // Presence (the dot on each account)
  presenceOffline: "Offline",
  presenceSite: "On the Roblox website",
  presenceStudio: (place) => (place ? `In Studio: ${place}` : "In Studio"),
  presenceGame: (game) => (game ? `Playing ${game}` : "Playing"),

  // Following a friend
  friendsTitle: (name) => `${name}'s friends playing now`,
  noFriendsInGame: "None of this account's friends is in a game right now",
  serverHidden: "server hidden",
  goWith: "Join",
  friendPicked: (friend) => `${friend}'s server picked. Click Play on the accounts that go`,

  // Accounts
  playAll: "Play with all",
  sameServerTitle: "The first account joins and the others go to its server. With a server picked up top, all go there.",
  waitingFirstServer: (name) => `Waiting for ${name} to join a server to bring the others`,
  sameServerFound: "Found the server. Opening the others in it",
  sameServerTimeout: "The first account didn't join a server in 90 s. The others go to any server",
  robloxApp: "Roblox app",
  addAccount: "Add account",
  seatOpened: (name) => `There's room. Joining with ${name}`,
  waitStopped: (name) => `${name} stopped waiting for room`,
  neverPlayed: "Hasn't played here yet",
  playedNow: "Played just now",
  playedMinutes: (n) => `Played ${n} min ago`,
  playedHours: (n) => `Played ${n} h ago`,
  playedDays: (n) => `Played ${n} ${n === 1 ? "day" : "days"} ago`,

  // Open clients (the line on each card, the windows bar)
  openOne: "Open",
  ecoLabel: "Eco",
  grid: "Arrange in a grid",
  gridDone: (n) => `${n} ${n === 1 ? "window" : "windows"} arranged`,
  minimizeOthers: "Minimize the others",

  // Mascot
  mascotSleeping: "Sleeping. No Roblox open",
  mascotPlaying: (n) => `Playing. ${n} Roblox open`,

  // Notices
  pickGameFirst: "Pick a game first, up top",
  openingGame: (game, account) => `Opening ${game} with ${account}`,
  openingWithoutMulti: (account) => `Opening with ${account}. The multi is waiting, so the Roblox that was already open will close`,
  openingWithoutMultiDev: (account) => `Opening with ${account}. Without the official Quackblox there is no multi, so the Roblox that was already open will close. Open the official one for the multi`,
  closedRoblox: "Closed the Roblox that was open to turn the multi on",
  accountAdded: (name) => `${name} joined Quackblox`,
  accountRemoved: (name) => `${name} was removed from the list`,
  clientLeft: (name, why) => `${name} left the game. ${why}`,
  clientCrashed: (name) => `${name}'s Roblox closed by itself.`,
  clientJoinFailed: (name) => `${name} couldn't get into the game in 2 minutes.`,
  rejoinIn: (s) => `Going back in in ${s} s.`,
  noRejoin: (why) => `Not going back in: ${why}.`,
  rejoined: (name) => `Going back in with ${name}`,
  rejoinFailed: (name, e) => `${name} didn't get back in: ${e}`,

  // Live screens (camera wall) and prints
  wallTitle: "Live screens",
  wallHint: "Look only: nothing here touches the windows. It captures only while this screen is open.",
  wallMinimized: "Minimized: the window doesn't draw while minimized",
  wallNoWindow: "No window yet",
  wallGone: "Couldn't see that window",
  wallEmpty: "No Roblox opened by Quackblox.",
  print: "Print",
  printAll: "Print of all",
  printSaved: (path) => `Print saved to ${path}`,
  showInFolder: "Show in folder",

  // Phase 6: per account (mute, restart, window place, nickname and color)
  cmdMute: (name, on) => `${on ? "Mute" : "Unmute"} ${name}`,
  accountSettings: "Account settings",
  nickname: "Nickname",
  nicknamePlaceholder: "A name of yours for this account",
  nicknameHint: "Shows on the card, in the Roblox window's title and on the phone. The Roblox name stays below it.",
  color: "Color",
  noColor: "No color",
  appLabelHint: "The Roblox app's nickname and color come from the saved account logged in to it.",
  restartEvery: "Restart in the same game every",
  restartOff: "Never",
  restartHours: (h) => `${h} h`,
  restartHint: "Counts from when the Roblox opened and only restarts inside the game, never while loading or dropped. Goes to the game, not the same server; a private server is kept.",
  windowPlace: "Window place",
  windowPlaceHint: "Put this account's window where and at the size you want and save: the next ones open there. Roblox doesn't get smaller than about 800x630.",
  savePlace: "Save where it is now",
  forgetPlace: "Forget the place",
  placeSaved: "Window place saved",
  placeNeedsWindow: "Open this account first: the place is its window's",
  applyPlaces: "Put in place",
  placesApplied: (n) => `${n} ${n === 1 ? "window" : "windows"} put in place`,
  restarted: (name) => `${name} restarted in the same game`,
  restartFailed: (name, e) => `${name} didn't restart: ${e}`,
  ramHigh: (name, mb, reopen) => `${name} is using ${mb} MB of memory${reopen ? ". Opening it again" : ""}`,

  // Closing many at once
  closedCount: (n) => (n === 0 ? "No Roblox open to close" : `${n} Roblox closed`),
  cmdCloseAll: "Close every Roblox",
  cmdCloseGroup: (name) => `Close the group ${name}`,
  cmdCloseProfile: (name) => `Close the profile ${name}`,

  // Mascot moods
  mascotCheering: "Everyone's in!",
  mascotPanic: (name) => `${name} dropped!`,

  // Roblox's error codes (the translator, and the reason a client left)
  errorUnknown: (code, name) => (name ? `Code ${code} (${name}): no explanation here yet.` : `Roblox has no code ${code}.`),
  errors: {
    264: "The same account joined the game from another client or device.",
    265: "The join ticket had already been used. Click Play again.",
    266: "The server stopped answering and the connection timed out.",
    267: "The game kicked the account (a script of the game itself).",
    268: "Roblox saw something odd in the client and disconnected it.",
    273: "The same account joined another server or device, and this session dropped.",
    274: "The game's owner closed the servers for maintenance.",
    275: "Roblox is under maintenance.",
    276: "The same account joined the same server again, and this session dropped.",
    277: "The connection to the server dropped (internet, or the server stopped).",
    278: "The account was idle too long and Roblox disconnected it.",
    279: "Couldn't connect to the server (internet, firewall or the server is down).",
    280: "Roblox is out of date. Close them all and open again to update.",
    282: "The server blocked this network's IP.",
    284: "The Roblox client failed.",
    285: "Left on purpose (closed the window or clicked Leave).",
    286: "Left the private server: the owner removed the account or the server closed.",
    287: "The game was moderated by Roblox.",
    288: "The server was shut down.",
    291: "The game removed the account from the server.",
    517: "The server had already closed.",
    518: "The server is full.",
    522: "The person followed left the game before the join.",
    523: "The game is restricted: closed to the public or only for some.",
    524: "Not allowed into that server (private, or access denied).",
    525: "Too many joins in a short time. Wait a bit and try again.",
    529: "Roblox had a network error on the join. Try again.",
    533: "The person's privacy doesn't let others join their server.",
    541: "The private server's owner isn't in it.",
    600: "The account is banned from this game by its creator.",
    610: "The game refused the join with a message of its own.",
    769: "The teleport to another place of the game failed.",
    770: "The teleport didn't find the destination place.",
    771: "The teleport's destination server already closed.",
    772: "The teleport's destination server is full.",
    773: "Not allowed to go to the teleport's destination.",
  },

  // Groups, profiles and the schedule (phase 4)
  save: "Save",
  cancel: "Cancel",
  runDone: (opened: number, failed: number) => (failed ? `${opened} opened, ${failed} didn't` : `${opened} ${opened === 1 ? "account opened" : "accounts opened"}`),

  // Command palette (Ctrl+K)
  paletteTitle: "Commands",
  palettePlaceholder: "Type a command or an account's name",
  paletteEmpty: "No command by that name",
  cmdPlay: (name: string) => `Play with ${name}`,
  cmdPlayGroup: (name: string) => `Play with the group ${name}`,
  cmdRunProfile: (name: string) => `Open the profile ${name}`,
  cmdFocus: (name: string) => `Bring ${name} forward`,
  cmdEco: (name: string, on: boolean) => `Turn ${on ? "on" : "off"} eco for ${name}`,
  cmdRejoin: (name: string, on: boolean) => `Turn ${on ? "on" : "off"} rejoin for ${name}`,
  cmdSite: (name: string) => `Open the site as ${name}`,
  cmdGame: (name: string) => `Use the game ${name}`,
  cmdLanguage: "Mudar pra português",

  // Footer
  hotkeysFailed: (keys) => `Another program already uses ${keys}. Those hotkeys were left out`,

  // Updates (update.ts)
  upToDate: "Quackblox is on the newest version",
  newVersion: (v) => `Quackblox ${v} is out`,
  update: "Update",
  checkFailed: (e) => `Couldn't check for updates: ${e}`,
  updateFailed: (e) => `Couldn't update: ${e}`,

  // Installer and update window (Setup.tsx)
  close: "Close",

  // The frame: the icon rail, the screens, the dock of open Roblox windows
  cmdScreen: (name) => `Go to ${name}`,
};
