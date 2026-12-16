# English Mastery 1.2

40 fiszek, logowanie e-mail i hasło, zapis w Supabase, powtórki SRS, Fiszki, Quiz, Ze słuchu, Wpisz odpowiedź, dwa kierunki, wymowa słów i zdań, losowanie, powtórka trudnych i motyw jasny/ciemny. Identyfikatory fiszek i tabela postępów nie zmieniły się.

## Synchronizacja
- Każda ocena zapisuje się natychmiast. Kolejna fiszka pojawia się po potwierdzeniu przez serwer.
- Postępy pobierają się po zalogowaniu, powrocie do aplikacji, odzyskaniu połączenia i co 30 sekund, kiedy strona jest widoczna. Przycisk „Pobierz postępy” jest opcjonalny.
- Synchronizacja aktualizuje bieżący zakres, zachowując niezmienioną fiszkę i wynik sesji. Nie przywraca fiszek już ocenionych w tej sesji.
- Cofnij ostatnią ocenę (w bieżącej sesji): przywraca poprzedni stan w bazie lub usuwa nowy rekord. Przy zmianie zakresu, zakończeniu sesji lub nowszej ocenie na drugim urządzeniu cofanie ostatniej oceny nie jest dostępne. Zapis i cofnięcie nie nadpisują równoczesnej nowszej zmiany.
- Wymagany jest internet. Przy błędzie zapisu aplikacja nie przechodzi automatycznie dalej. Nie ma kolejki offline.

## Publikacja
Settings > Pages: Deploy from a branch, main / root. W Supabase Authentication > URL Configuration ustaw adres opublikowanej strony jako Site URL oraz Redirect URL. Schema SQL jest już wdrożony — nie uruchamiaj go ponownie. Repozytorium publiczne zawiera kod i słownictwo, nie dane użytkowników. Klucz publishable jest publiczny. 

Wymowa zależy od głosów dostępnych w przeglądarce. Odstępy SRS są uproszczone. 

## Testy
Uruchom `node tests/sync.test.cjs`. Test korzysta z symulacji DOM i Supabase; nie modyfikuje prawdziwej bazy. Bieżące pliki aplikacji: `index.html`, `app-v12.js`, `style-v12.css`; poprzednie pliki JS/CSS zachowano dla kart przeglądarki z wersją 1.1.1.
