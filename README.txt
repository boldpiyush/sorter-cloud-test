SORTER CLOUD — TEST PROTOTYPE (based on Sorter V18)
This is a separate copy, not a replacement for the current working V18.

1. Extract all files together. For the easiest reliable test, host the folder on
   a secure static web host (HTTPS), or run a local server:
   Open a terminal in this folder, run: python -m http.server 8000
   Open http://localhost:8000/index.html in Chrome or Edge.
   Opening index.html directly via file:// is not recommended.
2. Sign in with the test user's email and password created under Supabase Auth.
   Do not use the Supabase dashboard/database password.
3. Create a fictional material or party record. Wait for the footer to say
   Saved locally & synced. In Supabase Table Editor, check sorter_workspaces.
4. Open mobile.html (same hosted folder, or localhost for desktop testing),
   sign in with the same test user. Refresh or wait ~10s.
5. To access the phone independently, publish the whole folder on an HTTPS
   static host. Visit <host>/mobile.html on the phone. Do not publish backup files.
6. Existing V18 records have NOT been moved. Export a .sorter backup from V18
   and import a COPY from the new desktop Settings > Restore backup only after
   the dummy tests succeed. Importing replaces the workspace's current data.
7. Export independent backups regularly.

Design: one workspace snapshot per authorized account. Local IndexedDB is
account-specific, cloud writes compare the previous revision. Mobile is a
read-only UI but a user with the owner login retains write privileges in API.
Offline edits while signed in stay local and retry on reconnection. A new page
load requires online sign-in; mobile data is not cached for offline viewing.
No automatic conflict merge; if a conflict occurs, export the local backup,
then use Load cloud copy only if you intend to replace local data. One desktop
writer/tab per account during prototype testing. Do not upload actual client
records until account isolation, recovery and conflict tests pass. Data is not
encrypted separately on-device. Snapshots include photos and attachments;
sync is capped at 4 MB in this prototype (local saves are still available).
Sign-in tokens are held in memory and not persisted between page reloads.
The publishable key is public; user identity and RLS protect private access.
No service-role key or password is included.
