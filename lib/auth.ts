import { betterAuth } from "better-auth";
import { after } from "next/server";
import { pool } from "@/lib/db";
import { communityProfilesEnabled } from "@/lib/community/profile-route";
import { createAuthOptions } from "@/lib/auth-config";
import { forumsQualificationConfig } from "@/lib/forums-qualification";

const qualification = forumsQualificationConfig();
export const auth = betterAuth(createAuthOptions({ pool, profileSignupEnabled: !qualification && communityProfilesEnabled(),
  defer: (task) => after(task),
  overrides: qualification ? { baseURL: qualification.origin, trustedOrigins: [qualification.origin],
    emailAndPassword: { enabled: true, requireEmailVerification: true, disableSignUp: true },
    emailVerification: { sendOnSignUp: false, sendOnSignIn: false } } : undefined,
}));
