# Claudy 🦀

**Claudy** to zielony krab obok czatu w Claude Code (aplikacja i `claude` w terminalu), który rośnie razem z Twoją codzienną serią i ściga się ze znajomymi na tokeny.

## 👋 Dla znajomych: szybki start

Krab rośnie razem z Twoją codzienną serią: dzień się liczy, gdy wykorzystasz 80% limitu 5h.
Za serię odblokowujesz skiny, a w rankingu widać, kto spalił więcej tokenów.

**1. Instalacja (raz)**

W terminalu, w sesji `claude`, wpisz:

```
/plugin install crab-pet --marketplace PiotrekPWP25/Claudy
```

Na pytanie `Add marketplace?` odpowiedz `y`, potem wybierz zakres **user** (Enter).
Albo z powłoki, bez wchodzenia do `claude`:

```
claude plugin install crab-pet --marketplace PiotrekPWP25/Claudy
```

W aplikacji desktopowej (tam `/plugin` nie działa): **+** obok pola wiadomości → **Plugins** → **Add marketplace** → `PiotrekPWP25/Claudy` → **Add plugin**.

**2. Otwórz nową sesję** Claude Code (aplikacja albo `claude` w terminalu). Krab zainstalowany w zakresie *user* działa w każdej kolejnej sesji.

**3. Komendy**

| Komenda | Co robi |
|---|---|
| `/pet` | otwiera kraba (w terminalu animowany pixel-art) |
| `/pet okno` | krab w małym okienku na pulpicie |
| `/pet zamknij` | zamyka okienko |
| `/pet-znajomi dolacz <adres-serwera>#<grupa> TwójNick` | dołącza do rankingu (linię z adresem i grupą dostaniesz od kogoś z grupy) |
| `/pet-znajomi zaproszenie` | daje linię do wysłania kolejnej osobie |

Do rankingu idą tylko nick, tokeny i seria, nic więcej.

**Aktualizacja:** `claude plugin update crab-pet`, potem `/reload-plugins` w sesji (albo nowa sesja).

Seria działa tylko na subskrypcji Claude (Pro/Max), bo tylko tam widać limit 5h.

- **Seria limitów:** dzień liczy się do serii, gdy zużyjesz co najmniej **80% limitu 5h** (okno `five_hour` z `rateLimits` silnika, strefa Europe/Warsaw). Działa tylko na subskrypcji.
- Panel pokazuje limit 5h na żywo (z godziną resetu), dzisiejszy rekord i kalendarz 30 dni.
- Nastrój kraba: **happy** (dziś limit wyciśnięty), **hungry** (seria trwa, dziś jeszcze nie), **sad** (brak serii).
- **Animacje pracy Claude'a:**
  | Co robi Claude | Krab |
  |---|---|
  | myśli (początek tury, czytanie, szukanie) | okulary + dymek z mrugającymi kropkami 🤔 |
  | pisze kod (Edit, Write, Bash, PowerShell…) | stuka w laptopa, kod sam się pisze 💻 |
  | generuje grafikę, prezentację albo mockup (Picsart, Figma, Canva, Artifact, widgety, skill pptx, zapis .png/.svg/.pptx albo pliku `mockup*`/`slides*`) | beret, sztaluga i pędzel 🎨 |
  | jest w **trybie plan** (cała tura, też przy czytaniu plików) | pisze markerem checklistę na whiteboardzie 📋 |

  W trybie plan whiteboard zastępuje myślenie; w auto i pozostałych trybach krab myśli w okularach. Tryb jest odczytywany przy każdym wysłanym prompcie (`classic.UserPromptSubmit`) oraz przy `EnterPlanMode`/`ExitPlanMode`.

  Kodowanie, malowanie i planowanie zostają na ekranie co najmniej 2,5 s, nawet gdy narzędzie skończy szybciej.
- Skórki odblokowywane serią:
  | Skórka | Seria |
  |---|---|
  | Zielony | 0 dni |
  | Neon (poświata) | 3 dni |
  | Czapka śmigło (kręcące się śmigło) | 5 dni |
  | Dron SwarmHub (wirniki) | 7 dni |
  | Mag (kapelusz z gwiazdkami i broda) | 14 dni |

  `/pet-test` włącza i wyłącza tryb testowy: wszystkie skiny odblokowane, seria i rekord bez zmian.

## Struktura

```
.claude-plugin/plugin.json   manifest moda
hooks/hooks.json             rejestruje moduł
hooks/register.tsx           panel / UI kraba
hooks/pet.ts                 logika serii, nastroju, skórek, tokenów i rysunki SVG
hooks/pixel.ts               krab jako pixel-art dla terminala (Raster, półbloki ▀)
hooks/window.ts              okienko na pulpicie: strona, state.js, komendy otwarcia na Mac/Linux/Windows
tests/pet.test.tsx           testy moda
types/index.d.ts             typy PetData, Activity, LimitWindow, Friends, Board
server/server.mjs            kod serwera rankingu (Node 22+, SQLite, zero zależności)
server/server.test.mjs       testy serwera (node --test)
server/Dockerfile, docker-compose.yml
```

