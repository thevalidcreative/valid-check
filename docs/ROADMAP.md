# Roadmap

Written in January 2027, from reading and running the first release and looking at what organisers can buy instead.

## What was wrong with the first release

**Anyone could reach data they shouldn't**
- Login tokens could be signed with a default key printed in this public repository whenever `JWT_SECRET` wasn't set.
- `GET /api/attendees?email=` returned a person's full record to anyone, and `PATCH /api/attendees` let anyone change it.
- Any signed-in organiser could read any attendee and every check-in. The list of active pages showed everyone's events.
- Public pages revealed the venue's exact coordinates, and errors revealed internal messages.
- Google sign-in had no protection against forged requests and didn't check that an address was verified.

**Check-in wasn't dependable**
- Two scans at the same moment could both succeed, and capacity could be exceeded.
- There was no check-out, ticket, scanner or offline use.
- Times followed the server's time zone. Coordinates of 0 counted as missing.
- Creating an event silently dropped its location, registration and success-message settings.
- People added in the dashboard weren't connected to any event.
- One request limit covered a whole address, so a venue's shared Wi-Fi could lock itself out.

**Claims that weren't true.** The README and home page promised enterprise features, real-time identity verification, GDPR and CCPA compliance, and usage figures that had no source.

**Upkeep.** No tests or CI, 82 lint problems, unused packages, and 40 known vulnerabilities in dependencies, 3 of them critical.

## What else organisers can choose

From vendor pages and review sites. Prices and features change, so check before relying on them.

| Product | Strong at | Weak at, or limited | Sources |
|---|---|---|---|
| Luma | Simple registration, a QR for every guest, scanning on web and phones | Check-in staff can't export guests, and staff roles need the paid plan | [Check-in](https://help.luma.com/p/check-in-guests-for-in-person-events), [guest list](https://help.luma.com/p/managing-your-guest-list), [export](https://help.luma.com/p/download-guest-csv.md) |
| Eventbrite Organizer | Praised scanning, offline check-in, large audience | Reviewers complain about support and glitches | [Vendor](https://www.eventbrite.com/features/check-in-app/), [G2](https://www.g2.com/products/eventbrite/reviews), [GetApp](https://www.getapp.com/customer-management-software/a/eventbrite/reviews/) |
| Cvent OnArrival | Kiosks and badge printing | New registrations need a connection; badge printing and larger events need premium licences | [Skift review](https://meetings.skift.com/reviews/cvent-onarrival-check-tool-review/), [Capterra](https://www.capterra.com/p/33227/OnArrival/reviews/) |
| Whova | Highly rated for whole conferences | Some reviewers dislike its QR scanning and search; prices by quote only | [G2](https://www.g2.com/products/whova/reviews), [GetApp](https://www.getapp.com/customer-management-software/a/whova/reviews/) |
| zkipster | Guest lists for invitation-only events, seating, offline app | Costly for small organisers. Sources disagree on price, from $475 a month to $2,950 a year | [Capterra](https://www.capterra.com/p/158879/zkipster-RSVP-Check-In-More/), [GetApp](https://www.getapp.com/customer-management-software/a/zkipster/), [vendor](https://zkipster.com/pricing) |
| Guest Manager | Offline on iPhone and iPad, devices that stay in step, badges | We found no clear information on re-entry or staff roles | [Capterra](https://www.capterra.com/p/136557/Guest-Manager/), [vendor](https://guestmanager.com/tour/onsite/) |

Across them, organisers praise a fast scan with an unmistakable answer, offline use and live numbers. They complain about slow or unreliable scanning, poor search, and paying extra for staff access and badges.

ValidCheck's place is the small or mid-sized organiser who wants a dependable door without an app to install or a price per guest. It doesn't sell tickets, and these products do far more around the event itself.

## Features, ranked

| | Feature | Why here | State |
|---|---|---|---|
| 1 | QR tickets and a camera scanner in the browser | The core job, with nothing to install | Done |
| 2 | One entry per ticket, check-out, re-entry, undo | A count is only useful if it's right | Done |
| 3 | Offline scanning with review of clashes | Venue internet fails at the worst time | Done |
| 4 | Staff links and team roles | Shared passwords are the usual workaround | Done |
| 5 | Live arrivals and capacity | What organisers watch on the night | Done |
| 6 | CSV import with column matching, better exports | Most guest lists start as a spreadsheet | Done |
| 7 | Ticket types, questions, waiting list | Expected in any registration form | Done |
| 8 | Walk-ins and a self-service kiosk | Shortens the queue | Done |
| 9 | Consent, automatic erasing, erasing by guests | Organisers are responsible for this data | Done |
| 10 | Printable badges and poster | Often a paid extra elsewhere | Done |
| 11 | Calendar files, and email tickets | Fewer lost tickets. Email needs a provider | Done |
| 12 | Password reset and email verification | Needs email set up | Next |
| 13 | Reminders and messages to guests | Same | Next |
| 14 | Adding walk-ins while offline | Walk-ins need a connection today | Later |
| 15 | Wallet passes | Needs paid Apple and Google accounts | Later |
| 16 | Seating plans, paid tickets | Large, and others do them well | Not planned |

Browsers don't all read QR codes themselves ([support table](https://caniuse.com/mdn-api_barcodedetector), [Safari's status](https://bugs.webkit.org/show_bug.cgi?id=281848)), so the scanner carries its own reader for those that can't.
