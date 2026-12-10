import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function fetch500(url: string) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Referer: "https://datachart.500.com/" },
  });
  return res.text();
}

function parseSSQ(html: string) {
  const draws: any[] = [];
  const rows = html.match(/<tr class="t_tr1">[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    const issueM = row.match(/<td[^>]*>(\d{5})<\/td>/);
    if (!issueM) continue;
    const fullIssue = "20" + issueM[1];
    const frontBalls = (row.match(/class="t_cfont2"[^>]*>(\d+)</g) || []).map((s: string) => parseInt(s.match(/>(\d+)</)![1]));
    const backBalls = (row.match(/class="t_cfont4"[^>]*>(\d+)</g) || []).map((s: string) => parseInt(s.match(/>(\d+)</)![1])).filter((n: number) => !isNaN(n));
    const dateM = row.match(/<td>(\d{4}-\d{2}-\d{2})<\/td>/g);
    const date = dateM ? dateM[dateM.length - 1].replace(/<\/?td>/g, "") : "";
    if (frontBalls.length >= 6 && backBalls.length >= 1) {
      const exists = draws.find((d: any) => d.issue === fullIssue);
      if (!exists) draws.push({ issue: fullIssue, date, front: frontBalls.slice(0, 6), back: backBalls.slice(0, 1) });
    }
  }
  draws.sort((a: any, b: any) => a.issue.localeCompare(b.issue));
  return draws.slice(-200);
}

function parseDLT(html: string) {
  const draws: any[] = [];
  const rows = html.match(/<tr class="t_tr1">[\s\S]*?<\/tr>/g) || [];
  for (const row of rows) {
    const issueM = row.match(/<td[^>]*>(\d{5,6})<\/td>/);
    if (!issueM) continue;
    const frontBalls = (row.match(/class="cfont2"[^>]*>(\d+)</g) || []).map((s: string) => parseInt(s.match(/>(\d+)</)![1]));
    const backBalls = (row.match(/class="cfont4"[^>]*>(\d+)</g) || []).map((s: string) => parseInt(s.match(/>(\d+)</)![1]));
    const dateM = row.match(/<td class="t_tr1">(\d{4}-\d{2}-\d{2})<\/td>/g);
    const date = dateM ? dateM[dateM.length - 1].match(/\d{4}-\d{2}-\d{2}/)![0] : "";
    if (frontBalls.length >= 5 && backBalls.length >= 2) {
      const exists = draws.find((d: any) => d.issue === issueM[1]);
      if (!exists) draws.push({ issue: issueM[1], date, front: frontBalls.slice(0, 5), back: backBalls.slice(0, 2) });
    }
  }
  draws.sort((a: any, b: any) => a.issue.localeCompare(b.issue));
  return draws.slice(-200);
}

function parseQXC(html: string) {
  const draws: any[] = [];
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let match;
  while ((match = rowRegex.exec(html)) !== null) {
    const row = match[1];
    const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const tds: string[] = [];
    let td;
    while ((td = tdRegex.exec(row)) !== null) {
      tds.push(td[1].replace(/<[^>]+>/g, "").trim());
    }
    if (tds.length >= 8 && /^26\d{3}$/.test(tds[0])) {
      const front = tds.slice(1, 7).map(Number);
      const back = [parseInt(tds[7])];
      if (front.every((n) => n >= 0 && n <= 9) && back[0] >= 0 && back[0] <= 14) {
        draws.push({ issue: tds[0], date: "", front, back });
      }
    }
  }
  draws.sort((a: any, b: any) => a.issue.localeCompare(b.issue));
  return draws.slice(-200);
}

function parseKL8(html: string) {
  const draws: any[] = [];
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let match;
  while ((match = rowRegex.exec(html)) !== null) {
    const row = match[1];
    // 期号在第一个 TD
    const issueM = row.match(/<td[^>]*>(\d{7})\s*<\/td>/);
    if (!issueM) continue;
    const issue = issueM[1];
    // chartBall01 class 的 TD 是选中的号码
    const ballRegex = /class="chartBall01"[^>]*>(\d+)</g;
    const front: number[] = [];
    let bm;
    while ((bm = ballRegex.exec(row)) !== null) {
      front.push(parseInt(bm[1]));
    }
    if (front.length === 20) {
      draws.push({ issue, date: "", front, back: [] });
    }
  }
  draws.sort((a: any, b: any) => a.issue.localeCompare(b.issue));
  return draws.slice(-200);
}

function parseQWS(xml: string) {
  const draws: any[] = [];
  const rowRegex = /<row expect="(\d+)" opencode="([\d,]+)" opentime="([\d-]+)/g;
  let match;
  while ((match = rowRegex.exec(xml)) !== null) {
    const front = match[2].split(",").map(Number);
    if (front.length === 7 && front.every((n) => n >= 0 && n <= 9)) {
      draws.push({ issue: match[1], date: match[3], front, back: [] });
    }
  }
  draws.sort((a: any, b: any) => parseInt(a.issue) - parseInt(b.issue));
  return draws.slice(-200);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type") || "ssq";

  try {
    switch (type) {
      case "ssq": {
        const html = await fetch500("https://datachart.500.com/ssq/history/newinc/history.php?start=25033&end=26999");
        return NextResponse.json(parseSSQ(html));
      }
      case "dlt": {
        const html = await fetch500("https://datachart.500.com/dlt/history/newinc/history.php?start=25050&end=26999");
        return NextResponse.json(parseDLT(html));
      }
      case "qxc": {
        const html = await fetch500("https://datachart.500.com/qxc/zoushi/newinc/jbzs.php?expect=200");
        return NextResponse.json(parseQXC(html));
      }
      case "qws": {
        const xml = await fetch500("https://www.500.com/static/info/kaijiang/xml/js7ws/list.xml");
        return NextResponse.json(parseQWS(xml));
      }
      case "kl8": {
        const html = await fetch500("https://datachart.500.com/kl8/zoushi/newinc/jbzs_redblue.php?expect=200");
        return NextResponse.json(parseKL8(html));
      }
      default:
        return NextResponse.json([]);
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
