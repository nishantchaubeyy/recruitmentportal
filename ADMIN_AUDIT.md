# Admin panel audit: flaws and feature suggestions

Based on reading the routes, controllers, schema and admin pages. Nothing here was exercised against a live database.

## Fixed in this change
- **RBAC**: there was no permission model. Role names were hard-coded in each route and again in the UI. There is now one matrix in `backend/src/constants/permissions.js`, enforced with `requirePermission()`. It is sent to the UI at login and in `/auth/me`.
- The old Users page showed buttons that returned 403 for HR Admins. It had no edit, role change, password reset or search. Its placeholder said "6 characters" while the server requires 10. It styled ACTIVE in red. All of that is rebuilt as Users & Roles, with a role matrix tab.
- The sidebar and routes showed every page to every role. The sidebar and routes are now filtered by permission. A Committee Member who typed an HR URL used to land on the page and see API errors.
- The legacy `ADMIN` role could still be assigned. It can no longer be assigned, and the page flags existing accounts that use it.
- A staff session that expired redirected to the applicant login. It now goes to the admin login.

## Flaws still open (most serious first)

### Security and access
1. Refresh tokens cannot be revoked individually. Suspending a user does block refresh (status is re-checked), but a password reset does not invalidate tokens already issued, which stay valid up to 7 days. The admin UI also never calls `/auth/refresh`, so staff are signed out after 30 minutes.
2. Login lockout lives in an in-memory `Map`. It resets on restart and does not work across multiple PM2 instances. Use the database or Redis.
3. OTPs are also kept in memory (`otpStore`), so they have the same restart and multi-instance problem.
4. There is no forced password change on first login. A temporary password stays valid until the user changes it themselves.
5. There is no 2FA for Super Admin or HR Admin, which are the accounts that can delete candidates.
6. There is no staff self-service: no change-password page and no profile page in the admin UI, although `/auth/change-password` exists.
7. Staff cannot reset their own forgotten password from the admin login. They must ask a Super Admin.
8. The audit log is tamper-evident but nothing is shipped off-box. Someone with DB access could truncate it.
9. `/applications` serves applicants and staff from the same handler. A permission split would be safer than role checks inside the controller.
10. Document routes and interview routes still use role lists (`requireAdmin`). I converted users, audit, panels, vacancies, schools, interests, reports and candidate deletion to permissions. Applications and documents still need the same treatment.

### Dashboard and applications
11. The dashboard counts the first 100 applications only (`limit=100`). Totals are wrong once volume grows. It needs a server-side aggregate endpoint.
12. The topbar bell opened the applications list and showed a permanent red dot. It was not wired to notifications and has been removed. `/notifications` exists on the backend and should be surfaced.
13. There is no bulk action on applications: no bulk shortlist, reject or e-mail.
14. There is no scoring or ranking of candidates at screening stage. Remarks are free text only.
15. There is no screening checklist per vacancy, such as minimum qualification, experience or API score met. Eligibility is manual.
16. There is no duplicate-candidate detection beyond same email and same job. The same person using two emails or two mobiles is not caught.
17. The review page has no side-by-side comparison of candidates for the same post.

### Vacancies and advertisements
18. There is no reservation or category tracking (UR, OBC, SC, ST, EWS, PwD), or number of posts per vacancy. UGC and state norms normally require this.
19. Vacancies do not close themselves on the deadline. There is no deadline extension log.
20. There is no approval workflow. Any HR Admin can publish a vacancy. A Registrar approval step is usual.
21. Posters are uploaded per school only. There is no scheduling (show from / until) and no ordering of the carousel.
22. The "Advertisements" menu item points to `/admin/schools`, a name that does not tell users what it is.

### Interviews and committee
23. Panel members get no calendar invite (.ics). Candidates cannot confirm or decline a slot.
24. There is no conflict check for a panel member or candidate double-booked at the same time.
25. Evaluation scores use fixed fields (communication, technical, experience, domain). Teaching posts usually need a demo or research-presentation criterion, and weights are not configurable.
26. There is no consolidated panel result sheet or minutes. HR must collect scores manually.
27. A committee member cannot declare a conflict of interest and recuse.

### Documents and onboarding
28. There is no document expiry or re-upload deadline reminder.
29. There is no police verification, reference check or medical step. Selection ends the workflow.
30. There are no offer letters, joining reports or onboarding checklist after SELECTED.

### Reporting
31. Reports are job-wise counts only. There is no funnel conversion, time-to-hire, source or category breakdown.
32. There is no scheduled or automatic export for the Registrar or governing body.

### Communication
33. If no mail provider is configured, mails are silently logged as "NOT SENT". Only a banner on some HR screens warns about this. The tests also print `EmailLog ... undefined (reading 'create')`, so the e-mail log model may not be generated in that environment. Run `prisma generate`.
34. Email templates are hard-coded. HR cannot edit wording. There is no SMS or WhatsApp channel, and no bulk mail with merge fields.

### UI and quality
35. Admin pages use heavy inline styles, so the new theme only reaches tables, buttons and inputs. The other pages (jobs, interviews, audit, reports) still carry their own colours.
36. The admin sidebar is hidden on mobile; I added a drawer, but the larger tables still need horizontal scroll.
37. `AdminHeader.jsx` and `AdminCustomizedJobs.jsx` appear unused (dead code). `VacancySlider.jsx` was also unused.
38. The frontend bundle is a single 770 KB chunk. Route-level code splitting would help.

## Suggested features (by value)
1. **Approval workflow**: Draft, then Registrar approval, then Publish.
2. **Reservation and category tracking** with post counts.
3. **Configurable scoring rubric** per vacancy (UGC API score for faculty) with automatic ranking.
4. **Bulk actions and saved filters** on Applications.
5. **Calendar integration**: .ics invites, panel availability, conflict detection, candidate confirm and decline.
6. **Offer, joining and onboarding module**.
7. **Notification centre** with unread counts, using the existing `/notifications` endpoint.
8. **2FA and forced password change** for staff.
9. **Editable email templates** with a test-send button.
10. **Scheduled reports** (weekly e-mail to Registrar) and time-to-hire analytics.
11. **Candidate talent pool**: keep rejected or waitlisted candidates searchable for future vacancies.
12. **Audit log shipping and CSV export** from the audit page.

## Status of the suggested features
All of the following were built (see `backend/src/controllers`, `frontend/src/pages`): category-wise posts and roster, vacancy approval with deadline-extension log and auto-close, bulk actions and saved filters, offers and onboarding, talent pool, calendar invites with clash check and RSVP, configurable rubrics, recusal, staff 2FA and forced first-login password change, staff self-service and forgot password, notification centre, audit CSV/bundle export and optional off-site shipping, editable e-mail templates with test send and a "mail not configured" banner, funnel and time-to-hire analytics, and scheduled e-mailed reports.

Server settings: `APPROVAL_REQUIRED=false` turns the approval step off; `REQUIRE_STAFF_2FA=all|privileged` makes 2FA mandatory; `AUDIT_SHIP_DIR`, `AUDIT_SHIP_URL` and `AUDIT_SHIP_TOKEN` enable off-site audit shipping. Apply `prisma/migrations/20261101000000_recruitment_workflow` before deploying (it has not been run against a real database yet).
