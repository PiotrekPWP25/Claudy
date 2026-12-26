# Claudy 🦀

**Claudy** to zielony krab obok czatu w Claude Code (aplikacja i `claude` w terminalu), który rośnie razem z Twoją codzienną serią i ściga się ze znajomymi na tokeny.

## 👋 Dla znajomych: szybki start

Krab rośnie razem z Twoją codzienną serią: dzień się liczy, gdy wykorzystasz 80% limitu 5h.
Do tego ⚡ **licznik okien 5h**: każde okno 5h wyciśnięte na 80% to punkt (nawet kilka dziennie), a licznik nigdy nie spada.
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
| `/pet poglaszcz` | głaszcze kraba 🥰 (w panelu jest też przycisk) |
| `/pet skin` | garderoba: lista skinów, który masz założony i ile dni serii brakuje do zablokowanych |
| `/pet skin <numer albo nazwa>` | zakłada skin, np. `/pet skin 2` albo `/pet skin neon` (działa też w samym terminalu, bez aplikacji) |
| `/pet kolor [numer albo nazwa]` | kolor pancerza kraba (bez nazwy: lista; `0` = kolor skina), np. `/pet kolor niebieski` |
| `/pet-znajomi dolacz <adres-serwera>#<grupa> TwójNick` | dołącza do rankingu (linię z adresem i grupą dostaniesz od kogoś z grupy) |
| `/pet-znajomi zaproszenie` | daje linię do wysłania kolejnej osobie |
| `/pet-sync kod` | wysyła Twoją serię na serwer i daje kod dla drugiego komputera |
| `/pet-sync dolacz <kod>` | na drugim komputerze: pobiera serię i od tej pory liczy ją wspólnie |
| `/pet-agenci wlacz` | pokazuje też tokeny AntiGravity (`wylacz` wyłącza) |
| `/pet-agy wlacz` | wspólny wygląd i seria z krabem w AntiGravity (`wylacz` rozłącza) |

Do rankingu idą tylko nick, tokeny i seria, nic więcej.

