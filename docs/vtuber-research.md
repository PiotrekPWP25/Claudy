# Research: anime VTuber zamiast kraba

Stan: grudzień 2026. To tylko research, nic z tego nie jest jeszcze w modzie.
Licencje mogą się zmienić, więc przed użyciem modelu przeczytaj jego aktualne warunki.

## TL;DR

- **Da się, ale tylko w okienku `/pet okno`.** Panel w aplikacji przyjmuje SVG, a terminal pixel-art, więc modelu 3D ani Live2D tam nie pokażesz.
  W okienku (Chrome/Edge w trybie `--app`) działa WebGL, więc model 3D albo Live2D się wyświetli.
- **Rekomendacja:** model **VRM na CC0** (np. próbne modele VRoid) w okienku przez `@pixiv/three-vrm`.
  W panelu i terminalu zostaje rysowana chibi-wersja tej samej postaci, w SVG i pixel-arcie, tak jak dziś krab.
- **Licencja:** CC0 jest najbezpieczniejsze, bo repo jest publiczne i znajomi je pobierają.
  Uważaj na modele „do użytku osobistego”: wrzucenie ich do publicznego repo to już redystrybucja.

## Modele

| Model | Format | Licencja | Co wolno | Uwagi |
|---|---|---|---|---|
| Próbne modele VRoid Studio ([OpenGameArt](https://opengameart.org/content/vroid-studio-cc0-models)) | VRM (3D) | CC0 | wszystko, także w publicznym repo | Do edycji w darmowym VRoid Studio. Elementy presetów samego VRoid **nie** są CC0 ([wytyczne VRoid](https://vroid.com/en/studio/guidelines)). |
| [open-source-avatars](https://github.com/toxsam/open-source-avatars) (m.in. kolekcja 100Avatars) | VRM / GLB | głównie CC0, część CC-BY | zależy od kolekcji | Rejestr wielu kolekcji; licencję sprawdzaj dla każdego modelu. Styl raczej low-poly niż anime. |
| Modele z VRoid Hub | VRM | każdy model ma inną | według metadanych VRM | Licencja jest wpisana w pliku VRM ([warunki VRM](https://developer.vroid.com/en/guidelines/conditions_of_use.html)): sprawdź „redistribution” i „modification”. |
| Hiyori, Mao i inne próbki Live2D ([warunki](https://www.live2d.com/en/learn/sample/model-terms/)) | Live2D (2D) | licencja próbek Live2D | za darmo dla osób prywatnych i małych firm (< 10 mln jenów obrotu), z podaniem autora | Hiyori **nie wolno modyfikować**. Do wyświetlania potrzebny jest Cubism Core, który ma własną, zamkniętą licencję. |
| Aka z Inochi2D ([przykładowe modele](https://awesome.ecosyste.ms/projects/github.com%2Finochi2d%2Fexample-models)) | Inochi2D (2D) | CC BY 4.0 | wszystko, z podaniem autora | W pełni otwarty format i silnik. Słabsze wsparcie w przeglądarce niż Live2D. |

## Biblioteki do okienka

- [`@pixiv/three-vrm`](https://www.npmjs.com/package/@pixiv/three-vrm) (MIT): ładuje VRM do three.js; mimika (`happy`, `sad`, `surprised`), mruganie i ruch głowy.
- [`pixi-live2d-display`](https://github.com/guansss/pixi-live2d-display) (MIT): Live2D na PixiJS, z animacjami ruchu i ekspresjami.
  Do tego potrzebny jest Cubism Core od Live2D, a tego pliku nie wolno wrzucić do repo bez ich zgody.

## Jak by to weszło do Claudy

1. **Stany zostają te same.** Nastrój (`happy` / `hungry` / `sad`), czynności (myśli, koduje, maluje, planuje) i reakcje (`oops`, `party`, `love`)
   to już gotowa lista emocji. W VRM odpowiadają im ekspresje i krótkie animacje (np. machanie przy `party`).
2. **Okienko:** `crab.html` ładuje three.js i three-vrm z pliku obok (bez CDN, offline) oraz model `.vrm`.
   Przeglądarka blokuje `fetch` z `file://`, więc są dwie drogi:
   - flaga `--allow-file-access-from-files` w `launchers()`, która działa tylko w Chrome/Edge;
   - model zakodowany w base64 w skrypcie `model.js` ładowanym przez `<script>`, tak jak dziś `state.js`. Działa wszędzie, ale plik jest ok. 33% większy.
3. **Panel i terminal:** ręcznie narysowana chibi tej postaci w SVG i pixel-arcie 38×28, w miejsce kraba (nowy „skin” albo osobny tryb).
4. **Rozmiar:** typowy VRM z VRoid ma 10–30 MB. Do repo lepiej wziąć mały model albo pobierać go przy pierwszym `/pet okno`,
   tylko z zaufanego adresu i z podaną licencją.

## Ryzyka

- Licencje „do użytku osobistego” blokują publiczne repo. Bierz CC0 albo CC-BY.
- Live2D wymaga zamkniętego Cubism Core, czyli kłopot z licencją i z dystrybucją.
- WebGL w okienku zużywa więcej CPU/GPU niż dzisiejsze SVG. Przyda się limit klatek (np. 30 fps) i pauza, gdy okno jest w tle.
