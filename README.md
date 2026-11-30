# crab-pet 🦀

Mod do aplikacji Claude (Code tab): zielony krab obok czatu, który rośnie razem z Twoją codzienną serią.

- Dzień liczy się do serii po **3 zakończonych turach** (strefa czasowa Europe/Warsaw).
- Nastrój kraba: **happy** (dziś zaliczone), **hungry** (seria trwa, dziś jeszcze nie), **sad** (brak serii).
- Skórki odblokowywane serią:
  | Skórka | Seria |
  |---|---|
  | Zielony | 0 dni |
  | Neon (poświata) | 3 dni |
  | Dron SwarmHub (wirniki) | 7 dni |

## Struktura

```
.claude-plugin/plugin.json   manifest moda
hooks/hooks.json             rejestruje moduł
hooks/register.tsx           panel / UI kraba
hooks/pet.ts                 logika serii, nastroju i skórek
tests/pet.test.tsx           testy
types/index.d.ts             typ danych PetData
```

## Instalacja

Skopiuj folder do `~/.claude/mods/crab-pet` i otwórz kraba komendą `/pet`.

## Synchronizacja

```powershell
.\sync.ps1                                 # mod -> repo, pokazuje zmiany
.\sync.ps1 -Push -Message "opis zmiany"    # mod -> repo + commit + push
.\sync.ps1 -Install                        # repo -> ~/.claude/mods/crab-pet
```