## Krab w CLI i w okienku 🪟

- W terminalu (`claude` w Mac/Linux/Windows) `/pet` pokazuje panel z **animowanym krabem w pixel-arcie**
  (nastroje, myślenie, kodowanie, malowanie, planowanie, skiny) i tekstem: seria, limit 5h, tokeny, top 5 rankingu.
- `/pet okno` otwiera **małe okienko na pulpicie** z animowanym kraba (SVG), które aktualizuje się na żywo.
  Otwiera je Chrome/Edge/Chromium/Brave w trybie aplikacji (`--app`); bez nich — domyślna przeglądarka w karcie.
  Na WSL okno otwiera się po stronie Windowsa.
- `/pet zamknij` zamyka okienko.

## Ranking znajomych 🏆

Krab liczy spalone tokeny każdej tury (**input + output**, też subagentów; cache osobno, do rankingu nie wchodzi)
i porównuje je ze znajomymi razem z serią limitów 5h: zakładki **Dziś** i **7 dni**.

**Serwer** (`server/`, hostuje jedna osoba z grupy):
- `node server/server.mjs` (Node 22.13+) albo `docker compose up -d` w `server/`. Port `PORT` (8787), baza `CLAUDY_DB` (`claudy.db`).
- **Baza tworzy się sama** przy pierwszym starcie (plik SQLite `claudy.db` w folderze, z którego odpalasz; w Dockerze w wolumenie `/data`).
  Żeby założyć ją wcześniej bez startu serwera: `node server.mjs --init` (albo `CLAUDY_DB=/sciezka/claudy.db node server.mjs --init`).
  Schemat tabeli jest też w `server/schema.sql` (np. `sqlite3 claudy.db < schema.sql`). Pliku bazy nie ma w repo — to dane, nie kod.
- Opcjonalnie `CLAUDY_TOKEN=…`: wtedy serwer wymaga tokenu, a zaproszenie ma postać `https://serwer#grupa#token`.
- Wystaw go przez HTTPS za reverse proxy (np. Caddy: `ranking.example.com { reverse_proxy localhost:8787 }`).
  Może siedzieć pod podścieżką (`https://example.com/crab`), byle proxy przekazywało `/score`, `/board`, `/health`.
- API: `POST /score`, `GET /board?group=&today=`, `GET /health`.

**Komendy:**
| Komenda | Co robi |
|---|---|
| `/pet-znajomi dolacz <serwer>#<grupa>[#token] <nick>` | dołącza do grupy i od razu wysyła wynik |
| `/pet-znajomi zaproszenie` | linia do wysłania znajomemu |
| `/pet-znajomi odswiez` | wysyła wynik i pobiera ranking teraz |
| `/pet-znajomi wyjdz` | przestaje wysyłać (wyniki zostają na serwerze) |

Wysyłane są tylko: nick, losowe id komputera, tokeny z ostatnich 7 dni, seria i rekord — najwyżej raz na minutę.
Kod grupy (i ewentualny token) działa jak hasło; bez kont, więc to zabawa dla znajomych, nie liga.
Dwa komputery jednej osoby to dwa wiersze (różne id). Zwykły `http://` działa tylko dla `localhost`.

## Instalacja

Repo jest marketplace'em Claude Code (`.claude-plugin/marketplace.json`). W sesji `claude` w terminalu:

```
/plugin install crab-pet --marketplace PiotrekPWP25/Claudy
```

Odpowiedz `y` na `Add marketplace?` i wybierz zakres **user**. Z powłoki to samo robi
`claude plugin install crab-pet --marketplace PiotrekPWP25/Claudy`, a w aplikacji desktopowej:
**+** obok pola wiadomości → **Plugins** → **Add marketplace** (`PiotrekPWP25/Claudy`) → **Add plugin**.
Potem w nowej sesji wpisz `/pet`.

Nazwa pluginu to `crab-pet` (pod nią Claude Code trzyma serię i rekord) — nie zmieniaj jej w `plugin.json`.
Aktualizacja: `claude plugin update crab-pet` i `/reload-plugins` (albo nowa sesja).

**Praca nad kodem kraba:** sklonuj repo gdziekolwiek i wskaż folder w `~/.claude/settings.json`
(blok `env`, np. `"CLAUDE_CODE_PLUGIN_DIRS": "C:\\Users\\ja\\.claude\\mods\\crab-pet"`) albo uruchom
`claude --plugin-dir <folder>`. Sam folder `~/.claude/mods` nie jest wczytywany automatycznie.
Nie instaluj wtedy równocześnie wersji z marketplace'u, bo krab załaduje się dwa razy.

## Synchronizacja

```powershell
.\sync.ps1                                 # mod -> repo, pokazuje zmiany
.\sync.ps1 -Push -Message "opis zmiany"    # mod -> repo + commit + push
.\sync.ps1 -Install                        # repo -> ~/.claude/mods/crab-pet
```