**Używasz AntiGravity (`agy`)?** Claudy działa tam samodzielnie, bez Claude Code: [Claudy w AntiGravity](#-claudy-w-antigravity-agy).

**Aktualizacja:** `claude plugin update crab-pet`, potem `/reload-plugins` w sesji (albo nowa sesja).

## 📖 Poradnik: ranking ze znajomymi i kilka urządzeń

W przykładach serwer to `https://claudy.example.com`, a grupa `Moja-Grupa` — podstaw swoje.
Adres serwera dostaniesz od osoby, która go hostuje (albo postaw własny: [Ranking znajomych](#ranking-znajomych-)).

### A. Zakładasz grupę (jesteś pierwszy)

Grupy nie trzeba nigdzie rejestrować: powstaje, gdy ktoś pierwszy do niej dołączy.

1. **Wymyśl nazwę grupy**, np. `Moja-Grupa` — do 40 znaków, najlepiej bez spacji i polskich znaków.
   Nazwa działa jak hasło (kto ją zna, widzi ranking), więc nie dawaj `test`. **Wielkość liter ma znaczenie:** `Moja-Grupa` ≠ `moja-grupa`.
2. **Dołącz** w Claude Code (nick do 20 znaków, tak będzie Cię widać w rankingu):
   ```
   /pet-znajomi dolacz https://claudy.example.com#Moja-Grupa TwójNick
   ```
   Odpowiedź `🦀 Dołączono do grupy „Moja-Grupa” jako TwójNick` znaczy, że gotowe.
3. **Wyślij wynik od razu** (inaczej pójdzie sam po najbliższej odpowiedzi Claude'a):
   ```
   /pet-znajomi odswiez
   ```
4. **Weź link dla znajomych** i roześlij to, co pokaże:
   ```
   /pet-znajomi zaproszenie
   ```

### B. Dołączasz do grupy znajomego

1. Zainstaluj Claudy ([szybki start](#-dla-znajomych-szybki-start), krok 1) i otwórz nową sesję.
2. Wpisz linię od znajomego ze swoim nickiem:
   ```
   /pet-znajomi dolacz https://claudy.example.com#Moja-Grupa TwójNick
   ```
3. `/pet-znajomi odswiez` — i jesteś w rankingu.

Samo otwarcie strony w przeglądarce **nie** dodaje Cię do rankingu — wyniki wysyła tylko Claudy po `/pet-znajomi dolacz`.

### C. Ranking w przeglądarce 🌐

Otwórz adres serwera z grupą po `#`: `https://claudy.example.com#Moja-Grupa` (albo sam adres i wpisz grupę na stronie).

- **Dziś** i **Tydzień** — podium i lista: tokeny, seria 🔥, rekord. Odświeża się sama co minutę.
- **Historia** (7 / 30 / 90 dni) — hala sław (kto wygrał najwięcej dni), wykres tokenów grupy, ranking każdego dnia.
- **⬇ Pobierz CSV** — ranking z wybranego okresu do Excela.
- Wpisz na stronie swój nick, żeby podświetlić swój wiersz („zmień” w prawym górnym rogu).

### D. Kilka urządzeń (komputer + laptop) 💻💻

Seria, rekord i tokeny są zapisane osobno na każdym urządzeniu. Łączy je `/pet-sync` przez ten sam serwer:

1. **Na urządzeniu, które ma serię** (i jest już w rankingu):
   ```
   /pet-sync kod
   ```
   Pokaże linię `/pet-sync dolacz https://claudy.example.com#<długi-klucz>` — skopiuj ją.
2. **Na każdym kolejnym urządzeniu:**
   1. zainstaluj Claudy i otwórz nową sesję,
   2. wklej skopiowaną linię `/pet-sync dolacz …`,
   3. dołącz do rankingu **z tym samym nickiem**:
      ```
      /pet-znajomi dolacz https://claudy.example.com#Moja-Grupa TwójNick
      ```

Od tej pory urządzenia liczą razem: w rankingu jesteś **jednym wierszem**, tokeny się sumują,
z limitu 5h liczy się wyższy odczyt dnia (limit jest jeden na konto), rekord to najwyższy.
Synchronizacja co 5 minut i po każdej odpowiedzi (najwyżej raz na minutę). `/pet-sync wyjdz` ją wyłącza.

**Ten sam nick = jedna osoba.** Ranking łączy wiersze z tym samym nickiem (wielkość liter i spacje nie mają znaczenia),
np. stary wiersz laptopa sprzed `/pet-sync`. Z takich wierszy liczy się **najwyższy** wynik dnia, nie suma —
dlatego bez `/pet-sync` widać tylko urządzenie z większą liczbą tokenów, a z `/pet-sync` wszystkie razem.
Różne nicki to różne osoby, więc na każdym urządzeniu dołącz z tym samym nickiem.

> ⚠️ **Klucz z `/pet-sync kod` to hasło do Twojej serii** — nie wysyłaj go znajomym. Im dajesz tylko link do grupy.

### E. Coś nie działa?

| Objaw | Co zrobić |
|---|---|
| `/pet-znajomi` mówi „Nie należysz do żadnej grupy” | Nie dołączyłeś jeszcze: punkt A.2 albo B.2. |
| Strona pokazuje „Dziś jeszcze nikt nic nie wysłał” | Nikt z grupy nie wysłał dziś wyniku: `/pet-znajomi odswiez`, potem odśwież stronę. Sprawdź też wielkość liter w nazwie grupy. |
| Jestem w rankingu dwa razy | Masz różne nicki na urządzeniach: dołącz wszędzie z tym samym (`/pet-znajomi dolacz …`). Wiersze z jednym nickiem ranking łączy sam; żeby tokeny z urządzeń się sumowały, zrób punkt D. |
| `/pet` albo `/pet-znajomi` „nie istnieje” | Claudy nie jest zainstalowany w tej sesji: zainstaluj go i otwórz **nową** sesję. |
| W aplikacji desktopowej `/plugin` nie działa | Instaluj przez **+** obok pola wiadomości → **Plugins** → **Add marketplace** → `PiotrekPWP25/Claudy` → **Add plugin**. |
| Strona pisze o tokenie | Serwer wymaga tokenu: poproś o pełne zaproszenie `https://serwer#grupa#token`. |

Seria działa tylko na subskrypcji Claude (Pro/Max), bo tylko tam widać limit 5h.

- **Seria dzienna:** dzień liczy się do serii, gdy zużyjesz co najmniej **80% limitu 5h** (okno `five_hour` z `rateLimits` silnika, strefa Europe/Warsaw). Przerwa zeruje serię (chyba że uratuje ją mrożenie). Od niej zależą skiny. Działa tylko na subskrypcji.
- **⚡ Licznik okien 5h:** każde okno 5h, w którym dojdziesz do 80%, dodaje jeden punkt — w jeden dzień możesz zebrać kilka (np. 4). Licznik tylko rośnie: przerwa go nie zeruje. Okno rozpoznaje się po godzinie resetu, więc dwa Twoje komputery (`/pet-sync`) liczą to samo okno raz. Widać go w panelu, w okienku, w rankingu i na stronie serwera (serwer musi mieć wersję z kolumną `fives`; starsza baza dostaje ją sama przy starcie).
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
  | Mikołaj 🎅 (czapka z pomponem, krab dostaje brodę) | 4 dni |
  | Czapka śmigło (kręcące się śmigło) | 5 dni |
  | Dron SwarmHub (wirniki) | 7 dni |
  | Renifer 🦌 (poroże z dzwoneczkiem, brązowy krab z czerwonym nosem) | 10 dni |
  | Mag (kapelusz z gwiazdkami i broda) | 14 dni |

  Skin zmienisz przyciskiem **Załóż** w panelu (aplikacja) albo komendą `/pet skin <numer albo nazwa>` (też w terminalu); samo `/pet skin` pokazuje listę.

  🎨 **Kolor pancerza** wybierasz niezależnie od skina i od serii, wszystkie kolory są dostępne od razu:
  zielony, czerwony, pomarańczowy, żółty, turkusowy, niebieski, fioletowy, różowy, brązowy, szary.
  W panelu sekcja **Kolor pancerza**, w terminalu `/pet kolor <numer albo nazwa>` (np. `/pet kolor niebieski`);
  `/pet kolor` pokazuje listę, `/pet kolor 0` wraca do koloru skina. Czapki i dodatki zostają w swoich kolorach.

  `/pet-test` włącza i wyłącza tryb testowy: wszystkie skiny odblokowane, seria i rekord bez zmian.

## 🎀 Postać: krab albo Klaudia

Zamiast kraba możesz mieć **Klaudię**, tsundere asystentkę: rude kucyki, turkusowe kokardki, granatowy żakiet.
Wybierasz w panelu (sekcja **Postać**) albo komendą `/pet postac klaudia` (powrót: `/pet postac krab`).
Seria, skiny, osiągnięcia i ranking są wspólne dla obu postaci, zmienia się tylko rysunek i teksty.
W terminalu Klaudia zajmuje ok. 62 kolumny × 26 wierszy (z kapeluszem maga 31), więcej niż krab (38 × 14).

| Stan | Klaudia |
|---|---|
| limit wyrobiony (happy) | „dere”: uśmiech, rumieńce, macha |
| seria trwa, dziś jeszcze nie (hungry) | „tsun”: skrzyżowane ręce, 💢, „Baka!” |
| brak serii (sad) | spokojna, lekki uśmiech: „Zaczynamy nową serię?” (nie płacze) |
| błąd narzędzia | 💢 i kropla potu zamiast „!” |

Czapka-śmigło, czapka Mikołaja, poroże renifera, kapelusz maga (bez brody), wirniki drona i beret pasują też na nią.

## ❄️ Mrożenie serii

Za każde **7 dni serii** dostajesz jedno mrożenie (najwyżej **2** naraz). Jeden dzień bez 80% limitu zużywa mrożenie,
a seria trwa dalej — w kalendarzu taki dzień jest niebieski. Dwa dni przerwy z rzędu albo przerwa bez mrożenia kończą serię.
Mrożenia liczą się z historii limitów, więc na każdym Twoim komputerze wychodzi to samo.

## 🏅 Osiągnięcia

Pierwszy dzień, serie 3/7/14/30 dni, 100% limitu, 100 tys. / 1 mln / 10 mln tokenów jednego dnia, mrożenie, które uratowało serię,
pierwsze miejsce w rankingu dnia, seria na dwóch komputerach i 10 głaskań. Nowe osiągnięcie pokazuje się jako powiadomienie,
a wszystkie (też te zablokowane, z podpowiedzią) są w panelu w sekcji **Osiągnięcia**.

## 🎉 Reakcje kraba

| Co się stało | Krab |
|---|---|
| narzędzie zwróciło błąd | przestraszony: wykrzyknik i kropla potu 😱 |
| udany `git commit` albo testy (npm/pnpm/yarn test, pytest, jest, vitest, cargo/go test, node --test) | skacze w konfetti 🎉 |
| głaskanie (przycisk w panelu albo `/pet poglaszcz`) | serduszka 🥰 |

Reakcja trwa ok. 2,5 s, w panelu, w terminalu i w okienku.

## 💻 Seria na kilku komputerach

Seria, rekord, tokeny i osiągnięcia są zapisane w Claude Code osobno na każdym komputerze (nie w repo — repo jest publiczne),
więc sama instalacja na laptopie ich nie przeniesie. Przenosi je serwer rankingu:

1. Na komputerze z serią: `/pet-sync kod` — wysyła historię na serwer (ten sam, co ranking) i pokazuje linię
   `/pet-sync dolacz https://serwer#<klucz>`. Bez rankingu podaj serwer: `/pet-sync kod https://serwer`.
2. Na laptopie: wklej tę linię. Laptop pobiera serię i od tej pory oba komputery liczą ją razem.

Jak to się liczy: limit 5h jest jeden na konto, więc z każdego dnia bierzemy wyższy odczyt; tokeny są każdego komputera osobno,
więc się sumują; rekord to najwyższy. W rankingu jesteś jednym wierszem (wspólne id).
Synchronizacja co 5 minut i po każdej turze (najwyżej raz na minutę). `/pet-sync wyjdz` ją wyłącza.
**Klucz działa jak hasło do Twojej serii** — nie wysyłaj go innym.

Zmieniasz sposób instalacji (np. z folderu na marketplace)? Najpierw `/pet-sync kod`: wtedy seria jest też na serwerze
i w razie czego wróci przez `/pet-sync dolacz`.

## 🛸 Claudy w AntiGravity (`agy`)

Krab (albo popiersie Klaudii) stoi pod polem wpisywania w terminalu AntiGravity i ma tam własną serię, tokeny,
osiągnięcia i ranking. **Claude Code nie jest potrzebny.**

**Potrzebne:** `agy` i [Node](https://nodejs.org) 22.18+ (albo 23.6+; sprawdź: `node --version`).

1. Zainstaluj plugin w zwykłym terminalu:
   ```
   agy plugin install https://github.com/PiotrekPWP25/Claudy
   ```
2. Uruchom `agy` i wpisz `/pet` (w menu: `/claudy:pet`). Odpowiedź `🦀 Krab zamieszkał w agy` znaczy, że gotowe.
3. Uruchom `agy` od nowa. Krab stoi pod polem wpisywania.

**Aktualizacja:** zamknij wszystkie okna `agy` i wpisz tę samą komendę co w kroku 1. **Odinstalowanie:** `/pet-agy wylacz` w `agy`, potem `agy plugin uninstall claudy`.
Seria i ustawienia zostają w `~/.claudy`.

| Komenda w `agy` | Co robi |
|---|---|
| `/pet` | seria, dzisiejszy cel, tokeny, osiągnięcia i ranking |
| `/pet-okno`, `/pet-zamknij` | krab w okienku na pulpicie |
| `/pet-skin`, `/pet-kolor` | lista, a z nazwą zmiana, np. `/pet-kolor niebieski` |
| `/pet-klaudia`, `/pet-krab` | kto stoi pod polem wpisywania |
| `/pet-poglaszcz` | głaszcze 🥰 |
| `/pet-osiagniecia` | zdobyte i do zdobycia |
| `/pet-znajomi`, `/pet-sync` | ranking i wspólna seria, te same słowa i kody co w Claude Code |
| `/pet-agenci` | tokeny `agy` (i Claude Code, jeśli połączone) |
| `/pet-test` | tryb testowy |
| `/pet-agy wylacz` | chowa kraba spod pola wpisywania (`wlacz` przywraca) |

Odpowiada hook, zanim ruszy model, więc komendy nie zużywają tokenów. Ikonę ⚠ przed odpowiedzią dodaje samo `agy`.

- **Seria:** gdy konto ma limit 5h, dzień liczy się jak w Claude Code, od 80%. Gdy ma tylko limit tygodniowy, celem jest 80% dziennej porcji, czyli jednej siódmej tygodnia.
- **Tokeny:** input + output bez odczytów z cache, liczone po każdej turze od instalacji pluginu.
- Krab reaguje na stan `agy` (myśli, używa narzędzia, sprawdza, czeka na zgodę, błąd). Rusza się, gdy `agy` odświeża pasek, więc w spoczynku stoi. W terminalu węższym niż 68 kolumn jest sama linia tekstu.
- Aplikacja i IDE AntiGravity nie mają miejsca na kraba pod polem wpisywania.

**Razem z Claude Code** na tym samym komputerze: `/pet-agy wlacz` w Claude Code. Wygląd wybrany w jednym przechodzi do drugiego,
a krab w `agy` widzi też serię z Claude Code. Żeby w rankingu był jeden wiersz, połącz je przez `/pet-sync`; inaczej to dwa osobne.

**Ranking nie liczy tokenów `agy`:** nowa rozmowa zaczyna się tam od kilkunastu tysięcy tokenów, więc nie byłyby porównywalne z Claude'em.
Z `agy` idą do niego tylko nick, seria i rekord, a tokeny wyłącznie z Claude Code połączonego przez `/pet-sync`.

**Co jest czytane i wysyłane:** `agy` podaje pluginowi stan (także e-mail konta), ostatnią wiadomość i ścieżkę do logu rozmowy.
Claudy zapisuje w `~/.claudy` tylko limity, liczbę tokenów na dzień, wygląd i ustawienia rankingu. E-maila ani treści rozmów nie zapisuje.
Z siecią łączy się dopiero po `/pet-znajomi dolacz` albo `/pet-sync` i wysyła to samo co w Claude Code, ale bez tokenów `agy`.
Do ustawień `agy` dopisuje tylko `statusLine`, a cudzego paska nie nadpisuje.

### Tokeny AntiGravity w panelu Claude Code

`/pet-agenci wlacz` w Claude Code dodaje do panelu linię z tokenami AntiGravity z tego komputera: dziś i 7 dni.
Domyślnie wyłączone. To tylko podgląd: seria, osiągnięcia i ranking w Claude Code dalej liczą samego Claude'a.
Claudy czyta w tym celu logi `~/.gemini/antigravity*/brain/*/.system_generated/logs/transcript.jsonl` i zachowuje z nich tylko liczbę tokenów na dzień.

## Struktura

```
.claude-plugin/plugin.json   manifest moda
hooks/hooks.json             rejestruje moduł
hooks/register.tsx           panel / UI kraba
hooks/pet.ts                 logika serii, nastroju, skórek, tokenów i rysunki SVG
hooks/pixel.ts               krab i Klaudia jako pixel-art dla terminala (Raster, półbloki ▀)
hooks/klaudia.ts             Klaudia: rysunek SVG, miny (tsun/dere) i pozy rąk
hooks/raster.ts              mały rasteryzer SVG → piksele (Klaudia w terminalu, z wygładzaniem)
hooks/agents.ts              tokeny innych agentów: gdzie są logi i jak je czytać
hooks/agy.ts                 Claudy dla agy: rysunek, teksty, komendy i liczenie limitów
plugin.json, hooks.json      Claudy jako plugin agy (komendy w skills/, ukryte w Claude Code)
agy/*.mjs                    skrypty dla agy (Node): pasek, /pet, tokeny po turze, sieć, okienko
hooks/window.ts              okienko na pulpicie: strona, state.js, komendy otwarcia na Mac/Linux/Windows
.claude-plugin/marketplace.json  repo jako marketplace: /plugin install crab-pet --marketplace PiotrekPWP25/Claudy
docs/vtuber-research.md      research: anime VTuber zamiast kraba (modele, licencje, biblioteki)
tests/pet.test.tsx           testy moda
types/index.d.ts             typy PetData, Activity, LimitWindow, Friends, Board
server/server.mjs            kod serwera rankingu (Node 22+, SQLite, zero zależności)
server/server.test.mjs       testy serwera (node --test)
agy/agy.test.mjs             testy skryptów agy (node --test)
server/public/index.html     strona z rankingiem pod adresem serwera (dziś, tydzień, historia, CSV)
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
  Może siedzieć pod podścieżką (`https://example.com/crab/`), byle proxy przekazywało `/`, `/score`, `/board`, `/history`, `/export.csv`, `/sync/…`, `/health`.
- API: `POST /score`, `GET /board?group=&today=`, `GET /history?group=&from=&to=` (do 93 dni), `GET /export.csv?group=&from=&to=`,
  `PUT /sync/<klucz>/<komputer>`, `GET /sync/<klucz>`, `GET /health`.
- **Aktualizacja serwera**: `git pull` i restart (`docker compose up -d --build`). Nowe tabele tworzą się same, stare wyniki zostają.

**Strona z rankingiem** 🌐 — pod samym adresem serwera (np. `https://serwer/`) jest strona:
podium i lista na **dziś** i **tydzień**, a w **Historii** (7 / 30 / 90 dni) hala sław (kto wygrał najwięcej dni),
wykres tokenów grupy dzień po dniu, ranking każdego dnia i przycisk **Pobierz CSV** (otwiera się w Excelu).
Otwórz ją linkiem z zaproszenia (`https://serwer#grupa` albo `https://serwer#grupa#token`) albo wpisz grupę na stronie;
przeglądarka zapamięta grupę, a token nie zostaje w pasku adresu. Historia to zapisane wyniki dzienne z bazy,
więc obejmuje wszystko od momentu, gdy ktoś zaczął wysyłać wyniki. Odświeża się sama co minutę.

**Komendy:**
| Komenda | Co robi |
|---|---|
| `/pet-znajomi dolacz <serwer>#<grupa>[#token] <nick>` | dołącza do grupy i od razu wysyła wynik |
| `/pet-znajomi zaproszenie` | linia do wysłania znajomemu |
| `/pet-znajomi odswiez` | wysyła wynik i pobiera ranking teraz |
| `/pet-znajomi wyjdz` | przestaje wysyłać (wyniki zostają na serwerze) |

Wysyłane są tylko: nick, losowe id komputera, tokeny z ostatnich 7 dni, seria i rekord — najwyżej raz na minutę.
Kod grupy (i ewentualny token) działa jak hasło; bez kont, więc to zabawa dla znajomych, nie liga.
Ten sam nick w grupie to jeden wiersz (z kilku urządzeń liczy się najwyższy wynik dnia; z `/pet-sync` urządzenia sumują się w nim). Zwykły `http://` działa tylko dla `localhost`.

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

## Licencja

[MIT](LICENSE): możesz używać, zmieniać i rozpowszechniać, zostaw tylko informację o licencji i autorach.
