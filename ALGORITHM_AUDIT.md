# Audyt katalogu 3×3

Numery wariantów liczone od 1, według stanu sprzed poprawki. Dotyczy tabel bazowych React i ich kopii w app.js. Wartości ID, sygnatury oraz wyniki użytkowników pozostają bez zmian.

## OLL i PLL

- OLL 10.3 przeniesiony do 9. OLL 12.2 usunięty (narusza F2L), OLL 20.3 zaczyna się od M zamiast M′. OLL 41 Dalmation → Dalmatian.
- Poniżej podano ustawienie U przed algorytmem, gdy było potrzebne względem pierwszego wariantu. Obrót końcowy U w PLL jest dozwolony.

- OLL — duplikaty po normalizacji (14): 1.2, 5.2, 7.2, 10.2, 17.3, 18.3, 19.2, 20.2, 22.2, 27.2, 35.2, 39.4, 49.3, 55.3.
- OLL — uproszczenie 2′ do 2: 1.2, 2.2, 2.3, 4.2, 5.2, 7.2, 8.3, 10.2, 11.2, 11.3, 12.3, 13.2, 17.3, 18.2, 18.3, 19.2, 20.2, 20.3, 21.3, 22.2, 26.2, 27.2, 27.3, 27.4, 34.2, 35.2, 35.3, 39.4, 41.2, 49.2, 49.3, 50.2, 50.3, 53.3, 54.3, 55.2, 55.3.
- OLL — pre-AUF: 2.3 U, 3.2 U2, 8.3 U2, 9.2 U', 9.3 U', 11.2 U', 11.3 U2, 14.2 U2, 21.2 U, 21.3 U, 21.4 U, 23.2 U2, 23.3 U2, 24.2 U2, 25.2 U', 26.2 U', 26.3 U', 26.4 U, 29.2 U', 29.3 U', 29.4 U', 30.2 U, 30.3 U2, 34.2 U2, 35.3 U2, 39.2 U', 39.3 U', 40.2 U, 40.3 U, 41.2 U2, 43.2 U', 43.3 U', 43.4 U', 44.2 U2, 44.3 U2, 50.2 U2, 50.3 U2, 51.2 U2, 51.3 U2, 53.2 U', 53.3 U', 53.4 U, 54.2 U, 54.3 U.
- PLL — duplikaty po normalizacji (8): Ab.2, Gb.4, Gc.2, H.2, Ja.3, Rb.3, Ua.3, Ub.3.
- PLL — uproszczenie 2′ do 2: Ab.2, Gb.2, Gb.4, Gc.2, Gc.3, H.2, H.3, Ja.3, Ra.3, Rb.2, Rb.3, Ua.3, Ub.3, V.2, Z.2, Z.3.
- PLL — pre-AUF: Gb.2 U, Ra.2 U, Rb.2 U', Ua.2 U2, Ub.2 U2, Z.2 U, Z.3 U.

## F2L

Każdy wariant sprawdzono na wszystkich 41 ustawieniach, z zachowaniem krzyża i trzech pozostałych slotów. W razie potrzeby przywrócono orientację końcowym y. Po przeniesieniu 37.2 do 38 usunięto powtórzenie z 38.1.

