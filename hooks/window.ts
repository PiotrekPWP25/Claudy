// `/pet okno`: the crab in a small window of its own on the desktop, on macOS,
// Linux and Windows, CLI included. The mod writes a static page and a `state.js`
// beside it in its data folder; the page reloads `state.js` with a script tag
// (which works on file:// in every browser) and swaps the crab only when the
// state changed, so the SVG's animations run on. A Chromium browser opens it as
// an app window (--app); without one, the default browser opens it as a tab.

export type Platform = 'macos' | 'windows' | 'wsl' | 'linux' | 'unknown'

/** What the window shows: the crab's SVG and a line under it. */
export type WindowState = { svg: string; title: string; text: string }

const WIDTH = 300
const HEIGHT = 380

/** The page; it polls `state.js` and closes itself when the state says so. */
export function windowHtml(): string {
  return `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><title>Claude Pet</title>
<style>
  html,body{margin:0;height:100%;background:#111611;color:#d9e5d9;font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
  main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px;box-sizing:border-box;text-align:center}
  #crab{width:220px;height:220px;display:flex;align-items:center;justify-content:center}
  #crab svg{width:220px;height:auto}
  #title{font-weight:600}
  #text{color:#8fa38f;white-space:pre-line}
</style></head>
<body><main><div id="crab"></div><div id="title">🦀</div><div id="text">Czekam na kraba…</div></main>
<script>
  var seen = -1, misses = 0;
  function poll() {
    var s = document.createElement('script');
    s.src = 'state.js?t=' + Date.now();
    s.onload = function () {
      s.remove(); misses = 0;
      var st = window.crabState;
      if (!st || st.v === seen) return;
      seen = st.v;
      if (st.closed) { window.close(); document.getElementById('text').textContent = 'Krab zamknięty — możesz zamknąć to okno.'; return; }
      document.getElementById('crab').innerHTML = st.svg;
      document.getElementById('title').textContent = st.title;
      document.getElementById('text').textContent = st.text;
      document.title = 'Claude Pet · ' + st.title.replace(/^🦀\\s*/, '');
    };
    s.onerror = function () { s.remove(); misses += 1; };
    document.head.appendChild(s);
  }
  poll(); setInterval(poll, 1500);
</script></body></html>
`
}

/** `state.js`: one assignment the page's script tag runs. */
export function stateJs(v: number, state: WindowState | { closed: true }): string {
  return `window.crabState = ${JSON.stringify({ v, ...state }).replace(/</g, '\\u003c')};\n`
}

/** A file:// URL for an absolute path on any of the three systems. */
export function fileUrl(path: string): string {
  const parts: string[] = []

  // Resolve "." and ".." so the browser gets one plain path.
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '..' && parts.length > 1) {
      parts.pop()
    } else if (part !== '.') {
      parts.push(part)
    }
  }

  const slashed = parts.join('/')
  const withRoot = /^[A-Za-z]:\//.test(slashed) ? `/${slashed}` : slashed
  return `file://${encodeURI(withRoot).replace(/#/g, '%23').replace(/\?/g, '%3F')}`
}

/** The browser flags of a standalone app window with its own profile, so it is its own process. */
const appFlags = (url: string, profile: string) => [
  `--app=${url}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
]

export const WINDOWS_BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
]

const LINUX_BROWSERS = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']

/**
 * The commands to try in order, each an argv: app windows first, then the
 * default browser. `exists` says whether a Windows browser path is there.
 */
export function launchers(platform: Platform, page: string, profile: string, exists: (path: string) => boolean): string[][] {
  const url = fileUrl(page)

  switch (platform) {
    case 'windows':
      return [
        ...WINDOWS_BROWSERS.filter(exists).map(exe => [exe, ...appFlags(url, profile)]),
        ['cmd', '/c', 'start', '""', url],
      ]
    case 'macos':
      return [
        ['open', '-na', 'Google Chrome', '--args', ...appFlags(url, profile)],
        ['open', '-na', 'Microsoft Edge', '--args', ...appFlags(url, profile)],
        ['open', '-na', 'Brave Browser', '--args', ...appFlags(url, profile)],
        ['open', url],
      ]
    case 'wsl':
      // `page` is already the Windows path (wslpath -w); the window opens on the Windows side.
      return [
        ['cmd.exe', '/c', 'start', '""', 'msedge', ...appFlags(url, profile)],
        ['wslview', url],
        ['cmd.exe', '/c', 'start', '""', url],
      ]
    default:
      return [...LINUX_BROWSERS.map(bin => [bin, ...appFlags(url, profile)]), ['xdg-open', url]]
  }
}
