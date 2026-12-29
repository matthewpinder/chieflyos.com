# chieflyos.com

The waitlist site for **Chiefly**. Plain HTML, CSS and JavaScript: no framework, no build step, no trackers, no third-party requests. GitHub Pages serves it from `main`.

## Files

- `index.html`: the homepage copy, including the email demo, the privacy boundary, pricing, and a note from Matthew, signed Matthew.
- `paper/index.html`: status page for the philosophy paper (`/paper/`). The paper is not public yet.
- `llms.txt`: a short description for answer engines. Outcomes only.
- `styles.css`: the look (colours and easing at the top).
- `app.js`: the mark, the scroll effects and the sign-up form.
- `boot.js`: marks the page as scripted. Content stays visible if a later script fails. There is no start-up overlay.
- `img/`: the C mark (`chiefly-mark.svg`) and favicons. The share image is `og-card.png` (1200×630) at the site root.
- `sitemap.xml`: the public pages. `robots.txt` points at it.
- `get/caeb84fe6ae6b7770dd364de7bdfa645/`: the friend-testing download. Unlinked, `noindex`, and disallowed in `robots.txt`.
- `fonts/`: Inter (SIL Open Font License, `OFL.txt`), served from this site.
- `CNAME`: the custom domain.
- `supabase/migrations/`: columns Matt runs by hand. See below.

## Sign-ups

The form posts `{ email, source }` to the `waitlist` table in the Supabase project `lvypvstiaqwjtprhjmdo`. `source` is `hero` or `final` on the homepage, `paper` on `/paper`, and `vision` on `/vision`. The migrations in this repo do not put a check constraint on `source`. `/rename` redirects home and has no form.

Mac, Windows, or Both is optional and starts with nothing selected. When someone picks one, the row also gets `platform` as `mac`, `windows`, or `both`.

When the landing URL has them, the same row also gets `utm_source`, `utm_medium`, `utm_campaign`, and `utm_content`. Each is trimmed to 200 characters. Empty values are left off. The `/paper` form always sends `utm_content` as `paper`, and the `/vision` form always sends `vision`, so a link with a different `utm_content` does not replace that tag. The other three still come from the landing URL. If the landing URL has `twclid` (the X click id), that value is stored too, trimmed to 500 characters.

Those tags are kept in first-party session storage for the visit, so a signup still records the landing source if the person opens another page on this site first. Nothing is sent until they join.

`referrer` is the site that linked here: origin and path only, trimmed to 500 characters. The query string is dropped, so a token in the referring URL is not stored.

All of those fields are optional. The key in `app.js` is the publishable key. It can only add an email: row-level security allows insert only, so nobody can read, change or delete the list from the browser. Duplicate emails are rejected.

If `utm_medium`, `utm_campaign`, `referrer`, `platform`, `build_with_me`, or `twclid` are not columns yet, PostgREST answers `PGRST204` (or Postgres `42703`). The form drops the missing column and tries again, so the email still saves. `utm_source` and `utm_content` are not dropped; those columns are already there.

`build_with_me` is the optional “Build with me” box. It is sent only when ticked, as boolean `true`. Unticked sends nothing for that field.

To see each row, open that project in the Supabase dashboard, then Table Editor → `waitlist`. Totals, signups per day, and signups per campaign tag are on the private counter. See below.

The headline is “All clear.” After a sign-up the page says “You’re on the list. We’ll tell you when it opens.” and offers a button that copies `https://chieflyos.com/?utm_source=referral`. Joining the waitlist does not lock a price.

## SQL to run before the new fields will store

The site accepts sign-ups either way. Run this once in the Supabase dashboard so `utm_medium`, `utm_campaign`, and `referrer` are kept. Dashboard → SQL Editor → New query → paste → Run. The same statement is in `supabase/migrations/20261015180300_waitlist_attribution.sql`. It is safe to run more than once.

