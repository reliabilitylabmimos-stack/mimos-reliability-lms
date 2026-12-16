import { Badge, Card, CardTitle, Table, Td, Th } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { hasRole, ROLE_LABEL } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { CreateUserForm, UserRowActions } from "./user-forms";

export default async function UsersPage() {
  const me = await requireUser("LAB_MANAGER");
  const isAdmin = hasRole(me.role, "ADMIN");
  const users = await db.user.findMany({ where: { deletedAt: null }, orderBy: [{ isActive: "desc" }, { username: "asc" }] });

  return (
    <div className="space-y-6">
      {isAdmin && (
        <Card>
          <CardTitle>Create user</CardTitle>
          <CreateUserForm />
        </Card>
      )}
      <Card>
        <CardTitle>Users</CardTitle>
        <Table>
          <thead>
            <tr>
              <Th>Username</Th>
              <Th>Name</Th>
              <Th>E-mail</Th>
              <Th>Role</Th>
              <Th>State</Th>
              <Th>Last sign-in</Th>
              <Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <Td className="font-medium">{u.username}</Td>
                <Td>{u.name}</Td>
                <Td>{u.email}</Td>
                <Td>{ROLE_LABEL[u.role]}</Td>
                <Td className="space-x-1 whitespace-nowrap">
                  {!u.isActive && <Badge>Deactivated</Badge>}
                  {u.lockedAt && <Badge tone="red">Locked</Badge>}
                  {u.mustChangePassword && <Badge tone="amber">Must change password</Badge>}
                  {u.isActive && !u.lockedAt && !u.mustChangePassword && <Badge tone="green">Active</Badge>}
                </Td>
                <Td className="whitespace-nowrap">{formatDateTime(u.lastLoginAt)}</Td>
                <Td>
                  {u.id !== me.id && (
                    <UserRowActions
                      user={{ id: u.id, username: u.username, role: u.role, isActive: u.isActive, locked: !!u.lockedAt }}
                      isAdmin={isAdmin}
                    />
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
