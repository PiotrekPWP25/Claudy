# crab-pet 🦀

Mod do aplikacji Claude (Code tab): zielony krab obok czatu, który rośnie razem z Twoją codzienną serią.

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
hooks/pet.ts                 logika serii, nastroju, skórek i rysunki animacji
tests/pet.test.tsx           testy
types/index.d.ts             typy PetData, Activity, LimitWindow
```

## Instalacja

Skopiuj folder do `~/.claude/mods/crab-pet` i otwórz kraba komendą `/pet`.

## Synchronizacja

```powershell
.\sync.ps1                                 # mod -> repo, pokazuje zmiany
.\sync.ps1 -Push -Message "opis zmiany"    # mod -> repo + commit + push
.\sync.ps1 -Install                        # repo -> ~/.claude/mods/crab-pet
```