```sql
alter table public.waitlist
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists referrer text;

comment on column public.waitlist.utm_medium is 'utm_medium from the signup page URL. Optional.';
comment on column public.waitlist.utm_campaign is 'utm_campaign from the signup page URL. Optional.';
comment on column public.waitlist.referrer is 'Referring origin and path at signup. Optional. Query strings are not stored.';

notify pgrst, 'reload schema';
```

`platform` is the same kind of optional column. Run this once so a Mac, Windows, or Both choice is kept. The same statement is in `supabase/migrations/20261015213000_waitlist_platform.sql`.

```sql
alter table public.waitlist
  add column if not exists platform text;

comment on column public.waitlist.platform is
  'Optional computer choice at signup: mac, windows, or both. Null if they skipped it.';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'waitlist_platform_check'
      and conrelid = 'public.waitlist'::regclass
  ) then
    alter table public.waitlist
      add constraint waitlist_platform_check
      check (platform is null or platform in ('mac', 'windows', 'both'));
  end if;
end
$$;

notify pgrst, 'reload schema';
```

`build_with_me` is the same kind of optional column. Run this once so a ticked box is kept. The same statement is in `supabase/migrations/20261015233000_waitlist_build_with_me.sql`. Do not run it from here. Paste it in the Supabase SQL editor.

```sql
alter table public.waitlist
  add column if not exists build_with_me boolean;

comment on column public.waitlist.build_with_me is
  'Optional. True when they opt in to vote on what is next and join early tests. Null if they left the box unticked.';

notify pgrst, 'reload schema';
```

Existing insert policies cover the new columns. Sign-ups are a direct insert. There is no signup RPC. Nothing else has to change in the dashboard unless a policy or grant lists columns by name. In that case, add `platform` and `build_with_me` and leave the policy insert-only.

## Private signup counter

Signup totals are not shown anywhere on the public site. After the ads SQL below has been run, open `https://chieflyos.com/counter/` and enter the passphrase you set in Supabase. The page shows the total, signups per UTC day, and signups per `utm_source` / `utm_medium` / `utm_campaign` / `utm_content`, plus how many of those rows carried an X click id. It never shows emails.

`/counter/` is unlinked, `noindex`, and disallowed in `robots.txt`. The public key still cannot read the `waitlist` table. The counter calls `waitlist_counter`, which checks the passphrase and returns counts only.

Until that SQL is run, `/counter/` will say the counter is not set up. Dashboard SQL still works as a fallback after `created_at` exists:

```sql
select count(*) as total from public.waitlist;

select (created_at at time zone 'utc')::date as day, count(*) as signups
from public.waitlist
group by 1
order by 1;

select
  coalesce(nullif(utm_source, ''), '(none)') as utm_source,
  coalesce(nullif(utm_medium, ''), '(none)') as utm_medium,
  coalesce(nullif(utm_campaign, ''), '(none)') as utm_campaign,
  coalesce(nullif(utm_content, ''), '(none)') as utm_content,
  count(*) as signups
from public.waitlist
group by 1, 2, 3, 4
order by signups desc;
```

## SQL to run before the ads test

The site accepts sign-ups either way. Run this once in the Supabase dashboard so signup time, `twclid`, and the private counter exist. Dashboard → SQL Editor → New query → paste the contents of `supabase/migrations/20261229020000_waitlist_ads_counter.sql` → Run. It is safe to run more than once.

Then set the counter passphrase. Replace `YOUR_LONG_PASSPHRASE` with at least 12 characters. Keep it offline. Do not commit it.

```sql
insert into public.waitlist_counter_auth (id, pass_sha256)
values (
  true,
  encode(sha256(convert_to('YOUR_LONG_PASSPHRASE', 'UTF8')), 'hex')
)
on conflict (id) do update
set pass_sha256 = excluded.pass_sha256;
```

Rows that were already on the list get `created_at` set to the time you run the migration. Per-day totals before that are not recoverable.

There is no X pixel on this site. First-party campaign tags and the click id are enough to see which ad produced a waitlist signup. An X pixel would send visit and conversion events to X, which can help X optimize delivery, and it would also be a third-party tracker. Leave it off unless you later decide that tradeoff is worth it.

