"use server";

import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { revalidatePath } from "next/cache";
import { ROOT } from "@/lib/db";

const run = promisify(execFile);

/** Runs the Python sync, which reads the API key itself. Returns an error message or null. */
export async function syncNow(): Promise<string | null> {
  try {
    await run("uv", ["run", "--project", path.join(ROOT, "ingest"), "fitness", "sync"], { timeout: 600_000 });
  } catch (error) {
    const lines = String((error as { stderr?: string }).stderr ?? "").trim().split("\n");
    return lines.at(-1) || "Sync failed. Run `uv run fitness sync` in ingest/ to see why.";
  } finally {
    revalidatePath("/", "layout");
  }
  return null;
}
