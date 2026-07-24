import type { Env } from "./models";
import { runNotifier } from "./notifier";

export default {
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    console.log("Cron trigger started");
    const results = await runNotifier(env);
    console.log("Cron trigger finished", JSON.stringify(results));
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ status: "ok" });
    }

    if (url.pathname === "/run" && request.method === "POST") {
      const results = await runNotifier(env);
      return Response.json({ results });
    }

    return new Response("Not found", { status: 404 });
  },
};
