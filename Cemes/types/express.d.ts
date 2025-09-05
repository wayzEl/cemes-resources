import 'express-session';

declare module 'express-session' {
  interface SessionData {
    user?: {
      id: number;
      username: string;
      email: string;
      role: string;
      cemesUserId?: number;
      userName?: string;
      branchNames?: string[];
      userBranches?: string[];
      investorId?: number;
    };
  }
}
