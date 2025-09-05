import type { EventContext, PagesFunction } from "@cloudflare/workers-types";

type AsyncPagesFunction = (context: EventContext<any, any, any>) => Promise<Response>;

export function corsMiddleware(handler: AsyncPagesFunction): AsyncPagesFunction {
  return async (context) => {
    const { request } = context;

    // Handle preflight requests
    if (request.method === "OPTIONS") {
      return handleOptions(request);
    }

    // Handle actual requests
    const response = await handler(context);
    const newResponse = new Response(response.body, response);

    // Add CORS headers
    newResponse.headers.set("Access-Control-Allow-Origin", "*"); // Replace with your frontend's origin in production
    newResponse.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    newResponse.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
    newResponse.headers.set("Access-Control-Max-Age", "86400");

    return newResponse;
  };
}

function handleOptions(request: Request): Response {
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", "*"); // Replace with your frontend's origin
  headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  headers.set("Access-Control-Allow-Headers", request.headers.get("Access-Control-Request-Headers") || "Content-Type, Authorization");
  headers.set("Access-Control-Max-Age", "86400");
  return new Response(null, { status: 204, headers });
}


// Authentication middleware that checks for session cookies
export function requireAuth(request: Request) {
  // Check for session cookie (same logic as /api/auth/me)
  const cookies = request.headers.get('Cookie');
  const sessionCookie = cookies?.includes('cemes-session=');
  
  if (!sessionCookie) {
    console.log('❌ No session cookie found');
    return false;
  }
  
  // Check for valid session (same logic as /api/auth/me)
  if (cookies?.includes('cemes-session=testinvestor')) {
    console.log('✅ TestInvestor session authenticated');
    return true;
  }
  
  // Check for other valid session patterns (numeric user IDs)
  const sessionMatch = cookies?.match(/cemes-session=(\d+)/);
  if (sessionMatch && sessionMatch[1]) {
    console.log(`✅ User session authenticated: ${sessionMatch[1]}`);
    return true;
  }
  
  console.log('❌ Invalid session cookie');
  return false;
}