## Homepage slots

The price section is “Launch prices won’t go back down.” First 100 buyers: Regular $199 / Student $69. After that: Regular $299 / Student $99. The same line appears wherever a price appears. There is no buy button. The waitlist does not reserve the first-100 price.

The ask-before demo is `#boundary`. It is a sample request, “Send the follow-up email to Sam?”, with Approve, Refuse, and Reset. Approve says “Approved in this demo. No email was sent.” Nothing is sent. It does not use the network.

“How install will work” sits lower on the homepage. It describes the path. It is not a download button, and it does not link to `/download/` while that page is hidden.

Timing on the page is “Launching soon. Waitlist first.” There is no date and no countdown. `launchWhen()` in `app.js` leaves any countdown node blank. Joining is free and does not lock in a price.

After someone joins, the thank-you says “You’re on the list. We’ll tell you when it opens.” It does not show how many spots are left, and it does not say the first 100 keep a price.

`testimonials.js` is the only place quotes go. The list is empty. The homepage section stays hidden until an item has both a `quote` and a `name` from a real person. Do not invent either.

`/rename` is a meta refresh to the homepage, so an old link does not 404. It is not in the menu or the footer. `/local-chatgpt-alternative` is the same kind of refresh, to `/on-your-computer/` (“What works offline, and what needs a connection”). The old share images for those two URLs are gone.

`/paper/` is a status page for the philosophy paper, which is with a professor for review. Its form is tagged `utm_content=paper`. The sitemap leaves this placeholder out until there is a paper to read.

`/vision/` is where Chiefly is going. No dates. It is public. The logo menu includes Vision. `/leave/` is the right to leave: export, then uninstall. It stays off the menu until launch.

Public directory URLs use a trailing slash in canonicals, Open Graph URLs, the sitemap, and internal links. Internal waitlist links do not add `utm_source=seo`.

## The LAUNCH flag

`launch.js` holds one switch: `LAUNCH`. It is `false`.

`/privacy` is already public. The waitlist collects emails, so the page is linked in the footer and under each form, listed in the sitemap, and allowed to be indexed. Legal review is still recommended before those words are treated as final. The page says effective date December 29, 2026. Removal is `matt@chieflyos.com`.

While `LAUNCH` is false, Download, Welcome, Terms, and Support are built and are not linked from the site. Leave is the same: unlinked, `noindex`, and not in the sitemap. Footer and menu links marked `data-launch-link` (Download, Welcome, Terms, Support, Leave) stay hidden until `launch.js` adds `launched` on the `html` element.

`/welcome`, `/download`, `/terms`, and `/leave` also redirect home while `LAUNCH` is false. `launch.js` is loaded without `defer` on those four pages and calls `location.replace("/")`. Each page has `noindex` and a `<noscript>` refresh for browsers with JavaScript off. The pages are not deleted. On launch day, remove `noindex` and the noscript refresh, then set `LAUNCH` to true. Until then, a visitor with JavaScript never sees the unfinished copy.

The homepage does not show a film until the video file exists. There is no “Not up yet” slot.

- `/download`: the button for this computer, the warning steps, system requirements as TBD
- `/welcome`: after purchase
- `/terms`: plain language. Legal review needed before it is public.
- `/support`: contact and bug reports both go to `matt@chieflyos.com`

`/leave` is hidden with the other unfinished pages until `LAUNCH` is true. Contact there is `matt@chieflyos.com`. The vision page still says you can export and uninstall. Its link to `/leave` is a `data-launch-link`, so it appears when the page is public.

Set `LAUNCH` to `true` on launch day. Every link whose text is exactly “Join the waitlist” becomes “Get Chiefly”. Paste the Gumroad link into `GET_URL`. Until that link exists, Get Chiefly opens `/download`. The email form button stays “Join the waitlist”, because it still saves an email. A “Privacy” link is not switched.

