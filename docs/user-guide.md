---
title: Using Open Pantry
---

# Using Open Pantry

Open Pantry has two interfaces: the **Portal** for staff and the **Time Tracker** for volunteers. Ask your organization for the URLs for your site.

The screenshots in this guide use fictional demo records. Your site may use different branding, fields, and options.

- **Pantry staff:** [Find a person](#find-or-update-a-person), [record a visit](#record-a-visit), or [fill an order](#fill-an-order).
- **Volunteers:** [Clock in or out](#clock-in-or-out), [print the kiosk quick guide](volunteer-kiosk.md), or [review your hours](#review-volunteer-hours).
- **Reporting and finance staff:** [Run reports, record donations, and manage budgets](#reports-fundraising-and-financials).
- **Administrators:** [Set up the Portal](#set-up-the-portal) and [configure the Time Tracker](#set-up-the-time-tracker).

## Sign in to the Portal

Use the email and password for the account your organization created. If your organization sends you a password setup link, open it and choose a password before signing in. The home page offers shortcuts based on your permissions. On a shared computer, use **Sign out** in the menu under your initials when you finish.

If your setup link expired or you forgot your password, choose **Forgot your password?** on the sign-in page and enter the email your organization used for your account. If the email doesn't arrive, check spam and ask your administrator to confirm the address and check mail delivery.

If you cannot see a menu, tab, or action described here, ask your administrator to check your Portal account role. Some tabs also depend on the participation roles on the person's record.

![Portal home](screenshots/portal-home.png)

## People, visits, and orders

### Find or update a person

1. Open **People** and use **Search people**. Use **Filter by role** to narrow the list to clients, volunteers, or donors if available.
2. Select the person's name. Use **Basic demographics** to review their details. With edit access, you can update the profile and, for clients, manage household members.
3. Use the relevant tab to find related records: **Visit history** for a client, **Time entries** for a volunteer, **Donations** for a donor, and **Notes & files** where available.

If there is no existing record, choose **Person** in **People**, enter the person's details, and select the appropriate **Participation roles** before choosing **Create person**. A person can participate in more than one role. A volunteer record and a Portal login are separate: volunteers can use the Time Tracker without a login.

**Possible duplicate?** Clear the role filter and search for the person again, using a shorter name or alternate spelling. Compare the details you are allowed to see before editing or starting a visit. If you still see two possible matches, ask a supervisor which record to use before creating another one.

![People directory with the search box and role filter](screenshots/clients.png)

### Record a visit

1. Find the client in **People**, open their profile, and choose **Actions → Create Visit**.
2. On the **Add visit** form, confirm the client, visit date and time, and status. Select the volunteer under **Performed By** if applicable.
3. Choose each service provided, enter the quantity, and select **Add service**. Check the service list before saving.
4. Choose **Create visit**. To verify the saved visit, open the client's **Visit history**.

Service eligibility warnings are advisory. Review the warning and follow your pantry's policy before saving. Use **Cancelled** when the visit should remain on record as cancelled; deleting a visit removes the record.

**Saved a visit by mistake?** Open it from **Visit history**. With edit access, correct the date, status, or service details and confirm the result in the history. If the visit is on the wrong client's record, or has a completed order attached, ask a supervisor how to correct it before deleting it or creating a replacement.

![Add visit form showing the status, client, visit date, and start of the services section](screenshots/visits.png)

### Fill an order

1. **Find client:** Open **Orders → New order**, enter the client's name, choose **Search**, then select **Start order**. Use **Add client** if the person has no record. If the client has a visit in progress, you can resume its order, add an order to that visit, or start a new visit.
2. **Confirm visit:** Review eligibility warnings and check whether anything has changed since the previous visit. If a previous visit summary appears, choose **Update copied details** to record changes or **No changes — create visit** to continue with the same details.
3. **Take order:** Select the location, order form, and family size. Enter item quantities and any additional resources or notes. The form shows applicable category limits and available stock. Choose **Save and gather order**.
4. **Gather order:** Use this screen as the pick list. Go back to **Take order** if you need to adjust the draft. When ready, choose **Continue to complete order**.
5. **Complete order:** Verify the items and quantities, then choose **Complete order**. Completion deducts quantities for stock-tracked products. Clear **Complete visit** before submitting if the visit should remain in progress.

Use **Orders → My orders** to resume a saved order or open the visit for a completed order. If a location has no order form, an operations manager must assign one before staff can take orders there.

- **Interrupted while taking or gathering an order:** Check **My orders** first. Reopen the saved order and review its quantities before finishing; changes made after the last save may need to be entered again. If it isn't listed, look up the client in **New order** and check for an in-progress visit before starting another.
- **The shelf and the order screen disagree:** Check the location and recount the item. If the draft includes items you cannot supply, return to **Take order** and correct the quantities before completing it. Ask the person responsible for stock to [update the count](#maintain-stock). If you already completed the order, have a supervisor review the visit and stock before you enter anything again.

![Confirm visit step with an eligibility indicator and previous visit summary](screenshots/order-confirm-visit.png)

[See the Find client step](screenshots/orders.png).

### Maintain stock

1. Open **Admin → Products** and choose the **Location** that owns the stock. Each location has its own quantities.
2. Find the product and choose its edit button. For an item you count, set **Stock status** to **On hand** and enter the actual total in **Quantity on hand**. For example, enter `18` if there are 18 on the shelf after a delivery, rather than the number just received.
3. Choose **Save product** and confirm the new quantity in the product list. If staff are completing orders at the same time, coordinate the recount and update so a recent deduction isn't overwritten.

For items you don't count individually, use the appropriate availability status: **Available**, **Low stock**, or **Unavailable**. Use **On hand** when you want completed orders to deduct from a tracked quantity.

## Volunteer time

### Clock in or out

1. Open the **Time Tracker** at your site and check the displayed **Location**.
2. Scan your volunteer badge, or enter your last name and birthday month and day under **Find your account** and choose **Continue**.
3. Confirm the name on the shift screen. Choose **Clock in** at the start of your shift or **Clock out** at the end, and wait for confirmation before leaving.

If you are new, choose **Register to volunteer** and enter your name and birthday. A new volunteer starts their shift on the next screen. If registration matches an existing record, the Time Tracker can clock that volunteer in during registration.

Print the [volunteer kiosk quick guide](volunteer-kiosk.md) for the station. It covers failed scans, expired lookups, and what to do when a punch does not go through.

![Time Tracker account lookup with a location, name and birthday fields, and a registration link](screenshots/time-tracker-lookup.png)

### Review volunteer hours

- For your own hours, open the menu under your initials in the Portal and choose **My time entries**. Your Portal account must be linked to your volunteer record. **My volunteer profile** opens the linked profile.
- To review other volunteers' hours, use **Admin → Time entries** with the required permissions.

### Correct a missed punch

For shift leads with access to manage time entries:

1. Confirm the volunteer, facility, shift date, and actual start and end times. In **Admin → Time entries**, look for the shift before creating a new entry. Open Pantry can automatically clock volunteers out based on facility hours, so a missed clock-out may already have a recorded end time.
2. If the shift exists, open it in **Edit time entry**, correct the recorded times, check **Duration (hours)**, and choose **Save changes**. If the entire shift is missing, choose **Time entry**, select the volunteer and facility, enter the times, and choose **Create time entry**.
3. Verify that only one entry represents the shift and that its duration matches the hours the volunteer worked.

## Reports, fundraising, and financials

### Run a service report

Open **Reports**, select **Open report**, set the **From** and **Through** dates (both included), and choose a facility if the report offers that filter. Select **Run**. Use **Save as PDF** to open the browser's print dialog, or **Export CSV** for a spreadsheet if your role can manage operations. If a report is empty, check the dates, facility, and whether the underlying visits or shifts are complete.

| To answer                                                         | Open this bundled report              | What to check                                                                                                                               |
| ----------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| How many visits and clients did we serve?                         | **Service summary**                   | Visit and client totals use completed visits by visit date. A visit count can include the same client more than once.                       |
| What services did we provide?                                     | **Services delivered**                | Counts and quantities come from services recorded on completed visits.                                                                      |
| How many orders did we fill?                                      | **Order activity**                    | Counts completed orders and unique clients by visit date, including completed orders whose visits are still open. Filter by order location. |
| Which items went out?                                             | **Products ordered**                  | Shows product and write-in quantities from completed orders. Use visit dates and order location.                                            |
| Are clients coming back, and what household sizes are we serving? | **Visit & household member patterns** | Uses completed visits. Prior visits can affect whether a client counts as a first-time or repeat visitor.                                   |
| Who received services?                                            | **Client profile**                    | Shows demographics for clients with completed visits in the selected dates.                                                                 |
| How many volunteer hours did we log?                              | **Volunteer & operations**            | Counts hours for closed shifts by clock-in date; the facility filter uses the time entry's location for those hours.                        |
| How do income and expenses compare?                               | **Financial report**                  | Uses the recorded financial periods and covers the whole organization. It does not filter by facility.                                      |

![Order activity report with date and facility filters, totals, and an orders-by-month chart](screenshots/order-report.png)

[See the report catalog](screenshots/reports.png).

### Record a donation

1. Make sure the person has the **Donor** participation role. If you want to track the gift under a campaign, create or locate it in **Fundraising → Campaigns** first.
2. Open **Fundraising → Donations** and select **Donation**. Select the donor under **Person**, choose a campaign if needed, and fill in **Date**, **Amount**, and **Type**.
3. Choose **Add donation**. You can also review donations from the donor's profile where you have access.

If no donation types are available, a settings administrator can add options to the **Type** field for **Donation** under **Admin → Fields**.

![Add donation form with donor, optional campaign, date, amount, and type](screenshots/donation.png)

### Work with budgets and summaries

Open **Financials** to compare budgeted and actual income and expenses for the budget year.

- **Financials → Annual budgets:** Select the budget year, enter planned amounts by income or expense category, and save the budget.
- **Financials → Income and expenses:** Use **View** to review summaries, **Edit** to enter amounts, or **Import** to load summaries from a CSV file.
- **Financials → Settings:** Set the fiscal year start and maintain the categories and names used in budgets and summaries.

![Financials overview comparing budgeted and actual income and expenses](screenshots/financials.png)

### Import income and expense summaries

1. Save a CSV with no header row and exactly six columns per row, in this order: year, month, type, category, name, value. Use `income` or `expense` for type, and `00` or `all_year` for an annual record. For example, this row records `300` of annual income for 2026:

   ```csv
   2026,00,income,church_contributions,St. Peter's United Church of Christ,300
   ```

2. Open **Financials → Income and expenses → Import** and choose **Choose CSV file**. Review the preview. If **Rows to fix** appears, correct those rows in the spreadsheet, save the CSV, and choose the file again. If a category or name needs mapping, select the matching financial definition from the choices shown.
3. Verify the period, names, and values before choosing **Import**. The import updates matching records rather than adding the values to them. After the confirmation, open **View** and check the imported period and totals.

## Administration

### Set up the Portal

Use this first-day checklist before staff enter real records:

1. Add your facilities, then verify the timezone and hours for each. The hours affect when the system can automatically end a volunteer's shift.
2. Configure services and, if you take orders, products and order forms. Assign each order form to its locations and check that staff can select it there.
3. Invite staff with individual accounts. Give front-desk staff access to the people and visit work they do, shift leads access to time entries, and finance staff access to the financial work they do. Reserve account and settings management for the people who need it. Test each role with a regular staff account.
4. Set up each kiosk. With designated test records, try a visit, an order and stock deduction if used, and a volunteer clock-in and clock-out. Check the saved records and a report for the test date. Test before collecting real data so training entries don't affect live reports and counts.

**Participation roles** such as Client, Volunteer, and Donor describe what someone does at the pantry. **Portal account roles** control what a signed-in user can see and do. A volunteer can use the kiosk without a Portal account; link the account to their volunteer record if they also need to see their own hours in the Portal.

| To configure         | Where to go                                                       | What to set up                                                                                                                                    |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Locations            | **Admin → Facilities**                                            | Add each facility and set its timezone and hours for volunteer time tracking.                                                                     |
| Services             | **Admin → Service categories** and **Service types**              | Define the services staff can record. Configure category frequency rules if your pantry uses eligibility warnings.                                |
| Order-taking         | **Admin → Product categories**, **Products**, and **Order forms** | Set up the products staff can order. Give each order form a primary service, add its categories, and assign it to the locations that will use it. |
| Logins and access    | **Admin → User management** and **Roles & permissions**           | Create individual accounts, assign roles, and link accounts to volunteer records for personal access.                                             |
| Forms and appearance | **Admin → Fields**, **Income bands**, and **Branding**            | Configure supported fields, choices, income ranges, and the site's appearance.                                                                    |

Use **Admin → Import/Export** to transfer application settings. Export the current configuration before importing: importing replaces the settings included in the file. A configuration export does not back up operational records. Report definitions are managed separately in **Admin → Reports**; importing definitions replaces the current report catalog.

[See the Admin overview](screenshots/admin.png).

### Issue, reprint, or replace a badge

Open the client's or volunteer's profile and choose **Badges**. Issue a badge for the relevant role and select **Print badge**. Use **Reprint badge** to make another copy of the same barcode; both copies will work. If the original is lost, use **Replace badge** to disable it and issue a new one. Use **Revoke badge** to disable it without issuing a replacement. The barcode uses a badge identifier and does not contain the person's name.

### Set up the Time Tracker

1. In the Portal, open **Admin → Facilities** and select an active facility. Under **Time tracker setup**, select **Generate setup code**. Copy the code when it appears; it expires after 15 minutes. Generating a new code invalidates the previous code.
2. On the device, open the **Time Tracker**, choose the matching location, enter the setup code, and select **Set up tracker**. The browser remembers the setup. Changing the location or clearing site data requires setup again.
3. If using a USB scanner that types like a keyboard, set it to send the full printed barcode followed by Enter. Keep the Time Tracker tab active and wake the device if it has gone to sleep. Test a scan before mounting the [kiosk quick guide](volunteer-kiosk.md) at the station.

![Time Tracker setup form with location and setup code fields](screenshots/time-tracker.png)
