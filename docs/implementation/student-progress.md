# My semester record

Version 2.0.0-dev.31 · Synthetic CSE workspaces only

## Student access

Sign in as a student with one active CSE student profile in semester three or above. Choose **My semester record** on the workspace. Open a subject to inspect its periods and assessments. On a multi-role account, switch to the student role first. Reopen the page after corrections or publication to see the latest records. The statement is read-only. It is not an official transcript.

- Actual attendance counts periods recorded as present. Adjusted attendance includes approved changes. A period awaiting entry is separate from an absence. Shortage calculations apply the subject's threshold and comparison rule.
- IA components show submitted marks and stages. Draft values stay private. The current internal mark may differ from the IA used in an earlier university result. The two values are labelled separately.
- A university result appears only after publication. The subject displays the result selected under the scheme's repeat and revaluation rules. Withdrawn results are excluded. A newer unpublished attempt does not replace the published one.
- Credit totals and backlogs are calculated through each semester within the same scheme. A later pass may clear a current backlog without changing the earlier semester's status. Missing results keep affected averages incomplete unless the configured policy allows an approved GPA exclusion.

## Inspect identity links before enabling the linked view

1. Prepare the [isolated linked workspace](dashboard-integration.md) with synthetic records, private object storage and the web process configured for `supabase-dashboard`. Keep `SIET_LINKED_STUDENT_PROGRESS=0` initially. Use the private binding file described in the linked workspace guide.
2. From the web checkout run `npm run check:identity-links`. The command reads the private binding file and one linked database revision. It compares each identifier and immutable account ID, checks grant availability and counts student profile links. It checks bucket privacy, then verifies the revision again. It does not sign anyone in, send a message or change records. It prints counts only.
3. Exit code 1 means configuration, binding validation or storage verification failed. Check the reported step. Exit code 2 means at least one binding has an account mismatch, unavailable grants, a temporary password, or a missing or ambiguous student profile. Check the private mapping and account records. Exit code 0 covers the supplied mappings only. It cannot confirm hosted email ownership, provider subject identity or MFA.
4. After checking the mappings, set `SIET_LINKED_STUDENT_PROGRESS=1` in the private web configuration and restart. Sign in with an approved synthetic student. Confirm that the displayed results match the student's own register. A linked identity session lasts at most five minutes. The identity-only sandbox has no semester access.
5. Check the same URL after switching to a staff role and after signing out. No personal record should appear. Test disabled profiles, an incorrect account pin and a privileged account requiring MFA on the dedicated sandbox. Existing attendance, assessment and course editing endpoints remain inaccessible to linked users.
6. To roll back, set the flag to 0 and restart the web process. No schema change or data migration is required.

## Validation boundary

The automated checks use synthetic accounts, isolated PostgreSQL and simulated provider responses. The compiled application tests include a request to `/app/progress` under all three identity configurations with the feature flag enabled. Each must redirect to sign-in. Use SIET staging to verify the actual identity provider, storage policies and official marks calculations before an institutional release.
