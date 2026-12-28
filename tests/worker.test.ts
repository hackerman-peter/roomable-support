import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/worker";

const token = "ab".repeat(32);
const appStoreURL = "https://apps.apple.com/au/app/roomable/id6804918720";
const request = (path: string, init?: RequestInit) => new Request(`https://roomable.deploid.now${path}`, init);
const open = (path: string, init?: RequestInit) => worker.fetch(request(path, init), env);

afterEach(() => vi.restoreAllMocks());

describe("Roomable private report hosting", () => {
  it.each(["/condition", "/condition/", "/condition/?token=junk", `/condition/?token=${token}&token=${token}`, `/condition/private?token=${token}`, `/condition/?token=${token.toUpperCase()}`])(
    "rejects invalid link %s without contacting the backend", async (path) => {
      const backend = vi.spyOn(globalThis, "fetch");
      const response = await open(path);
      expect(response.status).toBe(404);
      expect(await response.text()).toContain("This link isn’t available");
      expect(backend).not.toHaveBeenCalled();
    },
  );

  it.each(["POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"])("rejects %s", async (method) => {
    const backend = vi.spyOn(globalThis, "fetch");
    expect((await open(`/condition/?token=${token}`, { method })).status).toBe(404);
    expect(backend).not.toHaveBeenCalled();
  });

  it.each(["/condition", "/condition/"])("renders only marked backend HTML at %s", async (path) => {
    const html = "<!doctype html><h1>Move-in room photos</h1>";
    const backend = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(html, {
      headers: { "Content-Type": "text/plain", "X-Roomable-Condition-Report": "1", "Set-Cookie": "must-not-copy=1" },
    }));
    const response = await open(`${path}?token=${token}&origin=https://example.test`, {
      headers: { Cookie: "private=secret", Authorization: "Bearer secret", Referer: "https://example.test" },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(html);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("Set-Cookie")).toBeNull();
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(response.headers.get("Cloudflare-CDN-Cache-Control")).toBe("no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    const [url, options] = backend.mock.calls[0];
    expect(String(url)).toBe("https://uosyvkmozytjdorxlpmj.supabase.co/functions/v1/condition-report");
    expect(options?.headers).toEqual({ Accept: "text/html", "X-Roomable-Share-Token": token });
    expect(options?.redirect).toBe("error");
    expect(options?.cache).toBe("no-store");
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([200, 302, 401, 404, 500])("fails closed on upstream %s without an HTML success marker", async (status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("upstream private diagnostics", { status }));
    const response = await open(`/condition/?token=${token}`);
    expect(response.status).toBe(404);
    const body = await response.text();
    expect(body).not.toContain("diagnostics");
    expect(body).not.toContain(token);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("fails closed on network errors or timeouts without logging secrets", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error(`secret ${token}`));
    const log = vi.spyOn(console, "error");
    const response = await open(`/condition/?token=${token}`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain(token);
    expect(log).not.toHaveBeenCalled();
  });

  it("checks the backend again after a link is revoked", async () => {
    const backend = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("report", { headers: { "X-Roomable-Condition-Report": "1" } }))
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }));
    expect((await open(`/condition/?token=${token}`)).status).toBe(200);
    expect((await open(`/condition/?token=${token}`)).status).toBe(404);
    expect(backend).toHaveBeenCalledTimes(2);
  });

  it.each(["/", "/support/", "/privacy/", "/terms/", "/start/"])("serves the public page %s", async (path) => {
    const response = await open(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-transform");
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
    const html = await response.text();
    expect(html).toContain("Roomable");
    expect(html).not.toMatch(/testflight|\bbeta\b(?!-)/i);
  });

  it("lists only canonical public pages for search engines", async () => {
    const base = "https://roomable.deploid.now";
    const robots = await open("/robots.txt");
    expect(robots.status).toBe(200);
    expect(await robots.text()).toContain(`Sitemap: ${base}/sitemap.xml`);
    const response = await open("/sitemap.xml");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toMatch(/xml/);
    const xml = await response.text();
    const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
    expect(urls.sort()).toEqual(["/", "/privacy/", "/start/", "/support/", "/terms/"].map(path => base + path));
    expect(xml).not.toMatch(/condition|token=|mailto:|#/i);
    for (const url of urls) {
      const page = await open(new URL(url).pathname);
      expect(page.status).toBe(200);
      expect(page.headers.get("X-Robots-Tag") ?? "").not.toContain("noindex");
      expect(await page.text()).toContain(`rel="canonical" href="${url}"`);
    }
  });

  it("leads to first rent setup from both the homepage and support", async () => {
    const [home, support] = await Promise.all(["/", "/support/"].map(async path => (await open(path)).text()));
    expect(home).toContain('href="/start/"');
    expect(home).toContain('href="/start/#feedback"');
    expect(support).toContain('href="/start/"');
    expect(support).toContain("Apple and Google sign-in");
    expect(support).not.toContain("email sign-in link");
  });

  it("keeps check-ins voluntary and out of the report backend", async () => {
    const backend = vi.spyOn(globalThis, "fetch");
    const page = await (await open("/start/")).text();
    expect(page).toContain('id="feedback"');
    expect(page).toContain("Track rent from");
    expect(page).toContain("Record payment");
    const email = new URL(page.match(/href="(mailto:[^"]+)"/)![1].replaceAll("&amp;", "&"));
    expect(email.pathname).toBe("peter.liang.official+roomablepilot@gmail.com");
    expect(email.searchParams.get("subject")).toBe("Roomable pilot check-in");
    expect([...email.searchParams.keys()]).toEqual(["subject", "body"]);
    expect(email.searchParams.get("body")).toContain("Number of rooms I checked");
    expect(email.searchParams.get("body")).toContain("leave out tenant details");
    expect(page).not.toMatch(/<form|<input|<textarea|<iframe|<script[^>]+https?:/i);
    const script = await open("/assets/start.js");
    expect(script.status).toBe(200);
    expect((await open("/assets/start.css")).status).toBe(200);
    expect(await script.text()).not.toMatch(/fetch\(|sendBeacon|localStorage|document.cookie|clipboard.read|location\.href/);
    expect(backend).not.toHaveBeenCalled();
  });

  it("links every install button to Roomable on the Australian App Store", async () => {
    const html = await (await open("/")).text();
    const guide = await (await open("/start/")).text();
    const storeLinks = (page: string) => [...page.matchAll(/href="(https:\/\/apps\.apple\.com\/[^"]+)"/g)].map(m => m[1]);
    expect(storeLinks(html)).toEqual(Array(5).fill(appStoreURL));
    expect(storeLinks(guide)).toEqual([appStoreURL]);
    for (const id of ["main-nav", "hero-title", "demo", "pilot", "download"]) {
      const section = html.split(`id="${id}"`)[1].split(/<\/(nav|section)>/)[0];
      expect(section).toContain(`href="${appStoreURL}"`);
    }
    expect(html).not.toMatch(/<x-dc|{{|<script(?![^>]*src=)/);
    expect(html).not.toContain('content="noindex"');
    expect(html).toContain("Download on the App Store");
    expect(html).toContain('href="/support/"');
    expect(html).not.toMatch(/5-stars|<blockquote|showLaurel|launch-preview-notice|Tap the circle/i);
  });

  it("offers the verified App Store QR code on both desktop pages", async () => {
    for (const path of ["/", "/start/"]) {
      const html = await (await open(path)).text();
      expect(html).toContain('href="/assets/install.css?v=2"');
      expect(html).toContain('src="/assets/app-store.png"');
      expect(html).toContain("Scan with your iPhone");
    }
    const css = await (await open("/assets/install.css")).text();
    expect(css).toMatch(/\.scan-code,.*display: none/);
    expect(css).toContain("@media (min-width: 1024px)");
    const image = await open("/assets/app-store.png");
    expect(image.status).toBe(200);
    expect(image.headers.get("Content-Type")).toContain("image/png");
    // Verify the payload with Verification/app-store-qr.swift before accepting replacement bytes.
    const digest = await crypto.subtle.digest("SHA-256", await image.arrayBuffer());
    const hex = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
    expect(hex).toBe("fd3bb880b26f44076b8001b7535389bd889c9c4f0ca982b64d3243bd29634f60");
  });

  it("keeps interviews optional and separate from installation", async () => {
    const html = await (await open("/")).text();
    expect(html).toContain('href="#pilot"');
    expect(html).toContain('id="pilot"');
    expect(html).toContain("mailto:peter.liang.official+roomablepilot@gmail.com?subject=Roomable%20pilot%20interview");
    expect(html).toContain('id="story"');
    const interview = html.split('id="pilot"')[1].split("</section>")[0];
    expect(interview).toContain(`href="${appStoreURL}"`);
    expect(interview).toContain("Get the free app");
    expect(html).not.toMatch(/<form|<input/i);
  });

  it("serves the app screens, first-party assets and both orientations of the film", async () => {
    for (const path of [
      "/assets/web/beta-today.png",
      "/assets/web/beta-calendar.png",
      "/assets/web/beta-today-zh.png",
      "/assets/home.css",
      "/assets/home.js",
      "/assets/contents.js",
      "/assets/plan.svg",
      "/assets/arrow.svg",
      "/assets/fonts/albertsans.woff2",
      "/assets/fonts/literata.woff2",
      "/assets/fonts/literata-regular.woff2",
      "/assets/fonts/literata-italic.woff2",
      "/assets/web/today.png",
      "/assets/film/roomable-launch-landscape.mp4",
      "/assets/film/roomable-launch-portrait.mp4",
    ]) {
      expect((await open(path)).status).toBe(200);
    }
  });

  it("exposes the whole payment walkthrough before JavaScript enhancement", async () => {
    const html = await (await open("/")).text();
    const steps = [...html.matchAll(/<div id="step-(\d)" class="explanation">([\s\S]*?)<\/div>/g)];
    expect(steps.map(step => step[1])).toEqual(["1", "2", "3", "4", "5", "6"]);
    for (const [, , body] of steps) {
      const image = body.match(/src="([^"]+)"/)![1];
      expect((await open(image)).status).toBe(200);
    }
    expect(steps[3][2]).toContain("$150");
    expect(steps[3][2]).toContain("$66");
    expect(html).toContain('href="#demo"');
    expect(html).toContain('href="/start/"');
  });

  it.each(["/", "/start/", "/support/", "/privacy/", "/terms/"])(
    "keeps section links and skip navigation usable at %s", async path => {
      const html = await (await open(path)).text();
      expect(html).toContain('href="#main"');
      expect(html).toContain('href="/assets/site.css?v=2"');
      for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
        expect(html.split(`id="${id}"`)).toHaveLength(2);
      }
    },
  );

  it("keeps unknown non-report paths as 404", async () => {
    expect((await open("/not-a-real-page/" )).status).toBe(404);
  });

  it("discloses retired import and prior processing without advertising AI", async () => {
    const page = await (await open("/privacy/")).text();
    expect(page).toContain("Anthropic’s API");
    expect(page).toContain("Roomable no longer sends agreements to an AI provider");
    expect(page).toContain("enter tenant details manually");
    expect(page).toContain("does not promise immediate deletion or zero retention");
    expect(page).toContain("Existing unfinished form drafts");
    expect(page).toContain("legal requirements and usage-policy enforcement");
    expect(page).toContain('href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data"');
  });

  it("discloses optional photos and bearer-link access without obsolete navigation", async () => {
    const privacy = await (await open("/privacy/")).text();
    expect(privacy).toContain("Anyone with that link");
    expect(privacy).toContain("30 days");
    expect(privacy).toContain("five more minutes");
    expect(privacy).toContain("condition photos");
    expect(privacy).toContain("Cloudflare");
    for (const path of ["/support/", "/privacy/"]) {
      const page = await (await open(path)).text();
      expect(page).toContain("Account &amp; family");
      expect(page).not.toContain("Settings → Family access");
    }
  });
});
