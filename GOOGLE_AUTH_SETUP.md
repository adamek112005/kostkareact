# Google sign-in and account deletion setup

## Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/), select or create the project for the app.
2. Open **Google Auth Platform** and configure the branding and audience. While the app is in testing, add the Google accounts that should be able to test it as test users.
3. In **Clients**, create an OAuth client of type **Web application**.
4. Add this authorized JavaScript origin:
   `https://adamek112005.github.io`
5. Add this authorized redirect URI:
   `https://zpakjerzqaydyylizbrj.supabase.co/auth/v1/callback`
6. In the Supabase project's **Authentication → Sign In / Providers → Google**, enable Google and enter the Google **Client ID** and **Client Secret**. Save the settings.
7. Test **Continue with Google** in the application. The existing email/password flow and guest mode remain available.

The Google Client Secret belongs only in the Supabase provider settings. Never commit it, put it in the browser app, or share it in chat. Google may require additional verification before an app can be used outside its testing audience. See [Supabase's Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

## Account deletion

Run the contents of [`supabase/account_management.sql`](supabase/account_management.sql) in the Supabase SQL Editor. It creates a function callable only by an authenticated user, deletes only that user, and requires a session created in the last ten minutes. The `cube_solves` foreign key established by `supabase/schema.sql` removes that user's cloud results when the account is deleted.

Deletion does not erase browser data or copies on other devices. The app asks for explicit confirmation and recommends exporting a backup before deletion.
