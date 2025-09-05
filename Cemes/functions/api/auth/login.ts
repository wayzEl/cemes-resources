import type { EventContext } from "@cloudflare/workers-types";

export async function onRequestPost({ request, env }: EventContext<any, any, any>): Promise<Response> {
  try {
    const body = await request.json();
    const { username, password } = body;
    
    // Check for TestInvestor credentials first (case-insensitive username)
    if (username.toLowerCase() === "testinvestor" && password === "@Cemes2030.") {
      // Known TestInvestor user with all branches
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
        success: true,
        user: {
          id: 1,
          username: "TestInvestor",
          name: "Test Investor",
          role: "investor",
          branchNames: allBranchNames
        }
      }), {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Set-Cookie': `cemes-session=testinvestor; HttpOnly; Path=/; SameSite=Strict`
        }
      });
    }

    // Try to authenticate with real CEMES API for other users
    try {
      const cemesLoginResponse = await fetch('https://api.cemesportal.com/api/Franchise/User/Login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          username,
          password
        }),
        signal: AbortSignal.timeout(30000),
      });

      if (cemesLoginResponse.ok) {
        const cemesData = await cemesLoginResponse.json();
        
        // Check if login was successful based on status code
        if (cemesData.statusCode === 200 && cemesData.message === "Login Succeeded") {
          const userData = cemesData.userDataViewModel;
          
          return new Response(JSON.stringify({
            success: true,
            user: {
              id: userData.userId,
              username: userData.userName,
              email: userData.firstName + "@cemes.com",
              role: "franchise",
              cemesUserId: userData.userId,
              userName: userData.userName,
              branchNames: userData.branchNames,
              userBranches: userData.branchNames,
              investorId: 35034
            }
          }), {
            headers: {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': '*',
              'Set-Cookie': `cemes-session=${userData.userId}; HttpOnly; Path=/; SameSite=Strict`
            }
          });
        }
      }
    } catch (apiError) {
      console.log('CEMES API not available, using fallback for known users');
    }

    // Invalid credentials
    return new Response(JSON.stringify({
      success: false,
      error: "Invalid credentials"
    }), {
      status: 401,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (error: any) {
    console.error('Login error:', error);
    return new Response(JSON.stringify({
      success: false,
      error: "Login failed"
    }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}