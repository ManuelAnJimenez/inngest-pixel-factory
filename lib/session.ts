import { cookies } from "next/headers";
import { z } from "zod";

export const COOKIE = "pixel_factory_session";

export async function readSession() {
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  const parsed = z.uuid().safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
