# Konfiguracja logowania Google i usuwania konta

## Logowanie przez Google

1. Otwórz [Google Cloud Console](https://console.cloud.google.com/) i wybierz albo utwórz projekt dla aplikacji.
2. Otwórz **Google Auth Platform** i skonfiguruj informacje o aplikacji oraz odbiorców. Gdy aplikacja jest w trybie testowym, dodaj konta Google, które mają móc ją testować, jako użytkowników testowych.
3. W sekcji **Clients** utwórz klienta OAuth typu **Web application**.
4. W polu **Authorized JavaScript origins** dodaj:
     `zr`
5. W polu **Authorized redirect URIs** dodaj:
   `https://zpakjerzqaydyylizbrj.supabase.co/auth/v1/callback`
6. W projekcie Supabase otwórz **Authentication → Sign In / Providers → Google**, włącz Google oraz wpisz otrzymane **Client ID** i **Client Secret**. Zapisz ustawienia.
7. W aplikacji sprawdź przycisk **Continue with Google**. Logowanie e-mailem i hasłem oraz tryb gościa pozostają dostępne.

Klucz **Client Secret** wpisuj tylko w ustawieniach dostawcy Google w Supabase. Nie umieszczaj go w kodzie aplikacji ani repozytorium i nie przesyłaj go na czacie. Google może wymagać dodatkowej weryfikacji przed udostępnieniem aplikacji osobom spoza grupy testowej. Zobacz [instrukcję konfiguracji Google w Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

## Usuwanie konta

W SQL Editor w Supabase uruchom zawartość pliku [`supabase/account_management.sql`](supabase/account_management.sql). Tworzy on funkcję dostępną wyłącznie dla zalogowanego użytkownika. Funkcja usuwa tylko konto osoby, która ją wywołuje, i wymaga sesji utworzonej w ciągu ostatnich dziesięciu minut. Klucz obcy `cube_solves`, skonfigurowany przez `supabase/schema.sql`, powoduje usunięcie wyników użytkownika z chmury razem z kontem.

Usunięcie konta nie usuwa danych z przeglądarki ani kopii na innych urządzeniach. Aplikacja prosi o wyraźne potwierdzenie i zaleca wyeksportowanie kopii zapasowej przed usunięciem konta.