The same switch shows the footer links Download, Welcome, Terms, Support, and Leave. They are in the HTML with `hidden` until then. Privacy is already shown.

Also, before you call the remaining pages public: remove `noindex` on each one, add them to `sitemap.xml`, and replace `[date of merge]` on `/terms`. Contact and bug reports already go to `matt@chieflyos.com`.

The email form is unchanged by the flag.

## Friend download

Invited friends get the test build at `/get/caeb84fe6ae6b7770dd364de7bdfa645/`. Nothing else on the site links there. `robots.txt` skips the whole `/get/` folder, so the full address is not published in that file. The page also asks crawlers not to index it. The sitemap leaves it out. This page stays reachable while `LAUNCH` is false. `/download` still redirects home until launch.

Each friend gets a different code. `get/caeb84fe6ae6b7770dd364de7bdfa645/gate.js` stores only the SHA-256 of a code, never the code itself. The page drops capital letters, spaces, and hyphens, then hashes what is left.

The three hashes already in `CODE_HASHES` are samples. The matching sample codes are not in this repository. Replace every sample hash before you invite people. Do not invent codes in the repo.

`DOWNLOAD_URL` in that same file is a placeholder. This repo and its releases have no installer file and no real download address. Replace the placeholder before friends can download. Until then, a valid code still shows the install steps, and the page says the file is not posted yet.

### Add a friend

1. Make a 16-character code from `abcdefghjkmnpqrstuvwxyz23456789` (no `i`, `l`, `o`, `0`, or `1`). Keep it that long: the hash is in this public repo, and a short code can be guessed from it. You can send the code in groups of four, with hyphens.
2. Hash the 16 characters only, lowercase, UTF-8, with no extra newline.
3. Add that hash as one new line in `CODE_HASHES`.
4. Push to `main`.
5. Send that friend the page address and their code. Do not commit the code.

PowerShell, to make a code and its hash:

```powershell
$alphabet = "abcdefghjkmnpqrstuvwxyz23456789".ToCharArray()
$bytes = New-Object byte[] 16
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$code = -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
$sha = [Security.Cryptography.SHA256]::Create()
$hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($code)) | ForEach-Object { $_.ToString("x2") })
$grouped = $code -replace '(.{4})(?!$)', '$1-'
"$grouped"
$hash
```

Mac or Linux, if you already have the 16 characters:

```sh
printf '%s' 'abcdefghjkmnpqrs' | shasum -a 256
```

That string is a stand-in. Hash the real 16 characters the same way.

### Revoke one friend

1. Open `get/caeb84fe6ae6b7770dd364de7bdfa645/gate.js`.
2. Delete that friend's hash line. Leave every other line as it is.
3. Push to `main`.

That code stops working when GitHub Pages finishes updating. Everyone else's code still works. A copy they already saved stays on their computer. To take the file itself down, change the storage address below and push.

### Where the file lives

The installer is not in this repo. Upload it to object storage at a long random address, then set `DOWNLOAD_URL` in `gate.js` to that address. Cloudflare R2 fits: listing turned off, object key a long random string. This page is the only place that links to it.

Uploading a new build to the same address does not need a site change. To cut off an old link, upload to a new key, change `DOWNLOAD_URL`, and push.

Pulling a release into the site at deploy time would add a build this repo does not have, and would publish the installer on chieflyos.com. Storage keeps the file off the site. The tradeoff is that `DOWNLOAD_URL` sits in `gate.js`, so anyone who can read this repository can see it.

The check runs in the browser. It keeps someone who only opens the page from downloading. It does not stop someone who reads the page source or this repository. If you later need a real check, a small server can take the code and hand back a short-lived download link, and the page would no longer contain the file address.

## Check it locally


```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

Browser regression tests need `playwright-core` and Chrome or Chromium. They mock every waitlist submission and never call the live endpoint.

```sh
CHROMIUM_PATH=/usr/bin/google-chrome node --test --test-concurrency=1 test/privacy-mobile.test.cjs test/site.test.cjs
```
