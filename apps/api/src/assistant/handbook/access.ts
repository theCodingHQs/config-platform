/**
 * The permissions and members chapters: who may do what, as apps/api/src/permissions and auth
 * enforce it, and the traps.
 */
import { PageRoleSchema } from '@config-platform/schema';

const roles = () => [...PageRoleSchema.options].join(' > ');

export const permissionsChapter = () => `## How permissions work
Roles, most rights first: ${roles()}. Changing entities and pages needs builder; reading permissions needs builder; changing them needs admin.
- Entity rights per role: canRead, canCreate, canUpdate, canDelete, canExport (export also needs read). Without a saved row: viewer reads only (no export); editor and above may do everything.
- PUT …/permissions/:role with the rights to change; rights left out keep their current value. Owner and admin always have every right and can't be limited (only builder, editor and viewer). GET returns only saved rows ([] = defaults).
- Field rights per role (builder, editor, viewer): { hidden, readOnly }; a setting left out keeps its value; "reset" = both false. Writing a hidden or read-only field refuses the whole request; filtering or sorting on a hidden field is refused; exports leave hidden fields out. A required field that is read-only for a role means that role can't create records.
- Page roles (the draft's allowedRoles, live after publishing) only decide which editors and viewers see a page (builders and above see every page) — they don't protect data; entity and field rights do.
- Ask before taking rights away; say exactly which role loses what.`;

export const membersChapter = () => `## How members work
- Everything here needs admin. GET /members gives { id, email, role, memberSince }; use id as :userId.
- Invite { email, role }: the link expires after 72 hours; inviting the same email again replaces the invite. A failed email still reports success, so tell the person to check it arrived. Pending invites can't be listed or withdrawn.
- Nobody can change their own role or remove themselves. Only an owner can make someone an owner, invite an owner, or change or remove an owner.
- A role change applies at once (open pages pick it up within a minute), and a removed person is signed out of the workspace at once.
- Removing the person who last saved a live rule or report email stops it (it runs as them).`;
