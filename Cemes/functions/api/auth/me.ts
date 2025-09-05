import type { EventContext } from "@cloudflare/workers-types";

export async function onRequestGet({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    // Check for session cookie
    const cookies = request.headers.get('Cookie');
    const sessionCookie = cookies?.includes('cemes-session=');
    
    if (sessionCookie) {
      // For TestInvestor session, return the user data
      if (cookies?.includes('cemes-session=testinvestor')) {
        const allBranchNames = [
          "KAJIADO", "KWALE", "KAKAMEGA", "MALABA", "KISII", "NAKURU", "KITALE", 
          "THIKA", "NAIVASHA", "GILGIL", "NYAHURURU", "MOLO", "NJORO", "ELDAMA RAVINE",
          "RUIRU", "MWINGI", "NANDI HILLS", "KABARNET", "LITEIN", "MWEA", "CHUKA",
          "KACHIBORA", "SUBUKIA", "RUNYENJES", "KAPSABET", "KAPENGURIA", "KAGIO",
          "RUAI", "Ngong", "KIMILILI", "KENOL", "LUANDA", "BUNGOMA", "NYERI",
          "WEBUYE", "KISUMU", "KASARANI", "MIGORI", "MBALE", "KARATINA", "MURANGA",
          "MUMIAS", "ENGINEER", "MARIGAT", "OYUGIS", "Maralal", "KIAMBU", "ISIBANIA",
          "Ugunja", "CHAKA", "LIMURU", "BONDO", "OTHAYA", "KEHANCHA", "HOMABAY",
          "SIAYA", "MAU NAROK", "SOTIK", "KILGORIS", "RONGO", "MAKINDU", "TALA"
        ];

        return new Response(JSON.stringify({
          user: {
            id: 1,
            username: "TestInvestor",
            email: "testinvestor@cemes.com",
            role: "franchise",
            cemesUserId: 1,
            userName: "TestInvestor",
            branchNames: allBranchNames,
            userBranches: allBranchNames,
            investorId: 35034
          }
        }), {
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }
    }

    // Return null user if not authenticated
    return new Response(JSON.stringify({
      user: null
    }), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (error: any) {
    console.error('Auth error:', error);
    return new Response(JSON.stringify({
      user: null
    }), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  // Mock login - always succeed for now
  return new Response(JSON.stringify({
    success: true,
    user: {
      id: 1,
      username: "admin", 
      name: "CEMES Admin",
      role: "admin"
    }
  }), {
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}