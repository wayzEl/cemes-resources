import type { EventContext } from "@cloudflare/workers-types";

// Cloudflare Pages Function: proxy CollectionsToday to bypass CORS in the browser
// Usage (GET): /api/cemes/collections-today?investorId=33906&branch=190&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
export async function onRequestGet({ request }: EventContext<any, any, any>): Promise<Response> {
  try {
    const url = new URL(request.url);
    const investorId = url.searchParams.get("investorId") || "33906";
    const branch = url.searchParams.get("branch");
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");
    const group = (url.searchParams.get("group") || "").toLowerCase(); // '', 'daily', 'weekly', 'monthly'

    if (!branch || !startDate || !endDate) {
      return new Response(JSON.stringify({ error: "Missing required query params: branch, startDate, endDate" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const externalUrl = `https://api.cemesportal.com/api/Franchise/CollectionsToday?investorId=${encodeURIComponent(investorId)}&branch=${encodeURIComponent(branch)}&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;

    const upstream = await fetch(externalUrl, {
      method: "POST",
      headers: { accept: "*/*" },
      body: "",
      signal: AbortSignal.timeout(30000),
    });

    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: `Upstream error ${upstream.status}` }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parse JSON, normalize to array
    const text = await upstream.text();
    const raw = text ? JSON.parse(text) : [];
    const arr: any[] = Array.isArray(raw)
      ? raw
      : (Array.isArray((raw as any)?.data) ? (raw as any).data
        : (Array.isArray((raw as any)?.result) ? (raw as any).result : []));

    // If no grouping requested, just return array as-is
    if (!group || !["daily", "weekly", "monthly"].includes(group)) {
      return new Response(JSON.stringify(arr), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=30",
        },
      });
    }

    // Helpers for formatting keys (local time like client)
    const toYYYYMMDD = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };
    const toYYYYMM = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      return `${y}-${m}`;
    };
    const getISOWeek = (date: Date) => {
      const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      d.setDate(d.getDate() + 4 - ((d.getDay() || 7)));
      const yearStart = new Date(d.getFullYear(), 0, 1);
      const diffDays = Math.floor((d.getTime() - yearStart.getTime()) / 86400000) + 1;
      const weekNo = Math.ceil(diffDays / 7);
      return { year: d.getFullYear(), week: weekNo };
    };
    const toYYYYW = (d: Date) => {
      const { year, week } = getISOWeek(d);
      return `${year}-W${week}`;
    };

    // Aggregate amounts per derived key
    const totals: Record<string, number> = {};
    for (const it of arr) {
      const rawT = it?.transTime ?? it?.transactionTime ?? it?.dateTime ?? it?.date ?? it?.createdAt;
      const amt = Number(
        it?.transAmount ?? it?.transactionAmount ?? it?.amountCollected ?? it?.amount ?? it?.value ?? 0
      );
      if (!rawT || !Number.isFinite(amt)) continue;
      const dt = new Date(rawT);
      let key: string;
      if (group === "daily") key = toYYYYMMDD(dt);
      else if (group === "weekly") key = toYYYYW(dt);
      else key = toYYYYMM(dt); // monthly
      totals[key] = (totals[key] || 0) + amt;
    }

    // Return array of { period, total }
    const result = Object.entries(totals)
      .map(([period, total]) => ({ period, total }))
      // sort by period lexicographically works for our formats
      .sort((a, b) => a.period.localeCompare(b.period));

    return new Response(JSON.stringify({ branch, startDate, endDate, group, count: result.length, series: result }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=30",
      },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: "Proxy failed", message: error?.message || String(error) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}