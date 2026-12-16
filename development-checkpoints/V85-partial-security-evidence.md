# V85 partial security evidence — staging only

Not a completed release. All 51 public/commerce tables RLS enabled; zero anonymous direct write grants; four media buckets private. Health advisor zero findings. Security advisor 44 no-policy informational findings, 6 anonymous and 72 authenticated privileged function warnings, leaked-password warning. Staging Free plan rejects leaked-password protection; owner verified UI; production verification required before launch.

Six anonymous public RPC definitions reviewed. Invalid identifier: all six returned no private data. Fictional unpublished claimed memorial: all six denied content or returned private status, even with individual visibility flags enabled. First fixture rejected by valid_claimed_device constraint; corrected fixture passed. Fictional unclaimed and disabled devices: six assertions each passed (content/activity/tree/media/portrait withheld and correct lookup status). All fixture transactions rolled back. No existing memorials changed.

Outstanding: authenticated cross-account and role authorization, per-item media and signed URL checks, backup/media isolated restore, full browser and mobile regression, V84 completion, V86–V89 implementation. Owner authorizes routine staging changes and tests without intermediate approval; no production, payment activation or public launch. No background execution claimed.
