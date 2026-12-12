# Supabase signup confirmation email

## Template files

- `confirm-signup.html` — responsive, table-based HTML with inline styles. `{{ .ConfirmationURL }}` is used for both the CTA and visible fallback link.
- `confirm-signup.txt` — plain-text equivalent using the same confirmation URL placeholder.

## Production configuration

The connected Supabase settings reader can inspect the existing template, subject, sender name, and OTP expiry, but the available Supabase management integration cannot write mail templates or sender settings. No production email setting was changed by this repository update.

In Supabase Dashboard for project `uhkvjtzzihkrksxsgbwd`:

1. Open **Authentication → Emails → Templates → Confirm signup** (the menu may appear as **Authentication → Email Templates** in a different dashboard layout).
2. Set the subject to `One last step. Then you're in.`
3. Paste the complete contents of `confirm-signup.html` into the HTML body/template field.
4. If the dashboard supports a text/plain body, paste `confirm-signup.txt` into it. If it only exposes one body field, retain the HTML template; its visible fallback URL also supports clients that cannot use the button.
5. Save the template. Do not change the confirmation URL, token generation, redirect allow-list, or signup/auth settings.
6. Under **Authentication → SMTP Settings**, set **Sender name / From name** to `NEXUS APEX` if that field is available. Leave the existing sender email address and domain unchanged and verified.
7. Send a test confirmation to a disposable inbox and verify that the button and fallback link use the same ConfirmationURL and complete the normal signup confirmation flow.

The existing Auth configuration reports `mailer_otp_exp: 3600` seconds. The email intentionally states no expiry duration, so it does not promise a different lifetime. The existing confirmation subject/body are still the production settings until the dashboard steps above are completed.