| Poprzedni ID | Nowe ID kolejnych wariantów i ewentualny pre-AUF |
|---|---|
| 1 | 15, 15, 15 |
| 2 | 2, 2, 2 |
| 3 | 12, 12 |
| 4 | 5 |
| 5 | 13, 13 |
| 6 | 4, 4 |
| 7 | 11, 11 |
| 8 | 6, 6 |
| 9 | 14, 14 |
| 10 | 3 |
| 11 | 16, 16 |
| 12 | 1, 1 |
| 13 | 10, 10 |
| 14 | 7 |
| 15 | 9, 9, 9 |
| 16 | 8, 8 |
| 17 | 23 |
| 18 | 18, 18 |
| 19 | 21 |
| 20 | 20, 20 |
| 21 | 19, 19 |
| 22 | 22, 22 |
| 23 | 17, 17 |
| 24 | 24, 24 |
| 25 | 25, 25 |
| 26 | 26 (U), 26 (U) |
| 27 | 27 |
| 28 | 30 (U), 30 (U) |
| 29 | 28 (U), 30 (U) |
| 30 | 29 |
| 31 | 32, 32 |
| 32 | 31, 31 |
| 33 | 35 |
| 34 | 33, 35 |
| 35 | 36, 36 |
| 36 | 34, 34 |
| 37 | 37, 38 |
| 38 | 38, 38 |
| 39 | 40, 40 |
| 40 | 41, 39, 39 |
| 41 | 6 (U2), 41 |

## Advanced F2L

Dodatkowy katalog z recommendedAlgorithms.js (poza obecną listą 54 AF2L). Poniższe warianty wstawiały parę, ale naruszały już rozwiązany slot. Odfiltrowano je dla danego setupu. Jeżeli nie został żaden wariant, dodano odwrócenie setupu, oznaczone jako wygenerowane, bez przypisywania popularności.

- advanced-Vl: 4
- advanced-Pr: 3
- advanced-Vh: 1 → zastąpiono odwrotnością setupu
- advanced-Jl: 5
- advanced-Mn: 5
- advanced-Cn: 3
- advanced-Jt: 5
- advanced-Mh: 3, 4
- advanced-Tp: 1, 2
- advanced-Wm: 2
- advanced-On: 1, 2, 3
- advanced-Tn: 3, 4, 5
- advanced-Or: 1 → zastąpiono odwrotnością setupu
- advanced-Hj: 1
- advanced-Xj: 1 → zastąpiono odwrotnością setupu
- advanced-Sj: 1
- advanced-Hm: 5
- advanced-Hr: 1, 2, 3, 4, 5 → zastąpiono odwrotnością setupu
- advanced-Xh: 1, 2

## Notacja i dopasowanie

- Weryfikator i parser diagramów rozumieją teraz potrójne ruchy, w tym U3 = U′ oraz U3′ = U. Obsługa rotacji w cubeEngine.js uwzględnia też potrójne obroty.
- W reconstructionCatalog.js pomijanie skrajnych U po x/z mogło odrzucić prawidłowe dopasowanie. Uwzględniono orientację górnej ściany. Dotyczy bazowych PLL Ja.1, Na.2, rekomendowanych PLL Ja.4, Na.5, V.4, Y.4 i rekomendowanych OLL 1.5, 5.4, 7.4, 8.4, 8.5, 32.5, 33.5, 38.3, 49.5.
- Uproszczono równoważne sekwencje sąsiednich obrotów bez zmiany końcowego układu. Warianty rekomendowane OLL 4.1, 4.3, 7.4, 8.4, 9.3, 9.4, 10.3, 11.3, 14.3, 18.5, 19.4, 30.5, 33.4, 33.5, 34.2, 35.3, 35.5, 37.4, 37.5, 38.4, 39.3, 40.5, 41.5, 43.4, 44.5, 45.3, 45.5, 48.4, 50.5, 54.5 oraz PLL E.5, F.4, Ga.5, Gd.5, Rb.5, T.4, Y.4 i scdb-24.3–5. W OLL 18 ujednolicono Dw do d.

## Powtórzenie testów

W folderze `react` uruchom `npm run test:algorithms`. Po zmianach testy obejmują 252 wpisy bazowe, 595 rekomendacji i 490 wpisów Advanced F2L. Te same ruchy mogą występować w katalogu bazowym i w rekomendacjach. Sprawdzanie duplikatów dotyczy wariantów w ramach jednej listy przypadku. Zgodność z przypadkiem oznacza zgodność z sygnaturami i ustawieniami w aplikacji.
