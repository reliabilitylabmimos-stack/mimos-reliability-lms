// Unread notifications for the signed-in user (bell count + desktop pop-ups).
import { db } from "@/lib/db";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireApiUser("TECHNICIAN");
  if (user instanceof Response) return user;
  const [count, latest] = await Promise.all([
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    db.notification.findMany({
      where: { userId: user.id, readAt: null },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, title: true, body: true, link: true },
    }),
  ]);
  return Response.json({ count, latest }, { headers: { "Cache-Control": "no-store" } });
}
