# Turning on two-way Google Calendar

Jobs show in a calendar called Homebase in the person's Google account. Moving or renaming one in either place changes both, and an event added there becomes a job. It is **off** until step 5, and the app doesn't mention it before then. Sign-in must already work (see `CLOUD-SETUP.md`).

Homebase asks for one permission, `calendar.app.created`: it can make its own calendar and see only that one. It syncs while Homebase is open, after each account sync.

It has been tested against a pretend Google only, never the real one. Steps marked **check** are where Google's or Supabase's screens may differ.

1. **Google Cloud, the project that already has Homebase's sign-in.** Turn on the **Google Calendar API**. Under Google Auth Platform, Data Access, add the scope `https://www.googleapis.com/auth/calendar.app.created` (**check** whether it is listed as sensitive).
2. **Make a second OAuth client** (Clients, Create client, Web application), kept apart from the sign-in one. Under **Authorized redirect URIs** add `https://<owner>.github.io/homebase/settings/calendar`, and for local testing `http://localhost:5190/settings/calendar`.
3. **Supabase, SQL editor:** run `supabase/sql/004_google_calendar.sql`.
4. **Supabase, Edge Functions:** make a function named `google-calendar` from `supabase/functions/google-calendar/index.ts`, with **Verify JWT** off. Add two secrets from step 2: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The secret goes nowhere else.
5. **Switch it on:** add the repository variable `VITE_GOOGLE_CALENDAR_CLIENT_ID` (the client id, which is public) and run the deploy again. Everyone is asked to agree to the updated privacy policy.
6. **Test with your own account.** Connect, move a job in Google and press Sync now, move one in Homebase, add an event, mark a job done, undo it, then disconnect.

**Before the public can use it, Google has to review the app** (Google Auth Platform, Verification Center). It asks for the published privacy page, so `VITE_PRIVACY_CONTACT` and the other legal values have to be set, and usually a short video. Until then only the test users you list can connect, and Google makes them connect again every 7 days.

**Limits.** All-day events only: a time someone sets in Google is ignored, and is removed when the job's date next changes. Only a job's next date is shown, because the one after depends on when it gets done. Repeating events made in Google are left alone.
