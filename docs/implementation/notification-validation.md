# Notification provider validation

Version 2.0.0-dev.33 · Synthetic application data only

## Choose the evidence you need

| Operation | Where | Evidence | Limit |
| --- | --- | --- | --- |
| `npm run check:providers -- --read-only` | Private operator environment | Sender identity and provider status from authenticated GET requests | No message submission, delivery confirmation or template approval |
| `npm run check:notices -- --synthetic-only RUN_ID` | Approved sandbox worker | Idempotency and receipt handling on a configured test gateway | No real recipient or academic payload |
| `npm run test:stack` | Disposable GitHub-hosted Linux runner | Actual worker, PostgreSQL revision conflict, Mailpit capture, retry, monitoring and restore | No public email, SMS, WhatsApp or device delivery |

The optional sender checks use Resend and Twilio as examples of supported integrations. SIET must select its own providers and approve routes before use. Existing gateway settings are unchanged. The application does not send production messages.

## Check approved sender resources

Use a private operator checkout with Node 24. Set variables via an approved secret manager or an untracked, owner-readable `.env.providers.local` at the repository root. Keep provider credentials out of web builds, the browser, CI, version control, logs and screenshots. The command requires an explicit `--read-only` flag. Only configure resources you are authorized to inspect. Use credentials restricted to reading the selected resources where supported. If suitable access is unavailable, leave that route unconfigured.

| Setting | Required value |
| --- | --- |
| `SIET_RESEND_DOMAIN_ID`, `SIET_RESEND_DOMAIN` | Domain UUID and exact expected sending domain |
| `SIET_RESEND_KEY` | Key authorized to read the domain |
| `SIET_TWILIO_ACCOUNT_SID` | Account SID beginning with AC |
| `SIET_TWILIO_KEY_SID`, `SIET_TWILIO_KEY_SECRET` | API key SID beginning with SK and its private secret |
| `SIET_SMS_NUMBER_SID`, `SIET_SMS_NUMBER` | Incoming number SID beginning with PN and expected E.164 sender |
| `SIET_WHATSAPP_SENDER_SID`, `SIET_WHATSAPP_NUMBER` | Sender SID beginning with XE and expected E.164 sender without a channel prefix |

The email check requires the [Resend domain](https://resend.com/docs/api-reference/domains/get-domain) to be verified with sending enabled. The SMS check requires a matching [Twilio phone number](https://www.twilio.com/docs/phone-numbers/api/incomingphonenumber-resource) in use with SMS capability. The [WhatsApp sender](https://www.twilio.com/docs/whatsapp/api/senders) must match the expected ID and number and be online. Twilio sender availability alone cannot confirm an approved template or permission to contact a family.

The operator command uses fixed HTTPS origins. It refuses redirects and ignores provider error text. Exit 0 requires three verified resources. Exit 1 indicates incorrect invocation. Exit 2 means at least one route remains unverified. Review each status independently. An unconfigured route makes no request. Fix mismatches with the institutional account owner before proceeding. Retain only the redacted summary, date and release ID. Follow [gateway validation](provider-validation.md) separately.

## Exercise the delivery worker

The GitHub integration run starts a temporary Supabase project with its local [Mailpit capture service](https://mailpit.axllent.org/docs/api-v1/). A test bridge on loopback accepts only the fixed connection template. Mail uses reserved example addresses. Nothing is forwarded.

The test prepares 13 synthetic announcements and revokes one consent after queuing. A competing write advances the database revision after the first ten emails are accepted. The stale worker must fail to commit. A new gateway recovers idempotency keys from captured messages, then a fresh worker retries and polls receipts. The test requires 12 distinct emails, no attempt for the revoked consent, no pending sandbox notices, and no additional deliveries or database changes on an idle pass. The recovery rehearsal compares the resulting delivery history with a fresh database using a separate encryption key and bucket.

A receipt reused for different notices must never confirm both. The worker flags conflicting replies for review. The archive verifier rejects inconsistent histories. Before retrying a flagged notice, reconcile its provider receipt and original operation. A retained receipt permits a status lookup. Avoid resending manually if a prior operation may have succeeded.
