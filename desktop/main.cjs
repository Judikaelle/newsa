// Fenêtre de bureau Newsa : affiche le serveur local (http://127.0.0.1:3030)
// dans une fenêtre dédiée, sans interface de navigateur.
// Le serveur est démarré par scripts/lancer.sh et reste actif quand la fenêtre
// se ferme, pour que la veille continue de tourner.
const { app, BrowserWindow, Menu, shell, nativeTheme } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const URL_BASE = process.env.NEWSA_URL || "http://127.0.0.1:3030";
const ORIGIN = new URL(URL_BASE).origin;

// Associe la fenêtre au raccourci newsa.desktop (icône et épinglage dans la barre des tâches).
app.setName("Newsa");
app.setDesktopName("newsa.desktop");

// Un seul exemplaire : relancer le raccourci ramène la fenêtre existante.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const boundsFile = () => path.join(app.getPath("userData"), "fenetre.json");

function loadBounds() {
  try {
    return JSON.parse(fs.readFileSync(boundsFile(), "utf8"));
  } catch {
    return { width: 1320, height: 900 };
  }
}

function saveBounds(win) {
  try {
    const data = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    fs.writeFileSync(boundsFile(), JSON.stringify(data));
  } catch {
    /* sans importance */
  }
}

const isInternal = (url) => {
  try {
    return new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
};

/** `--open=/runs/…` (clic sur une notification) : page à afficher, toujours interne. */
function routeFrom(argv) {
  const arg = argv.find((a) => a.startsWith("--open="));
  const route = arg?.slice("--open=".length) ?? "";
  return /^\/[A-Za-z0-9/_-]*(\?[A-Za-z0-9=&_-]*)?$/.test(route) ? route : null;
}

let win;

/** Fond de la fenêtre selon le thème choisi dans Newsa (évite un éclair de couleur à l'ouverture). */
const THEME_BACKGROUND = { clair: "#f5f7fa", sombre: "#0f1b2d", sepia: "#f4ecd8", ardoise: "#262522" };

async function themeBackground() {
  try {
    const [c] = await require("electron").session.defaultSession.cookies.get({ url: URL_BASE, name: "newsa-theme" });
    if (c && THEME_BACKGROUND[c.value]) return THEME_BACKGROUND[c.value];
  } catch {
    /* thème inconnu : on suit le système */
  }
  return nativeTheme.shouldUseDarkColors ? "#0f1b2d" : "#f5f7fa";
}

function createWindow(background) {
  const b = loadBounds();
  win = new BrowserWindow({
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    minWidth: 720,
    minHeight: 500,
    title: "Newsa",
    icon: path.join(__dirname, "icon.png"),
    backgroundColor: background,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  if (b.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.on("close", () => saveBounds(win));

  // Liens vers les sources (Reddit, HN…) : dans le navigateur, pas dans l'app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) {
      win.loadURL(url);
    } else if (/^https?:/.test(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isInternal(url)) {
      event.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });

  // Menu contextuel minimal : copier/coller, correcteur orthographique.
  win.webContents.on("context-menu", (_e, p) => {
    const items = [];
    for (const s of p.dictionarySuggestions.slice(0, 4)) {
      items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
    }
    if (items.length) items.push({ type: "separator" });
    if (p.linkURL && !isInternal(p.linkURL)) {
      if (/^https?:/i.test(p.linkURL)) items.push({ label: "Ouvrir dans le navigateur", click: () => shell.openExternal(p.linkURL) });
      items.push({ label: "Copier le lien", click: () => require("electron").clipboard.writeText(p.linkURL) });
      items.push({ type: "separator" });
    }
    if (p.isEditable) {
      items.push({ label: "Couper", role: "cut", enabled: p.editFlags.canCut });
      items.push({ label: "Copier", role: "copy", enabled: p.editFlags.canCopy });
      items.push({ label: "Coller", role: "paste", enabled: p.editFlags.canPaste });
      items.push({ label: "Tout sélectionner", role: "selectAll" });
    } else if (p.selectionText) {
      items.push({ label: "Copier", role: "copy" });
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });

  win.loadURL(URL_BASE + (routeFrom(process.argv) ?? "/"));
}

/**
 * L'adresse est passée de localhost à 127.0.0.1 : on reprend une fois le thème et la
 * taille du texte choisis, sinon les cookies (liés à l'adresse) seraient oubliés.
 */
async function migratePrefs() {
  try {
    const jar = require("electron").session.defaultSession.cookies;
    for (const name of ["newsa-theme", "newsa-taille"]) {
      const [current] = await jar.get({ url: URL_BASE, name });
      if (current) continue;
      const [old] = await jar.get({ url: "http://localhost:3030", name });
      if (old) {
        await jar.set({ url: URL_BASE, name, value: old.value, path: "/", expirationDate: Date.now() / 1000 + 31536000, sameSite: "lax" });
      }
    }
  } catch {
    /* sans importance : l'utilisateur rechoisira son thème */
  }
}

// Raccourcis clavier habituels (menu caché, mais actif).
Menu.setApplicationMenu(
  Menu.buildFromTemplate([
    {
      label: "Newsa",
      submenu: [
        { label: "Recharger", accelerator: "F5", click: () => win?.webContents.reload() },
        { label: "Recharger", accelerator: "CmdOrCtrl+R", click: () => win?.webContents.reload(), visible: false },
        { label: "Précédent", accelerator: "Alt+Left", click: () => win?.webContents.navigationHistory.goBack() },
        { label: "Suivant", accelerator: "Alt+Right", click: () => win?.webContents.navigationHistory.goForward() },
        { type: "separator" },
        { role: "zoomIn", accelerator: "CmdOrCtrl+=" },
        { role: "zoomOut" },
        { role: "resetZoom" },
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "quit", label: "Quitter" },
      ],
    },
    { label: "Édition", submenu: [{ role: "undo" }, { role: "redo" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
  ]),
);

app.on("second-instance", (_event, argv) => {
  if (!win) return;
  const route = routeFrom(argv);
  if (route) win.loadURL(URL_BASE + route);
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(async () => {
  await migratePrefs();
  createWindow(await themeBackground());
});
app.on("window-all-closed", () => app.quit());
