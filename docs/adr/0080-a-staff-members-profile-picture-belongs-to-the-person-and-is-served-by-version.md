# A Staff member's profile picture belongs to the person and is served by version

Status: accepted, 2026-12-17. Built on [#3671](https://github.com/markgoho/doula-cloud/issues/3671).

A Staff member can add a picture of themselves. It shows wherever the person icon (`Avatar`) stands for them: the navigation foot, the Staff list, Clients, On call, Tonight on the Overview ([#4352](https://github.com/markgoho/doula-cloud/issues/4352)), the Schedule, the Client page, and a Client's own portal, where a Client sees their Doula. A Client keeps the colored icon. No one else can set or remove a Staff member's picture.

## The decision

**The picture is one fact about one person, kept in the object store under a version, read through addresses that name the version, and shown over the icon, never in its place.**

- **It belongs to the person.** `staff.picture_version` (uuid, null for no picture) on the Staff row, not on a Membership: the picture goes with the person to every Practice they work at, for the reason the work state does ([#437](https://github.com/markgoho/doula-cloud/issues/437)).
- **One column does three jobs.** The version is the object's name (`staff-pictures/<staffId>/<version>.jpg` in the existing attachments bucket), the cache key in the address (`?v=<version>`), and, for a Client, the opaque token that stands in for a staff id, because the portal never exposes one. A replacement writes the new object, commits the row, and then deletes the old object, so a failure at any step leaves one picture and never none.
- **What is stored is made here, not received.** `api/internal/profileimage` judges the type by content (`http.DetectContentType`, never the name or the declared type), reads at most 5 MB, reads the dimensions before decoding and refuses more than 16 million pixels or a side under 64, then decodes, applies the EXIF orientation, cuts a centered square, scales to at most 512 pixels, flattens onto white and encodes a JPEG. Re-encoding drops every piece of metadata, GPS included. Only JPEG and PNG are decoded: the standard library has no HEIC decoder and a native one is a dependency this does not justify.
- **HEIC is refused in words, and mostly never arrives.** The file chooser offers `image/jpeg,image/png`, which makes a phone's Photos library hand over a JPEG. A HEIC file that arrives anyway is recognized by its `ftyp` brand and refused with "The selected file is a HEIC photo. Choose a JPG or PNG instead" ([#1977](https://github.com/markgoho/doula-cloud/issues/1977)'s generic wrong-type message is not used). The browser also cuts the square and downsizes before it uploads, which keeps the upload small; the service decides regardless.
- **Who may read it.** The same people who can already read the person's name. A Staff member of a Practice reads a fellow Member's picture only through `/api/practices/{practiceId}/staff/{staffId}/picture`, which joins the Membership, so a former Member's or a stranger's is a 404. A Client reads it only through `/api/portal/engagements/{engagementId}/doula-pictures/{version}`, and only for a Doula whose scheduled Visit on that Engagement names them, under the same rule that decides whether the Visit names the Doula at all ([#2596](https://github.com/markgoho/doula-cloud/issues/2596)). A person reads their own at `/api/staff/picture`.
- **No request per row.** The Practice session read already made once per Practice carries `pictures: [{staffId, version}]`, and a Client's Visits carry `doulaPicture`. A small in-memory store (`app/src/lib/personPictures.svelte.ts`) turns those into addresses, and `Avatar` takes one new prop, `pictureOf`, beside `personId`, which still decides the hue.
- **Beside the person's own name only** (#4353). Contracts, Clients, Invoices and the Schedule draw a Doula's circle from the same list, always directly before the Doula's name, never beside a Client's.
- **Never worse than the icon.** The circle always draws the icon. The image lies over it, is transparent until it has loaded, and is dropped if it fails, so the circle never changes size or color.
- **Cached hard, and changed at once.** An address that names the current version is `private, max-age=31536000, immutable`. A changed picture is a new version, so a new address, so it shows everywhere the next time the session is read. An address with no version or an old one is `private, no-cache`. Every response is `nosniff`.
- **Writes are naturally idempotent** ([`docs/api-design.md`](../api-design.md), section 3): `PUT /api/staff/picture` replaces and `DELETE` removes, and removing nothing is a 204. Both are rate limited by session and by address.

## What is recorded

Adding, changing and removing a picture are Membership events (`picture_added`, `picture_changed`, `picture_removed`), recorded in the same transaction at every Practice the person belongs to, with no diff: a picture is not data the Activity record should carry. They surface in the existing membership history and the Activity ledger, in the way `credentials_changed` does ([#3389](https://github.com/markgoho/doula-cloud/issues/3389)). Nothing else is added: `staff_name_events` has no reader and a new table for this would have none either.

## Erasure and export

- **Erasing the login** ([ADR-0033](0033-erasure-and-deletion-are-different-acts.md)) deletes the stored file before the row is redacted, in the same request. A failed delete fails the erasure and rolls it back; an object already gone is a success. The redacted row has no `picture_version`.
- **The Practice export** carries each Member's picture in the archive under `staff-pictures/<staffId>.jpg`, and `staff.csv` names it in `picture_file`.
- **The bucket's soft delete is a limit on "deleted".** `doula-cloud-attachments` keeps a deleted object for seven days (`soft_delete_policy`, 604,800 seconds). An erased picture is gone for the product at once and recoverable by Google for seven days after. The Privacy Policy does not promise otherwise. This ADR changes nothing under `terraform/`: the bucket and its object-user role already allow every call this makes.

## The service worker and sign-out

The service worker does not cache `/api/` ([ADR-0059](0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md)), and a picture is not Client data under its guard. Its precache, when built, must leave the picture addresses to the HTTP cache. At sign-out and when a session ends, the in-memory addresses are forgotten, so the next person on the device is shown no one's picture.

## What it costs

A Client's portal learns one new opaque token per Doula, and a Staff member's session read grows by one short list. The browser's own cache holds a picture after sign-out until it is evicted; it holds a 512-pixel JPEG of a person whose name the signed-out device may already have seen, and it is addressable only with a signed-in session, so a second person on the device cannot fetch it again.
