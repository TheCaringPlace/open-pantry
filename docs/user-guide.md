# Using Open Pantry

Sign in with the account provided by your organization. The home page shows recent activity and lets you search for a client. Menus depend on your role; if a section is missing, ask your administrator for access.

![Portal home](screenshots/portal-home.png)

## First-time setup (administrator)

Before staff can record visits, an administrator should:

1. Add your locations under **Admin → Facilities**.
2. Set up **Service categories** and **Service types**. These are the services staff can add to a visit.
3. Add client records under **Clients**. Household members can be managed on each client’s details page.
4. Add volunteer records under **Admin → Volunteers** if you use volunteers or the kiosk.
5. Create Portal logins under **Admin → Users** and assign roles. A volunteer record is separate from a login; link them when the account belongs to a volunteer.

## Everyday tasks

- **Find or update someone:** Open **Clients → Clients** and search by name. With edit access, select the client to update details or manage household members; use the **Visits** tab to see visit history.
- **Record a visit:** Open **Clients → Visits**, then click **Visit**. Select the client, check the date and status, choose each service provided, enter its quantity, and click **+** to add it. Select **Create visit** when finished. Eligibility warnings are advisory—review them before continuing.
- **Run a report:** Open **Reports**, choose **Open report**, set the **From** and **Through** dates, optionally choose a facility, then select **Run**. Use **Export CSV** or **Save as PDF** to keep a copy.
- **Manage finances:** In **Financials**, use **Annual budgets** to review or update budgets and **Income and expenses** to review financial summaries. Access depends on your role.
- **Reprint a badge:** Open the client or volunteer’s profile, select **Badges → Reprint badge**, then click **Print badge**. Both copies will work. If the original is lost and should stop working, use **Replace badge** instead.

## Time Tracker kiosk

An administrator opens **Admin → Facilities**, generates a setup code for the facility, and enters it on the kiosk. Copy the code when it appears; generating another code invalidates the previous one. At the kiosk, an active volunteer enters their last name and birthday month/day to clock in or out. Volunteers do not need Portal logins for kiosk use.

Operations managers can issue a volunteer badge from that volunteer's profile in the Portal. The Portal generates a printable Code 128 barcode containing a private random code; it does not encode the volunteer's name or other personal details. Replacing a badge disables the old barcode immediately, and revoking a badge disables it without issuing a replacement. Badges are automatically revoked when a volunteer is made inactive or loses the volunteer role.

Configure the USB keyboard-wedge scanner to type the prefix `~OP1:` before the barcode and send Enter after it. Keep the Time Tracker page open in the foreground; scans are captured without selecting the name or birthday fields. If the kiosk has been suspended, wake it first and scan again if needed.

<details>
<summary>Page screenshots</summary>

![Client list](screenshots/clients.png)

![Visit list](screenshots/visits.png)

![Reports](screenshots/reports.png)

![Administration](screenshots/admin.png)

![Time Tracker setup](screenshots/time-tracker.png)

</details>

_Screenshots show generated demo data._
