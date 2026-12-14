import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import { getAllowedAccess } from "@/lib/authAllowlist";
import {
  SESSION_TIMEOUT_MS,
  currentUser,
  getSession,
  isSessionExpired,
  signOut,
  startSession,
  touchSession,
} from "@/lib/db";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("authorizes adminmaayon@gmail.com for owner, hr, and manager", () => {
    const access = getAllowedAccess("  AdminMaayon@gmail.com ");
    expect(access).toEqual({
      email: "adminmaayon@gmail.com",
      role: "owner",
      name: "Admin",
      roles: ["owner", "hr", "manager"],
    });
  });

  it("stores all three roles for adminmaayon@gmail.com", () => {
    signOut();
    startSession(
      {
        uid: "admin-uid",
        name: "Admin",
        email: "adminmaayon@gmail.com",
        role: "owner",
        roles: ["owner", "hr", "manager"],
      },
      false,
    );

    const user = currentUser();
    expect(user?.roles).toEqual(["owner", "hr", "manager"]);
    signOut();
  });

  it("enforces a 30-minute session timeout and refreshes on activity", () => {
    signOut();
    expect(SESSION_TIMEOUT_MS).toBe(30 * 60 * 1000);

    startSession(
      {
        uid: "mgr-uid",
        name: "Manager",
        email: "manager@example.com",
        role: "manager",
      },
      false,
    );

    const now = Date.now();
    expect(getSession()).toBe("mgr-uid");
    expect(isSessionExpired(now + 29 * 60 * 1000)).toBe(false);
    expect(isSessionExpired(now + 30 * 60 * 1000 + 1)).toBe(true);

    touchSession(now + 20 * 60 * 1000);
    expect(isSessionExpired(now + 45 * 60 * 1000)).toBe(false);
    signOut();
  });
});
